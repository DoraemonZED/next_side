import { createHmac } from 'node:crypto';
import type Database from 'better-sqlite3';

export const RESUME_VISIT_TIME_ZONE = 'Asia/Shanghai';
const MAX_DAILY = 25;
const MAX_PER_MINUTE = 3;
const idPattern = /^[0-9a-f]{32}$/;

/** Only a client-visible page, not a server render or Next.js prefetch, counts. */
export function isResumeVisitRequest(headers: Headers, requestUrl: string): boolean {
  const origin = headers.get('origin');
  const referer = headers.get('referer');
  const site = headers.get('sec-fetch-site');
  const purpose = [headers.get('purpose'), headers.get('sec-purpose'), headers.get('x-moz')].join(' ');
  const agent = headers.get('user-agent') || '';
  if (!origin || !referer || (site && site !== 'same-origin') || /prefetch|prerender/i.test(purpose) || headers.has('next-router-prefetch')) return false;
  if (!agent || /bot|crawler|spider|headlesschrome|preview|facebookexternalhit|slurp|curl|wget/i.test(agent)) return false;
  try {
    const from = new URL(origin);
    const page = new URL(referer);
    const url = new URL(requestUrl);
    const host = headers.get('host') || url.host;
    return /^https?:$/.test(from.protocol) && from.host === host && page.origin === from.origin && /^\/resume\/?$/.test(page.pathname);
  } catch {
    return false;
  }
}

export function isVisitId(value: string): boolean { return idPattern.test(value); }

export function resumeVisitDay(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: RESUME_VISIT_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

type DeliveryResult = 'sent' | 'failed' | 'duplicate' | 'limited' | 'disabled';

/**
 * Claim before sending. A failed/uncertain delivery keeps its claim for the day
 * so retries cannot produce duplicate mail. Only same-day hashes are stored.
 * Global limits also apply to attempted deliveries (including SMTP failures).
 */
export async function notifyResumeVisit(
  db: Database.Database,
  browserId: string,
  secret: string,
  send: (visitedAt: Date) => Promise<void>,
  now = new Date(),
): Promise<DeliveryResult> {
  if (!secret || !isVisitId(browserId)) return 'disabled';
  const day = resumeVisitDay(now);
  const hash = createHmac('sha256', secret).update(`resume-visit:${day}:${browserId}`).digest('hex');
  const time = now.getTime();
  const claim = db.transaction(() => {
    db.prepare('DELETE FROM resume_visit_notifications WHERE day < ?').run(day);
    if (db.prepare('SELECT 1 FROM resume_visit_notifications WHERE day = ? AND browser_hash = ?').get(day, hash)) return 'duplicate' as const;
    const daily = db.prepare('SELECT COUNT(*) AS n FROM resume_visit_notifications WHERE day = ?').get(day) as { n: number };
    const recent = db.prepare('SELECT COUNT(*) AS n FROM resume_visit_notifications WHERE created_at >= ?').get(time - 60_000) as { n: number };
    if (daily.n >= MAX_DAILY || recent.n >= MAX_PER_MINUTE) return 'limited' as const;
    db.prepare('INSERT INTO resume_visit_notifications(day,browser_hash,created_at) VALUES(?,?,?)').run(day, hash, time);
    return 'claimed' as const;
  }).immediate();
  if (claim !== 'claimed') return claim;

  let status: 'sent' | 'failed' = 'sent';
  try {
    await send(now);
  } catch {
    status = 'failed';
  }
  db.prepare('UPDATE resume_visit_notifications SET status = ? WHERE day = ? AND browser_hash = ?').run(status, day, hash);
  return status;
}

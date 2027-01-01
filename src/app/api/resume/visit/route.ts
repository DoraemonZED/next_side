import { getSession } from '@/lib/auth';
import db from '@/lib/db';
import { isResumeVisitRequest, isVisitId, notifyResumeVisit } from '@/lib/resumeVisit';
import { resumeVisitEmailEnabled, sendResumeVisitEmail } from '@/lib/resumeVisitEmail';

export const runtime = 'nodejs';

function empty() { return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } }); }

/** This endpoint is called only by a visible client-side resume view. */
export async function POST(request: Request): Promise<Response> {
  if (!isResumeVisitRequest(request.headers, request.url) || !resumeVisitEmailEnabled() || await getSession()) return empty();
  if (Number(request.headers.get('content-length')) > 64 || !request.body) return empty();

  // Stop reading if an unauthenticated caller submits more than the tiny ID.
  const reader = request.body.getReader();
  let body = '';
  try {
    const decoder = new TextDecoder();
    let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 64) { await reader.cancel(); return empty(); }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
  } catch {
    return empty();
  } finally {
    reader.releaseLock();
  }
  if (!isVisitId(body)) return empty();
  try {
    const result = await notifyResumeVisit(db, body, process.env.JWT_SECRET || '', sendResumeVisitEmail);
    if (result === 'failed') console.warn('[Resume visit] 邮件投递失败（当日不自动重发）');
  } catch {
    console.warn('[Resume visit] 访问提醒处理失败');
  }
  return empty();
}

import nodemailer from 'nodemailer';
import { loadRuntimeEnv } from './runtimeEnv';
import { RESUME_VISIT_TIME_ZONE } from './resumeVisit';

export function resumeVisitEmailEnabled(): boolean {
  loadRuntimeEnv();
  return process.env.QQ_RESUME_VISIT_ENABLED !== 'false' && Boolean(process.env.QQ_EMAIL_USER?.trim() && process.env.QQ_EMAIL_PASS?.trim() && process.env.JWT_SECRET);
}

/** Recipient and credentials are configuration-only, never provided by a visitor. */
export async function sendResumeVisitEmail(visitedAt: Date): Promise<void> {
  loadRuntimeEnv();
  const user = process.env.QQ_EMAIL_USER?.trim();
  const pass = process.env.QQ_EMAIL_PASS;
  if (!user || !pass) throw new Error('未配置简历访客邮件');
  const configuredPort = Number(process.env.QQ_SMTP_PORT || '587');
  const port = Number.isInteger(configuredPort) && configuredPort > 0 ? configuredPort : 587;
  const transport = nodemailer.createTransport({
    host: process.env.QQ_SMTP_HOST || 'smtp.qq.com',
    port, secure: port === 465, requireTLS: port !== 465,
    auth: { user, pass }, connectionTimeout: 8_000, greetingTimeout: 8_000, socketTimeout: 12_000,
  });
  const when = visitedAt.toLocaleString('zh-CN', { timeZone: RESUME_VISIT_TIME_ZONE, hour12: false });
  await transport.sendMail({
    from: `"墨客 · 简历访问提醒" <${user}>`,
    to: process.env.LOGIN_VERIFICATION_EMAIL?.trim() || user,
    subject: '墨客 · 有访客查看了你的简历',
    text: `有浏览器首次在今日访问你的公开简历。\n访问时间：${when}（北京时间）\n同一浏览器当日最多提醒一次。`,
  });
}

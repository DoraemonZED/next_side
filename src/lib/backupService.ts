import nodemailer from 'nodemailer';
import db from '@/lib/db';
import { runtimeDataDirectory } from './runtimePaths';
import { createRecoveryBackup, type RecoveryBackup } from './recoveryBackup';

function createMailTransport() {
  const user = process.env.QQ_EMAIL_USER;
  const pass = process.env.QQ_EMAIL_PASS;
  if (!user || !pass) throw new Error('缺少 QQ_EMAIL_USER 或 QQ_EMAIL_PASS 配置');
  const configuredPort = Number(process.env.QQ_SMTP_PORT || '587');
  const port = Number.isInteger(configuredPort) && configuredPort > 0 ? configuredPort : 587;
  return {
    user,
    transporter: nodemailer.createTransport({
      host: process.env.QQ_SMTP_HOST || 'smtp.qq.com',
      port, secure: port === 465, requireTLS: port !== 465,
      auth: { user, pass }, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 15000,
    }),
  };
}

export function createDatabaseBackup(): Promise<RecoveryBackup> {
  return createRecoveryBackup(db, runtimeDataDirectory('db'));
}

/** The recovery ZIP contains credentials. The recipient is exclusively the
 * preconfigured administrator mailbox, never a user-controlled API input. */
export async function sendDatabaseEmail(backup: RecoveryBackup): Promise<void> {
  const { user, transporter } = createMailTransport();
  const recipient = process.env.LOGIN_VERIFICATION_EMAIL?.trim() || user;
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(recipient)) throw new Error('管理员备份邮箱必须是单个有效地址');
  const formattedSize = (backup.sizeInBytes / 1024 / 1024).toFixed(2);
  await transporter.sendMail({
    from: `"墨客 · 完整恢复备份" <${user}>`,
    to: recipient,
    subject: `墨客 · 完整恢复备份 - ${new Date().toLocaleString('zh-CN', {timeZone:'Asia/Shanghai'})}`,
    text: `附件是普通 ZIP 恢复包（${formattedSize} MB），包含 db/db.sqlite3 与 db/.env。解压后将 db/ 恢复到服务器数据目录，限制文件权限后启动网站。内含私有简历和密钥，不要转发、公开或上传 Git。`,
    attachments: [{ filename: backup.filename, content: backup.buffer, contentType: 'application/zip' }],
  });
}

/** Sends the sign-in verification code to the configured administrator mailbox. */
export async function sendLoginVerificationEmail(code: string): Promise<void> {
  const { user, transporter } = createMailTransport();
  const recipient = process.env.LOGIN_VERIFICATION_EMAIL?.trim() || user;
  await transporter.sendMail({
    from: `"AWEI 登录验证" <${user}>`,
    to: recipient,
    subject: 'AWEI 登录验证码',
    text: `你的登录验证码是 ${code}，10 分钟内有效。请勿将验证码告诉他人。`,
    html: `<p>你的登录验证码是：</p><p style="font-size:28px;font-weight:700;letter-spacing:6px">${code}</p><p>验证码 10 分钟内有效。请勿将验证码告诉他人。</p>`,
  });
}

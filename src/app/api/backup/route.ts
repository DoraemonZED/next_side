import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { createDatabaseBackup, sendDatabaseEmail } from '@/lib/backupService';

/** A consistent private db/ ZIP goes only to the configured administrator. */
export async function POST(request: NextRequest) {
  if (!(await getSession())) return NextResponse.json({message:'未授权'}, {status:401});
  const site = request.headers.get('sec-fetch-site');
  const origin = request.headers.get('origin');
  try {
    if ((site && site !== 'same-origin') || (origin && new URL(origin).host !== request.headers.get('host'))) {
      return NextResponse.json({message:'请求来源无效'}, {status:403});
    }
  } catch { return NextResponse.json({message:'请求来源无效'}, {status:403}); }
  // An older cached UI might still submit a recipient; do not send sensitive
  // configuration as a side effect of an outdated recipient-selection dialog.
  if (request.body) return NextResponse.json({message:'恢复包只发送到配置的管理员邮箱，请刷新页面后再试'}, {status:400});

  try {
    const backup = await createDatabaseBackup();
    await sendDatabaseEmail(backup);
    return NextResponse.json({
      message:'完整恢复包已发送至管理员邮箱',
      fileSize:`${(backup.sizeInBytes / 1024 / 1024).toFixed(2)} MB`,
    });
  } catch {
    // SMTP diagnostics can include mailbox or transport details; do not expose
    // them through the API. The archive is never written to the project.
    console.error('[Backup] 完整恢复包生成或邮件发送失败');
    return NextResponse.json({message:'备份生成或发送失败，请检查邮箱及私有配置'}, {status:500});
  }
}

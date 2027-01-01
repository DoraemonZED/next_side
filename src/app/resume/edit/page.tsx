import Link from 'next/link'
import { getSession } from '@/lib/auth'
import { getResumeContent } from '@/lib/resumeContent'
import ResumeEditor from './ResumeEditor'

export const dynamic = 'force-dynamic'
export default async function ResumeEditPage() {
  const session = await getSession()
  if (!session) return <main className="cv-shell"><article className="cv-paper"><h1>需要管理员登录</h1><p>请先通过网站登录入口完成验证。</p><Link href="/resume">返回公开简历</Link></article></main>
  return <ResumeEditor initial={getResumeContent()} />
}

import type { Metadata } from 'next'
import './resume.css'
import './portfolio.css'
export const metadata: Metadata = { title: '个人简历', description: '职业经历、技能与代表项目' }
export default function ResumeLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return children
}

import Link from 'next/link'
import PrintResume from './PrintResume'
import { getSession } from '@/lib/auth'
import { getResumeContent } from '@/lib/resumeContent'
import type { ResumeEntry, ResumeCategory } from '@/lib/resumeSchema'

export const dynamic = 'force-dynamic'
const labels: Record<ResumeCategory, string> = { education: '教育经历', work: '工作经历', skills: '专业技能', projects: '项目经历', engineering: '工程能力' }
function Text({ value }: { value: string }) { return value ? <p className="cv-text">{value}</p> : null }
function Entry({ item }: { item: ResumeEntry }) {
  return <article className="cv-entry">
    <header><div><h3>{item.title || item.subtitle}</h3>{item.subtitle && item.title && <p className="cv-subtitle">{item.subtitle}</p>}</div>
      {item.period && <span className="cv-period">{item.period}</span>}</header>
    <Text value={item.description} />
    {item.details && <ul className="cv-details">{item.details.split(/\n+/).filter(Boolean).map((line,i) => <li key={i}>{line}</li>)}</ul>}
    {item.tags && <div className="cv-tags">{item.tags.split(/\n+/).map(s=>s.trim()).filter(Boolean).map((s,i)=><span key={i}>{s}</span>)}</div>}
    {item.result && <p className="cv-result">{item.result}</p>}
  </article>
}
export default async function ResumePage() {
  const {content} = getResumeContent()
  const session = await getSession()
  const p = content.profile
  // No data object passes to a client component. Hidden identifying fields
  // are never returned in the rendered markup or serialized as client props.
  const name = p.showName ? p.name : ''
  const englishName = p.showName ? p.englishName : ''
  const order: ResumeCategory[] = ['work', 'projects', 'skills', 'engineering', 'education']
  return <main className="cv-shell">
    <article className="cv-paper">
      <nav className="cv-toolbar" aria-label="简历导航"><Link href="/">返回首页</Link><div className="cv-actions"><PrintResume />{session && <Link href="/resume/edit" className="cv-primary">编辑简历</Link>}</div></nav>
      <header className="cv-header">
        <p className="cv-eyebrow">RESUME · 个人简历</p>
        <h1>{name || p.title || '个人简历'}</h1>
        {englishName && <p className="cv-english">{englishName}</p>}
        {name && p.title && <p className="cv-position">{p.title}</p>}
        <div className="cv-meta">
          {p.experience && <span>{p.experience}</span>}
          {p.showLocation && p.location && <span>{p.location}</span>}
          {p.showEmail && p.email && <a href={'mailto:' + p.email}>{p.email}</a>}
          {p.showPhone && p.phone && <a href={'tel:' + p.phone.replace(/[^+\d]/g, '')}>{p.phone}</a>}
        </div>
        <Text value={p.availability}/>
      </header>
      {p.summary && <section className="cv-section"><h2>简介</h2><Text value={p.summary}/></section>}
      {order.map(category => {
        const entries = content[category].filter(e => Object.values(e).some(Boolean))
        return entries.length > 0 && <section className="cv-section" key={category}><h2>{labels[category]}</h2>
          <div className={category === 'skills' ? 'cv-grid cv-skills' : 'cv-grid'}>{entries.map((item,i) => <Entry key={i} item={item}/>)}</div>
        </section>
      })}
      {!p.summary && order.every(k => content[k].length === 0) && <p className="cv-empty">简历内容尚未完善。</p>}
    </article>
  </main>
}

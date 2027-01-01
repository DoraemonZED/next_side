import Link from 'next/link'
import { ArrowDown, ArrowUpRight, BriefcaseBusiness, Code2, GraduationCap, Layers3, Mail, MapPin, Phone, Terminal, Wrench } from 'lucide-react'
import PrintResume from './PrintResume'
import { getSession } from '@/lib/auth'
import { getResumeContent } from '@/lib/resumeContent'
import type { ResumeEntry, ResumeCategory, ResumeContent } from '@/lib/resumeSchema'

export const dynamic = 'force-dynamic'

const labels: Record<ResumeCategory, string> = { education: '教育经历', work: '工作经历', skills: '专业技能', projects: '代表项目', engineering: '工程能力' }
const order: ResumeCategory[] = ['engineering', 'projects', 'skills', 'work', 'education']
const sectionInfo: Record<ResumeCategory, { id: string; en: string; tone: string }> = {
  engineering: { id: 'capabilities', en: 'ENGINEERING CAPABILITIES', tone: 'mint' },
  projects: { id: 'projects', en: 'SELECTED WORK', tone: 'violet' },
  skills: { id: 'stack', en: 'TECHNICAL STACK', tone: 'blue' },
  work: { id: 'experience', en: 'WORK EXPERIENCE', tone: 'blue' },
  education: { id: 'education', en: 'EDUCATION', tone: 'amber' },
}
const validEntries = (entries: ResumeEntry[]) => entries.filter(e => Object.values(e).some(Boolean))
const lines = (value: string) => value.split(/\n+/).map(s => s.trim()).filter(Boolean)
const pad = (value: number) => String(value).padStart(2, '0')
const isMetric = (entry: ResumeEntry) => Boolean(entry.title && entry.result && !entry.subtitle && !entry.period && !entry.tags && !entry.details && entry.result.length <= 12 && entry.description.length <= 28)

function Tags({ value }: { value: string }) {
  return value ? <div className="resume-tags">{lines(value).map((tag, i) => <span key={i}>{tag}</span>)}</div> : null
}
function Details({ value }: { value: string }) {
  return value ? <ul className="resume-details">{lines(value).map((line, i) => <li key={i}>{line}</li>)}</ul> : null
}
function EntryText({ item }: { item: ResumeEntry }) {
  return <>
    {item.period && <span className="resume-period">{item.period}</span>}
    {item.title && item.subtitle && <p className="resume-entry-subtitle">{item.subtitle}</p>}
    {item.description && <p className="resume-entry-description">{item.description}</p>}
    <Details value={item.details} />
    <Tags value={item.tags} />
    {item.result && <p className="resume-result">{item.result}</p>}
  </>
}
function SectionHead({ category, index, count }: { category: ResumeCategory; index: number; count: number }) {
  return <header className="resume-section-head">
    <span className="resume-section-index">{pad(index)}</span>
    <div><p>{sectionInfo[category].en}</p><h2 id={sectionInfo[category].id + '-title'}>{labels[category]}</h2></div>
    <span className="resume-section-count">{pad(count)} / ENTRIES</span>
  </header>
}
function CapabilityGrid({ entries }: { entries: ResumeEntry[] }) {
  const icons = [Code2, Layers3, Terminal, BriefcaseBusiness, Wrench]
  return <div className="resume-capabilities">
    {entries.map((item, index) => {
      const Icon = icons[index % icons.length]
      return <article key={index} className={index === 0 ? 'resume-capability is-featured' : 'resume-capability'}>
        <div className="resume-capability-head"><span className="resume-card-icon"><Icon size={19} aria-hidden="true" /></span><span className="resume-card-index">{pad(index + 1)}</span></div>
        <h3>{item.title || item.subtitle}</h3>
        <EntryText item={item} />
      </article>
    })}
  </div>
}
function ProjectGrid({ entries }: { entries: ResumeEntry[] }) {
  return <div className="resume-projects">
    {entries.map((item, index) => <article className="resume-project" key={index} data-tone={['mint','blue','violet','amber'][index % 4]}>
      <div className="resume-project-top"><span><i /> PROJECT / {pad(index + 1)}</span>{item.period && <time>{item.period}</time>}<ArrowUpRight aria-hidden="true" size={18} /></div>
      <h3>{item.title || item.subtitle}</h3>
      {item.title && item.subtitle && <p className="resume-entry-subtitle">{item.subtitle}</p>}
      {item.description && <p className="resume-entry-description">{item.description}</p>}
      {item.result && <div className="resume-project-result"><small>成果 / OUTCOME</small><strong>{item.result}</strong></div>}
      <Tags value={item.tags} />
      {item.details && <details className="resume-project-details"><summary>查看实施细节 <ArrowDown size={14} aria-hidden="true" /></summary><Details value={item.details} /></details>}
    </article>)}
  </div>
}
function SkillMatrix({ entries }: { entries: ResumeEntry[] }) {
  const groups = new Map<string, ResumeEntry[]>()
  for (const item of entries) {
    const name = item.subtitle || '技术与工具'
    const list = groups.get(name) || []
    list.push(item)
    groups.set(name, list)
  }
  // Title-only technologies form a compact toolbelt; keep descriptions and
  // scores in the structured matrix, with no fabricated levels.
  const toolbelt: Array<[string, ResumeEntry[]]> = [], matrix: Array<[string, ResumeEntry[]]> = []
  for (const [name, items] of groups) {
    if (items.every(e => e.title && !e.description && !e.details && !e.period && !e.result && !e.tags)) toolbelt.push([name, items])
    else matrix.push([name, items])
  }
  return <>
    <div className="resume-stack">
      {matrix.map(([name, items], index) => <article className="resume-skill-group" key={name} data-tone={['blue','violet','amber','mint'][index % 4]}>
        <header><span className="resume-card-icon"><Layers3 size={17} aria-hidden="true" /></span><h3>{name}</h3><small>{pad(items.length)}</small></header>
        <div className="resume-skill-rows">{items.map((item, i) => {
          const results = lines(item.result), last = results.at(-1)
          const numeric = last !== undefined && /^\d{1,3}$/.test(last) && Number(last) <= 100
          return <div className="resume-skill-row" key={i}>
            <div><h4>{item.title || item.subtitle}</h4>
              {item.description && <p>{item.description}</p>}
              {item.period && <p>{item.period}</p>}
              {(numeric ? results.slice(0, -1) : results).map((result, r) => <p className="resume-skill-result" key={r}>{result}</p>)}
              <Details value={item.details} /><Tags value={item.tags} />
            </div>
            {numeric && <span className="resume-skill-level" title="熟练度">{last}</span>}
          </div>
        })}</div>
      </article>)}
    </div>
    {toolbelt.map(([name, items]) => <div className="resume-toolbelt" key={name}><p><Wrench size={15} aria-hidden="true" /> {name}</p><Tags value={items.map(e => e.title).join('\n')} /></div>)}
  </>
}
function Timeline({ entries, learning }: { entries: ResumeEntry[]; learning: boolean }) {
  return <div className="resume-timeline" data-tone={learning ? 'amber' : 'blue'}>
    {entries.map((item, index) => <article className="resume-timeline-item" key={index}>
      <div className="resume-timeline-rail" aria-hidden="true"><span>{pad(index + 1)}</span></div>
      <div className="resume-timeline-card"><header><span className="resume-card-icon">{learning ? <GraduationCap size={19} aria-hidden="true" /> : <BriefcaseBusiness size={19} aria-hidden="true" />}</span><h3>{item.title || item.subtitle}</h3></header><EntryText item={item} /></div>
    </article>)}
  </div>
}

// The printed sheet retains the existing A4 information layout, independent
// of the decorative website layout. Only explicitly public profile fields
// appear in either version; no whole profile is passed to a client component.
function PrintEntry({ item }: { item: ResumeEntry }) {
  return <article className="cv-entry">
    <header><div><h3>{item.title || item.subtitle}</h3>{item.subtitle && item.title && <p className="cv-subtitle">{item.subtitle}</p>}</div>{item.period && <span className="cv-period">{item.period}</span>}</header>
    {item.description && <p className="cv-text">{item.description}</p>}
    {item.details && <ul className="cv-details">{lines(item.details).map((line,i) => <li key={i}>{line}</li>)}</ul>}
    {item.tags && <div className="cv-tags">{lines(item.tags).map((tag,i) => <span key={i}>{tag}</span>)}</div>}
    {item.result && <p className="cv-result">{item.result}</p>}
  </article>
}
function PrintEdition({ content }: { content: ResumeContent }) {
  const p = content.profile
  const visibleName = p.showName ? p.name : ''
  return <div className="resume-print-only cv-shell"><article className="cv-paper">
    <header className="cv-header">
      <p className="cv-eyebrow">RESUME · 个人简历</p>
      <h1>{visibleName || p.title || '个人简历'}</h1>
      {p.showName && p.englishName && <p className="cv-english">{p.englishName}</p>}
      {visibleName && p.title && <p className="cv-position">{p.title}</p>}
      <div className="cv-meta">
        {p.experience && <span>{p.experience}</span>}
        {p.showLocation && p.location && <span>{p.location}</span>}
        {p.showEmail && p.email && <span>{p.email}</span>}
        {p.showPhone && p.phone && <span>{p.phone}</span>}
      </div>
      {p.availability && <p className="cv-text">{p.availability}</p>}
    </header>
    {p.summary && <section className="cv-section"><h2>简介</h2><p className="cv-text">{p.summary}</p></section>}
    {(['work','projects','skills','engineering','education'] as ResumeCategory[]).map(category => {
      const entries = validEntries(content[category])
      return entries.length > 0 && <section className="cv-section" key={category}><h2>{labels[category]}</h2>
        <div className={category === 'skills' ? 'cv-grid cv-skills' : 'cv-grid'}>{entries.map((item,i) => <PrintEntry key={i} item={item} />)}</div>
      </section>
    })}
  </article></div>
}

export default async function ResumePage() {
  const { content } = getResumeContent()
  const session = await getSession()
  const p = content.profile
  const name = p.showName ? p.name : ''
  const englishName = p.showName ? p.englishName : ''
  const eligibleMetrics = validEntries(content.engineering).filter(isMetric).slice(0, 4)
  const sections = order.map(category => ({ category, entries: validEntries(content[category]).filter(e => category !== 'engineering' || !eligibleMetrics.includes(e)) })).filter(s => s.entries.length)
  const groupNames = [...new Set(content.skills.map(e => e.subtitle).filter(Boolean))].slice(0, 4)
  const firstSection = sections[0]?.category
  const publicContact = Boolean((p.showEmail && p.email) || (p.showPhone && p.phone) )
  return <>
    <div className="resume-screen resume-shell">
      <div className="resume-noise" aria-hidden="true" />
      <div className="resume-wrap">
        <nav className="resume-nav" aria-label="简历导航">
          <Link className="resume-back" href="/">← 返回首页</Link>
          <div className="resume-nav-links">{sections.map(s => <a key={s.category} href={'#' + sectionInfo[s.category].id}>{labels[s.category]}</a>)}</div>
          <div className="resume-nav-actions"><PrintResume />{session && <Link className="resume-edit-link" href="/resume/edit">编辑简历</Link>}</div>
        </nav>
        <section className="resume-hero" aria-labelledby="resume-title">
          <div className="resume-hero-mesh" aria-hidden="true" />
          <div className="resume-hero-main">
            <span className="resume-availability"><i /> ENGINEERING PROFILE</span>
            <p className="resume-hero-overline">{name || englishName || '关于我'} <span> / DIGITAL RESUME</span></p>
            <h1 id="resume-title">{p.title || name || '个人简历'}</h1>
            {name && p.title && <p className="resume-public-name">{name}{englishName ? ' / ' + englishName : ''}</p>}
            {p.summary && <p className="resume-hero-summary">{p.summary}</p>}
            <div className="resume-hero-actions">
              {firstSection && <a href={'#' + sectionInfo[firstSection].id} className="resume-cta">探索职业经历 <ArrowDown size={17} aria-hidden="true" /></a>}
              <PrintResume />
            </div>
          </div>
          <div className="resume-console" aria-label="职业信息概览">
            <div className="resume-console-bar"><div className="resume-console-dots"><i/><i/><i/></div><span>profile.ts</span><small>PROFILE</small></div>
            <div className="resume-console-code">
              <p><em>const</em> <b>engineer</b> = {'{'}</p>
              {p.title && <p className="resume-code-indent">role: <strong>{JSON.stringify(p.title)}</strong>,</p>}
              {p.experience && <p className="resume-code-indent">experience: <strong>{JSON.stringify(p.experience)}</strong>,</p>}
              {groupNames.length > 0 && <><p className="resume-code-indent">stack: [</p>{groupNames.map(g => <p className="resume-code-indent2" key={g}><strong>{JSON.stringify(g)}</strong>,</p>)}<p className="resume-code-indent">],</p></>}
              <p>{'};'}</p>
            </div>
            <div className="resume-console-footer"><Terminal size={15} aria-hidden="true" /><span>BUILD · LEARN · DELIVER</span><i /></div>
          </div>
          {eligibleMetrics.length > 0 && <div className="resume-hero-stats">{eligibleMetrics.map((metric,i) => <div data-tone={['mint','blue','violet','amber'][i % 4]} key={i}>
            <strong>{metric.result}</strong><span>{metric.title}</span>{metric.description && <small>{metric.description}</small>}
          </div>)}</div>}
        </section>
        <div className="resume-content">
          <aside className="resume-profile">
            <div className="resume-profile-card">
              <div className="resume-avatar"><Code2 size={32} aria-hidden="true" /><i /></div>
              <p className="resume-profile-role">PROFILE / ABOUT</p>
              <h2>{name || '职业档案'}</h2>
              {englishName && <p className="resume-profile-english">{englishName}</p>}
              {p.title && <p className="resume-profile-title">{p.title}</p>}
              <div className="resume-profile-meta">
                {p.experience && <span><BriefcaseBusiness size={15}/>{p.experience}</span>}
                {p.showLocation && p.location && <span><MapPin size={15}/>{p.location}</span>}
              </div>
              {publicContact && <div className="resume-profile-contact"><h3>公开信息 / CONTACT</h3>
                {p.showEmail && p.email && <a href={'mailto:' + p.email}><Mail size={15}/>{p.email}</a>}
                {p.showPhone && p.phone && <a href={'tel:' + p.phone.replace(/[^+\d]/g, '')}><Phone size={15}/>{p.phone}</a>}
              </div>}
              <div className="resume-profile-links"><p>PAGE INDEX</p>{sections.map(s => <a key={s.category} href={'#' + sectionInfo[s.category].id}><span>{labels[s.category]}</span><ArrowUpRight size={13} /></a>)}</div>
              <div className="resume-profile-actions"><PrintResume />{session && <Link href="/resume/edit" className="resume-edit-link">编辑简历</Link>}</div>
            </div>
            {p.availability && <div className="resume-status"><p><i /> STATUS / 职业状态</p><div>{p.availability}</div></div>}
          </aside>
          <div className="resume-main">
            {sections.map(({category, entries}, index) => <section className="resume-section" data-tone={sectionInfo[category].tone} key={category} id={sectionInfo[category].id} aria-labelledby={sectionInfo[category].id + '-title'}>
              <SectionHead category={category} index={index + 1} count={entries.length} />
              {category === 'engineering' ? <CapabilityGrid entries={entries} /> :
                category === 'projects' ? <ProjectGrid entries={entries} /> :
                category === 'skills' ? <SkillMatrix entries={entries} /> :
                <Timeline entries={entries} learning={category === 'education'} />}
            </section>)}
            {!sections.length && <p className="resume-empty">简历内容尚未完善。</p>}
          </div>
        </div>
      </div>
    </div>
    <PrintEdition content={content} />
  </>
}

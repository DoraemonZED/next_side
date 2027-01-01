import Link from 'next/link'
import { ArrowDown, BriefcaseBusiness, Code2, GraduationCap, Layers3, Mail, MapPin, Phone, Terminal, Wrench } from 'lucide-react'
import PrintResume from './PrintResume'
import ResumeProjects from './ResumeProjects'
import ResumeMotion from './ResumeMotion'
import ResumeVisitNotice from './ResumeVisitNotice'
import ResumePrintEdition from './ResumePrintEdition'
import { getSession } from '@/lib/auth'
import { getResumeContent } from '@/lib/resumeContent'
import { isHeroMetric, groupSkills, splitSkillResult, type ResumeEntry, type ResumeCategory } from '@/lib/resumeSchema'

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
  return <header className="resume-section-head" data-reveal>
    <span className="resume-section-index">{pad(index)}</span>
    <div><p>{sectionInfo[category].en}</p><h2 id={sectionInfo[category].id + '-title'}>{labels[category]}</h2></div>
    <span className="resume-section-count">{pad(count)} / ENTRIES</span>
  </header>
}
function CapabilityGrid({ entries }: { entries: ResumeEntry[] }) {
  const icons = [Code2, Layers3, Terminal, BriefcaseBusiness, Wrench]
  const accents = ['mint','blue','violet','amber']
  return <div className="resume-capabilities">
    {entries.map((item, index) => {
      const Icon = icons[index % icons.length]
      return <article key={index} data-reveal data-tone={accents[index % 4]} className={index === 0 ? 'resume-capability is-featured' : 'resume-capability'}>
        <div className="resume-capability-head"><span className="resume-card-icon"><Icon size={21} aria-hidden="true" /></span><h3>{item.title || item.subtitle}</h3><span className="resume-card-index">{pad(index + 1)}</span></div>
        <EntryText item={item} />
      </article>
    })}
  </div>
}
function SkillMatrix({ entries }: { entries: ResumeEntry[] }) {
  const groups=groupSkills(entries)
  const toolbelt=groups.filter(group=>group.toolbelt)
  const matrix=groups.filter(group=>!group.toolbelt)
  return <>
    <div className="resume-stack">
      {matrix.map(({name, items}, index) => <article className="resume-skill-group" data-reveal key={name} data-tone={['blue','violet','amber','mint'][index % 4]}>
        <header><span className="resume-card-icon"><Layers3 size={17} aria-hidden="true" /></span><h3>{name}</h3><small>{pad(items.length)}</small></header>
        <div className="resume-skill-rows">{items.map((item, i) => {
          const {label,score}=splitSkillResult(item.result)
          return <div className="resume-skill-row" key={i}>
            <div><h4>{item.title || item.subtitle}</h4>
              {item.description && <p>{item.description}</p>}
              {item.period && <p>{item.period}</p>}
              {lines(label).map((result, r) => <p className="resume-skill-result" key={r}>{result}</p>)}
              <Details value={item.details} /><Tags value={item.tags} />
            </div>
            {score !== '' && <div className="resume-skill-score"><span className="resume-skill-level" title="熟练度">{score}</span><meter min={0} max={100} value={Number(score)} aria-label={item.title + '熟练度'} /></div>}
          </div>
        })}</div>
      </article>)}
    </div>
    {toolbelt.map(({name, items}) => <div className="resume-toolbelt" key={name}><p><Wrench size={15} aria-hidden="true" /> {name}</p><Tags value={items.map(e => e.title).join('\n')} /></div>)}
  </>
}
function Timeline({ entries, learning }: { entries: ResumeEntry[]; learning: boolean }) {
  return <div className="resume-timeline" data-tone={learning ? 'amber' : 'blue'}>
    {entries.map((item, index) => <article className="resume-timeline-item" data-reveal key={index}>
      <div className="resume-timeline-rail" aria-hidden="true"><span>{pad(index + 1)}</span></div>
      <div className="resume-timeline-card"><header><span className="resume-card-icon">{learning ? <GraduationCap size={19} aria-hidden="true" /> : <BriefcaseBusiness size={19} aria-hidden="true" />}</span><h3>{item.title || item.subtitle}</h3></header><EntryText item={item} /></div>
    </article>)}
  </div>
}

export default async function ResumePage() {
  const { content } = getResumeContent()
  const session = await getSession()
  const p = content.profile
  const name = p.showName ? p.name : ''
  const englishName = p.showName ? p.englishName : ''
  const eligibleMetrics = validEntries(content.engineering).filter(isHeroMetric).slice(0, 4)
  const sections = order.map(category => ({ category, entries: validEntries(content[category]).filter(e => category !== 'engineering' || !eligibleMetrics.includes(e)) })).filter(s => s.entries.length)
  const groupNames = [...new Set(content.skills.map(e => e.subtitle).filter(Boolean))].slice(0, 4)
  const firstSection = sections[0]?.category
  const publicContact = Boolean((p.showEmail && p.email) || (p.showPhone && p.phone))
  return <>
    <div className="resume-screen resume-shell">
      <ResumeMotion />
      {!session && <ResumeVisitNotice />}
      <div className="resume-noise" aria-hidden="true" />
      <div className="resume-wrap">
        <nav className="resume-nav" aria-label="简历导航">
          <Link className="resume-back" href="/">← 返回首页</Link>
          <div className="resume-nav-links">{sections.map(s => <a key={s.category} href={'#' + sectionInfo[s.category].id}>{labels[s.category]}</a>)}</div>
          <div className="resume-nav-actions">{session && <Link className="resume-edit-link" href="/resume/edit">编辑简历</Link>}</div>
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
              <div className="resume-profile-head"><div className="resume-avatar"><Code2 size={30} aria-hidden="true" /><i /></div><div>
              <p className="resume-profile-role">PROFILE / ABOUT</p>
              <h2>{name || '职业档案'}</h2>
              {englishName && <p className="resume-profile-english">{englishName}</p>}</div></div>
              {p.title && <p className="resume-profile-title">{p.title}</p>}
              <div className="resume-profile-meta">
                {p.experience && <span><BriefcaseBusiness size={15}/>{p.experience}</span>}
                {p.showLocation && p.location && <span><MapPin size={15}/>{p.location}</span>}
              </div>
              {publicContact && <div className="resume-profile-contact"><h3>公开信息 / CONTACT</h3>
                {p.showEmail && p.email && <a href={'mailto:' + p.email}><Mail size={15}/>{p.email}</a>}
                {p.showPhone && p.phone && <a href={'tel:' + p.phone.replace(/[^+\d]/g, '')}><Phone size={15}/>{p.phone}</a>}
              </div>}
              {p.availability && <div className="resume-profile-status"><p><i /> STATUS / 职业状态</p><div>{p.availability}</div></div>}
              <div className="resume-profile-actions"><PrintResume />{session && <Link href="/resume/edit" className="resume-edit-link">编辑简历</Link>}</div>
            </div>

          </aside>
          <div className="resume-main">
            {sections.map(({category, entries}, index) => <section className="resume-section" data-tone={sectionInfo[category].tone} key={category} id={sectionInfo[category].id} aria-labelledby={sectionInfo[category].id + '-title'}>
              <SectionHead category={category} index={index + 1} count={entries.length} />
              {category === 'engineering' ? <CapabilityGrid entries={entries} /> :
                category === 'projects' ? <ResumeProjects entries={entries} /> :
                category === 'skills' ? <SkillMatrix entries={entries} /> :
                <Timeline entries={entries} learning={category === 'education'} />}
            </section>)}
            {!sections.length && <p className="resume-empty">简历内容尚未完善。</p>}
          </div>
        </div>
      </div>
    </div>
    <ResumePrintEdition content={content} />
  </>
}

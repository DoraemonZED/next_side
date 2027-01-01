import './resume-print.css'
import { groupSkills, isHeroMetric, splitSkillResult, type ResumeContent, type ResumeEntry } from '@/lib/resumeSchema'

const rows = (items: ResumeEntry[]) => items.filter(item => Object.values(item).some(Boolean))
const lines = (value: string) => value.split(/\n+/).map(line => line.trim()).filter(Boolean)
// Legacy portfolio records contain bilingual section labels and card codes.
// They are visual labels, not resume facts, so do not repeat them on paper.
const displayLines = (value: string) => lines(value).filter(line => !/^(?:WORK EXPERIENCE|负责内容\s*\/\s*KEY RESPONSIBILITIES|参与项目\s*\/\s*SELECTED PROJECTS|专业能力\s*\/\s*LEARNING OUTCOME|在校实践\s*\/\s*ACADEMIC PROJECTS|PROFESSIONAL CERTIFICATE|[A-Z]+\s*\/\s*\d{2}|\d{2})$/i.test(line))
const prose = (value: string) => displayLines(value).map((line, index, all) =>
  index < all.length - 1 && !/[。！？；.!?;]$/.test(line) ? line + '；' : line
).join(' ')
function Section({ title, english, children }: { title: string; english: string; children: React.ReactNode }) {
  return <section className="rp-section"><h2>{title}<span>{english}</span></h2>{children}</section>
}

function Entry({ item, compact = false, summarizeDetails = false, academic = false }: { item: ResumeEntry; compact?: boolean; summarizeDetails?: boolean; academic?: boolean }) {
  // Past positions list their project names; implementation details are also
  // described by the selected projects and the full website portfolio.
  const details = displayLines(item.details)
  const detailNames = summarizeDetails ? [...new Set(details.map(line => line.split(/[：:]/, 1)[0].trim()))] : details
  return <article className={'rp-entry' + (compact ? ' rp-entry-compact' : '')}>
    <header className="rp-entry-head">
      <h3>{item.title || item.subtitle || '补充说明'}</h3>
      {item.period && <span className="rp-period">{lines(item.period).join(' · ')}</span>}
    </header>
    {item.title && prose(item.subtitle) && <p className="rp-subtitle">{prose(item.subtitle)}</p>}
    {!academic && item.description && <p>{prose(item.description)}</p>}
    {!!detailNames.length && <p className={summarizeDetails ? 'rp-project-list' : 'rp-details'}>{summarizeDetails ? <><b>项目</b> {detailNames.join(' · ')}</> : detailNames.map((point, i) => <span key={i}>{point}</span>)}</p>}
    {((!academic && item.tags) || item.result) && <p className="rp-entry-foot">
      {!academic && item.tags && <span><b>技术</b> {lines(item.tags).join(' / ')}</span>}
      {item.result && <span><b>{academic ? '证书' : '成果'}</b> {prose(item.result)}</span>}
    </p>}
  </article>
}

function SkillSummary({ entries }: { entries: ResumeEntry[] }) {
  const groups = groupSkills(entries)
  return <div className="rp-skill-summary">
    {groups.map(({name,items,toolbelt}) => {
      return <div key={name} className={'rp-skill-group' + (toolbelt ? ' rp-tool-group' : '')}>
        <strong>{name}</strong>
        <div className="rp-skill-names">{items.map((item, i) => {
          const {score} = splitSkillResult(item.result)
          return <span key={i}>{item.title || item.subtitle || '其他技能'}{score && <small>{score}</small>}</span>
        })}</div>
      </div>
    })}
  </div>
}

/** This is a paper-oriented resume, not a printout of the site. Skills are
 * summarized into categories; the detailed portfolio remains on the web. */
export default function ResumePrintEdition({ content }: { content: ResumeContent }) {
  const profile = content.profile
  const name = profile.showName ? profile.name : ''
  const englishName = profile.showName ? profile.englishName : ''
  const contacts = [profile.experience, profile.showLocation ? profile.location : '',
    profile.showEmail ? profile.email : '', profile.showPhone ? profile.phone : ''].filter(Boolean)
  const work = rows(content.work), education = rows(content.education), skills = rows(content.skills)
  const engineering = rows(content.engineering), projects = rows(content.projects)
  const metrics = engineering.filter(isHeroMetric).slice(0, 4)
  const capabilities = engineering.filter(entry => !metrics.includes(entry))
  const secondPage = projects.length > 0 || capabilities.length > 0
  return <div className="resume-print-only cv-shell" aria-label="打印版简历">
    <article className="rp-paper">
      <div className="rp-page">
        <header className="rp-header">
          <p className="rp-label">CURRICULUM VITAE <span>个人简历</span></p>
          <div className="rp-header-main">
            <div>
              <h1>{name || englishName || profile.title || '个人简历'}</h1>
              {name && englishName && <p className="rp-english">{englishName}</p>}
              {(name || englishName) && profile.title && <p className="rp-role">{profile.title}</p>}
            </div>
            {!!contacts.length && <div className="rp-contact">{contacts.map((item, i) => <span key={i}>{item}</span>)}</div>}
          </div>
          {profile.availability && <p className="rp-availability">{prose(profile.availability)}</p>}
          {profile.summary && <p className="rp-summary">{prose(profile.summary)}</p>}
          {!!metrics.length && <div className="rp-metrics">{metrics.map((metric, i) => <div key={i}>
            <strong>{metric.result}</strong><div><b>{metric.title}</b>{metric.description && <small>{metric.description}</small>}</div>
          </div>)}</div>}
        </header>
        {!!work.length && <Section title="工作经历" english="EXPERIENCE">{work.map((item, i) => <Entry key={i} item={item} summarizeDetails />)}</Section>}
        {!!education.length && <Section title="教育经历" english="EDUCATION">{education.map((item, i) => <Entry key={i} item={item} summarizeDetails academic />)}</Section>}
        {!!skills.length && <Section title="专业技能" english="TECHNICAL SKILLS"><SkillSummary entries={skills} /></Section>}
      </div>
      {secondPage && <div className="rp-page rp-page-secondary">
        <header className="rp-running-head"><strong>{name || englishName || profile.title || '个人简历'}</strong><span>PROJECTS & ENGINEERING · 项目与工程能力</span></header>
        {!!projects.length && <Section title="代表项目" english="SELECTED PROJECTS">{projects.map((item, i) => <Entry key={i} item={item} />)}</Section>}
        {!!capabilities.length && <Section title="工程能力" english="ENGINEERING"><div className="rp-capability-grid">
          {capabilities.map((item, i) => <Entry key={i} item={item} compact />)}
        </div></Section>}
      </div>}
    </article>
  </div>
}

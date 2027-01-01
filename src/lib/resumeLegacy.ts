import { emptyEntry, emptyResume, type ResumeEntry, type ResumeContent } from './resumeSchema'

type Obj = Record<string, unknown>
const record = (v: unknown): Obj => v && typeof v === 'object' && !Array.isArray(v) ? v as Obj : {}
const list = (v: unknown): unknown[] => Array.isArray(v) ? v : []
const s = (v: unknown): string => typeof v === 'string' || typeof v === 'number' ? String(v) : ''
const lines = (...values: string[]): string => [...new Set(values.map(x => x.trim()).filter(Boolean))].join('\n')
const strings = (v: unknown): string => lines(...list(v).map(s))
const row = (data: Partial<ResumeEntry>): ResumeEntry => ({ ...emptyEntry(), ...data })

/** Map the legacy data by semantic fields. Original JSON remains in resume_content. */
export function migrateLegacyResume(value: unknown): ResumeContent {
  const old = record(value)
  // A malformed legacy record must not silently become an empty resume.
  if (!old.profile || !old.hero || !Array.isArray(old.history) || !Array.isArray(old.projects) ||
      !Array.isArray(old.skillGroups) || !Array.isArray(old.engineering))
    throw new Error('旧简历结构无法迁移，请保留数据库备份并检查格式。')
  const site = record(old.site), hero = record(old.hero), p = record(old.profile)
  const result = emptyResume()
  result.profile = {
    ...result.profile,
    name: s(p.name) || s(hero.name),
    englishName: s(p.englishName),
    title: s(p.role) || s(hero.overline),
    phone: s(p.phone) || s(p.displayPhone),
    email: s(site.contactEmail),
    location: s(p.location),
    experience: s(p.experience),
    availability: lines(s(p.status), s(p.statusDetail), s(hero.availability)),
    summary: lines(...list(hero.summary).map(s), s(p.bio)),
  }
  // Keep visibility false until an administrator expressly enables each field.
  for (const item of list(old.history)) {
    const h = record(item), side = record(h.sideInfo), detail = record(h.detail), projects = record(h.projects), credential = record(h.credential)
    const category = h.type === 'education' ? 'education' : 'work'
    result[category].push(row({
      title: s(h.title), period: s(h.date), subtitle: lines(s(h.eyebrow), s(side.text), s(side.badge)),
      description: lines(s(detail.label), strings(detail.items)),
      details: lines(s(projects.label), ...list(projects.items).map(item => {
        const x = record(item); return [s(x.name), s(x.summary)].filter(Boolean).join('：')
      })),
      tags: strings(h.tags), result: lines(s(credential.label), s(credential.value)),
    }))
  }
  for (const item of list(old.projects)) {
    const p = record(item)
    result.projects.push(row({
      title: s(p.title), subtitle: lines(s(p.role), s(p.code)),
      description: s(p.intro), details: lines(strings(p.points), strings(p.architecture)),
      tags: strings(p.stack), result: [s(p.metric), s(p.value)].filter(Boolean).join('：'),
    }))
  }
  for (const group of list(old.skillGroups)) {
    const g = record(group)
    for (const skill of list(g.skills)) {
      const x = record(skill)
      result.skills.push(row({ title: s(x.name), subtitle: s(g.label), description: lines(s(x.note), s(g.note)), result: lines(s(g.badge), s(x.level)) }))
    }
  }
  for (const skill of list(old.otherSkills)) result.skills.push(row({ title: s(skill), subtitle: '其他技能' }))
  for (const entry of [...list(old.capabilities), ...list(old.engineering)]) {
    const x = record(entry)
    result.engineering.push(row({ title: s(x.title), description: s(x.text), tags: strings(x.tags), subtitle: s(x.no) }))
  }
  for (const item of list(hero.stats)) {
    const x = record(item)
    result.engineering.push(row({ title: s(x.label), description: s(x.note), result: s(x.value) }))
  }
  return result
}

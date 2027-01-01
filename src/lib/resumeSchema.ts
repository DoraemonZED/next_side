export const resumeCategories = ['education', 'work', 'skills', 'projects', 'engineering'] as const
export type ResumeCategory = typeof resumeCategories[number]

export const profileFields = ['name', 'englishName', 'title', 'email', 'phone', 'location', 'experience', 'availability', 'summary'] as const
export const visibilityFields = ['showName', 'showEmail', 'showPhone', 'showLocation'] as const
export const entryFields = ['title', 'subtitle', 'period', 'description', 'details', 'tags', 'result'] as const

export type ResumeProfile = Record<typeof profileFields[number], string> & Record<typeof visibilityFields[number], boolean>
export type ResumeEntryField = typeof entryFields[number]
export type ResumeEntry = Record<ResumeEntryField, string>
export type ResumeContent = { profile: ResumeProfile } & Record<ResumeCategory, ResumeEntry[]>
export type ResumeDocument = { revision: number; content: ResumeContent }
/** Transport/snapshot can omit unused entry fields; storage remains compatible. */
export type ResumeInput = { profile: ResumeProfile } & Record<ResumeCategory, Partial<ResumeEntry>[]>

export function emptyEntry(): ResumeEntry {
  return { title: '', subtitle: '', period: '', description: '', details: '', tags: '', result: '' }
}
export function emptyResume(): ResumeContent {
  return {
    profile: { name: '', englishName: '', title: '', email: '', phone: '', location: '', experience: '', availability: '', summary: '',
      showName: false, showEmail: false, showPhone: false, showLocation: false },
    education: [], work: [], skills: [], projects: [], engineering: [],
  }
}
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
function validText(value: unknown, max = 12000): value is string {
  return typeof value === 'string' && value.length <= max
}
export function validateResume(value: unknown): value is ResumeInput {
  if (!object(value) || !object(value.profile)) return false
  const profile = value.profile
  if (!profileFields.every(key => validText(profile[key], key === 'summary' ? 20000 : 1000))) return false
  if (!visibilityFields.every(key => typeof profile[key] === 'boolean')) return false
  if (profile.showEmail && profile.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email as string)) return false
  if (profile.showPhone && profile.phone && !/^[+\d\s().-]+$/.test(profile.phone as string)) return false
  return resumeCategories.every(category => {
    const list = value[category]
    return Array.isArray(list) && list.length <= 200 && list.every(item =>
      object(item) && entryFields.every(key => item[key] === undefined || validText(item[key], key === 'title' || key === 'subtitle' || key === 'period' ? 1000 : 12000))
    )
  })
}
/** Explicit projection prevents arbitrary keys from entering DB, snapshots or props. */
export function normalizedResume(value: ResumeInput): ResumeContent {
  const result = emptyResume()
  for (const key of profileFields) result.profile[key] = value.profile[key].trim()
  for (const key of visibilityFields) result.profile[key] = value.profile[key]
  for (const category of resumeCategories) {
    result[category] = value[category].map(entry =>
      Object.fromEntries(entryFields.map(key => [key, (entry[key] ?? '').trim()])) as ResumeEntry)
  }
  return result
}

/** The hero's four indicators are independent from engineering capability cards. */
export const isHeroMetric = (entry: ResumeEntry) => Boolean(
  entry.title && entry.result && !entry.subtitle && !entry.period && !entry.tags && !entry.details
  && entry.result.length <= 12 && entry.description.length <= 28
)
export const isToolEntry = (entry: ResumeEntry) => Boolean(
  entry.title && !entry.description && !entry.details && !entry.period && !entry.result && !entry.tags
)
export function groupSkills(entries: ResumeEntry[]) {
  const groups = new Map<string, ResumeEntry[]>()
  for (const entry of entries) {
    const name = entry.subtitle || '技术与工具'
    const items=groups.get(name) ?? []
    items.push(entry)
    groups.set(name,items)
  }
  return [...groups].map(([name, items]) => ({name,items,toolbelt:items.every(isToolEntry)}))
}
export function splitSkillResult(value:string) {
  const parts = value.split(/\n+/).map(v=>v.trim()).filter(Boolean)
  const last = parts.at(-1)
  const isScore = last !== undefined && /^\d{1,3}$/.test(last) && Number(last) <= 100
  return {label:(isScore ? parts.slice(0,-1) : parts).join('\n'),score:isScore ? last : ''}
}
/** Omits empty unused fields from the actual save/recovery template. Nonempty
 * legacy fields are always retained; no data is silently removed. */
export function compactResumeContent(content: ResumeContent): ResumeInput {
  const compact = {profile:{...content.profile}} as ResumeInput
  for (const category of resumeCategories) {
    compact[category] = content[category].map(entry => Object.fromEntries(
      entryFields.filter(key => entry[key] !== '').map(key => [key,entry[key]])
    ))
  }
  return compact
}

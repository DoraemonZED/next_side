export const resumeCategories = ['education', 'work', 'skills', 'projects', 'engineering'] as const
export type ResumeCategory = typeof resumeCategories[number]

export const profileFields = ['name', 'englishName', 'title', 'email', 'phone', 'location', 'experience', 'availability', 'summary'] as const
export const visibilityFields = ['showName', 'showEmail', 'showPhone', 'showLocation'] as const
export const entryFields = ['title', 'subtitle', 'period', 'description', 'details', 'tags', 'result'] as const

export type ResumeProfile = Record<typeof profileFields[number], string> & Record<typeof visibilityFields[number], boolean>
export type ResumeEntry = Record<typeof entryFields[number], string>
export type ResumeContent = { profile: ResumeProfile } & Record<ResumeCategory, ResumeEntry[]>
export type ResumeDocument = { revision: number; content: ResumeContent }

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
export function validateResume(value: unknown): value is ResumeContent {
  if (!object(value) || !object(value.profile)) return false
  const profile = value.profile
  if (!profileFields.every(key => validText(profile[key], key === 'summary' ? 20000 : 1000))) return false
  if (!visibilityFields.every(key => typeof profile[key] === 'boolean')) return false
  if (profile.showEmail && profile.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email as string)) return false
  if (profile.showPhone && profile.phone && !/^[+\d\s().-]+$/.test(profile.phone as string)) return false
  return resumeCategories.every(category => {
    const list = value[category]
    return Array.isArray(list) && list.length <= 200 && list.every(item =>
      object(item) && entryFields.every(key => validText(item[key], key === 'title' || key === 'subtitle' || key === 'period' ? 1000 : 12000))
    )
  })
}
/** Explicit projection prevents arbitrary keys from entering DB, snapshots or props. */
export function normalizedResume(value: ResumeContent): ResumeContent {
  const result = emptyResume()
  for (const key of profileFields) result.profile[key] = value.profile[key].trim()
  for (const key of visibilityFields) result.profile[key] = value.profile[key]
  for (const category of resumeCategories) {
    result[category] = value[category].map(entry =>
      Object.fromEntries(entryFields.map(key => [key, entry[key].trim()])) as ResumeEntry)
  }
  return result
}

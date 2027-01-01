import 'server-only'
import path from 'node:path'
import db from '@/lib/db'
import { runtimeDataDirectory } from '@/lib/runtimePaths'
import { readResume, updateResume } from './resumeStorage'
export type { ResumeContent, ResumeDocument } from './resumeSchema'
export { ResumeConflictError } from './resumeStorage'

const dbPath = path.join(runtimeDataDirectory('db'), 'db.sqlite3')
export function getResumeContent() { return readResume(db) }
export function saveResumeContent(content: unknown, revision: unknown) {
  return updateResume(db, dbPath, content, revision)
}

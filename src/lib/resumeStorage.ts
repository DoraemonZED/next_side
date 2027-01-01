import type Database from 'better-sqlite3'
import { emptyResume, normalizedResume, resumeCategories, profileFields, visibilityFields,
  entryFields, validateResume, type ResumeContent, type ResumeDocument, type ResumeCategory, type ResumeEntry } from './resumeSchema'
import { migrateLegacyResume } from './resumeLegacy'
import { loadResumeSnapshot, writeResumeSnapshot } from './resumeSnapshot'

export class ResumeConflictError extends Error {
  constructor() { super('简历已在其他窗口更新，请重新载入后编辑。') }
}

function readUnlocked(db: Database.Database): ResumeDocument | null {
  const row = db.prepare('SELECT * FROM resume_profile WHERE id=1').get() as Record<string, unknown> | undefined
  if (!row) return null
  const content = emptyResume()
  for (const key of profileFields) content.profile[key] = String(row[key] ?? '')
  for (const key of visibilityFields) content.profile[key] = row[key] === 1
  const entries = db.prepare('SELECT * FROM resume_entries ORDER BY category,position').all() as Record<string, unknown>[]
  for (const row of entries) {
    const category = row.category as ResumeCategory
    if (!resumeCategories.includes(category)) throw new Error('简历类别无效。')
    content[category].push(Object.fromEntries(entryFields.map(key => [key, String(row[key] ?? '')])) as ResumeEntry)
  }
  return { revision: Number(row.revision), content }
}

export function readResume(db: Database.Database): ResumeDocument {
  return db.transaction(() => readUnlocked(db))() ?? { revision: 0, content: emptyResume() }
}

function writeUnlocked(db: Database.Database, document: ResumeDocument): void {
  const content = document.content
  const keys = [...profileFields, ...visibilityFields]
  const sql = 'INSERT INTO resume_profile(id,revision,' + keys.join(',') + ') VALUES(1,?,' +
    keys.map(() => '?').join(',') + ') ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,' +
    keys.map(k => k + '=excluded.' + k).join(',')
  db.prepare(sql).run(document.revision, ...profileFields.map(k => content.profile[k]), ...visibilityFields.map(k => Number(content.profile[k])))
  db.prepare('DELETE FROM resume_entries').run()
  const insert = db.prepare('INSERT INTO resume_entries(category,position,' + entryFields.join(',') + ') VALUES(' +
    ['?', '?', ...entryFields.map(() => '?')].join(',') + ')')
  for (const category of resumeCategories)
    content[category].forEach((entry, position) => insert.run(category, position, ...entryFields.map(key => entry[key])))
}

/** DB is authoritative. Keep the immediate lock while reading and atomically replacing
 * the snapshot, so no old revision can be written after a newer one. */
export function repairResumeSnapshot(db: Database.Database, dbPath: string): boolean {
  try {
    db.transaction(() => {
      const current = readUnlocked(db)
      if (current) writeResumeSnapshot(dbPath, current)
    }).immediate()
    return true
  } catch {
    console.warn('[Resume] 快照同步失败；SQLite 中的数据仍然有效。')
    return false
  }
}

export function initializeResume(db: Database.Database, dbPath: string): void {
  db.transaction(() => {
    if (readUnlocked(db)) return
    const legacyTable = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='resume_content'").get()
    const legacy = legacyTable ? db.prepare('SELECT content FROM resume_content WHERE id=1').get() as { content: string } | undefined : undefined
    let initial: ResumeDocument
    if (legacy) {
      // Existing DB data outranks an external snapshot, and is never deleted.
      let content: ResumeContent
      try { content = migrateLegacyResume(JSON.parse(legacy.content)) } catch {
        throw new Error('旧简历迁移失败，原始数据库记录保留。')
      }
      if (!validateResume(content)) throw new Error('旧简历字段无法通过迁移校验，原始数据保留。')
      initial = { revision: 1, content: normalizedResume(content) }
    } else {
      initial = loadResumeSnapshot(dbPath) ?? { revision: 1, content: emptyResume() }
    }
    writeUnlocked(db, initial)
    const verified = readUnlocked(db)
    if (!verified || JSON.stringify(verified) !== JSON.stringify(initial))
      throw new Error('简历迁移核验失败，事务已回滚。')
  }).immediate()
  repairResumeSnapshot(db, dbPath)
}

export function updateResume(db: Database.Database, dbPath: string, value: unknown, expectedRevision: unknown): { document: ResumeDocument; snapshotSynced: boolean } {
  if (!validateResume(value) || !Number.isSafeInteger(expectedRevision) || Number(expectedRevision) < 0)
    throw new Error('请检查简历字段格式、联系方式和长度。')
  const content = normalizedResume(value)
  const document = db.transaction(() => {
    const prior = readUnlocked(db)
    if ((prior?.revision ?? 0) !== expectedRevision) throw new ResumeConflictError()
    const document = { revision: (prior?.revision ?? 0) + 1, content }
    writeUnlocked(db, document)
    return document
  }).immediate()
  return { document, snapshotSynced: repairResumeSnapshot(db, dbPath) }
}

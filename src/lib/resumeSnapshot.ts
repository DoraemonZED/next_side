import fs from 'node:fs'
import path from 'node:path'
import { randomBytes } from 'node:crypto'
import { validateResume, normalizedResume, compactResumeContent, type ResumeDocument } from './resumeSchema'

const key = 'RESUME_DATA_B64'
const matches = /^\s*(?:export\s+)?RESUME_DATA_B64\s*=/
function readEnv(file: string): string {
  try {
    const info = fs.lstatSync(file)
    if (!info.isFile() || info.isSymbolicLink()) throw new Error('invalid env file')
    return fs.readFileSync(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return ''
    throw error
  }
}
export function loadResumeSnapshot(dbPath: string): ResumeDocument | null {
  const text = readEnv(path.join(path.dirname(dbPath), '.env'))
  const entries = text.split(/\r?\n/).filter(line => matches.test(line))
  if (!entries.length) return null
  if (entries.length !== 1) throw new Error('简历快照配置重复。')
  try {
    const encoded = entries[0].slice(entries[0].indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2')
    if (!encoded || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length > 16_000_000) throw new Error()
    const v = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8')) as ResumeDocument
    if (!Number.isSafeInteger(v.revision) || v.revision < 1 || !validateResume(v.content)) throw new Error()
    return { revision: v.revision, content: normalizedResume(v.content) }
  } catch {
    throw new Error('简历快照无效，未自动恢复。')
  }
}
/** Invoke only while holding DB write lock, so concurrent save/repair operations serialize. */
export function writeResumeSnapshot(dbPath: string, value: ResumeDocument): void {
  const dir = path.dirname(dbPath), target = path.join(dir, '.env')
  const previous = readEnv(target)
  const encoded = Buffer.from(JSON.stringify({revision:value.revision,content:compactResumeContent(value.content)}), 'utf8').toString('base64')
  const newline = previous.includes('\r\n') ? '\r\n' : '\n'
  // Preserve all unrelated lines, their newline style and trailing line endings.
  const lines = previous.split(/\r?\n/)
  let found = false
  const merged = lines.flatMap(line => {
    if (!matches.test(line)) return [line]
    if (found) return []
    found = true
    return [key + '=' + encoded]
  })
  let contents = merged.join(newline)
  if (!found) contents = (previous ? previous.replace(/\r?\n?$/, '') + newline : '') + key + '=' + encoded + newline
  if (contents === previous) {
    fs.chmodSync(target, 0o600)
    return
  }
  const temp = path.join(dir, '.resume-env-' + randomBytes(12).toString('hex'))
  let fd: number | undefined
  try {
    fd = fs.openSync(temp, 'wx', 0o600)
    fs.writeFileSync(fd, contents, 'utf8')
    fs.fsyncSync(fd)
    fs.closeSync(fd); fd = undefined
    fs.renameSync(temp, target)
    fs.chmodSync(target, 0o600)
    const dirFd = fs.openSync(dir, 'r')
    try { fs.fsyncSync(dirFd) } finally { fs.closeSync(dirFd) }
  } finally {
    if (fd !== undefined) fs.closeSync(fd)
    try { fs.unlinkSync(temp) } catch { /* temp was renamed or not created */ }
  }
}

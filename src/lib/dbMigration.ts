import type Database from 'better-sqlite3'
import fs from 'node:fs'
import path from 'node:path'

/** Fresh DB uses the complete schema; existing DB applies only missing versions.
 * The upgrade and its version marker are one SQLite transaction. */
export function runDatabaseMigrations(db: Database.Database): void {
  const directory = path.join(process.cwd(), 'migrations')
  const schema = fs.readFileSync(path.join(directory, 'schema.sql'), 'utf8')
  const target = Number(schema.match(/^\s*PRAGMA user_version\s*=\s*(\d+)\s*;\s*$/m)?.[1])
  if (!Number.isSafeInteger(target) || target < 1) throw new Error('schema.sql 缺少有效版本号')

  db.transaction(() => {
    const current = Number(db.pragma('user_version', {simple:true}))
    if (current > target) throw new Error('数据库版本高于程序版本，请使用匹配的代码')
    if (current === target) return
    const empty = !db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' LIMIT 1").get()
    if (current === 0 && empty) {
      db.exec(schema)
    } else {
      const files = fs.readdirSync(directory)
      for (let version = current + 1; version <= target; version++) {
        const matches = files.filter(file => /^(\d+)_.+\.sql$/.test(file) && Number(file.split('_')[0]) === version)
        if (matches.length !== 1) throw new Error(`缺少或重复数据库迁移版本 ${version}`)
        db.exec(fs.readFileSync(path.join(directory, matches[0]), 'utf8'))
        db.pragma(`user_version = ${version}`)
      }
    }
    console.log(`[Database] 结构版本 ${current} → ${target}`)
  }).immediate()
}

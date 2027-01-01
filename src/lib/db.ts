import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'path';
import { runDatabaseMigrations } from './dbMigration';
import { runtimeDataDirectory } from './runtimePaths';
import { initializeResume } from './resumeStorage';
import { isSiteBuild, loadRuntimeEnv } from './runtimeEnv';

loadRuntimeEnv();

/** Opens the persistent SQLite file shared through the db volume. */
function openDatabase(): Database.Database {
  if (isSiteBuild()) return new Database(':memory:');
  const directory = runtimeDataDirectory('db');
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const filename = path.join(directory, 'db.sqlite3');
  const database = new Database(filename);
  fs.chmodSync(filename, 0o600);
  return database;
}

/** Creates the configured administrator exactly once, after table migrations. */
function createInitialAdminIfNeeded(db: Database.Database): void {
  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  if (userCount.count > 0) return;

  const username = process.env.INITIAL_ADMIN_USERNAME?.trim() || 'admin';
  const password = process.env.INITIAL_ADMIN_PASSWORD;
  if (!password) {
    throw new Error('用户表为空，请在 db/.env 配置 INITIAL_ADMIN_PASSWORD 后再启动。');
  }
  db.prepare("INSERT INTO users (username, password) VALUES (?, ?)")
    .run(username, bcrypt.hashSync(password, 12));
  console.log('[Database] 已创建首次管理员');
}

const db = openDatabase();
db.pragma('busy_timeout = 5000');
db.pragma('foreign_keys = ON');
runDatabaseMigrations(db);
if (!isSiteBuild()) {
  createInitialAdminIfNeeded(db);
  initializeResume(db, path.join(runtimeDataDirectory('db'), 'db.sqlite3'));
}

export default db;

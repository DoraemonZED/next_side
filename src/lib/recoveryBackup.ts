import { mkdtemp, readFile, rm, lstat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import AdmZip from 'adm-zip';
import { readResume } from './resumeStorage';
import { writeResumeSnapshot } from './resumeSnapshot';

export interface RecoveryBackup {
  buffer: Buffer;
  filename: string;
  sizeInBytes: number;
}

/** Package the active db/ directory, not its recursive historical rollbacks.
 * SQLite's backup API captures committed WAL contents consistently, while
 * the copied .env has its resume recovery snapshot aligned to this DB. */
export async function createRecoveryBackup(
  db: Database.Database,
  dataDirectory: string,
  now = new Date(),
): Promise<RecoveryBackup> {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'moke-recovery-'));
  try {
    const config = path.join(dataDirectory, '.env');
    const info = await lstat(config);
    if (!info.isFile() || info.isSymbolicLink()) throw new Error('缺少有效的私有配置 db/.env');
    const dbFile = path.join(directory, 'db.sqlite3');
    await db.backup(dbFile);
    const envFile = path.join(directory, '.env');
    await writeFile(envFile, await readFile(config), { mode: 0o600 });
    const snapshot = new Database(dbFile, { readonly:true, fileMustExist:true });
    try {
      const document = readResume(snapshot);
      if (document.revision > 0) writeResumeSnapshot(dbFile, document);
    } finally { snapshot.close(); }

    const zip = new AdmZip();
    zip.addFile('db/', Buffer.alloc(0), '', 0o700);
    zip.addFile('db/db.sqlite3', await readFile(dbFile), '', 0o600);
    zip.addFile('db/.env', await readFile(envFile), '', 0o600);
    const buffer = zip.toBuffer();
    if (buffer.length > 18 * 1024 * 1024) throw new Error('恢复包超过18MB，请使用服务器私有备份方式');
    const stamp = now.toISOString().replace(/[:.]/g, '-');
    return { buffer, filename: 'moke-db-' + stamp + '.zip', sizeInBytes: buffer.length };
  } finally { await rm(directory, {recursive:true, force:true}); }
}

import { DatabaseSync, backup } from 'node:sqlite';
import { mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
const dir = process.env.BACKUP_DIR || '/backups';
mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(process.env.DB_PATH || '/data/mahjong.sqlite', { readOnly: true });
const file = resolve(dir, `mahjong-${new Date().toISOString().replaceAll(':', '-')}.sqlite`);
await backup(db, file);
db.close();
const verify = new DatabaseSync(file, { readOnly: true });
if (verify.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok')
  throw new Error('Backup integrity check failed');
verify.close();
const files = readdirSync(dir)
  .filter((f) => /^mahjong-.*\.sqlite$/.test(f))
  .sort()
  .reverse();
for (const f of files.slice(30)) unlinkSync(resolve(dir, f));
console.log('Verified backup:', file);

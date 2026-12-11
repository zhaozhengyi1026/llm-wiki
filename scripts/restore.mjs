import { constants, copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const [snapshot, target] = process.argv.slice(2);
if (!snapshot || !target) {
  console.error('Usage: npm run restore -- backup.sqlite new-workspace.sqlite');
  process.exit(2);
}
const db = new DatabaseSync(resolve(snapshot), { readOnly: true });
try {
  const check = db.prepare('PRAGMA integrity_check').all();
  const tables = new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(row => row.name));
  if (check.length !== 1 || Object.values(check[0])[0] !== 'ok' || !['sources', 'pages', 'evidence'].every(table => tables.has(table))) {
    throw new Error('备份未通过完整性或知识库格式检查。');
  }
  const sources = db.prepare('SELECT count(*) AS count FROM sources').get().count;
  mkdirSync(dirname(resolve(target)), { recursive: true });
  copyFileSync(resolve(snapshot), resolve(target), constants.COPYFILE_EXCL);
  console.log(`已验证并恢复 ${sources} 份资料至新文件。`);
} finally {
  db.close();
}

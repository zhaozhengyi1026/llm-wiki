import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const [workspace, role = 'viewer', config = 'data/team/workspaces.json'] = process.argv.slice(2);
if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(workspace || '') || !['viewer', 'editor', 'admin'].includes(role)) {
  throw new Error('用法 npm run invite -- 工作区 viewer|editor|admin [工作区配置文件]');
}
const path = resolve(config);
mkdirSync(dirname(path), { recursive: true });
const lock = path + '.lock';
writeFileSync(lock, '', { flag: 'wx', mode: 0o600 });
const temporary = path + '.' + randomUUID() + '.tmp';
try {
  const accounts = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : [];
  if (!Array.isArray(accounts)) throw new Error('工作区配置格式无效。');
  const token = randomBytes(32).toString('base64url');
  accounts.push({ workspace, role, token });
  writeFileSync(temporary, JSON.stringify(accounts, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  renameSync(temporary, path);
  console.log(`工作区 ${workspace} · ${role}\n登录令牌 ${token}`);
} finally {
  if (existsSync(temporary)) unlinkSync(temporary);
  unlinkSync(lock);
}

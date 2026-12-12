import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const args = process.argv.slice(2);
const list = args[0] === '--list';
const rotate = args[0] === '--rotate';
const [workspace, accountOrRole = 'viewer', config] = rotate ? args.slice(1) : args;
const path = resolve((list ? args[1] : config) || 'data/team/workspaces.json');
const accountId = account => account.owner ?? createHash('sha256').update(account.token).digest('hex');
if (list) {
  const entries = JSON.parse(readFileSync(path, 'utf8'));
  console.table(entries.map(account => ({ workspace: account.workspace, role: account.role, accountId: accountId(account) })));
  process.exit(0);
}
if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(workspace || '') ||
    (rotate ? !/^[a-f0-9]{64}$/.test(accountOrRole) : !['viewer', 'editor', 'admin'].includes(accountOrRole))) {
  throw new Error('用法 npm run invite -- 工作区 viewer|editor|admin [配置文件]，或 npm run rotate-token -- 工作区 账号标识 [配置文件]');
}
mkdirSync(dirname(path), { recursive: true });
const lock = path + '.lock';
writeFileSync(lock, '', { flag: 'wx', mode: 0o600 });
const temporary = path + '.' + randomUUID() + '.tmp';
try {
  const accounts = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : [];
  if (!Array.isArray(accounts)) throw new Error('工作区配置格式无效。');
  const token = randomBytes(32).toString('base64url');
  const existing = rotate && accounts.find(account => account.workspace === workspace && accountId(account) === accountOrRole);
  if (rotate && !existing) throw new Error('找不到指定账号。');
  const account = existing || { workspace, role: accountOrRole };
  account.owner = existing ? accountId(existing) : accountId({ token });
  account.token = token;
  if (!existing) accounts.push(account);
  writeFileSync(temporary, JSON.stringify(accounts, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  renameSync(temporary, path);
  console.log(`工作区 ${workspace} · ${account.role}\n账号标识 ${account.owner}\n新访问令牌 ${token}`);
  if (rotate) console.log('请重启工作台加载新令牌并撤销原浏览器会话。');
} finally {
  if (existsSync(temporary)) unlinkSync(temporary);
  unlinkSync(lock);
}

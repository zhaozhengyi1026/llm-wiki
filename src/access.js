import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WikiError } from './wiki.js';

const roles = new Set(['viewer', 'editor', 'admin']);
const digest = value => createHash('sha256').update(value).digest();

export function workspaceAccess(configPath, dataDir, open) {
  if (!configPath) return null;
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  if (!Array.isArray(config) || !config.length) throw new Error('工作区配置需要一个非空数组。');
  const workspaces = new Map();
  const accounts = new Map();
  const usedTokens = new Set();
  for (const entry of config) {
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(entry?.workspace) || !/^[a-zA-Z0-9_-]{24,160}$/.test(entry?.token) || !roles.has(entry.role)) {
      throw new Error('工作区配置包含无效的名称、令牌或角色。');
    }
    const hash = digest(entry.token);
    const key = hash.toString('hex');
    if (usedTokens.has(key)) throw new Error('工作区令牌必须唯一。');
    usedTokens.add(key);
    accounts.set(key, { workspace: entry.workspace, role: entry.role, hash });
  }

  function lookup(token) {
    const hash = digest(token || '');
    const account = accounts.get(hash.toString('hex'));
    if (!account || !timingSafeEqual(account.hash, hash)) throw new WikiError('请先登录工作区。', 401);
    if (!workspaces.has(account.workspace)) workspaces.set(account.workspace, open(join(dataDir, `workspace-${account.workspace}.sqlite`)));
    return { workspace: account.workspace, role: account.role, owner: hash.toString('hex'), wiki: workspaces.get(account.workspace) };
  }

  return {
    lookup,
    authorize(request, permission) {
      const bearer = request.headers.authorization?.match(/^Bearer ([a-zA-Z0-9_-]+)$/)?.[1];
      const saved = request.headers.cookie?.match(/(?:^|;\s*)wiki_access=([a-zA-Z0-9_-]+)/)?.[1];
      const account = lookup(bearer || saved);
      if ((permission === 'admin' && account.role !== 'admin') || (permission === 'write' && account.role === 'viewer')) throw new WikiError('当前角色没有这项操作权限。', 403);
      return account;
    },
    close: () => { for (const wiki of workspaces.values()) wiki.close(); }
  };
}

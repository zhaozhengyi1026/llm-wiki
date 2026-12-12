import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { WikiError } from './wiki.js';

const roles = new Set(['viewer', 'editor', 'admin']);
const digest = value => createHash('sha256').update(value).digest();

export function workspaceAccess(configPath, dataDir, open, { sessionSeconds = 8 * 3600, clock = Date.now } = {}) {
  if (!configPath) return null;
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  if (!Array.isArray(config) || !config.length) throw new Error('工作区配置需要一个非空数组。');
  const workspaces = new Map();
  const accounts = new Map();
  const owners = new Set();
  const sessions = new Map();
  for (const entry of config) {
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(entry?.workspace) || !/^[a-zA-Z0-9_-]{24,160}$/.test(entry?.token) || !roles.has(entry.role)) {
      throw new Error('工作区配置包含无效的名称、令牌或角色。');
    }
    const hash = digest(entry.token);
    const key = hash.toString('hex');
    const owner = entry.owner ?? key;
    const identity = `${entry.workspace}:${owner}`;
    if (accounts.has(key) || !/^[a-f0-9]{64}$/.test(owner) || owners.has(identity)) throw new Error('工作区令牌和账号标识必须唯一。');
    owners.add(identity);
    accounts.set(key, { workspace: entry.workspace, role: entry.role, hash, owner });
  }

  function tokenAccount(token) {
    const hash = digest(token || '');
    const account = accounts.get(hash.toString('hex'));
    if (!account || !timingSafeEqual(account.hash, hash)) throw new WikiError('请先登录工作区。', 401);
    return account;
  }

  function withWiki({ workspace, role, owner }) {
    if (!workspaces.has(workspace)) workspaces.set(workspace, open(join(dataDir, `workspace-${workspace}.sqlite`), workspace));
    return { workspace, role, owner, wiki: workspaces.get(workspace) };
  }

  const sessionId = request => request.headers.cookie?.match(/(?:^|;\s*)wiki_session=([a-zA-Z0-9_-]{43})(?:;|$)/)?.[1];
  function revoke(request) { sessions.delete(sessionId(request)); }

  return {
    lookup: token => withWiki(tokenAccount(token)),
    login(token, request) {
      const { workspace, role, owner } = tokenAccount(token);
      revoke(request);
      const now = clock();
      let count = 0;
      for (const [id, session] of sessions) {
        if (session.expires <= now) sessions.delete(id);
        else if (session.account.workspace === workspace && session.account.owner === owner && ++count >= 8) sessions.delete(id);
      }
      const id = randomBytes(32).toString('base64url');
      sessions.set(id, { account: { workspace, role, owner }, expires: now + sessionSeconds * 1000 });
      return { id, maxAge: sessionSeconds, workspace, role };
    },
    revoke,
    authorize(request, permission) {
      const bearer = request.headers.authorization?.match(/^Bearer ([a-zA-Z0-9_-]+)$/)?.[1];
      const id = sessionId(request);
      const saved = sessions.get(id);
      if (saved && saved.expires <= clock()) sessions.delete(id);
      const account = request.headers.authorization ? tokenAccount(bearer) : sessions.get(id)?.account;
      if (!account) throw new WikiError('请先登录工作区。', 401);
      if ((permission === 'admin' && account.role !== 'admin') || (permission === 'write' && account.role === 'viewer')) throw new WikiError('当前角色没有这项操作权限。', 403);
      return withWiki(account);
    },
    close() {
      sessions.clear();
      for (const wiki of workspaces.values()) wiki.close();
      workspaces.clear();
    }
  };
}

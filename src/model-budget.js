import { DatabaseSync } from 'node:sqlite';
import { AsyncLocalStorage } from 'node:async_hooks';
import { WikiError } from './wiki.js';

const context = new AsyncLocalStorage();
export const modelSignal = () => context.getStore()?.signal;
export const withoutModelRequest = work => context.exit(work);

export function modelLimitsFromEnv(value) {
  if (!value) return undefined;
  const options = JSON.parse(value);
  const keys = ['accountConcurrent', 'workspaceConcurrent', 'accountPerMinute', 'workspacePerMinute', 'accountPerDay', 'workspacePerDay'];
  if (!options || typeof options !== 'object' || Array.isArray(options) || Object.entries(options).some(([key, number]) =>
    !keys.includes(key) || !Number.isSafeInteger(number) || number < 1)) throw new Error('WIKI_MODEL_LIMITS 必须是包含正整数限额的 JSON 对象。');
  return options;
}

export function upstreamSignal(timeout) {
  const current = context.getStore();
  current?.charge();
  const deadline = AbortSignal.timeout(timeout);
  return current ? AbortSignal.any([current.signal, deadline]) : deadline;
}

export function createModelBudget({ accountConcurrent = 2, workspaceConcurrent = 6,
  accountPerMinute = 24, workspacePerMinute = 96, accountPerDay = 400, workspacePerDay = 2400,
  clock = Date.now, database = ':memory:' } = {}) {
  const db = new DatabaseSync(database);
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS model_usage (
      id TEXT PRIMARY KEY, day INTEGER NOT NULL, minute INTEGER NOT NULL,
      daily INTEGER NOT NULL, per_minute INTEGER NOT NULL
    )`);
  const chargeBucket = db.prepare(`INSERT INTO model_usage VALUES (?, ?, ?, 1, 1)
    ON CONFLICT(id) DO UPDATE SET
      daily=CASE WHEN day=excluded.day THEN daily+1 ELSE 1 END,
      per_minute=CASE WHEN minute=excluded.minute THEN per_minute+1 ELSE 1 END,
      day=excluded.day, minute=excluded.minute
    RETURNING daily, per_minute`);
  function charge(accountId, workspace) {
    const now = clock();
    const day = Math.floor(now / 86400000);
    const minute = Math.floor(now / 60000);
    db.exec('BEGIN IMMEDIATE');
    try {
      const user = chargeBucket.get(accountId, day, minute);
      if (user.per_minute > accountPerMinute || user.daily > accountPerDay) limit('当前账号已达到模型调用用量上限。');
      const team = chargeBucket.get(workspace, day, minute);
      if (team.per_minute > workspacePerMinute || team.daily > workspacePerDay) limit('当前工作区已达到模型调用用量上限。');
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const accounts = new Map();
  const workspaces = new Map();
  const limit = message => { throw new WikiError(message, 429, 'MODEL_BUDGET'); };
  async function run(owner, workspace, response, work) {
    const accountId = workspace + ':' + owner;
    const account = accounts.get(accountId) || { active: 0 };
    const team = workspaces.get(workspace) || { active: 0 };
    if (account.active >= accountConcurrent) limit('当前账号的模型请求过多，请等待正在处理的请求。');
    if (team.active >= workspaceConcurrent) limit('当前工作区的模型请求过多，请稍后再试。');
    accounts.set(accountId, account);
    workspaces.set(workspace, team);
    account.active++;
    team.active++;
    const controller = new AbortController();
    const disconnect = () => { if (!response.writableFinished) controller.abort(); };
    response?.once('close', disconnect);
    if (response?.destroyed) disconnect();
    try {
      return await context.run({ signal: controller.signal, charge() {
        controller.signal.throwIfAborted();
        charge(accountId, workspace);
      } }, work);
    } finally {
      response?.off('close', disconnect);
      account.active--;
      team.active--;
      if (!account.active) accounts.delete(accountId);
      if (!team.active) workspaces.delete(workspace);
    }
  }
  run.close = () => db.close();
  run.service = (workspace, work) => context.getStore() ? work() : run('worker', workspace, null, work);
  return run;
}

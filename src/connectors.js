import { readFileSync, mkdirSync } from 'node:fs';
import { rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { parseFeed } from './imports.js';

const maxResponse = 2 * 1024 * 1024;

async function readResponse(response) {
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxResponse) throw new Error('接口响应超过 2 MB。');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export function createConnectors(config, inbox, fetchJson = fetch) {
  if (!config || !inbox) return null;
  const entries = JSON.parse(readFileSync(config, 'utf8'));
  if (!Array.isArray(entries) || entries.length > 20) throw new Error('连接器配置应为最多 20 项的数组。');
  const known = new Map();
  for (const item of entries) {
    if (!/^[a-z0-9][a-z0-9-]{0,45}$/.test(item?.id) || known.has(item.id) || !['sqlite', 'api', 'rss', 'github'].includes(item.kind)) {
      throw new Error('连接器 ID 或类型无效。');
    }
    known.set(item.id, item);
  }
  const folder = resolve(inbox, 'connectors');
  mkdirSync(folder, { recursive: true });
  const log = new DatabaseSync(resolve(folder, '.connector-status.sqlite'));
  log.exec(`CREATE TABLE IF NOT EXISTS connector_log (
    id TEXT NOT NULL,state TEXT NOT NULL,at TEXT NOT NULL,records INTEGER,error TEXT NOT NULL
  );`);
  const active = new Map();
  let closed = false;
  const record = (id, state, records, error = '') => {
    if (closed) return;
    log.prepare('INSERT INTO connector_log VALUES(?,?,?,?,?)').run(id, state, new Date().toISOString(), records, error);
    log.exec('DELETE FROM connector_log WHERE rowid <= (SELECT max(rowid)-500 FROM connector_log)');
  };

  async function download(item) {
    const { id } = item;
    let rows;
    let origin = '';
    if (item.kind === 'sqlite') {
      if (typeof item.database !== 'string' || typeof item.query !== 'string' || !/^\s*(select|with)\b/i.test(item.query)) throw new Error('SQLite 需要配置文件及只读查询。');
      const db = new DatabaseSync(resolve(dirname(resolve(config)), item.database), { readOnly: true });
      try {
        rows = [];
        const statement = db.prepare(item.query);
        statement.setReadBigInts(true);
        for (const row of statement.iterate()) {
          if (rows.length >= 200) throw new Error('查询返回超过 200 条，请在配置中限制范围。');
          rows.push(row);
        }
      } finally { db.close(); }
    } else {
      let url;
      if (item.kind === 'github') {
        if (!/^[\w.-]+\/[\w.-]+$/.test(item.repository) || typeof item.path !== 'string' ||
            !item.path.split('/').every(part => /^[\w.-]+$/.test(part) && !['.', '..'].includes(part))) {
          throw new Error('GitHub 连接器需要 owner/repository 和一个文本文件路径。');
        }
        url = new URL(`https://api.github.com/repos/${item.repository}/contents/${item.path.split('/').map(encodeURIComponent).join('/')}`);
        if (item.ref) url.searchParams.set('ref', item.ref);
      } else url = new URL(item.url);
      if (url.protocol !== 'https:' || url.username || url.password) throw new Error('API 需要配置无内嵌账号的 HTTPS 地址。');
      const credential = item.tokenEnv ? process.env[item.tokenEnv] : '';
      if (item.tokenEnv && !credential) throw new Error('API 令牌未配置。');
      const accept = { rss: 'application/rss+xml,application/atom+xml,application/xml,text/xml', github: 'application/vnd.github+json' }[item.kind] || 'application/json';
      const response = await fetchJson(url, { redirect: 'error', signal: AbortSignal.timeout(20000),
        headers: { Accept: accept, ...(credential ? { Authorization: `Bearer ${credential}` } : {}) } });
      if (!response.ok) throw new Error(`API 返回 HTTP ${response.status}。`);
      const bytes = await readResponse(response);
      if (item.kind === 'rss') rows = await parseFeed(bytes);
      else {
        const data = JSON.parse(bytes.toString('utf8'));
        if (item.kind === 'github') {
          if (data.type !== 'file' || data.encoding !== 'base64' || typeof data.content !== 'string') throw new Error('GitHub 路径需要指向可读取的文本文件。');
          const content = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(data.content, 'base64'));
          rows = [{ title: data.name, url: data.html_url, content }];
        } else rows = item.arrayField ? data[item.arrayField] : data;
      }
      origin = `${url.origin}${url.pathname}`;
    }
    if (!Array.isArray(rows) || rows.length > 200 || rows.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
      throw new Error('连接器需返回最多 200 条 JSON 对象。');
    }
    const rendered = rows.map((row, index) => item.kind === 'github' ? `${row.url}\n\n${row.content}` :
      `## ${item.kind === 'rss' && row.title ? row.title : `记录 ${index + 1}`}\n\n${Object.keys(row).sort()
        .map(field => `- ${field}: ${JSON.stringify(row[field], (_, value) => typeof value === 'bigint' ? String(value) : value)}`).join('\n')}`);
    const body = [`# ${item.title || id}`, origin && `原始接口 ${origin}`, ...rendered].filter(Boolean).join('\n\n');
    if (body.length > 60000) throw new Error('连接器结果超过可归档的 60000 字符。');
    const filename = resolve(folder, `${id}.md`);
    const temporary = resolve(folder, `.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, body, { flag: 'wx' });
      await rename(temporary, filename);
    } finally { await unlink(temporary).catch(() => {}); }
    return { id, records: rows.length, path: `connectors/${id}.md` };
  }

  async function refresh(id) {
    if (!known.has(id)) return null;
    if (active.has(id)) return active.get(id);
    const task = download(known.get(id)).then(result => {
      record(id, 'done', result.records);
      return result;
    }, error => {
      record(id, 'failed', null, error.message.slice(0, 450));
      throw error;
    }).finally(() => active.delete(id));
    active.set(id, task);
    return task;
  }

  return { list: () => [...known.values()].map(({ id, title, kind }) => ({
    id, title: title || id, kind, running: active.has(id),
    history: log.prepare('SELECT state,at,records,error FROM connector_log WHERE id=? ORDER BY rowid DESC LIMIT 8').all(id)
  })), refresh, close: () => { closed = true; log.close(); } };
}

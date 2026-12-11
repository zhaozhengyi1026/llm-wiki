import { createHash, randomUUID } from 'node:crypto';
import { basename, extname } from 'node:path';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { lookup } from 'node:dns';
import { get } from 'node:https';
import { isIP } from 'node:net';
import { createFolderSync, importExtensions as extensions, importFileLimit as maxBytes } from './folder-sync.js';

const script = fileURLToPath(new URL('../scripts/extract_document.py', import.meta.url));
const layoutScript = fileURLToPath(new URL('../scripts/extract_docling.py', import.meta.url));
const installedLayout = fileURLToPath(new URL(process.platform === 'win32' ?
  '../data/docling-env/Scripts/python.exe' : '../data/docling-env/bin/python', import.meta.url));
const layoutPython = () => process.env.WIKI_DOCLING_PYTHON || (existsSync(installedLayout) ? installedLayout : '');
const batchFileLimit = 30 * 1024 * 1024;
const layoutModes = new Map([['layout', []], ['layout-formula', ['--formulas']],
  ['layout-chart', ['--charts']], ['layout-figure', ['--pictures']]]);

function publicAddress(address) {
  const [a, b, c] = address.split('.').map(Number);
  return !([0, 10, 127].includes(a) || a >= 224 || a === 100 && b >= 64 && b <= 127 ||
    a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 || a === 192 && [0, 168].includes(b) ||
    a === 198 && ([18, 19].includes(b) || b === 51 && c === 100) || a === 203 && b === 0 && c === 113);
}

function webAddress(value) {
  let url;
  try { url = new URL(value); }
  catch { throw new Error('请输入完整的 HTTPS 资料地址。'); }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || !url.hostname.includes('.') || isIP(url.hostname.replace(/^\[|\]$/g, ''))) throw new Error('请输入公开网站的 HTTPS 地址。');
  url.hash = '';
  return url;
}

async function extractWeb(value, signal) {
  const url = webAddress(value);
  const document = await new Promise((resolve, reject) => {
    const request = get(url, { timeout: 12000, signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]), agent: false,
      lookup(hostname, options, done) {
        lookup(hostname, { family: 4, all: true }, (error, results) => {
          const record = results?.find(item => publicAddress(item.address));
          if (error || !record || results.some(item => !publicAddress(item.address))) return done(new Error('无法访问该公开网站。'));
          if (options.all) done(null, [record]);
          else done(null, record.address, record.family);
        });
      }, headers: { Accept: 'text/html,text/plain,text/markdown,application/pdf', 'User-Agent': 'llm-wiki/source-import' } }, response => {
      const kind = response.headers['content-type']?.split(';')[0]?.toLowerCase();
      const extension = { 'text/html': '.html', 'text/plain': '.txt', 'text/markdown': '.md', 'application/pdf': '.pdf' }[kind];
      if (response.statusCode !== 200 || !extension) {
        response.resume();
        reject(new Error('网页需直接返回可解析的 HTML、文本或 PDF。请使用最终地址。'));
        return;
      }
      const chunks = [];
      let total = 0;
      response.on('data', chunk => {
        total += chunk.length;
        if (total > maxBytes) request.destroy(new Error('网页原件超过 12 MB。'));
        else chunks.push(chunk);
      });
      response.once('error', reject);
      response.once('end', () => resolve({ filename: `web-source${extension}`, bytes: Buffer.concat(chunks) }));
    });
    request.once('timeout', () => request.destroy(new Error('读取网页超时。')));
    request.once('error', reject);
  });
  return { ...document, content: await extractDocument(document.filename, document.bytes, '', signal) };
}

export function extractDocument(name, bytes, engine = '', signal) {
  const suffix = extname(name).toLowerCase();
  if (['.txt', '.md', '.markdown'].includes(suffix)) return Promise.resolve(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (suffix === '.pdf' && layoutModes.has(engine)) {
    if (!layoutPython()) return Promise.reject(new Error('未配置深度版面解析。请在模型环境安装 Docling 后重试。'));
    const timeout = engine === 'layout-chart' || process.env.WIKI_DOCLING_CHARTS === '1' ? 750000 : 420000;
    return runExtractor(layoutModes.get(engine), bytes, timeout, layoutPython(), layoutScript, signal).then(output => output.toString('utf8'));
  }
  return runExtractor([suffix], bytes, 120000, undefined, undefined, signal).then(output => output.toString('utf8'));
}

export function previewPdf(file, part) {
  const bounds = part?.region?.bounds;
  if (!file || extname(file.filename).toLowerCase() !== '.pdf' || !part.page ||
      !Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite)) return null;
  return runExtractor(['--crop', String(part.page), ...bounds.map(String)], file.bytes, 20000);
}

export function parseFeed(bytes) {
  return runExtractor(['--feed'], bytes, 10000).then(output => JSON.parse(output.toString('utf8')));
}

function runExtractor(args, bytes, timeout, python = process.env.WIKI_PYTHON || 'python', entry = script, cancellation) {
  return new Promise((resolve, reject) => {
    const deadline = AbortSignal.timeout(timeout);
    const signal = cancellation ? AbortSignal.any([cancellation, deadline]) : deadline;
    const child = spawn(python, [entry, ...args], { windowsHide: true, signal });
    const output = [];
    let errorText = '';
    child.stdout.on('data', piece => output.push(piece));
    child.stderr.on('data', piece => { if (errorText.length < 1200) errorText += piece.toString('utf8'); });
    child.stdin.on('error', () => {});
    child.on('error', error => reject(new Error(error.name === 'AbortError' ? '文档解析超时。' : '无法启动文档解析器。请检查 Python 和导入依赖。')));
    child.on('close', (code, signal) => {
      if (signal) reject(new Error('文档解析超时或被中断。'));
      else if (code === 0) resolve(Buffer.concat(output));
      else reject(new Error(code === 2 ? errorText.trim().slice(0, 500) : '文档格式无法解析。'));
    });
    child.stdin.end(bytes);
  });
}

export function createImports(db, { write, archive, storeOriginal, compile, source, fail, directory, promote, retire, embedSource, extract = extractDocument }) {
  db.exec(`CREATE TABLE IF NOT EXISTS import_jobs (
    id TEXT PRIMARY KEY, fingerprint TEXT UNIQUE NOT NULL, filename TEXT NOT NULL, bytes BLOB NOT NULL,
    settings TEXT NOT NULL, state TEXT NOT NULL, source_id TEXT REFERENCES sources(id),
    error TEXT NOT NULL DEFAULT '', created TEXT NOT NULL, updated TEXT NOT NULL
  )`);
  if (!db.prepare('PRAGMA table_info(import_jobs)').all().some(column => column.name === 'phase')) {
    db.exec("ALTER TABLE import_jobs ADD COLUMN phase TEXT NOT NULL DEFAULT ''");
  }
  db.exec(`CREATE TABLE IF NOT EXISTS import_events (
    id INTEGER PRIMARY KEY, job_id TEXT NOT NULL REFERENCES import_jobs(id), phase TEXT NOT NULL, created TEXT NOT NULL
  ); CREATE INDEX IF NOT EXISTS import_events_job ON import_events(job_id,id);`);
  db.exec("UPDATE import_jobs SET state = 'queued' WHERE state = 'running'");
  const folder = createFolderSync(db, { directory, fail });
  const prepare = statement => db.prepare(statement);
  const now = () => new Date().toISOString();
  let running = false;
  let scheduled = false;
  let closed = false;
  const activeExtractions = new Map();
  const folderEntry = (root, path) => prepare('SELECT * FROM folder_sources WHERE root=? AND path=?').get(root, path);
  const phase = (id, next) => {
    prepare('UPDATE import_jobs SET phase=?,updated=? WHERE id=?').run(next, now(), id);
    prepare('INSERT INTO import_events(job_id,phase,created) VALUES(?,?,?)').run(id, next, now());
  };

  function wake() {
    if (closed || running || scheduled) return;
    scheduled = true;
    setImmediate(() => {
      scheduled = false;
      if (!closed) void drain();
    });
  }

  async function drain() {
    running = true;
    try {
      while (!closed) {
        const job = prepare(`UPDATE import_jobs SET state='running', updated=? WHERE id=(
          SELECT id FROM import_jobs WHERE state='queued' ORDER BY rowid LIMIT 1
        ) RETURNING *`).get(now());
        if (!job) break;
        const settings = JSON.parse(job.settings);
        try {
          const sync = settings.folder;
          if (sync && folderEntry(sync.root, sync.path)?.job_id !== job.id) fail('此任务已由较新的目录变更取代。', 409);
          let sourceId = job.source_id;
          if (!sourceId) {
            phase(job.id, 'extract');
            const controller = new AbortController();
            activeExtractions.set(job.id, controller);
            let imported;
            try {
              imported = settings.url ? await extractWeb(settings.url, controller.signal) :
                { content: await extract(job.filename, job.bytes, settings.engine, controller.signal), filename: job.filename, bytes: job.bytes };
            } finally {
              activeExtractions.delete(job.id);
            }
            if (closed) break;
            if (prepare('SELECT state FROM import_jobs WHERE id=?').get(job.id).state !== 'running') continue;
            sourceId = write(() => {
              const record = archive({ content: imported.content, title: settings.title, tags: settings.tags, url: settings.url },
                false, sync ? job.id : null, extname(imported.filename).toLowerCase() === '.pdf');
              storeOriginal(record.id, imported.filename, imported.bytes);
              prepare('UPDATE import_jobs SET source_id=? WHERE id=?').run(record.id, job.id);
              return record.id;
            });
          } else if (job.bytes.length && !settings.url) {
            write(() => storeOriginal(sourceId, job.filename, job.bytes));
          }
          phase(job.id, 'compile');
          if (!source(sourceId).pageId) await compile(sourceId, settings.mode);
          if (closed) break;
          if (embedSource) {
            phase(job.id, 'embed');
            await embedSource(sourceId);
            if (closed) break;
          }
          write(() => {
            if (sync) {
              const entry = folderEntry(sync.root, sync.path);
              if (entry?.job_id !== job.id) fail('此任务已由较新的目录变更取代。', 409);
              promote(sourceId, entry.source_id);
              prepare('UPDATE folder_sources SET checksum=?,source_id=?,removed=0,job_id=NULL WHERE root=? AND path=?')
                .run(sync.checksum, sourceId, sync.root, sync.path);
            }
            prepare("UPDATE import_jobs SET state='done', bytes=X'', updated=? WHERE id=?").run(now(), job.id);
            phase(job.id, 'done');
          });
        } catch (error) {
          if (closed) break;
          if (prepare("UPDATE import_jobs SET state='failed', error=?, updated=? WHERE id=? AND state='running'").run(error.message.slice(0, 600), now(), job.id).changes) phase(job.id, 'failed');
        }
      }
    } finally {
      running = false;
    }
  }

  function enqueue(input) {
    if (!Array.isArray(input.files) || input.files.length < 1 || input.files.length > 10) fail('每批选择 1 到 10 个文件。');
    const rows = input.files.map(file => {
      const name = typeof file?.name === 'string' ? basename(file.name.replace(/\\/g, '/')).trim() : '';
      if (!name || name.length > 150 || !extensions.has(extname(name).toLowerCase())) fail('文件格式不受支持。');
      if (typeof file.data !== 'string' || !/^[A-Za-z\d+/]+={0,2}$/.test(file.data) || file.data.length % 4 !== 0) fail('上传文件编码无效。');
      const data = Buffer.from(file.data, 'base64');
      if (!data.length || data.length > maxBytes) fail('单个文件最大 12 MB。');
      const title = name.slice(0, -extname(name).length).slice(0, 120);
      const settings = JSON.stringify({ title, tags: input.tags || [], mode: input.mode === 'model' ? 'model' : 'local',
        ...(layoutModes.has(input.engine) ? { engine: input.engine } : {}) });
      const fingerprint = createHash('sha256').update(name).update('\0').update(settings).update('\0').update(data).digest('hex');
      return { name, settings, fingerprint, data };
    });
    if (rows.reduce((total, file) => total + file.data.length, 0) > batchFileLimit) fail('每批文件最多 30 MB。');
    const ids = write(() => rows.map(file => {
      const duplicate = prepare('SELECT id, state, source_id FROM import_jobs WHERE fingerprint=?').get(file.fingerprint);
      if (duplicate) {
        if (duplicate.state === 'done' && duplicate.source_id) storeOriginal(duplicate.source_id, file.name, file.data);
        return duplicate.id;
      }
      const id = randomUUID();
      prepare(`INSERT INTO import_jobs(id,fingerprint,filename,bytes,settings,state,created,updated)
        VALUES(?,?,?,?,?,'queued',?,?)`).run(id, file.fingerprint, file.name, file.data, file.settings, now(), now());
      return id;
    }));
    wake();
    return ids;
  }

  function retry(id) {
    const job = prepare("SELECT settings FROM import_jobs WHERE id=? AND state IN ('failed','cancelled')").get(id);
    const sync = job && JSON.parse(job.settings).folder;
    if (sync && folderEntry(sync.root, sync.path)?.job_id !== id) fail('此任务已由较新的目录变更取代。', 409);
    const row = prepare("UPDATE import_jobs SET state='queued', error='', updated=? WHERE id=? AND state IN ('failed','cancelled')").run(now(), id);
    if (!row.changes) fail('只有失败或取消的任务可以重试。', 409);
    phase(id, 'queued');
    wake();
  }

  function cancel(id) {
    write(() => {
      const result = prepare("UPDATE import_jobs SET state='cancelled',updated=? WHERE id=? AND state IN ('queued','running') AND source_id IS NULL")
        .run(now(), id);
      if (!result.changes) fail('此任务已进入归档阶段，或已经处理。', 409);
      phase(id, 'cancelled');
    });
    activeExtractions.get(id)?.abort();
  }

  async function enqueueFolder(input) {
    if (!folder) fail('来源目录同步未配置。', 404);
    const { root, changes } = await folder.selection(input);
    if (closed) fail('工作台正在关闭。', 503);
    const ids = write(() => changes.flatMap(item => {
      const entry = folderEntry(root, item.path);
      const currentState = entry?.job_id ? prepare('SELECT state FROM import_jobs WHERE id=?').get(entry.job_id)?.state : null;
      if ((entry?.job_id ?? null) !== item.previousJob || (entry?.source_id ?? null) !== item.previous || Boolean(entry?.removed) !== item.wasRemoved) {
        fail('目录任务已有更新，请重新预览。', 409);
      }
      if (currentState !== item.previousState) fail('目录任务状态已有更新，请重新预览。', 409);
      if (item.action === 'remove') {
        if (entry.source_id) retire(entry.source_id);
        prepare('UPDATE folder_sources SET removed=1,job_id=NULL WHERE root=? AND path=?').run(root, item.path);
        return [];
      }
      const id = randomUUID();
      const settings = JSON.stringify({ title: item.title, tags: [], mode: input.mode === 'model' ? 'model' : 'local',
        folder: { root, path: item.path, checksum: item.checksum } });
      prepare(`INSERT INTO import_jobs(id,fingerprint,filename,bytes,settings,state,created,updated)
        VALUES(?,?,?,?,?,'queued',?,?)`).run(id, id, item.name, item.bytes, settings, now(), now());
      prepare(`INSERT INTO folder_sources(root,path,job_id) VALUES(?,?,?) ON CONFLICT(root,path) DO UPDATE SET job_id=excluded.job_id`)
        .run(root, item.path, id);
      return [id];
    }));
    wake();
    return { ids, retired: changes.length - ids.length };
  }

  async function syncFolderAutomatically(mode) {
    if (!folder) return;
    const plan = await folder.preview();
    const skipped = new Set(plan.pending.filter(job => job.state === 'failed' || job.state === 'cancelled').map(job => job.path));
    let size = 0;
    const paths = plan.changes.filter(item => !skipped.has(item.path)).slice(0, 10)
      .filter(item => (size += item.size) <= batchFileLimit).map(item => item.path);
    if (paths.length) await enqueueFolder({ token: plan.token, paths, mode });
  }

  function enqueueUrl(input) {
    let url;
    try { url = webAddress(input.url); }
    catch (error) { fail(error.message); }
    if (typeof input.title !== 'string' || !input.title.trim() || input.title.length > 120 || url.href.length > 2000) fail('请输入合适的页面标题和地址。');
    const settings = JSON.stringify({ title: input.title.trim(), url: url.href, tags: input.tags || [], mode: input.mode === 'model' ? 'model' : 'local' });
    const id = randomUUID();
    prepare(`INSERT INTO import_jobs(id,fingerprint,filename,bytes,settings,state,created,updated)
      VALUES(?,?,?,X'',?,'queued',?,?)`).run(id, id, input.title.trim(), settings, now(), now());
    wake();
    return id;
  }

  return { enqueue, enqueueUrl, enqueueFolder, syncFolderAutomatically, folderEnabled: Boolean(folder), layoutEnabled: Boolean(layoutPython()),
    folderPreview: () => folder?.preview() ?? { configured: false }, retry, cancel, wake, close: () => {
      closed = true;
      for (const controller of activeExtractions.values()) controller.abort();
    },
    list: () => prepare('SELECT id,filename,state,phase,source_id AS sourceId,error,created,updated FROM import_jobs ORDER BY rowid DESC LIMIT 100')
      .all().map(job => ({ ...job, history: prepare('SELECT phase,created FROM import_events WHERE job_id=? ORDER BY id DESC LIMIT 12').all(job.id) })) };
}

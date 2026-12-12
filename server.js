import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findOriginal, openWiki, starterArchive, starterSize, WikiError } from './src/wiki.js';
import { makeEmbeddings, makeModel } from './src/model.js';
import { createModelBudget, modelLimitsFromEnv } from './src/model-budget.js';
import { exportArchive, shareAnswer } from './src/export.js';
import { workspaceAccess } from './src/access.js';
import { createConnectors } from './src/connectors.js';
import { createVault } from './src/vault-sync.js';
import { previewPdf } from './src/imports.js';
import { conversationMarkdown } from './src/conversations.js';

const assets = new Map([
  ['/', ['./public/index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['./public/style.css', 'text/css; charset=utf-8']],
  ['/assets/motion/motion.css', ['./public/assets/motion/motion.css', 'text/css; charset=utf-8']],
  ['/assets/motion/motion.js', ['./public/assets/motion/motion.js', 'text/javascript; charset=utf-8']],
  ['/assets/moments/moments.js', ['./public/assets/moments/moments.js', 'text/javascript; charset=utf-8']],
  ['/assets/moments/lib.js', ['./public/assets/moments/lib.js', 'text/javascript; charset=utf-8']],
  ['/assets/moments/cursor-spotlight/moment.css', ['./public/assets/moments/cursor-spotlight/moment.css', 'text/css; charset=utf-8']],
  ['/assets/moments/cursor-spotlight/moment.js', ['./public/assets/moments/cursor-spotlight/moment.js', 'text/javascript; charset=utf-8']],
  ['/assets/fonts/Geist-Variable.woff2', ['./public/assets/fonts/Geist-Variable.woff2', 'font/woff2']],
  ['/assets/fonts/GeistMono-Variable.woff2', ['./public/assets/fonts/GeistMono-Variable.woff2', 'font/woff2']],
  ['/app.js', ['./public/app.js', 'text/javascript; charset=utf-8']],
  ['/markdown.js', ['./public/markdown.js', 'text/javascript; charset=utf-8']],
  ['/vendor/markdown-it.js', ['./node_modules/markdown-it/dist/browser/markdown-it.esm.min.mjs', 'text/javascript; charset=utf-8']],
  ['/vendor/katex.js', ['./node_modules/katex/dist/katex.mjs', 'text/javascript; charset=utf-8']],
  ['/vendor/highlight.js', ['./node_modules/@highlightjs/cdn-assets/es/highlight.min.js', 'text/javascript; charset=utf-8']],
  ['/vendor/highlight-dark.css', ['./node_modules/@highlightjs/cdn-assets/styles/github-dark.min.css', 'text/css; charset=utf-8']],
  ['/graph.js', ['./public/graph.js', 'text/javascript; charset=utf-8']],
  ['/favicon.svg', ['./public/favicon.svg', 'image/svg+xml']]
]);

async function jsonBody(request, limit = 512000) {
  if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) throw new WikiError('请求需要使用 JSON。', 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= limit) chunks.push(chunk);
  }
  if (size > limit) throw new WikiError('上传资料超出大小限制。', 413);
  try {
    const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error();
    return input;
  } catch {
    throw new WikiError('无法读取请求数据。');
  }
}

async function streamQuery(wiki, owner, input, response) {
  response.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
  response.flushHeaders();
  const send = event => {
    if (!response.destroyed) response.write(`${JSON.stringify(event)}\n`);
  };
  try {
    const result = await wiki.conversations.answer(owner, input, wiki.query, progress => send({ type: 'progress', ...progress }));
    send({ type: 'result', result });
  } catch (error) {
    if (!response.destroyed) {
      if (!(error instanceof WikiError)) console.error(error);
      send({ type: 'error', status: error.status || 500, message: error instanceof WikiError ? error.message : '查询遇到问题，请重试。' });
    }
  } finally {
    if (!response.destroyed) response.end();
  }
}

export function createWikiServer(defaultWiki, access = null, connectors = null, { publicOrigin = '', vault = null,
  modelLimits, modelBudget = createModelBudget(modelLimits) } = {}) {
  const publicUrl = publicOrigin ? new URL(publicOrigin) : null;
  if (publicUrl && (publicUrl.protocol !== 'https:' || publicUrl.origin !== publicOrigin || !access)) {
    throw new Error('公开地址需要完整的 HTTPS origin 和已启用的工作区身份验证。');
  }
  return createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    response.setHeader('Referrer-Policy', 'no-referrer');
    const reply = (data, status = 200) => {
      response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      response.end(JSON.stringify(data));
    };
    try {
      const host = request.headers.host || '';
      const publicRequest = publicUrl && host === publicUrl.host;
      if (!publicRequest && !/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) throw new WikiError('请通过配置好的工作台地址打开。', 403);
      if (request.headers.origin && request.headers.origin !== (publicRequest ? publicUrl.origin : `http://${host}`)) throw new WikiError('请求来源无效。', 403);
      const requestUrl = new URL(request.url, 'http://localhost');
      const path = requestUrl.pathname;
      const method = request.method;
      if (method === 'GET' && assets.has(path)) {
        const [file, type] = assets.get(path);
        response.writeHead(200, { 'Content-Type': type });
        return response.end(readFileSync(new URL(file, import.meta.url)));
      }
      if (method === 'GET' && path === '/api/health') {
        return reply({ ready: Boolean(defaultWiki || access), embeddingConfigured: makeEmbeddings().configured });
      }
      if (method === 'POST' && path === '/api/session') {
        const input = await jsonBody(request);
        if (!access || typeof input.token !== 'string') throw new WikiError('工作区登录不可用。', 400);
        const { id, maxAge, workspace, role } = access.login(input.token, request);
        const flags = `Path=/; HttpOnly; SameSite=Strict${publicRequest ? '; Secure' : ''}`;
        response.setHeader('Set-Cookie', [`wiki_session=${id}; Max-Age=${maxAge}; ${flags}`, `wiki_access=; Max-Age=0; ${flags}`]);
        return reply({ workspace, role });
      }
      if (method === 'DELETE' && path === '/api/session') {
        access?.revoke(request);
        const flags = `Path=/; Max-Age=0; HttpOnly; SameSite=Strict${publicRequest ? '; Secure' : ''}`;
        response.setHeader('Set-Cookie', [`wiki_session=; ${flags}`, `wiki_access=; ${flags}`]);
        return reply({});
      }
      const chatPath = path.match(/^\/api\/conversations(?:\/([a-f0-9-]{36}))?$/);
      const chatExport = path.match(/^\/api\/conversations\/([a-f0-9-]{36})(?:\/turns\/([a-f0-9-]{36}))?\/export$/);
      const readQuery = chatPath || ['/api/query', '/api/query/stream', '/api/citations/translate', '/api/conversations/batch'].includes(path);
      const permission = ['/api/backup', '/api/model/check', '/api/revisions/run', '/api/entries/run'].includes(path) ? 'admin' : method === 'GET' || readQuery ? 'read' : 'write';
      const account = access?.authorize(request, permission);
      const wiki = account?.wiki || defaultWiki;
      const owner = account?.owner || 'local';
      const runModel = work => modelBudget(owner, account?.workspace || 'local', response, work);
      if (method === 'POST' && path === '/api/conversations/batch') {
        return reply(wiki.conversations.batch(owner, await jsonBody(request)));
      }
      if (method === 'GET' && chatExport) {
        const [ , id, turnId] = chatExport;
        const exported = turnId ? wiki.conversations.exportTurn(owner, id, turnId) : (() => {
          const chat = wiki.conversations.detail(owner, id, true);
          return { title: chat.title, text: conversationMarkdown(chat) };
        })();
        const filename = exported.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 80) + '.md';
        const encoded = encodeURIComponent(filename.toWellFormed()).replace(/[!'()*]/g, char => '%' + char.charCodeAt(0).toString(16));
        response.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'no-store',
          'Content-Disposition': "attachment; filename=conversation.md; filename*=UTF-8''" + encoded });
        return response.end(exported.text);
      }
      if (chatPath) {
        const id = chatPath[1];
        if (method === 'GET') return reply(id ? wiki.conversations.detail(owner, id) : { conversations: wiki.conversations.list(owner) });
        if (method === 'POST' && !id) return reply(wiki.conversations.create(owner, await jsonBody(request)), 201);
        if (id && method === 'PATCH') return reply(wiki.conversations.change(owner, id, await jsonBody(request)));
        if (id && method === 'DELETE') return reply(wiki.conversations.change(owner, id, null));
      }
      if (method === 'GET' && path === '/api/overview') return reply({ groups: wiki.overview(requestUrl.searchParams.get('at') || undefined) });
      if (method === 'GET' && path === '/api/revisions') return reply(wiki.revisions.list());
      if (path === '/api/vault' || path.startsWith('/api/vault/')) {
        if (!vault) throw new WikiError('本机 Markdown 目录未配置。', 404);
        if (method === 'GET' && path === '/api/vault') return reply({ directory: vault.directory, changes: vault.scan() });
        if (method === 'POST' && path === '/api/vault/publish') return reply(vault.publish());
        if (method === 'POST' && path === '/api/vault/apply') {
          const input = await jsonBody(request);
          return reply(vault.apply(input.id, input.token));
        }
      }
      if (method === 'POST' && path === '/api/revisions/run') {
        if (!wiki.snapshot().model) throw new WikiError('请先配置 LLM。', 503);
        void wiki.revisions.wake();
        return reply({}, 202);
      }
      if (method === 'POST' && path === '/api/revisions/retry') {
        const input = await jsonBody(request);
        wiki.revisions.retry(input.oldSource, input.newSource);
        return reply({}, 202);
      }
      const revision = path.match(/^\/api\/revisions\/([a-f0-9-]{36})$/);
      if (method === 'PATCH' && revision) return reply(wiki.revisions.decide(revision[1], (await jsonBody(request)).state));
      const share = path.match(/^\/api\/pages\/([a-f0-9-]{36})\/share$/);
      if (method === 'GET' && share) {
        const page = wiki.page(share[1]);
        if (page.kind !== 'answer') throw new WikiError('保存为综合页后可以生成独立分享文件。', 404);
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Disposition': 'attachment; filename="wiki-answer.html"' });
        return response.end(shareAnswer(page, wiki.passage, wiki.source));
      }
      if (method === 'GET' && path === '/api/state') return reply({ ...wiki.snapshot(), workspace: account?.workspace, role: account?.role });
      if (method === 'POST' && path === '/api/model/check') return reply(await runModel(() => wiki.checkModel()));
      if (method === 'POST' && path === '/api/citations/translate') {
        const input = await jsonBody(request, 128 * 1024);
        return reply(await runModel(() => wiki.translateCitation(input)));
      }
      if (method === 'GET' && path === '/api/maintenance') return reply({ ...wiki.maintenance(), vaultEnabled: Boolean(vault) });
      if (method === 'POST' && path === '/api/embeddings') return reply(await runModel(() => wiki.embed()));
      if (method === 'GET' && path === '/api/connectors') return reply({ connectors: connectors?.list() || [] });
      if (method === 'POST' && path === '/api/connectors/refresh') {
        const input = await jsonBody(request);
        let result;
        try { result = await connectors?.refresh(input.id); }
        catch (error) { throw new WikiError(error.message, 422); }
        if (!result) throw new WikiError('找不到该连接器。', 404);
        return reply(result);
      }
      if (method === 'GET' && path === '/api/entries') return reply({ stats: wiki.entries.stats(),
        entries: wiki.entries.search((requestUrl.searchParams.get('q') || '').slice(0, 200)), feedback: wiki.entries.feedbackList(owner) });
      if (method === 'POST' && path === '/api/entries/run') {
        if (!wiki.snapshot().model) throw new WikiError('请先配置 LLM。', 503);
        const input = await jsonBody(request);
        const ids = input.sourceId ? [input.sourceId] : wiki.snapshot().sources.filter(row => row.example || input.includePrivate === true).map(row => row.id);
        const queued = wiki.entries.enqueue(ids, { retry: true, rebuild: Boolean(input.sourceId && input.rebuild === true) });
        void wiki.entries.run();
        return reply({ queued }, 202);
      }
      if (method === 'POST' && path === '/api/entries/audit') {
        const input = await jsonBody(request);
        const ids = input.ids || wiki.entries.sample();
        return reply({ checks: ids.length ? await runModel(() => wiki.entries.audit(ids)) : [] });
      }
      if (method === 'POST' && path === '/api/entries/feedback') return reply(wiki.entries.feedback(await jsonBody(request), owner), 201);
      const entry = path.match(/^\/api\/entries\/([a-f0-9]{24})$/);
      if (entry && method === 'GET') return reply(wiki.entries.record(entry[1], requestUrl.searchParams.get('asOf')));
      const fact = path.match(/^\/api\/entries\/facts\/([a-f0-9]{24})$/);
      if (fact && method === 'PATCH') {
        const input = await jsonBody(request);
        return reply(wiki.entries.review(fact[1], input.status, input.note, input.correction, input.correctionQuote));
      }
      const feedback = path.match(/^\/api\/entries\/feedback\/([a-f0-9-]{36})(\/retest)?$/);
      if (feedback && method === 'GET' && !feedback[2]) return reply(wiki.entries.feedbackRecord(feedback[1], owner));
      if (feedback && method === 'POST' && feedback[2]) {
        const row = wiki.entries.feedbackRecord(feedback[1], owner);
        const result = await runModel(() => wiki.query({ question: row.question, mode: 'model', strategy: 'entity', verify: true, measurement: true }));
        wiki.entries.recordRetest(row.id, result, owner);
        return reply(wiki.entries.feedbackRecord(row.id, owner));
      }
      if (method === 'GET' && path === '/api/imports') return reply({ jobs: wiki.imports.list(), folderEnabled: wiki.imports.folderEnabled,
        layoutEnabled: wiki.imports.layoutEnabled, connectors: connectors?.list() || [] });
      if (method === 'GET' && path === '/api/imports/folder') return reply(await wiki.imports.folderPreview());
      if (method === 'POST' && path === '/api/imports/folder') return reply(await wiki.imports.enqueueFolder(await jsonBody(request)), 202);
      if (method === 'POST' && path === '/api/imports') return reply({ ids: wiki.imports.enqueue(await jsonBody(request, 43 * 1024 * 1024)) }, 202);
      if (method === 'POST' && path === '/api/imports/url') return reply({ id: wiki.imports.enqueueUrl(await jsonBody(request)) }, 202);
      const importJob = path.match(/^\/api\/imports\/([a-f0-9-]{36})\/(retry|cancel)$/);
      if (method === 'POST' && importJob) {
        wiki.imports[importJob[2]](importJob[1]);
        return reply({}, 202);
      }
      const passage = path.match(/^\/api\/passages\/([a-f0-9]{24})(\/preview)?$/);
      if (method === 'GET' && passage) {
        const part = wiki.passage(passage[1]);
        if (!part) throw new WikiError('找不到引用段落。', 404);
        if (passage[2]) {
          const preview = previewPdf(wiki.attachment(part.sourceId), part);
          if (!preview) throw new WikiError('此引用没有 PDF 区域预览。', 404);
          const png = await preview.catch(() => { throw new WikiError('无法生成此 PDF 区域的预览。', 422); });
          response.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': png.length });
          return response.end(png);
        }
        const previewAvailable = Boolean(part.region && wiki.source(part.sourceId).original?.startsWith('/api/sources/'));
        return reply({ ...part, previewAvailable, displayText: wiki.passageDisplayText(part) });
      }
      if (method === 'GET' && path === '/api/backup') {
        const directory = mkdtempSync(join(tmpdir(), 'wiki-backup-'));
        const target = join(directory, 'wiki.sqlite');
        try {
          await wiki.backup(target);
          const database = readFileSync(target);
          response.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="wiki.sqlite"' });
          return response.end(database);
        } finally {
          try { unlinkSync(target); } catch (error) { if (error.code !== 'ENOENT') throw error; }
          rmdirSync(directory);
        }
      }
      if (method === 'GET' && path === '/api/graph') return reply(wiki.graph());
      if (method === 'POST' && path === '/api/sources') return reply(wiki.archive(await jsonBody(request)), 201);
      if (method === 'POST' && path === '/api/clips') {
        const input = await jsonBody(request);
        if (input.url) {
          let url;
          try { url = new URL(input.url); }
          catch { throw new WikiError('请输入完整的来源网址。'); }
          if (!['http:', 'https:'].includes(url.protocol)) throw new WikiError('剪藏来源需要是 HTTP 或 HTTPS 地址。');
          input.url = url.origin + url.pathname;
        }
        const clip = wiki.archive(input);
        await wiki.compile(clip.id, 'local');
        return reply(clip, 201);
      }
      if (method === 'POST' && path === '/api/demo') return reply({ ids: wiki.seed() });
      if (method === 'POST' && path === '/api/lint') return reply({ issues: wiki.lint() });
      if (method === 'POST' && ['/api/query', '/api/query/stream'].includes(path)) {
        const input = await jsonBody(request);
        return await runModel(async () => path.endsWith('/stream') ? streamQuery(wiki, owner, input, response) :
          reply(await wiki.conversations.answer(owner, input, wiki.query)));
      }
      if (method === 'POST' && path === '/api/answers') return reply(wiki.saveAnswer(await jsonBody(request)), 201);
      if (method === 'GET' && path === '/api/export') {
        const state = wiki.export();
        state.graph = wiki.graph();
        const originals = state.sources.some(item => item.example) ? starterArchive() : new Map();
        for (const file of state.documents) originals.set(file.digest ? `attachments/other/${file.digest}` : `attachments/${file.id}`, file.bytes);
        const archive = exportArchive(state, originals);
        response.writeHead(200, { 'Content-Type': 'application/gzip', 'Content-Disposition': 'attachment; filename="llm-wiki.tar.gz"' });
        return response.end(archive);
      }
      if (method === 'GET' && path.startsWith('/api/originals/')) {
        const name = path.slice('/api/originals/'.length);
        const original = findOriginal(name);
        if (!original) throw new WikiError('找不到归档原件。', 404);
        const content = readFileSync(original);
        response.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${name}"` });
        return response.end(content);
      }
      const record = path.match(/^\/api\/(sources|pages)\/([a-f0-9-]{36})(\/compile|\/notes|\/version|\/review|\/audit|\/file(?:\/([a-f0-9]{64}))?)?$/);
      if (record) {
        const [, area, id, action, fileDigest] = record;
        if (method === 'GET' && !action) return reply(area === 'sources' ? wiki.source(id) : wiki.page(id));
        if (method === 'GET' && area === 'sources' && (action === '/file' || fileDigest)) {
          const file = wiki.attachment(id, fileDigest);
          if (!file) throw new WikiError('找不到导入的原文件。', 404);
          const name = encodeURIComponent(file.filename).replace(/['()]/g, c => `%${c.charCodeAt(0).toString(16)}`);
          response.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename*=UTF-8''${name}` });
          return response.end(file.bytes);
        }
        if (method === 'POST' && area === 'sources' && action === '/compile') {
          const input = await jsonBody(request);
          return reply(await runModel(() => wiki.compile(id, input.mode)));
        }
        if (method === 'PATCH' && area === 'sources' && action === '/version') return reply(wiki.changeVersion(id, await jsonBody(request)));
        if (method === 'POST' && area === 'pages' && action === '/review') return reply(wiki.review(id, await jsonBody(request)));
        if (method === 'POST' && area === 'pages' && action === '/audit') return reply(await runModel(() => wiki.audit(id)));
        if (method === 'PATCH' && area === 'pages' && action === '/notes') return reply(wiki.notes(id, await jsonBody(request)));
      }
      throw new WikiError('找不到这个地址。', 404);
    } catch (error) {
      if (response.destroyed) return;
      if (!(error instanceof WikiError)) console.error(error);
      if (!response.headersSent) reply({ error: error instanceof WikiError ? error.message : '工作台遇到问题，请重试。' }, error.status || 500);
      else response.destroy();
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = process.env.WIKI_DATABASE_PATH ? resolve(process.env.WIKI_DATABASE_PATH) : fileURLToPath(new URL('./data/wiki.sqlite', import.meta.url));
  mkdirSync(dirname(file), { recursive: true });
  const port = Number(process.env.PORT || 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT 需要是 1 到 65535 之间的整数。');
  const modelBudget = createModelBudget({
    ...modelLimitsFromEnv(process.env.WIKI_MODEL_LIMITS),
    database: file + '.usage.sqlite'
  });
  const open = (database, workspace = 'local') => {
    const sourceFolder = process.env.WIKI_WORKSPACES_FILE ? undefined : process.env.WIKI_SOURCE_FOLDER || join(dirname(file), 'source-inbox');
    if (sourceFolder && !process.env.WIKI_SOURCE_FOLDER) mkdirSync(sourceFolder, { recursive: true });
    const model = makeModel();
    const embeddings = makeEmbeddings();
    const wiki = openWiki(database, { ...model, ask: (...args) => modelBudget.service(workspace, () => model.ask(...args)) },
      { ...embeddings, embed: (...args) => modelBudget.service(workspace, () => embeddings.embed(...args)) }, { sourceFolder, autoExtract: true });
    if (process.argv.includes('--seed') || (process.env.WIKI_EMPTY !== '1' && wiki.snapshot().sources.filter(item => item.example).length < starterSize)) wiki.seed();
    return wiki;
  };
  const access = workspaceAccess(process.env.WIKI_WORKSPACES_FILE, dirname(file), open);
  const wiki = access ? null : open(file);
  const inbox = wiki && (process.env.WIKI_SOURCE_FOLDER || join(dirname(file), 'source-inbox'));
  const connectors = wiki && createConnectors(process.env.WIKI_CONNECTORS_FILE, inbox);
  const interval = Number(process.env.WIKI_FOLDER_AUTO_SECONDS || 0);
  const connectorInterval = Number(process.env.WIKI_CONNECTORS_AUTO_SECONDS || 0);
  let syncing = false;
  let refreshing = false;
  const folderTimer = wiki && interval >= 15 && setInterval(async () => {
    if (syncing) return;
    syncing = true;
    try {
      await wiki.imports.syncFolderAutomatically(process.env.WIKI_FOLDER_AUTO_MODEL === '1' ? 'model' : 'local');
    } catch (error) { console.warn('来源目录同步：', error.message); }
    finally { syncing = false; }
  }, interval * 1000);
  const connectorTimer = connectors && connectorInterval >= 30 && setInterval(async () => {
    if (refreshing) return;
    refreshing = true;
    try { for (const item of connectors.list()) await connectors.refresh(item.id).catch(error => console.warn('连接器：', item.id, error.message)); }
    finally { refreshing = false; }
  }, connectorInterval * 1000);
  if (wiki && process.argv.includes('--seed')) console.log(`已归档 ${wiki.snapshot().sources.length} 份资料，生成 ${wiki.snapshot().pages.length} 个知识页。`);
  const bind = process.env.WIKI_BIND_HOST || '127.0.0.1';
  if (bind !== '127.0.0.1' && (bind !== '0.0.0.0' || !access)) throw new Error('非回环监听需要启用工作区登录。');
  const vault = wiki && createVault(process.env.WIKI_VAULT_DIRECTORY || join(dirname(file), 'wiki-vault'), {
    snapshot: wiki.snapshot, page: wiki.page, review: wiki.review,
    fail: (message, status) => { throw new WikiError(message, status); }
  });
  const server = createWikiServer(wiki, access, connectors, { publicOrigin: process.env.WIKI_PUBLIC_ORIGIN, vault, modelBudget });
  server.listen(port, bind, () => console.log(`llm-wiki资料问答库  http://127.0.0.1:${port}`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
    clearInterval(folderTimer);
    clearInterval(connectorTimer);
    server.close(() => { wiki?.close(); access?.close(); connectors?.close(); modelBudget.close(); });
  });
}

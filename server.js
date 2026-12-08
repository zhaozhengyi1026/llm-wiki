import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findOriginal, openWiki, starterArchive, starterSize, WikiError } from './wiki.js';
import { makeModel } from './model.js';
import { exportArchive } from './export.js';

const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'text/javascript; charset=utf-8']],
  ['/graph.js', ['graph.js', 'text/javascript; charset=utf-8']],
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']]
]);

async function jsonBody(request) {
  if (!request.headers['content-type']?.toLowerCase().startsWith('application/json')) throw new WikiError('请求需要使用 JSON。', 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= 512000) chunks.push(chunk);
  }
  if (size > 512000) throw new WikiError('上传资料超出大小限制。', 413);
  try {
    const input = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error();
    return input;
  } catch {
    throw new WikiError('无法读取请求数据。');
  }
}

async function streamQuery(wiki, input, response) {
  response.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8' });
  response.flushHeaders();
  const send = event => {
    if (!response.destroyed) response.write(`${JSON.stringify(event)}\n`);
  };
  try {
    const result = await wiki.query(input, progress => send({ type: 'progress', ...progress }));
    send({ type: 'result', result });
  } catch (error) {
    if (!(error instanceof WikiError)) console.error(error);
    send({ type: 'error', message: error instanceof WikiError ? error.message : '查询遇到问题，请重试。' });
  } finally {
    if (!response.destroyed) response.end();
  }
}

export function createWikiServer(wiki) {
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
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) throw new WikiError('请通过本机地址打开工作台。', 403);
      if (request.headers.origin && request.headers.origin !== `http://${host}`) throw new WikiError('请求来源无效。', 403);
      const path = new URL(request.url, 'http://localhost').pathname;
      const method = request.method;
      if (method === 'GET' && assets.has(path)) {
        const [file, type] = assets.get(path);
        response.writeHead(200, { 'Content-Type': type });
        return response.end(readFileSync(new URL(`./public/${file}`, import.meta.url)));
      }
      if (method === 'GET' && path === '/api/state') return reply(wiki.snapshot());
      if (method === 'POST' && path === '/api/model/check') return reply(await wiki.checkModel());
      if (method === 'GET' && path === '/api/graph') return reply(wiki.graph());
      if (method === 'POST' && path === '/api/sources') return reply(wiki.archive(await jsonBody(request)), 201);
      if (method === 'POST' && path === '/api/demo') return reply({ ids: wiki.seed() });
      if (method === 'POST' && path === '/api/lint') return reply({ issues: wiki.lint() });
      if (method === 'POST' && path === '/api/query') return reply(await wiki.query(await jsonBody(request)));
      if (method === 'POST' && path === '/api/query/stream') return await streamQuery(wiki, await jsonBody(request), response);
      if (method === 'POST' && path === '/api/answers') return reply(wiki.saveAnswer(await jsonBody(request)), 201);
      if (method === 'GET' && path === '/api/export') {
        const state = wiki.export();
        state.graph = wiki.graph();
        const archive = exportArchive(state, state.sources.some(item => item.original) ? starterArchive() : undefined);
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
      const record = path.match(/^\/api\/(sources|pages)\/([a-f0-9-]{36})(\/compile|\/notes)?$/);
      if (record) {
        const [, area, id, action] = record;
        if (method === 'GET' && !action) return reply(area === 'sources' ? wiki.source(id) : wiki.page(id));
        if (method === 'POST' && area === 'sources' && action === '/compile') return reply(await wiki.compile(id, (await jsonBody(request)).mode));
        if (method === 'PATCH' && area === 'pages' && action === '/notes') return reply(wiki.notes(id, await jsonBody(request)));
      }
      throw new WikiError('找不到这个地址。', 404);
    } catch (error) {
      if (!(error instanceof WikiError)) console.error(error);
      if (!response.headersSent) reply({ error: error instanceof WikiError ? error.message : '工作台遇到问题，请重试。' }, error.status || 500);
      else response.destroy();
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = fileURLToPath(new URL('./data/wiki.sqlite', import.meta.url));
  mkdirSync(dirname(file), { recursive: true });
  const port = Number(process.env.PORT || 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT 需要是 1 到 65535 之间的整数。');
  const wiki = openWiki(file, makeModel());
  if (process.argv.includes('--seed') || (process.env.WIKI_EMPTY !== '1' && wiki.snapshot().sources.filter(item => item.example).length < starterSize)) wiki.seed();
  if (process.argv.includes('--seed')) console.log(`已归档 ${wiki.snapshot().sources.length} 份资料，生成 ${wiki.snapshot().pages.length} 个知识页。`);
  const server = createWikiServer(wiki);
  server.listen(port, '127.0.0.1', () => console.log(`LLM Wiki  http://127.0.0.1:${port}`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(() => wiki.close()));
}

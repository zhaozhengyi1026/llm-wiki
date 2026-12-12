import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { createWikiServer } from '../server.js';
import { workspaceAccess } from '../src/access.js';
import { extractDocument } from '../src/imports.js';
import { createModelBudget, upstreamSignal } from '../src/model-budget.js';
import { makeModel } from '../src/model.js';
import { openWiki } from '../src/wiki.js';

const token = () => randomBytes(32).toString('base64url');

async function listen(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  return `http://127.0.0.1:${server.address().port}`;
}

function fixture(t, model, options) {
  const directory = mkdtempSync(join(tmpdir(), 'wiki-security-'));
  const config = join(directory, 'workspaces.json');
  const members = ['viewer', 'viewer', 'admin'].map(role => ({ workspace: 'team', role, token: token() }));
  writeFileSync(config, JSON.stringify(members));
  const access = workspaceAccess(config, directory, file => openWiki(file, model), options);
  t.after(() => { access.close(); rmSync(directory, { recursive: true, force: true }); });
  return { access, config, directory, members };
}

function call(base, path, member, data, options = {}) {
  const headers = { ...(member ? { authorization: `Bearer ${member.token}` } : {}), ...options.headers };
  if (data !== undefined) headers['content-type'] = 'application/json';
  return fetch(`${base}/api/${path}`, { ...options, headers, method: options.method || (data === undefined ? 'GET' : 'POST'),
    body: data === undefined ? undefined : JSON.stringify(data) });
}

test('shared state and archive omit private questions and automatic feedback belongs to its account', async t => {
  const model = { configured: true, ask: async (system, input) => input.lines ? { supported: false, issues: [], keep: [] } :
    { answer: input.passages ? 'An unsupported statement. [1]' : 'General answer.' } };
  const { access, members } = fixture(t, model);
  const [first, second, admin] = members;
  const { wiki } = access.lookup(first.token);
  const source = wiki.archive({ title: 'Meridian operating guide', content: 'Meridian operating guide explains the approved process for library returns.' });
  await wiki.compile(source.id, 'local');
  const base = await listen(t, createWikiServer(null, access));
  const question = 'Meridian operating guide private-question-marker';
  const general = 'private-general-question-marker';
  const answer = await call(base, 'query', first, { question, mode: 'model', verify: true });
  assert.equal(answer.status, 200);
  assert.equal((await answer.json()).grounding.supported, false);
  assert.equal((await call(base, 'query', first, { question: general, scope: 'general' })).status, 200);
  const { feedback } = await (await call(base, 'entries', first)).json();
  assert.equal(feedback[0].question, question);
  assert.equal((await call(base, `entries/feedback/${feedback[0].id}`, second)).status, 404);
  assert.equal((await call(base, `entries/feedback/${feedback[0].id}/retest`, admin, {})).status, 404);
  assert.deepEqual((await (await call(base, 'entries', second)).json()).feedback, []);
  assert.doesNotMatch(await (await call(base, 'state', second)).text(), /private-(?:general-)?question-marker/);
  const archive = gunzipSync(Buffer.from(await (await call(base, 'export', second)).arrayBuffer())).toString();
  assert.doesNotMatch(archive, /private-(?:general-)?question-marker/);
  assert.equal((await call(base, 'model/check', second, {})).status, 403);
  assert.equal((await call(base, 'clips', admin, { title: 'Clip', content: 'A shareable body.',
    url: 'https://username:password@example.com/doc?X-Amz-Signature=sentinel#secret' })).status, 201);
  assert.equal(wiki.snapshot().sources.find(row => row.title === 'Clip').url, 'https://example.com/doc');
});

test('legacy cleanup redacts shared rows, survives restart, and preserves owned conversations', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'wiki-security-legacy-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const filename = join(directory, 'legacy.sqlite');
  const local = { configured: false };
  let wiki = openWiki(filename, local);
  const chat = wiki.conversations.create('account', { title: 'Private conversation' });
  await wiki.conversations.answer('account', { question: 'private legacy question', conversationId: chat.id, turnId: randomUUID() }, wiki.query);
  const row = wiki.entries.feedback({ question: 'private legacy question', issue: 'embedded private text' });
  wiki.entries.recordRetest(row.id, { answer: 'private retest', citations: [] });
  wiki.close();
  const db = new DatabaseSync(filename);
  db.exec(`DROP INDEX answer_feedback_owner; ALTER TABLE answer_feedback DROP COLUMN owner;
    DELETE FROM wiki_migrations WHERE name='private-query-activity';
    UPDATE activity SET title='private legacy question' WHERE action='query';`);
  db.close();
  for (let i = 0; i < 2; i++) {
    wiki = openWiki(filename, local);
    assert.equal(wiki.snapshot().activity.find(item => item.action === 'query').title, '完成问答');
    assert.deepEqual(wiki.entries.feedbackList(), []);
    assert.equal(wiki.conversations.detail('account', chat.id).turns[0].result.question, 'private legacy question');
    wiki.close();
  }
  const migrated = new DatabaseSync(filename);
  assert.deepEqual(Object.values(migrated.prepare('SELECT question,issue,resolution FROM answer_feedback').get()), ['', '', '']);
  assert.equal(migrated.prepare('SELECT count(*) AS n FROM feedback_checks').get().n, 0);
  migrated.close();
});

test('browser sessions expire and revoke independently of rotated API credentials', async t => {
  let now = 1000;
  const local = { configured: false };
  const { access, directory, config, members } = fixture(t, local, { sessionSeconds: 2, clock: () => now });
  const [member] = members;
  const base = await listen(t, createWikiServer(null, access));
  const login = async () => {
    const result = await call(base, 'session', null, { token: member.token });
    const cookie = result.headers.getSetCookie().find(value => value.startsWith('wiki_session='));
    assert.match(cookie, /Max-Age=2; Path=\/; HttpOnly; SameSite=Strict/);
    assert.ok(!cookie.includes(member.token));
    return { headers: { cookie: cookie.split(';')[0] } };
  };
  const first = await login();
  const second = await login();
  assert.equal((await call(base, 'state', null, undefined, first)).status, 200);
  assert.equal((await call(base, 'state', null, undefined, { headers: { cookie: `wiki_access=${member.token}` } })).status, 401);
  assert.equal((await call(base, 'session', null, undefined, { ...first, method: 'DELETE' })).status, 200);
  assert.equal((await call(base, 'state', null, undefined, first)).status, 401);
  assert.equal((await call(base, 'state', null, undefined, second)).status, 200);
  now += 2001;
  assert.equal((await call(base, 'state', null, undefined, second)).status, 401);
  const { id } = await (await call(base, 'conversations', member, { title: 'Preserve on rotation' })).json();
  const owner = access.lookup(member.token).owner;
  const stdout = execFileSync(process.execPath, ['scripts/invite.mjs', '--rotate', member.workspace, owner, config], { encoding: 'utf8' });
  const nextToken = stdout.match(/新访问令牌 ([A-Za-z0-9_-]+)/)[1];
  access.close();
  const restarted = workspaceAccess(config, directory, file => openWiki(file, local));
  const newBase = await listen(t, createWikiServer(null, restarted));
  try {
    assert.equal((await call(newBase, 'state', member)).status, 401);
    assert.equal((await call(newBase, 'state', null, undefined, second)).status, 401);
    assert.equal((await call(newBase, `conversations/${id}`, { token: nextToken })).status, 200);
  } finally { restarted.close(); }
});

test('stream disconnect cancels the provider and releases account and team slots without refunding usage', { timeout: 12000 }, async t => {
  let markStarted;
  let markClosed;
  const started = new Promise(resolve => { markStarted = resolve; });
  const closed = new Promise(resolve => { markClosed = resolve; });
  const provider = await listen(t, createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const prompt = JSON.parse(Buffer.concat(chunks)).messages[1].content;
    if (prompt.includes('hold-provider')) {
      response.on('close', markClosed);
      markStarted();
      return;
    }
    response.end(JSON.stringify({ choices: [{ message: { content: '{"answer":"General answer."}' } }] }));
  }));
  const model = makeModel({ WIKI_LLM_BASE_URL: provider, WIKI_LLM_MODEL: 'fixture' });
  const { access, members: [first, second, third] } = fixture(t, model);
  const base = await listen(t, createWikiServer(null, access, null, { modelLimits: {
    accountConcurrent: 1, workspaceConcurrent: 1, accountPerMinute: 1, workspacePerMinute: 2
  } }));
  const controller = new AbortController();
  const chat = await (await call(base, 'conversations', first, {})).json();
  const stream = await call(base, 'query/stream', first, { question: 'hold-provider', scope: 'general', conversationId: chat.id, turnId: randomUUID() },
    { signal: controller.signal });
  assert.equal(stream.status, 200);
  await started;
  const input = { question: 'privacy budget', scope: 'general' };
  for (const [member, message] of [[first, /账号/], [second, /工作区/]]) {
    const denied = await call(base, 'query', member, input);
    assert.equal(denied.status, 429);
    assert.match((await denied.json()).error, message);
  }
  controller.abort();
  await closed;
  const again = await call(base, 'query', first, input);
  assert.equal(again.status, 429);
  assert.match((await again.json()).error, /用量上限/);
  assert.equal((await call(base, 'query', second, input)).status, 200);
  const teamLimit = await call(base, 'query', third, input);
  assert.equal(teamLimit.status, 429);
  assert.match((await teamLimit.json()).error, /工作区.*用量上限/);
  assert.deepEqual((await (await call(base, `conversations/${chat.id}`, first)).json()).turns, []);
});

test('document parsing crosses the socket and fails closed when the worker is unavailable', { timeout: 12000 }, async t => {
  const directory = mkdtempSync(join(tmpdir(), 'wiki-parser-test-'));
  const path = process.platform === 'win32' ? `\\\\.\\pipe\\wiki-parser-${randomUUID()}` : join(directory, 'parser.sock');
  const service = spawn(process.execPath, ['scripts/parser-service.mjs', path], { stdio: 'ignore' });
  const original = process.env.WIKI_PARSER_SOCKET;
  process.env.WIKI_PARSER_SOCKET = path;
  t.after(async () => {
    if (service.exitCode === null && !service.signalCode) { service.kill(); await once(service, 'exit'); }
    if (original === undefined) delete process.env.WIKI_PARSER_SOCKET;
    else process.env.WIKI_PARSER_SOCKET = original;
    rmSync(directory, { recursive: true, force: true });
  });
  const body = Buffer.from('<h1>Real document</h1><p>Parsed through the service.</p>');
  let result;
  for (let attempt = 0; attempt < 40; attempt++) {
    try { result = await extractDocument('page.html', body); break; }
    catch (error) {
      if (!error.message.includes('无法连接')) throw error;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  }
  assert.match(result, /Parsed through the service/);
  service.kill();
  await once(service, 'exit');
  await assert.rejects(extractDocument('page.html', body), /无法连接隔离文档解析器/);
});

test('model usage survives restart, rolls over and charges both limits atomically', async t => {
  const root = mkdtempSync(join(tmpdir(), 'wiki-budget-'));
  let now = 0;
  const open = () => createModelBudget({ database: join(root, 'usage.sqlite'), clock: () => now,
    accountPerMinute: 1, accountPerDay: 2, workspacePerDay: 3 });
  let budget = open();
  const call = owner => budget(owner, 'team', null, () => upstreamSignal(1000));
  await call('a');
  budget.close();
  budget = open();
  t.after(() => {
    budget.close();
    rmSync(root, { recursive: true, force: true });
  });
  await assert.rejects(call('a'), error => error.status === 429);
  now += 60000;
  await call('a');
  now += 60000;
  await assert.rejects(call('a'), error => error.status === 429);
  await call('b');
  await assert.rejects(call('c'), error => error.status === 429);
  now = 86400000;
  await call('a');
});

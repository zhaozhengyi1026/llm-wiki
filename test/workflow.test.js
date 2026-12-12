import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { request } from 'node:http';
import { test } from 'node:test';
import { openWiki } from '../src/wiki.js';
import { createWikiServer } from '../server.js';
import { createVault } from '../src/vault-sync.js';
import { conversationMarkdown } from '../src/conversations.js';

async function compile(wiki, title, content) {
  const { id } = wiki.archive({ title, content, tags: ['Library access'] });
  await wiki.compile(id, 'local');
  return id;
}

test('new source versions propose validated edits and publish a revised answer with new evidence', async t => {
  const oldText = 'The Meridian library accepts returns until six in the evening.';
  const newText = 'The Meridian library accepts returns until eight in the evening.';
  const wiki = openWiki(':memory:', { configured: true, async ask(system, input) {
    if (system.includes('"drafts"')) return { drafts: input.targets.map(target => ({
      target: target.id, passage: input.passages[0].id, quote: newText, proposed: newText, reason: 'The closing time changed.'
    })) };
    return { facts: [{ name: 'Meridian library', type: 'organization', kind: 'attribute',
      predicate: 'return hours', value: 'until six in the evening', quote: oldText, passage: 1 }] };
  } });
  t.after(() => wiki.close());
  const oldId = await compile(wiki, 'Meridian Library rules 2022', oldText);
  const oldQuery = await wiki.query({ question: 'Meridian library returns', strategy: 'hybrid' });
  const saved = wiki.saveAnswer({ question: 'When does Meridian library accept returns?', answer: oldText + ' [1]',
    citations: oldQuery.citations.slice(0, 1) });
  wiki.entries.enqueue([oldId]);
  await wiki.entries.run(1);
  const newId = await compile(wiki, 'Meridian Library rules 2025', newText);
  wiki.changeVersion(oldId, { validFrom: '2022-01-01' });
  wiki.changeVersion(newId, { replaces: oldId, validFrom: '2025-01-01' });
  await wiki.revisions.wake();
  const { drafts, jobs } = wiki.revisions.list();
  assert.equal(jobs[0].state, 'done', jobs[0].error);
  const pageDraft = drafts.find(row => row.kind === 'answer');
  assert.equal(pageDraft.target, saved.id);
  assert.match(wiki.page(saved.id).body, /six/);
  const edited = 'Returns close at six. [1]';
  wiki.review(saved.id, { body: edited, status: 'approved' });
  wiki.revisions.retry(oldId, newId);
  await wiki.revisions.wake();
  assert.throws(() => wiki.revisions.decide(pageDraft.id, 'approved'), error => error.status === 409);
  const refreshed = wiki.revisions.list().drafts;
  const updated = refreshed.find(row => row.kind === 'answer');
  assert.equal(updated.prior, edited);
  const approved = wiki.revisions.decide(updated.id, 'approved');
  assert.equal(wiki.page(approved.published).evidence[0].id, newId);
  assert.match(wiki.page(approved.published).body, /eight/);
  assert.equal(wiki.page(saved.id).evidence[0].id, oldId);
  const fact = refreshed.find(row => row.kind === 'fact');
  assert.ok(fact, 'old structured fact produced a draft');
  const entity = wiki.revisions.decide(fact.id, 'approved').published;
  assert.ok(wiki.entries.record(entity).facts.some(row => row.quote === newText && row.status === 'approved'));
  assert.ok(wiki.entries.record(entity, '2024-08-01').facts.some(row => row.quote === oldText && row.active));
  assert.throws(() => wiki.revisions.decide(fact.id, 'approved'), /已处理/);
});

test('conversations persist separate turns and reuse only the question context for follow-ups', async t => {
  const received = [];
  const wiki = openWiki(':memory:', { configured: true, async ask(_, payload) {
    received.push(payload);
    return { answer: 'The observatory is open on Sundays. [1]' };
  } });
  t.after(() => wiki.close());
  await compile(wiki, 'Cardinal Observatory opening hours', 'Cardinal Observatory opens on Sundays and public holidays.');
  const chat = wiki.conversations.create('person-one', {});
  const input = { conversationId: chat.id, turnId: randomUUID(), mode: 'model', strategy: 'hybrid',
    question: 'When does the Cardinal Observatory open?' };
  const first = await wiki.conversations.answer('person-one', input, wiki.query);
  assert.equal((await wiki.conversations.answer('person-one', input, wiki.query)).answer, first.answer);
  const followUp = await wiki.conversations.answer('person-one', { ...input, turnId: randomUUID(), question: 'What about Sundays?' }, wiki.query);
  assert.equal(received.length, 2);
  assert.equal(received[1].previousQuestion, input.question);
  assert.ok(followUp.citations.length);
  assert.equal(wiki.conversations.detail('person-one', chat.id).turns.length, 2);
  assert.throws(() => wiki.conversations.detail('person-two', chat.id), /找不到/);
  wiki.conversations.change('person-one', chat.id, null);
  assert.deepEqual(wiki.conversations.list('person-one'), []);
});

test('general knowledge is opt-in, stored as a separate turn and excluded from the Wiki', async t => {
  const messages = [];
  const events = [];
  const wiki = openWiki(':memory:', { configured: true, name: 'test-model', async ask(_, input) {
    messages.push(input);
    return { answer: input.passages ? 'The reading room opens on Sundays. [1]' : 'Use nested loops to compare adjacent items.' };
  } });
  t.after(() => wiki.close());
  const chat = wiki.conversations.create('reader', {});
  const input = { conversationId: chat.id, turnId: randomUUID(), question: '冒泡排序代码', mode: 'model' };
  const grounded = await wiki.conversations.answer('reader', input, wiki.query);
  assert.deepEqual(grounded.citations, []);
  assert.equal(grounded.answer, '');
  assert.equal(messages.length, 0);
  const general = { ...input, turnId: randomUUID(), scope: 'general' };
  const answer = await wiki.conversations.answer('reader', general, wiki.query, event => events.push(event.stage));
  assert.deepEqual(events, ['general-generating']);
  assert.equal(messages.length, 1);
  assert.equal(messages[0].passages, undefined);
  assert.equal(answer.scope, 'general');
  assert.deepEqual(answer.citations, []);
  assert.throws(() => wiki.saveAnswer(answer), /资料库引用/);
  const { turns } = wiki.conversations.detail('reader', chat.id);
  assert.equal(turns.length, 2);
  assert.equal(turns[1].settings.scope, 'general');
  assert.deepEqual(turns[1].result, answer);
  await assert.rejects(wiki.conversations.answer('reader', { ...general, scope: undefined }, wiki.query), /另一种回答方式/);

  await compile(wiki, 'Cardinal reading room opening hours', 'The Cardinal reading room opens on Sundays.');
  const followup = await wiki.conversations.answer('reader', { ...input, turnId: randomUUID(),
    question: 'When does the Cardinal reading room open?' }, wiki.query);
  assert.ok(followup.citations.length);
  assert.equal(followup.scope, undefined);
});

test('conversation export includes every turn and bulk changes respect ownership', async t => {
  const wiki = openWiki(':memory:', { configured: false });
  t.after(() => wiki.close());
  const first = wiki.conversations.create('reader', { title: '引用记录' });
  const second = wiki.conversations.create('reader', { title: '待整理' });
  const foreign = wiki.conversations.create('other', { title: '其他工作区' });
  for (let i = 1; i <= 62; i++) {
    await wiki.conversations.answer('reader', { conversationId: first.id, turnId: randomUUID(), question: `Question ${i}` },
      async ({ question }) => ({
        question, answer: `Answer ${i} [1]`, modelCalled: true,
        citations: [{ number: 1, title: 'Citation source', url: 'https://example.test/guide', excerpt: 'Original text', passage: { page: 4 } }]
      }));
  }
  assert.equal(wiki.conversations.detail('reader', first.id).turns.length, 60);
  const exported = conversationMarkdown(wiki.conversations.detail('reader', first.id, true));
  assert.match(exported, /Question 1\n\n### 答复\n\nAnswer 1 \[1\]/);
  assert.match(exported, /Answer 62 \[1\]/);
  assert.match(exported, /\[1\] Citation source · 第 4 页/);
  assert.match(exported, /> Original text/);
  assert.throws(() => wiki.conversations.batch('reader', { action: 'delete', ids: [first.id, foreign.id] }), /找不到/);
  assert.equal(wiki.conversations.list('reader').length, 2);
  wiki.conversations.batch('reader', { action: 'pin', ids: [first.id, second.id] });
  assert.ok(wiki.conversations.list('reader').every(item => item.pinned));
  wiki.conversations.change('reader', second.id, { pinned: false });
  assert.equal(wiki.conversations.list('reader')[0].id, first.id);
  wiki.conversations.batch('reader', { action: 'delete', ids: [first.id, second.id] });
  assert.equal(wiki.conversations.list('reader').length, 0);
  assert.equal(wiki.conversations.list('other').length, 1);
});

test('revising an earlier turn keeps its position and later answers, and records model usage', async t => {
  const wiki = openWiki(':memory:', { configured: true, name: 'test-model', async ask(_, { question, previousQuestion }, onUsage) {
    if (question === 'Fail deliberately') throw new Error('provider unavailable');
    onUsage({ prompt_tokens: 10, completion_tokens: 4, total_tokens: 14 });
    return { answer: `Answer to ${question}, following ${previousQuestion || 'no earlier question'}.` };
  } });
  t.after(() => wiki.close());
  const chat = wiki.conversations.create('reader', { title: 'Revision fixture' });
  const firstId = randomUUID();
  const lastId = randomUUID();
  const base = { conversationId: chat.id, scope: 'general' };
  const ask = input => wiki.conversations.answer('reader', { ...base, ...input }, wiki.query);
  await ask({ turnId: firstId, question: 'First question' });
  const last = await ask({ turnId: lastId, question: 'Later question' });
  const edit = { turnId: randomUUID(), replaceTurnId: firstId, baseRevision: null, question: 'Updated first question' };
  const revised = await ask(edit);
  assert.match(revised.answer, /Updated first question, following no earlier question/);
  assert.deepEqual(revised.usage, { calls: 1, reportedCalls: 1, inputTokens: 10, outputTokens: 4, totalTokens: 14 });
  assert.deepEqual(await ask(edit), revised);
  await assert.rejects(ask({ ...edit, turnId: randomUUID() }), /这一轮已更新/);
  await assert.rejects(ask({ ...edit, turnId: randomUUID(), baseRevision: edit.turnId, question: 'Fail deliberately' }), /provider unavailable/);
  const turns = wiki.conversations.detail('reader', chat.id).turns;
  assert.deepEqual(turns.map(turn => turn.id), [firstId, lastId]);
  assert.equal(turns[0].revision, edit.turnId);
  assert.deepEqual(turns[0].result, revised);
  assert.deepEqual(turns[1].result, last);
  const exported = wiki.conversations.exportTurn('reader', chat.id, firstId).text;
  assert.match(exported, /Updated first question/);
  assert.doesNotMatch(exported, /Later question/);
  assert.throws(() => wiki.conversations.exportTurn('other', chat.id, firstId), /找不到/);
});

test('team origin is explicit and sharing an answer downloads escaped HTML with original evidence', async t => {
  const wiki = openWiki(':memory:', { configured: false });
  t.after(() => wiki.close());
  await compile(wiki, 'Library', 'Library catalog reports hours for the Cardinal Observatory Reading Room.');
  const found = await wiki.query({ question: 'Cardinal Observatory Reading Room', strategy: 'hybrid' });
  const answer = wiki.saveAnswer({ question: '<script>Example</script>',
    answer: '| Section | Evidence |\n| --- | --- |\n| Library | The report lists published hours. [1] |', citations: found.citations });
  const token = randomUUID();
  const access = { login: () => ({ id: 'opaque-session-id', maxAge: 28800, workspace: 'demo', role: 'viewer' }),
    authorize: () => ({ wiki, owner: token, workspace: 'demo', role: 'viewer' }) };
  const server = createWikiServer(null, access, null, { publicOrigin: 'https://wiki.example.test' });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const response = await fetch(base + '/api/pages/' + answer.id + '/share');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-disposition'), /attachment/);
  const html = await response.text();
  assert.match(html, /&lt;script&gt;Example/);
  assert.match(html, /<table>/);
  assert.match(html, /href="#reference-1"/);
  assert.match(html, /Cardinal Observatory Reading Room/);
  assert.equal((await fetch(base + '/api/state', { headers: { Origin: 'https://foreign.test' } })).status, 403);
  const login = await new Promise((resolve, reject) => {
    const req = request(base + '/api/session', { method: 'POST',
      headers: { Host: 'wiki.example.test', Origin: 'https://wiki.example.test', 'Content-Type': 'application/json' } },
    response => { response.resume(); resolve(response); });
    req.once('error', reject);
    req.end(JSON.stringify({ token }));
  });
  assert.equal(login.statusCode, 200);
  assert.match(login.headers['set-cookie'][0], /HttpOnly; SameSite=Strict; Secure/);
  const badOrigin = () => createWikiServer(null, access, null, { publicOrigin: 'http://wiki.example.test' });
  assert.throws(badOrigin, /HTTPS/);
});

test('Markdown directory preserves edits and writes reviewed versions back into the Wiki', async t => {
  const wiki = openWiki(':memory:', { configured: false });
  t.after(() => wiki.close());
  const sourceId = await compile(wiki, 'Hours', 'Meridian returns are accepted until six.');
  const pageId = wiki.source(sourceId).pageId;
  const directory = mkdtempSync(join(tmpdir(), 'wiki-vault-test-'));
  const { snapshot, page, review } = wiki;
  const initialFiles = snapshot().pages.map(item => join(directory, item.id + '.md'));
  t.after(() => {
    for (const file of [...initialFiles, join(directory, 'Wiki 索引.md'), join(directory, '.wiki-sync.json')]) unlinkSync(file);
    rmdirSync(directory);
  });
  const vault = createVault(directory, { snapshot, page, review, fail: message => { throw new Error(message); } });
  vault.publish();
  const file = join(directory, pageId + '.md');
  const revised = readFileSync(file, 'utf8').replace('until six', 'until eight');
  writeFileSync(file, revised);
  assert.equal(vault.publish().changes[0].status, 'ready');
  assert.equal(readFileSync(file, 'utf8'), revised);
  const proposed = vault.scan().find(item => item.id === pageId);
  assert.equal(proposed.status, 'ready');
  assert.throws(() => vault.apply(pageId, 'wrong-token'), /已变化/);
  vault.apply(pageId, proposed.token);
  assert.match(page(pageId).body, /eight/);
  writeFileSync(file, revised.replace('until eight', 'until nine'));
  review(pageId, { body: 'Changed in the browser.', status: 'approved' });
  assert.equal(vault.scan()[0].status, 'conflict');
});

test('large Markdown publication writes a manifest and index that can be read again', t => {
  const directory = mkdtempSync(join(tmpdir(), 'wiki-large-vault-test-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const pages = Array.from({ length: 1250 }, (_, index) => ({
    id: randomUUID(), title: `Page ${index} ${'Documentation '.repeat(9)}`, body: `Original body ${index}.`
  }));
  const byId = new Map(pages.map(page => [page.id, page]));
  const vault = createVault(directory, { snapshot: () => ({ pages }), page: id => byId.get(id),
    review: (id, { body }) => Object.assign(byId.get(id), { body }),
    fail: message => { throw new Error(message); } });
  assert.equal(vault.publish().written, 1250);
  assert.ok(statSync(join(directory, '.wiki-sync.json')).size > 200000);
  assert.ok(statSync(join(directory, 'Wiki 索引.md')).size > 200000);
  assert.deepEqual(vault.scan(), []);
  const path = join(directory, pages[0].id + '.md');
  writeFileSync(path, readFileSync(path, 'utf8').replace('Original body 0.', 'Updated text.'));
  const next = vault.publish();
  assert.equal(next.written, 0);
  assert.equal(next.changes[0].status, 'ready');
  vault.apply(pages[0].id, next.changes[0].token);
  assert.deepEqual(vault.scan(), []);
});

test('interrupted publication recovers installed pages and preserves later manual edits', t => {
  const root = mkdtempSync(join(tmpdir(), 'wiki-recover-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const pages = [1, 2, 3].map(n => ({ id: randomUUID(), title: String(n), body: 'before' }));
  const open = () => createVault(root, { snapshot: () => ({ pages }), page: id => pages.find(p => p.id === id) });
  const manifest = join(root, '.wiki-sync.json');
  const paths = pages.map(item => join(root, item.id + '.md'));
  const vault = open();
  vault.publish();
  const baseline = readFileSync(manifest);
  const prior = readFileSync(paths[1]);
  for (const item of pages) item.body = 'after';
  vault.publish();
  writeFileSync(join(root, '.wiki-publish.json'), readFileSync(manifest));
  writeFileSync(manifest, baseline);
  writeFileSync(paths[1], prior);
  writeFileSync(paths[2], readFileSync(paths[2], 'utf8').replace('after', 'manual'));
  const restored = open();
  const result = restored.publish();
  assert.equal(result.written, 1);
  assert.equal(result.changes.length, 1);
  assert.equal(result.changes[0].status, 'conflict');
  assert.match(readFileSync(paths[2], 'utf8'), /manual/);
  assert.equal(restored.publish().written, 0);
});

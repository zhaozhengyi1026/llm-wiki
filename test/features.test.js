import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync, rmdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { spawnSync } from 'node:child_process';
import { setTimeout } from 'node:timers/promises';
import { test } from 'node:test';
import { createWikiServer } from '../server.js';
import { openWiki } from '../src/wiki.js';
import { workspaceAccess } from '../src/access.js';

const local = { configured: false };

async function add(wiki, input) {
  const { id } = wiki.archive(input);
  await wiki.compile(id, 'local');
  return id;
}

async function listen(server, context) {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('PDF upload preserves double-column order and opens the original table region from its citation', async t => {
  const python = process.env.WIKI_PYTHON || 'python';
  if (spawnSync(python, ['-c', 'import fitz; assert hasattr(fitz.Page, "find_tables")']).status !== 0) {
    return t.skip('Install requirements-ingest.txt to test PDF layout.');
  }
  const fixture = [
    'import fitz, sys',
    'pdf = fitz.open()',
    'page = pdf.new_page(width=600, height=650)',
    'page.insert_text((45,38), "A full-width heading describing the library performance and capacity results", fontsize=13)',
    'page.insert_text((45,90), "Left introduction\\nLeft explanation", fontsize=12)',
    'page.insert_text((340,90), "Right introduction\\nRight explanation", fontsize=12)',
    'page.insert_text((45,148), "Left conclusion", fontsize=12)',
    'page.insert_text((340,148), "Right conclusion", fontsize=12)',
    'for x in (45, 300, 555): page.draw_line((x,230),(x,320))',
    'for y in (230,260,290,320): page.draw_line((45,y),(555,y))',
    'for row in [(250,"Library","Seating capacity"),(280,"Central branch","420"),(310,"East branch","180")]:',
    '    page.insert_text((55,row[0]), row[1])',
    '    page.insert_text((310,row[0]), row[2])',
    'sys.stdout.buffer.write(pdf.tobytes())'
  ].join('\n');
  const pdf = spawnSync(python, ['-c', fixture]);
  assert.equal(pdf.status, 0, pdf.stderr.toString());

  const wiki = openWiki(':memory:', local);
  t.after(() => wiki.close());
  const origin = await listen(createWikiServer(wiki), t);
  const submitted = await fetch(origin + '/api/imports', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ files: [{ name: 'Library report.pdf', data: pdf.stdout.toString('base64') }] })
  });
  assert.equal(submitted.status, 202);
  const { ids } = await submitted.json();
  let job;
  for (let tries = 0; tries < 100; tries++) {
    job = wiki.imports.list().find(item => item.id === ids[0]);
    if (['done', 'failed'].includes(job.state)) break;
    await setTimeout(40);
  }
  assert.equal(job.state, 'done', job.error);
  const content = wiki.source(job.sourceId).content;
  assert.match(content, /Left introduction[\s\S]*Left conclusion[\s\S]*Right introduction[\s\S]*Right conclusion/);
  assert.equal([...content.matchAll(/Central branch/g)].length, 1, 'table cells are indexed once');
  const answer = await wiki.query({ question: 'What is the seating capacity of the Central branch?', strategy: 'hybrid' });
  const citation = answer.citations.find(item => item.passage?.region?.type === 'table');
  assert.ok(citation);
  const part = wiki.passage(citation.passage.id);
  assert.equal(part.page, 1);
  assert.equal(content.slice(part.start, part.end), part.text);
  assert.match(part.text, /Library: Central branch \| Seating capacity: 420/);
  assert.match(part.text, /Library: East branch \| Seating capacity: 180/);
  const citationDetails = await (await fetch(origin + '/api/passages/' + part.id)).json();
  assert.equal(citationDetails.previewAvailable, true);
  const preview = await fetch(origin + '/api/passages/' + part.id + '/preview');
  assert.equal(preview.status, 200, preview.ok ? '' : await preview.text());
  assert.equal(preview.headers.get('content-type'), 'image/png');
  assert.equal(Buffer.from(await preview.arrayBuffer()).subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
});

test('validity dates choose the correct version and queue related pages for review', async t => {
  const wiki = openWiki(':memory:', local);
  t.after(() => wiki.close());
  const previous = await add(wiki, { title: '校园图书限期 v1', content: '校园图书可以借阅三十天。', tags: ['校园图书'] });
  const replacement = await add(wiki, { title: '校园图书限期 v2', content: '校园图书可以借阅十四天。', tags: ['校园图书'] });
  wiki.changeVersion(previous, { version: 'v1', validFrom: '2021-01-01' });
  wiki.changeVersion(replacement, { version: 'v2', replaces: previous, validFrom: '2025-07-01' });
  const latest = await wiki.query({ question: '校园图书借阅', strategy: 'hybrid' });
  const historical = await wiki.query({ question: '校园图书借阅', strategy: 'hybrid', asOf: '2024-12-31' });
  assert.deepEqual(latest.citations.map(item => item.id), [replacement]);
  assert.deepEqual(historical.citations.map(item => item.id), [previous]);
  assert.equal(wiki.source(previous).versionInfo.validTo, '2025-07-01');
  assert.equal(wiki.source(replacement).versionInfo.family, wiki.source(previous).versionInfo.family);
  assert.ok(wiki.maintenance().reviews.some(item => item.title === '校园图书'));
  assert.throws(() => wiki.changeVersion(replacement, { replaces: '' }), /版本链/);
});

test('moving a version date updates both adjacent boundaries without gaps or overlaps', async t => {
  const wiki = openWiki(':memory:', local);
  t.after(() => wiki.close());
  const old = await add(wiki, { title: '校园借阅规则第一版', content: '校园借阅规则规定借期为三十天。' });
  const middle = await add(wiki, { title: '校园借阅规则第二版', content: '校园借阅规则规定借期为十四天。' });
  const latest = await add(wiki, { title: '校园借阅规则第三版', content: '校园借阅规则规定借期为七天。' });
  wiki.changeVersion(old, { validFrom: '2023-01-01' });
  wiki.changeVersion(middle, { replaces: old, validFrom: '2025-01-01' });
  wiki.changeVersion(latest, { replaces: middle, validFrom: '2025-09-01' });
  const verify = async (asOf, id) => {
    const result = await wiki.query({ question: '校园借阅规则', strategy: 'hybrid', asOf });
    assert.deepEqual(result.citations.map(item => item.id), [id], asOf);
  };
  wiki.changeVersion(middle, { validFrom: '2025-06-01' });
  assert.equal(wiki.source(old).versionInfo.validTo, '2025-06-01');
  await verify('2025-03-01', old);
  await verify('2025-06-01', middle);
  wiki.changeVersion(middle, { validFrom: '2024-10-01' });
  assert.equal(wiki.source(old).versionInfo.validTo, '2024-10-01');
  await verify('2024-09-30', old);
  await verify('2024-12-01', middle);
  await verify('2025-09-01', latest);
  assert.throws(() => wiki.changeVersion(middle, { validFrom: '2022-01-01' }), /上一版/);
  assert.throws(() => wiki.changeVersion(middle, { validFrom: '2025-10-01' }), /下一版/);
  assert.throws(() => wiki.changeVersion(old, { validTo: '2024-05-01' }), /下一版/);
  assert.equal(wiki.source(old).versionInfo.validTo, '2024-10-01');
  assert.equal(wiki.source(middle).versionInfo.validFrom, '2024-10-01');
  assert.equal(wiki.source(middle).versionInfo.validTo, '2025-09-01');
});

test('startup repairs legacy version boundaries and preserves a folder removal gap', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'wiki-legacy-versions-'));
  const filename = join(directory, 'wiki.sqlite');
  let wiki = openWiki(filename, local);
  t.after(() => {
    wiki?.close();
    rmSync(directory, { recursive: true, force: true });
  });
  async function chain(title, dates) {
    const ids = [];
    for (const [i, validFrom] of dates.entries()) {
      const id = await add(wiki, { title: title + (i + 1), content: title + '允许借阅' + (10 - i) + '天。' });
      wiki.changeVersion(id, { validFrom, ...(i ? { replaces: ids[i - 1] } : {}) });
      ids.push(id);
    }
    return ids;
  }
  const [first, middle, last] = await chain('松露书室借期', ['2024-01-01', '2025-01-01', '2025-06-01']);
  const [removed, restored] = await chain('花榆书室借期', ['2024-01-01', '2025-06-01']);
  const [folderOld, folderNext] = await chain('翠榭书室借期', ['2024-01-01', '2025-01-01']);
  const legacy = new DatabaseSync(filename);
  try {
    legacy.exec('DROP TABLE lifecycle_migrations; DROP TABLE source_retirements');
    const setStart = legacy.prepare('UPDATE source_versions SET valid_from = ? WHERE source_id = ?');
    setStart.run('2025-03-01', middle);
    setStart.run('2025-05-01', last);
    setStart.run('2025-06-01', folderNext);
    legacy.prepare('UPDATE source_versions SET valid_to = ? WHERE source_id = ?').run('2025-02-01', removed);
    const job = legacy.prepare(`INSERT INTO import_jobs(id, fingerprint, filename, bytes, settings, state, source_id, created, updated)
      VALUES (?, ?, ?, X'', ?, 'done', ?, ?, ?)`);
    for (const [id, path, date] of [[removed, 'removed.txt', '2024-01-01'], [restored, 'removed.txt', '2025-06-01'],
      [folderOld, 'updated.txt', '2024-01-01'], [folderNext, 'updated.txt', '2025-01-01']]) {
      const time = date + 'T12:00:00Z';
      job.run(id, id, path, JSON.stringify({ folder: { root: 'inbox', path } }), id, time, time);
    }
  } finally {
    legacy.close();
  }

  const citations = async (question, asOf) => (await wiki.query({ question, asOf })).citations
    .filter(item => item.title.startsWith(question)).map(item => item.id);
  assert.deepEqual(await citations('松露书室借期', '2025-02-15'), []);
  assert.deepEqual(new Set(await citations('松露书室借期', '2025-05-15')), new Set([middle, last]));
  wiki.close();
  wiki = null;
  wiki = openWiki(filename, local);
  assert.deepEqual(await citations('松露书室借期', '2025-02-15'), [first]);
  assert.deepEqual(await citations('松露书室借期', '2025-04-15'), [middle]);
  assert.deepEqual(await citations('松露书室借期', '2025-05-01'), [last]);
  assert.deepEqual(await citations('翠榭书室借期', '2025-04-15'), [folderOld]);
  assert.deepEqual(await citations('翠榭书室借期', '2025-06-01'), [folderNext]);
  assert.deepEqual(await citations('花榆书室借期', '2025-01-31'), [removed]);
  assert.deepEqual(await citations('花榆书室借期', '2025-04-15'), []);
  assert.deepEqual(await citations('花榆书室借期', '2025-06-01'), [restored]);
  wiki.changeVersion(restored, { validFrom: '2025-08-01' });
  assert.equal(wiki.source(removed).versionInfo.validTo, '2025-02-01');
  wiki.close();
  wiki = null;
  wiki = openWiki(filename, local);
  assert.deepEqual(await citations('花榆书室借期', '2025-07-15'), []);
  assert.deepEqual(await citations('花榆书室借期', '2025-08-01'), [restored]);
  assert.equal(wiki.source(first).versionInfo.validTo, '2025-03-01');
});

test('paragraph citations keep original page position and can be independently challenged', async t => {
  let accepted = false;
  const wiki = openWiki(':memory:', { configured: true, name: 'test', async ask(_, input) {
    if (input.question) return { answer: '活动日期是五月十五日。[1]' };
    return { supported: accepted, issues: accepted ? [] : ['资料未支持日期。'] };
  } });
  t.after(() => wiki.close());
  const source = await add(wiki, { title: '野外活动日期', content: '## PDF page 1\n\n前言。\n\n## PDF page 2\n\n野外活动日期是五月十五日。' });
  const question = { question: '野外活动日期', strategy: 'hybrid', mode: 'model', verify: true };
  const rejected = await wiki.query(question);
  assert.equal(rejected.answer, '');
  assert.equal(rejected.grounding.supported, false);
  await wiki.query(question);
  assert.equal(wiki.entries.feedbackList().length, 1);
  accepted = true;
  const answer = await wiki.query(question);
  const hit = answer.citations[0];
  assert.equal(hit.id, source);
  const part = wiki.passage(hit.passage.id);
  assert.equal(part.page, 2);
  assert.match(part.text, /五月十五日/);
  const written = wiki.saveAnswer({ ...answer, citations: [{ id: source, number: 1, passageId: part.id }] });
  assert.equal(written.evidence[0].passageId, part.id);
  assert.throws(() => wiki.review(written.id, { body: '没有引用', status: 'approved' }), /来源编号/);
  const altered = wiki.review(written.id, { body: '野外活动定于五月十五日。[1]', status: 'approved', reason: '复查原件' });
  const previous = altered.reviews.find(item => item.reason === '修改正文前快照');
  assert.equal(wiki.review(written.id, { revision: previous.id }).body, written.body);
});

test('historical model answers preserve supported lines and save multiple citations from the same PDF', async t => {
  let generationAttempts = 0;
  const wiki = openWiki(':memory:', { configured: true, async ask(_, input) {
    assert.equal(input.asOf, '2024-12-31');
    assert.ok(input.passages.every(item => item.validToExclusive === '2025-01-01'));
    if (input.question) {
      if (++generationAttempts === 1) return { answer: '没有引用编号' };
      assert.deepEqual(input.passages.map(item => item.location.page).sort(), [1, 2]);
      const loan = input.passages.find(item => item.location.page === 1).number;
      const hours = input.passages.find(item => item.location.page === 2).number;
      return { answer: `图书借阅期限三十天。[${loan}]\n图书归还接待到下午六点。[${hours}]\n罚款一千元。[${loan}, ${hours}]` };
    }
    assert.equal(input.lines.length, 3);
    return { supported: false, keep: [1, 2], issues: ['资料没有罚款金额。'] };
  } });
  t.after(() => wiki.close());
  const previous = await add(wiki, { title: '图书借阅和归还旧版', content: '## PDF page 1\n\n图书借阅期限三十天。\n\n## PDF page 2\n\n图书归还接待到下午六点。' });
  const replacement = await add(wiki, { title: '图书借阅和归还新版', content: '借阅期限十五天，接待至五点。' });
  wiki.changeVersion(previous, { validFrom: '2024-01-01' });
  wiki.changeVersion(replacement, { replaces: previous, validFrom: '2025-01-01' });
  const result = await wiki.query({ question: '图书借阅与图书归还时间及罚款', asOf: '2024-12-31', mode: 'model', verify: true });
  assert.doesNotMatch(result.answer, /罚款/);
  assert.equal(generationAttempts, 2);
  assert.ok(result.grounding.partial);
  const saved = wiki.saveAnswer(result);
  assert.equal(saved.evidence.length, 2);
  assert.ok(saved.evidence.every(item => item.id === previous));
  assert.deepEqual(saved.evidence.map(item => wiki.passage(item.passageId).page).sort(), [1, 2]);
});

test('graph query expands to a second source and vector retrieval uses the selected provider', async t => {
  const wiki = openWiki(':memory:', local, { configured: true, name: 'fixture-vectors', async embed(input) {
    return input.map(text => /测定色谱|检测样品/.test(text) ? [1, 0, 0] : [0, 1, 0]);
  } });
  t.after(() => wiki.close());
  const a = await add(wiki, { title: '色谱仪操作', content: '测定色谱需要先预热。', tags: ['实验记录'] });
  const b = await add(wiki, { title: '留样流程', content: '每张记录单上标记批号。', tags: ['实验记录'] });
  assert.equal((await wiki.embed()).added, 2);
  assert.equal((await wiki.embed()).added, 0);
  const vector = await wiki.query({ question: '检测样品', strategy: 'semantic' });
  assert.ok(vector.citations.some(item => item.id === a));
  const graph = await wiki.query({ question: '测定色谱', strategy: 'graph' });
  assert.ok(graph.citations.find(item => item.id === b)?.graphPath.length);
  const later = await add(wiki, { title: '二次预热', content: '测定色谱也可预热第二次。' });
  assert.ok(!(await wiki.query({ question: '检测样品', strategy: 'semantic' })).citations.some(item => item.id === later));
  assert.equal((await wiki.embed()).added, 1);
  assert.ok((await wiki.query({ question: '检测样品', strategy: 'semantic' })).citations.some(item => item.id === later));
});

test('compound questions provide traceable evidence for each part without calling a planning model', async t => {
  let calls = 0;
  const wiki = openWiki(':memory:', { configured: true, async ask(_, input) {
    calls++;
    assert.equal(input.focus.length, 2);
    const [access, borrowing] = input.focus;
    assert.match(access.question, /开放时间/);
    assert.match(borrowing.question, /借阅期限/);
    assert.ok(access.evidence.some(number => input.passages[number - 1].excerpt.includes('下午六点')));
    assert.ok(borrowing.evidence.some(number => input.passages[number - 1].excerpt.includes('二十一天')));
    const part = input.passages.find(item => item.excerpt.includes('下午六点'));
    return { answer: '开放至下午六点。[' + part.number + ']' };
  } });
  t.after(() => wiki.close());
  await add(wiki, { title: '阅读室开放时间规定', content: '阅读室开放时间是上午八点到下午六点。' });
  await add(wiki, { title: '阅读室借阅期限规定', content: '阅读室借阅期限是二十一天。' });
  let passages;
  const stages = [];
  await wiki.query({ question: '阅读室开放时间怎么安排？借阅期限是多久？', mode: 'model' },
    stage => stages.push(stage), (_, evidence) => { passages = evidence; });
  assert.equal(calls, 1);
  assert.equal(passages.length, 2);
  assert.ok(passages.every(item => item.passage.id));
  assert.equal(stages.find(item => item.stage === 'generating').passageCount, 2);
});

test('entity retrieval links two sources through the same entity and respects source eligibility', async t => {
  const wiki = openWiki(':memory:', local);
  t.after(() => wiki.close());
  wiki.seed();
  const question = 'Global Search 与 DRIFT Search 的证据通过什么对象连在一起？';
  const result = await wiki.query({ question, strategy: 'entity' });
  for (const title of ['GraphRAG Global Search', 'GraphRAG DRIFT Search']) {
    const citation = result.citations.find(item => item.title === title);
    assert.ok(citation?.entityPath.some(edge => edge.to === '社区报告'), title);
    assert.ok(wiki.passage(citation.passage.id));
  }
  const drift = result.citations.find(item => item.title === 'GraphRAG DRIFT Search');
  wiki.changeVersion(drift.id, { status: 'archived' });
  assert.ok(!(await wiki.query({ question, strategy: 'entity' })).citations.some(item => item.id === drift.id));
});

test('batch tasks are durable, detect duplicate files and keep originals', async t => {
  const wiki = openWiki(':memory:', local);
  t.after(() => wiki.close());
  const content = '项目会议在周五举行。';
  const { id: pasted } = wiki.archive({ title: '会议记录', content });
  const input = { files: [{ name: 'meeting.txt', data: Buffer.from(content).toString('base64') }], tags: ['会议'] };
  const [jobId] = wiki.imports.enqueue(input);
  wiki.imports.cancel(jobId);
  assert.deepEqual(wiki.imports.enqueue(input), [jobId]);
  assert.equal(wiki.imports.list().find(job => job.id === jobId).state, 'queued');
  assert.deepEqual(wiki.imports.enqueue(input), [jobId]);
  async function completed(id) {
    for (let i = 0; i < 60; i++) {
      const job = wiki.imports.list().find(item => item.id === id);
      if (job.state === 'done' || job.state === 'failed') return job;
      await setTimeout(15);
    }
    assert.fail('Import did not finish');
  }
  const job = await completed(jobId);
  assert.equal(job.state, 'done');
  assert.equal(job.sourceId, pasted);
  assert.equal(wiki.attachment(job.sourceId).filename, 'meeting.txt');
  assert.ok(wiki.source(job.sourceId).pageId);
  const alternate = Buffer.from('\uFEFF' + content);
  const variant = { files: [{ name: 'meeting-original.md', data: alternate.toString('base64') }] };
  const [alternateJob] = wiki.imports.enqueue(variant);
  assert.equal((await completed(alternateJob)).sourceId, pasted);
  assert.deepEqual(wiki.imports.enqueue(variant), [alternateJob]);
  const source = wiki.source(pasted);
  assert.equal(source.additionalOriginals.length, 1);
  assert.equal(source.additionalOriginals[0].filename, 'meeting-original.md');
  const base = await listen(createWikiServer(wiki), t);
  const main = await fetch(base + source.original);
  const saved = await fetch(base + source.additionalOriginals[0].url);
  assert.equal(main.status, 200);
  assert.equal(saved.status, 200);
  assert.equal(await main.text(), content);
  assert.deepEqual(Buffer.from(await saved.arrayBuffer()), alternate);
  assert.equal(wiki.export().documents.length, 2);
});

test('manually supersedes a cancelled folder task or retires its deleted path', async t => {
  const root = mkdtempSync(join(tmpdir(), 'wiki-cancelled-inbox-'));
  const path = join(root, 'hours.txt');
  const wiki = openWiki(':memory:', local, null, { sourceFolder: root });
  t.after(() => {
    wiki.close();
    rmSync(root, { recursive: true, force: true });
  });
  const preview = wiki.imports.folderPreview;
  const confirm = plan => wiki.imports.enqueueFolder({ token: plan.token, paths: ['hours.txt'] });
  writeFileSync(path, 'The reading room first opened at six.');
  const first = (await confirm(await preview())).ids[0];
  for (let i = 0; i < 60 && wiki.imports.list().find(item => item.id === first).state !== 'done'; i++) await setTimeout(15);
  const archived = wiki.imports.list().find(item => item.id === first);
  assert.equal(archived.state, 'done');
  writeFileSync(path, 'The reading room opens at seven.');
  const cancelled = (await confirm(await preview())).ids[0];
  wiki.imports.cancel(cancelled);
  writeFileSync(path, 'The reading room opens at eight.');
  const update = await preview();
  assert.deepEqual(update.pending, [{ path: 'hours.txt', state: 'cancelled' }]);
  assert.deepEqual(update.changes.map(item => item.action), ['update']);
  await wiki.imports.syncFolderAutomatically('local');
  assert.deepEqual((await preview()).pending, update.pending);
  const replacement = (await confirm(update)).ids[0];
  assert.notEqual(replacement, cancelled);
  assert.throws(() => wiki.imports.retry(cancelled), /取代/);
  wiki.imports.cancel(replacement);
  unlinkSync(path);
  const removal = await preview();
  assert.deepEqual(removal.pending, [{ path: 'hours.txt', state: 'cancelled' }]);
  assert.deepEqual(removal.changes.map(item => item.action), ['remove']);
  await wiki.imports.syncFolderAutomatically('local');
  assert.equal(wiki.source(archived.sourceId).versionInfo.status, 'active');
  assert.deepEqual((await preview()).pending, removal.pending);
  assert.equal((await confirm(removal)).retired, 1);
  assert.equal(wiki.source(archived.sourceId).versionInfo.status, 'superseded');
  assert.deepEqual((await preview()).pending, []);
});

test('directory sync previews changes, keeps the previous version active during a failed index, and retains old citations', async t => {
  const root = mkdtempSync(join(tmpdir(), 'wiki-inbox-'));
  const file = join(root, '阅读室.txt');
  const hidden = join(root, '.draft.txt');
  t.after(() => {
    for (const path of [file, hidden]) { try { unlinkSync(path); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
    rmdirSync(root);
  });
  let rejectEmbedding = false;
  const embeddings = { configured: true, name: 'sync-test', async embed(texts) {
    if (rejectEmbedding) throw new Error('embedding temporarily unavailable');
    return texts.map(() => [1, 0]);
  } };
  const wiki = openWiki(':memory:', local, embeddings, { sourceFolder: root });
  t.after(() => wiki.close());
  const base = await listen(createWikiServer(wiki), t);
  const request = (input) => fetch(`${base}/api/imports/folder`, input ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input)
  } : {});
  const preview = () => request().then(r => r.json());
  const sync = plan => request({ token: plan.token, paths: plan.changes.map(row => row.path) });
  async function completion(id, state) {
    for (let attempt = 0; attempt < 60; attempt++) {
      const job = wiki.imports.list().find(row => row.id === id);
      if (job?.state === state) return job;
      await setTimeout(15);
    }
    assert.fail(`Expected ${state} for ${id}`);
  }

  writeFileSync(file, '青榆阅读室开放时间到下午六点。');
  writeFileSync(hidden, '这份草稿不应出现在预览。');
  const stale = await preview();
  assert.deepEqual(stale.changes.map(({ action, path }) => [action, path]), [['add', '阅读室.txt']]);
  writeFileSync(file, '青榆阅读室开放时间到下午七点。');
  assert.equal((await sync(stale)).status, 409);
  const first = await sync(await preview());
  assert.equal(first.status, 202);
  const old = await completion((await first.json()).ids[0], 'done');
  const original = (await wiki.query({ question: '青榆阅读室开放时间' })).citations[0].passage.id;
  assert.equal(wiki.maintenance().vectors, 1);
  assert.equal((await preview()).changes.length, 0);

  rejectEmbedding = true;
  writeFileSync(file, '青榆阅读室开放时间到下午八点。');
  const updated = await preview();
  assert.equal(updated.changes[0].action, 'update');
  const jobId = (await (await sync(updated)).json()).ids[0];
  await completion(jobId, 'failed');
  assert.equal((await wiki.query({ question: '青榆阅读室开放时间' })).citations[0].id, old.sourceId);
  rejectEmbedding = false;
  wiki.imports.retry(jobId);
  const replacement = await completion(jobId, 'done');
  assert.equal(wiki.source(replacement.sourceId).versionInfo.replaces, old.sourceId);
  assert.match(wiki.passage(original).text, /七点/);
  assert.equal((await wiki.query({ question: '青榆阅读室开放时间' })).citations[0].id, replacement.sourceId);
  assert.equal(wiki.maintenance().vectors, 2);

  unlinkSync(file);
  const removed = await preview();
  assert.equal(removed.changes[0].action, 'remove');
  assert.equal((await (await sync(removed)).json()).retired, 1);
  assert.equal((await wiki.query({ question: '青榆阅读室开放时间' })).citations.length, 0);
  assert.match(wiki.passage(original).text, /七点/);
  writeFileSync(file, '青榆阅读室开放时间到下午八点。');
  const restored = await preview();
  assert.equal(restored.changes[0].action, 'restore');
  const latest = await completion((await (await sync(restored)).json()).ids[0], 'done');
  assert.equal(wiki.source(latest.sourceId).versionInfo.replaces, replacement.sourceId);
});

test('workspace data is isolated, viewer is read-only and admin may download a restorable backup', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'wiki-isolation-'));
  const config = join(directory, 'workspace.json');
  const admin = 'testAdminTokenFixtureOnly0001';
  const viewer = 'testViewerTokenFixtureOnly0001';
  const other = 'testOtherTokenFixtureOnly00001';
  writeFileSync(config, JSON.stringify([{ workspace: 'alpha', token: admin, role: 'admin' },
    { workspace: 'alpha', token: viewer, role: 'viewer' }, { workspace: 'beta', token: other, role: 'editor' }]));
  const access = workspaceAccess(config, directory, filename => openWiki(filename, local));
  const base = await listen(createWikiServer(null, access), t);
  t.after(() => { access.close(); rmSync(directory, { recursive: true, force: true }); });
  const request = (path, token, method = 'GET', data) => fetch(`${base}/api/${path}`, {
    method, headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}) },
    ...(data ? { body: JSON.stringify(data) } : {})
  });
  assert.equal((await request('state')).status, 401);
  const record = { title: 'Alpha private source', content: 'Alpha private file content' };
  assert.equal((await request('sources', viewer, 'POST', record)).status, 403);
  const created = await (await request('sources', admin, 'POST', record)).json();
  assert.equal((await request(`sources/${created.id}`, other)).status, 404);
  assert.equal((await request(`sources/${created.id}`, viewer)).status, 200);
  assert.equal((await request('backup', viewer)).status, 403);
  const response = await request('backup', admin);
  assert.equal(response.status, 200);
  const restored = join(directory, 'restored.sqlite');
  writeFileSync(restored, Buffer.from(await response.arrayBuffer()));
  const check = new DatabaseSync(restored, { readOnly: true });
  try { assert.equal(check.prepare('SELECT title FROM sources').get().title, record.title); }
  finally { check.close(); }
});

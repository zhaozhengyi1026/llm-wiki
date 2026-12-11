import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { makeModel } from '../src/model.js';
import { createWikiServer } from '../server.js';
import { openWiki, WikiError } from '../src/wiki.js';

async function listen(server, context) {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  context.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

function archiveEntries(buffer) {
  const tar = gunzipSync(buffer);
  const result = new Map();
  for (let start = 0; tar[start];) {
    const header = tar.subarray(start, start + 512);
    const name = header.toString('utf8', 0, 100).replace(/\0+$/, '');
    const size = parseInt(header.toString('ascii', 124, 135), 8);
    const checksum = header.reduce((sum, byte, index) => sum + (index >= 148 && index < 156 ? 32 : byte), 0);
    assert.equal(parseInt(header.toString('ascii', 148, 154), 8), checksum);
    const body = tar.subarray(start + 512, start + 512 + size);
    result.set(name, body);
    start += 512 + Math.ceil(size / 512) * 512;
  }
  return result;
}

test('public dataset seeds once, preserves provenance, and exports a cross-linked vault', async t => {
  const wiki = openWiki(':memory:', makeModel({}));
  t.after(() => wiki.close());
  assert.equal(wiki.snapshot().sources.length, 0);
  assert.equal(new Set(wiki.seed()).size, 426);
  assert.equal(new Set(wiki.seed()).size, 426);
  const state = wiki.snapshot();
  assert.equal(state.sources.length, 426);
  assert.equal(state.pages.filter(page => page.kind === 'answer').length, 5);
  assert.ok(state.pages.length >= 450);
  assert.ok(state.sources.every(source => source.pageId && source.example && source.url));
  assert.deepEqual(wiki.lint(), []);
  const answer = await wiki.query({ question: 'GraphRAG Global Search' });
  assert.equal(answer.citations[0].title, 'GraphRAG Global Search');
  assert.match(answer.related[0].title, /GraphRAG/);
  assert.deepEqual((await wiki.query({ question: 'xylophone aardvark' })).citations, []);
  assert.deepEqual((await wiki.query({ question: '？' })).citations, []);
  if (existsSync(new URL('../starter/text/rag.txt', import.meta.url))) {
    const fullText = await wiki.query({ question: 'Natural Questions WebQuestions' });
    assert.ok(fullText.citations.some(item => item.fromArchive && item.title.includes('RAG')));
  }
  const base = await listen(createWikiServer(wiki), t);
  assert.equal((await fetch(base)).status, 200);
  const missingModel = await fetch(`${base}/api/model/check`, { method: 'POST' });
  assert.equal(missingModel.status, 503);
  const attachment = await fetch(`${base}/api/originals/citations.pdf`);
  assert.equal(attachment.status, 200);
  const archive = archiveEntries(Buffer.from(await (await fetch(`${base}/api/export`)).arrayBuffer()));
  assert.ok(archive.has('index.md'));
  assert.ok(archive.has('log.md'));
  assert.ok(archive.has('graphs.json'));
  assert.equal([...archive.keys()].filter(name => name.startsWith('wiki/')).length, state.pages.length);
  const manifest = JSON.parse(archive.get('originals/provenance.json'));
  assert.equal(manifest.length, 430);
  for (const item of manifest) {
    const original = archive.get(`originals/${item.name}`);
    if (!original && item.bundled === false) continue;
    assert.equal(createHash('sha256').update(original).digest('hex'), item.sha256);
  }
  assert.equal((await fetch(`${base}/api/demo`, { method: 'POST', headers: { origin: 'https://outside.test' } })).status, 403);
  assert.equal((await fetch(`${base}/api/originals/graphrag-LICENSE.txt`)).status, 404);
});

test('all graph views have valid endpoints and traceable evidence', async t => {
  const wiki = openWiki(':memory:', makeModel({}));
  t.after(() => wiki.close());
  wiki.seed();
  const base = await listen(createWikiServer(wiki), t);
  const data = await (await fetch(`${base}/api/graph`)).json();
  assert.equal(Object.keys(data.sources).length, 426);
  for (const type of ['entities', 'projects', 'topics']) {
    const graph = data[type];
    const nodes = new Map(graph.nodes.map(node => [node.id, node]));
    assert.ok(nodes.size >= 16);
    assert.ok(graph.edges.length >= 40);
    for (const edge of graph.edges) {
      assert.ok(edge.sources.length > 0);
      for (const id of edge.sources) {
        assert.ok(data.sources[id].url.startsWith('https://'));
        assert.ok(nodes.get(edge.from).sources.includes(id));
        assert.ok(nodes.get(edge.to).sources.includes(id));
      }
    }
  }
  const edge = data.entities.edges.find(item => item.from === 'method:global search' && item.to === 'artifact:社区报告');
  assert.equal(edge.label, '使用');
  assert.equal(data.sources[edge.sources[0]].title, 'GraphRAG Global Search');
});

test('import is immutable and idempotent, topics accumulate sources, and notes are linted', async t => {
  const wiki = openWiki(':memory:', makeModel({}));
  t.after(() => wiki.close());
  const original = '\n\n陈列标签用于追踪实物。\r\n';
  const a = wiki.archive({ title: '馆藏记录', content: original, tags: ['馆藏', '馆藏'] });
  assert.equal(wiki.source(a.id).content, original);
  assert.equal(wiki.archive({ title: '重复记录', content: original }).id, a.id);
  const b = wiki.archive({ title: '出入库记录', content: '归档时间有助于定位每次移动。', tags: ['馆藏'] });
  assert.equal(wiki.lint().filter(item => item.type === 'pending').length, 2);
  const first = await wiki.compile(a.id, 'local');
  await wiki.compile(b.id, 'local');
  const topic = wiki.snapshot().pages.find(page => page.kind === 'topic');
  assert.equal(topic.sources, 2);
  wiki.notes(first.id, { notes: '可在 [[馆藏]] 中查看，也可核对 [[失效链接]]。' });
  assert.match((await wiki.compile(a.id, 'local')).notes, /馆藏/);
  assert.deepEqual(wiki.lint().map(item => item.type), ['broken']);
  wiki.notes(first.id, { notes: '  ' });
  assert.deepEqual(wiki.lint(), []);
  assert.equal((await wiki.query({ question: '陈列标签' })).citations[0].id, a.id);
  assert.throws(() => wiki.archive({ title: '错误地址', content: '正文', url: 'javascript:alert(1)' }), /HTTP/);
});

test('Chinese and mixed-language searches find expected project documents', async t => {
  const wiki = openWiki(':memory:', makeModel({}));
  t.after(() => wiki.close());
  wiki.seed();
  const examples = [
    ['GraphRAG 全局搜索', 'GraphRAG Global Search'],
    ['Ollama 如何控制 JSON 结构化输出', 'Ollama 结构化输出'],
    ['LlamaIndex 检索评估', 'LlamaIndex 检索评估'],
    ['Transformers KV 缓存', 'Transformers 的 KV 缓存'],
    ['DPR 段落检索', 'Transformers 的 DPR 模型'],
    ['ALCE 引用质量', '如何评估模型生成的引用']
  ];
  for (const [question, title] of examples) {
    const result = await wiki.query({ question });
    assert.ok(result.citations.slice(0, 3).some(item => item.title === title), `${question}: ${result.citations.map(item => item.title).join(', ')}`);
  }
  for (const question of ['Python 装饰器语法', '火星轨道周期是多少']) {
    assert.deepEqual((await wiki.query({ question })).citations, [], question);
  }
});

test('configured model HTTP integration checks connectivity, validates output and retains citations', async t => {
  let output = { status: 'ok' };
  let price = { cost: 0.00018, currency: 'CNY' };
  const endpoint = await listen(createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const input = JSON.parse(Buffer.concat(chunks));
    assert.equal(request.url, '/v1/chat/completions');
    assert.equal(input.model, 'integration-test');
    assert.equal(input.messages[0].role, 'system');
    assert.equal(request.headers.authorization, 'Bearer test-key');
    response.setHeader('Content-Type', 'application/json');
    const payload = JSON.parse(input.messages[1].content);
    const answer = payload.lines ? { supported: true, issues: [], keep: [1] } : output;
    response.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify(answer) } }],
      usage: { prompt_tokens: 20, completion_tokens: 5, total_tokens: 25, prompt_tokens_details: { cached_tokens: 5 }, ...price } }));
  }), t);
  const wiki = openWiki(':memory:', makeModel({ WIKI_LLM_BASE_URL: `${endpoint}/v1`, WIKI_LLM_MODEL: 'integration-test', WIKI_LLM_API_KEY: 'test-key' }));
  t.after(() => wiki.close());
  const workstation = await listen(createWikiServer(wiki), t);
  const checked = await fetch(`${workstation}/api/model/check`, { method: 'POST' });
  assert.equal(checked.status, 200);
  assert.equal((await checked.json()).name, 'integration-test');
  const visibleState = await (await fetch(`${workstation}/api/state`)).text();
  assert.match(visibleState, /integration-test/);
  assert.doesNotMatch(visibleState, /test-key/);
  output = { summary: '测试摘要', topics: [{ title: '引用', body: '保存引用。' }] };
  const { id } = wiki.archive({ title: '引用记录', content: '借阅记录保存引用。', tags: ['引用'] });
  assert.equal((await wiki.compile(id, 'model')).body, '测试摘要');
  output = { summary: null, topics: [] };
  await assert.rejects(wiki.compile(id, 'model'), /格式无效/);
  assert.equal(wiki.page(wiki.source(id).pageId).body, '测试摘要');
  output = { answer: '引用无效 [2]' };
  await assert.rejects(wiki.query({ question: '引用', mode: 'model' }), /引用编号无效/);
  output = { answer: '记录需要保存引用。[1]' };
  const answer = await wiki.query({ question: '引用', mode: 'model', verify: true });
  assert.equal(answer.modelCalled, true);
  assert.equal(answer.modelName, 'integration-test');
  assert.deepEqual(answer.usage, { calls: 2, reportedCalls: 2, inputTokens: 40, outputTokens: 10, totalTokens: 50,
    price: { amount: 0.00036, currency: 'CNY', estimated: false } });
  const page = wiki.saveAnswer(answer);
  assert.equal(page.evidence[0].id, id);
  assert.equal(page.evidence[0].body, '[1]');
  assert.equal(page.kind, 'answer');
  price = {};
  const pricedModel = makeModel({ WIKI_LLM_BASE_URL: `${endpoint}/v1`, WIKI_LLM_MODEL: 'integration-test', WIKI_LLM_API_KEY: 'test-key',
    WIKI_LLM_BILLING_CURRENCY: 'CNY', WIKI_LLM_PRICE_INPUT_PER_MILLION: '2',
    WIKI_LLM_PRICE_CACHED_INPUT_PER_MILLION: '0.4', WIKI_LLM_PRICE_OUTPUT_PER_MILLION: '8' });
  let estimated;
  await pricedModel.ask('test', {}, (_, amount) => { estimated = amount; });
  assert.deepEqual(estimated, { amount: 0.000072, currency: 'CNY', estimated: true });
});

test('the original archived paper and note match the expected titles', () => {
  const record = JSON.parse(readFileSync(new URL('../starter/provenance.json', import.meta.url)));
  assert.match(record.find(item => item.name === 'rag.pdf').url, /2005\.11401v4/);
  const idea = record.find(item => item.name === 'karpathy.md');
  assert.match(idea.url, /^https:\/\/gist.github.com\/karpathy\//);
  const original = new URL('../starter/originals/karpathy.md', import.meta.url);
  if (existsSync(original)) assert.match(readFileSync(original, 'utf8'), /^# LLM Wiki/);
});

test('streamed queries report retrieval and model wait before the cited answer', async t => {
  const gate = Promise.withResolvers();
  let fail = false;
  const wiki = openWiki(':memory:', {
    configured: true,
    async ask() {
      await gate.promise;
      if (fail) throw new WikiError('模型服务暂时不可用。', 502);
      return { answer: '水样需要记录采样时间。[1]' };
    }
  });
  t.after(() => wiki.close());
  const source = wiki.archive({ title: '水样记录', content: '水样需要记录采样时间。' });
  await wiki.compile(source.id, 'local');
  const base = await listen(createWikiServer(wiki), t);
  const request = mode => fetch(`${base}/api/query/stream`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: '水样', mode }) });
  const response = await request('model');
  assert.equal(response.headers.get('content-type'), 'application/x-ndjson; charset=utf-8');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    while (!buffer.includes('"generating"')) {
      const { value, done } = await reader.read();
      assert.equal(done, false);
      buffer += value;
    }
    assert.match(buffer, /"retrieving"/);
    assert.doesNotMatch(buffer, /"result"/);
  } finally {
    gate.resolve();
  }
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) buffer += chunk.value;
  const events = buffer.trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(events.map(event => event.stage || event.type), ['retrieving', 'generating', 'validating', 'result']);
  assert.equal(events.at(-1).result.citations[0].id, source.id);
  fail = true;
  const failed = (await (await request('model')).text()).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(failed.map(event => event.stage || event.type), ['retrieving', 'generating', 'error']);
  const local = (await (await request('local')).text()).trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(local.map(event => event.stage || event.type), ['retrieving', 'preparing', 'result']);
});

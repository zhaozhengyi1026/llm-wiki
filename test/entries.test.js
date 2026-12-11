import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { openWiki } from '../src/wiki.js';
import { createConnectors } from '../src/connectors.js';

test('extracted facts require exact original quotes; indexed entries, corrections and feedback preserve provenance', async t => {
  const quote = 'GraphRAG uses community reports for global search.';
  let extractionCalls = 0;
  const wiki = openWiki(':memory:', { configured: true, name: 'test', async ask(_, input) {
    if (input.facts) return { checks: [{ number: 1, supported: true, reason: 'Exact statement.' }] };
    extractionCalls++;
    const valid = { name: 'GraphRAG', type: 'method', passage: 1, quote };
    return { facts: [
      { ...valid, kind: 'definition', value: quote },
      { ...valid, kind: 'relation', predicate: 'uses', value: 'community reports', targetType: 'artifact' },
      { ...valid, kind: 'attribute', predicate: 'latency', value: '10 ms', quote: 'Quotes invented by the model must fail.' }
    ] };
  } });
  t.after(() => wiki.close());
  const { id } = wiki.archive({ title: 'GraphRAG evidence', content: '## PDF page 4\n\n' + quote, url: 'https://example.test/manual' });
  await wiki.compile(id, 'local');
  assert.equal(wiki.entries.enqueue([id]), 1);
  await wiki.entries.run(2);
  assert.equal(wiki.entries.stats().documents.complete, 1);
  assert.equal(wiki.entries.stats().batches[0].rejected, 1);
  const [entry] = wiki.entries.search('GraphRAG');
  const detail = wiki.entries.record(entry.id);
  const [definition] = detail.facts.filter(fact => fact.kind === 'definition');
  assert.equal(definition.page, 4);
  assert.equal(wiki.passage(definition.passage_id).sourceId, id);
  assert.match(detail.body, /#passage\//);
  assert.equal((await wiki.entries.audit([definition.id]))[0].supported, true);
  assert.equal((await wiki.query({ question: 'How does GraphRAG work?', strategy: 'entity' })).citations[0].entityPath[0].to, 'community reports');
  assert.throws(() => wiki.entries.review(definition.id, 'approved', 'Check quote.', undefined, 'text missing from original'), /逐字/);
  wiki.entries.review(definition.id, 'approved', 'Confirmed in the passage.',
    'GraphRAG relies on community reports for global search.', quote);
  assert.match(wiki.entries.record(entry.id).body, /relies on/);
  assert.equal(wiki.entries.enqueue([id], { rebuild: true }), 1);
  await wiki.entries.run(2);
  assert.match(wiki.entries.record(entry.id).body, /relies on/);
  assert.equal(extractionCalls, 2);
  const feedback = wiki.entries.feedback({ question: 'What uses community reports?', issue: 'Missing method.', entryId: entry.id });
  wiki.entries.recordRetest(feedback.id, { answer: 'GraphRAG', citations: [] });
  wiki.entries.feedback({ id: feedback.id, state: 'resolved', resolution: 'Rechecked the source.' });
  assert.equal(wiki.entries.feedbackRecord(feedback.id).checks[0].answer, 'GraphRAG');
  wiki.changeVersion(id, { status: 'archived' });
  assert.deepEqual(wiki.entries.search('GraphRAG'), []);
  assert.ok(wiki.entries.record(entry.id).facts.every(fact => !fact.active));
});

test('SQLite and HTTPS JSON connectors produce repeatable versionable snapshots', async t => {
  const root = mkdtempSync(join(tmpdir(), 'wiki-connectors-'));
  const database = join(root, 'input.sqlite');
  const config = join(root, 'connectors.json');
  const target = join(root, 'connectors');
  let connector;
  t.after(() => {
    connector?.close();
    for (const path of [join(target, 'database.md'), join(target, 'api.md'), join(target, '.connector-status.sqlite'), database, config]) unlinkSync(path);
    rmdirSync(target);
    rmdirSync(root);
  });
  const db = new DatabaseSync(database);
  db.exec("CREATE TABLE catalog(title TEXT); INSERT INTO catalog VALUES ('Sample catalogue record');");
  db.close();
  writeFileSync(config, JSON.stringify([
    { id: 'database', kind: 'sqlite', database: 'input.sqlite', query: 'SELECT title FROM catalog' },
    { id: 'api', kind: 'api', url: 'https://example.test/items?limit=20', arrayField: 'results' }
  ]));
  connector = createConnectors(config, root, async (url, options) => {
    assert.equal(url.protocol, 'https:');
    assert.equal(options.redirect, 'error');
    return new Response(JSON.stringify({ results: [{ title: 'Sample public API record' }] }));
  });
  assert.equal((await connector.refresh('database')).records, 1);
  assert.equal((await connector.refresh('api')).records, 1);
  assert.match(readFileSync(join(target, 'database.md'), 'utf8'), /Sample catalogue record/);
  const content = readFileSync(join(target, 'api.md'), 'utf8');
  assert.match(content, /Sample public API record/);
  assert.match(content, /https:\/\/example\.test\/items/);
  await connector.refresh('api');
  assert.equal(readFileSync(join(target, 'api.md'), 'utf8'), content);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { samples, seedPolicies } from '../evaluation/dataset.mjs';
import { openWiki } from '../src/wiki.js';

test('evaluation cases have unique stable IDs, source anchors and answer requirements', () => {
  assert.equal(new Set(samples.map(item => item.id)).size, 62);
  assert.equal(samples.filter(item => item.split === 'development').length, 50);
  assert.equal(samples.filter(item => item.split === 'holdout').length, 12);
  for (const { id, expected, points, refusal, type } of samples) {
    if (type === 'unanswerable') {
      assert.deepEqual(expected, [], id);
      assert.ok(refusal, id);
    } else assert.ok(points.length && expected.length, id);
    for (const { criterion, reference } of points) {
      assert.ok(criterion.trim() && expected.includes(reference.title), id);
      assert.ok(reference.fixture ? reference.excerpt : reference.url.endsWith(`#L${reference.fromLine}-L${reference.toLine}`), id);
    }
  }
});

test('holdout version cases retrieve only versions effective at the requested date', async t => {
  const wiki = openWiki(':memory:', { configured: false });
  t.after(() => wiki.close());
  await seedPolicies(wiki);
  for (const item of samples.filter(row => row.asOf)) {
    const result = await wiki.query({ question: item.question, asOf: item.asOf, strategy: 'hybrid' });
    assert.deepEqual(result.citations.map(citation => citation.title), item.expected, item.id);
  }
});

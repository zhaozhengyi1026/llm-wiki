import { resolve } from 'node:path';
import { openWiki } from '../src/wiki.js';
import { makeModel } from '../src/model.js';

const args = process.argv.slice(2);
const model = makeModel();
if (!model.configured) throw new Error('Configure the LLM before extraction.');
const wiki = openWiki(resolve(process.env.WIKI_DATABASE_PATH || 'data/wiki.sqlite'), model);
try {
  if (args.includes('--split-stalled')) console.log(JSON.stringify({ repartitioned: wiki.entries.splitStalled() }));
  if (args.includes('--recover')) wiki.entries.resetInterrupted();
  const ids = wiki.snapshot().sources.filter(item => item.example || args.includes('--include-private')).map(item => item.id);
  const limit = Number(args.find(arg => arg.startsWith('--limit='))?.slice(8) ?? ids.length);
  const concurrency = Number(args.find(arg => arg.startsWith('--concurrency='))?.slice(14) ?? 8);
  if (!Number.isInteger(limit) || limit < 1 || !Number.isInteger(concurrency) || concurrency < 1 || concurrency > 16) throw new Error('Invalid limit or concurrency.');
  const queued = wiki.entries.enqueue(ids.slice(0, limit), { retry: args.includes('--retry') });
  console.log(JSON.stringify({ queued, sourceCount: Math.min(ids.length, limit), concurrency }));
  let finished = 0;
  await wiki.entries.run(concurrency, () => {
    if (++finished % 20 === 0) console.log(JSON.stringify({ attemptsFinished: finished, ...wiki.entries.stats() }));
  });
  const result = wiki.entries.stats();
  console.log(JSON.stringify(result));
  if (result.batches.some(item => item.state === 'failed' || item.state === 'running')) process.exitCode = 1;
} finally { wiki.close(); }

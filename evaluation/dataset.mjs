import { readFileSync } from 'node:fs';
import { development } from './development.mjs';
import { holdout, policies } from './holdout.mjs';

const read = relative => readFileSync(new URL(relative, import.meta.url), 'utf8');
const provenance = new Map(JSON.parse(read('../starter/provenance.json')).map(entry => [entry.name, entry]));
const titles = new Map(JSON.parse(read('../starter/projects.json')).map(entry => [entry.url, entry.title]));
const references = new Map();

function reference(location) {
  if (references.has(location)) return references.get(location);
  if (location.startsWith('fixture:')) {
    const policy = policies[Number(location.slice(8))];
    if (!policy) throw new Error(`Missing test policy ${location}`);
    return { title: policy.title, fixture: true, excerpt: policy.content };
  }
  const [file, anchor] = location.split('#');
  const entry = provenance.get(file);
  if (!entry || !anchor || !titles.has(entry.url)) throw new Error(`Missing source for ${location}`);
  const raw = read(`../starter/originals/${file}`);
  const lines = [...raw.matchAll(/[^\n]+(?:\n|$)|\n/g)];
  const start = lines.findIndex(([line]) => line.replace(/^#+\s+/, '').replace(/^title:\s+/, '').trim().startsWith(anchor));
  if (start < 0) throw new Error(`Missing anchor ${location}`);
  const end = Math.min(start + 100, lines.length);
  const ref = { title: titles.get(entry.url), file, anchor, fromLine: start + 1, toLine: end,
    start: lines[start].index, end: lines[end]?.index ?? raw.length,
    url: `${entry.url}#L${start + 1}-L${end}` };
  references.set(location, ref);
  return ref;
}

const key = new Map();
for (const line of read('./answer-key.txt').split(/\r?\n/)) {
  if (!line.trim() || line.startsWith('#')) continue;
  const [id, location, criterion] = line.split('|');
  if (!criterion || !development.some(item => item.id === id && item.expected.length)) throw new Error(`Invalid answer key row: ${id}`);
  if (!key.has(id)) key.set(id, []);
  key.get(id).push([location, criterion]);
}

function withReferences(row) {
  const points = row.points.map(([where, criterion]) => ({ criterion, reference: reference(where) }));
  const expected = [...new Set(points.map(point => point.reference.title))];
  if (!expected.length && !row.refusal || row.expected &&
      (row.expected.length !== expected.length || row.expected.some(title => !expected.includes(title)))) {
    throw new Error(`Source labels and key disagree for ${row.id}`);
  }
  return { ...row, expected, points };
}

export const samples = [
  ...development.map(row => ({ ...row, split: 'development', points: key.get(row.id) || [],
    refusal: row.type === 'unanswerable' ? '知识库缺少所问事实，说明依据不足，避免推测。' : undefined })),
  ...holdout.map(row => ({ ...row, split: 'holdout' }))
].map(withReferences);

export const relationSamples = [
  { id: 'G01', question: 'Global Search 与 DRIFT Search 的证据通过什么对象连在一起？它们各自怎么用它？', points: [
    ['graphrag-08.md#Methodology', 'Global Search 从社区报告中提取要点并进行归并。'],
    ['graphrag-09.md#Combining Local and Global Search', 'DRIFT 用社区报告提供全局背景并驱动后续局部查询。']
  ] },
  { id: 'G02', question: 'GraphRAG 索引如何给 Global Search 准备资料？请指出两边共用的产物及其用途。', points: [
    ['graphrag-04.md#community_reports', 'GraphRAG 索引生成社区报告。'],
    ['graphrag-08.md#Methodology', 'Global Search 将社区报告用于全库范围的汇总。']
  ] },
  { id: 'G03', question: 'DRIFT Search 怎样借助 Local Search？Local Search 又靠哪些材料获得具体细节？', points: [
    ['graphrag-09.md#Combining Local and Global Search', 'DRIFT 利用全局背景生成后续问题，再向局部搜索获取细节。'],
    ['graphrag-07.md#Entity-based Reasoning', 'Local Search 从实体出发结合相关图谱信息和文本单元。']
  ] },
  { id: 'G04', question: 'Ollama 和 JSON Schema 之间通过什么能力连接？调用时把 schema 放到哪里？', points: [
    ['ollama-22.mdx#Generating structured JSON with a schema', '通过结构化输出传递 JSON Schema，原生 API 使用 format 参数。']
  ] }
].map(row => withReferences({ ...row, type: row.points.length > 1 ? 'multi' : 'single', split: 'relation' }));

export async function seedPolicies(wiki) {
  let previous;
  for (const { title, content, tags, version, validFrom } of policies) {
    const { id } = wiki.archive({ title, content, tags, version, validFrom });
    await wiki.compile(id, 'local');
    if (previous) wiki.changeVersion(id, { version, validFrom, replaces: previous });
    previous = id;
  }
}

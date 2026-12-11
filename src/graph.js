const projectNames = {
  'microsoft/graphrag': 'GraphRAG',
  'run-llama/llama_index': 'LlamaIndex',
  'ollama/ollama': 'Ollama',
  'huggingface/transformers': 'Hugging Face Transformers'
};

export function sourceCollection(repository, isPublic) {
  return isPublic ? projectNames[repository] || '论文与方法' : '我的资料';
}

// Each semantic edge cites a named document from the reviewed starter set.
const facts = [
  ['GraphRAG', '提供', 'Local Search', 'GraphRAG 查询方式概览'],
  ['GraphRAG', '提供', 'Global Search', 'GraphRAG 查询方式概览'],
  ['GraphRAG', '提供', 'DRIFT Search', 'GraphRAG 查询方式概览'],
  ['Local Search', '使用', '实体与关系', 'GraphRAG Local Search'],
  ['Local Search', '使用', '文本单元', 'GraphRAG Local Search'],
  ['Global Search', '使用', '社区报告', 'GraphRAG Global Search'],
  ['Global Search', '采用', 'MapReduce', 'GraphRAG Global Search'],
  ['DRIFT Search', '结合', 'Local Search', 'GraphRAG DRIFT Search'],
  ['DRIFT Search', '使用', '社区报告', 'GraphRAG DRIFT Search'],
  ['GraphRAG 索引', '产出', '社区报告', 'GraphRAG 的索引产物'],
  ['GraphRAG 索引', '产出', '实体与关系', 'GraphRAG 的索引产物'],
  ['GraphRAG 索引', '产出', '文本单元', 'GraphRAG 的索引产物'],
  ['GraphRAG', '包含', 'GraphRAG 索引', 'GraphRAG 索引概览'],
  ['LLM Wiki', '保存', '来源页', 'LLM Wiki 的资料整理工作流'],
  ['LLM Wiki', '维护', '主题页', 'LLM Wiki 的资料整理工作流'],
  ['LLM Wiki', '回写', '综合页', 'LLM Wiki 的资料整理工作流'],
  ['RAG', '构建于', '段落检索', 'RAG 如何为生成提供证据'],
  ['RAG', '使用', '生成模型', 'RAG 如何为生成提供证据'],
  ['RAG', '索引', '维基百科', 'RAG 如何为生成提供证据'],
  ['DPR', '实现', '段落检索', 'Transformers 的 DPR 模型'],
  ['DPR', '使用', '问题编码器', 'Transformers 的 DPR 模型'],
  ['DPR', '使用', '上下文编码器', 'Transformers 的 DPR 模型'],
  ['Hugging Face Transformers', '支持', 'DPR', 'Transformers 的 DPR 模型'],
  ['Hugging Face Transformers', '支持', 'KV 缓存', 'Transformers 的 KV 缓存'],
  ['Hugging Face Transformers', '支持', '聊天模板', 'Transformers 聊天模板'],
  ['LlamaIndex', '支持', '属性图索引', 'LlamaIndex 属性图索引'],
  ['LlamaIndex', '支持', '向量存储', 'LlamaIndex 向量存储'],
  ['LlamaIndex', '提供', '检索评估', 'LlamaIndex 检索评估'],
  ['LlamaIndex', '使用', '文档节点', 'LlamaIndex 文档加载与切分'],
  ['LlamaIndex', '支持', '重排序', 'LlamaIndex 重排序'],
  ['向量存储', '持久化', '文本嵌入', 'LlamaIndex 向量存储'],
  ['重排序', '重排', '候选节点', 'LlamaIndex 重排序'],
  ['Ollama', '提供', 'OpenAI 兼容接口', 'Ollama 的 OpenAI 兼容接口'],
  ['Ollama', '提供', '文本嵌入', 'Ollama 文本嵌入'],
  ['Ollama', '支持', '结构化输出', 'Ollama 结构化输出'],
  ['Ollama', '使用', 'Modelfile', 'Ollama Modelfile'],
  ['结构化输出', '支持', 'JSON Schema', 'Ollama 结构化输出'],
  ['ALCE', '评估', '引用质量', '如何评估模型生成的引用'],
  ['ALCE', '评估', '回答正确性', '如何评估模型生成的引用'],
  ['ALCE', '评估', '流畅性', '如何评估模型生成的引用']
];

const methods = new Set(['Local Search', 'Global Search', 'DRIFT Search', 'DPR', 'RAG', 'MapReduce', '检索评估', '重排序', '段落检索', 'ALCE']);
const artifacts = new Set(['社区报告', '文本单元', '实体与关系', '来源页', '主题页', '综合页', '维基百科', '文档节点', '候选节点', 'Modelfile', 'JSON Schema']);
const key = title => title.normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase();
const entityLabels = [...new Set(facts.flatMap(([from, , to]) => [from, to]))];
const translations = new Map([
  ['社区报告', 'community report'], ['文本单元', 'text unit'], ['实体与关系', 'entities and relationships'],
  ['段落检索', 'passage retrieval'], ['问题编码器', 'question encoder'], ['上下文编码器', 'context encoder'],
  ['属性图索引', 'property graph index'], ['向量存储', 'vector store'], ['文本嵌入', 'embedding'],
  ['检索评估', 'retrieval evaluation'], ['重排序', 'rerank'], ['文档节点', 'node'],
  ['结构化输出', 'structured output'], ['上下文长度', 'context length'], ['KV 缓存', 'kv cache'], ['聊天模板', 'chat template']
]);

export function entityTerms(edges) {
  return [...new Set(edges.flatMap(({ from, to }) => [from, to].flatMap(label => [key(label), translations.get(label)].filter(Boolean))))];
}

export function entityEvidence(question, sources) {
  const normalized = key(question);
  const matches = entityLabels.filter(label => {
    const term = key(label);
    if (/^[a-z0-9 ]+$/.test(term)) return new RegExp(`(?:^|[^a-z0-9])${term}(?=$|[^a-z0-9])`).test(normalized);
    return normalized.includes(term);
  });
  if (!matches.length) return [];
  const named = new Set(matches);
  const available = facts.filter(([, , , evidence]) => sources.has(evidence));
  const adjacent = available.filter(([from, , to]) => named.has(from) || named.has(to));
  const other = ([from, , to]) => named.has(from) ? to : from;
  const ranked = adjacent.map(edge => {
    const [from, relation, to] = edge;
    const between = named.has(from) && named.has(to);
    const shared = !between && adjacent.some(candidate => candidate !== edge && other(candidate) === other(edge) &&
      (named.has(candidate[0]) ? candidate[0] : candidate[2]) !== (named.has(from) ? from : to));
    const score = (between ? 8 : shared ? 5 : 1) + Number(normalized.includes(key(relation)));
    return { edge, score };
  }).sort((a, b) => b.score - a.score);
  const evidence = new Map();
  for (const { edge: [from, relation, to, title] } of ranked.slice(0, 8)) {
    const id = sources.get(title);
    if (!evidence.has(id)) evidence.set(id, []);
    evidence.get(id).push({ from, relation, to });
  }
  return [...evidence].slice(0, 4);
}

function createGraph() {
  const nodes = new Map();
  const edges = new Map();
  function node(kind, label, pageId = null) {
    const id = `${kind}:${key(label)}`;
    if (!nodes.has(id)) nodes.set(id, { id, kind, label, pageId, sources: new Set() });
    return id;
  }
  function addSource(id, sourceId) {
    nodes.get(id).sources.add(sourceId);
  }
  function edge(a, b, label, sourceId, directional = false) {
    const [from, to] = directional ? [a, b] : [a, b].sort();
    const id = `${from}/${label}/${to}`;
    if (!edges.has(id)) edges.set(id, { id, from, to, label, directional, sources: new Set() });
    edges.get(id).sources.add(sourceId);
    addSource(a, sourceId);
    addSource(b, sourceId);
  }
  function finish(minimum = 1) {
    return {
      nodes: [...nodes.values()].map(item => ({ ...item, sources: [...item.sources] })),
      edges: [...edges.values()].filter(item => item.sources.size >= minimum)
        .map(item => ({ ...item, sources: [...item.sources] })).sort((a, b) => b.sources.length - a.sources.length)
    };
  }
  return { node, addSource, edge, finish };
}

export function buildGraphs({ sources, pages }, topicEvidence, extracted = []) {
  const topics = createGraph();
  const collections = createGraph();
  const entities = createGraph();
  const topicPages = new Map(pages.filter(page => page.kind === 'topic').map(page => [key(page.title), page.id]));
  const sourceByTitle = new Map(sources.filter(source => source.example && source.pageId).map(source => [source.title, source]));
  const projectLabels = new Set(Object.values(projectNames));
  const projects = new Set([...projectLabels, 'LLM Wiki']);

  for (const source of sources.filter(record => record.pageId)) {
    const project = collections.node('collection', source.collection);
    collections.addSource(project, source.id);
    const tags = (topicEvidence.get(source.id) || []).filter(title => !projectLabels.has(title) && topicPages.has(key(title)));
    const nodes = tags.map(title => topics.node('topic', title, topicPages.get(key(title))));
    for (const [index, title] of tags.entries()) {
      topics.addSource(nodes[index], source.id);
      collections.edge(project, collections.node('topic', title, topicPages.get(key(title))), '覆盖主题', source.id, true);
      for (const next of nodes.slice(index + 1)) topics.edge(nodes[index], next, '同资料共现', source.id);
    }
  }

  function entity(label, extractedType) {
    const kind = projects.has(label) ? 'collection' : methods.has(label) ? 'method' : artifacts.has(label) ? 'artifact' :
      ['method','artifact'].includes(extractedType) ? extractedType : 'concept';
    return entities.node(kind, label, topicPages.get(key(label)));
  }
  for (const [from, label, to, evidence] of facts) {
    const source = sourceByTitle.get(evidence);
    if (source) entities.edge(entity(from), entity(to), label, source.id, true);
  }
  const relations = { uses: '使用', produces: '产出', part_of: '属于', supports: '支持', implements: '实现',
    depends_on: '依赖', contrasts_with: '对照', evaluates: '评估' };
  for (const row of extracted) {
    entities.edge(entity(row.origin, row.originType), entity(row.target, row.targetType), relations[row.relation], row.sourceId, true);
  }
  return {
    topics: topics.finish(), projects: collections.finish(), entities: entities.finish(),
    sources: Object.fromEntries(sources.map(({ id, title, collection, url }) => [id, { title, collection, url }]))
  };
}

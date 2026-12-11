import { readFileSync } from 'node:fs';

const curated = JSON.parse(readFileSync(new URL('../starter/projects.json', import.meta.url), 'utf8')).slice(0, 32);
const questions = [
  'GraphRAG 索引阶段做什么？', 'GraphRAG 如何编排索引工作流？', 'GraphRAG 索引输入需要什么文档标识？',
  'GraphRAG 索引输出哪些数据产物？', 'GraphRAG 有哪些索引方法和成本取舍？', 'GraphRAG 支持哪些查询方式？',
  'GraphRAG Local Search 怎样用实体与文本单元？', 'GraphRAG Global Search 怎样使用社区报告？', 'GraphRAG DRIFT Search 如何结合上下文？',
  'LlamaIndex 怎么把 Document 切成 Node？', 'LlamaIndex 如何用 doc_id 和哈希去重或更新？', 'LlamaIndex 如何抽取节点元数据？',
  'LlamaIndex 支持哪些索引类型？', 'LlamaIndex 属性图索引怎样生成图结构？', 'LlamaIndex 嵌入模型如何比较向量？',
  'LlamaIndex 的重排序怎样重新排序候选？', 'LlamaIndex 向量存储怎样保存嵌入？', 'LlamaIndex 如何评估预期节点是否被召回？',
  'LlamaIndex 评估检索结果和最终响应有什么差异？', 'LlamaIndex 如何持久化并加载索引？',
  'Ollama 有哪些 OpenAI 兼容 API？', 'Ollama 怎样用 JSON Schema 输出结构化结果？', 'Ollama 如何生成文本嵌入？',
  'Ollama 的上下文长度怎样影响资源？', 'Ollama API 流式响应如何分块返回？', 'Ollama Modelfile 声明哪些参数？',
  'DPR 如何用问题编码器和上下文编码器检索段落？', 'Transformers 的 KV cache 如何减少重复计算？',
  'Transformers 的生成策略如何选择贪心或采样？', 'Transformers 聊天模板如何编码角色？',
  'Transformers pipeline 如何封装任务的预处理与推理？', 'Transformers 抽取式问答如何定位答案跨度？'
];
const comparisons = [
  ['GraphRAG 的 Local Search 和 Global Search 对照社区报告与实体', [6, 7]],
  ['GraphRAG 索引的输入和输出分别有哪些', [2, 3]],
  ['LlamaIndex 切分文档后如何做元数据抽取', [9, 11]],
  ['LlamaIndex 怎样用嵌入模型和向量存储', [14, 16]],
  ['LlamaIndex 检索评估和重排序在哪些环节发生', [15, 17]],
  ['Ollama 如何使用兼容接口和结构化输出', [20, 21]],
  ['Ollama 的上下文长度和 API 流式响应有什么区别', [23, 24]],
  ['Transformers 用 KV 缓存怎样配合生成策略', [27, 28]]
];
const negative = [
  'What is the reimbursement limit in the new internal policy for Company X?',
  'What is the production p95 latency of this wiki?', '火星轨道周期是多少？', '哪位员工今天提交了未公开休假申请？',
  '紫杉市第九小学明天几点放学？', '今年河边露天市场的摊租多少钱？', 'Xylophone aardvark cricket championship results',
  '未发布的公司薪酬等级 P19 年终奖是多少？', '我未提供的宠物医院化验报告结果是什么？', '如何办理金丝雀港的年度船票？'
];
export const development = [
  ...questions.map((question, index) => ({ question, expected: [curated[index].title], type: 'single' })),
  ...comparisons.map(([question, evidence]) => ({ question, expected: evidence.map(index => curated[index].title), type: 'multi' })),
  ...negative.map(question => ({ question, expected: [], type: 'unanswerable' }))
].map((item, index) => ({ id: `Q${String(index + 1).padStart(2, '0')}`, ...item }));

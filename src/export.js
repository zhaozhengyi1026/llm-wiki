import { gzipSync } from 'node:zlib';
import MarkdownIt from 'markdown-it';
import katex from 'katex';
import { createMarkdown } from '../public/markdown.js';

const answerRenderer = createMarkdown(MarkdownIt, katex);

const labels = { source: '来源页', topic: '主题页', answer: '综合页' };
const actions = { import: '导入', compile: '整理', query: '查询', lint: '检查', save: '保存回答', edit: '编辑笔记' };
const plain = value => value.replace(/\s+/g, ' ').replace(/[\\[\]#<>`*_]/g, '\\$&');

export function shareAnswer(page, passage, source) {
  const html = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const citations = page.evidence.map(item => {
    const number = Number(item.body.match(/^\[(\d+)\]$/)?.[1]);
    return { ...item, number, anchor: Number.isInteger(number) ? `#reference-${number}` : '' };
  });
  const references = citations.map(item => {
    const origin = source(item.id);
    const part = item.passageId && passage(item.passageId);
    const position = part?.page ? `PDF 第 ${part.page} 页` : part ? `字符 ${part.start + 1}–${part.end}` : '';
    const link = /^https?:\/\//i.test(origin.url || '') ? `<a href="${html(origin.url)}">打开公开原件</a>` : '';
    return `<li${item.anchor ? ` id="${item.anchor.slice(1)}"` : ''}><strong>${html(item.body)} ${html(item.title)}</strong> <span>${html(position)}</span> ${link}${part ? `<blockquote>${html(part.text)}</blockquote>` : ''}</li>`;
  }).join('');
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>${html(page.title)}</title><style>body{max-width:46rem;margin:0 auto;padding:2rem 1.2rem;font:18px/1.65 SimSun,"宋体",serif;color:#1c2638}header{border-bottom:1px solid #dce4f0}a{color:#315580}blockquote{margin:.6rem 0 1rem;padding:.5rem .8rem;border-left:2px solid #315580;background:#f4f7fc;white-space:pre-wrap;overflow-wrap:anywhere}.answer{overflow-wrap:anywhere}.markdown-table,pre,.math-display{overflow:auto}pre{padding:12px;background:#f4f7fc}table{border-collapse:collapse}th,td{border:1px solid #dce4f0;padding:5px 9px}th{background:#e6eefb}li{margin-bottom:.4rem}</style>
    <header><p>llm-wiki资料问答库</p><h1>${html(page.title)}</h1></header><main><article class="answer">${answerRenderer.render(page.body, { citations, unwrap: true, copyCode: false })}</article>
    <section><h2>引用原文</h2><ol>${references}</ol></section></main></html>`;
}

export function markdown(state, originalDir = 'originals') {
  const files = new Map();
  const titles = new Map();
  for (const page of state.pages) {
    const key = page.title.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
    titles.set(key, [...(titles.get(key) || []), page.id]);
  }
  const links = body => body.replace(/\[\[([^\]\n]+)\]\]/g, (match, title) => {
    const ids = titles.get(title.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim());
    return ids?.length === 1 ? `[${plain(title)}](${ids[0]}.md)` : match;
  });
  const index = ['# llm-wiki资料问答库', '', `${state.sources.length} 份资料，${state.pages.length} 个知识页。`, ''];
  for (const kind of ['answer', 'topic', 'source']) {
    index.push(`## ${labels[kind]}`, '');
    for (const page of state.pages.filter(item => item.kind === kind)) {
      index.push(`- [${plain(page.title)}](wiki/${page.id}.md) · ${page.evidence.length} 份来源`);
    }
    index.push('');
  }
  for (const page of state.pages) {
    const lines = [`# ${plain(page.title)}`, '', `${labels[page.kind]} · ${page.updated}`, '', page.method === 'model' ? links(page.body) : page.body];
    if (page.evidence.length) lines.push('', '## 来源');
    for (const item of page.evidence) {
      const title = `${plain(item.title)}${item.example ? '（公开资料笔记）' : ''}`;
      const source = `**[${title}](../raw/${item.id}.md)**`;
      if (page.kind === 'answer') lines.push('', `- ${item.body} ${source}${item.passageId ? ` · [引用段落](../passages/${item.passageId}.md)` : ''}`);
      else lines.push('', source, '', item.method === 'model' ? links(item.body) : item.body);
    }
    if (page.notes) lines.push('', '## 我的笔记', '', links(page.notes));
    files.set(`wiki/${page.id}.md`, `${lines.join('\n').trimEnd()}\n`);
  }
  if (state.entries?.length) {
    index.push('## 结构化词条', '');
    for (const entry of state.entries) {
      index.push(`- [${plain(entry.name)}](entries/${entry.id}.md)`);
      files.set(`entries/${entry.id}.md`, `${entry.body.replace(/#passage\/([a-f0-9]{24})/g, '../passages/$1.md')}\n`);
    }
  }
  index.push('', '## 原始资料');
  for (const source of state.sources) {
    const original = source.original ? source.example ? `${originalDir}/${source.original.split('/').pop()}` : `attachments/${source.id}` : '';
    const additional = (source.additionalOriginals || []).map(file =>
      ` · [${plain(file.filename)}](attachments/other/${file.url.split('/').pop()})`).join('');
    const form = source.excerpt ? '原文摘录' : '中文编译笔记';
    index.push(`- [${plain(source.title)}](raw/${source.id}.md)${source.example ? ` · ${form}` : ''}${original ? ` · [归档原件](${original})` : ''}${additional}${source.url ? ` · <${source.url}>` : ''}`);
    const notes = source.example ? `# ${plain(source.title)}\n\n${form}${original ? ` · [归档原件](../${original})` : ''} · [原始出处](${source.url})\n\n${source.content}` : source.content;
    files.set(`raw/${source.id}.md`, notes);
  }
  for (const part of state.citedPassages || []) {
    const region = { table: '表格', column: '正文栏', body: '正文区域', figure: '图形', formula: '公式' }[part.region?.type];
    const location = region ? ` · ${region} · PDF 坐标 ${part.region.bounds.join(', ')}` : '';
    const position = part.page ? `PDF 第 ${part.page} 页${location}` : `字符 ${part.start + 1}–${part.end}`;
    files.set(`passages/${part.id}.md`, `# 引用段落\n\n[来源](../raw/${part.sourceId}.md) · ${position}\n\n${part.text}\n`);
  }
  index.push('', '[活动记录](log.md)', '');
  if (state.graph) {
    index.push('[图谱数据](graphs.json)', '');
    files.set('graphs.json', JSON.stringify(state.graph, null, 2) + '\n');
  }
  files.set('index.md', index.join('\n'));
  files.set('log.md', ['# 活动记录', '', ...state.activity.map(item => `- ${item.created} · ${actions[item.action]} · ${plain(item.title)}`), ''].join('\n'));
  return files;
}

export function exportArchive(state, originals = new Map()) {
  const blocks = [];
  for (const [path, text] of [...markdown(state), ...originals]) {
    const body = Buffer.from(text);
    const header = Buffer.alloc(512);
    header.write(path, 0, 100);
    header.write('0000644\0', 100);
    header.write('0000000\0', 108);
    header.write('0000000\0', 116);
    header.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124);
    header.write('00000000000\0', 136);
    header.fill(32, 148, 156);
    header.write('0', 156);
    header.write('ustar\0', 257);
    header.write('00', 263);
    const checksum = header.reduce((sum, byte) => sum + byte, 0);
    header.write(`${checksum.toString(8).padStart(6, '0')}\0 `, 148);
    blocks.push(header, body, Buffer.alloc((512 - body.length % 512) % 512));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

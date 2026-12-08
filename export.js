import { gzipSync } from 'node:zlib';

const labels = { source: '来源页', topic: '主题页', answer: '综合页' };
const actions = { import: '导入', compile: '整理', query: '查询', lint: '检查', save: '保存回答', edit: '编辑笔记' };
const plain = value => value.replace(/\s+/g, ' ').replace(/[\\[\]#<>`*_]/g, '\\$&');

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
  const index = ['# 溯知 Wiki · 从检索到可追溯知识', '', `${state.sources.length} 份资料，${state.pages.length} 个知识页。`, ''];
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
      if (page.kind === 'answer') lines.push('', `- ${item.body} ${source}`);
      else lines.push('', source, '', item.method === 'model' ? links(item.body) : item.body);
    }
    if (page.notes) lines.push('', '## 我的笔记', '', links(page.notes));
    files.set(`wiki/${page.id}.md`, `${lines.join('\n').trimEnd()}\n`);
  }
  index.push('', '## 原始资料');
  for (const source of state.sources) {
    const original = source.original ? `${originalDir}/${source.original.split('/').pop()}` : '';
    const form = source.excerpt ? '原文摘录' : '中文编译笔记';
    index.push(`- [${plain(source.title)}](raw/${source.id}.md)${source.example ? ` · ${form}` : ''}${original ? ` · [归档原件](${original})` : ''}${source.url ? ` · <${source.url}>` : ''}`);
    const notes = source.example ? `# ${plain(source.title)}\n\n${form}${original ? ` · [归档原件](../${original})` : ''} · [原始出处](${source.url})\n\n${source.content}` : source.content;
    files.set(`raw/${source.id}.md`, notes);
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

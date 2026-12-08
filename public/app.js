import { mountGraph } from './graph.js';

const paths = {
  layers: '<path d="m12 2 10 5-10 5L2 7l10-5Z M2 12l10 5 10-5 M2 17l10 5 10-5"/>',
  home: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  file: '<path d="M6 2h8l4 4v16H6z M14 2v5h5 M9 12h6 M9 16h6"/>',
  book: '<path d="M12 5C8 2 5 3 3 4v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-2-1-5-2-9 1v15"/>',
  spark: '<path d="m12 2 2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6L12 2Z"/>',
  check: '<path d="m12 2 8 3v7c0 5-4 8-8 10-4-2-8-5-8-10V5l8-3Z M8 12l3 3 5-6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H5m6-6-6 6 6 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  link: '<path d="M9 15l6-6m-8 4-2 2a3 3 0 0 0 4 4l3-3m0-8 3-3a3 3 0 0 1 4 4l-2 2"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  folder: '<path d="M3 6h7l2 2h9v11H3V6Z"/>',
  graph: '<path d="M6 6 18 12 6 18M6 6v12"/><circle cx="6" cy="6" r="3" fill="var(--icon-fill, white)"/><circle cx="18" cy="12" r="3" fill="var(--icon-fill, white)"/><circle cx="6" cy="18" r="3" fill="var(--icon-fill, white)"/>'
};
const icon = key => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[key]}</svg>`;
const views = {
  home: ['工作台', 'home'], ask: ['知识问答', 'spark'], graph: ['知识图谱', 'graph'],
  sources: ['资料库', 'file'], pages: ['知识页', 'book'], models: ['模型接入', 'spark'], lint: ['库内检查', 'check'], activity: ['活动记录', 'clock']
};
const kinds = { source: '来源页', topic: '主题页', answer: '综合页' };
const readOrder = { answer: 0, topic: 1, source: 2 };
const labels = { import: '归档资料', compile: '整理资料', query: '查询知识', lint: '检查知识库', save: '保存回答', edit: '编辑笔记' };
const main = document.querySelector('#main');
const dialog = document.querySelector('#dialog');
let state = { sources: [], pages: [], activity: [], model: false };
let route = '';
let result = null;
let queryJob = null;
let modelCheck = null;
let issues = null;
let kindFilter = 'all';
let toastTimer;
let openDialog = '';
let currentCollection = '';
const listState = { sources: { query: '', page: 0 }, pages: { query: '', page: 0 } };
const listLimit = 24;
const questions = ['GraphRAG 的全局搜索用什么证据？', '如何评估模型生成的引用？', 'Ollama 如何生成结构化输出？'];
const escape = (value = '') => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const date = (value, long = false) => new Intl.DateTimeFormat('zh-CN', long ? { dateStyle: 'medium', timeStyle: 'short' } : { month: 'short', day: 'numeric' }).format(new Date(value));
const normal = value => value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const navigate = value => { location.hash = value; };

async function api(path, input, method = input === undefined ? 'GET' : 'POST') {
  const response = await fetch(`/api/${path}`, {
    method,
    ...(input === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(input) })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error);
  return data;
}

async function streamAnswer(input, onProgress) {
  const response = await fetch('/api/query/stream', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input)
  });
  if (!response.ok) throw new Error((await response.json()).error || '查询请求失败。');
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw new Error('查询连接提前结束，请重试。');
      const lines = (buffer + value).split('\n');
      buffer = lines.pop();
      for (const line of lines) {
        if (!line) continue;
        const event = JSON.parse(line);
        if (event.type === 'progress') onProgress(event);
        if (event.type === 'result') return event.result;
        if (event.type === 'error') throw new Error(event.message);
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function toast(message) {
  const output = document.querySelector('#toast');
  clearTimeout(toastTimer);
  output.textContent = message;
  output.hidden = false;
  toastTimer = setTimeout(() => { output.hidden = true; }, 4300);
}

function button(label, action, glyph, style = 'secondary') {
  return `<button type="button" class="button ${style}" data-action="${action}">${glyph ? icon(glyph) : ''}${label}</button>`;
}

function badge(label, color = '') {
  return `<span class="badge ${color}">${escape(label)}</span>`;
}

function cardIcon(glyph, color = '') {
  return `<span class="card-icon ${color}">${icon(glyph)}</span>`;
}

function nav(active) {
  const links = Object.entries(views).map(([key, [title, glyph]]) => `<a class="nav-link ${active === key ? 'selected' : ''}" ${active === key ? 'aria-current="page"' : ''} href="#${key}">${icon(glyph)}<span>${title}</span>${key === 'sources' && state.sources.length ? `<small>${state.sources.length}</small>` : ''}</a>`);
  document.querySelector('#sidebar').innerHTML = `<a class="brand" href="#home"><span class="brand-icon">${icon('layers')}</span><span>溯知 Wiki<small>知识工作台</small></span></a>
    <div class="nav-group"><div class="nav-label">知识库</div>${links.slice(0, 5).join('')}</div>
    <div class="nav-group"><div class="nav-label">维护</div>${links.slice(5).join('')}<a class="nav-link" href="/api/export" download>${icon('download')}<span>导出 Markdown</span></a></div>
    <a class="sidebar-bottom" href="#models"><span class="status-dot ${state.model ? '' : 'idle'}"></span><span><strong>LLM 模型</strong><small>${state.model ? escape(state.modelName || '接口已配置') : '待接入 · 本地检索可用'}</small></span></a>`;
  document.querySelector('#topbar').innerHTML = `<div class="breadcrumb"><button class="icon-button mobile-menu" type="button" data-action="menu" aria-label="打开导航" aria-controls="sidebar" aria-expanded="false">${icon('menu')}</button><span class="crumb-root">工作区</span><span class="crumb-divider">/</span><strong>${views[active]?.[0] || '工作台'}</strong></div><div class="top-actions">
    <button type="button" class="search-button" data-action="search" aria-label="搜索工作区">${icon('search')}<span>搜索工作区</span><kbd>Ctrl K</kbd></button>${button('导入资料', 'import', 'plus', 'primary')}</div>`;
}

function heading(title, caption, action = '') {
  return `<div class="page-head"><div><h1>${title}</h1><p>${caption}</p></div>${action}</div>`;
}

function empty(glyph, title, text, action = '') {
  return `<div class="empty">${cardIcon(glyph, 'lavender')}<h3>${title}</h3><p>${text}</p>${action}</div>`;
}

function sourceRow(item) {
  return `<a class="list-row source-row" href="#source/${item.id}">
    ${cardIcon('file', 'mint')}<span class="row-text"><strong>${escape(item.title)}</strong><small>${escape(item.collection)}${item.tags.length ? ` · ${item.tags.filter(tag => tag !== item.collection).map(escape).join(' · ')}` : ''}</small></span>
    ${item.pageId ? '' : badge('待整理', 'amber')}<time datetime="${item.created}">${date(item.created)}</time>${icon('arrow')}</a>`;
}

function askForm(question = '', prior = result?.method) {
  return `<form id="ask-form" class="ask-form composer"><label for="question" class="sr-only">输入问题</label><textarea id="question" name="question" rows="2" maxlength="500" placeholder="向知识库提问…" required>${escape(question)}</textarea>
    <div class="form-footer"><div class="mode-choices"><label class="mode-label"><span class="sr-only">问答模式</span>${modeSelect('query', prior)}</label>${state.model ? '' : '<a class="text-link" href="#models">接入 LLM</a>'}</div><button class="button primary" type="submit" ${queryJob && !queryJob.error ? 'disabled' : ''}>开始查询 ${icon('arrow')}</button></div></form>`;
}

function modeSelect(context, prior) {
  const query = context === 'query';
  const enabled = state.model && prior !== 'local';
  return `<select name="mode"><option value="local" ${enabled ? '' : 'selected'}>${query ? '本地证据检索' : '本地摘录与主题'}</option><option value="model" ${enabled ? 'selected' : ''} ${state.model ? '' : 'disabled'}>${query ? 'LLM 综合问答' : 'LLM 整理资料'}${state.model ? '' : '（待接入）'}</option></select>`;
}

function collections() {
  const counts = new Map();
  for (const item of state.sources) counts.set(item.collection, (counts.get(item.collection) || 0) + 1);
  return [...counts].sort((a, b) => a[0].localeCompare(b[0], 'zh-CN'));
}

function home() {
  const topics = state.pages.filter(item => item.kind === 'topic');
  const reading = state.pages.filter(item => item.kind === 'answer' && item.method === 'curated').reverse();
  return `<div class="home-content"><section class="home-intro"><h1>今天想查什么？</h1>
    <p><a href="#sources">${state.sources.length.toLocaleString()} 份资料</a><span>·</span><a href="#pages">${state.pages.length.toLocaleString()} 个知识页</a><span>·</span><a href="#graph/topics">${topics.length} 个主题</a></p>
    ${askForm()}${state.sources.length ? `<div class="suggestions" aria-label="试一个问题">${questions.map(question => `<button type="button" data-question="${escape(question)}">${escape(question)}</button>`).join('')}</div>` : ''}</section>
    <section class="home-maps" aria-label="知识图谱"><div class="home-section-head"><h2>探索知识图谱</h2><a href="#graph/entities" class="text-link">打开图谱 ${icon('arrow')}</a></div><div class="map-cards">
    ${[['entities', '实体关系', '追踪实体、方法与产物', 'graph'], ['topics', '主题共现', '发现共同出现的知识主题', 'layers'], ['projects', '项目与主题', '比较不同项目覆盖的内容', 'folder']].map(([id, label, description, glyph]) => `<a href="#graph/${id}">${cardIcon(glyph, 'mint')}<strong>${label}</strong><small>${description}</small>${icon('arrow')}</a>`).join('')}</div></section>
    ${state.sources.length ? `<div class="home-directory"><section><div class="home-section-head"><h2>专题导读</h2><a href="#pages" class="text-link">浏览知识页 ${icon('arrow')}</a></div><div class="list">${reading.map(page => `<a class="list-row" href="#page/${page.id}"><span class="row-text"><strong>${escape(page.title)}</strong><small>${page.sources} 份来源</small></span>${icon('arrow')}</a>`).join('') || '<p class="muted">保存问答后，可在知识页中阅读。</p>'}</div></section>
    <section><div class="home-section-head"><h2>资料集合</h2><a href="#sources" class="text-link">全部资料 ${icon('arrow')}</a></div><div class="list">${collections().map(([name, count]) => `<a class="list-row" href="#sources/${encodeURIComponent(name)}"><span class="row-text"><strong>${escape(name)}</strong></span><small>${count} 份</small>${icon('arrow')}</a>`).join('')}</div></section></div>` : `<section class="panel">${empty('folder', '资料库还是空的', '导入笔记，或载入已归档的真实公开资料。', button('载入公开资料', 'demo', 'download'))}</section>`}</div>`;
}

function filterField(placeholder, value) {
  return `<label class="filter-field">${icon('search')}<input type="search" id="list-filter" placeholder="${placeholder}" value="${escape(value)}" aria-label="${placeholder}"></label>`;
}

function sources() {
  return `${heading('资料库', `${state.sources.length} 份资料，可按项目或主题查找。`)}<section class="panel collection">${state.sources.length ? `<div class="collection-tools">${filterField('筛选标题或主题', listState.sources.query)}<label class="collection-select"><span class="sr-only">资料集合</span><select id="collection-filter" aria-label="资料集合"><option value="">全部集合</option>${collections().map(([name, count]) => `<option value="${escape(name)}" ${name === currentCollection ? 'selected' : ''}>${escape(name)}（${count}）</option>`).join('')}</select></label></div><div id="collection-results"></div>` : empty('folder', '还没有资料', '可以导入 Markdown、TXT 或粘贴文本。', button('载入公开资料', 'demo', 'download'))}</section>`;
}

function pages() {
  return `${heading('知识页', '浏览专题、来源摘录和综合导读。')}<section class="panel collection"><div class="filters" aria-label="知识页类型">${Object.entries({ all: '全部', ...kinds }).map(([key, title]) => `<button type="button" class="filter ${key === kindFilter ? 'active' : ''}" aria-pressed="${key === kindFilter}" data-filter="${key}">${title} <span>${state.pages.filter(page => key === 'all' || page.kind === key).length}</span></button>`).join('')}</div>
    <div class="collection-tools">${filterField('筛选知识页标题', listState.pages.query)}</div><div id="collection-results"></div></section>`;
}

function updateList(kind) {
  const output = main.querySelector('#collection-results');
  if (!output) return;
  const list = listState[kind];
  const query = normal(list.query);
  const matches = kind === 'sources' ? state.sources.filter(item => (!currentCollection || item.collection === currentCollection) && normal(`${item.title} ${item.tags.join(' ')} ${item.collection}`).includes(query)) :
    state.pages.filter(page => (kindFilter === 'all' || page.kind === kindFilter) && normal(page.title).includes(query))
      .sort((a, b) => readOrder[a.kind] - readOrder[b.kind]);
  const windowCount = Math.max(1, Math.ceil(matches.length / listLimit));
  list.page = Math.min(list.page, windowCount - 1);
  const start = list.page * listLimit;
  const entries = matches.slice(start, start + listLimit);
  const row = kind === 'sources' ? sourceRow : page => `<a class="list-row" href="#page/${page.id}">${cardIcon(page.kind === 'topic' ? 'layers' : 'book', 'mint')}<span class="row-text"><strong>${escape(page.title)}</strong><small>${page.sources} 份来源</small></span>${badge(kinds[page.kind])}${icon('arrow')}</a>`;
  output.innerHTML = `<div class="result-total" aria-live="polite">${matches.length ? `第 ${start + 1}–${start + entries.length} 条，共 ${matches.length} 条` : '没有匹配的结果。'}</div><div class="list">${entries.map(row).join('')}</div>${windowCount > 1 ? `<div class="pagination"><button type="button" data-page-step="-1" ${list.page === 0 ? 'disabled' : ''}>上一页</button><span>第 ${list.page + 1} / ${windowCount} 页</span><button type="button" data-page-step="1" ${list.page === windowCount - 1 ? 'disabled' : ''}>下一页</button></div>` : ''}`;
}

function markdown(value, linked = true) {
  if (!value) return '';
  const inline = text => text.split(/(\[\[[^\]\n]+\]\]|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|`[^`\n]+`|\*\*[^*\n]+\*\*)/g).map(part => {
    if (linked && part.startsWith('[[')) {
      const title = part.slice(2, -2);
      const matches = state.pages.filter(page => normal(page.title) === normal(title));
      if (matches.length === 1) return `<a href="#page/${matches[0].id}">${escape(title)}</a>`;
    }
    const external = part.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/);
    if (external) return `<a href="${escape(external[2])}" target="_blank" rel="noreferrer">${escape(external[1])}</a>`;
    if (/^`[^`]+`$/.test(part)) return `<code>${escape(part.slice(1, -1))}</code>`;
    if (/^\*\*[^*]+\*\*$/.test(part)) return `<strong>${escape(part.slice(2, -2))}</strong>`;
    return escape(part);
  }).join('');
  return value.trim().split(/\r?\n\s*\r?\n/).map(block => {
    const lines = block.split(/\r?\n/);
    if (lines.every(line => /^[-*] /.test(line))) return `<ul>${lines.map(line => `<li>${inline(line.slice(2))}</li>`).join('')}</ul>`;
    if (lines.every(line => /^\d+\. /.test(line))) return `<ol>${lines.map(line => `<li>${inline(line.replace(/^\d+\. /, ''))}</li>`).join('')}</ol>`;
    const rendered = lines.map(line => {
      const heading = line.match(/^#{1,6} (.+)$/);
      return heading ? `<h3>${inline(heading[1])}</h3>` : `<p>${inline(line)}</p>`;
    });
    return rendered.join('');
  }).join('');
}

function sourceDetail(item) {
  const original = item.original;
  return `<a class="text-link back" href="#sources/${encodeURIComponent(item.collection)}">${icon('back')} 资料库</a>${heading(escape(item.title), `${escape(item.collection)} · 归档于 ${date(item.created, true)}`)}
    <div class="detail-grid"><article class="panel article"><div class="panel-head"><h2>${item.excerpt ? '原文摘录' : item.example ? '中文编译笔记' : '归档原文'}</h2></div><div class="prose">${markdown(item.content, false)}</div></article><aside class="panel details"><h2>资料信息</h2><div class="tags">${item.tags.map(tag => badge(tag, 'mint')).join('')}${item.example ? badge('公开资料', 'mint') : ''}</div>
    ${item.url ? `<a class="text-link" target="_blank" rel="noreferrer" href="${escape(item.url)}">${icon('link')} 查阅原始出处</a>` : ''}${original ? `<a class="text-link" href="${escape(original)}" download>${icon('download')} 下载归档原件</a>` : ''}${item.pageId ? `<a class="text-link" href="#page/${item.pageId}">${icon('book')} 阅读来源页</a><a class="text-link" href="#graph/projects/${encodeURIComponent(item.collection)}">${icon('graph')} 打开项目图谱</a>` : ''}
    ${item.provenance ? `<dl class="provenance">${item.provenance.repository ? `<dt>项目</dt><dd>${escape(item.provenance.repository)}</dd><dt>提交版本</dt><dd title="${escape(item.provenance.commit)}"><code>${escape(item.provenance.commit.slice(0, 12))}</code></dd>` : ''}${item.provenance.license ? `<dt>仓库许可证</dt><dd>${escape(item.provenance.license)}</dd>` : ''}<dt>原件 SHA-256</dt><dd><code>${escape(item.provenance.sha256)}</code></dd></dl>` : ''}
    <form id="compile-form" data-id="${item.id}"><label>整理方式 ${modeSelect('compile')}</label><button class="button primary" type="submit">${icon('layers')}${item.pageId ? '重新整理' : '整理资料'}</button>${state.model ? '' : '<a class="text-link" href="#models">接入 LLM</a>'}</form></aside></div>`;
}

function pageDetail(item) {
  return `<a class="text-link back" href="#pages">${icon('back')} 知识页</a>${heading(escape(item.title), `${kinds[item.kind]}${item.method === 'curated' ? ' · 导读资料' : ''} · 更新于 ${date(item.updated, true)}`)}<div class="detail-grid"><article class="panel article"><div class="panel-head"><h2>${item.kind === 'source' ? (item.method === 'local' ? '资料摘录' : '来源摘要') : item.kind === 'topic' ? '主题证据' : '综合回答'}</h2>${item.kind === 'topic' ? `<a class="text-link" href="#graph/topics/${encodeURIComponent(item.title)}">${icon('graph')} 在图谱中查看</a>` : ''}</div><div class="prose">${markdown(item.body, item.method === 'model')}
    ${item.kind === 'topic' ? visibleEvidence(item.evidence, entry => `<section class="evidence"><a class="text-link" href="#source/${entry.id}">${icon('file')} ${escape(entry.title)}</a>${markdown(entry.body, entry.method === 'model')}</section>`) : ''}
    ${!item.evidence.length ? '<p class="muted">此页暂无可追溯资料。</p>' : ''}</div><form class="notes" id="notes-form" data-id="${item.id}"><label for="notes">我的笔记</label>${item.notes ? `<div class="prose note-preview">${markdown(item.notes)}</div>` : ''}<textarea id="notes" name="notes" maxlength="16000" rows="4" placeholder="写下自己的观察，可以用 [[知识页标题]] 添加链接。">${escape(item.notes)}</textarea><button type="submit" class="button secondary">保存笔记</button></form></article>
    <aside class="panel details"><h2>引用资料 · ${item.evidence.length}</h2>${visibleEvidence(item.evidence, entry => `<a class="text-link" href="#source/${entry.id}">${icon('file')} ${item.kind === 'answer' ? escape(entry.body) + ' ' : ''}${escape(entry.title)}</a>`)}</aside></div>`;
}

function visibleEvidence(items, renderItem) {
  const limit = 12;
  return items.slice(0, limit).map(renderItem).join('') + (items.length > limit ? `<details class="extra-evidence"><summary>展开其余 ${items.length - limit} 份资料</summary>${items.slice(limit).map(renderItem).join('')}</details>` : '');
}

const stageLabels = {
  submitting: ['正在提交问题', '把问题发送到知识库。'],
  retrieving: ['正在检索知识库', '查找与问题相关的知识页和原文。'],
  generating: ['正在等待模型回答', '模型正在根据找到的资料组织回答。'],
  validating: ['正在核对引用', '检查回答中的引用编号是否对应到资料。'],
  preparing: ['正在准备查询结果', '整理匹配资料和可追溯的出处。']
};

function updateQueryProgress() {
  const panel = main.querySelector('#query-progress');
  if (!panel || !queryJob) return;
  const { stage, count, error } = queryJob;
  const [title, description] = stageLabels[stage];
  panel.classList.toggle('failed', Boolean(error));
  panel.querySelector('h2').textContent = error ? '这次查询未完成' : title;
  panel.querySelector('.query-progress-detail').textContent = error ? `中断步骤 · ${title.replace(/^正在/, '')}。${error}` :
    `${description}${Number.isInteger(count) ? `已找到 ${count} 份相关资料。` : ''}`;
  panel.querySelector('[data-action="retry-query"]').hidden = !error;
  updateQueryClock();
}

function updateQueryClock() {
  const clock = main.querySelector('#query-elapsed');
  if (clock && queryJob) clock.textContent = `已用 ${Math.floor(((queryJob.ended || performance.now()) - queryJob.started) / 1000)} 秒`;
}

async function runQuery(data) {
  if (queryJob && !queryJob.error) return;
  queryJob = { data, stage: 'submitting', started: performance.now() };
  result = null;
  if (route === 'ask') void render();
  else navigate('ask');
  const timer = setInterval(updateQueryClock, 500);
  try {
    result = await streamAnswer(data, ({ stage, count }) => {
      if (!Object.hasOwn(stageLabels, stage)) return;
      Object.assign(queryJob, { stage, count });
      updateQueryProgress();
    });
    queryJob = null;
    if (route === 'ask') void render();
    void refresh().catch(() => {});
  } catch (error) {
    queryJob.error = error instanceof TypeError ? '连接中断，请重试。' : error.message;
    queryJob.ended = performance.now();
    if (route === 'ask') void render();
  } finally {
    clearInterval(timer);
  }
}

function ask() {
  if (queryJob) {
    return `<div class="chat-content chat-thread"><h1 class="sr-only">知识问答</h1><p class="chat-question">${escape(queryJob.data.question)}</p>
      <section id="query-progress" class="query-progress panel"><span class="query-spinner" aria-hidden="true"></span><div role="status"><h2></h2><p class="query-progress-detail"></p></div><span id="query-elapsed" aria-hidden="true"></span>${button('重新查询', 'retry-query', 'arrow')}</section>
      ${queryJob.error ? askForm(queryJob.data.question, queryJob.data.mode) : ''}</div>`;
  }
  if (!result) return `<div class="chat-content">${heading('知识问答', '在 Wiki 中查找相关知识页和可追溯的证据。')}${askForm()}</div>`;
  const method = result.modelCalled ? `LLM · ${escape(result.modelName || '模型')}` : '本地证据检索';
  return `<div class="chat-content chat-thread"><h1 class="sr-only">知识问答</h1><p class="chat-question">${escape(result.question)}</p><section class="answer-panel"><div class="panel-head"><div><h2>${result.modelCalled ? '模型回答' : '检索到的证据'}</h2><p>${method} · ${result.citations.length} 份匹配资料</p></div>${result.answer ? button('保存为综合页', 'save-answer', 'book') : ''}</div><div class="prose">${markdown(result.answer)}${result.related.length ? `<div class="related"><h3>相关综合页</h3>${result.related.map(page => `<a class="text-link" href="#page/${page.id}">${icon('book')} ${escape(page.title)}</a>`).join('')}</div>` : ''}${result.citations.length ? result.citations.map(item => `<section class="evidence"><a class="text-link" href="#source/${item.id}">${icon('file')} [${item.number}] ${escape(item.title)}</a> ${item.fromArchive ? badge('原文摘录') : ''}${markdown(item.excerpt, false)}<a class="text-link" href="#page/${item.pageId}">查看知识页 ${icon('arrow')}</a></section>`).join('') : '<p>当前资料不足以给出来源证据。可以试试具体术语，或先导入相关资料。</p>'}</div></section>${askForm()}</div>`;
}

function models() {
  const status = modelCheck ? '模型已通过连接测试' : state.model ? '接口已配置，待测试' : '等待接入模型';
  return `<div class="model-content">${heading('模型接入', '选择大语言模型，用于整理资料和综合回答。')}
    <section class="panel model-panel"><div class="panel-head"><div><h2>${status}</h2><p>${state.model ? escape(state.modelName) : '本地证据检索继续可用'}</p></div>${state.model ? button('测试模型连接', 'model-check', 'check', 'primary') : ''}</div>
    <div class="prose">${state.model ? '<p>测试会向配置的模型发送一条固定消息。</p>' : '<p>用项目根目录的 <code>.env</code> 配置 OpenAI 兼容接口，然后重启工作台。</p><dl class="model-fields"><dt><code>WIKI_LLM_BASE_URL</code></dt><dd>服务商的 API 基础地址，应用会追加 <code>/chat/completions</code></dd><dt><code>WIKI_LLM_MODEL</code></dt><dd>服务商提供的模型 ID</dd><dt><code>WIKI_LLM_API_KEY</code></dt><dd>使用该接口所需的密钥，保存在服务端</dd></dl>'}${modelCheck ? `<p class="model-success" role="status">连接测试通过 · ${(modelCheck.elapsedMs / 1000).toFixed(1)} 秒</p>` : ''}<p id="model-error" class="form-error" role="alert" hidden></p></div></section>
    <section class="panel model-panel"><div class="panel-head"><h2>LLM 在 Wiki 里做什么</h2></div><div class="prose"><p><a href="#sources">整理资料</a>时，模型根据原文生成来源摘要，提取并更新主题页。每段主题证据链接到对应资料。</p><p><a href="#ask">知识问答</a>先检索证据，再由模型给出带引用的综合回答。可以把有价值的回答保存为综合页。</p></div></section></div>`;
}

function lint() {
  const categories = { pending: '待整理', unreferenced: '缺少来源', broken: '断链', ambiguous: '链接不唯一' };
  return `${heading('库内检查', '检查未整理资料、缺少来源的知识页和失效的内部链接。', button('运行检查', 'lint', 'check', 'primary'))}<section class="panel collection">${issues === null ? empty('check', '检查当前知识库', '结果会列出可直接打开的资料或知识页。') : issues.length ? `<div class="list">${issues.map(item => `<a class="list-row" href="#${item.sourceId ? `source/${item.sourceId}` : `page/${item.pageId}`}">${cardIcon('check', 'blue')}<span class="row-text"><strong>${escape(item.title)}</strong></span>${badge(categories[item.type], 'amber')}${icon('arrow')}</a>`).join('')}</div>` : empty('check', '结构检查通过', '所有资料都已整理，知识页引用和内部链接通过检查。')}</section>`;
}

function activity() {
  return `${heading('活动记录', '查看最近 100 次归档、整理、查询和维护操作。')}<section class="panel collection">${state.activity.length ? `<div class="list">${state.activity.map(item => `<div class="list-row">${cardIcon('clock', 'lavender')}<span class="row-text"><strong>${escape(item.title)}</strong><small>${labels[item.action]}</small></span><time datetime="${item.created}">${date(item.created, true)}</time></div>`).join('')}</div>` : empty('clock', '暂无活动', '第一次导入资料后，操作记录会出现在这里。')}</section>`;
}

async function render(focus = false) {
  const current = location.hash.slice(1) || 'home';
  route = current;
  const [kind, id, focusTarget] = current.split('/');
  const active = { source: 'sources', page: 'pages' }[kind] || kind;
  nav(active);
  document.querySelector('#sidebar').classList.remove('open');
  const renderers = { home, sources, pages, ask, models, lint, activity };
  const renderView = Object.hasOwn(renderers, kind) ? renderers[kind] : null;
  main.dataset.route = kind;
  if (renderView) {
    if (kind === 'sources') {
      const selection = collections().find(([name]) => encodeURIComponent(name) === id)?.[0] || '';
      if (currentCollection !== selection) listState.sources.page = 0;
      currentCollection = selection;
    }
    main.innerHTML = renderView();
    if (kind === 'ask' && queryJob) updateQueryProgress();
    if (Object.hasOwn(listState, kind)) updateList(kind);
  } else if (kind === 'graph') {
    main.innerHTML = '<p class="loading">正在加载图谱…</p>';
    try {
      const data = await api('graph');
      if (route !== current) return;
      main.innerHTML = '<div id="graph-root"></div>';
      mountGraph(main.querySelector('#graph-root'), data, id, focusTarget);
    } catch (error) {
      if (route === current) main.innerHTML = `<p class="error-box">${escape(error.message)}</p>`;
    }
  }
  else if (['source', 'page'].includes(kind)) {
    main.innerHTML = '<p class="loading">正在读取…</p>';
    try {
      const item = await api(`${active}/${encodeURIComponent(id || '')}`);
      if (route !== current) return;
      main.innerHTML = kind === 'source' ? sourceDetail(item) : pageDetail(item);
    } catch (error) {
      if (route === current) main.innerHTML = `<p class="error-box">${escape(error.message)}</p>`;
    }
  } else main.innerHTML = '<p class="error-box">页面不存在。 <a href="#home">返回总览</a></p>';
  if (focus) main.focus();
}

function showDialog(type) {
  if (dialog.open) dialog.close();
  openDialog = type;
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${type === 'import' ? '导入资料' : '搜索工作区'}</h2><button class="icon-button" type="button" data-action="close" aria-label="关闭">${icon('close')}</button></div>` + (type === 'import' ?
    `<form id="import-form" class="dialog-body"><label>从文件读取<input type="file" id="source-file" accept=".md,.markdown,.txt,text/plain,text/markdown"></label><label>资料标题<input name="title" maxlength="120" required></label><label>来源链接（选填）<input name="url" type="url" maxlength="2000" placeholder="https://"></label><label>主题（选填，逗号分隔）<input name="tags" maxlength="480" placeholder="例如 RAG，引用评估"></label><label>资料正文<textarea name="content" rows="7" maxlength="60000" required></textarea></label><p class="form-error" role="alert" hidden></p><div class="form-footer"><button type="button" class="button secondary" data-action="close">取消</button><button type="submit" class="button primary">${icon('plus')}归档资料</button></div></form>` :
    `<div class="dialog-body"><label class="filter-field">${icon('search')}<input type="search" id="global-filter" placeholder="搜索资料或知识页标题" aria-label="搜索资料或知识页标题" autofocus></label><div class="search-results" id="search-results"></div></div>`);
  dialog.showModal();
  if (type === 'search') globalSearch('');
}

function globalSearch(value) {
  const query = normal(value);
  const matches = [...state.pages.map(item => ({ ...item, href: `page/${item.id}`, label: kinds[item.kind] })),
    ...state.sources.map(item => ({ ...item, href: `source/${item.id}`, label: '原始资料' }))].filter(item => normal(item.title).includes(query)).slice(0, 12);
  document.querySelector('#search-results').innerHTML = matches.length ? matches.map(item => `<a class="list-row" href="#${item.href}">${icon('file')}<span class="row-text"><strong>${escape(item.title)}</strong></span>${badge(item.label)}</a>`).join('') : '<p class="muted">没有匹配的资料或知识页。</p>';
}

async function refresh() { state = await api('state'); }

async function busy(control, operation, errorTarget) {
  if (control.disabled) return;
  control.disabled = true;
  control.setAttribute('aria-busy', 'true');
  try { await operation(); }
  catch (error) {
    if (errorTarget) { errorTarget.textContent = error.message; errorTarget.hidden = false; }
    else toast(error.message);
  } finally {
    control.disabled = false;
    control.removeAttribute('aria-busy');
  }
}

document.addEventListener('click', event => {
  if (event.target.closest('.skip')) {
    event.preventDefault();
    main.focus();
    return;
  }
  const question = event.target.closest('[data-question]');
  if (question) {
    const field = document.querySelector('#question');
    field.value = question.dataset.question;
    field.focus();
    return;
  }
  const filter = event.target.closest('[data-filter]');
  if (filter) {
    kindFilter = filter.dataset.filter;
    listState.pages.page = 0;
    void render();
    main.querySelector(`[data-filter="${kindFilter}"]`)?.focus();
    return;
  }
  const step = event.target.closest('[data-page-step]');
  if (step) {
    const kind = main.dataset.route;
    listState[kind].page += Number(step.dataset.pageStep);
    updateList(kind);
    main.querySelector('#list-filter')?.focus();
    return;
  }
  const control = event.target.closest('[data-action]');
  const sidebar = document.querySelector('#sidebar');
  if (!event.target.closest('#sidebar, [data-action="menu"]') && sidebar.classList.contains('open')) {
    sidebar.classList.remove('open');
    document.querySelector('[data-action="menu"]')?.setAttribute('aria-expanded', 'false');
  }
  if (openDialog === 'search' && event.target.closest('.search-results a')) dialog.close();
  if (!control) return;
  const action = control.dataset.action;
  if (['import', 'search'].includes(action)) showDialog(action);
  if (action === 'close') dialog.close();
  if (action === 'retry-query' && queryJob?.error) void runQuery(queryJob.data);
  if (action === 'menu') control.setAttribute('aria-expanded', String(sidebar.classList.toggle('open')));
  if (action === 'demo') void busy(control, async () => {
    await api('demo', {});
    await refresh();
    if (route === 'sources') await render(); else navigate('sources');
    toast('起步资料已归档并整理。');
  });
  if (action === 'lint') void busy(control, async () => {
    issues = (await api('lint', {})).issues;
    await refresh();
    await render();
  });
  if (action === 'model-check') {
    const error = main.querySelector('#model-error');
    error.hidden = true;
    void busy(control, async () => {
      modelCheck = await api('model/check', {});
      if (route === 'models') await render();
    }, error);
  }
  if (action === 'save-answer') void busy(control, async () => {
    const page = await api('answers', { ...result, citations: result.citations.map(({ id, number }) => ({ id, number })) });
    await refresh();
    navigate(`page/${page.id}`);
    toast('已保存为综合页。');
  });
});

document.addEventListener('submit', event => {
  const form = event.target;
  const control = event.submitter || form.querySelector('[type=submit]');
  if (!control) return;
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  if (form.id === 'ask-form') {
    void runQuery(data);
    return;
  }
  const error = form.querySelector('.form-error');
  if (error) error.hidden = true;
  void busy(control, async () => {
    if (form.id === 'import-form') {
      const item = await api('sources', { ...data, tags: data.tags.split(/[,，、]/).map(tag => tag.trim()).filter(Boolean) });
      await refresh();
      dialog.close();
      if (route === `source/${item.id}`) await render(); else navigate(`source/${item.id}`);
      toast(item.duplicate ? '正文已归档，已打开现有资料。' : '原文已归档，可以开始整理。');
    } else if (form.id === 'compile-form') {
      const page = await api(`sources/${form.dataset.id}/compile`, data);
      await refresh();
      navigate(`page/${page.id}`);
      toast('资料整理完成。');
    } else if (form.id === 'notes-form') {
      await api(`pages/${form.dataset.id}/notes`, data, 'PATCH');
      await refresh();
      await render();
      toast('笔记已保存。');
    }
  }, error);
});

document.addEventListener('input', event => {
  const target = event.target;
  if (target.id === 'global-filter') globalSearch(target.value);
  if (target.id === 'list-filter') {
    const kind = main.dataset.route;
    listState[kind] = { query: target.value, page: 0 };
    updateList(kind);
  }
});

document.addEventListener('change', async event => {
  if (event.target.id === 'collection-filter') {
    navigate(event.target.value ? `sources/${encodeURIComponent(event.target.value)}` : 'sources');
    return;
  }
  if (event.target.id !== 'source-file') return;
  const file = event.target.files[0];
  if (!file) return;
  const form = event.target.form;
  const error = form.querySelector('.form-error');
  try {
    if (file.size > 240000) throw new Error('请选择不超过 240 KB 的 UTF-8 文本文件。');
    const content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
    if (content.length > 60000) throw new Error('资料正文最多 60,000 个字符。');
    form.elements.content.value = content;
    if (!form.elements.title.value) form.elements.title.value = file.name.replace(/\.[^.]+$/, '').slice(0, 120);
    error.hidden = true;
  } catch (problem) {
    error.textContent = problem instanceof TypeError ? '该文件无法解码为 UTF-8 文本。' : problem.message;
    error.hidden = false;
  }
});

dialog.addEventListener('close', () => { openDialog = ''; });
window.addEventListener('hashchange', () => { void render(true); });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && dialog.open) {
    event.preventDefault();
    dialog.close();
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !dialog.open) {
    event.preventDefault();
    showDialog('search');
  }
  if (event.key === 'Enter' && event.target.id === 'question' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
    event.preventDefault();
    event.target.form.requestSubmit();
  }
});

try { await refresh(); await render(); }
catch (error) { main.innerHTML = `<p class="error-box">${escape(error.message)}</p>`; }

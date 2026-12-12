import { mountGraph } from './graph.js';

let renderer;
let rendererLoading;
const wideHome = matchMedia('(min-width: 901px)');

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
  sidebar: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  dots: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  pin: '<path d="m15 3 6 6-3 1-3 3v4l-2 2-4-4-5 5m4-6-4-4 2-2h4l3-3 2-2Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  moon: '<path d="M21 13a9 9 0 0 1-10-10 9 9 0 1 0 10 10Z"/>',
  folder: '<path d="M3 6h7l2 2h9v11H3V6Z"/>',
  flag: '<path d="M5 22V3m0 1c5-4 9 4 15 0v11c-6 4-10-4-15 0"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  copied: '<path d="m5 12 4 4L19 6"/>',
  regenerate: '<path d="M20 7v5h-5M20 12a8 8 0 1 0-2 5.5"/>',
  edit: '<path d="m15 5 4 4M5 19l4-1L20 7a2.8 2.8 0 0 0-4-4L5 14l-1 5Z"/>',
  speaker: '<path d="M4 9h4l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="1"/>',
  share: '<path d="m14 4 7 7-7 7v-5c-5 0-8 2-10 5v-3c1-5 5-7 10-7z"/>',
  usage: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 4 14 4 14 0V6M5 12v6c0 4 14 4 14 0v-6"/>',
  expand: '<path d="M14 4h6v6M20 4l-6 6M10 20H4v-6m0 6 6-6"/>',
  graph: '<path d="M6 6 18 12 6 18M6 6v12"/><circle cx="6" cy="6" r="3" fill="var(--icon-fill, white)"/><circle cx="18" cy="12" r="3" fill="var(--icon-fill, white)"/><circle cx="6" cy="18" r="3" fill="var(--icon-fill, white)"/>'
};
const icon = key => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[key]}</svg>`;
const views = {
  home: ['工作台', 'home'], ask: ['知识问答', 'spark'], graph: ['知识图谱', 'graph'],
  sources: ['资料库', 'file'], pages: ['知识页', 'book'], models: ['模型接入', 'spark'], imports: ['批量导入', 'folder'],
  entries: ['结构化词条', 'book'], overview: ['知识全览', 'layers'], revisions: ['版本修订', 'check'],
  maintenance: ['审阅与备份', 'check'], lint: ['库内检查', 'check'], activity: ['活动记录', 'clock']
};
const kinds = { source: '来源页', topic: '主题页', answer: '综合页' };
const readOrder = { answer: 0, topic: 1, source: 2 };
const labels = { import: '归档资料', compile: '整理资料', query: '查询知识', lint: '检查知识库', save: '保存回答', edit: '编辑笔记' };
const main = document.querySelector('#main');
const dialog = document.querySelector('#dialog');
const usageTooltip = document.querySelector('#usage-tooltip');
const copyFeedback = new WeakMap();
let usageAnchor = null;
const citationWindows = document.querySelector('#citation-windows');
const chatMenu = document.querySelector('#chat-menu');
let state = { sources: [], pages: [], activity: [], model: false };
let route = '';
let disposeGraph;
let result = null;
let queryJob = null;
let lastRevisionAttempt = null;
let reading = null;
let querySettings = {};
let modelCheck = null;
let issues = null;
let kindFilter = 'all';
let toastTimer;
let openDialog = '';
let currentCollection = '';
let importsTimer;
let entriesTimer;
let revisionsTimer;
let chat = null;
let pendingConversation;
let chatList = [];
let chatSelection = null;
let activeNav = 'home';
let sidebarCollapsed = localStorage.getItem('llm-wiki.sidebar') === 'collapsed';
document.body.toggleAttribute('data-sidebar-collapsed', sidebarCollapsed);
const translatedCitations = new Map();
const excerptDisplays = new Map();
const expandedEvidence = new Set();
let evidenceTurnId = null;
const activeChatKey = 'llm-wiki.active-chat';
const answerRatioKey = 'llm-wiki.answer-ratio';
const citationCollapseKey = 'llm-wiki.citations-collapsed';
const savedAnswerRatio = Number(localStorage.getItem(answerRatioKey));
let answerRatio = savedAnswerRatio >= .25 && savedAnswerRatio <= .75 ? savedAnswerRatio : .5;
let citationsCollapsed = localStorage.getItem(citationCollapseKey) === 'true';
document.documentElement.style.setProperty('--answer-ratio', String(answerRatio));
history.scrollRestoration = 'manual';
let citationWindowOrder = 0;
let citationWindowSequence = 0;
let maintenanceOpen = false;
let currentTopic = '';
let clipDraft;
let clipExpiry;
const themeKey = 'llm-wiki.theme';
let theme = localStorage.getItem(themeKey) === 'dark' ? 'dark' : 'light';
document.documentElement.dataset.theme = theme;
updateThemeButton(document.querySelector('.theme-button'));
const listState = { sources: { query: '', page: 0 }, pages: { query: '', page: 0 } };
const listLimit = 24;
const questions = ['GraphRAG 的全局搜索用什么证据？', '如何评估模型生成的引用？', 'Ollama 如何生成结构化输出？'];
const collectionColors = ['#a884ff', '#7695ff', '#ffb829', '#e88ec9', '#63ccb5', '#c9b1ff'];
const escape = (value = '') => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const date = (value, long = false) => new Intl.DateTimeFormat('zh-CN', long ? { dateStyle: 'medium', timeStyle: 'short' } : { month: 'short', day: 'numeric' }).format(new Date(value));
const normal = value => value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
const navigate = value => { location.hash = value; };

function viewKey(name) {
  return `llm-wiki.view.${JSON.stringify(state.workspace ?? null)}.${name}`;
}

// Keep team drafts and searches within this page's authenticated lifetime.
const teamViews = new Map();
function readView(name) {
  if (state.workspace) return teamViews.get(viewKey(name)) ?? null;
  try { return JSON.parse(sessionStorage.getItem(viewKey(name))); }
  catch { return null; }
}

function saveView(name, value) {
  if (state.workspace) {
    if (value === null) teamViews.delete(viewKey(name));
    else teamViews.set(viewKey(name), value);
    return;
  }
  try {
    if (value === null) sessionStorage.removeItem(viewKey(name));
    else sessionStorage.setItem(viewKey(name), JSON.stringify(value));
  }
  catch { /* Browser storage may be unavailable. */ }
}

function listViewKey(kind) {
  return kind === 'sources' ? `list.sources.${encodeURIComponent(currentCollection)}` : 'list.pages';
}

function restoreListView(kind) {
  const saved = readView(listViewKey(kind));
  listState[kind] = { query: typeof saved?.query === 'string' ? saved.query : '',
    page: Number.isSafeInteger(saved?.page) && saved.page > 0 ? saved.page : 0 };
  if (kind === 'sources') currentTopic = typeof saved?.topic === 'string' ? saved.topic : '';
  else kindFilter = Object.hasOwn(kinds, saved?.filter) ? saved.filter : 'all';
}

function draftName() {
  return route === 'home' ? 'draft.home' : `draft.ask.${chat?.id || 'new'}`;
}

function saveQuestionDraft(form) {
  const data = new FormData(form);
  saveView(draftName(), {
    question: data.get('question'), mode: data.get('mode'), strategy: data.get('strategy'), asOf: data.get('asOf'),
    rerank: data.has('rerank'), verify: data.has('verify'), optionsOpen: form.querySelector('.query-options').open
  });
}

let personalModel;
const encode64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));

async function sealModel(config) {
  const rsa = await crypto.subtle.importKey('jwk', state.byokKey,
    { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const wrapped = await crypto.subtle.encrypt('RSA-OAEP', rsa, raw);
  raw.fill(0);
  const encoder = new TextEncoder();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = encoder.encode(JSON.stringify(config));
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
  bytes.fill(0);
  return async path => {
    const clear = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, sealed));
    const payload = encoder.encode(JSON.stringify({ ...JSON.parse(new TextDecoder().decode(clear)), issued: Date.now() }));
    clear.fill(0);
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    try {
      const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: encoder.encode('/api/' + path) }, key, payload);
      return { 'X-Wiki-Config': [wrapped, nonce, cipher].map(encode64).join('.') };
    } finally { payload.fill(0); }
  };
}

async function configurePersonalModel(form) {
  const base = form.elements.base.value.trim().replace(/\/+$/, '').replace(/\/chat\/completions$/i, '');
  const name = form.elements.model.value.trim();
  const key = form.elements.secret.value.trim();
  form.elements.secret.value = '';
  let url;
  try { url = new URL(base); } catch { throw new Error('请填写完整的 HTTPS 基础地址。'); }
  if (!url || url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash ||
      !url.hostname.includes('.') || /^[\d.]+$/.test(url.hostname)) throw new Error('请填写公开 HTTPS 基础地址，移除账号、查询参数和片段。');
  if (!name || !/^[\x21-\x7e]+$/.test(key)) throw new Error('请检查模型 ID 和 API Key。');
  const candidate = await sealModel({ base, name, key });
  form.reset();
  const checked = await api('model/check', {}, 'POST', undefined, candidate);
  if (!form.isConnected) return;
  personalModel = candidate;
  modelCheck = checked;
  state.model = true;
  translatedCitations.clear();
  await render();
}

async function api(path, input, method = input === undefined ? 'GET' : 'POST', signal, credentials = personalModel) {
  const auth = credentials && ['model/check', 'citations/translate'].includes(path) ? await credentials(path) : {};
  const response = await fetch(`/api/${path}`, {
    method, signal,
    ...(input === undefined ? {} : { headers: { 'content-type': 'application/json', ...auth }, body: JSON.stringify(input) })
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
  return data;
}

async function streamAnswer(input, onProgress) {
  const auth = input.mode === 'model' && personalModel ? await personalModel('query/stream') : {};
  const response = await fetch('/api/query/stream', {
    method: 'POST', headers: { 'content-type': 'application/json', ...auth }, body: JSON.stringify(input)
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
  if (dialog.open) {
    dialog.querySelector('.toast')?.remove();
    const notice = output.cloneNode();
    notice.removeAttribute('id');
    notice.textContent = message;
    notice.hidden = false;
    dialog.append(notice);
    setTimeout(() => notice.remove(), 4300);
  }
  clearTimeout(toastTimer);
  output.textContent = message;
  output.hidden = false;
  toastTimer = setTimeout(() => { output.hidden = true; }, 4300);
}

function button(label, action, glyph, style = 'secondary') {
  return `<button type="button" class="button btn ${style}" data-action="${action}">${glyph ? icon(glyph) : ''}${label}</button>`;
}

function badge(label, color = '') {
  return `<span class="badge ${color}">${escape(label)}</span>`;
}

function cardIcon(glyph, color = '') {
  return `<span class="card-icon ${color}">${icon(glyph)}</span>`;
}

function conversationGroups(now = new Date()) {
  const day = value => Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()) / 86400000;
  const today = day(now);
  const groups = new Map();
  for (const item of chatList) {
    const updated = new Date(item.updated);
    const age = today - day(updated);
    const title = item.pinned ? '置顶' : age <= 0 ? '今天' : age === 1 ? '昨天' : age < 7 ? '7 天内' :
      age < 30 ? '30 天内' : `${updated.getFullYear()}.${updated.getMonth() + 1}`;
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(item);
  }
  return groups;
}

function recentConversations(active) {
  if (!chatList.length) return '';
  const count = chatSelection?.size || 0;
  const disabled = queryJob && !queryJob.error;
  const groups = [...conversationGroups()].map(([title, items]) => `<section class="chat-date-group"><h3>${title}</h3>
    ${items.map(item => chatSelection ? `<label class="chat-row chat-check" title="${escape(item.title)}"><input type="checkbox" data-chat-check="${item.id}" ${chatSelection.has(item.id) ? 'checked' : ''}><span>${escape(item.title)}</span></label>` :
      `<div class="chat-row"><button type="button" data-chat-id="${item.id}" class="nav-link" title="${escape(item.title)}" ${disabled ? 'disabled' : ''} ${active === 'ask' && chat?.id === item.id ? 'aria-current="true"' : ''}>${icon(item.pinned ? 'pin' : 'clock')}<span>${escape(item.title)}</span></button>
      <button type="button" class="icon-button chat-more" data-action="chat-more" aria-label="会话操作：${escape(item.title)}" ${disabled ? 'disabled' : ''}>${icon('dots')}</button></div>`).join('')}</section>`).join('');
  return `<section class="recent-chats${chatSelection ? ' selecting' : ''}" aria-label="最近会话"><div class="recent-heading">
    <h2 class="nav-label" ${chatSelection ? 'id="chat-selection-count" aria-live="polite"' : ''}>${chatSelection ? (count ? `已选 ${count} 个会话` : '选择会话') : '最近会话'}</h2>
    ${chatSelection ? button('取消多选', 'cancel-chat-selection', 'close') : button('多选', 'select-recent-chat', 'check')}</div>
    <div id="chat-scroll" class="chat-scroll">${groups}</div>
    ${chatSelection ? `<div class="chat-selection-actions"><button class="button secondary" type="button" data-action="pin-selected-chats" ${!count ? 'disabled' : ''}>${icon('pin')} 置顶</button>
      <button class="button danger" type="button" data-action="delete-selected-chats" ${!count ? 'disabled' : ''}>删除</button></div>` : ''}</section>`;
}

function nav(active) {
  activeNav = active;
  updateThemeButton(document.querySelector('.theme-button'));
  const sidebar = document.querySelector('#sidebar');
  const scroll = sidebar.querySelector('#chat-scroll')?.scrollTop || 0;
  chatMenu.hidePopover();
  const link = key => {
    const [title, glyph] = views[key];
    return `<a class="nav-link ${active === key ? 'selected' : ''}" ${active === key ? 'aria-current="page"' : ''} href="#${key}">${icon(glyph)}<span>${title}</span></a>`;
  };
  const browsing = ['home', 'sources', 'pages', 'overview', 'graph'];
  const maintenance = ['imports', 'entries', 'revisions', 'maintenance', 'lint', 'activity'];
  sidebar.innerHTML = `<div class="sidebar-brand"><a class="brand" href="#home" aria-label="松间 Wiki"><span class="brand-icon">${icon('layers')}</span>松间 Wiki</a>
    <button type="button" class="icon-button" data-action="toggle-sidebar" aria-label="收起侧栏" title="收起侧栏">${icon('sidebar')}</button></div>
    <div class="sidebar-frame">
    <div class="sidebar-actions"><button type="button" class="icon-button btn sidebar-new" data-action="new-chat" aria-label="新会话" ${queryJob && !queryJob.error ? 'disabled' : ''}>${icon('plus')}<span>新会话</span></button></div>
    <nav aria-label="知识库" class="nav-group">${browsing.map(link).join('')}</nav>
    ${recentConversations(active)}
    <details class="nav-group nav-maintenance" ${maintenanceOpen || maintenance.includes(active) ? 'open' : ''}>
      <summary>${icon('folder')} 知识库管理</summary>
      ${maintenance.map(link).join('')}<a class="nav-link" href="/api/export" download>${icon('download')}<span>导出 Markdown</span></a>
      ${state.workspace ? button('退出工作区', 'logout', '', 'secondary') : ''}
    </details></div>`;
  if (state.demo) sidebar.querySelector('.nav-maintenance').remove();
  const chatScroll = sidebar.querySelector('#chat-scroll');
  if (chatScroll) chatScroll.scrollTop = scroll;
  const masthead = document.querySelector('#masthead-links');
  const locationTitle = active === 'ask' && chat?.title ? chat.title : views[active]?.[0] || '工作台';
  masthead.hidden = active !== 'home';
  masthead.innerHTML = active === 'home' ? ['sources', 'pages', 'overview', 'graph'].map(key => `<a href="#${key}">${views[key][0]}</a>`).join('') : '';
  document.querySelector('#topbar-navigation').innerHTML = `<button class="icon-button mobile-menu" type="button" data-action="menu" aria-label="打开导航" aria-controls="sidebar" aria-expanded="${sidebar.classList.contains('open')}">${icon('menu')}</button>
    ${active === 'home' ? `<a class="masthead-brand" href="#home"><span class="masthead-mark" aria-hidden="true"><img src="/favicon.svg" width="32" height="32" alt=""></span>松间 Wiki</a>` :
    `<button type="button" class="icon-button sidebar-restore" data-action="toggle-sidebar" aria-label="展开侧栏" title="展开侧栏">${icon('sidebar')}</button>${state.workspace ? `<span class="workspace-name">${escape(state.workspace)}</span>` : ''}<span class="workspace-location" title="${escape(locationTitle)}">${escape(locationTitle)}</span>`}`;
  document.querySelector('#topbar-search').innerHTML = `<button type="button" class="search-button" data-action="search" aria-label="搜索工作区">${icon('search')}<span>搜索工作区</span><kbd>Ctrl K</kbd></button>`;
  document.querySelector('#topbar-import').innerHTML = state.demo ? `<a class="button secondary byok-link" href="#models">${icon('spark')}${personalModel ? '已接入' : '模型设置'}</a>` : button('导入资料', 'import', 'plus', 'primary');
}

function updateThemeButton(control) {
  const isDark = theme === 'dark';
  const name = isDark ? '浅色' : '深色';
  document.querySelector('meta[name="theme-color"]').content = isDark ? '#102421' : '#f7f6ef';
  control.setAttribute('aria-label', `切换到${name}风格`);
  control.title = `切换到${name}阅读主题`;
  control.innerHTML = `${icon(isDark ? 'sun' : 'moon')}<span>${name}</span>`;
}

function heading(title, caption = '', action = '') {
  return `<div class="page-head"><div><h1>${title}</h1>${caption ? `<p>${caption}</p>` : ''}</div>${action}</div>`;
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
  const draft = queryJob ? null : readView(draftName());
  const modelDefault = state.model && (draft?.mode || prior) !== 'local';
  const { strategy = modelDefault ? (state.embeddings ? 'adaptive' : 'hybrid') : 'baseline', asOf = '', rerank = false, verify = modelDefault } = { ...querySettings, ...draft };
  const strategies = [['baseline', '词项检索'], ['hybrid', 'BM25 与词项融合'], ['adaptive', '综合检索（词项、向量和实体）'],
    ['graph', '按共享主题扩展'], ['entity', '按实体关系扩展'], ['overview', '按主题综合全库']];
  if (state.embeddings) strategies.push(['semantic', '融合语义向量']);
  return `<div class="composer-region"><form id="ask-form" class="ask-form composer"><label for="question" class="question-label">输入问题</label><textarea id="question" name="question" rows="2" maxlength="500" placeholder="${route === 'ask' && chat?.turns.length ? '继续追问这段会话…' : '向知识库提问…'}" required>${escape(draft?.question ?? question)}</textarea>
    <div class="form-footer"><div class="mode-choices"><fieldset class="query-modes"><legend class="sr-only">问答模式</legend>
    <label><input type="radio" name="mode" value="model" ${modelDefault ? 'checked' : ''} ${state.model ? '' : 'disabled'}><span>${icon('spark')} LLM 综合问答</span></label>
    <label><input type="radio" name="mode" value="local" ${modelDefault ? '' : 'checked'}><span>${icon('search')} 本地证据检索</span></label></fieldset>${state.model ? '' : '<a class="text-link" href="#models">接入 LLM</a>'}</div><button class="button btn primary" type="submit" ${queryJob && !queryJob.error ? 'disabled' : ''}>开始查询 ${icon('arrow')}</button></div>
    <details class="query-options" ${draft?.optionsOpen ? 'open' : ''}><summary>检索与引用设置</summary><div class="form-grid"><label>检索策略<select name="strategy">${strategies.map(([key, label]) => `<option value="${key}" ${strategy === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label><label>资料生效日期<input type="date" name="asOf" value="${escape(asOf)}"></label>${state.model ? `<label class="check-label"><input type="checkbox" name="rerank" ${rerank ? 'checked' : ''}> 模型重排</label><label class="check-label"><input type="checkbox" name="verify" ${verify ? 'checked' : ''}> 二次核验原文引用</label>` : ''}</div><a class="text-link" href="#models">模型配置</a></details></form><p class="ai-note">AI 生成内容可能有误，请核对引用和原文。</p></div>`;
}

function compileModeSelect(prior) {
  const enabled = state.model && prior !== 'local';
  return `<select name="mode"><option value="local" ${enabled ? '' : 'selected'}>本地摘录与主题</option><option value="model" ${enabled ? 'selected' : ''} ${state.model ? '' : 'disabled'}>LLM 整理资料${state.model ? '' : '（待接入）'}</option></select>`;
}

function collections() {
  const counts = new Map();
  for (const item of state.sources) counts.set(item.collection, (counts.get(item.collection) || 0) + 1);
  return [...counts].sort((a, b) => a[0].localeCompare(b[0], 'zh-CN'));
}

function home() {
  const groups = libraryGroups();
  return `<div class="atlas">
    <section class="panorama"><canvas aria-hidden="true"></canvas>
      <div><h1 id="home-title">知识工作台</h1>
        <p><a href="#sources">${state.sources.length} 份资料</a>　/　<a href="#pages">${state.pages.length} 个知识页</a></p></div>
    </section>
    <section class="desk">${askForm()}${exampleQuestions(true)}</section>
    <div class="reading-room">
      <section><header><h2>资料集合</h2><a href="#sources">全部资料 ${icon('arrow')}</a></header>
        <div class="shelves">${groups.map(group => `<a href="${group.href}"><i aria-hidden="true"></i><strong>${escape(group.name)}</strong><small>${group.count} 份资料</small></a>`).join('') || button('载入公开资料', 'demo', 'download')}</div>
      </section>
      <section><header><h2>近期更新</h2><a href="#pages">知识页 ${icon('arrow')}</a></header>
        ${state.pages.slice(0, 5).map(item => `<a class="folio" href="#page/${item.id}">${icon('file')}<span>${escape(item.title)}</span><time>${item.updated.slice(5, 10)}</time></a>`).join('') || '<a href="#imports">导入第一份资料</a>'}
      </section>
    </div>
    <nav class="atlas-links">${[['entities','实体关系'],['topics','主题共现'],['projects','项目与主题']].map(([id,title]) => `<a href="#graph/${id}">${icon('graph')} ${title} ${icon('arrow')}</a>`).join('')}</nav>
  </div>`;
}

function libraryGroups() {
  const ordered = collections().sort((a, b) => b[1] - a[1]);
  const groups = ordered.slice(0, 5).map(([name, count]) => ({ name, count, href: `#sources/${encodeURIComponent(name)}` }));
  const rest = ordered.slice(5).reduce((sum, [, count]) => sum + count, 0);
  if (rest) groups.push({ name: '其他集合', count: rest, href: '#sources' });
  return groups;
}

function paintLandscape(canvas) {
  const ctx = canvas.getContext('2d');
  canvas.width = 2400;
  canvas.height = 560;
  ctx.scale(2, 2);
  let seed = 712;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const sky = ctx.createLinearGradient(0, 0, 0, 260);
  sky.addColorStop(0, '#c6dfda');
  sky.addColorStop(1, '#fff1cd');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1200, 280);
  ctx.fillStyle = '#ee834d';
  ctx.beginPath();
  ctx.arc(880, 99, 55, 0, Math.PI * 2);
  ctx.fill();
  const ranges = [
    ['#9bbfb5', [176,164,181,167,157,124,138,94,151,115,73,120,79]],
    ['#699d95', [197,180,187,194,172,155,181,146,164,149,128,86,92]],
    ['#347972', [201,217,213,226,208,187,205,192,174,189,140,155,95]],
    ['#125452', [219,244,240,252,233,224,235,201,216,193,181,147,132]],
    ['#093d40', [204,235,271,262,275,250,246,237,232,223,189,184,144]]
  ];
  ranges.forEach(([color, heights], layer) => {
    ctx.fillStyle = color;
    let noise = 0;
    for (let x = 0; x < 1200; x++) {
      const i = Math.floor(x / 100);
      noise = noise * .95 + (random() - .5) * 3;
      const y = heights[i] + (heights[i + 1] - heights[i]) * (x % 100) / 100 + noise + 4 * Math.sin(x / 13 + layer);
      ctx.fillRect(x, y, 1.2, 280 - y);
      if (layer < 3 || random() > .24) continue;
      const height = (5 + random() ** 3 * (layer === 4 ? 55 : 19)) * (x > 1000 || x < 110 ? 1.5 : .65);
      for (let branch = 0; branch < height; branch++) {
        const spread = branch * (.04 + random() * .13);
        ctx.fillRect(x - spread, y - height + branch, 1 + spread * 2, 1.5);
      }
    }
  });
  ctx.strokeStyle = '#184945';
  ctx.lineWidth = 1.6;
  for (const [x, y, size] of [[690,82,10],[727,63,7],[751,78,6],[668,98,5]]) {
    ctx.beginPath();
    ctx.moveTo(x - size, y - 3);
    ctx.quadraticCurveTo(x - 3, y - 4, x, y + 2);
    ctx.quadraticCurveTo(x + 2, y - 4, x + size, y - 6);
    ctx.stroke();
  }
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const grain = (random() - .5) * 17;
    for (let channel = 0; channel < 3; channel++) pixels.data[i + channel] += grain;
  }
  ctx.putImageData(pixels, 0, 0);
}

function receiveClip(id) {
  if (!/^[a-f0-9-]{36}$/.test(id || '')) return null;
  const key = 'llm-wiki.clip.' + id;
  const saved = sessionStorage.getItem(key);
  if (!saved) return clipDraft?.id === id && clipDraft.expires > Date.now() ? clipDraft : null;
  sessionStorage.removeItem(key);
  try {
    const draft = JSON.parse(saved);
    if (typeof draft.title !== 'string' || typeof draft.url !== 'string' || typeof draft.text !== 'string' ||
        !Number.isFinite(draft.expires) || draft.expires <= Date.now() || draft.expires > Date.now() + 300000) return null;
    clipDraft = { ...draft, id };
    clearTimeout(clipExpiry);
    clipExpiry = setTimeout(() => {
      clipDraft = null;
      if (location.hash === `#clip/${id}`) void render();
    }, draft.expires - Date.now());
    return clipDraft;
  } catch { return null; }
}

function exampleQuestions(disclosure = false) {
  const suggestions = state.sources.length ? `<div class="suggestions" aria-label="试一个问题">${questions.map(question =>
    `<button class="btn" type="button" data-question="${escape(question)}">${icon('arrow')}${escape(question)}</button>`).join('')}</div>` : '';
  return disclosure && suggestions ? `<details class="question-examples" ${wideHome.matches ? 'open' : ''}><summary>试一个问题</summary>${suggestions}</details>` : suggestions;
}

function queryStart() {
  return `<div class="home-intro"><h1>向资料提问</h1>${askForm()}${exampleQuestions()}</div>`;
}

function filterField(placeholder, value) {
  return `<label class="filter-field">${icon('search')}<input type="search" id="list-filter" placeholder="${placeholder}" value="${escape(value)}" aria-label="${placeholder}"></label>`;
}

function sources() {
  const categories = collections();
  const matching = state.sources.filter(item => !currentCollection || item.collection === currentCollection);
  const topics = [...new Set(matching.flatMap(item => item.tags.filter(tag => tag !== item.collection)))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  if (currentTopic && currentTopic !== 'untagged' && !topics.some(tag => currentTopic === 'tag:' + tag)) currentTopic = '';
  return `${heading('资料库', `${state.sources.length} 份归档资料`)}<section class="panel collection collection-layout catalog">${state.sources.length ? `
    <nav class="collection-categories" aria-label="资料分类"><a href="#sources" ${!currentCollection ? 'aria-current="page"' : ''}>全部集合 <span>${state.sources.length}</span></a>${categories.map(([name, count]) => `<a href="#sources/${encodeURIComponent(name)}" ${name === currentCollection ? 'aria-current="page"' : ''}>${escape(name)} <span>${count}</span></a>`).join('')}</nav>
    <div class="collection-content"><div class="collection-tools">
    ${filterField('筛选标题或主题', listState.sources.query)}<label class="collection-select collection-switch"><span class="sr-only">资料集合</span><select id="collection-filter" aria-label="资料集合"><option value="">全部集合</option>${categories.map(([name, count]) => `<option value="${escape(name)}" ${name === currentCollection ? 'selected' : ''}>${escape(name)}（${count}）</option>`).join('')}</select></label>
    <label class="collection-select"><span class="sr-only">资料主题</span><select id="topic-filter" aria-label="资料主题"><option value="">全部主题</option><option value="untagged" ${currentTopic === 'untagged' ? 'selected' : ''}>未标注主题</option>${topics.map(tag => `<option value="tag:${escape(tag)}" ${currentTopic === 'tag:' + tag ? 'selected' : ''}>${escape(tag)}</option>`).join('')}</select></label></div>
    <div id="collection-results"></div></div>` : empty('folder', '还没有资料', '可以导入 Markdown、TXT 或粘贴文本。', button('载入公开资料', 'demo', 'download'))}</section>`;
}

function pages() {
  return `${heading('知识页', `${state.pages.length} 个知识页`)}<section class="panel collection collection-layout catalog"><div class="collection-side"><div class="filters" aria-label="知识页类型">${Object.entries({ all: '全部', ...kinds }).map(([key, title]) => `<button type="button" class="filter ${key === kindFilter ? 'active' : ''}" aria-pressed="${key === kindFilter}" data-filter="${key}">${title} <span>${state.pages.filter(page => key === 'all' || page.kind === key).length}</span></button>`).join('')}</div><details class="page-types"><summary>三种知识页有什么区别？</summary><dl>
    <dt>来源页</dt><dd>整理一份资料，记录它讲了什么，并链接回原件。</dd>
    <dt>主题页</dt><dd>围绕一个概念或方法汇总多份资料，例如把不同项目对向量检索的说明放在一起。</dd>
    <dt>综合页</dt><dd>围绕一个具体问题组织答案和引用，包括保存的问答和预置导读。</dd></dl></details></div>
    <div class="collection-content"><div class="collection-tools">${filterField('筛选知识页标题', listState.pages.query)}</div><div id="collection-results"></div></div></section>`;
}

function updateList(kind) {
  const output = main.querySelector('#collection-results');
  if (!output) return;
  const list = listState[kind];
  const query = normal(list.query);
  const matches = kind === 'sources' ? state.sources.filter(item => {
    const tags = item.tags.filter(tag => tag !== item.collection);
    const matchesTopic = !currentTopic || (currentTopic === 'untagged' ? !tags.length : tags.includes(currentTopic.slice(4)));
    return matchesTopic && (!currentCollection || item.collection === currentCollection) && normal(`${item.title} ${item.tags.join(' ')} ${item.collection}`).includes(query);
  }).sort((a, b) => a.collection.localeCompare(b.collection, 'zh-CN')) :
    state.pages.filter(page => (kindFilter === 'all' || page.kind === kindFilter) && normal(page.title).includes(query))
      .sort((a, b) => readOrder[a.kind] - readOrder[b.kind]);
  const windowCount = Math.max(1, Math.ceil(matches.length / listLimit));
  list.page = Math.min(list.page, windowCount - 1);
  saveView(listViewKey(kind), { ...list, ...(kind === 'sources' ? { topic: currentTopic } : { filter: kindFilter }) });
  const start = list.page * listLimit;
  const entries = matches.slice(start, start + listLimit);
  const row = kind === 'sources' ? sourceRow : page => `<a class="list-row" href="#page/${page.id}">${cardIcon(page.kind === 'topic' ? 'layers' : 'book', 'mint')}<span class="row-text"><strong>${escape(page.title)}</strong><small>${page.sources} 份来源</small></span>${badge(kinds[page.kind])}${icon('arrow')}</a>`;
  const rows = entries.map((item, index) => `${kind === 'sources' && entries[index - 1]?.collection !== item.collection ?
    `<h2 class="source-group-title">${escape(item.collection)}</h2>` : ''}${row(item)}`).join('');
  output.innerHTML = `<div class="result-total" aria-live="polite">${matches.length ? `第 ${start + 1}–${start + entries.length} 条，共 ${matches.length} 条` : '没有匹配的结果。'}</div><div class="list">${rows}</div>${windowCount > 1 ? `<div class="pagination"><button type="button" data-page-step="-1" ${list.page === 0 ? 'disabled' : ''}>上一页</button><span>第 ${list.page + 1} / ${windowCount} 页</span><button type="button" data-page-step="1" ${list.page === windowCount - 1 ? 'disabled' : ''}>下一页</button></div>` : ''}`;
}

function loadMarkdown() {
  rendererLoading ??= Promise.all([
    import('./markdown.js'), import('/vendor/markdown-it.js'), import('/vendor/katex.js'), import('/vendor/highlight.js')
  ]).then(([{ createMarkdown }, { default: MarkdownIt }, { default: katex }, { default: highlighter }]) => {
    renderer = createMarkdown(MarkdownIt, katex, highlighter);
  }).catch(error => {
    rendererLoading = null;
    throw error;
  });
  return rendererLoading;
}

function markdown(value, linked = true, citations = [], unwrap = false) {
  return renderer.render(value, { citations, unwrap, resolvePage: linked ? title => {
    const matches = state.pages.filter(page => normal(page.title) === normal(title));
    return matches.length === 1 ? '#page/' + encodeURIComponent(matches[0].id) : '';
  } : undefined });
}

function evidenceMarkdown(value, sourceId) {
  const sourceUrl = state.sources.find(source => source.id === sourceId)?.url;
  return renderer.render(value, { sourceUrl });
}

function sourceDetail(item) {
  const original = item.original;
  const additionalOriginals = (item.additionalOriginals || []).map(file => `<a class="text-link" href="${escape(file.url)}" download>${icon('download')} ${escape(file.filename)}</a>`).join('');
  return `<a class="text-link back" href="#sources/${encodeURIComponent(item.collection)}">${icon('back')} 资料库</a>${heading(escape(item.title), `${escape(item.collection)} · 归档于 ${date(item.created, true)}`)}
    <div class="detail-grid"><article class="panel article"><div class="panel-head"><h2>${item.excerpt ? '原文摘录' : item.example ? '中文编译笔记' : '归档原文'}</h2></div><div class="prose">${markdown(item.content, false)}</div></article><aside class="panel details"><h2>资料信息</h2><div class="tags">${item.tags.map(tag => badge(tag, 'mint')).join('')}${item.example ? badge('公开资料', 'mint') : ''}</div>
    ${item.url ? `<a class="text-link" target="_blank" rel="noreferrer" href="${escape(item.url)}">${icon('link')} 查阅原始出处</a>` : ''}${original ? `<a class="text-link" href="${escape(original)}" download>${icon('download')} 下载归档原件</a>` : ''}${additionalOriginals ? `<details><summary>同正文的其他原件</summary>${additionalOriginals}</details>` : ''}${item.pageId ? `<a class="text-link" href="#page/${item.pageId}">${icon('book')} 阅读来源页</a><a class="text-link" href="#graph/projects/${encodeURIComponent(item.collection)}">${icon('graph')} 打开项目图谱</a>` : ''}
    ${item.provenance ? `<dl class="provenance">${item.provenance.repository ? `<dt>项目</dt><dd>${escape(item.provenance.repository)}</dd><dt>提交版本</dt><dd title="${escape(item.provenance.commit)}"><code>${escape(item.provenance.commit.slice(0, 12))}</code></dd>` : ''}${item.provenance.license ? `<dt>仓库许可证</dt><dd>${escape(item.provenance.license)}</dd>` : ''}<dt>原件 SHA-256</dt><dd><code>${escape(item.provenance.sha256)}</code></dd></dl>` : ''}
    <form id="compile-form" data-id="${item.id}"><label>整理方式 ${compileModeSelect()}</label><button class="button primary" type="submit">${icon('layers')}${item.pageId ? '重新整理' : '整理资料'}</button>${state.model ? '' : '<a class="text-link" href="#models">接入 LLM</a>'}</form>${versionForm(item)}</aside></div>`;
}

function versionForm(item) {
  const info = item.versionInfo;
  if (!info) return '';
  const candidates = state.sources.filter(record => record.id !== item.id && (record.versionInfo?.status !== 'superseded' || record.id === info.replaces));
  const successor = state.sources.some(record => record.versionInfo?.replaces === item.id);
  const statuses = { active: '生效', archived: '归档', superseded: '已被替代' };
  return `<details class="knowledge-details"><summary>版本与有效期 · ${statuses[info.status]}</summary><form id="version-form" data-id="${item.id}">
    <label>版本号<input name="version" maxlength="80" value="${escape(info.version)}"></label><label>可用状态<select name="status">${Object.entries(statuses).map(([id, label]) => `<option value="${id}" ${info.status === id ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
    <label>生效日期<input type="date" name="validFrom" value="${escape(info.validFrom)}"></label><label>失效日期（${successor ? '由后续版本决定' : '当天起停用'}）<input type="date" name="validTo" value="${escape(info.validTo)}" ${successor ? 'disabled' : ''}></label>
    <label>替代哪份旧资料<select name="replaces"><option value="">无</option>${candidates.map(record => `<option value="${record.id}" ${info.replaces === record.id ? 'selected' : ''}>${escape(record.title)}</option>`).join('')}</select></label><button class="button secondary" type="submit">保存版本</button></form></details>`;
}

function reviewPanel(item) {
  return `<details class="knowledge-details"><summary>审阅与历史版本</summary><form id="review-form" data-id="${item.id}"><label>知识页正文<textarea name="body" maxlength="16000" rows="5">${escape(item.body)}</textarea></label><label>处理状态<select name="status"><option value="pending">待审阅</option><option value="approved">通过</option><option value="rejected">退回</option></select></label><label>说明<input name="reason" maxlength="2000"></label><button class="button secondary" type="submit">记录审阅</button></form>
    ${!state.demo && state.model && item.evidence.length > 1 ? `<button class="button secondary" type="button" data-audit="${item.id}">模型检查资料冲突</button><div id="audit-results"></div>` : ''}
    <ul class="review-list">${(item.reviews || []).map(record => `<li><strong>${({ pending: '待审阅', approved: '通过', rejected: '退回', restored: '已恢复' })[record.status]}</strong> · ${date(record.created, true)}<p>${escape(record.reason)}</p><button type="button" class="button secondary" data-restore="${record.id}" data-page="${item.id}">恢复这份正文与笔记</button></li>`).join('')}</ul></details>`;
}

function pageDetail(item) {
  return `<a class="text-link back" href="#pages">${icon('back')} 知识页</a>${heading(escape(item.title), `${kinds[item.kind]}${item.method === 'curated' ? ' · 导读资料' : ''} · 更新于 ${date(item.updated, true)}`)}<div class="detail-grid"><article class="panel article"><div class="panel-head"><h2>${item.kind === 'source' ? (item.method === 'local' ? '资料摘录' : '来源摘要') : item.kind === 'topic' ? '主题证据' : '综合回答'}</h2>${item.kind === 'topic' ? `<a class="text-link" href="#graph/topics/${encodeURIComponent(item.title)}">${icon('graph')} 在图谱中查看</a>` : ''}</div><div class="prose">${markdown(item.body, item.method === 'model', item.kind === 'answer' ? item.evidence : [], item.kind === 'answer' || item.method === 'model')}
    ${item.kind === 'topic' ? visibleEvidence(item.evidence, entry => `<section class="evidence"><a class="text-link" href="#source/${entry.id}">${icon('file')} ${escape(entry.title)}</a>${markdown(entry.body, entry.method === 'model')}</section>`) : ''}
    ${!item.evidence.length ? '<p class="muted">此页暂无可追溯资料。</p>' : ''}</div><form class="notes" id="notes-form" data-id="${item.id}"><label for="notes">我的笔记</label>${item.notes ? `<div class="prose note-preview">${markdown(item.notes)}</div>` : ''}<textarea id="notes" name="notes" maxlength="16000" rows="4" placeholder="写下自己的观察，可以用 [[知识页标题]] 添加链接。">${escape(item.notes)}</textarea><button type="submit" class="button secondary">保存笔记</button></form></article>
    <aside class="panel details"><h2>引用资料 · ${item.evidence.length}</h2>${item.kind === 'answer' ? `<p><a class="button secondary" href="/api/pages/${item.id}/share" download>${icon('download')} 下载分享页</a></p>` : ''}
    ${visibleEvidence(item.evidence, entry => `<a class="text-link" href="#source/${entry.id}">${icon('file')} ${item.kind === 'answer' ? escape(entry.body) + ' ' : ''}${escape(entry.title)}</a>${entry.passageId ? `<a href="#passage/${entry.passageId}" class="text-link">查看引用段落</a>` : ''}`)}${reviewPanel(item)}</aside></div>`;
}

function visibleEvidence(items, renderItem) {
  const limit = 12;
  return items.slice(0, limit).map(renderItem).join('') + (items.length > limit ? `<details class="extra-evidence"><summary>展开其余 ${items.length - limit} 份资料</summary>${items.slice(limit).map(renderItem).join('')}</details>` : '');
}

const stageLabels = {
  submitting: ['正在提交问题', '把问题发送到知识库。'],
  retrieving: ['正在检索知识库', '查找与问题相关的知识页和原文。'],
  reranking: ['正在重排候选证据', '按候选段落对回答的帮助程度排序。'],
  planning: ['正在按主题拆分问题', '从知识全览找到分别需要核对的资料。'],
  generating: ['正在等待模型回答', '模型正在根据找到的资料组织回答。'],
  'general-generating': ['正在生成通用知识回答', '模型正在根据通用知识组织回答。'],
  validating: ['正在核对引用', '检查回答中的引用编号是否对应到资料。'],
  verifying: ['正在复核原文', '检查资料中的句子是否支持回答里的结论。'],
  preparing: ['正在准备查询结果', '整理匹配资料和可追溯的出处。']
};

function updateQueryProgress() {
  const panel = main.querySelector('#query-progress');
  if (!panel || !queryJob) return;
  const { stage, count, passageCount, error } = queryJob;
  const [title, description] = stageLabels[stage];
  panel.classList.toggle('failed', Boolean(error));
  panel.querySelector('h2').textContent = error ? '这次查询未完成' : title;
  panel.querySelector('.query-progress-detail').textContent = error ? `中断步骤 · ${title.replace(/^正在/, '')}。${error}` :
    `${description}${Number.isInteger(count) ? `已找到 ${count} 份相关资料${Number.isInteger(passageCount) ? `、${passageCount} 个候选段落` : ''}。` : ''}`;
  panel.querySelector('[data-action="retry-query"]').hidden = !error;
  updateQueryClock();
}

function updateQueryClock() {
  const clock = main.querySelector('#query-elapsed');
  if (clock && queryJob) clock.textContent = `已用 ${Math.floor(((queryJob.ended || performance.now()) - queryJob.started) / 1000)} 秒`;
}

async function runQuery(data) {
  if (queryJob && !queryJob.error) return;
  cancelConversationLoad();
  stopReading();
  lastRevisionAttempt = null;
  querySettings = data;
  setEvidenceTurn(null);
  expandedEvidence.clear();
  citationWindows.replaceChildren();
  queryJob = { data, stage: 'submitting', started: performance.now() };
  result = null;
  void loadMarkdown().catch(() => {});
  if (route === 'ask') void render();
  else navigate('ask');
  const timer = setInterval(updateQueryClock, 500);
  try {
    if (state.demo) {
      chat = null;
    } else if (!data.conversationId) {
      if (!chat) {
        chat = { ...await api('conversations', {}), turns: [] };
        sessionStorage.setItem(activeChatKey, chat.id);
      }
      data = { ...data, conversationId: chat.id, turnId: crypto.randomUUID() };
      queryJob.data = data;
    }
    result = await streamAnswer(data, ({ stage, count, passageCount, preview }) => {
      if (!Object.hasOwn(stageLabels, stage)) return;
      Object.assign(queryJob, { stage, count, passageCount });
      if (Array.isArray(preview)) queryJob.preview = preview;
      updateQueryProgress();
      const sources = main.querySelector('#query-early-sources');
      if (sources && preview) sources.innerHTML = pendingPassages(preview);
    });
    const history = state.demo ? null : await api(`conversations/${data.conversationId}`).catch(() => null);
    if (history) chat = history;
    else if (chat && !chat.turns.some(turn => turn.id === data.turnId)) {
      chat.turns.push({ id: data.turnId, revision: null, settings: data, result });
    }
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

function pendingPassages(preview) {
  if (!preview?.length) return '';
  return `<h3>候选段落</h3><ul>${preview.map(({ title, id }) => `<li><a class="text-link" href="#passage/${escape(id)}">${escape(title)}</a></li>`).join('')}</ul>`;
}

function conversationTools() {
  if (!chat) return '';
  const history = chat.turns.slice(0, queryJob && !queryJob.data.replaceTurnId ? undefined : -1);
  const turns = history.map(turn => {
    const answer = turn.result;
    const evidence = answer.citations.length ? `<details class="history-citations"><summary>查看本轮引用</summary>${answer.citations.map(item => answerEvidence(item)).join('')}</details>` : '';
    return `<article class="history-turn" data-history-turn="${turn.id}">${turnQuestion(answer.question, turn)}
      <div class="turn-answer" data-turn-id="${turn.id}">${answer.scope === 'general' ? badge('模型通用知识') : ''}
      <div class="prose turn-reading">${answerBody(answer)}</div>${turnActions(answer, turn)}${evidence}</div></article>`;
  }).join('');
  return turns ? `<section class="chat-history" aria-label="历史对话">${turns}</section>` : '';
}

function answerBody(answer) {
  return markdown(answer.answer, answer.scope !== 'general', answer.citations, true) ||
    (answer.citations.length ? '<p>原文摘录已列在引用资料中。</p>' : '<p>本轮没有找到足够的原文。</p>');
}

function copyButton(label, value, compact = false) {
  return `<button type="button" class="${compact ? 'icon-button' : 'button secondary'}" data-action="copy-markdown" data-copy-text="${escape(value)}" aria-label="${label}" title="${label}">${icon('copy')}${compact ? '' : label}</button>`;
}

function indicateCopy(control) {
  const saved = copyFeedback.get(control) || { markup: control.innerHTML, minWidth: control.style.minWidth };
  clearTimeout(saved.timeout);
  if (!control.hasAttribute('aria-label')) control.setAttribute('aria-label', '复制代码');
  control.style.minWidth = `${control.getBoundingClientRect().width}px`;
  control.setAttribute('data-copied', '');
  control.innerHTML = icon('copied');
  document.querySelector('#copy-status').replaceChildren('已复制');
  saved.timeout = setTimeout(() => {
    control.innerHTML = saved.markup;
    control.style.minWidth = saved.minWidth;
    control.removeAttribute('data-copied');
    copyFeedback.delete(control);
  }, 1000);
  copyFeedback.set(control, saved);
}

function iconAction(label, action, glyph, mutation = false) {
  return `<button type="button" class="icon-button turn-icon" data-action="${action}" aria-label="${label}" ${action === 'turn-usage' ? '' : `title="${label}"`} ${mutation ? 'data-turn-mutation' : ''} ${mutation && queryJob ? 'disabled' : ''}>${icon(glyph)}</button>`;
}

function turnQuestion(question, turn) {
  return `<div class="turn-question" ${turn ? `data-turn-id="${turn.id}"` : ''}><div class="turn-question-view">
    <p class="chat-question">${escape(question)}</p><div class="turn-actions question-actions" aria-label="提问操作">
      ${copyButton('复制提问', question, true)}${turn ? iconAction('修改提问', 'edit-turn', 'edit', true) : ''}</div></div>
    ${turn ? `<form class="turn-editor" data-edit-turn="${turn.id}" hidden><label class="sr-only" for="edit-${turn.id}">修改提问</label>
      <textarea id="edit-${turn.id}" name="question" rows="3" maxlength="500" required>${escape(question)}</textarea>
      <div class="form-footer">${button('取消', 'cancel-edit-turn', '')}<button type="submit" class="button primary" data-turn-mutation>保存并重新生成</button></div></form>` : ''}</div>`;
}

function turnActions(answer, turn) {
  const pending = turn && queryJob?.data.replaceTurnId === turn.id;
  return `<div class="turn-actions answer-toolbar" aria-label="回答操作">
    ${answer.answer ? copyButton('复制回答', answer.answer, true) : ''}
    ${turn ? iconAction('重新生成', 'regenerate-turn', 'regenerate', true) : ''}
    ${answer.answer ? iconAction('朗读', 'read-turn', 'speaker') : ''}
    ${turn ? iconAction('分享回答', 'share-turn', 'share') : ''}
    ${turn ? iconAction('消耗额度', 'turn-usage', 'usage') : ''}</div>
    <p class="turn-status" role="status" ${pending ? '' : 'hidden'}>${pending ? '正在重新生成…' : ''}</p>`;
}

function toggleTurnEditor(question, visible) {
  const form = question.querySelector('.turn-editor');
  if (!form) return;
  question.querySelector('.turn-question-view').hidden = visible;
  form.hidden = !visible;
  if (visible) form.elements.question.focus();
  else {
    form.reset();
    question.querySelector('[data-action="edit-turn"]').focus();
  }
}

function turnStatus(turnId, text, failed = false) {
  const status = main.querySelector(`.turn-answer[data-turn-id="${turnId}"] .turn-status`);
  if (status) {
    status.textContent = text;
    status.hidden = !text;
    status.classList.toggle('form-error', failed);
  }
}

function setTurnBusy(value) {
  for (const control of main.querySelectorAll('[data-turn-mutation], .turn-editor textarea, .turn-editor [data-action="cancel-edit-turn"], #ask-form [type="submit"]')) {
    control.disabled = value;
  }
}

function refreshTurnView(turnId, latest) {
  stopReading();
  hideUsageTooltip();
  const scroller = main.querySelector('.chat-thread');
  const pageScroll = scrollY;
  const scroll = scroller?.scrollTop || 0;
  const citationScroll = main.querySelector('#answer-sources')?.scrollTop || 0;
  const expanded = new Set([...main.querySelectorAll('.history-citations[open]')].map(item => item.closest('[data-history-turn]').dataset.historyTurn));
  main.innerHTML = ask();
  for (const item of main.querySelectorAll('.history-citations')) item.open = expanded.has(item.closest('[data-history-turn]').dataset.historyTurn);
  hydrateEvidence(main);
  main.querySelector('.chat-thread')?.scrollTo(0, scroll);
  if (!latest) main.querySelector('#answer-sources')?.scrollTo(0, citationScroll);
  window.scrollTo(0, pageScroll);
  main.querySelector(`.turn-question[data-turn-id="${turnId}"] [data-action="edit-turn"]`)?.focus({ preventScroll: true });
}

async function reviseAnswer(turnId, value) {
  const turn = chat?.turns.find(item => item.id === turnId);
  const question = value.trim();
  if (!turn || queryJob) return;
  if (!question) return toast('请输入问题。');
  const baseRevision = turn.revision ?? null;
  const attempt = lastRevisionAttempt;
  const data = attempt?.conversationId === chat.id && attempt.replaceTurnId === turnId &&
    attempt.question === question && attempt.baseRevision === baseRevision ? attempt :
    { conversationId: chat.id, turnId: crypto.randomUUID(), replaceTurnId: turnId, question, baseRevision };
  lastRevisionAttempt = data;
  queryJob = { data, stage: 'submitting', started: performance.now() };
  stopReading();
  setTurnBusy(true);
  nav(activeNav);
  turnStatus(turnId, '正在重新生成…');
  try {
    const updated = await streamAnswer(data, event => {
      turnStatus(turnId, stageLabels[event.stage]?.[0] || '正在重新生成…');
    });
    turn.result = updated;
    turn.revision = data.turnId;
    turn.settings = { ...turn.settings, question: updated.question };
    const latest = chat.turns.at(-1)?.id === turnId;
    if (latest) {
      result = updated;
      querySettings = turn.settings;
    }
    if (evidenceTurn()?.id === turnId) {
      expandedEvidence.clear();
      citationWindows.replaceChildren();
    }
    lastRevisionAttempt = null;
    queryJob = null;
    nav(activeNav);
    if (route === 'ask') refreshTurnView(turnId, latest);
    toast('回答已更新。');
    void refresh().catch(() => {});
  } catch (error) {
    queryJob = null;
    nav(activeNav);
    setTurnBusy(false);
    const message = error instanceof TypeError ? '连接中断，请重试。' : error.message;
    if (route === 'ask') turnStatus(turnId, message, true);
    else toast(message);
  }
}

function stopReading() {
  if (!reading) return;
  const { control } = reading;
  reading = null;
  window.speechSynthesis.cancel();
  control.innerHTML = icon('speaker');
  control.setAttribute('aria-label', '朗读');
  control.title = '朗读';
}

function readAnswerAloud(control) {
  const wasReading = reading?.control === control;
  stopReading();
  if (wasReading) return;
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
    toast('此浏览器无法朗读。');
    return;
  }
  const content = control.closest('.turn-answer').querySelector('.turn-reading').cloneNode(true);
  content.querySelectorAll('.code-toolbar, [data-citation]').forEach(node => node.remove());
  const text = content.textContent.replace(/\s+/g, ' ').trim();
  if (!text) return;
  const chunks = text.match(/.{1,180}(?:[。！？；.!?; ]|$)|.{1,180}/gu) || [text];
  const session = { control };
  reading = session;
  control.innerHTML = icon('stop');
  control.setAttribute('aria-label', '停止朗读');
  control.title = '停止朗读';
  const next = index => {
    if (reading !== session) return;
    if (index === chunks.length) return stopReading();
    const utterance = new SpeechSynthesisUtterance(chunks[index]);
    utterance.lang = /\p{Script=Han}/u.test(chunks[index]) ? 'zh-CN' : 'en-US';
    utterance.onend = () => next(index + 1);
    utterance.onerror = () => {
      if (reading !== session) return;
      stopReading();
      toast('无法朗读，请检查系统语音设置。');
    };
    window.speechSynthesis.speak(utterance);
  };
  next(0);
}

function hideUsageTooltip() {
  if (!usageAnchor) return;
  usageAnchor.removeAttribute('aria-describedby');
  usageAnchor = null;
  usageTooltip.hidePopover();
}

function showTurnUsage(control) {
  if (usageAnchor === control || dialog.open) return;
  const turn = chat?.turns.find(item => item.id === control.closest('.turn-answer')?.dataset.turnId);
  if (!turn) return;
  hideUsageTooltip();
  const usage = turn.result.usage;
  const format = value => Number.isSafeInteger(value) ? `${value.toLocaleString('zh-CN')} Token` : '接口未返回';
  const price = usage?.price;
  const amount = price ? escape(new Intl.NumberFormat('zh-CN', { style: 'currency', currency: price.currency,
    maximumFractionDigits: 8 }).format(price.amount)) : '';
  const body = !usage ? '<p>这条历史回答没有用量记录。</p>' : !usage.calls ? '<p>0 Token · 无模型费用</p>' :
    `<dl class="turn-usage"><dt>输入</dt><dd>${format(usage.inputTokens)}</dd><dt>输出</dt><dd>${format(usage.outputTokens)}</dd>
      <dt>合计</dt><dd>${format(usage.totalTokens)}</dd><dt>价格</dt><dd>${amount || '服务商未提供价格'}${price?.estimated ? '（估算）' : ''}</dd></dl>
      ${usage.reportedCalls < usage.calls ? `<p class="muted">${usage.reportedCalls} / ${usage.calls} 次调用返回了用量。</p>` : ''}`;
  usageTooltip.innerHTML = `<strong>本轮消耗额度</strong>${body}`;
  usageAnchor = control;
  control.setAttribute('aria-describedby', usageTooltip.id);
  usageTooltip.showPopover();
  const bounds = control.getBoundingClientRect();
  const width = usageTooltip.offsetWidth;
  const height = usageTooltip.offsetHeight;
  usageTooltip.style.left = `${Math.max(8, Math.min(bounds.left, document.documentElement.clientWidth - width - 8))}px`;
  usageTooltip.style.top = `${bounds.top >= height + 16 ? bounds.top - height - 8 : Math.max(8, Math.min(bounds.bottom + 8, innerHeight - height - 8))}px`;
}

function evidenceTurn() {
  return evidenceTurnId ? chat?.turns.find(turn => turn.id === evidenceTurnId) : chat?.turns.at(-1);
}

function readerCitations() {
  return (evidenceTurnId ? evidenceTurn()?.result : result)?.citations || [];
}

function evidenceTurnKey() {
  return `llm-wiki.evidence-turn.${chat?.id}`;
}

function setEvidenceTurn(id) {
  evidenceTurnId = id;
  if (!chat) return;
  if (id) sessionStorage.setItem(evidenceTurnKey(), id);
  else sessionStorage.removeItem(evidenceTurnKey());
}

function evidencePanel() {
  const citations = readerCitations();
  if (!citations.length) return '<p class="evidence-empty muted">暂无引用资料</p>';
  return `<div class="evidence-list">${[...citations].sort((a, b) => a.number - b.number).map(item => {
    const active = expandedEvidence.has(item.number);
    return `<section class="citation-card${active ? ' selected' : ''}"><div class="citation-card-head">
      <button type="button" class="citation-preview-button" data-evidence-tab="${item.number}" aria-expanded="${active}"><span>[${item.number}]</span> <span>${escape(item.title)}</span></button>
      ${item.excerpt ? copyButton(`复制引用 ${item.number}`, item.excerpt, true) : ''}
      <button type="button" class="icon-button" data-action="open-citation-window" data-number="${item.number}" title="放大引用" aria-label="放大引用 ${item.number}">${icon('expand')}</button></div>
      ${active ? `<div class="evidence-selected">${answerEvidence(item, false)}</div>` : ''}</section>`;
  }).join('')}</div>`;
}

function evidenceKey() {
  const turn = evidenceTurn();
  return turn ? `llm-wiki.evidence.${turn.revision || turn.id}` : '';
}

function restoreEvidence() {
  expandedEvidence.clear();
  const saved = sessionStorage.getItem(evidenceKey());
  if (!saved) return;
  const available = new Set(readerCitations().map(item => item.number));
  for (const number of saved.split(',').map(Number)) {
    if (available.has(number)) expandedEvidence.add(number);
  }
}

function inspectEvidence(number, { reveal = false, toggle = false, turnId } = {}) {
  if (turnId !== undefined) {
    const latest = chat?.turns.at(-1)?.id;
    const id = turnId === latest && result ? null : turnId;
    if (evidenceTurnId !== id) {
      setEvidenceTurn(id);
      restoreEvidence();
    }
  }
  const citations = readerCitations();
  if (!citations.length) return;
  const mobile = matchMedia('(max-width: 1050px)').matches;
  if (number !== null && citations.some(item => item.number === number)) {
    if (toggle && expandedEvidence.has(number)) expandedEvidence.delete(number);
    else expandedEvidence.add(number);
    const key = evidenceKey();
    if (key) {
      if (!expandedEvidence.size) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, [...expandedEvidence].join(','));
    }
  }
  if (reveal && !mobile) setCitationCollapsed(false);
  const rail = main.querySelector('#answer-sources');
  main.querySelector('[data-evidence-count]').textContent = `${citations.length} 段`;
  const desktop = main.querySelector('#answer-sources .evidence-panel-body');
  const desktopScroll = rail.scrollTop;
  desktop.innerHTML = evidencePanel();
  rail.scrollTop = desktopScroll;
  hydrateEvidence(desktop);
  if (reveal && mobile && !dialog.open) {
    showEvidenceDialog();
  } else if (dialog.open && openDialog === 'evidence') {
    const dialogScroll = dialog.scrollTop;
    const body = dialog.querySelector('.evidence-panel-body');
    body.innerHTML = evidencePanel();
    dialog.scrollTop = dialogScroll;
    hydrateEvidence(body);
  }
  const panel = dialog.open && openDialog === 'evidence' ? dialog : rail;
  const target = number ?? expandedEvidence.values().next().value ?? null;
  const control = target === null ? null : panel.querySelector(`[data-evidence-tab="${target}"]`);
  if (control && reveal && expandedEvidence.has(target)) {
    const card = control.closest('.citation-card');
    panel.scrollTop += card.getBoundingClientRect().top - panel.getBoundingClientRect().top - panel.clientTop - 8;
  }
  control?.focus({ preventScroll: true });
}

function setCitationCollapsed(value) {
  if (citationsCollapsed === value) return;
  citationsCollapsed = value;
  localStorage.setItem(citationCollapseKey, String(value));
  const layout = main.querySelector('.answer-layout[data-citation-layout]');
  layout?.toggleAttribute('data-citations-collapsed', value);
  const control = layout?.querySelector('[data-action="toggle-citations"]');
  if (control) {
    const label = value ? '展开引用栏' : '收起引用栏';
    control.setAttribute('aria-expanded', String(!value));
    control.setAttribute('aria-label', label);
    control.title = label;
  }
}

function setAnswerRatio(divider, ratio, persist = false) {
  const layout = divider.parentElement;
  const width = layout.clientWidth - divider.offsetWidth;
  if (width <= 0) return;
  const minPane = parseFloat(getComputedStyle(layout).getPropertyValue('--comparison-min'));
  const minimum = Math.min(.5, Math.max(.25, minPane / width));
  answerRatio = Math.max(minimum, Math.min(1 - minimum, ratio));
  document.documentElement.style.setProperty('--answer-ratio', String(answerRatio));
  divider.setAttribute('aria-valuenow', String(Math.round(answerRatio * 100)));
  if (persist) localStorage.setItem(answerRatioKey, String(answerRatio));
}

main.addEventListener('pointerdown', event => {
  const divider = event.target.closest('.answer-divider');
  if (!divider || event.button !== 0) return;
  event.preventDefault();
  divider.focus({ preventScroll: true });
  const drag = move => {
    const layout = divider.parentElement.getBoundingClientRect();
    setAnswerRatio(divider, (move.clientX - layout.left - divider.offsetWidth / 2) / (layout.width - divider.offsetWidth));
  };
  const stop = () => {
    divider.removeEventListener('pointermove', drag);
    divider.parentElement?.removeAttribute('data-resizing');
    localStorage.setItem(answerRatioKey, String(answerRatio));
  };
  divider.parentElement.setAttribute('data-resizing', '');
  divider.setPointerCapture(event.pointerId);
  divider.addEventListener('pointermove', drag);
  divider.addEventListener('lostpointercapture', stop, { once: true });
});

main.addEventListener('keydown', event => {
  const divider = event.target.closest('.answer-divider');
  if (!divider || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const offsets = { ArrowLeft: answerRatio - .04, ArrowRight: answerRatio + .04, Home: .25, End: .75 };
  setAnswerRatio(divider, offsets[event.key], true);
});

main.addEventListener('dblclick', event => {
  const divider = event.target.closest('.answer-divider');
  if (divider) setAnswerRatio(divider, .5, true);
});

function showEvidenceDialog() {
  openDialog = 'evidence';
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">引用资料</h2>${button('关闭', 'close', 'close')}</div><div class="dialog-body evidence-panel-body">${evidencePanel()}</div>`;
  if (dialog.open) dialog.querySelector('[data-action="close"]').focus();
  else dialog.showModal();
  hydrateEvidence(dialog);
}

function placeCitationWindow(pane, { x, y, width, height }) {
  const availableWidth = document.documentElement.clientWidth - 16;
  const availableHeight = innerHeight - 16;
  width = Math.min(width, availableWidth);
  height = Math.min(height, availableHeight);
  pane.style.setProperty('--window-left', `${Math.max(8, Math.min(x, availableWidth + 8 - width))}px`);
  pane.style.setProperty('--window-top', `${Math.max(8, Math.min(y, availableHeight + 8 - height))}px`);
  pane.style.width = `${width}px`;
  pane.style.height = `${height}px`;
}

function maximizeCitationWindow(pane) {
  placeCitationWindow(pane, { x: 8, y: 8, width: document.documentElement.clientWidth, height: innerHeight });
}

function openCitationWindow(number, opener) {
  const item = readerCitations().find(citation => citation.number === number);
  if (!item) return;
  if (dialog.open && openDialog === 'evidence') dialog.close();
  const turn = evidenceTurn();
  const revision = turn?.revision || turn?.id || '';
  const existing = [...citationWindows.children].find(pane => pane.dataset.citationWindow === String(number) && pane.dataset.citationRevision === revision);
  if (existing) {
    existing.querySelector('.citation-drag').focus({ preventScroll: true });
    return;
  }

  const pane = document.createElement('section');
  const headingId = `citation-window-title-${++citationWindowSequence}`;
  pane.className = 'citation-window';
  pane.dataset.citationWindow = number;
  pane.dataset.citationRevision = revision;
  pane.setAttribute('aria-labelledby', headingId);
  pane.innerHTML = `<div class="citation-window-head">
    <h2 id="${headingId}" class="citation-drag" tabindex="0" title="拖动标题移动窗口，也可用方向键移动">[${number}] ${escape(item.title)}</h2>
    <div class="citation-window-actions">${item.excerpt ? copyButton(`复制引用 ${number}`, item.excerpt, true) : ''}
      <button type="button" class="icon-button" data-action="open-citation-list" title="引用列表" aria-label="引用列表">${icon('book')}</button>
      ${button('最大化', 'maximize-citation-window', 'expand')}${button('关闭', 'close-citation-window', 'close')}</div></div>
    <div class="citation-window-body" tabindex="0" role="region" aria-label="引用原文">${answerEvidence(item, false)}</div>`;
  const windows = Array.from(citationWindows.children);
  citationWindows.append(pane);
  hydrateEvidence(pane);
  const viewportWidth = document.documentElement.clientWidth;
  const width = viewportWidth < 700 ? viewportWidth - 16 : Math.min(1040, viewportWidth * .78);
  const height = Math.min(780, innerHeight * .78);
  placeCitationWindow(pane, { x: (viewportWidth - width) / 2 + windows.length * 28,
    y: (innerHeight - height) / 2 + windows.length * 24, width, height });
  if (windows.length === 1 && viewportWidth >= 1000 && !windows[0].hasAttribute('data-positioned')) {
    const half = (viewportWidth - 36) / 2;
    const y = (innerHeight - height) / 2;
    placeCitationWindow(windows[0], { x: 12, y, width: half, height });
    placeCitationWindow(pane, { x: half + 24, y, width: half, height });
  }

  const raise = () => { pane.style.zIndex = String(++citationWindowOrder); };
  pane.addEventListener('pointerdown', raise);
  pane.addEventListener('focusin', raise);
  const handle = pane.querySelector('.citation-drag');
  let drag;
  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pane.hasAttribute('data-maximized')) return;
    event.preventDefault();
    handle.focus({ preventScroll: true });
    drag = { frame: pane.getBoundingClientRect(), x: event.clientX, y: event.clientY };
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', event => {
    if (!drag) return;
    const { frame, x, y } = drag;
    pane.setAttribute('data-positioned', '');
    placeCitationWindow(pane, { x: frame.x + event.clientX - x, y: frame.y + event.clientY - y,
      width: frame.width, height: frame.height });
  });
  handle.addEventListener('lostpointercapture', () => { drag = null; });
  handle.addEventListener('keydown', event => {
    const movement = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -24], ArrowDown: [0, 24] }[event.key];
    if (!movement || pane.hasAttribute('data-maximized')) return;
    event.preventDefault();
    const { x, y, width, height } = pane.getBoundingClientRect();
    pane.setAttribute('data-positioned', '');
    placeCitationWindow(pane, { x: x + movement[0], y: y + movement[1], width, height });
  });
  const resize = pane.querySelector('[data-action="maximize-citation-window"]');
  let restoredFrame;
  resize.addEventListener('click', () => {
    const maximized = pane.toggleAttribute('data-maximized');
    pane.setAttribute('data-positioned', '');
    if (maximized) {
      restoredFrame = pane.getBoundingClientRect();
      maximizeCitationWindow(pane);
    } else placeCitationWindow(pane, restoredFrame);
    resize.innerHTML = `${icon('expand')}${maximized ? '还原' : '最大化'}`;
  });
  const close = () => {
    pane.remove();
    if (opener.isConnected && opener.getClientRects().length) opener.focus({ preventScroll: true });
    else main.focus({ preventScroll: true });
  };
  pane.querySelector('[data-action="close-citation-window"]').addEventListener('click', close);
  pane.addEventListener('keydown', event => { if (event.key === 'Escape' && !dialog.open) close(); });
  handle.focus({ preventScroll: true });
}

function citationTranslation(data) {
  return `<h3>中文译文</h3>${data.translations.map(block => markdown(block, false)).join('')}`;
}

const languagePair = { sourceLanguage: 'en', targetLanguage: 'zh' };
let packState = 'checking';
let packProgress = null;
let localTranslator;

function packControls() {
  if (packState === 'ready') return '<strong class="model-success">已就绪 · 可本地翻译</strong>';
  if (packState === 'checking') return '正在检查语言包…';
  if (packState === 'unsupported') return '当前浏览器或设备不支持本地英译中，可改用模型翻译。';
  if (packState === 'downloading') return `<div class="pack-progress">
    <progress aria-label="语言包下载进度" max="100" ${packProgress === null ? '' : `value="${packProgress}"`}></progress>
    <span>${packProgress === null ? '正在准备下载…' : packProgress === 100 ? '正在初始化…' : packProgress + '%'}</span></div>`;
  const failed = packState === 'failed';
  return `${failed ? '<span class="form-error">下载失败，请检查网络和设备存储空间。</span>' : ''}
    ${button(failed ? '重试下载' : '下载语言包', 'download-language', 'download')}`;
}

function packPanel() {
  const manager = 'chrome://on-device-translation-internals/';
  return `<section class="panel notes language-pack">
    <h2>本地翻译 · 英译中</h2>
    <p>可选。语言包由浏览器管理，译文在本机生成，无需 API Key。下载时可以浏览本站其他页面，请保持此标签页打开。</p>
    <div data-pack-controls>${packControls()}</div>
    <details class="pack-removal">
      <summary>卸载语言包</summary>
      <p>语言包由浏览器共享。卸载会影响同一浏览器中使用该语言包的其他网站。网页无法代你删除文件。</p>
      <ol>
        <li>在 Chrome 新标签页的地址栏粘贴下方地址并打开。</li>
        <li>找到 <strong>en - zh</strong>，点击 <strong>Uninstall（卸载）</strong>。显示 Not installed 即已卸载。</li>
        <li>返回本站后会自动检查状态。其他浏览器请使用各自的语言包管理功能。</li>
      </ol>
      <code>${manager}</code>
      <div>${copyButton('复制管理地址', manager)} ${button('重新检查状态', 'check-language', '')}</div>
    </details>
    ${result ? '<a class="text-link" href="#ask">返回引用资料</a>' : ''}
  </section>`;
}

function localTranslationControl(excerpt) {
  if (packState === 'ready') return `<button type="button" class="button secondary" data-action="translate-citation" data-local="true" data-excerpt="${escape(excerpt)}" ${translatedCitations.has(excerpt) ? 'disabled' : ''}>本地翻译（英译中）</button>`;
  if (packState === 'downloading') return '<small role="status">等待语言包下载中…</small>';
  if (state.model) return '';
  if (packState === 'checking') return '<small>正在检查语言包…</small>';
  return `<small>翻译功能不可用 · ${packState === 'unsupported' ? '浏览器不支持本地翻译' : packState === 'failed' ? '语言包下载失败' : '未下载语言包'}</small> <a class="text-link" href="#models">模型设置</a>`;
}

function syncPack(next) {
  if (packState === next) return;
  if (packState === 'ready' && next !== 'ready') {
    for (const [excerpt, entry] of translatedCitations) {
      if (entry.local && entry.data) translatedCitations.delete(excerpt);
    }
  }
  packState = next;
  const panel = document.querySelector('[data-pack-controls]');
  if (panel) panel.innerHTML = packControls();
  for (const slot of document.querySelectorAll('[data-local-excerpt]')) {
    const excerpt = slot.dataset.localExcerpt;
    slot.innerHTML = translatedCitations.get(excerpt)?.data ? '' : localTranslationControl(excerpt);
  }
}

function releaseTranslator() {
  localTranslator?.destroy?.();
  localTranslator = undefined;
}

document.addEventListener('toggle', event => {
  if (event.target.matches?.('.pack-removal[open]')) releaseTranslator();
}, true);

async function checkLanguagePack() {
  if (packState === 'downloading') return;
  const previous = localTranslator;
  try {
    if (!globalThis.Translator?.create || !globalThis.Translator?.availability) return syncPack('unsupported');
    const status = await Translator.availability(languagePair);
    if (packState === 'downloading' || previous !== localTranslator) return;
    if (status !== 'available' && packState === 'ready') {
      releaseTranslator();
      toast('本地语言包已不可用，引用资料状态已更新。');
    }
    syncPack(status === 'available' ? 'ready' : status === 'unavailable' ? 'unsupported' : 'missing');
  } catch {
    syncPack('unsupported');
  }
}

async function downloadLanguagePack() {
  if (!['missing', 'failed'].includes(packState)) return;
  packProgress = null;
  syncPack('downloading');
  try {
    localTranslator = await Translator.create({
      ...languagePair,
      monitor(events) {
        events.addEventListener('downloadprogress', event => {
          if (packState !== 'downloading' || !Number.isFinite(event.loaded)) return;
          const percent = Math.min(100, Math.floor(event.loaded * 100));
          if (percent === packProgress) return;
          packProgress = percent;
          const panel = document.querySelector('[data-pack-controls]');
          if (panel) panel.innerHTML = packControls();
        });
      }
    });
    syncPack('ready');
    toast('英中语言包已就绪，可以在引用资料中使用本地翻译了。');
  } catch {
    syncPack('failed');
    toast('语言包下载失败，可在模型设置中重试。');
  }
}

void checkLanguagePack();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && packState !== 'failed') void checkLanguagePack();
});

async function translateOnDevice(excerpt) {
  try {
    if (!localTranslator) {
      await checkLanguagePack();
      if (packState !== 'ready') throw new Error();
      localTranslator = await Translator.create(languagePair);
    }
    const translator = localTranslator;
    const translations = [];
    for (const block of excerpt.split(/\n\s*\n/)) {
      if (!block.trim()) continue;
      const parts = block.match(/[\s\S]{1,800}(?:\s|$)|[\s\S]{1,800}/gu);
      const lines = [];
      for (const part of parts) {
        lines.push(/[A-Za-z]/.test(part) ? await translator.translate(part) : part);
      }
      translations.push(lines.join(' '));
    }
    return { translations };
  } catch {
    throw new Error('浏览器本地英译中失败，请检查语言包下载或接入模型后重试。');
  }
}

async function translateCitation(control) {
  const excerpt = control.dataset.excerpt;
  if (!excerpt || translatedCitations.has(excerpt)) return;
  const local = control.dataset.local === 'true';
  const entry = { local, status: local ? '正在本地翻译…' : '正在翻译引用…' };
  translatedCitations.set(excerpt, entry);
  function updateCards(error) {
    for (const button of document.querySelectorAll('[data-action="translate-citation"]')) {
      if (button.dataset.excerpt !== excerpt) continue;
      const target = button.closest('.evidence').querySelector('.citation-translation');
      target.hidden = false;
      if (entry.data) target.innerHTML = citationTranslation(entry.data);
      else target.textContent = error || entry.status;
      button.hidden = Boolean(entry.data);
      button.disabled = !error;
      if (error) button.textContent = button.dataset.local ? '重试本地翻译' : '重试模型翻译';
    }
  }
  updateCards();
  try {
    entry.data = local ? await translateOnDevice(excerpt) : await api('citations/translate', { excerpt });
    if (translatedCitations.get(excerpt) === entry) updateCards();
  } catch (error) {
    if (translatedCitations.get(excerpt) !== entry) return;
    translatedCitations.delete(excerpt);
    updateCards(error.message);
  }
}
function reportAnswerButton(disabled = false) {
  return state.role !== 'viewer' ? `<button type="button" class="button secondary" data-action="report-answer" ${disabled ? 'disabled' : ''}>${icon('flag')} 报告漏答、错答或引用问题</button>` : '';
}

function answerWorkspace(content) {
  const citationCount = readerCitations().length;
  const collapseLabel = citationsCollapsed ? '展开引用栏' : '收起引用栏';
  return `<div class="answer-layout" data-citation-layout ${citationsCollapsed ? 'data-citations-collapsed' : ''}>
    <div class="chat-content chat-thread">${content}
      ${!citationCount ? '<p class="mobile-evidence-empty muted">暂无引用资料</p>' : ''}</div>
    <div class="answer-divider" role="separator" aria-label="调整回答与引用区宽度" aria-controls="answer-sources"
      aria-orientation="vertical" aria-valuemin="25" aria-valuemax="75" aria-valuenow="${Math.round(answerRatio * 100)}" tabindex="0"
      title="拖动调整宽度，双击恢复等宽"></div>
    <aside class="answer-sidebar" aria-label="引用与反馈"><header class="answer-sidebar-tools"><div class="answer-inspector-title"><h2 id="evidence-title">引用资料</h2><span data-evidence-count>${citationCount} 段</span></div><div class="answer-inspector-actions">${reportAnswerButton(!result)}
      <button type="button" class="icon-button citation-collapse" data-action="toggle-citations" aria-controls="answer-sources"
        aria-expanded="${!citationsCollapsed}" aria-label="${collapseLabel}" title="${collapseLabel}">${icon('sidebar')}</button></div></header>
      <section id="answer-sources" class="panel answer-sources" aria-labelledby="evidence-title">
        <div class="evidence-panel-body">${evidencePanel()}</div></section></aside></div>`;
}

function ask() {
  if (queryJob && !queryJob.data.replaceTurnId) {
    return answerWorkspace(`<h1 class="sr-only">知识问答</h1>${conversationTools()}${turnQuestion(queryJob.data.question)}
      <section id="query-progress" class="query-progress panel"><span class="query-spinner" aria-hidden="true"></span><div role="status"><h2></h2><p class="query-progress-detail"></p></div><span id="query-elapsed" aria-hidden="true"></span>${button('重新查询', 'retry-query', 'arrow')}</section>
      <section id="query-early-sources" class="query-early-sources">${pendingPassages(queryJob.preview)}</section>
      ${queryJob.error ? askForm(queryJob.data.question, queryJob.data.mode) : ''}`);
  }
  if (!result) return answerWorkspace(`${conversationTools()}${queryStart()}`);

  const { grounding, related, citations } = result;
  const turn = chat?.turns.at(-1);
  const general = result.scope === 'general';
  const offerGeneral = state.model && !general &&
    (!citations.length || result.method === 'model' && !result.answer || grounding?.partial);
  const method = result.modelCalled ? escape(result.modelName || 'LLM') : '本地证据检索';
  const count = new Set(citations.map(item => item.id)).size;
  const checked = grounding?.supported ? '已通过模型二次核验' : grounding?.partial ? '已保留依据充分的部分' : '二次核验未通过';
  const issues = grounding?.issues.map(issue => `<li>${escape(issue)}</li>`).join('') || '';
  const relatedLinks = related.map(page => `<a class="text-link" href="#page/${page.id}">${icon('book')} ${escape(page.title)}</a>`).join('');
  const metadata = general ? method : `${method} · ${count} 份资料${querySettings.asOf ? ` · 截至 ${escape(querySettings.asOf)}` : ''}`;
  return answerWorkspace(`<h1 class="sr-only">知识问答</h1>${conversationTools()}${turnQuestion(result.question, turn)}
    ${state.role !== 'viewer' ? `<div class="mobile-answer-feedback">${reportAnswerButton()}</div>` : ''}
    <article class="answer-panel turn-answer" ${turn ? `data-turn-id="${turn.id}"` : ''} aria-label="${general ? '通用知识回答' : result.modelCalled ? '模型回答' : '检索到的证据'}">
    ${general ? badge('模型通用知识') : ''}
    <div class="prose answer-body turn-reading">${answerBody(result)}</div>
    ${turnActions(result, turn)}
    ${offerGeneral ? button('用通用知识回答', 'answer-general', 'spark') : ''}
    <div class="panel-head answer-actions"><p>${metadata}</p>
    ${!general && result.answer && citations.length && state.role !== 'viewer' ? button('保存为综合页', 'save-answer', 'book') : ''}</div>
    ${grounding ? `<details class="answer-check"><summary>${icon('check')}${checked}</summary>${issues ? `<ul>${issues}</ul>` : '<p>已对照本轮引用核对回答。</p>'}</details>` : ''}
    ${citations.length ? button(`查看引用（${citations.length}）`, 'view-evidence', 'link', 'mobile-evidence') : ''}
    ${relatedLinks ? `<details class="related"><summary>相关综合页</summary>${relatedLinks}</details>` : ''}</article>
    ${askForm()}`);
}

function showAnswerFeedback() {
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">报告漏答、错答或引用问题</h2>${button('关闭', 'close', 'close')}</div>
    <form id="answer-feedback-form" class="dialog-body"><label>问题说明<textarea name="issue" rows="4" maxlength="3000" required autofocus></textarea></label>
    <p class="form-error" role="alert" hidden></p><div class="form-footer">${button('取消', 'close', '')}<button type="submit" class="button primary">提交待办</button></div></form>`;
  dialog.showModal();
}

function answerEvidence(item, heading = true) {
  const position = pdfPosition(item.passage) || '原文摘录';
  const excerpt = item.excerpt || '';
  const passageId = item.passage?.id;
  const excerptData = passageId ? ` data-excerpt-passage="${escape(passageId)}" data-original-excerpt="${escape(excerpt)}"` : '';
  const entry = translatedCitations.get(excerpt);
  const translated = entry?.data;
  const modelButton = state.model
    ? `<button type="button" class="button secondary" data-action="translate-citation" data-excerpt="${escape(excerpt)}" title="将此摘录发送给已接入的模型" ${entry ? 'disabled' : ''}>翻译为中文</button>`
    : '';
  const translation = !excerpt.trim() || translated ? '' : `${modelButton}<span data-local-excerpt="${escape(excerpt)}">${localTranslationControl(excerpt)}</span>`;
  return `<section class="evidence">${heading ? `<a class="text-link evidence-title" href="#source/${item.id}">${icon('file')} [${item.number}] ${escape(item.title)}</a>` : ''}
    <p class="evidence-position">${position}</p><div class="evidence-excerpt"${excerptData}>${evidenceMarkdown(excerpt, item.id)}</div>
    <section class="citation-translation prose" aria-live="polite" ${entry ? '' : 'hidden'}>${translated ? citationTranslation(translated) : entry?.status || ''}</section>
    ${item.graphPath?.length ? `<p class="muted">关联主题 · ${item.graphPath.map(edge => escape(edge.topic)).join(' → ')}</p>` : ''}
    ${item.entityPath?.length ? `<p class="muted">实体关系 · ${item.entityPath.map(edge => [edge.from, edge.relation, edge.to].map(escape).join(' → ')).join('；')}</p>` : ''}
    <div class="evidence-links">${item.passage ? `<a class="text-link passage-link" href="#passage/${item.passage.id}${chat ? '/' + encodeURIComponent(chat.id) : ''}">打开引用段落 ${icon('arrow')}</a>` : `<a class="text-link" href="#source/${item.id}">打开资料 ${icon('arrow')}</a>`}
    ${item.pageId ? `<a class="text-link" href="#page/${item.pageId}">查看知识页</a>` : ''}${translation}
    ${heading && excerpt ? copyButton(`复制引用 ${item.number}`, excerpt) : ''}</div></section>`;
}

function hydrateEvidence(root) {
  for (const node of root.querySelectorAll('[data-excerpt-passage]')) {
    if (node.closest('details:not([open])')) continue;
    const id = node.dataset.excerptPassage;
    delete node.dataset.excerptPassage;
    if (!excerptDisplays.has(id)) {
      excerptDisplays.set(id, api(`passages/${encodeURIComponent(id)}`).catch(() => {
        excerptDisplays.delete(id);
      }));
    }
    void excerptDisplays.get(id).then(part => {
      if (!node.isConnected || part?.displayText === undefined) return;
      if (part.text.replace(/\r\n?/g, '\n') === node.dataset.originalExcerpt) node.innerHTML = evidenceMarkdown(part.displayText, part.sourceId);
    });
  }
}

main.addEventListener('toggle', event => {
  if (event.target.matches('.history-citations[open]')) hydrateEvidence(event.target);
  if (event.target.matches('.query-options') && !queryJob) saveQuestionDraft(event.target.closest('form'));
}, true);

function pdfPosition(part) {
  if (!part?.page) return '';
  const region = { table: ' · 表格', column: ' · 正文栏', body: ' · 正文区域', figure: ' · 图形', formula: ' · 公式' }[part.region?.type] || '';
  return `PDF 第 ${part.page} 页${region}`;
}

function passageView(part, returnChat) {
  const source = state.sources.find(item => item.id === part.sourceId);
  const position = pdfPosition(part) || `字符 ${part.start + 1}–${part.end}`;
  const preview = part.previewAvailable ?
    `<figure class="passage-preview"><img src="/api/passages/${part.id}/preview" alt="${position}的原文截图"><figcaption>${position}的原文截图</figcaption></figure>` : '';
  const fromChat = /^[a-f0-9-]{36}$/.test(returnChat || '');
  const back = fromChat ? `<a class="text-link" href="#ask" data-action="return-chat" data-return-chat="${returnChat}">${icon('back')} 返回会话</a>` : '';
  return `<div class="passage-nav back">${back}<a class="text-link" href="#source/${part.sourceId}">${fromChat ? icon('file') : icon('back')} 打开资料原件</a></div>${heading('引用段落', `${escape(source?.title || '来源资料')} · ${position}${part.kind === 'notes' ? ' · 归档笔记' : ''}`)}<article class="panel prose">${evidenceMarkdown(part.displayText ?? part.text, part.sourceId)}${preview}</article>`;
}

function folderChanges(plan) {
  if (!plan) return '';
  const states = { add: '新增', update: '修改', remove: '移除', restore: '重新加入' };
  return `${plan.pending.length ? `<p>队列中有 ${plan.pending.length} 项来源目录任务。可在下方查看进度或重试。</p>` : ''}
    ${plan.warnings.length ? `<ul>${plan.warnings.map(item => `<li>${escape(item.path)} · ${escape(item.reason)}</li>`).join('')}</ul>` : ''}
    ${!plan.changes.length ? '<p>没有待确认的目录变更。</p>' : `<form id="folder-form" class="form-grid" data-token="${escape(plan.token)}">
      <fieldset class="folder-changes"><legend>选择要同步的变更</legend>
      ${plan.changes.map(item => `<label class="check-label"><input type="checkbox" name="paths" value="${escape(item.path)}"> <span>${states[item.action]} · ${escape(item.path)}</span></label>`).join('')}</fieldset>
      <label>整理方式 ${compileModeSelect('local')}</label><button class="button primary" type="submit">确认同步所选文件</button><p class="form-error" role="alert" hidden></p>
    </form>`}`;
}

const operationPhases = { queued: '排队', running: '处理中', extract: '提取内容', compile: '整理知识', embed: '建立向量索引', done: '已入库', failed: '失败', cancelled: '已取消' };

function importsView({ jobs, folderEnabled = false, layoutEnabled = false, connectors = [] }) {
  const parser = '<label>PDF 解析<select name="engine"><option value="">快速解析</option><option value="layout">深度版面、表格与 OCR</option><option value="layout-formula">深度解析并转写公式</option><option value="layout-chart">深度解析并提取图表读数</option><option value="layout-figure">深度解析并描述插图</option></select></label>';
  return `${heading('批量导入', '每批最多 10 个文件，总计 30 MB。支持 PDF、图片 OCR、Office、CSV 和文本。')}
    <form id="batch-form" class="panel notes"><label>选择文件<input id="batch-files" type="file" multiple required accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.markdown,.csv,.docx,.xlsx,.pptx"></label><label>共同主题<input name="tags" placeholder="用逗号分隔"></label><label>整理方式 ${compileModeSelect()}</label>${layoutEnabled ? parser : ''}<button class="button primary" type="submit">加入队列</button><p class="form-error" role="alert" hidden></p></form>
    <details class="panel notes ops-form"><summary>导入公开网页</summary><form id="web-form" class="form-grid"><label>网页标题<input name="title" maxlength="120" required></label><label>网页最终地址<input name="url" type="url" maxlength="2000" placeholder="https://" required></label><label>整理方式 ${compileModeSelect()}</label><button class="button secondary" type="submit">下载并整理</button><p class="form-error" role="alert" hidden></p></form></details>
    ${folderEnabled ? `<section class="panel notes ops-form"><div class="panel-head"><h2>来源目录同步</h2>${button('预览目录变更', 'preview-folder', 'folder')}</div>
      <p>同步修改会发布新版。移除只停止使用当前版本，旧引用仍然可打开。</p>
      <p id="folder-error" class="form-error" role="alert" hidden></p><div id="folder-changes"></div></section>` : ''}
    ${connectors.length ? `<section class="panel notes"><h2>外部来源与同步记录</h2><form id="connector-form" class="form-grid"><label>数据源<select name="id">${connectors.map(item => `<option value="${escape(item.id)}">${escape(item.title)}</option>`).join('')}</select></label><button class="button primary" type="submit">同步所选来源</button><p class="form-error" role="alert" hidden></p></form>
      ${connectors.map(item => `<details class="knowledge-details"><summary>${escape(item.title)} · ${item.running ? '正在同步' : item.history[0] ? (item.history[0].state === 'done' ? '已获取' : '同步失败') : '等待首次同步'}</summary><ul class="review-list">${item.history.map(event => `<li>${date(event.at, true)} · ${event.state === 'done' ? `获取 ${event.records} 条` : escape(event.error)}</li>`).join('')}</ul></details>`).join('')}</section>` : ''}
    <section class="panel collection ops-panel"><div class="panel-head"><h2>处理任务</h2>${button('刷新', 'refresh-ops', 'clock')}</div><div class="list">${jobs.map(job => `<div class="list-row"><div class="row-text"><strong>${escape(job.filename)}</strong><small>${escape(job.error || operationPhases[job.phase || job.state])}</small>${job.history?.length ? `<details><summary>处理记录</summary><ul>${job.history.map(event => `<li>${date(event.created, true)} · ${operationPhases[event.phase]}</li>`).join('')}</ul></details>` : ''}</div>${job.sourceId ? `<a class="text-link" href="#source/${job.sourceId}">打开资料</a>` : ''}${['failed','cancelled'].includes(job.state) ? `<button type="button" class="button secondary" data-retry-import="${job.id}">重试</button>` : ''}${!job.sourceId && ['queued','running'].includes(job.state) ? `<button type="button" class="button secondary" data-cancel-import="${job.id}">取消</button>` : ''}</div>`).join('') || '<p class="prose">暂无导入任务。</p>'}</div></section>`;
}

function revisionsView({ jobs, drafts }) {
  const status = { queued: '待生成', running: '正在核对新版', done: '核对完成', failed: '生成失败', pending: '待审阅', approved: '已批准', rejected: '已驳回' };
  return `${heading('版本修订', '', !state.role || state.role === 'admin' ? button('运行待处理任务', 'run-revisions', 'clock') : '')}
    <section class="panel notes"><h2>新版核对任务</h2><div class="list">${jobs.map(job => `<div class="list-row"><span class="row-text"><strong>${escape(job.new_title)}</strong><small>${status[job.state]} · 来自 ${escape(job.old_title)} ${escape(job.error)}</small></span>${['done','failed'].includes(job.state) && state.role !== 'viewer' ? `<button type="button" class="button secondary" data-revision-retry="${job.new_source}" data-old="${job.old_source}">${job.state === 'failed' ? '重试' : '重新核对'}</button>` : ''}</div>`).join('') || '<p>将一份资料标为旧资料的新版后，这里会出现修订任务。</p>'}</div></section>
    <section class="revision-list">${drafts.map(draft => {
      const target = draft.kind === 'fact' ? 'entry' : 'page';
      return `<article class="panel revision-card"><div class="panel-head"><h2>${escape(draft.target_title || draft.new_title)}</h2>${badge(status[draft.state], draft.state === 'approved' ? 'mint' : '')}</div>
        <p>${escape(draft.reason)}</p><div class="revision-comparison"><div><h3>旧内容</h3>${markdown(draft.prior, false) || '<p>原主题没有正文。</p>'}</div><div><h3>建议修订</h3>${markdown(draft.proposed, false)}</div></div>
        <blockquote>${escape(draft.quote)}</blockquote><div class="form-footer"><a class="text-link" href="#passage/${draft.passage_id}">查看新版原文</a>
        ${draft.state === 'pending' && state.role !== 'viewer' ? `<button type="button" class="button secondary" data-revision="${draft.id}" data-decision="rejected">驳回</button><button type="button" class="button primary" data-revision="${draft.id}" data-decision="approved">批准修订</button>` : ''}
        ${draft.published ? `<a class="text-link" href="#${target}/${draft.published}">查看发布结果</a>` : ''}</div></article>`;
    }).join('')}</section>`;
}

function overviewView({ groups }) {
  return `${heading('知识全览')}
    <div class="overview-grid">${groups.map(group => `<article class="panel notes"><h2>${escape(group.title)}</h2><p class="muted">${group.topics.length} 个主题 · ${group.sources.length} 份资料</p>
      <ul>${group.topics.map(topic => `<li><a class="text-link" href="#page/${topic.id}">${escape(topic.title)}</a></li>`).join('')}</ul>
      ${group.bridges?.length ? `<details><summary>跨主题资料</summary><ul class="overview-refs">${group.bridges.map(source => `<li><a class="text-link" href="#source/${source.id}">${escape(source.title)}</a></li>`).join('')}</ul></details>` : ''}
      <details><summary>查看资料</summary><ul class="overview-refs">${group.sources.map(source => `<li><a class="text-link" href="#source/${source.id}">${escape(source.title)}</a></li>`).join('')}</ul></details>
      <button type="button" class="button secondary" data-overview-query="${escape(group.title)}">综合回答这个主题</button></article>`).join('') || '<p>整理带主题的资料后，可以从这里浏览知识全览。</p>'}</div>`;
}

function entriesView(data) {
  return `${heading('结构化词条')}<div id="entry-progress">${entryProgress(data.stats)}</div>
    <section class="panel notes"><form id="entry-search-form" class="form-grid"><label>搜索词条或别名<input name="q" maxlength="200"></label><button type="submit" class="button primary">搜索</button></form>
    ${state.role !== 'viewer' && state.model ? `${!state.role || state.role === 'admin' ? button('补抽取或重试失败批次', 'run-entries', 'spark') : ''}${button('抽查 20 条事实', 'audit-entries', 'check')}<div id="entry-audit"></div>` : ''}
    </section>
    <section class="panel collection"><h2>词条列表</h2><div id="entry-results" class="list">${entryRows(data.entries)}</div></section>
    <section class="panel collection"><h2>问答反馈</h2><div class="list">${data.feedback.map(item => `<a class="list-row" href="#feedback/${escape(item.id)}">${escape(item.question)} · ${({open:'待处理',reviewing:'处理中',resolved:'已解决'})[item.state]}</a>`).join('') || '<p>没有待处理记录。</p>'}</div></section>`;
}

function entryProgress(stats) {
  const states = { queued:'排队', running:'处理中', done:'已完成', failed:'失败' };
  return `<p>已完成 ${stats.documents.complete || 0} / ${stats.sources} 份资料的全部抽取批次。</p>
    <p class="muted">${stats.batches.map(row => `${states[row.state]} ${row.count} 批 · ${row.passages} 段`).join('，')}</p>
    ${stats.failures.length ? `<details><summary>抽取失败详情</summary><ul>${stats.failures.map(row =>
      `<li><a href="#source/${escape(row.sourceId)}">${escape(state.sources.find(source => source.id === row.sourceId)?.title || row.sourceId)}</a> · ${escape(row.error)}</li>`).join('')}</ul></details>` : ''}`;
}

function trackEntries(stats) {
  if (!stats.batches.some(row => row.state === 'queued' || row.state === 'running')) return;
  entriesTimer = setTimeout(async () => {
    if (route !== 'entries') return;
    try {
      const item = await api('entries');
      if (route !== 'entries') return;
      const progress = main.querySelector('#entry-progress');
      if (progress) progress.innerHTML = entryProgress(item.stats);
      trackEntries(item.stats);
    } catch (error) { if (route === 'entries') toast(error.message); }
  }, 3000);
}

function entryRows(items) {
  return items.map(item => `<a class="list-row" href="#entry/${escape(item.id)}"><strong>${escape(item.name)}</strong><small>${escape(item.type)}</small></a>`).join('') || '<p>没有匹配的词条。</p>';
}

function entryDetail(item) {
  const names = { definition: '定义', alias: '别名', attribute: '属性', relation: '关系' };
  return `<a class="text-link" href="#entries">返回词条</a>${heading(escape(item.name), escape(item.type))}
    ${item.aliases.length ? `<p class="muted">别名 · ${item.aliases.map(escape).join('、')}</p>` : ''}
    ${item.conflicts.length ? `<p class="error-box">待核对的属性差异 · ${item.conflicts.map(row => escape(row.predicate)).join('、')}</p>` : ''}
    <div class="list">${item.facts.map(fact => `<article class="panel notes"><p><strong>${names[fact.kind]} · ${escape(fact.predicate)}</strong> · ${escape(fact.value)}</p>
      <p>${fact.active ? '' : '历史版本 · '}${({ pending:'待人工审核',approved:'已审核',rejected:'已拒绝',conflict:'有冲突' })[fact.status]}</p>
      <blockquote>${escape(fact.quote)}</blockquote><a class="text-link" href="#passage/${escape(fact.passage_id)}">${escape(fact.title)} · ${fact.page ? `第 ${fact.page} 页` : '打开段落'}</a>
      ${state.role !== 'viewer' ? `<details><summary>审核或修订</summary><form class="form-grid" data-fact="${escape(fact.id)}"><label>状态<select name="status"><option value="approved">审核通过</option><option value="rejected">拒绝</option><option value="conflict">标记冲突</option><option value="pending">待审核</option></select></label>
      ${fact.kind !== 'relation' ? '<label>修订正文<input name="correction" maxlength="500"></label>' : ''}<label>修订引文<input name="correctionQuote" maxlength="500"></label><label>依据说明<input name="note" maxlength="2000"></label><button type="submit" class="button primary">保存审核</button><p class="form-error" role="alert" hidden></p></form></details>` : ''}</article>`).join('')}</div>`;
}

function feedbackDetail(item) {
  return `<a class="text-link" href="#entries">返回词条</a>${heading(escape(item.question), '问答反馈')}<p class="prose">${escape(item.issue)}</p>
    ${state.role !== 'viewer' ? `<form id="resolve-feedback-form" class="panel notes" data-feedback="${escape(item.id)}"><label>状态<select name="state"><option value="reviewing">处理中</option><option value="resolved">已解决</option></select></label>
      <label>关联词条 ID<input name="entryId" value="${escape(item.entry_id || '')}"></label><label>处理记录<input name="resolution" value="${escape(item.resolution)}" required></label><button class="button primary" type="submit">保存处理记录</button><p class="form-error" role="alert" hidden></p></form>${button('重新测试原问题', 'retest-feedback', 'clock')}` : ''}
    ${item.checks.map(row => `<section class="panel notes"><p>${date(row.created,true)}</p>${markdown(row.answer, true, row.citations || [], true) || '<p>本次未返回答案。</p>'}
      ${row.citations.filter(citation => citation.id).map(citation => `<p><a href="#passage/${escape(citation.id)}">${escape(citation.title)}</a></p>`).join('')}</section>`).join('')}`;
}

function vaultView({ directory, changes }) {
  return `<p class="muted"><code>${escape(directory)}</code></p>${changes.length ? changes.map(item => `<details class="knowledge-details"><summary>${escape(item.title)} · ${({ ready: '可以同步', conflict: '网页和文件均有修改', invalid: '文件格式无法识别', unmanaged: '同名文件不在同步记录中' })[item.status]}</summary>
    ${item.status === 'ready' ? `<div class="revision-comparison"><div><h3>当前知识页</h3>${markdown(item.current, false)}</div><div><h3>Markdown 修改</h3>${markdown(item.body, false)}</div></div>
    <button type="button" class="button secondary" data-action="vault-apply" data-vault-apply="${item.id}" data-token="${item.token}">同步到知识页</button>` : ''}</details>`).join('') : '<p>当前没有待同步的 Markdown 修改。</p>'}`;
}

function maintenanceView(data) {
  const metrics = data.metrics;
  return `${heading('审阅与备份')}
    <section class="panel"><div class="panel-head"><h2>运行指标</h2></div><div class="prose"><p>最近 ${metrics.count} 次查询 · 模型 ${metrics.modelCount} 次 · 失败 ${metrics.errors} 次</p><p>p50 ${metrics.p50 ?? '—'} 毫秒 · p95 ${metrics.p95 ?? '—'} 毫秒</p>${!state.role || state.role === 'admin' ? '<a href="/api/backup" class="text-link" download>下载 SQLite 完整备份</a>' : ''}${state.embeddings ? `<p>已建向量 ${data.vectors} 个段落</p>${button('为下一批段落建向量', 'embed-next', 'spark')}` : ''}</div></section>
    ${data.vaultEnabled ? `<section class="panel notes"><div class="panel-head"><h2>本地 Markdown 目录</h2>${button('发布知识页', 'vault-publish', 'download')}${button('检查文件修改', 'vault-scan', 'clock')}</div>
      <p>可在 Obsidian 打开。编辑标记之间的正文，再回这里核对并同步。</p><div id="vault-status"></div></section>` : ''}
    <section class="panel collection ops-panel"><div class="panel-head"><h2>待审阅知识页</h2></div><div class="list">${data.reviews.map(item => `<a class="list-row" href="#page/${item.pageId}"><span class="row-text"><strong>${escape(item.title)}</strong><small>${escape(item.reason)}</small></span>${icon('arrow')}</a>`).join('') || '<p class="prose">暂无待审阅记录。</p>'}</div></section>`;
}

function showLogin() {
  main.innerHTML = `<div class="model-content">${heading('登录工作区', '输入管理员分配的工作区令牌。')}<form id="login-form" class="panel notes"><label>工作区令牌<input name="token" type="password" autocomplete="current-password" required></label><button class="button primary" type="submit">登录</button><p class="form-error" role="alert" hidden></p></form></div>`;
}

function models() {
  if (state.demo) return `<div class="model-content byok">
    ${heading('自选模型', '使用自己的 OpenAI 兼容接口，费用由服务商按你的账号计收。')}
    ${packPanel()}
    <section class="panel notes">
      ${personalModel ? `<div class="panel-head"><h2>已连接 · 密钥已隐藏</h2>${button('清除配置', 'forget-model', '')}</div>
        <a class="button primary" href="#${result ? 'ask' : 'home'}">返回提问</a>` : '<h2>连接模型</h2>'}
      ${state.byokKey ? `<form id="byok-form" autocomplete="off">
        <label>Base URL<input type="url" name="base" placeholder="https://api.example.com/v1" autocomplete="off" spellcheck="false" maxlength="800" required></label>
        <label>模型 ID<input name="model" placeholder="服务商提供的模型名称" autocomplete="off" spellcheck="false" maxlength="160" required></label>
        <label>API Key<input name="secret" type="password" autocomplete="new-password" spellcheck="false" maxlength="2048" placeholder="仅本页有效" required></label>
        <p>请核对服务商域名。配置加密传到本站，在请求期间解密。连接测试发送一条固定消息，模型问答会发送问题和相关摘录。刷新页面后需重新填写。</p>
        <p class="form-error" role="alert" hidden></p>
        <div class="form-footer"><a href="#home">返回首页</a><button type="submit" class="button primary">${personalModel ? '测试并替换' : '测试并启用'}</button></div>
      </form>` : '<p>当前部署未配置加密密钥，请使用本地证据检索。</p>'}
    </section></div>`;
  const status = modelCheck ? '模型已通过连接测试' : state.model ? '接口已配置，待测试' : '等待接入模型';
  return `<div class="model-content">${heading('模型接入')}
    ${packPanel()}
    <section class="panel model-panel"><div class="panel-head"><div><h2>${status}</h2><p>${state.model ? escape(state.modelName) : '本地证据检索继续可用'}</p></div>${state.model && (!state.workspace || state.role === 'admin') ? button('测试模型连接', 'model-check', 'check', 'primary') : ''}</div>
    <div class="prose">${state.model ? '<p>测试会向配置的模型发送一条固定消息。</p>' : '<p>用项目根目录的 <code>.env</code> 配置 OpenAI 兼容接口，然后重启工作台。</p><dl class="model-fields"><dt><code>WIKI_LLM_BASE_URL</code></dt><dd>服务商的 API 基础地址，应用会追加 <code>/chat/completions</code></dd><dt><code>WIKI_LLM_MODEL</code></dt><dd>服务商提供的模型 ID</dd><dt><code>WIKI_LLM_API_KEY</code></dt><dd>使用该接口所需的密钥，保存在服务端</dd></dl>'}${modelCheck ? `<p class="model-success" role="status">连接测试通过 · ${(modelCheck.elapsedMs / 1000).toFixed(1)} 秒</p>` : ''}<p id="model-error" class="form-error" role="alert" hidden></p></div></section>
    <section class="panel model-panel"><div class="panel-head"><h2>LLM 在 Wiki 里做什么</h2></div><div class="prose"><p><a href="#sources">整理资料</a>时，模型根据原文生成来源摘要，提取并更新主题页。每段主题证据链接到对应资料。</p><p><a href="#ask">知识问答</a>先检索证据，再由模型给出带引用的综合回答。可以把有价值的回答保存为综合页。</p></div></section></div>`;
}

function lint() {
  const categories = { pending: '待整理', unreferenced: '缺少来源', broken: '断链', ambiguous: '链接不唯一' };
  return `${heading('库内检查', '', button('运行检查', 'lint', 'check', 'primary'))}<section class="panel collection">${issues === null ? empty('check', '检查当前知识库', '结果会列出可直接打开的资料或知识页。') : issues.length ? `<div class="list">${issues.map(item => `<a class="list-row" href="#${item.sourceId ? `source/${item.sourceId}` : `page/${item.pageId}`}">${cardIcon('check', 'blue')}<span class="row-text"><strong>${escape(item.title)}</strong></span>${badge(categories[item.type], 'amber')}${icon('arrow')}</a>`).join('')}</div>` : empty('check', '结构检查通过', '所有资料都已整理，知识页引用和内部链接通过检查。')}</section>`;
}

function activity() {
  return `${heading('活动记录')}<section class="panel collection">${state.activity.length ? `<div class="list">${state.activity.map(item => `<div class="list-row">${cardIcon('clock', 'lavender')}<span class="row-text"><strong>${escape(item.title)}</strong><small>${labels[item.action]}</small></span><time datetime="${item.created}">${date(item.created, true)}</time></div>`).join('')}</div>` : empty('clock', '暂无活动', '第一次导入资料后，操作记录会出现在这里。')}</section>`;
}

async function render(focus = false) {
  hideUsageTooltip();
  const current = location.hash.slice(1) || 'home';
  const changed = route !== current;
  const readingPosition = !route && performance.getEntriesByType('navigation')[0]?.type === 'reload' ? readView('reading') : null;
  disposeGraph?.();
  disposeGraph = undefined;
  if (changed) {
    stopReading();
    citationWindows.replaceChildren();
  }
  route = current;
  document.body.dataset.role = state.role || '';
  const [kind, id, focusTarget] = current.split('/');
  document.body.toggleAttribute('data-home', kind === 'home');
  const active = { source: 'sources', page: 'pages', passage: 'sources', entry: 'entries', feedback: 'entries' }[kind] || kind;
  clearTimeout(importsTimer);
  clearTimeout(entriesTimer);
  clearTimeout(revisionsTimer);
  if (changed) document.querySelector('#sidebar').classList.remove('open');
  nav(active);
  const renderers = { home, sources, pages, ask, models, lint, activity };
  const renderView = Object.hasOwn(renderers, kind) ? renderers[kind] : null;
  main.dataset.route = kind;
  if (renderView) {
    if (kind === 'ask' && !queryJob) {
      try {
        ({ conversations: chatList } = await api('conversations'));
        if (route !== current) return;
        nav(active);
      } catch (error) { if (route === current) toast(error.message); }
    }
    if (kind === 'ask' && (result || chat?.turns.length) && !renderer) {
      try { await loadMarkdown(); }
      catch (error) {
        if (route === current) main.innerHTML = `<p class="error-box">无法加载回答排版。${escape(error.message)}</p>`;
        return;
      }
      if (route !== current) return;
    }
    if (kind === 'sources') {
      currentCollection = collections().find(([name]) => encodeURIComponent(name) === id)?.[0] || '';
    }
    if (changed && Object.hasOwn(listState, kind)) restoreListView(kind);
    stopReading();
    main.innerHTML = renderView();
    if (kind === 'home') paintLandscape(main.querySelector('.panorama canvas'));
    if (kind === 'ask') {
      hydrateEvidence(main);
      if (queryJob) updateQueryProgress();
    }
    if (Object.hasOwn(listState, kind)) updateList(kind);
  } else if (kind === 'graph') {
    main.innerHTML = '<p class="loading">正在加载图谱…</p>';
    try {
      const data = await api('graph');
      if (route !== current) return;
      main.innerHTML = '<div id="graph-root"></div>';
      disposeGraph = mountGraph(main.querySelector('#graph-root'), data, id, focusTarget, viewKey('graph'));
    } catch (error) {
      if (route === current) main.innerHTML = `<p class="error-box">${escape(error.message)}</p>`;
    }
  }
  else if (kind === 'clip') {
    if (id && !/^[a-f0-9-]{36}$/.test(id)) history.replaceState(null, '', '#clip');
    const clip = receiveClip(id);
    main.innerHTML = `${heading('网页剪藏')}${clip ? `
      <form id="clip-form" class="panel notes"><label>标题<input name="title" maxlength="120" required value="${escape(clip.title.slice(0, 120))}"></label>
      <label>原文链接<input name="url" maxlength="2000" value="${escape(clip.url.slice(0, 2000))}"></label>
      <label>正文<textarea name="content" rows="12" maxlength="15000" required>${escape(clip.text.slice(0, 15000))}</textarea></label>
      <button type="submit" class="button primary">保存并整理</button><p class="form-error" role="alert" hidden></p></form>` :
      '<p class="prose" role="status">剪藏还未送达或已经过期。可从扩展重新发送。</p>'}`;
  }
  else if (['source', 'page', 'passage', 'imports', 'maintenance', 'entries', 'entry', 'feedback', 'revisions', 'overview'].includes(kind)) {
    main.innerHTML = '<p class="loading">正在读取…</p>';
    try {
      const path = kind === 'passage' ? `passages/${encodeURIComponent(id || '')}` :
        kind === 'feedback' ? `entries/feedback/${encodeURIComponent(id || '')}` : id ? `${active}/${encodeURIComponent(id)}` : active;
      const [item] = await Promise.all([
        api(path),
        ['source', 'page', 'passage', 'revisions', 'feedback'].includes(kind) ? loadMarkdown() : null
      ]);
      if (route !== current) return;
      const details = { source: sourceDetail, page: pageDetail, passage: part => passageView(part, focusTarget), imports: importsView, maintenance: maintenanceView,
        entries: entriesView, entry: entryDetail, feedback: feedbackDetail, revisions: revisionsView, overview: overviewView };
      main.innerHTML = details[kind](item);
      if (kind === 'entries') trackEntries(item.stats);
      if (kind === 'revisions' && state.model && item.jobs.some(job => ['queued', 'running'].includes(job.state))) {
        revisionsTimer = setTimeout(() => void render(), 3500);
      }
      if (kind === 'imports' && item.jobs.some(job => ['queued', 'running'].includes(job.state))) {
        importsTimer = setTimeout(() => void refreshJobs(), 1500);
      }
    } catch (error) {
      if (route === current) main.innerHTML = `<p class="error-box">${escape(error.message)}</p>`;
    }
  } else main.innerHTML = '<p class="error-box">页面不存在。 <a href="#home">返回总览</a></p>';
  if (route !== current) return;
  const restoreReading = readingPosition?.route === current &&
    (kind !== 'ask' || readingPosition.chatId === (chat?.id ?? null));
  if (changed) window.scrollTo(0, restoreReading ? readingPosition.page : 0);
  if (focus) main.focus({ preventScroll: true });
  if (kind === 'ask') {
    if (restoreReading) {
      main.querySelector('.chat-thread')?.scrollTo(0, readingPosition.thread);
      if (readingPosition.evidence === evidenceKey()) main.querySelector('#answer-sources')?.scrollTo(0, readingPosition.citations);
    } else main.querySelector('.chat-thread:has(.chat-history) > .turn-question')?.scrollIntoView({ block: 'start', inline: 'nearest' });
  }
}

window.addEventListener('pagehide', () => {
  if (route !== (location.hash.slice(1) || 'home')) return;
  const position = { route, page: scrollY };
  if (route === 'ask') Object.assign(position, {
    chatId: chat?.id ?? null,
    thread: main.querySelector('.chat-thread')?.scrollTop ?? 0,
    citations: main.querySelector('#answer-sources')?.scrollTop ?? 0,
    evidence: evidenceKey()
  });
  saveView('reading', position);
});

async function refreshJobs() {
  if (route !== 'imports') return;
  try {
    const { jobs } = await api('imports');
    if (route !== 'imports') return;
    const fresh = document.createElement('div');
    fresh.innerHTML = importsView({ jobs });
    main.querySelector('.ops-panel')?.replaceWith(fresh.querySelector('.ops-panel'));
    if (jobs.some(job => ['queued', 'running'].includes(job.state))) importsTimer = setTimeout(() => void refreshJobs(), 1500);
    else await refresh();
  } catch (error) { toast(error.message); }
}

function showDialog(type) {
  if (dialog.open) dialog.close();
  openDialog = type;
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${type === 'import' ? '导入资料' : '搜索工作区'}</h2><button class="icon-button" type="button" data-action="close" aria-label="关闭">${icon('close')}</button></div>` + (type === 'import' ?
    `<form id="import-form" class="dialog-body"><a class="text-link" href="#imports">${icon('folder')} 批量导入 PDF 或 Office ${icon('arrow')}</a><label>从文件读取<input type="file" id="source-file" accept=".md,.markdown,.txt,text/plain,text/markdown"></label><label>资料标题<input name="title" maxlength="120" required></label><label>来源链接（选填）<input name="url" type="url" maxlength="2000" placeholder="https://"></label><label>主题（选填，逗号分隔）<input name="tags" maxlength="480" placeholder="例如 RAG，引用评估"></label><label>资料正文<textarea name="content" rows="7" maxlength="60000" required></textarea></label><p class="form-error" role="alert" hidden></p><div class="form-footer"><button type="button" class="button secondary" data-action="close">取消</button><button type="submit" class="button primary">${icon('plus')}归档资料</button></div></form>` :
    `<div class="dialog-body"><label class="filter-field">${icon('search')}<input type="search" id="global-filter" placeholder="搜索资料或知识页标题" aria-label="搜索资料或知识页标题" autofocus></label><div class="search-results" id="search-results"></div></div>`);
  dialog.showModal();
  if (type === 'search') globalSearch('');
}

function showChatDeleteConfirmation(show) {
  const manager = dialog.querySelector('.chat-manager');
  const confirmation = dialog.querySelector('#chat-delete-form');
  if (!manager || !confirmation || dialog.querySelector('[aria-busy="true"]')) return;
  manager.inert = show;
  confirmation.inert = !show;
  dialog.setAttribute('aria-labelledby', show ? 'chat-delete-title' : 'dialog-title');
  (show ? confirmation.querySelector('[data-action="cancel-chat-delete"]') :
    manager.querySelector('[data-action="confirm-chat-delete"]')).focus({ preventScroll: true });
}

function chatDeleteForm(item, insideManager = false) {
  const titleId = insideManager ? 'chat-delete-title' : 'dialog-title';
  return `<form id="chat-delete-form" class="dialog-body" data-chat-delete-id="${escape(item.id)}" ${insideManager ? 'inert' : ''}>
    <h3 id="${titleId}">删除这段对话？</h3>
    <p class="chat-delete-title">${escape(item.title)}</p>
    <p>这将删除对话及其中的问答记录。已另存的知识页仍可打开。</p>
    <p class="form-error" role="alert" hidden></p>
    <div class="form-footer">${button('取消', insideManager ? 'cancel-chat-delete' : 'close', '')}<button type="submit" class="button danger">确认删除</button></div>
    </form>`;
}

function showChatMenu(row, x, y) {
  if (!row || row.disabled || dialog.open || chatSelection) return;
  row.focus({ preventScroll: true });
  chatMenu.dataset.targetChat = row.dataset.chatId;
  chatMenu.querySelector('[data-action="pin-recent-chat"]').textContent =
    chatList.find(item => item.id === row.dataset.chatId)?.pinned ? '取消置顶' : '置顶';
  chatMenu.showPopover();
  chatMenu.style.left = `${Math.max(4, Math.min(x, document.documentElement.clientWidth - chatMenu.offsetWidth - 4))}px`;
  chatMenu.style.top = `${Math.max(4, Math.min(y, innerHeight - chatMenu.offsetHeight - 4))}px`;
  chatMenu.querySelector('button').focus({ preventScroll: true });
}

function showChatManager(item) {
  dialog.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">管理会话</h2>${button('关闭', 'close', 'close')}</div>
    <div class="chat-manager-views"><div class="chat-manager">
      <form id="chat-title-form" class="dialog-body" data-chat-edit-id="${item.id}"><label>会话名<input name="title" value="${escape(item.title)}" maxlength="120" required autofocus></label>
        <button type="submit" class="button primary">保存名称</button><p class="form-error" role="alert" hidden></p></form>
      <div class="dialog-body chat-delete-action">${button('删除这段对话', 'confirm-chat-delete', '', 'danger')}</div>
    </div>${chatDeleteForm(item, true)}</div>`;
  dialog.showModal();
}

function applyDeletedChats(ids) {
  chatList = chatList.filter(item => !ids.includes(item.id));
  if (pendingConversation && ids.includes(pendingConversation.id)) cancelConversationLoad();
  if (ids.includes(sessionStorage.getItem(activeChatKey))) sessionStorage.removeItem(activeChatKey);
  if (!chat || !ids.includes(chat.id)) return;
  stopReading();
  citationWindows.replaceChildren();
  chat = null;
  evidenceTurnId = null;
  queryJob = null;
  result = null;
  querySettings = {};
  expandedEvidence.clear();
}

function showBatchDelete() {
  const ids = [...chatSelection];
  dialog.innerHTML = `<form id="chat-batch-delete-form" class="dialog-body" data-ids="${ids.join(',')}">
    <h2 id="dialog-title">删除这 ${ids.length} 个会话？</h2><p>所选会话及其中的问答记录将被删除。</p>
    <p class="form-error" role="alert" hidden></p><div class="form-footer">${button('取消', 'close', '')}<button type="submit" class="button danger">确认删除</button></div></form>`;
  dialog.showModal();
}

document.addEventListener('contextmenu', event => {
  const row = event.target.closest('.recent-chats [data-chat-id]');
  if (!row || row.disabled) return;
  event.preventDefault();
  showChatMenu(row, event.clientX, event.clientY);
});

function globalSearch(value) {
  const query = normal(value);
  const matches = [...state.pages.map(item => ({ ...item, href: `page/${item.id}`, label: kinds[item.kind] })),
    ...state.sources.map(item => ({ ...item, href: `source/${item.id}`, label: '原始资料' }))].filter(item => normal(item.title).includes(query)).slice(0, 12);
  document.querySelector('#search-results').innerHTML = matches.length ? matches.map(item => `<a class="list-row" href="#${item.href}">${icon('file')}<span class="row-text"><strong>${escape(item.title)}</strong></span>${badge(item.label)}</a>`).join('') : '<p class="muted">没有匹配的资料或知识页。</p>';
}

async function refresh() {
  state = await api('state');
  if (state.demo) state.model = Boolean(personalModel);
}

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
  if (usageAnchor && !event.target.closest('[data-action="turn-usage"]')) hideUsageTooltip();
  if (event.target.closest('.skip')) {
    event.preventDefault();
    main.focus();
    return;
  }
  const question = event.target.closest('[data-question]');
  if (question) {
    const field = document.querySelector('#question');
    field.value = question.dataset.question;
    if (!queryJob) saveQuestionDraft(field.form);
    field.focus();
    return;
  }
  const history = event.target.closest('[data-chat-id]');
  if (history) { void loadConversation(history.dataset.chatId); return; }
  const navigation = event.target.closest('#sidebar a.nav-link[href^="#"]');
  if (navigation?.hash === location.hash && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) window.scrollTo(0, 0);
  const admin = event.target.closest('.nav-maintenance > summary');
  if (admin) maintenanceOpen = !admin.parentElement.open;
  const selected = event.target.closest('[data-evidence-tab], .turn-reading [data-citation]');
  if (selected) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    inspectEvidence(Number(selected.dataset.evidenceTab || selected.dataset.citation), {
      reveal: Boolean(selected.dataset.citation), toggle: Boolean(selected.dataset.evidenceTab),
      turnId: selected.closest('.turn-answer')?.dataset.turnId
    });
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
  const revision = event.target.closest('[data-revision],[data-revision-retry]');
  if (revision) {
    void busy(revision, async () => {
      if (revision.dataset.revisionRetry) await api('revisions/retry', { oldSource: revision.dataset.old, newSource: revision.dataset.revisionRetry });
      else await api(`revisions/${revision.dataset.revision}`, { state: revision.dataset.decision }, 'PATCH');
      await render();
    });
    return;
  }
  const overviewQuery = event.target.closest('[data-overview-query]');
  if (overviewQuery) {
    void runQuery({ question: `请归纳“${overviewQuery.dataset.overviewQuery}”相关资料的主要观点和差异。`.slice(0, 500),
      mode: state.model ? 'model' : 'local', strategy: 'overview', verify: state.model });
    return;
  }
  const special = event.target.closest('[data-retry-import], [data-cancel-import], [data-restore], [data-audit]');
  if (special) {
    void busy(special, async () => {
      if (special.dataset.retryImport) {
        await api(`imports/${special.dataset.retryImport}/retry`, {});
        await refreshJobs();
      } else if (special.dataset.cancelImport) {
        await api(`imports/${special.dataset.cancelImport}/cancel`, {});
        await refreshJobs();
      } else if (special.dataset.restore) {
        await api(`pages/${special.dataset.page}/review`, { revision: special.dataset.restore });
        await render();
      } else {
        const findings = await api(`pages/${special.dataset.audit}/audit`, {});
        const target = main.querySelector('#audit-results');
        if (target) target.innerHTML = findings.length ? findings.map(item => `<p>${escape(item.reason)}</p>`).join('') : '<p>这次未发现明确的冲突。</p>';
      }
    });
    return;
  }
  const control = event.target.closest('[data-action]');
  const sidebar = document.querySelector('#sidebar');
  if (!event.target.closest('#sidebar, #chat-menu, [data-action="menu"]') && sidebar.classList.contains('open')) {
    sidebar.classList.remove('open');
    document.querySelector('[data-action="menu"]')?.setAttribute('aria-expanded', 'false');
  }
  if (dialog.open && event.target.closest('#dialog a[href^="#"]')) dialog.close();
  if (!control) return;
  const action = control.dataset.action;
  if (action === 'check-language') void busy(control, async () => {
    await checkLanguagePack();
    toast(packState === 'ready' ? '英中语言包仍可用。' : '已更新语言包状态。');
  });
  if (action === 'download-language') void downloadLanguagePack();
  if (action === 'forget-model') {
    personalModel = null;
    modelCheck = null;
    state.model = false;
    translatedCitations.clear();
    void render();
    return;
  }
  if (action === 'theme') {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(themeKey, theme);
    updateThemeButton(control);
  }
  if (action === 'toggle-sidebar') {
    if (document.body.hasAttribute('data-home') || matchMedia('(max-width: 700px)').matches) {
      sidebar.classList.remove('open');
      document.querySelector('[data-action="menu"]').setAttribute('aria-expanded', 'false');
      document.querySelector('[data-action="menu"]').focus();
    } else {
      sidebarCollapsed = !sidebarCollapsed;
      document.body.toggleAttribute('data-sidebar-collapsed', sidebarCollapsed);
      localStorage.setItem('llm-wiki.sidebar', sidebarCollapsed ? 'collapsed' : 'expanded');
      document.querySelector(sidebarCollapsed ? '.sidebar-restore' : '.sidebar-brand [data-action="toggle-sidebar"]').focus();
    }
  }
  if (action === 'view-evidence') inspectEvidence(null, { reveal: true, turnId: control.closest('.turn-answer')?.dataset.turnId });
  if (action === 'toggle-citations') setCitationCollapsed(!citationsCollapsed);
  if (action === 'open-citation-list') showEvidenceDialog();
  if (action === 'open-citation-window') openCitationWindow(Number(control.dataset.number), control);
  if (action === 'copy-markdown') void busy(control, async () => {
    await navigator.clipboard.writeText(control.dataset.copyText);
    indicateCopy(control);
  });
  if (action === 'edit-turn' && !queryJob) {
    const previous = main.querySelector('.turn-editor:not([hidden])');
    if (previous) toggleTurnEditor(previous.closest('.turn-question'), false);
    toggleTurnEditor(control.closest('.turn-question'), true);
  }
  if (action === 'cancel-edit-turn' && !queryJob) toggleTurnEditor(control.closest('.turn-question'), false);
  if (action === 'read-turn') readAnswerAloud(control);
  if (['regenerate-turn', 'share-turn'].includes(action)) {
    const id = control.closest('.turn-answer').dataset.turnId;
    const turn = chat?.turns.find(item => item.id === id);
    if (turn && action === 'regenerate-turn') void reviseAnswer(id, turn.result.question);
    if (turn && action === 'share-turn') {
      const download = document.createElement('a');
      download.href = `/api/conversations/${chat.id}/turns/${id}/export`;
      download.click();
    }
  }
  if (action === 'turn-usage') showTurnUsage(control);
  if (action === 'copy-code') void busy(control, async () => {
    await navigator.clipboard.writeText(control.closest('.code-block').querySelector('code').textContent);
    indicateCopy(control);
  });
  if (['import', 'search'].includes(action)) showDialog(action);
  if (action === 'close') dialog.close();
  if (action === 'report-answer' && result && state.role !== 'viewer') showAnswerFeedback();
  if (action === 'translate-citation') void translateCitation(control);
  if (action === 'return-chat') {
    event.preventDefault();
    if (chat?.id === control.dataset.returnChat) navigate('ask');
    else void loadConversation(control.dataset.returnChat);
  }
  if (action === 'chat-more') {
    const { right, bottom } = control.getBoundingClientRect();
    showChatMenu(control.parentElement.querySelector('[data-chat-id]'), right, bottom);
  }
  if (action === 'select-recent-chat' || action === 'cancel-chat-selection') {
    if (queryJob && !queryJob.error) return;
    chatSelection = action === 'select-recent-chat' ? new Set() : null;
    nav(activeNav);
    sidebar.querySelector(chatSelection ? '[data-chat-check]' : '.recent-heading [data-action="select-recent-chat"]')?.focus({ preventScroll: true });
  }
  if (['delete-recent-chat', 'rename-recent-chat', 'pin-recent-chat', 'share-recent-chat'].includes(action)) {
    const item = chatList.find(record => record.id === chatMenu.dataset.targetChat);
    chatMenu.hidePopover();
    if (item && (!queryJob || queryJob.error)) {
      if (action === 'rename-recent-chat') showChatManager(item);
      if (action === 'delete-recent-chat') {
        dialog.innerHTML = chatDeleteForm(item);
        dialog.showModal();
        dialog.querySelector('[data-action="close"]').focus();
      }
      if (action === 'pin-recent-chat') void busy(control, async () => {
        await api(`conversations/${item.id}`, { pinned: !item.pinned }, 'PATCH');
        ({ conversations: chatList } = await api('conversations'));
        nav(activeNav);
      });
      if (action === 'share-recent-chat') {
        const download = document.createElement('a');
        download.href = `/api/conversations/${item.id}/export`;
        download.click();
      }
    }
  }
  if (action === 'pin-selected-chats' && chatSelection?.size) void busy(control, async () => {
    ({ conversations: chatList } = await api('conversations/batch', { action: 'pin', ids: [...chatSelection] }));
    chatSelection = null;
    nav(activeNav);
  });
  if (action === 'delete-selected-chats' && chatSelection?.size) showBatchDelete();
  if (action === 'refresh-ops') void refreshJobs();
  if (action === 'run-revisions') void busy(control, async () => { await api('revisions/run', {}); await render(); });
  if (action === 'vault-publish' || action === 'vault-scan') void busy(control, async () => {
    const vault = action === 'vault-publish' ? await api('vault/publish', {}) : await api('vault');
    if (vault.changes.some(item => item.status === 'ready')) await loadMarkdown();
    const target = main.querySelector('#vault-status');
    if (target) target.innerHTML = vaultView(vault);
  });
  const vaultEdit = event.target.closest('[data-vault-apply]');
  if (vaultEdit) void busy(vaultEdit, async () => {
    await api('vault/apply', { id: vaultEdit.dataset.vaultApply, token: vaultEdit.dataset.token });
    const target = main.querySelector('#vault-status');
    if (target) target.innerHTML = vaultView(await api('vault'));
    toast('Markdown 修改已写回知识页。');
  });
  if (action === 'new-chat' && (!queryJob || queryJob.error)) {
    cancelConversationLoad();
    stopReading();
    citationWindows.replaceChildren();
    chat = null;
    saveView('draft.ask.new', null);
    evidenceTurnId = null;
    sessionStorage.removeItem(activeChatKey);
    result = null;
    querySettings = {};
    queryJob = null;
    expandedEvidence.clear();
    if (route === 'ask') void render().then(() => main.querySelector('#question')?.focus());
    else navigate('ask');
  }
  if (action === 'confirm-chat-delete') showChatDeleteConfirmation(true);
  if (action === 'cancel-chat-delete') showChatDeleteConfirmation(false);
  if (action === 'logout') void busy(control, async () => { await api('session', undefined, 'DELETE'); location.reload(); });
  if (action === 'embed-next') void busy(control, async () => { await api('embeddings', {}); await render(); });
  if (action === 'retry-query' && queryJob?.error) void runQuery(queryJob.data);
  if (action === 'answer-general' && result && !queryJob && state.model) {
    const { question } = result;
    void runQuery({ question, mode: 'model', scope: 'general', asOf: querySettings.asOf });
  }
  if (action === 'menu') {
    const open = sidebar.classList.toggle('open');
    control.setAttribute('aria-expanded', String(open));
    if (open) sidebar.querySelector('.sidebar-brand [data-action="toggle-sidebar"]').focus({ preventScroll: true });
  }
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
    const page = await api('answers', { ...result, citations: result.citations.map(({ id, number, passage }) => ({ id, number, passageId: passage?.id })) });
    await refresh();
    navigate(`page/${page.id}`);
    toast('已保存为综合页。');
  });
  if (action === 'preview-folder') {
    const error = main.querySelector('#folder-error');
    error.hidden = true;
    void busy(control, async () => {
      const plan = await api('imports/folder');
      if (route === 'imports') main.querySelector('#folder-changes').innerHTML = folderChanges(plan);
    }, error);
  }
  if (action === 'run-entries') void busy(control, async () => {
    const tracked = await api('entries/run', {});
    toast(`新增或重试 ${tracked.queued} 个抽取批次。重新打开本页可查看进度。`);
    if (route === 'entries') await render();
  });
  if (action === 'audit-entries') void busy(control, async () => {
    const response = await api('entries/audit', {});
    if (route !== 'entries') return;
    main.querySelector('#entry-audit').innerHTML = `<p>模型复核支持 ${response.checks.filter(item => item.supported).length} / ${response.checks.length} 条。</p>
      <ul>${response.checks.map(item => `<li>${item.supported ? '有支持' : '有疑问'} · ${escape(item.reason)}</li>`).join('')}</ul>`;
  });
  if (action === 'retest-feedback') void busy(control, async () => {
    const id = route.split('/')[1];
    await api(`entries/feedback/${encodeURIComponent(id)}/retest`, {});
    if (route === `feedback/${id}`) await render();
  });
});

document.addEventListener('submit', event => {
  const form = event.target;
  const control = event.submitter || form.querySelector('[type=submit]');
  if (!control) return;
  event.preventDefault();
  if (form.id === 'byok-form') {
    const error = form.querySelector('.form-error');
    error.hidden = true;
    void busy(control, () => configurePersonalModel(form), error);
    return;
  }
  const data = Object.fromEntries(new FormData(form));
  if (form.id === 'ask-form') {
    if (queryJob && !queryJob.error) return;
    saveView(draftName(), null);
    data.verify = data.verify === 'on';
    data.rerank = data.rerank === 'on';
    void runQuery(data);
    return;
  }
  if (form.matches('.turn-editor')) {
    void reviseAnswer(form.dataset.editTurn, data.question);
    return;
  }
  const error = form.querySelector('.form-error');
  if (error) error.hidden = true;
  void busy(control, async () => {
    if (form.id === 'chat-delete-form') {
      const id = form.dataset.chatDeleteId;
      await api(`conversations/${encodeURIComponent(id)}`, undefined, 'DELETE');
      dialog.close();
      applyDeletedChats([id]);
      await render();
    } else if (form.id === 'chat-batch-delete-form') {
      const ids = form.dataset.ids.split(',');
      const { conversations } = await api('conversations/batch', { action: 'delete', ids });
      applyDeletedChats(ids);
      chatList = conversations;
      chatSelection = null;
      dialog.close();
      await render();
    } else if (form.id === 'chat-title-form') {
      const item = await api(`conversations/${form.dataset.chatEditId}`, data, 'PATCH');
      if (chat?.id === item.id) chat.title = item.title;
      ({ conversations: chatList } = await api('conversations'));
      dialog.close();
      await render();
    } else if (form.id === 'clip-form') {
      if (!clipDraft || clipDraft.expires <= Date.now()) throw new Error('剪藏草稿已过期，请重新发送。');
      const item = await api('clips', data);
      clipDraft = null;
      clearTimeout(clipExpiry);
      await refresh();
      navigate(`source/${item.id}`);
      toast('剪藏已入库。');
    } else if (form.id === 'entry-search-form') {
      const item = await api(`entries?q=${encodeURIComponent(data.q)}`);
      if (route === 'entries') main.querySelector('#entry-results').innerHTML = entryRows(item.entries);
    } else if (form.dataset.fact) {
      if (!data.correction) delete data.correction;
      if (!data.correctionQuote) delete data.correctionQuote;
      await api(`entries/facts/${encodeURIComponent(form.dataset.fact)}`, data, 'PATCH');
      await render();
    } else if (form.id === 'answer-feedback-form') {
      await api('entries/feedback', { question: result.question, issue: data.issue });
      if (form.isConnected) dialog.close();
      toast('已加入问答反馈。');
    } else if (form.id === 'resolve-feedback-form') {
      await api('entries/feedback', { ...data, id: form.dataset.feedback });
      await render();
    } else if (form.id === 'connector-form') {
      const item = await api('connectors/refresh', data);
      if (route === 'imports') await render();
      toast(`已获取 ${item.records} 条记录，可以预览目录变更。`);
    } else if (form.id === 'login-form') {
      await api('session', data);
      await refresh();
      await render();
    } else if (form.id === 'batch-form') {
      const files = [...form.elements['batch-files'].files];
      if (!files.length || files.length > 10 || files.some(file => file.size > 12 * 1024 * 1024) || files.reduce((sum, file) => sum + file.size, 0) > 30 * 1024 * 1024) throw new Error('请选择 1 到 10 个文件，单个不超过 12 MB，每批不超过 30 MB。');
      const encoded = await Promise.all(files.map(encodeUpload));
      await api('imports', { files: encoded, tags: data.tags.split(/[,，、]/).map(tag => tag.trim()).filter(Boolean), mode: data.mode, engine: data.engine });
      form.reset();
      clearTimeout(importsTimer);
      await refreshJobs();
    } else if (form.id === 'web-form') {
      await api('imports/url', data);
      form.reset();
      clearTimeout(importsTimer);
      await refreshJobs();
    } else if (form.id === 'folder-form') {
      const paths = new FormData(form).getAll('paths');
      const result = await api('imports/folder', { paths, mode: data.mode, token: form.dataset.token });
      if (route !== 'imports') return;
      main.querySelector('#folder-changes').innerHTML = '';
      toast(`已加入 ${result.ids.length} 个导入任务，已停用 ${result.retired} 项。`);
      clearTimeout(importsTimer);
      await refreshJobs();
    } else if (form.id === 'version-form') {
      await api(`sources/${form.dataset.id}/version`, data, 'PATCH');
      await refresh();
      await render();
      toast('版本信息已保存。');
    } else if (form.id === 'review-form') {
      await api(`pages/${form.dataset.id}/review`, data);
      await render();
      toast('审阅已记录。');
    } else if (form.id === 'import-form') {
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

function encodeUpload(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, data: reader.result.split(',', 2)[1] });
    reader.onerror = () => reject(new Error('无法读取所选文件。'));
    reader.readAsDataURL(file);
  });
}

document.addEventListener('input', event => {
  const target = event.target;
  if (target.form?.id === 'ask-form' && !queryJob) saveQuestionDraft(target.form);
  if (target.id === 'global-filter') globalSearch(target.value);
  if (target.id === 'list-filter') {
    const kind = main.dataset.route;
    listState[kind] = { query: target.value, page: 0 };
    updateList(kind);
  }
});

function useConversation(record) {
  chat = record;
  sessionStorage.setItem(activeChatKey, chat.id);
  const last = chat.turns.at(-1);
  result = last?.result || null;
  querySettings = last?.settings || {};
  const savedTurn = sessionStorage.getItem(evidenceTurnKey());
  evidenceTurnId = chat.turns.some(turn => turn.id !== last?.id && turn.id === savedTurn) ? savedTurn : null;
  restoreEvidence();
}

function cancelConversationLoad() {
  pendingConversation?.controller.abort();
  pendingConversation = null;
}

async function loadConversation(id) {
  if (!id || queryJob && !queryJob.error) return;
  cancelConversationLoad();
  const request = { id, controller: new AbortController(), hash: location.hash };
  pendingConversation = request;
  try {
    const record = await api(`conversations/${encodeURIComponent(id)}`, undefined, 'GET', request.controller.signal);
    if (pendingConversation !== request || location.hash !== request.hash || (queryJob && !queryJob.error)) return;
    stopReading();
    citationWindows.replaceChildren();
    queryJob = null;
    useConversation(record);
    if (route === 'ask') await render();
    else navigate('ask');
  } catch (error) {
    if (pendingConversation === request && location.hash === request.hash) toast(error.message);
  } finally {
    if (pendingConversation === request) pendingConversation = null;
  }
}

document.addEventListener('change', async event => {
  if (event.target.matches('[data-chat-check]') && chatSelection) {
    const { checked, dataset } = event.target;
    if (checked) chatSelection.add(dataset.chatCheck);
    else chatSelection.delete(dataset.chatCheck);
    const count = chatSelection.size;
    document.querySelector('#chat-selection-count').textContent = count ? `已选 ${count} 个会话` : '选择会话';
    for (const control of document.querySelectorAll('.chat-selection-actions button')) control.disabled = !count;
    return;
  }
  if (event.target.id === 'topic-filter') {
    currentTopic = event.target.value;
    listState.sources.page = 0;
    updateList('sources');
    return;
  }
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

dialog.addEventListener('close', () => {
  openDialog = '';
  dialog.setAttribute('aria-labelledby', 'dialog-title');
});
window.addEventListener('hashchange', () => {
  if (pendingConversation && pendingConversation.hash !== location.hash) cancelConversationLoad();
  void render(true);
});
window.addEventListener('wiki-clip-ready', () => {
  const id = location.hash.match(/^#clip\/([a-f0-9-]{36})$/)?.[1];
  if (id && receiveClip(id) && route === `clip/${id}`) void render();
});
wideHome.addEventListener('change', event => {
  const examples = main.querySelector('.question-examples');
  if (examples) examples.open = event.matches;
});
document.addEventListener('pointerover', event => {
  const control = event.target.closest('[data-action="turn-usage"]');
  if (control && event.pointerType !== 'touch') showTurnUsage(control);
});
document.addEventListener('pointerout', event => {
  if (event.pointerType !== 'touch' && usageAnchor?.contains(event.target) && !usageAnchor.contains(event.relatedTarget)) hideUsageTooltip();
});
document.addEventListener('focusin', event => {
  if (event.target.matches('[data-action="turn-usage"]')) showTurnUsage(event.target);
});
document.addEventListener('focusout', event => {
  if (event.target === usageAnchor) hideUsageTooltip();
});
document.addEventListener('scroll', hideUsageTooltip, true);
window.addEventListener('resize', () => {
  hideUsageTooltip();
  for (const pane of citationWindows.children) {
    if (pane.hasAttribute('data-maximized')) maximizeCitationWindow(pane);
    else placeCitationWindow(pane, pane.getBoundingClientRect());
  }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && usageAnchor) {
    hideUsageTooltip();
    return;
  }
  if (event.key === 'Escape' && dialog.open) {
    event.preventDefault();
    if (dialog.querySelector('.chat-manager-views #chat-delete-form:not([inert])')) showChatDeleteConfirmation(false);
    else dialog.close();
    return;
  }
  if (event.key === 'Escape' && !chatMenu.matches(':popover-open')) {
    const sidebar = document.querySelector('#sidebar.open');
    if (sidebar) {
      sidebar.classList.remove('open');
      const control = document.querySelector('[data-action="menu"]');
      control.setAttribute('aria-expanded', 'false');
      control.focus();
      return;
    }
  }
  if (event.key === 'ContextMenu' || event.shiftKey && event.key === 'F10') {
    const row = event.target.closest('.recent-chats [data-chat-id]');
    if (row && !row.disabled) {
      event.preventDefault();
      const { left, bottom } = row.getBoundingClientRect();
      showChatMenu(row, left, bottom);
    }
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

try {
  await refresh();
  ({ conversations: chatList } = await api('conversations').catch(() => ({ conversations: [] })));
  const activeChat = sessionStorage.getItem(activeChatKey);
  if (location.hash === '#ask' && chatList.some(item => item.id === activeChat)) {
    const record = await api(`conversations/${encodeURIComponent(activeChat)}`).catch(() => null);
    if (record) useConversation(record);
  }
  await render();
}
catch (error) {
  if (error.status === 401) showLogin();
  else main.innerHTML = `<p class="error-box">${escape(error.message)}</p>`;
}

const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

const views = {
  entities: { label: '实体关系', caption: '查看项目、方法和产物之间有出处的关系。', default: 'GraphRAG' },
  topics: { label: '主题共现', caption: '两种主题在同一份资料中出现时连线，线越粗代表共同资料越多。', default: '检索策略' },
  projects: { label: '项目与主题', caption: '从项目出发，查看文档覆盖的主题与跨项目交集。', default: 'LlamaIndex' }
};
const kinds = { collection: '项目或资料集合', method: '方法', artifact: '产物', concept: '概念', topic: '主题' };
const colors = { collection: '#39735d', method: '#316891', artifact: '#9b601d', concept: '#615180', topic: '#356650' };
const width = 920;
const height = 580;
const center = { x: width / 2, y: height / 2 };
const savedViews = new Map();

function positions(nodes, edges, focus, compact) {
  const result = new Map();
  if (!focus) {
    const columns = Math.ceil(Math.sqrt(nodes.length * 1.6));
    const rows = Math.ceil(nodes.length / columns);
    for (const [index, node] of nodes.entries()) {
      const x = 78 + (index % columns) * ((width - 156) / Math.max(columns - 1, 1));
      const y = 55 + Math.floor(index / columns) * ((height - 110) / Math.max(rows - 1, 1));
      result.set(node.id, { x, y });
    }
    return result;
  }
  result.set(focus.id, center);
  const neighbors = edges.filter(edge => edge.from === focus.id || edge.to === focus.id)
    .map(edge => edge.from === focus.id ? edge.to : edge.from);
  const inner = [...new Set(neighbors)].filter(id => nodes.some(node => node.id === id));
  const outer = nodes.map(item => item.id).filter(id => id !== focus.id && !inner.includes(id));
  for (const [ring, ids] of [inner, outer].entries()) {
    const radii = ring ? [350, 222] : outer.length ? [198, 136] : compact ? [230, 161] : [308, 203];
    for (const [index, id] of ids.entries()) {
      const angle = (index / ids.length) * Math.PI * 2 - Math.PI / 2 + (ids.length <= 3 ? .72 : .13) + ring * .38;
      result.set(id, { x: center.x + radii[0] * Math.cos(angle), y: center.y + radii[1] * Math.sin(angle) });
    }
  }
  return result;
}

function cropped(label, limit) {
  return label === 'Hugging Face Transformers' ? 'Transformers' : label.length > limit ? `${label.slice(0, limit - 1)}…` : label;
}

function renderStage(root, graph, selected, selectedEdge, focus, viewport) {
  const scene = root.querySelector('#graph-scene');
  const { nodes, edges } = graph;
  const compact = Boolean(focus && root.clientWidth < 600);
  const layout = positions(nodes, edges, focus, compact);
  const named = focus ? 21 : 13;
  const lines = edges.map((edge, index) => {
    const a = layout.get(edge.from);
    const b = layout.get(edge.to);
    if (!a || !b) return '';
    const distance = Math.hypot(b.x - a.x, b.y - a.y);
    const ux = (b.x - a.x) / distance;
    const uy = (b.y - a.y) / distance;
    if (!distance) return '';
    const x1 = a.x + ux * (a === center ? 23 : 16);
    const y1 = a.y + uy * (a === center ? 23 : 16);
    const x2 = b.x - ux * (b === center ? 26 : 18);
    const y2 = b.y - uy * (b === center ? 26 : 18);
    const active = selectedEdge ? edge.id === selectedEdge : edge.from === selected || edge.to === selected;
    const weight = Math.min(5, 1 + Math.log2(edge.sources.length) * .42);
    const path = `M${x1},${y1} L${x2},${y2}`;
    return `<g class="map-edge${active ? ' is-related' : ''}" data-map-edge="${esc(edge.id)}">
      <title>${esc(edge.label)} · ${edge.sources.length} 份来源</title><path class="map-edge-hit" d="${path}"/><path class="map-edge-line" d="${path}" stroke-width="${active ? weight + .6 : weight}" ${edge.directional ? `marker-end="url(#${active ? 'arrow-active' : 'arrow-idle'})"` : ''}/>
      ${focus && (edge.directional || edge.id === selectedEdge) && index < 24 ? `<text class="map-edge-label" text-anchor="middle" x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 6}">${esc(edge.label)}</text>` : ''}</g>`;
  }).join('');
  const circles = nodes.map(node => {
    const point = layout.get(node.id);
    const isFocus = node.id === focus?.id;
    const isSelected = node.id === selected;
    return `<g class="map-node${isSelected ? ' is-selected' : ''}" data-map-node="${esc(node.id)}" role="button" tabindex="0" aria-label="${esc(node.label)}" aria-pressed="${isSelected}">
      <title>${esc(node.label)} · ${node.sources.length} 份来源</title>
      <circle class="map-ring" cx="${point.x}" cy="${point.y}" r="${isFocus ? 27 : 21}"/>
      <circle class="map-dot" cx="${point.x}" cy="${point.y}" r="${isFocus ? 20 : 15}" fill="${colors[node.kind]}"/>
      <circle cx="${point.x}" cy="${point.y}" r="${isFocus ? 5 : 3}" fill="#fff"/>
      <text text-anchor="middle" x="${point.x}" y="${point.y + (isFocus ? 44 : 34)}">${esc(cropped(node.label, named))}</text></g>`;
  }).join('');
  scene.innerHTML = `<svg id="map-svg" viewBox="${compact ? '100 65 720 465' : `0 0 ${width} ${height}`}" aria-label="可交互的知识关系图">
    <defs><marker id="arrow-idle" markerWidth="6" markerHeight="6" refX="5.5" refY="3" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L6 3L0 6Z" fill="#a7b4ac"/></marker><marker id="arrow-active" markerWidth="8" markerHeight="8" refX="7.5" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L8 4L0 8Z" fill="#537a63"/></marker></defs>
    <g id="map-plane" transform="translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})">${lines}${circles}</g></svg>`;
}

export function mountGraph(root, data, requested, requestedNode) {
  const type = Object.hasOwn(views, requested) ? requested : 'entities';
  const view = views[type];
  const graph = data[type];
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  const edges = new Map(graph.edges.map(edge => [edge.id, edge]));
  const saved = requestedNode ? null : savedViews.get(type);
  const initialFocus = (requestedNode && graph.nodes.find(node => encodeURIComponent(node.label) === requestedNode)?.id) ||
    graph.nodes.find(node => node.label === view.default)?.id || graph.nodes[0]?.id;
  let focusId = saved ? saved.focusId : initialFocus;
  let selectedId = saved ? saved.selectedId : focusId;
  let selectedEdge = saved?.selectedEdge || null;
  let origin = saved?.origin || '';
  let viewport = saved?.viewport || { x: 0, y: 0, zoom: 1 };
  let drag = null;
  const sourceLink = id => {
    const source = data.sources[id];
    return `<a href="#source/${id}" class="map-source"><strong>${esc(source.title)}</strong><small>${esc(source.collection)} ↗</small></a>`;
  };
  const title = `<header class="graph-head"><h1>知识图谱</h1><p>点开节点或连线，沿着关系回查原始资料。</p></header>`;
  const nav = `<nav class="graph-tabs" aria-label="图谱类型">${Object.entries(views).map(([id, item]) => `<a href="#graph/${id}" ${type === id ? 'aria-current="page"' : ''}>${item.label}</a>`).join('')}</nav>`;
  if (!nodes.size) {
    root.innerHTML = `${title}${nav}<div class="graph-empty"><h2>当前图谱没有节点</h2><a href="#sources">导入或整理资料</a></div>`;
    return;
  }
  const collections = [...new Set(Object.values(data.sources).map(source => source.collection))].sort();
  root.innerHTML = `${title}${nav}<div class="graph-toolbar"><div><strong>${view.label}</strong><p>${view.caption}</p></div>
    <div class="map-controls"><label>资料集合<select id="map-collection" aria-label="资料集合"><option value="">全部集合</option>${collections.map(name => `<option>${esc(name)}</option>`).join('')}</select></label><label>定位节点<select id="map-locate" aria-label="定位节点"></select></label></div></div>
    <div class="graph-layout"><section class="map-view" aria-label="关系画布"><div class="map-top"><span id="map-count" aria-live="polite"></span><div class="map-buttons"><button type="button" data-map-action="full">全图</button><button type="button" data-map-action="minus" aria-label="缩小图谱">−</button><button type="button" data-map-action="plus" aria-label="放大图谱">+</button><button type="button" data-map-action="reset">重置视野</button></div></div>
    <div id="graph-scene"></div><div class="map-legend"><span>拖动平移 · Ctrl + 滚轮缩放</span>${Object.entries(kinds).filter(([key]) => graph.nodes.some(node => node.kind === key)).map(([key, label]) => `<span><i class="color-${key}"></i>${label}</span>`).join('')}</div></section>
    <aside id="map-inspector" class="map-inspector" aria-label="关系详情"></aside></div>`;

  function selectedSources(ids) {
    return origin ? ids.filter(id => data.sources[id]?.collection === origin) : ids;
  }

  function filtered() {
    const filteredNodes = graph.nodes.filter(node => selectedSources(node.sources).length);
    const filteredEdges = graph.edges.map(edge => ({ ...edge, sources: selectedSources(edge.sources) })).filter(edge => edge.sources.length);
    return { nodes: filteredNodes, edges: filteredEdges };
  }

  function redraw(updateLocate = false) {
    savedViews.set(type, { focusId, selectedId, selectedEdge, origin, viewport });
    const eligible = filtered();
    const focus = eligible.nodes.find(node => node.id === focusId);
    const highlighted = eligible.nodes.find(node => node.id === selectedId);
    const relation = eligible.edges.find(edge => edge.id === selectedEdge);
    if (updateLocate) {
      const locate = root.querySelector('#map-locate');
      locate.innerHTML = '<option value="">选择节点</option>' + [...eligible.nodes].sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'))
        .map(node => `<option value="${esc(node.id)}" ${node.id === focusId ? 'selected' : ''}>${esc(node.label)}</option>`).join('');
    }
    const connected = focus ? eligible.edges.filter(edge => edge.from === focus.id || edge.to === focus.id) : [];
    const example = connected.slice(0, type === 'entities' ? 9 : 10);
    if (focus && relation && !example.some(edge => edge.id === relation.id)) example.unshift(relation);
    const first = new Set(example.flatMap(edge => [edge.from, edge.to]));
    if (focus) first.add(focus.id);
    const extra = type === 'entities' && root.clientWidth >= 600 && focus && first.size < 10 ? eligible.edges.filter(edge => (
      first.has(edge.from) !== first.has(edge.to)
    )).slice(0, 6) : [];
    const keep = new Set([...first, ...extra.flatMap(edge => [edge.from, edge.to])]);
    const shown = focus ? { nodes: eligible.nodes.filter(node => keep.has(node.id)), edges: [...example, ...extra] } : eligible;
    root.querySelector('#map-count').textContent = `显示 ${shown.nodes.length} / ${eligible.nodes.length} 节点 · ${shown.edges.length} 条连线`;
    renderStage(root, shown, selectedId, selectedEdge, focus, viewport);
    const subject = relation || highlighted || focus;
    const inspector = root.querySelector('#map-inspector');
    if (!subject) {
      inspector.innerHTML = `<h2>浏览关系</h2><p>${eligible.nodes.length ? '选择一个节点或一条连线以查看关联证据。' : '这个资料集合在当前图谱没有相关节点。'}</p>`;
      return;
    }
    const citations = selectedSources(subject.sources);
    const neighbors = highlighted ? eligible.edges.filter(edge => edge.from === highlighted.id || edge.to === highlighted.id) : [];
    inspector.innerHTML = relation ? `<div class="map-inspector-type">关系</div><h2>${esc(nodes.get(relation.from).label)} <span>${relation.directional ? '→' : '—'}</span> ${esc(nodes.get(relation.to).label)}</h2><p class="map-relation-label">${esc(relation.label)}</p>` :
      `<div class="map-inspector-type">${kinds[subject.kind]}</div><h2>${esc(subject.label)}</h2><div class="map-inspector-actions"><button type="button" data-map-action="focus">围绕此节点</button>${subject.pageId ? `<a href="#page/${subject.pageId}">打开知识页 ↗</a>` : ''}</div>
      <details open><summary>相邻关系（${neighbors.length}）</summary><div class="map-neighbors">${neighbors.map(edge => `<button type="button" data-relation="${esc(edge.id)}"><span>${esc(edge.label)} ${edge.directional ? (edge.from === subject.id ? '→' : '←') : '·'} ${esc(nodes.get(edge.from === subject.id ? edge.to : edge.from).label)}</span><small>${edge.sources.length} 份</small></button>`).join('')}</div></details>`;
    inspector.innerHTML += `<details class="map-evidence" open><summary>依据资料（${citations.length}）</summary>${citations.slice(0, 8).map(sourceLink).join('')}${citations.length > 8 ? `<details><summary>其余 ${citations.length - 8} 份</summary>${citations.slice(8).map(sourceLink).join('')}</details>` : ''}</details>`;
  }

  function changeViewport() {
    savedViews.set(type, { focusId, selectedId, selectedEdge, origin, viewport });
    root.querySelector('#map-plane')?.setAttribute('transform', `translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})`);
  }

  function zoom(scale) {
    const previous = viewport.zoom;
    viewport.zoom = Math.min(3.4, Math.max(.55, previous * scale));
    viewport.x = center.x - (center.x - viewport.x) * viewport.zoom / previous;
    viewport.y = center.y - (center.y - viewport.y) * viewport.zoom / previous;
    changeViewport();
  }

  function choose(id) {
    selectedId = id;
    selectedEdge = null;
    redraw();
  }

  root.querySelector('#map-collection').addEventListener('change', event => {
    origin = event.target.value;
    const eligible = filtered();
    const collectionNode = eligible.nodes.find(node => node.label === origin && node.kind === 'collection');
    if (collectionNode || !eligible.nodes.some(node => node.id === focusId)) focusId = collectionNode?.id || eligible.nodes[0]?.id;
    selectedId = focusId;
    selectedEdge = null;
    redraw(true);
  });
  root.querySelector('#map-locate').addEventListener('change', event => {
    focusId = event.target.value || null;
    viewport = { x: 0, y: 0, zoom: 1 };
    choose(focusId);
  });
  root.addEventListener('click', event => {
    const node = event.target.closest('[data-map-node]');
    const edge = event.target.closest('[data-map-edge], [data-relation]');
    const action = event.target.closest('[data-map-action]')?.dataset.mapAction;
    if (node) choose(node.dataset.mapNode);
    if (edge) {
      selectedEdge = edge.dataset.mapEdge || edge.dataset.relation;
      if (!edges.has(selectedEdge)) return;
      redraw();
    }
    if (action === 'minus' || action === 'plus') zoom(action === 'plus' ? 1.25 : .8);
    if (action === 'reset') {
      viewport = { x: 0, y: 0, zoom: 1 };
      changeViewport();
    }
    if (action === 'full' || action === 'focus') {
      focusId = action === 'full' ? null : selectedId;
      selectedId = focusId;
      selectedEdge = null;
      viewport = { x: 0, y: 0, zoom: 1 };
      redraw(true);
    }
  });
  root.addEventListener('keydown', event => {
    const node = event.target.closest('[data-map-node]');
    if (!node || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    choose(node.dataset.mapNode);
    root.querySelector('#map-inspector').setAttribute('tabindex', '-1');
    root.querySelector('#map-inspector').focus();
  });

  const scene = root.querySelector('#graph-scene');
  root.querySelector('#map-collection').value = origin;
  scene.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('[data-map-node], [data-map-edge]')) return;
    const svg = scene.querySelector('svg');
    const frame = svg.getBoundingClientRect();
    const scale = Math.min(frame.width / svg.viewBox.baseVal.width, frame.height / svg.viewBox.baseVal.height);
    drag = { x: event.clientX, y: event.clientY, initial: { ...viewport }, scale };
    scene.setPointerCapture(event.pointerId);
    scene.classList.add('dragging');
  });
  scene.addEventListener('pointermove', event => {
    if (!drag) return;
    viewport.x = drag.initial.x + (event.clientX - drag.x) / drag.scale;
    viewport.y = drag.initial.y + (event.clientY - drag.y) / drag.scale;
    changeViewport();
  });
  scene.addEventListener('lostpointercapture', () => {
    drag = null;
    scene.classList.remove('dragging');
  });
  scene.addEventListener('wheel', event => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    zoom(event.deltaY < 0 ? 1.12 : .89);
  }, { passive: false });
  redraw(true);
}

const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

const views = {
  entities: { label: '实体关系', caption: '查看项目、方法和产物之间有出处的关系。', default: 'GraphRAG' },
  topics: { label: '主题共现', caption: '两种主题在同一份资料中出现时连线，线越粗代表共同资料越多。', default: '检索策略' },
  projects: { label: '项目与主题', caption: '从项目出发，查看文档覆盖的主题与跨项目交集。', default: 'LlamaIndex' }
};
const kinds = { collection: '项目或资料集合', method: '方法', artifact: '产物', concept: '概念', topic: '主题' };
const colors = { collection: '#39735d', method: '#316891', artifact: '#9b601d', concept: '#615180', topic: '#356650' };

function positions(nodes, focus, width, height) {
  const result = new Map();
  const center = { x: width / 2, y: height / 2 };
  result.set(focus.id, center);
  const neighbors = nodes.filter(node => node.id !== focus.id);
  const rows = neighbors.length > 4 ? [.22, .78, .38, .62] : [.29, .71];
  for (const [index, node] of neighbors.entries()) {
    result.set(node.id, { x: width * (index % 2 ? .76 : .24), y: height * rows[Math.floor(index / 2)] });
  }
  return result;
}

function renderStage(scene, graph, selectedEdge, focus, viewport) {
  const width = Math.max(1, scene.clientWidth);
  const height = Math.max(1, scene.clientHeight);
  const { nodes, edges } = graph;
  const points = positions(nodes, focus, width, height);
  const nodeRadius = id => id === focus.id ? 20 : 12;
  const lines = edges.map(edge => {
    const a = points.get(edge.from);
    const b = points.get(edge.to);
    if (!a || !b) return '';
    const distance = Math.hypot(b.x - a.x, b.y - a.y);
    if (!distance) return '';
    const ux = (b.x - a.x) / distance;
    const uy = (b.y - a.y) / distance;
    const x1 = a.x + ux * (nodeRadius(edge.from) + 3);
    const y1 = a.y + uy * (nodeRadius(edge.from) + 3);
    const x2 = b.x - ux * (nodeRadius(edge.to) + 4);
    const y2 = b.y - uy * (nodeRadius(edge.to) + 4);
    const active = !selectedEdge || edge.id === selectedEdge;
    const weight = Math.min(5, 1 + Math.log2(edge.sources.length) * .42);
    const path = `M${x1},${y1} L${x2},${y2}`;
    const picked = edge.id === selectedEdge;
    const tag = `<foreignObject class="map-edge-label" aria-hidden="true" x="${(x1 + x2) / 2 - 54}" y="${(y1 + y2) / 2 - 14}" width="108" height="28"><span>${esc(edge.label)}</span></foreignObject>`;
    return `<g class="map-edge${active ? ' is-related' : ''}${picked ? ' is-picked' : ''}" data-map-edge="${esc(edge.id)}">
      <title>${esc(edge.label)} · ${edge.sources.length} 份来源</title><path class="map-edge-hit" d="${path}"/><path class="map-edge-line" d="${path}" stroke-width="${weight}" ${edge.directional ? `marker-end="url(#${active ? 'arrow-active' : 'arrow-idle'})"` : ''}/>${tag}</g>`;
  }).join('');
  const circles = nodes.map(node => {
    const point = points.get(node.id);
    const isFocus = node.id === focus.id;
    const r = nodeRadius(node.id);
    const labelWidth = Math.min(isFocus ? 260 : 192, width * (isFocus ? .68 : .43));
    const labelX = Math.max(2, Math.min(width - labelWidth - 2, point.x - labelWidth / 2));
    const above = !isFocus && point.y < height / 2;
    const labelY = point.y + (above ? -r - 53 : r + 7);
    return `<g class="map-node${isFocus ? ' is-selected' : ''}" data-map-node="${esc(node.id)}" role="button" tabindex="0" aria-label="${esc(node.label)}" aria-pressed="${isFocus}">
      <title>${esc(node.label)} · ${node.sources.length} 份来源</title>
      <circle class="map-ring" cx="${point.x}" cy="${point.y}" r="${r + 3}"/>
      <circle cx="${point.x}" cy="${point.y}" r="${r}" fill="${colors[node.kind]}"/>
      <circle cx="${point.x}" cy="${point.y}" r="${Math.min(4, r / 3)}" fill="#fff"/>
      <foreignObject class="map-node-label${above ? ' above' : ''}" aria-hidden="true" x="${labelX}" y="${labelY}" width="${labelWidth}" height="${isFocus ? 60 : 50}"><div><span>${esc(node.label)}</span></div></foreignObject></g>`;
  }).join('');
  scene.innerHTML = `<svg id="map-svg" class="map-focused" viewBox="0 0 ${width} ${height}" aria-label="可交互的知识关系图">
    <defs><marker id="arrow-idle" markerWidth="6" markerHeight="6" refX="5.5" refY="3" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L6 3L0 6Z" fill="#a7b4ac"/></marker><marker id="arrow-active" markerWidth="8" markerHeight="8" refX="7.5" refY="4" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L8 4L0 8Z" fill="#537a63"/></marker></defs>
    <g id="map-plane" transform="translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})">${lines}${circles}</g></svg>`;
}

function neighborhood(focus, connected, selectedEdge, nodes, limit) {
  const ranked = [...connected].sort((a, b) => Number(b.id === selectedEdge) - Number(a.id === selectedEdge) ||
    b.sources.length - a.sources.length);
  const neighbors = new Map();
  for (const edge of ranked) {
    const id = edge.from === focus.id ? edge.to : edge.from;
    if (id !== focus.id && !neighbors.has(id)) neighbors.set(id, edge);
    if (neighbors.size === limit) break;
  }
  return { nodes: [focus, ...[...neighbors.keys()].map(id => nodes.get(id))], edges: [...neighbors.values()] };
}

export function mountGraph(root, data, requested, requestedNode, storagePrefix) {
  const type = Object.hasOwn(views, requested) ? requested : 'entities';
  const view = views[type];
  const graph = data[type];
  const nodes = new Map(graph.nodes.map(node => [node.id, node]));
  const edges = new Map(graph.edges.map(edge => [edge.id, edge]));
  const key = `${storagePrefix}.${type}`;
  const entryHash = location.hash;
  let saved;
  try {
    const entry = history.state?.[key];
    saved = requestedNode ? (entry?.hash === entryHash ? entry.view : null) : JSON.parse(sessionStorage.getItem(key));
  } catch { /* Invalid saved state falls back to the initial node. */ }
  const initialFocus = (requestedNode && graph.nodes.find(node => encodeURIComponent(node.label) === requestedNode)?.id) ||
    graph.nodes.find(node => node.label === view.default)?.id || graph.nodes[0]?.id;
  let focusId = saved?.focusId ?? initialFocus;
  let selectedEdge = saved?.selectedEdge || null;
  let origin = saved?.origin || '';
  let viewport = saved?.viewport;
  if (!nodes.has(focusId) || !Number.isFinite(viewport?.x) || !Number.isFinite(viewport?.y) ||
      !Number.isFinite(viewport?.zoom) || viewport.zoom < .55 || viewport.zoom > 3.4) viewport = { x: 0, y: 0, zoom: 1 };
  let drag = null;
  const sourceLink = id => {
    const source = data.sources[id];
    return `<a href="#source/${id}" class="map-source"><strong>${esc(source.title)}</strong><small>${esc(source.collection)} ↗</small></a>`;
  };
  const title = `<header class="graph-head"><h1>知识图谱</h1></header>`;
  const nav = `<nav class="graph-tabs" aria-label="图谱类型">${Object.entries(views).map(([id, item]) => `<a href="#graph/${id}" ${type === id ? 'aria-current="page"' : ''}>${item.label}</a>`).join('')}</nav>`;
  if (!nodes.size) {
    root.innerHTML = `${title}${nav}<div class="graph-empty"><h2>当前图谱没有节点</h2><a href="#sources">导入或整理资料</a></div>`;
    return;
  }
  const collections = [...new Set(Object.values(data.sources).map(source => source.collection))].sort();
  if (origin && !collections.includes(origin)) origin = '';
  root.innerHTML = `${title}${nav}<div class="graph-toolbar">${type === 'topics' ? `<p>${view.caption}</p>` : ''}
    <div class="map-controls"><label>资料集合<select id="map-collection" aria-label="资料集合"><option value="">全部集合</option>${collections.map(name => `<option>${esc(name)}</option>`).join('')}</select></label><label>定位节点<select id="map-locate" aria-label="定位节点"></select></label></div></div>
    <div class="graph-layout"><section class="map-view" aria-label="关系画布"><div class="map-top"><span id="map-count" aria-live="polite"></span><div class="map-buttons"><button type="button" data-map-action="minus" aria-label="缩小图谱">−</button><button type="button" data-map-action="plus" aria-label="放大图谱">+</button><button type="button" data-map-action="reset">重置视野</button></div></div>
    <div id="graph-scene"></div><div class="map-legend"><span>拖动平移 · Ctrl + 滚轮缩放 · 点击连线查看关系</span>${Object.entries(kinds).filter(([key]) => graph.nodes.some(node => node.kind === key)).map(([key, label]) => `<span><i class="color-${key}"></i>${label}</span>`).join('')}</div></section>
    <aside id="map-inspector" class="map-inspector" aria-label="关系详情"></aside></div>`;
  const scene = root.querySelector('#graph-scene');

  function saveView() {
    const view = { focusId, selectedEdge, origin, viewport };
    try {
      sessionStorage.setItem(key, JSON.stringify(view));
      if (requestedNode && location.hash === entryHash) {
        history.replaceState({ ...history.state, [key]: { hash: entryHash, view } }, '');
      }
    } catch { /* The graph remains usable when browser storage is unavailable. */ }
  }

  function selectedSources(ids) {
    return origin ? ids.filter(id => data.sources[id]?.collection === origin) : ids;
  }

  function filtered() {
    const filteredNodes = graph.nodes.filter(node => selectedSources(node.sources).length);
    const ids = new Set(filteredNodes.map(node => node.id));
    const filteredEdges = graph.edges.filter(edge => ids.has(edge.from) && ids.has(edge.to))
      .map(edge => ({ ...edge, sources: selectedSources(edge.sources) })).filter(edge => edge.sources.length);
    return { nodes: filteredNodes, edges: filteredEdges };
  }

  function drawMap(eligible, focus, relation) {
    if (!focus) {
      root.querySelector('#map-count').textContent = '没有匹配节点';
      scene.innerHTML = '<div class="map-empty">请选择其他资料集合。</div>';
      return;
    }
    const connected = eligible.edges.filter(edge => edge.from === focus.id || edge.to === focus.id);
    const shown = neighborhood(focus, connected, relation?.id, nodes, scene.clientWidth < 560 ? 4 : 8);
    root.querySelector('#map-count').textContent = `节点聚焦 · 展开 ${shown.nodes.length - 1} 个相邻节点`;
    renderStage(scene, shown, relation?.id, focus, viewport);
  }

  function redraw(updateLocate = false) {
    const eligible = filtered();
    const focus = eligible.nodes.find(node => node.id === focusId) ||
      eligible.nodes.find(node => node.id === initialFocus) || eligible.nodes[0];
    if (focus?.id !== focusId) viewport = { x: 0, y: 0, zoom: 1 };
    focusId = focus?.id;
    const relation = eligible.edges.find(edge => edge.id === selectedEdge && (edge.from === focusId || edge.to === focusId));
    selectedEdge = relation?.id || null;
    saveView();
    if (updateLocate) {
      const locate = root.querySelector('#map-locate');
      locate.disabled = !focus;
      locate.innerHTML = focus ? [...eligible.nodes].sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'))
        .map(node => `<option value="${esc(node.id)}" ${node.id === focusId ? 'selected' : ''}>${esc(node.label)}</option>`).join('')
        : '<option value="">没有匹配节点</option>';
      for (const button of root.querySelectorAll('.map-buttons button')) button.disabled = !focus;
    }
    drawMap(eligible, focus, relation);
    const subject = relation || focus;
    const inspector = root.querySelector('#map-inspector');
    if (!subject) {
      inspector.innerHTML = '<h2>关系详情</h2><p>这个资料集合在当前图谱没有相关节点。</p>';
      return;
    }
    const citations = selectedSources(subject.sources);
    const neighbors = eligible.edges.filter(edge => edge.from === focusId || edge.to === focusId);
    inspector.innerHTML = relation ? `<div class="map-inspector-type">关系</div><h2>${esc(nodes.get(relation.from).label)} <span>${relation.directional ? '→' : '—'}</span> ${esc(nodes.get(relation.to).label)}</h2><p class="map-relation-label">${esc(relation.label)}</p><div class="map-inspector-actions"><button type="button" data-map-action="focus">返回节点详情</button></div>` :
      `<div class="map-inspector-type">${kinds[subject.kind]}</div><h2>${esc(subject.label)}</h2>${subject.pageId ? `<div class="map-inspector-actions"><a href="#page/${subject.pageId}">打开知识页 ↗</a></div>` : ''}
      <details open><summary>相邻关系（${neighbors.length}）</summary><div class="map-neighbors">${neighbors.map(edge => `<button type="button" data-relation="${esc(edge.id)}"><span>${esc(edge.label)} ${edge.directional ? (edge.from === subject.id ? '→' : '←') : '·'} ${esc(nodes.get(edge.from === subject.id ? edge.to : edge.from).label)}</span><small>${edge.sources.length} 份</small></button>`).join('')}</div></details>`;
    inspector.innerHTML += `<details class="map-evidence" open><summary>依据资料（${citations.length}）</summary>${citations.slice(0, 8).map(sourceLink).join('')}${citations.length > 8 ? `<details><summary>其余 ${citations.length - 8} 份</summary>${citations.slice(8).map(sourceLink).join('')}</details>` : ''}</details>`;
  }

  function changeViewport(persist = true) {
    if (persist) saveView();
    root.querySelector('#map-plane')?.setAttribute('transform', `translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})`);
  }

  function zoom(scale) {
    const center = { x: scene.clientWidth / 2, y: scene.clientHeight / 2 };
    const previous = viewport.zoom;
    viewport.zoom = Math.min(3.4, Math.max(.55, previous * scale));
    viewport.x = center.x - (center.x - viewport.x) * viewport.zoom / previous;
    viewport.y = center.y - (center.y - viewport.y) * viewport.zoom / previous;
    changeViewport();
  }

  function choose(id) {
    focusId = id;
    selectedEdge = null;
    viewport = { x: 0, y: 0, zoom: 1 };
    redraw(true);
  }

  root.querySelector('#map-collection').addEventListener('change', event => {
    origin = event.target.value;
    const eligible = filtered();
    const collectionNode = eligible.nodes.find(node => node.label === origin && node.kind === 'collection');
    choose(collectionNode?.id || focusId);
  });
  root.querySelector('#map-locate').addEventListener('change', event => {
    choose(event.target.value);
  });
  root.addEventListener('click', event => {
    const node = event.target.closest('[data-map-node]');
    const edge = event.target.closest('[data-map-edge], [data-relation]');
    const action = event.target.closest('[data-map-action]')?.dataset.mapAction;
    if (node) choose(node.dataset.mapNode);
    if (edge) {
      const relation = edges.get(edge.dataset.mapEdge || edge.dataset.relation);
      if (!relation) return;
      selectedEdge = relation.id;
      redraw(true);
    }
    if (action === 'minus' || action === 'plus') zoom(action === 'plus' ? 1.25 : .8);
    if (action === 'reset') {
      viewport = { x: 0, y: 0, zoom: 1 };
      changeViewport();
    }
    if (action === 'focus') choose(focusId);
  });
  root.addEventListener('keydown', event => {
    const node = event.target.closest('[data-map-node]');
    if (!node || !['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    choose(node.dataset.mapNode);
    root.querySelector('#map-inspector').setAttribute('tabindex', '-1');
    root.querySelector('#map-inspector').focus();
  });

  root.querySelector('#map-collection').value = origin;
  scene.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.target.closest('[data-map-node], [data-map-edge]')) return;
    const svg = scene.querySelector('svg');
    if (!svg) return;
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
    changeViewport(false);
  });
  scene.addEventListener('lostpointercapture', () => {
    if (drag) saveView();
    drag = null;
    scene.classList.remove('dragging');
  });
  scene.addEventListener('wheel', event => {
    if (!focusId || (!event.ctrlKey && !event.metaKey)) return;
    event.preventDefault();
    zoom(event.deltaY < 0 ? 1.12 : .89);
  }, { passive: false });
  redraw(true);
  const observer = new ResizeObserver(() => {
    const eligible = filtered();
    drawMap(eligible, eligible.nodes.find(node => node.id === focusId), eligible.edges.find(edge => edge.id === selectedEdge));
  });
  observer.observe(scene);
  window.addEventListener('pagehide', saveView);
  return () => {
    if (drag) saveView();
    observer.disconnect();
    window.removeEventListener('pagehide', saveView);
  };
}

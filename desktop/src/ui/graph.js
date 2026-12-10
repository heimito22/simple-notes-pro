// Visualização em gráfico (desktop) — inspirada no Graph View do Obsidian, adaptada ao Simple Notes Pro.
// Relações reais: tags compartilhadas (#) e menções ao título de outra nota no texto. Sem links inventados.
(function (root) {
  'use strict';

  var CFG_KEY = 'sn_graph_cfg';
  var defCfg = { showOrphans: true, showLabels: true, showArrows: false, local: false, depth: 1, query: '' };
  function loadCfg() {
    try { var s = JSON.parse(localStorage.getItem(CFG_KEY) || '{}'); return Object.assign({}, defCfg, s); } catch (e) { return Object.assign({}, defCfg); }
  }
  function saveCfg() { try { localStorage.setItem(CFG_KEY, JSON.stringify({ showOrphans: state.cfg.showOrphans, showLabels: state.cfg.showLabels, showArrows: state.cfg.showArrows, local: state.cfg.local, depth: state.cfg.depth })); } catch (e) {} }

  var state = {
    ctx: null, nodes: [], links: [], allNodes: [], allLinks: [],
    w: 1000, h: 600, panX: 0, panY: 0, scale: 1,
    drag: null, hoverId: null, focusId: null, selectedId: null,
    raf: 0, anim: 0, builtKey: '', cfg: loadCfg()
  };

  var $ = function (id) { return document.getElementById(id); };
  function T(s) { return (window.I18N && window.I18N.T) ? window.I18N.T(s) : s; }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function plain(html) { var d = document.createElement('div'); d.innerHTML = String(html || ''); return (d.textContent || d.innerText || '').replace(/\s+/g, ' ').trim(); }
  function normTitle(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function trunc(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }
  function css(name, fb) { var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim(); return v || fb; }

  function getFiltered(ctx) {
    try { if (window.snNotas && window.snNotas.filtrados) { var r = window.snNotas.filtrados(ctx); if (r && Array.isArray(r.notas)) return r.notas; } }
    catch (e) {}
    var store = ctx.store || {}, q = String(ctx.query || '').toLowerCase(), view = ctx.view, pastaAtiva = ctx.pastaAtiva;
    var notas = (store.notas || []).slice();
    if (q) notas = notas.filter(function (n) { return (n.titulo || '').toLowerCase().indexOf(q) !== -1 || plain(n.conteudo || '').toLowerCase().indexOf(q) !== -1; });
    var tags = (window.snNotas && window.snNotas.getTagsFiltro) ? window.snNotas.getTagsFiltro() : [];
    if (tags.length && ctx.TagsSync) notas = notas.filter(function (n) { return ctx.TagsSync.temTodasAsTags(n.conteudo || '', tags); });
    if (view === 'fixadas') notas = notas.filter(function (n) { return n.fixada; });
    if (view === 'pasta' && pastaAtiva && !q && !tags.length) notas = notas.filter(function (n) { return n.pastaId === pastaAtiva; });
    return notas;
  }

  function buildData(ctx) {
    var notas = getFiltered(ctx);
    var Tags = ctx.TagsSync || root.TagsSync || null;
    var byId = {}, nodes = [], titleMap = [];
    notas.forEach(function (n) {
      var id = String(n.id);
      var title = String(n.titulo || '').trim() || T('Sem título');
      var tags = Tags && Tags.extrairTags ? Tags.extrairTags(n.conteudo || '') : [];
      var text = plain(n.conteudo || '').toLowerCase();
      var node = { id: id, title: title, norm: normTitle(title), tags: tags, text: text, fixada: !!n.fixada, degree: 0, x: 0, y: 0, vx: 0, vy: 0, r: 16 };
      nodes.push(node); byId[id] = node;
      if (node.norm.length >= 3) titleMap.push({ id: id, norm: node.norm, title: title });
    });
    titleMap.sort(function (a, b) { return b.norm.length - a.norm.length; });

    var pair = {};
    function addLink(a, b, kind, from, to) {
      if (a === b) return;
      var key = a < b ? a + '|' + b : b + '|' + a;
      if (!pair[key]) pair[key] = { source: a < b ? a : b, target: a < b ? b : a, kinds: {}, strength: 0, mentionFrom: null };
      if (!pair[key].kinds[kind]) { pair[key].kinds[kind] = 1; pair[key].strength += 1; } else pair[key].kinds[kind] += 1;
      if (kind === 'mention' && from && to) pair[key].mentionFrom = from;
    }

    // tags compartilhadas (relação real existente)
    var tagIndex = {};
    nodes.forEach(function (n) {
      var seen = {};
      (n.tags || []).forEach(function (t) { var k = String(t || '').toLowerCase(); if (!k || seen[k]) return; seen[k] = true; (tagIndex[k] || (tagIndex[k] = [])).push(n.id); });
    });
    Object.keys(tagIndex).forEach(function (tag) {
      var arr = tagIndex[tag];
      for (var i = 0; i < arr.length; i++) for (var j = i + 1; j < arr.length; j++) addLink(arr[i], arr[j], 'tag');
    });

    // menção ao título de outra nota (relação real no conteúdo)
    nodes.forEach(function (n) {
      var hay = ' ' + n.text + ' ';
      for (var i = 0; i < titleMap.length; i++) {
        var tm = titleMap[i];
        if (tm.id === n.id) continue;
        if (hay.indexOf(tm.norm) !== -1) addLink(n.id, tm.id, 'mention', n.id, tm.id);
      }
    });

    var links = Object.keys(pair).map(function (k) { return pair[k]; });
    var degree = {};
    links.forEach(function (l) { degree[l.source] = (degree[l.source] || 0) + 1; degree[l.target] = (degree[l.target] || 0) + 1; });
    nodes.forEach(function (n) {
      n.degree = degree[n.id] || 0;
      n.r = Math.max(12, Math.min(28, 13 + n.degree * 2.2 + Math.min(8, (n.tags || []).length)));
    });
    return { nodes: nodes, links: links, byId: byId };
  }

  function computeVisible() {
    var nodes = state.allNodes.slice();
    var links = state.allLinks.slice();
    var cfg = state.cfg;
    var q = normTitle(cfg.query || '');
    if (q) {
      nodes = nodes.filter(function (n) { return n.norm.indexOf(q) !== -1 || (n.tags || []).some(function (t) { return String(t).toLowerCase().indexOf(q) !== -1; }); });
    }
    var keep = {};
    nodes.forEach(function (n) { keep[n.id] = true; });
    links = links.filter(function (l) { return keep[l.source] && keep[l.target]; });

    if (cfg.local && state.focusId && keep[state.focusId]) {
      var dist = {}; dist[state.focusId] = 0;
      var depth = Math.max(1, Math.min(3, parseInt(cfg.depth, 10) || 1));
      for (var d = 0; d < depth; d++) {
        links.forEach(function (l) {
          var ds = dist[l.source], dt = dist[l.target];
          if (ds === d && dt == null) dist[l.target] = d + 1;
          if (dt === d && ds == null) dist[l.source] = d + 1;
        });
      }
      nodes = nodes.filter(function (n) { return dist[n.id] != null; });
      keep = {}; nodes.forEach(function (n) { keep[n.id] = true; });
      links = links.filter(function (l) { return keep[l.source] && keep[l.target]; });
    }

    if (!cfg.showOrphans) {
      var deg = {};
      links.forEach(function (l) { deg[l.source] = 1; deg[l.target] = 1; });
      nodes = nodes.filter(function (n) { return deg[n.id]; });
      keep = {}; nodes.forEach(function (n) { keep[n.id] = true; });
      links = links.filter(function (l) { return keep[l.source] && keep[l.target]; });
    }

    // recompute degree for visible graph
    var vd = {};
    links.forEach(function (l) { vd[l.source] = (vd[l.source] || 0) + 1; vd[l.target] = (vd[l.target] || 0) + 1; });
    nodes.forEach(function (n) { n.vDegree = vd[n.id] || 0; });
    return { nodes: nodes, links: links };
  }

  function layout(nodes, links, w, h) {
    if (!nodes.length) return;
    var cx = w / 2, cy = h / 2;
    var byId = {};
    nodes.forEach(function (n, i) {
      byId[n.id] = n;
      if (!isFinite(n.x) || (n.x === 0 && n.y === 0)) {
        var a = (i / Math.max(1, nodes.length)) * Math.PI * 2;
        var ring = 70 + (i % 7) * 34;
        n.x = cx + Math.cos(a) * ring;
        n.y = cy + Math.sin(a) * ring;
      }
      n.vx = n.vx || 0; n.vy = n.vy || 0;
    });

    var iters = Math.min(260, 90 + nodes.length * 6);
    for (var it = 0; it < iters; it++) {
      var alpha = 1 - it / iters;
      for (var i = 0; i < nodes.length; i++) {
        for (var j = i + 1; j < nodes.length; j++) {
          var a = nodes[i], b = nodes[j];
          var dx = a.x - b.x || ((i + j) % 2 ? 0.1 : -0.1);
          var dy = a.y - b.y || ((i * 3) % 2 ? 0.1 : -0.1);
          var d2 = dx * dx + dy * dy;
          var d = Math.sqrt(d2) || 0.1;
          var minD = (a.r + b.r) + 34;
          var force = (2400 * alpha) / Math.max(120, d2);
          if (d < minD) force += (minD - d) * 0.08 * alpha;
          var ux = dx / d, uy = dy / d;
          a.vx += ux * force; a.vy += uy * force;
          b.vx -= ux * force; b.vy -= uy * force;
        }
      }
      for (var li = 0; li < links.length; li++) {
        var l = links[li], a = byId[l.source], b = byId[l.target];
        if (!a || !b) continue;
        var dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
        var target = 125 - Math.min(35, (l.strength - 1) * 10);
        var f = (d - target) * 0.0065 * alpha;
        var ux = dx / d, uy = dy / d;
        a.vx += ux * f; a.vy += uy * f; b.vx -= ux * f; b.vy -= uy * f;
      }
      for (var k = 0; k < nodes.length; k++) {
        var n = nodes[k];
        n.vx += (cx - n.x) * 0.0028 * alpha;
        n.vy += (cy - n.y) * 0.0028 * alpha;
        n.vx *= 0.82; n.vy *= 0.82;
        n.x += n.vx; n.y += n.vy;
        var pad = n.r + 30;
        n.x = Math.max(pad, Math.min(w - pad, n.x));
        n.y = Math.max(pad, Math.min(h - pad, n.y));
      }
    }
    nodes.forEach(function (n) { n.vx = 0; n.vy = 0; });
  }

  function nodeColor(n) {
    if (n.tags && n.tags.length && root.TagsSync && root.TagsSync.corDaTag) return root.TagsSync.corDaTag(n.tags[0]);
    return n.fixada ? '#34C759' : '#7C5CFC';
  }
  function edgeColor(l) {
    var hasTag = !!l.kinds.tag, hasMention = !!l.kinds.mention;
    if (hasTag && hasMention) return 'rgba(160,140,255,.72)';
    if (hasMention) return 'rgba(79,195,247,.62)';
    return 'rgba(124,92,252,.55)';
  }
  function edgeLabel(l) {
    var parts = [];
    if (l.kinds.tag) parts.push(T('Tag compartilhada'));
    if (l.kinds.mention) parts.push(T('Menção no texto'));
    return parts.join(' + ');
  }

  function fitToView() {
    var nodes = state.nodes;
    if (!nodes.length) { state.scale = 1; state.panX = 0; state.panY = 0; return; }
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    nodes.forEach(function (n) { minX = Math.min(minX, n.x - n.r - 24); minY = Math.min(minY, n.y - n.r - 24); maxX = Math.max(maxX, n.x + n.r + 90); maxY = Math.max(maxY, n.y + n.r + 36); });
    var bw = Math.max(1, maxX - minX), bh = Math.max(1, maxY - minY);
    var pad = 28;
    var s = Math.min((state.w - pad * 2) / bw, (state.h - pad * 2) / bh);
    state.scale = Math.max(0.25, Math.min(2.2, s));
    state.panX = (state.w - bw * state.scale) / 2 - minX * state.scale;
    state.panY = (state.h - bh * state.scale) / 2 - minY * state.scale;
  }

  function applyTransform() {
    var g = $('graphViewport');
    if (g) g.setAttribute('transform', 'translate(' + state.panX.toFixed(2) + ',' + state.panY.toFixed(2) + ') scale(' + state.scale.toFixed(4) + ')');
  }

  function connectedSet(id) {
    var set = {};
    if (!id) return set;
    set[id] = true;
    state.links.forEach(function (l) { if (l.source === id) set[l.target] = true; if (l.target === id) set[l.source] = true; });
    return set;
  }

  function renderSvg() {
    var svg = $('graphSvg');
    if (!svg) return;
    var nodes = state.nodes, links = state.links;
    var active = state.hoverId || state.selectedId || null;
    var conn = connectedSet(active);
    var localFocus = (state.cfg.local && state.focusId) ? state.focusId : null;
    var q = normTitle(state.cfg.query || '');

    var linkSvg = '';
    for (var i = 0; i < links.length; i++) {
      var l = links[i], a = findNode(l.source), b = findNode(l.target);
      if (!a || !b) continue;
      var dim = active && !conn[l.source] && !conn[l.target];
      var hi = active && (l.source === active || l.target === active);
      var col = edgeColor(l);
      var sw = (1.2 + Math.min(2.2, (l.strength - 1) * 0.8)) + (hi ? 1 : 0);
      var op = dim ? 0.07 : (hi ? 0.95 : 0.45);
      var marker = '';
      var x1 = a.x, y1 = a.y, x2 = b.x, y2 = b.y;
      if (state.cfg.showArrows && l.kinds.mention && l.mentionFrom) {
        var fromN = (l.mentionFrom === a.id) ? a : b;
        var toN = (l.mentionFrom === a.id) ? b : a;
        var dx = toN.x - fromN.x, dy = toN.y - fromN.y, dd = Math.sqrt(dx * dx + dy * dy) || 1;
        var ux = dx / dd, uy = dy / dd;
        x1 = fromN.x + ux * (fromN.r + 2); y1 = fromN.y + uy * (fromN.r + 2);
        x2 = toN.x - ux * (toN.r + 8); y2 = toN.y - uy * (toN.r + 8);
        marker = ' marker-end="url(#g-arrow)"';
      }
      linkSvg += '<line class="graph-link" x1="' + x1.toFixed(1) + '" y1="' + y1.toFixed(1) + '" x2="' + x2.toFixed(1) + '" y2="' + y2.toFixed(1) + '" stroke="' + col + '" stroke-width="' + sw.toFixed(2) + '" stroke-opacity="' + op.toFixed(2) + '"' + marker + ' data-kind="' + esc(edgeLabel(l)) + '"></line>';
    }

    var nodeSvg = '';
    for (var j = 0; j < nodes.length; j++) {
      var n = nodes[j];
      var dimN = active && !conn[n.id];
      var isFocus = n.id === localFocus;
      var isSel = n.id === state.selectedId;
      var isMatch = q && (n.norm.indexOf(q) !== -1 || (n.tags || []).some(function (t) { return String(t).toLowerCase().indexOf(q) !== -1; }));
      var fill = nodeColor(n);
      var stroke = isSel ? css('--azul', '#4da3ff') : (isFocus ? '#4FC3F7' : 'rgba(255,255,255,.18)');
      var strokeW = (isSel || isFocus) ? 2.6 : 1.2;
      var glow = (isSel || isFocus || isMatch) ? ' filter="url(#g-glow)"' : '';
      var cls = 'graph-node' + (dimN ? ' dim' : '') + (isSel ? ' selected' : '') + (isFocus ? ' hl' : '') + (isMatch ? ' is-search' : '');
      var label = esc(trunc(n.title, 28));
      var showLabel = state.cfg.showLabels || isSel || isFocus || isMatch || conn[n.id];
      var labelSvg = showLabel ? '<text x="' + (n.x + n.r + 8).toFixed(1) + '" y="' + (n.y + 4).toFixed(1) + '">' + label + '</text>' : '';
      nodeSvg += '<g class="' + cls + '" data-id="' + esc(n.id) + '" transform="translate(0,0)" tabindex="0" role="button" aria-label="' + esc(n.title) + '">' +
        '<circle cx="' + n.x.toFixed(1) + '" cy="' + n.y.toFixed(1) + '" r="' + n.r.toFixed(1) + '" fill="' + fill + '" fill-opacity="0.92" stroke="' + stroke + '" stroke-width="' + strokeW + '"' + glow + '></circle>' +
        labelSvg + '</g>';
    }

    svg.innerHTML =
      '<defs>' +
        '<marker id="g-arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="rgba(180,180,200,.55)"></path></marker>' +
        '<filter id="g-glow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="4" flood-color="#7C5CFC" flood-opacity="0.55"/></filter>' +
      '</defs>' +
      '<rect x="0" y="0" width="' + state.w + '" height="' + state.h + '" fill="transparent"></rect>' +
      '<g id="graphViewport" transform="translate(' + state.panX.toFixed(2) + ',' + state.panY.toFixed(2) + ') scale(' + state.scale.toFixed(4) + ')">' +
      '<g class="graph-links">' + linkSvg + '</g>' +
      '<g class="graph-nodes">' + nodeSvg + '</g>' +
      '</g>';
    bindNodeEvents();
  }

  function findNode(id) { for (var i = 0; i < state.nodes.length; i++) if (state.nodes[i].id === id) return state.nodes[i]; return null; }

  function bindNodeEvents() {
    var svg = $('graphSvg');
    if (!svg || svg._graphBound) return;
    svg._graphBound = true;

    svg.addEventListener('click', function (e) {
      if (state._suppressClick) { state._suppressClick = false; return; }
      if (e.target.closest && e.target.closest('.graph-ctl')) return;
      var node = e.target.closest ? e.target.closest('.graph-node') : null;
      if (node && node.getAttribute('data-id')) { selectNode(node.getAttribute('data-id')); }
      else { state.selectedId = null; renderSvg(); applyTransform(); renderDetails(); }
    });

    svg.addEventListener('dblclick', function (e) {
      var node = e.target.closest ? e.target.closest('.graph-node') : null;
      if (node && node.getAttribute('data-id')) { e.preventDefault(); openNote(node.getAttribute('data-id')); }
    });

    svg.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var node = e.target.closest ? e.target.closest('.graph-node') : null;
      if (node && node.getAttribute('data-id')) { e.preventDefault(); selectNode(node.getAttribute('data-id')); openNote(node.getAttribute('data-id')); }
    });

    svg.addEventListener('pointermove', function (e) {
      if (state.drag) return;
      var node = e.target.closest ? e.target.closest('.graph-node') : null;
      var id = node ? node.getAttribute('data-id') : null;
      if (id !== state.hoverId) { state.hoverId = id; renderSvg(); applyTransform(); }
    });
    svg.addEventListener('mouseleave', function () { if (state.hoverId && !state.drag) { state.hoverId = null; renderSvg(); applyTransform(); } });

    svg.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      var nodeEl = e.target.closest && e.target.closest('.graph-node');
      if (nodeEl && nodeEl.getAttribute('data-id')) {
        var id = nodeEl.getAttribute('data-id');
        var n = findNode(id);
        if (n) {
          state.drag = { type: 'node', id: id, startX: e.clientX, startY: e.clientY, ox: n.x, oy: n.y, moved: false };
          svg.setPointerCapture(e.pointerId);
          e.preventDefault();
        }
        return;
      }
      state.drag = { type: 'pan', startX: e.clientX, startY: e.clientY, ox: state.panX, oy: state.panY, moved: false };
      svg.setPointerCapture(e.pointerId);
    });

    svg.addEventListener('pointermove', function (e) {
      if (!state.drag) return;
      var dx = e.clientX - state.drag.startX;
      var dy = e.clientY - state.drag.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) state.drag.moved = true;
      if (state.drag.type === 'pan') {
        state.panX = state.drag.ox + dx;
        state.panY = state.drag.oy + dy;
        applyTransform();
      } else {
        var n = findNode(state.drag.id);
        if (n) {
          n.x = state.drag.ox + dx / state.scale;
          n.y = state.drag.oy + dy / state.scale;
          renderSvg(); applyTransform();
        }
      }
    });

    function endDrag() {
      if (state.drag && state.drag.moved) state._suppressClick = true;
      state.drag = null;
    }
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);

    svg.addEventListener('wheel', function (e) {
      e.preventDefault();
      var rect = svg.getBoundingClientRect();
      var mx = e.clientX - rect.left;
      var my = e.clientY - rect.top;
      var old = state.scale;
      var factor = e.deltaY < 0 ? 1.1 : 0.9;
      state.scale = Math.max(0.2, Math.min(3.2, state.scale * factor));
      var k = state.scale / old;
      state.panX = mx - (mx - state.panX) * k;
      state.panY = my - (my - state.panY) * k;
      applyTransform();
    }, { passive: false });
  }

  function selectNode(id) {
    state.selectedId = id;
    state.focusId = id;
    syncControls();
    if (state.cfg.local) { rebuildVisible(true); return; }
    renderSvg(); applyTransform(); renderDetails();
  }

  function openNote(id) {
    var ctx = state.ctx; if (!ctx) return;
    state.selectedId = id; state.focusId = id;
    if (window.snNotas && window.snNotas.abrir) window.snNotas.abrir(ctx, 'nota', id);
  }

  function noteById(id) { var s = (state.ctx && state.ctx.store) || {}; return (s.notas || []).find(function (n) { return String(n.id) === String(id); }); }

  function renderDetails() {
    var box = $('graphDetail');
    if (!box) return;
    var n = state.selectedId ? findNode(state.selectedId) : null;
    if (!n) { n = state.focusId ? findNode(state.focusId) : null; }
    if (!n) {
      box.innerHTML = '<div class="graph-detail-empty">' + esc(T('Selecione uma nota para ver detalhes.')) + '</div>';
      return;
    }
    var links = state.links.filter(function (l) { return l.source === n.id || l.target === n.id; });
    var neighbors = links.map(function (l) {
      var otherId = l.source === n.id ? l.target : l.source;
      var other = findNode(otherId) || (state.allNodes.find(function (x) { return x.id === otherId; }));
      return { id: otherId, title: other ? other.title : otherId, kinds: l.kinds };
    }).sort(function (a, b) { return a.title.localeCompare(b.title); });

    var pills = '';
    if (n.tags && n.tags.length) {
      pills = '<div class="graph-detail-tags">' + n.tags.slice(0, 8).map(function (t) {
        var c = (root.TagsSync && root.TagsSync.corDaTag) ? root.TagsSync.corDaTag(t) : '#7C5CFC';
        return '<span class="graph-tag" style="--tc:' + esc(c) + '">#' + esc(t) + '</span>';
      }).join('') + '</div>';
    }
    var rels = neighbors.length ? ('<div class="graph-detail-list">' + neighbors.map(function (nb) {
      return '<button type="button" class="graph-rel" data-open-note="' + esc(nb.id) + '"><span class="graph-rel-title">' + esc(trunc(nb.title, 44)) + '</span><span class="graph-rel-kind">' + esc(edgeLabel({ kinds: nb.kinds })) + '</span></button>';
    }).join('') + '</div>') : '<div class="graph-detail-empty">' + esc(T('Nenhuma conexão nesta nota.')) + '</div>';

    box.innerHTML =
      '<div class="graph-detail-head">' +
        '<div class="graph-detail-title">' + esc(n.title) + '</div>' +
        '<div class="graph-detail-meta">' + esc(String(n.vDegree || neighbors.length)) + ' ' + esc((n.vDegree || neighbors.length) === 1 ? T('conexão') : T('conexões')) + (n.fixada ? ' · ' + esc(T('Fixada')) : '') + '</div>' +
      '</div>' +
      pills +
      '<div class="graph-detail-actions">' +
        '<button type="button" class="btn" id="graphOpenSelected" data-open-note="' + esc(n.id) + '">' + esc(T('Abrir nota')) + '</button>' +
        '<button type="button" class="btn ghost" id="graphFocusSelected">' + esc(state.cfg.local ? T('Gráfico local') : T('Local')) + '</button>' +
      '</div>' +
      '<div class="graph-detail-sub">' + esc(T('Relacionadas')) + '</div>' +
      rels;

    box.querySelectorAll('[data-open-note]').forEach(function (btn) {
      btn.addEventListener('click', function () { openNote(btn.getAttribute('data-open-note')); });
    });
    var focusBtn = box.querySelector('#graphFocusSelected');
    if (focusBtn) focusBtn.addEventListener('click', function () { state.cfg.local = !state.cfg.local; saveCfg(); syncControls(); rebuildVisible(true); });
  }

  function updateMeta() {
    var el = $('graphMeta');
    if (!el) return;
    var total = state.allNodes.length;
    var visible = state.nodes.length;
    var links = state.links.length;
    var orphansHidden = 0;
    if (!state.cfg.showOrphans) {
      var deg = {};
      state.allLinks.forEach(function (l) { deg[l.source] = 1; deg[l.target] = 1; });
      state.allNodes.forEach(function (n) { if (!deg[n.id]) orphansHidden++; });
    }
    var parts = [visible + '/' + total + ' ' + T('notas'), links + ' ' + T('conexões')];
    if (state.cfg.local && state.focusId) parts.push(T('Gráfico local'));
    if (orphansHidden > 0) parts.push(orphansHidden + ' ' + T('órfãs ocultas'));
    el.textContent = parts.join(' · ');
  }

  function syncControls() {
    var q = $('graphSearch'); if (q && q.value !== (state.cfg.query || '')) q.value = state.cfg.query || '';
    var o = $('graphOrphans'); if (o) { o.checked = !!state.cfg.showOrphans; o.parentNode.classList.toggle('on', !!state.cfg.showOrphans); }
    var l = $('graphLabels'); if (l) { l.checked = !!state.cfg.showLabels; l.parentNode.classList.toggle('on', !!state.cfg.showLabels); }
    var a = $('graphArrows'); if (a) { a.checked = !!state.cfg.showArrows; a.parentNode.classList.toggle('on', !!state.cfg.showArrows); }
    var loc = $('graphLocal'); if (loc) { loc.checked = !!state.cfg.local; loc.parentNode.classList.toggle('on', !!state.cfg.local); }
    var d = $('graphDepth'); if (d) { d.value = String(state.cfg.depth || 1); d.disabled = !state.cfg.local; }
    var dv = $('graphDepthVal'); if (dv) dv.textContent = String(state.cfg.depth || 1);
    var dw = $('graphDepthWrap'); if (dw) dw.style.display = state.cfg.local ? '' : 'none';
  }

  function bindControls() {
    var q = $('graphSearch');
    if (q && !q._bound) { q._bound = true; q.addEventListener('input', function () { state.cfg.query = q.value || ''; rebuildVisible(false); }); }
    function bindCheck(id, key, rerender) {
      var el = $(id); if (!el || el._bound) return; el._bound = true;
      el.addEventListener('change', function () { state.cfg[key] = !!el.checked; saveCfg(); syncControls(); if (rerender) rebuildVisible(true); else { renderSvg(); applyTransform(); renderDetails(); updateMeta(); } });
    }
    bindCheck('graphOrphans', 'showOrphans', true);
    bindCheck('graphLabels', 'showLabels', false);
    bindCheck('graphArrows', 'showArrows', false);
    bindCheck('graphLocal', 'local', true);
    var d = $('graphDepth');
    if (d && !d._bound) { d._bound = true; d.addEventListener('input', function () { state.cfg.depth = Math.max(1, Math.min(3, parseInt(d.value, 10) || 1)); saveCfg(); syncControls(); if (state.cfg.local) rebuildVisible(true); }); }
    var c = $('graphReset');
    if (c && !c._bound) { c._bound = true; c.addEventListener('click', function () { fitToView(); applyTransform(); }); }
  }

  function showEmpty(show, message) {
    var el = $('graphEmpty');
    if (!el) return;
    el.style.display = show ? 'flex' : 'none';
    el.innerHTML = show
      ? '<div class="graph-empty-inner"><div class="graph-empty-title">' + esc(T('Nenhuma conexão para mostrar')) + '</div><div class="graph-empty-msg">' + esc(message || '') + '</div></div>'
      : '';
  }

  function rebuildVisible(shouldFit) {
    var vis = computeVisible();
    state.nodes = vis.nodes;
    state.links = vis.links;
    // keep selected/focus if visible
    if (state.selectedId && !findNode(state.selectedId)) state.selectedId = null;
    if (state.focusId && !findNode(state.focusId) && state.cfg.local) { /* keep focusId but it may be filtered out */ }

    var key = state.nodes.map(function (n) { return n.id + '\t' + n.title + '\t' + (n.tags || []).join(',') + '\t' + n.degree; }).sort().join('|')
      + '::' + state.links.map(function (l) { return l.source + '>' + l.target + ':' + l.strength; }).sort().join('|')
      + '::' + state.w + 'x' + state.h
      + '::' + (state.cfg.showLabels ? 'L' : '') + (state.cfg.showArrows ? 'A' : '') + (state.cfg.local ? 'M' : '') + (state.cfg.showOrphans ? 'O' : '') + 'd' + (state.cfg.depth || 1)
      + '::' + normTitle(state.cfg.query || '');
    var same = key === state.builtKey;
    state.builtKey = key;

    if (!state.nodes.length) {
      var svg = $('graphSvg'); if (svg) svg.innerHTML = '';
      var hasAny = state.allNodes.length > 0;
      var msg = !hasAny ? T('Crie algumas notas para visualizar o gráfico.') : (normTitle(state.cfg.query) ? T('Nenhuma nota corresponde à busca.') : (state.cfg.local ? T('Sem conexões visíveis com os filtros atuais.') : T('Sem ligações entre as notas filtradas. As conexões aparecem quando notas compartilham a mesma #tag ou quando o título de uma nota é citado em outra.')));
      showEmpty(true, msg);
      updateMeta(); renderDetails(); syncControls();
      return;
    }

    showEmpty(false, '');
    if (!same) {
      layout(state.nodes, state.links, state.w, state.h);
      if (shouldFit) fitToView();
    } else if (shouldFit) {
      fitToView();
    }
    renderSvg(); applyTransform(); updateMeta(); renderDetails(); syncControls();
  }

  function render(ctx) {
    state.ctx = ctx;
    var wrap = $('graphWrap');
    var svg = $('graphSvg');
    if (!wrap || !svg) return;
    bindControls();
    syncControls();

    var stage = $('graphStage');
    var rect = stage ? stage.getBoundingClientRect() : { width: 1000, height: 600 };
    state.w = Math.max(320, Math.floor(rect.width || 1000));
    state.h = Math.max(320, Math.floor(rect.height || 600));
    svg.setAttribute('viewBox', '0 0 ' + state.w + ' ' + state.h);

    var data = buildData(ctx);
    // preserve positions for existing nodes
    var oldPos = {};
    state.allNodes.forEach(function (n) { oldPos[n.id] = { x: n.x, y: n.y, vx: n.vx, vy: n.vy }; });
    data.nodes.forEach(function (n) { if (oldPos[n.id]) { n.x = oldPos[n.id].x; n.y = oldPos[n.id].y; n.vx = oldPos[n.id].vx; n.vy = oldPos[n.id].vy; } });
    state.allNodes = data.nodes;
    state.allLinks = data.links;

    // drop selection if note no longer exists
    var allById = {}; state.allNodes.forEach(function (n) { allById[n.id] = true; });
    if (state.selectedId && !allById[state.selectedId]) state.selectedId = null;
    if (state.focusId && !allById[state.focusId]) state.focusId = null;

    rebuildVisible(state.builtKey === '');
  }

  function refresh(ctx) { render(ctx || state.ctx); }

  // Re-render on resize when visible
  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var wrap = $('graphWrap');
      if (wrap && wrap.style.display !== 'none' && state.ctx) { state.builtKey = ''; render(state.ctx); }
    }, 120);
  });

  // Re-render when language changes (labels are translated)
  window.addEventListener('storage', function (e) { if (e && e.key === 'sn_idioma' && state.ctx) { state.builtKey = ''; refresh(state.ctx); } });

  root.snGraph = { render: render, refresh: refresh, openNote: openNote, _state: state };
})(typeof self !== 'undefined' ? self : this);

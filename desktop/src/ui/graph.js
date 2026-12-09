// Visualização em gráfico (desktop) — inspirado no Obsidian, sem dependências.
(function (root) {
  'use strict';

  var state = { nodes: [], links: [], w: 1000, h: 600, panX: 0, panY: 0, scale: 1, drag: null, hoverId: null, raf: 0, ctx: null, anim: 0, builtKey: '' };
  var $ = function (id) { return document.getElementById(id); };

  function T(s) { return (window.I18N && window.I18N.T) ? window.I18N.T(s) : s; }
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function plain(html) { var d = document.createElement('div'); d.innerHTML = String(html || ''); return (d.textContent || d.innerText || '').replace(/\s+/g, ' ').trim(); }
  function normTitle(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  function trunc(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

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
    var Tags = ctx.TagsSync || (window.TagsSync || null);
    var byId = {};
    var nodes = notas.map(function (n) {
      var title = String(n.titulo || '').trim() || T('Sem título');
      var content = plain(n.conteudo || '');
      var tags = Tags && Tags.extrairTags ? Tags.extrairTags(n.conteudo || '') : [];
      var node = { id: n.id, title: title, norm: normTitle(title), tags: tags, contentLower: content.toLowerCase(), fixada: !!n.fixada, degree: 0, r: 18, x: 0, y: 0, vx: 0, vy: 0 };
      byId[node.id] = node;
      return node;
    });

    var linkMap = {};
    function addLink(a, b, kind) {
      if (!a || !b || a === b) return;
      var k = a < b ? a + '|' + b : b + '|' + a;
      if (!linkMap[k]) linkMap[k] = { source: a < b ? a : b, target: a < b ? b : a, kinds: {}, strength: 0 };
      if (!linkMap[k].kinds[kind]) { linkMap[k].kinds[kind] = 1; linkMap[k].strength += 1; }
    }

    // tag links (shared tag)
    var tagIndex = {};
    nodes.forEach(function (n) {
      (n.tags || []).forEach(function (t) {
        var k = String(t || '').toLowerCase();
        if (!k) return;
        (tagIndex[k] || (tagIndex[k] = [])).push(n.id);
      });
    });
    Object.keys(tagIndex).forEach(function (tag) {
      var arr = tagIndex[tag];
      for (var i = 0; i < arr.length; i++) for (var j = i + 1; j < arr.length; j++) addLink(arr[i], arr[j], 'tag');
    });

    // mention links (title appears in another note content)
    var mentionables = nodes.filter(function (n) { return n.norm.length >= 3; });
    nodes.forEach(function (src) {
      mentionables.forEach(function (dst) {
        if (src.id === dst.id) return;
        if (src.contentLower.indexOf(dst.norm) !== -1) addLink(src.id, dst.id, 'mention');
      });
    });

    var links = Object.keys(linkMap).map(function (k) { return linkMap[k]; });
    links.forEach(function (l) { if (byId[l.source]) byId[l.source].degree++; if (byId[l.target]) byId[l.target].degree++; });
    nodes.forEach(function (n) { n.r = Math.max(13, Math.min(28, 14 + Math.sqrt(n.degree || 0) * 4)); });

    layout(nodes, links);
    return { nodes: nodes, links: links, byId: byId };
  }

  function layout(nodes, links) {
    var W = state.w, H = state.h, cx = W / 2, cy = H / 2;
    var n = nodes.length;
    if (!n) return;
    // deterministic initial placement in a circle / spiral
    nodes.forEach(function (node, i) {
      var a = (i / Math.max(1, n)) * Math.PI * 2 - Math.PI / 2;
      var rad = Math.min(W, H) * (n <= 1 ? 0 : n <= 8 ? 0.22 : 0.32) + (i % 3) * 18;
      node.x = cx + Math.cos(a) * rad;
      node.y = cy + Math.sin(a) * rad;
      node.vx = 0; node.vy = 0;
    });
    if (n === 1) { nodes[0].x = cx; nodes[0].y = cy; return; }

    var byId = {};
    nodes.forEach(function (nd) { byId[nd.id] = nd; });
    var iters = Math.min(260, 90 + n * 10);
    for (var it = 0; it < iters; it++) {
      var alpha = 1 - it / iters;
      // repulsion
      for (var i = 0; i < n; i++) {
        for (var j = i + 1; j < n; j++) {
          var a = nodes[i], b = nodes[j];
          var dx = a.x - b.x || ((i + j) % 2 ? 0.01 : -0.01);
          var dy = a.y - b.y || ((i - j) % 3 ? 0.01 : -0.01);
          var d2 = dx * dx + dy * dy;
          var d = Math.sqrt(d2) || 1;
          var minD = (a.r + b.r) + 42;
          var force = (2200 * alpha) / d2;
          if (d < minD) force += (minD - d) * 0.08 * alpha;
          var ux = dx / d, uy = dy / d;
          a.vx += ux * force; a.vy += uy * force;
          b.vx -= ux * force; b.vy -= uy * force;
        }
      }
      // link attraction
      links.forEach(function (l) {
        var a = byId[l.source], b = byId[l.target];
        if (!a || !b) return;
        var dx = b.x - a.x, dy = b.y - a.y;
        var d = Math.sqrt(dx * dx + dy * dy) || 1;
        var target = 120 - Math.min(30, (l.strength - 1) * 10);
        var f = (d - target) * 0.006 * alpha;
        var ux = dx / d, uy = dy / d;
        a.vx += ux * f; a.vy += uy * f;
        b.vx -= ux * f; b.vy -= uy * f;
      });
      // center gravity + integrate
      for (var k = 0; k < n; k++) {
        var nd = nodes[k];
        nd.vx += (cx - nd.x) * 0.0025 * alpha;
        nd.vy += (cy - nd.y) * 0.0025 * alpha;
        nd.vx *= 0.82; nd.vy *= 0.82;
        nd.x += nd.vx; nd.y += nd.vy;
        var pad = nd.r + 28;
        nd.x = Math.max(pad, Math.min(W - pad, nd.x));
        nd.y = Math.max(pad, Math.min(H - pad, nd.y));
      }
    }
    nodes.forEach(function (nd) { nd.vx = 0; nd.vy = 0; });
  }

  function nodeColor(n) {
    if (n.tags && n.tags.length && window.TagsSync && window.TagsSync.corDaTag) return window.TagsSync.corDaTag(n.tags[0]);
    return n.fixada ? '#34C759' : '#7C5CFC';
  }

  function edgeColor(l) {
    var hasTag = !!l.kinds.tag;
    var hasMention = !!l.kinds.mention;
    if (hasTag && hasMention) return 'rgba(160,140,255,.72)';
    if (hasMention) return 'rgba(79,195,247,.62)';
    return 'rgba(124,92,252,.55)';
  }

  function fitToView() {
    var nodes = state.nodes;
    var svg = $('graphSvg');
    if (!svg || !nodes.length) { state.panX = 0; state.panY = 0; state.scale = 1; return; }
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    nodes.forEach(function (n) {
      minX = Math.min(minX, n.x - n.r - 24); minY = Math.min(minY, n.y - n.r - 24);
      maxX = Math.max(maxX, n.x + n.r + 90); maxY = Math.max(maxY, n.y + n.r + 40);
    });
    var bw = Math.max(120, maxX - minX), bh = Math.max(120, maxY - minY);
    var W = state.w, H = state.h;
    var s = Math.min(W / bw, H / bh) * 0.92;
    s = Math.max(0.45, Math.min(1.8, s));
    state.scale = s;
    state.panX = (W - bw * s) / 2 - minX * s;
    state.panY = (H - bh * s) / 2 - minY * s;
  }

  function applyTransform() {
    var g = $('graphRoot');
    if (g) g.setAttribute('transform', 'translate(' + state.panX.toFixed(2) + ',' + state.panY.toFixed(2) + ') scale(' + state.scale.toFixed(4) + ')');
  }

  function renderSvg() {
    var svg = $('graphSvg');
    if (!svg) return;
    var nodes = state.nodes, links = state.links;
    var byId = {};
    nodes.forEach(function (n) { byId[n.id] = n; });

    var defs = '<defs>' +
      '<filter id="gGlow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="4" flood-color="#7C5CFC" flood-opacity="0.45"/></filter>' +
      '<filter id="gGlowBlue" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="0" stdDeviation="4" flood-color="#4FC3F7" flood-opacity="0.35"/></filter>' +
      '</defs>';

    var linkSvg = links.map(function (l) {
      var a = byId[l.source], b = byId[l.target];
      if (!a || !b) return '';
      var hi = state.hoverId && (state.hoverId === a.id || state.hoverId === b.id);
      var dim = state.hoverId && !hi;
      var col = edgeColor(l);
      var w = Math.max(1.2, Math.min(3.2, 1 + (l.strength - 1) * 0.7));
      var op = dim ? 0.08 : (hi ? 0.95 : 0.42);
      var dash = (l.kinds.mention && !l.kinds.tag) ? ' stroke-dasharray="6 5"' : '';
      var filter = hi ? (l.kinds.mention && !l.kinds.tag ? ' filter="url(#gGlowBlue)"' : ' filter="url(#gGlow)"') : '';
      return '<line class="graph-link" x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '" stroke="' + col + '" stroke-width="' + w + '" stroke-opacity="' + op + '"' + dash + filter + ' />';
    }).join('');

    var nodeSvg = nodes.map(function (n) {
      var hi = state.hoverId === n.id;
      var linked = false;
      if (state.hoverId && !hi) {
        for (var i = 0; i < links.length; i++) {
          var l = links[i];
          if ((l.source === state.hoverId && l.target === n.id) || (l.target === state.hoverId && l.source === n.id)) { linked = true; break; }
        }
      }
      var dim = state.hoverId && !hi && !linked;
      var col = nodeColor(n);
      var label = esc(trunc(n.title, 28));
      var sub = n.degree ? ('<tspan class="graph-pill" x="' + n.x.toFixed(1) + '" dy="14">' + n.degree + ' ' + esc(n.degree === 1 ? T('conexão') : T('conexões')) + '</tspan>') : '';
      var ring = hi ? '<circle cx="' + n.x.toFixed(1) + '" cy="' + n.y.toFixed(1) + '" r="' + (n.r + 5).toFixed(1) + '" fill="none" stroke="' + col + '" stroke-opacity="0.35" stroke-width="2" />' : '';
      return '<g class="graph-node' + (dim ? ' dim' : '') + (hi ? ' hl' : '') + '" data-id="' + esc(n.id) + '" tabindex="0" role="button" aria-label="' + esc(n.title) + '">' +
        ring +
        '<circle cx="' + n.x.toFixed(1) + '" cy="' + n.y.toFixed(1) + '" r="' + n.r.toFixed(1) + '" fill="' + col + '" fill-opacity="' + (hi || linked ? '1' : '0.88') + '" />' +
        '<text x="' + n.x.toFixed(1) + '" y="' + (n.y + n.r + 14).toFixed(1) + '" text-anchor="middle">' + label + sub + '</text>' +
      '</g>';
    }).join('');

    svg.innerHTML = defs + '<g id="graphRoot" transform="translate(' + state.panX.toFixed(2) + ',' + state.panY.toFixed(2) + ') scale(' + state.scale.toFixed(4) + ')">' +
      '<g class="graph-links">' + linkSvg + '</g>' +
      '<g class="graph-nodes">' + nodeSvg + '</g>' +
      '</g>';

    bindNodeEvents();
  }

  function bindNodeEvents() {
    var svg = $('graphSvg');
    if (!svg || svg._graphBound) return;
    svg._graphBound = true;

    svg.addEventListener('click', function (e) {
      if (state._didDrag) { state._didDrag = false; return; }
      var node = e.target.closest ? e.target.closest('.graph-node') : null;
      if (node && node.getAttribute('data-id')) openNote(node.getAttribute('data-id'));
    });

    svg.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var node = e.target.closest ? e.target.closest('.graph-node') : null;
      if (node && node.getAttribute('data-id')) { e.preventDefault(); openNote(node.getAttribute('data-id')); }
    });

    svg.addEventListener('pointermove', function (e) {
      var node = e.target.closest ? e.target.closest('.graph-node') : null;
      var id = node ? node.getAttribute('data-id') : null;
      if (id !== state.hoverId) { state.hoverId = id; renderSvg(); applyTransform(); }
    });
    svg.addEventListener('mouseleave', function () {
      if (state.hoverId) { state.hoverId = null; renderSvg(); applyTransform(); }
    });

    // pan/drag + node drag
    svg.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      var nodeEl = e.target.closest && e.target.closest('.graph-node');
      if (nodeEl && nodeEl.getAttribute('data-id')) {
        var id = nodeEl.getAttribute('data-id');
        var n = state.nodes.find(function (x) { return x.id === id; });
        if (n) {
          state.nodeDrag = { id: id, x: e.clientX, y: e.clientY, nx: n.x, ny: n.y, moved: false };
          state._didDrag = false;
          try { svg.setPointerCapture(e.pointerId); } catch (err) {}
          e.preventDefault();
        }
        return;
      }
      state.drag = { x: e.clientX, y: e.clientY, panX: state.panX, panY: state.panY, moved: false };
      state._didDrag = false;
      svg.classList.add('dragging');
      try { svg.setPointerCapture(e.pointerId); } catch (err) {}
    });
    svg.addEventListener('pointermove', function (e) {
      if (state.nodeDrag) {
        var nd = state.nodeDrag;
        var dxn = (e.clientX - nd.x) / (state.scale || 1);
        var dyn = (e.clientY - nd.y) / (state.scale || 1);
        if (Math.abs(dxn) > 1 || Math.abs(dyn) > 1) { nd.moved = true; state._didDrag = true; }
        var node = state.nodes.find(function (x) { return x.id === nd.id; });
        if (node) { node.x = nd.nx + dxn; node.y = nd.ny + dyn; renderSvg(); applyTransform(); }
        return;
      }
      if (!state.drag) return;
      var dx = e.clientX - state.drag.x;
      var dy = e.clientY - state.drag.y;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) { state.drag.moved = true; state._didDrag = true; }
      state.panX = state.drag.panX + dx;
      state.panY = state.drag.panY + dy;
      applyTransform();
    });
    function endDrag() {
      if (state.nodeDrag) { var movedN = state.nodeDrag.moved; state.nodeDrag = null; svg.classList.remove('dragging'); setTimeout(function(){ state._didDrag = movedN; }, 0); return; }
      if (!state.drag) return;
      svg.classList.remove('dragging');
      var moved = state.drag.moved;
      state.drag = null;
      setTimeout(function(){ state._didDrag = moved; }, 0);
    }
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);

    // wheel zoom
    svg.addEventListener('wheel', function (e) {
      e.preventDefault();
      var rect = svg.getBoundingClientRect();
      var mx = e.clientX - rect.left;
      var my = e.clientY - rect.top;
      var old = state.scale;
      var factor = e.deltaY < 0 ? 1.1 : 0.9;
      var next = Math.max(0.25, Math.min(3.5, old * factor));
      // zoom around pointer
      var wx = (mx - state.panX) / old;
      var wy = (my - state.panY) / old;
      state.scale = next;
      state.panX = mx - wx * next;
      state.panY = my - wy * next;
      applyTransform();
    }, { passive: false });
  }

  function openNote(id) {
    var ctx = state.ctx;
    if (!ctx || !window.snNotas) return;
    var store = ctx.store || {};
    var note = (store.notas || []).find(function (n) { return n.id === id; });
    if (!note) return;
    window.snNotas.abrir(ctx, 'nota', id);
  }

  function updateMeta() {
    var sub = $('graphSub');
    if (!sub) return;
    var n = state.nodes.length;
    var eCount = state.links.length;
    var parts = [];
    parts.push(n + ' ' + (n === 1 ? T('nota') : T('notas')));
    parts.push(eCount + ' ' + (eCount === 1 ? T('conexão') : T('conexões')));
    sub.textContent = parts.join(' · ');
  }

  function showEmpty(show, message) {
    var el = $('graphEmpty');
    if (!el) return;
    el.style.display = show ? 'flex' : 'none';
    el.innerHTML = show ? ('<div style="max-width:420px"><div style="font-size:1.05rem;color:var(--tx);margin-bottom:8px;font-weight:700">' + esc(T('Nenhuma conexão para mostrar')) + '</div><div>' + esc(message || '') + '</div></div>') : '';
  }

  function render(ctx) {
    state.ctx = ctx;
    var wrap = $('graphWrap');
    var svg = $('graphSvg');
    if (!wrap || !svg) return;

    // size
    var stage = $('graphStage');
    var rect = stage ? stage.getBoundingClientRect() : { width: 1000, height: 600 };
    state.w = Math.max(320, Math.floor(rect.width || 1000));
    state.h = Math.max(320, Math.floor(rect.height || 600));
    svg.setAttribute('viewBox', '0 0 ' + state.w + ' ' + state.h);

    var data = buildData(ctx);
    state.nodes = data.nodes;
    state.links = data.links;

    // keep pan/scale if same node set, else fit
    var key = state.nodes.map(function (n) { return n.id; }).sort().join('|') + '::' + state.links.length;
    var same = key === state.builtKey;
    state.builtKey = key;
    if (!same) fitToView();

    if (!state.nodes.length) {
      svg.innerHTML = '';
      showEmpty(true, T('Crie algumas notas para visualizar o gráfico.'));
      updateMeta();
      return;
    }

    showEmpty(false, '');
    // animate-in on fresh build
    if (!same) animateIn();
    else { renderSvg(); applyTransform(); }
    updateMeta();
  }

  function animateIn() {
    var nodes = state.nodes;
    var cx = state.w / 2, cy = state.h / 2;
    var targets = nodes.map(function (n) { return { x: n.x, y: n.y, r: n.r }; });
    // start near center
    nodes.forEach(function (n) { n.x = cx + (n.x - cx) * 0.15; n.y = cy + (n.y - cy) * 0.15; n.r = 6; });
    var start = null;
    var dur = 520;
    function step(ts) {
      if (!start) start = ts;
      var t = Math.min(1, (ts - start) / dur);
      // easeOutCubic
      var e = 1 - Math.pow(1 - t, 3);
      nodes.forEach(function (n, i) {
        var tg = targets[i];
        n.x = cx + (tg.x - cx) * (0.15 + 0.85 * e);
        n.y = cy + (tg.y - cy) * (0.15 + 0.85 * e);
        n.r = 6 + (tg.r - 6) * e;
      });
      renderSvg();
      applyTransform();
      if (t < 1) { state.raf = requestAnimationFrame(step); }
      else {
        nodes.forEach(function (n, i) { n.x = targets[i].x; n.y = targets[i].y; n.r = targets[i].r; });
        renderSvg(); applyTransform();
      }
    }
    if (state.raf) cancelAnimationFrame(state.raf);
    // respect reduced motion
    var reduce = false;
    try { reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (err) {}
    if (reduce) {
      nodes.forEach(function (n, i) { n.x = targets[i].x; n.y = targets[i].y; n.r = targets[i].r; });
      renderSvg(); applyTransform();
      return;
    }
    state.raf = requestAnimationFrame(step);
  }

  function refresh(ctx) { render(ctx || state.ctx); }

  // re-render on resize when visible
  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var wrap = $('graphWrap');
      if (wrap && wrap.style.display !== 'none' && state.ctx) {
        state.builtKey = ''; // force refit
        render(state.ctx);
      }
    }, 120);
  });

  root.snGraph = { render: render, refresh: refresh, _state: state };
})(typeof self !== 'undefined' ? self : this);

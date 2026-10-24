// render.js v2 — 把 graph.json 画成 SVG。graph.html 和 brief-001.html 共用。
// 规则：一个节点只挂一种关系（serves 或 pre，不同时存在）。
// 交互：节点可拖动（边跟随），画布 viewBox 自适应宽度，拖出边界自动扩画布。
// 用法：renderGraph.render(container, data, opts)
//   opts.layout    可选，{节点id:{col,row}}，不给就按 serves/pre 自动分列
//   opts.posStore  可选，{id:{x,y}}，跨渲染共享位置（brief 前后切换时节点不跑动）
//   opts.diff      可选，{changes:{id:{type,note}}}，打 diff 标记
//   opts.onPick    可选，点击（未拖动）节点回调 fn(id, node)
// 返回 {svg, pos}。renderGraph.focusShift(svg, pos, oldId, newId) 画焦点转移箭头（拖节点会跟着走）
window.renderGraph = (function () {
  var NS = 'http://www.w3.org/2000/svg';
  var W = 196, H = 64, GW = 220, GH = 88;
  var PX = 250, PY = 112, X0 = 40, Y0 = 80;

  var STATUS = {
    open:    { t: '未开始', c: '#8A847B', bd: '#D8D2C9', fill: '#FFFFFF', dash: null,  tc: '#2B2620' },
    doing:   { t: '进行中', c: '#C0392B', bd: '#D8D2C9', fill: '#FFFFFF', dash: null,  tc: '#2B2620' },
    blocked: { t: '卡住',   c: '#8A847B', bd: '#9A938A', fill: '#FBFAF8', dash: '5 4', tc: '#6E685F' },
    done:    { t: '完成',   c: '#3E8E5A', bd: '#D8D2C9', fill: '#FFFFFF', dash: null,  tc: '#2B2620' },
    dropped: { t: '已放弃', c: '#9A938A', bd: '#B0A89E', fill: '#F3F1EE', dash: '5 4', tc: '#9A938A', strike: true }
  };
  var EDGE = {
    serves: { c: '#B4644A', dash: null,  w: 2 },   // 棕红实线
    pre:    { c: '#4A7FA5', dash: '6 5', w: 2 }    // 钢蓝虚线
  };
  var FOCUS = '#C0392B';
  var DIFF = {
    'new':      { t: '新增',     c: '#3E8E5A', dash: '7 4' },
    'dropped':  { t: '本轮放弃', c: '#C0392B', dash: '5 4' },
    'modified': { t: '改',       c: '#B7791F', dash: null },
    'oldfocus': { t: '原焦点',   c: null,      dash: null }   // 只出灰色徽章，不改边框
  };

  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function wrap(s, n) {
    var lines = [], cur = '';
    for (var i = 0; i < s.length; i++) {
      cur += s[i];
      if (cur.length >= n) { lines.push(cur); cur = ''; }
    }
    if (cur) lines.push(cur);
    return lines;
  }

  function autoLayout(data) {
    var col = { '$goal': 0 }, changed = true, guard = 0;
    while (changed && guard++ < 30) {
      changed = false;
      for (var id in data.nodes) {
        var n = data.nodes[id], c = 1;
        (n.serves || []).forEach(function (t) {
          if (t === 'goal') t = '$goal';
          if (col[t] != null) c = Math.max(c, col[t] + 1);
        });
        (n.pre || []).forEach(function (p) {
          if (col[p] != null) c = Math.max(c, col[p] + 1);
        });
        if (col[id] == null || col[id] < c) { col[id] = c; changed = true; }
      }
    }
    var rowCount = {}, layout = {};
    for (var id in data.nodes) {
      var r = rowCount[col[id]] || 0;
      layout[id] = { col: col[id], row: r };
      rowCount[col[id]] = r + 1;
    }
    return layout;
  }

  function marker(defs, id, color, size) {
    var m = el('marker', {
      id: id, viewBox: '0 0 10 10', refX: 9, refY: 5,
      markerWidth: size || 7, markerHeight: size || 7, orient: 'auto-start-reverse'
    }, defs);
    el('path', { d: 'M 0 0 L 10 5 L 0 10 z', fill: color }, m);
  }

  function pill(g, cx, cy, text, color) {
    var w = text.length * 11 + 16, h = 18;
    el('rect', { x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx: 9, fill: color }, g);
    var t = el('text', {
      x: cx, y: cy + 3.5, 'text-anchor': 'middle',
      'font-size': 10.5, fill: '#FFFFFF', 'font-weight': 600
    }, g);
    t.textContent = text;
  }

  // 边的锚点：serves 从节点左边出、进目标右边；pre 从前置右边出、进节点左边
  function edgeD(kind, a, b) {
    if (kind === 'serves') {
      var sx = a.x, sy = a.y + a.h / 2, ex = b.x + b.w, ey = b.y + b.h / 2;
      return 'M ' + sx + ' ' + sy + ' C ' + (sx - 70) + ' ' + sy + ', ' + (ex + 70) + ' ' + ey + ', ' + ex + ' ' + ey;
    }
    var sx2 = a.x + a.w, sy2 = a.y + a.h / 2, ex2 = b.x, ey2 = b.y + b.h / 2;
    return 'M ' + sx2 + ' ' + sy2 + ' C ' + (sx2 + 70) + ' ' + sy2 + ', ' + (ex2 - 70) + ' ' + ey2 + ', ' + ex2 + ' ' + ey2;
  }

  function renderGraph(container, data, opts) {
    opts = opts || {};
    var layout = opts.layout || autoLayout(data);
    var store = opts.posStore || {};
    var diff = opts.diff || null;

    // 位置：posStore 里有的直接复用（共享引用，拖动自动写回）
    var pos = {};
    function place(id, x, y, w, h) {
      if (store[id]) { pos[id] = store[id]; pos[id].w = w; pos[id].h = h; }
      else { pos[id] = { x: x, y: y, w: w, h: h }; store[id] = pos[id]; }
    }
    var gl = layout['$goal'] || { col: 0, row: 1.5 };
    place('$goal', X0 + gl.col * PX, Y0 + gl.row * PY, GW, GH);
    var maxCol = 0, maxRow = 3;
    for (var id in data.nodes) {
      var L = layout[id] || { col: 1, row: 0 };
      place(id, X0 + L.col * PX, Y0 + L.row * PY, W, H);
      maxCol = Math.max(maxCol, L.col);
      maxRow = Math.max(maxRow, L.row);
    }
    var viewW = X0 + maxCol * PX + W + 46;
    var viewH = Y0 + maxRow * PY + H + 66;
    if (pos['$goal'].y + GH > viewH - 40) viewH = pos['$goal'].y + GH + 46;

    var svg = el('svg', {
      width: '100%', viewBox: '0 0 ' + viewW + ' ' + viewH,
      style: 'display:block;height:auto;touch-action:none;user-select:none;',
      'font-family': '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif'
    });
    var defs = el('defs', {}, svg);
    marker(defs, 'ar-serves', EDGE.serves.c);
    marker(defs, 'ar-pre', EDGE.pre.c);
    marker(defs, 'ar-focus', FOCUS, 9);

    var edges = [];       // {el, kind, aId, bId}
    var groups = {};      // id -> <g>

    // ---- 边 ----
    for (var id in data.nodes) {
      (function (id) {
        var n = data.nodes[id];
        (n.serves || []).forEach(function (t) {
          var key = (t === 'goal') ? '$goal' : t;
          if (!pos[key]) return;
          var p = el('path', {
            fill: 'none', stroke: EDGE.serves.c, 'stroke-width': EDGE.serves.w,
            'marker-end': 'url(#ar-serves)', opacity: 0.85
          }, svg);
          edges.push({ el: p, kind: 'serves', aId: id, bId: key });
        });
        (n.pre || []).forEach(function (pid) {
          if (!pos[pid]) return;
          var p = el('path', {
            fill: 'none', stroke: EDGE.pre.c, 'stroke-width': EDGE.pre.w,
            'stroke-dasharray': EDGE.pre.dash, 'marker-end': 'url(#ar-pre)', opacity: 0.9
          }, svg);
          edges.push({ el: p, kind: 'pre', aId: pid, bId: id });
        });
      })(id);
    }
    function redrawEdges() {
      edges.forEach(function (e) {
        e.el.setAttribute('d', edgeD(e.kind, pos[e.aId], pos[e.bId]));
      });
    }

    // ---- 画布自适应：拖出边界就扩 viewBox ----
    function fitView() {
      var mx = 0, my = 0;
      for (var k in pos) {
        mx = Math.max(mx, pos[k].x + pos[k].w);
        my = Math.max(my, pos[k].y + pos[k].h);
      }
      var changed = false;
      if (mx + 46 > viewW) { viewW = mx + 46; changed = true; }
      if (my + 66 > viewH) { viewH = my + 66; changed = true; }
      if (changed) svg.setAttribute('viewBox', '0 0 ' + viewW + ' ' + viewH);
    }

    // ---- 拖动 ----
    var pt = null;
    function toSVG(e) {
      if (!pt) pt = svg.createSVGPoint();
      pt.x = e.clientX; pt.y = e.clientY;
      return pt.matrixTransform(svg.getScreenCTM().inverse());
    }
    function makeDraggable(g, id, node) {
      g.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        var start = toSVG(e), p = pos[id];
        var ox = p.x, oy = p.y, moved = false;
        g.setPointerCapture(e.pointerId);
        g.style.cursor = 'grabbing';
        function mv(ev) {
          var cur = toSVG(ev);
          var dx = cur.x - start.x, dy = cur.y - start.y;
          if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
          p.x = Math.max(8, ox + dx);
          p.y = Math.max(8, oy + dy);
          g.setAttribute('transform', 'translate(' + p.x + ',' + p.y + ')');
          redrawEdges();
        }
        function up() {
          g.removeEventListener('pointermove', mv);
          g.removeEventListener('pointerup', up);
          g.style.cursor = 'grab';
          if (moved) fitView();
          else if (opts.onPick) opts.onPick(id === '$goal' ? 'goal' : id, node);
        }
        g.addEventListener('pointermove', mv);
        g.addEventListener('pointerup', up);
      });
    }

    // ---- 目标节点 ----
    (function () {
      var p = pos['$goal'];
      var g = el('g', { cursor: 'grab', transform: 'translate(' + p.x + ',' + p.y + ')' }, svg);
      el('rect', { x: 0, y: 0, width: GW, height: GH, rx: 12, fill: '#FDF6F4', stroke: FOCUS, 'stroke-width': 2.5 }, g);
      pill(g, 34, 0, '目标', FOCUS);
      var lines = wrap(data.goal.text, 12).slice(0, 3);
      var y0 = GH / 2 - (lines.length - 1) * 9 + 5;
      lines.forEach(function (ln, i) {
        var t = el('text', { x: GW / 2, y: y0 + i * 18, 'text-anchor': 'middle', 'font-size': 13.5, 'font-weight': 700, fill: '#2B2620' }, g);
        t.textContent = ln;
      });
      groups['$goal'] = g;
      makeDraggable(g, '$goal', { title: data.goal.text });
    })();

    // ---- 普通节点 ----
    for (var id in data.nodes) {
      (function (id) {
        var n = data.nodes[id], p = pos[id], st = STATUS[n.status] || STATUS.open;
        var dc = diff && diff.changes ? diff.changes[id] : null;
        var isFocus = data.focus && data.focus.node === id;

        var stroke = st.bd, sw = 1.5, dash = st.dash;
        if (isFocus) { stroke = FOCUS; sw = 2.5; dash = null; }
        if (dc && DIFF[dc.type].c) { stroke = DIFF[dc.type].c; sw = 2.5; dash = DIFF[dc.type].dash; }

        var g = el('g', { cursor: 'grab', transform: 'translate(' + p.x + ',' + p.y + ')' }, svg);
        var rect = el('rect', { x: 0, y: 0, width: W, height: H, rx: 10, fill: st.fill, stroke: stroke, 'stroke-width': sw }, g);
        if (dash) rect.setAttribute('stroke-dasharray', dash);
        if (isFocus && !dc) {
          el('rect', { x: -4, y: -4, width: W + 8, height: H + 8, rx: 13, fill: 'none', stroke: FOCUS, 'stroke-width': 1, opacity: 0.35 }, g);
        }

        var lines = wrap(n.title, 11);
        if (lines.length > 2) lines = [lines[0], lines[1].slice(0, 10) + '…'];
        var y0 = H / 2 - (lines.length - 1) * 9 + 4.5;
        lines.forEach(function (ln, i) {
          var t = el('text', { x: W / 2, y: y0 + i * 17, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 600, fill: st.tc }, g);
          if (st.strike) t.setAttribute('text-decoration', 'line-through');
          t.textContent = ln;
        });

        pill(g, W - st.t.length * 5.5 - 10, 0, st.t, st.c);       // 状态，右上
        if (isFocus) pill(g, 34, 0, '聚焦', FOCUS);               // 聚焦，左上
        if (dc) pill(g, W / 2, H, DIFF[dc.type].t + (dc.note ? '·' + dc.note : ''), DIFF[dc.type].c || '#8A847B'); // diff，下沿

        groups[id] = g;
        makeDraggable(g, id, n);
      })(id);
    }

    redrawEdges();
    container.innerHTML = '';
    container.appendChild(svg);
    return { svg: svg, pos: pos, groups: groups, redraw: redrawEdges };
  }

  return { render: renderGraph };
})();

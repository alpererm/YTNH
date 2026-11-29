'use strict';
// Stand-alone Board UI: grid rendering, drag and drop, selection, right-hand pane, dialogs.
(() => {
  const M = BoardModel, Q = BoardQuery, L = BoardLayout, IO = BoardIO, S = BoardStorage, R = BoardRouter;
  const SVG = 'http://www.w3.org/2000/svg';
  const svg = (tag, attrs = {}, ...kids) => { const el = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v); el.append(...kids); return el; };
  const $ = id => document.getElementById(id);
  const canvas = $('canvas'), scroller = $('scroller'), sizer = $('sizer'), pane = $('pane');

  // ---------- state ----------
  let doc, layout, zoom = 1;
  let fitting = true; // Fit was the last zoom choice: the board fits again when the pane or window changes size
  let selected = new Set();
  let selectedArrow = null, arrowCrossings = 0, arrowConflicts = 0;
  let trace = null; // { id, depth }: highlight cards connected to one card by arrows
  let calcResult = null; // result of the view's calculation along arrows
  let search = { text: '', index: 0 }; // #81: highlight and step through matching cards
  const traced = () => trace && M.card(doc, trace.id) ? Q.reach(doc, trace.id, trace.depth, new Set(doc.connectionTypes.filter(t => arrowVis(view(), t.id) !== 'hide').map(t => t.id))) : null;
  const history = M.History();
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

  function h(tag, attrs = {}, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k in el && k !== 'list') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) if (kid !== null && kid !== undefined && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
    return el;
  }
  const view = () => M.activeView(doc);
  const px = n => n + 'px';
  const place = (el, r) => Object.assign(el.style, { left: px(r.x), top: px(r.y), width: px(r.w), height: px(r.h) });

  // ---------- changes, history, saving ----------
  // Every edit goes through change(): it records an undo snapshot, applies fn, saves and re-renders.
  function change(fn, { pane: repaintPane = true } = {}) {
    const before = JSON.stringify(doc);
    fn(doc);
    if (JSON.stringify(doc) === before) return;
    history.record(JSON.parse(before));
    afterChange(repaintPane);
  }
  function afterChange(repaintPane = true) {
    for (const id of [...selected]) if (!M.card(doc, id)) selected.delete(id);
    scheduleSave();
    renderBoard();
    if (repaintPane) renderPane();
    renderToolbar();
  }
  function replaceDoc(next, { undoable = true } = {}) {
    if (undoable) history.record(doc); else history.clear();
    doc = M.validate(next);
    selected.clear();
    afterChange();
    requestAnimationFrame(zoomFit);
  }
  function undo() { const prev = history.undo(doc); if (prev) { doc = prev; afterChange(); } }
  function redo() { const next = history.redo(doc); if (next) { doc = next; afterChange(); } }

  let saveTimer = null, fileTimer = null, saveText = '';
  // Writes a pending autosave now (before switching to another board).
  async function flushSave() {
    if (!saveTimer) return;
    clearTimeout(saveTimer); saveTimer = null;
    try { await S.saveLocal(doc); } catch { /* the next save tries again */ }
  }
  function scheduleSave() {
    setSaveState('Saving…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      saveTimer = null;
      try { await S.saveLocal(doc); setSaveState(S.hasFile ? 'Saving to file…' : 'Saved in this browser'); }
      catch (e) { setSaveState('Could not save: ' + e.message); }
      if (S.hasFile) {
        clearTimeout(fileTimer);
        fileTimer = setTimeout(async () => {
          try { await S.writeOpenFile(IO.toJSON(doc)); setSaveState('Saved to ' + S.fileName); }
          catch (e) { setSaveState('Could not write file: ' + e.message); }
        }, 1000);
      }
    }, 300);
  }
  function setSaveState(text) { saveText = text; $('saveState').textContent = text; }

  // ---------- board rendering ----------
  // renderBoard() recomputes the layout and arrows; paint() draws the elements. Large boards only paint
  // what is in (or near) the visible part of the board, and paint again while scrolling.
  let arrowsLayer = null;
  const culling = () => !!doc && (doc.cards.length > 400 || (layout && layout.boxes.size > 600));
  function viewRect() {
    const m = 600 / zoom;
    return { x0: (scroller.scrollLeft - 24) / zoom - m, y0: (scroller.scrollTop - 24) / zoom - m,
      x1: (scroller.scrollLeft + scroller.clientWidth) / zoom + m, y1: (scroller.scrollTop + scroller.clientHeight) / zoom + m };
  }
  function renderBoard() {
    const v = view();
    layout = L.compute(doc, v);
    calcResult = Q.propagate(doc, v.calc);
    arrowsLayer = renderArrows(v);
    paint();
  }
  let paintFrame = 0;
  scroller.addEventListener('scroll', () => {
    if (!culling() || drag) return;
    cancelAnimationFrame(paintFrame);
    paintFrame = requestAnimationFrame(paint);
  });

  const totalName = v => v.total === M.COUNT ? 'Number of cards' : 'Total ' + (M.prop(doc, v.total)?.name || '');
  // A column's limit (a view setting): shows "cards / limit", in red when there are more cards.
  const limitKey = (prop, key) => prop.id + '\u0001' + key;
  function columnCount(key) { return layout.visible.filter(c => Q.cardKeys(layout.xp, c, layout.xKeys).includes(key)).length; }
  function limitBadge(v, prop, key) {
    const max = v.limits?.[limitKey(prop, key)];
    if (!max) return null;
    const n = columnCount(key);
    return h('span', { class: 'limit' + (n > max ? ' over' : ''), title: n + ' cards, limit ' + max + (n > max ? ': too many' : '') }, n + '/' + max);
  }
  async function setLimit(prop, key) {
    const cur = view().limits?.[limitKey(prop, key)];
    const raw = await ask('Most cards in “' + Q.label(prop, key) + '” (empty: no limit)', cur ? String(cur) : '');
    if (raw === null) return;
    const n = parseInt(raw, 10);
    setView(x => {
      const lim = { ...(x.limits || {}) };
      if (n > 0) lim[limitKey(prop, key)] = n; else delete lim[limitKey(prop, key)];
      if (Object.keys(lim).length) x.limits = lim; else delete x.limits;
    });
  }

  function paint() {
    const v = view();
    const { G } = L, { xp, yp } = layout;
    const cull = culling(), vp = cull ? viewRect() : null;
    const seen = r => !cull || (r.x < vp.x1 && r.x + r.w > vp.x0 && r.y < vp.y1 && r.y + r.h > vp.y0);
    const colorProp = M.prop(doc, v.color);
    const totals = Q.totals(doc, v, layout.visible);
    const frag = document.createDocumentFragment();
    const fmt = Q.formatNumber;

    // Header sizes (#83) and text directions (#84) come from the view.
    const hd = layout.hdr, rot = textDirections(v);
    const resizer = (key, r, dir) => { const el = h('div', { class: 'hresize ' + dir, 'data-hdr': key, title: 'Drag to resize' }); place(el, r); return el; };
    if (xp) {
      if (hd.colAxisH) {
        const ax = h('div', { class: 'axis axis-x' + (rot.xName === 'v' ? ' vert' : ''), title: 'Edit property “' + xp.name + '” (right-click for more)', 'data-prop': xp.id, 'data-rot': 'xName' }, h('span', {}, xp.name));
        place(ax, { x: layout.left, y: 0, w: layout.width - layout.left, h: hd.colAxisH });
        frag.append(ax);
      }
      const today = Q.todayKey(xp);
      for (const col of layout.cols) {
        if (!hd.colHeadH || !seen({ x: col.x, y: 0, w: col.w, h: 1 })) continue;
        const el = h('div', { class: 'colhead' + ((xp.type === 'text' || xp.type === 'tags') && col.key !== Q.EMPTY ? ' draggable' : '') + (col.key === Q.EMPTY ? ' empty-key' : '') + (col.key === today ? ' today' : '') + (rot.xValues === 'v' ? ' vert' : ''), 'data-axis': 'x', 'data-key': col.key },
          h('span', { class: 'lbl', title: Q.label(xp, col.key) }, Q.label(xp, col.key)),
          totals && totals.cols[col.key] !== undefined ? h('span', { class: 'total', title: totalName(v) }, fmt(totals.cols[col.key])) : null,
          limitBadge(v, xp, col.key));
        place(el, { x: col.x, y: hd.colAxisH, w: col.w, h: hd.colHeadH });
        frag.append(el);
      }
      if (hd.colAxisH) frag.append(resizer('colAxisH', { x: layout.left, y: hd.colAxisH - 3, w: layout.width - layout.left, h: 6 }, 'ns'));
      if (hd.colHeadH) frag.append(resizer('colHeadH', { x: layout.left, y: hd.colAxisH + hd.colHeadH - 3, w: layout.width - layout.left, h: 6 }, 'ns'));
    }
    if (yp) {
      if (hd.rowAxisW) {
        const ax = h('div', { class: 'axis axis-y' + (rot.yName === 'v' ? ' vert' : ''), title: 'Edit property “' + yp.name + '” (right-click for more)', 'data-prop': yp.id, 'data-rot': 'yName' }, h('span', {}, yp.name));
        place(ax, { x: 0, y: layout.top, w: hd.rowAxisW, h: layout.height - layout.top });
        frag.append(ax);
      }
      const today = Q.todayKey(yp);
      for (const row of layout.rows) {
        if (!hd.rowHeadW || !seen({ x: 0, y: row.y, w: 1, h: row.h })) continue;
        const el = h('div', { class: 'rowhead' + ((yp.type === 'text' || yp.type === 'tags') && row.key !== Q.EMPTY ? ' draggable' : '') + (row.key === Q.EMPTY ? ' empty-key' : '') + (row.key === today ? ' today' : '') + (rot.yValues === 'v' ? ' vert' : ''), 'data-axis': 'y', 'data-key': row.key },
          h('span', { class: 'lbl', title: Q.label(yp, row.key) }, Q.label(yp, row.key)),
          totals && totals.rows[row.key] !== undefined ? h('span', { class: 'total' }, fmt(totals.rows[row.key])) : null);
        place(el, { x: hd.rowAxisW, y: row.y, w: hd.rowHeadW, h: row.h });
        frag.append(el);
      }
      if (hd.rowAxisW) frag.append(resizer('rowAxisW', { x: hd.rowAxisW - 3, y: layout.top, w: 6, h: layout.height - layout.top }, 'ew'));
      if (hd.rowHeadW) frag.append(resizer('rowHeadW', { x: hd.rowAxisW + hd.rowHeadW - 3, y: layout.top, w: 6, h: layout.height - layout.top }, 'ew'));
    }
    if (xp && yp) {
      const c = h('div', { class: 'corner' }, h('button', { title: 'Swap columns and rows (Ctrl/⌘ \\)', 'data-act': 'swap' }, '⇄'));
      place(c, { x: 0, y: 0, w: layout.left, h: layout.top });
      frag.append(c);
    }
    const firstCol = layout.cols[0]?.key, firstRow = layout.rows[0]?.key;
    for (const b of layout.boxes.values()) {
      if (!seen(b)) continue;
      const el = h('div', { class: 'box' + (b.xk === firstCol ? ' first-col' : '') + (b.yk === firstRow ? ' first-row' : ''), 'data-box': b.key });
      if (totals && totals.boxes[b.key] !== undefined && (xp && yp) && b.badge) {
        // In the corner no card covers; it sits above the cards so it is never hidden.
        const bd = b.badge, t = h('span', { class: 'total box-total' }, fmt(totals.boxes[b.key]));
        Object.assign(t.style, bd.align === 'right' ? { right: px(b.w - bd.x - bd.w), left: 'auto' } : { left: px(bd.x), right: 'auto' }, { top: px(bd.y), bottom: 'auto' });
        el.append(t);
      }
      place(el, b);
      frag.append(el);
    }
    const labels = v.labels.map(id => M.prop(doc, id)).filter(Boolean);
    const compact = v.cardSize === 'compact';
    const title = doc.properties[0];
    const stretchable = (prop, keys, a, b) => prop && (M.rangeTypes.includes(prop.type) || prop.type === 'tags') && keys[a] !== Q.EMPTY && keys[b] !== Q.EMPTY;
    const reached = traced();
    // #87: a selected arrow outlines the two cards it joins.
    const sel = selectedArrow && doc.connections.find(k => k.id === selectedArrow);
    const arrowEnds = new Set(sel ? [sel.from, sel.to] : []);
    const hits = searchHits();
    const calcBadge = id => {
      if (!calcResult || !calcResult.connected.has(id)) return null;
      const n = calcResult.values.get(id), sign = { max: '↗', sum: 'Σ', min: '↘' }[v.calc.mode];
      const fl = calcResult.float?.get(id);
      const text = Number.isFinite(n) ? sign + ' ' + Q.formatNumber(n) + (fl > 1e-9 ? ' · float ' + Q.formatNumber(fl) : '') : '∞ cycle';
      return h('span', { class: 'calc' + (calcResult.critical?.has(id) ? ' crit' : ''), title: 'Calculated along ' + (M.arrowType(doc, v.calc.arrows)?.name || '') + ' arrows' }, text);
    };
    // Frames around the boxes of stretched cards shown once (behind the cards).
    for (const f of layout.frames || []) {
      if (!seen(f)) continue;
      const fc = colorProp ? Q.colorOf(colorProp, Q.cardKey(colorProp, M.card(doc, f.card))) : null;
      const el = h('div', { class: 'frame' + (selected.has(f.card) ? ' selected' : ''), 'data-frame': f.card },
        h('span', { class: 'frame-tab', title: cardTitle(f.card) + ': covers these boxes (click to select it)', 'data-select': f.card }, cardTitle(f.card)));
      if (fc) el.style.setProperty('--fc', fc);
      place(el, f);
      frag.append(el);
    }
    // Every piece of a card is drawn: usually one, more for linked copies.
    const byId = new Map(layout.visible.map(c => [c.id, c]));
    const pieces = [...layout.cards];
    for (const [piece, r] of pieces) {
      const c = byId.get(r.card);
      if (!c || !seen(r)) continue;
      const s = r.span, spanning = s.x0 !== s.x1 || s.y0 !== s.y1;
      const color = colorProp ? Q.colorOf(colorProp, Q.cardKey(colorProp, c)) : null;
      // Edge handles stretch a card across columns (left/right) and rows (top/bottom).
      const handles = [];
      if (stretchable(xp, layout.xKeys, s.x0, s.x1)) handles.push('l', 'r');
      if (stretchable(yp, layout.yKeys, s.y0, s.y1)) handles.push('t', 'b');
      const late = Q.lateBy(doc, c);
      const content = [
        c.image ? h('img', { class: 'thumb', src: c.image, alt: '', draggable: false }) : null,
        h('div', { class: 'title' }, c.values[title.id] || h('span', { class: 'muted' }, 'Untitled')),
        compact ? null : labels.map(p => h('div', { class: 'field' + (late.includes(p) ? ' late' : '') }, h('span', { class: 'k' }, p.name), periodsText(p, c, r) || h('span', { class: 'v' }, fieldText(p, c.values[p.id])))),
        late.length ? h('span', { class: 'late-badge', title: late.map(p => p.name).join(', ') + ' has passed and the card is not done' }, 'Late') : null,
        c.notes || c.links?.length ? h('span', { class: 'notes-dot', title: [c.notes ? 'Has notes' : '', c.links?.length ? c.links.length + ' link' + (c.links.length > 1 ? 's' : '') : ''].filter(Boolean).join(' · ') },
          (c.notes ? '✎' : '') + (c.links?.length ? ' 🔗' + (c.links.length > 1 ? c.links.length : '') : '')) : null,
        calcBadge(c.id)];
      const el = h('div', { class: 'card' + (selected.has(c.id) ? ' selected' : '') + (compact ? ' compact' : '') + (late.length ? ' late' : '') + (color ? ' colored' : '') + (color && isDark(color) ? ' on-dark' : '') + (spanning ? ' spanning' : '')
        + (reached ? (reached.has(c.id) ? (c.id === trace.id ? ' trace-root' : '') : ' dim') : '')
        + (calcResult?.critical?.has(c.id) ? ' critical' : '') + (r.copies > 1 ? ' linked' : '') + (r.framed ? ' framed' : '') + (arrowEnds.has(c.id) ? ' arrow-end' : '')
        + (hits ? (hits.has(c.id) ? ' search-hit' + (c.id === hits.current ? ' search-current' : '') : ' search-miss') : ''), 'data-id': c.id, 'data-piece': piece },
        content,
        r.copies > 1 ? h('span', { class: 'copy-badge', title: 'Linked copy ' + (r.copy + 1) + ' of ' + r.copies + ': the same card, shown once for each separate place it belongs. Editing one edits all.' }, '⧉ ' + (r.copy + 1) + '/' + r.copies) : null,
        ['r', 'l', 't', 'b'].map(side => h('div', { class: 'connector c-' + side, 'data-side': side, title: 'Drag to another card to draw an arrow from this side' })),
        handles.map(edge => h('div', { class: 'handle handle-' + edge, 'data-edge': edge, title: edge === 'l' || edge === 'r' ? 'Drag to stretch across columns' : 'Drag to stretch across rows' })));
      if (color) el.style.background = color;
      if (r.framed && color) el.style.setProperty('--fc', color);
      place(el, r);
      frag.append(el);
    }
    frag.append(arrowsLayer);
    if (!doc.cards.length) {
      const hint = h('div', { class: 'empty-hint' }, 'Double-click a box to add a card, or use “+ Card”.');
      place(hint, { x: layout.left, y: layout.top + 20, w: Math.max(260, layout.width - layout.left), h: 40 });
      frag.append(hint);
    }
    canvas.replaceChildren(frag);
    applyZoom();
    renderStatus();
  }

  // Dark card colours (e.g. imported from Hyper Plan) get light text.
  function isDark(hex) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
    if (!m) return false;
    const [r, g, b] = m.slice(1).map(x => parseInt(x, 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.22;
  }

  // #108: a card's amounts per period. With the date property as columns, each amount sits under its
  // column; otherwise they are listed in order.
  function periodsText(p, c, r) {
    const list = c.amounts?.[p.id] && Q.periodAmounts(doc, p, c);
    if (!list?.length) return null;
    const title = list.map(a => a.label + ': ' + (a.n === undefined ? '—' : Q.formatNumber(a.n))).join('\n');
    if (layout.xp?.id === p.per && r && r.span.x0 !== r.span.x1) {
      const row = h('span', { class: 'v periods', title });
      // Each amount is centred on the part of the card inside its column, clear of the property name.
      const nameEnd = 12 + p.name.length * 6.5;
      for (const seg of periodSegments(r, nameEnd)) {
        const a = list.find(x => x.key === layout.xKeys[seg.i]);
        const el = h('span', {}, a?.n === undefined ? '—' : Q.formatNumber(a.n));
        Object.assign(el.style, { left: px(seg.x), width: px(seg.w) });
        row.append(el);
      }
      return row;
    }
    return h('span', { class: 'v', title }, list.map(a => a.n === undefined ? '—' : Q.formatNumber(a.n)).join(' · '));
  }
  // The parts of a card piece inside each column it spans, relative to the card: [{ i, x, w }].
  function periodSegments(r, start = 0) {
    const out = [];
    for (let i = r.span.x0; i <= r.span.x1; i++) {
      const col = layout.cols[i];
      const x0 = Math.max(col.x, r.x + (i === r.span.x0 ? start : 0)), x1 = Math.min(col.x + col.w, r.x + r.w);
      out.push({ i, x: x0 - r.x, w: Math.max(0, x1 - x0) });
    }
    return out;
  }
  function fieldText(p, value) {
    if (p.type === 'checkbox') return value ? '✓' : '—';
    if (p.type === 'tags') return value.length ? value.map(t => h('span', { class: 'tag' }, t)) : '—';
    if (M.isEmpty(value)) return '—';
    if (p.type === 'number') return M.isRange(value) ? Q.formatNumber(value.from) + ' – ' + Q.formatNumber(value.to) : Q.formatNumber(value);
    return Q.display(p, value);
  }

  // ---------- arrows ----------
  const arrowVis = (v, typeId) => v.arrows[typeId] || 'show';
  const DASH = { solid: null, dashed: '7 5', dotted: '1.5 4.5' };

  const pathD = R.pathD;

  // While cards are dragged, arrows are re-routed every frame around the cards' current positions.
  let liveFrame = 0;
  function liveArrows(ids, dx, dy) {
    if (doc.connections.length > 60) { canvas.querySelector('.arrows')?.classList.add('moving'); return; }
    cancelAnimationFrame(liveFrame);
    liveFrame = requestAnimationFrame(() => {
      const cards = new Map(layout.cards);
      for (const id of ids) { const r = cards.get(id); if (r) cards.set(id, { ...r, x: r.x + dx, y: r.y + dy }); }
      canvas.querySelector('.arrows')?.replaceWith(renderArrows(view(), { ...layout, cards }));
    });
  }

  // Large boards route arrows in a background worker; until it answers, arrows are drawn as simple
  // provisional lines. Small boards (and live dragging) route right away.
  let worker, routeJob = 0;
  const bigBoard = () => doc.cards.length > 1500 || doc.connections.length > 150;
  function routerWorker() {
    if (worker !== undefined) return worker;
    try {
      worker = new Worker('board-router-worker.js');
      worker.onerror = () => { worker = null; renderBoard(); };
      worker.onmessage = e => {
        if (e.data.job !== routeJob) return; // a newer layout replaced this one
        arrowsLayer = drawArrows(view(), e.data.result, layout, false);
        canvas.querySelector('.arrows')?.replaceWith(arrowsLayer);
        renderStatus();
        if (selected.size === 0 && !selectedArrow) renderPane();
      };
    } catch { worker = null; }
    return worker;
  }
  function provisionalRoutes(lay, conns) {
    const routes = conns.filter(k => lay.cards.has(k.from) && lay.cards.has(k.to)).map(k => {
      const a = L.solid(lay.cards.get(k.from)), b = L.solid(lay.cards.get(k.to));
      const p = { x: a.x + a.w, y: a.y + a.h / 2 }, q = { x: b.x, y: b.y + b.h / 2 }, mx = (p.x + q.x) / 2;
      return { id: k.id, type: k.type, from: k.from, to: k.to, points: [p, { x: mx, y: p.y }, { x: mx, y: q.y }, q], hops: {}, crossing: [] };
    });
    return { routes, crossing: 0 };
  }

  function renderArrows(v, lay = layout) {
    const conns = doc.connections.filter(k => arrowVis(v, k.type) !== 'hide');
    const live = lay !== layout;
    if (!live && bigBoard() && conns.length && routerWorker()) {
      const job = ++routeJob;
      worker.postMessage({ job, connections: conns, layout: {
        cards: [...lay.cards], cols: lay.cols, rows: lay.rows, left: lay.left, top: lay.top, width: lay.width, height: lay.height } });
      return drawArrows(v, provisionalRoutes(lay, conns), lay, true);
    }
    if (!live) routeJob++;
    return drawArrows(v, R.route(lay, conns), lay, false);
  }

  function drawArrows(v, { routes, crossing }, lay, provisional) {
    arrowCrossings = crossing;
    const layer = svg('svg', { class: 'arrows' + (provisional ? ' provisional' : ''), width: lay.width, height: lay.height });
    const defs = svg('defs');
    for (const t of doc.connectionTypes) {
      defs.append(svg('marker', { id: 'ah-' + t.id, viewBox: '0 0 10 10', refX: 8.5, refY: 5, markerWidth: 6, markerHeight: 6, markerUnits: 'strokeWidth', orient: 'auto-start-reverse' },
        svg('path', { d: 'M0,1 L10,5 L0,9 z', fill: t.color })));
    }
    layer.append(defs);
    const reached = traced();
    const conflicts = Q.dateConflicts(doc);
    arrowConflicts = routes.filter(rt => conflicts.has(rt.id)).length;
    for (const rt of routes) {
      const t = M.arrowType(doc, rt.type), sel = rt.id === selectedArrow;
      const off = reached && !(reached.has(rt.from) && reached.has(rt.to));
      const g = svg('g', { class: 'arrow' + (sel ? ' selected' : ''), 'data-arrow': rt.id, opacity: off ? 0.1 : arrowVis(v, rt.type) === 'fade' ? 0.25 : null });
      g.append(svg('path', { class: 'arrow-hit', d: pathD(rt.points) }));
      // Normal runs are solid lines; runs through a card are dashed with a halo.
      const runs = R.runs(rt);
      runs.forEach((run, ri) => {
        const pts = rt.points.slice(run.from, run.to + 1);
        const d = pathD(pts, i => rt.hops[run.from + i]);
        const last = ri === runs.length - 1;
        if (run.crossing) g.append(svg('path', { class: 'arrow-halo', d }));
        const crit = calcResult?.criticalArrows?.has(rt.id), against = conflicts.has(rt.id);
        g.append(svg('path', {
          class: 'arrow-line' + (run.crossing ? ' crossing' : '') + (crit ? ' critical' : '') + (against ? ' against' : ''), d, stroke: crit || against ? 'var(--danger)' : t.color,
          'stroke-dasharray': run.crossing ? '5 4' : DASH[t.dash], 'marker-end': last ? `url(#ah-${t.id})` : null,
          'marker-start': ri === 0 && t.heads === 'both' ? `url(#ah-${t.id})` : null // #78
        }));
      });
      g.append(svg('title', {}, `${t.name}: ${cardTitle(rt.from)} → ${cardTitle(rt.to)}` + (rt.crossing.length ? ' (passes over a card: there is no free way around it)' : '')
        + (conflicts.has(rt.id) ? ' (goes against the dates: “' + cardTitle(rt.from) + '” is due after “' + cardTitle(rt.to) + '”)' : '')));
      layer.append(g);
      // #102: the selected arrow's two ends can be dragged to another card or side.
      if (sel && !provisional) for (const [end, p] of [['from', rt.points[0]], ['to', rt.points[rt.points.length - 1]]]) {
        layer.append(svg('circle', { class: 'arrow-grip', 'data-grip': end, cx: p.x, cy: p.y, r: 5.5 },
          svg('title', {}, end === 'from' ? 'Drag to move the start of the arrow to another card or side' : 'Drag to move the end of the arrow to another card or side')));
      }
    }
    return layer;
  }
  const cardTitle = id => M.card(doc, id)?.values[doc.properties[0].id] || 'Untitled';

  function renderSelection() {
    for (const el of canvas.querySelectorAll('.card')) el.classList.toggle('selected', selected.has(el.dataset.id));
    for (const el of canvas.querySelectorAll('.frame')) el.classList.toggle('selected', selected.has(el.dataset.frame));
    renderStatus();
  }
  function renderStatus() {
    const v = view();
    const parts = [layout.visible.length === doc.cards.length ? doc.cards.length + ' cards' : layout.visible.length + ' of ' + doc.cards.length + ' cards shown'];
    if (selected.size) parts.push(selected.size + ' selected');
    if (doc.connections.length) parts.push(doc.connections.length + ' arrow' + (doc.connections.length > 1 ? 's' : '') + (arrowsLayer?.classList.contains('provisional') ? ' (routing…)' : ''));
    const reached = traced();
    if (reached) parts.push('Tracing ' + (reached.size - 1) + ' card' + (reached.size === 2 ? '' : 's') + ' connected to “' + cardTitle(trace.id) + '”');
    const lateCount = layout.visible.filter(c => Q.lateBy(doc, c).length).length;
    if (lateCount) parts.push(lateCount + ' late');
    if (arrowConflicts) parts.push('⚠ ' + arrowConflicts + ' arrow' + (arrowConflicts > 1 ? 's go' : ' goes') + ' against the dates (red)');
    if (arrowCrossings) parts.push('⚠ ' + arrowCrossings + ' arrow' + (arrowCrossings > 1 ? 's pass' : ' passes') + ' over a card (drawn dashed)');
    const tp = M.prop(doc, v.total);
    if (tp && selected.size > 1) {
      const sum = [...selected].map(id => M.card(doc, id)?.values[tp.id]).filter(n => typeof n === 'number').reduce((a, b) => a + b, 0);
      parts.push(tp.name + ' of selection: ' + Q.formatNumber(sum));
    }
    $('status').textContent = parts.join(' · ');
    $('hint').textContent = v.inBox === 'manual' ? 'Drag cards anywhere inside a box · double-click a box to add a card' : 'Cards are sorted by ' + (M.prop(doc, v.inBox)?.name || '') + ' inside boxes';
  }
  let boardMeta = { name: 'Board', tutorial: false }; // the open board's name in the browser's list
  const docTitle = () => boardMeta.name || (S.fileName ? S.fileName.replace(/\.board\.json$|\.json$/, '') : 'Board');
  function renderToolbar() {
    $('undo').disabled = !history.canUndo;
    $('redo').disabled = !history.canRedo;
    document.title = docTitle() + ' — Board';
  }

  // ---------- zoom ----------
  function applyZoom() {
    if (!layout) return;
    canvas.style.transform = `scale(${zoom})`;
    sizer.style.width = px(layout.width * zoom + 48);
    sizer.style.height = px(layout.height * zoom + 48);
    $('zoomLabel').textContent = Math.round(zoom * 100) + '%';
  }
  function setZoom(z, anchor) {
    z = Math.min(3, Math.max(0.2, z));
    fitting = false;
    const rect = scroller.getBoundingClientRect();
    const ax = anchor ? anchor.x - rect.left : rect.width / 2, ay = anchor ? anchor.y - rect.top : rect.height / 2;
    const lx = (scroller.scrollLeft + ax - 24) / zoom, ly = (scroller.scrollTop + ay - 24) / zoom;
    zoom = z;
    applyZoom();
    scroller.scrollLeft = lx * zoom + 24 - ax;
    scroller.scrollTop = ly * zoom + 24 - ay;
    if (culling()) paint();
  }
  function zoomFit() {
    fitting = true;
    if (!layout) return;
    const w = scroller.clientWidth - 48, hgt = scroller.clientHeight - 48;
    zoom = Math.min(1.25, Math.max(0.2, Math.min(w / layout.width, hgt / layout.height)));
    applyZoom();
    if (culling()) paint();
  }
  const toLayout = e => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom };
  };

  // ---------- pointer interaction on the board ----------
  let drag = null;
  // Keeps pointer events coming to the board during a drag (ignored for synthetic events).
  const capture = e => { try { canvas.setPointerCapture(e.pointerId); } catch { /* no active pointer */ } };
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    closeMenu();
    const grip = e.target.closest('.arrow-grip');
    if (grip && selectedArrow) { startRewire(e, selectedArrow, grip.dataset.grip, grip); return; }
    const arrowEl = e.target.closest('[data-arrow]');
    if (arrowEl) { selectArrow(arrowEl.dataset.arrow); return; }
    const tab = e.target.closest('[data-select]');
    if (tab) { selectedArrow = null; selected = new Set([tab.dataset.select]); renderBoard(); renderPane(); return; }
    if (selectedArrow) { selectedArrow = null; renderBoard(); renderPane(); }
    const cardEl = e.target.closest('.card');
    if (cardEl && cardEl.querySelector('[contenteditable=true]')) return;
    const dot = e.target.closest('.connector');
    if (dot) return startConnect(e, cardEl.dataset.id, cardEl.dataset.piece, dot.dataset.side);
    const handle = e.target.closest('.handle');
    if (handle) return startResize(e, cardEl.dataset.id, handle.dataset.edge, cardEl.dataset.piece);
    if (cardEl) return startCardDrag(e, cardEl.dataset.id, cardEl.dataset.piece);
    const act = e.target.closest('[data-act]');
    if (act) return;
    const sizer = e.target.closest('.hresize');
    if (sizer) return startHeaderResize(e, sizer.dataset.hdr);
    const head = e.target.closest('.colhead.draggable,.rowhead.draggable');
    if (head) return startHeadDrag(e, head);
    if (e.target.closest('.axis,.colhead,.rowhead')) return;
    startMarquee(e);
  });
  // #79: a click outside the board (the empty area around it) clears the selection, and the pane, if
  // it is open, goes back to the general settings.
  scroller.addEventListener('pointerdown', e => {
    // #101: the board may have redrawn the clicked element already (it is then detached): not outside.
    if (e.button !== 0 || !e.target.isConnected || canvas.contains(e.target)) return;
    closeMenu();
    if (!selected.size && !selectedArrow) return;
    selected.clear(); selectedArrow = null;
    renderBoard(); renderPane();
  });
  // Hovering one linked copy highlights the others, so it is clear they are the same card.
  let hoverId = null;
  canvas.addEventListener('pointerover', e => {
    const el = e.target.closest('.card.linked'), id = el?.dataset.id || null;
    if (id === hoverId) return;
    for (const old of canvas.querySelectorAll('.card.sibling-hover')) old.classList.remove('sibling-hover');
    hoverId = id;
    if (id) for (const sib of canvas.querySelectorAll(`.card[data-id="${CSS.escape(id)}"]`)) sib.classList.add('sibling-hover');
  });
  canvas.addEventListener('click', e => {
    const act = e.target.closest('[data-act]');
    if (act?.dataset.act === 'swap') swapAxes();
    const axis = e.target.closest('.axis');
    if (axis) propertyDialog(axis.dataset.prop);
  });
  // #96: while a pointer is captured for dragging, the browser sends the double-click to the board itself,
  // so the card and box are found by position.
  canvas.addEventListener('dblclick', e => {
    if (e.target.closest('[contenteditable=true],.colhead,.rowhead,.axis,[data-arrow]')) return;
    const p = toLayout(e), id = cardAt(p);
    if (id) return editTitleInline(id);
    const box = L.boxAt(layout, p.x, p.y);
    if (box) addCardInBox(box, p);
  });
  canvas.addEventListener('contextmenu', e => {
    const arrowEl = e.target.closest('[data-arrow]');
    if (arrowEl) { e.preventDefault(); selectArrow(arrowEl.dataset.arrow); arrowMenu(e, arrowEl.dataset.arrow); return; }
    const head = e.target.closest('.colhead,.rowhead');
    const cardEl = e.target.closest('.card');
    const bar = e.target.closest('.axis');
    if (bar) { e.preventDefault(); showMenu(e.clientX, e.clientY, directionItems(bar.dataset.rot)); return; }
    if (head) { e.preventDefault(); headerMenu(e, head.dataset.axis, head.dataset.key); }
    else if (cardEl) {
      e.preventDefault();
      if (!selected.has(cardEl.dataset.id)) { selected = new Set([cardEl.dataset.id]); renderSelection(); renderPane(); }
      cardMenu(e);
    } else {
      // #95: right-clicking an empty part of a box shows the board's own menu.
      const p = toLayout(e), box = L.boxAt(layout, p.x, p.y);
      if (!box) return;
      e.preventDefault();
      showMenu(e.clientX, e.clientY, [
        { label: 'Add card here', action: () => addCardInBox(box, p) },
        { label: 'Select the cards in this box', disabled: !box.count && ![...layout.cards.values()].some(r => r.box === box.key), action: () => {
          selected = new Set([...layout.cards.values()].filter(r => r.box === box.key).map(r => r.card)); renderSelection(); renderPane();
        } },
        { label: 'Tidy this box', disabled: view().inBox !== 'manual', action: () => setView(x => {
          const map = x.positions[M.positionKey(x)] || {};
          for (const r of layout.cards.values()) if (r.box === box.key) { delete map[r.card]; delete map[r.card + '@' + box.key]; }
        }) }
      ]);
    }
  });

  // `piece` is the laid-out piece that was grabbed: the card itself, or one of its linked copies.
  // Other selected cards move by their first piece.
  function startCardDrag(e, id, piece = id) {
    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      selected.has(id) ? selected.delete(id) : selected.add(id);
      renderSelection(); renderPane();
      return;
    }
    if (!selected.has(id)) { selected = new Set([id]); renderSelection(); renderPane(); }
    const start = toLayout(e);
    const pieces = new Map([...selected].filter(i => layout.cards.has(i)).map(i => [i, i]));
    if (layout.cards.has(piece)) pieces.set(id, piece);
    drag = { kind: 'card', grab: id, ids: [...pieces.keys()], pieces, start, moved: false, target: null, thumb: !!e.target.closest?.('.thumb'),
      col: L.colIndexAt(layout, start.x), row: L.rowIndexAt(layout, start.y) };
    capture(e);
  }
  function selectArrow(id) {
    selectedArrow = id;
    selected.clear();
    renderBoard(); renderPane();
  }
  // The card under a point.
  function cardAt(p) {
    let hit = null;
    for (const [id, r] of layout.cards) {
      const s = L.solid(r);
      if (p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h) hit = r.card || id;
    }
    return hit;
  }
  // Drawing an arrow: drag from a card's connector dot to another card, or to an empty spot in a box
  // to create a new card there that the arrow points to.
  function startConnect(e, id, piece = id, side = 'r') {
    const r = L.solid(layout.cards.get(piece) || layout.cards.get(id));
    const from = side === 'l' ? { x: r.x, y: r.y + r.h / 2 } : side === 't' ? { x: r.x + r.w / 2, y: r.y } : side === 'b' ? { x: r.x + r.w / 2, y: r.y + r.h } : { x: r.x + r.w, y: r.y + r.h / 2 };
    const line = svg('line', { class: 'arrow-draft', x1: from.x, y1: from.y, x2: from.x, y2: from.y });
    const layer = svg('svg', { class: 'arrows draft', width: layout.width, height: layout.height }, line);
    canvas.append(layer);
    drag = { kind: 'connect', from: id, fromSide: side, start: toLayout(e), moved: false, line, layer, target: null };
    capture(e);
  }
  function moveConnect(p) {
    drag.line.setAttribute('x2', p.x);
    drag.line.setAttribute('y2', p.y);
    const target = cardAt(p);
    if (target !== drag.target) {
      canvas.querySelector('.card.connect-target')?.classList.remove('connect-target');
      if (target && target !== drag.from) canvas.querySelector(`.card[data-id="${CSS.escape(target)}"]`)?.classList.add('connect-target');
      drag.target = target;
    }
  }
  function finishConnect(d, p) {
    d.layer.remove();
    const type = view().arrowType;
    const target = cardAt(p);
    if (target && target !== d.from) {
      // #76: the arrow leaves from the dot's side and enters at the target side nearest the drop point.
      const toSide = dropSide(target, p) ?? undefined;
      let k;
      change(doc => { k = M.addConnection(doc, d.from, target, type, { fromSide: d.fromSide, toSide }); });
      if (k) { selectedArrow = k.id; selected.clear(); renderBoard(); renderPane(); }
      return;
    }
    const box = L.boxAt(layout, p.x, p.y);
    if (!box) { renderBoard(); return; }
    let created;
    change(doc => {
      const values = {};
      if (layout.xp) values[layout.xp.id] = Q.keyToValue(layout.xp, box.xk);
      if (layout.yp) values[layout.yp.id] = Q.keyToValue(layout.yp, box.yk);
      created = M.addCard(doc, values);
      if (view().inBox === 'manual') M.setPosition(view(), created.id, L.slotFor(layout, box, p.x - 20, p.y - 20));
      M.addConnection(doc, d.from, created.id, type, { fromSide: d.fromSide });
    });
    selected = new Set([created.id]);
    renderSelection(); renderPane();
    editTitleInline(created.id, { isNew: true });
  }
  // The side of a card a drop lands on: a drop close to an edge picks that edge; a drop in the middle
  // gives null (the side stays automatic).
  function dropSide(target, p) {
    const hit = [...layout.cards.entries()].map(([id, r]) => ({ r, id })).find(({ r, id }) => (r.card || id) === target && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h)?.r;
    const nearest = hit ? [['l', p.x - hit.x, hit.w], ['r', hit.x + hit.w - p.x, hit.w], ['t', p.y - hit.y, hit.h], ['b', hit.y + hit.h - p.y, hit.h]].sort((a, b) => a[1] - b[1])[0] : null;
    return nearest && nearest[1] <= Math.min(24, nearest[2] * 0.25) ? nearest[0] : null;
  }
  // #102: dragging an end of the selected arrow. The other end stays; a draft line follows the pointer.
  function startRewire(e, id, end, grip) {
    const k = doc.connections.find(x => x.id === id);
    if (!k) return;
    const other = canvas.querySelector(`.arrow-grip[data-grip="${end === 'from' ? 'to' : 'from'}"]`);
    const fixed = { x: +other.getAttribute('cx'), y: +other.getAttribute('cy') };
    const line = svg('line', { class: 'arrow-draft', x1: fixed.x, y1: fixed.y, x2: +grip.getAttribute('cx'), y2: +grip.getAttribute('cy') });
    const layer = svg('svg', { class: 'arrows draft', width: layout.width, height: layout.height }, line);
    canvas.append(layer);
    canvas.querySelector(`.arrow[data-arrow="${CSS.escape(id)}"]`)?.classList.add('rewiring');
    grip.classList.add('dragging');
    drag = { kind: 'rewire', id, end, from: end === 'from' ? k.to : k.from, start: toLayout(e), moved: false, line, layer, target: null };
    capture(e);
  }
  function finishRewire(d, p) {
    d.layer.remove();
    canvas.querySelector('.card.connect-target')?.classList.remove('connect-target');
    const target = cardAt(p);
    if (!target || target === d.from) { renderBoard(); return; }
    let ok = false;
    change(doc => { ok = M.moveConnectionEnd(doc, d.id, d.end, target, dropSide(target, p)); });
    if (!ok) { renderBoard(); toast('There is already such an arrow between these cards'); }
  }
  function arrowMenu(e, id) {
    const k = doc.connections.find(x => x.id === id);
    if (!k) return;
    showMenu(e.clientX, e.clientY, [
      ...doc.connectionTypes.map(t => ({ label: (t.id === k.type ? '✓ ' : '   ') + t.name, action: () => change(doc => M.setConnectionType(doc, id, t.id)) })),
      '-',
      { label: 'Reverse direction', action: () => change(doc => M.reverseConnection(doc, id)) },
      { label: 'Delete arrow', action: () => deleteArrow(id) }
    ]);
  }
  function deleteArrow(id) {
    change(doc => M.deleteConnections(doc, [id]));
    selectedArrow = null;
    renderBoard(); renderPane();
  }

  // While a card is dragged in Manual mode, the target box shows its cells and the cell it will land in.
  function showCells(box) {
    canvas.querySelectorAll('.cell-outline').forEach(el => el.remove());
    if (!box || view().inBox !== 'manual') return;
    const SW = layout.cardW + L.G.GAP, SH = layout.cardH + L.G.GAP;
    for (let r = 0; r < box.rows + 1; r++) for (let c = 0; c < box.cols; c++) {
      if (box.y + box.oy + r * SH + layout.cardH > box.y + box.h + SH) continue;
      const el = h('div', { class: 'cell-outline' });
      place(el, { x: box.x + box.ox + c * SW, y: box.y + box.oy + r * SH, w: layout.cardW, h: layout.cardH });
      canvas.append(el);
    }
  }
  function showLanding(box, dx, dy) {
    let ghost = canvas.querySelector('.cell-landing');
    const grabbed = layout.cards.get(drag.pieces.get(drag.grab));
    const single = grabbed && grabbed.kind === 'single';
    if (!box || view().inBox !== 'manual' || !single) { ghost?.remove(); return; }
    const swap = drag.pieces.size === 1 ? L.swapTarget(layout, box, drag.pieces.get(drag.grab), grabbed.x + dx, grabbed.y + dy) : null;
    const slot = swap ? swap.cell : L.slotFor(layout, box, grabbed.x + dx, grabbed.y + dy, new Set(drag.pieces.values()), new Set());
    if (!ghost) canvas.append(ghost = h('div', { class: 'cell-landing' }));
    const SW = layout.cardW + L.G.GAP, SH = layout.cardH + L.G.GAP;
    place(ghost, { x: box.x + box.ox + slot.c * SW, y: box.y + box.oy + slot.r * SH, w: layout.cardW, h: layout.cardH });
  }

  function startResize(e, id, edge, piece = id) {
    if (!selected.has(id) || selected.size > 1) { selected = new Set([id]); renderSelection(); renderPane(); }
    const el = canvas.querySelector(`.card[data-piece="${CSS.escape(piece)}"]`);
    const r = layout.cards.get(piece);
    const span = { ...r.span };
    drag = { kind: 'resize', id, edge, el, rect: { x: r.x, y: r.y, w: r.w, h: r.h }, span, next: null, start: toLayout(e), moved: false };
    capture(e);
  }
  // Last index a range may reach on an axis (the "(empty)" column/row can't be part of a range).
  const lastRangeIndex = keys => keys[keys.length - 1] === Q.EMPTY ? keys.length - 2 : keys.length - 1;
  function moveResize(p) {
    const s = { ...drag.span }, edge = drag.edge, across = edge === 'l' || edge === 'r';
    const i = Math.max(0, Math.min(lastRangeIndex(across ? layout.xKeys : layout.yKeys), across ? L.colIndexAt(layout, p.x) : L.rowIndexAt(layout, p.y)));
    if (edge === 'r') s.x1 = Math.max(s.x0, i);
    if (edge === 'l') s.x0 = Math.min(s.x1, i);
    if (edge === 'b') s.y1 = Math.max(s.y0, i);
    if (edge === 't') s.y0 = Math.min(s.y1, i);
    drag.next = s;
    const same = s.x0 === drag.span.x0 && s.x1 === drag.span.x1 && s.y0 === drag.span.y0 && s.y1 === drag.span.y1;
    const r = { ...drag.rect };
    // Preview: a stretched card reaches from the middle of its first box to the middle of its last.
    const mid = (list, i, a, b) => list[i][a] + list[i][b] / 2;
    if (!same && across) {
      const a = mid(layout.cols, s.x0, 'x', 'w'), b = mid(layout.cols, s.x1, 'x', 'w');
      Object.assign(r, s.x0 === s.x1 ? { x: a - layout.cardW / 2, w: layout.cardW } : { x: a, w: Math.max(layout.cardW, b - a) });
    } else if (!same) {
      const a = mid(layout.rows, s.y0, 'y', 'h'), b = mid(layout.rows, s.y1, 'y', 'h');
      Object.assign(r, s.y0 === s.y1 ? { y: a - layout.cardH / 2, h: layout.cardH } : { y: a, h: Math.max(layout.cardH, b - a) });
    }
    drag.el.classList.add('resizing');
    place(drag.el, r);
  }
  function finishResize(d) {
    const s = d.next;
    if (!s || (s.x0 === d.span.x0 && s.x1 === d.span.x1 && s.y0 === d.span.y0 && s.y1 === d.span.y1)) { renderBoard(); return; }
    const across = d.edge === 'l' || d.edge === 'r';
    const prop = across ? layout.xp : layout.yp, keys = across ? layout.xKeys : layout.yKeys;
    const [a, b] = across ? [s.x0, s.x1] : [s.y0, s.y1];
    const [a0, b0] = across ? [d.span.x0, d.span.x1] : [d.span.y0, d.span.y1];
    change(doc => {
      const cur = M.card(doc, d.id).values[prop.id];
      // Tags: stretching one run of tags adds (or drops) the neighbouring tags it now covers.
      M.setValue(doc, d.id, prop.id, prop.type === 'tags' ? Q.retag(prop, keys, cur, a0, b0, a, b) : Q.spanValue(prop, keys, cur, a, b));
    });
  }
  function startHeadDrag(e, head) {
    drag = { kind: 'head', axis: head.dataset.axis, key: head.dataset.key, el: head, start: toLayout(e), moved: false };
    capture(e);
  }
  function startMarquee(e) {
    const start = toLayout(e);
    const base = e.shiftKey || e.metaKey || e.ctrlKey ? new Set(selected) : new Set();
    if (!base.size && selected.size) { selected.clear(); renderSelection(); renderPane(); }
    drag = { kind: 'marquee', start, base, el: null, moved: false };
    capture(e);
  }

  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    const p = toLayout(e), dx = p.x - drag.start.x, dy = p.y - drag.start.y;
    if (!drag.moved && Math.hypot(dx, dy) * zoom < 4) return;
    drag.moved = true;
    if (drag.kind === 'hdr') { moveHeaderResize(p); return; }
    if (drag.kind === 'resize') { moveResize(p); autoScroll(e); return; }
    if (drag.kind === 'connect' || drag.kind === 'rewire') { moveConnect(p); autoScroll(e); return; }
    if (drag.kind === 'card') {
      for (const piece of drag.pieces.values()) {
        const el = canvas.querySelector(`.card[data-piece="${CSS.escape(piece)}"]`);
        if (el) { el.classList.add('dragging'); el.style.transform = `translate(${dx}px,${dy}px)`; }
      }
      liveArrows([...drag.pieces.values()], dx, dy);
      const box = L.boxAt(layout, p.x, p.y);
      if (box?.key !== drag.target?.key) {
        canvas.querySelector('.box.drop-target')?.classList.remove('drop-target');
        if (box) canvas.querySelector(`.box[data-box="${CSS.escape(box.key)}"]`)?.classList.add('drop-target');
        drag.target = box;
        showCells(box);
      }
      showLanding(box, dx, dy);
      autoScroll(e);
    } else if (drag.kind === 'marquee') {
      const r = { x: Math.min(p.x, drag.start.x), y: Math.min(p.y, drag.start.y), w: Math.abs(dx), h: Math.abs(dy) };
      if (!drag.el) canvas.append(drag.el = h('div', { class: 'marquee' }));
      place(drag.el, r);
      selected = new Set(drag.base);
      for (const [id, c] of layout.cards) if (L.overlaps(L.solid(c), r)) selected.add(c.card || id);
      renderSelection();
      autoScroll(e);
    } else if (drag.kind === 'head') {
      drag.el.style.opacity = .5;
      const list = drag.axis === 'x' ? layout.cols : layout.rows;
      const pos = drag.axis === 'x' ? p.x : p.y;
      let index = list.findIndex(it => pos < (drag.axis === 'x' ? it.x + it.w / 2 : it.y + it.h / 2));
      if (index < 0) index = list.length;
      drag.index = index;
      if (!drag.marker) canvas.append(drag.marker = h('div', { class: 'head-drop' }));
      const at = index < list.length ? (drag.axis === 'x' ? list[index].x : list[index].y) : (drag.axis === 'x' ? layout.width : layout.height);
      const hd = layout.hdr;
      place(drag.marker, drag.axis === 'x' ? { x: at - 2, y: hd.colAxisH, w: 4, h: hd.colHeadH } : { x: hd.rowAxisW, y: at - 2, w: hd.rowHeadW, h: 4 });
    }
  });
  canvas.addEventListener('pointerup', e => finishDrag(e, false));
  canvas.addEventListener('pointercancel', e => finishDrag(e, true));

  function finishDrag(e, cancelled) {
    if (!drag) return;
    const d = drag;
    drag = null;
    cancelAnimationFrame(liveFrame);
    if (d.kind === 'hdr') { finishHeaderResize(d); return; }
    if (d.kind === 'marquee') { d.el?.remove(); renderPane(); return; }
    if (d.kind === 'connect') { if (!d.moved || cancelled) { d.layer.remove(); return; } return finishConnect(d, toLayout(e)); }
    if (d.kind === 'rewire') { if (!d.moved || cancelled) { d.layer.remove(); renderBoard(); return; } return finishRewire(d, toLayout(e)); }
    if (d.kind === 'card' && d.thumb && !d.moved && !cancelled) { const c = M.card(doc, d.grab); if (c?.image) showImage(c.image, cardTitle(c.id)); return; }
    if (!d.moved || cancelled) { if (d.kind !== 'card' || d.moved) renderBoard(); return; }
    const p = toLayout(e);
    if (d.kind === 'head') return dropHeader(d);
    if (d.kind === 'resize') return finishResize(d);
    const box = L.boxAt(layout, p.x, p.y);
    if (!box) { renderBoard(); return; }
    dropCards(d.ids, box, p.x - d.start.x, p.y - d.start.y, d.grab, d.col, d.row, d.pieces);
  }

  // Moves an index span by d steps along an axis, keeping its length and staying inside the axis.
  function shiftSpan(prop, keys, current, a, b, d) {
    const last = a === b ? keys.length - 1 : lastRangeIndex(keys);
    d = Math.max(-a, Math.min(last - b, d));
    return d ? Q.shiftValue(prop, keys, current, a, b, d) : current;
  }

  // Dropping writes the box's column/row values to each card; in Manual mode it also stores where it landed.
  // Spanning cards move by the number of columns/rows the pointer moved and keep their length.
  function dropCards(ids, box, dx, dy, grab, startCol, startRow, pieces = new Map()) {
    const v = view();
    const manual = v.inBox === 'manual';
    const order = [grab, ...ids.filter(id => id !== grab)];
    const dCol = layout.xKeys.indexOf(box.xk) - startCol, dRow = layout.yKeys.indexOf(box.yk) - startRow;
    const moving = new Set(order.map(id => pieces.get(id) || id));
    const before = JSON.stringify(doc);
    change(doc => {
      const taken = new Set(); // slots given out in this drop
      for (const id of order) {
        const piece = pieces.get(id) || id, r = layout.cards.get(piece), card = M.card(doc, id);
        const s = r.span;
        // Spanning cards, and cards on a grouped date axis, move by steps so they keep their length and exact dates.
        // A tags axis moves just this piece's tags: a linked copy dragged from "a" to "c" swaps tag a for c.
        const spanning = s.x0 !== s.x1 || s.y0 !== s.y1;
        const target = (prop, keys, a, b, key, d) => {
          const cur = card.values[prop.id];
          if (prop.type === 'tags') {
            if (!spanning && key === Q.EMPTY) return Q.retag(prop, keys, cur, a, b, 1, 0); // into "(empty)": drop these tags
            const step = spanning ? d : keys.indexOf(key) - a, last = lastRangeIndex(keys);
            const n = Math.max(-a, Math.min(last - b, step));
            return keys[a] === Q.EMPTY ? Q.retag(prop, keys, cur, a, b, a + n, b + n) : n ? Q.retag(prop, keys, cur, a, b, a + n, b + n) : cur;
          }
          return spanning || Q.binOf(prop) ? shiftSpan(prop, keys, cur, a, b, spanning ? d : keys.indexOf(key) - a) : Q.keyToValue(prop, key);
        };
        if (layout.xp) M.setValue(doc, id, layout.xp.id, target(layout.xp, layout.xKeys, s.x0, s.x1, box.xk, dCol));
        if (layout.yp) M.setValue(doc, id, layout.yp.id, target(layout.yp, layout.yKeys, s.y0, s.y1, box.yk, dRow));
        if (spanning || !manual) continue;
        // #93: one card dropped onto another in its own box: they swap places.
        const swap = order.length === 1 ? L.swapTarget(layout, box, piece, r.x + dx, r.y + dy) : null;
        if (swap) {
          M.setPosition(view(), piece, swap.cell);
          M.setPosition(view(), swap.owner, swap.back);
          continue;
        }
        // Manual positions: the card's first piece is keyed by its id, a linked copy by "<id>@<box>".
        const pos = L.slotFor(layout, box, r.x + dx, r.y + dy, moving, taken);
        M.setPosition(view(), piece === id ? id : id + '@' + box.key, pos);
      }
    });
    if (JSON.stringify(doc) === before) renderBoard();
  }

  function dropHeader(d) {
    const v = view(), prop = M.prop(doc, d.axis === 'x' ? v.x : v.y);
    const keys = (d.axis === 'x' ? layout.xKeys : layout.yKeys).filter(k => k !== Q.EMPTY);
    const from = keys.indexOf(d.key);
    let to = d.index ?? from;
    if (to > from) to--;
    if (from < 0 || to === from) { renderBoard(); return; }
    keys.splice(from, 1);
    keys.splice(Math.min(to, keys.length), 0, d.key);
    change(doc => M.setValueOrder(doc, prop.id, keys));
  }

  function autoScroll(e) {
    const r = scroller.getBoundingClientRect(), edge = 40, step = 18;
    if (e.clientX > r.right - edge) scroller.scrollLeft += step; else if (e.clientX < r.left + edge) scroller.scrollLeft -= step;
    if (e.clientY > r.bottom - edge) scroller.scrollTop += step; else if (e.clientY < r.top + edge) scroller.scrollTop -= step;
  }

  // ---------- card operations ----------
  function addCardInBox(box, point) {
    const v = view();
    let created;
    change(doc => {
      const values = {};
      if (layout.xp && box) values[layout.xp.id] = Q.keyToValue(layout.xp, box.xk);
      if (layout.yp && box) values[layout.yp.id] = Q.keyToValue(layout.yp, box.yk);
      created = M.addCard(doc, values);
      if (v.inBox === 'manual' && box && point) {
        M.setPosition(view(), created.id, L.slotFor(layout, box, point.x - layout.cardW / 2, point.y - 20));
      }
    });
    selected = new Set([created.id]);
    renderSelection();
    renderPane();
    if (!layout.cards.has(created.id)) toast('The new card is hidden by the filter.');
    else editTitleInline(created.id, { isNew: true });
  }
  function addCard() {
    // New cards go into the box of the selected card, or get property defaults.
    const ref = M.card(doc, [...selected][0]);
    const box = ref ? layout.boxes.get(layout.cards.get(ref.id)?.box) : null;
    addCardInBox(box, null);
  }
  function deleteSelected() {
    if (!selected.size) return;
    const n = selected.size;
    change(doc => M.deleteCards(doc, [...selected]));
    toast(n === 1 ? 'Card deleted. Undo with ' + modKey('Z') + '.' : n + ' cards deleted. Undo with ' + modKey('Z') + '.');
  }
  function duplicateSelected() {
    if (!selected.size) return;
    let copies;
    change(doc => { copies = M.duplicateCards(doc, [...selected]); });
    selected = new Set(copies.map(c => c.id));
    renderSelection(); renderPane();
  }
  // Renames a card on the board. Enter (or clicking elsewhere) keeps the new title; Esc cancels (#99).
  // For a card that was just created, Esc removes it again (#98), unless its title was already confirmed.
  function editTitleInline(id, { isNew = false } = {}) {
    const el = canvas.querySelector(`.card[data-id="${CSS.escape(id)}"] .title`);
    if (!el) return;
    const card = M.card(doc, id), titleId = doc.properties[0].id;
    el.textContent = card.values[titleId];
    el.contentEditable = 'true';
    el.focus();
    getSelection().selectAllChildren(el);
    let done = false;
    const finish = commit => {
      if (done) return;
      done = true;
      el.contentEditable = 'false';
      if (!commit && isNew) { undo(); return; } // take the new card back out
      const text = el.textContent.replace(/\s+/g, ' ').trim();
      if (commit && text !== card.values[titleId]) change(doc => M.setValue(doc, id, titleId, text));
      else renderBoard();
    };
    el.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
    el.addEventListener('blur', () => finish(true), { once: true });
  }
  // ---------- keyboard: arrows move the selection; Alt+arrows move the selected cards to the next box ----------
  const ARROW_KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const pieceOf = id => [...layout.cards.entries()].find(([k, r]) => (r.card || k) === id)?.[1];
  function stepSelection(dx, dy) {
    const pieces = [...layout.cards.entries()].map(([k, r]) => ({ id: r.card || k, r, cx: r.x + r.w / 2, cy: r.y + r.h / 2 }));
    if (!pieces.length) return;
    const cur = selected.size ? pieceOf([...selected].pop()) : null;
    let next;
    if (!cur) next = pieces.sort((a, b) => a.r.y - b.r.y || a.r.x - b.r.x)[0];
    else {
      const cx = cur.x + cur.w / 2, cy = cur.y + cur.h / 2;
      // The nearest card in that direction, preferring ones straight ahead.
      const curId = [...selected].pop();
      next = pieces.filter(p => p.id !== curId && (dx ? (p.cx - cx) * dx > 4 : (p.cy - cy) * dy > 4))
        .map(p => ({ p, d: dx ? Math.abs(p.cx - cx) + 3 * Math.abs(p.cy - cy) : Math.abs(p.cy - cy) + 3 * Math.abs(p.cx - cx) }))
        .sort((a, b) => a.d - b.d)[0]?.p;
    }
    if (!next) return;
    selected = new Set([next.id]); selectedArrow = null;
    renderSelection(); renderPane(); revealCard(next.id);
  }
  function moveSelected(dx, dy) {
    const axis = dx ? 'x' : 'y', n = dx || dy;
    const prop = axis === 'x' ? layout.xp : layout.yp, keys = axis === 'x' ? layout.xKeys : layout.yKeys;
    if (!prop || prop.type === 'level' || !selected.size) return;
    let moved = 0;
    change(doc => {
      for (const id of selected) {
        const r = pieceOf(id), c = M.card(doc, id);
        if (!r || !c) continue;
        const a = axis === 'x' ? r.span.x0 : r.span.y0, b = axis === 'x' ? r.span.x1 : r.span.y1;
        if (a + n < 0 || b + n >= keys.length) continue;
        const cur = c.values[prop.id];
        M.setValue(doc, id, prop.id, prop.type === 'tags' ? Q.retag(prop, keys, cur, a, b, a + n, b + n) : Q.shiftValue(prop, keys, cur, a, b, n));
        M.setPosition(view(), id, null);
        moved++;
      }
    });
    if (moved) revealCard([...selected][0]);
  }

  // ---------- keyboard shortcuts ----------
  function shortcutsDialog() {
    const m = k => modKey(k);
    const groups = [
      ['Cards', [[m('I'), 'New card'], ['Double-click a box', 'New card there'], ['Enter or F2', 'Rename the selected card'], [m('D'), 'Duplicate'], ['Delete', 'Delete the selection'], [m('A'), 'Select all cards'], ['Esc', 'Clear the selection']]],
      ['Moving', [['← → ↑ ↓', 'Select the next card'], ['Alt + ← → ↑ ↓', 'Move the selected cards to the next box'], ['Paste a list', 'One new card per line']]],
      ['Board', [[m('F'), 'Search'], ['Enter / Shift+Enter', 'Next / previous match'], [m('\\'), 'Swap columns and rows'], [m('+') + ' / ' + m('−'), 'Zoom in / out'], [m('0'), 'Fit to the window'], [m('.'), 'Show or hide the side panel']]],
      ['History and files', [[m('Z'), 'Undo'], [(isMac ? '⇧⌘' : 'Ctrl+Shift+') + 'Z', 'Redo'], [m('S'), 'Save to a file'], [m('O'), 'Open a file']]],
      ['Dates', [['Alt + ↓', 'Open the calendar'], ['← → ↑ ↓', 'Day / week'], ['Page Up / Down', 'Month'], ['Enter', 'Pick the day']]]
    ];
    openDialog([h('h2', {}, 'Keyboard shortcuts'),
      h('div', { class: 'shortcuts' }, groups.map(([name, rows]) => h('section', {}, h('h3', {}, name),
        h('table', {}, rows.map(([key, what]) => h('tr', {}, h('td', {}, h('kbd', {}, key)), h('td', {}, what))))))),
      h('div', { class: 'buttons' }, h('div', { class: 'right' }, h('button', { class: 'primary', onclick: () => dialog.close('') }, 'Done')))]);
  }

  function selectAll() { selected = new Set(layout.visible.map(c => c.id)); renderSelection(); renderPane(); }

  function swapAxes() { change(doc => { const v = view(); [v.x, v.y] = [v.y, v.x]; }); }

  // ---------- menus ----------
  const menu = $('menu');
  function showMenu(x, y, items) {
    menu.replaceChildren(...items.map(it => it === '-' ? h('hr') : it.status !== undefined ? h('span', { class: 'menu-status' }, it.status) : h('button', {
      disabled: it.disabled, onclick: () => { closeMenu(); it.action(); }
    }, it.label, it.sc ? h('span', { class: 'sc' }, it.sc) : null)));
    menu.hidden = false;
    const r = menu.getBoundingClientRect();
    menu.style.left = px(Math.min(x, innerWidth - r.width - 8));
    menu.style.top = px(Math.min(y, innerHeight - r.height - 8));
  }
  function closeMenu() { menu.hidden = true; }
  document.addEventListener('pointerdown', e => { if (!menu.hidden && !menu.contains(e.target)) closeMenu(); }, true);

  // ---------- header sizes (#83) and text directions (#84) ----------
  // Directions: property names (xName, yName) and values (xValues, yValues): 'h' horizontal, 'v' vertical.
  const textDirections = v => ({ xName: 'h', xValues: 'h', yName: 'v', yValues: 'h', ...(v.headers?.rot || {}) });
  // Header size that suits a direction, used when the current size would cut vertical text off.
  const FIT = { xName: ['colAxisH', 28, 96], xValues: ['colHeadH', 38, 110], yName: ['rowAxisW', 120, 28], yValues: ['rowHeadW', 132, 44] };
  function directionItems(which) {
    const cur = textDirections(view())[which];
    const set = dir => setView(x => {
      x.headers = { ...(x.headers || {}), rot: { ...(x.headers?.rot || {}), [which]: dir } };
      const [size, horizontal, vertical] = FIT[which], hd = L.headerSizes(x);
      // Make room: vertical text in a short bar, or horizontal text in a narrow one, would be cut off.
      if (dir === 'v' && size.endsWith('H') && hd[size] < vertical) x.headers[size] = vertical;
      if (dir === 'h' && size.endsWith('W') && hd[size] < horizontal) x.headers[size] = horizontal;
      if (dir === 'v' && size.endsWith('W') && hd[size] > 200) x.headers[size] = vertical;
      if (dir === 'h' && size.endsWith('H') && hd[size] > 60) x.headers[size] = horizontal;
    });
    const what = which.endsWith('Name') ? 'property name' : 'values';
    return [
      { label: (cur === 'h' ? '✓ ' : '') + 'Text horizontal (' + what + ')', action: () => set('h') },
      { label: (cur === 'v' ? '✓ ' : '') + 'Text vertical (' + what + ')', action: () => set('v') },
      { label: 'Hide the ' + (which.endsWith('Name') ? 'property name' : 'value headers') + ' (show again in the pane, Layout)', action: () => setHeaderHidden(which, true) }
    ];
  }
  // #105: hide or show one of the four header parts of the view.
  const setHeaderHidden = (which, hidden) => setView(x => {
    const hd = x.headers = { ...(x.headers || {}) }, map = { ...(hd.hidden || {}) };
    if (hidden) map[which] = true; else delete map[which];
    hd.hidden = map;
  });
  function startHeaderResize(e, key) {
    drag = { kind: 'hdr', key, start: toLayout(e), from: L.headerSizes(view())[key], before: JSON.stringify(doc), moved: false };
    capture(e);
  }
  function moveHeaderResize(p) {
    const vertical = drag.key.endsWith('H'), d = vertical ? p.y - drag.start.y : p.x - drag.start.x;
    const min = { colAxisH: 18, colHeadH: 22, rowAxisW: 18, rowHeadW: 40 }[drag.key];
    const v = view();
    v.headers = { ...(v.headers || {}), [drag.key]: Math.round(Math.min(480, Math.max(min, drag.from + d))) };
    renderBoard(); // live preview; recorded as one undo step on release
  }
  function finishHeaderResize(d) {
    if (JSON.stringify(doc) === d.before) return;
    history.record(JSON.parse(d.before));
    afterChange();
  }

  function headerMenu(e, axis, key) {
    const v = view(), prop = M.prop(doc, axis === 'x' ? v.x : v.y);
    if (!prop) { showMenu(e.clientX, e.clientY, directionItems(axis + 'Values')); return; }
    const isText = prop.type === 'text' || prop.type === 'tags', isEmptyKey = key === Q.EMPTY;
    const keys = (axis === 'x' ? layout.xKeys : layout.yKeys).filter(k => k !== Q.EMPTY);
    const word = axis === 'x' ? 'column' : 'row';
    const insert = offset => async () => {
      const name = await ask('New ' + prop.name + ' value', '');
      if (!name) return;
      if (keys.includes(name)) return toast('“' + name + '” already exists.');
      const at = isEmptyKey ? keys.length : keys.indexOf(key) + offset;
      const next = keys.slice();
      next.splice(at, 0, name);
      change(doc => M.setValueOrder(doc, prop.id, next));
    };
    showMenu(e.clientX, e.clientY, [
      ...(axis === 'x' ? [{ label: v.limits?.[limitKey(prop, key)] ? 'Change the card limit…' : 'Set a card limit…', action: () => setLimit(prop, key) }, '-'] : []),
      { label: 'Rename value…', disabled: !isText || isEmptyKey, action: async () => {
        const name = await ask('Rename “' + key + '”', key);
        if (name && name !== key) change(doc => M.renameValue(doc, prop.id, key, name));
      } },
      { label: 'Add ' + word + ' before…', disabled: !isText || isEmptyKey, action: insert(0) },
      { label: 'Add ' + word + ' after…', disabled: !isText, action: insert(1) },
      { label: 'Remove from value list', disabled: !isText || !prop.values.includes(key), action: () => {
        change(doc => M.setValueOrder(doc, prop.id, prop.values.filter(x => x !== key)));
        if (doc.cards.some(c => c.values[prop.id] === key)) toast('Cards still use “' + key + '”, so the ' + word + ' stays until they change.');
      } },
      '-',
      { label: 'Select cards in this ' + word, action: () => {
        const i = (axis === 'x' ? layout.xKeys : layout.yKeys).indexOf(key);
        selected = new Set([...layout.cards].filter(([, r]) => axis === 'x' ? i >= r.span.x0 && i <= r.span.x1 : i >= r.span.y0 && i <= r.span.y1).map(([id, r]) => r.card || id));
        renderSelection(); renderPane();
      } },
      { label: 'Edit property “' + prop.name + '”…', action: () => propertyDialog(prop.id) },
      '-',
      ...directionItems(axis + 'Values')
    ]);
  }
  function cardMenu(e) {
    const one = selected.size === 1;
    const point = toLayout(e), box = L.boxAt(layout, point.x, point.y);
    showMenu(e.clientX, e.clientY, [
      { label: 'Add card here', disabled: !box, action: () => addCardInBox(box, point) }, // #85
      '-',
      { label: 'Rename', disabled: !one, action: () => editTitleInline([...selected][0]) },
      { label: 'Duplicate (' + modKey('D') + ')', action: duplicateSelected },
      { label: 'Reset position', disabled: view().inBox !== 'manual', action: () => change(doc => { for (const id of selected) M.setPosition(view(), id, null); }) },
      '-',
      { label: 'Delete', action: deleteSelected }
    ]);
  }
  function appMenu() {
    const r = $('menuBtn').getBoundingClientRect();
    const dark = document.documentElement.dataset.theme === 'dark';
    showMenu(r.left, r.bottom + 4, [
      { label: 'Boards', sc: '›', action: () => boardsMenu(r) },
      { label: 'New empty board', action: () => newBoard(M.blank(), 'New board') },
      { label: 'New sample board', action: () => newBoard(M.sample(), 'Sample board') },
      '-',
      { label: 'Open…', sc: modKey('O'), action: openFile },
      { label: 'Save', sc: modKey('S'), action: () => saveFile(false) },
      { label: 'Save as…', sc: (isMac ? '⇧⌘' : 'Ctrl+Shift+') + 'S', action: () => saveFile(true) },
      '-',
      { label: 'Import CSV…', action: importCSV },
      { label: 'Import Hyper Plan file (.hp)…', action: importHP },
      { label: 'Export CSV', action: () => S.download(docTitle() + '.csv', IO.exportCSV(doc), 'text/csv') },
      '-',
      { label: 'Export picture (SVG)', action: () => S.download(baseName() + '.svg', boardSVG(), 'image/svg+xml') },
      { label: 'Export picture (PNG)', action: exportPNG },
      { label: 'Print or save as PDF…', action: printBoard },
      '-',
      boardMeta.tutorial ? { label: 'Start the tutorial over', action: restartTutorial } : { label: 'Open the tutorial', action: openTutorial },
      { label: 'Keyboard shortcuts', sc: '?', action: shortcutsDialog },
      { label: 'Dark theme', sc: dark ? '✓' : '', action: () => setTheme(dark ? 'light' : 'dark') },
      { status: docTitle() + (saveText ? ' · ' + saveText : '') }
    ]);
  }
  // ---------- boards in the browser ----------
  const when = t => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  async function boardsMenu(r) {
    const list = await S.listBoards();
    showMenu(r.left, r.bottom + 4, [
      ...list.map(b => ({ label: (b.id === S.current ? '✓ ' : '\u2003') + b.name, sc: b.cards + ' cards', action: () => b.id !== S.current && switchBoard(b.id) })),
      '-',
      { label: 'Rename this board…', action: renameBoard },
      { label: 'Restore an earlier version…', action: restoreDialog },
      { label: 'Remove this board from the browser…', action: removeBoard }
    ]);
  }
  // Shows another board: the current one is saved first; undo history starts afresh.
  function showBoard(rec) {
    doc = M.validate(rec.doc);
    boardMeta = { name: rec.name, tutorial: !!rec.tutorial };
    history.clear();
    selected.clear(); selectedArrow = null; trace = null;
    search = { text: '', index: 0 }; $('searchInput').value = '';
    renderBoard(); renderPane(); renderToolbar();
    setSaveState('Saved in this browser');
    requestAnimationFrame(rec.tutorial ? startTutorialView : zoomFit);
  }
  async function switchBoard(id) {
    await flushSave();
    const rec = await S.loadBoard(id);
    if (!rec) return toast('That board could not be opened.');
    showBoard(rec);
  }
  async function newBoard(next, name, opts = {}) {
    await flushSave();
    const valid = M.validate(next);
    await S.createBoard(valid, name, opts);
    showBoard({ doc: valid, name, tutorial: !!opts.tutorial });
  }
  async function renameBoard() {
    const name = await ask('Rename this board', docTitle());
    if (!name) return;
    boardMeta.name = name;
    await S.renameBoard(S.current, name);
    renderToolbar();
  }
  async function removeBoard() {
    const ok = await choose('Remove “' + docTitle() + '” from this browser?', 'Its cards and earlier versions are deleted from the browser. Files you saved are not touched. This cannot be undone.', ['Remove']);
    if (!ok) return;
    saveTimer && clearTimeout(saveTimer); saveTimer = null;
    await S.deleteBoard(S.current);
    const rest = await S.listBoards();
    if (rest.length) await switchBoard(rest[0].id); else await newBoard(M.blank(), 'New board');
  }
  async function restoreDialog() {
    await flushSave();
    const list = await S.backups();
    if (!list.length) return alertBox('No earlier versions yet', 'The browser keeps up to 10 earlier versions of each board, one every 10 minutes while you work and one each time it is opened.');
    const pickEl = h('select', { size: Math.min(10, list.length), style: { width: '100%' } },
      list.map((b, i) => h('option', { value: i, selected: i === 0 }, when(b.savedAt) + ' · ' + b.doc.cards.length + ' cards')));
    const form = h('form', { method: 'dialog', class: 'form', onsubmit: () => { dialog.returnValue = 'ok'; } },
      h('h2', {}, 'Restore an earlier version'),
      h('p', { class: 'muted', style: { margin: 0 } }, 'The board goes back to the version you pick. Undo brings the current one back.'),
      pickEl,
      h('div', { class: 'buttons' }, h('div', { class: 'right' }, h('button', { type: 'button', onclick: () => dialog.close('') }, 'Cancel'), h('button', { class: 'primary', value: 'ok' }, 'Restore'))));
    openDialog([form], rv => {
      if (rv !== 'ok') return;
      const b = list[Number(pickEl.value)];
      if (b) { replaceDoc(b.doc); toast('Restored the version of ' + when(b.savedAt) + '. Undo brings the current one back.'); }
    });
  }

  // ---------- the tutorial: a board of lessons in the browser's board list ----------
  async function openTutorial() {
    const t = (await S.listBoards()).find(b => b.tutorial);
    if (t) return switchBoard(t.id);
    await newBoard(BoardTutorial.create(), 'Tutorial', { tutorial: true });
  }
  async function restartTutorial() {
    const ok = await choose('Start the tutorial over?', 'The tutorial board goes back to its first state. Undo brings your progress back.', ['Start over']);
    if (ok) { replaceDoc(BoardTutorial.create()); requestAnimationFrame(startTutorialView); }
  }
  // The tutorial opens at full size at its top-left, with its first lesson selected.
  function startTutorialView() {
    setZoom(1);
    scroller.scrollLeft = 0; scroller.scrollTop = 0;
    const first = doc.cards.find(c => /^Start here/.test(c.values[doc.properties[0].id] || ''));
    if (first) { selected = new Set([first.id]); renderSelection(); renderPane(); }
  }

  const baseName = () => docTitle() + ' - ' + view().name;
  let measureCtx;
  const measure = (s, font) => { measureCtx ||= document.createElement('canvas').getContext('2d'); measureCtx.font = font; return measureCtx.measureText(s).width; };
  const boardSVG = () => BoardExport.toSVG(doc, view(), { measure });
  // PNG: the SVG drawn onto a canvas at twice its size (capped so very large boards still fit).
  function exportPNG() {
    const text = boardSVG();
    const [, w, hgt] = text.match(/width="([\d.]+)" height="([\d.]+)"/).map(Number);
    const scale = Math.min(2, 16000 / Math.max(w, hgt));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = Math.round(w * scale); c.height = Math.round(hgt * scale);
      const g = c.getContext('2d');
      g.scale(scale, scale);
      g.drawImage(img, 0, 0, w, hgt);
      c.toBlob(blob => {
        if (!blob) return alertBox('Could not export the picture', 'The board is too large for a PNG. Use SVG or PDF instead.');
        const url = URL.createObjectURL(blob);
        const a = Object.assign(document.createElement('a'), { href: url, download: baseName() + '.png' });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, 'image/png');
    };
    img.onerror = () => alertBox('Could not export the picture', 'The browser could not draw the board as an image.');
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
  }
  // PDF: prints the SVG from a hidden frame, so the browser's print dialog can save it as a PDF.
  function printBoard() {
    const frame = Object.assign(document.createElement('iframe'), { title: 'Print' });
    Object.assign(frame.style, { position: 'fixed', right: 0, bottom: 0, width: 0, height: 0, border: 0 });
    document.body.append(frame);
    const d = frame.contentDocument;
    d.open();
    d.write('<!doctype html><title>' + baseName().replace(/</g, '&lt;') + '</title><style>@page{size:landscape;margin:10mm}html,body{margin:0}svg{width:100%;height:auto;max-height:100vh}</style>' + boardSVG());
    d.close();
    setTimeout(() => { frame.contentWindow.focus(); frame.contentWindow.print(); setTimeout(() => frame.remove(), 1000); }, 100);
  }
  async function openFile() {
    try {
      const file = await S.openBoard();
      if (!file) return;
      await newBoard(IO.fromJSON(file.text), file.name.replace(/\.board\.json$|\.json$/, ''), { keepFile: true });
      setSaveState('Opened ' + file.name);
    } catch (e) { alertBox('Could not open the file', e.message); }
  }
  async function saveFile(as) {
    try {
      const how = await S.saveBoard(IO.toJSON(doc), 'board.board.json', as);
      if (!how) return;
      await S.saveLocal(doc);
      renderToolbar();
      setSaveState(how === 'file' ? 'Saved to ' + S.fileName : 'Downloaded ' + (S.fileName || 'board.board.json'));
    } catch (e) { alertBox('Could not save the file', e.message); }
  }
  async function importHP() {
    const file = await S.readText('.hp');
    if (!file) return;
    try {
      const { doc: next, skipped } = IO.importHP(file.text);
      await newBoard(next, file.name.replace(/\.hp$/i, ''));
      toast('Imported “' + file.name + '”: ' + next.cards.length + ' cards, ' + next.connections.length + ' arrows, ' + next.views.length + ' views'
        + (skipped.length ? '. Not imported: ' + skipped.join(', ') + '.' : '.') + ' Your other boards are under ≡ → Boards.');
    } catch (e) { alertBox('Could not import the Hyper Plan file', e.message); }
  }
  async function importCSV() {
    const file = await S.readText('.csv,text/csv');
    if (!file) return;
    const choice = await choose('Import “' + file.name + '”', 'Add its rows to this board as cards (columns are matched to properties by name), or start a new board from it?', ['Add to this board', 'New board']);
    if (!choice) return;
    try {
      if (choice === 'New board') await newBoard(IO.importCSV(file.text), file.name.replace(/\.csv$/i, ''));
      else {
        const n = doc.cards.length;
        change(doc => IO.importCSV(file.text, doc));
        toast((doc.cards.length - n) + ' cards imported.');
      }
    } catch (e) { alertBox('Could not import the CSV file', e.message); }
  }

  // ---------- dialogs ----------
  const dialog = $('dialog');
  function openDialog(content, onClose) {
    if (dialog.open) { dialog.onclose = null; dialog.close(); }
    dialog.replaceChildren(...content);
    // #107: closing one dialog to open another fires its 'close' event later, while the new one is open;
    // that event must not count as the new dialog being cancelled.
    dialog.onclose = () => { if (!dialog.open) onClose?.(dialog.returnValue); };
    dialog.returnValue = '';
    dialog.showModal();
  }
  function ask(titleText, value = '') {
    return new Promise(resolve => {
      const input = h('input', { value, style: { width: '100%' } });
      const form = h('form', { method: 'dialog', onsubmit: () => { dialog.returnValue = 'ok'; } },
        h('h2', {}, titleText), input,
        h('div', { class: 'buttons' }, h('div', { class: 'right' }, h('button', { value: 'cancel', type: 'button', onclick: () => dialog.close('cancel') }, 'Cancel'), h('button', { class: 'primary', value: 'ok' }, 'OK'))));
      openDialog([form], rv => resolve(rv === 'ok' ? input.value.trim() : null));
      input.select();
    });
  }
  function choose(titleText, message, options) {
    return new Promise(resolve => {
      openDialog([h('h2', {}, titleText), h('p', { class: 'muted' }, message),
        h('div', { class: 'buttons' }, h('div', { class: 'right' },
          h('button', { onclick: () => dialog.close('') }, 'Cancel'),
          options.map((o, i) => h('button', { class: i === options.length - 1 ? 'primary' : '', onclick: () => dialog.close(o) }, o))))],
      rv => resolve(rv || null));
    });
  }
  function alertBox(titleText, message) {
    openDialog([h('h2', {}, titleText), h('p', {}, message), h('div', { class: 'buttons' }, h('div', { class: 'right' }, h('button', { class: 'primary', onclick: () => dialog.close() }, 'OK')))]);
  }

const PERIOD_NAMES = { day: 'day', week: 'week', month: 'month', quarter: 'quarter', year: 'year' };
  const svgIcon = d => { const t = document.createElement('template'); t.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; return t.content.firstChild; };
  const ICON = {
    get plus() { return svgIcon('<path d="M12 5v14M5 12h14"/>'); },
    get more() { return svgIcon('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'); },
    get swap() { return svgIcon('<path d="M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3"/>'); }
  };
  const TYPE_NAMES = { text: 'Text', number: 'Number', date: 'Date', checkbox: 'Checkbox', tags: 'Tags' };
  // Property editor: name, type, default and (text) the ordered value list with colours.
  function propertyDialog(propId) {
    const isNew = !propId;
    const p = isNew ? M.createProperty('', 'text') : M.clone(M.prop(doc, propId));
    if (!p) return;
    const isTitle = !isNew && doc.properties[0].id === p.id;
    let values = p.values.slice();
    const colors = { ...p.colors };
    const name = h('input', { value: p.name, placeholder: 'e.g. Priority', required: true });
    const type = h('select', { disabled: isTitle }, Object.entries(TYPE_NAMES).map(([k, n]) => h('option', { value: k, selected: k === p.type }, n)));
    const def = h('input', { value: p.type === 'tags' ? p.default.join(', ') : p.type === 'checkbox' ? (p.default ? 'yes' : '') : (p.default ?? ''), placeholder: 'Value for new cards' });
    const defDate = dateField(p.type === 'date' ? p.default : '', { label: 'Default for new cards', placeholder: 'None' });
    const list = h('div', { class: 'vlist' });
    const newValue = h('input', { placeholder: 'Add a value and press Enter' });
    const valuesBox = h('div', { class: 'form' }, h('label', {}, 'Values, in column/row order'), list, newValue);
    const drawValues = () => {
      list.replaceChildren(...values.map((val, i) => h('div', { class: 'vrow' },
        h('input', { type: 'color', value: toHex(colors[val] || Q.colorOf({ ...p, values, colors: {} }, val) || '#ffffff'), title: 'Colour', oninput: e => { colors[val] = e.target.value; } }),
        h('input', { value: val, onchange: e => { const nv = e.target.value.trim(); if (!nv || values.includes(nv)) { e.target.value = val; return; } renames.push([val, nv]); if (colors[val]) { colors[nv] = colors[val]; delete colors[val]; } values[i] = nv; drawValues(); } }),
        h('button', { type: 'button', title: 'Move up', disabled: i === 0, onclick: () => { [values[i - 1], values[i]] = [values[i], values[i - 1]]; drawValues(); } }, '↑'),
        h('button', { type: 'button', title: 'Move down', disabled: i === values.length - 1, onclick: () => { [values[i + 1], values[i]] = [values[i], values[i + 1]]; drawValues(); } }, '↓'),
        h('button', { type: 'button', title: 'Remove from list (cards keep their value)', onclick: () => { values.splice(i, 1); drawValues(); } }, '×'))));
      if (!values.length) list.append(h('div', { class: 'muted small' }, 'No fixed values. Columns/rows come from the values cards have.'));
    };
    const renames = [];
    newValue.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const nv = newValue.value.trim();
      if (nv && !values.includes(nv)) values.push(nv);
      newValue.value = '';
      drawValues();
    });
    const split = h('input', { type: 'checkbox', checked: p.totalSplit });
    const splitBox = h('label', { class: 'checkline' }, split, 'Split the value of a card that spans several boxes evenly across them (otherwise each box counts it in full)');
    // #108: a number can hold one amount per period (year, week…) of a date property.
    const dates = doc.properties.filter(d => d.type === 'date');
    const per = h('select', {}, h('option', { value: '' }, 'One amount for the whole card'),
      dates.map(d => h('option', { value: d.id, selected: p.per === d.id }, 'One amount per ' + PERIOD_NAMES[d.bin || 'day'] + ' of “' + d.name + '”')));
    // A date can be a deadline: cards are late once it has passed, unless they are done.
    const doneProps = doc.properties.filter(q => q.id !== p.id && (q.type === 'text' || q.type === 'checkbox' || q.type === 'tags'));
    const isDeadline = h('input', { type: 'checkbox', checked: !!p.deadline });
    const doneProp = h('select', {}, h('option', { value: '' }, 'Nothing: late whenever it has passed'),
      doneProps.map(q => h('option', { value: q.id, selected: p.deadline?.done === q.id }, q.type === 'checkbox' ? '“' + q.name + '” is ticked' : '“' + q.name + '” is…')));
    const doneValue = h('input', { value: p.deadline?.value && p.deadline.value !== true ? p.deadline.value : '', placeholder: 'e.g. done', list: 'done-values' });
    const doneList = h('datalist', { id: 'done-values' });
    const syncDone = () => {
      const q = M.prop(doc, doneProp.value);
      doneValue.hidden = !q || q.type === 'checkbox';
      doneList.replaceChildren(...(q ? Q.axisKeys(q, doc.cards).filter(k => k && k !== Q.EMPTY) : []).map(k => h('option', { value: k })));
      doneBox.hidden = !isDeadline.checked;
    };
    const doneBox = h('label', {}, 'Not late when', h('div', { class: 'inline' }, doneProp, doneValue), doneList);
    const deadlineBox = h('div', { class: 'form' }, h('label', { class: 'checkline' }, isDeadline, 'This is a deadline: show cards as late once it has passed, and check arrows that mean “before”'), doneBox);
    isDeadline.addEventListener('change', syncDone); doneProp.addEventListener('change', syncDone);
    const perBox = h('label', {}, 'Amounts', per, h('span', { class: 'muted small' }, 'Per period: a card whose dates cover several periods gets an amount for each, and the boxes of that date’s columns or rows count the amount of their period. Change the period length in the date property’s grouping.'));
    const syncType = () => { valuesBox.hidden = type.value !== 'text' && type.value !== 'tags'; splitBox.hidden = type.value !== 'number'; def.hidden = type.value === 'date'; defDate.hidden = type.value !== 'date'; perBox.hidden = type.value !== 'number' || !dates.length; deadlineBox.hidden = type.value !== 'date'; syncDone(); };
    type.addEventListener('change', syncType);
    if (!isNew && (p.type === 'text' || p.type === 'tags')) {
      const used = [...new Set(doc.cards.flatMap(c => Q.endKeys(p, c.values[p.id])).filter(k => k && k !== Q.EMPTY))].filter(x => !values.includes(x));
      if (used.length) valuesBox.append(h('button', { type: 'button', class: 'link', onclick: e => { values.push(...used.filter(x => !values.includes(x))); e.target.remove(); drawValues(); } }, '+ Add the ' + used.length + ' value' + (used.length > 1 ? 's' : '') + ' cards use'));
    }
    drawValues(); syncType();
    const form = h('form', { method: 'dialog', class: 'form', onsubmit: e => { if (!name.value.trim()) { e.preventDefault(); name.focus(); } else dialog.returnValue = 'save'; } },
      h('h2', {}, isNew ? 'New property' : 'Property'),
      h('label', {}, 'Name', name),
      h('label', {}, 'Type', type),
      h('label', {}, 'Default for new cards', def, defDate),
      valuesBox, perBox, splitBox, deadlineBox,
      h('div', { class: 'buttons' },
        !isNew && !isTitle ? h('button', { type: 'button', class: 'danger', onclick: async () => {
          const ok = await choose('Delete “' + p.name + '”?', 'Its values are removed from every card. You can undo this.', ['Delete']);
          if (ok) change(doc => M.deleteProperty(doc, p.id));
        } }, 'Delete') : null,
        h('div', { class: 'right' }, h('button', { type: 'button', onclick: () => dialog.close('') }, 'Cancel'), h('button', { class: 'primary', value: 'save' }, isNew ? 'Add' : 'Save'))));
    openDialog([form], rv => {
      if (rv !== 'save') return;
      change(doc => {
        let id = p.id;
        if (isNew) id = M.addProperty(doc, name.value.trim(), type.value).id;
        for (const [from, to] of renames) M.renameValue(doc, id, from, to);
        M.updateProperty(doc, id, { name: name.value.trim(), type: type.value });
        const cur = M.prop(doc, id);
        M.updateProperty(doc, id, { default: cur.type === 'date' ? defDate.value : def.value, values: cur.type === 'text' || cur.type === 'tags' ? values : [], colors: cur.type === p.type ? colors : {}, totalSplit: cur.type === 'number' && split.checked, per: cur.type === 'number' ? per.value || null : null,
          deadline: cur.type === 'date' && isDeadline.checked ? { done: doneProp.value || null, value: doneValue.value.trim() } : null });
        if (isNew) for (const c of doc.cards) c.values[id] = M.clone(cur.default);
      });
    });
    name.focus();
  }
  function toHex(color) {
    if (/^#[0-9a-f]{6}$/i.test(color)) return color;
    const c = document.createElement('canvas').getContext('2d');
    c.fillStyle = color;
    return c.fillStyle;
  }

  let toastTimer;
  function toast(text) {
    setSaveState(text);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => setSaveState(S.hasFile ? 'Saved to ' + S.fileName : 'Saved in this browser'), 5000);
  }

  // ---------- right-hand pane ----------
  function renderPane() {
    const sel = [...selected].map(id => M.card(doc, id)).filter(Boolean);
    const arrow = selectedArrow && doc.connections.find(k => k.id === selectedArrow);
    if (selectedArrow && !arrow) selectedArrow = null;
    $('paneBody').replaceChildren(...(arrow ? arrowEditor(arrow) : sel.length ? cardEditor(sel) : []), ...settings());
    updateSearchCount();
  }

  function arrowEditor(k) {
    const goTo = id => () => { selectedArrow = null; selected = new Set([id]); renderBoard(); renderPane(); };
    return [h('section', { class: 'editor' },
      h('h3', {}, 'Arrow', h('button', { class: 'link', title: 'Close (Esc)', onclick: () => { selectedArrow = null; renderBoard(); renderPane(); } }, 'Done')),
      h('div', { class: 'field' }, h('span', { class: 'name' }, 'From'), h('button', { class: 'link', style: { textAlign: 'left' }, onclick: goTo(k.from) }, cardTitle(k.from))),
      h('div', { class: 'field' }, h('span', { class: 'name' }, 'To'), h('button', { class: 'link', style: { textAlign: 'left' }, onclick: goTo(k.to) }, cardTitle(k.to))),
      h('div', { class: 'field' }, h('span', { class: 'name' }, 'Type'),
        h('select', { onchange: e => change(doc => M.setConnectionType(doc, k.id, e.target.value)) },
          doc.connectionTypes.map(t => h('option', { value: t.id, selected: t.id === k.type }, t.name)))),
      // #76: which side of each card the arrow leaves from / enters at.
      ...[['fromSide', 'Leaves from'], ['toSide', 'Enters at']].map(([key, name]) => h('div', { class: 'field' }, h('span', { class: 'name' }, name),
        h('select', { onchange: e => change(doc => { const x = doc.connections.find(c => c.id === k.id); M.setConnectionSides(x, { [key]: e.target.value || null }); }) },
          [['', 'Automatic'], ['r', 'Right side'], ['l', 'Left side'], ['t', 'Top'], ['b', 'Bottom']].map(([v, n]) => h('option', { value: v, selected: (k[key] || '') === v }, n))))),
      h('div', { class: 'actions' },
        h('button', { onclick: () => change(doc => M.reverseConnection(doc, k.id)) }, 'Reverse'),
        h('button', { class: 'danger', onclick: () => deleteArrow(k.id) }, 'Delete')))];
  }

  // ---------- search (#81) ----------
  // Cards whose text matches, in board order (top to bottom, left to right); `current` is the one shown.
  function searchHits() {
    const text = search.text.trim();
    if (!text || !layout) return null;
    const ids = [...layout.cards.values()].filter(r => r.copy === 0).sort((a, b) => a.y - b.y || a.x - b.x).map(r => r.card)
      .filter(id => Q.matches(doc, M.card(doc, id), { text, terms: [] }));
    const hits = new Set(ids);
    hits.order = ids;
    hits.current = ids.length ? ids[((search.index % ids.length) + ids.length) % ids.length] : null;
    return hits;
  }
  function revealCard(id) {
    const r = layout.cards.get(id);
    if (!r) return;
    scroller.scrollLeft = (r.x + r.w / 2) * zoom + 24 - scroller.clientWidth / 2;
    scroller.scrollTop = (r.y + r.h / 2) * zoom + 24 - scroller.clientHeight / 2;
    if (culling()) paint();
  }
  const searchLabel = now => now ? (now.order.length ? (now.order.indexOf(now.current) + 1) + ' of ' + now.order.length : 'No matches') : '';
  function updateSearchCount() {
    $('searchCount').textContent = searchLabel(searchHits());
    $('searchRow').classList.toggle('has-query', !!search.text.trim());
  }
  function searchStep(d) { search.index += d; paint(); const now = searchHits(); if (now?.current) revealCard(now.current); updateSearchCount(); }
  function setSearch(text) {
    search = { text, index: 0 };
    paint();
    const now = searchHits();
    if (now?.current) revealCard(now.current);
    updateSearchCount();
  }
  $('searchInput').addEventListener('input', e => setSearch(e.target.value));
  $('searchInput').addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); searchStep(e.shiftKey ? -1 : 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); searchStep(-1); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.target.value = ''; setSearch(''); e.target.blur(); }
  });
  $('searchPrev').onclick = () => searchStep(-1);
  $('searchNext').onclick = () => searchStep(1);
  $('searchClear').onclick = () => { $('searchInput').value = ''; setSearch(''); $('searchInput').focus(); };

  // A folding section of the pane, like YTNH's section labels. Which ones are folded is remembered.
  const FOLDED_DEFAULT = ['look', 'arrows', 'calc', 'props'];
  const folded = new Set(JSON.parse(localStorage.getItem('board.folded') || 'null') || FOLDED_DEFAULT);
  function fold(key, label, extra, ...body) {
    const open = !folded.has(key);
    const content = h('div', { class: 'secbody', hidden: !open }, ...body);
    const head = h('button', { class: 'sechead', 'aria-expanded': String(open), onclick: () => {
      const now = folded.has(key);
      if (now) folded.delete(key); else folded.add(key);
      localStorage.setItem('board.folded', JSON.stringify([...folded]));
      head.setAttribute('aria-expanded', String(now));
      content.hidden = !now;
    } });
    head.innerHTML = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    head.append(label);
    if (extra) head.append(extra);
    return h('section', {}, head, content);
  }

  function calcSection(v) {
    const numbers = doc.properties.filter(p => p.type === 'number');
    const c = v.calc;
    const set = patch => setView(x => { x.calc = { ...x.calc, ...patch }; });
    const enable = h('input', { type: 'checkbox', checked: !!c, disabled: !numbers.length, onchange: e => setView(x => {
      x.calc = e.target.checked ? { prop: numbers[0].id, arrows: x.arrowType, mode: 'max', dir: 'forward' } : null;
    }) });
    const body = c ? [
      h('div', { class: 'row' }, h('label', {}, 'Number'), h('select', { onchange: e => set({ prop: e.target.value }) }, numbers.map(p => h('option', { value: p.id, selected: p.id === c.prop }, p.name))), h('span')),
      h('div', { class: 'row' }, h('label', {}, 'Arrows'), h('select', { onchange: e => set({ arrows: e.target.value }) }, doc.connectionTypes.map(t => h('option', { value: t.id, selected: t.id === c.arrows }, t.name))), h('span')),
      h('div', { class: 'row' }, h('label', {}, 'Method'), h('select', { onchange: e => set({ mode: e.target.value }) },
        [['max', 'Longest path (PERT)'], ['sum', 'Roll-up sum'], ['min', 'Shortest path']].map(([m, n]) => h('option', { value: m, selected: m === c.mode }, n))), h('span')),
      h('div', { class: 'row' }, h('label', {}, 'Flow'), h('select', { onchange: e => set({ dir: e.target.value }) },
        [['forward', 'Along the arrows'], ['backward', 'Against the arrows']].map(([d, n]) => h('option', { value: d, selected: d === c.dir }, n))), h('span')),
      calcResult ? h('p', { class: 'small muted', style: { margin: '4px 0' } }, 'Largest result: ' + Q.formatNumber(calcResult.largest)
        + (calcResult.cycles ? ' · ' + calcResult.cycles + ' card' + (calcResult.cycles > 1 ? 's are' : ' is') + ' in or after a cycle (∞)' : '')) : null,
      c.mode === 'max' && calcResult?.critical?.size ? h('button', { onclick: () => { selected = new Set(calcResult.critical); renderSelection(); renderPane(); } }, 'Select critical path') : null
    ] : [h('p', { class: 'small muted', style: { margin: 0 } }, numbers.length ? 'Add up or find the longest path of a number along arrows, e.g. durations for a PERT chart.' : 'Needs a number property.')];
    return fold('calc', 'Calculate along arrows', null, h('label', { class: 'inline small' }, enable, 'Calculate'), ...body);
  }

  // How an arrow type looks: its colour, line style and arrowheads, drawn small.
  function arrowSample(t) {
    const id = 'sample-' + t.id;
    const head = `<marker id="${id}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="5" markerHeight="5" markerUnits="strokeWidth" orient="auto-start-reverse"><path d="M0,1 L10,5 L0,9 z" fill="${t.color}"/></marker>`;
    const el = document.createElement('span');
    el.className = 'arrow-sample';
    el.title = (t.dash === 'solid' ? 'Solid' : t.dash === 'dashed' ? 'Dashed' : 'Dotted') + ' line, ' + (t.heads === 'both' ? 'arrowheads at both ends' : 'arrowhead at one end');
    el.innerHTML = `<svg viewBox="0 0 44 12" width="44" height="12" aria-hidden="true"><defs>${head}</defs><path d="M3 6 H40" stroke="${t.color}" stroke-width="2" stroke-linecap="round" stroke-dasharray="${DASH[t.dash] || ''}" fill="none" marker-end="url(#${id})"${t.heads === 'both' ? ` marker-start="url(#${id})"` : ''}/></svg>`;
    return el;
  }
  function arrowsSection(v) {
    const rows = doc.connectionTypes.map(t => h('div', { class: 'arrowtype' },
      h('input', { type: 'color', value: t.color, title: 'Colour', onchange: e => change(doc => M.updateConnectionType(doc, t.id, { color: e.target.value })) }),
      arrowSample(t),
      h('button', { class: 'link', title: 'Rename or delete', onclick: e => showMenu(e.clientX, e.clientY, [
        { label: 'Rename…', action: async () => { const n = await ask('Rename arrow type', t.name); if (n) change(doc => M.updateConnectionType(doc, t.id, { name: n })); } },
        { label: 'Line: solid', action: () => change(doc => M.updateConnectionType(doc, t.id, { dash: 'solid' })) },
        { label: 'Line: dashed', action: () => change(doc => M.updateConnectionType(doc, t.id, { dash: 'dashed' })) },
        { label: 'Line: dotted', action: () => change(doc => M.updateConnectionType(doc, t.id, { dash: 'dotted' })) },
        '-',
        { label: (t.heads === 'both' ? '' : '✓ ') + 'Arrowhead at one end', action: () => change(doc => M.updateConnectionType(doc, t.id, { heads: 'one' })) },
        { label: (t.heads === 'both' ? '✓ ' : '') + 'Arrowheads at both ends', action: () => change(doc => M.updateConnectionType(doc, t.id, { heads: 'both' })) },
        '-',
        { label: (t.ordered ? '✓ ' : '') + 'Means “before”: check it against the deadline', action: () => change(doc => M.updateConnectionType(doc, t.id, { ordered: !t.ordered })) },
        '-',
        { label: 'Delete type and its arrows', disabled: doc.connectionTypes.length < 2, action: () => change(doc => M.deleteConnectionType(doc, t.id)) }
      ]) }, t.name),
      h('select', { title: 'Show, fade or hide ' + t.name + ' arrows in this view', onchange: e => setView(x => { x.arrows[t.id] = e.target.value; }) },
        ['show', 'fade', 'hide'].map(o => h('option', { value: o, selected: arrowVis(v, t.id) === o }, o[0].toUpperCase() + o.slice(1))))));
    return fold('arrows', 'Arrows', null,
      h('div', { class: 'swatches' }, rows),
      h('button', { class: 'link', style: { alignSelf: 'flex-start' }, onclick: async () => {
        const n = await ask('Name for the new arrow type', '');
        if (n) change(doc => { const t = M.addConnectionType(doc, n); view().arrowType = t.id; });
      } }, '+ New arrow type'),
      h('div', { class: 'row' }, h('label', {}, 'New arrows'), h('select', { title: 'Type for new arrows', onchange: e => setView(x => { x.arrowType = e.target.value; }) },
        doc.connectionTypes.map(t => h('option', { value: t.id, selected: t.id === v.arrowType }, t.name + ' arrows'))), h('span')),
      h('p', { class: 'hint-text' }, 'Drag a dot on a card’s edge to another card. Drop on an empty spot to make a new card.'),
      arrowCrossings ? h('p', { class: 'small', style: { margin: '6px 0 0', color: 'var(--danger)' } }, '⚠ ' + arrowCrossings + ' arrow' + (arrowCrossings > 1 ? 's' : '') + ' cannot avoid a card and ' + (arrowCrossings > 1 ? 'are' : 'is') + ' drawn dashed there. Moving cards apart gives them a way around.') : null);
  }

  const propOptions = (current, filter = () => true, none = 'None') => [
    h('option', { value: '', selected: !current }, none),
    ...doc.properties.filter(filter).map(p => h('option', { value: p.id, selected: p.id === current }, p.name))
  ];
  const setView = (fn, repaint = true) => change(doc => fn(view()), { pane: repaint });

  function settings() {
    const v = view();
    // View
    const viewSel = h('select', { onchange: e => change(doc => { doc.activeView = e.target.value; }) },
      doc.views.map(x => h('option', { value: x.id, selected: x.id === v.id }, x.name)));
    // #88: settings changes show as "modified" until saved; "+" saves them as a new view and puts this
    // view back to how it was saved.
    const modified = M.isModified(v);
    const viewSection = fold('view', 'View', null,
      h('div', { class: 'inline' }, viewSel,
        h('button', { class: 'ib', 'aria-label': 'Save these settings as a new view', title: modified ? 'Save these settings as a new view (“' + v.name + '” goes back to how it was saved)' : 'Save these settings as a new view', onclick: async () => {
          const name = await ask('Name for the new view', v.name + ' copy');
          if (name) change(doc => M.saveViewAs(doc, name));
        } }, ICON.plus),
        h('button', { class: 'ib', 'aria-label': 'Rename or delete this view', title: 'Rename or delete this view', onclick: e => showMenu(e.clientX, e.clientY, [
          { label: 'Save changes to “' + v.name + '”', disabled: !modified, action: () => setView(x => M.markSaved(x)) },
          { label: 'Revert to saved', disabled: !modified, action: () => setView(x => M.revertView(x)) },
          '-',
          { label: 'Rename view…', action: async () => { const n = await ask('Rename view', v.name); if (n) setView(x => { x.name = n; }); } },
          { label: 'Delete view', disabled: doc.views.length < 2, action: () => change(doc => M.deleteView(doc, v.id)) }
        ]) }, ICON.more)),
      modified ? h('div', { class: 'inline view-modified' }, h('span', {}, 'Changed since saved'),
        h('button', { class: 'primary', onclick: () => setView(x => M.markSaved(x)) }, 'Save'),
        h('button', { onclick: () => setView(x => M.revertView(x)) }, 'Revert')) : null);

    // Layout
    const axisOk = () => true; // tags make linked copies when a card's tags are not next to each other
    // Columns/rows can also be the steps along an arrow type (flows, trees, PERT charts).
    const axisOptions = current => [...propOptions(current, axisOk),
      h('optgroup', { label: 'Steps along arrows' }, doc.connectionTypes.map(t => h('option', { value: Q.ARROW_AXIS + t.id, selected: current === Q.ARROW_AXIS + t.id }, t.name + ' arrows')))];
    const layoutSection = fold('layout', 'Layout', null,
      h('div', { class: 'row' }, h('label', {}, 'Columns'), h('select', { onchange: e => setView(x => { x.x = e.target.value || null; }) }, axisOptions(v.x)), h('span')),
      h('div', { class: 'row' }, h('label', {}, 'Rows'), h('select', { onchange: e => setView(x => { x.y = e.target.value || null; }) }, axisOptions(v.y)),
        h('button', { class: 'ib', 'aria-label': 'Swap columns and rows', title: 'Swap columns and rows (' + modKey('\\') + ')', onclick: swapAxes }, ICON.swap)),
      // Date axes can be grouped into weeks, months, quarters or years (a setting of the property).
      ...[M.prop(doc, v.x), M.prop(doc, v.y)].filter((p, i, all) => p && p.type === 'date' && all.indexOf(p) === i).map(p =>
        h('div', { class: 'row' }, h('label', { title: p.name }, 'Group'), h('select', { title: 'Group ' + p.name + ' by', onchange: e => change(doc => M.updateProperty(doc, p.id, { bin: e.target.value })) },
          M.BINS.map(b => h('option', { value: b, selected: p.bin === b }, p.name + ' by ' + b))), h('span'))),
      // #105: which header parts are shown.
      h('div', { class: 'row headers-row' }, h('label', {}, 'Headers'), h('div', { class: 'chips' },
        [['xName', 'Column name'], ['xValues', 'Column values'], ['yName', 'Row name'], ['yValues', 'Row values']].map(([k, n]) => {
          const shown = !v.headers?.hidden?.[k];
          return h('button', { class: 'chip' + (shown ? ' on' : ''), 'aria-pressed': String(shown), title: (shown ? 'Hide ' : 'Show ') + n.toLowerCase(), onclick: () => setHeaderHidden(k, shown) }, n);
        })), h('span')),
      h('div', { class: 'row' }, h('label', {}, 'In box'), h('select', { onchange: e => setView(x => { x.inBox = e.target.value; }) },
        h('option', { value: 'manual', selected: v.inBox === 'manual' }, 'Manual'),
        doc.properties.map(p => h('option', { value: p.id, selected: v.inBox === p.id }, 'Sort by ' + p.name))),
        v.inBox === 'manual' ? h('button', { title: 'Forget manual positions in this layout and pack the cards', onclick: () => setView(x => { delete x.positions[M.positionKey(x)]; }) }, 'Tidy') : h('span')),
      // Columns or rows with no shown card can be hidden.
      h('div', { class: 'row headers-row' }, h('label', {}, 'Hide empty'), h('div', { class: 'chips' },
        [['x', 'Columns'], ['y', 'Rows']].map(([k, n]) => {
          const on = !!v.hideEmpty?.[k];
          return h('button', { class: 'chip' + (on ? ' on' : ''), 'aria-pressed': String(on), title: (on ? 'Show' : 'Hide') + ' ' + n.toLowerCase() + ' that have no cards', onclick: () => setView(x => {
            const next = { x: !!x.hideEmpty?.x, y: !!x.hideEmpty?.y, [k]: !on };
            if (next.x || next.y) x.hideEmpty = next; else delete x.hideEmpty;
          }) }, n);
        })), h('span')),
      h('div', { class: 'row' }, h('label', {}, 'Totals of'), h('select', { onchange: e => setView(x => { x.total = e.target.value || null; }) },
        propOptions(v.total, p => p.type === 'number').map((o, i) => i === 0 ? [o, h('option', { value: M.COUNT, selected: v.total === M.COUNT }, 'Number of cards')] : o)), h('span')));

    // Colour
    const cp = M.prop(doc, v.color);
    const swatches = h('div', { class: 'swatches' });
    if (cp) {
      const keys = Q.axisKeys(cp, doc.cards).filter(k => k !== Q.EMPTY).slice(0, 40);
      for (const k of keys) {
        swatches.append(h('label', { class: 'swatch' },
          h('input', { type: 'color', value: toHex(Q.colorOf(cp, k)), onchange: e => change(doc => M.setColor(doc, cp.id, k, e.target.value)) }),
          h('span', {}, Q.label(cp, k))));
      }
      if (Object.keys(cp.colors).length) swatches.append(h('button', { class: 'link small', style: { alignSelf: 'flex-start' }, onclick: () => change(doc => M.updateProperty(doc, cp.id, { colors: {} })) }, 'Reset colours'));
    }
    const colorRows = [
      h('div', { class: 'row' }, h('label', {}, 'Colour by'), h('select', { onchange: e => setView(x => { x.color = e.target.value || null; }) }, propOptions(v.color, p => p.type !== 'tags')), h('span')),
      swatches];

    // Colour and what is shown on cards
    const lookSection = fold('look', 'Colour and fields', null, ...colorRows,
      h('div', { class: 'row' }, h('label', {}, 'Card size'), h('select', { onchange: e => setView(x => { if (e.target.value === 'compact') x.cardSize = 'compact'; else delete x.cardSize; }) },
        h('option', { value: 'normal', selected: v.cardSize !== 'compact' }, 'Normal'),
        h('option', { value: 'compact', selected: v.cardSize === 'compact' }, 'Compact: titles only')), h('span')),
      h('div', { class: 'label-above muted small' }, 'Show on cards'),
      h('div', { class: 'chips' }, doc.properties.slice(1).map(p => h('button', {
        class: 'chip' + (v.labels.includes(p.id) ? ' on' : ''), 'aria-pressed': String(v.labels.includes(p.id)),
        onclick: () => setView(x => { x.labels = x.labels.includes(p.id) ? x.labels.filter(i => i !== p.id) : doc.properties.filter(q => q.id === p.id || x.labels.includes(q.id)).map(q => q.id); })
      }, p.name))));

    // Filter
    const search = h('input', { type: 'search', placeholder: 'Show cards containing…', value: v.filter.text, oninput: e => {
      v.filter.text = e.target.value; // live filtering; not an undo step
      scheduleSave(); renderBoard();
    } });
    const terms = v.filter.terms.map((t, i) => {
      const p = M.prop(doc, t.prop);
      const text = p.name + ' ' + Q.OPS[t.op] + (Q.NO_VALUE.includes(t.op) ? '' : ' “' + (p.type === 'date' ? Q.label(p, t.value) : t.value) + '”');
      return h('div', { class: 'term' }, h('span', {}, text), h('button', { title: 'Remove condition', onclick: () => setView(x => { x.filter.terms.splice(i, 1); }) }, '×'));
    });
    const formHost = h('div');
    const addTerm = h('button', { class: 'link', style: { alignSelf: 'flex-start' }, onclick: () => { formHost.replaceChildren(termForm(() => formHost.replaceChildren())); addTerm.hidden = true; } }, '+ Add condition');
    // With two or more conditions, cards can match all of them or any of them.
    const match = v.filter.terms.length > 1 ? h('div', { class: 'inline small', style: { marginTop: '6px' } }, 'Show cards matching',
      h('select', { onchange: e => setView(x => { x.filter.match = e.target.value; }) },
        h('option', { value: 'all', selected: v.filter.match !== 'any' }, 'all conditions'),
        h('option', { value: 'any', selected: v.filter.match === 'any' }, 'any condition'))) : null;
    const filtering = v.filter.text || v.filter.terms.length;
    const filterSection = fold('filter', 'Filter', filtering ? h('button', { class: 'link small extra', onclick: e => { e.stopPropagation(); setView(x => { x.filter = { text: '', terms: [], match: 'all' }; }); } }, 'Clear') : null,
      search, match, terms, formHost, addTerm);

    const propsSection = fold('props', 'Properties', null,
      h('div', { class: 'swatches' }, doc.properties.map(p => h('button', { class: 'prop-row', title: 'Edit ' + p.name, onclick: () => propertyDialog(p.id) },
        p.name, h('span', { class: 'ptype' }, TYPE_NAMES[p.type])))),
      h('button', { style: { alignSelf: 'flex-start' }, onclick: () => propertyDialog(null) }, 'New property…'));

    const traceSection = traced() ? h('div', { class: 'notice' }, h('span', {}, 'Tracing arrows from “' + cardTitle(trace.id) + '”'),
      h('button', { onclick: () => { trace = null; renderBoard(); renderPane(); } }, 'Stop')) : null;
    // Most used first: filter, view and layout open; the rest folds.
    return [traceSection, filterSection, viewSection, layoutSection, lookSection, arrowsSection(v), calcSection(v), propsSection].filter(Boolean);
  }

  function termForm(close) {
    const props = doc.properties;
    const propSel = h('select', {}, props.map(p => h('option', { value: p.id }, p.name)));
    const opSel = h('select');
    const textValue = h('input', { placeholder: 'Value' });
    const dateValue = dateField('', { label: 'Value' });
    let value = textValue;
    const datalist = h('datalist', { id: 'term-values' });
    textValue.setAttribute('list', 'term-values');
    const sync = () => {
      const p = M.prop(doc, propSel.value);
      const ops = p.type === 'checkbox' ? ['notempty', 'empty']
        : p.type === 'text' || p.type === 'tags' ? ['is', 'isnot', 'contains', 'empty', 'notempty']
        : p.type === 'date' ? ['overdue', 'today', 'next7', 'last7', 'thisweek', 'thismonth', 'is', 'isnot', 'gt', 'lt', 'empty', 'notempty']
        : ['is', 'isnot', 'gt', 'lt', 'empty', 'notempty'];
      opSel.replaceChildren(...ops.map(o => h('option', { value: o }, p.type === 'checkbox' ? (o === 'notempty' ? 'is ticked' : 'is not ticked') : p.type === 'date' && o === 'gt' ? 'is after' : p.type === 'date' && o === 'lt' ? 'is before' : p.type === 'number' && o === 'gt' ? 'is more than' : p.type === 'number' && o === 'lt' ? 'is less than' : Q.OPS[o])));
      textValue.type = p.type === 'number' ? 'number' : 'text';
      value = p.type === 'date' ? dateValue : textValue;
      datalist.replaceChildren(...Q.axisKeys(p.type === 'tags' ? null : p, doc.cards).filter(k => k && k !== '*').map(k => h('option', { value: k })));
      syncValue();
    };
    const syncValue = () => {
      const p = M.prop(doc, propSel.value), none = Q.NO_VALUE.includes(opSel.value);
      textValue.hidden = none || p.type === 'date';
      dateValue.hidden = none || p.type !== 'date';
    };
    propSel.addEventListener('change', sync);
    opSel.addEventListener('change', syncValue);
    sync();
    const add = () => {
      const t = { prop: propSel.value, op: opSel.value, value: value.value.trim() };
      if (!value.hidden && !t.value) return value.focus();
      close();
      setView(x => { x.filter.terms.push(t); });
    };
    textValue.addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
    dateValue.text.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.defaultPrevented) { dateValue.text.dispatchEvent(new Event('change')); add(); } });
    return h('div', { class: 'termform' }, propSel, opSel, textValue, dateValue, datalist,
      h('div', { class: 'inline' }, h('button', { class: 'primary', onclick: add }, 'Add'), h('button', { onclick: () => { close(); renderPane(); } }, 'Cancel')));
  }

  // ---------- date fields: YTNH's day-first text field, calendar icon and small month calendar ----------
  const pad2 = n => String(n).padStart(2, '0');
  const isoOf = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  const todayIso = () => isoOf(new Date());
  const displayDay = iso => /^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? iso.split('-').reverse().join('/') : '';
  const isoWeekNo = d => { const u = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), day = u.getUTCDay() || 7; u.setUTCDate(u.getUTCDate() + 4 - day); return Math.ceil(((u - Date.UTC(u.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7); };
  const CAL_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M8.5 3.5v4M15.5 3.5v4M4 10.5h16"/></svg>';
  // The month calendar, with week numbers, as in YTNH.
  function monthHTML(value) {
    const sel = new Date(value + 'T12:00:00'), start = new Date(sel.getFullYear(), sel.getMonth(), 1, 12);
    start.setDate(start.getDate() - (start.getDay() + 6) % 7);
    let cells = '<small>Wk</small>' + ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(x => '<small>' + x + '</small>').join('');
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(d.getDate() + i);
      const date = isoOf(d);
      if (i % 7 === 0) cells += '<small class="week">' + isoWeekNo(d) + '</small>';
      cells += `<button type="button" role="option" data-pick="${date}" aria-label="${date}" aria-selected="${date === value}" class="${date === value ? 'active ' : ''}${date === todayIso() ? 'today ' : ''}${d.getMonth() !== sel.getMonth() ? 'outside' : ''}">${d.getDate()}</button>`;
    }
    return '<div class="calhead"><button type="button" data-month="-1" aria-label="Previous month">‹</button><strong>' + sel.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) +
      '</strong><button type="button" data-month="1" aria-label="Next month">›</button></div><div class="calgrid">' + cells + '</div>';
  }
  // Opens the calendar under a date field. Arrows move a day or a week, Page Up/Down a month,
  // Enter or a click picks the day, Esc closes; a click outside closes it too.
  function datePopup(field) {
    document.querySelector('.datepopup')?.dismiss();
    const popup = h('div', { class: 'datepopup', role: 'dialog', 'aria-label': 'Choose date' });
    let value = field.value || todayIso();
    const close = (refocus = false) => { popup.remove(); document.removeEventListener('pointerdown', outside, true); field.classList.remove('open'); if (refocus) field.text.focus({ preventScroll: true }); };
    const outside = e => { if (!popup.contains(e.target) && !field.glyph.contains(e.target)) close(); };
    popup.dismiss = close;
    const paint = () => {
      popup.innerHTML = monthHTML(value);
      const box = field.text.getBoundingClientRect();
      popup.style.left = px(Math.max(4, Math.min(box.left, innerWidth - popup.offsetWidth - 4)));
      popup.style.top = px(box.bottom + popup.offsetHeight + 3 <= innerHeight ? box.bottom + 3 : Math.max(4, box.top - popup.offsetHeight - 3));
      popup.querySelector('[aria-selected=true]')?.focus({ preventScroll: true });
    };
    const move = (n, months = false) => {
      const d = new Date(value + 'T12:00:00');
      if (months) { const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); }
      else d.setDate(d.getDate() + n);
      value = isoOf(d); paint();
    };
    popup.addEventListener('pointerdown', e => { if (e.target.closest('button')) e.preventDefault(); });
    popup.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.month) return move(Number(b.dataset.month), true);
      if (b.dataset.pick) { close(true); field.value = b.dataset.pick; field.dispatchEvent(new Event('change', { bubbles: true })); }
    });
    popup.addEventListener('keydown', e => {
      e.stopPropagation();
      const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      if (delta) { e.preventDefault(); move(delta); }
      else if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); move(e.key === 'PageUp' ? -1 : 1, true); }
      else if (e.key === 'Escape') { e.preventDefault(); close(true); }
      else if (e.key === 'Tab') close();
    });
    popup.addEventListener('focusout', () => queueMicrotask(() => { if (popup.isConnected && !popup.contains(document.activeElement)) close(); }));
    (field.closest('dialog[open]') || document.body).append(popup);
    field.classList.add('open');
    document.addEventListener('pointerdown', outside, true);
    paint();
  }
  // A date field: shows DD/MM/YYYY, holds an ISO date as `value` and fires 'change' on itself.
  // Typing accepts D/M/YYYY or YYYY-MM-DD; the icon or Alt+↓ opens the calendar.
  function dateField(value = '', { placeholder = 'DD/MM/YYYY', label = 'Date' } = {}) {
    const text = h('input', { type: 'text', class: 'datetext', placeholder, maxLength: 10, 'aria-label': label + ' (DD/MM/YYYY)', autocomplete: 'off' });
    const glyph = h('button', { type: 'button', class: 'dateglyph', title: 'Choose date (Alt+↓)', 'aria-label': 'Choose date', tabIndex: -1 });
    glyph.innerHTML = CAL_ICON;
    const field = h('span', { class: 'datefield' }, text, glyph);
    let iso = '';
    Object.defineProperty(field, 'value', { get: () => iso, set: v => { iso = M.parseDate(v) || ''; text.value = displayDay(iso); text.setCustomValidity(''); } });
    field.text = text; field.glyph = glyph;
    field.focus = () => text.focus();
    field.value = value;
    const read = () => {
      const raw = text.value.trim(), parsed = M.parseDate(raw);
      if (raw && !parsed) { text.setCustomValidity('Enter a valid date as DD/MM/YYYY.'); return false; }
      text.setCustomValidity('');
      iso = parsed || '';
      return true;
    };
    text.addEventListener('change', e => { e.stopPropagation(); if (read()) { text.value = displayDay(iso); field.dispatchEvent(new Event('change', { bubbles: true })); } else text.reportValidity(); });
    text.addEventListener('input', e => e.stopPropagation());
    text.addEventListener('keydown', e => {
      if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); datePopup(field); }
      else if (e.key === 'Enter' && !read()) { e.preventDefault(); e.stopPropagation(); text.reportValidity(); }
    });
    glyph.addEventListener('pointerdown', e => e.preventDefault());
    glyph.addEventListener('click', () => { if (field.classList.contains('open')) document.querySelector('.datepopup')?.dismiss(true); else datePopup(field); });
    return field;
  }

  // A dropdown for a text property that has a list of values: the list, values cards already use,
  // "—" for empty and "New value…" to add one to the list.
  const NEW_VALUE = '\u0000new', MIXED = '\u0000mixed';
  function valueSelect(p, current, { mixed = false, label = p.name } = {}) {
    const keys = Q.axisKeys(p, doc.cards).filter(k => k && k !== Q.EMPTY);
    if (current && !keys.includes(current)) keys.push(current);
    const sel = h('select', { 'aria-label': label },
      mixed ? h('option', { value: MIXED, selected: true, disabled: true }, 'Mixed') : null,
      h('option', { value: '', selected: !mixed && !current }, '—'),
      keys.map(k => h('option', { value: k, selected: !mixed && k === current }, k)),
      h('option', { value: NEW_VALUE }, 'New value…'));
    let last = sel.value;
    sel.addEventListener('focus', () => { last = sel.value; });
    sel.addEventListener('change', async e => {
      if (sel.value !== NEW_VALUE) { last = sel.value; return; }
      e.stopImmediatePropagation();
      const n = (await ask('New value for “' + p.name + '”', ''))?.trim();
      if (!n) { sel.value = last; return; }
      if (!M.prop(doc, p.id).values.includes(n)) change(doc => M.updateProperty(doc, p.id, { values: [...M.prop(doc, p.id).values, n] }), { pane: false });
      if (![...sel.options].some(o => o.value === n)) sel.insertBefore(h('option', { value: n }, n), sel.lastElementChild);
      sel.value = last = n;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    return sel;
  }

  // #108: one amount per period the card's dates cover, and their sum.
  function amountsField(c, p, commit) {
    const dp = Q.perProp(doc, p), list = Q.periodAmounts(doc, p, c);
    const stored = c.amounts?.[p.id] || {};
    const stray = Object.keys(stored).filter(k => !list.some(a => a.key === k));
    let totalEl = null;
    const set = (key, raw) => {
      change(doc => M.setAmount(doc, c.id, p.id, key, raw), { pane: false });
      if (totalEl) totalEl.textContent = 'Total ' + Q.formatNumber(M.card(doc, c.id)?.values[p.id] ?? 0);
    };
    const rows = list.map(a => h('div', { class: 'amount' }, h('span', { class: 'k' }, a.label),
      h('input', { type: 'number', step: 'any', value: a.n ?? '', placeholder: '0', 'aria-label': p.name + ' for ' + a.label, onchange: e => set(a.key, e.target.value) })));
    // Amounts for periods the dates no longer cover are kept (and counted) until removed.
    const extra = stray.map(k => h('div', { class: 'amount stray', title: 'The card’s dates no longer cover this period' }, h('span', { class: 'k' }, Q.label(dp, k)),
      h('span', { class: 'v' }, Q.formatNumber(stored[k])), h('button', { title: 'Remove this amount', onclick: () => { set(k, ''); renderPane(); } }, '×')));
    const sum = c.values[p.id];
    return h('div', { class: 'field' }, h('span', { class: 'name', title: 'Edit property', onclick: () => propertyDialog(p.id) }, p.name + ' per ' + PERIOD_NAMES[dp.bin || 'day']),
      list.length ? h('div', { class: 'amounts' }, rows, extra) : h('div', { class: 'amounts' },
        h('span', { class: 'muted small' }, 'Set “' + dp.name + '” to enter an amount per ' + PERIOD_NAMES[dp.bin || 'day'] + '. Or one amount for the whole card:'),
        h('input', { type: 'number', step: 'any', value: Object.keys(stored).length ? '' : sum ?? '', onchange: e => commit(p.id, e.target.value) }), extra),
      list.length > 1 || stray.length ? (totalEl = h('span', { class: 'muted small' }, 'Total ' + Q.formatNumber(sum ?? 0))) : null);
  }

  // Notes show web and mail addresses as links; a click anywhere else (or Enter) edits the text.
  const URL_RE = /\b(?:https?:\/\/|mailto:|www\.)[^\s<>"']+[^\s<>"'.,;:!?)\]]/gi;
  function linkified(text) {
    const out = [];
    let last = 0;
    for (const m of text.matchAll(URL_RE)) {
      out.push(text.slice(last, m.index));
      const href = M.normalizeUrl(m[0].startsWith('www.') ? 'https://' + m[0] : m[0]);
      out.push(href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, m[0]) : m[0]);
      last = m.index + m[0].length;
    }
    out.push(text.slice(last));
    return out;
  }
  function notesField(c) {
    const host = h('div', { class: 'notes-host' });
    let text = c.notes || '';
    const edit = () => {
      const ta = h('textarea', { value: text, placeholder: 'Notes for this card' });
      ta.addEventListener('change', () => { text = ta.value; change(doc => { M.card(doc, c.id).notes = text; }, { pane: false }); });
      ta.addEventListener('blur', () => { text = ta.value; show(); });
      host.replaceChildren(ta);
      ta.focus();
    };
    const show = () => {
      const keys = e => { if (e.key === 'Enter') { e.preventDefault(); edit(); } };
      host.replaceChildren(text
        ? h('div', { class: 'notes-view', tabIndex: 0, title: 'Click to edit', onclick: e => { if (!e.target.closest('a')) edit(); }, onkeydown: keys }, linkified(text))
        : h('div', { class: 'notes-view empty', tabIndex: 0, onclick: edit, onkeydown: keys }, 'Notes for this card'));
    };
    show();
    return host;
  }

  function cardEditor(cards) {
    const one = cards.length === 1;
    const ids = cards.map(c => c.id);
    const commit = (propId, raw) => change(doc => { for (const id of ids) M.setValue(doc, id, propId, raw); }, { pane: false });
    const common = p => {
      const keys = new Set(cards.map(c => JSON.stringify(c.values[p.id])));
      return keys.size === 1 ? cards[0].values[p.id] : undefined;
    };
    const fields = doc.properties.map((p, i) => {
      const val = common(p);
      const mixed = val === undefined;
      let input;
      if (p.type === 'checkbox') {
        input = h('input', { type: 'checkbox', checked: !!val, onchange: e => commit(p.id, e.target.checked) });
        if (mixed) input.indeterminate = true;
      } else if (one && Q.perProp(doc, p)) {
        return amountsField(cards[0], p, commit);
      } else if (i === 0) {
        input = h('textarea', { class: 'titlebox', value: mixed ? '' : val, placeholder: mixed ? 'Mixed' : 'Title', onchange: e => commit(p.id, e.target.value.replace(/\s+/g, ' ').trim()),
          onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } } });
      } else {
        const type = p.type === 'date' ? 'date' : p.type === 'number' ? 'number' : 'text';
        const isRange = !mixed && M.isRange(val);
        const start = mixed ? '' : M.startOf(val);
        const shown = mixed ? '' : p.type === 'tags' ? val.join(', ') : start ?? '';
        // Dates use YTNH's date field and calendar; text with a list of values uses a dropdown.
        const pick = p.type === 'text' && p.values.length;
        const make = (v, label) => p.type === 'date' ? dateField(v, { label, placeholder: mixed && label === p.name ? 'Mixed' : 'DD/MM/YYYY' })
          : pick ? valueSelect(p, v, { mixed: mixed && label === p.name, label })
          : h('input', { type, value: v, step: type === 'number' ? 'any' : null, placeholder: mixed && label === p.name ? 'Mixed' : p.type === 'tags' ? 'tag, tag' : label === p.name ? '' : 'to', 'aria-label': label });
        input = make(shown, p.name);
        const to = M.rangeTypes.includes(p.type) ? make(isRange ? val.to : '', p.name + ' to') : null;
        if (to) to.hidden = !isRange;
        const commitValue = () => commit(p.id, to && to.value.trim() !== '' ? { from: input.value, to: to.value } : input.value);
        input.addEventListener('change', commitValue);
        to?.addEventListener('change', commitValue);
        const listId = 'vals-' + p.id;
        if (p.type === 'text' && !pick) { input.setAttribute('list', listId); to.setAttribute('list', listId); }
        const dash = to ? h('span', { class: 'muted', hidden: !isRange }, '–') : null;
        const toggle = to ? h('button', { class: 'link', title: isRange ? 'Make this a single value' : 'Make this a range, so the card spans several boxes', onclick: () => {
          if (to.hidden) { to.hidden = dash.hidden = false; to.focus(); } else { to.value = ''; commitValue(); renderPane(); }
        } }, isRange ? '×' : '↔') : null;
        return h('div', { class: 'field' }, h('span', { class: 'name', title: 'Edit property', onclick: () => propertyDialog(p.id) }, p.name),
          h('div', { class: 'inline' }, input, dash, to, toggle),
          p.type === 'text' ? h('datalist', { id: listId }, Q.axisKeys(p, doc.cards).filter(k => k).map(k => h('option', { value: k }))) : null);
      }
      return h('div', { class: 'field' }, h('span', { class: 'name', title: 'Edit property', onclick: () => propertyDialog(p.id) }, p.name), input);
    });
    const links = one ? doc.connections.filter(k => k.from === ids[0] || k.to === ids[0]) : [];
    const arrows = links.length ? h('div', { class: 'field' }, h('span', { class: 'name' }, 'Arrows'),
      links.map(k => {
        const out = k.from === ids[0], other = out ? k.to : k.from;
        return h('div', { class: 'term' },
          h('button', { class: 'link', style: { textAlign: 'left' }, title: 'Select this arrow', onclick: () => selectArrow(k.id) },
            (out ? '→ ' : '← ') + cardTitle(other) + ' · ' + (M.arrowType(doc, k.type)?.name || '')),
          h('button', { title: 'Delete arrow', onclick: () => deleteArrow(k.id) }, '×'));
      })) : null;
    const traceField = one && links.length ? h('div', { class: 'field' }, h('span', { class: 'name' }, 'Trace arrows'),
      h('select', { title: 'Highlight the cards connected to this one by arrows', onchange: e => {
        const d = e.target.value;
        trace = d ? { id: ids[0], depth: d === 'all' ? Infinity : +d } : null;
        renderBoard();
      } },
        [['', 'Off'], ['1', '1 step'], ['2', '2 steps'], ['3', '3 steps'], ['all', 'All connected']].map(([val, text]) =>
          h('option', { value: val, selected: trace?.id === ids[0] && (val === 'all' ? trace.depth === Infinity : +val === trace.depth) || (!val && trace?.id !== ids[0]) }, text)))) : null;
    const linkInput = one ? h('input', { placeholder: 'Paste a link and press Enter', onkeydown: e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (!M.normalizeUrl(e.target.value)) { toast('That is not a web, mail or file link.'); return; }
      change(doc => M.addLink(doc, ids[0], e.target.value));
    } }) : null;
    const linksField = one ? h('div', { class: 'field' }, h('span', { class: 'name' }, 'Links'),
      cards[0].links.map(l => h('div', { class: 'term' },
        h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer', title: l.url }, l.name),
        h('button', { title: 'Remove link', onclick: () => change(doc => M.removeLink(doc, ids[0], l.url)) }, '×'))),
      linkInput) : null;
    const imageField = one ? h('div', { class: 'field' }, h('span', { class: 'name' }, 'Image'),
      cards[0].image ? h('img', { class: 'editor-image', src: cards[0].image, alt: '', title: 'Click to enlarge', onclick: () => showImage(cards[0].image, cardTitle(cards[0].id)) }) : null,
      h('div', { class: 'actions' },
        h('button', { onclick: async () => { const url = await pickImage(); if (url) change(doc => M.setImage(doc, ids[0], url)); } }, cards[0].image ? 'Replace…' : 'Choose image…'),
        cards[0].image ? h('button', { class: 'danger', onclick: () => change(doc => M.setImage(doc, ids[0], '')) }, 'Remove') : null),
      h('span', { class: 'muted small' }, 'You can also drop an image or a link onto a card, or paste an image while a card is selected.')) : null;
    const notes = one ? h('div', { class: 'field' }, h('span', { class: 'name' }, 'Notes'),
      notesField(cards[0])) : null;
    return [h('section', { class: 'editor' },
      h('h3', {}, one ? 'Card' : cards.length + ' cards', h('button', { class: 'link', title: 'Close (Esc)', onclick: () => { selected.clear(); renderSelection(); renderPane(); } }, 'Done')),
      fields, notes, linksField, imageField, arrows, traceField,
      h('div', { class: 'actions' },
        h('button', { onclick: duplicateSelected }, 'Duplicate'),
        view().inBox === 'manual' ? h('button', { title: 'Let the box place this card again', onclick: () => change(doc => { for (const id of ids) M.setPosition(view(), id, null); }) }, 'Reset position') : null,
        h('button', { class: 'danger', onclick: deleteSelected }, 'Delete')))];
  }

  // An image shown large over the board; a click anywhere or Esc closes it.
  function showImage(src, label) {
    const box = h('div', { class: 'lightbox', role: 'dialog', 'aria-label': label || 'Image', tabIndex: -1 },
      h('img', { src, alt: label || '' }), label ? h('div', { class: 'lightbox-label' }, label) : null);
    const close = () => { box.remove(); document.removeEventListener('keydown', esc, true); };
    const esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
    box.addEventListener('click', close);
    document.addEventListener('keydown', esc, true);
    document.body.append(box);
    box.focus();
  }

  // ---------- images and links on cards ----------
  // Images are scaled down to at most 480 px on their longest side and stored in the board.
  function imageToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob), img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 480 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        const webp = c.toDataURL('image/webp', 0.85);
        resolve(webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png'));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(Error('This file is not an image the browser can read.')); };
      img.src = url;
    });
  }
  function pickImage() {
    return new Promise(resolve => {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*' });
      input.onchange = async () => {
        try { resolve(input.files[0] ? await imageToDataUrl(input.files[0]) : null); }
        catch (e) { alertBox('Could not add the image', e.message); resolve(null); }
      };
      input.click();
    });
  }
  // Dropping onto a card: an image file sets its image, a link (or a file) is added to its links.
  canvas.addEventListener('dragover', e => {
    if (!e.target.closest('.card')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  canvas.addEventListener('drop', async e => {
    const cardEl = e.target.closest('.card');
    if (!cardEl) return;
    e.preventDefault();
    const id = cardEl.dataset.id, file = [...e.dataTransfer.files].find(f => f.type.startsWith('image/'));
    if (file) {
      try { const url = await imageToDataUrl(file); change(doc => M.setImage(doc, id, url)); }
      catch (err) { alertBox('Could not add the image', err.message); }
      return;
    }
    const text = e.dataTransfer.getData('text/uri-list').split('\n').find(l => l && !l.startsWith('#')) || e.dataTransfer.getData('text/plain');
    if (M.normalizeUrl(text)) change(doc => M.addLink(doc, id, text));
    else toast('Drop an image file or a link onto a card.');
  });
  // Pasting text on the board makes one card per line (bullets and numbers are dropped), in the box of
  // the selected card or the box last under the pointer.
  let lastPoint = null;
  canvas.addEventListener('pointermove', e => { lastPoint = toLayout(e); });
  function pasteLines(text) {
    const lines = text.split(/\r?\n/).map(l => l.replace(/^\s*(?:[-*•‣◦]|\d+[.)]|\[[ xX]?\])\s+/, '').trim()).filter(Boolean).slice(0, 500);
    if (!lines.length) return false;
    const ref = M.card(doc, [...selected][0]);
    const box = (ref && layout.boxes.get(pieceOf(ref.id)?.box)) || (lastPoint && L.boxAt(layout, lastPoint.x, lastPoint.y)) || null;
    const titleId = doc.properties[0].id, made = [];
    change(doc => {
      for (const line of lines) {
        const values = { [titleId]: line };
        if (layout.xp && box && layout.xp.type !== 'level') values[layout.xp.id] = Q.keyToValue(layout.xp, box.xk);
        if (layout.yp && box && layout.yp.type !== 'level') values[layout.yp.id] = Q.keyToValue(layout.yp, box.yk);
        made.push(M.addCard(doc, values).id);
      }
    });
    selected = new Set(made); renderSelection(); renderPane();
    toast(made.length + ' card' + (made.length > 1 ? 's' : '') + ' added from the pasted text. Undo removes them.');
    return true;
  }
  document.addEventListener('paste', async e => {
    if (e.target.closest?.('input,textarea,select,[contenteditable=true]') || dialog.open) return;
    const file = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
    if (!file) {
      const text = e.clipboardData?.getData('text/plain') || '';
      if (text.trim() && pasteLines(text)) e.preventDefault();
      return;
    }
    if (selected.size !== 1) return;
    e.preventDefault();
    const id = [...selected][0];
    try { const url = await imageToDataUrl(file); change(doc => M.setImage(doc, id, url)); }
    catch (err) { alertBox('Could not add the image', err.message); }
  });

  // ---------- toolbar, keyboard, pane resizing ----------
  const modKey = k => (isMac ? '⌘' : 'Ctrl+') + k;
  $('addCard').onclick = addCard;
  $('undo').onclick = undo;
  $('redo').onclick = redo;
  $('zoomIn').onclick = () => setZoom(zoom * 1.2);
  $('zoomOut').onclick = () => setZoom(zoom / 1.2);
  $('zoomFit').onclick = zoomFit;
  $('menuBtn').onclick = appMenu;
  function setTheme(theme) { document.documentElement.dataset.theme = theme; localStorage.setItem('board.theme', theme); }
  const syncPaneBtn = () => $('paneBtn').setAttribute('aria-pressed', String(!document.body.classList.contains('no-pane')));
  const togglePane = () => { document.body.classList.toggle('no-pane'); syncPaneBtn(); refit(); localStorage.setItem('board.pane', document.body.classList.contains('no-pane') ? 'off' : 'on'); };
  $('paneBtn').onclick = togglePane;

  scroller.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoom(zoom * Math.exp(-e.deltaY * 0.0025), { x: e.clientX, y: e.clientY });
  }, { passive: false });

  const resizer = $('paneResize');
  resizer.addEventListener('pointerdown', e => {
    resizer.setPointerCapture(e.pointerId);
    resizer.classList.add('active');
    const move = ev => {
      const w = Math.min(innerWidth * 0.6, Math.max(240, innerWidth - ev.clientX));
      document.documentElement.style.setProperty('--pane-w', w + 'px');
    };
    const up = () => {
      resizer.classList.remove('active');
      resizer.removeEventListener('pointermove', move);
      localStorage.setItem('board.paneWidth', getComputedStyle(document.documentElement).getPropertyValue('--pane-w'));
      refit();
    };
    resizer.addEventListener('pointermove', move);
    resizer.addEventListener('pointerup', up, { once: true });
  });

  document.addEventListener('keydown', e => {
    const mod = isMac ? e.metaKey : e.ctrlKey;
    const typing = e.target.closest?.('input,textarea,select,[contenteditable=true]') || dialog.open;
    const k = e.key.toLowerCase();
    // #97: duplicating works while a field in the pane has focus (the field's edit is kept first);
    // only renaming on the board itself or an open dialog stops it.
    if (mod && k === 'd' && selected.size && !dialog.open && !e.target.closest?.('[contenteditable=true]')) {
      e.preventDefault();
      if (typing) document.activeElement.blur();
      duplicateSelected();
      return;
    }
    if (mod && k === 's') { e.preventDefault(); saveFile(e.shiftKey); return; }
    if (mod && k === 'o') { e.preventDefault(); openFile(); return; }
    if (mod && k === '.') { e.preventDefault(); togglePane(); return; }
    if (mod && k === 'f') { e.preventDefault(); if (document.body.classList.contains('no-pane')) togglePane(); $('searchInput').focus(); $('searchInput').select(); return; }
    if (typing) return;
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && k === 'y') { e.preventDefault(); redo(); }
    else if (mod && k === 'a') { e.preventDefault(); selectAll(); }
    else if (mod && k === 'd') { e.preventDefault(); duplicateSelected(); }
    else if (mod && k === 'i') { e.preventDefault(); addCard(); }
    else if (mod && k === '\\') { e.preventDefault(); swapAxes(); }
    else if (mod && (k === '=' || k === '+')) { e.preventDefault(); setZoom(zoom * 1.2); }
    else if (mod && k === '-') { e.preventDefault(); setZoom(zoom / 1.2); }
    else if (mod && k === '0') { e.preventDefault(); zoomFit(); }
    else if (k === 'delete' || k === 'backspace') {
      if (selectedArrow) { e.preventDefault(); deleteArrow(selectedArrow); }
      else if (selected.size) { e.preventDefault(); deleteSelected(); }
    }
    else if (k === 'escape') {
      closeMenu();
      if (selectedArrow) { selectedArrow = null; renderBoard(); renderPane(); }
      if (selected.size) { selected.clear(); renderSelection(); renderPane(); }
    }
    else if ((k === 'enter' || k === 'f2') && selected.size === 1) { e.preventDefault(); editTitleInline([...selected][0]); }
    else if (ARROW_KEYS[e.key] && !mod) { e.preventDefault(); const [dx, dy] = ARROW_KEYS[e.key]; if (e.altKey) moveSelected(dx, dy); else stepSelection(dx, dy); }
    else if (e.key === '?' && !mod) { e.preventDefault(); shortcutsDialog(); }
  });
  addEventListener('resize', () => { if (fitting) zoomFit(); else applyZoom(); });
  const refit = () => { if (fitting) requestAnimationFrame(zoomFit); };
  // #99: in the pane, Esc puts a text field back to what it held before editing started.
  pane.addEventListener('focusin', e => { if (e.target.matches('input:not([type=checkbox]):not([type=color]),textarea')) e.target.dataset.orig = e.target.value; });
  pane.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.target.dataset.orig === undefined || e.target.type === 'search') return;
    e.preventDefault();
    e.stopPropagation();
    e.target.value = e.target.dataset.orig;
    e.target.blur();
  });

  // ---------- start ----------
  document.documentElement.dataset.theme = localStorage.getItem('board.theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  if (localStorage.getItem('board.pane') === 'off') document.body.classList.add('no-pane');
  syncPaneBtn();
  const savedWidth = localStorage.getItem('board.paneWidth');
  if (savedWidth) document.documentElement.style.setProperty('--pane-w', savedWidth.trim());

  // For tests and debugging in the console.
  window.boardApp = { get doc() { return doc; }, get layout() { return layout; }, get selected() { return [...selected]; }, replaceDoc, undo, redo };

  // Opens the board this tab showed last. The very first time, there is no board yet: the tutorial opens.
  doc = M.blank();
  S.loadLocal().then(async saved => {
    if (!saved) return newBoard(BoardTutorial.create(), 'Tutorial', { tutorial: true });
    try { showBoard(saved); }
    catch (e) {
      await newBoard(M.sample(), 'Sample board');
      alertBox('Your last board could not be loaded', e.message + ' A sample board was opened instead; the other boards are under ≡ → Boards.');
    }
  }).catch(e => alertBox('The browser storage could not be read', e.message));
})();

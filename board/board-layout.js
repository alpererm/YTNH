'use strict';
// Computes box and card rectangles for a view. Pure geometry, no DOM access.
// Units are layout pixels at zoom 1. Box-local positions are offsets from the box's top-left.
const BoardLayout = (() => {
  const M = typeof BoardModel !== 'undefined' ? BoardModel : require('./board-model.js');
  const Q = typeof BoardQuery !== 'undefined' ? BoardQuery : require('./board-query.js');
  const G = { PAD: 14, GAP: 10, CARD_W: 168, SNAP: 8, COL_AXIS_H: 28, COL_HEAD_H: 38, ROW_AXIS_W: 28, ROW_HEAD_W: 132, MAX_PER_ROW: 4 };

  const cardHeight = view => 56 + 20 * view.labels.length;
  const boxKey = (xk, yk) => xk + '\u0001' + yk;
  const overlaps = (a, b, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

  function compute(doc, view) {
    const xp = M.prop(doc, view.x), yp = M.prop(doc, view.y);
    const xKeys = Q.axisKeys(xp, doc.cards), yKeys = Q.axisKeys(yp, doc.cards);
    const visible = Q.visibleCards(doc, view);
    const CW = G.CARD_W, CH = cardHeight(view), { PAD, GAP } = G;
    const manual = view.inBox === 'manual';
    const sortProp = manual ? null : M.prop(doc, view.inBox);
    const positions = manual ? (view.positions[M.positionKey(view)] || {}) : {};
    const totalRoom = view.total && xp && yp ? 14 : 0; // space for the per-box total badge

    const groups = new Map();
    for (const xk of xKeys) for (const yk of yKeys) groups.set(boxKey(xk, yk), []);
    for (const c of visible) groups.get(boxKey(Q.cardKey(xp, c), Q.cardKey(yp, c)))?.push(c);
    if (sortProp) {
      const cmp = Q.compareBy(sortProp), title = doc.properties[0];
      for (const g of groups.values()) g.sort((a, b) => cmp(a, b) || Q.compareBy(title)(a, b));
    }

    // Column width: enough auto slots for the fullest box in the column, and room for placed cards.
    const perCol = xKeys.map(xk => {
      let maxAuto = 0, manualW = 0;
      for (const yk of yKeys) {
        const g = groups.get(boxKey(xk, yk));
        maxAuto = Math.max(maxAuto, g.filter(c => !positions[c.id]).length);
        for (const c of g) if (positions[c.id]) manualW = Math.max(manualW, positions[c.id].dx + CW + PAD);
      }
      const k = Math.min(G.MAX_PER_ROW, Math.max(1, Math.ceil(Math.sqrt(maxAuto))));
      return { k, w: Math.max(PAD * 2 + k * CW + (k - 1) * GAP, manualW) };
    });

    const local = new Map(), boxBottom = new Map();
    xKeys.forEach((xk, xi) => yKeys.forEach(yk => {
      const key = boxKey(xk, yk), g = groups.get(key), k = perCol[xi].k, placed = [];
      for (const c of g) {
        const p = positions[c.id];
        if (!p) continue;
        const r = { x: Math.max(0, p.dx), y: Math.max(0, p.dy), w: CW, h: CH };
        placed.push(r);
        local.set(c.id, { ...r, box: key });
      }
      const fixed = placed.slice();
      let slot = 0;
      for (const c of g) {
        if (positions[c.id]) continue;
        let r;
        do {
          r = { x: PAD + (slot % k) * (CW + GAP), y: PAD + Math.floor(slot / k) * (CH + GAP), w: CW, h: CH };
          slot++;
        } while (fixed.some(f => overlaps(r, f, 2)) && slot < 100000);
        placed.push(r);
        local.set(c.id, { ...r, box: key });
      }
      boxBottom.set(key, placed.reduce((m, r) => Math.max(m, r.y + r.h + PAD + totalRoom), 0));
    }));

    const left = yp ? G.ROW_AXIS_W + G.ROW_HEAD_W : 0;
    const top = xp ? G.COL_AXIS_H + G.COL_HEAD_H : 0;
    const cols = [], rows = [], boxes = new Map(), cards = new Map();
    let x = left;
    xKeys.forEach((key, i) => { cols.push({ key, x, w: perCol[i].w }); x += perCol[i].w; });
    let y = top;
    for (const key of yKeys) {
      const h = Math.max(PAD * 2 + CH + totalRoom, ...xKeys.map(xk => boxBottom.get(boxKey(xk, key))));
      rows.push({ key, y, h });
      y += h;
    }
    for (const col of cols) for (const row of rows) {
      const key = boxKey(col.key, row.key);
      boxes.set(key, { key, xk: col.key, yk: row.key, x: col.x, y: row.y, w: col.w, h: row.h, count: groups.get(key).length });
    }
    for (const [id, r] of local) {
      const b = boxes.get(r.box);
      cards.set(id, { x: b.x + r.x, y: b.y + r.y, w: r.w, h: r.h, box: r.box });
    }
    return { xp, yp, xKeys, yKeys, cols, rows, boxes, cards, left, top, width: x, height: y, cardW: CW, cardH: CH, visible };
  }

  function boxAt(layout, x, y) {
    const col = layout.cols.find(c => x >= c.x && x < c.x + c.w);
    const row = layout.rows.find(r => y >= r.y && y < r.y + r.h);
    return col && row ? layout.boxes.get(boxKey(col.key, row.key)) : null;
  }

  // Snaps a wanted box-local offset to the grid and moves it down until it overlaps no other card.
  function placeInBox(layout, box, dx, dy, ignore = new Set(), taken = []) {
    const snap = v => Math.max(4, Math.round(v / G.SNAP) * G.SNAP);
    const others = taken.slice();
    for (const [id, r] of layout.cards) if (r.box === box.key && !ignore.has(id)) others.push({ x: r.x - box.x, y: r.y - box.y, w: r.w, h: r.h });
    const r = { x: snap(dx), y: snap(dy), w: layout.cardW, h: layout.cardH };
    for (let i = 0; i < 2000 && others.some(o => overlaps(r, o, 2)); i++) r.y += G.SNAP;
    return { dx: r.x, dy: r.y };
  }

  return { G, cardHeight, boxKey, overlaps, compute, boxAt, placeInBox };
})();
if (typeof module !== 'undefined') module.exports = BoardLayout;

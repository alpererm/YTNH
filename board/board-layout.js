'use strict';
// Computes box and card rectangles for a view. Pure geometry, no DOM access.
// Units are layout pixels at zoom 1. Box-local positions are offsets from the box's top-left.
//
// Cards that span several boxes are laid out first:
//  - across columns (one row): in horizontal tracks at the top of that row;
//  - down rows (one column): in vertical lanes at the left of that column.
// Single-box cards then fill each box below its tracks and right of its lanes.
const BoardLayout = (() => {
  const M = typeof BoardModel !== 'undefined' ? BoardModel : require('./board-model.js');
  const Q = typeof BoardQuery !== 'undefined' ? BoardQuery : require('./board-query.js');
  const G = { PAD: 16, GAP: 18, CARD_W: 168, SNAP: 8, COL_AXIS_H: 28, COL_HEAD_H: 38, ROW_AXIS_W: 28, ROW_HEAD_W: 132, MAX_PER_ROW: 4 };

  // Room for the title, one line per shown property, and a line for a calculation result.
  const cardHeight = view => 56 + 20 * view.labels.length + (view.calc ? 18 : 0);
  const boxKey = (xk, yk) => xk + '\u0001' + yk;
  // The part of a card that other cards must not cover (an area card's header; any other card whole).
  const solid = r => r.head ? { x: r.x, y: r.y, w: r.w, h: r.head } : r;
  const overlaps = (a, b, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

  // Puts interval [a, b] in the first track where it overlaps nothing; returns the track index.
  function assignTrack(tracks, a, b) {
    let t = tracks.findIndex(track => track.every(([s, e]) => b < s || a > e));
    if (t < 0) { t = tracks.length; tracks.push([]); }
    tracks[t].push([a, b]);
    return t;
  }

  function compute(doc, view) {
    const xp = Q.axisProp(doc, view.x), yp = Q.axisProp(doc, view.y);
    const xKeys = Q.axisKeys(xp, doc.cards), yKeys = Q.axisKeys(yp, doc.cards);
    const visible = Q.visibleCards(doc, view);
    const stepAxis = [xp, yp].find(p => p && p.type === 'level');
    const CW = G.CARD_W, CH = cardHeight(view), { PAD, GAP } = G;
    const manual = view.inBox === 'manual';
    const sortProp = manual ? null : M.prop(doc, view.inBox);
    const positions = manual ? (view.positions[M.positionKey(view)] || {}) : {};
    const totalRoom = view.total && xp && yp ? 14 : 0; // space for the per-box total badge

    // Sort first so single cards keep the chosen order and spans get stable tracks.
    let ordered = visible;
    if (sortProp) {
      const cmp = Q.compareBy(sortProp), byTitle = Q.compareBy(doc.properties[0]);
      ordered = visible.slice().sort((a, b) => cmp(a, b) || byTitle(a, b));
    } else if (stepAxis) {
      // Steps along arrows: keep the crossing-reducing order inside each step.
      ordered = visible.slice().sort((a, b) => (stepAxis.rank.get(a.id) ?? 1e9) - (stepAxis.rank.get(b.id) ?? 1e9));
    }

    // A card is laid out as one piece per run of neighbouring keys on each axis. Usually that is one
    // piece; tags that are not next to each other make linked copies. The first piece is keyed by the
    // card id, copies by "<card id>@<box key>". Items in `groups`/`spans` are pieces { key, c, span }.
    const groups = new Map(), spans = [], spanOf = new Map(), pieceOf = new Map();
    for (const xk of xKeys) for (const yk of yKeys) groups.set(boxKey(xk, yk), []);
    for (const c of ordered) {
      const xRuns = Q.cardRuns(xp, c, xKeys), yRuns = Q.cardRuns(yp, c, yKeys), copies = xRuns.length * yRuns.length;
      let n = 0;
      for (const [x0, x1] of xRuns) for (const [y0, y1] of yRuns) {
        const key = n === 0 ? c.id : c.id + '@' + boxKey(xKeys[x0], yKeys[y0]);
        const span = { x0, x1, y0, y1 };
        spanOf.set(key, span);
        pieceOf.set(key, { card: c.id, copy: n, copies });
        n++;
        if (x0 === x1 && y0 === y1) groups.get(boxKey(xKeys[x0], yKeys[y0])).push({ key, c, span });
        else spans.push({ key, c, span });
      }
    }

    const rowTracks = yKeys.map(() => []), colLanes = xKeys.map(() => []);
    const across = spans.filter(s => s.span.x0 !== s.span.x1).sort((a, b) => a.span.x0 - b.span.x0 || (b.span.x1 - b.span.x0) - (a.span.x1 - a.span.x0));
    const down = spans.filter(s => s.span.x0 === s.span.x1).sort((a, b) => a.span.y0 - b.span.y0 || (b.span.y1 - b.span.y0) - (a.span.y1 - a.span.y0));
    for (const s of across) s.track = assignTrack(rowTracks[s.span.y0], s.span.x0, s.span.x1);
    for (const s of down) s.lane = assignTrack(colLanes[s.span.x0], s.span.y0, s.span.y1);
    // Space reserved in each box only where tracks/lanes actually pass through it.
    const tracksIn = xKeys.map(() => yKeys.map(() => 0)), lanesIn = xKeys.map(() => yKeys.map(() => 0));
    for (const s of across) for (let xi = s.span.x0; xi <= s.span.x1; xi++) tracksIn[xi][s.span.y0] = Math.max(tracksIn[xi][s.span.y0], s.track + 1);
    for (const s of down) for (let yi = s.span.y0; yi <= s.span.y1; yi++) lanesIn[s.span.x0][yi] = Math.max(lanesIn[s.span.x0][yi], s.lane + 1);
    const topRes = (xi, yi) => tracksIn[xi][yi] * (CH + GAP);
    const leftRes = (xi, yi) => lanesIn[xi][yi] * (CW + GAP);
    // Where single cards may start inside a box.
    const minX = (xi, yi) => leftRes(xi, yi) ? PAD + leftRes(xi, yi) : 0;
    const minY = (xi, yi) => topRes(xi, yi) ? PAD + topRes(xi, yi) : 0;

    // Column width: enough auto slots for the fullest box in the column, and room for placed cards.
    const perCol = xKeys.map((xk, xi) => {
      let maxAuto = 0, manualW = 0, lanes = 0;
      yKeys.forEach((yk, yi) => {
        const g = groups.get(boxKey(xk, yk));
        lanes = Math.max(lanes, leftRes(xi, yi));
        maxAuto = Math.max(maxAuto, g.filter(c => !positions[c.key]).length);
        for (const c of g) if (positions[c.key]) manualW = Math.max(manualW, Math.max(positions[c.key].dx, minX(xi, yi)) + CW + PAD);
      });
      const k = Math.min(G.MAX_PER_ROW, Math.max(1, Math.ceil(Math.sqrt(maxAuto))));
      return { k, w: Math.max(PAD * 2 + lanes + k * CW + (k - 1) * GAP, manualW) };
    });

    const local = new Map(), boxBottom = new Map();
    xKeys.forEach((xk, xi) => yKeys.forEach((yk, yi) => {
      const key = boxKey(xk, yk), g = groups.get(key), k = perCol[xi].k, placed = [];
      const ox = PAD + leftRes(xi, yi), oy = PAD + topRes(xi, yi);
      for (const c of g) {
        const p = positions[c.key];
        if (!p) continue;
        const r = { x: Math.max(minX(xi, yi), p.dx), y: Math.max(minY(xi, yi), p.dy), w: CW, h: CH };
        placed.push(r);
        local.set(c.key, { ...r, box: key });
      }
      const fixed = placed.slice();
      let slot = 0;
      for (const c of g) {
        if (positions[c.key]) continue;
        let r;
        do {
          r = { x: ox + (slot % k) * (CW + GAP), y: oy + Math.floor(slot / k) * (CH + GAP), w: CW, h: CH };
          slot++;
        } while (fixed.some(f => overlaps(r, f, 2)) && slot < 100000);
        placed.push(r);
        local.set(c.key, { ...r, box: key });
      }
      boxBottom.set(key, placed.reduce((m, r) => Math.max(m, r.y + r.h + PAD + totalRoom), 0));
    }));

    const left = yp ? G.ROW_AXIS_W + G.ROW_HEAD_W : 0;
    const top = xp ? G.COL_AXIS_H + G.COL_HEAD_H : 0;
    const cols = [], rows = [], boxes = new Map(), cards = new Map();
    let x = left;
    xKeys.forEach((key, i) => { cols.push({ key, x, w: perCol[i].w }); x += perCol[i].w; });
    let y = top;
    yKeys.forEach((key, yi) => {
      // Boxes with tracks keep a strip below them where a card can be double-clicked into the box.
      const tracks = Math.max(...xKeys.map((xk, xi) => topRes(xi, yi)));
      const h = Math.max(PAD * 2 + CH + totalRoom, tracks ? PAD * 2 + tracks + 28 + totalRoom : 0,
        ...xKeys.map(xk => boxBottom.get(boxKey(xk, key))));
      rows.push({ key, y, h });
      y += h;
    });
    // Lanes need their rows tall enough to hold a card.
    for (const s of down) {
      const { x0, y0, y1 } = s.span;
      const have = rows[y1].y + rows[y1].h - (rows[y0].y + PAD + topRes(x0, y0)) - PAD - totalRoom;
      if (have < CH) {
        const extra = CH - have;
        rows[y1].h += extra;
        for (let i = y1 + 1; i < rows.length; i++) rows[i].y += extra;
        y += extra;
      }
    }
    for (const col of cols) for (const row of rows) {
      const key = boxKey(col.key, row.key);
      boxes.set(key, { key, xk: col.key, yk: row.key, x: col.x, y: row.y, w: col.w, h: row.h, count: groups.get(key).length });
    }
    for (const [id, r] of local) {
      const b = boxes.get(r.box);
      cards.set(id, { x: b.x + r.x, y: b.y + r.y, w: r.w, h: r.h, box: r.box, span: spanOf.get(id), ...pieceOf.get(id) });
    }
    for (const s of across) {
      const { x0, x1, y0, y1 } = s.span;
      const rx = cols[x0].x + PAD + leftRes(x0, y0), rr = cols[x1].x + cols[x1].w - PAD;
      const ry = rows[y0].y + PAD + s.track * (CH + GAP);
      const rect = { x: rx, y: ry, w: rr - rx, h: CH, box: boxKey(xKeys[x0], yKeys[y0]), span: s.span, ...pieceOf.get(s.key) };
      // Spanning rows too: the solid header stays in the first row's track and a tinted area reaches down
      // to the last row. Cards in the covered boxes are drawn on top of that area.
      if (y1 !== y0) Object.assign(rect, { h: rows[y1].y + rows[y1].h - PAD - totalRoom - ry, head: CH });
      cards.set(s.key, rect);
    }
    for (const s of down) {
      const { x0, y0, y1 } = s.span;
      const ry = rows[y0].y + PAD + topRes(x0, y0), rb = rows[y1].y + rows[y1].h - PAD - totalRoom;
      cards.set(s.key, { x: cols[x0].x + PAD + s.lane * (CW + GAP), y: ry, w: CW, h: rb - ry, box: boxKey(xKeys[x0], yKeys[y0]), span: s.span, ...pieceOf.get(s.key) });
    }
    return { xp, yp, xKeys, yKeys, cols, rows, boxes, cards, left, top, width: x, height: y, cardW: CW, cardH: CH, visible, topRes, leftRes };
    // topRes(xi, yi) / leftRes(xi, yi): space taken by tracks/lanes at the top/left of a box.
  }

  const indexAt = (list, pos, start, size) => {
    if (!list.length) return 0;
    const i = list.findIndex(it => pos < it[start] + it[size]);
    return i < 0 ? list.length - 1 : i;
  };
  const colIndexAt = (layout, x) => indexAt(layout.cols, x, 'x', 'w');
  const rowIndexAt = (layout, y) => indexAt(layout.rows, y, 'y', 'h');

  function boxAt(layout, x, y) {
    const col = layout.cols.find(c => x >= c.x && x < c.x + c.w);
    const row = layout.rows.find(r => y >= r.y && y < r.y + r.h);
    return col && row ? layout.boxes.get(boxKey(col.key, row.key)) : null;
  }

  // Snaps a wanted box-local offset to the grid and moves it down until it overlaps no other card.
  function placeInBox(layout, box, dx, dy, ignore = new Set(), taken = []) {
    const snap = v => Math.max(4, Math.round(v / G.SNAP) * G.SNAP);
    const others = taken.slice();
    for (const [id, r] of layout.cards) {
      if (ignore.has(id)) continue;
      const s = solid(r), local = { x: s.x - box.x, y: s.y - box.y, w: s.w, h: s.h };
      if (r.box === box.key || overlaps(local, { x: 0, y: 0, w: box.w, h: box.h })) others.push(local);
    }
    const r = { x: snap(dx), y: snap(dy), w: layout.cardW, h: layout.cardH };
    for (let i = 0; i < 2000 && others.some(o => overlaps(r, o, 2)); i++) r.y += G.SNAP;
    return { dx: r.x, dy: r.y };
  }

  return { G, cardHeight, boxKey, solid, overlaps, compute, boxAt, colIndexAt, rowIndexAt, placeInBox };
})();
if (typeof module !== 'undefined') module.exports = BoardLayout;

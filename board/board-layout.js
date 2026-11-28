'use strict';
// Computes box and card rectangles for a view. Pure geometry, no DOM access.
// Units are layout pixels at zoom 1.
//
// Every box has a grid of slots (#74): cards always sit exactly in a slot, never on top of each other
// (#75). In Manual mode a card remembers its slot ({ c, r }); otherwise cards fill slots in order.
//
// Cards that span several boxes are laid out first:
//  - across columns (one row): in horizontal tracks at the top of that row;
//  - down rows (one column): in vertical lanes at the left of that column;
//  - across columns and rows: one track per row, as linked copies (#75).
// Spans run from the middle of the first cell to the middle of the last (#82). The slot grid of each box
// starts below its tracks and right of its lanes.
const BoardLayout = (() => {
  const M = typeof BoardModel !== 'undefined' ? BoardModel : require('./board-model.js');
  const Q = typeof BoardQuery !== 'undefined' ? BoardQuery : require('./board-query.js');
  const G = { PAD: 16, GAP: 18, CARD_W: 168, COL_AXIS_H: 28, COL_HEAD_H: 38, ROW_AXIS_W: 28, ROW_HEAD_W: 132, MAX_PER_ROW: 4 };

  // Room for the title, one line per shown property, and a line for a calculation result.
  const cardHeight = view => 56 + 20 * view.labels.length + (view.calc ? 18 : 0);
  // Header sizes of a view (#83): the property name bars and the value headers can be resized.
  const headerSizes = view => ({
    colAxisH: view.headers?.colAxisH ?? G.COL_AXIS_H, colHeadH: view.headers?.colHeadH ?? G.COL_HEAD_H,
    rowAxisW: view.headers?.rowAxisW ?? G.ROW_AXIS_W, rowHeadW: view.headers?.rowHeadW ?? G.ROW_HEAD_W
  });
  const boxKey = (xk, yk) => xk + '\u0001' + yk;
  const slotKey = (c, r) => c + ',' + r;
  const solid = r => r; // kept for callers: every card is solid now (no tinted areas)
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
    const CW = G.CARD_W, CH = cardHeight(view), { PAD, GAP } = G, SW = CW + GAP, SH = CH + GAP;
    const manual = view.inBox === 'manual';
    const sortProp = manual ? null : M.prop(doc, view.inBox);
    const positions = manual ? (view.positions[M.positionKey(view)] || {}) : {};
    const totalRoom = view.total && xp && yp ? 14 : 0; // space for the per-box total badge
    const hdr = headerSizes(view);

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
    // piece; tags that are not next to each other, and spans over both columns and rows (one piece per
    // row), make linked copies. The first piece is keyed by the card id, copies by "<card id>@<box key>".
    const groups = new Map(), spans = [], spanOf = new Map(), pieceOf = new Map();
    for (const xk of xKeys) for (const yk of yKeys) groups.set(boxKey(xk, yk), []);
    for (const c of ordered) {
      const xRuns = Q.cardRuns(xp, c, xKeys), yRuns = Q.cardRuns(yp, c, yKeys);
      const parts = [];
      for (const [x0, x1] of xRuns) for (const [y0, y1] of yRuns) {
        if (x0 !== x1 && y0 !== y1) for (let yi = y0; yi <= y1; yi++) parts.push({ x0, x1, y0: yi, y1: yi, rows: [y0, y1] });
        else parts.push({ x0, x1, y0, y1 });
      }
      parts.forEach((span, n) => {
        const key = n === 0 ? c.id : c.id + '@' + boxKey(xKeys[span.x0], yKeys[span.y0]);
        spanOf.set(key, span);
        pieceOf.set(key, { card: c.id, copy: n, copies: parts.length });
        if (span.x0 === span.x1 && span.y0 === span.y1) groups.get(boxKey(xKeys[span.x0], yKeys[span.y0])).push({ key, c, span });
        else spans.push({ key, c, span });
      });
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
    const topRes = (xi, yi) => tracksIn[xi][yi] * SH;
    const leftRes = (xi, yi) => lanesIn[xi][yi] * SW;

    // A remembered slot; older saves stored pixel offsets ({ dx, dy }), which become the nearest slot.
    const slotOf = (key, xi, yi) => {
      const p = positions[key];
      if (!p) return null;
      if (Number.isInteger(p.c) && Number.isInteger(p.r)) return { c: Math.max(0, p.c), r: Math.max(0, p.r) };
      if (typeof p.dx === 'number') return { c: Math.max(0, Math.round((p.dx - PAD - leftRes(xi, yi)) / SW)), r: Math.max(0, Math.round((p.dy - PAD - topRes(xi, yi)) / SH)) };
      return null;
    };

    // Slots per box: remembered slots first (a taken slot moves a card to the next free one), then the
    // other cards fill the free slots in reading order, `k` slots per line.
    const slotsPerLine = xKeys.map((xk, xi) => {
      let most = 0;
      yKeys.forEach((yk, yi) => { most = Math.max(most, groups.get(boxKey(xk, yk)).filter(c => !slotOf(c.key, xi, yi)).length); });
      return Math.min(G.MAX_PER_ROW, Math.max(1, Math.ceil(Math.sqrt(most))));
    });
    const boxSlots = new Map(); // box key -> { taken: Map(slotKey -> piece key), at: Map(piece key -> slot), cols, rows }
    xKeys.forEach((xk, xi) => yKeys.forEach((yk, yi) => {
      const key = boxKey(xk, yk), g = groups.get(key), k = slotsPerLine[xi];
      const taken = new Map(), at = new Map();
      const free = (c, r) => !taken.has(slotKey(c, r));
      const take = (piece, c, r) => { taken.set(slotKey(c, r), piece); at.set(piece, { c, r }); };
      for (const p of g) {
        const want = slotOf(p.key, xi, yi);
        if (!want) continue;
        let { c, r } = want;
        while (!free(c, r)) { c++; if (c >= Math.max(k, want.c + 1)) { c = 0; r++; } }
        take(p.key, c, r);
      }
      let n = 0;
      for (const p of g) {
        if (at.has(p.key)) continue;
        while (!free(n % k, Math.floor(n / k))) n++;
        take(p.key, n % k, Math.floor(n / k));
      }
      const slots = [...at.values()];
      boxSlots.set(key, { taken, at, cols: Math.max(k, ...slots.map(s => s.c + 1)), rows: Math.max(0, ...slots.map(s => s.r + 1)) });
    }));

    // Column widths and row heights hold every box's slots plus its lanes/tracks.
    const colW = xKeys.map((xk, xi) => Math.max(...yKeys.map((yk, yi) => {
      const s = boxSlots.get(boxKey(xk, yk));
      return PAD * 2 + leftRes(xi, yi) + s.cols * CW + (s.cols - 1) * GAP;
    })));
    const rowH = yKeys.map((yk, yi) => Math.max(PAD * 2 + CH + totalRoom, ...xKeys.map((xk, xi) => {
      const s = boxSlots.get(boxKey(xk, yk)), t = topRes(xi, yi);
      // Boxes with tracks keep a strip below them where a card can be double-clicked into the box.
      return s.rows ? PAD * 2 + t + s.rows * CH + (s.rows - 1) * GAP + totalRoom : t ? PAD * 2 + t + 28 + totalRoom : 0;
    })));

    const left = yp ? hdr.rowAxisW + hdr.rowHeadW : 0;
    const top = xp ? hdr.colAxisH + hdr.colHeadH : 0;
    const cols = [], rows = [], boxes = new Map(), cards = new Map();
    let x = left;
    xKeys.forEach((key, i) => { cols.push({ key, x, w: colW[i] }); x += colW[i]; });
    let y = top;
    yKeys.forEach((key, i) => { rows.push({ key, y, h: rowH[i] }); y += rowH[i]; });
    // Lanes need their rows tall enough to hold a card between the middles of their first and last row.
    for (const s of down) {
      const { y0, y1 } = s.span;
      const have = (rows[y1].y + rows[y1].h / 2) - (rows[y0].y + rows[y0].h / 2);
      if (have < CH) {
        const extra = Math.ceil(CH - have) * 2;
        rows[y1].h += extra;
        for (let i = y1 + 1; i < rows.length; i++) rows[i].y += extra;
        y += extra;
      }
    }
    xKeys.forEach((xk, xi) => yKeys.forEach((yk, yi) => {
      const key = boxKey(xk, yk), col = cols[xi], row = rows[yi], s = boxSlots.get(key);
      const ox = PAD + leftRes(xi, yi), oy = PAD + topRes(xi, yi);
      boxes.set(key, { key, xk, yk, x: col.x, y: row.y, w: col.w, h: row.h, count: groups.get(key).length, ox, oy, slots: s.taken });
      for (const [piece, slot] of s.at) {
        cards.set(piece, { x: col.x + ox + slot.c * SW, y: row.y + oy + slot.r * SH, w: CW, h: CH, box: key, slot, span: spanOf.get(piece), ...pieceOf.get(piece) });
      }
    }));
    // #82: spans run from the middle of their first cell to the middle of their last one.
    const midX = i => cols[i].x + cols[i].w / 2, midY = i => rows[i].y + rows[i].h / 2;
    for (const s of across) {
      const { x0, x1, y0 } = s.span;
      const rx = Math.min(midX(x0), midX(x1) - CW), w = Math.max(CW, midX(x1) - midX(x0));
      cards.set(s.key, { x: rx, y: rows[y0].y + PAD + s.track * SH, w, h: CH, box: boxKey(xKeys[x0], yKeys[y0]), span: s.span, ...pieceOf.get(s.key) });
    }
    for (const s of down) {
      const { x0, y0, y1 } = s.span;
      const ry = midY(y0) - CH / 2, rb = Math.max(ry + CH, midY(y1) + CH / 2);
      cards.set(s.key, { x: cols[x0].x + PAD + s.lane * SW, y: ry, w: CW, h: rb - ry, box: boxKey(xKeys[x0], yKeys[y0]), span: s.span, ...pieceOf.get(s.key) });
    }
    // topRes(xi, yi) / leftRes(xi, yi): space taken by tracks/lanes at the top/left of a box.
    return { xp, yp, xKeys, yKeys, cols, rows, boxes, cards, left, top, width: x, height: y, cardW: CW, cardH: CH, visible, topRes, leftRes, hdr };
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

  // The slot for a card whose top-left corner is dropped at (x, y): the nearest slot that is free, not
  // counting the pieces being moved and counting slots already given to others in the same drop.
  function slotFor(layout, box, x, y, moving = new Set(), taken = new Set()) {
    const SW = layout.cardW + G.GAP, SH = layout.cardH + G.GAP;
    const want = { c: Math.max(0, Math.round((x - box.x - box.ox) / SW)), r: Math.max(0, Math.round((y - box.y - box.oy) / SH)) };
    const busy = (c, r) => taken.has(slotKey(c, r)) || (box.slots.has(slotKey(c, r)) && !moving.has(box.slots.get(slotKey(c, r))));
    let best = null;
    for (let radius = 0; !best && radius < 200; radius++) {
      for (let r = want.r - radius; r <= want.r + radius; r++) for (let c = want.c - radius; c <= want.c + radius; c++) {
        if (c < 0 || r < 0 || Math.max(Math.abs(c - want.c), Math.abs(r - want.r)) !== radius || busy(c, r)) continue;
        const d = Math.hypot(c - want.c, r - want.r);
        if (!best || d < best.d) best = { c, r, d };
      }
    }
    taken.add(slotKey(best.c, best.r));
    return { c: best.c, r: best.r };
  }

  return { G, cardHeight, headerSizes, boxKey, slotKey, solid, overlaps, compute, boxAt, colIndexAt, rowIndexAt, slotFor };
})();
if (typeof module !== 'undefined') module.exports = BoardLayout;

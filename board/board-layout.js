'use strict';
// Computes box and card rectangles for a view. Pure geometry, no DOM access.
// Units are layout pixels at zoom 1.
//
// The board is one grid of equal cells. Every value column has the same number of cell columns all the
// way down, and every value row the same number of cell rows all the way across, so cards line up across
// boxes. Every card takes whole cells and no cell is used twice, so cards never overlap.
//
//  - A card in one box takes one cell (its remembered slot in Manual mode, else the next free one).
//  - A card stretched across columns takes one cell row: the last cell column of its first box, every
//    cell of the boxes in between, the first cell column of its last box.
//  - A card stretched down rows takes one cell column ("lane"): the bottom row of its first box, every
//    row of the boxes in between, the top row of its last box.
//  - A card stretched both ways takes the rectangle combining the two.
// Stretched cards are drawn from the centre of their first cell to the centre of their last, so they sit
// across the box borders and leave the outer halves free. Bigger stretched cards are placed first. One that
// cannot get its cells (it would cross a bigger stretched card, or leave a box with cards no free cell
// column) is shown once, as a normal card, with a frame around the boxes it covers.
const BoardLayout = (() => {
  const M = typeof BoardModel !== 'undefined' ? BoardModel : require('./board-model.js');
  const Q = typeof BoardQuery !== 'undefined' ? BoardQuery : require('./board-query.js');
  const G = { PAD: 24, GAP: 44, CARD_W: 168, COL_AXIS_H: 28, COL_HEAD_H: 38, ROW_AXIS_W: 28, ROW_HEAD_W: 132, MAX_PER_ROW: 4 };

  // Room for the title, one line per shown property, and a line for a calculation result.
  // #115: text sizes of a view (px): property names on the axes, column and row values, card titles and
  // the values on cards. Missing ones use these defaults.
  const FONTS = { axis: 12, head: 13, title: 13, field: 11 };
  const fonts = view => ({ ...FONTS, ...(view.fonts || {}) });
  // A card fits two title lines and one line per shown value; compact cards show their title on one line.
  // (At the default sizes: 56 px, plus 20 px per value.)
  // `fieldLines`: lines per shown value (#139: long values wrap); a hidden title has 0 lines (#136).
  const cardHeight = (view, titleLines = 2, fieldLines = view.labels.map(() => 1)) => {
    const f = fonts(view), calc = view.calc ? 18 : 0;
    if (view.cardSize === 'compact') return Math.round(17 + 1.3 * f.title) + calc;
    const top = titleLines ? 22 + 1.3 * titleLines * f.title : 14;
    return Math.round(top) + fieldLines.reduce((n, l) => n + l * Math.round(1.64 * f.field) + 2, 0) + calc;
  };
  // The properties a card shows under its title: the view's choice, or all of them for card size "Full" (#138).
  const shownLabels = (doc, view) => view.cardSize === 'compact' ? []
    : view.cardSize === 'all' ? doc.properties.slice(1) : view.labels.map(id => doc.properties.find(p => p.id === id)).filter(Boolean);
  const titleShown = view => !view.hideTitle || view.cardSize === 'compact';
  // Words of `text` wrapped into lines of `perLine` characters: the number of lines.
  function wrapCount(text, perLine) {
    let lines = 1, used = 0;
    for (const word of String(text).split(/\s+/).filter(Boolean)) {
      if (word.length > perLine) { lines += (used ? 1 : 0) + Math.ceil(word.length / perLine) - 1; used = word.length % perLine || perLine; continue; }
      if (used && used + 1 + word.length > perLine) { lines++; used = word.length; } else used = used ? used + 1 + word.length : word.length;
    }
    return lines;
  }
  // The text a value shows on a card.
  function valueText(p, v) {
    if (p.type === 'checkbox') return v ? '✓' : '—';
    if (M.isEmpty(v)) return '—';
    if (p.type === 'tags') return v.join(', ');
    return Q.display(p, v);
  }
  // #139: lines each shown value needs on a card (name and value wrap together), the most any card needs;
  // an estimate from the text length, a little generous so nothing is cut off. At most 8 per value.
  function fieldLines(doc, view, labels, cards) {
    const size = fonts(view).field, perLine = Math.max(6, Math.floor((G.CARD_W - 22) / (0.6 * size)));
    return labels.map(p => {
      if (p.type === 'number' && p.per) return 1;
      let most = 1;
      for (const c of cards) most = Math.max(most, Math.min(8, wrapCount(p.name + ' ' + valueText(p, c.values[p.id]), perLine)));
      return most;
    });
  }
  // #133 "Complete title": how many lines the longest title needs on a card (an estimate from the text
  // length, a little generous so the title is never cut off), at least 2 and at most 12.
  function titleLines(doc, view, cards) {
    if (!titleShown(view)) return 0;
    if (view.cardSize !== 'full' && view.cardSize !== 'all') return 2;
    const size = fonts(view).title, titleId = doc.properties[0].id;
    let most = 2;
    for (const c of cards) {
      const room = G.CARD_W - 22 - (c.image ? 44 : 0), perLine = Math.max(4, Math.floor(room / (0.6 * size)));
      let lines = 1, used = 0;
      for (const word of String(c.values[titleId] || '').split(/\s+/).filter(Boolean)) {
        const w = Math.min(word.length, perLine);
        if (used && used + 1 + w > perLine) { lines += Math.ceil(word.length / perLine); used = word.length % perLine || perLine; }
        else { if (!used && word.length > perLine) lines += Math.ceil(word.length / perLine) - 1; used = used ? used + 1 + w : w; }
      }
      most = Math.max(most, Math.min(12, lines));
    }
    return most;
  }
  // Header sizes of a view: the property name bars and the value headers can be resized.
  // #105: any of the four can be hidden (size 0): headers.hidden = { xName, xValues, yName, yValues }.
  const headerSizes = view => {
    const hide = view.headers?.hidden || {}, f = fonts(view);
    // Headers that were not resized grow with their text size.
    const ax = Math.max(1, f.axis / FONTS.axis), hd = Math.max(1, f.head / FONTS.head);
    return {
      colAxisH: hide.xName ? 0 : view.headers?.colAxisH ?? Math.round(G.COL_AXIS_H * ax), colHeadH: hide.xValues ? 0 : view.headers?.colHeadH ?? Math.round(G.COL_HEAD_H * hd),
      rowAxisW: hide.yName ? 0 : view.headers?.rowAxisW ?? Math.round(G.ROW_AXIS_W * ax), rowHeadW: hide.yValues ? 0 : view.headers?.rowHeadW ?? Math.round(G.ROW_HEAD_W * hd)
    };
  };
  const boxKey = (xk, yk) => xk + '\u0001' + yk;
  const slotKey = (c, r) => c + ',' + r;
  const solid = r => r; // every card is a plain rectangle
  const overlaps = (a, b, gap = 0) => a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;

  // Puts interval [a, b] in the first track where it overlaps nothing; returns the track index.
  function assignTrack(tracks, a, b) {
    let t = tracks.findIndex(track => track.every(([s, e]) => b < s || a > e));
    if (t < 0) { t = tracks.length; tracks.push([]); }
    tracks[t].push([a, b]);
    return t;
  }

  function compute(doc, view, extraCols = new Map(), depth = 0, forceFrame = new Set()) {
    const xp = Q.axisProp(doc, view.x), yp = Q.axisProp(doc, view.y);
    const visible = Q.visibleCards(doc, view);
    // Columns or rows without a shown card can be hidden (a view setting).
    let xKeys = Q.axisKeys(xp, doc.cards), yKeys = Q.axisKeys(yp, doc.cards);
    if (view.hideEmpty?.x) xKeys = Q.usedKeys(xp, xKeys, visible);
    if (view.hideEmpty?.y) yKeys = Q.usedKeys(yp, yKeys, visible);
    const NX = xKeys.length, NY = yKeys.length;
    const stepAxis = [xp, yp].find(p => p && p.type === 'level');
    const lines = titleLines(doc, view, visible), labels = shownLabels(doc, view), fLines = fieldLines(doc, view, labels, visible);
    const CW = G.CARD_W, CH = cardHeight(view, lines, fLines), { PAD, GAP } = G, SW = CW + GAP, SH = CH + GAP;
    const manual = view.inBox === 'manual';
    const sortProp = manual ? null : M.prop(doc, view.inBox);
    const positions = manual ? (view.positions[M.positionKey(view)] || {}) : {};
    const totalRoom = view.total && xp && yp ? 14 : 0; // space for the per-box total badge
    const hdr = headerSizes(view);

    // Sort first so single cards keep the chosen order and spans get stable places.
    let ordered = visible;
    if (sortProp) {
      const cmp = Q.compareBy(sortProp), byTitle = Q.compareBy(doc.properties[0]);
      ordered = visible.slice().sort((a, b) => cmp(a, b) || byTitle(a, b));
    } else if (stepAxis) {
      ordered = visible.slice().sort((a, b) => (stepAxis.rank.get(a.id) ?? 1e9) - (stepAxis.rank.get(b.id) ?? 1e9));
    }

    // ---- Pieces: one per run of neighbouring keys on each axis (tags that are apart make copies). ----
    const singles = [], across = [], down = [], rects = [];
    const pieceCard = new Map();
    for (const c of ordered) {
      const xRuns = Q.cardRuns(xp, c, xKeys), yRuns = Q.cardRuns(yp, c, yKeys);
      for (const [x0, x1] of xRuns) for (const [y0, y1] of yRuns) {
        const p = { c, span: { x0, x1, y0, y1 } };
        if (x0 === x1 && y0 === y1) singles.push(p);
        else if (y0 === y1) across.push(p);
        else if (x0 === x1) down.push(p);
        else rects.push(p);
      }
    }
    // Keys: the card's first piece is the card id, the others "<card id>@<box key>".
    const keyed = new Set();
    const keyFor = (c, xi, yi) => {
      if (!keyed.has(c.id)) { keyed.add(c.id); return c.id; }
      return c.id + '@' + boxKey(xKeys[xi], yKeys[yi]);
    };

    // ---- Cell columns per value column: enough for its fullest box, its lanes and remembered slots. ----
    const inBox = (xi, yi) => singles.filter(p => (p.at ? p.at.xi : p.span.x0) === xi && (p.at ? p.at.yi : p.span.y0) === yi);
    const rawSlot = p => {
      const pos = positions[p.key ?? p.c.id];
      if (!pos) return null;
      if (Number.isInteger(pos.c) && Number.isInteger(pos.r)) return { c: Math.max(0, pos.c), r: Math.max(0, pos.r) };
      if (typeof pos.dx === 'number') return { c: Math.max(0, Math.round((pos.dx - PAD) / SW)), r: Math.max(0, Math.round((pos.dy - PAD) / SH)) };
      return null;
    };
    // #128: remembered slots are packed per box: the cell columns and lines its cards use are numbered in
    // order without gaps, so a card that moved away leaves no empty cells behind (the order is kept).
    const slotOf = p => {
      const raw = rawSlot(p);
      if (!raw) return null;
      const xi = p.at ? p.at.xi : p.span.x0, yi = p.at ? p.at.yi : p.span.y0;
      const used = inBox(xi, yi).map(rawSlot).filter(Boolean);
      const cols = [...new Set(used.map(u => u.c))].sort((a, b) => a - b), rows = [...new Set(used.map(u => u.r))].sort((a, b) => a - b);
      return { c: cols.indexOf(raw.c), r: rows.indexOf(raw.r) };
    };
    const k = xKeys.map((xk, xi) => {
      let most = 0, wide = 1;
      for (let yi = 0; yi < NY; yi++) {
        const g = inBox(xi, yi);
        most = Math.max(most, g.length);
        for (const p of g) { const s = slotOf(p); if (s) wide = Math.max(wide, s.c + 1); }
      }
      return Math.max(wide, Math.min(G.MAX_PER_ROW, Math.max(1, Math.ceil(Math.sqrt(most))))) + (extraCols.get(xi) || 0);
    });

    // A stretched card's remembered spot in its boxes: { lane } (stretched down rows: its cell column) or
    // { row } (stretched across columns: its cell row). Kept with the boxes it covered when it was placed
    // ("first|last"), so it is ignored once its range changes.
    const spanSig = sp => boxKey(xKeys[sp.x0], yKeys[sp.y0]) + '|' + boxKey(xKeys[sp.x1], yKeys[sp.y1]);
    const prefOf = p => {
      for (const key of [p.c.id, p.c.id + '@' + boxKey(xKeys[p.span.x0], yKeys[p.span.y0])]) {
        const pos = positions[key];
        if (pos && pos.span === spanSig(p.span)) return pos;
      }
      return null;
    };

    // ---- Lanes for cards stretched down rows: one cell column each, per value column. ----
    // A lane runs from the bottom row of its first box (half-step 2*y0+1) to the top row of its last (2*y1).
    const laneTracks = xKeys.map(() => []);
    // Cards with a remembered lane take it first (when it is free), the others the first free lane.
    const wantsLane = p => Number.isInteger(prefOf(p)?.lane) && prefOf(p).lane >= 0 && prefOf(p).lane < 40;
    for (const p of down.filter(wantsLane).sort((a, b) => a.span.y0 - b.span.y0)) {
      const tracks = laneTracks[p.span.x0], c = prefOf(p).lane, a = 2 * p.span.y0 + 1, b = 2 * p.span.y1;
      while (tracks.length <= c) tracks.push([]);
      if (tracks[c].every(([s0, e0]) => b < s0 || a > e0)) { tracks[c].push([a, b]); p.lane = c; }
    }
    for (const p of down.filter(p => p.lane === undefined).sort((a, b) => a.span.y0 - b.span.y0 || (b.span.y1 - a.span.y1))) {
      p.lane = assignTrack(laneTracks[p.span.x0], 2 * p.span.y0 + 1, 2 * p.span.y1);
    }
    // #128: no empty lanes (a remembered lane past the others is moved up next to them).
    laneTracks.forEach((tracks, xi) => {
      const keep = tracks.map((t, i) => t.length ? i : -1).filter(i => i >= 0);
      if (keep.length === tracks.length) return;
      for (const p of down) if (p.span.x0 === xi) p.lane = keep.indexOf(p.lane);
      laneTracks[xi] = keep.map(i => tracks[i]);
    });
    // A column with lanes keeps at least one cell column free for its own cards.
    laneTracks.forEach((lanes, xi) => {
      if (!lanes.length) return;
      const cardsHere = singles.some(p => p.span.x0 === xi);
      k[xi] = Math.max(k[xi], lanes.length + (cardsHere ? 1 : 0));
    });

    // ---- Occupancy per box: concrete cells, whole columns, and cells in the box's bottom row. ----
    const occ = new Map();
    for (let xi = 0; xi < NX; xi++) for (let yi = 0; yi < NY; yi++) occ.set(xi + ',' + yi, { cells: new Map(), full: new Map(), bottom: new Map() });
    const O = (xi, yi) => occ.get(xi + ',' + yi);
    const allCols = xi => Array.from({ length: k[xi] }, (_, i) => i);
    // Cell columns a horizontal stretch uses in box column xi: the last of the first box, all of the
    // ones in between, the first of the last box.
    const spanCols = (xi, x0, x1) => xi === x0 ? [k[xi] - 1] : xi === x1 ? [0] : allCols(xi);
    const hasSingles = (xi, yi) => inBox(xi, yi).length > 0;

    // Claims: a list of { xi, yi, kind: 'cell' | 'full' | 'bottom', c, r }. Applied only if all are free.
    function free(cl) {
      const o = O(cl.xi, cl.yi);
      if (o.full.has(cl.c)) return false;
      if (cl.kind === 'full') return ![...o.cells.keys()].some(s => +s.split(',')[0] === cl.c) && !o.bottom.has(cl.c);
      if (cl.kind === 'bottom') return !o.bottom.has(cl.c);
      return !o.cells.has(slotKey(cl.c, cl.r));
    }
    function claim(list, key) {
      if (!list.every(free)) return false;
      // A box with cards of its own must keep at least one cell column that is not taken whole.
      const fullAfter = new Map();
      for (const cl of list) if (cl.kind === 'full') {
        const id = cl.xi + ',' + cl.yi;
        if (!fullAfter.has(id)) fullAfter.set(id, new Set(O(cl.xi, cl.yi).full.keys()));
        fullAfter.get(id).add(cl.c);
      }
      for (const [id, cs] of fullAfter) {
        const [xi, yi] = id.split(',').map(Number);
        if (cs.size >= k[xi] && hasSingles(xi, yi)) return false;
      }
      for (const cl of list) {
        const o = O(cl.xi, cl.yi);
        if (cl.kind === 'full') o.full.set(cl.c, key); else if (cl.kind === 'bottom') o.bottom.set(cl.c, key); else o.cells.set(slotKey(cl.c, cl.r), key);
      }
      return true;
    }

    const placed = []; // { key, c, span, kind, ... }
    const framed = [];  // stretched cards shown once with a frame around the boxes they cover
    const buried = new Set(), yieldTo = new Set();
    // Stretched down rows: the bottom row of the first box, whole columns in between, top row of the last.
    const placeDown = p => {
      const { x0, y0, y1 } = p.span, c = p.lane;
      const list = [{ xi: x0, yi: y0, kind: 'bottom', c }];
      for (let yi = y0 + 1; yi < y1; yi++) list.push({ xi: x0, yi, kind: 'full', c });
      list.push({ xi: x0, yi: y1, kind: 'cell', c, r: 0 });
      if (!claim(list, p.key)) return false;
      placed.push({ ...p, kind: 'down', col: c });
      return true;
    };
    // Stretched both ways: the rectangle of cells. Boxes in its first row lose their bottom row, boxes in
    // its last row their top row, boxes in between all the covered columns. claim() refuses it when a box
    // with cards of its own would have no free cell column left.
    const placeRect = p => {
      const { x0, x1, y0, y1 } = p.span, list = [];
      for (let xi = x0; xi <= x1; xi++) for (let yi = y0; yi <= y1; yi++) for (const c of spanCols(xi, x0, x1)) {
        if (yi === y0) list.push({ xi, yi, kind: 'bottom', c });
        else if (yi === y1) list.push({ xi, yi, kind: 'cell', c, r: 0 });
        else list.push({ xi, yi, kind: 'full', c });
      }
      if (!claim(list, p.key)) return false;
      placed.push({ ...p, kind: 'rect' });
      return true;
    };
    // Stretched across columns: the first cell row where every needed cell is free.
    const placeAcross = p => {
      const { x0, x1, y0 } = p.span;
      // A remembered line is never below empty ones (#128): at most the lines the other stretched cards
      // and the single cards of these boxes need.
      const others = across.filter(o => o !== p && o.span.y0 === y0 && o.span.x0 <= x1 && o.span.x1 >= x0).length;
      let needed = 0;
      for (let xi = x0; xi <= x1; xi++) needed = Math.max(needed, Math.ceil(inBox(xi, y0).length / k[xi]));
      const want = prefOf(p)?.row === undefined ? undefined : Math.min(prefOf(p).row, others + needed);
      const rows = Number.isInteger(want) && want >= 0 && want < 200 ? [want, ...Array.from({ length: 500 }, (_, i) => i).filter(i => i !== want)] : Array.from({ length: 500 }, (_, i) => i);
      for (const r of rows) {
        const list = [];
        for (let xi = x0; xi <= x1; xi++) for (const c of spanCols(xi, x0, x1)) list.push({ xi, yi: y0, kind: 'cell', c, r });
        if (list.some(cl => O(cl.xi, cl.yi).full.has(cl.c))) return false; // a lane crosses it: no row works
        if (claim(list, p.key)) { placed.push({ ...p, kind: 'across', row: r }); return true; }
      }
      return false;
    };
    // Bigger stretched cards first, so when two cross, the smaller one gives way.
    const boxesOf = p => (p.span.x1 - p.span.x0 + 1) * (p.span.y1 - p.span.y0 + 1);
    const stretched = [...down.map(p => [p, placeDown]), ...rects.map(p => [p, placeRect]), ...across.map(p => [p, placeAcross])]
      .sort((a, b) => (prefOf(b[0]) ? 1 : 0) - (prefOf(a[0]) ? 1 : 0) || boxesOf(b[0]) - boxesOf(a[0]) || a[0].span.y0 - b[0].span.y0 || a[0].span.x0 - b[0].span.x0);
    for (const [p, place] of stretched) {
      p.key = keyFor(p.c, p.span.x0, p.span.y0);
      if (!forceFrame.has(p.key) && place(p)) continue;
      // It cannot get its cells: shown once, as a normal card in the first box it covers that has a free
      // cell column, with a frame around all the boxes it covers.
      const { x0, x1, y0, y1 } = p.span;
      let at = null;
      for (let yi = y0; yi <= y1 && !at; yi++) for (let xi = x0; xi <= x1 && !at; xi++) if (O(xi, yi).full.size < k[xi]) at = { xi, yi };
      if (!at && depth < 6) {
        // Every box it covers is full. First try wider columns; if it sits inside a bigger card where no
        // cell can be free, the cards covering those boxes are shown framed too.
        for (let xi = x0; xi <= x1; xi++) buried.add(xi);
        if (depth >= 2) for (let yi = y0; yi <= y1; yi++) for (let xi = x0; xi <= x1; xi++) for (const owner of O(xi, yi).full.values()) yieldTo.add(owner);
      }
      at ||= { xi: x0, yi: y0 };
      singles.push({ c: p.c, span: p.span, at, key: p.key, framed: true });
      framed.push(p);
    }

    if (buried.size) {
      const more = new Map(extraCols);
      if (depth < 2) for (const xi of buried) more.set(xi, (more.get(xi) || 0) + 1);
      return compute(doc, view, more, depth + 1, new Set([...forceFrame, ...yieldTo]));
    }

    // ---- Single cards: remembered slots first, then the free cells in reading order. ----
    for (const p of singles) if (!p.key) p.key = keyFor(p.c, p.span.x0, p.span.y0);
    for (let xi = 0; xi < NX; xi++) for (let yi = 0; yi < NY; yi++) {
      const g = singles.filter(p => (p.at ? p.at.xi : p.span.x0) === xi && (p.at ? p.at.yi : p.span.y0) === yi);
      const o = O(xi, yi), K = k[xi];
      const isFree = (c, r) => c < K && !o.full.has(c) && !o.cells.has(slotKey(c, r));
      const take = (p, c, r) => { o.cells.set(slotKey(c, r), p.key); placed.push({ ...p, kind: 'single', cell: { c, r }, at: { xi, yi } }); };
      const rest = [];
      for (const p of g) {
        const want = slotOf(p);
        if (!want) { rest.push(p); continue; }
        let { c, r } = want, n = 0;
        while (!isFree(c, r) && n++ < 5000) { c++; if (c >= K) { c = 0; r++; } }
        take(p, c, r);
      }
      let n = 0;
      for (const p of rest) {
        while (!isFree(n % K, Math.floor(n / K)) && n < 100000) n++;
        take(p, n % K, Math.floor(n / K));
      }
    }

    // ---- Rows per value row: the most any of its boxes uses, plus the bottom row if a stretch needs it. ----
    const topRows = yKeys.map((yk, yi) => {
      let rows = 1;
      for (let xi = 0; xi < NX; xi++) for (const s of O(xi, yi).cells.keys()) rows = Math.max(rows, +s.split(',')[1] + 1);
      return rows;
    });
    const hasBottom = yKeys.map((yk, yi) => xKeys.some((xk, xi) => O(xi, yi).bottom.size > 0));
    const nRows = topRows.map((t, yi) => t + (hasBottom[yi] ? 1 : 0));

    const left = yp ? hdr.rowAxisW + hdr.rowHeadW : 0;
    const top = xp ? hdr.colAxisH + hdr.colHeadH : 0;
    const cols = [], rows = [], boxes = new Map(), cards = new Map();
    let x = left;
    xKeys.forEach((key, xi) => { const w = PAD * 2 + k[xi] * CW + (k[xi] - 1) * GAP; cols.push({ key, x, w, cells: k[xi] }); x += w; });
    let y = top;
    yKeys.forEach((key, yi) => { const h = PAD * 2 + nRows[yi] * CH + (nRows[yi] - 1) * GAP + totalRoom; rows.push({ key, y, h, cells: nRows[yi] }); y += h; });
    // Cell positions on the board.
    const cellX = (xi, c) => cols[xi].x + PAD + c * SW;
    const cellY = (yi, r) => rows[yi].y + PAD + r * SH;
    const midX = (xi, c) => cellX(xi, c) + CW / 2, midY = (yi, r) => cellY(yi, r) + CH / 2;

    xKeys.forEach((xk, xi) => yKeys.forEach((yk, yi) => {
      const key = boxKey(xk, yk), o = O(xi, yi);
      // Every taken cell, for drops: concrete cells, whole columns, and the bottom row.
      const slots = new Map(o.cells);
      for (const [c, owner] of o.full) for (let r = 0; r < nRows[yi]; r++) slots.set(slotKey(c, r), owner);
      for (const [c, owner] of o.bottom) slots.set(slotKey(c, topRows[yi]), owner);
      boxes.set(key, { key, xk, yk, x: cols[xi].x, y: rows[yi].y, w: cols[xi].w, h: rows[yi].h, ox: PAD, oy: PAD, cols: k[xi], rows: nRows[yi], slots });
    }));

    // Copies: how many pieces each card has, and which one this is.
    const total = new Map();
    for (const p of placed) total.set(p.c.id, (total.get(p.c.id) || 0) + 1);
    const seen = new Map();
    const info = p => {
      const n = seen.get(p.c.id) || 0;
      seen.set(p.c.id, n + 1);
      return { card: p.c.id, copy: p.key === p.c.id ? 0 : Math.max(1, n), copies: total.get(p.c.id) };
    };
    // Centre-to-centre extent, never smaller than a card.
    const extent = (a, b, min) => b - a >= min ? [a, b - a] : [(a + b) / 2 - min / 2, min];
    for (const p of placed.sort((a, b) => (a.key === a.c.id ? 0 : 1) - (b.key === b.c.id ? 0 : 1))) {
      const { x0, x1, y0, y1 } = p.span, home = p.at || { xi: x0, yi: y0 }, box = boxKey(xKeys[home.xi], yKeys[home.yi]);
      let rect;
      if (p.kind === 'single') rect = { x: cellX(home.xi, p.cell.c), y: cellY(home.yi, p.cell.r), w: CW, h: CH, slot: p.cell, framed: !!p.framed };
      else if (p.kind === 'across') {
        const [ax, aw] = extent(midX(x0, k[x0] - 1), midX(x1, 0), CW);
        rect = { x: ax, y: cellY(y0, p.row), w: aw, h: CH };
      } else if (p.kind === 'down') {
        const [ay, ah] = extent(midY(y0, topRows[y0]), midY(y1, 0), CH);
        rect = { x: cellX(x0, p.col), y: ay, w: CW, h: ah };
      } else {
        const [ax, aw] = extent(midX(x0, k[x0] - 1), midX(x1, 0), CW);
        const [ay, ah] = extent(midY(y0, topRows[y0]), midY(y1, 0), CH);
        rect = { x: ax, y: ay, w: aw, h: ah };
      }
      // `track`: the lane (stretched down rows) or cell row (stretched across columns) the card takes.
      cards.set(p.key, { ...rect, box, span: p.span, kind: p.kind, track: p.kind === 'down' ? p.col : p.kind === 'across' ? p.row : undefined, ...info(p) });
    }
    // Frames: an outline around the boxes a stretched card covers when it is shown as one normal card.
    const INSET = 3;
    const frames = framed.map(p => {
      const { x0, x1, y0, y1 } = p.span;
      return { key: p.key, card: p.c.id, span: p.span, x: cols[x0].x + INSET, y: rows[y0].y + INSET,
        w: cols[x1].x + cols[x1].w - cols[x0].x - 2 * INSET, h: rows[y1].y + rows[y1].h - rows[y0].y - 2 * INSET };
    });
    // Where each box shows its total: the first corner no card covers (bottom-right first).
    if (totalRoom) {
      const near = new Map([...boxes.keys()].map(key => [key, []]));
      const colAt = v => Math.max(0, cols.findIndex(c => v < c.x + c.w)), rowAt = v => Math.max(0, rows.findIndex(r => v < r.y + r.h));
      for (const r of cards.values()) {
        for (let xi = colAt(r.x); xi < NX && cols[xi].x < r.x + r.w; xi++) for (let yi = rowAt(r.y); yi < NY && rows[yi].y < r.y + r.h; yi++) near.get(boxKey(xKeys[xi], yKeys[yi])).push(r);
      }
      const BW = 52, BH = 16;
      for (const b of boxes.values()) {
        const spots = [[b.x + b.w - 4 - BW, b.y + b.h - 4 - BH, 'right'], [b.x + 4, b.y + b.h - 4 - BH, 'left'], [b.x + b.w - 4 - BW, b.y + 2, 'right'], [b.x + 4, b.y + 2, 'left']];
        const ok = ([x, y]) => !near.get(b.key).some(r => overlaps({ x, y, w: BW, h: BH }, r, 1));
        const [x, y, align] = spots.find(ok) || spots[0];
        b.badge = { x: x - b.x, y: y - b.y, w: BW, h: BH, align };
      }
    }
    return { xp, yp, xKeys, yKeys, cols, rows, boxes, cards, frames, left, top, width: x, height: y, cardW: CW, cardH: CH, titleLines: lines, labels, fieldLines: fLines, visible, hdr };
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

  // The cell a card's top-left corner at (x, y) points at in a box.
  function cellAt(layout, box, x, y) {
    const SW = layout.cardW + G.GAP, SH = layout.cardH + G.GAP;
    return { c: Math.max(0, Math.min(box.cols - 1, Math.round((x - box.x - box.ox) / SW))), r: Math.max(0, Math.round((y - box.y - box.oy) / SH)) };
  }
  // #93: a card dropped onto another single card in its own box swaps places with it. Returns the card
  // to swap with (its piece key), or null.
  function swapTarget(layout, box, piece, x, y) {
    const r = layout.cards.get(piece);
    if (!r || r.kind !== 'single' || r.box !== box.key) return null;
    const want = cellAt(layout, box, x, y), owner = box.slots.get(slotKey(want.c, want.r));
    if (!owner || owner === piece) return null;
    const o = layout.cards.get(owner);
    return o && o.kind === 'single' && o.box === box.key ? { owner, cell: want, back: r.slot } : null;
  }

  // The cell for a card whose top-left corner is dropped at (x, y): the nearest free cell of the box,
  // not counting the pieces being moved and counting cells already given out in the same drop.
  function slotFor(layout, box, x, y, moving = new Set(), taken = new Set()) {
    const SW = layout.cardW + G.GAP, SH = layout.cardH + G.GAP;
    const want = { c: Math.max(0, Math.min(box.cols - 1, Math.round((x - box.x - box.ox) / SW))), r: Math.max(0, Math.round((y - box.y - box.oy) / SH)) };
    const busy = (c, r) => taken.has(slotKey(c, r)) || (box.slots.has(slotKey(c, r)) && !moving.has(box.slots.get(slotKey(c, r))));
    let best = null;
    for (let radius = 0; !best && radius < 200; radius++) {
      for (let r = want.r - radius; r <= want.r + radius; r++) for (let c = want.c - radius; c <= want.c + radius; c++) {
        if (c < 0 || r < 0 || c >= box.cols || Math.max(Math.abs(c - want.c), Math.abs(r - want.r)) !== radius || busy(c, r)) continue;
        const d = Math.hypot(c - want.c, r - want.r);
        if (!best || d < best.d) best = { c, r, d };
      }
    }
    taken.add(slotKey(best.c, best.r));
    return { c: best.c, r: best.r };
  }

  // Problems with a layout, for tests and debugging: overlapping cards, single cards off the grid.
  function check(layout) {
    const problems = [], list = [...layout.cards];
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      if (overlaps(list[i][1], list[j][1])) problems.push('overlap: ' + list[i][0] + ' / ' + list[j][0]);
    }
    for (const [key, r] of list) {
      if (r.kind !== 'single') continue;
      const b = layout.boxes.get(r.box), SW = layout.cardW + G.GAP, SH = layout.cardH + G.GAP;
      const c = (r.x - b.x - b.ox) / SW, rr = (r.y - b.y - b.oy) / SH;
      if (!Number.isInteger(c) || !Number.isInteger(rr)) problems.push('off grid: ' + key);
      if (r.x < b.x || r.y < b.y || r.x + r.w > b.x + b.w || r.y + r.h > b.y + b.h) problems.push('outside its box: ' + key);
    }
    return problems;
  }

  // The remembered-spot signature of a stretched card's range: its first and last box.
  const spanSig = (layout, sp) => boxKey(layout.xKeys[sp.x0], layout.yKeys[sp.y0]) + '|' + boxKey(layout.xKeys[sp.x1], layout.yKeys[sp.y1]);
  return { G, FONTS, fonts, cardHeight, titleLines, shownLabels, titleShown, valueText, headerSizes, spanSig, boxKey, slotKey, solid, overlaps, compute, boxAt, colIndexAt, rowIndexAt, cellAt, swapTarget, slotFor, check };
})();
if (typeof module !== 'undefined') module.exports = BoardLayout;

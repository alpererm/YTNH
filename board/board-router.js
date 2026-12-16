'use strict';
// Orthogonal arrow routing over a computed layout. Pure geometry, no DOM access.
//
// Arrows only travel on fixed lines: lanes inside the gaps between cells (three per gap) and along the box
// borders (five per border), plus short "port" lines that lead straight out of a card's side. Lanes keep
// at least 10 px from every card, so an arrow can never run along a card's edge. A* finds the cheapest path:
// length, a cost per bend, extra cost for lanes inside boxes and for stretches another arrow already uses,
// and a very large cost for passing through a card. Routes are never moved afterwards, so they cannot fold
// back on themselves. Each card side has three attachment points (30%, 50%, 70%); arrows prefer the middle
// one and avoid points earlier arrows took. A segment that still has to cross a card (no free way exists)
// is reported, so it is drawn dashed with a halo instead of hidden.
const BoardRouter = (() => {
  const L = typeof BoardLayout !== 'undefined' ? BoardLayout : require('./board-layout.js');
  const MARGIN = 7;        // clearance an arrow keeps from every card
  const LANE = 7;          // distance between neighbouring lanes in a gap (#100: room between arrows)
  const STUB_MIN = 20;     // shortest straight piece next to a card (#94: the arrowhead sits on a line)
  const BEND = 90;         // cost of one bend, in pixels of length: fewer bends beat a slightly shorter route
  const CROSS = 20000;     // cost of entering a card
  const OVERLAP = 3;       // cost per pixel of running along a stretch another arrow already uses
  const NEAR = 0.6;        // cost per pixel of running right beside another arrow (#100: spread out, don't bundle)
  const CROSSING = 25;     // cost of crossing another arrow
  const PORT_OFF = 18;     // cost of an attachment point away from the middle of a side
  const PORT_USED = 260;   // cost of an attachment point another arrow already uses
  const SIDE_PEN = 5000;   // cost of another side than the one chosen for the arrow (only when there is no way at all)
  const HINT_PEN = 300;    // cost of another attachment point than the one a reorder pass gave the arrow (#104)
  const COST = { border: 1, inbox: 1.25, outer: 1.1, port: 1.8 }; // length multiplier per kind of line
  const MAX_POPS = 600000;
  const MAX_NODES = 250000;
  const GREED = 1.25;      // heuristic weight: a little greedy, much faster, routes stay near-shortest
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]]; // right, left, down, up
  const REVERSE = [1, 0, 3, 2];
  const SIDES = ['r', 'l', 'b', 't']; // side names in direction order
  const FRACTIONS = [0.5, 0.3, 0.7];   // attachment points along a side, preferred first

  const rnd = v => Math.round(v * 2) / 2;
  function lowerIndex(arr, v) { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < v) lo = m + 1; else hi = m; } return lo; }

  function Heap() {
    const a = [];
    return {
      push(item, p) { a.push([p, item]); let i = a.length - 1; while (i > 0) { const j = (i - 1) >> 1; if (a[j][0] <= a[i][0]) break; [a[i], a[j]] = [a[j], a[i]]; i = j; } },
      pop() {
        const top = a[0], last = a.pop();
        if (a.length) {
          a[0] = last;
          for (let i = 0; ;) {
            const l = 2 * i + 1, r = l + 1;
            let m = i;
            if (l < a.length && a[l][0] < a[m][0]) m = l;
            if (r < a.length && a[r][0] < a[m][0]) m = r;
            if (m === i) break;
            [a[i], a[m]] = [a[m], a[i]]; i = m;
          }
        }
        return top[1];
      },
      get size() { return a.length; }
    };
  }

  // ---- Index: card rectangles in buckets, and the lane lines of the whole board. ----
  const CELL = 400;
  function buildIndex(layout) {
    const rects = [], buckets = new Map();
    for (const [id, r] of layout.cards) {
      const s = { id, x: r.x, y: r.y, w: r.w, h: r.h };
      rects.push(s);
      for (let bx = Math.floor(s.x / CELL); bx <= Math.floor((s.x + s.w) / CELL); bx++)
        for (let by = Math.floor(s.y / CELL); by <= Math.floor((s.y + s.h) / CELL); by++) {
          const key = bx + ',' + by;
          if (!buckets.has(key)) buckets.set(key, []);
          buckets.get(key).push(s);
        }
    }
    const { PAD, GAP } = L.G, CW = layout.cardW || 168, CH = layout.cardH || 76;
    // Lanes along an axis: five on each box border (only inward on the board's outer edges, plus one line
    // outside the board), three in each gap between cells inside a box.
    function lanes(list, start, size, cardSize, first, end) {
      const out = [];
      const add = (v, kind) => out.push({ v: rnd(v), kind });
      list.forEach((b, i) => {
        const offs = i === 0 ? [0, LANE, 2 * LANE] : [-2 * LANE, -LANE, 0, LANE, 2 * LANE];
        for (const o of offs) add(b[start] + o, 'border');
        for (let c = 0; c < (b.cells || 1) - 1; c++) {
          const mid = b[start] + PAD + c * (cardSize + GAP) + cardSize + GAP / 2;
          for (const o of [-LANE, 0, LANE]) add(mid + o, 'inbox');
        }
      });
      for (const o of [-2 * LANE, -LANE, 0]) add(end + o, 'border');
      add(end + 20, 'outer');
      void first;
      return out;
    }
    const xLanes = lanes(layout.cols, 'x', 'w', CW, layout.left, layout.width);
    const yLanes = lanes(layout.rows, 'y', 'h', CH, layout.top, layout.height);
    return { rects, buckets, xLanes, yLanes, bounds: { x0: layout.left - 2, y0: layout.top - 2, x1: layout.width + 16, y1: layout.height + 16 } };
  }
  function rectsIn(index, reg) {
    const out = new Set();
    for (let bx = Math.floor(reg.x0 / CELL); bx <= Math.floor(reg.x1 / CELL); bx++)
      for (let by = Math.floor(reg.y0 / CELL); by <= Math.floor(reg.y1 / CELL); by++)
        for (const r of index.buckets.get(bx + ',' + by) || []) if (r.x < reg.x1 && r.x + r.w > reg.x0 && r.y < reg.y1 && r.y + r.h > reg.y0) out.add(r);
    return [...out];
  }

  // ---- The routing grid for one region: lane lines plus the port lines of the arrow's two cards. ----
  function buildGrid(index, reg, ends) {
    const rects = rectsIn(index, reg);
    const inX = v => v >= reg.x0 && v <= reg.x1, inY = v => v >= reg.y0 && v <= reg.y1;
    const xs = new Map(), ys = new Map();
    const put = (map, v, kind) => { const cur = map.get(v); if (!cur || COST[kind] < COST[cur]) map.set(v, kind); };
    for (const l of index.xLanes) if (inX(l.v)) put(xs, l.v, l.kind);
    for (const l of index.yLanes) if (inY(l.v)) put(ys, l.v, l.kind);
    for (const r of ends) for (const f of FRACTIONS) { put(xs, rnd(r.x + r.w * f), 'port'); put(ys, rnd(r.y + r.h * f), 'port'); }
    const X = [...xs.keys()].sort((a, b) => a - b), Y = [...ys.keys()].sort((a, b) => a - b), nx = X.length, ny = Y.length;
    if (nx * ny > MAX_NODES) return null; // too large to search: the caller keeps its smaller-region result
    const kindX = X.map(v => xs.get(v)), kindY = Y.map(v => ys.get(v));
    // blocked[node] = 1 + index of the card whose clearance contains the node (0 = free).
    const blocked = new Int32Array(nx * ny);
    rects.forEach((r, n) => {
      const i0 = lowerIndex(X, r.x - MARGIN + 0.25), i1 = lowerIndex(X, r.x + r.w + MARGIN - 0.25);
      const j0 = lowerIndex(Y, r.y - MARGIN + 0.25), j1 = lowerIndex(Y, r.y + r.h + MARGIN - 0.25);
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) blocked[j * nx + i] = n + 1;
    });
    // Steps between neighbouring nodes that pass through a card's clearance, even when both nodes are
    // outside it (lines are sparse, so a step can jump over a card): crossH = step right, crossV = step down.
    const crossH = new Uint8Array(nx * ny), crossV = new Uint8Array(nx * ny);
    for (const r of rects) {
      const x0 = r.x - MARGIN + 0.25, x1 = r.x + r.w + MARGIN - 0.25, y0 = r.y - MARGIN + 0.25, y1 = r.y + r.h + MARGIN - 0.25;
      for (let j = lowerIndex(Y, y0); j < ny && Y[j] < y1; j++) for (let i = Math.max(0, lowerIndex(X, x0) - 1); i < nx - 1 && X[i] < x1; i++) if (X[i + 1] > x0) crossH[j * nx + i] = 1;
      for (let i = lowerIndex(X, x0); i < nx && X[i] < x1; i++) for (let j = Math.max(0, lowerIndex(Y, y0) - 1); j < ny - 1 && Y[j] < y1; j++) if (Y[j + 1] > y0) crossV[j * nx + i] = 1;
    }
    return { rects, X, Y, nx, ny, kindX, kindY, blocked, crossH, crossV, stamp: new Int32Array(nx * ny * 4), g: new Float64Array(nx * ny * 4), prev: new Int32Array(nx * ny * 4), run: 0 };
  }

  // Attachment points of a card: on each side, at 50%, 30% and 70% of its length. The port node is where
  // a straight line out of that point meets the first lane at least STUB_MIN away.
  function ports(grid, r, id, side, used, hint = null) {
    const { X, Y, nx, kindX, kindY } = grid, out = [];
    const laneAfter = (arr, kinds, from, step) => {
      let i = step > 0 ? lowerIndex(arr, from) : lowerIndex(arr, from + 0.01) - 1;
      for (; i >= 0 && i < arr.length; i += step) if (kinds[i] !== 'port') return i;
      return -1;
    };
    for (const f of FRACTIONS) {
      const px = rnd(r.x + r.w * f), py = rnd(r.y + r.h * f);
      const jy = lowerIndex(Y, py), ix = lowerIndex(X, px);
      const cands = [
        { dir: 0, i: laneAfter(X, kindX, r.x + r.w + STUB_MIN, 1), j: jy, edge: { x: r.x + r.w, y: py } },
        { dir: 1, i: laneAfter(X, kindX, r.x - STUB_MIN, -1), j: jy, edge: { x: r.x, y: py } },
        { dir: 2, i: ix, j: laneAfter(Y, kindY, r.y + r.h + STUB_MIN, 1), edge: { x: px, y: r.y + r.h } },
        { dir: 3, i: ix, j: laneAfter(Y, kindY, r.y - STUB_MIN, -1), edge: { x: px, y: r.y } }
      ];
      for (const c of cands) {
        if (c.i < 0 || c.j < 0 || c.i >= nx || c.j >= grid.ny || Y[c.j] !== (c.dir < 2 ? py : Y[c.j]) || X[c.i] !== (c.dir < 2 ? X[c.i] : px)) continue;
        const key = id + SIDES[c.dir] + f;
        // A hint (from the second pass, #104) names the point this arrow should use on its side.
        const pen = (hint ? (f === hint ? 0 : HINT_PEN) : f === 0.5 ? 0 : PORT_OFF) + (used.has(key) && !(hint && f === hint) ? PORT_USED : 0) + (side && SIDES[c.dir] !== side ? SIDE_PEN : 0);
        out.push({ node: c.j * nx + c.i, dir: c.dir, edge: c.edge, pen, key });
      }
    }
    return out;
  }

  // Stretches already used by earlier arrows, per line: vertical lines by x, horizontal lines by y.
  function overlapsUsed(occ, key, a, b) {
    const list = occ.get(key);
    if (!list) return false;
    const lo = Math.min(a, b), hi = Math.max(a, b);
    return list.some(([s, e]) => Math.min(hi, e) - Math.max(lo, s) > 1);
  }

  function search(grid, from, to, k, occ) {
    const { X, Y, nx, ny, kindX, kindY, blocked, crossH, crossV, stamp, g, prev } = grid;
    const run = ++grid.run;
    const starts = ports(grid, from, k.from, k.fromSide, occ.ports, k.fromFrac), goals = ports(grid, to, k.to, k.toSide, occ.ports, k.toFrac);
    if (!starts.length || !goals.length) return null;
    const goalNode = new Map();
    for (const p of goals) if (!goalNode.has(p.node) || goalNode.get(p.node).pen > p.pen) goalNode.set(p.node, p);
    const gx = goals.map(p => X[p.node % nx]), gy = goals.map(p => Y[Math.floor(p.node / nx)]);
    const h = n => { const x = X[n % nx], y = Y[Math.floor(n / nx)]; let m = Infinity; for (let q = 0; q < gx.length; q++) m = Math.min(m, Math.abs(x - gx[q]) + Math.abs(y - gy[q])); return m; };
    // Stretches earlier arrows use, marked once on this grid: usedH[node] = the step right from the node,
    // usedV[node] = the step down from it.
    // usedH/V = 2 on the same line, 1 on a neighbouring lane; passH/V[node] = another arrow runs through
    // the node (a step into it crosses that arrow).
    const usedH = new Uint8Array(nx * ny), usedV = new Uint8Array(nx * ny), passH = new Uint8Array(nx * ny), passV = new Uint8Array(nx * ny);
    for (const [y, list] of occ.h) {
      for (let j = lowerIndex(Y, y - LANE - 0.5); j < ny && Y[j] <= y + LANE + 0.5; j++) {
        const level = Y[j] === y ? 2 : 1;
        for (const [lo, hi] of list) for (let i = Math.max(0, lowerIndex(X, lo) - 1); i < nx - 1 && X[i] < hi; i++) {
          if (Math.min(hi, X[i + 1]) - Math.max(lo, X[i]) > 1) usedH[j * nx + i] = Math.max(usedH[j * nx + i], level);
          if (level === 2 && X[i] > lo && X[i] < hi) passH[j * nx + i] = 1;
        }
      }
    }
    for (const [x, list] of occ.v) {
      for (let i = lowerIndex(X, x - LANE - 0.5); i < nx && X[i] <= x + LANE + 0.5; i++) {
        const level = X[i] === x ? 2 : 1;
        for (const [lo, hi] of list) for (let j = Math.max(0, lowerIndex(Y, lo) - 1); j < ny - 1 && Y[j] < hi; j++) {
          if (Math.min(hi, Y[j + 1]) - Math.max(lo, Y[j]) > 1) usedV[j * nx + i] = Math.max(usedV[j * nx + i], level);
          if (level === 2 && Y[j] > lo && Y[j] < hi) passV[j * nx + i] = 1;
        }
      }
    }
    // Near its own two cards an arrow only travels on its attachment stubs: lanes closer than STUB_MIN
    // would make it hook back out to the attachment point.
    const zones = [from, to].map(r => ({ x0: r.x - STUB_MIN + 0.25, y0: r.y - STUB_MIN + 0.25, x1: r.x + r.w + STUB_MIN - 0.25, y1: r.y + r.h + STUB_MIN - 0.25 }));
    const inZone = (ax, ay, bx, by) => zones.some(z => Math.max(ax, bx) > z.x0 && Math.min(ax, bx) < z.x1 && Math.max(ay, by) > z.y0 && Math.min(ay, by) < z.y1);
    const heap = Heap();
    for (const p of starts) {
      // The stub from the card to the port node runs in the port's direction.
      const s = p.node * 4 + p.dir;
      const stub = Math.abs(X[p.node % nx] - p.edge.x) + Math.abs(Y[Math.floor(p.node / nx)] - p.edge.y);
      const c = (blocked[p.node] ? CROSS : 0) + p.pen + stub;
      if (stamp[s] === run && g[s] <= c) continue;
      stamp[s] = run; g[s] = c; prev[s] = -1;
      heap.push(s, c + GREED * h(p.node));
    }
    const finished = new Map();
    for (let pops = 0; heap.size && pops < MAX_POPS; pops++) {
      const s = heap.pop();
      if (s < 0) return { end: finished.get(s).s, start: starts, goal: finished.get(s).goal };
      const n = s >> 2, d = s & 3, cost = g[s];
      const goal = goalNode.get(n);
      if (goal && d !== goal.dir) { // arriving at a port; the last piece goes straight into the card
        const id = -1 - finished.size;
        finished.set(id, { s, goal });
        const stub = Math.abs(X[n % nx] - goal.edge.x) + Math.abs(Y[Math.floor(n / nx)] - goal.edge.y);
        heap.push(id, cost + goal.pen + stub + (d === REVERSE[goal.dir] ? 0 : BEND));
        continue;
      }
      const i = n % nx, j = (n - i) / nx;
      for (let nd = 0; nd < 4; nd++) {
        if (nd === REVERSE[d]) continue;
        const ni = i + DIRS[nd][0], nj = j + DIRS[nd][1];
        if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
        const m = nj * nx + ni;
        const horizontal = nd < 2;
        const len = horizontal ? Math.abs(X[ni] - X[i]) : Math.abs(Y[nj] - Y[j]);
        const kind = horizontal ? kindY[j] : kindX[i];
        let c = cost + len * COST[kind] + (nd !== d ? BEND : 0);
        if (blocked[m] || (horizontal ? crossH[j * nx + Math.min(i, ni)] : crossV[Math.min(j, nj) * nx + i])) c += CROSS;
        else if (inZone(X[i], Y[j], X[ni], Y[nj])) c += CROSS;
        const use = horizontal ? usedH[j * nx + Math.min(i, ni)] : usedV[Math.min(j, nj) * nx + i];
        if (use) c += (use === 2 ? OVERLAP : NEAR) * len;
        if (horizontal ? passV[m] : passH[m]) c += CROSSING;
        const t = m * 4 + nd;
        if (stamp[t] === run && g[t] <= c) continue;
        stamp[t] = run; g[t] = c; prev[t] = s;
        heap.push(t, c + GREED * h(m));
      }
    }
    return null;
  }

  function compress(points) {
    const out = [];
    for (const p of points) {
      if (out.length && out[out.length - 1].x === p.x && out[out.length - 1].y === p.y) continue;
      if (out.length >= 2) {
        const a = out[out.length - 2], b = out[out.length - 1];
        if ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y)) { out[out.length - 1] = p; continue; }
      }
      out.push({ ...p });
    }
    return out;
  }

  function segmentHitsRect(a, b, r) {
    if (a.y === b.y) return a.y > r.y && a.y < r.y + r.h && Math.max(a.x, b.x) > r.x && Math.min(a.x, b.x) < r.x + r.w;
    return a.x > r.x && a.x < r.x + r.w && Math.max(a.y, b.y) > r.y && Math.min(a.y, b.y) < r.y + r.h;
  }

  // #72: facing cards with nothing in between get one straight line, at an attachment point where possible.
  function straightRoute(index, from, to, k, occ) {
    const free = (a, b) => !rectsIn(index, { x0: Math.min(a.x, b.x) - MARGIN, y0: Math.min(a.y, b.y) - MARGIN, x1: Math.max(a.x, b.x) + MARGIN, y1: Math.max(a.y, b.y) + MARGIN })
      .some(r => r.id !== k.from && r.id !== k.to && segmentHitsRect(a, b, { x: r.x - MARGIN, y: r.y - MARGIN, w: r.w + 2 * MARGIN, h: r.h + 2 * MARGIN }));
    const ok = (fromSide, toSide) => (!k.fromSide || k.fromSide === fromSide) && (!k.toSide || k.toSide === toSide);
    const pick = (lo, hi, a, b) => {
      // Prefer the middle of the source side, then the middle of the target side, then the overlap's middle.
      for (const v of [a, b, (lo + hi) / 2]) if (v >= lo && v <= hi) return rnd(v);
      return null;
    };
    const top = Math.max(from.y, to.y) + 10, bottom = Math.min(from.y + from.h, to.y + to.h) - 10;
    if (top <= bottom) {
      const y = pick(top, bottom, from.y + from.h / 2, to.y + to.h / 2);
      if (from.x + from.w + 2 * STUB_MIN <= to.x && ok('r', 'l')) { const a = { x: from.x + from.w, y }, b = { x: to.x, y }; if (free(a, b) && !overlapsUsed(occ.h, y, a.x, b.x)) return [a, b]; }
      if (to.x + to.w + 2 * STUB_MIN <= from.x && ok('l', 'r')) { const a = { x: from.x, y }, b = { x: to.x + to.w, y }; if (free(a, b) && !overlapsUsed(occ.h, y, a.x, b.x)) return [a, b]; }
    }
    const left = Math.max(from.x, to.x) + 10, right = Math.min(from.x + from.w, to.x + to.w) - 10;
    if (left <= right) {
      const x = pick(left, right, from.x + from.w / 2, to.x + to.w / 2);
      if (from.y + from.h + 2 * STUB_MIN <= to.y && ok('b', 't')) { const a = { x, y: from.y + from.h }, b = { x, y: to.y }; if (free(a, b) && !overlapsUsed(occ.v, x, a.y, b.y)) return [a, b]; }
      if (to.y + to.h + 2 * STUB_MIN <= from.y && ok('t', 'b')) { const a = { x, y: from.y }, b = { x, y: to.y + to.h }; if (free(a, b) && !overlapsUsed(occ.v, x, a.y, b.y)) return [a, b]; }
    }
    return null;
  }

  // Simple shapes before the grid search: an L (one bend) or a Z (two bends, its middle in the gap
  // between boxes where there is one), taken only when it keeps clear of other cards, does not run along
  // or beside another arrow, crosses none, and uses a free attachment point. Fewest bends win, then the
  // shortest; otherwise the grid search below decides.
  function simpleRoute(index, layout, from, to, k, occ) {
    const free = (a, b) => !rectsIn(index, { x0: Math.min(a.x, b.x) - MARGIN, y0: Math.min(a.y, b.y) - MARGIN, x1: Math.max(a.x, b.x) + MARGIN, y1: Math.max(a.y, b.y) + MARGIN })
      .some(r => r.id !== k.from && r.id !== k.to && segmentHitsRect(a, b, { x: r.x - MARGIN, y: r.y - MARGIN, w: r.w + 2 * MARGIN, h: r.h + 2 * MARGIN }));
    // Runs along, or within a lane of, a stretch another arrow uses.
    const crowded = (map, key, lo, hi) => { for (const [k2, list] of map) if (Math.abs(k2 - key) < LANE && list.some(([s, e]) => Math.min(hi, e) - Math.max(lo, s) > 1)) return true; return false; };
    // Crosses another arrow.
    const crosses = (map, key, lo, hi) => { for (const [k2, list] of map) if (k2 > lo && k2 < hi && list.some(([s, e]) => key > s && key < e)) return true; return false; };
    const clear = pts => {
      for (let s = 0; s < pts.length - 1; s++) {
        const a = pts[s], b = pts[s + 1], hz = a.y === b.y;
        const [key, lo, hi] = hz ? [a.y, Math.min(a.x, b.x), Math.max(a.x, b.x)] : [a.x, Math.min(a.y, b.y), Math.max(a.y, b.y)];
        if (!free(a, b) || crowded(hz ? occ.h : occ.v, key, lo, hi) || crosses(hz ? occ.v : occ.h, key, lo, hi)) return false;
      }
      return true;
    };
    const port = (r, side, f) => side === 'r' ? { x: r.x + r.w, y: rnd(r.y + r.h * f) } : side === 'l' ? { x: r.x, y: rnd(r.y + r.h * f) }
      : side === 'b' ? { x: rnd(r.x + r.w * f), y: r.y + r.h } : { x: rnd(r.x + r.w * f), y: r.y };
    const fracs = (id, side, want, hint) => (hint ? [hint] : FRACTIONS).filter(f => !occ.ports.has(id + side + f) && (!want || want === side));
    const sideOk = (want, side) => !want || want === side;
    // Gap centres between boxes, for the middle of a Z; the middle of the free stretch as a last choice.
    const gapsX = layout.cols.slice(1).map((c, i) => rnd((layout.cols[i].x + layout.cols[i].w + c.x) / 2));
    const gapsY = layout.rows.slice(1).map((r, i) => rnd((layout.rows[i].y + layout.rows[i].h + r.y) / 2));
    const middles = (lo, hi, gaps) => lo > hi ? [] : [...gaps.filter(g => g >= lo && g <= hi), rnd((lo + hi) / 2)];
    const cands = [];
    const add = (pts, fs, ft, s1, s2) => cands.push({ pts, cost: pts.length * 1000 + pts.slice(1).reduce((n, p, i) => n + Math.abs(p.x - pts[i].x) + Math.abs(p.y - pts[i].y), 0)
      + (fs === 0.5 ? 0 : PORT_OFF) + (ft === 0.5 ? 0 : PORT_OFF), ends: [k.from + s1 + fs, k.to + s2 + ft] });
    for (const s1 of ['r', 'l', 'b', 't']) {
      if (!sideOk(k.fromSide, s1)) continue;
      for (const s2 of ['r', 'l', 'b', 't']) {
        if (!sideOk(k.toSide, s2)) continue;
        const h1 = s1 === 'r' || s1 === 'l', h2 = s2 === 'r' || s2 === 'l';
        for (const fs of fracs(k.from, s1, null, k.fromFrac)) for (const ft of fracs(k.to, s2, null, k.toFrac)) {
          const a = port(from, s1, fs), b = port(to, s2, ft);
          const out = (p, side, q) => side === 'r' ? q.x >= p.x + STUB_MIN : side === 'l' ? q.x <= p.x - STUB_MIN : side === 'b' ? q.y >= p.y + STUB_MIN : q.y <= p.y - STUB_MIN;
          if (h1 !== h2) {
            // L: leave along one axis, arrive along the other.
            const c = h1 ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
            if (out(a, s1, c) && out(b, s2, c)) add([a, c, b], fs, ft, s1, s2);
          } else if (h1 && ((s1 === 'r' && s2 === 'l') || (s1 === 'l' && s2 === 'r')) && a.y !== b.y) {
            const dir = s1 === 'r' ? 1 : -1, lo = Math.min(a.x + dir * STUB_MIN, b.x - dir * STUB_MIN), hi = Math.max(a.x + dir * STUB_MIN, b.x - dir * STUB_MIN);
            if ((b.x - a.x) * dir >= 2 * STUB_MIN) for (const m of middles(lo, hi, gapsX)) add([a, { x: m, y: a.y }, { x: m, y: b.y }, b], fs, ft, s1, s2);
          } else if (!h1 && ((s1 === 'b' && s2 === 't') || (s1 === 't' && s2 === 'b')) && a.x !== b.x) {
            const dir = s1 === 'b' ? 1 : -1, lo = Math.min(a.y + dir * STUB_MIN, b.y - dir * STUB_MIN), hi = Math.max(a.y + dir * STUB_MIN, b.y - dir * STUB_MIN);
            if ((b.y - a.y) * dir >= 2 * STUB_MIN) for (const m of middles(lo, hi, gapsY)) add([a, { x: a.x, y: m }, { x: b.x, y: m }, b], fs, ft, s1, s2);
          }
        }
      }
    }
    cands.sort((p, q) => p.cost - q.cost);
    for (const c of cands) if (clear(c.pts)) return c;
    return null;
  }

  // Routes in a small region around the two cards first; widens the region when the only way through
  // it would cross a card, and finally uses the whole board.
  function routeOne(index, layout, k, occ) {
    const from = layout.cards.get(k.from), to = layout.cards.get(k.to);
    const line = straightRoute(index, from, to, k, occ);
    if (line) return { id: k.id, type: k.type, from: k.from, to: k.to, points: line, straight: true };
    const simple = simpleRoute(index, layout, from, to, k, occ);
    if (simple) return { id: k.id, type: k.type, from: k.from, to: k.to, points: simple.pts, ends: simple.ends, simple: true };
    const b = index.bounds;
    let found = null, grid = null;
    for (const pad of [360, 1400, Infinity]) {
      const reg = {
        x0: Math.max(b.x0, Math.min(from.x, to.x) - pad), y0: Math.max(b.y0, Math.min(from.y, to.y) - pad),
        x1: Math.min(b.x1, Math.max(from.x + from.w, to.x + to.w) + pad), y1: Math.min(b.y1, Math.max(from.y + from.h, to.y + to.h) + pad)
      };
      const next = buildGrid(index, reg, [from, to]);
      if (!next) break;
      const attempt = search(next, from, to, k, occ);
      if (attempt || !found) { grid = next; found = attempt; }
      const whole = reg.x0 === b.x0 && reg.y0 === b.y0 && reg.x1 === b.x1 && reg.y1 === b.y1;
      if ((found && grid.g[found.end] < CROSS) || whole) break;
    }
    let points, ends = [];
    if (found) {
      const { X, Y, nx, prev } = grid, nodes = [];
      for (let s = found.end; s !== -1; s = prev[s]) nodes.push(s >> 2);
      nodes.reverse();
      const first = found.start.filter(p => p.node === nodes[0]).sort((a, c) => a.pen - c.pen)[0] || found.start[0];
      points = compress([first.edge, ...nodes.map(n => ({ x: X[n % nx], y: Y[Math.floor(n / nx)] })), found.goal.edge]);
      ends = [first.key, found.goal.key];
    } else {
      const a = { x: from.x + from.w, y: from.y + from.h / 2 }, c = { x: to.x, y: to.y + to.h / 2 }, mx = rnd((a.x + c.x) / 2);
      points = compress([a, { x: mx, y: a.y }, { x: mx, y: c.y }, c]);
    }
    return { id: k.id, type: k.type, from: k.from, to: k.to, points, ends };
  }

  // #104: for each card side used by several arrows, the attachment points (30/50/70 %) in the order the
  // arrows approach along that side. Returns route id -> { fromFrac, toFrac } where that changes anything.
  // Counts pairs of arrows that meet the same side of a card and cross each other on their first two
  // pieces next to it (#104).
  function nearCrossings(layout, routes) {
    const groups = new Map();
    for (const rt of routes) for (const end of [0, 1]) {
      const card = end === 0 ? rt.from : rt.to, r = layout.cards.get(card), pts = rt.points;
      const p = end === 0 ? pts : pts.slice().reverse(), a = p[0];
      const side = a.x === r.x + r.w ? 'r' : a.x === r.x ? 'l' : a.y === r.y + r.h ? 'b' : 't';
      const segs = [[p[0], p[1]], [p[1], p[2]]].filter(([, b]) => b);
      const g = card + side;
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(segs);
    }
    const cross = ([a, b], [c, d]) => {
      const h1 = a.y === b.y, h2 = c.y === d.y;
      if (h1 === h2) return false;
      const [hz, vt] = h1 ? [[a, b], [c, d]] : [[c, d], [a, b]];
      const y = hz[0].y, x = vt[0].x;
      return x > Math.min(hz[0].x, hz[1].x) && x < Math.max(hz[0].x, hz[1].x) && y > Math.min(vt[0].y, vt[1].y) && y < Math.max(vt[0].y, vt[1].y);
    };
    let n = 0;
    for (const list of groups.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++)
      if (list[i].some(s1 => list[j].some(s2 => cross(s1, s2)))) n++;
    return n;
  }

  function orderPorts(routes) {
    const groups = new Map();
    for (const rt of routes) {
      if (!rt.ends || rt.ends.length < 2) continue;
      rt.ends.forEach((key, end) => {
        const m = /^(.*)([rlbt])(0\.[357])$/.exec(key);
        if (!m) return;
        const [, card, side, frac] = m;
        const p = end === 0 ? rt.points : rt.points.slice().reverse();
        // The arrow leaves the side, turns after `dist` px and heads `dir` along the side (-1 up/left, 1 down/right).
        // Arrows turning towards the top (left) come first, the one turning nearest the card at the top;
        // then arrows going straight on; then those turning down (right), the one turning nearest at the bottom.
        const across = side === 'r' || side === 'l';
        const dist = p[1] ? Math.abs(across ? p[1].x - p[0].x : p[1].y - p[0].y) : 0;
        const dir = p[2] ? Math.sign(across ? p[2].y - p[1].y : p[2].x - p[1].x) : 0;
        const along = dir < 0 ? [0, dist] : dir > 0 ? [2, -dist] : [1, 0];
        const g = card + side;
        if (!groups.has(g)) groups.set(g, { side, members: [] });
        groups.get(g).members.push({ id: rt.id, end, frac: +frac, along });
      });
    }
    const hints = new Map();
    for (const { members } of groups.values()) {
      if (members.length < 2) continue;
      const fracs = members.map(m => m.frac).sort((a, b) => a - b);
      const ordered = members.slice().sort((a, b) => a.along[0] - b.along[0] || a.along[1] - b.along[1]);
      if (ordered.every((m, i) => m.frac === fracs[i])) continue;
      ordered.forEach((m, i) => {
        const h = hints.get(m.id) || {};
        h[m.end === 0 ? 'fromFrac' : 'toFrac'] = fracs[i];
        hints.set(m.id, h);
      });
    }
    return hints;
  }

  // Records a route's stretches and attachment points, so later arrows take other lanes and points.
  function remember(occ, rt) {
    const pts = rt.points;
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s], b = pts[s + 1];
      const [map, key, lo, hi] = a.y === b.y ? [occ.h, a.y, Math.min(a.x, b.x), Math.max(a.x, b.x)] : [occ.v, a.x, Math.min(a.y, b.y), Math.max(a.y, b.y)];
      if (!map.has(key)) map.set(key, []);
      map.get(key).push([lo, hi]);
    }
    for (const key of rt.ends || []) occ.ports.add(key);
  }

  // Where a horizontal segment crosses another arrow's vertical segment, the horizontal one draws a hop.
  function findHops(routes) {
    const verticals = [];
    routes.forEach((rt, ri) => rt.points.forEach((p, s) => {
      const q = rt.points[s + 1];
      if (q && p.x === q.x) verticals.push({ ri, x: p.x, lo: Math.min(p.y, q.y), hi: Math.max(p.y, q.y) });
    }));
    routes.forEach((rt, ri) => {
      rt.hops = {};
      rt.points.forEach((p, s) => {
        const q = rt.points[s + 1];
        if (!q || p.y !== q.y) return;
        const lo = Math.min(p.x, q.x) + 6, hi = Math.max(p.x, q.x) - 6;
        const xs = verticals.filter(v => v.ri !== ri && v.x > lo && v.x < hi && p.y > v.lo + 2 && p.y < v.hi - 2).map(v => v.x);
        if (xs.length) rt.hops[s] = [...new Set(xs)].sort((a, b) => (q.x > p.x ? a - b : b - a));
      });
    });
  }

  // Routes every connection whose two cards are laid out. Returns routes with points, hops and the
  // indexes of segments that pass through a card (other than the arrow's own two cards).
  // What a route depends on besides the cards: where the columns and rows (and so the lanes) are.
  const gridSig = layout => layout.cols.map(c => c.x + ':' + c.w + ':' + JSON.stringify(c.cells ?? null)).join('|') + '/'
    + layout.rows.map(r => r.y + ':' + r.h + ':' + JSON.stringify(r.cells ?? null)).join('|');
  const rectSig = r => r.x + ',' + r.y + ',' + r.w + ',' + r.h;
  const connSig = k => [k.from, k.to, k.type, k.fromSide || '', k.toSide || '', k.fromFrac || '', k.toFrac || ''].join('|');
  // `prev` (optional): the state an earlier call returned. Arrows whose cards did not move, and whose path
  // stays clear of every card that moved, keep their route; only the others are routed again, around the
  // kept ones. Moving one card then re-routes only the arrows near it, and the rest stay exactly where
  // they were. With no `prev`, or when columns or rows moved, everything is routed afresh.
  // Returns { routes, crossing, rerouted, state }.
  function route(layout, connections, prev = null) {
    const usable = connections.filter(k => layout.cards.has(k.from) && layout.cards.has(k.to) && k.from !== k.to);
    const rects = new Map([...layout.cards].map(([id, r]) => [id, rectSig(r)]));
    const sig = gridSig(layout);
    const finish = (routes, rerouted) => {
      const done = finishRoutes(layout, routes);
      done.rerouted = rerouted;
      done.state = { sig, rects, byId: new Map(routes.map((rt, i) => [rt.id, { key: connSig(usable[i]), rt }])) };
      return done;
    };
    if (!usable.length) return finish([], 0);
    const index = buildIndex(layout);
    const pass = (list, occ = { h: new Map(), v: new Map(), ports: new Set() }) =>
      list.map(k => { const rt = routeOne(index, layout, k, occ); remember(occ, rt); return rt; });
    if (prev && prev.sig === sig) {
      // The cards that moved, appeared or went: their old and new places, with room around them.
      const room = MARGIN + 3 * LANE, moved = [];
      const box = (r, m) => ({ x0: r.x - m, y0: r.y - m, x1: r.x + r.w + m, y1: r.y + r.h + m });
      const fromSig = t => { const [x, y, w, h] = t.split(',').map(Number); return { x, y, w, h }; };
      const changed = new Set();
      for (const [id, t] of rects) if (prev.rects.get(id) !== t) { changed.add(id); moved.push(box(layout.cards.get(id), room)); if (prev.rects.has(id)) moved.push(box(fromSig(prev.rects.get(id)), room)); }
      for (const [id, t] of prev.rects) if (!rects.has(id)) { changed.add(id); moved.push(box(fromSig(t), room)); }
      const clear = rt => {
        const xs = rt.points.map(p => p.x), ys = rt.points.map(p => p.y);
        const b = { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
        return !moved.some(m => m.x0 < b.x1 && b.x0 < m.x1 && m.y0 < b.y1 && b.y0 < m.y1);
      };
      const kept = usable.map(k => {
        const old = prev.byId.get(k.id);
        return old && old.key === connSig(k) && !changed.has(k.from) && !changed.has(k.to) && clear(old.rt) ? old.rt : null;
      });
      const keptCount = kept.filter(Boolean).length;
      if (keptCount === usable.length) return finish(kept, 0);
      if (keptCount) {
        const occ = { h: new Map(), v: new Map(), ports: new Set() };
        for (const rt of kept) if (rt) remember(occ, rt);
        const fresh = pass(usable.filter((k, i) => !kept[i]), occ);
        let n = 0;
        return finish(kept.map(rt => rt || fresh[n++]), fresh.length);
      }
    }
    let routes = pass(usable);
    // #104: arrows meeting the same side of a card take its attachment points in the order they come
    // from, so they don't cross right next to the card. A second pass routes them with those points.
    if (usable.length <= 100) {
      // A new pass can change where arrows come from, so reorder until it settles (at most three passes).
      // Keeps the pass with the fewest such crossings.
      let hinted = usable, best = routes, bestScore = nearCrossings(layout, routes);
      for (let round = 0; round < 3 && bestScore; round++) {
        const hints = orderPorts(routes);
        if (!hints.size) break;
        hinted = hinted.map(k => ({ ...k, ...hints.get(k.id) }));
        routes = pass(hinted);
        const score = nearCrossings(layout, routes);
        if (score < bestScore) { best = routes; bestScore = score; }
      }
      routes = best;
    }
    return finish(routes, routes.length);
  }
  // Hops where arrows cross, and the parts of routes that still have to pass over a card.
  function finishRoutes(layout, routes) {
    const index = buildIndex(layout);
    for (const rt of routes) rt.hops = {};
    findHops(routes);
    let crossing = 0;
    for (const rt of routes) {
      rt.crossing = [];
      for (let s = 0; s < rt.points.length - 1; s++) {
        const a = rt.points[s], c = rt.points[s + 1];
        const seg = { x0: Math.min(a.x, c.x) - 1, y0: Math.min(a.y, c.y) - 1, x1: Math.max(a.x, c.x) + 1, y1: Math.max(a.y, c.y) + 1 };
        if (rectsIn(index, seg).some(r => r.id !== rt.from && r.id !== rt.to && segmentHitsRect(a, c, r))) rt.crossing.push(s);
      }
      if (rt.crossing.length) crossing++;
    }
    return { routes, crossing };
  }

  // SVG path through orthogonal points with rounded corners and small hops over crossing arrows.
  // hopsAt(i) gives the x positions to hop over on segment i (horizontal segments only).
  function pathD(pts, hopsAt = () => null) {
    const RAD = 7, H = 4.5;
    const len = i => Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    const radius = q => q <= 0 || q >= pts.length - 1 ? 0 : Math.min(RAD, len(q - 1) / 2, len(q) / 2);
    let d = '';
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], l = len(i) || 1, ux = (b.x - a.x) / l, uy = (b.y - a.y) / l;
      const r0 = radius(i), r1 = radius(i + 1);
      const s = { x: a.x + ux * r0, y: a.y + uy * r0 }, e = { x: b.x - ux * r1, y: b.y - uy * r1 };
      if (i === 0) d += `M${s.x},${s.y}`;
      for (const hx of (hopsAt(i) || [])) {
        if ((hx - s.x) * ux <= H || (e.x - hx) * ux <= H) continue;
        d += `L${hx - ux * H},${a.y}A${H},${H} 0 0 ${ux > 0 ? 1 : 0} ${hx + ux * H},${a.y}`;
      }
      d += `L${e.x},${e.y}`;
      if (i + 1 < pts.length - 1) {
        const c = pts[i + 2], l2 = len(i + 1) || 1;
        d += `Q${b.x},${b.y} ${b.x + (c.x - b.x) / l2 * r1},${b.y + (c.y - b.y) / l2 * r1}`;
      }
    }
    return d;
  }
  // Splits a route into runs: normal runs, and runs that pass over a card (drawn dashed with a halo).
  function runs(rt) {
    const cross = new Set(rt.crossing), out = [];
    let start = 0;
    for (let s = 1; s <= rt.points.length - 1; s++) {
      if (s === rt.points.length - 1 || cross.has(s) !== cross.has(start)) { out.push({ from: start, to: s, crossing: cross.has(start) }); start = s; }
    }
    return out;
  }

  // #165: where an arrow's label sits: the middle of its longest straight piece.
  function labelAnchor(pts) {
    let best = null, most = -1;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
      if (len > most) { most = len; best = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
    }
    return best || pts[0];
  }
  return { route, pathD, runs, nearCrossings, labelAnchor, MARGIN, STUB_MIN };
})();
if (typeof module !== 'undefined') module.exports = BoardRouter;

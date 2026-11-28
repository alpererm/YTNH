'use strict';
// Orthogonal arrow routing over a computed layout. Pure geometry, no DOM access.
//
// Arrows travel on a sparse grid whose lines are the box borders (the gutters between boxes) and lines
// just outside every card. A* finds the cheapest path: length, plus a cost per bend, plus extra cost for
// running through a box's interior instead of its border band, plus a very large cost for passing through
// a card. So arrows go around cards whenever any way around exists; a segment that still crosses a card
// is reported so it can be drawn visibly (dashed with a halo) instead of hidden.
const BoardRouter = (() => {
  const L = typeof BoardLayout !== 'undefined' ? BoardLayout : require('./board-layout.js');
  const MARGIN = 7;       // clearance between an arrow and a card (#86: never run along a card's edge)
  const STUB = 18;        // straight piece next to a card, so arrowheads sit on a straight line (#73)
  const PORT_PEN = 200;   // extra cost of leaving/entering a card with only MARGIN of straight line
  const SIDE_PEN = 400;   // extra cost of using another side than the one chosen for an arrow (#76)
  const BEND = 28;        // cost of one bend, in pixels of length
  const INTERIOR = 1.6;   // length multiplier inside a box, away from its borders
  const CROSS = 20000;    // cost of entering a card
  const LANE = 5;         // spacing between parallel arrows sharing a gutter
  const BAND = L.G.PAD - MARGIN; // distance from a box border that still counts as the gutter
  const MAX_POPS = 600000;
  const MAX_NODES = 250000;
  const GREED = 1.25; // heuristic weight: a little greedy, much faster, routes stay near-shortest
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]]; // right, left, down, up
  const REVERSE = [1, 0, 3, 2];

  const rnd = v => Math.round(v * 2) / 2;
  const uniqSorted = vals => [...new Set(vals.map(rnd))].sort((a, b) => a - b);
  function lowerIndex(arr, v) { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m] < v) lo = m + 1; else hi = m; } return lo; }
  const near = (sorted, v, band) => { const i = lowerIndex(sorted, v - band); return i < sorted.length && sorted[i] <= v + band; };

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

  // Spatial index of card rectangles, so each arrow only looks at the cards near it.
  const CELL = 400;
  function buildIndex(layout) {
    const rects = [], buckets = new Map();
    for (const [id, r] of layout.cards) {
      const s = { id, ...L.solid(r) };
      rects.push(s);
      for (let bx = Math.floor(s.x / CELL); bx <= Math.floor((s.x + s.w) / CELL); bx++)
        for (let by = Math.floor(s.y / CELL); by <= Math.floor((s.y + s.h) / CELL); by++) {
          const key = bx + ',' + by;
          if (!buckets.has(key)) buckets.set(key, []);
          buckets.get(key).push(s);
        }
    }
    const colEdges = uniqSorted(layout.cols.flatMap(c => [c.x, c.x + c.w]));
    const rowEdges = uniqSorted(layout.rows.flatMap(r => [r.y, r.y + r.h]));
    return { rects, buckets, colEdges, rowEdges, bounds: { x0: layout.left - 12, y0: layout.top - 12, x1: layout.width + 12, y1: layout.height + 12 } };
  }
  function rectsIn(index, reg) {
    const out = new Set();
    for (let bx = Math.floor(reg.x0 / CELL); bx <= Math.floor(reg.x1 / CELL); bx++)
      for (let by = Math.floor(reg.y0 / CELL); by <= Math.floor(reg.y1 / CELL); by++)
        for (const r of index.buckets.get(bx + ',' + by) || []) if (r.x < reg.x1 && r.x + r.w > reg.x0 && r.y < reg.y1 && r.y + r.h > reg.y0) out.add(r);
    return [...out];
  }

  // The routing grid for one region of the board (the whole board when region is the board's bounds).
  function buildGrid(layout, index, reg) {
    const rects = rectsIn(index, reg);
    const inReg = (v, a, b) => v >= a && v <= b;
    const colEdges = index.colEdges, rowEdges = index.rowEdges;
    const xs = [...colEdges.filter(x => inReg(x, reg.x0, reg.x1)), reg.x0, reg.x1];
    const ys = [...rowEdges.filter(y => inReg(y, reg.y0, reg.y1)), reg.y0, reg.y1];
    for (const r of rects) {
      xs.push(r.x - MARGIN, r.x + r.w + MARGIN, r.x - STUB, r.x + r.w + STUB, r.x + r.w / 2);
      ys.push(r.y - MARGIN, r.y + r.h + MARGIN, r.y - STUB, r.y + r.h + STUB, r.y + r.h / 2);
    }
    const X = uniqSorted(xs).filter(x => inReg(x, reg.x0, reg.x1)), Y = uniqSorted(ys).filter(y => inReg(y, reg.y0, reg.y1)), nx = X.length, ny = Y.length;
    if (nx * ny > MAX_NODES) return null; // too large to search: the caller keeps its smaller-region result
    // blocked[node] = 1 + index of the card whose clearance area contains the node (0 = free).
    const blocked = new Int32Array(nx * ny);
    rects.forEach((r, k) => {
      const i0 = lowerIndex(X, r.x - MARGIN + 0.25), i1 = lowerIndex(X, r.x + r.w + MARGIN - 0.25);
      const j0 = lowerIndex(Y, r.y - MARGIN + 0.25), j1 = lowerIndex(Y, r.y + r.h + MARGIN - 0.25);
      for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) blocked[j * nx + i] = k + 1;
    });
    const inside = layout.cols.length && layout.rows.length;
    const interiorX = X.map(x => inside && x > layout.left && x < layout.width && !near(colEdges, x, BAND));
    const interiorY = Y.map(y => inside && y > layout.top && y < layout.height && !near(rowEdges, y, BAND));
    return { rects, X, Y, nx, ny, blocked, interiorX, interiorY, stamp: new Int32Array(nx * ny * 4), g: new Float64Array(nx * ny * 4), prev: new Int32Array(nx * ny * 4), run: 0 };
  }

  const SIDES = ['r', 'l', 'b', 't']; // side names in direction order: right, left, down (bottom), up (top)
  // The ports of a card: outside the middle of each side, at STUB distance (preferred: the arrow ends in
  // a straight piece) and at MARGIN distance (for tightly packed cards). A chosen side makes the others
  // costlier.
  function ports(grid, r, side = null) {
    const { X, Y, nx } = grid;
    const cx = rnd(r.x + r.w / 2), cy = rnd(r.y + r.h / 2);
    const at = (x, y) => lowerIndex(Y, rnd(y)) * nx + lowerIndex(X, rnd(x));
    const out = [];
    for (const [dist, pen] of [[STUB, 0], [MARGIN, PORT_PEN]]) {
      out.push(
        { node: at(r.x + r.w + dist, cy), dir: 0, edge: { x: r.x + r.w, y: cy }, pen },
        { node: at(r.x - dist, cy), dir: 1, edge: { x: r.x, y: cy }, pen },
        { node: at(cx, r.y + r.h + dist), dir: 2, edge: { x: cx, y: r.y + r.h }, pen },
        { node: at(cx, r.y - dist), dir: 3, edge: { x: cx, y: r.y }, pen });
    }
    if (side) for (const p of out) if (SIDES[p.dir] !== side) p.pen += SIDE_PEN;
    return out;
  }

  function search(grid, from, to, fromSide = null, toSide = null) {
    const { X, Y, nx, ny, blocked, interiorX, interiorY, stamp, g, prev } = grid;
    const run = ++grid.run;
    const starts = ports(grid, from, fromSide), goals = ports(grid, to, toSide);
    // A port may be reached (or left) along the gap beside the card, not only head-on: between tightly
    // packed cards the head-on approach would pass through the neighbour.
    const goalNode = new Map();
    for (const p of goals) if (!goalNode.has(p.node) || goalNode.get(p.node).pen > p.pen) goalNode.set(p.node, p);
    const gx = goals.map(p => X[p.node % nx]), gy = goals.map(p => Y[Math.floor(p.node / nx)]);
    const h = n => { const x = X[n % nx], y = Y[Math.floor(n / nx)]; let m = Infinity; for (let k = 0; k < gx.length; k++) m = Math.min(m, Math.abs(x - gx[k]) + Math.abs(y - gy[k])); return m; };
    const heap = Heap();
    for (const p of starts) {
      for (let d = 0; d < 4; d++) {
        if (d === REVERSE[p.dir]) continue; // never straight back into the card
        const s = p.node * 4 + d;
        const c = (blocked[p.node] ? CROSS : 0) + p.pen + (d === p.dir ? 0 : BEND);
        if (stamp[s] === run && g[s] <= c) continue;
        stamp[s] = run; g[s] = c; prev[s] = -1;
        heap.push(s, c + GREED * h(p.node));
      }
    }
    // Reaching a goal port pushes a "finished" entry carrying that port's extra cost; the route is done
    // when such an entry comes off the heap, so a cheaper port reached a little later still wins.
    const finished = new Map();
    for (let pops = 0; heap.size && pops < MAX_POPS; pops++) {
      const s = heap.pop();
      if (s < 0) return { end: finished.get(s).s, start: starts, goal: finished.get(s).goal };
      const n = s >> 2, d = s & 3, cost = g[s];
      const goal = goalNode.get(n);
      if (goal && d !== goal.dir) { // arriving, not leaving through the card
        const id = -1 - finished.size;
        finished.set(id, { s, goal });
        heap.push(id, cost + goal.pen + (d === REVERSE[goal.dir] ? 0 : BEND));
        continue;
      }
      const i = n % nx, j = (n - i) / nx;
      for (let nd = 0; nd < 4; nd++) {
        if (nd === REVERSE[d]) continue;
        const ni = i + DIRS[nd][0], nj = j + DIRS[nd][1];
        if (ni < 0 || nj < 0 || ni >= nx || nj >= ny) continue;
        const m = nj * nx + ni;
        const len = nd < 2 ? Math.abs(X[ni] - X[i]) : Math.abs(Y[nj] - Y[j]);
        // A segment counts as interior when it runs along an interior line (not a gutter).
        const interior = nd < 2 ? interiorY[j] : interiorX[i];
        let c = cost + len * (interior ? INTERIOR : 1) + (nd !== d ? BEND : 0);
        if (blocked[m]) c += CROSS;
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

  // Routes in a small region around the two cards first; widens the region when the only way through
  // it would cross a card, and finally uses the whole board.
  // #72: when the two cards face each other with nothing in between, the arrow is one straight line,
  // at the middle of the stretch where the cards overlap.
  function straightRoute(index, from, to, k) {
    const free = (a, b) => !rectsIn(index, { x0: Math.min(a.x, b.x) - MARGIN, y0: Math.min(a.y, b.y) - MARGIN, x1: Math.max(a.x, b.x) + MARGIN, y1: Math.max(a.y, b.y) + MARGIN })
      .some(r => r.id !== k.from && r.id !== k.to && segmentHitsRect(a, b, { x: r.x - MARGIN, y: r.y - MARGIN, w: r.w + 2 * MARGIN, h: r.h + 2 * MARGIN }));
    const ok = (fromSide, toSide) => (!k.fromSide || k.fromSide === fromSide) && (!k.toSide || k.toSide === toSide);
    const top = Math.max(from.y, to.y) + 10, bottom = Math.min(from.y + from.h, to.y + to.h) - 10;
    if (top <= bottom) {
      const y = rnd((top + bottom) / 2);
      if (from.x + from.w + 2 * STUB <= to.x && ok('r', 'l')) { const a = { x: from.x + from.w, y }, b = { x: to.x, y }; if (free(a, b)) return [a, b]; }
      if (to.x + to.w + 2 * STUB <= from.x && ok('l', 'r')) { const a = { x: from.x, y }, b = { x: to.x + to.w, y }; if (free(a, b)) return [a, b]; }
    }
    const left = Math.max(from.x, to.x) + 10, right = Math.min(from.x + from.w, to.x + to.w) - 10;
    if (left <= right) {
      const x = rnd((left + right) / 2);
      if (from.y + from.h + 2 * STUB <= to.y && ok('b', 't')) { const a = { x, y: from.y + from.h }, b = { x, y: to.y }; if (free(a, b)) return [a, b]; }
      if (to.y + to.h + 2 * STUB <= from.y && ok('t', 'b')) { const a = { x, y: from.y }, b = { x, y: to.y + to.h }; if (free(a, b)) return [a, b]; }
    }
    return null;
  }

  function routeOne(index, layout, k) {
    const from = L.solid(layout.cards.get(k.from)), to = L.solid(layout.cards.get(k.to));
    const line = straightRoute(index, from, to, k);
    if (line) return { id: k.id, type: k.type, from: k.from, to: k.to, points: line, straight: true };
    const b = index.bounds;
    let found = null, grid = null;
    for (const pad of [360, 1400, Infinity]) {
      const reg = {
        x0: Math.max(b.x0, Math.min(from.x, to.x) - pad), y0: Math.max(b.y0, Math.min(from.y, to.y) - pad),
        x1: Math.min(b.x1, Math.max(from.x + from.w, to.x + to.w) + pad), y1: Math.min(b.y1, Math.max(from.y + from.h, to.y + to.h) + pad)
      };
      const next = buildGrid(layout, index, reg);
      if (!next) break;
      const attempt = search(next, from, to, k.fromSide, k.toSide);
      if (attempt || !found) { grid = next; found = attempt; }
      const whole = reg.x0 === b.x0 && reg.y0 === b.y0 && reg.x1 === b.x1 && reg.y1 === b.y1;
      if ((found && grid.g[found.end] < CROSS) || whole) break;
    }
    let points;
    if (found) {
      const { X, Y, nx, prev } = grid, nodes = [];
      for (let s = found.end; s !== -1; s = prev[s]) nodes.push(s >> 2);
      nodes.reverse();
      const first = found.start.filter(p => p.node === nodes[0]).sort((a, b) => a.pen - b.pen)[0] || found.start[0];
      points = compress([first.edge, ...nodes.map(n => ({ x: X[n % nx], y: Y[Math.floor(n / nx)] })), found.goal.edge]);
    } else {
      const a = { x: from.x + from.w, y: from.y + from.h / 2 }, b = { x: to.x, y: to.y + to.h / 2 }, mx = rnd((a.x + b.x) / 2);
      points = compress([a, { x: mx, y: a.y }, { x: mx, y: b.y }, b]);
    }
    return { id: k.id, type: k.type, from: k.from, to: k.to, points };
  }

  // Several arrows leaving or entering the same side of a card get their own points along that side,
  // ordered by where they come from, instead of sharing the middle.
  function spreadEnds(routes, layout) {
    const SPACING = 12;
    // Two-point routes from the A* search get a middle bend so both ends can move independently.
    // Straight lines (#72) stay straight and keep their own points.
    for (const rt of routes) {
      if (rt.points.length !== 2 || rt.straight) continue;
      const [a, b] = rt.points;
      if (a.y === b.y) { const mx = rnd((a.x + b.x) / 2); rt.points = [a, { x: mx, y: a.y }, { x: mx, y: b.y }, b]; }
      else if (a.x === b.x) { const my = rnd((a.y + b.y) / 2); rt.points = [a, { x: a.x, y: my }, { x: b.x, y: my }, b]; }
    }
    const groups = new Map();
    for (const rt of routes) {
      for (const end of ['start', 'end']) {
        const id = end === 'start' ? rt.from : rt.to;
        const r = L.solid(layout.cards.get(id));
        const pts = rt.points, p = end === 'start' ? pts[0] : pts[pts.length - 1];
        const side = p.x === r.x + r.w ? 'r' : p.x === r.x ? 'l' : p.y === r.y + r.h ? 'b' : 't';
        const key = id + side;
        if (!groups.has(key)) groups.set(key, { r, side, members: [] });
        // Sort key: where the arrow heads after leaving (or before reaching) this side.
        const far = end === 'start' ? pts[Math.min(2, pts.length - 1)] : pts[Math.max(0, pts.length - 3)];
        groups.get(key).members.push({ rt, end, sortBy: side === 'l' || side === 'r' ? far.y : far.x });
      }
    }
    for (const { r, side, members } of groups.values()) {
      if (members.length < 2) continue;
      members.sort((a, b) => a.sortBy - b.sortBy);
      const across = side === 'l' || side === 'r';
      const room = (across ? r.h : r.w) - 16;
      const step = Math.min(SPACING, room / (members.length - 1));
      members.forEach((m, i) => {
        const off = rnd((i - (members.length - 1) / 2) * step);
        const pts = m.rt.points, axis = across ? 'y' : 'x';
        const [i0, i1] = m.end === 'start' ? [0, 1] : [pts.length - 1, pts.length - 2];
        pts[i0][axis] += off;
        pts[i1][axis] += off;
      });
    }
  }

  // #73: removes small jogs next to a card. When the piece into (or out of) a card is offset by only a few
  // pixels from the line before it, the end slides onto that line, if it still meets the card's side.
  function cleanEnds(rt, layout) {
    for (const end of ['start', 'end']) {
      let pts = end === 'end' ? rt.points : rt.points.slice().reverse();
      const n = pts.length;
      if (n < 4) continue;
      const [a, b, c, d] = [pts[n - 4], pts[n - 3], pts[n - 2], pts[n - 1]];
      const jog = Math.abs(c.x - b.x) + Math.abs(c.y - b.y);
      const parallel = (a.y === b.y && c.y === d.y) || (a.x === b.x && c.x === d.x);
      if (!parallel || jog >= 14) continue;
      const r = L.solid(layout.cards.get(end === 'end' ? rt.to : rt.from));
      if (c.y === d.y) { if (b.y < r.y + 8 || b.y > r.y + r.h - 8) continue; c.y = d.y = b.y; }
      else { if (b.x < r.x + 8 || b.x > r.x + r.w - 8) continue; c.x = d.x = b.x; }
      pts = compress(pts);
      rt.points = end === 'end' ? pts : pts.reverse();
    }
  }

  // Parallel arrows on the same line get their own lanes, so overlapping runs stay apart.
  function separateLanes(routes, index) {
    const groups = new Map();
    routes.forEach((rt, ri) => {
      for (let s = 1; s < rt.points.length - 2; s++) {
        const a = rt.points[s], b = rt.points[s + 1], hz = a.y === b.y;
        const key = (hz ? 'h' : 'v') + (hz ? a.y : a.x);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ ri, s, hz, lo: Math.min(hz ? a.x : a.y, hz ? b.x : b.y), hi: Math.max(hz ? a.x : a.y, hz ? b.x : b.y) });
      }
    });
    const moves = [];
    for (const segs of groups.values()) {
      if (segs.length < 2) continue;
      segs.sort((a, b) => a.lo - b.lo);
      const laneEnd = [];
      for (const sg of segs) {
        let lane = laneEnd.findIndex(end => end < sg.lo - 1);
        if (lane < 0) { lane = laneEnd.length; laneEnd.push(sg.hi); } else laneEnd[lane] = sg.hi;
        sg.lane = lane;
      }
      if (laneEnd.length < 2) continue;
      for (const sg of segs) moves.push({ ...sg, off: (sg.lane - (laneEnd.length - 1) / 2) * LANE });
    }
    for (const m of moves) {
      const pts = routes[m.ri].points, axis = m.hz ? 'y' : 'x';
      // Never move a line into a card: limit the shift to the free space on that side (narrow gaps
      // between packed cards may then hold the arrows closer together than LANE).
      const c = pts[m.s][axis];
      const band = m.hz ? { x0: m.lo, x1: m.hi, y0: c - 40, y1: c + 40 } : { x0: c - 40, x1: c + 40, y0: m.lo, y1: m.hi };
      // #86: keep at least MARGIN from any card, so arrows never run along a card's edge; and keep the
      // arrow's own two cards at STUB distance, so its ends stay straight (#73).
      const rt = routes[m.ri];
      let below = Infinity, above = Infinity;
      for (const r of rectsIn(index, band)) {
        const [start, size, lo, hi] = m.hz ? [r.y, r.h, r.x, r.x + r.w] : [r.x, r.w, r.y, r.y + r.h];
        if (hi <= m.lo || lo >= m.hi) continue;
        const need = r.id === rt.from || r.id === rt.to ? STUB : MARGIN;
        if (start + size <= c) above = Math.min(above, c - (start + size) - need);
        else if (start >= c) below = Math.min(below, start - c - need);
      }
      const off = Math.max(-Math.max(0, above), Math.min(Math.max(0, below), m.off));
      pts[m.s][axis] += off;
      pts[m.s + 1][axis] += off;
    }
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
  function route(layout, connections) {
    const usable = connections.filter(k => layout.cards.has(k.from) && layout.cards.has(k.to) && k.from !== k.to);
    if (!usable.length) return { routes: [], crossing: 0 };
    const index = buildIndex(layout);
    const routes = usable.map(k => routeOne(index, layout, k));
    spreadEnds(routes, layout);
    separateLanes(routes, index);
    for (const rt of routes) cleanEnds(rt, layout);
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
    const radius = k => k <= 0 || k >= pts.length - 1 ? 0 : Math.min(RAD, len(k - 1) / 2, len(k) / 2);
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

  return { route, pathD, runs, MARGIN };
})();
if (typeof module !== 'undefined') module.exports = BoardRouter;

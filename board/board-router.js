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
  const MARGIN = 5;       // clearance between an arrow and a card
  const BEND = 28;        // cost of one bend, in pixels of length
  const INTERIOR = 1.6;   // length multiplier inside a box, away from its borders
  const CROSS = 20000;    // cost of entering a card
  const LANE = 5;         // spacing between parallel arrows sharing a gutter
  const BAND = L.G.PAD - MARGIN; // distance from a box border that still counts as the gutter
  const MAX_POPS = 600000;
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

  function buildGrid(layout) {
    const rects = [];
    for (const [id, r] of layout.cards) rects.push({ id, ...L.solid(r) });
    const colEdges = uniqSorted(layout.cols.flatMap(c => [c.x, c.x + c.w]));
    const rowEdges = uniqSorted(layout.rows.flatMap(r => [r.y, r.y + r.h]));
    const xs = [...colEdges, layout.left - 12, layout.width + 12];
    const ys = [...rowEdges, layout.top - 12, layout.height + 12];
    for (const r of rects) {
      xs.push(r.x - MARGIN, r.x + r.w + MARGIN, r.x + r.w / 2);
      ys.push(r.y - MARGIN, r.y + r.h + MARGIN, r.y + r.h / 2);
    }
    const X = uniqSorted(xs), Y = uniqSorted(ys), nx = X.length, ny = Y.length;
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

  // The four ports of a card: just outside the middle of each side, with the direction leaving the card.
  function ports(grid, r) {
    const { X, Y, nx } = grid;
    const cx = rnd(r.x + r.w / 2), cy = rnd(r.y + r.h / 2);
    const at = (x, y) => lowerIndex(Y, rnd(y)) * nx + lowerIndex(X, rnd(x));
    return [
      { node: at(r.x + r.w + MARGIN, cy), dir: 0, edge: { x: r.x + r.w, y: cy } },
      { node: at(r.x - MARGIN, cy), dir: 1, edge: { x: r.x, y: cy } },
      { node: at(cx, r.y + r.h + MARGIN), dir: 2, edge: { x: cx, y: r.y + r.h } },
      { node: at(cx, r.y - MARGIN), dir: 3, edge: { x: cx, y: r.y } }
    ];
  }

  function search(grid, from, to) {
    const { X, Y, nx, ny, blocked, interiorX, interiorY, stamp, g, prev } = grid;
    const run = ++grid.run;
    const starts = ports(grid, from), goals = ports(grid, to);
    const goalState = new Map(goals.map(p => [p.node * 4 + REVERSE[p.dir], p]));
    const gx = goals.map(p => X[p.node % nx]), gy = goals.map(p => Y[Math.floor(p.node / nx)]);
    const h = n => { const x = X[n % nx], y = Y[Math.floor(n / nx)]; let m = Infinity; for (let k = 0; k < 4; k++) m = Math.min(m, Math.abs(x - gx[k]) + Math.abs(y - gy[k])); return m; };
    const heap = Heap();
    for (const p of starts) {
      const s = p.node * 4 + p.dir;
      stamp[s] = run; g[s] = blocked[p.node] ? CROSS : 0; prev[s] = -1;
      heap.push(s, g[s] + h(p.node));
    }
    for (let pops = 0; heap.size && pops < MAX_POPS; pops++) {
      const s = heap.pop(), n = s >> 2, d = s & 3, cost = g[s];
      if (goalState.has(s)) return { end: s, start: starts, goal: goalState.get(s) };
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
        heap.push(t, c + h(m));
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

  function routeOne(grid, layout, k) {
    const from = L.solid(layout.cards.get(k.from)), to = L.solid(layout.cards.get(k.to));
    const found = search(grid, from, to);
    let points;
    if (found) {
      const { X, Y, nx, prev } = grid, nodes = [];
      for (let s = found.end; s !== -1; s = prev[s]) nodes.push(s >> 2);
      nodes.reverse();
      const first = found.start.find(p => p.node === nodes[0]) || found.start[0];
      points = compress([first.edge, ...nodes.map(n => ({ x: X[n % nx], y: Y[Math.floor(n / nx)] })), found.goal.edge]);
    } else {
      const a = { x: from.x + from.w, y: from.y + from.h / 2 }, b = { x: to.x, y: to.y + to.h / 2 }, mx = rnd((a.x + b.x) / 2);
      points = compress([a, { x: mx, y: a.y }, { x: mx, y: b.y }, b]);
    }
    return { id: k.id, type: k.type, from: k.from, to: k.to, points };
  }

  // Parallel arrows on the same line get their own lanes, so overlapping runs stay apart.
  function separateLanes(routes) {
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
      pts[m.s][axis] += m.off;
      pts[m.s + 1][axis] += m.off;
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
    const grid = buildGrid(layout);
    const routes = usable.map(k => routeOne(grid, layout, k));
    separateLanes(routes);
    findHops(routes);
    let crossing = 0;
    for (const rt of routes) {
      rt.crossing = [];
      for (let s = 0; s < rt.points.length - 1; s++) {
        if (grid.rects.some(r => r.id !== rt.from && r.id !== rt.to && segmentHitsRect(rt.points[s], rt.points[s + 1], r))) rt.crossing.push(s);
      }
      if (rt.crossing.length) crossing++;
    }
    return { routes, crossing };
  }

  return { route, MARGIN };
})();
if (typeof module !== 'undefined') module.exports = BoardRouter;

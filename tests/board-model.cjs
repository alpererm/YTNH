// Pure checks for the stand-alone Board (board/*.js): model, query, layout and CSV.
// Run: node tests/board-model.cjs
'use strict';
const assert = require('assert/strict');
const M = require('../board/board-model.js');
const Q = require('../board/board-query.js');
const L = require('../board/board-layout.js');
const R = require('../board/board-router.js');
const IO = require('../board/board-io.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; } catch (e) { console.error('FAIL ' + name + '\n', e); process.exitCode = 1; }
}
const byName = (doc, name) => doc.properties.find(p => p.name === name);
const titled = (doc, t) => doc.cards.find(c => c.values.title === t);

test('normalize converts input per type', () => {
  assert.equal(M.normalize('number', '3,5'), 3.5);
  assert.equal(M.normalize('number', ''), null);
  assert.equal(M.normalize('date', '20/04/2015'), '2015-04-20');
  assert.equal(M.normalize('date', '2015-02-30'), '');
  assert.deepEqual(M.normalize('tags', 'a, b; a'), ['a', 'b']);
  assert.equal(M.normalize('checkbox', 'yes'), true);
});

test('sample validates and round-trips through JSON', () => {
  const doc = M.sample();
  const again = IO.fromJSON(IO.toJSON(doc));
  assert.deepEqual(again, doc);
  assert.throws(() => IO.fromJSON('{"version":99}'), /unsupported version/);
});

test('axis keys: predefined order, then extras, then empty', () => {
  const doc = M.sample();
  const status = byName(doc, 'Status');
  M.addCard(doc, { title: 'x', [status.id]: 'zzz' });
  M.addCard(doc, { title: 'y', [status.id]: '' });
  assert.deepEqual(Q.axisKeys(status, doc.cards), ['todo', 'doing', 'done', 'blocked', 'zzz', '']);
  const cost = byName(doc, 'Cost');
  assert.deepEqual(Q.axisKeys(cost, doc.cards).slice(0, 3), ['0', '80', '120']);
});

test('filter text and terms', () => {
  const doc = M.sample();
  const status = byName(doc, 'Status'), cost = byName(doc, 'Cost');
  const view = M.activeView(doc);
  view.filter = { text: 'api', terms: [] };
  assert.deepEqual(Q.visibleCards(doc, view).map(c => c.values.title), ['Build API']);
  view.filter = { text: '', terms: [{ prop: status.id, op: 'isnot', value: 'done' }, { prop: cost.id, op: 'gt', value: '140' }] };
  assert.deepEqual(Q.visibleCards(doc, view).map(c => c.values.title).sort(), ['Build API', 'Design login page', 'Set up CI']);
});

test('totals by column, row and box', () => {
  const doc = M.sample();
  const view = M.activeView(doc);
  const t = Q.totals(doc, view, doc.cards);
  assert.equal(t.all, 1350);
  assert.equal(t.cols.doing, 650);
  assert.equal(t.rows.Alice, 420);
  assert.equal(t.boxes['doing\u0001Bob'], 500);
});

test('layout: every visible card lies inside its box and cards do not overlap', () => {
  const doc = M.sample();
  for (let i = 0; i < 9; i++) M.addCard(doc, { title: 'extra ' + i, [byName(doc, 'Status').id]: 'todo', [byName(doc, 'Assigned to').id]: 'Alice' });
  const lay = L.compute(doc, M.activeView(doc));
  const rects = [...lay.cards.values()];
  for (const r of rects) {
    const b = lay.boxes.get(r.box);
    assert.ok(r.x >= b.x && r.y >= b.y && r.x + r.w <= b.x + b.w && r.y + r.h <= b.y + b.h, 'card inside its box');
  }
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) assert.ok(!L.overlaps(rects[i], rects[j]), 'no overlap');
});

const slotX = (lay, id) => { const r = lay.cards.get(id), b = lay.boxes.get(r.box); return (r.x - b.x - b.ox) / (lay.cardW + L.G.GAP); };
const slotY = (lay, id) => { const r = lay.cards.get(id), b = lay.boxes.get(r.box); return (r.y - b.y - b.oy) / (lay.cardH + L.G.GAP); };

test('#74 manual slots are kept per axis pair and survive a swap and back', () => {
  const doc = M.sample();
  const view = M.activeView(doc);
  const card = titled(doc, 'Build API');
  const status = byName(doc, 'Status'), who = byName(doc, 'Assigned to');
  const other = M.addCard(doc, { title: 'other', [status.id]: card.values[status.id], [who.id]: card.values[who.id] });
  M.setPosition(view, other.id, { c: 0, r: 0 });
  M.setPosition(view, card.id, { c: 2, r: 1 });
  let lay = L.compute(doc, view);
  // #143: a card keeps the cell it was dropped in.
  assert.deepEqual([slotX(lay, card.id), slotY(lay, card.id)], [2, 1], 'the cell it was dropped in');
  assert.ok(lay.boxes.get(lay.cards.get(card.id).box).w >= L.G.PAD * 2 + 3 * lay.cardW + 2 * L.G.GAP, 'box grows to hold the cell');
  [view.x, view.y] = [view.y, view.x];
  lay = L.compute(doc, view);
  assert.ok(slotX(lay, card.id) <= 1 && slotY(lay, card.id) <= 1, 'no slot stored for the swapped pair: packed automatically');
  [view.x, view.y] = [view.y, view.x];
  lay = L.compute(doc, view);
  assert.deepEqual([slotX(lay, card.id), slotY(lay, card.id)], [2, 1]);
});

test('#74 #75 every card sits in a slot and no two cards share one or overlap', () => {
  const doc = M.sample();
  const view = M.activeView(doc);
  const status = byName(doc, 'Status'), who = byName(doc, 'Assigned to');
  const a = M.addCard(doc, { title: 'a', [status.id]: 'todo', [who.id]: 'Bob' });
  const b = M.addCard(doc, { title: 'b', [status.id]: 'todo', [who.id]: 'Bob' });
  M.setPosition(view, a.id, { c: 0, r: 0 });
  M.setPosition(view, b.id, { c: 0, r: 0 }); // same slot asked twice
  view.positions[M.positionKey(view)][titled(doc, 'Review copy').id] = { dx: 230, dy: 20 }; // an older pixel position
  const lay = L.compute(doc, view);
  const rects = [...lay.cards.values()];
  for (const [id] of lay.cards) assert.ok(Number.isInteger(slotX(lay, id)) && Number.isInteger(slotY(lay, id)), 'on the grid');
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) assert.ok(!L.overlaps(rects[i], rects[j]), 'no overlap');
  assert.deepEqual([slotX(lay, a.id), slotY(lay, a.id)], [0, 0]);
  assert.notDeepEqual([slotX(lay, b.id), slotY(lay, b.id)], [0, 0], 'the second one moves to a free slot');
  assert.deepEqual([slotX(lay, titled(doc, 'Review copy').id), slotY(lay, titled(doc, 'Review copy').id)], [1, 0], 'pixel position becomes the nearest slot');
});

test('#75 dropping onto a taken slot uses the nearest free one', () => {
  const doc = M.sample();
  const view = M.activeView(doc);
  const lay = L.compute(doc, view);
  const id = titled(doc, 'Build API').id;
  const r = lay.cards.get(id), box = lay.boxes.get(r.box);
  const other = M.addCard(doc, {}); void other;
  const pos = L.slotFor(lay, box, r.x + 5, r.y + 5); // onto Build API's own slot, not moving it
  assert.notDeepEqual(pos, { c: 0, r: 0 });
  assert.deepEqual(L.slotFor(lay, box, r.x + 5, r.y + 5, new Set([id])), { c: 0, r: 0 }, 'its own slot is free while it moves');
  const taken = new Set();
  const first = L.slotFor(lay, box, r.x, r.y, new Set([id]), taken), second = L.slotFor(lay, box, r.x, r.y, new Set([id]), taken);
  assert.notDeepEqual(first, second, 'two cards dropped together get two slots');
});

test('#93 a card dropped onto another card in its own box swaps places with it', () => {
  const doc = M.sample();
  const view = M.activeView(doc);
  const status = byName(doc, 'Status'), who = byName(doc, 'Assigned to');
  const a = M.addCard(doc, { title: 'a', [status.id]: 'todo', [who.id]: 'Bob' });
  const lay = L.compute(doc, view);
  const review = titled(doc, 'Review copy').id, ra = lay.cards.get(a.id), rr = lay.cards.get(review);
  const box = lay.boxes.get(ra.box);
  const swap = L.swapTarget(lay, box, a.id, rr.x + 5, rr.y + 5);
  assert.deepEqual(swap, { owner: review, cell: rr.slot, back: ra.slot });
  assert.equal(L.swapTarget(lay, box, a.id, ra.x, ra.y), null, 'onto its own cell: no swap');
  const other = lay.boxes.get(lay.cards.get(titled(doc, 'Build API').id).box);
  assert.equal(L.swapTarget(lay, other, a.id, other.x + 20, other.y + 20), null, 'another box: no swap');
  M.setPosition(view, a.id, swap.cell);
  M.setPosition(view, swap.owner, swap.back);
  const after = L.compute(doc, view);
  assert.deepEqual([after.cards.get(a.id).slot, after.cards.get(review).slot], [rr.slot, ra.slot]);
});

test('sorting inside boxes ignores manual slots without deleting them', () => {
  const doc = M.sample();
  const view = M.activeView(doc);
  const card = titled(doc, 'Build API');
  M.setPosition(view, card.id, { c: 2, r: 2 });
  view.inBox = byName(doc, 'Priority').id;
  const lay = L.compute(doc, view);
  assert.deepEqual([slotX(lay, card.id), slotY(lay, card.id)], [0, 0]);
  assert.ok(view.positions[M.positionKey(view)][card.id]);
});

test('rename, reorder and delete properties keep views consistent', () => {
  const doc = M.sample();
  const view = M.activeView(doc);
  const status = byName(doc, 'Status');
  M.renameValue(doc, status.id, 'doing', 'in progress');
  assert.equal(titled(doc, 'Build API').values[status.id], 'in progress');
  assert.equal(status.values[1], 'in progress');
  M.setValueOrder(doc, status.id, ['done', 'todo', 'in progress', 'blocked']);
  assert.deepEqual(Q.axisKeys(status, doc.cards), ['done', 'todo', 'in progress', 'blocked']);
  M.deleteProperty(doc, status.id);
  assert.equal(view.x, null);
  assert.ok(!(status.id in doc.cards[0].values));
  assert.throws(() => M.deleteProperty(doc, 'title'));
});

test('changing a property type converts card values', () => {
  const doc = M.sample();
  const cost = byName(doc, 'Cost');
  M.updateProperty(doc, cost.id, { type: 'text' });
  assert.equal(titled(doc, 'Build API').values[cost.id], '500');
  M.updateProperty(doc, cost.id, { type: 'number' });
  assert.equal(titled(doc, 'Build API').values[cost.id], 500);
});

test('history undo and redo', () => {
  let doc = M.sample();
  const hist = M.History();
  hist.record(doc);
  M.deleteCards(doc, [doc.cards[0].id]);
  assert.equal(doc.cards.length, 5);
  doc = hist.undo(doc);
  assert.equal(doc.cards.length, 6);
  doc = hist.redo(doc);
  assert.equal(doc.cards.length, 5);
});

test('CSV import (Hyper Plan sample shape), merge and export', () => {
  const csv = 'Name,Person,Status,Priority,Duration,Due,Notes,Links\r\n' +
    'office floor plan,Andy,done,low,4.5,20/04/2015,"Has a ""quote"", and comma",\r\n' +
    'review staff benefits,Claire,doing,low,4.5,,,\r\n';
  const doc = IO.importCSV(csv);
  assert.equal(doc.properties[0].name, 'Name');
  assert.equal(byName(doc, 'Duration').type, 'number');
  assert.equal(byName(doc, 'Due').type, 'date');
  assert.equal(doc.cards[0].values[byName(doc, 'Due').id], '2015-04-20');
  assert.equal(doc.cards[0].notes, 'Has a "quote", and comma');
  assert.deepEqual(byName(doc, 'Person').values, ['Andy', 'Claire']);
  IO.importCSV('Name,Person,Extra\r\nnew task,Bob,1\r\n', doc);
  assert.equal(doc.cards.length, 3);
  assert.equal(doc.cards[2].values[byName(doc, 'Person').id], 'Bob');
  assert.ok(byName(doc, 'Extra'));
  const again = IO.importCSV(IO.exportCSV(doc));
  assert.equal(again.cards.length, 3);
  assert.equal(again.cards[0].notes, 'Has a "quote", and comma');
  M.validate(doc);
});

// ---- Spanning cards (range values) ----
function spanBoard() {
  const doc = M.sample();
  const status = byName(doc, 'Status'), who = byName(doc, 'Assigned to');
  return { doc, status, who, view: M.activeView(doc) };
}

test('range values normalize: order, collapse and unsupported types', () => {
  assert.deepEqual(M.normalize('number', { from: '5', to: '2' }), { from: 2, to: 5 });
  assert.equal(M.normalize('date', { from: '2026-01-05', to: '2026-01-05' }), '2026-01-05');
  assert.equal(M.normalize('text', { from: 'todo', to: '' }), 'todo');
  assert.deepEqual(M.normalize('text', { from: 'done', to: 'todo' }), { from: 'done', to: 'todo' }, 'text keeps axis order');
  assert.equal(M.normalize('checkbox', { from: true, to: false }), true);
});

test('a card spanning columns covers the right keys and sits in a track above single cards', () => {
  const { doc, status, who, view } = spanBoard();
  const c = titled(doc, 'Build API');
  M.setValue(doc, c.id, status.id, { from: 'doing', to: 'blocked' });
  const under = M.addCard(doc, { title: 'under', [status.id]: 'done', [who.id]: 'Bob' });
  const lay = L.compute(doc, view);
  const r = lay.cards.get(c.id);
  assert.deepEqual(Q.cardKeys(status, c, lay.xKeys), ['doing', 'done', 'blocked']);
  assert.deepEqual([r.span.x0, r.span.x1], [1, 3]);
  const first = lay.cols[1], last = lay.cols[3];
  const mid = col => col.x + col.w / 2;
  assert.equal(r.x, mid(first), '#82 starts in the middle of the first cell');
  assert.equal(r.x + r.w, mid(last), '#82 ends in the middle of the last cell');
  assert.ok(r.w > lay.cols[2].w, 'stretches across three columns');
  const bob = lay.rows[lay.yKeys.indexOf('Bob')];
  assert.ok(r.y >= bob.y && r.y + r.h <= bob.y + bob.h, 'inside the Bob row');
  assert.ok(lay.cards.get(under.id).y >= r.y + r.h, 'a single card in a covered box goes below the track');
  assert.equal(lay.cards.get(titled(doc, 'Review copy').id).y, bob.y + L.G.PAD, 'a box the span does not cover is not pushed down');
  assert.equal(Q.keyOf(who, c.values[who.id]), 'Bob');
});

test('spans in one row share tracks when they do not overlap, stack when they do', () => {
  const { doc, status, who, view } = spanBoard();
  const a = M.addCard(doc, { title: 'a', [status.id]: { from: 'todo', to: 'doing' }, [who.id]: 'Alice' });
  const b = M.addCard(doc, { title: 'b', [status.id]: { from: 'done', to: 'blocked' }, [who.id]: 'Alice' });
  const c = M.addCard(doc, { title: 'c', [status.id]: { from: 'doing', to: 'done' }, [who.id]: 'Alice' });
  const lay = L.compute(doc, view);
  const [ra, rb, rc] = [a, b, c].map(x => lay.cards.get(x.id));
  assert.equal(ra.y, rb.y, 'a and b share a track');
  assert.ok(rc.y > ra.y, 'c overlaps both, so it gets the next track');
  const all = [...lay.cards.values()];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(!L.overlaps(all[i], all[j]), 'no overlap');
});

test('a card spanning rows uses a lane and leaves room for single cards', () => {
  const { doc, who, view } = spanBoard();
  const c = titled(doc, 'Design login page');
  M.setValue(doc, c.id, who.id, { from: 'Alice', to: 'Charlie' });
  const lay = L.compute(doc, view);
  const r = lay.cards.get(c.id);
  assert.deepEqual([r.span.y0, r.span.y1], [0, 2]);
  assert.equal(r.kind, 'down');
  assert.ok(r.h > lay.rows[1].h, 'stretches across the middle row');
  assert.ok(r.y > lay.rows[0].y + lay.rows[0].h / 2 - 1 && r.y + r.h < lay.rows[2].y + lay.rows[2].h / 2 + 1, 'from the middle of the first row to the middle of the last');
  assert.deepEqual(L.check(lay), []);
  for (const [id, rect] of lay.cards) if (id !== c.id && rect.span.x0 === 0) assert.ok(rect.x >= r.x + r.w || rect.x + rect.w <= r.x, 'cards in the column use the other cell column');
});

test('#75 spanning columns and rows: one rectangle across the shared corner, covering no other card', () => {
  const { doc, status, who, view } = spanBoard();
  const c = M.addCard(doc, { title: 'big', [status.id]: { from: 'todo', to: 'doing' }, [who.id]: { from: 'Alice', to: 'Bob' } });
  const lay = L.compute(doc, view);
  const pieces = [...lay.cards.values()].filter(r => r.card === c.id);
  assert.equal(pieces.length, 1);
  assert.equal(pieces[0].kind, 'rect');
  const r = pieces[0];
  assert.ok(r.x < lay.cols[1].x && r.x + r.w > lay.cols[1].x, 'sits across the column border');
  assert.ok(r.y < lay.rows[1].y && r.y + r.h > lay.rows[1].y, 'sits across the row border');
  assert.deepEqual(L.check(lay), [], 'covers no other card');
  // Around a box that has cards of its own (in the middle of a 3×3 stretch) it is shown once, framed.
  const big = M.addCard(doc, { title: 'huge', [status.id]: { from: 'todo', to: 'done' }, [who.id]: { from: 'Alice', to: 'Charlie' } });
  const lay2 = L.compute(doc, view);
  const pieces2 = [...lay2.cards.values()].filter(x => x.card === big.id);
  assert.equal(pieces2.length, 1, 'shown once, not as copies');
  assert.ok(pieces2[0].framed);
  assert.ok(lay2.frames.some(f => f.card === big.id && f.w > lay2.cols[0].w * 2), 'with a frame around the boxes it covers');
  assert.deepEqual(L.check(lay2), []);
});

test('totals count a spanning card fully per box, or split when the property says so', () => {
  const { doc, status, view } = spanBoard();
  const cost = byName(doc, 'Cost');
  const c = titled(doc, 'Build API'); // 500, Bob
  M.setValue(doc, c.id, status.id, { from: 'todo', to: 'done' });
  let t = Q.totals(doc, view, doc.cards);
  assert.equal(t.cols.todo, 300 + 80 + 500);
  assert.equal(t.boxes['done\u0001Bob'], 500);
  assert.equal(t.rows.Bob, 500 + 80, 'row counts it once');
  assert.equal(t.all, 1350);
  M.updateProperty(doc, cost.id, { totalSplit: true });
  t = Q.totals(doc, view, doc.cards);
  assert.ok(Math.abs(t.boxes['done\u0001Bob'] - 500 / 3) < 1e-9);
  assert.ok(Math.abs(t.cols.todo - (380 + 500 / 3)) < 1e-9);
});

test('filters, sorting and renames handle ranges', () => {
  const { doc, status, view } = spanBoard();
  const c = titled(doc, 'Build API');
  M.setValue(doc, c.id, status.id, { from: 'todo', to: 'done' });
  view.filter = { text: '', terms: [{ prop: status.id, op: 'is', value: 'done' }] };
  assert.ok(Q.visibleCards(doc, view).includes(c));
  M.renameValue(doc, status.id, 'done', 'finished');
  assert.deepEqual(c.values[status.id], { from: 'todo', to: 'finished' });
  const due = byName(doc, 'Due');
  M.setValue(doc, c.id, due.id, { from: '2026-12-10', to: '2026-12-01' });
  assert.deepEqual(c.values[due.id], { from: '2026-12-01', to: '2026-12-10' });
  view.filter = { text: '', terms: [{ prop: due.id, op: 'gt', value: '2026-12-05' }] };
  assert.ok(Q.visibleCards(doc, view).includes(c), 'after: by the end of the range');
});

test('CSV round-trips ranges', () => {
  const { doc, status } = spanBoard();
  const c = titled(doc, 'Build API');
  M.setValue(doc, c.id, status.id, { from: 'todo', to: 'done' });
  M.setValue(doc, c.id, byName(doc, 'Due').id, { from: '2026-12-01', to: '2026-12-09' });
  const csv = IO.exportCSV(doc);
  assert.match(csv, /todo\.\.done/);
  const again = IO.importCSV(csv);
  const c2 = again.cards.find(x => x.values.title === 'Build API');
  assert.deepEqual(c2.values[byName(again, 'Status').id], { from: 'todo', to: 'done' });
  assert.equal(byName(again, 'Due').type, 'date');
  assert.deepEqual(c2.values[byName(again, 'Due').id], { from: '2026-12-01', to: '2026-12-09' });
});

// ---- Date grouping ----
test('ISO weeks, bin starts and ends, month shifts', () => {
  assert.equal(Q.binKey('week', '2026-12-28'), '2026-W53');
  assert.equal(Q.binKey('week', '2027-01-03'), '2026-W53');
  assert.equal(Q.binKey('week', '2027-01-04'), '2027-W01');
  assert.equal(Q.binStart('week', '2026-W49'), '2026-11-30');
  assert.equal(Q.binEnd('week', '2026-W49'), '2026-12-06');
  assert.equal(Q.binEnd('quarter', '2026-Q4'), '2026-12-31');
  assert.equal(Q.binEnd('month', '2028-02'), '2028-02-29');
  assert.equal(Q.shiftDate('month', '2026-01-31', 1), '2026-02-28');
});

test('a grouped date axis is a continuous timeline with readable labels', () => {
  const doc = M.sample();
  const due = byName(doc, 'Due');
  M.addCard(doc, { title: 'later', [due.id]: '2027-01-20' });
  const keys = Q.axisKeys(due, doc.cards);
  assert.equal(keys[0], '2026-W48');
  assert.equal(keys[keys.length - 1], '2027-W03');
  assert.equal(keys.length, 9, 'W48–W53 of 2026 and W01–W03 of 2027, gaps included');
  assert.equal(Q.label(due, '2026-W49'), 'W49 2026');
  assert.equal(Q.display(due, '2026-12-02').includes('2026'), true, 'cards still show the exact date');
  M.updateProperty(doc, due.id, { bin: 'month' });
  assert.deepEqual(Q.axisKeys(due, doc.cards), ['2026-11', '2026-12', '2027-01']);
});

test('ranges span bins; moving keeps exact days; stretching keeps the unchanged end', () => {
  const doc = M.sample();
  const due = byName(doc, 'Due');
  const view = doc.views.find(v => v.name === 'Timeline by week');
  const lay = L.compute(doc, view);
  const api = titled(doc, 'Build API'); // 2026-11-30 .. 2026-12-11 = W49..W50
  const r = lay.cards.get(api.id);
  assert.deepEqual([lay.xKeys[r.span.x0], lay.xKeys[r.span.x1]], ['2026-W49', '2026-W50']);
  // Move one week right: both ends shift by 7 days.
  assert.deepEqual(Q.shiftValue(due, lay.xKeys, api.values[due.id], r.span.x0, r.span.x1, 1), { from: '2026-12-07', to: '2026-12-18' });
  // Stretch the right edge to W51: start kept, end becomes the last day of W51.
  assert.deepEqual(Q.spanValue(due, lay.xKeys, api.values[due.id], r.span.x0, r.span.x0 + 2), { from: '2026-11-30', to: '2026-12-20' });
  // Shrink back to one week: the exact start date stays.
  assert.equal(Q.spanValue(due, lay.xKeys, api.values[due.id], r.span.x0, r.span.x0), '2026-11-30');
  // A single date moved two weeks keeps its weekday.
  assert.equal(Q.shiftValue(due, lay.xKeys, '2026-12-02', 1, 1, 2), '2026-12-16');
  // Dropping a dateless card into a week gives it that week's Monday.
  assert.equal(Q.keyToValue(due, '2026-W50'), '2026-12-07');
});

// ---- Arrows ----
const hits = (a, b, r) => a.y === b.y
  ? a.y > r.y && a.y < r.y + r.h && Math.max(a.x, b.x) > r.x && Math.min(a.x, b.x) < r.x + r.w
  : a.x > r.x && a.x < r.x + r.w && Math.max(a.y, b.y) > r.y && Math.min(a.y, b.y) < r.y + r.h;
function checkRoutes(lay, routes) {
  for (const rt of routes) {
    const pts = rt.points;
    for (let s = 0; s < pts.length - 1; s++) {
      assert.ok(pts[s].x === pts[s + 1].x || pts[s].y === pts[s + 1].y, 'segments are horizontal or vertical');
      const through = [...lay.cards].filter(([id, r]) => id !== rt.from && id !== rt.to && hits(pts[s], pts[s + 1], L.solid(r)));
      assert.equal(through.length > 0, rt.crossing.includes(s), 'a segment is flagged exactly when it passes through a card');
    }
    // #86: away from every other card by at least the clearance (except where flagged as crossing).
    for (let s = 0; s < pts.length - 1; s++) {
      if (rt.crossing.includes(s)) continue;
      for (const [id, r] of lay.cards) {
        if (id === rt.from || id === rt.to || r.card === rt.from || r.card === rt.to) continue;
        const m = R.MARGIN - 1, q = L.solid(r);
        assert.ok(!hits(pts[s], pts[s + 1], { x: q.x - m, y: q.y - m, w: q.w + 2 * m, h: q.h + 2 * m }), 'keeps clear of other cards');
      }
    }
    // #73: the piece into the target card is straight for a while, so the arrowhead sits on a line.
    const last = Math.abs(pts[pts.length - 1].x - pts[pts.length - 2].x) + Math.abs(pts[pts.length - 1].y - pts[pts.length - 2].y);
    if (!rt.crossing.length) assert.ok(last >= R.STUB_MIN, 'straight end of ' + last + 'px');
    const onEdge = (p, r) => (p.x === r.x || p.x === r.x + r.w) && p.y >= r.y && p.y <= r.y + r.h || (p.y === r.y || p.y === r.y + r.h) && p.x >= r.x && p.x <= r.x + r.w;
    assert.ok(onEdge(pts[0], L.solid(lay.cards.get(rt.from))), 'starts on the edge of its card');
    assert.ok(onEdge(pts[pts.length - 1], L.solid(lay.cards.get(rt.to))), 'ends on the edge of its card');
  }
}

test('#102 moving an end of an arrow to another card or side', () => {
  const doc = M.sample();
  const a = titled(doc, 'Review copy').id, b = titled(doc, 'Set up CI').id, c = doc.cards.find(x => x.id !== a && x.id !== b).id;
  const k = M.addConnection(doc, a, b, 'before', { fromSide: 'r', toSide: 'l' });
  assert.ok(M.moveConnectionEnd(doc, k.id, 'to', c, 't'), 'moves the end to another card');
  assert.deepEqual([k.from, k.to, k.fromSide, k.toSide], [a, c, 'r', 't']);
  assert.ok(M.moveConnectionEnd(doc, k.id, 'from', a, null), 'the same card with an automatic side');
  assert.equal(k.fromSide, undefined);
  assert.equal(M.moveConnectionEnd(doc, k.id, 'from', c), false, 'no arrow from a card to itself');
  M.addConnection(doc, a, b, 'before');
  assert.equal(M.moveConnectionEnd(doc, k.id, 'to', b), false, 'no duplicate arrow');
  assert.equal(k.to, c);
});

test('#108 amounts per period: a card gets one amount per year its dates cover; totals count them per year', () => {
  const doc = M.blank();
  const due = M.addProperty(doc, 'Due', 'date'), cost = M.addProperty(doc, 'Cost', 'number');
  M.updateProperty(doc, due.id, { bin: 'year' });
  M.updateProperty(doc, cost.id, { per: due.id });
  assert.equal(M.prop(doc, cost.id).per, due.id);
  const c = M.addCard(doc, { [due.id]: { from: '2026-03-01', to: '2028-06-30' }, title: 'Project' });
  const other = M.addCard(doc, { [due.id]: '2027-05-05', [cost.id]: 7 });
  assert.deepEqual(Q.periodAmounts(doc, cost, c).map(a => a.key), ['2026', '2027', '2028']);
  M.setAmount(doc, c.id, cost.id, '2026', '100');
  M.setAmount(doc, c.id, cost.id, '2027', 50);
  M.setAmount(doc, c.id, cost.id, '2028', 25);
  assert.equal(c.values[cost.id], 175, 'the card value is the sum');
  const view = M.activeView(doc);
  Object.assign(view, { x: due.id, y: null, total: cost.id });
  const t = Q.totals(doc, view, doc.cards);
  assert.deepEqual([t.cols['2026'], t.cols['2027'], t.cols['2028']], [100, 57, 25], 'each year counts its own amount');
  assert.equal(t.all, 182);
  // Status as columns: the card counts its sum.
  view.x = doc.properties[1].id;
  assert.equal(Q.totals(doc, view, doc.cards).cols.todo, 182);
  // Clearing an amount, typing one value for the whole card, saving and loading.
  M.setAmount(doc, c.id, cost.id, '2028', '');
  assert.equal(c.values[cost.id], 150);
  const back = M.validate(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(back.cards.find(x => x.id === c.id).amounts, { [cost.id]: { 2026: 100, 2027: 50 } });
  M.setValue(doc, c.id, cost.id, 30);
  assert.equal(c.amounts, undefined, 'one value for the whole card replaces the amounts');
  // Counting per another date property drops amounts that no longer fit.
  M.setAmount(doc, c.id, cost.id, '2026', 9);
  M.updateProperty(doc, cost.id, { per: null });
  assert.equal(c.amounts, undefined);
  assert.equal(c.values[cost.id], 9);
  M.updateProperty(doc, cost.id, { per: due.id });
  M.deleteProperty(doc, due.id);
  assert.equal(M.prop(doc, cost.id).per, null, 'deleting the date property turns it off');
});

test('boards made before the Both ends default get it once', () => {
  const old = M.blank();
  delete old.bothEnds;
  old.connectionTypes = old.connectionTypes.filter(t => t.heads !== 'both');
  const loaded = M.validate(JSON.parse(JSON.stringify(old)));
  assert.equal(loaded.connectionTypes.filter(t => t.heads === 'both').length, 1, 'added on opening');
  M.deleteConnectionType(loaded, loaded.connectionTypes.find(t => t.heads === 'both').id);
  const again = M.validate(JSON.parse(JSON.stringify(loaded)));
  assert.equal(again.connectionTypes.some(t => t.heads === 'both'), false, 'stays deleted');
  assert.equal(M.validate(JSON.parse(JSON.stringify(M.blank()))).connectionTypes.length, 3, 'new boards are not given a second one');
});

test('the tutorial board is valid, lays out cleanly and every lesson has steps', () => {
  const T = require('../board/board-tutorial.js');
  const doc = T.create(new Date(2026, 10, 29));
  assert.deepEqual(M.validate(JSON.parse(JSON.stringify(doc))).cards.length, doc.cards.length, 'round-trips');
  for (const v of doc.views) {
    const lay = L.compute(doc, v);
    assert.deepEqual(L.check(lay), [], 'view ' + v.name + ' lays out cleanly');
    R.route(lay, doc.connections);
  }
  const titleId = doc.properties[0].id;
  assert.ok(doc.cards.every(c => c.notes.trim()), 'every card has steps');
  const chapter = doc.properties.find(p => p.name === 'Chapter');
  assert.equal(new Set(doc.cards.map(c => M.startOf(c.values[chapter.id]))).size, T.CHAPTERS.length, 'every chapter has cards');
  assert.deepEqual(doc.cards.filter(c => Q.lateBy(doc, c, '2026-11-29').length).map(c => c.values[titleId]), ['I am late']);
  assert.equal(Q.dateConflicts(doc).size, 1, 'the arrow from A to B goes against the dates');
});

test('counting cards, hiding empty columns, compact cards, column limits', () => {
  const doc = M.sample(), v = M.activeView(doc);
  v.total = M.COUNT;
  const t = Q.totals(doc, v, doc.cards);
  assert.equal(t.all, doc.cards.length, 'each card counts once overall');
  const status = doc.properties.find(p => p.name === 'Status');
  doc.cards.filter(c => c.values[status.id] === 'blocked').forEach(c => { c.values[status.id] = 'todo'; });
  v.x = status.id;
  assert.ok(L.compute(doc, v).xKeys.includes('blocked'), 'empty column shown by default');
  v.hideEmpty = { x: true, y: false };
  assert.ok(!L.compute(doc, v).xKeys.includes('blocked'), 'empty column hidden');
  v.cardSize = 'compact';
  assert.ok(L.cardHeight(v) < L.cardHeight({ ...v, cardSize: undefined }), 'compact cards are shorter');
  v.limits = { [status.id + '\u0001todo']: 2, bad: -1 };
  const back = M.validate(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(M.activeView(back).limits, { [status.id + '\u0001todo']: 2 }, 'limits keep positive whole numbers');
  assert.equal(M.activeView(back).total, M.COUNT, 'count total survives loading');
});

test('deadlines: late cards and arrows against the dates', () => {
  const doc = M.sample();
  const due = doc.properties.find(p => p.name === 'Due'), status = doc.properties.find(p => p.name === 'Status');
  assert.equal(Q.lateBy(doc, doc.cards[0], '2030-01-01').length, 0, 'no deadline, never late');
  M.updateProperty(doc, due.id, { deadline: { done: status.id, value: 'done' } });
  const late = doc.cards.filter(c => Q.lateBy(doc, c, '2030-01-01').length);
  assert.ok(late.length && late.every(c => c.values[status.id] !== 'done'), 'past and not done is late');
  const before = doc.connections.filter(k => k.type === 'before');
  const [k] = before;
  M.card(doc, k.from).values[due.id] = '2031-01-01';
  M.card(doc, k.to).values[due.id] = '2030-06-01';
  assert.ok(Q.dateConflicts(doc).has(k.id), 'a "before" arrow to an earlier deadline is flagged');
  M.updateConnectionType(doc, 'before', { ordered: false });
  assert.equal(Q.dateConflicts(doc).has(k.id), false, 'not checked when the type does not mean before');
  M.deleteProperty(doc, status.id);
  assert.deepEqual(M.prop(doc, due.id).deadline, { done: null, value: null }, 'deleting the done property keeps the deadline');
});

test('#114 reordering values keeps their colours; #115 text sizes size cards and headers', () => {
  const doc = M.sample(), status = doc.properties.find(p => p.name === 'Status');
  const before = Object.fromEntries(status.values.map(v => [v, Q.colorOf(status, v)]));
  M.updateProperty(doc, status.id, { values: status.values.slice().reverse() });
  for (const v of status.values) assert.equal(Q.colorOf(status, v), before[v], v + ' keeps its colour');
  const v = M.activeView(doc);
  const h0 = L.cardHeight(v), hd0 = L.headerSizes(v);
  assert.equal(h0, 56 + 20 * v.labels.length, 'default card height unchanged');
  v.fonts = { title: 20, field: 16, head: 26, axis: 24, bad: 99 };
  assert.ok(L.cardHeight(v) > h0, 'bigger text, taller cards');
  assert.ok(L.headerSizes(v).colHeadH > hd0.colHeadH && L.headerSizes(v).colAxisH > hd0.colAxisH, 'headers grow');
  v.fonts.title = 99;
  assert.deepEqual(M.activeView(M.validate(JSON.parse(JSON.stringify(doc)))).fonts, { axis: 24, head: 26, field: 16 }, 'sizes outside 9–32 are dropped');
});

test('stretched cards keep the line or lane they were placed in, and forget it when their range changes', () => {
  const doc = M.blank(), status = doc.properties[1];
  M.updateProperty(doc, status.id, { values: ['todo', 'doing', 'done'] });
  const who = M.addProperty(doc, 'Who', 'text', { values: ['Alice', 'Bob', 'Charlie'] });
  const v = M.activeView(doc); Object.assign(v, { x: status.id, y: who.id });
  const across = t => M.addCard(doc, { title: t, [status.id]: { from: 'todo', to: 'doing' }, [who.id]: 'Alice' });
  const a = across('A'), b = across('B');
  const down = t => M.addCard(doc, { title: t, [status.id]: 'done', [who.id]: { from: 'Alice', to: 'Bob' } });
  const c = down('C'), d = down('D');
  const track = (lay, card) => lay.cards.get(card.id).track;
  let lay = L.compute(doc, v);
  assert.deepEqual([track(lay, a), track(lay, b)], [0, 1], 'across: first free lines');
  assert.deepEqual([track(lay, c), track(lay, d)], [0, 1], 'down: first free lanes');
  // Swap: A takes line 1, B line 0; D takes lane 0, C lane 1.
  M.setSpanPlace(v, a.id, { row: 1, span: L.spanSig(lay, lay.cards.get(a.id).span) });
  M.setSpanPlace(v, b.id, { row: 0, span: L.spanSig(lay, lay.cards.get(b.id).span) });
  M.setSpanPlace(v, d.id, { lane: 0, span: L.spanSig(lay, lay.cards.get(d.id).span) });
  M.setSpanPlace(v, c.id, { lane: 1, span: L.spanSig(lay, lay.cards.get(c.id).span) });
  lay = L.compute(doc, v);
  assert.deepEqual([track(lay, a), track(lay, b), track(lay, c), track(lay, d)], [1, 0, 1, 0], 'remembered spots are taken');
  assert.deepEqual(L.check(lay), []);
  // A single card in the way makes room; a line below empty lines is not kept (#128).
  M.addCard(doc, { title: 'single', [status.id]: 'todo', [who.id]: 'Alice' });
  M.setSpanPlace(v, a.id, { row: 5, span: L.spanSig(lay, lay.cards.get(a.id).span) });
  lay = L.compute(doc, v);
  assert.equal(track(lay, a), 2, 'below B and the single card, no empty lines');
  assert.deepEqual(L.check(lay), []);
  // Stretching A further: its range changes, so the old spot no longer applies.
  M.setValue(doc, a.id, status.id, { from: 'todo', to: 'done' });
  const back = L.compute(doc, M.activeView(M.validate(JSON.parse(JSON.stringify(doc)))));
  assert.notEqual(back.cards.get(a.id).track, 3, 'spot forgotten after the range changed');
  assert.deepEqual(L.check(back), []);
});

test('#133 "Complete title" makes cards tall enough for the longest title', () => {
  const doc = M.sample(), v = M.activeView(doc);
  const normal = L.compute(doc, v).cardH;
  M.addCard(doc, { title: 'A very long title that will need quite a few lines on a card to be shown in full', [doc.properties[1].id]: 'todo' });
  v.cardSize = 'full';
  const lay = L.compute(doc, v);
  assert.ok(lay.titleLines >= 4 && lay.cardH > normal, lay.titleLines + ' lines, ' + lay.cardH + ' px');
  assert.deepEqual(L.check(lay), []);
  assert.equal(M.activeView(M.validate(JSON.parse(JSON.stringify(doc)))).cardSize, 'full');
});

test('re-routing only near a change: unchanged arrows keep their route, the rest stay valid', () => {
  let total = 0, rerouted = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const { doc, view } = randomBoard(seed);
    const lay = L.compute(doc, view);
    const first = R.route(lay, doc.connections);
    if (!first.routes.length) continue;
    // Nothing changed: every route is kept as it was.
    const same = R.route(L.compute(doc, view), doc.connections, first.state);
    assert.equal(same.rerouted, 0, 'board ' + seed + ': nothing re-routed');
    assert.deepEqual(same.routes.map(r => r.points), first.routes.map(r => r.points));
    // Move one card that has an arrow to another column (or row): only arrows near it are routed again.
    const k = doc.connections[0], card = M.card(doc, k.from);
    const xp = byName(doc, 'Status') || doc.properties[1];
    const vals = xp.values?.length ? xp.values : null;
    if (!vals) continue;
    const cur = M.startOf(card.values[xp.id]);
    M.setValue(doc, card.id, xp.id, vals[(vals.indexOf(cur) + 1) % vals.length]);
    const lay2 = L.compute(doc, view);
    const next = R.route(lay2, doc.connections, first.state);
    total += next.routes.length; rerouted += next.rerouted;
    for (const rt of next.routes) assert.deepEqual(hairpins(rt), [], 'board ' + seed + ': ' + JSON.stringify(rt.points));
    checkRoutes(lay2, next.routes);
  }
  assert.ok(total > 50 && rerouted < total, 'only part re-routed (' + rerouted + ' of ' + total + ')');
  console.log('  (after moving one card: ' + rerouted + ' of ' + total + ' arrows routed again)');
});

test('cards inside cards: boards, their own views, new cards, deleting, copying, loading', () => {
  const doc = M.sample();
  const status = byName(doc, 'Status');
  const project = titled(doc, 'Build API');
  const onMain = M.boardCards(doc).length;
  // Going into a card: an empty board with the main board's look, but its own views.
  M.enterBoard(doc, project.id);
  assert.equal(doc.board, project.id);
  assert.equal(M.boardCards(doc).length, 0, 'nothing inside yet');
  const a = M.addCard(doc, { title: 'Design', [status.id]: 'todo' }), b = M.addCard(doc, { title: 'Code', [status.id]: 'doing' });
  assert.equal(a.parent, project.id, 'new cards go on the open board');
  M.addConnection(doc, a.id, b.id, 'before');
  M.activeView(doc).x = status.id;
  M.activeView(doc).cardSize = 'compact';
  assert.deepEqual(M.pathOf(doc).map(c => c.id), [project.id]);
  assert.equal(Q.visibleCards(doc, M.activeView(doc)).length, 2, 'only this board\'s cards are shown');
  // Back on the main board: its own view is unchanged and the cards inside are not on it.
  M.enterBoard(doc, null);
  assert.equal(doc.board, undefined);
  assert.notEqual(M.activeView(doc).cardSize, 'compact', 'the main board keeps its own view');
  assert.equal(M.boardCards(doc).length, onMain);
  assert.equal(M.descendants(doc, project.id).length, 2);
  // Saving and loading keeps where you are and every board's views.
  M.enterBoard(doc, project.id);
  const back = M.validate(JSON.parse(JSON.stringify(doc)));
  assert.equal(back.board, project.id);
  assert.equal(M.activeView(back).cardSize, 'compact');
  M.enterBoard(back, null);
  assert.equal(M.boardCards(back).length, onMain);
  // Copying a card copies what is inside it, with the arrow between those cards and the board's look.
  const [copy] = M.copyCards(back, [project.id]);
  const inside = M.descendants(back, copy.id);
  assert.equal(inside.length, 2);
  assert.ok(back.connections.some(k => inside.some(c => c.id === k.from) && inside.some(c => c.id === k.to)), 'the arrow inside is copied');
  M.enterBoard(back, copy.id);
  assert.equal(M.activeView(back).cardSize, 'compact', 'the copy keeps the look of the board inside');
  M.enterBoard(back, null);
  // Deleting a card deletes what is inside it.
  const total = back.cards.length;
  M.deleteCards(back, [copy.id]);
  assert.equal(back.cards.length, total - 3);
  assert.ok(!back.boards?.[copy.id], 'its board is gone too');
  // Loading repairs parents that are missing or would put a card inside itself.
  const broken = JSON.parse(JSON.stringify(back));
  broken.cards[0].parent = 'nope';
  broken.cards[1].parent = broken.cards[2].id; broken.cards[2].parent = broken.cards[1].id;
  const fixed = M.validate(broken);
  assert.equal(fixed.cards[0].parent, undefined);
  assert.ok(!(fixed.cards[1].parent && fixed.cards[2].parent), 'a loop is broken');
});

test('todo cards: built-in properties, status, late, repeating, progress', () => {
  const T = require('../board/board-todo.js');
  const doc = M.blank();
  const a = M.addCard(doc, { title: 'Write report' }), b = M.addCard(doc, { title: 'Water plants' }), n = M.addCard(doc, { title: 'Idea' });
  T.setKind(doc, [a.id, b.id], 'todo');
  // The board already had a Status property, so the built-in one gets another name; the rest are added.
  assert.deepEqual(T.BUILTIN.map(x => !!M.prop(doc, x.id)), [true, true, true, true, true, true]);
  assert.equal(M.prop(doc, T.ID.status).name, 'Todo status');
  assert.equal(M.prop(doc, T.ID.due).deadline.done, T.ID.status);
  assert.equal(T.statusOf(a), 'Todo');
  assert.equal(T.statusOf(n), '', 'a note has no status');
  // Due: late when past and not finished; Done and Cancelled are finished.
  M.setValue(doc, a.id, T.ID.due, '2020-01-01');
  assert.equal(Q.lateBy(doc, a, '2026-12-08').length, 1);
  T.setStatus(doc, a.id, 'Cancelled');
  assert.equal(Q.lateBy(doc, a, '2026-12-08').length, 0);
  T.toggleDone(doc, a.id);
  assert.equal(T.statusOf(a), 'Done');
  T.toggleDone(doc, a.id);
  assert.equal(T.statusOf(a), 'Cancelled', 'un-ticking returns to the status it had (as in YTNH)');
  T.setStatus(doc, a.id, 'Todo');
  T.toggleDone(doc, a.id); T.toggleDone(doc, a.id);
  assert.equal(T.statusOf(a), 'Todo');
  // A Milestone week or Target months that have passed make an unfinished todo late (as in YTNH).
  M.setValue(doc, a.id, T.ID.due, '');
  M.setValue(doc, a.id, T.ID.milestone, '2026-11-30'); // the week of Mon 30 Nov - Sun 6 Dec
  assert.deepEqual(Q.lateBy(doc, a, '2026-12-06').map(p => p.id), []);
  assert.deepEqual(Q.lateBy(doc, a, '2026-12-07').map(p => p.id), [T.ID.milestone]);
  M.setValue(doc, a.id, T.ID.milestone, '');
  M.setValue(doc, a.id, T.ID.target, { from: '2026-09-01', to: '2026-11-30' });
  assert.deepEqual(Q.lateBy(doc, a, '2026-11-30').map(p => p.id), []);
  assert.deepEqual(Q.lateBy(doc, a, '2026-12-01').map(p => p.id), [T.ID.target]);
  M.setValue(doc, a.id, T.ID.target, '');
  // Hide inactive: Done, Cancelled and On hold todos, and notes inside them; Hide repeating.
  const v = M.activeView(doc);
  T.setStatus(doc, a.id, 'On hold');
  v.filter.hideInactive = true;
  assert.ok(!Q.visibleCards(doc, v).includes(a) && Q.visibleCards(doc, v).includes(n));
  v.filter.hideInactive = false;
  // Built-in properties keep their type and stay while there are todos.
  M.updateProperty(doc, T.ID.due, { type: 'text' });
  assert.equal(M.prop(doc, T.ID.due).type, 'date');
  assert.throws(() => M.deleteProperty(doc, T.ID.status));
  // Repeat rules (YTNH's): weekly on Mon and Thu; monthly on the last weekday; every 2 weekdays.
  assert.deepEqual(T.occurrences({ frequency: 'weekly', interval: 1, startDate: '2026-12-01', weekDays: [1, 4] }, '2026-12-01', '2026-12-14'), ['2026-12-03', '2026-12-07', '2026-12-10', '2026-12-14']);
  assert.deepEqual(T.occurrences({ frequency: 'monthly', interval: 1, startDate: '2026-01-01', monthlyMode: 'relative', ordinal: -1, dayKind: 'weekday' }, '2026-01-01', '2026-03-31'), ['2026-01-30', '2026-02-27', '2026-03-31']);
  assert.deepEqual(T.occurrences({ frequency: 'weekdays', interval: 2, startDate: '2026-12-07' }, '2026-12-07', '2026-12-14'), ['2026-12-07', '2026-12-09', '2026-12-11', '2026-12-15'].filter(d => d <= '2026-12-14'));
  assert.deepEqual(T.occurrences({ frequency: 'monthly', interval: 1, startDate: '2026-01-31' }, '2026-01-01', '2026-03-31'), ['2026-01-31', '2026-02-28', '2026-03-31']);
  assert.equal(T.describe({ frequency: 'weekly', interval: 2, startDate: '2026-12-01', weekDays: [4, 1] }), 'Every 2 weeks on Mon, Thu');
  // A repeating todo is one card: Done records the occurrence and moves the card on to the next one.
  assert.ok(T.setRecurrence(doc, b.id, { frequency: 'weekly', interval: 1, startDate: '2026-12-01' }, '2026-12-08'));
  assert.deepEqual(b.values[T.ID.scheduled], ['2026-12-08']);
  T.setStatus(doc, b.id, 'Done');
  assert.deepEqual(b.values[T.ID.scheduled], ['2026-12-15']);
  assert.equal(T.statusOf(b), 'Todo');
  assert.equal(b.occurrenceStates['2026-12-08'], 'Done');
  assert.equal(T.setRecurrence(doc, b.id, { frequency: 'yearly' }), false, 'an unknown rule is refused');
  // Saving and loading keeps all of it; a note cannot repeat.
  const back = M.validate(JSON.parse(JSON.stringify(doc)));
  assert.equal(M.card(back, b.id).recurrence.frequency, 'weekly');
  assert.equal(M.card(back, b.id).occurrenceStates['2026-12-08'], 'Done');
  assert.equal(M.prop(back, T.ID.status).builtin, 'status');
  T.setKind(back, [b.id], 'note');
  assert.equal(M.card(back, b.id).recurrence, undefined);
  // Scheduled holds several dates (YTNH's scheduled dates): one card, shown in the box of each date.
  assert.equal(M.prop(doc, T.ID.scheduled).multi, true);
  M.setValue(doc, a.id, T.ID.scheduled, ['2026-12-10', '2026-12-03', '2026-12-10', 'nonsense']);
  assert.deepEqual(a.values[T.ID.scheduled], ['2026-12-03', '2026-12-10'], 'sorted, no repeats, only dates');
  const sv = M.activeView(doc);
  sv.x = T.ID.scheduled; sv.y = null;
  const keys = Q.axisKeys(M.prop(doc, T.ID.scheduled), [a]);
  assert.deepEqual(Q.cardRuns(M.prop(doc, T.ID.scheduled), a, keys).length, 2, 'one place per date');
  M.updateProperty(doc, T.ID.scheduled, { bin: 'month' });
  assert.deepEqual(Q.cardKeys(M.prop(doc, T.ID.scheduled), a, Q.axisKeys(M.prop(doc, T.ID.scheduled), [a])).length, 1, 'both dates in one month: one box');
  M.updateProperty(doc, T.ID.scheduled, { bin: 'day' });
  assert.ok(Q.testTerm(M.prop(doc, T.ID.scheduled), a.values[T.ID.scheduled], { op: 'is', value: '2026-12-10' }));
  assert.ok(!Q.testTerm(M.prop(doc, T.ID.scheduled), a.values[T.ID.scheduled], { op: 'isnot', value: '2026-12-03' }));
  // Turning several dates off keeps each card's first date; on again makes it a list.
  M.updateProperty(doc, T.ID.scheduled, { multi: false });
  assert.equal(a.values[T.ID.scheduled], '2026-12-03');
  M.updateProperty(doc, T.ID.scheduled, { multi: true });
  assert.deepEqual(a.values[T.ID.scheduled], ['2026-12-03']);
  sv.x = null;
  // Other date properties cannot hold several dates.
  M.updateProperty(doc, T.ID.due, { multi: true });
  assert.equal(M.prop(doc, T.ID.due).multi, false);
  // Progress of a card holding cards: done todos of all todos inside (not Cancelled, not repeating), any depth.
  const p = M.addCard(doc, { title: 'Project' });
  M.enterBoard(doc, p.id);
  const t1 = M.addCard(doc, { title: 'one' }), t2 = M.addCard(doc, { title: 'two' }), t3 = M.addCard(doc, { title: 'three' }), sub = M.addCard(doc, { title: 'sub' });
  M.enterBoard(doc, sub.id);
  const t4 = M.addCard(doc, { title: 'deep' });
  T.setKind(doc, [t1.id, t2.id, t3.id, t4.id], 'todo');
  T.setStatus(doc, t1.id, 'Done'); T.setStatus(doc, t2.id, 'Cancelled'); T.setStatus(doc, t4.id, 'Done');
  assert.deepEqual(T.progress(doc, p.id), { cards: 5, todos: 3, done: 2 });
});

test('arrows: model keeps them consistent', () => {
  const doc = M.sample();
  const a = titled(doc, 'Review copy').id, b = titled(doc, 'Set up CI').id;
  const n = doc.connections.length;
  assert.equal(M.addConnection(doc, a, a, 'before'), null, 'no arrow to itself');
  const k = M.addConnection(doc, a, b, 'before');
  assert.equal(M.addConnection(doc, a, b, 'before'), k, 'no duplicate of the same type');
  M.reverseConnection(doc, k.id);
  assert.deepEqual([k.from, k.to], [b, a]);
  M.deleteCards(doc, [a]);
  assert.equal(doc.connections.length, n, 'deleting a card removes its arrows');
  M.deleteConnectionType(doc, 'relates');
  assert.ok(doc.connections.every(x => x.type !== 'relates'));
  const bad = M.clone(doc);
  bad.connections.push({ id: 'x', type: 'before', from: 'missing', to: b });
  assert.equal(M.validate(bad).connections.length, doc.connections.length, 'dangling arrows are dropped on load');
});

test('arrows route around cards on the sample views', () => {
  const doc = M.sample();
  for (const v of doc.views) {
    const lay = L.compute(doc, v);
    const { routes, crossing } = R.route(lay, doc.connections);
    assert.equal(routes.length, doc.connections.length);
    assert.equal(crossing, 0, 'sample arrows never need to cross a card');
    checkRoutes(lay, routes);
  }
});

test('arrows on a crowded board stay out of cards', () => {
  const doc = M.sample();
  const status = byName(doc, 'Status'), who = byName(doc, 'Assigned to');
  const extra = [];
  for (const s of status.values) for (const p of who.values) for (let i = 0; i < 3; i++) extra.push(M.addCard(doc, { title: s + p + i, [status.id]: s, [who.id]: p }));
  for (let i = 0; i < extra.length; i += 5) M.addConnection(doc, extra[i].id, extra[(i * 7 + 11) % extra.length].id, 'before');
  const lay = L.compute(doc, M.activeView(doc));
  const { routes, crossing } = R.route(lay, doc.connections);
  assert.equal(crossing, 0);
  checkRoutes(lay, routes);
});

test('an arrow from a boxed-in card is flagged where it crosses', () => {
  // The slot grid never packs cards this tightly, so build the layout by hand: a card with eight
  // neighbours touching it on every side, and a far target.
  const W = 168, H = 76, cards = new Map();
  const rect = (id, x, y) => cards.set(id, { x, y, w: W, h: H, box: 'b', span: { x0: 0, x1: 0, y0: 0, y1: 0 }, card: id });
  rect('center', 400, 400);
  let n = 0;
  for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) rect('wall' + n++, 400 + dx * W, 400 + dy * H);
  rect('far', 1200, 1200);
  const lay = { cards, cols: [{ key: '*', x: 0, w: 1500 }], rows: [{ key: '*', y: 0, h: 1400 }], left: 0, top: 0, width: 1500, height: 1400 };
  const { routes, crossing } = R.route(lay, [{ id: 'k', type: 'before', from: 'center', to: 'far' }]);
  assert.equal(crossing, 1, 'the boxed-in arrow is flagged');
  assert.ok(routes[0].crossing.length > 0);
});

test('parallel arrows sharing a gutter get separate lanes', () => {
  const doc = M.sample();
  const view = M.activeView(doc);
  const status = byName(doc, 'Status'), who = byName(doc, 'Assigned to');
  const a1 = M.addCard(doc, { title: 'a1', [status.id]: 'todo', [who.id]: 'Charlie' });
  const a2 = M.addCard(doc, { title: 'a2', [status.id]: 'todo', [who.id]: 'Charlie' });
  const b1 = M.addCard(doc, { title: 'b1', [status.id]: 'blocked', [who.id]: 'Alice' });
  const b2 = M.addCard(doc, { title: 'b2', [status.id]: 'blocked', [who.id]: 'Bob' });
  doc.connections = [];
  M.addConnection(doc, a1.id, b1.id, 'before');
  M.addConnection(doc, a2.id, b2.id, 'before');
  const lay = L.compute(doc, view);
  const { routes } = R.route(lay, doc.connections);
  const segs = rt => rt.points.slice(0, -1).map((p, s) => ({ p, q: rt.points[s + 1] }));
  // No two arrows share any stretch of the same line.
  for (const s1 of segs(routes[0])) for (const s2 of segs(routes[1])) {
    const sameH = s1.p.y === s1.q.y && s2.p.y === s2.q.y && s1.p.y === s2.p.y;
    const sameV = s1.p.x === s1.q.x && s2.p.x === s2.q.x && s1.p.x === s2.p.x;
    const overlap = (a, b, c, d) => Math.min(Math.max(a, b), Math.max(c, d)) - Math.max(Math.min(a, b), Math.min(c, d)) > 1;
    assert.ok(!(sameH && overlap(s1.p.x, s1.q.x, s2.p.x, s2.q.x)) && !(sameV && overlap(s1.p.y, s1.q.y, s2.p.y, s2.q.y)), 'no shared stretch');
  }
});

test('arrows meeting the same side of a card get separate entry points', () => {
  const doc = M.sample();
  const lay = L.compute(doc, M.activeView(doc));
  const { routes } = R.route(lay, doc.connections.filter(k => k.type === 'before')); // both point to Write tests
  const ends = routes.map(rt => rt.points[rt.points.length - 1]);
  assert.equal(routes.length, 2);
  assert.ok(ends[0].x !== ends[1].x || ends[0].y !== ends[1].y, 'different entry points');
  checkRoutes(lay, routes);
});

test('routing stays fast on a large board', () => {
  const doc = M.sample();
  const status = byName(doc, 'Status'), who = byName(doc, 'Assigned to');
  const cards = [];
  for (let i = 0; i < 1500; i++) cards.push(M.addCard(doc, { title: 'c' + i, [status.id]: status.values[i % 4], [who.id]: who.values[i % 3] }));
  for (let i = 0; i < 200; i++) M.addConnection(doc, cards[i * 7].id, cards[(i * 13 + 5) % 1500].id, 'before');
  const lay = L.compute(doc, M.activeView(doc));
  const t = Date.now();
  const { routes } = R.route(lay, doc.connections);
  const ms = Date.now() - t;
  assert.equal(routes.length, doc.connections.length);
  assert.ok(ms < 15000, 'routed ' + routes.length + ' arrows among 1500 cards in ' + ms + ' ms');
  console.log('  (routing 200 arrows among 1500 cards: ' + ms + ' ms)');
});

test('#72 an arrow between facing cards with nothing in between is one straight line', () => {
  const doc = M.sample();
  const lay = L.compute(doc, M.activeView(doc));
  const k = doc.connections.find(x => x.type === 'relates'); // Design login page → Fix sign-up bug, same row
  const { routes } = R.route(lay, [k]);
  assert.equal(routes[0].points.length, 2);
  assert.equal(routes[0].points[0].y, routes[0].points[1].y);
  // With a card in the way it is routed around instead.
  const status = byName(doc, 'Status'), who = byName(doc, 'Assigned to');
  M.addCard(doc, { title: 'blocker', [status.id]: 'doing', [who.id]: 'Alice' });
  const lay2 = L.compute(doc, M.activeView(doc));
  const r2 = R.route(lay2, [k]).routes[0];
  assert.ok(r2.points.length > 2);
  checkRoutes(lay2, [r2]);
});

test('#76 #77 #78 arrow sides, several arrows from one card, both-ends arrowheads', () => {
  const doc = M.sample();
  const lay = L.compute(doc, M.activeView(doc));
  const api = titled(doc, 'Build API'), tests = titled(doc, 'Write tests'), review = titled(doc, 'Review copy');
  // #77: a card that already has an outgoing arrow can get another one.
  const before = doc.connections.length;
  const k = M.addConnection(doc, api.id, review.id, 'before', { fromSide: 't', toSide: 'r' });
  assert.equal(doc.connections.length, before + 1);
  assert.deepEqual([k.fromSide, k.toSide], ['t', 'r']);
  // #76: the route leaves from the chosen side and enters at the chosen side.
  const rt = R.route(lay, [k]).routes[0];
  const a = L.solid(lay.cards.get(api.id)), b = L.solid(lay.cards.get(review.id));
  assert.equal(rt.points[0].y, a.y, 'leaves from the top');
  assert.equal(rt.points[rt.points.length - 1].x, b.x + b.w, 'enters at the right side');
  M.reverseConnection(doc, k.id);
  assert.deepEqual([k.from, k.to, k.fromSide, k.toSide], [review.id, api.id, 'r', 't'], 'reversing swaps the sides too');
  M.setConnectionSides(k, { fromSide: null });
  assert.equal(k.fromSide, undefined, 'back to automatic');
  const bad = M.clone(doc);
  bad.connections[0].toSide = 'sideways';
  assert.equal(M.validate(bad).connections[0].toSide, undefined);
  // #78
  M.updateConnectionType(doc, 'before', { heads: 'both' });
  assert.equal(M.arrowType(doc, 'before').heads, 'both');
  const X = require('../board/board-export.js');
  assert.ok(X.toSVG(doc, M.activeView(doc)).includes('marker-start='));
  void tests;
});

test('#83 #84 header sizes and text directions are kept per view and checked on load', () => {
  const doc = M.sample();
  const view = M.activeView(doc);
  view.headers = { colAxisH: 40, colHeadH: 120, rowAxisW: 60, rowHeadW: 200, rot: { xValues: 'v', yName: 'h' } };
  const lay = L.compute(doc, view);
  assert.equal(lay.top, 160);
  assert.equal(lay.left, 260);
  assert.equal(lay.cols[0].x, 260, 'boxes start after the resized headers');
  const bad = M.clone(doc);
  M.activeView(bad).headers = { colAxisH: 5, rowHeadW: 'wide', rot: { xValues: 'diagonal', yValues: 'v' } };
  assert.deepEqual(M.activeView(M.validate(bad)).headers, { colAxisH: 18, rot: { yValues: 'v' } });
});

test('#105 header parts can be hidden per view, and come back', () => {
  const doc = M.sample();
  const view = M.activeView(doc);
  const full = L.compute(doc, view);
  view.headers = { hidden: { xName: true, yValues: true } };
  const lay = L.compute(doc, view);
  assert.equal(lay.top, full.top - L.G.COL_AXIS_H, 'no column property bar');
  assert.equal(lay.left, full.left - L.G.ROW_HEAD_W, 'no row value headers');
  assert.deepEqual(M.validate(doc).views[0].headers.hidden, { xName: true, yValues: true });
  view.headers = { hidden: {} };
  assert.equal(L.compute(doc, view).top, full.top);
});

test('#88 saving a changed view as a new view leaves the original as it was saved', () => {
  const doc = M.sample();
  const original = M.activeView(doc);
  const before = { x: original.x, y: original.y, color: original.color };
  assert.equal(M.isModified(original), false);
  original.y = null;
  original.color = byName(doc, 'Status').id;
  assert.equal(M.isModified(original), true);
  M.setPosition(original, doc.cards[0].id, { c: 1, r: 0 }); // arranging cards is not a settings change
  const copy = M.saveViewAs(doc, 'Status only');
  assert.equal(doc.activeView, copy.id, 'the new view is shown');
  assert.deepEqual([copy.y, copy.color], [null, byName(doc, 'Status').id], 'the new view has the changes');
  assert.equal(M.isModified(copy), false);
  assert.deepEqual({ x: original.x, y: original.y, color: original.color }, before, 'the original went back to how it was saved');
  assert.equal(M.isModified(original), false);
  // Save and revert.
  copy.labels = [];
  M.markSaved(copy);
  copy.labels = [byName(doc, 'Cost').id];
  M.revertView(copy);
  assert.deepEqual(copy.labels, []);
  const loaded = M.validate(JSON.parse(JSON.stringify(doc)));
  assert.ok(loaded.views.every(v => !M.isModified(v)));
});

// ---- Random boards: the layout rules hold whatever the cards are ----
function rng(seed) { return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
function randomBoard(seed) {
  const rand = rng(seed), pick = list => list[Math.floor(rand() * list.length)], chance = p => rand() < p;
  const doc = M.blank();
  const status = byName(doc, 'Status');
  M.updateProperty(doc, status.id, { values: ['a', 'b', 'c', 'd'] });
  const who = M.addProperty(doc, 'Who', 'text', { values: ['p', 'q', 'r'] });
  const area = M.addProperty(doc, 'Area', 'tags', { values: ['t1', 't2', 't3', 't4'] });
  const due = M.addProperty(doc, 'Due', 'date', { bin: pick(['day', 'week', 'month']) });
  const cost = M.addProperty(doc, 'Cost', 'number');
  const textValue = list => chance(0.25) ? (() => { const i = Math.floor(rand() * list.length), j = Math.floor(rand() * list.length); return { from: list[Math.min(i, j)], to: list[Math.max(i, j)] }; })() : chance(0.1) ? '' : pick(list);
  const n = 3 + Math.floor(rand() * 35);
  for (let i = 0; i < n; i++) {
    const day = () => '2026-' + String(1 + Math.floor(rand() * 3)).padStart(2, '0') + '-' + String(1 + Math.floor(rand() * 27)).padStart(2, '0');
    M.addCard(doc, {
      title: 'c' + i, [status.id]: textValue(['a', 'b', 'c', 'd']), [who.id]: textValue(['p', 'q', 'r']),
      [area.id]: ['t1', 't2', 't3', 't4'].filter(() => chance(0.3)), [due.id]: chance(0.2) ? { from: day(), to: day() } : day(), [cost.id]: Math.floor(rand() * 9)
    });
  }
  for (let i = 0; i < n / 2; i++) M.addConnection(doc, pick(doc.cards).id, pick(doc.cards).id, 'before');
  const view = M.activeView(doc);
  const axes = [status.id, who.id, area.id, due.id, 'arrows:before', null];
  view.x = pick(axes); view.y = pick(axes.filter(a => a !== view.x));
  view.inBox = chance(0.8) ? 'manual' : pick([status.id, cost.id]);
  view.labels = chance(0.5) ? [status.id] : [];
  if (chance(0.3)) view.total = cost.id;
  for (const c of doc.cards) if (chance(0.3)) M.setPosition(view, c.id, { c: Math.floor(rand() * 4), r: Math.floor(rand() * 3) });
  if (chance(0.2)) view.filter = { text: '', terms: [{ prop: status.id, op: 'isnot', value: 'a' }], match: 'all' };
  return { doc, view };
}

test('random boards: no card ever overlaps another, every single card sits on the grid', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const { doc, view } = randomBoard(seed);
    const lay = L.compute(doc, view);
    const problems = L.check(lay);
    assert.deepEqual(problems, [], 'board ' + seed + ' (' + view.x + ' × ' + view.y + '): ' + problems.slice(0, 3).join('; '));
    // Every visible card is shown at least once.
    for (const c of lay.visible) assert.ok([...lay.cards.values()].some(r => r.card === c.id), 'board ' + seed + ': card ' + c.values.title + ' is missing');
    // Box totals sit where no card covers them, whenever such a corner exists.
    for (const b of lay.boxes.values()) {
      if (!b.badge) continue;
      const at = { x: b.x + b.badge.x, y: b.y + b.badge.y, w: b.badge.w, h: b.badge.h };
      const covered = r => [...lay.cards.values()].some(c => L.overlaps(r, c, 1));
      if (covered(at)) {
        const corners = [[b.w - 4 - at.w, b.h - 4 - at.h], [4, b.h - 4 - at.h], [b.w - 4 - at.w, 2], [4, 2]];
        assert.ok(corners.every(([x, y]) => covered({ x: b.x + x, y: b.y + y, w: at.w, h: at.h })), 'board ' + seed + ': a box total is under a card');
      }
    }
  }
});

// A hairpin: a short piece between two pieces going opposite ways (the "spike" in the screenshots).
function hairpins(rt) {
  const p = rt.points, out = [];
  for (let s = 0; s + 3 < p.length; s++) {
    const d1 = { x: Math.sign(p[s + 1].x - p[s].x), y: Math.sign(p[s + 1].y - p[s].y) };
    const d3 = { x: Math.sign(p[s + 3].x - p[s + 2].x), y: Math.sign(p[s + 3].y - p[s + 2].y) };
    const mid = Math.abs(p[s + 2].x - p[s + 1].x) + Math.abs(p[s + 2].y - p[s + 1].y);
    if (d1.x === -d3.x && d1.y === -d3.y && mid < 24) out.push(s);
  }
  return out;
}

test('random boards: arrows are orthogonal, keep clear of cards, end straight, never fold back', () => {
  for (let seed = 1; seed <= 120; seed++) {
    const { doc, view } = randomBoard(seed);
    const lay = L.compute(doc, view);
    const { routes } = R.route(lay, doc.connections);
    for (const rt of routes) {
      for (let s = 0; s + 1 < rt.points.length; s++) assert.ok(rt.points[s].x !== rt.points[s + 1].x || rt.points[s].y !== rt.points[s + 1].y, 'board ' + seed + ': empty segment');
      assert.deepEqual(hairpins(rt), [], 'board ' + seed + ': hairpin in ' + JSON.stringify(rt.points));
    }
    try { checkRoutes(lay, routes); } catch (e) { e.message = 'board ' + seed + ': ' + e.message; throw e; }
  }
});

test('#104 arrows sharing a card side rarely cross each other next to the card', () => {
  // Arrows meeting the same side take its attachment points in the order they turn, so they don't cross
  // right beside the card. A few cases remain (a straight arrow has no attachment point to move).
  let crossings = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const { doc, view } = randomBoard(seed);
    const lay = L.compute(doc, view);
    crossings += R.nearCrossings(lay, R.route(lay, doc.connections).routes);
  }
  assert.ok(crossings <= 6, crossings + ' crossings next to cards on 120 random boards (29 before #104)');
});

test('arrows through open space take a simple shape (one or two bends) and do not cross', () => {
  // The screenshot: two cards above each other on the left, each with an arrow to a card in a lower row
  // further right, and nothing in between.
  const doc = M.blank();
  const status = doc.properties[1];
  M.updateProperty(doc, status.id, { values: ['todo', 'doing', 'done'] });
  const who = M.addProperty(doc, 'Who', 'text', { values: ['Alice', 'Bob', 'Charlie'] });
  const view = M.activeView(doc);
  Object.assign(view, { x: status.id, y: who.id });
  const card = (t, st, w) => M.addCard(doc, { title: t, [status.id]: st, [who.id]: w });
  const a1 = card('One', 'todo', 'Alice'), a2 = card('Two', 'todo', 'Bob');
  const b1 = card('Three', 'doing', 'Charlie'), b2 = card('Four', 'done', 'Charlie');
  M.addConnection(doc, a1.id, b2.id, 'before');
  M.addConnection(doc, a2.id, b1.id, 'before');
  const lay = L.compute(doc, view);
  const { routes } = R.route(lay, doc.connections);
  for (const rt of routes) assert.ok(rt.points.length - 2 <= 2, 'at most two bends: ' + JSON.stringify(rt.points));
  const [p, q] = routes.map(rt => rt.points.slice(1).map((pt, i) => [rt.points[i], pt]));
  const cross = ([a, b], [c, d]) => {
    const h1 = a.y === b.y, h2 = c.y === d.y;
    if (h1 === h2) return false;
    const [hz, vt] = h1 ? [[a, b], [c, d]] : [[c, d], [a, b]];
    return vt[0].x > Math.min(hz[0].x, hz[1].x) && vt[0].x < Math.max(hz[0].x, hz[1].x) && hz[0].y > Math.min(vt[0].y, vt[1].y) && hz[0].y < Math.max(vt[0].y, vt[1].y);
  };
  assert.ok(!p.some(s1 => q.some(s2 => cross(s1, s2))), 'the two arrows do not cross');
  checkRoutes(lay, routes);
});

test('screenshot cases: crossing stretched cards never overlap; arrows between neighbours have no spike', () => {
  // 3rd screenshot: one card stretched across done–blocked in Alice's row, another down Alice–Charlie in
  // the blocked column.
  const doc = M.sample();
  const view = M.activeView(doc);
  const status = byName(doc, 'Status'), who = byName(doc, 'Assigned to');
  M.setValue(doc, titled(doc, 'Fix sign-up bug').id, status.id, { from: 'done', to: 'blocked' });
  const lane = M.addCard(doc, { title: 'Untitled', [status.id]: 'blocked', [who.id]: { from: 'Alice', to: 'Charlie' } });
  const lay = L.compute(doc, view);
  assert.deepEqual(L.check(lay), []);
  assert.ok([...lay.cards.values()].some(r => r.card === lane.id));
  // 1st and 2nd screenshots: an arrow to a card in the next box, with other arrows nearby.
  const design = titled(doc, 'Design login page'), bug = titled(doc, 'Fix sign-up bug'), review = titled(doc, 'Review copy');
  M.setValue(doc, design.id, status.id, 'doing');
  M.setValue(doc, bug.id, status.id, 'todo');
  M.addConnection(doc, design.id, bug.id, 'before');
  M.addConnection(doc, review.id, bug.id, 'before');
  M.addConnection(doc, design.id, review.id, 'relates');
  const lay2 = L.compute(doc, view);
  const { routes } = R.route(lay2, doc.connections);
  for (const rt of routes) assert.deepEqual(hairpins(rt), [], JSON.stringify(rt.points));
  checkRoutes(lay2, routes);
});

test('screenshot cases: stretching a wide card down rows never multiplies it', () => {
  const doc = M.sample();
  const view = M.activeView(doc);
  const status = byName(doc, 'Status'), who = byName(doc, 'Assigned to');
  M.setValue(doc, titled(doc, 'Write tests').id, who.id, { from: 'Alice', to: 'Bob' });
  M.setValue(doc, titled(doc, 'Write tests').id, status.id, 'done');
  M.setValue(doc, titled(doc, 'Set up CI').id, status.id, { from: 'doing', to: 'done' });
  const wide = M.addCard(doc, { title: 'Untitled', [status.id]: { from: 'todo', to: 'blocked' }, [who.id]: 'Alice' });
  for (const rows of ['Alice', { from: 'Alice', to: 'Bob' }, { from: 'Alice', to: 'Charlie' }]) {
    M.setValue(doc, wide.id, who.id, rows);
    const lay = L.compute(doc, view);
    const pieces = [...lay.cards.values()].filter(r => r.card === wide.id);
    assert.equal(pieces.length, 1, JSON.stringify(rows) + ': one card, no copies');
    assert.deepEqual(L.check(lay), [], JSON.stringify(rows));
    for (const r of lay.cards.values()) assert.equal(r.copies, 1, 'no card is split into copies');
  }
});

// ---- Steps along arrows, tracing, calculations ----
function pertBoard() {
  const doc = M.blank();
  const dur = M.addProperty(doc, 'Days', 'number');
  const make = (t, d) => M.addCard(doc, { title: t, [dur.id]: d });
  const [A, B, C, D, E, F, lone] = [['A', 2], ['B', 4], ['C', 3], ['D', 5], ['E', 1], ['F', 1], ['lone', 9]].map(([t, d]) => make(t, d));
  for (const [a, b] of [[A, B], [A, C], [B, D], [C, D], [E, F], [F, E]]) M.addConnection(doc, a.id, b.id, 'before');
  return { doc, dur, A, B, C, D, E, F, lone };
}

test('steps along arrows: levels, labels, cycles and unconnected cards', () => {
  const { doc, A, B, C, D, E, F, lone } = pertBoard();
  const ax = Q.axisProp(doc, 'arrows:before');
  assert.equal(ax.type, 'level');
  const key = c => Q.cardKey(ax, c);
  assert.deepEqual([A, B, C, D].map(key), ['1', '2', '2', '3']);
  assert.deepEqual([E, F].map(key).sort(), ['1', '2'], 'a cycle is broken so both cards get a step');
  assert.equal(key(lone), Q.EMPTY);
  assert.deepEqual(Q.axisKeys(ax, doc.cards), ['1', '2', '3', Q.EMPTY]);
  assert.equal(Q.label(ax, '2'), 'Step 2');
  assert.equal(Q.keyToValue(ax, '2'), undefined, 'steps are read-only');
  const view = M.activeView(doc);
  view.x = 'arrows:before';
  const lay = L.compute(doc, view);
  assert.equal(lay.cols.length, 4);
  assert.ok(lay.cards.get(D.id).x > lay.cards.get(B.id).x, 'later steps are further right');
  assert.equal(M.validate(doc).views[0].x, 'arrows:before', 'a steps axis survives loading');
  M.deleteConnectionType(doc, 'before');
  assert.equal(view.x, null, 'deleting the arrow type clears the axis');
});

test('tracing reaches cards along arrows in both directions, up to a depth', () => {
  const { doc, A, B, C, D, lone } = pertBoard();
  const one = Q.reach(doc, B.id, 1);
  assert.deepEqual([...one.keys()].sort(), [A.id, B.id, D.id].sort());
  const all = Q.reach(doc, B.id, Infinity);
  assert.ok(all.has(C.id) && !all.has(lone.id));
  assert.equal(all.get(C.id), 2);
});

test('longest path: results, float and the critical path', () => {
  const { doc, dur, A, B, C, D, E } = pertBoard();
  const r = Q.propagate(doc, { prop: dur.id, arrows: 'before', mode: 'max', dir: 'forward' });
  assert.deepEqual([A, B, C, D].map(c => r.values.get(c.id)), [2, 6, 5, 11]);
  assert.equal(r.largest, 11);
  assert.equal(r.float.get(C.id), 1);
  assert.deepEqual([...r.critical].sort(), [A.id, B.id, D.id].sort());
  assert.equal(r.criticalArrows.size, 2, 'A→B and B→D');
  assert.equal(r.values.get(E.id), Infinity, 'cards in a cycle are ∞');
  assert.equal(r.cycles, 2);
});

test('roll-up sum against the arrows, and shortest path', () => {
  const doc = M.blank();
  const cost = M.addProperty(doc, 'Cost', 'number');
  const P = M.addCard(doc, { title: 'project', [cost.id]: 0 });
  const X = M.addCard(doc, { title: 'x', [cost.id]: 10 });
  const Y = M.addCard(doc, { title: 'y', [cost.id]: 5 });
  const Z = M.addCard(doc, { title: 'z', [cost.id]: 1 });
  for (const [a, b] of [[P, X], [P, Y], [X, Z]]) M.addConnection(doc, a.id, b.id, 'before'); // parent → part
  const sum = Q.propagate(doc, { prop: cost.id, arrows: 'before', mode: 'sum', dir: 'backward' });
  assert.equal(sum.values.get(X.id), 11);
  assert.equal(sum.values.get(P.id), 16);
  const min = Q.propagate(doc, { prop: cost.id, arrows: 'before', mode: 'min', dir: 'forward' });
  assert.equal(min.values.get(Z.id), 11);
  assert.equal(Q.propagate(doc, { prop: 'nope', arrows: 'before', mode: 'max', dir: 'forward' }), null);
});

// ---- Relative dates and any/all ----
test('relative date conditions and matching any or all', () => {
  const doc = M.blank();
  const due = M.addProperty(doc, 'Due', 'date');
  const today = Q.period('today')[0];
  const d = n => Q.shiftDate('day', today, n);
  const make = (t, v) => M.addCard(doc, { title: t, [due.id]: v });
  const past = make('past', d(-3)), now = make('now', today), soon = make('soon', d(5)), later = make('later', d(30));
  const span = make('span', { from: d(-10), to: d(2) }), none = make('none', '');
  const view = M.activeView(doc);
  const show = (...terms) => { view.filter = { text: '', terms, match: view.filter.match }; return Q.visibleCards(doc, view).map(c => c.values.title).sort(); };
  view.filter.match = 'all';
  assert.deepEqual(show({ prop: due.id, op: 'overdue' }), ['past']);
  assert.deepEqual(show({ prop: due.id, op: 'today' }), ['now', 'span']);
  assert.deepEqual(show({ prop: due.id, op: 'next7' }), ['now', 'soon', 'span']);
  assert.deepEqual(show({ prop: due.id, op: 'last7' }), ['now', 'past', 'span']);
  assert.ok(!show({ prop: due.id, op: 'thismonth' }).includes('none'));
  view.filter.match = 'any';
  assert.deepEqual(show({ prop: due.id, op: 'overdue' }, { prop: due.id, op: 'empty' }), ['none', 'past']);
  view.filter.match = 'all';
  assert.deepEqual(show({ prop: due.id, op: 'overdue' }, { prop: due.id, op: 'empty' }), []);
  assert.equal(M.validate(doc).views[0].filter.match, 'all');
  void [later, soon];
});

// ---- Links and images ----
test('links: safe schemes only, names, search, CSV round trip; images are data URLs', () => {
  const doc = M.sample();
  const c = titled(doc, 'Build API');
  assert.equal(M.normalizeUrl('javascript:alert(1)'), '');
  assert.equal(M.normalizeUrl('data:text/html,hi'), '');
  assert.equal(M.normalizeUrl('example.com/docs'), 'https://example.com/docs');
  const link = M.addLink(doc, c.id, 'https://www.example.com/spec/');
  assert.equal(link.name, 'example.com/spec');
  assert.equal(M.addLink(doc, c.id, 'https://www.example.com/spec/'), null, 'no duplicates');
  const view = M.activeView(doc);
  view.filter = { text: 'example.com', terms: [], match: 'all' };
  assert.deepEqual(Q.visibleCards(doc, view).map(x => x.values.title), ['Build API']);
  const again = IO.importCSV(IO.exportCSV(doc));
  assert.deepEqual(again.cards.find(x => x.values.title === 'Build API').links.map(l => l.url), ['https://www.example.com/spec/']);
  assert.ok(!again.properties.some(p => p.name === 'Links'), 'the Links column is not a property');
  M.setImage(doc, c.id, 'data:image/png;base64,AAAA');
  assert.equal(c.image, 'data:image/png;base64,AAAA');
  M.setImage(doc, c.id, 'https://example.com/x.png');
  assert.equal(c.image, '', 'only embedded images');
  const bad = M.clone(doc);
  bad.cards[0].links = [{ url: 'javascript:alert(1)' }, { url: 'https://ok.example' }];
  assert.deepEqual(M.validate(bad).cards[0].links.map(l => l.url), ['https://ok.example'], 'unsafe links are dropped on load');
});

// ---- Export ----
test('SVG export draws every visible card, the headers and the arrows, and escapes text', () => {
  const X = require('../board/board-export.js');
  const doc = M.sample();
  titled(doc, 'Build API').values.title = 'Build <API> & "docs"';
  const view = M.activeView(doc);
  const s = X.toSVG(doc, view);
  assert.ok(s.startsWith('<svg') && s.endsWith('</svg>'));
  assert.ok(s.includes('Build &lt;API&gt; &amp;') && !s.includes('<API>'), 'text is escaped');
  for (const c of doc.cards) assert.ok(s.includes(X.fit(c.values.title, 148, 13, 600, 2)[0].replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').slice(0, 6)), 'card ' + c.values.title);
  assert.equal((s.match(/marker-end=/g) || []).length, doc.connections.length, 'one arrowhead per arrow');
  view.arrows = { before: 'hide', relates: 'hide' };
  assert.equal((X.toSVG(doc, view).match(/marker-end=/g) || []).length, 0, 'hidden arrow types are left out');
  assert.deepEqual(X.fit('a very long title that needs wrapping into lines', 60, 13, 600, 2).length, 2);
});

test('tags axis: neighbouring tags stretch, separate tags make linked copies', () => {
  const doc = M.sample();
  const view = doc.views.find(v => v.name === 'By area');
  const area = byName(doc, 'Area');
  const lay = L.compute(doc, view);
  assert.deepEqual(lay.xKeys, ['frontend', 'backend', 'infra', 'docs']);
  const bug = titled(doc, 'Fix sign-up bug'), api = titled(doc, 'Build API');
  const bugPieces = [...lay.cards].filter(([, r]) => r.card === bug.id);
  assert.equal(bugPieces.length, 2, 'frontend and infra are apart: two linked copies');
  assert.deepEqual(bugPieces.map(([k, r]) => [k === bug.id, r.copy, r.copies]), [[true, 0, 2], [false, 1, 2]]);
  assert.deepEqual(bugPieces.map(([, r]) => lay.xKeys[r.span.x0]), ['frontend', 'infra']);
  const apiPieces = [...lay.cards].filter(([, r]) => r.card === api.id);
  assert.equal(apiPieces.length, 1, 'backend and infra are neighbours: one card');
  assert.deepEqual([apiPieces[0][1].span.x0, apiPieces[0][1].span.x1], [1, 2]);
  const solids = [...lay.cards.values()].map(L.solid);
  for (let i = 0; i < solids.length; i++) for (let j = i + 1; j < solids.length; j++) assert.ok(!L.overlaps(solids[i], solids[j]), 'no overlap');
  // Reordering the tag values joins the copies into one stretched card.
  M.setValueOrder(doc, area.id, ['frontend', 'infra', 'backend', 'docs']);
  assert.equal([...L.compute(doc, view).cards.values()].filter(r => r.card === bug.id).length, 1);
  void area;
});

test('tags axis: totals per tag, moving and stretching one copy, renaming a tag', () => {
  const doc = M.sample();
  const view = doc.views.find(v => v.name === 'By area');
  const area = byName(doc, 'Area'), cost = byName(doc, 'Cost');
  view.total = cost.id;
  const t = Q.totals(doc, view, doc.cards);
  assert.equal(t.cols.frontend, 300 + 120);
  assert.equal(t.cols.infra, 500 + 150 + 120, 'a card counts fully under each of its tags');
  const keys = Q.axisKeys(area, doc.cards); // frontend, backend, infra, docs
  const bug = titled(doc, 'Fix sign-up bug');
  // Drag the infra copy to docs: infra is replaced by docs, frontend stays.
  assert.deepEqual(Q.retag(area, keys, bug.values[area.id], 2, 2, 3, 3), ['frontend', 'docs']);
  // Stretch the frontend copy right over backend: backend is added.
  assert.deepEqual(Q.retag(area, keys, bug.values[area.id], 0, 0, 0, 1).sort(), ['backend', 'frontend', 'infra']);
  // Into "(empty)": the dragged copy's tag is removed.
  assert.deepEqual(Q.retag(area, keys, bug.values[area.id], 2, 2, 1, 0), ['frontend']);
  M.renameValue(doc, area.id, 'infra', 'ops');
  assert.deepEqual(bug.values[area.id], ['frontend', 'ops']);
  assert.ok(area.values.includes('ops') && !area.values.includes('infra'));
  const X = require('../board/board-export.js');
  const svgText = X.toSVG(doc, view);
  assert.equal((svgText.match(/Fix sign-up/g) || []).length, 2, 'export draws both copies');
});

test('to-do lines in notes become todo cards: marks, place, ticks, backlinks', () => {
  const A = require('../board/board-actions.js');
  const T = require('../board/board-todo.js');
  const today = '2026-12-11'; // a Friday
  assert.equal(A.readDate('20/12/2026', today), '2026-12-20');
  assert.equal(A.readDate('20/12', today), '2026-12-20');
  assert.equal(A.readDate('5/1', today), '2027-01-05', 'a day long past means next year');
  assert.equal(A.readDate('20 Dec', today), '2026-12-20');
  assert.equal(A.readDate('Dec 20 2027', today), '2027-12-20');
  assert.equal(A.readDate('tomorrow', today), '2026-12-12');
  assert.equal(A.readDate('fri', today), '2026-12-11', 'today counts');
  assert.equal(A.readDate('mon', today), '2026-12-14');
  assert.equal(A.readDate('soon', today), '');
  const r = A.readMarks('Order spare gaskets @Can @Elif Kaya due 20/12/2026 sch 15/12, 18/12', { today, names: ['Elif Kaya'] });
  assert.deepEqual(r, { title: 'Order spare gaskets', assigned: ['Can', 'Elif Kaya'], due: '2026-12-20', scheduled: ['2026-12-15', '2026-12-18'] });
  assert.equal(A.readMarks('Work on the schedule, due soon', { today }).title, 'Work on the schedule, due soon', 'words that are not marks stay');
  const doc = M.sample();
  const meet = M.addCard(doc, { [doc.properties[0].id]: 'Meeting 16 Dec' });
  meet.notes = 'Notes\n- [ ] Order gaskets @Can due 20/12/2026\n- [x] Done already\n  [ ] Call vendor sch 15/12/2026\n- [ ] [[Meeting 16 Dec]]';
  assert.deepEqual(A.openLines(meet.notes).map(l => l.src), [1, 3]);
  const picks = A.openLines(meet.notes).map(l => ({ src: l.src, ...A.readMarks(l.text, { today }) }));
  const made = A.makeTodos(doc, meet.id, picks, meet.id);
  assert.equal(made.length, 2);
  assert.ok(made.every(c => c.parent === meet.id && T.isTodo(c) && T.statusOf(c) === 'Todo'));
  assert.deepEqual(made[0].values[T.ID.assigned], ['Can']);
  assert.equal(made[0].values[T.ID.due], '2026-12-20');
  assert.deepEqual(made[1].values[T.ID.scheduled], ['2026-12-15']);
  assert.deepEqual(made[0].from, { card: meet.id, line: 'Order gaskets @Can due 20/12/2026' });
  assert.equal(meet.notes.split('\n')[1], '- [ ] [[Order gaskets]]');
  assert.equal(meet.notes.split('\n')[3], '  [ ] [[Call vendor]]');
  assert.equal(T.progress(doc, meet.id).todos, 2);
  // Ticks: the card's status ticks the line; a line ticked by hand sets the card.
  T.setStatus(doc, made[0].id, 'Done'); A.syncTicks(doc);
  assert.equal(meet.notes.split('\n')[1], '- [x] [[Order gaskets]]');
  const before = meet.notes; meet.notes = meet.notes.replace('  [ ] [[Call vendor]]', '  [x] [[Call vendor]]');
  A.pushTicks(doc, before, meet.notes);
  assert.equal(T.statusOf(made[1]), 'Done');
  // A title in use gets a number, so the link finds the new card.
  doc.notes = '[ ] Order gaskets';
  const [twin] = A.makeTodos(doc, null, [{ src: 0, title: 'Order gaskets' }], null);
  assert.equal(M.card(doc, twin.id).values[doc.properties[0].id], 'Order gaskets (2)');
  assert.deepEqual(twin.from, { line: 'Order gaskets' });
  // Backlinks and origin.
  const other = M.addCard(doc, { [doc.properties[0].id]: 'Weekly review' });
  other.notes = 'check [[order gaskets]] first';
  assert.deepEqual(A.backlinks(doc, made[0].id).map(b => [b.owner, b.src]), [[meet.id, 1], [other.id, 0]]);
  assert.deepEqual(A.origin(doc, made[0].id), { owner: meet.id, src: 1, line: 'Order gaskets @Can due 20/12/2026', gone: false });
  meet.notes = meet.notes.replace('- [x] [[Order gaskets]]\n', '');
  assert.equal(A.origin(doc, made[0].id).gone, true);
  // Kept when saved; dropped from a copy and when the card it came from is gone.
  const back = M.validate(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(M.card(back, made[0].id).from, made[0].from);
  assert.equal(M.copyCards(doc, [made[0].id])[0].from, undefined);
  doc.cards = doc.cards.filter(c => c.id !== meet.id && c.parent !== meet.id || c.id === made[0].id);
  delete M.card(doc, made[0].id).parent;
  assert.equal(M.card(M.validate(JSON.parse(JSON.stringify(doc))), made[0].id).from, undefined);
});

test('[[links]] to cards by title or path, to boards and to other board files', () => {
  const A = require('../board/board-actions.js');
  const doc = M.blank(), t = doc.properties[0].id;
  const r201 = M.addCard(doc, { [t]: 'R-201' }), r305 = M.addCard(doc, { [t]: 'R-305' });
  const p1 = M.addCard(doc, { [t]: 'Feed pump' }); p1.parent = r201.id;
  const p2 = M.addCard(doc, { [t]: 'Feed pump' }); p2.parent = r305.id;
  const solo = M.addCard(doc, { [t]: 'Gaskets' }); solo.parent = r201.id;
  assert.equal(A.resolve(doc, 'gaskets').card, solo);
  assert.equal(A.resolve(doc, 'R-305 › Feed pump').card, p2);
  assert.equal(A.resolve(doc, 'Main board › R-305 › Feed pump').card, p2);
  assert.deepEqual(A.resolve(doc, 'Main board'), { board: null });
  assert.deepEqual(A.resolve(doc, 'Projects 2026 › Spare pump', ['Projects 2026']), { file: 'Projects 2026', path: ['Spare pump'] });
  assert.deepEqual(A.resolve(doc, 'Projects 2026', ['Projects 2026']), { file: 'Projects 2026', path: [] });
  assert.equal(A.resolve(doc, 'Nowhere'), null);
  assert.equal(A.linkFor(doc, solo.id), 'Gaskets');
  assert.equal(A.linkFor(doc, p2.id), 'R-305 › Feed pump', 'a title used twice gets its parent');
  // Renaming keeps path links; backlinks find path links too.
  r305.notes = 'see [[R-305 › Feed pump]] and [[Gaskets]]';
  M.setValue(doc, p2.id, t, 'Feed pump B');
  assert.equal(r305.notes, 'see [[R-305 › Feed pump B]] and [[Gaskets]]');
  assert.deepEqual(A.backlinks(doc, p2.id).map(b => [b.owner, b.same]), [[r305.id, false]]);
});

test('notes: YTNH highlight (==), underline (<u>) and quote (>); quote and clear formatting in the Markdown text', () => {
  const NT = require('../board/board-notes.js');
  const st = s => NT.inline(s).map(p => (p.h ? 'H' : '') + (p.u ? 'U' : '') + (p.b ? 'B' : '') + ':' + p.t).join('|');
  assert.equal(st('a ==hi== <u>un</u> ==**b**=='), ':a |H:hi|: |U:un|: |HB:b');
  assert.equal(st('x \\== y \\<u>z'), ':x == y <u>z');
  assert.equal(st('no == close'), ':no == close');
  assert.equal(NT.inline('[[A==B]] and https://x.com/?a==b==c').filter(p => p.h).length, 0); // links are never highlighted inside
  const q = NT.parse('> said **this**\n>\nplain')[0];
  assert.equal(q.kind, 'quote'); assert.equal(q.spans.map(p => p.t).join(''), 'said this');
  assert.equal(NT.parse('>\n')[0].kind, 'quote');
  assert.equal(NT.wrap('abc', 0, 3, '<u>', '</u>').text, '<u>abc</u>');
  assert.equal(NT.wrap('<u>abc</u>', 3, 6, '<u>', '</u>').text, 'abc');
  assert.equal(NT.wrap('a b', 0, 3, '==').text, '==a b==');
  assert.equal(NT.toggleQuote('# Head\n- item', 0, 10).text, '> Head\n> item');
  assert.equal(NT.toggleQuote('> a\n> b', 0, 5).text, 'a\nb');
  assert.equal(NT.clearFormat('## **Big** [[Card]] ==x== 2*3\n- [ ] do [it](https://a.com)', 0, 60).text, 'Big [[Card]] x 2\\*3\ndo [it](https://a.com)');
  assert.equal(NT.clearFormat('> - not a list', 0, 3).text, '\\- not a list');
  assert.equal(NT.plain('==a== <u>b</u>\n> c'), 'a b\nc');
});

test('project cards: kind, built-in fields, nearest project, done date, approval-system fields', () => {
  const T = require('../board/board-todo.js');
  const doc = M.blank();
  const title = doc.properties[0].id;
  const prog = M.addCard(doc, { [title]: 'Tank farm' }), sub = M.addCard(doc, { [title]: 'Tank 4' }), task = M.addCard(doc, { [title]: 'Drawings' });
  T.setKind(doc, [prog.id, sub.id], 'project');
  assert.equal(prog.kind, 'project');
  for (const b of T.PROJECT) assert.ok(M.prop(doc, b.id)?.builtin === b.key, b.id + ' added');
  assert.deepEqual(M.prop(doc, T.PID.stage).values, T.STAGES);
  // Inside: Tank 4 sits in Tank farm, Drawings in Tank 4: Drawings belongs to its nearest project, Tank 4.
  sub.parent = prog.id;
  task.parent = sub.id;
  assert.equal(T.projectOf(doc, task.id).id, sub.id);
  assert.equal(T.projectOf(doc, sub.id).id, prog.id);
  assert.equal(T.projectOf(doc, prog.id), null);
  // Saved and loaded: kind and fields stay, the external link is kept only when it is well formed.
  M.setValue(doc, prog.id, T.PID.code, 'PA-2026-070');
  M.setValue(doc, prog.id, T.PID.end, '2027-07-09'); M.setValue(doc, prog.id, T.PID.approvedEnd, '2027-06-30');
  prog.ext = { system: 'Approval system', id: 'PA-2026-070', owns: [T.PID.code, 'nope', title], syncedAt: '2026-12-12T07:10' };
  sub.ext = { id: 'x' };
  let again = IO.fromJSON(IO.toJSON(doc));
  const P2 = again.cards.find(c => c.id === prog.id);
  assert.equal(P2.kind, 'project');
  assert.deepEqual(P2.ext, { system: 'Approval system', id: 'PA-2026-070', owns: [T.PID.code], syncedAt: '2026-12-12T07:10' });
  assert.equal(again.cards.find(c => c.id === sub.id).ext, undefined);
  assert.ok(T.synced(P2, T.PID.code) && !T.synced(P2, T.PID.end));
  assert.equal(T.overApproved(P2), 9);
  // A copy is not the project the approval system knows.
  M.duplicateCards(again, [prog.id]);
  const made = again.cards.find(c => c.id !== prog.id && c.values[title] === 'Tank farm' && c.kind === 'project');
  assert.ok(made && !made.ext, 'the copy has no external id');
  // Project fields cannot be deleted while there are projects; todo fields are not held back by projects.
  assert.throws(() => M.deleteProperty(doc, T.PID.stage), /Project cards/);
  // Back to a note: the values stay (unused), the kind goes.
  T.setKind(doc, [sub.id], 'note');
  assert.equal(sub.kind, undefined);
  // Done date: set when a todo becomes Done (by the Card tab, a tick or a column), cleared when reopened.
  T.setKind(doc, [task.id], 'todo');
  T.setStatus(doc, task.id, 'Done');
  assert.match(task.doneAt, /^\d{4}-\d\d-\d\d$/);
  task.doneAt = '2026-12-01';
  T.setStatus(doc, task.id, 'Done');
  assert.equal(task.doneAt, '2026-12-01', 'Done again keeps the first day');
  T.toggleDone(doc, task.id);
  assert.equal(task.doneAt, undefined);
  M.setValue(doc, task.id, T.ID.status, 'Done');
  assert.ok(task.doneAt, 'a status set directly (a column) stamps it too');
  again = IO.fromJSON(IO.toJSON(doc));
  assert.equal(again.cards.find(c => c.id === task.id).doneAt, task.doneAt);
  // "Your name" and its other spellings match Assigned values, ignoring case and spaces.
  assert.ok(T.isMine(['Bob', ' alper  e. '], ['Alper E.', 'AE']));
  assert.ok(!T.isMine('Bob', ['Alper E.']));
  assert.ok(!T.isMine('', []));
});

test('cross-board index: projects, nearest project, to-do lines in notes, late and open counts, one entry per approval-system project', () => {
  const T = require('../board/board-todo.js'), X = require('../board/board-index.js');
  const make = () => { const d = M.blank(); return [d, d.properties[0].id]; };
  const [doc, ti] = make();
  const prog = M.addCard(doc, { [ti]: 'Tank farm' }), sub = M.addCard(doc, { [ti]: 'Tank 4' }), task = M.addCard(doc, { [ti]: 'Drawings' }), loose = M.addCard(doc, { [ti]: 'Loose todo' });
  T.setKind(doc, [prog.id, sub.id], 'project'); sub.parent = prog.id; task.parent = sub.id;
  T.setKind(doc, [task.id, loose.id], 'todo');
  M.setValue(doc, task.id, T.ID.due, '2026-12-01'); M.setValue(doc, task.id, T.ID.assigned, ['Alper E.']);
  M.setValue(doc, sub.id, T.PID.stage, 'Execute'); M.setValue(doc, sub.id, T.PID.pstatus, 'At risk'); M.setValue(doc, sub.id, T.PID.code, 'PA-77');
  sub.notes = '- [ ] Call vendor @AE due 20/12/2026\n- [x] Survey done\n- [ ] [[Drawings]]\nNot a task';
  prog.ext = { system: 'Approval', id: 'PA-70', owns: [] };
  const ix = X.build([{ key: 'open', name: 'Here', kind: 'open', doc }], '2026-12-13');
  const P = t => ix.projects.find(p => p.title === t);
  assert.equal(ix.projects.length, 2);
  assert.equal(P('Tank 4').parent, P('Tank farm').key);
  assert.deepEqual([P('Tank 4').stage, P('Tank 4').status, P('Tank 4').code], ['Execute', 'At risk', 'PA-77']);
  // Items: the todo cards and the to-do lines (a line that only links to a todo card is that card).
  assert.deepEqual(ix.items.map(i => i.kind + ':' + i.title).sort(), ['line:Call vendor', 'line:Survey done', 'todo:Drawings', 'todo:Loose todo']);
  const call = ix.items.find(i => i.title === 'Call vendor');
  assert.deepEqual([call.assigned, call.due, call.status, call.project], [['AE'], '2026-12-20', 'Todo', P('Tank 4').key]);
  assert.equal(ix.items.find(i => i.title === 'Drawings').project, P('Tank 4').key, 'nearest project');
  assert.equal(ix.items.find(i => i.title === 'Loose todo').project, null);
  // Late and open items count for every project above them (a programme adds up its sub-projects).
  assert.deepEqual([P('Tank 4').late, P('Tank 4').open, P('Tank farm').late, P('Tank farm').open], [1, 2, 1, 2]);
  // Yours: assigned to your name or one of its spellings.
  assert.deepEqual(X.mine(ix, ['Alper E.', 'AE']).map(i => i.title).sort(), ['Call vendor', 'Drawings']);
  // Grouped by Stage (in the Stage list's order, no stage last), found by name or code.
  assert.deepEqual(X.byStage(ix.projects).map(g => [g.stage, g.projects.length]), [['Execute', 1], ['', 1]]);
  assert.deepEqual(X.findProjects(ix.projects, 'pa-77').map(p => p.title), ['Tank 4']);
  assert.deepEqual(X.findProjects(ix.projects, 'tank').map(p => p.title), ['Tank 4', 'Tank farm']);
  // Another file holding the same approval-system project (a copy of the file) lists it once.
  const [other, t2] = make();
  const dup = M.addCard(other, { [t2]: 'Tank farm (old copy)' }); T.setKind(other, [dup.id], 'project'); dup.ext = { system: 'Approval', id: 'PA-70', owns: [] };
  const two = X.build([{ key: 'open', name: 'Here', kind: 'open', doc }, { key: 'file:1', name: 'Old', kind: 'file', doc: M.validate(other) }], '2026-12-13');
  assert.equal(two.projects.filter(p => p.ext?.id === 'PA-70').length, 1);
  assert.equal(two.projects.find(p => p.ext?.id === 'PA-70').src, 'open');
});

test('Tasks: yours by name, grouped Overdue / Today / This week / Later / No date / Done this week; projects you lead; one project', () => {
  const T = require('../board/board-todo.js'), X = require('../board/board-index.js');
  const doc = M.blank(), ti = doc.properties[0].id;
  const prog = M.addCard(doc, { [ti]: 'Programme' }), p = M.addCard(doc, { [ti]: 'Sub' }); T.setKind(doc, [prog.id, p.id], 'project'); p.parent = prog.id;
  M.setValue(doc, prog.id, T.PID.leader, 'Alper E.');
  const mk = (t, set, who = ['AE']) => { const c = M.addCard(doc, { [ti]: t }); c.parent = p.id; T.setKind(doc, [c.id], 'todo'); M.setValue(doc, c.id, T.ID.assigned, who); set(c); return c; };
  mk('late due', c => M.setValue(doc, c.id, T.ID.due, '2026-12-10'));
  mk('scheduled past', c => M.setValue(doc, c.id, T.ID.scheduled, '2026-12-11'));
  mk('today', c => M.setValue(doc, c.id, T.ID.scheduled, '2026-12-14'));
  mk('sunday', c => { M.setValue(doc, c.id, T.ID.scheduled, '2026-12-20'); M.setValue(doc, c.id, T.ID.due, '2026-12-01'); });
  mk('milestone this week', c => M.setValue(doc, c.id, T.ID.milestone, '2026-12-14'));
  mk('target next month', c => M.setValue(doc, c.id, T.ID.target, '2027-01-01'));
  mk('no date', () => {});
  mk('done monday', c => { T.setStatus(doc, c.id, 'Done', '2026-12-14'); c.doneAt = '2026-12-14'; });
  mk('done last week', c => { T.setStatus(doc, c.id, 'Done'); c.doneAt = '2026-12-11'; });
  mk('cancelled', c => T.setStatus(doc, c.id, 'Cancelled'));
  mk('bobs', () => {}, ['Bob']);
  doc.notes = '- [ ] Board line @AE sch 15/12/2026';
  const ix = X.build([{ key: 'open', name: 'B', kind: 'open', doc }], '2026-12-14'); // a Monday
  const names = ['Alper E.', 'AE'];
  const g = X.myWork(ix, names), titles = k => g[k].map(x => x.title);
  assert.deepEqual(titles('overdue'), ['late due', 'scheduled past', 'sunday']); // a passed Due is overdue, whatever is scheduled
  assert.deepEqual(titles('today'), ['today']);
  assert.deepEqual(titles('week'), ['Board line', 'milestone this week']);
  assert.deepEqual(titles('later'), ['target next month']);
  assert.deepEqual(titles('none'), ['no date']);
  assert.deepEqual(titles('done'), ['done monday']);
  assert.equal(g.week.find(x => x.title === 'milestone this week').when.date, '2026-12-20');
  assert.equal(g.later[0].when.date, '2027-01-31');
  // Projects I lead: everything in them (sub-projects too), whoever it is assigned to.
  const lead = X.myWork(ix, names, { mode: 'lead' });
  assert.ok(lead.none.some(x => x.title === 'bobs') && !lead.week.some(x => x.title === 'Board line'));
  // One project (with its sub-projects), or no project.
  const progKey = ix.projects.find(x => x.title === 'Programme').key;
  assert.equal(X.myWork(ix, names, { project: progKey }).today.length, 1);
  assert.deepEqual(X.myWork(ix, names, { project: '' }).week.map(x => x.title), ['Board line']);
  // Whose: one person, nobody, everyone.
  const one = M.addCard(doc, { [ti]: 'nobodys' }); one.parent = p.id; T.setKind(doc, [one.id], 'todo');
  const ix2 = X.build([{ key: 'open', name: 'B', kind: 'open', doc }], '2026-12-14');
  assert.deepEqual(X.people(ix2), ['AE', 'Bob']);
  assert.deepEqual(X.myWork(ix2, names, { mode: 'person', person: 'bob' }).none.map(x => x.title), ['bobs']);
  assert.deepEqual(X.myWork(ix2, names, { mode: 'none' }).none.map(x => x.title), ['nobodys']);
  const all = X.myWork(ix2, [], { mode: 'all' });
  assert.deepEqual(all.none.map(x => x.title), ['bobs', 'no date', 'nobodys']);
  assert.equal(all.overdue.length, 3);
});

test('Tasks: sub-tasks (parentTask, done/all at any depth), the cards above, ordered arrows (after / next, waiting, cannot make it) and links', () => {
  const T = require('../board/board-todo.js'), X = require('../board/board-index.js');
  const doc = M.blank(), ti = doc.properties[0].id;
  const add = (t, parent, todo = true) => { const c = M.addCard(doc, { [ti]: t }); c.parent = parent || null; if (todo) T.setKind(doc, [c.id], 'todo'); return c; };
  const box = add('Engineering', null, false), top = add('RFQ', box.id), plain = add('Folder', top.id, false);
  const a = add('Spec', plain.id), b = add('Shortlist', top.id), c = add('Send', b.id), x = add('Cancelled one', top.id);
  T.setStatus(doc, a.id, 'Done'); T.setStatus(doc, x.id, 'Cancelled');
  top.notes = '- [ ] Call vendor';
  const award = add('Award', null), note = add('Datasheet', null, false);
  M.setValue(doc, award.id, T.ID.due, '2026-12-18'); M.setValue(doc, top.id, T.ID.due, '2026-12-22');
  M.addConnection(doc, top.id, award.id, 'before'); M.addConnection(doc, award.id, note.id, 'relates'); M.addConnection(doc, b.id, award.id, 'both');
  const ix = X.build([{ key: 'open', name: 'B', kind: 'open', doc }], '2026-12-14'), it = t => ix.items.find(y => y.title === t);
  assert.equal(it('Spec').parentTask, it('RFQ').key); // through the plain card
  assert.equal(it('Send').parentTask, it('Shortlist').key);
  assert.equal(it('Call vendor').parentTask, it('RFQ').key); // a line in a todo's notes
  assert.deepEqual([it('RFQ').subDone, it('RFQ').subTotal], [1, 4]); // Spec (done), Shortlist, Send, Call vendor; not the cancelled one
  assert.deepEqual(it('Spec').chain.map(y => y.title + ':' + y.kind), ['Engineering:card', 'RFQ:todo', 'Folder:card']);
  assert.deepEqual(X.subTasks(ix, it('RFQ').key).map(y => y.item.title + y.depth), ['Spec1', 'Shortlist1', 'Send2', 'Cancelled one1', 'Call vendor1']);
  assert.deepEqual(it('Award').after, [it('RFQ').key]); assert.deepEqual(it('RFQ').next, [it('Award').key]);
  assert.deepEqual(X.waitingFor(ix, it('Award')).map(y => y.title), ['RFQ']);
  assert.ok(X.cannotMake(ix, it('Award'))); // due 18 Dec, waits for RFQ due 22 Dec
  assert.deepEqual(it('Award').links.map(l => l.title + ':' + l.dir + ':' + l.kind).sort(), ['Datasheet:out:card', 'Shortlist:both:todo']);
  T.setStatus(doc, top.id, 'Done');
  const ix2 = X.build([{ key: 'open', name: 'B', kind: 'open', doc }], '2026-12-14');
  assert.equal(X.waitingFor(ix2, ix2.items.find(y => y.title === 'Award')).length, 0);
});

test('moving cards into a card keeps their slots and arrow text in the same view; the board they left forgets them', () => {
  const doc = M.blank(), ti = doc.properties[0].id, v = M.activeView(doc);
  const box = M.addCard(doc, { [ti]: 'Box' }), a = M.addCard(doc, { [ti]: 'A' }), b = M.addCard(doc, { [ti]: 'B' }), c = M.addCard(doc, { [ti]: 'C' });
  M.setPosition(v, a.id, { c: 2, r: 1 }); M.setPosition(v, b.id, { c: 0, r: 3 }); M.setPosition(v, c.id, { c: 1, r: 0 });
  const k = M.addConnection(doc, a.id, b.id, doc.connectionTypes[0].id, { fromSide: 'r', toSide: 'l' });
  const pk = (v.x || '-') + '|' + (v.y || '-');
  v.labelPos = { [pk]: { [k.id]: { dx: 10, dy: -5 } } };
  M.moveCards(doc, [a.id, b.id], box.id);
  assert.ok(!v.positions[pk][a.id] && !v.positions[pk][b.id] && v.positions[pk][c.id], 'the main board forgets only the moved ones');
  assert.ok(!v.labelPos, 'and the moved arrow text');
  M.enterBoard(doc, box.id);
  const w = M.activeView(doc);
  assert.deepEqual([w.positions[pk][a.id], w.positions[pk][b.id]], [{ c: 2, r: 1 }, { c: 0, r: 3 }]);
  assert.deepEqual(w.labelPos[pk][k.id], { dx: 10, dy: -5 });
  assert.equal(doc.connections[0].fromSide, 'r');
  // A view that differs (another name, other columns and rows) gets nothing.
  M.enterBoard(doc, null);
  const box2 = M.addCard(doc, { [ti]: 'Box 2' }), d = M.addCard(doc, { [ti]: 'D' });
  M.setPosition(M.activeView(doc), d.id, { c: 4, r: 4 });
  doc.boards = { ...(doc.boards || {}), [box2.id]: { views: [{ ...structuredClone(M.activeView(doc)), id: 'vx', name: 'Other', x: 'nothing-like-it', positions: {} }], activeView: 'vx' } };
  M.moveCards(doc, [d.id], box2.id);
  assert.deepEqual(doc.boards[box2.id].views[0].positions, {});
});

test('copying or linking cards into a card keeps their slots and arrow text in the same view; copies bring their arrows', () => {
  const doc = M.blank(), ti = doc.properties[0].id, v = M.activeView(doc), pk = (v.x || '-') + '|' + (v.y || '-');
  const box = M.addCard(doc, { [ti]: 'Box' }), box2 = M.addCard(doc, { [ti]: 'Box 2' }), a = M.addCard(doc, { [ti]: 'A' }), b = M.addCard(doc, { [ti]: 'B' });
  M.setPosition(v, a.id, { c: 2, r: 1 }); M.setPosition(v, b.id, { c: 0, r: 3 });
  const k = M.addConnection(doc, a.id, b.id, doc.connectionTypes[0].id, { fromSide: 'r', toSide: 'l' });
  v.labelPos = { [pk]: { [k.id]: { dx: 10, dy: -5 } } };
  const made = M.copyCards(doc, [a.id, b.id], box.id);
  assert.deepEqual(v.positions[pk][a.id], { c: 2, r: 1 }, 'the originals stay put');
  const k2 = doc.connections.find(x => x.from === made[0].id && x.to === made[1].id);
  assert.ok(k2 && k2.fromSide === 'r', 'the arrow between them is copied');
  const linked = M.linkCards(doc, [a.id, b.id], box2.id);
  assert.equal(linked.length, 2);
  M.enterBoard(doc, box.id);
  let w = M.activeView(doc);
  assert.deepEqual([w.positions[pk][made[0].id], w.positions[pk][made[1].id]], [{ c: 2, r: 1 }, { c: 0, r: 3 }]);
  assert.deepEqual(w.labelPos[pk][k2.id], { dx: 10, dy: -5 });
  M.enterBoard(doc, box2.id);
  w = M.activeView(doc);
  assert.deepEqual([w.positions[pk][a.id], w.positions[pk][b.id]], [{ c: 2, r: 1 }, { c: 0, r: 3 }]);
  assert.deepEqual(w.labelPos[pk][k.id], { dx: 10, dy: -5 });
});

test('saved views are shared by every board of a file: same ids, Save / Rename / Delete everywhere, places per board; old files merged by name', () => {
  const doc = M.blank(), ti = doc.properties[0].id, st = doc.properties[1].id;
  const box = M.addCard(doc, { [ti]: 'Box' }), a = M.addCard(doc, { [ti]: 'A' });
  M.addView(doc, 'Second'); const [v1, v2] = doc.views;
  M.setPosition(v2, a.id, { c: 1, r: 1 });
  M.enterBoard(doc, box.id);
  assert.deepEqual(doc.views.map(v => v.id), [v1.id, v2.id], 'a new board gets every saved view');
  assert.equal(doc.activeView, v2.id, 'in the view you came from');
  assert.deepEqual(M.activeView(doc).positions, {}, 'but not the places');
  // Save a change here: the main board's copy changes too; its places stay.
  M.activeView(doc).x = st; M.saveView(doc, M.activeView(doc));
  assert.equal(doc.boards[''].views[1].x, st);
  assert.deepEqual(doc.boards[''].views[1].positions[Object.keys(doc.boards[''].views[1].positions)[0]], { [a.id]: { c: 1, r: 1 } });
  M.renameView(doc, v2.id, 'Renamed');
  assert.equal(doc.boards[''].views[1].name, 'Renamed');
  // A view added here appears on the main board too; deleting removes it there.
  const v3 = M.addView(doc, 'Third');
  assert.ok(doc.boards[''].views.some(v => v.id === v3.id));
  M.deleteView(doc, v3.id);
  assert.ok(!doc.boards[''].views.some(v => v.id === v3.id));
  // Older files: each board had its own copies, under other ids. Same names are merged; others are added.
  const old = JSON.parse(JSON.stringify(doc));
  old.views = [{ ...old.views[0], id: 'vOld1' }, { ...old.views[1], id: 'vOnlyHere', name: 'Only here' }]; old.activeView = 'vOld1';
  const back = M.validate(old);
  assert.deepEqual(back.views.map(v => v.id), [v1.id, v2.id, 'vOnlyHere']);
  assert.equal(back.activeView, v1.id);
  assert.ok(back.boards[''].views.some(v => v.id === 'vOnlyHere'));
  // Ready for later: a view with an owner is seen only by that person; a project's board opens in the view marked for projects.
  doc.views[1].owner = 'AE';
  M.enterBoard(doc, null); doc.activeView = doc.views[0].id;
  doc.views.find(v => v.id === v2.id).owner = 'AE';
  assert.deepEqual(M.viewsFor(doc, ['Bob']).map(v => v.id), [v1.id]);
  assert.deepEqual(M.viewsFor(doc, ['ae']).map(v => v.id), [v1.id, v2.id]);
  doc.views[1].forProjects = true; M.saveView(doc, doc.views[1]);
  const p = M.addCard(doc, { [ti]: 'P' }); p.kind = 'project';
  M.enterBoard(doc, p.id);
  assert.equal(doc.activeView, v2.id);
  // Save as a new view, Just for me: the view has its owner on every board; a copy of it saved for everyone has none.
  const mine = M.saveViewAs(doc, 'Mine', { owner: 'AE' });
  assert.equal(mine.owner, 'AE');
  assert.ok(doc.boards[''].views.find(v => v.id === mine.id).owner === 'AE');
  assert.equal(M.saveViewAs(doc, 'Shared copy').owner, undefined);
});

// ---- Portfolio planning (board-portfolio.js) ----
const PF = require('../board/board-portfolio.js');
global.BoardPortfolio = PF; // validate calls it, as in the app
test('portfolio: a plan from the template, totals, months and the load', () => {
  const doc = M.blank(), ti = doc.properties[0].id;
  const pf = PF.ensure(doc);
  pf.people.push({ id: 'p1', name: 'Ana', role: 'r1', color: '#4f7cac', capacity: 100 }, { id: 'p2', name: 'Ben', role: 'r2', color: '#3f8f6e', capacity: 100 });
  pf.templates.High = { r1: [10, 20, 30, 40, 60, 20, 10], r2: [0, 0, 30, 0, 0, 0, 0] };
  const c = M.addCard(doc, { [ti]: 'Plant' }); c.kind = 'project'; c.values['proj-complexity'] = 'High';
  const start = PF.mIdx('2027-01');
  PF.newPlan(doc, c, start);
  assert.deepEqual(c.plan.stages.map(s => [s.a, s.b]), [['2027-01', '2027-01'], ['2027-02', '2027-03'], ['2027-04', '2027-06'], ['2027-07', '2027-10'], ['2027-11', '2028-04'], ['2028-05', '2028-06'], ['2028-07', '2028-07']]);
  assert.deepEqual(c.plan.stages[2].rows.r2, { who: 'p2', total: 30, v: [10, 10, 10], act: [null, null, null] });
  assert.deepEqual(c.plan.stages[1].rows.r1.v, [10, 10]);
  // A new total keeps the months' shape; a month typed changes only that month.
  const s3 = c.plan.stages[3]; s3.rows.r1.v = [5, 10, 10, 15];
  PF.setTotal(doc, s3, 'r1', 80); assert.deepEqual(s3.rows.r1.v, [10, 20, 20, 30]);
  PF.setMonth(doc, s3, 'r1', 0, 4, false); assert.equal(PF.sum(s3.rows.r1.v), 74);
  PF.setMonth(doc, s3, 'r1', 1, 25, true); assert.deepEqual(s3.rows.r1.act, [null, 25, null, null]);
  // Shorter months: the hours of the dropped month go into the months that stay; longer: the new month is empty.
  PF.setRange(doc, s3, start + 6, start + 8);
  assert.deepEqual(s3.rows.r1.v, [14, 30, 30]); assert.deepEqual(s3.rows.r1.act, [null, 25, null]);
  PF.setRange(doc, s3, start + 6, start + 9); assert.deepEqual(s3.rows.r1.v, [14, 30, 30, 0]);
  // A role not in the template is stored once something is typed.
  assert.ok(PF.rowOf(doc, c.plan.stages[0], 'r2').virtual);
  PF.setMonth(doc, c.plan.stages[0], 'r2', 0, 7, false); assert.equal(c.plan.stages[0].rows.r2.who, 'p2');
  // The load: Ana in Apr 27 (Basic) and the actual instead of the forecast when asked.
  assert.equal(PF.load(doc, 'p1', start + 3).h, 10);
  assert.equal(PF.load(doc, 'p1', start + 7, { actual: true, now: start + 9 }).h, 25);
  assert.equal(PF.load(doc, 'p1', start + 7, { actual: false, now: start + 9 }).h, 30);
  // Backlog: not counted, unless switched on or open.
  c.plan.backlog = true;
  assert.equal(PF.load(doc, 'p1', start + 3).h, 0);
  assert.equal(PF.load(doc, 'p1', start + 3, { open: c }).h, 10);
  c.plan.count = true; assert.equal(PF.load(doc, 'p1', start + 3).h, 10);
  assert.equal(PF.level(85, 100), 3); assert.equal(PF.level(101, 100), 4); assert.equal(PF.level(0, 100), 0);
  // Kept through validate (the file is read again).
  const again = M.validate(JSON.parse(JSON.stringify(doc)));
  const c2 = again.cards.find(x => x.id === c.id);
  assert.deepEqual(c2.plan, c.plan);
  assert.equal(again.portfolio.people.length, 2);
  // Bad data is dropped: a plan on a card that is not a project, wrong months, a role that is gone.
  const bad = JSON.parse(JSON.stringify(doc));
  bad.cards[0].kind = undefined; bad.portfolio.templates.High.zz = [1];
  const n = M.addCard(bad, { [ti]: 'N' }); n.kind = 'project'; n.plan = { stages: [{ a: '2027-05', b: '2027-02', rows: { r1: { total: 'x', v: [1] } } }] };
  const v = M.validate(bad);
  assert.equal(v.cards[0].plan, undefined);
  assert.equal(v.portfolio.templates.High.zz, undefined);
  const nv = v.cards.find(x => x.id === n.id).plan;
  assert.equal(nv.stages.length, 7); assert.equal(nv.stages[0].a, undefined); assert.deepEqual(nv.stages[0].rows.r1, { who: '', total: 0, v: [], act: [] });
});
test('portfolio: distribute shares whole hours by weight', () => {
  assert.deepEqual(PF.distribute(10, [1, 1, 1]), [4, 3, 3]);
  assert.deepEqual(PF.distribute(100, [17, 29, 34, 20]), [17, 29, 34, 20]);
  assert.deepEqual(PF.distribute(5, [0, 0]), [3, 2]);
  assert.equal(PF.mLabel(PF.mIdx('2026-12')), 'Dec 26');
});

// ---- Several people editing one file (merge3) ----
test('merge: changes to different cards, fields, a deletion and new cards are all kept', () => {
  const base = M.blank(), ti = base.properties[0].id, st = base.properties[1].id;
  const a = M.addCard(base, { [ti]: 'A' }), b = M.addCard(base, { [ti]: 'B' }), c = M.addCard(base, { [ti]: 'C' });
  const ours = M.clone(base), theirs = M.clone(base);
  M.setValue(ours, a.id, ti, 'A mine');            // ours: a's title
  M.setValue(theirs, a.id, st, 'done');            // theirs: a's status (same card, other field)
  M.setValue(theirs, b.id, ti, 'B theirs');        // theirs: another card
  M.deleteCards(theirs, [c.id]);                   // theirs: deletes c
  const n1 = M.addCard(ours, { [ti]: 'New mine' }), n2 = M.addCard(theirs, { [ti]: 'New theirs' });
  const { doc, conflicts } = M.merge3(base, ours, theirs), v = M.validate(doc);
  const t = id => M.card(v, id)?.values[ti];
  assert.equal(conflicts.length, 0);
  assert.equal(t(a.id), 'A mine'); assert.equal(M.card(v, a.id).values[st], 'done');
  assert.equal(t(b.id), 'B theirs'); assert.equal(M.card(v, c.id), null);
  assert.equal(t(n1.id), 'New mine'); assert.equal(t(n2.id), 'New theirs');
});
test('merge: the same field changed on both sides keeps ours and counts a conflict; a changed card the other side deleted stays', () => {
  const base = M.blank(), ti = base.properties[0].id;
  const a = M.addCard(base, { [ti]: 'A' }), b = M.addCard(base, { [ti]: 'B' });
  const ours = M.clone(base), theirs = M.clone(base);
  M.setValue(ours, a.id, ti, 'Mine'); M.setValue(theirs, a.id, ti, 'Theirs');
  M.setValue(ours, b.id, ti, 'B edited'); M.deleteCards(theirs, [b.id]);
  const { doc, conflicts } = M.merge3(base, ours, theirs);
  assert.equal(M.card(doc, a.id).values[ti], 'Mine');
  assert.equal(M.card(doc, b.id).values[ti], 'B edited');
  assert.equal(conflicts.length, 2);
});
test('merge: the open board and its view stay ours; views and their places merge per board', () => {
  const base = M.blank(), ti = base.properties[0].id;
  const p = M.addCard(base, { [ti]: 'P' }); const x = M.addCard(base, { [ti]: 'X' }); x.parent = p.id;
  M.addView(base, 'Second'); M.syncViews(base);
  const ours = M.clone(base), theirs = M.clone(base);
  M.enterBoard(theirs, p.id); theirs.activeView = theirs.views[1].id;   // they went into P, other view
  M.setValue(theirs, x.id, ti, 'X theirs');
  ours.views[0].name = 'Renamed here';                                  // we renamed a view on the main board
  const { doc } = M.merge3(base, ours, theirs), v = M.validate(doc);
  assert.equal(v.board, undefined, 'still on the main board here');
  assert.equal(v.activeView, ours.activeView);
  assert.equal(v.views[0].name, 'Renamed here');
  assert.equal(M.card(v, x.id).values[ti], 'X theirs');
});
test('merge: a plan’s hours merge month by month; Undo history is rebased', () => {
  const base = M.blank(), ti = base.properties[0].id, c = M.addCard(base, { [ti]: 'P' }); c.kind = 'project';
  c.plan = { stages: [{ a: '2027-01', b: '2027-03', rows: { r1: { who: '', total: 30, v: [10, 10, 10], act: [null, null, null] } } }] };
  const ours = M.clone(base), theirs = M.clone(base);
  M.card(ours, c.id).plan.stages[0].rows.r1.v[0] = 12; M.card(theirs, c.id).plan.stages[0].rows.r1.v[2] = 7;
  const { doc, conflicts } = M.merge3(base, ours, theirs);
  assert.deepEqual(M.card(doc, c.id).plan.stages[0].rows.r1.v, [12, 10, 7]); assert.equal(conflicts.length, 0);
  // History: an earlier state of ours gets their change too.
  const h = M.History(); h.record(base);
  h.rebase(s => M.merge3(base, s, theirs).doc);
  const back = h.undo(doc);
  assert.deepEqual(M.card(back, c.id).plan.stages[0].rows.r1.v, [10, 10, 7]);
});
test('merge: property order changed on one side, a property added on the other', () => {
  const base = M.blank();
  M.addProperty(base, 'Owner', 'text');
  const ours = M.clone(base), theirs = M.clone(base);
  M.moveProperty(ours, ours.properties[2].id, -1);
  M.addProperty(theirs, 'Cost', 'number');
  const { doc } = M.merge3(base, ours, theirs);
  assert.deepEqual(doc.properties.map(p => p.name), ['Title', 'Owner', 'Status', 'Cost']);
});

console.log(passed + ' board checks passed' + (process.exitCode ? ', some failed' : ''));

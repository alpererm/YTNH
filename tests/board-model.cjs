// Pure checks for the stand-alone Board (board/*.js): model, query, layout and CSV.
// Run: node tests/board-model.cjs
'use strict';
const assert = require('assert/strict');
const M = require('../board/board-model.js');
const Q = require('../board/board-query.js');
const L = require('../board/board-layout.js');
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

test('manual positions are kept per axis pair and survive a swap and back', () => {
  const doc = M.sample();
  const view = M.activeView(doc);
  const card = titled(doc, 'Build API');
  M.setPosition(view, card.id, { dx: 200, dy: 40 });
  let lay = L.compute(doc, view);
  const box = lay.boxes.get(lay.cards.get(card.id).box);
  assert.deepEqual([lay.cards.get(card.id).x - box.x, lay.cards.get(card.id).y - box.y], [200, 40]);
  assert.ok(box.w >= 200 + lay.cardW, 'box grows to fit a placed card');
  [view.x, view.y] = [view.y, view.x];
  lay = L.compute(doc, view);
  const b2 = lay.boxes.get(lay.cards.get(card.id).box);
  assert.equal(lay.cards.get(card.id).x - b2.x, L.G.PAD, 'no stored position for the swapped pair: packed automatically');
  [view.x, view.y] = [view.y, view.x];
  lay = L.compute(doc, view);
  assert.equal(lay.cards.get(card.id).x - lay.boxes.get(lay.cards.get(card.id).box).x, 200);
});

test('auto-packed cards avoid manually placed ones', () => {
  const doc = M.sample();
  const view = M.activeView(doc);
  const status = byName(doc, 'Status'), who = byName(doc, 'Assigned to');
  const a = M.addCard(doc, { title: 'a', [status.id]: 'todo', [who.id]: 'Bob' });
  M.setPosition(view, a.id, { dx: L.G.PAD, dy: L.G.PAD });
  const lay = L.compute(doc, view);
  const others = [...lay.cards].filter(([id, r]) => id !== a.id && r.box === lay.cards.get(a.id).box);
  assert.ok(others.length > 0);
  for (const [, r] of others) assert.ok(!L.overlaps(r, lay.cards.get(a.id)));
});

test('placeInBox snaps and moves down past other cards', () => {
  const doc = M.sample();
  const view = M.activeView(doc);
  const lay = L.compute(doc, view);
  const id = titled(doc, 'Build API').id;
  const r = lay.cards.get(id), box = lay.boxes.get(r.box);
  const pos = L.placeInBox(lay, box, r.x - box.x + 3, r.y - box.y + 3);
  assert.equal(pos.dx % L.G.SNAP, 0);
  assert.ok(pos.dy >= r.y - box.y + r.h, 'pushed below the existing card');
});

test('sorting inside boxes ignores manual positions without deleting them', () => {
  const doc = M.sample();
  const view = M.activeView(doc);
  const card = titled(doc, 'Build API');
  M.setPosition(view, card.id, { dx: 300, dy: 300 });
  view.inBox = byName(doc, 'Priority').id;
  const lay = L.compute(doc, view);
  assert.equal(lay.cards.get(card.id).x - lay.boxes.get(lay.cards.get(card.id).box).x, L.G.PAD);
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

console.log(passed + ' board checks passed' + (process.exitCode ? ', some failed' : ''));

// Tests for several computers editing one board file (board-storage.js): the check before each save, the
// versions handed over for merging, and who else is editing.
// Two "computers" are two copies of the storage module, each with its own browser storage (so its own
// computer id); both work on one simulated board file. The clock is simulated too.
// Run: node tests/board-storage.cjs
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(path.resolve(__dirname, '../board/board-storage.js'), 'utf8');

let now = Date.parse('2026-12-08T10:00:00Z');
const realNow = Date.now;
Date.now = () => now;

// One board file, as the File System Access API shows it.
const file = { text: '', modified: now, writes: 0 };
const handle = {
  name: 'Plan.board.json',
  async getFile() { return { name: 'Plan.board.json', lastModified: file.modified, text: async () => file.text }; },
  async createWritable() { let buf = ''; return { write: async t => { buf += t; }, close: async () => { file.text = buf; file.modified = now; file.writes++; } }; },
  async queryPermission() { return 'granted'; },
  async requestPermission() { return 'granted'; },
  async isSameEntry(h) { return h === this; }
};

function computer(name) {
  const store = new Map();
  const localStorage = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) };
  const window = { showSaveFilePicker: () => handle, showOpenFilePicker: async () => [handle] };
  const ctx = vm.createContext({ window, localStorage, sessionStorage: localStorage, navigator: { userAgent: name }, document: {}, Date, JSON, Math, Error, Object, Promise, Number, String, Map, Set, Array, setTimeout, clearTimeout, console });
  vm.runInContext(src + '\nthis.S = BoardStorage;', ctx);
  ctx.S.deviceName(name);
  return ctx.S;
}

const board = JSON.stringify({ version: 1, properties: [], cards: [{ id: 'c1' }], views: [] });
const edited = JSON.stringify({ version: 1, properties: [], cards: [{ id: 'c1' }, { id: 'c2' }], views: [] });
const lockOf = () => JSON.parse(file.text).lock || null;

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('ok  ', name); }
  catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message); }
}

(async () => {
  file.text = board; file.modified = now;
  const A = computer('Office PC'), B = computer('Laptop');

  await test('opening a file only reads it', async () => {
    const r = await A.openHandle(handle);
    assert.equal(file.writes, 0, 'nothing written');
    assert.equal(r.readOnly, null, 'editable');
  });

  await test('a saved change notes who saved it (and a lock for older versions of the app)', async () => {
    await A.writeOpenFile(edited);
    const data = JSON.parse(file.text);
    assert.equal(file.writes, 1);
    assert.equal(Object.values(data.editors)[0].name, 'Office PC');
    assert.equal(data.lock.name, 'Office PC');
    assert.equal(A.parseFile(file.text).body, edited, 'the board itself is unchanged');
  });

  await test('another computer opens it editable at the same time, and sees who else is editing', async () => {
    now += 60e3;
    const r = await B.openHandle(handle);
    assert.equal(r.readOnly, null);
    assert.deepEqual(B.others().map(x => x.name), ['Office PC']);
    assert.equal((await B.checkFile()).changed, false, 'nothing new');
  });

  await test('a change saved on one computer is noticed by the other (with the version it had, to merge)', async () => {
    now += 1000;
    await A.writeOpenFile(edited.replace('c2', 'c5'));
    const r = await B.checkFile();
    assert.ok(r.changed && r.body.includes('c5') && r.base === edited, JSON.stringify(r));
    B.accept(r.body, r.modified);
    assert.equal((await B.checkFile()).changed, false, 'taken in');
  });

  await test('a save on top of a version not taken in yet is refused with both versions; after merging it goes through', async () => {
    now += 1000;
    await A.writeOpenFile(edited.replace('c2', 'c6'));
    let err = null;
    try { await B.writeOpenFile(edited.replace('c2', 'c7')); } catch (e) { err = e; }
    assert.ok(err && err.code === 'changed' && err.body.includes('c6') && err.base.includes('c5'), 'refused with both versions');
    assert.ok(file.text.includes('c6') && !file.text.includes('c7'), 'nothing overwritten');
    B.accept(err.body, err.modified);
    await B.writeOpenFile(edited.replace('c2', 'c6","x":"merged'));
    assert.ok(file.text.includes('merged'));
    assert.deepEqual(Object.values(JSON.parse(file.text).editors).map(x => x.name).sort(), ['Laptop', 'Office PC']);
  });

  await test('editors who saved nothing for 15 minutes are no longer shown', async () => {
    now += 16 * 60e3;
    await B.checkFile();
    assert.deepEqual(B.others(), []);
    await B.writeOpenFile(edited);
    assert.deepEqual(Object.values(JSON.parse(file.text).editors).map(x => x.name), ['Laptop']);
  });

  await test('a lock from an older version of the app does not stop editing', async () => {
    file.text = JSON.stringify({ lock: { by: 'dOLD', name: 'Old app', at: now, until: now + 600e3 }, ...JSON.parse(board) }); file.modified = now;
    const C = computer('Third');
    assert.equal((await C.openHandle(handle)).readOnly, null);
    await C.writeOpenFile(edited);
    assert.equal(JSON.parse(file.text).lock.name, 'Third');
  });

  await test('a change saved elsewhere (synced by OneDrive) is noticed before overwriting', async () => {
    file.text = board; file.modified = now;
    const D = computer('Fourth');
    await D.openHandle(handle);
    now += 1000;
    file.text = edited; file.modified = now;
    let err = null;
    try { await D.writeOpenFile(edited.replace('c2', 'c9')); } catch (e) { err = e; }
    assert.ok(err && err.code === 'changed', 'refused with "changed"');
  });

  Date.now = realNow;
  console.log(failed ? failed + ' storage checks failed, ' + passed + ' passed' : passed + ' storage checks passed');
  process.exitCode = failed ? 1 : 0;
})();

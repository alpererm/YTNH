// Click-through tests for the Board app: opens board/index.html from disk (file://) in headless Chromium
// and drives it with real mouse and keyboard input through the Chrome DevTools Protocol. Nothing to install:
// it uses a Chromium found on the computer (BOARD_CHROME, or Playwright's browser cache) and skips when
// there is none. Run: node tests/board-ui.cjs
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');

function findChrome() {
  if (process.env.BOARD_CHROME) return process.env.BOARD_CHROME;
  const cache = path.join(os.homedir(), process.platform === 'darwin' ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright');
  const candidates = [];
  try {
    for (const dir of fs.readdirSync(cache).filter(d => /^chromium-\d+$/.test(d)).sort().reverse()) {
      candidates.push(path.join(cache, dir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
        path.join(cache, dir, 'chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'),
        path.join(cache, dir, 'chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium'),
        path.join(cache, dir, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'), path.join(cache, dir, 'chrome-linux/chrome'));
    }
  } catch { /* no cache */ }
  candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/usr/bin/chromium', '/usr/bin/google-chrome');
  return candidates.find(p => fs.existsSync(p)) || null;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function launch(chrome) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'board-ui-'));
  const url = 'file://' + path.resolve(__dirname, '../board/index.html');
  const proc = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--window-size=1400,900',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', url], { stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100);
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  let page;
  for (let i = 0; i < 50 && !page; i++) {
    page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page' && t.url.startsWith('file:'));
    if (!page) await sleep(100);
  }
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let seq = 0;
  const waiting = new Map();
  const errors = []; // uncaught errors in the page
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    waiting.set(id, m => m.error ? reject(Error(method + ': ' + m.error.message)) : resolve(m.result));
    ws.send(JSON.stringify({ id, method, params }));
  });
  const close = () => { try { ws.close(); } catch { /* closed */ } proc.kill(); try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* busy */ } };
  return { send, close, errors };
}

async function main() {
  const chrome = findChrome();
  if (!chrome) { console.log('board UI tests skipped: no Chromium found (set BOARD_CHROME to a Chrome or Chromium binary)'); return; }
  const { send, close, errors } = await launch(chrome);
  let failed = 0, passed = 0;
  // Runs code in the page and returns its value (awaiting promises).
  const js = async (code) => {
    const r = await send('Runtime.evaluate', { expression: '(async () => { ' + code + ' })()', awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const until = async (code, what, ms = 4000) => {
    for (let t = 0; t < ms; t += 100) { if (await js(code)) return; await sleep(100); }
    throw Error('timed out waiting for ' + what);
  };
  // Real input.
  const mouse = (type, x, y, extra = {}) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...extra });
  const center = sel => js(`const el = ${sel}; if (!el) return null; el.scrollIntoView({ block: 'center', inline: 'center' }); const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2];`);
  const click = async sel => { const p = await center(sel); if (!p) throw Error('not found: ' + sel); await mouse('mouseMoved', p[0], p[1], { buttons: 0 }); await mouse('mousePressed', p[0], p[1]); await mouse('mouseReleased', p[0], p[1]); await sleep(150); };
  const dblclick = async (x, y) => { await mouse('mousePressed', x, y); await mouse('mouseReleased', x, y); await mouse('mousePressed', x, y, { clickCount: 2 }); await mouse('mouseReleased', x, y, { clickCount: 2 }); await sleep(200); };
  const drag = async (from, to) => {
    await mouse('mouseMoved', from[0], from[1], { buttons: 0 }); await mouse('mousePressed', from[0], from[1]);
    for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', from[0] + (to[0] - from[0]) * i / 8, from[1] + (to[1] - from[1]) * i / 8); await sleep(20); }
    await mouse('mouseReleased', to[0], to[1]); await sleep(300);
  };
  const KEYS = { Enter: 13, Escape: 27, ArrowRight: 39, ArrowDown: 40, ArrowLeft: 37, ArrowUp: 38, Delete: 46 };
  const key = async (k, modifiers = 0) => {
    const code = KEYS[k];
    // Enter carries its character, as a real key press does (buttons and forms act on it).
    await send('Input.dispatchKeyEvent', { type: k === 'Enter' ? 'keyDown' : 'rawKeyDown', key: k, code: k, windowsVirtualKeyCode: code, modifiers, ...(k === 'Enter' ? { text: '\r' } : {}) });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: code, modifiers });
    await sleep(150);
  };
  const type = async text => { await send('Input.insertText', { text }); await sleep(100); };
  const menu = async (...labels) => {
    await click(`document.getElementById('menuBtn')`);
    for (const label of labels) await click(`[...document.querySelectorAll('#menu button')].find(b => b.textContent.trim().startsWith(${JSON.stringify(label)}))`);
    await sleep(400);
  };
  const title = id => `M.card(boardApp.doc, ${JSON.stringify(id)})?.values[boardApp.doc.properties[0].id]`;
  async function test(name, fn) {
    try { await fn(); passed++; console.log('ok  ', name); }
    catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message); }
  }
  const assert = (cond, msg) => { if (!cond) throw Error(msg); };

  await send('Runtime.enable');
  await until(`return !!window.boardApp && document.title.includes('—')`, 'the app to start', 8000);
  await js(`window.M = BoardModel; return true;`);

  await test('first start opens the tutorial, with its first lesson selected', async () => {
    await until(`return boardApp.selected.length === 1`, 'the first lesson to be selected');
    const r = await js(`return { title: document.title, cards: boardApp.doc.cards.length, sel: boardApp.selected.length, notes: !!document.querySelector('.notes-view') };`);
    assert(r.title.startsWith('Tutorial'), 'title ' + r.title);
    assert(r.cards > 50, r.cards + ' cards');
    assert(r.sel === 1 && r.notes, 'first lesson and its steps are shown');
  });

  await test('the page opened from a file keeps boards in the browser database', async () => {
    const kind = await js(`return BoardStorage.kind;`);
    assert(kind === 'indexeddb', 'storage: ' + kind);
  });

  await test('a new empty board; double-click a box adds a card and its title is typed in place', async () => {
    await menu('New empty board');
    await until(`return document.title.startsWith('New board') && boardApp.doc.cards.length === 0`, 'the new board');
    const box = await center(`document.querySelector('.box')`);
    await dblclick(box[0], box[1]);
    await until(`return document.querySelector('.card .title[contenteditable=true]')`, 'the title editor');
    await type('Hello');
    await key('Enter');
    const titles = await js(`return boardApp.doc.cards.map(c => c.values[boardApp.doc.properties[0].id]);`);
    assert(titles.length === 1 && titles[0] === 'Hello', JSON.stringify(titles));
  });

  await test('dragging a card to another column changes its value', async () => {
    const before = await js(`const c = boardApp.doc.cards[0]; return c.values[boardApp.doc.properties[1].id];`);
    const from = await center(`document.querySelector('.card')`);
    const to = await center(`[...document.querySelectorAll('.box')].find(b => !b.dataset.box.startsWith(${JSON.stringify(before)} + '\\u0001') && !b.dataset.box.startsWith(${JSON.stringify(before)}))`);
    await drag(from, to);
    const after = await js(`return boardApp.doc.cards[0].values[boardApp.doc.properties[1].id];`);
    assert(after && after !== before, before + ' -> ' + after);
  });

  await test('the side panel edits the selected card: a dropdown sets its value', async () => {
    await click(`document.querySelector('.card')`);
    await until(`return document.querySelector('.editor')`, 'the card editor');
    await js(`const s = [...document.querySelectorAll('.editor .field')].find(f => f.querySelector('.name')?.textContent === 'Status').querySelector('select'); s.value = 'done'; s.dispatchEvent(new Event('change', { bubbles: true })); return true;`);
    await sleep(200);
    const v = await js(`return boardApp.doc.cards[0].values[boardApp.doc.properties[1].id];`);
    assert(v === 'done', v);
  });

  await test('Delete removes the selected card and undo brings it back', async () => {
    await click(`document.querySelector('.card')`);
    await key('Delete');
    assert(await js(`return boardApp.doc.cards.length === 0;`), 'deleted');
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: process.platform === 'darwin' ? 4 : 2 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: process.platform === 'darwin' ? 4 : 2 });
    await sleep(200);
    assert(await js(`return boardApp.doc.cards.length === 1;`), 'undone');
  });

  await test('the date calendar: open with the icon, move with the keys, pick with Enter', async () => {
    await menu('New sample board');
    await until(`return document.title.startsWith('Sample board')`, 'the sample board');
    await click(`[...document.querySelectorAll('.card')].find(c => c.textContent.includes('Review copy'))`);
    await until(`return document.querySelector('.editor .dateglyph')`, 'a date field');
    const before = await js(`return [...document.querySelectorAll('.editor .field')].find(f => f.querySelector('.name')?.textContent === 'Due').querySelector('.datetext').value;`);
    await click(`[...document.querySelectorAll('.editor .field')].find(f => f.querySelector('.name')?.textContent === 'Due').querySelector('.dateglyph')`);
    await until(`return document.querySelector('.datepopup [aria-selected=true]') === document.activeElement`, 'the calendar');
    await key('ArrowRight');
    await key('ArrowDown');
    await key('Enter');
    await sleep(300);
    const r = await js(`const c = boardApp.doc.cards.find(c => c.values.title === 'Review copy'); return { popup: !!document.querySelector('.datepopup'), due: c.values[boardApp.doc.properties.find(p => p.name === 'Due').id] };`);
    assert(!r.popup, 'the calendar closes');
    const d0 = before.split('/').reverse().join('-'), next = new Date(d0 + 'T12:00:00'); next.setDate(next.getDate() + 8);
    assert(r.due === next.toISOString().slice(0, 10), before + ' + 8 days -> ' + r.due);
  });

  await test('search counts matches and steps through them', async () => {
    await click(`document.getElementById('searchInput')`);
    await type('e');
    await until(`return /of/.test(document.getElementById('searchCount').textContent)`, 'the match count');
    const a = await js(`return document.getElementById('searchCount').textContent;`);
    await key('Enter');
    const b = await js(`return document.getElementById('searchCount').textContent;`);
    assert(a.startsWith('1 of') && b.startsWith('2 of'), a + ' / ' + b);
    await key('Escape');
  });

  await test('Alt+arrow moves the selected card to the next column', async () => {
    await click(`[...document.querySelectorAll('.card')].find(c => c.textContent.includes('Review copy'))`);
    const before = await js(`return boardApp.doc.cards.find(c => c.values.title === 'Review copy').values[boardApp.doc.properties.find(p => p.name === 'Status').id];`);
    await key('ArrowRight', 1);
    const after = await js(`return boardApp.doc.cards.find(c => c.values.title === 'Review copy').values[boardApp.doc.properties.find(p => p.name === 'Status').id];`);
    assert(before === 'todo' && after === 'doing', before + ' -> ' + after);
  });

  await test('boards: switching keeps each board, and a reload opens the same one', async () => {
    await menu('Boards', 'New board');
    await until(`return document.title.startsWith('New board')`, 'switching back');
    assert(await js(`return boardApp.doc.cards.length === 1;`), 'the new board kept its card');
    await sleep(600); // let the autosave run
    await send('Page.reload');
    await until(`return !!window.boardApp && document.title.startsWith('New board')`, 'the reload', 8000);
    await js(`window.M = BoardModel; return true;`);
    const names = await js(`return (await BoardStorage.listBoards()).map(b => b.name).sort();`);
    assert(JSON.stringify(names) === JSON.stringify(['New board', 'Sample board', 'Tutorial']), JSON.stringify(names));
  });

  await test('a board never saved to a file shows the reminder; the tutorial does not', async () => {
    assert(await js(`return !document.getElementById('fileReminder').hidden;`), 'reminder shown');
    await menu('Boards', 'Tutorial');
    await until(`return document.title.startsWith('Tutorial')`, 'the tutorial');
    assert(await js(`return document.getElementById('fileReminder').hidden;`), 'no reminder on the tutorial');
  });

  // ---- issues #113–#122 ----
  await test('#118 double-click a card opens it in the side panel with the title ready; F2 renames on the card', async () => {
    await menu('New sample board');
    await until(`return document.title.startsWith('Sample board')`, 'a sample board');
    const p = await center(`[...document.querySelectorAll('.card')].find(c => c.textContent.includes('Review copy'))`);
    await dblclick(p[0], p[1]);
    await until(`return document.activeElement?.classList.contains('titlebox')`, 'the title field in the side panel');
    assert(!(await js(`return !!document.querySelector('.card .title[contenteditable=true]');`)), 'no in-place editing');
    await key('Escape');
    await click(`[...document.querySelectorAll('.card')].find(c => c.textContent.includes('Review copy'))`);
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'F2', code: 'F2', windowsVirtualKeyCode: 113 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F2', code: 'F2', windowsVirtualKeyCode: 113 });
    await until(`return !!document.querySelector('.card .title[contenteditable=true]')`, 'in-place editing');
    await key('Escape');
  });

  await test('#122 text pasted into a title on the card loses its formatting', async () => {
    await click(`[...document.querySelectorAll('.card')].find(c => c.textContent.includes('Review copy'))`);
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'F2', code: 'F2', windowsVirtualKeyCode: 113 });
    await until(`return !!document.querySelector('.card .title[contenteditable=true]')`, 'in-place editing');
    await js(`const el = document.querySelector('.card .title[contenteditable=true]'); const dt = new DataTransfer(); dt.setData('text/html', '<b style="color:red">Bold</b> <i>text</i>'); dt.setData('text/plain', 'Bold text'); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); return true;`);
    const html = await js(`return document.querySelector('.card .title[contenteditable=true]').innerHTML;`);
    assert(!/<b|<i|style=/.test(html) && html.includes('Bold text'), html);
    await key('Escape');
  });

  await test('#119 a plain click on one of several selected cards selects just that card', async () => {
    const a = `[...document.querySelectorAll('.card')].find(c => c.textContent.includes('Review copy'))`, b = `[...document.querySelectorAll('.card')].find(c => c.textContent.includes('Set up CI'))`;
    await click(a);
    const pb = await center(b);
    await mouse('mousePressed', pb[0], pb[1], { modifiers: 2 }); await mouse('mouseReleased', pb[0], pb[1], { modifiers: 2 }); await sleep(150);
    assert(await js(`return boardApp.selected.length === 2;`), 'two selected');
    await click(a);
    const sel = await js(`return boardApp.selected.map(id => M.card(boardApp.doc, id).values.title);`);
    assert(sel.length === 1 && sel[0] === 'Review copy', JSON.stringify(sel));
  });

  await test('#120 Tab and Shift+Tab move between day, month and year in a date field', async () => {
    await click(`[...document.querySelectorAll('.editor .field')].find(f => f.querySelector('.name')?.textContent === 'Due').querySelector('.datetext')`);
    await js(`const t = document.activeElement; t.setSelectionRange(0, 0); return true;`);
    const sel = () => js(`const t = document.activeElement; return t.value.slice(t.selectionStart, t.selectionEnd);`);
    const tab = async (shift = false) => { await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: shift ? 8 : 0 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: shift ? 8 : 0 }); await sleep(100); };
    const value = await js(`return document.activeElement.value;`);
    await tab(); const month = await sel();
    await tab(); const year = await sel();
    await tab(true); const back = await sel();
    const [, m, y] = value.split('/');
    assert(month === m && year === y && back === m, JSON.stringify({ value, month, year, back }));
    await tab(); await tab();
    assert(!(await js(`return document.activeElement.classList.contains('datetext') && document.activeElement.closest('.field')?.querySelector('.name')?.textContent === 'Due';`)), 'Tab after the year leaves the field');
  });

  await test('#121 cells pasted from a spreadsheet become cards; a header row fills properties', async () => {
    await click(`[...document.querySelectorAll('.card')].find(c => c.textContent.includes('Review copy'))`);
    const n = await js(`return boardApp.doc.cards.length;`);
    await js(`const dt = new DataTransfer(); dt.setData('text/plain', 'Title\\tPriority\\nCell one\\thigh\\nCell two\\tlow\\n'); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true })); return true;`);
    await sleep(300);
    const r = await js(`const pr = boardApp.doc.properties.find(p => p.name === 'Priority').id; return boardApp.doc.cards.slice(${'${n}'}).map(c => [c.values.title, c.values[pr]]);`.replace('${n}', n));
    assert(JSON.stringify(r) === JSON.stringify([['Cell one', 'high'], ['Cell two', 'low']]), JSON.stringify(r));
  });

  await test('#116 changing the dates in the side panel shows the amount for each new period at once', async () => {
    await js(`const d = BoardModel.blank(); const due = BoardModel.addProperty(d, 'Due', 'date'); const cost = BoardModel.addProperty(d, 'Cost', 'number'); BoardModel.updateProperty(d, due.id, { bin: 'year' }); BoardModel.updateProperty(d, cost.id, { per: due.id }); BoardModel.addCard(d, { title: 'Project', [due.id]: '2026-03-01' }); boardApp.replaceDoc(d); return true;`);
    await sleep(300);
    await click(`document.querySelector('.card')`);
    const count = () => js(`return document.querySelectorAll('.editor .amount').length;`);
    assert(await count() === 1, 'one year');
    await click(`[...document.querySelectorAll('.editor .field')].find(f => f.querySelector('.name')?.textContent === 'Due').querySelector('.link')`);
    const to = `[...document.querySelectorAll('.editor .field')].find(f => f.querySelector('.name')?.textContent === 'Due').querySelectorAll('.datetext')[1]`;
    await click(to);
    await type('31/12/2028');
    await key('Enter');
    await until(`return document.querySelectorAll('.editor .amount').length === 3`, 'three years of amounts');
  });

  await test('#113 values in the property dialog are reordered by dragging their handle', async () => {
    await menu('New sample board');
    await until(`return document.title.startsWith('Sample board')`, 'a sample board');
    await click(`[...document.querySelectorAll('.axis')].find(a => a.textContent === 'Status')`);
    await until(`return document.querySelectorAll('dialog[open] .vhandle').length > 2`, 'the property dialog');
    const from = await center(`document.querySelectorAll('dialog[open] .vhandle')[0]`);
    const to = await js(`const r = document.querySelectorAll('dialog[open] .vrow')[2].getBoundingClientRect(); return [r.x + 8, r.y + r.height - 2];`);
    await drag(from, to);
    const order = await js(`return [...document.querySelectorAll('dialog[open] .vrow input:not([type=color])')].map(i => i.value);`);
    assert(order[0] === 'doing' && order[2] === 'todo', JSON.stringify(order));
    await js(`document.querySelector('dialog[open]').close(''); return true;`);
  });

  await test('a stretched card dragged inside its own boxes takes the line under it and swaps with the card there', async () => {
    await js(`const d = BoardModel.blank(), st = d.properties[1]; BoardModel.updateProperty(d, st.id, { values: ['todo', 'doing', 'done'] });
      const v = BoardModel.activeView(d); v.x = st.id; v.y = null;
      BoardModel.addCard(d, { title: 'Wide A', [st.id]: { from: 'todo', to: 'doing' } }); BoardModel.addCard(d, { title: 'Wide B', [st.id]: { from: 'todo', to: 'doing' } });
      boardApp.replaceDoc(d); return true;`);
    await sleep(400);
    const tracks = () => js(`const L = BoardLayout, lay = boardApp.layout; return boardApp.doc.cards.map(c => [c.values.title, lay.cards.get(c.id).track]);`);
    const before = await tracks();
    const a = await center(`[...document.querySelectorAll('.card')].find(c => c.textContent.includes('Wide A'))`);
    const b = await center(`[...document.querySelectorAll('.card')].find(c => c.textContent.includes('Wide B'))`);
    await drag(a, [a[0], b[1]]);
    const after = await tracks();
    const valuesSame = await js(`const st = boardApp.doc.properties[1].id; return boardApp.doc.cards.every(c => JSON.stringify(c.values[st]) === JSON.stringify({ from: 'todo', to: 'doing' }));`);
    assert(JSON.stringify(before) === JSON.stringify([['Wide A', 0], ['Wide B', 1]]), 'before ' + JSON.stringify(before));
    assert(JSON.stringify(after) === JSON.stringify([['Wide A', 1], ['Wide B', 0]]), 'after ' + JSON.stringify(after));
    assert(valuesSame, 'the values did not change');
  });

  await test('#127 hovering a card shows its title', async () => {
    const t = await js(`return [...document.querySelectorAll('.card')].map(c => c.title);`);
    assert(t.some(x => x.startsWith('Title: Wide A')) && t.some(x => x.startsWith('Title: Wide B')), JSON.stringify(t));
  });

  await test('#129 a card dropped onto a stretched card in its own box goes back to its place', async () => {
    await js(`const d = BoardModel.blank(), st = d.properties[1]; BoardModel.updateProperty(d, st.id, { values: ['todo', 'doing', 'done'] });
      const v = BoardModel.activeView(d); v.x = st.id; v.y = null;
      BoardModel.addCard(d, { title: 'Wide', [st.id]: { from: 'todo', to: 'doing' } }); BoardModel.addCard(d, { title: 'Small', [st.id]: 'todo' }); BoardModel.addCard(d, { title: 'Small two', [st.id]: 'todo' });
      boardApp.replaceDoc(d); return true;`);
    await sleep(400);
    const where = () => js(`const c = boardApp.doc.cards.find(c => c.values.title === 'Small'); const r = boardApp.layout.cards.get(c.id); return [r.x, r.y];`);
    const before = await where();
    const from = await center(`[...document.querySelectorAll('.card')].find(c => c.title.split('\\n')[0] === 'Title: Small')`);
    const to = await center(`[...document.querySelectorAll('.card')].find(c => c.title.split('\\n')[0] === 'Title: Wide')`);
    await drag(from, [from[0], to[1]]);
    const after = await where();
    assert(JSON.stringify(before) === JSON.stringify(after), JSON.stringify({ before, after }));
  });

  await test('#131 drawing an arrow shows where it will attach on the target card', async () => {
    await click(`[...document.querySelectorAll('.card')].find(c => c.title.split('\\n')[0] === 'Title: Small')`);
    const dot = await center(`[...document.querySelectorAll('.card')].find(c => c.title.split('\\n')[0] === 'Title: Small').querySelector('.connector.c-r')`);
    const target = await center(`[...document.querySelectorAll('.card')].find(c => c.title.split('\\n')[0] === 'Title: Small two')`);
    await mouse('mouseMoved', dot[0], dot[1], { buttons: 0 }); await mouse('mousePressed', dot[0], dot[1]);
    for (let i = 1; i <= 8; i++) { await mouse('mouseMoved', dot[0] + (target[0] - dot[0]) * i / 8, dot[1] + (target[1] - dot[1]) * i / 8); await sleep(20); }
    const shown = await js(`return !!document.querySelector('.attach-dot');`);
    await mouse('mouseReleased', target[0], target[1]); await sleep(300);
    assert(shown, 'the attachment dot shows while dragging');
    assert(await js(`return boardApp.doc.connections.length === 1;`), 'the arrow is drawn');
  });

  await test('#133 Complete title: cards grow and show long titles in full', async () => {
    await js(`const d = BoardModel.clone(boardApp.doc); d.cards[1].values.title = 'A very long title that needs more than two lines on a card'; BoardModel.activeView(d).cardSize = 'full'; boardApp.replaceDoc(d); return true;`);
    await sleep(400);
    const r = await js(`const el = [...document.querySelectorAll('.card .title')].find(t => t.textContent.startsWith('A very long')); return { fits: el.scrollHeight <= el.clientHeight + 1, lines: boardApp.layout.titleLines };`);
    assert(r.fits && r.lines > 2, JSON.stringify(r));
  });

  await test('#136 #137 #138 #139 titles can be hidden; tooltips list the values; Full shows them all, wrapped', async () => {
    await js(`const d = BoardModel.sample(); const st = d.properties.find(p => p.name === 'Status'); d.cards[0].values[st.id] = 'todo';
      const area = d.properties.find(p => p.name === 'Area'); d.cards[0].values[area.id] = ['frontend', 'backend', 'infra', 'docs'];
      const v = BoardModel.activeView(d); v.labels = [area.id]; boardApp.replaceDoc(d); return true;`);
    await sleep(400);
    const tip = await js(`return document.querySelector('.card').title;`);
    assert(/^Title: .+\n/.test(tip) && /\nStatus: todo/.test(tip), JSON.stringify(tip));
    const wrapped = await js(`return [...document.querySelectorAll('.card .field')].every(f => f.scrollHeight <= f.clientHeight + 1 && f.getBoundingClientRect().bottom <= f.closest('.card').getBoundingClientRect().bottom + 1);`);
    assert(wrapped, 'long values wrap inside the card');
    await js(`const h = [...document.querySelectorAll('.sechead')].find(b => b.textContent.startsWith('Colour')); if (h.getAttribute('aria-expanded') === 'false') h.click(); return true;`);
    await click(`[...document.querySelectorAll('.chip')].find(c => c.textContent === 'Title')`);
    assert(await js(`return document.querySelectorAll('.card .title').length === 0 && BoardModel.activeView(boardApp.doc).hideTitle === true;`), 'titles hidden');
    await click(`[...document.querySelectorAll('.chip')].find(c => c.textContent === 'Title')`);
    assert(await js(`return document.querySelectorAll('.card .title').length > 0;`), 'titles back');
    await js(`const s = [...document.querySelectorAll('select')].find(x => [...x.options].some(o => o.value === 'all')); s.value = 'all'; s.dispatchEvent(new Event('change', { bubbles: true })); return true;`);
    await sleep(300);
    const n = await js(`return { fields: document.querySelector('.card').querySelectorAll('.field').length, props: boardApp.doc.properties.length - 1 };`);
    assert(n.fields === n.props, JSON.stringify(n));
  });

  await test('side panel tabs: Board first; a card shows Card, an arrow Arrows; Esc goes back to Board', async () => {
    await js(`boardApp.replaceDoc(BoardModel.sample()); return true;`);
    await sleep(400);
    const tab = () => js(`return document.querySelector('#paneTabs .on')?.dataset.tab;`);
    const order = await js(`return [...document.querySelectorAll('#paneTabs [data-tab]')].map(b => b.dataset.tab).join(',');`);
    assert(order === 'board,card,arrows', order);
    assert(await tab() === 'board', 'starts on Board');
    await click(`[...document.querySelectorAll('.card')].find(c => c.title.startsWith('Title: Review copy'))`);
    assert(await tab() === 'card' && await js(`return !!document.querySelector('#paneBody .editor .titlebox');`), 'card shows the Card tab');
    await click(`document.querySelector('#paneTabs [data-tab=board]')`);
    await js(`boardApp.redo && 0; return true;`);
    assert(await tab() === 'board', 'a tab chosen by hand stays while the selection is the same');
    await key('Escape');
    assert(await tab() === 'board' && await js(`return boardApp.selected.length === 0;`), 'Esc clears and stays on Board');
    await click(`[...document.querySelectorAll('.card')].find(c => c.title.startsWith('Title: Review copy'))`);
    await key('Escape');
    assert(await tab() === 'board', 'Esc goes back to Board');
    await js(`document.querySelector('.arrow-hit').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 1 })); return true;`);
    await sleep(200);
    assert(await tab() === 'arrows' && await js(`return /Arrow/.test(document.querySelector('#paneBody h3')?.textContent || '');`), 'an arrow shows the Arrows tab with its settings');
    await key('Escape');
    assert(await tab() === 'board', 'Esc from an arrow goes back to Board');
  });

  close();
  if (errors.length) { failed++; console.log('FAIL the page had no errors\n      ' + errors.join('\n      ')); }
  console.log(failed ? failed + ' board UI checks failed, ' + passed + ' passed' : passed + ' board UI checks passed');
  process.exitCode = failed ? 1 : 0;
}
main().catch(e => { console.error(e); process.exitCode = 1; });

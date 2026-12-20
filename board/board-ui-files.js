'use strict';
// Board UI, part 4 of 6 (files): Header sizes and directions, boards and files, the tutorial, menus and dialogs.
// The parts share one set of top-level names and load in order (see index.html); they used to be one file.
  // ---------- header sizes (#83) and text directions (#84) ----------
  // Directions: property names (xName, yName) and values (xValues, yValues): 'h' horizontal, 'v' vertical.
  const textDirections = v => ({ xName: 'h', xValues: 'h', yName: 'v', yValues: 'h', ...(v.headers?.rot || {}) });
  // Header size that suits a direction, used when the current size would cut vertical text off.
  const FIT = { xName: ['colAxisH', 28, 96], xValues: ['colHeadH', 38, 110], yName: ['rowAxisW', 120, 28], yValues: ['rowHeadW', 132, 44] };
  function directionItems(which) {
    const cur = textDirections(view())[which];
    const set = dir => setView(x => {
      x.headers = { ...(x.headers || {}), rot: { ...(x.headers?.rot || {}), [which]: dir } };
      const [size, horizontal, vertical] = FIT[which], hd = L.headerSizes(x);
      // Make room: vertical text in a short bar, or horizontal text in a narrow one, would be cut off.
      if (dir === 'v' && size.endsWith('H') && hd[size] < vertical) x.headers[size] = vertical;
      if (dir === 'h' && size.endsWith('W') && hd[size] < horizontal) x.headers[size] = horizontal;
      if (dir === 'v' && size.endsWith('W') && hd[size] > 200) x.headers[size] = vertical;
      if (dir === 'h' && size.endsWith('H') && hd[size] > 60) x.headers[size] = horizontal;
    });
    const what = which.endsWith('Name') ? 'property name' : 'values';
    return [
      { label: (cur === 'h' ? '✓ ' : '') + 'Text horizontal (' + what + ')', action: () => set('h') },
      { label: (cur === 'v' ? '✓ ' : '') + 'Text vertical (' + what + ')', action: () => set('v') },
      { label: 'Hide the ' + (which.endsWith('Name') ? 'property name' : 'value headers') + ' (show again in the pane, Layout)', action: () => setHeaderHidden(which, true) }
    ];
  }
  // #105: hide or show one of the four header parts of the view.
  const setHeaderHidden = (which, hidden) => setView(x => {
    const hd = x.headers = { ...(x.headers || {}) }, map = { ...(hd.hidden || {}) };
    if (hidden) map[which] = true; else delete map[which];
    hd.hidden = map;
  });
  function startHeaderResize(e, key) {
    drag = { kind: 'hdr', key, start: toLayout(e), from: L.headerSizes(view())[key], before: JSON.stringify(doc), moved: false };
    capture(e);
  }
  function moveHeaderResize(p) {
    const vertical = drag.key.endsWith('H'), d = vertical ? p.y - drag.start.y : p.x - drag.start.x;
    const min = { colAxisH: 18, colHeadH: 22, rowAxisW: 18, rowHeadW: 40 }[drag.key];
    const v = view();
    v.headers = { ...(v.headers || {}), [drag.key]: Math.round(Math.min(480, Math.max(min, drag.from + d))) };
    renderBoard(); // live preview; recorded as one undo step on release
  }
  function finishHeaderResize(d) {
    if (JSON.stringify(doc) === d.before) return;
    undoHistory.record(JSON.parse(d.before));
    afterChange();
  }

  // #155: the values hidden on an axis, grouped by the gap they sit in: gap g is just before the g-th shown
  // column (row); the last gap is after the last one. Only values hidden by hand count (not Hide empty).
  function hiddenGaps(axis) {
    const v = view(), prop = axis === 'x' ? layout.xp : layout.yp, keys = axis === 'x' ? layout.xKeys : layout.yKeys;
    const hidden = new Set(prop && v.hiddenKeys?.[prop.id] || []), gaps = new Map();
    if (!hidden.size || !keys.full) return gaps;
    const shown = new Map(keys.map((k, i) => [k, i]));
    let g = 0;
    for (const k of keys.full) {
      if (shown.has(k)) g = shown.get(k) + 1;
      else if (hidden.has(k)) (gaps.get(g) || gaps.set(g, []).get(g)).push(k);
    }
    return gaps;
  }
  function unhide(axis, list) {
    const prop = axis === 'x' ? layout.xp : layout.yp;
    setView(x => {
      const left = (x.hiddenKeys?.[prop.id] || []).filter(k => !list.includes(k));
      if (left.length) x.hiddenKeys[prop.id] = left; else delete x.hiddenKeys[prop.id];
      if (x.hiddenKeys && !Object.keys(x.hiddenKeys).length) delete x.hiddenKeys;
    });
  }
  // Menu items to show hidden values one by one, and all of them together when there are several.
  const unhideItems = (axis, list) => {
    const prop = axis === 'x' ? layout.xp : layout.yp;
    return [...list.map(k => ({ label: 'Show “' + Q.label(prop, k) + '”', action: () => unhide(axis, [k]) })),
      ...(list.length > 1 ? [{ label: 'Show these ' + list.length, action: () => unhide(axis, list) }] : [])];
  };
  function headerMenu(e, axis, key) {
    const v = view(), prop = M.prop(doc, axis === 'x' ? v.x : v.y);
    if (!prop) { showMenu(e.clientX, e.clientY, directionItems(axis + 'Values')); return; }
    const isText = prop.type === 'text' || prop.type === 'tags', isEmptyKey = key === Q.EMPTY;
    const keys = (axis === 'x' ? layout.xKeys : layout.yKeys).filter(k => k !== Q.EMPTY);
    const word = axis === 'x' ? 'column' : 'row';
    const hiddenCount = (v.hiddenKeys?.[prop.id] || []).length;
    const insert = offset => async () => {
      const name = await ask('New ' + prop.name + ' value', '');
      if (!name) return;
      if (keys.includes(name)) return toast('“' + name + '” already exists.');
      const at = isEmptyKey ? keys.length : keys.indexOf(key) + offset;
      const next = keys.slice();
      next.splice(at, 0, name);
      change(doc => M.setValueOrder(doc, prop.id, withHidden(axis === 'x' ? layout.xKeys : layout.yKeys, next)));
    };
    showMenu(e.clientX, e.clientY, [
      ...(axis === 'x' ? [{ label: v.limits?.[limitKey(prop, key)] ? 'Change the card limit…' : 'Set a card limit…', action: () => setLimit(prop, key) }, '-'] : []),
      { label: 'Rename value…', disabled: !isText || isEmptyKey, action: async () => {
        const name = await ask('Rename “' + key + '”', key);
        if (name && name !== key) change(doc => M.renameValue(doc, prop.id, key, name));
      } },
      { label: 'Add ' + word + ' before…', disabled: !isText || isEmptyKey, action: insert(0) },
      { label: 'Add ' + word + ' after…', disabled: !isText, action: insert(1) },
      { label: 'Remove from value list', disabled: !isText || !prop.values.includes(key), action: () => {
        change(doc => M.setValueOrder(doc, prop.id, prop.values.filter(x => x !== key)));
        if (doc.cards.some(c => c.values[prop.id] === key)) toast('Cards still use “' + key + '”, so the ' + word + ' stays until they change.');
      } },
      '-',
      // #154: hide this column or row (a view setting), or show all hidden ones again.
      { label: 'Hide this ' + word, disabled: keys.length + (keys.length < (axis === 'x' ? layout.xKeys : layout.yKeys).length ? 1 : 0) < 2, action: () => setView(x => {
        const hk = x.hiddenKeys = { ...(x.hiddenKeys || {}) };
        hk[prop.id] = [...new Set([...(hk[prop.id] || []), key])];
      }) },
      // #155: each hidden one can be shown again by itself.
      // #161: the hidden ones are listed in a submenu, so the menu stays short however many are hidden.
      ...(hiddenCount ? [{ label: 'Show', sub: unhideItems(axis, [...hiddenGaps(axis).values()].flat()).filter(i => !i.label.startsWith('Show these')).map(i => ({ ...i, label: i.label.replace(/^Show /, '') })) }] : []),
      { label: 'Show all ' + word + 's' + (hiddenCount ? ' (' + hiddenCount + ' hidden)' : ''), disabled: !hiddenCount, action: () => setView(x => {
        delete x.hiddenKeys[prop.id];
        if (!Object.keys(x.hiddenKeys).length) delete x.hiddenKeys;
      }) },
      '-',
      { label: 'Select cards in this ' + word, action: () => {
        const i = (axis === 'x' ? layout.xKeys : layout.yKeys).indexOf(key);
        selected = new Set([...layout.cards].filter(([, r]) => axis === 'x' ? i >= r.span.x0 && i <= r.span.x1 : i >= r.span.y0 && i <= r.span.y1).map(([id, r]) => r.card || id));
        renderSelection(); renderPane();
      } },
      { label: 'Edit property “' + prop.name + '”…', action: () => propertyDialog(prop.id) },
      '-',
      ...directionItems(axis + 'Values')
    ]);
  }
  function cardMenu(e) {
    const point = toLayout(e), box = L.boxAt(layout, point.x, point.y);
    showMenu(e.clientX, e.clientY, cardMenuItems(e.clientX, e.clientY, box, point));
  }
  // The selected cards' menu items; the command bar (⌘K) shows the same list as a card's actions.
  // x, y: where Move to / Copy to / Link into open their list of places.
  function cardMenuItems(x, y, box, point) {
    const one = selected.size === 1;
    return [
      { label: 'Add card here', disabled: !box, action: () => addCardInBox(box, point) }, // #85
      '-',
      { label: 'Rename', disabled: !one, action: () => editTitleInline([...selected][0]) },
      // Cards inside cards, and todos.
      { label: 'Open the board inside', sc: isMac ? '⌘↓' : 'Ctrl+↓', disabled: !one, action: openSelected },
      { label: 'Move to', sc: '›', action: () => placeMenu(x, y, 'move') },
      { label: 'Copy to', sc: '›', action: () => placeMenu(x, y, 'copy') },
      { label: 'Link into', sc: '›', action: () => placeMenu(x, y, 'link') },
      { label: 'Make todos from notes…', disabled: !one || !BA.openLines(M.card(doc, [...selected][0])?.notes).length, title: 'Make todo cards of the to-do lines in this card’s notes', action: () => makeTodosDialog([...selected][0]) },
      ...(one && T.isProject(M.card(doc, [...selected][0])) ? [{ label: 'Open plan', title: 'Plan and workload for this project', action: () => openPlan([...selected][0]) }] : []),
      { label: 'Insert template…', disabled: !one, title: 'Copy a template into this card', action: () => templatesDialog({ target: [...selected][0] }) }, // #189
      [...selected].every(id => T.isTodo(M.card(doc, id)))
        ? { label: one ? 'Make it a note' : 'Make them notes', action: () => change(doc => T.setKind(doc, [...selected], 'note')) }
        : { label: one ? 'Make it a todo' : 'Make them todos', action: () => change(doc => T.setKind(doc, [...selected], 'todo')) },
      [...selected].every(id => T.isProject(M.card(doc, id)))
        ? { label: one ? 'Make it a note' : 'Make them notes', action: () => change(doc => T.setKind(doc, [...selected], 'note')) }
        : { label: one ? 'Make it a project' : 'Make them projects', title: 'A project holds a project’s board and has project fields: code, stage, status, leader, budget and dates', action: () => change(doc => T.setKind(doc, [...selected], 'project')) },
      '-',
      { label: 'Duplicate (' + modKey('D') + ')', action: duplicateSelected },
      { label: 'Reset position', disabled: view().inBox !== 'manual', action: () => change(doc => { for (const id of selected) M.setPosition(view(), id, null); }) },
      '-',
      // #177: hidden as if deleted; right-click an empty spot to show it again.
      { label: one ? 'Hide' : 'Hide ' + selected.size + ' cards', action: hideSelected },
      { label: 'Delete', action: deleteSelected }
    ];
  }
  function appMenu() {
    const r = $('menuBtn').getBoundingClientRect();
    showMenu(r.left, r.bottom + 4, appMenuItems(r));
  }
  // ≡'s items, kept short: files, Import ›, Export ›, then search, Settings and Help. Theme, sound and this
  // computer's name are in Settings → General; the tutorial and a sample board in Help → Getting started;
  // the recovery copies at the bottom of Recent files.
  // commands: the flat list the command bar (⌘K) shows, with those moved items as commands too.
  function appMenuItems(r = $('menuBtn').getBoundingClientRect(), commands = false) {
    const dark = document.documentElement.dataset.theme === 'dark';
    const importItems = [{ label: 'CSV…', cmd: 'Import CSV…', action: importCSV }];
    const exportItems = [
      { label: 'CSV', cmd: 'Export CSV', action: () => S.download(docTitle() + '.csv', IO.exportCSV(doc), 'text/csv') },
      { label: 'Picture (SVG)', cmd: 'Export picture (SVG)', action: () => S.download(baseName() + '.svg', boardSVG(), 'image/svg+xml') },
      { label: 'Picture (PNG)', cmd: 'Export picture (PNG)', action: exportPNG },
      { label: 'Print or save as PDF…', cmd: 'Print or save as PDF…', action: printBoard }
    ];
    const items = [
      ...(S.canWrite ? [{ label: 'Recent files', sc: '›', action: () => recentMenu(r) }] : [{ label: 'Boards', sc: '›', action: () => boardsMenu(r) }]),
      { label: S.canWrite ? 'New board…' : 'New empty board', action: () => newFileBoard(M.blank(), 'New board') },
      { label: 'Open…', sc: modKey('O'), action: openFile },
      // Where the app saves to the file by itself, ⌘S still works but the menu needs no Save.
      ...(S.canWrite && !commands ? [] : [{ label: 'Save', sc: modKey('S'), action: () => saveFile(false) }]),
      { label: 'Save as…', sc: (isMac ? '⇧⌘' : 'Ctrl+Shift+') + 'S', action: () => saveFile(true) },
      ...(S.canWrite && S.hasFile ? [{ label: 'Close file', action: closeFile }] : []),
      '-',
      { label: 'Import', sub: importItems },
      { label: 'Export', sub: exportItems },
      '-',
      { label: 'Search and commands…', sc: modKey('K'), action: () => openCommandBar() },
      { label: 'Search all boards…', sc: (isMac ? '⇧⌘' : 'Ctrl+Shift+') + 'F', action: () => openSearchPage() },
      { label: 'Settings…', sc: modKey(','), action: () => settingsDialog() },
      { label: 'Help', sc: '?', action: () => helpDialog() },
      { status: docTitle() + (saveText ? ' · ' + saveText : '') },
      { status: S.kind === 'local' ? 'This browser keeps boards in a small store (about 5 MB): save them to files.'
        : kept ? 'The browser keeps your boards until you remove them.' : 'The browser may clear its storage after a while: save boards you need to files.' }
    ];
    if (!commands) return items;
    return [
      ...items.flatMap(it => Array.isArray(it.sub) ? it.sub.map(x => ({ ...x, label: x.cmd })) : [it]),
      { label: S.canWrite ? 'New sample board…' : 'New sample board', action: () => newFileBoard(M.sample(), 'Sample board') },
      ...(S.canWrite ? [{ label: 'Recovery copies (this browser)', sc: '›', action: () => boardsMenu(r) }] : []),
      boardMeta.tutorial ? { label: 'Start the tutorial over', action: restartTutorial } : { label: 'Open the tutorial', action: openTutorial },
      { label: 'Dark theme', sc: dark ? '✓' : '', action: () => setTheme(dark ? 'light' : 'dark') },
      { label: 'Sound when a todo is done', sc: doneSoundOn() ? '✓' : '', action: () => { setDoneSound(!doneSoundOn()); toast(doneSoundOn() ? 'A sound plays when a todo is marked done.' : 'No sound when a todo is marked done.'); } },
      { label: 'Name of this computer…', action: async () => { const n = await ask('Name of this computer (shown to others while you edit a file)', S.deviceName()); if (n) S.deviceName(n); } }
    ];
  }
  function setDoneSound(on) { try { localStorage.setItem('board.doneSound', on ? 'on' : 'off'); } catch { /* private mode */ } if (on) playDoneSound(); }
  // ---------- boards in the browser ----------
  const atTime = t => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  async function boardsMenu(r) {
    const list = await S.listBoards();
    showMenu(r.left, r.bottom + 4, [
      ...list.map(b => ({ label: (b.id === S.current ? '✓ ' : '\u2003') + b.name, sc: b.cards + ' cards', action: () => b.id !== S.current && switchBoard(b.id) })),
      '-',
      { label: 'Rename this board…', action: renameBoard },
      { label: 'Restore an earlier version…', action: restoreDialog },
      { label: 'Remove this board from the browser…', action: removeBoard }
    ]);
  }
  // Shows another board: the current one is saved first; undo history starts afresh.
  function showBoard(rec) {
    doc = M.validate(rec.doc);
    boardMeta = { name: rec.name, tutorial: !!rec.tutorial, fileSavedAt: rec.fileSavedAt || 0 };
    readOnly = null;
    paneTab = 'selected'; lastSelection = ''; // #176: another board starts on the Selected tab (Board)
    closeFilterPop(); closeSearch();
    undoHistory.clear();
    selected.clear(); clearArrowSel(); trace = null;
    search = { text: '', index: 0 }; $('searchInput').value = '';
    renderBoard(); renderPane(); renderToolbar();
    setSaveState(S.hasFile ? 'Saved to ' + S.fileName : 'Saved in this browser');
    renderLockBar();
    if (typeof renderTplBar === 'function') renderTplBar(); // #189: the bar while a template is open for editing
    requestAnimationFrame(rec.tutorial ? startTutorialView : zoomFit);
  }
  async function switchBoard(id) {
    await flushSave(); await releaseFile();
    const rec = await S.loadBoard(id);
    if (!rec) return toast('That board could not be opened.');
    showBoard(rec);
  }
  async function newBoard(next, name, opts = {}) {
    await flushSave(); if (!opts.keepFile) await releaseFile();
    const valid = M.validate(next);
    await S.createBoard(valid, name, opts);
    showBoard({ doc: valid, name, tutorial: !!opts.tutorial });
  }
  async function renameBoard() {
    const name = await ask('Rename this board', docTitle());
    if (!name) return;
    boardMeta.name = name;
    await S.renameBoard(S.current, name);
    renderToolbar();
  }
  async function removeBoard() {
    const ok = await choose('Remove “' + docTitle() + '” from this browser?', 'Its cards and earlier versions are deleted from the browser. Files you saved are not touched. This cannot be undone.', ['Remove']);
    if (!ok) return;
    saveTimer && clearTimeout(saveTimer); saveTimer = null;
    await S.deleteBoard(S.current);
    const rest = await S.listBoards();
    if (rest.length) await switchBoard(rest[0].id); else await newBoard(M.blank(), 'New board');
  }
  async function restoreDialog() {
    await flushSave();
    const list = await S.backups();
    if (!list.length) return alertBox('No earlier versions yet', 'The browser keeps up to 10 earlier versions of each board, one every 10 minutes while you work and one each time it is opened.');
    const pickEl = h('select', { size: Math.min(10, list.length), style: { width: '100%' } },
      list.map((b, i) => h('option', { value: i, selected: i === 0 }, atTime(b.savedAt) + ' · ' + b.doc.cards.length + ' cards')));
    const form = h('form', { method: 'dialog', class: 'form', onsubmit: () => { dialog.returnValue = 'ok'; } },
      h('h2', {}, 'Restore an earlier version'),
      h('p', { class: 'muted', style: { margin: 0 } }, 'The board goes back to the version you pick. Undo brings the current one back.'),
      pickEl,
      h('div', { class: 'buttons' }, h('div', { class: 'right' }, h('button', { type: 'button', onclick: () => dialog.close('') }, 'Cancel'), h('button', { class: 'primary', value: 'ok' }, 'Restore'))));
    openDialog([form], rv => {
      if (rv !== 'ok') return;
      const b = list[Number(pickEl.value)];
      if (b) { replaceDoc(b.doc); toast('Restored the version of ' + atTime(b.savedAt) + '. Undo brings the current one back.'); }
    });
  }

  // ---------- the tutorial: a board of lessons in the browser's board list ----------
  async function openTutorial() {
    const t = (await S.listBoards()).find(b => b.tutorial);
    if (t) return switchBoard(t.id);
    await newBoard(BoardTutorial.create(), 'Tutorial', { tutorial: true });
  }
  async function restartTutorial() {
    const ok = await choose('Start the tutorial over?', 'The tutorial board goes back to its first state. Undo brings your progress back.', ['Start over']);
    if (ok) { replaceDoc(BoardTutorial.create()); requestAnimationFrame(startTutorialView); }
  }
  // The tutorial opens at full size at its top-left, with its first lesson selected.
  function startTutorialView() {
    setZoom(1);
    scroller.scrollLeft = 0; scroller.scrollTop = 0;
    const first = doc.cards.find(c => /^Start here/.test(c.values[doc.properties[0].id] || ''));
    if (first) { selected = new Set([first.id]); renderSelection(); renderPane(); }
  }

  const baseName = () => docTitle() + ' - ' + view().name;
  let measureCtx;
  const measure = (s, font) => { measureCtx ||= document.createElement('canvas').getContext('2d'); measureCtx.font = font; return measureCtx.measureText(s).width; };
  const boardSVG = () => BoardExport.toSVG(doc, view(), { measure });
  // PNG: the SVG drawn onto a canvas at twice its size (capped so very large boards still fit).
  function exportPNG() {
    const text = boardSVG();
    const [, w, hgt] = text.match(/width="([\d.]+)" height="([\d.]+)"/).map(Number);
    const scale = Math.min(2, 16000 / Math.max(w, hgt));
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = Math.round(w * scale); c.height = Math.round(hgt * scale);
      const g = c.getContext('2d');
      g.scale(scale, scale);
      g.drawImage(img, 0, 0, w, hgt);
      c.toBlob(blob => {
        if (!blob) return alertBox('Could not export the picture', 'The board is too large for a PNG. Use SVG or PDF instead.');
        const url = URL.createObjectURL(blob);
        const a = Object.assign(document.createElement('a'), { href: url, download: baseName() + '.png' });
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }, 'image/png');
    };
    img.onerror = () => alertBox('Could not export the picture', 'The browser could not draw the board as an image.');
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
  }
  // PDF: prints the SVG from a hidden frame, so the browser's print dialog can save it as a PDF.
  function printBoard() {
    const frame = Object.assign(document.createElement('iframe'), { title: 'Print' });
    Object.assign(frame.style, { position: 'fixed', right: 0, bottom: 0, width: 0, height: 0, border: 0 });
    document.body.append(frame);
    const d = frame.contentDocument;
    d.open();
    d.write('<!doctype html><title>' + baseName().replace(/</g, '&lt;') + '</title><style>@page{size:landscape;margin:10mm}html,body{margin:0}svg{width:100%;height:auto;max-height:100vh}</style>' + boardSVG());
    d.close();
    setTimeout(() => { frame.contentWindow.focus(); frame.contentWindow.print(); setTimeout(() => frame.remove(), 1000); }, 100);
  }
  const fileBase = name => name.replace(/\.board\.json$|\.json$/, '');
  // #157: a board file opens editable (others may edit it at the same time: their changes are merged), or
  // read-only when the browser may not write to it.
  async function openFromHandle(h, { recent = true } = {}) {
    // #160: the permission is asked for first, while the click that opened the file still counts as one
    // (the browser only shows its question right after a click).
    await S.ensureAccess(h);
    await flushSave(); await releaseFile();
    const f = await S.openHandle(h);
    const next = IO.fromJSON(f.text), name = fileBase(f.name);
    await S.attach(name, next, f.rec, { recent });
    showBoard({ doc: next, name, tutorial: false, fileSavedAt: Date.now() });
    readOnly = f.readOnly; lastFileWrite = Date.now();
    renderLockBar(); renderPane();
    setSaveState(readOnly ? 'Read-only' : 'Opened ' + f.name);
  }
  async function openFile() {
    try {
      if (S.canWrite) { const h = await S.pickHandle(); if (h) await openFromHandle(h); return; }
      const file = await S.openBoard();
      if (!file) return;
      await newBoard(IO.fromJSON(file.text), fileBase(file.name), { keepFile: true });
      fileSaved();
      readOnly = file.readOnly; renderLockBar();
      setSaveState(readOnly ? 'Read-only' : 'Opened ' + file.name);
    } catch (e) { alertBox('Could not open the file', e.message); }
  }
  async function saveFile(as) {
    if (readOnly) return lockNotice();
    const old = S.hasFile;
    try {
      if ((as || !old) && old) await releaseFile(); // Save as: the old file is let go of
      const how = await S.saveBoard(IO.toJSON(doc), 'board.board.json', as || !old);
      if (!how) { if (old && as) await S.writeFile(IO.toJSON(doc)).catch(fileProblem); return; } // cancelled: keep the old file
      lastFileWrite = Date.now();
      if (how === 'file' && (as || !old)) { boardMeta.name = fileBase(S.fileName); await S.renameBoard(S.current, boardMeta.name); await S.rememberFile(S.handle, S.fileName, S.current); }
      await S.saveLocal(doc);
      fileSaved();
      renderToolbar(); renderLockBar();
      setSaveState(how === 'file' ? 'Saved to ' + S.fileName : 'Downloaded ' + (S.fileName || 'board.board.json'));
    } catch (e) { if (e.code) fileProblem(e); else alertBox('Could not save the file', e.message); }
  }
  // #157: links on cards to other board files. The link holds an id; this browser keeps the file behind it.
  // On another computer (or browser) the first click asks for the file once, then it opens directly.
  async function linkBoardFile() {
    const id = [...selected][0], h = await S.pickHandle();
    if (!h || !id) return;
    const key = M.uid('f').replace(/[^a-z0-9]/gi, '');
    await S.setLinkedHandle(key, h);
    change(doc => M.addLink(doc, id, 'board-file:' + key, fileBase(h.name)));
  }
  async function openLinkedBoard(l) {
    const key = l.url.slice('board-file:'.length);
    let h = await S.linkedHandle(key);
    if (!h) {
      const ok = await choose('Find “' + l.name + '”', 'This browser does not know where this board file is yet (the link was made on another computer or browser). Pick it once; afterwards the link opens it directly.', ['Pick the file…']);
      if (!ok || !(h = await S.pickHandle())) return;
      await S.setLinkedHandle(key, h);
    }
    try { await openFromHandle(h); }
    catch (e) {
      if (e.name === 'NotFoundError') { await S.setLinkedHandle(key, undefined); alertBox('“' + l.name + '” was not found', 'It was moved, renamed or deleted. Click the link again to pick it where it is now.'); }
      else if (e.code === 'denied' || e.name === 'NotAllowedError') alertBox('“' + l.name + '” could not be opened', 'The browser needs your permission to open this file. Click the link again and choose “Allow” (or “Edit file”) when the browser asks.');
      else alertBox('Could not open “' + l.name + '”', e.message);
    }
  }
  // #157: a new board is a new file: it asks for the name and where to keep it first.
  async function newFileBoard(next, name) {
    if (!S.canWrite) return newBoard(next, name);
    name = (await ask('Name of the new board', name))?.trim();
    if (!name) return;
    const valid = M.validate(next);
    await flushSave(); await releaseFile();
    try {
      const saved = await S.createFile(IO.toJSON(valid), name + '.board.json');
      if (!saved) { if (S.hasFile) await S.writeFile(IO.toJSON(doc)).catch(fileProblem); return; }
      await S.attach(fileBase(saved), valid, null);
      showBoard({ doc: valid, name: fileBase(saved), tutorial: false, fileSavedAt: Date.now() });
      lastFileWrite = Date.now();
    } catch (e) { alertBox('Could not create the file', e.message); }
  }
  async function closeFile() {
    await flushSave(); await releaseFile();
    S.forgetFile(); readOnly = null;
    renderLockBar(); renderToolbar(); setSaveState('Closed the file');
    startScreen();
  }
  async function recentMenu(r) {
    const list = await S.recentFiles();
    showMenu(r.left, r.bottom + 4, [
      ...(list.length ? list.map(f => ({ label: (S.hasFile && f.name === S.fileName ? '✓ ' : '\u2003') + fileBase(f.name), sc: atTime(f.openedAt), action: () => openRecent(f) }))
        : [{ status: 'No recent files yet. Open one with ' + modKey('O') + '.' }]),
      '-',
      { label: 'Recovery copies (this browser)', sc: '›', action: () => boardsMenu(r) }]);
  }
  async function openRecent(f) {
    try { await openFromHandle(f.handle); }
    catch (e) {
      if (e.name === 'NotFoundError') { await S.forgetRecent(f.id); alertBox('“' + f.name + '” was not found', 'It was moved, renamed or deleted. It is removed from the recent files; open it again where it is now.'); }
      else if (e.code === 'denied' || e.name === 'NotAllowedError') alertBox('“' + f.name + '” could not be opened', 'The browser needs your permission to open this file again. Click it once more and choose “Allow” (or “Edit file”) when the browser asks, or open it with ≡ → Open….');
      else alertBox('Could not open “' + f.name + '”', e.message);
    }
  }
  // #157: the start: the recent files, or a new or other file. Closing it keeps the board shown now.
  async function startScreen() {
    const list = (await S.recentFiles()).slice(0, 8);
    const go = fn => () => { dialog.close(''); fn(); };
    const form = h('div', { class: 'form start' },
      h('h2', {}, 'Open a board'),
      list.length ? h('div', { class: 'recent' }, list.map(f => h('button', { type: 'button', class: 'recent-file', onclick: go(() => openRecent(f)) },
        h('span', {}, fileBase(f.name)), h('span', { class: 'muted small' }, atTime(f.openedAt))))) : h('p', { class: 'muted', style: { margin: 0 } }, 'Boards are kept in files (.board.json), for example in your OneDrive.'),
      h('div', { class: 'buttons' },
        h('button', { type: 'button', onclick: go(openFile) }, 'Open a file…'),
        h('button', { type: 'button', onclick: go(() => newFileBoard(M.blank(), 'New board')) }, 'New board…'),
        h('div', { class: 'right' }, h('button', { type: 'button', onclick: () => dialog.close('') }, 'Close'))));
    openDialog([form], () => {});
  }
  async function importCSV() {
    const file = await S.readText('.csv,text/csv');
    if (!file) return;
    const choice = await choose('Import “' + file.name + '”', 'Add its rows to this board as cards (columns are matched to properties by name), or start a new board from it?', ['Add to this board', 'New board']);
    if (!choice) return;
    try {
      if (choice === 'New board') await newBoard(IO.importCSV(file.text), file.name.replace(/\.csv$/i, ''));
      else {
        const n = doc.cards.length;
        change(doc => IO.importCSV(file.text, doc));
        toast((doc.cards.length - n) + ' cards imported.');
      }
    } catch (e) { alertBox('Could not import the CSV file', e.message); }
  }

const PERIOD_NAMES = { day: 'day', week: 'week', month: 'month', quarter: 'quarter', year: 'year' };
  const TYPE_NAMES = { text: 'Text', number: 'Number', date: 'Date', checkbox: 'Checkbox', tags: 'Tags' };
  // Property editor: name, type, default and (text) the ordered value list with colours.
  // `back`: what to open when this dialog closes (Board settings comes back after editing a property there).
  // `fill`: opened from a card's Values: after adding, the new property's value on that card is ready to fill in.
  function propertyDialog(propId, { back, fill } = {}) {
    const isNew = !propId;
    const p = isNew ? M.createProperty('', 'text') : M.clone(M.prop(doc, propId));
    if (!p) return;
    const isTitle = !isNew && doc.properties[0].id === p.id;
    let values = p.values.slice();
    const colors = { ...p.colors };
    const name = h('input', { value: p.name, placeholder: 'e.g. Priority', required: true });
    const type = h('select', { disabled: isTitle }, Object.entries(TYPE_NAMES).map(([k, n]) => h('option', { value: k, selected: k === p.type }, n)));
    const def = h('input', { value: M.isList(p) ? p.default.join(', ') : p.type === 'checkbox' ? (p.default ? 'yes' : '') : (p.default ?? ''), placeholder: 'Value for new cards' });
    const defDate = dateField(p.type === 'date' ? (Array.isArray(p.default) ? p.default[0] || '' : p.default) : '', { label: 'Default for new cards', placeholder: 'None' });
    const list = h('div', { class: 'vlist' });
    const newValue = h('input', { placeholder: 'Add a value and press Enter' });
    // #158: a text property can allow several values per card; each value then shows the card in its box.
    const multi = h('input', { type: 'checkbox', checked: !!p.multi });
    const multiBox = h('label', { class: 'checkline', title: 'Turning this off keeps each card’s first value' }, multi, 'Allow several values: a card shows in the box of each value it has (one card, not copies)');
    const valuesBox = h('div', { class: 'form' }, h('label', {}, 'Values, in column/row order'), list, newValue, multiBox);
    // The built-in Scheduled date can hold several dates (as YTNH's scheduled dates); off keeps each card's first.
    const datesMulti = h('input', { type: 'checkbox', checked: !!p.multi });
    const datesBox = p.builtin === 'scheduled' ? h('label', { class: 'checkline', title: 'Turning this off keeps each card’s first date' }, datesMulti, 'Allow several dates: a card shows in the box of each date it has (one card, not copies)') : null;
    // #114: a value without a colour of its own shows (and keeps) the colour of its original place.
    const origIndex = new Map(p.values.map((v, i) => [v, i]));
    const shownColor = val => colors[val] || (origIndex.has(val) ? M.PALETTE[origIndex.get(val) % M.PALETTE.length] : Q.colorOf({ ...p, values, colors: {} }, val)) || '#ffffff';
    // #113: values are reordered by dragging the handle at the start of each row.
    const dragRow = (e, i) => {
      e.preventDefault();
      const rows = [...list.querySelectorAll('.vrow')], row = rows[i];
      row.classList.add('dragging');
      const marker = h('div', { class: 'vdrop' });
      let to = i;
      const move = ev => {
        to = rows.findIndex(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
        if (to < 0) to = rows.length;
        const ref = rows[to];
        if (ref) ref.before(marker); else list.append(marker);
      };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        marker.remove(); row.classList.remove('dragging');
        const at = to > i ? to - 1 : to;
        if (at !== i) { const [v] = values.splice(i, 1); values.splice(at, 0, v); }
        drawValues();
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    };
    const drawValues = () => {
      list.replaceChildren(...values.map((val, i) => h('div', { class: 'vrow' },
        h('span', { class: 'vhandle', title: 'Drag to reorder', 'aria-label': 'Drag to reorder', onpointerdown: e => dragRow(e, i) }, '⋮⋮'),
        h('input', { type: 'color', value: toHex(shownColor(val)), title: 'Colour', oninput: e => { colors[val] = e.target.value; } }),
        h('input', { value: val, onchange: e => { const nv = e.target.value.trim(); if (!nv || values.includes(nv)) { e.target.value = val; return; } renames.push([val, nv]); if (colors[val]) { colors[nv] = colors[val]; delete colors[val]; } values[i] = nv; drawValues(); } }),
        h('button', { type: 'button', title: 'Remove from list (cards keep their value)', onclick: () => { values.splice(i, 1); drawValues(); } }, '×'))));
      if (!values.length) list.append(h('div', { class: 'muted small' }, 'No fixed values. Columns/rows come from the values cards have.'));
    };
    const renames = [];
    newValue.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const nv = newValue.value.trim();
      if (nv && !values.includes(nv)) values.push(nv);
      newValue.value = '';
      drawValues();
    });
    const split = h('input', { type: 'checkbox', checked: p.totalSplit });
    const splitBox = h('label', { class: 'checkline' }, split, 'Split the value of a card that spans several boxes evenly across them (otherwise each box counts it in full)');
    // #108: a number can hold one amount per period (year, week…) of a date property.
    const dates = doc.properties.filter(d => d.type === 'date');
    const per = h('select', {}, h('option', { value: '' }, 'One amount for the whole card'),
      dates.map(d => h('option', { value: d.id, selected: p.per === d.id }, 'One amount per ' + PERIOD_NAMES[d.bin || 'day'] + ' of “' + d.name + '”')));
    // A date can be a deadline: cards are late once it has passed, unless they are done.
    const doneProps = doc.properties.filter(q => q.id !== p.id && (q.type === 'text' || q.type === 'checkbox' || q.type === 'tags'));
    const isDeadline = h('input', { type: 'checkbox', checked: !!p.deadline });
    const doneProp = h('select', {}, h('option', { value: '' }, 'Nothing: late whenever it has passed'),
      doneProps.map(q => h('option', { value: q.id, selected: p.deadline?.done === q.id }, q.type === 'checkbox' ? '“' + q.name + '” is ticked' : '“' + q.name + '” is…')));
    const doneValue = h('input', { value: p.deadline?.value && p.deadline.value !== true ? p.deadline.value : '', placeholder: 'e.g. done', list: 'done-values' });
    const doneList = h('datalist', { id: 'done-values' });
    const syncDone = () => {
      const q = M.prop(doc, doneProp.value);
      doneValue.hidden = !q || q.type === 'checkbox';
      doneList.replaceChildren(...(q ? Q.axisKeys(q, doc.cards).filter(k => k && k !== Q.EMPTY) : []).map(k => h('option', { value: k })));
      doneBox.hidden = !isDeadline.checked;
    };
    const doneBox = h('label', {}, 'Not late when', h('div', { class: 'inline' }, doneProp, doneValue), doneList);
    const deadlineBox = h('div', { class: 'form' }, h('label', { class: 'checkline' }, isDeadline, 'This is a deadline: show cards as late once it has passed, and check arrows that mean “before”'), doneBox);
    isDeadline.addEventListener('change', syncDone); doneProp.addEventListener('change', syncDone);
    const perBox = h('label', {}, 'Amounts', per, h('span', { class: 'muted small' }, 'Per period: a card whose dates cover several periods gets an amount for each, and the boxes of that date’s columns or rows count the amount of their period. Change the period length in the date property’s grouping.'));
    const syncType = () => { valuesBox.hidden = type.value !== 'text' && type.value !== 'tags'; multiBox.hidden = type.value !== 'text'; splitBox.hidden = type.value !== 'number'; def.hidden = type.value === 'date'; defDate.hidden = type.value !== 'date'; perBox.hidden = type.value !== 'number' || !dates.length; deadlineBox.hidden = type.value !== 'date'; syncDone(); };
    type.addEventListener('change', syncType);
    if (!isNew && (p.type === 'text' || p.type === 'tags')) {
      const used = [...new Set(doc.cards.flatMap(c => Q.endKeys(p, c.values[p.id])).filter(k => k && k !== Q.EMPTY))].filter(x => !values.includes(x));
      if (used.length) valuesBox.append(h('button', { type: 'button', class: 'link', onclick: e => { values.push(...used.filter(x => !values.includes(x))); e.target.remove(); drawValues(); } }, '+ Add the ' + used.length + ' value' + (used.length > 1 ? 's' : '') + ' cards use'));
    }
    drawValues(); syncType();
    const form = h('form', { method: 'dialog', class: 'form', onsubmit: e => { if (!name.value.trim()) { e.preventDefault(); name.focus(); } else dialog.returnValue = 'save'; } },
      h('h2', {}, isNew ? 'New board property' : 'Property'),
      h('p', { class: 'scope-note' }, h('b', {}, 'For all cards in this file. '), isNew ? 'Every card gets it, and each card has its own value. Name, type and values are shared.' : 'Name, type and values are shared by every card; each card has its own value.'),
      h('label', {}, 'Name', name),
      h('label', {}, 'Type', type),
      h('label', {}, 'Default for new cards', def, defDate),
      valuesBox, datesBox, perBox, splitBox, deadlineBox,
      h('div', { class: 'buttons' },
        !isNew && !isTitle ? h('button', { type: 'button', class: 'danger', onclick: async () => {
          const ok = await choose('Delete “' + p.name + '”?', 'Its values are removed from every card. You can undo this.', ['Delete']);
          if (ok) change(doc => M.deleteProperty(doc, p.id));
          back?.();
        } }, 'Delete') : null,
        h('div', { class: 'right' }, h('button', { type: 'button', onclick: () => dialog.close('') }, 'Cancel'), h('button', { class: 'primary', value: 'save' }, isNew ? 'Add' : 'Save'))));
    openDialog([form], rv => {
      if (rv !== 'save') { if (back) setTimeout(back); return; }
      if (back) setTimeout(back);
      let newId = null;
      change(doc => {
        let id = p.id;
        if (isNew) id = M.addProperty(doc, name.value.trim(), type.value).id;
        for (const [from, to] of renames) M.renameValue(doc, id, from, to);
        M.updateProperty(doc, id, { name: name.value.trim(), type: type.value, multi: type.value === 'text' ? multi.checked : p.builtin === 'scheduled' ? datesMulti.checked : false });
        const cur = M.prop(doc, id);
        // #114: values that moved keep the colour they had.
        if (cur.type === 'text') for (const v of values) if (!colors[v] && origIndex.has(v) && origIndex.get(v) !== values.indexOf(v)) colors[v] = shownColor(v);
        M.updateProperty(doc, id, { default: cur.type === 'date' ? defDate.value : def.value, values: cur.type === 'text' || cur.type === 'tags' ? values : [], colors: cur.type === p.type ? colors : {}, totalSplit: cur.type === 'number' && split.checked, per: cur.type === 'number' ? per.value || null : null,
          deadline: cur.type === 'date' && isDeadline.checked ? { done: doneProp.value || null, value: doneValue.value.trim() } : null });
        if (isNew) for (const c of doc.cards) c.values[id] = M.clone(cur.default);
        if (isNew) newId = id;
      });
      // The new property's row on the selected card, ready to fill in.
      if (fill && newId) requestAnimationFrame(() => {
        const row = [...document.querySelectorAll('#paneBody .editor .field')].find(f => f.querySelector('.name')?.textContent.trim() === M.prop(doc, newId)?.name);
        const el = row?.querySelector('input:not([type=checkbox]):not([hidden]), select, input');
        row?.scrollIntoView({ block: 'nearest' }); row?.classList.add('md-flash'); el?.focus();
      });
    });
    name.focus();
  }

  // ---------- Board settings: the Properties and Arrow types pages of Settings (board-ui-dialogs.js) ----------
  // What the whole board file shares, whatever the view: its properties and its arrow types. (How a view shows
  // them, such as Show, Fade or Hide for an arrow type, stays in the side panel's Board tab.)
  function boardSettingsDialog(tab = 'props') { settingsDialog(tab === 'arrows' ? 'arrows' : 'props'); }
  // Properties, in the file's order (cards show their values in this order). Drag the handle to reorder;
  // the title stays first.
  function propsPage(main, redraw) {
    const again = () => settingsDialog('props');
    const list = h('div', { class: 'swatches settings-list prop-list' });
    const dragProp = (e, i) => {
      e.preventDefault();
      const rows = [...list.querySelectorAll('.prop-item')], row = rows[i];
      row.classList.add('dragging');
      const marker = h('div', { class: 'vdrop' });
      let to = i;
      const move = ev => {
        to = rows.findIndex(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
        if (to < 0) to = rows.length;
        to = Math.max(1, to); // nothing goes above the title
        const ref = rows[to];
        if (ref) ref.before(marker); else list.append(marker);
      };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        marker.remove(); row.classList.remove('dragging');
        const at = to > i ? to - 1 : to;
        if (at !== i) change(doc => M.moveProperty(doc, doc.properties[i].id, at - i));
        redraw();
      };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    };
    list.append(...doc.properties.map((p, i) => h('div', { class: 'prop-item' + (i ? '' : ' fixed') },
      i && !readOnly ? h('span', { class: 'vhandle', title: 'Drag to reorder (cards show values in this order)', 'aria-label': 'Drag to reorder', onpointerdown: e => dragProp(e, i) }, '⋮⋮')
        : h('span', { class: 'vhandle off', title: i ? '' : 'The title stays first' }),
      h('button', { type: 'button', class: 'prop-row', title: 'Edit ' + p.name, onclick: () => propertyDialog(p.id, { back: again }) },
        p.name, h('span', { class: 'ptype' }, (i ? '' : 'Title · ') + TYPE_NAMES[p.type] + (T.isProjectProp(p) ? ' · project' : p.builtin ? ' · todo' : ''))))));
    main.append(h('p', { class: 'muted small settings-note' }, 'Every card in this file has these properties. Drag ⋮⋮ to change their order: the side panel and the cards show values in this order.'),
      list,
      h('div', { class: 'inline' },
        h('button', { type: 'button', onclick: () => propertyDialog(null, { back: again }) }, 'New property…'),
        // Assigned: the built-in property todos use, for any card.
        M.prop(doc, T.ID.assigned) ? null : h('button', { type: 'button', title: 'Add the Assigned property (people a card is assigned to); todos use it too', onclick: () => { change(doc => T.ensureProp(doc, 'assigned')); redraw(); } }, '+ Assigned')));
  }
  // Each arrow type: colour, name, line, arrowheads, whether it means "before", and delete.
  function arrowsPage(main, redraw) {
    const upd = (id, patch) => { change(doc => M.updateConnectionType(doc, id, patch)); redraw(); };
    const rows = doc.connectionTypes.map(t => h('div', { class: 'typerow' },
      h('input', { type: 'color', value: t.color, title: 'Colour', 'aria-label': t.name + ' colour', onchange: e => upd(t.id, { color: e.target.value }) }),
      h('input', { value: t.name, 'aria-label': 'Name', title: 'Name', onchange: e => { const n = e.target.value.trim(); if (n) upd(t.id, { name: n }); else e.target.value = t.name; } }),
      arrowSample(t),
      h('select', { 'aria-label': t.name + ' line', title: 'Line', onchange: e => upd(t.id, { dash: e.target.value }) },
        [['solid', 'Solid'], ['dashed', 'Dashed'], ['dotted', 'Dotted']].map(([v, n]) => h('option', { value: v, selected: (t.dash || 'solid') === v }, n))),
      h('select', { 'aria-label': t.name + ' arrowheads', title: 'Arrowheads', onchange: e => upd(t.id, { heads: e.target.value }) },
        [['one', 'One head'], ['both', 'Both ends']].map(([v, n]) => h('option', { value: v, selected: (t.heads === 'both' ? 'both' : 'one') === v }, n))),
      h('label', { class: 'check', title: 'Means “before”: an arrow from a card due later is shown in red' }, h('input', { type: 'checkbox', checked: !!t.ordered, onchange: e => upd(t.id, { ordered: e.target.checked }) }), ' Before'),
      h('button', { type: 'button', class: 'ib danger', title: doc.connectionTypes.length < 2 ? 'A board keeps at least one arrow type' : 'Delete this type and its arrows', 'aria-label': 'Delete ' + t.name,
        disabled: doc.connectionTypes.length < 2, onclick: async () => {
          const n = doc.connections.filter(k => k.type === t.id).length;
          const ok = !n || await choose('Delete “' + t.name + '”?', 'Its ' + n + ' arrow' + (n > 1 ? 's are' : ' is') + ' deleted too. You can undo this.', ['Delete']);
          if (ok) change(doc => M.deleteConnectionType(doc, t.id));
          settingsDialog('arrows');
        } }, '×')));
    const newName = h('input', { placeholder: 'New arrow type', 'aria-label': 'Name of a new arrow type', onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); add(); } } });
    const add = () => { const n = newName.value.trim(); if (!n) return newName.focus(); change(doc => M.addConnectionType(doc, n)); redraw(); };
    main.append(h('p', { class: 'muted small settings-note' }, 'Every view of this file uses these arrow types.'),
      h('div', { class: 'typelist' }, rows),
      h('div', { class: 'inline' }, newName, h('button', { type: 'button', onclick: add }, 'Add')),
      h('p', { class: 'muted small' }, 'Whether each type is shown, faded or hidden, and which type new arrows get, are set for each view in the side panel.'));
  }

  let toastTimer;
  function toast(text) {
    setSaveState(text);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => setSaveState(S.hasFile ? 'Saved to ' + S.fileName : 'Saved in this browser'), 5000);
  }


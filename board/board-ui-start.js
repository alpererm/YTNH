'use strict';
// Board UI, part 6 of 6 (start): Images and links on cards, the toolbar and keyboard, and starting the app.
// The parts share one set of top-level names and load in order (see index.html); they used to be one file.
  // ---------- images and links on cards ----------
  // Dropping onto a card: one picture sets its image; other files go to its Files tab; a link is added to its links.
  canvas.addEventListener('dragover', e => {
    if (!e.target.closest('.card')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  canvas.addEventListener('drop', async e => {
    const cardEl = e.target.closest('.card');
    if (!cardEl) return;
    e.preventDefault();
    const id = cardEl.dataset.id, all = [...e.dataTransfer.files], file = all.length === 1 ? all.find(f => f.type.startsWith('image/')) : null;
    // Other files (or several): kept next to the board file, on the card's Files tab (Alt: linked where they are).
    if (all.length && !file) {
      let list;
      if (e.altKey) { const hs = await Promise.all([...e.dataTransfer.items].filter(i => i.kind === 'file').map(i => i.getAsFileSystemHandle?.())); list = [...((await notesFileOps().link(hs.filter(Boolean))) || '').matchAll(NT.MDLINK_RE)].map(m => ({ label: m[1], href: m[2] })); }
      else list = await saveFiles(all);
      if (!list?.length) return;
      change(doc => { const c = M.card(doc, id); if (!c) return; const before = (c.files || []).map(f => f.href); c.files = [...(c.files || []), ...list.filter(f => !before.includes(f.href))]; M.stampFiles(c, before, c.files.map(f => f.href)); keepFolderName(doc); });
      toast(list.length === 1 ? '“' + list[0].label + '” is on the card’s Files tab.' : list.length + ' files are on the card’s Files tab.');
      return;
    }
    if (file) {
      try { const url = await imageToDataUrl(file); change(doc => M.setImage(doc, id, url)); }
      catch (err) { alertBox('Could not add the image', err.message); }
      return;
    }
    const text = e.dataTransfer.getData('text/uri-list').split('\n').find(l => l && !l.startsWith('#')) || e.dataTransfer.getData('text/plain');
    if (M.normalizeUrl(text)) change(doc => M.addLink(doc, id, text));
    else toast('Drop an image file or a link onto a card.');
  });
  // Pasting text on the board makes one card per line (bullets and numbers are dropped), in the box of
  // the selected card or the box last under the pointer.
  let lastPoint = null;
  canvas.addEventListener('pointermove', e => { lastPoint = toLayout(e); });
  // One card per line. Cells copied from a spreadsheet (tab-separated): when the first row names properties,
  // each column fills that property; otherwise the first cell is the title and the others go to the notes.
  function pasteLines(text) {
    const rows = text.replace(/\r/g, '').split('\n').map(l => l.split('\t').map(c => c.trim())).filter(r => r.some(Boolean)).slice(0, 501);
    if (!rows.length) return false;
    const byName = new Map(doc.properties.map(p => [p.name.toLowerCase(), p]));
    const header = rows.length > 1 && rows[0].length > 1 && rows[0].filter(Boolean).every(c => byName.has(c.toLowerCase())) ? rows.shift().map(c => byName.get(c.toLowerCase()) || null) : null;
    const ref = M.card(doc, [...selected][0]);
    const box = (ref && layout.boxes.get(pieceOf(ref.id)?.box)) || (lastPoint && L.boxAt(layout, lastPoint.x, lastPoint.y)) || null;
    const titleId = doc.properties[0].id, made = [];
    const bullet = c => c.replace(/^(?:[-*•‣◦]|\d+[.)]|\[[ xX]?\])\s+/, '');
    change(doc => {
      for (const cells of rows.slice(0, 500)) {
        const values = {};
        if (layout.xp && box && layout.xp.type !== 'level') values[layout.xp.id] = Q.keyToValue(layout.xp, box.xk);
        if (layout.yp && box && layout.yp.type !== 'level') values[layout.yp.id] = Q.keyToValue(layout.yp, box.yk);
        let notes = '';
        if (header) cells.forEach((c, i) => { if (header[i] && c) values[header[i].id] = c; });
        else { values[titleId] = bullet(cells[0] || cells.find(Boolean)); notes = cells.slice(1).filter(Boolean).join(' · '); }
        if (header && !values[titleId]) values[titleId] = cells.find(Boolean);
        const c = newCard(doc, values);
        if (notes) c.notes = notes;
        made.push(c.id);
      }
    });
    selected = new Set(made); renderSelection(); renderPane();
    toast(made.length + ' card' + (made.length > 1 ? 's' : '') + ' added from the pasted ' + (rows[0].length > 1 || header ? 'cells' : 'text') + '. Undo removes them.');
    return true;
  }
  document.addEventListener('paste', async e => {
    if (e.target.closest?.('input,textarea,select,[contenteditable=true]') || dialog.open) return;
    const file = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/'));
    const text = e.clipboardData?.getData('text/plain') || '';
    // Spreadsheets put a picture of the copied cells on the clipboard too; their text wins. A lone picture
    // with no text, or with one line of text while one card is selected, becomes that card's image.
    if (!file || /[\t\n]/.test(text.trim()) || (text.trim() && selected.size !== 1)) {
      if (text.trim() && pasteLines(text)) e.preventDefault();
      return;
    }
    if (selected.size !== 1) return;
    e.preventDefault();
    const id = [...selected][0];
    try { const url = await imageToDataUrl(file); change(doc => M.setImage(doc, id, url)); }
    catch (err) { alertBox('Could not add the image', err.message); }
  });

  // ---------- toolbar, keyboard, pane resizing ----------
  const modKey = k => (isMac ? '⌘' : 'Ctrl+') + k;
  $('undo').onclick = undo;
  $('redo').onclick = redo;
  $('zoomIn').onclick = () => setZoom(zoom * 1.2);
  $('zoomOut').onclick = () => setZoom(zoom / 1.2);
  $('zoomFit').onclick = zoomWhole;
  $('menuBtn').onclick = appMenu;
  $('reminderSave').onclick = () => saveFile(false);
  function setTheme(theme) { document.documentElement.dataset.theme = theme; localStorage.setItem('board.theme', theme); renderBoard(); renderPane(); } // #140: redraw arrows for the theme
  const syncPaneBtn = () => $('paneBtn').setAttribute('aria-pressed', String(!document.body.classList.contains('no-pane')));
  const togglePane = () => { document.body.classList.toggle('no-pane'); syncPaneBtn(); refit(); localStorage.setItem('board.pane', document.body.classList.contains('no-pane') ? 'off' : 'on'); };
  $('paneBtn').onclick = togglePane;

  scroller.addEventListener('wheel', e => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    setZoom(zoom * Math.exp(-e.deltaY * 0.0025), { x: e.clientX, y: e.clientY });
  }, { passive: false });

  const resizer = $('paneResize');
  resizer.addEventListener('pointerdown', e => {
    resizer.setPointerCapture(e.pointerId);
    resizer.classList.add('active');
    const move = ev => {
      const w = Math.min(innerWidth * 0.6, Math.max(240, innerWidth - ev.clientX));
      document.documentElement.style.setProperty('--pane-w', w + 'px');
    };
    const up = () => {
      resizer.classList.remove('active');
      resizer.removeEventListener('pointermove', move);
      localStorage.setItem('board.paneWidth', getComputedStyle(document.documentElement).getPropertyValue('--pane-w'));
      refit();
    };
    resizer.addEventListener('pointermove', move);
    resizer.addEventListener('pointerup', up, { once: true });
  });

  document.addEventListener('keydown', e => {
    const mod = isMac ? e.metaKey : e.ctrlKey;
    const typing = e.target.closest?.('input,textarea,select,[contenteditable=true]') || dialog.open;
    const k = e.key.toLowerCase();
    // #97: duplicating works while a field in the pane has focus (the field's edit is kept first);
    // only renaming on the board itself or an open dialog stops it.
    if (mod && k === 'd' && selected.size && !dialog.open && !e.target.closest?.('[contenteditable=true]')) {
      e.preventDefault();
      if (typing) document.activeElement.blur();
      duplicateSelected();
      return;
    }
    if (mod && k === 's') { e.preventDefault(); saveFile(e.shiftKey); return; }
    if (mod && k === 'o' && !e.shiftKey) { e.preventDefault(); openFile(); return; }
    if (mod && k === '.') { e.preventDefault(); togglePane(); return; }
    if (mod && k === ',' && !e.shiftKey && !e.altKey) { e.preventDefault(); if (dialog.open && dialog.classList.contains('settings')) dialog.close(''); else settingsDialog(); return; }
    if (mod && k === 'f') { e.preventDefault(); openSearch(); return; }
    if (typing) return;
    if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
    else if (mod && k === 'y') { e.preventDefault(); redo(); }
    else if (mod && k === 'a') { e.preventDefault(); selectAll(); }
    else if (mod && k === 'd') { e.preventDefault(); duplicateSelected(); }
    else if (mod && k === 'i') { e.preventDefault(); addCard(); }
    else if (mod && k === '\\') { e.preventDefault(); swapAxes(); }
    else if (mod && (k === '=' || k === '+')) { e.preventDefault(); setZoom(zoom * 1.2); }
    else if (mod && k === '-') { e.preventDefault(); setZoom(zoom / 1.2); }
    else if (mod && k === '0') { e.preventDefault(); zoomWhole(); }
    // YTNH's keys: show or hide inactive cards, and repeating todos.
    else if (e.altKey && e.shiftKey && !mod && e.code === 'KeyD') { e.preventDefault(); toggleFilter('hideInactive'); toast(view().filter.hideInactive ? 'Hiding inactive cards' : 'Showing inactive cards'); }
    else if (e.altKey && e.shiftKey && !mod && e.code === 'KeyR') { e.preventDefault(); toggleFilter('hideRepeating'); toast(view().filter.hideRepeating ? 'Hiding repeating tasks' : 'Showing repeating tasks'); }
    // Into the selected card's board, and back up (as in Finder).
    else if (mod && e.key === 'ArrowDown') { e.preventDefault(); openSelected(); }
    else if (mod && e.key === 'ArrowUp') { e.preventDefault(); goUp(); }
    else if (k === 'delete' || k === 'backspace') {
      if (arrowSel.size) { e.preventDefault(); deleteArrow([...arrowSel]); }
      else if (selected.size) { e.preventDefault(); deleteSelected(); }
    }
    else if (k === 'escape') {
      closeMenu();
      if (!$('filterPop').hidden) { closeFilterPop(); $('filterBtn').focus({ preventScroll: true }); return; }
      if (selectedArrow) { clearArrowSel(); renderBoard(); renderPane(); }
      if (selected.size) { selected.clear(); renderSelection(); renderPane(); }
      if (paneTab !== 'selected') setPaneTab('selected'); // Esc always comes back to the Selected tab (Board, with nothing selected)
    }
    else if (k === 'enter' && selected.size === 1) { e.preventDefault(); openInPane([...selected][0]); }
    else if (k === 'f2' && selected.size === 1) { e.preventDefault(); editTitleInline([...selected][0]); }
    else if (ARROW_KEYS[e.key] && !mod) { e.preventDefault(); const [dx, dy] = ARROW_KEYS[e.key]; if (e.altKey) moveSelected(dx, dy); else stepSelection(dx, dy); }
    else if (e.key === '?' && !mod) { e.preventDefault(); helpDialog('keys'); }
  });
  addEventListener('resize', () => { if (fitting) zoomFit(); else applyZoom(); });
  const refit = () => { if (fitting) requestAnimationFrame(zoomFit); };
  // #99: in the pane, Esc puts a text field back to what it held before editing started.
  pane.addEventListener('focusin', e => { if (e.target.matches('input:not([type=checkbox]):not([type=color]),textarea')) e.target.dataset.orig = e.target.value; });
  pane.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.target.dataset.orig === undefined || e.target.type === 'search') return;
    e.preventDefault();
    e.stopPropagation();
    e.target.value = e.target.dataset.orig;
    e.target.blur();
  });

  // ---------- start ----------
  document.documentElement.dataset.theme = localStorage.getItem('board.theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  if (localStorage.getItem('board.pane') === 'off') document.body.classList.add('no-pane');
  syncPaneBtn();
  const savedWidth = localStorage.getItem('board.paneWidth');
  if (savedWidth) document.documentElement.style.setProperty('--pane-w', savedWidth.trim());

  // For tests and debugging in the console.
  window.boardApp = { get doc() { return doc; }, get layout() { return layout; }, get selected() { return [...selected]; }, replaceDoc, undo, redo, pollFile, editArrowLabel, get readOnly() { return readOnly; }, showBoard: rec => showBoard(rec), goToBoard, putCards };

  // Opens the board this tab showed last. The very first time, there is no board yet: the tutorial opens.
  doc = M.blank();
  S.persist().then(v => { kept = v; });
  S.loadLocal().then(async saved => {
    if (S.kind === 'local') toast('This browser keeps boards in a small store (about 5 MB). Save boards you need to files with ' + modKey('S') + '.');
    // #157: the last file opens again by itself when the browser still allows it; otherwise the start
    // screen lists the recent files (a click is needed before the browser lets the app at a file again).
    if (S.canWrite) {
      const recent = await S.recentFiles();
      if (recent[0] && await S.mayWrite(recent[0].handle)) { try { return await openFromHandle(recent[0].handle); } catch { /* fall through */ } }
      if (recent.length) setTimeout(startScreen, 300);
    }
    if (!saved) return newBoard(BoardTutorial.create(), 'Tutorial', { tutorial: true });
    try { showBoard(saved); }
    catch (e) {
      await newBoard(M.sample(), 'Sample board');
      alertBox('Your last board could not be loaded', e.message + ' A sample board was opened instead; the other boards are under ≡ → Boards.');
    }
  }).catch(e => alertBox('The browser storage could not be read', e.message));

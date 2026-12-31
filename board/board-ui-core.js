'use strict';
// Board UI, part 1 of 6 (core): Shared state, changes and saving, and the one-computer file lock.
// The parts share one set of top-level names and load in order (see index.html); they used to be one file.
  const M = BoardModel, BA = BoardActions, T = BoardTodo, Q = BoardQuery, L = BoardLayout, IO = BoardIO, S = BoardStorage, R = BoardRouter;
  const { SVG, svg, $, h, px, place, isMac, isDark, dialog, openDialog, ask, choose, alertBox, svgIcon, ICON, toHex, menu, showMenu, closeMenu, showImage, imageToDataUrl, pickImage } = BoardDOM;
  const { dateField } = BoardDateField;
  const canvas = $('canvas'), scroller = $('scroller'), sizer = $('sizer'), pane = $('pane');

  // ---------- state ----------
  let doc, layout, zoom = 1;
  let fitting = true; // Fit was the last zoom choice: the board fits again when the pane or window changes size
  let selected = new Set();
  // Arrows can be selected like cards: one (selectedArrow, the last one clicked) or several (arrowSel holds all,
  // selectedArrow among them). Selecting arrows clears the selected cards, and the other way round.
  let selectedArrow = null, arrowSel = new Set(), arrowCrossings = 0, arrowConflicts = 0;
  function clearArrowSel() { selectedArrow = null; arrowSel = new Set(); }
  function setArrowSel(id) { selectedArrow = id || null; arrowSel = new Set(id ? [id] : []); }
  let trace = null; // { id, depth }: highlight cards connected to one card by arrows
  let calcResult = null; // result of the view's calculation along arrows
  let search = { text: '', index: 0 }; // #81: highlight and step through matching cards
  const traced = () => trace && M.card(doc, trace.id) ? Q.reach(doc, trace.id, trace.depth, new Set(doc.connectionTypes.filter(t => arrowVis(view(), t.id) !== 'hide').map(t => t.id))) : null;
  const undoHistory = M.History(); // (not "history": that is the browser's own page history)

  const view = () => M.activeView(doc);

  // ---------- changes, history, saving ----------
  // Every edit goes through change(): it records an undo snapshot, applies fn, saves and re-renders.
  let readOnly = null; // #156: the lock of the computer that edits this file ({ name, at }), while this one only shows it
  function change(fn, { pane: repaintPane = true } = {}) {
    if (readOnly) return lockNotice();
    const before = JSON.stringify(doc);
    fn(doc);
    BA.syncTicks(doc); // to-do lines that link to a todo card follow its status
    if (JSON.stringify(doc) === before) return;
    undoHistory.record(JSON.parse(before));
    afterChange(repaintPane);
  }
  function afterChange(repaintPane = true, { save = true } = {}) {
    for (const id of [...selected]) if (!M.card(doc, id)) selected.delete(id);
    renderBoard();
    if (repaintPane) renderPane(); else notesDot();
    renderToolbar();
    if (typeof plIsOpen === 'function' && plIsOpen() && !document.activeElement?.closest?.('.pl-ed')) plRender(); // the Plan page follows (undo too)
    // Last: its "Saving…" changes the page, which would make the browser lay the page out again before
    // drawing the board if it came first. Changes merged in from the file only update this browser's copy.
    if (save) scheduleSave(); else S.saveLocal(doc).catch(() => {});
  }
  // #176: the dot on the Notes tab: the selected card (or, with none, the board) has notes.
  function notesDot() {
    const sel = [...selected].map(id => M.card(doc, id)).filter(Boolean);
    $('paneTabs').querySelector('[data-tab=notes] .dot').hidden = !(sel.length === 1 ? sel[0].notes.trim() : !sel.length && doc.notes);
    // How many pictures and files the Files tab lists.
    const fc = $('paneTabs').querySelector('[data-tab=files] .fcount');
    if (fc) { const n = sel.length > 1 ? 0 : fileCount(sel[0] || null); fc.textContent = n || ''; fc.hidden = !n; }
  }
  function replaceDoc(next, { undoable = true } = {}) {
    if (undoable) undoHistory.record(doc); else undoHistory.clear();
    doc = M.validate(next);
    selected.clear();
    afterChange();
    requestAnimationFrame(zoomFit);
  }
  // Going into a card's board (null: the main board). Not an undo step, but saved, so the file opens where
  // you were. Going up selects the card you came out of.
  function goToBoard(id) {
    id = id || null;
    if (M.boardKey(id) === M.boardKey(doc.board) || (id && !M.card(doc, id))) return;
    const from = doc.board;
    M.enterBoard(doc, id);
    selected = new Set(from && M.boardCards(doc).some(c => c.id === from) ? [from] : []);
    clearArrowSel(); trace = null; search.index = 0;
    routeState = null;
    renderBoard(); renderPane(); renderToolbar();
    if (!readOnly) scheduleSave();
    requestAnimationFrame(zoomFit);
  }
  // ---- A todo marked done: YTNH's effect (the marker pops; with "Hide inactive" the card stays two seconds,
  // ticked and struck through, then fades out) and, if chosen in ≡, its two-note chime. ----
  const graceIds = Q.graceIds;
  const doneSoundOn = () => { try { return localStorage.getItem('board.doneSound') === 'on'; } catch { return false; } };
  // Settings → General: the cards you make are notes (the default) or todos.
  const newCardKind = () => { try { return localStorage.getItem('board.newCardKind') === 'todo' ? 'todo' : 'note'; } catch { return 'note'; } };
  function newCard(doc, values) {
    const c = M.addCard(doc, values);
    if (newCardKind() === 'todo') T.setKind(doc, [c.id], 'todo');
    return c;
  }
  let doneAudio = null;
  function playDoneSound() {
    if (!doneSoundOn()) return;
    try {
      doneAudio ??= new AudioContext();
      const ctx = doneAudio, now = ctx.currentTime;
      for (const [f, t] of [[880, 0], [1320, 0.07]]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, now + t); g.gain.exponentialRampToValueAtTime(0.06, now + t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, now + t + 0.18);
        o.connect(g).connect(ctx.destination); o.start(now + t); o.stop(now + t + 0.2);
      }
    } catch { /* no sound */ }
  }
  const graceTimers = new Map();
  // Changes todos' status (fn), then shows the effect on the ones that became Done, On hold or Cancelled (the sound only for Done).
  function changeStatus(ids, fn) {
    const was = new Map(ids.map(id => [id, T.statusOf(M.card(doc, id))]));
    const before = new Map(ids.map(id => [id, JSON.stringify(M.card(doc, id)?.values[T.ID.scheduled] ?? '')]));
    const hiding = !!view().filter.hideInactive;
    // Kept on the board while it is redrawn, so it can be seen ticked (and un-ticked within the two seconds).
    for (const id of ids) if (hiding) graceIds.add(id);
    change(fn);
    const done = ids.filter(id => { const c = M.card(doc, id); return c && (['Done', 'On hold', 'Cancelled'].includes(T.statusOf(c)) && was.get(id) !== T.statusOf(c) || (T.repeats(c) && JSON.stringify(c.values[T.ID.scheduled] ?? '') !== before.get(id))); });
    for (const id of ids) if (!done.includes(id) || !Q.inactive(doc, M.card(doc, id))) { graceIds.delete(id); clearTimeout(graceTimers.get(id)); }
    if (hiding) renderBoard();
    if (!done.length) return;
    if (done.some(id => !['On hold', 'Cancelled'].includes(T.statusOf(M.card(doc, id))))) playDoneSound();
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!reduce) requestAnimationFrame(() => { for (const id of done) for (const m of canvas.querySelectorAll(`.card[data-id="${CSS.escape(id)}"] .todo-mark`)) { m.classList.remove('just-done'); void m.offsetWidth; m.classList.add('just-done'); } });
    for (const id of done) if (graceIds.has(id)) {
      clearTimeout(graceTimers.get(id));
      graceTimers.set(id, setTimeout(() => {
        for (const el of canvas.querySelectorAll(`.card[data-id="${CSS.escape(id)}"]`)) el.classList.add('completing-out');
        setTimeout(() => { graceTimers.delete(id); if (graceIds.delete(id)) renderBoard(); }, reduce ? 0 : 220);
      }, 2000));
    }
  }
  const goUp = () => { if (doc.board) goToBoard(M.card(doc, doc.board)?.parent || null); };
  function undo() { if (readOnly) return lockNotice(); const prev = undoHistory.undo(doc); if (prev) { doc = prev; afterChange(); } }
  function redo() { if (readOnly) return lockNotice(); const next = undoHistory.redo(doc); if (next) { doc = next; afterChange(); } }

  let saveTimer = null, fileTimer = null, saveText = '';
  // Writes a pending autosave now (before switching to another board).
  // A save being written now (so switching boards waits for it, instead of opening the next board halfway).
  let saving = null;
  async function flushSave() {
    if (saving) await saving.catch(() => {});
    if (!saveTimer) return;
    clearTimeout(saveTimer); saveTimer = null;
    try { await (saving = S.saveLocal(doc)); } catch { /* the next save tries again */ } finally { saving = null; }
  }
  function scheduleSave() {
    setSaveState('Saving…');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      saveTimer = null;
      try { await (saving = S.saveLocal(doc)); setSaveState(S.hasFile ? 'Saving to file…' : 'Saved in this browser'); }
      catch (e) { setSaveState('Could not save: ' + e.message); }
      finally { saving = null; }
      if (S.hasFile) {
        clearTimeout(fileTimer);
        fileTimer = setTimeout(async () => {
          fileTimer = null;
          if (readOnly) return;
          try { await writeMerged(); }
          catch (e) { fileProblem(e); }
        }, 1000);
      }
    }, 300);
  }
  function setSaveState(text) { saveText = text; $('saveState').textContent = text; renderReminder(); }

  // ---------- Several people edit one file ----------
  // Saving reads the file first: if someone else saved since, the two versions are merged (M.merge3: theirs
  // in, yours kept; where both changed the same field, yours wins) and the merged board is written. Every few
  // seconds the file is read for what others saved, which is merged in the same way. Undo then takes back only
  // your own changes. The status line says who else saved changes lately. File work goes one at a time.
  let lastFileWrite = 0;
  const hhmm = t => new Date(+t || Date.now()).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  const lockBar = h('div', { class: 'lockbar', hidden: true, role: 'status' });
  $('main').before(lockBar);
  const presence = h('span', { class: 'presence', hidden: true });
  $('saveState').before(presence);
  let fileQueue = Promise.resolve();
  const fileTask = fn => (fileQueue = fileQueue.then(fn, fn));
  function lockNotice() {
    toast('Read-only: this browser may not write to the file. Use “Allow editing” above the board.');
    lockBar.classList.remove('flash'); void lockBar.offsetWidth; lockBar.classList.add('flash');
  }
  // The bar above the board: read-only (the browser may not write the file), or a board that is not in a file.
  function renderLockBar() {
    const parts = [];
    if (readOnly) parts.push(h('span', {}, 'Read-only: the browser was not allowed to write to “' + S.fileName + '”.'),
      h('button', { onclick: reopenCurrent }, 'Allow editing'));
    else if (S.canWrite && !S.hasFile && doc && !boardMeta.tutorial) parts.push(h('span', {}, 'This board is not in a file: it is only a recovery copy in this browser.'),
      h('button', { class: 'primary', onclick: () => saveFile(true) }, 'Save as a file…'), h('button', { onclick: openFile }, 'Open a file…'));
    lockBar.replaceChildren(...parts);
    lockBar.hidden = !parts.length;
    lockBar.classList.toggle('ro', !!readOnly);
    document.body.classList.toggle('read-only', !!readOnly);
    renderPresence();
  }
  // Who else saved changes to this file lately.
  function renderPresence() {
    const list = S.hasFile ? S.others() : [];
    presence.hidden = !list.length;
    if (!list.length) return;
    const ago = t => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? 'just now' : m + ' min ago'; };
    presence.textContent = 'Also editing: ' + list.map(x => x.name || 'another computer').join(', ');
    presence.title = list.map(x => (x.name || 'Another computer') + ': last change ' + ago(x.at) + ' (' + hhmm(x.at) + ')').join('\n') + '\nTheir changes come in by themselves; yours go to them.';
  }
  function fileProblem(e) { setSaveState('Could not write file: ' + e.message); }
  // What someone else saved (`body`, against `base`, the file as read here before) goes into the board here.
  // Returns whether the board here now differs from the file (it has changes of its own to write).
  let mergeNote = null;
  const sayMerged = () => { if (mergeNote) { toast(mergeNote); mergeNote = null; } };
  function mergeIn(body, base, modified) {
    const theirs = IO.fromJSON(body), baseDoc = IO.fromJSON(base);
    const { doc: merged, conflicts } = M.merge3(baseDoc, doc, theirs);
    doc = M.validate(merged);
    undoHistory.rebase(s => M.validate(M.merge3(baseDoc, s, theirs).doc));
    S.accept(body, modified);
    afterChange(!typingInField(), { save: false });
    const who = S.others()[0]?.name || 'another computer';
    // Said once the board is written (or right away when there is nothing to write).
    mergeNote = conflicts.length ? conflicts.length + ' of your changes overlapped with changes from ' + who + '; yours were kept.' : 'Updated with changes from ' + who + '.';
    return contentKey(doc) !== contentKey(theirs);
  }
  // A board's content without what is only this computer's (the board and views open), keys sorted: to see
  // whether the board here has changes the file lacks.
  function contentKey(d) {
    const c = M.clone(d);
    c.boards = { ...(c.boards || {}), [M.boardKey(c.board)]: { views: c.views } };
    delete c.views; delete c.activeView; delete c.board;
    for (const b of Object.values(c.boards)) delete b.activeView;
    return JSON.stringify(c, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(x => [x, v[x]])) : v);
  }
  // Typing in a field: what others saved waits until it is done.
  const typingInField = () => { const a = document.activeElement; return !!a && (a.isContentEditable || a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && !/^(checkbox|radio|button|range|color)$/.test(a.type))); };
  // Writes the board to its file, merging in what others saved since (a few tries if they keep saving).
  function writeMerged() {
    return fileTask(async () => {
      for (let tries = 0; tries < 4; tries++) {
        try {
          await S.writeOpenFile(IO.toJSON(doc));
          lastFileWrite = Date.now(); fileSaved(); setSaveState('Saved to ' + S.fileName); renderPresence(); sayMerged();
          return;
        } catch (e) {
          if (e.code !== 'changed') throw e;
          mergeIn(e.body, e.base, e.modified);
        }
      }
      setSaveState('Not saved yet: the file keeps changing; trying again');
      scheduleSave();
    });
  }
  // Every few seconds (half a minute while the tab is hidden): what others saved comes in.
  async function pollFile() {
    if (!S.handle || saveTimer || fileTimer || typingInField()) return; // a change of ours is on its way (its save merges), or you are typing
    await fileTask(async () => {
      try {
        const r = await S.checkFile();
        if (r?.changed) { if (mergeIn(r.body, r.base, r.modified) && !readOnly) scheduleSave(); else sayMerged(); }
        renderPresence();
      } catch (e) { /* the file could not be read now (OneDrive busy): next time */ }
    });
  }
  let lastPoll = 0;
  setInterval(() => { const hidden = document.visibilityState === 'hidden'; if (Date.now() - lastPoll < (hidden ? 30e3 : 4e3)) return; lastPoll = Date.now(); pollFile(); }, 1000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { lastPoll = Date.now(); pollFile(); } });
  // Nothing to let go of when closing (no lock is held); a save still on its way is written.
  async function releaseFile() { clearTimeout(fileTimer); }
  async function reopenCurrent() { if (S.handle) await openFromHandle(S.handle); }
  // Boards live in the browser, which can clear them. A board that was never written to a file, or not
  // for a week, shows a reminder in the status line (not for the tutorial).
  const WEEK = 7 * 864e5;
  function fileSaved() { boardMeta.fileSavedAt = Date.now(); S.markFileSaved(); renderReminder(); }
  function renderReminder() {
    const el = $('fileReminder');
    if (!el) return;
    const age = Date.now() - boardMeta.fileSavedAt;
    const show = !boardMeta.tutorial && doc?.cards.length > 0 && (!boardMeta.fileSavedAt || age > WEEK);
    el.hidden = !show;
    if (show) el.firstChild.textContent = boardMeta.fileSavedAt ? 'Not saved to a file for ' + Math.floor(age / 864e5) + ' days' : 'Not saved to a file yet';
  }


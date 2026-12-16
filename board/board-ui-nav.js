'use strict';
// Board UI, the left pane: projects across boards. It lists project cards, not files: pinned ones, the ones
// opened lately, and all of them grouped by Stage, from every board file the app may read (the open one, the
// recent files this browser may read, the boards kept in this browser; see gsSources). Clicking a project opens
// the board inside it, in whatever file it lives. ⌘K / Ctrl+K finds one by name or code (@ for projects only).
// Ctrl/⌘ Shift . shows or hides the pane (Ctrl/⌘ . is the side panel on the right; Ctrl/⌘ \ swaps columns and rows). It reads BoardIndex, which Tasks and the overview will read too.
  const X = BoardIndex;
  const NAV_PIN = 'board.pinnedProjects', NAV_RECENT = 'board.recentProjects', NAV_SHUT = 'board.navClosedGroups';
  // #204: working with files, the boards this browser keeps are recovery copies, not board files: they are listed
  // apart (folded), and their projects are left out of the pane and Tasks (they would show twice, or stale).
  const navCopies = () => S.canWrite ? nav.sources.filter(s => s.kind === 'browser') : [];
  const navIndexed = () => nav.sources.filter(s => !navCopies().includes(s));
  const nav = {
    sources: [], // the other board files (and boards in this browser), as gsSources reads them
    need: [], // recent files that need permission before they can be read
    index: null, // BoardIndex.build of the open board and the others
    whose: null, // which open board the other sources were read for
    timer: 0, loading: null
  };
  const navStore = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || '[]'); localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } return []; };
  const navShown = () => !document.body.classList.contains('no-nav');
  // Projects are remembered by card id: ids are unique across files, and stay when a file is renamed or moved.
  const navPinned = () => navStore(NAV_PIN);
  function navTogglePin(id) {
    const pins = navPinned();
    navStore(NAV_PIN, pins.includes(id) ? pins.filter(x => x !== id) : [...pins, id]);
    navRender();
  }
  function navRemember(id) { navStore(NAV_RECENT, [id, ...navStore(NAV_RECENT).filter(x => x !== id)].slice(0, 8)); }

  // ---------- reading ----------
  // The open board is read again after every change (cheap); the other files when the open board changes,
  // when the pane is shown and when the window comes back into focus (files may have changed elsewhere).
  const navWanted = () => navShown() || (typeof mwIsOpen === 'function' && mwIsOpen()); // the pane or Tasks shows the index
  function navRefresh() {
    if (!navWanted()) return;
    clearTimeout(nav.timer);
    nav.timer = setTimeout(() => {
      const whose = (S.current || '') + '|' + (S.hasFile ? S.fileName : '') + '|' + docTitle();
      if (whose !== nav.whose) navLoad(); else navBuild();
    }, 200);
  }
  async function navLoad() {
    nav.whose = (S.current || '') + '|' + (S.hasFile ? S.fileName : '') + '|' + docTitle();
    const run = nav.loading = (async () => {
      let got = { sources: [], need: [] };
      try { got = await gsSources(true); } catch { /* the open board only */ }
      if (run !== nav.loading) return; // a newer read started meanwhile
      nav.sources = got.sources.filter(s => s.kind !== 'open'); nav.need = got.need;
      navBuild();
    })();
    navBuild(); // the open board at once; the others when read
    await run;
  }
  const navOpenSource = () => ({ key: 'open', name: docTitle(), kind: 'open', doc, open: async () => true });
  function navBuild() {
    nav.index = X.build([navOpenSource(), ...navIndexed()]);
    navRender();
    if (typeof mwRender === 'function') mwRender();
    if (typeof kb !== 'undefined' && kb && kb.stack.length === 1) kbRender(); // ⌘K lists projects from the index
  }
  async function navAllow() {
    for (const f of nav.need) { try { await f.handle.requestPermission({ mode: 'read' }); } catch { /* declined */ } }
    await navLoad();
  }

  // ---------- opening ----------
  async function navOpen(p) {
    navRemember(p.id);
    if (!(await navReach(p))) return;
    if (M.boardKey(doc.board) !== M.boardKey(p.id)) goToBoard(p.id);
    navRender();
  }
  // Opens the board file a project is in (when it is not the open one); false if it can't be.
  async function navReach(p) {
    if (p.src !== 'open') {
      const src = nav.sources.find(s => s.key === p.src);
      if (!src) { toast('That board file cannot be read now.'); return false; }
      await src.open();
      if (!M.card(doc, p.id)) { toast('That project is no longer in its board file.'); return false; }
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    return !!M.card(doc, p.id);
  }
  // The project you are in: the open board's card if it is a project, else the nearest project above it.
  function navHere() {
    const b = doc.board && M.card(doc, doc.board);
    const p = b && (T.isProject(b) ? b : T.projectOf(doc, b.id));
    return p ? 'open|' + p.id : null;
  }

  // ---------- drawing ----------
  const NAV_STATUS = { 'On track': 'ok', 'At risk': 'risk', Late: 'late', 'On hold': 'hold' };
  function navRow(p, { sub = false } = {}) {
    const pinned = navPinned().includes(p.id), here = navHere() === p.key;
    const parent = p.parent && nav.index.projects.find(x => x.key === p.parent);
    const tip = [p.title, p.code, p.stage, p.status, p.leader.join(', '), p.todos ? p.done + ' of ' + p.todos + ' todos done' : '', p.late ? p.late + ' late' : '', p.src === 'open' ? '' : 'in ' + p.srcName].filter(Boolean).join(' · ');
    return h('div', { class: 'nav-it nav-proj' + (here ? ' on' : '') + (sub ? ' sub' : ''), role: 'button', tabindex: 0, title: tip, 'data-project': p.key,
      onclick: e => { if (!e.target.closest('.nav-pin')) navOpen(p); },
      onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); navOpen(p); } else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); navProjectMenu(p, r.left + 20, r.bottom); } },
      oncontextmenu: e => { e.preventDefault(); navProjectMenu(p, e.clientX, e.clientY); } },
    h('span', { class: 'nav-dot ' + (NAV_STATUS[p.status] || 'none'), 'aria-hidden': 'true' }),
    h('span', { class: 'nav-name' }, p.title, parent ? h('span', { class: 'nav-in' }, ' · ' + parent.title) : null),
    p.late ? h('span', { class: 'nav-late', title: p.late + ' late item' + (p.late > 1 ? 's' : '') }, String(p.late)) : null,
    h('button', { class: 'nav-pin' + (pinned ? ' pinned' : ''), title: pinned ? 'Unpin' : 'Pin to the top', 'aria-label': pinned ? 'Unpin ' + p.title : 'Pin ' + p.title, 'aria-pressed': String(pinned),
      onclick: () => navTogglePin(p.id) }, pinned ? '★' : '☆'));
  }
  function navBoardRow(s, tip, { sub = false } = {}) {
    const open = s.kind === 'open';
    return h('div', { class: 'nav-it nav-file' + (open ? ' on' : '') + (sub ? ' sub' : '') + (s.kind === 'browser' && S.canWrite ? ' copy' : ''), role: open ? null : 'button', tabindex: 0, title: tip, 'data-board': s.key,
      onclick: open ? null : () => s.open(),
      onkeydown: e => { if (!open && e.key === 'Enter') s.open(); else if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); navBoardMenu(s, r.left + 20, r.bottom); } },
      oncontextmenu: e => { e.preventDefault(); navBoardMenu(s, e.clientX, e.clientY); } },
    h('span', { class: 'nav-ico' }, s.kind === 'file' ? '▤' : '▦'), h('span', { class: 'nav-name' }, s.name));
  }
  const navHead = (label, extra) => h('div', { class: 'nav-gh' }, h('span', {}, label), extra || null);
  function navRender() {
    const box = $('nav');
    if (!box || !navShown() || !nav.index) return;
    const parts = [];
    const all = nav.index.projects;
    {
      // Tasks, with how many of your items are overdue or due today.
      const names = S.yourNames();
      const g = names.length ? X.myWork(nav.index, names) : null, urgent = g ? g.overdue.length + g.today.length : 0;
      parts.push(h('div', { class: 'nav-it nav-mywork', role: 'button', tabindex: 0, title: 'Tasks across the boards (the count: yours overdue or due today)', onclick: () => openMyWork(),
        onkeydown: e => { if (e.key === 'Enter') openMyWork(); } },
        h('span', { class: 'nav-ico' }, '✓'), h('span', { class: 'nav-name' }, 'Tasks'),
        g && g.overdue.length ? h('span', { class: 'nav-late', title: g.overdue.length + ' overdue' }, String(g.overdue.length)) : urgent ? h('span', { class: 'nav-count', title: 'Today' }, String(urgent)) : null));
      parts.push(h('div', { class: 'nav-it nav-plan', role: 'button', tabindex: 0, title: 'Plan and workload: hours per stage, role and month for the projects of this file', onclick: () => openPlan(),
        onkeydown: e => { if (e.key === 'Enter') openPlan(); } }, h('span', { class: 'nav-ico' }, '▤'), h('span', { class: 'nav-name' }, 'Plan and workload')));
      const byId = new Map(all.map(p => [p.id, p]));
      const pins = navPinned().map(id => byId.get(id)).filter(Boolean);
      if (pins.length) parts.push(navHead('Pinned'), ...pins.map(p => navRow(p)));
      const recent = navStore(NAV_RECENT).map(id => byId.get(id)).filter(p => p && !pins.includes(p)).slice(0, 5);
      if (recent.length) parts.push(navHead('Recent'), ...recent.map(p => navRow(p)));
      parts.push(navHead('All projects', h('span', { class: 'nav-count' }, String(all.length))));
      if (!all.length) parts.push(h('p', { class: 'nav-empty' }, 'No projects yet. To make one, right-click a card → Make it a project, or set its Kind to Project in the Card tab.'));
      const shut = new Set(navStore(NAV_SHUT));
      const order = M.prop(doc, T.PID.stage)?.values?.length ? M.prop(doc, T.PID.stage).values : T.STAGES;
      for (const g of X.byStage(all, order)) {
        const key = g.stage || '-', open = !shut.has(key);
        parts.push(h('div', { class: 'nav-stage', role: 'button', tabindex: 0, 'aria-expanded': String(open),
          onclick: () => { navStore(NAV_SHUT, open ? [...shut, key] : [...shut].filter(x => x !== key)); navRender(); } },
        h('span', { class: 'nav-chev' }, open ? '▾' : '▸'), g.stage || 'No stage', h('span', { class: 'nav-count' }, String(g.projects.length))));
        if (open) parts.push(...g.projects.map(p => navRow(p, { sub: true })));
      }
    }
    if (nav.need.length) parts.push(h('div', { class: 'nav-need' },
      h('span', {}, nav.need.length === 1 ? '1 recent file is not read yet.' : nav.need.length + ' recent files are not read yet.'),
      h('button', { class: 'link small', title: 'The browser asks once before the app may read them', onclick: navAllow }, 'Allow')));
    // The board files: the open one and the others read; then (working with files) the browser's recovery copies, folded.
    const copies = navCopies(), openTip = S.canWrite && !S.hasFile ? 'The open board — not in a file yet: only a recovery copy in this browser (≡ → Save as…)' : 'The open board';
    parts.push(navHead('Boards'),
      navBoardRow({ key: 'open', name: docTitle(), kind: 'open' }, openTip),
      ...navIndexed().map(s => navBoardRow(s, (s.kind === 'file' ? 'A recent file' : 'Kept in this browser') + ' — click to open, right-click for more')));
    if (copies.length) {
      const shut = !navStore(NAV_SHUT).includes('copies:open');
      parts.push(h('div', { class: 'nav-stage nav-copies', role: 'button', tabindex: 0, 'aria-expanded': String(!shut),
        title: 'Copies this browser keeps of boards that are not (or no longer) in a file you opened lately — for example from before a board was saved to a file. They are not board files.',
        onclick: () => { const all = navStore(NAV_SHUT); navStore(NAV_SHUT, shut ? [...all, 'copies:open'] : all.filter(x => x !== 'copies:open')); navRender(); } },
      h('span', { class: 'nav-chev' }, shut ? '▸' : '▾'), 'Recovery copies (this browser)', h('span', { class: 'nav-count' }, String(copies.length))));
      if (!shut) parts.push(...copies.map(s => navBoardRow(s, 'Not a file: a copy kept in this browser — click to open it, right-click to save it as a file or delete it', { sub: true })));
    }
    const scroll = box.scrollTop;
    box.replaceChildren(...parts);
    box.scrollTop = scroll;
  }
  // ---------- right-click menus ----------
  const navCopy = (t, what) => { navigator.clipboard?.writeText(t).then(() => toast('Copied ' + what + '.'), () => toast('The browser did not allow copying.')); };
  const navProjectMenu = (p, x, y) => showMenu(x, y, navProjectItems(p));
  // What can be done with a project (its right-click menu here, and Tab on it in ⌘K).
  function navProjectItems(p) {
    const pinned = navPinned().includes(p.id), recent = navStore(NAV_RECENT).includes(p.id), here = p.src === 'open';
    return [
      { label: 'Open', action: () => navOpen(p) },
      { label: 'Show its card', title: 'The project card, selected, on the board it is on', action: async () => { if (await navReach(p)) kbGoToCard(p.id); } },
      ...(p.src !== 'open' ? [{ label: 'Open its board file', action: async () => { const s = nav.sources.find(x => x.key === p.src); if (s) await s.open(); else toast('That board file cannot be read now.'); } }] : []),
      '-',
      { label: pinned ? 'Unpin' : 'Pin to the top', action: () => navTogglePin(p.id) },
      ...(recent ? [{ label: 'Remove from Recent', action: () => { navStore(NAV_RECENT, navStore(NAV_RECENT).filter(x => x !== p.id)); navRender(); } }] : []),
      '-',
      ...(here && !readOnly ? [{ label: 'Rename…', action: async () => {
        const name = (await ask('Rename the project', p.title))?.trim();
        if (name && name !== p.title) change(d => M.setValue(d, p.id, d.properties[0].id, name));
      } }] : []),
      { label: 'Copy name', action: () => navCopy(p.title, 'the name') },
      ...(p.code ? [{ label: 'Copy code', action: () => navCopy(p.code, 'the code') }] : []),
      ...(here ? [{ label: 'Copy link', title: 'A [[link]] to paste in notes', action: () => navCopy(BA.linkFor(doc, p.id), 'a link to it') }] : []),
      ...(here ? ['-', { label: 'Project details…', title: 'Its Card tab: Stage, Status, Leader, dates', action: () => { kbGoToCard(p.id, { pane: true }); } }] : [])
    ];
  }
  // The index for ⌘K: read now when nothing showed it yet (the pane hidden, Tasks closed); ⌘K redraws when done.
  // (The open board is read again here, cheaply; the other files when the open board changed. No redraw from
  // here: navBuild redraws ⌘K, which calls this.)
  function navEnsure() {
    if (!navWanted() && nav.whose !== (S.current || '') + '|' + (S.hasFile ? S.fileName : '') + '|' + docTitle()) { navLoad(); return nav.index; }
    if (!navWanted() || !nav.index) nav.index = X.build([navOpenSource(), ...navIndexed()]);
    return nav.index;
  }
  // A board becomes a project: its main board goes inside a new project card named after the board, so the
  // project opens on the same cards, views and places. One undo step.
  function navMakeProject() {
    return { label: 'Make it a project', title: 'Puts this board’s cards inside a new project named after the board (Undo reverts it)', action: () => {
      const name = docTitle() || 'Project';
      let p;
      change(d => { p = M.wrapMainBoard(d, { [d.properties[0].id]: name }); T.setKind(d, [p.id], 'project'); });
      if (!p) return;
      goToBoard(p.id);
      navRemember(p.id); navBuild();
      toast('“' + name + '” is a project now: its cards are inside it. Undo reverts it.');
    } };
  }
  function navBoardMenu(s, x, y) {
    const open = s.kind === 'open', copy = s.kind === 'browser', id = copy ? s.key.slice(8) : null;
    const items = [];
    if (open) {
      items.push({ label: S.hasFile ? 'Save as…' : 'Save as a file…', action: () => saveFile(true) });
      if (!S.canWrite) items.push({ label: 'Rename…', action: renameBoard });
      items.push({ label: 'Restore an earlier version…', action: restoreDialog });
      if (S.hasFile) items.push({ label: 'Copy file name', action: () => navCopy(S.fileName, 'the file name') });
      items.push('-', navMakeProject());
      if (!S.canWrite) items.push('-', { label: 'Remove from this browser…', danger: true, action: removeBoard });
    } else {
      items.push({ label: 'Open', action: () => s.open() });
      items.push({ label: 'Make it a project', title: 'Opens it, then puts its main board inside a new project', action: async () => { const was = boardApp.doc; await s.open(); if (boardApp.doc !== was) navMakeProject().action(); } });
      if (copy && S.canWrite) items.push({ label: 'Save as a file…', title: 'Opens it, then saves it as a board file', action: async () => { await s.open(); await saveFile(true); navLoad(); } });
      if (s.kind === 'file') items.push({ label: 'Copy file name', action: () => navCopy(s.name, 'the file name') },
        '-', { label: 'Remove from the recent list', title: 'The file itself is not touched', action: async () => { await S.forgetRecent(s.key.slice(5)); navLoad(); } });
      if (copy) items.push('-', { label: S.canWrite ? 'Delete this copy from the browser…' : 'Remove from this browser…', danger: true, action: async () => {
        if (await choose('Delete “' + s.name + '” from this browser?', (S.canWrite ? 'It is a copy kept by this browser, not a board file. ' : '') + 'Its cards and earlier versions are deleted from the browser; board files are not touched. This cannot be undone.', ['Delete']) !== 'Delete') return;
        await S.deleteBoard(id); toast('Deleted “' + s.name + '” from this browser.'); navLoad();
      } });
    }
    showMenu(x, y, items);
  }

  // ---------- showing and hiding ----------
  function setNav(on) {
    document.body.classList.toggle('no-nav', !on);
    try { localStorage.setItem('board.nav', on ? 'on' : 'off'); } catch { /* private mode */ }
    $('navBtn')?.setAttribute('aria-pressed', String(on));
    if (on) { nav.whose = null; navRefresh(); }
    requestAnimationFrame(() => { if (fitting) zoomFit(); });
  }
  (() => {
    let on = true;
    try { on = localStorage.getItem('board.nav') !== 'off'; } catch { /* private mode */ }
    document.body.classList.toggle('no-nav', !on);
    $('navBtn')?.setAttribute('aria-pressed', String(on));
    if ($('navBtn')) $('navBtn').onclick = () => setNav(!navShown());
    document.addEventListener('keydown', e => {
      const mod = isMac ? e.metaKey : e.ctrlKey;
      if (!mod || e.altKey || dialog.open) return;
      if (e.code === 'Period' && e.shiftKey) { e.preventDefault(); e.stopPropagation(); setNav(!navShown()); }
    }, true);
    window.addEventListener('focus', () => { if (navShown()) { nav.whose = null; navRefresh(); } });
  })();

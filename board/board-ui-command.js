'use strict';
// Board UI, command bar (⌘K / Ctrl+K): type a few letters to jump to a card anywhere in this file (on any
// board inside it), a to-do or a line in notes, a view, or a command. Enter opens the result; ⌘/Ctrl+Enter
// opens a card in the side panel; Tab (or →) lists what can be done with it: a card's actions are its
// right-click menu, plus Set value ›. With cards selected, the first row acts on all of them. ">" lists
// commands only. Shares the top-level names of the other UI parts (see index.html).
  const KB_MAX = { project: 5, card: 8, todo: 5, note: 4, view: 4, cmd: 5, recent: 6 };
  let kb = null; // the open bar: { back, box, input, crumbs, list, foot, stack, rows, at }

  // ---------- recently selected cards (this browser) ----------
  const kbRecent = (() => { try { const a = JSON.parse(localStorage.getItem('board.recentCards') || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } })();
  function noteRecentCard(id) {
    const i = kbRecent.indexOf(id);
    if (i === 0) return;
    if (i > 0) kbRecent.splice(i, 1);
    kbRecent.unshift(id);
    if (kbRecent.length > 40) kbRecent.length = 40;
    try { localStorage.setItem('board.recentCards', JSON.stringify(kbRecent)); } catch { /* private mode */ }
  }

  // ---------- matching ----------
  // Lower case without accents, one character for one (so a match can be marked in the original text);
  // Turkish ı/İ match i, ş s, ç c, ğ g, ö o, ü u.
  function kbFold(s) {
    s = String(s ?? '');
    let out = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      let f = ch === 'İ' || ch === 'I' ? 'i' : ch.toLowerCase();
      if (f === 'ı') f = 'i';
      out += (f.normalize('NFD')[0] || ' ');
    }
    return out;
  }
  // The text with the first match of q marked.
  function kbMark(text, q) {
    text = String(text ?? '');
    const i = q ? kbFold(text).indexOf(kbFold(q)) : -1;
    if (i < 0) return [text];
    return [text.slice(0, i), h('mark', {}, text.slice(i, i + q.length)), text.slice(i + q.length)];
  }
  // A short piece of text around the match, on one line.
  function kbSnippet(text, q) {
    const flat = String(text).replace(/\s+/g, ' ').trim(), i = kbFold(flat).indexOf(kbFold(q));
    if (i < 0) return flat.slice(0, 80);
    const a = Math.max(0, i - 32), b = Math.min(flat.length, i + q.length + 48);
    return (a ? '…' : '') + flat.slice(a, b) + (b < flat.length ? '…' : '');
  }
  const kbTitle = c => String(c.values[doc.properties[0].id] || 'Untitled').split('\n')[0];
  function kbValueText(p, v) {
    if (M.isEmpty(v)) return '';
    if (Array.isArray(v)) return v.join(', ');
    try { return Q.display(p, v); } catch { return String(v); }
  }
  // Where a card lives: its board's path ("Main board" when it is on the main board).
  const kbWhere = c => { const path = M.pathOf(doc, c.parent || null).map(kbTitle); return path.length ? path.join(' › ') : 'Main board'; };
  const kbOnThisBoard = id => M.boardCards(doc).some(c => c.id === id);

  // ---------- going to a card ----------
  const kbPieceKey = id => [...layout.cards.entries()].find(([k, r]) => (r.card || k) === id)?.[0];
  // Opens the card's board if needed, selects the card and centres it (or says why it cannot be seen).
  function kbGoToCard(id, { pane = false, notesAt = null } = {}) {
    const c = M.card(doc, id);
    if (!c) return;
    if (!kbOnThisBoard(id)) goToBoard(c.parent || null);
    selected = new Set([id]); clearArrowSel();
    renderSelection();
    if (pane || notesAt !== null) openInPane(id, { notes: notesAt !== null });
    else renderPane();
    if (notesAt !== null) kbCaretAt(notesAt);
    const key = kbPieceKey(id);
    if (key) revealCard(key);
    else toast('“' + kbTitle(c) + '” is hidden in this view (by the filter, Hide or hidden columns). It is selected and shown in the side panel.');
  }
  // Puts the caret in the open notes at character `pos`.
  function kbCaretAt(pos) {
    requestAnimationFrame(() => {
      const ta = $('paneBody').querySelector('.notes-host textarea');
      if (!ta) return;
      ta.focus(); ta.setSelectionRange(pos, pos);
      // Brings the line into view: measured with the text before the caret.
      const lines = ta.value.slice(0, pos).split('\n').length;
      ta.scrollTop = Math.max(0, (lines - 3) * parseFloat(getComputedStyle(ta).lineHeight || '20'));
    });
  }
  // The board's own notes (no card), at character `pos`.
  function kbBoardNotes(pos) {
    selected.clear(); clearArrowSel(); renderSelection();
    if (document.body.classList.contains('no-pane')) togglePane();
    setPaneTab('notes');
    $('paneBody').querySelector('.notes-host')?.edit?.();
    kbCaretAt(pos);
  }
  const kbLineStart = (text, line) => String(text).replace(/\r\n?/g, '\n').split('\n').slice(0, line).reduce((n, l) => n + l.length + 1, 0);

  // ---------- actions ----------
  // A card's actions (or the selected cards'): open, Set value ›, then its right-click menu.
  function kbCardActions(ids) {
    if (ids.length === 1 && !kbOnThisBoard(ids[0])) kbGoToCard(ids[0]);
    selected = new Set(ids); clearArrowSel(); renderSelection(); renderPane();
    const one = ids.length === 1, key = kbPieceKey(ids[0]), r = key ? layout.cards.get(key) : null;
    const el = key ? canvas.querySelector(`.card[data-id="${CSS.escape(ids[0])}"]`) : null;
    const er = el?.getBoundingClientRect(), bar = kb?.box.getBoundingClientRect();
    const x = er ? er.right + 4 : (bar?.left ?? 200), y = er ? er.top : (bar?.top ?? 120);
    const point = r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null, box = point ? L.boxAt(layout, point.x, point.y) : null;
    // Move to / Copy to / Link into list their places right here, as a level of the bar.
    const PLACE = { 'Move to': 'move', 'Copy to': 'copy', 'Link into': 'link' };
    const menuItems = cardMenuItems(x, y, box, point).filter(it => it === '-' || !/^Add card here/.test(it.label))
      .map(it => PLACE[it.label] ? { label: it.label, sub: placeItems(PLACE[it.label]) } : it);
    return kbTidy([
      ...(one ? [{ label: 'Open in side panel', sc: (isMac ? '⌘' : 'Ctrl+') + '↵', action: () => kbGoToCard(ids[0], { pane: true }) },
        { label: 'Open notes', action: () => { const c = M.card(doc, ids[0]); kbGoToCard(ids[0], { notesAt: (c?.notes || '').length }); } }] : []),
      { label: 'Set value', sub: kbSetValueItems(ids) },
      '-',
      ...menuItems
    ]);
  }
  // Drops separators at the ends and doubled ones.
  const kbTidy = items => items.filter((it, i, a) => it !== '-' || (i > 0 && i < a.length - 1 && a[i - 1] !== '-'));
  // Set value › Property › value, for the properties that have a list of values (and Yes/No ones); others
  // ask for the value. Dates are set in the side panel, with the calendar.
  function kbSetValueItems(ids) {
    const cards = ids.map(id => M.card(doc, id)).filter(Boolean), anyTodo = cards.some(T.isTodo);
    const commit = (p, raw) => p.id === T.ID.status
      ? changeStatus(ids, doc => { for (const id of ids) T.isTodo(M.card(doc, id)) ? T.setStatus(doc, id, raw) : M.setValue(doc, id, p.id, raw); })
      : change(doc => { for (const id of ids) M.setValue(doc, id, p.id, raw); });
    const same = p => { const v = cards.map(c => JSON.stringify(c.values[p.id] ?? '')); return v.every(x => x === v[0]) ? cards[0]?.values[p.id] : undefined; };
    const out = [];
    for (const p of doc.properties.slice(1)) {
      if (p.type === 'date' || p.type === 'level') continue;
      if (p.id === T.ID.status && !anyTodo) continue;
      if (T.BUILTIN.some(b => b.id === p.id) && !anyTodo) continue;
      const cur = same(p);
      if (p.type === 'checkbox') out.push({ label: p.name, sub: [true, false].map(v => ({ label: v ? 'Yes' : 'No', sc: cur === v ? '✓' : '', action: () => commit(p, v) })) });
      else if (p.type === 'tags' && p.values.length) out.push({ label: p.name, sub: p.values.map(v => {
        const all = cards.every(c => (c.values[p.id] || []).includes(v));
        return { label: (all ? 'Remove ' : 'Add ') + v, sc: all ? '✓' : '', action: () => change(doc => { for (const id of ids) { const c = M.card(doc, id), now = c.values[p.id] || []; M.setValue(doc, id, p.id, all ? now.filter(x => x !== v) : [...new Set([...now, v])]); } }) };
      }) });
      else if (p.type === 'text' && p.values.length) out.push({ label: p.name, sub: [
        ...p.values.map(v => ({ label: Q.label(p, v), sc: cur === v ? '✓' : '', action: () => commit(p, v) })),
        ...(p.id === T.ID.status ? [] : ['-', { label: 'Clear', disabled: cards.every(c => M.isEmpty(c.values[p.id])), action: () => commit(p, '') }])
      ] });
      else if (p.type === 'text' || p.type === 'number') out.push({ label: p.name + '…', action: async () => {
        const v = await ask(p.name + (ids.length > 1 ? ' for ' + ids.length + ' cards' : ''), cur === undefined || M.isEmpty(cur) ? '' : String(cur));
        if (v !== null) commit(p, v);
      } });
    }
    return out.length ? out : [{ status: 'No values to set here.' }];
  }
  function kbToggleTodo(id, line) {
    change(doc => { const o = id ? M.card(doc, id) : doc; if (o) o.notes = BoardNotes.toggleTask(o.notes, line); });
  }
  function kbViewActions(x) {
    const v = view();
    if (x.id !== v.id) return [{ label: 'Switch to it', action: () => change(doc => { doc.activeView = x.id; }) }];
    const modified = M.isModified(v);
    return [
      { label: 'Save changes', disabled: !modified, action: () => setView(y => M.saveView(doc, y)) },
      { label: 'Undo changes', disabled: !modified, action: () => setView(y => M.revertView(y)) },
      { label: 'Rename…', action: async () => { const n = await ask('Rename view', v.name); if (n) change(doc => M.renameView(doc, v.id, n)); } }
    ];
  }
  // Commands: the common ones, then ≡'s items.
  function kbCommands() {
    const f = view().filter;
    const own = [
      { label: 'New card', sc: modKey('I'), action: addCard },
      { label: 'Undo', sc: modKey('Z'), action: undo },
      { label: 'Redo', sc: (isMac ? '⇧⌘' : 'Ctrl+') + (isMac ? 'Z' : 'Y'), action: redo },
      { label: 'Select all cards', sc: modKey('A'), action: selectAll },
      { label: 'Search this board', sc: modKey('F'), action: openSearch },
      { label: 'Tasks', title: 'Tasks across the boards: yours, a person’s or all', action: () => openMyWork() },
      { label: 'Plan and workload', title: 'Hours per stage, role and month for the projects of this file, and everyone’s load', action: () => openPlan() },
      { label: 'Projects settings…', title: 'Settings → Projects: people, roles and hour templates', action: () => settingsDialog('portfolio') },
      { label: 'Filter cards…', action: () => $('filterBtn').click() },
      { label: f.hideInactive ? 'Show inactive cards' : 'Hide inactive cards', sc: 'Alt+⇧D', action: () => toggleFilter('hideInactive') },
      { label: f.hideRepeating ? 'Show repeating tasks' : 'Hide repeating tasks', sc: 'Alt+⇧R', action: () => toggleFilter('hideRepeating') },
      { label: 'Swap columns and rows', sc: modKey('\\'), action: swapAxes },
      { label: 'Fit the board to the window', sc: modKey('0'), action: zoomWhole },
      { label: document.body.classList.contains('no-pane') ? 'Show the side panel' : 'Hide the side panel', sc: modKey('.'), action: togglePane },
      ...(doc.board ? [{ label: 'Go up to the board outside', sc: (isMac ? '⌘' : 'Ctrl+') + '↑', action: goUp }, { label: 'Go to the main board', action: () => goToBoard(null) }] : []),
      // Pages of Settings and Help, found by name (≡ has Settings… and Help).
      { label: 'Board settings…', title: 'Settings → Properties', action: () => settingsDialog('props') },
      { label: 'Arrow types…', title: 'Settings → Arrow types', action: () => settingsDialog('arrows') },
      { label: 'Templates…', title: 'Settings → Templates', action: () => settingsDialog('templates') },
      { label: 'Keyboard shortcuts', sc: '?', action: () => helpDialog('keys') },
      { label: 'Editor shortcuts and formatting', action: () => helpDialog('editor') },
      { label: 'Switch view', sc: '›', sub: M.viewsFor(doc, S.yourNames()).map(x => ({ label: x.name, sc: x.id === view().id ? '✓' : '', action: () => change(doc => { doc.activeView = x.id; }) })) }
    ];
    const fromMenu = appMenuItems(undefined, true).filter(it => it !== '-' && it.status === undefined && !/^Search (and commands|all boards)/.test(it.label));
    return [...own, ...fromMenu];
  }

  // ---------- results ----------
  // A row: { group, icon, label, mark, sub, right, run(mod), actions() | null, disabled }
  function kbCardRow(c, q, why) {
    const todo = T.isTodo(c);
    return {
      group: 'Cards', icon: todo ? '☐' : '▭', label: kbTitle(c), mark: q,
      sub: [kbWhere(c), why].filter(Boolean).join(' · '),
      right: todo ? T.statusOf(c) : '',
      run: mod => kbGoToCard(c.id, { pane: mod }),
      actions: () => kbCardActions([c.id])
    };
  }
  // Projects, from every board file the app may read (the left pane's index): Enter opens one, Tab its menu.
  function kbProjectRow(p, q) {
    return { group: 'Projects', icon: '▣', label: p.title, mark: q,
      sub: [p.code, p.stage, p.status, p.src === 'open' ? '' : 'in ' + p.srcName].filter(Boolean).join(' · '), markSub: q,
      right: p.late ? p.late + ' late' : '', run: () => navOpen(p), actions: () => navProjectItems(p) };
  }
  function kbProjectRows(q, max) {
    const all = navEnsure().projects;
    const hits = q ? BoardIndex.findProjects(all, q) : [...all].sort((a, b) => a.title.localeCompare(b.title));
    const rows = hits.slice(0, max).map(p => kbProjectRow(p, q));
    if (hits.length > max) rows.push({ group: 'Projects', status: (hits.length - max) + ' more projects: type more, or @ to list projects only' });
    return rows;
  }
  function kbRootRows(raw) {
    const text = raw.trim();
    if (text.startsWith('>')) {
      const q = text.slice(1).trim();
      return kbCommandRows(q, 40);
    }
    // "@": projects only.
    if (text.startsWith('@')) {
      const rows = kbProjectRows(text.slice(1).trim(), 40);
      return rows.length ? rows : [{ group: 'Projects', status: navEnsure().projects.length ? 'No project matches.' : 'No projects yet: right-click a card → Make it a project.' }];
    }
    if (!text) {
      const rows = [];
      if (selected.size) {
        const ids = [...selected].filter(id => M.card(doc, id));
        if (ids.length) rows.push({ group: 'Selected', icon: '☰', label: ids.length === 1 ? 'With “' + kbTitle(M.card(doc, ids[0])) + '”' : 'With ' + ids.length + ' selected cards', sub: 'Set values, move, copy, duplicate, delete…', hasSub: true, run: () => kbPush(ids.length === 1 ? kbTitle(M.card(doc, ids[0])) : ids.length + ' cards', kbCardActions(ids)), actions: () => kbCardActions(ids) });
      }
      for (const id of kbRecent) {
        const c = M.card(doc, id);
        if (!c || rows.filter(r => r.group === 'Recent').length >= KB_MAX.recent) continue;
        rows.push({ ...kbCardRow(c, ''), group: 'Recent' });
      }
      // Pinned projects (the left pane's).
      const pins = navPinned(), byId = new Map(navEnsure().projects.map(p => [p.id, p]));
      for (const id of pins.slice(0, 5)) if (byId.get(id)) rows.push(kbProjectRow(byId.get(id), ''));
      if (doc.views.length > 1) for (const x of M.viewsFor(doc, S.yourNames())) rows.push(kbViewRow(x, ''));
      rows.push(...kbCommandRows('', 0, ['New card', 'Search this board', 'Filter cards…', 'Board settings…', 'Keyboard shortcuts']));
      return rows;
    }
    const q = text, fq = kbFold(q), rows = [...kbProjectRows(q, KB_MAX.project)];
    // Cards: by title, then by a value (an exact value first: project and MOC numbers).
    const scored = [], asProject = new Set(rows.filter(r => r.group === 'Projects' && r.label).map(r => r.label));
    for (const c of doc.cards) {
      if (T.isProject(c) && asProject.has(kbTitle(c))) continue; // listed under Projects
      const t = kbFold(kbTitle(c));
      let s = 0, why = '';
      if (t === fq) s = 120; else if (t.startsWith(fq)) s = 100; else if ((' ' + t).includes(' ' + fq)) s = 90; else if (t.includes(fq)) s = 80;
      for (const p of doc.properties.slice(1)) {
        const vt = kbValueText(p, c.values[p.id]);
        if (!vt) continue;
        const fv = kbFold(vt);
        const vs = fv === fq ? 110 : fv.includes(fq) ? 60 : 0;
        if (vs > s) { s = vs; why = p.name + ': ' + vt; }
      }
      if (s) scored.push({ c, s: s + (kbOnThisBoard(c.id) ? 3 : 0) + (kbRecent.includes(c.id) ? 2 : 0), why });
    }
    scored.sort((a, b) => b.s - a.s || kbTitle(a.c).localeCompare(kbTitle(b.c)));
    for (const { c, why } of scored.slice(0, KB_MAX.card)) rows.push({ ...kbCardRow(c, q, why), markSub: why ? q : '' });
    if (scored.length > KB_MAX.card) rows.push({ group: 'Cards', status: (scored.length - KB_MAX.card) + ' more cards match: type more to narrow it down' });
    // To-dos and lines in notes (the board's own notes too).
    const owners = [...doc.cards.map(c => ({ id: c.id, notes: c.notes, name: kbTitle(c), where: kbWhere(c) })), { id: null, notes: doc.notes || '', name: 'Board notes', where: 'Main board' }];
    let todos = 0, notes = 0;
    for (const o of owners) {
      if (!o.notes || !kbFold(o.notes).includes(fq)) continue;
      let noted = false;
      BoardNotes.parse(o.notes).forEach((ln, i) => {
        const txt = ln.spans.map(s => s.t).join('');
        if (!kbFold(txt).includes(fq)) return;
        if (ln.kind === 'task') {
          if (todos++ >= KB_MAX.todo) return;
          rows.push({ group: 'To-dos', icon: ln.checked ? '☑' : '☐', label: txt, mark: q, sub: 'in ' + o.name + (o.id ? ' · ' + o.where : ''), right: ln.checked ? 'done' : '',
            run: () => o.id ? kbGoToCard(o.id, { notesAt: kbLineStart(o.notes, i) }) : kbBoardNotes(kbLineStart(o.notes, i)),
            actions: () => [
              { label: ln.checked ? 'Untick' : 'Tick', action: () => kbToggleTodo(o.id, i) },
              { label: 'Open the notes at this line', action: () => o.id ? kbGoToCard(o.id, { notesAt: kbLineStart(o.notes, i) }) : kbBoardNotes(kbLineStart(o.notes, i)) },
              ...(o.id ? [{ label: 'Go to the card', action: () => kbGoToCard(o.id) }] : [])
            ] });
        } else if (!noted) {
          noted = true;
          if (notes++ >= KB_MAX.note) return;
          const pos = kbLineStart(o.notes, i);
          rows.push({ group: 'In notes', icon: '✎', label: o.name, sub: kbSnippet(txt, q), markSub: q, right: '',
            run: () => o.id ? kbGoToCard(o.id, { notesAt: pos }) : kbBoardNotes(pos),
            actions: () => [
              { label: 'Open the notes here', action: () => o.id ? kbGoToCard(o.id, { notesAt: pos }) : kbBoardNotes(pos) },
              ...(o.id ? [{ label: 'Go to the card', action: () => kbGoToCard(o.id) }] : [])
            ] });
        }
      });
    }
    for (const x of M.viewsFor(doc, S.yourNames())) if (kbFold(x.name).includes(fq) && rows.filter(r => r.group === 'Views').length < KB_MAX.view) rows.push(kbViewRow(x, q));
    rows.push(...kbCommandRows(q, KB_MAX.cmd));
    rows.push({ group: 'Search', icon: '⌕', label: 'Search all boards for “' + q + '”', sub: 'with filters, on the search page', right: (isMac ? '⇧⌘' : 'Ctrl+Shift+') + '↵', run: () => openSearchPage(q) });
    return rows;
  }
  function kbViewRow(x, q) {
    const cur = x.id === view().id;
    return { group: 'Views', icon: '◫', label: x.name, mark: q, sub: cur ? 'the view shown now' + (M.isModified(x) ? ' (changed)' : '') : 'view', right: cur ? '✓' : '',
      run: () => { if (!cur) change(doc => { doc.activeView = x.id; }); }, actions: () => kbViewActions(x) };
  }
  // Commands matching q (all of them when q is empty and max is 0 → only `pick`, in that order).
  function kbCommandRows(q, max, pick) {
    const all = kbCommands(), fq = kbFold(q);
    const list = pick ? pick.map(n => all.find(c => c.label === n)).filter(Boolean)
      : all.filter(c => typeof c.label === 'string' && kbFold(c.label).includes(fq)).slice(0, max || 40);
    return list.map(c => ({ group: pick ? 'Actions' : 'Commands', icon: '›', label: c.label, mark: q, sub: '', right: c.sub ? '' : (c.sc || ''), disabled: c.disabled, hasSub: !!c.sub,
      run: () => c.sub ? kbPush(c.label, c.sub) : kbRun(c.action), actions: c.sub ? () => c.sub : null }));
  }
  // Rows for a list of menu items (an action level), filtered by q.
  function kbItemRows(items, q) {
    const fq = kbFold(q), rows = [];
    let group = 0;
    for (const it of items) {
      if (it === '-') { group++; continue; }
      if (it.status !== undefined) { rows.push({ group: 'g' + group, status: it.status }); continue; }
      // A two-line label (menu-two: the title, then its column and row) shows its second line as the sub-text.
      const node = typeof it.label === 'string' ? null : it.label;
      const subText = node?.querySelector?.('.menu-sub')?.textContent || '';
      const text = node ? (node.classList?.contains('menu-two') ? node.firstChild.textContent : node.textContent || '') : it.label;
      if (fq && !kbFold(text + ' ' + subText).includes(fq)) continue;
      rows.push({ group: 'g' + group, icon: '', label: text, mark: q, sub: subText, right: it.sub ? '' : (it.sc && it.sc !== '›' ? it.sc : ''), disabled: it.disabled || (it.sub && !it.sub.length), hasSub: !!it.sub || it.sc === '›',
        run: () => it.sub ? kbPush(text, it.sub) : kbRun(it.action), actions: it.sub ? () => it.sub : null });
    }
    return rows;
  }

  // ---------- the bar ----------
  function openCommandBar() {
    if (kb) { kb.input.select(); return; }
    closeMenu(); closeFilterPop?.();
    const input = h('input', { class: 'kbar-input', type: 'text', placeholder: 'Search projects, cards, notes and views — @ projects only, > commands', 'aria-label': 'Search projects, cards, notes, views and commands', autocomplete: 'off', spellcheck: false, role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'kbarList' });
    const crumbs = h('span', { class: 'kbar-crumbs' });
    const list = h('div', { class: 'kbar-list', id: 'kbarList', role: 'listbox' });
    const foot = h('div', { class: 'kbar-foot' });
    const box = h('div', { class: 'kbar', role: 'dialog', 'aria-label': 'Search and commands' },
      h('div', { class: 'kbar-in' }, h('span', { class: 'kbar-glass', 'aria-hidden': 'true' }, '⌕'), crumbs, input, h('kbd', {}, 'esc')), list, foot);
    const back = h('div', { class: 'kbar-back', onpointerdown: e => { if (e.target === back) closeCommandBar(); } }, box);
    document.body.append(back);
    kb = { back, box, input, crumbs, list, foot, stack: [{ title: null, items: null, query: '' }], rows: [], at: 0 };
    input.addEventListener('input', () => { kb.at = 0; kbRender(); });
    input.addEventListener('keydown', kbKeys);
    kbRender();
    input.focus();
  }
  function closeCommandBar() {
    if (!kb) return;
    kb.back.remove();
    kb = null;
  }
  // Runs an action after the bar is closed (actions may open a menu, a dialog or the side panel).
  function kbRun(fn) { closeCommandBar(); if (fn) fn(); }
  function kbPush(title, items) {
    if (!kb) return;
    kb.stack[kb.stack.length - 1].query = kb.input.value;
    kb.stack.push({ title, items, query: '' });
    kb.input.value = ''; kb.at = 0;
    kbRender();
  }
  function kbPop() {
    if (!kb || kb.stack.length < 2) return false;
    kb.stack.pop();
    kb.input.value = kb.stack[kb.stack.length - 1].query || ''; kb.at = 0;
    kbRender();
    return true;
  }
  function kbRender() {
    const top = kb.stack[kb.stack.length - 1], q = kb.input.value;
    kb.rows = top.items ? kbItemRows(top.items, q) : kbRootRows(q);
    const pickable = kb.rows.map((r, i) => r.status === undefined && !r.disabled ? i : -1).filter(i => i >= 0);
    if (!pickable.includes(kb.at)) kb.at = pickable[0] ?? -1;
    kb.crumbs.replaceChildren(...kb.stack.slice(1).map(s => h('span', { class: 'kbar-crumb' }, s.title)));
    kb.input.placeholder = top.items ? 'Filter…' : 'Search projects, cards, notes and views — @ projects only, > commands';
    const nodes = [];
    let group = null;
    kb.rows.forEach((r, i) => {
      if (r.group !== group) {
        if (group !== null && /^g\d/.test(r.group)) nodes.push(h('hr'));
        group = r.group;
        if (!/^g\d/.test(group)) nodes.push(h('div', { class: 'kbar-gh' }, group));
      }
      if (r.status !== undefined) { nodes.push(h('div', { class: 'kbar-status' }, r.status)); return; }
      nodes.push(h('div', { class: 'kbar-it' + (i === kb.at ? ' on' : '') + (r.disabled ? ' disabled' : ''), role: 'option', 'aria-selected': String(i === kb.at), 'aria-disabled': r.disabled ? 'true' : null, id: 'kbar-' + i,
        onpointermove: () => { if (kb.at !== i && !r.disabled) { kb.at = i; kbPaintActive(); } },
        onclick: () => !r.disabled && kbEnter(r, false) },
        r.icon ? h('span', { class: 'kbar-ico', 'aria-hidden': 'true' }, r.icon) : null,
        h('span', { class: 'kbar-main' }, h('span', { class: 'kbar-label' }, ...kbMark(r.label, r.mark)), r.sub ? h('span', { class: 'kbar-sub' }, ...kbMark(r.sub, r.markSub)) : null),
        h('span', { class: 'kbar-right' }, r.right ? h('span', { class: 'kbar-tag' }, r.right) : null, r.hasSub || (r.actions && top.items === null) ? h('span', { class: 'kbar-more', title: 'Actions (Tab)' }, '›') : null)));
    });
    if (!kb.rows.length) nodes.push(h('div', { class: 'kbar-empty' }, top.items ? 'Nothing matches.' : 'No cards, notes, views or commands match “' + q.trim() + '”.'));
    kb.list.replaceChildren(...nodes);
    const mod = isMac ? '⌘' : 'Ctrl+';
    kb.foot.replaceChildren(...(top.items
      ? [['↑↓', 'move'], ['↵', 'choose'], ['←', 'back'], ['esc', 'close']]
      : [['↑↓', 'move'], ['↵', 'open'], [mod + '↵', 'side panel'], ['Tab', 'actions'], ['>', 'commands']]).map(([k, t]) => h('span', {}, h('kbd', {}, k), ' ' + t)));
    kbPaintActive();
  }
  function kbPaintActive() {
    for (const el of kb.list.querySelectorAll('.kbar-it')) { const on = el.id === 'kbar-' + kb.at; el.classList.toggle('on', on); el.setAttribute('aria-selected', String(on)); }
    const el = kb.list.querySelector('#kbar-' + kb.at);
    kb.input.setAttribute('aria-activedescendant', el ? el.id : '');
    el?.scrollIntoView({ block: 'nearest' });
  }
  function kbMove(d) {
    const pickable = kb.rows.map((r, i) => r.status === undefined && !r.disabled ? i : -1).filter(i => i >= 0);
    if (!pickable.length) return;
    const k = pickable.indexOf(kb.at);
    kb.at = pickable[(k + d + pickable.length) % pickable.length];
    kbPaintActive();
  }
  function kbEnter(r, mod) {
    if (!r || r.disabled) return;
    if (r.hasSub && !r.run) return kbPush(r.label, r.actions());
    if (mod && r.group !== 'Cards' && r.group !== 'Recent') return r.actions ? kbPush(r.label, r.actions()) : null;
    const top = kb.stack.length;
    if (top === 1 && !r.hasSub && r.group !== 'Commands' && r.group !== 'Actions') { closeCommandBar(); r.run(mod); }
    else r.run(mod);
  }
  function kbActions(r) {
    if (!r || r.disabled || !r.actions) return false;
    const items = r.actions();
    if (!items?.length) return false;
    kbPush(r.label, items);
    return true;
  }
  function kbKeys(e) {
    const r = kb.rows[kb.at], atEnd = kb.input.selectionStart === kb.input.value.length && kb.input.selectionEnd === kb.input.value.length;
    if (e.key === 'ArrowDown') { e.preventDefault(); kbMove(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); kbMove(-1); }
    else if (e.key === 'Enter' && e.shiftKey && (isMac ? e.metaKey : e.ctrlKey) && kb.stack.length === 1) { e.preventDefault(); const q = kb.input.value.trim(); closeCommandBar(); openSearchPage(q.startsWith('>') ? '' : q); }
    else if (e.key === 'Enter') { e.preventDefault(); kbEnter(r, isMac ? e.metaKey : e.ctrlKey); }
    else if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); kbActions(r); }
    else if ((e.key === 'Tab' && e.shiftKey) || (e.key === 'ArrowLeft' && kb.input.selectionStart === 0 && kb.input.selectionEnd === 0 && kb.stack.length > 1)) { e.preventDefault(); kbPop(); }
    else if (e.key === 'ArrowRight' && atEnd && r?.actions) { e.preventDefault(); kbActions(r); }
    else if (e.key === 'Backspace' && !kb.input.value && kb.stack.length > 1) { e.preventDefault(); kbPop(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (!kbPop()) closeCommandBar(); }
    else if (e.key === 'PageDown' || e.key === 'PageUp') { e.preventDefault(); kbMove(e.key === 'PageDown' ? 5 : -5); }
  }
  // ⌘K / Ctrl+K anywhere (also while typing in a field), unless a dialog is open; again closes it.
  document.addEventListener('keydown', e => {
    if (!(isMac ? e.metaKey : e.ctrlKey) || e.altKey || e.key.toLowerCase() !== 'k' || dialog.open) return;
    e.preventDefault(); e.stopPropagation();
    if (kb) closeCommandBar(); else openCommandBar();
  }, true);

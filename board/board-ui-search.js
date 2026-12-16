'use strict';
// Board UI, search across boards (⇧⌘F / Ctrl+Shift+F, ≡ → Search all boards…, or "Search all boards" in ⌘K):
// a page over the board for looking through many results. "This board" searches the open file (with the
// boards inside its cards); "All boards" adds the recent files this browser may read (Chrome, Edge: allowed
// once with a click) and the boards kept only in this browser. Results are grouped by board, with filters by
// board, kind (cards, to-dos, lines in notes) and the values of up to three list properties. Clicking a result
// opens its board (another file if needed) and selects the card. Uses the command bar's matching helpers.
  const GS_PER_BOARD = 40;
  let gs = null; // the open page: { back, input, list, side, count, scope, inKinds, filters, sources, need, hits, at, rows }
  const gsFileCache = new Map(); // recent file id → { modified, doc }

  // ---------- the boards to search ----------
  // [{ key, name, kind: 'open' | 'file' | 'browser', doc, open() }]; also returns the recent files that need
  // permission before they can be read.
  async function gsSources(all) {
    const out = [{ key: 'open', name: docTitle(), kind: 'open', doc, open: async () => true }];
    const need = [];
    if (!all) return { sources: out, need };
    const recent = S.canWrite ? await S.recentFiles() : [];
    const seenRecs = new Set([S.current]);
    for (const f of recent) {
      if (f.rec) seenRecs.add(f.rec);
      if (S.hasFile && (f.rec === S.current || (S.handle && await f.handle.isSameEntry(S.handle).catch(() => false)))) continue;
      let ok = false;
      try { ok = await f.handle.queryPermission({ mode: 'read' }) === 'granted'; } catch { /* not allowed */ }
      if (!ok) { need.push(f); continue; }
      try {
        const file = await f.handle.getFile();
        let hit = gsFileCache.get(f.id);
        if (!hit || hit.modified !== file.lastModified) {
          hit = { modified: file.lastModified, doc: M.validate(JSON.parse(S.parseFile(await file.text()).body)) };
          gsFileCache.set(f.id, hit);
        }
        out.push({ key: 'file:' + f.id, name: fileBase(f.name), kind: 'file', doc: hit.doc, open: async () => { await openRecent(f); return true; } });
      } catch { /* moved, deleted or not a board file: left out */ }
    }
    for (const b of await S.listBoards()) {
      if (seenRecs.has(b.id) || b.tutorial) continue;
      const d = await S.peekBoard(b.id).catch(() => null);
      if (!d) continue;
      try { out.push({ key: 'browser:' + b.id, name: b.name, kind: 'browser', doc: M.validate(d), open: async () => { await switchBoard(b.id); return true; } }); } catch { /* damaged copy */ }
    }
    return { sources: out, need };
  }

  // ---------- matching ----------
  const gsTitle = (d, c) => String(c.values[d.properties[0].id] || 'Untitled').split('\n')[0];
  const gsWhere = (d, c) => { const path = M.pathOf(d, c.parent || null).map(x => gsTitle(d, x)); return path.length ? path.join(' › ') : 'Main board'; };
  // A card's values of list properties, by property name (for the filters): { name: [values] }.
  function gsFacetValues(d, c) {
    const out = {};
    for (const p of d.properties.slice(1)) {
      if (!((p.type === 'text' || p.type === 'tags') && p.values.length)) continue;
      const v = c.values[p.id];
      const list = (Array.isArray(v) ? v : [v]).filter(x => !M.isEmpty(x)).map(String);
      if (list.length) out[p.name] = [...new Set([...(out[p.name] || []), ...list])];
    }
    return out;
  }
  // Every hit for q in one board: cards (by title and values), to-dos and lines in notes.
  function gsHits(src, q) {
    const d = src.doc, fq = kbFold(q), hits = [];
    const owners = [...d.cards.map(c => ({ c, notes: c.notes })), { c: null, notes: d.notes || '' }];
    for (const c of d.cards) {
      const t = kbFold(gsTitle(d, c));
      let s = 0, why = '', whyKind = '';
      if (t === fq) s = 120; else if (t.startsWith(fq)) s = 100; else if ((' ' + t).includes(' ' + fq)) s = 90; else if (t.includes(fq)) s = 80;
      if (s) whyKind = 'title';
      for (const p of d.properties.slice(1)) {
        const vt = kbValueText(p, c.values[p.id]);
        if (!vt) continue;
        const fv = kbFold(vt), vs = fv === fq ? 110 : fv.includes(fq) ? 60 : 0;
        if (vs > s) { s = vs; why = p.name + ': ' + vt; whyKind = 'value'; }
      }
      if (s) hits.push({ src, kind: 'card', in: whyKind, score: s, card: c, title: gsTitle(d, c), ctx: why || gsValueLine(d, c), path: gsWhere(d, c), facets: gsFacetValues(d, c), todo: T.isTodo(c) ? T.statusOf(c) : '' });
    }
    for (const o of owners) {
      if (!o.notes || !kbFold(o.notes).includes(fq)) continue;
      const name = o.c ? gsTitle(d, o.c) : 'Board notes';
      let noted = false;
      BoardNotes.parse(o.notes).forEach((ln, i) => {
        const txt = ln.spans.map(s => s.t).join('');
        if (!kbFold(txt).includes(fq)) return;
        const base = { src, in: 'notes', card: o.c, line: i, notes: o.notes, path: o.c ? gsWhere(d, o.c) + ' › ' + name : 'Main board', facets: o.c ? gsFacetValues(d, o.c) : null };
        if (ln.kind === 'task') hits.push({ ...base, kind: 'todo', score: 50, title: txt, ctx: (ln.checked ? 'Done' : 'Open') + ' · in ' + name, done: ln.checked });
        else if (!noted) { noted = true; hits.push({ ...base, kind: 'note', score: 40, title: 'Notes in ' + name, ctx: kbSnippet(txt, q) }); }
      });
    }
    // Pictures and files (in the notes or added to the Files tab): by name, and what is typed in their columns.
    for (const o of owners) {
      const own = o.c || d, entries = BoardNotes.fileEntries(o.notes || '');
      for (const f of own.files || []) if (!entries.some(e => e.href === f.href)) entries.push({ key: f.href, kind: /\.(png|jpe?g|gif|webp|svg|bmp|avif)$/i.test(f.href) ? 'image' : 'file', href: f.href, label: f.label, line: -1 });
      const name = o.c ? gsTitle(d, o.c) : 'Board files';
      for (const e of entries) {
        const info = (own.fileInfo || {})[e.key] || {}, file = BoardNotes.fileNameOf(e.href);
        const typed = Object.values(info.extra || {}).filter(Boolean).join(' · ');
        const inName = kbFold((info.name || '') + ' ' + e.label + ' ' + file).includes(fq);
        if (!inName && !kbFold(typed).includes(fq)) continue;
        hits.push({ src, in: 'notes', kind: 'file', score: inName ? 45 : 35, card: o.c, line: e.line >= 0 ? e.line : undefined, notes: o.notes || '', title: info.name || e.label, ctx: (typed ? typed + ' · ' : '') + 'in ' + name,
          path: o.c ? gsWhere(d, o.c) + ' › ' + name : 'Main board', facets: o.c ? gsFacetValues(d, o.c) : null });
      }
    }
    return hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  }
  // A card's first few values, as a quiet line under its title.
  function gsValueLine(d, c) {
    return d.properties.slice(1).map(p => kbValueText(p, c.values[p.id])).filter(Boolean).slice(0, 4).join(' · ');
  }

  // ---------- the page ----------
  async function openSearchPage(text = '') {
    if (gs) { gs.input.value = text || gs.input.value; gs.input.focus(); gsRefresh(); return; }
    closeMenu(); if (typeof closeCommandBar === 'function') closeCommandBar();
    const input = h('input', { class: 'gs-input', type: 'search', value: text, placeholder: 'Search titles, values, to-dos and notes', 'aria-label': 'Search across boards', autocomplete: 'off', spellcheck: false });
    const scopeBtn = (id, label) => h('button', { type: 'button', 'data-scope': id, 'aria-pressed': 'false', onclick: () => { gs.scope = id; localStorage.setItem('board.searchScope', id); gsLoad(); } }, label);
    const scope = h('div', { class: 'gs-scope', role: 'group', 'aria-label': 'Where to search' }, scopeBtn('this', 'This board'), scopeBtn('all', 'All boards'));
    const chips = h('div', { class: 'gs-chips' });
    const count = h('span', { class: 'gs-count' });
    const list = h('div', { class: 'gs-list', role: 'listbox', 'aria-label': 'Results' });
    const side = h('div', { class: 'gs-side' });
    const page = h('div', { class: 'gs', role: 'dialog', 'aria-label': 'Search across boards' },
      h('div', { class: 'gs-head' }, h('span', { class: 'gs-glass', 'aria-hidden': 'true' }, '⌕'), input, scope,
        h('button', { class: 'ib gs-close', title: 'Close (Esc)', 'aria-label': 'Close search', onclick: closeSearchPage }, '✕')),
      h('div', { class: 'gs-bar' }, h('span', { class: 'muted small' }, 'In:'), chips, count),
      h('div', { class: 'gs-body' }, list, side));
    const back = h('div', { class: 'gs-back', onpointerdown: e => { if (e.target === back) closeSearchPage(); } }, page);
    document.body.append(back);
    gs = { back, page, input, chips, count, list, side, scope: localStorage.getItem('board.searchScope') === 'this' ? 'this' : 'all',
      inKinds: new Set(['title', 'value', 'notes']), filters: { boards: new Set(), kinds: new Set(), facets: {} }, hideDone: false, sources: [], need: [], at: 0, rows: [] };
    gs.scopeEl = scope;
    input.addEventListener('input', () => { gs.at = 0; gsRefresh(); });
    input.addEventListener('keydown', gsKeys);
    input.focus();
    await gsLoad();
  }
  function closeSearchPage() {
    if (!gs) return;
    gs.back.remove();
    gs = null;
  }
  // (Re)reads the boards for the chosen scope, then shows the results.
  async function gsLoad() {
    if (!gs) return;
    for (const b of gs.scopeEl.children) b.setAttribute('aria-pressed', String(b.dataset.scope === gs.scope));
    gs.count.textContent = gs.scope === 'all' ? 'Reading boards…' : '';
    const { sources, need } = await gsSources(gs.scope === 'all');
    if (!gs) return;
    gs.sources = sources; gs.need = need;
    gs.filters.boards = new Set([...gs.filters.boards].filter(k => sources.some(s => s.key === k)));
    gsRefresh();
  }
  function gsRefresh() {
    if (!gs) return;
    const q = gs.input.value.trim();
    // "In" chips: titles, values, notes (to-dos and lines).
    gs.chips.replaceChildren(...[['title', 'Titles'], ['value', 'Values'], ['notes', 'Notes, to-dos and files']].map(([k, label]) =>
      h('button', { type: 'button', class: 'chip' + (gs.inKinds.has(k) ? ' on' : ''), 'aria-pressed': String(gs.inKinds.has(k)), onclick: () => { if (gs.inKinds.has(k) && gs.inKinds.size > 1) gs.inKinds.delete(k); else gs.inKinds.add(k); gsRefresh(); } }, label)));
    const all = q ? gs.sources.flatMap(s => gsHits(s, q)).filter(x => gs.inKinds.has(x.in) && !(gs.hideDone && x.kind === 'todo' && x.done)) : [];
    const f = gs.filters;
    const facetOk = x => Object.entries(f.facets).every(([name, vals]) => !vals.size || (x.facets?.[name] || []).some(v => vals.has(v)));
    const pass = (x, skip) => (skip === 'boards' || !f.boards.size || f.boards.has(x.src.key)) && (skip === 'kinds' || !f.kinds.size || f.kinds.has(x.kind)) && (skip === 'facets' || facetOk(x));
    const hits = all.filter(x => pass(x));
    gsSide(all, pass, q);
    const nBoards = new Set(hits.map(x => x.src.key)).size;
    const filtering = f.boards.size || f.kinds.size || Object.values(f.facets).some(s => s.size) || gs.hideDone;
    gs.count.replaceChildren(q ? (hits.length ? hits.length + ' result' + (hits.length === 1 ? '' : 's') + ' on ' + nBoards + ' board' + (nBoards === 1 ? '' : 's') : 'No results') : '',
      filtering ? h('button', { class: 'link small', onclick: () => { gs.filters = { boards: new Set(), kinds: new Set(), facets: {} }; gs.hideDone = false; gsRefresh(); } }, 'Clear filters') : '');
    // Results by board: the open one first, then in the order they were read.
    const nodes = [];
    gs.rows = [];
    if (!q) nodes.push(h('div', { class: 'gs-empty' }, 'Type to search ' + (gs.sources.length === 1 ? 'this board' : gs.sources.length + ' boards') + '.' +
      (gs.scope === 'this' ? '' : ' Searched: the open board, its boards inside cards, your recent files and boards kept in this browser.')));
    for (const src of gs.sources) {
      const mine = hits.filter(x => x.src === src);
      if (!mine.length) continue;
      nodes.push(h('div', { class: 'gs-board' }, h('span', { class: 'gs-bico', 'aria-hidden': 'true' }, '▦'), src.name,
        h('span', { class: 'muted small' }, ' · ' + mine.length + ' result' + (mine.length === 1 ? '' : 's') + (src.kind === 'open' ? ' · open now' : src.kind === 'browser' ? ' · kept in this browser' : ''))));
      for (const x of mine.slice(0, src.showAll ? Infinity : GS_PER_BOARD)) {
        const i = gs.rows.push(x) - 1;
        nodes.push(h('div', { class: 'gs-hit' + (i === gs.at ? ' on' : ''), role: 'option', id: 'gs-' + i, 'aria-selected': String(i === gs.at),
          onpointermove: () => { if (gs.at !== i) { gs.at = i; gsPaint(); } }, onclick: () => gsOpen(x) },
          h('span', { class: 'gs-ico', 'aria-hidden': 'true' }, x.kind === 'card' ? (x.todo ? '☐' : '▭') : x.kind === 'todo' ? (x.done ? '☑' : '☐') : x.kind === 'file' ? '📎' : '✎'),
          h('div', { class: 'gs-main' },
            h('div', { class: 'gs-title' }, ...kbMark(x.title, x.in === 'notes' && x.kind === 'note' ? '' : q), x.todo ? h('span', { class: 'gs-tag' }, x.todo) : null),
            x.ctx ? h('div', { class: 'gs-ctx' }, ...kbMark(x.ctx, q)) : null,
            h('div', { class: 'gs-path' }, x.path)),
          h('span', { class: 'gs-kind' }, { card: 'card', todo: 'to-do', note: 'notes', file: 'file' }[x.kind])));
      }
      if (mine.length > GS_PER_BOARD && !src.showAll) nodes.push(h('button', { class: 'link small gs-more', onclick: () => { src.showAll = true; gsRefresh(); } }, 'Show all ' + mine.length));
    }
    if (q && !hits.length) nodes.push(h('div', { class: 'gs-empty' }, filtering ? 'Nothing matches with these filters.' : 'Nothing matches “' + q + '”' + (gs.scope === 'this' ? ' on this board. Try All boards.' : '.')));
    gs.list.replaceChildren(...nodes);
    if (gs.at >= gs.rows.length) gs.at = 0;
    gsPaint();
  }
  // The filters on the right; each count is what that choice would show with the other filters on.
  function gsSide(all, pass, q) {
    const f = gs.filters, side = [];
    const group = (title, items) => items.length ? side.push(h('div', { class: 'gs-fh' }, title), ...items) : null;
    const check = (on, label, n, toggle, title) => h('label', { class: 'gs-check', title: title || null }, h('input', { type: 'checkbox', checked: on, onchange: toggle }), h('span', { class: 'gs-cl' }, label), h('span', { class: 'gs-n' }, n));
    const toggleIn = (set, v) => () => { if (set.has(v)) set.delete(v); else set.add(v); gs.at = 0; gsRefresh(); };
    if (gs.need.length) side.push(h('div', { class: 'gs-need' },
      h('div', {}, gs.need.length === 1 ? '1 recent file needs your permission before it can be searched.' : gs.need.length + ' recent files need your permission before they can be searched.'),
      h('button', { type: 'button', onclick: gsAllow }, 'Allow…')));
    if (gs.sources.length > 1) {
      const byBoard = all.filter(x => pass(x, 'boards'));
      group('Boards', gs.sources.map(s => check(f.boards.has(s.key), s.name, byBoard.filter(x => x.src === s).length || '', toggleIn(f.boards, s.key), { open: 'The board open now', file: 'A recent file', browser: 'Kept in this browser' }[s.kind])));
    }
    const byKind = all.filter(x => pass(x, 'kinds'));
    group('Kind', [['card', 'Cards'], ['todo', 'To-dos'], ['note', 'Lines in notes'], ['file', 'Pictures and files']].map(([k, label]) => check(f.kinds.has(k), label, byKind.filter(x => x.kind === k).length || '', toggleIn(f.kinds, k))));
    side.push(check(gs.hideDone, 'Hide done to-dos', '', () => { gs.hideDone = !gs.hideDone; gsRefresh(); }));
    // Up to three list properties (by name, across boards), the ones most results have a value for.
    const byFacet = all.filter(x => pass(x, 'facets'));
    const names = new Map();
    for (const x of byFacet) for (const n of Object.keys(x.facets || {})) names.set(n, (names.get(n) || 0) + 1);
    for (const n of Object.keys(f.facets)) if (f.facets[n].size && !names.has(n)) names.set(n, 0);
    const top = [...names.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(e => e[0]);
    for (const name of top) {
      const set = f.facets[name] ||= new Set();
      const others = byFacet.filter(x => Object.entries(f.facets).every(([n2, vals]) => n2 === name || !vals.size || (x.facets?.[n2] || []).some(v => vals.has(v))));
      const counts = new Map();
      for (const x of others) for (const v of x.facets?.[name] || []) counts.set(v, (counts.get(v) || 0) + 1);
      for (const v of set) if (!counts.has(v)) counts.set(v, 0);
      group(name, [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 12).map(([v, n]) => check(set.has(v), v, n || '', toggleIn(set, v))));
    }
    if (!q) side.length = gs.need.length ? 1 : 0;
    gs.side.replaceChildren(...side);
  }
  // Asks the browser for permission to read the recent files (needs this click), then reads them.
  async function gsAllow() {
    for (const f of gs?.need || []) { try { await f.handle.requestPermission({ mode: 'read' }); } catch { /* declined */ } }
    await gsLoad();
  }
  function gsPaint() {
    for (const el of gs.list.querySelectorAll('.gs-hit')) { const on = el.id === 'gs-' + gs.at; el.classList.toggle('on', on); el.setAttribute('aria-selected', String(on)); }
    gs.list.querySelector('#gs-' + gs.at)?.scrollIntoView({ block: 'nearest' });
  }
  function gsKeys(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!gs.rows.length) return;
      gs.at = (gs.at + (e.key === 'ArrowDown' ? 1 : -1) + gs.rows.length) % gs.rows.length;
      gsPaint();
    } else if (e.key === 'Enter') { e.preventDefault(); if (gs.rows[gs.at]) gsOpen(gs.rows[gs.at]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (gs.input.value) { gs.input.value = ''; gsRefresh(); } else closeSearchPage(); }
  }
  // Opens a result: its board first (another file or a board kept in the browser), then the card or notes.
  async function gsOpen(x) {
    const cardId = x.card?.id || null, line = x.line, notes = x.notes;
    closeSearchPage();
    if (x.src.kind !== 'open') {
      await x.src.open();
      if (cardId && !M.card(doc, cardId)) return;
      // The new board draws itself over the next frames; go to the card once it has.
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    const at = line === undefined ? null : kbLineStart(notes, line);
    if (!cardId) return at === null ? null : kbBoardNotes(at);
    kbGoToCard(cardId, at === null ? {} : { notesAt: at });
  }
  // ⇧⌘F / Ctrl+Shift+F anywhere (⌘F stays the search on this board).
  document.addEventListener('keydown', e => {
    if (!(isMac ? e.metaKey : e.ctrlKey) || !e.shiftKey || e.altKey || e.key.toLowerCase() !== 'f' || dialog.open) return;
    e.preventDefault(); e.stopPropagation();
    openSearchPage(window.getSelection()?.toString().trim().slice(0, 80) || '');
  }, true);

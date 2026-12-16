'use strict';
// Board UI, templates (#189): the templates (≡ → Settings… → Templates, a card's "Insert template…", a box's
// "Insert template here…"), where templates are kept, inserted, saved, edited, renamed, duplicated and deleted.
// Shares the top-level names of the other UI parts (see index.html); loads before board-ui-start.js.
  const TP = BoardTemplates;
  let tplState = { target: undefined, box: null }; // where an insert goes by default
  let editingTpl = null; // a template open for editing: { kind, handle | id, name, back }

  // ---------- where templates are kept ----------
  // { kind: 'folder', dir, ok } (Chrome, Edge: a Templates folder; ok: this session may use it) or
  // { kind: 'browser' } (other browsers: kept in this browser).
  async function tplStore(ask = false) {
    if (!S.canPickDir) return { kind: 'browser' };
    const dir = await S.templatesDir();
    return { kind: 'folder', dir: dir || null, ok: !!dir && await S.dirAccess(dir, ask) };
  }
  // The templates: [{ id, name, doc, fileName?, handle? }], by name.
  async function listTemplates(store) {
    const out = [];
    if (store.kind === 'folder') {
      if (!store.ok) return out;
      for (const f of await S.listDir(store.dir)) {
        try { const d = TP.read(f.text, f.fileName); out.push({ id: f.fileName, name: d.template.name, doc: d, fileName: f.fileName, handle: f.handle }); } catch { /* not a board file */ }
      }
    } else {
      for (const t of await S.localTemplates()) { try { const d = TP.read(t.text); out.push({ id: t.id, name: d.template.name, doc: d }); } catch { /* skip */ } }
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  // A picture of a template's main board in its chosen view (pictures on cards left out, to keep it small).
  function previewOf(tdoc) {
    const t = TP.mainOf(tdoc);
    for (const c of t.cards) c.image = '';
    try { return BoardExport.toSVG(t, M.activeView(t), { measure }); } catch { return ''; }
  }
  const previewURL = entry => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(entry.doc.template.preview || (entry.doc.template.preview = previewOf(entry.doc)));
  // Saves a template (new, or `entry` again). Folder: one .board.json file per template.
  async function writeTemplate(store, tdoc, entry = null) {
    tdoc.template.preview = previewOf(tdoc);
    const text = IO.toJSON(tdoc);
    if (store.kind === 'folder') {
      const name = TP.fileNameOf(tdoc.template.name);
      if (name !== entry?.fileName && await S.existsInDir(store.dir, name)) {
        const ok = await choose('“' + tdoc.template.name + '” exists already', 'A template file with this name is in the folder. Replace it?', ['Replace']);
        if (!ok) return false;
      }
      await S.writeInDir(store.dir, name, text);
      if (entry?.fileName && entry.fileName !== name) await S.removeInDir(store.dir, entry.fileName);
    } else {
      const list = await S.localTemplates(), id = entry?.id || M.uid('tpl');
      const at = list.findIndex(t => t.id === id);
      if (at >= 0) list[at] = { id, text }; else list.push({ id, text });
      await S.setLocalTemplates(list);
    }
    return true;
  }
  async function removeTemplate(store, entry) {
    if (store.kind === 'folder') await S.removeInDir(store.dir, entry.fileName);
    else await S.setLocalTemplates((await S.localTemplates()).filter(t => t.id !== entry.id));
  }

  // ---------- the dialog ----------
  // `target`: a card id to insert into (its "Insert template…"); `box`: a box of the open board ("Insert
  // template here…"). Without either, an insert goes onto the open board.
  // Without a place to insert into (≡ → Settings → Templates) the templates show as a page of Settings, in
  // `opts.host`; inserting into a card or a box opens a dialog of its own.
  async function templatesDialog(opts = {}) {
    tplState = { target: opts.target, box: opts.box || null };
    if (!opts.host && tplState.target === undefined && !tplState.box) return settingsDialog('templates');
    let store = await tplStore(), list = await listTemplates(store);
    const reopen = () => templatesDialog(tplState);
    const box = h('div', { class: 'tpl' });
    const show = content => { box.replaceChildren(...content.filter(Boolean)); };
    if (opts.host) { if (!opts.host.isConnected) return; opts.host.append(box); }
    else {
      openDialog([h('h2', {}, 'Insert a template'), box, h('div', { class: 'buttons' }, h('div', { class: 'right' }, h('button', { type: 'button', onclick: () => dialog.close('') }, 'Close')))]);
      dialog.classList.add('templates');
    }
    const intoText = () => tplState.target ? 'Insert into “' + cardTitle(tplState.target).replace(/\s+/g, ' ') + '”' : tplState.box ? 'Insert into the box you right-clicked' : null;
    const where = () => {
      if (store.kind === 'browser') return h('p', { class: 'muted small tpl-where' }, 'Templates are kept in this browser (choosing a folder needs Chrome or Edge).');
      if (!store.dir) return h('div', { class: 'tpl-where notice' }, h('span', {}, 'Templates are kept as files in a folder you choose, for example Boards/Templates in OneDrive, so every computer has them.'),
        h('button', { class: 'primary', onclick: async () => { if (await S.pickTemplatesDir()) reopen(); } }, 'Choose the Templates folder…'));
      if (!store.ok) return h('div', { class: 'tpl-where notice' }, h('span', {}, 'The browser needs your permission to use the Templates folder again.'),
        h('button', { class: 'primary', onclick: async () => { store = await tplStore(true); if (store.ok) reopen(); } }, 'Allow access'));
      return h('p', { class: 'muted small tpl-where' }, 'Folder: ' + store.dir.name + ' · ', h('button', { class: 'link small', onclick: async () => { if (await S.pickTemplatesDir()) reopen(); } }, 'Change…'));
    };
    const ready = store.kind === 'browser' || store.ok;
    const browse = () => show([
      intoText() ? h('p', { class: 'tpl-into' }, intoText() + ': pick a template.') : null,
      where(),
      h('div', { class: 'inline tpl-actions' },
        h('button', { disabled: !ready, title: 'The open board, with everything inside its cards and all its views', onclick: () => saveCurrent(store) }, 'Save this board as a template…'),
        h('button', { disabled: !ready, title: 'Make a template from a board file (.json)', onclick: () => addFromFile(store) }, 'Add from a file…')),
      !ready ? null : list.length ? h('div', { class: 'tpl-grid' }, list.map(tile))
        : h('p', { class: 'muted tpl-empty' }, 'No templates yet. Save this board as one, or add one from a board file.')]);
    const tile = entry => {
      const s = TP.summary(entry.doc);
      return h('div', { class: 'tpl-tile' },
        h('button', { class: 'tpl-preview', title: 'Insert “' + entry.name + '”', onclick: () => insertForm(entry) }, h('img', { src: previewURL(entry), alt: 'Preview of ' + entry.name })),
        h('div', { class: 'tpl-name', title: entry.name }, entry.name),
        h('div', { class: 'muted small' }, s.cards + ' card' + (s.cards === 1 ? '' : 's') + ' · ' + s.views + ' view' + (s.views === 1 ? '' : 's') + (s.arrows ? ' · ' + s.arrows + ' arrow' + (s.arrows === 1 ? '' : 's') : '')),
        h('div', { class: 'tpl-tools' },
          h('button', { class: 'primary', onclick: () => insertForm(entry) }, 'Insert…'),
          h('button', { title: 'Open the template to change it; the board you are on is saved, and a bar leads back to it', onclick: () => editTemplate(store, entry) }, 'Edit'),
          h('button', { title: 'Rename', onclick: async () => {
            const n = (await ask('Rename the template', entry.name))?.trim();
            if (n && n !== entry.name) { entry.doc.template.name = n; try { await writeTemplate(store, entry.doc, entry); } catch (e) { alertBox('Could not rename the template', e.message); } }
            reopen();
          } }, 'Rename'),
          h('button', { title: 'Duplicate', onclick: async () => {
            const n = (await ask('Name of the copy', entry.name + ' copy'))?.trim();
            if (n) { const d = M.clone(entry.doc); d.template = { ...d.template, name: n, created: Date.now() }; try { await writeTemplate(store, d); } catch (e) { alertBox('Could not copy the template', e.message); } }
            reopen();
          } }, 'Duplicate'),
          h('button', { class: 'danger', title: 'Delete', onclick: async () => {
            const ok = await choose('Delete the template “' + entry.name + '”?', 'Its file is deleted' + (store.kind === 'folder' ? ' from the Templates folder' : '') + '. This cannot be undone. Boards it was inserted into keep their cards.', ['Delete']);
            if (ok) { try { await removeTemplate(store, entry); } catch (e) { alertBox('Could not delete the template', e.message); } }
            reopen();
          } }, 'Delete')));
    };
    // Inserting: where to, the {{variables}}, the start date, and starting fresh.
    const insertForm = entry => {
      if (readOnly) { dialog.close(''); return lockNotice(); }
      const tpl = entry.doc, vars = TP.variables(tpl), first = TP.earliest(tpl);
      const flat = id => cardTitle(id).replace(/\s+/g, ' ').trim();
      // Where it can go: a new card, the boards up the path, this board, the cards on this board.
      const here = doc.board || null, up = [null, ...M.pathOf(doc).map(c => c.id)].filter(b => M.boardKey(b) !== M.boardKey(here)).reverse();
      const cards = M.boardCards(doc).slice().sort((a, b) => flat(a.id).localeCompare(flat(b.id)));
      const where = c => [layout.xp, layout.yp].filter(p => p && p.type !== 'level').map(p => Q.label(p, Q.cardKey(p, c))).filter(Boolean).join(' · ');
      const dup = new Map(); for (const c of cards) dup.set(flat(c.id), (dup.get(flat(c.id)) || 0) + 1);
      const options = [{ kind: 'new', label: '+ New card…' }, ...up.map(b => ({ kind: 'board', key: b, label: '↑ ' + boardName(b) })),
        { kind: 'board', key: here, label: 'This board' + (tplState.box ? ' (the box you right-clicked)' : ' (' + boardName(here) + ')') },
        ...cards.map(c => ({ kind: 'board', key: c.id, label: flat(c.id), sub: dup.get(flat(c.id)) > 1 ? where(c) || 'no column or row' : '' }))];
      let pick = options.find(o => o.kind === 'board' && o.key === (tplState.target ?? here)) || options[0];
      const listEl = h('div', { class: 'tpl-targets', role: 'listbox', 'aria-label': 'Insert into' });
      const filter = h('input', { type: 'search', placeholder: 'Find a card', 'aria-label': 'Find a card', oninput: () => drawTargets() });
      const newName = h('input', { value: tpl.template.name, 'aria-label': 'Name of the new card' });
      const newRow = h('label', { class: 'tpl-row' }, h('span', {}, 'New card'), newName);
      const drawTargets = () => {
        const q = filter.value.trim().toLowerCase();
        listEl.replaceChildren(...options.filter(o => !q || o.kind === 'new' || (o.label + ' ' + (o.sub || '')).toLowerCase().includes(q)).map(o =>
          h('button', { type: 'button', class: 'tpl-target' + (o === pick ? ' on' : '') + (o.kind === 'new' ? ' new' : ''), role: 'option', 'aria-selected': String(o === pick), onclick: () => { pick = o; drawTargets(); } },
            o.sub ? h('span', { class: 'menu-two' }, h('span', {}, o.label), h('span', { class: 'menu-sub' }, o.sub)) : o.label)));
        newRow.hidden = pick.kind !== 'new';
      };
      drawTargets();
      const varInputs = vars.map(n => [n, h('input', { placeholder: 'Leave empty to keep {{' + n + '}}', 'aria-label': n })]);
      const moveDates = h('input', { type: 'checkbox', checked: true });
      const start = dateField(T.todayISO(), { label: 'New start date' });
      const reset = h('input', { type: 'checkbox', checked: true });
      const clearAssigned = h('input', { type: 'checkbox' });
      const go = h('button', { class: 'primary', onclick: () => doInsert() }, 'Insert');
      function doInsert() {
        const vals = Object.fromEntries(varInputs.map(([n, el]) => [n, el.value.trim()]));
        const opts = { vars: vals, start: first && moveDates.checked && start.value ? start.value : null, reset: reset.checked, clearAssigned: clearAssigned.checked };
        if (pick.kind === 'new' && !newName.value.trim()) { newName.focus(); return; }
        const boxValues = b => { const o = {}; if (!b) return o; for (const [p, k] of [[layout.xp, b.xk], [layout.yp, b.yk]]) if (p && p.type !== 'level') o[p.id] = Q.keyToValue(p, k); return o; };
        const refBox = tplState.box || layout.boxes.get(layout.cards.get([...selected][0])?.box) || null;
        let res = null, made = null;
        change(doc => {
          let key = pick.key ?? null;
          if (pick.kind === 'new') {
            made = M.addCard(doc, { ...boxValues(refBox), [doc.properties[0].id]: newName.value.trim().replace(TP.VAR_RE, (m, n) => vals[Object.keys(vals).find(k => k.toLowerCase() === n.trim().toLowerCase())] || m) });
            if (tpl.notes) made.notes = tpl.notes.replace(TP.VAR_RE, (m, n) => vals[Object.keys(vals).find(k => k.toLowerCase() === n.trim().toLowerCase())] || m);
            key = made.id;
          } else if (M.boardKey(key) === M.boardKey(doc.board) && tplState.box) opts.values = boxValues(tplState.box);
          res = TP.insert(doc, tpl, key, opts);
        });
        if (!res) return; // read-only
        dialog.close('');
        const n = res.all.length, into = made ? 'the new card “' + cardTitle(made.id) + '”' : M.boardKey(pick.key) === M.boardKey(doc.board) ? 'this board' : pick.key ? '“' + cardTitle(pick.key) + '”' : 'the main board';
        toast('“' + entry.name + '” inserted: ' + n + ' card' + (n === 1 ? '' : 's') + ' into ' + into + (res.addedProps.length ? ' (new properties: ' + res.addedProps.join(', ') + ')' : '') + '. Undo with ' + modKey('Z') + '.');
        const shown = made ? [made.id] : M.boardKey(pick.key) === M.boardKey(doc.board) ? res.top : M.boardCards(doc).some(c => c.id === pick.key) ? [pick.key] : [];
        selected = new Set(shown.filter(id => M.boardCards(doc).some(c => c.id === id))); renderSelection(); renderPane();
      }
      const row = (label, ...kids) => h('div', { class: 'tpl-row' }, h('span', {}, label), ...kids);
      show([
        h('div', { class: 'tpl-insert' },
          h('div', { class: 'tpl-big' }, h('img', { src: previewURL(entry), alt: 'Preview of ' + entry.name, title: 'Click to enlarge', onclick: () => showImage(previewURL(entry), entry.name) }),
            h('div', { class: 'tpl-name' }, entry.name), h('div', { class: 'muted small' }, (s => s.cards + ' cards · ' + s.views + ' views')(TP.summary(tpl)))),
          h('div', { class: 'tpl-form' },
            h('div', { class: 'subhead' }, h('span', {}, 'Insert into')), filter, listEl, newRow,
            vars.length ? h('div', { class: 'subhead' }, h('span', {}, 'Fill in')) : null,
            ...varInputs.map(([n, el]) => row(n, el)),
            first ? h('div', { class: 'subhead' }, h('span', {}, 'Dates')) : null,
            first ? h('label', { class: 'checkline' }, moveDates, h('span', {}, 'Move the dates: the earliest (' + Q.label({ type: 'date', bin: 'day' }, first) + ') becomes')) : null,
            first ? row('', start) : null,
            h('div', { class: 'subhead' }, h('span', {}, 'Start fresh')),
            h('label', { class: 'checkline' }, reset, h('span', {}, 'Todos back to Todo, repeating todos from today, to-do boxes in notes unticked')),
            TP.hasAssigned(tpl) ? h('label', { class: 'checkline' }, clearAssigned, h('span', {}, 'Clear who the cards are assigned to')) : null,
            h('p', { class: 'muted small' }, 'This inserts a copy: changing the template later does not change this board.'),
            h('div', { class: 'inline' }, h('button', { onclick: browse }, '← Templates'), h('span', { style: { flex: 1 } }), go)))]);
      (varInputs[0]?.[1] || go).focus();
    };
    // Straight to inserting when there is only one way in? No: the list shows first, so the template is chosen.
    browse();
  }

  // ---------- making templates ----------
  async function saveCurrent(store) {
    const name = (await ask('Name of the template', boardName(doc.board || null) === 'Main board' ? docTitle() : cardTitle(doc.board)))?.trim();
    if (!name) return templatesDialog(tplState);
    try {
      await flushSave();
      const tdoc = TP.make(doc, doc.board || null, { name, viewId: doc.activeView });
      if (await writeTemplate(store, tdoc)) toast('Saved “' + name + '” as a template: ' + TP.summary(tdoc).cards + ' cards, ' + TP.summary(tdoc).views + ' views.');
    } catch (e) { alertBox('Could not save the template', e.message); }
    templatesDialog(tplState);
  }
  async function addFromFile(store) {
    let text = '', name = '';
    try {
      if (S.canWrite) { const fh = await S.pickHandle(); if (!fh) return templatesDialog(tplState); const f = await fh.getFile(); text = await f.text(); name = f.name; }
      else { const f = await S.readText('.json,application/json'); if (!f) return templatesDialog(tplState); text = f.text; name = f.name; }
    } catch (e) { return alertBox('Could not read the file', e.message); }
    let src;
    try { src = IO.fromJSON(S.parseFile(text).body); } catch (e) { return alertBox('This is not a board file', e.message); }
    // A file can hold boards inside cards: which one becomes the template?
    const flat = id => String(src.cards.find(c => c.id === id)?.values[src.properties[0].id] || 'Untitled').replace(/\s+/g, ' ');
    const boards = [{ key: null, label: 'Main board (' + M.boardCards(src, null).length + ' cards)' },
      ...src.cards.filter(c => M.boardCards(src, c.id).length).map(c => ({ key: c.id, label: flat(c.id) + ' (' + M.boardCards(src, c.id).length + ' cards)' }))];
    let key = null;
    if (boards.length > 1) {
      key = await new Promise(resolve => {
        const sel = h('select', { size: Math.min(10, boards.length), style: { width: '100%' } }, boards.map((b, i) => h('option', { value: i, selected: i === 0 }, b.label)));
        openDialog([h('h2', {}, 'Which board becomes the template?'), h('p', { class: 'muted small' }, '“' + name + '” has boards inside its cards. The template takes the board you pick, with everything inside its cards.'), sel,
          h('div', { class: 'buttons' }, h('div', { class: 'right' }, h('button', { onclick: () => dialog.close('') }, 'Cancel'), h('button', { class: 'primary', onclick: () => dialog.close('ok') }, 'Next')))],
        rv => resolve(rv === 'ok' ? boards[+sel.value]?.key ?? null : undefined));
      });
      if (key === undefined) return templatesDialog(tplState);
    }
    const tname = (await ask('Name of the template', key ? flat(key) : name.replace(/\.board\.json$|\.json$/i, '')))?.trim();
    if (!tname) return templatesDialog(tplState);
    try { const tdoc = TP.make(src, key, { name: tname, viewId: key ? undefined : src.activeView }); if (await writeTemplate(store, tdoc)) toast('Added the template “' + tname + '”.'); }
    catch (e) { alertBox('Could not add the template', e.message); }
    templatesDialog(tplState);
  }

  // ---------- editing a template ----------
  // The open board is saved, the template opens (not added to the recent files), and a bar above the board
  // leads back. Going back saves the template with a new preview and opens the board you were on.
  const tplBar = h('div', { class: 'lockbar tplbar', hidden: true, role: 'status' });
  $('main').before(tplBar);
  const editingNow = () => !!editingTpl && (editingTpl.kind === 'folder' ? S.handle === editingTpl.handle : S.current === editingTpl.rec);
  function renderTplBar() {
    const on = editingNow();
    tplBar.hidden = !on;
    if (on) tplBar.replaceChildren(h('span', {}, h('b', {}, 'Editing the template “' + editingTpl.name + '”. '), 'Changes are saved to the template. Boards it was inserted into do not change.'),
      h('button', { class: 'primary', onclick: backFromTemplate }, 'Back to “' + editingTpl.back.name + '”'));
  }
  async function editTemplate(store, entry) {
    dialog.close('');
    await flushSave();
    const back = { handle: S.handle, rec: S.current, name: docTitle() };
    try {
      if (store.kind === 'folder') {
        if (back.handle && await back.handle.isSameEntry?.(entry.handle)) return;
        await openFromHandle(entry.handle, { recent: false });
        editingTpl = { kind: 'folder', handle: S.handle, name: entry.name, back };
      } else {
        await newBoard(M.clone(entry.doc), 'Template: ' + entry.name);
        editingTpl = { kind: 'browser', id: entry.id, rec: S.current, name: entry.name, back };
      }
    } catch (e) { alertBox('Could not open the template', e.message); return; }
    renderTplBar();
  }
  async function backFromTemplate() {
    const e = editingTpl;
    if (!e) return;
    await flushSave();
    doc.template = { ...(doc.template || {}), name: e.name, preview: previewOf(doc) };
    try {
      if (e.kind === 'folder') { if (!readOnly) await S.writeFile(IO.toJSON(doc)); }
      else {
        const list = await S.localTemplates(), at = list.findIndex(t => t.id === e.id), text = IO.toJSON(doc);
        if (at >= 0) list[at] = { id: e.id, text }; else list.push({ id: e.id, text });
        await S.setLocalTemplates(list);
      }
    } catch (err) { alertBox('Could not save the template', err.message); return; }
    editingTpl = null;
    renderTplBar();
    try {
      if (e.kind === 'folder') { await releaseFile(); if (e.back.handle) await openFromHandle(e.back.handle); else if (e.back.rec) await switchBoard(e.back.rec); }
      else { const tmp = S.current; await switchBoard(e.back.rec); await S.deleteBoard(tmp); }
    } catch (err) { alertBox('Could not open “' + e.back.name + '” again', err.message + ' Open it from ≡ → Recent files.'); }
    toast('Template “' + e.name + '” saved.');
  }

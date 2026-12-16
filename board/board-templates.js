'use strict';
// #189: templates. A template is an ordinary board file (.board.json) with a `template` record
// { name, created, preview }: the cards of one board with everything inside them, their arrows, all the views
// of that board, and the properties and arrow types they use. Pure: no DOM, no files (the UI and
// board-storage.js keep the files in a Templates folder).
//
// Inserting copies a template into a board or a card: its properties are matched to the board's by name and
// type (missing ones are added; a name with another type is added as "Name (template)"), arrow types by
// name; {{name}} variables are filled in, dates can move to a new start, and todos can start fresh. It is a
// copy: changing the template later does not change boards it was inserted into.
const BoardTemplates = (() => {
  const M = typeof BoardModel !== 'undefined' ? BoardModel : require('./board-model.js');
  const Q = typeof BoardQuery !== 'undefined' ? BoardQuery : require('./board-query.js');
  const T = typeof BoardTodo !== 'undefined' ? BoardTodo : require('./board-todo.js');
  const VAR_RE = /\{\{\s*([^{}\n]+?)\s*\}\}/g;
  const key = s => String(s ?? '').trim().toLowerCase();
  const isRecord = o => o !== null && typeof o === 'object' && !Array.isArray(o);

  // ---------- making a template ----------
  // The board `board` of `doc` (null: the main board) as a new board document: its cards (the ones on it,
  // linked ones too) with everything inside them, the arrows between them, all its views, and the
  // properties and arrow types they use. `viewId`: the view the preview shows.
  function make(doc, board, { name, viewId } = {}) {
    const src = M.clone(doc), bkey = M.boardKey(board);
    const tops = M.boardCards(src, board || null);
    const ids = new Set();
    for (const c of tops) { ids.add(c.id); for (const d of M.descendants(src, c.id)) ids.add(d.id); }
    const cards = src.cards.filter(c => ids.has(c.id));
    const views = bkey === M.boardKey(src.board) ? { views: src.views, activeView: src.activeView }
      : src.boards?.[bkey] || (() => { const v = M.createView(src, 'Board'); return { views: [v], activeView: v.id }; })();
    // The properties in use: the title, the ones the views use, the ones with values, and what they refer to.
    const used = new Set([src.properties[0].id]);
    for (const v of views.views) {
      for (const k of ['x', 'y', 'color', 'total', 'inBox']) if (v[k] && M.prop(src, v[k])) used.add(v[k]);
      for (const id of v.labels || []) used.add(id);
      if (v.calc?.prop) used.add(v.calc.prop);
      for (const t of v.filter?.terms || []) used.add(t.prop);
      for (const id of Object.keys(v.hiddenKeys || {})) used.add(id);
      for (const id of Object.keys(v.dates || {})) used.add(id);
    }
    for (const c of cards) for (const p of src.properties) {
      const val = c.values[p.id];
      if (!M.isEmpty(val) && !(p.type === 'checkbox' && !val) && JSON.stringify(val) !== JSON.stringify(p.default)) used.add(p.id);
    }
    if (cards.some(T.isTodo)) for (const p of src.properties) if (T.isTodoProp(p)) used.add(p.id);
    if (cards.some(T.isProject)) for (const p of src.properties) if (T.isProjectProp(p)) used.add(p.id);
    for (const p of src.properties) if (used.has(p.id)) { if (p.per) used.add(p.per); if (p.deadline?.done) used.add(p.deadline.done); }
    const properties = src.properties.filter(p => used.has(p.id));
    for (const c of cards) {
      for (const pid of Object.keys(c.values)) if (!used.has(pid)) delete c.values[pid];
      if (tops.some(t => t.id === c.id)) delete c.parent;
      // Linked into boards inside the template stay linked; links to boards outside it are dropped.
      if (c.also) { c.also = c.also.map(b => b === bkey ? '' : b).filter(b => b === '' ? c.parent : ids.has(b)); if (!c.also.length) delete c.also; }
    }
    const connections = src.connections.filter(k => ids.has(k.from) && ids.has(k.to));
    const boards = {};
    for (const id of ids) if (src.boards?.[id]) boards[id] = src.boards[id];
    const out = M.validate({
      version: M.VERSION, properties, cards, views: views.views, activeView: viewId && views.views.some(v => v.id === viewId) ? viewId : views.activeView,
      connectionTypes: src.connectionTypes, connections, bothEnds: true,
      ...(Object.keys(boards).length ? { boards } : {}),
      ...(bkey ? (M.card(src, bkey)?.notes ? { notes: M.card(src, bkey).notes } : {}) : src.notes ? { notes: src.notes } : {})
    });
    out.template = { name: String(name || 'Template'), created: Date.now(), preview: '' };
    return out;
  }
  // A template's own main board (a template file saved while one of its inner boards was open has that
  // board's views in doc.views; the main board's are then in doc.boards['']).
  function mainOf(tpl) {
    const t = M.clone(tpl);
    if (t.board) M.enterBoard(t, null);
    return t;
  }
  const cardsOf = tpl => mainOf(tpl).cards;

  // ---------- what a template asks for ----------
  // The {{variables}} in its titles, text values, tags, notes and arrow texts, in order of first use.
  function variables(tpl) {
    const out = [];
    const scan = s => { for (const m of String(s ?? '').matchAll(VAR_RE)) if (!out.some(x => key(x) === key(m[1]))) out.push(m[1]); };
    for (const c of tpl.cards) for (const p of tpl.properties) {
      const v = c.values[p.id];
      if (p.type === 'text' || p.type === 'tags') (Array.isArray(v) ? v : M.isRange(v) ? [v.from, v.to] : [v]).forEach(scan);
    }
    for (const c of tpl.cards) scan(c.notes);
    for (const k of tpl.connections) scan(k.label);
    scan(tpl.notes);
    return out;
  }
  // The earliest date in a template (dates of its cards, and when repeating todos start), or ''.
  function earliest(tpl) {
    let first = '';
    const see = d => { if (d && (!first || d < first)) first = d; };
    const dateProps = tpl.properties.filter(p => p.type === 'date');
    for (const c of tpl.cards) {
      for (const p of dateProps) { const v = c.values[p.id]; if (Array.isArray(v)) v.forEach(see); else if (M.isRange(v)) see(v.from); else see(v); }
      if (c.recurrence?.startDate) see(c.recurrence.startDate);
    }
    return first;
  }
  const hasAssigned = tpl => tpl.cards.some(c => !M.isEmpty(c.values[T.ID.assigned]));
  const summary = tpl => { const t = mainOf(tpl); return { cards: t.cards.length, top: M.boardCards(t, null).length, views: t.views.length, arrows: t.connections.length }; };

  // ---------- inserting ----------
  const DAY = 864e5;
  const addDays = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
  const fill = (s, vars) => typeof s !== 'string' ? s : s.replace(VAR_RE, (m, n) => { const k = Object.keys(vars).find(x => key(x) === key(n)); return k !== undefined && String(vars[k]).trim() !== '' ? String(vars[k]) : m; });
  const untick = s => typeof s === 'string' ? s.replace(/^([ \t]*(?:[-*+][ \t]+)?)\[[xX]\]/gm, '$1[ ]') : s;

  // Copies template `tpl` into `doc`: onto board `target` (null: the main board; a card id: the board inside
  // that card). Options: `vars` { name: value }; `start` (ISO date: the template's earliest date moves there,
  // and every other date by as many days); `reset` (todos back to Todo, repeats from today, to-do boxes in
  // notes unticked); `clearAssigned`; `values` { propId: value } for the cards on the target board itself
  // (the box they go into). Returns { top: [ids], all: [ids], addedProps: [names] }.
  function insert(doc, tplIn, target = null, opts = {}) {
    const tpl = mainOf(tplIn), vars = opts.vars || {};
    target = target || null;
    // Properties: the title to the title, todo properties to their built-in ones, others by name and type.
    const P = new Map(), addedProps = [];
    for (const p of tpl.properties) {
      if (p.id === tpl.properties[0].id) { P.set(p.id, doc.properties[0].id); continue; }
      if (p.builtin) { T.ensureProp(doc, p.builtin); if (M.prop(doc, p.id)) { P.set(p.id, p.id); continue; } }
      const same = doc.properties.find(q => q !== doc.properties[0] && key(q.name) === key(p.name) && q.type === p.type && !(q.builtin && !p.builtin));
      if (same) {
        P.set(p.id, same.id);
        if (same.type === 'text' || same.type === 'tags') {
          for (const v of p.values) if (!same.values.includes(v)) same.values.push(v);
          for (const [k, c] of Object.entries(p.colors || {})) if (!same.colors[k]) same.colors[k] = c;
        }
        continue;
      }
      let name = p.name;
      if (doc.properties.some(q => key(q.name) === key(name))) name = p.name + ' (template)';
      for (let i = 2; doc.properties.some(q => key(q.name) === key(name)); i++) name = p.name + ' (template ' + i + ')';
      const np = M.createProperty(name, p.type, { values: p.values, colors: p.colors, bin: p.bin, multi: p.multi, totalSplit: p.totalSplit, default: p.default });
      doc.properties.push(np);
      for (const c of doc.cards) c.values[np.id] = M.clone(np.default);
      P.set(p.id, np.id);
      addedProps.push(name);
    }
    // What added properties refer to (per period of a date, deadline done-when).
    for (const p of tpl.properties) {
      const np = M.prop(doc, P.get(p.id));
      if (!np || np.id === p.id && p.builtin) continue;
      if (addedProps.includes(np.name)) {
        if (p.per && P.has(p.per)) np.per = P.get(p.per);
        if (p.deadline) np.deadline = p.deadline.done && P.has(p.deadline.done) ? { done: P.get(p.deadline.done), value: p.deadline.value } : { done: null, value: null };
      }
    }
    // Arrow types by name.
    const A = new Map();
    for (const t of tpl.connectionTypes) {
      const same = doc.connectionTypes.find(x => key(x.name) === key(t.name));
      if (same) A.set(t.id, same.id);
      else { const nt = { ...M.clone(t), id: M.uid('t') }; doc.connectionTypes.push(nt); A.set(t.id, nt.id); }
    }
    // Cards: new ids, values moved to the board's properties.
    const C = new Map(tpl.cards.map(c => [c.id, M.uid('c')]));
    const startShift = opts.start && earliest(tpl) ? daysBetween(earliest(tpl), opts.start) : 0;
    const moveDate = d => startShift && d ? addDays(d, startShift) : d;
    const top = [], all = [];
    const conv = (tp, v) => {
      if (M.isList(tp) && !Array.isArray(v)) v = M.isEmpty(v) ? [] : M.isRange(v) ? [v.from, v.to] : [v];
      if (!M.isList(tp) && Array.isArray(v)) v = v[0] ?? '';
      return M.normalize(M.vtype(tp), v);
    };
    for (const c of tpl.cards) {
      const nc = { ...M.clone(c), id: C.get(c.id), values: {} };
      for (const p of doc.properties) nc.values[p.id] = M.clone(p.default);
      for (const p of tpl.properties) {
        const tp = M.prop(doc, P.get(p.id));
        let v = M.clone(c.values[p.id]);
        if (p.type === 'date') v = Array.isArray(v) ? v.map(moveDate) : M.isRange(v) ? { from: moveDate(v.from), to: moveDate(v.to) } : moveDate(v);
        if (p.type === 'text' || p.type === 'tags') v = Array.isArray(v) ? v.map(x => fill(x, vars)) : M.isRange(v) ? { from: fill(v.from, vars), to: fill(v.to, vars) } : fill(v, vars);
        nc.values[tp.id] = conv(tp, v);
      }
      nc.notes = fill(c.notes, vars);
      if (c.parent && C.has(c.parent)) nc.parent = C.get(c.parent);
      else { if (target) nc.parent = target; else delete nc.parent; top.push(nc.id); }
      if (c.also) { nc.also = c.also.map(b => b === '' ? M.boardKey(target) : C.get(b)).filter(b => b !== undefined && b !== M.boardKey(nc.parent)); if (!nc.also.length) delete nc.also; }
      // The card's own "show" choices and amounts follow the properties.
      if (nc.show) {
        const s = nc.show;
        if (s.props) s.props = Object.fromEntries(Object.entries(s.props).filter(([id]) => P.has(id)).map(([id, on]) => [P.get(id), on]));
        if (s.dates) s.dates = Object.fromEntries(Object.entries(s.dates).filter(([id]) => P.has(id)).map(([id, f]) => [P.get(id), f]));
        if (s.colorBy && s.colorBy !== 'none') { if (P.has(s.colorBy)) s.colorBy = P.get(s.colorBy); else delete s.colorBy; }
      }
      if (nc.amounts) {
        const out = {};
        for (const [pid, m] of Object.entries(nc.amounts)) {
          if (!P.has(pid)) continue;
          const dp = tpl.properties.find(q => q.id === tpl.properties.find(x => x.id === pid)?.per), bin = dp?.bin || 'day';
          out[P.get(pid)] = Object.fromEntries(Object.entries(m).map(([k, n]) => [startShift ? Q.binKey(bin, addDays(Q.binStart(bin, k), startShift)) : k, n]));
        }
        nc.amounts = out;
      }
      if (nc.recurrence?.startDate) nc.recurrence.startDate = moveDate(nc.recurrence.startDate);
      if (opts.reset) {
        nc.notes = untick(nc.notes);
        if (T.isTodo(nc)) { nc.values[T.ID.status] = 'Todo'; delete nc.statusBeforeDone; delete nc.occurrenceStates; delete nc.doneAt; }
      }
      delete nc.ext; // a copy is not the project the approval system knows
      if (opts.clearAssigned && M.prop(doc, T.ID.assigned)) nc.values[T.ID.assigned] = M.emptyValue(M.vtype(M.prop(doc, T.ID.assigned)));
      if (opts.values && top.includes(nc.id)) for (const [pid, v] of Object.entries(opts.values)) if (M.prop(doc, pid) && v !== undefined) nc.values[pid] = conv(M.prop(doc, pid), v);
      doc.cards.push(nc);
      all.push(nc.id);
    }
    // A repeating todo that starts fresh takes its next date from today.
    if (opts.reset) for (const id of all) { const c = M.card(doc, id); if (T.isTodo(c) && c.recurrence) T.setRecurrence(doc, id, c.recurrence); }
    // Arrows between the copied cards.
    const K = new Map();
    for (const k of tpl.connections) {
      const nk = { ...M.clone(k), id: M.uid('a'), from: C.get(k.from), to: C.get(k.to), type: A.get(k.type) };
      if (k.label) nk.label = fill(k.label, vars);
      doc.connections.push(nk);
      K.set(k.id, nk.id);
    }
    // Views: the board inside the target card gets the template's views (added to its own when it already
    // has cards); the open board keeps its views. Boards inside the copied cards keep theirs.
    const remap = v => remapView(v, P, A, C, K);
    doc.boards ||= {};
    const tkey = M.boardKey(target);
    if (tkey !== M.boardKey(doc.board)) {
      const had = doc.boards[tkey], fresh = tpl.views.map(remap);
      const active = fresh[tpl.views.findIndex(v => v.id === tpl.activeView)] || fresh[0];
      const busy = had && doc.cards.some(c => !all.includes(c.id) && M.onBoard(c, target));
      if (!had || !busy) doc.boards[tkey] = { views: fresh, activeView: active.id };
      else { for (const v of fresh) { if (had.views.some(x => x.name === v.name)) v.name += ' (template)'; had.views.push(v); } }
    }
    for (const [oldId, b] of Object.entries(tpl.boards || {})) {
      if (!C.has(oldId)) continue;
      const views = b.views.map(remap);
      doc.boards[C.get(oldId)] = { views, activeView: views[b.views.findIndex(v => v.id === b.activeView)]?.id || views[0].id };
    }
    if (!Object.keys(doc.boards).length) delete doc.boards;
    M.syncViews(doc); // saved views are shared by every board of the file
    return { top, all, addedProps };
  }

  // A view copied into another board: its properties, arrow types, cards and arrows renamed.
  function remapView(v0, P, A, C, K) {
    const v = M.clone(v0);
    v.id = M.uid('v');
    delete v.base;
    const ax = id => !id ? null : String(id).startsWith(Q.ARROW_AXIS) ? (A.has(id.slice(Q.ARROW_AXIS.length)) ? Q.ARROW_AXIS + A.get(id.slice(Q.ARROW_AXIS.length)) : null) : P.get(id) ?? null;
    v.x = ax(v.x); v.y = ax(v.y);
    v.color = v.color ? P.get(v.color) ?? null : null;
    if (v.total && v.total !== M.COUNT) v.total = P.get(v.total) ?? null;
    if (v.inBox !== 'manual') v.inBox = P.get(v.inBox) ?? 'manual';
    v.labels = (v.labels || []).filter(id => P.has(id)).map(id => P.get(id));
    if (v.filter) v.filter.terms = (v.filter.terms || []).filter(t => P.has(t.prop)).map(t => ({ ...t, prop: P.get(t.prop) }));
    v.arrows = Object.fromEntries(Object.entries(v.arrows || {}).filter(([id]) => A.has(id)).map(([id, s]) => [A.get(id), s]));
    if (v.arrowType) v.arrowType = A.get(v.arrowType) || v.arrowType;
    if (v.calc) v.calc = P.has(v.calc.prop) && A.has(v.calc.arrows) ? { ...v.calc, prop: P.get(v.calc.prop), arrows: A.get(v.calc.arrows) } : null;
    const byProp = m => m ? Object.fromEntries(Object.entries(m).filter(([id]) => P.has(id)).map(([id, x]) => [P.get(id), x])) : m;
    if (v.hiddenKeys) v.hiddenKeys = byProp(v.hiddenKeys);
    if (v.dates) v.dates = byProp(v.dates);
    if (v.limits) v.limits = Object.fromEntries(Object.entries(v.limits).map(([k, n]) => { const [pid, val] = k.split('\u0001'); return P.has(pid) ? [P.get(pid) + '\u0001' + val, n] : null; }).filter(Boolean));
    if (v.hiddenCards) v.hiddenCards = v.hiddenCards.filter(id => C.has(id)).map(id => C.get(id));
    const pkey = k => k.split('|').map(x => x === '-' ? '-' : ax(x) || '-').join('|');
    const cardKey = k => { const [id, ...rest] = k.split('@'); return C.has(id) ? [C.get(id), ...rest].join('@') : null; };
    if (v.positions) v.positions = Object.fromEntries(Object.entries(v.positions).map(([k, m]) => [pkey(k), Object.fromEntries(Object.entries(m).map(([ck, pos]) => [cardKey(ck), pos]).filter(([ck]) => ck))]));
    else v.positions = {};
    if (v.labelPos) v.labelPos = Object.fromEntries(Object.entries(v.labelPos).map(([k, m]) => [pkey(k), Object.fromEntries(Object.entries(m).filter(([id]) => K.has(id)).map(([id, o]) => [K.get(id), o]))]));
    M.markSaved(v);
    return v;
  }

  // ---------- template files ----------
  // A safe file name for a template's name.
  const fileNameOf = name => String(name || 'Template').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) + '.board.json';
  // Reads a template file's text (after the lock is taken off): the validated board with its `template`
  // record (one is made for a plain board file).
  function read(text, fileName = '') {
    const data = JSON.parse(text);
    const meta = isRecord(data.template) ? data.template : null;
    const doc = M.validate(data);
    doc.template = { name: String(meta?.name || fileName.replace(/\.board\.json$|\.json$/i, '') || 'Template'), created: +meta?.created || 0, preview: typeof meta?.preview === 'string' ? meta.preview : '' };
    return doc;
  }

  return { make, mainOf, cardsOf, variables, earliest, hasAssigned, summary, insert, remapView, fileNameOf, read, VAR_RE };
})();
if (typeof module !== 'undefined') module.exports = BoardTemplates;

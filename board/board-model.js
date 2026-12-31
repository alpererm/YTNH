'use strict';
// Board data model: schema, validation, commands and undo history. No DOM access.
const BoardModel = (() => {
  const VERSION = 1;
  const TYPES = ['text', 'number', 'date', 'checkbox', 'tags'];
  const BINS = ['day', 'week', 'month', 'quarter', 'year'];
  const PALETTE = ['#f6c38b', '#f4a7b9', '#ffe27a', '#a8e0a1', '#9fd0f2', '#c9b6f2', '#f2b48e', '#b2e0d2', '#e6cba8', '#d3d7de'];
  let seq = 0;
  const uid = prefix => prefix + Date.now().toString(36) + (seq++).toString(36) + Math.random().toString(36).slice(2, 6);
  const clone = value => JSON.parse(JSON.stringify(value));

  const emptyValue = type => type === 'checkbox' ? false : type === 'tags' || type === 'dates' ? [] : type === 'number' ? null : '';
  // #158: a text property can allow several values ("multi"); its values are lists, like tags. The built-in
  // Scheduled date can too (YTNH's several scheduled dates): its values are then sorted lists of dates.
  const multiDates = p => !!p && p.type === 'date' && !!p.multi;
  const isList = p => !!p && (p.type === 'tags' || (p.type === 'text' && !!p.multi) || multiDates(p));
  const vtype = p => multiDates(p) ? 'dates' : isList(p) ? 'tags' : p.type;
  const isEmpty = v => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
  // A range value { from, to } makes a card span several boxes on that property's axis.
  const isRange = v => v !== null && typeof v === 'object' && !Array.isArray(v) && 'from' in v;
  const rangeTypes = ['text', 'number', 'date'];
  const startOf = v => isRange(v) ? v.from : v;

  function parseDate(raw) {
    if (raw === null || raw === undefined) return '';
    const s = String(raw).trim();
    if (!s) return '';
    let y, m, d, hit;
    if ((hit = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) [, y, m, d] = hit;
    else if ((hit = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s))) [, d, m, y] = hit; // day first
    else return '';
    const date = new Date(Date.UTC(+y, +m - 1, +d));
    if (date.getUTCFullYear() !== +y || date.getUTCMonth() !== +m - 1 || date.getUTCDate() !== +d) return '';
    return date.toISOString().slice(0, 10);
  }

  // Converts any raw input (form text, CSV cell, older value) to the stored form for a type.
  function normalize(type, raw) {
    if (isRange(raw)) {
      if (!rangeTypes.includes(type)) return normalize(type, raw.from);
      let from = normalize(type, raw.from), to = normalize(type, raw.to);
      if (isEmpty(from) || isEmpty(to) || from === to) return isEmpty(from) ? to : from;
      if (type !== 'text' && from > to) [from, to] = [to, from];
      return { from, to };
    }
    switch (type) {
      case 'number': {
        if (raw === null || raw === undefined || String(raw).trim() === '') return null;
        const n = Number(String(raw).trim().replace(',', '.'));
        return Number.isFinite(n) ? n : null;
      }
      case 'checkbox': return raw === true || raw === 1 || /^(true|yes|y|1|x|✓)$/i.test(String(raw ?? '').trim());
      case 'tags': {
        const list = Array.isArray(raw) ? raw : String(raw ?? '').split(/[,;]/);
        return [...new Set(list.map(s => String(s).trim()).filter(Boolean))];
      }
      case 'date': return parseDate(raw);
      case 'dates': {
        const list = Array.isArray(raw) ? raw : isEmpty(raw) ? [] : String(raw).split(/[,;]/);
        return [...new Set(list.map(d => parseDate(isRange(d) ? d.from : d)).filter(Boolean))].sort();
      }
      default: return raw === null || raw === undefined ? '' : String(raw);
    }
  }

  function createProperty(name, type = 'text', extra = {}) {
    if (!TYPES.includes(type)) throw Error('Unknown property type: ' + type);
    return {
      id: extra.id || uid('p'), name: String(name), type,
      default: normalize(type, extra.default ?? emptyValue(type)),
      values: (extra.values || []).map(String), // ordered predefined values (text properties)
      colors: { ...(extra.colors || {}) }, // value key -> colour, any type
      totalSplit: !!extra.totalSplit, // number properties: split a spanning card's value across its boxes
      multi: (type === 'text' || type === 'date') && !!extra.multi, // #158: several values of the list per card (dates: Scheduled only)
      per: type === 'number' && typeof extra.per === 'string' ? extra.per : null, // #108: number properties: one amount per period of this date property
      deadline: type === 'date' && extra.deadline ? extra.deadline : null, // date properties: a deadline { done: propId, value } (late when past and not done)
      bin: BINS.includes(extra.bin) ? extra.bin : 'day' // date properties: group into day/week/month/quarter/year
    };
  }

  function createView(doc, name = 'View') {
    const props = doc.properties;
    const pick = type => props.find((p, i) => i > 0 && p.type === type);
    const x = pick('text') || null;
    const y = props.find((p, i) => i > 0 && p.type === 'text' && p !== x) || null;
    return {
      id: uid('v'), name, x: x ? x.id : null, y: y ? y.id : null, inBox: 'manual',
      color: x ? x.id : null, labels: [], total: null,
      filter: { text: '', terms: [], match: 'all' }, positions: {},
      arrows: {}, // arrow type id -> 'show' | 'fade' | 'hide' (missing = show)
      arrowType: doc.connectionTypes?.[0]?.id || 'before', // type used for new arrows
      calc: null // calculation along arrows: { prop, arrows, mode, dir }
    };
  }

  const DASHES = ['solid', 'dashed', 'dotted'];
  const defaultArrowTypes = () => [
    { id: 'before', name: 'Before', color: '#3d5a80', dash: 'solid', heads: 'one', ordered: true },
    { id: 'relates', name: 'Relates to', color: '#8a8f86', dash: 'dashed', heads: 'one', ordered: false },
    { id: 'both', name: 'Both ends', color: '#7a5c8e', dash: 'solid', heads: 'both', ordered: false }
  ];

  function blank() {
    const title = createProperty('Title', 'text', { id: 'title' });
    const status = createProperty('Status', 'text', { values: ['todo', 'doing', 'done'], default: 'todo' });
    const doc = { version: VERSION, properties: [title, status], cards: [], views: [], activeView: null, connectionTypes: defaultArrowTypes(), connections: [], bothEnds: true };
    const view = createView(doc, 'Board');
    view.y = null;
    doc.views.push(view);
    doc.activeView = view.id;
    markSaved(view);
    return doc;
  }

  function sample() {
    const doc = { version: VERSION, properties: [], cards: [], views: [], activeView: null, connectionTypes: defaultArrowTypes(), connections: [], bothEnds: true };
    const P = (n, t, e) => { const p = createProperty(n, t, e); doc.properties.push(p); return p; };
    const title = P('Title', 'text', { id: 'title' });
    const status = P('Status', 'text', { values: ['todo', 'doing', 'done', 'blocked'], default: 'todo' });
    const who = P('Assigned to', 'text', { values: ['Alice', 'Bob', 'Charlie'] });
    const prio = P('Priority', 'text', { values: ['high', 'medium', 'low'], default: 'medium',
      colors: { high: '#f6b08a', medium: '#f7d47a', low: '#b9dfa9' } });
    const due = P('Due', 'date', { bin: 'week' });
    const cost = P('Cost', 'number', { default: 0 });
    const area = P('Area', 'tags', { values: ['frontend', 'backend', 'infra', 'docs'] });
    const rows = [
      ['Design login page', 'todo', 'Alice', 'high', { from: '2026-12-07', to: '2026-12-18' }, 300],
      ['Build API', 'doing', 'Bob', 'medium', { from: '2026-11-30', to: '2026-12-11' }, 500],
      ['Write tests', 'done', 'Charlie', 'low', '2026-11-27', 200],
      ['Set up CI', 'doing', 'Charlie', 'medium', '2026-12-02', 150],
      ['Review copy', 'todo', 'Bob', 'low', '2026-12-16', 80],
      ['Fix sign-up bug', 'blocked', 'Alice', 'high', '2026-11-30', 120]
    ];
    const made = rows.map(r => addCard(doc, { [title.id]: r[0], [status.id]: r[1], [who.id]: r[2], [prio.id]: r[3], [due.id]: r[4], [cost.id]: r[5] }));
    const byTitle = t => made.find(c => c.values[title.id] === t).id;
    // Tags: "Fix sign-up bug" has two tags that are not next to each other, so the "By area" view shows
    // it twice, as linked copies; "Build API" has neighbouring tags and is one stretched card.
    const tagsOf = { 'Design login page': ['frontend'], 'Build API': ['backend', 'infra'], 'Write tests': ['backend'],
      'Set up CI': ['infra'], 'Review copy': ['docs'], 'Fix sign-up bug': ['frontend', 'infra'] };
    for (const c of made) c.values[area.id] = tagsOf[c.values[title.id]];
    addConnection(doc, byTitle('Build API'), byTitle('Write tests'), 'before');
    addConnection(doc, byTitle('Set up CI'), byTitle('Write tests'), 'before');
    addConnection(doc, byTitle('Design login page'), byTitle('Fix sign-up bug'), 'relates');
    const timeline = { ...createView(doc, 'Timeline by week'), x: due.id, y: who.id, color: status.id, labels: [status.id], total: null };
    const view = { ...createView(doc, 'Status × People'), x: status.id, y: who.id, color: prio.id, labels: [due.id], total: cost.id };
    const byArea = { ...createView(doc, 'By area'), x: area.id, y: who.id, color: status.id, labels: [status.id], total: null };
    doc.views.push(view, timeline, byArea);
    for (const v of doc.views) markSaved(v);
    doc.activeView = view.id;
    return doc;
  }

  // Validates and repairs a loaded document. Throws when the shape is unusable.
  // A card's (or the board's) files list [{ href, label }] and details { href: { added, notes, from, extra } };
  // both left out while empty.
  const FILE_HREF = /^(?:files\/[^\s()<>]+|local:[^\s()<>]+|file:\/\/[^\s()<>]+)$/i;
  function cleanFiles(o) {
    const rec = x => x !== null && typeof x === 'object' && !Array.isArray(x);
    if (Array.isArray(o.files)) {
      const seen = new Set();
      o.files = o.files.filter(f => rec(f) && typeof f.href === 'string' && FILE_HREF.test(f.href) && !seen.has(f.href) && seen.add(f.href))
        .map(f => ({ href: f.href, label: typeof f.label === 'string' && f.label ? f.label : f.href.split('/').pop() }));
    }
    if (!o.files?.length) delete o.files;
    if (rec(o.fileInfo)) {
      const out = {};
      for (const [k, v] of Object.entries(o.fileInfo)) {
        if (!FILE_HREF.test(k) || !rec(v)) continue;
        const x = {};
        // added: stamped; date: one you set (YYYY-MM-DD); name: the name in the Files list; hidden: 'true' when
        // taken off the Files list (it stays in the notes). notes/from: the old built-in fields (moved below).
        for (const f of ['added', 'notes', 'from', 'name']) if (typeof v[f] === 'string' && v[f]) x[f] = v[f];
        if (typeof v.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.date)) x.date = v.date;
        if (v.hidden === 'true' || v.hidden === true) x.hidden = 'true';
        if (rec(v.extra)) { const e = Object.fromEntries(Object.entries(v.extra).filter(([, t]) => typeof t === 'string' && t)); if (Object.keys(e).length) x.extra = e; }
        if (Object.keys(x).length) out[k] = x;
      }
      o.fileInfo = out;
    }
    if (!o.fileInfo || !Object.keys(o.fileInfo).length) delete o.fileInfo;
  }
  // Notes and From were built-in fields of the Files tab; as in YTNH, their values move into ordinary fields of
  // those names (every card of the board file has the fields).
  function migrateFileFields(doc) {
    const owners = [doc, ...doc.cards], cols = doc.fileColumns || [];
    for (const [key, name] of [['notes', 'Notes'], ['from', 'From']]) {
      if (!owners.some(o => Object.values(o.fileInfo || {}).some(i => i[key]))) continue;
      if (!cols.some(c => c.id === key)) cols.push({ id: key, name });
      for (const o of owners) for (const i of Object.values(o.fileInfo || {})) if (i[key]) { i.extra ??= {}; i.extra[key] ??= i[key]; delete i[key]; }
    }
    if (cols.length) doc.fileColumns = cols;
  }
  // The date a picture or file was added: stamped when it first appears in `o`'s notes (before → after) or list.
  function stampFiles(o, hrefsBefore, hrefsAfter, now = new Date().toISOString()) {
    const old = new Set(hrefsBefore);
    for (const href of hrefsAfter) {
      if (old.has(href)) continue;
      o.fileInfo ??= {};
      const info = o.fileInfo[href] ??= {};
      if (!info.added) info.added = now;
    }
  }
  function validate(input) {
    const fail = detail => { throw Error('Not a valid board file: ' + detail + '.'); };
    const record = o => o !== null && typeof o === 'object' && !Array.isArray(o);
    if (!record(input)) fail('expected an object');
    if (input.version !== VERSION) fail('unsupported version ' + input.version);
    if (!Array.isArray(input.properties) || !input.properties.length) fail('no properties');
    if (!Array.isArray(input.cards)) fail('no cards list');
    const doc = clone(input);
    // #176: notes for the board itself; left out while empty.
    if (typeof doc.notes !== 'string' || !doc.notes.trim()) delete doc.notes;
    // Files: the board's own list (files added without being in the notes), their details, the extra columns
    // of the Files tab, and the name of the folder next to the board file they are kept in.
    cleanFiles(doc);
    if (Array.isArray(doc.fileColumns)) doc.fileColumns = doc.fileColumns.filter(c => record(c) && typeof c.id === 'string' && c.id && typeof c.name === 'string').map(c => ({ id: c.id, name: c.name }));
    if (!doc.fileColumns?.length) delete doc.fileColumns;
    if (typeof doc.filesFolder !== 'string' || !doc.filesFolder.trim() || /[\\/:*?"<>|]/.test(doc.filesFolder)) delete doc.filesFolder;
    const ids = new Set();
    for (const p of doc.properties) {
      if (!record(p) || typeof p.id !== 'string' || !p.id || ids.has(p.id)) fail('bad property id');
      if (!TYPES.includes(p.type)) fail('bad property type ' + p.type);
      ids.add(p.id);
      p.name = String(p.name ?? p.id);
      p.values = Array.isArray(p.values) ? p.values.map(String) : [];
      p.colors = record(p.colors) ? p.colors : {};
      p.multi = (p.type === 'text' || (p.type === 'date' && p.id === 'todo-scheduled' && p.builtin === 'scheduled')) && p.multi === true; // #158
      p.default = normalize(vtype(p), isList(p) ? p.default : startOf(p.default));
      p.totalSplit = !!p.totalSplit;
      if (!BINS.includes(p.bin)) p.bin = 'day';
      // Built-in todo and project properties (board-todo.js) are marked with their role.
      if (!(typeof p.builtin === 'string' && (p.id === 'todo-' + p.builtin || p.id === 'proj-' + p.builtin))) delete p.builtin;
    }
    for (const p of doc.properties) p.per = p.type === 'number' && doc.properties.some(d => d.id === p.per && d.type === 'date') ? p.per : null;
    for (const p of doc.properties) p.deadline = validDeadline(doc, p, p.deadline);
    const perProps = new Set(doc.properties.filter(p => p.per).map(p => p.id));
    const cardIds = new Set();
    for (const c of doc.cards) {
      if (!record(c) || typeof c.id !== 'string' || cardIds.has(c.id)) fail('bad card id');
      cardIds.add(c.id);
      c.values = record(c.values) ? c.values : {};
      for (const p of doc.properties) c.values[p.id] = normalize(vtype(p), c.values[p.id] ?? p.default);
      for (const k of Object.keys(c.values)) if (!ids.has(k)) delete c.values[k];
      c.notes = typeof c.notes === 'string' ? c.notes : '';
      c.links = Array.isArray(c.links) ? c.links.filter(l => record(l) && normalizeUrl(l.url)).map(l => ({ url: normalizeUrl(l.url), name: String(l.name || linkName(l.url)) })) : [];
      c.image = typeof c.image === 'string' && c.image.startsWith('data:image/') ? c.image : '';
      cleanFiles(c);
      // #150: the card's own "Show on card" choices; left out when it has none.
      const show = cleanShow(doc, c.show);
      if (show) c.show = show; else delete c.show;
      // #108: amounts per period { propId: { periodKey: number } } for number properties counted per period.
      const amounts = {};
      if (record(c.amounts)) for (const [pid, m] of Object.entries(c.amounts)) {
        if (!perProps.has(pid) || !record(m)) continue;
        const kept = Object.fromEntries(Object.entries(m).filter(([, n]) => typeof n === 'number' && Number.isFinite(n)));
        if (Object.keys(kept).length) amounts[pid] = kept;
      }
      if (Object.keys(amounts).length) c.amounts = amounts; else delete c.amounts;
      // A card is a note (left out), a todo or a project; a todo can repeat (YTNH's recurrence and the status
      // of each occurrence that was finished).
      if (c.kind !== 'todo' && c.kind !== 'project') delete c.kind;
      const todo = c.kind === 'todo';
      const rec = todo ? cleanRecurrence(c.recurrence) : null;
      if (rec) c.recurrence = rec; else delete c.recurrence;
      // A todo ticked Done remembers the status it had (Waiting for, On hold, Cancelled), for un-ticking.
      if (!(todo && ['Waiting for', 'On hold', 'Cancelled'].includes(c.statusBeforeDone))) delete c.statusBeforeDone;
      // The day a todo was marked Done (for "Done this week" and progress over time).
      if (!(todo && c.values['todo-status'] === 'Done' && typeof c.doneAt === 'string' && parseDate(c.doneAt) === c.doneAt)) delete c.doneAt;
      // A project fed by another system (the approval system): its id there and the fields it owns.
      if (c.kind === 'project' && record(c.ext) && typeof c.ext.system === 'string' && c.ext.system && typeof c.ext.id === 'string' && c.ext.id) {
        c.ext = { system: c.ext.system, id: c.ext.id, owns: Array.isArray(c.ext.owns) ? [...new Set(c.ext.owns.filter(k => ids.has(k) && k !== doc.properties[0].id))] : [],
          ...(typeof c.ext.syncedAt === 'string' ? { syncedAt: c.ext.syncedAt } : {}) };
      } else delete c.ext;
      if (rec && record(c.occurrenceStates)) c.occurrenceStates = Object.fromEntries(Object.entries(c.occurrenceStates).filter(([d, st]) => parseDate(d) === d && typeof st === 'string'));
      else delete c.occurrenceStates;
    }
    // Cards inside cards: `parent` is the card a card sits in (none: the main board); `also` lists other
    // boards it is linked into ('' is the main board). A parent that is missing, or that would put a card
    // inside itself, is dropped.
    for (const c of doc.cards) {
      if (typeof c.parent !== 'string' || !cardIds.has(c.parent) || c.parent === c.id) delete c.parent;
      if (Array.isArray(c.also)) c.also = [...new Set(c.also.filter(b => typeof b === 'string' && (b === '' || cardIds.has(b)) && b !== c.id && b !== (c.parent || '')))];
      if (!c.also?.length) delete c.also;
      // Made from a to-do line in notes: the card whose notes (none: the board's notes) and the line's text.
      if (record(c.from) && typeof c.from.line === 'string' && (c.from.card === undefined || (typeof c.from.card === 'string' && cardIds.has(c.from.card) && c.from.card !== c.id))) c.from = c.from.card ? { card: c.from.card, line: c.from.line } : { line: c.from.line };
      else delete c.from;
    }
    const parentOf = new Map(doc.cards.map(c => [c.id, c.parent]));
    for (const c of doc.cards) {
      const seen = new Set([c.id]);
      for (let p = c.parent; p; p = parentOf.get(p)) { if (seen.has(p)) { delete c.parent; parentOf.delete(c.id); break; } seen.add(p); }
    }
    // The views of one board (the open one, or one kept aside in doc.boards).
    const checkViews = views => { for (const v of views) {
      if (!record(v) || typeof v.id !== 'string') fail('bad view');
      for (const k of ['x', 'y', 'color', 'total']) if (v[k] && !ids.has(v[k]) && !(k !== 'color' && k !== 'total' && String(v[k]).startsWith('arrows:')) && !(k === 'total' && v[k] === COUNT)) v[k] = null;
      // Optional settings, left out while they have their default value (so older saved views stay unchanged).
      if (record(v.hideEmpty) && (v.hideEmpty.x === true || v.hideEmpty.y === true)) v.hideEmpty = { x: v.hideEmpty.x === true, y: v.hideEmpty.y === true }; else delete v.hideEmpty;
      if (!['compact', 'full', 'all'].includes(v.cardSize)) delete v.cardSize;
      if (v.hideTitle !== true) delete v.hideTitle;
      if (typeof v.owner !== 'string' || !v.owner.trim()) delete v.owner; // later: a view only its owner sees
      if (v.forProjects !== true) delete v.forProjects; // later: a default view for projects
      // #115: text sizes, whole pixels from 9 to 32; left out when none is set.
      if (record(v.fonts)) {
        const f = {};
        for (const k of ['axis', 'head', 'title', 'field', 'total', 'notes', 'arrow']) if (Number.isInteger(v.fonts[k]) && v.fonts[k] >= (k === 'arrow' ? 8 : 9) && v.fonts[k] <= 32) f[k] = v.fonts[k]; // #184: arrows down to 8 px
        if (Object.keys(f).length) v.fonts = f; else delete v.fonts;
      } else delete v.fonts;
      // #146 property names hidden on cards, #149 notes shown on cards, #151 how dates show on cards,
      // #152 frozen headers; all left out while they have their default.
      // #154: values hidden as columns or rows, per axis property { propId: [key] }.
      if (record(v.hiddenKeys)) {
        const hk = {};
        for (const [pid, keys] of Object.entries(v.hiddenKeys)) if (ids.has(pid) && Array.isArray(keys)) { const k = [...new Set(keys.filter(x => typeof x === 'string'))]; if (k.length) hk[pid] = k; }
        if (Object.keys(hk).length) v.hiddenKeys = hk; else delete v.hiddenKeys;
      } else delete v.hiddenKeys;
      // #177: cards hidden in this view; left out when none.
      if (Array.isArray(v.hiddenCards)) { const hc = [...new Set(v.hiddenCards.filter(id => cardIds.has(id)))]; if (hc.length) v.hiddenCards = hc; else delete v.hiddenCards; } else delete v.hiddenCards;
      if (v.hideNames !== true) delete v.hideNames;
      if (v.showNotes !== true) delete v.showNotes;
      const dates = cleanDates(doc, v.dates);
      if (dates) v.dates = dates; else delete v.dates;
      if (record(v.freeze) && (v.freeze.x === true || v.freeze.y === true)) v.freeze = { x: v.freeze.x === true, y: v.freeze.y === true }; else delete v.freeze;
      // #142: grid lines; each setting is left out while it has its default (1 px, solid, theme colour).
      if (record(v.lines)) {
        const l = {};
        if (Number.isInteger(v.lines.width) && v.lines.width >= 0 && v.lines.width <= 6 && v.lines.width !== 1) l.width = v.lines.width;
        if (['dashed', 'dotted'].includes(v.lines.style)) l.style = v.lines.style;
        if (typeof v.lines.color === 'string' && /^#[0-9a-f]{6}$/i.test(v.lines.color)) l.color = v.lines.color.toLowerCase();
        if (Object.keys(l).length) v.lines = l; else delete v.lines;
      } else delete v.lines;
      if (record(v.limits)) {
        const lim = {};
        for (const [k, n] of Object.entries(v.limits)) if (Number.isInteger(n) && n > 0) lim[k] = n;
        if (Object.keys(lim).length) v.limits = lim; else delete v.limits;
      } else delete v.limits;
      if (v.inBox !== 'manual' && !ids.has(v.inBox)) v.inBox = 'manual';
      v.labels = Array.isArray(v.labels) ? v.labels.filter(id => ids.has(id)) : [];
      v.filter = record(v.filter) ? v.filter : { text: '', terms: [] };
      v.filter.text = String(v.filter.text || '');
      v.filter.terms = Array.isArray(v.filter.terms) ? v.filter.terms.filter(t => record(t) && ids.has(t.prop)) : [];
      v.filter.match = v.filter.match === 'any' ? 'any' : 'all';
      for (const k of ['hideInactive', 'hideRepeating']) if (v.filter[k] !== true) delete v.filter[k];
      v.positions = record(v.positions) ? v.positions : {};
      // Header sizes (#83) and text directions (#84).
      if (record(v.headers)) {
        const hd = {};
        for (const k of ['colAxisH', 'colHeadH', 'rowAxisW', 'rowHeadW']) if (Number.isFinite(v.headers[k])) hd[k] = Math.min(480, Math.max(18, Math.round(v.headers[k])));
        if (record(v.headers.rot)) {
          hd.rot = {};
          for (const k of ['xName', 'xValues', 'yName', 'yValues']) if (['h', 'v'].includes(v.headers.rot[k])) hd.rot[k] = v.headers.rot[k];
        }
        if (record(v.headers.hidden)) {
          hd.hidden = {};
          for (const k of ['xName', 'xValues', 'yName', 'yValues']) if (v.headers.hidden[k] === true) hd.hidden[k] = true;
        }
        v.headers = hd;
      } else delete v.headers;
    } };
    if (!Array.isArray(doc.views)) doc.views = [];
    checkViews(doc.views);
    // Boards inside cards: the card the open board belongs to (none: the main board), and the views of the
    // boards that are not open, by card id ('' for the main board).
    if (typeof doc.board !== 'string' || !cardIds.has(doc.board)) delete doc.board;
    const boards = {};
    if (record(doc.boards)) for (const [key, b] of Object.entries(doc.boards)) {
      if ((key !== '' && !cardIds.has(key)) || key === (doc.board || '') || !record(b) || !Array.isArray(b.views) || !b.views.length) continue;
      checkViews(b.views);
      if (!b.views.some(v => v.id === b.activeView)) b.activeView = b.views[0].id;
      boards[key] = { views: b.views, activeView: b.activeView };
    }
    if (Object.keys(boards).length) doc.boards = boards; else delete doc.boards;
    if (!doc.views.length) doc.views.push(createView(doc, 'Board'));
    if (!doc.views.some(v => v.id === doc.activeView)) doc.activeView = doc.views[0].id;
    syncViews(doc);
    // Portfolio planning (board-portfolio.js): the file's roles, people and templates, and each project's plan.
    const PF = typeof BoardPortfolio !== 'undefined' ? BoardPortfolio : null;
    if (PF) PF.clean(doc);
    // Arrows (connections between cards) and their types.
    if (!Array.isArray(doc.connectionTypes)) doc.connectionTypes = defaultArrowTypes();
    const typeIds = new Set();
    doc.connectionTypes = doc.connectionTypes.filter(t => record(t) && typeof t.id === 'string' && !typeIds.has(t.id) && typeIds.add(t.id));
    for (const t of doc.connectionTypes) {
      t.name = String(t.name || 'Arrow');
      t.color = /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : '#3d5a80';
      if (!DASHES.includes(t.dash)) t.dash = 'solid';
      t.heads = t.heads === 'both' ? 'both' : 'one';
      // An ordered type means "comes before": its arrows are checked against the deadline dates.
      t.ordered = typeof t.ordered === 'boolean' ? t.ordered : t.id === 'before';
    }
    if (!doc.connectionTypes.length) doc.connectionTypes = defaultArrowTypes();
    // Boards made before "Both ends" was a default get it once (unless they already have a two-headed type);
    // the flag keeps it from coming back after it is deleted.
    if (!doc.bothEnds) {
      if (!doc.connectionTypes.some(t => t.heads === 'both')) {
        const t = defaultArrowTypes().find(x => x.heads === 'both');
        if (doc.connectionTypes.some(x => x.id === t.id)) t.id = uid('t');
        doc.connectionTypes.push(t);
      }
      doc.bothEnds = true;
    }
    doc.connections = (Array.isArray(doc.connections) ? doc.connections : [])
      .filter(c => record(c) && typeof c.id === 'string' && cardIds.has(c.from) && cardIds.has(c.to) && c.from !== c.to && doc.connectionTypes.some(t => t.id === c.type));
    for (const k of doc.connections) {
      setConnectionSides(k, { fromSide: k.fromSide ?? null, toSide: k.toSide ?? null });
      setLabelText(k, k.label); // #165
    }
    const connIds = new Set(doc.connections.map(k => k.id));
    for (const v of allViews(doc)) {
      v.arrows = record(v.arrows) ? v.arrows : {};
      for (const k of Object.keys(v.arrows)) if (!['show', 'fade', 'hide'].includes(v.arrows[k])) delete v.arrows[k];
      if (!doc.connectionTypes.some(t => t.id === v.arrowType)) v.arrowType = doc.connectionTypes[0].id;
      // #165: text on arrows: shown ('show', left out), only on hover or for the selected arrow, or hidden.
      if (!['hover', 'hide'].includes(v.arrowLabels)) delete v.arrowLabels;
      // #165: where a moved label sits, per arrangement of columns and rows (like card positions):
      // { "<x>|<y>": { arrowId: { dx, dy } } }, its offset from its place on the arrow.
      if (record(v.labelPos)) {
        const out = {};
        for (const [pk, m] of Object.entries(v.labelPos)) {
          if (!record(m)) continue;
          const keep = {};
          for (const [id, o] of Object.entries(m)) if (connIds.has(id) && record(o) && Number.isFinite(o.dx) && Number.isFinite(o.dy)) keep[id] = clampLabel(o);
          if (Object.keys(keep).length) out[pk] = keep;
        }
        if (Object.keys(out).length) v.labelPos = out; else delete v.labelPos;
      } else delete v.labelPos;
      for (const k of ['x', 'y']) if (String(v[k] || '').startsWith('arrows:') && !doc.connectionTypes.some(t => 'arrows:' + t.id === v[k])) v[k] = null;
      // Calculation along arrows (optional).
      const c = v.calc;
      if (c && !(record(c) && ids.has(c.prop) && doc.connectionTypes.some(t => t.id === c.arrows) && ['max', 'sum', 'min'].includes(c.mode) && ['forward', 'backward'].includes(c.dir))) v.calc = null;
      if (!c) v.calc = null;
    }
    // A view without a saved state counts as saved as it is now (#88).
    for (const v of allViews(doc)) if (typeof v.base !== 'string') markSaved(v);
    migrateFileFields(doc);
    return doc;
  }

  const prop = (doc, id) => doc.properties.find(p => p.id === id) || null;
  const card = (doc, id) => doc.cards.find(c => c.id === id) || null;
  const activeView = doc => doc.views.find(v => v.id === doc.activeView) || doc.views[0];

  // A YTNH repeat rule, cleaned (null when it is not valid): daily, weekdays, weekly (on some weekdays) or
  // monthly (on a day of the month, or e.g. "the last weekday"), every `interval`, from `startDate`.
  function cleanRecurrence(r) {
    if (!r || typeof r !== 'object' || !['daily', 'weekdays', 'weekly', 'monthly', 'yearly'].includes(r.frequency)) return null;
    const startDate = parseDate(r.startDate);
    const interval = Math.floor(Number(r.interval) || 1);
    if (!startDate || interval < 1) return null;
    const out = { frequency: r.frequency, interval, startDate };
    if (r.frequency === 'weekly' && Array.isArray(r.weekDays)) {
      const days = [...new Set(r.weekDays.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))];
      if (days.length) out.weekDays = days;
    }
    if (r.frequency === 'monthly') {
      if (r.monthlyMode === 'relative' && [1, 2, 3, 4, -1].includes(r.ordinal) && ['day', 'weekday', 'weekend', '0', '1', '2', '3', '4', '5', '6'].includes(String(r.dayKind))) Object.assign(out, { monthlyMode: 'relative', ordinal: r.ordinal, dayKind: String(r.dayKind) });
      else if (Number.isInteger(r.dayOfMonth) && r.dayOfMonth >= 1 && r.dayOfMonth <= 31) Object.assign(out, { monthlyMode: 'date', dayOfMonth: r.dayOfMonth });
    }
    return out;
  }

  // ---- Boards inside cards ----
  // Every card can hold cards (as every YTNH item can have children). The board open now is doc.board's
  // (none: the main board); its views are doc.views / doc.activeView, so all view code works on it as before.
  // The other boards' views wait in doc.boards, by card id ('' for the main board).
  const boardKey = id => id || '';
  const onBoard = (c, board) => boardKey(c.parent) === boardKey(board) || !!c.also?.includes(boardKey(board));
  const boardCards = (doc, board = doc.board) => doc.cards.filter(c => onBoard(c, board));
  const childrenOf = (doc, id) => boardCards(doc, id);
  // Everything inside a card, at any depth (by where cards live, not where they are linked).
  function descendants(doc, id) {
    const out = [], todo = [id], seen = new Set([id]);
    while (todo.length) { const p = todo.pop(); for (const c of doc.cards) if (c.parent === p && !seen.has(c.id)) { seen.add(c.id); out.push(c); todo.push(c.id); } }
    return out;
  }
  // The cards from the main board down to the open board: [] on the main board.
  function pathOf(doc, board = doc.board) {
    const out = [], seen = new Set();
    for (let c = card(doc, board); c && !seen.has(c.id); c = card(doc, c.parent)) { seen.add(c.id); out.unshift(c); }
    return out;
  }
  // Opens the board inside a card (null: the main board). A board opened for the first time starts with the
  // look of the board it is opened from (its view, without card places).
  function enterBoard(doc, id) {
    id = id || null;
    if (id && !card(doc, id)) return false;
    if (boardKey(id) === boardKey(doc.board)) return true;
    const boards = doc.boards || {};
    boards[boardKey(doc.board)] = { views: doc.views, activeView: doc.activeView };
    let next = boards[boardKey(id)];
    const fresh = !next;
    // A board opened for the first time gets the file's saved views, in the view you came from (for a
    // project: the first view marked for projects, if any).
    if (fresh) next = { views: [], activeView: doc.activeView };
    delete boards[boardKey(id)];
    doc.views = next.views; doc.activeView = next.activeView;
    if (id) doc.board = id; else delete doc.board;
    doc.boards = boards;
    if (fresh) {
      syncViews(doc);
      const pv = card(doc, id)?.kind === 'project' && doc.views.find(v => v.forProjects);
      if (pv) doc.activeView = pv.id;
    }
    return true;
  }
  // ---- Saved views, shared by every board of the file ----
  // A saved view has the same id on every board: its name and saved settings are the file's, and Save,
  // Rename and Delete act on all boards. Each board keeps its own card places (positions, moved arrow text,
  // hidden cards), its own unsaved changes, and which view it shows.
  // Ready for later: `owner` (a person's name) marks a view only that person sees (none: everyone's);
  // `forProjects` marks a default view for projects (shown first when a project's board is first opened).
  const allBoardViews = doc => [doc.views, ...Object.values(doc.boards || {}).map(b => b.views)];
  // A saved view as another board gets it: its saved settings, no places.
  function viewInstance(v) {
    const saved = typeof v.base === 'string' ? JSON.parse(v.base) : viewState(v);
    const x = { ...clone(saved), id: v.id, name: v.name, positions: {} };
    delete x.hiddenCards;
    markSaved(x);
    return x;
  }
  // Gives every board every saved view, in one order (the main board's first). Boards made before views were
  // shared had their own copies under other ids: a view with the same name as one already seen becomes that one.
  function syncViews(doc) {
    const open = { views: doc.views, active: doc.activeView };
    const others = Object.entries(doc.boards || {}).map(([key, b]) => ({ key, views: b.views, active: b.activeView }));
    const recs = [...others.filter(x => x.key === ''), open, ...others.filter(x => x.key !== '')];
    const byName = new Map(), def = new Map(), order = [];
    for (const rec of recs) for (const v of rec.views) {
      if (!def.has(v.id)) {
        const same = byName.get(v.name);
        if (same && !rec.views.some(y => y.id === same)) { if (rec.active === v.id) rec.active = same; v.id = same; }
      }
      if (!def.has(v.id)) { def.set(v.id, v); order.push(v.id); if (!byName.has(v.name)) byName.set(v.name, v.id); }
    }
    for (const rec of recs) {
      for (const id of order) if (!rec.views.some(v => v.id === id)) rec.views.push(viewInstance(def.get(id)));
      rec.views.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
      if (!rec.views.some(v => v.id === rec.active)) rec.active = rec.views[0]?.id;
    }
    doc.activeView = open.active;
    for (const rec of others) doc.boards[rec.key].activeView = rec.active;
  }
  // Save: the view's settings become the saved ones on every board (each board keeps its places).
  function saveView(doc, v) {
    markSaved(v);
    for (const list of allBoardViews(doc)) for (const x of list) if (x !== v && x.id === v.id) {
      const keep = { positions: x.positions, labelPos: x.labelPos, hiddenCards: x.hiddenCards };
      for (const k of Object.keys(x)) delete x[k];
      Object.assign(x, clone(viewState(v)), { id: v.id, name: v.name }, keep);
      for (const k of Object.keys(x)) if (x[k] === undefined) delete x[k];
      markSaved(x);
    }
  }
  function renameView(doc, id, name) {
    for (const list of allBoardViews(doc)) for (const x of list) if (x.id === id) x.name = name;
  }
  // The views a person sees: everyone's, and their own.
  const viewsFor = (doc, names = []) => {
    const mine = new Set(names.map(n => String(n).toLowerCase()));
    return doc.views.filter(v => !v.owner || mine.has(v.owner.toLowerCase()) || v.id === doc.activeView);
  };
  // Whether `id` may be put into `board` (not into itself or something inside it).
  const canPutInto = (doc, id, board) => !board || (board !== id && !pathOf(doc, board).some(c => c.id === id));
  // Moves cards to another board (null: the main board). Cards that cannot go there stay. Their places
  // on the board they leave are forgotten; on the new board they take free places. Returns the moved ids.
  // A board's views (the open one's are doc.views). `make`: a board never opened gets one view, with the look
  // of `like` (as enterBoard does), so places can be kept for it.
  function viewsOf(doc, key, make, like) {
    if (key === boardKey(doc.board)) return doc.views;
    if (doc.boards?.[key]) return doc.boards[key].views;
    if (!make || !like) return [];
    doc.boards = { ...(doc.boards || {}), [key]: { views: [], activeView: like.id } };
    syncViews(doc);
    return doc.boards[key].views;
  }
  // Cards moved, copied or linked together keep their layout where the new board has the same view: a view of
  // the same name, else one with the same columns and rows. Their slots go along, and so does the moved text
  // of arrows between them. (Arrow sides are kept on the arrows themselves.) Copies: `ids` maps each card to
  // its copy, `arrows` each arrow to its copy.
  function carryPlaces(doc, fromKey, toKey, ids, cardMap = null, arrowMap = null) {
    const fromViews = viewsOf(doc, fromKey);
    if (!fromViews.length) return;
    const like = fromKey === boardKey(doc.board) ? activeView(doc) : fromViews.find(v => v.id === doc.boards?.[fromKey]?.activeView) || fromViews[0];
    const toViews = viewsOf(doc, toKey, true, like);
    // The key a slot has on the new board (null: not one of these cards).
    const newKey = k => { for (const id of ids) if (k === id || k.startsWith(id + '@')) return (cardMap?.get(id) || id) + k.slice(id.length); return null; };
    const both = new Set(doc.connections.filter(k => ids.includes(k.from) && ids.includes(k.to)).map(k => k.id));
    for (const t of toViews) {
      const f = fromViews.find(v => v.name === t.name) || fromViews.find(v => positionKey(v) === positionKey(t));
      if (!f) continue;
      for (const [pk, map] of Object.entries(f.positions)) for (const [k, pos] of Object.entries(map)) { const nk = newKey(k); if (nk) (t.positions[pk] ||= {})[nk] = clone(pos); }
      for (const [pk, map] of Object.entries(f.labelPos || {})) for (const [aid, o] of Object.entries(map)) {
        const na = arrowMap ? arrowMap.get(aid) : both.has(aid) ? aid : null;
        if (na) ((t.labelPos ||= {})[pk] ||= {})[na] = { ...o };
      }
    }
  }
  function moveCards(doc, ids, board) {
    board = board || null;
    const moved = [], byFrom = new Map();
    for (const id of ids) {
      const c = card(doc, id);
      if (!c || !canPutInto(doc, id, board) || boardKey(c.parent) === boardKey(board)) continue;
      const from = boardKey(c.parent);
      if (!byFrom.has(from)) byFrom.set(from, []);
      byFrom.get(from).push(id);
      if (board) c.parent = board; else delete c.parent;
      if (c.also) { c.also = c.also.filter(b => b !== boardKey(board)); if (!c.also.length) delete c.also; }
      moved.push(id);
    }
    for (const [from, list] of byFrom) {
      carryPlaces(doc, from, boardKey(board), list);
      for (const id of list) forgetPlaces(doc, from, id);
      forgetLabels(doc, from, list);
    }
    return moved;
  }
  // Moved arrow text of arrows that touch cards that left a board.
  function forgetLabels(doc, key, ids) {
    const gone = new Set(doc.connections.filter(k => ids.includes(k.from) || ids.includes(k.to)).map(k => k.id));
    for (const v of viewsOf(doc, key)) if (v.labelPos) {
      for (const pk of Object.keys(v.labelPos)) { for (const aid of Object.keys(v.labelPos[pk])) if (gone.has(aid)) delete v.labelPos[pk][aid]; if (!Object.keys(v.labelPos[pk]).length) delete v.labelPos[pk]; }
      if (!Object.keys(v.labelPos).length) delete v.labelPos;
    }
  }
  // Puts the whole main board inside a new card (made a project by the caller): the main board's cards go
  // into it, keeping their places and views, and the main board keeps only the new card. Returns the card.
  function wrapMainBoard(doc, values = {}) {
    enterBoard(doc, null);
    const tops = doc.cards.filter(c => !c.parent);
    const p = addCard(doc, values);
    for (const c of tops) c.parent = p.id;
    for (const c of doc.cards) if (c.also?.includes('')) c.also = [...new Set(c.also.map(b => b === '' ? p.id : b))].filter(b => b !== c.parent);
    for (const c of doc.cards) if (c.also && !c.also.length) delete c.also;
    doc.boards = { ...(doc.boards || {}), [p.id]: { views: doc.views, activeView: doc.activeView } };
    doc.views = [];
    syncViews(doc);
    return p;
  }
  // Links cards into another board as well (YTNH's linked locations): the same card, shown on both.
  function linkCards(doc, ids, board) {
    const key = boardKey(board), linked = [];
    for (const id of ids) {
      const c = card(doc, id);
      if (!c || !canPutInto(doc, id, board || null) || onBoard(c, key)) continue;
      c.also = [...(c.also || []), key];
      linked.push(id);
    }
    carryAll(doc, linked, key);
    return linked;
  }
  // Takes a linked card off one board it is linked into (its home board stays).
  function unlinkCard(doc, id, board) {
    const c = card(doc, id), key = boardKey(board);
    if (!c?.also?.includes(key)) return false;
    c.also = c.also.filter(b => b !== key);
    if (!c.also.length) delete c.also;
    forgetPlaces(doc, key, id);
    return true;
  }
  function forgetPlaces(doc, key, id) {
    const views = key === boardKey(doc.board) ? doc.views : doc.boards?.[key]?.views || [];
    for (const v of views) {
      for (const map of Object.values(v.positions)) for (const k of Object.keys(map)) if (k === id || k.startsWith(id + '@')) delete map[k];
      if (v.hiddenCards) { v.hiddenCards = v.hiddenCards.filter(x => x !== id); if (!v.hiddenCards.length) delete v.hiddenCards; }
    }
  }
  // Every board's views, the open one included (for cleaning up after cards are deleted).
  const allViews = doc => [...doc.views, ...Object.values(doc.boards || {}).flatMap(b => b.views)];

  // ---- Commands: all mutate the document in place. ----
  // A new card goes on the board that is open.
  function addCard(doc, values = {}) {
    const c = { id: uid('c'), values: {}, notes: '', links: [], image: '' };
    for (const p of doc.properties) c.values[p.id] = normalize(vtype(p), p.id in values ? values[p.id] : p.default);
    if (doc.board) c.parent = doc.board;
    doc.cards.push(c);
    return c;
  }
  // A todo that becomes Done records the day (doneAt); one that is opened again forgets it.
  function stampDone(c, was, today) {
    if (c?.kind !== 'todo') return;
    const now = c.values['todo-status'];
    if (now !== 'Done') delete c.doneAt;
    else if (was !== 'Done' || !c.doneAt) { const d = new Date(); c.doneAt = today || d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  }
  function setValue(doc, cardId, propId, raw) {
    const c = card(doc, cardId), p = prop(doc, propId);
    if (!c || !p) return;
    const was = c.values[p.id];
    c.values[p.id] = normalize(vtype(p), raw);
    if (p.id === 'todo-status') stampDone(c, was);
    // #180: renaming a card keeps [[links]] to it in notes: [[Title]] unless another card still has the old title;
    // [[Parent › Title]] when the parts before the title are this card's path.
    if (p === doc.properties[0] && was && c.values[p.id] && was !== c.values[p.id]) {
      const key = t => String(t).replace(/\s+/g, ' ').trim().toLowerCase(), now = String(c.values[p.id]).replace(/\s+/g, ' ').trim();
      const twin = doc.cards.some(o => o !== c && key(o.values[p.id] || '') === key(was));
      const path = pathOf(doc, c.parent || null).map(x => key(x.values[p.id] || ''));
      const re = /\[\[([^\[\]\n]*[^\[\]\s][^\[\]\n]*)\]\]/g;
      const fix = s => typeof s === 'string' ? s.replace(re, (m, t) => {
        const parts = t.split(/\s*›\s*/);
        if (key(parts[parts.length - 1]) !== key(was)) return m;
        if (parts.length < 2) return twin ? m : '[[' + now + ']]';
        const want = parts.slice(0, -1).map(key).filter((x, i) => !(i === 0 && x === 'main board'));
        if (!(want.length <= path.length && want.every((w, i) => path[path.length - want.length + i] === w))) return m;
        return '[[' + [...parts.slice(0, -1), now].join(' › ') + ']]';
      }) : s;
      for (const o of doc.cards) if (o.notes) o.notes = fix(o.notes);
      if (doc.notes) doc.notes = fix(doc.notes);
    }
    // A value typed for the whole card replaces its amounts per period (#108).
    if (c.amounts?.[p.id]) { delete c.amounts[p.id]; if (!Object.keys(c.amounts).length) delete c.amounts; }
  }
  // Deleting a card deletes what is inside it too (as in YTNH).
  function deleteCards(doc, ids) {
    const gone = new Set(ids);
    for (const id of ids) for (const c of descendants(doc, id)) gone.add(c.id);
    doc.cards = doc.cards.filter(c => !gone.has(c.id));
    for (const c of doc.cards) if (c.also) { c.also = c.also.filter(b => !gone.has(b)); if (!c.also.length) delete c.also; }
    if (doc.connections) doc.connections = doc.connections.filter(k => !gone.has(k.from) && !gone.has(k.to));
    if (doc.board && gone.has(doc.board)) enterBoard(doc, null);
    if (doc.boards) for (const id of gone) delete doc.boards[id];
    for (const v of allViews(doc)) for (const map of Object.values(v.positions)) for (const id of gone) delete map[id];
    for (const v of allViews(doc)) if (v.hiddenCards) { v.hiddenCards = v.hiddenCards.filter(id => !gone.has(id)); if (!v.hiddenCards.length) delete v.hiddenCards; } // #177
    return gone;
  }
  // #177: hides cards in a view, or shows them again (ids null: all of them).
  function hideCards(view, ids, hide = true) {
    const cur = new Set(view.hiddenCards || []);
    if (ids === null) cur.clear(); else for (const id of ids) hide ? cur.add(id) : cur.delete(id);
    if (cur.size) view.hiddenCards = [...cur]; else delete view.hiddenCards;
  }
  // #151: { propId: format } for date properties, or null when there is none.
  const DATE_SHOWS = ['date', 'week', 'month', 'quarter', 'year'];
  const isRecord = o => o !== null && typeof o === 'object' && !Array.isArray(o);
  function cleanDates(doc, m) {
    if (!isRecord(m)) return null;
    const out = {};
    for (const [id, f] of Object.entries(m)) if (DATE_SHOWS.includes(f) && doc.properties.some(p => p.id === id && p.type === 'date')) out[id] = f;
    return Object.keys(out).length ? out : null;
  }
  // #150: a card's own "Show on card" choices { title, names, notes: true/false, props: { propId: true/false },
  // dates: { propId: format } }, or null when there is none.
  function cleanShow(doc, s) {
    if (!isRecord(s)) return null;
    const out = {};
    for (const k of ['title', 'names', 'notes']) if (typeof s[k] === 'boolean') out[k] = s[k];
    if (['normal', 'compact', 'full', 'all'].includes(s.size)) out.size = s.size; // #167: the card's own size
    // #181: the card's own "Colour by": a property (not tags), or 'none' for no colour.
    if (s.colorBy === 'none' || doc.properties.some(p => p.id === s.colorBy && p.type !== 'tags')) out.colorBy = s.colorBy;
    if (isRecord(s.props)) {
      const props = {};
      for (const [id, on] of Object.entries(s.props)) if (typeof on === 'boolean' && doc.properties.slice(1).some(p => p.id === id)) props[id] = on;
      if (Object.keys(props).length) out.props = props;
    }
    const dates = cleanDates(doc, s.dates);
    if (dates) out.dates = dates;
    return Object.keys(out).length ? out : null;
  }
  // #150: changes the "Show on card" choices of some cards: fn(show) edits a copy of each card's choices.
  function setCardShow(doc, ids, fn) {
    for (const id of ids) {
      const c = card(doc, id);
      if (!c) continue;
      const s = clone(c.show || {});
      fn(s);
      const clean = cleanShow(doc, s);
      if (clean) c.show = clean; else delete c.show;
    }
  }
  // Copies cards with everything inside them (new ids; arrows among the copied cards are copied too; the
  // boards inside keep their look). `parent`: where the copies go (undefined: next to the originals).
  // Which board cards come from: the open one when they are on it (as linked cards may be), else their own.
  const comingFrom = (doc, c) => onBoard(c, doc.board) ? boardKey(doc.board) : boardKey(c.parent);
  function carryAll(doc, ids, toKey, cardMap, arrowMap) {
    const byFrom = new Map();
    for (const id of ids) { const c = card(doc, id), f = c && comingFrom(doc, c); if (c && f !== toKey) { if (!byFrom.has(f)) byFrom.set(f, []); byFrom.get(f).push(id); } }
    for (const [from, list] of byFrom) carryPlaces(doc, from, toKey, list, cardMap, arrowMap);
  }
  function copyCards(doc, ids, parent) {
    const map = new Map(), made = [];
    const tops = ids.map(id => card(doc, id)).filter(Boolean);
    for (const c of tops) for (const x of [c, ...descendants(doc, c.id)]) if (!map.has(x.id)) map.set(x.id, uid('c'));
    for (const [oldId, newId] of map) {
      const c = card(doc, oldId), copy = { ...clone(c), id: newId };
      delete copy.also;
      delete copy.from;
      delete copy.ext; // a copy of a project is not the one the approval system knows
      if (map.has(c.parent) && !tops.includes(c)) copy.parent = map.get(c.parent);
      else if (parent !== undefined) { if (parent) copy.parent = parent; else delete copy.parent; }
      doc.cards.push(copy);
      if (tops.includes(c)) made.push(copy);
      const b = doc.boards?.[oldId];
      if (b) {
        const views = clone(b.views);
        for (const v of views) for (const [k, m] of Object.entries(v.positions)) v.positions[k] = Object.fromEntries(Object.entries(m).filter(([id]) => map.has(id)).map(([id, pos]) => [map.get(id), pos]));
        doc.boards[newId] = { views, activeView: b.activeView };
      }
    }
    // Arrows between two copied cards that are both inside a copied card are copied with them.
    // Copied to another board, arrows between the copied cards themselves come along too, with their layout.
    const insideCopy = id => tops.every(t => t.id !== id), elsewhere = parent !== undefined, arrowMap = new Map();
    for (const k of [...doc.connections]) if (map.has(k.from) && map.has(k.to) && (elsewhere || insideCopy(k.from) || insideCopy(k.to))) {
      const copy = { ...clone(k), id: uid('a'), from: map.get(k.from), to: map.get(k.to) };
      doc.connections.push(copy); arrowMap.set(k.id, copy.id);
    }
    if (elsewhere) carryAll(doc, tops.map(c => c.id), boardKey(parent), map, arrowMap);
    return made;
  }
  function duplicateCards(doc, ids) {
    const made = copyCards(doc, ids);
    // The copy asks for the same slot; the layout moves it to the next free one.
    ids.forEach((id, i) => { if (made[i]) for (const v of doc.views) for (const map of Object.values(v.positions)) if (map[id]) map[made[i].id] = { ...map[id] }; });
    return made;
  }
  function addProperty(doc, name, type = 'text', extra = {}) {
    const p = createProperty(name, type, extra);
    doc.properties.push(p);
    for (const c of doc.cards) c.values[p.id] = clone(p.default);
    return p;
  }
  function updateProperty(doc, propId, patch) {
    const p = prop(doc, propId);
    if (!p) return;
    if (patch.name !== undefined) p.name = String(patch.name).trim() || p.name;
    if (patch.type !== undefined && patch.type !== p.type && !p.builtin) {
      if (!TYPES.includes(patch.type)) throw Error('Unknown property type');
      const wasList = isList(p);
      p.type = patch.type;
      p.multi = false;
      for (const c of doc.cards) {
        const old = c.values[p.id];
        c.values[p.id] = normalize(p.type, wasList ? old.join(', ') : old);
      }
      if (p.type !== 'text' && p.type !== 'tags') p.values = [];
      p.colors = {};
      p.default = normalize(p.type, wasList ? p.default.join(', ') : p.default);
      for (const v of allViews(doc)) if (v.total === p.id && p.type !== 'number') v.total = null;
      if (p.type !== 'number') setPer(doc, p, null);
      if (p.type !== 'date') for (const q of doc.properties) if (q.per === p.id) setPer(doc, q, null);
    }
    // #158: several values on or off. On: each value becomes a list of one (a range keeps its start).
    // Off: a card keeps its first value.
    // Scheduled (a date) can have several dates the same way: a range keeps both its ends.
    if (patch.multi !== undefined && (p.type === 'text' || p.builtin === 'scheduled') && !!patch.multi !== !!p.multi) {
      p.multi = !!patch.multi;
      const conv = v => p.multi ? normalize(vtype(p), isEmpty(v) ? [] : p.type === 'date' && isRange(v) ? [v.from, v.to] : [startOf(v)]) : (v[0] ?? '');
      for (const c of doc.cards) c.values[p.id] = conv(c.values[p.id]);
      p.default = conv(p.default);
    }
    if (patch.default !== undefined) p.default = normalize(vtype(p), patch.default);
    if (patch.values !== undefined) {
      // #114: a value without a colour of its own gets one from its place in the list; reordering keeps it.
      const before = p.values.slice();
      p.values = [...new Set(patch.values.map(s => String(s).trim()).filter(Boolean))];
      if (p.type === 'text') for (const v of p.values) {
        const was = before.indexOf(v);
        if (was >= 0 && was !== p.values.indexOf(v) && !p.colors[v]) p.colors[v] = PALETTE[was % PALETTE.length];
      }
    }
    if (patch.colors !== undefined) p.colors = { ...patch.colors };
    if (patch.totalSplit !== undefined) p.totalSplit = !!patch.totalSplit;
    if (patch.deadline !== undefined) p.deadline = validDeadline(doc, p, patch.deadline);
    if (patch.per !== undefined) setPer(doc, p, p.type === 'number' && prop(doc, patch.per)?.type === 'date' ? patch.per : null);
    if (patch.bin !== undefined && BINS.includes(patch.bin)) { p.bin = patch.bin; p.colors = {}; }
  }
  // A deadline date: cards are late when it has passed, unless their `done` property has the done value
  // (a text value, or ticked for a checkbox). { done: null } marks it a deadline with no done check.
  const COUNT = '#count'; // "Totals of": the number of cards
  function validDeadline(doc, p, d) {
    if (p.type !== 'date' || !d || typeof d !== 'object') return null;
    const done = doc.properties.find(q => q.id === d.done && q.id !== p.id && (q.type === 'text' || q.type === 'checkbox' || q.type === 'tags'));
    return done ? { done: done.id, value: done.type === 'checkbox' ? true : String(d.value ?? '') } : { done: null, value: null };
  }
  // #108: counts a number property per period of a date property (or not, with null). Amounts entered
  // for another date property no longer fit, so they go; each card keeps their sum as its value.
  function setPer(doc, p, per) {
    if ((p.per || null) === per) return;
    p.per = per;
    for (const c of doc.cards) if (c.amounts?.[p.id]) { delete c.amounts[p.id]; if (!Object.keys(c.amounts).length) delete c.amounts; }
  }
  // Sets a card's amount for one period; the card's value becomes the sum of its amounts.
  function setAmount(doc, cardId, propId, key, raw) {
    const c = card(doc, cardId), p = prop(doc, propId);
    if (!c || !p || !p.per) return;
    const n = normalize('number', raw);
    const m = { ...(c.amounts?.[p.id] || {}) };
    if (n === null) delete m[key]; else m[key] = n;
    const list = Object.values(m);
    if (list.length) (c.amounts ||= {})[p.id] = m;
    else if (c.amounts) { delete c.amounts[p.id]; if (!Object.keys(c.amounts).length) delete c.amounts; }
    c.values[p.id] = list.length ? list.reduce((a, b) => a + b, 0) : null;
  }
  function deleteProperty(doc, propId) {
    for (const q of doc.properties) if (q.per === propId) setPer(doc, q, null);
    for (const q of doc.properties) if (q.deadline?.done === propId) q.deadline = { done: null, value: null };
    for (const c of doc.cards) if (c.amounts?.[propId]) { delete c.amounts[propId]; if (!Object.keys(c.amounts).length) delete c.amounts; }
    if (doc.properties[0].id === propId) throw Error('The title property cannot be deleted.');
    if (prop(doc, propId)?.builtin && propId.startsWith('todo-') && doc.cards.some(c => c.kind === 'todo')) throw Error('Task cards use this property, so it stays while there are tasks.');
    if (prop(doc, propId)?.builtin && propId.startsWith('proj-') && doc.cards.some(c => c.kind === 'project')) throw Error('Project cards use this property, so it stays while there are projects.');
    doc.properties = doc.properties.filter(p => p.id !== propId);
    for (const c of doc.cards) delete c.values[propId];
    for (const c of doc.cards) if (c.show?.colorBy === propId) { delete c.show.colorBy; if (!Object.keys(c.show).length) delete c.show; } // #181
    for (const v of allViews(doc)) {
      for (const k of ['x', 'y', 'color', 'total']) if (v[k] === propId) v[k] = null;
      if (v.inBox === propId) v.inBox = 'manual';
      if (v.calc?.prop === propId) v.calc = null;
      v.labels = v.labels.filter(id => id !== propId);
      v.filter.terms = v.filter.terms.filter(t => t.prop !== propId);
      for (const key of Object.keys(v.positions)) if (key.split('|').includes(propId)) delete v.positions[key];
    }
  }
  function moveProperty(doc, propId, delta) {
    const i = doc.properties.findIndex(p => p.id === propId), j = i + delta;
    if (i < 1 || j < 1 || j >= doc.properties.length) return; // title stays first
    const [p] = doc.properties.splice(i, 1);
    doc.properties.splice(j, 0, p);
  }
  // Text values and tags: rename on every card, in the predefined list and in colours.
  function renameValue(doc, propId, from, to) {
    const p = prop(doc, propId);
    to = String(to).trim();
    if (!p || (p.type !== 'text' && p.type !== 'tags') || !to || from === to) return;
    for (const c of doc.cards) {
      const v = c.values[p.id];
      if (isList(p)) { if (v.includes(from)) c.values[p.id] = normalize('tags', v.map(t => t === from ? to : t)); }
      else if (v === from) c.values[p.id] = to;
      else if (isRange(v)) c.values[p.id] = normalize('text', { from: v.from === from ? to : v.from, to: v.to === from ? to : v.to });
    }
    p.values = [...new Set(p.values.map(v => v === from ? to : v))];
    if (p.colors[from]) { p.colors[to] = p.colors[from]; delete p.colors[from]; }
    if (p.default === from) p.default = to;
    // #154: a hidden value stays hidden under its new name.
    for (const v of allViews(doc)) { const hk = v.hiddenKeys?.[p.id]; if (hk) v.hiddenKeys[p.id] = [...new Set(hk.map(k => k === from ? to : k))]; }
    for (const v of allViews(doc)) for (const t of v.filter.terms) if (t.prop === p.id && t.value === from) t.value = to;
  }
  function setValueOrder(doc, propId, ordered) { updateProperty(doc, propId, { values: ordered }); }
  function setColor(doc, propId, key, color) {
    const p = prop(doc, propId);
    if (!p) return;
    if (color) p.colors[key] = color; else delete p.colors[key];
  }

  // Manual positions are slots in a box's grid ({ c: column, r: line }), kept per (x | y property) pair.
  // Older saves hold pixel offsets ({ dx, dy }); the layout turns those into the nearest slot.
  const positionKey = view => (view.x || '-') + '|' + (view.y || '-');
  function setPosition(view, cardId, pos) {
    const key = positionKey(view);
    const map = view.positions[key] ||= {};
    if (pos) map[cardId] = { c: Math.max(0, Math.round(pos.c)), r: Math.max(0, Math.round(pos.r)) }; else delete map[cardId];
    if (!Object.keys(map).length) delete view.positions[key];
  }
  // A stretched card's spot inside the boxes it covers: { lane } (stretched down rows) or { row }
  // (stretched across columns), with `span` naming those boxes so the spot is dropped when they change.
  function setSpanPlace(view, cardId, place) {
    const key = positionKey(view);
    const map = view.positions[key] ||= {};
    const n = Math.max(0, Math.round(place?.lane ?? place?.row ?? -1));
    if (place && typeof place.span === 'string' && (place.lane !== undefined || place.row !== undefined)) map[cardId] = { [place.lane !== undefined ? 'lane' : 'row']: n, span: place.span };
    else delete map[cardId];
    if (!Object.keys(map).length) delete view.positions[key];
  }

  // ---- Saved views (#88) ----
  // A view's settings change as you work; `base` holds them as last saved. Card slots (positions) are an
  // arrangement, not a setting, so they don't count as a change and are not reverted.
  const stable = v => Array.isArray(v) ? '[' + v.map(stable).join(',') + ']'
    : v && typeof v === 'object' ? '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}'
    : JSON.stringify(v);
  // #165: moved arrow labels are an arrangement too (labelPos), not a setting.
  const viewState = v => { const { id, name, base, positions, labelPos, ...rest } = v; return rest; };
  function markSaved(v) { v.base = stable(viewState(v)); }
  const isModified = v => typeof v.base === 'string' && v.base !== stable(viewState(v));
  function revertView(v) {
    if (typeof v.base !== 'string') return;
    for (const k of Object.keys(viewState(v))) delete v[k];
    Object.assign(v, JSON.parse(v.base));
  }
  // "Save as new view": the new view takes the current settings; the view they were made in goes back
  // to how it was last saved (it used to keep them too, so both views ended up changed).
  // `owner`: a view only that person sees (Just for me); none: everyone's.
  function saveViewAs(doc, name, { owner } = {}) {
    const cur = activeView(doc);
    const v = addView(doc, name, cur, { owner });
    revertView(cur);
    return v;
  }

  function addView(doc, name, from, { owner } = {}) {
    const v = from ? { ...clone(from), id: uid('v'), name } : createView(doc, name);
    if (owner) v.owner = owner; else delete v.owner;
    markSaved(v);
    doc.views.push(v);
    doc.activeView = v.id;
    syncViews(doc); // every board gets it
    return v;
  }
  // Deletes a view from every board.
  function deleteView(doc, viewId) {
    if (doc.views.length < 2) return;
    doc.views = doc.views.filter(v => v.id !== viewId);
    if (doc.activeView === viewId) doc.activeView = doc.views[0].id;
    for (const b of Object.values(doc.boards || {})) {
      b.views = b.views.filter(v => v.id !== viewId);
      if (!b.views.length) b.views.push(viewInstance(doc.views[0]));
      if (b.activeView === viewId || !b.views.some(v => v.id === b.activeView)) b.activeView = b.views[0].id;
    }
  }

  // ---- Links and images on cards ----
  // A link's name is its address without the scheme and "www." unless one is given.
  const linkName = url => String(url).replace(/^[a-z]+:\/\//i, '').replace(/^www\./, '').replace(/\/$/, '');
  function normalizeUrl(text) {
    const s = String(text || '').trim();
    if (!s || /\s/.test(s)) return '';
    // Only web, mail, phone and file links: never javascript: or data: addresses.
    // #157: "board-file:<id>" links to another board file, opened in this app.
    if (/^board-file:[a-z0-9]+$/i.test(s)) return s;
    if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return /^(https?|mailto|tel|file):/i.test(s) ? s : '';
    return /^[^\s/]+\.[^\s/]+/.test(s) ? 'https://' + s : '';
  }
  function addLink(doc, cardId, url, name) {
    const c = card(doc, cardId), u = normalizeUrl(url);
    if (!c || !u || c.links.some(l => l.url === u)) return null;
    const link = { url: u, name: String(name || '').trim() || linkName(u) };
    c.links.push(link);
    return link;
  }
  function removeLink(doc, cardId, url) { const c = card(doc, cardId); if (c) c.links = c.links.filter(l => l.url !== url); }
  function setImage(doc, cardId, dataUrl) {
    const c = card(doc, cardId);
    if (c) c.image = typeof dataUrl === 'string' && dataUrl.startsWith('data:image/') ? dataUrl : '';
  }

  // ---- Arrows ----
  const arrowType = (doc, id) => doc.connectionTypes.find(t => t.id === id) || null;
  // Sides an arrow leaves from / enters at (#76): right, left, bottom, top; missing = chosen automatically.
  const SIDES = ['r', 'l', 'b', 't'];
  function addConnection(doc, from, to, type, sides = {}) {
    if (from === to || !card(doc, from) || !card(doc, to)) return null;
    type = arrowType(doc, type) ? type : doc.connectionTypes[0].id;
    const existing = doc.connections.find(k => k.from === from && k.to === to && k.type === type);
    if (existing) return existing;
    const k = { id: uid('a'), type, from, to };
    setConnectionSides(k, sides);
    doc.connections.push(k);
    return k;
  }
  function setConnectionSides(k, { fromSide, toSide } = {}) {
    if (fromSide !== undefined) { if (SIDES.includes(fromSide)) k.fromSide = fromSide; else delete k.fromSide; }
    if (toSide !== undefined) { if (SIDES.includes(toSide)) k.toSide = toSide; else delete k.toSide; }
  }
  // #102: moves one end of an arrow to another card (or to another side of the same card).
  // `side` null leaves that end's side automatic. Refuses an arrow from a card to itself or a duplicate.
  function moveConnectionEnd(doc, id, end, cardId, side = null) {
    const k = doc.connections.find(x => x.id === id);
    if (!k || (end !== 'from' && end !== 'to') || !card(doc, cardId)) return false;
    const from = end === 'from' ? cardId : k.from, to = end === 'to' ? cardId : k.to;
    if (from === to || doc.connections.some(x => x !== k && x.from === from && x.to === to && x.type === k.type)) return false;
    k[end] = cardId;
    setConnectionSides(k, { [end + 'Side']: side });
    return true;
  }
  function deleteConnections(doc, ids) {
    const gone = new Set(ids);
    doc.connections = doc.connections.filter(k => !gone.has(k.id));
    for (const v of allViews(doc)) if (v.labelPos) {
      for (const [pk, m] of Object.entries(v.labelPos)) { for (const id of gone) delete m[id]; if (!Object.keys(m).length) delete v.labelPos[pk]; }
      if (!Object.keys(v.labelPos).length) delete v.labelPos;
    }
  }
  // #165: the text on an arrow: one line, at most 120 characters; left out when empty.
  function setLabelText(k, text) {
    const t = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, 500) : '';
    if (t) k.label = t; else delete k.label;
  }
  function setConnectionLabel(doc, id, text) { const k = doc.connections.find(x => x.id === id); if (k) setLabelText(k, text); }
  // #165: a label moved away from its arrow stays within LABEL_REACH of its place on it.
  const LABEL_REACH = 170;
  function clampLabel({ dx, dy }) {
    const d = Math.hypot(dx, dy), f = d > LABEL_REACH ? LABEL_REACH / d : 1;
    return { dx: Math.round(dx * f), dy: Math.round(dy * f) };
  }
  function setLabelPos(view, id, off) {
    const key = positionKey(view), all = view.labelPos ||= {}, map = all[key] ||= {};
    if (off && Math.hypot(off.dx, off.dy) >= 8) map[id] = clampLabel(off); else delete map[id];
    if (!Object.keys(map).length) delete all[key];
    if (!Object.keys(all).length) delete view.labelPos;
  }
  const labelPos = (view, id) => view.labelPos?.[positionKey(view)]?.[id] || null;
  function reverseConnection(doc, id) {
    const k = doc.connections.find(x => x.id === id);
    if (!k) return;
    [k.from, k.to] = [k.to, k.from];
    const [fs, ts] = [k.fromSide, k.toSide];
    setConnectionSides(k, { fromSide: ts ?? null, toSide: fs ?? null });
  }
  function setConnectionType(doc, id, type) { const k = doc.connections.find(x => x.id === id); if (k && arrowType(doc, type)) k.type = type; }
  function addConnectionType(doc, name) {
    const t = { id: uid('t'), name, color: PALETTE_ARROWS[doc.connectionTypes.length % PALETTE_ARROWS.length], dash: 'solid', heads: 'one', ordered: false };
    doc.connectionTypes.push(t);
    return t;
  }
  function updateConnectionType(doc, id, patch) {
    const t = arrowType(doc, id);
    if (!t) return;
    if (patch.name !== undefined && String(patch.name).trim()) t.name = String(patch.name).trim();
    if (patch.color !== undefined && /^#[0-9a-f]{6}$/i.test(patch.color)) t.color = patch.color;
    if (patch.dash !== undefined && DASHES.includes(patch.dash)) t.dash = patch.dash;
    if (patch.heads !== undefined) t.heads = patch.heads === 'both' ? 'both' : 'one'; // #78
    if (patch.ordered !== undefined) t.ordered = !!patch.ordered;
  }
  function deleteConnectionType(doc, id) {
    if (doc.connectionTypes.length < 2) return;
    doc.connectionTypes = doc.connectionTypes.filter(t => t.id !== id);
    doc.connections = doc.connections.filter(k => k.type !== id);
    for (const v of allViews(doc)) {
      delete v.arrows[id];
      if (v.arrowType === id) v.arrowType = doc.connectionTypes[0].id;
      for (const k of ['x', 'y']) if (v[k] === 'arrows:' + id) v[k] = null;
      if (v.calc?.arrows === id) v.calc = null;
    }
  }
  const PALETTE_ARROWS = ['#3d5a80', '#8a8f86', '#b5543c', '#4f7d55', '#7d5aa6', '#b08a2e'];

  // Snapshot undo history: exact and simple. Bounded by count and by memory (about 60 MB of snapshots),
  // so very large boards keep fewer undo steps.
  // ---- Several people editing one file: merging two versions ----
  // `base` is the file as this computer last read or wrote it, `ours` the board here now, `theirs` the file as
  // someone else saved it since. What only one side changed is taken from that side, down to single fields:
  // cards, properties, views, arrows and the like are matched by id, so two people editing different cards, or
  // different fields of one card, both keep their change. Lists of the same length (a plan's months) are
  // merged place by place. Where both changed the same thing differently, ours is kept and counted in
  // `conflicts`. Something one side deleted and the other changed is kept. Which board and view are open
  // here is this computer's own and is never taken from theirs. Returns { doc, conflicts } (not validated).
  function merge3(base, ours, theirs) {
    const conflicts = [];
    const rec = o => o !== null && typeof o === 'object' && !Array.isArray(o);
    const same = (x, y) => x === y || JSON.stringify(x) === JSON.stringify(y);
    const idList = x => Array.isArray(x) && x.every(e => rec(e) && typeof e.id === 'string') && new Set(x.map(e => e.id)).size === x.length;
    const plain = x => Array.isArray(x) && x.every(e => e === null || typeof e !== 'object' || rec(e));
    function merge(b, o, t, path) {
      if (same(o, t)) return o;
      if (same(o, b)) return t;
      if (same(t, b)) return o;
      if (rec(o) && rec(t)) {
        const bb = rec(b) ? b : {}, out = {};
        for (const k of new Set([...Object.keys(t), ...Object.keys(o)])) {
          const inO = k in o, inT = k in t, inB = k in bb;
          if (inO && inT) out[k] = merge(bb[k], o[k], t[k], path + '.' + k);
          else if (inO) { if (!inB) out[k] = o[k]; else if (!same(o[k], bb[k])) { out[k] = o[k]; conflicts.push(path + '.' + k); } }
          else if (inT) { if (!inB) out[k] = t[k]; else if (!same(t[k], bb[k])) { out[k] = t[k]; conflicts.push(path + '.' + k); } }
        }
        return out;
      }
      if (idList(o) && idList(t) && (b === undefined || idList(b))) {
        const bm = new Map((b || []).map(e => [e.id, e])), om = new Map(o.map(e => [e.id, e])), tm = new Map(t.map(e => [e.id, e]));
        const kept = new Map();
        for (const id of new Set([...tm.keys(), ...om.keys()])) {
          const inO = om.has(id), inT = tm.has(id), inB = bm.has(id);
          if (inO && inT) kept.set(id, merge(bm.get(id), om.get(id), tm.get(id), path + '[' + id + ']'));
          else if (inO) { if (!inB) kept.set(id, om.get(id)); else if (!same(om.get(id), bm.get(id))) { kept.set(id, om.get(id)); conflicts.push(path + '[' + id + ']'); } }
          else if (inT) { if (!inB) kept.set(id, tm.get(id)); else if (!same(tm.get(id), bm.get(id))) { kept.set(id, tm.get(id)); conflicts.push(path + '[' + id + ']'); } }
        }
        // The order: theirs, unless only ours changed it; then what the other side added, before the item that
        // follows it there (at the end when nothing does).
        const order = ids => ids.filter(id => bm.has(id));
        const lead = same(order(t.map(e => e.id)), order((b || []).map(e => e.id))) ? o : t, other = lead === o ? t : o;
        const out = lead.map(e => e.id).filter(id => kept.has(id));
        for (let k = other.length - 1; k >= 0; k--) {
          const id = other[k].id;
          if (!kept.has(id) || out.includes(id)) continue;
          const next = other.slice(k + 1).find(e => out.includes(e.id));
          if (next) out.splice(out.indexOf(next.id), 0, id); else out.push(id);
        }
        return out.map(id => kept.get(id));
      }
      if (plain(o) && plain(t) && Array.isArray(b) && o.length === t.length && t.length === b.length) return o.map((_, k) => merge(b[k], o[k], t[k], path + '[' + k + ']'));
      conflicts.push(path);
      return o;
    }
    // Every board's views side by side (the open board's are in doc.views), so boards match up.
    const canon = d => { const c = clone(d); c.boards = { ...(c.boards || {}) }; c.boards[boardKey(c.board)] = { views: c.views, activeView: c.activeView }; delete c.views; delete c.activeView; delete c.board; return c; };
    const O = canon(ours), m = merge(canon(base), O, canon(theirs), 'doc');
    m.boards ||= {};
    for (const [k, bd] of Object.entries(m.boards)) if (O.boards[k] && bd) bd.activeView = O.boards[k].activeView; // the view each board shows here
    const key = boardKey(ours.board), here = m.boards[key] || { views: clone(ours.views), activeView: ours.activeView };
    delete m.boards[key];
    m.views = here.views; m.activeView = ours.activeView;
    if (ours.board) m.board = ours.board;
    if (!Object.keys(m.boards).length) delete m.boards;
    return { doc: m, conflicts };
  }

  function History(limit = 200, maxChars = 60e6) {
    const undo = [], redo = [];
    const size = list => list.reduce((n, s) => n + s.length, 0);
    return {
      record(doc) {
        undo.push(JSON.stringify(doc));
        while (undo.length > limit || (undo.length > 1 && size(undo) > maxChars)) undo.shift();
        redo.length = 0;
      },
      undo(doc) { if (!undo.length) return null; redo.push(JSON.stringify(doc)); return JSON.parse(undo.pop()); },
      redo(doc) { if (!redo.length) return null; undo.push(JSON.stringify(doc)); return JSON.parse(redo.pop()); },
      clear() { undo.length = redo.length = 0; },
      // Changes from someone else, merged into the board, go into the earlier states too, so Undo takes back
      // only your own changes. The last `keep` states are kept (merging each takes time on big boards).
      rebase(fn, keep = 40) {
        for (const list of [undo, redo]) {
          if (list.length > keep) list.splice(0, list.length - keep);
          for (let i = 0; i < list.length; i++) list[i] = JSON.stringify(fn(JSON.parse(list[i])));
        }
      },
      get canUndo() { return undo.length > 0; },
      get canRedo() { return redo.length > 0; }
    };
  }

  return { syncViews, saveView, renameView, viewsFor, wrapMainBoard, cleanFiles, stampFiles,
    VERSION, TYPES, BINS, COUNT, PALETTE, uid, clone, emptyValue, isEmpty, isRange, rangeTypes, startOf, normalize, parseDate, stampDone,
    createProperty, createView, blank, sample, validate, prop, card, activeView,
    cleanRecurrence, canPutInto, moveCards, linkCards, unlinkCard, boardKey, onBoard, boardCards, childrenOf, descendants, pathOf, enterBoard, copyCards,
    isList, multiDates, vtype, addCard, setValue, deleteCards, hideCards, duplicateCards, setCardShow, DATE_SHOWS, addProperty, updateProperty, deleteProperty, moveProperty,
    renameValue, setValueOrder, setColor, positionKey, setPosition, setSpanPlace, addView, deleteView, History, merge3,
    markSaved, isModified, revertView, saveViewAs,
    linkName, normalizeUrl, addLink, removeLink, setImage,
    DASHES, SIDES, setConnectionSides, moveConnectionEnd, setAmount, arrowType, addConnection, deleteConnections, reverseConnection, setConnectionType,
    addConnectionType, updateConnectionType, deleteConnectionType, setConnectionLabel, setLabelPos, labelPos, LABEL_REACH
  };
})();
if (typeof module !== 'undefined') module.exports = BoardModel;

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

  const emptyValue = type => type === 'checkbox' ? false : type === 'tags' ? [] : type === 'number' ? null : '';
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
    else if ((hit = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s))) [, d, m, y] = hit; // day first, as in Hyper Plan's samples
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
  function validate(input) {
    const fail = detail => { throw Error('Not a valid board file: ' + detail + '.'); };
    const record = o => o !== null && typeof o === 'object' && !Array.isArray(o);
    if (!record(input)) fail('expected an object');
    if (input.version !== VERSION) fail('unsupported version ' + input.version);
    if (!Array.isArray(input.properties) || !input.properties.length) fail('no properties');
    if (!Array.isArray(input.cards)) fail('no cards list');
    const doc = clone(input);
    const ids = new Set();
    for (const p of doc.properties) {
      if (!record(p) || typeof p.id !== 'string' || !p.id || ids.has(p.id)) fail('bad property id');
      if (!TYPES.includes(p.type)) fail('bad property type ' + p.type);
      ids.add(p.id);
      p.name = String(p.name ?? p.id);
      p.values = Array.isArray(p.values) ? p.values.map(String) : [];
      p.colors = record(p.colors) ? p.colors : {};
      p.default = normalize(p.type, startOf(p.default));
      p.totalSplit = !!p.totalSplit;
      if (!BINS.includes(p.bin)) p.bin = 'day';
    }
    for (const p of doc.properties) p.per = p.type === 'number' && doc.properties.some(d => d.id === p.per && d.type === 'date') ? p.per : null;
    for (const p of doc.properties) p.deadline = validDeadline(doc, p, p.deadline);
    const perProps = new Set(doc.properties.filter(p => p.per).map(p => p.id));
    const cardIds = new Set();
    for (const c of doc.cards) {
      if (!record(c) || typeof c.id !== 'string' || cardIds.has(c.id)) fail('bad card id');
      cardIds.add(c.id);
      c.values = record(c.values) ? c.values : {};
      for (const p of doc.properties) c.values[p.id] = normalize(p.type, c.values[p.id] ?? p.default);
      for (const k of Object.keys(c.values)) if (!ids.has(k)) delete c.values[k];
      c.notes = typeof c.notes === 'string' ? c.notes : '';
      c.links = Array.isArray(c.links) ? c.links.filter(l => record(l) && normalizeUrl(l.url)).map(l => ({ url: normalizeUrl(l.url), name: String(l.name || linkName(l.url)) })) : [];
      c.image = typeof c.image === 'string' && c.image.startsWith('data:image/') ? c.image : '';
      // #108: amounts per period { propId: { periodKey: number } } for number properties counted per period.
      const amounts = {};
      if (record(c.amounts)) for (const [pid, m] of Object.entries(c.amounts)) {
        if (!perProps.has(pid) || !record(m)) continue;
        const kept = Object.fromEntries(Object.entries(m).filter(([, n]) => typeof n === 'number' && Number.isFinite(n)));
        if (Object.keys(kept).length) amounts[pid] = kept;
      }
      if (Object.keys(amounts).length) c.amounts = amounts; else delete c.amounts;
    }
    if (!Array.isArray(doc.views)) doc.views = [];
    for (const v of doc.views) {
      if (!record(v) || typeof v.id !== 'string') fail('bad view');
      for (const k of ['x', 'y', 'color', 'total']) if (v[k] && !ids.has(v[k]) && !(k !== 'color' && k !== 'total' && String(v[k]).startsWith('arrows:')) && !(k === 'total' && v[k] === COUNT)) v[k] = null;
      // Optional settings, left out while they have their default value (so older saved views stay unchanged).
      if (record(v.hideEmpty) && (v.hideEmpty.x === true || v.hideEmpty.y === true)) v.hideEmpty = { x: v.hideEmpty.x === true, y: v.hideEmpty.y === true }; else delete v.hideEmpty;
      if (!['compact', 'full', 'all'].includes(v.cardSize)) delete v.cardSize;
      if (v.hideTitle !== true) delete v.hideTitle;
      // #115: text sizes, whole pixels from 9 to 32; left out when none is set.
      if (record(v.fonts)) {
        const f = {};
        for (const k of ['axis', 'head', 'title', 'field']) if (Number.isInteger(v.fonts[k]) && v.fonts[k] >= 9 && v.fonts[k] <= 32) f[k] = v.fonts[k];
        if (Object.keys(f).length) v.fonts = f; else delete v.fonts;
      } else delete v.fonts;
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
    }
    if (!doc.views.length) doc.views.push(createView(doc, 'Board'));
    if (!doc.views.some(v => v.id === doc.activeView)) doc.activeView = doc.views[0].id;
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
    for (const k of doc.connections) setConnectionSides(k, { fromSide: k.fromSide ?? null, toSide: k.toSide ?? null });
    for (const v of doc.views) {
      v.arrows = record(v.arrows) ? v.arrows : {};
      for (const k of Object.keys(v.arrows)) if (!['show', 'fade', 'hide'].includes(v.arrows[k])) delete v.arrows[k];
      if (!doc.connectionTypes.some(t => t.id === v.arrowType)) v.arrowType = doc.connectionTypes[0].id;
      for (const k of ['x', 'y']) if (String(v[k] || '').startsWith('arrows:') && !doc.connectionTypes.some(t => 'arrows:' + t.id === v[k])) v[k] = null;
      // Calculation along arrows (optional).
      const c = v.calc;
      if (c && !(record(c) && ids.has(c.prop) && doc.connectionTypes.some(t => t.id === c.arrows) && ['max', 'sum', 'min'].includes(c.mode) && ['forward', 'backward'].includes(c.dir))) v.calc = null;
      if (!c) v.calc = null;
    }
    // A view without a saved state counts as saved as it is now (#88).
    for (const v of doc.views) if (typeof v.base !== 'string') markSaved(v);
    return doc;
  }

  const prop = (doc, id) => doc.properties.find(p => p.id === id) || null;
  const card = (doc, id) => doc.cards.find(c => c.id === id) || null;
  const activeView = doc => doc.views.find(v => v.id === doc.activeView) || doc.views[0];

  // ---- Commands: all mutate the document in place. ----
  function addCard(doc, values = {}) {
    const c = { id: uid('c'), values: {}, notes: '', links: [], image: '' };
    for (const p of doc.properties) c.values[p.id] = normalize(p.type, p.id in values ? values[p.id] : p.default);
    doc.cards.push(c);
    return c;
  }
  function setValue(doc, cardId, propId, raw) {
    const c = card(doc, cardId), p = prop(doc, propId);
    if (!c || !p) return;
    c.values[p.id] = normalize(p.type, raw);
    // A value typed for the whole card replaces its amounts per period (#108).
    if (c.amounts?.[p.id]) { delete c.amounts[p.id]; if (!Object.keys(c.amounts).length) delete c.amounts; }
  }
  function deleteCards(doc, ids) {
    const gone = new Set(ids);
    doc.cards = doc.cards.filter(c => !gone.has(c.id));
    if (doc.connections) doc.connections = doc.connections.filter(k => !gone.has(k.from) && !gone.has(k.to));
    for (const v of doc.views) for (const map of Object.values(v.positions)) for (const id of gone) delete map[id];
  }
  function duplicateCards(doc, ids) {
    return ids.map(id => card(doc, id)).filter(Boolean).map(c => {
      const copy = { ...clone(c), id: uid('c') };
      doc.cards.push(copy);
      // The copy asks for the same slot; the layout moves it to the next free one.
      for (const v of doc.views) for (const map of Object.values(v.positions)) if (map[c.id]) map[copy.id] = { ...map[c.id] };
      return copy;
    });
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
    if (patch.type !== undefined && patch.type !== p.type) {
      if (!TYPES.includes(patch.type)) throw Error('Unknown property type');
      const from = p.type;
      p.type = patch.type;
      for (const c of doc.cards) {
        const old = c.values[p.id];
        c.values[p.id] = normalize(p.type, from === 'tags' ? old.join(', ') : old);
      }
      if (p.type !== 'text' && p.type !== 'tags') p.values = [];
      p.colors = {};
      p.default = normalize(p.type, from === 'tags' ? p.default.join(', ') : p.default);
      for (const v of doc.views) if (v.total === p.id && p.type !== 'number') v.total = null;
      if (p.type !== 'number') setPer(doc, p, null);
      if (p.type !== 'date') for (const q of doc.properties) if (q.per === p.id) setPer(doc, q, null);
    }
    if (patch.default !== undefined) p.default = normalize(p.type, patch.default);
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
    doc.properties = doc.properties.filter(p => p.id !== propId);
    for (const c of doc.cards) delete c.values[propId];
    for (const v of doc.views) {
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
      if (p.type === 'tags') { if (v.includes(from)) c.values[p.id] = normalize('tags', v.map(t => t === from ? to : t)); }
      else if (v === from) c.values[p.id] = to;
      else if (isRange(v)) c.values[p.id] = normalize('text', { from: v.from === from ? to : v.from, to: v.to === from ? to : v.to });
    }
    p.values = [...new Set(p.values.map(v => v === from ? to : v))];
    if (p.colors[from]) { p.colors[to] = p.colors[from]; delete p.colors[from]; }
    if (p.default === from) p.default = to;
    for (const v of doc.views) for (const t of v.filter.terms) if (t.prop === p.id && t.value === from) t.value = to;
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
  const viewState = v => { const { id, name, base, positions, ...rest } = v; return rest; };
  function markSaved(v) { v.base = stable(viewState(v)); }
  const isModified = v => typeof v.base === 'string' && v.base !== stable(viewState(v));
  function revertView(v) {
    if (typeof v.base !== 'string') return;
    for (const k of Object.keys(viewState(v))) delete v[k];
    Object.assign(v, JSON.parse(v.base));
  }
  // "Save as new view": the new view takes the current settings; the view they were made in goes back
  // to how it was last saved (it used to keep them too, so both views ended up changed).
  function saveViewAs(doc, name) {
    const cur = activeView(doc);
    const v = addView(doc, name, cur);
    revertView(cur);
    return v;
  }

  function addView(doc, name, from) {
    const v = from ? { ...clone(from), id: uid('v'), name } : createView(doc, name);
    markSaved(v);
    doc.views.push(v);
    doc.activeView = v.id;
    return v;
  }
  function deleteView(doc, viewId) {
    if (doc.views.length < 2) return;
    doc.views = doc.views.filter(v => v.id !== viewId);
    if (doc.activeView === viewId) doc.activeView = doc.views[0].id;
  }

  // ---- Links and images on cards ----
  // A link's name is its address without the scheme and "www." unless one is given.
  const linkName = url => String(url).replace(/^[a-z]+:\/\//i, '').replace(/^www\./, '').replace(/\/$/, '');
  function normalizeUrl(text) {
    const s = String(text || '').trim();
    if (!s || /\s/.test(s)) return '';
    // Only web, mail, phone and file links: never javascript: or data: addresses.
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
  function deleteConnections(doc, ids) { const gone = new Set(ids); doc.connections = doc.connections.filter(k => !gone.has(k.id)); }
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
    for (const v of doc.views) {
      delete v.arrows[id];
      if (v.arrowType === id) v.arrowType = doc.connectionTypes[0].id;
      for (const k of ['x', 'y']) if (v[k] === 'arrows:' + id) v[k] = null;
      if (v.calc?.arrows === id) v.calc = null;
    }
  }
  const PALETTE_ARROWS = ['#3d5a80', '#8a8f86', '#b5543c', '#4f7d55', '#7d5aa6', '#b08a2e'];

  // Snapshot undo history: exact and simple. Bounded by count and by memory (about 60 MB of snapshots),
  // so very large boards keep fewer undo steps.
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
      get canUndo() { return undo.length > 0; },
      get canRedo() { return redo.length > 0; }
    };
  }

  return {
    VERSION, TYPES, BINS, COUNT, PALETTE, uid, clone, emptyValue, isEmpty, isRange, rangeTypes, startOf, normalize, parseDate,
    createProperty, createView, blank, sample, validate, prop, card, activeView,
    addCard, setValue, deleteCards, duplicateCards, addProperty, updateProperty, deleteProperty, moveProperty,
    renameValue, setValueOrder, setColor, positionKey, setPosition, setSpanPlace, addView, deleteView, History,
    markSaved, isModified, revertView, saveViewAs,
    linkName, normalizeUrl, addLink, removeLink, setImage,
    DASHES, SIDES, setConnectionSides, moveConnectionEnd, setAmount, arrowType, addConnection, deleteConnections, reverseConnection, setConnectionType,
    addConnectionType, updateConnectionType, deleteConnectionType
  };
})();
if (typeof module !== 'undefined') module.exports = BoardModel;

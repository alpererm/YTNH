'use strict';
// Axis values, filtering, colours and totals derived from a board. No DOM access.
const BoardQuery = (() => {
  const M = typeof BoardModel !== 'undefined' ? BoardModel : require('./board-model.js');
  const EMPTY = '';
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  // The key a single value has on an axis property (string, '' for empty).
  function keyOf(prop, value) {
    if (!prop) return '*';
    if (M.isRange(value)) return keyOf(prop, value.from) + ' – ' + keyOf(prop, value.to);
    if (prop.type === 'checkbox') return value ? 'true' : 'false';
    if (M.isList(prop) && (Array.isArray(value) || value == null)) return (value || []).join(', '); // (one of several dates: below)
    if (M.isEmpty(value)) return EMPTY;
    return String(value);
  }
  // ---- Date bins: a date property can group its axis by week, month, quarter or year. ----
  const DAY = 864e5;
  const binOf = prop => prop && prop.type === 'date' && prop.bin && prop.bin !== 'day' ? prop.bin : null;
  const utc = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const iso = d => d.toISOString().slice(0, 10);
  const pad = n => String(n).padStart(2, '0');
  function isoWeek(s) {
    const d = utc(s), day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - day); // the Thursday of this week decides its year
    const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
    return { year: d.getUTCFullYear(), week: Math.ceil(((d - yearStart) / DAY + 1) / 7) };
  }
  function binKey(bin, s) {
    if (bin === 'week') { const { year, week } = isoWeek(s); return year + '-W' + pad(week); }
    if (bin === 'month') return s.slice(0, 7);
    if (bin === 'quarter') return s.slice(0, 4) + '-Q' + (Math.floor((+s.slice(5, 7) - 1) / 3) + 1);
    if (bin === 'year') return s.slice(0, 4);
    return s;
  }
  function addMonths(s, n) {
    const d = utc(s), day = d.getUTCDate();
    const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
    const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(day, last));
    return iso(target);
  }
  const addDays = (s, n) => iso(new Date(utc(s).getTime() + n * DAY));
  function binStart(bin, key) {
    if (bin === 'week') {
      const [y, w] = key.split('-W').map(Number), jan4 = new Date(Date.UTC(y, 0, 4));
      return addDays(iso(jan4), -((jan4.getUTCDay() || 7) - 1) + (w - 1) * 7);
    }
    if (bin === 'month') return key + '-01';
    if (bin === 'quarter') { const [y, q] = key.split('-Q').map(Number); return y + '-' + pad((q - 1) * 3 + 1) + '-01'; }
    if (bin === 'year') return key + '-01-01';
    return key;
  }
  // Moves a date by n bins (weeks keep the weekday; months clamp to the month's last day).
  function shiftDate(bin, s, n) {
    if (bin === 'week') return addDays(s, 7 * n);
    if (bin === 'month') return addMonths(s, n);
    if (bin === 'quarter') return addMonths(s, 3 * n);
    if (bin === 'year') return addMonths(s, 12 * n);
    return addDays(s, n);
  }
  const nextBin = (bin, key) => binKey(bin, shiftDate(bin, binStart(bin, key), 1));
  const binEnd = (bin, key) => addDays(binStart(bin, nextBin(bin, key)), -1);
  // Formatting dates with the browser is slow when a board shows thousands of them, so each label is
  // made once and remembered (the formatters are made once too).
  const MONTH_FMT = new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' });
  const DAY_FMT = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const labelCache = new Map();
  const remembered = (key, make) => { let v = labelCache.get(key); if (v === undefined) { if (labelCache.size > 20000) labelCache.clear(); labelCache.set(key, v = make()); } return v; };
  function binLabel(bin, key) {
    if (bin === 'week') { const [y, w] = key.split('-W'); return 'W' + +w + ' ' + y; }
    if (bin === 'month') return remembered('m' + key, () => MONTH_FMT.format(utc(key + '-01')));
    if (bin === 'quarter') { const [y, q] = key.split('-Q'); return 'Q' + q + ' ' + y; }
    return key;
  }
  const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  // Axis key of today on a date property (the current day, week, month…), or null.
  const todayKey = prop => prop && prop.type === 'date' ? (binOf(prop) ? binKey(binOf(prop), todayISO()) : todayISO()) : null;

  // ---- Steps along arrows: an axis that places each card by how many arrows lead to it. ----
  // A view axis id "arrows:<typeId>" becomes a read-only pseudo property of type 'level'.
  const ARROW_AXIS = 'arrows:';
  function arrowAxis(doc, typeId) {
    const t = M.arrowType(doc, typeId);
    if (!t) return null;
    const edges = doc.connections.filter(k => k.type === typeId);
    const succ = new Map(), pred = new Map(), nodes = new Set();
    for (const e of edges) {
      nodes.add(e.from); nodes.add(e.to);
      if (!succ.has(e.from)) succ.set(e.from, []);
      if (!pred.has(e.to)) pred.set(e.to, []);
      succ.get(e.from).push(e.to);
      pred.get(e.to).push(e.from);
    }
    const order = doc.cards.map(c => c.id).filter(id => nodes.has(id));
    // Depth-first search marks back edges, so cycles don't stop cards from getting a step.
    const state = new Map(), back = new Set();
    for (const root of order) {
      if (state.has(root)) continue;
      const stack = [[root, 0]];
      state.set(root, 1);
      while (stack.length) {
        const top = stack[stack.length - 1], next = (succ.get(top[0]) || [])[top[1]++];
        if (next === undefined) { state.set(top[0], 2); stack.pop(); continue; }
        if (state.get(next) === 1) back.add(top[0] + '>' + next);
        else if (!state.has(next)) { state.set(next, 1); stack.push([next, 0]); }
      }
    }
    // Longest-path layering over the remaining (acyclic) edges.
    const levels = new Map(), indeg = new Map(order.map(id => [id, 0]));
    for (const e of edges) if (!back.has(e.from + '>' + e.to)) indeg.set(e.to, indeg.get(e.to) + 1);
    const queue = order.filter(id => !indeg.get(id));
    for (const id of queue) levels.set(id, 0);
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i];
      for (const n of succ.get(id) || []) {
        if (back.has(id + '>' + n)) continue;
        levels.set(n, Math.max(levels.get(n) ?? 0, levels.get(id) + 1));
        indeg.set(n, indeg.get(n) - 1);
        if (!indeg.get(n)) queue.push(n);
      }
    }
    // Order inside each step by the average position of the cards pointing to it (fewer crossings).
    const rank = new Map(order.map((id, i) => [id, i]));
    const maxLevel = Math.max(0, ...levels.values());
    for (let sweep = 0; sweep < 3; sweep++) {
      for (let lv = 1; lv <= maxLevel; lv++) {
        const ids = order.filter(id => levels.get(id) === lv);
        const bary = id => { const ps = (pred.get(id) || []).filter(p => levels.get(p) < lv); return ps.length ? ps.reduce((s, p) => s + rank.get(p), 0) / ps.length : rank.get(id); };
        const slots = ids.map(id => rank.get(id)).sort((a, b) => a - b);
        ids.sort((a, b) => bary(a) - bary(b)).forEach((id, i) => rank.set(id, slots[i]));
      }
    }
    return { id: ARROW_AXIS + typeId, name: t.name + ' (steps)', type: 'level', values: [], colors: {}, levels, rank, maxLevel, arrowType: typeId };
  }
  // The property (or arrow-steps pseudo property) a view axis id stands for.
  const axisProp = (doc, id) => id && id.startsWith(ARROW_AXIS) ? arrowAxis(doc, id.slice(ARROW_AXIS.length)) : M.prop(doc, id);

  // The axis key of one (non-range) value: a date falls into its bin.
  const axisKeyOf = (prop, value) => binOf(prop) && !M.isEmpty(value) ? binKey(binOf(prop), value) : keyOf(prop, value);
  // The key of the box a card starts in (a range starts at its `from` value; tags at their first tag).
  const cardKey = (prop, card) => !prop ? '*'
    : prop.type === 'level' ? (prop.levels.has(card.id) ? String(prop.levels.get(card.id) + 1) : EMPTY)
    : M.multiDates(prop) ? ((card.values[prop.id] || []).length ? axisKeyOf(prop, card.values[prop.id][0]) : EMPTY)
    : M.isList(prop) ? ((card.values[prop.id] || [])[0] ?? EMPTY)
    : axisKeyOf(prop, M.startOf(card.values[prop.id]));
  // Keys a value puts on its axis: one for a single value, both ends for a range, every tag for tags, the
  // box (day, week, month…) of every date for several dates.
  const endKeys = (prop, value) => M.multiDates(prop) ? ((value || []).length ? [...new Set(value.map(d => axisKeyOf(prop, d)))] : [EMPTY])
    : M.isList(prop) ? ((value || []).length ? value : [EMPTY])
    : M.isRange(value) ? [axisKeyOf(prop, value.from), axisKeyOf(prop, value.to)] : [axisKeyOf(prop, value)];
  // Index span [first, last] of the axis keys a card covers.
  function cardSpan(prop, card, keys) {
    if (!prop) return [0, 0];
    if (prop.type === 'level') { const i = keys.indexOf(cardKey(prop, card)); return [Math.max(0, i), Math.max(0, i)]; }
    // #154: with hidden columns or rows, `keys.full` is the whole axis: a range covers the shown keys
    // between its ends, also when an end itself is hidden.
    if (keys.full) {
      const span = cardSpan(prop, card, keys.full), shown = keys.full.slice(span[0], span[1] + 1).map(k => keys.indexOf(k)).filter(i => i >= 0);
      return shown.length ? [shown[0], shown[shown.length - 1]] : [0, 0];
    }
    const idx = endKeys(prop, card.values[prop.id]).map(k => keys.indexOf(k)).filter(i => i >= 0);
    return idx.length ? [Math.min(...idx), Math.max(...idx)] : [0, 0];
  }
  // #154: the keys of an axis without the ones hidden in the view (always at least one is kept), with the
  // whole axis as `.full`; and whether a card has any part in the shown keys.
  function shownKeys(view, prop, keys) {
    const hidden = new Set(prop && view.hiddenKeys?.[prop.id] || []);
    if (!hidden.size) return keys;
    const kept = keys.filter(k => !hidden.has(k)), out = kept.length ? kept : keys.slice(0, 1);
    out.full = keys;
    return out;
  }
  function inShown(prop, card, keys) {
    if (!keys.full || !prop) return true;
    const span = M.isList(prop) ? null : cardSpan(prop, card, keys.full);
    const own = span ? keys.full.slice(span[0], span[1] + 1) : keys.full.filter(k => endKeys(prop, card.values[prop.id]).includes(k));
    return own.some(k => keys.includes(k));
  }
  const cardKeys = (prop, card, keys) => {
    if (M.isList(prop)) return keys.filter(k => endKeys(prop, card.values[prop.id]).includes(k));
    const [a, b] = cardSpan(prop, card, keys);
    return keys.slice(a, b + 1);
  };
  // The runs of neighbouring axis keys a card covers, as index pairs. A range or single value is one run;
  // tags that are not next to each other in the axis order make several runs: one linked copy each.
  function cardRuns(prop, card, keys) {
    if (!M.isList(prop)) return [cardSpan(prop, card, keys)];
    const idx = cardKeys(prop, card, keys).map(k => keys.indexOf(k)).sort((a, b) => a - b);
    // #158: several values of a text property: one instance in every value's box, never stretched.
    if (prop.multi) return idx.length ? idx.map(i => [i, i]) : [[0, 0]];
    const runs = [];
    for (const i of idx) {
      const last = runs[runs.length - 1];
      if (last && i === last[1] + 1) last[1] = i; else runs.push([i, i]);
    }
    return runs.length ? runs : [[0, 0]];
  }
  // Tags after one run of them moves or stretches: the tags of keys a..b become those of keys a2..b2.
  function retag(prop, keys, tags, a, b, a2, b2) {
    const drop = new Set(keys.slice(a, b + 1)), add = keys.slice(a2, b2 + 1).filter(k => k !== EMPTY);
    const kept = (tags || []).filter(t => !drop.has(t));
    return M.normalize('tags', [...kept, ...add.filter(k => !kept.includes(k))]);
  }

  function keyToValue(prop, key) {
    if (!prop || key === '*' || prop.type === 'level') return undefined;
    if (prop.type === 'checkbox') return key === 'true';
    if (key === EMPTY) return M.emptyValue(M.vtype(prop));
    if (binOf(prop)) return binStart(binOf(prop), key);
    return M.normalize(M.vtype(prop), key);
  }

  // The value that makes a card cover axis keys a..b. On a grouped date axis, an end that stays in the
  // same bin keeps its exact date; a new end takes the bin's first (from) or last (to) day.
  function spanValue(prop, keys, current, a, b) {
    const bin = binOf(prop);
    if (!bin) return a === b ? keyToValue(prop, keys[a]) : { from: keyToValue(prop, keys[a]), to: keyToValue(prop, keys[b]) };
    const cf = M.startOf(current), ct = M.isRange(current) ? current.to : current;
    const from = cf && binKey(bin, cf) === keys[a] ? cf : binStart(bin, keys[a]);
    if (a === b) return from;
    const to = ct && binKey(bin, ct) === keys[b] ? ct : binEnd(bin, keys[b]);
    return { from, to };
  }
  // Moves a value by n axis steps. Grouped dates move by whole bins and keep their exact days.
  function shiftValue(prop, keys, current, a, b, n) {
    const bin = binOf(prop);
    if (bin && !M.isEmpty(current) && keys[a + n] !== EMPTY && keys[b + n] !== EMPTY) {
      return M.isRange(current) ? { from: shiftDate(bin, current.from, n), to: shiftDate(bin, current.to, n) } : shiftDate(bin, current, n);
    }
    return spanValue(prop, keys, null, a + n, b + n);
  }

  // names.of(prop, key): a host's own words for a value (YTNH: “No date”, “This week”), or nothing.
  const names = { of: null };
  function label(prop, key) {
    if (!prop) return '';
    const own = names.of?.(prop, key);
    if (own) return own;
    if (prop.type === 'checkbox') return key === 'true' ? 'Yes' : 'No';
    if (prop.type === 'level') return key === EMPTY ? 'No arrows' : 'Step ' + key;
    if (key === EMPTY) return '(empty)';
    if (prop.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(key)) return binLabel(binOf(prop), key);
    if (prop.type === 'date') {
      return remembered('d' + key, () => { const d = new Date(key + 'T00:00:00'); return isNaN(d) ? key : DAY_FMT.format(d); });
    }
    return key;
  }

  // Ordered axis keys: predefined values first, then other values present on cards, then empty.
  function axisKeys(prop, cards) {
    if (!prop) return ['*'];
    if (prop.type === 'checkbox') return ['true', 'false'];
    if (prop.type === 'level') {
      const keys = Array.from({ length: prop.levels.size ? prop.maxLevel + 1 : 0 }, (_, i) => String(i + 1));
      if (cards.some(c => !prop.levels.has(c.id)) || !keys.length) keys.push(EMPTY);
      return keys;
    }
    const present = new Set(cards.flatMap(c => endKeys(prop, c.values[prop.id])));
    const keys = [];
    if (prop.type === 'text' || prop.type === 'tags') for (const v of prop.values) keys.push(v);
    const extra = [...present].filter(k => k !== EMPTY && !keys.includes(k));
    if (prop.type === 'number') extra.sort((a, b) => Number(a) - Number(b));
    else extra.sort(collator.compare);
    // Grouped dates make a continuous timeline: every bin from the first to the last, even empty ones.
    const bin = binOf(prop);
    if (bin && extra.length) {
      const last = extra[extra.length - 1];
      keys.push(extra[0]);
      for (let k = extra[0], n = 0; k < last && n < 1000; n++) keys.push(k = nextBin(bin, k));
    } else keys.push(...extra);
    if (present.has(EMPTY) || !keys.length) keys.push(EMPTY);
    return keys;
  }

  function hashColor(key) {
    let h = 0;
    for (const ch of String(key)) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return M.PALETTE[h % M.PALETTE.length];
  }
  function colorOf(prop, key) {
    if (!prop) return null;
    if (prop.colors[key]) return prop.colors[key];
    if (key === EMPTY) return null;
    if (prop.type === 'text') {
      const i = prop.values.indexOf(key);
      if (i >= 0) return M.PALETTE[i % M.PALETTE.length];
    }
    return hashColor(key);
  }

  // Filter terms: { prop, op, value }. Ops depend on type.
  const OPS = {
    is: 'is', isnot: 'is not', contains: 'contains', gt: 'is after / more than', lt: 'is before / less than',
    empty: 'is empty', notempty: 'is not empty',
    overdue: 'is overdue', today: 'is today', next7: 'is in the next 7 days', last7: 'was in the last 7 days',
    thisweek: 'is this week', thismonth: 'is this month'
  };
  // Relative date conditions: the period of days each one means, counted from today.
  const RELATIVE = ['overdue', 'today', 'next7', 'last7', 'thisweek', 'thismonth'];
  const NO_VALUE = ['empty', 'notempty', ...RELATIVE];
  function period(op, today = todayISO()) {
    switch (op) {
      case 'overdue': return ['0000-01-01', addDays(today, -1)];
      case 'today': return [today, today];
      case 'next7': return [today, addDays(today, 6)];
      case 'last7': return [addDays(today, -6), today];
      case 'thisweek': { const k = binKey('week', today); return [binStart('week', k), binEnd('week', k)]; }
      case 'thismonth': { const k = binKey('month', today); return [binStart('month', k), binEnd('month', k)]; }
    }
    return null;
  }
  function testTerm(prop, value, term) {
    // Several dates: a condition holds when one of them meets it ("is not": none of them is).
    if (M.multiDates(prop)) {
      const one = { ...prop, multi: false }, list = value || [];
      if (term.op === 'empty') return !list.length;
      if (term.op === 'notempty') return !!list.length;
      if (term.op === 'isnot') return !list.some(d => testTerm(one, d, { ...term, op: 'is' }));
      return list.some(d => testTerm(one, d, term));
    }
    if (RELATIVE.includes(term.op)) {
      if (prop.type !== 'date' || M.isEmpty(value)) return false;
      const [a, b] = period(term.op);
      const from = M.startOf(value), to = M.isRange(value) ? value.to : value;
      // Overdue means the whole date (or range) is past; the others mean it touches the period.
      return term.op === 'overdue' ? to <= b : from <= b && to >= a;
    }
    if (M.isRange(value)) {
      // A range matches "is"/"contains" at either end, "after" by its end and "before" by its start.
      if (term.op === 'gt') return testTerm(prop, value.to, term);
      if (term.op === 'lt') return testTerm(prop, value.from, term);
      if (term.op === 'isnot') return !testTerm(prop, value, { ...term, op: 'is' });
      return testTerm(prop, value.from, term) || testTerm(prop, value.to, term);
    }
    const empty = M.isEmpty(value) || (prop.type === 'checkbox' && !value);
    switch (term.op) {
      case 'empty': return empty;
      case 'notempty': return !empty;
      case 'contains': return keyOf(prop, value).toLowerCase().includes(String(term.value ?? '').toLowerCase());
      case 'gt': case 'lt': {
        if (empty) return false;
        const a = prop.type === 'number' ? value : keyOf(prop, value);
        const b = prop.type === 'number' ? Number(term.value) : String(term.value ?? '');
        return term.op === 'gt' ? a > b : a < b;
      }
      case 'isnot': return !testTerm(prop, value, { ...term, op: 'is' });
      default: {
        if (M.isList(prop)) return (value || []).some(t => t.toLowerCase() === String(term.value ?? '').toLowerCase());
        return keyOf(prop, value).toLowerCase() === keyOf(prop, M.normalize(prop.type, term.value)).toLowerCase();
      }
    }
  }
  function matches(doc, card, filter) {
    if (!filter) return true;
    const text = (filter.text || '').trim().toLowerCase();
    if (text) {
      const hay = (doc.properties.map(p => keyOf(p, card.values[p.id])).join('\n') + '\n' + (card.notes || '') + '\n'
        + (card.links || []).map(l => l.name + ' ' + l.url).join('\n')).toLowerCase();
      if (!text.split(/\s+/).every(word => hay.includes(word))) return false;
    }
    const terms = (filter.terms || []).filter(t => M.prop(doc, t.prop));
    if (!terms.length) return true;
    const ok = t => { const p = M.prop(doc, t.prop); return testTerm(p, card.values[p.id], t); };
    return filter.match === 'any' ? terms.some(ok) : terms.every(ok);
  }
  // #177: cards hidden in the view (right-click → Hide) are left out as if they were deleted.
  const hiddenSet = view => new Set(view.hiddenCards || []);
  // The cards shown on the open board: the ones on it (cards inside cards have their own board), not hidden, matching the filter.
  // The filter can also hide inactive cards and repeating todos (YTNH's "Hide inactive" and "Hide recurring").
  // Cards just ticked done stay shown for a moment before "Hide inactive" hides them (as in YTNH).
  const graceIds = new Set();
  const visibleCards = (doc, view) => { const hid = hiddenSet(view), f = view.filter; return M.boardCards(doc).filter(c => !hid.has(c.id) && matches(doc, c, f) && !(f.hideInactive && inactive(doc, c) && !graceIds.has(c.id)) && !(f.hideRepeating && c.kind === 'todo' && c.recurrence)); };
  // #177: the board without the view's hidden cards and their arrows (for calculations along arrows).
  function withoutHidden(doc, view) {
    const hid = hiddenSet(view);
    if (!hid.size) return doc;
    return { ...doc, cards: M.boardCards(doc).filter(c => !hid.has(c.id)), connections: doc.connections.filter(k => !hid.has(k.from) && !hid.has(k.to)) };
  }

  function compareBy(prop) {
    return (a, b) => {
      const first = v => M.isList(prop) ? (v || [])[0] : M.startOf(v); // #158: several values sort by the first
      const va = first(a.values[prop.id]), vb = first(b.values[prop.id]);
      const ea = M.isEmpty(va), eb = M.isEmpty(vb);
      if (ea || eb) return ea - eb;
      if (prop.type === 'number') return va - vb;
      if (prop.type === 'checkbox') return vb - va;
      if (prop.type === 'text' && prop.values.length) {
        const ia = prop.values.indexOf(va), ib = prop.values.indexOf(vb);
        if (ia !== ib) return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib);
      }
      return collator.compare(keyOf(prop, va), keyOf(prop, vb));
    };
  }

  // ---- #108: amounts per period ----
  // The date property a number property is counted per period of, or null.
  const perProp = (doc, p) => p && p.type === 'number' && p.per ? (M.prop(doc, p.per)?.type === 'date' ? M.prop(doc, p.per) : null) : null;
  // The periods (bins of the date property: years, weeks…) a card's dates cover, in order.
  function periodKeys(dateProp, card) {
    const v = card.values[dateProp.id];
    if (M.isEmpty(v)) return [];
    const bin = binOf(dateProp), key = s => bin ? binKey(bin, s) : s;
    const first = key(M.startOf(v)), last = key(M.isRange(v) ? v.to : v);
    const keys = [first];
    for (let k = first, n = 0; k < last && n < 400; n++) keys.push(k = bin ? nextBin(bin, k) : addDays(k, 1));
    return keys;
  }
  // A card's amounts for the periods it covers: [{ key, label, n }] (n undefined when none is entered),
  // or null when the property isn't counted per period.
  function periodAmounts(doc, p, card) {
    const dp = perProp(doc, p);
    if (!dp) return null;
    const m = card.amounts?.[p.id] || {};
    return periodKeys(dp, card).map(key => ({ key, label: label(dp, key), n: m[key] }));
  }

  // Sums of a number property per column, row, box and overall.
  function totals(doc, view, cards) {
    // "Number of cards" counts each card once in every column, row and box it covers.
    const tp = view.total === M.COUNT ? { id: M.COUNT, type: 'number', count: true } : M.prop(doc, view.total);
    if (!tp || tp.type !== 'number') return null;
    const xp = axisProp(doc, view.x), yp = axisProp(doc, view.y);
    const xKeys = axisKeys(xp, M.boardCards(doc)), yKeys = axisKeys(yp, M.boardCards(doc));
    const out = { cols: {}, rows: {}, boxes: {}, all: 0 };
    const add = (map, key, n) => { map[key] = (map[key] || 0) + n; };
    // #108: with amounts per period and the date property on an axis, each column (row) of that axis
    // counts the card's amount for its period.
    const dp = perProp(doc, tp), along = dp && xp?.id === dp.id ? 'x' : dp && yp?.id === dp.id ? 'y' : null;
    for (const c of cards) {
      const m = along && c.amounts?.[tp.id];
      if (m) {
        const xs = cardKeys(xp, c, xKeys), ys = cardKeys(yp, c, yKeys);
        const [periods, others] = along === 'x' ? [xs, ys] : [ys, xs];
        const [pMap, oMap] = along === 'x' ? [out.cols, out.rows] : [out.rows, out.cols];
        const div = tp.totalSplit ? others.length : 1;
        let sum = 0;
        for (const pk of periods) {
          const n = m[pk] || 0;
          sum += n;
          add(pMap, pk, n);
          for (const ok of others) add(out.boxes, along === 'x' ? pk + '\u0001' + ok : ok + '\u0001' + pk, n / div);
        }
        for (const ok of others) add(oMap, ok, sum / div);
        out.all += sum;
        continue;
      }
      const n = tp.count ? 1 : M.startOf(c.values[tp.id]);
      if (typeof n !== 'number') continue;
      // A spanning card counts fully in every box it covers, or is split evenly when the property says so.
      const xs = cardKeys(xp, c, xKeys), ys = cardKeys(yp, c, yKeys);
      const split = tp.totalSplit;
      for (const xk of xs) add(out.cols, xk, split ? n / xs.length : n);
      for (const yk of ys) add(out.rows, yk, split ? n / ys.length : n);
      for (const xk of xs) for (const yk of ys) add(out.boxes, xk + '\u0001' + yk, split ? n / (xs.length * ys.length) : n);
      out.all += n;
    }
    return out;
  }
  // ---- Deadlines: late cards and arrows that go against the dates ----
  const endOf = v => M.isRange(v) ? v.to : Array.isArray(v) ? v[v.length - 1] : v;
  const isDone = (doc, card, d) => {
    const p = d.done && M.prop(doc, d.done);
    if (!p) return false;
    const v = card.values[p.id];
    // A todo's built-in Status: Done and Cancelled are both finished (and a note is never late on it).
    if (p.builtin === 'status') return card.kind !== 'todo' || v === 'Done' || v === 'Cancelled';
    return p.type === 'checkbox' ? !!v : M.isList(p) ? (v || []).includes(d.value) : M.startOf(v) === d.value || (M.isRange(v) && v.to === d.value);
  };
  // The deadline properties of a board (date properties marked as deadlines).
  const deadlines = doc => doc.properties.filter(p => p.type === 'date' && p.deadline);
  // The deadline properties whose date has passed on a card that is not done, or [].
  // An unfinished todo is also late when its Milestone week or its Target months have passed (as in YTNH).
  function lateBy(doc, card, today = todayISO()) {
    const out = deadlines(doc).filter(p => { const v = card.values[p.id]; return !M.isEmpty(v) && endOf(v) < today && !isDone(doc, card, p.deadline); });
    if (card.kind === 'todo' && !['Done', 'Cancelled'].includes(card.values['todo-status'])) {
      const ms = M.prop(doc, 'todo-milestone'), tg = M.prop(doc, 'todo-target');
      const mv = ms && endOf(card.values[ms.id]), tv = tg && endOf(card.values[tg.id]);
      if (mv) { const d = new Date(mv + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + (7 - (d.getUTCDay() || 7))); if (d.toISOString().slice(0, 10) < today) out.push(ms); }
      if (tv && tv.slice(0, 7) < today.slice(0, 7)) out.push(tg);
    }
    return out;
  }
  // YTNH's "inactive": a todo that is Done, Cancelled or On hold; a note follows the nearest todo it sits in.
  function inactive(doc, card) {
    const done = c => ['Done', 'Cancelled', 'On hold'].includes(c.values['todo-status']);
    const seen = new Set();
    for (let c = card; c && !seen.has(c.id); c = c.parent && M.card(doc, c.parent)) {
      seen.add(c.id);
      if (c.kind === 'todo') return done(c);
    }
    return false;
  }
  // Arrows of an ordered type ("comes before") whose first card is due after the second one.
  function dateConflicts(doc, connections = doc.connections) {
    const d = deadlines(doc)[0];
    if (!d) return new Set();
    const ordered = new Set(doc.connectionTypes.filter(t => t.ordered).map(t => t.id));
    const out = new Set();
    for (const k of connections) {
      if (!ordered.has(k.type)) continue;
      const a = M.card(doc, k.from)?.values[d.id], b = M.card(doc, k.to)?.values[d.id];
      if (!M.isEmpty(a) && !M.isEmpty(b) && endOf(a) > endOf(b)) out.add(k.id);
    }
    return out;
  }
  // The axis keys some of these cards cover (to hide empty columns or rows).
  function usedKeys(prop, keys, cards) {
    if (!prop) return keys;
    const used = new Set(cards.flatMap(c => cardKeys(prop, c, keys)));
    const kept = keys.filter(k => used.has(k)), out = kept.length ? kept : keys.slice(0, 1);
    if (keys.full) out.full = keys.full; // #154
    return out;
  }
  const formatNumber = n => Number.isInteger(n) ? n.toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: 2 });

  // Text shown for a value on cards and in the editor.
  function display(prop, value) {
    if (M.isRange(value)) return label(prop, keyOf(prop, value.from)) + ' – ' + label(prop, keyOf(prop, value.to));
    return label(prop, keyOf(prop, value));
  }
  // #151: how a date shows on cards: 'date' 30/11/2026, 'week' W48 2026, 'month' Nov 2026, 'quarter' Q4 2026,
  // 'year' 2026; anything else (no choice) keeps the usual 30 Nov 2026. A range whose ends fall in the same
  // week, month… shows it once.
  const DATE_SHOWS = ['date', 'week', 'month', 'quarter', 'year'];
  function dateText(prop, value, fmt) {
    if (!DATE_SHOWS.includes(fmt) || M.isEmpty(value)) return display(prop, value);
    const one = s => fmt === 'date' ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : binLabel(fmt, binKey(fmt, s));
    if (!M.isRange(value)) return one(value);
    const a = one(value.from), b = one(value.to);
    return a === b ? a : a + ' – ' + b;
  }

  // ---- Calculations along arrows ----
  // calc = { prop, arrows, mode: 'max' | 'sum' | 'min', dir: 'forward' | 'backward' }.
  // Each card gets its own value plus what flows in along the arrows (backward = against the arrows,
  // for roll-ups where arrows point from a parent to its parts). Cards in or after a cycle get Infinity.
  function propagate(doc, calc) {
    const p = calc && M.prop(doc, calc.prop);
    if (!p || p.type !== 'number' || !M.arrowType(doc, calc.arrows)) return null;
    const val = new Map(doc.cards.map(c => { const v = M.startOf(c.values[p.id]); return [c.id, typeof v === 'number' ? v : 0]; }));
    const edges = doc.connections.filter(k => k.type === calc.arrows).map(k => calc.dir === 'backward' ? { from: k.to, to: k.from, id: k.id } : { from: k.from, to: k.to, id: k.id });
    const pred = new Map(), succ = new Map(), indeg = new Map(doc.cards.map(c => [c.id, 0]));
    for (const e of edges) {
      if (!pred.has(e.to)) pred.set(e.to, []);
      if (!succ.has(e.from)) succ.set(e.from, []);
      pred.get(e.to).push(e.from); succ.get(e.from).push(e.to);
      indeg.set(e.to, indeg.get(e.to) + 1);
    }
    const order = doc.cards.map(c => c.id).filter(id => !indeg.get(id));
    for (let i = 0; i < order.length; i++) for (const n of succ.get(order[i]) || []) { indeg.set(n, indeg.get(n) - 1); if (!indeg.get(n)) order.push(n); }
    const acc = new Map(doc.cards.map(c => [c.id, Infinity]));
    for (const id of order) {
      const ins = (pred.get(id) || []).map(q => calc.mode === 'sum' ? acc.get(q) / succ.get(q).length : acc.get(q));
      const flow = !ins.length ? 0 : calc.mode === 'sum' ? ins.reduce((a, b) => a + b, 0) : calc.mode === 'min' ? Math.min(...ins) : Math.max(...ins);
      acc.set(id, val.get(id) + flow);
    }
    const connected = new Set(edges.flatMap(e => [e.from, e.to]));
    const out = { values: acc, connected, cycles: doc.cards.length - order.length, largest: Math.max(0, ...[...connected].map(id => acc.get(id)).filter(Number.isFinite)) };
    if (calc.mode === 'max') {
      // Float: how much a card can slip without delaying the end; the critical path has none.
      const end = out.largest, late = new Map();
      for (let i = order.length - 1; i >= 0; i--) {
        const id = order[i], next = succ.get(id) || [];
        late.set(id, next.length ? Math.min(...next.map(s => late.get(s) - val.get(s))) : end);
      }
      out.float = new Map(order.map(id => [id, late.get(id) - acc.get(id)]));
      out.critical = new Set(order.filter(id => connected.has(id) && Math.abs(out.float.get(id)) < 1e-9));
      out.criticalArrows = new Set(edges.filter(e => out.critical.has(e.from) && out.critical.has(e.to) && Math.abs(acc.get(e.to) - val.get(e.to) - acc.get(e.from)) < 1e-9).map(e => e.id));
    }
    return out;
  }

  // Cards reachable from a card along arrows (both directions), with their distance, up to a depth.
  function reach(doc, id, depth, types = null) {
    const dist = new Map([[id, 0]]), queue = [id];
    const links = doc.connections.filter(k => !types || types.has(k.type));
    for (let i = 0; i < queue.length; i++) {
      const cur = queue[i], d = dist.get(cur);
      if (d >= depth) continue;
      for (const k of links) {
        const other = k.from === cur ? k.to : k.to === cur ? k.from : null;
        if (other && !dist.has(other)) { dist.set(other, d + 1); queue.push(other); }
      }
    }
    return dist;
  }

  // #140: the colour an arrow is drawn in on a given background. The chosen colour is kept as it is when it
  // stands out enough (contrast of at least 3:1, the usual minimum for lines and graphics); otherwise only its
  // lightness changes, darker on a light background and lighter on a dark one, so its hue stays recognisable.
  const MIN_CONTRAST = 3;
  function luminance(hex) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
    if (!m) return null;
    const [r, g, b] = m.slice(1).map(x => parseInt(x, 16) / 255).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  function hslHex(hue, sat, light) {
    const f = n => { const k = (n + hue / 30) % 12, a = sat * Math.min(light, 1 - light); return light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return '#' + [0, 8, 4].map(n => Math.round(f(n) * 255).toString(16).padStart(2, '0')).join('');
  }
  // #142: `min` lets grid lines ask for less contrast than arrows, so subtle lines stay subtle but never vanish.
  function legibleColor(hex, bg, need = MIN_CONTRAST) {
    if (luminance(hex) === null || luminance(bg) === null || contrast(hex, bg) >= need) return hex;
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
    const hue = !d ? 0 : max === r ? 60 * (((g - b) / d) % 6) : max === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
    const darken = luminance(bg) > 0.18;
    for (let step = 1; step <= 100; step++) {
      const nl = darken ? l * (1 - step / 100) : l + (1 - l) * step / 100;
      const c = hslHex((hue + 360) % 360, s, nl);
      if (contrast(c, bg) >= need) return c;
    }
    return darken ? '#000000' : '#ffffff';
  }

  return { contrast, shownKeys, inShown, EMPTY, OPS, RELATIVE, NO_VALUE, period, ARROW_AXIS, axisProp, arrowAxis, reach, propagate, keyOf, axisKeyOf, cardKey, endKeys, cardSpan, cardKeys, cardRuns, retag, display, keyToValue, spanValue, shiftValue,
    binOf, binKey, binStart, binEnd, shiftDate, todayKey, label, names, axisKeys, colorOf, testTerm, matches, visibleCards, inactive, graceIds, withoutHidden, compareBy, totals, formatNumber, lateBy, dateConflicts, deadlines, usedKeys, perProp, periodKeys, periodAmounts, legibleColor, DATE_SHOWS, dateText };
})();
if (typeof module !== 'undefined') module.exports = BoardQuery;

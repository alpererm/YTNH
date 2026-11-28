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
    if (prop.type === 'tags') return (value || []).join(', ');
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
  function binLabel(bin, key) {
    if (bin === 'week') { const [y, w] = key.split('-W'); return 'W' + +w + ' ' + y; }
    if (bin === 'month') return utc(key + '-01').toLocaleDateString(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' });
    if (bin === 'quarter') { const [y, q] = key.split('-Q'); return 'Q' + q + ' ' + y; }
    return key;
  }
  const todayISO = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  // Axis key of today on a date property (the current day, week, month…), or null.
  const todayKey = prop => prop && prop.type === 'date' ? (binOf(prop) ? binKey(binOf(prop), todayISO()) : todayISO()) : null;

  // The axis key of one (non-range) value: a date falls into its bin.
  const axisKeyOf = (prop, value) => binOf(prop) && !M.isEmpty(value) ? binKey(binOf(prop), value) : keyOf(prop, value);
  // The key of the box a card starts in (a range starts at its `from` value).
  const cardKey = (prop, card) => prop ? axisKeyOf(prop, M.startOf(card.values[prop.id])) : '*';
  // Keys of a value's ends: one for a single value, two for a range.
  const endKeys = (prop, value) => M.isRange(value) ? [axisKeyOf(prop, value.from), axisKeyOf(prop, value.to)] : [axisKeyOf(prop, value)];
  // Index span [first, last] of the axis keys a card covers.
  function cardSpan(prop, card, keys) {
    if (!prop) return [0, 0];
    const idx = endKeys(prop, card.values[prop.id]).map(k => keys.indexOf(k)).filter(i => i >= 0);
    return idx.length ? [Math.min(...idx), Math.max(...idx)] : [0, 0];
  }
  const cardKeys = (prop, card, keys) => { const [a, b] = cardSpan(prop, card, keys); return keys.slice(a, b + 1); };

  function keyToValue(prop, key) {
    if (!prop || key === '*') return undefined;
    if (prop.type === 'checkbox') return key === 'true';
    if (key === EMPTY) return M.emptyValue(prop.type);
    if (binOf(prop)) return binStart(binOf(prop), key);
    return M.normalize(prop.type, key);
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

  function label(prop, key) {
    if (!prop) return '';
    if (prop.type === 'checkbox') return key === 'true' ? 'Yes' : 'No';
    if (key === EMPTY) return '(empty)';
    if (prop.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(key)) return binLabel(binOf(prop), key);
    if (prop.type === 'date') {
      const d = new Date(key + 'T00:00:00');
      return isNaN(d) ? key : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
    }
    return key;
  }

  // Ordered axis keys: predefined values first, then other values present on cards, then empty.
  function axisKeys(prop, cards) {
    if (!prop) return ['*'];
    if (prop.type === 'checkbox') return ['true', 'false'];
    const present = new Set(cards.flatMap(c => endKeys(prop, c.values[prop.id])));
    const keys = [];
    if (prop.type === 'text') for (const v of prop.values) keys.push(v);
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
    empty: 'is empty', notempty: 'is not empty'
  };
  function testTerm(prop, value, term) {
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
        if (prop.type === 'tags') return (value || []).some(t => t.toLowerCase() === String(term.value ?? '').toLowerCase());
        return keyOf(prop, value).toLowerCase() === keyOf(prop, M.normalize(prop.type, term.value)).toLowerCase();
      }
    }
  }
  function matches(doc, card, filter) {
    if (!filter) return true;
    const text = (filter.text || '').trim().toLowerCase();
    if (text) {
      const hay = doc.properties.map(p => keyOf(p, card.values[p.id])).join('\n').toLowerCase() + '\n' + (card.notes || '').toLowerCase();
      if (!text.split(/\s+/).every(word => hay.includes(word))) return false;
    }
    for (const t of filter.terms || []) {
      const p = M.prop(doc, t.prop);
      if (p && !testTerm(p, card.values[p.id], t)) return false;
    }
    return true;
  }
  const visibleCards = (doc, view) => doc.cards.filter(c => matches(doc, c, view.filter));

  function compareBy(prop) {
    return (a, b) => {
      const va = M.startOf(a.values[prop.id]), vb = M.startOf(b.values[prop.id]);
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

  // Sums of a number property per column, row, box and overall.
  function totals(doc, view, cards) {
    const tp = M.prop(doc, view.total);
    if (!tp || tp.type !== 'number') return null;
    const xp = M.prop(doc, view.x), yp = M.prop(doc, view.y);
    const xKeys = axisKeys(xp, doc.cards), yKeys = axisKeys(yp, doc.cards);
    const out = { cols: {}, rows: {}, boxes: {}, all: 0 };
    const add = (map, key, n) => { map[key] = (map[key] || 0) + n; };
    for (const c of cards) {
      const n = M.startOf(c.values[tp.id]);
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
  const formatNumber = n => Number.isInteger(n) ? n.toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: 2 });

  // Text shown for a value on cards and in the editor.
  function display(prop, value) {
    if (M.isRange(value)) return label(prop, keyOf(prop, value.from)) + ' – ' + label(prop, keyOf(prop, value.to));
    return label(prop, keyOf(prop, value));
  }

  return { EMPTY, OPS, keyOf, axisKeyOf, cardKey, endKeys, cardSpan, cardKeys, display, keyToValue, spanValue, shiftValue,
    binOf, binKey, binStart, binEnd, shiftDate, todayKey, label, axisKeys, colorOf, testTerm, matches, visibleCards, compareBy, totals, formatNumber };
})();
if (typeof module !== 'undefined') module.exports = BoardQuery;

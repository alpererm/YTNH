'use strict';
// Axis values, filtering, colours and totals derived from a board. No DOM access.
const BoardQuery = (() => {
  const M = typeof BoardModel !== 'undefined' ? BoardModel : require('./board-model.js');
  const EMPTY = '';
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

  // The key a card has on an axis property (string, '' for empty).
  function keyOf(prop, value) {
    if (!prop) return '*';
    if (prop.type === 'checkbox') return value ? 'true' : 'false';
    if (prop.type === 'tags') return (value || []).join(', ');
    if (M.isEmpty(value)) return EMPTY;
    return String(value);
  }
  const cardKey = (prop, card) => keyOf(prop, prop ? card.values[prop.id] : null);

  function keyToValue(prop, key) {
    if (!prop || key === '*') return undefined;
    if (prop.type === 'checkbox') return key === 'true';
    if (key === EMPTY) return M.emptyValue(prop.type);
    return M.normalize(prop.type, key);
  }

  function label(prop, key) {
    if (!prop) return '';
    if (prop.type === 'checkbox') return key === 'true' ? 'Yes' : 'No';
    if (key === EMPTY) return '(empty)';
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
    const present = new Set(cards.map(c => cardKey(prop, c)));
    const keys = [];
    if (prop.type === 'text') for (const v of prop.values) keys.push(v);
    const extra = [...present].filter(k => k !== EMPTY && !keys.includes(k));
    if (prop.type === 'number') extra.sort((a, b) => Number(a) - Number(b));
    else extra.sort(collator.compare);
    keys.push(...extra);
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
      const va = a.values[prop.id], vb = b.values[prop.id];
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
    const out = { cols: {}, rows: {}, boxes: {}, all: 0 };
    for (const c of cards) {
      const n = c.values[tp.id];
      if (typeof n !== 'number') continue;
      const xk = cardKey(xp, c), yk = cardKey(yp, c);
      out.cols[xk] = (out.cols[xk] || 0) + n;
      out.rows[yk] = (out.rows[yk] || 0) + n;
      out.boxes[xk + '\u0001' + yk] = (out.boxes[xk + '\u0001' + yk] || 0) + n;
      out.all += n;
    }
    return out;
  }
  const formatNumber = n => Number.isInteger(n) ? n.toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: 2 });

  return { EMPTY, OPS, keyOf, cardKey, keyToValue, label, axisKeys, colorOf, testTerm, matches, visibleCards, compareBy, totals, formatNumber };
})();
if (typeof module !== 'undefined') module.exports = BoardQuery;

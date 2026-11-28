'use strict';
// JSON and CSV conversion for boards. No DOM access.
const BoardIO = (() => {
  const M = typeof BoardModel !== 'undefined' ? BoardModel : require('./board-model.js');
  const Q = typeof BoardQuery !== 'undefined' ? BoardQuery : require('./board-query.js');

  const toJSON = doc => JSON.stringify(doc, null, 1);
  function fromJSON(text) {
    let data;
    try { data = JSON.parse(text); } catch { throw Error('Not a valid board file: it is not JSON.'); }
    return M.validate(data);
  }

  // RFC 4180 CSV parsing: quoted fields, doubled quotes, CRLF or LF, separator , or ;.
  function parseCSV(text) {
    text = String(text).replace(/^﻿/, '');
    const firstLine = text.split(/\r?\n/, 1)[0];
    const sep = (firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length ? ';' : ',';
    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false; }
        else field += ch;
      } else if (ch === '"' && field === '') quoted = true;
      else if (ch === sep) { row.push(field); field = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += ch;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter(r => r.some(cell => cell.trim() !== ''));
  }

  const csvCell = v => /[",\n\r;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;

  // Ranges are written "from..to" in CSV.
  const RANGE = /^(.+?)\.\.(.+)$/;
  const cellOf = (p, v) => M.isRange(v) ? Q.keyOf(p, v.from) + '..' + Q.keyOf(p, v.to) : Q.keyOf(p, v);
  function parseCell(p, cell) {
    const m = M.rangeTypes.includes(p.type) && RANGE.exec(String(cell ?? '').trim());
    return m ? { from: m[1].trim(), to: m[2].trim() } : cell ?? '';
  }

  function guessType(cells) {
    const filled = cells.flatMap(s => { const m = RANGE.exec(s.trim()); return m ? [m[1], m[2]] : [s]; }).map(s => s.trim()).filter(Boolean);
    if (!filled.length) return 'text';
    if (filled.every(s => M.parseDate(s))) return 'date';
    if (filled.every(s => /^-?\d+([.,]\d+)?$/.test(s))) return 'number';
    if (filled.every(s => /^(true|false|yes|no)$/i.test(s))) return 'checkbox';
    return 'text';
  }

  // Imports CSV rows into a board. With `into`, cards are added to that board and columns are matched
  // to properties by name (new columns become new properties); otherwise a new board is created.
  function importCSV(text, into = null) {
    const rows = parseCSV(text);
    if (!rows.length) throw Error('The CSV file is empty.');
    const header = rows[0].map((h, i) => h.trim() || 'Column ' + (i + 1));
    const body = rows.slice(1);
    const doc = into || { version: M.VERSION, properties: [], cards: [], views: [], activeView: null, connectionTypes: M.blank().connectionTypes, connections: [] };
    const notesCol = header.findIndex(h => /^notes$/i.test(h));
    const linksCol = header.findIndex(h => /^links?$/i.test(h));
    const map = [];
    header.forEach((name, i) => {
      if (i === notesCol || i === linksCol) { map.push(null); return; }
      let p = doc.properties.find(q => q.name.toLowerCase() === name.toLowerCase());
      if (!p && !doc.properties.length) {
        doc.properties.push(p = M.createProperty(name, 'text', { id: 'title' }));
      } else if (!p) {
        const type = guessType(body.map(r => r[i] ?? ''));
        p = M.addProperty(doc, name, type);
      }
      map.push(p);
    });
    if (!doc.properties.length) doc.properties.push(M.createProperty('Title', 'text', { id: 'title' }));
    for (const r of body) {
      const values = {};
      map.forEach((p, i) => { if (p) values[p.id] = parseCell(p, r[i]); });
      const c = M.addCard(doc, values);
      if (notesCol >= 0) c.notes = (r[notesCol] ?? '').trim();
      if (linksCol >= 0) for (const url of String(r[linksCol] ?? '').split(/\s+/)) M.addLink(doc, c.id, url);
    }
    if (!into) {
      // Predefined values keep first-seen order for short text columns, so rows/columns look natural.
      for (const p of doc.properties.slice(1)) {
        if (p.type !== 'text') continue;
        const seen = [...new Set(doc.cards.flatMap(c => Q.endKeys(p, c.values[p.id])).filter(Boolean))];
        if (seen.length && seen.length <= 12) p.values = seen;
      }
      const view = M.createView(doc, 'Imported');
      doc.views.push(view);
      doc.activeView = view.id;
    }
    return doc;
  }

  function exportCSV(doc, cards = doc.cards) {
    const lines = [[...doc.properties.map(p => p.name), 'Notes', 'Links'].map(csvCell).join(',')];
    for (const c of cards) {
      lines.push([...doc.properties.map(p => cellOf(p, c.values[p.id])), c.notes || '', (c.links || []).map(l => l.url).join(' ')].map(csvCell).join(','));
    }
    return lines.join('\r\n') + '\r\n';
  }

  // ---- Hyper Plan (.hp) import ----
  // A .hp file is XML whose attribute values are URL-encoded. Only elements and attributes are needed,
  // so a small tokenizer does: <name attr="…"> … </name> and <name attr="…"/>.
  function parseXML(text) {
    const root = { name: '#root', attrs: {}, children: [] }, stack = [root];
    const entity = s => s.replace(/&(quot|amp|lt|gt|apos);/g, (_, e) => ({ quot: '"', amp: '&', lt: '<', gt: '>', apos: "'" })[e]);
    const tag = /<(\/?)([A-Za-z_][\w.-]*)((?:\s+[\w.-]+\s*=\s*"[^"]*")*)\s*(\/?)>/g;
    let m;
    while ((m = tag.exec(text))) {
      const [, close, name, attrText, selfClose] = m;
      if (close) { if (stack.length > 1) stack.pop(); continue; }
      const attrs = {};
      for (const a of attrText.matchAll(/([\w.-]+)\s*=\s*"([^"]*)"/g)) attrs[a[1]] = entity(a[2]);
      const node = { name, attrs, children: [] };
      stack[stack.length - 1].children.push(node);
      if (!selfClose) stack.push(node);
    }
    return root;
  }
  const dec = s => { try { return decodeURIComponent(String(s ?? '')); } catch { return String(s ?? ''); } };
  const child = (node, name) => node?.children.find(c => c.name === name) || null;
  const kids = (node, name) => node?.children.filter(c => c.name === name) || [];
  const val = (node, name) => { const c = child(node, name); return c ? c.attrs.value : undefined; };
  const num = (node, name, d = 0) => { const v = Number(val(node, name)); return Number.isFinite(v) ? v : d; };
  const rgbHex = s => { const p = dec(s).split(',').map(Number); return p.length === 3 && p.every(Number.isFinite) ? '#' + p.map(n => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0')).join('') : null; };
  // Splits "a,b%2Cc" into decoded items; commas inside values are encoded as %2C.
  const list = s => s === undefined || s === '' ? [] : String(s).split(',').map(dec);
  function hexToDataUrl(hex) {
    if (!/^[0-9a-f]+$/i.test(hex || '') || hex.length % 2) return '';
    let bin = '';
    for (let i = 0; i < hex.length; i += 2) bin += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
    const b64 = typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64');
    const mime = hex.startsWith('89504e47') ? 'image/png' : hex.startsWith('ffd8') ? 'image/jpeg' : hex.startsWith('424d') ? 'image/bmp' : 'image/png';
    return 'data:' + mime + ';base64,' + b64;
  }

  // Imports a Hyper Plan plan: properties (types, value lists, value colours), cards (values, notes,
  // links, images), arrow types and arrows, and the current and stored views (axes, also by arrows;
  // colour, in-box order, shown properties, totals, the calculation along arrows). Filters are not
  // imported. Returns a new board plus notes about what was left out.
  function importHP(text) {
    const tree = parseXML(text), root = child(tree, 'root');
    if (!root || !child(root, 'properties')) throw Error('This is not a Hyper Plan file.');
    const skipped = new Set();
    const doc = { version: M.VERSION, properties: [], cards: [], views: [], activeView: null, connectionTypes: [], connections: [] };
    const hpProps = kids(child(root, 'properties'), 'property');
    const rows = kids(child(root, 'cards'), 'card').map(c => ({ node: c, values: list(c.attrs.value) }));
    const TYPE = { 1: 'text', 2: 'number', 3: 'date' };
    hpProps.forEach((p, i) => {
      const name = dec(val(p, 'name')) || 'Property ' + (i + 1);
      let type = TYPE[num(p, 'type')];
      if (!type) type = guessType(rows.map(r => r.values[i] ?? '')); // "Automatic": decide from the values
      if (type === 'checkbox') type = 'text';
      const prop = M.createProperty(name, type, { id: i === 0 ? 'title' : undefined, default: dec(val(p, 'default')) });
      if (type === 'text') prop.values = list(val(p, 'predefined_values')).filter(Boolean);
      for (const tc of kids(child(p, 'text_colors'), 'text_color')) {
        const hex = rgbHex(tc.attrs.color);
        if (hex) prop.colors[dec(tc.attrs.value)] = hex;
      }
      if (num(p, 'bin_size', 10) !== 10 && type === 'number') skipped.add('number grouping');
      doc.properties.push(prop);
    });
    if (!doc.properties.length) doc.properties.push(M.createProperty('Title', 'text', { id: 'title' }));
    if (doc.properties[0].type !== 'text') doc.properties[0] = M.createProperty(doc.properties[0].name, 'text', { id: 'title' });

    const images = kids(child(root, 'images'), 'image').map(n => hexToDataUrl(n.attrs.value));
    const ids = rows.map(r => {
      const values = {};
      doc.properties.forEach((p, i) => { values[p.id] = r.values[i] ?? ''; });
      const c = M.addCard(doc, values);
      c.notes = dec(r.node.attrs.notes);
      const img = Number(r.node.attrs.image);
      if (img >= 0 && images[img]) c.image = images[img];
      for (const l of kids(child(r.node, 'links'), 'link')) M.addLink(doc, c.id, dec(l.attrs.value), dec(l.attrs.link_name));
      return c.id;
    });

    const STYLE = { 0: 'solid', 1: 'dashed', 2: 'dashed', 3: 'dotted' };
    doc.connectionTypes = kids(child(root, 'connection_types'), 'connection_type').map((t, i) => ({
      id: 't' + i, name: dec(t.attrs.name) || 'Arrow ' + (i + 1), color: rgbHex(t.attrs.color) || '#3d5a80', dash: STYLE[t.attrs.style] || 'solid', heads: 'one'
    }));
    if (!doc.connectionTypes.length) doc.connectionTypes = M.blank().connectionTypes;
    for (const k of kids(child(root, 'connections'), 'connection')) {
      const from = ids[Number(k.attrs.start)], to = ids[Number(k.attrs.end)], t = doc.connectionTypes[Number(k.attrs.connection_type)];
      if (from && to && t) M.addConnection(doc, from, to, t.id);
    }

    // Views: property references are 1-based (0 = none); numbers past the properties mean arrow types.
    const nProps = doc.properties.length;
    const propAt = n => n >= 1 && n <= nProps ? doc.properties[n - 1].id : null;
    const axisAt = (node, axis) => {
      const main = num(node, axis + '_property');
      if (main >= 1 && main <= nProps) return propAt(main);
      const alt = num(node, axis + '_property_2');
      if (alt > nProps && doc.connectionTypes[alt - nProps - 1]) return Q.ARROW_AXIS + doc.connectionTypes[alt - nProps - 1].id;
      return null;
    };
    const makeView = (node, name) => {
      const v = M.createView(doc, name);
      v.x = axisAt(node, 'x');
      v.y = axisAt(node, 'y');
      v.color = propAt(num(node, 'background_color_property'));
      const order = propAt(num(node, 'cell_order_property'));
      v.inBox = order || 'manual';
      const total = propAt(num(node, 'total_property'));
      v.total = total && M.prop(doc, total).type === 'number' ? total : null;
      const shown = list(val(node, 'property_visibility')).map(Number);
      v.labels = doc.properties.filter((p, i) => i > 0 && shown[i] === 1).map(p => p.id);
      const calcProp = propAt(num(node, 'propagation_property')), calcType = doc.connectionTypes[num(node, 'propagation_connection_type', -1)];
      if (calcProp && calcType && M.prop(doc, calcProp).type === 'number') {
        v.calc = { prop: calcProp, arrows: calcType.id, mode: { 0: 'max', 1: 'min', 2: 'sum' }[num(node, 'propagation_calculation')] || 'max', dir: num(node, 'propagation_forward', 1) ? 'forward' : 'backward' };
      }
      if (kids(child(node, 'filter_terms'), 'filter_term').length) skipped.add('filters');
      return v;
    };
    const mainView = child(root, 'view');
    doc.views.push(makeView(mainView || { children: [] }, 'Imported view'));
    for (const sv of kids(child(root, 'stored_views'), 'stored_view')) doc.views.push(makeView(sv, dec(sv.attrs.value) || 'View'));
    doc.activeView = doc.views[0].id;
    return { doc: M.validate(doc), skipped: [...skipped] };
  }

  return { toJSON, fromJSON, parseCSV, importCSV, exportCSV, guessType, parseXML, importHP };
})();
if (typeof module !== 'undefined') module.exports = BoardIO;

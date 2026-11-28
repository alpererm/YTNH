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

  return { toJSON, fromJSON, parseCSV, importCSV, exportCSV, guessType };
})();
if (typeof module !== 'undefined') module.exports = BoardIO;

'use strict';
// To-do lines in notes that become todo cards ("actions"), and the links between notes and cards. Pure: works
// on the board document only, no DOM.
//
//   - [ ] Order spare gaskets @Can due 20/12/2026 sch 15/12/2026, 18/12/2026
//
// @Name sets Assigned (several are allowed), "due <date>" sets Due and "sch <date>, <date>" sets Scheduled; the
// marks are taken out of the card's title. Once made, the line becomes "- [ ] [[Card title]]" and the card
// remembers where it came from (`from`: { card, line }, no card: the board's own notes). A to-do line that holds
// only a link to a todo card is ticked when that card is Done, and ticking it sets the card Done.
const BoardActions = (() => {
  const M = typeof BoardModel !== 'undefined' ? BoardModel : require('./board-model.js');
  const T = typeof BoardTodo !== 'undefined' ? BoardTodo : require('./board-todo.js');
  const NT = typeof BoardNotes !== 'undefined' ? BoardNotes : require('./board-notes.js');

  // ---------- dates written in a line ----------
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const pad2 = n => String(n).padStart(2, '0');
  const iso = d => d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  const utc = s => new Date(s + 'T00:00:00Z');
  const addDays = (s, n) => { const d = utc(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const MON = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
  // One date: 20/12/2026, 20.12.2026, 2026-12-20, 20/12, 20 Dec (2026), Dec 20 (2026), today, tomorrow, fri, friday.
  const DATE = '(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}[./]\\d{1,2}(?:[./]\\d{4})?|\\d{1,2}\\s+' + MON + '(?:\\s+\\d{4})?|' + MON + '\\s+\\d{1,2}(?:\\s+\\d{4})?|today|tomorrow|(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*)';
  // A day without a year: this year, unless it was more than two months ago (then next year).
  const yearless = (d, m, today) => {
    let y = +today.slice(0, 4), s = M.parseDate(d + '/' + m + '/' + y);
    if (s && s < addDays(today, -60)) s = M.parseDate(d + '/' + m + '/' + (y + 1));
    return s;
  };
  function readDate(raw, today = T.todayISO()) {
    const s = String(raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
    let m;
    if (!s) return '';
    if (s === 'today') return today;
    if (s === 'tomorrow') return addDays(today, 1);
    if ((m = /^(sun|mon|tue|wed|thu|fri|sat)[a-z]*$/.exec(s))) {
      const want = DAYS.indexOf(m[1]), now = utc(today).getUTCDay();
      return addDays(today, (want - now + 7) % 7); // today counts
    }
    if ((m = /^(\d{1,2})[./](\d{1,2})$/.exec(s))) return yearless(m[1], m[2], today);
    if ((m = /^(\d{1,2}) ([a-z]{3})[a-z]*\.?(?: (\d{4}))?$/.exec(s)) || (m = /^([a-z]{3})[a-z]*\.? (\d{1,2})(?: (\d{4}))?$/.exec(s))) {
      const [day, mon] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]], mi = MONTHS.indexOf(mon);
      if (mi < 0) return '';
      return m[3] ? M.parseDate(day + '/' + (mi + 1) + '/' + m[3]) : yearless(day, mi + 1, today);
    }
    return M.parseDate(s);
  }
  const showDay = s => s ? s.split('-').reverse().join('/') : '';

  // ---------- the marks of a to-do line ----------
  const END = '(?=$|[\\s,.;:!?)])';
  const DUE_RE = new RegExp('(^|\\s)(due)\\s+(' + DATE + ')' + END, 'gi');
  const SCH_RE = new RegExp('(^|\\s)(sch)\\s+(' + DATE + '(?:\\s*,\\s*' + DATE + ')*)' + END, 'gi');
  const AT_RE = /(^|[\s(])@([\p{L}\p{N}_][\p{L}\p{N}_.'-]*)/gu;
  // Where the marks are in `text` (only marks whose dates can be read): [{ start, end, kind, value }].
  function markRanges(text, { names = [], today = T.todayISO() } = {}) {
    const s = String(text ?? ''), out = [];
    for (const m of s.matchAll(DUE_RE)) { const d = readDate(m[3], today); if (d) out.push({ start: m.index + m[1].length, end: m.index + m[0].length, kind: 'due', value: d }); }
    for (const m of s.matchAll(SCH_RE)) {
      const ds = m[3].split(/\s*,\s*/).map(x => readDate(x, today));
      if (ds.every(Boolean)) out.push({ start: m.index + m[1].length, end: m.index + m[0].length, kind: 'sch', value: [...new Set(ds)].sort() });
    }
    // @Name: the longest name already in use that the text continues with (names may have spaces), else one word.
    const known = [...new Set(names.map(n => String(n).trim()).filter(Boolean))].sort((a, b) => b.length - a.length);
    for (const m of s.matchAll(AT_RE)) {
      const at = m.index + m[1].length, rest = s.slice(at + 1);
      const hit = known.find(n => rest.slice(0, n.length).toLowerCase() === n.toLowerCase() && !/[\p{L}\p{N}_]/u.test(rest[n.length] || ''));
      const name = hit || m[2].replace(/[.'-]+$/, '').replace(/_/g, ' ');
      out.push({ start: at, end: at + 1 + (hit ? hit.length : m[2].replace(/[.'-]+$/, '').length), kind: 'at', value: name });
    }
    out.sort((a, b) => a.start - b.start);
    // Overlaps (a name inside a date mark…): the first one wins.
    return out.filter((r, i) => !out.slice(0, i).some(o => r.start < o.end && o.start < r.end));
  }
  // The card a line would make: its title without the marks, and the values the marks set.
  function readMarks(text, opts = {}) {
    const s = String(text ?? ''), marks = markRanges(s, opts);
    let title = '', at = 0;
    for (const r of marks) { title += s.slice(at, r.start); at = r.end; }
    title = (title + s.slice(at)).replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim().replace(/[,;:]$/, '').trim();
    const assigned = [...new Set(marks.filter(r => r.kind === 'at').map(r => r.value))];
    const due = marks.filter(r => r.kind === 'due').pop()?.value || '';
    const scheduled = [...new Set(marks.filter(r => r.kind === 'sch').flatMap(r => r.value))].sort();
    return { title, assigned, due, scheduled };
  }

  // ---------- to-do lines ----------
  const TASK = /^([ \t]*(?:[-*+][ \t]+)?\[)([ xX])(\](?:[ \t]+|$))(.*)$/;
  const lines = text => String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  // The card title a to-do line holds when it is nothing but a [[link]] (else '').
  function linkOfLine(line) {
    const m = TASK.exec(line || '');
    if (!m) return '';
    const l = /^\s*\[\[([^\[\]\n]*[^\[\]\s][^\[\]\n]*)\]\]\s*$/.exec(m[4]);
    return l ? l[1] : '';
  }
  // To-do lines not ticked and not a link yet: [{ src, text }] (src: the line's index).
  function openLines(text) {
    return lines(text).map((line, src) => { const m = TASK.exec(line); return m && m[2] === ' ' && m[4].trim() && !linkOfLine(line) ? { src, text: m[4].trim() } : null; }).filter(Boolean);
  }
  const titleOf = (doc, c) => String(c?.values[doc.properties[0].id] || '').replace(/\s+/g, ' ').trim();
  // ---------- what a [[link]] points to ----------
  // [[Title]] a card (the first with that title), [[Parent › Title]] or [[Main board › … › Title]] a card by its
  // path (for titles used more than once), [[Main board]] the main board, [[Other board]] or
  // [[Other board › Title]] another board (a file or a board kept in the browser; `others` lists their names).
  // A card that holds cards is also a board: [[Pumps]] links to it either way.
  const SEP = /\s*›\s*/;
  const splitLink = t => String(t ?? '').split(SEP).map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const isMain = x => NT.titleKey(x) === 'main board';
  const pathTitles = (doc, c) => M.pathOf(doc, c.parent || null).map(x => titleOf(doc, x));
  // The cards a link of several parts can mean in this board (its path ends with the parts before the title).
  function pathMatches(doc, parts) {
    const k = NT.titleKey, want = parts.slice(0, -1).filter((x, i) => !(i === 0 && isMain(x))).map(k), top = parts.length > 1 && isMain(parts[0]);
    return doc.cards.filter(c => {
      if (k(titleOf(doc, c)) !== k(parts[parts.length - 1])) return false;
      const path = pathTitles(doc, c).map(k);
      if (top && path.length !== want.length) return false;
      return want.length <= path.length && want.every((w, i) => path[path.length - want.length + i] === w);
    });
  }
  function resolve(doc, text, others = []) {
    const parts = splitLink(text), k = NT.titleKey;
    if (!parts.length) return null;
    const other = others.find(n => k(n) === k(parts[0]));
    if (parts.length === 1) {
      const c = doc.cards.find(x => k(titleOf(doc, x)) === k(parts[0]));
      if (c) return { card: c };
      if (isMain(parts[0])) return { board: null };
      return other ? { file: other, path: [] } : null;
    }
    const hit = pathMatches(doc, parts)[0];
    if (hit) return { card: hit };
    if (other) return { file: other, path: parts.slice(1) };
    // The path changed (a card renamed or moved): the first card with that title.
    const c = doc.cards.find(x => k(titleOf(doc, x)) === k(parts[parts.length - 1]));
    return c ? { card: c } : null;
  }
  // The shortest link that finds card `id`: its title, or as much of its path as tells it from cards with the
  // same title.
  function linkFor(doc, id) {
    const c = M.card(doc, id), t = titleOf(doc, c), path = pathTitles(doc, c);
    for (let n = 0; n <= path.length; n++) {
      const parts = [...path.slice(path.length - n), t];
      const all = n ? pathMatches(doc, parts) : doc.cards.filter(x => NT.titleKey(titleOf(doc, x)) === NT.titleKey(t));
      if (all.length === 1 && all[0] === c) return parts.join(' › ');
    }
    return ['Main board', ...path, t].join(' › ');
  }
  // The card a link finds (none for boards and other board files).
  const cardByTitle = (doc, title) => resolve(doc, title)?.card || null;
  // The names used in Assigned (for @ suggestions and for reading @First Last).
  const names = doc => { const p = M.prop(doc, T.ID.assigned); if (!p) return []; return [...new Set(doc.cards.flatMap(c => [].concat(c.values[p.id] || [])).map(String).filter(Boolean))].sort((a, b) => a.localeCompare(b)); };
  const notesOf = (doc, owner) => owner ? M.card(doc, owner)?.notes ?? '' : doc.notes || '';
  const setNotes = (doc, owner, text) => { if (owner) M.card(doc, owner).notes = text; else if (text.trim()) doc.notes = text; else delete doc.notes; };

  // Makes todo cards of to-do lines of a note (`owner`: a card id, or null for the board's notes). `picks`:
  // [{ src, title, assigned, due, scheduled }]; `parent`: the board the cards go on (a card id, or null for the
  // main board). Each line becomes "- [ ] [[title]]"; a title already used by another card gets " (2)"… so the
  // link finds the new card. Returns the new cards.
  function makeTodos(doc, owner, picks, parent) {
    T.ensureProps(doc);
    const text = lines(notesOf(doc, owner)), made = [];
    const taken = new Set(doc.cards.map(c => NT.titleKey(titleOf(doc, c))));
    for (const p of picks) {
      const m = TASK.exec(text[p.src] ?? '');
      if (!m || !String(p.title || '').trim()) continue;
      let title = String(p.title).replace(/\s+/g, ' ').trim().replace(/[\[\]]/g, '');
      if (!title) continue;
      for (let i = 2, base = title; taken.has(NT.titleKey(title)); i++) title = base + ' (' + i + ')';
      taken.add(NT.titleKey(title));
      const c = M.addCard(doc, { [doc.properties[0].id]: title });
      if (parent) c.parent = parent; else delete c.parent;
      T.setKind(doc, [c.id], 'todo');
      if (p.assigned?.length) M.setValue(doc, c.id, T.ID.assigned, M.prop(doc, T.ID.assigned).multi ? p.assigned : p.assigned[0]);
      if (p.due) M.setValue(doc, c.id, T.ID.due, p.due);
      if (p.scheduled?.length) M.setValue(doc, c.id, T.ID.scheduled, M.prop(doc, T.ID.scheduled).multi ? p.scheduled : p.scheduled[0]);
      c.from = owner ? { card: owner, line: m[4].trim() } : { line: m[4].trim() };
      text[p.src] = m[1] + ' ' + m[3] + '[[' + title + ']]';
      made.push(c);
    }
    setNotes(doc, owner, text.join('\n'));
    return made;
  }

  // Every note on the board: [{ owner (card id or null), text }].
  const allNotes = doc => [...(doc.notes ? [{ owner: null, text: doc.notes }] : []), ...doc.cards.filter(c => c.notes).map(c => ({ owner: c.id, text: c.notes }))];
  // Ticks (or unticks) every to-do line that is only a link to a todo card, as that card's status says.
  function syncTicks(doc) {
    for (const { owner, text } of allNotes(doc)) {
      if (!text.includes('[[')) continue;
      let changed = false;
      const out = lines(text).map(line => {
        const t = linkOfLine(line);
        const c = t && cardByTitle(doc, t);
        if (!T.isTodo(c)) return line;
        const m = TASK.exec(line), on = T.statusOf(c) === 'Done';
        if ((m[2] !== ' ') === on) return line;
        changed = true;
        return m[1] + (on ? 'x' : ' ') + m[3] + m[4];
      });
      if (changed) setNotes(doc, owner, out.join('\n'));
    }
  }
  // When a note is edited: a linked to-do line ticked or unticked by hand sets its card's status.
  function pushTicks(doc, before, after) {
    const state = text => { const m = new Map(); for (const line of lines(text)) { const t = linkOfLine(line); const c = t && cardByTitle(doc, t); if (c) m.set(c.id, TASK.exec(line)[2] !== ' '); } return m; };
    const was = state(before);
    for (const [k, on] of state(after)) {
      if (!was.has(k) || was.get(k) === on) continue;
      const c = M.card(doc, k);
      if (T.isTodo(c) && (T.statusOf(c) === 'Done') !== on) T.toggleDone(doc, c.id);
    }
  }

  // ---------- links to a card ----------
  // The notes that link to card `id`: [{ owner (card id or null), src, line (the line as plain text), same }]
  // (`same`: another card has the same title, so the link may mean that one). The card's own notes are left out.
  function backlinks(doc, id) {
    const c = M.card(doc, id), key = NT.titleKey(titleOf(doc, c));
    if (!c || !key) return [];
    const twins = doc.cards.some(o => o !== c && NT.titleKey(titleOf(doc, o)) === key);
    const out = [];
    for (const { owner, text } of allNotes(doc)) {
      if (owner === id || !text.includes('[[')) continue;
      for (const ln of NT.parse(text)) {
        const hit = ln.spans?.find(s => s.card && cardByTitle(doc, s.card) === c);
        if (hit) out.push({ owner, src: ln.src, line: NT.plainLine(ln).trim(), same: twins && splitLink(hit.card).length === 1 });
      }
    }
    return out;
  }
  // Where a card made from notes came from: { owner, src, line, gone } (gone: the line is no longer in the
  // notes), or null (not made from notes, or the card it came from was deleted).
  function origin(doc, id) {
    const c = M.card(doc, id);
    if (!c?.from) return null;
    const owner = c.from.card || null;
    if (owner && !M.card(doc, owner)) return null;
    const src = lines(notesOf(doc, owner)).findIndex(line => { const t = linkOfLine(line); return t && cardByTitle(doc, t) === c; });
    return { owner, src, line: c.from.line, gone: src < 0 };
  }

  return { readDate, showDay, markRanges, readMarks, linkOfLine, openLines, splitLink, resolve, linkFor, cardByTitle, names, notesOf, makeTodos, syncTicks, pushTicks, backlinks, origin };
})();
if (typeof module !== 'undefined') module.exports = BoardActions;

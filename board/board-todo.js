'use strict';
// Todo cards (as YTNH's Todos): a card is a note or a todo. Todos use built-in properties shared by the
// whole file: Status, Scheduled, Due, Assigned, Milestone (a week) and Target (a month range). Milestones and
// targets are todos with those set, as in YTNH. A repeating todo is one card for the series: its Scheduled
// date is the next occurrence, and marking it Done records that occurrence and moves on to the next one.
// Field names follow YTNH (status values, recurrence, occurrenceStates), so the cards carry over one-to-one.
const BoardTodo = (() => {
  const M = typeof BoardModel !== 'undefined' ? BoardModel : require('./board-model.js');
  const STATUSES = ['Todo', 'Waiting for', 'On hold', 'Done', 'Cancelled'];
  const COLORS = { Todo: '#9fd0f2', 'Waiting for': '#ffe27a', 'On hold': '#f2b48e', Done: '#a8e0a1', Cancelled: '#d3d7de' };
  // The built-in properties, created the first time a card becomes a todo.
  const BUILTIN = [
    { key: 'status', id: 'todo-status', name: 'Status', alt: 'Task status', type: 'text', extra: { values: STATUSES, colors: COLORS } },
    { key: 'scheduled', id: 'todo-scheduled', name: 'Scheduled', type: 'date', extra: { multi: true } }, // several dates, as in YTNH
    { key: 'due', id: 'todo-due', name: 'Due', type: 'date', extra: { deadline: { done: 'todo-status', value: 'Done' } } },
    { key: 'assigned', id: 'todo-assigned', name: 'Assigned', type: 'text', extra: { multi: true } },
    { key: 'milestone', id: 'todo-milestone', name: 'Milestone', type: 'date', extra: { bin: 'week' } },
    { key: 'target', id: 'todo-target', name: 'Target', type: 'date', extra: { bin: 'month' } }
  ];
  const ID = Object.fromEntries(BUILTIN.map(b => [b.key, b.id]));
  const isTodo = c => !!c && c.kind === 'todo';
  const statusOf = c => isTodo(c) ? (c.values[ID.status] || 'Todo') : '';
  // Done and Cancelled are finished; Waiting for and On hold are not (as in YTNH).
  const finished = s => s === 'Done' || s === 'Cancelled';
  // The (first) scheduled date: Scheduled holds one date, a range or several dates.
  const firstScheduled = c => { const v = c?.values[ID.scheduled]; return Array.isArray(v) ? v[0] || '' : M.startOf(v) || ''; };
  const repeats = c => isTodo(c) && !!c.recurrence?.frequency;

  // ---- Project cards: a card marked Project holds a project's board (its tasks, todos, milestones; a project
  // inside it is a sub-project). Its fields are built-in properties shared by the file, like the todo ones.
  // Later some come from the project approval system: c.ext = { system, id, owns: [property ids], syncedAt },
  // and the fields it owns are shown read-only. The card's title is the project name. ----
  const STAGES = ['Idea', 'Select', 'Define', 'Execute', 'Closed'];
  const STAGE_COLORS = { Idea: '#e4ddf2', Select: '#d6cdea', Define: '#c4dbee', Execute: '#bfe3c9', Closed: '#d3d7de' };
  const PROJECT_STATUSES = ['On track', 'At risk', 'Late', 'On hold'];
  const PROJECT_COLORS = { 'On track': '#a8e0a1', 'At risk': '#ffe27a', Late: '#f4aaa0', 'On hold': '#d3d7de' };
  const PROJECT = [
    { key: 'code', id: 'proj-code', name: 'Project code', type: 'text', extra: {} },
    { key: 'stage', id: 'proj-stage', name: 'Stage', alt: 'Project stage', type: 'text', extra: { values: STAGES, colors: STAGE_COLORS } },
    { key: 'pstatus', id: 'proj-pstatus', name: 'Project Status', type: 'text', extra: { values: PROJECT_STATUSES, colors: PROJECT_COLORS } },
    { key: 'leader', id: 'proj-leader', name: 'Project Leader', type: 'text', extra: {} },
    // Complexity picks the hour template of the project's plan (board-portfolio.js); chosen by hand for now.
    { key: 'complexity', id: 'proj-complexity', name: 'Complexity', alt: 'Project complexity', type: 'text', extra: { values: ['Low', 'Medium', 'High'], colors: { Low: '#bfe3c9', Medium: '#ffe9a8', High: '#f6c4a8' } } },
    { key: 'budget', id: 'proj-budget', name: 'Budget', alt: 'Project budget', type: 'number', extra: {} },
    { key: 'start', id: 'proj-start', name: 'Start date', alt: 'Project start', type: 'date', extra: {} },
    { key: 'end', id: 'proj-end', name: 'End date', alt: 'Project end', type: 'date', extra: {} },
    { key: 'approvedEnd', id: 'proj-approvedEnd', name: 'Approved end', type: 'date', extra: {} }
  ];
  const PID = Object.fromEntries(PROJECT.map(b => [b.key, b.id]));
  const isProject = c => !!c && c.kind === 'project';
  const isProjectProp = p => !!p?.builtin && p.id.startsWith('proj-');
  const isTodoProp = p => !!p?.builtin && p.id.startsWith('todo-');
  // A project's field that the source system owns (read-only here).
  const synced = (c, propId) => !!c?.ext?.owns?.includes(propId);
  // A project whose End date is later than its Approved end: how many days.
  function overApproved(c) {
    const end = M.startOf(c?.values[PID.end]), ok = M.startOf(c?.values[PID.approvedEnd]);
    if (!isProject(c) || !end || !ok || end <= ok) return 0;
    return Math.round((Date.parse(end) - Date.parse(ok)) / 864e5);
  }
  // The nearest project card above a card (itself not counted), or null: the project an item belongs to.
  function projectOf(doc, id) {
    const c = M.card(doc, id);
    for (let p = c?.parent, seen = new Set(); p && !seen.has(p); seen.add(p), p = M.card(doc, p)?.parent) if (isProject(M.card(doc, p))) return M.card(doc, p);
    return null;
  }
  // "Your name" (Settings) and its other spellings matched against Assigned or Project Leader values.
  const nameKey = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const isMine = (value, names) => { const mine = new Set((names || []).map(nameKey).filter(Boolean)); return [].concat(value || []).some(v => mine.has(nameKey(v))); };

  // Adds the built-in properties of a list that are missing (a name already in use gets another one).
  function addBuiltins(doc, list, prefix) {
    let added = false;
    for (const b of list) {
      if (M.prop(doc, b.id)) continue;
      const taken = new Set(doc.properties.map(p => p.name.trim().toLowerCase()));
      let name = b.name;
      if (taken.has(name.toLowerCase())) name = b.alt || prefix + b.name.toLowerCase();
      for (let i = 2; taken.has(name.toLowerCase()); i++) name = (b.alt || b.name) + ' ' + i;
      const p = M.createProperty(name, b.type, { ...b.extra, id: b.id });
      p.builtin = b.key;
      doc.properties.push(p);
      for (const c of doc.cards) c.values[p.id] = M.emptyValue(M.vtype(p));
      added = true;
    }
    return added;
  }
  function ensureProps(doc) {
    const added = addBuiltins(doc, BUILTIN, 'Task ');
    // The deadline needs the Status property, which exists now.
    const due = M.prop(doc, ID.due);
    if (due && !due.deadline?.done) M.updateProperty(doc, ID.due, { deadline: { done: ID.status, value: 'Done' } });
    return added;
  }
  const ensureProjectProps = doc => addBuiltins(doc, PROJECT, 'Project ');
  // Adds one built-in property (Assigned can be used without todos; templates bring the ones they use).
  function ensureProp(doc, key) {
    const b = BUILTIN.find(x => x.key === key) || PROJECT.find(x => x.key === key);
    if (!b || M.prop(doc, b.id)) return;
    const taken = new Set(doc.properties.map(p => p.name.trim().toLowerCase()));
    let name = b.name;
    for (let i = 2; taken.has(name.toLowerCase()); i++) name = b.name + ' ' + i;
    const p = M.createProperty(name, b.type, { ...b.extra, id: b.id });
    p.builtin = b.key;
    doc.properties.push(p);
    for (const c of doc.cards) c.values[p.id] = M.emptyValue(M.vtype(p));
  }
  // Makes cards todos (status Todo unless they have one), projects, or notes again (their todo and project
  // values stay, unused, and come back if the card is changed back).
  function setKind(doc, ids, kind) {
    if (kind === 'todo') ensureProps(doc);
    if (kind === 'project') ensureProjectProps(doc);
    for (const id of ids) {
      const c = M.card(doc, id);
      if (!c) continue;
      if (kind === 'todo') { c.kind = 'todo'; if (!STATUSES.includes(c.values[ID.status])) c.values[ID.status] = 'Todo'; continue; }
      if (kind === 'project') c.kind = 'project'; else delete c.kind;
      delete c.recurrence; delete c.occurrenceStates; delete c.statusBeforeDone;
    }
  }
  // Sets a todo's status. On a repeating todo, Done / Cancelled finish the current occurrence only: it is
  // recorded and the card moves on to the next one (and stays Todo), until there are no more.
  function setStatus(doc, id, status) {
    const c = M.card(doc, id);
    if (!isTodo(c) || !STATUSES.includes(status)) return;
    if (repeats(c) && finished(status)) {
      const day = firstScheduled(c) || nextOccurrence(c.recurrence, null);
      if (day) {
        c.occurrenceStates = { ...(c.occurrenceStates || {}), [day]: status };
        const next = nextOccurrence(c.recurrence, day);
        if (next) { M.setValue(doc, c.id, ID.scheduled, next); c.values[ID.status] = 'Todo'; return; }
      }
    }
    // As in YTNH: ticking Done remembers Waiting for / On hold / Cancelled, so un-ticking returns to it.
    const was = statusOf(c);
    if (status === 'Done' && was !== 'Done' && REOPEN.includes(was)) c.statusBeforeDone = was;
    else if (status !== 'Done' || was !== 'Done') delete c.statusBeforeDone;
    c.values[ID.status] = status;
    M.stampDone(c, was);
  }
  const REOPEN = ['Waiting for', 'On hold', 'Cancelled'];
  // Ticking a todo: Done, or back to what it was before (Todo unless it was waiting, on hold or cancelled).
  function toggleDone(doc, id) {
    const c = M.card(doc, id);
    if (isTodo(c)) setStatus(doc, id, statusOf(c) === 'Done' ? (REOPEN.includes(c.statusBeforeDone) ? c.statusBeforeDone : 'Todo') : 'Done');
  }
  // Sets (or with null removes) a todo's repeat rule; its Scheduled date becomes the first occurrence that is
  // not finished yet, from today.
  function setRecurrence(doc, id, rule, today = todayISO()) {
    const c = M.card(doc, id);
    if (!isTodo(c)) return false;
    const r = rule ? M.cleanRecurrence(rule) : null;
    if (rule && !r) return false;
    if (!r) { delete c.recurrence; return true; }
    c.recurrence = r;
    if (!c.occurrenceStates) c.occurrenceStates = {};
    let day = nextOccurrence(r, null, today);
    while (day && finished(c.occurrenceStates[day])) day = nextOccurrence(r, day);
    if (day) M.setValue(doc, c.id, ID.scheduled, day);
    return true;
  }

  // ---- Occurrence dates (the same rules as YTNH; dates are YYYY-MM-DD, worked out in UTC) ----
  const toDate = s => new Date(s + 'T00:00:00Z');
  const iso = d => d.toISOString().slice(0, 10);
  const todayISO = () => { const d = new Date(); return iso(new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))); };
  const addDays = (d, n) => new Date(d.getTime() + n * 864e5);
  const serial = d => Math.round(d.getTime() / 864e5);
  const dow = d => d.getUTCDay();
  const weekdaysInclusive = (a, b) => { let n = 0; for (let d = a; d <= b; d = addDays(d, 1)) if (dow(d) > 0 && dow(d) < 6) n++; return n; };
  function addMonthsClamped(start, months, day) {
    const y = start.getUTCFullYear(), m = start.getUTCMonth() + months;
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(day, last)));
  }
  function* regular(r, fromISO, toISO) {
    const interval = Math.max(1, Math.floor(Number(r.interval) || 1)), from = toDate(fromISO), to = toDate(toISO), start = toDate(r.startDate);
    if (to < start || to < from) return;
    if (r.frequency === 'weekly' && r.weekDays?.length) {
      // Intervals count Monday-based weeks, from the start week.
      const anchor = addDays(start, -((dow(start) + 6) % 7));
      const days = [...r.weekDays].sort((a, b) => (a + 6) % 7 - (b + 6) % 7);
      for (let n = Math.max(0, Math.floor((serial(from) - serial(anchor)) / (7 * interval))); ; n++) {
        const week = addDays(anchor, n * 7 * interval);
        if (week > to) break;
        for (const day of days) { const d = addDays(week, (day + 6) % 7); if (d >= start && d >= from && d <= to) yield iso(d); }
      }
    } else if (r.frequency === 'daily' || r.frequency === 'weekly') {
      const step = interval * (r.frequency === 'weekly' ? 7 : 1), skip = Math.max(0, Math.ceil((serial(from) - serial(start)) / step));
      for (let d = addDays(start, skip * step); d <= to; d = addDays(d, step)) yield iso(d);
    } else if (r.frequency === 'weekdays') {
      for (let d = from > start ? from : start; d <= to; d = addDays(d, 1)) {
        if (dow(d) === 0 || dow(d) === 6) continue;
        const n = weekdaysInclusive(start, d) - 1;
        if (n >= 0 && n % interval === 0) yield iso(d);
      }
    } else if (r.frequency === 'monthly') {
      const months = (from.getUTCFullYear() - start.getUTCFullYear()) * 12 + from.getUTCMonth() - start.getUTCMonth();
      for (let n = Math.max(0, Math.floor(months / interval)); ; n++) {
        const monthStart = addMonthsClamped(start, n * interval, 1);
        if (monthStart > to) break;
        let d;
        if (r.monthlyMode === 'relative') {
          const days = [], last = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 0)).getUTCDate();
          for (let day = 1; day <= last; day++) {
            const c = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth(), day)), w = dow(c);
            if (r.dayKind === 'day' || (r.dayKind === 'weekday' && w > 0 && w < 6) || (r.dayKind === 'weekend' && (w === 0 || w === 6)) || String(w) === String(r.dayKind)) days.push(c);
          }
          d = r.ordinal === -1 ? days.at(-1) : days[r.ordinal - 1];
        } else d = addMonthsClamped(start, n * interval, r.dayOfMonth || start.getUTCDate());
        if (d && d >= start && d >= from && d <= to) yield iso(d);
      }
    } else if (r.frequency === 'yearly') {
      for (let n = Math.max(0, Math.floor((from.getUTCFullYear() - start.getUTCFullYear()) / interval)); ; n++) {
        const d = addMonthsClamped(start, n * interval * 12, start.getUTCDate());
        if (d > to) break;
        if (d >= start && d >= from) yield iso(d);
      }
    }
  }
  // Occurrences from..to (inclusive).
  const occurrences = (r, fromISO, toISO) => r?.frequency ? [...regular(r, fromISO, toISO)] : [];
  // The first occurrence after `after` (null: from `from`, default the rule's start), looking up to 5 years on.
  function nextOccurrence(r, after, from) {
    if (!r?.frequency) return null;
    const begin = after ? iso(addDays(toDate(after), 1)) : (from && from > r.startDate ? from : r.startDate);
    const end = iso(addDays(toDate(begin), 5 * 366));
    return regular(r, begin, end).next().value || null;
  }
  // A short description: "Every 2 weeks on Mon, Thu", "Weekdays", "Monthly on day 15".
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const ORD = { 1: 'first', 2: 'second', 3: 'third', 4: 'fourth', '-1': 'last' };
  function describe(r) {
    if (!r?.frequency) return '';
    const n = r.interval || 1;
    const every = unit => n === 1 ? (unit === 'day' ? 'Daily' : unit === 'week' ? 'Weekly' : 'Monthly') : 'Every ' + n + ' ' + unit + 's';
    if (r.frequency === 'daily') return every('day');
    if (r.frequency === 'weekdays') return n === 1 ? 'Weekdays' : 'Every ' + n + ' weekdays';
    if (r.frequency === 'weekly') return every('week') + (r.weekDays?.length ? ' on ' + [...r.weekDays].sort((a, b) => (a + 6) % 7 - (b + 6) % 7).map(d => DAYS[d]).join(', ') : '');
    if (r.frequency === 'yearly') return n === 1 ? 'Yearly' : 'Every ' + n + ' years';
    const kind = { day: 'day', weekday: 'weekday', weekend: 'weekend day' }[r.dayKind] || DAYS[+r.dayKind];
    return every('month') + (r.monthlyMode === 'relative' ? ' on the ' + ORD[r.ordinal] + ' ' + kind : ' on day ' + (r.dayOfMonth || toDate(r.startDate).getUTCDate()));
  }

  // ---- Progress of a card that holds cards: its todos at every depth (repeating ones never finish, so
  // they are left out; Cancelled ones do not count). ----
  const progress = (doc, id) => progressAll(doc).get(id) || { cards: 0, todos: 0, done: 0 }; // #182: linked cards count too

  // The same for every card that holds cards, at once (by where cards live): id -> { cards, todos, done }.
  // #182: cards linked into a card (YTNH's linked locations) count as inside it too.
  function progressAll(doc) {
    const kids = new Map(), add = (p, c) => (kids.get(p) || kids.set(p, []).get(p)).push(c);
    for (const c of doc.cards) {
      if (c.parent) add(c.parent, c);
      for (const b of c.also || []) if (b && b !== c.parent) add(b, c);
    }
    const out = new Map();
    const count = (id, seen) => {
      if (out.has(id)) return out.get(id);
      const r = { cards: 0, todos: 0, done: 0 };
      out.set(id, r);
      for (const c of kids.get(id) || []) {
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        r.cards++;
        if (isTodo(c) && !repeats(c) && statusOf(c) !== 'Cancelled') { r.todos++; if (statusOf(c) === 'Done') r.done++; }
        const sub = count(c.id, seen);
        r.cards += sub.cards; r.todos += sub.todos; r.done += sub.done;
      }
      return r;
    };
    for (const id of kids.keys()) count(id, new Set([id]));
    return out;
  }

  // YTNH's drawings (model.js itemMarker and ITEM_ICON_PATHS; due-dates.js DUE_FLAG_PATH), so the same idea
  // looks the same in both apps. In 24x24 boxes, stroked.
  function markerSVG(kind, state) {
    let shape = kind === 'Target' ? '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3.5"/>'
      : kind === 'Milestone' ? '<path d="m12 3.5 8.5 8.5-8.5 8.5L3.5 12z"/>'
      : '<circle cx="12" cy="12" r="8"' + (state === 'Done' ? ' fill="currentColor"' : '') + '/>' + (state === 'Done' ? '<path d="m8.6 12.3 2.5 2.5 4.4-4.9" stroke="var(--mark-bg, var(--card))" stroke-width="2"/>' : '');
    const special = kind !== 'Todo';
    if (special && ['Done', 'Cancelled', 'On hold'].includes(state)) shape += '<circle cx="19" cy="19" r="5" fill="var(--mark-bg, var(--card))" stroke="none"/>' + (state === 'Done' ? '<circle cx="19" cy="19" r="3" fill="currentColor" stroke="none"/>' : state === 'Cancelled' ? '<path d="m16.5 16.5 5 5m0-5-5 5"/>' : '<path d="M16 19h6"/>');
    else if (state === 'Cancelled') shape += '<path d="m8 8 8 8m0-8-8 8"/>';
    else if (state === 'On hold') shape += '<path d="M7 12h10"/>';
    else if (state === 'Waiting for' && !special) shape += '<path d="M12 8.5V12l2.5 1.5"/>';
    return shape;
  }
  const svgOf = (paths, w = 1.7) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + w + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths + '</svg>';
  const ICONS = {
    calendar: svgOf('<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M8.5 3.5v4M15.5 3.5v4M4 10.5h16"/>'),
    repeat: svgOf('<path d="m16.5 3.5 3 3-3 3"/><path d="M4.5 11.5v-1a4 4 0 0 1 4-4h11"/><path d="m7.5 20.5-3-3 3-3"/><path d="M19.5 12.5v1a4 4 0 0 1-4 4h-11"/>'),
    flag: svgOf('<path d="M6.5 20.5V4"/><path d="M6.5 4.5h11l-2.6 4 2.6 4H6.5"/>', 1.6)
  };

  return { PROJECT, PID, STAGES, PROJECT_STATUSES, isProject, isProjectProp, isTodoProp, synced, overApproved, projectOf, isMine, ensureProjectProps,
    firstScheduled, ensureProp, markerSVG, ICONS, progressAll, STATUSES, COLORS, BUILTIN, ID, isTodo, statusOf, finished, repeats, ensureProps, setKind, setStatus, toggleDone, setRecurrence, occurrences, nextOccurrence, describe, progress, todayISO };
})();
if (typeof module !== 'undefined') module.exports = BoardTodo;

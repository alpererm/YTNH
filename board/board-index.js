'use strict';
// One index across board files: the project cards and the work items (todo cards and to-do lines in notes) of
// every board the app may read, each with the project it belongs to (the nearest project card above it in its
// path). The left pane, and later Tasks, the overview and the timelines, all read it. Pure: it works on
// documents only, no DOM. A source is { key, name, kind, doc } (as the search across boards gathers them).
const BoardIndex = (() => {
  const M = typeof BoardModel !== 'undefined' ? BoardModel : require('./board-model.js');
  const T = typeof BoardTodo !== 'undefined' ? BoardTodo : require('./board-todo.js');
  const Q = typeof BoardQuery !== 'undefined' ? BoardQuery : require('./board-query.js');
  const BA = typeof BoardActions !== 'undefined' ? BoardActions : require('./board-actions.js');

  const TASK = /^[ \t]*(?:[-*+][ \t]+)?\[([ xX])\](?:[ \t]+|$)(.*)$/;
  const titleOf = (doc, c) => String(c?.values[doc.properties[0].id] || 'Untitled').split('\n')[0].trim() || 'Untitled';
  const first = v => Array.isArray(v) ? v[0] || '' : M.startOf(v) || '';
  const end = v => Array.isArray(v) ? v[v.length - 1] || '' : M.isRange(v) ? v.to : M.startOf(v) || '';
  const list = v => [].concat(v ?? []).map(x => String(x).trim()).filter(Boolean);

  // The projects and items of one board file.
  function ofSource(src, today = T.todayISO()) {
    const doc = src.doc, projects = [], items = [];
    const key = id => src.key + '|' + id;
    const progress = T.progressAll(doc);
    // The nearest project card above a card, and the whole chain of them (nearest first).
    const chainOf = c => { const out = []; for (let p = c?.parent, seen = new Set(); p && !seen.has(p); seen.add(p), p = M.card(doc, p)?.parent) if (T.isProject(M.card(doc, p))) out.push(p); return out; };
    const pathOf = c => M.pathOf(doc, c.parent || null).map(x => titleOf(doc, x));
    // The cards above a card (top first), for Tasks' Outline: { key, card, title, kind: project | todo | card }.
    const kindOf = x => T.isProject(x) ? 'project' : T.isTodo(x) ? 'todo' : 'card';
    const above = (c, self = false) => M.pathOf(doc, self ? c.id : c.parent || null).map(x => ({ key: key(x.id), card: x.id, title: titleOf(doc, x), kind: kindOf(x) }));
    // The nearest todo card above (or, for a to-do line, the card that holds it when it is a todo): its key.
    const parentTask = (c, self = false) => { for (let p = self ? c : M.card(doc, c.parent), seen = new Set(); p && !seen.has(p.id); seen.add(p.id), p = M.card(doc, p.parent)) if (T.isTodo(p)) return key(p.id); return null; };
    const byId = new Map();
    for (const c of doc.cards) {
      if (!T.isProject(c)) continue;
      const v = id => c.values[id], r = progress.get(c.id) || { cards: 0, todos: 0, done: 0 };
      const p = { key: key(c.id), src: src.key, srcName: src.name, id: c.id, title: titleOf(doc, c), path: pathOf(c),
        code: v(T.PID.code) || '', stage: v(T.PID.stage) || '', status: v(T.PID.pstatus) || '', leader: list(v(T.PID.leader)),
        budget: v(T.PID.budget) ?? null, start: first(v(T.PID.start)), end: first(v(T.PID.end)), approvedEnd: first(v(T.PID.approvedEnd)),
        ext: c.ext || null, parent: chainOf(c)[0] ? key(chainOf(c)[0]) : null,
        cards: r.cards, todos: r.todos, done: r.done, late: 0, open: 0 };
      projects.push(p); byId.set(c.id, p);
    }
    // A late or open item counts for every project above it (a programme adds up its sub-projects).
    const count = (chain, late, open) => { for (const id of chain) { const p = byId.get(id); if (late) p.late++; if (open) p.open++; } };
    for (const c of doc.cards) {
      if (!T.isTodo(c)) continue;
      const chain = chainOf(c), st = T.statusOf(c), late = Q.lateBy(doc, c, today).length > 0;
      items.push({ key: key(c.id), src: src.key, kind: 'todo', card: c.id, title: titleOf(doc, c), path: pathOf(c),
        status: st, assigned: list(c.values[T.ID.assigned]), due: first(c.values[T.ID.due]), scheduled: first(c.values[T.ID.scheduled]),
        scheduledEnd: end(c.values[T.ID.scheduled]), milestone: first(c.values[T.ID.milestone]), target: first(c.values[T.ID.target]),
        doneAt: c.doneAt || '', repeats: T.repeats(c), late, project: chain[0] ? key(chain[0]) : null,
        chain: above(c), parentTask: parentTask(c), after: [], next: [], links: [] });
      count(chain, late, !T.finished(st));
    }
    // To-do lines in notes (the card's notes, or the board's own): those that are only a link to a todo card
    // are that card, already counted.
    const owners = [...doc.cards.map(c => ({ c, notes: c.notes })), { c: null, notes: doc.notes || '' }];
    for (const { c, notes } of owners) {
      if (!notes || !notes.includes('[')) continue;
      const chain = c ? (T.isProject(c) ? [c.id, ...chainOf(c)] : chainOf(c)) : [];
      String(notes).replace(/\r\n?/g, '\n').split('\n').forEach((line, i) => {
        const m = TASK.exec(line);
        if (!m || BA.linkOfLine(line)) return;
        const marks = BA.readMarks(m[2], { today }), done = m[1] !== ' ';
        if (!marks.title) return;
        const due = marks.due, late = !done && !!due && due < today;
        items.push({ key: key((c ? c.id : '') + '#' + i), src: src.key, kind: 'line', card: c ? c.id : null, line: i, title: marks.title,
          path: c ? [...pathOf(c), titleOf(doc, c)] : [], status: done ? 'Done' : 'Todo', assigned: marks.assigned, due, scheduled: marks.scheduled[0] || '',
          scheduledEnd: marks.scheduled.at(-1) || '', milestone: '', target: '', doneAt: '', repeats: false, late, project: chain[0] ? key(chain[0]) : null,
          chain: c ? above(c, true) : [], parentTask: c ? parentTask(c, true) : null, after: [], next: [], links: [] });
        count(chain, late, !done);
      });
    }
    // Sub-tasks: every item counts for the tasks above it (done out of all; cancelled ones left out).
    const byKey = new Map(items.map(x => [x.key, x]));
    for (const x of items) { x.subTotal = 0; x.subDone = 0; }
    for (const x of items) {
      if (x.status === 'Cancelled') continue;
      for (let p = byKey.get(x.parentTask), n = 0; p && n < 50; p = byKey.get(p.parentTask), n++) { p.subTotal++; if (x.status === 'Done') p.subDone++; }
    }
    // Arrows. An arrow of an ordered type ("comes before") between two todo cards: the second comes after the
    // first (`after` / `next`, item keys). Any other arrow touching a todo card is a link to that card
    // (`links`: { key, card, title, dir: 'out' | 'in' | 'both', label, kind }).
    const types = new Map((doc.connectionTypes || []).map(t => [t.id, t]));
    for (const k of doc.connections || []) {
      const t = types.get(k.type), a = byKey.get(key(k.from)), b = byKey.get(key(k.to));
      if (!t || (!a && !b)) continue;
      if (t.ordered) { if (a && b) { b.after.push(a.key); a.next.push(b.key); } continue; }
      const link = (x, other, dir) => { const o = M.card(doc, other); if (o) x.links.push({ key: key(other), card: other, title: titleOf(doc, o), dir: t.heads === 'both' ? 'both' : dir, label: k.label || '', kind: kindOf(o) }); };
      if (a) link(a, k.to, 'out');
      if (b) link(b, k.from, 'in');
    }
    return { projects, items };
  }

  // The index of several sources. A project the approval system knows (ext) is listed once, even when a copy
  // of its file is open too: the first source wins (the open board comes first).
  function build(sources, today = T.todayISO()) {
    const out = { sources: sources.map(s => ({ key: s.key, name: s.name, kind: s.kind })), projects: [], items: [], today };
    const seen = new Set();
    for (const s of sources) {
      const r = ofSource(s, today);
      const dropped = new Set();
      for (const p of r.projects) {
        const ext = p.ext ? p.ext.system + '|' + p.ext.id : null;
        if (ext && seen.has(ext)) { dropped.add(p.key); continue; }
        if (ext) seen.add(ext);
        out.projects.push(p);
      }
      out.items.push(...r.items.filter(x => !dropped.has(x.project)));
    }
    return out;
  }

  // An item by its key (kept on the index once asked for).
  const itemOf = (index, key) => (index._byKey ||= new Map(index.items.map(x => [x.key, x]))).get(key);
  // The items an item waits for that are not finished yet (ordered arrows into it).
  const waitingFor = (index, x) => (x.after || []).map(k => itemOf(index, k)).filter(p => p && !T.finished(p.status));
  // A task due before something it waits for is planned to end: it cannot make its date.
  const cannotMake = (index, x) => !!x.due && !T.finished(x.status) && waitingFor(index, x).some(p => (p.due || p.scheduledEnd || '') > x.due);
  // The tasks under a task (its sub-tasks at any depth), as [{ item, depth }] in board order.
  function subTasks(index, key, depth = 1, seen = new Set()) {
    if (seen.has(key)) return [];
    seen.add(key);
    return index.items.filter(x => x.parentTask === key).flatMap(x => [{ item: x, depth }, ...subTasks(index, x.key, depth + 1, seen)]);
  }

  // Projects grouped by Stage, in the order the Stage list has (then any other stage, then "No stage").
  function byStage(projects, order = T.STAGES) {
    const groups = new Map();
    for (const s of order) groups.set(s, []);
    for (const p of projects) { const k = p.stage || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
    const none = groups.get(''); groups.delete('');
    if (none) groups.set('', none);
    return [...groups.entries()].filter(([, ps]) => ps.length).map(([stage, ps]) => ({ stage, projects: ps.sort((a, b) => a.title.localeCompare(b.title)) }));
  }
  // Projects matching typed words (title, code, leader), best first; empty text: all of them.
  function findProjects(projects, text) {
    const fold = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const words = fold(text).split(/\s+/).filter(Boolean);
    if (!words.length) return [...projects];
    const scored = [];
    for (const p of projects) {
      const hay = fold([p.title, p.code, ...p.leader, ...p.path].join(' '));
      if (!words.every(w => hay.includes(w))) continue;
      const t = fold(p.title), w0 = words.join(' ');
      scored.push([t === w0 ? 3 : t.startsWith(w0) ? 2 : fold(p.code) === w0 ? 2 : 1, p]);
    }
    return scored.sort((a, b) => b[0] - a[0] || a[1].title.localeCompare(b[1].title)).map(x => x[1]);
  }
  // A project's sub-projects (direct ones).
  const childrenOf = (index, key) => index.projects.filter(p => p.parent === key);
  // The items that are yours: assigned to "Your name" or one of its spellings.
  const mine = (index, names) => index.items.filter(x => T.isMine(x.assigned, names));

  // ---------- Tasks ----------
  const day = s => new Date(s + 'T00:00:00Z'), iso = d => d.toISOString().slice(0, 10), plus = (s, n) => iso(new Date(day(s).getTime() + n * 864e5));
  const weekStart = s => plus(s, -((day(s).getUTCDay() + 6) % 7)); // Monday
  const monthEnd = s => { const d = day(s); return iso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0))); };
  // The day an item is planned for: Scheduled if it has one, else Due; a Milestone counts by the end of its
  // week and a Target by the end of its month. { date, why } or null.
  function workDate(x) {
    if (x.scheduled) return { date: x.scheduled, why: 'scheduled' };
    if (x.due) return { date: x.due, why: 'due' };
    if (x.milestone) return { date: plus(weekStart(x.milestone), 6), why: 'milestone' };
    if (x.target) return { date: monthEnd(x.target), why: 'target' };
    return null;
  }
  // Items in groups: Overdue (planned before today, or past Due), Today, This week (to Sunday), Later, No date,
  // and Done this week (todo cards marked Done since Monday). Cancelled ones are left out.
  function agenda(items, today) {
    const out = { overdue: [], today: [], week: [], later: [], none: [], done: [] }, sunday = plus(weekStart(today), 6), monday = weekStart(today);
    for (const x of items) {
      if (x.status === 'Cancelled') continue;
      if (x.status === 'Done') { if (x.doneAt && x.doneAt >= monday) out.done.push({ ...x, when: { date: x.doneAt, why: 'done' } }); continue; }
      const when = workDate(x), late = x.late || (when && when.date < today);
      const row = { ...x, when };
      if (late) out.overdue.push(row);
      else if (!when) out.none.push(row);
      else if (when.date === today) out.today.push(row);
      else if (when.date <= sunday) out.week.push(row);
      else out.later.push(row);
    }
    const by = (a, b) => (a.when?.date || '9').localeCompare(b.when?.date || '9') || a.title.localeCompare(b.title);
    for (const k of Object.keys(out)) out[k].sort(k === 'done' ? (a, b) => b.when.date.localeCompare(a.when.date) || a.title.localeCompare(b.title) : by);
    return out;
  }
  // Project keys with every project inside them (sub-projects at any depth).
  function withInside(index, keys) {
    keys = new Set(keys);
    for (let grew = true; grew;) { grew = false; for (const p of index.projects) if (p.parent && keys.has(p.parent) && !keys.has(p.key)) { keys.add(p.key); grew = true; } }
    return keys;
  }
  const within = (index, key) => withInside(index, [key]);
  // The keys of the projects you lead (Project Leader is your name), with every project inside them.
  const ledProjects = (index, names) => withInside(index, index.projects.filter(p => T.isMine(p.leader, names)).map(p => p.key));
  // Everyone named in Assigned across the index, one spelling each (the first met), sorted.
  function people(index) {
    const seen = new Map();
    for (const x of index.items) for (const n of [].concat(x.assigned || [])) { const k = String(n).replace(/\s+/g, ' ').trim(); if (k && !seen.has(k.toLowerCase())) seen.set(k.toLowerCase(), k); }
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }
  // Tasks, by whose: "mine" (assigned to you), "lead" (everything in the projects you lead, whoever does it),
  // "all" (everything, assigned or not), "none" (assigned to nobody) or "person" (assigned to `person`).
  function myWork(index, names, { mode = 'mine', person = '', project = null, today = index.today } = {}) {
    let items = mode === 'lead' ? (led => index.items.filter(x => x.project && led.has(x.project)))(ledProjects(index, names))
      : mode === 'all' ? index.items
      : mode === 'none' ? index.items.filter(x => ![].concat(x.assigned || []).some(n => String(n).trim()))
      : mode === 'person' ? index.items.filter(x => T.isMine(x.assigned, [person]))
      : mine(index, names);
    if (project === '') items = items.filter(x => !x.project);
    else if (project) { const keys = within(index, project); items = items.filter(x => keys.has(x.project)); } // its sub-projects too
    return agenda(items, today);
  }

  return { ofSource, build, byStage, findProjects, childrenOf, mine, workDate, agenda, ledProjects, people, myWork, weekStart, itemOf, waitingFor, cannotMake, subTasks };
})();
if (typeof module !== 'undefined') module.exports = BoardIndex;

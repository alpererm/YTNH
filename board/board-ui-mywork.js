'use strict';
// Board UI, Tasks: a page over the board with the todo cards and to-do lines in notes across the boards the app
// may read. "Whose" picks them: assigned to "Your name" (Settings → General, with its other spellings), in the
// projects you lead, assigned to one person, assigned to nobody, or all of them.
// Grouped by Overdue, Today, This week, Later and No date (by Scheduled, else Due; a milestone by the end of
// its week, a target by the end of its month), with Done this week at the bottom. "Projects I lead" shows
// everything in the projects whose Project Leader is you, whoever it is assigned to. Each row shows its
// project; clicking the row opens the card (or the note at that line), clicking the project opens its board.
// Ticking works for the open board's items; the others open their board first. Reads BoardIndex via the
// projects pane's reading of the files (navLoad).
  let mw = null; // the open page: { back, body, mode, project, shut }
  const mwIsOpen = () => !!mw;
  const MW_GROUPS = [['overdue', 'Overdue'], ['today', 'Today'], ['week', 'This week'], ['later', 'Later'], ['none', 'No date'], ['done', 'Done this week']];
  // Group by (the icon left of Whose, as in YTNH's Outline): When is the groups above; the others group the same
  // rows by their project, who they are assigned to, status or board file; None is one list. Outline nests them as
// on the board: the cards above them that aren't shown as tasks are faint rows (a project with its progress).
// Elsewhere a task with sub-tasks has a ▸ done/all chip that opens them below it, and a sub-task says which
// task it is in. Arrows: an ordered type ("comes before", as Before) makes a task wait for another (⧗ after,
// → next, Ready to start, ⚠ when it is due before what it waits for); other arrows are links (⇄).
  const MW_GROUP_BY = [['when', 'When'], ['outline', 'Outline'], ['project', 'Project'], ['assigned', 'Assigned'], ['status', 'Status'], ['board', 'Board file'], ['flat', 'None']];
  // The columns (the headings sort by them: a click sorts, a second click turns the order round).
  const MW_COLS = [['title', 'Task'], ['project', 'Project'], ['status', 'Status'], ['assigned', 'Assigned'], ['when', 'Date']];
  const mwStore = (k, v) => { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch { /* private mode */ } };
  const mwRead = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };

  async function openMyWork() {
    if (mw) return;
    closeMenu(); if (typeof closeCommandBar === 'function') closeCommandBar(); if (typeof closeSearchPage === 'function') closeSearchPage();
    const body = h('div', { class: 'mw-list' });
    const head = h('div', { class: 'gs-head mw-head' });
    const page = h('div', { class: 'gs mw', role: 'dialog', 'aria-label': 'Tasks' }, head, body);
    const back = h('div', { class: 'gs-back', onpointerdown: e => { if (e.target === back) closeMyWork(); } }, page);
    let shut = [];
    try { shut = JSON.parse(localStorage.getItem('board.myWorkShut') || 'null') || ['later', 'none']; } catch { shut = ['later', 'none']; }
    const saved = localStorage.getItem('board.myWorkMode') || '';
    const sort = mwRead('board.myWorkSort', null), group = localStorage.getItem('board.myWorkGroup');
    mw = { back, page, head, body, mode: 'mine', person: '', project: null, shut: new Set(shut), subs: new Set(), subsShut: new Set(), allOpen: localStorage.getItem('board.myWorkExpand') === '1', full: localStorage.getItem('board.myWorkFull') === '1', outlineKeys: [], ready: localStorage.getItem('board.myWorkReady') === '1',
      group: MW_GROUP_BY.some(g => g[0] === group) ? group : 'when',
      sort: sort && MW_COLS.some(c => c[0] === sort.key) ? { key: sort.key, dir: sort.dir === -1 ? -1 : 1 } : { key: 'when', dir: 1 } };
    if (['lead', 'all', 'none'].includes(saved)) mw.mode = saved;
    else if (saved.startsWith('person:') && saved.length > 7) { mw.mode = 'person'; mw.person = saved.slice(7); }
    back.classList.toggle('full', mw.full);
    document.addEventListener('keydown', mwKeys, true);
    document.body.append(back);
    mwRender();
    page.tabIndex = -1; page.focus();
    await navLoad(); // the other files: Tasks shows them when read
  }
  // Esc closes the page (wherever the focus is: buttons inside it are drawn again after a click).
  function mwKeys(e) {
    if (!mw || dialog.open) return;
    // ⌥⇧E: show or hide all sub-tasks; ⌥⇧F: full screen.
    if (e.altKey && e.shiftKey && !e.metaKey && !e.ctrlKey && (e.code === 'KeyE' || e.code === 'KeyF')) {
      e.preventDefault(); e.stopPropagation();
      if (e.code === 'KeyE') mwExpandAll(); else mwFull();
      return;
    }
    if (e.key !== 'Escape') return;
    e.preventDefault(); e.stopPropagation();
    if (!$('menu').hidden) { closeMenu(); return; } // the Group by menu first
    closeMyWork();
  }
  // Every sub-task shown or hidden at once (in Outline: every level unfolded or folded). The chips still open
  // and close one by one after it.
  function mwAllShown() { return mw.group === 'outline' ? !mw.outlineKeys.some(k => mw.shut.has(k)) : mw.allOpen; }
  function mwExpandAll() {
    if (!mw) return;
    const show = !mwAllShown();
    if (mw.group === 'outline') { for (const k of mw.outlineKeys) if (show) mw.shut.delete(k); else mw.shut.add(k); mwStore('board.myWorkShut', [...mw.shut]); }
    else { mw.allOpen = show; mw.subs.clear(); mw.subsShut.clear(); mwStore('board.myWorkExpand', show ? '1' : '0'); }
    mwRender();
  }
  const mwSubOpen = key => mw.allOpen ? !mw.subsShut.has(key) : mw.subs.has(key);
  function mwSubToggle(key) { const set = mw.allOpen ? mw.subsShut : mw.subs; if (set.has(key)) set.delete(key); else set.add(key); mwRender(); }
  // Tasks over the whole window, or as a page over the board (remembered).
  function mwFull() {
    if (!mw) return;
    mw.full = !mw.full;
    mwStore('board.myWorkFull', mw.full ? '1' : '0');
    mw.back.classList.toggle('full', mw.full);
    mwRender();
  }
  function closeMyWork() {
    if (!mw) return;
    document.removeEventListener('keydown', mwKeys, true);
    mw.back.remove();
    mw = null;
    scroller.focus();
  }

  // ---------- drawing ----------
  const mwDay = s => new Date(s + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  function mwWhen(x, today) {
    const w = x.when;
    if (!w) return '';
    const tomorrow = new Date(Date.parse(today + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
    const d = w.date === today ? 'today' : w.date === tomorrow ? 'tomorrow' : mwDay(w.date);
    if (w.why === 'done') return 'done ' + d;
    if (w.why === 'milestone') return '◆ Week of ' + new Date(X.weekStart(x.milestone) + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    if (w.why === 'target') return '◎ ' + new Date(x.target + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return (w.why === 'scheduled' ? 'Sched ' : 'Due ') + d;
  }
  // A project's name with the programme it is in: "Tank farm › Tank 4".
  function mwProjectName(index, key) {
    const names = [];
    for (let p = index.projects.find(x => x.key === key), n = 0; p && n < 2; p = p.parent && index.projects.find(x => x.key === p.parent), n++) names.unshift(p.title);
    return names.join(' › ');
  }
  function mwRender() {
    if (!mw) return;
    const index = nav.index || X.build([navOpenSource()]), names = S.yourNames(), today = index.today;
    // The head: whose tasks, which project, close.
    const people = X.people(index).filter(n => !T.isMine(n, names));
    if (mw.mode === 'person' && !people.some(n => n.toLowerCase() === mw.person.toLowerCase())) people.unshift(mw.person);
    const whoVal = mw.mode === 'person' ? 'person:' + mw.person : mw.mode;
    const who = h('select', { class: 'mw-whose', 'aria-label': 'Whose tasks', title: 'Whose tasks to show',
      onchange: e => { const v = e.target.value; if (v.startsWith('person:')) { mw.mode = 'person'; mw.person = v.slice(7); } else { mw.mode = v; mw.person = ''; }
        try { localStorage.setItem('board.myWorkMode', v); } catch { /* private mode */ } mwRender(); } },
      [['mine', 'Assigned to me'], ['lead', 'Projects I lead'], ['all', 'All tasks'], ['none', 'Not assigned']].map(([v, l]) => h('option', { value: v, selected: whoVal === v }, l)),
      people.length ? h('optgroup', { label: 'People' }, people.map(n => h('option', { value: 'person:' + n, selected: whoVal === 'person:' + n }, n))) : null);
    const projects = [...index.projects].sort((a, b) => mwProjectName(index, a.key).localeCompare(mwProjectName(index, b.key)));
    const pick = h('select', { 'aria-label': 'Project', title: 'Only the tasks of one project (with its sub-projects)', onchange: e => { mw.project = e.target.value === '*' ? null : e.target.value; mwRender(); } },
      h('option', { value: '*', selected: mw.project === null }, 'All projects'),
      h('option', { value: '', selected: mw.project === '' }, 'No project'),
      projects.map(p => h('option', { value: p.key, selected: mw.project === p.key }, mwProjectName(index, p.key))));
    const groupLabel = MW_GROUP_BY.find(g => g[0] === mw.group)[1];
    const groupBtn = h('button', { class: 'ib mw-groupby' + (mw.group !== 'when' ? ' on' : ''), 'aria-haspopup': 'menu', title: 'Group by: ' + groupLabel, 'aria-label': 'Group by: ' + groupLabel,
      onclick: e => { const r = e.currentTarget.getBoundingClientRect();
        showMenu(r.left, r.bottom + 4, [{ status: 'Group by' }, ...MW_GROUP_BY.map(([v, l]) => ({ label: (v === mw.group ? '✓ ' : '\u2003') + l, action: () => { mw.group = v; mwStore('board.myWorkGroup', v); mwRender(); } }))]); } },
      svgIcon('<path d="M4 3v14a3 3 0 0 0 3 3h3M4 6h6M14 6h7M14 13h7M14 20h7M4 13h6"/>'));
    // Ready to start: only when some task waits for another (an ordered arrow between two tasks).
    const ordered = index.items.some(x => x.after?.length);
    const readyBtn = ordered ? h('button', { class: 'mw-ready', 'aria-pressed': String(mw.ready), title: 'Hide the tasks that wait for another task that is not done (an arrow of an ordered type, such as Before)',
      onclick: () => { mw.ready = !mw.ready; mwStore('board.myWorkReady', mw.ready ? '1' : '0'); mwRender(); } }, (mw.ready ? '✓ ' : '') + 'Ready to start') : null;
    const expandBtn = h('button', { class: 'ib mw-expand', hidden: true }); // drawn below, once the rows say whether any have sub-tasks
    const fullBtn = h('button', { class: 'ib mw-full', 'aria-pressed': String(mw.full), title: (mw.full ? 'Exit full screen' : 'Full screen') + ' (⌥⇧F)', 'aria-label': mw.full ? 'Exit full screen' : 'Full screen', onclick: mwFull },
      svgIcon(mw.full ? '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7"/>' : '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>'));
    mw.head.replaceChildren(...[h('span', { class: 'mw-title' }, 'Tasks'), groupBtn, expandBtn, who,
      pick, readyBtn, h('span', { class: 'mw-hidden muted small' }), h('span', { class: 'spacer' }),
      nav.need.length ? h('button', { class: 'link small', title: 'The browser asks once before the app may read them', onclick: async () => { await navAllow(); mwRender(); } }, nav.need.length + ' file' + (nav.need.length > 1 ? 's' : '') + ' not read yet · Allow') : null,
      fullBtn, h('button', { class: 'ib gs-close', title: 'Close (Esc)', 'aria-label': 'Close Tasks', onclick: closeMyWork }, '✕')].filter(Boolean)); // (replaceChildren would write null as text)
    // No name yet: ask for it here (it is kept in Settings → General).
    if (!names.length && (mw.mode === 'mine' || mw.mode === 'lead')) {
      const input = h('input', { placeholder: 'Your name, as in Assigned', 'aria-label': 'Your name', onkeydown: e => { if (e.key === 'Enter') save(); } });
      const save = () => { if (input.value.trim()) { S.yourNames([input.value]); mwRender(); } };
      mw.body.replaceChildren(h('div', { class: 'mw-ask' },
        h('p', {}, 'Assigned to me shows what is assigned to you. What is your name, as it is written in Assigned (and Project Leader)?'),
        h('div', { class: 'inline' }, input, h('button', { class: 'primary', onclick: save }, 'Show my tasks')),
        h('p', { class: 'small muted' }, 'Other spellings (initials, a short name) can be added in Settings → General. Or pick All tasks or a person above.')));
      input.focus();
      return;
    }
    const groups = X.myWork(index, names, { mode: mw.mode, person: mw.person, project: mw.project, today });
    let hidden = 0;
    if (mw.ready && ordered) for (const k of Object.keys(groups)) groups[k] = groups[k].filter(x => T.finished(x.status) || !X.waitingFor(index, x).length || (hidden++, false));
    mw.head.querySelector('.mw-hidden').textContent = hidden ? hidden + ' waiting hidden' : '';
    const src = new Map([['open', { name: docTitle() }], ...nav.sources.map(s => [s.key, s])]);
    const showWho = mw.mode !== 'mine' && mw.mode !== 'person' && mw.group !== 'assigned';
    // The column the rows are grouped by says the same as its group heading: it is left out (not under When,
    // where the dates differ within a group; Outline has the project as the row above).
    const hide = new Set([!showWho && 'assigned', (mw.group === 'project' || mw.group === 'outline') && 'project', mw.group === 'status' && 'status'].filter(Boolean));
    const widths = { project: '220px', status: '92px', assigned: '130px' };
    mw.body.style.setProperty('--mw-cols', ['22px', 'minmax(0, 1fr)', ...['project', 'status', 'assigned'].filter(k => !hide.has(k)).map(k => widths[k]), '140px'].join(' '));
    for (const k of ['project', 'status', 'assigned']) mw.body.classList.toggle('hide-' + k, hide.has(k));
    // The headings: the same columns as the rows (one grid width for all of them, so nothing zigzags).
    const parts = [h('div', { class: 'mw-cols' }, h('span'), MW_COLS.map(([k, l]) => h('button', {
      class: 'mw-col' + (mw.sort.key === k ? ' on' : ''), 'data-col': k, 'data-sort': k, 'aria-sort': mw.sort.key === k ? (mw.sort.dir > 0 ? 'ascending' : 'descending') : 'none', title: 'Sort by ' + l.toLowerCase(),
      onclick: () => { mw.sort = mw.sort.key === k ? { key: k, dir: -mw.sort.dir } : { key: k, dir: 1 }; mwStore('board.myWorkSort', mw.sort); mwRender(); } },
    l, mw.sort.key === k ? (mw.sort.dir > 0 ? ' ↑' : ' ↓') : '')))];
    let any = false, anySubs = false;
    if (mw.group === 'outline') { const rows = mwOutline(index, groups, src, today, showWho); any = rows.length > 0; parts.push(...rows); }
    else for (const g of mwGroups(index, groups, src)) {
      const rows = mwSort(index, g.rows);
      any = true;
      const id = mw.group === 'when' ? g.key : mw.group + '|' + g.key, open = !mw.shut.has(id);
      if (g.label !== null) parts.push(h('div', { class: 'mw-group' + (g.tone ? ' ' + g.tone : ''), role: 'button', tabindex: 0, 'aria-expanded': String(open), 'data-group': g.key,
        onclick: () => { if (open) mw.shut.add(id); else mw.shut.delete(id); mwStore('board.myWorkShut', [...mw.shut]); mwRender(); },
        onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } } },
      h('span', { class: 'nav-chev' }, open ? '▾' : '▸'), g.label + ' · ' + rows.length));
      if (open || g.label === null) for (const x of rows) {
        parts.push(mwRow(index, x, src, today, showWho));
        // Its sub-tasks, opened from its chip: all of them, whoever they are assigned to.
        if (x.subTotal) anySubs = true;
        if (x.subTotal && mwSubOpen(x.key)) for (const { item, depth } of X.subTasks(index, x.key)) parts.push(mwRow(index, { ...item, when: item.status === 'Done' && item.doneAt ? { date: item.doneAt, why: 'done' } : X.workDate(item) }, src, today, showWho, { depth, sub: true }));
      }
    }
    if (!any) parts.splice(0, parts.length, h('p', { class: 'gs-empty' }, mw.mode === 'lead'
      ? (index.projects.some(p => T.isMine(p.leader, names)) ? 'Nothing open in the projects you lead.' : 'You are not Project Leader of any project (by ' + names.join(', ') + ').')
      : mw.mode === 'all' ? 'No tasks' + (mw.project === null ? '' : ' here') + ': make a card a todo, or write a to-do line (- [ ]) in notes.'
      : mw.mode === 'none' ? 'Every task is assigned to someone.'
      : mw.mode === 'person' ? 'Nothing is assigned to ' + mw.person + '.'
      : 'Nothing is assigned to ' + names.join(' / ') + '. Assign a todo with Assigned, or write @' + names[0].split(' ')[0] + ' in a to-do line.'));
    // Show / hide all sub-tasks: only when there are some (in Outline: something to fold).
    const has = mw.group === 'outline' ? mw.outlineKeys.length > 0 : anySubs, shown = mwAllShown();
    expandBtn.hidden = !has;
    expandBtn.setAttribute('aria-pressed', String(shown));
    expandBtn.title = (mw.group === 'outline' ? (shown ? 'Fold everything' : 'Unfold everything') : (shown ? 'Hide all sub-tasks' : 'Show all sub-tasks')) + ' (⌥⇧E)';
    expandBtn.setAttribute('aria-label', expandBtn.title.replace(/ \(.*\)$/, ''));
    expandBtn.onclick = mwExpandAll;
    expandBtn.replaceChildren(svgIcon(shown ? '<path d="M7 10l5-5 5 5M7 16l5-5 5 5"/>' : '<path d="M7 5l5 5 5-5M7 11l5 5 5-5"/>'));
    const scroll = mw.body.scrollTop;
    mw.body.replaceChildren(...parts);
    mw.body.scrollTop = scroll;
  }
  // The rows in groups: [{ key, label, tone, rows }] (label null: no heading). Empty groups are left out.
  function mwGroups(index, groups, src) {
    if (mw.group === 'when') return MW_GROUPS.map(([k, label]) => ({ key: k, label, tone: k === 'overdue' ? 'red' : k === 'done' ? 'ok' : '', rows: groups[k] })).filter(g => g.rows.length);
    const rows = MW_GROUPS.flatMap(([k]) => groups[k]);
    if (mw.group === 'flat') return rows.length ? [{ key: 'all', label: null, rows }] : [];
    const by = new Map(), add = (key, label, x, order) => { if (!by.has(key)) by.set(key, { key, label, order, rows: [] }); by.get(key).rows.push(x); };
    for (const x of rows) {
      if (mw.group === 'project') add(x.project || '', x.project ? mwProjectName(index, x.project) : 'No project', x, x.project ? 0 : 1);
      else if (mw.group === 'status') add(x.status, x.status, x, T.STATUSES.indexOf(x.status));
      else if (mw.group === 'board') add(x.src, x.src === 'open' ? (src.get('open')?.name || 'This board') + ' (open)' : src.get(x.src)?.name || x.src, x, x.src === 'open' ? 0 : 1);
      else { const who = x.assigned.filter(n => String(n).trim()); if (!who.length) add('', 'Not assigned', x, 1); for (const n of who) add(n.toLowerCase(), n, x, 0); } // under each person
    }
    return [...by.values()].sort((a, b) => a.order - b.order || (mw.group === 'status' ? 0 : a.label.localeCompare(b.label)));
  }
  // Outline: the rows nested as on the board, under the cards above them (and under their board file when
  // there are several). A card above that isn't one of the rows is a faint row; it opens on a click.
  function mwOutline(index, groups, src, today, showWho) {
    const rows = MW_GROUPS.flatMap(([k]) => groups[k]);
    const files = new Set(rows.map(x => x.src)).size > 1;
    const root = { kids: new Map() }, nodeOf = (parent, n) => { if (!parent.kids.has(n.key)) parent.kids.set(n.key, { ...n, kids: new Map(), item: null }); return parent.kids.get(n.key); };
    for (const x of rows) {
      let at = files ? nodeOf(root, { key: 'file|' + x.src, title: '▤ ' + (x.src === 'open' ? src.get('open')?.name || 'This board' : src.get(x.src)?.name || x.src), kind: 'file', src: x.src }) : root;
      for (const c of x.chain || []) at = nodeOf(at, { ...c, src: x.src });
      nodeOf(at, { key: x.key, title: x.title, kind: 'item', src: x.src }).item = x;
    }
    const out = [];
    mw.outlineKeys = [];
    const collect = node => { for (const k of node.kids.values()) if (k.kids.size) { mw.outlineKeys.push('outline|' + k.key); collect(k); } };
    collect(root);
    const walk = (node, depth) => {
      const kids = [...node.kids.values()], ctx = kids.filter(k => !k.item).sort((a, b) => a.title.localeCompare(b.title));
      const items = mwSort(index, kids.filter(k => k.item).map(k => k.item)).map(x => node.kids.get(x.key));
      for (const k of [...ctx, ...items]) {
        const id = 'outline|' + k.key, open = !mw.shut.has(id), fold = k.kids.size ? { open, toggle: () => { if (open) mw.shut.add(id); else mw.shut.delete(id); mwStore('board.myWorkShut', [...mw.shut]); mwRender(); } } : null;
        out.push(k.item ? mwRow(index, k.item, src, today, showWho, { depth, outline: true, fold }) : mwContext(index, k, depth, fold));
        if (open) walk(k, depth + 1);
      }
    };
    walk(root, 0);
    return out;
  }
  // A faint row in the Outline: a board file, a project (with its progress), a box or a card above the tasks.
  function mwContext(index, k, depth, fold) {
    const p = k.kind === 'project' ? index.projects.find(x => x.key === k.key) : null;
    const t = k.kind === 'todo' ? X.itemOf(index, k.key) : null;
    const roll = p ? ' · ' + p.done + '/' + p.todos + ' done' + (p.late ? ' · ' + p.late + ' late' : '') : t ? ' · ' + t.status : '';
    const go = () => { if (k.kind === 'file') { closeMyWork(); mwGo(k.src); } else if (k.card) mwOpen({ src: k.src, kind: 'todo', card: k.card }); };
    return h('div', { class: 'mw-row mw-ctx', role: 'button', tabindex: 0, 'data-key': k.key, title: k.kind === 'file' ? 'Open this board file' : 'Open this card',
      onclick: go, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); go(); } } },
    h('span'),
    h('div', { class: 'mw-main', style: 'padding-left:' + depth * 18 + 'px' }, h('div', { class: 'mw-t' }, mwTwisty(fold),
      h('span', { class: 'mw-name' }, (k.kind === 'project' ? '▣ ' : '') + k.title), h('span', { class: 'mw-roll' }, roll))),
    h('span', { 'data-col': 'project' }), h('span', { 'data-col': 'status' }), h('span', { 'data-col': 'assigned' }), h('span'));
  }
  const mwTwisty = fold => fold ? h('button', { class: 'mw-tw', 'aria-expanded': String(fold.open), title: fold.open ? 'Fold' : 'Unfold', onclick: e => { e.stopPropagation(); fold.toggle(); } }, fold.open ? '▾' : '▸') : h('span', { class: 'mw-tw' });
  // A chip that lists tasks or cards in a small menu; a click on one goes to it.
  function mwChip(cls, label, tip, head, list) {
    return h('button', { class: 'mw-chip ' + cls, title: tip, onclick: e => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); showMenu(r.left, r.bottom + 4, [{ status: head }, ...list]); } }, label);
  }
  const mwWhoDue = x => [x.assigned.join(', '), x.status === 'Done' ? 'done' : x.due ? 'due ' + mwDay(x.due) : x.scheduled ? 'sched ' + mwDay(x.scheduled) : ''].filter(Boolean).join(' · ');
  // Rows sorted by the chosen column (then by date, then title).
  function mwSort(index, rows) {
    const { key, dir } = mw.sort, val = x => key === 'title' ? x.title.toLowerCase() : key === 'project' ? (x.project ? mwProjectName(index, x.project).toLowerCase() : '\uffff')
      : key === 'status' ? String(T.STATUSES.indexOf(x.status)) : key === 'assigned' ? (x.assigned.join(', ').toLowerCase() || '\uffff') : x.when?.date || '9';
    const tie = (a, b) => (a.when?.date || '9').localeCompare(b.when?.date || '9') || a.title.localeCompare(b.title);
    return [...rows].sort((a, b) => dir * val(a).localeCompare(val(b)) || tie(a, b));
  }
  function mwRow(index, x, src, today, showWho, { depth = 0, sub = false, outline = false, fold = null } = {}) {
    const here = x.src === 'open', done = x.status === 'Done', open = !T.finished(x.status);
    const waits = open ? X.waitingFor(index, x) : [], cannot = X.cannotMake(index, x);
    const tick = h('button', { class: 'mw-cb' + (done ? ' done' : '') + (waits.length ? ' wait' : ''), role: 'checkbox', 'aria-checked': String(done), disabled: !here || x.repeats && done,
      title: here ? (done ? 'Mark not done' : 'Mark done') : 'In another board file: open it to tick this',
      onclick: e => { e.stopPropagation(); mwTick(x); } }, done ? '✓' : '');
    // Where it is, after its project (the project has its own column): a box inside the project, the card whose
    // notes hold the line, and the board file when it is not the open one.
    const pt = x.project ? index.projects.find(p => p.key === x.project)?.title : null, cut = pt ? x.path.lastIndexOf(pt) : -1;
    const parent = !outline && !sub && x.parentTask ? X.itemOf(index, x.parentTask) : null;
    const where = outline || sub ? (here || sub ? '' : '▤ ' + (src.get(x.src)?.name || ''))
      : parent ? ['↳ in ' + parent.title, here ? '' : '▤ ' + (src.get(x.src)?.name || '')].filter(Boolean).join(' · ')
      : [...x.path.slice(cut + 1), here ? '' : '▤ ' + (src.get(x.src)?.name || '')].filter(Boolean).join(' › ');
    // Chips: its sub-tasks, what it waits for, what waits for it, its other arrows.
    const goTo = y => ({ label: (T.finished(y.status) ? '✓ ' : '○ ') + y.title + (mwWhoDue(y) ? '  ·  ' + mwWhoDue(y) : ''), action: () => mwOpen(y) });
    const nexts = (x.next || []).map(k => X.itemOf(index, k)).filter(Boolean);
    const arrow = { out: '→ ', in: '← ', both: '⇄ ' };
    const chips = [
      x.subTotal ? (outline ? h('span', { class: 'mw-chip sub', title: x.subDone + ' of ' + x.subTotal + ' sub-tasks done' }, x.subDone + '/' + x.subTotal)
        : h('button', { class: 'mw-chip sub', 'aria-expanded': String(mwSubOpen(x.key)), title: x.subDone + ' of ' + x.subTotal + ' sub-tasks done · show them here',
          onclick: e => { e.stopPropagation(); mwSubToggle(x.key); } }, (mwSubOpen(x.key) ? '▾ ' : '▸ ') + x.subDone + '/' + x.subTotal)) : null,
      waits.length ? mwChip('wait', '⧗ after ' + (waits.length === 1 ? waits[0].title : waits.length), 'Waits for ' + waits.map(y => y.title).join(', '), 'Waits for',
        (x.after || []).map(k => X.itemOf(index, k)).filter(Boolean).map(goTo)) : null,
      open && nexts.length ? mwChip('next', '→ ' + nexts.length + ' next', 'Then: ' + nexts.map(y => y.title).join(', '), 'Then', nexts.map(goTo)) : null,
      x.links?.length ? mwChip('rel', '⇄ ' + x.links.length, 'Linked by arrows: ' + x.links.map(l => l.title).join(', '), 'Linked by arrows',
        x.links.map(l => ({ label: arrow[l.dir] + l.title + (l.label ? '  ·  “' + l.label + '”' : '') + (l.kind !== 'todo' ? '  ·  ' + (l.kind === 'project' ? 'project' : 'card') : ''), action: () => mwOpen({ src: x.src, kind: 'todo', card: l.card }) }))) : null];
    const proj = x.project ? h('button', { class: 'link mw-proj', 'data-col': 'project', title: 'Open the project’s board', onclick: e => { e.stopPropagation(); mwOpenProject(index, x.project); } }, '▣ ' + mwProjectName(index, x.project)) : h('span', { class: 'mw-proj muted', 'data-col': 'project' }, 'no project');
    const status = !done && x.status !== 'Todo' ? h('span', { class: 'mw-st', 'data-col': 'status', 'data-status': x.status }, x.status) : null;
    return h('div', { class: 'mw-row' + (done ? ' done' : '') + (sub ? ' sub' : '') + (waits.length ? ' waiting' : ''), role: 'button', tabindex: 0, 'data-key': x.key, title: here ? 'Open it' : 'Open its board file and go to it',
      onclick: () => mwOpen(x), onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); mwOpen(x); } } },
    tick,
    h('div', { class: 'mw-main', style: depth ? 'padding-left:' + depth * 18 + 'px' : null }, h('div', { class: 'mw-t' }, outline ? mwTwisty(fold) : null, h('span', { class: 'mw-name' }, x.title), x.kind === 'line' ? h('span', { class: 'gs-tag' }, 'line in notes') : null, x.repeats ? h('span', { class: 'gs-tag' }, '↻') : null, ...chips),
      where ? h('div', { class: 'gs-path' }, where) : null),
    proj, status || h('span', { 'data-col': 'status' }),
    h('span', { class: 'mw-who', 'data-col': 'assigned', title: x.assigned.join(', ') }, x.assigned.join(', ') || '—'),
    h('span', { class: 'mw-when' + ((x.late || cannot) && !done ? ' late' : ''), title: cannot ? 'Due before a task it waits for is planned to end' : null }, (cannot ? '⚠ ' : '') + mwWhen(x, today)));
  }

  // ---------- acting ----------
  function mwTick(x) {
    if (x.src !== 'open') return;
    if (x.kind === 'todo') change(d => T.toggleDone(d, x.card));
    else change(d => { const c = x.card ? M.card(d, x.card) : null; if (c) c.notes = NT.toggleTask(c.notes, x.line); else if (!x.card) d.notes = NT.toggleTask(d.notes || '', x.line); });
    if (T.statusOf(M.card(doc, x.card)) === 'Done' && typeof playDoneSound === 'function') playDoneSound();
    navBuild(); // at once, not after the pane's pause
  }
  async function mwGo(srcKey) {
    if (srcKey === 'open') return true;
    const s = nav.sources.find(x => x.key === srcKey);
    if (!s) { toast('That board file cannot be read now.'); return false; }
    await s.open();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    return true;
  }
  async function mwOpen(x) {
    closeMyWork();
    if (!await mwGo(x.src)) return;
    if (x.kind === 'todo') return kbGoToCard(x.card);
    const owner = x.card ? M.card(doc, x.card) : null, notes = owner ? owner.notes : doc.notes || '';
    const at = kbLineStart(notes, x.line);
    if (owner) kbGoToCard(owner.id, { notesAt: at }); else kbBoardNotes(at);
  }
  function mwOpenProject(index, key) {
    const p = index.projects.find(x => x.key === key);
    if (!p) return;
    closeMyWork();
    navOpen(p);
  }

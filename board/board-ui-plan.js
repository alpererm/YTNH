'use strict';
// Board UI, Plan and workload: a page over the board for the projects of this file (board-portfolio.js).
// One project at a time (the switcher at the top): per stage, each role with the person who fills it, the
// template hours (by the project's Complexity), the forecast, the actual hours and the hours per month; a
// stage's months are a bar whose ends are dragged. Forecast | Actual switches what the months show and edit.
// Team load, below the stages, is each person's hours across all projects. "All projects" is the workload:
// people (or projects, or stages) by month, with the backlog projects, which count only when switched on.
// Settings → Projects keeps the roles, people and templates.
  const PF = BoardPortfolio;
  let pl = null; // the open page: { back, page, head, body, cur, mode, view, rowsBy, showAs, open, bandAll, picked, shift, drag, focusKey }
  const plIsOpen = () => !!pl;
  const plStore = (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };
  const plRead = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };

  function openPlan(cardId) {
    closeMenu(); if (typeof closeCommandBar === 'function') closeCommandBar(); if (typeof closeSearchPage === 'function') closeSearchPage(); if (typeof closeMyWork === 'function') closeMyWork();
    if (pl) { if (cardId !== undefined) { pl.cur = cardId; pl.picked = null; plRender(); } return; }
    const head = h('div', { class: 'gs-head pl-head' }), body = h('div', { class: 'pl-body' });
    const page = h('div', { class: 'gs pl', role: 'dialog', 'aria-label': 'Plan and workload', tabindex: -1 }, head, body);
    const back = h('div', { class: 'gs-back full pl-back' }, page);
    const last = plRead('board.planProject', '');
    const cur = cardId !== undefined ? cardId : M.card(doc, last)?.kind === 'project' ? last : (PF.planned(doc)[0]?.id ?? PF.projects(doc)[0]?.id ?? '');
    pl = { back, page, head, body, cur, mode: 'f', view: 'edit', rowsBy: 'person', showAs: 'h', open: new Map(), bandAll: false, picked: null, shift: 0, drag: null, focusKey: null };
    document.addEventListener('keydown', plKeys, true);
    document.body.append(back);
    plRender();
    page.focus({ preventScroll: true });
  }
  function closePlan() {
    if (!pl) return;
    document.removeEventListener('keydown', plKeys, true);
    pl.back.remove();
    pl = null;
    scroller.focus();
  }
  function plKeys(e) {
    if (!pl || dialog.open || e.key !== 'Escape') return;
    if (!$('menu').hidden) { closeMenu(); e.preventDefault(); e.stopPropagation(); return; }
    if (e.target.closest?.('[contenteditable]')) return; // the cell handles it
    if (pl.picked) { pl.picked = null; plRender(); } else closePlan();
    e.preventDefault(); e.stopPropagation();
  }
  // Every edit: one change (one undo step), then the page is drawn again.
  function plChange(fn) { change(d => fn(d)); plRender(); }

  // ---------- small parts ----------
  const plInitials = name => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  const plAvatar = p => h('span', { class: 'pl-av', style: 'background:' + (p?.color || '#9aa3ab'), title: p?.name || 'Nobody' }, p ? plInitials(p.name) : '–');
  const plSeg = (items, val, set, label) => h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, items.map(([k, n, t]) =>
    h('button', { type: 'button', role: 'radio', class: val === k ? 'on' : '', 'aria-checked': String(val === k), title: t || '', onclick: () => { set(k); pl.picked = null; plRender(); } }, n)));
  const plName = c => String(c?.values?.[doc.properties[0].id] || '').replace(/\s+/g, ' ').trim() || 'Untitled project';
  // A cell typed over: Enter or a click elsewhere keeps it, Esc puts the old value back. An empty cell is 0
  // (an actual: not typed). Tab moves on as usual; the page is drawn again and the focus kept.
  function plCell(value, onSet, cls, key, { blankIsNull = false } = {}) {
    const shown = value === null || value === undefined ? '' : String(value);
    return h('td', { class: cls + ' pl-ed', contenteditable: 'true', spellcheck: 'false', 'data-key': key,
      onfocus: e => { pl.focusKey = key; const r = document.createRange(); r.selectNodeContents(e.target.firstChild?.nodeType === 3 ? e.target.firstChild : e.target); const s = getSelection(); s.removeAllRanges(); s.addRange(r); },
      onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); pl.focusKey = null; e.target.blur(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); e.target.firstChild && (e.target.firstChild.textContent = shown); pl.focusKey = null; e.target.blur(); } },
      onblur: e => {
        pl.focusKey = e.relatedTarget?.dataset?.key || null;
        const cl = e.target.cloneNode(true); cl.querySelector('small')?.remove();
        const t = cl.textContent.trim();
        const n = t === '' ? (blankIsNull ? null : 0) : parseInt(t.replace(/[^\d]/g, ''), 10);
        if (n !== null && !Number.isFinite(n)) { plRender(); return; }
        if (n === value || (n === null && (value === null || value === undefined))) { if (!pl.focusKey) return; plRender(); return; }
        onSet(n);
      } }, shown);
  }

  // ---------- drawing ----------
  function plRender() {
    if (!pl) return;
    const scroll = [pl.body.scrollTop, pl.body.querySelector('.pl-scroll')?.scrollLeft || 0];
    const card = pl.cur ? M.card(doc, pl.cur) : null;
    if (pl.cur && card?.kind !== 'project') pl.cur = '';
    if (pl.cur) plStore('board.planProject', pl.cur);
    pl.head.replaceChildren(...plHead(card));
    pl.body.replaceChildren();
    if (!pl.cur) plAll(); else if (!PF.plan(card)) plStart(card); else plProject(card);
    pl.body.scrollTop = scroll[0];
    const sc = pl.body.querySelector('.pl-scroll'); if (sc) sc.scrollLeft = scroll[1];
    if (pl.focusKey) { const el = pl.body.querySelector('[data-key="' + CSS.escape(pl.focusKey) + '"]'); if (el) el.focus({ preventScroll: true }); else pl.focusKey = null; }
  }
  function plHead(card) {
    const all = PF.projects(doc), plan = PF.plan(card);
    const sel = h('select', { class: 'pl-sel', 'aria-label': 'Project', title: 'The project to plan, or All projects (the workload)', onchange: e => { pl.cur = e.target.value; pl.picked = null; plRender(); } },
      h('option', { value: '', selected: !pl.cur }, 'All projects (backlog not included)'),
      [['Projects', all.filter(c => !c.plan?.backlog)], ['Backlog', all.filter(c => c.plan?.backlog)]].map(([label, list]) => list.length ? h('optgroup', { label },
        list.sort((a, b) => plName(a).localeCompare(plName(b))).map(c => h('option', { value: c.id, selected: c.id === pl.cur }, plName(c) + (PF.plan(c) ? '' : ' (no plan yet)')))) : null));
    const out = [h('span', { class: 'mw-title' }, 'Plan'), sel];
    if (card) {
      const code = card.values[T.PID.code];
      if (code) out.push(h('span', { class: 'pl-code', title: 'Project code (from the project card)' }, code));
      const cx = PF.cxOf(doc, card);
      out.push(h('select', { class: 'pl-cx' + (cx ? '' : ' none'), title: 'Complexity: a field of the project card. It picks the hour template.', 'aria-label': 'Complexity',
        onchange: e => plChange(d => { T.ensureProp(d, 'complexity'); M.setValue(d, card.id, PF.CX_ID, e.target.value); }) },
        h('option', { value: '', selected: !cx }, 'Complexity…'), PF.CX.map(x => h('option', { value: x, selected: cx === x }, 'Complexity ' + x))));
      if (plan) {
        out.push(h('label', { class: 'pl-switch', title: 'A backlog project is not counted in the workload unless switched on' },
          h('input', { type: 'checkbox', class: 'switch', checked: !!plan.backlog, onchange: e => plChange(d => { const p = M.card(d, card.id).plan; if (e.target.checked) p.backlog = true; else { delete p.backlog; delete p.count; } }) }), 'Backlog'));
        if (plan.backlog) out.push(h('label', { class: 'pl-switch', title: 'Count this backlog project in the workload (it always counts while its plan is open here)' },
          h('input', { type: 'checkbox', class: 'switch', checked: !!plan.count, onchange: e => plChange(d => { const p = M.card(d, card.id).plan; if (e.target.checked) p.count = true; else delete p.count; }) }), 'Count in workload'));
      }
    }
    out.push(h('span', { class: 'spacer' }));
    out.push(plSeg([['f', 'Forecast', 'The plan: hours per month (type to change)'], ['a', 'Actual', 'Type the hours spent, per stage and month; the forecast shows small']], pl.mode, v => { pl.mode = v; }, 'Forecast or actual'));
    if (!pl.cur) {
      out.push(plSeg([['person', 'People'], ['project', 'Projects'], ['stage', 'Stages']], pl.rowsBy, v => { pl.rowsBy = v; }, 'Rows'));
      out.push(plSeg([['h', 'Hours'], ['p', '%', 'Share of capacity']], pl.showAs, v => { pl.showAs = v; }, 'Show'));
      out.push(h('span', { class: 'pl-shift' }, h('button', { type: 'button', class: 'ib', title: 'Earlier months', onclick: () => { pl.shift -= 3; plRender(); } }, '‹'),
        h('button', { type: 'button', class: 'ib', title: 'From this month', onclick: () => { pl.shift = 0; plRender(); } }, 'Now'),
        h('button', { type: 'button', class: 'ib', title: 'Later months', onclick: () => { pl.shift += 3; plRender(); } }, '›')));
    } else if (plan) out.push(plSeg([['edit', 'Plan'], ['ps', 'People × stages'], ['pm', 'People × months']], pl.view, v => { pl.view = v; }, 'Plan or a summary'));
    if (card && plan) out.push(h('button', { type: 'button', class: 'ib pl-more', title: 'More', 'aria-label': 'More', onclick: e => plMore(e, card) }, '⋯'));
    out.push(h('button', { type: 'button', class: 'ib', title: 'Close (Esc)', 'aria-label': 'Close', onclick: closePlan }, '×'));
    return out;
  }
  function plMore(e, card) {
    const r = e.currentTarget.getBoundingClientRect();
    showMenu(r.left, r.bottom + 4, [
      { label: 'Open the project’s board', action: () => { closePlan(); goToBoard(card.id); } },
      { label: 'Reset to template…', title: 'Every forecast back to the template of its Complexity, spread over the stage’s months', action: async () => {
        if (await choose('Reset the forecast to the template?', 'Every role’s hours go back to the ' + (PF.cxOf(doc, card) || 'Medium') + ' template, spread evenly over its stage’s months. Actual hours stay. Undo brings the plan back.', ['Reset']) !== 'Reset') return;
        plChange(d => { const c = M.card(d, card.id), cx = PF.cxOf(d, c) || 'Medium';
          c.plan.stages.forEach((s, i) => { for (const r of PF.roles(d)) { const t = PF.tpl(d, cx, r.id, i); if (t || s.rows[r.id]) { const row = PF.rowFor(d, s, r.id); row.total = t; row.v = PF.distribute(t, row.v.map(() => 1)); } } }); });
      } },
      { label: 'Delete the plan…', action: async () => {
        if (await choose('Delete this project’s plan?', 'Its hours, months and actual hours go. Undo brings them back.', ['Delete']) !== 'Delete') return;
        plChange(d => { delete M.card(d, card.id).plan; });
      } }
    ]);
  }
  // A project without a plan: start one from its template.
  function plStart(card) {
    const now = PF.thisMonth(), cx = PF.cxOf(doc, card);
    const startVal = M.startOf(card.values[T.PID.start]), from = startVal ? PF.mIdx(startVal.slice(0, 7)) : null;
    const months = Array.from({ length: 30 }, (_, k) => now - 6 + k);
    let start = from ?? now;
    if (!months.includes(start)) months.unshift(start);
    const pick = h('select', { 'aria-label': 'First month', onchange: e => { start = +e.target.value; } }, months.map(m => h('option', { value: m, selected: m === start }, PF.mLabel(m))));
    const people = PF.people(doc).length;
    pl.body.append(h('div', { class: 'pl-empty' },
      h('h2', {}, plName(card) + ' has no plan yet'),
      h('p', {}, 'A plan starts from the hour template of the project’s Complexity' + (cx ? ' (' + cx + ')' : '') + ': each stage one after another from the first month, each role’s hours spread evenly. Then change the hours, and drag the stages’ months.'),
      cx ? null : h('p', { class: 'pl-warn' }, 'Choose the Complexity at the top first (it is a field of the project card), or the plan starts from Medium.'),
      people ? null : h('p', { class: 'pl-warn' }, 'No people yet: add them in Settings → Projects, with their roles, so the plan knows who fills each role. ', h('button', { type: 'button', class: 'link', onclick: () => settingsDialog('portfolio') }, 'Open Settings → Projects')),
      h('div', { class: 'inline' }, h('span', {}, 'First month'), pick,
        h('button', { type: 'button', class: 'primary', onclick: () => plChange(d => { PF.newPlan(d, M.card(d, card.id), start); }) }, 'Start the plan'))));
  }
  // The months shown for a project: its stages with a month either side (at least a year).
  function plCols(plan) {
    const sp = PF.span(plan), now = PF.thisMonth();
    let lo = sp ? sp[0] - 1 : now, hi = sp ? sp[1] + 2 : now + 11;
    if (hi - lo < 11) hi = lo + 11;
    return Array.from({ length: hi - lo + 1 }, (_, k) => lo + k);
  }
  const plOpenSet = (card, plan) => {
    if (!pl.open.has(card.id)) {
      const now = PF.thisMonth(), open = new Set();
      plan.stages.forEach((s, i) => { const r = PF.range(s); if (r && r[1] >= now - 1 && r[0] <= now + 3) open.add(i); });
      if (!open.size) open.add(plan.stages.findIndex(s => PF.range(s)) >= 0 ? plan.stages.findIndex(s => PF.range(s)) : 0);
      pl.open.set(card.id, open);
    }
    return pl.open.get(card.id);
  };
  // The roles shown in a stage: those with template hours or anything typed.
  const plRoles = (card, s, i) => { const cx = PF.cxOf(doc, card) || 'Medium'; return PF.roles(doc).filter(r => PF.tpl(doc, cx, r.id, i) || s.rows[r.id]); };

  function plProject(card) {
    const plan = PF.plan(card), now = PF.thisMonth(), actual = pl.mode === 'a', cx = PF.cxOf(doc, card) || 'Medium';
    if (pl.view !== 'edit') { plSummary(card, plan); return; }
    const cols = plCols(plan), open = plOpenSet(card, plan);
    const t = h('table', { class: 'pl-t' });
    t.append(h('thead', {}, h('tr', {}, h('th', { class: 'pl-rowh' }, ''), h('th', { class: 'pl-n' }, 'Template'), h('th', { class: 'pl-n', title: 'The forecast: the hours planned for the stage' }, 'Forecast'), h('th'),
      h('th', { class: 'pl-n', title: 'Actual hours typed so far' }, 'Actual'),
      cols.map(m => h('th', { class: 'pl-m' + (m < now ? ' past' : '') + (m === now ? ' now' : ''), 'data-m': m }, PF.mLabel(m) + (m === now ? ' ★' : ''))))));
    const tb = h('tbody'), monthTot = new Map();
    let tTpl = 0, tFc = 0, tAct = 0;
    plan.stages.forEach((s, i) => {
      const st = PF.STAGES[i], rg = PF.range(s), isOpen = open.has(i), shown = plRoles(card, s, i);
      let sTpl = 0, sFc = 0, sAct = 0, sPlaced = 0, sFcTD = 0;
      for (const r of PF.roles(doc)) {
        sTpl += PF.tpl(doc, cx, r.id, i);
        const row = s.rows[r.id]; if (!row) continue;
        sFc += row.total; sPlaced += PF.sum(row.v); sAct += PF.sum(row.act);
        row.v.forEach((w, k) => { const m = rg[0] + k; if (m <= now && row.act[k] != null) sFcTD += w; monthTot.set(m, (monthTot.get(m) || 0) + PF.hoursAt(row, k, m, actual, now)); });
      }
      tTpl += sTpl; tFc += sFc; tAct += sAct;
      const left = sFc - sPlaced, d = sAct - sFcTD;
      const hidden = PF.roles(doc).filter(r => !shown.includes(r));
      tb.append(h('tr', { class: 'pl-sh', 'data-stage': i },
        h('th', { class: 'pl-rowh' }, h('button', { type: 'button', class: 'pl-fold', 'aria-expanded': String(isOpen), onclick: () => { isOpen ? open.delete(i) : open.add(i); plRender(); } },
          h('span', { class: 'pl-chev' }, isOpen ? '▾' : '▸'), h('span', { class: 'pl-dot', style: 'background:' + st.color }), st.name),
          isOpen && hidden.length ? h('button', { type: 'button', class: 'link small pl-addrole', title: 'Add a role to this stage', onclick: e => { const b = e.currentTarget.getBoundingClientRect();
            showMenu(b.left, b.bottom + 2, hidden.map(r => ({ label: r.name || 'Role', action: () => plChange(dd => { PF.rowFor(dd, M.card(dd, card.id).plan.stages[i], r.id); }) }))); } }, '+ role') : null),
        h('td', { class: 'pl-n pl-tpl' }, sTpl || ''),
        h('td', { class: 'pl-n pl-fc' }, sFc || '', !actual && left ? h('span', { class: 'pl-left' }, left > 0 ? left + ' h left' : -left + ' h over') : null),
        h('td', { class: 'pl-mark' }, actual && d ? h('span', { class: 'pl-d ' + (d > 0 ? 'up' : 'dn') }, (d > 0 ? '+' : '−') + Math.abs(d)) : null),
        h('td', { class: 'pl-n pl-act' }, sAct || ''),
        cols.map(m => {
          const inBar = rg && m >= rg[0] && m <= rg[1];
          return h('td', { class: 'pl-barc', 'data-m': m, title: rg ? '' : 'No months yet: click a month to start the stage there',
            onclick: rg ? null : () => plChange(dd => PF.setRange(dd, M.card(dd, card.id).plan.stages[i], m, m)) },
            inBar ? h('div', { class: 'pl-bar' + (m === rg[0] ? ' a' : '') + (m === rg[1] ? ' b' : ''), style: '--c:' + st.color, title: PF.mLabel(rg[0]) + (rg[1] > rg[0] ? ' – ' + PF.mLabel(rg[1]) : '') + ': drag an end to change the months',
              onpointerdown: e => plDragStart(e, card, i, m, rg) }) : null);
        })));
      if (!isOpen) return;
      for (const r of shown) {
        const row = PF.rowOf(doc, s, r.id), tp = PF.tpl(doc, cx, r.id, i), act = PF.sum(row.act), placed = PF.sum(row.v), l = row.total - placed;
        const fcTD = PF.sum(row.v.filter((_, k) => rg && rg[0] + k <= now && row.act[k] != null)), dd = act - fcTD;
        const who = row.who || PF.defaultWho(doc, r.id), whoP = PF.person(doc, who);
        const people = [...PF.people(doc)].sort((a, b) => (b.role === r.id) - (a.role === r.id) || a.name.localeCompare(b.name));
        const whoSel = h('select', { class: 'pl-who', 'aria-label': 'Who fills ' + r.name, title: 'The person who fills this role (Settings → Projects lists the people)',
          onchange: e => plChange(d2 => { PF.rowFor(d2, M.card(d2, card.id).plan.stages[i], r.id).who = e.target.value; }) },
          h('option', { value: '', selected: !who }, '— nobody —'), people.map(p => h('option', { value: p.id, selected: p.id === who }, p.name + (p.role !== r.id && PF.role(doc, p.role) ? ' (' + PF.role(doc, p.role).name + ')' : ''))));
        const marks = actual ? [dd ? h('span', { class: 'pl-d ' + (dd > 0 ? 'up' : 'dn'), title: 'Actual against the forecast of the same months' }, (dd > 0 ? '+' : '−') + Math.abs(dd) + ' h') : null]
          : [row.total !== tp ? h('span', { class: 'pl-chg', title: 'Template: ' + tp + ' h' }, row.total > tp ? '▲' : '▼') : null, l ? h('span', { class: 'pl-left' }, l > 0 ? l + ' h left' : -l + ' h over') : null];
        tb.append(h('tr', { class: 'pl-row' },
          h('th', { class: 'pl-rowh' }, h('span', { class: 'pl-role' }, plAvatar(whoP), h('span', { class: 'pl-rname' }, r.name || 'Role'), whoSel)),
          h('td', { class: 'pl-n pl-tpl' }, tp),
          plCell(row.total, n => plChange(d2 => PF.setTotal(d2, M.card(d2, card.id).plan.stages[i], r.id, n)), 'pl-n pl-fc', 't' + i + r.id),
          h('td', { class: 'pl-mark' }, marks),
          h('td', { class: 'pl-n pl-act' }, act || ''),
          cols.map(m => {
            if (!rg || m < rg[0] || m > rg[1]) return h('td', { class: 'pl-off' + (m === now ? ' now' : '') });
            const k = m - rg[0], key = 'm' + i + r.id + '.' + m;
            if (actual) {
              if (m > now) return h('td', { class: 'pl-num pl-fut', title: 'Forecast (actual hours are typed once the month has begun)' }, row.v[k] || '');
              const a = row.act[k], f = row.v[k], dev = a == null || !f ? 0 : (a - f) / f;
              const c = plCell(a, n => plChange(d2 => PF.setMonth(d2, M.card(d2, card.id).plan.stages[i], r.id, k, n, true)), 'pl-num pl-in' + (dev > 0.15 ? ' over' : dev < -0.15 ? ' under' : '') + (m === now ? ' now' : ''), key, { blankIsNull: true });
              c.style.setProperty('--c', st.color); c.title = 'Actual · forecast ' + f + ' h';
              c.append(h('small', { contenteditable: 'false' }, String(f)));
              return c;
            }
            const c = plCell(row.v[k], n => plChange(d2 => PF.setMonth(d2, M.card(d2, card.id).plan.stages[i], r.id, k, n, false)), 'pl-num pl-in' + (m === now ? ' now' : ''), key);
            c.style.setProperty('--c', st.color);
            return c;
          })));
      }
    });
    tb.append(h('tr', { class: 'pl-tot' }, h('th', { class: 'pl-rowh' }, 'Per month'), h('td', { class: 'pl-n pl-tpl' }, tTpl), h('td', { class: 'pl-n pl-fc' }, tFc), h('td'), h('td', { class: 'pl-n pl-act' }, tAct || ''),
      cols.map(m => h('td', { class: 'pl-num' }, monthTot.get(m) || ''))));
    plBand(tb, card, plan, cols);
    t.append(tb);
    pl.body.append(h('div', { class: 'pl-scroll' }, t));
    plPop();
  }
  // Team load: each person's hours across all counted projects (this one included), against capacity.
  function plBand(tb, card, plan, cols) {
    const now = PF.thisMonth(), actual = pl.mode === 'a';
    const inProj = new Set();
    plan.stages.forEach(s => { for (const [rid, row] of Object.entries(s.rows)) if (PF.sum(row.v)) { const w = row.who || PF.defaultWho(doc, rid); if (w) inProj.add(w); } });
    const list = PF.people(doc).filter(p => pl.bandAll || inProj.has(p.id));
    tb.append(h('tr', { class: 'pl-ldh' }, h('th', { class: 'pl-rowh' }, 'Team load · all projects'),
      h('td', { colspan: 4, class: 'pl-n' }, PF.people(doc).length ? h('button', { type: 'button', class: 'link small', onclick: () => { pl.bandAll = !pl.bandAll; plRender(); } }, pl.bandAll ? 'only this project’s people' : 'show everyone') : null),
      cols.map(() => h('td'))));
    if (!PF.people(doc).length) {
      tb.append(h('tr', {}, h('th', { class: 'pl-rowh muted small', colspan: 5 + cols.length }, 'No people yet: add them in Settings → Projects to see their load here.')));
      return;
    }
    for (const p of list) tb.append(h('tr', { class: 'pl-ld' }, h('th', { class: 'pl-rowh' }, h('span', { class: 'pl-role' }, plAvatar(p), h('span', {}, p.name))),
      h('td', { colspan: 4, class: 'pl-n muted small' }, 'capacity ' + p.capacity + ' h'),
      cols.map(m => {
        const L = PF.load(doc, p.id, m, { actual, now, open: card }), mine = L.parts.filter(x => x.card.id === card.id).reduce((q, x) => q + x.h, 0);
        const sel = pl.picked && pl.picked.key === p.id && pl.picked.m === m;
        return h('td', { class: 'pl-lc l' + PF.level(L.h, p.capacity) + (sel ? ' sel' : ''), title: p.name + ' · ' + PF.mLabel(m) + ': ' + L.h + ' of ' + p.capacity + ' h (this project ' + mine + ')',
          onclick: () => { pl.picked = { key: p.id, m, title: p.name + ' · ' + PF.mLabel(m), cap: p.capacity, parts: L.parts }; plRender(); } },
          L.h || '–', mine && mine !== L.h ? h('small', {}, 'here ' + mine) : null);
      })));
  }
  // The breakdown of a clicked number: the projects (and stages) behind it; another project opens its plan.
  function plPop() {
    const x = pl.picked;
    if (!x) return;
    const tot = x.parts.reduce((q, p) => q + p.h, 0);
    pl.body.append(h('div', { class: 'pl-pop' },
      h('div', { class: 'pl-pophead' }, h('b', {}, x.title + ': ' + tot + ' h'), x.cap ? h('span', { class: 'muted' }, ' of ' + x.cap + ' h') : null, h('span', { class: 'spacer' }),
        h('button', { type: 'button', class: 'ib', title: 'Close', onclick: () => { pl.picked = null; plRender(); } }, '×')),
      x.parts.length ? [...x.parts].sort((a, b) => b.h - a.h).map(p => h('div', { class: 'pl-popr' },
        p.card.id === pl.cur ? h('b', {}, plName(p.card)) : h('button', { type: 'button', class: 'link' + (p.card.plan?.backlog ? ' pl-bl' : ''), title: 'Open its plan', onclick: () => { pl.cur = p.card.id; pl.picked = null; plRender(); } }, plName(p.card) + (p.card.plan?.backlog ? ' (backlog)' : '')),
        h('span', { class: 'muted' }, PF.STAGES[p.stage].name + (p.person ? ' · ' + (PF.person(doc, p.person)?.name || '') : ' · ' + (PF.role(doc, p.role)?.name || ''))),
        h('span', { class: 'pl-n' }, p.h + ' h'))) : h('div', { class: 'muted' }, 'Nothing planned.')));
  }
  // People × stages, People × months: read-only overviews of the project (forecast or actual so far).
  function plSummary(card, plan) {
    const actual = pl.mode === 'a', now = PF.thisMonth(), list = PF.people(doc);
    const whoOf = rid => row => row.who || PF.defaultWho(doc, rid);
    const t = h('table', { class: 'pl-t pl-sum' }), tb = h('tbody');
    const nameCell = p => h('th', { class: 'pl-rowh' }, h('span', { class: 'pl-role' }, plAvatar(p), h('span', {}, p ? p.name : 'Nobody')));
    const ids = [...list.map(p => p.id), ''];
    if (pl.view === 'ps') {
      t.append(h('thead', {}, h('tr', {}, h('th', { class: 'pl-rowh' }, actual ? 'Actual so far' : 'Forecast'), PF.STAGES.map(s => h('th', { class: 'pl-n' }, h('span', { class: 'pl-dot', style: 'background:' + s.color }), s.short)), h('th', { class: 'pl-n' }, 'Total'))));
      const col = Array(PF.NS).fill(0);
      for (const id of ids) {
        const row = plan.stages.map((s, i) => Object.entries(s.rows).filter(([rid, r]) => whoOf(rid)(r) === id).reduce((q, [, r]) => q + (actual ? PF.sum(r.act) : r.total), 0));
        if (!id && !PF.sum(row)) continue;
        row.forEach((v, i) => { col[i] += v; });
        tb.append(h('tr', {}, nameCell(PF.person(doc, id)), row.map(v => h('td', { class: 'pl-num' + (v ? '' : ' zero') }, v || '–')), h('td', { class: 'pl-num' }, h('b', {}, PF.sum(row)))));
      }
      tb.append(h('tr', { class: 'pl-tot' }, h('th', { class: 'pl-rowh' }, 'Total'), col.map(v => h('td', { class: 'pl-num' }, v)), h('td', { class: 'pl-num' }, PF.sum(col))));
    } else {
      const sp = PF.span(plan) || [now, now + 11], cols = Array.from({ length: sp[1] - sp[0] + 1 }, (_, k) => sp[0] + k);
      t.append(h('thead', {}, h('tr', {}, h('th', { class: 'pl-rowh' }, actual ? 'Actual, then forecast' : 'Forecast'), cols.map(m => h('th', { class: 'pl-m' + (m === now ? ' now' : '') }, PF.mLabel(m))), h('th', { class: 'pl-n' }, 'Total'))));
      for (const id of ids) {
        const row = cols.map(() => 0);
        plan.stages.forEach(s => { const rg = PF.range(s); if (!rg) return; for (const [rid, r] of Object.entries(s.rows)) if (whoOf(rid)(r) === id) r.v.forEach((_, k) => { row[rg[0] + k - sp[0]] += PF.hoursAt(r, k, rg[0] + k, actual, now); }); });
        if (!id && !PF.sum(row)) continue;
        tb.append(h('tr', {}, nameCell(PF.person(doc, id)), row.map(v => h('td', { class: 'pl-num' + (v ? '' : ' zero') }, v || '–')), h('td', { class: 'pl-num' }, h('b', {}, PF.sum(row)))));
      }
    }
    t.append(tb);
    pl.body.append(h('div', { class: 'pl-scroll' }, t));
  }

  // Dragging an end of a stage's bar: the bar follows the pointer, and the new months are kept on release.
  function plDragStart(e, card, i, m, rg) {
    if (e.button !== 0) return;
    const end = rg[0] === rg[1] ? (e.offsetX < e.currentTarget.clientWidth / 2 ? 'a' : 'b') : m === rg[0] ? 'a' : m === rg[1] ? 'b' : null;
    if (!end) return;
    e.preventDefault();
    const row = e.currentTarget.closest('tr');
    pl.drag = { card: card.id, i, end, a: rg[0], b: rg[1] };
    const paint = () => { for (const td of row.querySelectorAll('td.pl-barc')) { const mm = +td.dataset.m; td.classList.toggle('pl-pre', mm >= pl.drag.a && mm <= pl.drag.b); } };
    const move = ev => {
      const td = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-m]');
      if (!td || !pl?.drag) return;
      const mm = +td.dataset.m;
      if (pl.drag.end === 'a') pl.drag.a = Math.min(mm, rg[1]); else pl.drag.b = Math.max(mm, rg[0]);
      row.classList.add('pl-dragging'); paint();
    };
    const up = () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up);
      const d = pl?.drag; if (!d) return;
      pl.drag = null;
      if (d.a !== rg[0] || d.b !== rg[1]) plChange(dd => PF.setRange(dd, M.card(dd, d.card).plan.stages[d.i], d.a, d.b)); else plRender();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up);
  }

  // ---------- All projects: the workload ----------
  function plAll() {
    const now = PF.thisMonth(), actual = pl.mode === 'a', cols = Array.from({ length: 14 }, (_, k) => now - 2 + pl.shift + k);
    const opts = { actual, now, open: null }, people = PF.people(doc);
    const on = PF.planned(doc).filter(c => c.plan.backlog && c.plan.count);
    pl.body.append(h('p', { class: 'pl-note' }, 'Every project with a plan, per ' + { person: 'person', project: 'project', stage: 'stage' }[pl.rowsBy] + ' and month' + (actual ? ' (actual hours up to this month, then the forecast)' : '') + '. ',
      h('b', {}, 'Backlog projects are not included'), on.length ? ', except ' + on.map(plName).join(', ') + ' (switched on below).' : ': switch one on below to see what it would add.'));
    const t = h('table', { class: 'pl-t pl-heat' }), tb = h('tbody');
    t.append(h('thead', {}, h('tr', {}, h('th', { class: 'pl-rowh' }, { person: 'Person', project: 'Project', stage: 'Stage' }[pl.rowsBy]), pl.rowsBy === 'person' ? h('th', { class: 'pl-n' }, 'Capacity') : null,
      cols.map(m => h('th', { class: 'pl-m' + (m < now ? ' past' : '') + (m === now ? ' now' : '') }, PF.mLabel(m) + (m === now ? ' ★' : ''))))));
    const cell = (key, m, parts, cap, title) => {
      const v = parts.reduce((q, p) => q + p.h, 0), lv = cap ? PF.level(v, cap) : v ? 1 : 0, sel = pl.picked && pl.picked.key === key && pl.picked.m === m;
      return h('td', { class: 'pl-lc l' + lv + (sel ? ' sel' : ''), onclick: () => { pl.picked = { key, m, title: title + ' · ' + PF.mLabel(m), cap, parts }; plRender(); } },
        !v ? '–' : pl.showAs === 'p' && cap ? Math.round(v / cap * 100) + '%' : v);
    };
    if (!people.length) tb.append(h('tr', {}, h('td', { colspan: cols.length + 2, class: 'muted' }, 'No people yet: add them in Settings → Projects. ', h('button', { type: 'button', class: 'link', onclick: () => settingsDialog('portfolio') }, 'Open Settings → Projects'))));
    if (pl.rowsBy === 'person') {
      const total = cols.map(() => 0);
      for (const p of people) tb.append(h('tr', {}, h('th', { class: 'pl-rowh' }, h('span', { class: 'pl-role' }, plAvatar(p), h('span', {}, p.name), h('span', { class: 'muted small' }, PF.role(doc, p.role)?.name || ''))),
        h('td', { class: 'pl-n muted' }, p.capacity + ' h'),
        cols.map((m, k) => { const L = PF.load(doc, p.id, m, opts); total[k] += L.h; return cell(p.id, m, L.parts, p.capacity, p.name); })));
      if (people.length) { const cap = people.reduce((q, p) => q + p.capacity, 0);
        tb.append(h('tr', { class: 'pl-tot' }, h('th', { class: 'pl-rowh' }, 'Team'), h('td', { class: 'pl-n' }, cap + ' h'), total.map(v => h('td', { class: 'pl-num' }, pl.showAs === 'p' ? Math.round(v / cap * 100) + '%' : v)))); }
    } else {
      const byM = new Map(cols.map(m => [m, PF.parts(doc, m, opts)]));
      const keys = pl.rowsBy === 'project' ? PF.planned(doc).filter(c => PF.counted(c, null)).sort((a, b) => plName(a).localeCompare(plName(b))) : PF.STAGES.map((_, i) => i);
      for (const k of keys) {
        const name = pl.rowsBy === 'project' ? plName(k) : PF.STAGES[k].name, match = x => pl.rowsBy === 'project' ? x.card.id === k.id : x.stage === k;
        tb.append(h('tr', {}, h('th', { class: 'pl-rowh' }, pl.rowsBy === 'project' ? h('button', { type: 'button', class: 'link' + (k.plan.backlog ? ' pl-bl' : ''), title: 'Open its plan', onclick: () => { pl.cur = k.id; pl.picked = null; plRender(); } }, name)
          : h('span', {}, h('span', { class: 'pl-dot', style: 'background:' + PF.STAGES[k].color }), name)),
          cols.map(m => cell(pl.rowsBy + ':' + (k.id ?? k), m, byM.get(m).filter(match), null, name))));
      }
    }
    t.append(tb);
    pl.body.append(h('div', { class: 'pl-scroll' }, t));
    plPop();
    // The backlog: switch a project on to count it; open it to plan it.
    const bl = PF.projects(doc).filter(c => c.plan?.backlog);
    const none = PF.projects(doc).filter(c => !PF.plan(c));
    pl.body.append(h('div', { class: 'pl-backlog' }, h('div', { class: 'pl-blh' }, 'Backlog', h('span', { class: 'muted small' }, ' — not included above. Switch one on to add it; open it to plan it. A project goes to the backlog with Backlog at the top of its plan.')),
      bl.length ? bl.map(c => {
        const sp = PF.span(c.plan), tot = c.plan.stages.reduce((q, s) => q + Object.values(s.rows).reduce((w, r) => w + r.total, 0), 0);
        return h('div', { class: 'pl-blr' },
          h('input', { type: 'checkbox', class: 'switch', checked: !!c.plan.count, 'aria-label': 'Count ' + plName(c) + ' in the workload', onchange: e => plChange(d => { const p = M.card(d, c.id).plan; if (e.target.checked) p.count = true; else delete p.count; }) }),
          h('button', { type: 'button', class: 'link pl-bl', onclick: () => { pl.cur = c.id; plRender(); } }, plName(c)), h('span', { class: 'muted small' }, c.values[T.PID.code] || ''),
          h('span', { class: 'small' }, PF.cxOf(doc, c) ? 'Complexity ' + PF.cxOf(doc, c) : ''), h('span', { class: 'small muted' }, tot + ' h'),
          h('span', { class: 'small', title: 'Forecast start – end, from its plan' }, sp ? PF.mLabel(sp[0]) + ' – ' + PF.mLabel(sp[1]) : 'no months'));
      }) : h('div', { class: 'pl-blr muted small' }, 'No backlog projects.'),
      none.length ? h('div', { class: 'pl-blr muted small' }, 'No plan yet: ', none.map((c, k) => [k ? ', ' : '', h('button', { type: 'button', class: 'link', onclick: () => { pl.cur = c.id; plRender(); } }, plName(c))])) : null));
  }

  // ---------- Settings → Projects: roles, people and hour templates ----------
  let pfCx = 'Medium';
  function portfolioPage(main, redraw) {
    const pf = PF.get(doc), roles = PF.roles(doc), people = PF.people(doc);
    const edit = fn => { change(d => { PF.ensure(d); fn(d.portfolio, d); }); redraw(); if (pl) plRender(); };
    // People
    const pt = h('table', { class: 'pf-t' }, h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, 'Name'), h('th', {}, 'Role'), h('th', {}, 'Colour'), h('th', {}, 'Capacity'), h('th', {}, ''))));
    const ptb = h('tbody');
    people.forEach((p, k) => ptb.append(h('tr', {},
      h('td', {}, plAvatar(p)),
      h('td', {}, h('input', { value: p.name, 'aria-label': 'Name', placeholder: 'As written in Assigned', onchange: e => edit(f => { f.people[k].name = e.target.value.trim(); }) })),
      h('td', {}, h('select', { 'aria-label': 'Role', onchange: e => edit(f => { f.people[k].role = e.target.value; }) }, h('option', { value: '', selected: !p.role }, '—'), roles.map(r => h('option', { value: r.id, selected: p.role === r.id }, r.name)))),
      h('td', {}, h('input', { type: 'color', value: p.color, 'aria-label': 'Colour', onchange: e => edit(f => { f.people[k].color = e.target.value; }) })),
      h('td', {}, h('input', { type: 'number', min: 0, step: 1, class: 'pf-num', value: p.capacity, 'aria-label': 'Capacity, hours a month', onchange: e => edit(f => { f.people[k].capacity = Math.max(0, Math.round(+e.target.value || 0)); }) }), h('span', { class: 'muted small' }, ' h / month')),
      h('td', {}, h('button', { type: 'button', class: 'ib', title: 'Remove ' + (p.name || 'this person'), 'aria-label': 'Remove', onclick: () => edit(f => { f.people.splice(k, 1); }) }, '×')))));
    pt.append(ptb);
    // Names in Assigned and Project Leader that are not people yet.
    const known = new Set(people.map(p => p.name.trim().toLowerCase())), found = new Map();
    for (const c of doc.cards) for (const pid of ['todo-assigned', T.PID.leader]) for (const n of [].concat(c.values[pid] || [])) { const s = String(n).trim(); if (s && !known.has(s.toLowerCase())) found.set(s.toLowerCase(), s); }
    const addPerson = name => edit(f => { f.people.push({ id: PF.newId('p'), name, role: '', color: PF.PERSON_COLORS[f.people.length % PF.PERSON_COLORS.length], capacity: 140 }); });
    main.append(...sdTitle('Projects', 'Planning hours for the projects of this file (Plan and workload). The department manager keeps this list; everyone with the file uses it.'),
      h('h3', { class: 'pf-h' }, 'People'), pt,
      h('div', { class: 'inline' }, h('button', { type: 'button', onclick: () => addPerson('') }, '+ Add a person'),
        found.size ? h('button', { type: 'button', title: [...found.values()].join(', '), onclick: () => edit(f => { for (const n of found.values()) f.people.push({ id: PF.newId('p'), name: n, role: '', color: PF.PERSON_COLORS[f.people.length % PF.PERSON_COLORS.length], capacity: 140 }); }) },
          'Add ' + found.size + ' name' + (found.size === 1 ? '' : 's') + ' from Assigned and Project Leader') : null),
      h('p', { class: 'muted small' }, 'Names as they are written in Assigned and Project Leader. Capacity: the hours a month they can give to projects. The colour is used for them in the Plan.'));
    // Roles
    const rl = h('div', { class: 'pf-roles' }, roles.map((r, k) => h('span', { class: 'pf-role' },
      h('input', { value: r.name, 'aria-label': 'Role name', onchange: e => edit(f => { f.roles[k].name = e.target.value.trim() || f.roles[k].name; }) }),
      h('button', { type: 'button', class: 'ib', title: 'Remove this role', 'aria-label': 'Remove role', onclick: async () => {
        const used = people.some(p => p.role === r.id) || doc.cards.some(c => c.plan?.stages?.some(s => s.rows[r.id]));
        if (used && await choose('Remove the role “' + r.name + '”?', 'Its template hours go, people with it have no role, and the plans keep its rows until they are edited. Undo brings it back.', ['Remove']) !== 'Remove') return;
        edit(f => { f.roles.splice(k, 1); for (const p of f.people) if (p.role === r.id) p.role = ''; for (const c of PF.CX) delete f.templates[c]?.[r.id]; });
      } }, '×'))),
      h('button', { type: 'button', onclick: () => edit(f => { f.roles.push({ id: PF.newId('r'), name: 'New role' }); }) }, '+ Add a role'));
    main.append(h('h3', { class: 'pf-h' }, 'Roles'), rl, h('p', { class: 'muted small' }, 'The templates are per role; a plan names the person who fills each role.'));
    // Templates
    const tt = h('table', { class: 'pf-t pf-tpl' }, h('thead', {}, h('tr', {}, h('th', {}, 'Role'), PF.STAGES.map(s => h('th', { title: s.name }, h('span', { class: 'pl-dot', style: 'background:' + s.color }), s.short)), h('th', {}, 'Total'))));
    const ttb = h('tbody'), col = Array(PF.NS).fill(0);
    for (const r of roles) {
      const vals = PF.STAGES.map((_, i) => PF.tpl(doc, pfCx, r.id, i));
      vals.forEach((v, i) => { col[i] += v; });
      ttb.append(h('tr', {}, h('th', {}, r.name), vals.map((v, i) => h('td', {}, h('input', { type: 'number', min: 0, step: 1, class: 'pf-num', value: v || '', placeholder: '0', 'aria-label': r.name + ', ' + PF.STAGES[i].name,
        onchange: e => edit(f => { const a = f.templates[pfCx] ||= {}; a[r.id] ||= Array(PF.NS).fill(0); a[r.id][i] = Math.max(0, Math.round(+e.target.value || 0)); }) }))),
        h('td', { class: 'pl-num' }, h('b', {}, PF.sum(vals)))));
    }
    ttb.append(h('tr', { class: 'pl-tot' }, h('th', {}, 'Total'), col.map(v => h('td', { class: 'pl-num' }, v)), h('td', { class: 'pl-num' }, h('b', {}, PF.sum(col)))));
    tt.append(ttb);
    main.append(h('h3', { class: 'pf-h' }, 'Hour templates'),
      h('div', { class: 'inline' }, h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Complexity' }, PF.CX.map(c => h('button', { type: 'button', role: 'radio', class: pfCx === c ? 'on' : '', 'aria-checked': String(pfCx === c), onclick: () => { pfCx = c; redraw(); } }, c))),
        h('span', { class: 'muted small' }, 'Hours per role and stage for a project of this Complexity. A plan starts from them; the Plan shows them next to the forecast.')),
      tt);
    if (!pf) main.append(h('p', { class: 'muted small' }, 'Nothing is kept in the file until you change something here.'));
  }

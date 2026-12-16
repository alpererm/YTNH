'use strict';
// Portfolio planning: hours per stage, role and month for the projects of a board file, and the workload they
// add up to. Kept in the file:
//   doc.portfolio = { roles: [{ id, name }], people: [{ id, name, role, color, capacity }],
//                     templates: { Low|Medium|High: { roleId: [hours per stage] } } }   (Settings → Projects)
//   card.plan (on a project card) = { backlog?: true, count?: true,
//     stages: [ { a: 'YYYY-MM', b: 'YYYY-MM', rows: { roleId: { who, total, v: [hours per month], act: [actual or null] } } } ] }
// A stage without months has no a / b. A row's v and act run from a to b. The template is read when shown, so
// a changed template shows at once; the forecast (total, v) is the project's own. The project's Complexity is
// a project field (proj-complexity) on the card, chosen by hand for now. Months are numbered year * 12 + month
// (0-based) in the code and written as 'YYYY-MM' in the file.
const BoardPortfolio = (() => {
  const STAGES = [
    { name: 'Business Case', short: 'BC', color: '#cdbde6' },
    { name: 'PDR & Concept', short: 'PDR', color: '#b5cde6' },
    { name: 'Basic Engineering', short: 'Basic', color: '#a9d9cf' },
    { name: 'Detail Engineering', short: 'Detail', color: '#b9dfa9' },
    { name: 'Execution', short: 'Exec', color: '#f3dc8f' },
    { name: 'Commissioning & Handover', short: 'Comm.', color: '#f2c3a0' },
    { name: 'Close out & Administration', short: 'Close', color: '#d3d7de' }
  ];
  const NS = STAGES.length;
  const CX = ['Low', 'Medium', 'High'];
  const CX_ID = 'proj-complexity';
  // A new plan places its stages one after another, this many months each.
  const DURATION = [1, 2, 3, 4, 6, 2, 1];
  const DEFAULT_ROLES = ['Project leader', 'Process', 'Mechanical', 'Electrical', 'Automation', 'Civil'];
  const PERSON_COLORS = ['#4f7cac', '#3f8f6e', '#b0703c', '#8a5aa8', '#c0505f', '#6b7a88', '#2f8f9d', '#a8842c', '#5c6bc0', '#d0743c'];

  const record = o => o !== null && typeof o === 'object' && !Array.isArray(o);
  const num = (x, d = 0) => Number.isFinite(+x) && x !== null && x !== '' ? Math.max(0, Math.round(+x)) : d;
  const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mIdx = s => { const m = /^(\d{4})-(\d{2})$/.exec(s || ''); return m && +m[2] >= 1 && +m[2] <= 12 ? +m[1] * 12 + +m[2] - 1 : null; };
  const mKey = i => Math.floor(i / 12) + '-' + String(i % 12 + 1).padStart(2, '0');
  const mLabel = i => MN[i % 12] + ' ' + String(Math.floor(i / 12)).slice(2);
  const thisMonth = (d = new Date()) => d.getFullYear() * 12 + d.getMonth();
  const sum = a => (a || []).reduce((q, w) => q + (+w || 0), 0);
  let seq = 0;
  const newId = p => p + Date.now().toString(36) + (seq++).toString(36);

  // ---- the file's settings ----
  function blank() {
    return { roles: DEFAULT_ROLES.map((name, i) => ({ id: 'r' + (i + 1), name })), people: [], templates: Object.fromEntries(CX.map(c => [c, {}])) };
  }
  const get = doc => record(doc.portfolio) ? doc.portfolio : null;
  // The settings, made when missing (only inside a change).
  function ensure(doc) { if (!get(doc)) doc.portfolio = blank(); return doc.portfolio; }
  const roles = doc => get(doc)?.roles || blank().roles;
  const people = doc => get(doc)?.people || [];
  const person = (doc, id) => people(doc).find(p => p.id === id) || null;
  const role = (doc, id) => roles(doc).find(r => r.id === id) || null;
  const tpl = (doc, cx, roleId, i) => num(get(doc)?.templates?.[cx]?.[roleId]?.[i]);
  const cxOf = (doc, c) => CX.includes(c?.values?.[CX_ID]) ? c.values[CX_ID] : '';
  // The person a role is filled by when the plan names nobody: the first one with that role.
  const defaultWho = (doc, roleId) => people(doc).find(p => p.role === roleId)?.id || '';

  // Called by validate: keeps what is well formed, drops the rest.
  function clean(doc) {
    if (doc.portfolio !== undefined) {
      const pf = record(doc.portfolio) ? doc.portfolio : blank();
      const rs = Array.isArray(pf.roles) ? pf.roles.filter(r => record(r) && typeof r.id === 'string' && r.id).map(r => ({ id: r.id, name: String(r.name ?? '') })) : blank().roles;
      const rids = new Set(rs.map(r => r.id));
      const ps = Array.isArray(pf.people) ? pf.people.filter(p => record(p) && typeof p.id === 'string' && p.id).map(p => ({ id: p.id, name: String(p.name ?? ''), role: rids.has(p.role) ? p.role : '',
        color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color : PERSON_COLORS[0], capacity: num(p.capacity, 140) })) : [];
      const t = {};
      for (const c of CX) {
        t[c] = {};
        const src = record(pf.templates?.[c]) ? pf.templates[c] : {};
        for (const [rid, a] of Object.entries(src)) if (rids.has(rid) && Array.isArray(a)) t[c][rid] = Array.from({ length: NS }, (_, i) => num(a[i]));
      }
      doc.portfolio = { roles: rs, people: ps, templates: t };
    }
    for (const c of doc.cards) {
      if (c.plan === undefined) continue;
      if (c.kind !== 'project' || !record(c.plan) || !Array.isArray(c.plan.stages)) { delete c.plan; continue; }
      const out = { stages: [] };
      if (c.plan.backlog === true) out.backlog = true;
      if (c.plan.count === true) out.count = true;
      for (let i = 0; i < NS; i++) {
        const s = record(c.plan.stages[i]) ? c.plan.stages[i] : {};
        let a = mIdx(s.a), b = mIdx(s.b);
        if (a === null || b === null || b < a || b - a > 240) a = b = null;
        const n = a === null ? 0 : b - a + 1, rows = {};
        if (record(s.rows)) for (const [rid, r] of Object.entries(s.rows)) {
          if (!record(r)) continue;
          rows[rid] = { who: typeof r.who === 'string' ? r.who : '', total: num(r.total),
            v: Array.from({ length: n }, (_, k) => num(r.v?.[k])), act: Array.from({ length: n }, (_, k) => r.act?.[k] == null ? null : num(r.act[k])) };
        }
        out.stages.push(a === null ? { rows } : { a: mKey(a), b: mKey(b), rows });
      }
      c.plan = out;
    }
  }

  // ---- a project's plan ----
  const plan = c => record(c?.plan) && Array.isArray(c.plan.stages) ? c.plan : null;
  const range = s => { const a = mIdx(s?.a), b = mIdx(s?.b); return a === null || b === null ? null : [a, b]; };
  // A row as stored, or an empty one (not stored until something is typed).
  function rowOf(doc, s, roleId) {
    const r = s.rows[roleId];
    if (r) return r;
    const rg = range(s), n = rg ? rg[1] - rg[0] + 1 : 0;
    return { who: defaultWho(doc, roleId), total: 0, v: Array(n).fill(0), act: Array(n).fill(null), virtual: true };
  }
  function rowFor(doc, s, roleId) {
    if (!s.rows[roleId]) { const r = rowOf(doc, s, roleId); delete r.virtual; s.rows[roleId] = r; }
    return s.rows[roleId];
  }
  // Hours shared out by weights (largest remainders, whole hours).
  function distribute(h, w) {
    h = Math.max(0, Math.round(h));
    if (!w.length) return [];
    const sw = sum(w), ww = sw > 0 ? w.map(x => (+x || 0) / sw) : w.map(() => 1 / w.length);
    const raw = ww.map(x => h * x), out = raw.map(Math.floor);
    let left = h - sum(out);
    raw.map((x, k) => [x - Math.floor(x), k]).sort((p, q) => q[0] - p[0] || p[1] - q[1]).forEach(([, k]) => { if (left > 0) { out[k]++; left--; } });
    return out;
  }
  // A new plan from the complexity's template: stages one after another from `start`, each role's template
  // hours spread evenly over its stage.
  function newPlan(doc, c, start) {
    const cx = cxOf(doc, c) || 'Medium', stages = [];
    let m = start;
    for (let i = 0; i < NS; i++) {
      const a = m, b = m + DURATION[i] - 1, rows = {};
      for (const r of roles(doc)) {
        const t = tpl(doc, cx, r.id, i);
        if (t) rows[r.id] = { who: defaultWho(doc, r.id), total: t, v: distribute(t, Array(b - a + 1).fill(1)), act: Array(b - a + 1).fill(null) };
      }
      stages.push({ a: mKey(a), b: mKey(b), rows });
      m = b + 1;
    }
    c.plan = { stages };
    return c.plan;
  }
  // A new forecast total: spread over the stage's months keeping their shape (evenly when all are empty).
  function setTotal(doc, s, roleId, n) {
    const r = rowFor(doc, s, roleId);
    r.total = num(n);
    if (r.v.length) r.v = distribute(r.total, sum(r.v) ? r.v : r.v.map(() => 1));
  }
  function setMonth(doc, s, roleId, k, n, actual) {
    const r = rowFor(doc, s, roleId);
    if (k < 0 || k >= r.v.length) return;
    if (actual) r.act[k] = n === null ? null : num(n); else r.v[k] = num(n);
  }
  // New months for a stage. Months that stay keep their hours; hours in months that drop out go evenly into
  // the months that stay (or all, if none stays); new months start empty. A stage without months gets them.
  function setRange(doc, s, na, nb) {
    if (nb < na) [na, nb] = [nb, na];
    const old = range(s), n = nb - na + 1;
    for (const r of Object.values(s.rows)) {
      const v = Array(n).fill(0), act = Array(n).fill(null);
      let dropped = 0;
      if (old) r.v.forEach((w, k) => { const m = old[0] + k; if (m >= na && m <= nb) { v[m - na] = w; act[m - na] = r.act[k] ?? null; } else dropped += w; });
      if (!old && r.total) dropped = r.total;
      if (dropped) {
        const kept = v.map((_, k) => old && na + k >= old[0] && na + k <= old[1] ? 1 : 0);
        distribute(dropped, kept.some(Boolean) ? kept : v.map(() => 1)).forEach((w, k) => { v[k] += w; });
      }
      r.v = v; r.act = act;
    }
    s.a = mKey(na); s.b = mKey(nb);
  }
  // The first and last month of a plan (null: no stage has months).
  function span(p) {
    const rs = (p?.stages || []).map(range).filter(Boolean);
    return rs.length ? [Math.min(...rs.map(r => r[0])), Math.max(...rs.map(r => r[1]))] : null;
  }
  // The hours of a row in month index k: the actual (when asked for and typed, up to now) or the forecast.
  const hoursAt = (r, k, m, actual, now) => actual && m <= now && r.act[k] != null ? r.act[k] : r.v[k] || 0;

  // ---- the workload ----
  const projects = doc => doc.cards.filter(c => c.kind === 'project');
  const planned = doc => projects(doc).filter(c => plan(c));
  // Backlog projects count only when switched on, or while their plan is open (`open`).
  const counted = (c, open) => !c.plan?.backlog || c.plan.count === true || (open && c.id === open.id);
  // One person's hours in month m across the counted projects: { h, parts: [{ card, stage, role, h }] }.
  function load(doc, personId, m, { actual = false, now = thisMonth(), open = null } = {}) {
    const out = { h: 0, parts: [] };
    for (const c of planned(doc)) {
      if (!counted(c, open)) continue;
      c.plan.stages.forEach((s, i) => {
        const rg = range(s);
        if (!rg || m < rg[0] || m > rg[1]) return;
        for (const r of roles(doc)) {
          const row = s.rows[r.id];
          if (!row || (row.who || defaultWho(doc, r.id)) !== personId) continue;
          const h = hoursAt(row, m - rg[0], m, actual, now);
          if (h) { out.h += h; out.parts.push({ card: c, stage: i, role: r.id, h }); }
        }
      });
    }
    return out;
  }
  // Every counted part in month m (for the workload by project or stage), with the person it is for.
  function parts(doc, m, opts = {}) {
    const out = [];
    for (const p of people(doc)) for (const x of load(doc, p.id, m, opts).parts) out.push({ ...x, person: p.id });
    return out;
  }
  // The share of capacity, for the colours: 0 none, 1 under half, 2 under 85 %, 3 up to full, 4 over.
  const level = (h, cap) => !h ? 0 : !cap ? 4 : h / cap < 0.5 ? 1 : h / cap < 0.85 ? 2 : h / cap <= 1 ? 3 : 4;

  return { STAGES, NS, CX, CX_ID, DEFAULT_ROLES, PERSON_COLORS, mIdx, mKey, mLabel, thisMonth, sum, newId, blank, get, ensure, roles, people, person, role, tpl, cxOf,
    defaultWho, clean, plan, range, rowOf, rowFor, distribute, newPlan, setTotal, setMonth, setRange, span, hoursAt, projects, planned, counted, load, parts, level };
})();
if (typeof module !== 'undefined') module.exports = BoardPortfolio;

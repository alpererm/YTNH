'use strict';
// Board UI, part 2 of 6 (draw): Drawing the board: cards, headers, boxes, arrows and their text, zoom.
// The parts share one set of top-level names and load in order (see index.html); they used to be one file.
  // ---------- board rendering ----------
  // renderBoard() recomputes the layout and arrows; paint() draws the elements. Large boards only paint
  // what is in (or near) the visible part of the board, and paint again while scrolling.
  let arrowsLayer = null;
  const culling = () => !!doc && (M.boardCards(doc).length > 400 || (layout && layout.boxes.size > 600));
  function viewRect() {
    const m = 600 / zoom;
    return { x0: (scroller.scrollLeft - 24) / zoom - m, y0: (scroller.scrollTop - 24) / zoom - m,
      x1: (scroller.scrollLeft + scroller.clientWidth) / zoom + m, y1: (scroller.scrollTop + scroller.clientHeight) / zoom + m };
  }
  function renderBoard() {
    const v = view();
    layout = L.compute(doc, v);
    calcResult = Q.propagate(Q.withoutHidden(doc, v), v.calc); // #177: hidden cards are left out
    arrowsLayer = renderArrows(v);
    paint();
  }
  let paintFrame = 0;
  scroller.addEventListener('scroll', () => {
    applyFreeze();
    if (!culling() || drag) return;
    cancelAnimationFrame(paintFrame);
    paintFrame = requestAnimationFrame(paint);
  });

  const totalName = v => v.total === M.COUNT ? 'Number of cards' : 'Total ' + (M.prop(doc, v.total)?.name || '');
  // A column's limit (a view setting): shows "cards / limit", in red when there are more cards.
  const limitKey = (prop, key) => prop.id + '\u0001' + key;
  function columnCount(key) { return layout.visible.filter(c => Q.cardKeys(layout.xp, c, layout.xKeys).includes(key)).length; }
  function limitBadge(v, prop, key) {
    const max = v.limits?.[limitKey(prop, key)];
    if (!max) return null;
    const n = columnCount(key);
    return h('span', { class: 'limit' + (n > max ? ' over' : ''), title: n + ' cards, limit ' + max + (n > max ? ': too many' : '') }, n + '/' + max);
  }
  async function setLimit(prop, key) {
    const cur = view().limits?.[limitKey(prop, key)];
    const raw = await ask('Most cards in “' + Q.label(prop, key) + '” (empty: no limit)', cur ? String(cur) : '');
    if (raw === null) return;
    const n = parseInt(raw, 10);
    setView(x => {
      const lim = { ...(x.limits || {}) };
      if (n > 0) lim[limitKey(prop, key)] = n; else delete lim[limitKey(prop, key)];
      if (Object.keys(lim).length) x.limits = lim; else delete x.limits;
    });
  }

  function paint() {
    const v = view();
    const fs = L.fonts(v);
    for (const [k, n] of Object.entries(fs)) canvas.style.setProperty('--fs-' + k, n + 'px');
    canvas.style.setProperty('--title-lines', layout.titleLines || 2);
    // #142: grid lines; a chosen colour is adjusted to the theme's background so it stays visible.
    const gl = L.gridLines(v);
    canvas.style.setProperty('--gw', gl.width + 'px');
    canvas.style.setProperty('--gs', gl.style);
    if (gl.color) canvas.style.setProperty('--gc', Q.legibleColor(gl.color, themeBg(), L.LINE_CONTRAST)); else canvas.style.removeProperty('--gc');
    const { G } = L, { xp, yp } = layout;
    const cull = culling(), vp = cull ? viewRect() : null;
    const seen = r => !cull || (r.x < vp.x1 && r.x + r.w > vp.x0 && r.y < vp.y1 && r.y + r.h > vp.y0);
    // #152: frozen headers stay at the top (columns) or the left (rows) while the board scrolls, so they
    // are drawn whatever part of the board is in view.
    const fz = { x: !!v.freeze?.x, y: !!v.freeze?.y };
    const seenX = r => !cull || (r.x < vp.x1 && r.x + r.w > vp.x0), seenY = r => !cull || (r.y < vp.y1 && r.y + r.h > vp.y0);
    const fx = fz.x ? ' frz-x' : '', fy = fz.y ? ' frz-y' : '';
    const colorProp = M.prop(doc, v.color);
    const totals = Q.totals(doc, v, layout.visible);
    const frag = document.createDocumentFragment();
    const fmt = Q.formatNumber;

    // Header sizes (#83) and text directions (#84) come from the view.
    const hd = layout.hdr, rot = textDirections(v);
    const resizer = (key, r, dir) => { const el = h('div', { class: 'hresize ' + dir, 'data-hdr': key, title: 'Drag to resize' }); place(el, r); return el; };
    if (xp) {
      if (hd.colAxisH) {
        const ax = h('div', { class: 'axis axis-x' + fx + (rot.xName === 'v' ? ' vert' : ''), title: 'Edit property “' + xp.name + '” (right-click for more)', 'data-prop': xp.id, 'data-rot': 'xName' }, h('span', {}, xp.name));
        place(ax, { x: layout.left, y: 0, w: layout.width - layout.left, h: hd.colAxisH });
        frag.append(ax);
      }
      const today = Q.todayKey(xp);
      for (const col of layout.cols) {
        if (col.folded) {
          const name = Q.label(xp, col.key), strip = h('button', { class: 'foldcol' + fx, 'data-act': 'unfold', 'data-key': col.key, title: name + ': no cards. Click to open it, or drop a card here.', 'aria-label': 'Open the empty column ' + name }, h('span', {}, name));
          strip.style.paddingTop = hd.colHeadH + 10 + 'px'; // its name starts below the line under the heads
          place(strip, { x: col.x, y: hd.colAxisH, w: col.w, h: layout.height - hd.colAxisH });
          frag.append(strip);
          continue;
        }
        if (!hd.colHeadH || !(fz.x ? seenX(col) : seen({ x: col.x, y: 0, w: col.w, h: 1 }))) continue;
        const el = h('div', { class: 'colhead' + fx + ((xp.type === 'text' || xp.type === 'tags') && col.key !== Q.EMPTY ? ' draggable' : '') + (col.key === Q.EMPTY ? ' empty-key' : '') + (col.key === today ? ' today' : '') + (rot.xValues === 'v' ? ' vert' : ''), 'data-axis': 'x', 'data-key': col.key },
          h('span', { class: 'lbl', title: Q.label(xp, col.key) }, Q.label(xp, col.key)),
          L.folding.open && col.count ? h('span', { class: 'colcount' }, '· ' + col.count) : null,
          col.empty ? h('button', { class: 'foldbtn', 'data-act': 'fold', 'data-key': col.key, title: 'Fold this empty column', 'aria-label': 'Fold the empty column ' + Q.label(xp, col.key) }, '›‹') : null,
          totals && totals.cols[col.key] !== undefined ? h('span', { class: 'total', title: totalName(v) }, fmt(totals.cols[col.key])) : null,
          limitBadge(v, xp, col.key));
        place(el, { x: col.x, y: hd.colAxisH, w: col.w, h: hd.colHeadH });
        frag.append(el);
      }
      if (hd.colAxisH) frag.append(resizer('colAxisH', { x: layout.left, y: hd.colAxisH - 3, w: layout.width - layout.left, h: 6 }, 'ns' + fx));
      if (hd.colHeadH) frag.append(resizer('colHeadH', { x: layout.left, y: hd.colAxisH + hd.colHeadH - 3, w: layout.width - layout.left, h: 6 }, 'ns' + fx));
    }
    if (yp) {
      if (hd.rowAxisW) {
        const ax = h('div', { class: 'axis axis-y' + fy + (rot.yName === 'v' ? ' vert' : ''), title: 'Edit property “' + yp.name + '” (right-click for more)', 'data-prop': yp.id, 'data-rot': 'yName' }, h('span', {}, yp.name));
        place(ax, { x: 0, y: layout.top, w: hd.rowAxisW, h: layout.height - layout.top });
        frag.append(ax);
      }
      const today = Q.todayKey(yp);
      for (const row of layout.rows) {
        if (row.folded) {
          const name = Q.label(yp, row.key), strip = h('button', { class: 'foldcol foldrow', 'data-act': 'unfold', 'data-axis': 'y', 'data-key': row.key, title: name + ': no cards. Click to open it, or drop a card here.', 'aria-label': 'Open the empty row ' + name }, h('span', {}, name));
          place(strip, { x: hd.rowAxisW, y: row.y, w: layout.width - hd.rowAxisW, h: row.h });
          frag.append(strip);
          continue;
        }
        if (!hd.rowHeadW || !(fz.y ? seenY(row) : seen({ x: 0, y: row.y, w: 1, h: row.h }))) continue;
        const el = h('div', { class: 'rowhead' + fy + ((yp.type === 'text' || yp.type === 'tags') && row.key !== Q.EMPTY ? ' draggable' : '') + (row.key === Q.EMPTY ? ' empty-key' : '') + (row.key === today ? ' today' : '') + (rot.yValues === 'v' ? ' vert' : ''), 'data-axis': 'y', 'data-key': row.key },
          h('span', { class: 'lbl', title: Q.label(yp, row.key) }, Q.label(yp, row.key)),
          totals && totals.rows[row.key] !== undefined ? h('span', { class: 'total' }, fmt(totals.rows[row.key])) : null,
          row.empty ? h('button', { class: 'foldbtn', 'data-act': 'fold', 'data-axis': 'y', 'data-key': row.key, title: 'Fold this empty row', 'aria-label': 'Fold the empty row ' + Q.label(yp, row.key) }, '›‹') : null);
        place(el, { x: hd.rowAxisW, y: row.y, w: hd.rowHeadW, h: row.h });
        frag.append(el);
      }
      if (hd.rowAxisW) frag.append(resizer('rowAxisW', { x: hd.rowAxisW - 3, y: layout.top, w: 6, h: layout.height - layout.top }, 'ew' + fy));
      if (hd.rowHeadW) frag.append(resizer('rowHeadW', { x: hd.rowAxisW + hd.rowHeadW - 3, y: layout.top, w: 6, h: layout.height - layout.top }, 'ew' + fy));
    }
    // #155: where values are hidden, a marker sits on the line between the headers; a click lists them.
    const mark = (axis, gap, list, r) => {
      const el = h('button', { class: 'hidden-mark ' + axis + (axis === 'x' ? fx : fy), 'data-act': 'unhide', 'data-axis': axis, 'data-gap': gap,
        title: list.length + ' hidden: ' + list.map(k => Q.label(axis === 'x' ? xp : yp, k)).join(', ') + ' (click to show)', 'aria-label': 'Show hidden ' + (axis === 'x' ? 'columns' : 'rows') }, String(list.length));
      place(el, r);
      frag.append(el);
    };
    if (xp && hd.colHeadH + hd.colAxisH) for (const [g, list] of hiddenGaps('x')) {
      const at = g < layout.cols.length ? layout.cols[g].x : layout.cols[g - 1].x + layout.cols[g - 1].w;
      const y = hd.colHeadH ? hd.colAxisH : 0, hh = hd.colHeadH || hd.colAxisH;
      mark('x', g, list, { x: at - 8, y: y + hh / 2 - 9, w: 16, h: 18 });
    }
    if (yp && hd.rowHeadW + hd.rowAxisW) for (const [g, list] of hiddenGaps('y')) {
      const at = g < layout.rows.length ? layout.rows[g].y : layout.rows[g - 1].y + layout.rows[g - 1].h;
      const x = hd.rowHeadW ? hd.rowAxisW : 0, ww = hd.rowHeadW || hd.rowAxisW;
      mark('y', g, list, { x: x + ww / 2 - 9, y: at - 8, w: 18, h: 16 });
    }
    if (xp && yp) {
      const c = h('div', { class: 'corner' + fx + fy }, h('button', { title: 'Swap columns and rows (Ctrl/⌘ \\)', 'data-act': 'swap' }, '⇄'));
      place(c, { x: 0, y: 0, w: layout.left, h: layout.top });
      frag.append(c);
    }
    const firstCol = layout.cols[0]?.key, firstRow = layout.rows[0]?.key;
    for (const b of layout.boxes.values()) {
      if (!seen(b)) continue;
      const el = h('div', { class: 'box' + (b.xk === firstCol ? ' first-col' : '') + (b.yk === firstRow ? ' first-row' : ''), 'data-box': b.key });
      if (totals && totals.boxes[b.key] !== undefined && (xp && yp) && b.badge) {
        // In the corner no card covers; it sits above the cards so it is never hidden.
        const bd = b.badge, t = h('span', { class: 'total box-total' }, fmt(totals.boxes[b.key]));
        Object.assign(t.style, bd.align === 'right' ? { right: px(b.w - bd.x - bd.w), left: 'auto' } : { left: px(bd.x), right: 'auto' }, { top: px(bd.y), bottom: 'auto' });
        el.append(t);
      }
      place(el, b);
      frag.append(el);
    }
    // #137: a card's tooltip: its title and every property with a value, one "Name: value" per line.
    const title = doc.properties[0];
    // #158: a value list with several values is never stretched.
    const stretchable = (prop, keys, a, b) => prop && !prop.multi && (M.rangeTypes.includes(prop.type) || prop.type === 'tags') && keys[a] !== Q.EMPTY && keys[b] !== Q.EMPTY;
    const reached = traced();
    // #87: a selected arrow outlines the two cards it joins.
    const arrowEnds = new Set(doc.connections.filter(k => arrowSel.has(k.id)).flatMap(k => [k.from, k.to]));
    const hits = searchHits();
    const inside = T.progressAll(doc); // what the cards hold (count and progress)
    // A project card's mark (▣) before its title, with its stage and status in the tooltip.
    const projectMark = c => {
      if (!T.isProject(c)) return null;
      const bits = [c.values[T.PID.code], c.values[T.PID.stage], c.values[T.PID.pstatus]].filter(x => !M.isEmpty(x));
      return h('span', { class: 'proj-mark', title: 'Project' + (bits.length ? ' · ' + bits.join(' · ') : '') }, '▣');
    };
    // A todo's marker, drawn as YTNH draws it: a circle (filled with a check when Done, a cross when Cancelled,
    // a dash when On hold, clock hands when Waiting for); a diamond for a Milestone, a ringed circle for a
    // Target (their status shown in a small badge). Clicking it ticks the todo Done, or back.
    // On a coloured card, a marker whose own colour hardly stands out from the fill (contrast under 4.5:1, as it is small and thin) is drawn
    // in the card's text colour instead; its shape still tells the status. Dark cards already draw it light.
    const MARK_VAR = { Done: '--st-done', 'Waiting for': '--st-wait', 'On hold': '--st-hold', Cancelled: '--st-cancel', project: '--accent' };
    const markInk = (c, color) => {
      if (!color || isDark(color) || !/^#[0-9a-f]{6}$/i.test(color)) return '';
      const theme = document.documentElement.dataset.theme || '';
      if (markInk.theme !== theme) { markInk.theme = theme; markInk.css = getComputedStyle(document.documentElement); markInk.cache = new Map(); }
      const name = T.isProject(c) ? MARK_VAR.project : T.isTodo(c) ? MARK_VAR[T.statusOf(c)] || '--st-open' : null;
      if (!name) return '';
      const mark = markInk.css.getPropertyValue(name).trim();
      const key = mark + color;
      if (!markInk.cache.has(key)) markInk.cache.set(key, /^#[0-9a-f]{6}$/i.test(mark) && Q.contrast(mark, color) < 4.5);
      return markInk.cache.get(key) ? ' mark-ink' : '';
    };
    const todoMark = c => {
      if (!T.isTodo(c)) return null;
      const st = T.statusOf(c), kind = c.values[T.ID.target] ? 'Target' : c.values[T.ID.milestone] ? 'Milestone' : 'Task';
      const el = h('span', { class: 'todo-mark', 'data-toggle': c.id, 'data-status': st, 'data-kind': kind, role: 'checkbox', 'aria-checked': String(st === 'Done'),
        title: (kind === 'Todo' ? '' : (M.prop(doc, T.ID[kind.toLowerCase()])?.name || kind) + ' · ') + st + ' — click to mark ' + (st === 'Done' ? 'not done' : 'done') });
      el.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + T.markerSVG(kind, st) + '</svg>';
      return el;
    };
    // Bottom left: YTNH's icons for Scheduled (calendar), repeating (repeat arrows) and Due (flag; red when late).
    const todoIcons = (c, late) => {
      if (!T.isTodo(c)) return null;
      const sched = M.isEmpty(c.values[T.ID.scheduled]) ? null : c.values[T.ID.scheduled], due = M.isEmpty(c.values[T.ID.due]) ? null : c.values[T.ID.due], rep = T.repeats(c);
      if (!sched && !due && !rep) return null;
      const one = (id, d) => Q.label({ ...M.prop(doc, id), bin: 'day' }, d);
      const date = (id, v) => Array.isArray(v) ? v.map(d => one(id, d)).join(', ') : one(id, M.startOf(v)) + (M.isRange(v) ? ' – ' + one(id, v.to) : '');
      const icon = (name, tip, cls = '') => { const el = h('span', { class: 'ti ' + name + cls, title: tip }); el.innerHTML = T.ICONS[name]; return el; };
      const dueProp = M.prop(doc, T.ID.due);
      return h('span', { class: 'todo-icons' },
        sched ? icon('calendar', 'Scheduled: ' + date(T.ID.scheduled, sched)) : null,
        rep ? icon('repeat', 'Repeats: ' + T.describe(c.recurrence) + (sched ? ' · next ' + date(T.ID.scheduled, sched) : '')) : null,
        due ? icon('flag', (dueProp?.name || 'Due') + ': ' + date(T.ID.due, due) + (late.includes(dueProp) ? ' · late' : ''), late.includes(dueProp) ? ' late' : '') : null);
    };
    // What a card holds: "12 ›" (click to open), and how many of its todos are done, with a thin bar.
    const insideBadge = c => {
      const r = inside.get(c.id);
      if (!r || !r.cards) return null;
      const pct = r.todos ? Math.round(100 * r.done / r.todos) : null;
      return h('span', { class: 'kids', 'data-enter': c.id, title: r.cards + ' card' + (r.cards > 1 ? 's' : '') + ' inside' + (r.todos ? ' · ' + r.done + ' of ' + r.todos + ' tasks done' : '') + ' — click to open (' + (isMac ? '⌘↓' : 'Ctrl+↓') + ')' },
        r.todos ? h('span', { class: 'prog' }, r.done + '/' + r.todos) : null,
        h('span', { class: 'n' }, r.cards + ' ›'),
        pct !== null ? h('span', { class: 'bar' }, h('i', { style: 'width:' + pct + '%' })) : null);
    };
    // #182: a card linked onto another board shows ⇄ there and on its own board (the original), with where.
    const linkMark = c => {
      const also = (c.also || []).filter(x => x !== M.boardKey(c.parent));
      if (!also.length) return null;
      const name = b => b ? cardTitle(b).replace(/\s+/g, ' ') : 'Main board';
      const here = M.boardKey(doc.board), home = M.boardKey(c.parent) === here;
      const tip = home ? 'Linked into: ' + also.map(name).join(', ')
        : 'Linked card: it lives in ' + name(c.parent || '') + (also.length > 1 ? ' and is also linked into ' + also.filter(b => b !== here).map(name).join(', ') : '');
      return h('span', { class: 'link-mark' + (home ? ' home' : ''), title: tip + '. Editing it here edits it everywhere.' }, '⇄');
    };
    const calcBadge = id => {
      if (!calcResult || !calcResult.connected.has(id)) return null;
      const n = calcResult.values.get(id), sign = { max: '↗', sum: 'Σ', min: '↘' }[v.calc.mode];
      const fl = calcResult.float?.get(id);
      const text = Number.isFinite(n) ? sign + ' ' + Q.formatNumber(n) + (fl > 1e-9 ? ' · float ' + Q.formatNumber(fl) : '') : '∞ cycle';
      return h('span', { class: 'calc' + (calcResult.critical?.has(id) ? ' crit' : ''), title: 'Calculated along ' + (M.arrowType(doc, v.calc.arrows)?.name || '') + ' arrows' }, text);
    };
    // Frames around the boxes of stretched cards shown once (behind the cards).
    for (const f of layout.frames || []) {
      if (!seen(f)) continue;
      const fc = L.cardColor(doc, v, M.card(doc, f.card)); // #181: the card's own colouring, if any
      const el = h('div', { class: 'frame' + (selected.has(f.card) ? ' selected' : ''), 'data-frame': f.card },
        h('span', { class: 'frame-tab', title: cardTitle(f.card) + ': covers these boxes (click to select it)', 'data-select': f.card }, cardTitle(f.card)));
      if (fc) el.style.setProperty('--fc', fc);
      place(el, f);
      frag.append(el);
    }
    // Every piece of a card is drawn: usually one, more for linked copies.
    const byId = new Map(layout.visible.map(c => [c.id, c]));
    const pieces = [...layout.cards];
    for (const [piece, r] of pieces) {
      const c = byId.get(r.card);
      if (!c || !seen(r)) continue;
      const s = r.span, spanning = s.x0 !== s.x1 || s.y0 !== s.y1;
      const color = L.cardColor(doc, v, c); // #181: the card's own "Colour by" wins over the board's
      // Edge handles stretch a card across columns (left/right) and rows (top/bottom).
      const handles = [];
      if (stretchable(xp, layout.xKeys, s.x0, s.x1)) handles.push('l', 'r');
      if (stretchable(yp, layout.yKeys, s.y0, s.y1)) handles.push('t', 'b');
      const late = Q.lateBy(doc, c);
      // #150: what this card shows (the board's choices with the card's own on top).
      const show = L.cardShow(doc, v, c), notesShown = show.notes && !!c.notes.trim();
      // #174: a card that shows nothing but its notes gives them the whole card (no dividing line).
      const notesOnly = notesShown && !show.title && !show.labels.length && !c.image;
      const notesCut = notesShown && (notesOnly ? L.noteLines(v, c, true, r.w) * Math.round(1.45 * L.fonts(v).notes) > r.h - 16 - (v.calc ? 18 : 0) + 1
        : show.size !== 'all' && L.noteLines(v, c, true, r.w) > L.NOTE_LINES);
      const content = [
        c.image ? h('img', { class: 'thumb', src: c.image, alt: '', draggable: false, title: '', 'data-hover': 'image' }) : null, // #163: hover shows it larger
        // #159: the title and the values sit in the middle of the card (above the notes); the title is
        // centred across, and so are the values when the property names are hidden.
        h('div', { class: 'card-body' + (show.names ? '' : ' no-names') },
          show.title ? h('div', { class: 'title' }, todoMark(c) || projectMark(c), c.values[title.id] || h('span', { class: 'muted' }, 'Untitled')) : !show.title && T.isTodo(c) ? h('div', { class: 'title marks-only' }, todoMark(c)) : null,
          // #146 names can be hidden; #147 a value wraps under its own first word.
          show.labels.map(p => h('div', { class: 'field' + (late.includes(p) ? ' late' : '') }, show.names ? h('span', { class: 'k' }, p.name) : null,
            periodsText(p, c, r, show.names) || h('span', { class: 'v' }, fieldText(p, c.values[p.id], show.dates[p.id]))))),
        // #149: the notes at the bottom, under a subtle line; just the text, no heading.
        // #166: hovering the notes shows them whole; double-clicking edits them in the Card tab. #168: Full shows the whole note.
        // #173: notes are shown formatted (Markdown); their to-do boxes can be ticked right on the card.
        notesShown ? h('div', { class: 'card-notes' + (notesOnly ? ' only' : '') + (show.size === 'all' ? ' full' : '') + (notesCut ? ' cut' : ''), title: '', 'data-hover': 'note' }, notesNode(c.notes, { mode: 'card' })) : null,
        late.length ? h('span', { class: 'late-badge', title: late.map(p => p.name).join(', ') + ' has passed and the card is not done' }, 'Late') : null,
        // #164: notes are marked with a text-file icon; #163: hovering it shows the notes.
        // #166: the notes icon stays, also when the notes are shown on the card.
        c.notes || c.links?.length ? h('span', { class: 'notes-dot' },
          c.notes ? noteIcon() : null,
          c.links?.length ? h('span', { class: 'link-ico', title: c.links.length + ' link' + (c.links.length > 1 ? 's' : '') }, '\uD83D\uDD17' + (c.links.length > 1 ? c.links.length : '')) : null) : null,
        calcBadge(c.id), insideBadge(c), todoIcons(c, late), linkMark(c)];
      const el = h('div', { class: 'card' + (selected.has(c.id) ? ' selected' : '') + (show.compact ? ' compact' : '') + (r.lines !== undefined ? ' own-size' : '') + (late.length ? ' late' : '') + (color ? ' colored' : '') + (color && isDark(color) ? ' on-dark' : '') + markInk(c, color) + (spanning ? ' spanning' : '') + (T.isTodo(c) ? ' todo' + (T.statusOf(c) === 'Done' ? ' is-done' : T.statusOf(c) === 'Cancelled' ? ' is-cancelled' : '') : '') + (T.isProject(c) ? ' project' : '') + (graceIds.has(c.id) ? ' in-grace' : '') + (inside.get(c.id)?.cards ? ' has-inside' : '') + (c.also?.includes(M.boardKey(doc.board)) ? ' linked-in' : '')
        + (reached ? (reached.has(c.id) ? (c.id === trace.id ? ' trace-root' : '') : ' dim') : '')
        + (calcResult?.critical?.has(c.id) ? ' critical' : '') + (r.copies > 1 ? ' linked' : '') + (r.framed ? ' framed' : '') + (arrowEnds.has(c.id) ? ' arrow-end' : '')
        + (hits ? (hits.has(c.id) ? ' search-hit' + (c.id === hits.current ? ' search-current' : '') : ' search-miss') : ''), 'data-id': c.id, 'data-piece': piece,
        },
        content,
        r.copies > 1 && multiOn(r) ? multiBadge(c, r) : r.copies > 1 ? h('span', { class: 'copy-badge', title: 'Linked copy ' + (r.copy + 1) + ' of ' + r.copies + ': the same card, shown once for each separate place it belongs. Editing one edits all.' }, '⧉ ' + (r.copy + 1) + '/' + r.copies) : null,
        ['r', 'l', 't', 'b'].map(side => h('div', { class: 'connector c-' + side, 'data-side': side, title: 'Drag to another card to draw an arrow from this side' })),
        handles.map(edge => h('div', { class: 'handle handle-' + edge, 'data-edge': edge, title: edge === 'l' || edge === 'r' ? 'Drag to stretch across columns' : 'Drag to stretch across rows' })));
      if (color) { el.style.background = color; el.style.setProperty('--mark-bg', color); }
      if (r.framed && color) el.style.setProperty('--fc', color);
      // #167: a card with its own size shows as many title lines as it needs.
      if (r.lines !== undefined) el.style.setProperty('--title-lines', Math.max(1, r.lines));
      place(el, r);
      frag.append(el);
    }
    frag.append(arrowsLayer);
    if (!M.boardCards(doc).length) {
      const hint = h('div', { class: 'empty-hint' }, 'Double-click a box to add a card, or use “+ Card”.');
      place(hint, { x: layout.left, y: layout.top + 20, w: Math.max(260, layout.width - layout.left), h: 40 });
      frag.append(hint);
    }
    canvas.replaceChildren(frag);
    applyZoom();
    applyFreeze();
    renderStatus();
  }


  // #108: a card's amounts per period. With the date property as columns, each amount sits under its
  // column; otherwise they are listed in order.
  function periodsText(p, c, r, names = true) {
    const list = c.amounts?.[p.id] && Q.periodAmounts(doc, p, c);
    if (!list?.length) return null;
    const title = list.map(a => a.label + ': ' + (a.n === undefined ? '—' : Q.formatNumber(a.n))).join('\n');
    if (layout.xp?.id === p.per && r && r.span.x0 !== r.span.x1) {
      const row = h('span', { class: 'v periods', title });
      // Each amount is centred on the part of the card inside its column, clear of the property name.
      const nameEnd = names ? 12 + p.name.length * 6.5 : 0; // #146: no name, the whole width
      for (const seg of periodSegments(r, nameEnd)) {
        const a = list.find(x => x.key === layout.xKeys[seg.i]);
        const el = h('span', {}, a?.n === undefined ? '—' : Q.formatNumber(a.n));
        Object.assign(el.style, { left: px(seg.x), width: px(seg.w) });
        row.append(el);
      }
      return row;
    }
    return h('span', { class: 'v', title }, list.map(a => a.n === undefined ? '—' : Q.formatNumber(a.n)).join(' · '));
  }
  // The parts of a card piece inside each column it spans, relative to the card: [{ i, x, w }].
  function periodSegments(r, start = 0) {
    const out = [];
    for (let i = r.span.x0; i <= r.span.x1; i++) {
      const col = layout.cols[i];
      const x0 = Math.max(col.x, r.x + (i === r.span.x0 ? start : 0)), x1 = Math.min(col.x + col.w, r.x + r.w);
      out.push({ i, x: x0 - r.x, w: Math.max(0, x1 - x0) });
    }
    return out;
  }
  // #158: the instances of a card that has several values of a text property shown on an axis get the
  // overlapping-squares icon; its tooltip names the other boxes the same card is in.
  const multiAxis = r => [['x', layout.xp], ['y', layout.yp]].find(([, p]) => p?.multi);
  const multiOn = r => !!multiAxis(r);
  const MULTI_ICON = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><rect x="1.5" y="1.5" width="9.5" height="9.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.2"/><rect x="5" y="5" width="9.5" height="9.5" rx="2" fill="var(--panel)" stroke="currentColor" stroke-width="1.2"/></svg>';
  function multiBadge(c, r) {
    const [axis, p] = multiAxis(r), keys = axis === 'x' ? layout.xKeys : layout.yKeys, here = keys[axis === 'x' ? r.span.x0 : r.span.y0];
    const others = c.values[p.id].filter(k => k !== here && keys.includes(k));
    const el = h('span', { class: 'multi-badge', title: 'The same card' + (others.length ? ', also in: ' + others.join(', ') : '') + '. Editing one edits all.' });
    el.innerHTML = MULTI_ICON;
    return el;
  }
  // #164: a small text-file icon (a page with a folded corner and lines) for cards that have notes.
  const NOTE_ICON = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M3.5 1.5h6l3 3v10h-9z"/><path d="M9.5 1.5v3h3M5.5 8h5M5.5 10.5h5M5.5 13h3"/></svg>';
  const noteIcon = () => { const el = h('span', { class: 'note-ico', title: '', 'data-hover': 'note', 'aria-label': 'Has notes' }); el.innerHTML = NOTE_ICON; return el; };
  // #163: hovering a card's picture shows it larger; hovering its notes icon shows the notes. The preview
  // follows the item, never takes clicks, and is not shown while something is being dragged.
  const hoverPop = h('div', { class: 'hoverpop', hidden: true, role: 'tooltip' });
  document.body.append(hoverPop);
  let hoverTimer = 0, hoverEl = null;
  function hideHover() { clearTimeout(hoverTimer); hoverEl = null; hoverPop.hidden = true; hoverPop.replaceChildren(); }
  function showHover(el) {
    const c = M.card(doc, el.closest('.card')?.dataset.id);
    if (!c || drag) return;
    const kind = el.dataset.hover;
    if (kind === 'image' && c.image) hoverPop.replaceChildren(h('img', { src: c.image, alt: '', onload: () => { if (hoverEl === el) place(); } }));
    else if (kind === 'note' && c.notes.trim()) hoverPop.replaceChildren(h('div', { class: 'hoverpop-notes' }, notesNode(c.notes, { mode: 'pop' })));
    else return;
    hoverPop.className = 'hoverpop ' + kind;
    hoverPop.hidden = false;
    // Beside the item (right, else left), else under it; always inside the window. Placed again once a
    // picture has loaded and its size is known.
    function place() {
      const r = el.getBoundingClientRect(), p = hoverPop.getBoundingClientRect(), gap = 8;
      let x = r.right + gap, y = r.top;
      if (x + p.width > innerWidth - 8) x = r.left - gap - p.width;
      if (x < 8) { x = Math.min(Math.max(8, r.left), innerWidth - p.width - 8); y = r.bottom + gap; }
      hoverPop.style.left = px(Math.max(8, x));
      hoverPop.style.top = px(Math.max(8, Math.min(y, innerHeight - p.height - 8)));
    }
    place();
  }
  canvas.addEventListener('pointerover', e => {
    const el = e.target.closest?.('[data-hover]');
    if (el === hoverEl) return;
    hideHover();
    if (!el || drag || e.buttons) return;
    hoverEl = el;
    hoverTimer = setTimeout(() => { if (hoverEl === el && el.isConnected) showHover(el); }, 250);
  });
  canvas.addEventListener('pointerout', e => { if (hoverEl && !hoverEl.contains(e.relatedTarget)) hideHover(); });
  canvas.addEventListener('pointerdown', hideHover, true);
  scroller.addEventListener('scroll', hideHover, { passive: true });
  scroller.addEventListener('wheel', hideHover, { passive: true });
  function fieldText(p, value, fmt) {
    if (p.type === 'checkbox') return value ? '✓' : '—';
    if (p.type === 'tags') return value.length ? value.map(t => h('span', { class: 'tag' }, t)) : '—';
    if (M.multiDates(p)) return value.length ? value.map(d => Q.dateText(p, d, fmt)).join(', ') : '—'; // several scheduled dates
    if (M.isList(p)) return value.length ? value.join(', ') : '—'; // #158
    if (M.isEmpty(value)) return '—';
    if (p.type === 'number') return M.isRange(value) ? Q.formatNumber(value.from) + ' – ' + Q.formatNumber(value.to) : Q.formatNumber(value);
    if (p.type === 'date') return Q.dateText(p, value, fmt); // #151
    return Q.display(p, value);
  }

  // ---------- arrows ----------
  const arrowVis = (v, typeId) => v.arrows[typeId] || 'show';
  const DASH = { solid: null, dashed: '7 5', dotted: '1.5 4.5' };

  const pathD = R.pathD;

  // While cards are dragged, arrows are re-routed every frame around the cards' current positions.
  let liveFrame = 0;
  function liveArrows(ids, dx, dy) {
    if (doc.connections.length > 60) { canvas.querySelector('.arrows')?.classList.add('moving'); return; }
    cancelAnimationFrame(liveFrame);
    liveFrame = requestAnimationFrame(() => {
      const cards = new Map(layout.cards);
      for (const id of ids) { const r = cards.get(id); if (r) cards.set(id, { ...r, x: r.x + dx, y: r.y + dy }); }
      canvas.querySelector('.arrows')?.replaceWith(renderArrows(view(), { ...layout, cards }));
    });
  }

  // Large boards route arrows in a background worker; until it answers, arrows are drawn as simple
  // provisional lines. Small boards (and live dragging) route right away.
  let worker, routeJob = 0;
  const bigBoard = () => M.boardCards(doc).length > 1500 || doc.connections.length > 150;
  function routerWorker() {
    if (worker !== undefined) return worker;
    try {
      worker = new Worker('board-router-worker.js');
      worker.onerror = () => { worker = null; renderBoard(); };
      worker.onmessage = e => {
        if (e.data.job !== routeJob) return; // a newer layout replaced this one
        arrowsLayer = drawArrows(view(), e.data.result, layout, false);
        canvas.querySelector('.arrows')?.replaceWith(arrowsLayer);
        renderStatus();
        if (selected.size === 0 && !arrowSel.size) renderPane();
      };
    } catch { worker = null; }
    return worker;
  }
  function provisionalRoutes(lay, conns) {
    const routes = conns.filter(k => lay.cards.has(k.from) && lay.cards.has(k.to)).map(k => {
      const a = L.solid(lay.cards.get(k.from)), b = L.solid(lay.cards.get(k.to));
      const p = { x: a.x + a.w, y: a.y + a.h / 2 }, q = { x: b.x, y: b.y + b.h / 2 }, mx = (p.x + q.x) / 2;
      return { id: k.id, type: k.type, from: k.from, to: k.to, points: [p, { x: mx, y: p.y }, { x: mx, y: q.y }, q], hops: {}, crossing: [] };
    });
    return { routes, crossing: 0 };
  }

  function renderArrows(v, lay = layout) {
    // Only arrows between two cards on the open board (cards inside cards have their own boards).
    const here = new Set(M.boardCards(doc).map(c => c.id));
    const conns = doc.connections.filter(k => here.has(k.from) && here.has(k.to) && arrowVis(v, k.type) !== 'hide');
    const live = lay !== layout;
    if (!live && bigBoard() && conns.length && routerWorker()) {
      const job = ++routeJob;
      worker.postMessage({ job, connections: conns, layout: {
        cards: [...lay.cards], cols: lay.cols, rows: lay.rows, left: lay.left, top: lay.top, width: lay.width, height: lay.height } });
      routeState = null; // the background router routes everything; the next routing here starts afresh
      return drawArrows(v, provisionalRoutes(lay, conns), lay, true);
    }
    if (!live) routeJob++;
    // Only the arrows near what changed are routed again; the others keep their route. A drag's live
    // preview starts from the board's routes too but does not replace them.
    const res = R.route(lay, conns, routeState);
    if (!live) routeState = res.state;
    return drawArrows(v, res, lay, false);
  }
  let routeState = null;

  let lastRoutes = new Map(), arrowDown = null;
  function drawArrows(v, { routes, crossing }, lay, provisional) {
    arrowCrossings = crossing;
    if (lay === layout) lastRoutes = new Map(routes.map(rt => [rt.id, rt]));
    const labelMode = v.arrowLabels || 'show', fs = L.fonts(v).arrow, labels = [];
    const layer = svg('svg', { class: 'arrows' + (provisional ? ' provisional' : '') + (labelMode === 'hover' ? ' labels-hover' : ''), width: lay.width, height: lay.height });
    const defs = svg('defs');
    const shown = arrowColors();
    for (const t of doc.connectionTypes) {
      defs.append(svg('marker', { id: 'ah-' + t.id, viewBox: '0 0 10 10', refX: 8.5, refY: 5, markerWidth: 6, markerHeight: 6, markerUnits: 'strokeWidth', orient: 'auto-start-reverse' },
        svg('path', { d: 'M0,1 L10,5 L0,9 z', fill: shown(t) })));
    }
    layer.append(defs);
    const reached = traced();
    const conflicts = Q.dateConflicts(doc);
    arrowConflicts = routes.filter(rt => conflicts.has(rt.id)).length;
    for (const rt of routes) {
      const t = M.arrowType(doc, rt.type), sel = arrowSel.has(rt.id);
      const off = reached && !(reached.has(rt.from) && reached.has(rt.to));
      const g = svg('g', { class: 'arrow' + (sel ? ' selected' : ''), 'data-arrow': rt.id, opacity: off ? 0.1 : arrowVis(v, rt.type) === 'fade' ? 0.25 : null });
      g.append(svg('path', { class: 'arrow-hit', d: pathD(rt.points) }));
      // Normal runs are solid lines; runs through a card are dashed with a halo.
      const runs = R.runs(rt);
      runs.forEach((run, ri) => {
        const pts = rt.points.slice(run.from, run.to + 1);
        const d = pathD(pts, i => rt.hops[run.from + i]);
        const last = ri === runs.length - 1;
        if (run.crossing) g.append(svg('path', { class: 'arrow-halo', d }));
        const crit = calcResult?.criticalArrows?.has(rt.id), against = conflicts.has(rt.id);
        g.append(svg('path', {
          class: 'arrow-line' + (run.crossing ? ' crossing' : '') + (crit ? ' critical' : '') + (against ? ' against' : ''), d, stroke: crit || against ? 'var(--danger)' : shown(t),
          'stroke-dasharray': run.crossing ? '5 4' : DASH[t.dash], 'marker-end': last ? `url(#ah-${t.id})` : null,
          'marker-start': ri === 0 && t.heads === 'both' ? `url(#ah-${t.id})` : null // #78
        }));
      });
      // #165: the arrow's text, on its longest straight piece or moved away (joined by a thin dotted line).
      const k = labelOf(rt.id);
      // Labels go on top of every arrow (a later arrow's line must not cover them), in their own group.
      if (k?.label && labelMode !== 'hide' && !provisional) {
        const lab = arrowLabel(rt, k, crit0(rt, conflicts) ? 'var(--danger)' : Q.legibleColor(t.color, themeBg(), 4.5), fs); // text needs more contrast than a line
        if (sel) lab.classList.add('sel');
        if (off) lab.setAttribute('opacity', 0.1); else if (arrowVis(v, rt.type) === 'fade') lab.setAttribute('opacity', 0.25);
        labels.push(lab);
      }
      g.append(svg('title', {}, `${t.name}: ${cardTitle(rt.from)} → ${cardTitle(rt.to)}` + (rt.crossing.length ? ' (passes over a card: there is no free way around it)' : '')
        + (conflicts.has(rt.id) ? ' (goes against the dates: “' + cardTitle(rt.from) + '” is due after “' + cardTitle(rt.to) + '”)' : '')));
      layer.append(g);
      // #102: the selected arrow's two ends can be dragged to another card or side.
      if (sel && arrowSel.size === 1 && !provisional) for (const [end, p] of [['from', rt.points[0]], ['to', rt.points[rt.points.length - 1]]]) {
        layer.append(svg('circle', { class: 'arrow-grip', 'data-grip': end, cx: p.x, cy: p.y, r: 5.5 },
          svg('title', {}, end === 'from' ? 'Drag to move the start of the arrow to another card or side' : 'Drag to move the end of the arrow to another card or side')));
      }
    }
    layer.append(svg('g', { class: 'arrow-labels' }, ...labels));
    return layer;
  }
  // ---------- #165: text on arrows ----------
  const labelOf = id => doc.connections.find(k => k.id === id);
  const crit0 = (rt, conflicts) => calcResult?.criticalArrows?.has(rt.id) || conflicts.has(rt.id);
  const LABEL_MAX = 160; // widest a label gets (px); #184: longer text wraps onto more lines
  // #184: the text in lines no wider than `max`; a word longer than a line is broken.
  function wrapText(text, max, font) {
    const out = [];
    let line = '';
    for (let word of String(text).split(/\s+/).filter(Boolean)) {
      const next = line ? line + ' ' + word : word;
      if (measure(next, font) <= max) { line = next; continue; }
      if (line) out.push(line);
      while (measure(word, font) > max && word.length > 1) {
        let k = word.length;
        while (k > 1 && measure(word.slice(0, k), font) > max) k--;
        out.push(word.slice(0, k)); word = word.slice(k);
      }
      line = word;
    }
    if (line) out.push(line);
    return out.length ? out : [''];
  }
  // A label: a pill with the text in the arrow's colour; where it was moved away, a dotted line joins it
  // to its place on the arrow. Dragging it moves it; double-clicking edits the text.
  function arrowLabel(rt, k, color, fs) {
    const at = R.labelAnchor(rt.points), off = M.labelPos(view(), k.id) || { dx: 0, dy: 0 };
    const font = `600 ${fs}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    // #184: as many lines as the text needs, in a box with slightly rounded corners and a faint border.
    const lines = wrapText(k.label, LABEL_MAX, font), lh = Math.round(fs * 1.25);
    const w = Math.ceil(Math.max(...lines.map(l => measure(l, font)))) + 10, hh = lines.length * lh + Math.round(fs * 0.5);
    const cx = at.x + off.dx, cy = at.y + off.dy;
    const g = svg('g', { class: 'arrow-label', 'data-label': k.id, transform: `translate(${cx},${cy})` });
    const tie = svg('line', { class: 'label-tie', x1: -off.dx, y1: -off.dy, x2: 0, y2: 0, stroke: color });
    if (!off.dx && !off.dy) tie.setAttribute('hidden', '');
    g.append(tie,
      svg('rect', { x: -w / 2, y: -hh / 2, width: w, height: hh, rx: Math.min(5, hh / 2), stroke: color }),
      svg('text', { x: 0, y: 0, fill: color, 'font-size': fs, 'text-anchor': 'middle' },
        ...lines.map((l, i) => svg('tspan', { x: 0, y: (i - (lines.length - 1) / 2) * lh, 'dominant-baseline': 'central' }, l))),
      svg('title', {}, k.label + ' (drag to move, double-click to edit)'));
    g.anchor = at;
    return g;
  }
  // Typing the text on the board, over the label (or the arrow's middle when it has none yet).
  function editArrowLabel(id) {
    const k = labelOf(id), rt = canvas.querySelector(`.arrow[data-arrow="${CSS.escape(id)}"]`);
    if (!k || !rt) return;
    if (readOnly) return lockNotice();
    const route = lastRoutes.get(id);
    if (!route) return;
    const at = R.labelAnchor(route.points), off = M.labelPos(view(), id) || { dx: 0, dy: 0 };
    const input = h('input', { class: 'label-edit', value: k.label || '', placeholder: 'Text on the arrow', maxLength: 500, 'aria-label': 'Text on the arrow' });
    place(input, { x: at.x + off.dx - 90, y: at.y + off.dy - 14, w: 180, h: 28 });
    canvas.append(input);
    input.focus(); input.select();
    let done = false;
    const finish = keep => {
      if (done) return;
      done = true;
      input.remove();
      if (keep && input.value.trim() !== (k.label || '')) change(doc => M.setConnectionLabel(doc, id, input.value));
      else renderBoard();
    };
    input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true); } if (e.key === 'Escape') { e.preventDefault(); finish(false); } });
    input.addEventListener('blur', () => finish(true));
    input.addEventListener('pointerdown', e => e.stopPropagation());
  }
  // In "On hover" mode a label shows while its arrow (or the label itself) is under the pointer.
  canvas.addEventListener('pointerover', e => {
    const id = e.target.closest?.('.arrow')?.dataset.arrow || e.target.closest?.('.arrow-label')?.dataset.label || null;
    for (const el of canvas.querySelectorAll('.arrow-label.hot')) if (el.dataset.label !== id) el.classList.remove('hot');
    if (id) canvas.querySelector(`.arrow-label[data-label="${CSS.escape(id)}"]`)?.classList.add('hot');
  });
  function startLabelDrag(e, el) {
    const id = el.dataset.label, off = M.labelPos(view(), id) || { dx: 0, dy: 0 };
    drag = { kind: 'label', id, el, anchor: el.anchor, from: off, start: toLayout(e), moved: false, add: e.shiftKey || e.metaKey || e.ctrlKey };
    capture(e);
  }
  function moveLabel(p) {
    const d = drag, dx = d.from.dx + p.x - d.start.x, dy = d.from.dy + p.y - d.start.y;
    const r = Math.hypot(dx, dy), f = r > M.LABEL_REACH ? M.LABEL_REACH / r : 1;
    d.off = { dx: dx * f, dy: dy * f };
    d.el.setAttribute('transform', `translate(${d.anchor.x + d.off.dx},${d.anchor.y + d.off.dy})`);
    const tie = d.el.querySelector('.label-tie');
    tie.setAttribute('x1', -d.off.dx); tie.setAttribute('y1', -d.off.dy);
    tie.toggleAttribute('hidden', Math.hypot(d.off.dx, d.off.dy) < 8);
  }
  // #140: arrows are drawn in their colour adjusted to the theme's background, so a very light or very dark
  // colour stays visible in both themes. The board keeps the colour as chosen.
  // Read once per theme: asking the browser for a style is slow when it is done for every arrow.
  const themeCache = new Map();
  const themeColor = (name, fallback) => {
    const key = (document.documentElement.dataset.theme || '') + name;
    if (!themeCache.has(key)) themeCache.set(key, toHex(getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback));
    return themeCache.get(key);
  };
  const themeBg = () => themeColor('--bg', '#ffffff');
  function arrowColors() {
    const bg = themeBg();
    return t => Q.legibleColor(t.color, bg);
  }
  const cardTitle = id => M.card(doc, id)?.values[doc.properties[0].id] || 'Untitled';
  // #137: a card's tooltip, its title and every property with a value, one "Name: value" per line. Made when
  // the pointer reaches the card, not for every card on every redraw.
  const cardTip = c => [doc.properties[0].name + ': ' + (c.values[doc.properties[0].id] || 'Untitled'),
    ...doc.properties.slice(1).filter(p => p.type === 'checkbox' ? c.values[p.id] : !M.isEmpty(c.values[p.id])).map(p => p.name + ': ' + L.valueText(p, c.values[p.id])),
    ...(c.from && (!c.from.card || M.card(doc, c.from.card)) ? ['From the notes of ' + (c.from.card ? cardTitle(c.from.card).replace(/\s+/g, ' ') : 'the board')] : [])].join('\n');
  canvas.addEventListener('pointerover', e => {
    const el = e.target.closest?.('.card');
    if (el && !el.title) { const c = M.card(doc, el.dataset.id); if (c) el.title = cardTip(c); }
  });

  function renderSelection() {
    for (const el of canvas.querySelectorAll('.card')) el.classList.toggle('selected', selected.has(el.dataset.id));
    for (const el of canvas.querySelectorAll('.frame')) el.classList.toggle('selected', selected.has(el.dataset.frame));
    if (selected.size === 1 && typeof noteRecentCard === 'function') noteRecentCard([...selected][0]); // ⌘K's Recent
    renderStatus();
  }
  function renderStatus() {
    const v = view();
    const onThis = M.boardCards(doc).length;
    const parts = [layout.visible.length === onThis ? onThis + (onThis === 1 ? ' card' : ' cards') : layout.visible.length + ' of ' + onThis + ' cards shown'];
    if (selected.size) parts.push(selected.size + ' selected');
    if (doc.connections.length) parts.push(doc.connections.length + ' arrow' + (doc.connections.length > 1 ? 's' : '') + (arrowsLayer?.classList.contains('provisional') ? ' (routing…)' : ''));
    const reached = traced();
    if (reached) parts.push('Tracing ' + (reached.size - 1) + ' card' + (reached.size === 2 ? '' : 's') + ' connected to “' + cardTitle(trace.id) + '”');
    // #177: a reminder that cards are hidden (they are left out of totals and calculations too).
    const hiddenN = (v.hiddenCards || []).filter(id => M.card(doc, id)).length;
    if (hiddenN) parts.push(hiddenN + ' card' + (hiddenN > 1 ? 's' : '') + ' hidden');
    const lateCount = layout.visible.filter(c => Q.lateBy(doc, c).length).length;
    if (lateCount) parts.push(lateCount + ' late');
    if (arrowConflicts) parts.push('⚠ ' + arrowConflicts + ' arrow' + (arrowConflicts > 1 ? 's go' : ' goes') + ' against the dates (red)');
    if (arrowCrossings) parts.push('⚠ ' + arrowCrossings + ' arrow' + (arrowCrossings > 1 ? 's pass' : ' passes') + ' over a card (drawn dashed)');
    const tp = M.prop(doc, v.total);
    if (tp && selected.size > 1) {
      const sum = [...selected].map(id => M.card(doc, id)?.values[tp.id]).filter(n => typeof n === 'number').reduce((a, b) => a + b, 0);
      parts.push(tp.name + ' of selection: ' + Q.formatNumber(sum));
    }
    $('status').textContent = parts.join(' · ');
    $('hint').textContent = v.inBox === 'manual' ? dragHintDone ? '' : 'Drag cards anywhere inside a box · double-click a box to add a card' : 'Cards are sorted by ' + (M.prop(doc, v.inBox)?.name || '') + ' inside boxes';
  }
  let boardMeta = { name: 'Board', tutorial: false, fileSavedAt: 0 }; // the open board's entry in the browser's list
  let kept = false; // the browser promised to keep this app's storage
  const docTitle = () => boardMeta.name || (S.fileName ? S.fileName.replace(/\.board\.json$|\.json$/, '') : 'Board');
  // The path from the main board to the open one ("Main board › Project A › Phase 2"); hidden on the main
  // board unless it has cards with cards inside. A part can be clicked to go there, and cards dragged onto
  // a part are moved there (Alt: copied; Alt+Shift: linked).
  function renderCrumbs() {
    const el = $('crumbs'), path = M.pathOf(doc);
    el.hidden = !path.length;
    if (!path.length) { el.replaceChildren(); return; }
    const parts = [{ id: '', name: docTitle() }, ...path.map(c => ({ id: c.id, name: cardTitle(c.id) }))];
    el.replaceChildren(h('button', { class: 'ib crumb-up', title: 'Up one level (' + (isMac ? '⌘↑' : 'Ctrl+↑') + ')', 'aria-label': 'Up one level', onclick: goUp }, '↑'),
      ...parts.flatMap((p, i) => [i ? h('span', { class: 'crumb-sep', 'aria-hidden': 'true' }, '›') : null,
        i === parts.length - 1 ? h('span', { class: 'crumb here', 'data-board': p.id, 'aria-current': 'page', title: p.name }, p.name)
          : h('button', { class: 'crumb', 'data-board': p.id, title: 'Go to ' + p.name + ' (drop cards here to move them)', onclick: () => goToBoard(p.id || null) }, p.name)]).filter(Boolean));
  }
  function renderToolbar() {
    renderCrumbs();
    $('undo').disabled = !undoHistory.canUndo;
    $('redo').disabled = !undoHistory.canRedo;
    document.title = docTitle() + ' — Board';
    if (typeof navRefresh === 'function') navRefresh(); // the projects pane follows changes and other boards
  }

  // #152: frozen headers are moved by how far the board is scrolled past them (in board units).
  function applyFreeze() {
    const fz = doc && view().freeze;
    canvas.style.setProperty('--fdy', px(fz?.x ? Math.max(0, (scroller.scrollTop - 24) / zoom) : 0));
    canvas.style.setProperty('--fdx', px(fz?.y ? Math.max(0, (scroller.scrollLeft - 24) / zoom) : 0));
  }
  // ---------- zoom ----------
  function applyZoom() {
    if (!layout) return;
    canvas.style.transform = `scale(${zoom})`;
    sizer.style.width = px(layout.width * zoom + 48);
    sizer.style.height = px(layout.height * zoom + 48);
    $('zoomLabel').textContent = Math.round(zoom * 100) + '%';
  }
  function setZoom(z, anchor) {
    z = Math.min(3, Math.max(0.2, z));
    fitting = false; fitWhole = false;
    const rect = scroller.getBoundingClientRect();
    const ax = anchor ? anchor.x - rect.left : rect.width / 2, ay = anchor ? anchor.y - rect.top : rect.height / 2;
    const lx = (scroller.scrollLeft + ax - 24) / zoom, ly = (scroller.scrollTop + ay - 24) / zoom;
    zoom = z;
    applyZoom();
    scroller.scrollLeft = lx * zoom + 24 - ax;
    scroller.scrollTop = ly * zoom + 24 - ay;
    if (culling()) paint();
  }
  // A host can ask for boards that open at a readable size (YTNH: 100%) and scroll; the Fit button still shows all.
  // dragHintDone hides the “Drag cards anywhere” hint; cardMoved is called after a card is dropped (both for YTNH).
  let dragHintDone = false, cardMoved = null;
  let readableZoom = 0.2, fitWhole = false;
  function zoomWhole() { fitWhole = true; zoomFit(); }
  function zoomFit() {
    fitting = true;
    if (!layout) return;
    const w = scroller.clientWidth - 48, hgt = scroller.clientHeight - 48;
    zoom = Math.min(1.25, Math.max(fitWhole ? 0.2 : readableZoom, Math.min(w / layout.width, hgt / layout.height)));
    applyZoom();
    if (culling()) paint();
  }
  const toLayout = e => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom };
  };


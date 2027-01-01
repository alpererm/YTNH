'use strict';
// Board UI, part 3 of 6 (pointer): Mouse and keyboard on the board: selecting, dragging, stretching, card operations, keyboard moves, shortcuts.
// The parts share one set of top-level names and load in order (see index.html); they used to be one file.
  // ---------- pointer interaction on the board ----------
  let drag = null;
  // Keeps pointer events coming to the board during a drag (ignored for synthetic events).
  const capture = e => { try { canvas.setPointerCapture(e.pointerId); } catch { /* no active pointer */ } };
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    closeMenu();
    // #173: a to-do box in the notes on a card is ticked (or unticked) right there.
    // #180: a link to a card in the notes shown on a card goes to that card.
    const go = e.target.closest('.card .md-card[data-card]:not([data-card=""])');
    if (go) { e.preventDefault(); e.stopPropagation(); goToCard(go.dataset.card); return; }
    const box = e.target.closest('.card .md-check');
    if (box) { e.preventDefault(); e.stopPropagation(); toggleNoteTask(box.closest('.card').dataset.id, +box.dataset.src); return; }
    const grip = e.target.closest('.arrow-grip');
    if (grip && selectedArrow && arrowSel.size === 1) { startRewire(e, selectedArrow, grip.dataset.grip, grip); return; }
    // #165: the first press redraws the board, so the browser sends no double-click: a second press on the
    // same arrow (or its label) within a moment counts as one, and edits its text.
    const labelEl = e.target.closest('.arrow-label'), arrowEl = e.target.closest('[data-arrow]');
    const pressed = labelEl?.dataset.label || arrowEl?.dataset.arrow;
    if (pressed && arrowDown?.id === pressed && !arrowDown.edited && Date.now() - arrowDown.at < 450) { arrowDown = { id: pressed, at: Date.now(), edited: true }; e.preventDefault(); addEventListener('pointerup', () => setTimeout(() => editArrowLabel(pressed), 0), { once: true }); return; } // once the press is over (it would take the focus away)
    if (pressed) arrowDown = { id: pressed, at: Date.now() };
    if (labelEl) return startLabelDrag(e, labelEl);
    if (arrowEl) { selectArrow(arrowEl.dataset.arrow, e.shiftKey || e.metaKey || e.ctrlKey); return; }
    // A todo's tick box marks it done (or not); the badge of a card holding cards opens its board.
    const tick = e.target.closest('.card .todo-mark[data-toggle]');
    if (tick) { e.preventDefault(); e.stopPropagation(); if (readOnly) return lockNotice(); changeStatus([tick.dataset.toggle], doc => T.toggleDone(doc, tick.dataset.toggle)); return; }
    const kids = e.target.closest('.card .kids[data-enter]');
    if (kids) { e.preventDefault(); e.stopPropagation(); goToBoard(kids.dataset.enter); return; }
    const tab = e.target.closest('[data-select]');
    if (tab) { clearArrowSel(); selected = new Set([tab.dataset.select]); renderBoard(); renderPane(); return; }
    if (selectedArrow) { clearArrowSel(); renderBoard(); renderPane(); }
    const cardEl = e.target.closest('.card');
    if (cardEl && cardEl.querySelector('[contenteditable=true]')) return;
    const dot = e.target.closest('.connector');
    if (dot) return startConnect(e, cardEl.dataset.id, cardEl.dataset.piece, dot.dataset.side);
    const handle = e.target.closest('.handle');
    if (handle) return startResize(e, cardEl.dataset.id, handle.dataset.edge, cardEl.dataset.piece);
    if (cardEl) return startCardDrag(e, cardEl.dataset.id, cardEl.dataset.piece);
    const act = e.target.closest('[data-act]');
    if (act) return;
    const sizer = e.target.closest('.hresize');
    if (sizer) return startHeaderResize(e, sizer.dataset.hdr);
    const head = e.target.closest('.colhead.draggable,.rowhead.draggable');
    if (head) return startHeadDrag(e, head);
    if (e.target.closest('.axis,.colhead,.rowhead')) return;
    startMarquee(e);
  });
  // #79: a click outside the board (the empty area around it) clears the selection, and the pane, if
  // it is open, goes back to the general settings. Dragging from there draws a selection rectangle, as
  // inside the board (Shift, ⌘ or Ctrl adds to the selection).
  scroller.addEventListener('pointerdown', e => {
    // #101: the board may have redrawn the clicked element already (it is then detached): not outside.
    if (e.button !== 0 || !e.target.isConnected || canvas.contains(e.target)) return;
    // A press on the scroll bars scrolls.
    if (e.target === scroller && (e.offsetX >= scroller.clientWidth || e.offsetY >= scroller.clientHeight)) return;
    closeMenu();
    if (arrowSel.size) { clearArrowSel(); renderBoard(); renderPane(); }
    startMarquee(e);
  });
  // Hovering one linked copy highlights the others, so it is clear they are the same card.
  let hoverId = null;
  canvas.addEventListener('pointerover', e => {
    const el = e.target.closest('.card.linked'), id = el?.dataset.id || null;
    if (id === hoverId) return;
    for (const old of canvas.querySelectorAll('.card.sibling-hover')) old.classList.remove('sibling-hover');
    hoverId = id;
    if (id) for (const sib of canvas.querySelectorAll(`.card[data-id="${CSS.escape(id)}"]`)) sib.classList.add('sibling-hover');
  });
  canvas.addEventListener('click', e => {
    const act = e.target.closest('[data-act]');
    if (act?.dataset.act === 'swap') swapAxes();
    if (act?.dataset.act === 'unhide') {
      const list = hiddenGaps(act.dataset.axis).get(Number(act.dataset.gap)) || [];
      const r = act.getBoundingClientRect();
      if (list.length) showMenu(r.left, r.bottom + 2, unhideItems(act.dataset.axis, list));
    }
    const axis = e.target.closest('.axis');
    if (axis) propertyDialog(axis.dataset.prop);
  });
  // #96: while a pointer is captured for dragging, the browser sends the double-click to the board itself,
  // so the card and box are found by position.
  canvas.addEventListener('dblclick', e => {
    // #165: double-clicking an arrow or its label edits the text on it.
    // The first click redraws the board (the arrow becomes selected), so the double-click may arrive on the
    // board itself: the arrow pressed a moment ago counts.
    const arrowEl = e.target.closest('[data-arrow]');
    if (arrowDown && Date.now() - arrowDown.at < 700) return; // the presses already opened the text (or will)
    if (arrowEl) { selectArrow(arrowEl.dataset.arrow); return editArrowLabel(arrowEl.dataset.arrow); }
    if (e.target.closest('[contenteditable=true],.colhead,.rowhead,.axis,.label-edit,.md-check,.md-card')) return;
    const p = toLayout(e), id = cardAt(p);
    // #166: on the notes shown on a card (found by position: the board may have been redrawn by the first click).
    const onNotes = id && [...canvas.querySelectorAll(`.card[data-id="${CSS.escape(id)}"] .card-notes`)].some(n => {
      const r = n.getBoundingClientRect();
      return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
    });
    if (id) return openInPane(id, { notes: onNotes });
    const box = L.boxAt(layout, p.x, p.y);
    if (box) addCardInBox(box, p);
  });
  canvas.addEventListener('contextmenu', e => {
    const arrowEl = e.target.closest('[data-arrow]'), labelEl = e.target.closest('.arrow-label'); // #165: a label stands for its arrow
    const aid = arrowEl?.dataset.arrow || labelEl?.dataset.label;
    if (aid) { e.preventDefault(); if (!arrowSel.has(aid)) selectArrow(aid); arrowMenu(e, aid); return; } // keep a selection of several
    const head = e.target.closest('.colhead,.rowhead');
    const cardEl = e.target.closest('.card');
    const bar = e.target.closest('.axis');
    if (bar) { e.preventDefault(); showMenu(e.clientX, e.clientY, directionItems(bar.dataset.rot)); return; }
    if (head) { e.preventDefault(); headerMenu(e, head.dataset.axis, head.dataset.key); }
    else if (cardEl) {
      e.preventDefault();
      if (!selected.has(cardEl.dataset.id)) { selected = new Set([cardEl.dataset.id]); renderSelection(); renderPane(); }
      cardMenu(e);
    } else {
      // #95: right-clicking an empty part of a box shows the board's own menu.
      const p = toLayout(e), box = L.boxAt(layout, p.x, p.y);
      if (!box) return;
      e.preventDefault();
      showMenu(e.clientX, e.clientY, [
        { label: 'Add card here', action: () => addCardInBox(box, p) },
        { label: 'Select the cards in this box', disabled: !box.count && ![...layout.cards.values()].some(r => r.box === box.key), action: () => {
          selected = new Set([...layout.cards.values()].filter(r => r.box === box.key).map(r => r.card)); renderSelection(); renderPane();
        } },
        { label: 'Insert template here…', action: () => templatesDialog({ box }) }, // #189
        { label: 'Tidy this box', disabled: view().inBox !== 'manual', action: () => setView(x => {
          const map = x.positions[M.positionKey(x)] || {};
          for (const r of layout.cards.values()) if (r.box === box.key) { delete map[r.card]; delete map[r.card + '@' + box.key]; }
        }) },
        ...(view().hiddenCards?.length ? ['-', ...hiddenCardItems()] : []) // #177
        ]);
    }
  });

  // `piece` is the laid-out piece that was grabbed: the card itself, or one of its linked copies.
  // Other selected cards move by their first piece.
  function startCardDrag(e, id, piece = id) {
    // #182: Shift (or Ctrl/⌘) adds to the selection; Alt+Shift held while pressing starts a drag (to link).
    if ((e.shiftKey && !e.altKey) || e.metaKey || e.ctrlKey) {
      selected.has(id) ? selected.delete(id) : selected.add(id);
      renderSelection(); renderPane();
      return;
    }
    if (!selected.has(id)) { selected = new Set([id]); renderSelection(); renderPane(); }
    const start = toLayout(e);
    const pieces = new Map([...selected].filter(i => layout.cards.has(i)).map(i => [i, i]));
    if (layout.cards.has(piece)) pieces.set(id, piece);
    drag = { kind: 'card', grab: id, ids: [...pieces.keys()], pieces, start, moved: false, target: null, thumb: !!e.target.closest?.('.thumb'), several: selected.size > 1,
      col: L.colIndexAt(layout, start.x), row: L.rowIndexAt(layout, start.y) };
    capture(e);
  }
  // Shift, ⌘ or Ctrl adds an arrow to the selected ones (or takes it out again).
  function selectArrow(id, add = false) {
    if (add && arrowSel.has(id) && arrowSel.size > 1) { arrowSel.delete(id); if (selectedArrow === id) selectedArrow = [...arrowSel].pop(); }
    else if (add) { arrowSel.add(id); selectedArrow = id; }
    else setArrowSel(id);
    selected.clear();
    renderBoard(); renderPane();
  }
  // The card under a point.
  function cardAt(p) {
    let hit = null;
    for (const [id, r] of layout.cards) {
      const s = L.solid(r);
      if (p.x >= s.x && p.x <= s.x + s.w && p.y >= s.y && p.y <= s.y + s.h) hit = r.card || id;
    }
    return hit;
  }
  // Drawing an arrow: drag from a card's connector dot to another card, or to an empty spot in a box
  // to create a new card there that the arrow points to.
  function startConnect(e, id, piece = id, side = 'r') {
    const r = L.solid(layout.cards.get(piece) || layout.cards.get(id));
    const from = side === 'l' ? { x: r.x, y: r.y + r.h / 2 } : side === 't' ? { x: r.x + r.w / 2, y: r.y } : side === 'b' ? { x: r.x + r.w / 2, y: r.y + r.h } : { x: r.x + r.w, y: r.y + r.h / 2 };
    const line = svg('line', { class: 'arrow-draft', x1: from.x, y1: from.y, x2: from.x, y2: from.y });
    const layer = svg('svg', { class: 'arrows draft', width: layout.width, height: layout.height }, line);
    canvas.append(layer);
    drag = { kind: 'connect', from: id, fromSide: side, start: toLayout(e), moved: false, line, layer, target: null };
    capture(e);
  }
  function moveConnect(p) {
    drag.line.setAttribute('x2', p.x);
    drag.line.setAttribute('y2', p.y);
    const target = cardAt(p);
    showAttachPoint(target && target !== drag.from ? target : null, p);
    if (target !== drag.target) {
      canvas.querySelector('.card.connect-target')?.classList.remove('connect-target');
      if (target && target !== drag.from) canvas.querySelector(`.card[data-id="${CSS.escape(target)}"]`)?.classList.add('connect-target');
      drag.target = target;
    }
  }
  // #131: where the arrow will meet the target card, roughly: on the side near the pointer when it is
  // close to an edge (that side is then chosen), else on the side facing the arrow's other card; at the
  // attachment point (30, 50 or 70 %) nearest the pointer.
  function showAttachPoint(target, p) {
    let dot = drag.layer.querySelector('.attach-dot');
    const r = target && [...layout.cards.values()].find(c => (c.card) === target && p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h);
    if (!r) { dot?.remove(); return; }
    let side = dropSide(target, p);
    if (!side) {
      const from = pieceOf(drag.from), fx = from ? from.x + from.w / 2 : p.x, fy = from ? from.y + from.h / 2 : p.y;
      const dx = fx - (r.x + r.w / 2), dy = fy - (r.y + r.h / 2);
      side = Math.abs(dx) * r.h > Math.abs(dy) * r.w ? (dx > 0 ? 'r' : 'l') : (dy > 0 ? 'b' : 't');
    }
    const along = side === 'l' || side === 'r' ? (p.y - r.y) / r.h : (p.x - r.x) / r.w;
    const f = [0.3, 0.5, 0.7].sort((a, b) => Math.abs(a - along) - Math.abs(b - along))[0];
    const x = side === 'l' ? r.x : side === 'r' ? r.x + r.w : r.x + r.w * f, y = side === 't' ? r.y : side === 'b' ? r.y + r.h : r.y + r.h * f;
    if (!dot) drag.layer.append(dot = svg('circle', { class: 'attach-dot', r: 6 }));
    dot.setAttribute('cx', x); dot.setAttribute('cy', y);
  }
  function finishConnect(d, p) {
    d.layer.remove();
    const type = view().arrowType;
    const target = cardAt(p);
    if (target && target !== d.from) {
      // #76: the arrow leaves from the dot's side and enters at the target side nearest the drop point.
      const toSide = dropSide(target, p) ?? undefined;
      let k;
      change(doc => { k = M.addConnection(doc, d.from, target, type, { fromSide: d.fromSide, toSide }); });
      if (k) { setArrowSel(k.id); selected.clear(); renderBoard(); renderPane(); }
      return;
    }
    // Let go on the card it came from: nothing was meant.
    if (target) { renderBoard(); return; }
    const box = L.boxAt(layout, p.x, p.y);
    if (!box) { renderBoard(); return; }
    let created;
    change(doc => {
      const values = {};
      if (layout.xp) values[layout.xp.id] = Q.keyToValue(layout.xp, box.xk);
      if (layout.yp) values[layout.yp.id] = Q.keyToValue(layout.yp, box.yk);
      created = newCard(doc, values);
      if (view().inBox === 'manual') M.setPosition(view(), created.id, L.slotFor(layout, box, p.x - 20, p.y - 20));
      M.addConnection(doc, d.from, created.id, type, { fromSide: d.fromSide });
    });
    selected = new Set([created.id]);
    renderSelection(); renderPane();
    editTitleInline(created.id, { isNew: true });
  }
  // The side of a card a drop lands on: a drop close to an edge picks that edge; a drop in the middle
  // gives null (the side stays automatic).
  function dropSide(target, p) {
    const hit = [...layout.cards.entries()].map(([id, r]) => ({ r, id })).find(({ r, id }) => (r.card || id) === target && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h)?.r;
    const nearest = hit ? [['l', p.x - hit.x, hit.w], ['r', hit.x + hit.w - p.x, hit.w], ['t', p.y - hit.y, hit.h], ['b', hit.y + hit.h - p.y, hit.h]].sort((a, b) => a[1] - b[1])[0] : null;
    return nearest && nearest[1] <= Math.min(24, nearest[2] * 0.25) ? nearest[0] : null;
  }
  // #102: dragging an end of the selected arrow. The other end stays; a draft line follows the pointer.
  function startRewire(e, id, end, grip) {
    const k = doc.connections.find(x => x.id === id);
    if (!k) return;
    const other = canvas.querySelector(`.arrow-grip[data-grip="${end === 'from' ? 'to' : 'from'}"]`);
    const fixed = { x: +other.getAttribute('cx'), y: +other.getAttribute('cy') };
    const line = svg('line', { class: 'arrow-draft', x1: fixed.x, y1: fixed.y, x2: +grip.getAttribute('cx'), y2: +grip.getAttribute('cy') });
    const layer = svg('svg', { class: 'arrows draft', width: layout.width, height: layout.height }, line);
    canvas.append(layer);
    canvas.querySelector(`.arrow[data-arrow="${CSS.escape(id)}"]`)?.classList.add('rewiring');
    grip.classList.add('dragging');
    drag = { kind: 'rewire', id, end, from: end === 'from' ? k.to : k.from, start: toLayout(e), moved: false, line, layer, target: null };
    capture(e);
  }
  function finishRewire(d, p) {
    d.layer.remove();
    canvas.querySelector('.card.connect-target')?.classList.remove('connect-target');
    const target = cardAt(p);
    if (!target || target === d.from) { renderBoard(); return; }
    let ok = false;
    change(doc => { ok = M.moveConnectionEnd(doc, d.id, d.end, target, dropSide(target, p)); });
    if (!ok) { renderBoard(); toast('There is already such an arrow between these cards'); }
  }
  function arrowMenu(e, id) {
    const k = doc.connections.find(x => x.id === id);
    if (!k) return;
    showMenu(e.clientX, e.clientY, [
      ...doc.connectionTypes.map(t => ({ label: (t.id === k.type ? '✓ ' : '   ') + t.name, action: () => change(doc => M.setConnectionType(doc, id, t.id)) })),
      '-',
      { label: k.label ? 'Edit text…' : 'Add text…', action: () => editArrowLabel(id) },
      ...(M.labelPos(view(), id) ? [{ label: 'Reset text position', action: () => setView(x => M.setLabelPos(x, id, null), false) }] : []),
      ...(k.label ? [{ label: 'Remove text', action: () => change(doc => M.setConnectionLabel(doc, id, '')) }] : []),
      '-',
      // Right-clicking one of several selected arrows reverses or deletes them all.
      ...(arrowSel.size > 1 && arrowSel.has(id) ? [
        { label: 'Reverse ' + arrowSel.size + ' arrows', action: () => change(doc => { for (const a of arrowSel) M.reverseConnection(doc, a); }) },
        { label: 'Delete ' + arrowSel.size + ' arrows', action: () => deleteArrow([...arrowSel]) }
      ] : [
        { label: 'Reverse direction', action: () => change(doc => M.reverseConnection(doc, id)) },
        { label: 'Delete arrow', action: () => deleteArrow(id) }
      ])
    ]);
  }
  function deleteArrow(id) {
    change(doc => M.deleteConnections(doc, Array.isArray(id) ? id : [id]));
    clearArrowSel();
    renderBoard(); renderPane();
  }

  // While a card is dragged in Manual mode, the target box shows its cells and the cell it will land in.
  function showCells(box) {
    canvas.querySelectorAll('.cell-outline').forEach(el => el.remove());
    if (!box || view().inBox !== 'manual') return;
    const SW = layout.cardW + L.G.GAP, SH = layout.cardH + L.G.GAP;
    for (let r = 0; r < box.rows + 1; r++) for (let c = 0; c < box.cols; c++) {
      if (box.y + box.oy + r * SH + layout.cardH > box.y + box.h + SH) continue;
      const el = h('div', { class: 'cell-outline' });
      place(el, { x: box.x + box.ox + c * SW, y: box.y + box.oy + r * SH, w: layout.cardW, h: layout.cardH });
      canvas.append(el);
    }
  }
  // A single card dropped at (x, y) in its own box lands on a stretched card's cell.
  function onStretched(box, piece, x, y) {
    const r = layout.cards.get(piece);
    if (!r || r.kind !== 'single' || r.box !== box.key) return false;
    const cell = L.cellAt(layout, box, x, y), owner = box.slots.get(L.slotKey(cell.c, cell.r));
    const o = owner && layout.cards.get(owner);
    return !!o && o.kind !== 'single';
  }
  function showLanding(box, dx, dy) {
    let ghost = canvas.querySelector('.cell-landing');
    const grabbed = layout.cards.get(drag.pieces.get(drag.grab));
    const single = grabbed && grabbed.kind === 'single';
    if (!box || view().inBox !== 'manual' || !single) { ghost?.remove(); return; }
    const swap = drag.pieces.size === 1 ? L.swapTarget(layout, box, drag.pieces.get(drag.grab), grabbed.x + dx, grabbed.y + dy) : null;
    const back = drag.pieces.size === 1 && onStretched(box, drag.pieces.get(drag.grab), grabbed.x + dx, grabbed.y + dy);
    const slot = back ? grabbed.slot : swap ? swap.cell : L.slotFor(layout, box, grabbed.x + dx, grabbed.y + dy, new Set(drag.pieces.values()), new Set());
    if (!ghost) canvas.append(ghost = h('div', { class: 'cell-landing' }));
    const SW = layout.cardW + L.G.GAP, SH = layout.cardH + L.G.GAP;
    place(ghost, { x: box.x + box.ox + slot.c * SW, y: box.y + box.oy + slot.r * SH, w: layout.cardW, h: layout.cardH });
  }

  function startResize(e, id, edge, piece = id) {
    if (!selected.has(id) || selected.size > 1) { selected = new Set([id]); renderSelection(); renderPane(); }
    const el = canvas.querySelector(`.card[data-piece="${CSS.escape(piece)}"]`);
    const r = layout.cards.get(piece);
    const span = { ...r.span };
    drag = { kind: 'resize', id, edge, el, rect: { x: r.x, y: r.y, w: r.w, h: r.h }, span, next: null, start: toLayout(e), moved: false };
    capture(e);
  }
  // Last index a range may reach on an axis (the "(empty)" column/row can't be part of a range).
  const lastRangeIndex = keys => keys[keys.length - 1] === Q.EMPTY ? keys.length - 2 : keys.length - 1;
  function moveResize(p) {
    const s = { ...drag.span }, edge = drag.edge, across = edge === 'l' || edge === 'r';
    const i = Math.max(0, Math.min(lastRangeIndex(across ? layout.xKeys : layout.yKeys), across ? L.colIndexAt(layout, p.x) : L.rowIndexAt(layout, p.y)));
    if (edge === 'r') s.x1 = Math.max(s.x0, i);
    if (edge === 'l') s.x0 = Math.min(s.x1, i);
    if (edge === 'b') s.y1 = Math.max(s.y0, i);
    if (edge === 't') s.y0 = Math.min(s.y1, i);
    drag.next = s;
    const same = s.x0 === drag.span.x0 && s.x1 === drag.span.x1 && s.y0 === drag.span.y0 && s.y1 === drag.span.y1;
    const r = { ...drag.rect };
    // Preview: a stretched card reaches from the middle of its first box to the middle of its last.
    const mid = (list, i, a, b) => list[i][a] + list[i][b] / 2;
    if (!same && across) {
      const a = mid(layout.cols, s.x0, 'x', 'w'), b = mid(layout.cols, s.x1, 'x', 'w');
      Object.assign(r, s.x0 === s.x1 ? { x: a - layout.cardW / 2, w: layout.cardW } : { x: a, w: Math.max(layout.cardW, b - a) });
    } else if (!same) {
      const a = mid(layout.rows, s.y0, 'y', 'h'), b = mid(layout.rows, s.y1, 'y', 'h');
      Object.assign(r, s.y0 === s.y1 ? { y: a - layout.cardH / 2, h: layout.cardH } : { y: a, h: Math.max(layout.cardH, b - a) });
    }
    drag.el.classList.add('resizing');
    place(drag.el, r);
  }
  function finishResize(d) {
    const s = d.next;
    if (!s || (s.x0 === d.span.x0 && s.x1 === d.span.x1 && s.y0 === d.span.y0 && s.y1 === d.span.y1)) { renderBoard(); return; }
    const across = d.edge === 'l' || d.edge === 'r';
    const prop = across ? layout.xp : layout.yp, keys = across ? layout.xKeys : layout.yKeys;
    const [a, b] = across ? [s.x0, s.x1] : [s.y0, s.y1];
    const [a0, b0] = across ? [d.span.x0, d.span.x1] : [d.span.y0, d.span.y1];
    change(doc => {
      const cur = M.card(doc, d.id).values[prop.id];
      // Tags: stretching one run of tags adds (or drops) the neighbouring tags it now covers.
      M.setValue(doc, d.id, prop.id, M.isList(prop) ? Q.retag(prop, keys, cur, a0, b0, a, b) : Q.spanValue(prop, keys, cur, a, b));
    });
  }
  function startHeadDrag(e, head) {
    drag = { kind: 'head', axis: head.dataset.axis, key: head.dataset.key, el: head, start: toLayout(e), moved: false };
    capture(e);
  }
  function startMarquee(e) {
    const start = toLayout(e);
    const base = e.shiftKey || e.metaKey || e.ctrlKey ? new Set(selected) : new Set();
    if (!base.size && selected.size) { selected.clear(); renderSelection(); renderPane(); }
    drag = { kind: 'marquee', start, base, el: null, moved: false };
    capture(e);
  }

  canvas.addEventListener('pointermove', e => {
    if (!drag) return;
    const p = toLayout(e), dx = p.x - drag.start.x, dy = p.y - drag.start.y;
    drag.last = p;
    if (!drag.moved && Math.hypot(dx, dy) * zoom < 4) return;
    drag.moved = true;
    if (drag.kind === 'hdr') { moveHeaderResize(p); return; }
    if (drag.kind === 'label') { moveLabel(p); return; }
    if (drag.kind === 'resize') { moveResize(p); autoScroll(e); return; }
    if (drag.kind === 'connect' || drag.kind === 'rewire') { moveConnect(p); autoScroll(e); return; }
    if (drag.kind === 'card') {
      for (const piece of drag.pieces.values()) {
        const el = canvas.querySelector(`.card[data-piece="${CSS.escape(piece)}"]`);
        if (el) { el.classList.add('dragging'); el.style.transform = `translate(${dx}px,${dy}px)`; }
      }
      liveArrows([...drag.pieces.values()], dx, dy);
      // #183: resting at the edge of a box makes room there (see growStep); while armed, that box stays the target.
      const g = growStep(p);
      const box = g ? layout.boxes.get(g.box) : L.boxAt(layout, p.x, p.y);
      if (box?.key !== drag.target?.key) {
        canvas.querySelector('.box.drop-target')?.classList.remove('drop-target');
        if (box) canvas.querySelector(`.box[data-box="${CSS.escape(box.key)}"]`)?.classList.add('drop-target');
        drag.target = box;
        showCells(box);
      }
      if (drag.grow?.armed) showGrow(drag.grow, p); else { clearGrowMarks(); showLanding(box, dx, dy); }
      dropInto(e, p);
      autoScroll(e);
    } else if (drag.kind === 'marquee') {
      const r = { x: Math.min(p.x, drag.start.x), y: Math.min(p.y, drag.start.y), w: Math.abs(dx), h: Math.abs(dy) };
      if (!drag.el) canvas.append(drag.el = h('div', { class: 'marquee' }));
      place(drag.el, r);
      selected = new Set(drag.base);
      for (const [id, c] of layout.cards) if (L.overlaps(L.solid(c), r)) selected.add(c.card || id);
      renderSelection();
      autoScroll(e);
    } else if (drag.kind === 'head') {
      drag.el.style.opacity = .5;
      const list = drag.axis === 'x' ? layout.cols : layout.rows;
      const pos = drag.axis === 'x' ? p.x : p.y;
      let index = list.findIndex(it => pos < (drag.axis === 'x' ? it.x + it.w / 2 : it.y + it.h / 2));
      if (index < 0) index = list.length;
      drag.index = index;
      if (!drag.marker) canvas.append(drag.marker = h('div', { class: 'head-drop' }));
      const at = index < list.length ? (drag.axis === 'x' ? list[index].x : list[index].y) : (drag.axis === 'x' ? layout.width : layout.height);
      const hd = layout.hdr;
      place(drag.marker, drag.axis === 'x' ? { x: at - 2, y: hd.colAxisH, w: 4, h: hd.colHeadH } : { x: hd.rowAxisW, y: at - 2, w: hd.rowHeadW, h: 4 });
    }
  });
  canvas.addEventListener('pointerup', e => finishDrag(e, false));
  canvas.addEventListener('pointercancel', e => finishDrag(e, true));

  function finishDrag(e, cancelled) {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.kind === 'card' && (cancelled || !d.moved)) clearGrow(d);
    cancelAnimationFrame(liveFrame);
    const into = d.into?.ready ? d.into : null; // dropping into a card or onto the path (see dropInto)
    clearInto(d);
    if (d.kind === 'hdr') { finishHeaderResize(d); return; }
    // #165: a click on a label selects its arrow; a drag moves it (back onto the arrow: its own place again).
    if (d.kind === 'label') {
      if (!d.moved || cancelled) { if (!d.moved && !cancelled) selectArrow(d.id, d.add); else renderBoard(); return; }
      setView(x => M.setLabelPos(x, d.id, d.off), false);
      if (!arrowSel.has(d.id)) selectArrow(d.id, d.add);
      return;
    }
    if (d.kind === 'marquee') { d.el?.remove(); renderPane(); return; }
    if (d.kind === 'connect') { if (!d.moved || cancelled) { d.layer.remove(); return; } return finishConnect(d, toLayout(e)); }
    if (d.kind === 'rewire') { if (!d.moved || cancelled) { d.layer.remove(); renderBoard(); return; } return finishRewire(d, toLayout(e)); }
    if (d.kind === 'card' && d.several && !d.moved && !cancelled) { selected = new Set([d.grab]); renderSelection(); renderPane(); return; }
    if (d.kind === 'card' && d.thumb && !d.moved && !cancelled) { const c = M.card(doc, d.grab); if (c?.image) showImage(c.image, cardTitle(c.id)); return; }
    if (!d.moved || cancelled) { if (d.kind !== 'card' || d.moved) renderBoard(); return; }
    const p = toLayout(e);
    if (d.kind === 'head') return dropHeader(d);
    if (d.kind === 'resize') return finishResize(d);
    // Dropped into another card (after resting on it) or onto a part of the path at the top.
    if (d.kind === 'card' && into) {
      const mode = e.altKey && e.shiftKey ? 'link' : e.altKey ? 'copy' : 'move';
      putCards(mode, into.board, d.ids);
      renderBoard();
      return;
    }
    // #183: dropped while a box edge was armed: the box gets a new line or column of cells there.
    const grow = d.kind === 'card' && d.grow?.armed ? d.grow : null;
    clearGrow(d);
    const box = grow ? layout.boxes.get(grow.box) : L.boxAt(layout, p.x, p.y);
    if (!box) { renderBoard(); return; }
    dropCards(d.ids, box, p.x - d.start.x, p.y - d.start.y, d.grab, d.col, d.row, d.pieces, e.ctrlKey || e.metaKey, grow);
    cardMoved?.();
  }

  // Moves an index span by d steps along an axis, keeping its length and staying inside the axis.
  function shiftSpan(prop, keys, current, a, b, d) {
    const last = a === b ? keys.length - 1 : lastRangeIndex(keys);
    d = Math.max(-a, Math.min(last - b, d));
    return d ? Q.shiftValue(prop, keys, current, a, b, d) : current;
  }

  // Dropping writes the box's column/row values to each card; in Manual mode it also stores where it landed.
  // Spanning cards move by the number of columns/rows the pointer moved and keep their length.
  function dropCards(ids, box, dx, dy, grab, startCol, startRow, pieces = new Map(), addValue = false, grow = null) {
    const v = view();
    const manual = v.inBox === 'manual';
    const order = [grab, ...ids.filter(id => id !== grab)];
    const dCol = layout.xKeys.indexOf(box.xk) - startCol, dRow = layout.yKeys.indexOf(box.yk) - startRow;
    const moving = new Set(order.map(id => pieces.get(id) || id));
    const before = JSON.stringify(doc);
    change(doc => {
      const taken = new Set(); // slots given out in this drop
      for (const id of order) {
        const piece = pieces.get(id) || id, r = layout.cards.get(piece), card = M.card(doc, id);
        const s = r.span;
        // Spanning cards, and cards on a grouped date axis, move by steps so they keep their length and exact dates.
        // A tags axis moves just this piece's tags: a linked copy dragged from "a" to "c" swaps tag a for c.
        const spanning = s.x0 !== s.x1 || s.y0 !== s.y1;
        const target = (prop, keys, a, b, key, d) => {
          const cur = card.values[prop.id];
          // #158: Ctrl (⌘) held when dropping adds the box's value instead of moving this instance there.
          // Several dates (Scheduled): this place's date(s) move to the box dropped on; Ctrl (⌘) adds that box's
          // date instead; dropped on "(empty)" they are taken off.
          if (M.multiDates(prop)) {
            const list = cur || [], from = keys[a], bin = Q.binOf(prop);
            const keyOfDate = d => bin ? Q.binKey(bin, d) : d, dateOf = k => bin ? Q.binStart(bin, k) : k;
            if (key === from) return list;
            if (addValue && key !== Q.EMPTY) return list.some(d => keyOfDate(d) === key) ? list : [...list, dateOf(key)];
            if (key === Q.EMPTY) return list.filter(d => keyOfDate(d) !== from);
            if (from === Q.EMPTY || !list.length) return [dateOf(key)];
            const n = keys.indexOf(key) - a;
            return list.map(d => keyOfDate(d) !== from ? d : bin ? Q.shiftDate(bin, d, n) : key);
          }
          if (prop.multi && addValue && key !== Q.EMPTY && keys[a] !== key) return cur.includes(key) ? cur : [...cur, key];
          if (M.isList(prop)) {
            if (!spanning && key === Q.EMPTY) return Q.retag(prop, keys, cur, a, b, 1, 0); // into "(empty)": drop these tags
            const step = spanning ? d : keys.indexOf(key) - a, last = lastRangeIndex(keys);
            const n = Math.max(-a, Math.min(last - b, step));
            return keys[a] === Q.EMPTY ? Q.retag(prop, keys, cur, a, b, a + n, b + n) : n ? Q.retag(prop, keys, cur, a, b, a + n, b + n) : cur;
          }
          return spanning || Q.binOf(prop) ? shiftSpan(prop, keys, cur, a, b, spanning ? d : keys.indexOf(key) - a) : Q.keyToValue(prop, key);
        };
        if (layout.xp) M.setValue(doc, id, layout.xp.id, target(layout.xp, layout.xKeys, s.x0, s.x1, box.xk, dCol));
        if (layout.yp) M.setValue(doc, id, layout.yp.id, target(layout.yp, layout.yKeys, s.y0, s.y1, box.yk, dRow));
        // A stretched card dropped inside its own boxes takes the line (across columns) or cell column
        // (down rows) under it; a stretched card already there swaps with it, single cards make room.
        if (spanning && manual && order.length === 1 && !dCol && !dRow && (r.kind === 'across' || r.kind === 'down')) {
          const first = layout.boxes.get(L.boxKey(layout.xKeys[s.x0], layout.yKeys[s.y0]));
          const cell = L.cellAt(layout, first, r.x + dx, r.y + dy), down = r.kind === 'down';
          const want = down ? cell.c : cell.r;
          if (want === r.track) continue;
          const other = [...layout.cards.entries()].find(([k, o]) => k !== piece && o.kind === r.kind && o.track === want && (down
            ? o.span.x0 === s.x0 && o.span.y0 <= s.y1 && o.span.y1 >= s.y0
            : o.span.y0 === s.y0 && o.span.x0 <= s.x1 && o.span.x1 >= s.x0));
          M.setSpanPlace(view(), piece, { [down ? 'lane' : 'row']: want, span: L.spanSig(layout, s) });
          if (other) M.setSpanPlace(view(), other[0], { [down ? 'lane' : 'row']: r.track, span: L.spanSig(layout, other[1].span) });
          continue;
        }
        if (spanning || !manual) continue;
        // #183: the grabbed card goes into the new line or column at the armed edge; for the top or left edge,
        // the cards of that value row (top) or value column (left) first move one cell down (right).
        if (grow && id === grab) {
          if (grow.side === 't' || grow.side === 'l') shiftForGrow(grow, box, piece);
          const slot = grow.side === 'b' ? { c: grow.c, r: box.rows } : grow.side === 'r' ? { c: box.cols, r: grow.r }
            : grow.side === 't' ? { c: grow.c, r: 0 } : { c: 0, r: grow.r };
          M.setPosition(view(), piece === id ? id : id + '@' + box.key, slot);
          taken.add(L.slotKey(slot.c, slot.r));
          continue;
        }
        // #129: dropped onto a stretched card in its own box: the two cannot swap, so it stays where it was.
        if (order.length === 1 && onStretched(box, piece, r.x + dx, r.y + dy)) continue;
        // #93: one card dropped onto another in its own box: they swap places.
        const swap = order.length === 1 ? L.swapTarget(layout, box, piece, r.x + dx, r.y + dy) : null;
        if (swap) {
          M.setPosition(view(), piece, swap.cell);
          M.setPosition(view(), swap.owner, swap.back);
          continue;
        }
        // Manual positions: the card's first piece is keyed by its id, a linked copy by "<id>@<box>".
        const pos = L.slotFor(layout, box, r.x + dx, r.y + dy, moving, taken);
        M.setPosition(view(), piece === id ? id : id + '@' + box.key, pos);
      }
    });
    if (JSON.stringify(doc) === before) renderBoard();
  }

  // ---------- #183: making room at a box's edge while dragging ----------
  // Resting a dragged card for GROW_DELAY near an edge of a box (inside it, or just outside the board's outer
  // edges) arms that edge: it is marked, and a dashed cell straddles it where the card will go. Dropping then
  // adds a line (top, bottom) or a column (left, right) of cells to the box. Cells line up across the board,
  // so the whole value row (top, bottom) or value column (left, right) gets it, also between other boxes.
  // Moving away from the edge (more than a card's half beyond it, or towards the middle) disarms it.
  const GROW_DELAY = 500;
  const growBand = box => Math.max(14, Math.min(36, box.w / 5, box.h / 5));
  // The edge of a box the point is at: { box, side } or null. Outside the board only the outer edges count.
  function edgeAt(p) {
    let best = null;
    for (const b of layout.boxes.values()) {
      const band = growBand(b);
      if (p.x < b.x - band || p.x > b.x + b.w + band || p.y < b.y - band || p.y > b.y + b.h + band) continue;
      const inside = p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
      const d = { t: Math.abs(p.y - b.y), b: Math.abs(b.y + b.h - p.y), l: Math.abs(p.x - b.x), r: Math.abs(b.x + b.w - p.x) };
      for (const side of ['t', 'b', 'l', 'r']) {
        if (d[side] > band) continue;
        // Just outside a box only counts where no other box is (the board's outer edges); inside one, its own edges.
        if (!inside && L.boxAt(layout, p.x, p.y)) continue;
        const along = side === 't' || side === 'b' ? p.x >= b.x && p.x < b.x + b.w : p.y >= b.y && p.y < b.y + b.h;
        if (!along) continue;
        if (!best || d[side] < best.d) best = { box: b.key, side, d: d[side] };
      }
    }
    return best;
  }
  // Called on every move of a dragged card. Returns the armed edge (to keep its box the target), or null.
  function growStep(p) {
    const d = drag, grabbed = layout.cards.get(d.pieces.get(d.grab));
    if (view().inBox !== 'manual' || !grabbed || grabbed.kind !== 'single' || d.into?.ready) { clearGrow(d); return null; }
    const g = d.grow;
    // Armed: it stays while the pointer is within half a card beyond the edge, or within the band inside it.
    if (g?.armed) {
      const b = layout.boxes.get(g.box), band = growBand(b);
      const out = g.side === 'b' ? p.y - (b.y + b.h) : g.side === 't' ? b.y - p.y : g.side === 'r' ? p.x - (b.x + b.w) : b.x - p.x;
      const reach = g.side === 'b' || g.side === 't' ? layout.cardH / 2 + 12 : layout.cardW / 2 + 12;
      const along = g.side === 't' || g.side === 'b' ? p.x >= b.x - band && p.x < b.x + b.w + band : p.y >= b.y - band && p.y < b.y + b.h + band;
      if (out <= reach && out >= -band && along) { aimGrow(g, b, p); return g; }
      clearGrow(d);
    }
    const at = edgeAt(p);
    if (!at) { if (d.grow) clearGrow(d); return null; }
    if (d.grow && d.grow.box === at.box && d.grow.side === at.side) return null; // still waiting
    clearGrow(d);
    const next = d.grow = { box: at.box, side: at.side, armed: false, c: 0, r: 0 };
    next.timer = setTimeout(() => {
      if (drag !== d || d.grow !== next) return;
      next.armed = true;
      const b = layout.boxes.get(next.box);
      aimGrow(next, b, d.last || p);
      canvas.querySelector('.box.drop-target')?.classList.remove('drop-target');
      canvas.querySelector(`.box[data-box="${CSS.escape(b.key)}"]`)?.classList.add('drop-target');
      d.target = b;
      showCells(b);
      showGrow(next, d.last || p);
    }, GROW_DELAY);
    return null;
  }
  // Which cell along the edge the card goes into: the one nearest the pointer.
  function aimGrow(g, b, p) {
    const SW = layout.cardW + L.G.GAP, SH = layout.cardH + L.G.GAP;
    g.c = Math.max(0, Math.min(b.cols - 1, Math.round((p.x - b.x - b.ox - layout.cardW / 2) / SW)));
    g.r = Math.max(0, Math.min(b.rows - 1, Math.round((p.y - b.y - b.oy - layout.cardH / 2) / SH)));
  }
  function showGrow(g, p) {
    const b = layout.boxes.get(g.box);
    if (!b) return;
    aimGrow(g, b, p);
    const SW = layout.cardW + L.G.GAP, SH = layout.cardH + L.G.GAP, W = layout.cardW, H = layout.cardH;
    let bar = canvas.querySelector('.grow-edge'), ghost = canvas.querySelector('.cell-landing');
    if (!bar) canvas.append(bar = h('div', { class: 'grow-edge' }));
    if (!ghost) canvas.append(ghost = h('div', { class: 'cell-landing' }));
    ghost.classList.add('growing');
    const t = 4;
    if (g.side === 't' || g.side === 'b') {
      const y = g.side === 't' ? b.y : b.y + b.h;
      place(bar, { x: b.x, y: y - t / 2, w: b.w, h: t });
      place(ghost, { x: b.x + b.ox + g.c * SW, y: y - H / 2, w: W, h: H });
    } else {
      const x = g.side === 'l' ? b.x : b.x + b.w;
      place(bar, { x: x - t / 2, y: b.y, w: t, h: b.h });
      place(ghost, { x: x - W / 2, y: b.y + b.oy + g.r * SH, w: W, h: H });
    }
    bar.dataset.side = g.side;
    bar.title = { t: 'A new line of cells above', b: 'A new line of cells below', l: 'A new column of cells on the left', r: 'A new column of cells on the right' }[g.side];
  }
  function clearGrowMarks() { canvas.querySelector('.grow-edge')?.remove(); canvas.querySelector('.cell-landing.growing')?.remove(); }
  function clearGrow(d) { if (d?.grow) { clearTimeout(d.grow.timer); d.grow = null; } clearGrowMarks(); }
  // Top or left: the cards of that value row (column) move one cell down (right), so line (column) 0 is free.
  // Cards that had no place of their own get the one they are shown in, so nothing else moves.
  function shiftForGrow(g, box, except) {
    const v = view(), down = g.side === 't';
    for (const [key, r] of layout.cards) {
      if (key === except || r.kind !== 'single' || !r.slot) continue;
      const b = layout.boxes.get(r.box);
      if (!b || (down ? b.yk !== box.yk : b.xk !== box.xk)) continue;
      M.setPosition(v, key, down ? { c: r.slot.c, r: r.slot.r + 1 } : { c: r.slot.c + 1, r: r.slot.r });
    }
    // Stretched cards across columns in that value row keep their line below the new one.
    if (down) for (const [key, r] of layout.cards) if (r.kind === 'across' && layout.boxes.get(r.box)?.yk === box.yk) M.setSpanPlace(v, key, { row: r.track + 1, span: L.spanSig(layout, r.span) });
  }
  // #154: a new order of the shown values, with each hidden value kept right after the value it followed.
  function withHidden(axisKeys, shown) {
    const full = axisKeys.full;
    if (!full) return shown;
    const set = new Set(axisKeys), lead = [], after = new Map();
    let prev = null;
    for (const k of full) { if (set.has(k)) prev = k; else if (k !== Q.EMPTY) (prev ? (after.get(prev) || after.set(prev, []).get(prev)) : lead).push(k); }
    return [...lead, ...shown.flatMap(k => [k, ...(after.get(k) || [])])];
  }
  function dropHeader(d) {
    const v = view(), prop = M.prop(doc, d.axis === 'x' ? v.x : v.y);
    const keys = (d.axis === 'x' ? layout.xKeys : layout.yKeys).filter(k => k !== Q.EMPTY);
    const from = keys.indexOf(d.key);
    let to = d.index ?? from;
    if (to > from) to--;
    if (from < 0 || to === from) { renderBoard(); return; }
    keys.splice(from, 1);
    keys.splice(Math.min(to, keys.length), 0, d.key);
    change(doc => M.setValueOrder(doc, prop.id, withHidden(d.axis === 'x' ? layout.xKeys : layout.yKeys, keys)));
  }

  function autoScroll(e) {
    const r = scroller.getBoundingClientRect(), edge = 40, step = 18;
    if (e.clientX > r.right - edge) scroller.scrollLeft += step; else if (e.clientX < r.left + edge) scroller.scrollLeft -= step;
    if (e.clientY > r.bottom - edge) scroller.scrollTop += step; else if (e.clientY < r.top + edge) scroller.scrollTop -= step;
  }

  // ---------- card operations ----------
  function addCardInBox(box, point) {
    const v = view();
    let created;
    change(doc => {
      const values = {};
      if (layout.xp && box) values[layout.xp.id] = Q.keyToValue(layout.xp, box.xk);
      if (layout.yp && box) values[layout.yp.id] = Q.keyToValue(layout.yp, box.yk);
      created = newCard(doc, values);
      if (v.inBox === 'manual' && box && point) {
        M.setPosition(view(), created.id, L.slotFor(layout, box, point.x - layout.cardW / 2, point.y - 20));
      }
    });
    selected = new Set([created.id]);
    renderSelection();
    renderPane();
    if (!layout.cards.has(created.id)) toast('The new card is hidden by the filter.');
    else editTitleInline(created.id, { isNew: true });
  }
  function addCard() {
    // New cards go into the box of the selected card, or get property defaults.
    const ref = M.card(doc, [...selected][0]);
    const box = ref ? layout.boxes.get(layout.cards.get(ref.id)?.box) : null;
    addCardInBox(box, null);
  }
  // #177: hiding is a view setting (Save/Revert of the view cover it); the cards are kept.
  function hideSelected() {
    if (!selected.size) return;
    const ids = [...selected], n = ids.length;
    setView(x => M.hideCards(x, ids));
    selected.clear(); renderSelection(); renderPane();
    toast((n === 1 ? 'Card hidden' : n + ' cards hidden') + '. Right-click an empty spot to show ' + (n === 1 ? 'it' : 'them') + ' again.');
  }
  // #177: the hidden cards as menu items: one each (in a submenu) and all together.
  function hiddenCardItems() {
    const ids = (view().hiddenCards || []).filter(id => M.card(doc, id));
    if (!ids.length) return [];
    const byTitle = ids.slice().sort((a, b) => cardTitle(a).localeCompare(cardTitle(b)));
    return [{ label: 'Show hidden cards', sub: byTitle.map(id => ({ label: cardTitle(id).replace(/\n/g, ' '), action: () => { setView(x => M.hideCards(x, [id], false)); selected = new Set([id]); renderSelection(); renderPane(); } })) },
      { label: 'Show all hidden cards (' + ids.length + ')', action: () => setView(x => M.hideCards(x, null)) }];
  }
  // A card that is only linked onto this board is taken off it (it stays where it lives); the others are
  // deleted with everything inside them.
  function deleteSelected() {
    if (!selected.size) return;
    const here = M.boardKey(doc.board), ids = [...selected];
    const linked = ids.filter(id => M.boardKey(M.card(doc, id)?.parent) !== here), gone = ids.filter(id => !linked.includes(id));
    const inside = new Set(gone.flatMap(id => M.descendants(doc, id).map(c => c.id)));
    change(doc => { for (const id of linked) M.unlinkCard(doc, id, doc.board); M.deleteCards(doc, gone); });
    const parts = [];
    if (gone.length) parts.push((gone.length === 1 ? 'Card' : gone.length + ' cards') + ' deleted' + (inside.size ? ' with the ' + inside.size + ' card' + (inside.size > 1 ? 's' : '') + ' inside' : ''));
    if (linked.length) parts.push((linked.length === 1 ? 'A linked card' : linked.length + ' linked cards') + ' taken off this board');
    toast(parts.join('; ') + '. Undo with ' + modKey('Z') + '.');
  }
  // ---- Cards inside cards: moving, copying and linking them to another board ----
  // While cards are dragged: resting on another card for a moment (or pointing at a part of the path at
  // the top) makes it the place they go into when released. Moving on clears it.
  const INTO_DELAY = 600;
  function dropInto(e, p) {
    const crumb = document.elementsFromPoint(e.clientX, e.clientY).find(el => el.matches?.('.crumb[data-board]:not(.here)'));
    const over = crumb ? null : cardAt(p);
    const key = crumb ? 'path:' + crumb.dataset.board : over && !drag.ids.includes(over) ? over : null;
    if (key === (drag.into?.key ?? null)) return;
    clearInto(drag);
    if (!key) return;
    const board = crumb ? crumb.dataset.board || null : over;
    const into = drag.into = { key, board, ready: false };
    const label = 'Put inside ' + boardName(board) + ' · Alt: copy · Alt+Shift: link';
    const show = () => {
      if (drag?.into !== into) return;
      into.ready = true;
      document.body.classList.add('dropping-into');
      const els = crumb ? [crumb] : [...canvas.querySelectorAll(`.card[data-id="${CSS.escape(over)}"]`)];
      for (const el of els) { el.classList.add('drop-into'); el.dataset.into = crumb ? 'Move here' : label; }
    };
    if (crumb) show(); else into.timer = setTimeout(show, INTO_DELAY);
  }
  function clearInto(d) {
    if (!d?.into) return;
    clearTimeout(d.into.timer);
    d.into = null;
    document.body.classList.remove('dropping-into');
    for (const el of document.querySelectorAll('.drop-into')) { el.classList.remove('drop-into'); delete el.dataset.into; }
  }
  const boardName = id => id ? cardTitle(id) : 'Main board';
  // Puts the selected cards (or `ids`) on another board: 'move', 'copy' or 'link'.
  function putCards(mode, board, ids = [...selected]) {
    board = board || null;
    const ok = ids.filter(id => M.canPutInto(doc, id, board));
    if (!ok.length) { toast('A card cannot go inside itself.'); return; }
    let done = [];
    change(doc => {
      if (mode === 'copy') done = M.copyCards(doc, ok, board).map(c => c.id);
      else if (mode === 'link') done = M.linkCards(doc, ok, board);
      else done = M.moveCards(doc, ok, board);
    });
    if (!done.length) { toast(mode === 'link' ? 'Already on ' + boardName(board) + '.' : 'Already there.'); return; }
    const n = done.length === 1 ? '1 card' : done.length + ' cards';
    toast({ move: n + ' moved to ', copy: n + ' copied to ', link: n + ' linked into ' }[mode] + boardName(board) + '. Undo with ' + modKey('Z') + '.');
    if (mode === 'move') { for (const id of done) selected.delete(id); renderSelection(); renderPane(); }
  }
  // Where cards can go: the boards up the path, then the other cards on this board.
  // #182: every card is listed (the menu scrolls), with a filter field on top when the list is long, and
  // a second line (its column and row) so cards with the same title can be told apart.
  function placeMenu(x, y, mode) {
    showMenu(x, y, placeItems(mode));
    placeMenuExtras(mode);
  }
  // The places as menu items (the command bar shows them as a level of its own).
  function placeItems(mode) {
    const ids = [...selected], up = [null, ...M.pathOf(doc).map(c => c.id)].filter(b => M.boardKey(b) !== M.boardKey(doc.board));
    const flat = id => cardTitle(id).replace(/\s+/g, ' ').trim();
    const here = M.boardCards(doc).filter(c => !selected.has(c.id)).sort((a, b) => flat(a.id).localeCompare(flat(b.id)));
    const where = c => [layout.xp, layout.yp].filter(p => p && p.type !== 'level').map(p => Q.label(p, Q.cardKey(p, c))).filter(Boolean).join(' · ');
    const count = new Map();
    for (const c of here) count.set(flat(c.id), (count.get(flat(c.id)) || 0) + 1);
    const seen = new Map(), detail = new Map();
    for (const c of here) {
      if (count.get(flat(c.id)) < 2) continue;
      let d = where(c) || 'no column or row';
      const k = flat(c.id) + '\u0001' + d;
      seen.set(k, (seen.get(k) || 0) + 1);
      detail.set(c.id, d);
    }
    // Still the same (same title, column and row): numbered in board order.
    const twin = new Map();
    for (const c of here) { const d = detail.get(c.id); if (d && seen.get(flat(c.id) + '\u0001' + d) > 1) { const k = flat(c.id) + d; twin.set(k, (twin.get(k) || 0) + 1); detail.set(c.id, d + ' · #' + twin.get(k)); } }
    const label = c => detail.has(c.id) ? h('span', { class: 'menu-two' }, h('span', {}, flat(c.id)), h('span', { class: 'menu-sub' }, detail.get(c.id))) : flat(c.id);
    // #185: a new card to put them in is always first, set off by a thin line.
    return [
      { label: h('span', { class: 'menu-new' }, '+ New card…'), action: () => newCardFor(mode, ids) },
      '-',
      ...up.reverse().map(b => ({ label: '↑ ' + boardName(b), action: () => putCards(mode, b, ids) })),
      ...(up.length && here.length ? ['-'] : []),
      ...here.map(c => ({ label: label(c), sc: M.childrenOf(doc, c.id).length ? String(M.childrenOf(doc, c.id).length) : '', action: () => putCards(mode, c.id, ids) })),
      ...(!up.length && !here.length ? [{ status: 'No other cards here.' }] : [])
    ];
  }
  function placeMenuExtras(mode) {
    const ids = [...selected], verb = { move: 'Move', copy: 'Copy', link: 'Link' }[mode];
    menu.querySelector(':scope > hr')?.classList.add('menu-sep-new');
    menu.querySelector('.menu-new')?.closest('button')?.setAttribute('title', verb + ' ' + (ids.length === 1 ? 'the card' : 'the ' + ids.length + ' cards') + ' into a new card (you name it first)');
    const here = M.boardCards(doc).filter(c => !selected.has(c.id)).length;
    if (here > 12) menuFilter(here);
  }
  // #185: asks for a name, makes a card of that name next to the (first) selected card, and moves, copies or
  // links the selected cards into it, in one step (one Undo). Moving: the new card takes the moved card's place.
  async function newCardFor(mode, ids) {
    if (readOnly) return lockNotice();
    const name = (await ask({ move: 'Move into a new card', copy: 'Copy into a new card', link: 'Link into a new card' }[mode] + ': its name', ''))?.trim();
    if (!name) return;
    const first = ids.map(id => layout.cards.get(id) || [...layout.cards.values()].find(r => r.card === id)).find(Boolean);
    const box = first ? layout.boxes.get(first.box) : null, slot = first?.kind === 'single' ? first.slot : null;
    let made = null, done = [];
    change(doc => {
      const values = { [doc.properties[0].id]: name };
      if (layout.xp && box && layout.xp.type !== 'level') values[layout.xp.id] = Q.keyToValue(layout.xp, box.xk);
      if (layout.yp && box && layout.yp.type !== 'level') values[layout.yp.id] = Q.keyToValue(layout.yp, box.yk);
      made = M.addCard(doc, values);
      if (mode === 'move' && slot && view().inBox === 'manual') M.setPosition(view(), made.id, slot);
      const ok = ids.filter(id => M.canPutInto(doc, id, made.id));
      if (mode === 'copy') done = M.copyCards(doc, ok, made.id).map(c => c.id);
      else if (mode === 'link') done = M.linkCards(doc, ok, made.id);
      else done = M.moveCards(doc, ok, made.id);
    });
    const n = done.length === 1 ? '1 card' : done.length + ' cards';
    toast({ move: n + ' moved into ', copy: n + ' copied into ', link: n + ' linked into ' }[mode] + 'the new card “' + name + '”. Undo with ' + modKey('Z') + '.');
    selected = new Set([made.id]); renderSelection(); renderPane();
  }
  // A filter field at the top of the open menu: typing narrows the list; ↓ goes into it, Enter picks the
  // first one shown, Esc closes the menu.
  function menuFilter(n) {
    const items = [...menu.querySelectorAll(':scope > button')].filter(b => !b.querySelector('.menu-new')); // #185: New card stays
    const input = h('input', { type: 'search', class: 'menu-filter', placeholder: 'Find a card (' + n + ')', 'aria-label': 'Find a card' });
    const shown = () => items.filter(b => !b.hidden);
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      for (const b of items) b.hidden = !!q && !b.textContent.toLowerCase().includes(q);
      for (const hr of menu.querySelectorAll(':scope > hr:not(.menu-sep-new)')) hr.hidden = !!q;
    });
    input.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); closeMenu(); }
      else if (e.key === 'Enter') { e.preventDefault(); shown()[0]?.click(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); shown()[0]?.focus(); }
    });
    menu.addEventListener('keydown', e => {
      const list = shown(), i = list.indexOf(document.activeElement);
      if (i < 0) return;
      // Kept from the board's own keys (arrows move the selection there; Enter opens the card).
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); (e.key === 'ArrowDown' ? list[i + 1] : i ? list[i - 1] : input)?.focus(); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); list[i].click(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); }
    });
    const sep = menu.querySelector(':scope > .menu-sep-new');
    if (sep) sep.after(input); else menu.prepend(input); // #185: below the New card item
    input.focus();
  }
  // Turns a filter switch on or off (a view setting, like the rest of the filter).
  function toggleFilter(k) { setView(x => { if (x.filter[k]) delete x.filter[k]; else x.filter[k] = true; }); }
  // Opens the selected card's board (also when it holds nothing yet: that is how cards are put in it).
  function openSelected() { if (selected.size === 1) goToBoard([...selected][0]); }
  function duplicateSelected() {
    if (!selected.size) return;
    let copies;
    change(doc => { copies = M.duplicateCards(doc, [...selected]); });
    selected = new Set(copies.map(c => c.id));
    renderSelection(); renderPane();
  }
  // Renames a card on the board. Enter (or clicking elsewhere) keeps the new title; Esc cancels (#99).
  // For a card that was just created, Esc removes it again (#98), unless its title was already confirmed.
  // Shows a card in the side panel (opening the panel if it is hidden) with its title ready to edit.
  function openInPane(id, { notes = false } = {}) {
    selected = new Set([id]); clearArrowSel();
    // #148: also when the card was already selected (the pane then keeps its tab, so it is set here).
    paneTab = notes ? 'notes' : 'selected'; // #176: notes open in the Notes tab
    if (document.body.classList.contains('no-pane')) togglePane();
    renderSelection(); renderPane();
    if (notes) {
      // #166: straight into the notes, the caret at the end.
      $('paneBody').querySelector('.notes-host')?.edit?.();
      const ta = $('paneBody').querySelector('.notes-host textarea');
      if (ta) { ta.scrollIntoView({ block: 'nearest' }); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); return; }
    }
    const t = $('paneBody').querySelector('.editor .titlebox');
    if (t) { $('paneBody').scrollTop = 0; t.focus(); t.select(); }
  }
  // #171: a title keeps its line breaks (Shift+Enter); spaces within each line are tidied, empty lines dropped.
  const cleanTitle = s => String(s || '').replace(/\r/g, '').split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
  function editTitleInline(id, { isNew = false } = {}) {
    const el = canvas.querySelector(`.card[data-id="${CSS.escape(id)}"] .title`);
    if (!el) return;
    const card = M.card(doc, id), titleId = doc.properties[0].id;
    el.textContent = card.values[titleId];
    el.contentEditable = 'true';
    el.focus();
    getSelection().selectAllChildren(el);
    let done = false;
    const finish = commit => {
      if (done) return;
      done = true;
      el.contentEditable = 'false';
      if (!commit && isNew) { undo(); return; } // take the new card back out
      const text = cleanTitle(el.innerText);
      if (commit && text !== card.values[titleId]) change(doc => M.setValue(doc, id, titleId, text));
      else renderBoard();
    };
    el.addEventListener('keydown', e => {
      e.stopPropagation();
      // #171: Shift+Enter starts a new line in the title.
      if (e.key === 'Enter' && e.shiftKey) { e.preventDefault(); document.execCommand('insertLineBreak'); return; }
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
    el.addEventListener('blur', () => finish(true), { once: true });
    el.addEventListener('paste', e => {
      e.preventDefault();
      const text = cleanTitle(e.clipboardData?.getData('text/plain') || '');
      if (text) document.execCommand('insertText', false, text);
    });
  }
  // ---------- keyboard: arrows move the selection; Alt+arrows move the selected cards to the next box ----------
  const ARROW_KEYS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  const pieceOf = id => [...layout.cards.entries()].find(([k, r]) => (r.card || k) === id)?.[1];
  function stepSelection(dx, dy) {
    const pieces = [...layout.cards.entries()].map(([k, r]) => ({ id: r.card || k, r, cx: r.x + r.w / 2, cy: r.y + r.h / 2 }));
    if (!pieces.length) return;
    const cur = selected.size ? pieceOf([...selected].pop()) : null;
    let next;
    if (!cur) next = pieces.sort((a, b) => a.r.y - b.r.y || a.r.x - b.r.x)[0];
    else {
      const cx = cur.x + cur.w / 2, cy = cur.y + cur.h / 2;
      // The nearest card in that direction, preferring ones straight ahead.
      const curId = [...selected].pop();
      next = pieces.filter(p => p.id !== curId && (dx ? (p.cx - cx) * dx > 4 : (p.cy - cy) * dy > 4))
        .map(p => ({ p, d: dx ? Math.abs(p.cx - cx) + 3 * Math.abs(p.cy - cy) : Math.abs(p.cy - cy) + 3 * Math.abs(p.cx - cx) }))
        .sort((a, b) => a.d - b.d)[0]?.p;
    }
    if (!next) return;
    selected = new Set([next.id]); clearArrowSel();
    renderSelection(); renderPane(); revealCard(next.id);
  }
  function moveSelected(dx, dy) {
    const axis = dx ? 'x' : 'y', n = dx || dy;
    const prop = axis === 'x' ? layout.xp : layout.yp, keys = axis === 'x' ? layout.xKeys : layout.yKeys;
    if (!prop || prop.type === 'level' || !selected.size) return;
    let moved = 0;
    change(doc => {
      for (const id of selected) {
        const r = pieceOf(id), c = M.card(doc, id);
        if (!r || !c) continue;
        const a = axis === 'x' ? r.span.x0 : r.span.y0, b = axis === 'x' ? r.span.x1 : r.span.y1;
        if (a + n < 0 || b + n >= keys.length) continue;
        const cur = c.values[prop.id];
        M.setValue(doc, id, prop.id, M.isList(prop) ? Q.retag(prop, keys, cur, a, b, a + n, b + n) : Q.shiftValue(prop, keys, cur, a, b, n));
        M.setPosition(view(), id, null);
        moved++;
      }
    });
    if (moved) revealCard([...selected][0]);
  }

  // ---------- keyboard shortcuts (Help → Keyboard shortcuts and Editor shortcuts) ----------
  function shortcutGroups() {
    const m = k => modKey(k), ms = isMac ? '⇧⌘' : 'Ctrl+Shift+';
    return [
      ['General', [[m(','), 'Settings'], ['?', 'Help (outside text fields)'], [m('K'), 'Find any project (in every board file), card, to-do, note, view or command; @ projects only, > commands; Tab: its actions'], [m('Z'), 'Undo'], [ms + 'Z', 'Redo'], [m('S'), 'Save to a file'], [m('O'), 'Open a file']]],
      ['Cards', [[m('I'), 'New card'], ['Double-click a box', 'New card there'], ['Enter or double-click', 'Edit the card in the side panel'], ['F2', 'Rename the card in place'], [m('D'), 'Duplicate'], ['Delete', 'Delete the selection'], [m('A'), 'Select all cards'], ['Esc', 'Clear the selection'], [m('↓'), 'Open the board inside the card'], [m('↑'), 'Back up one level'], ['Rest on a card while dragging', 'Put the cards inside it (Alt: copy, Alt+Shift: link)']]],
      ['Moving', [['← → ↑ ↓', 'Select the next card'], ['Alt + ← → ↑ ↓', 'Move the selected cards to the next box'], ['Paste a list or cells', 'One new card per line or row']]],
      ['Board', [[m('F'), 'Search this board (Esc closes it); This board | All boards in the field, Alt+Enter: all boards'], [ms + 'F', 'Search all boards'], ['Enter / Shift+Enter', 'Next / previous match'], ['Shift-click an arrow', 'Select several arrows'], [m('\\'), 'Swap columns and rows'], [m('+') + ' / ' + m('−'), 'Zoom in / out'], [m('0'), 'Fit to the window'], [m('.'), 'Show or hide the side panel'], [ms + '.', 'Show or hide the projects pane'], [m('P'), 'Jump to a project']]],
      ['Dates', [['Alt + ↓', 'Open the calendar'], ['← → ↑ ↓', 'Day / week'], ['Page Up / Down', 'Month'], ['Enter', 'Pick the day'], ['Tab / Shift+Tab', 'Day, month, year']]]
    ];
  }
  // The notes editor: its keys, the lists that open while typing, and the Markdown it writes.
  function editorShortcutGroups() {
    const m = k => modKey(k);
    return [
      ['Writing', [[m('B'), 'Bold'], [m('I'), 'Italic'], [m('U'), 'Underline'], ['Enter', 'Next item of a list (on an empty item: end the list)'], ['Tab / Shift+Tab', 'Indent / outdent a list item'], ['Shift+Enter', 'New line in a title'], [m('Enter'), 'Keep the notes (as clicking outside does)'], [(isMac ? '⇧⌘' : 'Ctrl+Shift+') + 'Enter', 'Make a task card of the to-do line the caret is on']]],
      ['In the formatted editor', [[(isMac ? '⇧⌘' : 'Ctrl+Shift+') + 'O or ☰', 'Outline: go to a heading (↑ ↓, Enter); drag one in it to move its part'], ['/ at the start of a line', 'Turn the line into a heading, list, checklist, quote, divider or card link; type to filter ("todo" finds Checklist), ↑ ↓ and Enter or Tab'], ['Select text', 'A bar: bold, italic, struck, link, → task'], ['Paste a web address over text', 'Links that text'], ['Paste a card’s title, then Tab', 'Makes it a link to the card'], [m('.'), 'Fold or show the lines under a heading or list item'], ['⋮⋮ beside a line', 'Drag the line (and the lines under it)'], [m('click') , 'Follow a link']]],
      ['Lists while typing', [['[[', 'Cards and boards to link to'], ['@', 'Names to assign a to-do line to'], ['due / sch, then wait', 'A calendar for the due or scheduled date'], ['↑ ↓', 'Choose'], ['Enter or Tab', 'Put it in'], ['→ / ←', 'Look inside a board / back (in the [[ list)'], ['Esc', 'Close the list'], ['Space', 'Close the calendar and keep typing']]],
      ['Formatting marks', [['**bold**', 'Bold'], ['*italic*', 'Italic'], ['~~struck~~', 'Struck through'], ['==highlight==', 'Highlighted'], ['<u>underline</u>', 'Underlined'], ['> quote', 'A quote'], ['# · ## · ###', 'Heading, subheading, small heading'], ['- item', 'Bullet list'], ['1. item', 'Numbered list'], ['[ ] item · [x] item', 'To do · done'], ['---', 'Separator line'], ['[[Card]] · [[Parent › Card]]', 'Link to a card or board'], ['[text](https://…)', 'A web link showing “text”'], ['\\*  \\=  \\<', 'Shows the character as it is'], ['Two spaces or Tab before an item', 'Indent it']]],
      ['On a to-do line', [['@Name', 'Assigned'], ['due 20/12', 'Due date (also: today, tomorrow, friday, 20 Dec)'], ['sch 18/12, 19/12', 'Scheduled dates'], ['→ task (on the line)', 'Make it a task card; → Tasks (N) above the notes makes all of them']]]
    ];
  }
  const shortcutTables = groups => h('div', { class: 'shortcuts' }, groups.map(([name, rows]) => h('section', {}, h('h3', {}, name),
    h('table', {}, rows.map(([key, what]) => h('tr', {}, h('td', {}, h('kbd', {}, key)), h('td', {}, what)))))));

  function selectAll() { selected = new Set(layout.visible.map(c => c.id)); renderSelection(); renderPane(); }

  function swapAxes() { change(doc => { const v = view(); [v.x, v.y] = [v.y, v.x]; }); }


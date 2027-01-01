'use strict';
// Board UI, part 5 of 6 (pane): The side panel: its tabs, search, the Board, Card and Arrows settings, notes and the Notes tab.
// The parts share one set of top-level names and load in order (see index.html); they used to be one file.
  // ---------- right-hand pane ----------
  // The pane has two tabs. Selected shows what is selected, and is named after it: Board (nothing selected:
  // the view's settings, arrow types, calculations and properties), Card, Cards (edited together), Arrow or
  // Arrows (edited together). Notes shows the selected card's notes, or the board's with no card selected.
  // Selecting something on the board shows the Selected tab (the Notes tab stays open while cards are selected).
  let paneTab = 'selected', lastSelection = '';
  function setPaneTab(tab) { paneTab = tab; renderPane(); }
  const PANE_TITLES = { board: 'Board', card: 'Card', cards: 'Cards', arrow: 'Arrow', arrows: 'Arrows' };
  function selectedArrows() {
    const list = doc.connections.filter(k => arrowSel.has(k.id));
    if (list.length !== arrowSel.size) { arrowSel = new Set(list.map(k => k.id)); if (!arrowSel.has(selectedArrow)) selectedArrow = list.at(-1)?.id || null; }
    return list;
  }
  function renderPane() {
    const sel = [...selected].map(id => M.card(doc, id)).filter(Boolean);
    const arrows = selectedArrows();
    const kind = arrows.length > 1 ? 'arrows' : arrows.length ? 'arrow' : sel.length > 1 ? 'cards' : sel.length ? 'card' : 'board';
    const now = arrows.length ? 'a:' + arrows.map(k => k.id).sort().join(',') : sel.map(c => c.id).sort().join(',');
    // #176: the Notes tab stays open while other cards are selected (or none: then it shows the board's notes).
    if (now !== lastSelection && !((paneTab === 'notes' || paneTab === 'files') && !arrows.length)) paneTab = sel.length && boardMeta.tutorial ? 'notes' : 'selected'; // the tutorial's lessons are notes
    lastSelection = now;
    for (const b of document.querySelectorAll('#paneTabs [data-tab]')) {
      const on = b.dataset.tab === paneTab;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on));
    }
    const tabBtn = $('paneTabs').querySelector('[data-tab=selected]');
    tabBtn.querySelector('.tablabel').textContent = PANE_TITLES[kind];
    tabBtn.title = { board: 'The board: view, layout, look, arrows and properties', card: 'The selected card', cards: 'The selected cards: changes apply to all of them',
      arrow: 'The selected arrow', arrows: 'The selected arrows: changes apply to all of them' }[kind];
    const many = kind === 'cards' ? sel.length : kind === 'arrows' ? arrows.length : 0;
    const badge = tabBtn.querySelector('.badge');
    badge.textContent = many || ''; badge.hidden = !many;
    renderViewButton();
    notesDot();
    const content = paneTab === 'notes' ? notesTab(sel) : paneTab === 'files' ? filesTab(sel)
      : kind === 'board' ? settings().board
      : kind === 'arrows' ? arrowsEditor(arrows)
      : kind === 'arrow' ? arrowEditor(arrows[0])
      : cardEditor(sel);
    $('paneBody').replaceChildren(...[traceNotice(), ...content].filter(Boolean));
    for (const ta of $('paneBody').querySelectorAll('.titlebox')) fitHeight(ta);
    fitLabels();
    updateSearchCount();
    renderFilterButton();
  }

  // Several arrows, edited together: a value they don't share shows as "(several)" and is left alone until changed.
  function arrowsEditor(list) {
    const ids = list.map(k => k.id);
    const shared = f => { const all = list.map(f); return all.every(x => x === all[0]) ? all[0] : undefined; };
    const several = () => h('option', { value: '', selected: true, disabled: true }, '(several)');
    const forAll = fn => change(doc => { for (const id of ids) fn(doc, id); });
    const type = shared(k => k.type), label = shared(k => k.label || '');
    const sideSel = key => {
      const cur = shared(k => k[key] || '');
      return h('select', { onchange: e => forAll((doc, id) => M.setConnectionSides(doc.connections.find(c => c.id === id), { [key]: e.target.value || null })) },
        cur === undefined ? several() : null,
        [['', 'Automatic'], ['r', 'Right side'], ['l', 'Left side'], ['t', 'Top'], ['b', 'Bottom']].map(([val, n]) => h('option', { value: val, selected: cur === val }, n)));
    };
    const pick = id => () => { setArrowSel(id); renderBoard(); renderPane(); };
    return [h('section', { class: 'editor' },
      h('div', { class: 'field' }, h('span', { class: 'name' }, 'Type'),
        h('select', { onchange: e => forAll((doc, id) => M.setConnectionType(doc, id, e.target.value)) },
          type === undefined ? several() : null,
          doc.connectionTypes.map(t => h('option', { value: t.id, selected: t.id === type }, t.name)))),
      h('div', { class: 'field' }, h('span', { class: 'name' }, 'Text'),
        h('input', { value: label ?? '', placeholder: label === undefined ? '(several texts)' : 'Text on the arrows', maxLength: 120,
          onchange: e => forAll((doc, id) => M.setConnectionLabel(doc, id, e.target.value)) })),
      h('div', { class: 'field' }, h('span', { class: 'name' }, 'Leaves from'), sideSel('fromSide')),
      h('div', { class: 'field' }, h('span', { class: 'name' }, 'Enters at'), sideSel('toSide')),
      // Reverse and Delete are in the arrows' right-click menu (and the Delete key).
      h('div', { class: 'arrow-list', title: 'Changes apply to all of them. Shift-click (or ⌘/Ctrl-click) an arrow to add it or take it out' }, list.map(k => h('button', { class: 'link', title: 'Select only this arrow', onclick: pick(k.id) }, cardTitle(k.from) + ' → ' + cardTitle(k.to)))))];
  }

  function arrowEditor(k) {
    const goTo = id => () => { clearArrowSel(); selected = new Set([id]); renderBoard(); renderPane(); };
    return [h('section', { class: 'editor' },
      h('div', { class: 'field' }, h('span', { class: 'name' }, 'From'), h('button', { class: 'link', style: { textAlign: 'left' }, onclick: goTo(k.from) }, cardTitle(k.from))),
      h('div', { class: 'field' }, h('span', { class: 'name' }, 'To'), h('button', { class: 'link', style: { textAlign: 'left' }, onclick: goTo(k.to) }, cardTitle(k.to))),
      // #165: the text on the arrow.
      h('div', { class: 'field' }, h('span', { class: 'name' }, 'Text'),
        h('input', { value: k.label || '', placeholder: 'Text on the arrow', maxLength: 120, onchange: e => change(doc => M.setConnectionLabel(doc, k.id, e.target.value), { pane: false }) })),
      M.labelPos(view(), k.id) ? h('div', { class: 'field' }, h('span', { class: 'name' }),
        h('button', { class: 'link small', style: { justifySelf: 'start' }, onclick: () => setView(x => M.setLabelPos(x, k.id, null)) }, 'Reset text position')) : null,
      h('div', { class: 'field' }, h('span', { class: 'name' }, 'Type'),
        h('select', { onchange: e => change(doc => M.setConnectionType(doc, k.id, e.target.value)) },
          doc.connectionTypes.map(t => h('option', { value: t.id, selected: t.id === k.type }, t.name)))),
      // #76: which side of each card the arrow leaves from / enters at.
      ...[['fromSide', 'Leaves from'], ['toSide', 'Enters at']].map(([key, name]) => h('div', { class: 'field' }, h('span', { class: 'name' }, name),
        h('select', { onchange: e => change(doc => { const x = doc.connections.find(c => c.id === k.id); M.setConnectionSides(x, { [key]: e.target.value || null }); }) },
          [['', 'Automatic'], ['r', 'Right side'], ['l', 'Left side'], ['t', 'Top'], ['b', 'Bottom']].map(([v, n]) => h('option', { value: v, selected: (k[key] || '') === v }, n))))))];
    // Reverse and Delete are in the arrow's right-click menu (and the Delete key).
  }

  // ---------- search (#81) ----------
  // Cards whose text matches, in board order (top to bottom, left to right); `current` is the one shown.
  function searchHits() {
    const text = search.text.trim();
    if (!text || !layout) return null;
    const ids = [...layout.cards.values()].filter(r => r.copy === 0).sort((a, b) => a.y - b.y || a.x - b.x).map(r => r.card)
      .filter(id => Q.matches(doc, M.card(doc, id), { text, terms: [] }));
    const hits = new Set(ids);
    hits.order = ids;
    hits.current = ids.length ? ids[((search.index % ids.length) + ids.length) % ids.length] : null;
    return hits;
  }
  // Centres a card in view. Done at the next frame, after the browser has laid out the board anyway
  // (reading the view's size right after a redraw makes it lay everything out an extra time).
  let revealFrame = 0;
  function revealCard(id) {
    cancelAnimationFrame(revealFrame);
    revealFrame = requestAnimationFrame(() => {
      const r = layout.cards.get(id);
      if (!r) return;
      // When this moves the view, the board's scroll handler draws the newly visible part.
      scroller.scrollLeft = (r.x + r.w / 2) * zoom + 24 - scroller.clientWidth / 2;
      scroller.scrollTop = (r.y + r.h / 2) * zoom + 24 - scroller.clientHeight / 2;
    });
  }
  const searchLabel = now => now ? (now.order.length ? (now.order.indexOf(now.current) + 1) + ' of ' + now.order.length : 'No matches') : '';
  function updateSearchCount() {
    $('searchCount').textContent = searchLabel(searchHits());
    $('searchRow').classList.toggle('has-query', !!search.text.trim());
  }
  function searchStep(d) { search.index += d; paint(); const now = searchHits(); if (now?.current) revealCard(now.current); updateSearchCount(); }
  function setSearch(text) {
    search = { text, index: 0 };
    paint();
    const now = searchHits();
    if (now?.current) revealCard(now.current);
    updateSearchCount();
  }
  // Search sits in the top bar and works as in YTNH: a magnifier that grows into a field when clicked (or
  // Ctrl/⌘ F), and shrinks back into it when emptied and left, on Esc, or when the board is clicked (which also
  // clears the search, so the clicked card is simply selected).
  const searchOpen = () => $('searchRow').classList.contains('search-expanded');
  function openSearch() {
    $('searchRow').classList.add('search-expanded');
    $('searchBtn').setAttribute('aria-expanded', 'true');
    $('searchInput').tabIndex = 0;
    $('searchInput').focus({ preventScroll: true }); $('searchInput').select();
  }
  function closeSearch() {
    $('searchRow').classList.remove('search-expanded');
    $('searchBtn').setAttribute('aria-expanded', 'false');
    $('searchInput').tabIndex = -1;
    if ($('searchInput').value) { $('searchInput').value = ''; setSearch(''); }
    if (document.activeElement === $('searchInput')) $('searchInput').blur();
  }
  $('searchBtn').onclick = openSearch;
  // This board | All boards: all boards are searched on the search page (with its filters), opened with Enter.
  // Alt+Enter searches all boards from This board too. Back to This board after a restart.
  let searchAll = false;
  function setSearchScope(all) {
    searchAll = all;
    const b = $('searchScope'), i = $('searchInput');
    b.textContent = all ? 'All boards' : 'This board';
    b.setAttribute('aria-pressed', String(all)); b.setAttribute('aria-label', 'Search in: ' + b.textContent.toLowerCase());
    $('searchRow').classList.toggle('search-all', all);
    i.placeholder = all ? 'Search all boards (Enter)' : 'Search cards';
    setSearch(all ? '' : i.value);
    if (all) $('searchRow').classList.toggle('has-query', !!i.value.trim());
    i.focus({ preventScroll: true });
  }
  const searchAllBoards = () => { const q = $('searchInput').value.trim(); closeSearch(); openSearchPage(q); };
  $('searchScope').addEventListener('pointerdown', e => e.preventDefault()); // the field keeps the focus
  $('searchScope').onclick = () => setSearchScope(!searchAll);
  $('searchInput').addEventListener('input', e => { if (!searchAll) setSearch(e.target.value); else $('searchRow').classList.toggle('has-query', !!e.target.value.trim()); });
  $('searchInput').addEventListener('keydown', e => {
    if (e.key === 'Enter' && (searchAll || e.altKey)) { e.preventDefault(); searchAllBoards(); }
    else if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); if (!searchAll) searchStep(e.shiftKey ? -1 : 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); if (!searchAll) searchStep(-1); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSearch(); $('searchBtn').focus({ preventScroll: true }); }
  });
  // Left empty: back to the magnifier (a moment later, so a click on ▲▼ or ✕ still lands).
  $('searchInput').addEventListener('blur', () => setTimeout(() => {
    if (searchOpen() && !$('searchInput').value && !$('searchRow').contains(document.activeElement)) closeSearch();
  }, 150));
  // A click on the board ends the search (as in YTNH), once the click has done its own work.
  scroller.addEventListener('pointerdown', () => {
    if (!searchOpen()) return;
    addEventListener('pointerup', () => setTimeout(() => { if (searchOpen()) closeSearch(); }, 0), { once: true, capture: true });
  }, true);
  for (const b of document.querySelectorAll('#paneTabs [data-tab]')) b.onclick = () => setPaneTab(b.dataset.tab);
  $('searchPrev').onclick = () => searchStep(-1);
  $('searchNext').onclick = () => searchStep(1);
  $('searchClear').onclick = () => { $('searchInput').value = ''; setSearch(''); $('searchInput').focus(); };

  // A folding section of the pane, like YTNH's section labels. Which ones are folded is remembered.
  const FOLDED_DEFAULT = ['look', 'props']; // the Arrows tab's sections start open
  const folded = new Set(JSON.parse(localStorage.getItem('board.folded') || 'null') || FOLDED_DEFAULT);
  // Sections added later that start closed (kept apart, so boards opened before keep their folds as they were).
  const CLOSED_FIRST = new Set(['textlines', 'layoutmore', 'cardshow']);
  const opened = new Set(JSON.parse(localStorage.getItem('board.opened') || '[]'));
  function fold(key, label, extra, ...body) {
    const isOpen = () => CLOSED_FIRST.has(key) ? opened.has(key) : !folded.has(key);
    const content = h('div', { class: 'secbody', hidden: !isOpen() }, ...body);
    const head = h('button', { class: 'sechead', 'aria-expanded': String(isOpen()), onclick: () => {
      const open = !isOpen();
      if (CLOSED_FIRST.has(key)) { if (open) opened.add(key); else opened.delete(key); localStorage.setItem('board.opened', JSON.stringify([...opened])); }
      else { if (open) folded.delete(key); else folded.add(key); localStorage.setItem('board.folded', JSON.stringify([...folded])); }
      head.setAttribute('aria-expanded', String(open));
      content.hidden = !open;
    } });
    head.innerHTML = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    head.append(label);
    if (extra) head.append(extra);
    return h('section', {}, head, content);
  }
  // A strip of segments under the tab shows one part of it at a time (Layout, Cards, Text, Arrows; Values,
  // Contents, Arrows, Look). The last one picked is remembered for each tab.
  const segPick = JSON.parse(localStorage.getItem('board.segments') || '{}');
  function segments(key, items, def) {
    const ids = items.map(i => i[0]);
    let cur = ids.includes(segPick[key]) ? segPick[key] : def;
    const body = h('div', { class: 'segbody', role: 'tabpanel' });
    const strip = h('div', { class: 'segstrip', role: 'tablist', 'aria-label': 'Part of the panel' });
    const show = id => {
      cur = id; body.dataset.seg = id;
      for (const b of strip.children) { const on = b.dataset.seg === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
      body.replaceChildren(...[items.find(i => i[0] === id)[2]()].flat(Infinity).filter(Boolean));
      if (body.isConnected) fitLabels();
    };
    strip.append(...items.map(([id, label]) => h('button', { role: 'tab', 'data-seg': id, onclick: () => {
      segPick[key] = id; localStorage.setItem('board.segments', JSON.stringify(segPick)); show(id);
    } }, label)));
    show(cur);
    return [strip, body];
  }
  // Labels stay on one line: the label column is as wide as the longest label shown (76–140 px, at most 40% of the
  // panel). A longer one
  // is cut with "…" and shows in full on hover.
  const PANE_LABEL_MIN = 76, PANE_LABEL_MAX = 140;
  function fitLabels() {
    const pane = $('paneBody');
    const els = [...pane.querySelectorAll('.editor .field > .name, .row > label:first-child')].filter(el => !el.querySelector('input, select, button') && getComputedStyle(el.parentNode).gridTemplateColumns.split(' ').length > 1);
    if (!els.length) return;
    const font = getComputedStyle(els[0]).font;
    const widths = els.map(el => measure(el.textContent.trim(), font));
    const max = Math.max(PANE_LABEL_MIN, Math.min(PANE_LABEL_MAX, pane.clientWidth * 0.4)); // a narrow panel keeps room for the values
    const w = Math.round(Math.min(max, Math.max(PANE_LABEL_MIN, Math.max(...widths) + 2)));
    pane.style.setProperty('--label-w', w + 'px');
    els.forEach((el, i) => {
      const cut = widths[i] + 2 > w, text = el.textContent.trim();
      if (el.dataset.tip === undefined) el.dataset.tip = el.title || '';
      el.title = cut ? text + (el.dataset.tip ? '\n' + el.dataset.tip : '') : el.dataset.tip;
    });
  }
  // A small heading inside a segment.
  const subhead = (label, ...extra) => h('div', { class: 'subhead' }, h('span', {}, label), ...extra);

  function calcSection(v) {
    const numbers = doc.properties.filter(p => p.type === 'number');
    const c = v.calc;
    const set = patch => setView(x => { x.calc = { ...x.calc, ...patch }; });
    const enable = h('input', { type: 'checkbox', class: 'switch', checked: !!c, disabled: !numbers.length, 'aria-label': 'Calculate along arrows',
      title: numbers.length ? 'Add up or find the longest path of a number along arrows, e.g. durations for a PERT chart' : 'Needs a number property (Board settings → Properties)',
      onchange: e => setView(x => { x.calc = e.target.checked ? { prop: numbers[0].id, arrows: x.arrowType, mode: 'max', dir: 'forward' } : null; }) });
    const body = c ? [
      h('div', { class: 'row' }, h('label', {}, 'Number'), h('select', { onchange: e => set({ prop: e.target.value }) }, numbers.map(p => h('option', { value: p.id, selected: p.id === c.prop }, p.name))), h('span')),
      h('div', { class: 'row' }, h('label', {}, 'Arrows'), h('select', { onchange: e => set({ arrows: e.target.value }) }, doc.connectionTypes.map(t => h('option', { value: t.id, selected: t.id === c.arrows }, t.name))), h('span')),
      h('div', { class: 'row' }, h('label', {}, 'Method'), h('select', { onchange: e => set({ mode: e.target.value }) },
        [['max', 'Longest path (PERT)'], ['sum', 'Roll-up sum'], ['min', 'Shortest path']].map(([m, n]) => h('option', { value: m, selected: m === c.mode }, n))), h('span')),
      h('div', { class: 'row' }, h('label', {}, 'Flow'), h('select', { onchange: e => set({ dir: e.target.value }) },
        [['forward', 'Along the arrows'], ['backward', 'Against the arrows']].map(([d, n]) => h('option', { value: d, selected: d === c.dir }, n))), h('span')),
      calcResult ? h('p', { class: 'small muted', style: { margin: '4px 0' } }, 'Largest result: ' + Q.formatNumber(calcResult.largest)
        + (calcResult.cycles ? ' · ' + calcResult.cycles + ' card' + (calcResult.cycles > 1 ? 's are' : ' is') + ' in or after a cycle (∞)' : '')) : null,
      c.mode === 'max' && calcResult?.critical?.size ? h('button', { class: 'link small', style: { alignSelf: 'flex-start' }, onclick: () => { selected = new Set(calcResult.critical); renderSelection(); renderPane(); } }, 'Select critical path') : null
    ] : [];
    return [subhead('Calculate along arrows'), h('div', { class: 'row' }, h('label', {}, 'Calculate'), h('span', { class: 'checkcell' }, enable), h('span')), ...body];
  }


  // How an arrow type looks: its colour, line style and arrowheads, drawn small.
  function arrowSample(t) {
    const id = 'sample-' + t.id, color = arrowColors()(t);
    const head = `<marker id="${id}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="5" markerHeight="5" markerUnits="strokeWidth" orient="auto-start-reverse"><path d="M0,1 L10,5 L0,9 z" fill="${color}"/></marker>`;
    const el = document.createElement('span');
    el.className = 'arrow-sample';
    el.title = (color !== t.color ? 'Shown lighter or darker so it stays visible in this theme. ' : '') + (t.dash === 'solid' ? 'Solid' : t.dash === 'dashed' ? 'Dashed' : 'Dotted') + ' line, ' + (t.heads === 'both' ? 'arrowheads at both ends' : 'arrowhead at one end');
    el.innerHTML = `<svg viewBox="0 0 44 12" width="44" height="12" aria-hidden="true"><defs>${head}</defs><path d="M3 6 H40" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-dasharray="${DASH[t.dash] || ''}" fill="none" marker-end="url(#${id})"${t.heads === 'both' ? ` marker-start="url(#${id})"` : ''}/></svg>`;
    return el;
  }
  // How this view shows the arrows (each type shown, faded or hidden; their text; the type new arrows get).
  // What the types are (name, colour, line, arrowheads) is in Board settings.
  // opts.omit: parts a host leaves out ('calc': calculations along arrows).
  function arrowsSection(v, opts = {}) {
    const EYE = [['show', '●', 'Show'], ['fade', '◐', 'Fade'], ['hide', '○', 'Hide']];
    const rows = doc.connectionTypes.map(t => h('div', { class: 'row', 'data-k': 'arrow-type' },
      h('label', { title: t.name }, t.name),
      h('div', { class: 'inline typectl' }, arrowSample(t), h('div', { class: 'eye', role: 'radiogroup', 'aria-label': t.name + ' arrows in this view' }, EYE.map(([o, glyph, name]) => {
        const on = arrowVis(v, t.id) === o;
        return h('button', { role: 'radio', 'aria-checked': String(on), class: on ? 'on' : '', title: name + ' ' + t.name + ' arrows in this view', 'aria-label': name,
          onclick: () => setView(x => { x.arrows[t.id] = o; }) }, glyph);
      }))), h('span')));
    return [...rows,
      // #165: text on arrows in this view: always, only on hover (and for the selected arrow), or never.
      h('div', { class: 'row', 'data-k': 'arrow-text', 'data-half': true }, h('label', {}, 'Text'), h('select', { 'aria-label': 'Text on arrows', onchange: e => setView(x => { if (e.target.value === 'show') delete x.arrowLabels; else x.arrowLabels = e.target.value; }) },
        [['show', 'Show'], ['hover', 'On hover'], ['hide', 'Hide']].map(([o, n]) => h('option', { value: o, selected: (v.arrowLabels || 'show') === o }, n))), h('span')),
      h('div', { class: 'row', 'data-k': 'arrow-new', 'data-half': true }, h('label', { title: 'Drag a dot on a card’s edge to another card; drop on an empty spot to make a new card' }, 'New'),
        h('select', { 'aria-label': 'Type for new arrows', title: 'Type for new arrows. Drag a dot on a card’s edge to another card; drop on an empty spot to make a new card', onchange: e => setView(x => { x.arrowType = e.target.value; }) },
          doc.connectionTypes.map(t => h('option', { value: t.id, selected: t.id === v.arrowType }, t.name + ' arrows'))),
        h('button', { class: 'ib', 'aria-label': 'Arrow types', title: 'Arrow types: names, colours, lines and arrowheads (Board settings)', onclick: () => boardSettingsDialog('arrows') }, '⚙')),
      arrowCrossings ? h('p', { class: 'small', style: { margin: '6px 0 0', color: 'var(--danger)' } }, '⚠ ' + arrowCrossings + ' arrow' + (arrowCrossings > 1 ? 's' : '') + ' cannot avoid a card and ' + (arrowCrossings > 1 ? 'are' : 'is') + ' drawn dashed there. Moving cards apart gives them a way around.') : null,
      ...(opts.omit?.includes('calc') ? [] : calcSection(v))];
  }



  const propOptions = (current, filter = () => true, none = 'None') => [
    h('option', { value: '', selected: !current }, none),
    ...doc.properties.filter(filter).map(p => h('option', { value: p.id, selected: p.id === current }, p.name))
  ];
  const setView = (fn, repaint = true) => change(doc => fn(view()), { pane: repaint });

  // "Tracing arrows from …" with a Stop button, shown on top of every tab while tracing.
  const traceNotice = () => traced() ? h('div', { class: 'notice' }, h('span', {}, 'Tracing arrows from “' + cardTitle(trace.id) + '”'),
    h('button', { onclick: () => { trace = null; renderBoard(); renderPane(); } }, 'Stop')) : null;
  // opts (for a host such as YTNH): segments, the sub-tabs to show; omit, parts left out ('totals', 'tidy', 'lines').
  function settings(opts = {}) {
    const v = view(), omit = new Set(opts.omit || []);
    // Layout
    const axisOk = () => true; // tags make linked copies when a card's tags are not next to each other
    // Columns/rows can also be the steps along an arrow type (flows, trees, PERT charts).
    const axisOptions = current => [...propOptions(current, axisOk),
      h('optgroup', { label: 'Steps along arrows' }, doc.connectionTypes.map(t => h('option', { value: Q.ARROW_AXIS + t.id, selected: current === Q.ARROW_AXIS + t.id }, t.name + ' arrows')))];
    const layoutRows = [
      h('div', { class: 'row' }, h('label', {}, 'Columns'), h('select', { onchange: e => setView(x => { x.x = e.target.value || null; }) }, axisOptions(v.x)), h('span')),
      h('div', { class: 'row' }, h('label', {}, 'Rows'), h('select', { onchange: e => setView(x => { x.y = e.target.value || null; }) }, axisOptions(v.y)),
        h('button', { class: 'ib', 'aria-label': 'Swap columns and rows', title: 'Swap columns and rows (' + modKey('\\') + ')', onclick: swapAxes }, ICON.swap)),
      // Date axes can be grouped into weeks, months, quarters or years (a setting of the property).
      ...[M.prop(doc, v.x), M.prop(doc, v.y)].filter((p, i, all) => p && p.type === 'date' && all.indexOf(p) === i).map(p =>
        h('div', { class: 'row', 'data-k': 'group', 'data-half': true }, h('label', { title: p.name }, 'Group'), h('select', { title: 'Group ' + p.name + ' by', onchange: e => change(doc => M.updateProperty(doc, p.id, { bin: e.target.value })) },
          M.BINS.map(b => h('option', { value: b, selected: p.bin === b }, p.name + ' by ' + b))), h('span'))),
      h('div', { class: 'row', 'data-k': 'inbox', 'data-half': true }, h('label', {}, 'In box'), h('select', { onchange: e => setView(x => { x.inBox = e.target.value; }) },
        h('option', { value: 'manual', selected: v.inBox === 'manual' }, 'Manual'),
        doc.properties.map(p => h('option', { value: p.id, selected: v.inBox === p.id }, 'Sort by ' + p.name))),
        v.inBox === 'manual' && !omit.has('tidy') ? h('button', { title: 'Forget manual positions in this layout and pack the cards', onclick: () => setView(x => { delete x.positions[M.positionKey(x)]; }) }, 'Tidy') : h('span')),
      omit.has('totals') ? null : h('div', { class: 'row' }, h('label', {}, 'Totals'), h('select', { onchange: e => setView(x => { x.total = e.target.value || null; }) },
        propOptions(v.total, p => p.type === 'number').map((o, i) => i === 0 ? [o, h('option', { value: M.COUNT, selected: v.total === M.COUNT }, 'Number of cards')] : o)), h('span')),
      // #105: which header parts are shown; #152: frozen headers; columns or rows with no shown card hidden.
      h('div', { class: 'row chiprow', 'data-k': 'headers' }, h('label', {}, 'Headers'), h('div', { class: 'chips' },
        [['xName', 'Col name', 'column name'], ['xValues', 'Col values', 'column values'], ['yName', 'Row name', 'row name'], ['yValues', 'Row values', 'row values']].map(([k, n, long]) => {
          const shown = !v.headers?.hidden?.[k];
          return h('button', { class: 'chip' + (shown ? ' on' : ''), 'aria-pressed': String(shown), title: (shown ? 'Hide the ' : 'Show the ') + long, onclick: () => setHeaderHidden(k, shown) }, n);
        })), h('span')),
      h('div', { class: 'row chiprow', 'data-k': 'freeze', 'data-half': true }, h('label', {}, 'Freeze'), h('div', { class: 'chips' },
        [['x', 'Columns', 'column headers'], ['y', 'Rows', 'row headers']].map(([k, n, long]) => {
          const on = !!v.freeze?.[k];
          return h('button', { class: 'chip' + (on ? ' on' : ''), 'aria-pressed': String(on), title: on ? 'Unfreeze the ' + long : 'Keep the ' + long + ' in view while scrolling', onclick: () => setView(x => {
            const next = { x: !!x.freeze?.x, y: !!x.freeze?.y, [k]: !on };
            if (next.x || next.y) x.freeze = next; else delete x.freeze;
          }) }, n);
        })), h('span')),
      h('div', { class: 'row chiprow', 'data-k': 'hideempty', 'data-half': true }, h('label', {}, 'Hide empty'), h('div', { class: 'chips' },
        [['x', 'Columns'], ['y', 'Rows']].map(([k, n]) => {
          const on = !!v.hideEmpty?.[k];
          return h('button', { class: 'chip' + (on ? ' on' : ''), 'aria-pressed': String(on), title: (on ? 'Show' : 'Hide') + ' ' + n.toLowerCase() + ' that have no cards', onclick: () => setView(x => {
            const next = { x: !!x.hideEmpty?.x, y: !!x.hideEmpty?.y, [k]: !on };
            if (next.x || next.y) x.hideEmpty = next; else delete x.hideEmpty;
          }) }, n);
        })), h('span'))];

    // Colour
    const cp = M.prop(doc, v.color);
    const swatches = h('div', { class: 'swatches wrap' });
    if (cp) {
      const keys = Q.axisKeys(cp, M.boardCards(doc)).filter(k => k !== Q.EMPTY).slice(0, 40);
      for (const k of keys) {
        swatches.append(h('label', { class: 'swatch' },
          h('input', { type: 'color', value: toHex(Q.colorOf(cp, k)), onchange: e => change(doc => M.setColor(doc, cp.id, k, e.target.value)) }),
          h('span', { class: 'sname', title: Q.label(cp, k) }, Q.label(cp, k))));
      }
      if (Object.keys(cp.colors).length) swatches.append(h('button', { class: 'ib', title: 'Reset colours', 'aria-label': 'Reset colours', onclick: () => change(doc => M.updateProperty(doc, cp.id, { colors: {} })) }, '↺'));
    }
    const swatchRow = h('div', { class: 'row', 'data-k': 'swatches' }, h('span'), swatches, h('span'));
    const colorRows = [
      h('div', { class: 'row', 'data-k': 'colour', 'data-half': true }, h('label', {}, 'Colour'), h('select', { 'aria-label': 'Colour by', onchange: e => setView(x => { x.color = e.target.value || null; }) }, propOptions(v.color, p => p.type !== 'tags') /* #158: several values colour by the first */), h('span')),
      cp ? swatchRow : null];

    // Colour and what is shown on cards
    // #115: text sizes for the parts of the board.
    const SIZES = [9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32];
    const f = L.viewFonts(v);
    const sizeRow = (key, label) => h('div', { class: 'row', 'data-k': 'font-' + key, 'data-half': true }, h('label', {}, label), h('select', { class: 'narrow', 'aria-label': label + ' text size', title: label + ' (default ' + L.FONTS[key] + ' px)', onchange: e => setView(x => {
      const n = Number(e.target.value), next = { ...(x.fonts || {}) };
      if (n === L.FONTS[key]) delete next[key]; else next[key] = n;
      if (Object.keys(next).length) x.fonts = next; else delete x.fonts;
    }) }, SIZES.map(n => h('option', { value: n, selected: n === f[key] }, n + ' px'))), h('span'));
    const textRows = [subhead('Text sizes'),
      sizeRow('axis', 'Names'), sizeRow('head', 'Headers'), sizeRow('title', 'Titles'), sizeRow('field', 'Values'),
      sizeRow('notes', 'Notes'), sizeRow('total', 'Totals'), sizeRow('arrow', 'Arrows')];
    // #142: the lines between rows and columns.
    const gl = L.gridLines(v);
    const setLines = (key, val) => setView(x => {
      const next = { ...(x.lines || {}) };
      if (val === L.LINES[key]) delete next[key]; else next[key] = val;
      if (Object.keys(next).length) x.lines = next; else delete x.lines;
    });
    const themeLine = themeColor('--line', '#c5c8ca');
    const lineRows = [subhead('Lines between rows and columns'),
      h('div', { class: 'row' }, h('label', {}, 'Thickness'), h('select', { class: 'narrow', 'aria-label': 'Line thickness', onchange: e => setLines('width', Number(e.target.value)) },
        [0, 1, 2, 3, 4, 5, 6].map(n => h('option', { value: n, selected: n === gl.width }, n ? n + ' px' : 'None'))), h('span')),
      h('div', { class: 'row' }, h('label', {}, 'Type'), h('select', { 'aria-label': 'Line type', onchange: e => setLines('style', e.target.value) },
        L.LINE_STYLES.map(s => h('option', { value: s, selected: s === gl.style }, s[0].toUpperCase() + s.slice(1)))), h('span')),
      h('div', { class: 'row' }, h('label', {}, 'Colour'), h('div', { class: 'inline' },
        h('input', { type: 'color', value: gl.color || themeLine, 'aria-label': 'Line colour', title: 'Shown lighter or darker when needed so it stays visible in both themes', style: { flex: 'none', width: '34px', height: '26px', padding: '1px 2px' }, onchange: e => setLines('color', e.target.value.toLowerCase()) }),
        gl.color ? h('button', { class: 'link small', onclick: () => setLines('color', null) }, 'Theme colour') : h('span', { class: 'muted small' }, 'Theme colour')), h('span'))];
    const cardRows = [...colorRows,
      h('div', { class: 'row', 'data-k': 'size', 'data-half': true }, h('label', {}, 'Size'), h('select', { 'aria-label': 'Card size', onchange: e => setView(x => { if (e.target.value === 'normal') delete x.cardSize; else x.cardSize = e.target.value; }) },
        h('option', { value: 'normal', selected: !v.cardSize }, 'Normal'),
        h('option', { value: 'compact', selected: v.cardSize === 'compact' }, 'Compact: titles only'),
        h('option', { value: 'full', selected: v.cardSize === 'full' }, 'Complete title'),
        h('option', { value: 'all', selected: v.cardSize === 'all' }, 'Full: title and all values')), h('span')),
      ...showOnRows('Show', {
        // #136: the title can be hidden too (compact cards always show it).
        isOn: key => key === 'title' ? !v.hideTitle : key === 'names' ? !v.hideNames : key === 'notes' ? !!v.showNotes : v.labels.includes(key),
        toggle: key => setView(x => {
          if (key === 'title') { if (x.hideTitle) delete x.hideTitle; else x.hideTitle = true; }
          else if (key === 'names') { if (x.hideNames) delete x.hideNames; else x.hideNames = true; }
          else if (key === 'notes') { if (x.showNotes) delete x.showNotes; else x.showNotes = true; }
          else x.labels = x.labels.includes(key) ? x.labels.filter(i => i !== key) : doc.properties.filter(q => q.id === key || x.labels.includes(q.id)).map(q => q.id);
        }),
        dateOf: id => v.dates?.[id] || '',
        setDate: (id, fmt) => setView(x => { const d = { ...(x.dates || {}) }; if (fmt) d[id] = fmt; else delete d[id]; if (Object.keys(d).length) x.dates = d; else delete x.dates; })
      })];

    const traceSection = traceNotice();
    // Most used first. What the whole file shares (properties, arrow types) is in Board settings.
    const settingsLink = h('button', { class: 'settings-link', title: 'Properties and arrow types of the whole file', onclick: () => boardSettingsDialog('props') }, '⚙ Board settings');
    // #188: Board settings is pinned to the bottom left of the panel, above the status bar, on every sub-tab;
    // it stays in view however long the sub-tab is (the settings scroll behind it).
    const [strip, segBody] = segments('board', [['layout', 'Layout', () => layoutRows], ['cards', 'Cards', () => cardRows],
      ['text', 'Text', () => omit.has('lines') ? textRows : [...textRows, ...lineRows]], ['arrows', 'Arrows', () => arrowsSection(v, opts)]].filter(s => !opts.segments || opts.segments.includes(s[0])), 'layout');
    settingsLink.classList.add('pane-foot');
    return { trace: traceSection, board: [strip, segBody, settingsLink] };
  }


  // ---------- the view: a dropdown in the top bar, after the path ----------
  // It names the current view and shows a dot while the view has changes that are not saved. Its menu switches
  // views and saves, undoes, copies, renames or deletes the current one.
  function renderViewButton() {
    const v = view(), btn = $('viewBtn');
    btn.querySelector('.vname').textContent = v.name;
    btn.querySelector('.vdot').hidden = !M.isModified(v);
    btn.setAttribute('aria-label', 'View: ' + v.name + (M.isModified(v) ? ' (changed)' : ''));
  }
  // "Save as a new view": its name, and Just for me (only you see it, by your name in Settings → General;
  // asked for here when it is not set yet). Resolves to { name, owner } or null.
  function askNewView(reverting, value, mine) {
    return new Promise(resolve => {
      const names = S.yourNames();
      const input = h('input', { value, style: { width: '100%' }, 'aria-label': 'Name of the view' });
      const who = h('input', { value: '', placeholder: 'Your name, e.g. Alper E.', 'aria-label': 'Your name', style: { width: '100%' } });
      const whoRow = h('div', { class: 'jfm-name', hidden: true }, who, h('div', { class: 'muted small' }, 'Kept in Settings → General, as it is written in Assigned.'));
      const box = h('input', { type: 'checkbox', checked: mine, onchange: () => { whoRow.hidden = !box.checked || !!names.length; } });
      whoRow.hidden = !mine || !!names.length;
      const form = h('form', { method: 'dialog', onsubmit: () => { dialog.returnValue = 'ok'; } },
        h('h2', {}, 'Save as a new view'),
        reverting ? h('p', { class: 'muted small' }, '“' + reverting + '” goes back to how it was saved.') : null,
        input,
        h('label', { class: 'jfm', title: 'Only you see this view; others who open the file do not' }, box, ' Just for me', names.length ? h('span', { class: 'muted small' }, ' (' + names[0] + ')') : null),
        whoRow,
        h('div', { class: 'buttons' }, h('div', { class: 'right' }, h('button', { type: 'button', onclick: () => dialog.close('cancel') }, 'Cancel'), h('button', { class: 'primary', value: 'ok' }, 'Save'))));
      openDialog([form], rv => {
        const name = input.value.trim();
        if (rv !== 'ok' || !name) return resolve(null);
        if (!box.checked) return resolve({ name });
        let owner = names[0];
        if (!owner) { owner = who.value.replace(/\s+/g, ' ').trim(); if (owner) S.yourNames([owner]); }
        resolve({ name, owner: owner || undefined });
      });
      input.select();
    });
  }
  function viewMenu() {
    const v = view(), modified = M.isModified(v), r = $('viewBtn').getBoundingClientRect();
    showMenu(r.left, r.bottom + 4, [
      ...M.viewsFor(doc, S.yourNames()).map(x => ({ label: x.name + (x.owner ? '  · just for me' : ''), title: x.owner ? 'Only ' + x.owner + ' sees this view' : '', sc: x.id === v.id ? (modified ? 'changed  ✓' : '✓') : '', action: () => change(doc => { doc.activeView = x.id; }) })),
      '-',
      { label: 'Save changes to “' + v.name + '”', title: 'Saved views are shared by every board in this file', disabled: !modified, action: () => setView(x => M.saveView(doc, x)) },
      { label: 'Undo changes', disabled: !modified, action: () => setView(x => M.revertView(x)) },
      { label: 'Save as a new view…', action: async () => { const r = await askNewView(modified ? v.name : '', v.name + ' copy', !!v.owner); if (r) change(doc => M.saveViewAs(doc, r.name, { owner: r.owner })); } },
      '-',
      { label: 'Rename this view…', action: async () => { const n = await ask('Rename view', v.name); if (n) change(doc => M.renameView(doc, v.id, n)); } },
      { label: 'Delete this view', title: 'From every board in this file', disabled: doc.views.length < 2, action: () => change(doc => M.deleteView(doc, v.id)) }
    ]);
  }
  $('viewBtn').onclick = viewMenu;

  // ---------- filter: the funnel in the top bar ----------
  // The funnel shows how many filters are on (the text, each condition, Hide inactive, Hide repeating) and
  // opens a popup with them. The popup is rebuilt only when the filter itself changes, so a condition being
  // written is not lost when the board redraws.
  const filterCount = f => (f.text.trim() ? 1 : 0) + f.terms.length + (f.hideInactive ? 1 : 0) + (f.hideRepeating ? 1 : 0);
  let filterPopKey = '';
  const filterKey = () => { const v = view(); return v.id + '|' + JSON.stringify(v.filter) + '|' + doc.properties.map(p => p.id + p.name).join(); };
  function renderFilterButton() {
    const n = filterCount(view().filter), btn = $('filterBtn'), b = btn.querySelector('.fbadge');
    b.textContent = n || ''; b.hidden = !n; btn.classList.toggle('filtering', !!n);
    btn.title = (n ? n + (n > 1 ? ' filters are' : ' filter is') + ' on' : 'Filter cards') + ' (Alt+Shift+D: hide inactive, Alt+Shift+R: hide repeating)';
    if (!$('filterPop').hidden && filterKey() !== filterPopKey) buildFilterPop();
  }
  function buildFilterPop() {
    const v = view();
    const search = h('input', { type: 'search', placeholder: 'Show cards containing…', value: v.filter.text, oninput: e => {
      v.filter.text = e.target.value; // live filtering; not an undo step
      filterPopKey = filterKey(); // keeps the popup (and this field's focus) as it is
      scheduleSave(); renderBoard(); renderFilterButton();
    } });
    const terms = v.filter.terms.map((t, i) => {
      const p = M.prop(doc, t.prop);
      const text = p.name + ' ' + Q.OPS[t.op] + (Q.NO_VALUE.includes(t.op) ? '' : ' “' + (p.type === 'date' ? Q.label(p, t.value) : t.value) + '”');
      return h('div', { class: 'term' }, h('span', {}, text), h('button', { title: 'Remove condition', onclick: () => setView(x => { x.filter.terms.splice(i, 1); }) }, '×'));
    });
    const formHost = h('div');
    const addTerm = h('button', { class: 'link', style: { alignSelf: 'flex-start' }, onclick: () => { formHost.replaceChildren(termForm(() => formHost.replaceChildren())); addTerm.hidden = true; } }, '+ Add condition');
    // With two or more conditions, cards can match all of them or any of them.
    const match = v.filter.terms.length > 1 ? h('div', { class: 'inline small', style: { marginTop: '6px' } }, 'Show cards matching',
      h('select', { onchange: e => setView(x => { x.filter.match = e.target.value; }) },
        h('option', { value: 'all', selected: v.filter.match !== 'any' }, 'all conditions'),
        h('option', { value: 'any', selected: v.filter.match === 'any' }, 'any condition'))) : null;
    // YTNH's switches: hide inactive cards (Done, Cancelled and On hold todos, and the notes inside them) and
    // repeating todos. Alt+Shift+D and Alt+Shift+R, as in YTNH.
    const switches = h('div', { class: 'filter-switches' },
      [['hideInactive', 'Hide inactive', 'Hide Done, Cancelled and On hold tasks, and the cards inside them (Alt+Shift+D)'],
        ['hideRepeating', 'Hide repeating tasks', 'Hide tasks that repeat (Alt+Shift+R)']].map(([k, label, tip]) =>
        h('label', { class: 'check', title: tip }, h('input', { type: 'checkbox', checked: !!v.filter[k], onchange: () => toggleFilter(k) }), ' ' + label)));
    const filtering = v.filter.text || v.filter.terms.length || v.filter.hideInactive || v.filter.hideRepeating;
    filterPopKey = filterKey();
    $('filterPop').replaceChildren(
      h('div', { class: 'pop-head' }, h('b', {}, 'Filter'),
        filtering ? h('button', { class: 'link small', onclick: () => setView(x => { x.filter = { text: '', terms: [], match: 'all' }; }) }, 'Clear all') : null),
      ...[search, switches, match, ...terms, formHost, addTerm,
        h('p', { class: 'hint-text small' }, 'Saved with this view.')].filter(Boolean));
  }
  function placeFilterPop() {
    const r = $('filterBtn').getBoundingClientRect(), pop = $('filterPop');
    pop.style.top = px(r.bottom + 6);
    pop.style.left = px(Math.max(8, Math.min(r.right - pop.offsetWidth, innerWidth - pop.offsetWidth - 8)));
  }
  function openFilterPop() {
    buildFilterPop();
    $('filterPop').hidden = false; $('filterBtn').setAttribute('aria-expanded', 'true');
    placeFilterPop();
  }
  function closeFilterPop() { $('filterPop').hidden = true; $('filterBtn').setAttribute('aria-expanded', 'false'); }
  $('filterBtn').onclick = () => $('filterPop').hidden ? openFilterPop() : closeFilterPop();
  // A press outside closes it (not one in a menu, a date picker or a dialog opened from it).
  document.addEventListener('pointerdown', e => {
    if ($('filterPop').hidden || e.target.closest?.('#filterPop, #filterBtn, .menu, .datepopup, dialog')) return;
    closeFilterPop();
  }, true);
  addEventListener('resize', () => { if (!$('filterPop').hidden) placeFilterPop(); });

  function termForm(close) {
    const props = doc.properties;
    const propSel = h('select', {}, props.map(p => h('option', { value: p.id }, p.name)));
    const opSel = h('select');
    const textValue = h('input', { placeholder: 'Value' });
    const dateValue = dateField('', { label: 'Value' });
    let value = textValue;
    const datalist = h('datalist', { id: 'term-values' });
    textValue.setAttribute('list', 'term-values');
    const sync = () => {
      const p = M.prop(doc, propSel.value);
      const ops = p.type === 'checkbox' ? ['notempty', 'empty']
        : p.type === 'text' || p.type === 'tags' ? ['is', 'isnot', 'contains', 'empty', 'notempty']
        : p.type === 'date' ? ['overdue', 'today', 'next7', 'last7', 'thisweek', 'thismonth', 'is', 'isnot', 'gt', 'lt', 'empty', 'notempty']
        : ['is', 'isnot', 'gt', 'lt', 'empty', 'notempty'];
      opSel.replaceChildren(...ops.map(o => h('option', { value: o }, p.type === 'checkbox' ? (o === 'notempty' ? 'is ticked' : 'is not ticked') : p.type === 'date' && o === 'gt' ? 'is after' : p.type === 'date' && o === 'lt' ? 'is before' : p.type === 'number' && o === 'gt' ? 'is more than' : p.type === 'number' && o === 'lt' ? 'is less than' : Q.OPS[o])));
      textValue.type = p.type === 'number' ? 'number' : 'text';
      value = p.type === 'date' ? dateValue : textValue;
      datalist.replaceChildren(...Q.axisKeys(p.type === 'tags' ? null : p, doc.cards).filter(k => k && k !== '*').map(k => h('option', { value: k })));
      syncValue();
    };
    const syncValue = () => {
      const p = M.prop(doc, propSel.value), none = Q.NO_VALUE.includes(opSel.value);
      textValue.hidden = none || p.type === 'date';
      dateValue.hidden = none || p.type !== 'date';
    };
    propSel.addEventListener('change', sync);
    opSel.addEventListener('change', syncValue);
    sync();
    const add = () => {
      const t = { prop: propSel.value, op: opSel.value, value: value.value.trim() };
      if (!value.hidden && !t.value) return value.focus();
      close();
      setView(x => { x.filter.terms.push(t); });
    };
    textValue.addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
    dateValue.text.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.defaultPrevented) { dateValue.text.dispatchEvent(new Event('change')); add(); } });
    return h('div', { class: 'termform' }, propSel, opSel, textValue, dateValue, datalist,
      h('div', { class: 'inline' }, h('button', { class: 'primary', onclick: add }, 'Add'), h('button', { onclick: () => { close(); renderPane(); } }, 'Cancel')));
  }

  // A dropdown for a text property that has a list of values: the list, values cards already use,
  // "—" for empty and "New value…" to add one to the list.
  const NEW_VALUE = '\u0000new', MIXED = '\u0000mixed';
  // #158: a text property with several values: one chip per value of its list, ticked when the card has it.
  // With several cards selected, a value only some of them have shows dashed; a click gives it to all.
  // Several dates (Scheduled): each date is a chip (× takes it off); the date field adds one. With several
  // cards selected, a date some of them have is shown dashed; clicking it gives it to all of them.
  function dateListField(cards, p) {
    const ids = cards.map(c => c.id);
    const all = [...new Set(cards.flatMap(c => c.values[p.id] || []))].sort();
    const has = d => cards.every(c => (c.values[p.id] || []).includes(d));
    const set = fn => change(doc => { for (const id of ids) M.setValue(doc, id, p.id, fn(M.card(doc, id).values[p.id] || [])); });
    const one = d => Q.label({ ...p, bin: 'day' }, d);
    const chips = all.map(d => h('span', { class: 'chip date-chip' + (has(d) ? ' on' : ' mixed'), title: has(d) ? one(d) : one(d) + ': only some of the selected cards (click to give it to all)', onclick: () => { if (!has(d)) set(cur => [...cur, d]); } },
      one(d), h('button', { class: 'x', title: 'Remove this date', 'aria-label': 'Remove ' + one(d), onclick: e => { e.stopPropagation(); set(cur => cur.filter(x => x !== d)); } }, '×')));
    const adder = dateField('', { label: 'Add a date to ' + p.name, placeholder: 'Add a date' });
    adder.addEventListener('change', () => { const d = M.parseDate(adder.value); if (d) set(cur => [...cur, d]); });
    return h('div', { class: 'field' }, h('span', { class: 'name', title: 'Edit property', onclick: () => propertyDialog(p.id) }, p.name),
      h('div', { class: 'chips' }, chips), adder);
  }
  function multiField(cards, p) {
    const ids = cards.map(c => c.id);
    const keys = Q.axisKeys(p, doc.cards).filter(k => k && k !== Q.EMPTY);
    for (const c of cards) for (const k of c.values[p.id]) if (!keys.includes(k)) keys.push(k);
    const has = k => { const n = cards.filter(c => c.values[p.id].includes(k)).length; return n === cards.length ? true : n ? 'mixed' : false; };
    const toggle = k => {
      const add = has(k) !== true;
      change(doc => { for (const id of ids) { const cur = M.card(doc, id).values[p.id]; M.setValue(doc, id, p.id, add ? [...cur, k] : cur.filter(x => x !== k)); } });
    };
    const chips = keys.map(k => {
      const on = has(k);
      return h('button', { class: 'chip' + (on === true ? ' on' : on === 'mixed' ? ' mixed' : ''), 'aria-pressed': on === 'mixed' ? 'mixed' : String(on), onclick: () => toggle(k) }, k);
    });
    const add = h('button', { class: 'chip', title: 'Add a value to the list and to this card', onclick: async () => {
      const n = (await ask('New value for “' + p.name + '”', ''))?.trim();
      if (!n) return;
      change(doc => {
        if (!M.prop(doc, p.id).values.includes(n)) M.updateProperty(doc, p.id, { values: [...M.prop(doc, p.id).values, n] });
        for (const id of ids) { const cur = M.card(doc, id).values[p.id]; if (!cur.includes(n)) M.setValue(doc, id, p.id, [...cur, n]); }
      });
    } }, '+ New');
    return h('div', { class: 'field' }, h('span', { class: 'name', title: 'Edit property', onclick: () => propertyDialog(p.id) }, p.name),
      h('div', { class: 'chips' }, chips, add));
  }
  function valueSelect(p, current, { mixed = false, label = p.name } = {}) {
    const keys = Q.axisKeys(p, doc.cards).filter(k => k && k !== Q.EMPTY);
    if (current && !keys.includes(current)) keys.push(current);
    const sel = h('select', { 'aria-label': label },
      mixed ? h('option', { value: MIXED, selected: true, disabled: true }, 'Mixed') : null,
      h('option', { value: '', selected: !mixed && !current }, '—'),
      keys.map(k => h('option', { value: k, selected: !mixed && k === current }, k)),
      h('option', { value: NEW_VALUE }, 'New value…'));
    let last = sel.value;
    sel.addEventListener('focus', () => { last = sel.value; });
    sel.addEventListener('change', async e => {
      if (sel.value !== NEW_VALUE) { last = sel.value; return; }
      e.stopImmediatePropagation();
      const n = (await ask('New value for “' + p.name + '”', ''))?.trim();
      if (!n) { sel.value = last; return; }
      if (!M.prop(doc, p.id).values.includes(n)) change(doc => M.updateProperty(doc, p.id, { values: [...M.prop(doc, p.id).values, n] }), { pane: false });
      if (![...sel.options].some(o => o.value === n)) sel.insertBefore(h('option', { value: n }, n), sel.lastElementChild);
      sel.value = last = n;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
    return sel;
  }

  // #108: one amount per period the card's dates cover, and their sum.
  function amountsField(c, p, commit) {
    const dp = Q.perProp(doc, p), list = Q.periodAmounts(doc, p, c);
    const stored = c.amounts?.[p.id] || {};
    const stray = Object.keys(stored).filter(k => !list.some(a => a.key === k));
    let totalEl = null, whole = false;
    const set = (key, raw) => {
      change(doc => M.setAmount(doc, c.id, p.id, key, raw), { pane: !!whole }); // #144: the whole-card amount is gone
      if (totalEl) totalEl.textContent = 'Total ' + Q.formatNumber(M.card(doc, c.id)?.values[p.id] ?? 0);
    };
    const rows = list.map(a => h('div', { class: 'amount' }, h('span', { class: 'k' }, a.label),
      h('input', { type: 'number', step: 'any', value: a.n ?? '', placeholder: '0', 'aria-label': p.name + ' for ' + a.label, onchange: e => set(a.key, e.target.value) })));
    // Amounts for periods the dates no longer cover are kept (and counted) until removed.
    const extra = stray.map(k => h('div', { class: 'amount stray', title: 'The card’s dates no longer cover this period' }, h('span', { class: 'k' }, Q.label(dp, k)),
      h('span', { class: 'v' }, Q.formatNumber(stored[k])), h('button', { title: 'Remove this amount', onclick: () => { set(k, ''); renderPane(); } }, '×')));
    const sum = c.values[p.id];
    // #144: a value for the whole card (typed before the property was counted per period, before the card had
    // dates, or imported) has no amounts per period. It is shown and can be edited, instead of empty periods.
    whole = !!list.length && !Object.keys(stored).length && !M.isEmpty(sum);
    const wholeRow = whole ? [h('span', { class: 'muted small' }, 'One amount for the whole card. Entering an amount for a ' + PERIOD_NAMES[dp.bin || 'day'] + ' below replaces it.'),
      h('input', { type: 'number', step: 'any', value: sum, 'aria-label': p.name + ' for the whole card', onchange: e => commit(p.id, e.target.value) })] : [];
    return h('div', { class: 'field' }, h('span', { class: 'name', title: 'Edit property', onclick: () => propertyDialog(p.id) }, p.name + ' per ' + PERIOD_NAMES[dp.bin || 'day']),
      list.length ? h('div', { class: 'amounts' }, wholeRow, rows, extra) : h('div', { class: 'amounts' },
        h('span', { class: 'muted small' }, 'Set “' + dp.name + '” to enter an amount per ' + PERIOD_NAMES[dp.bin || 'day'] + '. Or one amount for the whole card:'),
        h('input', { type: 'number', step: 'any', value: Object.keys(stored).length ? '' : sum ?? '', onchange: e => commit(p.id, e.target.value) }), extra),
      list.length > 1 || stray.length ? (totalEl = h('span', { class: 'muted small' }, 'Total ' + Q.formatNumber(sum ?? 0))) : null);
  }

  // Notes show web and mail addresses as links; a click anywhere else (or Enter) edits the text.
  const URL_RE = /\b(?:https?:\/\/|mailto:|www\.)[^\s<>"']+[^\s<>"'.,;:!?)\]]/gi;
  function linkified(text) {
    const out = [];
    let last = 0;
    for (const m of text.matchAll(URL_RE)) {
      out.push(text.slice(last, m.index));
      const href = M.normalizeUrl(m[0].startsWith('www.') ? 'https://' + m[0] : m[0]);
      out.push(href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, m[0]) : m[0]);
      last = m.index + m[0].length;
    }
    out.push(text.slice(last));
    return out;
  }
  // ---------- #173: notes with a little Markdown ----------
  // The note as formatted lines. mode 'pane': links work and to-dos can be ticked with the keyboard too;
  // 'card': to-dos can be ticked (the board handles the click); 'pop': for reading only.
  const NT = BoardNotes;
  // What a [[link]] points to: a card, a board (the main board, or a card that holds cards), another board, or
  // nothing; go(alt) follows it.
  function linkInfo(target) {
    const r = BA.resolve(doc, target, otherNames()), parts = BA.splitLink(target), last = parts[parts.length - 1] || target;
    const id = r?.card?.id || null, inner = id && M.childrenOf(doc, id).length;
    const kind = !r ? 'missing' : r.file ? 'file' : r.card ? (inner ? 'board' : 'card') : 'board';
    const go = alt => kind === 'missing' ? toast('Nothing is called “' + target + '”.') : r.file ? openLinkedBoard(r.file, r.path) : kind === 'board' && !(alt && id) ? goToBoard(id) : goToCard(id);
    const tip = { card: 'Go to “' + target + '”', board: id ? 'Open the board inside “' + last + '” (Alt+click: go to the card)' : 'Open the main board',
      file: 'Open the board “' + r?.file + '”' + (r?.path?.length ? ' and go to “' + r.path.join(' › ') + '”' : ''), missing: 'Nothing is called “' + target + '”' }[kind];
    return { r, parts, last, id, kind, go, tip };
  }
  // How a chip looks in the rich editor (as in the read view).
  const chipLook = target => {
    const { r, parts, last, kind, tip } = linkInfo(target);
    return { kind, tip, icon: kind === 'file' ? '▤' : kind === 'board' ? '▦' : '', label: (kind === 'file' && parts.length > 1 ? r.file + ' › ' : '') + last };
  };
  // What a chip shows on hover in the rich editor: the card's title, where it is, its values or todo line, and
  // the start of its notes.
  function linkPreview(target) {
    const { r, kind, id, last } = linkInfo(target), mod = isMac ? '⌘' : 'Ctrl';
    const box = (...kids) => h('div', { class: 'rt-pv' }, ...kids.filter(Boolean));
    if (kind === 'missing') return box(h('div', { class: 'rt-pv-t' }, last), h('div', { class: 'small muted' }, 'No card is called this. Click the link for choices.'));
    if (kind === 'file') return box(h('div', { class: 'rt-pv-t' }, '▤ ' + r.file), h('div', { class: 'small muted' }, r.path?.length ? '“' + r.path.join(' › ') + '” on another board' : 'Another board'), h('div', { class: 'small muted' }, mod + '+click opens it'));
    if (!id) return box(h('div', { class: 'rt-pv-t' }, '▦ Main board'), h('div', { class: 'small muted' }, M.childrenOf(doc, null).length + ' cards · ' + mod + '+click opens it'));
    const c = M.card(doc, id), kids = M.childrenOf(doc, id).length;
    const where = ['Main board', ...M.pathOf(doc, c.parent || null).map(x => cardTitle(x.id).replace(/\s+/g, ' '))].join(' › ');
    const bits = T.isTodo(c) ? linkedMeta(c) : doc.properties.slice(1).filter(p => !M.isEmpty(c.values[p.id])).slice(0, 3).map(p => p.name + ': ' + L.valueText(p, c.values[p.id])).join(' · ');
    const notes = (c.notes || '').split('\n').filter(l => l.trim()).slice(0, 3).map(l => NT.plainLine(NT.parse(l)[0]));
    return box(h('div', { class: 'rt-pv-t' }, (kids ? '▦ ' : '') + cardTitle(id)), h('div', { class: 'small muted' }, where),
      bits ? h('div', { class: 'small' }, bits) : null, notes.length ? h('div', { class: 'rt-pv-notes small' }, notes.join('\n')) : null,
      h('div', { class: 'small muted' }, mod + '+click: ' + (kind === 'board' ? 'open its board' : 'go to it') + (kids && kind !== 'board' ? '' : '')));
  }
  // Folded lines of each card's notes (and the board's), while the app is open: owner → [line numbers].
  const noteFolds = new Map();
  // The grey line after a to-do line that is a todo card: its owner, dates and status.
  function linkedMeta(lc) {
    const v = p => M.prop(doc, p) ? lc.values[p] : null, bits = [];
    const who = [].concat(v(T.ID.assigned) || []).filter(Boolean);
    if (who.length) bits.push(who.join(', '));
    if (v(T.ID.due)) bits.push('due ' + BA.showDay(M.startOf(v(T.ID.due))));
    const sch = [].concat(v(T.ID.scheduled) || []).map(d => M.startOf(d)).filter(Boolean);
    if (sch.length) bits.push('sch ' + sch.map(BA.showDay).join(', '));
    bits.push(T.statusOf(lc));
    return bits.join(' · ');
  }
  function notesNode(text, { mode = 'card', onToggle = null, onMake = null } = {}) {
    const lines = NT.parse(text), raw = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
    const names = BA.names(doc);
    // @Name, due … and sch … on a to-do line that is not a card yet: tinted, so it is clear they will be read.
    const tinted = t => {
      const marks = BA.markRanges(t, { names });
      if (!marks.length) return document.createTextNode(t);
      const out = document.createDocumentFragment();
      let at = 0;
      for (const r of marks) {
        out.append(t.slice(at, r.start), h('span', { class: 'md-tag md-tag-' + r.kind, title: r.kind === 'at' ? 'Assigned: ' + r.value : (r.kind === 'due' ? 'Due: ' : 'Scheduled: ') + [].concat(r.value).map(BA.showDay).join(', ') }, t.slice(r.start, r.end)));
        at = r.end;
      }
      out.append(t.slice(at));
      return out;
    };
    let tint = false;
    while (lines.length && lines[0].kind === 'blank') lines.shift(); // blank lines at either end are not shown
    while (lines.length && lines[lines.length - 1].kind === 'blank') lines.pop();
    const piece = s => {
      // #180: a link to a card: its title; a click selects that card and brings it into view.
      if (s.card) {
        // A card, a board (the main board or a card that holds cards: it opens; Alt+click goes to the card) or
        // another board (a file or a board in this browser). The chip shows the last part of a path.
        const { parts, last, id, kind, go, tip } = linkInfo(s.card);
        const r = BA.resolve(doc, s.card, otherNames());
        let el = h('span', { class: 'md-card' + (kind === 'missing' ? ' missing' : kind === 'card' ? '' : ' md-' + kind), 'data-card': id || '', title: tip + (parts.length > 1 ? '\n[[' + s.card + ']]' : ''),
          role: kind !== 'missing' && mode !== 'pop' ? 'link' : null, tabIndex: kind !== 'missing' && mode === 'pane' ? 0 : null },
          kind === 'board' || kind === 'file' ? h('span', { class: 'md-card-icon', 'aria-hidden': 'true' }, kind === 'file' ? '▤' : '▦') : null,
          kind === 'file' && parts.length > 1 ? h('span', { class: 'md-card-src' }, parts[0] + ' › ') : null, last);
        if (kind !== 'missing' && mode === 'pane') {
          el.addEventListener('click', e => { e.stopPropagation(); go(e.altKey); });
          el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(e.altKey); } });
        }
        return styled(s, el);
      }
      // A file: [name](files/…), (local:…) or (file:///…): a click opens it.
      if (s.href && NT.isFileHref(s.href)) {
        const el = h(mode === 'pane' ? 'a' : 'span', { class: 'md-file', 'data-href': s.href, href: mode === 'pane' ? '#' : null, title: NT.fileNameOf(s.href) + (s.href.startsWith('local:') ? ' (on this computer)' : s.href.startsWith('files/') ? '' : ' (' + s.href + ')') },
          s.t);
        if (mode === 'pane') el.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); openFileHref(s.href, s.t); });
        return styled(s, el);
      }
      let el = s.href
        ? (mode === 'pane' ? h('a', { href: M.normalizeUrl(s.href.startsWith('www.') ? 'https://' + s.href : s.href) || '#', target: '_blank', rel: 'noopener noreferrer' }, s.t) : h('span', { class: 'md-link' }, s.t))
        : tint ? tinted(s.t) : document.createTextNode(s.t);
      return styled(s, el);
    };
    // Struck, underlined, highlighted (YTNH's ==text==), italic, bold.
    function styled(s, el) {
      if (s.s) el = h('s', {}, el);
      if (s.u) el = h('u', {}, el);
      if (s.h) el = h('mark', {}, el);
      if (s.i) el = h('em', {}, el);
      if (s.b) el = h('strong', {}, el);
      return el;
    }
    return h('div', { class: 'md' }, lines.map(ln => {
      if (ln.kind === 'blank') return h('div', { class: 'md-line md-blank', 'data-line': ln.src }, '\u00a0');
      if (ln.kind === 'hr') return h('div', { class: 'md-hr', role: 'separator', 'data-line': ln.src }); // #175
      // A picture (from the folder next to the board file): a click shows it large.
      if (ln.kind === 'image') {
        const im = ln.image, frame = h('span', { class: 'md-img-frame', style: im.width ? { width: im.width + 'px' } : null }, folderImage(im.name, im.alt));
        const fig = h('figure', { class: 'md-fig' + (im.align === 'center' ? ' center' : ''), 'data-href': 'files/' + im.name, title: mode === 'pane' ? 'Click to show it large' : null }, frame,
          im.caption != null ? h('figcaption', {}, im.caption) : null);
        if (mode === 'pane') fig.addEventListener('click', e => { e.stopPropagation(); openFileHref('files/' + im.name, NT.imageLabel(im)); });
        return h('div', { class: 'md-line md-image', 'data-line': ln.src }, fig);
      }
      const linked = ln.kind === 'task' ? BA.linkOfLine(raw[ln.src]) : '';
      tint = ln.kind === 'task' && !linked && !ln.checked;
      const body = h('span', { class: 'md-text' }, ln.spans.map(piece));
      tint = false;
      // A to-do line that is a todo card: the card's owner, dates and status in grey after it.
      const lc = linked && BA.cardByTitle(doc, linked);
      if (lc && T.isTodo(lc)) {
        body.append(h('span', { class: 'md-meta' }, linkedMeta(lc)));
      } else if (onMake && mode === 'pane' && ln.kind === 'task' && !linked && !ln.checked && ln.spans.length) {
        body.append(h('button', { type: 'button', class: 'md-make', title: 'Make a task card of this line (' + (isMac ? '⌘⇧↩' : 'Ctrl+Shift+Enter') + ' while editing)',
          onclick: e => { e.stopPropagation(); onMake(ln.src); } }, '→ task'));
      }
      if (ln.kind === 'h') return h('div', { class: 'md-line md-h md-h' + ln.hl, role: 'heading', 'aria-level': ln.hl + 2, 'data-line': ln.src }, body); // #178
      if (ln.kind === 'p') return h('div', { class: 'md-line', 'data-line': ln.src }, body);
      if (ln.kind === 'quote') return h('div', { class: 'md-line md-quote', 'data-line': ln.src }, body);
      let mark;
      if (ln.kind === 'task') {
        mark = h('span', { class: 'md-check' + (ln.checked ? ' on' : ''), role: 'checkbox', 'aria-checked': String(ln.checked), 'data-src': ln.src,
          title: ln.checked ? 'Done: click to untick' : 'Click to tick off', tabIndex: mode === 'pane' ? 0 : -1 });
        if (mode === 'pane') {
          mark.addEventListener('click', e => { e.stopPropagation(); onToggle?.(ln.src); });
          mark.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); onToggle?.(ln.src); } });
        }
      } else mark = h('span', { class: 'md-mark' }, NT.marker(ln));
      const row = h('div', { class: 'md-line md-item md-' + ln.kind + (ln.checked ? ' done' : ''), 'data-line': ln.src }, mark, body);
      if (ln.level) row.style.setProperty('--lvl', ln.level); // indent level of the item
      return row;
    }));
  }
  // #180: links to cards. A title is matched without regard to case and spacing; the first card wins.
  const cardByTitle = title => { const k = NT.titleKey(title); return doc.cards.find(c => NT.titleKey(c.values[doc.properties[0].id]) === k)?.id || null; };
  function goToCard(id) {
    const c = M.card(doc, id);
    if (!c) return;
    if ((view().hiddenCards || []).includes(id)) return toast('“' + cardTitle(id).replace(/\n/g, ' ') + '” is hidden in this view. Right-click an empty spot to show it.');
    selected = new Set([id]); clearArrowSel();
    renderSelection(); renderPane();
    if (!layout.cards.has(id) && ![...layout.cards.values()].some(r => r.card === id)) return toast('“' + cardTitle(id).replace(/\n/g, ' ') + '” is not shown (filter, or a hidden column or row).');
    revealCard(layout.cards.has(id) ? id : [...layout.cards.entries()].find(([, r]) => r.card === id)[0]);
    const el = canvas.querySelector(`.card[data-id="${CSS.escape(id)}"]`);
    el?.classList.add('flash'); setTimeout(() => el?.classList.remove('flash'), 900);
  }
  // ---------- [[ in the notes: a list of cards and boards to link to ----------
  // The names of the other boards (recent files and boards kept in the browser), for [[Other board]] links.
  // Kept for the chips; read again when the [[ list opens.
  let boardNames = [], boardNamesAsked = false, linkSrc = null;
  async function refreshBoardNames() {
    const here = BA.splitLink(docTitle())[0] || '', out = [];
    try { for (const f of S.canWrite ? await S.recentFiles() : []) if (f.rec !== S.current) out.push({ name: fileBase(f.name), file: f }); } catch { /* no recent files */ }
    try { for (const b of await S.listBoards()) if (!b.tutorial && b.id !== S.current && !out.some(o => o.file?.rec === b.id)) out.push({ name: b.name, board: b.id }); } catch { /* no browser boards */ }
    const was = boardNames.map(b => b.name).join('\n');
    boardNames = out.filter(b => NT.titleKey(b.name) !== NT.titleKey(here));
    return was !== boardNames.map(b => b.name).join('\n');
  }
  const otherNames = () => {
    if (!boardNamesAsked) { boardNamesAsked = true; refreshBoardNames().then(changed => { if (changed) renderPane(); }); }
    return boardNames.map(b => b.name);
  };
  // The boards themselves and their cards, for the list (read when it opens; at most once a minute).
  async function loadLinkSources() {
    if (linkSrc && (linkSrc.loading || Date.now() - linkSrc.at < 60000)) return linkSrc.loading;
    linkSrc = { at: Date.now(), sources: linkSrc?.sources || [], need: linkSrc?.need || [] };
    linkSrc.loading = (async () => {
      await refreshBoardNames();
      const { sources, need } = await gsSources(true);
      linkSrc.sources = sources.filter(s => s.kind !== 'open'); linkSrc.need = need; linkSrc.loading = null;
    })().catch(() => { linkSrc.loading = null; });
    return linkSrc.loading;
  }
  // Opens another board from a link ([[Other board]] or [[Other board › Card]]) and goes to the card.
  async function openLinkedBoard(name, path = []) {
    if (boardNames.length === 0) await refreshBoardNames();
    const b = boardNames.find(x => NT.titleKey(x.name) === NT.titleKey(name));
    if (!b) return toast('“' + name + '” is not among your recent boards.');
    if (b.file) await openRecent(b.file); else await switchBoard(b.board);
    if (!path.length) return;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const c = BA.cardByTitle(doc, path.join(' › '));
    if (c) kbGoToCard(c.id); else toast('No card “' + path.join(' › ') + '” on ' + name + '.');
  }
  // Typing [[ lists what can be linked: cards on this board (with their path), boards (the main board, cards that
  // hold cards, your other boards), cards on other boards, and "+ New card". ↑ ↓ choose, Enter or Tab puts in
  // the link, → shows the cards on a board (← goes back), Esc closes.
  function linkPicker(ta) {
    const list = h('div', { class: 'md-pick link-pick at-caret', role: 'listbox', hidden: true });
    let items = [], at = 0, open = null, drill = null; // drill: { doc, src (another board's name, or null), id (null: its main board), name }
    const close = () => { list.hidden = true; items = []; open = null; drill = null; };
    const flat = (d, c) => String(c.values[d.properties[0].id] || 'Untitled').replace(/\s+/g, ' ').trim();
    const where = (d, c) => ['Main board', ...M.pathOf(d, c.parent || null).map(x => flat(d, x))].join(' › ');
    const kids = (d, id) => d.cards.filter(c => (c.parent || null) === id).length;
    const right = (d, c) => { const n = kids(d, c.id); if (T.isTodo(c)) { const who = [].concat(c.values[T.ID.assigned] || []).filter(Boolean)[0]; return T.statusOf(c) + (who ? ' · ' + who : ''); } return n ? n + ' card' + (n > 1 ? 's' : '') : ''; };
    const cardItem = (d, c, src) => ({ icon: kids(d, c.id) ? '▦' : '▢', label: flat(d, c), sub: src ? [src, ...M.pathOf(d, c.parent || null).map(x => flat(d, x))].join(' › ') : where(d, c), right: right(d, c),
      text: (src ? src + ' › ' : '') + BA.linkFor(d, c.id), drill: kids(d, c.id) ? { doc: d, src, id: c.id, name: flat(d, c) } : null });
    const fits = (label, q) => !q || kbFold(label).includes(q);
    const rank = q => (a, b) => (q ? kbFold(b.label).startsWith(q) - kbFold(a.label).startsWith(q) : 0) || a.label.localeCompare(b.label);
    function build() {
      const q = kbFold(open.query.trim()), out = [];
      const group = (head, rows, max) => { if (rows.length) out.push({ head }, ...rows.slice(0, max)); };
      if (drill) {
        const d = drill.doc;
        out.push({ head: '‹ ' + drill.name, back: true });
        const rows = d.cards.filter(c => (c.parent || null) === drill.id).map(c => cardItem(d, c, drill.src)).filter(r => fits(r.label, q)).sort(rank(q));
        out.push(...rows.slice(0, 40));
        if (!rows.length) out.push({ note: q ? 'No cards match.' : 'No cards on this board.' });
        return out;
      }
      const own = ta.noteOwner;
      const recent = !q ? kbRecent.map(id => M.card(doc, id)).filter(c => c && c.id !== own) : [];
      const cards = q ? doc.cards.filter(c => c.id !== own).map(c => cardItem(doc, c, null)).filter(r => fits(r.label, q) || fits(r.sub, q) && q.length > 2).sort(rank(q)) : recent.map(c => cardItem(doc, c, null));
      group(q ? 'Cards on this board' : 'Recent cards', cards, q ? 8 : 6);
      const boards = [{ icon: '▦', label: 'Main board', sub: docTitle(), right: kids(doc, null) + ' cards', text: 'Main board', drill: { doc, src: null, id: null, name: 'Main board' } },
        ...doc.cards.filter(c => kids(doc, c.id)).map(c => ({ ...cardItem(doc, c, null), right: kids(doc, c.id) + ' card' + (kids(doc, c.id) > 1 ? 's' : '') })),
        ...boardNames.map(b => { const s = linkSrc?.sources.find(x => NT.titleKey(x.name) === NT.titleKey(b.name));
          return { icon: '▤', label: b.name, sub: b.file ? 'Board file' : 'Kept in this browser', right: s ? kids(s.doc, null) + ' cards' : '', text: b.name, drill: s ? { doc: s.doc, src: b.name, id: null, name: b.name } : null }; })]
        .filter(r => fits(r.label, q));
      group('Boards', q ? boards.sort(rank(q)) : boards, q ? 6 : 8);
      if (q.length > 1 && linkSrc) {
        const others = linkSrc.sources.flatMap(s => s.doc.cards.map(c => cardItem(s.doc, c, s.name))).filter(r => fits(r.label, q)).sort(rank(q));
        group('Cards on other boards', others, 6);
      }
      if (linkSrc?.loading) out.push({ note: 'Reading your other boards…' });
      if (q && linkSrc?.need.length) out.push({ icon: '🔒', label: 'Allow reading ' + linkSrc.need.length + ' board file' + (linkSrc.need.length > 1 ? 's' : '') + '…', sub: 'To link to their cards', act: async () => {
        for (const f of linkSrc.need) { try { await f.handle.requestPermission({ mode: 'read' }); } catch { /* declined */ } }
        linkSrc.at = 0; ta.focus(); await loadLinkSources(); update(); } });
      const name = open.query.replace(/\s+/g, ' ').trim();
      if (name && !readOnly && !/[\[\]›]/.test(name) && !doc.cards.some(c => NT.titleKey(flat(doc, c)) === NT.titleKey(name))) {
        const home = own !== undefined ? own || doc.board || null : doc.board || null;
        out.push({ icon: '+', label: 'New card “' + name + '”', sub: home ? 'Inside ' + cardTitle(home).replace(/\s+/g, ' ') : 'On the main board', act: () => {
          let made = null;
          change(d => { made = newCard(d, { [d.properties[0].id]: name }); if (home) made.parent = home; else delete made.parent; }, { pane: false });
          insert(BA.linkFor(doc, made.id));
          toast('Made the card “' + name + '”' + (home ? ' inside “' + cardTitle(home).replace(/\s+/g, ' ') + '”' : '') + '.');
        } });
      }
      return out;
    }
    const insert = text => {
      if (!open) return;
      const end = ta.value.slice(ta.selectionStart).startsWith(']]') ? ta.selectionStart + 2 : ta.selectionStart;
      const rep = '[[' + text + ']]';
      const start = open.start;
      close();
      applyEdit(ta, { text: ta.value.slice(0, start) + rep + ta.value.slice(end), a: start + rep.length, b: start + rep.length, insert: [start, end, rep] });
    };
    const pick = i => { const it = items.filter(x => x.text || x.act)[i]; if (!it) return; if (it.act) it.act(); else insert(it.text); };
    const choices = () => items.filter(x => x.text || x.act);
    const goIn = it => {
      if (!it?.drill) return false;
      drill = it.drill; at = 0;
      // What was typed after [[ was for finding the board; inside it, typing starts again.
      if (open.query) applyEdit(ta, { text: ta.value.slice(0, open.start + 2) + ta.value.slice(ta.selectionStart), a: open.start + 2, b: open.start + 2, insert: [open.start + 2, ta.selectionStart, ''] });
      update(); return true;
    };
    const goBack = () => {
      if (!drill) return false;
      const was = drill; drill = null; at = 0;
      if (was.id && was.src === null) { const p = M.card(doc, was.id)?.parent; if (p !== undefined) drill = { doc, src: null, id: p || null, name: p ? cardTitle(p).replace(/\s+/g, ' ') : 'Main board' }; }
      else if (was.id && was.src) { const d = was.doc, p = M.card(d, was.id)?.parent || null; drill = { doc: d, src: was.src, id: p, name: p ? flat(d, M.card(d, p)) : was.src }; }
      update(); return true;
    };
    const draw = () => {
      let n = -1;
      list.replaceChildren(...items.map(it => {
        if (it.head) return h('div', { class: 'link-pick-h' + (it.back ? ' back' : ''), onpointerdown: it.back ? e => { e.preventDefault(); goBack(); } : null, title: it.back ? 'Back (←)' : null }, it.head);
        if (it.note) return h('div', { class: 'link-pick-note' }, it.note);
        const i = ++n;
        return h('div', { class: 'md-pick-item link-pick-it' + (i === at ? ' on' : ''), role: 'option', 'aria-selected': String(i === at), title: it.text ? '[[' + it.text + ']]' : null,
          onpointerdown: e => { e.preventDefault(); if (e.target.closest('.link-pick-in')) goIn(it); else pick(i); } },
          h('span', { class: 'link-pick-icon' }, it.icon || ''),
          h('span', { class: 'link-pick-main' }, h('span', { class: 'link-pick-label' }, it.label), it.sub ? h('span', { class: 'link-pick-sub' }, it.sub) : null),
          it.right ? h('span', { class: 'link-pick-right' }, it.right) : null,
          it.drill ? h('span', { class: 'link-pick-in', title: 'Show its cards (→)' }, '›') : null);
      }), h('div', { class: 'link-pick-foot' }, '↑↓ choose · Enter link · → look inside' + (drill ? ' · ← back' : '') + ' · Esc'));
      list.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
    };
    function update() {
      const o = ta.selectionStart === ta.selectionEnd ? NT.openLink(ta.value, ta.selectionStart) : null;
      if (!o) return close();
      const opening = !open;
      open = o;
      if (opening) loadLinkSources()?.then(() => { if (open) update(); });
      items = build();
      at = Math.min(at, Math.max(0, choices().length - 1));
      list.hidden = false;
      draw();
      placeAtCaret(list, ta);
    }
    ta.addEventListener('input', () => { at = 0; update(); });
    ta.addEventListener('click', () => { drill = null; update(); });
    ta.addEventListener('blur', () => setTimeout(() => { if (!focusedOn(ta)) close(); }, 150));
    ta.pickKeys = e => {
      if (list.hidden) return false;
      const n = choices().length;
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; draw(); return true; }
      if (((e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.shiftKey) || e.key === 'Tab') && n) { e.preventDefault(); pick(at); return true; }
      if (e.key === 'ArrowRight' && !e.shiftKey && goIn(choices()[at])) { e.preventDefault(); return true; }
      if (e.key === 'ArrowLeft' && !e.shiftKey && goBack()) { e.preventDefault(); return true; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return true; }
      return false;
    };
    return list;
  }
  // A to-do line that is only a link to a todo card: ticking it ticks the card (the line follows). True if so.
  function tickLinked(text, src) {
    const t = BA.linkOfLine(String(text ?? '').replace(/\r\n?/g, '\n').split('\n')[src]);
    const c = t && BA.cardByTitle(doc, t);
    if (!T.isTodo(c)) return false;
    changeStatus([c.id], doc => T.toggleDone(doc, c.id));
    return true;
  }
  // ---------- marks on to-do lines: @Name suggestions and the calendar after due / sch ----------
  const TASK_START = /^[ \t]*(?:[-*+][ \t]+)?\[[ xX]\][ \t]/;
  const lineBefore = ta => { const a = ta.selectionStart; return ta.value.slice(ta.value.lastIndexOf('\n', a - 1) + 1, a); };
  // Typing @ on a to-do line lists the names used in Assigned that start with (or contain) what follows; ↑ ↓
  // choose, Enter or Tab (or a click) puts in the name, Esc closes the list.
  function namePicker(ta) {
    const list = h('div', { class: 'md-pick md-pick-names at-caret', role: 'listbox', hidden: true });
    let items = [], at = 0, open = null;
    const close = () => { list.hidden = true; items = []; open = null; };
    const pick = i => {
      const n = items[i]; if (!n || !open) return;
      const rest = ta.value.slice(ta.selectionStart), add = '@' + n + (/^[ \t]/.test(rest) ? '' : ' ');
      applyEdit(ta, { text: ta.value.slice(0, open.start) + add + rest, a: open.start + add.length, b: open.start + add.length, insert: [open.start, ta.selectionStart, add] });
      close();
    };
    const draw = () => list.replaceChildren(...items.map((n, i) => h('div', { class: 'md-pick-item' + (i === at ? ' on' : ''), role: 'option', 'aria-selected': String(i === at),
      onpointerdown: e => { e.preventDefault(); pick(i); } }, '@' + n)));
    const update = () => {
      const before = ta.selectionStart === ta.selectionEnd ? lineBefore(ta) : '';
      const m = TASK_START.test(before) && /(^|[\s(])@([^@\n]{0,40})$/u.exec(before);
      if (!m) return close();
      const q = m[2].toLowerCase(), all = BA.names(doc);
      items = all.filter(n => n.toLowerCase().includes(q) && n.toLowerCase() !== q).sort((a, b) => (b.toLowerCase().startsWith(q) - a.toLowerCase().startsWith(q)) || a.localeCompare(b)).slice(0, 8);
      if (/\s/.test(q) && !items.some(n => n.toLowerCase().startsWith(q))) return close(); // a space ends a name unless a name goes on
      open = { start: ta.selectionStart - m[2].length - 1 };
      at = Math.min(at, Math.max(0, items.length - 1));
      list.hidden = !items.length;
      draw();
      if (items.length) placeAtCaret(list, ta);
    };
    ta.addEventListener('input', () => { at = 0; update(); });
    ta.addEventListener('click', update);
    ta.addEventListener('blur', () => setTimeout(close, 150));
    ta.namePickKeys = e => {
      if (list.hidden || !items.length) return false;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; draw(); return true; }
      if ((e.key === 'Enter' && !e.ctrlKey && !e.metaKey) || e.key === 'Tab') { e.preventDefault(); pick(at); return true; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return true; }
      return false;
    };
    return list;
  }
  const focusedOn = ta => ta.isFocused ? ta.isFocused() : document.activeElement === ta;
  // Where the caret is in a text box, on screen (a copy of the text box measures it).
  function caretPoint(ta) {
    if (ta.caretRect) return ta.caretRect();
    const cs = getComputedStyle(ta), copy = h('div');
    for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'boxSizing', 'tabSize']) copy.style[k] = cs[k];
    Object.assign(copy.style, { position: 'fixed', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', width: ta.offsetWidth + 'px', top: '0', left: '0', borderStyle: 'solid' });
    const mark = h('span', {}, '​');
    copy.append(ta.value.slice(0, ta.selectionStart), mark);
    document.body.append(copy);
    const r = ta.getBoundingClientRect(), x = mark.offsetLeft, y = mark.offsetTop, lh = mark.offsetHeight || parseFloat(cs.fontSize) * 1.3;
    copy.remove();
    return { x: r.left + x - ta.scrollLeft, y: r.top + y - ta.scrollTop, h: lh };
  }
  // A list (or calendar) just under the caret, or above it when there is no room below.
  function placeAtCaret(el, ta, dx = -10) {
    const p = caretPoint(ta);
    el.style.left = px(Math.max(4, Math.min(p.x + dx, innerWidth - el.offsetWidth - 4)));
    el.style.top = px(p.y + p.h + el.offsetHeight + 4 <= innerHeight ? p.y + p.h + 2 : Math.max(4, p.y - el.offsetHeight - 2));
  }
  // Typing "due" or "sch" on a to-do line (or a comma after a Scheduled date) and pausing opens the calendar
  // under the caret. The text box keeps the focus: arrows move a day or a week, Page Up/Down a month, Home goes to
  // today, Enter or a click puts in the day; Space, any other letter or Esc closes it (the key is typed as usual).
  const CAL_WAIT = 500;
  function markCalendar(ta) {
    const DMY = '\\d{1,2}/\\d{1,2}/\\d{4}';
    const AFTER = new RegExp('(?:^|\\s)(?:due|sch)$|(?:^|\\s)sch\\s+' + DMY + '(?:\\s*,\\s*' + DMY + ')*\\s*,\\s*$', 'i');
    const pop = h('div', { class: 'datepopup markcal', role: 'dialog', 'aria-label': 'Choose a date (Enter puts it in, Esc closes)', hidden: true });
    let timer = 0, value = '', at = -1;
    const { monthHTML, isoOf, todayIso } = BoardDateField;
    const close = () => { clearTimeout(timer); pop.hidden = true; at = -1; };
    const paint = () => {
      pop.innerHTML = monthHTML(value);
      pop.hidden = false;
      placeAtCaret(pop, ta);
    };
    const move = (n, months = false) => {
      const d = new Date(value + 'T12:00:00');
      if (months) { const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); }
      else d.setDate(d.getDate() + n);
      value = isoOf(d); paint();
    };
    const put = iso => {
      const pos = at;
      close();
      if (pos !== ta.selectionStart) return;
      const before = ta.value.slice(0, pos), add = (/[\s]$/.test(before) ? '' : ' ') + iso.split('-').reverse().join('/');
      applyEdit(ta, { text: before + add + ta.value.slice(pos), a: pos + add.length, b: pos + add.length, insert: [pos, pos, add] });
    };
    const check = () => {
      close();
      if (ta.selectionStart !== ta.selectionEnd) return;
      const before = lineBefore(ta);
      if (!TASK_START.test(before) || !AFTER.test(before)) return;
      const pos = ta.selectionStart, text = ta.value;
      timer = setTimeout(() => {
        if (!focusedOn(ta) || ta.value !== text || ta.selectionStart !== pos) return;
        at = pos; value = todayIso(); paint();
      }, CAL_WAIT);
    };
    ta.addEventListener('input', check);
    ta.addEventListener('click', close);
    ta.addEventListener('blur', close);
    pop.addEventListener('pointerdown', e => e.preventDefault()); // the text box keeps the focus
    pop.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.month) move(Number(b.dataset.month), true);
      else if (b.dataset.pick) put(b.dataset.pick);
    });
    ta.calKeys = e => {
      if (pop.hidden) return false;
      if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return false;
      const delta = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      if (delta && !e.metaKey && !e.ctrlKey) { e.preventDefault(); move(delta); return true; }
      if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); move(e.key === 'PageUp' ? -1 : 1, true); return true; }
      if (e.key === 'Home') { e.preventDefault(); value = todayIso(); paint(); return true; }
      if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); put(value); return true; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return true; }
      close(); return false; // Space, a letter…: closes, and the key does what it always does
    };
    return pop;
  }
  function toggleNoteTask(id, src) {
    const c = M.card(doc, id);
    if (!c || tickLinked(c.notes, src)) return;
    change(doc => { const x = M.card(doc, id); x.notes = NT.toggleTask(x.notes, src); });
  }
  // The toolbar and keys of the notes text box: they write the Markdown marks, so nobody has to remember them.
  function applyEdit(ta, r) {
    if (!r) return false;
    if (ta.isLine) { ta.replace(r.insert[0], r.insert[1], r.insert[2] || ''); return true; } // the rich editor's line
    ta.focus();
    ta.setSelectionRange(r.insert[0], r.insert[1]);
    // insertText keeps the text box's own undo (Ctrl+Z) working; setRangeText where it is not available.
    const ok = r.insert[2] ? document.execCommand('insertText', false, r.insert[2]) : (r.insert[0] === r.insert[1] || document.execCommand('delete'));
    if (!ok || ta.value !== r.text) { ta.value = r.text; ta.dispatchEvent(new Event('input')); }
    ta.setSelectionRange(r.a, r.b);
    return true;
  }
  // YTNH's formatting menu: the "Aa" button opens a panel of icon buttons in groups (Text, Paragraph), and a
  // footer with the Markdown text and the formatting help. Hovering a button tells what it does and its key.
  const IC = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  const FMT_AA = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 18 7.5 6 12 18M4.7 14h5.6"/><path d="M20 18v-6.5M20 13.2c-.6-1.1-1.7-1.7-2.9-1.7-1.9 0-3.1 1.5-3.1 3.3s1.2 3.2 3.1 3.2c1.2 0 2.3-.6 2.9-1.7"/></svg>';
  const headingTo = n => ta => NT.cycleHeading(ta.value, ta.selectionStart, ta.selectionEnd, n);
  const NOTE_TOOLS = [
    ['Text', [
      ['b', 'Bold', 'B', IC('<path d="M6 4h7a4 4 0 0 1 0 8H6zm0 8h8a4 4 0 0 1 0 8H6z"/>'), ta => NT.wrap(ta.value, ta.selectionStart, ta.selectionEnd, '**')],
      ['i', 'Italic', 'I', IC('<path d="M19 4h-9m4 16H5M15 4 9 20"/>'), ta => NT.wrap(ta.value, ta.selectionStart, ta.selectionEnd, '*')],
      ['u', 'Underline', 'U', IC('<path d="M6 3v7a6 6 0 0 0 12 0V3M4 21h16"/>'), ta => NT.wrap(ta.value, ta.selectionStart, ta.selectionEnd, '<u>', '</u>')],
      ['s', 'Strikethrough', '', IC('<path d="M17 5c-1-2-9-3-10 1-1 3 2 4 5 5m-5 6c1 3 9 3 10-1M3 12h18"/>'), ta => NT.wrap(ta.value, ta.selectionStart, ta.selectionEnd, '~~')],
      ['hl', 'Highlight', '', IC('<path d="m9 15 6-6 3 3-6 6H9zM14 8l2-2 3 3-2 2M4 20h10"/>'), ta => NT.wrap(ta.value, ta.selectionStart, ta.selectionEnd, '==')]]],
    ['Paragraph', [
      ['h1', 'Heading (#)', '', '<span class="fmt-h">H1</span>', headingTo(1)],
      ['h2', 'Subheading (##)', '', '<span class="fmt-h">H2</span>', headingTo(2)],
      ['h3', 'Small heading (###)', '', '<span class="fmt-h">H3</span>', headingTo(3)],
      ['quote', 'Quote (>)', '', IC('<path d="M4 5h6v7H4zm10 0h6v7h-6zM10 12c0 4-2 6-5 7m15-7c0 4-2 6-5 7"/>'), ta => NT.toggleQuote(ta.value, ta.selectionStart, ta.selectionEnd)],
      ['ul', 'Bullet list', '', IC('<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>'), ta => NT.toggleList(ta.value, ta.selectionStart, ta.selectionEnd, 'bullet')],
      ['ol', 'Numbered list', '', IC('<path d="M10 6h11M10 12h11M10 18h11M3 3h2v6M3 9h4M3 14c3-2 5 1 2 3l-2 3h4"/>'), ta => NT.toggleList(ta.value, ta.selectionStart, ta.selectionEnd, 'number')],
      ['task', 'To-do list: [ ] to do, [x] done', '', IC('<rect x="3" y="4" width="7" height="7" rx="1"/><path d="m4 7 2 2 3-4M14 7h7M14 17h7"/><rect x="3" y="14" width="7" height="7" rx="1"/>'), ta => NT.toggleList(ta.value, ta.selectionStart, ta.selectionEnd, 'task')],
      ['hr', 'Separator line (---)', '', IC('<path d="M3 12h18"/>'), ta => NT.insertRule(ta.value, ta.selectionStart, ta.selectionEnd)]]], // #175
    // Pictures and files: kept in the folder next to the board file (board-ui-attach.js).
    ['Insert', [
      ['image', 'Picture (paste or drop one too)', '', IC('<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.5"/><path d="m4 18 5-5 4 3 3-3 4 4"/>'), null],
      ['file', 'File, kept next to the board file', '', IC('<path d="M16 6.5v9a4 4 0 0 1-8 0V5.5a2.5 2.5 0 0 1 5 0V15a1 1 0 0 1-2 0V7"/>'), null],
      ['local', 'Link to a file on this computer', '', IC('<path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>'), null]]]];
  // One tooltip for the menu's buttons (YTNH's: dark, with the key on the right).
  let fmtTip = null, fmtTipTimer = 0;
  function showFmtTip(b, delay = 350) {
    hideFmtTip();
    fmtTipTimer = setTimeout(() => {
      if (!b.isConnected || b.closest('[hidden]')) return;
      fmtTip ||= document.body.appendChild(h('div', { class: 'fmt-tip', role: 'tooltip', id: 'fmtTip' }));
      fmtTip.replaceChildren(h('span', {}, b.dataset.tip), b.dataset.key ? h('kbd', {}, b.dataset.key) : null);
      fmtTip.hidden = false; b.setAttribute('aria-describedby', 'fmtTip');
      const r = b.getBoundingClientRect();
      fmtTip.style.left = px(Math.max(8, Math.min(r.left + (r.width - fmtTip.offsetWidth) / 2, innerWidth - fmtTip.offsetWidth - 8)));
      fmtTip.style.top = px(r.bottom + 5 + fmtTip.offsetHeight < innerHeight ? r.bottom + 5 : Math.max(8, r.top - fmtTip.offsetHeight - 5));
    }, delay);
  }
  function hideFmtTip() { clearTimeout(fmtTipTimer); if (fmtTip) fmtTip.hidden = true; }
  const tipped = b => { b.addEventListener('mouseenter', () => showFmtTip(b)); b.addEventListener('mouseleave', hideFmtTip); b.addEventListener('focus', () => showFmtTip(b, 0)); b.addEventListener('blur', hideFmtTip); b.addEventListener('click', hideFmtTip); return b; };
  // The toolbar: the formatting menu. `getTa()` is the text box being edited (none while reading: `startEdit()`
  // opens it). The notes add the outline, → Todos, and the footer rows (Markdown text, help) to it.
  function noteTools(getTa, startEdit) {
    if (typeof getTa !== 'function') { const t = getTa; getTa = () => t; }
    const run = (k, fn) => {
      const ta = getTa() || startEdit?.();
      if (!fn) { closeFmt(); return insertFiles(ta, () => notesFileOps().pick(k)); } // Insert: a picture, a file, a link to a file
      if (ta?.rich) ta.command(k); else if (ta) applyEdit(ta, fn(ta));
    };
    const panel = h('div', { class: 'fmt-panel', role: 'group', 'aria-label': 'Text formatting', hidden: true },
      NOTE_TOOLS.map(([group, items]) => h('div', { class: 'fmt-group', role: 'group', 'aria-label': group },
        h('div', { class: 'fmt-grid' }, items.map(([k, tip, key, face, fn]) => tipped(h('button', { type: 'button', class: 'fmt-cmd', 'aria-label': tip, innerHTML: face,
          onpointerdown: e => e.preventDefault(), // keeps the text box focused (and its selection)
          onclick: () => run(k, fn) })))))),
      h('div', { class: 'fmt-footer' }));
    panel.querySelectorAll('.fmt-cmd').forEach((b, n) => { const it = NOTE_TOOLS.flatMap(g => g[1])[n]; b.dataset.tip = it[1]; if (it[2]) b.dataset.key = modKey(it[2]); });
    const fmtBtn = tipped(h('button', { type: 'button', class: 'md-tool fmt-btn', 'aria-label': 'Formatting', 'aria-haspopup': 'true', 'aria-expanded': 'false', innerHTML: FMT_AA,
      onpointerdown: e => e.preventDefault(), onclick: () => panel.hidden ? openFmt() : closeFmt() }));
    fmtBtn.dataset.tip = 'Formatting';
    const wrap = h('div', { class: 'fmt-menu' }, fmtBtn, panel);
    const outside = e => { if (!wrap.contains(e.target)) closeFmt(); };
    function openFmt() { panel.hidden = false; fmtBtn.classList.add('on'); fmtBtn.setAttribute('aria-expanded', 'true'); hideFmtTip(); document.addEventListener('pointerdown', outside, true); }
    function closeFmt() { if (panel.hidden) return; panel.hidden = true; fmtBtn.classList.remove('on'); fmtBtn.setAttribute('aria-expanded', 'false'); hideFmtTip(); document.removeEventListener('pointerdown', outside, true); }
    panel.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFmt(); (getTa() || fmtBtn).focus(); return; }
      const all = [...panel.querySelectorAll('button:not(:disabled)')], k = all.indexOf(document.activeElement);
      const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 4, ArrowUp: -4 }[e.key];
      if (step && k >= 0) { e.preventDefault(); e.stopPropagation(); all[Math.max(0, Math.min(all.length - 1, k + step))].focus(); }
      else if (!e.metaKey && !e.ctrlKey && !e.altKey) e.stopPropagation();
    });
    // A row of the footer (icon and label, as YTNH's "Clear formatting"); the notes add theirs before the help.
    const footer = panel.querySelector('.fmt-footer');
    const addRow = (cls, icon, label, action) => { const b = h('button', { type: 'button', class: 'fmt-row ' + cls, onpointerdown: e => e.preventDefault(), onclick: action },
      h('span', { class: 'fmt-row-ic', innerHTML: icon }), h('span', { class: 'fmt-row-label' }, label)); footer.insertBefore(b, footer.querySelector('.md-help')); return b; };
    // YTNH's Clear formatting: the lines become plain lines (links stay).
    addRow('md-clear', IC('<path d="m15 3 6 6-10 12H7l-5-5zM7 11l7 7M14 21h7"/>'), 'Clear formatting', () => run('clear', ta => NT.clearFormat(ta.value, ta.selectionStart, ta.selectionEnd)));
    addRow('md-help', IC('<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>'), 'Formatting help', () => { closeFmt(); helpDialog('editor'); });
    const bar = h('div', { class: 'md-tools', role: 'toolbar', 'aria-label': 'Format the notes' }, wrap);
    bar.fmt = { addRow, close: closeFmt, open: openFmt, button: fmtBtn, IC };
    return bar;
  }
  // Markdown from the app (pictures and files it has kept) at the caret of the rich editor or the text box.
  async function insertFiles(ta, get) {
    if (!ta) return;
    if (ta.rich) return ta.insert(get);
    const a = ta.selectionStart, z = ta.selectionEnd;
    const md = await get();
    if (!md || !ta.isConnected) return;
    const before = ta.value.slice(0, a), own = /^(!\[|<img|<figure)/.test(md);
    const ins = (own && before && !before.endsWith('\n') ? '\n' : '') + md + (own ? '\n' : '');
    applyEdit(ta, { text: before + ins + ta.value.slice(z), a: a + ins.length, b: a + ins.length, insert: [a, z, ins] });
  }
  function noteKeys(e) {
    const ta = e.target, mod = isMac ? e.metaKey : e.ctrlKey;
    if (ta.pickKeys?.(e) || ta.namePickKeys?.(e)) return; // #180: the list of cards for a [[link]] (or of names after @) is open
    if (ta.calKeys?.(e)) return; // the calendar after due / sch is open
    // ⌘⇧Enter: a todo card of the to-do line the caret is on.
    if (mod && e.shiftKey && e.key === 'Enter') { e.preventDefault(); ta.makeTodo?.(); return; }
    // #179: Ctrl+Enter (⌘+Enter) keeps the notes, as clicking outside them does.
    if (mod && e.key === 'Enter') { e.preventDefault(); ta.blur(); return; }
    if (mod && !e.shiftKey && !e.altKey && (e.key === 'b' || e.key === 'B')) { e.preventDefault(); applyEdit(ta, NT.wrap(ta.value, ta.selectionStart, ta.selectionEnd, '**')); return; }
    if (mod && !e.shiftKey && !e.altKey && (e.key === 'i' || e.key === 'I')) { e.preventDefault(); applyEdit(ta, NT.wrap(ta.value, ta.selectionStart, ta.selectionEnd, '*')); return; }
    if (mod && !e.shiftKey && !e.altKey && (e.key === 'u' || e.key === 'U')) { e.preventDefault(); applyEdit(ta, NT.wrap(ta.value, ta.selectionStart, ta.selectionEnd, '<u>', '</u>')); return; }
    if (e.key === 'Enter' && !e.shiftKey && !mod && !e.altKey && ta.selectionStart === ta.selectionEnd) {
      if (applyEdit(ta, NT.enterInList(ta.value, ta.selectionStart))) e.preventDefault();
      return;
    }
    if (e.key === 'Tab' && !mod && !e.altKey) {
      if (applyEdit(ta, NT.indentList(ta.value, ta.selectionStart, ta.selectionEnd, e.shiftKey))) e.preventDefault();
    }
  }
  // The rich notes editor (Settings → General; on unless turned off): notes are edited as they look (board-richtext.js).
  const richNotesOn = () => { try { return localStorage.getItem('board.richNotes') !== 'off'; } catch { return true; } };
  // The rich editor's line, as the [[ list, the @ list and the calendar see a text box: the line's text (a
  // to-do line starts with "[ ] "), the caret in it, and replace(a, z, markdown).
  function lineAdapter(rt) {
    return {
      isLine: true, rich: true,
      get value() { return rt.lineState()?.text ?? ''; },
      get selectionStart() { return rt.lineState()?.a ?? 0; },
      get selectionEnd() { return rt.lineState()?.z ?? 0; },
      addEventListener: (...a) => rt.el.addEventListener(...a),
      focus: () => rt.el.focus({ preventScroll: true }),
      isFocused: () => document.activeElement === rt.el,
      caretRect: () => rt.caretRect(),
      replace: (a, z, md) => rt.replaceInLine(a, z, md)
    };
  }
  // Notes changed elsewhere while they were being edited (a todo ticked, a card renamed): lines not edited
  // here take the newer text; a line changed on both sides keeps this one (clash).
  function mergeNotes(base, theirs, mine) {
    const B = base.split('\n'), T2 = theirs.split('\n'), Mi = mine.split('\n');
    if (mine === base) return { text: theirs, clash: false };
    if (theirs === base) return { text: mine, clash: false };
    if (B.length !== T2.length || B.length !== Mi.length) return { text: mine, clash: true };
    let clash = false;
    const out = Mi.map((m, i) => { if (m === B[i]) return T2[i]; if (T2[i] !== B[i] && T2[i] !== m) clash = true; return m; });
    return { text: out.join('\n'), clash };
  }
  // The notes of a card or of the board: shown formatted; a click (or Enter) edits them. #176: `src` is
  // { get(), set(text), placeholder }, so the same field serves cards and the board.
  // opts.focus: drawn in the focus editor (its button there closes it).
  function notesField(src, opts = {}) {
    const arg = src;
    // (A card gone meanwhile, as after opening another board, keeps nothing.)
    if (src.values) { const c = src; src = { owner: c.id, get: () => M.card(doc, c.id)?.notes ?? '', set: t => M.card(doc, c.id) && change(doc => { const x = M.card(doc, c.id), was = x.notes; x.notes = t; stampNoteFiles(x, was, t); BA.pushTicks(doc, was, t); }, { pane: false }), placeholder: 'Notes for this card' }; }
    const canMake = src.owner !== undefined && !readOnly;
    const host = h('div', { class: 'notes-host' }), body = h('div', { class: 'notes-body' });
    // Right-click on a picture or a file link in the notes as shown: the Files tab's menu (as in YTNH).
    if (src.owner !== undefined) host.addEventListener('contextmenu', e => {
      const el = e.target.closest('.notes-view .md-file[data-href], .notes-view .md-fig[data-href]');
      const fe = el && noteFileEntry(src.owner, el.dataset.href);
      if (!fe) return;
      e.preventDefault();
      showMenu(e.clientX, e.clientY, fileActions(src.owner, fe));
    });
    let text = src.get() || '', ta = null, base = text;
    const foldKey = String(src.owner ?? 'board');
    // Keeps text `t` (merged with changes made elsewhere since editing started).
    const keep = t => {
      const now = src.get() ?? '';
      let out = t;
      if (now !== base && now !== t) { const m = mergeNotes(base, now, t); out = m.text; if (m.clash) toast('These notes were changed elsewhere while you edited them. Where a line changed on both sides, yours was kept.'); }
      text = out; base = out;
      if (out !== now) src.set(out);
    };
    // The toolbar stays in place while reading (faded) and editing, so nothing moves when editing starts.
    const tools = readOnly ? null : noteTools(() => ta, () => { edit(); return ta; });
    // To-do lines into todo cards: one line (its button, ⌘⇧Enter) or all open ones (this toolbar button).
    const makeBtn = canMake ? h('button', { type: 'button', class: 'md-tool md-make-all', onpointerdown: e => e.preventDefault(),
      onclick: () => { if (ta) keep(ta.value); makeTodosDialog(src.owner); } }) : null;
    const countOpen = () => { if (!makeBtn) return; const n = BA.openLines(ta ? ta.value : text).length; makeBtn.textContent = '→ Tasks' + (n ? ' (' + n + ')' : ''); makeBtn.disabled = !n;
      makeBtn.title = n ? 'Make task cards of the ' + (n === 1 ? 'open to-do line' : n + ' open to-do lines') : 'No open to-do lines ([ ] …) to make tasks of'; };
    if (makeBtn) tools.prepend(makeBtn); // → Todos on the left; Aa and ☰ on the right
    // With the rich editor: a button shows the Markdown text instead (and back), for this field.
    let plainNow = false;
    // (A row in the formatting menu, as YTNH's Source.)
    const viewBtn = tools && richNotesOn() ? tools.fmt.addRow('md-view', tools.fmt.IC('<path d="M3 17V7l4 5 4-5v10M17 7v10m-3-3 3 3 3-3"/>'), '', () => {
      const cur = ta;
      if (cur) keep(cur.value);
      ta = null; plainNow = !plainNow; syncView(); tools.fmt.close();
      if (cur) edit();
    }) : null;
    const syncView = () => { if (!viewBtn) return; viewBtn.lastChild.textContent = plainNow ? 'Back to the formatted editor' : 'Show the Markdown text'; viewBtn.setAttribute('aria-pressed', String(plainNow)); };
    if (viewBtn) syncView();
    // ☰ The outline, as in Bear: a list of the headings; picking one goes there and the list closes.
    // A heading can be dragged in the list to move its part of the notes (with everything under it).
    const nowText = () => ta ? ta.value : text;
    const heads = () => NT.parse(nowText()).map((it, i) => ({ it, i })).filter(x => x.it.kind === 'h');
    const headTitle = i => nowText().split('\n')[i].replace(/^\s*#+\s*/, '').replace(/\[\[([^\]]+)\]\]/g, (_, t) => BA.splitLink(t).pop() || t)
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*~]/g, '').trim() || '(empty heading)';
    const lineEl = i => ta?.rich ? ta.el.children[i] : ta ? null : body.querySelector(`.notes-view [data-line="${i}"]`);
    const outline = h('div', { class: 'md-outline', hidden: true, role: 'menu', 'aria-label': 'Outline' });
    const outBtn = tools ? h('button', { type: 'button', class: 'md-tool md-outline-btn', title: 'Outline: go to a heading (' + (isMac ? '⇧⌘O' : 'Ctrl+Shift+O') + ')', 'aria-label': 'Outline',
      'aria-haspopup': 'menu', onpointerdown: e => e.preventDefault(), onclick: () => outline.hidden ? openOutline() : closeOutline(),
      innerHTML: tools.fmt.IC('<path d="M4 6h16M8 12h12M8 18h12"/>') }) : null;
    if (outBtn) tools.fmt.button.parentElement.after(outBtn);
    // YTNH's Focus Mode button, right of Aa: the notes in a large editor over the board (where Tasks opens).
    const focusBtn = tools ? h('button', { type: 'button', class: 'md-tool md-focus-btn' + (opts.focus ? ' on' : ''), 'aria-label': opts.focus ? 'Leave the focus editor' : 'Focus editor',
      'aria-pressed': String(!!opts.focus), title: opts.focus ? 'Back to the side panel (Esc)' : 'Focus editor: these notes in a large editor', onpointerdown: e => e.preventDefault(),
      onclick: () => {
        if (opts.focus) return closeFocusNotes();
        // The line the caret is on goes along.
        const ed = body.querySelector('.rt'), b = ed && getSelection().anchorNode && ed.contains(getSelection().anchorNode) ? (getSelection().anchorNode.nodeType === 1 ? getSelection().anchorNode : getSelection().anchorNode.parentElement).closest('.rt-b') : null;
        let line = b ? [...ed.children].indexOf(b) : -1;
        if (ta && !ta.rich) line = ta.value.slice(0, ta.selectionStart).split('\n').length - 1;
        if (ta) keep(ta.value);
        openFocusNotes(arg, line, !!ta);
      }, innerHTML: tools.fmt.IC('<path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/>') }) : null;
    if (focusBtn) tools.fmt.button.parentElement.after(focusBtn);
    const syncOutBtn = () => { if (!outBtn) return; const n = heads().length; outBtn.disabled = !n; outBtn.title = n ? 'Outline: go to a heading (' + (isMac ? '⇧⌘O' : 'Ctrl+Shift+O') + ')' : 'Outline: the notes have no headings yet (# Heading)'; };
    // The heading the reader is in: the last one whose line is above the top of what shows.
    function currentHead(hs) {
      const sc = host.closest('.pane-body, .focus-ed-body'), top = Math.max(sc ? sc.getBoundingClientRect().top : 0, tools.getBoundingClientRect().bottom) + 8;
      let cur = hs[0]?.i;
      for (const { i } of hs) { const el = lineEl(i); if (!el || !el.offsetParent) continue; if (el.getBoundingClientRect().top <= top) cur = i; else break; }
      // Near the end the heading picked last can't reach the top: while it is in view, it is the current one.
      const j = lastJump != null && hs.some(x => x.i === lastJump) ? lineEl(lastJump) : null;
      if (j?.offsetParent) { const b = j.getBoundingClientRect(), v = sc ? sc.getBoundingClientRect() : { bottom: innerHeight }; if (b.top >= top - 4 && b.bottom <= v.bottom) cur = lastJump; }
      if (ta && !ta.rich) { const at = ta.value.slice(0, ta.selectionStart).split('\n').length - 1; cur = hs.filter(x => x.i <= at).pop()?.i ?? cur; }
      return cur;
    }
    let dragFrom = null, lastJump = null;
    function openOutline(byKey) {
      const hs = heads(); if (!hs.length) return;
      const cur = currentHead(hs), min = Math.min(...hs.map(x => x.it.hl || 1));
      outline.replaceChildren(h('div', { class: 'md-outline-head small muted' }, 'Outline'), ...hs.map(({ it, i }) => {
        const b = h('button', { type: 'button', role: 'menuitem', class: 'md-outline-item' + (i === cur ? ' cur' : ''), draggable: !readOnly, style: '--lv:' + ((it.hl || 1) - min), title: headTitle(i),
          onpointerdown: e => { if (ta) e.preventDefault(); }, onclick: () => { closeOutline(); goToLine(i); } }, headTitle(i));
        b.ondragstart = e => { dragFrom = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', headTitle(i)); };
        b.ondragover = e => { if (dragFrom == null) return; e.preventDefault(); outline.querySelectorAll('.drop').forEach(x => x.classList.remove('drop')); b.classList.add('drop'); };
        b.ondragleave = () => b.classList.remove('drop');
        b.ondrop = e => { e.preventDefault(); const f = dragFrom; dragFrom = null; moveSection(f, i); };
        b.ondragend = () => { dragFrom = null; outline.querySelectorAll('.drop').forEach(x => x.classList.remove('drop')); };
        return b;
      }), readOnly ? null : h('div', { class: 'md-outline-end', ondragover: e => { if (dragFrom != null) e.preventDefault(); }, ondrop: e => { e.preventDefault(); const f = dragFrom; dragFrom = null; moveSection(f, Infinity); } }));
      outline.hidden = false; outBtn.classList.add('on'); outBtn.setAttribute('aria-expanded', 'true');
      const r = outBtn.getBoundingClientRect(), hr = host.getBoundingClientRect();
      outline.style.top = px(r.bottom - hr.top + 6); outline.style.left = px(Math.max(0, Math.min(r.left - hr.left, hr.width - outline.offsetWidth)));
      const c = outline.querySelector('.cur'); c?.scrollIntoView({ block: 'nearest' });
      if (byKey) (c || outline.querySelector('.md-outline-item'))?.focus();
      document.addEventListener('pointerdown', outside, true);
    }
    function closeOutline(refocus) {
      if (outline.hidden) return;
      outline.hidden = true; outBtn.classList.remove('on'); outBtn.setAttribute('aria-expanded', 'false');
      document.removeEventListener('pointerdown', outside, true);
      if (refocus && ta) ta.focus();
    }
    const outside = e => { if (!outline.contains(e.target) && e.target !== outBtn) closeOutline(); };
    outline.addEventListener('keydown', e => {
      const items = [...outline.querySelectorAll('.md-outline-item')], k = items.indexOf(document.activeElement);
      if (!e.metaKey && !e.ctrlKey && !e.altKey) e.stopPropagation(); // the board's own keys (arrows, Enter) stay out of the list
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeOutline(true); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); items[Math.max(0, Math.min(items.length - 1, k + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus(); }
      else if (e.key === 'Tab') closeOutline();
    });
    function goToLine(i) {
      lastJump = i;
      if (ta?.rich) return ta.reveal(i);
      if (ta) { // the Markdown text box: the caret to the heading, which comes into view
        const at = ta.value.split('\n').slice(0, i).join('\n').length + (i ? 1 : 0);
        ta.focus(); ta.setSelectionRange(at, ta.value.indexOf('\n', at) < 0 ? ta.value.length : ta.value.indexOf('\n', at));
        const m = h('div', { style: 'position:absolute;visibility:hidden;white-space:pre-wrap;overflow-wrap:break-word;width:' + ta.clientWidth + 'px;font:' + getComputedStyle(ta).font + ';padding:' + getComputedStyle(ta).padding }, ta.value.slice(0, at) || ' ');
        document.body.append(m); const y = m.offsetHeight; m.remove();
        const sc = host.closest('.pane-body, .focus-ed-body'); if (sc) sc.scrollTop += ta.getBoundingClientRect().top + y - 30 - sc.getBoundingClientRect().top - tools.offsetHeight;
        return;
      }
      // Reading: folds that hide it open first.
      const items = NT.parse(text), set = new Set(noteFolds.get(foldKey) || []);
      let opened = false;
      for (const f of [...set]) if (f < i && NT.foldEnd(items, f) > i) { set.delete(f); opened = true; }
      if (opened) { noteFolds.set(foldKey, [...set]); show(); }
      const el = lineEl(i); if (!el) return;
      el.scrollIntoView({ block: 'start' });
      el.classList.remove('md-flash'); void el.offsetWidth; el.classList.add('md-flash');
      setTimeout(() => el.classList.remove('md-flash'), 1700);
    }
    // Moves heading `from` with the lines under it to just before heading `to` (Infinity: to the end).
    function moveSection(from, to) {
      if (from == null || from === to || readOnly) return;
      const t = nowText(), lines = t.split('\n'), items = NT.parse(t), end = NT.foldEnd(items, from);
      if (to > from && to < end) return; // into itself
      const part = lines.splice(from, end - from);
      const at = to === Infinity ? lines.length : to > from ? to - part.length : to;
      lines.splice(at, 0, ...part);
      const out = lines.join('\n');
      noteFolds.delete(foldKey);
      if (ta?.rich) { ta.value = out; keep(ta.value); countOpen(); ta.reveal(at); }
      else if (ta) { ta.value = out; keep(out); goToLine(at); }
      else { keep(out); show(); goToLine(at); }
      closeOutline();
      toast('Moved “' + headTitle(at) + '” with the lines under it.');
    }
    // Focus in the formatting menu or the outline keeps the notes being edited; leaving them for elsewhere ends it.
    // The editor's own menus, and the right-click menu and the dialogs it opens (Rename…, Edit link…).
    const inMenus = el => !!el && (!!tools?.contains(el) || outline.contains(el) || !!el.closest?.('#menu, .menu.submenu, dialog'));
    for (const m of [tools, outline]) m?.addEventListener('focusout', e => {
      const to = e.relatedTarget, el = ta?.rich ? ta.el : ta;
      if (!el || inMenus(to) || to === el) return;
      el.dispatchEvent(new FocusEvent('blur', { relatedTarget: to }));
    });
    host.addEventListener('keydown', e => {
      const mod = isMac ? e.metaKey : e.ctrlKey;
      if (mod && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'o' && outBtn) { e.preventDefault(); e.stopPropagation(); if (outline.hidden) openOutline(true); else closeOutline(true); }
    });
    const editRich = (was, at) => {
      let line = null; // the caret's line, for the [[ list, the @ list and the calendar
      const rt = BoardRich.create({ text, label: src.placeholder, onChange: () => { countOpen(); syncOutBtn(); }, linkLook: chipLook, preview: linkPreview,
        picture: (name, alt) => folderImage(name, alt), files: readOnly ? null : notesFileOps(),
        // Right-click menus: a file link or picture gets the Files tab's commands (on the editor's own text).
        menu: {
          show: (x, y, items) => showMenu(x, y, items),
          file: (href, label, editLink) => {
            if (src.owner === undefined) return null;
            const fe = noteFileEntry(src.owner, href, rt.value);
            // What was typed is kept first (an action may leave the editor).
            return fe ? fileActions(src.owner, fe, { inEditor: true, editLink, text: { get: () => rt.value, set: v => { rt.value = v; keep(v); } } })
              .map(it => it.action && it !== editLink ? { ...it, action: () => { keep(rt.value); it.action(); } } : it) : null;
          },
          image: im => {
            const fe = src.owner === undefined ? null : noteFileEntry(src.owner, 'files/' + im.name, rt.value);
            return fe ? [{ label: 'Show in Files pane', action: () => { keep(rt.value); showFileInPane(src.owner, fe); } },
              ...(readOnly ? [] : [{ label: 'Rename…', action: () => renameFile(src.owner, fe, { get: () => rt.value, set: v => { rt.value = v; keep(v); } }, true) }])] : [];
          },
          askLink: editLinkDialog
        },
        folds: noteFolds.get(foldKey) || [], onFolds: lines => noteFolds.set(foldKey, lines),
        // Pasted or selected text that is a card's title can become a link to it.
        cardTarget: t => { const c = BA.cardByTitle(doc, t); return c ? BA.linkFor(doc, c.id) : null; },
        onMakeTodos: canMake ? lines => { keep(rt.value); makeTodosDialog(src.owner, lines); } : null,
        // A link to nothing: make the card, or keep the text without the link.
        onMissing: readOnly ? null : (target, pt) => {
          const parts = BA.splitLink(target), name = parts[parts.length - 1] || target, home = src.owner || doc.board || null;
          showMenu(pt.x, pt.y, [
            parts.length === 1 ? { label: 'Make the card “' + name + '”' + (home ? ' inside “' + cardTitle(home).replace(/\s+/g, ' ') + '”' : ''), action: () => {
              if (ta === rt) keep(rt.value);
              change(d => { const made = newCard(d, { [d.properties[0].id]: name }); if (home) made.parent = home; else delete made.parent; });
              toast('Made the card “' + name + '”.');
            } } : null,
            { label: 'Remove the link, keep the text', action: () => {
              const t = ta === rt ? rt.value : src.get() ?? '';
              keep(t.replace('[[' + target + ']]', name));
              if (ta === rt) { rt.value = text; } else show();
            } }].filter(Boolean));
        },
        onLink: (target, alt) => { keep(rt.value); linkInfo(target).go(alt); },
        onKey: e => {
          if (line && (line.pickKeys?.(e) || line.namePickKeys?.(e) || line.calKeys?.(e))) return true; // a list or the calendar is open
          const mod = isMac ? e.metaKey : e.ctrlKey;
          if (mod && e.shiftKey && e.key === 'Enter') { e.preventDefault(); rt.makeTodo?.(); return true; }
          if ((mod && e.key === 'Enter') || e.key === 'Escape') { e.preventDefault(); rt.el.blur(); return true; } // #179: keeps the notes
          return false;
        },
        // A to-do line that is a todo card: ticking it sets the card's status at once.
        onTick: i => {
          const t = BA.linkOfLine(rt.value.split('\n')[i]), c = t && BA.cardByTitle(doc, t);
          if (!T.isTodo(c)) return;
          const was = T.statusOf(c);
          keep(rt.value);
          const now = M.card(doc, c.id);
          if (now && T.statusOf(now) === 'Done' && was !== 'Done') playDoneSound();
          rt.redecorate();
        },
        // Nothing here is saved: the grey line after a linked to-do, and the tint of @Name, due … and sch ….
        decorate: blocks => {
          const names = BA.names(doc), marks = { at: [], due: [], sch: [] };
          for (const { el, line: md } of blocks) {
            const t = el.dataset.kind === 'task' ? BA.linkOfLine(md) : '', lc = t && BA.cardByTitle(doc, t);
            if (lc && T.isTodo(lc)) el.dataset.meta = linkedMeta(lc); else delete el.dataset.meta;
            if (el.dataset.kind !== 'task' || t || el.dataset.checked || !window.Highlight) continue;
            const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            for (let n; (n = w.nextNode());) for (const r of BA.markRanges(n.nodeValue, { names })) {
              const rg = document.createRange(); rg.setStart(n, r.start); rg.setEnd(n, r.end); (marks[r.kind] || marks.at).push(rg);
            }
          }
          if (window.CSS?.highlights) for (const k of Object.keys(marks)) CSS.highlights.set('rt-' + k, new Highlight(...marks[k]));
        } });
      ta = rt;
      rt.noteOwner = src.owner;
      line = lineAdapter(rt);
      line.noteOwner = src.owner;
      if (canMake) rt.makeTodo = (at = rt.caretLine()) => {
        if (!BA.openLines(rt.value).some(l => l.src === at)) return toast('Put the caret on an open to-do line ([ ] …) to make a task card of it.');
        keep(rt.value);
        makeTodosDialog(src.owner, [at]);
      };
      rt.el.addEventListener('blur', e => { if (ta !== rt || rt.owns(e.relatedTarget) || inMenus(e.relatedTarget) || !document.hasFocus()) return; keep(rt.value); ta = null; if (window.CSS?.highlights) for (const k of ['at', 'due', 'sch']) CSS.highlights.delete('rt-' + k); show(); });
      rt.el.style.minHeight = Math.max(90, was) + 'px';
      // "→ todo" beside an open to-do line under the pointer (outside the text, so it is never typed into).
      const make = canMake ? h('button', { type: 'button', class: 'md-make rt-make', hidden: true, title: 'Make a task card of this line (' + (isMac ? '⌘⇧↩' : 'Ctrl+Shift+Enter') + ')',
        onpointerdown: e => e.preventDefault(), onclick: () => rt.makeTodo(+make.dataset.line) }, '→ task') : null;
      if (make) {
        rt.el.addEventListener('pointermove', e => {
          const b = e.target.closest?.('.rt-b');
          const i = b ? [...rt.el.children].indexOf(b) : -1;
          if (i < 0 || !BA.openLines(rt.value).some(l => l.src === i)) { make.hidden = true; return; }
          const box = b.getBoundingClientRect(), host2 = body.getBoundingClientRect();
          make.dataset.line = i; make.hidden = false;
          make.style.top = px(box.top - host2.top + 1); make.style.right = '0px';
        });
        body.addEventListener('pointerleave', () => { make.hidden = true; });
      }
      body.replaceChildren(rt.el, linkPicker(line), ...(canMake ? [namePicker(line), markCalendar(line), make] : []));
      tools?.classList.remove('idle');
      rt.focus(at);
    };
    const edit = at => {
      if (readOnly) return lockNotice();
      if (ta) return;
      text = src.get() ?? text; base = text; // what editing starts from (changes made elsewhere are merged with it)
      // #172: the text box is as tall as the notes were (and grows while typing), so it doesn't shrink.
      const was = body.firstElementChild?.offsetHeight || 0;
      if (richNotesOn() && !plainNow) return editRich(was, at);
      const fitNotes = el => { el.style.height = 'auto'; el.style.height = Math.max(90, was, el.scrollHeight + 2) + 'px'; };
      ta = h('textarea', { class: 'notes-edit', value: text, placeholder: 'Add notes…  (**bold**, - list, [ ] to do)', 'aria-label': src.placeholder, oninput: () => { fitNotes(ta); countOpen(); syncOutBtn(); }, onkeydown: noteKeys });
      ta.noteOwner = src.owner;
      if (canMake) ta.makeTodo = () => {
        const line = ta.value.slice(0, ta.selectionStart).split('\n').length - 1;
        if (!BA.openLines(ta.value).some(l => l.src === line)) return toast('Put the caret on an open to-do line ([ ] …) to make a task card of it.');
        keep(ta.value);
        makeTodosDialog(src.owner, [line]);
      };
      const save = () => keep(ta.value);
      ta.addEventListener('change', save);
      const mine = ta;
      ta.addEventListener('blur', e => { if (ta !== mine || inMenus(e.relatedTarget) || !document.hasFocus()) return; save(); ta = null; show(); });
      // Pictures and files pasted or dropped into the text box: kept next to the board file, linked here.
      if (!readOnly) {
        const ops = notesFileOps();
        ta.addEventListener('paste', e => {
          const fl = [...(e.clipboardData?.files || [])], one = (e.clipboardData?.getData('text/plain') || '').trim();
          if (fl.length && (!one || fl.some(f => one.includes(f.name)))) { e.preventDefault(); insertFiles(mine, () => ops.save(fl)); return; }
          const path = !one.includes('\n') && ops.path(one);
          if (path) { e.preventDefault(); insertFiles(mine, async () => '[' + path.label + '](' + path.href + ')'); }
        });
        ta.addEventListener('dragover', e => { if (e.dataTransfer?.types?.includes('Files')) e.preventDefault(); });
        ta.addEventListener('drop', e => { const fl = [...(e.dataTransfer?.files || [])]; if (!fl.length) return; e.preventDefault(); insertFiles(mine, () => ops.save(fl)); });
      }
      body.replaceChildren(ta, linkPicker(ta), ...(canMake ? [namePicker(ta), markCalendar(ta)] : []));
      tools?.classList.remove('idle');
      fitNotes(ta);
      ta.focus();
    };
    const show = () => {
      tools?.fmt.close(); // editing ended: the formatting menu closes with it
      const keys = e => { if (e.key === 'Enter') { e.preventDefault(); edit(); } };
      tools?.classList.add('idle');
      body.replaceChildren(text
        ? h('div', { class: 'notes-view', tabIndex: 0, title: 'Click to edit', onclick: e => { if (!e.target.closest('a,.md-check,.md-make,.md-card,.md-fold,.md-fig,.md-file')) edit({ x: e.clientX, y: e.clientY }); }, onkeydown: keys },
          notesNode(text, { mode: 'pane', onMake: canMake ? line => makeTodosDialog(src.owner, [line]) : null,
            onToggle: line => { if (!tickLinked(text, line)) { src.set(NT.toggleTask(text, line)); text = src.get() ?? text; show(); } /* read-only: nothing changes */ host.querySelector(`.md-check[data-src="${line}"]`)?.focus(); } }))
        : h('div', { class: 'notes-view empty', tabIndex: 0, 'aria-label': src.placeholder, onclick: edit, onkeydown: keys }, 'Add notes…'));
      if (text) readFolds(body.firstElementChild);
      countOpen(); syncOutBtn();
    };
    // Folding in the read view: ▾ beside a heading or a list item with lines under it (the same lines as in the
    // editor); folded ones show ▸ and … and stay folded while the app is open.
    function readFolds(view) {
      const items = NT.parse(text), set = new Set(noteFolds.get(foldKey) || []), hide = new Set();
      const rows = new Map([...view.querySelectorAll('[data-line]')].map(r => [+r.dataset.line, r]));
      items.forEach((it, i) => {
        const end = NT.foldEnd(items, i), row = rows.get(i);
        if (!row || it.kind === 'blank' || it.kind === 'p' || end <= i + 1) { set.delete(i); return; }
        const folded = set.has(i);
        row.classList.add('md-foldable');
        row.classList.toggle('md-folded', folded);
        const fb = h('button', { type: 'button', class: 'md-fold' + (folded ? ' is-folded' : ''), title: folded ? 'Show the lines under it' : 'Fold the lines under it', 'aria-expanded': String(!folded),
          onclick: e => { e.stopPropagation(); if (folded) set.delete(i); else set.add(i); noteFolds.set(foldKey, [...set]); show(); } });
        fb.innerHTML = BoardRich.CHEVRON;
        row.prepend(fb);
        if (folded && !hide.has(i)) for (let j = i + 1; j < end; j++) hide.add(j);
      });
      for (const j of hide) rows.get(j)?.classList.add('md-hidden');
    }
    host.append(...[tools, body, outBtn && outline].filter(Boolean));
    host.edit = edit;
    host.goToLine = goToLine;
    show();
    return host;
  }
  // ---------- #176: the Notes tab ----------
  // One card: its title and its notes, as tall as the pane. Several cards: each card's notes under its title;
  // a click on one edits that card. No card: the notes of the board itself.
  function notesTab(sel) {
    const big = el => { el.classList.add('notes-big'); return el; };
    // The notes of another card (or of the board), opened from "Linked from": shown here without leaving the
    // selected card; ← goes back to its own notes. Selecting something else ends it.
    if (notesFor && (notesFor.sel !== selKey() || (notesFor.owner && !M.card(doc, notesFor.owner)))) notesFor = null;
    if (notesFor) {
      const o = notesFor.owner, name = o ? cardTitle(o) || 'Untitled' : 'Board notes';
      const path = o ? [null, ...M.pathOf(doc, M.card(doc, o).parent || null).map(c => c.id)].map(b => b ? cardTitle(b).replace(/\s+/g, ' ') : 'Main board').join(' › ') : '';
      const back = sel.length === 1 ? cardTitle(sel[0].id).replace(/\s+/g, ' ') : sel.length ? sel.length + ' cards' : 'the board';
      return [h('section', { class: 'notes-tab' },
        h('div', { class: 'notes-other' },
          h('button', { class: 'link small notes-back', title: 'Back to the notes of ' + back, onclick: () => { notesFor = null; renderPane(); } }, '← ' + back),
          h('div', { class: 'notes-for', title: name }, (o ? 'Notes of ' : '') + name),
          path ? h('div', { class: 'small muted notes-path' }, path) : null),
        big(o ? notesField(M.card(doc, o)) : boardNotesField()))];
    }
    if (sel.length === 1) {
      const c = sel[0], name = cardTitle(c.id) || 'Untitled';
      return [h('section', { class: 'notes-tab' }, h('div', { class: 'notes-for', title: name }, name), big(notesField(c)))];
    }
    if (sel.length > 1) {
      return [h('section', { class: 'notes-tab' },
        sel.map(c => h('div', { class: 'notes-of' },
          subhead(h('button', { class: 'link notes-card', title: 'Select only this card', onclick: () => { selected = new Set([c.id]); renderSelection(); renderPane(); } }, cardTitle(c.id) || 'Untitled')),
          c.notes.trim() ? h('div', { class: 'notes-view', title: 'Click to edit this card’s notes', onclick: e => { if (!e.target.closest('a,.md-check')) openInPane(c.id, { notes: true }); } }, notesNode(c.notes, { mode: 'pop' }))
            : h('button', { class: 'link small notes-add', onclick: () => openInPane(c.id, { notes: true }) }, 'Add notes…'))))];
    }
    return [h('section', { class: 'notes-tab' },
      h('div', { class: 'subhead', title: 'Kept in the board file' }, h('span', {}, 'Board notes')),
      big(boardNotesField()))];
  }
  const boardNotesField = () => notesField({ owner: null, get: () => doc.notes || '', placeholder: 'Notes for this board',
    set: t => change(doc => { const was = doc.notes || ''; if (t.trim()) doc.notes = t; else delete doc.notes; stampNoteFiles(doc, was, t); BA.pushTicks(doc, was, t); }, { pane: false }) });
  // ---------- the focus editor (YTNH's Focus Mode) ----------
  // The same notes in a large editor, in Tasks's frame over the board. Its button (pressed), ✕, a click
  // beside it or Esc (when not typing: Esc in the text first ends editing) go back to the side panel.
  let focusEd = null;
  function openFocusNotes(arg, line = -1, editing = true) {
    if (focusEd) return;
    closeMenu();
    const owner = arg.values ? arg.id : arg.owner;
    const title = owner ? (cardTitle(owner) || 'Untitled').replace(/\s+/g, ' ') : 'Board notes';
    const field = notesField(arg, { focus: true });
    field.classList.add('notes-big');
    const scroll = h('div', { class: 'pane-body focus-ed-body' }, h('section', { class: 'notes-tab' }, field));
    const head = h('div', { class: 'gs-head focus-ed-head' }, h('span', { class: 'mw-title', title }, title), h('span', { class: 'spacer' }),
      h('button', { class: 'ib gs-close', title: 'Close (Esc)', 'aria-label': 'Close the focus editor', onclick: closeFocusNotes }, '✕'));
    const page = h('div', { class: 'gs focus-ed', role: 'dialog', 'aria-label': 'Notes: ' + title }, head, scroll);
    const back = h('div', { class: 'gs-back', onpointerdown: e => { if (e.target === back) closeFocusNotes(); } }, page);
    focusEd = { back, page, field };
    document.addEventListener('keydown', focusKeys, true);
    document.body.append(back);
    page.tabIndex = -1;
    if (editing || line >= 0) { field.edit(); if (line >= 0) field.goToLine(line); }
    else page.focus();
  }
  function focusKeys(e) {
    if (e.key !== 'Escape' || !focusEd || dialog.open) return;
    const a = document.activeElement;
    if (a && focusEd.page.contains(a) && a.closest('.rt, textarea, .fmt-panel, .md-outline, .rt-float')) return; // the editor's own Esc
    e.preventDefault(); e.stopPropagation();
    closeFocusNotes();
  }
  function closeFocusNotes() {
    if (!focusEd) return;
    const f = focusEd;
    if (f.page.contains(document.activeElement)) document.activeElement.blur(); // keeps what was typed
    focusEd = null;
    document.removeEventListener('keydown', focusKeys, true);
    f.back.remove();
    renderPane();
  }
  let notesFor = null;
  const selKey = () => [...selected].sort().join(',');
  // Opens the notes of card `owner` (null: the board's) in the Notes tab, line `line` picked out.
  function openNotesOf(owner, line = -1) {
    notesFor = { owner, sel: selKey() };
    paneTab = 'notes';
    if (document.body.classList.contains('no-pane')) togglePane();
    renderPane();
    const el = line >= 0 && $('paneBody').querySelector(`.notes-host .md-line[data-line="${line}"]`);
    if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('md-flash'); setTimeout(() => el.classList.remove('md-flash'), 1600); }
  }

  // ---------- to-do lines into todo cards ----------
  // The lines are shown as they will be read (title, Assigned, Due, Scheduled), each can be left out or its title
  // changed, and "Put them in" picks the board: inside the card of the notes (the default), next to it, a board
  // up its path, another card on its board, or a new card.
  function makeTodosDialog(owner, only = null) {
    if (readOnly) return lockNotice();
    const names = BA.names(doc), today = T.todayISO();
    const open = BA.openLines(BA.notesOf(doc, owner)).filter(l => !only || only.includes(l.src));
    if (!open.length) return toast('No open to-do lines ([ ] …) to make tasks of.');
    const rows = open.map(l => {
      const r = BA.readMarks(l.text, { names, today });
      const box = h('input', { type: 'checkbox', checked: true, 'aria-label': 'Make a task of this line', onchange: count });
      const title = h('input', { class: 'mk-title', value: r.title, 'aria-label': 'Title of the task', oninput: count });
      const meta = [r.assigned.join(', '), r.due && 'due ' + BA.showDay(r.due), r.scheduled.length && 'sch ' + r.scheduled.map(BA.showDay).join(', ')].filter(Boolean).join(' · ');
      return { l, r, box, title, el: h('label', { class: 'mk-row' }, box, h('span', { class: 'mk-main' }, title, h('span', { class: 'small muted mk-meta' }, meta || 'No owner or dates'))) };
    });
    const oc = owner ? M.card(doc, owner) : null;
    const home = oc ? oc.parent || null : doc.board || null; // the board the notes' card is on (board notes: the open board)
    const flat = id => cardTitle(id).replace(/\s+/g, ' ').trim();
    const opts = [];
    if (oc) opts.push(['in:' + owner, 'Inside “' + flat(owner) + '”']);
    opts.push(['in:' + (home || ''), (oc ? 'Next to it, on ' : 'On ') + (home ? '“' + flat(home) + '”' : 'the main board')]);
    for (const b of [null, ...M.pathOf(doc, home).map(c => c.id)].filter(b => (b || null) !== home).reverse()) opts.push(['in:' + (b || ''), '↑ ' + (b ? flat(b) : 'Main board')]);
    const here = doc.cards.filter(c => (c.parent || null) === home && c.id !== owner).sort((a, b) => flat(a.id).localeCompare(flat(b.id)));
    const place = h('select', { 'aria-label': 'Put them in' },
      opts.map(([v, t]) => h('option', { value: v }, t)),
      here.length ? h('optgroup', { label: 'Inside another card on ' + (home ? '“' + flat(home) + '”' : 'the main board') }, here.map(c => h('option', { value: 'in:' + c.id }, flat(c.id)))) : null,
      h('option', { value: 'new' }, '+ New card…'));
    const go = h('button', { class: 'primary', value: 'ok' });
    function count() { const n = rows.filter(r => r.box.checked && r.title.value.trim()).length; go.textContent = 'Make ' + n + ' task' + (n === 1 ? '' : 's'); go.disabled = !n; }
    count();
    const form = h('form', { method: 'dialog', class: 'mk-form', onsubmit: () => { dialog.returnValue = 'ok'; } },
      h('h2', {}, 'Make tasks from ' + (open.length === 1 ? 'a to-do line' : open.length + ' to-do lines')),
      h('div', { class: 'mk-rows' }, rows.map(r => r.el)),
      h('div', { class: 'mk-place' }, h('span', {}, 'Put them in'), place),
      h('p', { class: 'small muted mk-hint' }, '@Name sets Assigned, due 20/12/2026 sets Due, sch 15/12/2026, 18/12/2026 sets Scheduled. Each line becomes a link to its card.'),
      h('div', { class: 'buttons' }, h('div', { class: 'right' }, h('button', { type: 'button', onclick: () => dialog.close('cancel') }, 'Cancel'), go)));
    openDialog([form], async rv => {
      if (rv !== 'ok') return;
      const picks = rows.filter(r => r.box.checked && r.title.value.trim()).map(r => ({ src: r.l.src, ...r.r, title: r.title.value }));
      let target = place.value, newName = null;
      if (target === 'new') { newName = (await ask('Put the tasks in a new card: its name', ''))?.trim(); if (!newName) return; }
      let made = [], where = '';
      change(doc => {
        let parent;
        if (newName) {
          const n = M.addCard(doc, { [doc.properties[0].id]: newName });
          if (home) n.parent = home; else delete n.parent;
          parent = n.id; where = 'inside the new card “' + newName + '”';
        } else { parent = target.slice(3) || null; where = parent ? (parent === owner ? 'inside “' + flat(parent) + '”' : 'in “' + flat(parent) + '”') : 'on the main board'; }
        made = BA.makeTodos(doc, owner, picks, parent);
      });
      if (made.length) toast('Made ' + made.length + ' todo' + (made.length === 1 ? '' : 's') + ' ' + where + '.');
    });
    rows[0].title.focus(); rows[0].title.select();
  }
  // "Linked from" in the Card tab's Contents: the notes the card was made from, and the notes that link to it.
  function linkedFromField(c) {
    const o = BA.origin(doc, c.id);
    const back = BA.backlinks(doc, c.id).filter(b => !(o && b.owner === o.owner && b.src === o.src));
    if (!o && !back.length) return null;
    const whose = owner => owner ? cardTitle(owner).replace(/\s+/g, ' ') || 'Untitled' : 'Board notes';
    const pathOf = owner => owner ? [null, ...M.pathOf(doc, owner).map(x => x.id)].map(b => b ? cardTitle(b).replace(/\s+/g, ' ') : 'Main board').join(' › ') : '';
    const open = (owner, src) => h('button', { class: 'link small lf-open', title: 'Open these notes here, without leaving this card', onclick: () => openNotesOf(owner, src) }, whose(owner));
    return h('div', { class: 'field linked-from' }, h('span', { class: 'name' }, 'Linked from'),
      o ? h('div', { class: 'lf-item' },
        h('div', { class: 'small' }, 'Made from the notes of ', open(o.owner, o.src)),
        o.owner ? h('div', { class: 'small muted' }, pathOf(o.owner)) : null,
        h('div', { class: 'small muted lf-line' }, '“' + o.line + '”' + (o.gone ? ' · the line was removed from the notes' : ''))) : null,
      back.length ? h('div', { class: 'lf-item' }, h('div', { class: 'small muted' }, 'Mentioned in'),
        back.map(b => h('div', { class: 'lf-back' }, open(b.owner, b.src), b.same ? h('span', { class: 'small muted', title: 'Another card has the same title, so this link may mean that one' }, ' (same title)') : null,
          h('div', { class: 'small muted lf-line' }, '“' + b.line + '”')))) : null);
  }


  // #146, #149, #150, #151: the "Show on cards" controls, the same in the Board tab (whole board) and the
  // Card tab (selected cards). `isOn(key)` is true, false or 'mixed' for key 'title', 'names', 'notes' or a
  // property id; `dateOf(id)` is a date property's format ('' for the default, 'mixed' when cards differ).
  // In the Card tab `board` names what the board would do, for the default choice of the date lists.
  // How a date is shown on cards: the name in the list, an example as its tooltip (and the field's, for the one chosen).
  // data-tip carries the same example for a host that draws its own tooltips (YTNH removes native ones).
  const DATE_FORMATS = [['date', 'Date', 'e.g. 30/11/2026'], ['week', 'Week', 'e.g. W48 2026'], ['month', 'Month', 'e.g. Nov 2026'], ['quarter', 'Quarter', 'e.g. Q4 2026'], ['year', 'Year', 'e.g. 2026']];
  const DAY_FORMAT = ['', 'Day', 'e.g. 30 Nov 2026'];
  function showOnRows(heading, { isOn, toggle, dateOf, setDate, board = null }) {
    const chip = (key, name, title) => {
      const on = isOn(key);
      return h('button', { class: 'chip' + (on === true ? ' on' : on === 'mixed' ? ' mixed' : ''), 'aria-pressed': on === 'mixed' ? 'mixed' : String(on), title, onclick: () => toggle(key) }, name);
    };
    const dateProps = doc.properties.filter(p => p.type === 'date');
    const formatOf = f => DATE_FORMATS.find(d => d[0] === f) || DAY_FORMAT;
    const boardName = id => 'As board (' + formatOf(board?.dates?.[id])[1] + ')';
    return [h('div', { class: 'row chiprow', 'data-k': 'show' }, h('label', {}, heading || 'Show'), h('div', { class: 'chips' },
        chip('title', doc.properties[0].name), doc.properties.slice(1).map(p => chip(p.id, p.name)),
        chip('names', 'Names', 'Show the property names next to the values (the values are always shown)'),
        chip('notes', 'Notes', 'Show the notes at the bottom of the card')), h('span')),
      // The date properties under one heading, so each row needs only the property's name.
      dateProps.length ? subhead('Dates shown as') : null,
      ...dateProps.map(p => {
        const cur = dateOf(p.id), shown = cur === '' && board ? formatOf(board.dates?.[p.id]) : formatOf(cur);
        return h('div', { class: 'row', 'data-k': 'date-format', 'data-half': true }, h('label', { title: 'How “' + p.name + '” is shown on cards' }, p.name),
          h('select', { 'aria-label': 'Show ' + p.name + ' as', title: cur === 'mixed' ? '' : shown[2], 'data-tip': cur === 'mixed' ? null : shown[2], onchange: e => setDate(p.id, e.target.value) },
            cur === 'mixed' ? h('option', { value: 'mixed', selected: true, disabled: true }, 'Mixed') : null,
            h('option', { value: '', selected: cur === '', title: board ? formatOf(board.dates?.[p.id])[2] : DAY_FORMAT[2], 'data-tip': board ? formatOf(board.dates?.[p.id])[2] : DAY_FORMAT[2] }, board ? boardName(p.id) : DAY_FORMAT[1]),
            DATE_FORMATS.map(([k, n, ex]) => h('option', { value: k, selected: cur === k, title: ex, 'data-tip': ex }, n))), h('span'));
      })];
  }

  // #135: a text box as tall as its text (it can still be dragged taller).
  // Browsers that can size a text box to its text with CSS (field-sizing) need no measuring, which would make
  // the browser lay the page out again in the middle of every redraw.
  const SIZES_ITSELF = typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content');
  const fitHeight = ta => { if (SIZES_ITSELF) return; ta.style.height = 'auto'; ta.style.height = (ta.scrollHeight + 2) + 'px'; };
  // A todo's repeat rule (YTNH's): one card for the series; its Scheduled date is the next occurrence.
  function repeatEditor(c) {
    const r = c.recurrence || null;
    const set = rule => change(doc => { if (!T.setRecurrence(doc, c.id, rule)) toast('That repeat rule is not complete.'); });
    const base = () => ({ ...(r || {}), interval: r?.interval || 1, startDate: r?.startDate || T.firstScheduled(c) || T.todayISO() });
    const freq = h('select', { 'aria-label': 'Repeat', onchange: e => {
      const f = e.target.value;
      if (!f) return set(null);
      const b = base(), rule = { frequency: f, interval: b.interval, startDate: b.startDate };
      if (f === 'weekly') rule.weekDays = r?.weekDays?.length ? r.weekDays : [new Date(b.startDate + 'T00:00:00Z').getUTCDay()];
      set(rule);
    } }, [['', 'Does not repeat'], ['daily', 'Daily'], ['weekdays', 'Weekdays'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly']].map(([v, t]) => h('option', { value: v, selected: (r?.frequency || '') === v }, t)));
    if (!r) return h('div', { class: 'field' }, h('span', { class: 'name' }, 'Repeat'), freq);
    const unit = { daily: 'days', weekdays: 'weekdays', weekly: 'weeks', monthly: 'months', yearly: 'years' }[r.frequency];
    const every = h('input', { type: 'number', min: 1, step: 1, value: r.interval, style: { width: '4.5em' }, 'aria-label': 'Every how many ' + unit, onchange: e => set({ ...r, interval: Math.max(1, Math.floor(+e.target.value || 1)) }) });
    const start = dateField(r.startDate, { label: 'Repeat from' });
    start.addEventListener('change', () => { const d = M.parseDate(start.value); if (d) set({ ...r, startDate: d, ...(r.frequency === 'monthly' && r.monthlyMode !== 'relative' ? { dayOfMonth: new Date(d + 'T00:00:00Z').getUTCDate() } : {}) }); });
    const DAYS = [[1, 'M'], [2, 'T'], [3, 'W'], [4, 'T'], [5, 'F'], [6, 'S'], [0, 'S']], NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const days = r.frequency === 'weekly' ? h('div', { class: 'seg days', role: 'group', 'aria-label': 'On these days' }, DAYS.map(([d, t]) => {
      const on = r.weekDays?.includes(d);
      return h('button', { class: on ? 'on' : '', 'aria-pressed': String(!!on), title: NAMES[d], onclick: () => {
        const next = on ? r.weekDays.filter(x => x !== d) : [...(r.weekDays || []), d];
        if (next.length) set({ ...r, weekDays: next });
      } }, t);
    })) : null;
    const next = T.firstScheduled(c);
    const done = Object.values(c.occurrenceStates || {}).filter(st => st === 'Done').length;
    return h('div', { class: 'field' }, h('span', { class: 'name' }, 'Repeat'),
      h('div', { class: 'inline' }, freq, h('span', { class: 'muted small' }, 'every'), every, h('span', { class: 'muted small' }, unit)),
      days,
      h('div', { class: 'inline' }, h('span', { class: 'muted small' }, 'from'), start),
      h('span', { class: 'muted small' }, T.describe(r) + (next ? ' · next ' + Q.label(M.prop(doc, T.ID.scheduled), next) : ' · no more dates') + (done ? ' · ' + done + ' done so far' : '') + '. Ticking it done moves it on to the next date.'));
  }
  // What a card holds, and the boards it is linked into as well.
  function insideEditor(c) {
    const r = T.progress(doc, c.id), kids = M.childrenOf(doc, c.id).length;
    const also = (c.also || []).filter(b => b !== M.boardKey(c.parent));
    return h('div', { class: 'field' }, h('span', { class: 'name' }, 'Inside'),
      h('div', { class: 'inline' },
        r.cards ? h('span', { class: 'small' },  kids + ' card' + (kids > 1 ? 's' : '') + (r.cards > kids ? ' (' + r.cards + ' in all)' : '') + (r.todos ? ' · ' + r.done + ' of ' + r.todos + ' tasks done' : '') ) : null,
        h('button', { class: 'link small', title: 'Open the board inside this card (' + (isMac ? '⌘↓' : 'Ctrl+↓') + ')', onclick: () => goToBoard(c.id) }, r.cards ? 'Open ›' : 'Add ›')),
      also.length ? h('div', { class: 'small muted' }, 'Also linked into: ', also.map((b, i) => [i ? ', ' : '', h('button', { class: 'link small', onclick: () => goToBoard(b || null) }, b ? cardTitle(b) : 'Main board'),
        h('button', { class: 'link small', title: 'Take it off that board', onclick: () => change(doc => M.unlinkCard(doc, c.id, b || null)) }, '×')])) : null);
  }
  function cardEditor(cards) {
    const one = cards.length === 1;
    const ids = cards.map(c => c.id);
    // The panel is redrawn only when the change affects other fields (#116: amounts per period of a date).
    // A todo's Status goes through BoardTodo (a repeating todo moves on to its next occurrence).
    const commit = (propId, raw) => propId === T.ID.status
      ? changeStatus(ids, doc => { for (const id of ids) T.isTodo(M.card(doc, id)) ? T.setStatus(doc, id, raw) : M.setValue(doc, id, propId, raw); })
      : change(doc => { for (const id of ids) M.setValue(doc, id, propId, raw); }, { pane: doc.properties.some(q => q.per === propId) || propId === T.PID.end || propId === T.PID.approvedEnd });
    const anyTodo = cards.some(T.isTodo), anyProject = cards.some(T.isProject);
    const common = p => {
      const keys = new Set(cards.map(c => JSON.stringify(c.values[p.id])));
      return keys.size === 1 ? cards[0].values[p.id] : undefined;
    };
    const fields = doc.properties.map((p, i) => {
      if (T.isTodoProp(p) && p.builtin !== 'assigned' && !anyTodo) return null; // the todo properties are for todos (Assigned is for every card)
      if (T.isProjectProp(p) && !anyProject) return null; // the project fields are for projects
      // A field the approval system owns is shown, not edited: it changes there and comes in with the next sync.
      const owner = cards.find(c => T.synced(c, p.id));
      if (owner) {
        const v = common(p);
        return h('div', { class: 'field synced', title: 'From ' + owner.ext.system + ' (' + owner.ext.id + '): change it there; it updates here on the next sync' },
          h('span', { class: 'name' }, '🔒 ' + p.name), h('span', { class: 'ro' }, v === undefined ? 'Mixed' : M.isEmpty(v) ? '—' : p.type === 'number' ? Q.formatNumber(v) : L.valueText(p, v)));
      }
      const val = common(p);
      const mixed = val === undefined;
      let input;
      if (p.type === 'checkbox') {
        input = h('input', { type: 'checkbox', checked: !!val, onchange: e => commit(p.id, e.target.checked) });
        if (mixed) input.indeterminate = true;
      } else if (one && Q.perProp(doc, p)) {
        return amountsField(cards[0], p, commit);
      } else if (i === 0) {
        input = h('textarea', { class: 'titlebox', rows: 1, value: mixed ? '' : val, placeholder: mixed ? 'Mixed' : 'Title', oninput: e => fitHeight(e.target), onchange: e => commit(p.id, cleanTitle(e.target.value)),
          // #171: Shift+Enter starts a new line in the title; Enter alone finishes.
          onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.target.blur(); } } });
      } else if (M.multiDates(p)) {
        return dateListField(cards, p);
      } else if (p.multi) {
        return multiField(cards, p);
      } else {
        const type = p.type === 'date' ? 'date' : p.type === 'number' ? 'number' : 'text';
        const isRange = !mixed && M.isRange(val);
        const start = mixed ? '' : M.startOf(val);
        const shown = mixed ? '' : p.type === 'tags' ? val.join(', ') : start ?? '';
        // Dates use YTNH's date field and calendar; text with a list of values uses a dropdown.
        const pick = p.type === 'text' && p.values.length;
        const make = (v, label) => p.type === 'date' ? dateField(v, { label, placeholder: mixed && label === p.name ? 'Mixed' : 'DD/MM/YYYY' })
          : pick ? valueSelect(p, v, { mixed: mixed && label === p.name, label })
          : h('input', { type, value: v, step: type === 'number' ? 'any' : null, placeholder: mixed && label === p.name ? 'Mixed' : p.type === 'tags' ? 'tag, tag' : label === p.name ? '' : 'to', 'aria-label': label });
        input = make(shown, p.name);
        const to = M.rangeTypes.includes(p.type) ? make(isRange ? val.to : '', p.name + ' to') : null;
        if (to) to.hidden = !isRange;
        const commitValue = () => commit(p.id, to && to.value.trim() !== '' ? { from: input.value, to: to.value } : input.value);
        input.addEventListener('change', commitValue);
        to?.addEventListener('change', commitValue);
        const listId = 'vals-' + p.id;
        if (p.type === 'text' && !pick) { input.setAttribute('list', listId); to.setAttribute('list', listId); }
        const dash = to ? h('span', { class: 'muted', hidden: !isRange }, '–') : null;
        const toggle = to ? h('button', { class: 'link', title: isRange ? 'Make this a single value' : 'Make this a range, so the card spans several boxes', onclick: () => {
          if (to.hidden) { to.hidden = dash.hidden = false; to.focus(); } else { to.value = ''; commitValue(); renderPane(); }
        } }, isRange ? '×' : '↔') : null;
        return h('div', { class: 'field' }, h('span', { class: 'name', title: 'Edit property', onclick: () => propertyDialog(p.id) }, p.name),
          h('div', { class: 'inline' }, input, dash, to, toggle),
          p.type === 'text' ? h('datalist', { id: listId }, Q.axisKeys(p, doc.cards).filter(k => k).map(k => h('option', { value: k }))) : null);
      }
      return h('div', { class: 'field' }, h('span', { class: 'name', title: 'Edit property', onclick: () => propertyDialog(p.id) }, p.name), input);
    });
    const links = one ? doc.connections.filter(k => k.from === ids[0] || k.to === ids[0]) : [];
    const arrows = links.length ? h('div', { class: 'field wide' },
      links.map(k => {
        const out = k.from === ids[0], other = out ? k.to : k.from;
        return h('div', { class: 'term' },
          h('button', { class: 'link', style: { textAlign: 'left' }, title: 'Select this arrow', onclick: () => selectArrow(k.id) },
            (out ? '→ ' : '← ') + cardTitle(other) + ' · ' + (M.arrowType(doc, k.type)?.name || '')),
          h('button', { title: 'Delete arrow', onclick: () => deleteArrow(k.id) }, '×'));
      })) : null;
    const traceField = one && links.length ? h('div', { class: 'field' }, h('span', { class: 'name' }, 'Trace'),
      h('select', { title: 'Highlight the cards connected to this one by arrows', onchange: e => {
        const d = e.target.value;
        trace = d ? { id: ids[0], depth: d === 'all' ? Infinity : +d } : null;
        renderBoard();
      } },
        [['', 'Off'], ['1', '1 step'], ['2', '2 steps'], ['3', '3 steps'], ['all', 'All connected']].map(([val, text]) =>
          h('option', { value: val, selected: trace?.id === ids[0] && (val === 'all' ? trace.depth === Infinity : +val === trace.depth) || (!val && trace?.id !== ids[0]) }, text)))) : null;
    const linkInput = one ? h('input', { placeholder: 'Paste a link, then Enter', 'aria-label': 'New link', onkeydown: e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (!M.normalizeUrl(e.target.value)) { toast('That is not a web, mail or file link.'); return; }
      change(doc => M.addLink(doc, ids[0], e.target.value));
    } }) : null;
    const linksField = one ? h('div', { class: 'field' }, h('span', { class: 'name' }, 'Links'),
      cards[0].links.map(l => h('div', { class: 'term' },
        l.url.startsWith('board-file:') ? h('button', { class: 'link link-board', title: 'Open this board file here', onclick: () => openLinkedBoard(l) }, '▦ ' + l.name)
          : h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer', title: l.url }, l.name),
        h('button', { title: 'Remove link', onclick: () => change(doc => M.removeLink(doc, ids[0], l.url)) }, '×'))),
      h('div', { class: 'inline linkadd', hidden: true }, linkInput,
        S.canWrite ? h('button', { class: 'link small', title: 'Link another board file to this card; clicking the link opens it in this app', onclick: linkBoardFile }, 'Board file…') : null),
      h('button', { class: 'link small addlink', style: { justifySelf: 'start' }, title: 'Add a web, mail or file link, or link a board file', onclick: e => {
        const box = e.target.previousElementSibling; box.hidden = false; e.target.hidden = true; linkInput.focus();
      } }, '+ Link')) : null;
    const imageField = one ? h('div', { class: 'field' }, h('span', { class: 'name' }, 'Image'),
      cards[0].image ? h('img', { class: 'editor-image', src: cards[0].image, alt: '', title: 'Click to enlarge', onclick: () => showImage(cards[0].image, cardTitle(cards[0].id)) }) : null,
      h('div', { class: 'actions' },
        h('button', { title: 'You can also drop an image or a link onto a card, or paste an image while a card is selected', onclick: async () => { const url = await pickImage(); if (url) change(doc => M.setImage(doc, ids[0], url)); } }, cards[0].image ? 'Replace…' : 'Choose…'),
        cards[0].image ? h('button', { class: 'danger', onclick: () => change(doc => M.setImage(doc, ids[0], '')) }, 'Remove') : null)) : null;
    // #150: "Show on card": the same choices as the board's "Show on cards", for the selected cards only.
    // What the cards show now (the board's choices with their own on top); a choice made here wins.
    const v = view(), shows = cards.map(c => L.cardShow(doc, v, c));
    const all = get => { const vals = new Set(shows.map(get)); return vals.size === 1 ? [...vals][0] : 'mixed'; };
    const isOn = key => all(s => key === 'title' || key === 'names' || key === 'notes' ? s[key] : s.labels.some(p => p.id === key));
    const own = cards.some(c => c.show);
    // #167: the card size for these cards only; its height then changes for them alone (cards following the
    // board's size keep sharing one height).
    const SIZE_NAMES = { normal: 'Normal', compact: 'Compact: titles only', full: 'Complete title', all: 'Full: title and all values' };
    const sizes = new Set(cards.map(c => c.show?.size || '')), curSize = sizes.size === 1 ? [...sizes][0] : 'mixed';
    const sizeRow = h('div', { class: 'row' }, h('label', {}, 'Size'),
      h('select', { 'aria-label': 'Card size of the selected cards', onchange: e => change(doc => M.setCardShow(doc, ids, s => { if (e.target.value) s.size = e.target.value; else delete s.size; })) },
        curSize === 'mixed' ? h('option', { value: 'mixed', selected: true, disabled: true }, 'Mixed') : null,
        h('option', { value: '', selected: curSize === '' }, 'As board (' + SIZE_NAMES[v.cardSize || 'normal'].split(':')[0] + ')'),
        Object.entries(SIZE_NAMES).map(([k, n]) => h('option', { value: k, selected: curSize === k }, n))), h('span'));
    // #181: "Colour by" for these cards only: the board's choice, another property, or no colour.
    const colorBys = new Set(cards.map(c => c.show?.colorBy || '')), curColor = colorBys.size === 1 ? [...colorBys][0] : 'mixed';
    const boardColor = M.prop(doc, v.color);
    const colorRow = h('div', { class: 'row' }, h('label', {}, 'Colour'),
      h('select', { 'aria-label': 'Colour by, for the selected cards', onchange: e => change(doc => M.setCardShow(doc, ids, s => { if (e.target.value) s.colorBy = e.target.value; else delete s.colorBy; })) },
        curColor === 'mixed' ? h('option', { value: 'mixed', selected: true, disabled: true }, 'Mixed') : null,
        h('option', { value: '', selected: curColor === '' }, 'As board (' + (boardColor ? boardColor.name : 'None') + ')'),
        h('option', { value: 'none', selected: curColor === 'none' }, 'No colour'),
        doc.properties.filter(p => p.type !== 'tags').map(p => h('option', { value: p.id, selected: curColor === p.id }, p.name))), h('span'));
    const showSection = [subhead(one ? 'This card only' : 'These cards only',
      own ? h('button', { class: 'link small', title: 'Forget this card’s own choices and show what the board shows', onclick: () => change(doc => M.setCardShow(doc, ids, s => { for (const k of Object.keys(s)) delete s[k]; })) }, 'Use board settings') : null),
      sizeRow, colorRow,
      ...showOnRows(null, {
        isOn,
        toggle: key => {
          const next = isOn(key) !== true; // mixed or off: show on all; on: hide on all
          change(doc => M.setCardShow(doc, ids, s => { if (key === 'title' || key === 'names' || key === 'notes') s[key] = next; else (s.props ||= {})[key] = next; }));
        },
        dateOf: id => all(s => s.dates[id] || ''),
        // The default choice follows the board again (the card's own date choice is forgotten).
        setDate: (id, fmt) => change(doc => M.setCardShow(doc, ids, s => { s.dates ||= {}; if (fmt) s.dates[id] = fmt; else delete s.dates[id]; })),
        board: v
      }),
      shows.some(s => s.compact) ? h('p', { class: 'small muted' }, 'Compact cards show titles only.') : null];
    // Note or todo (as in YTNH), or project.
    const kinds = new Set(cards.map(c => T.isTodo(c) ? 'todo' : T.isProject(c) ? 'project' : 'note'));
    // A dropdown like the other values (several cards of both kinds show "Mixed").
    const kind = kinds.size === 1 ? [...kinds][0] : 'mixed';
    const kindRow = h('div', { class: 'field' }, h('span', { class: 'name' }, 'Kind'),
      h('select', { 'aria-label': 'Kind', title: 'A task has a status (tick it on the card), and can be scheduled, due, assigned, a milestone or a target, and repeat. A project holds a project’s board (its tasks, tasks and milestones) and has project fields: code, stage, status, leader, budget and dates.',
        onchange: e => change(doc => T.setKind(doc, ids, e.target.value)) },
        kind === 'mixed' ? h('option', { value: 'mixed', selected: true, disabled: true }, 'Mixed') : null,
        [['note', 'Note'], ['todo', 'Task'], ['project', '▣ Project']].map(([k, label]) => h('option', { value: k, selected: kind === k }, label))));
    // A project's fields sit together under "Project", with what it holds (todos done, late items) and, once
    // the approval system feeds it, where its locked fields come from.
    const isProjField = (f, i) => f && T.isProjectProp(doc.properties[i]);
    const projFields = fields.filter(isProjField), otherFields = fields.slice(1).filter((f, i) => !isProjField(f, i + 1));
    const pc = one && T.isProject(cards[0]) ? cards[0] : null;
    let projectBlock = null;
    if (anyProject) {
      const over = pc ? T.overApproved(pc) : 0, endAt = fields.findIndex((f, i) => f && doc.properties[i].id === T.PID.end);
      if (over && endAt > 0) fields[endAt].append(h('span', { class: 'small warn-note' }, '⚠ ' + over + ' day' + (over > 1 ? 's' : '') + ' after the approved end'));
      let summary = null;
      if (pc) {
        const r = T.progress(doc, pc.id);
        const within = x => { for (let p = x.parent, seen = new Set(); p && !seen.has(p); seen.add(p), p = M.card(doc, p)?.parent) if (p === pc.id) return true; return false; };
        const late = doc.cards.filter(x => within(x) && Q.lateBy(doc, x).length).length;
        summary = h('div', { class: 'proj-summary' },
          h('span', {}, h('b', {}, r.todos ? Math.round(100 * r.done / r.todos) + ' %' : '—'), r.todos ? r.done + ' of ' + r.todos + ' tasks done' : 'no tasks inside yet'),
          h('span', { class: late ? 'late' : '' }, h('b', {}, String(late)), 'late item' + (late === 1 ? '' : 's')),
          h('button', { class: 'link small', title: 'Open the project’s board (' + (isMac ? '⌘↓' : 'Ctrl+↓') + ')', onclick: () => goToBoard(pc.id) }, r.cards ? 'Open board ›' : 'Add tasks ›'));
      }
      const ext = pc?.ext ? h('p', { class: 'small muted' }, '⇄ From ' + pc.ext.system + ' · ' + pc.ext.id + (pc.ext.syncedAt ? ' · synced ' + pc.ext.syncedAt.replace('T', ' ') : '') + '. Fields with 🔒 change there.') : null;
      projectBlock = [subhead('Project'), summary, ext, ...projFields];
    }
    const repeatField = one && T.isTodo(cards[0]) ? repeatEditor(cards[0]) : null;
    const insideField = one ? insideEditor(cards[0]) : null;
    // Title, kind and values first; then what the card holds; then its arrows; its own look folded at the end.
    // Duplicate, Reset position and Delete are in the card's right-click menu (and ⌘D, Delete).
    // The title stays on top; a strip picks Values, Contents, Arrows or Look (several cards: Values and Look).
    const ed = (...kids) => h('section', { class: 'editor' }, ...kids);
    // A property is the whole file's, not this card's: the link says so, and the dialog repeats it.
    const addProp = readOnly ? null : h('button', { type: 'button', class: 'link add-prop', title: 'Adds a property to every card in this board file. Each card then has its own value.',
      onclick: () => propertyDialog(null, { fill: true }) }, '+ Add a board property');
    const parts = [['values', 'Values', () => ed(kindRow, projectBlock, anyProject ? subhead('Values') : null, otherFields, repeatField, addProp)]];
    if (one) parts.push(['contents', 'Contents', () => ed(insideField, linksField, imageField, linkedFromField(cards[0]))],
      ['arrows', 'Arrows', () => arrows ? ed(arrows, traceField) : h('p', { class: 'small muted', title: 'Drag a dot on the card’s edge to another card' }, 'No arrows')]);
    parts.push(['look', 'Look', () => showSection]);
    return [ed(fields.slice(0, 1)), ...segments(one ? 'card' : 'cards', parts, 'values')];
  }


'use strict';
// Builds a standalone SVG picture of a view: headers, boxes, cards, arrows. Pure apart from an optional
// `measure(text, font)` function for text width (the browser passes a canvas-based one).
const BoardExport = (() => {
  const M = typeof BoardModel !== 'undefined' ? BoardModel : require('./board-model.js');
  const Q = typeof BoardQuery !== 'undefined' ? BoardQuery : require('./board-query.js');
  const L = typeof BoardLayout !== 'undefined' ? BoardLayout : require('./board-layout.js');
  const R = typeof BoardRouter !== 'undefined' ? BoardRouter : require('./board-router.js');
  const NT = typeof BoardNotes !== 'undefined' ? BoardNotes : require('./board-notes.js');

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  const C = { head: '#efede7', grid: '#cfccc2', box: '#fbfaf7', ink: '#252722', muted: '#74786f', accent: '#456b52', mark: '#fbeaa0', card: '#ffffff', danger: '#a04444' };
  const DASH = { solid: '', dashed: '7 5', dotted: '1.5 4.5' };

  // Fits text into a width, adding an ellipsis; wraps into at most `lines` lines.
  // #173: a note's formatted lines wrapped to a width: [{ indent, mark, markW, checked, pieces: [{ t, b, i, s, href }] }].
  // Words keep their own style; only the first row of an item shows its marker.
  function noteRows(text, width, size, measure) {
    const lines = NT.parse(text);
    while (lines.length && lines[0].kind === 'blank') lines.shift();
    while (lines.length && lines[lines.length - 1].kind === 'blank') lines.pop();
    const wOf = (t, st) => measure ? measure(t, `${st.i ? 'italic ' : ''}${st.b ? 700 : 400} ${size}px ${FONT}`) : t.length * size * (st.b ? 0.6 : 0.55);
    const rows = [];
    for (const ln of lines) {
      if (ln.kind === 'blank') { rows.push({ indent: 0, mark: '', markW: 0, pieces: [] }); continue; }
      if (ln.kind === 'hr') { rows.push({ indent: 0, mark: '', markW: 0, pieces: [], hr: true }); continue; } // #175
      if (ln.kind === 'h') { // #178: a heading: bold, larger, wrapped at its own size
        const sc = NT.HEAD_SCALE[ln.hl], hw = (t, st) => wOf(t, { ...st, b: true }) * sc;
        let row = { indent: 0, mark: '', markW: 0, pieces: [], scale: sc }, used = 0;
        for (const sp of ln.spans) for (const w of sp.t.match(/\S+\s*|\s+/g) || []) {
          const ww = hw(w.trimEnd(), sp);
          if (used && used + ww > width) { rows.push(row); row = { indent: 0, mark: '', markW: 0, pieces: [], scale: sc }; used = 0; }
          if (!used && !w.trim()) continue;
          row.pieces.push({ ...sp, t: w, b: true, x: used / sc, w: hw(w.trimEnd(), sp) / sc }); used += hw(w, sp);
        }
        rows.push(row);
        continue;
      }
      // A quote: a bar at the left (YTNH's), its text in grey.
      const quote = ln.kind === 'quote', plainKind = ln.kind === 'p' || quote;
      const indent = plainKind ? 0 : ln.level * size * 1.1;
      const mark = plainKind ? '' : ln.kind === 'task' ? 'task' : NT.marker(ln);
      const markW = quote ? size * 0.9 : plainKind ? 0 : ln.kind === 'task' ? size * 1.35 : wOf(mark + ' ', {}) + 3;
      const room = Math.max(size * 4, width - indent - markW);
      // Words (with the spaces after them), each with its style.
      const words = [];
      for (const sp of ln.spans) for (const w of sp.t.match(/\S+\s*|\s+/g) || []) words.push({ ...sp, t: w });
      let row = { indent, mark, markW, checked: !!ln.checked, quote, pieces: [] }, used = 0;
      const push = () => { rows.push(row); row = { indent, mark: '', markW, checked: !!ln.checked, quote, pieces: [] }; used = 0; };
      for (let w of words) {
        let ww = wOf(w.t.trimEnd(), w);
        if (used && used + ww > room) push();
        while (ww > room && w.t.length > 1) { // one word longer than the line: cut it
          let k = w.t.length;
          while (k > 1 && wOf(w.t.slice(0, k), w) > room - used) k--;
          row.pieces.push({ ...w, t: w.t.slice(0, k), x: used, w: wOf(w.t.slice(0, k), w) }); push();
          w = { ...w, t: w.t.slice(k) }; ww = wOf(w.t.trimEnd(), w);
        }
        if (!used && !w.t.trim()) continue; // no spaces at the start of a wrapped row
        row.pieces.push({ ...w, x: used, w: wOf(w.t.trimEnd(), w) }); used += wOf(w.t, w);
      }
      push();
    }
    return rows;
  }
  function fit(text, width, size, weight, lines, measure) {
    const w = s => measure ? measure(s, `${weight} ${size}px ${FONT}`) : s.length * size * 0.56;
    const words = String(text).split(/\s+/).filter(Boolean), out = [];
    let line = '';
    for (const word of words) {
      const next = line ? line + ' ' + word : word;
      if (w(next) <= width || !line) { line = next; continue; }
      out.push(line); line = word;
      if (out.length === lines) break;
    }
    if (out.length < lines && line) out.push(line);
    const used = out.join(' ').split(/\s+/).length;
    if (used < words.length || w(out[out.length - 1] || '') > width) {
      let last = out[out.length - 1] || '';
      while (last && w(last + '…') > width) last = last.slice(0, -1);
      out[out.length - 1] = last + '…';
    }
    return out;
  }

  function toSVG(doc, view, { measure = null, arrows = true } = {}) {
    const layout = L.compute(doc, view);
    const { G } = L, { xp, yp } = layout;
    const pad = 20, W = layout.width + pad * 2, H = layout.height + pad * 2;
    const out = [];
    const text = (x, y, s, { size = 12, weight = 400, fill = C.ink, anchor = 'start', italic = false } = {}) =>
      out.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"${italic ? ' font-style="italic"' : ''}>${esc(s)}</text>`);
    // #142: grid lines follow the view; the picture has a light background, so the colour is adjusted to it.
    const GL = L.gridLines(view), GRID = GL.color ? Q.legibleColor(GL.color, C.box, L.LINE_CONTRAST) : C.grid;
    const gridAttrs = GL.width ? ` stroke-width="${GL.width}"${GL.style === 'dashed' ? ` stroke-dasharray="${3 * GL.width} ${2 * GL.width}"` : GL.style === 'dotted' ? ` stroke-dasharray="${GL.width} ${GL.width}"` : ''}` : '';
    const rect = (r, fill, stroke = null, rx = 0, extra = '') => {
      if (stroke === C.grid) { if (!GL.width) stroke = null; else { stroke = GRID; extra = gridAttrs + extra; } }
      out.push(`<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${rx}" fill="${fill}"${stroke ? ` stroke="${stroke}"` : ''}${extra}/>`);
    };
    const totals = Q.totals(doc, view, layout.visible), fmt = Q.formatNumber;

    // Header sizes, text directions and hidden parts follow the view (#83, #84, #105); text wraps (#92).
    const hd = layout.hdr, rot = { xName: 'h', xValues: 'h', yName: 'v', yValues: 'h', ...(view.headers?.rot || {}) };
    // Wrapped label centred at (cx, cy): as many lines as fit across `depth` (the other direction).
    // #115: the view's text sizes.
    const FS = L.fonts(view);
    const label = (cx, cy, s, vertical, room, depth, opts) => {
      const size = opts.size || 12, step = Math.round(size * 1.25);
      const lines = fit(s, room, size, opts.weight || 400, Math.max(1, Math.floor((depth - 6) / step)), measure);
      lines.forEach((line, i) => {
        const off = (i - (lines.length - 1) / 2) * step;
        if (vertical) out.push(`<text transform="translate(${cx + 4 + off},${cy}) rotate(-90)" font-size="${opts.size || 12}" font-weight="${opts.weight || 400}" fill="${C.ink}" text-anchor="middle"${opts.italic ? ' font-style="italic"' : ''}>${esc(line)}</text>`);
        else text(cx, cy + 4 + off, line, { ...opts, anchor: 'middle' });
      });
    };
    if (xp) {
      if (hd.colAxisH) {
        rect({ x: layout.left, y: 0, w: layout.width - layout.left, h: hd.colAxisH }, C.head, C.grid);
        const v = rot.xName === 'v';
        label(layout.left + (layout.width - layout.left) / 2, hd.colAxisH / 2, xp.name, v, (v ? hd.colAxisH : layout.width - layout.left) - 12, v ? layout.width - layout.left : hd.colAxisH, { weight: 700, size: FS.axis });
      }
      if (hd.colHeadH) for (const col of layout.cols) {
        rect({ x: col.x, y: hd.colAxisH, w: col.w, h: hd.colHeadH }, C.head, C.grid);
        const t = totals?.cols[col.key] !== undefined ? '  ' + fmt(totals.cols[col.key]) : '';
        const v = rot.xValues === 'v';
        label(col.x + col.w / 2, hd.colAxisH + hd.colHeadH / 2, Q.label(xp, col.key) + t, v, (v ? hd.colHeadH : col.w) - 12, v ? col.w : hd.colHeadH, { weight: 600, size: FS.head, italic: col.key === Q.EMPTY });
      }
    }
    if (yp) {
      if (hd.rowAxisW) {
        rect({ x: 0, y: layout.top, w: hd.rowAxisW, h: layout.height - layout.top }, C.head, C.grid);
        const v = rot.yName === 'v';
        label(hd.rowAxisW / 2, layout.top + (layout.height - layout.top) / 2, yp.name, v, (v ? layout.height - layout.top : hd.rowAxisW) - 12, v ? hd.rowAxisW : layout.height - layout.top, { weight: 700, size: FS.axis });
      }
      if (hd.rowHeadW) for (const row of layout.rows) {
        rect({ x: hd.rowAxisW, y: row.y, w: hd.rowHeadW, h: row.h }, C.head, C.grid);
        const v = rot.yValues === 'v';
        label(hd.rowAxisW + hd.rowHeadW / 2, row.y + row.h / 2 - 4, Q.label(yp, row.key), v, (v ? row.h : hd.rowHeadW) - 12, v ? hd.rowHeadW : row.h - 24, { weight: 600, size: FS.head, italic: row.key === Q.EMPTY });
        if (totals?.rows[row.key] !== undefined && !v) text(hd.rowAxisW + hd.rowHeadW / 2, row.y + row.h - 10, fmt(totals.rows[row.key]), { size: FS.total, weight: 600, fill: C.accent, anchor: 'middle' });
      }
    }
    for (const b of layout.boxes.values()) {
      rect(b, C.box, C.grid);
      if (totals?.boxes[b.key] !== undefined && xp && yp && b.badge) {
        const bd = b.badge, right = bd.align === 'right';
        text(b.x + (right ? bd.x + bd.w - 2 : bd.x + 2), b.y + bd.y + bd.h - 4, fmt(totals.boxes[b.key]), { size: Math.round(FS.total * 10 / 11), weight: 600, fill: C.accent, anchor: right ? 'end' : 'start' });
      }
    }

    const colorProp = M.prop(doc, view.color);
    const title = doc.properties[0];
    // Frames around the boxes of stretched cards shown once.
    for (const f of layout.frames || []) {
      const fcard = M.card(doc, f.card);
      const fc = L.cardColor(doc, view, fcard) || C.accent; // #181
      out.push(`<rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="10" fill="none" stroke="${fc}" stroke-width="2" stroke-dasharray="7 5"/>`);
    }
    // Every laid-out piece is drawn (linked copies included).
    const byId = new Map(layout.visible.map(c => [c.id, c]));
    const order = [...layout.cards.values()];
    for (const r of order) {
      const c = byId.get(r.card);
      if (!c) continue;
      const color = L.cardColor(doc, view, c) || C.card; // #181
      rect(r, color, '#00000022', 8);
      // #150: what this card shows (the board's choices with the card's own on top); #167: its own size.
      const show = L.cardShow(doc, view, c);
      const inner = r.w - 20 - (c.image && show.compact ? 44 : 0);
      if (c.image) out.push(`<image x="${r.x + r.w - 46}" y="${r.y + 8}" width="38" height="38" href="${esc(c.image)}" preserveAspectRatio="xMidYMid slice"/>`);
      const tLine = Math.round(FS.title * 1.3), fLine = Math.round(FS.field * 1.64) + 2;
      const tLines = !show.title ? 0 : show.compact ? 1 : r.lines ?? (layout.titleLines || 2);
      // #159: the title and the values are centred up-down in the card above the notes; the title is centred
      // across, and so are the values when the property names are hidden.
      // #171: line breaks in the title are kept; each line wraps on its own.
      const titleRows = [];
      if (tLines) for (const para of String(c.values[title.id] || 'Untitled').split('\n')) if (titleRows.length < tLines) titleRows.push(...fit(para, inner, FS.title, 600, tLines - titleRows.length, measure));
      const fieldH = p => c.amounts?.[p.id] && Q.periodAmounts(doc, p, c)?.length ? fLine : L.valueLines(view, p, c, show, r.w) * (fLine - 2) + 2;
      const nl0 = show.notes ? L.noteLines(view, c, show.size === 'all', r.w) : 0, notesH = nl0 ? nl0 * Math.round(1.45 * FS.notes) + 10 : 0;
      const titleH = titleRows.length ? titleRows.length * tLine + 4 : 0;
      const blockH = titleH + show.labels.reduce((n, p) => n + fieldH(p), 0);
      // #166: with a picture, the block starts below it and the title uses the whole width.
      const pic = c.image && !show.compact ? L.PIC_ROOM : 0;
      const top = r.y + 8 + pic, room = r.h - 16 - pic - notesH - (view.calc ? 18 : 0);
      const y0 = top + Math.max(0, (room - blockH) / 2);
      let y = y0 + FS.title;
      for (const line of titleRows) { text(r.x + 10 + inner / 2, y, line, { size: FS.title, weight: 600, anchor: 'middle' }); y += tLine; }
      y = y0 + titleH + FS.field;
      for (const p of show.labels) {
        const v = c.values[p.id];
        // #108: amounts per period, each under its column when the date property is the columns.
        const amounts = c.amounts?.[p.id] && Q.periodAmounts(doc, p, c);
        if (amounts?.length) {
          const amt = a => a?.n === undefined ? '—' : fmt(a.n);
          if (layout.xp?.id === p.per && r.span.x0 !== r.span.x1) {
            if (show.names) text(r.x + 10, y, p.name, { size: FS.field, fill: C.ink });
            // Centred on the part of the card inside each column, clear of the property name.
            for (let i = r.span.x0; i <= r.span.x1; i++) {
              const col = layout.cols[i];
              const x0 = Math.max(col.x, i === r.span.x0 && show.names ? r.x + 14 + (measure ? measure(p.name, `400 11px ${FONT}`) : p.name.length * 6.2) : r.x), x1 = Math.min(col.x + col.w, r.x + r.w);
              text((x0 + x1) / 2, y, amt(amounts.find(a => a.key === layout.xKeys[i])), { size: FS.field, fill: C.ink, anchor: 'middle' });
            }
          } else text(show.names ? r.x + 10 : r.x + r.w / 2, y, fit((show.names ? p.name + '  ' : '') + amounts.map(amt).join(' · '), r.w - 20, FS.field, 400, 1, measure)[0], { size: FS.field, fill: C.ink, anchor: show.names ? 'start' : 'middle' });
          y += fLine;
          continue;
        }
        const shown = p.type === 'checkbox' ? (v ? '✓' : '—') : M.isEmpty(v) ? '—' : M.isList(p) ? v.join(', ') : p.type === 'number' && !M.isRange(v) ? fmt(v) : p.type === 'date' ? Q.dateText(p, v, show.dates[p.id]) : Q.display(p, v);
        // #139: long values wrap; #147: under the value's first word, with the name in its own column (#146: or none).
        const n = L.valueLines(view, p, c, show, r.w), fw = s => measure ? measure(s, `400 ${FS.field}px ${FONT}`) : s.length * FS.field * 0.56;
        const nameW = show.names ? Math.min(fw(p.name), (r.w - 20) / 2) + 5 : 0;
        if (show.names) fit(p.name, nameW - 5, FS.field, 400, n, measure).forEach((line, i) => text(r.x + 10, y + i * (fLine - 2), line, { size: FS.field, fill: C.muted }));
        fit(shown, r.w - 20 - nameW, FS.field, 400, n, measure).forEach((line, i) => show.names
          ? text(r.x + 10 + nameW, y + i * (fLine - 2), line, { size: FS.field, fill: C.ink })
          : text(r.x + r.w / 2, y + i * (fLine - 2), line, { size: FS.field, fill: C.ink, anchor: 'middle' }));
        y += n * (fLine - 2) + 2;
      }
      // #149: the notes at the bottom of the card, under a subtle line.
      // #174: a card showing only its notes: they start at the top, without the line, as many lines as fit.
      const notesOnly = show.notes && !show.title && !show.labels.length && !c.image;
      const nLine = Math.round(1.45 * FS.notes);
      const fits = Math.max(1, Math.floor((r.h - 16 - (view.calc ? 18 : 0)) / nLine));
      const nl = !show.notes ? 0 : notesOnly ? Math.min(fits, L.noteLines(view, c, true, r.w)) : L.noteLines(view, c, show.size === 'all', r.w); // #168: Full shows the whole note
      if (nl) {
        const top = notesOnly ? r.y + 4 : r.y + r.h - 8 - (view.calc ? 18 : 0) - nl * nLine - 4;
        if (!notesOnly) out.push(`<line x1="${r.x + 10}" y1="${top}" x2="${r.x + r.w - 10}" y2="${top}" stroke="#00000022"/>`);
        // #173: the note as formatted lines: markers, to-do boxes, bold, italic, struck through.
        // #178: headings are taller rows; the rows that fit in the notes' lines are drawn.
        const all = noteRows(c.notes, r.w - 20, FS.notes, measure), rows = [];
        let used = 0;
        for (const row of all) { const hh = nLine * (row.scale || 1); if (used + hh > nl * nLine + 0.5) break; rows.push({ ...row, y0: used }); used += hh; }
        const cut = rows.length < all.length;
        rows.forEach((row, ri) => {
          const fsz = Math.round(FS.notes * (row.scale || 1));
          const y = top + 4 + row.y0 + FS.notes + (row.scale > 1 ? nLine * (row.scale - 1) * 0.75 : 0), x0 = r.x + 10 + row.indent;
          if (row.hr) { const ly = y - FS.notes * 0.35; out.push(`<line x1="${r.x + 10}" y1="${ly}" x2="${r.x + r.w - 10}" y2="${ly}" stroke="${C.muted}" stroke-opacity="0.5"/>`); return; }
          if (row.mark === 'task') {
            const sz = Math.round(FS.notes * 0.85), bx = x0, by = y - sz + 1;
            out.push(`<rect x="${bx}" y="${by}" width="${sz}" height="${sz}" rx="2" fill="${row.checked ? C.accent : 'none'}" stroke="${row.checked ? C.accent : C.muted}" stroke-width="1.2"/>`);
            if (row.checked) out.push(`<path d="M${bx + sz * 0.22},${by + sz * 0.52} L${bx + sz * 0.42},${by + sz * 0.74} L${bx + sz * 0.8},${by + sz * 0.28}" fill="none" stroke="#fff" stroke-width="1.5"/>`);
          } else if (row.mark) out.push(`<text x="${x0 + row.markW - 3}" y="${y}" font-size="${FS.notes}" fill="${C.muted}" text-anchor="end">${esc(row.mark)}</text>`);
          if (row.quote) out.push(`<rect x="${x0}" y="${y - FS.notes}" width="2.5" height="${nLine}" fill="${C.accent}" fill-opacity="0.45"/>`);
          // Highlights (YTNH's ==text==) behind their words.
          for (const pc of row.pieces) if (pc.h && pc.w) out.push(`<rect x="${x0 + row.markW + pc.x * (row.scale || 1) - 1}" y="${y - fsz * 0.9}" width="${pc.w * (row.scale || 1) + 2}" height="${fsz * 1.2}" rx="2" fill="${C.mark}"/>`);
          const deco = pc => [pc.s || row.checked ? 'line-through' : '', pc.u || pc.href || pc.card ? 'underline' : ''].filter(Boolean).join(' ');
          const pieces = row.pieces.map(pc => `<tspan${pc.b ? ' font-weight="700"' : ''}${pc.i ? ' font-style="italic"' : ''}${deco(pc) ? ` text-decoration="${deco(pc)}"` : ''}${pc.href || pc.card ? ` fill="${C.accent}"` : row.quote ? ` fill="${C.muted}"` : ''}>${esc(pc.t)}</tspan>`).join('');
          const more = cut && ri === rows.length - 1 ? '<tspan>…</tspan>' : '';
          if (pieces || more) out.push(`<text x="${x0 + row.markW}" y="${y}" font-size="${fsz}" fill="${C.ink}"${row.checked ? ' opacity="0.6"' : ''} xml:space="preserve">${pieces}${more}</text>`);
        });
      }
    }

    if (arrows) {
      const vis = id => view.arrows?.[id] || 'show';
      const { routes } = R.route(layout, doc.connections.filter(k => vis(k.type) !== 'hide'));
      out.push('<defs>' + doc.connectionTypes.map(t => `<marker id="ah-${esc(t.id)}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" markerUnits="strokeWidth" orient="auto-start-reverse"><path d="M0,1 L10,5 L0,9 z" fill="${Q.legibleColor(t.color, C.box)}"/></marker>`).join('') + '</defs>');
      for (const rt of routes) {
        const t = M.arrowType(doc, rt.type);
        const runs = R.runs(rt);
        out.push(`<g${vis(rt.type) === 'fade' ? ' opacity="0.25"' : ''}>`);
        runs.forEach((run, i) => {
          const d = R.pathD(rt.points.slice(run.from, run.to + 1), k => rt.hops[run.from + k]);
          if (run.crossing) out.push(`<path d="${d}" fill="none" stroke="${C.box}" stroke-width="8" stroke-linecap="round"/>`);
          const dash = run.crossing ? '5 4' : DASH[t.dash];
          out.push(`<path d="${d}" fill="none" stroke="${Q.legibleColor(t.color, C.box)}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}${i === runs.length - 1 ? ` marker-end="url(#ah-${esc(t.id)})"` : ''}${i === 0 && t.heads === 'both' ? ` marker-start="url(#ah-${esc(t.id)})"` : ''}/>`);
        });
        // #165: the text on the arrow (pictures show it unless the view hides it), and its dotted tie.
        const k = doc.connections.find(x => x.id === rt.id);
        if (k?.label && view.arrowLabels !== 'hide') {
          const at = R.labelAnchor(rt.points), off = M.labelPos(view, k.id) || { dx: 0, dy: 0 }, col = Q.legibleColor(t.color, '#ffffff', 4.5);
          // #184: the whole text, wrapped, in a box with slightly rounded corners and a faint border.
          const fsz = FS.arrow, lines = fit(k.label, 160, fsz, 600, 200, measure), lh = Math.round(fsz * 1.25);
          const w = Math.ceil(Math.max(...lines.map(l => measure ? measure(l, `600 ${fsz}px ${FONT}`) : l.length * fsz * 0.6))) + 10, hh = lines.length * lh + Math.round(fsz * 0.5);
          const cx = at.x + off.dx, cy = at.y + off.dy;
          if (off.dx || off.dy) out.push(`<line x1="${at.x}" y1="${at.y}" x2="${cx}" y2="${cy}" stroke="${col}" stroke-width="1" stroke-dasharray="2 3" opacity="0.7"/>`);
          out.push(`<rect x="${cx - w / 2}" y="${cy - hh / 2}" width="${w}" height="${hh}" rx="${Math.min(5, hh / 2)}" fill="#ffffff" stroke="${col}" stroke-width="0.8" stroke-opacity="0.35"/>`);
          lines.forEach((l, i) => text(cx, cy + (i - (lines.length - 1) / 2) * lh + fsz * 0.36, l, { size: fsz, weight: 600, fill: col, anchor: 'middle' }));
        }
        out.push('</g>');
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${-pad} ${-pad} ${W} ${H}" font-family='${FONT}'>`
      + `<rect x="${-pad}" y="${-pad}" width="${W}" height="${H}" fill="#f6f5f1"/>` + out.join('') + '</svg>';
  }

  return { toSVG, fit };
})();
if (typeof module !== 'undefined') module.exports = BoardExport;

'use strict';
// Builds a standalone SVG picture of a view: headers, boxes, cards, arrows. Pure apart from an optional
// `measure(text, font)` function for text width (the browser passes a canvas-based one).
const BoardExport = (() => {
  const M = typeof BoardModel !== 'undefined' ? BoardModel : require('./board-model.js');
  const Q = typeof BoardQuery !== 'undefined' ? BoardQuery : require('./board-query.js');
  const L = typeof BoardLayout !== 'undefined' ? BoardLayout : require('./board-layout.js');
  const R = typeof BoardRouter !== 'undefined' ? BoardRouter : require('./board-router.js');

  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';
  const C = { head: '#efede7', grid: '#cfccc2', box: '#fbfaf7', ink: '#252722', muted: '#74786f', accent: '#456b52', card: '#ffffff', danger: '#a04444' };
  const DASH = { solid: '', dashed: '7 5', dotted: '1.5 4.5' };

  // Fits text into a width, adding an ellipsis; wraps into at most `lines` lines.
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
    const rect = (r, fill, stroke = null, rx = 0, extra = '') =>
      out.push(`<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="${rx}" fill="${fill}"${stroke ? ` stroke="${stroke}"` : ''}${extra}/>`);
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
        if (totals?.rows[row.key] !== undefined && !v) text(hd.rowAxisW + hd.rowHeadW / 2, row.y + row.h - 10, fmt(totals.rows[row.key]), { size: 11, weight: 600, fill: C.accent, anchor: 'middle' });
      }
    }
    for (const b of layout.boxes.values()) {
      rect(b, C.box, C.grid);
      if (totals?.boxes[b.key] !== undefined && xp && yp && b.badge) {
        const bd = b.badge, right = bd.align === 'right';
        text(b.x + (right ? bd.x + bd.w - 2 : bd.x + 2), b.y + bd.y + bd.h - 4, fmt(totals.boxes[b.key]), { size: 10, weight: 600, fill: C.accent, anchor: right ? 'end' : 'start' });
      }
    }

    const colorProp = M.prop(doc, view.color);
    const labels = layout.labels || L.shownLabels(doc, view), fieldLines = layout.fieldLines || labels.map(() => 1);
    const title = doc.properties[0];
    // Frames around the boxes of stretched cards shown once.
    for (const f of layout.frames || []) {
      const fcard = M.card(doc, f.card);
      const fc = (colorProp && Q.colorOf(colorProp, Q.cardKey(colorProp, fcard))) || C.accent;
      out.push(`<rect x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" rx="10" fill="none" stroke="${fc}" stroke-width="2" stroke-dasharray="7 5"/>`);
    }
    // Every laid-out piece is drawn (linked copies included).
    const byId = new Map(layout.visible.map(c => [c.id, c]));
    const order = [...layout.cards.values()];
    for (const r of order) {
      const c = byId.get(r.card);
      if (!c) continue;
      const color = (colorProp && Q.colorOf(colorProp, Q.cardKey(colorProp, c))) || C.card;
      rect(r, color, '#00000022', 8);
      const inner = r.w - 20 - (c.image ? 44 : 0);
      if (c.image) out.push(`<image x="${r.x + r.w - 46}" y="${r.y + 8}" width="38" height="38" href="${esc(c.image)}" preserveAspectRatio="xMidYMid slice"/>`);
      const tLine = Math.round(FS.title * 1.3), fLine = Math.round(FS.field * 1.64) + 2;
      const tLines = view.cardSize === 'compact' ? 1 : layout.titleLines ?? 2;
      let y = r.y + 9 + FS.title;
      if (tLines) for (const line of fit(c.values[title.id] || 'Untitled', inner, FS.title, 600, tLines, measure)) { text(r.x + 10, y, line, { size: FS.title, weight: 600 }); y += tLine; }
      y = tLines ? r.y + 10 + 1.3 * tLines * FS.title + FS.field + 2 : r.y + 7 + FS.field;
      for (const [li, p] of labels.entries()) {
        const v = c.values[p.id];
        // #108: amounts per period, each under its column when the date property is the columns.
        const amounts = c.amounts?.[p.id] && Q.periodAmounts(doc, p, c);
        if (amounts?.length) {
          const amt = a => a?.n === undefined ? '—' : fmt(a.n);
          if (layout.xp?.id === p.per && r.span.x0 !== r.span.x1) {
            text(r.x + 10, y, p.name, { size: FS.field, fill: C.ink });
            // Centred on the part of the card inside each column, clear of the property name.
            for (let i = r.span.x0; i <= r.span.x1; i++) {
              const col = layout.cols[i];
              const x0 = Math.max(col.x, i === r.span.x0 ? r.x + 14 + (measure ? measure(p.name, `400 11px ${FONT}`) : p.name.length * 6.2) : r.x), x1 = Math.min(col.x + col.w, r.x + r.w);
              text((x0 + x1) / 2, y, amt(amounts.find(a => a.key === layout.xKeys[i])), { size: FS.field, fill: C.ink, anchor: 'middle' });
            }
          } else text(r.x + 10, y, fit(p.name + '  ' + amounts.map(amt).join(' · '), r.w - 20, FS.field, 400, 1, measure)[0], { size: FS.field, fill: C.ink });
          y += fLine;
          continue;
        }
        const shown = p.type === 'checkbox' ? (v ? '✓' : '—') : M.isEmpty(v) ? '—' : p.type === 'tags' ? v.join(', ') : p.type === 'number' && !M.isRange(v) ? fmt(v) : Q.display(p, v);
        // #139: long values wrap onto as many lines as the layout gave this property.
        const rows = fit(p.name + '  ' + shown, r.w - 20, FS.field, 400, fieldLines[li] || 1, measure);
        rows.forEach((line, i) => text(r.x + 10, y + i * (fLine - 2), line, { size: FS.field, fill: C.ink }));
        y += (fieldLines[li] || 1) * (fLine - 2) + 2;
      }
    }

    if (arrows) {
      const vis = id => view.arrows?.[id] || 'show';
      const { routes } = R.route(layout, doc.connections.filter(k => vis(k.type) !== 'hide'));
      out.push('<defs>' + doc.connectionTypes.map(t => `<marker id="ah-${esc(t.id)}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" markerUnits="strokeWidth" orient="auto-start-reverse"><path d="M0,1 L10,5 L0,9 z" fill="${t.color}"/></marker>`).join('') + '</defs>');
      for (const rt of routes) {
        const t = M.arrowType(doc, rt.type);
        const runs = R.runs(rt);
        out.push(`<g${vis(rt.type) === 'fade' ? ' opacity="0.25"' : ''}>`);
        runs.forEach((run, i) => {
          const d = R.pathD(rt.points.slice(run.from, run.to + 1), k => rt.hops[run.from + k]);
          if (run.crossing) out.push(`<path d="${d}" fill="none" stroke="${C.box}" stroke-width="8" stroke-linecap="round"/>`);
          const dash = run.crossing ? '5 4' : DASH[t.dash];
          out.push(`<path d="${d}" fill="none" stroke="${t.color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}${i === runs.length - 1 ? ` marker-end="url(#ah-${esc(t.id)})"` : ''}${i === 0 && t.heads === 'both' ? ` marker-start="url(#ah-${esc(t.id)})"` : ''}/>`);
        });
        out.push('</g>');
      }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${-pad} ${-pad} ${W} ${H}" font-family='${FONT}'>`
      + `<rect x="${-pad}" y="${-pad}" width="${W}" height="${H}" fill="#f6f5f1"/>` + out.join('') + '</svg>';
  }

  return { toSVG, fit };
})();
if (typeof module !== 'undefined') module.exports = BoardExport;

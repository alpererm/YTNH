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

    if (xp) {
      rect({ x: layout.left, y: 0, w: layout.width - layout.left, h: G.COL_AXIS_H }, C.head, C.grid);
      text(layout.left + (layout.width - layout.left) / 2, G.COL_AXIS_H / 2 + 4, xp.name, { weight: 700, anchor: 'middle' });
      for (const col of layout.cols) {
        rect({ x: col.x, y: G.COL_AXIS_H, w: col.w, h: G.COL_HEAD_H }, C.head, C.grid);
        const t = totals?.cols[col.key] !== undefined ? '  ' + fmt(totals.cols[col.key]) : '';
        text(col.x + col.w / 2, G.COL_AXIS_H + G.COL_HEAD_H / 2 + 4, fit(Q.label(xp, col.key) + t, col.w - 12, 12, 600, 1, measure)[0], { weight: 600, anchor: 'middle', italic: col.key === Q.EMPTY });
      }
    }
    if (yp) {
      rect({ x: 0, y: layout.top, w: G.ROW_AXIS_W, h: layout.height - layout.top }, C.head, C.grid);
      const cy = layout.top + (layout.height - layout.top) / 2;
      out.push(`<text transform="translate(${G.ROW_AXIS_W / 2 + 4},${cy}) rotate(-90)" font-size="12" font-weight="700" fill="${C.ink}" text-anchor="middle">${esc(yp.name)}</text>`);
      for (const row of layout.rows) {
        rect({ x: G.ROW_AXIS_W, y: row.y, w: G.ROW_HEAD_W, h: row.h }, C.head, C.grid);
        text(G.ROW_AXIS_W + G.ROW_HEAD_W / 2, row.y + row.h / 2, fit(Q.label(yp, row.key), G.ROW_HEAD_W - 12, 12, 600, 1, measure)[0], { weight: 600, anchor: 'middle', italic: row.key === Q.EMPTY });
        if (totals?.rows[row.key] !== undefined) text(G.ROW_AXIS_W + G.ROW_HEAD_W / 2, row.y + row.h / 2 + 16, fmt(totals.rows[row.key]), { size: 11, weight: 600, fill: C.accent, anchor: 'middle' });
      }
    }
    for (const b of layout.boxes.values()) {
      rect(b, C.box, C.grid);
      if (totals?.boxes[b.key] !== undefined && xp && yp) text(b.x + b.w - 6, b.y + b.h - 6, fmt(totals.boxes[b.key]), { size: 10, weight: 600, fill: C.accent, anchor: 'end' });
    }

    const colorProp = M.prop(doc, view.color);
    const labels = view.labels.map(id => M.prop(doc, id)).filter(Boolean);
    const title = doc.properties[0];
    // Every laid-out piece is drawn (linked copies included); area cards first so others sit on top.
    const byId = new Map(layout.visible.map(c => [c.id, c]));
    const order = [...layout.cards.values()].filter(r => r.head).concat([...layout.cards.values()].filter(r => !r.head));
    for (const r of order) {
      const c = byId.get(r.card);
      if (!c) continue;
      const color = (colorProp && Q.colorOf(colorProp, Q.cardKey(colorProp, c))) || C.card;
      if (r.head) {
        rect(r, color, color, 8, ' fill-opacity="0.28" stroke-opacity="0.9"');
        rect({ x: r.x, y: r.y, w: r.w, h: r.head }, color, null, 8);
      } else rect(r, color, '#00000022', 8);
      const inner = r.w - 20 - (c.image ? 44 : 0);
      if (c.image) out.push(`<image x="${r.x + r.w - 46}" y="${r.y + 8}" width="38" height="38" href="${esc(c.image)}" preserveAspectRatio="xMidYMid slice"/>`);
      let y = r.y + 22;
      for (const line of fit(c.values[title.id] || 'Untitled', inner, 13, 600, 2, measure)) { text(r.x + 10, y, line, { size: 13, weight: 600 }); y += 17; }
      y = r.y + 56;
      for (const p of labels) {
        const v = c.values[p.id];
        const shown = p.type === 'checkbox' ? (v ? '✓' : '—') : M.isEmpty(v) ? '—' : p.type === 'tags' ? v.join(', ') : p.type === 'number' && !M.isRange(v) ? fmt(v) : Q.display(p, v);
        text(r.x + 10, y, fit(p.name + '  ' + shown, r.w - 20, 11, 400, 1, measure)[0], { size: 11, fill: C.ink });
        y += 20;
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
          out.push(`<path d="${d}" fill="none" stroke="${t.color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}${i === runs.length - 1 ? ` marker-end="url(#ah-${esc(t.id)})"` : ''}/>`);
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

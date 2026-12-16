'use strict';
// #173: notes with a little Markdown. Pure: turns the note text into lines with styled pieces, which the
// board (cards, side panel, hover), the pictures (SVG/PNG) and the card height all use. The text itself
// stays plain text, so search, CSV and older boards are unaffected.
//
//   **bold**   *italic* or _italic_   ~~struck through~~   ==highlighted==   <u>underlined</u> (as YTNH writes them)
//   \* shows a literal * (also \_ \~ \= \< \> \[ \# \- \+ \. \) \\)   > quote
//   - item  (or * item, + item)      1. item  (or 1) item)      [ ] to do   [x] done   (- [ ] also works)
//   Two spaces (or a tab) before an item indent it one level. Web and mail addresses become links; so does
//   [some text](https://…), showing "some text".
const BoardNotes = (() => {
  // A link never ends in punctuation or a formatting mark (so **https://x.com** is a bold link).
  const URL_RE = /\b(?:https?:\/\/|mailto:|www\.|file:\/\/\/)[^\s<>"']+[^\s<>"'.,;:!?)\]*_~]/gi;
  // #180: a link to a card: [[Card title]] (a title with line breaks is written on one line).
  const CARD_RE = /\[\[([^\[\]\n]*[^\[\]\s][^\[\]\n]*)\]\]/g;
  // A web link with its own text: [text](https://…), [text](www.…) or [text](mailto:…).
  // Also a file: [name](files/…) in the board's folder, [name](local:…) on this computer, [name](file:///…).
  const MDLINK_RE = /\[([^\[\]\n]+)\]\(((?:https?:\/\/|mailto:|www\.|files\/|local:|file:\/\/)[^\s()<>]+)\)/gi;
  const isFileHref = href => /^(?:files\/|local:|file:)/i.test(String(href || ''));
  // ---- pictures, as YTNH writes them: a line of its own, in the board's folder (files/<name>) ----
  //   ![alt](files/<name>)
  //   <img src="files/<name>" alt="…" width="320">
  //   <figure align="center"><img …><figcaption>Caption</figcaption></figure>
  const unHtml = t => String(t).replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  const html = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const FILE_SRC = /^files\/([^\s()<>"'\/]+)$/;
  const attr = (tag, k) => { const m = new RegExp('\\s' + k + '\\s*=\\s*"([^"]*)"', 'i').exec(tag); return m ? unHtml(m[1]) : null; };
  function imageLine(line) {
    const t = String(line || '').trim();
    let m = /^!\[((?:\\.|[^\]\\])*)\]\(([^()\s]+)\)$/.exec(t);
    if (m) { const f = FILE_SRC.exec(m[2]); return f && { name: f[1], alt: m[1].replace(/\\([\\\[\]])/g, '$1'), width: null, align: 'left', caption: null }; }
    m = /^(?:<figure(\s[^>]*)?>)?(<img\s[^>]*>)(?:<figcaption>([^<]*)<\/figcaption>)?(<\/figure>)?$/i.exec(t);
    const fig = !!m && t.startsWith('<figure');
    if (!m || fig !== t.endsWith('</figure>') || (m[3] !== undefined && !fig)) return null;
    const f = FILE_SRC.exec(attr(m[2], 'src') || '');
    if (!f) return null;
    const w = Number(attr(m[2], 'width')) || null;
    return { name: f[1], alt: attr(m[2], 'alt') || '', width: w && w > 0 ? Math.round(w) : null,
      align: fig && /\salign\s*=\s*"center"/i.test(m[1] || '') ? 'center' : 'left', caption: m[3] !== undefined ? unHtml(m[3]) : null };
  }
  function imageSource(im) {
    const alt = String(im.alt || '');
    if (!im.width && im.align !== 'center' && im.caption == null) return '![' + alt.replace(/([\\\[\]])/g, '\\$1') + '](files/' + im.name + ')';
    const img = '<img src="files/' + im.name + '" alt="' + html(alt) + '"' + (im.width ? ' width="' + Math.round(im.width) + '"' : '') + '>';
    return im.caption != null || im.align === 'center'
      ? '<figure' + (im.align === 'center' ? ' align="center"' : '') + '>' + img + (im.caption != null ? '<figcaption>' + html(String(im.caption).replace(/[\r\n]+/g, ' ')) + '</figcaption>' : '') + '</figure>'
      : img;
  }
  const imageLabel = im => im.caption || im.alt || 'Picture';
  // The name a file link or picture shows: its text, or the file's own name.
  const fileNameOf = href => { const h = String(href || ''); try { return decodeURIComponent(h.startsWith('files/') ? h.slice(6) : h.startsWith('local:') ? h.slice(6).split('/').pop() : new URL(h).pathname.split('/').filter(Boolean).pop() || h); } catch { return h; } };
  // The pictures and files the text links to, in order: [{ key, kind: 'image'|'file', href, label, line }].
  function fileEntries(text) {
    const found = new Map();
    String(text ?? '').replace(/\r\n?/g, '\n').split('\n').forEach((line, i) => {
      const im = imageLine(line);
      if (im) { const href = 'files/' + im.name; if (!found.has(href)) found.set(href, { key: href, kind: 'image', href, label: imageLabel(im), line: i }); return; }
      for (const p of inline(line)) if (p.href && isFileHref(p.href) && !found.has(p.href)) found.set(p.href, { key: p.href, kind: 'file', href: p.href, label: p.named ? p.t : fileNameOf(p.href), line: i });
    });
    return [...found.values()];
  }
  const titleKey = t => String(t ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  // The text with links to card `from` pointing to `to` instead (a card was renamed).
  const renameLinks = (text, from, to) => String(text ?? '').replace(CARD_RE, (m, t) => titleKey(t) === titleKey(from) ? '[[' + String(to).replace(/\s+/g, ' ').trim() + ']]' : m);
  // While typing: the partial title after an unclosed [[ just before the caret, or null.
  const openLink = (text, pos) => { const m = /\[\[([^\[\]\n]*)$/.exec(text.slice(0, pos)); return m ? { start: m.index, query: m[1] } : null; };
  const TASK = /^([ \t]*)(?:[-*+][ \t]+)?\[([ xX])\](?:[ \t]+|$)(.*)$/;
  const BULLET = /^([ \t]*)[-*+][ \t]+(.*)$/;
  const NUMBER = /^([ \t]*)(\d{1,4})([.)])[ \t]+(.*)$/;
  // #175: a line of three or more -, * or _ (spaces between allowed) is a separator line.
  const HR = /^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
  // #178: headings: # Heading, ## Subheading, ### Small heading (#### and more look like ###). A closing
  // run of # is dropped (## Title ##). #tag (no space) stays text; \# shows a literal #.
  const HEAD = /^[ \t]{0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
  // A quote: > text (as YTNH writes it).
  const QUOTE = /^[ \t]{0,3}>[ \t]?(.*)$/;
  const HEAD_SCALE = { 1: 1.3, 2: 1.15, 3: 1.0 }; // text size of a heading, relative to the notes
  const MAX_LEVEL = 4;
  const levelOf = ws => Math.min(MAX_LEVEL, Math.floor(ws.replace(/\t/g, '    ').length / 2));

  // ---- inline: **bold**, *italic*, _italic_, ~~strike~~, \escapes, links ----
  const isSpace = ch => ch === undefined || /\s/.test(ch);
  const isWord = ch => ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
  // [opening mark, style, closing mark (when not the same)]
  const DELIMS = [['**', 'b'], ['~~', 's'], ['==', 'h'], ['<u>', 'u', '</u>'], ['*', 'i'], ['_', 'i']];
  const ESCAPABLE = /[\\*_~\[\]`#+\-.)=<>]/;
  function inline(src) {
    // #180: [[Card title]] links to a card; inside it nothing else is formatted.
    const links = [...src.matchAll(CARD_RE)].map(m => [m.index, m.index + m[0].length, m[1].replace(/\s+/g, ' ').trim()]);
    const named = [...src.matchAll(MDLINK_RE)].map(m => [m.index, m.index + m[0].length, m[1], m[2]]).filter(([a]) => !links.some(([x, y]) => a >= x && a < y));
    const taken = [...links, ...named];
    const urls = [...src.matchAll(URL_RE)].map(m => [m.index, m.index + m[0].length]).filter(([a]) => !taken.some(([x, y]) => a >= x && a < y));
    urls.push(...taken.map(([a, b]) => [a, b]));
    const urlAt = k => urls.find(([a]) => a === k);
    const inUrl = k => urls.some(([a, b]) => k >= a && k < b);
    const delimAt = k => {
      if (inUrl(k)) return null;
      for (const [d, key, z] of DELIMS) if (src.startsWith(d, k)) return [d, key, z || d];
      return null;
    };
    // Where a delimiter opened at k is closed: the next same delimiter that can close, or -1.
    const opens = (k, d) => {
      if (isSpace(src[k + d.length])) return false;
      if (d === '_' && isWord(src[k - 1])) return false; // snake_case stays as it is
      return true;
    };
    const closes = (j, d) => !isSpace(src[j - 1]) && !(d === '_' && isWord(src[j + 1]));
    function findClose(k, d, z = d) {
      for (let j = k + d.length + 1; j <= src.length - z.length; j++) {
        if (src[j] === '\\') { j++; continue; }
        const u = urls.find(([a, b]) => j >= a && j < b);
        if (u) { j = u[1] - 1; continue; }
        if (d === '*' && src.startsWith('**', j)) { j++; continue; } // ** is bold, not two italics
        if (src.startsWith(z, j) && closes(j, z)) return j;
      }
      return -1;
    }
    const out = [], st = { b: false, i: false, s: false, h: false, u: false }, closeAt = new Map();
    let buf = '';
    const look = () => ({ b: st.b, i: st.i, s: st.s, h: st.h, u: st.u });
    const flush = () => { if (buf) out.push({ t: buf, ...look() }); buf = ''; };
    for (let k = 0; k < src.length;) {
      const ch = src[k];
      if (ch === '\\' && k + 1 < src.length && ESCAPABLE.test(src[k + 1])) { buf += src[k + 1]; k += 2; continue; }
      const nl = named.find(([a]) => a === k);
      if (nl) { flush(); out.push({ t: nl[2], ...look(), href: nl[3], named: true }); k = nl[1]; continue; }
      const lk = links.find(([a]) => a === k);
      if (lk) { flush(); out.push({ t: lk[2], ...look(), card: lk[2] }); k = lk[1]; continue; }
      const u = urlAt(k);
      if (u) { flush(); out.push({ t: src.slice(u[0], u[1]), ...look(), href: src.slice(u[0], u[1]) }); k = u[1]; continue; }
      if (closeAt.has(k)) { const [d, key] = closeAt.get(k); closeAt.delete(k); flush(); st[key] = false; k += d.length; continue; }
      const dm = delimAt(k);
      if (dm) {
        const [d, key, z] = dm;
        if (!st[key] && opens(k, d)) {
          const j = findClose(k, d, z);
          if (j >= 0) { flush(); st[key] = true; closeAt.set(j, [z, key]); k += d.length; continue; }
        }
        buf += d; k += d.length; continue;
      }
      buf += ch; k++;
    }
    flush();
    // Pieces with the same style next to each other are joined.
    const joined = [];
    for (const p of out) {
      const last = joined[joined.length - 1];
      if (last && !last.href && !p.href && !last.card && !p.card && last.b === p.b && last.i === p.i && last.s === p.s && last.h === p.h && last.u === p.u) last.t += p.t; else joined.push({ ...p });
    }
    return joined;
  }

  // What a heading or a list item folds away: up to (not including) the line returned. A heading: everything
  // up to the next heading as big or bigger; a list item: the items indented under it. items: { kind, level, hl }.
  function foldEnd(items, i) {
    const it = items[i], LIST = ['bullet', 'number', 'task'];
    let j = i + 1;
    if (it.kind === 'h') while (j < items.length && !(items[j].kind === 'h' && (items[j].hl || 1) <= (it.hl || 1))) j++;
    else if (LIST.includes(it.kind)) while (j < items.length && LIST.includes(items[j].kind) && (items[j].level || 0) > (it.level || 0)) j++;
    return j;
  }

  // ---- lines ----
  // Each line of the note: { kind: 'p' | 'blank' | 'bullet' | 'number' | 'task', level, num, checked, src (its
  // line number in the text), spans }.
  function parse(text) {
    const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
    const out = lines.map((line, src) => {
      let m;
      if (!line.trim()) return { kind: 'blank', level: 0, src, spans: [] };
      if (HR.test(line)) return { kind: 'hr', level: 0, src, spans: [] };
      if ((m = imageLine(line))) return { kind: 'image', image: m, level: 0, src, spans: [{ t: '🖼 ' + imageLabel(m) }] };
      if ((m = HEAD.exec(line))) return { kind: 'h', hl: Math.min(3, m[1].length), level: 0, src, spans: inline(m[2]) };
      if ((m = QUOTE.exec(line))) return { kind: 'quote', level: 0, src, spans: inline(m[1]) };
      if ((m = TASK.exec(line))) return { kind: 'task', level: levelOf(m[1]), checked: m[2] !== ' ', src, spans: inline(m[3]) };
      if ((m = BULLET.exec(line))) return { kind: 'bullet', level: levelOf(m[1]), src, spans: inline(m[2]) };
      if ((m = NUMBER.exec(line))) return { kind: 'number', level: levelOf(m[1]), num: m[2] + m[3], src, spans: inline(m[4]) };
      return { kind: 'p', level: 0, src, spans: inline(line) };
    });
    outline(out);
    return out;
  }
  // Numbered items count by their indent, as an outline: 1. · 1.1. · 1.2. · 2. Each item gets `label` (what is
  // shown) and `n` (its own number, as it would be written: "2."). The numbers typed are not used, except the
  // first one of a list at the left (a list can start at 3.); a line that is not part of a list (a blank line
  // is) starts again.
  function outline(items) {
    const stack = [];
    for (const it of items) {
      if (it.kind === 'p' || it.kind === 'h' || it.kind === 'hr' || it.kind === 'quote' || it.kind === 'image') { stack.length = 0; continue; }
      if (it.kind === 'blank') continue;
      const L = it.level || 0;
      stack.length = Math.min(stack.length, L + 1);
      if (it.kind !== 'number') { stack[L] = { kind: it.kind }; continue; }
      const m = /^(\d+)([.)])$/.exec(it.num || '') || [0, '1', '.'], cur = stack[L];
      // A nested list always starts at 1 (under its parent's number); only a list at the left keeps its start.
      const n = cur && cur.kind === 'number' ? cur.n + 1 : L === 0 ? +m[1] : 1;
      stack[L] = { kind: 'number', n, sep: m[2] };
      const chain = [];
      for (let l = L; l >= 0; l--) { const e = stack[l]; if (!e) continue; if (e.kind !== 'number') break; chain.unshift(e.n); }
      it.n = n + m[2];
      it.label = chain.length > 1 ? chain.join('.') + '.' : it.n;
    }
    return items;
  }
  // The marker shown before an item, as text (pictures, plain text, line counting).
  const BULLETS = ['•', '◦', '▪', '•', '◦'];
  const marker = ln => ln.kind === 'bullet' ? BULLETS[ln.level] : ln.kind === 'number' ? ln.label || ln.num : ln.kind === 'task' ? (ln.checked ? '☑' : '☐') : '';
  const plainSpans = spans => spans.map(s => s.t).join('');
  // A line as plain text, with its marker and indent (for counting lines and for tooltips).
  const plainLine = ln => ln.kind === 'hr' ? '———' : (ln.level ? '  '.repeat(ln.level) : '') + (marker(ln) ? marker(ln) + ' ' : '') + plainSpans(ln.spans);
  const plain = text => parse(text).map(plainLine).join('\n');

  // Ticks or unticks the to-do on line `src` of the text; other lines are kept exactly.
  function toggleTask(text, src) {
    const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
    const m = TASK.exec(lines[src] ?? '');
    if (!m) return text;
    lines[src] = lines[src].replace(/\[([ xX])\]/, (_, x) => x === ' ' ? '[x]' : '[ ]');
    return lines.join('\n');
  }
  const counts = text => {
    const tasks = parse(text).filter(l => l.kind === 'task');
    return { tasks: tasks.length, done: tasks.filter(l => l.checked).length };
  };

  // ---- editing helpers for the text box (pure: text and selection in, text and selection out) ----
  // The list prefix a line has: { indent, mark, rest } or null.
  function listPrefix(line) {
    let m;
    if (HR.test(line) || HEAD.test(line)) return null; // #175: - - - is a separator; #178: # is a heading
    if ((m = /^([ \t]*)((?:[-*+][ \t]+)?\[[ xX]\](?:[ \t]+|$))(.*)$/.exec(line))) return { indent: m[1], mark: m[2], rest: m[3], kind: 'task' };
    if ((m = /^([ \t]*)([-*+][ \t]+)(.*)$/.exec(line))) return { indent: m[1], mark: m[2], rest: m[3], kind: 'bullet' };
    if ((m = /^([ \t]*)((\d{1,4})([.)])[ \t]+)(.*)$/.exec(line))) return { indent: m[1], mark: m[2], rest: m[5], kind: 'number', n: +m[3], sep: m[4] };
    return null;
  }
  // The lines a selection touches: [start of first line, end of last line].
  function lineRange(text, a, b) {
    const s = text.lastIndexOf('\n', a - 1) + 1;
    let e = text.indexOf('\n', b > a && text[b - 1] === '\n' ? b - 1 : b);
    if (e < 0) e = text.length;
    return [s, e];
  }
  // Wraps the selection in a marker (**, *, ~~), or removes it when it is already wrapped.
  // `close`: the closing mark when it differs (<u> … </u>).
  function wrap(text, a, b, mark, close = mark) {
    const sel = text.slice(a, b), n = mark.length, z = close.length;
    if (sel.length >= n + z && sel.startsWith(mark) && sel.endsWith(close) && !(mark === '*' && sel.startsWith('**') && !sel.startsWith('***')))
      return { text: text.slice(0, a) + sel.slice(n, -z) + text.slice(b), a, b: b - n - z, insert: [a, b, sel.slice(n, -z)] };
    if (text.slice(a - n, a) === mark && text.slice(b, b + z) === close && !(mark === '*' && (text[a - n - 1] === '*' || text[b + n] === '*')))
      return { text: text.slice(0, a - n) + sel + text.slice(b + z), a: a - n, b: b - n, insert: [a - n, b + z, sel] };
    // Spaces at the ends of the selection stay outside the marker (else it would not work).
    const lead = sel.match(/^\s*/)[0], trail = sel.slice(lead.length).match(/\s*$/)[0], core = sel.slice(lead.length, sel.length - trail.length);
    const rep = lead + mark + core + close + trail;
    return { text: text.slice(0, a) + rep + text.slice(b), a: a + lead.length + n, b: a + lead.length + n + core.length, insert: [a, b, rep] };
  }
  // The text of a line without its heading, quote or list marks.
  function bodyText(l) {
    let m;
    if ((m = HEAD.exec(l))) return m[2];
    if ((m = QUOTE.exec(l))) return m[1];
    const p = listPrefix(l);
    return p ? p.rest : l.trim();
  }
  // Turns the selected lines into quotes (> text), or back into plain lines when they all are quotes.
  function toggleQuote(text, a, b) {
    const [s, e] = lineRange(text, a, b), block = text.slice(s, e).split('\n');
    const filled = block.filter(l => l.trim()), all = filled.length && filled.every(l => QUOTE.test(l));
    const rep = block.map(l => (!l.trim() && block.length > 1) ? l : all ? QUOTE.exec(l)[1] : '> ' + bodyText(l)).join('\n');
    return { text: text.slice(0, s) + rep + text.slice(e), a: s, b: s + rep.length, insert: [s, e, rep] };
  }
  // Text written so that nothing in it reads as formatting (\*, \==, \<u>); links are kept as they are.
  function escapeText(t) {
    return t.replace(/\\(?=[\\*_~\[\]`#+\-.)=<>])/g, '\\\\').replace(/[*_`\[\]]/g, '\\$&').replace(/~~/g, '\\~\\~').replace(/==/g, '\\=\\=').replace(/<(?=\/?u>)/g, '\\<');
  }
  // A plain line whose text would read as a heading, list, quote or separator gets a \ (\- item, 1\. item).
  function escapeStart(t) {
    const i = t.search(/\S/);
    if (i < 0) return t;
    const ln = parse(t)[0];
    if (ln.kind === 'p' || ln.kind === 'blank') return t;
    const m = /^\d+([.)])/.exec(t.slice(i));
    if (m) { const j = i + m[0].length - 1; return t.slice(0, j) + '\\' + t.slice(j); }
    return t.slice(0, i) + '\\' + t.slice(i);
  }
  // YTNH's Clear formatting: the selected lines become plain lines with no marks. Links stay links.
  function clearFormat(text, a, b) {
    const [s, e] = lineRange(text, a, b), block = text.slice(s, e).split('\n');
    const rep = block.map(l => {
      if (!l.trim() || HR.test(l)) return HR.test(l) ? '' : l;
      if (imageLine(l)) return l; // a picture stays
      const body = inline(bodyText(l)).map(p => p.card ? '[[' + p.card + ']]' : p.named ? '[' + p.t + '](' + p.href + ')' : p.href ? p.t : escapeText(p.t)).join('');
      return escapeStart(body);
    }).join('\n');
    return { text: text.slice(0, s) + rep + text.slice(e), a: s, b: s + rep.length, insert: [s, e, rep] };
  }
  // Turns the selected lines into a list of `kind` ('bullet', 'number', 'task'), or back into plain lines
  // when they all are that kind already.
  function toggleList(text, a, b, kind) {
    const [s, e] = lineRange(text, a, b), block = text.slice(s, e).split('\n');
    const filled = block.filter(l => l.trim());
    const all = filled.length && filled.every(l => listPrefix(l)?.kind === kind);
    let n = 0;
    const out = block.map(l => {
      if (!l.trim() && block.length > 1) return l;
      const p = listPrefix(l), indent = p ? p.indent : l.match(/^[ \t]*/)[0], rest = p ? p.rest : l.slice(indent.length);
      if (all) return indent + rest;
      n++;
      return indent + (kind === 'bullet' ? '- ' : kind === 'number' ? n + '. ' : '[ ] ') + rest;
    });
    const rep = out.join('\n');
    return { text: text.slice(0, s) + rep + text.slice(e), a: s, b: s + rep.length, insert: [s, e, rep] };
  }
  // Enter inside a list item: a new item of the same kind (numbers count on, to-dos start unticked); Enter
  // on an empty item ends the list. Returns null when the line is not a list item.
  function enterInList(text, pos) {
    const s = text.lastIndexOf('\n', pos - 1) + 1, eol = text.indexOf('\n', pos), e = eol < 0 ? text.length : eol;
    const line = text.slice(s, e), p = listPrefix(line);
    if (!p || pos < s + p.indent.length + p.mark.length) return null;
    if (!p.rest.trim() && pos >= e) return { text: text.slice(0, s) + text.slice(e), a: s, b: s, insert: [s, e, ''] };
    const mark = p.kind === 'number' ? (p.n + 1) + p.sep + ' ' : p.kind === 'task' ? p.mark.replace(/\[[xX]\]/, '[ ]') : p.mark;
    const ins = '\n' + p.indent + mark;
    return { text: text.slice(0, pos) + ins + text.slice(pos), a: pos + ins.length, b: pos + ins.length, insert: [pos, pos, ins] };
  }
  // Tab / Shift+Tab on list items: indent or outdent them by two spaces. Null when no list item is selected.
  function indentList(text, a, b, out) {
    const [s, e] = lineRange(text, a, b), block = text.slice(s, e).split('\n');
    if (!block.some(l => listPrefix(l))) return null;
    let first = 0, total = 0;
    const rep = block.map((l, i) => {
      if (!listPrefix(l)) return l;
      let d;
      if (out) { const cut = l.startsWith('\t') ? 1 : (l.match(/^ {0,2}/)[0].length); d = -cut; l = l.slice(cut); } else { d = 2; l = '  ' + l; }
      if (i === 0) first = d;
      total += d;
      return l;
    }).join('\n');
    return { text: text.slice(0, s) + rep + text.slice(e), a: Math.max(s, a + first), b: Math.max(s, b + total), insert: [s, e, rep] };
  }

  // #175: a separator on its own line under the caret's line.
  function insertRule(text, a, b) {
    const s = text.lastIndexOf('\n', a - 1) + 1, e0 = text.indexOf('\n', b), e = e0 < 0 ? text.length : e0;
    const line = text.slice(s, e);
    if (!line.trim()) { const rep = '---'; return { text: text.slice(0, s) + rep + text.slice(e), a: s + 3, b: s + 3, insert: [s, e, rep] }; }
    const rep = e0 < 0 ? '\n---\n' : '\n---'; // at the end, the caret goes to a new line under it
    return { text: text.slice(0, e) + rep + text.slice(e), a: e + rep.length, b: e + rep.length, insert: [e, e, rep] };
  }
  // #178: the heading level of the selected lines goes one step: none → # → ## → ### → none. With `to`
  // (1–3): that level, or none when the lines already have it.
  function cycleHeading(text, a, b, to = 0) {
    const [s, e] = lineRange(text, a, b), block = text.slice(s, e).split('\n');
    const first = block.find(l => l.trim()) ?? '', m = HEAD.exec(first);
    const now = m ? Math.min(3, m[1].length) : 0, next = to ? (now === to ? 0 : to) : (now + 1) % 4;
    const out = block.map(l => {
      if (!l.trim() && block.length > 1) return l;
      const hm = HEAD.exec(l), p = !hm && listPrefix(l);
      const body = hm ? hm[2] : p ? p.rest : l.trim();
      return next ? '#'.repeat(next) + ' ' + body : body;
    });
    const rep = out.join('\n');
    return { text: text.slice(0, s) + rep + text.slice(e), a: s + rep.length, b: s + rep.length, insert: [s, e, rep] };
  }
  return { imageLine, imageSource, imageLabel, fileEntries, isFileHref, fileNameOf, QUOTE, toggleQuote, clearFormat, escapeText, escapeStart, outline, foldEnd, MDLINK_RE, CARD_RE, titleKey, renameLinks, openLink, HEAD, HEAD_SCALE, cycleHeading, HR, insertRule, URL_RE, parse, inline, marker, plainLine, plain, toggleTask, counts, listPrefix, wrap, toggleList, enterInList, indentList, MAX_LEVEL };
})();
if (typeof module !== 'undefined') module.exports = BoardNotes;

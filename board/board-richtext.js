'use strict';
// The rich notes editor (on unless turned off in Settings → General): notes are edited as they look, and kept as the same
// Markdown text (board-notes.js reads it). Ideas taken from YTNH's editor, rebuilt for Boards' notes:
//   · one block per line of the text, so a line nobody touched is written back exactly as it was
//     (its list mark, its spaces), and opening and closing the notes never changes them;
//   · formatting is written back with the marks touching the text (spaces go outside them), and characters
//     that would turn into formatting are escaped (\*);
//   · Enter, Backspace, Delete, Tab, paste and undo are done here, not left to the browser, so the blocks
//     stay one level deep and every block is one line.
//   · a [[link]] is a chip (one piece, its title only; the link is kept in data-md). It holds no text, so
//     the caret can't go inside it; an invisible character (ZWSP) next to a chip at either end of a line gives
//     the caret a place there (YTNH's fix). One Backspace or Delete removes a chip; ⌘/Ctrl+click follows it.
const BoardRich = (() => {
  const NT = BoardNotes;
  const LISTS = ['bullet', 'number', 'task'];
  const BULLETS = ['•', '◦', '▪', '•', '◦'];
  // The marks of each style (YTNH's: ==highlight==, <u>underline</u>); outer ones first.
  const MARK = { b: '**', i: '*', s: '~~', h: '==', u: '<u>' }, CLOSE = { ...MARK, u: '</u>' }, ORDER = ['u', 'h', 's', 'b', 'i'], STYLES = ['b', 'i', 's', 'h', 'u'];
  const styleOf = f => ({ b: !!f.b, i: !!f.i, s: !!f.s, h: !!f.h, u: !!f.u });
  const sameStyle = (x, y) => STYLES.every(k => !!x[k] === !!y[k]);
  const isWord = ch => ch !== undefined && /[\p{L}\p{N}]/u.test(ch);
  const ZW = '\u200b';
  // How a link looks (set by the editor being made): target → { label, icon, tip, kind }. With previews on,
  // chips carry no tooltip (the preview shows more).
  let look = null, previewOn = false;
  // pictureOf(name, alt) → the picture's element (the app reads it from the board's folder).
  let pictureOf = null;
  // A picture's block: the picture (at its width, left or centred) and its caption. Its line is in data-image.
  function drawImage(b, im) {
    b.dataset.image = JSON.stringify(im);
    b.dataset.align = im.align;
    const pic = pictureOf ? pictureOf(im.name, im.alt) : h('span', 'nf-img-wrap', im.alt || 'Picture');
    const frame = h('span', 'rt-img-frame', pic, h('span', 'rt-img-size'));
    frame.title = 'Click for size, caption and more';
    if (im.width) frame.style.width = im.width + 'px';
    const fig = h('figure', 'rt-fig', frame);
    if (im.caption != null) fig.append(h('figcaption', null, im.caption || ' '));
    b.replaceChildren(fig);
  }
  // A web link with its own text that is a file: [name](files/…), (local:…) or (file:///…).
  const fileLook = a => { if (NT.isFileHref(a.dataset.href)) { a.classList.add('rt-file'); a.title = NT.fileNameOf(a.dataset.href) + ' · ' + (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl') + '+click opens it'; } return a; };
  // A web link with its own text ([text](https://…)): text you can edit, its address kept in data-href.
  function namedLink(label, href) { const a = h('span', 'rt-a', label); a.dataset.href = href; a.title = href; return fileLook(a); }
  // A line with something in it (chips count; ZWSPs don't).
  const hasContent = n => !!n.textContent.replace(/[\u200b\ufeff]/g, '').trim() || !!n.querySelector?.('.rt-chip');

  // ---------- Markdown → blocks ----------
  // What each block was when it was drawn: its line of text, and how it looked. A block that still looks
  // the same is written back as that line.
  const orig = new WeakMap();
  // Blocks you don't type in: a separator line and a picture.
  const atom = b => !!b && (b.dataset.kind === 'hr' || b.dataset.kind === 'image');
  const sig = b => b.dataset.kind === 'image' ? 'image|' + b.dataset.image : [b.dataset.kind, b.dataset.level || 0, b.dataset.num || '', b.dataset.checked || '', b.dataset.hl || '', b.innerHTML].join('|');
  function setKind(b, kind, o = {}) {
    b.dataset.kind = kind;
    const level = LISTS.includes(kind) ? Math.max(0, Math.min(NT.MAX_LEVEL, o.level ?? +(b.dataset.level || 0))) : 0;
    if (level) b.dataset.level = level; else delete b.dataset.level;
    b.style.setProperty('--lv', level);
    if (kind === 'number') b.dataset.num = o.num || b.dataset.num || '1.'; else delete b.dataset.num;
    if (kind === 'task') { if (o.checked !== undefined) b.dataset.checked = o.checked ? '1' : ''; else b.dataset.checked ||= ''; } else delete b.dataset.checked;
    if (kind === 'h') b.dataset.hl = o.hl || b.dataset.hl || 1; else delete b.dataset.hl;
    b.dataset.marker = kind === 'bullet' ? BULLETS[level] : kind === 'number' ? b.dataset.num : '';
    if (kind === 'hr' || kind === 'image') { b.contentEditable = 'false'; if (kind === 'hr') b.replaceChildren(); } else b.removeAttribute('contenteditable');
  }
  // The pieces of a line's text: bold, italic, struck; [[links]] and web addresses stay text (they are kept
  // as typed when written back).
  function inlineNodes(src) {
    return NT.inline(src).map(p => {
      let n = p.card ? chip(p.card) : p.named ? namedLink(p.t, p.href) : p.href ? h('span', 'rt-url', p.t) : document.createTextNode(p.t);
      if (p.s) n = h('s', null, n);
      if (p.u) n = h('u', null, n);
      if (p.h) n = h('mark', null, n);
      if (p.i) n = h('em', null, n);
      if (p.b) n = h('strong', null, n);
      return n;
    });
  }
  function chip(target) {
    const parts = target.split('›').map(x => x.trim()), info = look?.(target) || {};
    const c = h('span', 'rt-chip' + (info.kind ? ' rt-chip-' + info.kind : ''));
    c.contentEditable = 'false';
    c.dataset.md = '[[' + target + ']]';
    c.dataset.label = info.label || parts[parts.length - 1] || target;
    if (info.icon) c.dataset.icon = info.icon;
    c.setAttribute('aria-label', c.dataset.label);
    if (!previewOn) c.title = (info.tip || 'Go to “' + target + '”') + ' (' + (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl') + '+click)' + (parts.length > 1 ? '\n[[' + target + ']]' : '');
    return c;
  }
  // A chip at the start or the end of a line gets an invisible character beside it, so the caret has a place.
  function anchors(b) {
    for (const c of b.querySelectorAll('.rt-chip')) {
      const before = document.createRange(), after = document.createRange();
      before.setStart(b, 0); before.setEndBefore(c);
      after.setStartAfter(c); after.setEnd(b, b.childNodes.length);
      if (!before.toString()) c.before(ZW);
      if (!after.toString()) c.after(ZW);
    }
    if (b.querySelector('.rt-chip') && b.lastChild?.nodeName === 'BR') b.lastChild.remove();
  }
  // The fold chevron: points down when open; CSS turns it to point right when folded.
  const CHEVRON = '<svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';
  function h(tag, cls, ...kids) { const el = document.createElement(tag); if (cls) el.className = cls; el.append(...kids); return el; }
  // A block for one line of text (`line`), as board-notes.js reads it (`ln`).
  function lineBlock(line, ln) {
    const b = h('div', 'rt-b');
    const kind = ln.kind === 'blank' ? 'p' : ln.kind;
    setKind(b, kind, { level: ln.level, num: ln.num, checked: ln.checked, hl: ln.hl });
    if (kind === 'image') drawImage(b, ln.image);
    else if (kind !== 'hr') b.append(...(ln.kind === 'blank' ? [] : kind === 'p' ? inlineNodes(line) : inlineNodes(bodyOf(line, ln))));
    anchors(b);
    fill(b);
    orig.set(b, { line, sig: sig(b), kind, level: +(b.dataset.level || 0), num: b.dataset.num, pre: LISTS.includes(kind) ? prefixOf(line) : null });
    return b;
  }
  // The text of a line after its list mark or heading marks.
  function bodyOf(line, ln) {
    if (ln.kind === 'h') return NT.HEAD.exec(line)[2];
    if (ln.kind === 'quote') return NT.QUOTE.exec(line)[1];
    const p = NT.listPrefix(line);
    return p ? p.rest : line;
  }
  const prefixOf = line => { const p = NT.listPrefix(line); return p ? p.indent + p.mark : ''; };
  const fill = b => { if (!atom(b) && !b.textContent && !b.querySelector('br, .rt-chip')) b.append(document.createElement('br')); };
  function render(root, text) {
    const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n'), parsed = NT.parse(lines.join('\n'));
    root.replaceChildren(...lines.map((line, i) => lineBlock(line, parsed[i])));
    renumber(root);
  }
  // Numbers follow the indent (1. · 1.1. · 2.): shown in data-marker; data-n is the number a changed line is
  // written with. Neither is part of a block's look (sig), so an untouched line stays as it was.
  function renumber(root) {
    const bs = [...root.children], items = bs.map(b => ({ kind: b.dataset.kind === 'p' && !hasContent(b) ? 'blank' : b.dataset.kind, level: +(b.dataset.level || 0), num: b.dataset.num }));
    NT.outline(items);
    bs.forEach((b, i) => { if (b.dataset.kind === 'number') { b.dataset.marker = items[i].label; b.dataset.n = items[i].n; } else delete b.dataset.n; });
  }

  // ---------- blocks → Markdown ----------
  // The formatted pieces of a block (or of pasted HTML): { t, b, i, s }.
  function flags(n, f) {
    const g = { ...f }, tag = n.tagName, st = n.style || {};
    const fw = st.fontWeight, deco = (st.textDecorationLine || st.textDecoration || '');
    if (tag === 'STRONG' || tag === 'B' || /^(bold|bolder|[6-9]00)$/.test(fw)) g.b = true; else if (/^(normal|lighter|[1-5]00)$/.test(fw)) g.b = false;
    if (tag === 'EM' || tag === 'I' || st.fontStyle === 'italic' || st.fontStyle === 'oblique') g.i = true; else if (st.fontStyle === 'normal') g.i = false;
    if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL' || deco.includes('line-through')) g.s = true; else if (deco === 'none') g.s = false;
    if (tag === 'U' || tag === 'INS' || deco.includes('underline')) g.u = true; else if (deco === 'none') g.u = false;
    // A highlight: <mark> (or a background colour, as the browser's own highlighting makes); none: not one.
    const bg = st.backgroundColor;
    if (tag === 'MARK' || (bg && bg !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(bg) && bg !== 'initial' && bg !== 'inherit')) g.h = true; else if (bg === 'transparent' || /^rgba\(.*,\s*0\)$/.test(bg || '')) g.h = false;
    return g;
  }
  function runs(node, f = {}, out = []) {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { const t = n.nodeValue.replace(/[​﻿]/g, '').replace(/ /g, ' ').replace(/\n/g, ' '); if (t) out.push({ t, ...styleOf(f) }); }
      else if (n.nodeType === 1 && n.dataset?.href) { const t = n.textContent.replace(/[\u200b\ufeff\[\]]/g, '').replace(/\s+/g, ' ').trim(); if (t) out.push({ t: '[' + t + '](' + n.dataset.href + ')', ...styleOf(f) }); }
      else if (n.nodeType === 1 && n.dataset?.md) out.push({ t: n.dataset.md, ...styleOf(f) });
      else if (n.nodeType === 1 && n.tagName !== 'BR') runs(n, flags(n, f), out);
    }
    return out;
  }
  // Characters that would be read as formatting are escaped; [[links]] and web addresses are kept as typed.
  function esc(t) {
    const keep = [...t.matchAll(NT.CARD_RE), ...t.matchAll(NT.MDLINK_RE), ...t.matchAll(NT.URL_RE)].map(m => [m.index, m.index + m[0].length]);
    let o = '';
    for (let k = 0; k < t.length; k++) {
      const kk = keep.find(([a, b]) => k >= a && k < b);
      if (kk) { o += t.slice(kk[0], kk[1]); k = kk[1] - 1; continue; }
      const ch = t[k];
      if (ch === '\\' && /[\\*_~\[\]`#+\-.)=<>]/.test(t[k + 1] ?? '')) o += '\\\\';
      else if (ch === '*') o += '\\*';
      else if (ch === '=' && (t[k + 1] === '=' || t[k - 1] === '=')) o += '\\=';
      else if (ch === '<' && /^\/?u>/.test(t.slice(k + 1))) o += '\\<';
      else if (ch === '_' && !(isWord(t[k - 1]) && isWord(t[k + 1]))) o += '\\_';
      else if (ch === '~' && (t[k + 1] === '~' || t[k - 1] === '~')) o += '\\~';
      else o += ch;
    }
    return o;
  }
  // Pieces → text with marks. Marks open and close like brackets; spaces at the edges of a formatted run go
  // outside its marks (else they would not count as marks); a run of spaces never opens one.
  function emit(list) {
    const rs = [];
    for (const r of list) { const last = rs[rs.length - 1]; if (last && sameStyle(last, r)) last.t += r.t; else rs.push({ ...r }); }
    let out = '';
    const stack = [];
    const close = n => {
      const ws = out.match(/[ \t]*$/)[0];
      out = out.slice(0, out.length - ws.length);
      while (stack.length > n) out += CLOSE[stack.pop()];
      out += ws;
    };
    for (const r of rs) {
      let want = ORDER.filter(k => r[k]);
      if (!r.t.trim()) want = stack.filter(k => want.includes(k));
      const bad = stack.findIndex(k => !want.includes(k));
      if (bad >= 0) close(bad);
      let t = r.t;
      const open = want.filter(k => !stack.includes(k));
      if (open.length) { const lead = t.match(/^[ \t]*/)[0]; out += esc(lead); t = t.slice(lead.length); for (const k of open) { stack.push(k); out += MARK[k]; } }
      out += esc(t);
    }
    close(0);
    return out;
  }
  // A paragraph whose text would read as a heading, list or line keeps it as text (\- item, 1\. item).
  function escapeStart(t) {
    const i = t.search(/\S/);
    if (i < 0) return t;
    const ln = NT.parse(t)[0];
    if (ln.kind === 'p' || ln.kind === 'blank') return t;
    const m = /^\d+([.)])/.exec(t.slice(i));
    if (m) { const j = i + m[0].length - 1; return t.slice(0, j) + '\\' + t.slice(j); }
    return t.slice(0, i) + '\\' + t.slice(i);
  }
  function blockMarkdown(b, o) {
    const kind = b.dataset.kind, level = +(b.dataset.level || 0);
    if (kind === 'hr') return o?.kind === 'hr' ? o.line : '---';
    if (kind === 'image') return NT.imageSource(JSON.parse(b.dataset.image));
    const text = emit(runs(b));
    if (kind === 'h') { const hl = +b.dataset.hl || 1; return '#'.repeat(hl) + ' ' + text; }
    if (kind === 'quote') return '> ' + text;
    if (!LISTS.includes(kind)) return escapeStart(text);
    let pre;
    // A list line keeps its own mark (* item, - [ ] item, 3) item) while its kind and level stay.
    const num = b.dataset.n || b.dataset.num;
    if (o && o.pre && o.kind === kind && o.level === level && (kind !== 'number' || o.num === num)) pre = o.pre;
    else pre = '  '.repeat(level) + (kind === 'bullet' ? '- ' : kind === 'number' ? num + ' ' : '[ ] ');
    if (kind === 'task') pre = pre.replace(/\[[ xX]\]/, b.dataset.checked ? '[x]' : '[ ]');
    let line = pre + text;
    const ln = NT.parse(line)[0];
    if (ln.kind !== kind) line = pre + escapeStart(text);
    return line;
  }
  // The text of the editor. `fresh`: every block written anew (the tests compare both ways).
  function serialize(root, fresh = false) {
    return [...root.children].map(b => { const o = orig.get(b); return !fresh && o && o.sig === sig(b) ? o.line : blockMarkdown(b, o); }).join('\n');
  }

  // ---------- pasted HTML → Markdown ----------
  // Paragraphs, headings, list items (nested lists indent) and line breaks become lines; bold, italic and
  // struck text keep their marks. Copied from these notes: the Markdown that was copied.
  const BLOCK_TAGS = /^(P|DIV|H[1-6]|LI|UL|OL|TR|BLOCKQUOTE|PRE|SECTION|ARTICLE|HEADER|FOOTER|TABLE|TBODY|THEAD|DL|DT|DD|FIGURE|MAIN|ASIDE|NAV)$/;
  function htmlToMarkdown(html) {
    const d = new DOMParser().parseFromString(html, 'text/html');
    const own = d.querySelector('[data-board-md]');
    if (own) return own.getAttribute('data-board-md');
    const lines = [];
    let cur = null;
    const line = pre => { cur = { pre, runs: [] }; lines.push(cur); return cur; };
    const walk = (n, f, list) => {
      if (n.nodeType === 3) {
        const t = n.nodeValue.replace(/[\r\n\t ]+/g, ' ');
        if (!cur) { if (!t.trim()) return; line(''); }
        cur.runs.push({ t, ...styleOf(f) });
        return;
      }
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|META|TITLE|HEAD|TEMPLATE)$/.test(n.tagName)) return;
      const tag = n.tagName, g = flags(n, f);
      if (tag === 'BR') { if (!cur) line(''); cur = null; return; }
      if (tag === 'INPUT' && n.type === 'checkbox') { if (cur && !cur.runs.length) cur.pre = cur.pre.replace(/(- |\d+\. )$/, '') + (n.checked ? '[x] ' : '[ ] '); return; }
      if (tag === 'UL' || tag === 'OL') { const l = { depth: list ? list.depth + 1 : 0, ol: tag === 'OL', n: 0 }; cur = null; for (const c of n.childNodes) walk(c, g, l); cur = null; return; }
      if (tag === 'LI') { cur = null; const l = list || { depth: 0, ol: false, n: 0 }; line('  '.repeat(Math.min(NT.MAX_LEVEL, l.depth)) + (l.ol ? ++l.n + '. ' : '- ')); for (const c of n.childNodes) walk(c, g, l); cur = null; return; }
      if (tag === 'BLOCKQUOTE') { cur = null; line('> '); for (const c of n.childNodes) walk(c, g, list); cur = null; return; }
      if (/^H[1-6]$/.test(tag)) { cur = null; line('#'.repeat(Math.min(3, +tag[1])) + ' '); for (const c of n.childNodes) walk(c, g, list); cur = null; return; }
      if (BLOCK_TAGS.test(tag)) { cur = null; for (const c of n.childNodes) walk(c, g, list); cur = null; return; }
      for (const c of n.childNodes) walk(c, g, list);
    };
    walk(d.body, {}, null);
    return lines.map(l => {
      const rs = l.runs.slice();
      if (rs.length) { rs[0] = { ...rs[0], t: rs[0].t.replace(/^\s+/, '') }; const z = rs.length - 1; rs[z] = { ...rs[z], t: rs[z].t.replace(/\s+$/, '') }; }
      const text = emit(rs.filter(r => r.t));
      return l.pre ? l.pre + text : escapeStart(text);
    }).filter((t, i, a) => t.trim() || (i > 0 && a[i - 1].trim())).join('\n').replace(/\n+$/, '');
  }

  // ---------- the editor ----------
  // opts: text, label, onChange() after every change, onKey(e) → true when it handled the key.
  // linkLook(target) → how a chip looks; onLink(target, alt) on ⌘/Ctrl+click; onTick(line) after a to-do box is
  // clicked; decorate([{ el, line }]) after every change (grey lines, tints: nothing that is saved).
  // Step 3: cardTarget(text) → the link for a card with that title, or null; onMakeTodos(lines); preview(target)
  // → a node shown on hovering a chip; onMissing(target, { x, y }) on clicking a chip that points nowhere;
  // folds: the folded lines; onFolds(lines) when they change.
  function create({ text = '', label = 'Notes', onChange = () => {}, onKey = () => false, linkLook = null, onLink = null, onTick = null, decorate = null,
    cardTarget = null, onMakeTodos = null, preview = null, onMissing = null, folds = [], onFolds = null, picture = null, files = null, menu = null } = {}) {
    // menu: right-click menus, as in YTNH: { show(x, y, items), file(href, label, editLink) → the app's items for a
    // file link (null: not a file), image(im) → the app's items for a picture, askLink({ label, href }) → Promise }.
    // picture(name, alt) → a picture's element; files: { save(list) → Markdown, pick(kind) → Markdown, link(handles)
    // → Markdown, path(text) → { href, label } | null, open(href, label) } (pictures and files: the app keeps them).
    look = linkLook; previewOn = !!preview; pictureOf = picture;
    const root = h('div', 'rt md');
    root.contentEditable = 'true';
    root.setAttribute('role', 'textbox'); root.setAttribute('aria-multiline', 'true'); root.setAttribute('aria-label', label);
    root.spellcheck = true;
    const original = String(text ?? '');
    let dirty = false;
    render(root, original);
    let decoQueued = false;
    const redecorate = () => { if (!decorate || decoQueued) return; decoQueued = true; requestAnimationFrame(() => { decoQueued = false; decorate([...root.children].map(b => ({ el: b, line: lineOf(b) }))); }); };
    const changed = () => { dirty = true; normalize(); renumber(root); applyFolds(); onChange(); redecorate(); };

    // An invisible character that is no longer needed (text was typed next to it) goes; the caret stays put.
    function cleanZw(b) {
      const s = sel(), r = s.rangeCount ? s.getRangeAt(0) : null;
      const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT), fix = [];
      for (let n; (n = w.nextNode());) if (n.nodeValue.length > 1 && n.nodeValue.includes(ZW)) fix.push(n);
      for (const n of fix) {
        const v = n.nodeValue, strip = o => o - (v.slice(0, o).split(ZW).length - 1);
        const a = r && r.startContainer === n ? strip(r.startOffset) : null, z = r && r.endContainer === n ? strip(r.endOffset) : null;
        n.nodeValue = v.replace(/\u200b/g, '');
        if (a !== null || z !== null) {
          const nr = document.createRange();
          nr.setStart(a !== null ? n : r.startContainer, a !== null ? a : r.startOffset);
          nr.setEnd(z !== null ? n : r.endContainer, z !== null ? z : r.endOffset);
          s.removeAllRanges(); s.addRange(nr);
        }
      }
    }
    // Every child of the editor is a block; a block holds text and formatting only.
    function normalize() {
      let stray = null;
      for (const n of [...root.childNodes]) {
        if (n.nodeType === 1 && n.classList.contains('rt-b')) { stray = null; continue; }
        if (n.nodeType === 1 && n.tagName === 'DIV') { n.className = 'rt-b'; setKind(n, 'p'); stray = null; continue; }
        if (n.nodeType === 3 && !n.nodeValue && !stray) { n.remove(); continue; }
        if (!stray) { stray = h('div', 'rt-b'); setKind(stray, 'p'); n.before(stray); }
        stray.append(n);
      }
      if (!root.children.length) { const b = h('div', 'rt-b'); setKind(b, 'p'); root.append(b); }
      for (const b of root.children) {
        if (b.dataset.kind === 'image') { if (!b.querySelector('.rt-fig')) { try { drawImage(b, JSON.parse(b.dataset.image)); } catch { setKind(b, 'p'); } } continue; } // drawn by the editor
        for (const inner of b.querySelectorAll('div, p')) inner.replaceWith(...inner.childNodes);
        for (const e of b.querySelectorAll('strong, b, em, i, s, strike, del, u, mark, span:not(.rt-chip)')) if (!e.textContent && !e.querySelector('br, .rt-chip')) e.remove();
        // The browser's highlighting (a span with a background) becomes a <mark>, so it looks the same in both themes.
        for (const e of b.querySelectorAll('span[style*="background"]:not(.rt-chip)')) { if (!styleOf(flags(e, {})).h) continue; const m = h('mark', null, ...e.childNodes); e.style.removeProperty('background-color'); if (e.getAttribute('style')?.trim()) { e.replaceChildren(m); } else e.replaceWith(m); }
        cleanZw(b);
        anchors(b);
        fill(b);
      }
    }

    // ---- the caret: a block and a character offset in it ----
    const sel = () => getSelection();
    const blockOf = n => { while (n && n.parentNode !== root) n = n.parentNode; return n && n.nodeType === 1 ? n : null; };
    const range = () => { const s = sel(); return s.rangeCount && root.contains(s.getRangeAt(0).commonAncestorContainer) ? s.getRangeAt(0) : null; };
    const offsetIn = (b, node, off) => { const r = document.createRange(); r.setStart(b, 0); r.setEnd(node, off); return r.toString().length; };
    function placeAt(b, off, end = off) {
      const point = o => {
        const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
        let n, last = null;
        while ((n = w.nextNode())) { last = n; if (o <= n.nodeValue.length) return [n, o]; o -= n.nodeValue.length; }
        return last ? [last, last.nodeValue.length] : [b, 0];
      };
      const r = document.createRange(), [a, x] = point(off), [z, y] = point(end);
      r.setStart(a, x); r.setEnd(z, y);
      const s = sel(); s.removeAllRanges(); s.addRange(r);
    }
    // off counts the invisible characters beside chips (as placeAt does); offText doesn't.
    const caret = () => {
      const r = range(); if (!r) return null;
      const b = blockOf(r.startContainer); if (!b) return null;
      const x = document.createRange(); x.setStart(b, 0); x.setEnd(r.startContainer, r.startOffset);
      const t = x.toString();
      return { b, off: t.length, offText: t.replace(/[\u200b\ufeff]/g, '').length };
    };
    // The caret at an (empty) text node put in as a mark.
    const caretAt = mark => { const r = document.createRange(); r.setStart(mark, 0); r.collapse(true); const s = getSelection(); s.removeAllRanges(); s.addRange(r); };
    const textLen = b => b.textContent.replace(/[​﻿]/g, '').length;
    // The blocks the selection touches.
    function selectedBlocks() {
      const r = range();
      if (!r) return [];
      const a = r.startContainer === root ? root.children[r.startOffset] : blockOf(r.startContainer);
      const z = r.endContainer === root ? root.children[Math.max(0, r.endOffset - 1)] : blockOf(r.endContainer);
      if (!a || !z) return [];
      const all = [...root.children], i = all.indexOf(a), j = all.indexOf(z);
      return all.slice(Math.min(i, j), Math.max(i, j) + 1);
    }

    const caretBeside = (node, after) => { const r = document.createRange(); after ? r.setStartAfter(node) : r.setStartBefore(node); r.collapse(true); const s = sel(); s.removeAllRanges(); s.addRange(r); };
    // The chip right before (or after) the caret, with only invisible characters between.
    function chipBeside(back) {
      const r = range();
      if (!r || !r.collapsed) return null;
      const b = blockOf(r.startContainer);
      if (!b) return null;
      for (const c of b.querySelectorAll('.rt-chip')) {
        const edge = document.createRange();
        if (back) { edge.setStartAfter(c); edge.collapse(true); if (edge.compareBoundaryPoints(Range.START_TO_START, r) > 0) continue; edge.setEnd(r.startContainer, r.startOffset); }
        else { edge.setStartBefore(c); edge.collapse(true); if (edge.compareBoundaryPoints(Range.START_TO_START, r) < 0) continue; edge.setStart(r.startContainer, r.startOffset); }
        if (!edge.toString().replace(/\u200b/g, '')) return { c, gap: edge };
      }
      return null;
    }
    function removeChip({ c, gap }) {
      checkpoint();
      gap.deleteContents();
      const mark = document.createTextNode('');
      c.before(mark); c.remove();
      for (const z of [mark.previousSibling, mark.nextSibling]) if (z && z.nodeType === 3 && z.nodeValue === ZW) z.remove();
      normalize();
      const s = sel(), r = document.createRange(); r.setStart(mark, 0); r.collapse(true); s.removeAllRanges(); s.addRange(r);
      changed();
    }
    // The line the caret is on as text (a to-do line starts with "[ ] ", so the lists can tell): { text, a, z }.
    // Chips are not in it (they hold no text).
    function lineState() {
      const r = range();
      if (!r) return null;
      const b = blockOf(r.startContainer);
      if (!b || atom(b)) return null;
      const pre = b.dataset.kind === 'task' ? (b.dataset.checked ? '[x] ' : '[ ] ') : '';
      const a = pre.length + offsetIn(b, r.startContainer, r.startOffset);
      const z = blockOf(r.endContainer) === b ? pre.length + offsetIn(b, r.endContainer, r.endOffset) : a;
      const all = document.createRange(); all.selectNodeContents(b);
      return { b, pre, text: pre + all.toString(), a, z };
    }
    // Puts Markdown `md` (one line) in place of characters a…z of the caret's line (as lineState counts them).
    function replaceInLine(a, z, md) {
      const st = lineState();
      if (!st) return;
      checkpoint();
      const P = st.pre.length;
      placeAt(st.b, Math.max(0, a - P), Math.max(0, z - P));
      const r = range();
      r.deleteContents();
      const nodes = md ? inlineNodes(md) : [];
      const frag = document.createDocumentFragment(); frag.append(...nodes);
      const mark = document.createTextNode('');
      frag.append(mark);
      r.insertNode(frag);
      normalize();
      const s = sel(), at = document.createRange(); at.setStart(mark, 0); at.collapse(true); s.removeAllRanges(); s.addRange(at);
      changed();
    }
    // Where the caret is on screen: { x, y, h }.
    function caretRect() {
      const r = range();
      if (r) { const rr = r.cloneRange(); rr.collapse(true); const box = rr.getClientRects()[0]; if (box && box.height) return { x: box.left, y: box.top, h: box.height }; }
      const b = (r && blockOf(r.startContainer)) || root.firstElementChild, br = b.getBoundingClientRect();
      return { x: br.left + (parseFloat(getComputedStyle(b).paddingLeft) || 0), y: br.top, h: parseFloat(getComputedStyle(b).lineHeight) || 20 };
    }
    const lineOf = b => { const o = orig.get(b); return o && o.sig === sig(b) ? o.line : blockMarkdown(b, o); };

    // ---- undo: the text and the caret, kept before each change ----
    const undoList = [], redoList = [];
    let lastTyping = 0;
    const snap = () => { const c = caret(), all = [...root.children]; return { md: serialize(root), i: c ? all.indexOf(c.b) : -1, off: c ? c.off : 0 }; };
    function checkpoint() { const s = snap(); if (undoList.length && undoList[undoList.length - 1].md === s.md) return; undoList.push(s); if (undoList.length > 200) undoList.shift(); redoList.length = 0; }
    function restore(s) {
      render(root, s.md);
      for (const i of foldList) root.children[i]?.setAttribute('data-fold', '1');
      const b = root.children[s.i] || root.lastElementChild;
      if (b) placeAt(b, Math.min(s.off, b.textContent.length));
      dirty = true; onChange(); redecorate();
    }
    function undo() { const cur = snap(); while (undoList.length && undoList[undoList.length - 1].md === cur.md) undoList.pop(); if (!undoList.length) return; redoList.push(cur); restore(undoList.pop()); }
    function redo() { if (!redoList.length) return; undoList.push(snap()); restore(redoList.pop()); }

    // ---- editing ----
    function newBlock(kind = 'p', o = {}) { const b = h('div', 'rt-b'); setKind(b, kind, o); return b; }
    const nextNum = num => { const m = /^(\d+)([.)])$/.exec(num || ''); return m ? (+m[1] + 1) + m[2] : '1.'; };
    const trimBr = b => { const l = b.lastChild; if (l && l.nodeName === 'BR') l.remove(); };
    // Removes what the selection covers; a selection over several blocks joins the first and the last.
    function deleteRange() {
      const r = range();
      if (!r || r.collapsed) return;
      const bs = selectedBlocks(), a = bs[0], z = bs[bs.length - 1];
      if (!a) return;
      if (r.startContainer === root) r.setStart(a, 0);
      if (r.endContainer === root) r.setEnd(z, z.childNodes.length);
      const start = atom(a) ? 0 : offsetIn(a, r.startContainer, r.startOffset);
      r.deleteContents();
      let keep = a;
      if (atom(a)) { keep = z.isConnected && z !== a ? z : newBlock(); if (!keep.isConnected) a.after(keep); a.remove(); }
      else if (z !== a && z.isConnected) {
        if (!atom(z)) { trimBr(a); a.append(...z.childNodes); }
        z.remove();
      }
      normalize();
      placeAt(keep, keep === a ? start : 0);
    }
    function enter(plain) {
      checkpoint();
      deleteRange();
      const c = caret();
      if (!c) return;
      const { b } = c, kind = b.dataset.kind, level = +(b.dataset.level || 0);
      // --- on its own line becomes a separator line.
      if (kind === 'p' && NT.HR.test(b.textContent)) { setKind(b, 'hr'); const nb = newBlock(); fill(nb); b.after(nb); placeAt(nb, 0); return changed(); }
      // Enter on an empty item: one level out, or the end of the list.
      if ((LISTS.includes(kind) || kind === 'quote') && !hasContent(b) && !plain) { if (level) setKind(b, kind, { level: level - 1 }); else setKind(b, 'p'); placeAt(b, 0); return changed(); }
      const r = range(), tail = document.createRange();
      tail.setStart(r.startContainer, r.startOffset); tail.setEnd(b, b.childNodes.length);
      const rest = tail.extractContents();
      const nb = plain || kind === 'h' || kind === 'p' ? newBlock('p') : newBlock(kind, { level, num: nextNum(b.dataset.num), checked: false });
      nb.append(rest);
      if (b.dataset.fold) { const end = NT.foldEnd(foldItems(), [...root.children].indexOf(b)); root.children[end - 1].after(nb); } else b.after(nb);
      fill(b); normalize();
      placeAt(nb, 0);
      changed();
    }
    // Backspace at the start of a block: a list item or heading becomes plain text (an indented item goes one
    // level out first); plain text joins the line above.
    function backAtStart(b) {
      checkpoint();
      const kind = b.dataset.kind, level = +(b.dataset.level || 0);
      if (LISTS.includes(kind) && level) { setKind(b, kind, { level: level - 1 }); placeAt(b, 0); return changed(); }
      if (kind !== 'p') { setKind(b, 'p'); placeAt(b, 0); return changed(); }
      const prev = b.previousElementSibling;
      if (!prev) return;
      if (atom(prev)) { prev.remove(); placeAt(b, 0); return changed(); }
      const mark = document.createTextNode('');
      if (hasContent(b)) { trimBr(prev); prev.append(mark, ...b.childNodes); } else prev.append(mark);
      b.remove(); normalize();
      caretAt(mark);
      changed();
    }
    function deleteAtEnd(b) {
      const next = b.nextElementSibling;
      if (!next) return;
      checkpoint();
      const mark = document.createTextNode('');
      trimBr(b); b.append(mark);
      if (atom(next)) next.remove();
      else { if (hasContent(next)) b.append(...next.childNodes); next.remove(); }
      normalize(); caretAt(mark); changed();
    }
    // Pasted (or dropped) Markdown at the caret: one line goes into the line; several lines become blocks.
    function insertMarkdown(md) {
      checkpoint();
      deleteRange();
      const c = caret();
      if (!c) return;
      const lines = md.replace(/\r\n?/g, '\n').split('\n'), parsed = NT.parse(lines.join('\n'));
      const { b } = c, r = range();
      if (lines.length === 1 && parsed[0].kind !== 'image' && !(b.dataset.kind === 'p' && !hasContent(b) && parsed[0].kind !== 'p')) {
        const frag = document.createDocumentFragment(), nodes = inlineNodes(lines[0]);
        frag.append(...nodes);
        const last = nodes[nodes.length - 1];
        r.insertNode(frag);
        normalize();
        if (last) { const after = document.createRange(); after.setStartAfter(last); after.collapse(true); const s = sel(); s.removeAllRanges(); s.addRange(after); }
        return changed();
      }
      const tail = document.createRange();
      tail.setStart(r.startContainer, r.startOffset); tail.setEnd(b, b.childNodes.length);
      const rest = tail.extractContents();
      const blocks = lines.map((l, i) => lineBlock(l, parsed[i]));
      let first = 0;
      // At the end of a line, pasted text that starts with a heading or a list item starts on a line of its own.
      const own = parsed[0].kind !== 'p' && parsed[0].kind !== 'blank' && hasContent(b) && !hasContent(rest);
      if (own) { b.after(blocks[0]); first = 1; }
      else if (!hasContent(b) && b.dataset.kind === 'p') { b.replaceWith(blocks[0]); first = 1; }
      else if (atom(blocks[0])) { b.after(blocks[0]); first = 1; }
      else { trimBr(b); const one = blocks[0]; trimBr(one); b.append(...one.childNodes); first = 1; }
      let at = own || !b.isConnected ? blocks[0] : b;
      for (const nb of blocks.slice(1)) { at.after(nb); at = nb; }
      // After a picture or a separator: the caret goes to the next line (a new one when there is none, or when
      // there is text to put after it).
      let startOf = false;
      if (atom(at)) { const nx = at.nextElementSibling; if (nx && !atom(nx) && !hasContent(rest)) { at = nx; startOf = true; } else { const nb = newBlock(); at.after(nb); at = nb; } }
      const off = startOf ? 0 : textLen(at);
      if (hasContent(rest)) { trimBr(at); at.append(rest); }
      normalize();
      placeAt(at, off);
      changed();
    }
    // Typing # , - , 1. or [ ] at the start of a line makes it a heading or a list item; **x**, *x* and ~~x~~
    // become formatting as the closing mark is typed.
    function shortcuts(data) {
      const c = caret();
      if (!c) return;
      const { b, off } = c, kind = b.dataset.kind, before = b.textContent.slice(0, off);
      if (data === ' ' && (kind === 'p' || kind === 'bullet')) {
        let m, to = null;
        if (kind === 'p' && (m = /^(#{1,3}) $/.exec(before))) to = ['h', { hl: m[1].length }];
        else if (kind === 'p' && /^[-*+] $/.test(before)) to = ['bullet', { level: 0 }];
        else if (kind === 'p' && /^> $/.test(before)) to = ['quote', {}];
        else if (kind === 'p' && (m = /^(\d{1,4}[.)]) $/.exec(before))) to = ['number', { num: m[1], level: 0 }];
        else if ((m = /^(?:[-*+] )?\[([ xX]?)\] $/.exec(before))) to = ['task', { checked: /x/i.test(m[1]), level: +(b.dataset.level || 0) }];
        if (to) {
          undoList.push(snap()); redoList.length = 0;
          placeAt(b, 0, off); range().deleteContents();
          setKind(b, to[0], to[1]); fill(b); placeAt(b, 0); return changed();
        }
      }
      if (data === ']') {
        const r = range(), n = r && r.startContainer;
        const m = n && n.nodeType === 3 && /\[\[([^\[\]\n]+)\]\]$/.exec(n.nodeValue.slice(0, r.startOffset));
        if (!m || !m[1].trim()) return;
        undoList.push(snap()); redoList.length = 0;
        const after = n.splitText(r.startOffset);
        n.nodeValue = n.nodeValue.slice(0, m.index);
        const c = chip(m[1].trim());
        after.before(c);
        normalize();
        caretBeside(c, true);
        return changed();
      }
      if (data !== '*' && data !== '~') return;
      const r = range(), n = r && r.startContainer;
      if (!n || n.nodeType !== 3) return;
      const t = n.nodeValue.slice(0, r.startOffset);
      let m = /(^|[^*\\])(\*\*|~~)(?=\S)([^*~]*?\S)\2$/.exec(t), tag = null, mark = '';
      if (m) { tag = m[2] === '**' ? 'strong' : 's'; mark = m[2]; }
      else if ((m = /(^|[^*\\])(\*)(?=[^\s*])([^*]*?[^\s*\\])\*$/.exec(t)) && !/\*\*$/.test(t)) { tag = 'em'; mark = '*'; }
      if (!tag || n.parentElement.closest(tag === 'strong' ? 'strong,b' : tag === 'em' ? 'em,i' : 's,strike,del')) return;
      undoList.push(snap()); redoList.length = 0;
      const start = m.index + m[1].length, inner = m[3];
      const after = n.splitText(r.startOffset);
      n.nodeValue = t.slice(0, start);
      const el = h(tag, null, inner), anchor = document.createTextNode('​'); // the caret goes after the formatting, not inside it
      after.before(el, anchor);
      const s = sel(), at = document.createRange(); at.setStart(anchor, 1); at.collapse(true); s.removeAllRanges(); s.addRange(at);
      changed();
    }
    function setLevel(bs, d) {
      const list = bs.filter(b => LISTS.includes(b.dataset.kind));
      if (!list.length) return false;
      checkpoint();
      const c = range(), keep = c && { a: c.startContainer, x: c.startOffset, z: c.endContainer, y: c.endOffset };
      for (const b of list) setKind(b, b.dataset.kind, { level: +(b.dataset.level || 0) + d });
      if (keep) { const r = document.createRange(); r.setStart(keep.a, keep.x); r.setEnd(keep.z, keep.y); const s = sel(); s.removeAllRanges(); s.addRange(r); }
      changed();
      return true;
    }
    // The toolbar's buttons and ⌘B / ⌘I.
    function command(k) {
      if (document.activeElement !== root) { root.focus(); if (!range()) placeAt(root.lastElementChild, textLen(root.lastElementChild)); }
      const bs = selectedBlocks().filter(b => !atom(b));
      if (k === 'b' || k === 'i' || k === 's' || k === 'u') {
        checkpoint();
        document.execCommand('styleWithCSS', false, false);
        document.execCommand({ b: 'bold', i: 'italic', s: 'strikeThrough', u: 'underline' }[k]);
        return changed();
      }
      // Highlight (YTNH's ==text==): on; or, when the selection starts in a highlight, the highlights it touches go.
      if (k === 'hl') {
        const r = range(); if (!r || r.collapsed) return;
        const at = r.startContainer.nodeType === 3 ? r.startContainer.parentElement : r.startContainer;
        const on = !!at?.closest?.('mark') && root.contains(at.closest('mark'));
        checkpoint();
        if (on) { for (const m of [...root.querySelectorAll('mark')]) if (r.intersectsNode(m)) m.replaceWith(...m.childNodes); return changed(); }
        document.execCommand('styleWithCSS', false, true);
        document.execCommand('hiliteColor', false, '#fbeaa0');
        document.execCommand('styleWithCSS', false, false);
        return changed();
      }
      if (k === 'quote') {
        if (!bs.length) return;
        checkpoint();
        const all = bs.every(b => b.dataset.kind === 'quote');
        for (const b of bs) setKind(b, all ? 'p' : 'quote');
        return changed();
      }
      // YTNH's Clear formatting: the lines become plain lines with no marks; links stay.
      if (k === 'clear') {
        const blocks = selectedBlocks();
        if (!blocks.length) return;
        checkpoint();
        for (const b of blocks) {
          if (b.dataset.kind === 'hr') { setKind(b, 'p'); fill(b); continue; }
          if (atom(b)) continue; // a picture stays
          for (const e of [...b.querySelectorAll('strong, b, em, i, s, strike, del, u, ins, mark, span:not(.rt-chip):not(.rt-a):not(.rt-url)')].reverse()) e.replaceWith(...e.childNodes);
          for (const e of b.querySelectorAll('[style]')) if (!e.classList.contains('rt-chip')) e.removeAttribute('style');
          setKind(b, 'p');
        }
        return changed();
      }
      if (k === 'h' || k === 'h1' || k === 'h2' || k === 'h3') {
        if (!bs.length) return;
        checkpoint();
        const cur = bs[0].dataset.kind === 'h' ? +bs[0].dataset.hl : 0, to = +k.slice(1) || 0, next = to ? (cur === to ? 0 : to) : (cur + 1) % 4;
        for (const b of bs) setKind(b, next ? 'h' : 'p', { hl: next });
        return changed();
      }
      if (k === 'ul' || k === 'ol' || k === 'task') {
        if (!bs.length) return;
        checkpoint();
        const kind = { ul: 'bullet', ol: 'number', task: 'task' }[k], all = bs.every(b => b.dataset.kind === kind);
        bs.forEach((b, i) => all ? setKind(b, 'p') : setKind(b, kind, { level: LISTS.includes(b.dataset.kind) ? +(b.dataset.level || 0) : 0, num: (i + 1) + '.', checked: false }));
        return changed();
      }
      if (k === 'hr') {
        checkpoint();
        const c = caret(), b = c ? c.b : root.lastElementChild;
        const hr = newBlock('hr');
        if (b.dataset.kind === 'p' && !hasContent(b)) { b.before(hr); placeAt(b, 0); return changed(); }
        b.after(hr);
        let nb = hr.nextElementSibling;
        if (!nb) { nb = newBlock(); fill(nb); hr.after(nb); }
        placeAt(nb, 0);
        return changed();
      }
    }

    root.addEventListener('keydown', e => {
      if (e.isComposing) return;
      card.hidden = true;
      if (imgKeys(e)) return;
      if (slashState) {
        const n = slashState.items.length;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); slashState.at = (slashState.at + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; slashDraw(); return; }
        if ((e.key === 'Enter' || e.key === 'Tab') && slashState.items?.length) { e.preventDefault(); slashPick(slashState.at); return; }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); slashClose(); return; }
      }
      if (offered) {
        if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); acceptOffer(); return; }
        if (!['Shift', 'Meta', 'Control', 'Alt'].includes(e.key)) dropOffer();
      }
      if (onKey(e)) return;
      const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? e.metaKey : e.ctrlKey;
      // ⌘. folds (or shows) the lines under the caret's line.
      if (mod && !e.altKey && !e.shiftKey && e.key === '.') { e.preventDefault(); const c = caret(); if (c) toggleFold(c.b); return; }
      if (mod && !e.altKey && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
      if (mod && !e.altKey && !e.shiftKey && (e.key === 'y')) { e.preventDefault(); redo(); return; }
      if (mod && !e.altKey && !e.shiftKey && /^[biu]$/i.test(e.key)) { e.preventDefault(); command(e.key.toLowerCase()); return; }
      if (e.key === 'Tab' && !mod && !e.altKey) { if (setLevel(selectedBlocks(), e.shiftKey ? -1 : 1)) e.preventDefault(); return; }
    });
    root.addEventListener('beforeinput', e => {
      const t = e.inputType, r = range();
      if (!r || e.isComposing) return;
      const multi = !r.collapsed && selectedBlocks().length > 1;
      if (t === 'insertParagraph' || t === 'insertLineBreak') { e.preventDefault(); enter(t === 'insertLineBreak'); return; }
      if (t === 'historyUndo' || t === 'historyRedo') { e.preventDefault(); t === 'historyUndo' ? undo() : redo(); return; }
      if (t === 'insertFromDrop' || t === 'deleteByDrag' || (t.startsWith('format') && !/^format(Bold|Italic|StrikeThrough)$/.test(t))) { e.preventDefault(); return; }
      if (t === 'insertFromPaste') return; // the paste event does it
      if (t.startsWith('delete')) {
        if (multi) { e.preventDefault(); checkpoint(); deleteRange(); changed(); return; }
        if (r.collapsed && /^delete(Content)?(Backward|Forward)$/.test(t)) { const hit = chipBeside(/Backward$/.test(t)); if (hit) { e.preventDefault(); removeChip(hit); return; } }
        const c = caret();
        if (c && r.collapsed && /Backward$/.test(t) && c.offText === 0) { e.preventDefault(); backAtStart(c.b); return; }
        if (c && r.collapsed && /Forward$/.test(t) && c.offText >= textLen(c.b)) { e.preventDefault(); deleteAtEnd(c.b); return; }
        if (Date.now() - lastTyping > 900) checkpoint();
        lastTyping = Date.now();
        return;
      }
      if (t === 'insertText' || t === 'insertReplacementText') {
        if (multi) { e.preventDefault(); checkpoint(); deleteRange(); if (e.data) insertMarkdown(e.data); return; }
        if (Date.now() - lastTyping > 900 || /\s/.test(e.data || '')) checkpoint();
        lastTyping = Date.now();
      }
    });
    root.addEventListener('input', e => {
      gutter.hidden = true; dropOffer();
      changed();
      if (e.inputType === 'insertText' && e.data) shortcuts(e.data.slice(-1));
      slashUpdate(e.inputType === 'insertText' && e.data === '/');
    });
    root.addEventListener('paste', e => {
      e.preventDefault();
      const cd = e.clipboardData, html = cd.getData('text/html'), txt = cd.getData('text/plain');
      const r = range(), one = txt.trim();
      // A picture or a file (a screenshot, a file copied in Explorer or Finder): kept by the app, linked here.
      const pasted = files ? [...(cd.files || [])] : [];
      if (pasted.length && (!one || pasted.some(f => one.includes(f.name)) || !html)) { addMarkdown(() => files.save(pasted)); return; }
      // A path to a file on the computer: a link to it.
      const path = files && !one.includes('\n') ? files.path(one) : null;
      if (path) { insertMarkdown(spaced('[' + path.label.replace(/[\[\]]/g, '\\$&') + '](' + path.href + ')')); return; }
      // A web address pasted over selected text (in one line) links that text.
      if (r && !r.collapsed && selectedBlocks().length === 1 && /^(https?:\/\/|mailto:|www\.)\S+$/i.test(one)) { wrapLink(/^www\./i.test(one) ? 'https://' + one : one); return; }
      const md = html ? htmlToMarkdown(html) : txt;
      if (!md) return;
      // A card's title: pasted as text, with an offer to make it a link to the card (Tab).
      const target = !md.includes('\n') && cardTarget?.(md.trim());
      if (target) { pasteOffer(md, target); return; }
      insertMarkdown(md);
    });
    // Copy: other apps get plain text with the marks, and pasting back into notes gives the same lines.
    const copy = e => {
      const r = range();
      if (!r || r.collapsed) return false;
      const frag = r.cloneContents(), box = h('div');
      box.append(frag);
      let md;
      if ([...box.children].some(c => c.classList?.contains('rt-b'))) {
        for (const n of [...box.childNodes]) if (!(n.nodeType === 1 && n.classList.contains('rt-b'))) { const b = h('div', 'rt-b'); setKind(b, 'p'); n.before(b); b.append(n); }
        md = [...box.children].map(b => blockMarkdown(b, null)).join('\n');
      } else md = emit(runs(box));
      e.clipboardData.setData('text/plain', md);
      const wrap = h('div'); wrap.setAttribute('data-board-md', md); wrap.append(...box.childNodes);
      e.clipboardData.setData('text/html', wrap.outerHTML);
      e.preventDefault();
      return true;
    };
    root.addEventListener('copy', copy);
    root.addEventListener('cut', e => { if (!copy(e)) return; checkpoint(); deleteRange(); changed(); });
    // A to-do's box (drawn before the line) ticks it.
    root.addEventListener('pointerdown', e => {
      const c = e.target.closest?.('.rt-chip');
      if (c && root.contains(c)) {
        e.preventDefault();
        card.hidden = true;
        if (/Mac|iPhone|iPad/.test(navigator.platform) ? e.metaKey : e.ctrlKey) { onLink?.(c.dataset.md.slice(2, -2), e.altKey); return; }
        if (c.classList.contains('rt-chip-missing') && onMissing) { onMissing(c.dataset.md.slice(2, -2), { x: e.clientX, y: e.clientY }); return; }
        // A plain click puts the caret beside the chip (the nearer side).
        if (document.activeElement !== root) root.focus({ preventScroll: true });
        const box = c.getBoundingClientRect();
        caretBeside(c, e.clientX > box.left + box.width / 2);
        return;
      }
      const b = e.target;
      if (!(b instanceof HTMLElement) || b.parentNode !== root || b.dataset.kind !== 'task') return;
      const pad = parseFloat(getComputedStyle(b).paddingLeft) || 0;
      if (e.clientX - b.getBoundingClientRect().left > pad) return;
      e.preventDefault();
      checkpoint();
      setKind(b, 'task', { checked: !b.dataset.checked });
      changed();
      onTick?.([...root.children].indexOf(b));
    });
    // Arrow keys step over the invisible character beside a chip (so no key press seems to do nothing).
    root.addEventListener('keyup', e => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' || e.shiftKey) return;
      const r = range();
      if (!r || !r.collapsed || r.startContainer.nodeType !== 3) return;
      if (r.startContainer.nodeValue === ZW) caretBeside(r.startContainer, e.key === 'ArrowRight');
    });


    // ---------- beside the text (never part of it): selection bar, offers, the / list, gutter, previews ----------
    const PX = n => Math.round(n) + 'px';
    const floats = new Set();
    const float = cls => {
      const el = h('div', 'rt-float ' + cls);
      el.hidden = true;
      el.addEventListener('pointerdown', e => { if (!e.target.closest('input')) e.preventDefault(); }); // the text keeps the focus
      floats.add(el);
      return el;
    };
    // Shows `el` at (x, y) on screen, inside the box that holds the editor.
    function showAt(el, x, y) {
      const p = root.parentNode;
      if (!p) return;
      if (el.parentNode !== p) p.append(el);
      el.hidden = false;
      const r = p.getBoundingClientRect();
      el.style.left = PX(x - r.left + p.scrollLeft); el.style.top = PX(y - r.top + p.scrollTop);
    }
    const owns = n => !!n && [...floats].some(f => f.contains(n));
    const hideFloats = () => { for (const f of floats) f.hidden = true; };
    const indexOf = b => [...root.children].indexOf(b);
    function replaceSelection(node) {
      const r = range();
      if (!r) return;
      checkpoint();
      r.deleteContents();
      const mark = document.createTextNode('');
      r.insertNode(mark); mark.before(node);
      normalize(); caretAt(mark); changed();
    }
    // The selected text (in one line) as a web link: [text](address).
    function wrapLink(href) {
      const r = range();
      if (!r || r.collapsed || selectedBlocks().length !== 1) return;
      const label = r.toString().replace(/[​﻿\[\]]/g, '').replace(/\s+/g, ' ').trim();
      if (label) replaceSelection(namedLink(label, href));
    }

    // ---- 1. a bar over selected text: bold, italic, struck, link, → todo ----
    const bar = float('rt-selbar');
    let barLink = null, seen = false; // barLink: the selection while a web address is typed
    function barButtons() {
      const bs = selectedBlocks(), open = bs.filter(b => b.dataset.kind === 'task' && !b.dataset.checked && hasContent(b));
      const btn = (face, title, fn, cls = '') => { const b = h('button', 'rt-bar-b ' + cls, face); b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.addEventListener('click', fn); return b; };
      bar.replaceChildren(
        btn(h('b', null, 'B'), 'Bold', () => command('b')),
        btn(h('i', null, 'I'), 'Italic', () => command('i')),
        btn(h('s', null, 'S'), 'Strikethrough', () => command('s')),
        btn('🔗', 'Link: to the card with this title, or to a web address', linkSelection),
        open.length && onMakeTodos ? btn('→ todo', 'Make todo cards of the selected to-do lines', () => { bar.hidden = true; onMakeTodos(open.map(indexOf)); }, 'rt-bar-todo') : '');
    }
    function onSel() {
      if (!root.isConnected) { if (seen) { document.removeEventListener('selectionchange', onSel); hideFloats(); } return; }
      seen = true;
      if (barLink || drag) return;
      const r = range();
      if (!r || r.collapsed || document.activeElement !== root || !r.toString().replace(/[​﻿]/g, '').trim()) { bar.hidden = true; return; }
      barButtons();
      const box = r.getBoundingClientRect(), p = root.parentNode.getBoundingClientRect();
      showAt(bar, box.left, box.top);
      const w = bar.offsetWidth, hh = bar.offsetHeight;
      showAt(bar, Math.max(p.left, Math.min(box.left + box.width / 2 - w / 2, p.right - w)), box.top - hh - 6 < p.top - 40 ? box.bottom + 6 : box.top - hh - 6);
    }
    document.addEventListener('selectionchange', onSel);
    // The caret moved away from the /word (a click, an arrow key): the slash menu closes.
    const onSlashSel = () => { if (!root.isConnected) return document.removeEventListener('selectionchange', onSlashSel); if (slashState) slashUpdate(); };
    document.addEventListener('selectionchange', onSlashSel);
    function linkSelection() {
      const r = range();
      if (!r || r.collapsed) return;
      const text = r.toString().replace(/[​﻿]/g, '').replace(/\s+/g, ' ').trim();
      const target = text && selectedBlocks().length === 1 && cardTarget?.(text);
      if (target) { replaceSelection(chip(target)); return; }
      barLink = r.cloneRange();
      const input = h('input', 'rt-bar-in');
      input.placeholder = 'Web address (https://…)'; input.setAttribute('aria-label', 'Web address for the selected text');
      const done = ok => {
        const rr = barLink;
        barLink = null; bar.hidden = true;
        root.focus({ preventScroll: true });
        const s = sel(); s.removeAllRanges(); s.addRange(rr);
        let u = input.value.trim();
        if (!ok || !u) return;
        if (/^www\./i.test(u) || (!/^(https?:\/\/|mailto:)/i.test(u) && /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(u))) u = 'https://' + u;
        if (/^(https?:\/\/|mailto:)\S+$/i.test(u)) wrapLink(u);
      };
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); done(true); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); done(false); }
      });
      // Leaving the address for somewhere else leaves the notes too.
      input.addEventListener('blur', e => { if (!barLink || e.relatedTarget === root) return; barLink = null; bar.hidden = true; root.dispatchEvent(new FocusEvent('blur', { relatedTarget: e.relatedTarget })); });
      bar.replaceChildren(input);
      input.focus();
    }

    // ---- 2. a card's title pasted: an offer to make it a link (Tab) ----
    const offer = float('rt-offer');
    let offered = null;
    function pasteOffer(text, target) {
      checkpoint(); deleteRange();
      const r = range();
      if (!r) return;
      const tn = document.createTextNode(text);
      r.insertNode(tn);
      normalize(); caretBeside(tn, true); changed();
      offered = { tn, text, target };
      const b = h('button', 'rt-offer-b', 'Link to “' + target + '”', h('kbd', null, 'Tab'));
      b.type = 'button'; b.title = 'Make the pasted text a link to the card';
      b.addEventListener('click', acceptOffer);
      offer.replaceChildren(b);
      const c = caretRect(); showAt(offer, c.x, c.y + c.h + 4);
    }
    function acceptOffer() {
      const o = offered;
      offered = null; offer.hidden = true;
      if (!o || !o.tn.isConnected || o.tn.nodeValue !== o.text) return;
      checkpoint();
      const c = chip(o.target);
      o.tn.replaceWith(c);
      normalize(); caretBeside(c, true); changed();
    }
    const dropOffer = () => { if (offered) { offered = null; offer.hidden = true; } };

    // ---- 4. YTNH's slash menu: / typed at the start of a plain line lists what the line can become. Typing
    // filters it (by name or keyword: "todo" finds Checklist); ↑ ↓ choose, Enter or Tab puts it in, Esc closes.
    // It closes when nothing matches, on a leading or double space, or when the caret leaves the /word.
    const SLASH = [['h1', 'Heading 1', 'h1 title'], ['h2', 'Heading 2', 'h2 subtitle'], ['h3', 'Heading 3', 'h3'],
      ['ul', 'Bullet list', 'ul unordered'], ['ol', 'Numbered list', 'ol ordered number'], ['task', 'Checklist', 'todo task checkbox'],
      ['quote', 'Quote', 'blockquote'], ['hr', 'Divider', 'hr line rule separator'], ['link', 'Link to a card', 'reference [[ item'],
      ...(files ? [['image', 'Picture', 'image photo screenshot'], ['file', 'File', 'attach attachment upload document pdf'], ['local', 'Link to a file on this computer', 'local path disk computer']] : []),
      ['clear', 'Clear formatting', 'plain remove format unformat']];
    const slash = float('rt-slash');
    slash.setAttribute('role', 'listbox');
    slash.addEventListener('mousedown', e => e.preventDefault());
    let slashState = null;
    const textBefore = c => c.b.textContent.slice(0, c.off).replace(/[​﻿]/g, '');
    // typed: the / was just typed (only that opens the menu).
    function slashUpdate(typed = false) {
      const c = caret();
      if (!slashState) {
        if (!typed || !c || c.b.dataset.kind !== 'p' || textBefore(c) !== '/') return;
        slashState = { b: c.b, at: 0 };
      }
      const r = range();
      if (!c || c.b !== slashState.b || !r || !r.collapsed) return slashClose();
      const before = textBefore(c);
      if (!before.startsWith('/')) return slashClose();
      const q = before.slice(1);
      if (/\s\s|^\s/.test(q)) return slashClose();
      const t = q.toLowerCase();
      const items = SLASH.filter(([, label, words]) => !t || (label + ' ' + words).toLowerCase().split(/\s+/).some(w => w.startsWith(t)) || label.toLowerCase().includes(t));
      if (!items.length) return slashClose();
      slashState.items = items;
      slashState.at = Math.min(slashState.at, items.length - 1);
      slashDraw();
      // Under the caret, or above it when there is no room below.
      const p = caretRect();
      showAt(slash, p.x, p.y + p.h + 6);
      const hh = slash.offsetHeight;
      if (p.y + p.h + 6 + hh > innerHeight) showAt(slash, p.x, Math.max(8, p.y - hh - 6));
      slash.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    }
    function slashDraw() {
      slash.replaceChildren(...slashState.items.map(([, label], i) => {
        const el = h('button', 'rt-slash-item', h('span', null, label));
        el.type = 'button'; el.tabIndex = -1;
        el.setAttribute('role', 'option'); el.setAttribute('aria-selected', String(i === slashState.at));
        el.addEventListener('click', () => { slashState.at = i; slashPick(i); });
        return el;
      }));
    }
    function slashClose() { slashState = null; slash.hidden = true; slash.replaceChildren(); }
    function slashPick(i) {
      const st = slashState;
      slashClose();
      const k = st.items[i][0], c = caret();
      if (!c || c.b !== st.b) return;
      checkpoint();
      const b = c.b;
      placeAt(b, 0, c.off); range().deleteContents(); // the /word
      if (k === 'link') { fill(b); placeAt(b, 0); changed(); document.execCommand('insertText', false, '[['); return; }
      // Clear formatting: the marks on the rest of this line go (links stay).
      if (k === 'image' || k === 'file' || k === 'local') { fill(b); placeAt(b, 0); changed(); addMarkdown(() => files.pick(k)); return; }
      if (k === 'clear') { fill(b); const rr = document.createRange(); rr.selectNodeContents(b); getSelection().removeAllRanges(); getSelection().addRange(rr); command('clear'); placeAt(b, 0); return; }
      if (k === 'hr') {
        const hr = newBlock('hr');
        if (hasContent(b)) { b.before(hr); placeAt(b, 0); }
        else { b.replaceWith(hr); const nb = newBlock(); fill(nb); hr.after(nb); placeAt(nb, 0); }
        return changed();
      }
      if (k === 'quote') setKind(b, 'quote');
      else if (k[0] === 'h') setKind(b, 'h', { hl: +k[1] });
      else setKind(b, { ul: 'bullet', ol: 'number', task: 'task' }[k], { level: 0, num: '1.', checked: false });
      fill(b); placeAt(b, 0); changed();
    }

    // ---- 5. folding: a heading folds what is under it, a list item the items indented under it ----
    let foldList = [...folds];
    const foldItems = () => [...root.children].map(b => ({ kind: b.dataset.kind === 'p' && !hasContent(b) ? 'blank' : b.dataset.kind === 'image' ? 'p' : b.dataset.kind, level: +(b.dataset.level || 0), hl: +(b.dataset.hl || 0) }));
    const foldable = (items, i) => items[i] && items[i].kind !== 'blank' && items[i].kind !== 'p' && NT.foldEnd(items, i) > i + 1;
    function applyFolds() {
      const bs = [...root.children], items = foldItems(), hidden = new Set();
      bs.forEach((b, i) => {
        if (b.dataset.fold && !foldable(items, i)) delete b.dataset.fold;
        if (b.dataset.fold && !hidden.has(i)) for (let j = i + 1, end = NT.foldEnd(items, i); j < end; j++) hidden.add(j);
      });
      bs.forEach((b, i) => b.classList.toggle('rt-hidden', hidden.has(i)));
      const now = bs.map((b, i) => b.dataset.fold ? i : -1).filter(i => i >= 0);
      if (now.join() !== foldList.join()) { foldList = now; onFolds?.(now); }
    }
    function toggleFold(b) {
      if (!foldable(foldItems(), indexOf(b))) return;
      if (b.dataset.fold) delete b.dataset.fold; else b.dataset.fold = '1';
      applyFolds();
      const c = caret();
      if (c && c.b.classList.contains('rt-hidden')) placeAt(b, b.textContent.length);
      if (!gutter.hidden) gutterFor(b);
    }
    for (const i of foldList) root.children[i]?.setAttribute('data-fold', '1');
    applyFolds();

    // ---- 3. and 5. the gutter on hover: a chevron folds, ⋮⋮ drags the line (with the lines under it) ----
    // Steady on purpose: both buttons keep their place (a line that can't fold just shows no chevron), the
    // gutter is as tall as the line's first row and touches the text, and it follows the pointer by height
    // anywhere from the gutter to the text's right edge, so the gaps between lines and beside the text
    // don't hide it. It hides a moment after the pointer leaves that band.
    const gutter = float('rt-gutter'), dropLine = float('rt-dropline');
    const foldBtn = h('button', 'rt-fold'), grip = h('button', 'rt-grip', '⋮⋮');
    foldBtn.innerHTML = CHEVRON;
    foldBtn.type = grip.type = 'button';
    grip.title = 'Drag to move this line (and the lines under it)';
    gutter.append(grip, foldBtn);
    let gutterB = null, drag = null, hideTimer = 0;
    function gutterFor(b) {
      if (drag) return;
      clearTimeout(hideTimer);
      if (!b || b.parentNode !== root || b.classList.contains('rt-hidden')) { gutter.hidden = true; gutterB = null; return; }
      gutterB = b;
      const can = foldable(foldItems(), indexOf(b));
      foldBtn.classList.toggle('rt-none', !can);
      foldBtn.classList.toggle('is-folded', !!b.dataset.fold);
      foldBtn.setAttribute('aria-expanded', String(!b.dataset.fold));
      foldBtn.tabIndex = can ? 0 : -1;
      foldBtn.title = can ? (b.dataset.fold ? 'Show the lines under it' : 'Fold the lines under it') + ' (' + (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+') + '.)' : '';
      const box = b.getBoundingClientRect(), cs = getComputedStyle(b), lh = parseFloat(cs.lineHeight) || 20;
      gutter.style.height = PX(Math.max(20, lh));
      gutter.hidden = false; // measured once shown
      if (gutter.parentNode !== root.parentNode) root.parentNode?.append(gutter);
      showAt(gutter, root.getBoundingClientRect().left - gutter.offsetWidth, box.top + (parseFloat(cs.paddingTop) || 0));
    }
    const hideGutterSoon = () => { if (drag || gutter.hidden) return; clearTimeout(hideTimer); hideTimer = setTimeout(() => { if (!drag) { gutter.hidden = true; gutterB = null; } }, 250); };
    // The line at height y: the one it is on, or in a gap between lines the one below it.
    function lineAtY(y) {
      let last = null;
      for (const b of root.children) {
        if (b.classList.contains('rt-hidden')) continue;
        const r = b.getBoundingClientRect();
        if (y < r.bottom) return y >= r.top - 8 ? b : last ? null : b;
        last = b;
      }
      return null;
    }
    function trackGutter(e) {
      if (drag) return;
      if (!root.isConnected) return document.removeEventListener('pointermove', trackGutter);
      if (owns(e.target) && !gutter.contains(e.target)) return; // over the selection bar, a list, a preview
      const rr = root.getBoundingClientRect(), left = rr.left - (gutter.offsetWidth || 30) - 4;
      if (e.clientX < left || e.clientX > rr.right + 4 || e.clientY < rr.top - 4 || e.clientY > rr.bottom + 4) {
        hideGutterSoon(); document.removeEventListener('pointermove', trackGutter); return;
      }
      const b = lineAtY(e.clientY);
      if (!b) return hideGutterSoon();
      if (b !== gutterB || gutter.hidden) gutterFor(b); else clearTimeout(hideTimer);
    }
    root.addEventListener('pointerenter', () => document.addEventListener('pointermove', trackGutter));
    gutter.addEventListener('pointerenter', () => { clearTimeout(hideTimer); document.addEventListener('pointermove', trackGutter); });
    root.addEventListener('pointerleave', e => { if (!drag && !owns(e.relatedTarget)) { card.hidden = true; clearTimeout(pvTimer); pvChip = null; } });
    foldBtn.addEventListener('click', () => { if (gutterB && !foldBtn.classList.contains('rt-none')) toggleFold(gutterB); });
    grip.addEventListener('pointerdown', e => {
      const b = gutterB;
      if (!b) return;
      const i = indexOf(b), end = b.dataset.kind === 'p' || atom(b) ? i + 1 : Math.max(i + 1, NT.foldEnd(foldItems(), i));
      drag = { group: [...root.children].slice(i, end), to: null, after: false };
      for (const x of drag.group) x.classList.add('rt-dragging');
      bar.hidden = true;
      grip.setPointerCapture(e.pointerId);
    });
    grip.addEventListener('pointermove', e => {
      if (!drag) return;
      const vis = [...root.children].filter(x => !drag.group.includes(x) && !x.classList.contains('rt-hidden'));
      let to = null, after = false;
      for (const x of vis) { const r = x.getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { to = x; break; } }
      if (!to && vis.length) { to = vis[vis.length - 1]; after = true; }
      drag.to = to; drag.after = after;
      if (!to) return;
      const r = to.getBoundingClientRect();
      dropLine.style.width = PX(root.offsetWidth);
      showAt(dropLine, root.getBoundingClientRect().left, (after ? r.bottom : r.top) - 1);
    });
    const endDrag = move => {
      const d = drag;
      drag = null; dropLine.hidden = true; gutter.classList.remove('rt-dragging-g');
      if (!d) return;
      for (const x of d.group) x.classList.remove('rt-dragging');
      if (!move || !d.to) return;
      const last = d.group[d.group.length - 1];
      if (!d.after && d.to === last.nextElementSibling) return; // where it was
      checkpoint();
      let at = d.to;
      if (d.after) { while (at.nextElementSibling && at.nextElementSibling.classList.contains('rt-hidden') && !d.group.includes(at.nextElementSibling)) at = at.nextElementSibling; at.after(...d.group); }
      else at.before(...d.group);
      changed();
      gutterFor(d.group[0]);
    };
    grip.addEventListener('pointerup', () => endDrag(true));
    grip.addEventListener('pointercancel', () => endDrag(false));

    // ---- 6. hovering a chip shows the card ----
    const card = float('rt-preview');
    let pvTimer = 0, pvChip = null;
    root.addEventListener('pointerover', e => {
      const c = e.target.closest?.('.rt-chip');
      if (c === pvChip) return;
      clearTimeout(pvTimer); card.hidden = true; pvChip = c;
      if (!c || !preview) return;
      pvTimer = setTimeout(() => {
        if (!c.isConnected || pvChip !== c) return;
        const node = preview(c.dataset.md.slice(2, -2));
        if (!node) return;
        card.replaceChildren(node);
        const r = c.getBoundingClientRect(), p = root.parentNode.getBoundingClientRect();
        showAt(card, r.left, r.bottom + 4);
        showAt(card, Math.max(p.left, Math.min(r.left, p.right - card.offsetWidth)), r.bottom + 4); // inside the panel
      }, 450);
    });
    root.addEventListener('blur', e => { if (!owns(e.relatedTarget)) { hideFloats(); slashClose(); dropOffer(); dropImage?.(); } });
    root.addEventListener('pointerdown', () => { dropOffer(); }, true);

    // ---- 7. pictures and files (the app keeps them in the board's folder) ----
    // A picture is a block of its own: a click picks it (a bar above it: size, centre, caption, alt text, open,
    // remove; its corner drags its width), Backspace or Delete removes it, Enter goes on below it, a double-click
    // shows it large. Files pasted or dropped are kept by the app and linked here (Alt while dropping: a link to
    // the file where it is); a pasted path becomes a link to that file; ⌘/Ctrl+click opens a link.
    const imgBar = float('rt-imgbar');
    let imgOn = null;
    const imgOf = b => JSON.parse(b.dataset.image);
    function pickImage(b) {
      imgOn?.classList.remove('rt-img-on');
      imgOn = b; b.classList.add('rt-img-on');
      bar.hidden = true;
      root.focus({ preventScroll: true });
      sel().removeAllRanges();
      drawImgBar();
    }
    function dropImage() { imgOn?.classList.remove('rt-img-on'); imgOn = null; imgBar.hidden = true; }
    function setImage(b, patch) {
      checkpoint();
      drawImage(b, { ...imgOf(b), ...patch });
      changed();
      if (imgOn === b) { b.classList.add('rt-img-on'); drawImgBar(); }
    }
    function drawImgBar(ask = null) {
      const b = imgOn;
      if (!b) return;
      const im = imgOf(b);
      const btn = (label, tip, fn, on) => { const x = h('button', 'rt-bar-b' + (on ? ' on' : ''), label); x.type = 'button'; x.title = tip; x.addEventListener('pointerdown', e => e.preventDefault()); x.addEventListener('click', fn); return x; };
      if (ask) {
        const input = h('input', 'rt-bar-in'); input.value = ask.value; input.placeholder = ask.hint;
        input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); ask.done(input.value); root.focus({ preventScroll: true }); } else if (e.key === 'Escape') { e.preventDefault(); drawImgBar(); root.focus({ preventScroll: true }); } });
        imgBar.replaceChildren(h('span', 'rt-imgbar-l', ask.label), input);
        placeBar(); input.focus(); input.select(); return;
      }
      const size = (label, w) => btn(label, 'About ' + w + ' px wide', () => setImage(b, { width: w }), im.width === w);
      imgBar.replaceChildren(
        size('S', 160), size('M', 320), size('L', 480), btn('Full', 'As wide as it can be in the notes', () => setImage(b, { width: null }), !im.width),
        h('span', 'rt-imgbar-sep'),
        btn(im.align === 'center' ? 'Left' : 'Centre', im.align === 'center' ? 'Put it at the left' : 'Centre it', () => setImage(b, { align: im.align === 'center' ? 'left' : 'center' })),
        btn('Caption', im.caption != null ? 'Change the caption (empty: none)' : 'Add a caption under it', () => drawImgBar({ label: 'Caption', hint: 'Shown under the picture', value: im.caption || '', done: v => setImage(b, { caption: v.trim() ? v.trim() : null }) })),
        btn('Alt text', 'What the picture shows (found by search; read out by screen readers)', () => drawImgBar({ label: 'Alt text', hint: 'What the picture shows', value: im.alt || '', done: v => setImage(b, { alt: v.trim() }) })),
        h('span', 'rt-imgbar-sep'),
        btn('Open', 'Show it large (double-click)', () => files?.open('files/' + im.name, NT.imageLabel(im))),
        btn('Remove', 'Take it out of the notes (its file stays in the folder)', () => removeImage(b)));
      placeBar();
    }
    // Under the picture (where it doesn't hide it), as wide as the notes at most.
    function placeBar() {
      const b = imgOn; if (!b) return;
      const r = (b.querySelector('.rt-fig') || b).getBoundingClientRect();
      imgBar.style.maxWidth = Math.max(220, root.clientWidth) + 'px'; // wraps in a narrow panel
      showAt(imgBar, root.getBoundingClientRect().left, r.bottom + 6);
    }
    function removeImage(b) {
      checkpoint();
      const next = b.nextElementSibling, prev = b.previousElementSibling;
      dropImage();
      if (!next && !prev) { const nb = newBlock(); fill(nb); b.replaceWith(nb); placeAt(nb, 0); }
      else { b.remove(); if (next && !atom(next)) placeAt(next, 0); else if (prev && !atom(prev)) placeAt(prev, textLen(prev)); }
      changed();
    }
    function imgKeys(e) {
      if (!imgOn) return false;
      const b = imgOn;
      if (!b.isConnected) { dropImage(); return false; }
      if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); removeImage(b); return true; }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dropImage(); const n = b.nextElementSibling; if (n && !atom(n)) placeAt(n, 0); return true; }
      if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault(); dropImage();
        let n = b.nextElementSibling;
        if (!n || atom(n) || e.key === 'Enter') { checkpoint(); n = newBlock(); fill(n); b.after(n); changed(); }
        placeAt(n, 0); return true;
      }
      if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); dropImage(); const p = b.previousElementSibling; if (p && !atom(p)) placeAt(p, textLen(p)); return true; }
      if (e.metaKey || e.ctrlKey || e.altKey || e.key.length > 1) return false;
      e.preventDefault(); return true; // typing does nothing while a picture is picked
    }
    function startResize(b, e) {
      pickImage(b);
      const frame = b.querySelector('.rt-img-frame'), x0 = e.clientX, w0 = frame.getBoundingClientRect().width, max = root.clientWidth;
      const centred = imgOf(b).align === 'center';
      imgBar.hidden = true;
      const move = ev => { frame.style.width = Math.round(Math.max(60, Math.min(max, w0 + (ev.clientX - x0) * (centred ? 2 : 1)))) + 'px'; };
      const up = () => { removeEventListener('pointermove', move); removeEventListener('pointerup', up); const w = Math.round(frame.getBoundingClientRect().width); setImage(b, { width: w >= max - 2 ? null : w }); };
      addEventListener('pointermove', move); addEventListener('pointerup', up);
    }
    root.addEventListener('pointerdown', e => {
      const b = e.target.closest?.('.rt-b[data-kind=image]');
      if (!b || !root.contains(b)) {
        if (imgOn) dropImage();
        // ⌘/Ctrl+click on a link opens it (a file: from the board's folder or this computer).
        const a = e.target.closest?.('.rt-a');
        if (a && root.contains(a) && (/Mac|iPhone|iPad/.test(navigator.platform) ? e.metaKey : e.ctrlKey)) {
          e.preventDefault();
          const href = a.dataset.href;
          if (NT.isFileHref(href)) files?.open(href, a.textContent);
          else window.open(/^www\./i.test(href) ? 'https://' + href : href, '_blank', 'noopener');
        }
        return;
      }
      e.preventDefault();
      if (e.target.closest('.rt-img-size')) return startResize(b, e);
      pickImage(b);
    });
    // Right-click: a picture (YTNH's picture menu), a link to a file (the Files tab's menu), any other link.
    function copyText(t) { navigator.clipboard?.writeText(t).catch(() => {}); }
    // The editor takes the focus back before a menu action (the menu had it).
    const menuShow = (x, y, items) => menu.show(x, y, items.map(it => it?.action ? { ...it, action: () => { if (root.isConnected) root.focus({ preventScroll: true }); return it.action(); } } : it));
    root.addEventListener('contextmenu', e => {
      if (!menu) return;
      const b = e.target.closest?.('.rt-b[data-kind=image]'), a = b ? null : e.target.closest?.('.rt-a');
      if (!(b && root.contains(b)) && !(a && root.contains(a))) return;
      e.preventDefault(); e.stopPropagation();
      if (b) {
        pickImage(b);
        const im = imgOf(b), md = NT.imageSource(im), cap = im.caption != null;
        const ask = (label, hint, value, done) => () => { pickImage(b); drawImgBar({ label, hint, value, done }); };
        menuShow(e.clientX, e.clientY, [
          { label: 'Align left', disabled: im.align !== 'center', action: () => setImage(b, { align: 'left' }) },
          { label: 'Align center', disabled: im.align === 'center', action: () => setImage(b, { align: 'center' }) },
          { label: cap ? 'Edit caption' : 'Add caption', action: ask('Caption', 'Shown under the picture', im.caption || '', v => setImage(b, { caption: v.trim() || null })) },
          ...(cap ? [{ label: 'Remove caption', action: () => setImage(b, { caption: null }) }] : []),
          { label: 'Edit alt text', action: ask('Alt text', 'What the picture shows', im.alt || '', v => setImage(b, { alt: v.trim() })) },
          { label: 'Replace image…', disabled: !files, action: async () => { const got = await files.pick('image'); const nx = got && NT.imageLine(got.split('\n')[0]); if (nx && b.isConnected) setImage(b, { name: nx.name }); } },
          '-',
          { label: 'Copy', action: () => copyText(md) },
          { label: 'Cut', action: () => { copyText(md); removeImage(b); } },
          '-',
          { label: 'Open original', action: () => files?.open('files/' + im.name, NT.imageLabel(im)) },
          ...(menu.image?.(im) || []),
          '-',
          { label: 'Remove from note', action: () => removeImage(b) }]);
        return;
      }
      const href = a.dataset.href, label = a.textContent;
      const editLink = { label: 'Edit link…', action: async () => {
        const got = await menu.askLink?.({ label, href });
        if (!got || !a.isConnected) return;
        checkpoint();
        a.replaceWith(...inlineNodes('[' + got.label.replace(/[\[\]]/g, '\\$&') + '](' + got.href + ')'));
        changed();
      } };
      const own = NT.isFileHref(href) ? menu.file?.(href, label, editLink) : null;
      menuShow(e.clientX, e.clientY, own || [
        { label: 'Open link', action: () => window.open(/^www\./i.test(href) ? 'https://' + href : href, '_blank', 'noopener') },
        { label: 'Copy link address', action: () => copyText(href) },
        '-', editLink]);
    });
    root.addEventListener('dblclick', e => { const b = e.target.closest?.('.rt-b[data-kind=image]'); if (b && root.contains(b)) { const im = imgOf(b); files?.open('files/' + im.name, NT.imageLabel(im)); } });
    // Pasted or dropped files: kept by the app, then linked at the caret (pictures on lines of their own).
    async function addMarkdown(get) {
      const keep = range()?.cloneRange();
      let md = await get();
      if (!md || !root.isConnected) return;
      root.focus({ preventScroll: true });
      if (keep && root.contains(keep.startContainer)) { const s = sel(); s.removeAllRanges(); s.addRange(keep); }
      insertMarkdown(spaced(md));
    }
    // A link put in after a word gets a space before it.
    function spaced(md) {
      const c = caret();
      return c && !md.includes('\n') && NT.parse(md)[0].kind === 'p' && /\S$/.test(c.b.textContent.slice(0, c.off).replace(/[\u200b\ufeff]/g, '')) ? ' ' + md : md;
    }
    root.addEventListener('dragover', e => { if (files && e.dataTransfer?.types?.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = e.altKey ? 'link' : 'copy'; } });
    root.addEventListener('drop', e => {
      if (!files || !e.dataTransfer?.files?.length) return;
      e.preventDefault();
      const r = document.caretRangeFromPoint?.(e.clientX, e.clientY);
      if (r && root.contains(r.startContainer)) { root.focus({ preventScroll: true }); const s = sel(); s.removeAllRanges(); s.addRange(r); }
      if (e.altKey && files.link) { const hs = [...e.dataTransfer.items].filter(i => i.kind === 'file').map(i => i.getAsFileSystemHandle?.()); addMarkdown(async () => files.link((await Promise.all(hs)).filter(Boolean))); return; }
      const list = [...e.dataTransfer.files];
      addMarkdown(() => files.save(list));
    });

    redecorate();
    return {
      el: root, rich: true, owns,
      // Untouched notes give back exactly the text they were opened with.
      get value() { return dirty ? serialize(root) : original; },
      set value(t) { render(root, t); dirty = true; redecorate(); },
      focus(at) {
        root.focus({ preventScroll: true });
        if (at && document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(at.x, at.y); if (r && root.contains(r.startContainer)) { const s = sel(); s.removeAllRanges(); s.addRange(r); return; } }
        const last = root.lastElementChild; if (last) placeAt(last, last.textContent.length);
      },
      command,
      // The outline (☰): line i comes into view with the caret at its end; folds that hide it open.
      reveal(i) {
        const bs = [...root.children], b = bs[i]; if (!b) return;
        const items = foldItems();
        bs.forEach((x, j) => { if (x.dataset.fold && j < i && NT.foldEnd(items, j) > i) delete x.dataset.fold; });
        applyFolds();
        root.focus({ preventScroll: true });
        placeAt(b, b.textContent.replace(/\u200b/g, '').length);
        b.scrollIntoView({ block: 'start' });
        b.classList.remove('md-flash'); void b.offsetWidth; b.classList.add('md-flash');
        setTimeout(() => b.classList.remove('md-flash'), 1700);
      },
      // The line of the text the caret is on (each block is one line).
      caretLine() { const c = caret(); return c ? [...root.children].indexOf(c.b) : imgOn ? [...root.children].indexOf(imgOn) : -1; },
      // Markdown from the app (a picture or file picked from the Aa menu) at the caret.
      insert: get => addMarkdown(typeof get === 'function' ? get : async () => get),
      lineState, replaceInLine, caretRect, redecorate
    };
  }

  return { create, render, serialize, htmlToMarkdown, emit, esc, CHEVRON };
})();

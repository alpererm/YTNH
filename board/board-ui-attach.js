"use strict";
// Pictures and files of notes (board-ui-attach.js): kept in a folder next to the board file, "<name> files"
// (Liquin.board.json → "Liquin files"), so the board file stays small and everyone with the OneDrive folder
// has them too. Notes point to them as YTNH does: a picture is a line ![alt](files/<name>) (or <figure> with a
// width, centring and caption), a file a link [name](files/<name>). A file elsewhere on this computer is a
// link [name](local:<id>/<name>): this browser remembers which file it is. Pasted paths become file:/// links.
// Declarations only; shares the app's scope (doc, S, change, toast…).

const fileUrls = new Map(); // folder file name → object URL (this session)
const encName = n => encodeURIComponent(n).replace(/[()!*']/g, ch => '%' + ch.charCodeAt(0).toString(16).toUpperCase());
const decName = n => { try { return decodeURIComponent(n); } catch { return n; } };
const filesFolderName = () => doc.filesFolder || (String(S.fileName || 'Board').replace(/(\.board)?\.json$/i, '').trim() || 'Board') + ' files';
// In a change(): the folder's name is written into the board the first time, so "Save as" keeps using it.
const keepFolderName = d => { if (!d.filesFolder) d.filesFolder = filesFolderName(); };
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i;
const TAB_EXT = /\.(pdf|txt|csv|json|md|html?|xml|mp4|webm|mp3|wav)$/i;

// Why pictures and files can't be added here (or null when they can).
function filesUnavailable() {
  if (filesTestDir) return null;
  if (!window.showDirectoryPicker || !S.canWrite) return 'This browser can’t keep pictures and files next to the board file. Use Chrome or Edge.';
  if (!S.hasFile) return 'Pictures and files are kept in a folder next to the board file. Save the board to a file first (≡ → Save as…).';
  return null;
}
let filesTestDir = null; // the UI tests' folder (the browser's private storage)
// The browser's private storage where it can be had (not for a page opened from disk): else a folder in memory.
async function useTestFolder() {
  try { filesTestDir = await navigator.storage.getDirectory(); } catch { filesTestDir = memoryFolder('test'); }
  S.testDir = filesTestDir;
  return true;
}
function memoryFolder(name) {
  const kids = new Map();
  const fileH = (fname, blob = new Blob([])) => {
    const fh = { kind: 'file', name: fname, blob,
      async getFile() { return new File([fh.blob], fname, { type: fh.blob.type, lastModified: Date.now() }); },
      async createWritable() { const parts = []; return { async write(x) { parts.push(x); }, async close() { fh.blob = new Blob(parts); } }; } };
    return fh;
  };
  const dir = { kind: 'directory', name,
    async getDirectoryHandle(n, o = {}) { let d = kids.get(n); if (!d && o.create) kids.set(n, d = memoryFolder(n)); if (!d || d.kind !== 'directory') throw new DOMException('Not found', 'NotFoundError'); return d; },
    async getFileHandle(n, o = {}) { let f = kids.get(n); if (!f && o.create) kids.set(n, f = fileH(n)); if (!f || f.kind !== 'file') throw new DOMException('Not found', 'NotFoundError'); return f; },
    async removeEntry(n) { if (!kids.delete(n)) throw new DOMException('Not found', 'NotFoundError'); },
    async *entries() { yield* [...kids.entries()]; },
    async resolve(h) { for (const [n, k] of kids) if (k === h) return [n]; return null; },
    async queryPermission() { return 'granted'; }, async requestPermission() { return 'granted'; } };
  return dir;
}

// The "<name> files" folder; ask: may ask the browser (or show the folder picker once): only from a click.
async function filesDir(ask = false) {
  if (ask) {
    const why = filesUnavailable();
    if (why) { alertBox('Pictures and files', why); return null; }
    // The browser asks (or shows its folder picker) only right after a click: without one (a drop, after a
    // file picker), the app asks first.
    if (navigator.userActivation && !navigator.userActivation.isActive && await S.boardDirState() !== 'ok') {
      const first = await S.boardDirState() === 'pick';
      const ok = await choose(first ? 'Where is the board file?' : 'Allow the board’s folder',
        first ? 'Pictures and files are kept in a folder “' + filesFolderName() + '” next to “' + S.fileName + '”. Show the app the folder the board file is in, once.'
          : 'The browser asks again (after it was restarted) before the app may use the folder of “' + S.fileName + '”.', [first ? 'Choose the folder…' : 'Allow…']);
      if (!ok) return null;
    }
  }
  let d;
  try { d = await S.boardDir(ask); } catch (e) { alertBox('That folder can’t be used', e.message); return null; }
  if (!d) return null;
  try { return await d.getDirectoryHandle(filesFolderName(), { create: ask }); } catch { return null; }
}
async function folderFile(name, ask = false) {
  const d = await filesDir(ask);
  if (!d) return null;
  try { return await (await d.getFileHandle(name)).getFile(); } catch { return null; }
}
async function fileUrl(name, ask = false) {
  if (fileUrls.has(name)) return fileUrls.get(name);
  const f = await folderFile(name, ask);
  if (!f) return null;
  const url = URL.createObjectURL(f);
  fileUrls.set(name, url);
  return url;
}
async function writeFolderFile(d, name, blob) {
  const fh = await d.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(blob); await w.close();
}
async function hashOf(blob) {
  const buf = await blob.arrayBuffer();
  if (crypto.subtle) return [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 20);
  let h = 2166136261; for (const b of new Uint8Array(buf)) { h ^= b; h = Math.imul(h, 16777619) >>> 0; } return h.toString(16) + buf.byteLength.toString(16);
}
// A picture as it is kept: at most 1600 px on its longest side; small ones (and GIF, SVG) unchanged.
async function shrinkImage(file) {
  if (/svg|gif/i.test(file.type) || file.size < 400 * 1024) return { blob: file, ext: (IMAGE_EXT.exec(file.name || '')?.[1] || file.type.split('/')[1] || 'png').toLowerCase().replace('jpeg', 'jpg') };
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(Error('This file is not a picture the browser can read.')); i.src = url; });
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    if (scale === 1 && file.size < 1.5 * 1024 * 1024) return { blob: file, ext: (file.type.split('/')[1] || 'png').replace('jpeg', 'jpg') };
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/webp', 0.9));
    return blob?.type === 'image/webp' ? { blob, ext: 'webp' } : { blob: await new Promise(ok => c.toBlob(ok, 'image/png')), ext: 'png' };
  } finally { URL.revokeObjectURL(url); }
}
// Saves pictures into the folder (each once: its name comes from its content). → [{ name, alt }] (null: not possible)
async function savePictures(files) {
  const d = await filesDir(true);
  if (!d) return null;
  const out = [];
  for (const file of files) {
    try {
      const { blob, ext } = await shrinkImage(file);
      const name = (await hashOf(blob)) + '.' + ext;
      try { await d.getFileHandle(name); } catch { await writeFolderFile(d, name, blob); }
      const base = String(file.name || '').replace(/\.[^.]+$/, '');
      out.push({ name, alt: /^(image|screenshot|clipboard)?$/i.test(base) ? '' : base });
    } catch (e) { toast('“' + (file.name || 'Picture') + '” could not be added: ' + e.message); }
  }
  return out;
}
// Saves files into the folder under their own names ("Spec.pdf"; another file of that name: "Spec (2).pdf";
// the same file again is not copied twice). → [{ href, label }] (null: not possible)
async function saveFiles(files, d = null) {
  d = d || await filesDir(true);
  if (!d) return null;
  const out = [];
  for (const file of files) {
    try {
      const clean = String(file.name || 'File').replace(/[\\/:*?"<>|]/g, '_').trim() || 'File';
      const dot = clean.lastIndexOf('.'), stem = dot > 0 ? clean.slice(0, dot) : clean, ext = dot > 0 ? clean.slice(dot) : '';
      const mine = await hashOf(file);
      let name = clean;
      for (let n = 2; ; n++) {
        let there = null;
        try { there = await (await d.getFileHandle(name)).getFile(); } catch { /* free */ }
        if (!there) { await writeFolderFile(d, name, file); break; }
        if (there.size === file.size && await hashOf(there) === mine) break; // the same file
        name = stem + ' (' + n + ')' + ext;
      }
      out.push({ href: 'files/' + encName(name), label: clean });
    } catch (e) { toast('“' + (file.name || 'File') + '” could not be added: ' + e.message); }
  }
  return out;
}
// Files elsewhere on this computer: links this browser remembers. → [{ href, label }]
async function pickLocalFiles() {
  if (!window.showOpenFilePicker) { alertBox('Links to files', 'This browser can’t link to files on the computer. Use Chrome or Edge.'); return []; }
  let hs;
  try { hs = await window.showOpenFilePicker({ multiple: true, id: 'board-local' }); } catch (e) { if (e.name !== 'AbortError') toast(e.message); return []; }
  const out = [];
  for (const h of hs) { const id = Math.random().toString(36).slice(2, 10); await S.setLocalHandle(id, h); out.push({ href: 'local:' + id + '/' + encName(h.name), label: h.name }); }
  return out;
}
const pickFromDisk = (accept = '') => new Promise(ok => {
  const input = Object.assign(document.createElement('input'), { type: 'file', multiple: true, accept });
  input.onchange = () => ok([...input.files]);
  input.addEventListener('cancel', () => ok([]));
  input.click();
});
// A pasted path (C:\…\Report.docx, "C:\…", /Users/…, file:///…): a file:/// link. YTNH's rule.
function pastedPath(value) {
  let p = String(value || '').trim();
  if (p.startsWith('"') && p.endsWith('"')) p = p.slice(1, -1);
  if (!p || /[\u0000-\u001f]/.test(p) || /\n/.test(p)) return null;
  if (/^[a-z]:[\\/]/i.test(p)) { p = p.replace(/\\/g, '/'); return { href: 'file:///' + p.slice(0, 2) + '/' + p.slice(3).split('/').map(encName).join('/'), label: p.split('/').pop() }; }
  if (/^\\\\[^\\]+\\/.test(p)) { const parts = p.slice(2).split('\\'); return { href: 'file://' + parts[0] + '/' + parts.slice(1).map(encName).join('/'), label: parts.pop() }; }
  if (/^file:\/\//i.test(p)) { try { const u = new URL(p); return { href: u.href.replace(/[()]/g, ch => ch === '(' ? '%28' : '%29'), label: NT.fileNameOf(u.href) }; } catch { return null; } }
  if (/^\/(Users|home|Volumes)\//.test(p)) return { href: 'file://' + p.split('/').map(encName).join('/'), label: p.split('/').pop() };
  return null;
}

// Opens a picture or file: a picture large over the board; PDF, text and video in a new tab; others are
// downloaded (the browser then opens them in Word, Excel…).
async function openFileHref(href, label = '') {
  const tab = TAB_EXT.test(NT.fileNameOf(href)) ? window.open('', '_blank') : null; // opened now, while the click counts
  try {
    let file = null;
    if (href.startsWith('files/')) {
      file = await folderFile(decName(href.slice(6)), true);
      if (!file) throw Error('“' + NT.fileNameOf(href) + '” is not in the folder “' + filesFolderName() + '” next to the board file.');
    } else if (href.startsWith('local:')) {
      const id = href.slice(6).split('/')[0];
      let h = await S.localHandle(id);
      if (!h) {
        tab?.close();
        const pick = await choose('Find “' + NT.fileNameOf(href) + '”', 'This link was made on another computer (or in another browser), which knows where the file is. Show this computer where it is, once.', ['Find it…']);
        if (!pick) return;
        try { [h] = await window.showOpenFilePicker({ id: 'board-local' }); } catch { return; }
        await S.setLocalHandle(id, h);
        return openFileHref(href, label);
      }
      if (await h.queryPermission({ mode: 'read' }) !== 'granted' && await h.requestPermission({ mode: 'read' }) !== 'granted') throw Error('The browser was not allowed to open it.');
      file = await h.getFile();
    } else if (/^file:/i.test(href)) {
      if (tab) tab.location = href; else window.open(href, '_blank');
      if (location.protocol !== 'file:') toast('The browser may block links to files on the computer here. Open the app from its file (index.html), or copy the file into the board’s folder.');
      return;
    }
    const url = URL.createObjectURL(file);
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
    if (IMAGE_EXT.test(file.name) && !tab) return showImage(url, label || file.name);
    if (tab) { tab.location = url; return; }
    const a = h('a', { href: url, download: file.name }); document.body.append(a); a.click(); a.remove();
    toast('“' + file.name + '” is downloaded: open it from the browser’s downloads.');
  } catch (e) { tab?.close(); alertBox('Could not open it', e.message); }
}
// A local file copied into the board's folder, so others can open it too. → the new href (null: not done)
async function copyIntoFolder(href) {
  const id = href.slice(6).split('/')[0], hd = await S.localHandle(id);
  if (!hd) { toast('This computer doesn’t know where that file is: open it once to find it.'); return null; }
  if (await hd.queryPermission({ mode: 'read' }) !== 'granted' && await hd.requestPermission({ mode: 'read' }) !== 'granted') return null;
  const [made] = (await saveFiles([await hd.getFile()])) || [];
  return made?.href || null;
}
// A picture of the folder, for notes: shown when read; a placeholder when the folder can't be read (with Allow
// when the browser needs a click to let the app read it again).
function folderImage(name, alt, cls = '') {
  const img = h('img', { class: 'nf-img ' + cls, alt: alt || '', draggable: false });
  const wrap = h('span', { class: 'nf-img-wrap loading' }, img);
  const cached = fileUrls.get(name);
  if (cached) { img.src = cached; wrap.classList.remove('loading'); return wrap; }
  (async () => {
    const url = await fileUrl(name);
    if (url) { img.src = url; wrap.classList.remove('loading'); return; }
    const state = await S.boardDirState();
    wrap.classList.remove('loading'); wrap.classList.add('missing');
    wrap.replaceChildren(h('span', { class: 'nf-missing' }, '🖼 ' + (alt || 'Picture') + ' · ',
      state === 'ask' || state === 'pick'
        ? h('button', { type: 'button', class: 'link small', onclick: async e => { e.stopPropagation(); if (await filesDir(true)) renderPane(); } }, state === 'ask' ? 'Allow the app to show pictures' : 'Choose the board’s folder…')
        : h('span', { class: 'muted' }, state === 'none' ? 'kept next to the board file' : 'not in “' + filesFolderName() + '”')));
  })();
  return wrap;
}

// What the notes editor (and the Aa menu) uses: save(list) and pick(kind) give the Markdown to insert;
// link(handles): links to files where they are; path(text): a pasted path; open(href, label).
const fileLinkMd = f => '[' + String(f.label).replace(/[\[\]]/g, '\\$&') + '](' + f.href + ')';
function notesFileOps() {
  const ops = {
    async save(list) {
      const pics = list.filter(f => /^image\//.test(f.type) || IMAGE_EXT.test(f.name)), others = list.filter(f => !pics.includes(f));
      const lines = [];
      if (pics.length) {
        const made = await savePictures(pics);
        if (!made) return null;
        lines.push(...made.map(m => NT.imageSource({ name: m.name, alt: m.alt, width: null, align: 'left', caption: null })));
      }
      if (others.length) {
        const made = await saveFiles(others);
        if (!made) return null;
        if (made.length) lines.push(made.map(fileLinkMd).join(' · '));
      }
      if (lines.length && !doc.filesFolder) change(keepFolderName, { pane: false });
      return lines.join('\n') || null;
    },
    async pick(kind) {
      if (kind === 'local') return (await pickLocalFiles()).map(fileLinkMd).join(' · ') || null;
      if (!(await filesDir(true))) return null; // the folder first (the browser asks only after a click)
      const list = await pickFromDisk(kind === 'image' ? 'image/*' : '');
      return list.length ? ops.save(list) : null;
    },
    async link(handles) {
      const out = [];
      for (const fh of handles) { if (fh.kind !== 'file') continue; const id = Math.random().toString(36).slice(2, 10); await S.setLocalHandle(id, fh); out.push({ href: 'local:' + id + '/' + encName(fh.name), label: fh.name }); }
      return out.map(fileLinkMd).join(' · ') || null;
    },
    path: pastedPath,
    open: openFileHref
  };
  return ops;
}

// ---------- the Files tab: the pictures and files of the selected card (or, with none selected, the board) ----------
// As YTNH's Files pane: one card per picture or file, in the order the notes have them (then those added to the
// list without being in the notes), each with a chevron that folds it (remembered on this computer), its Date
// (the day it was added unless you set one) and the board file's fields. Empty fields and "+ Add field" show only
// on the card last clicked. A click on a name shows it in the notes, a double-click opens it; right-click (or ⋯,
// the Menu key) has the rest, the same menu as a file's link in the notes. Files dropped on the tab (or "Add
// files…") are kept next to the board file; Alt while dropping links them where they are.
const ownerIn = (d, id) => id ? M.card(d, id) : d;
const notesOf = (d, id) => (id ? M.card(d, id)?.notes : d.notes) || '';
const fileKind = href => href.startsWith('files/') ? (IMAGE_EXT.test(NT.fileNameOf(href)) ? 'image' : 'stored') : 'link';
// Every picture and file of owner `id` (text: its notes, or what the editor has now): { key, kind, href, label, line }.
function fileEntriesOf(id, text = notesOf(doc, id)) {
  const o = ownerIn(doc, id);
  if (!o) return [];
  const inNotes = NT.fileEntries(text);
  const listed = (o.files || []).filter(f => !inNotes.some(e => e.href === f.href)).map(f => ({ key: f.href, kind: IMAGE_EXT.test(NT.fileNameOf(f.href)) ? 'image' : 'file', href: f.href, label: f.label, line: -1 }));
  const info = o.fileInfo || {};
  return [...inNotes, ...listed].map(e => ({ ...e, name: info[e.key]?.name || e.label }));
}
const fileRows = card => fileEntriesOf(card?.id || null);
const fileCount = card => fileRows(card).filter(e => (ownerIn(doc, card?.id || null)?.fileInfo || {})[e.key]?.hidden !== 'true').length;
// The date a picture or file was first seen in `o`'s notes (before → after).
const stampNoteFiles = (o, was, now) => M.stampFiles(o, NT.fileEntries(was).map(e => e.key), NT.fileEntries(now).map(e => e.key));
const FILE_ICON = {
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 18 5-5 3 3 4-6 5 7"/>',
  stored: '<path d="M16 6.5v9a4 4 0 0 1-8 0V5.5a2.5 2.5 0 0 1 5 0V15a1 1 0 0 1-2 0V7"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'
};
const fileIcon = kind => h('span', { class: 'file-ic', innerHTML: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + FILE_ICON[kind] + '</svg>' });
const pad2 = n => String(n).padStart(2, '0');
// The date shown: one you set, otherwise the day it was added.
function fileDate(info) {
  if (info?.date) return info.date;
  const t = Date.parse(info?.added || '');
  if (!Number.isFinite(t)) return '';
  const d = new Date(t);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}
// Folded cards, per card (or the board), on this computer.
const FOLD_KEY = 'board.filesFolded';
const readFolds = () => { try { return JSON.parse(localStorage.getItem(FOLD_KEY) || '{}') || {}; } catch { return {}; } };
const foldsOf = id => readFolds()[id || '_board'] || [];
function setFolds(id, keys) { const all = readFolds(); if (keys.length) all[id || '_board'] = keys; else delete all[id || '_board']; try { localStorage.setItem(FOLD_KEY, JSON.stringify(all)); } catch { /* private mode */ } }
let filesCurrent = null; // the card last clicked (its empty fields and "+ Add field" show)

// A change to one file's details (no redraw of the pane: a field may be being typed in).
function setFileInfo(id, key, fn, { pane = false } = {}) {
  change(d => {
    const o = ownerIn(d, id);
    if (!o) return;
    o.fileInfo ??= {};
    const info = o.fileInfo[key] ??= {};
    fn(info);
    if (info.extra && !Object.keys(info.extra).length) delete info.extra;
    if (!Object.keys(info).length) delete o.fileInfo[key];
    if (!Object.keys(o.fileInfo).length) delete o.fileInfo;
  }, { pane });
}
// The notes of owner `id` in the model (the editor passes its own text instead).
const modelText = id => ({
  get: () => notesOf(doc, id),
  set: t => change(d => { const o = ownerIn(d, id); if (!o) return; const was = notesOf(d, id); if (id) o.notes = t; else if (t.trim()) d.notes = t; else delete d.notes; stampNoteFiles(o, was, t); })
});
const reEsc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const linkText = t => String(t).replace(/[\r\n]+/g, ' ').replace(/[\\\[\]]/g, '\\$&');
// Each line of the notes, with entry e's link (or picture line) changed by fn(line) → line (null: taken out).
function mapFileLines(text, e, fn) {
  const out = [];
  for (const line of text.split('\n')) {
    const im = NT.imageLine(line);
    const mine = im ? 'files/' + im.name === e.href : line.includes(e.href);
    const next = mine ? fn(line, im) : line;
    if (next !== null) out.push(next);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n');
}
const linkRe = e => new RegExp('(!?)\\[((?:\\\\.|[^\\]\\\\])*)\\]\\(<?' + reEsc(e.href) + '>?\\)|(?<![(\\[<])' + reEsc(e.href) + '(?![^\\s)\\]>])', 'g');

// The same commands on a Files card and on the file's link or picture in the notes (as in YTNH).
function fileActions(id, e, { inEditor = false, editLink = null, text = modelText(id) } = {}) {
  const o = ownerIn(doc, id), info = o?.fileInfo?.[e.key] || {}, hidden = info.hidden === 'true', listed = e.line < 0, stored = e.href.startsWith('files/');
  const name = info.name || e.label;
  return [
    inEditor ? { label: 'Show in Files pane', action: () => showFileInPane(id, e) } : { label: 'Show in note', disabled: listed, action: () => showInNotes(e.line) },
    { label: 'Open', action: () => openFileHref(e.href, name) },
    ...(e.href.startsWith('file:') ? [{ label: 'Copy path', action: () => { navigator.clipboard?.writeText(filePath(e.href)).catch(() => {}); toast('Copied the path.'); } }] : []),
    ...(e.href.startsWith('local:') && !readOnly ? [{ label: 'Copy into the board’s folder', action: async () => { const nh = await copyIntoFolder(e.href); if (nh) relink(id, e.href, nh, inEditor ? text : null); } }] : []),
    '-',
    ...(editLink && !readOnly ? [editLink] : []),
    ...(readOnly ? [] : [
      { label: 'Rename…', action: () => renameFile(id, e, text, inEditor) },
      ...(listed ? [] : [hidden ? { label: 'Show in Files list', action: () => setHidden(id, [e.key], false) } : { label: 'Remove from Files list', action: () => setHidden(id, [e.key], true) }]),
      '-',
      { label: listed ? 'Remove…' : stored ? 'Delete…' : 'Remove link…', danger: true, action: () => deleteFile(id, e, text, inEditor) }])
  ];
}
function filePath(href) { try { const u = new URL(href); const p = decodeURIComponent(u.pathname); return /^\/[A-Za-z]:\//.test(p) ? p.slice(1).replace(/\//g, '\\') : (u.host ? '\\\\' + u.host + p.replace(/\//g, '\\') : p); } catch { return href; } }
function setHidden(id, keys, on) {
  for (const k of keys) setFileInfo(id, k, info => { if (on) info.hidden = 'true'; else delete info.hidden; });
  if (on && keys.includes(filesCurrent)) filesCurrent = null;
  renderPane();
  if (on) toast('Removed from the Files list; it stays in the notes.');
}
async function renameFile(id, e, text, inEditor) {
  const o = ownerIn(doc, id), cur = o?.fileInfo?.[e.key]?.name || e.label;
  const next = String(await ask('Rename', cur) || '').replace(/[\r\n]+/g, ' ').trim();
  if (!next || next === cur) return;
  if (e.line < 0) { change(d => { const x = ownerIn(d, id); x.files = (x.files || []).map(f => f.href === e.href ? { ...f, label: next } : f); }); return; }
  let inNote = true;
  if (e.href.startsWith('files/')) {
    const pick = await choose('Rename “' + cur + '”?', 'It is renamed to “' + next + '” in the Files list. Change the name shown in the notes too?', ['Rename in Notes Too', 'Only in the Files List']);
    if (!pick) return;
    inNote = pick === 'Rename in Notes Too';
    setFileInfo(id, e.key, info => { info.name = next; }, { pane: !inEditor && !inNote });
  }
  if (inNote) text.set(mapFileLines(text.get(), e, (line, im) => im ? NT.imageSource({ ...im, alt: next, caption: im.caption != null && im.caption === cur ? next : im.caption })
    : line.replace(linkRe(e), (whole, bang = '') => (bang || '') + '[' + linkText(next) + '](' + e.href + ')')));
  toast(inNote ? 'Renamed' : 'Renamed in the Files list; the notes are unchanged');
}
async function deleteFile(id, e, text, inEditor) {
  const stored = e.href.startsWith('files/'), name = ownerIn(doc, id)?.fileInfo?.[e.key]?.name || e.label;
  if (e.line < 0) {
    if (await choose('Remove “' + name + '” from the Files list?', stored ? 'Its file stays in the board’s folder (Settings → Files → Unused files… tidies it away). Undo brings it back.' : 'The file itself is not touched. Undo brings it back.', ['Remove']) !== 'Remove') return;
    change(d => { const o = ownerIn(d, id); o.files = (o.files || []).filter(f => f.href !== e.href); if (!o.files.length) delete o.files; if (o.fileInfo) { delete o.fileInfo[e.key]; if (!Object.keys(o.fileInfo).length) delete o.fileInfo; } });
    return;
  }
  const pick = await choose(stored ? 'Delete “' + name + '”?' : 'Remove the link to “' + name + '”?',
    stored ? 'Delete it from these notes? Its file stays in the board’s folder until Settings → Files → Unused files… tidies it away, and Undo brings it back. Or only take it off the Files list and keep it in the notes.'
      : 'Remove the link from these notes? The file itself is not touched. Or only take it off the Files list and keep the link.',
    ['Only Remove from Files List', stored ? 'Delete from Notes' : 'Remove Link']);
  if (!pick) return;
  if (pick === 'Only Remove from Files List') return setHidden(id, [e.key], true);
  const re = linkRe(e);
  text.set(mapFileLines(text.get(), e, (line, im) => im ? null : line.replace(re, '').replace(/[ \t]{2,}/g, ' ').replace(/[ \t]+$/, '')));
  setFileInfo(id, e.key, info => { for (const k of Object.keys(info)) delete info[k]; }, { pane: !inEditor });
  toast(stored ? 'Deleted from the notes' : 'Link removed');
}
// The Files tab with this file's card picked and in view.
function showFileInPane(id, e) {
  if (document.querySelector('.focus-ed')) closeFocusNotes();
  if (ownerIn(doc, id)?.fileInfo?.[e.key]?.hidden === 'true') setFileInfo(id, e.key, info => { delete info.hidden; });
  filesCurrent = e.key;
  setPaneTab('files');
  const card = $('paneBody').querySelector('.file-card[data-key="' + CSS.escape(e.key) + '"]');
  if (card) { card.scrollIntoView({ block: 'nearest' }); flash(card); }
}
function flash(el) { el.classList.remove('md-flash'); void el.offsetWidth; el.classList.add('md-flash'); setTimeout(() => el.classList.remove('md-flash'), 1600); }
// A file's link or picture in the notes (the editor's or the read view's) → its entry, or null.
function noteFileEntry(id, href, text) { return fileEntriesOf(id, text).find(e => e.href === href) || null; }

function filesTab(sel) {
  if (sel.length > 1) return [h('section', { class: 'files-tab' }, h('p', { class: 'muted small' }, 'Select one card to see its pictures and files.'))];
  const card = sel[0] || null, id = card?.id || null, o = ownerIn(doc, id), cols = doc.fileColumns || [];
  const all = fileEntriesOf(id), hidden = all.filter(e => o?.fileInfo?.[e.key]?.hidden === 'true'), rows = all.filter(e => !hidden.includes(e));
  const folds = foldsOf(id);
  const showHidden = hidden.length ? h('button', { type: 'button', class: 'link small files-show-hidden', onclick: () => setHidden(id, hidden.map(e => e.key), false) }, 'Show ' + hidden.length + ' hidden') : null;
  const barBtn = (label, path, keys) => h('button', { type: 'button', class: 'ib files-bar-b', title: label, 'aria-label': label, onclick: () => { setFolds(id, keys); renderPane(); },
    innerHTML: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + path + '"/></svg>' });
  const bar = rows.length ? h('div', { class: 'files-bar' }, showHidden, h('span', { class: 'files-bar-gap' }),
    barBtn('Expand all', 'm7 6 5 5 5-5M7 13l5 5 5-5', []), barBtn('Collapse all', 'm7 11 5-5 5 5M7 18l5-5 5 5', rows.map(e => e.key))) : null;
  const cards = rows.map(e => fileCard(id, o, e, cols, folds.includes(e.key)));
  const state = h('p', { class: 'files-folder muted small' });
  (async () => {
    const st = await S.boardDirState();
    state.replaceChildren(st === 'none' ? (filesUnavailable() || '') : 'Kept in the folder “' + filesFolderName() + '” next to the board file.',
      st === 'pick' || st === 'ask' ? h('button', { type: 'button', class: 'link small', onclick: async () => { if (await filesDir(true)) renderPane(); } }, st === 'ask' ? ' Allow…' : ' Choose the board’s folder…') : '');
  })();
  const addToList = list => { if (!list?.length) return; change(d => {
    const x = ownerIn(d, id);
    if (!x) return;
    const before = (x.files || []).map(f => f.href);
    x.files = [...(x.files || []), ...list.filter(f => !before.includes(f.href))];
    M.stampFiles(x, before, x.files.map(f => f.href));
    keepFolderName(d);
  }); };
  const add = readOnly ? null : h('div', { class: 'files-add' },
    h('button', { type: 'button', onclick: async () => { if (!(await filesDir(true))) return; const list = await pickFromDisk(); if (list.length) addToList(await saveFiles(list)); } }, 'Add files…'),
    h('button', { type: 'button', class: 'link small', onclick: async () => addToList(await pickLocalFiles()) }, 'Link to a file on this computer…'));
  const sec = h('section', { class: 'files-tab' },
    h('div', { class: 'notes-for', title: card ? cardTitle(id) : 'The board’s own files' }, card ? (cardTitle(id) || 'Untitled').replace(/\s+/g, ' ') : 'Board files'),
    rows.length ? [bar, h('div', { class: 'file-cards' }, cards)] : [h('p', { class: 'files-empty muted' }, 'Pictures and files in ' + (card ? 'this card’s' : 'the board’s') + ' notes show here, and files you add or drop here.'), showHidden],
    add, state);
  if (!readOnly) {
    sec.addEventListener('dragover', ev => { if (ev.dataTransfer?.types?.includes('Files')) { ev.preventDefault(); sec.classList.add('drop'); } });
    sec.addEventListener('dragleave', ev => { if (!sec.contains(ev.relatedTarget)) sec.classList.remove('drop'); });
    sec.addEventListener('drop', ev => {
      const list = [...(ev.dataTransfer?.files || [])];
      sec.classList.remove('drop');
      if (!list.length) return;
      ev.preventDefault();
      if (ev.altKey) { const hs = [...ev.dataTransfer.items].filter(i => i.kind === 'file').map(i => i.getAsFileSystemHandle?.()); (async () => { const md = await notesFileOps().link((await Promise.all(hs)).filter(Boolean)); addToList([...(md || '').matchAll(NT.MDLINK_RE)].map(m => ({ label: m[1], href: m[2] }))); })(); return; }
      (async () => addToList(await saveFiles(list)))();
    });
  }
  requestAnimationFrame(() => sec.querySelectorAll('textarea.file-field').forEach(fitField));
  return [sec];
}
const fitField = f => { f.style.height = 'auto'; f.style.height = (f.scrollHeight + f.offsetHeight - f.clientHeight) + 'px'; };
function fileCard(id, o, e, cols, folded) {
  const info = o?.fileInfo?.[e.key] || {}, current = e.key === filesCurrent, name = info.name || e.label;
  const chevron = h('button', { type: 'button', class: 'file-chev', 'aria-expanded': String(!folded), 'aria-label': (folded ? 'Show' : 'Hide') + ' details of ' + name, innerHTML: BoardRich.CHEVRON,
    onclick: () => { const keys = new Set(foldsOf(id)); if (folded) keys.delete(e.key); else keys.add(e.key); setFolds(id, [...keys]); renderPane(); } });
  let timer = 0;
  const label = h('button', { type: 'button', class: 'file-name', title: (e.href.startsWith('files/') ? '' : e.href + ' · ') + (e.line >= 0 ? 'Click: show in the notes · ' : 'Not in the notes · ') + 'Double-click: open',
    onclick: () => { clearTimeout(timer); timer = setTimeout(() => { filesCurrent = e.key; if (e.line >= 0) showInNotes(e.line); else renderPane(); }, 220); },
    ondblclick: ev => { ev.preventDefault(); clearTimeout(timer); openFileHref(e.href, name); } }, name);
  const menuAt = (x, y) => showMenu(x, y, fileActions(id, e));
  label.addEventListener('keydown', ev => { if (ev.key === 'ContextMenu' || (ev.shiftKey && ev.key === 'F10')) { ev.preventDefault(); const r = label.getBoundingClientRect(); menuAt(r.left, r.bottom); } });
  const head = h('div', { class: 'file-head' }, chevron, fileIcon(fileKind(e.href)), label, e.line < 0 ? h('span', { class: 'files-tag', title: 'Added to the list, not in the notes' }, 'list') : null,
    h('button', { type: 'button', class: 'ib file-more', title: 'More', 'aria-label': 'More for ' + name, onclick: ev => { const r = ev.currentTarget.getBoundingClientRect(); menuAt(r.left, r.bottom + 2); } }, '⋯'));
  const card = h('div', { class: 'file-card' + (current ? ' current' : '') + (folded ? ' folded' : ''), 'data-key': e.key }, head);
  if (!folded) {
    const fields = h('div', { class: 'file-fields' });
    // Date: the Board's date field. Cleared, it goes back to the day it was added.
    const df = dateField(fileDate(info), { label: 'Date of ' + name, placeholder: 'Add date' });
    df.text.disabled = readOnly;
    df.addEventListener('change', () => {
      const added = fileDate({ added: info.added }), v = df.value, next = !v || v === added ? undefined : v;
      if (next === info.date) return;
      setFileInfo(id, e.key, x => { if (next) x.date = next; else delete x.date; });
      if (!v) df.value = added;
    });
    fields.append(h('div', { class: 'file-row' }, h('span', { class: 'file-label' }, 'Date'), h('span', { class: 'file-value' }, df), h('span')));
    for (const col of cols) {
      const value = info.extra?.[col.id] || '';
      if (!value && !current) continue;
      const ta = h('textarea', { class: 'file-field', rows: 1, value, placeholder: 'Add…', 'data-field-id': col.id, 'aria-label': col.name + ' for ' + name, disabled: readOnly,
        oninput: () => fitField(ta),
        onchange: () => setFileInfo(id, e.key, x => { const v = ta.value.replace(/\s*\n\s*/g, ' ').trim(); x.extra ??= {}; if (v) x.extra[col.id] = v; else delete x.extra[col.id]; }),
        onkeydown: ev => { if (ev.key === 'Enter') { ev.preventDefault(); ta.blur(); } else if (ev.key === 'Escape') { ev.stopPropagation(); ta.value = value; fitField(ta); ta.blur(); } } });
      fields.append(h('div', { class: 'file-row' }, h('span', { class: 'file-label', title: col.name }, col.name), h('span', { class: 'file-value' }, ta),
        readOnly ? h('span') : h('button', { type: 'button', class: 'file-field-x', title: 'Remove this field from every card of this board file', 'aria-label': 'Remove the field ' + col.name, onclick: () => removeFileColumn(col) }, '×')));
    }
    if (current && !readOnly) fields.append(h('button', { type: 'button', class: 'link small file-add-field', onclick: addFileColumn }, '+ Add field'));
    card.append(fields);
  }
  // A click anywhere on a card picks it: its empty fields and "+ Add field" appear; a field clicked keeps the focus.
  card.addEventListener('click', ev => {
    if (current || ev.target.closest('.file-chev,.file-field-x,.file-add-field,.file-name,.file-more,.datefield')) return;
    const fieldId = ev.target.closest('[data-field-id]')?.dataset.fieldId;
    filesCurrent = e.key; renderPane();
    if (fieldId) { const again = $('paneBody').querySelector('.file-card[data-key="' + CSS.escape(e.key) + '"] [data-field-id="' + CSS.escape(fieldId) + '"]'); if (again) { again.focus(); again.setSelectionRange(again.value.length, again.value.length); } }
  });
  card.addEventListener('focusin', () => { if (filesCurrent !== e.key) { filesCurrent = e.key; card.classList.add('current'); } });
  card.addEventListener('contextmenu', ev => { if (ev.target.closest('input,textarea')) return; ev.preventDefault(); menuAt(ev.clientX, ev.clientY); });
  return card;
}
async function addFileColumn() {
  const name = String(await ask('Add a field (every card of this board file has it; each keeps its own value)', '') || '').trim();
  if (!name) return;
  if ((doc.fileColumns || []).some(c => c.name.toLowerCase() === name.toLowerCase())) { toast('There is already a field called “' + name + '”.'); return; }
  change(d => { d.fileColumns = [...(d.fileColumns || []), { id: Math.random().toString(36).slice(2, 10), name }]; });
}
async function removeFileColumn(col) {
  const used = [doc, ...doc.cards].reduce((n, o) => n + Object.values(o.fileInfo || {}).filter(i => i.extra?.[col.id]).length, 0);
  if (await choose('Remove the field “' + col.name + '”?', 'It goes from every card of this board file' + (used ? ', with the values typed in it (for ' + used + ' file' + (used === 1 ? '' : 's') + ')' : '') + '. Undo brings it back.', ['Remove Field']) !== 'Remove Field') return;
  change(d => {
    d.fileColumns = (d.fileColumns || []).filter(c => c.id !== col.id);
    for (const o of [d, ...d.cards]) for (const [k, info] of Object.entries(o.fileInfo || {})) {
      if (info.extra) { delete info.extra[col.id]; if (!Object.keys(info.extra).length) delete info.extra; }
      if (!Object.keys(info).length) delete o.fileInfo[k];
    }
  });
}
// The notes, at line `line` (the Notes tab; folds that hide it open).
function showInNotes(line) {
  setPaneTab('notes');
  const el = $('paneBody').querySelector(`.notes-host .md-line[data-line="${line}"], .notes-host .md-hr[data-line="${line}"]`);
  if (!el) return;
  el.scrollIntoView({ block: 'center' });
  flash(el);
}
// A link to a local file now points to its copy in the board's folder (in the notes and the list).
function relink(id, from, to, text = null) {
  if (text) text.set(text.get().split('(' + from + ')').join('(' + to + ')'));
  change(d => {
    const o = ownerIn(d, id);
    if (!o) return;
    if (!text) { const t = notesOf(d, id).split('(' + from + ')').join('(' + to + ')'); if (id) o.notes = t; else if (d.notes) d.notes = t; }
    if (o.files) o.files = o.files.map(f => f.href === from ? { ...f, href: to } : f);
    if (o.fileInfo?.[from]) { o.fileInfo[to] = o.fileInfo[from]; delete o.fileInfo[from]; }
    keepFolderName(d);
  }, { pane: !text });
  toast('Copied into “' + filesFolderName() + '”: everyone with the board’s folder can open it now.');
}

// ---------- Settings → This board file → Files ----------
// Every picture and file of the board file kept in its folder: in notes (cards and the board) and on Files tabs.
function usedFileNames(d = doc) {
  const used = new Set();
  for (const o of [d, ...d.cards]) {
    for (const e of NT.fileEntries(o.notes || '')) if (e.href.startsWith('files/')) used.add(NT.fileNameOf(e.href));
    for (const f of o.files || []) if (f.href.startsWith('files/')) used.add(NT.fileNameOf(f.href));
  }
  return used;
}
async function folderList(dir) {
  const out = [];
  for await (const [name, hd] of dir.entries()) if (hd.kind === 'file' && !name.startsWith('.')) out.push(name);
  return out.sort((a, b) => a.localeCompare(b));
}
function filesPage(main, redraw) {
  const box = h('div', { class: 'sd-files' }, h('p', { class: 'muted small' }, 'Looking…'));
  main.append(box);
  (async () => {
    const st = await S.boardDirState(), why = st === 'none' ? filesUnavailable() : '';
    const rows = [
      h('div', { class: 'row' }, h('label', {}, 'Folder'), h('span', {}, '“' + filesFolderName() + '”, next to “' + (S.fileName || 'the board file') + '”')),
      h('div', { class: 'row' }, h('label', {}, 'Access'), h('span', {}, why || (st === 'ok' ? 'Allowed' : st === 'ask' ? 'The browser asks again before the app may use it.' : 'The app hasn’t been shown the board’s folder yet.')),
        st === 'ask' || st === 'pick' ? h('button', { type: 'button', onclick: async () => { if (await filesDir(true)) redraw(); } }, st === 'ask' ? 'Allow…' : 'Choose the folder…') : h('span'))
    ];
    const used = usedFileNames();
    const count = h('p', { class: 'muted small' }, used.size === 1 ? '1 picture or file is in use.' : used.size + ' pictures and files are in use.');
    const unused = st === 'none' ? null : h('div', {}, h('button', { type: 'button', onclick: () => unusedFiles(redraw) }, 'Unused files…'),
      h('p', { class: 'muted small' }, 'Files in the folder that no notes and no Files tab use any more (after they were taken out). They can be moved to a “Removed” folder inside it.'));
    box.replaceChildren(...rows, count, unused || '');
  })();
}
async function unusedFiles(redraw) {
  const sub = await filesDir(true); // the "<name> files" folder
  if (!sub) return;
  const used = usedFileNames(), extra = (await folderList(sub)).filter(n => !used.has(n));
  if (!extra.length) { alertBox('Unused files', 'Every file in “' + filesFolderName() + '” is in use.'); return; }
  const list = extra.slice(0, 20).join(', ') + (extra.length > 20 ? ' and ' + (extra.length - 20) + ' more.' : '.');
  const ok = await choose(extra.length === 1 ? '1 file is not in use' : extra.length + ' files are not in use',
    list + ' They can be moved to the folder “Removed” inside “' + filesFolderName() + '” (nothing is deleted; Undo doesn’t bring them back, but you can move them back yourself). Other copies of the board, such as older backups, may still use them.', ['Move to “Removed”']);
  if (!ok) return;
  const bin = await sub.getDirectoryHandle('Removed', { create: true });
  let moved = 0;
  for (const name of extra) {
    try {
      const fh = await sub.getFileHandle(name), w = await (await bin.getFileHandle(name, { create: true })).createWritable();
      await w.write(await fh.getFile()); await w.close();
      await sub.removeEntry(name); fileUrls.delete(name); moved++;
    } catch { /* left where it is */ }
  }
  toast(moved === extra.length ? 'Moved ' + moved + ' file' + (moved === 1 ? '' : 's') + ' to “Removed”.' : 'Moved ' + moved + ' of ' + extra.length + ' files; the others could not be moved.');
  redraw?.();
}

// Edit link… (the editor's right-click menu): its text and where it goes.
function editLinkDialog({ label, href }) {
  return new Promise(resolve => {
    const text = h('input', { value: label, 'aria-label': 'Text', style: { width: '100%' } });
    const to = h('input', { value: href, 'aria-label': 'Link', style: { width: '100%' } });
    let ok = false;
    openDialog([h('h2', {}, 'Edit link'),
      h('form', { method: 'dialog', class: 'link-form', onsubmit: () => { ok = true; } },
        h('label', { class: 'muted small' }, 'Text'), text, h('label', { class: 'muted small' }, 'Link'), to,
        h('div', { class: 'buttons' }, h('div', { class: 'right' }, h('button', { type: 'button', onclick: () => dialog.close() }, 'Cancel'), h('button', { class: 'primary' }, 'Save'))))],
      () => resolve(ok && to.value.trim() ? { label: text.value.trim() || to.value.trim(), href: to.value.trim().replace(/\s/g, '%20') } : null));
    text.focus(); text.select();
  });
}

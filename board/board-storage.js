'use strict';
// Storage adapter for the stand-alone app: autosave to localStorage, open/save of .board.json files.
// YTNH can later replace this object with one backed by its library file.
const BoardStorage = (() => {
  const KEY = 'board.autosave.v1';
  let handle = null; // File System Access handle, where the browser supports it
  let fileName = '';

  // Autosave lives in IndexedDB (large boards and images exceed localStorage's ~5 MB); localStorage is
  // the fallback where IndexedDB is unavailable, and older autosaves there are moved over on load.
  const STORE = 'kv';
  let dbPromise = null;
  // Where boards are kept: 'indexeddb' (large), or 'local' (about 5 MB) where the browser refuses the
  // database, for example for pages opened from a file in some browsers.
  let kind = 'indexeddb';
  const db = () => dbPromise ||= new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(Error('IndexedDB is not available'));
    const req = indexedDB.open('board', 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  async function idb(mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const tx = d.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = tx.onabort = () => reject(tx.error || req.error);
    });
  }
  const get = async key => { try { const v = await idb('readonly', s => s.get(key)); if (v !== undefined) return v; } catch { kind = 'local'; }
    try { const t = localStorage.getItem(key); return t ? JSON.parse(t) : undefined; } catch { return undefined; } };
  const put = async (key, value) => { try { await idb('readwrite', s => s.put(value, key)); } catch { kind = 'local'; localStorage.setItem(key, JSON.stringify(value)); } };
  const del = async key => { try { await idb('readwrite', s => s.delete(key)); } catch { /* ignore */ } try { localStorage.removeItem(key); } catch { /* ignore */ } };

  // Several boards live in the browser: an index { id, name, savedAt, cards, tutorial }, one record per
  // board and up to BACKUPS earlier versions of each (one at most every BACKUP_EVERY ms, plus one on opening).
  const INDEX = 'board.index', DOC = id => 'board.doc.' + id, BAK = id => 'board.backups.' + id;
  const BACKUPS = 10, BACKUP_EVERY = 10 * 60 * 1000;
  let current = null;
  const newId = () => 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  async function listBoards() { return ((await get(INDEX)) || []).slice().sort((a, b) => b.savedAt - a.savedAt); }
  async function updateIndex(id, patch) {
    const list = (await get(INDEX)) || [];
    const at = list.findIndex(b => b.id === id);
    if (patch === null) { if (at >= 0) list.splice(at, 1); }
    else if (at >= 0) Object.assign(list[at], patch);
    else list.push({ id, name: 'Board', savedAt: Date.now(), ...patch });
    await put(INDEX, list);
  }
  const remember = id => { current = id; try { sessionStorage.setItem('board.current', id); localStorage.setItem('board.last', id); } catch { /* ignore */ } };
  // The board this tab shows: the one it showed before a reload, else the last one used. Older single-board
  // autosaves become the first board. Returns { id, doc, fileName, name, tutorial } or null when there is none.
  async function loadLocal() {
    let list = (await get(INDEX)) || [];
    if (!list.length) {
      const old = await get(KEY);
      if (old?.doc) {
        const id = newId();
        await put(DOC(id), old);
        list = [{ id, name: old.fileName ? old.fileName.replace(/\.board\.json$|\.json$/, '') : 'My board', savedAt: old.savedAt || Date.now(), cards: old.doc.cards?.length || 0 }];
        await put(INDEX, list);
        await del(KEY);
      }
    }
    if (!list.length) return null;
    let id = null;
    try { id = sessionStorage.getItem('board.current') || localStorage.getItem('board.last'); } catch { /* ignore */ }
    if (!list.some(b => b.id === id)) id = list.slice().sort((a, b) => b.savedAt - a.savedAt)[0].id;
    return loadBoard(id);
  }
  async function loadBoard(id) {
    const rec = await get(DOC(id)), meta = ((await get(INDEX)) || []).find(b => b.id === id);
    if (!rec?.doc || !meta) return null;
    remember(id);
    handle = null; fileName = rec.fileName || '';
    await backup(id, rec.doc, true);
    return { id, doc: rec.doc, fileName, name: meta.name, tutorial: !!meta.tutorial, fileSavedAt: meta.fileSavedAt || 0 };
  }
  async function createBoard(doc, name, { tutorial = false, keepFile = false } = {}) {
    const id = newId();
    if (!keepFile) { handle = null; fileName = ''; }
    remember(id);
    await updateIndex(id, { name, savedAt: Date.now(), cards: doc.cards.length, tutorial });
    await saveLocal(doc);
    return id;
  }
  async function saveLocal(doc, meta = {}) {
    if (!current) return;
    await put(DOC(current), { doc, fileName, ...meta, savedAt: Date.now() });
    await updateIndex(current, { savedAt: Date.now(), cards: doc.cards.length });
    await backup(current, doc);
  }
  async function backup(id, doc, force = false) {
    const list = (await get(BAK(id))) || [];
    if (!force && list.length && Date.now() - list[0].savedAt < BACKUP_EVERY) return;
    const text = JSON.stringify(doc);
    if (list.length && JSON.stringify(list[0].doc) === text) return; // nothing changed since the last one
    list.unshift({ savedAt: Date.now(), doc: JSON.parse(text) });
    await put(BAK(id), list.slice(0, BACKUPS));
  }
  const backups = async id => (await get(BAK(id || current))) || [];
  const renameBoard = (id, name) => updateIndex(id || current, { name });
  // When the open board was last written to a file (for the "not saved to a file" reminder).
  const markFileSaved = () => current && updateIndex(current, { fileSavedAt: Date.now() });
  // Asks the browser to keep this app's storage instead of clearing it when space runs low or the app is
  // not used for a while (Safari clears unused storage after about a week). Returns whether it will.
  async function persist() {
    try { if (await navigator.storage?.persisted?.()) return true; return !!(await navigator.storage?.persist?.()); } catch { return false; }
  }
  async function deleteBoard(id) { await updateIndex(id, null); await del(DOC(id)); await del(BAK(id)); if (id === current) current = null; }

  function pickFile(accept) {
    return new Promise(resolve => {
      const input = Object.assign(document.createElement('input'), { type: 'file', accept });
      input.onchange = () => resolve(input.files[0] || null);
      input.click();
    });
  }
  function download(name, text, type = 'application/json') {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const boardTypes = [{ description: 'Board', accept: { 'application/json': ['.json'] } }];

  // Returns { name, text } or null when cancelled.
  async function openBoard() {
    if (window.showOpenFilePicker) {
      try {
        const [h] = await window.showOpenFilePicker({ types: boardTypes });
        const file = await h.getFile();
        handle = h; fileName = file.name;
        return { name: file.name, text: await file.text() };
      } catch (e) { if (e.name === 'AbortError') return null; throw e; }
    }
    const file = await pickFile('.json,application/json');
    if (!file) return null;
    handle = null; fileName = file.name;
    return { name: file.name, text: await file.text() };
  }
  async function readText(accept) {
    const file = await pickFile(accept);
    return file ? { name: file.name, text: await file.text() } : null;
  }

  // Writes to the open file handle; asks for a location when there is none or `as` is set.
  async function saveBoard(text, suggested = 'board.board.json', as = false) {
    if (window.showSaveFilePicker) {
      try {
        if (!handle || as) {
          handle = await window.showSaveFilePicker({ suggestedName: fileName || suggested, types: boardTypes });
          fileName = handle.name;
        }
        const w = await handle.createWritable();
        await w.write(text);
        await w.close();
        return 'file';
      } catch (e) { if (e.name === 'AbortError') return null; throw e; }
    }
    download(fileName || suggested, text);
    return 'download';
  }
  async function writeOpenFile(text) {
    if (!handle) return false;
    const w = await handle.createWritable();
    await w.write(text);
    await w.close();
    return true;
  }
  function forgetFile() { handle = null; fileName = ''; }

  return {
    loadLocal, saveLocal, loadBoard, createBoard, listBoards, renameBoard, deleteBoard, backups, markFileSaved, persist,
    get kind() { return kind; },
    openBoard, readText, saveBoard, writeOpenFile, download, forgetFile, get current() { return current; },
    get fileName() { return fileName; }, set fileName(v) { fileName = v || ''; }, get hasFile() { return !!handle; }
  };
})();

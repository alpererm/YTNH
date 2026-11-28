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
  async function loadLocal() {
    try { const rec = await idb('readonly', s => s.get(KEY)); if (rec) return rec; } catch { /* fall back */ }
    try { const text = localStorage.getItem(KEY); return text ? JSON.parse(text) : null; } catch { return null; }
  }
  async function saveLocal(doc, meta = {}) {
    const rec = { doc, fileName, ...meta, savedAt: Date.now() };
    try {
      await idb('readwrite', s => s.put(rec, KEY));
      try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    } catch {
      localStorage.setItem(KEY, JSON.stringify(rec));
    }
  }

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
    loadLocal, saveLocal, openBoard, readText, saveBoard, writeOpenFile, download, forgetFile,
    get fileName() { return fileName; }, set fileName(v) { fileName = v || ''; }, get hasFile() { return !!handle; }
  };
})();

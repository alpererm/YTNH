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
    handle = null; fileName = rec.fileName || ''; known = null; lockMine = false;
    await backup(id, rec.doc, true);
    return { id, doc: rec.doc, fileName, name: meta.name, tutorial: !!meta.tutorial, fileSavedAt: meta.fileSavedAt || 0 };
  }
  // A board kept in this browser, read without opening it (search across boards); null when it is gone.
  async function peekBoard(id) { const rec = await get(DOC(id)); return rec?.doc || null; }
  async function createBoard(doc, name, { tutorial = false, keepFile = false } = {}) {
    const id = newId();
    if (!keepFile) { handle = null; fileName = ''; }
    remember(id);
    await updateIndex(id, { name, savedAt: Date.now(), cards: doc.cards.length, tutorial });
    await saveLocal(doc);
    return id;
  }
  async function saveLocal(doc, meta = {}) {
    // The board this save is for, kept: another board may be opened while it is being written.
    const id = current, file = fileName;
    if (!id) return;
    await put(DOC(id), { doc, fileName: file, ...meta, savedAt: Date.now() });
    await updateIndex(id, { savedAt: Date.now(), cards: doc.cards.length });
    await backup(id, doc);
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
    return { name: file.name, text: parseFile(await file.text()).body, readOnly: null };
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
          fileName = handle.name; known = null; lockMine = false;
          await writeFile(text, { force: true }); // #156: a new file starts with this computer's lock
          return 'file';
        }
        await writeFile(text); // #156: checked against changes elsewhere
        return 'file';
      } catch (e) { if (e.name === 'AbortError') return null; throw e; }
    }
    download(fileName || suggested, text);
    return 'download';
  }
  // #156: autosave to the open file goes through the lock and the check.
  const writeOpenFile = text => writeFile(text);
  function forgetFile() { handle = null; fileName = ''; known = null; lockMine = false; editors = {}; }

  // ---------- Several people edit one file: a check before every save, and who else is editing ----------
  // Before each write the file is read again; if it changed since it was read or written here, nothing is
  // written and the caller gets { code: 'changed', body, base, modified }: it merges the two versions
  // (BoardModel.merge3), takes the file's version as read (accept) and writes again. checkFile, every few
  // seconds, brings in what others saved the same way. Each saved change also notes who saved it:
  // { editors: { device: { name, at } } }, so others see who is editing (entries older than AWAY are dropped).
  // #156: the file still gets { lock: { by, name, at, until } } on each saved change, so older versions of
  // the app (which edit one at a time) open it read-only instead of overwriting it; this version ignores locks.
  const canWrite = !!window.showSaveFilePicker;
  const STALE = 5 * 60e3, HOLD = 10 * 60e3, AWAY = 15 * 60e3;
  const local = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* ignore */ } return null; };
  const device = local('board.device') || (() => { const id = 'd' + Math.random().toString(36).slice(2, 10); local('board.device', id); return id; })();
  const guessName = () => {
    const ua = navigator.userAgent, os = /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Computer';
    const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'browser';
    return os + ' · ' + br;
  };
  let known = null, lockMine = false; // the file's content as last read or written here (the base of a merge); lockMine: always false now
  let editors = {}; // who saved changes to the file lately, as last read: { device: { name, at } }
  const compact = text => JSON.stringify(JSON.parse(text));
  // Splits a file into its lock, its editors and the board (as compact JSON text).
  function parseFile(text) {
    let data;
    try { data = JSON.parse(text); } catch { throw Error('Not a valid board file: it is not JSON.'); }
    const obj = data && typeof data === 'object' && !Array.isArray(data);
    const lock = obj ? data.lock || null : null, ed = obj && data.editors && typeof data.editors === 'object' ? data.editors : {};
    if (obj) { delete data.lock; delete data.editors; }
    return { lock, editors: ed, body: JSON.stringify(data) };
  }
  // The editors kept in the file: the recent ones, and this computer now.
  function freshEditors(ed, withMe) {
    const out = {};
    for (const [k, v] of Object.entries(ed || {})) if (v && typeof v === 'object' && Date.now() - (+v.at || 0) < AWAY && k !== device) out[k] = { name: String(v.name || ''), at: +v.at };
    if (withMe) out[device] = { name: deviceName(), at: Date.now() };
    return out;
  }
  // Others who saved a change lately (newest first): [{ name, at }].
  const others = () => Object.entries(freshEditors(editors, false)).map(([, v]) => v).sort((a, b) => b.at - a.at);
  const lockState = lock => !lock || typeof lock !== 'object' ? 'free' : lock.by === device ? 'mine'
    : (Number.isFinite(+lock.until) && lock.until ? Date.now() > +lock.until : Date.now() - (+lock.at || 0) > STALE) ? 'stale' : 'other';
  const withLock = (text, lock, ed) => '{\n' + (lock ? ' "lock": ' + JSON.stringify(lock) + ',\n' : '') + (ed && Object.keys(ed).length ? ' "editors": ' + JSON.stringify(ed) + ',' : '') + text.trim().slice(1);
  const myLock = () => ({ by: device, name: deviceName(), at: Date.now(), until: Date.now() + HOLD });
  function deviceName(v) { if (v !== undefined) local('board.deviceName', String(v).trim()); return local('board.deviceName') || guessName(); }
  // "Your name" and the other ways it is written in Assigned or Project Leader (no sign-in, so this is how
  // Tasks knows what is yours): the first is your name, the rest other spellings.
  function yourNames(list) {
    if (list !== undefined) local('board.yourNames', JSON.stringify([...new Set([].concat(list).map(s => String(s).replace(/\s+/g, ' ').trim()).filter(Boolean))]));
    try { const v = JSON.parse(local('board.yourNames') || '[]'); return Array.isArray(v) ? v.filter(s => typeof s === 'string') : []; } catch { return []; }
  }
  const fail = (code, extra) => Object.assign(Error(code), { code, ...extra });
  async function permit(h) {
    try { if (await h.queryPermission({ mode: 'readwrite' }) === 'granted') return true; return (await h.requestPermission({ mode: 'readwrite' })) === 'granted'; }
    catch { return false; }
  }
  async function writeRaw(text) {
    const w = await handle.createWritable();
    await w.write(text);
    await w.close();
    const f = await handle.getFile();
    return f.lastModified;
  }
  // Writes the board (`text`, without lock or editors) to the open file. `force` skips the check (a new file).
  // Throws { code: 'changed', body, base, modified } when the file changed since it was read or written here.
  async function writeFile(text, { force = false, lock = true } = {}) {
    if (!handle) return false;
    if (!force && known) {
      const f = await handle.getFile();
      if (f.lastModified !== known.modified) {
        const cur = parseFile(await f.text());
        editors = cur.editors;
        if (cur.body !== known.body) throw fail('changed', { body: cur.body, base: known.body, modified: f.lastModified });
      }
    }
    editors = freshEditors(editors, true);
    const modified = await writeRaw(withLock(text, lock ? myLock() : null, editors));
    known = { modified, body: compact(text) };
    return true;
  }
  // The file's version, as read with checkFile or a 'changed' error, is now part of the board here (merged):
  // later saves are checked against it.
  function accept(body, modified) { known = { modified, body }; }
  // Nothing to let go of now (no lock is held); kept for the callers.
  async function release() {}
  // Reads the open file again: { changed, body, base, modified } (only reads when its time changed).
  async function checkFile() {
    if (!handle) return null;
    const f = await handle.getFile();
    if (known && f.lastModified === known.modified) return { changed: false };
    const cur = parseFile(await f.text());
    editors = cur.editors;
    if (!known) { known = { modified: f.lastModified, body: cur.body }; return { changed: false }; }
    if (cur.body === known.body) { known.modified = f.lastModified; return { changed: false }; }
    return { changed: true, body: cur.body, base: known.body, modified: f.lastModified };
  }

  // ---------- #157: boards live in files; the browser keeps recent files and recovery copies ----------
  // Recent files: { id, name, handle, openedAt, rec } (rec: the board's recovery copy in the browser).
  // File handles can only be kept in IndexedDB, so without it there is no recent list.
  const RECENT = 'board.recent', LINK = id => 'board.filelink.' + id;
  const idbGet = async key => { try { return await idb('readonly', st => st.get(key)); } catch { return undefined; } };
  const idbPut = async (key, v) => { try { await idb('readwrite', st => st.put(v, key)); return true; } catch { return false; } };
  async function recentFiles() { return ((await idbGet(RECENT)) || []).sort((a, b) => b.openedAt - a.openedAt); }
  async function findRecent(h) {
    for (const r of await recentFiles()) { try { if (await r.handle.isSameEntry(h)) return r; } catch { /* ignore */ } }
    return null;
  }
  async function rememberFile(h, name, rec) {
    const list = (await idbGet(RECENT)) || [];
    let entry = null;
    for (const r of list) { try { if (await r.handle.isSameEntry(h)) { entry = r; break; } } catch { /* ignore */ } }
    if (!entry) list.push(entry = { id: newId(), handle: h });
    Object.assign(entry, { name, openedAt: Date.now(), rec, handle: h });
    list.sort((a, b) => b.openedAt - a.openedAt);
    await idbPut(RECENT, list.slice(0, 15));
  }
  async function forgetRecent(id) { await idbPut(RECENT, ((await idbGet(RECENT)) || []).filter(r => r.id !== id)); }
  const mayWrite = async h => { try { return await h.queryPermission({ mode: 'readwrite' }) === 'granted'; } catch { return false; } };
  // Opens a file handle: reads it and, unless another computer holds it, takes the lock.
  // Returns { name, text, readOnly: null | lock, rec } (rec: its recovery copy's id, when known).
  // #160: a file kept from an earlier session (recent files, links) has no permission until the browser is
  // asked again; reading it first fails with "not allowed". So access is asked for before anything else:
  // 'write' (editing), 'read' (only reading was allowed) or null (refused).
  async function ensureAccess(h) {
    const ask = async mode => {
      try { if (await h.queryPermission({ mode }) === 'granted') return true; return (await h.requestPermission({ mode })) === 'granted'; }
      catch { return false; }
    };
    return await ask('readwrite') ? 'write' : await ask('read') ? 'read' : null;
  }
  async function openHandle(h) {
    const access = await ensureAccess(h);
    if (!access) throw Object.assign(Error('The browser was not allowed to open the file.'), { code: 'denied' });
    const file = await h.getFile(), parsed = parseFile(await file.text());
    const prev = await findRecent(h);
    handle = h; fileName = file.name; known = { modified: file.lastModified, body: parsed.body }; lockMine = false; editors = parsed.editors;
    // Opening only reads the file. Asking for write access happens now, while the user is opening the file
    // (the browser allows the question only then).
    let readOnly = null;
    if (access !== 'write' && !(await permit(h))) readOnly = { name: '', denied: true };
    return { name: file.name, text: parsed.body, readOnly, rec: prev?.rec || null };
  }
  async function pickHandle() {
    try { const [h] = await window.showOpenFilePicker({ types: boardTypes }); return h; }
    catch (e) { if (e.name === 'AbortError') return null; throw e; }
  }
  // A new board file: asks where to save it, then writes it holding the lock.
  async function createFile(text, suggested) {
    let h;
    try { h = await window.showSaveFilePicker({ suggestedName: suggested, types: boardTypes }); }
    catch (e) { if (e.name === 'AbortError') return null; throw e; }
    handle = h; fileName = h.name; known = null;
    await writeFile(text, { force: true });
    return h.name;
  }
  // Links on cards to other board files ("board-file:<id>"): the file handle is kept in this browser.
  const linkedHandle = id => idbGet(LINK(id));
  const setLinkedHandle = (id, h) => idbPut(LINK(id), h);
  // ---------- the board's folder: pictures and files are kept in "<name> files" next to the board file ----------
  // The browser can't go from a file to its folder, so the folder is picked once (the picker starts there) and
  // checked to hold the board file; its handle is kept in this browser. After a restart the browser asks again
  // (that needs a click). testDir: the UI tests' stand-in (the browser's private storage).
  const DIR = id => 'board.dir:' + id, LOCAL = id => 'board.local:' + id;
  let testDir = null;
  async function granted(d, ask) {
    try { if (await d.queryPermission({ mode: 'readwrite' }) === 'granted') return true; return ask && (await d.requestPermission({ mode: 'readwrite' })) === 'granted'; }
    catch { return false; }
  }
  async function holds(d) { try { const path = await d.resolve(handle); return !!path && path.length === 1; } catch { return false; } }
  // 'ok' | 'ask' (allowed before: a click asks again) | 'pick' (not chosen yet) | 'none' (no file, or this browser can't)
  async function boardDirState() {
    if (testDir) return 'ok';
    if (!handle || !window.showDirectoryPicker) return 'none';
    const d = current && await idbGet(DIR(current));
    if (!d) return 'pick';
    return await granted(d, false) ? 'ok' : 'ask';
  }
  // The folder (null when there is none); ask: may show the browser's question or the folder picker (needs a click).
  async function boardDir(ask = false) {
    if (testDir) return testDir;
    if (!handle || !window.showDirectoryPicker) return null;
    let d = current && await idbGet(DIR(current));
    if (d && await granted(d, ask) && await holds(d)) return d;
    if (!ask) return null;
    try { d = await window.showDirectoryPicker({ id: 'board-folder', mode: 'readwrite', startIn: handle }); }
    catch (e) { if (e.name === 'AbortError') return null; throw e; }
    if (!(await holds(d))) throw Error('Pick the folder that “' + fileName + '” is in: pictures and files are kept next to it.');
    if (current) await idbPut(DIR(current), d);
    return d;
  }
  const localHandle = id => idbGet(LOCAL(id));
  const setLocalHandle = (id, h) => idbPut(LOCAL(id), h);
  // The recovery copy a file's board is kept in: the one it had before, or a new one.
  // #189: { recent: false } keeps a file out of the recent files (a template opened for editing).
  async function attach(name, doc, rec, { recent = true } = {}) {
    const list = (await get(INDEX)) || [];
    const id = rec && list.some(b => b.id === rec) ? rec : newId();
    remember(id);
    await updateIndex(id, { name, savedAt: Date.now(), cards: doc.cards.length, tutorial: false, file: fileName });
    await saveLocal(doc);
    if (handle && recent) await rememberFile(handle, fileName, id);
    return id;
  }

  // ---------- #189: templates ----------
  // Chrome and Edge: a Templates folder chosen once (e.g. Boards/Templates in OneDrive); each template is a
  // .board.json file there. The folder's handle is kept in this browser; access is asked for again after the
  // browser restarts (it needs a click). Other browsers: templates are kept in this browser.
  const TPL_DIR = 'board.templatesDir', TPL_LOCAL = 'board.templates';
  const canPickDir = !!window.showDirectoryPicker;
  const templatesDir = () => idbGet(TPL_DIR);
  async function pickTemplatesDir() {
    try { const d = await window.showDirectoryPicker({ id: 'board-templates', mode: 'readwrite' }); await idbPut(TPL_DIR, d); return d; }
    catch (e) { if (e.name === 'AbortError') return null; throw e; }
  }
  async function dirAccess(d, ask = false) {
    try { if (await d.queryPermission({ mode: 'readwrite' }) === 'granted') return true; return ask && (await d.requestPermission({ mode: 'readwrite' })) === 'granted'; }
    catch { return false; }
  }
  // The board files in a folder: [{ fileName, handle, text }] (the lock is taken off the text).
  async function listDir(d) {
    const out = [];
    for await (const [name, fh] of d.entries()) {
      if (fh.kind !== 'file' || !/\.json$/i.test(name)) continue;
      try { const f = await fh.getFile(); out.push({ fileName: name, handle: fh, text: parseFile(await f.text()).body, modified: f.lastModified }); } catch { /* not a board file */ }
    }
    return out;
  }
  async function writeInDir(d, name, text) {
    const fh = await d.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(text);
    await w.close();
    return fh;
  }
  const existsInDir = async (d, name) => { try { await d.getFileHandle(name); return true; } catch { return false; } };
  const removeInDir = (d, name) => d.removeEntry(name);
  const localTemplates = async () => (await get(TPL_LOCAL)) || [];
  const setLocalTemplates = list => put(TPL_LOCAL, list);
  return {
    canPickDir, templatesDir, pickTemplatesDir, dirAccess, listDir, writeInDir, existsInDir, removeInDir, localTemplates, setLocalTemplates,
    loadLocal, saveLocal, loadBoard, peekBoard, createBoard, listBoards, renameBoard, deleteBoard, backups, markFileSaved, persist,
    get kind() { return kind; },
    openBoard, readText, saveBoard, writeOpenFile, download, forgetFile, get current() { return current; },
    backupNow: doc => current && backup(current, doc, true), canWrite, HOLD, ensureAccess, parseFile, lockState, writeFile, release, checkFile, accept, others, deviceName, yourNames, openHandle, pickHandle, createFile, attach,
    recentFiles, forgetRecent, mayWrite, rememberFile, linkedHandle, setLinkedHandle, boardDir, boardDirState, localHandle, setLocalHandle, set testDir(d) { testDir = d; }, get lockMine() { return lockMine; }, get handle() { return handle; },
    get fileName() { return fileName; }, set fileName(v) { fileName = v || ''; }, get hasFile() { return !!handle; }
  };
})();

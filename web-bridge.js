// Browser version (dist/ytnh-web.html, built by scripts/build-web.cjs). Libraries are either kept in this
// browser's storage (IndexedDB), or are .ytnh library files on disk (Chrome and Edge), read and written with
// ytnh-core.js like the desktop app does: edits autosave to a working copy in the browser, and Save (or leaving
// the page, or a quiet minute) updates the file. Provides the same window.notesDesktop surface the desktop
// bridge does, so the rest of the app is unchanged. Never loaded by the desktop app.
(() => {
  'use strict';
  if (window.__TAURI__) return;
  const DB_NAME = 'ytnh-web', DB_VERSION = 2, KEEP_BACKUPS = 40, KEEP_DAYS = 31, BACKUP_EVERY = 10 * 60 * 1000, PUBLISH_AFTER = 60 * 1000;
  const BROWSER_DETAIL = 'Kept in this browser on this computer. Clearing the browser’s site data deletes it, so use Export as JSON… or Save As… for copies you keep elsewhere.';
  const FILE_DETAIL = 'Changes autosave in this browser. Save updates the library file, and so does leaving the page or a quiet minute once you’ve allowed it. Cloud sync is handled by your storage provider.';
  const LABEL = { browser: 'Saved in this browser', saved: 'Saved', pending: 'Saved in this browser — library file pending', conflict: 'Library file changed elsewhere — press Save', unreachable: 'Saved in this browser — library file unavailable' };
  const canPickFiles = typeof window.showOpenFilePicker === 'function' && typeof window.showSaveFilePicker === 'function';
  const YTNH_TYPES = [{ description: 'YTNH library', accept: { 'application/octet-stream': ['.ytnh'] } }];
  const cancel = () => new DOMException('Cancelled', 'AbortError');
  const newId = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);

  // ---- IndexedDB -------------------------------------------------------------------------------------------
  let opening = null;
  function idb() {
    if (!opening) opening = new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error('This browser has no storage for libraries.')); return; }
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = event => {
        const d = request.result;
        if (event.oldVersion < 1) {
          d.createObjectStore('libraries', { keyPath: 'id' });          // {id,name,kind,created,updated,opened,…}
          d.createObjectStore('models');                                 // browser library id -> {revision,text}
          d.createObjectStore('backups', { keyPath: ['library', 'savedAt'] }); // {library,savedAt,text}
          d.createObjectStore('archives', { keyPath: ['library', 'archiveId'] }); // browser library cold archives
          d.createObjectStore('meta');                                   // 'last' -> library id, 'device' -> id
        }
        if (event.oldVersion < 2) {
          d.createObjectStore('working');                                // file library id -> {sqlite,head}
          d.createObjectStore('objects', { keyPath: ['library', 'hash'] }); // pictures, attached files, archives {library,hash,data}
        }
      };
      request.onsuccess = () => { const d = request.result; d.onversionchange = () => d.close(); resolve(d); };
      request.onerror = () => { opening = null; reject(request.error || new Error('Browser storage is unavailable.')); };
      request.onblocked = () => reject(new Error('Close other YTNH windows that use an older version, then reload.'));
    });
    return opening;
  }
  const done = request => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
  async function get(store, key) { return done((await idb()).transaction(store).objectStore(store).get(key)); }
  async function getAll(store, range) { return done((await idb()).transaction(store).objectStore(store).getAll(range)); }
  async function write(stores, fill) {
    const d = await idb();
    return new Promise((resolve, reject) => {
      const t = d.transaction(stores, 'readwrite');
      let result;
      try { result = fill(store => t.objectStore(store)); } catch (error) { t.abort(); reject(error); return; }
      t.oncomplete = () => resolve(result);
      t.onerror = t.onabort = () => reject(t.error || new Error('The browser did not save the library. Its storage may be full.'));
    });
  }
  const range = id => IDBKeyRange.bound([id, -Infinity], [id, Infinity]);
  const textRange = id => IDBKeyRange.bound([id, ''], [id, '\uffff']);
  async function libraries() { return (await getAll('libraries')).sort((a, b) => (b.opened || b.updated || 0) - (a.opened || a.updated || 0)); }
  async function backups(id) { return (await getAll('backups', range(id))).sort((a, b) => b.savedAt - a.savedAt); }
  async function update(id, change) { const record = await get('libraries', id); if (!record) return null; const next = { ...record, ...change }; await write(['libraries'], s => s('libraries').put(next)); return next; }
  let persistAsked = false;
  function askToPersist() { if (persistAsked) return; persistAsked = true; navigator.storage?.persist?.().catch(() => {}); }
  let device = null;
  async function deviceId() {
    if (device) return device;
    device = await get('meta', 'device');
    if (!device) { device = 'browser-' + newId(); await write(['meta'], s => s('meta').put(device, 'device')); }
    return device;
  }
  // An earlier version keeps the list of its cold archives; the files it needs stay stored as long as it exists.
  const fileRefs = text => [...String(text).matchAll(/(?:assets|attachments)\/([0-9a-f]{64})\./g)].map(m => m[1]);
  async function neededByBackups(id) {
    const out = new Set();
    for (const b of await backups(id)) { for (const h of fileRefs(b.text)) out.add(h); for (const [h] of Object.values(b.inventory || {})) out.add(h); }
    return out;
  }
  async function keepBackup(id, text, now = Date.now(), force = false) {
    const latest = (await backups(id))[0];
    if (!force && latest && now - latest.savedAt < BACKUP_EVERY) return;
    const inventory = sessions.get(id)?.inventory;
    await write(['backups'], s => s('backups').put({ library: id, savedAt: now, text, ...(inventory && Object.keys(inventory).length ? { inventory: { ...inventory } } : {}) }));
    const old = spareBackups(await backups(id), now);
    if (old.length) await write(['backups'], s => { for (const b of old) s('backups').delete([b.library, b.savedAt]); });
  }
  // The newest 40 stay, and before those the last one of each day, for a month. `list` is newest first.
  function spareBackups(list, now) {
    const day = ms => { const d = new Date(ms); return d.getFullYear() + '-' + d.getMonth() + '-' + d.getDate(); };
    const from = now - KEEP_DAYS * 86400000, days = new Set(list.slice(0, KEEP_BACKUPS).map(b => day(b.savedAt))), out = [];
    for (const b of list.slice(KEEP_BACKUPS)) { const d = day(b.savedAt); if (b.savedAt < from || days.has(d)) out.push(b); else days.add(d); }
    return out;
  }

  // ---- .ytnh support (ytnh-core.js on sql.js) --------------------------------------------------------------
  let coreReady = null;
  function core() {
    if (!coreReady) coreReady = (async () => {
      if (!window.YTNHCore || !window.YTNH_SQL_WASM) throw new Error('Library files are not supported in this copy of YTNH.');
      const raw = atob(window.YTNH_SQL_WASM), wasmBinary = new Uint8Array(raw.length);
      for (let n = 0; n < raw.length; n++) wasmBinary[n] = raw.charCodeAt(n);
      await YTNHCore.init({ wasmBinary });
      return YTNHCore;
    })().catch(error => { coreReady = null; throw error; });
    return coreReady;
  }
  const sameFingerprint = (a, b) => !!a && !!b && a.sha256 === b.sha256 && a.bytes === b.bytes;
  async function readFile(handle) { return new Uint8Array(await (await handle.getFile()).arrayBuffer()); }
  async function fingerprint(bytes) { return { sha256: await (await core()).digest(bytes), bytes: bytes.length }; }
  // A library open from a file: its SQLite repository, the files it carries (images, attachments, cold
  // archives), the archive inventory and the revision last saved in this browser.
  const sessions = new Map();
  function closeSession(id) { const s = sessions.get(id); if (s) { try { s.repo.close(); } catch {} sessions.delete(id); } }
  async function filesFor(session, model) {
    const C = await core(), files = {};
    for (const id of C.archiveNames(model).keys()) {
      if (!session.inventory[id]) throw new Error('A cold archive of this library is missing. Your items weren’t changed.');
      files[id] = session.inventory[id];
    }
    return files;
  }
  // Builds a repository for a model, the cold archives it refers to and the pictures and attached files it holds.
  async function buildRepository(model, archiveTexts, known = new Map()) {
    const C = await core(), repo = C.Repository.create(), objects = new Map(known), inventory = {};
    for (const [archiveId, text] of archiveTexts) {
      const bytes = new TextEncoder().encode(text), hash = await C.digest(bytes);
      objects.set(hash, bytes); inventory[archiveId] = [hash, bytes.length];
    }
    const session = { repo, objects, inventory, head: null };
    session.head = await repo.save(model, null, await deviceId(), await filesFor(session, model));
    return session;
  }
  // The pictures, attached files and cold archives kept with a library: hash -> bytes.
  async function objectsOf(handle) {
    if (!handle) return new Map();
    if (handle.file) return new Map(sessions.get(handle.id)?.objects || []);
    return new Map((await getAll('objects', textRange(handle.id))).map(o => [o.hash, o.data]));
  }
  async function archiveTextsOf(handle) {
    const out = new Map();
    if (!handle) return out;
    if (handle.file) {
      const s = sessions.get(handle.id); if (!s) return out;
      for (const [archiveId, [hash]] of Object.entries(s.inventory)) { const data = s.objects.get(hash); if (data) out.set(archiveId, new TextDecoder().decode(data)); }
    } else for (const a of await getAll('archives', textRange(handle.id))) out.set(a.archiveId, a.text);
    return out;
  }

  // ---- Libraries kept in this browser ------------------------------------------------------------------------
  async function uniqueName(wanted) {
    const base = String(wanted || '').trim().replace(/\.(?:ytnh|json)$/i, '').slice(0, 120) || 'Library';
    const taken = new Set((await libraries()).filter(l => l.kind !== 'file').map(l => l.name.toLowerCase()));
    if (!taken.has(base.toLowerCase())) return base;
    for (let n = 2; ; n++) if (!taken.has(`${base} (${n})`.toLowerCase())) return `${base} (${n})`;
  }
  async function createBrowserLibrary(model, wanted, archives = new Map(), objects = new Map()) {
    const name = await uniqueName(wanted), now = Date.now(), record = { id: newId(), kind: 'browser', name, created: now, updated: now, opened: now };
    const text = JSON.stringify(model);
    await write(['libraries', 'models', 'backups', 'archives', 'objects'], s => {
      for (const [hash, data] of objects) s('objects').put({ library: record.id, hash, data });
      s('libraries').put(record);
      s('models').put({ revision: newId(), text }, record.id);
      s('backups').put({ library: record.id, savedAt: now, text });
      for (const [archiveId, a] of archives) s('archives').put({ library: record.id, archiveId, text: a });
    });
    askToPersist();
    return new BrowserLibrary(record);
  }
  class BrowserLibrary {
    constructor(record) {
      this.id = record.id; this.name = record.name; this.kind = 'file'; this.sqlite = true; this.web = true; this.file = false;
      this.revision = null; this.syncLabel = LABEL.browser; this.syncDetail = BROWSER_DETAIL;
    }
    async queryPermission() { return 'granted'; }
    async requestPermission() { return 'granted'; }
    async getFile() {
      const [record, model] = await Promise.all([get('libraries', this.id), get('models', this.id)]);
      if (!record || !model) throw new Error('“' + this.name + '” is no longer in this browser.');
      this.name = record.name; this.revision = model.revision;
      update(this.id, { opened: Date.now() }).catch(() => {});
      return new File([model.text], this.name, { type: 'application/json' });
    }
    async saveModel(model) {
      if (!this.revision) throw new Error('Open this library before saving.');
      const text = JSON.stringify(model), now = Date.now(), revision = newId();
      const [stored, record] = await Promise.all([get('models', this.id), get('libraries', this.id)]);
      if (!stored || !record) throw new Error('This library was deleted in another window. Export your unsaved copy.');
      if (stored.revision !== this.revision) throw new Error('This library changed while open in another tab or window. Export your unsaved copy, then reload.');
      await write(['libraries', 'models'], s => { s('models').put({ revision, text }, this.id); s('libraries').put({ ...record, updated: now }); });
      this.revision = revision;
      keepBackup(this.id, text, now).catch(console.warn);
      return { mode: 'direct', name: this.name };
    }
  }

  // ---- Library files (.ytnh) ---------------------------------------------------------------------------------
  class FileLibrary {
    constructor(record) {
      this.id = record.id; this.name = record.name; this.kind = 'file'; this.sqlite = true; this.web = true; this.file = true;
      this.syncLabel = record.unpublished ? LABEL.pending : LABEL.saved; this.syncDetail = FILE_DETAIL;
    }
    async fileHandle() { const record = await get('libraries', this.id); if (!record?.handle) throw new Error('“' + this.name + '” is no longer listed in this browser.'); return record.handle; }
    async queryPermission() { try { return await (await this.fileHandle()).queryPermission({ mode: 'readwrite' }); } catch { return 'denied'; } }
    async requestPermission() { return (await this.fileHandle()).requestPermission({ mode: 'readwrite' }); }
    async getFile() {
      const C = await core(), record = await get('libraries', this.id);
      if (!record) throw new Error('“' + this.name + '” is no longer listed in this browser.');
      const working = await get('working', this.id);
      let bytes = null, missing = false;
      try { bytes = await readFile(record.handle); }
      catch (error) {
        // Renamed, moved or removed: the copy kept in this browser still opens. Save then asks where the file is now.
        if (error.name !== 'NotFoundError' || !working) throw new Error('The library file “' + record.name + '” can’t be read: ' + (error.message || error.name));
        missing = true;
      }
      const seen = bytes && await fingerprint(bytes);
      closeSession(this.id);
      let session, conflict = false;
      if (working && (record.unpublished || missing)) {
        // Edits made here that aren't in the file yet: keep working on them.
        const repo = C.Repository.open(working.sqlite), objects = new Map();
        for (const o of await getAll('objects', textRange(this.id))) objects.set(o.hash, o.data);
        session = { repo, objects, inventory: repo.inventory(), head: repo.identity().head };
        conflict = !missing && !sameFingerprint(seen, record.base);
      } else {
        const pkg = await C.openPackage(bytes);
        session = { repo: pkg.repo, objects: pkg.objects, inventory: pkg.repo.inventory(), head: pkg.repo.identity().head };
        const sqlite = pkg.repo.export(), needed = await neededByBackups(this.id);
        const stored = await done((await idb()).transaction('objects').objectStore('objects').getAllKeys(textRange(this.id)));
        await write(['libraries', 'working', 'objects'], s => {
          s('working').put({ sqlite, head: session.head }, this.id);
          for (const key of stored) if (!needed.has(key[1]) && !pkg.objects.has(key[1])) s('objects').delete(key);
          for (const [hash, data] of pkg.objects) s('objects').put({ library: this.id, hash, data });
          s('libraries').put({ ...record, base: seen, baseRevision: session.head, libraryId: pkg.manifest.state.library, unpublished: false, opened: Date.now() });
        });
      }
      session.stored = session.head; sessions.set(this.id, session);
      this.name = record.name; this.conflict = conflict; this.missing = missing;
      this.syncLabel = missing ? LABEL.unreachable : conflict ? LABEL.conflict : record.unpublished ? LABEL.pending : LABEL.saved;
      if (missing) setTimeout(() => toast('“' + record.name + '” isn’t where it was. This is the copy kept in this browser' + (record.unpublished ? ', with your latest edits' : '') + '. Press Save to find the file.', 9000), 600);
      if (record.unpublished) update(this.id, { opened: Date.now() }).catch(() => {});
      return new File([JSON.stringify(session.repo.load())], record.name, { type: 'application/json' });
    }
    async saveModel(model) {
      const session = sessions.get(this.id);
      if (!session) throw new Error('Open this library again before saving.');
      const working = await get('working', this.id), record0 = await get('libraries', this.id);
      if (!record0) throw new Error(GONE);
      if (working && working.head !== session.stored) throw new Error('This library changed while open in another tab or window. Export your unsaved copy, then reload.');
      // `stored` is what the browser really holds: a write that failed (full storage) is tried again next time.
      session.head = await session.repo.save(model, session.head, await deviceId(), await filesFor(session, model));
      if (session.head === session.stored) return { mode: 'direct', name: this.name };
      const sqlite = session.repo.export(), now = Date.now(), record = await get('libraries', this.id) || record0;
      const unpublished = session.head !== record.baseRevision;
      await write(['working', 'libraries'], s => { s('working').put({ sqlite, head: session.head }, this.id); s('libraries').put({ ...record, unpublished, updated: now }); });
      session.stored = session.head;
      keepBackup(this.id, JSON.stringify(model), now).catch(console.warn);
      if (unpublished && !this.conflict) { setSync(this, LABEL.pending); schedulePublish(); }
      return { mode: 'direct', name: this.name };
    }
  }
  function setSync(handle, label) { handle.syncLabel = label; if (storage.handle === handle) paintSaveState(); }
  class ChangedElsewhere extends Error {}
  let publishing = null;
  // A picture or file that a note points to but whose data is gone (its note was pasted or undone after a reopen, or
  // text came from another library) must not stop the whole library from being saved. Its data is taken from another
  // library in this browser if one has it; otherwise the record is marked `lost` and the library is saved without it.
  async function settleMissingFiles(handle) {
    if (!db || storage.handle !== handle) return [];
    const C = await core(), objects = await objectsOf(handle), archives = [...(await archiveTextsOf(handle)).values()], lost = [];
    const live = [...db.items, ...Object.values(db.planner?.meetings || {})], seen = new Set(), added = []; let changed = false;
    for (const [kind, catalog, pattern] of [['image', 'imageAssets', /(?<![\w])assets\/([0-9a-f]{64})\.(gif|jpg|png|heif|webp|svg)(?![A-Za-z0-9])/g], ['attachment', 'fileAssets', /attachments\/([0-9a-f]{64})\.([a-z0-9]{1,10})(?![A-Za-z0-9])/g]]) {
      for (const [n, text] of [...live.map(x => String(x.content || '')), ...archives].entries()) for (const [whole, hash, extension] of text.matchAll(pattern)) {
        let meta = db[catalog]?.[hash];
        if (!meta && kind === 'attachment') continue;            // shown as a name only, and not needed by the file
        if (meta && meta.extension !== extension && n < live.length) { live[n].content = String(live[n].content).split(whole).join(whole.slice(0, -extension.length) + meta.extension); changed = true; }
        if (seen.has(kind + hash) || meta?.file) continue; seen.add(kind + hash);
        const data = objects.get(hash), good = async d => d && (!meta || d.length === meta.bytes) && await C.digest(d) === hash;
        if (meta && await good(data)) continue;
        let found = await good(data) ? data : null;
        if (!found) for (const l of await libraries()) { const o = await get('objects', [l.id, hash]); if (o && await good(o.data)) { found = o.data; break; } }
        const catalogNow = db[catalog] ??= {}, name = meta?.name || (kind === 'image' ? 'Picture' : 'Attachment');
        if (found) { added.push([hash, found]); objects.set(hash, found); sessions.get(handle.id)?.objects.set(hash, found); if (!meta) { catalogNow[hash] = { extension, bytes: found.length, name }; changed = true; } continue; }
        catalogNow[hash] = { extension, bytes: 0, ...meta, name, file: AttachmentFolder.fileName(name, meta?.extension || extension), lost: true }; lost.push(name); changed = true;
      }
    }
    if (added.length) await write(['objects'], s => { for (const [hash, data] of added) s('objects').put({ library: handle.id, hash, data }); });
    if (changed) { markDirty(); await flush(); }
    if (lost.length) toast((lost.length === 1 ? '“' + lost[0] + '” is' : lost.length + ' files are') + ' missing from this library. Everything else is saved; the note shows what is missing.', 9000);
    return lost;
  }
  // Writes bytes to a picked file and reads them back. A refusal by the browser is an error to show, not a cancel.
  async function writeOut(fileHandle, bytes) {
    const C = await core();
    try {
      const stream = await fileHandle.createWritable();
      try { await stream.write(bytes); await stream.close(); } catch (error) { try { await stream.abort(); } catch {} throw error; }
    } catch (error) { throw new Error('The browser could not write “' + fileHandle.name + '”: ' + (error.message || error.name)); }
    const there = await readFile(fileHandle);
    if (there.length !== bytes.length || await C.digest(there) !== await C.digest(bytes)) throw new Error('“' + fileHandle.name + '” is not complete after saving (' + there.length + ' of ' + bytes.length + ' bytes).');
  }
  // Writes the working copy to the library file. Without `interactive`, never asks for permission.
  async function publish(handle, { interactive = false } = {}) {
    if (publishing) { await publishing.catch(() => {}); }
    const run = (async () => {
      const C = await core(), record = await get('libraries', handle.id), session = sessions.get(handle.id);
      if (!record || !session) return false;
      if (!record.unpublished && !handle.missing) { handle.conflict = false; setSync(handle, LABEL.saved); return true; }
      let permission = await record.handle.queryPermission({ mode: 'readwrite' });
      if (permission !== 'granted') {
        if (!interactive) return false;
        permission = await record.handle.requestPermission({ mode: 'readwrite' });
        if (permission !== 'granted') throw new Error('YTNH needs your permission to save to “' + record.name + '”. Your changes are kept in this browser.');
      }
      let current;
      try { current = await readFile(record.handle); } catch (error) { handle.missing = true; setSync(handle, LABEL.unreachable); throw Object.assign(new Error('The library file “' + record.name + '” isn’t where it was. Your work is kept in this browser. If the file was renamed or moved, choose Find File…; otherwise save to a new file with Save As….'), { missing: true }); }
      handle.missing = false;
      // An empty file holds nobody's work (an earlier save stopped, or a sync service left it): write it again.
      if (current.length && !sameFingerprint(await fingerprint(current), record.base)) { handle.conflict = true; setSync(handle, LABEL.conflict); throw new ChangedElsewhere('The library file changed outside YTNH after it was opened here.'); }
      await settleMissingFiles(handle);
      session.repo.mergeHistory(record.baseRevision);
      const head = session.head, pkg = await C.writePackage(session.repo, session.objects);
      await writeOut(record.handle, pkg.bytes);
      const fresh = await get('libraries', handle.id);
      await write(['libraries'], s => s('libraries').put({ ...fresh, base: pkg.fingerprint, baseRevision: head, unpublished: session.head !== head }));
      handle.conflict = false;
      setSync(handle, session.head !== head ? LABEL.pending : LABEL.saved);
      return true;
    })();
    publishing = run;
    try { return await run; } finally { if (publishing === run) publishing = null; }
  }
  let publishTimer = null;
  function schedulePublish() {
    clearTimeout(publishTimer);
    publishTimer = setTimeout(() => { const h = storage.handle; if (h?.file && !h.conflict) publish(h).catch(error => { if (!(error instanceof ChangedElsewhere)) console.warn(error); }); }, PUBLISH_AFTER);
  }
  // Save: write the working copy to the file, and settle a conflict with Keep Both or Save As….
  async function saveToFile(handle, { closing = false } = {}) {
    for (;;) {
      try { return await publish(handle, { interactive: true }); }
      catch (error) {
        if (error.name === 'AbortError') return false;
        const changed = error instanceof ChangedElsewhere;
        const reply = changed
          ? await ask('Library changed on another computer', 'The library file was saved somewhere else (another computer, the desktop app or another browser window) after you opened it here. Keep Both first downloads a copy of that file, then copies the items changed there into a “Conflicting changes” branch, adds its meetings, time blocks, Areas and fields, and saves everything to the library file. Save As… keeps the two files apart.', [['cancel', closing ? 'Cancel' : 'Not Now'], ['saveas', 'Save As…'], ['keepboth', 'Keep Both', true]])
          : await ask('Library file was not saved', error.message, [['cancel', 'Cancel'], ['saveas', 'Save As…'], ...(error.missing ? [['find', 'Find File…', true]] : [['retry', 'Retry', true]])]);
        if (reply.choice === 'find') { try { await findLibraryFile(handle); } catch (failure) { if (failure.name !== 'AbortError') toast(failure.message, 7000); } }
        if (reply.choice === 'cancel') return false;
        if (reply.choice === 'saveas') return saveAs().then(() => true);
        if (reply.choice === 'keepboth') { try { await keepBoth(handle); } catch (failure) { if (failure.name === 'AbortError') return false; toast(failure.message); return false; } }
      }
    }
  }
  const GONE = 'This library was opened again or removed in another tab. Save a copy with Save As… or Export as JSON…, then reload.';
  // The library's file under its new name or place.
  async function findLibraryFile(handle) {
    const [picked] = await window.showOpenFilePicker({ types: YTNH_TYPES, id: 'ytnh-library' }), record = await get('libraries', handle.id);
    if (!record) throw new Error(GONE);
    const pkg = await (await core()).openPackage(await readFile(picked));
    try { if (record.libraryId && pkg.manifest.state.library !== record.libraryId) throw new Error('“' + picked.name + '” is a different library. Choose the file this library was saved to.'); } finally { pkg.repo.close(); }
    for (const l of await libraries()) if (l.kind === 'file' && l.id !== handle.id && await l.handle.isSameEntry(picked).catch(() => false)) throw new Error('“' + picked.name + '” is already in your list. Open it from Open Library.');
    await update(handle.id, { handle: picked, name: picked.name });
    handle.name = picked.name; handle.missing = false; if (storage.handle === handle) storage.name = picked.name; paintSaveState();
  }
  async function keepBoth(handle) {
    const C = await core(), record = await get('libraries', handle.id), session = sessions.get(handle.id);
    if (!record || !session) throw new Error(GONE);
    const bytes = await readFile(record.handle), pkg = await C.openPackage(bytes);
    try {
      if (record.libraryId && pkg.manifest.state.library !== record.libraryId) throw new Error('The library file now holds a different library. Use Save As… to keep your work in a new file.');
      const changed = record.baseRevision ? pkg.repo.itemsChangedSince(record.baseRevision) : null;
      const added = [];
      for (const [hash, data] of pkg.objects) if (!session.objects.has(hash)) { session.objects.set(hash, data); added.push([hash, data]); }
      if (added.length) await write(['objects'], s => { for (const [hash, data] of added) s('objects').put({ library: handle.id, hash, data }); });
      if (storage.handle !== handle) throw cancel();
      const kept = download(safeName(handle.name) + ' (' + conflictCopyLabel() + ').ytnh', bytes, 'application/octet-stream');
      const merged = mergeOtherComputer(db, pkg.repo.load(), changed, pkg.fingerprint.sha256);
      if (merged.any) render();
      await flush();
      await update(handle.id, { base: pkg.fingerprint, unpublished: true });
      handle.conflict = false;
      toast(mergedText(merged) + ' The other file is in your downloads as “' + kept + '”.', 9000);
    } finally { pkg.repo.close(); }
  }
  async function recordFor(fileHandle) {
    for (const l of await libraries()) if (l.kind === 'file' && await l.handle.isSameEntry(fileHandle).catch(() => false)) return l;
    return null;
  }
  // A file this browser already knows: its edits and earlier versions stay. Returns the library to open, or null
  // when the file now holds another library (edits of the old one are then kept as a library in this browser).
  async function reopenKnown(known, fileHandle, pkg) {
    if (known.libraryId && known.libraryId !== pkg.manifest.state.library) {
      if (known.unpublished) {
        const working = await get('working', known.id), C = await core();
        if (working) {
          const repo = C.Repository.open(working.sqlite);
          try {
            const objects = new Map((await getAll('objects', textRange(known.id))).map(o => [o.hash, o.data])), archives = new Map();
            for (const [id, [hash]] of Object.entries(repo.inventory())) if (objects.has(hash)) archives.set(id, new TextDecoder().decode(objects.get(hash)));
            const kept = await createBrowserLibrary(repo.load(), safeName(known.name) + ' (unsaved edits)', archives, objects);
            await ask('This file now holds another library', 'Edits of the library it held before were never saved to it. They are kept in this browser as “' + kept.name + '”; open them from Open Library.', [['ok', 'OK', true]]);
          } finally { repo.close(); }
        }
      }
      return null;
    }
    await update(known.id, { handle: fileHandle, name: fileHandle.name });
    if (known.unpublished) {
      const reply = await ask('This browser has unsaved edits for “' + fileHandle.name + '”', 'They were made here and aren’t in the file yet. Continue with them, or open the file as it is. Your edits are then kept as an earlier version (Restore Earlier Version…).', [['cancel', 'Cancel'], ['file', 'Open the File’s Version'], ['mine', 'Continue With My Edits', true]]);
      if (reply.choice === 'cancel') throw cancel();
      if (reply.choice === 'file') {
        const working = await get('working', known.id);
        if (working) {
          const repo = (await core()).Repository.open(working.sqlite);
          try { const inventory = repo.inventory(); await write(['backups'], s => s('backups').put({ library: known.id, savedAt: Date.now(), text: JSON.stringify(repo.load()), inventory })); } finally { repo.close(); }
        }
        await update(known.id, { unpublished: false });
      }
    }
    return new FileLibrary(await get('libraries', known.id));
  }
  async function rememberFile(handle, session, fp, extra = {}) {
    const old = await recordFor(handle), earlier = old ? await backups(old.id) : [];
    const keep = old ? await getAll('objects', textRange(old.id)) : [], needed = old ? await neededByBackups(old.id) : new Set();
    if (old) await forgetRecord(old.id);
    const now = Date.now(), record = { id: newId(), kind: 'file', name: handle.name, handle, created: now, updated: now, opened: now, base: fp, baseRevision: session.head, libraryId: session.repo.identity().id, unpublished: false, ...extra };
    const sqlite = session.repo.export();
    await write(['libraries', 'working', 'objects'], s => {
      s('libraries').put(record); s('working').put({ sqlite, head: session.head }, record.id);
      for (const o of keep) if (needed.has(o.hash)) s('objects').put({ ...o, library: record.id });
      for (const [hash, data] of session.objects) s('objects').put({ library: record.id, hash, data });
    });
    if (earlier.length) await write(['backups'], s => { for (const b of earlier) s('backups').put({ ...b, library: record.id }); }); // Save As over the same file
    session.stored = session.head; sessions.set(record.id, session);
    askToPersist();
    return new FileLibrary(record);
  }
  async function writeNewFile(fileHandle, session) {
    const C = await core(), pkg = await C.writePackage(session.repo, session.objects);
    await writeOut(fileHandle, pkg.bytes);
    return pkg.fingerprint;
  }
  async function forgetRecord(id) {
    closeSession(id);
    await write(['libraries', 'models', 'backups', 'archives', 'working', 'objects'], s => {
      s('libraries').delete(id); s('models').delete(id); s('working').delete(id);
      s('backups').delete(range(id)); s('archives').delete(textRange(id)); s('objects').delete(textRange(id));
    });
    if (await get('meta', 'last') === id) await write(['meta'], s => s('meta').delete('last'));
  }

  // ---- Dialogs -----------------------------------------------------------------------------------------------
  function ask(title, message, buttons, { field, value = '', choices } = {}) {
    return new Promise(resolve => {
      const dialog = document.createElement('dialog'); dialog.className = 'libraryDialog';
      const heading = document.createElement('h3'); heading.textContent = title;
      const text = document.createElement('p'); text.textContent = message;
      dialog.append(heading, text);
      let input = null;
      if (choices) {
        input = document.createElement('select'); input.className = 'field libraryChoice'; input.setAttribute('aria-label', title);
        for (const [v, label] of choices) { const o = document.createElement('option'); o.value = v; o.textContent = label; input.append(o); }
        dialog.append(input);
      } else if (field) {
        const label = document.createElement('label'); label.textContent = field;
        input = document.createElement('input'); input.className = 'field'; input.autocomplete = 'off'; input.value = value;
        label.append(input); dialog.append(label);
      }
      const actions = document.createElement('div'); actions.className = 'modalactions';
      const finish = choice => { const v = input ? input.value.trim() : ''; dialog.close(); dialog.remove(); resolve({ choice, value: v }); };
      for (const [choice, caption, primary] of buttons) {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = caption; if (primary) b.className = 'primary';
        b.onclick = () => finish(choice); actions.append(b);
      }
      dialog.append(actions);
      dialog.addEventListener('cancel', e => { e.preventDefault(); finish('cancel'); });
      dialog.onkeydown = e => {
        e.stopPropagation();
        if (e.key === 'Enter' && input && e.target === input) { e.preventDefault(); const p = buttons.find(b => b[2]); if (p) finish(p[0]); }
      };
      document.body.append(dialog); dialog.showModal();
      (input || actions.querySelector('.primary') || actions.lastElementChild).focus();
      if (input?.select) input.select();
    });
  }
  const dateLabel = ms => new Date(ms).toLocaleString('en-GB', { hourCycle: 'h23', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(/\bSept\b/, 'Sep');
  function download(name, data, type = 'application/json') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    return name;
  }
  const safeName = s => String(s || 'Library').replace(/\.ytnh$/i, '').replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Library';
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function pickFile(accept) {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input'); input.type = 'file'; input.accept = accept; input.hidden = true;
      input.onchange = () => { const f = input.files?.[0]; input.remove(); f ? resolve(f) : reject(cancel()); };
      input.oncancel = () => { input.remove(); reject(cancel()); };
      document.body.append(input); input.click();
    });
  }

  // ---- Opening, switching and saving -------------------------------------------------------------------------
  let busy = false;
  async function exclusive(task) {
    if (busy) throw new Error('Finish the current library operation first.');
    busy = true;
    try { return await task(); } finally { busy = false; }
  }
  const report = error => { if (error?.name !== 'AbortError') toast(error.message); };
  async function flush() {
    flushPendingInputs(); if (savePromise) await savePromise;
    if (dirty && storage.handle?.web && (!await requestDatabaseSave({ manual: true }) || dirty)) throw new Error('The library could not be saved. Your pending edits are still here.');
  }
  // Save the open library (and its file) before switching; without one, unsaved work needs the usual confirmation.
  async function beforeSwitch() {
    if (fileOperationBusy || archiveOperationBusy) { toast('Finish the current file operation first.'); return false; }
    if (!db) return true;
    flushPendingInputs();
    if (storage.handle?.web) {
      if (dirty && !(await requestDatabaseSave({ manual: true }) && !dirty)) return allowDatabaseSwitch();
      if (storage.handle.file) await saveToFile(storage.handle);   // its edits stay in the working copy either way
      return true;
    }
    return allowDatabaseSwitch();
  }
  async function activate(handle, message) {
    const previous = storage.handle;
    const file = await handle.getFile(), text = await file.text(), model = migrateDatabase(JSON.parse(text));
    storage.handle = handle; storage.name = handle.name; storage.lastLoadedText = text;
    installDatabase(model, !!model.__migratedFromSchema);
    await rememberLastFile();
    paintSaveState();
    if (previous?.file && previous.id !== handle.id) closeSession(previous.id);
    if (message) toast(message);
  }
  async function readModelFile(file) {
    if (file.size > 256 * 1048576) throw new Error('This file is too large to import.');
    let model;
    try { model = migrateDatabase(JSON.parse(await file.text())); } catch (error) { throw new Error('“' + file.name + '” is not a YTNH library export: ' + error.message); }
    if (!model || !Array.isArray(model.items)) throw new Error('“' + file.name + '” is not a YTNH library export.');
    delete model.__migratedFromSchema;
    return model;
  }
  async function importJson() {
    const file = await pickFile('.json,application/json'), model = await readModelFile(file);
    const suggested = file.name.replace(/\.json$/i, '') === 'library' ? 'Imported library' : file.name;
    // A JSON export has no cold archives: items that are only in those can't come along.
    const cold = model.archiveIndex?.length || 0;
    if (cold) {
      model.archiveIndex = []; const ids = new Set(model.items.map(i => i.id)), p = model.planner;
      if (p) { for (const k of ['sessions', 'rules']) for (const [id, r] of Object.entries(p[k] || {})) if (!ids.has(r.item)) delete p[k][id]; for (const m of Object.values(p.meetings || {})) if (m.parent && !ids.has(m.parent)) m.parent = null; }
    }
    const reply = await ask('Import library', 'Copy “' + file.name + '” into this browser as a new library. The file itself is not changed.' + (cold ? ' ' + cold + ' cold-archived item' + (cold === 1 ? ' is' : 's are') + ' not in it and will be missing from the copy.' : ''), [['cancel', 'Cancel'], ['import', 'Import', true]], { field: 'Name', value: await uniqueName(suggested) });
    if (reply.choice !== 'import') throw cancel();
    return createBrowserLibrary(model, reply.value || suggested);
  }
  // Chrome and Edge: open a .ytnh file and keep working in it.
  async function openLibraryFile() {
    const [fileHandle] = await window.showOpenFilePicker({ types: YTNH_TYPES, excludeAcceptAllOption: false, id: 'ytnh-library' });
    try { await fileHandle.requestPermission({ mode: 'readwrite' }); } catch {}
    const C = await core(), bytes = await readFile(fileHandle), pkg = await C.openPackage(bytes), known = await recordFor(fileHandle);
    if (known) {
      let again; try { again = await reopenKnown(known, fileHandle, pkg); } catch (error) { pkg.repo.close(); throw error; }
      if (again) { pkg.repo.close(); return again; }
      await forgetRecord(known.id);
    }
    const session = { repo: pkg.repo, objects: pkg.objects, inventory: pkg.repo.inventory(), head: pkg.repo.identity().head };
    return rememberFile(fileHandle, session, pkg.fingerprint, { libraryId: pkg.manifest.state.library });
  }
  // Other browsers: copy a .ytnh file into the browser.
  async function importLibraryFile() {
    const file = await pickFile('.ytnh'), C = await core();
    const pkg = await C.openPackage(new Uint8Array(await file.arrayBuffer()));
    try {
      const model = pkg.repo.load(), inventory = pkg.repo.inventory(), archives = new Map();
      for (const [archiveId, [hash]] of Object.entries(inventory)) archives.set(archiveId, new TextDecoder().decode(pkg.objects.get(hash)));
      const reply = await ask('Open library file', 'This browser can’t save back to files, so “' + file.name + '” is copied into the browser. To update a library file from here, use Chrome or Edge, or bring it back with Save As….', [['cancel', 'Cancel'], ['import', 'Copy Into Browser', true]], { field: 'Name', value: await uniqueName(file.name) });
      if (reply.choice !== 'import') throw cancel();
      return createBrowserLibrary(model, reply.value || file.name, archives, pkg.objects);
    } finally { pkg.repo.close(); }
  }
  const openFileLabel = canPickFiles ? 'Open File…' : 'Open .ytnh File…';
  async function openLibrary() {
    if (!await beforeSwitch()) return;
    const list = await libraries(), current = storage.handle?.id || '';
    const others = list.filter(l => l.id !== current);
    const label = l => l.kind === 'file' ? l.name + ' · library file' : l.name + ' · in this browser, saved ' + dateLabel(l.updated);
    const reply = others.length
      ? await ask('Open Library', 'Open a library file, or one of the libraries this browser knows.', [['file', openFileLabel], ['import', 'Import JSON…'], ['cancel', 'Cancel'], ['open', 'Open', true]], { choices: others.map(l => [l.id, label(l)]) })
      : await ask('Open Library', 'Open a library file (.ytnh) saved by YTNH on any computer, or import one exported with Export as JSON….', [['cancel', 'Cancel'], ['new', 'New Library…'], ['import', 'Import JSON…'], ['file', openFileLabel, true]]);
    if (reply.choice === 'cancel') return;
    if (reply.choice === 'new') return newLibraryDialog(true);
    let handle;
    if (reply.choice === 'import') handle = await importJson();
    else if (reply.choice === 'file') handle = canPickFiles ? await openLibraryFile() : await importLibraryFile();
    else { const r = others.find(l => l.id === reply.value); if (r.kind === 'file') await r.handle.requestPermission({ mode: 'readwrite' }); handle = handleFor(r); }
    await activate(handle, 'Opened ' + handle.name);
  }
  const handleFor = record => record.kind === 'file' ? new FileLibrary(record) : new BrowserLibrary(record);
  async function newLibraryDialog(checked = false) {
    if (!checked && !await beforeSwitch()) return;
    const buttons = [['cancel', 'Cancel'], ...(canPickFiles ? [['file', 'Save as File…']] : []), ['create', 'Keep in Browser', true]];
    const reply = await ask('New Library', canPickFiles ? 'Keep the new library in this browser, or save it as a library file (.ytnh) that the desktop app and other computers can open too.' : 'The library is kept in this browser on this computer.', buttons, { field: 'Name', value: await uniqueName('My Library') });
    if (reply.choice === 'cancel') return;
    const handle = reply.choice === 'file' ? await createLibraryFile(createEmptyDatabase(), reply.value || 'My Library') : await createBrowserLibrary(createEmptyDatabase(), reply.value);
    await activate(handle, 'Created ' + handle.name);
  }
  const pickNewLibrary = name => window.showSaveFilePicker({ suggestedName: safeName(name) + '.ytnh', types: YTNH_TYPES, id: 'ytnh-library' });
  async function createLibraryFile(model, name, archives = new Map(), objects = new Map(), fileHandle = null) {
    fileHandle ??= await pickNewLibrary(name);
    let session = null;
    try { session = await buildRepository(model, archives, objects); return await rememberFile(fileHandle, session, await writeNewFile(fileHandle, session)); }
    catch (error) {
      session?.repo.close();
      // The picker has already made the file: don't leave an empty one that looks like a saved library.
      try { if (!(await fileHandle.getFile()).size) await fileHandle.remove?.(); } catch {}
      await ask('The library file was not saved', (error.message || error.name) + '\n\nNothing is lost: your library is still open here. Keep this window open and save a copy of your notes with Export as JSON… until saving works again.', [['ok', 'OK', true]]);
      throw cancel();
    }
  }
  // Save As…: the current library into a new library file (Chrome, Edge) or a downloaded copy (other browsers).
  async function saveAs() {
    const handle = storage.handle; if (!handle?.web || !db) throw new Error('Open a library first.');
    try { await flush(); } catch { flushPendingInputs(); } // a failed save must not block writing a fresh copy
    if (!canPickFiles) await settleMissingFiles(handle);
    const fileHandle = canPickFiles ? await pickNewLibrary(handle.name) : null; // first, while the click still counts
    if (fileHandle) await settleMissingFiles(handle);
    const archives = await archiveTextsOf(handle), objects = await objectsOf(handle);
    if (!canPickFiles) { await downloadPackage(handle.name, db, archives, objects); toast('The library file is in your downloads'); return; }
    const next = await createLibraryFile(db, handle.name, archives, objects, fileHandle);
    const old = handle;
    await activate(next, 'Saved as ' + next.name);
    if (old.file) closeSession(old.id);
  }
  async function downloadPackage(name, model, archives, objects) {
    const session = await buildRepository(model, archives, objects);
    try { const pkg = await (await core()).writePackage(session.repo, session.objects); return download(safeName(name) + ' ' + today() + '.ytnh', pkg.bytes, 'application/octet-stream'); }
    finally { session.repo.close(); }
  }
  async function exportJson(handle = storage.handle, model = db) {
    if (!handle?.web || !model) throw new Error('Open a library first.');
    try { await flush(); } catch { flushPendingInputs(); } // the way out when saving fails, so it must not need a save
    return download(safeName(handle.name) + ' ' + today() + '.json', JSON.stringify(model, null, 2));
  }
  // JSON holds the text of everything, but no files. Says which, and offers the complete copy.
  async function afterJsonExport() {
    const n = o => Object.keys(o || {}).length, count = (k, one, many) => k ? k + ' ' + (k === 1 ? one : many) : '';
    const left = [count(n(db.imageAssets), 'picture', 'pictures'), count(n(db.fileAssets), 'attached file', 'attached files'), count(new Set((db.archiveIndex || []).map(e => e.archiveId || e.archiveFile)).size, 'cold archive', 'cold archives')].filter(Boolean);
    if (!left.length) { toast('JSON export saved to your downloads'); return; }
    const reply = await ask('JSON export saved', 'It holds the text of all items, but not ' + left.join(', ').replace(/, ([^,]*)$/, ' and $1') + '. For a complete copy that opens in YTNH, download a library file too.', [['ok', 'Done'], ['full', 'Download Complete Copy', true]]);
    if (reply.choice === 'full') { await settleMissingFiles(storage.handle); await downloadPackage(safeName(storage.handle.name) + ' complete', db, await archiveTextsOf(storage.handle), await objectsOf(storage.handle)); toast('The complete copy is in your downloads'); }
  }
  async function restoreEarlier() {
    const handle = storage.handle; if (!handle?.web) return;
    await flush();
    const list = await backups(handle.id);
    if (!list.length) { toast('No earlier versions are kept yet.'); return; }
    const reply = await ask('Restore Earlier Version', 'Go back to an earlier state of “' + handle.name + '”. This browser keeps the last ' + KEEP_BACKUPS + ', one every ten minutes while you work, and one a day for the month before. Your current state is kept first, so you can return to it.', [['cancel', 'Cancel'], ['restore', 'Restore', true]], { choices: list.map(b => [String(b.savedAt), dateLabel(b.savedAt)]) });
    if (reply.choice !== 'restore') return;
    const chosen = list.find(b => String(b.savedAt) === reply.value); if (!chosen) return;
    if (handle.file) {
      // Its cold archives and files come back with it. Refuse while nothing has changed if an archive is gone.
      const session = sessions.get(handle.id), C = await core(), model = JSON.parse(chosen.text), names = [...C.archiveNames(model).keys()];
      const stored = new Map((await getAll('objects', textRange(handle.id))).map(o => [o.hash, o.data])), known = { ...(chosen.inventory || {}), ...session.inventory };
      if (names.some(id => !known[id] || !(session.objects.has(known[id][0]) || stored.has(known[id][0])))) throw new Error('This version can’t be restored: a cold archive it needs is no longer kept here. Nothing was changed.');
      for (const id of names) session.inventory[id] = known[id];
      for (const hash of [...fileRefs(chosen.text), ...names.map(id => known[id][0])]) if (!session.objects.has(hash) && stored.has(hash)) session.objects.set(hash, stored.get(hash));
    }
    await keepBackup(handle.id, JSON.stringify(db), Date.now(), true);
    if (handle.file) {
      // A file library keeps its history: the earlier state becomes a new revision.
      installDatabase(migrateDatabase(JSON.parse(chosen.text)), true);
      await flush();
      toast('Restored the version from ' + dateLabel(chosen.savedAt));
      return;
    }
    const stored = await get('models', handle.id);
    if (stored.revision !== handle.revision) throw new Error('This library changed in another tab or window. Reload first.');
    await write(['models'], s => s('models').put({ revision: newId(), text: chosen.text }, handle.id));
    await activate(handle, 'Restored the version from ' + dateLabel(chosen.savedAt));
  }
  async function renameLibrary() {
    const handle = storage.handle; if (!handle?.web || handle.file) { toast('Open a library kept in this browser first.'); return; }
    const reply = await ask('Rename Library', 'A new name for “' + handle.name + '” in this browser.', [['cancel', 'Cancel'], ['rename', 'Rename', true]], { field: 'Name', value: handle.name });
    if (reply.choice !== 'rename' || !reply.value || reply.value === handle.name) return;
    const name = await uniqueName(reply.value);
    await update(handle.id, { name });
    handle.name = name; storage.name = name; paintSaveState(); toast('Renamed to ' + name);
  }
  async function deleteLibrary() {
    const handle = storage.handle; if (!handle?.web) { toast('Open a library first.'); return; }
    if (handle.file) {
      await flush();
      const record = await get('libraries', handle.id);
      if (record.unpublished && !await saveToFile(handle)) {
        if (!await appConfirm('Forget “' + handle.name + '” without saving?', 'Edits made here aren’t in the library file yet. Forgetting the library deletes them from this browser. This can’t be undone.', 'Forget Without Saving')) return;
      } else if (!await appConfirm('Forget “' + handle.name + '” in this browser?', 'YTNH removes its working copy, its earlier versions and its place in Open Library from this browser. The library file itself is not touched; open it again with Open File….', 'Forget')) return;
    } else if (!await appConfirm('Delete “' + handle.name + '” from this browser?', 'The library, its earlier versions and its cold archives are deleted from this browser. This can’t be undone. Export as JSON… or Save As… first if you want a copy.', 'Delete Library')) return;
    await forgetRecord(handle.id);
    storage.handle = null; markClean(); location.reload();
  }
  async function restoreColdArchive() {
    const handle = storage.handle; if (!handle?.web) return;
    await flush();
    const files = new Map((db.archiveIndex || []).map(e => [e.archiveId || e.archiveFile, e.archiveFile]));
    if (!files.size) { toast('This library has no cold archives.'); return; }
    const reply = await ask('Restore Cold Archive', 'Choose an archive to restore.', [['cancel', 'Cancel'], ['restore', 'Restore', true]], { choices: [...files.entries()] });
    if (reply.choice !== 'restore') return;
    const text = (await archiveTextsOf(handle)).get(reply.value);
    if (text === undefined) throw new Error('This archive is not kept with the library.');
    if (await restoreColdArchiveFile(new File([text], files.get(reply.value)))) { render(); await flush(); }
  }
  async function itemHistory(item) {
    const handle = storage.handle; if (!handle?.web) return [];
    const out = []; let last = null;
    for (const b of await backups(handle.id)) {
      let found; try { found = JSON.parse(b.text).items?.find(i => i.id === item); } catch { continue; }
      if (!found) continue;
      const key = JSON.stringify([found.title, found.content, found.status, !!found.archived]);
      if (key === last) continue; last = key;
      out.push({ backup: String(b.savedAt), savedAt: b.savedAt, title: found.title || '', content: found.content || '', status: found.status || '', updatedAt: found.updatedAt || '', archived: !!found.archived });
    }
    return out;
  }
  function addMenu(label, run, id, slot = 'libraryToolsMenu') {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (id) b.id = id;
    const anchor = slot === 'afterSave' ? document.getElementById('saveFile') : null;
    if (anchor) anchor.after(b); else document.getElementById(slot).append(b);
    b.onclick = () => { $('appMenu').open = false; exclusive(run).catch(report); };
    return b;
  }
  function setup() {
    $('openFile').onclick = () => exclusive(openLibrary).catch(report);
    $('newFile').onclick = () => exclusive(() => newLibraryDialog()).catch(report);
    $('saveFile').onclick = async () => {
      if (!await requestDatabaseSave({ manual: true }) && dirty) return;
      const h = storage.handle;
      if (h?.file) exclusive(() => saveToFile(h)).catch(report);
    };
    addMenu('Save As…', saveAs, 'saveAsFile', 'afterSave');
    addMenu('Attachment Folder…', async () => { AttachmentFolder.show().catch(report); }, 'attachmentFolder');
    addMenu('Import JSON…', async () => { if (!await beforeSwitch()) return; const handle = await importJson(); await activate(handle, 'Imported ' + handle.name); }, 'importJson');
    addMenu('Export as JSON…', async () => { await exportJson(); await afterJsonExport(); }, 'exportJson');
    const restore = addMenu('Restore Earlier Version…', restoreEarlier, 'restoreBackup');
    const archive = addMenu('Restore Cold Archive…', restoreColdArchive, 'restoreColdArchive');
    const rename = addMenu('Rename Library…', renameLibrary, 'renameLibrary');
    const remove = addMenu('Delete Library from This Browser…', deleteLibrary, 'forgetLibrary');
    $('appMenu').addEventListener('toggle', () => {
      const h = storage.handle, open = !!h?.web;
      restore.hidden = remove.hidden = !open;
      rename.hidden = !open || !!h.file;
      remove.textContent = h?.file ? 'Forget This Library in This Browser…' : 'Delete Library from This Browser…';
      archive.hidden = !open || !db?.archiveIndex?.length;
    });
  }

  // Leaving the page: save what's pending, and ask only when something can't be saved in time.
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden' || !db || !storage.handle?.web) return;
    const h = storage.handle;
    (async () => {
      if (typeof autosaveEnabled !== 'undefined' && autosaveEnabled) { flushPendingInputs(); if (dirty) await requestDatabaseSave(); }
      if (h.file && !h.conflict) await publish(h);
    })().catch(console.warn);
  });
  window.addEventListener('beforeunload', event => {
    if (!db) return;
    const pendingFile = storage.handle?.file && /pending|changed elsewhere|unavailable/.test(storage.handle.syncLabel);
    if (dirty || savePromise || pendingFile) { if (dirty && storage.handle?.web && autosaveEnabled) void requestDatabaseSave(); event.preventDefault(); event.returnValue = ''; }
  });
  // New Note and New Todo: Alt+N and Alt+T, since the browser keeps Ctrl/⌘+N and +T for windows and tabs.
  window.addEventListener('keydown', e => {
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing || e.getModifierState?.('AltGraph') || (e.code !== 'KeyN' && e.code !== 'KeyT')) return;
    if (!db || document.querySelector('#modalbg.open,dialog[open]')) return;
    const t = e.target, typing = t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName || '');
    if (typing && typeof IS_MAC !== 'undefined' && IS_MAC) return;   // Option+N and Option+T type characters on a Mac
    e.preventDefault(); e.stopPropagation();
    if (!e.repeat) quickCreateRoot(e.code === 'KeyN' ? 'Note' : 'Todo');
  }, true);
  // Same overlay scrollbars as the Windows desktop app (WebView2 is the engine Edge uses).
  window.addEventListener('DOMContentLoaded', () => {
    if (!/win/i.test(navigator.userAgentData?.platform || navigator.platform)) return;
    document.body.classList.add('windows-desktop'); const timers = new WeakMap();
    document.addEventListener('scroll', e => { const el = e.target; if (!(el instanceof Element)) return; el.classList.add('is-scrolling'); clearTimeout(timers.get(el)); timers.set(el, setTimeout(() => el.classList.remove('is-scrolling'), 800)); }, true);
  });

  // ---- Opening pictures and attached files -------------------------------------------------------------------
  // A browser can't start Word or Excel. What it can show (PDF, pictures, text, audio, video) opens in a new tab.
  // Anything else goes to one folder you choose once (Edge, Chrome): one copy per file, rewritten only when the
  // library's file is different, and its name copied. A copy you edited there can be taken back
  // into the library. Browsers without folder access download it.
  const VIEWABLE = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', txt: 'text/plain;charset=utf-8', md: 'text/plain;charset=utf-8', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm' };
  const canPickFolder = typeof window.showDirectoryPicker === 'function';
  async function managedBytes(handle, hash) {
    const C = await core(), data = (await objectsOf(handle)).get(hash);
    if (!data || await C.digest(data) !== hash) throw new Error('This file is missing from the library or damaged.');
    return data;
  }
  function fileNameFor(meta, fallback) {
    let name = String(meta.name || fallback).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/[. ]+$/, '').trim().slice(0, 150) || fallback;
    const ext = String(meta.extension || '').toLowerCase();
    if (ext && !name.toLowerCase().endsWith('.' + ext)) name += '.' + ext;
    return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? '_' + name : name;
  }
  const numbered = (name, n) => { const dot = name.lastIndexOf('.'); return dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`; };
  async function fileFolder() {
    let folder = await get('meta', 'fileFolder');
    if (folder && await folder.handle.queryPermission({ mode: 'readwrite' }) !== 'granted' && await folder.handle.requestPermission({ mode: 'readwrite' }) !== 'granted') folder = null;
    if (folder) return folder;
    const first = await ask('Where should attached files open?', 'The browser can’t open Word, Excel and other files in their app directly. Choose a folder, such as Documents\\YTNH files, and YTNH keeps one copy of each attached file you open there. You open it from there; YTNH copies its name, so you can find it quickly.', [['cancel', 'Cancel'], ['choose', 'Choose Folder…', true]]);
    if (first.choice !== 'choose') throw cancel();
    const handle = await window.showDirectoryPicker({ id: 'ytnh-files', mode: 'readwrite', startIn: 'documents' });
    const reply = await ask('The folder’s path', 'The browser doesn’t tell YTNH where “' + handle.name + '” is. Paste the folder’s full path here if you want YTNH to show it when you open a file; the file’s name, without the path, is then copied. You can leave it empty.', [['skip', 'Skip'], ['save', 'Save', true]], { field: 'Folder path' });
    folder = { handle, path: reply.choice === 'save' ? reply.value.replace(/[\\/]+$/, '') : '' };
    await write(['meta'], s => s('meta').put(folder, 'fileFolder'));
    return folder;
  }
  async function readCopy(dir, name) {
    try { return new Uint8Array(await (await (await dir.getFileHandle(name)).getFile()).arrayBuffer()); } catch (error) { if (error.name === 'NotFoundError' || error.name === 'TypeMismatchError') return null; throw error; }
  }
  async function writeCopy(dir, name, data) {
    const stream = await (await dir.getFileHandle(name, { create: true })).createWritable();
    try { await stream.write(data); await stream.close(); } catch (error) { try { await stream.abort(); } catch {} throw error; }
  }
  async function openInFolder(handle, hash, meta, kind, fallback) {
    const C = await core(), folder = await fileFolder(), dir = folder.handle;
    const copies = (await get('meta', 'fileCopies')) || {}, key = handle.id + '|' + hash;
    let name = copies[key], data = null;
    if (name) {
      const there = await readCopy(dir, name);
      if (there && await C.digest(there) !== hash) {
        // The copy was changed after it was opened from YTNH.
        const canUpdate = kind === 'attachment' && storage.handle === handle;
        const reply = await ask('“' + name + '” was changed', 'The copy in “' + dir.name + '” is different from the file in the library, probably because it was edited after you opened it from YTNH.' + (canUpdate ? ' Update the attached file in the library with these changes? Undo brings back the earlier version.' : ''), [['cancel', 'Cancel'], ['library', 'Use the Library’s Version'], ['keep', 'Open It As It Is', !canUpdate], ...(canUpdate ? [['update', 'Update Library', true]] : [])]);
        if (reply.choice === 'cancel') return;
        if (reply.choice === 'update') { const next = await replaceAttachment(handle, hash, there); copies[handle.id + '|' + next] = name; delete copies[key]; await write(['meta'], s => s('meta').put(copies, 'fileCopies')); return announceCopy(folder, name, 'Updated the attached file. '); }
        if (reply.choice === 'keep') return announceCopy(folder, name);
        data = await managedBytes(handle, hash); await writeCopy(dir, name, data); return announceCopy(folder, name);
      }
      if (there) return announceCopy(folder, name);
    }
    data = await managedBytes(handle, hash);
    const wanted = fileNameFor(meta, fallback);
    for (let n = 1; ; n++) {
      const candidate = n === 1 ? wanted : numbered(wanted, n), there = await readCopy(dir, candidate);
      const taken = Object.entries(copies).some(([k, v]) => v === candidate && k !== key);
      if (there && !taken && await C.digest(there) === hash) { name = candidate; break; }
      if (!there && !taken) { name = candidate; await writeCopy(dir, name, data); break; }
      if (n > 99) throw new Error('Too many files named “' + wanted + '” in “' + dir.name + '”.');
    }
    copies[key] = name;
    await write(['meta'], s => s('meta').put(copies, 'fileCopies'));
    return announceCopy(folder, name);
  }
  async function announceCopy(folder, name, lead = '') {
    if (folder.path) {
      const full = folder.path + (folder.path.includes('/') && !folder.path.includes('\\') ? '/' : '\\') + name;
      try { await copyTextQuietly(name); toast(lead + 'File name “' + name + '” copied. It is in “' + folder.path + '”.', 7000); return; } catch {}
    }
    toast(lead + '“' + name + '” is in your “' + folder.handle.name + '” folder. Open it from there.', 7000);
  }
  // An edited copy becomes the attached file: stored under its new fingerprint, with the note's links pointing to it.
  async function replaceAttachment(handle, oldHash, data) {
    const C = await core(), hash = await C.digest(data);
    if (hash === oldHash) return hash;
    if (!db.fileAssets?.[oldHash]) throw new Error('This attached file is no longer in the library.');
    await write(['objects'], s => s('objects').put({ library: handle.id, hash, data }));
    if (handle.file) sessions.get(handle.id)?.objects.set(hash, data);
    swapAttachment(oldHash, { hash, bytes: data.length });
    await requestDatabaseSave({ manual: true });
    return hash;
  }
  function downloadFile(name, data, ext) { download(name, data, VIEWABLE[ext] || 'application/octet-stream'); toast('“' + name + '” is in your downloads.'); }
  function openManaged(id, hash, meta, kind, reveal) {
    if (reveal) return Promise.reject(new Error('Files are shown in their folder in the desktop version.'));
    const handle = storage.handle, ext = String(meta.extension || '').toLowerCase(), type = VIEWABLE[ext];
    const fallback = kind === 'image' ? 'Picture' : 'Attachment';
    // Open the tab now, while the click still counts, and fill it once the file is read and checked.
    const tab = type ? window.open('', '_blank') : null;
    return (async () => {
      if (!handle?.web || handle.id !== id) throw new Error('Open this library first.');
      if (tab) {
        try {
          const data = await managedBytes(handle, hash), url = URL.createObjectURL(new Blob([data], { type }));
          tab.opener = null; tab.location.href = url; setTimeout(() => URL.revokeObjectURL(url), 60000);
          return;
        } catch (error) { tab.close(); throw error; }
      }
      if (canPickFolder) return openInFolder(handle, hash, meta, kind, fallback);
      downloadFile(fileNameFor(meta, fallback), await managedBytes(handle, hash), ext);
    })().catch(error => { if (error.name !== 'AbortError') throw error; });
  }

  // ---- Attachment folder (attachment-folder.js): files of a library kept in a folder on this computer ----------
  const folderKey = key => 'attachmentFolder|' + key;
  async function attachmentDir(key) {
    const folder = await get('meta', folderKey(key)); if (!folder) throw new Error('Choose the attachment folder first.');
    return folder;
  }
  async function entryOf(dir, name, create = false) {
    const parts = String(name).split('/'); if (parts.some(p => !p || p === '.' || p === '..')) throw new Error('Invalid file name');
    try { for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p); return await dir.getFileHandle(parts.at(-1), { create }); }
    catch (error) { if (['NotFoundError', 'TypeMismatchError'].includes(error.name)) return null; throw error; }
  }
  const folderInfo = async folder => folder && { name: folder.handle.name, path: folder.path || '', allowed: await folder.handle.queryPermission({ mode: 'readwrite' }) === 'granted' };
  const attachments = {
    info: async key => folderInfo(await get('meta', folderKey(key))),
    async allow(key) { return await (await attachmentDir(key)).handle.requestPermission({ mode: 'readwrite' }) === 'granted'; },
    async choose(key) {
      let handle; try { handle = await window.showDirectoryPicker({ id: 'ytnh-attachments', mode: 'readwrite', startIn: 'documents' }); } catch (error) { if (error.name === 'AbortError') return null; throw error; }
      const old = await get('meta', folderKey(key)), again = old && await old.handle.isSameEntry(handle).catch(() => false);
      const reply = await ask('The folder’s path', 'The browser doesn’t tell YTNH where “' + handle.name + '” is. Paste its full path here, and YTNH shows it when you open a file, and copies the file’s name, without the path. You can leave it empty.', [['skip', 'Skip'], ['save', 'Save', true]], { field: 'Path', value: again ? old.path : '' });
      const folder = { handle, path: reply.choice === 'save' ? reply.value.replace(/[\\/]+$/, '') : again ? old.path : '' };
      await write(['meta'], s => s('meta').put(folder, folderKey(key)));
      return folderInfo(folder);
    },
    forget: key => write(['meta'], s => s('meta').delete(folderKey(key))),
    async list(key, sizes = true) {
      const out = [], walk = async (dir, prefix, depth) => {
        for await (const [name, handle] of dir.entries()) {
          if (name.startsWith('.') || name.endsWith('.crswap')) continue;
          if (handle.kind === 'directory') { if (depth < 6) await walk(handle, prefix + name + '/', depth + 1); }
          else out.push({ name: prefix + name, size: sizes ? (await handle.getFile()).size : 0 });
          if (out.length > 20000) throw new Error('This folder has too many files. Choose a folder of its own for attachments.');
        }
      };
      await walk((await attachmentDir(key)).handle, '', 0);
      return out;
    },
    async read(key, name) { const file = await entryOf((await attachmentDir(key)).handle, name); return file ? new Uint8Array(await (await file.getFile()).arrayBuffer()) : null; },
    async write(key, name, bytes) {
      const dir = (await attachmentDir(key)).handle;
      if (await entryOf(dir, name)) throw new Error('“' + name + '” already exists in the attachment folder.');
      const file = await entryOf(dir, name, true), stream = await file.createWritable();
      try { await stream.write(bytes); await stream.close(); } catch (error) { try { await stream.abort(); } catch {} await dir.removeEntry(name).catch(() => {}); throw error; }
    },
    // What the browser can show opens in a tab, taken now while the click still counts; for the rest it says where it is.
    async open(key, name, { meta = {}, reveal = false } = {}) {
      const type = !reveal && VIEWABLE[String(meta.extension || '').toLowerCase()], tab = type ? window.open('', '_blank') : null;
      try {
        const folder = await attachmentDir(key), file = await entryOf(folder.handle, name);
        if (!file) { tab?.close(); return false; }
        if (type && !tab) { toast('The browser blocked the new tab. Open the file again.'); return true; }
        if (!tab) { await announceCopy(folder, name); return true; }
        const url = URL.createObjectURL(new Blob([await (await file.getFile()).arrayBuffer()], { type }));
        tab.opener = null; tab.location.href = url; setTimeout(() => URL.revokeObjectURL(url), 60000);
        return true;
      } catch (error) { tab?.close(); throw error; }
    },
    async pick(key) {
      const folder = await attachmentDir(key); let file;
      try { [file] = await window.showOpenFilePicker({ id: 'ytnh-attachments' }); } catch (error) { if (error.name === 'AbortError') return null; throw error; }
      const inside = await folder.handle.resolve(file);
      return inside ? { inside: inside.join('/') } : { name: file.name, bytes: new Uint8Array(await (await file.getFile()).arrayBuffer()) };
    },
    async object(id, hash) { return storage.handle?.id === id && (await objectsOf(storage.handle)).get(hash) || null; },
    async store(id, data) {
      const handle = storage.handle, hash = await (await core()).digest(data); if (handle?.id !== id) throw new Error('Open this library first.');
      await write(['objects'], s => s('objects').put({ library: id, hash, data }));
      if (handle.file) sessions.get(id)?.objects.set(hash, data);
      return { hash };
    },
    archiveTexts: async handle => [...(await archiveTextsOf(handle)).values()]
  };

  // ---- The same library in two tabs --------------------------------------------------------------------------
  // Each tab holds a lock on its library. A tab that doesn't get it says so at once, before anything is typed; when
  // you come back to a tab, it looks whether the library was changed in the meantime.
  let openLock = null;
  function watchTabs(handle) {
    const id = handle?.web ? handle.id : null;
    if (!navigator.locks || (openLock?.id ?? null) === id) return;
    openLock?.drop(); openLock = null; if (!id) return;
    const stop = new AbortController(), name = 'ytnh-library-' + id, entry = { id, drop() { entry.release?.(); stop.abort(); } };
    openLock = entry;
    const hold = () => openLock === entry ? new Promise(release => { entry.release = release; }) : null;
    const tell = value => { if (openLock !== entry || storage.handle?.id !== id || tabNotice === 'changed') return; tabNotice = value; paintSaveNotice(); };
    navigator.locks.request(name, { ifAvailable: true }, lock => lock ? hold() : 'taken').then(result => {
      if (result !== 'taken') return;
      tell('open');
      return navigator.locks.request(name, { signal: stop.signal }, () => { tell(null); return hold(); });
    }).catch(() => {});
  }
  async function changedInOtherTab(handle) {
    if (handle.file) { const session = sessions.get(handle.id), working = session && await get('working', handle.id); return !!working && !savePromise && working.head !== session.stored; }
    const stored = await get('models', handle.id); return !!stored && !savePromise && !!handle.revision && stored.revision !== handle.revision;
  }
  let looking = false;
  async function lookForChanges() {
    const handle = storage.handle;
    if (looking || !db || !handle?.web || document.visibilityState === 'hidden' || savePromise || busy || tabNotice === 'changed' || saveProblem) return;
    looking = true;
    try { if (await changedInOtherTab(handle) && storage.handle === handle && !savePromise && !busy) { tabNotice = 'changed'; paintSaveNotice(); } } catch {} finally { looking = false; }
  }
  window.addEventListener('focus', () => void lookForChanges());
  document.addEventListener('visibilitychange', () => void lookForChanges());

  const sqlite = {
    setup, get busy() { return busy; },
    web: true,
    imageEditing: true,
    async readImage(id, hash, meta) {
      const handle = storage.handle; if (handle?.id !== id) return null;
      if (!(await objectsOf(handle)).has(hash)) return null;
      return { extension: meta.extension, data: AttachmentFolder.toBase64(await managedBytes(handle, hash)) };
    },
    folder: canPickFolder ? attachments : undefined,
    async last() { const id = await get('meta', 'last'); const record = id && await get('libraries', id); return record ? handleFor(record) : null; },
    async recent() { return (await libraries()).map(r => ({ name: r.name, handle: handleFor(r) })); },
    remember: id => write(['meta'], s => id ? s('meta').put(id, 'last') : s('meta').delete('last')),
    newLibrary: (model, name) => exclusive(async () => { if (!await beforeSwitch()) return; const handle = await createBrowserLibrary(model, name); await activate(handle); }).catch(report),
    exportModel: (handle, model) => exportJson(handle, model),
    // Back Up Library… downloads a complete .ytnh copy that Open Library can open again.
    backupCopy: () => exclusive(async () => { const handle = storage.handle; if (!handle?.web) return null; await flush(); await settleMissingFiles(handle); return downloadPackage(safeName(handle.name) + ' backup', db, await archiveTextsOf(handle), await objectsOf(handle)); }),
    itemHistory,
    openAttachment: (id, hash, meta, reveal = false) => openManaged(id, hash, meta, 'attachment', reveal),
    openImage: (id, hash, meta, reveal = false) => openManaged(id, hash, meta, 'image', reveal),
    async archive(handle, text) {
      const payload = JSON.parse(text);
      if (payload.format !== 'local-notes-todos-cold-archive' || !payload.archiveId) throw new Error('Unexpected file format');
      if (handle.file) {
        const session = sessions.get(handle.id); if (!session) throw new Error('Open this library again before archiving.');
        const C = await core(), bytes = new TextEncoder().encode(text), hash = await C.digest(bytes);
        await write(['objects'], s => s('objects').put({ library: handle.id, hash, data: bytes }));
        session.objects.set(hash, bytes); session.inventory[payload.archiveId] = [hash, bytes.length];
        return;
      }
      await write(['archives'], s => s('archives').put({ library: handle.id, archiveId: payload.archiveId, text }));
    },
    watchTabs,
    async closeDecision() { return true; }
  };
  window.notesDesktop = Object.freeze({
    web: true,
    sqlite,
    async lastFileRecord(value) {
      if (value !== undefined) { await sqlite.remember(value.handle?.web ? value.handle.id : ''); return; }
      const handle = await sqlite.last();
      return handle ? { handle, name: handle.name } : null;
    },
    recentFiles: () => sqlite.recent(),
    // Edge and Chrome list installed fonts after asking once.
    ...(typeof window.queryLocalFonts === 'function' ? { installedFonts: async () => [...new Set((await window.queryLocalFonts()).map(f => f.family))] } : {}),
    async exportText(name, text) { download(name, text); }
  });
  window.addEventListener('DOMContentLoaded', () => sqlite.setup());
})();

// .ytnh library files in JavaScript, for the browser version. A port of the desktop's Rust library crate
// (crates/library: lib.rs, locations.rs, planner.rs, images.rs, transfer.rs and portable.rs): the same SQLite
// tables, revision history, checksums and package checks, so a file saved here opens in the desktop app and
// the other way round. tests/ytnh-core.cjs checks it against the Rust code. Needs sql.js (vendor/sqljs).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.YTNHCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SCHEMA_SQL = "PRAGMA application_id=1498697288;\nCREATE TABLE commits (\n id TEXT PRIMARY KEY, parent TEXT REFERENCES commits(id),\n device TEXT NOT NULL, generation INTEGER NOT NULL UNIQUE,\n model_hash TEXT NOT NULL\n) STRICT;\nCREATE TABLE library (\n singleton INTEGER PRIMARY KEY CHECK(singleton=1),\n id TEXT NOT NULL UNIQUE, head TEXT REFERENCES commits(id),\n import_hash TEXT\n) STRICT;\nCREATE TABLE items (\n id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('Note','Todo')),\n title TEXT NOT NULL, body TEXT NOT NULL,\n status TEXT NOT NULL CHECK(status IN ('Todo','Done','Cancelled','Waiting for','On hold')),\n created TEXT NOT NULL, updated TEXT NOT NULL, archived INTEGER NOT NULL CHECK(archived IN (0,1)),\n sequence INTEGER NOT NULL, extras TEXT NOT NULL\n) STRICT;\n-- Retain the original placement identity across delete/undo and later imports.\nCREATE TABLE placement_keys(item TEXT PRIMARY KEY, placement TEXT NOT NULL UNIQUE) STRICT;\nCREATE TABLE placements (\n id TEXT PRIMARY KEY, item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,\n parent TEXT REFERENCES placements(id) DEFERRABLE INITIALLY DEFERRED,\n ordering INTEGER NOT NULL CHECK(ordering>0), root_code TEXT UNIQUE,\n collapsed INTEGER NOT NULL CHECK(collapsed IN (0,1)),\n CHECK(parent IS NULL OR root_code IS NULL), CHECK(id IS NOT parent)\n) STRICT;\nCREATE INDEX placement_parent_order ON placements(parent,ordering);\nCREATE INDEX placement_item ON placements(item);\nCREATE TABLE item_values (\n item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,\n field TEXT NOT NULL CHECK(field IN ('explicitTags','scheduledDates','tagExclusions','codeAliases')),\n position INTEGER NOT NULL, value TEXT NOT NULL, PRIMARY KEY(item,field,position)\n) STRICT;\nCREATE INDEX item_values_lookup ON item_values(field,value,item);\nCREATE TABLE occurrence_states (\n item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE, day TEXT NOT NULL,\n status TEXT NOT NULL CHECK(status IN ('Todo','Done','Cancelled','Waiting for','On hold')), PRIMARY KEY(item,day)\n) STRICT;\nCREATE TABLE recurrence (\n item TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE,\n frequency TEXT NOT NULL, interval INTEGER NOT NULL CHECK(interval>=1), start TEXT NOT NULL, pattern TEXT NOT NULL\n) STRICT;\nCREATE TABLE targets (\n item TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE, start TEXT NOT NULL, end TEXT NOT NULL, extras TEXT NOT NULL\n) STRICT;\nCREATE TABLE milestones (\n item TEXT PRIMARY KEY REFERENCES items(id) ON DELETE CASCADE, week TEXT NOT NULL, extras TEXT NOT NULL\n) STRICT;\nCREATE TABLE metadata(key TEXT PRIMARY KEY,value TEXT NOT NULL) STRICT;\nCREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL) STRICT;\nCREATE TABLE link_aliases(code TEXT PRIMARY KEY,item TEXT NOT NULL) STRICT;\nCREATE TABLE archive_index(item TEXT PRIMARY KEY, archive TEXT NOT NULL, filename TEXT NOT NULL, position INTEGER NOT NULL, metadata TEXT NOT NULL) STRICT;\nCREATE INDEX archive_lookup ON archive_index(archive);\nCREATE TABLE files(id TEXT PRIMARY KEY, kind TEXT NOT NULL, digest TEXT NOT NULL, bytes INTEGER NOT NULL CHECK(bytes>=0)) STRICT;\nCREATE TABLE changes(commit_id TEXT NOT NULL REFERENCES commits(id), entity TEXT NOT NULL, id TEXT NOT NULL, deleted INTEGER NOT NULL, PRIMARY KEY(commit_id,entity,id)) STRICT;\nCREATE INDEX changes_entity ON changes(entity,id);\nCREATE TABLE applied_imports(operation TEXT PRIMARY KEY, origin TEXT NOT NULL, commit_id TEXT NOT NULL REFERENCES commits(id)) STRICT;\nPRAGMA user_version=1;\n";
  const PLANNER_SQL = "CREATE TABLE planner_state (\n singleton INTEGER PRIMARY KEY CHECK(singleton=1), settings TEXT NOT NULL\n) STRICT;\n-- Archive index entries and active items share the same logical identity.\nCREATE TABLE planner_item_keys (id TEXT PRIMARY KEY) STRICT;\nCREATE TABLE planner_sessions (\n id TEXT PRIMARY KEY, payload TEXT NOT NULL,\n item TEXT GENERATED ALWAYS AS (json_extract(payload,'$.item')) STORED NOT NULL REFERENCES planner_item_keys\n) STRICT;\nCREATE TABLE planner_rules (\n id TEXT PRIMARY KEY, payload TEXT NOT NULL,\n item TEXT GENERATED ALWAYS AS (json_extract(payload,'$.item')) STORED NOT NULL REFERENCES planner_item_keys\n) STRICT;\nCREATE TABLE planner_sources (id TEXT PRIMARY KEY,payload TEXT NOT NULL) STRICT;\nCREATE TABLE planner_meetings (\n id TEXT PRIMARY KEY,payload TEXT NOT NULL,\n parent TEXT GENERATED ALWAYS AS (json_extract(payload,'$.parent')) STORED REFERENCES planner_item_keys,\n source TEXT GENERATED ALWAYS AS (json_extract(payload,'$.source')) STORED REFERENCES planner_sources\n) STRICT;\nCREATE UNIQUE INDEX planner_import_identity ON planner_meetings(source,json_extract(payload,'$.uid')) WHERE source IS NOT NULL;\nPRAGMA user_version=3;\n";
  const FORMAT = 'yutanohe-portable-master', VERSION = 1, APP_ID = 1498697288;
  const MANIFEST_LIMIT = 8 * 1024 * 1024;
  // The whole package is held in memory here, so the ceiling is lower than the desktop's.
  const LIMITS = { bytes: 1024 * 1024 * 1024, entries: 100000 };
  const ARRAYS = ['scheduledDates', 'explicitTags', 'codeAliases', 'tagExclusions'];
  const STATUSES = ['Todo', 'Done', 'Cancelled', 'Waiting for', 'On hold'];
  let SQL = null;
  async function init(options) { if (!SQL) SQL = await (typeof initSqlJs !== 'undefined' ? initSqlJs : options.initSqlJs)(options); return SQL; }

  // ---- JSON as the Rust side sees it -------------------------------------------------------------------------
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const NEWER = 'This library was saved by a newer YTNH. Update YTNH on this computer, then open it again.';
  const fail = message => { throw new Error(message); };
  const obj = v => isObj(v) ? v : fail('Expected an object');
  const arr = v => Array.isArray(v) ? v : fail('Expected an array');
  const str = v => typeof v === 'string' ? v : fail('Expected a string');
  const i64 = v => Number.isInteger(v) ? v : null;
  const u64 = v => Number.isInteger(v) && v >= 0 ? v : null;
  const bool = v => typeof v === 'boolean' ? v : null;
  const field = (o, k) => (isObj(o) && o[k] !== undefined) ? o[k] : null;   // serde's v["k"]: Null when absent
  const has = (o, k) => isObj(o) && Object.prototype.hasOwnProperty.call(o, k) && o[k] !== undefined;
  // serde_json keeps object keys sorted by their UTF-8 bytes, which is code point order.
  function keyOrder(a, b) {
    const x = Array.from(a), y = Array.from(b);
    for (let n = 0; n < Math.min(x.length, y.length); n++) {
      const p = x[n].codePointAt(0), q = y[n].codePointAt(0);
      if (p !== q) return p < q ? -1 : 1;
    }
    return x.length - y.length;
  }
  const sortedKeys = o => Object.keys(o).filter(k => o[k] !== undefined).sort(keyOrder);
  // Numbers exactly as serde_json prints them after reading: whole numbers that fit in 64 bits as digits, everything
  // else as the shortest decimal, with an exponent below 1e-5 and from 1e16. The checksum depends on it.
  function number(v) {
    if (!Number.isFinite(v)) return 'null';
    if (Number.isInteger(v) && v > -9223372036854775808 && v < 18446744073709551616) return JSON.stringify(v);
    const text = v.toExponential(), exponent = Number(text.slice(text.indexOf('e') + 1));
    return exponent < -5 || exponent >= 16 ? text : JSON.stringify(v);
  }
  function canonical(v) {
    if (v === null || typeof v !== 'object') {
      return typeof v === 'number' ? number(v) : JSON.stringify(v);
    }
    if (Array.isArray(v)) return '[' + v.map(x => x === undefined ? 'null' : canonical(x)).join(',') + ']';
    return '{' + sortedKeys(v).map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
  }
  function same(a, b) {
    if (a === b) return true;
    if (a === undefined) a = null; if (b === undefined) b = null;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return a === b;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) return a.length === b.length && a.every((x, n) => same(x, b[n]));
    const ka = sortedKeys(a), kb = sortedKeys(b);
    return ka.length === kb.length && ka.every((k, n) => k === kb[n] && same(a[k], b[k]));
  }
  const utf8 = s => new TextEncoder().encode(s);
  const hex = buffer => Array.from(new Uint8Array(buffer), b => b.toString(16).padStart(2, '0')).join('');
  async function digest(bytes) { return hex(await crypto.subtle.digest('SHA-256', typeof bytes === 'string' ? utf8(bytes) : bytes)); }
  const validHash = h => typeof h === 'string' && /^[0-9a-f]{64}$/.test(h);
  const uuid = () => crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = crypto.getRandomValues(new Uint8Array(1))[0] & 15; return (c === 'x' ? r : (r & 3) | 8).toString(16); });
  const isUuid = s => /^(urn:uuid:)?\{?[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}\}?$/i.test(s);
  const asciiId = s => s.length > 0 && s.length <= 160 && /^[A-Za-z0-9_-]+$/.test(s);

  // ---- Model checks (lib.rs validate, locations.rs validate) --------------------------------------------------
  function validate(model) {
    if (field(model, 'format') !== 'local-notes-todos' || ![9, 10, 11].includes(field(model, 'schemaVersion'))) fail('Unsupported JSON library');
    validateLocations(model);
    const byId = new Map(), orders = new Set(), roots = new Set();
    for (const i of arr(field(model, 'items'))) {
      const id = str(field(i, 'id'));
      if (!id || byId.has(id)) fail('Duplicate or empty item ID');
      byId.set(id, i);
      const order = i64(field(i, 'order'));
      if (order === null || order <= 0) fail('Invalid sibling order');
      if (model.schemaVersion !== 11 && field(i, 'archived') === false) {
        const key = JSON.stringify([typeof field(i, 'parentId') === 'string' ? i.parentId : null, order]);
        if (orders.has(key)) fail('Duplicate sibling order'); orders.add(key);
      }
      if (field(i, 'parentId') === null) {
        const root = str(field(i, 'rootId'));
        if (roots.has(root)) fail('Duplicate root code'); roots.add(root);
      } else if (field(i, 'rootId') !== null) fail('Child has root code');
    }
    for (const i of byId.values()) {
      let node = i, depth = 0;
      while (field(node, 'parentId') !== null) {
        node = byId.get(str(node.parentId)) || fail('Missing parent');
        if (++depth >= 256) fail('Cycle or excessive hierarchy depth');
        if (field(i, 'archived') === false && field(node, 'archived') === true) fail('Archived ancestor of live item');
      }
    }
  }
  function validateLocations(model) {
    const linked = model.schemaVersion === 11, items = arr(field(model, 'items'));
    if (!linked && has(model, 'locations')) fail('Unexpected locations in legacy library');
    const primary = new Map();
    for (const i of items) {
      if (!linked && (has(i, 'locationParent') || has(i, 'locationId'))) fail('Unexpected location fields');
      primary.set(str(field(i, 'id')), str(has(i, 'locationId') ? i.locationId : field(i, 'id')));
    }
    if (!linked) return;
    const rows = new Map();
    for (const i of items) {
      const item = str(i.id);
      const parent = has(i, 'locationParent') ? str(i.locationParent) : (typeof field(i, 'parentId') === 'string' ? (primary.get(i.parentId) ?? null) : null);
      const key = primary.get(item);
      if (rows.has(key)) fail('Duplicate primary placement');
      rows.set(key, [item, parent, i64(field(i, 'order')), typeof field(i, 'rootId') === 'string' ? i.rootId : null]);
    }
    for (const [id, p] of Object.entries(obj(field(model, 'locations')))) {
      const item = str(field(p, 'item'));
      if (!primary.has(item) || typeof field(p, 'collapsed') !== 'boolean' || (field(p, 'parent') !== null && typeof p.parent !== 'string') || rows.has(id)) fail('Invalid linked placement');
      rows.set(id, [item, typeof field(p, 'parent') === 'string' ? p.parent : null, i64(field(p, 'order')), typeof field(p, 'rootId') === 'string' ? p.rootId : null]);
    }
    const archived = new Set(items.filter(i => field(i, 'archived') === true).map(i => i.id).filter(x => typeof x === 'string'));
    const slots = new Set(), siblings = new Set(), roots = new Set(), edges = new Map();
    for (const [id, [item, parent, order, root]] of rows) {
      if (!asciiId(id) || (order ?? 0) < 1) fail('Invalid placement ID or order');
      if (!archived.has(item)) {
        const s = JSON.stringify([parent, order]), t = JSON.stringify([parent, item]);
        if (slots.has(s) || siblings.has(t)) fail('Duplicate placement under parent');
        slots.add(s); siblings.add(t);
      }
      if (parent !== null) {
        const ancestor = (rows.get(parent) || fail('Missing parent placement'))[0];
        if (root !== null || (!archived.has(item) && archived.has(ancestor))) fail('Invalid placement parent');
        if (!edges.has(item)) edges.set(item, new Set()); edges.get(item).add(ancestor);
      } else {
        if (root === null) fail('Missing root code');
        if (roots.has(root)) fail('Duplicate location root code'); roots.add(root);
      }
    }
    const stack = new Set(), known = new Map();
    const depth = id => {
      if (known.has(id)) return known.get(id);
      if (stack.size >= 256 || stack.has(id)) fail('Circular or excessively deep locations');
      stack.add(id); let n = 1;
      for (const parent of edges.get(id) || []) n = Math.max(n, 1 + depth(parent));
      if (n > 256) fail('Excessive location depth');
      stack.delete(id); known.set(id, n); return n;
    };
    for (const i of items) {
      const row = rows.get(primary.get(i.id)), parentRow = row[1] !== null ? rows.get(row[1]) : null;
      if ((parentRow ? parentRow[0] : null) !== (typeof field(i, 'parentId') === 'string' ? i.parentId : null)) fail('Primary parent mismatch');
      depth(i.id);
    }
  }

  // ---- Cold archives (transfer.rs) ---------------------------------------------------------------------------
  function safeLeaf(name) {
    if (!name || name === '.' || name === '..' || /[\u0000-\u001f\u007f-\u009f/\\:<>|"?*]/.test(name) || /[. ]$/.test(name)) fail('Unsafe external filename');
  }
  function archiveNames(model) {
    const names = new Map(), used = new Map();
    for (const entry of arr(field(model, 'archiveIndex'))) {
      const name = str(field(entry, 'archiveFile')); safeLeaf(name);
      const id = typeof field(entry, 'archiveId') === 'string' ? entry.archiveId : name;
      if ((names.has(id) && names.get(id) !== name) || (used.has(name.toLowerCase()) && used.get(name.toLowerCase()) !== id)) fail('Ambiguous cold archive filename or identity');
      names.set(id, name); used.set(name.toLowerCase(), id);
    }
    return names;
  }
  function verifyArchive(model, id, bytes) {
    let a; try { a = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); } catch (e) { fail('Unrecognized cold archive'); }
    if (field(a, 'format') !== 'local-notes-todos-cold-archive' || field(a, 'schemaVersion') !== 1) fail('Unrecognized cold archive');
    const items = arr(field(a, 'items'));
    if (u64(field(a, 'itemCount')) !== items.length) fail('Archive count mismatch');
    const byId = new Map();
    for (const i of items) {
      const key = str(field(i, 'id'));
      if (!asciiId(key)) fail('Invalid archive item identity');
      for (const f of ['content', 'title', 'createdAt', 'updatedAt']) str(field(i, f));
      if (!['Note', 'Todo'].includes(field(i, 'type')) || bool(field(i, 'archived')) === null || !(i64(field(i, 'order')) > 0) || !STATUSES.includes(field(i, 'status'))) fail('Invalid archived item fields');
      for (const f of ['scheduledDates', 'explicitTags', 'codeAliases']) for (const v of arr(field(i, f))) str(v);
      obj(field(i, 'occurrenceStates'));
      if (byId.has(key)) fail('Duplicate archived item'); byId.set(key, i);
    }
    if (has(a, 'sourceDatabaseCreatedAt') && a.sourceDatabaseCreatedAt !== null && !same(a.sourceDatabaseCreatedAt, field(model, 'createdAt'))) fail('Archive belongs to a different library');
    for (const item of items) {
      let node = item; const seen = new Set();
      for (;;) {
        const nid = str(field(node, 'id'));
        if (seen.has(nid)) fail('Invalid archive hierarchy'); seen.add(nid);
        if (seen.size > 256) fail('Invalid archive hierarchy');
        if (field(node, 'parentId') === null) break;
        const parent = byId.get(str(node.parentId)); if (!parent) break; node = parent;
      }
    }
    let found = false;
    for (const e of arr(field(model, 'archiveIndex'))) {
      const key0 = typeof field(e, 'archiveId') === 'string' ? e.archiveId : str(field(e, 'archiveFile'));
      if (key0 !== id) continue;
      found = true;
      if (has(e, 'archiveId') && e.archiveId !== null && !same(e.archiveId, field(a, 'archiveId'))) fail('Archive identifier mismatch');
      const key = str(field(e, 'id')), item = byId.get(key) || fail('Missing archived item');
      for (const f of ['createdAt', 'updatedAt', 'codeAliases']) if (has(e, f) && !same(e[f], field(item, f))) fail('Archive metadata mismatch');
      if (has(e, 'tags') && !same(e.tags, field(item, 'explicitTags'))) fail('Archived tags disagree with the index');
      if (!same(field(e, 'code'), field(field(a, 'codes'), key)) || !same(field(e, 'title'), field(item, 'title')) || !same(field(e, 'type'), field(item, 'type')) || !same(field(e, 'parentId'), field(item, 'parentId'))) fail('Archive content does not match its index');
    }
    if (!found) fail('Unreferenced cold archive');
    return a;
  }

  // ---- Repository (lib.rs) -----------------------------------------------------------------------------------
  class Repository {
    constructor(db) { this.db = db; this.pragmas(); }
    pragmas() { this.db.exec('PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON;'); }
    static create(library = uuid()) {
      const db = new SQL.Database();
      db.exec('PRAGMA foreign_keys=ON;');
      db.exec('BEGIN;' + SCHEMA_SQL + ';COMMIT;');
      db.run('INSERT INTO library VALUES(1,?,NULL,NULL)', [library]);
      return new Repository(db);
    }
    static open(bytes) {
      const db = new SQL.Database(bytes);
      const repo = new Repository(db);
      const version = repo.value('PRAGMA user_version');
      const repo_newer = repo.value('PRAGMA application_id') === APP_ID && version > 3;
      if (repo.value('PRAGMA application_id') !== APP_ID || !(version >= 1 && version <= 3)) { db.close(); fail(repo_newer ? NEWER : 'Unsupported library format'); }
      return repo;
    }
    close() { this.db.close(); }
    rows(sql, params = []) {
      const stmt = this.db.prepare(sql), out = [];
      try { stmt.bind(params); while (stmt.step()) out.push(stmt.get()); } finally { stmt.free(); }
      return out;
    }
    value(sql, params) { const r = this.rows(sql, params)[0]; return r ? r[0] : undefined; }
    run(sql, params = []) { this.db.run(sql, params.map(v => v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v)); }
    export() { const bytes = this.db.export(); this.pragmas(); return bytes; }
    identity() { const [id, head] = this.rows('SELECT id,head FROM library')[0]; return { id, head }; }
    metadata(key) { return this.value('SELECT value FROM metadata WHERE key=?', [key]) ?? null; }
    inventory() {
      const out = {};
      for (const [id, hash, bytes] of this.rows("SELECT id,digest,bytes FROM files WHERE kind='archive'")) out[id] = [hash, bytes];
      return out;
    }
    load() { return readModel(this); }
    itemsChangedSince(base) {
      const generation = this.value('SELECT generation FROM commits WHERE id=?', [base]);
      if (generation === undefined) return null;
      return this.rows("SELECT DISTINCT c.id FROM changes c JOIN commits m ON m.id=c.commit_id WHERE c.entity='item' AND c.deleted=0 AND m.generation>? ORDER BY c.id", [generation]).map(r => r[0]);
    }
    // Keeps the library from growing with every save. Autosaves since `base` (the revision last written to the file)
    // were never in any file: they become one revision. Of older change records only the newest per item is needed
    // to answer itemsChangedSince for any revision. Every revision a file has held stays, with its number, because
    // other computers compare theirs with it.
    mergeHistory(base) {
      const { head } = this.identity(); if (!head) return;
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const from = base ? this.value('SELECT generation FROM commits WHERE id=?', [base]) : undefined, to = this.value('SELECT generation FROM commits WHERE id=?', [head]);
        if (from !== undefined && to - from > 1) {
          this.run('INSERT OR IGNORE INTO changes SELECT ?,entity,id,deleted FROM (SELECT c.entity,c.id,c.deleted,MAX(m.generation) FROM changes c JOIN commits m ON m.id=c.commit_id WHERE m.generation>? GROUP BY c.entity,c.id)', [head, from]);
          this.run('DELETE FROM changes WHERE commit_id IN (SELECT id FROM commits WHERE generation>? AND generation<?)', [from, to]);
          this.run('UPDATE applied_imports SET commit_id=? WHERE commit_id IN (SELECT id FROM commits WHERE generation>? AND generation<?)', [head, from, to]);
          this.run('UPDATE commits SET parent=? WHERE id=?', [base, head]);
          this.run('DELETE FROM commits WHERE generation>? AND generation<?', [from, to]);
          this.run('UPDATE commits SET generation=? WHERE id=?', [from + 1, head]);
        }
        this.run('DELETE FROM changes WHERE rowid NOT IN (SELECT r FROM (SELECT c.rowid AS r,MAX(m.generation) FROM changes c JOIN commits m ON m.id=c.commit_id GROUP BY c.entity,c.id,c.deleted))');
        this.db.exec('COMMIT');
      } catch (error) { try { this.db.exec('ROLLBACK'); } catch {} throw error; }
      if (this.value('PRAGMA freelist_count') > 4) this.db.exec('VACUUM');
    }
    revisionInfo() {
      const { id, head } = this.identity(); if (!head) fail('Empty library');
      const [parent, generation, hash] = this.rows('SELECT parent,generation,model_hash FROM commits WHERE id=?', [head])[0];
      return { library: id, revision: head, parent: parent ?? null, generation, content: hash };
    }
    async check() {
      const messages = this.rows('PRAGMA integrity_check').map(r => r[0]);
      if (messages.length !== 1 || messages[0] !== 'ok' || this.rows('PRAGMA foreign_key_check').length) fail('Library integrity check failed');
      const { head } = this.identity();
      if (!head) return;
      const malformed = this.rows('SELECT 1 FROM commits c LEFT JOIN commits p ON p.id=c.parent WHERE c.generation<1 OR c.device=\'\' OR (c.generation=1)!=(c.parent IS NULL) OR (c.parent IS NOT NULL AND p.generation!=c.generation-1) LIMIT 1').length > 0;
      const tip = this.value('SELECT id FROM commits ORDER BY generation DESC LIMIT 1');
      if (malformed || tip !== head) fail('Invalid library revision history');
      const model = this.load();
      validate(model);
      if (this.value('SELECT COUNT(*) FROM items') !== model.items.length) fail('An item lacks its primary placement');
      const names = [...archiveNames(model).keys()].sort(keyOrder), inv = this.inventory();
      if (!same(names, sortedKeys(inv))) fail('Incomplete archive inventory');
      if (await digest(canonical([model, inv])) !== this.value('SELECT model_hash FROM commits WHERE id=?', [head])) fail('Library content does not match its revision');
    }
    // Repository::save_with_files. `files` is the archive inventory: {archive id: [sha256, bytes]}.
    async save(model, expected, device, files) {
      validate(model);
      const names = [...archiveNames(model).keys()].sort(keyOrder);
      if (!same(names, sortedKeys(files))) fail('Every cold archive must be verified before saving');
      const hash = await digest(canonical([model, files]));
      this.db.exec('BEGIN IMMEDIATE');
      try {
        const rev = this.saveInside(model, expected ?? null, device, files, hash);
        if (rev.unchanged) { this.db.exec('ROLLBACK'); return rev.id; }
        this.db.exec('COMMIT');
        return rev.id;
      } catch (error) { try { this.db.exec('ROLLBACK'); } catch {} throw error; }
    }
    saveInside(model, expected, device, files, hash) {
      const head = this.value('SELECT head FROM library') ?? null;
      if (expected !== head) fail('Conflict: local revision changed');
      if (head !== null && this.value('SELECT model_hash FROM commits WHERE id=?', [head]) === hash) return { id: head, unchanged: true };
      const rev = uuid();
      this.run('INSERT INTO commits SELECT ?,?,?,COALESCE(MAX(generation),0)+1,? FROM commits', [rev, head, device, hash]);
      const before = head !== null ? readModel(this) : { items: [] };
      const prior = new Map(arr(before.items).map(i => [str(i.id), i]));
      const places = new Map(this.rows('SELECT item,placement FROM placement_keys'));
      const items = arr(model.items), active = new Set(items.map(i => str(field(i, 'id'))));
      for (const id of active) if (!places.has(id)) { const placement = uuid(); this.run('INSERT INTO placement_keys VALUES(?,?)', [id, placement]); places.set(id, placement); }
      const portable = new Map(), physical = new Map(places);
      for (const item of items) {
        const sql = primarySql(item, places);
        portable.set(str(has(item, 'locationId') ? item.locationId : item.id), sql);
        physical.set(item.id, sql);
      }
      const extra = isObj(model.locations) ? model.locations : {}, oldExtra = isObj(before.locations) ? before.locations : {};
      for (const id of Object.keys(extra)) portable.set(id, 'linked:' + id);
      for (const [id, old] of prior) {
        const oldSql = primarySql(old, places);
        if (active.has(id) && physical.get(id) !== oldSql) {
          this.run('DELETE FROM placements WHERE id=?', [oldSql]);
          this.run("INSERT OR REPLACE INTO changes VALUES(?,'placement',?,1)", [rev, oldSql]);
        }
      }
      for (const [id, old] of Object.entries(oldExtra)) {
        if (has(extra, id) && same(extra[id], old)) continue;
        const sql = 'linked:' + id;
        this.run('DELETE FROM placements WHERE id=?', [sql]);
        this.run("INSERT OR REPLACE INTO changes VALUES(?,'placement',?,1)", [rev, sql]);
      }
      for (const id of prior.keys()) {
        if (active.has(id)) continue;
        this.run('DELETE FROM items WHERE id=?', [id]);
        this.run("INSERT INTO changes VALUES(?,'item',?,1)", [rev, id]);
        this.run("INSERT INTO changes VALUES(?,'placement',?,1)", [rev, primarySql(prior.get(id), places)]);
      }
      for (const item of items) {
        const old = prior.get(item.id);
        if (old && !same(field(old, 'rootId'), field(item, 'rootId'))) this.run('UPDATE placements SET root_code=NULL WHERE id=?', [physical.get(item.id)]);
      }
      items.forEach((item, n) => {
        const id = item.id;
        if (prior.has(id) && same(prior.get(id), item)) { this.run('UPDATE items SET sequence=? WHERE id=? AND sequence<>?', [n, id, n]); return; }
        writeItem(this, item, n, physical, portable);
        this.run("INSERT INTO changes VALUES(?,'item',?,0)", [rev, id]);
        this.run("INSERT OR REPLACE INTO changes VALUES(?,'placement',?,0)", [rev, physical.get(id)]);
      });
      for (const [id, p] of Object.entries(extra)) {
        if (has(oldExtra, id) && same(oldExtra[id], p)) continue;
        const key = portable.get(id), parent = typeof field(p, 'parent') === 'string' ? (portable.get(p.parent) ?? fail('Missing parent location')) : null;
        this.run('INSERT INTO placements VALUES(?,?,?,?,?,?)', [key, typeof field(p, 'item') === 'string' ? p.item : null, parent, i64(field(p, 'order')), typeof field(p, 'rootId') === 'string' ? p.rootId : null, bool(field(p, 'collapsed'))]);
        this.run("INSERT OR REPLACE INTO changes VALUES(?,'placement',?,0)", [rev, key]);
      }
      if (isObj(model.imageAssets) && Object.keys(model.imageAssets).length && this.value('PRAGMA user_version') < 2) this.db.exec('PRAGMA user_version=2');
      writeMetadata(this, model);
      writePlanner(this, before, model);
      this.run("DELETE FROM files WHERE kind='archive'");
      for (const id of sortedKeys(files)) this.run("INSERT INTO files VALUES(?,'archive',?,?)", [id, files[id][0], files[id][1]]);
      this.run("INSERT INTO changes VALUES(?,'library',(SELECT id FROM library),0)", [rev]);
      this.run('UPDATE library SET head=?', [rev]);
      if (!same(readModel(this), model)) fail('Round-trip verification failed; transaction cancelled');
      return { id: rev };
    }
  }
  function primarySql(item, places) {
    if (has(item, 'locationId')) return 'linked:' + str(item.locationId);
    return places.get(str(field(item, 'id'))) ?? fail('Missing placement');
  }
  // `physical`: the placement each item really has now (a linked one when its first place was removed), as in lib.rs.
  function writeItem(repo, i, n, physical, portable) {
    const extra = { ...obj(i) }, id = str(field(i, 'id'));
    for (const k of ['id', 'type', 'title', 'content', 'status', 'createdAt', 'updatedAt', 'archived', 'parentId', 'order', 'rootId', 'collapsed']) delete extra[k];
    for (const k of ARRAYS) if (has(extra, k)) extra[k] = [];
    for (const k of ['target', 'milestone', 'recurrence', 'occurrenceStates']) if (isObj(i[k])) delete extra[k];
    const archived = bool(field(i, 'archived')); if (archived === null) fail('Invalid archived flag');
    repo.run('INSERT INTO items VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET kind=excluded.kind,title=excluded.title,body=excluded.body,status=excluded.status,created=excluded.created,updated=excluded.updated,archived=excluded.archived,sequence=excluded.sequence,extras=excluded.extras',
      [id, str(field(i, 'type')), str(field(i, 'title')), str(field(i, 'content')), str(field(i, 'status')), str(field(i, 'createdAt')), str(field(i, 'updatedAt')), archived, n, canonical(extra)]);
    const parent = typeof field(i, 'locationParent') === 'string' ? (portable.get(i.locationParent) ?? fail('Missing parent location'))
      : field(i, 'parentId') === null ? null : (physical.get(str(i.parentId)) ?? fail('Missing parent'));
    const collapsed = bool(field(i, 'collapsed')); if (collapsed === null) fail('Invalid collapsed flag');
    repo.run('INSERT INTO placements VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET parent=excluded.parent,ordering=excluded.ordering,root_code=excluded.root_code,collapsed=excluded.collapsed',
      [physical.get(id), id, parent, i64(field(i, 'order')), typeof field(i, 'rootId') === 'string' ? i.rootId : null, collapsed]);
    for (const table of ['item_values', 'occurrence_states', 'targets', 'milestones', 'recurrence']) repo.run(`DELETE FROM ${table} WHERE item=?`, [id]);
    for (const f of ARRAYS) if (has(i, f)) arr(i[f]).forEach((v, index) => repo.run('INSERT INTO item_values VALUES(?,?,?,?)', [id, f, index, str(v)]));
    for (const [day, status] of Object.entries(obj(field(i, 'occurrenceStates')))) repo.run('INSERT INTO occurrence_states VALUES(?,?,?)', [id, day, str(status)]);
    const take = (o, k) => { if (!has(o, k)) fail('Missing ' + k); const v = o[k]; delete o[k]; return v; };
    if (isObj(i.target)) { const o = { ...i.target }, a = take(o, 'startMonth'), b = take(o, 'endMonth'); repo.run('INSERT INTO targets VALUES(?,?,?,?)', [id, str(a), str(b), canonical(o)]); }
    if (isObj(i.milestone)) { const o = { ...i.milestone }, a = take(o, 'targetWeek'); repo.run('INSERT INTO milestones VALUES(?,?,?)', [id, str(a), canonical(o)]); }
    if (isObj(i.recurrence)) { const o = { ...i.recurrence }, f = take(o, 'frequency'), k = take(o, 'interval'), d = take(o, 'startDate'); repo.run('INSERT INTO recurrence VALUES(?,?,?,?,?)', [id, str(f), i64(k), str(d), canonical(o)]); }
  }
  function writeMetadata(repo, m) {
    for (const table of ['metadata', 'settings', 'link_aliases', 'archive_index']) repo.run(`DELETE FROM ${table}`);
    for (const k of sortedKeys(obj(m))) {
      const v = m[k];
      if (k === 'items' || k === 'locations' || k === 'planner') continue;
      if (k === 'settings') { for (const s of sortedKeys(obj(v))) repo.run('INSERT INTO settings VALUES(?,?)', [s, canonical(v[s])]); }
      else if (k === 'linkAliases') { for (const s of sortedKeys(obj(v))) repo.run('INSERT INTO link_aliases VALUES(?,?)', [s, str(v[s])]); }
      else if (k === 'archiveIndex') {
        arr(v).forEach((e, n) => {
          const o = { ...obj(e) };
          if (!has(o, 'id')) fail('Missing id'); if (!has(o, 'archiveFile')) fail('Missing archiveFile');
          const id = o.id, path = o.archiveFile; delete o.id; delete o.archiveFile;
          repo.run('INSERT INTO archive_index VALUES(?,?,?,?,?)', [str(id), typeof field(e, 'archiveId') === 'string' ? e.archiveId : '', str(path), n, canonical(o)]);
        });
      } else repo.run('INSERT INTO metadata VALUES(?,?)', [k, canonical(v)]);
    }
  }
  const RECORDS = [['sessions', 'planner_sessions'], ['rules', 'planner_rules'], ['sources', 'planner_sources'], ['meetings', 'planner_meetings']];
  function writePlanner(repo, before, model) {
    const planner = field(model, 'planner'), prior = field(before, 'planner');
    if (planner === null && prior === null) return;
    if (planner !== null) for (const k of ['settings', 'sessions', 'rules', 'meetings', 'sources']) obj(field(planner, k));
    if (repo.value('PRAGMA user_version') < 3) repo.db.exec(PLANNER_SQL);
    for (const [key, table] of [...RECORDS].reverse()) {
      if (!isObj(field(prior, key))) continue;
      for (const id of Object.keys(prior[key])) if (!has(field(planner, key), id)) repo.run(`DELETE FROM ${table} WHERE id=?`, [id]);
    }
    if (planner !== null) {
      if (!same(planner.settings, field(prior, 'settings'))) repo.run('INSERT OR REPLACE INTO planner_state VALUES(1,?)', [canonical(planner.settings)]);
      for (const [key, table] of RECORDS) {
        for (const id of sortedKeys(planner[key])) {
          const record = planner[key][id];
          if (has(field(prior, key), id) && same(prior[key][id], record)) continue;
          obj(record);
          if (!isUuid(id)) fail('Invalid Daily Planner record id');
          const reference = field(record, key === 'meetings' ? 'parent' : 'item');
          if (typeof reference === 'string') {
            if (!repo.value('SELECT EXISTS(SELECT 1 FROM items WHERE id=?1 UNION ALL SELECT 1 FROM archive_index WHERE item=?1)', [reference])) fail('Planner refers to an unavailable item');
            repo.run('INSERT OR IGNORE INTO planner_item_keys VALUES(?)', [reference]);
          }
          repo.run(`INSERT INTO ${table}(id,payload) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload`, [id, canonical(record)]);
        }
      }
    } else repo.run('DELETE FROM planner_state');
    repo.run('DELETE FROM planner_item_keys WHERE NOT EXISTS(SELECT 1 FROM items WHERE items.id=planner_item_keys.id) AND NOT EXISTS(SELECT 1 FROM archive_index WHERE archive_index.item=planner_item_keys.id)');
  }
  function readModel(repo) {
    const m = { items: [], settings: {}, linkAliases: {}, archiveIndex: [] };
    for (const [k, v] of repo.rows('SELECT * FROM metadata')) m[k] = JSON.parse(v);
    for (const [k, v] of repo.rows('SELECT * FROM settings')) m.settings[k] = JSON.parse(v);
    for (const [k, v] of repo.rows('SELECT * FROM link_aliases')) m.linkAliases[k] = v;
    if (repo.value('PRAGMA user_version') >= 3) {
      const state = repo.rows('SELECT settings FROM planner_state')[0];
      if (state) {
        const planner = { settings: JSON.parse(state[0]) };
        for (const [key, table] of RECORDS) { planner[key] = {}; for (const [id, payload] of repo.rows(`SELECT id, payload FROM ${table}`)) planner[key][id] = JSON.parse(payload); }
        m.planner = planner;
      }
    }
    m.archiveIndex = repo.rows('SELECT item,filename,metadata FROM archive_index ORDER BY position').map(([item, filename, meta]) => { const e = JSON.parse(meta); e.id = item; e.archiveFile = filename; return e; });
    const positions = new Map(), items = [];
    for (const r of repo.rows("SELECT i.*,p.ordering,p.root_code,p.collapsed,pp.item FROM items i JOIN placement_keys k ON k.item=i.id JOIN placements p ON p.id=COALESCE('linked:'||json_extract(i.extras,'$.locationId'),k.placement) AND p.item=i.id LEFT JOIN placements pp ON pp.id=p.parent ORDER BY i.sequence")) {
      const i = JSON.parse(r[9]);
      ['id', 'type', 'title', 'content', 'status', 'createdAt', 'updatedAt'].forEach((k, n) => { i[k] = r[n]; });
      i.archived = !!r[7]; i.order = r[10]; i.rootId = r[11] ?? null; i.collapsed = !!r[12]; i.parentId = r[13] ?? null; i.occurrenceStates = {};
      if (positions.has(i.id)) fail('This version requires one placement per item');
      positions.set(i.id, items.length); items.push(i);
    }
    const at = id => items[positions.get(id) ?? fail('Missing item (' + id + ')')];
    for (const [id, f, , value] of repo.rows('SELECT * FROM item_values ORDER BY item,field,position')) arr(at(id)[f]).push(value);
    for (const [id, day, status] of repo.rows('SELECT * FROM occurrence_states')) at(id).occurrenceStates[day] = status;
    for (const [id, a, b, extras] of repo.rows('SELECT * FROM targets')) { const o = JSON.parse(extras); o.startMonth = a; o.endMonth = b; at(id).target = o; }
    for (const [id, a, extras] of repo.rows('SELECT * FROM milestones')) { const o = JSON.parse(extras); o.targetWeek = a; at(id).milestone = o; }
    for (const [id, f, n, d, pattern] of repo.rows('SELECT * FROM recurrence')) { const o = JSON.parse(pattern); o.frequency = f; o.interval = n; o.startDate = d; at(id).recurrence = o; }
    m.items = items;
    readLocations(repo, m);
    return m;
  }
  function readLocations(repo, model) {
    if (model.schemaVersion !== 11) {
      if (repo.rows('SELECT 1 FROM placements p LEFT JOIN placement_keys k ON k.placement=p.id WHERE k.item IS NULL LIMIT 1').length) fail('Unexpected extra location in legacy library');
      return;
    }
    const extra = {};
    for (const [id, item, parent, order, root, collapsed, primary] of repo.rows("SELECT p.id,p.item,p.parent,p.ordering,p.root_code,p.collapsed,k.item FROM placements p LEFT JOIN placement_keys k ON k.placement=p.parent JOIN items i ON i.id=p.item JOIN placement_keys own ON own.item=p.item WHERE p.id<>COALESCE('linked:'||json_extract(i.extras,'$.locationId'),own.placement)")) {
      const address = parent == null ? null : (primary ?? (parent.startsWith('linked:') ? parent.slice(7) : fail('Unknown placement address')));
      if (!id.startsWith('linked:')) fail('Unknown linked placement');
      extra[id.slice(7)] = { item, parent: address, order, rootId: root ?? null, collapsed: !!collapsed };
    }
    model.locations = extra;
  }

  // ---- Managed files a library needs (images.rs, portable.rs required) ---------------------------------------
  // A file kept in the attachment folder (its record has `file`): not part of the library file.
  const outside = meta => typeof field(meta, 'file') === 'string' && meta.file !== '';
  function references(text, prefix, catalog, out, strict) {
    let at = text.indexOf(prefix);
    for (; at >= 0; at = text.indexOf(prefix, at + 1)) {
      const tail = text.slice(at + prefix.length), hash = tail.slice(0, 64);
      if (hash.length < 64 || !/^[0-9a-f]{64}$/.test(hash) || tail[64] !== '.') continue;
      const suffix = /^[A-Za-z0-9]*/.exec(tail.slice(65))[0];
      if (strict) {
        if (!['gif', 'jpg', 'png', 'heif', 'webp', 'svg'].includes(suffix)) continue;
        const meta = field(catalog, hash); if (meta === null) fail('Managed image has no inventory record');
        if (field(meta, 'extension') !== suffix) fail('Image reference has an incorrect file extension');
        if (!['png', 'gif', 'jpg', 'svg', 'webp', 'heif'].includes(meta.extension)) fail('Invalid managed image type');
        if (outside(meta)) continue;
        const bytes = u64(field(meta, 'bytes')); if (bytes === null) fail('Missing image size');
        out.set(hash, [meta.extension, bytes]);
      } else {
        const meta = field(catalog, hash); if (meta === null) continue;
        const ext = field(meta, 'extension'); if (typeof ext !== 'string') fail('Missing attachment type');
        if (!/^[a-z0-9]{1,10}$/.test(ext) || ext !== suffix) fail('Attachment reference has an incorrect file extension');
        if (outside(meta)) continue;
        const bytes = u64(field(meta, 'bytes')); if (bytes === null) fail('Missing attachment size');
        out.set(hash, [ext, bytes]);
      }
    }
  }
  async function required(repo, objects, limits = LIMITS) {
    await repo.check();
    const model = repo.load(), inventory = repo.inventory();
    const texts = [];
    for (const item of arr(model.items)) texts.push(typeof item.content === 'string' ? item.content : '');
    if (isObj(field(field(model, 'planner'), 'meetings'))) for (const m of Object.values(model.planner.meetings)) texts.push(typeof field(m, 'content') === 'string' ? m.content : '');
    const archiveTexts = [];
    const result = new Map();
    const add = (hash, bytes) => {
      if (!validHash(hash)) fail('Invalid managed object hash');
      if (result.has(hash) && result.get(hash) !== bytes) fail('Conflicting object lengths');
      result.set(hash, bytes);
    };
    const imageRaw = repo.metadata('imageAssets'), fileRaw = repo.metadata('fileAssets');
    for (const id of sortedKeys(inventory)) {
      const [hash, bytes] = inventory[id];
      if (!validHash(hash) || bytes > limits.bytes) fail('Invalid archive inventory');
      const data = objects.get(hash);
      if (!data || data.length !== bytes || await digest(data) !== hash) fail('Cold archive failed verification');
      const archive = verifyArchive(model, id, data);
      for (const item of arr(archive.items)) archiveTexts.push(typeof item.content === 'string' ? item.content : '');
      add(hash, bytes);
    }
    if (imageRaw === null) for (const t of [...texts, ...archiveTexts]) references(t, 'assets/', null, new Map(), true);
    const files = new Map();
    if (imageRaw !== null) { const catalog = JSON.parse(imageRaw); for (const t of [...texts, ...archiveTexts]) references(t, 'assets/', catalog, files, true); }
    if (fileRaw !== null) {
      const catalog = JSON.parse(fileRaw), attachments = new Map();
      for (const t of [...texts, ...archiveTexts]) references(t, 'attachments/', catalog, attachments, false);
      for (const [hash, value] of attachments) { if (files.has(hash)) { if (files.get(hash)[1] !== value[1]) fail('Conflicting managed file lengths'); continue; } files.set(hash, value); }
    }
    for (const [hash, [, bytes]] of files) add(hash, bytes);
    if (result.size + 2 > limits.entries) fail('Too many managed objects');
    let total = 0;
    for (const [hash, bytes] of [...result].sort((a, b) => keyOrder(a[0], b[0]))) {
      total += bytes; if (total > limits.bytes) fail('Managed objects exceed the configured size limit');
      const data = objects.get(hash);
      if (!data || data.length !== bytes || await digest(data) !== hash) fail('Required managed file is missing or damaged');
    }
    const out = {}; for (const hash of [...result.keys()].sort(keyOrder)) out[hash] = result.get(hash);
    return out;
  }

  // ---- Stored (uncompressed) ZIP, as portable.rs writes and accepts ------------------------------------------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(bytes) { let c = 0xffffffff; for (let n = 0; n < bytes.length; n++) c = CRC[(c ^ bytes[n]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  function writeZip(entries) {
    const parts = [], central = []; let offset = 0;
    for (const [name, data] of entries) {
      const n = utf8(name), crc = crc32(data);
      if (data.length >= 0xffffffff || offset >= 0xffffffff) fail('The library file is too large for the browser version');
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0, true); local.setUint16(8, 0, true);
      local.setUint16(10, 0, true); local.setUint16(12, 0x21, true); local.setUint32(14, crc, true);
      local.setUint32(18, data.length, true); local.setUint32(22, data.length, true); local.setUint16(26, n.length, true); local.setUint16(28, 0, true);
      const dir = new DataView(new ArrayBuffer(46));
      dir.setUint32(0, 0x02014b50, true); dir.setUint16(4, 20, true); dir.setUint16(6, 20, true); dir.setUint16(8, 0, true); dir.setUint16(10, 0, true);
      dir.setUint16(12, 0, true); dir.setUint16(14, 0x21, true); dir.setUint32(16, crc, true); dir.setUint32(20, data.length, true); dir.setUint32(24, data.length, true);
      dir.setUint16(28, n.length, true); dir.setUint16(30, 0, true); dir.setUint16(32, 0, true); dir.setUint16(34, 0, true); dir.setUint16(36, 0, true);
      dir.setUint32(38, 0, true); dir.setUint32(42, offset, true);
      parts.push(new Uint8Array(local.buffer), n, data); central.push(new Uint8Array(dir.buffer), n);
      offset += 30 + n.length + data.length;
    }
    const size = central.reduce((s, p) => s + p.length, 0), end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
    end.setUint32(12, size, true); end.setUint32(16, offset, true);
    const all = [...parts, ...central, new Uint8Array(end.buffer)], out = new Uint8Array(offset + size + 22);
    let at = 0; for (const p of all) { out.set(p, at); at += p.length; }
    return out;
  }
  // preflight_zip and verify's entry rules: one volume, no comment, only the expected stored files.
  function readZip(bytes, limits = LIMITS) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), length = bytes.length;
    if (length < 22) fail('This file is not a complete YTNH library. It may still be syncing or was cut off while copying. Wait for syncing to finish, or open a backup.');
    const e = length - 22;
    if (view.getUint32(e, true) !== 0x06054b50 || view.getUint16(e + 4, true) || view.getUint16(e + 6, true) || view.getUint16(e + 20, true) || view.getUint16(e + 8, true) !== view.getUint16(e + 10, true)) fail('This file is not a complete YTNH library. It may still be syncing or was cut off while copying. Wait for syncing to finish, or open a backup.');
    let count = view.getUint16(e + 10, true), size = view.getUint32(e + 12, true), offset = view.getUint32(e + 16, true);
    if (count === 0xffff || size === 0xffffffff || offset === 0xffffffff) {
      if (length < 98) fail('Truncated ZIP64 footer');
      const l = length - 42;
      if (view.getUint32(l, true) !== 0x07064b50 || view.getUint32(l + 4, true) || view.getUint32(l + 16, true) !== 1) fail('Unsupported multi-volume ZIP64');
      const position = Number(view.getBigUint64(l + 8, true));
      if (position > length - 98) fail('Invalid ZIP64 position');
      if (view.getUint32(position, true) !== 0x06064b50 || view.getBigUint64(position + 16, true) !== 0n || view.getBigUint64(position + 24, true) !== view.getBigUint64(position + 32, true)) fail('Invalid ZIP64 directory');
      count = Number(view.getBigUint64(position + 32, true)); size = Number(view.getBigUint64(position + 40, true)); offset = Number(view.getBigUint64(position + 48, true));
    }
    if (count < 2 || count > limits.entries || size > 32 * 1024 * 1024 || offset + size > length - 22) fail('Portable ZIP directory exceeds supported limits');
    const decoder = new TextDecoder('utf-8', { fatal: true }), files = new Map();
    let at = offset, total = 0;
    for (let n = 0; n < count; n++) {
      if (at + 46 > offset + size || view.getUint32(at, true) !== 0x02014b50) fail('Invalid portable ZIP directory');
      const madeBy = view.getUint16(at + 4, true), flags = view.getUint16(at + 8, true), method = view.getUint16(at + 10, true), crc = view.getUint32(at + 16, true);
      let csize = view.getUint32(at + 20, true), usize = view.getUint32(at + 24, true);
      const nameLength = view.getUint16(at + 28, true), extraLength = view.getUint16(at + 30, true), commentLength = view.getUint16(at + 32, true);
      const external = view.getUint32(at + 38, true); let local = view.getUint32(at + 42, true);
      const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength));
      let x = at + 46 + nameLength; const xEnd = x + extraLength;
      while (x + 4 <= xEnd) {
        const id = view.getUint16(x, true), len = view.getUint16(x + 2, true); let p = x + 4;
        if (id === 1) {
          if (usize === 0xffffffff) { usize = Number(view.getBigUint64(p, true)); p += 8; }
          if (csize === 0xffffffff) { csize = Number(view.getBigUint64(p, true)); p += 8; }
          if (local === 0xffffffff) { local = Number(view.getBigUint64(p, true)); p += 8; }
        }
        x += 4 + len;
      }
      at = xEnd + commentLength;
      const mode = (madeBy >> 8) === 3 ? (external >>> 16) & 0o170000 : 0;
      const allowed = name === 'manifest.json' || name === 'library.sqlite' || (name.startsWith('objects/') && validHash(name.slice(8)));
      if (!allowed || name.endsWith('/') || (mode !== 0 && mode !== 0o100000) || (flags & 1) || method !== 0 || csize !== usize) fail('Unsupported or unsafe portable entry');
      if (local + 30 > length || view.getUint32(local, true) !== 0x04034b50) fail('Invalid local ZIP header');
      const localName = bytes.subarray(local + 30, local + 30 + view.getUint16(local + 26, true));
      if (decoder.decode(localName) !== name || view.getUint16(local + 8, true) !== method) fail('Inconsistent ZIP headers');
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      if (start + usize > offset) fail('Invalid portable entries');
      const data = bytes.subarray(start, start + usize);
      if (crc32(data) !== crc) fail('Portable file checksum mismatch');
      total += usize;
      if (total > limits.bytes || files.has(name)) fail('Invalid portable entries');
      files.set(name, data);
    }
    return files;
  }

  // ---- Portable package (portable.rs verify and create) ------------------------------------------------------
  function manifestText(m) {
    return '{"format":' + JSON.stringify(m.format) + ',"version":' + m.version + ',"state":' + canonical(m.state) +
      ',"database":{"sha256":' + JSON.stringify(m.database.sha256) + ',"bytes":' + m.database.bytes + '},"database_schema":' + m.database_schema +
      ',"objects":' + canonical(m.objects) + '}';
  }
  // Opens and checks a .ytnh file. Returns the repository, the files it carries and the file's fingerprint.
  async function openPackage(bytes, limits = LIMITS) {
    if (bytes.length > limits.bytes) fail('Portable file exceeds the configured size limit');
    const fingerprint = { sha256: await digest(bytes), bytes: bytes.length };
    const files = readZip(bytes, limits);
    const raw = files.get('manifest.json');
    if (!raw || raw.length > MANIFEST_LIMIT) fail('Missing or oversized manifest');
    let manifest; try { manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); } catch { fail('Unreadable manifest'); }
    if (isObj(manifest) && manifest.format === FORMAT && (manifest.version > VERSION || manifest.database_schema > 3)) fail(NEWER);
    const allowedKeys = ['format', 'version', 'state', 'database', 'database_schema', 'objects'];
    if (!isObj(manifest) || Object.keys(manifest).some(k => !allowedKeys.includes(k)) || !isObj(manifest.database) || !isObj(manifest.objects) || Object.keys(manifest.database).some(k => !['sha256', 'bytes'].includes(k))) fail('Unsupported portable format or incomplete inventory');
    if (manifest.format !== FORMAT || manifest.version !== VERSION || !validHash(manifest.database.sha256) || files.size !== Object.keys(manifest.objects).length + 2) fail('Unsupported portable format or incomplete inventory');
    const expected = new Map([['library.sqlite', manifest.database]]);
    for (const [hash, size] of Object.entries(manifest.objects)) { if (!validHash(hash)) fail('Invalid object path'); expected.set('objects/' + hash, { sha256: hash, bytes: size }); }
    const objects = new Map();
    for (const [name, d] of expected) {
      const data = files.get(name);
      if (!data || data.length !== d.bytes) fail('Missing file or incorrect entry length');
      if (await digest(data) !== d.sha256) fail('Portable file checksum mismatch');
      if (name !== 'library.sqlite') objects.set(d.sha256, data.slice());
    }
    const repo = Repository.open(files.get('library.sqlite').slice());
    try {
      const needed = await required(repo, objects, limits);
      if (!same(needed, manifest.objects) || !same(repo.revisionInfo(), manifest.state) || repo.value('PRAGMA user_version') !== manifest.database_schema) fail('Snapshot revision or required files differ from manifest');
    } catch (error) { repo.close(); throw error; }
    return { repo, manifest, fingerprint, objects };
  }
  // Packs a repository and its files into a new .ytnh file, then checks the result like opening it would.
  async function writePackage(repo, objects, limits = LIMITS) {
    const snapshot = repo.export();
    const copy = Repository.open(snapshot);
    let manifest;
    try {
      const needed = await required(copy, objects, limits);
      manifest = { format: FORMAT, version: VERSION, state: copy.revisionInfo(), database: { sha256: await digest(snapshot), bytes: snapshot.length }, database_schema: copy.value('PRAGMA user_version'), objects: needed };
    } finally { copy.close(); }
    const text = manifestText(manifest);
    if (utf8(text).length > MANIFEST_LIMIT) fail('Manifest exceeds the supported size');
    const entries = [['manifest.json', utf8(text)], ['library.sqlite', snapshot]];
    for (const hash of Object.keys(manifest.objects)) entries.push(['objects/' + hash, objects.get(hash)]);
    const bytes = writeZip(entries);
    const check = await openPackage(bytes, limits);
    check.repo.close();
    if (!same(check.manifest, manifest)) fail('Package verification mismatch');
    return { bytes, manifest, fingerprint: check.fingerprint };
  }
  // Items another copy changed after `base` (for Keep Both), or null when `base` is not in its history.
  return { init, Repository, openPackage, writePackage, readZip, writeZip, validate, verifyArchive, archiveNames, canonical, same, digest, uuid, LIMITS };
});

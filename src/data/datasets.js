// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dataset service: one SQLite file per dataset, held in a sql.js worker while open and persisted to
 * IndexedDB. Each file has four tables:
 *   data       the rows, one column per dataset column
 *   _columns   position, name, type, label, format, source_name
 *   _meta      key/value: id, name, description, createdAt, updatedAt, rowCount, columnCount, source, importOptions, placeBasis (a model's
 *              confirmation that its place has no plan, data/plan-basis), underlays (a model's drawings under its storeys in plan,
 *              data/underlays: a viewing aid, never in the IFC file, B-134), savedViews (a model's named views in 3D, ui/bearbeta/model-scene), viewFilm (the film between them, ui/bearbeta/view-film-view), alternatives (a model's design alternatives, data/design-options), caseProperty (the property a person has said holds the case numbers, {set, name}, docgen/model-parts)
 *   _log       ts, action, details (JSON) – the operations log that later becomes "recept"
 * The same file is what R reads through RSQLite, so the schema is the contract between JS and R.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/datasets', ['engines/sqlite', 'platform/storage/idb', 'data/types', 'platform/sync', 'platform/storage/places', 'data/place-versions', 'data/heading-rows', 'platform/turns', 'platform/digest', 'data/credit', 'data/whole-tables', 'data/project-ties', 'data/permit-tried'], (sqlite, idb, types, sync, places, placeVersions, headingRows, turns, digest, credit, wholeTables, ties, permitTried) => {
    /** @type {Map<string, {engine: any, meta: any, columns: any[]}>} */
    const openHandles = new Map();
    const listeners = new Set();
    const META_KEYS = ['id', 'name', 'shortName', 'description', 'createdAt', 'updatedAt', 'rowCount', 'columnCount', 'source', 'importOptions', 'rules', 'folder', 'tags', 'kind', 'placeBasis', 'ventilationControl', 'sensitivity', 'underlays', 'links', 'linkPlaces', 'alternatives', 'savedViews', 'viewFilm', 'planWork', 'planNorth', 'classTable', 'scheduleRules', 'guidMoves', 'photoPoints', 'builder', 'caseProperty', 'climateValues', 'drawStatus', 'requirementTable', 'drawingsAt'];
    /**
     * When a dataset or its sheets last changed. The sheets of a model have a time of their own (`drawingsAt`, saveSheets), so that what is computed from the
     * content, which goes by `updatedAt`, is not computed again when only a sheet changes (P-2870); what shows, writes or shares the sheets goes by this.
     * @param {any} meta @returns {string}
     */
    const changedAt = (meta) => { const [a, b] = [String((meta && meta.updatedAt) || ''), String((meta && meta.drawingsAt) || '')]; return b > a ? b : a; };
    /**
     * How sensitive a dataset is (ISO 19650-5, PLAN 28 step 4, phase 5 of modelling): open, for anyone; internal, for the project;
     * sensitive, for those who need to know. '' (or none) is not assessed. The review before sharing names a sensitive dataset on
     * every way out, and an internal one too on the ways to anyone (a published site).
     */
    const SENSITIVITIES = ['open', 'internal', 'sensitive'];
    /** Metadata of the dataset kinds (set by their importers), restored with the file on undo and version restore. */
    const KIND_META_KEYS = ['graph', 'plan', 'documents', 'images', 'model', 'models', 'field', 'facets', 'dcat', 'raster', 'layers', 'ids', 'ifcx', 'drawings', 'classTable', 'scheduleRules', 'guidMoves', 'photoPoints', 'builder', 'caseProperty', 'climateValues', 'requirementTable'];
    /** Tables with people's words about a model (data/approvals, data/clash-store) and the files of its diary (data/log-files), not its content: an undo or a restored version keeps those there are now. */
    const KEPT_TABLES = ['_clash_checks', '_clash_found', '_clash_parts', '_clash_approved', '_approved', '_clash_tests', '_clash_distances', '_control_plan', '_control_verif', '_control_files', '_control_plan_info', '_logbook_files'];
    /** Kinds of datasets: what the file holds and which views apply (data/kinds says what each one is). */
    const KINDS = ['table', 'graph', 'document', 'images', 'model', 'plan', 'raster', 'layers', 'ids', 'ifcx'];

    // ---- folders and tags: how the dataset list is organised; stored in _meta, so they travel with the file ----
    /** A folder path: segments separated by "/", trimmed, without empty segments; '' is the root. */
    function normalizeFolder(path) {
      return String(path || '').split('/').map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean).join('/').slice(0, 200);
    }
    /** Tags: trimmed, non-empty and unique, in the given order; a string is split on commas. */
    function normalizeTags(tags) {
      const list = Array.isArray(tags) ? tags : String(tags || '').split(',');
      const out = [];
      for (const raw of list) {
        const tag = String(raw || '').trim().replace(/\s+/g, ' ').slice(0, 60);
        if (tag && !out.includes(tag)) out.push(tag);
      }
      return out;
    }
    /** Every folder path in use by the given datasets, parents included, sorted. */
    function folderPaths(list) {
      const set = new Set();
      for (const d of list) {
        const segs = normalizeFolder(d.folder).split('/').filter(Boolean);
        for (let i = 1; i <= segs.length; i++) set.add(segs.slice(0, i).join('/'));
      }
      return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    }

    // ---- short names: an identifier per dataset for SQL across datasets, dm_read() in R and chart files ----
    /** Hard limit for a short name (user-typed) and the target length for derived ones. */
    const SHORT_MAX = 20;
    const SHORT_TARGET = 15;
    const SHORT_NAME = /^[a-z][a-z0-9_]{0,19}$/;
    /** Words that may be used neither as SQL identifiers (SQLite keywords, our own tables) nor as R names. */
    const RESERVED_SHORT = new Set(['data', 'main', 'temp', 'df', 'rowid', 'sqlite_master', 'sqlite_schema', 'sqlite_sequence', 'select', 'from', 'where', 'table', 'index', 'view', 'join', 'on', 'as', 'and', 'or', 'not', 'null', 'order', 'group', 'by', 'limit', 'offset', 'union', 'all', 'distinct', 'case', 'when', 'then', 'else', 'end', 'in', 'is', 'like', 'between', 'exists', 'having', 'values', 'insert', 'update', 'delete', 'set', 'into', 'create', 'drop', 'alter', 'with', 'using', 'left', 'right', 'inner', 'outer', 'cross', 'natural', 'true', 'false',
      'default', 'primary', 'key', 'references', 'check', 'constraint', 'column', 'add', 'rename', 'to', 'escape', 'glob', 'regexp', 'match', 'collate', 'cast', 'pragma', 'explain', 'begin', 'commit', 'rollback', 'transaction', 'replace', 'attach', 'detach', 'database', 'temporary', 'trigger', 'vacuum', 'reindex', 'analyze', 'recursive', 'window', 'over', 'partition', 'filter', 'if', 'repeat', 'while', 'function', 'for', 'next', 'break', 'inf', 'nan', 'na']);
    /** Filler words dropped when a short name is derived (Swedish, Danish, Norwegian, Finnish, Icelandic, English). */
    const STOP_WORDS = new Set(['per', 'och', 'av', 'i', 'for', 'fran', 'med', 'till', 'pa', 'om', 'en', 'ett', 'og', 'af', 'fra', 'ved', 'et', 'ja', 'tai', 'mukaan', 'eftir', 'a', 'ad', 'um', 'the', 'of', 'and', 'in', 'by', 'to', 'at', 'an']);
    /** ASCII folding of a dataset name into lower-case words (å ä → a, ö ø → o, æ → ae, þ → th, ð → d, accents removed). */
    function asciiWords(name) {
      let s = String(name || '').toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[åä]/g, 'a').replace(/ö/g, 'o').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss').replace(/þ/g, 'th').replace(/ð/g, 'd');
      s = s.normalize('NFD').replace(/[̀-ͯ]/g, '');
      return s.split(/[^a-z0-9]+/).filter(Boolean);
    }
    /**
     * A short name derived from a dataset name: lower-case ASCII letters, digits and underscores, starting
     * with a letter, normally within SHORT_TARGET characters. Filler words are dropped, words are added while
     * they fit and a year is kept as a suffix ("Befolkning per kommun 2024" becomes "befolkning_2024"). A first
     * word that is longer than the room left is kept whole when the result stays within SHORT_MAX
     * ("arbetsloshet_2020"), otherwise cut.
     */
    function shortNameFrom(name) {
      const words = asciiWords(name);
      const content = words.filter((w) => !STOP_WORDS.has(w));
      const pool = content.length ? content : words;
      const isYear = (w) => /^(1[89]|20)\d\d$/.test(w);
      const year = pool.find(isYear) || '';
      const rest = pool.filter((w) => !isYear(w));
      const room = SHORT_TARGET - (year ? year.length + 1 : 0);
      let s = '';
      for (const w of rest) {
        const cand = s ? s + '_' + w : w;
        if (cand.length <= room) s = cand; else break;
      }
      if (!s && rest.length) {
        const first = rest[0];
        s = first.length + (year ? year.length + 1 : 0) <= SHORT_MAX ? first : first.slice(0, Math.max(3, room));
      }
      if (year) s = s ? s + '_' + year : year;
      if (!s) s = 'datamangd';
      if (!/^[a-z]/.test(s)) s = ('d_' + s).slice(0, SHORT_MAX);
      if (RESERVED_SHORT.has(s)) s = s.slice(0, SHORT_MAX - 2) + '_1';
      return s;
    }
    /** A short name not used by any other dataset (suffix _2, _3, ... when needed). */
    async function uniqueShortName(base, excludeId) {
      const taken = new Set((await list('all')).filter((d) => d.id !== excludeId).map((d) => d.shortName).filter(Boolean));
      const root = SHORT_NAME.test(String(base || '')) && !RESERVED_SHORT.has(base) ? base : shortNameFrom(base);
      if (!taken.has(root)) return root;
      for (let i = 2; ; i++) {
        const suffix = '_' + i;
        const cand = root.slice(0, SHORT_MAX - suffix.length).replace(/_+$/g, '') + suffix;
        if (!taken.has(cand)) return cand;
      }
    }
    /** Normalise and check a user-typed short name; throws a message in the UI language when it cannot be used. */
    function validateShortName(value) {
      const s = String(value || '').trim().toLowerCase();
      if (!SHORT_NAME.test(s)) throw new Error(D.t('datasets.shortname.invalid'));
      if (RESERVED_SHORT.has(s)) throw new Error(D.t('datasets.shortname.reserved', { name: s }));
      return s;
    }
    /** Give datasets from older versions a short name (stored in the IndexedDB record; the file follows on the next save). */
    async function ensureShortNames() {
      const all = await list('all');
      let changed = 0;
      for (const record of all) {
        if (record.shortName) continue;
        const shortName = await uniqueShortName(record.name, record.id);
        await idb.putDataset(Object.assign({}, record, { shortName }));
        const open = openHandles.get(record.id);
        if (open) open.meta.shortName = shortName;
        changed++;
      }
      return changed;
    }

    const q = (ident) => '"' + String(ident).replace(/"/g, '""') + '"';
    function newId() { return 'ds_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
    function notify(type, payload) { for (const fn of listeners) { try { fn(type, payload); } catch (err) { console.error(err); } } }
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

    async function newEngine(bytes) {
      const engine = new sqlite.SqliteEngine();
      await engine.start();
      await engine.open(bytes);
      return engine;
    }

    function metaToRows(meta) {
      return META_KEYS.filter((k) => meta[k] !== undefined).map((k) => [k, typeof meta[k] === 'string' ? meta[k] : JSON.stringify(meta[k] === undefined ? null : meta[k])]);
    }
    function rowsToMeta(rows) {
      const meta = {};
      for (const [k, v] of rows) {
        if (k === 'rowCount' || k === 'columnCount' || k === 'source' || k === 'importOptions' || k === 'rules' || k === 'tags' || k === 'placeBasis' || k === 'ventilationControl' || k === 'underlays' || k === 'links' || k === 'linkPlaces' || k === 'alternatives' || k === 'savedViews' || k === 'viewFilm' || k === 'planWork' || k === 'drawStatus' || KIND_META_KEYS.includes(k)) { try { meta[k] = JSON.parse(v); } catch (_e) { meta[k] = v; } }
        else meta[k] = v;
      }
      return meta;
    }

    /**
     * Create a dataset from parsed rows.
     * @param {{name: string, columns: Array<{name: string, type: string, label?: string, sourceName?: string}>, rows: any[][], source?: any, importOptions?: any, description?: string}} input
     */
    async function create(input) {
      const handle = await createEmpty(input);
      await appendImportRows(handle, input.rows);
      return finishImport(handle);
    }

    /**
     * Create the tables of a new dataset without rows, for chunked imports: follow with appendImportRows()
     * per chunk and finishImport() (or abortImport() on failure). The dataset is not listed, saved
     * or announced until finishImport().
     * @param {{name: string, columns: Array<{name: string, type: string, label?: string, sourceName?: string}>, source?: any, importOptions?: any, description?: string}} input
     */
    /**
     * The mark of what is made of other datasets (ISO 19650-5): the strictest of theirs that holds something back, so that the review before sharing
     * names a selection or a copy too. An open one, or one nobody has judged, says nothing of what is made of it. @param {string[]} ids @param {string} [own] its mark so far
     */
    async function markOf(ids, own = '') {
      let at = SENSITIVITIES.indexOf(own);
      for (const id of ids) { const n = SENSITIVITIES.indexOf(((await get(id).catch(() => null)) || {}).sensitivity); if (n > 0 && n > at) at = n; }
      return at < 0 ? '' : SENSITIVITIES[at];
    }
    /** What a column says of its times: the zone they stand in, after the description it has. @param {any} c */
    const describe = (c) => [c.description, c.zone ? D.t('import.zone.column', { zone: c.zone }) : ''].filter(Boolean).join(' ') || null;
    /** The zones of columns ({name, zone}) by name, or null without any. @param {any[]} columns */
    const zonesIn = (columns) => { const z = columns.filter((c) => c.zone).map((c) => [c.name, c.zone]); return z.length ? Object.fromEntries(z) : null; };
    /**
     * The zones that times on their way in brought: kept with the import's options, for the rows that come later, and said in the
     * columns' descriptions. @param {any} handle @param {Array<{name: string, zone?: string}>} columns
     */
    async function setZones(handle, columns) {
      const had = (handle.meta.importOptions && handle.meta.importOptions.zones) || {};
      const zones = zonesIn(columns.filter((c) => c.zone && !had[c.name] && handle.columns.some((x) => x.name === c.name)));
      if (!zones) return;
      handle.meta.importOptions = Object.assign({}, handle.meta.importOptions || {}, { zones: Object.assign({}, had, zones) });
      await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['importOptions', JSON.stringify(handle.meta.importOptions)]);
      await writeColumns(handle, handle.columns.map((c) => (zones[c.name] ? Object.assign({}, c, { description: describe({ description: c.description, zone: zones[c.name] }) }) : c)));
    }
    async function createEmpty(input) {
      const id = newId();
      const engine = await newEngine();
      const names = types.cleanColumnNames(input.columns.map((c) => c.name));
      const columns = input.columns.map((c, i) => ({ position: i, name: names[i], type: c.type || 'text', label: c.label || names[i], format: null, sourceName: c.sourceName || c.name, description: describe(c), unit: c.unit || null, valueLabels: normaliseValueLabels(c.valueLabels) }));
      await engine.run(`create table data (${columns.map((c) => `${q(c.name)} ${types.sqlType(c.type)}`).join(', ')})`);
      await engine.run(`create table _columns (${COLUMN_FIELDS.map((f) => `${f} ${f === 'position' ? 'integer' : 'text'}`).join(', ')})`);
      await engine.run('create table _meta (key text primary key, value text)');
      await engine.run('create table _log (ts text, action text, details text)');
      await engine.insertRows('_columns', COLUMN_FIELDS, columns.map(columnRow));
      const now = new Date().toISOString();
      const shortName = await uniqueShortName(input.shortName || input.name || 'datamangd');
      const zones = zonesIn(input.columns.map((c, i) => ({ name: names[i], zone: c.zone })));
      const meta = {
        id, name: input.name || D.t('datasets.untitled'), shortName, description: input.description || '', createdAt: now, updatedAt: now,
        rowCount: 0, columnCount: columns.length, source: (await ties.inherit(await credit.inherit(input.source, get), get)) || null, importOptions: zones ? Object.assign({}, input.importOptions || {}, { zones }) : input.importOptions || null,
        folder: normalizeFolder(input.folder), tags: normalizeTags(input.tags), kind: KINDS.includes(input.kind) ? input.kind : 'table',
      };
      const mark = await markOf(ties.refs({ source: meta.source })); if (mark) /** @type {any} */ (meta).sensitivity = mark;
      await engine.insertRows('_meta', ['key', 'value'], metaToRows(meta));
      const handle = { engine, meta, columns, importing: true };
      openHandles.set(id, handle);
      return handle;
    }

    /** Insert a chunk of rows (arrays in column order) into a dataset being imported (see createEmpty). */
    async function appendImportRows(handle, rows) {
      if (!rows || !rows.length) return 0;
      // A portion is sent in a few milliseconds however wide the table is (P-3157).
      await handle.engine.insertRows('data', handle.columns.map((c) => c.name), rows, Math.min(20000, Math.max(500, Math.floor(100000 / handle.columns.length))));
      return rows.length;
    }

    /** Complete a chunked import: counts, log, first save and the 'created' event. */
    async function finishImport(handle, extra = {}) {
      delete handle.importing;
      await refreshCounts(handle);
      if (extra.importOptions) {
        const zones = handle.meta.importOptions && handle.meta.importOptions.zones;
        if (zones) extra.importOptions = Object.assign({}, extra.importOptions, { zones });
        handle.meta.importOptions = extra.importOptions;
        await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['importOptions', JSON.stringify(extra.importOptions)]);
      }
      await appendLog(handle, 'import', Object.assign({ source: handle.meta.source, rows: handle.meta.rowCount, columns: handle.columns.map((c) => ({ name: c.name, type: c.type })) }, extra.streamed ? { streamed: true } : {}));
      await persist(handle);
      notify('created', handle.meta);
      sync.broadcast('datasets', 'created', { id: handle.meta.id, name: handle.meta.name });
      return handle.meta;
    }

    /** Abandon a chunked import after an error or cancellation: nothing was saved. */
    function abortImport(handle) {
      try { handle.engine.terminate(); } catch (_err) { /* ignore */ }
      openHandles.delete(handle.meta.id);
    }

    const recordOf = (handle) => Object.assign({}, handle.meta, { columns: handle.columns.map((c) => ({ name: c.name, type: c.type, label: c.label })) });
    /** What is being written now: a write begun without a wait (the notes of a plan) is not in the timers, and closing the dataset under it would lose it. @type {Set<Promise<any>>} */
    const going = new Set();
    /** @template T @param {Promise<T>} work @returns {Promise<T>} */
    function begun(work) { const end = () => { going.delete(work); guard(); }; going.add(work); guard(); work.then(end, end); return work; }
    const persist = (/** @type {any} */ handle) => begun(write(handle).catch((err) => { if (err && err.code === 'changed') return clashed(handle, err.file); throw err; }));
    // ---- the same dataset changed in two tabs (P-2337): the one who saves last chooses, and nothing is written before that ----
    // The same holds for one that lies in a folder, in a file or behind the bridge, when another computer or program has written it there (P-2347).
    /** The datasets whose own changes wait for a choice, with the stamp of what is stored and, when it was written in its place, what lies there. @type {Map<string, {base: string, file?: {mark: string, sha: string, place: string, modified: number}}>} */
    const clashes = new Map();
    /** Throws ('changed') when the record is another than the one the handle was read from or last wrote. @param {any} handle */
    async function untouched(handle) {
      if (handle.base === undefined) return;
      const now = await idb.getDataset(handle.meta.id);
      if (now && idb.stampOf(now) !== handle.base) throw idb.changed();
    }
    /**
     * Throws ('changed', with what lies there in `file`) when a dataset's file in its place is another than the one the handle was read from
     * or last wrote. The mark (size and time) tells that nothing has happened; another mark says only that it was written, and then the
     * content decides, so that a file that was copied or synchronised as it is asks nothing. One that is gone is written anew.
     * @param {any} handle @param {any} look platform/storage/places' stat
     */
    async function sameFile(handle, look) {
      if (!look) { if (handle.file) D.log('datasets', 'the file is no longer in its place and is written there again', handle.meta.placeFile); return; }
      const had = handle.file || { mark: '', sha: '' };
      if (look.mark && look.mark === had.mark) return;
      const sha = await digest.sha256Hex(await look.bytes());
      if (sha === had.sha) { handle.file = { mark: look.mark, sha }; return; }
      throw Object.assign(idb.changed(), { file: { mark: look.mark, sha, place: (places.get(handle.meta.place) || { name: '' }).name, modified: look.modified } });
    }
    const inPlace = async (/** @type {any} */ handle) => { if (handle.meta.place) await sameFile(handle, await places.stat(handle.meta.place, handle.meta.placeFile)); };
    /**
     * A save that another tab came before: the changes stay in the engine here, held as those the browser refused, and it is said
     * ('clash', the shell). Each try to save after that says it again. @param {any} handle @param {any} [file] what lies in its place @returns {Promise<any>} the record as it is here
     */
    async function clashed(handle, file) {
      const { id, name } = handle.meta; const own = recordOf(handle);
      const now = await idb.getDataset(id);
      if (!now || handle.removed || openHandles.get(id) !== handle) return own;
      clashes.set(id, Object.assign({ base: idb.stampOf(now) }, file ? { file } : {})); unsaved.set(id, ''); guard();
      D.log('datasets', file ? 'written in its place since it was read here; the changes here wait for a choice' : 'saved in another tab since it was read here; the changes here wait for a choice', id);
      notify('clash', Object.assign({ id, name }, clashOf(id)));
      notify('updated', own);
      return own;
    }
    /** Whether a dataset's own changes wait for a choice (resolveClash). @param {string} id */
    const inClash = (id) => clashes.has(id);
    /** Where the other one was saved: the place's name and when, or an empty name for another tab; null when nothing waits. @param {string} id @returns {{place: string, modified: number}|null} */
    function clashOf(id) { const c = clashes.get(id); return c ? { place: c.file ? c.file.place : '', modified: c.file ? c.file.modified : 0 } : null; }
    /**
     * The choice between what was changed here and what another tab, or another computer in the dataset's folder, has saved: 'mine' writes what is here over it, 'theirs' lets go of
     * what is here, and 'copy' saves what is here as a new dataset first. What fails leaves both as they were. A third save meanwhile is
     * a new clash. @param {string} id @param {'mine'|'theirs'|'copy'} choice @param {{name?: string}} [options] the copy's name
     * @returns {Promise<any>} the copy's metadata, or the dataset's
     */
    async function resolveClash(id, choice, options = {}) {
      const handle = openHandles.get(id);
      if (!handle || !clashes.has(id)) return get(id);
      const c = /** @type {any} */ (clashes.get(id));
      if (choice === 'mine') {
        const record = await idb.getDataset(id);
        if (record) {
          // What is no content is the stored one's: the versions, of which each tab adds its own, where the dataset lies and whether it is in the trash.
          for (const key of ['versions', 'place', 'placeFile', 'trashed']) if (record[key] === undefined) delete handle.meta[key]; else handle.meta[key] = record[key];
          // The other's steps go with the file they stood beside.
          const steps = await idb.steps(id);
          handle.steps = steps.length ? steps[steps.length - 1].index : 0;
        }
        // Of a file only the one that was asked about is written over; what another tab wrote in the place is told by the record.
        handle.file = c.file ? { mark: c.file.mark, sha: c.file.sha } : handle.meta.place ? { mark: '', sha: (record && record.placeSha) || '' } : undefined;
        handle.base = c.base; clashes.delete(id);
        return save(id);
      }
      const copy = choice === 'copy' ? await duplicate(id, { name: options.name }) : null;
      // As when it is removed: a save under way here stops, and no new one finds the handle.
      clearTimeout(saveTimers.get(id)); saveTimers.delete(id); aids.delete(id);
      handle.removed = true; close(id);
      // The name and the rest of what the other computer wrote stand in its file, and are read with it.
      if (c.file) await ensureOpen(id);
      const record = await get(id);
      if (!c.file) notify('remote', { action: 'saved', id, name: record ? record.name : handle.meta.name });
      return copy || record;
    }
    async function write(handle) {
      // One tab at a time writes a given dataset file (Web Locks when available).
      return sync.withLock('ds:' + handle.meta.id, async () => {
        if (handle.removed) return recordOf(handle); // removed while waiting for the lock
        // Asked before the file is taken out of the engine too, so that a save that waits for an answer costs next to nothing.
        await untouched(handle); await inPlace(handle);
        await between(handle); const small = await writeRows(handle); if (small) return small;
        const upTo = handle.steps || 0; const undo = handle.meta.place ? null : undoOf(handle.meta.id);
        const bytes = await exported(handle); const { engine } = handle; const at = engine.exported;
        // A step that began while the file was taken out writes its rows in the journal: it is left, and what comes next is written whole too.
        if (handle.watching && handle.stepping) handle.watching.clean = false; else if (handle.watching) { handle.watching = null; await engine.unwatch(); }
        handle.meta.byteSize = bytes.byteLength;
        const record = Object.assign(recordOf(handle), { rev: idb.stamp() });
        // A dataset that lives in a place (a folder on the computer, platform/storage/places) is written there, never into the browser.
        if (handle.meta.place) {
          await untouched(handle);
          const sha = await digest.sha256Hex(bytes);
          const mark = await places.write(handle.meta.place, handle.meta.placeFile, bytes, { before: (look) => sameFile(handle, look) });
          handle.file = { mark, sha }; record.placeSha = sha;
        } else await withUndo(undo, (list) => idb.saveBlob('ds:' + handle.meta.id, bytes, { id: handle.meta.id, upTo, record, was: handle.base, undo: list }, () => !handle.removed));
        if (handle.steps === upTo) handle.steps = 0;
        // Removed meanwhile: the catalogue entry must not come back without its file.
        if (handle.removed) return record;
        if (handle.meta.place) await idb.putDataset(record);
        handle.base = idb.stampOf(record); clashes.delete(record.id); engine.stored = Math.max(engine.stored, at);
        return record;
      });
    }

    // ---- what a step changed, row by row, in the place of the whole file (P-3179) ----
    /**
     * Has the rows that a step is about to change written down (engines/sqlite watch), so that the step can be taken back, and saved, by them
     * alone. Nothing is saved until `done`. @param {any} handle @returns {Promise<{changes: () => Promise<{at: number, forth: any, back: any}|null>, done: () => void}|null>} null when the dataset is one that has to be written whole
     */
    async function follow(handle) {
      if (!STEPPED[handle.meta.kind] || handle.meta.place || handle.importing || handle.passing) return null;
      handle.stepping = (handle.stepping || 0) + 1; let left = false; const done = () => { if (!left) { left = true; handle.stepping -= 1; } };
      try {
        const { id } = handle.meta; const clean = !owes(id) && !handle.engine.writing && !saveTimers.has(id) && !unsaved.has(id) && !aids.has(id);
        const on = await handle.engine.watch(); if (!on) { handle.watching = null; done(); return null; }
        // What was changed before anybody looked is not in the journal: then the file is written whole all the same.
        if (on.fresh || !handle.watching) handle.watching = { clean: clean && on.fresh };
        return { changes: () => handle.engine.changes(on.at), done };
      } catch (err) { done(); throw err; }
    }
    /** Nothing is written in the middle of a step that is followed: it waits, half a minute at most. @param {any} handle */
    async function between(handle) { for (let left = 300; handle.stepping && left && !handle.removed; left--) await new Promise((done) => setTimeout(done, 100)); }
    /**
     * What can be undone is written in the same go as the content it belongs to (data/recipes): a page that goes away between the two would else have the change and
     * no way back from it. Asked before the content is taken out; the answer gives the list, or null when it is written afterwards as before. @type {(id: string) => (() => Promise<any>)|null}
     */
    let undoOf = () => null;
    /** @template T @param {(() => Promise<any>)|null} undo @param {(list: any) => Promise<T>} put @returns {Promise<T>} */
    async function withUndo(undo, put) {
      const list = undo ? await undo().catch(() => null) : null;
      // No room for the list as well: the content goes before it.
      try { return await put(list); } catch (err) { if (!list || (err && /** @type {any} */ (err).code === 'changed')) throw err; D.log('datasets', 'saved without what can be undone', err); return put(null); }
    }
    /** The changed rows written beside the file, in one go with the record, when all that is not stored is in the journal. @param {any} handle @returns {Promise<any|null>} the record, null when the file has to be written whole */
    async function writeRows(handle) {
      const w = handle.watching; const { engine, meta } = handle;
      if (!w || !w.clean || handle.stepping || meta.place || (handle.steps || 0) >= MOST_STEPS) return null;
      handle.watching = null; const undo = undoOf(meta.id); const got = await engine.changes(0, true); const at = engine.exported;
      if (!got) return null;
      const record = Object.assign(recordOf(handle), { rev: idb.stamp() });
      const n = handle.removed ? 0 : await withUndo(undo, (list) => idb.addSteps(meta.id, handle.base, record, [got.forth], true, list));
      if (handle.removed) return record;
      if (!n) throw idb.changed();
      handle.steps = n; handle.base = idb.stampOf(record); clashes.delete(meta.id); engine.stored = Math.max(engine.stored, at); settleLater(handle);
      return record;
    }
    /** How long a dataset is left alone before its rows are put into its file, and the size from which that is longer: writing it takes seconds, and its memory once more. */
    let rest = 20000; const LARGE_FILE = 100e6; const LONGER = 6; const resters = new Map();
    /** @param {any} handle @param {number} [wait] */
    function settleLater(handle, wait = Math.min(2e9, rest * (Number(handle.meta.byteSize) > LARGE_FILE ? LONGER : 1))) {
      const { id } = handle.meta; clearTimeout(resters.get(id));
      resters.set(id, setTimeout(() => {
        resters.delete(id); if (openHandles.get(id) !== handle || !handle.steps || handle.removed) return;
        // Rows that nobody has compared with the model's file yet (data/tables-later) stay beside it, so that they are compared when it is opened again.
        if (changing(id) || handle.watching || saveTimers.has(id) || handle.unproved) { settleLater(handle); return; }
        settle(id, (fn) => during(id, fn)).catch((err) => D.log('datasets', 'the rows are still beside the file', err));
      }, wait));
    }
    /** A page that nobody looks at puts the rows into the files at once, for it may be left. */
    const settleHidden = () => { if (rest < 1e8) for (const id of Array.from(resters.keys())) { const handle = openHandles.get(id); if (handle && !handle.unproved) settleLater(handle, 1000); } };
    /** Who compares a model's rows with its file (data/tables-later); what is kept of a dataset waits for that. @type {(id: string) => Promise<any>} */
    let prove = async () => null;
    /** A file is not written in the middle of a step (its savepoint is open): the write waits for the step, half a minute at most. */
    async function exported(/** @type {any} */ handle) {
      for (let left = 300; ; left--) {
        try { return await handle.engine.export(); } catch (err) { if (!left || handle.removed || /** @type {any} */ (err).code !== 'busy') throw err; }
        await new Promise((done) => setTimeout(done, 100));
      }
    }

    /** The datasets a save is under way for, with how many. @type {Map<string, number>} */
    const saving = new Map();
    /** Whether something done here is not in the stored file yet: then the dataset is not closed for what another tab has saved. @param {string} id */
    const holds = (id) => saveTimers.has(id) || unsaved.has(id) || saving.has(id);

    /** The work under way in datasets, by those who say so (`during`), with how many. @type {Map<string, number>} */
    const works = new Map();
    /** While `work` runs the dataset is not closed for what another tab has saved, however long it waits between its statements. @template T @param {string} id @param {() => Promise<T>} work @returns {Promise<T>} */
    async function during(id, work) {
      works.set(id, (works.get(id) || 0) + 1);
      try { return await work(); } finally { const n = (works.get(id) || 1) - 1; if (n) works.set(id, n); else works.delete(id); }
    }
    /** Whether something stands in the open dataset that the stored file lacks, also what nobody has yet asked to have saved: a save is asked for after the last statement, not before the first. @param {string} id */
    const owes = (id) => { const h = openHandles.get(id); return !!h && !h.importing && !h.passing && h.engine.changed > h.engine.stored; };
    /** Whether the open dataset is being changed, or has a change that is not saved: then it is not closed under it. @param {string} id */
    const changing = (id) => { const h = openHandles.get(id); return !!h && !h.importing && !h.passing && (works.has(id) || owes(id) || h.engine.writing > 0 || h.engine.points.length > 0); };
    /**
     * What another tab said of a dataset that was being changed here: heard again when nothing is left of the change (a step that failed, a
     * statement taken back). A change that stands and that nobody has asked to have saved after a while is saved here, which asks.
     * @param {any} msg @param {string} id @param {number} [rested]
     */
    function later(msg, id, rested = 0) {
      const handle = openHandles.get(id); clearTimeout(handle.later);
      handle.later = setTimeout(() => {
        if (openHandles.get(id) !== handle || holds(id)) return;
        if (!changing(id)) { fromTab(msg); return; }
        const still = !works.has(id) && !handle.engine.writing && !handle.engine.points.length;
        if (still && rested >= 8) scheduleSave(id, 0); else later(msg, id, still ? rested + 1 : 0);
      }, 250);
    }

    // Other tabs: drop stale in-memory copies of datasets they saved or removed, then let the UI reload its lists.
    const fromTab = (msg) => {
      if (msg.kind !== 'datasets') return;
      const id = msg.payload && msg.payload.id;
      if (id && ['saved', 'deleted', 'trashed', 'restored'].includes(msg.action) && openHandles.has(id)) {
        if (holds(id)) D.log('datasets', 'remote change to a dataset with unsaved edits here; the next save asks', id);
        else if (changing(id)) later(msg, id);
        else close(id, true);
      }
      // `held`: this tab still shows its own.
      notify('remote', Object.assign({ action: msg.action }, msg.payload || {}, id && openHandles.has(id) ? { held: true } : {}));
    };
    sync.on(fromTab);
    /**
     * The open datasets against what is stored: one that another tab has saved since, without this one hearing of it, is taken as if
     * it had (P-638), and one in a folder that another computer has written there is read from it (P-2347); `quiet` when only a viewing aid or a word about it has changed. Asked when the tab is taken up again; a dataset with edits of its own on their way is left.
     * @returns {Promise<string[]>} the ids
     */
    async function lookAgain() {
      const stale = [];
      for (const [id, handle] of Array.from(openHandles)) {
        if (handle.importing || holds(id)) continue;
        const was = changedAt(handle.meta);
        const record = await idb.getDataset(id).catch(() => null);
        // Saved here meanwhile, or closed: the handle is not the one looked at.
        const same = () => !!record && openHandles.get(id) === handle && !holds(id) && changedAt(handle.meta) === was;
        if (!record || !same()) continue;
        if (!((handle.base !== undefined && idb.stampOf(record) !== handle.base) || (record.versions || []).length > (handle.meta.versions || []).length)) {
          // Not from another tab; one in a folder can have been written there. A place that is not reached now says nothing.
          if (!handle.meta.place || record.trashed) continue;
          const place = await inPlace(handle).then(() => '', (err) => (err && err.file ? err.file.place : ''));
          if (!place || !same() || changing(id)) continue;
          stale.push(id); close(id, true);
          await ensureOpen(id).catch((err) => { D.log('datasets', 'not read again from its place', err); notify('remote', { action: 'saved', id, name: record.name, place }); });
          continue;
        }
        stale.push(id);
        fromTab({ kind: 'datasets', action: 'saved', payload: Object.assign({ id, name: record.name, updatedAt: record.updatedAt }, changedAt(record) === was && (record.versions || []).length === (handle.meta.versions || []).length ? { quiet: true } : {}) });
      }
      return stale;
    }
    if (typeof document !== 'undefined') {
      const look = () => { if (document.visibilityState === 'visible') lookAgain().catch((err) => D.log('datasets', 'not looked at again', err)); };
      document.addEventListener('visibilitychange', look);
      globalThis.addEventListener('focus', look);
    }

    /** Earlier versions kept a kind's facts as text in datasets that came from a bundle; they are read as data. */
    function healRecord(record) {
      if (!record) return record;
      for (const key of KIND_META_KEYS) {
        if (typeof record[key] !== 'string') continue;
        try { record[key] = JSON.parse(record[key]); } catch (_err) { delete record[key]; }
      }
      return record;
    }
    /**
     * A record with whom to credit for what it was made from: one made before the credit was handed on (P-2474) has none written, so it is
     * looked up through those it was made from, each once (P-2487). The file is not changed. @param {any} record @param {(id: string) => Promise<any>} read @param {Set<string>} [seen]
     */
    async function credits(record, read, seen = new Set()) {
      if (!record || !record.source || record.source.attribution) return record;
      seen.add(record.id);
      record.source = await credit.inherit(record.source, async (id) => (seen.has(id) ? null : credits(await read(id), read, seen)));
      return record;
    }
    /**
     * The datasets of the workspace, newest first. What lies in the trash (`trashed` in the record) is left out unless asked for:
     * 'trash' gives only that, 'all' everything.
     * @param {'live'|'trash'|'all'} [which]
     */
    async function list(which = 'live') {
      const all = (await idb.listDatasets()).map((d) => (clashes.has(d.id) && openHandles.has(d.id) ? recordOf(openHandles.get(d.id)) : healRecord(d)));
      const known = new Map(all.map((d) => [d.id, d])); for (const d of all) await credits(d, async (id) => known.get(id));
      return which === 'all' ? all : all.filter((d) => (which === 'trash') === !!d.trashed);
    }
    async function get(id) { const open = openHandles.get(id); if (open && clashes.has(id)) return recordOf(open); return open && open.passing ? open.meta : credits(healRecord(await idb.getDataset(id)), async (other) => healRecord(await idb.getDataset(other))); }

    /**
     * A reading that is done again when it was cut off because another tab, or another computer in a folder, had saved the dataset (P-2960):
     * the answer is then of what is stored now. Only for what reads: a dataset with a change on its way is not closed so. One that was
     * removed, or closed by whoever had it open, still ends with the fault. After a few times the fault is told.
     * @template {any[]} A @template T @param {(...args: A) => Promise<T>} read @returns {(...args: A) => Promise<T>}
     */
    const anew = (read) => async (...args) => {
      for (let left = 3; ; left--) { try { return await read(...args); } catch (err) { if (!left || !err || !(/** @type {any} */ (err).again)) throw err; } }
    };

    /** Opens in progress: callers that ask for the same dataset at the same time share one handle. */
    const opening = new Map();
    /** Told each time a dataset's content is taken out, whoever asks: data/ai-policy follows what a command from outside reads. @type {Set<(id: string, left?: string) => void>} */
    const readers = new Set();
    /** @param {(id: string, left?: string) => void} fn told `left` when it was read before: the engine whose session still has it @returns {() => void} the end of it */
    function onRead(fn) { readers.add(fn); return () => { readers.delete(fn); }; }
    const seen = (/** @type {string} */ id, left = '') => { for (const fn of readers) fn(id, left); };
    /** Whether somebody follows what is read now: an AI asks while there is data that it may not have (data/ai-policy). */
    const watched = () => readers.size > 0;
    async function ensureOpen(id) {
      seen(id);
      const existing = openHandles.get(id);
      if (existing) return existing;
      if (!opening.has(id)) opening.set(id, openHandle(id).finally(() => opening.delete(id)));
      return opening.get(id);
    }
    async function openHandle(id) {
      let record = healRecord(await idb.getDataset(id)); let steps = /** @type {any[]} */ ([]); let bytes = /** @type {any} */ (null); let file = /** @type {any} */ (null);
      for (let tries = 1; ; tries++) {
        if (!record) throw Object.assign(new Error(D.t('err.dataset.gone')), { code: 'ended', dataset: id });
        // The steps are read before the file: one that the file has got meanwhile is not done twice, one that is missed would be lost.
        steps = record.place ? [] : await idb.steps(id);
        // What lies in a place is known again by its mark and its content when it is to be written over.
        const look = record.place ? await places.stat(record.place, record.placeFile) : null;
        if (look) { const got = await look.bytes(); file = { mark: look.mark, sha: await digest.sha256Hex(got) }; bytes = (await turns.copy(got)).buffer; } else { file = null; bytes = await storedFile(record); }
        // Another tab wrote it while it was read: the file and the record belong together.
        const now = healRecord(await idb.getDataset(id));
        if (tries === 3 || (now && idb.stampOf(now) === idb.stampOf(record))) break;
        record = now;
      }
      const engine = await newEngine(bytes);
      const columns = await readColumns(engine);
      const handle = /** @type {any} */ ({ engine, meta: Object.assign({}, record), columns, base: idb.stampOf(record) });
      delete handle.meta.columns; delete handle.meta.rev; delete handle.meta.placeSha;
      if (file) { handle.file = file; if (file.sha !== record.placeSha) await takeUp(handle, record); }
      // The record is the source of truth for the short name; keep the file's _meta in step for exports.
      if (record.shortName) await engine.run('insert or replace into _meta (key, value) values (?, ?)', ['shortName', record.shortName]);
      // What was done after the file was written is done again, before anybody sees the dataset.
      if (steps.length && STEPPED[record.kind]) {
        handle.steps = steps[steps.length - 1].index;
        try { await (await STEPPED[record.kind]()).replay(handle, steps.map((s) => s.data)); } catch (err) { engine.terminate(); throw err; }
      }
      for (const [key, x] of aids.get(id) || []) await layMeta(handle, key, x.now);
      engine.stored = engine.seq; openHandles.set(id, handle);
      return handle;
    }
    /**
     * A file in a place that another computer has written since the catalogue here was: its name, its folder and the rest of what the file
     * says of itself hold here too, so that the next save does not write the former over them. Where it lies, its versions and its short
     * name here are the catalogue's own. It is said ('remote') before the dataset is open, for what could be undone would take the
     * other's change away. @param {any} handle not open yet @param {any} record
     */
    async function takeUp(handle, record) {
      const rows = await handle.engine.exec('select key, value from _meta'); const said = rowsToMeta(rows[0] ? rows[0].values : []);
      for (const key of new Set(META_KEYS.concat(KIND_META_KEYS))) if (key !== 'id' && key !== 'shortName' && said[key] !== undefined) handle.meta[key] = said[key];
      await refreshCounts(handle); handle.meta.columnCount = handle.columns.length;
      const id = record.id; await permitTried.outside(id, handle.meta.source);
      await sync.withLock('ds:' + id, async () => {
        const now = await idb.getDataset(id);
        if (!now || idb.stampOf(now) !== handle.base) return;
        const next = Object.assign({}, now, recordOf(handle), { placeSha: handle.file.sha }); for (const key of ['versions', 'trashed', 'place', 'placeFile']) if (now[key] === undefined) delete next[key]; else next[key] = now[key];
        await idb.putDataset(next); handle.base = idb.stampOf(next);
      });
      if (record.placeSha) notify('remote', { action: 'saved', id, name: handle.meta.name, place: (places.get(record.place) || { name: '' }).name });
    }
    /** The kinds whose changes are written as steps, with what does them again. @type {Record<string, () => Promise<{replay: (handle: any, steps: any[]) => Promise<void>}>>} */
    const STEPPED = {
      ifcx: () => D.ensure(['ifcx'], () => D.require('data/ifcx-store')),
      model: async () => ({ replay: async (handle, steps) => {
        const on = await handle.engine.watch(); for (const patch of steps) await handle.engine.patch(patch); const got = on ? await handle.engine.changes(on.at, true) : null; handle.columns = await readColumns(handle.engine);
        handle.unproved = true; settleLater(handle); const later = await D.ensure(['model'], () => D.require('data/tables-later')); setTimeout(() => { if (openHandles.get(handle.meta.id) === handle) later.begin(handle.meta.id, got && got.back); }, 0);
      } }),
    };
    /** Steps waiting before the file is written all the same. */
    const MOST_STEPS = 25;
    /**
     * Save what was just done to an open dataset as steps beside its file, which is written later (settle): the same as save() for
     * everybody else, but small. A step is what the kind's `replay` needs to do it again. False when another tab has saved since the
     * dataset was opened here, and then nothing is written.
     * @param {string} id @param {any[]} steps @returns {Promise<boolean>}
     */
    async function saveSteps(id, steps) {
      const handle = await ensureOpen(id);
      // With nothing else of its own here the caller does it once more on the newest; what else is held must not be closed for that.
      if (await aidsMove(id, handle)) return false;
      const held = holds(id);
      if (!held) { try { await untouched(handle); } catch (_err) { return false; } }
      if (held || handle.meta.place || handle.importing || (handle.steps || 0) + steps.length > MOST_STEPS) { await save(id); return true; }
      notify('saving', { id });
      handle.meta.updatedAt = new Date().toISOString();
      await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['updatedAt', handle.meta.updatedAt]);
      const at = handle.engine.changed; const record = Object.assign(recordOf(handle), { rev: idb.stamp() });
      const n = await sync.withLock('ds:' + id, async () => {
        const got = handle.removed ? 0 : await idb.addSteps(id, handle.base, record, steps);
        if (got) handle.base = idb.stampOf(record);
        return got;
      });
      if (!n) return false;
      handle.steps = n; handle.engine.stored = Math.max(handle.engine.stored, at);
      notify('updated', record);
      notify('saved', { id });
      sync.broadcast('datasets', 'saved', { id, name: handle.meta.name, updatedAt: handle.meta.updatedAt });
      return true;
    }
    /**
     * Write the file of a dataset that has steps beside it. Nothing else changes, so nobody is told. What is written is taken out of the
     * engine in one turn; the writing itself holds nobody up: a change made meanwhile is kept as a step beside the new file.
     * @param {string} id @param {(fn: () => Promise<any>) => Promise<any>} [inTurn] runs what must not come in the middle of a change
     */
    async function settle(id, inTurn = (fn) => fn()) {
      const got = await inTurn(async () => {
        const open = openHandles.get(id);
        // Rows that wait to be saved would be in the file already when they are laid on it.
        if (!open || !open.steps || open.removed || open.watching || open.stepping) return null;
        // Another tab has saved without this one hearing of it: what is there is newer, and this one is read again when it is asked for.
        const record = await idb.getDataset(id);
        if (record && idb.stampOf(record) !== open.base) { if (!holds(id) && !changing(id) && openHandles.get(id) === open) close(id, true); return null; }
        const step = (await idb.steps(id)).find((x) => x.index === open.steps);
        if (!step) { await persist(open); return null; }
        return { open, step, bytes: await open.engine.export() };
      });
      if (!got) return;
      const { open, step, bytes } = got;
      const written = await sync.withLock('dsfile:' + id, () => idb.saveParts(id, bytes, { step, going: () => !open.removed }));
      if (written) { open.meta.byteSize = bytes.byteLength; if (open.steps === step.index) open.steps = 0; }
    }

    /** Whether a dataset's file is open here, with an engine of its own. @param {string} id */
    const isOpen = (id) => openHandles.has(id);
    /** Current bytes of a dataset: the live engine when it is open (unsaved edits included), else the stored file. */
    async function bytesOf(id) {
      const open = openHandles.get(id);
      if (open || (await idb.steps(id)).length) return exported(await ensureOpen(id));
      return storedFile(healRecord(await idb.getDataset(id)) || { id });
    }
    /** A dataset's stored file: in its place (a folder, read there) or in the browser. @param {any} record */
    async function storedFile(record) {
      seen(record.id);
      const got = record.place ? await places.read(record.place, record.placeFile) : await idb.loadBlob('ds:' + record.id);
      if (!got) throw new Error(D.t('err.dataset.file'));
      // The engine takes an ArrayBuffer of its own (it is transferred to the worker).
      return got instanceof Uint8Array ? (await turns.copy(got)).buffer : got;
    }

    /** The fields of _columns. description and unit came in 1.9 and value_labels in 1.15; older files (and files written
     * by dm_write in R before that) get them when opened. */
    const COLUMN_FIELDS = ['position', 'name', 'type', 'label', 'format', 'source_name', 'description', 'unit', 'value_labels'];
    async function ensureColumnsSchema(engine) {
      const info = await engine.exec('pragma table_info(_columns)');
      const have = new Set((info[0] ? info[0].values : []).map((r) => r[1]));
      for (const extra of ['description', 'unit', 'value_labels']) if (!have.has(extra)) await engine.run(`alter table _columns add column ${extra} text`);
    }
    /**
     * Value labels of a column: the label of every code, and whether the column holds the codes or already
     * the labels (as after an SPSS import with labels as text). Stored as JSON in _columns.value_labels.
     * @returns {{values: 'codes'|'labels', labels: Array<[any, string]>}|null}
     */
    function normaliseValueLabels(v) {
      let o = v;
      if (typeof o === 'string') { try { o = JSON.parse(o); } catch (_err) { return null; } }
      if (!o || !Array.isArray(o.labels)) return null;
      const labels = o.labels.filter((p) => Array.isArray(p) && p.length >= 2 && p[0] !== null && p[0] !== undefined && p[0] !== '').map((p) => [p[0], String(p[1])]);
      return labels.length ? { values: o.values === 'labels' ? 'labels' : 'codes', labels } : null;
    }
    /** Value labels on one line for display, e.g. "1 = Man; 2 = Kvinna". */
    const valueLabelsText = (vl) => (vl && vl.labels ? vl.labels.map(([code, label]) => `${code} = ${label}`).join('; ') : '');
    const columnRow = (c) => [c.position, c.name, c.type, c.label, c.format, c.sourceName, c.description, c.unit, c.valueLabels ? JSON.stringify(c.valueLabels) : null];
    async function readColumns(engine) {
      await ensureColumnsSchema(engine);
      const res = await engine.exec(`select ${COLUMN_FIELDS.join(', ')} from _columns order by position`);
      return (res[0] ? res[0].values : []).map((r) => ({ position: r[0], name: r[1], type: r[2], label: r[3], format: r[4], sourceName: r[5], description: r[6] || null, unit: r[7] || null, valueLabels: normaliseValueLabels(r[8]) }));
    }

    const likeText = (/** @type {string} */ s) => s.replace(/[\\%_]/g, (x) => '\\' + x);
    /**
     * A text that holds or begins with another, whatever the case, as it is written. LIKE knows the case of a to z alone: for a word with
     * other letters (Å, É) it finds what may be the word, and the regular expression says whether it is.
     * @param {string} expr @param {any} value @param {'contains'|'startswith'} mode @param {(text: string) => string} write how a text stands in the SQL
     */
    function holdsText(expr, value, mode, write) {
      const text = String(value === undefined || value === null ? '' : value); const front = mode === 'startswith' ? '' : '%';
      const like = `${expr} like ${write(front + Array.from(text, (ch) => (ch > '\x7f' ? '_' : likeText(ch))).join('') + '%')} escape '\\'`;
      return /[^\x00-\x7f]/.test(text) ? `(${like} and dm_regex_test(${expr}, ${write((front ? '' : '^') + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))}, 'i') = 1)` : like;
    }
    /** What is looked for in the cells: the words, and a number written as the table shows it (1 234,5) also as it is kept. @param {string} text */
    function writings(text) {
      const kept = /^[-+]?\d{1,3}([\s\u202f]\d{3})*(,\d+)?$|^[-+]?\d+,\d+$/.test(text) ? text.replace(/\s/g, '').replace(',', '.') : text;
      return kept === text ? [text] : [text, kept];
    }
    /** The words asked for in Söka and in a table's filter; what stands within quotation marks is one, searched as it is written. @param {string} text @returns {string[]} */
    const words = (text) => Array.from(String(text || '').matchAll(/"([^"]+)"|[”“]([^”“]+)[”“]|(\S+)/g), (m) => (m[1] || m[2] || m[3]).trim()).filter(Boolean);
    /** `options.search`: a text that a cell holds as it stands, or a list of words that each are in some cell of the row (`words`). */
    function buildWhere(columns, options) {
      const clauses = []; const params = [];
      for (const wanted of Array.isArray(options.search) ? options.search : options.search ? [options.search] : []) {
        // A search with a letter no number is written with cannot be in one: a column of numbers is then only looked at where a value
        // is a text after all (texts sort after numbers in SQLite, so that is a comparison, not a conversion).
        const texts = writings(String(wanted)); const numeric = texts.some((x) => /^[-+.\dEeINFinf]*$/.test(x));
        // Yes and no are found by the words the table shows them in, from their first letters (B6).
        const word = String(wanted).trim().toLowerCase(); const shown = (c) => (c.type !== 'boolean' || !word ? '' : ['common.no', 'common.yes'].map((key, i) => (D.t(key).toLowerCase().startsWith(word) ? ` or ${q(c.name)} = ${i}` : '')).join(''));
        const has = (c) => (numeric || (c.type !== 'integer' && c.type !== 'number') ? '' : `${q(c.name)} >= '' and `) + `(${texts.map((x) => holdsText(`cast(${q(c.name)} as text)`, x, 'contains', (v) => { params.push(v); return '?'; })).join(' or ')}${shown(c)})`;
        // `nulls`: the empty cells count as holding the word written, the one the table shows in them (P-2375).
        clauses.push('(' + columns.map(has).concat(options.nulls ? columns.map((c) => `${q(c.name)} is null`) : []).join(' or ') + ')');
      }
      if (options.where && options.where.sql) { clauses.push('(' + options.where.sql + ')'); params.push(...(options.where.params || [])); }
      return { sql: clauses.length ? ' where ' + clauses.join(' and ') : '', params };
    }

    /**
     * Index on demand: sorting a big table re-sorts every page, so the first sorted page of a table with
     * at least `indexing.threshold` rows creates an index on the sort column. A page near the top (within `indexing.top` rows) is
     * read before the index is made, right behind it: finding the first rows takes less than sorting them all. Operations that
     * rebuild columns drop the indexes first (recipes.apply calls dropIndexes); they come back on the next sort.
     */
    const indexing = { threshold: 200000, top: 1000 };
    const indexName = (column) => '_idx_' + String(column).replace(/[^A-Za-z0-9_]/g, '_');
    async function ensureIndex(handle, column) {
      if (!handle.indexes) handle.indexes = new Set();
      if (handle.indexes.has(column)) return false;
      await handle.engine.run(`create index if not exists ${q(indexName(column))} on data(${q(column)})`);
      handle.indexes.add(column);
      return true;
    }
    async function dropIndexes(handle) {
      const res = await handle.engine.exec("select name from sqlite_master where type = 'index' and name like '\\_idx\\_%' escape '\\'");
      const names = (res[0] ? res[0].values : []).map((r) => String(r[0]));
      for (const name of names) await handle.engine.run(`drop index if exists ${q(name)}`);
      handle.indexes = new Set();
      return names.length;
    }

    /**
     * Page through rows. A sorted page is found by its rowids alone, in the index when there is one, and only its own rows are read.
     * @param {string} id
     * @param {{orderBy?: string, dir?: 'asc'|'desc', search?: string|string[], nulls?: boolean, where?: {sql: string, params?: any[]}, limit?: number, offset?: number, withRowId?: boolean}} [options]
     * @returns {Promise<any[][]>} rows in column order; with `withRowId` the SQLite rowid comes first
     */
    const query = anew(async (/** @type {string} */ id, /** @type {any} */ options = {}) => {
      const handle = await ensureOpen(id);
      const cols = handle.columns;
      const where = buildWhere(cols, options);
      const select = (options.withRowId ? ['data.rowid'] : []).concat(cols.map((c) => 'data.' + q(c.name))).join(', ');
      const offset = Math.max(0, Number(options.offset) | 0);
      const page = options.limit !== undefined ? ` limit ${Math.max(0, Number(options.limit) | 0)} offset ${offset}` : '';
      if (!options.orderBy || !cols.some((c) => c.name === options.orderBy)) {
        const res = await handle.engine.exec(`select ${select} from data${where.sql} order by rowid${page}`, where.params);
        return res[0] ? res[0].values : [];
      }
      if (headingRows.has(cols)) {
        // Rows under headings of their own (a schedule's) are ordered under each heading.
        const kept = headingRows.sql();
        const res = await handle.engine.exec(`select ${select} from data ${kept.join}${where.sql ? ` where data.rowid in (select rowid from data${where.sql})` : ''} order by ${kept.order}, data.${q(options.orderBy)} ${options.dir === 'desc' ? 'desc' : 'asc'} nulls last, data.rowid${page}`, where.params);
        return res[0] ? res[0].values : [];
      }
      const order = ` order by data.${q(options.orderBy)} ${options.dir === 'desc' ? 'desc' : 'asc'} nulls last, data.rowid`;
      const sql = page
        ? `select ${select} from (select rowid as id from data${where.sql}${order}${page}) as page cross join data on data.rowid = page.id${order}`
        : `select ${select} from data${where.sql}${order}`;
      let index = null;
      const makeIndex = () => { if ((handle.meta.rowCount || 0) >= indexing.threshold) index = ensureIndex(handle, options.orderBy).catch((err) => D.log('datasets', 'index skipped', err)); };
      const top = page && offset < indexing.top;
      if (!top) { makeIndex(); await index; }
      const rows = handle.engine.exec(sql, where.params);
      // The index is asked for right behind the page, before anything else can reach the engine (an operation that drops the indexes).
      if (top) makeIndex();
      const res = await rows;
      return res[0] ? res[0].values : [];
    });

    const count = anew(async (/** @type {string} */ id, /** @type {any} */ options = {}) => {
      const handle = await ensureOpen(id);
      const where = buildWhere(handle.columns, options);
      const res = await handle.engine.exec(`select count(*) from data${where.sql}`, where.params);
      return res[0] ? Number(res[0].values[0][0]) : 0;
    });

    /** SQL condition of a value that is missing: none, or only blanks, as the rule Ifylld, Kontrollera and a column's figures count them (P-3329). @param {string} name the column's */
    const missing = (name) => `(${q(name)} is null or trim(cast(${q(name)} as text), char(9, 10, 13, 32, 160)) = '')`;
    /**
     * Summary statistics for one column, over all rows or those a filter leaves (as in `query`).
     * @param {string} id @param {string} columnName @param {{search?: string|string[], nulls?: boolean, where?: {sql: string, params?: any[]}}} [options]
     */
    const columnStats = anew(async (/** @type {string} */ id, /** @type {string} */ columnName, /** @type {any} */ options = {}) => {
      const handle = await ensureOpen(id);
      const col = handle.columns.find((c) => c.name === columnName);
      if (!col) throw new Error('Unknown column: ' + columnName);
      const numeric = col.type === 'integer' || col.type === 'number';
      // A cell of blanks is an empty one.
      const c = !numeric ? `case when ${missing(col.name)} then null else ${q(col.name)} end` : q(col.name);
      const where = buildWhere(handle.columns, options);
      const sql = numeric
        ? `select count(*), count(${c}), count(distinct ${c}), min(${c}), max(${c}), avg(${c}), sum(${c}) from data${where.sql}`
        : `select count(*), count(${c}), count(distinct ${c}), min(${c}), max(${c}), null, null from data${where.sql}`;
      const res = await handle.engine.exec(sql, where.params);
      const [total, nonNull, distinct, min, max, mean, sum] = res[0].values[0];
      const top = await handle.engine.exec(`select ${q(col.name)}, count(*) as n from data${where.sql ? where.sql + ' and' : ' where'} ${!numeric ? `not ${missing(col.name)}` : `${c} is not null`} group by ${q(col.name)} order by n desc, ${q(col.name)} limit 5`, where.params);
      return { column: col, total, nonNull, nulls: total - nonNull, distinct, min, max, mean, sum, top: top[0] ? top[0].values : [] };
    });

    const log = anew(async (/** @type {string} */ id) => {
      const handle = await ensureOpen(id);
      const res = await handle.engine.exec('select ts, action, details from _log order by rowid');
      return (res[0] ? res[0].values : []).map((r) => { let details = null; try { details = JSON.parse(r[2]); } catch (_e) { details = r[2]; } return { ts: r[0], action: r[1], details }; });
    });

    /** The settings that put the person's own name on the history's steps (data/comments: the name they gave, and their yes). */
    const HISTORY_NAME = 'user.name.history';
    /** The name to write on a step of the history, or '' unless the person gave a name and said yes to it there. */
    async function logAuthor() {
      try {
        if (!(await idb.getSetting(HISTORY_NAME, false))) return '';
        return String((await idb.getSetting('user.name', '')) || '').trim().slice(0, 80);
      } catch (_e) { return ''; }
    }
    /**
     * A step in the dataset's history (`_log`), with the person's name (`by`) when they chose so (F-S): the name stays in the
     * dataset's own file, and copies that leave the app are made without the names (data/share-scan copy).
     * @param {any} handle @param {string} action @param {any} [details]
     */
    async function appendLog(handle, action, details, beside = false) {
      const d = details && typeof details === 'object' && !Array.isArray(details) ? Object.assign({}, details) : (details || {});
      const by = await logAuthor();
      if (by && typeof d === 'object' && !Array.isArray(d) && d.by === undefined) d.by = by;
      await handle.engine.insertRows('_log', ['ts', 'action', 'details'], [[new Date().toISOString(), action, JSON.stringify(d)]], undefined, undefined, beside);
    }

    /** A fact written in the dataset's file. @param {string} key @param {any} value */
    const metaRow = (key, value) => ({ sql: 'insert or replace into _meta (key, value) values (?, ?)', params: [key, JSON.stringify(value)] });
    /** Rewrite the _columns table from a columns array (after schema-changing operations). */
    async function writeColumns(handle, columns) {
      await ensureColumnsSchema(handle.engine);
      await handle.engine.execMany(columnsAs(handle, columns));
    }
    /** The handle's columns from now on, and the statements that write them. @param {any} handle @param {any[]} columns */
    function columnsAs(handle, columns) {
      handle.columns = columns.map((c, i) => ({ position: i, name: c.name, type: c.type || 'text', label: c.label || c.name, format: c.format || null, sourceName: c.sourceName || c.name, description: c.description || null, unit: c.unit || null, valueLabels: normaliseValueLabels(c.valueLabels) }));
      handle.meta.columnCount = handle.columns.length;
      return ['delete from _columns', ...handle.columns.map((/** @type {any} */ c) => ({ sql: `insert into _columns (${COLUMN_FIELDS.join(', ')}) values (${COLUMN_FIELDS.map(() => '?').join(', ')})`, params: columnRow(c) })), metaRow('columnCount', handle.columns.length)];
    }

    /** Give columns a wider type, with every value kept: one that the column cannot hold is on its way in. @param {any} handle @param {Record<string, string>} to column to type */
    async function widen(handle, to) {
      await dropIndexes(handle);
      const kindOf = (c) => (Object.prototype.hasOwnProperty.call(to, c.name) ? to[c.name] : c.type);
      /** A stored value as its new type: whole numbers without SQLite's .0, true and false in words, a day at its start. */
      const cast = (c) => {
        const n = q(c.name); const next = kindOf(c);
        if (next === c.type) return n;
        if (next === 'datetime' && c.type === 'date') return `${n} || ' 00:00:00'`;
        if (next !== 'text') return n;
        if (c.type === 'boolean') return `case ${n} when 1 then 'true' when 0 then 'false' else ${n} end`;
        return c.type === 'number' ? `case when ${n} = cast(${n} as integer) and abs(${n}) < 1e15 then cast(cast(${n} as integer) as text) else cast(${n} as text) end` : n;
      };
      const columns = handle.columns.map((c) => (kindOf(c) === c.type ? c : Object.assign({}, c, { type: kindOf(c) })));
      const list = columns.map((c) => q(c.name)).join(', '); const values = handle.columns.map(cast).join(', ');
      await handle.engine.execMany(['drop table if exists data_widened', `create table data_widened (${columns.map((c) => `${q(c.name)} ${types.sqlType(c.type)}`).join(', ')})`,
        `insert into data_widened (_rowid_, ${list}) select _rowid_, ${values} from data order by _rowid_`, 'drop table data', 'alter table data_widened rename to data']);
      await writeColumns(handle, columns);
    }
    /** Columns made text (`widen`). */
    const widenToText = (handle, names) => widen(handle, Object.fromEntries(names.map((n) => [n, 'text'])));

    /** Refresh rowCount after operations that add or remove rows. */
    async function refreshCounts(handle) {
      const res = await handle.engine.exec('select count(*) from data');
      handle.meta.rowCount = Number(res[0].values[0][0]);
      await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['rowCount', JSON.stringify(handle.meta.rowCount)]);
      return handle.meta.rowCount;
    }

    // ---- debounced persistence ----
    /** @type {Map<string, number>} */
    const saveTimers = new Map();
    const SAVE_DELAY = 1500;
    /** The rows that go to the engine in one message (engines/sqlite insertRows). */
    const ONE_MESSAGE = 20000;
    /** A marker that changes whenever a dataset's content may have changed (saves and unsaved edits alike). */
    async function version(id) {
      // What was read before is kept with the version (data/plan-basis, data/model-links …): whoever asks for it is about to use the content.
      seen(id);
      const open = openHandles.get(id);
      if (open) return `${open.meta.updatedAt || ''}#${open.revision || 0}`;
      const record = await idb.getDataset(id);
      return record ? String(record.updatedAt || '') : '';
    }
    /**
     * What goes after `updatedAt` in the name of what is kept of a dataset's files: nothing when they are as they were saved, and a number of its
     * own while a change of them waits to be saved, which a model approved a moment ago does for a second or two. A change of the tables alone is none.
     * @param {string} id @returns {string}
     */
    function waits(id) { const open = openHandles.get(id); return open && open.engine.altered > open.engine.stored ? '~' + open.engine.filed : ''; }
    /** A marker of an open dataset's content: unlike version(), a save of the same content leaves it unchanged. */
    function contentMarker(id) {
      const open = openHandles.get(id);
      return open ? `${open.revision || 0}|${open.meta.rowCount || 0}|${open.meta.columnCount || 0}|${open.replaced || 0}` : '';
    }
    /**
     * What `read` finds in a dataset when all its questions have met the same content: it asks again when the tables changed place meanwhile
     * (data/whole-tables, an undo), whether it then had an answer or failed on the way. Nobody is held up, so a step may read what it writes.
     * After a few times, in a dataset that never rests, the last answer is given. @template T @param {string} id @param {() => Promise<T>} read @returns {Promise<T>}
     */
    async function whole(id, read) {
      const now = () => { const open = openHandles.get(id); return open ? open.engine : null; };
      for (let left = 4; ; left--) {
        await ensureOpen(id); const engine = now(); const was = engine ? engine.epoch : 0; const same = () => now() === engine && (!engine || engine.epoch === was);
        try { const got = await read(); if (same() || !left) return got; } catch (err) { if (same() || !left) throw err; }
      }
    }
    function scheduleSave(id, delay = SAVE_DELAY) {
      const open = openHandles.get(id); if (open && open.passing) return; aidsOnly.delete(id); aids.delete(id);
      if (open) open.revision = (open.revision || 0) + 1;
      notify('dirty', { id });
      const existing = saveTimers.get(id);
      if (existing) clearTimeout(existing);
      saveTimers.set(id, setTimeout(() => { saveNow(id).catch(() => {}); }, delay));
      guard();
    }
    /** The datasets of which only a viewing aid waits to be written: that is no change of the content, so no new `updatedAt` and no view drawn anew. @type {Set<string>} */ const aidsOnly = new Set();
    /** A viewing aid is written in a while: a large model's whole file takes seconds, which nobody waits for at a choice (P-2534). What waits already takes it along. @param {string} id */
    function scheduleAid(id) {
      if (saveTimers.has(id) && !aidsOnly.has(id)) return; clearTimeout(saveTimers.get(id)); aidsOnly.add(id);
      saveTimers.set(id, setTimeout(() => { saveNow(id).catch(() => {}); }, SAVE_DELAY)); guard();
    }
    /** The viewing aids that wait, with what each was before. @type {Map<string, Map<string, {was: string|undefined, now: any}>>} */
    const aids = new Map();
    /** A fact written in an open dataset. @param {any} handle @param {string} key @param {any} value @param {boolean} [aid] a viewing aid, which scheduleAid keeps watch over */
    const layMeta = (handle, key, value, aid = false) => { handle.meta[key] = value; return handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', [key, typeof value === 'string' ? value : JSON.stringify(value)], aid); };
    /**
     * Whether another tab has saved the dataset while only viewing aids waited here, and left those as they were: then the dataset is read again
     * and the aids go on top of it (openHandle), and nobody has to choose (P-2584). @param {string} id @param {any} handle
     */
    async function aidsMove(id, handle) {
      const own = aids.get(id); if (!own || handle.meta.place || unsaved.has(id) || saving.has(id)) return false;
      const now = healRecord(await idb.getDataset(id)); if (!now || idb.stampOf(now) === handle.base) return false;
      return Array.from(own).every(([key, x]) => [x.was, JSON.stringify(x.now)].includes(JSON.stringify(now[key])));
    }
    /** Whether a change stands that nobody has asked to have saved, and no step is in the middle of it. @param {string} id */
    const resting = (id) => owes(id) && !works.has(id) && !(/** @type {any} */ (openHandles.get(id)).engine.points.length);
    /** @param {string} id */
    async function writeAids(id) {
      let handle = await ensureOpen(id); const own = aids.get(id);
      if (!changing(id) && await aidsMove(id, handle) && !changing(id)) { close(id, true); handle = await ensureOpen(id); notify('remote', { action: 'saved', id, name: handle.meta.name }); }
      const record = await persist(handle); if (aids.get(id) === own && !saveTimers.has(id)) aids.delete(id);
      return record;
    }
    /** What waits for a dataset is written now; a refusal is said (`refused`) and thrown. @param {string} id */
    async function saveNow(id) {
      clearTimeout(saveTimers.get(id)); saveTimers.delete(id); const handle = openHandles.get(id); const aid = aidsOnly.delete(id) && !unsaved.has(id);
      // Removed while it was written: nothing is left to save, and the page would ask before it is left for good.
      try { return await begun(aid ? writeAids(id) : save(id)); } catch (err) { if (leaving.has(id) || (handle && handle.removed)) return undefined; await refused(id, err); throw err; }
    }
    /** The datasets being removed. @type {Set<string>} */
    const leaving = new Set();
    /**
     * Waits for the reading of a view that nobody else answers for (P-2522). A reading cut off since its dataset was removed has nothing
     * left to show, and ends without a word; every other fault goes on, also of a dataset that was only closed.
     * @template T @param {Promise<T>} reading @returns {Promise<T|undefined>}
     */
    async function unlessRemoved(reading) {
      try { return await reading; } catch (err) {
        const e = /** @type {any} */ (err); if (!e || e.code !== 'ended' || !e.dataset || !(leaving.has(e.dataset) || !(await idb.getDataset(e.dataset)))) throw err;
        return undefined;
      }
    }
    /** The datasets whose last save the browser refused (no room left): not saved until one succeeds. */
    const unsaved = /** @type {Map<string, string>} with what the browser said */ (new Map());
    /** A save nobody waits for failed: it is said (the shell), and tried again with the next. @param {string} id @param {any} err */
    async function refused(id, err) {
      console.error('[datasets] save failed', err);
      const there = await idb.getDataset(id).catch(() => true); if (!there) return;
      unsaved.set(id, String((err && err.message) || err)); guard(); notify('unsaved', { id, name: (openHandles.get(id) || { meta: {} }).meta.name || id, error: String((err && err.message) || err) });
    }
    /** The datasets with something not written. */
    const waiting = () => Array.from(new Set([...saveTimers.keys(), ...Array.from(unsaved.keys()).filter((id) => openHandles.has(id))]));
    /** Persist every dataset with a pending save now, and wait for the writes that have begun. */
    async function flushSaves() {
      await Promise.all(waiting().map(saveNow));
      await Promise.allSettled(Array.from(going));
    }
    /** Whether anything waits to be saved, or this dataset does. @param {string} [id] */
    function hasPendingSaves(id) { return id ? saveTimers.has(id) || unsaved.has(id) : saveTimers.size + unsaved.size > 0; }
    /** What could not be saved: refused by the browser, or waiting for the choice between two saves (`clash`). @returns {Array<{id: string, name: string, error: string, clash: boolean}>} */
    const refusals = () => Array.from(unsaved, ([id, error]) => ({ id, name: (openHandles.get(id) || { meta: {} }).meta.name || id, error, clash: clashes.has(id) }));
    /** Written at once when the page is hidden or left, and while the browser asks whether to leave it. */
    const writeWaiting = () => { for (const id of waiting()) saveNow(id).catch(() => {}); };
    const ask = (/** @type {BeforeUnloadEvent} */ e) => { e.preventDefault(); e.returnValue = ''; writeWaiting(); };
    let asking = false;
    /** The page asks before it is left while something is not written, the last second and a half included, and only then: a listener kept for good would cost the page its cache. */
    function guard() {
      const want = saveTimers.size + unsaved.size + going.size > 0;
      if (want === asking || typeof document === 'undefined') return;
      asking = want;
      if (want) globalThis.addEventListener('beforeunload', ask); else globalThis.removeEventListener('beforeunload', ask);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { writeWaiting(); settleHidden(); } });
      globalThis.addEventListener('pagehide', writeWaiting);
    }

    /**
     * Rebuild a dataset's table from new typed rows and columns (an API table fetched again), keeping its id,
     * name, short name, metadata, rules and log. Labels, descriptions and units of columns with the same name
     * are kept. Returns the file from before, for a rollback with replaceBytes.
     * @param {string} id @param {{columns: Array<{name: string, type: string, label?: string, sourceName?: string}>, rows: any[][], source?: any}} input
     * @returns {Promise<ArrayBuffer>}
     */
    async function rebuild(id, input) {
      const handle = await ensureOpen(id);
      await dropIndexes(handle);
      const before = await exported(handle);
      const names = types.cleanColumnNames(input.columns.map((c) => c.name));
      const old = new Map(handle.columns.map((c) => [c.name, c]));
      const columns = input.columns.map((c, i) => {
        const o = old.get(names[i]);
        return { name: names[i], type: c.type || 'text', label: (o && o.label) || c.label || names[i], format: o ? o.format : null, sourceName: c.sourceName || c.name, description: o ? o.description : null, unit: o ? o.unit : null, valueLabels: o ? o.valueLabels : null };
      });
      await ensureColumnsSchema(handle.engine);
      // Rows, columns and source change place in one moment (data/whole-tables): who reads meanwhile gets the old table or the new.
      const next = await wholeTables.staged(handle.engine, { data: names }, { data: columns.map((c) => `${q(c.name)} ${types.sqlType(c.type)}`) });
      try {
        await next.insert('data', input.rows);
        await next.swap(() => { if (input.source) handle.meta.source = input.source; return columnsAs(handle, columns).concat(input.source ? [metaRow('source', input.source)] : []); });
      } catch (err) { await next.drop(); throw err; }
      await setZones(handle, input.columns.map((c, i) => ({ name: names[i], zone: c.zone })));
      await refreshCounts(handle);
      handle.replaced = (handle.replaced || 0) + 1;
      return before;
    }

    /**
     * The comments are no steps: an undo keeps those written since and does not bring back those removed. One in both files stays as
     * the file has it, since a merge moves a comment's place with the model and its undo moves it back. @param {any} engine @param {{columns: string[], values: any[][]}} said
     */
    async function keepComments(engine, said) {
      const at = said.columns.indexOf('id'); const done = said.columns.indexOf('resolved');
      await engine.run('create table if not exists _comments (id text primary key, ts text, author text, text text, column_name text, resolved integer default 0, target text)');
      const known = await engine.exec('pragma table_info(_comments)'); const names = known[0].values.map((/** @type {any[]} */ r) => r[1]);
      for (const c of said.columns) if (!names.includes(c)) await engine.run(`alter table _comments add column ${q(c)} text`);
      const there = await engine.exec('select id from _comments'); const had = new Set((there[0] ? there[0].values : []).map((/** @type {any[]} */ r) => r[0]));
      const both = new Set(said.values.map((r) => r[at]).filter((id) => had.delete(id)));
      if (done >= 0) for (const row of said.values) if (both.has(row[at])) await engine.run('update _comments set resolved = ? where id = ?', [row[done], row[at]]);
      for (const id of had) await engine.run('delete from _comments where id = ?', [id]);
      const fresh = said.values.filter((r) => !both.has(r[at]));
      if (fresh.length) await engine.insertRows('_comments', said.columns, fresh);
    }

    /** Replace the dataset file wholesale (undo, version restore). */
    /** @param {string} id @param {ArrayBuffer|{patch: any, but?: string[], then: () => Promise<any>}} bytes the file, or the rows that take the content back, with what is to be done before it is saved (data/recipes) @param {any} [logEntry] */
    async function replaceBytes(id, bytes, logEntry) {
      const handle = await ensureOpen(id); const rows = bytes && 'patch' in bytes ? bytes : null;
      // The highest STEP id a model has had never falls (decision F70 d), also when an undo or a restored version brings back an
      // earlier file: the wheel then gives no new instance an id that the later version had (ifcmerge merges on ids).
      const maxId = (handle.meta.model && Number(handle.meta.model.maxId)) || 0;
      const aids = ['underlays', 'savedViews', 'viewFilm', 'planWork', 'links', 'linkPlaces', 'alternatives', 'photoPoints', 'builder', 'caseProperty', 'climateValues', 'drawStatus', 'requirementTable'].map((key) => ({ key, now: handle.meta[key] }));
      const kept = []; let said = /** @type {any} */ (null); const labels = new Map((logEntry && handle.meta.documents || []).filter((/** @type {any} */ d) => d.labels).map((/** @type {any} */ d) => [d.name, d.labels]));
      if (logEntry && !rows) {
        said = (await handle.engine.exec("select 1 from sqlite_master where type = 'table' and name = '_comments'"))[0] ? (await handle.engine.exec('select * from _comments'))[0] || { columns: ['id'], values: [] } : null;
        const made = await handle.engine.exec(`select name, sql from sqlite_master where type = 'table' and name in (${KEPT_TABLES.map((x) => `'${x}'`).join(', ')})`);
        for (const [name, sql] of made[0] ? made[0].values : []) { const r = await handle.engine.exec(`select * from ${q(name)}`); kept.push({ name, sql, columns: r[0] ? r[0].columns : [], rows: r[0] ? r[0].values : [] }); }
      }
      // What is kept through an undo is never touched by the rows.
      if (rows) await handle.engine.patch(rows.patch, KEPT_TABLES.concat('_comments', rows.but || []), aids.map((x) => x.key)); else { handle.watching = null; await handle.engine.open((await turns.copy(/** @type {ArrayBuffer} */ (bytes))).buffer); }
      for (const x of kept) {
        await handle.engine.execMany([`drop table if exists ${q(x.name)}`, x.sql]);
        if (x.rows.length) await handle.engine.insertRows(x.name, x.columns, x.rows);
      }
      if (said) await keepComments(handle.engine, said);
      handle.columns = await readColumns(handle.engine);
      handle.replaced = (handle.replaced || 0) + 1;
      if (logEntry) await appendLog(handle, logEntry.action || 'restore', logEntry);
      await refreshCounts(handle);
      handle.meta.columnCount = handle.columns.length;
      // Kind-specific facts (a graph's counts, a plan's facts, a collection's files) live in the restored file's _meta too.
      for (const key of KIND_META_KEYS) {
        const r = await handle.engine.exec('select value from _meta where key = ?', [key]);
        if (r[0] && r[0].values.length) { try { handle.meta[key] = JSON.parse(r[0].values[0][0]); } catch (_e) { /* keep the current value */ } }
      }
      // The labels given to a collection's documents are no step either.
      if (labels.size && Array.isArray(handle.meta.documents)) {
        for (const d of handle.meta.documents) if (labels.has(d.name)) d.labels = labels.get(d.name);
        await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['documents', JSON.stringify(handle.meta.documents)]);
      }
      // The underlays under a model's storeys (data/underlays), its named views, its linked models (data/model-links), its design alternatives (data/design-options) and the builder's name (analysis/climate-declaration), and what is said of its materials for the climate (analysis/climate-kept) are viewing aids, not content: an undo, a redo or
      // a restored version of the model keeps those the person has now; a file from elsewhere (another tab, a sync) brings its own.
      for (const { key, now } of aids) {
        if (logEntry && now !== undefined) { handle.meta[key] = now; await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', [key, JSON.stringify(now)]); continue; }
        const r = await handle.engine.exec('select value from _meta where key = ?', [key]);
        if (r[0] && r[0].values.length) { try { handle.meta[key] = JSON.parse(r[0].values[0][0]); } catch (_e) { /* keep the current value */ } } else delete handle.meta[key];
      }
      if (handle.meta.model && maxId > (Number(handle.meta.model.maxId) || 0)) {
        handle.meta.model = Object.assign({}, handle.meta.model, { maxId });
        await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['model', JSON.stringify(handle.meta.model)]);
      }
      // An older version or a file from elsewhere is another content than the one there; a step taken back or made again is not.
      if (!logEntry || !/^(undo|redo)$/.test(logEntry.action || '')) notify('replaced', { id });
      if (rows) await rows.then();
      return save(id);
    }

    // ---- versions (snapshots, kept where the dataset lies: in IndexedDB, or as files beside its own in a folder, data/place-versions) ----
    /** What a version needs to say what it holds in the kind's own units. */
    function versionFacts(meta) {
      const facts = { kind: meta.kind, rowCount: meta.rowCount, columnCount: meta.columnCount };
      for (const key of ['documents', 'images', 'model', 'graph', 'plan', 'raster', 'layers', 'ifcx']) if (meta[key]) facts[key] = meta[key];
      return facts;
    }
    async function snapshot(id, label) {
      await prove(id); const handle = await ensureOpen(id);
      const versions = await lookVersions(id, true);
      const n = versions.length ? Math.max(...versions.map((v) => v.n)) + 1 : 1;
      const bytes = await exported(handle);
      const version = /** @type {any} */ ({ n, label: label || `Version ${n}`, ts: new Date().toISOString(), byteSize: bytes.byteLength, rowCount: handle.meta.rowCount, columnCount: handle.columns.length, facts: versionFacts(handle.meta) });
      // Which version on the server the content builds on, so that a version brought back is not taken for a later one (P-166).
      const cde = handle.meta.source && handle.meta.source.cde;
      if (cde && cde.documentId) version.cde = { documentId: String(cde.documentId), versionIndex: Number(cde.versionIndex) || 0, fetchedAt: String(cde.fetchedAt || '') };
      const other = handle.meta.source && handle.meta.source.other;
      if (version.cde && other && other.documentId) version.other = { documentId: String(other.documentId), versionIndex: Number(other.versionIndex) || 0, fetchedAt: String(other.fetchedAt || '') };
      if (handle.meta.place) {
        version.file = placeVersions.fileFor(handle.meta.placeFile, n);
        await places.write(handle.meta.place, version.file, bytes, { before: async (look) => { if (look) throw new Error(D.t('places.err.there', { place: (places.get(handle.meta.place) || { name: '' }).name, name: version.file })); } });
        await placeVersions.writeList(handle.meta.place, handle.meta.placeFile, versions.concat([version]));
      } else await idb.saveBlob(`ds:${id}:v${n}`, bytes);
      handle.meta.versions = versions.concat([version]);
      await appendLog(handle, 'snapshot', { n, label: version.label });
      // The content is the same: a version kept is no change of the dataset, which keeps its `updatedAt` (G349).
      await writeOut(id, handle);
      if (clashes.has(id)) await setVersions(id, handle.meta.versions);
      return version;
    }
    async function listVersions(id) { const record = await idb.getDataset(id); return (record && record.versions) || []; }
    /**
     * The versions as they are now: of a dataset in a folder also those saved there from another computer, and without those whose
     * file is gone. A folder that cannot be reached gives what is known of it, unless it `must` be read.
     * @param {string} id @param {boolean} [must] @returns {Promise<any[]>}
     */
    async function lookVersions(id, must = false) {
      const record = await idb.getDataset(id);
      const known = (record && record.versions) || [];
      if (!record || !record.place || record.trashed) return known;
      let there;
      try { there = await placeVersions.list(record.place, record.placeFile, known); }
      catch (err) { if (must) throw err; D.log('datasets', 'the folder\'s versions were not read', err); return known; }
      const numbers = new Set(there.map((v) => v.n));
      const mine = known.filter((v) => !v.file); const gone = [];
      let next = Math.max(0, ...known.map((v) => v.n), ...numbers) + 1;
      const kept = [];
      for (const v of mine) {
        if (!numbers.has(v.n)) { kept.push(v); continue; }
        // One in the browser with the number another computer has given a version in the folder: it gets a number of its own.
        const bytes = await idb.loadBlob(`ds:${id}:v${v.n}`);
        if (!bytes) continue;
        await idb.saveBlob(`ds:${id}:v${next}`, bytes);
        kept.push(Object.assign({}, v, { n: next++ })); gone.push(v.n);
      }
      const all = kept.concat(there).sort((a, b) => a.n - b.n);
      if (JSON.stringify(all) !== JSON.stringify(known)) await setVersions(id, all);
      for (const n of gone) await idb.deleteBlob(`ds:${id}:v${n}`);
      return all;
    }
    /** The list of versions in the catalogue and in the open handle, without a save of the dataset. */
    async function setVersions(id, versions) {
      await sync.withLock('ds:' + id, async () => {
        const record = await idb.getDataset(id);
        if (record) await idb.putDataset(Object.assign({}, record, { versions }));
        const open = openHandles.get(id);
        if (open) open.meta.versions = versions;
      });
    }
    /** The file of a version, from the folder or the browser; null when it is gone. @param {string} id @param {number} n @returns {Promise<ArrayBuffer|null>} */
    async function versionBytes(id, n) {
      seen(id);
      const record = await idb.getDataset(id);
      const v = ((record && record.versions) || []).find((x) => x.n === n);
      if (!v || !v.file || !record.place) return idb.loadBlob(`ds:${id}:v${n}`);
      const u8 = await places.read(record.place, v.file).catch((err) => { if (err && err.name === 'NotFoundError') return null; throw err; });
      return u8 && turns.own(u8);
    }
    async function restoreVersion(id, n) {
      const bytes = await versionBytes(id, n);
      if (!bytes) throw new Error(D.t('datasets.version.gone'));
      const versions = await listVersions(id);
      const v = versions.find((x) => x.n === n);
      const back = await replaceBytes(id, bytes, { action: 'restore', n, description: D.t('datasets.restored.to', { label: v ? v.label : D.t('datasets.version.n', { n }) }) });
      const now = (openHandles.get(id) || {}).meta;
      // Each of its homes (data/two-homes) goes back to the version the content was built on, whichever was in use then.
      const kept = [v && v.cde, v && v.other].filter((x) => x && Number(x.versionIndex) >= 1);
      const source = Object.assign({}, now && now.source); let moved = false;
      for (const home of ['cde', 'other']) {
        const cde = source[home]; const from = cde && kept.find((x) => String(x.documentId) === String(cde.documentId));
        if (!from) continue;
        const reference = typeof cde.reference === 'string' ? cde.reference.replace(/\/versions\/\d+\//, `/versions/${Number(from.versionIndex)}/`) : cde.reference;
        source[home] = Object.assign({}, cde, { versionIndex: Number(from.versionIndex), reference, fetchedAt: String(from.fetchedAt || cde.fetchedAt || '') }); moved = true;
      }
      return moved ? updateMeta(id, { source }) : back;
    }
    async function deleteVersion(id, n) {
      const handle = await ensureOpen(id);
      const versions = await listVersions(id);
      const v = versions.find((x) => x.n === n);
      if (v && v.file && handle.meta.place) { await places.trash(handle.meta.place, v.file); await places.purge(handle.meta.place, v.file); }
      else await idb.deleteBlob(`ds:${id}:v${n}`);
      handle.meta.versions = versions.filter((x) => x.n !== n);
      if (v && v.file && handle.meta.place) await placeVersions.writeList(handle.meta.place, handle.meta.placeFile, handle.meta.versions);
      const left = handle.meta.versions; const out = await save(id);
      if (clashes.has(id)) await setVersions(id, left);
      return out;
    }
    /** Compare the current state with a version: schema differences and row/size counts. */
    async function compareVersion(id, n) {
      const handle = await ensureOpen(id);
      const bytes = await versionBytes(id, n);
      if (!bytes) throw new Error(D.t('datasets.version.gone'));
      const other = await newEngine(bytes);
      try {
        const oldCols = await readColumns(other);
        const oldCount = Number((await other.exec('select count(*) from data'))[0].values[0][0]);
        const now = handle.columns;
        const added = now.filter((c) => !oldCols.some((o) => o.name === c.name)).map((c) => c.name);
        const removed = oldCols.filter((o) => !now.some((c) => c.name === o.name)).map((c) => c.name);
        const retyped = now.filter((c) => { const o = oldCols.find((x) => x.name === c.name); return o && o.type !== c.type; }).map((c) => ({ name: c.name, from: oldCols.find((x) => x.name === c.name).type, to: c.type }));
        const own = await D.require('data/version-diff').compare(handle.meta, handle.engine, other);
        return { rowsThen: oldCount, rowsNow: handle.meta.rowCount, added, removed, retyped, bytesThen: bytes.byteLength, own };
      } finally { other.terminate(); }
    }

    /**
     * Append rows to (or replace the rows of) an existing dataset. Columns are matched by cleaned name;
     * missing columns become NULL and unknown columns are ignored. Values are parsed to the column types.
     * @param {string} id @param {{columns: string[], rows: any[][]}} table
     * @param {{mode?: 'append'|'replace', dedupeKeys?: string[], decimal?: string, source?: any}} [options]
     */
    async function appendRows(id, table, options = {}) {
      const handle = await ensureOpen(id);
      const incoming = types.cleanColumnNames(table.columns);
      const map = handle.columns.map((c) => incoming.indexOf(c.name));
      const missing = handle.columns.filter((c, i) => map[i] < 0).map((c) => c.name);
      const ignored = incoming.filter((n) => !handle.columns.some((c) => c.name === n));
      const wide = handle.columns.filter((c, ci) => map[ci] >= 0 && c.type === 'integer' && table.rows.some((r) => types.tooBig(r[map[ci]]))).map((c) => c.name);
      if (wide.length) await widenToText(handle, wide);
      // A decimal on its way into whole numbers would be cut off: the column takes decimals from now on.
      const tenths = handle.columns.filter((c, ci) => map[ci] >= 0 && c.type === 'integer' && table.rows.some((r) => { const n = types.parseNumber(r[map[ci]], options.decimal || 'point'); return n !== null && !Number.isInteger(n); })).map((c) => c.name);
      if (tenths.length) await widen(handle, Object.fromEntries(tenths.map((n) => [n, 'number'])));
      // Times written with a zone keep their instant in the column's zone.
      const had = (handle.meta.importOptions && handle.meta.importOptions.zones) || {};
      const zones = handle.columns.map((c, ci) => (map[ci] < 0 || c.type !== 'datetime' ? '' : had[c.name] || types.zoneFor(table.rows.map((r) => r[map[ci]]))));
      await setZones(handle, handle.columns.map((c, ci) => ({ name: c.name, zone: zones[ci] })));
      let rows = table.rows.map((r) => map.map((i, ci) => (i < 0 ? null : types.parseValue(r[i], handle.columns[ci].type, { decimal: options.decimal || 'point', zone: zones[ci] }))));
      let skipped = 0;
      if (options.mode !== 'replace' && options.dedupeKeys && options.dedupeKeys.length) {
        const keyIdx = options.dedupeKeys.map((k) => handle.columns.findIndex((c) => c.name === k)).filter((i) => i >= 0);
        if (keyIdx.length) {
          const res = await handle.engine.exec(`select ${keyIdx.map((i) => q(handle.columns[i].name)).join(', ')} from data`);
          const seen = new Set((res[0] ? res[0].values : []).map((r) => JSON.stringify(r)));
          rows = rows.filter((r) => { const k = JSON.stringify(keyIdx.map((i) => r[i])); if (seen.has(k)) { skipped++; return false; } seen.add(k); return true; });
        }
      }
      await handle.engine.run('savepoint dm_append');
      try {
        const names = handle.columns.map((c) => c.name);
        // More rows than go in one message are gathered beside the others first, so that nobody meets some of them (P-2624).
        if (options.mode === 'replace' || rows.length > ONE_MESSAGE) { const next = await wholeTables.staged(handle.engine, { data: names }); await next.insert('data', rows); await (options.mode === 'replace' ? next.swap() : next.add()); } else await handle.engine.insertRows('data', names, rows);
        await handle.engine.run('release dm_append');
      } catch (err) {
        handle.engine.epoch++;
        try { await handle.engine.run('rollback to dm_append'); await handle.engine.run('release dm_append'); } catch (_e) { /* ignore */ }
        throw err;
      }
      if (options.source) {
        handle.meta.source = options.source;
        await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['source', JSON.stringify(options.source)]);
      }
      await appendLog(handle, options.mode === 'replace' ? 'replace' : 'append', { rows: rows.length, skipped, missing, ignored, source: options.source ? { kind: options.source.kind, connectorName: options.source.connectorName, fetchedAt: options.source.fetchedAt } : null });
      await refreshCounts(handle);
      await save(id);
      return { rows: rows.length, skipped, missing, ignored };
    }

    /**
     * Works on a copy of a dataset that is open for `work` alone, and lets the copy take the dataset's place in one message to the engine, so
     * that nobody meets what is between the steps (P-2624). What fails leaves the dataset as it was. One that somebody changes meanwhile is
     * copied and worked on again. @template T @param {string} id @param {(copyId: string) => Promise<T>} work @returns {Promise<T>}
     */
    async function aside(id, work) {
      const marks = async () => { const { engine } = await ensureOpen(id); return engine.epoch + ' ' + (await engine.exec('select total_changes()'))[0].values[0][0]; };
      for (let left = 3; left; left--) {
        const handle = await ensureOpen(id); const was = await marks(); const bytes = await exported(handle); const own = newId();
        const copy = /** @type {any} */ ({ engine: await newEngine(bytes), columns: structuredClone(handle.columns), meta: Object.assign(structuredClone(handle.meta), { id: own }), passing: true });
        openHandles.set(own, copy);
        try {
          const out = await work(own); const made = await exported(copy);
          if ((await ensureOpen(id)) !== handle || (await marks()) !== was) continue;
          for (const key of ['source', 'importOptions']) handle.meta[key] = copy.meta[key];
          await replaceBytes(id, made, null); return out;
        } finally { abortImport(copy); }
      }
      throw new Error(D.t('datasets.err.restless'));
    }
    /** Write the current state to IndexedDB. */
    async function save(id) {
      saving.set(id, (saving.get(id) || 0) + 1);
      try { return await stored(id); } finally { const n = (saving.get(id) || 1) - 1; if (n) saving.set(id, n); else saving.delete(id); }
    }
    /** Write a dataset whose sheets alone have changed: they get their time, and the content keeps its own, unless a change of it waits too. @param {string} id */
    async function saveSheets(id) {
      const content = unsaved.has(id) || (saveTimers.has(id) && !aidsOnly.has(id));
      saving.set(id, (saving.get(id) || 0) + 1);
      try { return await stored(id, content ? 'updatedAt' : 'drawingsAt'); } finally { const n = (saving.get(id) || 1) - 1; if (n) saving.set(id, n); else saving.delete(id); }
    }
    async function stored(/** @type {string} */ id, mark = 'updatedAt') {
      const handle = await ensureOpen(id); if (handle.passing) return handle.meta;
      handle.meta[mark] = new Date().toISOString();
      await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', [mark, handle.meta[mark]]);
      return writeOut(id, handle);
    }
    /** Write a dataset as it is, and tell the views and the other tabs. @param {string} id @param {any} handle */
    async function writeOut(id, handle) {
      notify('saving', { id });
      const record = await persist(handle);
      // Another tab's save came before: the changes wait for a choice; or it was let go of meanwhile.
      if (clashes.has(id) || handle.removed) return record;
      unsaved.delete(id); guard();
      notify('updated', record);
      notify('saved', { id });
      sync.broadcast('datasets', 'saved', { id, name: handle.meta.name, updatedAt: handle.meta.updatedAt });
      return record;
    }

    /**
     * Writes with an open dataset that content of others is in it now (`source.read`), and which projects on a server those belong to
     * (data/project-ties). @param {any} handle @param {string[]} ids @returns {Promise<boolean>} whether something new was written
     */
    async function tieHandle(handle, ids) {
      const had = handle.meta.source || {}; const known = new Set(ties.refs({ source: had })); const fresh = Array.from(new Set(ids)).filter((x) => x && x !== handle.meta.id && !known.has(x));
      if (!fresh.length) return false;
      handle.meta.source = await ties.inherit(Object.assign({}, had, { read: (had.read || []).concat(fresh) }), get);
      await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['source', JSON.stringify(handle.meta.source)]);
      const was = handle.meta.sensitivity || ''; const mark = await markOf(fresh, was);
      if (mark !== was) { handle.meta.sensitivity = mark; await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['sensitivity', mark]); }
      return true;
    }
    /** The same for a dataset that code or a command has made. @param {string} id @param {string[]} ids @returns {Promise<any>} its record */
    async function tieTo(id, ids) { const handle = await ensureOpen(id); await tieHandle(handle, ids); return persist(handle); }
    /**
     * Create a new dataset from a SQL query against an open dataset (aggregations, selections).
     * @param {string} sourceId @param {string} sql @param {{name: string, params?: any[], types?: Record<string, string>, source?: any, description?: string}} options
     */
    async function createFromQuery(sourceId, sql, options) {
      const handle = await ensureOpen(sourceId);
      const res = await handle.engine.exec(sql, options.params);
      const columnsOut = res[0] ? res[0].columns : [];
      const rows = res[0] ? res[0].values : [];
      const sourceTypes = Object.fromEntries(handle.columns.map((c) => [c.name, c.type]));
      const columns = columnsOut.map((name) => ({ name, type: (options.types && options.types[name]) || sourceTypes[name] || types.inferColumns([name], rows.map((r) => [r[columnsOut.indexOf(name)]]), { sample: 500 })[0].type, label: (options.labels && options.labels[name]) || name }));
      return create({ name: options.name, description: options.description || '', columns, rows, source: Object.assign({ kind: 'derived', from: sourceId, sql }, options.source || {}) });
    }

    /**
     * Copy another dataset's rows into a table of an open dataset (used for joins and appends; sql.js
     * cannot ATTACH files).
     */
    async function copyInto(targetHandle, otherId, tableName) {
      const other = await ensureOpen(otherId);
      const cols = other.columns;
      await targetHandle.engine.run(`drop table if exists ${q(tableName)}`, undefined, true);
      await targetHandle.engine.run(`create temp table ${q(tableName)} (${cols.map((c) => `${q(c.name)} ${types.sqlType(c.type)}`).join(', ')})`);
      const CHUNK = 50000;
      for (let offset = 0; ; offset += CHUNK) {
        const rows = await query(otherId, { limit: CHUNK, offset });
        if (!rows.length) break;
        await targetHandle.engine.insertRows(tableName, cols.map((c) => c.name), rows, undefined, undefined, true);
        if (rows.length < CHUNK) break;
      }
      return cols;
    }

    /**
     * Changes the dataset's metadata (the keys of META_KEYS). `quiet` writes a viewing aid (a model's underlays, data/underlays, or its linked models, data/model-links, or which north its plan has up): saved
     * as it is, without a log entry and without a new `updatedAt`, so that the views showing the dataset are not drawn again.
     * `later` with it does not wait for the file to be written: the open dataset has it at once, and the file in a while.
     * @param {string} id @param {Record<string, any>} patch @param {{quiet?: boolean, later?: boolean}} [options]
     */
    const updateMeta = (/** @type {string} */ id, /** @type {Record<string, any>} */ patch, /** @type {{quiet?: boolean, later?: boolean}} */ options = {}) => begun(changeMeta(id, patch, options));
    async function changeMeta(id, patch, options) {
      const handle = await ensureOpen(id);
      if (patch.shortName !== undefined) {
        const s = validateShortName(patch.shortName);
        if ((await list('all')).some((d) => d.id !== id && d.shortName === s)) throw new Error(D.t('datasets.shortname.taken', { name: s }));
        patch = Object.assign({}, patch, { shortName: s });
      }
      if (patch.folder !== undefined) patch = Object.assign({}, patch, { folder: normalizeFolder(patch.folder) });
      if (patch.tags !== undefined) patch = Object.assign({}, patch, { tags: normalizeTags(patch.tags) });
      if (patch.sensitivity !== undefined && patch.sensitivity !== '' && !SENSITIVITIES.includes(patch.sensitivity)) throw new Error('unknown sensitivity: ' + String(patch.sensitivity));
      const own = options.quiet && options.later && (!saveTimers.has(id) || aidsOnly.has(id)) ? new Map(aids.get(id) || []) : null;
      for (const [k, v] of Object.entries(patch)) {
        if (!META_KEYS.includes(k) || k === 'id') continue;
        if (own) own.set(k, { was: own.has(k) ? own.get(k).was : JSON.stringify(handle.meta[k]), now: v });
        await layMeta(handle, k, v, !!options.quiet && !!options.later);
      }
      if (options.quiet && options.later) { if (own) aids.set(id, own); scheduleAid(id); return handle.meta; }
      if (options.quiet) return persist(handle);
      await appendLog(handle, 'meta', patch);
      return save(id);
    }

    async function remove(id, options = {}) {
      // A place's file is removed for good only from the place's own trash; one not in it goes there first.
      const placed = await idb.getDataset(id);
      if (placed && placed.place) {
        try {
          if (!placed.trashed) await places.trash(placed.place, placed.placeFile);
          await places.purge(placed.place, placed.placeFile);
          await placeVersions.follow(placed, 'purge');
        } catch (err) { D.log('datasets', 'place file not removed', err); }
      }
      clearTimeout(saveTimers.get(id)); saveTimers.delete(id); unsaved.delete(id); clashes.delete(id); aids.delete(id); guard();
      const shut = () => { const handle = openHandles.get(id); if (handle) { handle.removed = true; handle.engine.dataset = id; handle.engine.terminate(); openHandles.delete(id); } };
      leaving.add(id); shut();
      // Same lock as persist(): a save in flight finishes first and cannot re-create the entry afterwards.
      try { await sync.withLock('ds:' + id, () => idb.deleteDataset(id)); } finally { leaving.delete(id); }
      // A view that opened it meanwhile had read the record before it went: its handle would stay open for a dataset that is no more.
      // It is shut as soon as it is open; the removal does not wait for it, for an opening that takes long would hold it up.
      const late = opening.get(id);
      shut();
      if (late) late.then(shut, () => {});
      if (!options.quiet) notify('deleted', { id });
      if (!options.quiet) sync.broadcast('datasets', 'deleted', { id });
    }

    // ---- the trash: Ta bort marks the catalogue record, so that no file is written; the data stays until it is removed for good ----
    /** Set or clear the trash mark of one dataset, in its record and in its open handle (whose next save writes the record). */
    async function mark(id, value) {
      return sync.withLock('ds:' + id, async () => {
        const record = await idb.getDataset(id);
        if (!record) return null;
        const next = Object.assign({}, record);
        if (value) next.trashed = value; else delete next.trashed;
        await idb.putDataset(next);
        const open = openHandles.get(id);
        if (open) { if (value) open.meta.trashed = value; else delete open.meta.trashed; }
        return next;
      });
    }
    /**
     * Move datasets to the trash. Each one is marked with the time, the folder it lay in, the removal it belongs to (`batch`, for
     * Ångra) and the folder removed whole that it went with (`root`, '' when it went on its own). Pending edits are saved first.
     * @param {string[]} ids @param {{batch?: string, root?: string, at?: string}} [options]
     * @returns {Promise<any[]>} the records moved
     */
    async function trash(ids, options = {}) {
      const at = options.at || new Date().toISOString();
      const batch = options.batch || 'tr_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      const out = [];
      for (const id of ids) {
        if (saveTimers.has(id) || resting(id)) await saveNow(id);
        const record = await get(id);
        if (!record || record.trashed) continue;
        if (record.place) { await places.trash(record.place, record.placeFile); await placeVersions.follow(record, 'trash'); }
        const next = await mark(id, { at, batch, folder: record.folder || '', root: normalizeFolder(options.root) });
        if (!next) continue;
        out.push(next);
        sync.broadcast('datasets', 'trashed', { id, name: record.name });
      }
      if (out.length) notify('trashed', { id: out[0].id, ids: out.map((d) => d.id) });
      return out;
    }
    /** Put datasets back from the trash, in the folder they lay in. @param {string[]} ids @returns {Promise<any[]>} */
    async function restore(ids) {
      const out = [];
      for (const id of ids) {
        const record = await get(id);
        if (!record || !record.trashed) continue;
        // One written there since, by another computer that had it open, is not written over.
        if (record.place && (await places.stat(record.place, record.placeFile))) throw new Error(D.t('places.err.there', { place: (places.get(record.place) || { name: '' }).name, name: record.placeFile }));
        if (record.place) { await places.trash(record.place, record.placeFile, true); await placeVersions.follow(record, 'back'); }
        const next = await mark(id, null);
        if (!next) continue;
        out.push(next);
        sync.broadcast('datasets', 'restored', { id, name: record.name });
      }
      if (out.length) notify('restored', { id: out[0].id, ids: out.map((d) => d.id) });
      return out;
    }
    /** What a dataset takes in storage: its file and its versions. @param {any} record @returns {number} */
    const storedBytes = (record) => (record.byteSize || 0) + (record.versions || []).reduce((n, v) => n + (v.byteSize || 0), 0);

    /** @returns {Promise<ArrayBuffer>} the SQLite file */
    async function exportBytes(id) { return exported(await ensureOpen(id)); }

    /**
     * What a table filled in on phones keeps of its own work does not leave with a copy: the phones' values that wait for a choice, which
     * nobody sees in the table, the key and the list of what has come. A column taken away or changed leaves the form too, with its choices.
     * @param {any} engine the copy's @param {string[]} changed
     */
    async function tidyField(engine, changed) {
      const r = await engine.exec("select value from _meta where key = 'field'"); if (!r[0] || !r[0].values.length) return;
      let field = null; try { field = JSON.parse(String(r[0].values[0][0])); } catch (_e) { /* nothing that can be read leaves */ }
      if (!field || typeof field !== 'object') { await engine.run("delete from _meta where key = 'field'"); return; }
      delete field.key; delete field.received; delete field.conflicts;
      if (changed.length && field.form && Array.isArray(field.form.fields)) field.form.fields = field.form.fields.filter((/** @type {any} */ f) => !changed.includes(f.name));
      await engine.run("update _meta set value = ? where key = 'field'", [JSON.stringify(field)]);
    }

    /**
     * The file of a dataset with columns pseudonymised or dropped in the copy only (the review before sharing);
     * the dataset itself is untouched. Hashing uses dm_hash with the salt (random when not given), dropped columns
     * leave _columns too and the remaining positions close up. `before(engine)` runs on the copy first (a model's file cleaned and
     * its tables built anew, data/share-scan), `after(engine)` last.
     * @param {string} id @param {{drop?: string[], hash?: string[], mask?: string[], salt?: string, before?: (engine: any) => Promise<void>, after?: (engine: any) => Promise<void>}} [options]
     * @returns {Promise<ArrayBuffer>}
     */
    async function exportBytesTransformed(id, options = {}) {
      const drop = (options.drop || []).filter(Boolean);
      const hash = (options.hash || []).filter((c) => c && !drop.includes(c));
      const bytes = await exportBytes(id);
      const engine = await newEngine(bytes);
      try {
        if (options.before) await options.before(engine);
        const names = (await readColumns(engine)).map((c) => c.name);
        const salt = options.salt || Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');
        for (const name of hash) {
          if (!names.includes(name)) continue;
          // `leaveCodes`: the next version of the document the dataset came from, whose codes of 16 hexadecimal digits stay as they are.
          const code = options.leaveCodes ? ` and not (length(${q(name)}) = 16 and ${q(name)} not glob '*[^0-9a-f]*' and ${q(name)} glob '*[a-f]*')` : '';
          await engine.run(`update data set ${q(name)} = dm_hash(cast(${q(name)} as text), ?, 16) where ${q(name)} is not null${code}`, [salt]);
          await engine.run("update _columns set type = 'text', value_labels = null where name = ?", [name]);
        }
        if (drop.some((n) => names.includes(n))) {
          // Indexes made for sorting and filtering would block the drop; the copy does not need them.
          const idx = await engine.exec("select name from sqlite_master where type = 'index' and tbl_name = 'data' and sql is not null");
          for (const row of (idx[0] ? idx[0].values : [])) await engine.run(`drop index if exists ${q(String(row[0]))}`);
          for (const name of drop) {
            if (!names.includes(name)) continue;
            await engine.run(`alter table data drop column ${q(name)}`);
            await engine.run('delete from _columns where name = ?', [name]);
          }
          const left = await engine.exec('select name from _columns order by position');
          let position = 0;
          for (const row of (left[0] ? left[0].values : [])) await engine.run('update _columns set position = ? where name = ?', [position++, row[0]]);
        }
        await tidyField(engine, drop.concat(hash, options.mask || []));
        if (options.after) await options.after(engine);
        // SQLite keeps removed values in free pages until told otherwise, and this copy leaves the app.
        await engine.run('vacuum');
        return await engine.export();
      } finally { engine.terminate(); }
    }

    /** All rows in column order (for exporters). */
    async function allRows(id) { return query(id); }
    async function columns(id) { return (await ensureOpen(id)).columns; }

    /**
     * Add a dataset from an existing SQLite file (restore from backup or import of a .sqlite file).
     * A new id is assigned when the file's id already exists. `write` keeps the overrides in the file's _meta too, and `log`
     * adds an entry to its _log ({action, details}). `finish` is given the metadata and does the rest before the dataset is said to be made,
     * and so before it is shown; when it fails the dataset is taken away again.
     * @param {ArrayBuffer|Uint8Array} bytes @param {Record<string, any>} [overrides]
     * `file` is the one it was read from in a place ({mark, sha}).
     * @param {{quiet?: boolean, write?: boolean, log?: {action: string, details?: any}, finish?: (meta: any) => Promise<any>, file?: {mark: string, sha: string}}} [options]
     */
    async function importBytes(bytes, overrides = {}, options = {}) {
      const engine = await newEngine((await turns.copy(bytes)).buffer);
      const tables = await engine.exec("select name from sqlite_master where type='table'");
      const names = tables[0] ? tables[0].values.map((r) => r[0]) : [];
      for (const required of ['data', '_columns', '_meta', '_log']) if (!names.includes(required)) { engine.terminate(); throw new Error(D.t('err.dataset.format', { table: required })); }
      const metaRows = await engine.exec('select key, value from _meta');
      // What the app notes beside a file, never in it, is not taken from one that somebody made; nor an id that is no name, which would be a path of its own.
      const said = rowsToMeta(metaRows[0] ? metaRows[0].values : []); for (const k of ['place', 'placeFile', 'placeSha', 'versions', 'trashed']) delete said[k];
      const meta = Object.assign(said, overrides);
      if (!/^[\w-]{1,80}$/.test(String(meta.id || '')) || (await idb.getDataset(meta.id))) {
        // A dataset adopted from a place keeps its id only when it is free; another id needs another file name there.
        meta.id = newId();
        if (meta.place) meta.placeFile = places.fileNameFor(meta);
      }
      await permitTried.outside(meta.id, meta.source);
      await engine.run('insert or replace into _meta (key, value) values (?, ?)', ['id', meta.id]);
      meta.shortName = await uniqueShortName(meta.shortName || meta.name, meta.id);
      await engine.run('insert or replace into _meta (key, value) values (?, ?)', ['shortName', meta.shortName]);
      if (options.write) {
        for (const row of metaToRows(overrides)) if (row[0] !== 'id' && row[0] !== 'shortName') await engine.run('insert or replace into _meta (key, value) values (?, ?)', row);
      }
      const cols = await readColumns(engine);
      const countRes = await engine.exec('select count(*) from data');
      meta.rowCount = Number(countRes[0].values[0][0]);
      meta.columnCount = cols.length;
      meta.updatedAt = meta.updatedAt || new Date().toISOString();
      meta.createdAt = meta.createdAt || meta.updatedAt;
      const handle = /** @type {any} */ ({ engine, meta, columns: cols, file: options.file });
      if (options.log) await appendLog(handle, options.log.action, options.log.details);
      openHandles.set(meta.id, handle);
      await persist(handle);
      if (options.finish) { try { await options.finish(handle.meta); } catch (err) { await remove(meta.id, { quiet: true }).catch(() => {}); throw err; } }
      if (!options.quiet) {
        notify('created', handle.meta);
        sync.broadcast('datasets', 'created', { id: handle.meta.id, name: handle.meta.name });
      }
      return handle.meta;
    }

    /**
     * A copy of a dataset under a new id and short name: the whole file (rows, columns, its files and side tables, the kind's
     * metadata, tags and log), with the name and folder given and a log entry that says what it was copied from. Edits not yet
     * saved come along; the versions stay with the original.
     * @param {string} id @param {{name?: string, folder?: string}} [overrides] @param {(meta: any) => Promise<any>} [finish] importBytes' own
     * @returns {Promise<any>} the copy's metadata
     */
    async function duplicate(id, overrides = {}, finish = undefined) {
      const record = await get(id);
      if (!record) throw new Error(D.t('err.dataset.gone'));
      const bytes = await bytesOf(id);
      const now = new Date().toISOString();
      const meta = {
        name: String(overrides.name || record.name), folder: normalizeFolder(overrides.folder === undefined ? record.folder : overrides.folder),
        tags: record.tags || [], createdAt: now, updatedAt: now,
      };
      return importBytes(bytes, meta, { write: true, log: { action: 'copy', details: { from: id, name: record.name } }, finish });
    }

    /**
     * Do something with a dataset and let go of it again when it was not open before: each open one has an engine and a worker of its own,
     * and the browser has no memory for some hundreds of them (P-1619). One with something left to save stays open.
     * @template T @param {string} id @param {() => Promise<T>} fn @returns {Promise<T>}
     */
    async function borrow(id, fn) {
      const was = openHandles.has(id) || opening.has(id);
      try { return await fn(); } finally { if (!was && !holds(id) && !changing(id)) close(id); }
    }
    /**
     * While many datasets are brought in, only the last few of them stay open (P-2671): what is made from now on is noted, and `trim` lets
     * go of the oldest when they are more than `keep`, once each is saved. One that something is being read from stays open.
     * @param {number} [keep] @returns {{trim: (id?: string) => Promise<void>, stop: () => void}} trim's id: one that was opened again
     */
    function fewOpen(keep = 8) {
      const was = new Set(openHandles.keys()); /** @type {Set<string>} */ const mine = new Set();
      const note = (/** @type {string|undefined} */ id) => { if (id && !was.has(id)) { mine.delete(id); mine.add(id); } };
      const stop = subscribe((/** @type {string} */ type, /** @type {any} */ meta) => { if (type === 'created' && meta) note(meta.id); });
      return { stop, trim: async (id) => {
        note(id);
        for (const old of Array.from(mine).slice(0, Math.max(0, mine.size - keep))) {
          mine.delete(old);
          if (saveTimers.has(old) || resting(old)) await saveNow(old).catch(() => {}); // a refused save is said, and the dataset stays open
          closeIdle(old);
        }
      } };
    }
    /** Close a dataset that nobody reads or changes and that has nothing left to save. @param {string} id @returns {boolean} whether it was closed */
    function closeIdle(id) { const h = openHandles.get(id); if (!h || holds(id) || changing(id) || clashes.has(id) || h.engine.pending.size) return false; close(id, true); return true; }
    /** Let go of a dataset that has been left (data/left-open): what is not saved is saved first, and it is then closed when asked next; one in a folder stays open. @param {string} id @returns {Promise<boolean>} */
    async function letGo(id) {
      const h = openHandles.get(id); if (!h || h.meta.place) return false;
      if (saveTimers.has(id) || resting(id)) { await saveNow(id).catch(() => {}); return false; }
      return closeIdle(id);
    }
    /** What an open dataset has been asked so far, a number that grows with each question, and its size; null when it is not open. @param {string} id @returns {{used: number, bytes: number}|null} */
    const useOf = (id) => { const h = openHandles.get(id); return h ? { used: h.engine.seq, bytes: Number(h.meta.byteSize) || 0 } : null; };
    /** @param {string} id @param {boolean} [again] what is stored is newer: a reading that is cut off is to be done again (`anew`) */
    function close(id, again = false) { const h = openHandles.get(id); if (h) { h.engine.dataset = id; h.engine.terminate(); if (again) h.engine.ended.again = true; openHandles.delete(id); unsaved.delete(id); clashes.delete(id); guard(); } }

    // ---- storage places (F169 c): a dataset that lives in a folder on the computer -------------------------------------------
    /**
     * Move a dataset to a place (a folder, platform/storage/places) or back into the browser (null). Its file is written in the
     * new place first; then the old copy goes: from the browser's store, or into the old place's own trash. Its versions go with it
     * (P-391), unless those in the browser are to stay there (`versions: false`, or the numbers of those that go): nothing old is taken away before everything new is
     * written, and a move that fails leaves the dataset where it was.
     * @param {string} id @param {string|null} placeId @param {{versions?: boolean|number[]}} [options] @returns {Promise<any>} the record
     */
    async function moveToPlace(id, placeId, options = {}) {
      if (saveTimers.has(id) || resting(id)) await saveNow(id);
      // What is moved is the newest: what another tab has saved is not written over by what this one read before it.
      const open = openHandles.get(id);
      if (open) {
        // A folder that is not reached says nothing of what lies there, and the dataset can be saved out of it all the same.
        try { await untouched(open); await inPlace(open); } catch (err) { if (!err || /** @type {any} */ (err).code !== 'changed') D.log('datasets', 'the file was not looked at', err); else if (holds(id) || changing(id)) await save(id); else close(id, true); }
      }
      if (clashes.has(id)) throw new Error(D.t('datasets.clash.first'));
      await lookVersions(id);
      const record = await get(id);
      if (!record) throw new Error(D.t('err.dataset.gone'));
      if ((record.place || null) === (placeId || null)) return record;
      // Out of a folder that is no longer reached a dataset still open can be saved; the versions then stay in that folder.
      const reached = !record.place || (await places.state(record.place)) === 'granted';
      const moving = (record.versions || []).filter((v) => (v.file ? reached : !!placeId && (Array.isArray(options.versions) ? options.versions.includes(v.n) : options.versions !== false)));
      const bytes = await bytesOf(id);
      return sync.withLock('ds:' + id, async () => {
        const next = Object.assign({}, record);
        if (placeId) { next.place = placeId; next.placeFile = places.fileNameFor(record); } else { delete next.place; delete next.placeFile; delete next.placeSha; }
        next.rev = idb.stamp();
        const file = await carry(record, next, bytes, moving);
        if (record.place) {
          await places.trash(record.place, record.placeFile).catch((err) => D.log('datasets', 'old place file left', err));
          await placeVersions.follow(Object.assign({}, record, { versions: moving }), 'trash');
        } else { await idb.deleteBlob(idb.stepsOf(id)).catch(() => {}); await idb.deleteBlob('ds:' + id).catch(() => {}); await idb.dropUndo(id).catch(() => {}); }
        for (const v of moving) if (!v.file) await idb.deleteBlob(`ds:${id}:v${v.n}`).catch(() => {});
        const open = openHandles.get(id);
        if (open) { open.meta.versions = next.versions; open.steps = 0; open.base = idb.stampOf(next); open.file = file; }
        if (open) { if (placeId) { open.meta.place = next.place; open.meta.placeFile = next.placeFile; } else { delete open.meta.place; delete open.meta.placeFile; } }
        // 'moved': the lists are read again, so that every mode sees where the dataset lives now.
        notify('moved', next);
        sync.broadcast('datasets', 'saved', { id });
        return next;
      });
    }
    /**
     * Write a dataset and the versions that go with it where `next` says it will lie, and then its record. When a write fails, what
     * was written is taken away again and the record is as it was. A file of the same name with other content that lies there already, from
     * another computer, is not written over: the move is given up (P-2347). Gives the file in the place as it is known again.
     */
    async function carry(record, next, bytes, moving) {
      const id = record.id; const undo = [];
      const there = new Set(next.place ? (await places.list(next.place)).map((f) => f.name) : []);
      const put = async (name, data) => {
        const sha = await digest.sha256Hex(data); const own = there.has(name);
        let theirs = false; const before = async (/** @type {any} */ look) => { if (!look || (await digest.sha256Hex(await look.bytes())) === sha) return; theirs = true; throw new Error(D.t('places.err.there', { place: (places.get(next.place) || { name: '' }).name, name })); };
        await before(await places.stat(next.place, name));
        undo.push(async () => { if (own || theirs) return; await places.trash(next.place, name); await places.purge(next.place, name); });
        const mark = await places.write(next.place, name, data, { before });
        return { mark, sha };
      };
      const keep = async (key, data) => { undo.push(() => idb.deleteBlob(key)); await idb.saveBlob(key, data); };
      let file = /** @type {any} */ (undefined);
      try {
        if (next.place) { file = await put(next.placeFile, new Uint8Array(bytes)); next.placeSha = file.sha; } else await keep('ds:' + id, bytes);
        const versions = [];
        for (const v of record.versions || []) {
          if (!moving.includes(v)) { if (!v.file) versions.push(v); continue; }
          const data = await versionBytes(id, v.n);
          if (!data) throw new Error(D.t('datasets.version.gone'));
          const moved = Object.assign({}, v); delete moved.file;
          if (next.place) { moved.file = placeVersions.fileFor(next.placeFile, v.n); await put(moved.file, data); } else await keep(`ds:${id}:v${v.n}`, data);
          versions.push(moved);
        }
        if (versions.length || record.versions) next.versions = versions;
        if (next.place && versions.some((v) => v.file)) await placeVersions.writeList(next.place, next.placeFile, versions);
        await idb.putDataset(next);
        return file;
      } catch (err) {
        for (const back of undo.reverse()) await back().catch((e) => D.log('datasets', 'a file of a move that failed stayed', e));
        throw err;
      }
    }
    /** Forget a place's datasets: they leave the workspace's list, their files stay in the folder. @param {string} placeId */
    async function forgetPlace(placeId) {
      for (const d of await idb.listDatasets()) {
        if (d.place !== placeId) continue;
        // What was just changed goes to its file first.
        if (saveTimers.has(d.id) || resting(d.id)) await saveNow(d.id).catch(() => {});
        close(d.id);
        // Versions still in the browser are not in the folder: they are held for the day it is added again.
        await sync.withLock('ds:' + d.id, () => idb.forgetDataset(d.id, (d.versions || []).filter((v) => !v.file)));
        notify('deleted', { id: d.id });
      }
    }
    /** Copy a dataset into a place (or into the browser with null): a copy under a new id, the original left as it is. */
    async function copyToPlace(id, placeId, overrides = {}) {
      const copy = await duplicate(id, overrides);
      return placeId ? moveToPlace(copy.id, placeId) : copy;
    }
    /**
     * The datasets a place holds that the workspace does not know yet (the folder opened on another computer): each file
     * `<name>__<id>.dataspatium.sqlite` at its top level, read where it lies (what lies in the folder's trash stays there).
     * @param {string} placeId @returns {Promise<any[]>} the records added
     */
    async function adoptPlace(placeId) {
      const known = new Set((await idb.listDatasets()).map((d) => d.id));
      const out = [];
      for (const f of await places.list(placeId)) {
        const fileId = places.idOf(f.name);
        if (!fileId || known.has(fileId)) continue;
        const look = await places.stat(placeId, f.name); const u8 = look ? await look.bytes() : await places.read(placeId, f.name);
        const meta = await importBytes(u8, { place: placeId, placeFile: f.name }, { quiet: true, file: { mark: look ? look.mark : '', sha: await digest.sha256Hex(u8) } });
        const held = await idb.heldVersions(meta.id);
        if (held.length) { await setVersions(meta.id, held); await idb.dropHeld(meta.id); }
        await lookVersions(meta.id);
        known.add(meta.id); out.push(meta);
      }
      if (out.length) notify('created', out[0]);
      return out;
    }

    return {
      /** How long a dataset rests before the rows beside its file are put into it. @param {number} ms */ restFor: (ms) => { const was = rest; rest = ms; return was; }, follow,
      /** What is open of a dataset, for those who work beside it. @param {string} id */ handleOf: (id) => openHandles.get(id) || null,
      missing,
      /** Whether something is being done in a dataset, or waits to be saved. @param {string} id */ busy: (id) => { const h = openHandles.get(id); return !!h && (changing(id) || !!h.stepping || saveTimers.has(id)); },
      /** @param {(id: string) => Promise<any>} fn */ provedBy: (fn) => { prove = fn; }, /** @param {(id: string) => (() => Promise<any>)|null} fn */ undoBy: (fn) => { undoOf = fn; },
      /** The whole file is written at the next save, not the rows. @param {string} id */ saveWhole: async (id) => { const h = openHandles.get(id); if (!h) return; if (h.watching && h.stepping) h.watching.clean = false; else if (h.watching) { h.watching = null; await h.engine.unwatch(); } scheduleSave(id, 0); },
      contentMarker, notify, unlessRemoved, words, holdsText, filterSql: (/** @type {any[]} */ columns, /** @type {any} */ options) => { const w = buildWhere(columns, options); return { sql: w.sql.replace(/^ where /, ''), params: w.params }; }, anew, create, list, get, ensureOpen, query, count, columnStats, log, appendLog, writeColumns, refreshCounts, save, saveSheets, changedAt, saveSteps, settle, scheduleSave, saveNow, flushSaves, hasPendingSaves, refusals, writing: () => going.size > 0, holds, changing, during, inClash, clashOf, resolveClash,
      isOpen: (id) => openHandles.has(id),
      /** An open dataset's record as it is now, before the lists have read it again; null for one that is not open. @param {string} id */
      openMeta: (id) => (openHandles.get(id) || {}).meta || null, replaceBytes, rebuild, snapshot, listVersions, lookVersions, versionBytes, restoreVersion, aside, deleteVersion, compareVersion, createFromQuery, copyInto, appendRows,
      createEmpty, setZones, appendImportRows, finishImport, abortImport,
      shortNameFrom, uniqueShortName, validateShortName, ensureShortNames, bytesOf, version, whole, normalizeFolder, normalizeTags, folderPaths, KINDS, SENSITIVITIES,
      widen, widenToText, updateMeta, remove, trash, restore, moveToPlace, copyToPlace, adoptPlace, forgetPlace, storedBytes, exportBytes, exportBytesTransformed, allRows, columns, importBytes, duplicate, fewOpen, close, letGo, useOf, borrow, isOpen, subscribe, onRead, watched, took: seen, tieHandle, tieTo, lookAgain, waits, quoteIdent: q, ensureIndex, dropIndexes, indexing, valueLabelsText,
    };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a command changed in a dataset (P-2839, P-2840), found by looking at the dataset before and after it: a model's objects by the
 * report its change set leaves in the dataset's log, anything else row by row and cell by cell on rowid. A table too large to be held
 * twice is only counted. It also says which of the steps that can be undone are the command's own.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ai-changes', ['data/datasets', 'data/recipes', 'data/geo'], (datasets, recipes, geo) => {
    /** The most rows and cells held to compare, and the rows read at a time. */
    const LIMITS = { rows: 20000, cells: 500000, page: 2000 };
    const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
    const rowsOf = (res) => (res && res[0] ? res[0].values : []);
    const isModel = (meta) => meta.kind === 'model' && !D.require('data/model').isDxf(meta);
    /** The last content read of the dataset looked at last, so that many commands in a row read it once each. @type {{id: string, at: string, rows: any}|null} */
    let last = null;

    /** @param {string} id @param {any} handle @returns {Promise<{names: string[], rows: Map<number, any[]>}|null>} null when it is too large */
    async function content(id, handle) {
      const at = datasets.contentMarker(id);
      if (last && last.id === id && at && last.at === at) return last.rows;
      const out = await readAll(handle.engine, handle.columns); if (out) last = { id, at, rows: out };
      return out;
    }
    /** @param {any} engine @param {any[]} columns @returns {Promise<{names: string[], rows: Map<number, any[]>}|null>} */
    async function readAll(engine, columns) {
      const names = columns.map((c) => c.name);
      const total = Number((rowsOf(await engine.exec('select count(*) from data'))[0] || [0])[0]);
      if (total > LIMITS.rows || total * names.length > LIMITS.cells) return null;
      const rows = new Map(); let from = null;
      for (;;) {
        const page = rowsOf(await engine.exec(`select rowid${names.map((n) => ', ' + q(n)).join('')} from data ${from === null ? '' : 'where rowid > ? '}order by rowid limit ${LIMITS.page}`, from === null ? [] : [from]));
        for (const r of page) rows.set(Number(r[0]), r.slice(1));
        if (page.length < LIMITS.page) break;
        from = page[page.length - 1][0];
      }
      return { names, rows };
    }
    const lastLog = async (handle) => Number((rowsOf(await handle.engine.exec('select max(rowid) from _log'))[0] || [0])[0]) || 0;

    /** Before a command: what is needed to say afterwards what it did. @param {string} id */
    async function before(id) {
      await recipes.recall(id);
      const handle = await datasets.ensureOpen(id);
      return { id, model: isModel(handle.meta), steps: recipes.undoMarks(id), log: await lastLog(handle), count: Number(handle.meta.rowCount) || 0, content: isModel(handle.meta) ? null : await content(id, handle) };
    }

    /** A row's place in WGS 84, or null. */
    function placeOf(meta, columns, names, row) {
      try {
        const leaflet = D.require('viz/leaflet'); const g = leaflet.geometryColumn(columns); const c = g ? null : leaflet.coordinateColumns(columns);
        const at = (n) => row[names.indexOf(n)];
        const shape = g ? geo.parseGeometry(at(g)) : c && typeof at(c.lon) === 'number' && typeof at(c.lat) === 'number' ? { type: 'Point', coordinates: [at(c.lon), at(c.lat)] } : null;
        return shape && geo.isProjected([shape]) ? geo.toWgs84(shape, geo.crsOfMeta(meta) || undefined) : shape;
      } catch (_e) { return null; }
    }
    /** Two contents compared on rowid. */
    function compare(was, now, meta, columns) {
      const kinds = {}; const cells = {}; const removed = []; const columnsNew = now.names.filter((n) => !was.names.includes(n));
      const common = now.names.filter((n) => was.names.includes(n)).map((n) => [n, was.names.indexOf(n), now.names.indexOf(n)]);
      for (const [rowid, r] of now.rows) {
        const old = was.rows.get(rowid);
        if (!old) { kinds[rowid] = 'added'; continue; }
        const other = common.filter(([, a, b]) => old[a] !== r[b] && !(old[a] instanceof Uint8Array && r[b] instanceof Uint8Array && old[a].length === r[b].length)).map(([n]) => n);
        if (other.length) { kinds[rowid] = 'changed'; cells[rowid] = other; }
      }
      for (const [rowid, r] of was.rows) if (!now.rows.has(rowid)) removed.push({ id: rowid, name: String(r.find((v) => typeof v === 'string' && v && v.length < 80) || ''), place: placeOf(meta, columns, was.names, r) });
      return { by: 'rows', kinds, cells, columns: columnsNew, removed };
    }
    /** A model's: its change sets' reports in the log since then. */
    async function reported(handle, since) {
      const kinds = {}; const removed = []; let any = false;
      for (const [text] of rowsOf(await handle.engine.exec('select details from _log where rowid > ? order by rowid', [since]))) {
        let d; try { d = JSON.parse(text); } catch (_e) { continue; }
        const r = d && d.result && d.result.report; if (!r) continue;
        any = true; const list = (x) => (Array.isArray(x) ? x : []);
        for (const e of list(r.created)) if (Number(e.id)) kinds[Number(e.id)] = 'added';
        for (const e of list(r.changed)) if (Number(e.id) && !kinds[Number(e.id)]) kinds[Number(e.id)] = 'changed';
        for (const e of list(r.deleted)) removed.push({ id: Number(e.id) || 0, guid: e.guid || '', typ: e.ifc_class || '', namn: e.name || '', vaning: e.storey || '', name: e.name || e.ifc_class || '' });
      }
      return any ? { by: 'elements', kinds, cells: {}, columns: [], removed } : null;
    }

    /** A model's file as it was before its last `n` steps, null when that copy is no longer kept. @param {string} id @param {number} n */
    async function fileBefore(id, n) { const x = (await recipes.copies(id))[n - 1]; return x ? D.ensure(['bearbeta'], async () => D.require('data/model-past').fileIn(await x.bytes())) : null; }
    /**
     * After the command: the changes, null when there are none, and the steps that are its own.
     * @param {any} was what `before` gave
     * @returns {Promise<{marks: any, changed: {unit: 'objects'|'rows', added: number, changed: number, removed: number, columns: string[], counted?: boolean}|null, undo: {n: number, log: number, from: number}|null}>}
     */
    async function after(was) {
      const handle = await datasets.ensureOpen(was.id); const log = await lastLog(handle);
      const steps = recipes.undoMarks(was.id); const top = was.steps[was.steps.length - 1];
      const fresh = top ? (steps.includes(top) ? steps.length - 1 - steps.lastIndexOf(top) : 0) : steps.length;
      const undo = fresh > 0 ? { n: fresh, log, from: was.log } : null;
      if (log === was.log && !fresh) return { marks: null, changed: null, undo: null };
      let found = null;
      if (was.model) found = await reported(handle, was.log);
      else if (was.content) { const now = await content(was.id, handle); if (now) found = compare(was.content, now, handle.meta, handle.columns); }
      if (!found) { const n = (Number(handle.meta.rowCount) || 0) - was.count; return { marks: null, undo, changed: { unit: was.model ? 'objects' : 'rows', added: Math.max(0, n), changed: 0, removed: Math.max(0, -n), columns: [], counted: true } }; }
      /** @type {any} */ (found).steps = steps.slice(steps.length - fresh).filter((/** @type {any} */ s) => !s.inverse && !s.meta).length;
      const kinds = Object.values(found.kinds); const entry = steps[steps.length - fresh];
      if (was.model && found.removed.length && entry && !entry.inverse) found.before = () => fileBefore(was.id, steps.slice(steps.indexOf(entry)).filter((s) => !s.inverse && !s.meta).length);
      const changed = /** @type {any} */ ({ unit: was.model ? 'objects' : 'rows', added: kinds.filter((k) => k === 'added').length, changed: kinds.filter((k) => k === 'changed').length, removed: found.removed.length, columns: found.columns });
      return { marks: kinds.length || found.removed.length || found.columns.length ? found : null, changed, undo };
    }
    /**
     * What an operation would change in a table, tried on a copy, with a few of the cells as they are and would be; null when it cannot
     * be told so. @param {string} id @param {string} opId @param {any} params
     */
    async function tried(id, opId, params) {
      const handle = await datasets.ensureOpen(id); if (isModel(handle.meta)) return null;
      const was = await content(id, handle); if (!was) return null;
      const now = await recipes.onCopy(id, opId, params, readAll); if (!now) return null;
      const found = /** @type {any} */ (compare(was, now, handle.meta, handle.columns)); const samples = [];
      const nameOf = (/** @type {any[]} */ r, /** @type {string[]} */ names, /** @type {string[]} */ but) => { const i = names.findIndex((n, j) => !but.includes(n) && typeof r[j] === 'string' && r[j] && r[j].length < 60); return i < 0 ? '' : String(r[i]); };
      for (const [rowid, columns] of Object.entries(found.cells)) {
        if (samples.length >= 5) break;
        const [a, b] = [was.rows.get(Number(rowid)), now.rows.get(Number(rowid))]; const c = columns[0];
        samples.push({ row: nameOf(a, was.names, columns) || String(rowid), column: c, from: a[was.names.indexOf(c)], to: b[now.names.indexOf(c)] });
      }
      const gone = was.names.filter((n) => !now.names.includes(n));
      if (!Object.keys(found.kinds).length && !found.removed.length && !found.columns.length && !gone.length) return null;
      return Object.assign(found, { samples, gone });
    }
    /** Whether the command's own steps are the last ones still. @param {string} id @param {{n: number, log: number}|null} undo */
    async function canUndo(id, undo) {
      if (!undo || !undo.n) return false;
      const meta = await datasets.get(id).catch(() => null); if (!meta || meta.trashed) return false;
      await recipes.recall(id);
      return recipes.undoMarks(id).length >= undo.n && await lastLog(await datasets.ensureOpen(id)) === undo.log;
    }
    return { LIMITS, before, after, fileBefore, canUndo, compare, tried, lastLog: async (/** @type {string} */ id) => lastLog(await datasets.ensureOpen(id)) };
  });
})();

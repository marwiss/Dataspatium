// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A German plan changed and kept (P-2792): the recipe step `xplan_edit` makes the changes of data/xplan-edit in the plan's own
 * XPlanGML, reads the new file with the app's reader and lets its rows and facts take the old ones' place, so that the step is logged,
 * undoable and replayable like any other and the plan on the map is always what the file says. The file that was read in stays
 * untouched beside it (B-405): the changed one is a file of its own (`KIND`), there only while it differs from the original.
 *
 * What a person has changed in the table itself is kept: a cell, or a fact of the plan, that is not what the reader gave before stays
 * as it is, added columns follow their object, and a row that was removed stays out. The step's inverse is the splices that take the
 * text back, so an undo never copies the dataset, which may hold a whole archive.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/xplan-ops', ['data/operations', 'data/datasets', 'data/dataset-files', 'data/whole-tables', 'data/xplan-worker'], (ops, datasets, files, wholeTables, worker) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    /** What reads and changes the file's text, loaded with the first change (the group 'xplan'). */
    const parts = () => D.ensure(['xplan'], () => ({ docs: D.require('data/xplan-doc'), edit: D.require('data/xplan-edit') }));
    /** The versions whose plans the app changes (data/xplan-names VERSIONS; a test keeps them equal). */
    const VERSIONS = ['4.0', '4.1', '5.0', '5.1', '5.2', '5.3', '5.4', '6.0', '6.1'];
    /** The changed file's sort in `_files`. */
    const KIND = files.CHANGED;
    /** A larger plan is shown and handed on, but not changed: every change reads the whole file again, a large one in a worker (P-2828). */
    const MOST = 100 * 1024 * 1024;
    const q = (/** @type {any} */ s) => '"' + String(s).replace(/"/g, '""') + '"';
    const same = (/** @type {any} */ a, /** @type {any} */ b) => { const w = (/** @type {any} */ v) => (v === undefined || v === null || v === '' ? null : v); const [x, y] = [w(a), w(b)]; return x === y || (x !== null && y !== null && (typeof x === 'object' || typeof y === 'object' ? JSON.stringify(x) === JSON.stringify(y) : String(x) === String(y))); };
    /** Whether a dataset is a German plan with the file it was read from. @param {any} meta */
    const holds = (meta) => !!(meta && meta.kind === 'plan' && meta.plan && /xplan$/.test(String(meta.plan.format || '')) && (meta.source || {}).original !== false);
    /** Whether the app changes this plan: Germany's package, a version it writes. @param {any} meta */
    const editable = (meta) => holds(meta) && VERSIONS.includes(String(meta.plan.xplan || '')) && D.require('data/country').shows('view:xplan-edit');

    /** The plan's file: as it came, and as it is now. @param {string} id @returns {Promise<{name: string, original: string, text: string, encoding: string, bytes: Uint8Array}>} */
    async function fileOf(id) {
      const { docs } = await parts(); const f = await bytesOf(id); const decode = (/** @type {Uint8Array} */ bytes) => (f.large ? worker.ask('decode', { bytes }) : docs.decode(bytes)); const was = await decode(f.original);
      return { name: f.name, original: was.text, encoding: was.encoding, text: f.now ? (await decode(f.now)).text : was.text, bytes: f.now || f.original };
    }
    /** The plan's file in bytes: as it came, and as it is now when it has been changed. @param {string} id @returns {Promise<{name: string, original: Uint8Array, now: Uint8Array|null, large: boolean}>} */
    async function bytesOf(id) {
      const [first] = await files.list(id, 'original'); const own = first ? await files.read(id, first.name, 'original') : null; if (!own) throw new Error(t('xplan.err.nofile')); if (own.bytes.length > MOST) throw new Error(t('xplan.err.large', { max: MOST / 1048576 }));
      const now = await files.read(id, first.name, KIND); return { name: first.name, original: own.bytes, now: now ? now.bytes : null, large: worker.large(own.bytes.length) };
    }
    /** A text read as Inhämta reads it. @param {string} name @param {string} text @param {string} encoding */
    async function readText(name, text, encoding) {
      const { docs } = await parts(); const importer = D.require('io/importers/detaljplan'); return keyed(await importer.read(new File([/** @type {any} */ (docs.encode(text, encoding))], name.replace(/^.*\//, ''), { type: 'application/gml+xml' })));
    }
    /** What the reader gave, with a key for each row. @param {any} got */
    function keyed(got) {
      const importer = D.require('io/importers/detaljplan'); const columns = importer.columnsFor(got.plan).map((/** @type {any} */ c) => c.name); const seen = new Map();
      const rows = got.rows.map((/** @type {any} */ r) => { const id = String(r.objektid || ''); const n = (seen.get(id) || 0) + 1; seen.set(id, n); return { key: n > 1 ? id + '\u0000' + n : id, row: r }; }); return { plan: got.plan, columns, rows };
    }
    const list = (/** @type {any} */ v) => { let a = v; try { if (typeof v === 'string') a = JSON.parse(v); } catch (_e) { a = null; } if (!Array.isArray(a) || !a.length) throw new Error(t('xplan.err.changes')); return a; };

    /** What a step makes of the plan, worked out before anything is written. @param {any} ctx @param {any} p */
    async function work(ctx, p) {
      const meta = await datasets.get(ctx.datasetId); if (!holds(meta)) throw new Error(t('xplan.err.nofile')); const { docs, edit } = await parts(); const raw = await bytesOf(ctx.datasetId);
      if (raw.large) {
        const got = await worker.ask('change', Object.assign({ original: raw.original, now: raw.now, crs: String(meta.plan.crs || '') }, p.back ? { back: list(p.back) } : { changes: list(p.changes) })); if (got && got.same) throw new Error(t('xplan.err.same'));
        if (got) return { file: { name: raw.name }, made: got.made, bytes: got.bytes, was: keyed(got.was), now: keyed(got.now), diff: got.diff };
      }
      const file = await fileOf(ctx.datasetId); if (raw.large) await docs.prepare(file.text);
      if (!p.back) await edit.ready(list(p.changes)); const made = p.back ? Object.assign({ ids: [] }, edit.patch(file.text, list(p.back))) : edit.change(file.text, list(p.changes), String(meta.plan.crs || '')); if (made.text === file.text) throw new Error(t('xplan.err.same'));
      const [was, now] = [await readText(file.name, file.text, file.encoding), await readText(file.name, made.text, file.encoding)]; return { file, made, bytes: docs.encode(made.text, file.encoding), was, now, diff: raw.large ? (await worker.ask('compare', { before: file.original, after: made.text })).length : edit.compare(file.original, made.text).length };
    }
    /** The table as it is, by the reader's keys. @param {any} ctx */
    async function table(ctx) {
      const cols = ctx.columns.map((/** @type {any} */ c) => c.name); const at = cols.indexOf('objektid'); if (at < 0) throw new Error(t('xplan.err.noid')); const got = await ctx.engine.exec(`select ${cols.map(q).join(', ')} from data`); const rows = new Map(); const seen = new Map();
      for (const r of got[0] ? got[0].values : []) { const id = String(r[at] || ''); const n = (seen.get(id) || 0) + 1; seen.set(id, n); rows.set(n > 1 ? id + '\u0000' + n : id, r); } return { cols, rows };
    }

    ops.define({
      id: 'xplan_edit', group: 'plan', land: 'DE', manualPreview: true,
      params: [{ name: 'changes', type: 'text' }, { name: 'back', type: 'text', later: true }, { name: 'rows', type: 'text', later: true }],
      async inverse(ctx, p) {
        const job = ctx._xplan = await work(ctx, p); const { cols, rows } = await table(ctx); const now = new Set(job.now.rows.map((x) => x.key)); const was = new Map(job.was.rows.map((x) => [x.key, x.row])); const lost = {};
        // What a person has written in rows that go with their object comes back with it.
        for (const [key, r] of rows) if (was.has(key) && !now.has(key)) cols.forEach((/** @type {string} */ c, /** @type {number} */ i) => { const v = r[i]; const read = job.was.columns.includes(c) ? was.get(key)[c] : null; if (!same(v, read) && (v === null || typeof v !== 'object')) (lost[key] = lost[key] || {})[c] = v; });
        return { op: 'xplan_edit', params: Object.assign({ back: JSON.stringify(job.made.back) }, Object.keys(lost).length ? { rows: JSON.stringify(lost) } : {}) };
      },
      async prepare(ctx, p) { if (!ctx._xplan) ctx._xplan = await work(ctx, p); },
      async apply(ctx, p) {
        const job = ctx._xplan; ctx._xplan = null; if (!job) throw new Error(t('op.err.step.noresult')); const e = ctx.engine; const { cols, rows: had } = await table(ctx); const lost = p.rows ? JSON.parse(p.rows) : {};
        const was = new Map(job.was.rows.map((/** @type {any} */ x) => [x.key, x.row])); const file = (/** @type {any} */ c) => c === 'fil' && Array.from(had.values(), (r) => r[cols.indexOf(c)]).find(Boolean); const fil = cols.includes('fil') ? file('fil') : null; const rows = []; const kept = new Set();
        for (const { key, row } of job.now.rows) {
          const cur = had.get(key); const old = was.get(key); if (old && !cur) continue; kept.add(key); const back = lost[key] || {};
          rows.push(cols.map((/** @type {string} */ c, /** @type {number} */ i) => {
            if (c in back) return back[c]; const own = job.now.columns.includes(c); const next = !own ? null : c === 'fil' ? fil : row[c] === undefined || row[c] === '' ? null : row[c]; if (!cur) return next;
            return !own || (c !== 'fil' && old && !same(cur[i], old[c])) ? cur[i] : next;
          }));
        }
        // Rows a person has added to the table stand after the plan's own.
        for (const [key, r] of had) if (!was.has(key) && !kept.has(key)) rows.push(r);
        const handle = await datasets.ensureOpen(ctx.datasetId); const plan = Object.assign({}, handle.meta.plan); for (const k of new Set(Object.keys(job.was.plan).concat(Object.keys(job.now.plan)))) if (same(plan[k], job.was.plan[k])) { if (job.now.plan[k] === undefined) delete plan[k]; else plan[k] = job.now.plan[k]; }
        if (job.diff) plan.andrad = job.diff; else delete plan.andrad; const bytes = job.bytes;
        const next = await wholeTables.staged(e, { data: cols }); for (let i = 0; i < rows.length; i += 5000) await next.insert('data', rows.slice(i, i + 5000)); await files.ensureTable(e);
        /** @type {any[]} */ const more = [{ sql: `delete from ${files.TABLE} where kind = ?`, params: [KIND] }];
        if (job.diff) more.push({ sql: `insert into ${files.TABLE} (name, kind, type, size, bytes) values (?, ?, ?, ?, ?)`, params: [job.file.name, KIND, 'application/gml+xml', bytes.byteLength, bytes] });
        more.push({ sql: 'insert or replace into _meta (key, value) values (?, ?)', params: ['plan', JSON.stringify(plan)] }); await next.swap(more); handle.meta.plan = plan; files.clearUrls(ctx.datasetId);
        return { rows: rows.length, ids: job.made.ids, changed: job.diff };
      },
      toSQL: () => ['-- ' + t('op.xplan_edit.note')],
      toR: () => '# ' + t('op.xplan_edit.note'),
    });

    /**
     * Change a plan as one step. New objects get their ids here, so that doing the step again gives the same ones.
     * @param {string} id the dataset @param {any[]} changes data/xplan-edit's @param {string} [description] what the history says
     */
    async function change(id, changes, description) {
      const { edit } = await parts(); const made = changes.map((c) => (/^(add|text|whole)$/.test(c.do) && !c.id ? Object.assign({ id: edit.newId() }, c) : c)); const result = await D.require('data/recipes').apply(id, 'xplan_edit', { changes: JSON.stringify(made) }, description ? { description } : {}); await datasets.flushSaves(); return result;
    }
    /** The plan's file opened for reading: its tree and objects. A large one is read in a worker and its tree made in turns (P-2828). @param {string} id */
    async function openPlan(id) {
      const { docs, edit } = await parts(); const f = await bytesOf(id); const bytes = f.now || f.original; const got = f.large ? await worker.ask('decode', { bytes }, [bytes.buffer]) : docs.decode(bytes); const meta = await datasets.get(id);
      if (f.large) await docs.prepare(got.text); return Object.assign(edit.open(got.text, String((meta.plan || {}).crs || '')), { file: { name: f.name, text: got.text, encoding: got.encoding } });
    }
    /** What changes make of a text, for a change set nobody has approved yet: the text, the new ids and what differs. A large one in a worker. @param {string} text @param {any[]} changes @param {string} crs @returns {Promise<{text: string, ids: string[], list: any[]}>} */
    async function trial(text, changes, crs) {
      const got = worker.large(text.length) ? await worker.ask('trial', { text, changes, crs }) : null; if (got) return got;
      const { edit } = await parts(); await edit.ready(changes); const made = edit.change(text, changes, crs); return { text: made.text, ids: made.ids, list: edit.compare(text, made.text) };
    }
    /** What has been changed in a plan since it was read in. @param {string} id */
    const changes = async (id) => { const { edit } = await parts(); const f = await fileOf(id); return worker.large(f.text.length) && f.text !== f.original ? worker.ask('compare', { before: f.original, after: f.text }) : edit.compare(f.original, f.text); };
    /** How many rows and facts of the table say something else than the plan's file, which an export of the file does not carry. @param {string} id @returns {Promise<number>} */
    async function apart(id) {
      const f = await fileOf(id); const read = await readText(f.name, f.text, f.encoding); const handle = await datasets.ensureOpen(id); const { cols, rows } = await table({ engine: handle.engine, columns: handle.columns }); const was = new Map(read.rows.map((x) => [x.key, x.row])); let n = 0;
      for (const [key, r] of rows) { const own = was.get(key); if (!own || cols.some((/** @type {string} */ c, /** @type {number} */ i) => c !== 'fil' && read.columns.includes(c) && !same(r[i], own[c]))) n++; } for (const key of was.keys()) if (!rows.has(key)) n++; return n;
    }
    return { KIND, MOST, VERSIONS, holds, editable, fileOf, openPlan, trial, change, changes, apart };
  });
})();

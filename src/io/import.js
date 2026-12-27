// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Import at start: the same functions as the import pipeline (io/import-pipeline), which loads with the importers as the group
 * 'import' (src/boot.js, PLAN 4 step 6) the first time a file, a text or an example is read. Each reading function waits for the
 * group (ready()); the pure helpers (baseName, folderOf, materialize) work at once, without the importers. importerFor,
 * collectionFor and recognisedAs answer only once the group is loaded: code at start awaits ready() before it asks them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/import', ['data/types', 'platform/turns'], (types, turns) => {
    /**
     * The importers loaded (the groups plan and import), then the pipeline.
     * @returns {Promise<any>}
     */
    function ready() { return D.ensure(['import'], () => D.require('io/import-pipeline')); }
    /** The pipeline when its group is loaded; an error that names ready() before that. @param {string} what */
    function loaded(what) {
      if (D.groups.loaded('import')) return D.require('io/import-pipeline');
      throw new Error(`io/import.${what}: await ready() first, the importers are not loaded yet`);
    }
    /** A function of the pipeline that waits for it. @param {string} name @returns {(...args: any[]) => Promise<any>} */
    const later = (name) => async (...args) => (await ready())[name](...args);
    let ahead = false;
    /**
     * The importers loaded ahead on idle time, once Inhämta or Hantera has been drawn, so that the first file seldom waits for
     * them. It asks nothing and fetches nothing but the app's own scripts.
     */
    function loadAhead() {
      if (ahead || D.groups.loaded('import')) return;
      ahead = true;
      const load = () => { ready().catch((err) => { ahead = false; D.log('import', 'load ahead', err); }); };
      const w = /** @type {any} */ (globalThis);
      if (typeof w.requestIdleCallback === 'function') w.requestIdleCallback(load, { timeout: 3000 });
      else setTimeout(load, 500);
    }

    /** A file's name without its extension (both of ort.osm.pbf's) and with spaces for _ and -, as a dataset's name. @param {string} [fileName] */
    function baseName(fileName) { return String(fileName || D.t('datasets.default.name')).replace(/(\.osm(?=\.(pbf|bz2)$))?\.[^.]+$/i, '').replace(/[_-]+/g, ' ').trim() || D.t('datasets.default.name'); }

    /** The top folder of files picked or dropped as a folder. @param {any[]} files */
    function folderOf(files) {
      const path = files[0] && (files[0].webkitRelativePath || files[0].dmPath);
      return path && path.includes('/') ? path.split('/')[0] : '';
    }

    /**
     * Turn parsed table + column specs into typed rows. The types may come from a sample: a column where a later value does not fit
     * (a word, a leading zero, a decimal or more than 2^53 among whole numbers) gets a type that keeps every value, and `widened`
     * has the places of those columns. A type the person chose or the source gives (`asked`) stays, and only a too long whole number changes it.
     * @param {{columns: string[], rows: any[][]}} table
     * @param {Array<{name: string, type: string, include?: boolean, decimal?: string, label?: string, asked?: boolean, zone?: string}>} specs one per source column
     * Points in time written with a zone keep their instant in one zone per column (types.zoneFor, or `zone` of the spec), which the
     * column carries as `zone`. `lost` counts, for the types the person chose, the values that the type could not hold.
     * @param {{decimal?: string, reproject?: {east: string, north: string, crs: string}}} [options]
     */
    const materialize = (table, specs, options = {}) => turns.whole(typing(table, specs, options));
    /** The same for many rows, in turns, so that the page answers meanwhile (P-3157). @param {any} table @param {any[]} specs @param {any} [options] @returns {Promise<any>} */
    const materializeInTurns = (table, specs, options = {}) => turns.through(typing(table, specs, options));
    /** How many rows go between two places where the work may rest. */
    const REST = 1023;
    function* typing(table, specs, options) {
      const s = yield* settling(table, specs, options); const rows = new Array(table.rows.length);
      for (let r = 0; r < rows.length; r++) { if ((r & REST) === REST) yield; rows[r] = s.typed(r); }
      const result = { columns: s.columns, rows, widened: s.widened, decimals: s.decimals, lost: s.lost, mixed: s.mixed };
      return options.reproject ? yield* withDegrees(result, options.reproject) : result;
    }
    /**
     * What is known before a row is typed: the columns with the types that hold every value. `typed(r)` then gives the row r, to be asked for
     * once and in order, since it counts what is lost. @param {any} table @param {any[]} specs @param {any} options @returns {Generator<any, any, any>}
     */
    function* settling(table, specs, options) {
      const included = specs.map((s, i) => Object.assign({ index: i }, s)).filter((s) => s.include !== false);
      const widened = []; /** @type {Map<string, string>} */ const decimals = new Map();
      for (const [c, spec] of included.entries()) {
        const misfit = spec.asked ? (v) => spec.type === 'integer' && types.tooBig(v) : (v) => !types.fits(v, spec.type);
        if (spec.type === 'text') continue;
        let odd = false; for (let r = 0; r < table.rows.length && !odd; r++) { if ((r & REST) === REST) yield; odd = misfit(table.rows[r][spec.index]); }
        if (!odd) continue;
        const to = spec.asked ? { type: 'text' } : types.widen(spec.type, table.rows.map((r) => r[spec.index]), { decimal: options.decimal });
        yield;
        if (to.type === spec.type) continue;
        spec.type = to.type; if (to.decimal) { spec.decimal = to.decimal; decimals.set(spec.name, to.decimal); }
        widened.push(c);
      }
      /** @type {Array<{name: string, type: string, count: number, first: Array<[number, string]>}>} */ const lost = []; const mixed = [];
      for (const spec of included) {
        if (spec.type !== 'datetime') continue;
        const values = table.rows.map((r) => r[spec.index]);
        spec.zone = spec.zone || types.zoneFor(values);
        if (spec.zone && values.some((v) => !types.isBlank(v) && !types.zoneOf(v))) mixed.push(spec.name);
        yield;
      }
      const typed = (/** @type {number} */ r) => {
        const src = table.rows[r];
        const out = new Array(included.length);
        for (let c = 0; c < included.length; c++) {
          const spec = included[c];
          out[c] = types.parseValue(src[spec.index], spec.type, { decimal: spec.decimal || options.decimal, zone: spec.zone });
          if (!spec.asked || types.isBlank(src[spec.index]) || (out[c] !== null && (spec.type !== 'integer' || out[c] === types.parseNumber(src[spec.index], spec.decimal || options.decimal || 'comma')))) continue;
          let entry = lost.find((l) => l.name === spec.name);
          if (!entry) lost.push(entry = { name: spec.name, type: spec.type, count: 0, first: [] });
          if (entry.count++ < 3) entry.first.push([r + 1, String(src[spec.index]).slice(0, 40)]);
        }
        return out;
      };
      return { columns: included.map((s) => Object.assign({ name: s.name, type: s.type, label: s.label || s.name, sourceName: table.columns[s.index] }, s.type === 'datetime' && s.zone ? { zone: s.zone } : {})), typed, widened, decimals, lost, mixed, included };
    }
    /** How many values are typed and handed on at once by intoDataset. */
    const PORTION = 40000;
    /**
     * A table typed and taken into a new dataset, a portion at a time: the engine takes in one while the next is typed, and the rows are let
     * go of as they are handed over (P-3157). The dataset is the one that materialize and data/datasets create would give.
     * @param {any} table emptied of its rows @param {any[]} specs @param {any} options @param {any} input what create is given, but for columns and rows
     * @returns {Promise<{meta: any, typed: any}>} `typed`: what notesOf reads
     */
    async function intoDataset(table, specs, options, input) {
      const datasets = D.require('data/datasets');
      if (options.reproject) { const typed = await materializeInTurns(table, specs, options); return { meta: await datasets.create(Object.assign({}, input, { columns: typed.columns, rows: typed.rows })), typed }; }
      // A list of its own, so that the rows go as they are handed over and an importer that keeps its table keeps it whole.
      const own = { columns: table.columns, rows: table.rows.slice() }; table.rows = [];
      const s = await turns.through(settling(own, specs, options)); const count = own.rows.length; const step = Math.max(1, Math.floor(PORTION / Math.max(1, s.columns.length)));
      const handle = await datasets.createEmpty(Object.assign({}, input, { columns: s.columns }));
      function* part(/** @type {number} */ from) { const rows = []; for (let r = from; r < Math.min(count, from + step); r++) { if ((r & REST) === REST) yield; rows.push(s.typed(r)); own.rows[r] = null; } return rows; }
      let going = Promise.resolve();
      try {
        for (let from = 0; from < count; from += step) { const rows = await turns.through(part(from)); await going; going = datasets.appendImportRows(handle, rows); going.catch(() => {}); }
        await going;
        return { meta: await datasets.finishImport(handle), typed: { columns: s.columns, rows: [], read: count, lost: s.lost, mixed: s.mixed } };
      } catch (err) { datasets.abortImport(handle); throw err; }
    }
    /**
     * The same begun while the file is still read (P-3157): the types are settled on the first rows and the rows typed and taken in as they
     * come. When all are read it is asked whether the whole table gives the same types; if not, what was made is thrown away and it is done
     * again as intoDataset does it, so that the dataset is the same either way.
     * @param {any[]|null} specs null when the types are inferred @param {any} options without reproject
     * @param {(columns: string[], specs: any[], meta: any) => any} inputOf what intoDataset is given as input
     */
    function typingAhead(specs, options, inputOf) {
      const datasets = D.require('data/datasets'); const infer = (/** @type {string[]} */ names, /** @type {any[][]} */ rows) => types.inferColumns(names, rows, { decimal: options.decimal }).map((c) => Object.assign({ include: true }, c));
      let rows = /** @type {any[][]} */ ([]); let base = /** @type {any[]} */ ([]); let s = /** @type {any} */ (null); let handle = /** @type {any} */ (null); let work = /** @type {Promise<void>|null} */ (null);
      let off = false; let ended = false; let wake = /** @type {(() => void)|null} */ (null); const stir = () => { if (wake) { const f = wake; wake = null; f(); } };
      const drop = () => { off = true; stir(); if (handle) { datasets.abortImport(handle); handle = null; } };
      async function take(/** @type {string[]} */ columns, /** @type {any} */ meta) {
        const names = types.cleanColumnNames(columns); base = specs || infer(names, rows);
        s = await turns.through(settling({ columns: names, rows }, base, options)); if (off) return;
        const made = await datasets.createEmpty(Object.assign({}, inputOf(names, base, meta), { columns: s.columns })); if (off) { datasets.abortImport(made); return; } handle = made;
        // The columns whose type has to hold every value to come. One that was widened already is asked about at the end (holds).
        const watched = s.included.filter((/** @type {any} */ c, /** @type {number} */ i) => c.type !== 'text' && !s.widened.includes(i)); const step = Math.max(1, Math.floor(PORTION / Math.max(1, s.columns.length)));
        function* part(/** @type {number} */ from, /** @type {number} */ to) {
          const out = []; for (let r = from; r < to; r++) { if ((r & REST) === REST) yield; const row = rows[r]; for (const c of watched) if (c.asked ? c.type === 'integer' && types.tooBig(row[c.index]) : !types.fits(row[c.index], c.type)) return null; out.push(s.typed(r)); } return out;
        }
        let going = Promise.resolve(0);
        for (let from = 0; !off;) {
          const to = Math.min(rows.length, from + step); if (to - from < step && !ended) { await new Promise((resolve) => { wake = () => resolve(undefined); }); continue; } if (to === from) break;
          const typed = await turns.through(part(from, to)); if (!typed) { D.log('import', 'a type did not hold; the rows are typed again when all are read'); drop(); break; }
          await going; if (off) break; going = datasets.appendImportRows(handle, typed); going.catch(() => {}); from = to;
        }
        if (!off) await going;
      }
      /** Whether the whole table, all read, gives the types that were settled on its first rows. */
      function* holds(/** @type {any[]} */ whole) {
        const same = (/** @type {any} */ a, /** @type {any} */ b) => a.type === b.type && (a.decimal || '') === (b.decimal || ''); if (!whole.every((c, i) => base[i] && same(c, base[i]))) return false;
        for (const [i, c] of s.included.entries()) {
          const values = () => rows.map((r) => r[c.index]);
          if (s.widened.includes(i)) { const was = base[c.index]; const to = was.asked ? { type: 'text' } : types.widen(was.type, values(), { decimal: options.decimal }); if (to.type !== c.type || (to.decimal || was.decimal || '') !== (c.decimal || '')) return false; yield; }
          if (c.type !== 'datetime') continue;
          const all = values(); if ((base[c.index].zone || types.zoneFor(all)) !== (c.zone || '')) return false;
          if (c.zone && !s.mixed.includes(c.name) && all.some((v) => !types.isBlank(v) && !types.zoneOf(v))) s.mixed.push(c.name); yield;
        }
        return true;
      }
      return {
        begin(/** @type {string[]} */ columns, /** @type {any[][]} */ list, /** @type {any} */ meta) { rows = list; work = take(columns, meta).catch((err) => { D.log('import', 'typing ahead', err); drop(); }); },
        more: stir, drop,
        /** The dataset of the table now read, its column names cleaned. @param {any} table @returns {Promise<{meta: any, typed: any}>} */
        async finish(table) {
          ended = true; const own = !!work && table.rows === rows && !off; const whole = specs || infer(table.columns, table.rows);
          if (own) { stir(); await work; }
          if (!own || off || !handle || !await turns.through(holds(whole))) { drop(); return intoDataset(table, whole, options, inputOf(table.columns, whole, table.meta)); }
          const count = rows.length; rows = []; table.rows = []; const made = handle; handle = null;
          try { return { meta: await datasets.finishImport(made), typed: { columns: s.columns, rows: [], read: count, lost: s.lost, mixed: s.mixed } }; } catch (err) { datasets.abortImport(made); throw err; }
        },
      };
    }
    /**
     * Coordinates in another system get columns in degrees. The originals stay, under names that no longer read as coordinates.
     * @param {{columns: any[], rows: any[][]}} result @param {{east: string, north: string, crs: string}} reproject in the source's names
     */
    function* withDegrees(result, reproject) {
      const geo = D.require('data/geo');
      const east = result.columns.findIndex((c) => c.sourceName === reproject.east);
      const north = result.columns.findIndex((c) => c.sourceName === reproject.north);
      if (east < 0 || north < 0) return result;
      for (const c of [result.columns[east], result.columns[north]]) { c.name += '_original'; c.label = c.name; }
      const free = (name) => (result.columns.some((c) => c.name === name) ? `${name}_wgs84` : name);
      result.columns.push({ name: free('lon'), type: 'number', label: 'lon' }, { name: free('lat'), type: 'number', label: 'lat' });
      for (const [n, row] of result.rows.entries()) {
        if ((n & REST) === REST) yield;
        const x = row[east]; const y = row[north];
        const point = typeof x === 'number' && typeof y === 'number' ? geo.toWgs84({ type: 'Point', coordinates: [x, y] }, reproject.crs).coordinates : [null, null];
        row.push(point[0], point[1]);
      }
      return result;
    }

    /**
     * What an import has to say, as lines: the zone of each column's times, and the values lost to a type the person chose with the
     * first few rows. The results of a file read in parts are given in order.
     * @param {any[]} parts results of materialize @returns {Array<{text: string, kind: 'info'|'warn'}>}
     */
    function notesOf(parts) {
      const lines = []; const zones = new Map(); const mixed = new Set(); const lost = new Map(); let before = 0;
      for (const p of parts) {
        for (const c of p.columns) if (c.zone) zones.set(c.name, c.zone);
        for (const name of p.mixed || []) mixed.add(name);
        for (const l of p.lost || []) {
          const e = lost.get(l.name) || { type: l.type, count: 0, first: [] }; lost.set(l.name, e);
          e.count += l.count; for (const [row, value] of l.first) if (e.first.length < 3) e.first.push([row + before, value]);
        }
        before += p.read === undefined ? p.rows.length : p.read;
      }
      for (const [column, zone] of zones) lines.push({ text: D.t(mixed.has(column) ? 'import.note.zone.mixed' : 'import.note.zone', { column, zone }), kind: 'info' });
      for (const [column, l] of lost) lines.push({ text: D.t('import.note.lost', { n: l.count, column, type: D.t('type.' + l.type), rows: l.first.map(([row, value]) => D.t('import.note.lost.row', { row, value })).join(', ') }), kind: 'warn' });
      return lines;
    }
    /** A dataset with what its import has to say (`importNotes`), on a copy: the dataset does not keep it. @param {any} meta @param {any[]} notes */
    const withNotes = (meta, notes) => (notes.length ? Object.assign({}, meta, { importNotes: notes }) : meta);

    return {
      notesOf,
      withNotes,
      ready,
      loadAhead,
      recognise: later('recognise'),
      preview: later('preview'),
      parse: later('parse'),
      run: later('run'),
      runText: later('runText'),
      runFiles: later('runFiles'),
      runPreset: later('runPreset'),
      previewText: later('previewText'),
      sortFiles: later('sortFiles'),
      zipKind: later('zipKind'),
      runSorted: later('runSorted'),
      /** @param {File} file @param {string} [forced] */
      importerFor: (file, forced) => loaded('importerFor').importerFor(file, forced),
      /** @param {File[]} files @param {string} [forced] */
      collectionFor: (files, forced) => loaded('collectionFor').collectionFor(files, forced),
      /** @param {File} file */
      recognisedAs: (file) => loaded('recognisedAs').recognisedAs(file),
      baseName, folderOf, materialize, materializeInTurns, intoDataset, typingAhead,
    };
  });
})();

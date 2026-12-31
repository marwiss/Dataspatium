// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lists (Söka): saved selections, that is a search text and facet filters on one dataset. A list runs again
 * against the current data, and its hits can become a new dataset. Stored in IndexedDB (`lists`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/lists', ['platform/storage/idb', 'data/datasets', 'analysis/search', 'analysis/querybuilder'], (idb, datasets, search, querybuilder) => {
    const listeners = new Set();
    const notify = (type, payload) => { for (const fn of Array.from(listeners)) { try { fn(type, payload); } catch (err) { console.error('[lists] listener failed', err); } } };
    /** @param {(type: string, payload: any) => void} fn */
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    const uid = () => 'list_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

    /** A place as it is kept: what is asked for and the area's name; null when it is not whole. @param {any} place */
    function placeOf(place) {
      const area = place && typeof place === 'object' ? areaOf(place) : null;
      if (!area) return null;
      return area.type === 'region' ? Object.assign(area, { name: String(place.name || place.code) }) : area;
    }
    const areaOf = (place) => { const form = D.require('ui/soka/place-form'); return form.complete(place) ? form.areaOf(place) : null; };
    /** The rows of a dataset at a place; none when it has no places. @param {string} id @param {any} place @returns {Promise<number[]>} */
    async function rowsAt(id, place) { return (await D.ensure(['maps'], () => D.require('data/spatial-search').rowsWithin(id, areaOf(place)))) || []; }
    /** What a question asks, in words; '' when its datasets are gone. @param {any} input */
    async function summaryOf(input) {
      try { return querybuilder.describe(input.spec, await querybuilder.metasFor(input.spec)); } catch (_err) { return typeof input.summary === 'string' ? input.summary : ''; }
    }

    async function list() { return idb.listLists(); }
    async function get(id) { return idb.getList(id); }

    /**
     * Save a list (new or updated).
     * A list is either a search (text and facet filters on one dataset, the default) or a query (kind 'query': a
     * visual query spec from analysis/querybuilder with its SQL; datasetId is the primary dataset).
     * A search can also be bound to a place (`place`, what ui/soka/place-form fills in): only the rows there are its hits.
     * @param {{id?: string, name: string, datasetId: string, kind?: 'search'|'query', text?: string, filters?: Array<{column: string, value: any, label?: string}>, place?: any, spec?: any, sql?: string, hits?: number|null, createdAt?: string}} input
     */
    async function save(input) {
      const meta = await datasets.get(input.datasetId);
      const now = new Date().toISOString();
      const rec = {
        id: input.id || uid(), name: String(input.name || '').trim() || D.t('soka.list.untitled'), datasetId: input.datasetId,
        datasetName: meta ? meta.name : '', datasetShort: meta ? meta.shortName || '' : '',
        kind: input.kind === 'query' || input.kind === 'rows' ? input.kind : 'search',
        rowids: input.kind === 'rows' ? (input.rowids || []).map(Number) : undefined,
        text: input.text || '', filters: (input.filters || []).map((f) => Object.assign({ column: f.column, value: f.value }, f.label ? { label: String(f.label) } : {})),
        place: placeOf(input.place) || undefined, summary: input.kind === 'query' ? await summaryOf(input) : undefined,
        spec: input.kind === 'query' ? JSON.parse(JSON.stringify(input.spec || null)) : undefined, sql: input.kind === 'query' ? String(input.sql || '') : undefined,
        hits: input.hits === undefined ? null : input.hits, lastRunAt: null,
        createdAt: input.createdAt || now, updatedAt: now,
      };
      await idb.putList(rec);
      notify('saved', rec);
      return rec;
    }

    async function remove(id) { await idb.deleteList(id); notify('deleted', { id }); }

    /**
     * How many rows a saved question finds, all that are kept and not only those shown, noted on it where it is still there.
     * @param {any} rec @param {number} hits
     */
    async function counted(rec, hits) {
      Object.assign(rec, { hits, lastRunAt: new Date().toISOString() });
      const kept = await get(rec.id);
      if (!kept) return;
      await idb.putList(Object.assign(kept, { hits, sql: rec.sql, lastRunAt: rec.lastRunAt }));
      notify('run', kept);
    }

    /** Run a list again: the current hits in its dataset (the stored hit count follows). */
    async function run(rec, options = {}) {
      if (rec.kind === 'query') {
        const out = await querybuilder.run(rec.spec, options);
        rec.sql = out.sql;
        await counted(rec, out.truncated ? await querybuilder.count(rec.spec) : out.values.length);
        return out;
      }
      const chosen = rec.kind === 'rows' ? { rowids: rec.rowids, facets: false } : rec.place ? { rowids: await rowsAt(rec.datasetId, rec.place) } : {};
      const res = await search.searchDataset(rec.datasetId, rec.text, rec.filters, Object.assign({}, options, chosen));
      if (rec.place) Object.assign(res, { within: chosen.rowids });
      rec.hits = res.count;
      rec.lastRunAt = new Date().toISOString();
      await idb.putList(rec);
      notify('run', rec);
      return res;
    }

    /** The datasets a list asks: its own, and for a query those it joins. @param {any} rec @returns {string[]} */
    function datasetsOf(rec) {
      const spec = rec.kind === 'query' && rec.spec ? rec.spec : null;
      return Array.from(new Set([rec.datasetId].concat(spec ? [spec.from && spec.from.datasetId].concat((spec.joins || []).map((j) => j.datasetId)) : []).filter(Boolean)));
    }
    /** A list as a file of a backup or a package. @param {any} rec */
    function exportJson(rec) { return JSON.stringify(Object.assign({ app: 'Dataspatium' }, rec, { format: 'dataspatium-list', version: D.version }), null, 2); }
    /** A list from such a file; its id is kept when it is free. @param {string} text */
    async function importJson(text) {
      let obj; try { obj = JSON.parse(String(text)); } catch (_err) { throw new Error(D.t('err.invalid.json')); }
      if (!obj || obj.format !== 'dataspatium-list' || typeof obj.datasetId !== 'string') throw new Error(D.t('lists.err.file'));
      const free = typeof obj.id === 'string' && /^list_[a-z0-9]+$/i.test(obj.id) && !(await idb.getList(obj.id));
      return save({ id: free ? obj.id : undefined, name: obj.name, datasetId: obj.datasetId, kind: obj.kind, text: String(obj.text || ''), rowids: Array.isArray(obj.rowids) ? obj.rowids : [],
        filters: Array.isArray(obj.filters) ? obj.filters : [], place: obj.place, spec: obj.spec, summary: obj.summary, sql: obj.sql, hits: typeof obj.hits === 'number' ? obj.hits : null, createdAt: obj.createdAt });
    }

    /** The hits as a new dataset (same columns and types as the source). */
    async function toDataset(rec, name) {
      if (rec.kind === 'query') { const made = await querybuilder.toDataset(rec.spec, name || rec.name); await counted(rec, made.rowCount || 0); return made; }
      if (rec.kind === 'rows') return datasets.createFromQuery(rec.datasetId, `select * from data where rowid in (${rec.rowids.join(',')})`, { name: name || rec.name, source: { list: { id: rec.id, name: rec.name } } });
      const cols = await datasets.columns(rec.datasetId);
      const meta = await datasets.get(rec.datasetId);
      const kinds = D.require('data/kinds');
      const { sql, params } = search.hitsSql(cols, rec.text, rec.filters, kinds.shown(meta) ? kinds.of(meta).sideSearch || null : null);
      const within = rec.place ? ` and rowid in (${(await rowsAt(rec.datasetId, rec.place)).join(',')})` : '';
      return datasets.createFromQuery(rec.datasetId, sql + within, { name: name || rec.name, params, source: { list: Object.assign({ id: rec.id, name: rec.name, text: rec.text, filters: rec.filters }, rec.place ? { place: rec.place } : {}) } });
    }

    /**
     * The condition a list puts on its dataset's rows, or null for a query, which stands on its own.
     * @param {any} rec @param {any[]} columns @returns {{sql: string, params: any[]}|null}
     */
    function whereOf(rec, columns, side = null) {
      if (rec.kind === 'query') return null;
      if (rec.kind === 'rows') return { sql: `rowid in (${(rec.rowids || []).join(',')})`, params: [] };
      return search.where(columns, rec.text, rec.filters || [], side);
    }

    /** The same with the list's place looked up, which takes a reading of the rows. @param {any} rec @param {any[]} columns @param {any} [side] */
    async function conditionOf(rec, columns, side = null) {
      const where = whereOf(rec, columns, side);
      if (!where || !rec.place) return where;
      return { sql: `(${where.sql}) and rowid in (${(await rowsAt(rec.datasetId, rec.place)).join(',')})`, params: where.params };
    }

    /** Readable summary of what a list selects. */
    function describe(rec) {
      if (rec.kind === 'rows') return D.t('selection.list.describe', { n: (rec.rowids || []).length });
      if (rec.kind === 'query') return rec.summary || String(rec.sql || '').replace(/\s+/g, ' ').trim().slice(0, 160);
      const parts = [];
      if (rec.text) parts.push('"' + rec.text + '"');
      for (const f of rec.filters || []) parts.push(`${f.column} = ${f.value === null || f.value === undefined ? D.t('common.missing') : f.label || f.value}`);
      if (rec.place) parts.push(D.require('ui/soka/place-form').describe(rec.place));
      return parts.join(' · ');
    }

    return { list, get, save, remove, run, counted, toDataset, describe, whereOf, conditionOf, placeOf, datasetsOf, exportJson, importJson, subscribe };
  });
})();

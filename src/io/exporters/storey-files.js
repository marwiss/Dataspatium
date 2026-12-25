// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model as an IFC file per storey, in one ZIP (P-961): each file is that storey's elements and rooms with everything about them, as the
 * selection is written as a file of its own (data/ifc-step.part, P-482), so ids and GlobalIds are the model's. A storey is told by its
 * record, not its name, so that two buildings may both have a Plan 1. Elements on no storey get a file of their own, and a storey
 * without elements none.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('io/exporters/storey-files', ['data/datasets', 'data/model', 'data/ifc-step', 'platform/files', 'platform/storage/zip'], (datasets, model, ifcStep, files, zip) => {
    const WHAT = { classes: ['IFCBUILDING', 'IFCBUILDINGSTOREY', 'IFCSPACE', 'IFCRELAGGREGATES', 'IFCRELCONTAINEDINSPATIALSTRUCTURE', 'IFCRELNESTS', 'IFCRELVOIDSELEMENT', 'IFCRELFILLSELEMENT'] };
    /** @typedef {{id: number, name: string, building: string, elevation: number|null, ids: number[]}} Part a storey, or with id 0 what is on none; ids: the elements and rooms directly on it */
    /**
     * The storeys of a file from the lowest up, each with what is on it. Pure. @param {any} got data/step-pick's answer @returns {Part[]}
     */
    function storeysOf(got) {
      const refs = D.require('data/step-pick').refsOf; const cls = new Map(); const rec = new Map(); const under = new Map(); const holds = new Map();
      for (const [id, c, a] of got.records) { cls.set(id, c); rec.set(id, a); }
      const put = (map, k, list) => map.set(k, (map.get(k) || []).concat(list));
      for (const [, c, a] of got.records) { if (c === 'IFCRELAGGREGATES') put(under, refs(a[4])[0], refs(a[5])); else if (c === 'IFCRELCONTAINEDINSPATIALSTRUCTURE') put(holds, refs(a[5])[0], refs(a[4])); }
      const home = new Map(); const buildings = got.records.filter((r) => r[1] === 'IFCBUILDING');
      for (const [id, , a] of buildings) for (const s of under.get(id) || []) home.set(s, typeof a[2] === 'string' ? a[2] : '');
      return got.records.filter((r) => r[1] === 'IFCBUILDINGSTOREY').map(([id, , a]) => {
        const ids = new Set(); const seen = new Set();
        /** What lies in a place: its contents, and its rooms with theirs. */
        const into = (place) => { if (seen.has(place)) return; seen.add(place); for (const x of holds.get(place) || []) ids.add(x); for (const x of under.get(place) || []) if (cls.get(x) === 'IFCSPACE') { ids.add(x); into(x); } };
        into(id);
        return { id, name: typeof a[2] === 'string' ? a[2] : '', building: buildings.length > 1 ? home.get(id) || '' : '', elevation: typeof a[9] === 'number' ? a[9] : null, ids: Array.from(ids) };
      }).sort((a, b) => a.building.localeCompare(b.building) || (a.elevation === null ? Infinity : a.elevation) - (b.elevation === null ? Infinity : b.elevation) || a.id - b.id);
    }
    /** The elements that come with none of the storeys: not on one, in a whole on one or in an opening there. Pure. @param {any} got @param {Part[]} parts @param {number[]} all the model's building elements */
    function restOf(got, parts, all) {
      const refs = D.require('data/step-pick').refsOf; const next = new Map(); const seen = new Set(); const queue = parts.flatMap((p) => p.ids);
      for (const [, c, a] of got.records) if (/^IFCREL(AGGREGATES|NESTS|VOIDSELEMENT|FILLSELEMENT)$/.test(c)) for (const x of refs(a[4])) next.set(x, (next.get(x) || []).concat(refs(a[5])));
      while (queue.length) { const x = /** @type {number} */ (queue.pop()); if (seen.has(x)) continue; seen.add(x); queue.push(...(next.get(x) || [])); }
      return all.filter((x) => !seen.has(x));
    }
    /** The files the export would write, and the storeys that get none. @param {string} id @returns {Promise<{parts: Part[], empty: Part[], bytes: Uint8Array}>} */
    async function plan(id) {
      const file = await model.original(id); if (!file) throw new Error(D.t('model.err.nofile'));
      const got = await D.ensure(['ai'], () => D.require('data/step-pick').pick(file.bytes, WHAT)); const all = storeysOf(got);
      const r = await (await datasets.ensureOpen(id)).engine.exec("select id from data where kategori = 'byggdel'"); const loose = restOf(got, all, r[0] ? r[0].values.map((x) => Number(x[0])) : []);
      const parts = all.filter((x) => x.ids.length); if (loose.length) parts.push({ id: 0, name: '', building: '', elevation: null, ids: loose });
      return { parts, empty: all.filter((x) => !x.ids.length), bytes: file.bytes };
    }
    /** What a part is called. @param {Part} p */
    const nameOf = (p) => (p.id ? [p.building, p.name || D.t('export.storeys.unnamed')].filter(Boolean).join(' ') : D.t('export.storeys.none'));
    /** The files' names, numbered from the lowest storey up so that they lie in order and no two are alike. @param {Part[]} parts */
    const fileNames = (parts) => parts.map((p, i) => files.safeName(`${String(i + 1).padStart(2, '0')} ${nameOf(p)}`, 'ifc'));
    /**
     * The ZIP with a file per storey, or only those not left out; each keeps the number it has among them all.
     * @param {string} id @param {{leave?: number[]}} [o] leave: the storeys (0 what is on none) that get no file @returns {Promise<Blob>}
     */
    async function make(id, o = {}) {
      const all = await plan(id); const { bytes } = all; if (!all.parts.length) throw new Error(D.t('export.storeys.empty'));
      const leave = o.leave || []; const parts = all.parts.filter((p) => !leave.includes(p.id)); if (!parts.length) throw new Error(D.t('export.storeys.leftall'));
      const every = fileNames(all.parts); const names = parts.map((p) => every[all.parts.indexOf(p)]); /** @type {Record<string, Blob>} */ const out = {};
      for (let i = 0; i < parts.length; i++) { const got = await ifcStep.part(bytes, parts[i].ids); if (got.bytes) out[names[i]] = await D.require('platform/turns').blob(got.bytes); }
      return zip.createZip(out);
    }
    return { storeysOf, restOf, plan, nameOf, fileNames, make };
  });
})();

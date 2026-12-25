// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a side of the clash check holds beside its class (P-953): only what stands on a storey, belongs to a system (IfcSystem and its
 * kinds) or has a property, with any value, with one of its values or without it. The conditions of a side must all hold. A property
 * is read as the element has it, its own value before its type's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/clash-sides', ['data/datasets'], (datasets) => {
    /** A property's value when the element is to lack it. */
    const NONE = ':none';
    /** The most values of a property that are offered. */
    const MOST = 300;
    const PARTS = ['storey', 'system', 'property', 'value'];
    /** Each model's properties, read once per content. @type {Map<string, {marker: any, list: any[][]}>} */ const read = new Map();
    const rowsOf = (res) => (res[0] ? res[0].values : []);

    /** A side's conditions with only what is said, or null. @param {any} only @returns {{storey?: string, system?: string, property?: string, value?: string}|null} */
    function clean(only) {
      const out = /** @type {any} */ ({});
      for (const k of PARTS) { const v = only && typeof only[k] === 'string' ? only[k] : ''; if (v && (k !== 'value' || out.property)) out[k] = v; }
      return Object.keys(out).length ? out : null;
    }
    /** The conditions as one text, the same for the same conditions. @param {any} only */
    const textOf = (only) => { const c = /** @type {any} */ (clean(only)); return c ? JSON.stringify(PARTS.map((k) => c[k] || '')) : ''; };
    /** A property as the list has it. @param {string} set @param {string} name */
    const keyOf = (set, name) => JSON.stringify([set, name]);

    /** The elements of a list that meet a side's conditions. @param {string} datasetId @param {number[]} ids @param {any} only @returns {Promise<number[]>} */
    async function keep(datasetId, ids, only) {
      const c = clean(only); if (!c || !ids.length) return ids;
      const { engine, meta } = await datasets.ensureOpen(datasetId);
      const sieves = [];
      const sieve = async (sql, params) => new Set(rowsOf(await engine.exec(sql, params)).map((r) => Number(r[0])));
      if (c.storey) { const s = await sieve('select id from data where vaning = ?', [c.storey]); sieves.push((id) => s.has(id)); }
      if (c.system) { await D.require('data/model').whole(meta); const s = new Set(((meta.model && meta.model.groups) || []).filter((g) => g.kind === 'system' && g.name === c.system).flatMap((g) => g.ids.map(Number))); sieves.push((id) => s.has(id)); }
      if (c.property) {
        const [set, name] = JSON.parse(c.property); const any = !c.value || c.value === NONE;
        const s = await sieve(`select id from (select id, varde, row_number() over (partition by id order by coalesce(kalla, '') = 'typ') n from _properties
          where coalesce(uppsattning, '') = ? and namn = ? and varde is not null and varde <> '') where n = 1${any ? '' : ' and varde = ?'}`, any ? [set, name] : [set, name, c.value]);
        sieves.push(c.value === NONE ? (id) => !s.has(id) : (id) => s.has(id));
      }
      return ids.filter((id) => sieves.every((f) => f(id)));
    }

    /**
     * What the conditions can be chosen among in some models together: the storeys from the lowest up as the first model has them, the
     * systems, the properties by set, and the values of the property chosen.
     * @param {string[]} ids @param {string} [property] keyOf's
     * @returns {Promise<{storeys: string[], systems: string[], properties: Array<{key: string, set: string, name: string}>, values: string[]}>}
     */
    async function choices(ids, property = '') {
      const storeys = new Set(); const systems = new Set(); const properties = new Map(); const values = new Set();
      for (const id of ids) {
        const { engine, meta } = await datasets.ensureOpen(id); await D.require('data/model').whole(meta); const facts = meta.model || {};
        const used = new Set(rowsOf(await engine.exec("select distinct vaning from data where kategori = 'byggdel' and vaning <> ''")).map((r) => String(r[0])));
        for (const s of facts.storeys || []) if (used.has(String(s.name))) storeys.add(String(s.name));
        for (const s of used) storeys.add(s);
        for (const g of facts.groups || []) if (g.kind === 'system') systems.add(g.name);
        const marker = JSON.stringify(datasets.contentMarker(id) ?? null); let kept = read.get(id);
        if (!kept || kept.marker !== marker) { kept = { marker, list: rowsOf(await engine.exec("select distinct coalesce(uppsattning, ''), namn from _properties where varde <> '' and namn <> ''")) }; if (read.size > 20) read.clear(); read.set(id, kept); }
        for (const [set, name] of kept.list) properties.set(keyOf(String(set), String(name)), { key: keyOf(String(set), String(name)), set: String(set), name: String(name) });
        if (property) for (const [v] of rowsOf(await engine.exec(`select distinct varde from _properties where coalesce(uppsattning, '') = ? and namn = ? and varde <> '' limit ${MOST}`, JSON.parse(property)))) values.add(String(v));
      }
      const by = (a, b) => a.localeCompare(b, undefined, { numeric: true });
      return { storeys: Array.from(storeys), systems: Array.from(systems).sort(by), properties: Array.from(properties.values()).sort((a, b) => by(a.set, b.set) || by(a.name, b.name)), values: Array.from(values).sort(by).slice(0, MOST) };
    }
    return { NONE, clean, textOf, keyOf, keep, choices };
  });
})();

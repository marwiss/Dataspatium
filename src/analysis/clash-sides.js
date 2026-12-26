// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a side of the clash check holds beside its class (P-953): only what stands on a storey, belongs to a system (IfcSystem and its
 * kinds) or has a property, with any value, with one of its values or without it. The conditions of a side must all hold. A property
 * is read as the element has it, its own value before its type's. A command says what the value is (`as`: text, number or boolean), so
 * that IFC's .T. is not the text "true" and 90 is not the text "90" (P-2918); the view offers the values as they are written.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/clash-sides', ['data/datasets'], (datasets) => {
    /** A property's value when the element is to lack it. */
    const NONE = ':none';
    /** The most values of a property that are offered. */
    const MOST = 300;
    const PARTS = ['storey', 'system', 'property', 'value', 'as'];
    /** Each model's properties, read once per content. @type {Map<string, {marker: any, list: any[][]}>} */ const read = new Map();
    const rowsOf = (res) => (res[0] ? res[0].values : []);

    /** A side's conditions with only what is said, or null. @param {any} only @returns {{storey?: string, system?: string, property?: string, value?: string, as?: string}|null} */
    function clean(only) {
      const out = /** @type {any} */ ({});
      for (const k of PARTS) { const v = only && typeof only[k] === 'string' ? only[k] : ''; if (v && (k !== 'value' || out.property) && (k !== 'as' || out.value)) out[k] = v; }
      return Object.keys(out).length ? out : null;
    }
    /** The conditions as one text, the same for the same conditions. @param {any} only */
    const textOf = (only) => { const c = /** @type {any} */ (clean(only)); return c ? JSON.stringify(PARTS.filter((k) => k !== 'as' || c.as).map((k) => c[k] || '')) : ''; };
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
        const [set, name] = JSON.parse(c.property); const none = c.value === NONE && !c.as; const any = !c.value || none;
        if (c.as) { const s = await valued(engine, set, name, c.value, c.as); return ids.filter((id) => s.has(id) && sieves.every((f) => f(id))); }
        const s = await sieve(`select id from (select id, varde, row_number() over (partition by id order by coalesce(kalla, '') = 'typ') n from _properties
          where coalesce(uppsattning, '') = ? and namn = ? and varde is not null and varde <> '') where n = 1${any ? '' : ' and varde = ?'}`, any ? [set, name] : [set, name, c.value]);
        sieves.push(none ? (id) => !s.has(id) : (id) => s.has(id));
      }
      return ids.filter((id) => sieves.every((f) => f(id)));
    }

    /**
     * The elements whose property has a value of a kind: a text to the letter, a number as the file writes it, in its unit, or a boolean.
     * @param {any} engine @param {string} set @param {string} name @param {string} value @param {string} as text, number or boolean @returns {Promise<Set<number>>}
     */
    async function valued(engine, set, name, value, as) {
      const rows = rowsOf(await engine.exec(`select id, varde, tal, kalla from (select id, varde, tal, coalesce(kalla, '') kalla, row_number() over (partition by id order by coalesce(kalla, '') = 'typ') n from _properties
        where coalesce(uppsattning, '') = ? and namn = ? and varde is not null and varde <> '') where n = 1`, [set, name]));
      if (as === 'number') return new Set(rows.filter((r) => r[2] !== null && Number(r[2]) === Number(value)).map((r) => Number(r[0])));
      const hit = rows.filter((r) => r[2] === null && r[1] === value);
      // The table writes .T. as "true", as it does the text: which of them it is, only the file says.
      const written = hit.length && /^(true|false)$/.test(value) ? await writtenAsText(engine, set, name, value) : null;
      return new Set(hit.filter((r) => !written || written(Number(r[0]), r[3] === 'typ') === (as === 'text')).map((r) => Number(r[0])));
    }
    /**
     * Whether an element's (or its type's) "true" or "false" is a text in the file and no boolean. Null when the model keeps no IFC file's lines.
     * @param {any} engine @param {string} set @param {string} name @param {string} value @returns {Promise<((id: number, byType: boolean) => boolean)|null>}
     */
    async function writtenAsText(engine, set, name, value) {
      const { split, list, ref, plain } = D.require('data/step-file').kit(); const of = (where, params = []) => engine.exec(`select id, attribut from _entities where ${where}`, params).then(rowsOf);
      if (!(await of("upper(typ) = 'IFCPROPERTYSINGLEVALUE' limit 1")).length) return null;
      const texts = new Set((await of("upper(typ) = 'IFCPROPERTYSINGLEVALUE' and attribut like ?", [`%'${value}'%`])).filter((r) => { const a = split(String(r[1])); return plain(a[0]) === name && plain(a[2]) === value && a[2].includes("'"); }).map((r) => Number(r[0])));
      if (!texts.size) return () => false;
      const sets = new Set((await of("upper(typ) = 'IFCPROPERTYSET'")).filter((r) => { const a = split(String(r[1])); return plain(a[2]) === set && list(a[4]).some((x) => texts.has(ref(x))); }).map((r) => Number(r[0])));
      const own = new Set(); const byType = new Set(); const types = new Set();
      for (const [, line] of await of("upper(typ) = 'IFCRELDEFINESBYPROPERTIES'")) { const a = split(String(line)); if ((a[5].match(/\d+/g) || []).some((x) => sets.has(Number(x)))) for (const x of list(a[4])) own.add(ref(x)); }
      for (const [id, line] of await of("(upper(typ) like 'IFC%TYPE' or upper(typ) like 'IFC%STYLE') and upper(typ) <> 'IFCRELDEFINESBYTYPE'")) if (list(split(String(line))[5]).some((x) => sets.has(ref(x)))) types.add(Number(id));
      if (types.size) for (const [, line] of await of("upper(typ) = 'IFCRELDEFINESBYTYPE'")) { const a = split(String(line)); if (types.has(ref(a[5]))) for (const x of list(a[4])) byType.add(ref(x)); }
      return (id, typed) => (typed ? byType : own).has(id);
    }

    /**
     * The first condition that names what the model does not have, and what it has instead, or null.
     * @param {string} datasetId @param {any} only @returns {Promise<{part: 'storey'|'system'|'set'|'property', name: string, have: string[]}|null>}
     */
    async function unknown(datasetId, only) {
      const c = clean(only); if (!c) return null;
      const { engine, meta } = await datasets.ensureOpen(datasetId); await D.require('data/model').whole(meta); const facts = meta.model || {};
      const lack = (part, name, have) => { const all = Array.from(new Set(have.map(String).filter(Boolean))); return all.includes(name) ? null : { part, name, have: all }; };
      const column = async (sql, params) => rowsOf(await engine.exec(sql, params)).map((r) => r[0]);
      if (c.storey) { const no = lack('storey', c.storey, (facts.storeys || []).map((s) => s.name || '').concat(await column("select distinct vaning from data where vaning <> ''"))); if (no) return no; }
      if (c.system) { const no = lack('system', c.system, (facts.groups || []).filter((g) => g.kind === 'system').map((g) => g.name)); if (no) return no; }
      if (!c.property) return null;
      const [set, name] = JSON.parse(c.property);
      return lack('set', set, await column("select distinct uppsattning from _properties where uppsattning <> '' order by 1")) || lack('property', name, await column("select distinct namn from _properties where uppsattning = ? and namn <> '' order by 1", [set]));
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
    return { NONE, clean, textOf, keyOf, keep, unknown, choices };
  });
})();

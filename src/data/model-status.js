// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The elements' status as colours in the model (PLAN 28.9, T5 and fas 7; B-106 C4): IFC keeps an element's status in `Status` of its
 * common property set (Pset_WallCommon, Pset_DoorCommon …): NEW, EXISTING, DEMOLISH or TEMPORARY, or another value the project uses
 * (production status such as mounted, when a project writes it there). `of` reads the values from the model's property table and
 * gives one colour group per value, with the theme's colours by what the value means (new is the ok colour, demolish the error
 * colour, temporary the warning colour, existing the first of the palette, other values the palette in turn), and a legend with
 * the count per value. Elements without a status keep their own colour. Nothing in the model changes.
 *
 * *Färg efter* in the model view's head (G8, That Open's lenses) colours by the status, or by a column of the element table
 * (`byColumn`: class, storey, material or classification), the most common values in the palette in turn and the rest together in
 * its last colour, with the same kind of legend; or by any property or quantity the person picks (`byProperty`, P-916), where the
 * elements without a value are a colour and a row of their own; many different numbers are coloured in intervals, light to dark (P-977).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-status', ['data/datasets', 'viz/theme'], (datasets, theme) => {
    /** IFC's enumeration of the common Status, in the order the legend shows it. */
    const KNOWN = ['NEW', 'EXISTING', 'DEMOLISH', 'TEMPORARY'];
    /**
     * Colour groups and a legend from (element id, status) pairs.
     * @param {Array<[number, string]>} pairs @returns {{groups: Array<{status: string, color: string, ids: number[]}>, legend: Array<{status: string, color: string, n: number}>}}
     */
    function groupsOf(pairs) {
      const tk = theme.tokens();
      const byStatus = new Map();
      for (const [id, raw] of pairs) {
        const status = String(raw || '').trim().replace(/^\.|\.$/g, '').toUpperCase();
        if (!status || !Number.isFinite(Number(id))) continue;
        if (!byStatus.has(status)) byStatus.set(status, new Set());
        byStatus.get(status).add(Number(id));
      }
      const order = Array.from(byStatus.keys()).sort((a, b) => (KNOWN.indexOf(a) + 1 || 99) - (KNOWN.indexOf(b) + 1 || 99) || a.localeCompare(b));
      const fixed = { NEW: tk.ok, EXISTING: tk.palette[0], DEMOLISH: tk.error, TEMPORARY: tk.warn };
      let next = 1;
      const groups = order.map((status) => ({ status, color: fixed[status] || tk.palette[next++ % tk.palette.length], ids: Array.from(byStatus.get(status)) }));
      return { groups, legend: groups.map((g) => ({ status: g.status, color: g.color, n: g.ids.length })) };
    }
    /**
     * The status of a model's elements as colour groups: `Status` in a common property set (Pset_…Common); an element's own
     * before its type's (P-2484), and the first of several. @param {string} id the model dataset
     */
    async function of(id) {
      const engine = (await datasets.ensureOpen(id)).engine;
      const r = await engine.exec("select id, varde from (select id, varde, row_number() over (partition by id order by coalesce(kalla, '') = 'typ', varde) n from _properties where namn = 'Status' and uppsattning like 'Pset\\_%Common' escape '\\' and varde is not null and varde <> '') where n = 1 order by id");
      return groupsOf(r[0] ? r[0].values : []);
    }
    /** The columns of the element table that *Färg efter* colours by, by the choice's name. */
    const COLUMNS = { class: 'typ', storey: 'vaning', material: 'material', classification: 'klassificering' };
    /**
     * Colour groups by a column's values from (element id, value) pairs: the most common values (as many as the palette has colours
     * but one) each a colour of the palette in turn, the rest together in the palette's last colour as `other: true`; elements
     * without a value keep their own colour. @param {Array<[number, any]>} pairs
     * @returns {{groups: Array<{value: string, color: string, ids: number[], other?: boolean, each?: number[][]}>, legend: Array<{value: string, color: string, n: number, other?: boolean}>}}
     */
    function groupsByValue(pairs) {
      const tk = theme.tokens();
      const byValue = new Map();
      for (const [id, raw] of pairs) {
        const value = String(raw === null || raw === undefined ? '' : raw).trim();
        if (!value || !Number.isFinite(Number(id))) continue;
        if (!byValue.has(value)) byValue.set(value, new Set());
        byValue.get(value).add(Number(id));
      }
      const order = Array.from(byValue.keys()).sort((a, b) => byValue.get(b).size - byValue.get(a).size || a.localeCompare(b, 'sv'));
      const room = Math.max(1, tk.palette.length - 1);
      const kept = order.length > tk.palette.length ? order.slice(0, room) : order;
      /** @type {Array<{value: string, color: string, ids: number[], other?: boolean, each?: number[][]}>} `each` the elements of each value of the rest */
      const groups = kept.map((value, i) => ({ value, color: tk.palette[i % tk.palette.length], ids: Array.from(byValue.get(value)) }));
      const rest = order.slice(kept.length);
      if (rest.length) groups.push({ value: String(rest.length), color: tk.palette[tk.palette.length - 1], ids: rest.flatMap((v) => Array.from(byValue.get(v))), other: true, each: rest.map((v) => Array.from(byValue.get(v))) });
      return { groups, legend: groups.map((g) => Object.assign({ value: g.value, color: g.color, n: g.ids.length }, g.other ? { other: true } : {})) };
    }
    /** So many different numbers have a colour each before they are put in intervals, and so many intervals there are at most. */
    const EACH = 8; const INTERVALS = 6;
    /**
     * Numbers in intervals of round limits, from the lightest colour to the darkest (P-977): equal steps, or, when almost all would land in
     * one, limits with about as many elements in each. An interval has its upper limit but not its lower, the first both; one without
     * elements is left out. @param {Array<[number, any]>} pairs
     * @returns {{groups: any[], legend: any[]}|null} null when a value is no number, or they are few enough for a colour each
     */
    function byNumber(pairs) {
      const got = pairs.filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '').map(([id, v]) => /** @type {[number, number]} */ ([Number(id), Number(v)]));
      if (got.some(([, v]) => !Number.isFinite(v)) || new Set(got.map(([, v]) => v)).size <= EACH) return null;
      const values = got.map(([, v]) => v).sort((a, b) => a - b); const low = values[0]; const high = values[values.length - 1];
      const ten = 10 ** Math.floor(Math.log10((high - low) / INTERVALS)); const steps = (x) => Math.ceil(high / x - 1e-9) - Math.floor(low / x + 1e-9);
      const step = [1, 2, 2.5, 5, 10, 20].map((x) => x * ten).find((x) => steps(x) <= INTERVALS) || 50 * ten; const from = Math.floor(low / step + 1e-9);
      let limits = Array.from({ length: Math.max(1, steps(step)) + 1 }, (_x, i) => Number(((from + i) * step).toPrecision(12)));
      const place = (v) => { let i = 1; while (i < limits.length - 1 && v > limits[i]) i++; return i - 1; };
      const crowd = limits.map(() => 0); for (const v of values) crowd[place(v)]++;
      if (Math.max(...crowd) > 0.8 * values.length) { const even = Array.from(new Set(Array.from({ length: INTERVALS + 1 }, (_x, i) => values[Math.round(i * (values.length - 1) / INTERVALS)]))); if (even.length > 2) limits = even; }
      const tk = theme.tokens(); const n = limits.length - 1; const format = (v) => D.require('ui/i18n').formatNumber(v, { maximumFractionDigits: 3 });
      const groups = Array.from({ length: n }, (_x, i) => ({ value: `${format(limits[i])}\u2013${format(limits[i + 1])}`, color: theme.interpolateHex(tk.sequential[0], tk.sequential[1], n > 1 ? 0.15 + 0.85 * i / (n - 1) : 1), ids: /** @type {number[]} */ ([]) }));
      for (const [id, v] of got) groups[place(v)].ids.push(id);
      const kept = groups.filter((g) => g.ids.length); return { groups: kept, legend: kept.map((g) => ({ value: g.value, color: g.color, n: g.ids.length })) };
    }
    /** The values of a column of a model's element table (COLUMNS), by element. @param {string} id @param {'class'|'storey'|'material'|'classification'} by @returns {Promise<Array<[number, any]>>} */
    async function columnOf(id, by) {
      const column = COLUMNS[by];
      if (!column) throw new Error('unknown colour mode ' + by);
      const r = await (await datasets.ensureOpen(id)).engine.exec(`select id, ${column} from data where ${column} is not null and ${column} <> ''`);
      return r[0] ? r[0].values : [];
    }
    /** A model's elements as colour groups by a column of its element table (COLUMNS). @param {string} id the model dataset @param {'class'|'storey'|'material'|'classification'} by */
    const byColumn = async (id, by) => groupsByValue(await columnOf(id, by));
    /** A property as the choice's name: `property:<set>|<name>`, kept so in saved views and links. @param {string} set @param {string} name */
    const propertyKey = (set, name) => `property:${set}|${name}`;
    /** @param {string} by @returns {{set: string, name: string}|null} */
    function propertyOf(by) { const m = /^property:([^|]*)\|(.+)$/s.exec(String(by || '')); return m ? { set: m[1], name: m[2] } : null; }
    /** The properties and quantities the elements of a model have, by set, with how many elements have each. @param {string} id @returns {Promise<Array<{set: string, name: string, n: number}>>} */
    async function propertiesOf(id) {
      const { engine } = await datasets.ensureOpen(id);
      const one = (table) => `select coalesce(uppsattning, ''), namn, count(distinct id) from ${table} where varde is not null and varde <> '' and namn <> '' and id in (select id from data) group by 1, 2`;
      const r = await engine.exec(`${one('_properties')} union all ${one('_quantities')} order by 1, 2`);
      return (r[0] ? r[0].values : []).map((x) => ({ set: String(x[0]), name: String(x[1]), n: Number(x[2]) }));
    }
    /** What the elements of a model say of a property or quantity, an element's own before its type's. @param {string} id @param {{set: string, name: string}} property @returns {Promise<Array<[number, any]>>} */
    async function valuesOf(id, property) {
      const { engine } = await datasets.ensureOpen(id); const q = (v) => `'${String(v).replace(/'/g, "''")}'`; const where = `coalesce(uppsattning, '') = ${q(property.set)} and namn = ${q(property.name)} and varde is not null and varde <> '' and id in (select id from data)`;
      const r = await engine.exec(`select id, varde from _properties where ${where} order by coalesce(kalla, '') = 'typ'`); let rows = r[0] ? r[0].values : [];
      if (!rows.length) { const m = await engine.exec(`select id, varde from _quantities where ${where}`); rows = (m[0] ? m[0].values : []).map((x) => [x[0], Math.round(Number(x[1]) * 1000) / 1000]); }
      const own = new Map(); for (const [el, v] of rows) if (!own.has(Number(el))) own.set(Number(el), v);
      return Array.from(own);
    }
    /**
     * Colour groups of values said (valuesOf, of one model or of several drawn together): many numbers in intervals, else as groupsByValue has
     * them, and the elements without one as a group and a row of their own, `missing: true`. @param {Array<[number, any]>} pairs @param {number[]} all the elements the view has
     */
    function groupsOfValues(pairs, all) {
      const out = /** @type {{groups: any[], legend: any[]}} */ (byNumber(pairs) || groupsByValue(pairs)); if (!pairs.length) return out;
      const own = new Set(pairs.map((x) => Number(x[0]))); return withMissing(out, all.filter((x) => !own.has(x)));
    }
    /** The colour groups with those without a value as a group and a row of their own. @param {{groups: any[], legend: any[]}} out @param {number[]} without */
    function withMissing(out, without) {
      if (without.length) { const color = theme.tokens().muted; out.groups.push({ value: '', color, ids: without, missing: true }); out.legend.push({ value: '', color, n: without.length, missing: true }); }
      return out;
    }
    /** The systems read last, by model and version: the colours are laid anew each time the model is drawn. @type {Map<string, Promise<any>>} */
    const systemsRead = new Map();
    /**
     * Which system each element of a model is in (P-1607), read from its file as Struktur's tree is (data/model-structure systemsIn, where a
     * part of a whole has the whole's); and the pipes, ducts and devices in none with a name. Without a file, by the facts' groups. @param {string} id the model dataset
     * @returns {Promise<{pairs: Array<[number, string]>, without: number[]}>}
     */
    async function systemsOf(id) {
      const meta = await datasets.get(id); const key = id + ':' + ((meta && meta.updatedAt) || '') + datasets.waits(id);
      if (!systemsRead.has(key)) { if (systemsRead.size > 7) systemsRead.clear(); const got = readSystems(id, meta); systemsRead.set(key, got); got.catch(() => systemsRead.delete(key)); }
      return systemsRead.get(key);
    }
    /** @param {string} id @param {any} meta */
    async function readSystems(id, meta) {
      const file = await D.require('data/model').original(id); const { isFlow } = D.require('data/run-line');
      if (file && file.bytes) {
        const read = await D.require('data/ifc-step').structures(file.bytes); const { of } = D.require('data/model-structure').systemsIn(read); const nameOf = (/** @type {any} */ el) => (of.has(el) && String(read.nodes[of.get(el)].n || '').trim()) || '';
        const out = { pairs: /** @type {Array<[number, string]>} */ ([]), without: /** @type {number[]} */ ([]) };
        for (const [k, n] of Object.entries(read.nodes)) { if (!n.x) continue; const el = Number(k); const name = nameOf(el); if (name) out.pairs.push([el, name]); else if (isFlow(n.c)) out.without.push(el); }
        return out;
      }
      const of = new Map(); const systems = ((meta && meta.model && meta.model.groups) || []).filter((/** @type {any} */ g) => g.kind === 'system');
      for (const g of systems.sort((/** @type {any} */ a, /** @type {any} */ b) => (a.direct || a.ids.length) - (b.direct || b.ids.length) || a.name.localeCompare(b.name))) for (const el of g.ids) if (!of.has(Number(el))) of.set(Number(el), g.name);
      return { pairs: Array.from(of), without: [] };
    }
    /** Colour groups by system of the models drawn, each with the way its ids are written in the view. @param {Array<{id: string, idOf: (el: number) => number}>} files */
    async function bySystem(files) {
      const read = await Promise.all(files.map(async (f) => { const x = await systemsOf(f.id); return { pairs: x.pairs.map(([el, name]) => /** @type {[number, string]} */ ([f.idOf(el), name])), without: x.without.map(f.idOf) }; }));
      return withMissing(/** @type {any} */ (groupsByValue(read.flatMap((x) => x.pairs))), read.flatMap((x) => x.without));
    }
    /** Whether a model has systems to colour by. @param {any} meta */
    const hasSystems = (meta) => !!(meta && meta.model && (meta.model.groups || []).some((/** @type {any} */ g) => g.kind === 'system'));
    /**
     * Colour groups by a property of the person's choice (P-916) of one model. @param {string} id @param {{set: string, name: string}} property
     * @param {number[]|null} [shown] the elements the view has, those without a value being told among them; all in the table when left out
     */
    async function byProperty(id, property, shown = null) {
      const pairs = await valuesOf(id, property);
      return groupsOfValues(pairs, shown || (((await (await datasets.ensureOpen(id)).engine.exec('select id from data'))[0] || { values: [] }).values.map((x) => Number(x[0]))));
    }
    return { KNOWN, COLUMNS, groupsOf, of, groupsByValue, byColumn, columnOf, byNumber, valuesOf, groupsOfValues, propertyKey, propertyOf, propertiesOf, byProperty, systemsOf, bySystem, hasSystems };
  });
})();

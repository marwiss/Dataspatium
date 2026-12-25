// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Service life and the years of replacement per kind of element (P-991): the model's elements by class and type with their quantities
 * (analysis/element-quantities), the service life each has in the model (IFC's own Pset_ServiceLife, ServiceLifeDuration, and in IFC2X3 the
 * IfcServiceLife that controls it, P-1239), and the one the person gives where the model says none or another. The app has no service lives of its own. An element is replaced each time its life
 * is over within the time reckoned with; at the very end of that time nothing is replaced. The lives given are kept in the browser per
 * model, and written to the model only as steps in Ändringar. No DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/service-life', ['data/datasets', 'data/model', 'analysis/element-quantities', 'platform/storage/idb', 'platform/turns'], (datasets, model, quantities, idb, turns) => {
    const PSET = 'Pset_ServiceLife'; const NAME = 'ServiceLifeDuration'; const MOST = 999; const OLD = /^IFC2X/i;
    /** Years of an ISO 8601 duration of years and months ('P30Y', 'P2Y6M'), or null for one that is not that. @param {any} text */
    function yearsOf(text) { const m = /^P(?:(\d+(?:[.,]\d+)?)Y)?(?:(\d+(?:[.,]\d+)?)M)?(?:0D)?(?:T.*)?$/.exec(String(text || '').trim()); if (!m || (!m[1] && !m[2])) return null; const v = Number(String(m[1] || 0).replace(',', '.')) + Number(String(m[2] || 0).replace(',', '.')) / 12; return v > 0 ? v : null; }
    /** A life the person has written: whole years from 1 to 999, else null. @param {any} v */
    const lifeOf = (v) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= MOST ? n : null; };
    const DAY = 86400; const PREFIX = { DECI: 0.1, CENTI: 0.01, MILLI: 1e-3, MICRO: 1e-6, NANO: 1e-9, DECA: 10, HECTO: 100, KILO: 1000, MEGA: 1e6, GIGA: 1e9 };
    /**
     * The expected lives an IFC2X3 file gives its elements (IfcServiceLife through IfcRelAssignsToControl), in years of 365.25 days as the
     * core writes them (_ServiceLives); one within a thousandth of whole years, as with years of 365 days, is whole. The duration is in the
     * project's time unit, seconds without one. @param {Uint8Array} bytes @returns {Promise<Map<number, number>>} element → years
     */
    async function controlled(bytes) {
      const pick = await D.ensure(['ai'], () => D.require('data/step-pick')); const out = new Map();
      const got = await pick.pick(bytes, { classes: ['IFCSERVICELIFE', 'IFCRELASSIGNSTOCONTROL', 'IFCPROJECT'], follow: ['IFCUNITASSIGNMENT', 'IFCSIUNIT', 'IFCCONVERSIONBASEDUNIT', 'IFCMEASUREWITHUNIT'] });
      if (!got.counts.IFCSERVICELIFE) return out;
      const by = new Map(got.records.map((r) => [r[0], r])); const at = (v) => (v && v.r ? by.get(v.r) : null);
      const seconds = (u) => { if (!u) return 1; if (u[1] === 'IFCSIUNIT') return PREFIX[pick.enumOf(u[2][2]) || ''] || 1; const m = at(u[2][3]); return m ? Number(pick.plain(m[2][0])) * seconds(at(m[2][1])) || 1 : 1; };
      const project = got.records.find((r) => r[1] === 'IFCPROJECT'); const units = project && at(project[2][8]);
      const unit = seconds((units ? pick.refsOf(units[2][0]) : []).map((x) => by.get(x)).find((u) => u && pick.enumOf(u[2][1]) === 'TIMEUNIT')); const years = new Map();
      for (const [id, cls, a] of got.records) {
        if (cls !== 'IFCSERVICELIFE' || pick.enumOf(a[5]) !== 'EXPECTEDSERVICELIFE') continue;
        const y = Number(pick.plain(a[6])) * unit / (365.25 * DAY); const whole = Math.round(y); if (y > 0) years.set(id, Math.abs(y - whole) <= y / 1000 ? whole : Math.round(y * 1000) / 1000);
      }
      for (const [, cls, a] of got.records) { const y = cls === 'IFCRELASSIGNSTOCONTROL' ? years.get(pick.refsOf(a[6])[0]) : undefined; if (y !== undefined) for (const x of pick.refsOf(a[4])) if (!out.has(x)) out.set(x, y); }
      return out;
    }
    /** The years something is replaced. @param {number|null} life @param {number} start the year it is built @param {number} period years reckoned with */
    function replacements(life, start, period) { const out = []; if (life && life > 0) for (let k = 1; life * k < period - 1e-9; k++) out.push(Math.floor(start + life * k)); return out; }

    /**
     * @typedef {{key: string, typ: string, typnamn: string, ids: number[], n: number, langd: number|null, area: number|null, volym: number|null, cost?: number|null, life: number|null, lives: number[], said: number}} Group
     *   cost: the elements' part of the model's cost schedule, once `price` has read it;
     *   life: the model's own when every element that says one says the same; lives: all it says; said: how many elements say one
     */
    /** The model's building elements by class and type. @param {string} id @returns {Promise<Group[]>} */
    async function read(id) {
      const { engine } = await datasets.ensureOpen(id); const rows = async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const lives = new Map(); const pace = turns.pace(turns.SHORT);
      // The occurrence's own value goes before its type's.
      for (const [el, value, source] of await rows(`select id, varde, kalla from _properties where uppsattning = '${PSET}' and namn = '${NAME}'`)) { if (pace.due()) await pace.rest(); const y = yearsOf(value); if (y !== null && (!lives.has(Number(el)) || source === 'objekt')) lives.set(Number(el), y); }
      const meta = await datasets.get(id); const file = OLD.test(String((meta && meta.model && meta.model.schema) || '')) ? await model.original(id) : null;
      if (file) for (const [el, y] of await controlled(file.bytes)) lives.set(el, y);
      const by = new Map();
      for (const [el, typ, typnamn] of await rows("select id, typ, typnamn from data where kategori = 'byggdel' and typ not in ('IfcOpeningElement', 'IfcOpeningStandardCase', 'IfcVirtualElement', 'IfcAnnotation', 'IfcGrid') order by id")) {
        if (pace.due()) await pace.rest();
        const key = JSON.stringify([typ, typnamn || '']); let g = by.get(key);
        if (!g) { g = { key, typ: String(typ), typnamn: String(typnamn || ''), ids: [], n: 0, langd: null, area: null, volym: null, life: null, lives: [], said: 0 }; by.set(key, g); }
        g.ids.push(Number(el)); g.n++; const y = lives.get(Number(el)); if (y !== undefined) { g.said++; if (!g.lives.includes(y)) g.lives.push(y); }
      }
      const got = await quantities.takeoff(id, { groups: ['typ', 'typnamn'], category: 'byggdel', plain: true });
      for (const r of got.rows) { const g = by.get(JSON.stringify([r[0], r[1] || ''])); if (g) { g.langd = r[3]; g.area = r[4]; g.volym = r[5]; } }
      for (const g of by.values()) if (g.lives.length === 1) g.life = g.lives[0];
      return Array.from(by.values()).sort((a, b) => a.typ.localeCompare(b.typ) || a.typnamn.localeCompare(b.typnamn));
    }

    /** @typedef {{start: number, period: number, lives: Record<string, number>, sources?: Record<string, string>}} Choice what the person has given for a model; `sources` where each life comes from (P-1420) */
    /** @param {string} id @returns {Promise<Choice>} */
    async function choice(id) { const v = await idb.getSetting('service-life.' + id, null); return Object.assign({ start: new Date().getFullYear(), period: 50, lives: {}, sources: {} }, v || {}); }
    /** @param {string} id @param {Choice} c */
    const keep = (id, c) => idb.setSetting('service-life.' + id, c);
    /** The life a group is reckoned with: the person's, else the model's. @param {Group} g @param {Choice} c */
    const lifeFor = (g, c) => (c.lives[g.key] ? c.lives[g.key] : g.life);
    /** Where the life the person has given a group comes from, '' when it is not told. @param {Group} g @param {Choice} c */
    const sourceOf = (g, c) => (c.lives[g.key] ? String((c.sources || {})[g.key] || '').trim() : '');
    /** The lives the person has given, each with its source. @param {Group[]} groups @param {Choice} c */
    const given = (groups, c) => groups.filter((g) => c.lives[g.key]).map((g) => ({ name: g.typnamn || g.typ, life: c.lives[g.key], source: sourceOf(g, c), n: g.n }));
    /** What is replaced each year, the first year first. @param {Group[]} groups @param {Choice} c @returns {Array<{year: number, groups: Group[], n: number}>} */
    function byYear(groups, c) {
      const by = new Map(); for (const g of groups) for (const y of replacements(lifeFor(g, c), c.start, c.period)) { const x = by.get(y) || { year: y, groups: [], n: 0 }; x.groups.push(g); x.n += g.n; by.set(y, x); }
      return Array.from(by.values()).sort((a, b) => a.year - b.year);
    }
    /**
     * What each kind of element costs in the model's cost schedule, put on the groups (P-1105): the price to build it, without demolition
     * and later prices. @param {string} id @param {Group[]} groups @returns {Promise<{currency: string, name: string}|null>} null without a schedule that has a sum
     */
    async function price(id, groups) {
      const got = await D.ensure(['kontrollera'], () => D.require('analysis/live-figures').elementCosts(id)); if (!got) return null;
      for (const g of groups) { const own = g.ids.filter((x) => got.of.has(x)); g.cost = own.length ? own.reduce((n, x) => n + /** @type {number} */ (got.of.get(x)), 0) : null; }
      return { currency: got.currency, name: got.name };
    }
    /** What the replacements of a year cost, null when none of them has a price. @param {Group[]} groups */
    const costOf = (groups) => { const own = groups.filter((g) => typeof g.cost === 'number'); return own.length ? own.reduce((n, g) => n + /** @type {number} */ (g.cost), 0) : null; };
    /**
     * The replacements as findings for the maintenance plan (docgen/findings), one a kind and year, each with its own year; with `from` the
     * findings of that table too, with their photos. @param {any} ds the model's record @param {Group[]} groups @param {Choice} c
     * @param {{name: string, currency?: string, from?: string}} o @returns {Promise<any>} the table made
     */
    async function planTable(ds, groups, c, o) {
      const t = D.t; const i18n = D.require('ui/i18n'); const findings = D.require('docgen/findings'); const files = D.require('data/dataset-files'); const n = (v, d) => i18n.formatNumber(v, { maximumFractionDigits: d });
      const columns = findings.columns().concat([{ name: 'ar', type: 'integer' }]); const props = await findings.elementProps(ds.id, groups.map((g) => g.ids[0])); const rows = []; let kept = [];
      if (o.from) {
        const names = (await datasets.columns(o.from)).map((x) => x.name); const at = columns.map((x) => (x.name === 'ar' ? -1 : names.indexOf(x.name)));
        for (const r of await datasets.allRows(o.from)) rows.push(at.map((i) => (i < 0 ? null : r[i])));
        for (const f of await files.list(o.from, 'original')) { const got = await files.read(o.from, f.name); if (got) kept.push({ name: f.name, type: got.type, bytes: got.bytes }); }
      }
      for (const y of byYear(groups, c)) for (const g of y.groups) {
        const life = lifeFor(g, c); const amount = [t('service.plan.pieces', { n: n(g.n, 0) }), g.area ? n(g.area, 1) + '\u00a0m²' : ''].filter(Boolean).join(', ');
        const action = typeof g.cost === 'number' ? t('service.plan.action.cost', { amount, cost: `${n(g.cost, 0)} ${o.currency || ''}`.trim() }) : t('service.plan.action', { amount });
        rows.push(findings.rowOf({ photoName: null, elementId: g.n === 1 ? g.ids[0] : null, elementGuid: null, title: t('service.plan.title', { name: g.typnamn || g.typ }), description: t('service.plan.about', { life: n(life, 1), start: String(c.start) }) + (sourceOf(g, c) ? ' ' + t('service.plan.source', { source: sourceOf(g, c) }) : ''), condition: null, priority: null,
          action, date: null, lat: null, lon: null, elementClass: g.typ, elementName: g.typnamn }, findings.layerOf(g.typ, props.get(g.ids[0]) || {})).concat([y.year]));
      }
      const building = await findings.buildingFacts(ds.id);
      return files.createDataset({ name: o.name, kind: 'table', description: t('service.note', { start: String(c.start), period: String(c.period) }), columns, rows, files: kept, source: Object.assign({ kind: 'derived', from: ds.id, tool: findings.PLANNED }, building ? { building } : {}) });
    }
    /** A row for each kind of element and year it is replaced, and one without a year for what is not. @param {Group[]} groups @param {Choice} c @param {string} [currency] with the costs `price` read */
    function tableOf(groups, c, currency) {
      const t = D.t; const col = (name, type) => ({ name, type, label: t('service.col.' + name) });
      const out = { columns: [col('ar', 'integer'), col('klass', 'text'), col('typnamn', 'text'), col('livslangd', 'number'), col('kalla', 'text'), col('antal', 'integer'), col('langd_m', 'number'), col('area_m2', 'number'), col('volym_m3', 'number')],
        rows: groups.flatMap((g) => { const life = lifeFor(g, c); const years = replacements(life, c.start, c.period); return (years.length ? years : [null]).map((y) => [y, g.typ, g.typnamn || null, life, life === null ? null : sourceOf(g, c) ? t('service.from.source', { source: sourceOf(g, c) }) : t(c.lives[g.key] ? 'service.from.given' : 'service.from.model'), g.n, g.langd, g.area, g.volym]); }) };
      if (currency !== undefined) { const cost = new Map(groups.map((g) => [JSON.stringify([g.typ, g.typnamn || null]), g.cost])); out.columns.push(col('kostnad', 'number'), col('valuta', 'text')); for (const r of out.rows) { const v = cost.get(JSON.stringify([r[1], r[2]])); r.push(typeof v === 'number' ? v : null, typeof v === 'number' ? currency || null : null); } }
      return out;
    }
    /**
     * The lives given as steps for the change set (set_service_life): on the type when it has no elements but the group's, else on the
     * elements, as always in IFC2X3, where a life holds for elements, with where the years come from (catalogue 1.72.0). Those the model already says are left out. @param {string} id @param {Group[]} groups @param {Choice} c @returns {Promise<any[]>}
     */
    async function stepsOf(id, groups, c) {
      const own = groups.filter((g) => c.lives[g.key] && !(g.life === c.lives[g.key] && g.said === g.n)); if (!own.length) return [];
      const file = await model.original(id); if (!file) throw new Error(D.t('model.err.nofile'));
      const pick = await D.ensure(['ai'], () => D.require('data/step-pick')); const got = await pick.pick(file.bytes, { classes: ['IFCRELDEFINESBYTYPE'] }); const old = OLD.test(got.schema); const type = new Map(); const members = new Map();
      for (const [, , a] of got.records) { const k = pick.refsOf(a[5])[0]; if (k === undefined) continue; for (const x of pick.refsOf(a[4])) { type.set(x, k); members.set(k, (members.get(k) || new Set()).add(x)); } }
      const out = [];
      for (const g of own) {
        const set = new Set(g.ids); const types = new Set(g.ids.map((x) => type.get(x))); const all = !types.has(undefined) && Array.from(types).every((k) => Array.from(members.get(k)).every((x) => set.has(x)));
        // An element that says another life itself goes before its type, so then the elements are written.
        const ids = all && !g.said && !old ? Array.from(types) : g.ids;
        const source = sourceOf(g, c).slice(0, 2000);
        for (let i = 0; i < ids.length; i += 500) out.push({ tool: 'set_service_life', args: Object.assign({ ids: ids.slice(i, i + 500), years: c.lives[g.key] }, source ? { source } : {}) });
      }
      return out;
    }
    return { yearsOf, lifeOf, replacements, read, choice, keep, lifeFor, sourceOf, given, byYear, price, costOf, planTable, tableOf, stepsOf };
  });
})();

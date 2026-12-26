// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A basis for the climate impact of the building's whole life (P-1091), module by module after Delegated Regulation (EU) 2026/52, which
 * replaces annex III of Directive (EU) 2024/1275 (both read 2026-12-23 in the original; the standard EN 15978 is not quoted): what must be
 * counted (table 2), 50 years as the reference time, and the groups the result is given in (table 5), with D beside the sum. It is no
 * declaration. It builds on the climate declaration's rows (analysis/climate `compute`: A1–A3, A4 and the waste), the site's energy and
 * the service lives (analysis/service-life). The app has no values of its own: what the climate database lacks comes from an EPD or a
 * published default value that the person enters with its source, and a module without is said to be missing, never taken for nothing.
 *
 * Sweden has not decided how replacements are counted, so the person chooses whole or decimal numbers. The climate database leaves the
 * uptake of biogenic carbon out (GWP-GHG), so a value in GWP-total counts only for a product said to have no biogenic carbon.
 * A replacement is the new product (A1–A3, A4 and the waste) and the end of life of the old one, and what is replaced is recovered in D1
 * as well: the first is tried against the roofing felt of BUILD report 2023:23, figure 11 (tests/climate-life.test.js), the second is how
 * RICS' Whole life carbon assessment, 2nd edition, counts it (both free to read).
 * With the Danish values (analysis/climate-br18, `db.basis`), and the Finnish (analysis/climate-co2data), the rows also have the resource's C3, C4 and D, everything is GWP-total, and
 * what is given in another indicator is not counted; the choices of energy and own figures are kept apart from Boverket's.
 * The Finnish decree 1027/2024 leaves out only the making of old products that stay on the site (7 §): what stands already and belongs to the
 * building is replaced and torn down like the rest. Such rows have `stands`, and the person says whether they count (P-2511).
 * No DOM; `build` is pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-life', ['analysis/climate', 'analysis/climate-declaration', 'analysis/climate-transport', 'analysis/element-impact', 'analysis/energy-number', 'analysis/service-life', 'platform/storage/idb', 'ui/i18n', 'data/rulesets', 'platform/turns', 'analysis/climate-kept'], (climate, declaration, transport, impact, energyNumber, service, idb, i18n, rulesets, turns, keptWith) => {
    const t = (k, p) => D.t(k, p);
    /** The reference time of the regulation, in years. */
    const YEARS = rulesets.valuesOf('eu-lifecycle-2026-52').years;
    /** The modules that must be counted, in order, with the group each is given in. */
    const MODULES = [['a1a3', 'A1–A3'], ['a4', 'A4–A5'], ['a5', 'A4–A5'], ['b1', 'B1–B4'], ['b2', 'B1–B4'], ['b3', 'B1–B4'], ['b4', 'B1–B4'], ['b6', 'B6'], ['c1', 'C1–C4'], ['c2', 'C1–C4'], ['c3', 'C1–C4'], ['c4', 'C1–C4'], ['d1', 'D1'], ['d2', 'D2']].map(([id, group]) => ({ id, group }));
    const GROUPS = Array.from(new Set(MODULES.map((m) => m.group)));
    const END = ['c1', 'c2', 'c3', 'c4'];
    /** The making and the site: a material's own values of these count only where the climate database and the EPDs give the row none (P-1420). */
    const MAKE = ['a1a3', 'a4', 'a5'];
    /** The modules a material's entry can hold a value for, per declared unit; B1–B3 for the whole reference time. */
    const FIELDS = MAKE.concat(['b1', 'b2', 'b3'], END, ['d1']);
    /** The modules the person can give for the whole building at once. */
    const OWN = ['b1', 'b2', 'b3', 'b4'].concat(END, ['d1']);
    /** The module each phase of IFC's PEnum_LifeCyclePhase is read as. The standard gives the names and no definitions, so this is the app's reading, and the view says so. */
    const PHASES = { USAGE: 'b1', MAINTENANCE: 'b2', REPAIR: 'b3', DECONSTRUCTION: 'c1', DISPOSALTRANSPORT: 'c2', WASTE: 'c3', DISPOSAL: 'c4', RECOVERY: 'd1' };
    const KINDS = ['epd', 'default'];
    const UNITS = ['kg', 'm3', 'm2', 'st'];
    const COUNTS = ['whole', 'decimal'];
    const MATERIAL_KEY = 'klimat:livscykel:material';
    const MODEL_KEY = 'klimat:livscykel';
    const finite = (v) => typeof v === 'number' && Number.isFinite(v);
    const text = (v) => String(v === null || v === undefined ? '' : v).trim();

    // ---- what the person enters ------------------------------------------------------------------------------------------------
    /** @typedef {{source: string, kind: string, unitId: string, indicator: string, noBio: boolean, life: number|null, values: Record<string, number>}} Entry a material's values */
    /** @param {any} v @returns {Entry} */
    function cleanEntry(v) {
      const x = v || {};
      return { source: text(x.source), kind: KINDS.includes(x.kind) ? x.kind : 'epd', unitId: UNITS.includes(x.unitId) ? x.unitId : 'kg', indicator: declaration.INDICATORS.includes(x.indicator) ? x.indicator : '', noBio: !!x.noBio, life: service.lifeOf(x.life),
        values: Object.fromEntries(FIELDS.filter((k) => x.values && finite(x.values[k])).map((k) => [k, x.values[k]])) };
    }
    /** Key → what is said of declarations in models, and of the materials of this one (analysis/climate-kept). @param {string} [id] @returns {Promise<Record<string, Entry>>} */
    async function entries(id) { return cleanEntries(Object.assign(Object.fromEntries(Object.entries((await idb.getSetting(MATERIAL_KEY, null)) || {}).filter(([k]) => keptWith.isDeclaration(k))), id ? (await keptWith.of(id)).life : {})); }
    /** What the standard values stand for: they replace the model's own installations. */
    const INSTALLED = ['services', 'covering-services'];
    const cleanEntries = (/** @type {any} */ all) => Object.fromEntries(Object.entries(all || {}).map(([k, v]) => [k, cleanEntry(v)]));
    /** Keep an entry of a material of a model, or of a declaration in it; null forgets it. @param {string} id @param {string} key @param {any} entry */
    async function setEntry(id, key, entry) {
      if (!keptWith.isDeclaration(key)) return keptWith.set(id, 'life', key, entry ? cleanEntry(entry) : null);
      return idb.changeSetting(MATERIAL_KEY, {}, (was) => { const all = Object.assign({}, was); if (entry) all[key] = cleanEntry(entry); else delete all[key]; return all; });
    }
    /** @typedef {{count: string, energy: Array<{out: boolean, carrier: string, resource: string, name: string, kwh: number|null, factor: number|null, source: string}>, own: Array<{module: string, amount: number|null, per: string, kind: string, source: string}>, stays?: boolean, limit?: {uses: Array<{kind: string, area: number|null}>, storeys: Record<string, string>}, standard?: {ids: string[], area: number|null}}} Choice a model's; `stays`: what stands already counts too, where the rules let it; `standard`: the standard values per heated area (analysis/climate-br18, climate-co2data) and that area; `limit`: the building's uses by the categories of the country's limits, their areas, and the use of each storey (analysis/climate-limits) */
    /** @param {any} v @returns {Choice} */
    function cleanChoice(v) {
      const x = v || {}; const n = (y) => (finite(y) ? y : null);
      return Object.assign(x.limit && Array.isArray(x.limit.uses) && x.limit.uses.length ? { limit: { uses: x.limit.uses.filter(Boolean).map((u) => ({ kind: text(u.kind), area: finite(u.area) && u.area > 0 ? u.area : null })), storeys: Object.fromEntries(Object.entries(x.limit.storeys || {}).map(([k, v2]) => [k, text(v2)]).filter(([, v2]) => v2)) } } : {}, x.standard ? { standard: { ids: (Array.isArray(x.standard.ids) ? x.standard.ids : []).map(text).filter(Boolean), area: finite(x.standard.area) && x.standard.area > 0 ? x.standard.area : null } } : {}, x.stays ? { stays: true } : {}, { count: COUNTS.includes(x.count) ? x.count : 'whole',
        energy: (Array.isArray(x.energy) ? x.energy : []).map((e) => ({ out: !!e.out && !e.carrier, carrier: energyNumber.CARRIERS.includes(e.carrier) ? e.carrier : '', resource: text(e.resource), name: text(e.name), kwh: finite(e.kwh) && e.kwh >= 0 ? e.kwh : null, factor: n(e.factor), source: text(e.source) })),
        own: (Array.isArray(x.own) ? x.own : []).filter((o) => OWN.includes(o.module)).map((o) => ({ module: o.module, amount: n(o.amount), per: o.per === 'm2' ? 'm2' : 'all', kind: o.kind === 'default' ? 'default' : 'own', source: text(o.source) })) });
    }
    /** What is kept of a model with a database: the first time with another than Boverket's, how replacements are counted and the uses follow. */
    const chosen = (/** @type {any} */ all, id, basis) => { const x = all || {}; const base = x[id] || {}; return cleanChoice(!basis ? base : x[`${id}|${basis}`] || { count: base.count, limit: base.limit, stays: base.stays }); };
    /** @param {string} id @param {string} [basis] the database, '' for Boverket's @returns {Promise<Choice>} */
    async function choice(id, basis = '') { return chosen(await idb.getSetting(MODEL_KEY, null), id, basis); }
    /** @param {string} id @param {Partial<Choice>} patch @param {string} [basis] @returns {Promise<Choice>} */
    async function keep(id, patch, basis = '') { const key = basis ? `${id}|${basis}` : id; return (await idb.changeSetting(MODEL_KEY, {}, (all) => Object.assign({}, all, { [key]: cleanChoice(Object.assign(chosen(all, id, basis), patch)) })))[key]; }
    /** The service life of each element, from the model or the person (the tool Livslängd och byten), and those the person has given with their sources. @param {string} id @returns {Promise<{lives: Map<number, number>, given: Array<{name: string, life: number, source: string, n: number}>}>} */
    async function livesOf(id) {
      const [groups, c] = await Promise.all([service.read(id), service.choice(id)]); const out = new Map();
      for (const g of groups) { const life = service.lifeFor(g, c); if (life) for (const x of g.ids) out.set(x, life); }
      return { lives: out, given: service.given(groups, c) };
    }

    /** Whether the country's method counts the replacements and the end of life of what stands already (Finland's 1027/2024). */
    const mayStand = () => D.require('data/ruleset-choice').ruledBy('climate', 'FI');
    /**
     * The rows of the elements that stand already (`Status` EXISTING), counted like the new ones and marked with `stands`; none unless the person has said that they
     * belong to the building. @param {string} id @param {Choice} c choice's @param {any} options climate.compute's, with `settled` and climate-external decide's `read` @returns {Promise<{rows: any[], elements: any[], outside?: any}>} `outside` climate-external decide's
     */
    async function standing(id, c, options) {
      if (!c.stays || !mayStand()) return { rows: [], elements: [] }; const decided = await D.require('analysis/climate-external').decide(id, await climate.gather(id, { all: true }), options.settled, { read: options.read });
      const elements = decided.elements.filter((e) => e.status === 'EXISTING'); const ids = new Set(elements.map((e) => e.id)); if (!ids.size) return { rows: [], elements };
      return { rows: (await turns.through(climate.computeSteps(decided.posts.filter((p) => ids.has(p.id)), { db: options.db, choices: options.choices, value: options.value }), turns.SHORT)).map((r) => Object.assign(r, { stands: true })), elements, outside: decided.outside };
    }

    /**
     * The model's own declarations of the later phases (P-1173): each element's epdOf of a phase that is a module here, with the key its
     * indicator is kept under among the entries. A production value is the climate declaration's; other phases have no module.
     * @param {string} id @returns {Promise<Map<number, any[]>>}
     */
    async function modelOf(id) {
      const out = new Map(); const pace = turns.pace(turns.SHORT); const files = (await keptWith.of(id)).later;
      for (const [eid, rows] of await declaration.epdRows(id)) {
        if (pace.due()) await pace.rest();
        const all = impact.phasesOf(rows).map((x) => impact.epdOf(x)).filter((e) => e && e.perUnit !== null);
        const list = all.filter((e) => PHASES[e.phase]).map((e) => Object.assign(e, { module: PHASES[e.phase], key: `${declaration.modelKey(e)}|${e.phase}` }));
        // What the file of the making's declaration said of the later stages, where the model says nothing.
        const made = all.find((e) => e.phase === 'PRODUCTION'); const key = made ? declaration.modelKey(made) : ''; const file = made && files[key];
        if (file) for (const [module, v] of Object.entries(file.values)) if (FIELDS.includes(module) && finite(v) && !list.some((e) => e.module === module)) list.push(Object.assign({}, made, { perUnit: v, total: null, phase: '', module, key: `${key}|${module}`, said: { indicator: file.indicator } }));
        if (list.length) out.set(Number(eid), list);
      }
      return out;
    }

    /** Keep the later stages of a declaration's file with the model, under the key of its value there (climate-declaration `modelKey`); null forgets them. @param {string} id @param {string} key @param {{indicator: string, values: Record<string, number>}|null} entry */
    const keepLater = (id, key, entry) => keptWith.set(id, 'later', key, entry);

    // ---- counting ----------------------------------------------------------------------------------------------------------------
    /** What table 4 leaves out or makes optional: works outside the building, and loose furniture. */
    const OUTSIDE = new Set(['site', 'furnishing', 'railing-fence', 'wall-retaining']);
    /**
     * Whether a row belongs to the building the regulation counts: more than today's declaration, as services, piles and interior
     * finishes are there too. What the rules cannot tell, and what the person has settled as not included, is out.
     * @param {any} r climate.compute's
     */
    const inScope = (r) => climate.DECLARED.includes(r.category) || r.rule === 'solar' || (r.category === 'ingar_inte' && r.rule !== 'person' && !OUTSIDE.has(r.rule));
    /** How many times something is replaced in the reference time. @param {number} life @param {string} count */
    const times = (life, count) => (count === 'decimal' ? Math.max(0, YEARS / life - 1) : service.replacements(life, 0, YEARS).length);
    /** Why an entry does not count for a row, or ''. @param {Entry} e @param {number|null} amount @param {string} [basis] where the sum is in GWP-total @returns {''|'source'|'indicator'|'basis'|'uptake'|'unit'} */
    const hinder = (e, amount, basis = '') => (!e.source ? 'source' : !e.indicator ? 'indicator' : basis && e.indicator !== 'GWP-total' ? 'basis' : !basis && e.indicator === 'GWP-total' && !e.noBio ? 'uptake' : amount === null ? 'unit' : '');
    /** The tool Energi's delivered energy per carrier for a model, kWh a year, as the person wrote it there (P-1174). @param {string} id @returns {Promise<Record<string, number>>} */
    async function toldOf(id) { const { energy } = await energyNumber.kept(id); return Object.fromEntries(energyNumber.CARRIERS.map((c) => [c, energyNumber.num((energy || {})[c])]).filter(([, v]) => v !== null)); }
    /** An energy row's kWh, kg CO₂e per kWh and why it is not counted; a row with a carrier always has the kWh of the tool Energi. @param {any} e @param {any} db @param {Record<string, number>} told */
    function energyRow(e, db, told) {
      const kwh = e.carrier ? (finite(told[e.carrier]) ? told[e.carrier] : null) : e.kwh;
      const r = e.resource ? transport.energyResource(db, e.resource) : null; const f = r ? transport.energyFactor(r, 'kWh') : null;
      const factor = e.resource ? (r && f !== null ? r.value * f : null) : e.factor;
      const reason = kwh === null ? 'amount' : factor === null ? 'factor' : !e.resource && !e.source ? 'source' : '';
      return Object.assign({}, e, { kwh, name: [e.carrier ? t('energy.n.carrier.' + e.carrier) : '', r ? r.name : e.name].filter(Boolean).join(', '), factor, kind: e.resource ? 'generic' : 'own', reason, gwp: reason ? null : (e.out ? -1 : 1) * kwh * factor * YEARS });
    }
    /**
     * The modules, the groups and what is missing. Pure. `buildSteps` is the same as work for turns.through (P-2320).
     * @param {{rows: any[], lives: Map<number, number>, parents?: Map<number, number>, entries: Record<string, Entry>, choice: Choice, siteEnergy: {rows: any[], total: number, counted: number}, area: number|null, db: any, told?: Record<string, number>, model?: Map<number, any[]>, given?: Array<{name: string, life: number, source: string, n: number}>, swap?: string[], share?: (row: any) => number}} o `told` is toldOf, `model` modelOf, `given` livesOf's, `swap` the modules a replacement is (all of the making and the end unless given), `share` how much of a row counts (all unless given)
     */
    const build = (o) => turns.whole(buildSteps(o));
    /** @param {any} o build's @returns {Generator<undefined, any, any>} */
    function* buildSteps(o) {
      const basis = (o.db && o.db.basis) || ''; const fixed = (o.db && o.db.standards ? o.db.standards : []).filter((x) => o.choice.standard && o.choice.standard.ids.includes(x.id));
      const services = fixed.some((/** @type {any} */ x) => !x.kind || x.kind === 'services');
      const rows = o.rows.filter((r) => inScope(r) && !(services && INSTALLED.includes(r.rule)));
      const mods = new Map(MODULES.map((m) => [m.id, { id: m.id, group: m.group, value: /** @type {number|null} */ (null), rows: 0, of: MAKE.includes(m.id) ? rows.filter((r) => !r.stands).length : rows.length, kinds: /** @type {Record<string, number>} */ ({}), status: 'missing' }]));
      let share = 1; const add = (id, value, kind) => { const m = /** @type {any} */ (mods.get(id)); m.value = (m.value || 0) + value * share; m.rows++; m.kinds[kind] = (m.kinds[kind] || 0) + 1; };
      const inModel = new Map(); const rowsOf = new Map(); for (const r of o.rows) { yield; const l = rowsOf.get(r.id); if (l) l.push(r); else rowsOf.set(r.id, [r]); }
      /** The element's own values out of the model, per module, where `mine` does not say that the person has given one for the material of several; each is listed with the reason it does not count. */
      const fromModel = (r, mine) => { const got = /** @type {Record<string, number>} */ ({});
        for (const epd of (o.model && o.model.get(r.id)) || []) {
          const said = o.entries[epd.key] || epd.said; const amount = declaration.shareOf(r, rowsOf.get(r.id), epd.unitId, (x) => climate.amountOf(x, x.resource)); const several = rowsOf.get(r.id).length > 1;
          const why = several && mine(epd.module) ? 'material' : hinder(Object.assign(cleanEntry(said), { source: epd.source }), amount, basis);
          const g = inModel.get(epd.key) || { key: epd.key, epd, module: epd.module, entry: cleanEntry(said), ids: new Set(), several: new Set(), reasons: new Map() }; g.ids.add(r.id); if (several && !why) g.several.add(r.id); g.reasons.set(why, (g.reasons.get(why) || 0) + 1); inModel.set(epd.key, g);
          if (!why && got[epd.module] === undefined) got[epd.module] = /** @type {number} */ (amount) * epd.perUnit;
        }
        return got; };
      const swap = o.swap || MAKE.concat(END); const reasons = new Map(); let noLife = 0; let noEnd = 0;
      for (const r of rows) {
        yield;
        share = o.share ? o.share(r) : 1; const g = r.gwp || {}; const base = r.specific ? 'epd' : 'generic';
        const e = o.entries[r.key]; const amount = e ? declaration.amountIn(r, climate.amountOf(r, r.resource), e.unitId) : null; const why = e && Object.keys(e.values).length ? hinder(e, amount, basis) : '';
        if (why) reasons.set(r.key, why);
        // The element's own declaration goes before the material's; where it has several materials, what the person has given for one goes first.
        const given = (id) => !!e && !why && finite(e.values[id]); const its = fromModel(r, given);
        // The database's own end of life and recovery, where it has them (BR18's table 7), come last.
        const held = r.resource && r.resource.later ? climate.amountOf(r, r.resource) : null; const later = (id) => (held && finite(r.resource.later[id]) ? held.amount * r.resource.later[id] : null);
        const own = (id) => (its[id] !== undefined ? its[id] : given(id) ? /** @type {number} */ (amount) * e.values[id] : later(id)); const kindOf = (id) => (its[id] !== undefined ? 'epd' : given(id) ? e.kind : 'generic');
        const from = { a1a3: base, a4: r.transport ? 'own' : 'generic', a5: r.specific && r.specific.a5 ? 'epd' : 'generic' }; const made = /** @type {Record<string, number>} */ ({});
        for (const id of MAKE) { const had = finite(g[id]); if (!had && !given(id)) continue; made[id] = had ? g[id] : /** @type {number} */ (amount) * e.values[id]; if (!had) from[id] = e.kind; if (!r.stands) add(id, made[id], from[id]); }
        for (const id of FIELDS) if (id !== 'd1' && !MAKE.includes(id)) { const v = own(id); if (v !== null) add(id, v, kindOf(id)); }
        const life = (e && e.life) || o.lives.get(r.id) || (o.parents && o.lives.get(/** @type {number} */ (o.parents.get(r.id)))) || null;
        const n = life ? times(life, o.choice.count) : null;
        if (n === null) noLife++;
        else if (n === 0) add('b4', 0, from.a1a3);
        else if (finite(made.a1a3)) {
          const end = END.filter((id) => swap.includes(id)).map(own);
          if (end.some((v) => v === null)) noEnd++;
          add('b4', n * (MAKE.reduce((s, id) => s + (swap.includes(id) ? made[id] || 0 : 0), 0) + end.reduce((s, v) => /** @type {number} */ (s) + (v || 0), 0)), from.a1a3);
        }
        // What is replaced is recovered too; an EPD's module D is already net of what the product itself was recovered from.
        const d = own('d1'); if (d !== null) add('d1', d * (1 + (n || 0)), kindOf('d1'));
      }
      for (const m of mods.values()) m.status = !m.rows ? 'missing' : m.rows === m.of ? 'whole' : 'part';
      const a5 = /** @type {any} */ (mods.get('a5'));
      if (o.siteEnergy.counted) { a5.value = (a5.value || 0) + o.siteEnergy.total; a5.kinds.generic = (a5.kinds.generic || 0) + o.siteEnergy.counted; }
      const heated = o.choice.standard ? o.choice.standard.area : null; const sited = !!heated && fixed.some((/** @type {any} */ x) => x.one === 'site');
      if (a5.value !== null && (!a5.rows || !(o.siteEnergy.counted || sited) || o.siteEnergy.counted < o.siteEnergy.rows.length)) a5.status = 'part';
      if (noEnd) /** @type {any} */ (mods.get('b4')).status = 'part';
      // The standard values per m² heated area: a year's for installations with their replacements in them (BR18's), or the whole time's at `once` (CO2data's), where a transport's and a demolition's stand for every material's.
      const HELD = ['a1a3', 'a4', 'a5', 'b4', 'c1', 'c2', 'c3', 'c4']; const long = (/** @type {any} */ x) => (x.once ? 1 : YEARS);
      const standard = fixed.map((x) => Object.assign({}, x, { reason: heated ? '' : 'heated', gwp: heated ? HELD.reduce((s, k) => s + (x[k] || 0), 0) * heated * long(x) : null }));
      if (heated) for (const x of fixed) for (const id of HELD.concat('d1')) if (finite(x[id])) {
        const m = /** @type {any} */ (mods.get(id)); const all = x.kind && ['a4', 'c1', 'c2'].includes(id);
        if (all && !m.stands) { m.stands = true; m.value = 0; m.kinds = {}; m.rows = 0; } m.value = (m.value || 0) + x[id] * heated * long(x); m.kinds.default = (m.kinds.default || 0) + 1;
        if (all) { m.rows = m.kinds.default; m.of = m.rows; m.status = 'whole'; } else if (!m.rows) m.status = m.of ? 'part' : 'whole';
      }
      const energy = o.choice.energy.map((e) => energyRow(e, o.db, o.told || {}));
      for (const [id, list] of [['b6', energy.filter((e) => !e.out)], ['d2', energy.filter((e) => e.out)]]) {
        const m = /** @type {any} */ (mods.get(/** @type {string} */ (id))); const counted = /** @type {any[]} */ (list).filter((e) => !e.reason);
        m.of = list.length; m.rows = counted.length;
        if (!counted.length) continue;
        m.value = counted.reduce((s, e) => s + e.gwp, 0); for (const e of counted) m.kinds[e.kind] = (m.kinds[e.kind] || 0) + 1;
        m.status = counted.length === list.length ? 'whole' : 'part';
      }
      // The person's figure for the whole building stands instead of the materials' in its module, so that nothing is counted twice.
      const own = o.choice.own.map((x) => Object.assign({}, x, { reason: x.amount === null ? 'amount' : !x.source ? 'source' : x.per === 'm2' && !o.area ? 'area' : '' }));
      for (const m of mods.values()) {
        const list = own.filter((x) => x.module === m.id && !x.reason); if (!list.length) continue;
        m.value = list.reduce((s, x) => s + /** @type {number} */ (x.amount) * (x.per === 'm2' ? /** @type {number} */ (o.area) : 1), 0); m.kinds = {}; for (const x of list) m.kinds[x.kind] = (m.kinds[x.kind] || 0) + 1;
        m.rows = list.length; m.of = list.length; m.status = 'whole';
      }
      const modules = MODULES.map((m) => /** @type {any} */ (mods.get(m.id))); const per = (v) => (v === null || !o.area ? null : v / o.area);
      const sum = (list) => (list.every((m) => m.value === null) ? null : list.reduce((s, m) => s + (m.value || 0), 0));
      for (const m of modules) m.perArea = per(m.value);
      const groups = GROUPS.map((group) => { const list = modules.filter((m) => m.group === group); const value = sum(list); return { group, value, perArea: per(value), whole: list.every((m) => m.status === 'whole') }; });
      const inSum = modules.filter((m) => m.group[0] !== 'D'); const value = sum(inSum);
      return { modules, groups, total: { value, perArea: per(value), whole: inSum.every((m) => m.status === 'whole') }, basis, standard, heated, energy, own, reasons,
        inModel: Array.from(inModel.values()).map((g) => ({ key: g.key, epd: g.epd, module: g.module, entry: g.entry, elements: g.ids.size, several: g.several.size, reason: Array.from(g.reasons.entries()).sort((a, b) => b[1] - a[1])[0][0] })).sort((a, b) => FIELDS.indexOf(a.module) - FIELDS.indexOf(b.module)),
        rows: rows.length, stands: new Set(rows.filter((r) => r.stands).map((r) => r.id)).size, noLife, noEnd, given: o.given || [],
        undecided: new Set(o.rows.filter((r) => r.category === 'oklar' && !inScope(r)).map((r) => r.id)).size, count: o.choice.count, area: o.area };
    }

    // ---- in words and as a table -------------------------------------------------------------------------------------------------
    const nameOf = (id) => t('climate.life.module.' + id);
    const codes = (list) => list.map((m) => nameOf(m.id).split(',')[0]).join(', ');
    /** What a module rests on: how many of each kind. @param {any} m */
    const basisOf = (m) => (m.status === 'missing' ? t('climate.life.status.missing') : Object.entries(m.kinds).map(([k, n]) => `${t('climate.life.kind.' + k)} (${i18n.formatNumber(n)})`).join(', '));
    /** What the sum lacks and what is not decided, a sentence each. @param {any} d build */
    function open(d) {
      const out = []; const say = (id, p) => out.push({ id, text: t('climate.life.open.' + id, p) }); const n = (v) => ({ n: v });
      const missing = d.modules.filter((m) => m.status === 'missing'); const part = d.modules.filter((m) => m.status === 'part');
      if (missing.length) say('missing', { list: codes(missing) });
      if (part.length) say('part', { list: codes(part) });
      if (d.noLife && !d.own.some((x) => x.module === 'b4' && !x.reason)) say('life', n(d.noLife));
      if (d.noEnd && !d.own.some((x) => x.module === 'b4' && !x.reason)) say('end', n(d.noEnd));
      const bare = d.given.filter((x) => !x.source).length; if (bare) say('lifesource', n(bare));
      if (d.undecided) say('undecided', n(d.undecided)); if (d.stands) say('stands', n(d.stands));
      if (d.standard.some((x) => x.reason)) say('heated');
      if (!d.area) say('area');
      out.push({ id: 'count', text: t(D.require('data/ruleset-choice').ruledBy('climate', 'SE') ? 'climate.life.open.count' : 'climate.life.open.count.country') }); out.push({ id: 'indicator', text: t('climate.life.open.indicator' + (d.basis ? '.' + d.basis : '')) }); if (!d.basis) say('energy');
      return out;
    }
    /** The basis as a dataset. @param {any} d build, with climate-limits' lines as `limit` @param {any} db @param {Record<string, Entry>} all entries @param {Array<{key: string, label: string}>} materials */
    function table(d, db, all, materials) {
      const col = (name, type, width) => ({ name, type, width, label: t('climate.dcol.' + name) }); const S = (k) => t('climate.life.section.' + k); const rows = [];
      for (const m of d.modules) {
        const note = basisOf(m) + (m.status === 'part' ? '; ' + t('climate.life.of', { n: i18n.formatNumber(m.rows), of: i18n.formatNumber(m.of) }) : '');
        rows.push([S(m.group[0] === 'D' ? 'beside' : 'modules'), nameOf(m.id), climate.round(m.value, 1), 'kg CO₂e', note]);
      }
      for (const g of d.groups) rows.push([S('groups'), g.group, climate.round(g.perArea, 2), 'kg CO₂e/m² BTA', g.whole ? null : t('climate.life.notwhole')]);
      rows.push([S('groups'), t('climate.life.sum'), climate.round(d.total.value, 1), 'kg CO₂e', d.total.whole ? null : t('climate.life.notwhole')]);
      rows.push([S('groups'), t('climate.life.sum'), climate.round(d.total.perArea, 2), 'kg CO₂e/m² BTA', d.total.whole ? null : t('climate.life.notwhole')]);
      for (const x of d.limit || []) rows.push([S('limit')].concat(x));
      for (const m of materials) { const e = all[m.key]; if (!e) continue;
        for (const [k, v] of Object.entries(e.values)) rows.push([S('data'), `${m.label}: ${nameOf(k)}`, v, `kg CO₂e/${t('impact.unit.' + e.unitId)}`, [t('climate.life.kind.' + e.kind), e.source, e.indicator, d.reasons.get(m.key) ? t('climate.life.why.' + d.reasons.get(m.key)) : ''].filter(Boolean).join('; ')]);
        if (e.life) rows.push([S('data'), `${m.label}: ${t('climate.life.life')}`, e.life, t('climate.life.years'), e.source || null]); }
      for (const x of d.given) rows.push([S('data'), `${x.name}: ${t('climate.life.life')}`, x.life, t('climate.life.years'), x.source || t('climate.life.nosource')]);
      for (const g of d.inModel) rows.push([S('model'), `${declaration.epdName(g.epd.source)}: ${nameOf(g.module)}`, g.epd.perUnit, `kg CO₂e/${g.epd.unitId ? t('impact.unit.' + g.epd.unitId) : g.epd.unit || '–'}`, [t('climate.material.elements', { n: i18n.formatNumber(g.elements) }), g.several ? t('climate.epd.several', { n: i18n.formatNumber(g.several) }) : '', g.entry.indicator, g.reason ? t('climate.life.why.' + g.reason) : ''].filter(Boolean).join('; ')]);
      for (const e of d.energy) rows.push([S('energy'), `${e.name || t('climate.life.energy.unnamed')}: ${t(e.out ? 'climate.life.energy.out' : 'climate.life.energy.in')}`, e.kwh, t('climate.life.kwh'), e.reason ? t('climate.life.why.' + e.reason) : `${i18n.formatNumber(e.factor, { maximumFractionDigits: 4 })} kg CO₂e/kWh; ${e.resource ? declaration.sourceOf({ db }).replace(/\.$/, '') : e.source}${e.carrier ? '; ' + t('climate.life.energy.from') : ''}`]);
      for (const x of d.standard) rows.push([S('own'), x.name, climate.round(x.gwp, 1), 'kg CO₂e', x.reason ? t('climate.life.why.' + x.reason) : t(`climate.${d.basis}.standard.text`, { area: i18n.formatNumber(d.heated) })]);
      for (const x of d.own) rows.push([S('own'), nameOf(x.module), x.amount, x.per === 'm2' ? 'kg CO₂e/m² BTA' : 'kg CO₂e', x.reason ? t('climate.life.why.' + x.reason) : `${t('climate.life.kind.' + x.kind)}; ${x.source}`]);
      for (const p of open(d)) rows.push([S('open'), p.text, null, null, null]);
      rows.push([S('source'), declaration.sourceOf({ db }), null, null, null], [S('source'), t('climate.life.about'), null, null, null]);
      return { columns: [col('avsnitt', 'text', 180), col('uppgift', 'text', 260), col('tal', 'number', 90), col('enhet', 'text', 110), col('text', 'text', 320)], rows };
    }
    return { YEARS, PHASES, MODULES, GROUPS, FIELDS, OWN, KINDS, UNITS, COUNTS, cleanEntry, entries, setEntry, keepLater, cleanChoice, choice, keep, mayStand, standing, livesOf, toldOf, modelOf, inScope, times, hinder, build, buildSteps, nameOf, basisOf, open, table };
  });
})();

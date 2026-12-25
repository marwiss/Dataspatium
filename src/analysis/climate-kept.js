// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the person has said of a model's materials for the climate tools, kept with the model itself (P-2490, P-2491, P-2510): in its `_meta` as
 * `climateValues`, so that a value for "Gips" in one project never counts in another, where the same name may be another product.
 *   - `epd`: material key → an environmental product declaration's value for A1–A3 (analysis/climate-declaration);
 *   - `life`: material key → the values of the other modules and the service life (analysis/climate-life);
 *   - `res`, `res:br18`, `res:co2data`: material key → the resource the person chose in Boverket's database, in BR18's tables and in CO2data ('' for none), and under
 *     keys of their own the share of a layer, what its rest is and a count (analysis/climate-composite);
 *   - `settled`: GlobalId → the category the person settled for an element, and GlobalId#layer → whether a surface layer counts;
 *   - `right`: a finding of analysis/climate-doubt → the person's reason that the figure is right, and which figure it was said of (P-2551);
 *   - `later`: the later stages of a declaration read out of its file (analysis/epd-fit), under the key of its value in the model.
 * The later stages are here since IFC has no place for it beside A1–A3: Pset_EnvironmentalImpactIndicators has one LifeCyclePhase, and an object
 * may not have two sets of the same name (IfcObject and IfcTypeObject, UniquePropertySetNames; IFC 4.3, read 2026-12-25; IfcOpenShell's
 * check of the schema's rules refuses it and its reader gives only the last of the two).
 * A viewing aid like the builder's name: an undo keeps it, and the history gets no line of it. It is a file's word, so it is cleaned when read.
 *
 * Until P-2490 the materials' values were kept in the browser for every model, until P-2510 the choices of resource, and until P-559 the settlements. Those left there do not count: `earlier` tells of them,
 * and the person takes them over to the model or throws them away.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-kept', ['data/datasets', 'platform/storage/idb', 'analysis/climate-composite'], (datasets, idb, composite) => {
    const KEY = 'climateValues';
    /** Where the browser had the values for every model. */
    const OLD = { epd: 'klimat:epd', life: 'klimat:livscykel:material', res: 'klimat:resurser', 'res:br18': 'klimat:resurser:br18', settled: 'klimat:kategorier' };
    const PARTS = ['epd', 'life', 'later', 'right']; const CHOICES = ['res', 'res:br18', 'res:co2data', 'settled'];
    /** Where the choices of a database are: `basis` (analysis/climate-source) for another than Boverket's. */ const partOf = (basis = '') => (basis ? 'res:' + basis : 'res');
    /** What the browser had of a part; a database that came after P-2510 never had anything there. @param {string} part @returns {Promise<Record<string, any>>} */
    const before = async (part) => { const key = OLD[/** @type {'epd'} */ (part)]; return key ? object(await idb.getSetting(key, null)) : {}; };
    const finite = (/** @type {any} */ v) => typeof v === 'number' && Number.isFinite(v);
    const text = (/** @type {any} */ v) => (typeof v === 'string' ? v : '').slice(0, 1000);
    const object = (/** @type {any} */ v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    /** A key of a declaration in the model holds in any model, since it is of the declaration and its value; every other is of a material here. */
    const isDeclaration = (/** @type {string} */ key) => key.startsWith('e:');
    const CLEAN = {
      epd: (/** @type {any} */ x) => Object.assign({ number: text(x.number), perUnit: finite(x.perUnit) ? x.perUnit : null, unitId: text(x.unitId), indicator: text(x.indicator), reviewed: x.reviewed === true, waste: x.waste === true }, text(x.name) ? { name: text(x.name) } : {}, x.file === true ? { file: true } : {}),
      life: (/** @type {any} */ x) => Object.assign({}, x),
      right: (/** @type {any} */ x) => ({ reason: text(x.reason), of: text(x.of) }),
      later: (/** @type {any} */ x) => ({ indicator: text(x.indicator), values: Object.fromEntries(Object.entries(object(x.values)).filter(([, v]) => finite(v))) }),
    };
    /** @param {any} v @returns {{epd: Record<string, any>, life: Record<string, any>, later: Record<string, any>, right: Record<string, {reason: string, of: string}>, res: Record<string, string>, 'res:br18': Record<string, string>, 'res:co2data': Record<string, string>, settled: Record<string, string>}} */
    const clean = (v) => /** @type {any} */ (Object.fromEntries(CHOICES.map((p) => [p, Object.fromEntries(Object.entries(object(object(v)[p])).filter(([, x]) => typeof x === 'string').map(([k, x]) => [k, text(x)]))]).concat(PARTS.map((p) => [p, Object.fromEntries(Object.entries(object(object(v)[p])).filter(([, x]) => x && typeof x === 'object').map(([k, x]) => [k, CLEAN[/** @type {'epd'} */ (p)](x)]))]))));
    /** What is kept with a model. @param {string} id */
    async function of(id) { return clean((await datasets.ensureOpen(id)).meta[KEY]); }

    /** One change at a time, so that two in the same moment both stand. @type {Promise<any>} */ let last = Promise.resolve();
    /** @param {string} id @param {(all: any) => void} fn @returns {Promise<any>} what is kept now */
    function change(id, fn) {
      const now = last.then(async () => { const all = await of(id); fn(all); await datasets.updateMeta(id, { [KEY]: all }, { quiet: true, later: true }); return all; });
      last = now.catch(() => {}); return now;
    }
    /** Keep one entry with the model; null forgets it. @param {string} id @param {'epd'|'life'|'later'|'right'} part @param {string} key @param {any} entry */
    const set = (id, part, key, entry) => change(id, (all) => { if (entry) all[part][key] = entry; else delete all[part][key]; });

    /** The person's choices of resource in a model: material key → resource id, '' for none. @param {string} id @param {string} [basis] @returns {Promise<Record<string, string>>} */
    const choices = async (id, basis) => (await of(id))[/** @type {'res'} */ (partOf(basis))];
    /** Choose for materials; null takes a choice back, so that the proposal applies again. @param {string} id @param {Record<string, string|number|null>} picks @param {string} [basis] @returns {Promise<Record<string, string>>} */
    const choose = (id, picks, basis) => put(id, partOf(basis), picks);
    /** @param {string} id @param {string} part @param {Record<string, string|number|null>} picks @returns {Promise<Record<string, string>>} */
    const put = async (id, part, picks) => (await change(id, (all) => { const to = all[part]; for (const [k, v] of Object.entries(picks || {})) { if (v === null || v === undefined) delete to[k]; else to[k] = String(v); } }))[part];
    /** What the person has settled in a model: GlobalId → category, GlobalId#layer → 'ingar' or 'ingar_inte'. @param {string} id @returns {Promise<Record<string, string>>} */
    const settled = async (id) => (await of(id)).settled;
    /** Settle elements and layers; null hands them back to the rules. @param {string} id @param {Record<string, string|null>} picks */
    const settle = (id, picks) => put(id, 'settled', picks);
    /** The settlements in the browser that are of these elements. @param {string[]} guids */
    async function settledBefore(guids) { const mine = new Set(guids); return Object.fromEntries(Object.entries(object(await idb.getSetting(OLD.settled, null))).filter(([k, v]) => typeof v === 'string' && mine.has(k.split('#')[0]))); }

    /**
     * What the browser had for every model, for the materials here that the model has nothing of the same kind for.
     * @param {string} id @param {string[]} keys the model's materials @param {string} [basis] the database whose choices are asked for
     * @param {string[]} [guids] the model's elements, for what was settled of them
     * @returns {Promise<{epd: Record<string, any>, life: Record<string, any>, res: Record<string, string>, settled: Record<string, string>, keys: string[], elements: number}>} `elements` how many the settlements are of
     */
    async function earlier(id, keys, basis, guids = []) {
      const own = await of(id); const out = { epd: {}, life: {}, res: {}, settled: {} }; const mine = keys.filter((k) => !isDeclaration(k)); const found = new Set();
      for (const part of /** @type {Array<'epd'|'life'>} */ (['epd', 'life'])) {
        const old = await before(part);
        for (const k of mine) if (old[k] && !own[part][k]) { out[part][/** @type {never} */ (k)] = /** @type {never} */ (old[k]); found.add(k); }
      }
      const part = /** @type {'res'} */ (partOf(basis)); const old = await before(part);
      for (const k of mine) {
        const all = composite.keysOf(k); if (all.some((x) => typeof own[part][x] === 'string')) continue;
        for (const x of all) if (typeof old[x] === 'string') { out.res[/** @type {never} */ (x)] = /** @type {never} */ (old[x]); found.add(k); }
      }
      out.settled = Object.fromEntries(Object.entries(await settledBefore(guids)).filter(([k]) => typeof own.settled[k] !== 'string'));
      return Object.assign(out, { keys: mine.filter((k) => found.has(k)), elements: new Set(Object.keys(out.settled).map((k) => k.split('#')[0])).size });
    }
    /** Whether the browser has anything left at all, which is quick to know: most have not. @returns {Promise<{settled: boolean, materials: boolean}>} */
    async function anyLeft() { const has = async (/** @type {string} */ part) => Object.keys(object(await idb.getSetting(OLD[/** @type {'epd'} */ (part)], null))).length > 0; const [settledLeft, ...of] = await Promise.all(['settled', 'epd', 'life', 'res', 'res:br18'].map(has)); return { settled: settledLeft, materials: of.includes(true) }; }
    /** Take them over to the model. @param {string} id @param {string[]} keys @param {string} [basis] @param {string[]} [guids] */
    async function adopt(id, keys, basis, guids) { const was = await earlier(id, keys, basis, guids); await change(id, (all) => { Object.assign(all.epd, was.epd); Object.assign(all.life, was.life); Object.assign(all[partOf(basis)], was.res); Object.assign(all.settled, was.settled); }); }
    /** Throw them away for good; the choices only of the one database. @param {string[]} keys @param {string} [basis] @param {string[]} [guids] */
    async function forget(keys, basis, guids = []) {
      const gone = keys.filter((k) => !isDeclaration(k)).flatMap(composite.keysOf);
      const without = (/** @type {string} */ part, /** @type {string[]} */ list) => idb.changeSetting(OLD[/** @type {'epd'} */ (part)], {}, (/** @type {any} */ was) => { const all = Object.assign({}, was); for (const k of list) delete all[k]; return all; });
      if (gone.length) for (const part of ['epd', 'life', partOf(basis)]) if (part in OLD) await without(part, gone);
      const old = Object.keys(await settledBefore(guids)); if (old.length) await without('settled', old);
    }
    return { KEY, isDeclaration, of, set, choices, choose, settled, settle, earlier, anyLeft, adopt, forget };
  });
})();

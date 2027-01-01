// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The energy performance number Etal and the specific electric power Pel by BFS 2026:9 (P-387; Energi in Analysera): from the
 * energy delivered per carrier and the highest electric power, which an energy balance calculation or a measurement gives and the
 * person writes, the temperature-controlled area and the municipality. The app makes no energy balance here: it weighs, divides and
 * compares, and says what is missing. Without every input it compares nothing.
 *
 * Sources, read 2026-12-23: BFS 2026:9 (decided 2026-08-25, in force 2026-10-01; BBR may be applied to matters before 2027-10-01)
 * 1 kap. 3 § (no rules under 50 m²), 7–13 §§ (Etal), 15–17 §§ (Pel), 2 kap. 2–3 and 5 §§, bilaga 1 (weights and typical values),
 * bilaga 2 tabell 1–3 and 5 (limits, weighted by area in a building of several categories) and bilaga 3 (Fgeo); BFS 2026:14 and
 * 2026:16 (tabell 2 for new buildings owned by public bodies from 2028-01-01 and for every new building from 2030-01-01; tabell 7 for
 * standing buildings of premises from 2030-01-01, lower by 2026:17 from 2033-01-01) and 2026:15, all four read 2027-01-01; Boverket's
 * Konsekvensutredning BFS 2026:9, 5.2.4 and 5.2.6 (the number is not divided by Fgeo; it is on the limit's side) and Boverket's
 * guidance Beräkning av byggnadens energianvändning. BFS 2026:13 (2 kap. 10 §, P-368): solar technology in new buildings with large
 * premises, by the day of the case.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/energy-number', ['platform/storage/idb', 'data/rulesets'], (idb, rulesets) => {
    /** The figures of BFS 2026:9 (data/rulesets): the weights, Etal's limit a + b · Fgeo per table and category, Pel's, and the least area. */
    const { weights: WEIGHTS, etal: LIMITS, pel: POWER, smallest: SMALLEST, solar: SOLAR, zero: ZERO, standing: STANDING, solarAltered, solarOwned, solarCooled } = rulesets.valuesOf('se-energy-bfs2026');
    const CARRIERS = Object.keys(WEIGHTS);
    const CATEGORIES = ['house', 'multi', 'office', 'education', 'hospital', 'lodging', 'sport', 'retail', 'other'];
    /** Bilaga 1 tabell 2–10: the winter's and the summer's indoor temperature (°C), outdoor air (l/s m²), inner loads (W/m²), hot water (kWh/m² year). */
    const TYPICAL = {
      house: { table: 2, winter: 21, summer: null, air: 0.35, load: 3.7, water: 20 }, multi: { table: 3, winter: 21, summer: null, air: 0.35, load: 3.7, water: 25 },
      office: { table: 4, winter: 21, summer: 23, air: 0.43, load: 4.6, water: 4 }, education: { table: 5, winter: 21, summer: 24, air: 0.84, load: 5.4, water: 7 },
      hospital: { table: 6, winter: 22, summer: 24, air: 1.8, load: 7.3, water: 17 }, lodging: { table: 7, winter: 22, summer: 24, air: 1.4, load: 7, water: 24 },
      sport: { table: 8, winter: 20, summer: null, air: 0.88, load: 7.1, water: 17 }, retail: { table: 9, winter: 20, summer: 23, air: 1.1, load: 7.9, water: 10 },
      other: { table: 10, winter: 15, summer: null, air: 0.1, load: 2.1, water: 5 },
    };
    const KEY = 'analysis.energyNumber';

    /** @type {Promise<any>|null} */ let loaded = null;
    /** The municipalities' Fgeo and the places' design winter temperatures. @returns {Promise<{fgeo: Record<string, number>, dvut: any[][]}>} */
    function tables() {
      if (!loaded) loaded = D.assets.loadText('presets/energi/sverige.json').then((s) => JSON.parse(s)).catch((err) => { loaded = null; throw err; });
      return loaded;
    }
    const num = (v, signed = false) => { if (v === null || v === undefined || String(v).trim() === '') return null; const n = Number(String(v).replace(/[\s\u00a0]/g, '').replace(',', '.')); return Number.isFinite(n) && (signed || n >= 0) ? n : null; };

    const isHome = (/** @type {string} */ category) => category === 'house' || category === 'multi';
    /** Table 7's row for a day: the one that holds, or the first to come. @param {string} [day] */
    const standingOf = (day) => STANDING.filter((/** @type {any} */ x) => day && day >= x.from).pop() || STANDING[0];
    /** The table a case of the day goes by: a new building's 1 gives way to 2, first for public bodies (2 kap. 3 §). @param {{table: number, owned?: boolean}} input @param {string} day */
    const tableOn = ({ table, owned }, day) => (table === 1 && day && day >= (owned ? ZERO.owned : ZERO.all) ? 2 : table);
    /** Etal's limit for one category. @param {number} table @param {string} category @param {number} area Atemp, m² @param {number} fgeo @param {string} [day] the case's, which table 7 goes by */
    function limitOf(table, category, area, fgeo, day) {
      if (table === 7) { const [c, d] = standingOf(day)[isHome(category) ? 'home' : category]; return c + d * fgeo; }
      const l = LIMITS[table][category];
      const [a, b] = category === 'house' ? l[area < 90 ? 0 : area < 130 ? 1 : 2] : l;
      return a + b * fgeo;
    }
    /** Pel's limit for one category. @param {string} category @param {number} area Atemp, m² @param {number} fgeo */
    function powerLimitOf(category, area, fgeo) {
      const [a, b] = POWER[category];
      return a + b * (category === 'house' && area < 130 ? 130 / area : 1) * fgeo;
    }
    /** The dwellings' area. @param {Array<{category: string, area: number}>} parts */
    const homesOf = (parts) => parts.filter((p) => isHome(p.category) && p.area > 0).reduce((s, p) => s + p.area, 0);
    /** A limit weighted by the parts' areas. @param {Array<{category: string, area: number}>} parts @param {(p: {category: string, area: number}) => number} of */
    const weighted = (parts, of) => { const sum = parts.reduce((s, p) => s + p.area, 0); return sum > 0 ? parts.reduce((s, p) => s + of(p) * p.area, 0) / sum : null; };

    /**
     * Etal and Pel with their limits.
     * @param {{parts: Array<{category: string, area: number}>, table: number, day?: string, fgeo: number|null, energy: Record<string, any>, power: any, typical: boolean}} input
     *   `energy`: kWh a year delivered per carrier for heating, comfort cooling, hot water, ventilation and fixed lighting in common
     *   spaces, a blank one not told; `power`: kW; `typical`: the figures are for a normal year and the category's typical use
     * @returns {{atemp: number, etal: number|null, limit: number|null, pel: number|null, powerLimit: number|null, blank: string[], missing: string[], missingPower: string[],
     *   verdict: 'missing'|'exempt'|'homes'|'fossil'|'within'|'over', powerVerdict: 'none'|'missing'|'exempt'|'within'|'over'}} `blank`: carriers not told, counted as none; `homes`: table 7 is for no dwelling house, and asks nothing of the power
     */
    function evaluate(input) {
      const parts = input.parts.filter((p) => p.area > 0);
      const atemp = parts.reduce((s, p) => s + p.area, 0);
      const told = CARRIERS.filter((c) => num(input.energy[c]) !== null);
      const etal = atemp > 0 && told.length ? told.reduce((s, c) => s + /** @type {number} */ (num(input.energy[c])) * WEIGHTS[c], 0) / atemp : null;
      const kw = num(input.power); const pel = atemp > 0 && kw !== null ? kw * 1000 / atemp : null;
      const f = input.fgeo;
      const limit = f && atemp > 0 ? weighted(parts, (p) => limitOf(input.table, p.category, p.area, f, input.day)) : null;
      const standing = input.table === 7; const powerLimit = f && atemp > 0 && !standing ? weighted(parts, (p) => powerLimitOf(p.category, p.area, f)) : null;
      const common = (atemp > 0 ? [] : ['atemp']).concat(f ? [] : ['fgeo'], input.typical ? [] : ['typical']);
      const missing = common.concat(told.length ? [] : ['energy']); const missingPower = common.concat(pel === null ? ['power'] : []);
      const exempt = atemp > 0 && atemp < SMALLEST;
      const verdict = exempt ? 'exempt' : standing && homesOf(parts) > atemp / 2 ? 'homes' : missing.length ? 'missing' : input.table < 3 && Number(num(input.energy.fossil)) > 0 ? 'fossil' : /** @type {number} */ (etal) <= /** @type {number} */ (limit) + 1e-9 ? 'within' : 'over';
      const powerVerdict = standing ? 'none' : exempt ? 'exempt' : missingPower.length ? 'missing' : /** @type {number} */ (pel) <= /** @type {number} */ (powerLimit) + 1e-9 ? 'within' : 'over';
      return { atemp, etal, limit, pel, powerLimit, blank: CARRIERS.filter((c) => !told.includes(c)), missing, missingPower, verdict, powerVerdict };
    }

    /**
     * Where solar technology is asked for on the day of the case, by the premises' area; dwellings are no premises. 2 kap. 10 § (BFS
     * 2026:13) a new building, where dwellings with comfort cooling count from 2030; 4 kap. 3 § a standing one owned by a public body, and
     * 3 kap. 3 b § one that is altered (BFS 2026:14 and 2026:15), both where premises are more than half of it.
     * @param {{parts: Array<{category: string, area: number}>, table: number, owned?: boolean}} input @param {string} day
     * @returns {{state: 'may'|'must'|'cooled'|'owned'|'altered', area: number, limit: number, act?: string}|null} `may`: the older provisions may still be applied; `cooled`: when enough of the dwellings are cooled; null: nothing is asked
     */
    function solarOf(input, day) {
      if (!day || day < SOLAR.from) return null;
      const all = input.parts.reduce((s, p) => s + Math.max(0, p.area), 0); const homes = homesOf(input.parts); const area = all - homes;
      if (input.table < 3) return area > SOLAR.area ? { state: day < SOLAR.must ? 'may' : 'must', area, limit: SOLAR.area } : day >= solarCooled && all > SOLAR.area && homes ? { state: 'cooled', area: all, limit: SOLAR.area } : null;
      if (area <= homes) return null;
      const own = input.owned && solarOwned.filter((/** @type {any[]} */ x) => day >= x[0]).pop();
      if (own && area > own[1]) return { state: 'owned', area, limit: own[1], act: own[2] };
      return input.table === 3 && day >= solarAltered && area > SOLAR.area ? { state: 'altered', area, limit: SOLAR.area } : null;
    }

    /**
     * The answer as a table: what was put in, what it gives, the limits and where each comes from.
     * @param {any} input evaluate's input with `atempFrom` ('model'|'typed') and `municipality` @param {ReturnType<typeof evaluate>} got @param {(key: string, p?: any) => string} t
     * @returns {{columns: Array<{name: string, type: string, label: string}>, rows: any[][]}}
     */
    function tableOf(input, got, t) {
      const r1 = (v) => (v === null ? null : Math.round(v * 10) / 10);
      const rows = [];
      const add = (what, value, unit, source) => rows.push([what, value, unit, source]);
      for (const p of input.parts.filter((x) => x.area > 0)) add(`${t('energy.n.atemp')}, ${t('energy.n.category.' + p.category)}`, r1(p.area), 'm²', t('energy.n.from.' + input.atempFrom));
      add('Fgeo', input.fgeo || null, '', `${input.municipality ? input.municipality + ', ' : ''}BFS 2026:9 bilaga 3`);
      for (const c of CARRIERS) if (num(input.energy[c]) !== null) add(t('energy.n.carrier.' + c), num(input.energy[c]), 'kWh', `${t('energy.n.from.typed')}, ${t('energy.n.weight')} ${D.require('ui/i18n').formatNumber(WEIGHTS[c], { maximumFractionDigits: 3 })} (bilaga 1 tabell 1)`);
      add(t('energy.n.etal'), r1(got.etal), 'kWh/m²', '1 kap. 7 §');
      add(t('energy.n.etal.limit'), r1(got.limit), 'kWh/m²', `bilaga 2 tabell ${input.table}`);
      if (num(input.power) !== null) add(t('energy.n.power'), num(input.power), 'kW', t('energy.n.from.typed'));
      add(t('energy.n.pel'), r1(got.pel), 'W/m²', '1 kap. 15 §');
      if (got.powerVerdict !== 'none') add(t('energy.n.pel.limit'), r1(got.powerLimit), 'W/m²', 'bilaga 2 tabell 5');
      for (const p of input.parts.filter((x, i, a) => x.area > 0 && a.findIndex((y) => y.category === x.category) === i)) {
        const y = TYPICAL[p.category]; const src = `bilaga 1 tabell ${y.table}`; const name = t('energy.n.category.' + p.category);
        add(`${t('energy.n.typical.winter')}, ${name}`, y.winter, '°C', src);
        if (y.summer !== null) add(`${t('energy.n.typical.summer')}, ${name}`, y.summer, '°C', src);
        add(`${t('energy.n.typical.air')}, ${name}`, y.air, 'l/s m²', src); add(`${t('energy.n.typical.load')}, ${name}`, y.load, 'W/m²', src);
        add(`${t('energy.n.typical.water')}, ${name}`, Math.round(y.water * p.area), 'kWh', src);
      }
      return { columns: [['storhet', 'text'], ['varde', 'number'], ['enhet', 'text'], ['kalla', 'text']].map(([name, type]) => ({ name, type, label: t('energy.n.col.' + name) })), rows };
    }

    /** The answer in words: each verdict, what is missing and what was taken for none. @param {any} input evaluate's, with `asked` the table chosen @param {ReturnType<typeof evaluate>} got @param {(key: string, p?: any) => string} t @param {(v: number|null, d: number) => string} n */
    function noteOf(input, got, t, n) {
      const list = (keys) => keys.map((k) => t('energy.n.missing.' + k)).join(', ');
      if (got.verdict === 'exempt') return [t('energy.n.exempt'), t('energy.n.source')].join(' ');
      return [
        t('energy.n.verdict.' + got.verdict, { etal: n(got.etal, 1), limit: n(got.limit, 1), missing: list(got.missing) }),
        input.asked && input.asked !== input.table ? t('energy.n.zero.' + (input.day >= ZERO.all ? 'all' : 'owned')) : '',
        input.table === 7 ? [t('energy.n.standing.' + (input.day >= STANDING[1].from ? 'last' : input.day >= STANDING[0].from ? 'now' : 'coming')), t('energy.n.standing.not')].join(' ') : '',
        got.powerVerdict === 'none' ? '' : t('energy.n.power.' + got.powerVerdict, { pel: n(got.pel, 1), limit: n(got.powerLimit, 1), missing: list(got.missingPower) }),
        got.etal !== null && got.blank.length ? t('energy.n.blank', { names: got.blank.map((c) => D.inline(t('energy.n.carrier.' + c))).join(', ') }) : '',
        t('energy.n.caveat'), t('energy.n.source')].filter(Boolean).join(' ');
    }

    /** What the person wrote for a model, kept in the browser. @param {string} id @returns {Promise<any>} */
    async function kept(id) { const all = (await idb.getSetting(KEY, null)) || {}; return Object.assign({ category: 'house', other: '', otherArea: '', table: 1, municipality: '', atemp: '', energy: {}, power: '', typical: false, owned: false, bridges: '' }, all[id] || {}); }
    /** @param {string} id @param {any} values */
    async function keep(id, values) { await idb.changeSetting(KEY, {}, (all) => Object.assign({}, all, { [id]: values })); }

    return { WEIGHTS, CARRIERS, CATEGORIES, TYPICAL, LIMITS, POWER, SMALLEST, SOLAR, tables, num, tableOn, limitOf, powerLimitOf, evaluate, solarOf, tableOf, noteOf, kept, keep };
  });
})();

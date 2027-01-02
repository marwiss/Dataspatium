// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The difference between the energy measured and the energy simulated, by the month and the year (P-3339), from the series of
 * data/consumption: for the same building or meter and the same kind, electricity or heat, in kWh. The difference is the measured less the
 * simulated, in per cent of the simulated. A year is told by its own values where both have one, else by the months that both have, and
 * the months that one of them lacks are named and left out. Nothing says what is good or bad. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/energy-difference', [], () => {
    const ENERGY = ['Electricity', 'Heat']; const SIDES = /** @type {Record<string, 'measured'|'simulated'>} */ ({ MEASURED: 'measured', SIMULATED: 'simulated' });
    const round = (/** @type {number} */ v, /** @type {number} */ by = 10) => Math.round(v * by) / by;
    /** @typedef {{measured: number, simulated: number, difference: number, percent: number|null}} Figures percent: null where nothing was simulated */
    /** @typedef {{month: string, lacks: 'measured'|'simulated'|'sure'}} Gap a month not counted: what it lacks, or `sure` where a side has two values for it */
    /** @returns {Figures} */
    const figures = (/** @type {number} */ measured, /** @type {number} */ simulated) => ({ measured: round(measured), simulated: round(simulated), difference: round(measured - simulated), percent: simulated ? round((measured - simulated) / simulated * 100) : null });
    /**
     * @param {any[]} histories data/consumption's `load`
     * @returns {Array<{key: string, name: string, kind: string, months: Array<{month: string} & Figures>, years: Array<{year: number, by: 'year'|'month', counted: number, left: Gap[]} & Figures>, alone: Array<{year: number, side: 'measured'|'simulated'|'both'}>}>}
     *   counted: the months in a year told by them, 12 for a year's own value; alone: the years that cannot be compared, with the side that has values (`both`: no month in common, or a year on one side and months on the other)
     */
    function compare(histories) {
      const places = new Map();
      for (const h of histories) for (const s of h.series) {
        const side = SIDES[s.origin]; if (!side || s.finer || !ENERGY.includes(s.kind) || !['kWh', 'GJ'].includes(s.unit)) continue;
        const of = h.on.map((/** @type {any} */ x) => x.guid || String(x.id)).sort().join(' ') || h.guid; const key = s.kind + ' ' + of;
        if (!places.has(key)) places.set(key, { key, name: h.on.map((/** @type {any} */ x) => x.name).filter(Boolean).join(', ') || h.name, kind: s.kind, measured: new Map(), simulated: new Map(), twice: new Set() });
        const p = places.get(key); const by = s.unit === 'GJ' ? 1 / 0.0036 : 1;
        for (const [at, value] of [...s.values.map((/** @type {any} */ v) => [String(v.year), v.value]), ...(s.months || []).map((/** @type {any} */ v) => [v.month, v.value])]) {
          // Two series that say different things of the same time: neither is chosen.
          if (p[side].has(at) && Math.abs(p[side].get(at) - value * by) > 1e-6 * Math.abs(value * by)) p.twice.add(at); p[side].set(at, value * by);
        }
      }
      return Array.from(places.values()).filter((p) => p.measured.size && p.simulated.size).map((p) => {
        const all = Array.from(new Set([...p.measured.keys(), ...p.simulated.keys()])).sort(); const shared = (/** @type {string} */ at) => p.measured.has(at) && p.simulated.has(at) && !p.twice.has(at); const two = (/** @type {string} */ at) => figures(p.measured.get(at), p.simulated.get(at));
        const months = all.filter((at) => at.length > 4 && shared(at)).map((month) => Object.assign({ month }, two(month))); const years = /** @type {any[]} */ ([]); const alone = /** @type {any[]} */ ([]);
        for (const year of Array.from(new Set(all.map((at) => at.slice(0, 4)))).sort()) {
          if (shared(year)) { years.push(Object.assign({ year: Number(year), by: 'year', counted: 12, left: [] }, two(year))); continue; }
          const own = all.filter((at) => at.length > 4 && at.startsWith(year)); const both = own.filter(shared); const sum = (/** @type {Map<string, number>} */ m) => both.reduce((n, at) => n + Number(m.get(at)), 0);
          if (both.length) years.push(Object.assign({ year: Number(year), by: 'month', counted: both.length, left: own.filter((at) => !shared(at)).map((month) => ({ month, lacks: p.twice.has(month) ? 'sure' : p.measured.has(month) ? 'simulated' : 'measured' })) }, figures(sum(p.measured), sum(p.simulated))));
          else { const has = (/** @type {Map<string, number>} */ m) => Array.from(m.keys()).some((at) => at.startsWith(year)); alone.push({ year: Number(year), side: has(p.measured) && has(p.simulated) ? 'both' : has(p.measured) ? 'measured' : 'simulated' }); }
        }
        return { key: p.key, name: p.name, kind: p.kind, months, years, alone };
      });
    }
    return { ENERGY, compare };
  });
})();

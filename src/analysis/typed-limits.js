// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Quantities that no model holds, held against the figures Finland's decrees give for them (P-1713): the renewed ventilation and
 * heating of an altered building (4/13 § 5 as amended by 2/17, 869/2026 § 5), what parts rooms of different warmth (1010/2017 § 28,
 * 868/2026 § 32) and a floor on ground with floor heating (868/2026 § 32). The figures stand in data/rulesets (`systems`, `between`).
 * Only what the person has written is answered, each figure by itself. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/typed-limits', ['analysis/energy-frame'], (frames) => {
    const { num } = frames; const EPS = 1e-9;
    /** @typedef {{id: string, value: number|null, limit: number, least: boolean, unit: string, digits: number, state: 'missing'|'ok'|'over'|'low'|'judge'}} Line */
    /** @returns {Line} */
    const line = (id, value, limit, least, unit, digits) => ({ id, value, limit, least, unit, digits, state: value === null ? 'missing' : least ? (value < limit - EPS ? 'low' : 'ok') : value > limit + EPS ? 'over' : 'ok' });
    const FAN = 'kW/(m³/s)'; const U = 'W/(m²K)';
    /** The fields of the systems and of the rooms, in the order they are shown, with their units. */
    const SYSTEMS = [['back', '%'], ['supply', FAN], ['exhaust', FAN], ['air', FAN], ['generation', ''], ['distribution', '%'], ['aid', 'kWh/m²']]; const BETWEEN = [['half.part', U], ['half.opening', U], ['cold.part', U], ['cold.door', U]];

    /**
     * The renewed systems. The act asks for the generation's yearly efficiency over the distribution's, and that "the generation's or the
     * distribution's" is at least 0.73: when only one of them is, a person says whether that is the one renewed.
     * @param {any} rules a set's `change.systems` @param {any} input { back %, supply, exhaust, air, pump, generation (% or a pump's factor), distribution %, aid } @returns {Line[]}
     */
    function systemsOf(rules, input) {
      const out = /** @type {Line[]} */ ([]); const back = num(input.back); if (back !== null) out.push(line('back', back, rules.back * 100, true, '%', 0));
      for (const k of ['supply', 'exhaust', 'air']) { const v = num(input[k]); if (v !== null) out.push(line(k, v, rules[k], false, FAN, 2)); }
      const pump = !!input.pump; const made = num(input.generation); const spread = num(input.distribution);
      if (made !== null || spread !== null) {
        const both = made !== null && !!spread; const g = pump || made === null ? made : made / 100; const d = spread === null ? null : spread / 100;
        out.push(line(pump ? 'pump' : 'ratio', both ? Number(g) / Number(d) : null, pump ? rules.pump : rules.ratio, true, '', 2));
        if (both) { const worst = line('each', Math.min(Number(g), Number(d)), rules.least, true, '', 2); if (worst.state === 'low' && Math.max(Number(g), Number(d)) >= rules.least - EPS) worst.state = 'judge'; out.push(worst); }
      }
      const aid = num(input.aid); if (aid !== null) out.push(line('aid', aid, rules.aid, false, 'kWh/m²', 1));
      return out;
    }
    /**
     * What parts the rooms, and the heated floor. @param {any} rules a set's `between` @param {any} input { 'half.part' …, heated } @param {{elements: any[]}} env the envelope, for the floor
     * @param {{cabin: boolean, ground: boolean}} at a holiday home has no limit towards half-warm rooms, and the floor's is for one on ground @returns {Line[]}
     */
    function betweenOf(rules, input, env, at) {
      const out = /** @type {Line[]} */ ([]);
      for (const [id] of BETWEEN) { const [group, key] = id.split('.'); const v = num(input[id]); if (v !== null && !(at.cabin && group === 'half')) out.push(line(id, v, rules[group][key], false, U, 3)); }
      if (rules.heated && input.heated && at.ground) { const floors = env.elements.filter((e) => e.part === 'floor'); out.push(line('heated', floors.length && floors.every((e) => e.u !== null) ? Math.max(...floors.map((e) => e.u)) : null, rules.heated, false, U, 3)); }
      return out;
    }
    const round = (v, d) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);
    /** The lines as rows of the view's table. @param {Line[]} lines @param {string} source @param {(key: string, p?: any) => string} t */
    const rowsOf = (lines, source, t) => lines.flatMap((x) => { const what = t('energy.s.' + x.id); return [[what, round(x.value, x.digits), x.unit, t(x.id === 'heated' ? 'energy.l.from.model' : 'energy.n.from.typed')], [t(x.least ? 'energy.s.least' : 'energy.a.limit', { what }), round(x.limit, x.digits), x.unit, source]]; });
    /** The lines in words. @param {Line[]} lines @param {(key: string, p?: any) => string} t @param {(v: number|null) => string} n */
    const noteOf = (lines, t, n) => lines.map((x) => t({ ok: 'energy.a.ok', over: 'energy.a.over', low: 'energy.s.low', judge: 'energy.s.judge', missing: 'energy.s.missing.' + (x.id === 'heated' ? 'heated' : 'ratio') }[x.state], { what: t('energy.s.' + x.id), value: n(x.value), limit: n(x.limit), over: n(x.limit) })).join(' ');
    return { SYSTEMS, BETWEEN, systemsOf, betweenOf, rowsOf, noteOf };
  });
})();

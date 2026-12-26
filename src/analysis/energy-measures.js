// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Norway's energy measures for dwellings (P-1689): the way of TEK17 § 14-2 annet ledd beside the energy frame, the table of § 14-5 fjerde ledd
 * for outer walls of log (laft), and the least level of § 14-3 that always holds. The figures stand in data/rulesets (`measures`).
 *
 * The mean U of the walls, the roof, the floors and the openings and the share of the openings come from the model (analysis/energy); the
 * person gives the heated BRA and what a model has no property for. A measure may be left when the heat loss of the building does not grow,
 * which is counted by NS 3031, a licensed standard, and not by the app: so a measure that is missed is said as left, and only one
 * under the least level fails. Pure but for `current`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/energy-measures', ['data/ruleset-choice', 'analysis/energy-frame'], (choice, frames) => {
    const { num } = frames; const EPS = 1e-9; const KINDS = ['small', 'flats', 'cabin']; const LOGS = ['8', '6', 'less'];
    /** The measures in the act's order, with the unit of each. */
    const ORDER = /** @type {[string, string][]} */ ([['log', '″'], ['wall', 'W/(m²K)'], ['roof', 'W/(m²K)'], ['floor', 'W/(m²K)'], ['opening', 'W/(m²K)'], ['share', '%'], ['back', '%'], ['sfp', 'kW/(m³/s)'], ['leak', '1/h'], ['bridge', 'W/(m²K)']]);
    const LEAST = ['log', 'back']; const PARTS = /** @type {Record<string, string[]>} */ ({ wall: ['wall'], roof: ['roof'], floor: ['floor'], opening: ['window', 'door', 'curtainwall'] });
    /** The rules in effect, or null in a country without them. @returns {{set: any, rules: any}|null} */
    function current() { const { set } = choice.figures('energy'); return set && set.values && set.values.measures ? { set, rules: set.values.measures } : null; }

    /**
     * Which table holds. @param {any} rules @param {any} input @returns {{mode: 'choose'|'area'|'exempt'|'least'|'table'|'laft', table: any, least: any, source: string}}
     */
    function tableFor(rules, input) {
      const { kind } = input; const area = num(input.area) || null; const laft = !!input.laft; const least = laft ? rules.leastLaft : rules.least;
      if (!KINDS.includes(kind)) return { mode: 'choose', table: {}, least: {}, source: '' };
      if (kind === 'cabin' && !area) return { mode: 'area', table: {}, least: {}, source: '' };
      if (kind === 'cabin' && Number(area) <= rules.cabin.none) return { mode: 'exempt', table: {}, least: {}, source: rules.laftSource };
      const small = kind === 'cabin' && Number(area) <= rules.cabin.small;
      if (laft) return { mode: 'laft', table: small ? rules.laftCabin : rules.laft, least, source: rules.laftSource };
      if (small) return { mode: 'least', table: {}, least, source: rules.leastSource };
      return { mode: 'table', table: Object.assign({}, rules.table, { bridge: rules.bridge[kind] }), least, source: rules.source };
    }
    /**
     * @param {any} rules a set's `measures` @param {{elements: any[], unknown: number}} env @param {any} input { kind, area, laft, log, back, sfp, leak, bridge }
     * @returns {{mode: string, source: string, rows: Array<{id: string, unit: string, value: number|null, limit: number|null, least: number|null, model: boolean, state: 'ok'|'left'|'below'|'missing'}>, state: 'choose'|'area'|'exempt'|'below'|'missing'|'open'|'left'|'ok'}}
     */
    function evaluate(rules, env, input) {
      const { mode, table, least, source } = tableFor(rules, input); const area = num(input.area) || null;
      const here = (id) => env.elements.filter((e) => PARTS[id].includes(e.part)); const sized = (list) => list.length && list.every((e) => e.area > 0); const sum = (list) => list.reduce((s, e) => s + e.area, 0);
      const valueOf = (id) => {
        if (PARTS[id]) { const list = here(id); return sized(list) && list.every((e) => e.u !== null) ? list.reduce((s, e) => s + e.u * e.area, 0) / sum(list) : null; }
        if (id === 'share') { const list = here('opening'); return area && env.elements.length && list.every((e) => e.area > 0) ? 100 * sum(list) / area : null; }
        if (id === 'log') return input.log === 'less' ? 0 : num(input.log);
        const v = num(input[id]); return id === 'back' && v !== null && v > 100 ? null : v;
      };
      const rows = /** @type {any[]} */ (ORDER.filter(([id]) => table[id] !== undefined || least[id] !== undefined).map(([id, unit]) => {
        const value = valueOf(id); const limit = table[id] === undefined ? null : table[id]; const floor = least[id] === undefined ? null : least[id];
        const misses = (to) => to !== null && (LEAST.includes(id) ? Number(value) < to - EPS : Number(value) > to + EPS);
        return { id, unit, value, limit, least: floor, model: !!PARTS[id] || id === 'share', state: value === null ? 'missing' : misses(floor) ? 'below' : misses(limit) ? 'left' : 'ok' };
      }));
      const some = (state, model) => rows.some((x) => x.state === state && (model === undefined || x.model === model));
      // What the model does not say of an element may change the means, but not what the person has written.
      const state = !rows.length ? mode : some('below', false) || (some('below') && !env.unknown) ? 'below' : some('missing') ? 'missing' : env.unknown ? 'open' : some('left') ? 'left' : 'ok';
      return { mode, source, rows, state: /** @type {any} */ (state) };
    }

    const r = (v, d) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);
    /** The measures as a table. @param {any} rules @param {ReturnType<typeof evaluate>} got @param {(key: string, p?: any) => string} t */
    const tableOf = (rules, got, t) => ({ columns: [['atgard', 'text'], ['varde', 'number'], ['enhet', 'text'], ['krav', 'number'], ['minimikrav', 'number'], ['klarar', 'text'], ['kalla', 'text']].map(([name, type]) => ({ name, type, label: t('energy.m.col.' + name) })),
      rows: got.rows.map((x) => [t('energy.m.r.' + x.id), r(x.value, x.unit === '%' || x.unit === '″' ? 1 : 3), x.unit, x.limit, x.least, x.state === 'missing' ? '' : t('energy.m.is.' + x.state), [t(x.model ? 'energy.l.from.model' : 'energy.n.from.typed'), got.source, x.least === null || got.mode === 'least' ? '' : rules.leastSource].filter(Boolean).join(', ')]) });
    /** The answer in words. @param {ReturnType<typeof evaluate>} got @param {number} unknown @param {(key: string, p?: any) => string} t @param {(v: number) => string} n */
    function noteOf(got, unknown, t, n) {
      const names = (state) => got.rows.filter((x) => x.state === state).map((x) => { return D.inline(t('energy.m.r.' + x.id), (s) => s.charAt(0).toLowerCase() + s.slice(1)); }).join('; ');
      return [t(`energy.m.state.${got.state === 'ok' && got.mode === 'least' ? 'least' : got.state}`, { below: names('below'), left: names('left'), missing: names('missing') }), got.state === 'below' && names('missing') ? t('energy.m.also.missing', { missing: names('missing') }) : '',
        unknown && got.rows.length ? t('energy.unknown', { n: n(unknown) }) : '', got.rows.length && got.mode !== 'table' ? t('energy.m.mode.' + got.mode) : '', t('energy.m.note')].filter(Boolean).join(' ');
    }
    return { KINDS, LOGS, current, tableFor, evaluate, tableOf, noteOf };
  });
})();

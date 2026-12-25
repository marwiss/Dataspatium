// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The design loss of a new building's envelope and its airtightness by Denmark's and the Faroes' rules (P-1690, P-1691): BR18 § 264, at most
 * 12 + 6/E + 300/A watts per m² of heated floor, and BK17 7.2.1 stk. 8, at most 4, 5 or 6 watts per m² of envelope without the windows and
 * doors; BR18 § 263 and BK17 7.2.1 stk. 4 on the air that leaks at 50 Pa. The figures stand in data/rulesets (`transmission`).
 *
 * The app measures the envelope and reads each element's U in the model (analysis/energy). Both acts count by DS 418, a licensed standard:
 * its temperatures are not in the app, so the person writes them, and the linear losses, which a model has no property for. Nothing is
 * judged while a figure is missing. Pure but for `current`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/transmission-loss', ['data/ruleset-choice', 'analysis/energy-frame'], (choice, frames) => {
    const { num } = frames; const EPS = 1e-9; const OPENINGS = ['window', 'door', 'curtainwall'];
    /** A temperature, which may be under zero. @param {any} v @returns {number|null} */
    const signed = (v) => { const s = String(v === null || v === undefined ? '' : v).trim().replace(/^[−–]/, '-'); const n = num(s.replace(/^-/, '')); return n === null ? null : s.startsWith('-') ? -n : n; };
    /** The rules in effect, or null in a country without them. @returns {{set: any, rules: any}|null} */
    function current() { const { set } = choice.figures('energy'); return set && set.values && set.values.transmission ? { set, rules: set.values.transmission } : null; }

    /**
     * @param {any} rules a set's `transmission` @param {{elements: any[], unknown: number}} env
     * @param {any} input { area, built, basement, height, storeys, inside, outside, under, bridges, leak }
     * @returns {{gross: number, net: number, outside: number|null, given: boolean, loss: any, leak: any}} `given`: the outdoor temperature is the person's;
     *   `loss`: { watts, floors, storeys, value, high, limit, missing, state } with `high` over the envelope without its openings; `leak`: { value, limit, by, missing, state } or null when nothing is told
     */
    function evaluate(rules, env, input) {
      const byFloor = rules.by === 'floor'; const area = num(input.area) || null; const inside = signed(input.inside); const told = signed(input.outside); const outside = told === null && rules.outside !== undefined ? rules.outside : told; const under = signed(input.under); const bridges = num(input.bridges);
      const counted = env.elements.filter((e) => byFloor || !OPENINGS.includes(e.part)); const sum = (list) => list.reduce((s, e) => s + (e.area > 0 ? e.area : 0), 0); const gross = sum(env.elements); const net = sum(counted); const floor = counted.some((e) => e.part === 'floor');
      const sized = env.elements.every((e) => e.area > 0); const built = num(input.built) || null;
      const missing = [counted.length ? '' : 'parts', counted.some((e) => e.u === null) ? 'u' : '', (byFloor ? counted : env.elements).every((e) => e.area > 0) ? '' : 'size', byFloor && !area ? 'area' : '', byFloor && !built ? 'built' : '', !byFloor && !rules.storeys[input.storeys] ? 'storeys' : '',
        inside === null ? 'inside' : '', outside === null ? 'outside' : '', floor && under === null ? 'under' : '', bridges === null ? 'bridges' : '', inside !== null && outside !== null && inside <= outside ? 'warmer' : ''].filter(Boolean);
      // A heated basement that is no part of the floor area counts by a share, both in the floors and in their number.
      const floors = byFloor && area ? area + rules.basement * (num(input.basement) || 0) : null; const number = floors && built ? floors / built : null;
      const limit = byFloor ? (floors && number ? rules.base + rules.storey / number + rules.per / floors + rules.above * Math.max(0, (num(input.height) || 0) - rules.high) : null) : rules.storeys[input.storeys] || null;
      let watts = null; let value = null; let high = null;
      if (!missing.length) {
        const warm = Number(inside); watts = counted.reduce((s, e) => s + e.u * e.area * (warm - Number(e.part === 'floor' ? under : outside)), 0) + Number(bridges) * (warm - Number(outside));
        value = watts / (byFloor ? Number(floors) : gross); high = byFloor ? value : watts / net;
      }
      // Another outer element only adds to the loss of the building; over the envelope's area it may change it either way.
      const state = missing.length ? 'missing' : env.unknown && !(byFloor && Number(value) > Number(limit) + EPS) ? 'open' : Number(value) > Number(limit) + EPS ? 'over' : Number(high) > Number(limit) + EPS ? 'judge' : 'within';
      return { gross, net, outside, given: told !== null, loss: { watts, floors, storeys: number, value, high, limit, missing, state }, leak: leakOf(rules.leak, input, area, gross, sized && !env.unknown) };
    }
    /** The tightness, by the floor, else by the envelope of a building with high rooms. @param {any} rule @param {any} input @param {number|null} area @param {number} gross @param {boolean} whole the envelope is all known */
    function leakOf(rule, input, area, gross, whole) {
      const q = num(input.leak); if (q === null) return null; const round = (v) => (rule.round ? Math.round(v * 10 + EPS) / 10 : v); const value = round(q);
      if (value <= rule.floor + EPS) return { value, limit: rule.floor, by: 'floor', missing: [], state: 'within' };
      if (!area) return { value, limit: rule.floor, by: 'floor', missing: ['area'], state: 'missing' };
      if (gross / area <= rule.over + EPS) return { value, limit: rule.floor, by: 'floor', missing: [], state: whole ? 'over' : 'open' };
      const by = round(q * area / gross); return { value: by, limit: rule.envelope, by: 'envelope', missing: [], state: by <= rule.envelope + EPS ? 'within' : whole ? 'over' : 'open' };
    }

    const r = (v, d) => (v === null || v === undefined ? null : Math.round(v * 10 ** d) / 10 ** d);
    /** The count as a table. @param {any} rules @param {ReturnType<typeof evaluate>} got @param {(key: string, p?: any) => string} t */
    function tableOf(rules, got, t) {
      const x = got.loss; const byFloor = rules.by === 'floor'; const model = t('energy.l.from.model'); const sum = t('energy.l.from.sum');
      const rows = [[t('energy.t.gross'), r(got.gross, 1), 'm²', model], byFloor ? null : [t('energy.t.net'), r(got.net, 1), 'm²', model], byFloor && x.floors ? [t('energy.t.floors'), r(x.floors, 1), 'm²', rules.source] : null, byFloor && x.storeys ? [t('energy.t.number'), r(x.storeys, 2), '', rules.source] : null,
        got.outside === null ? null : [t('energy.t.f.outside'), got.outside, '°C', got.given ? t('energy.n.from.typed') : rules.source],
        x.watts === null ? null : [t('energy.t.watts'), r(x.watts, 0), 'W', sum], x.value === null ? null : [t(byFloor ? 'energy.t.value' : 'energy.t.value.gross'), r(x.value, 2), 'W/m²', sum], x.high === null || byFloor ? null : [t('energy.t.value.net'), r(x.high, 2), 'W/m²', sum],
        x.limit === null ? null : [t('energy.t.limit'), r(x.limit, 2), 'W/m²', rules.source],
        got.leak ? [t('energy.t.leak.' + got.leak.by), r(got.leak.value, 2), 'l/s m²', t('energy.n.from.typed')] : null, got.leak ? [t('energy.t.leak.limit'), got.leak.limit, 'l/s m²', rules.leak.source] : null].filter(Boolean);
      return { columns: [['storhet', 'text'], ['varde', 'number'], ['enhet', 'text'], ['kalla', 'text']].map(([n, type]) => ({ name: n, type, label: t('energy.n.col.' + n) })), rows };
    }
    /** The answer in words. @param {any} set @param {ReturnType<typeof evaluate>} got @param {number} unknown @param {(key: string, p?: any) => string} t @param {(v: number|null) => string} n */
    function noteOf(set, got, unknown, t, n) {
      const words = (list) => list.map((m) => t(['parts', 'u', 'size', 'storeys'].includes(m) ? 'energy.l.missing.' + m : 'energy.t.missing.' + m)).join(', ');
      return [t('energy.t.loss.' + got.loss.state, { value: n(got.loss.value), high: n(got.loss.high), limit: n(got.loss.limit), missing: words(got.loss.missing) }),
        got.leak ? t('energy.t.leak.' + got.leak.state, { value: n(got.leak.value), limit: n(got.leak.limit), per: t('energy.t.per.' + got.leak.by), missing: words(got.leak.missing) }) : t('energy.t.leak.none'),
        unknown ? t('energy.unknown', { n: n(unknown) }) : '', t('energy.t.note'), t('energy.t.note.' + set.country)].filter(Boolean).join(' ');
    }
    return { signed, current, evaluate, tableOf, noteOf };
  });
})();

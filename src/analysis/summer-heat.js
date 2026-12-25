// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Finland's limit for the rooms' temperature in summer (P-1713; 1010/2017 § 29, 868/2026 § 33): at most 150 degree hours over the
 * cooling limit of the use class. The app makes no such calculation, which the decrees want from a dynamic tool: the person writes what
 * it gave. A small house by 868/2026 needs none when its windows are few, their glass keeps the sun out and it is shaded; the windows'
 * area is the model's. The figures stand in data/rulesets (`summer`). Pure but for `current`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/summer-heat', ['data/ruleset-choice', 'analysis/energy-frame'], (choice, frames) => {
    const { num } = frames; const EPS = 1e-9; const CLASSES = ['1', '2', '3', '9'];
    /** The figures in effect, null where the country's rules have none. @returns {{set: any, summer: any}|null} */
    function current() { const { set } = choice.figures('energy'); return set && set.values && set.values.summer ? { set, summer: set.values.summer } : null; }
    /** The windows of the envelope, m², null when one has no area. @param {{elements: any[]}} env */
    function windowsOf(env) { const all = env.elements.filter((e) => e.part === 'window' || e.part === 'curtainwall'); return all.every((e) => e.area > 0) ? all.reduce((s, e) => s + e.area, 0) : null; }
    /**
     * `free`: no calculation is needed; `judge`: the building has cooling but not the rest, and the sentence of § 33 can be read so that
     * cooling is enough or only takes the shade's place. @param {any} rules a set's `summer` @param {{elements: any[], unknown: number}} env
     * @param {any} input { kind, hours, floors, g, shade, cooling }
     * @returns {{state: 'choose'|'outside'|'free'|'judge'|'missing'|'within'|'over', hours: number|null, over: number|null, windows: number|null, share: number|null}}
     */
    function evaluate(rules, env, input) {
      const kind = CLASSES.includes(input.kind) ? input.kind : ''; const over = kind ? rules.over[kind] || null : null; const hours = num(input.hours); const floors = num(input.floors); const g = num(input.g);
      const spare = kind === '1' ? rules.spare : null; const windows = spare ? windowsOf(env) : null; const share = windows !== null && floors ? windows / floors : null;
      const say = (state) => ({ state, hours, over, windows, share });
      if (!kind) return say('choose');
      if (!over) return say('outside');
      if (hours !== null) return say(hours > rules.hours + EPS ? 'over' : 'within');
      if (spare) {
        const few = share !== null && !env.unknown && share < spare.share - EPS && g !== null && g < spare.g - EPS;
        if (few && (input.shade || input.cooling)) return say('free');
        if (input.cooling) return say('judge');
      }
      return say('missing');
    }
    /** @param {any} rules @param {ReturnType<typeof evaluate>} got @param {any} input @param {(key: string, p?: any) => string} t */
    function tableOf(rules, got, input, t) {
      const typed = t('energy.n.from.typed'); const r1 = (v) => (v === null ? null : Math.round(v * 10) / 10);
      const rows = [got.over === null ? null : [t('energy.h.limit'), got.over, '°C', rules.source], got.over === null ? null : [t('energy.h.hours'), got.hours, '°Ch', typed], got.over === null ? null : [t('energy.a.limit', { what: t('energy.h.hours') }), rules.hours, '°Ch', rules.source],
        got.windows === null ? null : [t('energy.h.windows'), r1(got.windows), 'm²', t('energy.l.from.model')], got.windows === null || num(input.floors) === null ? null : [t('energy.h.floors'), num(input.floors), 'm²', typed], got.share === null ? null : [t('energy.h.share'), r1(got.share * 100), '%', t('energy.l.from.sum')]].filter(Boolean);
      return { columns: [['storhet', 'text'], ['varde', 'number'], ['enhet', 'text'], ['kalla', 'text']].map(([n, type]) => ({ name: n, type, label: t('energy.n.col.' + n) })), rows };
    }
    /** @param {any} set @param {ReturnType<typeof evaluate>} got @param {number} unknown the parts that do not say whether they are outer @param {(key: string, p?: any) => string} t @param {(v: number|null) => string} n */
    const noteOf = (set, got, unknown, t, n) => [t('energy.h.' + got.state, { hours: n(got.hours), limit: n(set.values.summer.hours), over: n(got.over) }), got.windows !== null && unknown ? t('energy.unknown', { n: n(unknown) }) : '', t('energy.h.note'), t('energy.h.note.' + set.key)].filter(Boolean).join(' ');
    return { CLASSES, current, windowsOf, evaluate, tableOf, noteOf };
  });
})();

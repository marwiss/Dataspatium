// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Renewable and emission-free energy of a zero-emission building in Finland (P-1713; 868/2026 § 23): by the year it is to be at least as
 * large as the calculated E-value. Bought district heating, cooling and electricity count by the share the decree gives, and to them
 * come what the person writes: the heat a heat pump takes from the surroundings, heat from renewable fuel burnt on site and renewable
 * electricity made on site, nearby or in an energy community. The figures stand in data/rulesets (`frame.clean`). Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/clean-share', ['analysis/energy-frame'], (frames) => {
    const { num } = frames; /** What the person writes beside the bought energy, kWh a year. */ const OWN = ['around', 'fuel', 'power'];
    /**
     * @param {any} frame a set's with `clean` @param {any} input the energy frame's
     * @returns {Array<{kind: string, value: number|null, limit: number|null, missing: string[], state: 'missing'|'ok'|'low'}>} `value` the clean energy and `limit` the E-value, kWh/m² a year.
     *   Renewable fuel that is bought but whose heat is not told is missing only when the rest is not enough
     */
    function evaluate(frame, input) {
      const rules = frame.clean; if (!rules) return [];
      return frames.picked(frame, input).parts.map((p) => {
        const energy = p.energy || {}; const own = p.clean || {}; const area = num(p.area) || null; const told = Object.keys(frame.weights).filter((c) => num(energy[c]) !== null); const of = (c) => num(energy[c]) || 0;
        const missing = [].concat(/** @type {any} */ (area ? [] : ['area']), /** @type {any} */ (told.length ? [] : ['energy'])); if (missing.length) return { kind: p.kind, value: null, limit: null, missing, state: /** @type {const} */ ('missing') };
        const limit = told.reduce((s, c) => s + frame.weights[c] * of(c), 0) / Number(area);
        const value = (of('heat') * (own.effective ? rules.effective : rules.heat) + of('cool') * rules.cool + of('el') * rules.el + OWN.reduce((s, k) => s + (num(own[k]) || 0), 0)) / Number(area);
        if (value >= limit - 1e-9) return { kind: p.kind, value, limit, missing, state: /** @type {const} */ ('ok') };
        const lacks = of('bio') > 0 && num(own.fuel) === null ? ['fuel'] : []; return { kind: p.kind, value, limit, missing: lacks, state: /** @type {'missing'|'low'} */ (lacks.length ? 'missing' : 'low') };
      });
    }
    /** @param {any} set @param {any} input @param {(key: string, p?: any) => string} t */
    function rowsOf(set, input, t) {
      const { frame } = set.values; const r1 = (v) => Math.round(v * 10) / 10; const typed = t('energy.n.from.typed'); const parts = frames.picked(frame, input).parts;
      return evaluate(frame, input).flatMap((x, i) => { const who = ', ' + frames.kindName(set, x.kind, t); const own = parts[i].clean || {};
        return OWN.filter((k) => num(own[k]) !== null).map((k) => /** @type {any[]} */ ([t('energy.c.' + k) + who, num(own[k]), 'kWh', typed])).concat(x.value === null ? [] : [[t('energy.c.value') + who, r1(x.value), 'kWh/m²', frame.clean.source]]); });
    }
    /** @param {any} set @param {any} input @param {(key: string, p?: any) => string} t @param {(v: number|null) => string} n */
    const noteOf = (set, input, t, n) => { const got = evaluate(set.values.frame, input); return got.map((x) => t('energy.c.' + x.state, { kind: frames.kindName(set, x.kind, t), value: n(x.value), limit: n(x.limit), missing: x.missing.map((m) => t(m === 'fuel' ? 'energy.c.missing.fuel' : 'energy.f.missing.' + m)).join(', ') })).concat(got.length ? [t('energy.c.note')] : []).join(' '); };
    return { OWN, evaluate, rowsOf, noteOf };
  });
})();

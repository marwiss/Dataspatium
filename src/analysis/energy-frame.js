// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The most energy a new building may use by a country's own rules (P-1640, P-1630, P-1668, P-1686): TEK17 § 14-2's net energy need, BR18
 * §§ 259–262 and BK17 kap. 7.2's energy frame, BR06 kap. 8.4's need of heat, and Finland's E-value (1010/2017 and 868/2026 § 4, with the weights of 788/2017 and
 * 872/2026). The limits stand in data/rulesets (`frame`). The app makes no energy calculation: the need, or the energy bought per
 * carrier, is what the person has from one, and the area is the one the act names, which the model's areas are not. So both are
 * written, and nothing is judged without them. Pure but for `current`.
 *
 * A `frame` in the register: `kinds`, each a list of pieces { from (more than), to (at most), base, per (÷ area), times (× area),
 * stack (÷ storeys: heated over built area), foot (÷ built area) } of kWh/m² a year, empty where the act sets no limit; `weights` per carrier, absent where the act counts the need, whose name `need` tells; `built`: the built area is asked for; `air`: a supplement for much ventilation, by its flow and hours; `clean`: the shares of the energy that count as clean (analysis/clean-share); `whole`: one
 * limit for the building, weighted by the areas (else each part meets its own), with `main`, the share from which one use is taken
 * for all; `adds`: what may raise a limit, in the act's order; `also`: a stricter level the act describes and does not demand.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/energy-frame', ['data/ruleset-choice'], (choice) => {
    const num = (v) => { if (v === null || v === undefined || String(v).trim() === '') return null; const n = Number(String(v).replace(/[\s\u00a0]/g, '').replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : null; };
    /** The set in effect with its frame, or null where the country's energy rules have none. @returns {{set: any, frame: any}|null} */
    function current() { const f = choice.figures('energy'); return f.set && f.set.values && f.set.values.frame ? { set: f.set, frame: f.set.values.frame } : null; }
    /** The name of a kind of building in a country's rules. @param {any} set @param {string} kind @param {(key: string, p?: any) => string} t */
    const kindName = (set, kind, t) => t(`energy.f.k.${set.country.toLowerCase()}.${kind}`);

    /** The name of the need the act counts. @param {any} frame @param {(key: string, p?: any) => string} t */
    const needName = (frame, t) => t('energy.f.need' + (frame.need ? '.' + frame.need : ''));
    /** The supplement for the whole building's area, kWh, which several uses share; 0 where there is none. @param {any} frame @param {string[]} kinds */
    const shared = (frame, kinds) => (frame.whole && kinds.length > 1 ? Math.max(0, ...kinds.map((k) => ((frame.kinds[k] || [])[0] || {}).per || 0)) : 0);

    /** What may be added for a kind at all, for the person to say yes or no to. @param {any} frame @param {string[]} kinds */
    const asked = (frame, kinds) => (frame.adds || []).filter((a) => a.ask && kinds.some((k) => a.kinds[k] !== undefined));
    /**
     * The limit of one kind and area, or null where the act sets none. @param {any} frame @param {string} kind @param {number} area
     * @param {Record<string, boolean>} [yes] the additions the person has said yes to @param {number} [built] the built area, for a frame that asks for it
     */
    function limitOf(frame, kind, area, yes = {}, built = NaN) {
      const p = (frame.kinds[kind] || []).find((x) => (x.from === undefined || area > x.from || (x.least && area === x.from)) && (x.to === undefined || area <= x.to));
      if (!p) return null;
      let v = p.base + (p.per ? p.per / area : 0) + (p.times ? p.times * area : 0) + (p.stack ? p.stack * built / area : 0) + (p.foot ? p.foot / built : 0);
      for (const a of frame.adds || []) {
        if (a.kinds[kind] === undefined || (a.ask && !yes[a.id]) || (a.to && area > a.to)) continue;
        const by = a.kinds[kind];
        v = a.set ? by : a.share ? v * (1 + (Array.isArray(by) ? by[area <= a.split ? 0 : 1] : by)) : v + by;
      }
      return v;
    }
    /**
     * The supplement for much mechanical ventilation (BR06 8.4.3), kWh/m² of the whole heated area: 0 when no flow is told or the kind has none, and null while the hours or a
     * fitting covered area is missing. The guidance gives MJ/m² of the covered part. @param {any} frame @param {any} p a part with `air` { flow l/s, covered m², hours a week, bare } @param {number|null} area
     */
    function airOf(frame, p, area) {
      const a = p.air || {}; const flow = num(a.flow); if (!frame.air || !frame.air.kinds.includes(p.kind) || !flow) return 0;
      const covered = num(a.covered) || area; const hours = num(a.hours); if (!area || !covered || covered > area + 1e-9 || !hours || hours > 168) return null;
      const by = a.bare ? frame.air.bare : frame.air.usual; return by.by * hours * Math.max(0, flow / covered - by.over) / 3.6 * covered / area;
    }
    /** The energy of a part in the act's quantity, kWh a year, null when nothing is told. @param {any} frame @param {{need?: any, energy?: Record<string, any>}} p */
    function used(frame, p) {
      if (!frame.weights) return num(p.need);
      const told = Object.keys(frame.weights).filter((c) => num((p.energy || {})[c]) !== null);
      return told.length ? told.reduce((s, c) => s + frame.weights[c] * Number(num(/** @type {any} */ (p.energy)[c])), 0) : null;
    }
    /** What the person wrote, with only what the set knows. @param {any} frame @param {any} input */
    const picked = (frame, input) => ({ parts: ((input && input.parts) || []).filter((p, i, all) => p && frame.kinds[p.kind] && all.findIndex((x) => x && x.kind === p.kind) === i), energy: (input && input.energy) || {}, yes: (input && input.yes) || {}, factors: (input && input.factors) || {} });

    /**
     * The energy against the limits.
     * @param {any} frame a set's @param {{parts: Array<{kind: string, area: any, need?: any, energy?: any}>, energy?: any, yes?: any}} input
     *   `energy`: the whole building's where the frame is one for the building
     * @returns {{lines: Array<{kinds: string[], area: number|null, used: number|null, value: number|null, limit: number|null, main: string, missing: string[], state: 'missing'|'within'|'over'|'none'}>, blank: string[]}}
     *   `main`: the use taken for the whole; `blank`: the carriers counted as none
     */
    function evaluate(frame, input) {
      const { parts, energy, yes } = picked(frame, input);
      const line = (kinds, area, kwh, limitFor, main = '', built = true, more = /** @type {number|null} */ (0)) => {
        const missing = [].concat(/** @type {any} */ (area ? [] : ['area']), /** @type {any} */ (built ? [] : ['built']), /** @type {any} */ (more === null ? ['air'] : []), /** @type {any} */ (kwh === null ? [frame.weights ? 'energy' : 'need'] : []));
        const value = area && kwh !== null ? kwh / area : null; const limit = area && built && more !== null ? limitFor() : null;
        return { kinds, area, used: kwh, value, limit, main, missing, state: /** @type {any} */ (area && built && more !== null && limit === null ? 'none' : missing.length ? 'missing' : Number(value) > Number(limit) + 1e-9 ? 'over' : 'within') };
      };
      const areas = parts.map((p) => num(p.area) || null); const lines = []; const sources = [];
      if (frame.whole && parts.length) {
        const all = areas.every(Boolean) ? areas.reduce((/** @type {number} */ s, a) => s + Number(a), 0) : null;
        const top = all === null ? -1 : areas.findIndex((a) => Number(a) / all >= frame.main); const main = parts.length > 1 && top >= 0 ? parts[top].kind : '';
        // The supplement for the whole building's area counts once: the two frames share it.
        lines.push(line(parts.map((p) => p.kind), all, used(frame, { energy }), () => (main ? limitOf(frame, main, Number(all), yes) : parts.reduce((s, p, i) => s + Number(limitOf(frame, p.kind, Number(all), yes)) * Number(areas[i]), 0) / Number(all)), main));
        sources.push(energy);
      } else parts.forEach((p, i) => {
        // The built area is the heated floors seen from above, so it is never larger than their sum.
        const area = areas[i]; const built = num(p.built) || 0; const fits = !frame.built || (built > 0 && (!area || built <= area + 1e-9));
        const more = airOf(frame, p, area); // null only for a kind that has a limit to raise
        lines.push(line([p.kind], area, used(frame, p), () => { const limit = limitOf(frame, p.kind, Number(area), yes, built); return limit === null ? null : limit + Number(more); }, '', fits, more)); sources.push(p.energy || {});
      });
      const blank = frame.weights ? Object.keys(frame.weights).filter((c) => sources.some((e, i) => lines[i].used !== null && num(e[c]) === null)) : [];
      return { lines, blank };
    }

    /**
     * The emissions of the energy used against the limit of a frame that has one (868/2026 §§ 5 and 6): the energy of each part times the factor per
     * carrier that the person gives, for the act takes them from the national emission database. @param {any} frame @param {any} input
     * @returns {Array<{kind: string, area: number|null, value: number|null, limit: number|null, missing: string[], state: 'missing'|'within'|'over'|'none'}>}
     */
    function emissionOf(frame, input) {
      if (!frame.emission) return [];
      const { parts, yes, factors } = picked(frame, input);
      return parts.map((p) => {
        const area = num(p.area) || null; const told = Object.keys(frame.weights).filter((c) => Number(num((p.energy || {})[c])) > 0); const without = told.filter((c) => num(factors[c]) === null);
        const missing = [].concat(/** @type {any} */ (area ? [] : ['area']), /** @type {any} */ (told.length ? [] : ['energy']), /** @type {any} */ (without.length ? ['factor'] : []));
        const limit = area ? limitOf(frame.emission, p.kind, area, yes) : null; const value = missing.length ? null : told.reduce((s, c) => s + Number(num(p.energy[c])) * Number(num(factors[c])), 0) / Number(area);
        return { kind: p.kind, area, value, limit, missing, state: /** @type {any} */ (area && limit === null ? 'none' : missing.length ? 'missing' : Number(value) > Number(limit) + 1e-9 ? 'over' : 'within') };
      });
    }

    /** The same energy against the stricter level that the act describes, empty where there is none. @param {any} frame @param {any} input */
    const alsoOf = (frame, input) => (frame.also ? evaluate(Object.assign({}, frame, frame.also), input).lines.filter((x) => x.limit !== null && x.value !== null) : []);

    /** The count as a table. @param {any} set @param {any} input @param {ReturnType<typeof evaluate>} got @param {(key: string, p?: any) => string} t */
    function tableOf(set, input, got, t) {
      const factor = (/** @type {any} */ v) => D.require('ui/i18n').formatNumber(v, { maximumFractionDigits: 3 });
      const frame = set.values.frame; const { parts, energy } = picked(frame, input); const r1 = (v) => (v === null ? null : Math.round(v * 10) / 10); const typed = t('energy.n.from.typed');
      const rows = /** @type {any[][]} */ ([]); const name = (kind) => kindName(set, kind, t); const area = t('energy.f.area.' + set.country);
      const carriers = (who, e) => { for (const c of Object.keys(frame.weights || {})) if (num((e || {})[c]) !== null) rows.push([`${t('energy.f.carrier.' + c)}${who}`, num(e[c]), 'kWh', `${typed}, ${t('energy.n.weight')} ${factor(frame.weights[c])}${frame.weighed ? ` (${frame.weighed})` : ''}`]); };
      for (const p of parts) {
        rows.push([`${area}, ${name(p.kind)}`, num(p.area), 'm²', typed]);
        if (frame.built && num(p.built) !== null) rows.push([`${t('energy.f.built')}, ${name(p.kind)}`, num(p.built), 'm²', typed]);
        if (frame.whole) continue;
        const more = airOf(frame, p, num(p.area)); if (more) for (const [k, unit] of [['flow', 'l/s'], ['covered', 'm²'], ['hours', 'h'], ['add', 'kWh/m²']]) { const v = k === 'add' ? r1(more) : num(p.air[k]); if (v !== null) rows.push([`${t('energy.f.air.' + k)}, ${name(p.kind)}`, v, unit, k === 'add' ? frame.air[p.air.bare ? 'bareSource' : 'source'] : typed]); }
        if (frame.weights) carriers(', ' + name(p.kind), p.energy); else if (num(p.need) !== null) rows.push([`${needName(frame, t)}, ${name(p.kind)}`, num(p.need), 'kWh', typed]);
      }
      if (frame.whole) carriers('', energy);
      for (const x of got.lines) {
        const who = x.kinds.length > 1 ? '' : ', ' + name(x.kinds[0]); const quantity = t('energy.f.value.' + set.country);
        rows.push([quantity + who, r1(x.value), 'kWh/m²', frame.source]); rows.push([t('energy.f.limit', { what: quantity }) + who, r1(x.limit), 'kWh/m²', frame.source]);
      }
      for (const x of alsoOf(frame, input)) rows.push([t('energy.f.also.limit'), r1(x.limit), 'kWh/m²', frame.also.source]);
      for (const c of Object.keys(frame.emission ? frame.weights : {})) { const f = picked(frame, input).factors[c]; if (num(f) !== null) rows.push([t('energy.f.factor', { carrier: t('energy.f.carrier.' + c) }), num(f), 'kg CO₂e/kWh', typed]); }
      for (const x of emissionOf(frame, input)) {
        if (x.value !== null) rows.push([`${t('energy.f.emission')}, ${name(x.kind)}`, Math.round(x.value * 100) / 100, 'kg CO₂e/m²', '868/2026 5 §']); if (x.limit !== null) rows.push([`${t('energy.f.limit', { what: t('energy.f.emission') })}, ${name(x.kind)}`, Math.round(x.limit * 100) / 100, 'kg CO₂e/m²', frame.emission.source]);
      }
      return { columns: [['storhet', 'text'], ['varde', 'number'], ['enhet', 'text'], ['kalla', 'text']].map(([n, type]) => ({ name: n, type, label: t('energy.n.col.' + n) })), rows };
    }
    /** The answer in words, one sentence a line, and what the app does not know. @param {any} set @param {any} input @param {ReturnType<typeof evaluate>} got @param {(key: string, p?: any) => string} t @param {(v: number|null) => string} n */
    function noteOf(set, input, got, t, n) {
      const what = t('energy.f.value.' + set.country);
      if (!got.lines.length) return [t('energy.f.choose'), t('energy.f.note.' + set.country)].join(' ');
      return got.lines.map((x) => t('energy.f.verdict.' + x.state, { what, kind: x.kinds.map((k) => kindName(set, k, t)).join(', '), value: n(x.value), limit: n(x.limit), missing: x.missing.map((m) => t('energy.f.missing.' + (m === 'need' && set.values.frame.need ? 'need.' + set.values.frame.need : m))).join(', ') })
        + (x.main ? ' ' + t('energy.f.main', { kind: kindName(set, x.main, t) }) : shared(set.values.frame, x.kinds) && x.limit !== null ? ' ' + t('energy.f.shared', { kwh: n(shared(set.values.frame, x.kinds)) }) : ''))
        .concat(alsoOf(set.values.frame, input).map((x) => t('energy.f.also.' + x.state, { limit: n(x.limit) })))
        .concat(emissionOf(set.values.frame, input).filter((x) => x.state !== 'none').map((x) => t('energy.f.emission.' + x.state, { kind: kindName(set, x.kind, t), value: n(x.value), limit: n(x.limit), missing: x.missing.map((m) => t('energy.f.missing.' + m)).join(', ') })))
        .concat(got.blank.length ? [t('energy.n.blank', { names: got.blank.map((c) => t('energy.f.carrier.' + c).toLowerCase()).join(', ') })] : [], [t('energy.f.caveat'), t('energy.f.note.' + set.country), set.values.frame.emission ? t('energy.f.emission.note') : '']).filter(Boolean).join(' ');
    }
    return { num, current, kindName, needName, asked, limitOf, airOf, picked, evaluate, alsoOf, emissionOf, tableOf, noteOf };
  });
})();

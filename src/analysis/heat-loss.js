// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Finland's rules for the heat loss of a building and for an altered one (P-1688): the loss of the envelope, the leaking air and the
 * ventilation against the same building with the decree's reference values (1010/2017 §§ 23–26, 868/2026 §§ 27–30), the structural
 * energy efficiency a dwelling may show in place of the E-value (§ 33 and § 37), and what a repaired part or an altered building must
 * reach (869/2026 §§ 4 and 7, and 4/13 §§ 4, 6 and 7 beside 1010/2017; P-1713). The figures stand in data/rulesets (`loss`, `change`).
 *
 * The app measures the areas of the envelope and reads each element's U in the model (analysis/energy). The person gives what a model
 * has no property for: what the floor stands on, the floor area over ground, the storeys, the leakage number, the exhaust air and its
 * heat recovery, and the U-values before a repair. Nothing is judged while a figure is missing. Pure but for `current`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/heat-loss', ['data/ruleset-choice', 'analysis/energy-frame'], (choice, frames) => {
    const { num } = frames; const EPS = 1e-9;
    /** The figures in effect by view, null where the country's rules have none. @returns {{set: any, loss: any, change: any}|null} */
    function current() { const { set } = choice.figures('energy'); const v = set && set.values; return v && (v.loss || v.change) ? { set, loss: v.loss || null, change: v.change || null } : null; }
    const SPACES = ['warm', 'half', 'cabin']; const FLOORS = ['ground', 'crawl', 'air']; const STOREYS = ['1', '2', '3', '5'];

    /** The envelope by part, and what of it cannot be counted. @param {{elements: any[], unknown: number}} env */
    function envelope(env) {
      const area = /** @type {Record<string, number>} */ ({ wall: 0, curtainwall: 0, window: 0, door: 0, roof: 0, floor: 0 }); let ua = 0; let noU = 0; let noArea = 0;
      for (const e of env.elements) { if (!(e.area > 0)) { noArea++; continue; } area[e.part] += e.area; if (e.u === null) noU++; else ua += e.u * e.area; }
      return { area, ua, noU, noArea, all: Object.values(area).reduce((s, a) => s + a, 0) };
    }
    /**
     * The loss of the envelope with reference values, W/K. The windows have 15 % of the floor area over ground, at most half the facade, and
     * the walls take the rest of the facade, so that the envelope stays as large as the building's own.
     * @param {any} ref { wall, roof, crawl, ground, opening } @param {Record<string, number>} area @param {any} glass { share, facade } @param {number} floors @param {string} on
     */
    function reference(ref, area, glass, floors, on) {
      const facade = area.wall + area.curtainwall + area.window + area.door; const windows = Math.min(glass.share * floors, glass.facade * facade); const openings = Math.min(facade, windows + area.door);
      return { windows, loss: ref.wall * (facade - openings) + ref.opening * openings + ref.roof * area.roof + (on === 'air' ? ref.roof : ref[on]) * area.floor };
    }
    /** The loss of the leaking air, W/K: 1.2 kg/m³ · 1000 J/(kg K) · q50 · A / (3600 · x). @param {number} q50 @param {number} area @param {number} x */
    const leakOf = (q50, area, x) => q50 * area / (3 * x);
    /** The loss of the ventilation, W/K, by the mean flow over the week. @param {number} flow l/s @param {number} back the yearly efficiency of the heat recovery, 0–1 */
    const airOf = (flow, back) => 1.2 * flow * (1 - back);

    /**
     * The building against the reference, and against that of structural efficiency when the person asks.
     * @param {any} rules a set's `loss` @param {{elements: any[], unknown: number}} env @param {any} input { space, on, floors, storeys, q50, flow, back, timber, natural, extension, structural, sfp, heating }
     * @returns {{env: ReturnType<typeof envelope>, lines: Array<{id: 'loss'|'structural', own: any, ref: any, total: number|null, limit: number|null, share: number, missing: string[], state: 'missing'|'open'|'within'|'over'}>}}
     */
    function evaluate(rules, env, input) {
      const e = envelope(env); const space = SPACES.includes(input.space) ? input.space : 'warm'; const only = space === 'cabin' || !!input.extension; const back = num(input.back); const q50 = num(input.q50); const flow = num(input.flow); const floors = num(input.floors); const x = rules.leak[input.storeys];
      const missing = [].concat(/** @type {any} */ (env.elements.length ? [] : ['parts']), /** @type {any} */ (e.noU ? ['u'] : []), /** @type {any} */ (e.noArea ? ['size'] : []), /** @type {any} */ (e.area.floor && !FLOORS.includes(input.on) ? ['on'] : []), /** @type {any} */ (floors ? [] : ['floors']),
        /** @type {any} */ (only ? [] : [].concat(/** @type {any} */ (x ? [] : ['storeys']), /** @type {any} */ (q50 === null ? ['q50'] : []), /** @type {any} */ (flow === null ? ['flow'] : []), /** @type {any} */ (back === null || back > 100 ? ['back'] : []))));
      const line = (id, ref, share, more, natural) => {
        const lacks = missing.concat(more); const ready = !missing.length;
        const own = ready ? { envelope: e.ua, leak: only ? null : leakOf(Number(q50), e.all, x), air: only ? null : airOf(Number(flow), Number(back) / 100) } : null;
        const base = ready ? reference(ref, e.area, rules.glass, Number(floors), input.on) : null;
        const to = base ? { envelope: base.loss, leak: only ? null : leakOf(ref.q50, e.all, x), air: only ? null : airOf(Number(flow), natural ? 0 : ref.back) } : null; const sum = (o) => (o ? o.envelope + (o.leak || 0) + (o.air || 0) : null);
        const total = sum(own); const limit = to ? share * Number(sum(to)) : null;
        // An element that does not say whether it is external may change both sides.
        const state = total !== null && limit !== null && !env.unknown && total > limit + EPS ? 'over' : lacks.length ? 'missing' : env.unknown ? 'open' : 'within';
        return { id, own, ref: to, total, limit, share, missing: lacks, state: /** @type {any} */ (state) };
      };
      const usual = Object.assign({ q50: rules.q50, back: rules.back }, rules.ref[space], input.timber ? { wall: rules.ref[space].timber } : {});
      const lines = [line(/** @type {const} */ ('loss'), usual, space === 'cabin' ? 1 : rules.share, [], !!input.natural)];
      const s = rules.structural;
      if (s && s.wall[input.structural] && space === 'warm' && !input.extension) {
        const sfp = num(input.sfp); const got = line(/** @type {const} */ ('structural'), { wall: s.wall[input.structural], roof: s.roof, crawl: s.ground, ground: s.ground, opening: s.opening, q50: s.q50, back: s.back }, 1, [].concat(/** @type {any} */ (sfp === null ? ['sfp'] : []), /** @type {any} */ (input.heating ? [] : ['heating'])), false);
        if (sfp !== null && sfp > s.sfp + EPS || input.natural) got.state = 'over';
        lines.push(got);
      }
      return { env: e, lines };
    }

    /**
     * An altered building against 869/2026 or 4/13: each repaired part by its U before, the new windows and doors, or the whole by its E-value or, by 4/13, the energy it uses.
     * `lo` meets the rule however it is read and past `hi` it is not met; between them a person judges, for the act says both a share of the
     * old value and a figure ("kuitenkin enintään"). `free`: the act gives the part no figure, only that it is improved as far as possible.
     * @param {any} rules a set's `change` @param {{elements: any[]}} env @param {any} input { before: {wall, roof, floor}, use, openings, timber, net, e: {kind, area, before, after, used} } @param {any} frame the set's `frame`, for a new building's E-value
     * @returns {Array<{id: string, value: number|null, before: number|null, lo: number|null, hi: number|null, unit: 'u'|'e', count: number, state: 'missing'|'ok'|'judge'|'over'|'free'}>}
     */
    function altered(rules, env, input, frame) {
      const out = /** @type {any[]} */ ([]); const say = (value, lo, hi) => (value === null ? 'missing' : value <= lo + EPS ? 'ok' : value > hi + EPS ? 'over' : 'judge');
      const worst = (part) => { const here = env.elements.filter((e) => e.part === part); return { count: here.length, value: here.length && here.every((e) => e.u !== null) ? Math.max(...here.map((e) => e.u)) : null }; };
      for (const part of ['wall', 'roof', 'floor']) {
        const before = num((input.before || {})[part]); if (!before) continue;
        const need = rules.share * before; const w = worst(part); const cap = input.use ? rules.use[part] : rules.parts[part];
        if (cap === undefined) { out.push({ id: part, before, lo: null, hi: null, unit: 'u', count: w.count, value: w.value, state: 'free' }); continue; }
        const lo = Math.min(need, cap); const hi = input.use ? lo : Math.max(need, cap);
        out.push({ id: part, before, lo, hi, unit: 'u', count: w.count, value: w.value, state: say(w.value, lo, hi) });
      }
      if (input.openings) for (const part of ['window', 'door']) { const w = worst(part); if (w.count) { const [lo, hi] = rules.openings[part]; out.push({ id: part, before: null, lo, hi, unit: 'u', count: w.count, value: w.value, state: say(w.value, lo, hi) }); } }
      const e = input.e || {}; const by = rules.e[e.kind]; const old = num(e.before);
      if (by && old) {
        const fresh = rules.uncapped ? null : frames.limitOf(frame, e.kind, Number(num(e.area)), { timber: !!input.timber, net: !!input.net }); const needsArea = !rules.uncapped && ['house', 'school'].includes(e.kind) && !num(e.area); // their limit goes by the area
         const value = needsArea ? null : num(e.after);
        const cuts = by.map((x) => x * old).concat(fresh === null || needsArea ? [] : [fresh]);
        out.push({ id: 'e', before: old, lo: Math.min(...cuts), hi: Math.max(...cuts), unit: 'e', count: 1, value, state: say(value, Math.min(...cuts), Math.max(...cuts)) });
      }
      const most = (rules.used || {})[e.kind]; const used = num(e.used);
      if (most && used !== null) out.push({ id: 'used', before: null, lo: most[0], hi: most[most.length - 1], unit: 'e', count: 1, value: used, state: say(used, most[0], most[most.length - 1]) });
      return out;
    }
    /** The additions a new building of the kind may have, which its E-value takes along when it caps an altered one's. @param {any} rules `change` @param {any} frame @param {string} kind */
    const addsOf = (rules, frame, kind) => (rules.uncapped || !kind ? [] : frames.asked(frame, [kind]).map((a) => a.id));

    const columns = (t) => [['storhet', 'text'], ['varde', 'number'], ['enhet', 'text'], ['kalla', 'text']].map(([n, type]) => ({ name: n, type, label: t('energy.n.col.' + n) }));
    const r = (v, d) => (v === null || v === undefined ? null : Math.round(v * 10 ** d) / 10 ** d);
    /** The count as a table. @param {any} rules `loss` @param {ReturnType<typeof evaluate>} got @param {(key: string, p?: any) => string} t */
    function tableOf(rules, got, t) {
      const rows = /** @type {any[][]} */ ([]);
      for (const part of Object.keys(got.env.area)) if (got.env.area[part]) rows.push([t('energy.part.' + part), r(got.env.area[part], 1), 'm²', t('energy.l.from.model')]);
      for (const x of got.lines) {
        if (!x.own || !x.ref) continue;
        for (const k of ['envelope', 'leak', 'air']) if (x.own[k] !== null) { if (x.id === 'loss') rows.push([t('energy.l.' + k), r(x.own[k], 1), 'W/K', t('energy.l.from.' + k)]); rows.push([t('energy.l.ref', { what: t('energy.l.' + k) }), r(x.ref[k], 1), 'W/K', rules[x.id === 'loss' ? 'source' : 'structuralSource']]); }
        rows.push([t('energy.l.total'), r(x.total, 1), 'W/K', t('energy.l.from.sum')]); rows.push([t('energy.l.limit.' + x.id), r(x.limit, 1), 'W/K', rules[x.id === 'loss' ? 'source' : 'structuralSource'] + (x.share < 1 ? `, ${Math.round(x.share * 100)} %` : '')]);
      }
      return { columns: columns(t), rows };
    }
    /** The answer in words. @param {any} set @param {ReturnType<typeof evaluate>} got @param {number} unknown @param {(key: string, p?: any) => string} t @param {(v: number|null) => string} n */
    const noteOf = (set, got, unknown, t, n) => got.lines.map((x) => t(`energy.l.${x.id}.${x.state}`, { value: n(x.total), limit: n(x.limit), missing: x.missing.map((m) => t('energy.l.missing.' + m)).join(', ') }))
      .concat(unknown ? [t('energy.unknown', { n: n(unknown) })] : [], [t('energy.l.note'), t('energy.l.note.' + set.key)]).join(' ');
    const nameOf = (x, t) => (x.id === 'e' ? t('energy.f.value.FI') : t(x.id === 'used' ? 'energy.a.used' : 'energy.part.' + x.id));
    /** The alteration as a table. @param {any} rules `change` @param {ReturnType<typeof altered>} got @param {(key: string, p?: any) => string} t */
    function changeTable(rules, got, t) {
      const name = (x) => nameOf(x, t);
      return { columns: columns(t), rows: got.flatMap((x) => { const unit = x.unit === 'u' ? 'W/(m²K)' : 'kWh/m²'; const d = x.unit === 'u' ? 3 : 1; const source = x.unit === 'u' ? rules.source : x.id === 'used' ? rules.useSource : rules.eSource;
        return [x.before === null ? null : [t('energy.a.before', { what: name(x) }), r(x.before, d), unit, t('energy.n.from.typed')], [t('energy.a.after', { what: name(x) }), r(x.value, d), unit, t(x.unit === 'u' ? 'energy.l.from.model' : 'energy.n.from.typed')],
          x.lo === null ? null : [t(x.lo === x.hi ? 'energy.a.limit' : 'energy.a.limit.lo', { what: name(x) }), r(x.lo, d), unit, source], x.lo === x.hi ? null : [t('energy.a.limit.hi', { what: name(x) }), r(x.hi, d), unit, source]].filter(Boolean); }) };
    }
    /** @param {ReturnType<typeof altered>} got @param {(key: string, p?: any) => string} t @param {(v: number|null) => string} n @param {string} key the set's */
    const changeNote = (got, t, n, key) => (got.length ? got.map((x) => t('energy.a.' + x.state, { what: nameOf(x, t), value: n(x.value), limit: n(x.lo), over: n(x.hi) })) : [t('energy.a.choose')]).concat([t('energy.a.note'), t('energy.a.note.' + key)]).join(' ');
    return { SPACES, FLOORS, STOREYS, current, envelope, reference, leakOf, airOf, evaluate, altered, addsOf, tableOf, noteOf, changeTable, changeNote };
  });
})();

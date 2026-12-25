// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The vehicle Körspår drives (P-1961): one of a few forms, by the measures the person gives or by those of one of the 19 design vehicles
 * of VGU (P-2045). Their figures are read in the source below, each in the figure named; a measure the figure does not give is left out
 * and named, never guessed. The vehicle given last is kept in the browser.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/design-vehicles', [], () => {
    /**
     * The measures of each form, in the order they are asked for. base: front axle to rear axle; front and rear: the body beyond them;
     * nose, nosewidth: what is carried ahead of the body; pin: the coupling ahead of the drawing vehicle's rear axle; hook: the coupling
     * behind it; bar: from the hook to the trailer's front axle; trailer.gap: from the hook to a trailer's body; trailer.hook: the coupling
     * behind the trailer's axle, where the second one hangs.
     */
    const OWN = ['base', 'front', 'rear', 'width']; const CART = ['hook', 'trailer.gap', 'trailer.base', 'trailer.rear', 'trailer.width']; const TRAILER = ['trailer.base', 'trailer.front', 'trailer.rear', 'trailer.width'];
    const FORMS = { rigid: OWN, nose: OWN.concat(['nose', 'nosewidth']), semi: OWN.concat(['pin'], TRAILER), trailer: OWN.concat(['hook', 'bar'], TRAILER), cart: OWN.concat(CART), rearsteer: OWN.concat(CART),
      double: OWN.concat(['hook', 'bar'], TRAILER, ['trailer.hook', 'second.base', 'second.front', 'second.rear', 'second.width']) };
    /** The measures that may be 0, and what none may be longer than (m). */
    const ZERO = ['front', 'rear', 'pin', 'hook', 'trailer.front', 'trailer.rear', 'trailer.gap', 'trailer.hook', 'second.front', 'second.rear']; const MOST = 30;
    const EMPTY = { form: 'rigid', name: '', height: '', most: '', standard: '', values: /** @type {Record<string, string>} */ ({}) };
    const KEY = 'dataspatium.swept-vehicle';

    /** Where the design vehicles are read. `from`: the day the edition begins to hold; older projects can follow an earlier one. */
    const SOURCE = { id: 'TRV 2024:148', edition: '2.0', from: '2027-01-01', read: '2026-12-24' };
    /**
     * The design vehicles, in the order of table 3.3. figure: where the measures stand (table 3.6 for the last one); turn and path: the turning radius and the width driven
     * (m); most: the wheels' angle of table 3.4, in degrees, for lorries and buses; free: what is added for tall equipment beside the road (m); notes: what is to be known.
     * A rear overhang is the length less the front one and the wheelbase, as the wheelbase goes to the point of the bogie that the source gives. The
     * coupling of Lps and Lspec lies 3.24 m behind the front axle, 0.16 m ahead of that point.
     */
    const STANDARDS = /** @type {Array<{code: string, figure: string, form: string, height: number, most?: number, turn?: number, path?: number, free?: number, together?: number, notes?: string[], m: Record<string, number>}>} */ ([
      { code: 'P', figure: '3.6', form: 'rigid', height: 1.7, turn: 5.6, path: 3.4, m: { base: 2.8, front: 1, rear: 1.1, width: 1.9 } },
      { code: 'Ph', figure: '3.7', form: 'cart', height: 2.7, turn: 13.5, path: 3.5, notes: ['width', 'axles'], m: { base: 2.9, front: 0.8, rear: 1.1, width: 2.5, hook: 1.2, 'trailer.gap': 1.1, 'trailer.base': 4.85, 'trailer.rear': 3.55, 'trailer.width': 2.5 } },
      { code: 'Lbm', figure: '3.8', form: 'rigid', height: 2, most: 42.5, turn: 7.5, path: 4.5, m: { base: 3.8, front: 1.4, rear: 1.8, width: 2.2 } },
      { code: 'Los', figure: '3.9', form: 'rigid', height: 3.4, most: 42.5, turn: 10, path: 5.5, m: { base: 5.1, front: 1.4, rear: 2.9, width: 2.55 } },
      { code: 'Lbn', figure: '3.10', form: 'rigid', height: 4.5, most: 42.5, turn: 12, path: 6.5, notes: ['bus'], m: { base: 6, front: 2.6, rear: 3.4, width: 2.55 } },
      { code: 'Bf', figure: '3.11', form: 'rigid', height: 3.2, most: 42.5, turn: 12.5, path: 7, m: { base: 6.5, front: 2.8, rear: 3.7, width: 2.55 } },
      { code: 'Bb', figure: '3.12', form: 'rigid', height: 3.9, most: 42.5, turn: 14, path: 7, m: { base: 7.3, front: 2.6, rear: 5.1, width: 2.55 } },
      { code: 'Bbsa', figure: '3.13', form: 'rigid', height: 3.9, most: 42.5, turn: 13, path: 7, notes: ['forced'], m: { base: 6.9, front: 2.6, rear: 5.5, width: 2.55 } },
      { code: 'Bl', figure: '3.14', form: 'cart', height: 3.2, most: 40, turn: 12, path: 7, notes: ['joint'], m: { base: 5.1, front: 2.8, rear: 2.2, width: 2.55, hook: 2.2, 'trailer.gap': 0, 'trailer.base': 5, 'trailer.rear': 2.9, 'trailer.width': 2.55 } },
      { code: 'Lps', figure: '3.15', form: 'semi', height: 4.5, most: 40, turn: 17, path: 7, notes: ['width', 'axles'], m: { base: 3.4, front: 1.4, rear: 2.1, width: 2.6, pin: 0.16, 'trailer.base': 9.75, 'trailer.front': 1.6, 'trailer.rear': 1.65, 'trailer.width': 2.6 } },
      { code: 'Ls', figure: '3.16', form: 'trailer', height: 4.5, most: 40, turn: 17, path: 7, together: 5.9, notes: ['width'], m: { base: 5.3, front: 1.4, rear: 2.9, width: 2.55, 'trailer.base': 9.3, 'trailer.rear': 2.1, 'trailer.width': 2.55 } },
      { code: 'Ts', figure: '3.17', form: 'cart', height: 3.25, turn: 15, path: 5, notes: ['width', 'axles'], m: { base: 3, front: 1.7, width: 2.85, hook: 0.6, 'trailer.base': 5.45, 'trailer.rear': 2.55, 'trailer.width': 2.85 } },
      { code: 'S', figure: '3.18', form: 'rearsteer', height: 4.1, turn: 16, path: 6, free: 1.2, notes: ['axles', 'spout'], m: { base: 3.6, front: 2.3, width: 3.9, hook: 0.8, 'trailer.base': 8.35, 'trailer.rear': 4.75, 'trailer.width': 2.6 } },
      { code: 'Lmod', figure: '3.19', form: 'trailer', height: 4.5, most: 40, turn: 17, path: 7, together: 6.25, notes: ['width'], m: { base: 5.6, front: 1.4, rear: 3.15, width: 2.6, 'trailer.base': 7.8, 'trailer.rear': 4.2, 'trailer.width': 2.6 } },
      { code: 'Lmodf', figure: '3.20', form: 'double', height: 4.5, most: 40, turn: 18.5, path: 8.5, notes: ['width', 'axles', 'eighth'], m: { base: 5.7, front: 1.4, rear: 3.6, width: 2.6, hook: 3.2, bar: 3.5, 'trailer.base': 6.55, 'trailer.width': 2.6, 'trailer.hook': 2.05, 'second.base': 7.7, 'second.front': 1.6, 'second.rear': 4.3, 'second.width': 2.6 } },
      { code: 'Lspec', figure: '3.21', form: 'semi', height: 4.5, most: 40, turn: 18.5, path: 8.5, notes: ['width'], m: { base: 3.4, front: 1.4, rear: 2.1, width: 2.6, pin: 0.16, 'trailer.base': 11.86, 'trailer.rear': 2.5, 'trailer.width': 2.6 } },
      { code: 'Lu', figure: '3.22', form: 'nose', height: 3.6, most: 42.5, turn: 13, path: 5.9, free: 1.1, notes: ['ladder'], m: { base: 6.9, front: 1.8, rear: 3.8, width: 2.55, nose: 1.8, nosewidth: 1.85 } },
      { code: 'Ldrift', figure: '3.23', form: 'nose', height: 3.4, most: 42.5, turn: 12, path: 7.5, notes: ['blade'], m: { base: 5.9, front: 1.4, rear: 2.2, width: 2.6, nose: 1.45, nosewidth: 3.7 } },
      { code: 'Mc', figure: '3.6', form: 'rigid', height: 1.99, notes: ['cycle'], m: { width: 0.995 } },
    ]);

    /** @param {any} v a value as written @returns {number|null} null when nothing is written */
    const numberOf = (v) => { const x = String(v === undefined || v === null ? '' : v).replace(/\s/g, '').replace(',', '.'); return x === '' ? null : Number(x); };
    /**
     * The units analysis/swept-path drives, or the first measure that is missing or cannot be.
     * @param {any} v as EMPTY @returns {{units: any[], wrong: string}}
     */
    function unitsOf(v) {
      const keys = FORMS[/** @type {'rigid'} */ (v.form)] || FORMS.rigid; const m = /** @type {Record<string, number>} */ ({});
      for (const k of keys) { const x = numberOf(v.values[k]); if (x === null || !Number.isFinite(x) || x > MOST || (ZERO.includes(k) ? x < 0 : x <= 0)) return { units: [], wrong: k }; m[k] = x; }
      const first = { base: m.base, front: m.front, rear: m.rear, width: m.width, hitch: 0 }; const trailer = { base: m['trailer.base'], front: m['trailer.front'], rear: m['trailer.rear'], width: m['trailer.width'], hitch: 0 };
      // The trailer's front axle follows the bar, a unit without a body.
      const bar = { base: m.bar, front: 0, rear: 0, width: 0, hitch: 0 };
      switch (v.form) {
        case 'nose': return { units: [Object.assign(first, { nose: { front: m.front + m.nose, width: m.nosewidth } })], wrong: '' };
        case 'semi': return m.pin >= m.base ? { units: [], wrong: 'pin' } : { units: [Object.assign(first, { hitch: -m.pin }), trailer], wrong: '' };
        case 'trailer': return { units: [Object.assign(first, { hitch: m.hook }), bar, trailer], wrong: '' };
        case 'cart': return { units: [Object.assign(first, { hitch: m.hook }), Object.assign(trailer, { front: -m['trailer.gap'] })], wrong: '' };
        // The front axle does not turn, so it goes where the line goes; the wheels that turn are behind it.
        case 'rearsteer': return { units: [Object.assign(first, { base: 0, rear: m.base + m.rear, hitch: m.base + m.hook, wheels: m.base }), Object.assign(trailer, { front: -m['trailer.gap'] })], wrong: '' };
        case 'double': return { units: [Object.assign(first, { hitch: m.hook }), bar, Object.assign(trailer, { hitch: m['trailer.hook'] }), { base: m['second.base'], front: m['second.front'], rear: m['second.rear'], width: m['second.width'], hitch: 0 }], wrong: '' };
        default: return { units: [first], wrong: '' };
      }
    }
    /** @param {string} code */
    const byCode = (code) => STANDARDS.find((x) => x.code === code) || null;
    /** Fills a vehicle in with a design vehicle's measures; with none, the measures stay as the person's own. @param {any} v @param {string} code */
    function choose(v, code) {
      const std = byCode(code); if (v.name === v.standard) v.name = ''; v.standard = std ? code : ''; if (!std) return v;
      return Object.assign(v, { form: std.form, name: v.name || code, height: String(std.height), most: std.most ? String(std.most) : '', values: Object.fromEntries(Object.entries(std.m).map(([k, x]) => [k, String(x)])) });
    }
    /**
     * How a vehicle stands to the design vehicle chosen; null when there is none.
     * @param {any} v @returns {{std: any, changed: string[], filled: string[], missing: string[]}|null} changed: the source gives another measure; filled: given by the person, as the source has none; missing: not given by anyone
     */
    function standingOf(v) {
      const std = byCode(v.standard); if (!std) return null; const now = (/** @type {string} */ k) => numberOf(v.values[k]); const differs = (/** @type {any} */ written, /** @type {any} */ x) => { const y = numberOf(written); return x === undefined ? false : y === null || !(Math.abs(y - x) < 1e-9); };
      const lacks = FORMS[/** @type {'rigid'} */ (std.form)].filter((k) => std.m[k] === undefined);
      return { std, changed: (v.form !== std.form ? ['form'] : []).concat(Object.keys(std.m).filter((k) => differs(v.values[k], std.m[k])), differs(v.height, std.height) ? ['height'] : [], differs(v.most, std.most) ? ['most'] : []), filled: lacks.filter((k) => now(k) !== null), missing: lacks.filter((k) => now(k) === null) };
    }
    /** The vehicle given last. */
    function last() {
      const out = Object.assign({}, EMPTY, { values: {} }); const keys = Array.from(new Set(Object.values(FORMS).flat()));
      try { const v = JSON.parse((globalThis.localStorage && localStorage.getItem(KEY)) || 'null'); if (v && typeof v === 'object') { if (Object.hasOwn(FORMS, v.form)) out.form = v.form; if (byCode(v.standard)) out.standard = v.standard; for (const k of ['name', 'height', 'most']) if (typeof v[k] === 'string') out[/** @type {'name'} */ (k)] = v[k].slice(0, 100); for (const k of keys) if (v.values && typeof v.values[k] === 'string') out.values[k] = v.values[k].slice(0, 20); } } catch (_err) { /* what cannot be read is not kept */ }
      return out;
    }
    /** @param {any} v */
    function keep(v) { try { if (globalThis.localStorage) localStorage.setItem(KEY, JSON.stringify(v)); } catch (_err) { /* not kept: private mode */ } }
    return { FORMS, SOURCE, STANDARDS, unitsOf, numberOf, choose, standingOf, last, keep };
  });
})();

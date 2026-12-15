// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The country for modelling (PLAN 9 d, B-131): one country's guidelines at a time, never two mixed. The choice governs which area
 * standard the measures follow, which law and measuring rules the checks of a building against its place use, the rule library,
 * the IDS templates offered, the classification systems suggested and the coordinate and height systems a model is placed in.
 * Sweden is the default and what held before the choice: SS 21054:2020, PBL and PBF with the detailed plan check, Boverket's
 * building rules, the app's SE-Dataspatium IDS files, CoClass and BSAB 96, SWEREF 99 with RH 2000. Norway follows plan- og
 * bygningsloven, SAK10 and TEK17 kapittel 5 and 6 with NS 3940:2012 (NS 3940:2023+AC:2024 is proposed for plans from 2027), NS 3451 and TFM, EUREF89 with NN2000; the Swedish plan check,
 * rule library and IDS files are not offered there. The choice is a setting of the workspace (platform/storage/idb), read before the
 * first mode draws (`load`), and the modes that depend on it hear of a change (`subscribe`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/country', ['platform/storage/idb'], (idb) => {
    const SETTING = 'country';
    const DEFAULT = 'SE';
    /**
     * The countries in their order, each with what the choice governs. `planCheck`: the plan check against a Swedish detailed plan
     * (data/plan-check); `rules`: Boverket's rule library (data/rule-library); `permit`: Redo för bygglov (data/permit-ready);
     * `crs`: the plan systems and the compound systems with the country's heights offered when a model is placed. The app's IDS
     * templates (presets/ids) belong to the country their file name begins with, as Praxi names them (SE-Dataspatium_Grund.ids).
     * @type {Array<{code: string, area: string, law: string[], planCheck: boolean, rules: boolean, permit: boolean,
     *   classification: string[], heights: string, crs: {plan: number[], compound: number[]}}>}
     */
    const COUNTRIES = [
      {
        code: 'SE', area: 'SS 21054:2020', law: ['PBL (2010:900)', 'PBF (2011:338)', 'BFS 2020:5'], planCheck: true, rules: true, permit: true,
        classification: ['CoClass', 'BSAB 96'], heights: 'RH 2000',
        crs: { plan: [3006, 3007, 3008, 3009, 3010, 3011, 3012, 3013, 3014, 3015, 3016, 3017, 3018], compound: [5845, 5846, 5847, 5848, 5849, 5850, 5851, 5852, 5853, 5854, 5855, 5856, 5857] },
      },
      {
        code: 'NO', area: 'NS 3940:2012', law: ['PBL (LOV-2008-06-27-71)', 'SAK10 (FOR-2010-03-26-488)', 'TEK17 (FOR-2017-06-19-840)'], planCheck: false, rules: false, permit: false,
        classification: ['NS 3451', 'TFM'], heights: 'NN2000',
        crs: { plan: [25832, 25833, 25835], compound: [5972, 5973, 5975] },
      },
    ];
    const listeners = new Set();
    /** @type {string|null} */
    let chosen = null;

    /** A country's entry, or null. @param {any} code */
    const of = (code) => COUNTRIES.find((c) => c.code === String(code || '').toUpperCase()) || null;
    /** The country in effect: the choice, else Sweden. @returns {string} */
    const current = () => chosen || DEFAULT;
    /** The entry of the country in effect. */
    const profile = () => /** @type {any} */ (of(current()));
    /** Whether the country in effect is this one. @param {string} code */
    const is = (code) => current() === String(code || '').toUpperCase();
    /** Whether an IDS template of presets/ids belongs to the country in effect: its file name begins with the country's code. @param {string} name */
    const idsShown = (name) => String(name || '').replace(/^.*\//, '').toUpperCase().startsWith(current() + '-');

    /** Read the choice (the shell, before the first mode draws). @returns {Promise<string>} */
    async function load() {
      try { const v = await idb.getSetting(SETTING, null); chosen = of(v) ? String(v).toUpperCase() : null; } catch (_e) { chosen = null; }
      return current();
    }
    /**
     * Choose a country, or null for the default; stored first, so that a failed write changes nothing.
     * @param {string|null} code @returns {Promise<string>} the country in effect
     */
    async function set(code) {
      if (code !== null && !of(code)) throw new Error('Unknown country: ' + code);
      const c = code === null ? null : String(code).toUpperCase();
      if (c === null) await idb.deleteSetting(SETTING); else await idb.setSetting(SETTING, c);
      chosen = c;
      for (const fn of listeners) { try { fn(current()); } catch (err) { console.error(err); } }
      return current();
    }
    /** @param {(code: string) => void} fn @returns {() => void} */
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

    return { COUNTRIES, DEFAULT, of, current, profile, is, idsShown, load, set, subscribe, choice: () => chosen };
  });
})();

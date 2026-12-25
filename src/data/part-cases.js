// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The highest U-value of a part by what the case is (P-1504): Denmark and the Faroes give a new building, an addition, an altered one and
 * a holiday home a table each, Iceland by the rooms' warmth and Greenland by whether a frame is used, which a model does not say, so the
 * person chooses. The first case of a country is the one meant until then. Read in BR18 annex 2 (bygningsreglementet.dk, tables 1 to 4, §§ 257, 268, 271, 279 and 283, headings as of BEK 271/2025) and
 * BK17 ch. 7.3.2, 7.4.2 and 7.5, byggingarreglugerð 112/2012 tables 13.01 and 13.02 and BR06 8.2 and 8.5 on 2026-12-23. Pure but for `current`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/part-cases', ['data/ruleset-choice'], (choice) => {
    /** By rule set: the cases in order, each with its limits (W/m²K) and where they stand. `cool`: rooms heated to between 5 and 15 °C.
     * `strict`: a lower limit that holds for some of the part, by what the model does not say (a light wall, floor heating): between the two a person judges. `mean`: the outer walls with windows and doors on the average;
     * `openings`: the most windows and doors may be of the heated floor, per cent. `slack`: how far over its limit a part may lie while the whole keeps its loss, a factor (13.3.1 in Iceland) or a U-value for each part (BR18 §§ 257, 284 and 286; Infinity where none is given). `whole`: the whole envelope's loss is held to these limits, or to those of the case `of`:
     * `glass` counts windows without a limit there with their own U-value or this one, the greater (BR18 § 273), `old` is the share of the covered old facade's loss that raises the limit (§ 272 stk. 2, the guidance to BK17 7.3.3), `key` its words;
     * `linear`: the most a joint may lose, W/(m K), at the foundation (the lower with floor heating), round windows and round roof windows (analysis/part-checks).
     * @type {Record<string, Record<string, {source: string, alter: Record<string, number>, strict?: Record<string, number>, mean?: number, openings?: number, slack?: number|Record<string, number>, whole?: {of?: string, glass?: number, old?: number, key?: string}, linear?: Record<string, number[]>}>>} */
    const CASES = {
      'dk-energy-br18': {
        new: { source: 'BR18 bilag 2 tabel 1', alter: { wall: 0.3, roof: 0.2, floor: 0.2, door: 1 } },
        addition: { source: 'BR18 § 271, bilag 2 tabel 2', alter: { wall: 0.15, roof: 0.12, floor: 0.1, door: 1 }, openings: 22, linear: { foundation: [0.12], window: [0.03], roof: [0.1] } },
        extended: { source: 'BR18 §§ 257, 272, 273, bilag 2 tabel 1', alter: { wall: 0.3, roof: 0.2, floor: 0.2, door: 1 }, whole: { of: 'addition', glass: 1.2, old: 0.5, key: 'DK' }, linear: { foundation: [0.4], window: [0.06], roof: [0.2] } },
        cool: { source: 'BR18 §§ 268, 271, bilag 2 tabel 2', alter: { wall: 0.25, roof: 0.15, floor: 0.15, door: 1 }, openings: 22 },
        altered: { source: 'BR18 §§ 268, 279, bilag 2 tabel 3', alter: { wall: 0.18, roof: 0.12, floor: 0.1, door: 1 } },
        cabin: { source: 'BR18 § 283, bilag 2 tabel 4', alter: { wall: 0.25, roof: 0.15, floor: 0.15, window: 1.8, door: 1.8, curtainwall: 1.8 }, openings: 30, slack: { wall: 0.5, roof: 0.2, floor: 0.2, window: Infinity, door: Infinity, curtainwall: Infinity }, whole: { of: 'cabin', key: 'DK.cabin' }, linear: { foundation: [0.15], window: [0.03], roof: [0.1] } },
      },
      'fo-energy-bk17': {
        new: { source: 'BK17 kap. 7.5', alter: { wall: 0.3, roof: 0.2, floor: 0.2, door: 1.8 } },
        addition: { source: 'BK17 kap. 7.3.2', alter: { wall: 0.15, roof: 0.1, floor: 0.1, door: 1.8 }, openings: 22, linear: { foundation: [0.2], window: [0.03], roof: [0.1] } },
        extended: { source: 'BK17 kap. 7.3.3, 7.5', alter: { wall: 0.3, roof: 0.2, floor: 0.2, door: 1.8 }, whole: { of: 'addition', glass: 0, old: 1, key: 'FO' }, linear: { foundation: [0.2, 0.4], window: [0.06], roof: [0.2] } },
        cool: { source: 'BK17 kap. 7.3.2', alter: { wall: 0.25, roof: 0.15, floor: 0.15, door: 1.8 } },
        altered: { source: 'BK17 kap. 7.4.2', alter: { wall: 0.2, roof: 0.15, floor: 0.12, window: 1.65, door: 1.65 } },
      },
      'is-energy-112-2012': {
        whole: { source: 'Byggingarreglugerð 13.3.2, tabell 13.01', alter: { wall: 0.4, roof: 0.2, floor: 0.3, window: 2, rooflight: 2, door: 3 }, strict: { wall: 0.3, floor: 0.2 }, mean: 0.85, slack: 1.2, whole: {} },
        mild: { source: 'Byggingarreglugerð 13.3.2, 13.3.3, tabell 13.01, 13.02', alter: { wall: 0.4, roof: 0.3, floor: 0.4, window: 3, rooflight: 3 } },
        altered: { source: 'Byggingarreglugerð 13.3.3, tabell 13.02', alter: { wall: 0.4, roof: 0.2, floor: 0.3, window: 2, rooflight: 2, door: 3 }, strict: { wall: 0.3, floor: 0.2 } },
      },
      'gl-energy-br06': {
        unframed: { source: 'BR06 kap. 8.2', alter: { wall: 0.3, roof: 0.2, floor: 0.2, window: 1.8, door: 1.8, curtainwall: 1.8 }, strict: { wall: 0.2, roof: 0.15, floor: 0.15 }, openings: 22, linear: { foundation: [0.2, 0.25], window: [0.03], roof: [0.1] } },
        framed: { source: 'BR06 kap. 8.5', alter: { wall: 0.4, roof: 0.25, floor: 0.3, window: 2.9, door: 2.9, curtainwall: 2.9 }, strict: { wall: 0.3 }, whole: { of: 'unframed' }, linear: { foundation: [0.6], window: [0.1], roof: [0.3] } },
        warmed: { source: 'BR06 kap. 8.1 stk. 4, 8.5', alter: { wall: 0.4, roof: 0.25, floor: 0.3, window: 2.9, door: 2.9, curtainwall: 2.9 }, strict: { wall: 0.3 }, linear: { foundation: [0.6] } },
      },
    };
    /** The cases of the rules in effect, or null where one table holds for all. @returns {{country: string, cases: Record<string, any>, ids: string[]}|null} */
    function current() { const { set } = choice.figures('energy'); const cases = set && CASES[set.id]; return cases ? { country: set.country, cases, ids: Object.keys(cases) } : null; }
    /** The case meant, by what the person has chosen. @param {any} [chosen] @returns {{id: string, source: string, alter: Record<string, number>, strict?: Record<string, number>, mean?: number, openings?: number, slack?: number|Record<string, number>, whole?: {of?: string, glass?: number, old?: number, key?: string}, linear?: Record<string, number[]>}|null} */
    function pick(chosen) { const c = current(); if (!c) return null; const id = c.ids.includes(chosen) ? chosen : c.ids[0]; return Object.assign({ id }, c.cases[id]); }
    return { CASES, current, pick };
  });
})();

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
  D.define('data/part-cases', ['data/ruleset-choice', 'data/rulesets', 'data/country'], (choice, rulesets, country) => {
    /**
     * Germany (GModG, read 2026-12-25; the same figures in the edition of 2027): annex 7 for the parts that are altered (§ 36), and annex 3 for new premises (§ 19) as the mean of each group,
     * 1.25 times that, rounded to one decimal, for an extension of premises (§ 39). A dwelling's heat loss is held to that of a reference building of the same shape with annex 1's own U-values (§ 16; an extension to 1.2 times
     * it, § 39), which needs no standard but for the parts against the ground (analysis/part-checks `referenceOf`). Its primary energy (§ 15) rests on DIN/TS 18599, which the app does not count.
     * An altered building may instead be held as a whole (§ 38): the loss of a dwelling to 1.4 times the figure for its kind, which a model does not tell (0.40, 0.45, 0.50 or 0.65), and the means of premises to 1.4 times those of an extension. That is a half of § 38:
     * the primary energy is the other, so these cases (`half`) can say that the loss is too high and never that the section is met. Walls and floors to an unheated room are held to annex 7 nr 6a, or nr 5a where the room is a loft.
     */
    const REFERENCE = { wall: [0.28], roof: [0.2], window: [1.3], rooflight: [1.4, 2.7], door: [1.8], curtainwall: [1.3], groundwall: [0.35], groundfloor: [0.35], floor: [0.28, 0.35], innerwall: [0.2, 0.35], innerfloor: [0.2, 0.35], innerdoor: [1.8], bridges: 0.05 };
    const GERMANY = {
      altered: { source: 'GModG § 36, Anlage 7', alter: { wall: 0.24, roof: 0.24, floor: 0.3, groundwall: 0.3, groundfloor: 0.3, innerwall: 0.3, innerfloor: 0.3, window: 1.3, rooflight: 2, curtainwall: 1.5, door: 1.8 }, strict: { roof: 0.2, floor: 0.24, innerwall: 0.24, innerfloor: 0.24, rooflight: 1.4 }, sides: true, zone: 'warm', other: 'alteredmild' },
      alteredmild: { source: 'GModG § 36, Anlage 7', alter: { wall: 0.35, roof: 0.35, window: 1.9, rooflight: 2.7, curtainwall: 1.9, door: 1.8 }, strict: { rooflight: 1.9 }, sides: true, zone: 'mild', other: 'altered' },
      alteredwhole: { source: 'GModG § 38', alter: {}, sides: true, half: true, loss: [0.4, 0.45, 0.5, 0.65].map((x) => x * 1.4) },
      alteredpremises: { source: 'GModG § 38, Anlage 3', alter: {}, means: { opaque: 0.56, window: 2.66, curtainwall: 2.66, rooflight: 4.34 }, sides: true, half: true, zone: 'warm', other: 'alteredpremisesmild' },
      alteredpremisesmild: { source: 'GModG § 38, Anlage 3', alter: {}, means: { opaque: 0.84, window: 4.9, curtainwall: 5.32, rooflight: 5.46 }, sides: true, half: true, zone: 'mild', other: 'alteredpremises' },
      premises: { source: 'GModG § 19, Anlage 3', alter: {}, means: { opaque: 0.28, window: 1.5, curtainwall: 1.5, rooflight: 2.5 }, sides: true, zone: 'warm', other: 'premisesmild' },
      premisesmild: { source: 'GModG § 19, Anlage 3', alter: {}, means: { opaque: 0.5, window: 2.8, curtainwall: 3, rooflight: 3.1 }, sides: true, zone: 'mild', other: 'premises' },
      annex: { source: 'GModG § 39, Anlage 3', alter: {}, means: { opaque: 0.4, window: 1.9, curtainwall: 1.9, rooflight: 3.1 }, sides: true, zone: 'warm', other: 'annexmild' },
      annexmild: { source: 'GModG § 39, Anlage 3', alter: {}, means: { opaque: 0.6, window: 3.5, curtainwall: 3.8, rooflight: 3.9 }, sides: true, zone: 'mild', other: 'annex' },
      dwelling: { source: 'GModG §§ 15, 16, Anlage 1', alter: {}, sides: true, reference: { factor: 1, u: REFERENCE } },
      dwellingannex: { source: 'GModG § 39, Anlage 1', alter: {}, sides: true, reference: { factor: 1.2, u: REFERENCE } },
    };
    /** By rule set: the cases in order, each with its limits (W/m²K) and where they stand. `cool`: rooms heated to between 5 and 15 °C.
     * `strict`: a lower limit that holds for some of the part, by what the model does not say (a light wall, floor heating): between the two a person judges. `mean`: the outer walls with windows and doors on the average;
     * `openings`: the most windows and doors may be of the heated floor, per cent. `slack`: how far over its limit a part may lie while the whole keeps its loss, a factor (13.3.1 in Iceland) or a U-value for each part (BR18 §§ 257, 284 and 286; Infinity where none is given). `whole`: the whole envelope's loss is held to these limits, or to those of the case `of`:
     * `glass` counts windows without a limit there with their own U-value or this one, the greater (BR18 § 273), `old` is the share of the covered old facade's loss that raises the limit (§ 272 stk. 2, the guidance to BK17 7.3.3), `key` its words;
     * `linear`: the most a joint may lose, W/(m K), at the foundation (the lower with floor heating), round windows and round roof windows (analysis/part-checks).
     * `means`: the most each group of parts may have on the average, in place of a limit for each part. `reference`: the whole loss is held to so many times that of the same parts with these U-values.
     * `sides`: the parts against the ground are told apart (analysis/envelope-sides); `zone`: the rooms' warmth the case is for, and `other` the case for the rest.
     * `loss`: the most the whole envelope may lose per m² of it (W/m²K), one figure for each kind of building; `half`: what is tried is a part of the requirement, so nothing is said to be met.
     * @type {Record<string, Record<string, {source: string, alter: Record<string, number>, strict?: Record<string, number>, mean?: number, means?: Record<string, number>, openings?: number, slack?: number|Record<string, number>, whole?: {of?: string, glass?: number, old?: number, key?: string}, linear?: Record<string, number[]>, sides?: boolean, zone?: string, other?: string, reference?: {factor: number, u: any}, loss?: number[], half?: boolean}>>} */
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
      'de-energy-gmodg2026': GERMANY, 'de-energy-gmodg2027': GERMANY,
    };
    /** The cases of the rules in effect, or null where one table holds for all. @param {string} [day] the case's, where the editions go by that @returns {{country: string, set: string, cases: Record<string, any>, ids: string[]}|null} */
    function current(day) { const { set } = choice.figures('energy', day); const cases = set && CASES[set.id]; return cases ? { country: set.country, set: set.id, cases, ids: Object.keys(cases) } : null; }
    /** The case meant, by what the person has chosen. @param {any} [chosen] @param {string} [day] @returns {{id: string, set: string, source: string, alter: Record<string, number>, strict?: Record<string, number>, mean?: number, means?: Record<string, number>, openings?: number, slack?: number|Record<string, number>, whole?: {of?: string, glass?: number, old?: number, key?: string}, linear?: Record<string, number[]>, sides?: boolean, zone?: string, other?: string, reference?: {factor: number, u: any}, loss?: number[], half?: boolean}|null} */
    function pick(chosen, day) { const c = current(day); if (!c) return null; const id = c.ids.includes(chosen) ? chosen : c.ids[0]; return Object.assign({ id, set: c.set }, c.cases[id]); }
    /** Whether the country's cases have several editions, so that the day of the case says which one holds. */
    const dated = () => rulesets.list(country.current(), 'energy').filter((s) => CASES[s.id]).length > 1;
    return { CASES, current, pick, dated };
  });
})();

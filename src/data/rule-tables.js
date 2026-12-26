// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The rules with a number that data/rule-library tries on a model, one table per country (P-1531): what is measured, the limit, the
 * section and its words. A rule belongs to a set of the register (data/rulesets) through its act, and holds where that set is the one
 * the workspace uses (data/ruleset-choice). `BARE` is what is measured in a subject the app holds no rules for: the same measures
 * without a limit, never another country's (B-289). Pure but for the choice: reads no model and fetches nothing.
 * The table of 2025 has a title and a help of its own per rule. The others (BBR 30, other countries) are told of by what they measure
 * (`tells`, a rulelib.bare.<id>), their limit, whether they are a rule or advice (`advice`: another solution may do, so what is past
 * the limit is for a person to judge) and what they apply to (`cond`, a rulelib.cond.<id>).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/rule-tables', ['data/rulesets', 'data/ruleset-choice', 'data/rule-tables-nordic'], (rulesets, choice, nordic) => {
    /** A regulation of the register (data/rulesets) as the statute book's service names it. @param {string} id */
    const regulation = (id) => { const a = rulesets.act(id); return { id: a.id, forfattning: a.name, ikraft: a.from, link: a.url }; };
    const BFS_2024_12 = regulation('BFS2024-12'); const BFS_2024_7 = regulation('BFS2024-7'); const BFS_2024_9 = regulation('BFS2024-9');
    const BFS_2024_13 = regulation('BFS2024-13'); const BFS_2026_4 = regulation('BFS2026-4');
    /** What a window's frame and leaf may take of its width or height, in metres: within it of the limit a person judges. */
    const FRAME = 0.1;
    /** A door this many metres wide or wider has a free passage of at least 0.80 m with an ordinary frame and leaf. */
    const JUDGE_WIDTH = 0.9;
    /** A door this many metres high or higher has a free height of at least 2.00 m with an ordinary frame. */
    const JUDGE_HEIGHT = 2.1;
    /**
     * The rules: what they measure (`measure` the list in the wheel's answer, `value` the field), the limit (`max` or `min`), from
     * where a person judges (`judge`), and the section with its words and the day they were read.
     * The limit's unit (`unit`: a ratio, or metres) is for writing the rule as a requirement in IFC (IfcMetric), and `property` the
     * property requirement of PBL 8 kap. 4 § the section serves, for a control point made of the rule. `unless` names a count in the
     * measures that meets the rule whatever the value (a building's lifts), and `when` the elements the rule applies to (a field over
     * a number: buildings with more than ten storeys), and `also` further measures of the same element that must meet their bounds
     * too (a lift car's long side); a rule with any of them is not written as IDS or as an IfcMetric. `soft` makes a value past the
     * limit one for a person to judge, where the model may not show all that the section asks (closed risers, a handrail apart), except
     * for an element whose field `hard` says that the section applies to it. A `quiet` measure of `also` is not shown, `form` 'range'
     * shows the values as from and to, and `property` 0 is a rule on the plot (PBL 8 kap. 9 §), which 8 kap. 4 § does not list.
     * @type {Array<{id: string, measure: string, soft?: boolean, hard?: string, form?: string, value: string, unit: string, property: number, max?: number, min?: number, judge?: number, unless?: string, when?: {field: string, over: number}, also?: Array<{value: string, min?: number, max?: number, judge?: number, soft?: boolean, quiet?: boolean}>, regulation: any, paragraph: string, section: string, quote: string, written: string}>}
     */
    const SE = [
      { id: 'ramp-slope', measure: 'ramps', value: 'slope', unit: 'ratio', property: 8, max: 1 / 12, regulation: BFS_2024_12, paragraph: '2-4', section: '2 kap. 4 §', quote: 'ska luta högst 1:12', written: '2026-12-06' },
      { id: 'door-passage', measure: 'doors', value: 'width', unit: 'm', property: 8, min: 0.8, judge: JUDGE_WIDTH, regulation: BFS_2024_12, paragraph: '1-6', section: '1 kap. 6 §', quote: 'öppningsmåttet för fri passage minst 0,80 meter', written: '2026-12-06' },
      { id: 'door-headroom', measure: 'doors', value: 'height', unit: 'm', property: 4, min: 2, judge: JUDGE_HEIGHT, regulation: BFS_2024_9, paragraph: '2-25', section: '2 kap. 25 §', quote: 'Den fria höjden ska vara minst 2,00 meter', written: '2026-12-06' },
      { id: 'level-lift', measure: 'buildings', value: 'rise', unit: 'm', property: 8, max: 1, unless: 'lifts', regulation: BFS_2024_12, paragraph: '2-2', section: '2 kap. 2 §', quote: 'Om nivåskillnaden är större än 1 meter ska det finnas en hiss', written: '2026-12-07' },
      { id: 'lift-size', measure: 'lifts', value: 'short_side', unit: 'm', property: 8, min: 1.1, regulation: BFS_2024_12, paragraph: '2-5', section: '2 kap. 5 §', quote: 'Hissen ska ha ett fritt utrymme med en kortsida på minst 1 100 mm', written: '2026-12-07' },
      { id: 'lifts-tall', measure: 'buildings', value: 'lifts', unit: 'count', property: 8, min: 2, when: { field: 'storeys', over: 10 }, regulation: BFS_2024_12, paragraph: '2-5', section: '2 kap. 5 §', quote: 'I en byggnad som har fler än tio plan ska byggnadens användare ha tillgång till mer än en personhiss', written: '2026-12-07' },
      { id: 'firelift-car', measure: 'lifts', value: 'short_side', unit: 'm', property: 2, min: 1.1, also: [{ value: 'long_side', min: 2.1 }], when: { field: 'firefighting', over: 0 }, regulation: BFS_2024_7, paragraph: '2-43', section: '2 kap. 43 §', quote: 'Hisskorg i räddningshiss ska ha ett fritt mått på minst 1,1 x 2,1 meter', written: '2026-12-07' },
      { id: 'stair-headroom', measure: 'stairs', value: 'headroom', unit: 'm', property: 4, min: 2, regulation: BFS_2024_9, paragraph: '2-25', section: '2 kap. 25 §', quote: 'Den fria höjden ska vara minst 2,00 meter i utrymningspassager, trappor', written: '2026-12-19' },
      { id: 'stair-openings', measure: 'stairs', value: 'riser_height', unit: 'm', property: 4, max: 0.1, soft: true, regulation: BFS_2024_9, paragraph: '2-6', section: '2 kap. 6 §', quote: 'Öppningar mellan plansteg i trappor ska vara högst 100 mm', written: '2026-12-19' },
      { id: 'stair-handrails', measure: 'stairs', value: 'handrails', unit: 'count', property: 4, min: 2, soft: true, regulation: BFS_2024_9, paragraph: '2-12', section: '2 kap. 12 §', quote: 'Trappor och ramper ska ha ledstänger på båda sidor som stöd för balansen', written: '2026-12-19' },
      // From the geometry (analysis/rule-geometry, P-250).
      { id: 'escape-window', measure: 'windows', value: 'width', unit: 'm', property: 2, min: 0.5, judge: 0.5 + FRAME, also: [{ value: 'height', min: 0.6, judge: 0.6 + FRAME }, { value: 'sum', min: 1.5, judge: 1.5 + 2 * FRAME, quiet: true }], when: { field: 'exit', over: 0 }, regulation: BFS_2024_7, paragraph: '2-26', section: '2 kap. 26 §', quote: 'ha en fri öppning med minst 0,50 meter bredd', written: '2026-12-23' },
      { id: 'escape-sill', measure: 'windows', value: 'sill', unit: 'm', property: 2, max: 1.2, soft: true, when: { field: 'exit', over: 0 }, regulation: BFS_2024_7, paragraph: '2-26', section: '2 kap. 26 §', quote: 'ha ett avstånd från underkant till golv, plattform eller liknande på högst 1,20 meter', written: '2026-12-23' },
      { id: 'door-stair', measure: 'doorstairs', value: 'distance', unit: 'm', property: 4, min: 0.8, soft: true, hard: 'exit', regulation: BFS_2024_9, paragraph: '2-7', section: '2 kap. 7 §', quote: 'I utrymningspassage ska avståndet mellan dörr och trappa eller ramp vara minst 0,8 meter', written: '2026-12-23' },
      { id: 'overhang', measure: 'overhangs', value: 'clear', unit: 'm', property: 4, min: 2.2, soft: true, regulation: BFS_2024_9, paragraph: '2-26', section: '2 kap. 26 §', quote: 'placerade lägre än 2,20 meter över en gångyta', written: '2026-12-23' },
      { id: 'glass-fall', measure: 'windows', value: 'sill', unit: 'm', property: 4, min: 0.6, soft: true, when: { field: 'fall', over: 2 }, regulation: BFS_2024_9, paragraph: '2-30', section: '2 kap. 30 §', quote: 'glasytan sitter lägre än 0,6 meter över golvet', written: '2026-12-23' },
      { id: 'glass-cut', measure: 'windows', value: 'sill', unit: 'm', property: 4, min: 0.6, soft: true, unless: 'safe', regulation: BFS_2024_9, paragraph: '2-31', section: '2 kap. 31 §', quote: '0,6 meter i bostadslägenheter', written: '2026-12-23' },
      { id: 'charging-height', measure: 'charging', value: 'low', unit: 'm', property: 11, max: 1.2, also: [{ value: 'top', max: 1.2, soft: true }], form: 'range', regulation: BFS_2026_4, paragraph: '2-8', section: '2 kap. 8 §', quote: 'på en höjd av högst 1,2 meter över bilparkeringsplatsens yta', written: '2026-12-23' },
      { id: 'walk-slope', measure: 'walks', value: 'slope', unit: 'ratio', property: 0, max: 1 / 12, soft: true, regulation: BFS_2024_13, paragraph: '2-3', section: '2 kap. 3 §', quote: 'luta högst 1:12', written: '2026-12-23' },
      { id: 'setdown-distance', measure: 'setdowns', value: 'distance', unit: 'm', property: 0, max: 25, judge: 25 / Math.SQRT2, soft: true, regulation: BFS_2024_13, paragraph: '2-5', section: '2 kap. 5 §', quote: 'minst en angöringsplats för fordon inom 25 meters gångavstånd', written: '2026-12-23' },
      { id: 'rescue-distance', measure: 'rescue', value: 'distance', unit: 'm', property: 0, max: 50, soft: true, regulation: BFS_2024_13, paragraph: '3-1', section: '3 kap. 1 §', quote: 'till en byggnads angreppspunkter ska vara längst 50 meter', written: '2026-12-23' },
      { id: 'window-child', measure: 'openings', value: 'sill', unit: 'm', property: 4, min: 1.8, soft: true, when: { field: 'fall', over: 1.995 }, regulation: BFS_2024_9, paragraph: '2-4', section: '2 kap. 4 §', quote: 'säkerhetsanordningar som minimerar risken att barn faller ut', written: '2026-12-23' },
      { id: 'fall-guard', measure: 'drops', value: 'open', unit: 'm', property: 4, max: 0, soft: true, regulation: BFS_2024_9, paragraph: '2-10', section: '2 kap. 10 §', quote: 'ska ha skydd mot fall', written: '2026-12-23' },
      { id: 'guard-climb', measure: 'guards', value: 'height', unit: 'm', property: 4, min: 0.8, soft: true, when: { field: 'fall', over: 0.5 }, regulation: BFS_2024_9, paragraph: '2-11', section: '2 kap. 11 §', quote: '0,8 meter av skyddets höjd ska vara utformat så att det motverkar klättring', written: '2026-12-23' },
      { id: 'guard-openings', measure: 'guards', value: 'opening', unit: 'm', property: 4, max: 0.1, soft: true, when: { field: 'fall', over: 0.5 }, regulation: BFS_2024_9, paragraph: '2-11', section: '2 kap. 11 §', quote: 'Vertikala öppningar i skyddet ska vara högst 100 mm breda', written: '2026-12-23' },
      { id: 'guard-gap', measure: 'guards', value: 'gap', unit: 'm', property: 4, max: 0.05, soft: true, when: { field: 'fall', over: 0.5 }, regulation: BFS_2024_9, paragraph: '2-11', section: '2 kap. 11 §', quote: 'stegnos, ska vara högst 50 mm', written: '2026-12-23' },
      { id: 'ramp-handrails', measure: 'rampsides', value: 'sides', unit: 'count', property: 4, min: 2, soft: true, regulation: BFS_2024_9, paragraph: '2-12', section: '2 kap. 12 §', quote: 'Trappor och ramper ska ha ledstänger på båda sidor', written: '2026-12-23' },
      { id: 'stair-clear', measure: 'stairclears', value: 'clear', unit: 'm', property: 4, min: 2, regulation: BFS_2024_9, paragraph: '2-25', section: '2 kap. 25 §', quote: 'minst 2,00 meter i utrymningspassager, trappor', written: '2026-12-23' },
      { id: 'passage-height', measure: 'passages', value: 'height', unit: 'm', property: 4, min: 2, regulation: BFS_2024_9, paragraph: '2-25', section: '2 kap. 25 §', quote: 'andra kommunikationsutrymmen', written: '2026-12-23' },
      { id: 'glass-passage', measure: 'windows', value: 'sill', unit: 'm', property: 4, min: 1.5, soft: true, when: { field: 'passage', over: 0 }, unless: 'safe', regulation: BFS_2024_9, paragraph: '2-31', section: '2 kap. 31 §', quote: '1,5 meter i entréer och kommunikationsutrymmen', written: '2026-12-23' },
      { id: 'walk-width', measure: 'walks', value: 'width', unit: 'm', property: 0, min: 0.9, soft: true, regulation: BFS_2024_13, paragraph: '2-1', section: '2 kap. 1 §', quote: 'öppningsmåttet för fri passage minst 0,90 meter', written: '2026-12-23' },
    ];
    /**
     * BBR 30 (BFS 2011:6 with the changes up to BFS 2024:5), read 2026-12-23 in the statute book's service, for the cases that may still use
     * it (BFS 2024:14, points 2 and 3). The service holds the text as it read last under the last change's id.
     */
    const BBR = { id: 'BFS2024-5', forfattning: 'BFS 2011:6', forkortning: 'BBR 30', ikraft: '2025-01-01', link: 'https://rinfo.boverket.se/BFS2011-6/pdf/BFS2024-5.pdf' };
    const bbr = (/** @type {string} */ subject, /** @type {string} */ tells, /** @type {string} */ paragraph, /** @type {any} */ limit, /** @type {string} */ quote, id = tells) => {
      return Object.assign({ id: 'bbr-' + id, tells, set: `se-${subject}-bbr`, subject, property: { access: 8, safety: 4, fire: 2 }[subject], regulation: BBR, paragraph, section: 'avsnitt ' + paragraph.replace('-', ':'), quote, written: '2026-12-23' }, MEASURED[tells], limit);
    };
    const ADVICE = { advice: true, soft: true }; const FALL = { field: 'fall', over: 1.995 };
    const BBR_30 = () => [
      bbr('access', 'ramp-slope', '3-1422', { max: 1 / 12 }, 'Ramper ska luta högst 1:12'),
      bbr('access', 'door-width', '3-143', Object.assign({ min: 0.8, judge: JUDGE_WIDTH }, ADVICE), 'Det fria passagemåttet bör vara minst 0,80 meter'),
      bbr('access', 'lift-size', '3-144', Object.assign({ min: 1.1, also: [{ value: 'long_side', min: 1.4, soft: true }] }, ADVICE), 'Typ 2 (1,1 x 1,4 meter)'),
      bbr('access', 'lifts', '3-144', { min: 2, when: { field: 'storeys', over: 10 }, cond: 'storeys10' }, 'Ytterligare en personhiss ska finnas i byggnader som har fler än tio plan'),
      bbr('access', 'walk-slope', '3-1222', { max: 1 / 12, soft: true, property: 0 }, 'De ska luta högst 1:12'),
      bbr('access', 'walk-width', '3-122', Object.assign({ min: 1, judge: 1.5, property: 0, cond: 'turning' }, ADVICE), 'ha en fri bredd på minst 1,5 meter alternativt minst 1,0 meter'),
      bbr('access', 'setdown-distance', '3-122', { max: 25, judge: 25 / Math.SQRT2, soft: true, property: 0, cond: 'straight' }, 'inom 25 meters gångavstånd från en tillgänglig och användbar entré'),
      bbr('safety', 'door-height', '8-34', { min: 2, judge: JUDGE_HEIGHT, cond: 'frame' }, 'Den fria höjden i utrymningsvägar, trappor, dörrar'),
      bbr('safety', 'stair-headroom', '8-34', { min: 2 }, 'trappor, dörrar och andra kommunikationsutrymmen ska vara minst 2,00 meter'),
      bbr('safety', 'stair-clear', '8-34', { min: 2 }, 'ska vara minst 2,00 meter'),
      bbr('safety', 'passage-height', '8-34', { min: 2 }, 'andra kommunikationsutrymmen ska vara minst 2,00 meter'),
      bbr('safety', 'stair-riser', '8-232', Object.assign({ max: 0.1, as: 'stair-openings', cond: 'risers' }, ADVICE), 'Öppningar mellan plansteg i trappor bör vara högst 100 mm'),
      bbr('safety', 'stair-handrails', '8-2322', Object.assign({ min: 2, cond: 'steps3' }, ADVICE), 'som har fler än tre steg, bör ha ledstänger på båda sidor'),
      bbr('safety', 'ramp-handrails', '8-2322', Object.assign({ min: 2, cond: 'steps3' }, ADVICE), 'Ramper och trappor i publika lokaler bör ha ledstänger på båda sidor'),
      bbr('safety', 'overhang', '8-31', Object.assign({ min: 2.2 }, ADVICE), 'placerade på mindre höjd än 2,20 meter över gångbana'),
      bbr('safety', 'window-sill', '8-231', { min: 1.8, soft: true, when: FALL, cond: 'child' }, 'karmunderkant sitter lägre än 1,8 meter över golvet'),
      bbr('safety', 'floor-edge', '8-2321', { max: 0, soft: true }, 'ska ha räcken som begränsar risken för personskador till följd av fall'),
      bbr('safety', 'guard-height', '8-2321', Object.assign({ min: 0.9, judge: 1.1, cond: 'guard' }, ADVICE), 'Räcken i trapplopp bör vara minst 0,9 meter höga'),
      bbr('safety', 'guard-openings', '8-2321', Object.assign({ max: 0.1, cond: 'children' }, ADVICE), 'Vertikala öppningar bör vara högst 100 mm breda'),
      bbr('safety', 'guard-gap', '8-2321', Object.assign({ max: 0.05, cond: 'children' }, ADVICE), 'trappstegens stegnos, bör vara högst 50 mm'),
      bbr('safety', 'glass-sill', '8-352', Object.assign({ min: 0.6, when: { field: 'fall', over: 2 }, cond: 'fall2' }, ADVICE), 'avståndet mellan glasytans underkant och golvet är mindre än 0,6 meter', 'glass-fall'),
      bbr('safety', 'glass-sill', '8-353', Object.assign({ min: 0.6, unless: 'safe', cond: 'home' }, ADVICE), 'glasytor i enskilda bostadslägenheter om avståndet från glasytans underkant till golvet eller marken är mindre än 0,6 meter', 'glass-cut'),
      bbr('safety', 'glass-sill', '8-353', Object.assign({ min: 1.5, unless: 'safe', when: { field: 'passage', over: 0 }, cond: 'passage' }, ADVICE), 'glasytor i entréer och kommunikationsutrymmen om avståndet från glasytans underkant till golvet eller marken är mindre än 1,5 meter', 'glass-passage'),
      bbr('fire', 'escape-window', '5-323', Object.assign({ min: 0.5, judge: 0.5 + FRAME, also: [{ value: 'height', min: 0.6, judge: 0.6 + FRAME, soft: true }, { value: 'sum', min: 1.5, judge: 1.5 + 2 * FRAME, soft: true, quiet: true }], cond: 'exit' }, ADVICE), 'fri öppning med minst 0,50 meters bredd och minst 0,60 meters höjd'),
      bbr('fire', 'escape-sill', '5-323', Object.assign({ max: 1.2, cond: 'exit' }, ADVICE), 'Öppningens underkant bör ligga högst 1,2 meter över golv'),
      bbr('fire', 'rescue-distance', '5-721', Object.assign({ max: 50, property: 0, cond: 'straight' }, ADVICE), 'byggnadens angreppspunkt bör understiga 50 meter'),
    ];

    /** The set of the register an act belongs to, among those that hold rules. @param {string} act */
    const setOf = (act) => /** @type {any} */ (rulesets.SETS.find((s) => s.values && s.values.rules && (s.acts || []).some((a) => a.id === act)));
    /** The tables by country, each rule with its set and subject. @type {Record<string, any[]>} */
    const TABLES = Object.fromEntries(Object.entries({ SE }).map(([code, list]) => [code, list.map((r) => { const s = setOf(r.regulation.id); return Object.assign({}, r, { set: s.id, subject: s.subject }); })]));
    const RULES = TABLES.SE;

    /** What is measured without a rule, by subject; named by rulelib.bare.<id>. @type {any[]} */
    const BARE = [
      { id: 'ramp-slope', subject: 'access', measure: 'ramps', value: 'slope', unit: 'ratio' },
      { id: 'door-width', subject: 'access', measure: 'doors', value: 'width', unit: 'm' },
      { id: 'storey-rise', subject: 'access', measure: 'buildings', value: 'rise', unit: 'm' },
      { id: 'lifts', subject: 'access', measure: 'buildings', value: 'lifts', unit: 'count' },
      { id: 'lift-size', subject: 'access', measure: 'lifts', value: 'short_side', also: [{ value: 'long_side' }], unit: 'm' },
      { id: 'charging-height', subject: 'access', measure: 'charging', value: 'low', also: [{ value: 'top' }], form: 'range', unit: 'm' },
      { id: 'walk-slope', subject: 'access', measure: 'walks', value: 'slope', unit: 'ratio' },
      { id: 'walk-width', subject: 'access', measure: 'walks', value: 'width', unit: 'm' },
      { id: 'setdown-distance', subject: 'access', measure: 'setdowns', value: 'distance', unit: 'm' },
      { id: 'door-height', subject: 'safety', measure: 'doors', value: 'height', unit: 'm' },
      { id: 'stair-headroom', subject: 'safety', measure: 'stairs', value: 'headroom', unit: 'm' },
      { id: 'stair-riser', subject: 'safety', measure: 'stairs', value: 'riser_height', unit: 'm' },
      { id: 'stair-handrails', subject: 'safety', measure: 'stairs', value: 'handrails', unit: 'count' },
      { id: 'stair-clear', subject: 'safety', measure: 'stairclears', value: 'clear', unit: 'm' },
      { id: 'ramp-handrails', subject: 'safety', measure: 'rampsides', value: 'sides', unit: 'count' },
      { id: 'door-stair', subject: 'safety', measure: 'doorstairs', value: 'distance', unit: 'm' },
      { id: 'overhang', subject: 'safety', measure: 'overhangs', value: 'clear', unit: 'm' },
      { id: 'passage-height', subject: 'safety', measure: 'passages', value: 'height', unit: 'm' },
      { id: 'window-sill', subject: 'safety', measure: 'openings', value: 'sill', unit: 'm' },
      { id: 'floor-edge', subject: 'safety', measure: 'drops', value: 'open', unit: 'm' },
      { id: 'guard-height', subject: 'safety', measure: 'guards', value: 'height', unit: 'm' },
      { id: 'guard-openings', subject: 'safety', measure: 'guards', value: 'opening', unit: 'm' },
      { id: 'guard-gap', subject: 'safety', measure: 'guards', value: 'gap', unit: 'm' },
      { id: 'escape-window', subject: 'fire', measure: 'windows', value: 'width', also: [{ value: 'height' }], when: { field: 'exit', over: 0 }, unit: 'm' },
      { id: 'escape-sill', subject: 'fire', measure: 'windows', value: 'sill', when: { field: 'exit', over: 0 }, unit: 'm' },
      { id: 'rescue-distance', subject: 'fire', measure: 'rescue', value: 'distance', unit: 'm' },
    ].map((r) => Object.assign(r, { bare: true, property: 0 }));
    /** What a rule's `tells` measures, and how: the bare measures and those that only make sense with a limit. @type {Record<string, any>} */
    const MEASURED = Object.fromEntries(BARE.concat([{ id: 'glass-sill', measure: 'windows', value: 'sill', unit: 'm' },
      // Rooms, buildings and places for the rescue service (P-1766).
      { id: 'room-height', measure: 'stays', value: 'height', unit: 'm' }, { id: 'room-area', measure: 'stays', value: 'floor', unit: 'm2' }, { id: 'view-sill', measure: 'stays', value: 'sill', unit: 'm' }, { id: 'window-free', measure: 'stays', value: 'free', unit: 'm' },
      { id: 'work-height', measure: 'workrooms', value: 'height', unit: 'm' }, { id: 'work-area', measure: 'workrooms', value: 'floor', unit: 'm2' }, { id: 'home-area', measure: 'homes', value: 'area', unit: 'm2' }, { id: 'home-reach', measure: 'dwellings', value: 'lacking', unit: 'count', when: { field: 'homes', over: 2 } }, { id: 'home-storey', measure: 'dwellings', value: 'storey', unit: 'count', when: { field: 'homes', over: 2 } }, { id: 'home-share', measure: 'dwellings', value: 'share', unit: 'count', when: { field: 'homes', over: 2 } }, { id: 'lift-door', measure: 'doors', value: 'width', unit: 'm', when: { field: 'lift', over: 0 } }, { id: 'home-store', measure: 'homes', value: 'store', unit: 'm2' }, { id: 'storey-height', measure: 'storeyheights', value: 'height', unit: 'm' },
      { id: 'building-gap', measure: 'gaps', value: 'distance', unit: 'm' }, { id: 'escape-rise', measure: 'windows', value: 'rise', when: { field: 'exit', over: 0 }, unit: 'm' },
      { id: 'road-width', measure: 'roads', value: 'width', unit: 'm' }, { id: 'road-slope', measure: 'roads', value: 'slope', unit: 'ratio' }, { id: 'ladder-area', measure: 'ladders', value: 'short', unit: 'm' }, { id: 'ladder-slope', measure: 'ladders', value: 'slope', unit: 'ratio' }]).map((/** @type {any} */ { id, measure, value, unit, also, form, when }) => [id, Object.assign({ measure, value, unit }, also ? { also } : {}, form ? { form } : {}, when ? { when } : {})]));
    TABLES.SE = RULES.concat(BBR_30());
    for (const [code, make] of Object.entries(nordic)) TABLES[code] = make().map((/** @type {any} */ r) => Object.assign({}, MEASURED[r.tells], r));
    const SUBJECTS = ['access', 'safety', 'fire', 'work'];
    /** The rules of the sets the workspace uses, in the table's order, and after them what is only measured in the other subjects. @returns {any[]} */
    function inEffect() {
      const sets = SUBJECTS.map((s) => choice.current(s).set); const all = Object.values(TABLES).flat();
      const rules = all.filter((r) => sets.some((s) => s && (s.id === r.set || (s.values && s.values.as === r.set)))); const ruled = new Set(rules.map((r) => r.subject));
      return rules.concat(BARE.filter((r) => !ruled.has(r.subject)));
    }

    return { TABLES, RULES, BARE, MEASURED, JUDGE_WIDTH, JUDGE_HEIGHT, inEffect };
  });
})();

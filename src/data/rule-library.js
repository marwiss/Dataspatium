// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The rule library (PLAN 28 step 7, P5; the study's idea 28): rules from Boverket's building regulations that have a number to try,
 * each with the section it rests on. A rule names its regulation and section as the statute book's service names them, the words of
 * the section it was written against (`quote`) and the day it was written; `verify` fetches the section's text in force (api/bfs, on
 * the person's press and with consent) and says whether the words still stand there, so that a rule whose section has changed is
 * flagged instead of trusted. `evaluate` tries the measures the wheel reads in a model (data/ifc-ops.ruleMeasuresOf) against the rules.
 *
 * The rules start with the few sections that give a measure (the new building rules mostly lack general advice and references):
 * - a ramp slopes at most 1:12 (BFS 2024:12 2 kap. 4 §), read from Pset_RampFlightCommon.Slope;
 * - an opening for free passage is at least 0.80 m (BFS 2024:12 1 kap. 6 §), against the door's overall width: a door narrower than
 *   0.80 m fails, and one under JUDGE_WIDTH is for a person to judge, since its frame and leaf take from the free passage;
 * - the free height in doors and other communication spaces is at least 2.00 m (BFS 2024:9 2 kap. 25 §), against the door's overall
 *   height in the same way;
 * - where the difference in level is more than 1 m there is a lift (BFS 2024:12 2 kap. 2 §), against the difference between the
 *   building's highest and lowest storey (IfcBuildingStorey.Elevation): a building that has a lift (IfcTransportElement ELEVATOR)
 *   meets it whatever the difference (`unless`). It is not written as an IDS specification or an IfcMetric, which cannot say "unless";
 * - a lift has a free space whose short side is at least 1 100 mm (BFS 2024:12 2 kap. 5 §), against the shorter of
 *   Pset_TransportElementElevator's ClearWidth and ClearDepth;
 * - in a building with more than ten storeys there is more than one lift (BFS 2024:12 2 kap. 5 § third paragraph), against the
 *   building's lifts: it applies only to such buildings (`when`), and is neither IDS nor an IfcMetric;
 * - the car of a firefighting lift has a free measure of at least 1.1 x 2.1 m (BFS 2024:7 2 kap. 43 §), against the lifts whose
 *   Pset_TransportElementElevator.FireFightingLift is true: the short side at least 1.1 m and (`also`) the long side at least 2.1 m;
 * - the free height in stairs is at least 2.00 m (BFS 2024:9 2 kap. 25 §), against the least Pset_StairFlightCommon.Headroom of a
 *   stair's flights;
 * - openings between the treads of a stair are at most 100 mm (BFS 2024:9 2 kap. 6 §), against the highest riser of its flights:
 *   a riser no higher than that leaves no larger opening, and above it the opening depends on whether the risers are closed, which
 *   the model does not say, so a person judges (`soft`: past the limit is to judge, not a failure);
 * - stairs have handrails on both sides (BFS 2024:9 2 kap. 12 §), against the runs of the railings that are parts of the stair;
 *   one is enough where a second is not needed, and a handrail may be modelled apart from the stair, so fewer than two is to judge.
 * The new rules give no measure for a step's rise or going, so no rule tries them; the guards where young children can be
 * (2 kap. 11 §) are information on the card, since the model does not say where children are.
 * Which doors and ramps the sections apply to (the accessible ones, those of communication spaces) is for a person to say: the card
 * says so, and every finding is a support, not a decision. Nothing in the model changes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/rule-library', ['api/bfs'], (bfs) => {
    const BFS_2024_12 = { id: 'BFS2024-12', forfattning: 'BFS 2024:12', ikraft: '2025-07-01', link: 'https://rinfo.boverket.se/BFS2024-12/pdf/BFS2024-12.pdf' };
    const BFS_2024_7 = { id: 'BFS2024-7', forfattning: 'BFS 2024:7', ikraft: '2025-07-01', link: 'https://rinfo.boverket.se/BFS2024-7/pdf/BFS2024-7.pdf' };
    const BFS_2024_9 = { id: 'BFS2024-9', forfattning: 'BFS 2024:9', ikraft: '2025-07-01', link: 'https://rinfo.boverket.se/BFS2024-9/pdf/BFS2024-9.pdf' };
    /** A door this many metres wide or wider has a free passage of at least 0.80 m with an ordinary frame and leaf. */
    const JUDGE_WIDTH = 0.9;
    /** A door this many metres high or higher has a free height of at least 2.00 m with an ordinary frame. */
    const JUDGE_HEIGHT = 2.1;
    /** Rounding in the model: a slope or measure within this of the limit meets it. */
    const TOLERANCE = 1e-4;
    /**
     * The rules: what they measure (`measure` the list in the wheel's answer, `value` the field), the limit (`max` or `min`), from
     * where a person judges (`judge`), and the section with its words and the day they were read.
     * The limit's unit (`unit`: a ratio, or metres) is for writing the rule as a requirement in IFC (IfcMetric), and `property` the
     * property requirement of PBL 8 kap. 4 § the section serves, for a control point made of the rule. `unless` names a count in the
     * measures that meets the rule whatever the value (a building's lifts), and `when` the elements the rule applies to (a field over
     * a number: buildings with more than ten storeys), and `also` further measures of the same element that must meet their bounds
     * too (a lift car's long side); a rule with any of them is not written as IDS or as an IfcMetric. `soft` makes a value past the
     * limit one for a person to judge, where the model may not show all that the section asks (closed risers, a handrail apart).
     * @type {Array<{id: string, measure: 'ramps'|'doors'|'buildings'|'lifts'|'stairs', soft?: boolean, value: string, unit: 'ratio'|'m', property: number, max?: number, min?: number, judge?: number, unless?: string, when?: {field: string, over: number}, also?: Array<{value: string, min?: number, max?: number}>, regulation: any, paragraph: string, section: string, quote: string, written: string}>}
     */
    const RULES = [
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
    ];
    const ORDER = { fail: 3, warn: 2, unknown: 1, ok: 0 };

    /**
     * A measured value against a rule: ok, warn (for a person to judge), fail, or unknown when the model does not give it; ok
     * whatever the value when the element has what the rule's `unless` names (a lift). @param {any} rule @param {any} v @param {any} [element]
     */
    function statusOf(rule, v, element) {
      if (rule.unless && element && Number(element[rule.unless]) > 0) return 'ok';
      if (v === null || v === undefined || !Number.isFinite(Number(v))) return 'unknown';
      const x = Number(v);
      const past = rule.soft ? 'warn' : 'fail';
      if (rule.max !== undefined) return x > rule.max + TOLERANCE ? past : 'ok';
      if (rule.min !== undefined && x < rule.min - TOLERANCE) return past;
      if (rule.judge !== undefined && x < rule.judge - TOLERANCE) return 'warn';
      return 'ok';
    }
    /** The worst of a rule's own measure and its `also` measures of the same element. */
    function statusOfAll(rule, e) {
      let worst = statusOf(rule, e[rule.value], e);
      for (const a of rule.also || []) {
        const s = statusOf({ max: a.max, min: a.min }, e[a.value], e);
        if (ORDER[s] > ORDER[worst]) worst = s;
      }
      return worst;
    }

    /**
     * The rules tried on a model's measures: per rule its status (the worst of its elements; `none` when the model has nothing it
     * applies to), the count per status and the elements, worst first.
     * @param {{ramps?: any[], doors?: any[], buildings?: any[], lifts?: any[], stairs?: any[]}} measures the wheel's answer
     * @returns {Array<{rule: any, status: string, counts: Record<string, number>, items: Array<{guid: string, label: string, value: number|null, status: string}>}>}
     */
    function evaluate(measures) {
      return RULES.map((rule) => {
        const all = Array.isArray(measures && measures[rule.measure]) ? measures[rule.measure] : [];
        const list = rule.when ? all.filter((e) => Number(e && e[rule.when.field]) > rule.when.over) : all;
        const items = list.map((e) => ({ guid: String(e.guid || ''), label: String(e.label || ''), value: e[rule.value] === null || e[rule.value] === undefined ? null : Number(e[rule.value]), status: statusOfAll(rule, e),
          also: (rule.also || []).map((a) => (e[a.value] === null || e[a.value] === undefined ? null : Number(e[a.value]))) }));
        items.sort((a, b) => ORDER[b.status] - ORDER[a.status]);
        const counts = { fail: 0, warn: 0, unknown: 0, ok: 0 };
        for (const it of items) counts[it.status] += 1;
        const status = !items.length ? 'none' : items[0].status;
        return { rule, status, counts, items };
      });
    }

    const words = (s) => String(s || '').replace(/[   ]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

    /**
     * The section a rule rests on, as it reads in the statute book's service today (api/bfs; fetched on the person's press, through
     * the consent for the purpose api), and whether the rule's words still stand in it: `changed` is true when they do not, and the
     * rule must then be read against the new text before it is trusted.
     * @param {any} rule one of RULES @param {{signal?: AbortSignal}} [options]
     */
    async function verify(rule, options = {}) {
      const section = await bfs.section(rule.regulation, rule.paragraph, options);
      return { section, label: bfs.label(section), changed: !words(section.text).includes(words(rule.quote)) };
    }

    /** A rule's reference in words, e.g. "BFS 2024:12 2 kap. 4 §". @param {any} rule */
    const reference = (rule) => `${rule.regulation.forfattning} ${rule.section}`;

    /**
     * A rule's section as a control point's requirement from the statute book (the fields api/bfs `section` gives, without the text,
     * which the point fetches when the person asks). @param {any} rule
     */
    const requirementOf = (rule) => ({ regulation: rule.regulation.forfattning, abbreviation: '', id: rule.regulation.id, paragraph: rule.paragraph, heading: '',
      inForce: rule.regulation.ikraft, updated: '', link: rule.regulation.link, fetched: '' });

    /** A section as the statute book's service names it ("2_4", "2-4", "2:4") in one form. */
    const sectionKey = (v) => String(v || '').trim().replace(/[_:]/g, '-').replace(/\s+/g, '');

    /**
     * The rule a requirement from the statute book rests on (api/bfs `section`, a control point's `requirementRef`): the one with
     * the same regulation and section, or null; where several rules rest on one section (2 kap. 5 §: a lift's size, and more than
     * one lift in a tall building), the one whose words stand in the requirement's text. Used to write the requirement as a measurable
     * objective (KPL-15) and to know which rules have their control point.
     * @param {{regulation?: string, paragraph?: string}|null|undefined} ref @param {string} [text] the requirement's text
     */
    function ruleFor(ref, text) {
      if (!ref || !ref.regulation || !ref.paragraph) return null;
      const key = sectionKey(ref.paragraph);
      const found = RULES.filter((r) => r.regulation.forfattning === String(ref.regulation).trim() && sectionKey(r.paragraph) === key);
      if (found.length > 1 && text) {
        // The longest quote that stands in the text: a stair's free height quotes more of 2 kap. 25 § than a door's.
        const said = words(text);
        const by = found.filter((r) => said.includes(words(r.quote))).sort((a, b) => b.quote.length - a.quote.length)[0];
        if (by) return by;
      }
      return found[0] || null;
    }

    /**
     * Where a rule's measure stands in IFC, for writing it as an IDS specification: the classes (with the IFC versions that have
     * them; IDS names a class without its subtypes) and the property or quantity it reads, with its data type. A door's width and
     * height are read from Qto_DoorBaseQuantities, not from OverallWidth and OverallHeight: a checker converts a property's value
     * to SI units before it compares, an attribute's it does not (ifctester), so a door in millimetres would pass any bound. A class
     * may name its predefined type, and a measure may be several properties that all meet the bound (a lift's short side: both its
     * clear width and its clear depth).
     */
    const IDS_FORM = {
      ramps: { classes: [['IFCRAMPFLIGHT', 'IFC4 IFC4X3_ADD2']], property: { slope: ['Pset_RampFlightCommon', 'Slope', 'IFCPLANEANGLEMEASURE'] } },
      doors: { classes: [['IFCDOOR', 'IFC4 IFC4X3_ADD2'], ['IFCDOORSTANDARDCASE', 'IFC4']],
        property: { width: ['Qto_DoorBaseQuantities', 'Width', 'IFCLENGTHMEASURE'], height: ['Qto_DoorBaseQuantities', 'Height', 'IFCLENGTHMEASURE'] } },
      lifts: { classes: [['IFCTRANSPORTELEMENT', 'IFC4 IFC4X3_ADD2', 'ELEVATOR']],
        property: { short_side: [['Pset_TransportElementElevator', 'ClearWidth', 'IFCPOSITIVELENGTHMEASURE'], ['Pset_TransportElementElevator', 'ClearDepth', 'IFCPOSITIVELENGTHMEASURE']] } },
    };
    const xmlText = (v) => String(v === null || v === undefined ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    /** A limit in IDS: in SI units, so a slope (rise over run) as the angle in radians. */
    const limitOf = (rule) => {
      const x = rule.max !== undefined ? rule.max : rule.min;
      return rule.measure === 'ramps' ? Math.atan(x) : x;
    };

    /**
     * The rules as an IDS 1.0 file (P5, IDS rules with their section): one specification per rule that IDS can say and class (not the
     * lift, whose "unless" IDS cannot say), named by its section,
     * its identifier the rule's, its description the section's words and its instructions what the rule reads and when a person
     * judges. The limit is a bound on the property or quantity in SI units (a slope as an angle in radians), and the requirement is
     * optional: an element that lacks the value is not failed, as the rule library says unknown. What a person judges (a door between
     * 0.80 and 0.90 m) passes here as it does not fail in the rule library.
     * @param {{title?: string, date?: string, instructions?: (rule: any) => string}} [options] the file's title, its date (YYYY-MM-DD)
     *   and the words of each rule's instructions (the card's help)
     * @returns {string}
     */
    function toIds(options = {}) {
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(options.date || '')) ? String(options.date) : new Date().toISOString().slice(0, 10);
      const written = RULES.map((r) => r.written).sort().pop();
      const specs = [];
      const said = RULES.filter((r) => IDS_FORM[r.measure] && !r.when && !r.unless && !r.also);
      for (const rule of said) {
        const form = IDS_FORM[rule.measure];
        const bound = `<xs:${rule.max !== undefined ? 'maxInclusive' : 'minInclusive'} value="${limitOf(rule)}"/>`;
        const value = `<value><xs:restriction base="xs:double">${bound}</xs:restriction></value>`;
        const read = form.property[rule.value];
        const requirement = (Array.isArray(read[0]) ? read : [read]).map(([set, name, type]) =>
          `<property dataType="${type}" cardinality="optional"><propertySet><simpleValue>${set}</simpleValue></propertySet><baseName><simpleValue>${name}</simpleValue></baseName>${value}</property>`).join('');
        const instructions = options.instructions ? options.instructions(rule) : '';
        for (const [cls, versions, predefined] of form.classes) {
          specs.push(`    <specification name="${xmlText(reference(rule))}" ifcVersion="${versions}" identifier="${xmlText(rule.id)}" description="${xmlText(rule.quote)}"${instructions ? ` instructions="${xmlText(instructions)}"` : ''}>
      <applicability minOccurs="0" maxOccurs="unbounded"><entity><name><simpleValue>${cls}</simpleValue></name>${predefined ? `<predefinedType><simpleValue>${predefined}</simpleValue></predefinedType>` : ''}</entity></applicability>
      <requirements>${requirement}</requirements>
    </specification>`);
        }
      }
      return `<?xml version="1.0" encoding="UTF-8"?>
<ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://standards.buildingsmart.org/IDS http://standards.buildingsmart.org/IDS/1.0/ids.xsd">
  <info>
    <title>${xmlText(options.title || 'SE-Dataspatium_Regler')}</title>
    <copyright>Dataspatium</copyright>
    <version>${written}</version>
    <description>${xmlText(said.map(reference).join('; '))}</description>
    <date>${date}</date>
  </info>
  <specifications>
${specs.join('\n')}
  </specifications>
</ids>
`;
    }

    return { RULES, JUDGE_WIDTH, JUDGE_HEIGHT, TOLERANCE, statusOf, evaluate, verify, reference, ruleFor, requirementOf, toIds };
  });
})();

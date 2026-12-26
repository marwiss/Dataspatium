// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The rule library (PLAN 28 step 7, P5; the study's idea 28): rules from Boverket's building regulations that have a number to try,
 * each with the section it rests on. A rule names its regulation and section as the statute book's service names them, the words of
 * the section it was written against (`quote`) and the day it was written; `verify` fetches the section's text in force (api/bfs, on
 * the person's press and with consent) and says whether the words still stand there, so that a rule whose section has changed is
 * flagged instead of trusted. `evaluate` tries the measures the wheel reads in a model (data/ifc-ops.ruleMeasuresOf) against the rules.
 * The rules stand in one table per country (data/rule-tables), and those of the workspace's rule sets are tried; in a subject the app
 * holds no rules for, the same things are measured and held against nothing (B-289): such a rule is `bare` and its status `measured`.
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
 * - from the geometry (analysis/rule-geometry): a window for escape (Pset_WindowCommon.FireExit) opens at least 0.50 x 0.60 m, together
 *   1.50 m, and sits at most 1.20 m over the floor (BFS 2024:7 2 kap. 26 §), against the window's whole size, so that a person judges
 *   within FRAME of the limit; at least 0.8 m from a door to a stair or ramp that goes down (BFS 2024:9 2 kap. 7 §), which fails only
 *   for a door marked FireExit (`hard`) and is else to judge; parts lower than 2.20 m over where one walks (2 kap. 26 §); glass lower
 *   than 0.6 m, with a fall of more than 2 m behind it (2 kap. 30 §) or that can cut (2 kap. 31 §; glass said tempered or laminated
 *   meets it); a charging point's height (BFS 2026:4 2 kap. 8 §); a walkway's slope, and the straight distance to the place for
 *   setting down and for the rescue service (BFS 2024:13 2 kap. 3 and 5 §§ and 3 kap. 1 §), all to judge, since the model says
 *   neither which entrances and walkways are the accessible ones nor what there is on the street. None of these is written as IDS.
 *   Also (all to judge but the height of a room): windows and outer doors lower than 1.80 m over the floor with a fall of 2.0 m or more
 *   (BFS 2024:9 2 kap. 4 §); a floor's edges with a fall and no guard (2 kap. 10 §; the fall of 0.5 m it is measured from is ours, the
 *   section gives none); a guard's height, largest opening and gap to the floor (2 kap. 11 §, for where young children can be, which
 *   the model does not say); handrails on both sides of a ramp (2 kap. 12 §); the free height over a stair and in rooms for
 *   communication (2 kap. 25 §); glass lower than 1.5 m in such rooms (2 kap. 31 §); a walkway's width (BFS 2024:13 2 kap. 1 §).
 * The new rules give no measure for a step's rise or going, so no rule tries them.
 * Which doors and ramps the sections apply to (the accessible ones, those of communication spaces) is for a person to say: the card
 * says so, and every finding is a support, not a decision. Nothing in the model changes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/rule-library', ['api/bfs', 'data/rule-tables'], (bfs, tables) => {
    const { RULES, TABLES, JUDGE_WIDTH, JUDGE_HEIGHT } = tables;
    /** Rounding in the model: a slope or measure within this of the limit meets it. */
    const TOLERANCE = 1e-4;
    const ORDER = { fail: 3, warn: 2, unknown: 1, ok: 0, measured: 0 };

    /**
     * A measured value against a rule: ok, warn (for a person to judge), fail, or unknown when the model does not give it; ok
     * whatever the value when the element has what the rule's `unless` names (a lift). @param {any} rule @param {any} v @param {any} [element]
     */
    function statusOf(rule, v, element) {
      if (rule.unless && element && Number(element[rule.unless]) > 0) return 'ok';
      if (v === null || v === undefined || !Number.isFinite(Number(v))) return 'unknown';
      if (rule.bare) return 'measured';
      const x = Number(v);
      const past = rule.soft && !(rule.hard && element && Number(element[rule.hard]) > 0) ? 'warn' : 'fail';
      if (rule.max !== undefined) return x > rule.max + TOLERANCE ? past : rule.judge !== undefined && x > rule.judge + TOLERANCE ? 'warn' : 'ok';
      if (rule.min !== undefined && x < rule.min - TOLERANCE) return past;
      if (rule.judge !== undefined && x < rule.judge - TOLERANCE) return 'warn';
      return 'ok';
    }
    /** The worst of a rule's own measure and its `also` measures of the same element. */
    function statusOfAll(rule, e) {
      let worst = statusOf(rule, e[rule.value], e);
      for (const a of rule.also || []) {
        const s = statusOf(a, e[a.value], e);
        if (ORDER[s] > ORDER[worst]) worst = s;
      }
      return worst;
    }

    /**
     * The rules tried on a model's measures: per rule its status (the worst of its elements; `none` when the model has nothing it
     * applies to), the count per status and the elements, worst first.
     * What is only measured stands with the least value first, and what lacks it last.
     * @param {Record<string, any>} measures from `measure` @param {any[]} [rules] those in effect unless given
     * @returns {Array<{rule: any, status: string, counts: Record<string, number>, items: Array<{guid: string, label: string, value: number|null, status: string}>}>}
     */
    function evaluate(measures, rules = tables.inEffect()) {
      return rules.map((rule) => {
        const all = Array.isArray(measures && measures[rule.measure]) ? measures[rule.measure] : [];
        const list = rule.when ? all.filter((e) => Number(e && e[rule.when.field]) > rule.when.over) : all;
        const items = list.map((e) => ({ guid: String(e.guid || ''), label: String(e.label || ''), value: e[rule.value] === null || e[rule.value] === undefined ? null : Number(e[rule.value]), status: statusOfAll(rule, e),
          also: (rule.also || []).filter((a) => !a.quiet).map((a) => (e[a.value] === null || e[a.value] === undefined ? null : Number(e[a.value]))) }));
        items.sort((a, b) => (rule.bare ? (a.value === null ? 1 : 0) - (b.value === null ? 1 : 0) || Number(a.value) - Number(b.value) : ORDER[b.status] - ORDER[a.status]));
        const counts = /** @type {Record<string, number>} */ (rule.bare ? { unknown: 0, measured: 0 } : { fail: 0, warn: 0, unknown: 0, ok: 0 });
        for (const it of items) counts[it.status] += 1;
        const status = !items.length ? 'none' : items[0].status;
        return { rule, status, counts, items };
      });
    }

    /**
     * What a building with a difference in level and no lift comes to by what it is (P-366; PBF 3 kap. 4–4 b and 18–18 b §§): a dwelling
     * need not be reached by lift in a building of fewer storeys than `limits` says, premises always have to, and in an altered or moved
     * building the requirement is for what is altered, which the model does not say. Without an answer it depends on it.
     * @param {{storeys: number|null, work: string, homes: string}} a `work`: new, altered, moved or ''; `homes`: only, mixed, none or ''
     * @param {{new: number, altered: number}} limits data/rulesets WORKS' `lift`
     * @returns {{status: 'ok'|'warn'|'fail', why: 'ask'|'few'|'mixed'|'needed'|'altered'}}
     */
    function liftOf(a, limits) {
      if (!a.work || !a.homes || (a.homes !== 'none' && !Number.isFinite(a.storeys))) return { status: 'warn', why: 'ask' };
      if (a.homes !== 'none' && Number(a.storeys) < (a.work === 'new' ? limits.new : limits.altered)) return a.homes === 'only' ? { status: 'ok', why: 'few' } : { status: 'warn', why: 'mixed' };
      return a.work === 'new' ? { status: 'fail', why: 'needed' } : { status: 'warn', why: 'altered' };
    }
    /** Results with other statuses for some elements: counted and ordered again. @param {any[]} results evaluate's @param {string} id the rule's @param {(item: any) => string|null} of null keeps the status */
    function restated(results, id, of) {
      return results.map((r) => {
        if (r.rule.id !== id || r.rule.bare || !r.items.length) return r;
        const items = r.items.map((/** @type {any} */ x) => { const status = of(x); return status ? Object.assign({}, x, { status }) : x; }).sort((/** @type {any} */ a, /** @type {any} */ b) => ORDER[b.status] - ORDER[a.status]);
        const counts = /** @type {Record<string, number>} */ ({ fail: 0, warn: 0, unknown: 0, ok: 0 }); for (const x of items) counts[x.status] += 1;
        return Object.assign({}, r, { items, counts, status: items[0].status });
      });
    }

    /**
     * All that the rules measure in a model: the wheel's part, which may start Python (data/ifc-ops.ruleMeasuresOf), and the geometry's
     * (analysis/rule-geometry). Without a geometry to read, `geometry_error` says why and its rules have nothing to try.
     * @param {string} datasetId @returns {Promise<any>}
     */
    async function measure(datasetId) {
      const read = (await D.ensure(['recipes'], () => D.require('data/ifc-ops').ruleMeasuresOf(datasetId))) || {};
      try { return Object.assign({}, await D.ensure(['draw'], () => D.require('analysis/rule-geometry').measure(datasetId)), read); } catch (err) { return Object.assign({}, read, { geometry_error: String((err && err.message) || err) }); }
    }

    /** What stands where a rule has no words of its text: which wording was read, or that the publisher has it. @param {any} rule */
    const unquoted = (rule) => D.require('ui/i18n').t(rule.regulation.wording ? 'rulesets.wording.' + rule.regulation.wording : 'rulelib.unquoted');
    const words = (s) => String(s || '').replace(/[   ]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();

    /**
     * The section a rule rests on, as it reads in the statute book's service today (api/bfs; fetched on the person's press, through
     * the consent for the purpose api), and whether the rule's words still stand in it: `changed` is true when they do not, and the
     * rule must then be read against the new text before it is trusted.
     * @param {any} rule one of RULES @param {{signal?: AbortSignal}} [options]
     */
    async function verify(rule, options = {}) {
      // Only Boverket has a service that gives a section's text: elsewhere the words that were read, and where to read on.
      if (rule.foreign) return { section: { text: rule.quote, link: rule.regulation.link, inForce: rule.regulation.ikraft, updated: '' }, label: reference(rule), changed: false, kept: true };
      const section = await bfs.section(rule.regulation, rule.paragraph, options);
      return { section, label: bfs.label(section), changed: !words(section.text).includes(words(rule.quote)) };
    }

    /** A limit in words, by the rule's unit. */
    const limitWords = (/** @type {any} */ rule, /** @type {number} */ v) => { const { t, formatNumber } = D.require('ui/i18n');
      return rule.unit === 'ratio' ? t('rulelib.value.slope', { n: formatNumber(1 / v, { maximumFractionDigits: 1 }) }) : rule.unit === 'count' ? t('rulelib.value.count', { n: v }) : rule.unit === 'm2' ? t('rulelib.value.area', { v: formatNumber(v, { maximumFractionDigits: 1 }) }) : t('rulelib.value.metres', { v: formatNumber(v, { maximumFractionDigits: 2 }) }); };
    /** What a rule is called: its own title, else what it measures with its limit. @param {any} rule */
    function titleOf(rule) {
      const { t, formatNumber } = D.require('ui/i18n');
      if (rule.bare) return t('rulelib.bare.' + rule.id);
      if (!rule.tells) return t('rulelib.rule.' + rule.id);
      const v = rule.max !== undefined ? rule.max : rule.min; const more = (rule.also || []).filter((/** @type {any} */ a) => !a.quiet && a.min !== undefined);
      const said = more.length && rule.min !== undefined ? t('rulelib.value.size', { a: formatNumber(v), b: more.map((/** @type {any} */ a) => formatNumber(a.min)).join(' × ') }) : limitWords(rule, v);
      return t('rulelib.titled', { what: t('rulelib.bare.' + (rule.as || rule.tells)), limit: rule.max === 0 ? t('rulelib.limit.none') : t(rule.max !== undefined ? 'rulelib.limit.max' : 'rulelib.limit.min', { v: said }) });
    }
    /** What a rule is read from and applies to, '' for what is only measured. @param {any} rule */
    function helpOf(rule) {
      const { t } = D.require('ui/i18n');
      if (rule.bare) return '';
      return rule.tells ? [t(rule.advice === 'guide' || rule.advice === 'refer' ? 'rulelib.advice.' + rule.advice : rule.advice ? 'rulelib.advice' : rule.soft ? 'rulelib.binding.soft' : 'rulelib.binding'), rule.cond ? t('rulelib.cond.' + rule.cond) : ''].filter(Boolean).join(' ') : t('rulelib.rule.' + rule.id + '.help');
    }
    /** A rule's reference in words, e.g. "BFS 2024:12 2 kap. 4 §"; '' for what is only measured. @param {any} rule */
    const reference = (rule) => (rule.bare ? '' : `${rule.regulation.forfattning} ${rule.section}`);

    /**
     * A rule's section as a control point's requirement from the statute book (the fields api/bfs `section` gives, without the text,
     * which the point fetches when the person asks). @param {any} rule
     */
    const requirementOf = (rule) => ({ regulation: rule.regulation.forfattning, abbreviation: '', id: rule.regulation.id, paragraph: rule.paragraph, heading: '',
      inForce: rule.regulation.ikraft, updated: '', link: rule.regulation.link, fetched: '', ...(rule.foreign ? { rule: rule.id } : {}) });

    /** A section as the statute book's service names it ("2_4", "2-4", "2:4") in one form. */
    const sectionKey = (v) => String(v || '').trim().replace(/[_:]/g, '-').replace(/\s+/g, '');

    /**
     * The rule a requirement from the statute book rests on (api/bfs `section`, a control point's `requirementRef`): the one with
     * the same regulation and section, or null; where several rules rest on one section (2 kap. 5 §: a lift's size, and more than
     * one lift in a tall building), the one whose words stand in the requirement's text. Used to write the requirement as a measurable
     * objective (KPL-15) and to know which rules have their control point.
     * A requirement made of another country's rule names it.
     * @param {{regulation?: string, paragraph?: string, rule?: string}|null|undefined} ref @param {string} [text] the requirement's text
     */
    function ruleFor(ref, text) {
      if (!ref || !ref.regulation || !ref.paragraph) return null;
      const key = sectionKey(ref.paragraph);
      const found = Object.values(TABLES).flat().filter((r) => r.regulation.forfattning === String(ref.regulation).trim() && sectionKey(r.paragraph) === key);
      const named = ref.rule && found.find((r) => r.id === ref.rule); if (named) return named;
      if (found.length > 1 && text) {
        // The longest quote that stands in the text: a stair's free height quotes more of 2 kap. 25 § than a door's.
        const said = words(text);
        const by = found.filter((r) => r.quote && said.includes(words(r.quote))).sort((a, b) => b.quote.length - a.quote.length)[0];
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
    const xmlText = (v) => String(v === null || v === undefined ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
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
     * @param {{title?: string, rules?: any[], date?: string, instructions?: (rule: any) => string}} [options] the file's title, its date (YYYY-MM-DD)
     *   and the words of each rule's instructions (the card's help); `rules`, else those of 2025; advice is no requirement and is left out
     * @returns {string}
     */
    function toIds(options = {}) {
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(options.date || '')) ? String(options.date) : D.require('ui/i18n').formatDate();
      const rules = (options.rules || RULES).filter((r) => !r.bare && !r.advice);
      const written = rules.map((r) => r.written).sort().pop() || date;
      const specs = [];
      const said = rules.filter((r) => IDS_FORM[r.measure] && !r.when && !r.unless && !r.also);
      for (const rule of said) {
        const form = IDS_FORM[rule.measure];
        const bound = `<xs:${rule.max !== undefined ? 'maxInclusive' : 'minInclusive'} value="${limitOf(rule)}"/>`;
        const value = `<value><xs:restriction base="xs:double">${bound}</xs:restriction></value>`;
        const read = form.property[rule.value];
        const requirement = (Array.isArray(read[0]) ? read : [read]).map(([set, name, type]) =>
          `<property dataType="${type}" cardinality="optional"><propertySet><simpleValue>${set}</simpleValue></propertySet><baseName><simpleValue>${name}</simpleValue></baseName>${value}</property>`).join('');
        const instructions = options.instructions ? options.instructions(rule) : '';
        for (const [cls, versions, predefined] of form.classes) {
          specs.push(`    <specification name="${xmlText(reference(rule))}" ifcVersion="${versions}" identifier="${xmlText(rule.id)}" description="${xmlText(rule.quote || unquoted(rule))}"${instructions ? ` instructions="${xmlText(instructions)}"` : ''}>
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

    return { RULES, inEffect: tables.inEffect, JUDGE_WIDTH, JUDGE_HEIGHT, TOLERANCE, statusOf, evaluate, liftOf, restated, measure, verify, unquoted, reference, titleOf, helpOf, ruleFor, requirementOf, toIds };
  });
})();

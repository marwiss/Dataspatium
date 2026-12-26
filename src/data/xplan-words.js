// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A German plan's codes, classes and changes in words, for the form in Bearbeta and for the commands (P-2792, P-2848). The words are
 * German, as the law and the reader have them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/xplan-words', ['data/xplan-names', 'data/plan-xplan', 'data/plan-xplan-fp'], (names, xplan, xplanFp) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p); const T = xplan.TABLES;
    /** The code lists' words. @type {Record<string, Record<string, any>>} */
    const WORDS = { kind: T.KINDS, zone: T.ZONES, special: T.SPECIAL, bauweise: T.BAUWEISE, houses: T.BEBAUUNG, grenze: T.BORDER, bpStatus: T.STATUS, fpStatus: Object.assign({}, T.STATUS, { 3000: 'Planbeschluss', 4000: 'Wirksam' }), bpType: T.TYPES, fpType: xplanFp.TYPES, green: T.CLASSES.BP_GruenFlaeche[2], public: T.CLASSES.BP_GemeinbedarfsFlaeche[2], wood: T.CLASSES.BP_WaldFlaeche[2], farm: T.CLASSES.BP_Landwirtschaft[2], sport: T.CLASSES.BP_SpielSportanlagenFlaeche[2], supply: T.CLASSES.BP_VerEntsorgung[2], traffic: T.CLASSES.BP_VerkehrsflaecheBesondererZweckbestimmung[2], road: xplanFp.wordsOf('FP_Strassenverkehr')[2], water: T.CLASSES.BP_GewaesserFlaeche[2], flood: T.CLASSES.BP_WasserwirtschaftsFlaeche[2], top: T.TOPS, from: Object.assign({ 1000: 'über NHN', 1100: 'über NN', 1200: 'über NHN (DHHN2016)' }, T.FROM) };
    const CHARACTERS = { 1000: 'Festsetzung im Bebauungsplan', 2000: 'Nachrichtliche Übernahme', 6000: 'Hinweis', 7000: 'Kennzeichnung', 8000: 'Vermerk', 3000: 'Darstellung im Flächennutzungsplan', 9998: 'Unbekannt', 9999: 'Sonstiger Rechtscharakter' };
    const CHARACTERS_BEFORE = { 1000: 'Festsetzung oder Darstellung', 2000: 'Nachrichtliche Übernahme', 3000: 'Hinweis', 4000: 'Vermerk', 5000: 'Kennzeichnung', 9998: 'Unbekannt' };
    /** What a code is called: '' when the app has no word for it. @param {string} list @param {string} code @param {string} version */
    function wordOf(list, code, version) { const table = list === 'character' ? (version >= '6' ? CHARACTERS : CHARACTERS_BEFORE) : list === 'soCharacter' ? {} : WORDS[list] || {}; const w = /** @type {any} */ (table)[code]; return Array.isArray(w) ? (w[0] && list === 'zone' ? `${w[0]} ${w[1]}` : w[1]) : w || ''; }
    /** A class in words, as the reader calls it. @param {string} cls */
    const classWord = (cls) => (cls === 'BP_BaugebietsTeilFlaeche' ? 'Baugebiet' : cls === 'FP_BebauungsFlaeche' ? 'Baufläche' : (xplanFp.wordsOf(cls) || [])[1] || xplan.TOOLS.spoken(cls));
    /** What an object is called: a class in words, and the plan and a text by what they are. @param {string} cls */
    const objectWord = (cls) => (names.isText(cls) ? 'Textabschnitt' : /_Plan$/.test(cls) ? 'Plan' : /_Bereich$/.test(cls) ? 'Bereich' : classWord(cls));
    /** The object a finding is about (data/xplan-check), by its own name when it has one, else by its id. @param {any} f */
    const findingAt = (f) => (!f.cls ? '' : f.called ? `${objectWord(f.cls)} ${f.called}` : `${objectWord(f.cls)} (${f.id})`);
    /** One change in words. @param {any} x data/xplan-edit compare */
    function lineOf(x) { if (x.what === 'whole') return t('xplan.diff.whole'); const name = objectWord(x.cls); if (x.what !== 'changed') return `${name}: ${t('xplan.diff.' + x.what)}`; return `${name}: ` + x.props.map((/** @type {any} */ p) => `${names.labelOf(p.name)} ${p.from || '–'} → ${p.to || '–'}`).join('; '); }
    return { wordOf, classWord, objectWord, findingAt, lineOf };
  });
})();

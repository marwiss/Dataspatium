// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The papers a detailed plan is to have on the municipality's website at each stage (P-1480), after plan- och bygglagen (2010:900) 5 kap.,
 * read in its wording as amended up to SFS 2026:2154:
 *
 * - samråd, 13 §: the proposal, the reasons for it, the planning material that matters and how the municipality means to handle it (the
 *   reasons and the material may be left out when they are plainly not needed), and "i förekommande fall" the base map, the programme, the
 *   main content of development agreements and land allocations, and the comments on the scope of the environmental assessment;
 * - granskning, 21 §: the proposal, base maps, the programme, the samrådsredogörelse of 17 § and the material that matters;
 * - after the granskning, 24 §: the granskningsutlåtande, for at least three weeks;
 * - after the adoption, 29 §: the plan, the planbeskrivning, the samrådsredogörelse, the granskningsutlåtande and the extract of the
 *   minutes, for at least three weeks from the day the adjustment of the minutes is announced.
 * The fastighetsförteckning is excepted from the website in 13 and 21 §§ and is stopped here. None of it holds where it would go against
 * a law or another statute. In legal force nothing is demanded on the web. Pure logic, no words: the texts are i18n keys by the ids.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-papers', [], () => {
    /** Where the law can be read, as consolidated by the government offices. */
    const LAW = 'https://rkrattsbaser.gov.se/sfst?bet=2010:900';
    /** The ways a plan can be made (5 kap. 7 and 7 a §§): standard, extended, extended with a significant environmental effect, coordinated. */
    const PROCEDURES = ['standard', 'utokat', 'miljo', 'samordnat'];
    const DAY = 86400000;
    /**
     * Each stage's papers: `need` is 'must', 'waive' (may be left out when plainly not needed), 'case' (where there is one) or 'free' (not
     * demanded on the web); `page` when the website itself is it.
     * @type {Record<string, Array<{id: string, ref: string, need: string, page?: boolean}>>}
     */
    const PAPERS = {
      arbete: [{ id: 'plankarta', ref: '', need: 'free', page: true }, { id: 'planbeskrivning', ref: '', need: 'free' }],
      samrad: [
        { id: 'plankarta', ref: '5 kap. 13 § första stycket', need: 'must', page: true }, { id: 'planbeskrivning', ref: '5 kap. 13 § första stycket', need: 'waive' }, { id: 'underlag', ref: '5 kap. 13 § första stycket', need: 'waive' },
        { id: 'handlaggning', ref: '5 kap. 13 § första stycket', need: 'must' }, { id: 'grundkarta', ref: '5 kap. 13 § andra stycket 1', need: 'case' }, { id: 'program', ref: '5 kap. 13 § andra stycket 3', need: 'case' },
        { id: 'avtal', ref: '5 kap. 13 § andra stycket 4', need: 'case' }, { id: 'avgransning', ref: '5 kap. 13 § andra stycket 5', need: 'case' },
      ],
      granskning: [
        { id: 'plankarta', ref: '5 kap. 21 § första stycket', need: 'must', page: true }, { id: 'planbeskrivning', ref: '4 kap. 31 § och 5 kap. 21 § första stycket', need: 'must' }, { id: 'grundkarta', ref: '5 kap. 21 § första stycket', need: 'case' },
        { id: 'program', ref: '5 kap. 21 § första stycket', need: 'case' }, { id: 'samradsredogorelse', ref: '5 kap. 17 § och 21 § första stycket', need: 'case' }, { id: 'underlag', ref: '5 kap. 21 § första stycket', need: 'case' },
        { id: 'granskningsutlatande', ref: '5 kap. 24 § andra stycket', need: 'case' },
      ],
      antagen: [
        { id: 'plankarta', ref: '5 kap. 29 § första stycket 2', need: 'must', page: true }, { id: 'planbeskrivning', ref: '5 kap. 29 § första stycket 2', need: 'must' }, { id: 'samradsredogorelse', ref: '5 kap. 17 § och 29 § första stycket 2', need: 'case' },
        { id: 'granskningsutlatande', ref: '5 kap. 29 § första stycket 2', need: 'must' }, { id: 'protokoll', ref: '5 kap. 29 § första stycket 2', need: 'must' },
      ],
      lagakraft: [{ id: 'plankarta', ref: '', need: 'free', page: true }, { id: 'planbeskrivning', ref: '', need: 'free' }, { id: 'protokoll', ref: '', need: 'free' }],
    };
    /** Every sort of paper in the order a reader meets them, with `annat` last. */
    const SORTS = ['planbeskrivning', 'handlaggning', 'samradsredogorelse', 'granskningsutlatande', 'protokoll', 'grundkarta', 'program', 'underlag', 'avtal', 'avgransning', 'annat'];
    /**
     * The papers of a stage. In an extended procedure the comments are answered together in a samrådsredogörelse; in the others that may be
     * done in the granskningsutlåtande (17 §). @param {string} stage @param {string} [procedure]
     */
    function of(stage, procedure = 'standard') {
      const together = procedure === 'utokat' || procedure === 'miljo';
      return (PAPERS[stage] || PAPERS.arbete).map((p) => Object.assign({}, p, p.id === 'samradsredogorelse' && together ? { need: 'must' } : {}));
    }
    /**
     * What is missing at a stage: `missing` what the law demands and is not there, `ask` what is demanded only in some cases and nobody has
     * said anything of. @param {string} stage @param {string} procedure
     * @param {Record<string, string>} state by paper: 'there' a file or an address, 'text' in the planbeskrivning, 'none' not in this case, '' nothing said
     * @returns {{missing: string[], ask: string[]}}
     */
    function lacking(stage, procedure, state) {
      const missing = []; const ask = [];
      for (const p of of(stage, procedure)) {
        const s = state[p.id] || ''; if (p.page || p.need === 'free' || s === 'there' || s === 'text') continue;
        if (p.need === 'must') missing.push(p.id); else if (s !== 'none') ask.push(p.id);
      }
      return { missing, ask };
    }
    const time = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? Date.parse(v + 'T00:00:00Z') : NaN);
    /**
     * The shortest time the law gives for comments, in days with its section; null when it gives none. The granskning may be shorter when
     * everyone concerned agrees (18 §). @param {string} stage @param {string} procedure @returns {{days: number, ref: string}|null}
     */
    function shortest(stage, procedure) {
      if (stage === 'samrad') return procedure === 'utokat' || procedure === 'miljo' ? { days: 21, ref: '5 kap. 11 c §' } : null;
      if (stage !== 'granskning') return null;
      return procedure === 'miljo' ? { days: 30, ref: '5 kap. 18 § andra stycket' } : procedure === 'utokat' ? { days: 21, ref: '5 kap. 18 § andra stycket' } : procedure === 'samordnat' ? { days: 21, ref: '5 kap. 18 a §' } : { days: 14, ref: '5 kap. 18 § andra stycket' };
    }
    /** Whether a time for comments is shorter than the law's, both its days counted. @param {string} stage @param {string} procedure @param {string} from @param {string} till @returns {{days: number, ref: string, has: number}|null} */
    function tooShort(stage, procedure, from, till) {
      const s = shortest(stage, procedure); const has = Math.round((time(till) - time(from)) / DAY) + 1;
      return s && Number.isFinite(has) && has < s.days ? Object.assign({ has }, s) : null;
    }
    /** The last day of the three weeks that begin on a day (24 and 29 §§). @param {string} from @returns {string} */
    function threeWeeks(from) { const t = time(from); return Number.isFinite(t) ? new Date(t + 20 * DAY).toISOString().slice(0, 10) : ''; }

    const LIST = /fastighets?[\s_-]*(?:[aä]gar[ea]?[\s_-]*)?f(?:ö|oe?)r?teckning|fast[\s_-]*f[oö]rt(?:eckning)?\b/i;
    const fold = (s) => String(s || '').normalize('NFC').replace(/[\s\u00a0]+/g, ' ').trim();
    /**
     * Whether a file is the fastighetsförteckning: its name says so, or it is the heading of its text. One that only names the list among
     * the plan's papers is not. @param {string} name @param {Array<{text: string, heading?: boolean, body?: boolean}>} [lines] the text's first lines; a heading
     *   with something under it (`body`) counts wherever it stands @returns {boolean}
     */
    function isOwnersList(name, lines = []) {
      if (LIST.test(fold(name))) return true;
      const titled = (l) => { const s = fold(l.text); return s.length <= 90 && new RegExp('^(?:[\\d.]+ |bilaga \\d*[:.]? ?)?(?:' + LIST.source + ')', 'i').test(s); };
      return lines.filter((l) => fold(l.text)).slice(0, 3).some(titled) || lines.some((l) => l.heading && l.body && titled(l));
    }
    return { LAW, PROCEDURES, SORTS, of, lacking, shortest, tooShort, threeWeeks, isOwnersList };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which climate database counts (P-1767, P-2213), decided in one place so that one building never has two figures without a word of why.
 * Boverket's climate database counts everywhere, and has '' as its word (`basis`). Under Danish rules the values of BR18, annex 2
 * (analysis/climate-br18), and under Finnish rules CO2data (analysis/climate-co2data) count once the person has taken their files in,
 * unless the person says otherwise. Both are GWP-total, and are kept apart from Boverket's GWP-GHG by the word `db.basis`.
 *
 * Norway has no database of its own. The guidance to TEK17 § 17-1 lets generic values from another national database count, with 25 per
 * cent added where the source has not done so (read at dibk.no 2026-12-25). Boverket's conservative values have the addition for most
 * products and its typical ones for none, so `raised` gives each product the higher of its conservative value and its typical one with 25
 * per cent, and says so. The biogenic carbon is left out of the Norwegian account as it is of GWP-GHG. An EPD has no addition.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/climate-source', ['api/klimatdatabas', 'analysis/climate-br18', 'analysis/climate-co2data', 'data/ruleset-choice'], (boverket, br18, co2data, choice) => {
    /** The countries with values of their own. @type {Record<string, any>} */
    const OWN = { DK: br18, FI: co2data };
    const BY = new Map([br18, co2data].map((x) => [x.BASIS, x]));
    /** What TEK17's guidance has added to a generic value that has no addition. */
    const MARGIN = 1.25;
    /** The country's own source, null where it has none. */
    const own = () => { const c = Object.keys(OWN).find((x) => choice.ruledBy('climate', x)); return c ? OWN[c] : null; };
    /** The source a word stands for, null for Boverket's. @param {string} basis */
    const of = (basis) => BY.get(basis) || null;
    const norwegian = () => choice.ruledBy('climate', 'NO');
    /** The database that counts here, '' for Boverket's. @returns {Promise<string>} */
    async function basis() { const s = own(); return s && (await s.source()) === s.BASIS ? s.BASIS : ''; }
    /** Boverket's database with the addition of TEK17's guidance where a value lacks it. Pure. @param {any} db @returns {any} `raised` how many products were raised */
    function raised(db) {
      if (!db || db.margin) return db; let n = 0;
      const resources = db.resources.map((/** @type {any} */ r) => { const v = r.a1a3 || {}; const typical = typeof v.typical === 'number' ? v.typical : v.conservative; if (typeof typical !== 'number') return r;
        const high = typeof v.conservative === 'number' ? v.conservative : typical; const least = typical > 0 ? typical * MARGIN : typical;
        // The database gives its values with three figures: a rounding is no missing addition.
        if (least - high <= Math.abs(high) * 0.01) return Object.assign({}, r, { a1a3: { typical: high, conservative: high } }); n++; return Object.assign({}, r, { a1a3: { typical: least, conservative: least } }); });
      return Object.assign({}, db, { resources, margin: MARGIN, raised: n });
    }
    /** The database of a word for a model. @param {string} word @param {string} id @returns {Promise<any|null>} */
    async function db(word, id) { const s = of(word); if (s) return s.db(id); const v = await boverket.cached(); return norwegian() ? raised(v) : v || null; }
    /** The database that counts for a model, the same in every view that shows a climate figure. @param {string} id @returns {Promise<{basis: string, db: any|null, missing: string}>} `missing` the board's word for none */
    async function current(id) { const b = await basis(); const v = await db(b, id); return { basis: b, db: v || null, missing: v ? '' : 'climate' + b }; }
    /** What a figure read earlier rests on, small enough to compare: the database, its files, the year, the choices and whether IsExternal can be derived. @param {string} id */
    async function stamp(id) { const b = await basis(); const s = of(b); return JSON.stringify([b || (norwegian() ? 'NO' : ''), choice.ruledBy('climate', 'SE') ? 'SE' : '', s ? s.mark(await s.kept(), id) : 0, await D.require('analysis/climate-kept').of(id), await D.require('analysis/climate-external').mark(id)]); }
    /** Whose values a figure is counted with, and in which indicator, in a few words. @param {any} v a database */
    const shortText = (v) => { const s = of(v.basis); return s ? s.shortText(v) : D.t(v.margin ? 'climate.db.short.margin' : 'climate.db.short', { version: v.version }); };
    /** The source in full, or what is missing. @param {any} v @param {string} word */
    function sourceText(v, word) {
      const s = of(v ? v.basis : word); if (s) return v ? s.sourceText(v) : D.t(`climate.${word}.none`); if (!v) return D.t('climate.db.none'); const i18n = D.require('ui/i18n');
      return D.t('climate.db.source', { version: v.version, date: i18n.formatDate(v.fetchedAt || '') }) + (v.margin ? ' ' + D.t('climate.margin.source', { n: i18n.formatNumber(v.raised) }) : '');
    }
    /** The source as a library of IFC (climate's materialStepsOf). @param {any} v @returns {Promise<{library: string, uri: string|null}|null>} */
    async function library(v) { const s = of(v.basis); return s ? { library: s.LIBRARY, uri: Object.values(s.PAGES)[0] } : boverket.library(v.version).catch(() => null); }
    return { MARGIN, own, of, basis, raised, db, current, stamp, shortText, sourceText, library };
  });
})();

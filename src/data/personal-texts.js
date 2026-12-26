// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Personal data in texts that lie outside the datasets, and people's names in them: what the review of an issue asks and masks
 * (ui/share/issue-review), on the computer and on the phone, which has no datasets. Read by data/share-scan, which has the datasets' part.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/personal-texts', [], () => {
    /** A text without the given names, each only where it stands as a word of its own. @param {string} text @param {string[]} names @param {string} instead @returns {string} */
    function withoutNames(text, names, instead) {
      return names.map((x) => String(x).trim()).filter(Boolean).sort((a, b) => b.length - a.length)
        .reduce((s, name) => s.replace(new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'gu'), () => instead), text);
    }
    /** A scratch database with the same functions for personal data as the datasets, for text that lives outside them. */
    let scratch = null;
    function scratchEngine() {
      if (!scratch) {
        scratch = (async () => { const e = new (D.require('engines/sqlite').SqliteEngine)(); await e.start(); await e.open(null); return e; })();
        scratch.catch(() => { scratch = null; });
      }
      return scratch;
    }
    /** Personal data in a text masked as [***], on a given engine or the scratch one. */
    async function maskText(text, engine) {
      const e = engine || await scratchEngine();
      const r = await e.exec('select dm_mask_personal(?)', [String(text)]);
      return r[0] && r[0].values[0] ? String(r[0].values[0][0]) : String(text);
    }
    /**
     * Which of some typed texts hold personal data (identity numbers, e-mail addresses, phone numbers, as in the review's columns):
     * the keys of `texts` whose text does, and as `guess` how many of them hold a number that is only guessed to be one (dm_personal_guess).
     * @param {Record<string, string>} texts @returns {Promise<string[] & {guess?: number}>}
     */
    async function personalTexts(texts) {
      const keys = Object.keys(texts || {}).filter((k) => typeof texts[k] === 'string' && texts[k].trim());
      if (!keys.length) return [];
      const e = await scratchEngine();
      const r = await e.exec('select key, dm_has_personal(value), dm_personal_guess(value) from json_each(?)', [JSON.stringify(keys.map((k) => texts[k]))]);
      const rows = (r[0] ? r[0].values : []).filter((row) => Number(row[1])); const out = /** @type {any} */ (rows.map((row) => keys[Number(row[0])]));
      Object.defineProperty(out, 'guess', { value: rows.filter((row) => Number(row[2])).length }); // not listed, so that the keys compare as a plain list
      return out;
    }
    /** What a review says it found, with how much of it is a guess: a number that looks like a German Steuernummer. @param {string} text @param {number} [n] @returns {string} */
    const withGuess = (text, n) => (n ? `${text.replace(/\.$/, '')}. ${D.t('review.part.guess', { n: D.require('ui/i18n').formatNumber(n) })}${/\.$/.test(text) ? '.' : ''}` : text);
    /**
     * Pseudonyms a person can read in a plan's column for names (P-1519, G100): Person 1, Person 2 … in the order the names come, the
     * same name the same number within one copy. The initials of someone in the organisation belong to that person.
     * @param {any[]} [people] the organisation's rows @returns {(name: string) => string}
     */
    function numberedNames(people = []) {
      const same = (/** @type {any} */ v) => String(v || '').trim().toLowerCase();
      const numbers = new Map();
      return (name) => {
        const key = same(name);
        if (!numbers.has(key)) {
          const x = people.find((y) => same(y.name) === key || same(y.initials) === key);
          const n = new Set(numbers.values()).size + 1;
          for (const k of [key].concat(x ? [same(x.name), same(x.initials)] : [])) if (k) numbers.set(k, n);
        }
        return D.t('review.points.person', { n: numbers.get(key) });
      };
    }

    return { withoutNames, scratchEngine, maskText, personalTexts, withGuess, numberedNames };
  });
})();

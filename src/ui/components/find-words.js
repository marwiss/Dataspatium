// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * People's own words for the actions and the tools (P-2392): räkna ihop finds Räkna ihop per grupp, altan finds Bjälklag. The words
 * lie in the language files (`find.op.<id>`, `find.tool.<name>`, `find.setting.<name>`, with commas between), are seen nowhere but in the answer, and are
 * read by the search among Åtgärder, in the tool menus and in the command palette, which all rank by `rank` here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/find-words', ['ui/i18n'], (i18n) => {
    /** What people do most, first among those that match as well, and on top of Åtgärder. */
    const COMMON = ['aggregate', 'join', 'remove_duplicates', 'replace_text', 'add_column'];
    const low = (/** @type {any} */ text) => String(text || '').toLocaleLowerCase('sv');
    /** Whether a word in the text begins so. @param {string} text @param {string} w */
    const starts = (text, w) => (' ' + text.replace(/[\s/:(-]+/g, ' ')).includes(' ' + w);

    /** The other words for an action (`op`), a tool (`tool`) or a setting (`setting`), as phrases. @param {'op'|'tool'|'setting'} kind @param {string} id @returns {string[]} */
    function of(kind, id) { const key = `find.${kind}.${id}`; return i18n.has(key) ? i18n.t(key).split(',').map((x) => x.trim()).filter(Boolean) : []; }

    /**
     * How well something answers what is written: 0 when a word is found nowhere. The name's own beginning beats a word in it, which
     * is worth as much as one of people's own words; a word inside another beats the explanation.
     * @param {string} query @param {{name: string, words?: string[], more?: string}} thing
     * @returns {{score: number, by: string[]}} by: people's words it was found by, when what was written is not in what is read
     */
    function rank(query, thing) {
      const name = low(thing.name); const more = low(thing.more); const words = (thing.words || []).map(low);
      const by = /** @type {string[]} */ ([]); let score = 0;
      const typed = low(query).trim(); const tokens = typed.split(/\s+/).filter(Boolean);
      for (const w of tokens) {
        const own = words.some((x) => starts(x, w)); const within = words.some((x) => x.includes(w));
        const s = name.startsWith(w) ? 4 : starts(name, w) || own ? 3 : name.includes(w) || within ? 2 : more.includes(w) ? 1 : 0;
        if (!s) return { score: 0, by: [] };
        score += s;
        if (!name.includes(w) && !more.includes(w)) {
          // The phrase with most of what was written says it best.
          const best = (thing.words || []).filter((x) => low(x).includes(w)).sort((a, b) => tokens.filter((k) => low(b).includes(k)).length - tokens.filter((k) => low(a).includes(k)).length)[0];
          if (best && !by.includes(best)) by.push(best);
        }
      }
      return { score, by };
    }
    /** What tells that something was found by another word than its name, '' otherwise. @param {string[]} by */
    const why = (by) => (by.length ? i18n.t('find.by', { words: by.join(', ') }) : '');
    /** The place among the most common, last for the others. @param {string} id */
    const place = (id) => { const i = COMMON.indexOf(id); return i < 0 ? COMMON.length : i; };
    return { COMMON, of, rank, why, place };
  });
})();

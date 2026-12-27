// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * People's own words for the actions and the tools (P-2392): räkna ihop finds Räkna ihop per grupp, altan finds Bjälklag. The words
 * lie in the language files (`find.op.<id>`, `find.tool.<name>`, `find.setting.<name>`, and `find.cmd.<id>` for any command of the palette, with commas between; `find.check.<id>` for a check in its own list only, where they do not stand before the commands of the palette), are seen nowhere but in the answer, and are
 * read by the search among Åtgärder, in the tool menus and in the command palette, which all rank by `rank` here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/find-words', ['ui/i18n'], (i18n) => {
    /** What people do most, first among those that match as well, and on top of Åtgärder. */
    const COMMON = ['aggregate', 'join', 'remove_duplicates', 'replace_text', 'add_column'];
    /** What being found by name alone is worth: more than an explanation can give a few words. */ const NAMED = 100;
    const low = (/** @type {any} */ text) => String(text || '').toLocaleLowerCase('sv');
    /** Whether a word in the text begins so. @param {string} text @param {string} w */
    const starts = (text, w) => (' ' + text.replace(/[\s/:(-]+/g, ' ')).includes(' ' + w);

    /** The other words for an action (`op`), a tool (`tool`), a setting (`setting`), a command of the palette (`cmd`) or a check in its list (`check`), as phrases. @param {'op'|'tool'|'setting'|'cmd'|'check'} kind @param {string} id @returns {string[]} */
    function of(kind, id) { const key = `find.${kind}.${id}`; return i18n.has(key) ? i18n.t(key).split(',').map((x) => x.trim()).filter(Boolean) : []; }

    /**
     * How well something answers what is written: 0 when a word is found nowhere. The name's own beginning beats a word in it, which
     * is worth as much as one of people's own words; a word inside another beats the explanation. What is found by name or people's
     * words for every word written (`named`) stands before what needs its explanation (P-2992); there a word's beginning beats its middle.
     * The group's name that a command's begins with (`lead`, "Modellera: ") is found by its beginning only: el is in the middle of it (P-3151).
     * It says less than the name after it: Vägg stands before every tool of Modellera. What was written, whole, as the name or as one of the
     * words, is the best answer of all (B-439).
     * @param {string} query @param {{name: string, lead?: string, words?: string[], more?: string}} thing
     * @returns {{score: number, by: string[], named: boolean}} by: people's words it was found by, when what was written is not in what is read
     */
    function rank(query, thing) {
      const name = low(thing.name); const more = low(thing.more); const words = (thing.words || []).map(low);
      const lead = low(thing.lead); const own = lead && name.startsWith(lead) ? name.slice(lead.length) : name;
      const by = /** @type {string[]} */ ([]); let score = 0; let named = true;
      const typed = low(query).trim(); const tokens = typed.split(/\s+/).filter(Boolean);
      for (const w of tokens) {
        const said = words.some((x) => starts(x, w)); const within = words.some((x) => x.includes(w));
        const s = own.startsWith(w) ? 4 : starts(own, w) || said ? 3 : starts(name, w) ? 2.5 : own.includes(w) || within ? 2 : starts(more, w) ? 1 : more.includes(w) ? 0.5 : 0;
        if (!s) return { score: 0, by: [], named: false };
        score += s; if (s < 2) named = false;
        if (!starts(name, w) && !own.includes(w) && !more.includes(w)) {
          // The phrase with most of what was written says it best.
          const best = (thing.words || []).filter((x) => low(x).includes(w)).sort((a, b) => tokens.filter((k) => low(b).includes(k)).length - tokens.filter((k) => low(a).includes(k)).length)[0];
          if (best && !by.includes(best)) by.push(best);
        }
      }
      const whole = !tokens.length ? 0 : (own.trim() === typed ? 1 : 0) + (words.includes(typed) ? 1.75 : 0);
      return { score: named && tokens.length ? score + whole + NAMED : score, by, named };
    }
    /**
     * The scores of a list, where what is found only in the middle of a word in an explanation is left out once something is found by
     * its name: the German Teile stands in the Bauteile of nearly every explanation. @param {Array<{score: number, named: boolean}>} got @returns {number[]}
     */
    function sift(got) { const some = got.some((g) => g.named && g.score); return got.map((g) => (some && g.score < 1 ? 0 : g.score)); }
    /** What tells that something was found by another word than its name, '' otherwise. @param {string[]} by */
    const why = (by) => (by.length ? i18n.t('find.by', { words: by.join(', ') }) : '');
    /** The place among the most common, last for the others. @param {string} id */
    const place = (id) => { const i = COMMON.indexOf(id); return i < 0 ? COMMON.length : i; };
    return { COMMON, of, rank, sift, why, place };
  });
})();

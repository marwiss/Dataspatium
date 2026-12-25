// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One long word on two lines, for a name on a map whose area is narrower than the word (P-1636). A plan's names are compounds more often
 * than not (Verksamhetsområde, Bostadsbebyggelse), so the word is parted before a word that such names end with; another word is parted
 * between syllables, before the consonant that a vowel follows, as near its middle as it goes. No dictionary: a guess for a label, never
 * used on a text that is saved or exported as text.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/word-break', [], () => {
    /** The fewest letters on each line. */
    const LEAST = 4;
    /** What a compound in a plan ends with, in Swedish, Danish and Norwegian. */
    const ENDINGS = ['anläggning', 'anlegg', 'anlæg', 'anslutning', 'bebyggelse', 'bebyggelsen', 'boende', 'bruk', 'bygd', 'bygder', 'byggnad', 'centrum', 'central', 'etablering', 'förbindelse', 'försörjning', 'handel', 'hamn',
      'havn', 'industri', 'infrastruktur', 'intresse', 'intressen', 'kommunikation', 'kommunikationer', 'landskap', 'lokaler', 'mark', 'miljö', 'miljöer', 'område', 'områden', 'områdena', 'områder', 'området', 'odling', 'park', 'parker', 'produktion',
      'reservat', 'service', 'skog', 'skydd', 'stad', 'stråk', 'stråket', 'trafik', 'tätort', 'utveckling', 'udvikling', 'utvinning', 'vatten', 'verksamhet', 'verksamheter', 'virksomhet', 'økonomi', 'åker', 'ändamål'];
    const VOWEL = 'aeiouyåäöæøéáíóúý';
    /** What is one sound, or never begins a line apart. */
    const TOGETHER = ['sch', 'skj', 'stj', 'str', 'spr', 'skr', 'ch', 'ck', 'ng', 'sk', 'st', 'sp', 'tr', 'dr', 'gr', 'br', 'kr', 'pr', 'fr', 'bl', 'pl', 'kl', 'gl', 'fl'];
    /**
     * A word in two parts, the first with its hyphen; null for a word too short to part. One that has a hyphen or a slash is parted after it.
     * @param {string} word @returns {[string, string]|null}
     */
    function halves(word) {
      const n = word.length; const middle = (/** @type {number[]} */ list) => list.sort((a, b) => Math.abs(a - n / 2) - Math.abs(b - n / 2))[0];
      const own = Array.from(word.matchAll(/[-–/]/g), (m) => (m.index || 0) + 1).filter((i) => i > 2 && i < n - 1);
      if (own.length) { const i = middle(own); return [word.slice(0, i), word.slice(i)]; }
      if (n < 2 * LEAST || !/^\p{L}+$/u.test(word)) return null;
      const low = word.toLowerCase(); const fits = (/** @type {number} */ i) => i >= LEAST && n - i >= LEAST;
      const joints = ENDINGS.filter((e) => low.endsWith(e) && fits(n - e.length)).map((e) => n - e.length);
      // The longest ending is the word itself: Naturområden before områden, not before a shorter one inside it.
      if (joints.length) { const i = Math.min(...joints); return [word.slice(0, i) + '-', word.slice(i)]; }
      const at = /** @type {number[]} */ ([]);
      for (let v = 1; v < n; v++) {
        if (!VOWEL.includes(low[v]) || VOWEL.includes(low[v - 1])) continue;
        let i = v - 1;
        for (const c of TOGETHER) if (low.slice(0, v).endsWith(c)) { i = v - c.length; break; }
        // ng and ck close the syllable before them; both lines need a vowel of their own.
        if (['ng', 'ck'].includes(low.slice(v - 2, v))) i = v;
        if (fits(i) && Array.from(low.slice(0, i)).some((c) => VOWEL.includes(c))) at.push(i);
      }
      if (!at.length) return null;
      const i = middle(at); return [word.slice(0, i) + '-', word.slice(i)];
    }
    /**
     * A name with its longest word on two lines, and what stands before and after it on lines of their own; null when no word can be parted.
     * @param {string} text @returns {string[]|null}
     */
    function parted(text) {
      const words = String(text).split(/\s+/).filter(Boolean); if (!words.length) return null;
      const i = words.reduce((best, w, k) => (w.length > words[best].length ? k : best), 0); const two = halves(words[i]);
      return two ? [words.slice(0, i).join(' '), two[0], two[1], words.slice(i + 1).join(' ')].filter(Boolean) : null;
    }
    /** A text whose long words may be parted at the end of a line, with a hyphen only there (a soft hyphen). @param {string} text @returns {string} */
    const soft = (text) => String(text || '').replace(/\p{L}{12,}/gu, (word) => { const two = halves(word); return two ? two[0].slice(0, -1) + '\u00AD' + two[1] : word; });
    return { halves, parted, soft };
  });
})();

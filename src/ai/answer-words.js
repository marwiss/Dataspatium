// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the core says of a change, as an answer to an AI tells it: its errors and remarks in the app's language, as the person reads
 * them (P-3028), and the remark that the model has no coordinate reference system only the first time for each model while the
 * app is open, since it has nothing to do with the change (P-3032).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/answer-words', ['ai/core-words'], (core) => {
    /** The models whose missing coordinate reference system has been told. @type {Set<string>} */
    const told = new Set();
    /** The remarks without those said before. @param {string} id the dataset @param {any} notes @returns {string[]} */
    function once(id, notes) {
      return (Array.isArray(notes) ? notes : []).map(String).filter((n) => { if (!/^GRF003\b/.test(n)) return true; const first = !told.has(id); told.add(id); return first; });
    }
    /** The remarks in the app's language, those said before left out. @param {string} id @param {any} notes @returns {string[]} */
    const notes = (id, notes_) => once(id, notes_).map(core.noteOf);
    /** An error in the app's language, with the core's own words beside it where they are others. @param {any} error @returns {{error: string, core_error?: string}} */
    function error(error) {
      const own = String(error || ''); const said = core.wordsOf(own);
      return said === own || said.includes(own) ? { error: said } : { error: said, core_error: own };
    }
    return { once, notes, error, forget: () => told.clear() };
  });
})();

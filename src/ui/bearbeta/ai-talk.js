// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The conversation with the AI about a model (G561): the answer, the words so far, the findings of a check and the mode wait for the
 * model's next panel when this one goes, as when Gör rapport opens Exportera. Kept in the page's memory only, until the person clears
 * it or closes the app. A step that was made is no part of it: the change set has its own draft.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/ai-talk', [], () => {
    const KEYS = ['answer', 'history', 'exchanges', 'findings', 'lastQuestion', 'left', 'none', 'usage'];
    /** By dataset. @type {Map<string, any>} */
    const kept = new Map();
    /** Whether a panel's state holds something to keep. @param {any} s */
    const said = (s) => !!(s.answer || s.exchanges.length || s.findings.findings.length);
    /** @param {string} datasetId @param {any} s the panel's state */
    function keep(datasetId, s) {
      if (!said(s)) { kept.delete(datasetId); return; }
      kept.set(datasetId, Object.assign({ mode: s.mode }, Object.fromEntries(KEYS.map((k) => [k, s[k]]))));
    }
    /** What was kept laid into a new panel's state; the mode too, unless the panel was opened for something of its own. @param {string} datasetId @param {any} s @param {boolean} free */
    function lay(datasetId, s, free) {
      const was = kept.get(datasetId);
      if (!was) return false;
      for (const k of KEYS) s[k] = was[k];
      if (free) s.mode = was.mode;
      return true;
    }
    return { keep, lay, said, drop: (/** @type {string} */ datasetId) => kept.delete(datasetId) };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What was chosen last, per kind of data, so that the next time begins with it: the format a file is made in (E3, ui/share/format-used)
 * and the tool that Statistik and Mängder open on (A2, ui/analysis). Kept in this browser only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/last-used', [], () => {
    /** @param {string} KEY the place it is kept in the browser */
    function of(KEY) {
      const read = () => { try { const all = JSON.parse(localStorage.getItem(KEY) || '{}'); return all && typeof all === 'object' ? all : {}; } catch { return {}; } };
      /** @param {string} kind @returns {string} empty when nothing has been chosen for the kind */
      const get = (kind) => { const all = read(); return Object.hasOwn(all, kind) && typeof all[kind] === 'string' ? all[kind] : ''; };
      /** @param {string} kind @param {string} what */
      const set = (kind, what) => { try { localStorage.setItem(KEY, JSON.stringify(Object.assign(read(), { [kind]: what }))); } catch { /* not kept where nothing can be */ } };
      return { KEY, get, set };
    }
    return { of, /** The tool last chosen in Statistik (`table`) and in Mängder (`model`, `drawing`). */ tools: of('dataspatium.analysis.tools'), /** The language last chosen for the code of Statistik (`stats`; A6). */ code: of('dataspatium.analysis.code') };
  });
})();

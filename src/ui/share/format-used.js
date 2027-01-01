// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The format a file was last made in, per kind of data, so that the next is offered in the same (E3): Exportera's tables, models, plans …
 * and the documents made from a template. Kept in this browser only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/share/format-used', [], () => {
    const KEY = 'dataspatium.export.formats';
    const read = () => { try { const all = JSON.parse(localStorage.getItem(KEY) || '{}'); return all && typeof all === 'object' ? all : {}; } catch { return {}; } };
    /** @param {string} kind @returns {string} empty when no file of the kind has been made */
    const get = (kind) => { const all = read(); return Object.hasOwn(all, kind) && typeof all[kind] === 'string' ? all[kind] : ''; };
    /** @param {string} kind @param {string} format */
    const set = (kind, format) => { try { localStorage.setItem(KEY, JSON.stringify(Object.assign(read(), { [kind]: format }))); } catch { /* not kept where nothing can be */ } };
    return { KEY, get, set };
  });
})();

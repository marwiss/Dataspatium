// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The names people read of the columns the app makes itself (P-1208): a model's, a picture collection's, a raster's and a plan's
 * columns are named for code (vaning, mangder, hojd), and the views show them in the language of the app (Våning, Mängder, Höjd).
 * The names in SQL, R, Python and files stay as they are, and a label the person has given a column goes first.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/column-names', ['ui/i18n'], (i18n) => {
    /** The kinds whose tables the app makes. */
    const KINDS = ['model', 'images', 'raster', 'plan', 'layers', 'document', 'graph'];
    /**
     * @param {{name: string, label?: string|null}} c the column @param {{kind?: string}|null} [ds] its dataset
     * @returns {string}
     */
    function labelOf(c, ds) {
      if (c.label && c.label !== c.name) return c.label;
      const key = 'colname.' + c.name;
      return ds && KINDS.includes(String(ds.kind || '')) && i18n.has(key) ? i18n.t(key) : c.name;
    }
    /** What the header says beside the name read: the one code uses, when they differ. @param {{name: string, label?: string|null, description?: string|null}} c @param {{kind?: string}|null} [ds] */
    const aboutOf = (c, ds) => c.description || (labelOf(c, ds) !== c.name ? i18n.t('colname.code', { name: c.name }) : '');
    /**
     * The columns of a table by the name people read, for a form and its answer (A4, K5): two with the same heading are told apart by
     * the name code uses, and what is no column is said as it is.
     * @param {Array<{name: string, label?: string|null}>} columns @param {{kind?: string}|null} [ds] @returns {(name: string) => string}
     */
    function readerOf(columns, ds) {
      const said = new Map((columns || []).map((c) => [c.name, labelOf(c, ds)])); const times = new Map(); for (const x of said.values()) times.set(x, (times.get(x) || 0) + 1);
      return (name) => { const x = said.get(name); return x === undefined ? name : times.get(x) > 1 && x !== name ? `${x} (${name})` : x; };
    }
    return { KINDS, labelOf, aboutOf, readerOf };
  });
})();

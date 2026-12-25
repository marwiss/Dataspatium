// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Layers pasted as rows (P-48): a list of materials, one to a line, from a sheet or a text, into the layers of Ny typ and Redigera
 * typ. A line is the material and its thickness, and then the material's category and the layer's role if they are given, with a tab
 * or a semicolon between them; a thickness may also end the line after a space ("Gips 13 mm").
 *
 * A thickness with its unit (mm, cm, m) is taken as it says. Without one the lines are read alike: in millimetres when any of them is
 * 5 or more, which no layer is in metres (the core takes at most 5 m), else in metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/layer-paste', [], () => {
    const UNITS = { mm: 0.001, cm: 0.01, m: 1 };
    const LENGTH = /^(\d+(?:[.,]\d+)?|[.,]\d+)\s*(mm|cm|m)?$/i;
    const TAIL = /^(.*\S)\s+((?:\d+(?:[.,]\d+)?|[.,]\d+)\s*(?:mm|cm|m)?)$/i;
    const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
    /** The choice a word names, by its value or its label, or ''. @param {string|undefined} word @param {Array<{value: string, label: string}>} choices */
    const choiceOf = (word, choices) => { const x = word ? choices.find((c) => c.value && (same(c.value, word) || same(c.value.replace(/_/g, ''), word.replace(/[\s_]/g, '')) || same(c.label, word))) : null; return x ? x.value : ''; };

    /**
     * The layers a pasted text holds, or null when it is not a list of them (one line, or a line without a material). A line without
     * a thickness gets `thickness`; a heading line, whose second column is words, is left out.
     * @param {string} text @param {{thickness?: number, categories?: Array<{value: string, label: string}>, roles?: Array<{value: string, label: string}>}} [options]
     * @returns {Array<{material: string, thickness: number, category: string, role: string}>|null}
     */
    function parse(text, options = {}) {
      const lines = String(text || '').split(/\r\n|\r|\n/).map((l) => l.trimEnd()).filter(Boolean);
      if (lines.length < 2 || lines.length > 100) return null;
      const rows = lines.map((line) => {
        let cells = line.split(/\t|;/).map((c) => c.trim());
        const tail = cells.length === 1 ? TAIL.exec(cells[0]) : null;
        if (tail) cells = [tail[1], tail[2]];
        const m = LENGTH.exec(cells[1] || '');
        return { material: cells[0], value: m ? Number(m[1].replace(',', '.')) : null, unit: m && m[2] ? m[2].toLowerCase() : '', words: !m && !!cells[1], category: cells[2], role: cells[3] };
      });
      if (rows[0].words && rows.some((r) => r.value !== null)) rows.shift();
      if (!rows.length || rows.some((r) => !r.material)) return null;
      const bare = rows.some((r) => r.value !== null && !r.unit && r.value >= 5) ? 0.001 : 1;
      return rows.map((r) => ({ material: r.material, thickness: r.value ? Math.round(r.value * (r.unit ? UNITS[r.unit] : bare) * 1e6) / 1e6 : options.thickness || 0.1,
        category: choiceOf(r.category, options.categories || []), role: choiceOf(r.role, options.roles || []) }));
    }
    return { parse };
  });
})();

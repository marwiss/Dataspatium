// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Charts drawn by code (kinds 'r' and 'python'): the script gets the dataset as `df`, optionally filtered, and the
 * last plot it draws is the chart. This module builds the prelude that loads and filters `df` in either language
 * and renders such charts headless through the engine bridges (export, batch per group, documents, slides).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/code-charts', [], () => {
    const KINDS = ['r', 'python'];
    const str = (s) => JSON.stringify(String(s === undefined || s === null ? '' : s));

    function isCode(kind) { return KINDS.includes(kind); }
    /** The person's bridge of R or Python, the group 'engines' (src/boot.js), loaded by the first chart drawn by code. @param {string} lang */
    function bridgeFor(lang) { return D.ensure(['engines'], () => D.require(lang === 'python' ? 'data/python-bridge' : 'data/r-bridge').bridge); }

    /**
     * Filter clauses of a chart data request ({field, op, value}) as R or pandas statements on `df`.
     * Operators: =, !=, >, >=, <, <=, in, contains, empty, notempty; others are ignored. != keeps the rows without a value too (S5).
     * @param {'r'|'python'} lang @param {any[]} filters
     * @returns {string[]}
     */
    function filterCode(lang, filters) {
      const lines = [];
      for (const f of filters || []) {
        if (!f || !f.field || !f.op) continue;
        const col = str(f.field);
        const val = f.value;
        const num = typeof val === 'number';
        const lit = num ? String(val) : str(val);
        const list = (Array.isArray(val) ? val : [val]).map((v) => str(v)).join(', ');
        let cond = null;
        if (lang === 'r') {
          const x = `df[[${col}]]`;
          if (f.op === '=') cond = num ? `${x} == ${lit}` : `as.character(${x}) == ${lit}`;
          else if (f.op === '!=') cond = `is.na(${x}) | ` + (num ? `${x} != ${lit}` : `as.character(${x}) != ${lit}`);
          else if (['>', '>=', '<', '<='].includes(f.op)) cond = `${x} ${f.op} ${lit}`;
          else if (f.op === 'in') cond = `as.character(${x}) %in% c(${list})`;
          else if (f.op === 'contains') cond = `grepl(${lit}, as.character(${x}), fixed = TRUE)`;
          else if (f.op === 'empty') cond = `is.na(${x}) | as.character(${x}) == ""`;
          else if (f.op === 'notempty') cond = `!is.na(${x}) & as.character(${x}) != ""`;
          if (cond) lines.push(`df <- df[!is.na(${cond}) & (${cond}), , drop = FALSE]`);
        } else {
          const x = `df[${col}]`;
          if (f.op === '=') cond = num ? `${x} == ${lit}` : `${x}.astype(str) == ${lit}`;
          else if (f.op === '!=') cond = num ? `(${x}.isna() | (${x} != ${lit}))` : `(${x}.isna() | (${x}.astype(str) != ${lit}))`;
          else if (['>', '>=', '<', '<='].includes(f.op)) cond = `${x} ${f.op} ${lit}`;
          else if (f.op === 'in') cond = `${x}.astype(str).isin([${list}])`;
          else if (f.op === 'contains') cond = `${x}.astype(str).str.contains(${lit}, regex=False)`;
          else if (f.op === 'empty') cond = `(${x}.isna() | (${x}.astype(str) == ""))`;
          else if (f.op === 'notempty') cond = `(${x}.notna() & (${x}.astype(str) != ""))`;
          if (cond) lines.push(`df = df[${cond}]`);
        }
      }
      return lines;
    }

    /** The ids of the datasets a chart's code reads by name with dm_read(). @param {any} chart @returns {Promise<string[]>} */
    async function reads(chart) {
      const code = (chart[chart.kind] && chart[chart.kind].code) || '';
      if (!/dm_read|dm_ifc/.test(code)) return [];
      const bridge = await bridgeFor(chart.kind);
      return bridge.resolveIds(bridge.referencedNames(code), await D.require('data/datasets').list());
    }

    /** Code that loads the dataset as `df` (by short name when known) and applies the filters, before the script. */
    function prelude(lang, datasetRef, filters) {
      const first = lang === 'r' ? `df <- dm_read(${str(datasetRef)})` : `df = dm_read(${str(datasetRef)})`;
      return [first].concat(filterCode(lang, filters)).join('\n') + '\n';
    }

    /**
     * Run a code chart's script in its engine and return the last plot as a blob (svg, png or pdf). `extraFilters`
     * filter `df`; width and height are pixels (96 per inch when the engine draws in inches). A plotly figure from
     * Python is drawn by plotly.js. With `ask: false` (a flow at start) nothing is asked: packages, plotly.js and the
     * figure's maps and addresses come only with a consent already kept. What an AI asks for (`ai`, and `who` it is) runs in the AI's
     * session, as all code it starts (data/ai-engines, P-3328), and is refused with the reason where that cannot be had.
     * @param {any} chart @param {'svg'|'png'|'pdf'} format @param {{extraFilters?: any[], width?: number, height?: number, ask?: boolean, ai?: boolean, who?: string}} [options]
     * @returns {Promise<Blob>}
     */
    async function toBlob(chart, format, options = {}) {
      const lang = chart.kind;
      if (!isCode(lang)) throw new Error(D.t('viz.err.rkind', { kind: chart.kind }));
      const ai = !!options.ai; const who = options.who;
      const code = prelude(lang, chart.datasetShort || chart.datasetName, options.extraFilters || []) + ((chart[lang] && chart[lang].code) || '');
      const bridge = ai ? await D.ensure(['recipes'], () => D.require('data/ai-engines').of(lang, true, { code, who })) : await bridgeFor(lang);
      const res = await bridge.run(code, { ask: options.ask, ai, who });
      const plots = res.entries.filter((e) => e.kind === 'plot' && e.key);
      if (!plots.length) {
        const error = res.entries.find((e) => e.kind === 'error');
        throw new Error(error ? error.text : D.t('viz.code.no.plot'));
      }
      const last = plots[plots.length - 1];
      const width = Number(options.width) || 960;
      const height = Number(options.height) || Math.round(width * 0.6);
      return bridge.exportPlot(last.key, format, { width: (width / 96).toFixed(2), height: (height / 96).toFixed(2), dpi: 150, ask: options.ask });
    }

    return { KINDS, isCode, filterCode, prelude, reads, toBlob };
  });
})();

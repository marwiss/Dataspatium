// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Batch generation: one chart per value of a grouping column (every municipality, every year),
 * rendered headless in turn and packed into a ZIP. Vega and D3 charts render in the browser; R charts
 * run sequentially in the R session.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/batch', ['viz/render', 'viz/data', 'viz/export', 'platform/storage/zip', 'platform/files', 'data/datasets'], (render, vizData, vizExport, zip, files, datasets) => {
    function fileName(pattern, chart, value, format) {
      const name = String(pattern || '{diagram}-{grupp}').replace('{diagram}', () => chart.name || 'diagram').replace('{grupp}', () => String(value));
      return files.safeName(name, format);
    }
    /** A file name as Windows and macOS compare it: letters in any case, and å as one character or as a with a ring. */
    const same = (/** @type {string} */ name) => name.normalize('NFC').toLowerCase();
    /** The groups that get a chart, and what to say about those past the limit ('' when all are in). */
    async function groupsOf(chart, options) {
      const all = await vizData.distinctValues(chart.datasetId, options.groupColumn, 1e6);
      const values = all.slice(0, options.limit || 500);
      const col = (await datasets.columns(chart.datasetId)).find((c) => c.name === options.groupColumn);
      return { values, named: (/** @type {any} */ v) => vizData.labelOf(v, col && col.type), left: all.length > values.length ? D.t('viz.batch.left', { n: values.length, all: all.length }) : '' };
    }

    /**
     * @param {any} chart saved chart (vega or d3; r through options.renderR)
     * @param {{groupColumn: string, formats?: string[], pattern?: string, width?: number, scale?: number, limit?: number, signal?: AbortSignal, onProgress?: Function, renderR?: (chart: any, value: any, format: string, more?: {credit?: boolean}) => Promise<Blob>, ask?: boolean, ai?: boolean, who?: string}} options
     *   `ask: false` (a flow at start): nothing is asked while the charts are drawn (viz/render, viz/code-charts); `ai`, `who`: an AI asks
     * @returns {Promise<{blob: Blob, count: number, files: string[], errors: Array<{group: any, message: string}>, left: string, problems: string[]}>} `left`: the groups past the limit, told
     */
    async function run(chart, options) {
      const formats = options.formats && options.formats.length ? options.formats : ['png'];
      const { values, named, left } = await groupsOf(chart, options);
      if (!values.length) throw new Error(D.t('viz.err.group.empty'));
      const out = {}; const names = []; const errors = []; const taken = new Set();
      let done = 0;
      for (const value of values) {
        if (options.signal && options.signal.aborted) throw Object.assign(new Error('Avbrutet.'), { kind: 'aborted' });
        const extraFilters = [{ field: options.groupColumn, op: '=', value }];
        for (const format of formats) {
          try {
            // A code chart open in its panel exports through it (options.renderR); otherwise every kind renders headless.
            const blob = options.renderR && D.require('viz/code-charts').isCode(chart.kind)
              ? await options.renderR(chart, value, format)
              : await render.toBlob(chart, format, { extraFilters, titleSuffix: ` – ${named(value)}`, width: options.width || 800, scale: options.scale || 2, ask: options.ask, ai: options.ai, who: options.who });
            // Two values can give the same file name (A/B and A:B): every chart has its own.
            const plain = fileName(options.pattern, chart, named(value), format); let name = plain;
            for (let k = 2; taken.has(same(name)); k++) name = plain.replace(/(\.[^.]+)$/, (ext) => ` (${k})${ext}`);
            taken.add(same(name));
            out[name] = new Uint8Array(await blob.arrayBuffer());
            names.push(name);
          } catch (err) { errors.push({ group: value, message: (err && err.message) || String(err) }); }
        }
        done++;
        if (options.onProgress) options.onProgress({ done, total: values.length, value });
      }
      if (!names.length) throw new Error(D.t('viz.err.none.created', { message: errors[0] ? errors[0].message : '' }));
      const manifest = { app: 'Dataspatium', kind: 'chart-batch', chart: chart.name, dataset: chart.datasetName, groupColumn: options.groupColumn, groups: values.length, files: names, errors, created: new Date().toISOString() };
      out['manifest.json'] = new TextEncoder().encode(JSON.stringify(manifest, null, 2));
      const blob = await zip.createZip(out, { level: 6 });
      return { blob, count: names.length, files: names, errors, left, problems: errors.map((e) => `${e.group}: ${e.message}`).concat(left || []) };
    }

    /**
     * One PowerPoint slide per group value (Vega and D3 headless; R through options.renderR).
     * @param {any} chart
     * @param {{groupColumn: string, width?: number, limit?: number, signal?: AbortSignal, onProgress?: Function, renderR?: Function}} options
     * @returns {Promise<{blob: Blob, count: number, errors: Array<{group: any, message: string}>, left: string}>}
     */
    async function deck(chart, options) {
      const pptx = D.require('viz/pptx');
      const { values, named, left } = await groupsOf(chart, options);
      if (!values.length) throw new Error(D.t('viz.err.group.empty'));
      const slides = []; const errors = []; const note = await pptx.noteOf(chart);
      let done = 0;
      for (const value of values) {
        if (options.signal && options.signal.aborted) throw Object.assign(new Error('Avbrutet.'), { kind: 'aborted' });
        try {
          const png = options.renderR && D.require('viz/code-charts').isCode(chart.kind)
            ? await options.renderR(chart, value, 'png', { credit: false })
            : await render.toBlob(chart, 'png', { extraFilters: [{ field: options.groupColumn, op: '=', value }], titleSuffix: ` – ${named(value)}`, width: options.width || 1200, scale: 2, credit: false });
          const size = await pptx.imageSize(png);
          slides.push({ title: `${chart.name || D.t('viz.chart.word')} – ${named(value)}`, png, width: size.width, height: size.height, note });
        } catch (err) { errors.push({ group: value, message: (err && err.message) || String(err) }); }
        done++;
        if (options.onProgress) options.onProgress({ done, total: values.length, value });
      }
      if (!slides.length) throw new Error(D.t('viz.err.none.created', { message: errors[0] ? errors[0].message : '' }));
      const blob = await pptx.build({ title: chart.name || 'Diagram', subtitle: [chart.datasetName, `${options.groupColumn}: ${values.length}`].filter(Boolean).join(' · '), slides });
      return { blob, count: slides.length, errors, left };
    }

    return { run, deck, fileName };
  });
})();

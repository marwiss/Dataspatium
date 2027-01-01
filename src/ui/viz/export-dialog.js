// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dialogs for chart export (SVG, PNG, PDF with size and scale) and batch generation (one chart per
 * group value into a ZIP). Used by Visualisera and Exportera.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/export-dialog', ['ui/base', 'ui/basic', 'ui/overlays', 'viz/render', 'viz/batch', 'platform/files', 'data/datasets', 'viz/pptx', 'ui/theme'], (base, basic, overlays, render, batch, files, datasets, pptx, uiTheme) => {
    const { h, t, i18n, replace } = base;
    /** The width in pixels of a drawing's sheet as a picture. */
    const SHEET_WIDTH = 2400;

    /**
     * Export one chart. `options.rExport(format, {width, height})` handles R charts (returns a Blob).
     * @param {any} chart @param {{rExport?: Function, defaultWidth?: number, onAll?: () => void}} [options] onAll: the way to all the drawings of the model in one file, offered for a drawing
     */
    async function exportChart(chart, options = {}) {
      const format = /** @type {any} */ (h('dm-select', { label: t('viz.export.format') }));
      format.options = [{ value: 'png', label: 'PNG' }, { value: 'svg', label: 'SVG' }, { value: 'pdf', label: 'PDF' }, { value: 'pptx', label: t('viz.export.pptx') }];
      // A model's drawing is a sheet: a PDF in its paper's size unless another format is chosen, and its picture is wide enough to read.
      const drawing = chart.kind === 'model' && !!chart.model && Number.isInteger(chart.model.drawing) && chart.model.drawing >= 0;
      format.value = drawing ? 'pdf' : 'png';
      const width = /** @type {any} */ (h('dm-input', { type: 'number', label: t('viz.export.width'), min: '200', max: '4000' }));
      width.value = String(options.defaultWidth || 960);
      const height = /** @type {any} */ (h('dm-input', { type: 'number', label: t('viz.export.height'), min: '100', max: '4000', help: chart.kind === 'vega' ? t('viz.export.height.vega') : '' }));
      height.value = chart.kind === 'vega' ? String((chart.vega && chart.vega.state && chart.vega.state.height) || 360) : '';
      const scale = /** @type {any} */ (h('dm-select', { label: t('viz.export.scale') }));
      scale.options = [{ value: '1', label: '1×' }, { value: '2', label: t('viz.export.scale.standard') }, { value: '3', label: '3×' }];
      scale.value = '2';
      // In the dark theme the picture is drawn light all the same, for paper, unless the screen's look is chosen (F692 a). What code draws
      // is light in every theme (R, matplotlib), except a plotly figure, which the app draws; a model's drawing is always a white sheet.
      const code = D.require('viz/code-charts').isCode(chart.kind);
      const background = uiTheme.effective() === 'dark' && !drawing && (!code || !!(chart.python && chart.python.plotly)) ? /** @type {any} */ (h('dm-select', { label: t('viz.export.background'), 'data-export-background': '' })) : null;
      if (background) { background.options = ['light', 'screen'].map((v) => ({ value: v, label: t('viz.export.background.' + v) })); background.value = 'light'; }
      const filename = /** @type {any} */ (h('dm-input', { label: t('viz.export.filename') }));
      filename.value = files.safeName(chart.name || 'diagram');
      const body = h('div', { class: 'dm-stack' },
        code ? h('p', { class: 'dm-help', text: t('viz.export.code.note') }) : null,
        h('div', { class: 'dm-form-grid' }, format, background, ...(drawing ? [] : [width, height, scale]), filename));
      const ok = await overlays.dialog.open({ help: 'visualisera', title: t('viz.export.title', { name: chart.name || '' }), body, actions: [{ label: t('common.cancel'), value: false }, ...(drawing && options.onAll ? [{ label: t('drawing.all'), title: t('drawing.all.tip'), value: 'all', attrs: { 'data-export-all-drawings': '' } }] : []), { label: t('common.download'), variant: 'primary', value: true, primary: true }] });
      if (ok === 'all' && options.onAll) { options.onAll(); return null; }
      if (ok !== true) return null;
      const fmt = format.value;
      const opts = drawing ? { width: SHEET_WIDTH, scale: 1 } : { width: Number(width.value) || 960, height: Number(height.value) || undefined, scale: Number(scale.value) || 2 };
      const look = background ? background.value : 'light';
      Object.assign(opts, { look });
      /** The picture from the chart's own panel (the plot already drawn), in the look chosen. @param {string} f */
      const fromPanel = (f, more = {}) => { const draw = () => render.credited(chart, f, Object.assign({}, opts, more), (as) => /** @type {Function} */ (options.rExport)(as, opts)); return look === 'screen' ? draw() : render.theme.onPaper(draw); };
      try {
        let blob;
        if (fmt === 'pptx') {
          // A code chart open in its panel exports through the panel (the plot already drawn); otherwise headless.
          if (options.rExport && D.require('viz/code-charts').isCode(chart.kind)) { const png = await fromPanel('png', { credit: false }); blob = await pptx.build({ title: chart.name, slides: [{ title: chart.name, png, note: await pptx.noteOf(chart) }] }); }
          else blob = (await pptx.fromCharts([chart], { title: chart.name, subtitle: chart.datasetName || '', width: opts.width, look })).blob;
        } else {
          blob = options.rExport && D.require('viz/code-charts').isCode(chart.kind) ? await fromPanel(fmt) : await render.toBlob(chart, fmt, opts);
        }
        const name = files.safeName(filename.value.trim() || chart.name || 'diagram', fmt);
        files.download(blob, name);
        overlays.toast.show(t('viz.export.done', { name }), { kind: 'ok' });
        return name;
      } catch (err) { overlays.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 10000 }); return null; }
    }

    /** Batch dialog: group column, formats, naming pattern; runs with progress and downloads the ZIP. */
    async function batchChart(chart, options = {}) {
      const columns = chart.datasetId ? await datasets.columns(chart.datasetId).catch(() => []) : [];
      if (!columns.length) { overlays.toast.show(t('viz.dataset.missing'), { kind: 'warn' }); return null; }
      const column = /** @type {any} */ (h('dm-select', { label: t('viz.batch.column') }));
      column.options = columns.filter((c) => c.type !== 'number').map((c) => ({ value: c.name, label: `${c.name} (${t('type.' + c.type)})` }));
      const preferred = columns.find((c) => /^(kommun|region|lan|län|ar|år|year|grupp)$/i.test(c.name));
      column.value = preferred ? preferred.name : (column.options[0] ? column.options[0].value : '');
      const formats = { png: true, svg: false, pdf: false, pptx: false };
      const formatSwitches = Object.keys(formats).map((f) => { const sw = /** @type {any} */ (h('dm-switch', { label: f === 'pptx' ? 'PowerPoint' : f.toUpperCase() })); sw.checked = formats[f]; sw.addEventListener('change', () => { formats[f] = sw.checked; }); return sw; });
      const pattern = /** @type {any} */ (h('dm-input', { label: t('viz.batch.pattern'), help: t('viz.batch.pattern.help') }));
      pattern.value = '{diagram}-{grupp}';
      const width = /** @type {any} */ (h('dm-input', { type: 'number', label: t('viz.export.width'), min: '200', max: '4000' }));
      width.value = '960';
      const limit = /** @type {any} */ (h('dm-input', { type: 'number', label: t('viz.batch.limit'), min: '1', max: '5000' }));
      limit.value = '500';
      const progress = h('div', { class: 'dm-stack-sm' });
      const body = h('div', { class: 'dm-stack' },
        h('p', { class: 'dm-help', text: t('viz.batch.help') }),
        h('div', { class: 'dm-form-grid' }, column, pattern, width, limit),
        h('div', { class: 'dm-stack-sm' }, h('span', { class: 'dm-label', text: t('viz.batch.formats') }), h('div', { class: 'dm-row-wrap' }, formatSwitches), h('p', { class: 'dm-help dm-xs', text: t('viz.batch.pptx.help') })),
        progress);
      const ok = await overlays.dialog.open({ title: t('viz.batch.title'), help: 'visualisera', body, size: 'lg', actions: [{ label: t('common.cancel'), value: false }, { label: t('viz.batch.run'), variant: 'primary', value: true, primary: true, check: () => { const lacks = [column.value ? '' : t('viz.batch.column'), Object.values(formats).some(Boolean) ? '' : t('viz.batch.formats')].filter(Boolean); if (!lacks.length) return true; overlays.toast.show(t('op.missing', { fields: lacks.join(', ') }), { kind: 'warn' }); return false; } }] });
      if (ok !== true) return null;
      const chosen = Object.keys(formats).filter((f) => formats[f]);
      const fileFormats = chosen.filter((f) => f !== 'pptx');
      const abort = new AbortController();
      const toast = overlays.toast.show(t('viz.batch.progress', { done: 0, total: '?', value: '' }), { kind: 'info', timeout: 0, action: { label: t('api.cancel'), onClick: () => abort.abort() } });
      try {
        const common = {
          groupColumn: column.value, width: Number(width.value) || 960, limit: Number(limit.value) || 500, signal: abort.signal,
          onProgress: (p) => { const text = toast.querySelector('.dm-toast-text'); if (text) text.textContent = t('viz.batch.progress', { done: p.done, total: p.total, value: p.value }); },
          renderR: options.rExport ? (c, value, format, more = {}) => render.theme.onPaper(() => render.credited(chart, format, Object.assign({ width: Number(width.value) || 960 }, more), (as) => /** @type {Function} */ (options.rExport)(as, { width: Number(width.value) || 960, group: { column: column.value, value } }))) : undefined,
        };
        let result = null;
        if (fileFormats.length) {
          result = await batch.run(chart, Object.assign({ formats: fileFormats, pattern: pattern.value }, common));
          const name = files.safeName(t('viz.batch.file', { name: chart.name || D.inline(t('viz.chart.word')), column: column.value }), 'zip');
          files.download(result.blob, name);
          overlays.toast.show(t('viz.batch.done', { n: result.count, name }) + (result.errors.length ? ' ' + t('viz.batch.errors', { n: result.errors.length }) : '') + (result.left ? ' ' + result.left : ''), { kind: result.errors.length || result.left ? 'warn' : 'ok', timeout: 10000 });
        }
        if (chosen.includes('pptx')) {
          // One presentation with a slide per group rather than one file per group.
          const deck = await batch.deck(chart, common);
          const name = files.safeName(t('viz.batch.file', { name: chart.name || D.inline(t('viz.chart.word')), column: column.value }), 'pptx');
          files.download(deck.blob, name);
          overlays.toast.show(t('viz.export.pptx.done', { name, n: deck.count }) + (deck.errors.length ? ' ' + t('viz.batch.errors', { n: deck.errors.length }) : '') + (deck.left ? ' ' + deck.left : ''), { kind: deck.errors.length || deck.left ? 'warn' : 'ok', timeout: 10000 });
          if (!result) result = { blob: deck.blob, count: deck.count, files: [name], errors: deck.errors };
        }
        return result;
      } catch (err) {
        if (!(err && err.kind === 'aborted')) overlays.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 10000 });
        return null;
      } finally { toast.remove(); }
    }

    return { exportChart, batchChart, formatNumber: i18n.formatNumber, replace, basic };
  });
})();

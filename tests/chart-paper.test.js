// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of a chart's saved picture in the dark theme: light for paper unless the screen's look is chosen (F692 a, P-2405). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  D.require('tests/harness').restores('dataspatium.theme');
  const t = D.require('ui/i18n').t;
  const theme = D.require('ui/theme');
  const files = D.require('platform/files');
  const datasets = D.require('data/datasets');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, label) { for (const until = performance.now() + 15000; ;) { const v = fn(); if (v) return v; if (performance.now() > until) throw new Error('timeout waiting for ' + label); await wait(30); } }

  /** The lightness (0–255) of a picture's corner. @param {Blob} blob */
  async function corner(blob) {
    const bitmap = await createImageBitmap(blob); const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); g.drawImage(bitmap, 0, 0); const p = g.getImageData(2, 2, 1, 1).data; return (p[0] + p[1] + p[2]) / 3;
  }
  /** A table and its charts in the dark theme; all is put back afterwards. */
  async function inTheDark(fn) {
    await D.ensure(['visualisera']);
    const was = theme.get(); const real = files.download;
    const ds = await D.require('io/import').run(new File(['namn;antal\nA;3\nB;5\n'], 'papper.csv'), {}, [{ name: 'namn', type: 'text' }, { name: 'antal', type: 'number' }], 'Papper');
    try {
      const charts = D.require('viz/charts');
      const vega = charts.create('vega', ds, 'Antal'); vega.vega.state = D.require('viz/vega-builder').defaultState('bar', await datasets.columns(ds.id));
      const d3 = charts.create('d3', ds, 'Rang'); d3.d3 = { template: 'lollipop', params: { category: 'namn', value: 'antal', aggregate: 'sum', top: 10, order: 'desc', format: ',.0f' } };
      theme.set('dark');
      return await fn({ vega, d3, render: D.require('viz/render') });
    } finally { theme.set(was); files.download = real; await datasets.remove(ds.id).catch(() => {}); }
  }

  test('chart on paper: in the dark theme a saved picture is light, whichever engine draws it, and the screen keeps its theme', async (assert) => {
    await inTheDark(async ({ vega, d3, render }) => {
      const dark = D.require('viz/theme').tokens().background;
      for (const chart of [vega, d3]) {
        const light = await corner(await render.toBlob(chart, 'png', { width: 300, scale: 1 }));
        const screen = await corner(await render.toBlob(chart, 'png', { width: 300, scale: 1, look: 'screen' }));
        assert.ok(light > 230 && screen < 60, `${chart.kind}: ${Math.round(light)} saved and ${Math.round(screen)} as on the screen`);
      }
      const svg = () => D.require('viz/graph-draw').svgFor({ nodes: [{ id: 'a', label: 'A' }], edges: [] }, new Map([['a', [0, 0]]]), D.require('viz/graph-draw').colorMap({ labels: [] }), { width: 100, height: 100 });
      const paper = await D.require('viz/theme').onPaper(async () => svg());
      assert.ok(svg().includes(`fill="${dark}"`) && !paper.includes(`fill="${dark}"`), 'a graph too');
      assert.equal(D.require('viz/theme').tokens().background, dark, 'the page keeps its theme');
      assert.equal(document.documentElement.getAttribute('data-theme'), 'dark');
    });
    return 'ok';
  }, 60000);

  test('chart on paper: the export dialog offers light first in the dark theme, and asks nothing about it in the light', async (assert) => {
    await inTheDark(async ({ vega }) => {
      /** @type {Blob[]} */ const saved = []; files.download = (/** @type {any} */ blob) => { saved.push(blob); };
      const dialogs = D.require('ui/viz/export-dialog');
      const run = async (/** @type {(dlg: Element) => void} */ look) => {
        const done = dialogs.exportChart(vega);
        const dlg = await waitFor(() => document.querySelector('dialog[open]'), 'the dialog');
        look(dlg);
        const go = Array.from(dlg.querySelectorAll('dm-button')).find((b) => b.getAttribute('label') === t('common.download')); /** @type {HTMLElement} */ (/** @type {Element} */ (go).querySelector('button')).click();
        assert.ok(await done, 'saved');
      };
      const field = (/** @type {Element} */ dlg) => /** @type {any} */ (dlg.querySelector('[data-export-background]'));
      await run((dlg) => assert.equal(field(dlg).value, 'light', 'light is chosen from the start'));
      await run((dlg) => { field(dlg).value = 'screen'; });
      const [light, screen] = [await corner(saved[0]), await corner(saved[1])];
      assert.ok(light > 230 && screen < 60, `${Math.round(light)} and ${Math.round(screen)}`);
      theme.set('light');
      await run((dlg) => assert.ok(!field(dlg), 'no question in the light theme'));
      assert.ok(await corner(saved[2]) > 230);
    });
    return 'ok';
  }, 60000);
})();

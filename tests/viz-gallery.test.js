// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of the empty gallery in Visualisera: it asks for a dataset only when none is chosen (P-3152). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');

  const waitFor = async (/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + what); await new Promise((r) => setTimeout(r, 40)); } };

  test('viz gallery: the empty gallery names the chosen dataset, and asks for one only when none is chosen (P-3152)', async (assert) => {
    const p = await D.require('tests/person').start(); let id = '';
    try {
      const ds = await D.require('data/datasets').create({ name: 'Rum i kvarnen', columns: [{ name: 'rum', type: 'text' }], rows: [['Kök']] }); id = ds.id;
      const store = p.shell.store;
      await waitFor(() => store.get().datasets.some((/** @type {any} */ d) => d.id === id), 8000, 'the dataset listed');
      assert.equal((await D.require('viz/charts').list()).length, 0, 'no saved charts');
      store.set({ selectedId: id }); p.shell.activate('visualisera');
      const text = () => { const el = p.root.querySelector('.dm-center [data-viz-gallery] .dm-view-body'); return el ? String(el.textContent) : ''; };
      await waitFor(() => text(), 15000, 'the empty gallery');
      assert.ok(!text().includes(t('viz.gallery.empty')), 'does not ask for the dataset that is chosen: ' + text());
      assert.ok(text().includes(t('viz.gallery.empty.chosen', { name: 'Rum i kvarnen' })) && text().includes(t('viz.new')), text());
      store.set({ selectedId: null }); await waitFor(() => text().includes(t('viz.gallery.empty')), 5000, 'asked for when none is chosen');
      store.set({ selectedId: id }); await waitFor(() => text().includes('Rum i kvarnen'), 5000, 'and named again');
    } finally { await p.leave(); if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('viz gallery: the empty gallery shows the charts that fit the chosen dataset, and one press opens one (X1, F868 a)', async (assert) => {
    const p = await D.require('tests/person').start(); const datasets = D.require('data/datasets'); const made = /** @type {any[]} */ ([]);
    try {
      for (const [name, tal] of [['Rum ett', 'yta'], ['Rum två', 'pris']]) made.push(await datasets.create({ name, columns: [{ name: 'rum', type: 'text' }, { name: tal, type: 'number' }], rows: [['Kök', 12], ['Sal', 30]] }));
      await p.shell.reloadDatasets(); const store = p.shell.store; store.set({ selectedId: made[0].id }); p.shell.activate('visualisera');
      const offered = (/** @type {string} */ value) => Array.from(p.root.querySelectorAll('.dm-center .dm-suggest')).find((x) => String(x.textContent).includes(t('viz.suggest.each', { value, by: 'rum' })));
      const first = /** @type {any} */ (await waitFor(() => offered('yta'), 15000, 'the suggestions')); await waitFor(() => first.querySelector('img'), 20000, 'its picture'); assert.ok(!document.querySelector('dialog[open]'), 'no dialog');
      assert.equal(p.root.querySelectorAll('.dm-center [variant="primary"]').length, 0, 'the suggestions are what is next'); assert.ok(String(p.root.querySelector('.dm-center .dm-view-body')?.textContent).includes(t('viz.new')), 'the other kinds are still there');
      store.set({ selectedId: made[1].id }); await waitFor(() => offered('pris') && !offered('yta'), 15000, 'those of the other dataset'); store.set({ selectedId: null }); await waitFor(() => !p.root.querySelector('.dm-center .dm-suggest'), 5000, 'none with nothing chosen');
      store.set({ selectedId: made[0].id }); /** @type {any} */ (await waitFor(() => offered('yta'), 15000, 'the suggestions again')).click(); await waitFor(() => p.root.querySelector('.dm-center [data-chart-frame="vega"] .dm-chart-preview canvas'), 20000, 'the chart');
    } finally { await p.leave(); for (const d of made) await datasets.remove(d.id).catch(() => {}); }
    return 'ok';
  }, 90000);

  const dialog = () => /** @type {any} */ (document.querySelector('dialog[open]')); const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  test('viz gallery: a chart that is in a dashboard says so before it is removed, and a filter that leaves no row says that and no count (P-3223)', async (assert) => {
    await D.ensure(['visualisera']); const p = await D.require('tests/person').start(); const charts = D.require('viz/charts'); const dashboards = D.require('viz/dashboards'); let id = ''; const kept = /** @type {any[]} */ ([]); let dash = null;
    try {
      const datasets = D.require('data/datasets'); const ds = await datasets.create({ name: 'Rum i kvarnen', columns: [{ name: 'rum', type: 'text' }, { name: 'area', type: 'integer' }], rows: [['Kök', 12], ['Sal', 30]] }); id = ds.id; const cols = await datasets.columns(id); const builder = D.require('viz/vega-builder');
      await waitFor(() => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 8000, 'the dataset listed');
      for (const [name, filters] of /** @type {[string, any[]][]} */ ([['Med', []], ['Utan', [{ field: 'rum', op: '=', value: 'Vind' }]]])) { const c = charts.create('vega', ds, name); c.vega.state = Object.assign(builder.defaultState('bar', cols), { filters }); kept.push(await charts.save(c)); }
      dash = await dashboards.save(Object.assign(dashboards.create('Kvarnens tavla'), { items: [{ chartId: kept[0].id, span: 1 }] })); p.shell.activate('visualisera');
      for (const [i, used] of /** @type {[number, boolean][]} */ ([[0, true], [1, false]])) {
        p.shell.store.set({ openChartId: kept[i].id }); const gone = /** @type {any} */ (await waitFor(() => { const x = p.root.querySelector('.dm-center .dm-view-title'); return x && x.textContent.includes(kept[i].name) && p.root.querySelector('.dm-toolrow [data-chart-tool="delete"] button'); }, 15000, kept[i].name));
        if (used) await waitFor(() => p.root.querySelector('.dm-chart-preview canvas'), 20000, 'drawn');
        else { await waitFor(() => p.root.querySelector('.dm-chart-preview').textContent.includes(t('viz.err.norows')), 20000, 'told that no row is left'); assert.equal(p.root.querySelector('.dm-viz-main > .dm-help').textContent, '', 'no count under it'); assert.ok(!p.root.querySelector('.dm-chart-preview .dm-error'), 'and no fault'); }
        gone.click(); await waitFor(dialog, 5000, 'asked first'); assert.equal(dialog().textContent.includes(t('viz.delete.used', { names: 'Kvarnens tavla' })), used, dialog().textContent); dialog().close(); await wait(200);
      }
      assert.equal((await charts.list()).filter((/** @type {any} */ c) => kept.some((k) => k.id === c.id)).length, 2, 'closing the question removes nothing');
    } finally { await p.leave(); if (dash) await dashboards.remove(dash.id).catch(() => {}); for (const c of kept) await charts.remove(c.id).catch(() => {}); if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 90000);

  test('viz gallery: a press on a card opens its chart, the rest is in its menu, and the inspector makes way meanwhile (V6)', async (assert) => {
    await D.ensure(['visualisera']); const p = await D.require('tests/person').start(); const charts = D.require('viz/charts'); const datasets = D.require('data/datasets'); let id = ''; let chart = /** @type {any} */ (null); const wide = !matchMedia('(max-width: 1099px)').matches;
    try {
      const ds = await datasets.create({ name: 'Rum i kvarnen', columns: [{ name: 'rum', type: 'text' }, { name: 'area', type: 'integer' }], rows: [['Kök', 12], ['Sal', 30]] }); id = ds.id; await waitFor(() => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 8000, 'the dataset listed');
      chart = charts.create('vega', ds, 'Ytorna'); chart.vega.state = D.require('viz/vega-builder').defaultState('bar', await datasets.columns(id)); chart = await charts.save(chart);
      const right = () => p.shell.el.getAttribute('data-right'); const before = right(); await p.shell.activate('visualisera');
      const q = (/** @type {string} */ sel) => /** @type {any} */ (p.root.querySelector(sel)); const card = () => q(`.dm-center [data-gallery-card="${chart.id}"]`); await waitFor(card, 15000, 'the card');
      const shut = () => assert.equal(right(), 'closed', 'nothing in the inspector, and it makes way'); shut(); assert.equal(card().querySelectorAll('button').length, 2, 'the name and the menu'); assert.ok(card().querySelector('[data-gallery-open]').tabIndex >= 0, 'opened by the keys too');
      const pick = async (/** @type {string} */ what) => { card().querySelector('[data-gallery-more] button').click(); const item = /** @type {any} */ (await waitFor(() => document.querySelector(`[data-menu-item="${what}"]`), 5000, what)); item.click(); await waitFor(dialog, 15000, 'the dialog of ' + what); assert.ok(card(), 'the card stands: the menu opens no chart'); dialog().close(); await wait(200); };
      await pick('export'); await pick('delete'); assert.ok((await charts.list()).some((/** @type {any} */ c) => c.id === chart.id), 'asked first');
      card().querySelector('.dm-gallery-body').click(); await waitFor(() => q('.dm-center .dm-chart-preview canvas'), 20000, 'the chart opened by its picture'); assert.equal(right(), before, 'the inspector as it was'); if (wide) assert.equal(before, 'open');
      q('.dm-left [data-viz-gallery]').click(); await waitFor(card, 10000, 'the gallery again'); shut();
      if (wide) { // The person's own choice stands: turned on in the gallery, then off.
        const toggle = () => p.shell.togglePanel('right'); toggle(); assert.equal(right(), 'open'); toggle(); card().querySelector('[data-gallery-open]').click(); await waitFor(() => !card(), 10000, 'the chart'); await wait(300); assert.equal(right(), 'closed', 'closed by the person, and stays so'); toggle(); q('.dm-left [data-viz-gallery]').click(); await waitFor(card, 10000, 'the gallery once more'); shut();
        await p.shell.activate('hantera'); assert.equal(right(), 'open', 'and another mode has its own');
      }
    } finally { await p.leave(); if (chart) await charts.remove(chart.id).catch(() => {}); if (id) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 90000);

  test('viz gallery: a model\'s drawings only looked at are left without a question, and changed ones are kept (P-3223)', async (assert) => {
    const p = await D.require('tests/person').start(); let id = ''; const charts = D.require('viz/charts'); const mine = async () => (await charts.list()).filter((/** @type {any} */ c) => c.datasetId === id);
    try {
      const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/drawing-house').ifcText({})], 'hus.ifc'), { format: 'model' }, null, 'Kvarnens hus'); id = ds.id;
      const open = async () => {
        p.shell.store.set({ selectedId: id, openModelDrawings: { datasetId: id } }); p.shell.activate('visualisera');
        const view = /** @type {any} */ (await waitFor(() => p.root.querySelector('.dm-right .dm-viz-side [data-model-view]'), 30000, 'the drawings')); assert.equal(view.value, 'drawings');
        await waitFor(() => p.root.querySelector('.dm-center .dm-chart-preview img, .dm-center .dm-chart-preview svg, .dm-center .dm-model-preview img, .dm-center .dm-model-preview svg'), 60000, 'drawn'); await wait(500); return view;
      };
      const away = () => /** @type {any} */ (p.root.querySelector('.dm-left [data-viz-gallery]')).click();
      await waitFor(() => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 8000, 'the model listed');
      await open(); away(); await waitFor(() => dialog() || p.root.querySelector('.dm-center [data-viz-gallery]'), 10000, 'the gallery'); assert.ok(!dialog(), 'nothing asked'); assert.equal((await mine()).length, 0, 'nor kept');
      const view = await open(); view.value = view.options.find((/** @type {any} */ o) => o.value !== 'drawings').value; view.dispatchEvent(new Event('change')); await wait(300);
      away(); await waitFor(() => dialog() || p.root.querySelector('.dm-center [data-viz-gallery]'), 10000, 'an answer'); assert.ok(!dialog(), 'nothing asked'); assert.equal((await mine()).length, 1, 'a change is kept');
    } finally { await p.leave(); if (id) { for (const c of await mine()) await charts.remove(c.id); await D.require('data/datasets').remove(id).catch(() => {}); } }
    return 'ok';
  }, 150000);
})();

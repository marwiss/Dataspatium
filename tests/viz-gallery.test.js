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
      const text = () => { const el = p.root.querySelector('.dm-center [data-viz-gallery] dm-empty-state'); return el ? String(el.textContent) : ''; };
      await waitFor(() => text(), 15000, 'the empty gallery');
      assert.ok(!text().includes(t('viz.gallery.empty')), 'does not ask for the dataset that is chosen: ' + text());
      assert.ok(text().includes(t('viz.gallery.empty.chosen', { name: 'Rum i kvarnen' })) && text().includes(t('viz.new')), text());
      store.set({ selectedId: null }); await waitFor(() => text().includes(t('viz.gallery.empty')), 5000, 'asked for when none is chosen');
      store.set({ selectedId: id }); await waitFor(() => text().includes('Rum i kvarnen'), 5000, 'and named again');
    } finally { await p.leave(); if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);
})();

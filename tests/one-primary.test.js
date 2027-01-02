// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** One coloured button at a time (X6): a dataset's tabs in Hantera, a model in Bearbeta beside Fråga AI, and a chart with code. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const person = D.require('tests/person');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  /** The coloured buttons of the workspace and the inspector, by their labels. @param {any} p */
  const coloured = (p) => Array.from(p.root.querySelectorAll(':is(.dm-center, .dm-right) [variant="primary"]')).filter((/** @type {any} */ b) => b.getClientRects().length).map((/** @type {any} */ b) => b.getAttribute('label'));

  test('one primary: what is written in Hantera\'s tabs is saved by the coloured button, and a chart with code is run by it (X6)', async (assert) => {
    const p = await person.start(); const t = D.require('ui/i18n').t; const made = [];
    try {
      const ds = await D.require('io/import').run(new File(['ort;antal\nLund;3\nUmeå;5\n'], 'orter.csv'), {}, null, 'Orter'); made.push(ds.id);
      await person.waitFor(() => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset'); p.shell.store.set({ selectedId: ds.id }); await p.shell.activate('hantera');
      const open = t('import.open.bearbeta');
      for (const [tab, label] of [['overview', open], ['comments', t('comments.add')], ['describe', t('common.save')], ['columns', open]]) {
        p.shell.store.set({ datasetTab: tab }); await p.shell.activate('hantera'); p.shell.redrawMode();
        await person.waitFor(() => coloured(p).includes(label), 10000, `${label} in ${tab}`); await wait(200); assert.deepEqual(coloured(p), [label], tab); assert.ok(p.root.querySelector('.dm-center [data-dataset-open]'), 'the way to its view stands in ' + tab);
      }
      // A chart that is not kept yet, as it is when the kind has just been chosen.
      await p.shell.activate('visualisera'); await p.press('.dm-left [data-course="new-chart"]', 'Nytt diagram'); const tile = await person.waitFor(() => document.querySelector('dialog .dm-op-tile[data-kind="python"]'), 5000, 'the kinds'); /** @type {HTMLElement} */ (tile).click();
      await person.waitFor(() => p.root.querySelector('[data-chart-frame="python"]'), 20000, 'the chart'); await wait(300); assert.deepEqual(coloured(p), [t('viz.r.run')], 'Kör, and not Spara');
      return 'ok';
    } finally { await p.leave(); for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 60000);

  test('one primary: beside Rita in Bearbeta the question to the AI is an ordinary button, and in Rita the coloured one (X6)', async (assert) => {
    const p = await person.start(); const providers = await D.ensure(['ai'], () => D.require('ai/providers')); let meta = /** @type {any} */ (null);
    const ai = await providers.save({ id: 'one-primary', kind: 'openai', name: 'Mock', baseUrl: 'dataspatium-asset://tests/one-primary/', model: 'gpt-test' });
    const ask = () => p.root.querySelector('.dm-right [data-ai-ask]');
    const asked = async () => {
      p.shell.showInspector(); const head = await person.waitFor(() => p.root.querySelector('.dm-right summary[data-model-ai-toggle]'), 60000, 'Fråga AI'); await wait(500); if (!ask()) /** @type {HTMLElement} */ (head.isConnected ? head : p.root.querySelector('.dm-right summary[data-model-ai-toggle]')).click();
      return person.waitFor(ask, 30000, 'the button that asks');
    };
    try {
      meta = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'En knapp'); await person.waitFor(() => p.shell.store.get().datasets.some((/** @type {any} */ d) => d.id === meta.id), 5000, 'the model');
      p.shell.store.set({ selectedId: meta.id }); await p.shell.activate('bearbeta'); await person.waitFor(() => p.root.querySelector('[data-model-draw]'), 60000, 'Rita in the head');
      assert.ok((await asked()).getAttribute('variant') !== 'primary', 'an ordinary button'); assert.deepEqual(coloured(p), [D.require('ui/i18n').t('rita.open')]);
      await p.shell.activate('rita'); await person.waitFor(() => p.shell.store.get().mode === 'rita' && !p.root.querySelector('[data-model-draw]'), 30000, 'Rita'); assert.equal((await asked()).getAttribute('variant'), 'primary');
      return 'ok';
    } finally { await p.leave(); await providers.remove(ai.id); if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {}); }
  }, 180000);
})();

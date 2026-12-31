// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Ärenden in Dela (G8, B-143): a model's BCF issues as Bearbeta's issue panel lists them, without the 3D view, and Visa i
 * modellen, which marks the elements of the issue chosen and opens Bearbeta.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const tab = (root, id) => /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('.dm-center dm-tabs [role="tab"]')).find((b) => b.textContent.includes(t('dela.tabs.' + id))));

  test('dela G688: Publicera tells two plans with the same name apart, and leaves a name alone in its list as it is', async (assert) => {
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root); const datasets = D.require('data/datasets'); const made = []; const detailed = [];
    try {
      const plans = await D.ensure(['recipes'], () => D.require('data/plan-new')); for (const name of ['Centrumplanen', 'Centrumplanen', 'Parkplanen']) made.push(await plans.create({ name, kommunkod: '1880', boundary: false }));
      for (const name of ['Kvarnplanen', 'Torgplanen']) detailed.push(await plans.createDetailed({ name, kommunkod: '1880', beteckning: name }));
      await shell.reloadDatasets(); shell.activate('dela'); await waitFor(() => tab(root, 'publish'), 5000, 'the tab Publicera'); tab(root, 'publish').click();
      const list = shell.store.get().datasets; const short = made.map((m) => list.find((/** @type {any} */ d) => d.id === m.id).shortName); assert.ok(short[0] && short[0] !== short[1], short.join());
      const names = [`Centrumplanen · ${short[0]}`, `Centrumplanen · ${short[1]}`, 'Parkplanen']; const { publishAs } = D.require('tests/person');
      for (const [i, m] of made.entries()) {
        shell.store.set({ selectedId: m.id });
        for (const [id, key] of [['planweb', 'planweb'], ['ngp', 'ngpsend']]) assert.ok((await publishAs(root, id, names[i])).closest(`[data-${key}-open="${m.id}"]`), `${names[i]} as ${id}`);
      }
      assert.ok(root.querySelector('[data-publish-many] [data-planweb-many]'), 'all the plans in one map are with the whole workspace');
    } finally { history.replaceState(null, '', location.pathname + location.search); shell.destroy && shell.destroy(); root.remove(); for (const m of made.concat(detailed)) await datasets.remove(m.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('dela issues: the tab lists a model\'s issues, says what to choose for anything else, and Visa i modellen marks the elements in Bearbeta', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root);
    const datasets = D.require('data/datasets');
    const fixtures = D.require('tests/fixtures/ifc');
    let model = null; let table = null;
    try {
      model = await D.require('io/import').run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ärendehuset');
      table = await datasets.create({ name: 'Ärendetabell', columns: [{ name: 'a', type: 'integer' }], rows: [[1]] });
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === model.id) && shell.store.get().datasets.some((d) => d.id === table.id), 5000, 'both in the store');
      shell.store.set({ selectedId: table.id });
      shell.activate('dela');
      await waitFor(() => tab(root, 'issues'), 5000, 'the tab Ärenden');
      tab(root, 'issues').click();
      await waitFor(() => root.querySelector('[data-dela-issues-none]'), 5000, 'a word for a table');
      shell.store.set({ selectedId: model.id });
      const show = await waitFor(() => root.querySelector('.dm-center [data-dela-issues-show]'), 8000, 'the issues of the model');
      const mode = shell.modes.get('dela');
      assert.ok(mode.issuesPanel && root.querySelector('.dm-center').contains(mode.issuesPanel.el), 'Bearbeta\'s issue panel in the tab');
      assert.ok(show.hasAttribute('disabled'), 'nothing to show before an issue is chosen');
      assert.ok(root.querySelector('.dm-right .dm-help'), 'a hint in the inspector');
      // An issue whose viewpoint points at the first wall, as the panel keeps it once read from the server.
      const opened = await datasets.ensureOpen(model.id);
      const res = await opened.engine.exec("select id, guid from data where lower(typ) like '%wall%' order by id limit 1");
      const wall = { id: Number(res[0].values[0][0]), guid: String(res[0].values[0][1]) };
      const s = mode.issuesPanel.state;
      s.topics = [{ guid: 't1', title: 'Brandklass' }];
      s.parts.set('t1', [{ guid: wall.guid }]);
      s.elements.set(wall.guid, wall.id);
      await mode.issuesPanel.choose(s.topics[0]).catch(() => {});
      assert.ok(!show.hasAttribute('disabled'), 'the issue chosen has an element to show');
      /** @type {HTMLElement} */ (show.querySelector('button') || show).click();
      await waitFor(() => shell.store.get().mode === 'bearbeta', 5000, 'Bearbeta opened');
      const sel = D.require('data/selection').get();
      assert.ok(sel && sel.datasetId === model.id && sel.rowids.length === 1, 'the wall marked: ' + JSON.stringify(sel));
      assert.equal(shell.store.get().selectedId, model.id);
    } finally {
      D.require('data/selection').clear();
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
      if (model) await datasets.remove(model.id).catch(() => {});
      if (table) await datasets.remove(table.id).catch(() => {});
    }
  }, 60000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/* A German plan in Rita (P-2829): opened to draw in with Germany's package, with the tools in the view bar. The plan is invented. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const country = D.require('data/country'); const datasets = D.require('data/datasets'); const importer = D.require('io/import'); const { make, E0, N0 } = D.require('tests/fixtures/xplan-plan');
  const press = (/** @type {any} */ el) => (el.querySelector('button') || el).click();

  test('xplan-rita: a German plan is opened in Rita with Germany\'s package, an area is drawn and undone from the view bar, and another package leaves it in Bearbeta (P-2829)', async (assert) => {
    const was = country.choice(); const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root); let id = '';
    const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel));
    try {
      await country.set('DE'); history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await D.ensure(['bearbeta', 'plan', 'import', 'xplan']); const { waitFor } = D.require('tests/pointer').hands(root, assert); const olh = D.require('tests/ol-helpers'); const geo = D.require('data/geo'); const openIn = D.require('data/open-in');
      const map = () => { const m = q('.dm-center .dm-plan-view'); return m && m._dmPlan && m._dmPlan.alive() && m.hasAttribute('data-plan-layers-drawn') ? m._dmPlan : null; };
      const ds = await importer.run(new File([make('6.0')], 'plan.gml'), {}, null, null); id = ds.id; await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'listed'); shell.store.set({ selectedId: id }); await shell.activate('bearbeta'); await waitFor(map, 30000, 'the plan');
      press(await waitFor(() => q('[data-plan-head] [data-plan-draw-mode]'), 10000, 'the way to Rita')); assert.equal(shell.store.get().mode, 'rita'); await waitFor(() => map() && q('.dm-right [data-xplan-section="new"]'), 30000, 'open to draw in'); assert.ok(!q('[data-draw-start]') && !q('[data-plan-edit-bar]'), 'neither the first page nor the Swedish tools');
      assert.equal(openIn.modeFor('draw', await datasets.get(id)), 'rita');
      await olh.tool(root, 'drawArea'); const m = await waitFor(() => { const x = map(); return x && x.el.getAttribute('data-xplan-tool') === 'draw' ? x : null; }, 10000, 'drawing'); assert.ok(await waitFor(() => q('[data-xplan-hint]'), 5000, 'what to do next'));
      const ll = (/** @type {number} */ x, /** @type {number} */ y) => geo.toWgs84({ type: 'Point', coordinates: [E0 + x, N0 + y] }, 'EPSG:25832').coordinates; const n = async () => (await D.require('data/xplan-ops').openPlan(id)).list.length; const before = await n(); const view = { handle: m };
      m.view.fit(olh.extentOf(view, ll(-20, -20), ll(220, 120)), { duration: 0 }); for (const at of [ll(10, 50), ll(60, 50), ll(60, 90), ll(10, 90), ll(10, 50)]) await olh.clickAt(view, at);
      await waitFor(async () => (await n()) === before + 1, 15000, 'drawn into the file'); await waitFor(() => map() && q('.dm-right [data-xplan-section="object"]'), 15000, 'and chosen');
      await olh.tool(root, 'undo'); await waitFor(async () => (await n()) === before, 15000, 'undone');
      await country.set('NO'); assert.equal(openIn.modeFor('draw', await datasets.get(id)), 'bearbeta', 'only shown under another package'); return 'ok';
    } finally { await country.set(was); if (id) await datasets.remove(id); root.remove(); history.replaceState(null, '', location.pathname + location.search); }
  }, 120000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Utvalda egenskaper (P-229, ui/bearbeta/property-pick): chosen in the inspector on one element, first on the next, the
 * element's own value before its type's, a dash where it is missing, and kept with the project on the server or with the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }

  test('ui: the properties chosen on one element stand first on every element (P-229)', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'utvalda.ifc' });
    const wall = (name) => m.add(`IFCWALL('${m.G()}',$,'${name}',$,$,#${m.place()},#${m.box(4, 0.2, 2.7)},$,.STANDARD.)`);
    const a = wall('A'); const b = wall('B');
    m.contain(m.storeys[0], [a, b]);
    m.properties([a], 'Pset_WallCommon', { FireRating: "IFCLABEL('EI60')", LoadBearing: 'IFCBOOLEAN(.T.)' });
    m.properties([b], 'Pset_WallCommon', { LoadBearing: 'IFCBOOLEAN(.F.)' });
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Utvalda');
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const t = D.require('ui/i18n').t;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      const open = (id) => { shell.activate('hantera'); shell.store.set({ selectedId: ds.id, openElement: { datasetId: ds.id, id } }); shell.activate('bearbeta'); };
      open(a);
      const pick = D.require('ui/bearbeta/property-pick');
      const menu = () => /** @type {any} */ (root.querySelector('.dm-right [data-model-picked-choose]'));
      await waitFor(menu, 30000, 'the choice');
      assert.ok(!root.querySelector('.dm-right [data-model-picked]'), 'none before one is chosen');
      // In the app's words, with the standard's name in the tip (G577).
      const word = (name) => t('ifcvalue.' + name); const choose = (name) => { const it = menu().items().find((x) => x.tip === 'Pset_WallCommon.' + name); assert.ok(it && it.label === word(name), name + ' among ' + menu().items().map((x) => x.label + ' ' + x.tip).join(', ')); it.onSelect(); };
      choose('FireRating');
      const list = (n) => waitFor(() => root.querySelector(`.dm-right [data-model-picked="${n}"]`), 8000, n + ' chosen');
      const shown = async (n) => { const el = /** @type {any} */ ((await list(n)).nextElementSibling); return el.items.map((x) => [x.label, x.value]); };
      assert.deepEqual(await shown(1), [[word('FireRating'), 'EI60']]);
      // Chosen as a person does it: the menu opened by its button and the property pressed (P-2097).
      menu().querySelector('button').click(); const line = await waitFor(() => Array.from(document.querySelectorAll('.dm-menu [role^="menuitem"]')).find((x) => x.textContent.includes(word('LoadBearing'))), 5000, 'the property in the open menu'); /** @type {any} */ (line).click();
      assert.deepEqual(await shown(2), [[word('FireRating'), 'EI60'], [word('LoadBearing'), t('common.yes')]]);
      assert.ok(menu().items().find((x) => x.tip === 'Pset_WallCommon.FireRating').checked, 'marked in the menu');
      open(b);
      await waitFor(async () => (await shown(2))[1][1] === t('common.no'), 15000, 'the other wall');
      assert.deepEqual(await shown(2), [[word('FireRating'), '–'], [word('LoadBearing'), t('common.no')]], 'a dash for what it lacks');
      choose('FireRating');
      assert.deepEqual(await shown(1), [[word('LoadBearing'), t('common.no')]], 'let go of from an element without it');
      assert.deepEqual(await pick.read(ds), [{ set: 'Pset_WallCommon', name: 'LoadBearing' }]);
      // One place for a project on a server, whatever the model; the element's own value before its type's.
      const cde = (id) => ({ id, source: { cde: { connectorId: 'c1', projectId: 'p1' } } });
      assert.equal(pick.placeOf(cde('x')), pick.placeOf(cde('y')));
      let items = null;
      await pick.section(ds, [{ set: 'Pset_WallCommon', name: 'LoadBearing', own: false, value: 'typ' }, { set: 'Pset_WallCommon', name: 'LoadBearing', own: true, value: 'egen' }], { kv: (x) => { items = x; return document.createElement('div'); }, changed: () => {}, failed: () => {} });
      assert.equal(items[0].value, 'egen');
      await pick.toggle(ds, { set: 'Pset_WallCommon', name: 'LoadBearing' });
      assert.deepEqual(await pick.read(ds), []);
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); await D.require('data/datasets').remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 90000);
})();

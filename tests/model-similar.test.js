// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Välj lika in Bearbeta's model view: data/model similarWhere for the same class, type, material, storey and value of a
 * property or quantity, and the menu beside Ändra marking the elements it finds, inside the view's filter.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const t = D.require('ui/i18n').t;
  const model = D.require('data/model');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  async function withApp(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      return await fn(shell, root);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }
  let ds = null;
  /** The house with three walls on each of its two storeys, a slab and a door on the first. */
  async function house() {
    if (!ds) ds = await importer.run(fixtures.ifcFile({ walls: 3 }), { format: 'model' }, null, 'Välj lika-hus');
    return ds;
  }
  const byName = async (name) => (await model.rowsOf(ds.id, `select rowid, * from data where namn = '${name}'`))[0];
  /** The ids a clause of similarWhere finds, in order. */
  async function found(where) {
    const engine = (await datasets.ensureOpen(ds.id)).engine;
    const r = await engine.exec(`select id from data where ${where.sql} order by id`, where.params);
    return r[0] ? r[0].values.map((row) => Number(row[0])) : [];
  }
  const sorted = (ids) => ids.map(Number).sort((a, b) => a - b);

  test('model similar: the same class, type, material, storey and value of a property or quantity', async (assert) => {
    await house();
    const wall = await byName('Vägg 1.1');
    const slab = await byName('Bjälklag ÅÄÖ');
    const door = await byName('Dörr 1');
    const walls = sorted((await model.rowsOf(ds.id, "select id from data where namn like 'Vägg %'")).map((r) => r.id));
    assert.equal(walls.length, 6, 'six walls');
    assert.deepEqual(await found(model.similarWhere(wall, 'class')), walls, 'the same class: the walls');
    assert.deepEqual(await found(model.similarWhere(wall, 'type')), walls, 'the same type: Yttervägg 200');
    assert.ok(wall.material && wall.material !== slab.material, 'the walls\' material differs from the slab\'s: ' + wall.material + ' / ' + slab.material);
    assert.deepEqual(await found(model.similarWhere(wall, 'material')), walls, 'the same material');
    assert.deepEqual(await found(model.similarWhere(slab, 'material')), [Number(slab.id)], 'the slab alone has its material');
    const first = await found(model.similarWhere(wall, 'container'));
    assert.equal(first.length, 5, 'Plan 1: three walls, the slab and the door');
    assert.ok(first.includes(Number(slab.id)) && first.includes(Number(door.id)) && !first.includes(Number((await byName('Vägg 2.1')).id)), 'not a wall of Plan 2');
    const volume = { kind: 'quantity', set: 'Qto_WallBaseQuantities', name: 'NetVolume', value: 2 };
    assert.deepEqual(await found(model.similarWhere(wall, 'value', volume)), walls, 'the same volume');
    assert.deepEqual(await found(model.similarWhere(wall, 'value', Object.assign({}, volume, { value: 2.0000001 }))), walls, 'within a millionth of it');
    assert.deepEqual(await found(model.similarWhere(wall, 'value', Object.assign({}, volume, { value: 3 }))), [], 'another volume finds none');
    const fire = { kind: 'property', set: 'Pset_WallCommon', name: 'FireRating', value: 'EI60' };
    assert.deepEqual(await found(model.similarWhere(wall, 'value', fire)), walls, 'the same fire rating');
    assert.deepEqual(await found(model.similarWhere(wall, 'value', Object.assign({}, fire, { value: "EI60' or '1'='1" }))), [], 'a value is a parameter, never SQL');
    assert.deepEqual(await found(model.similarWhere(wall, 'value', { kind: 'property', set: 'Typens egenskaper', name: 'Tillverkare', value: 'Testfabriken' })), walls, 'a property from the type');
    // What the element lacks is no criterion.
    assert.equal(model.similarWhere(door, 'type'), null, 'the door has no type');
    assert.equal(model.similarWhere(door, 'material'), null, 'nor a material');
    assert.ok(model.similarWhere(door, 'class'), 'but a class');
    assert.equal(model.similarWhere(wall, 'value', { kind: 'property', set: 'X', name: 'Y', value: null }), null, 'no value, no criterion');
    assert.equal(model.similarWhere(wall, 'value'), null, 'value without a property');
  }, 30000);

  test('model similar: Välj lika beside Ändra marks the elements, inside the view\'s filter', async (assert) => {
    await house();
    const wall = await byName('Vägg 1.1');
    const door = await byName('Dörr 1');
    const walls = sorted((await model.rowsOf(ds.id, "select id from data where namn like 'Vägg %'")).map((r) => r.id));
    const menu = D.require('ui/menu');
    await withApp(async (shell) => {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 3000, 'dataset');
      const host = document.createElement('div');
      host.style.cssText = 'position:absolute; left:-10000px; width:1000px; height:800px;';
      const center = document.createElement('div'); center.style.height = '700px';
      const right = document.createElement('div');
      host.append(center, right);
      document.body.appendChild(host);
      const view = D.require('ui/bearbeta/model-view').create(shell.ctx, { onTable() {} });
      /** The menu Välj lika of the element shown, opened. */
      const openMenu = async (name) => {
        const btn = /** @type {any} */ (await waitFor(() => right.textContent.includes(name) && right.querySelector('[data-model-similar]'), 10000, 'Välj lika for ' + name));
        assert.ok(btn.querySelector('button').getAttribute('data-tip'), 'the menu has a tip');
        /** @type {HTMLElement} */ (btn.querySelector('button')).click();
        return /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('.dm-menu'), 3000, 'the menu'));
      };
      try {
        await view.render(shell.store.get().datasets.find((d) => d.id === ds.id), { center, right });
        await view.mark(Number(wall.rowid));
        let list = await openMenu('Vägg 1.1');
        for (const id of ['class', 'type', 'material', 'container']) {
          const item = list.querySelector(`[data-menu-item="${id}"]`);
          assert.ok(item && item.getAttribute('aria-disabled') !== 'true', id + ' offered');
        }
        const values = Array.from(list.querySelectorAll('[data-menu-item^="value-"]')).map((b) => b.textContent);
        assert.ok(values.length > 0 && values.length <= 15, 'the values: ' + values.length);
        assert.ok(values.some((v) => v.startsWith(D.t('ifcvalue.NetVolume') + ' = ')), 'the volume: ' + values.join(' | '));
        for (const name of ['CrossSectionArea', 'OuterSurfaceArea', 'GrossSurfaceArea', 'GrossFootPrintArea', 'NetPerimeter', 'GrossWeight', 'NetWeight', 'Count']) assert.ok(D.t('ifcvalue.' + name) !== 'ifcvalue.' + name, name + ' in the app\'s words (G474)');
        assert.ok(values.some((v) => v.startsWith(D.t('ifcvalue.FireRating') + ' = EI60')), 'the fire rating'); assert.ok(list.querySelector('[data-tip="Pset_WallCommon.FireRating"]'), 'by the app\'s words, with IFC\'s name in the tip (G386)');
        /** @type {HTMLElement} */ (list.querySelector('[data-menu-item="type"]')).click();
        await waitFor(() => view.state.picked.length === 6, 5000, 'the walls marked');
        assert.deepEqual(sorted(view.state.picked), walls, 'Samma typ marks the six walls');
        assert.equal(view.state.selected, Number(wall.id), 'the element chosen stays the last');
        assert.equal(view.state.stackFrom, 'similar');
        await waitFor(() => right.querySelector('[data-model-stack="6"]'), 5000, 'the list of the marked');
        assert.ok(right.querySelector('[data-model-batch-open]'), 'Ändra de markerade for them');
        // A quantity's value, called as the menu does.
        assert.deepEqual(sorted(await view.selectSimilar('value', { kind: 'quantity', set: 'Qto_WallBaseQuantities', name: 'NetVolume', value: 2 })), walls, 'the same volume');
        // Inside the filter: the walls of Plan 2 only.
        view.state.filter.vaning = 'Plan 2';
        const upper = await view.selectSimilar('class');
        assert.equal(upper.length, 3, 'three walls on Plan 2');
        assert.ok(!upper.includes(Number(wall.id)), 'not the wall of Plan 1 the filter hides');
        view.state.filter.vaning = '';
        // The door has no type and no material: those are greyed out.
        await view.mark(Number(door.rowid));
        list = await openMenu('Dörr 1');
        assert.equal(list.querySelector('[data-menu-item="type"]').getAttribute('aria-disabled'), 'true', 'Samma typ greyed out');
        assert.equal(list.querySelector('[data-menu-item="material"]').getAttribute('aria-disabled'), 'true', 'Samma material greyed out');
        assert.ok(list.querySelector('[data-menu-item="class"]').getAttribute('aria-disabled') !== 'true', 'Samma klass offered');
        /** @type {HTMLElement} */ (list.querySelector('[data-menu-item="type"]')).click();
        await wait(100);
        assert.ok(document.querySelector('.dm-menu'), 'a greyed-out item does nothing');
        assert.deepEqual(view.state.picked, [Number(door.id)], 'the door alone is marked');
      } finally { const open = menu.current(); if (open) open.close(false); view.destroy(); host.remove(); }
    });
  }, 90000);

  test('model similar: Välj lika on a hit in Söka makes the elements of the same type the selection (B-143)', async (assert) => {
    await house();
    const walls = (await model.rowsOf(ds.id, "select rowid from data where namn like 'Vägg %'")).map((r) => Number(r.rowid)).sort((a, b) => a - b);
    const selection = D.require('data/selection');
    await withApp(async (shell, root) => {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 3000, 'dataset');
      shell.store.set({ selectedId: ds.id });
      shell.activate('soka');
      const input = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-center dm-input'), 5000, 'the search field'));
      input.value = 'Vägg 1.1';
      /** @type {any} */ (Array.from(root.querySelectorAll('.dm-center dm-button')).find((x) => x.getAttribute('label') === t('soka.run'))).querySelector('button').click();
      const table = /** @type {any} */ (await waitFor(() => root.querySelector(`[data-dataset="${ds.id}"] dm-table`), 10000, 'the hits'));
      table.dispatchEvent(new CustomEvent('dm-row', { detail: { index: 0 } }));
      const btn = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-right [data-soka-similar] button'), 5000, 'Välj lika on the hit'));
      btn.click();
      const list = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('.dm-menu'), 3000, 'the menu'));
      /** @type {HTMLElement} */ (list.querySelector('[data-menu-item="type"]')).click();
      const made = await waitFor(() => { const c = selection.get(); return c && c.datasetId === ds.id && c.rowids.length === walls.length ? c : null; }, 5000, 'the selection');
      assert.deepEqual(made.rowids.slice().sort((a, b) => a - b), walls, 'the six walls of the same type');
      selection.clear();
    });
  }, 60000);

  test('model similar: cleanup', async () => { await datasets.flushSaves(); if (ds) await datasets.remove(ds.id); });
})();

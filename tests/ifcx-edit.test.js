// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for changing an IFC5 model in one of its layers (data/ifcx-edit, P-805) and for the tools that do it in the graph view: what is
 * said, that a stronger layer keeps its word and is told of, a move and a removal, and taking a change back. No test reaches the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const facit = D.require('tests/fixtures/ifcx-change-facit');
  const FIRE = 'bsi::ifc::prop::FireRating'; const NAME = 'bsi::ifc::prop::Name';
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const parts = () => D.ensure(['ifcx'], () => ({ s: D.require('data/ifcx-store'), edit: D.require('data/ifcx-edit') }));
  async function house(name) {
    const importer = await D.ensure(['ifcx'], () => D.require('io/importers/ifcx-graph'));
    const files = facit.LAYERS.map((l) => new File([JSON.stringify({ header: { id: l.id, ifcxVersion: 'ifcx_alpha', dataVersion: '1', author: 'u-1', timestamp: '2026-12-23T10:02:00Z' }, data: l.data })], l.id + '.ifcx'));
    const meta = await importer.importFile((await D.ensure(['import'], () => D.require('io/importers/ifcx-layers'))).join(files), {}, name);
    created.push(meta.id);
    return meta.id;
  }
  const rows = async (id, sql, params) => { const { engine } = await datasets.ensureOpen(id); const r = await engine.exec(sql, params); return r[0] ? r[0].values : []; };
  const props = async (id, path) => { const [x] = await rows(id, 'select egenskaper from data where id = ?', [path]); return x ? JSON.parse(String(x[0] || '{}')) : null; };
  const above = async (id, path) => (await rows(id, "select kalla from _edges where typ = 'CHILD' and mal = ?", [path])).map((r) => r[0]);
  const failing = async (run) => { try { await run(); } catch (err) { return err; } throw new Error('not refused'); };
  const all = async (id) => JSON.stringify([(await rows(id, 'select id, etikett, namn, egenskaper from data order by id')).map((r) => r.slice(0, 3).concat(Object.entries(JSON.parse(String(r[3] || '{}'))).map((x) => JSON.stringify(x)).sort())), (await rows(id, 'select kalla, mal, typ, egenskaper from _edges')).map(String).sort()]);

  test('ifcx edit: a value is said, taken away and taken back in the layer chosen, and undone', async (assert) => {
    const { s, edit } = await parts(); const id = await house('Ändra'); const start = await all(id);
    const one = await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI90', { message: 'Ny klass' });
    assert.deepEqual([one.version, one.layer, one.overruled, one.message, (await props(id, 'vagg-a'))[FIRE]], [3, 'hus', [], 'Ny klass', 'EI90']);
    assert.ok(/^u-[0-9a-f]{12}$/.test(one.author) && one.author === (await edit.author()), 'an id, and the same each time: ' + one.author);
    const over = await edit.set(id, 'hus', 'vagg-b', FIRE, 'EI120');
    assert.deepEqual([over.overruled, (await props(id, 'vagg-b'))[FIRE]], [['brand'], 'EI60'], 'said, but the layer over goes before');
    await edit.withdraw(id, 'brand', 'vagg-b', 'attributes', FIRE);
    assert.equal((await props(id, 'vagg-b'))[FIRE], 'EI120', 'no opinion: the layer under holds');
    await edit.set(id, 'brand', 'vagg-b', FIRE, null);
    assert.equal((await props(id, 'vagg-b'))[FIRE], undefined, 'gone, also what the layer under says');
    assert.equal((await s.layers(id)).length, 2, 'never a layer of its own');
    for (const n of [6, 5, 4, 3]) await edit.undo(id, n);
    assert.equal(await all(id), start, 'as it was');
    assert.equal((await s.receipts(id)).length, 10, 'and the history stands');
    assert.equal((await failing(() => edit.undo(id, 1))).message, D.t('ifcxgraph.change.err.undo', { n: 1 }));
    await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI15');
    const err = await failing(() => edit.undo(id, 3));
    assert.deepEqual([err.code, err.message], ['version_conflict', D.t('ifcxgraph.edit.err.undo', { n: 3 })], 'changed again since');
    return 'ok';
  }, 60000);

  test('ifcx edit: an object is added, moved, taken away and hung in again', async (assert) => {
    const { s, edit } = await parts(); const id = await house('Flytta'); const start = await all(id);
    const made = await edit.add(id, 'hus', 'plan2', { class: 'IfcWall', name: 'Ny vägg', attributes: { ljud: 35 } });
    // The order of the names in a node says nothing: they are compared by name.
    assert.deepEqual([await above(id, made.path), Object.entries(await props(id, made.path)).sort()], [['plan2'], Object.entries({ [NAME]: 'Ny vägg', ljud: 35, 'bsi::ifc::class': { code: 'IfcWall', uri: 'https://identifier.buildingsmart.org/uri/buildingsmart/ifc/4.3/class/IfcWall' } }).sort()]);
    const again = await edit.add(id, 'hus', 'plan2', { name: 'Ny vägg' });
    assert.deepEqual((await s.opinions(id, 'plan2')).map((o) => [o.name, o.value]), [['Ny_vägg', made.path], ['Ny_vägg_2', again.path]], 'two of one name');
    await edit.undo(id, again.version); await edit.undo(id, made.version);
    assert.equal(await all(id), start, 'nothing left of them');
    await edit.move(id, 'hus', 'vagg-a', 'plan2');
    assert.deepEqual([await above(id, 'vagg-a'), await above(id, 'fonster')], [['plan2'], ['vagg-a']], 'with what is in it');
    assert.equal((await failing(() => edit.move(id, 'hus', 'vagg-a', 'plan2'))).message, D.t('ifcxgraph.edit.err.there'));
    const ring = await failing(() => edit.move(id, 'hus', 'vagg-a', 'fonster'));
    assert.deepEqual([ring.code, await above(id, 'vagg-a')], ['tree', ['plan2']], 'not in its own window');
    await edit.remove(id, 'hus', 'vagg-a');
    assert.deepEqual(await above(id, 'vagg-a'), []);
    assert.equal((await failing(() => edit.remove(id, 'hus', 'vagg-a'))).message, D.t('ifcxgraph.edit.err.loose'));
    await edit.move(id, 'hus', 'vagg-a', 'plan1');
    assert.deepEqual(await above(id, 'vagg-a'), ['plan1']);
    // Where the layer over says whose it is, the one under cannot move it.
    await edit.move(id, 'brand', 'vagg-a', 'plan2');
    assert.equal((await failing(() => edit.move(id, 'hus', 'vagg-a', 'plan1'))).message, D.t('ifcxgraph.edit.err.stronger', { layer: 'brand' }));
    assert.equal((await failing(() => edit.add(id, 'hus', 'plan1', { class: 'Vägg' }))).message, D.t('ifcxgraph.edit.err.class', { class: 'Vägg' }));
    return 'ok';
  }, 60000);

  test('ifcx edit: the tools in the graph view change a value and move an object, and Ångra takes it back', async (assert) => {
    const { s } = await parts(); const id = await house('Verktygen'); const t = D.t;
    const root = document.createElement('div');
    root.style.cssText = `position:absolute; left:-10000px; width:${Math.min(innerWidth, 1400)}px; height:900px;`;
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const [wall] = await D.require('data/graph').nodes(id, { ids: ['vagg-a'] });
      shell.store.set({ selectedId: id, openNode: { datasetId: id, id: 'vagg-a', data: { id: 'vagg-a', namn: wall.name, etikett: wall.label, egenskaper: wall.properties } } }); shell.activate('bearbeta');
      const tool = (k) => /** @type {any} */ (root.querySelector(`[data-ifcx-tool="${k}"]`));
      const ready = () => tool('set') && !tool('set').disabled && root.querySelector('.dm-graph-view canvas') && !root.querySelector('.dm-right dm-progress');
      await waitFor(ready, 30000, 'the tools');
      assert.ok(!root.querySelector('[data-graph-tool]'), 'none of the tools that write in the graph itself');
      assert.ok(tool('undo').disabled, 'nothing to undo yet');
      const dialog = () => /** @type {any} */ (Array.from(document.querySelectorAll('dialog[open]')).pop());
      const field = (k) => dialog().querySelector(`[data-ifcx-edit-field="${k}"]`);
      const ok = () => { const b = dialog().querySelector('dm-button[variant="primary"]'); (b.querySelector('button') || b).click(); };
      const press = (k) => { const b = tool(k); (b.querySelector('button') || b).click(); };
      press('set'); await waitFor(() => dialog() && field('which'), 5000, 'the form');
      const layer = dialog().querySelector('[data-ifcx-edit-layer]');
      assert.deepEqual([layer.value, layer.options.map((o) => o.value)], ['brand', ['brand', 'hus']], 'the strongest layer first');
      layer.value = 'hus'; field('which').value = FIRE; field('which').dispatchEvent(new Event('change'));
      assert.equal(field('value').value, 'EI30'); assert.ok(field('own').hidden, 'a name only for a new one');
      field('value').value = 'EI90'; field('message').value = 'Ny klass'; ok();
      await waitFor(() => tool('undo') && !tool('undo').disabled && ready(), 20000, 'the change');
      assert.deepEqual([(await props(id, 'vagg-a'))[FIRE], (await s.receipts(id)).pop().layer, (await s.receipts(id)).pop().message], ['EI90', 'hus', 'Ny klass']);
      // The object first, then where it is to be, also when the model is saved and the view drawn anew in between: a search hit is chosen by the keyboard as well.
      press('move'); assert.equal(tool('move').getAttribute('pressed'), 'true');
      assert.ok(root.textContent.includes(t('ifcxgraph.edit.moving.step')), 'what comes next is told');
      const old = tool('move'); await datasets.save(id); await waitFor(() => ready() && tool('move') !== old, 20000, 'the view drawn anew');
      assert.equal(tool('move').getAttribute('pressed'), 'true', 'still moving');
      const search = /** @type {any} */ (Array.from(root.querySelectorAll('.dm-right dm-input')).find((x) => x.getAttribute('label') === t('graph.search'))); search.value = 'Plan2'; search.dispatchEvent(new Event('input')); search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const hit = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-graph-hits .dm-list-item'), 10000, 'the hit')); hit.click();
      await waitFor(() => ready() && tool('move').getAttribute('label') === t('ifcxgraph.edit.move'), 10000, 'the new place chosen');
      press('move'); await waitFor(dialog, 5000, 'which layer');
      assert.equal(dialog().querySelector('[data-ifcx-edit-layer]').value, 'hus', 'the layer chosen last'); ok();
      const moved = async (to) => { for (let i = 0; i < 200; i++) { if (String(await above(id, 'vagg-a')) === to) return true; await wait(50); } return false; };
      assert.ok(await moved('plan2'), 'moved: ' + (await above(id, 'vagg-a')));
      for (const [to, left] of [['plan1', false], ['plan1', true]]) {
        await waitFor(() => ready() && !tool('undo').disabled, 20000, 'ready to undo');
        const n = (await s.receipts(id)).length; press('undo');
        for (let i = 0; i < 400 && (await s.receipts(id)).length === n; i++) await wait(50);
        assert.equal((await s.receipts(id)).length, n + 1, 'the undo is kept');
        assert.ok(await moved(to));
        await waitFor(() => ready() && tool('undo').disabled === left, 20000, 'the undo'); // also written: the buttons are off while it is
      }
      // The buttons are off both while an undo is written and when none is left, so the value itself is waited for.
      for (let i = 0; i < 200 && (await props(id, 'vagg-a'))[FIRE] !== 'EI30'; i++) await wait(50);
      assert.equal((await props(id, 'vagg-a'))[FIRE], 'EI30');
      await waitFor(ready, 20000, 'the tools again');
      // A class that is none is told at its field, and the form stands with what was written (G519).
      press('add'); await waitFor(() => dialog() && field('class'), 5000, 'the form of a new object');
      assert.ok(field('class').suggestions.includes('IfcWall') && field('class').suggestions.includes('IfcSensor'), 'classes to choose from');
      field('class').value = 'Rökdetektor'; field('label').value = 'Larm 1'; ok(); await wait(100);
      assert.ok(dialog() && field('label').value === 'Larm 1' && field('class').value === 'Rökdetektor', 'still open'); assert.equal(field('class').error, t('ifcxgraph.edit.err.class', { class: 'Rökdetektor' }));
      const counted = () => (root.querySelector('.dm-center') || root).textContent; const nodes = (await rows(id, 'select count(*) from data'))[0][0];
      field('class').value = 'IfcSensor'; ok(); await waitFor(() => !dialog() && tool('undo') && !tool('undo').disabled && ready(), 20000, 'the object');
      const said = (n) => D.require('ui/i18n').formatNumber(n);
      await waitFor(() => new RegExp('(^|\\D)' + said(nodes + 1) + '(\\D|$)').test(counted()), 10000, 'the head counts the new object (G522)');
      return 'ok';
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }, 120000);

  test('ifcx edit: an undo that is not done yet turns off the tools of a view drawn anew too, so that no change is lost', async (assert) => {
    const { s, edit } = await parts(); const id = await house('Ångra två'); const start = await all(id);
    const made = [await edit.set(id, 'hus', 'vagg-a', FIRE, 'EI90'), await edit.move(id, 'hus', 'vagg-a', 'plan2')];
    const words = D.require('ui/bearbeta/ifcx-edit-tools'); for (const x of made) words.remember(id, x.version);
    const root = document.createElement('div'); document.body.appendChild(root); const real = edit.undo;
    const state = { id, layers: await s.layers(id), selected: null };
    const drawn = () => {
      const { tools, sync } = words.create({ ui: { toast: { show: () => {} } }, shell: { log: () => {} }, state, hint: { show: () => {} }, form: async () => null, goTo: async () => {} });
      root.replaceChildren(tools.undo); sync(); return tools.undo;
    };
    const press = (b) => (b.querySelector('button') || b).click();
    try {
      let open = () => {}; const gate = new Promise((r) => { open = () => r(null); }); const asked = [];
      // Kept and told of, but the one who asked has not heard yet: when the view is drawn anew.
      edit.undo = async (...a) => { asked.push(a[1]); const got = await real(...a); await gate; return got; };
      const first = drawn(); assert.ok(!first.disabled); press(first);
      await waitFor(() => asked.length === 1, 10000, 'the first undo');
      for (let i = 0; i < 400 && (await above(id, 'vagg-a'))[0] !== 'plan1'; i++) await wait(50);
      const next = drawn(); assert.ok(next.disabled, 'off in the new view as well'); press(next); await wait(100);
      assert.deepEqual(asked, [made[1].version], 'not undone twice');
      open(); await waitFor(() => !next.disabled, 10000, 'the new tools on again');
      press(next); await waitFor(() => asked.length === 2 && next.disabled && !words.busy(id), 20000, 'the second undo');
      assert.deepEqual([asked, (await props(id, 'vagg-a'))[FIRE], await all(id) === start], [[made[1].version, made[0].version], 'EI30', true]);
      return 'ok';
    } finally { edit.undo = real; root.remove(); }
  }, 60000);

  test('ifcx edit: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
  });
})();

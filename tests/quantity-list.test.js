// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the quantity list as a recipe on the model (PLAN 28.9, T6): a take-off saved from the tool Mängder knows its model, the
 * settings and the model file's SHA-256; when the model gets a new file the list says it is out of date, and counting it again takes
 * the new quantities and replays the person's steps from Bearbeta; the card in Hantera shows the state and counts again on its button.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }

  test('quantity list: knows its model, says when it is out of date and is counted again with the person\'s steps', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const datasets = D.require('data/datasets');
    const model = D.require('data/model');
    const made = [];
    let el = null;
    try {
      const house = await D.require('io/import').run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Mängdhuset');
      made.push(house.id);
      const ql = await D.ensure(['draw'], () => D.require('analysis/quantity-list'));
      const list = await ql.create(house.id, { groups: ['typ'], source: 'file' }, 'Mängder Mängdhuset');
      made.push(list.id);
      let ds = await datasets.get(list.id);
      assert.ok(ql.isList(ds) && ds.source.from === house.id && /^[0-9a-f]{64}$/.test(ds.source.sha256), JSON.stringify(ds.source));
      assert.deepEqual(ds.source.settings, { groups: ['typ'], category: '', source: 'file' });
      const walls = async () => {
        const row = (await datasets.query(list.id, { limit: 100 })).find((x) => x[0] === 'IfcWall');
        return row ? Number(row[1]) : 0;
      };
      assert.equal(await walls(), 4, 'two walls on each of the two storeys');
      assert.equal((await ql.state(ds)).stale, false, 'as the model is');
      // The person's step in Bearbeta.
      const recipes = await D.ensure(['bearbeta'], () => D.require('data/recipes'));
      await recipes.apply(list.id, 'rename_column', { column: 'antal', name: 'styck' });
      // The model gets a new file with three walls on each storey.
      const handle = await datasets.ensureOpen(house.id);
      await model.replaceOriginal({ engine: handle.engine, datasetId: house.id }, new TextEncoder().encode(fixtures.ifcText({ walls: 3 })), 'testhus.ifc');
      await datasets.save(house.id);
      ds = await datasets.get(list.id);
      assert.equal((await ql.state(ds)).stale, true, 'the model has changed');
      // The card in Hantera says so and counts again.
      const card = await D.ensure(['cards'], () => D.require('ui/kinds/quantity-card'));
      assert.equal(card.card({ ui: {} }, { id: 'x', source: { kind: 'derived' } }), null, 'no card for another derived table');
      el = card.card({ ui: { button: D.require('ui/basic').button } }, ds);
      document.body.appendChild(el);
      await waitFor(() => el.querySelector('[data-qlist-state="stale"]'), 10000, 'out of date');
      /** @type {any} */ (el.querySelector('[data-qlist-recount] button')).click();
      await waitFor(() => el.querySelector('[data-qlist-state="current"]'), 15000, 'counted again');
      assert.ok(el.querySelector('[data-qlist-done]'), el.textContent);
      const names = (await datasets.ensureOpen(list.id)).columns.map((c) => c.name);
      assert.ok(names.includes('styck') && !names.includes('antal'), 'the step replayed: ' + names.join(','));
      assert.equal(await walls(), 6, 'three walls on each storey now');
      ds = await datasets.get(list.id);
      assert.equal(ds.name, 'Mängder Mängdhuset', 'the same list');
      // What the count changed, kept with the list and shown on its card (P-238): the walls and what they measure, under the person's name.
      assert.deepEqual(ds.source.change.counts, { added: 0, gone: 0, changed: 1 }, JSON.stringify(ds.source.change));
      assert.deepEqual(ds.source.change.rows[0].slice(0, 1).concat(ds.source.change.rows[0].slice(3)), ['IfcWall', 4, 6, 2, 50]);
      assert.ok(el.querySelector('[data-qlist-change]') && !/quantitydiff\./.test(el.textContent), el.textContent);
      assert.equal((await ql.state(ds)).stale, false);
    } finally {
      if (el) el.remove();
      for (const id of made.reverse()) await datasets.remove(id).catch(() => {});
    }
  });

  test('quantity list: a list made while a change of the model waits to be saved has the model\'s measures as they are now', async (assert) => {
    const datasets = D.require('data/datasets'); const text = D.require('tests/fixtures/wall-grid').ifcText({ walls: 6, storeys: 1 }); const made = /** @type {string[]} */ ([]);
    try {
      const house = await D.require('io/import').run(new File([text], 'nyss.ifc'), { format: 'model' }, null, 'Nyss höjt'); made.push(house.id); await datasets.saveNow(house.id); const ql = await D.ensure(['draw', 'analysera'], () => D.require('analysis/quantity-list'));
      const volume = async (/** @type {string} */ source) => { const list = await ql.create(house.id, { groups: ['typ'], source }, 'Mängder ' + source); made.push(list.id); const at = (await datasets.columns(list.id)).findIndex((/** @type {any} */ c) => /^volym/.test(c.name)); return Number((await datasets.query(list.id, { limit: 10 })).find((/** @type {any[]} */ x) => x[0] === 'IfcWall')[at]); };
      const low = [await volume('mixed'), await volume('geometry')]; assert.ok(low.every((v) => v > 1), JSON.stringify(low));
      const { engine } = await datasets.ensureOpen(house.id); const now = text.replaceAll(',2.8)', ',3.5)'); assert.ok(now !== text); await D.require('data/model').replaceOriginal({ engine, datasetId: house.id }, new TextEncoder().encode(now), 'nyss.ifc'); await datasets.scheduleSave(house.id, 60000);
      for (const [i, source] of ['mixed', 'geometry'].entries()) { const high = await volume(source); assert.ok(Math.abs(high / low[i] - 1.25) < 0.01, `${source}: ${low[i]} became ${high}`); }
      const list = await datasets.get(made[made.length - 1]); assert.equal((await ql.state(list)).stale, false, 'of the file as it is'); return low.map((v) => v.toFixed(2)).join(' ');
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 60000);

  test('quantity list: against another model and against a saved version, only what differs (P-238)', async (assert) => {
    const { compare, summary, line, against } = await D.ensure(['draw'], () => D.require('analysis/quantity-diff'));
    const columns = [{ name: 'typ', type: 'text' }, { name: 'antal', type: 'integer', label: 'Antal' }, { name: 'area_m2', type: 'number', label: 'Area' }];
    const d = compare({ columns, rows: [['IfcWall', 4, 10], ['IfcSlab', 1, 20.0004], ['IfcDoor', 2, null], ['IfcWall', 1, 1]] },
      { columns: columns.slice().reverse(), rows: [[12.5, 4, 'IfcWall'], [20, 1, 'IfcSlab'], [3, 1, 'IfcRoof'], [1, 1, 'IfcWall']] });
    assert.deepEqual(d.counts, { added: 1, gone: 1, changed: 1 });
    const words = (k) => D.t('quantitydiff.' + k);
    assert.deepEqual(d.rows, [['IfcWall', words('changed'), 'Area', 10, 12.5, 2.5, 25], ['IfcRoof', words('added'), 'Area', null, 3, 3, null], ['IfcRoof', words('added'), 'Antal', null, 1, 1, null], ['IfcDoor', words('gone'), 'Antal', 2, null, -2, -100]]);
    assert.ok(/IfcWall/.test(line(d.rows[0])) && /\+2/.test(line(d.rows[0])), line(d.rows[0]));
    assert.equal(summary(compare({ columns, rows: [['A', 1, 2]] }, { columns, rows: [['A', 1, 2]] })), words('same'));
    const fixtures = D.require('tests/fixtures/ifc'); const datasets = D.require('data/datasets'); const made = [];
    try {
      const load = async (walls) => { const x = await D.require('io/import').run(fixtures.ifcFile({ walls }), { format: 'model' }, null, 'Hus ' + walls); made.push(x.id); return x.id; };
      const now = await load(3); const then = await load(2);
      await D.ensure(['bearbeta'], () => true);
      const got = await against(now, { datasetId: then }, { groups: ['typ', 'vaning'], source: 'file' });
      assert.deepEqual([got.counts, got.fromFile, got.columns.map((c) => c.name).slice(0, 3)], [{ added: 0, gone: 0, changed: 2 }, false, ['typ', 'vaning', 'andring']]);
      if (datasets.snapshot) {
        await datasets.snapshot(now, 'Före');
        const ref = (await D.require('data/model-diff').choices(now)).find((c) => c.snapshot);
        const same = await against(now, ref, { groups: ['typ'], source: 'geometry' });
        assert.deepEqual([same.rows.length, same.fromFile], [0, true], 'a saved version is counted from the file');
      }
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 90000);

  test('fill rate: per class and property, the attributes with them, and the elements without a value (P-237)', async (assert) => {
    const rate = await D.ensure(['draw'], () => D.require('analysis/fill-rate'));
    const datasets = D.require('data/datasets');
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'fyllnad.ifc' });
    const wall = (name) => m.add(`IFCWALL('${m.G()}',$,'${name}',$,$,#${m.place()},$,$,.STANDARD.)`);
    const walls = [wall('A'), wall('B'), wall(''), wall('D')];
    m.contain(m.storeys[0], walls);
    m.properties(walls.slice(0, 2), 'Pset_WallCommon', { FireRating: "IFCLABEL('EI60')", LoadBearing: 'IFCBOOLEAN(.F.)' });
    m.properties([walls[2]], 'Pset_WallCommon', { FireRating: "IFCLABEL(' ')", LoadBearing: null });
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Fyllnad');
    try {
      const got = await rate.table(ds.id);
      const at = got.rows.findIndex((r) => r[2] === 'FireRating');
      assert.deepEqual(got.rows[at], ['IfcWall', 'Pset_WallCommon', 'FireRating', 4, 2, 50], JSON.stringify(got.rows));
      assert.deepEqual(got.rows.find((r) => r[2] === 'LoadBearing').slice(3), [4, 2, 50], 'false is a value');
      const name = got.rows.findIndex((r) => r[1] === D.t('fillrate.attribute') && r[2] === D.t('model.col.namn'));
      assert.deepEqual(got.rows[name].slice(3), [4, 3, 75]);
      const { engine } = await datasets.ensureOpen(ds.id);
      const ids = async (row) => (await engine.exec('select id from data where ' + got.whereMissing(row)))[0].values.map((r) => Number(r[0]));
      assert.deepEqual([await ids(at), await ids(name)], [walls.slice(2), [walls[2]]]);
      assert.equal(got.whereMissing(got.rows.findIndex((r) => r[2] === D.t('model.col.vaning'))), '', 'nothing lacks a storey');
      assert.ok(!got.rows.some((r) => r[0] === 'IfcSite'), 'the structure is not counted');
    } finally { await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('Analysera, Mängder: the quantities against another model, and the elements without a property marked (P-237, P-238)', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc'); const made = [];
    const load = async (walls) => { const x = await D.require('io/import').run(fixtures.ifcFile({ walls }), { format: 'model' }, null, 'Jamfor ' + walls); made.push(x.id); return x.id; };
    const then = await load(2); const now = await load(3);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === now), 5000, 'the dataset');
      shell.store.set({ selectedId: now, openModelTool: { datasetId: now, tool: 'quantities' } });
      shell.activate('analysera');
      const pick = async (sel, value) => { const el = /** @type {any} */ (await waitFor(() => root.querySelector(sel), 30000, sel)); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
      await pick('[data-model-against]', then);
      const cells = () => Array.from(root.querySelectorAll('[data-model-result] [role="gridcell"]')).map((c) => c.textContent.trim());
      await waitFor(() => cells().includes(D.t('quantitydiff.changed')), 30000, 'the difference');
      assert.ok(cells().includes('IfcWall') && !cells().includes('IfcSlab'), 'only what differs: ' + cells().join('|'));
      shell.activate('kontrollera');
      shell.store.set({ openModelTool: { datasetId: now, tool: 'properties' } });
      shell.activate('analysera');
      const list = /** @type {any} */ (await waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-select')).find((x) => (/** @type {any} */ (x).options || []).some((o) => o.value === '*')), 30000, 'the properties'));
      list.value = '*'; list.dispatchEvent(new Event('change', { bubbles: true }));
      const rows = (await D.require('analysis/fill-rate').table(now)).rows;
      const at = rows.findIndex((r) => r[0] === 'IfcDoor' && r[2] === D.t('model.col.material'));
      D.require('data/selection').clear();
      const table = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-pick]') && root.querySelector('[data-model-result="properties"] [role="gridcell"]') && root.querySelector('[data-model-result="properties"] dm-table'), 20000, 'the table'));
      const button = /** @type {any} */ (root.querySelector('[data-model-pick]'));
      assert.ok(button.disabled, 'no row chosen yet');
      table.selectRow(at);
      await waitFor(() => !button.disabled, 5000, 'a row chosen');
      button.querySelector('button').click();
      const made1 = /** @type {any} */ (await waitFor(() => D.require('data/selection').get(), 5000, 'the selection'));
      assert.deepEqual([made1.datasetId, made1.rowids.length], [now, 1]);
    } finally {
      root.remove(); D.require('data/selection').clear();
      for (const id of made) await D.require('data/datasets').remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);
})();

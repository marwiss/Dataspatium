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
      await waitFor(() => el.querySelector('[data-qlist-state="current"]'), 30000, 'counted again');
      assert.ok(el.querySelector('[data-qlist-done]'), el.textContent);
      const names = (await datasets.ensureOpen(list.id)).columns.map((c) => c.name);
      assert.ok(names.includes('styck') && !names.includes('antal'), 'the step replayed: ' + names.join(','));
      assert.equal(await walls(), 6, 'three walls on each storey now');
      ds = await datasets.get(list.id);
      assert.equal(ds.name, 'Mängder Mängdhuset', 'the same list');
      assert.equal((await ql.state(ds)).stale, false);
    } finally {
      if (el) el.remove();
      for (const id of made.reverse()) await datasets.remove(id).catch(() => {});
    }
  });
})();

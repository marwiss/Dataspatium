// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Rätta for the elements on no storey and without a type (P-874; data/health-mends, analysis/health-mends, analysis/defect-mends
 * and the card Brister): the storey an element stands on, the type that elements like it have, what is left to the person and why,
 * and the steps in the model's change set. Nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { start, waitFor } = D.require('tests/person');
  const datasets = D.require('data/datasets');
  const { t } = D.require('ui/i18n');
  let ds = null; let ids = /** @type {Record<string, number>} */ ({});
  async function model() {
    if (ds) return ds;
    const made = D.require('tests/fixtures/stray-house').house(); ids = made.ids;
    ds = await D.require('io/import').run(new File([made.text], 'losa.ifc'), { format: 'model' }, null, 'Lösa element');
    return ds;
  }
  const mended = () => D.ensure(['draw'], () => D.require('analysis/health-mends'));
  const why = (left) => Object.fromEntries((left || []).map((x) => [x.why, x.n]));

  test('health mends: the storey is the one an element stands on, a slab\'s by its top, and none when it is not sure (P-874)', async (assert) => {
    const { storeyOf } = await mended();
    const plan = (z, name, building = 1) => ({ id: z * 10 + 1, name, z, building }); const two = [plan(3, 'Plan 2'), plan(0, 'Plan 1')];
    const said = (type, low, high, storeys = two) => { const x = /** @type {any} */ (storeyOf(type, { low, high }, storeys)); return x.storey ? x.storey.name : x.why; };
    assert.deepEqual([said('IFCWALL', 0, 2.6), said('IFCWALL', -0.05, 2.6), said('IFCWALL', 2.95, 5), said('IFCWALL', 0.9, 2), said('IFCWALL', 0, 6)], ['Plan 1', 'Plan 1', 'Plan 2', 'Plan 1', 'Plan 1']);
    assert.deepEqual([said('IFCBEAM', 2.7, 2.9), said('IFCFOOTING', -0.6, -0.1), said('IFCCHIMNEY', 8, 9)], ['between', 'below', 'above']);
    assert.deepEqual([said('IFCSLAB', 2.8, 3), said('IFCSLAB', -0.3, 0), said('IFCSLAB', 1.2, 1.5), said('IFCSLAB', -3, -2)], ['Plan 2', 'Plan 1', 'between', 'below']);
    assert.deepEqual([said('IFCWALL', 0, 2, []), said('IFCWALL', 0, 2, [plan(0, 'A'), Object.assign(plan(3, 'B'), { z: null })]), said('IFCWALL', 0, 2, [plan(0, 'A'), plan(0.2, 'B')]), said('IFCWALL', 0, 2, [plan(0, 'A'), plan(3, 'B', 2)])], ['storeys', 'storeys', 'storeys', 'buildings']);
    assert.equal(/** @type {any} */ (storeyOf('IFCWALL', null, two)).why, 'shape');
    return 'ok';
  });

  test('health mends: what the model settles becomes steps, the parts and the door with their whole, and the rest is counted with why (P-874)', async (assert) => {
    const { id } = await model(); const { gather } = await D.ensure(['draw'], () => D.require('analysis/defects'));
    const { defects } = await gather(id); const of = (key) => defects.find((d) => d.key === key);
    const out = of('health/H04'); const bare = of('health/H07');
    assert.deepEqual([out.count, bare.count], [10, 14], JSON.stringify([out.examples, bare.examples].map((l) => l.map((x) => x.namn))));
    const step = (list, storey) => ({ tool: 'assign', args: { ids: list, storey: null, material: null, container: storey } });
    assert.deepEqual(out.mend.steps, [step([ids.a, ids.frame], ids.lower), step([ids.b, ids.c], ids.upper)]);
    assert.deepEqual(out.mend.rows, [t('defects.mend.row.storey', { to: 'Plan 1', n: 5 }), t('defects.mend.row.storey', { to: 'Plan 2', n: 2 })]);
    assert.deepEqual(bare.mend.steps, [{ tool: 'change_type', args: { ids: [ids.w3], type: ids.outerWall } }, { tool: 'change_type', args: { ids: [ids.c2], type: ids.post } }]);
    assert.deepEqual([out.mend.apart, bare.mend.apart, out.mend.order < bare.mend.order], [false, false, true]);
    const health = await (await mended()).propose(id, await D.require('analysis/model-health').run(id)); const check = (c) => health.checks.find((x) => x.id === c);
    assert.deepEqual([why(check('H04').left), why(check('H07').left)], [{ between: 1, below: 1, shape: 1 }, { fill: 1, several: 1, none: 8, place: 1, form: 1 }]);
    assert.ok(out.left.length === 3 && out.left.concat(bare.left).every((x) => !/^defects\./.test(x)), 'said in words');
    // Every step is one the change set takes, and someone else's model gets none.
    const writeTools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const cs = writeTools.create('mends');
    for (const s of out.mend.steps.concat(bare.mend.steps)) { const got = writeTools.call(cs, s.tool, s.args); assert.ok(got && got.ok, s.tool + ': ' + JSON.stringify(got)); }
    await datasets.updateMeta(id, { source: { owner: 'other' } });
    const other = (await gather(id)).defects.filter((d) => /H04|H07/.test(d.key)); await datasets.updateMeta(id, { source: { owner: 'own' } });
    assert.deepEqual(other.map((d) => [d.mend, d.left]), [[null, []], [null, []]]);
    return 'ok';
  }, 120000);

  test('health mends: the card says where each goes and what is left, and Rätta puts the steps in the change set (P-874)', async (assert) => {
    const { id } = await model(); const p = await start(); const { shell } = p;
    try {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the model'); shell.store.set({ selectedId: id }); await shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(p.root, 'defects');
      card.querySelector('[data-defects-run] button').click();
      const row = await waitFor(() => card.querySelector('[data-defect="health/H04"]'), 90000, 'the finding');
      const bare = card.querySelector('[data-defect="health/H07"]');
      assert.deepEqual(Array.from(row.querySelectorAll('[data-defect-proposals] li')).map((x) => x.textContent), [t('defects.mend.row.storey', { to: 'Plan 1', n: 5 }), t('defects.mend.row.storey', { to: 'Plan 2', n: 2 })]);
      assert.ok(row.querySelector('[data-defect-left]').textContent.includes(t('defects.mend.left.between', { n: 1 })) && bare.querySelector('[data-defect-left]').textContent.includes(t('defects.mend.left.none', { n: 8 })));
      assert.ok(!row.textContent.includes(t('defects.mend.rows')), 'the card After import has no such rows');
      const handed = []; const off = shell.store.subscribe((s) => { if (s.openModelAi && s.openModelAi.steps) handed.push(s.openModelAi.steps); });
      row.querySelector('[data-defect-mend] button').click();
      await waitFor(() => shell.store.get().mode === 'rita' && handed.length, 20000, 'the steps handed over'); if (typeof off === 'function') off();
      assert.deepEqual(handed[0].map((s) => [s.tool, s.args.ids.length]), [['assign', 2], ['assign', 2]]);
      await waitFor(() => p.root.querySelectorAll('[data-ai-changes] li').length >= 2, 30000, 'the steps in the change set');
    } finally { await p.leave(); }
    return 'ok';
  }, 180000);

  test('health mends: with the real core the steps put the elements on their storeys and give them their types (P-874)', async (assert) => {
    let real = false; try { real = new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { /* no address */ }
    if (!real) return 'skipped: needs ?python=1';
    const { id } = await model(); const { gather } = await D.ensure(['draw'], () => D.require('analysis/defects')); const defects = (await gather(id)).defects;
    const ops = await D.ensure(['model-new', 'engines', 'recipes', 'ai'], () => D.require('data/ifc-ops')); const writeTools = D.require('ai/write-tools');
    const cs = writeTools.create('mends'); for (const key of ['health/H04', 'health/H07']) for (const s of defects.find((d) => d.key === key).mend.steps) writeTools.call(cs, s.tool, s.args);
    const res = await ops.previewChangeset(id, writeTools.toWheel(cs)); const after = await D.require('data/ifc-step').health(res.bytes);
    assert.deepEqual([after.checks.H04.count, after.checks.H07.count], [3, 12], JSON.stringify(res.report).slice(0, 600));
    return 'ok';
  }, 400000);

  test('health mends: cleanup', async () => { if (ds) await datasets.remove(ds.id).catch(() => {}); return 'ok'; });
})();

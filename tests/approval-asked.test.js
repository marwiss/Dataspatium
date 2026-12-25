// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A press on Godkänn is never lost without a word (P-2603): it goes with its steps to the panel that takes the pressed one's place while they are
 * tried, waits for a trial under way, holds for no other steps, and is told of when nothing takes it. Python's part is stood in for; own test data.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

  test('approval asked: Godkänn holds when the panel is drawn anew while the steps are tried, for the same steps only (P-2603)', async (assert) => {
    const person = D.require('tests/person'); const { waitFor } = person; await D.ensure(['bearbeta', 'ai']);
    const ifcOps = D.require('data/ifc-ops'); const recipes = D.require('data/recipes'); const model = D.require('data/model'); const datasets = D.require('data/datasets');
    const real = { preview: ifcOps.previewChangeset, apply: recipes.apply }; const applied = /** @type {any[]} */ ([]); let tried = 0; let id = ''; let wall = 0;
    let gate = Promise.resolve(); let open = () => {}; const hold = () => { gate = new Promise((r) => { open = () => r(undefined); }); };
    const p = await person.start(); const store = p.shell.store; const q = (/** @type {string} */ sel) => /** @type {any} */ (p.root.querySelector(sel));
    const strip = () => { const el = q('[data-model-waits]'); return el && !el.hidden && el.childElementCount ? el : null; }; const approve = () => q('[data-model-waits-approve] button');
    const ready = () => waitFor(() => strip() && approve() && !q('[data-model-waits-approve]').hasAttribute('disabled') && approve(), 30000, 'the strip with Godkänn');
    const lay = async (/** @type {number} */ dx) => { store.set({ openModelAi: { datasetId: id, mode: 'change', steps: [{ tool: 'transform_elements', args: { ids: [wall], dx, dy: 0, dz: 0 } }] } }); return ready(); };
    const says = (/** @type {string} */ key) => p.told().some((/** @type {string} */ x) => x.includes(t(key)));
    try {
      const ds = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Tryckt'); id = ds.id;
      const bytes = (await model.original(id)).bytes; wall = Number((await model.rowsOf(id, "select id from data where typ like 'IfcWall%' order by id"))[0].id);
      ifcOps.previewChangeset = async () => { tried++; await gate; return { bytes: bytes.slice(), report: { created: [], changed: [{ id: wall }], deleted: [], errors: 0, findings: [] } }; };
      recipes.apply = async (/** @type {string} */ to, /** @type {string} */ op, /** @type {any} */ params) => { applied.push([to, op, params]); return { report: {} }; };
      await waitFor(() => store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'listed'); store.set({ selectedId: id }); await p.shell.activate('rita');

      // Drawn anew while the steps are tried: the press goes on to the panel that is there afterwards, and holds once.
      hold(); (await lay(0.5)).click(); await waitFor(() => tried === 1, 10000, 'the trial'); await p.shell.activate('hantera'); await p.shell.activate('rita'); open();
      await waitFor(() => (applied.length === 1 && !strip()) || says('changes.approve.lost'), 30000, 'approved by the panel drawn anew'); assert.ok(!says('changes.approve.lost'), 'no panel was drawn in time'); await wait(500); assert.deepEqual([applied.length, applied[0][0], applied[0][1]], [1, id, 'ifc_changeset']);

      // Pressed on a button from before the trial that is under way: it waits for that trial, and nothing is tried twice.
      tried = 0; hold(); const early = await lay(0.25); q('[data-model-waits-show] button').click(); const look = await waitFor(() => q('.dm-right [data-ai-preview] button'), 10000, 'Förhandsgranska');
      const kept = approve() || early; look.click(); await waitFor(() => tried === 1, 10000, 'the trial by itself'); kept.click(); await wait(100); assert.equal(applied.length, 1, 'not before the trial has answered'); open();
      await waitFor(() => applied.length === 2 && !strip(), 30000, 'approved after the trial'); assert.equal(tried, 1);

      // Another step came meanwhile: what was pressed for is not what stands there, so nothing is approved and the person is told.
      hold(); (await lay(0.75)).click(); await waitFor(() => tried === 2, 10000, 'the trial of the third');
      store.set({ openModelAi: { datasetId: id, mode: 'change', steps: [{ tool: 'transform_elements', args: { ids: [wall], dx: 0, dy: 1, dz: 0 } }] } }); await wait(300); open();
      await waitFor(() => says('changes.approve.changed') || says('changes.approve.lost'), 20000, 'told that the steps are others'); assert.equal(applied.length, 2);

      // No panel takes the place of the one that was left: told, and the steps still wait when one comes back.
      await ready(); const before = tried; hold(); for (const x of Array.from(document.querySelectorAll('.dm-toast, dm-toast'))) x.remove();
      approve().click(); await waitFor(() => tried === before + 1, 10000, 'the trial of the last'); await p.shell.activate('hantera'); open();
      await waitFor(() => says('changes.approve.lost'), 20000, 'told that nothing was approved'); assert.equal(applied.length, 2);
      await p.shell.activate('rita'); await ready(); await wait(300); assert.equal(applied.length, 2, 'the press is not held for longer');
    } finally {
      open(); Object.assign(ifcOps, { previewChangeset: real.preview }); Object.assign(recipes, { apply: real.apply });
      await p.leave(); if (id) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 180000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The focus while the view of a model is drawn anew (P-2527): the storey in plan and the 3D view are taken down for every new drawing,
 * and the work area holds the focus from that moment until the new one is there and takes it. Python's part is stood in for.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  test('view focus: drawn anew by a preview and an approval, the view loses the focus at no moment, in plan and in 3D (P-2527)', async (assert) => {
    const person = D.require('tests/person'); const { waitFor } = person; await D.ensure(['bearbeta', 'ai']);
    const ifcOps = D.require('data/ifc-ops'); const recipes = D.require('data/recipes'); const model = D.require('data/model'); const datasets = D.require('data/datasets');
    const real = { preview: ifcOps.previewChangeset, apply: recipes.apply }; let applied = 0;
    const p = await person.start(); const store = p.shell.store; let id = ''; /** @type {MutationObserver|null} */ let watch = null;
    const q = (/** @type {string} */ sel) => /** @type {any} */ (p.root.querySelector(sel));
    const views = /** @type {Record<string, () => any>} */ ({ '2d': () => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey ? m : null; }, '3d': () => { const b = q('.dm-model-host:not(.dm-model-plan)'); return b && b._dmModel ? b.querySelector('canvas:not(.dm-model-still)') : null; } });
    try {
      const ds = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Fokushuset'); id = ds.id;
      const bytes = (await model.original(id)).bytes; const wall = Number((await model.rowsOf(id, "select id from data where typ like 'IfcWall%' order by id"))[0].id);
      ifcOps.previewChangeset = async () => ({ bytes: bytes.slice(), report: { created: [], changed: [{ id: wall }], deleted: [], errors: 0, findings: [] } });
      recipes.apply = async () => { applied++; return { report: {} }; };
      await waitFor(() => store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'listed');
      store.set({ selectedId: id }); await p.shell.activate('rita');
      // The canvas goes on from one drawing of a model to the next (viz/model-handed): in 3D it is the drawing itself that is new.
      const drawing = (/** @type {string} */ kind) => { const v = views[kind](); return v && kind === '3d' ? v.closest('.dm-model-host')._dmModel : v; };
      await waitFor(views['3d'], 60000, 'the 3D view');
      for (const kind of ['3d', '2d']) {
        if (kind === '2d') q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
        const first = await waitFor(views[kind], 30000, 'the view ' + kind);
        store.set({ openModelAi: { datasetId: id, mode: 'change', steps: [{ tool: 'transform_elements', args: { ids: [wall], dx: 0.5, dy: 0, dz: 0 } }] } });
        await waitFor(() => { const el = q('[data-model-waits]'); return el && !el.hidden; }, 30000, 'the change that waits');
        const el = await waitFor(views[kind], 30000, 'the view with the change'); if (!el.hasAttribute('tabindex')) el.tabIndex = -1; el.focus({ preventScroll: true }); assert.ok(document.activeElement === el, kind + ': the view has the focus');
        // Every change of the page is looked at as soon as what made it has let go: a focus given back a moment later is a focus lost.
        const old = drawing(kind); const lost = /** @type {string[]} */ ([]); const seen = new Set([first, old]);
        const look = () => { const v = views[kind](); if (v) seen.add(drawing(kind)); if (!document.activeElement || document.activeElement === document.body) lost.push(v ? 'with a view' : 'while it is drawn'); };
        watch = new MutationObserver(look); watch.observe(p.root, { childList: true, subtree: true });
        const before = applied; const drawn = seen.size;
        // Pressed without moving the focus, as an approval asked for by a key or by another part of the app.
        q('[data-model-waits-approve] button').click();
        await waitFor(() => applied > before && !(q('[data-model-waits]') && !q('[data-model-waits]').hidden), 60000, 'approved');
        await waitFor(() => { const v = views[kind](); return v && document.activeElement === v && drawing(kind) !== old; }, 30000, kind + ': the new view has the focus');
        // The save and the colours may draw it once more.
        await new Promise((r) => setTimeout(r, 700)); await waitFor(() => { const v = views[kind](); return v && document.activeElement === v; }, 30000, kind + ': and keeps it'); watch.disconnect();
        assert.ok(seen.size > drawn, kind + ': the view was drawn anew'); assert.deepEqual(lost, [], kind + ': the focus is nowhere at no moment');
      }
    } finally {
      if (watch) watch.disconnect();
      Object.assign(ifcOps, { previewChangeset: real.preview }); Object.assign(recipes, { apply: real.apply });
      for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close();
      await p.leave(); if (id) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 180000);
})();

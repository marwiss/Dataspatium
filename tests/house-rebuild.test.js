// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A house's rooms fitted out through the interface, with the real core (?python=1; P-108's way of working, on a house of the test's
 * own): skirting boards round a room with a door, a kitchen along a wall and a toilet are clicked in Bearbeta's 3D view, previewed and
 * approved in Ändringar. The file is read afterwards: the boards stop at the door, and the furniture check finds the fittings free.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  test('house rebuild with Python: skirting boards that leave the door, a kitchen and a toilet made with the pointer in the 3D view, approved and checked (P-108)', async (assert) => {
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['ai', 'kontrollera', 'draw']);
    const datasets = D.require('data/datasets'); const model = D.require('data/model'); const wt = D.require('ai/write-tools');
    const made = []; let snapped = false;
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const { q, waitFor, set, view, steps, use, clicks, approve } = D.require('tests/pointer').hands(root, assert);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const id = (await D.require('data/ifc-new').create({ name: 'Inredningen', schema: 'IFC4', project: 'Inredningen', site: 'Tomten', building: 'Huset', storey: 'Plan 1' })).dataset.id;
      made.push(id);
      // Eight by six metres with a wall across at x = 4 m and a door in it, 2 to 2.9 m from the front.
      const cs = wt.create(id); const corners = [[0, 0], [8, 0], [8, 6], [0, 6]];
      const add = (name, args) => { const r = wt.call(cs, name, args); assert.ok(r.ok, name + ': ' + JSON.stringify(r).slice(0, 300)); return r.ref; };
      corners.forEach((p, i) => add('create_wall', { storey: 'Plan 1', start: p, end: corners[(i + 1) % 4], height: 2.7, thickness: 0.2 }));
      const across = add('create_wall', { storey: 'Plan 1', start: [4, 0], end: [4, 6], height: 2.7, thickness: 0.2 });
      add('create_opening', { wall_id: across, offset: 2, sill: 0, width: 0.9, height: 2.1, fill: 'door' });
      add('create_slab', { storey: 'Plan 1', outline: corners });
      await D.require('data/recipes').apply(id, 'ifc_changeset', { changes: JSON.stringify(wt.toWheel(cs)), changeset_id: cs.id });
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the model in the store');
      shell.store.set({ selectedId: id }); shell.activate('rita');
      await waitFor(view, 60000, 'the 3D view');
      await waitFor(() => q('[data-model-tools-group="build"]'), 20000, 'Bygg');
      view().setProjection('orthographic'); view().standardView('top');
      const snap = q('[data-model-tools-snapping]');
      if (snap.getAttribute('data-model-tools-snapping') === 'on') { snapped = true; snap.items()[0].onSelect(); }

      // Along the inner faces, the first corner again closes it: a board on each wall, two on the one with the door.
      await use('trim', '[data-model-tools-build="trim.kind"]');
      const room = [[0.1, 0.1], [3.9, 0.1], [3.9, 5.9], [0.1, 5.9]];
      await clicks(room.concat([room[0]]));
      const boards = await waitFor(() => steps(), 20000, 'the boards in Ändringar');
      await use('fitout', '[data-model-tools-build="fitout.what"]');
      await clicks([[4.1, 0.1], [7.9, 0.1]]);
      const kitchen = await waitFor(() => (steps() > boards ? steps() : 0), 20000, 'the kitchen in Ändringar');
      set('[data-model-tools-build="fitout.what"]', 'toilet');
      await clicks([[1, 0.1], [1, 1]]);
      await waitFor(() => steps() > kitchen, 20000, 'the toilet in Ändringar');
      q('[data-model-tools-group="build"]').items().find((x) => x.id === 'fitout').onSelect();
      await approve();

      const text = new TextDecoder().decode((await model.original(id)).bytes); const count = (re) => (text.match(re) || []).length;
      assert.deepEqual([count(/=\s*IFCCOVERING\(/g), count(/\.SKIRTINGBOARD\./g), count(/=\s*IFCSANITARYTERMINAL\(/g), count(/=\s*IFCELECTRICAPPLIANCE\(/g), count(/=\s*IFCELEMENTASSEMBLY\(/g)], [5, 5, 2, 3, 1]);
      const rows = await model.rowsOf(id, "select id from data where typ = 'IfcCovering'");
      await waitFor(() => view() && rows.every((r) => view().meshes.byElement.has(Number(r.id))), 60000, 'the boards drawn');
      const byDoor = rows.map((r) => view().boundsIfc([Number(r.id)])).filter((b) => b.min[0] > 3.8).map((b) => [b.min[1], b.max[1]].map((v) => Math.round(v * 100) / 100)).sort((a, b) => a[0] - b[0]);
      assert.deepEqual(byDoor, [[0.1, 2], [2.9, 5.9]], 'the door left free');
      const r = await D.require('analysis/furniture-checks').run(id);
      assert.deepEqual([r.fittings, r.checks.filter((c) => c.count).map((c) => c.id)], [5, []], 'free space before each: ' + JSON.stringify(r.checks.map((c) => c.examples)));
    } finally {
      const off = q('[data-model-tools-snapping="off"]');
      if (off && snapped) off.items()[0].onSelect();
      root.remove(); D.require('viz/model-draw').clearCache();
      for (const x of made) await datasets.remove(x).catch(() => {});
    }
    return 'ok';
  }, 900000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A site modelled through the interface from start to end (P-127), with the real core (?python=1): a house on the map in Bearbeta's 3D
 * view gets its roof from the pointer and its terrain from the heights (stubbed), previewed and approved in Ändringar; then the ground
 * is cut under it, a neighbour is drawn and the house is copied turned and mirrored, in a second change set on the approved model. The
 * file is read afterwards: the buildings, where the copies stand, and the ground at the cut. Nothing goes to the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (a, b, d) => Math.abs(a - b) <= d;
  const E0 = 674000; const N0 = 6580000;
  /** The ground in the project's coordinates: a slope to the north-east, a little under the storey at the house. */
  const ground = (x, y) => -0.4 + 0.02 * x + 0.05 * y;

  test('site rebuild with Python: roof, terrain, a cut, a neighbour and two copies of the house made with the pointer in the 3D view and approved in two change sets', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['ai', 'kontrollera', 'api']);
    const datasets = D.require('data/datasets'); const model = D.require('data/model'); const geo = D.require('data/geo');
    const wt = D.require('ai/write-tools'); const heights = D.require('api/heights'); const step = D.require('data/ifc-step');
    const realGrid = heights.grid; const made = []; const boxes = []; let snapped = false;
    // The terrain model stubbed over the box asked for, a metre a cell, 10 m above the sea at the project's zero.
    heights.grid = async (box, options) => {
      boxes.push(box);
      const c = [[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]]].map((p) => geo.wgs84ToSweref(p[0], p[1]));
      const cell = options.cell; const x0 = Math.floor(Math.min(...c.map((p) => p[0]))); const y1 = Math.ceil(Math.max(...c.map((p) => p[1])));
      const nx = Math.ceil((Math.max(...c.map((p) => p[0])) - x0) / cell); const ny = Math.ceil((y1 - Math.min(...c.map((p) => p[1]))) / cell);
      const z = new Float32Array(nx * ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) z[j * nx + i] = 10 + ground(x0 + (i + 0.5) * cell - E0, y1 - (j + 0.5) * cell - N0);
      return { z, nx, ny, x0, y1, cell, tiles: 1 };
    };
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const { q, waitFor, press, set, view, steps, use, clicks, approve } = D.require('tests/pointer').hands(root, assert);
    const bytesOf = async (id) => (await model.original(id)).bytes;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const id = (await D.require('data/ifc-new').create({ name: 'Tomtprovet', schema: 'IFC4', project: 'Tomtprovet', site: 'Tomten', building: 'Huset', storey: 'Plan 1' })).dataset.id;
      made.push(id);
      const cs = wt.create(id); const corners = [[0, 0], [8, 0], [8, 6], [0, 6]]; const [longitude, latitude] = geo.swerefToWgs84(E0, N0, 3006);
      const base = [['set_site', { latitude, longitude, crs: 'EPSG:3006', eastings: E0, northings: N0, elevation: 10, rotation: 0 }],
        ...corners.map((p, i) => ['create_wall', { storey: 'Plan 1', start: p, end: corners[(i + 1) % 4], height: 2.7, name: 'Vägg ' + (i + 1) }]), ['create_slab', { storey: 'Plan 1', outline: corners }]];
      for (const [name, args] of /** @type {any[]} */ (base)) { const r = wt.call(cs, name, args); assert.ok(r.ok, name + ': ' + JSON.stringify(r).slice(0, 300)); }
      await D.require('data/recipes').apply(id, 'ifc_changeset', { changes: JSON.stringify(wt.toWheel(cs)), changeset_id: cs.id });
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the model in the store');
      shell.store.set({ selectedId: id }); shell.activate('rita');
      await waitFor(view, 60000, 'the 3D view');
      await waitFor(() => q('[data-model-tools-group="build"]'), 20000, 'Bygg');
      view().setProjection('orthographic'); view().standardView('top');
      const snap = q('[data-model-tools-snapping]');
      if (snap.getAttribute('data-model-tools-snapping') === 'on') { snapped = true; snap.items()[0].onSelect(); }
      assert.equal(q('[data-model-tools-snapping]').getAttribute('data-model-tools-snapping'), 'off', 'the points as they are pressed');

      // The roof on the walls, and the terrain over them with 20 m round about.
      await use('roof', '[data-model-tools-hint]');
      await clicks(corners.concat([corners[0]]));
      await waitFor(() => steps() === 1, 20000, 'the roof in Ändringar');
      await use('terrain', '[data-model-tools-terrain-fetch]');
      set('[data-model-tools-terrain-margin]', '20');
      press(q('[data-model-tools-terrain-fetch]'));
      await waitFor(() => steps() === 2, 20000, 'the terrain in Ändringar');
      q('[data-model-tools-group="build"]').items().find((x) => x.id === 'terrain').onSelect();
      await waitFor(() => !view() || !view().tool(), 5000, 'the tool let go');
      await approve();
      const first = step.terrains(await bytesOf(id)); const land = (await first).terrains;
      assert.equal(land.length, 1, 'one terrain in the file');
      await waitFor(() => view() && view().meshes.byElement.has(land[0].id), 60000, 'the terrain drawn');

      // The terrain approved with no tool at work is known to the tools, and is no building: a new fetch asks for the same area.
      await use('terrain', '[data-model-tools-terrain-fetch]');
      press(q('[data-model-tools-terrain-fetch]'));
      await waitFor(() => steps() === 1 && boxes.length === 2, 20000, 'a second terrain');
      const size = (b) => { const a = geo.wgs84ToSweref(b[0], b[1]); const c = geo.wgs84ToSweref(b[2], b[3]); return [c[0] - a[0], c[1] - a[1]]; };
      assert.ok(size(boxes[1]).every((v, i) => near(v, size(boxes[0])[i], 2)), 'about the buildings, not about the ground: ' + JSON.stringify(boxes.map(size)));
      press(q('[data-model-tools-undo]'));
      await waitFor(() => steps() === 0, 5000, 'undone');

      await use('cutterrain', '[data-model-tools-cut-shape]');
      await waitFor(() => q('[data-model-tools-cut-terrain]') && q('[data-model-tools-cut-terrain]').value === String(land[0].id), 10000, 'the approved terrain to cut');
      set('[data-model-tools-cut-level]', '-0,3');
      set('[data-model-tools-cut-shape]', 'slope');
      const cut = [[-1, -1], [9, -1], [9, 7], [-1, 7]];
      await clicks(cut.concat([cut[0]]));
      await waitFor(() => steps() === 1, 10000, 'the cut');
      await use('existing', '[data-model-tools-existing-name]');
      set('[data-model-tools-existing-name]', 'Grannhuset', 'input');
      set('[data-model-tools-existing-top]', '5');
      set('[data-model-tools-existing-roof]', 'gable');
      await waitFor(() => q('[data-model-tools-existing-eaves]'), 5000, 'the eaves');
      set('[data-model-tools-existing-eaves]', '3');
      await clicks([[-14, -14], [-8, -14], [-8, -10], [-14, -10], [-14, -14]]);
      await waitFor(() => steps() === 2, 10000, 'the neighbour');
      await use('copybuilding', '[data-model-tools-copy-name]');
      assert.equal(q('[data-model-tools-copy-from]').value, 'Huset', 'the house is the one to copy');
      set('[data-model-tools-copy-elevation]', '1');
      set('[data-model-tools-copy-rotation]', '90');
      set('[data-model-tools-copy-name]', 'Huset 2', 'input');
      await clicks([[20, 2]]);
      await waitFor(() => steps() === 3, 10000, 'the turned copy');
      set('[data-model-tools-copy-rotation]', '0');
      const mirror = q('[data-model-tools-copy-mirror]'); mirror.checked = true; mirror.dispatchEvent(new Event('change'));
      set('[data-model-tools-copy-name]', 'Huset 3', 'input');
      await clicks([[20, -14]]);
      await waitFor(() => steps() === 4, 10000, 'the mirrored copy');
      await approve();

      // The file: four buildings, three roofs, one terrain laid flat under the house and as it was far from it.
      const bytes = await bytesOf(id); const text = new TextDecoder().decode(bytes);
      const names = Array.from(text.matchAll(/=\s*IFCBUILDING\('[^']*',[^,]*,'([^']*)'/g), (m) => m[1]).sort();
      assert.deepEqual(names, ['Grannhuset', 'Huset', 'Huset 2', 'Huset 3']);
      assert.equal((text.match(/=\s*IFCROOF\(/g) || []).length, 3, 'a roof on the house and on each copy');
      const after = (await step.terrains(bytes)).terrains;
      assert.equal(after.length, 1, 'the same terrain, cut');
      const pts = []; for (let i = 0; i < after[0].points.length; i += 3) pts.push(Array.from(after[0].points.slice(i, i + 3)));
      const under = pts.filter((p) => p[0] > -0.8 && p[0] < 8.8 && p[1] > -0.8 && p[1] < 6.8); const far = pts.filter((p) => p[1] > 18);
      assert.ok(under.every((p) => near(p[2], -0.3, 0.002)) && pts.some((p) => near(p[2], -0.3, 0.002)), 'flat under the house: ' + JSON.stringify(under.slice(0, 4)));
      assert.ok(far.length > 20 && far.every((p) => near(p[2], ground(p[0], p[1]), 0.03)), 'untouched far away: ' + JSON.stringify(far.slice(0, 3)));

      // Drawn where they were put: each house's walls, slab and roof as one box.
      const rows = await model.rowsOf(id, "select id, typ from data where typ in ('IfcWall', 'IfcSlab')");
      await waitFor(() => view() && rows.every((r) => view().meshes.byElement.has(Number(r.id))), 60000, 'the copies drawn');
      const at = [[], [], []];
      for (const r of rows) { const b = view().boundsIfc([Number(r.id)]); const x = (b.min[0] + b.max[0]) / 2; const y = (b.min[1] + b.max[1]) / 2; at[x < 10 ? 0 : y > -5 ? 1 : 2].push(b); }
      const boxOf = (list) => [0, 1, 2].map((i) => Math.min(...list.map((b) => b.min[i]))).concat([0, 1, 2].map((i) => Math.max(...list.map((b) => b.max[i]))));
      assert.deepEqual(at.map((l) => l.length), [7, 7, 7], 'four walls, a slab and two roof slopes in each');
      const want = [[-0.4, -0.4, -0.25, 8.4, 6.4, 4.72], [13.6, 1.6, 0.75, 20.4, 10.4, 5.72], [11.6, -14.4, 0.75, 20.4, -7.6, 5.72]];
      at.forEach((l, k) => { const b = boxOf(l); assert.ok(b.every((v, i) => near(v, want[k][i], 0.2)), `house ${k + 1} at ${b.map((v) => v.toFixed(2)).join(' ')}`); });
    } finally {
      const off = q('[data-model-tools-snapping="off"]');
      if (off && snapped) off.items()[0].onSelect();
      heights.grid = realGrid; root.remove(); D.require('viz/model-draw').clearCache();
      for (const x of made) await datasets.remove(x).catch(() => {});
    }
    return 'ok';
  }, 900000);
})();

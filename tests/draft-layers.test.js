// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The layers of the file under another surface, sketched before the preview (P-2292, viz/draft-layers): as thick as the file's own where the step says nothing, in the place of the
 * file's body, by a STEP id or a GlobalId, and in the 3D view of a junction that the core has written.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const datasets = D.require('data/datasets');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(/** @type {() => any} */ fn, ms = 20000, label = 'condition') { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  const heights = (/** @type {number[]} */ body) => { const z = body.filter((_v, i) => i % 3 === 2); return [Math.min(...z), Math.max(...z)].map((v) => Math.round(v * 1000) / 1000); };

  test('draft layers: a layer of the file is drawn under its new surface, as thick as it is where the step says nothing, and one that cannot be known is left to the preview', async (assert) => {
    await D.ensure(['bearbeta'], () => null); const { layersOf, thicknessOf } = D.require('viz/draft-layers');
    // Two layers in the view's metres, y up: 0.2 m deep with corners parted by rounding, and one whose underside goes out a metre on every side.
    const box = (/** @type {number} */ out) => [[0, 5, 0], [4, 5, 0], [4, 5, -2], [0, 5, -2], [-out, 4.8, out], [4 + out, 4.80001, out], [4 + out, 4.8, -2 - out], [-out, 4.8, -2 - out]].flat(); const faces = [0, 1, 2, 0, 2, 3, 6, 5, 4, 7, 6, 4];
    const meshes = { batches: [{ index: faces.concat(faces.map((i) => i + 8)), positions: box(0).concat(box(1)) }], byElement: new Map([[7, [0, 0, 12]], [8, [0, 12, 12]]]) };
    assert.ok(Math.abs(thicknessOf(meshes, 7) - 0.2) < 1e-4); assert.equal(thicknessOf(meshes, 8), null); assert.equal(thicknessOf(meshes, 9), null);
    meshes.batches[0].positions.fill(0); assert.ok(Math.abs(thicknessOf(meshes, 7) - 0.2) < 1e-4, 'known also when the body has been put away');
    const at = (/** @type {number} */ z) => ({ points: [[0, 0, z], [4, 0, z], [4, 2, z], [0, 2, z]], triangles: [[0, 1, 2], [0, 2, 3]] }); const step = (/** @type {any} */ id, /** @type {number} */ z, more = {}) => Object.assign({ tool: 'edit_surface_layer', id, surface: at(z) }, more);
    const kit = { idOf: (/** @type {any} */ k) => (k === 'layer' ? 7 : k === 7 || k === 8 ? k : null), thicknessOf: (/** @type {number} */ id) => thicknessOf(meshes, id) }; const of = (/** @type {any[]} */ ...ops) => layersOf(ops, kit);
    const moved = of(step('layer', 6)); assert.equal(moved.body.length, 9 * 12); assert.deepEqual(heights(moved.body), [5.8, 6]); assert.deepEqual([...moved.away.keys()], [7]); const p = moved.away.get(7).at(); assert.ok(p[2] > 5.8 && p[2] < 6 && p[0] > 0 && p[0] < 4 && p[1] > 0 && p[1] < 2, 'put away inside the new one');
    assert.deepEqual([heights(of(step(7, 6, { thickness: 0.5 })).body), heights(of(step(7, 6, { thickness: 0.5 }), step('layer', 7)).body), heights(of(step(8, 6, { underside: at(5.3).points })).body)], [[5.5, 6], [6.5, 7], [5.3, 6]], 'the last step counts, with the thickness an earlier one gave');
    for (const ops of [[step(8, 6)], [step('new-1', 6)], [step(7, 6), { tool: 'delete_elements', ids: [7] }], [step(7, 6), { tool: 'transform_elements', ids: ['layer'], dx: 1, dy: 0, dz: 0 }]]) assert.deepEqual([layersOf(ops, kit).body.length, layersOf(ops, kit).away.size], [0, 0], JSON.stringify(ops[ops.length - 1]));
    return 'ok';
  }, 60000);

  test('draft layers: in the 3D view of a junction a course named by its GlobalId and a kerb by its STEP id are sketched before the preview, and the file\'s own bodies come back', async (assert) => {
    await D.ensure(['bearbeta', 'ai'], () => null); const text = await D.require('tests/fixtures/junction-fixture').text(1); const ds = await D.require('io/import').run(new File([text], 'korsning.ifc'), { format: 'model' }, null, 'Korsningen');
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; const host = document.createElement('div'); host.style.cssText = 'position:absolute; left:-10000px; width:1000px; height:800px;'; const [center, right] = [document.createElement('div'), document.createElement('div')]; center.style.height = '700px'; host.append(center, right); document.body.append(root, host); let view = /** @type {any} */ (null);
    try {
      const step = D.require('data/ifc-step'); const bytes = async () => new TextEncoder().encode(text); const key = 'draft-layers:' + text.length; const { alignments } = await step.details('alignments', key, bytes); const things = await step.details('followers', key, bytes, alignments[0].id); const { layers } = await step.details('crossing', key, bytes, things.junctions[0].id);
      const [course, kerb] = [layers.filter((/** @type {any} */ x) => x.cls === 'IfcCourse').pop(), layers.find((/** @type {any} */ x) => x.cls === 'IfcKerb')]; const idOf = (/** @type {any} */ x) => Number(/** @type {any} */ (new RegExp(`^#(\\d+)\\s*=\\s*IFC\\w+\\('${x.guid.replace(/\$/g, '\\$')}'`, 'm').exec(text))[1]);
      const raised = (/** @type {any} */ x) => ({ points: x.points.map((/** @type {number[]} */ p) => [p[0], p[1], p[2] + 1]), triangles: x.triangles }); const wt = D.require('ai/write-tools'); const cs = wt.create(ds.id);
      for (const id of [course.guid, idOf(kerb)]) { const surface = raised(id === course.guid ? course : kerb); /* The course's sides slope, so the core asks for an underside. */ const out = wt.call(cs, 'edit_surface_layer', { id, surface, thickness: null, underside: id === course.guid ? surface.points.map((/** @type {number[]} */ p) => [p[0], p[1], p[2] - 0.4]) : null, length: null }); assert.ok(out.ok, String(out.error)); }
      const drafts = D.require('data/model-drafts'); drafts.keeper(ds.id).keep(cs, 'change'); await drafts.open(ds.id); history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 5000, 'the dataset'); view = D.require('ui/bearbeta/model-view').create(shell.ctx, { onTable() {} }); await view.render(shell.store.get().datasets.find((/** @type {any} */ d) => d.id === ds.id), { center, right });
      const size = (/** @type {number} */ id) => { const s = view.handle.meshes.stats.get(id); return Math.max(...[0, 1, 2].map((k) => s.max[k] - s.min[k])); }; const ids = [idOf(course), idOf(kerb)];
      await waitFor(() => view.handle && center.querySelector('canvas[data-model-draft]') && ids.every((id) => size(id) < 1e-3), 30000, 'the file\'s own bodies put away');
      const draft = D.require('viz/draft-layers'); const deep = ids.map((id) => draft.thicknessOf(view.handle.meshes, id)); assert.ok(deep[0] === null && Math.abs(Number(deep[1]) - 0.3) < 0.002, 'the kerb as thick as the file has it, the course with sloping sides unknown: ' + deep.join());
      view.handle.setDraft(null); assert.ok(ids.every((id) => size(id) > 1), 'back again without the steps');
    } finally { if (view) view.destroy(); host.remove(); root.remove(); await datasets.remove(ds.id).catch(() => null); }
    return 'ok';
  }, 120000);
})();

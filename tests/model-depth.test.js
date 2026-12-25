// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of how fine the 3D view tells depths (viz/model-draw sharpen): two layers 4 mm apart a hundred metres away come out as two,
 * in the picture and to a click, in both projections; the near plane goes back when something is close, also what is drawn beside the
 * model, and the view kept has the one asked for. Made-up boxes (tests/fixtures/boxes).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { withBoxes, pixels } = D.require('tests/fixtures/boxes');
  // A slab with a layer of 4 mm over it: seen from above, the upper one alone.
  const LAYERS = [{ id: 1, min: [0, 0, 0], max: [20, 1, 20] }, { id: 2, min: [0, 1, 0], max: [20, 1.004, 20], color: [0.1, 0.8, 0.1, 1] }];
  const camera = (from, towards) => ({ perspective_camera: { camera_view_point: { x: from[0], y: from[1], z: from[2] }, camera_direction: { x: towards[0], y: towards[1], z: towards[2] }, field_of_view: 45 } });
  const FAR = camera([10, -90, 61], [0, 0.8, -0.6]);

  test('model depth: two layers 4 mm apart are two a hundred metres away, in the picture and to a click', async (assert) => {
    await withBoxes(LAYERS, (hd) => {
      let near = 0; const stop = hd.onView((c) => { near = c.near; });
      try {
        const upper = (what) => {
          const p = pixels(hd); const wrong = [];
          for (let y = 0.46; y <= 0.54; y += 0.01) for (let x = 0.44; x <= 0.56; x += 0.01) { const c = p.at(x, y); if (!(c[1] > c[0] + 30)) wrong.push([x.toFixed(2), y.toFixed(2), c.join(',')].join(' ')); }
          assert.deepEqual(wrong.slice(0, 5), [], `${what}: ${wrong.length} points of the lower layer through the upper`);
          assert.deepEqual([[300, 200], [280, 190], [320, 210]].map(([x, y]) => hd.pickAt(x, y)), [2, 2, 2], what + ': the upper one clicked');
        };
        assert.ok(hd.setViewpoint(FAR)); upper('perspective');
        assert.ok(near > 40, 'drawn from near the model: ' + near);
        const kept = hd.view(); assert.ok(kept.near < 0.5, 'the view kept has the near plane asked for: ' + kept.near);
        hd.setProjection('orthographic'); upper('orthographic');
        hd.setProjection('perspective');

        // Right over the layer: nothing is cut away.
        assert.ok(hd.setViewpoint(camera([10, -10.4, 1.304], [0, 0.8, -0.6])));
        const p = pixels(hd); assert.ok([[0.5, 0.95], [0.02, 0.98], [0.98, 0.98], [0.5, 0.5]].every(([x, y]) => { const c = p.at(x, y); return c[1] > c[0] + 30; }), 'whole at 30 cm');
        assert.ok(near < 0.3, 'the near plane before it: ' + near); assert.equal(hd.pickAt(300, 390), 2);
        // Within an element: no further out than what was asked for.
        assert.ok(hd.setViewpoint(camera([10, -10, 0.5], [0, 1, 0]))); hd.redraw(); assert.ok(near <= 0.1, 'inside: ' + near);
      } finally { stop(); }
    });
    return 'ok';
  });

  test('model depth: what is drawn beside the model is not cut, nor a walk\'s first step', async (assert) => {
    await withBoxes(LAYERS, (hd) => {
      let near = 0; const stop = hd.onView((c) => { near = c.near; });
      try {
        hd.setViewpoint(FAR); hd.redraw(); const free = near;
        // A building of the map five metres before the camera, then a grid line as near.
        hd.setSite({ volumes: [{ rings: [[[5, -86], [15, -86], [15, -84], [5, -84], [5, -86]]], bottom: 50, top: 58 }] }); hd.redraw();
        assert.ok(near > 1 && near < 5, 'the neighbour in front: ' + near);
        hd.setSite(null); hd.redraw(); assert.ok(Math.abs(near - free) < free * 0.01, 'and gone: ' + near);
        hd.setGrids([{ tag: 'A', pts: [[9, -87, 59], [11, -87, 59]] }]); hd.redraw();
        assert.ok(near < 4, 'the grid in front: ' + near); assert.equal(hd.gridTagsShown(), 2, 'both its tags drawn');
        hd.setGrids([]); hd.setNavigation('walk'); hd.redraw(); assert.ok(near <= 2.61, 'walking: ' + near); assert.ok(hd.view().near <= 0.05 + 1e-9);
        hd.setNavigation('orbit');
      } finally { stop(); }
    });
    return 'ok';
  });
})();

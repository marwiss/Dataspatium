// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the midpoints and crossings to snap to (P-418): what is in view, again after the view has moved and after a shape has
 * changed, in slices, and let go when the Snap leaves the map. A map without layers and network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = () => D.ensure(['bearbeta'], () => D.require('ui/bearbeta/snap-points'));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, label) { const t0 = performance.now(); for (;;) { if (fn()) return; if (performance.now() - t0 > 10000) throw new Error('timeout waiting for ' + label); await wait(20); } }

  test('snap points: midpoints and crossings follow the view and the shapes, in slices, and stop with the Snap', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const snapPoints = await load(); const ol = await D.require('viz/ol').ensure();
    const el = document.createElement('div'); el.style.cssText = 'position:absolute; left:-10000px; top:0; width:400px; height:400px;'; document.body.appendChild(el);
    const line = (...c) => new ol.Feature(new ol.geom.LineString(c));
    // Two lines that cross in view, and two far to the east.
    const far = line([5000, 0], [5100, 0]);
    const source = new ol.source.Vector({ features: [line([0, 0], [100, 0]), line([20, -30], [20, 50]), far, line([5030, -40], [5030, 60])] });
    const map = new ol.Map({ target: el, controls: [], layers: [], view: new ol.View({ center: [50, 0], resolution: 1 }) });
    try {
      map.renderSync(); await wait(50);
      const snaps = ['midpoints', 'crossings'].map((kind) => snapPoints.create(ol, map, [source], 10, kind));
      for (const s of snaps) map.addInteraction(s);
      const at = (k) => snaps[k].get('points').getFeatures().map((f) => f.getGeometry().getCoordinates().join(' ')).sort();
      await waitFor(() => at(0).length === 2 && at(1).length === 1, 'the points of the first view');
      assert.deepEqual([at(0), at(1)], [['20 10', '50 0'], ['20 0']]);
      // The pan that left new edges without points.
      const pan = async (x) => { map.getView().setCenter([x, 0]); map.renderSync(); };
      await pan(5050);
      await waitFor(() => at(0).includes('5050 0') && at(1).includes('5030 0'), 'the points after the pan');
      assert.deepEqual([at(0), at(1)], [['5030 10', '5050 0'], ['5030 0']], 'those out of view are gone');
      // OpenLayers' Snap has them too.
      const near = snaps[0].snapTo(map.getPixelFromCoordinate([5053, 2]), [5053, 2], map);
      assert.ok(near && near.vertex.join(' ') === '5050 0', JSON.stringify(near && near.vertex));
      // A shape changed: its midpoint moves at the next move of the map.
      far.getGeometry().setCoordinates([[5000, 0], [5080, 0]]);
      await pan(5051);
      await waitFor(() => at(0).includes('5040 0') && !at(0).includes('5050 0'), 'the changed edge');
      // Many edges: no more points than the most.
      const many = []; for (let i = 0; i < 12000; i++) many.push(line([4900 + (i % 150) * 2, -150 + Math.floor(i / 150) * 3], [4901 + (i % 150) * 2, -149 + Math.floor(i / 150) * 3]));
      source.addFeatures(many);
      await pan(5050);
      await waitFor(() => at(0).length === snapPoints.MOST, 'the points of many edges');
      await wait(200);
      assert.equal(at(0).length, snapPoints.MOST, 'and no more');
      // The tool let go: the next move collects nothing.
      for (const s of snaps) map.removeInteraction(s);
      await pan(50); await wait(300);
      assert.ok(!at(1).includes('20 0'), 'nothing collected for a tool that is gone');
    } finally { map.setTarget(undefined); el.remove(); }
    return 'ok';
  }, 30000);

  test('snap points: the collectors pause in long work, and leave points outside the view out', async (assert) => {
    const snapPoints = await load();
    const ol = { extent: { containsCoordinate: (e, p) => p[0] >= e[0] && p[0] <= e[2] && p[1] >= e[1] && p[1] <= e[3] } };
    const feature = (type, c) => ({ getGeometry: () => ({ getType: () => type, getCoordinates: () => c }) });
    const from = (...list) => [{ getFeaturesInExtent: () => list }];
    const long = Array.from({ length: 4001 }, (_v, i) => [i, 0]);
    const got = Array.from(snapPoints.midpoints(ol, from(feature('LineString', long)), [0, -1, 10, 1]));
    assert.deepEqual([got.filter(Boolean).length, got.filter((x) => !x).length], [10, 8], 'ten in view, a pause every 500 edges');
    const square = [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]];
    const cross = Array.from(snapPoints.crossings(ol, from(feature('Polygon', square), feature('MultiPolygon', [[square[0].map(([x, y]) => [x + 5, y + 5])]])), [-1, -1, 20, 20])).filter(Boolean);
    assert.deepEqual(Array.from(new Set(cross.map(String))).sort(), ['10,5', '5,10'], 'two squares over each other');
    return 'ok';
  });
})();

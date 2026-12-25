// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a DXF underlay placed by its coordinate system (P-655; data/underlay-place, ui/bearbeta/plan-underlays): in the model's
 * own system, in another one, with a turned model and swapped axes, and what is said when the systems do not tell. Constructed files.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const created = [];
  const near = (a, b, eps) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= eps;
  const E0 = 674000; const N0 = 6580000;
  const drawing = (...points) => ['0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', 'A', '10', points[0], '20', points[1], '11', points[2], '21', points[3], '0', 'ENDSEC', '0', 'EOF'].join('\n') + '\n';
  const run = async (content, name, place) => {
    const m = await D.require('io/import').run(new File([content], name + '.dxf', { type: 'application/octet-stream' }), { format: 'model', place }, null, name);
    created.push(m.id); return m;
  };
  /** The house of the fixture on the map, its X axis turned `degrees` from grid east. */
  const house = async (name, crs, degrees) => {
    const a = degrees * Math.PI / 180;
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }).replace('ENDSEC;\nEND-ISO-10303-21;', crs ? `#990001=IFCPROJECTEDCRS('${crs}',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,${E0}.,${N0}.,0.,${Math.cos(a).toFixed(12)},${Math.sin(a).toFixed(12)},1.);\nENDSEC;\nEND-ISO-10303-21;` : 'ENDSEC;\nEND-ISO-10303-21;');
    const m = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name);
    created.push(m.id); return m;
  };

  test('underlay place: a drawing lies where the two systems say, turned with the model, from another system and with x to the north', async (assert) => {
    await D.ensure(['bearbeta'], () => null);
    const place = D.require('data/underlay-place'); const u = D.require('data/underlays'); const geo = D.require('data/geo'); const georef = D.require('data/georef');
    const at = { crs: 'EPSG:3006', eastings: E0, northings: N0, rotation: 30 };
    // A storey whose own origin is 1 m to the right of the model's.
    const toPlan = (p) => [p[0] - 1, p[1]];
    const want = (e, n) => { const p = georef.fromMap(at, e, n); return [p[0] - 1, p[1]]; };
    const mm = u.normalize({ dataset: 'x', kind: 'dxf', units: 'mm' });
    const src = { bounds: [(E0 + 5) * 1000, (N0 + 5) * 1000, (E0 + 25) * 1000, (N0 + 15) * 1000] };
    const own = place.placement(mm, src, 'EPSG:3006', at, toPlan);
    assert.equal(own.scale, 1); assert.ok(Math.abs(own.rotation + 30) < 1e-6, 'turned back: ' + own.rotation);
    const to = u.transformOf(Object.assign({}, mm, own)).to;
    for (const [e, n] of [[E0 + 5, N0 + 5], [E0 + 25, N0 + 15]]) assert.ok(near(to([e * 1000, n * 1000]), want(e, n), 0.002), 'in the same system: ' + to([e * 1000, n * 1000]));
    // The same place in SWEREF 99 18 00, x to the north, in metres.
    const zone = (e, n) => { const w = geo.toWgs84({ type: 'Point', coordinates: [e, n] }, 'EPSG:3006').coordinates; return geo.fromWgs84(w[0], w[1], 3011); };
    const a = zone(E0 + 5, N0 + 5); const b = zone(E0 + 25, N0 + 15);
    const swapped = u.normalize({ dataset: 'x', kind: 'dxf', units: 'm', swapped: true });
    const other = place.placement(swapped, { bounds: [a[1], a[0], b[1], b[0]] }, 'EPSG:3011', at, toPlan);
    const from = u.transformOf(Object.assign({}, swapped, other)).to;
    assert.ok(near(from([a[1], a[0]]), want(E0 + 5, N0 + 5), 0.005) && near(from([b[1], b[0]]), want(E0 + 25, N0 + 15), 0.005), 'from another system: ' + from([a[1], a[0]]) + ' for ' + want(E0 + 5, N0 + 5));
    assert.ok(other.scale !== 1 && Math.abs(other.scale - 1) < 0.002, 'with the scale between them: ' + other.scale);
    assert.equal(place.placement(mm, src, 'EPSG:99999', at, toPlan), null, 'a system the app does not know');
    assert.equal(place.crsOf({ model: { crs: 'EPSG:3009', place: { units: 'm', crs: '' } } }), '', 'what the person said goes before the file');
    assert.equal(place.crsOf({ model: { crs: 'EPSG:3009' } }), 'EPSG:3009');
    return 'ok';
  });

  test('underlay place: a drawing put under a storey of a model on the map lies there at once; without a place, or far away, it says why', async (assert) => {
    await D.ensure(['bearbeta', 'engines'], () => null);
    const placed = await house('Hus på kartan', 'EPSG:3006', 90); const plain = await house('Hus utan plats', '', 0);
    const near1 = await run(drawing(E0, N0, E0 + 10, N0), 'Nära', { units: 'm', crs: '3006', swapped: false });
    const away = await run(drawing(E0 + 90000, N0, E0 + 90010, N0), 'Långt bort', { units: 'm', crs: '3006', swapped: false });
    const all = await datasets.list(); const said = [];
    const t = D.require('ui/i18n').t;
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el);
    const line = document.createElement('div'); document.body.appendChild(line);
    const view = await D.require('viz/ol-storey').create(el, { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [{ id: 1, type: 'IfcWall', name: 'A', pts: [[0, 0], [4, 0]] }] });
    const under = (id) => D.require('ui/bearbeta/plan-underlays').create({ ui: { toast: { show: (text, o) => said.push([o.kind, text]) } } }, { view, datasetId: id, storey: 'Plan 1', el: line, datasets: () => all });
    try {
      const ctl = under(placed.id); await ctl.ready;
      const item = await ctl.add({ id: near1.id, kind: 'dxf' });
      // The model's X points north: 10 m to the east is 10 m along its -Y.
      const ends = [[E0, N0], [E0 + 10, N0]].map(D.require('data/underlays').transformOf(item).to);
      assert.ok(near(ends[0], [0, 0], 0.001) && near(ends[1], [0, -10], 0.001), 'where the map says: ' + JSON.stringify(ends));
      assert.deepEqual(said, [['ok', t('model.plan.underlays.map.done', { crs: 'EPSG:3006' })]]);
      // Moved by hand, and put back by the button in its placement.
      if (!ctl.state.open) line.querySelector('[data-plan-underlays-toggle]').querySelector('button').click();
      item.origin = [3, 3];
      const button = line.querySelector('[data-plan-underlay-map]'); assert.ok(button, 'the placement has the button');
      (button.querySelector('button') || button).click();
      for (let i = 0; i < 100 && item.origin[0] === 3; i++) await new Promise((r) => setTimeout(r, 40));
      assert.ok(near(D.require('data/underlays').transformOf(item).to([E0, N0]), [0, 0], 0.001), 'back: ' + item.origin);
      said.length = 1;
      const far = await ctl.add({ id: away.id, kind: 'dxf' });
      assert.equal(said[1][0], 'warn'); assert.ok(said[1][1].includes('90'), 'how far: ' + said[1][1]);
      assert.equal(far.rotation, 0, 'and it is laid as one without a system');
      ctl.destroy();
      const other = under(plain.id); await other.ready;
      await other.add({ id: near1.id, kind: 'dxf' });
      assert.deepEqual(said[2], ['warn', t('model.plan.underlays.map.none', { crs: 'EPSG:3006', km: '0' })]);
      other.destroy();
    } finally { view.destroy(); el.remove(); line.remove(); D.require('data/underlays').forget(); for (const id of created) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);
})();

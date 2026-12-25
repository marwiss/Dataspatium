// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Placera mot en länkad modell (P-16): data/model-align, one model's conversion from a point and a direction in another's
 * coordinates, checked through the federation's own matrix (data/federation mapMatrix), and the panel in Bearbeta
 * (ui/bearbeta/place-link), whose step set_site goes into the moved model's own Ändringar.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const align = () => D.ensure(['kontrollera'], () => D.require('data/model-align'));
  const same = (a, b, eps = 1e-3) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= eps);
  /** A terrain's place: turned as little as maps are, 12 m above the sea. */
  const GROUND = { crs: 'EPSG:3011', vertical: 'RH 2000', eastings: 154000, northings: 6579500, height: 12, rotation: 20, scale: 1, scaleZ: 1 };

  test('place against a linked model: two points give the conversion that puts the first exactly and turns to the second (P-16)', async (assert) => {
    const a = await align(); const fed = D.require('data/federation');
    // The building's corner (1, 2, 0) belongs at (50, 30, 3) in the terrain, and the wall from it runs 10 m at 60 degrees there.
    const at = [50, 30, 3]; const to = [50 + 10 * Math.cos(Math.PI / 3), 30 + 10 * Math.sin(Math.PI / 3), 3];
    const got = /** @type {any} */ (a.align(GROUND, { own: [1, 2, 0], other: at, own2: [11, 2, 0], other2: to }));
    assert.ok(Math.abs(got.turn - 60) < 1e-6 && Math.abs(got.apart) < 1e-9 && Math.abs(got.place.rotation - 80) < 1e-6, JSON.stringify(got));
    const place = Object.assign({ scale: 1, scaleZ: 1 }, got.place);
    // Seen from the building, and from the terrain: the points meet in both federations.
    const inHost = fed.mapMatrix(place, GROUND);
    assert.ok(same(a.fromLink(inHost, at), [1, 2, 0]) && same(a.fromLink(inHost, to), [11, 2, 0]), 'the terrain linked to the building');
    const inGround = fed.mapMatrix(GROUND, place);
    assert.ok(same(a.fromLink(inGround, [1, 2, 0]), at) && same(a.fromLink(inGround, [11, 2, 0]), to), 'the building linked to the terrain');
    assert.ok(same(a.toLink(inGround, a.fromLink(inGround, [7, -3, 2])), [7, -3, 2], 1e-9), 'there and back');
    assert.ok(same(a.toLink(null, [1, 2, 3]), [1, 2, 3]), 'origin to origin');
    // A second point 5 cm too far: said, and the first is still exact.
    const off = /** @type {any} */ (a.align(GROUND, { own: [1, 2, 0], other: at, own2: [11.05, 2, 0], other2: to }));
    assert.ok(Math.abs(off.apart + 0.05) < 1e-9 && off.place.eastings === got.place.eastings, JSON.stringify(off));
    // A point and an angle, and the height kept.
    const turned = /** @type {any} */ (a.align(GROUND, { own: [1, 2, 0], other: at, turn: 60, height: false, was: { height: 40 } }));
    assert.deepEqual([turned.place.eastings, turned.place.northings, turned.place.height, got.place.height], [got.place.eastings, got.place.northings, 40, 15]);
    // A model without a place whose IfcSite stands 12 m up itself: the site's height is reckoned out, and the latitude and longitude are the pointed corner's (G343).
    const onSite = /** @type {any} */ (a.align(GROUND, { own: [674000, 6580000, 12], other: at, turn: 0, height: false, was: null, siteHeight: 12 }));
    assert.equal(onSite.place.height, 0); assert.ok(same(onSite.at, D.require('data/georef').toMap(GROUND, at[0], at[1])), JSON.stringify(onSite.at));
    const house = a.stepOf(onSite.place, onSite.at); assert.ok(Math.abs(house.latitude - 59.33) < 0.1 && Math.abs(house.longitude - 18.07) < 0.1, house.latitude + ' ' + house.longitude);
    const step = a.stepOf(got.place);
    assert.deepEqual([step.crs, step.elevation, step.vertical_datum, step.eastings], ['EPSG:3011', 15, 'RH 2000', got.place.eastings]);
    assert.ok(Math.abs(step.latitude - 59.33) < 0.1 && Math.abs(step.longitude - 18.07) < 0.1, 'near Stockholm: ' + step.latitude + ' ' + step.longitude);
    const writeTools = await D.ensure(['ai'], () => D.require('ai/write-tools'));
    const cs = writeTools.create('x');
    // From E 0 N 0 the site's coordinates are the conversion's, and the step says so (G346).
    const say = (/** @type {any} */ x) => writeTools.describe(Object.assign({ tool: 'normalize_georeference', crs: 'EPSG:3006', height: 0, rotation: 0 }, x));
    assert.ok(say({ eastings: 0, northings: 0 }).endsWith(D.t('ai.change.normalize_georeference.site', { crs: 'EPSG:3006' })) && !/ E 0/.test(say({ eastings: 0, northings: 0 })) && /674/.test(say({ eastings: 674000, northings: 6580000 })));
    assert.ok(writeTools.call(cs, 'set_site', step).ok, 'a step the change set takes');
    assert.ok(writeTools.call(writeTools.create('x'), 'set_site', a.stepOf(Object.assign({}, got.place, { crs: 'EPSG:5850' }))).ok, 'also with a compound code');
    assert.deepEqual([a.refusal(null), a.refusal(Object.assign({}, GROUND, { crs: 'LOCAL' })), a.refusal(Object.assign({}, GROUND, { scale: 1000 }))], ['noplace', 'nocrs', 'scale']);
    assert.equal(/** @type {any} */ (a.align(GROUND, { own: [0, 0, 0], other: at, own2: [0.01, 0, 0], other2: to })).error, 'close');
    assert.equal(/** @type {any} */ (a.align(null, { own: [0, 0, 0], other: at })).error, 'noplace');
    const { pointOf } = D.require('ui/bearbeta/place-link');
    assert.deepEqual([pointOf('1,5  2 −3'), pointOf('1; 2'), pointOf('1'), pointOf('a b c')], [[1.5, 2, -3], [1, 2, 0], null, null]);
    return 'ok';
  }, 20000);

  test('place against a linked model in Bearbeta: the model without a place moves, points are clicked and written, the step stands in its Ändringar (P-16)', async (assert) => {
    const made = []; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:100vw; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const imports = D.require('io/import'); const text = (walls) => D.require('tests/fixtures/ifc').ifcText({ walls });
      const placed = text(2).replace(/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/, (m, id) => `#900005=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);\n#900003=IFCPROJECTEDCRS('EPSG:3011',$,$,$,$,$,#900005);\n#900004=IFCMAPCONVERSION(#${id},#900003,154000.,6579500.,12.,1.,0.,0.001);\n${m}`);
      const host = await imports.run(new File([text(3)], 'hus.ifc'), { format: 'model' }, null, 'Inpassat hus');
      made.push(host.id);
      const ground = await imports.run(new File([placed], 'mark.ifc'), { format: 'model' }, null, 'Placerad mark');
      made.push(ground.id);
      await D.ensure(['draw'], () => D.require('data/model-links').write(host.id, [ground.id]));
      await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'both in the store');
      shell.store.set({ selectedId: host.id, openModelGeoref: { datasetId: host.id } });
      await shell.activate('rita');
      const press = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();
      press(await waitFor(() => root.querySelector('[data-georef-align="1"]'), 60000, 'Placera mot varandra'));
      const panel = () => root.querySelector('.dm-right [data-place-link]');
      await waitFor(() => panel() && panel().querySelector('[data-place-link-moves]'), 60000, 'the panel');
      assert.equal(/** @type {any} */ (panel().querySelector('[data-place-link-moves]')).value, '0', 'the house has no place, so it moves');
      assert.ok(panel().querySelector('[data-place-link-add]').hasAttribute('disabled'), 'nothing to add yet');
      // Pointed out in 3D: the view is asked for the point, and a point on the wrong file is told.
      const view = await waitFor(() => { const c = root.querySelector('.dm-model-host'); return c && /** @type {any} */ (c)._dmModel; }, 10000, 'the 3D view');
      const real = view.snapIn3d; const SLOT = D.require('data/federation').SLOT;
      press(panel().querySelector('[data-place-link-pick="own"]'));
      const tool = view.tool();
      assert.ok(tool && tool.click, 'the panel takes the clicks');
      try {
        view.snapIn3d = () => ({ at: [9, 9, 9], kind: 'corner', id: SLOT + 5 });
        tool.click(1, 1);
        assert.ok(/Inpassat hus/.test(panel().querySelector('[data-place-link-said]').textContent) && !/** @type {any} */ (panel().querySelector('[data-place-link-point="own"]')).value, 'the point must be on the house');
        view.snapIn3d = () => ({ at: [1, 2, 0], kind: 'corner', id: 5 });
        tool.click(1, 1);
        assert.equal(panel().querySelector('[data-place-link-said]').getAttribute('data-place-link-said'), 'other', 'on to the same point on the ground');
        view.snapIn3d = () => ({ at: [50, 30, 3], kind: 'corner', id: SLOT + 5 });
        tool.click(1, 1);
      } finally { view.snapIn3d = real; }
      tool.key({ key: 'Escape' });
      assert.ok(view.tool() !== tool, 'Escape gives the clicks back');
      // The direction as an angle.
      const by = /** @type {any} */ (panel().querySelector('[data-place-link-by]'));
      by.value = 'angle'; by.dispatchEvent(new Event('change'));
      const turn = /** @type {any} */ (panel().querySelector('[data-place-link-turn]'));
      turn.value = '30'; turn.dispatchEvent(new Event('change'));
      const add = await waitFor(() => { const b = panel().querySelector('[data-place-link-add]'); return b && !b.hasAttribute('disabled') ? b : null; }, 5000, 'the result');
      assert.equal(panel().querySelector('[data-place-link-result]').getAttribute('data-place-link-result'), 'ok');
      assert.ok(panel().scrollWidth <= panel().clientWidth + 1, 'within the inspector\'s width');
      // Another mode and back: the panel is open with what was typed and pointed out (P-1193).
      await shell.activate('hantera'); await waitFor(() => !panel(), 5000, 'another mode'); await shell.activate('rita');
      const again = await waitFor(() => { const b = panel() && panel().querySelector('[data-place-link-add]'); return b && !b.hasAttribute('disabled') ? b : null; }, 60000, 'the panel with its points again');
      assert.ok(add !== again && /** @type {any} */ (panel().querySelector('[data-place-link-turn]')).value === '30' && /^1 /.test(/** @type {any} */ (panel().querySelector('[data-place-link-point="own"]')).value));
      press(again);
      const changes = () => root.querySelector('.dm-right [data-model-inspector-section="changes"]');
      await waitFor(() => changes() && /EPSG:3011/.test(changes().textContent), 20000, 'the step in Ändringar');
      await waitFor(() => !panel(), 5000, 'the panel closed');
      assert.ok(!root.querySelector('[data-model-file-changes="1"]'), 'nothing in the ground\'s file');
      await waitFor(() => root.querySelector('[data-georef-waiting="0"]'), 5000, 'Georeferering says it waits');
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await D.require('data/datasets').remove(id).catch(() => {});
    }
    return 'ok';
  }, 150000);
})();

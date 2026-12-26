// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the plan map's 3D view (viz/plan-3d, F148 a): the highest height a provision allows (above the ground, or over the
 * zero plane, which lies flat until there is a height model), the volumes of a plan with heights, the switch Karta / 3D keeping
 * the choice and the extent, a click on a volume choosing its area with the inspector showing it, fit and the view bar, the
 * layers shown, and the background map as the ground's picture through a stubbed tile factory. A guard: no Worker and no lookup
 * of a code. Own test data only; nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('dataspatium.theme', 'planBuildings');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const dsFiles = D.require('data/dataset-files');
  const plan = D.require('data/plan');
  const plan3d = D.require('viz/plan-3d');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const sq = (x, y, d) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
  const blank = (o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : c.name === 'underkant' || c.name === 'overkant' ? null : '') : o[c.name]));
  /** The plan's rows: its boundary, B and GATA, two volumes in B (12 and 20 metres), prickmark, and a height over the zero plane. */
  const ROWS = [
    { objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP 3D', geometri: sq(15.2, 59.27, 0.02) },
    { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'Kvartersmark', farg: 'gul', geometri: JSON.stringify({ type: 'Polygon', coordinates: [[[15.2, 59.27], [15.21, 59.27], [15.21, 59.29], [15.2, 59.29], [15.2, 59.27]]] }) },
    { objektid: 'g', objekttyp: 'anvandning', beteckning: 'GATA', formulering: 'Gata', anvandningsform: 'Allmän plats', geometri: JSON.stringify({ type: 'Polygon', coordinates: [[[15.21, 59.27], [15.22, 59.27], [15.22, 59.29], [15.21, 59.29], [15.21, 59.27]]] }) },
    { objektid: 'h1', objekttyp: 'egenskap', beteckning: 'h1', formulering: 'Högsta nockhöjd är 12 meter', kategori: 'Höjd på byggnadsverk', underkategori: 'Högsta höjd på byggnadsverk', varde: '12', vardetyp: 'max', enhet: 'meter', geometri: sq(15.202, 59.2715, 0.003) },
    { objektid: 'h2', objekttyp: 'egenskap', beteckning: 'h2', formulering: 'Högsta totalhöjd är 20 meter', kategori: 'Höjd på byggnadsverk', varde: '20', vardetyp: 'max', enhet: 'meter', geometri: sq(15.203, 59.282, 0.003) },
    { objektid: 'p', objekttyp: 'egenskap', formulering: 'Marken får inte förses med byggnad', kategori: 'Begränsning av markens bebyggande', geometri: sq(15.2005, 59.287, 0.002) },
    { objektid: 'z', objekttyp: 'egenskap', beteckning: 'h3', formulering: 'Högsta totalhöjd är +45,0 meter över nollplanet', kategori: 'Höjd på byggnadsverk', varde: '45', vardetyp: 'max', enhet: 'meter', geometri: sq(15.207, 59.276, 0.002) },
  ];
  const made = [];
  async function detailed(name) {
    const meta = await dsFiles.createDataset({ name, kind: 'plan', columns: plan.DP_COLUMNS, rows: ROWS.map(blank), meta: { plan: { slag: 'detaljplan', namn: name, crs: 'EPSG:3006' } } });
    made.push(meta.id);
    return datasets.get(meta.id);
  }
  function target() {
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute; left:-10000px; top:0; width:1000px; height:800px; display:flex;';
    const center = document.createElement('div'); center.style.cssText = 'width:680px; height:700px; display:flex; flex-direction:column;';
    const right = document.createElement('div'); right.style.cssText = 'width:320px;';
    host.append(center, right); document.body.appendChild(host);
    return { host, center, right };
  }
  async function withShell(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await fn(shell);
    } finally { root.remove(); }
  }
  async function planView(shell, ds, tileFactory) {
    const where = target();
    const view = D.require('ui/bearbeta/plan-view').create(shell.ctx, { onTable() {}, tileFactory: tileFactory || (() => ({})) });
    await view.render(ds, where);
    await waitFor(() => view.handle && where.center.querySelector('.dm-plan-view[data-plan-layers-drawn]'), 10000, 'the plan map');
    await view.handle.ready;
    return { view, where, close: () => { view.destroy(); where.host.remove(); } };
  }
  const rowOf = (view, id) => view.state.rows.find((r) => r.objektid === id);
  /** A drag on the canvas from one point to another, `during` called with the rectangle half drawn. */
  function dragAt(canvas, a, b, during) {
    const box = canvas.getBoundingClientRect();
    canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {};
    const ev = (type, p) => canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: box.left + p[0], clientY: box.top + p[1], pointerId: 1, button: 0 }));
    ev('pointerdown', a);
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    ev('pointermove', mid);
    if (during) during(mid);
    ev('pointermove', b);
    ev('pointerup', b);
  }
  /** A click without a drag on the 3D canvas at a point in CSS pixels from its top left. */
  function clickAt(canvas, p, shift) {
    const box = canvas.getBoundingClientRect();
    // A made-up pointer has no capture to take (OrbitControls asks for one).
    canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {};
    const opts = { bubbles: true, clientX: box.left + p[0], clientY: box.top + p[1], pointerId: 1, button: 0, shiftKey: !!shift };
    canvas.dispatchEvent(new PointerEvent('pointerdown', opts));
    canvas.dispatchEvent(new PointerEvent('pointerup', opts));
  }

  test('plan 3d: the highest height a provision allows, and the volumes of a plan with heights', async (assert) => {
    const h = (o) => plan3d.heightOf(Object.assign({ formulering: '', kategori: '', underkategori: '', varde: '', vardetyp: '', enhet: '', overkant: null }, o));
    assert.deepEqual(h({ formulering: 'Högsta nockhöjd är 12 meter', varde: '12', vardetyp: 'max', enhet: 'meter' }), { height: 12, absolute: null }, 'nockhöjd in metres');
    assert.deepEqual(h({ formulering: 'Högsta byggnadshöjd är 7,5 meter' }), { height: 7.5, absolute: null }, 'the value read from the wording');
    assert.deepEqual(h({ formulering: 'Högsta totalhöjd är +45,0 meter över nollplanet', varde: '45', enhet: 'meter' }), { height: null, absolute: 45 }, 'over the zero plane');
    assert.deepEqual(h({ formulering: 'Lägsta nockhöjd är 4 meter', varde: '4', enhet: 'meter' }), { height: null, absolute: null }, 'a lowest height is no limit upwards');
    assert.deepEqual(h({ formulering: 'Största takvinkel är 27 grader', varde: '27', enhet: 'grader' }), { height: null, absolute: null }, 'a roof angle');
    assert.deepEqual(h({ formulering: 'Markens höjd över nollplanet ska vara 3,5 meter', varde: '3.5', enhet: 'meter' }), { height: null, absolute: null }, 'the ground\'s own height');
    assert.deepEqual(h({ formulering: 'Största byggnadsarea är 200 m²', varde: '200', enhet: 'kvadratmeter' }), { height: null, absolute: null }, 'an area is no height');
    assert.deepEqual(h({ formulering: 'Högsta höjd', kategori: 'Höjd på byggnadsverk', overkant: 31.5 }), { height: null, absolute: 31.5 }, 'the top of a 3D provision');
    // The plan's volumes in the local grid: two with heights, the rest flat; the plan area is not drawn.
    const rows = ROWS.map((o) => Object.assign({}, o));
    const grid = plan3d.localGrid(plan3d.middleOf(rows));
    const vols = plan3d.volumesOf(rows, grid.toLocal);
    const by = (id) => vols.find((v) => v.row.objektid === id);
    assert.ok(!by('dp'), 'no volume for the plan area');
    assert.equal(by('h1').height, 12, 'h1 stands 12 m');
    assert.equal(by('h2').height, 20, 'h2 stands 20 m');
    assert.ok(by('b').height === null && by('g').height === null && by('p').height === null, 'the uses and prickmark lie flat');
    assert.ok(by('z').height === null && by('z').absolute === 45, 'a height over the zero plane lies flat, counted');
    assert.equal(by('h1').color, plan.fillOf(rows[1]), 'a property area in the colour of the use it lies in');
    assert.equal(by('g').color, plan.fillOf(rows[2]), 'GATA in its own colour');
    // Metres: the use B is about 0.01° wide at 59.28° N, some 570 m.
    const xs = by('b').rings[0].map((p) => p[0]);
    const w = Math.max(...xs) - Math.min(...xs);
    assert.ok(Math.abs(w - 569) < 6, 'B some 570 m wide in the local grid: ' + w);
    const back = grid.toLonLat(...grid.toLocal([15.21, 59.28]));
    assert.ok(Math.abs(back[0] - 15.21) < 1e-9 && Math.abs(back[1] - 59.28) < 1e-9, 'the grid goes back to degrees');
    return 'ok';
  });

  test('plan 3d: a Norwegian regulated height raises the use area its point or line lies in, over the ground or as a level', (assert) => {
    const noHeight = D.require('data/no-height');
    const at = (type, coordinates) => JSON.stringify({ type, coordinates });
    const height = (objektid, o, geometri) => { const r = noHeight.read(o); return { objektid, objekttyp: 'egenskap', kategori: 'RpRegulertHøyde', formulering: r.formulering, varde: String(r.value), enhet: 'm', overkant: r.overkant, egenskaper: JSON.stringify(r.facts), geometri }; };
    const use = (objektid, x) => ({ objektid, objekttyp: 'anvandning', beteckning: objektid, geometri: sq(x, 59.27, 0.002) });
    const over = (value, type) => ({ value, type, ground: 'ferdigPlanertTerreng' }); const level = (value, type) => ({ value, type, system: 'NN2000' });
    const rows = [use('a', 15.2), use('b', 15.21), use('c', 15.22), use('d', 15.23),
      height('a1', over(9, 'MH'), at('Point', [15.201, 59.271])), height('a2', over(6, 'GH'), at('Point', [15.2005, 59.2705])), height('a3', level(140, 'MH'), at('Point', [15.2015, 59.2715])),
      height('b1', level(102.5, 'GH'), at('LineString', [[15.2105, 59.271], [15.211, 59.271], [15.2115, 59.271]])),
      height('c1', level(98, 'TH'), at('Point', [15.221, 59.271])), height('c2', { value: 12, type: 'MH' }, at('Point', [15.221, 59.2715])), height('c3', { value: 11, type: 'GH', ground: 'gatenivå', system: 'NN2000' }, at('Point', [15.2215, 59.271])),
      height('out', over(30, 'MH'), at('Point', [15.24, 59.271]))].map((o) => Object.assign(Object.fromEntries(plan.DP_COLUMNS.map((c, i) => [c.name, blank({})[i]])), o));
    const vols = plan3d.volumesOf(rows, plan3d.localGrid(plan3d.middleOf(rows)).toLocal);
    assert.deepEqual(vols.map((v) => [v.row.objektid, v.height, v.absolute]), [['a', 9, null], ['b', null, 102.5], ['c', null, null], ['d', null, null]],
      'the ridge over the ground, a level, and nothing from the terrain\'s height, a number that says neither or both, or a point outside');
    return 'ok';
  });

  test('plan 3d: several buildings checked against the plan, as outlines on the map and on the ground in 3D, each with its own shape once read (P4)', async (assert) => {
    const ds = await detailed('Plan med två hus');
    const ring = (x, y) => [[x, y], [x + 0.0002, y], [x + 0.0002, y + 0.0001], [x, y + 0.0001], [x, y]];
    const shape = new Float32Array([0, 0, 0, 5, 0, 0, 0, 5, 4]);
    await withShell(async (shell) => {
      const keep = { planCheck: shell.store.get().planCheck, planBuildings: shell.store.get().planBuildings };
      shell.store.set({ planBuildings: [
        { planId: ds.id, modelId: 'm1', ring: ring(15.205, 59.275), height: 6, base: 0, area: 80, failed: false },
        { planId: ds.id, modelId: 'm2', ring: ring(15.207, 59.276), height: 9, failed: true },
        { planId: 'another', modelId: 'm3', ring: ring(15.208, 59.276), height: 3, failed: false },
      ] });
      const meter = await D.ensure(['kontrollera'], () => D.require('data/plan-meter'));
      const realShape = meter.shapeOf;
      const asked = [];
      meter.shapeOf = async (id, base, toLocal) => { asked.push(id); return typeof toLocal === 'function' ? shape : null; };
      const pv = await planView(shell, ds);
      try {
        const { view, where } = pv;
        const map = await waitFor(() => where.center.querySelector('.dm-ol[data-plan-buildings]'), 10000, 'the outlines on the map');
        assert.equal(map.getAttribute('data-plan-buildings'), '2', 'the two checked against this plan, not the third');
        assert.equal(map.getAttribute('data-plan-building'), 'fail', 'one failed');
        /** @type {HTMLElement} */ (where.center.querySelector('[data-plan-view-switch] [data-plan-view="3d"] button')).click();
        const h3 = await waitFor(() => view.plan3d, 15000, 'the 3D view');
        const el = /** @type {HTMLElement} */ (where.center.querySelector('.dm-plan-3d'));
        assert.equal(el.getAttribute('data-plan-3d-buildings'), '2');
        await waitFor(() => el.getAttribute('data-plan-3d-building-shapes') === '1', 10000, 'the shape of the one that has a base');
        assert.deepEqual(asked, ['m1'], 'only the model whose lowest point is known is read');
        const pics = h3.pictures();
        assert.ok(pics.length === 4 && pics.every((q) => /^data:image[/]png;base64,/.test(q.src)), 'four pictures round both');
      } finally {
        meter.shapeOf = realShape;
        pv.close();
        shell.store.set(keep);
      }
    });
  });

  test('plan 3d: the switch Karta / 3D keeps the choice, a click on a volume chooses its area, fit and the view bar, no worker or lookup', async (assert) => {
    const ds = await detailed('Plan i 3D');
    const RealWorker = globalThis.Worker; const realFetch = globalThis.fetch; const realOpen = XMLHttpRequest.prototype.open;
    const workers = []; const requests = [];
    const inOl = () => /vendor\/ol\/ol\.js/.test(String(new Error().stack || ''));
    /** @type {any} */ (globalThis).Worker = class extends RealWorker { constructor(url, opts) { const ol = inOl(); super(url, opts); if (ol) workers.push(String(url)); } };
    globalThis.fetch = function (url) { requests.push(String(url)); return realFetch.apply(this, arguments); };
    XMLHttpRequest.prototype.open = function (method, url) { requests.push(String(url)); return realOpen.apply(this, arguments); };
    try {
      await withShell(async (shell) => {
        const pv = await planView(shell, ds);
        try {
          const { view, where } = pv;
          const sw = /** @type {HTMLElement} */ (where.center.querySelector('[data-plan-view-switch]'));
          const buttons = Array.from(sw.querySelectorAll('[data-plan-view]')).map((b) => b.getAttribute('data-plan-view'));
          assert.deepEqual(buttons, ['map', '3d'], 'Karta and 3D in the head');
          assert.equal(sw.querySelector('[data-plan-view="map"]').getAttribute('pressed'), 'true', 'the map first');
          // An area chosen on the map stays chosen in 3D.
          view.pick([rowOf(view, 'h2')]);
          /** @type {HTMLElement} */ (sw.querySelector('[data-plan-view="3d"] button')).click();
          const h3 = await waitFor(() => view.plan3d, 15000, 'the 3D view');
          const el = /** @type {HTMLElement} */ (where.center.querySelector('.dm-plan-3d'));
          assert.ok(el && !view.handle && !el.querySelector('.ol-viewport'), 'the 3D view in the map\'s place, the map taken down');
          assert.equal(sw.querySelector('[data-plan-view="3d"]').getAttribute('pressed'), 'true', 'the switch shows 3D');
          assert.equal(el.getAttribute('data-plan-3d-volumes'), '2', 'two volumes');
          assert.equal(el.getAttribute('data-plan-picked'), '1', 'the choice kept');
          assert.ok(where.right.textContent.includes('Högsta totalhöjd är 20 meter'), 'the inspector shows it');
          // The volumes' heights, in the geometry itself.
          const top = (id) => { const it = h3.items.find((x) => x.v.row.objektid === id); it.mesh.geometry.computeBoundingBox(); return it.mesh.geometry.boundingBox.max.z; };
          assert.ok(Math.abs(top('h1') - 12) < 1e-6 && Math.abs(top('h2') - 20) < 1e-6, 'the volumes 12 and 20 m high');
          assert.ok(top('b') < 0.01 && top('z') < 0.01, 'flat areas on the ground');
          const note = /** @type {HTMLElement} */ (where.center.querySelector('[data-plan-hint] [data-plan-3d-note]'));
          assert.ok(note && note.textContent.includes(t('plan.3d.absolute', { n: 1 })), 'the flat ground and the height over the zero plane said');
          // The view bar: pan, zoom, fit, rotate, choose, a rectangle and clear; no text size.
          const tools = Array.from(where.center.querySelectorAll('dm-view-bar [data-view-tool]')).map((b) => b.getAttribute('data-view-tool'));
          assert.deepEqual(tools, ['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit', 'rotate', 'rotateBack', 'select', 'selectBox', 'selectMany', 'deselect'], 'the view bar\'s tools in 3D');
          const bar = /** @type {any} */ (where.center.querySelector('dm-view-bar'));
          const dist = () => h3.camera.position.distanceTo(h3.controls.target);
          const azimuth = () => Math.atan2(h3.camera.position.y - h3.controls.target.y, h3.camera.position.x - h3.controls.target.x);
          bar.run('fit');
          const fitted = dist();
          bar.run('zoomIn');
          assert.ok(dist() < fitted * 0.9, 'zoom in comes closer');
          const before = azimuth();
          bar.run('rotate');
          assert.ok(Math.abs(azimuth() - before) > 0.1, 'rotate turns about the vertical');
          assert.ok(Math.abs(h3.camera.up.z - 1) < 1e-9, 'Z stays up');
          const target0 = h3.controls.target.clone();
          bar.run('panLeft');
          assert.ok(h3.controls.target.distanceTo(target0) > 1 && Math.abs(h3.controls.target.z - target0.z) < 1e-6, 'pan moves along the ground');
          bar.run('fit');
          assert.ok(Math.abs(dist() - fitted) < fitted * 0.02, 'fit frames the plan again');
          // A click on a volume chooses its area, as on the map; the inspector shows it.
          await wait(50);
          const canvas = /** @type {any} */ (el.querySelector('canvas'));
          const at = h3.screenOf(rowOf(view, 'h1'));
          assert.ok(h3.rowAt(at[0], at[1]) === rowOf(view, 'h1'), 'h1 under its point');
          clickAt(canvas, at);
          await waitFor(() => view.state.selected === rowOf(view, 'h1'), 3000, 'h1 chosen');
          assert.equal(view.state.picked.length, 1, 'only h1');
          assert.ok(where.right.textContent.includes('Högsta nockhöjd är 12 meter'), 'the inspector shows h1');
          clickAt(canvas, h3.screenOf(rowOf(view, 'h2')) || at, true);
          await waitFor(() => view.state.picked.length === 2, 3000, 'Shift adds h2');
          bar.run('deselect');
          assert.ok(view.state.picked.length === 0 && el.getAttribute('data-plan-picked') === '0', 'Avmarkera clears the choice');
          // Markera med rektangel: the drag draws a rectangle instead of turning the view, and chooses what it meets.
          bar.run('selectBox');
          assert.ok(view.state.boxMode && where.center.querySelector('[data-plan-box-mode]'), 'the rectangle on in 3D');
          const turned = h3.camera.position.clone();
          const p1 = h3.screenOf(rowOf(view, 'h1'));
          dragAt(canvas, [p1[0] - 6, p1[1] - 6], [p1[0] + 6, p1[1] + 6], (mid) => assert.ok(el.querySelector('[data-plan-3d-box]'), 'the rectangle drawn while dragging'));
          await waitFor(() => view.state.picked.includes(rowOf(view, 'h1')), 3000, 'h1 chosen by the rectangle');
          assert.ok(!view.state.boxMode && !el.querySelector('[data-plan-3d-box]'), 'the rectangle off and gone after the drag');
          assert.ok(h3.camera.position.distanceTo(turned) < 1e-6, 'the view did not turn');
          const all = h3.rowsIn([0, 0, canvas.clientWidth, canvas.clientHeight]);
          assert.ok(['h1', 'h2'].every((id) => all.includes(rowOf(view, id))), 'the whole canvas meets both volumes');
          bar.run('selectBox'); bar.run('deselect');
          assert.ok(!view.state.boxMode && view.state.picked.length === 1, 'Avmarkera ends the rectangle first');
          bar.run('deselect');
          // The layers shown: hiding the provisions takes their volumes away and they cannot be chosen.
          h3.setHidden(new Set(['egenskap']));
          assert.ok(!h3.items.find((x) => x.v.row.objektid === 'h1').group.visible, 'a hidden layer is not drawn');
          assert.ok(h3.rowAt(at[0], at[1]) !== rowOf(view, 'h1'), 'and not chosen');
          h3.setHidden(new Set());
          // Back to the map: the choice and about the part in view.
          view.pick([rowOf(view, 'h1')]);
          bar.run('zoomIn'); bar.run('zoomIn');
          const box = h3.viewBox();
          /** @type {HTMLElement} */ (sw.querySelector('[data-plan-view="map"] button')).click();
          const hd = await waitFor(() => view.handle, 10000, 'the map again');
          await hd.ready;
          assert.ok(!view.plan3d && !where.center.querySelector('.dm-plan-3d'), 'the 3D view taken down');
          assert.equal(hd.el.getAttribute('data-plan-picked'), '1', 'the choice on the map');
          const ol = hd.ol;
          const shown = ol.proj.transformExtent(hd.viewExtent(), hd.proj, 'EPSG:4326');
          const mid = (b) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
          assert.ok(Math.abs(mid(shown)[0] - mid(box)[0]) < 0.002 && Math.abs(mid(shown)[1] - mid(box)[1]) < 0.002, 'the map shows the part that was in view in 3D');
        } finally { pv.close(); }
      });
      assert.equal(workers.length, 0, 'no worker from OpenLayers: ' + workers.join(', '));
      assert.ok(!requests.some((u) => /maptiler|epsg\.io|spatialreference|\/epsg\//i.test(u)), 'no lookup of a code: ' + requests.join(', '));
      assert.ok(!requests.some((u) => /^https?:/i.test(u)), 'nothing over the net: ' + requests.filter((u) => /^https?:/i.test(u)).join(', '));
    } finally { globalThis.Worker = RealWorker; globalThis.fetch = realFetch; XMLHttpRequest.prototype.open = realOpen; }
    return 'ok';
  }, 90000);

  test('plan 3d: Mark ur höjdmodellen lays the ground on the terrain model, the volumes stand on it, and a height over the zero plane becomes a volume', async (assert) => {
    const ds = await detailed('Plan på höjdmodellen');
    await D.ensure(['api']);
    const heights = D.require('api/heights');
    const realAt = heights.at;
    const asked = [];
    // The terrain model stubbed: 30 m in the west, rising 500 m a degree of longitude to the east.
    heights.at = async (pts) => { asked.push(pts.length); return { heights: pts.map((q) => 30 + (q[0] - 15.19) * 500), tiles: 1 }; };
    try {
      await withShell(async (shell) => {
        const pv = await planView(shell, ds);
        try {
          const { view, where } = pv;
          /** @type {HTMLElement} */ (where.center.querySelector('[data-plan-view-switch] [data-plan-view="3d"] button')).click();
          const h3 = await waitFor(() => view.plan3d, 15000, 'the 3D view');
          const el = /** @type {HTMLElement} */ (where.center.querySelector('.dm-plan-3d'));
          const press = /** @type {HTMLElement} */ (await waitFor(() => where.center.querySelector('[data-plan-3d-terrain-button] button'), 5000, 'Mark ur höjdmodellen'));
          assert.equal(asked.length, 0, 'nothing asked before the press');
          press.click();
          await waitFor(() => el.hasAttribute('data-plan-3d-terrain'), 8000, 'the ground on the terrain model');
          assert.equal(asked[0], 48 * 48, 'one grid of heights over the ground');
          assert.ok(h3.info.terrain.relief > 5, 'a relief: ' + h3.info.terrain.relief);
          const item = (id) => h3.items.find((x) => x.v.row.objektid === id);
          const middle = (it) => { const r = it.v.rings[0]; return [r.reduce((s, q) => s + q[0], 0) / r.length, r.reduce((s, q) => s + q[1], 0) / r.length]; };
          for (const id of ['h1', 'h2', 'b']) { const it = item(id); const m = middle(it); assert.ok(Math.abs(it.group.position.z - h3.groundAt(m[0], m[1])) < 1e-6 && it.group.position.z > 0, id + ' stands on the ground'); }
          const east = item('h2').group.position.z; const west = item('h1').group.position.z;
          assert.ok(east > west, 'the ground rises to the east');
          const z = item('z');
          assert.ok(z.solid, 'the height over the zero plane is a volume now');
          z.mesh.geometry.computeBoundingBox();
          assert.ok(Math.abs(h3.info.terrain.base + z.group.position.z + z.mesh.geometry.boundingBox.max.z - 45) < 0.01, 'up to +45,0');
          const note = /** @type {HTMLElement} */ (where.center.querySelector('[data-plan-hint] [data-plan-3d-note]'));
          assert.ok(note.textContent.includes(t('plan.3d.terrain.absolute', { n: 1 })) && !note.textContent.includes(t('plan.3d.absolute', { n: 1 })), 'the note says so');
          assert.ok(!where.center.querySelector('[data-plan-3d-terrain-button]'), 'the button is gone');
        } finally { pv.close(); }
      });
    } finally { heights.at = realAt; }
    return 'ok';
  }, 90000);

  test('plan 3d: a measuring click is drawn to the nearest corner within the snapping distance, else to the nearest point of an edge, else nowhere (PLAN 9 b)', (assert) => {
    // A 10 m square on the ground seen from straight above, 10 px a metre; the click's ray goes straight down.
    const sqr = [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0]];
    const segs = sqr.map((p, i) => [p, sqr[(i + 1) % 4]]);
    const screen = (p) => [p[0] * 10, p[1] * 10];
    const ray = (x, y) => ({ origin: [x / 10, y / 10, 100], dir: [0, 0, -1] });
    const at = (x, y) => plan3d.snapOf(segs, ray(x, y), screen, [x, y]);
    const c = at(3, 2);
    assert.ok(c && c.kind === 'corner' && c.point.join() === '0,0,0', 'a corner 4 px away: ' + JSON.stringify(c));
    const e = at(50, 4);
    assert.ok(e && e.kind === 'edge' && Math.abs(e.point[0] - 5) < 1e-9 && e.point[1] === 0, 'the edge under the click: ' + JSON.stringify(e));
    const near = at(48, 99);
    assert.ok(near && near.kind === 'edge' && Math.abs(near.point[1] - 10) < 1e-9, 'the far edge: ' + JSON.stringify(near));
    assert.equal(at(50, 50), null, 'nothing in the middle');
    assert.equal(at(3 + plan3d.SNAP_PX, 0.5 * plan3d.SNAP_PX + 50), null, 'nothing beyond the distance');
    assert.equal(plan3d.snapOf(segs, ray(3, 2), () => null, [3, 2]), null, 'nothing behind the camera');
    return 'ok';
  });

  test('plan 3d: a provision with a lower and an upper edge stands between its heights, also under the ground; an open side gives a flat area at its height (P-321)', async (assert) => {
    const use = (o) => Object.assign({ objekttyp: 'anvandning', anvandningsform: 'Kvartersmark', farg: 'gul', beteckning: 'B', formulering: 'Bostäder' }, o);
    const rows = [ROWS[0],
      use({ objektid: 'over', underkant: 36, overkant: 50, geometri: sq(15.202, 59.272, 0.004) }),
      use({ objektid: 'under', beteckning: 'TUNNEL', formulering: 'Tunnel', anvandningsform: 'Allmän plats', underkant: 10, overkant: 16.5, geometri: sq(15.208, 59.272, 0.004) }),
      use({ objektid: 'up', underkant: 40, geometri: sq(15.202, 59.28, 0.004) }),
      use({ objektid: 'down', overkant: 20, geometri: sq(15.208, 59.28, 0.004) }),
      use({ objektid: 'top', overkant: 45, geometri: sq(15.214, 59.28, 0.004) })];
    const vols = plan3d.volumesOf(rows, plan3d.localGrid([15.21, 59.28]).toLocal);
    assert.deepEqual(vols.map((v) => [v.row.objektid, v.height, v.lower, v.absolute]), [['over', null, 36, 50], ['under', null, 10, 16.5], ['up', null, 40, null], ['down', null, null, 20], ['top', null, null, 45]], 'the edges read, for uses too');
    const host = document.createElement('div'); host.style.cssText = 'position:absolute; left:-10000px; top:0; width:600px; height:400px;'; document.body.appendChild(host);
    const hd = await plan3d.create(host, { rows, layers: [], hidden: new Set() });
    try {
      assert.deepEqual([hd.info.volumes, hd.info.absolute], [0, 5], 'flat until the ground\'s height is known, and counted');
      assert.ok(hd.items.every((x) => x.mat.polygonOffsetFactor === -2), 'flat, they are drawn over a use without heights that they lie within');
      const got = await hd.setTerrain(async (pts) => ({ heights: pts.map(() => 30) }));
      const span = (id) => { const it = hd.items.find((x) => x.v.row.objektid === id); it.mesh.geometry.computeBoundingBox(); const b = it.mesh.geometry.boundingBox; return [it.solid, Math.round((30 + it.group.position.z + b.min.z) * 100) / 100, Math.round((30 + it.group.position.z + b.max.z) * 100) / 100, !!it.below]; };
      assert.deepEqual([span('over'), span('under'), span('top')], [[true, 36, 50, false], [true, 10, 16.5, true], [true, 30, 45, false]], 'housing over a street, a tunnel under the ground, and from the ground up without a lower edge');
      assert.deepEqual([span('up').slice(0, 2), span('down').slice(0, 2), span('down')[3]], [[false, 40], [false, 20], true], 'an open side: flat at the height the provision has');
      assert.deepEqual([got.absolute, got.below, host.getAttribute('data-plan-3d-below')], [3, 2, '2'], 'and told');
      const under = hd.items.find((x) => x.v.row.objektid === 'under');
      assert.ok(under.mat.depthTest === false && under.edgeMat.depthTest === false, 'drawn through the ground');
    } finally { hd.destroy(); host.remove(); }
    return 'ok';
  });

  test('plan 3d: Mät in 3D waits for the terrain, then gives a point\'s height with the plan\'s highest heights, the rise between two points, the heights in an area and the ground\'s mean level beside a building (PLAN 30 a, M3)', async (assert) => {
    const ds = await detailed('Plan att mäta i 3D');
    await D.ensure(['api']);
    const heights = D.require('api/heights');
    const realAt = heights.at;
    const asked = [];
    // The terrain model stubbed as above: 30 m in the west, rising 500 m a degree of longitude to the east.
    const zOf = (lon) => 30 + (lon - 15.19) * 500;
    heights.at = async (pts) => { asked.push(pts.length); return { heights: pts.map((q) => zOf(q[0])), tiles: 1 }; };
    try {
      await withShell(async (shell) => {
        const pv = await planView(shell, ds);
        try {
          const { view, where } = pv;
          // Under 1100 px Mät's options are a panel over the view bar (B-154): the view is made as tall as the panel takes, so that
          // the volumes are as large on the screen as where the options stand in the inspector.
          if (innerWidth < 1100) where.center.style.height = '1000px';
          /** @type {HTMLElement} */ (where.center.querySelector('[data-plan-view-switch] [data-plan-view="3d"] button')).click();
          const h3 = await waitFor(() => view.plan3d, 15000, 'the 3D view');
          const el = /** @type {HTMLElement} */ (where.center.querySelector('.dm-plan-3d'));
          view.renderInspector();
          const mode = (id) => /** @type {any} */ ((where.right.querySelector(`[data-measure3d-mode="${id}"]`) || where.center.querySelector(`[data-measure3d-mode="${id}"]`)));
          await waitFor(() => mode('point'), 5000, 'the 3D tools in the inspector');
          assert.ok(['point', 'rise', 'profile', 'area'].every((id) => mode(id) && mode(id).disabled), 'the tools wait for the terrain');
          assert.ok((where.right.querySelector('[data-measure3d-terrain]') || where.center.querySelector('[data-measure3d-terrain]')), 'and say so');
          assert.equal(asked.length, 0, 'nothing asked');
          /** @type {HTMLElement} */ (await waitFor(() => where.center.querySelector('[data-plan-3d-terrain-button] button'), 5000, 'Mark ur höjdmodellen')).click();
          await waitFor(() => el.hasAttribute('data-plan-3d-terrain'), 8000, 'the terrain');
          await waitFor(() => mode('point') && !mode('point').disabled, 3000, 'the tools on');
          const m3 = view.measurer3d;
          const canvas = /** @type {any} */ (el.querySelector('canvas'));
          const result = (kind) => waitFor(() => !m3.busy && m3.result && m3.result.kind === kind && m3.result, 5000, kind);
          const near = (a, b, eps) => Math.abs(a - b) <= eps;
          // Höjd i en punkt on the 12 m volume: its place's height, the ground's under it, and the plan's highest height there.
          mode('point').click();
          assert.ok(el.hasAttribute('data-plan-3d-measuring'), 'the clicks measure now');
          clickAt(canvas, h3.screenOf(rowOf(view, 'h1')));
          const pt = await result('point');
          assert.equal(pt.on, 'volume', 'on the volume');
          const h1 = pt.allowed.find((x) => x.row === rowOf(view, 'h1'));
          assert.ok(h1 && h1.height === 12 && near(pt.z, h1.top, 0.05), 'its top 12 m above the ground, where the click was: ' + JSON.stringify({ z: pt.z, h1 }));
          assert.ok(pt.ground > 30 && pt.ground < 45 && near(pt.z - pt.ground, 12, 1), 'the ground under it from the terrain model: ' + pt.ground);
          assert.equal(view.state.picked.length, 0, 'nothing chosen by the click');
          assert.ok((where.right.querySelector('[data-measure3d-result="point"]') || where.center.querySelector('[data-measure3d-result="point"]')).textContent.includes(t('measure3d.ground')), 'the result in the inspector');
          // PLAN 9 b: a click near a top corner of the 12 m volume is drawn to the corner, one near an edge's middle to the edge.
          // The plan fitted to the view the panel left (under 1100 px), as Anpassa does.
          if (innerWidth < 1100) { /** @type {any} */ (where.center.querySelector('dm-view-bar')).run('fit'); await new Promise((r) => setTimeout(r, 100)); }
          const v1 = h3.items.find((it) => it.solid && it.v.row === rowOf(view, 'h1'));
          const topZ = v1.group.position.z + v1.v.height;
          const pole = h3.screenOf(rowOf(view, 'h1'));
          const toward = (q) => { const d = Math.hypot(pole[0] - q[0], pole[1] - q[1]) || 1; return [q[0] + (pole[0] - q[0]) / d * 6, q[1] + (pole[1] - q[1]) / d * 6]; };
          const ring = v1.v.rings[0].slice(0, -1);
          const onH1 = (q) => { const p = h3.pointAt(q[0], q[1], { snap: false }); return p && p.on === 'volume' && p.row === rowOf(view, 'h1'); };
          const corner = ring.map((c) => [c[0], c[1], topZ]).find((c) => { const q = h3.screenAt(c); return q && onH1(toward(q)); });
          assert.ok(corner, 'a top corner in view');
          const before = m3.result;
          if (!el.hasAttribute('data-plan-3d-measuring')) mode('point').click();
          clickAt(canvas, toward(h3.screenAt(corner)));
          const pc = await waitFor(() => !m3.busy && m3.result && m3.result !== before && m3.result.kind === 'point' && m3.result, 5000, 'the corner\'s point');
          assert.equal(pc.snap, 'corner', 'drawn to the corner');
          const cll = h3.grid.toLonLat(corner[0], corner[1]);
          assert.ok(near(pc.z, h3.base + topZ, 0.01) && near(pc.coords.lon, cll[0], 1e-8) && near(pc.coords.lat, cll[1], 1e-8), 'the corner\'s place and height: ' + JSON.stringify({ z: pc.z, top: h3.base + topZ }));
          assert.ok((where.right.querySelector('[data-measure3d-result="point"]') || where.center.querySelector('[data-measure3d-result="point"]')).textContent.includes(t('measure3d.at.volume.corner', { name: pc.name })), 'and says so');
          const edge = ring.map((c, i) => [c, ring[(i + 1) % ring.length]]).map(([a, b]) => [[a[0], a[1], topZ], [b[0], b[1], topZ]])
            .find(([a, b]) => { const qa = h3.screenAt(a); const qb = h3.screenAt(b); if (!qa || !qb || Math.hypot(qa[0] - qb[0], qa[1] - qb[1]) < 32) return false; const m = h3.screenAt([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, topZ]); return m && onH1(toward(m)); });
          assert.ok(edge, 'a long top edge in view: ' + JSON.stringify(ring.map((c) => h3.screenAt([c[0], c[1], topZ]))));
          const mid = toward(h3.screenAt([(edge[0][0] + edge[1][0]) / 2, (edge[0][1] + edge[1][1]) / 2, topZ]));
          const pe = h3.pointAt(mid[0], mid[1]);
          const [ea, eb] = edge;
          const off = Math.abs((eb[0] - ea[0]) * (pe.local[1] - ea[1]) - (eb[1] - ea[1]) * (pe.local[0] - ea[0])) / Math.hypot(eb[0] - ea[0], eb[1] - ea[1]);
          assert.ok(pe.snap === 'edge' && off < 0.01 && near(pe.local[2], topZ, 0.01), 'on the edge at the top: ' + JSON.stringify({ snap: pe.snap, off, z: pe.local[2] }));
          const free = h3.pointAt(mid[0], mid[1], { snap: false });
          assert.ok(free.snap === null && Math.hypot(free.local[0] - pe.local[0], free.local[1] - pe.local[1]) > 0.01, 'Alt: where the click is');
          // Höjdskillnad between two points on GATA's ground, the second further east and higher.
          mode('rise').click();
          const onGround = (lon, lat) => { const p = h3.grid.toLocal([lon, lat]); return h3.screenAt([p[0], p[1], h3.groundAt(p[0], p[1])]); };
          clickAt(canvas, onGround(15.2125, 59.278));
          clickAt(canvas, onGround(15.2175, 59.282));
          const r = await result('rise');
          assert.ok(near(r.to - r.from, r.vertical, 1e-9) && r.vertical > 1 && r.vertical < 3.5, 'about 2.5 m up to the east: ' + r.vertical);
          assert.ok(r.horizontal > 250 && r.horizontal < 650 && r.distance > r.horizontal && r.slope > 0, 'the distances and the slope: ' + JSON.stringify([r.horizontal, r.distance, r.slope]));
          // PLAN 9 b: Höjdprofil along two points on GATA, drawn as a line, saved as a dataset and a line chart.
          mode('profile').click();
          clickAt(canvas, onGround(15.2125, 59.278));
          clickAt(canvas, onGround(15.2175, 59.282));
          /** @type {any} */ (await waitFor(() => (where.right.querySelector('[data-measure3d-done]') || where.center.querySelector('[data-measure3d-done]')), 3000, 'Klar')).click();
          const pr = await result('profile');
          const svg = /** @type {any} */ (await waitFor(() => (where.right.querySelector('[data-measure3d-chart]') || where.center.querySelector('[data-measure3d-chart]')), 3000, 'the profile drawn'));
          assert.equal(Number(svg.getAttribute('data-measure3d-chart')), pr.points.length, 'a point of the line per height');
          const box = svg.getBoundingClientRect();
          svg.dispatchEvent(new PointerEvent('pointermove', { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, bubbles: true }));
          assert.ok((where.right.querySelector('[data-measure3d-chart-at]') || where.center.querySelector('[data-measure3d-chart-at]')).textContent.includes(' m'), 'the height under the pointer');
          assert.ok((where.right.querySelector('[data-measure3d-save]') || where.center.querySelector('[data-measure3d-save]')), 'Spara som datamängd och diagram');
          const made = await m3.saveProfile();
          try {
            assert.ok(made && made.dataset.rowCount === pr.stations.length, 'a row per point: ' + (made && made.dataset.rowCount));
            assert.ok(made.dataset.source.profile.read.length, 'what it was measured in: ' + JSON.stringify(made.dataset.source));
            const cols = (await datasets.columns(made.dataset.id)).map((c) => c.name);
            assert.equal(cols.join(), 'linje,avstand_m,hojd_m,ost,nord', 'the profile\'s columns');
            const rows = await datasets.query(made.dataset.id, { limit: 2 });
            assert.ok(rows[0][1] === 0 && rows[0][3] > 400000 && rows[0][4] > 6500000 && near(rows[0][2], pr.start, 1e-9), 'from the start, in SWEREF 99 TM: ' + JSON.stringify(rows[0]));
            assert.ok(made.chart.vega.type === 'line' && made.chart.datasetId === made.dataset.id, 'and a line chart over it');
          } finally { if (made) { await D.require('viz/charts').remove(made.chart.id); await datasets.remove(made.dataset.id).catch(() => {}); } }
          // Höjder i en yta: four corners on GATA, then Klar.
          mode('area').click();
          for (const [lon, lat] of [[15.2115, 59.275], [15.2185, 59.275], [15.2185, 59.285], [15.2115, 59.285]]) clickAt(canvas, onGround(lon, lat));
          const done = /** @type {any} */ (await waitFor(() => (where.right.querySelector('[data-measure3d-done]') || where.center.querySelector('[data-measure3d-done]')), 3000, 'Klar'));
          assert.equal((where.right.querySelector('[data-measure3d-count]') || where.center.querySelector('[data-measure3d-count]')).getAttribute('data-measure3d-count'), '4', 'four corners');
          done.click();
          const ar = await result('area');
          const headed = where.right.querySelector('[data-plan-tools-panel="measure"]') || where.center;
          assert.ok(headed.textContent.includes(`${t('measure.title')} · ${t('measure3d.mode.area')}`), 'the heading follows the tool: ' + headed.textContent.slice(0, 80));
          assert.ok(ar.inside && ar.inside.n > 100 && ar.inside.min < ar.inside.mean && ar.inside.mean < ar.inside.max, 'the heights inside: ' + JSON.stringify(ar.inside));
          assert.ok(ar.level && ar.level.min <= ar.level.mean && ar.level.mean <= ar.level.max && !ar.level.spread, 'the mean level along the edge, the corners near it on a plane: ' + JSON.stringify(ar.level));
          assert.equal(el.getAttribute('data-plan-3d-marks'), '1', 'the area drawn');
          // Esc ends the mode, and a click chooses again.
          assert.ok(m3.escape() && !el.hasAttribute('data-plan-3d-measuring') && !m3.mode, 'Esc ends measuring');
          // Markens medelnivå invid a building: a rectangle on a plane has the height at its middle.
          await m3.building({ name: 'Huset', ring: [[15.212, 59.276], [15.216, 59.276], [15.216, 59.278], [15.212, 59.278], [15.212, 59.276]] });
          const b = m3.result;
          assert.equal(b.kind, 'building');
          assert.ok(near(b.level.mean, zOf(15.214), 0.01) && near(b.level.corners, zOf(15.214), 0.01), 'at the middle\'s height: ' + JSON.stringify(b.level));
          // The heading over the tools names the one at work, and a building measured is no tool (G654).
          assert.ok(where.right.textContent.includes(t('measure3d.building.title', { name: 'Huset' })) && where.right.textContent.includes('PBF 1 kap. 3 §'), 'named, with its source');
          assert.ok(asked.every((n) => n <= 5000), 'never more points than the terrain model takes at a time');
        } finally { pv.close(); }
      });
    } finally { heights.at = realAt; }
    return 'ok';
  }, 90000);

  test('plan 3d: the background map lies on the ground through the plan map\'s own layer, with stubbed tiles; editing keeps the map', async (assert) => {
    const ds = await detailed('Plan i 3D med karta');
    const asked = [];
    const factory = (url, opts) => { asked.push(String(url)); return { url, opts }; };
    await withShell(async (shell) => {
      const pv = await planView(shell, ds, factory);
      try {
        const { view, where } = pv;
        view.state.basemap = 'osm';
        await view.setView('3d');
        const h3 = await waitFor(() => view.plan3d, 15000, 'the 3D view');
        await h3.ready;
        assert.ok(asked.some((u) => /openstreetmap/.test(u)), 'the same tile addresses as the map, given to the stub: ' + asked.join(', '));
        assert.equal(h3.info.ground, 'texture', 'the picture on the ground');
        assert.ok(h3.texture && h3.texture.image && h3.texture.image.width >= 64, 'a texture from the composed canvas');
        assert.equal(where.center.querySelector('.dm-plan-3d').getAttribute('data-plan-3d-ground'), 'texture', 'said on the element');
        // Editing the plan is done on the map: the switch goes back and 3D waits.
        await view.editor.start();
        await waitFor(() => view.handle && !view.plan3d, 10000, 'the map while editing');
        const btn = /** @type {any} */ (where.center.querySelector('[data-plan-view="3d"]'));
        assert.ok(btn && btn.hasAttribute('disabled') && btn.querySelector('button').getAttribute('data-tip') === t('plan.view.3d.editing'), '3D waits while the plan is edited');
        await view.editor.stop();
      } finally { pv.close(); }
    });
    return 'ok';
  }, 60000);

  test('plan 3d: the same colours as the plan map in the dark theme: the uses darkened, a street map darkened and a chosen one toned down on the ground (B-124)', async (assert) => {
    const uiTheme = D.require('ui/theme'); const theme = D.require('viz/theme'); const plan3d = D.require('viz/plan-3d');
    const kept = uiTheme.get();
    const ds = await detailed('Plan i 3D i mörkt läge');
    try {
      uiTheme.set('dark');
      const tk = theme.tokens();
      assert.ok(tk.planMapFilter && tk.planMapFilter !== 'none', 'the dark theme darkens a street map: ' + tk.planMapFilter);
      // The picture's own composition: the background map's layer gets the filter, the other layers keep their colours.
      const ol = await D.require('viz/ol').ensure();
      const proj = ol.proj.get('EPSG:3857');
      const sw = ol.proj.fromLonLat([15.1, 59.2], proj); const ne = ol.proj.fromLonLat([15.3, 59.35], proj);
      const square = (className, color) => new ol.layer.Vector({ className, source: new ol.source.Vector({ features: [new ol.Feature({ geometry: ol.geom.Polygon.fromExtent([sw[0], sw[1], ne[0], ne[1]]) })] }), style: new ol.style.Style({ fill: new ol.style.Fill({ color }) }) });
      const mid = (pic) => Array.from(pic.getContext('2d').getImageData(Math.floor(pic.width / 2), Math.floor(pic.height / 2), 1, 1).data);
      const base = await plan3d.groundPicture({ groundLayers: async () => [square('dm-ol-basemap', '#ff0000')], basemapFilter: 'invert(1)' }, {}, sw, ne);
      const px = mid(base);
      assert.ok(px[0] < 60 && px[1] > 200 && px[2] > 200, 'the background map\'s layer through the filter: ' + px.join(','));
      // Without canvas filters (Safari, P-584) the pixels are worked out instead, and look the same: the theme's own filters on
      // every kind of colour, beside what the browser's filter gives.
      const byHand = mid(await plan3d.groundPicture({ groundLayers: async () => [square('dm-ol-basemap', '#ff0000')], basemapFilter: 'invert(1)', canFilter: false }, {}, sw, ne));
      assert.ok(byHand.every((v, i) => Math.abs(v - px[i]) <= 2), 'the same without canvas filters: ' + byHand.join(',') + ' / ' + px.join(','));
      const swatch = document.createElement('canvas'); swatch.width = 64; swatch.height = 200;
      const sg = swatch.getContext('2d', { willReadFrequently: true });
      if ('filter' in sg) {
        for (let i = 0; i < 64; i++) for (let j = 0; j < 8; j++) { sg.fillStyle = `rgb(${(i % 4) * 85}, ${((i >> 2) % 4) * 85}, ${(i >> 4) * 85})`; sg.globalAlpha = 1; sg.fillRect(i, j * 25, 1, 25); }
        for (const css of [tk.planMapFilter, tk.planMapTone, tk.planMapFilter + ' ' + tk.planMapTone, 'grayscale(40%) hue-rotate(0.25turn) invert(30%)']) {
          const want = document.createElement('canvas'); want.width = 64; want.height = 200;
          const wg = want.getContext('2d', { willReadFrequently: true }); wg.filter = css; wg.drawImage(swatch, 0, 0);
          const got = document.createElement('canvas'); got.width = 64; got.height = 200;
          const gg = got.getContext('2d', { willReadFrequently: true }); gg.drawImage(swatch, 0, 0);
          await plan3d.filterPixels(got, css);
          const A = wg.getImageData(0, 0, 64, 200).data; const B = gg.getImageData(0, 0, 64, 200).data;
          let worst = 0; for (let i = 0; i < A.length; i++) worst = Math.max(worst, Math.abs(A[i] - B[i]));
          assert.ok(worst <= 5, `${css}: at most 5 of 255 apart, was ${worst}`);
        }
      }
      const other = await plan3d.groundPicture({ groundLayers: async () => [square('dm-ol-other', '#ff0000')], basemapFilter: 'invert(1)' }, {}, sw, ne);
      const po = mid(other);
      assert.ok(po[0] > 200 && po[1] < 60 && po[2] < 60, 'another layer as it is: ' + po.join(','));
      // The view: the volumes in the plan map's dark colours, the street map's filter with the tone for a map chosen for the person.
      await withShell(async (shell) => {
        const pv = await planView(shell, ds, () => ({}));
        try {
          const { view } = pv;
          view.state.basemap = 'osm'; view.state.tone = true;
          await view.setView('3d');
          const h3 = await waitFor(() => view.plan3d, 15000, 'the 3D view');
          await h3.ready;
          assert.equal(h3.info.groundFilter, tk.planMapFilter + ' ' + tk.planMapTone, 'the filter and the tone, as in the plan map');
          const it = h3.items.find((x) => x.solid && x.v.color);
          assert.ok(it, 'a volume with a colour');
          const want = new (await D.require('viz/model-draw').ensureThree()).Color().setStyle(theme.mapColour(it.v.color), 'srgb');
          assert.ok(it.mat.color.equals(want) && theme.mapColour(it.v.color) !== it.v.color, 'the volume in the darkened colour: ' + it.v.color + ' -> ' + theme.mapColour(it.v.color));
        } finally { pv.close(); }
      });
      uiTheme.set('light');
      await withShell(async (shell) => {
        const pv = await planView(shell, ds, () => ({}));
        try {
          pv.view.state.basemap = 'osm';
          await pv.view.setView('3d');
          const h3 = await waitFor(() => pv.view.plan3d, 15000, 'the 3D view in the light theme');
          assert.equal(h3.info.groundFilter, '', 'a street map as it is in the light theme');
        } finally { pv.close(); }
      });
    } finally { uiTheme.set(kept); }
    return 'ok';
  }, 90000);

  test('plan 3d: the other datasets shown over the plan map lie on the ground without a background map, drawn again when what is shown changes', async (assert) => {
    const ds = await detailed('Plan med överlagring i 3D');
    await withShell(async (shell) => {
      const where = target();
      // Another dataset over the plan (ui/viz/map-overlays), reduced to what the plan view asks of it: one red square on the ground.
      const asked = []; const watchers = [];
      const overlays = { attach: async () => {}, bounds: () => null, block: () => null, clear() {}, detach() {}, features: () => null, selected: null, shown: ['other'], snapSources: () => [],
        onChange: (fn) => { watchers.push(fn); return () => watchers.splice(watchers.indexOf(fn), 1); },
        groundLayers: async (ol, proj) => {
          asked.push(proj.getCode());
          const ring = [[15.1, 59.2], [15.3, 59.2], [15.3, 59.35], [15.1, 59.35], [15.1, 59.2]].map((p) => ol.proj.fromLonLat(p, proj));
          const source = new ol.source.Vector({ features: [new ol.Feature({ geometry: new ol.geom.Polygon([ring]) })] });
          return [new ol.layer.Vector({ source, zIndex: 50, style: new ol.style.Style({ fill: new ol.style.Fill({ color: '#ff0000' }) }) })];
        } };
      const view = D.require('ui/bearbeta/plan-view').create(shell.ctx, { onTable() {}, overlays, tileFactory: () => ({}) });
      try {
        await view.render(ds, where);
        await waitFor(() => view.handle && where.center.querySelector('.dm-plan-view[data-plan-layers-drawn]'), 10000, 'the plan map');
        /** @type {HTMLElement} */ (where.center.querySelector('[data-plan-view="3d"] button')).click();
        const h3 = await waitFor(() => view.plan3d, 15000, 'the 3D view');
        await h3.ready;
        assert.deepEqual(asked, ['EPSG:3857'], 'the overlays asked for once, in Web Mercator');
        assert.equal(h3.info.ground, 'texture', 'a picture on the ground without a background map');
        const pic = h3.texture.image;
        const px = pic.getContext('2d').getImageData(Math.floor(pic.width / 2), Math.floor(pic.height / 2), 1, 1).data;
        assert.ok(px[0] > 200 && px[1] < 60 && px[2] < 60, 'the red square on the ground: ' + Array.from(px).join(','));
        assert.equal(watchers.length, 1, 'the 3D view hears of changes');
        watchers[0]();
        const again = await waitFor(() => view.plan3d && view.plan3d !== h3 && view.plan3d, 15000, 'the 3D view drawn again');
        await again.ready;
        assert.ok(asked.length === 2 && watchers.length === 1, 'asked again, one listener');
        /** @type {HTMLElement} */ (where.center.querySelector('[data-plan-view="map"] button')).click();
        await waitFor(() => view.handle, 10000, 'the map again');
        assert.equal(watchers.length, 0, 'the map does not listen');
      } finally { view.destroy(); where.host.remove(); }
    });
    return 'ok';
  }, 60000);

  test('plan 3d: a building tried against the plan is in the plan again when the app is opened anew, unless its model has another file (P-2607)', async (assert) => {
    const ds = await detailed('Plan efter omladdning'); const checked = await D.ensure(['bearbeta', 'kontrollera'], () => D.require('ui/kinds/checked-buildings'));
    const model = await datasets.create({ name: 'Huset', columns: [{ name: 'a', type: 'text' }], rows: [['x']] }); made.push(model.id);
    const newStore = async () => { let state = /** @type {any} */ ({ datasets: [await datasets.get(ds.id), await datasets.get(model.id)] }); return { get: () => state, set: (/** @type {any} */ o) => { state = Object.assign({}, state, o); } }; };
    const ring = [[15.205, 59.275], [15.2052, 59.275], [15.2052, 59.2751], [15.205, 59.275]];
    const before = await newStore();
    await checked.keep(before, { ringLonLat: ring, height: 6, base: 0, area: 80 }, { planId: ds.id, modelId: model.id, name: 'Huset', failed: true, fails: ['Höjden'] });
    const after = await newStore(); await checked.restore(after, ds.id);
    assert.deepEqual(after.get().planBuildings, [{ planId: ds.id, modelId: model.id, name: 'Huset', failed: true, fails: ['Höjden'], ring, height: 6, base: 0, area: 80 }]);
    await checked.restore(after, ds.id); assert.equal(after.get().planBuildings.length, 1, 'once');
    const other = await newStore(); await checked.restore(other, 'another'); assert.equal(other.get().planBuildings, undefined, 'only for its own plan');
    const idb = D.require('platform/storage/idb'); await idb.changeSetting(checked.SETTING, [], (was) => was.map((/** @type {any} */ b) => (b.modelId === model.id ? Object.assign({}, b, { sum: 'another file' }) : b)));
    const changed = await newStore(); await checked.restore(changed, ds.id); assert.equal(changed.get().planBuildings, undefined, 'a model changed since is tried again first');
    await idb.changeSetting(checked.SETTING, [], (was) => was.filter((/** @type {any} */ b) => b.modelId !== model.id));
    return 'ok';
  }, 30000);

  test('plan 3d: a Swedish plan can stand on a terrain of the workspace too, beside Lantmäteriet\'s, and nothing is fetched (P-2607)', async (assert) => {
    const ds = await detailed('Plan på egen mark'); const importer = D.require('io/import');
    const row = Array.from({ length: 60 }, (_x, i) => 30 + i).join(' ');
    const asc = `ncols 60\nnrows 60\nxllcorner 509000\nyllcorner 6568500\ncellsize 100\nNODATA_value -9999\n${Array.from({ length: 60 }, () => row).join('\n')}\n`;
    const ground = await importer.run(new File([asc], 'egen-mark.asc'), {}, null, 'Egen mark'); made.push(ground.id);
    const heights = D.require('api/heights'); const realAt = heights.at; let asked = 0; heights.at = async (/** @type {any[]} */ pts) => { asked++; return { heights: pts.map(() => null), tiles: 0 }; };
    try {
      await withShell(async (shell) => {
        await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ground.id), 5000, 'the terrain in the workspace');
        const pv = await planView(shell, ds);
        try {
          const { view, where } = pv;
          /** @type {HTMLElement} */ (where.center.querySelector('[data-plan-view-switch] [data-plan-view="3d"] button')).click();
          const h3 = await waitFor(() => view.plan3d, 15000, 'the 3D view');
          const own = /** @type {HTMLElement} */ (await waitFor(() => where.center.querySelector('[data-plan-3d-terrain-own] button'), 5000, 'Mark ur arbetsytans terräng'));
          assert.ok(where.center.querySelector('[data-plan-3d-terrain-button]'), 'Lantmäteriet\'s is still there');
          own.click();
          await waitFor(() => h3.info.terrain, 15000, 'the ground');
          assert.equal(asked, 0, 'nothing fetched'); assert.ok(h3.info.terrain.relief > 5 && h3.info.terrain.base > 30, JSON.stringify(h3.info.terrain));
          await waitFor(() => /** @type {HTMLElement} */ (where.center.querySelector('[data-plan-3d-note]')).textContent.includes('Egen mark'), 3000, 'it says where the ground comes from');
          assert.ok(!where.center.querySelector('[data-plan-3d-terrain-own]') && !where.center.querySelector('[data-plan-3d-terrain-button]'), 'both buttons are gone');
        } finally { pv.close(); }
      });
    } finally { heights.at = realAt; }
    return 'ok';
  }, 90000);

  test('plan 3d: cleanup', async () => {
    for (const id of made.splice(0)) await datasets.remove(id, { quiet: true }).catch(() => {});
    return 'ok';
  });
})();

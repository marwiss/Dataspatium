// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the navigation in the 3D view (F11 b, package A): the conversion back from the model's own coordinates, the standard
 * views, the orthographic view that keeps the size and goes into BCF, a BCF viewpoint that puts the camera where it stood, the
 * double click that sets the centre to turn about, the keys, the view cube, and Bearbeta's buttons with isolation. Own test data
 * (tests/fixtures/ifc-fixture.js); WebGL as in the model tests.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  D.require('tests/harness').restores('dataspatium.theme');
  const fixtures = D.require('tests/fixtures/ifc');
  const imports = D.require('io/import');
  const draw = D.require('viz/model-draw');
  const bcfXml = D.require('data/bcf-xml');
  const datasets = D.require('data/datasets');
  const t = D.require('ui/i18n').t;
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  /** The unit direction from the camera to what it looks at. */
  const lookOf = (v) => { const d = [0, 1, 2].map((k) => v.target[k] - v.position[k]); const l = Math.hypot(d[0], d[1], d[2]) || 1; return d.map((x) => x / l); };
  const distOf = (v) => Math.hypot(v.target[0] - v.position[0], v.target[1] - v.position[1], v.target[2] - v.position[2]);

  let modelId = null;
  async function theModel() {
    if (modelId) return modelId;
    const meta = await imports.run(fixtures.ifcFile({ walls: 3 }), { format: 'model' }, null, 'Navigeringshus');
    created.push(meta.id);
    modelId = meta.id;
    return modelId;
  }
  /** A drawing of the test model in a box on the page; the callback gets the handle and the box. */
  async function withView(fn, options = {}) {
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed; left:0; top:0; width:800px; height:500px; z-index:9000;';
    document.body.appendChild(host);
    let hd = null;
    try {
      hd = await draw.render(host, { datasetId: await theModel() }, Object.assign({ navigation: true, label: 'test' }, options));
      return await fn(hd, host);
    } finally { if (hd) hd.destroy(); host.remove(); }
  }

  test('navigation: fromIfc undoes toIfc, also under a coordination matrix', async (assert) => {
    const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -150000.5, 12.25, 6400000.75, 1];
    for (const p of [[0, 0, 0], [1.5, -2, 3], [150000, -6400000, 40]]) {
      const back = draw.fromIfc(m, draw.toIfc(m, p));
      assert.ok(p.every((v, k) => near(v, back[k], 1e-6)), p.join(',') + ' -> ' + back.join(','));
    }
    const up = draw.fromIfcDir(m, [0, 0, 1]);
    assert.ok(near(up[1], 1, 1e-12) && near(up[0], 0, 1e-12) && near(up[2], 0, 1e-12), 'Z up in the model is Y up in the view');
    const north = draw.fromIfcDir(null, [0, 1, 0]);
    assert.ok(near(north[2], -1, 1e-12), 'north is -Z in the view');
    assert.deepEqual(draw.VIEW_ORDER, ['top', 'front', 'right', 'back', 'left', 'bottom', 'iso']);
    return 'ok';
  });

  test('navigation: the standard views look the right way at what is shown', async (assert) => {
    await withView(async (hd) => {
      assert.ok(hd.standardView('top'));
      let look = lookOf(hd.view());
      assert.ok(look[1] < -0.99, 'top looks down: ' + look.map((x) => x.toFixed(3)).join(','));
      hd.standardView('front');
      look = lookOf(hd.view());
      assert.ok(look[2] < -0.99, 'front looks north from the south: ' + look.join(','));
      hd.standardView('right');
      assert.ok(lookOf(hd.view())[0] < -0.99, 'right looks west from the east');
      hd.standardView('back');
      assert.ok(lookOf(hd.view())[2] > 0.99, 'back looks south');
      hd.standardView('left');
      assert.ok(lookOf(hd.view())[0] > 0.99, 'left looks east');
      hd.standardView('bottom');
      assert.ok(lookOf(hd.view())[1] > 0.99, 'bottom looks up');
      hd.standardView('iso');
      look = lookOf(hd.view());
      assert.ok(look[0] < 0 && look[1] < 0 && look[2] < 0, 'iso looks down from the south-east');
      assert.equal(hd.standardView('nowhere'), false, 'an unknown view does nothing');
      // A filter narrows what the views aim at.
      const one = Array.from(hd.meshes.byElement.keys())[0];
      const s = hd.meshes.stats.get(one);
      hd.setVisible([one]);
      hd.standardView('top');
      const target = hd.view().target;
      assert.ok([0, 1, 2].every((k) => near(target[k], (s.min[k] + s.max[k]) / 2, 1e-6)), 'the views aim at what is shown');
    });
    return 'ok';
  }, 60000);

  test('navigation: walking keeps eye height over the floor below and looks level, flying goes up and down, and the keys and back to turning work', async (assert) => {
    await withView(async (hd, host) => {
      const canvas = /** @type {HTMLElement} */ (host.querySelector('canvas'));
      assert.equal(hd.navigation(), 'orbit');
      hd.standardView('iso');
      assert.equal(hd.setNavigation('walk'), 'walk');
      // The walls are small and close together: they stop nobody here (tests/model-walk.test.js has those that do).
      hd.solidWalls(false);
      const cam = hd.camera;
      const y0 = cam.position.y;
      const dir = () => { const v = cam.getWorldDirection(new cam.position.constructor()); return [v.x, v.y, v.z]; };
      assert.ok(Math.abs(dir()[1]) < 1e-6, 'walking looks level: ' + dir().map((x) => x.toFixed(3)).join(','));
      // Over the slab: eye height over its top, which lies within the building's own heights.
      const s = hd.meshes.box;
      assert.ok(y0 > s.min[1] + 1.2 && y0 < s.max[1], 'at eye height inside the building: ' + y0.toFixed(2) + ' in ' + s.min[1].toFixed(2) + '..' + s.max[1].toFixed(2));
      const x0 = cam.position.x; const z0 = cam.position.z;
      hd.keys.add('w');
      assert.ok(hd.stepBy(1), 'a second forward');
      hd.keys.clear();
      const moved = Math.hypot(cam.position.x - x0, cam.position.z - z0);
      assert.ok(Math.abs(moved - 1.4) < 0.01 && Math.abs(cam.position.y - y0) < 1e-6, 'walked 1.4 m on the same floor: ' + moved.toFixed(3));
      hd.keys.add('Shift'); hd.keys.add('s'); hd.stepBy(1); hd.keys.clear();
      assert.ok(Math.abs(Math.hypot(cam.position.x - x0, cam.position.z - z0) - 2.6) < 0.01, 'ran back 4 m');
      // The keys of the canvas: a press holds, a release lets go; OrbitControls is off.
      canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'D', bubbles: true, cancelable: true }));
      assert.ok(hd.keys.has('d'), 'held');
      canvas.dispatchEvent(new KeyboardEvent('keyup', { key: 'd', bubbles: true }));
      assert.ok(!hd.keys.has('d'), 'let go');
      // Flying: E rises.
      hd.setNavigation('fly');
      const yf = cam.position.y;
      hd.keys.add('e'); hd.stepBy(0.5); hd.keys.clear();
      assert.ok(Math.abs(cam.position.y - (yf + 3)) < 0.01, 'three metres up: ' + (cam.position.y - yf).toFixed(3));
      // Back to turning: OrbitControls looks where the camera looked.
      const before = dir();
      hd.setNavigation('orbit');
      const look = lookOf(hd.view());
      assert.ok(before.every((v, k) => Math.abs(v - look[k]) < 1e-6) && hd.navigation() === 'orbit', 'the same way');
    });
    return 'ok';
  }, 60000);

  test('navigation: a walk from outside starts in the building, not in the empty space between it and a far element', async (assert) => {
    const meta = await imports.run(fixtures.ifcFile({ walls: 3, far: true }), { format: 'model' }, null, 'Hus med markör');
    created.push(meta.id);
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed; left:0; top:0; width:800px; height:500px; z-index:9000;';
    document.body.appendChild(host);
    let hd = null;
    try {
      hd = await draw.render(host, { datasetId: meta.id }, { navigation: true, label: 'test' });
      hd.fit();
      const stats = Array.from(hd.meshes.stats.values());
      const centreX = (s) => (s.min[0] + s.max[0]) / 2;
      const far = stats.reduce((a, b) => (centreX(b) > centreX(a) ? b : a));
      const house = stats.filter((s) => s !== far);
      const lo = [0, 2].map((k) => Math.min(...house.map((s) => s.min[k]))); const hi = [0, 2].map((k) => Math.max(...house.map((s) => s.max[k])));
      assert.ok(centreX(far) - hi[0] > 50, 'the marker stands far away');
      hd.setNavigation('walk');
      const p = hd.camera.position;
      assert.ok(p.x >= lo[0] && p.x <= hi[0] && p.z >= lo[1] && p.z <= hi[1], 'inside the house: ' + [p.x, p.z].map((v) => v.toFixed(2)).join(', ') + ' in ' + lo.concat(hi).map((v) => v.toFixed(1)).join(', '));
    } finally { if (hd) hd.destroy(); host.remove(); }
    return 'ok';
  }, 60000);

  test('navigation: the orthographic view keeps the size, survives a saved view and goes into BCF', async (assert) => {
    await withView(async (hd) => {
      hd.standardView('iso');
      const before = hd.view();
      const shown = 2 * distOf(before) * Math.tan(hd.camera.fov * Math.PI / 360);
      assert.equal(hd.setProjection('orthographic'), 'orthographic');
      assert.ok(hd.camera.isOrthographicCamera, 'the camera is orthographic');
      const ortho = hd.view();
      assert.equal(ortho.projection, 'orthographic');
      assert.ok(near(ortho.height, shown, shown * 1e-6), `the same height: ${ortho.height} and ${shown}`);
      assert.ok(lookOf(ortho).every((v, k) => near(v, lookOf(before)[k], 1e-6)), 'the same direction');
      // A BCF viewpoint of the orthographic view.
      const cam = bcfXml.cameraOfView(Object.assign({}, ortho, { position: hd.toIfc(ortho.position), target: hd.toIfc(ortho.target) }), { worldUp: [0, 0, 1] });
      assert.ok(cam.orthogonal_camera && !cam.perspective_camera, 'an orthogonal camera');
      assert.ok(near(cam.orthogonal_camera.view_to_world_scale, ortho.height, 0.001), 'the height as view_to_world_scale');
      assert.equal(cam.orthogonal_camera.field_of_view, undefined);
      assert.ok(near(cam.orthogonal_camera.camera_up_vector.z, 1, 0.2), 'Z up in the model');
      assert.ok(bcfXml.viewpointXml(Object.assign({ guid: 'a' }, cam)).includes('<OrthogonalCamera>'), 'the BCF file writes it');
      assert.ok(bcfXml.cameraOfView(before).perspective_camera, 'a perspective view gives a perspective camera');
      // Back to perspective from the same place and size.
      assert.equal(hd.setProjection('perspective'), 'perspective');
      assert.ok(near(distOf(hd.view()), distOf(before), distOf(before) * 1e-6), 'the same distance again');
      assert.equal(hd.view().projection, 'perspective');
    });
    // A saved orthographic view draws again as it was, and onProjection tells the view.
    const told = [];
    let saved = null;
    await withView(async (hd) => { hd.standardView('top'); hd.setProjection('orthographic'); saved = hd.view(); });
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed; left:0; top:0; width:800px; height:500px;';
    document.body.appendChild(host);
    try {
      const hd = await draw.render(host, { datasetId: modelId, view: saved }, { onProjection: (k) => told.push(k) });
      assert.equal(hd.projection(), 'orthographic');
      assert.ok(near(hd.view().height, saved.height, 1e-6), 'the saved height');
      assert.deepEqual(told, ['orthographic']);
      hd.destroy();
    } finally { host.remove(); }
    return 'ok';
  }, 60000);

  test('navigation: a BCF viewpoint puts the camera where it stood, perspective or orthographic', async (assert) => {
    await withView(async (hd) => {
      hd.standardView('iso');
      const v = hd.view();
      const vp = bcfXml.cameraOfView(Object.assign({ fov: 50 }, v, { position: hd.toIfc(v.position), target: hd.toIfc(v.target) }), { worldUp: [0, 0, 1] });
      hd.standardView('top');
      assert.ok(hd.setViewpoint(vp), 'the viewpoint has a camera');
      const after = hd.view();
      assert.ok([0, 1, 2].every((k) => near(after.position[k], v.position[k], 0.01)), 'the same place: ' + after.position.join(',') + ' / ' + v.position.join(','));
      assert.ok(lookOf(after).every((x, k) => near(x, lookOf(v)[k], 0.01)), 'the same direction');
      assert.equal(hd.camera.fov, 50, 'the field of view of the viewpoint');
      const ortho = { orthogonal_camera: { camera_view_point: { x: 2, y: -30, z: 4 }, camera_direction: { x: 0, y: 1, z: 0 }, camera_up_vector: { x: 0, y: 0, z: 1 }, view_to_world_scale: 12, aspect_ratio: 1.6 } };
      assert.ok(hd.setViewpoint(ortho));
      assert.equal(hd.projection(), 'orthographic');
      assert.ok(near(hd.view().height, 12, 1e-6), 'view_to_world_scale is the height');
      assert.ok(lookOf(hd.view())[2] < -0.99, 'looking north as the viewpoint did');
      assert.equal(hd.setViewpoint({ components: {} }), false, 'no camera, no move');
      assert.ok(hd.setViewpoint(vp) && hd.projection() === 'perspective', 'a perspective viewpoint leaves the orthographic view');
      // A saved view's measurements (BCF lines, PLAN 25 T1) are drawn with it, also without a camera, and go with the next one.
      const canvas = hd.renderer.domElement;
      const line = { start_point: { x: 0, y: 0, z: 0 }, end_point: { x: 3, y: 4, z: 0 } };
      hd.setViewpoint(Object.assign({}, vp, { lines: [line, line, { start_point: { x: 'a' }, end_point: null }] }));
      assert.equal(canvas.getAttribute('data-model-lines'), '2', 'two lines drawn, the broken one left out');
      assert.equal(hd.setViewpoint({ lines: [line] }), false, 'no camera');
      assert.equal(canvas.getAttribute('data-model-lines'), '1', 'but the line drawn');
      hd.setViewpoint(vp);
      assert.equal(canvas.getAttribute('data-model-lines'), '0', 'a viewpoint without lines takes them away');
      assert.equal(hd.setLines([line]), 1);
      assert.equal(hd.setLines([]), 0);
      // The model's own dimensions (IfcAnnotation DIMENSION, F623 a): a line through the points and a length at each stretch.
      assert.equal(hd.setDimensions([{ pts: [[0, 0, 0], [3, 0, 0], [3, 4, 0]], labels: [{ at: [1.5, 0, 0], text: '3 m' }, { at: [3, 2, 0], text: '4 m' }] }, { pts: [[1, 1, 1]] }]), 1, 'one dimension, the single point left out');
      assert.equal(canvas.getAttribute('data-model-dimensions'), '1');
      assert.deepEqual(Array.from(hd.renderer.domElement.parentElement.querySelectorAll('.dm-model-dim')).map((e) => e.textContent), ['3 m', '4 m']);
      // P-477: one with its id is chosen by a click on its line.
      hd.fit(); hd.setDimensions([{ id: 987654, pts: [[0, 0, 0], [3, 0, 0], [3, 4, 0]] }]);
      assert.equal(hd.dimensionAt(-500, -500), null, 'none far from it');
      const seen = []; for (let x = 0; x <= canvas.clientWidth && !seen.length; x += 4) for (let y = 0; y <= canvas.clientHeight; y += 4) if (hd.dimensionAt(x, y) === 987654) { seen.push([x, y]); break; }
      assert.equal(seen.length, 1, 'found where its line runs');
      assert.equal(hd.setDimensions([]), 0);
      assert.equal(hd.renderer.domElement.parentElement.querySelectorAll('.dm-model-dim').length, 0, 'the lengths go with them');
    });
    return 'ok';
  }, 60000);

  test('Mät i 3D: a point on the element under the pointer, drawn to its corner within a few pixels, else on its face (F622 a)', async (assert) => {
    await withView(async (hd) => {
      hd.standardView('front');
      let hit = null;
      for (const fx of [0.5, 0.45, 0.55, 0.4, 0.6, 0.35, 0.65, 0.3, 0.7]) {
        for (const fy of [0.5, 0.45, 0.55, 0.4, 0.6]) { const id = hd.pickAt(800 * fx, 500 * fy); if (id) { hit = { x: 800 * fx, y: 500 * fy, id }; break; } }
        if (hit) break;
      }
      assert.ok(hit, 'something is under the pointer');
      const face = hd.snapIn3d(hit.x, hit.y, { snap: false });
      assert.equal(face.kind, 'face');
      assert.equal(face.id, hit.id);
      const at = hd.screenOf(face.at);
      assert.ok(Math.hypot(at[0] - hit.x, at[1] - hit.y) < 1.5, 'where the pointer is: ' + at.join(','));
      const corner = hd.snapIn3d(hit.x, hit.y, { px: 5000 });
      assert.equal(corner.kind, 'corner', 'a corner within reach');
      const c = hd.screenOf(corner.at);
      // A few pixels from the corner, toward the point first found, the corner draws the point.
      const k = 4 / (Math.hypot(hit.x - c[0], hit.y - c[1]) || 1);
      const near = hd.snapIn3d(c[0] + (hit.x - c[0]) * k, c[1] + (hit.y - c[1]) * k);
      assert.ok(near && near.kind === 'corner' && Math.hypot(near.at[0] - corner.at[0], near.at[1] - corner.at[1], near.at[2] - corner.at[2]) < 1e-6, 'the corner: ' + JSON.stringify([near, corner]));
      assert.equal(hd.snapIn3d(1, 1), null, 'nothing on the background');
    });
    return 'ok';
  }, 60000);

  test('navigation: a double click sets the centre to turn about on the element under the pointer', async (assert) => {
    await withView(async (hd, host) => {
      hd.standardView('front');
      let hit = null;
      for (const fx of [0.5, 0.45, 0.55, 0.4, 0.6, 0.35, 0.65, 0.3, 0.7]) {
        for (const fy of [0.5, 0.45, 0.55, 0.4, 0.6]) { const id = hd.pickAt(800 * fx, 500 * fy); if (id) { hit = { x: 800 * fx, y: 500 * fy, id }; break; } }
        if (hit) break;
      }
      assert.ok(hit, 'something is under the pointer');
      const canvas = host.querySelector('canvas');
      const box = canvas.getBoundingClientRect();
      canvas.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, clientX: box.left + hit.x, clientY: box.top + hit.y }));
      const target = hd.view().target;
      const s = hd.meshes.stats.get(hit.id);
      assert.ok([0, 1, 2].every((k) => target[k] >= s.min[k] - 0.01 && target[k] <= s.max[k] + 0.01), 'the centre lies on the element: ' + target.join(','));
      assert.equal(hd.pivotAt(1, 1), null, 'the background changes nothing');
    });
    return 'ok';
  }, 60000);

  test('navigation: the 3D view follows a change of theme while it is open', async (assert) => {
    const theme = D.require('ui/theme');
    const was = theme.get();
    /** The colour of the view's corner, beside the model. */
    const corner = async (hd) => {
      const img = new Image(); img.src = hd.png(); await img.decode();
      const c = document.createElement('canvas'); c.width = c.height = 1;
      const g = c.getContext('2d'); g.drawImage(img, 2, 2, 1, 1, 0, 0, 1, 1);
      return Array.from(g.getImageData(0, 0, 1, 1).data).slice(0, 3).reduce((a, b) => a + b, 0) / 3;
    };
    try {
      theme.set('light');
      await withView(async (hd) => {
        const light = await corner(hd);
        theme.set('dark');
        const dark = await corner(hd);
        assert.ok(light > 200 && dark < 60, `the background goes from light to dark: ${light}, ${dark}`);
      });
    } finally { theme.set(was); }
  });

  test('navigation: marking, colouring and ghosting again leave every element drawn and picked where it was', async (assert) => {
    await withView(async (hd, host) => {
      // A part drawn over a batch shares the batch's buffers: letting go of it must not free them (three.js frees every buffer of a
      // geometry it disposes), or the batch stops being drawn and picked after the second marking.
      hd.standardView('iso');
      const frame = () => new Promise((r) => setTimeout(r, 60));
      await frame();
      const points = []; for (let y = 50; y < 500; y += 50) for (let x = 40; x < 800; x += 40) points.push([x, y]);
      const grid = () => points.map(([x, y]) => hd.pickAt(x, y) || 0).join(' ');
      const before = grid();
      const ids = Array.from(new Set(before.split(' ').map(Number).filter(Boolean)));
      assert.ok(ids.length >= 3, 'several elements under the grid: ' + ids.length);
      // Each element marked by a click on it, as a person does, then by the call.
      const canvas = host.querySelector('canvas');
      /** @type {any} */ (canvas).setPointerCapture = () => {}; /** @type {any} */ (canvas).releasePointerCapture = () => {};
      const box = canvas.getBoundingClientRect();
      const codes = before.split(' ').map(Number);
      for (const id of ids) {
        const [x, y] = points[codes.indexOf(id)];
        const opts = { bubbles: true, clientX: box.left + x, clientY: box.top + y, pointerId: 1, button: 0 };
        canvas.dispatchEvent(new PointerEvent('pointerdown', opts));
        canvas.dispatchEvent(new PointerEvent('pointerup', opts));
        await frame();
        assert.equal(hd.pickAt(x, y), id, 'the element clicked is still under the pointer');
      }
      for (const id of ids) { hd.select([id]); await frame(); }
      hd.setColors([{ color: '#cc3333', ids: ids.slice(0, 2) }]); await frame();
      hd.setColors([{ color: '#3333cc', ids: ids.slice(1) }]); await frame();
      hd.setVisible(ids.slice(0, 1), { ghost: true }); await frame();
      hd.setVisible(ids.slice(1), { ghost: true }); await frame();
      hd.setVisible(null); hd.setColors([]); hd.select([]); await frame();
      assert.equal(grid(), before, 'the same element under every point of the grid');
    });
    return 'ok';
  }, 60000);

  test('navigation: the detail level leaves out elements smaller on the screen than its pixels, in the drawing and the picking alike, on the graphics card (PLAN AJ)', async (assert) => {
    await withView(async (hd, host) => {
      const canvas = host.querySelector('canvas');
      assert.equal(hd.detail(), 'all', 'a small model keeps every detail');
      assert.equal(canvas.getAttribute('data-model-detail'), 'all');
      hd.standardView('front');
      let hit = null;
      for (const fx of [0.5, 0.45, 0.55, 0.4, 0.6, 0.35, 0.65, 0.3, 0.7]) {
        for (const fy of [0.5, 0.45, 0.55, 0.4, 0.6]) { const id = hd.pickAt(800 * fx, 500 * fy); if (id) { hit = { x: 800 * fx, y: 500 * fy, id }; break; } }
        if (hit) break;
      }
      assert.ok(hit, 'an element under the pointer');
      assert.ok(hd.setDetail(100000), 'a level of a hundred thousand pixels');
      assert.equal(hd.pickAt(hit.x, hit.y), null, 'every element is smaller than that, so none is picked');
      assert.ok(hd.setDetail('coarse') && hd.detail() === 'coarse' && canvas.getAttribute('data-model-detail') === 'coarse');
      assert.equal(hd.pickAt(hit.x, hit.y), hit.id, 'the walls are far bigger than six pixels');
      hd.setDetail('bogus');
      assert.equal(hd.detail(), 'all', 'an unknown level is every detail');
      assert.equal(hd.pickAt(hit.x, hit.y), hit.id);
      const st = hd.meshes.stats.get(hit.id);
      assert.ok(hd.meshes.cull && hd.meshes.cull.width === 1024 && hd.meshes.cull.data[3] > 0, 'the spheres for the graphics card');
      assert.ok(st && st.length > 0 && st.side > 0, 'and the take-off measures (PLAN AI)');
    });
    return 'ok';
  }, 60000);

  test('navigation: the keys move the camera while the view has focus', async (assert) => {
    await withView(async (hd, host) => {
      const canvas = host.querySelector('canvas');
      assert.equal(canvas.tabIndex, 0, 'the view can have focus');
      assert.equal(canvas.getAttribute('aria-label'), 'test');
      const key = (k, extra = {}) => canvas.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, code: k, bubbles: true, cancelable: true }, extra)));
      key('1');
      assert.ok(lookOf(hd.view())[1] < -0.99, '1 is the top view');
      key('2');
      assert.ok(lookOf(hd.view())[2] < -0.99, '2 is the front view');
      const d = distOf(hd.view());
      key('+');
      assert.ok(distOf(hd.view()) < d * 0.9, '+ comes closer');
      key('-'); key('-');
      assert.ok(distOf(hd.view()) > d, '- goes away');
      key('o');
      assert.equal(hd.projection(), 'orthographic', 'O changes to orthographic');
      key('O');
      assert.equal(hd.projection(), 'perspective', 'and back');
      const first = Array.from(hd.meshes.byElement.keys())[0];
      hd.select([first]);
      key('f');
      const s = hd.meshes.stats.get(first);
      assert.ok([0, 1, 2].every((k) => near(hd.view().target[k], (s.min[k] + s.max[k]) / 2, 1e-6)), 'F aims at the marked');
      key('Home');
      assert.ok(!near(hd.view().target[0], (s.min[0] + s.max[0]) / 2, 1e-6) || !near(hd.view().target[2], (s.min[2] + s.max[2]) / 2, 1e-6), 'Home shows everything');
      const before = hd.view().position.slice();
      key('1', { ctrlKey: true });
      assert.deepEqual(hd.view().position, before, 'Ctrl with a digit is left to the app');
    });
    return 'ok';
  }, 60000);

  test('navigation: the view cube turns with the camera and sends the standard views', async (assert) => {
    const cube = /** @type {any} */ (document.createElement('dm-viewcube'));
    cube.orientation = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    document.body.appendChild(cube);
    try {
      const inner = cube.querySelector('.dm-viewcube-cube');
      assert.equal(inner.style.transform.replace(/\s/g, ''), 'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)', 'set before it was shown');
      // A quarter turn about X: the y axis flips sign in CSS.
      cube.orientation = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
      assert.equal(inner.style.transform.replace(/\s/g, ''), 'matrix3d(1,0,0,0,0,0,-1,0,0,1,0,0,0,0,0,1)');
      const faces = Array.from(cube.querySelectorAll('[data-view]')).map((b) => b.getAttribute('data-view'));
      assert.deepEqual(faces.sort(), ['back', 'bottom', 'front', 'iso', 'left', 'right', 'top']);
      for (const b of cube.querySelectorAll('[data-view]')) assert.ok(b.getAttribute('data-tip') && b.getAttribute('aria-label') && !/^model\./.test(b.getAttribute('data-tip')), 'a tip: ' + b.getAttribute('data-view'));
      assert.equal(cube.querySelector('[data-view="top"]').textContent, t('model.view.top'));
      const got = [];
      cube.addEventListener('dm-view', (ev) => got.push(ev.detail.view));
      cube.querySelector('[data-view="top"]').click();
      cube.querySelector('[data-view="iso"]').click();
      assert.deepEqual(got, ['top', 'iso']);
      // Beside the cube a press goes to the nearest face that shows, never to one turned away.
      const { nearestFace } = D.require('ui/viewcube');
      // From above, between the front and the right.
      const s = Math.SQRT1_2; const c = Math.sqrt(0.75); const corner = [s, -0.5 * s, s * c, 0, 0, c, 0.5, 0, -s, -0.5 * s, s * c, 0, 0, 0, 0, 1];
      assert.equal(nearestFace([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], 0.9, 0), 'front', 'straight on only the front shows');
      assert.deepEqual([[-0.8, 0.3], [0.8, 0.3], [0, -0.9], [-0.2, 0.9]].map(([x, y]) => nearestFace(corner, x, y)), ['front', 'right', 'top', 'front']);
      const stage = cube.querySelector('.dm-viewcube-stage'); const r = stage.getBoundingClientRect(); got.length = 0;
      stage.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left - 10, clientY: r.top + r.height / 2 }));
      assert.equal(got.length, 1, 'one view for one press');
    } finally { cube.remove(); }
    return 'ok';
  });

  test('navigation: Bearbeta has the view cube, zoom to the marked, isolation and the orthographic view', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const id = await theModel();
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'dataset in the store');
      shell.store.set({ selectedId: id });
      shell.activate('bearbeta');
      const cube = await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the view cube');
      const canvas = root.querySelector('.dm-model-canvas');
      assert.equal(canvas.getAttribute('aria-label'), t('model.canvas'));
      await waitFor(() => /matrix3d/.test(cube.querySelector('.dm-viewcube-cube').style.transform), 3000, 'the cube follows the camera');
      for (const sel of ['[data-model-zoom-marked]', '[data-model-isolate]', '[data-model-ortho]']) assert.ok(root.querySelector(sel), sel);
      const ortho = root.querySelector('[data-model-ortho]');
      ortho.querySelector('button').click();
      assert.ok(ortho.hasAttribute('active'), 'the button shows the orthographic view');
      canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true, cancelable: true }));
      assert.ok(!ortho.hasAttribute('active'), 'the key O changes the button too');
      // Isolation needs something marked.
      const isolate = root.querySelector('[data-model-isolate]');
      isolate.querySelector('button').click();
      assert.ok(!isolate.hasAttribute('active'), 'nothing marked, nothing isolated');
      // The row in the table laid over the view (Lossa, F506 a) chooses the wall.
      /** @type {any} */ (await waitFor(() => root.querySelector('[data-table-loose]'), 8000, 'Lossa')).querySelector('button').click();
      const loosePanel = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('[data-table-floating]'), 5000, 'the table over the view'));
      const closeLoose = () => /** @type {any} */ (Array.from(loosePanel.querySelectorAll('.dm-floating-head dm-button')).pop()).querySelector('button').click();
      const row = await waitFor(() => Array.from(loosePanel.querySelectorAll('[role="row"]')).find((r) => r.textContent.includes('Vägg 1.1')), 8000, 'the wall row');
      /** @type {any} */ (row.querySelector('[role="gridcell"], .dm-td') || row).click();
      await waitFor(() => root.querySelector('.dm-right') && root.querySelector('.dm-right').textContent.includes('EI60'), 5000, 'the wall in the inspector');
      closeLoose();
      isolate.querySelector('button').click();
      await waitFor(() => isolate.hasAttribute('active'), 3000, 'isolated');
      // Genomskinligt keeps the marked alone and shows the rest faint.
      const ghosts = () => Number(canvas.getAttribute('data-model-ghosts') || 0); const ghost = root.querySelector('[data-model-ghost] button');
      assert.equal(ghosts(), 0, 'the rest hidden'); ghost.click();
      await waitFor(() => ghosts() > 0, 3000, 'the rest see-through'); assert.ok(isolate.hasAttribute('active'), 'still the marked alone');
      ghost.click(); await waitFor(() => ghosts() === 0, 3000, 'hidden again');
      root.querySelector('[data-model-zoom-marked] button').click();
      // The camera stays where it is when the rest comes back (G295).
      const stood = JSON.stringify(/** @type {any} */ (root.querySelector('.dm-model-host'))._dmModel.view());
      isolate.querySelector('button').click();
      await waitFor(() => !isolate.hasAttribute('active'), 3000, 'shown again');
      assert.equal(JSON.stringify(/** @type {any} */ (root.querySelector('.dm-model-host'))._dmModel.view()), stood);
      cube.querySelector('[data-view="top"]').click();
      return 'ok';
    } finally {
      root.remove();
      draw.clearCache();
    }
  }, 120000);

  test('navigation: a section box cuts the drawing and the picking, travels with the view and goes into BCF', async (assert) => {
    const box = { min: [0, -2, 0], max: [10, 3, 2.5] };
    const planes = draw.boxPlanes(box);
    assert.equal(planes.length, 6);
    assert.deepEqual(planes[0], { location: [0, 0.5, 1.25], direction: [-1, 0, 0] }, 'the side below the box is cut away');
    assert.deepEqual(draw.boxOfPlanes(planes, { min: [-9, -9, -9], max: [9, 9, 9] }), box, 'the box back from its planes');
    assert.deepEqual(draw.boxOfPlanes([planes[5]], { min: [-9, -9, -9], max: [9, 9, 9] }), { min: [-9, -9, -9], max: [9, 9, 2.5] }, 'one plane, the rest from the bounds');
    assert.equal(draw.boxOfPlanes([{ location: [0, 0, 0], direction: [1, 1, 0] }], box), null, 'a plane at an angle is no box');
    let saved = null;
    await withView(async (hd) => {
      hd.standardView('front');
      const hits = () => { let n = 0; for (let fx = 0.1; fx < 0.95; fx += 0.1) for (let fy = 0.1; fy < 0.95; fy += 0.1) if (hd.pickAt(800 * fx, 500 * fy)) n++; return n; };
      const before = hits();
      assert.ok(before > 0, 'something to pick: ' + before);
      const b = hd.boundsIfc();
      assert.ok(b.max[2] > b.min[2] && b.max[0] > b.min[0], 'the bounds in the model\'s coordinates');
      // A box that ends below the model cuts everything away.
      assert.equal(hd.setSection(draw.boxPlanes({ min: [b.min[0] - 1, b.min[1] - 1, b.min[2] - 10], max: [b.max[0] + 1, b.max[1] + 1, b.min[2] - 5] })), 6);
      assert.equal(hits(), 0, 'nothing is picked through a section that hides it');
      assert.equal(hd.view().section.length, 6, 'the view carries the section');
      saved = hd.view();
      // The lower half kept: fewer hits than without the section.
      hd.setSection(draw.boxPlanes({ min: [b.min[0] - 1, b.min[1] - 1, b.min[2] - 1], max: [b.max[0] + 1, b.max[1] + 1, (b.min[2] + b.max[2]) / 2] }));
      const half = hits();
      assert.ok(half > 0 && half <= before, `the lower half: ${half} of ${before}`);
      assert.equal(hd.setSection([]), 0);
      assert.equal(hits(), before, 'without the section everything is there again');
      assert.equal(hd.view().section, undefined);
      // A viewpoint with clipping planes cuts; one without takes the cut away.
      const vp = bcfXml.cameraOfView(Object.assign({}, saved, { position: hd.toIfc(saved.position), target: hd.toIfc(saved.target) }), { worldUp: [0, 0, 1] });
      vp.clipping_planes = saved.section.map((c) => ({ location: { x: c.location[0], y: c.location[1], z: c.location[2] }, direction: { x: c.direction[0], y: c.direction[1], z: c.direction[2] } }));
      assert.ok(hd.setViewpoint(vp));
      assert.equal(hd.section().length, 6, 'the viewpoint\'s section');
      delete vp.clipping_planes;
      hd.setViewpoint(vp);
      assert.equal(hd.section().length, 0, 'a viewpoint without planes shows everything');
    });
    // A saved view draws with its section.
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed; left:0; top:0; width:800px; height:500px;';
    document.body.appendChild(host);
    try {
      const told = [];
      const hd = await draw.render(host, { datasetId: modelId, view: saved }, { onSection: (list) => told.push(list.length) });
      assert.equal(hd.section().length, 6, 'the saved section');
      assert.deepEqual(told, [6]);
      hd.destroy();
    } finally { host.remove(); }
    // BCF files write and read the planes.
    const camera = { camera_view_point: { x: 10, y: 2, z: 5 }, camera_direction: { x: -1, y: 0, z: 0 }, camera_up_vector: { x: 0, y: 0, z: 1 }, field_of_view: 45, aspect_ratio: 1.6 };
    const clip = [{ location: { x: 1, y: 2, z: 3 }, direction: { x: 0, y: 0, z: 1 } }];
    const xml = bcfXml.viewpointXml({ guid: 'a', perspective_camera: camera, clipping_planes: clip });
    assert.ok(xml.indexOf('<ClippingPlanes>') > xml.indexOf('</PerspectiveCamera>'), 'after the camera, as the schema has it');
    const items = [{ topic: { guid: 'c1d2e3f4-0000-4000-8000-0000000000a1', title: 'Snitt' }, comments: [], viewpoints: [{ viewpoint: { guid: 'c1d2e3f4-0000-4000-8000-0000000000a2', perspective_camera: camera, clipping_planes: clip, components: { selection: [] } } }] }];
    const written = await bcfXml.write(items, { projectName: 'Projektet' });
    const read = await bcfXml.read(await written.arrayBuffer());
    assert.deepEqual(read.viewpoints[0].clipping_planes, clip, 'the planes come back');
    const invalid = await D.require('tests/bcf-schema-check').checkBlob(written);
    if (invalid) assert.deepEqual(invalid, [], 'valid BCF 3.0');
    return 'ok';
  }, 60000);

  test('navigation: the panel Snitt in Bearbeta cuts at a storey and takes the section away', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const id = await theModel();
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'dataset in the store');
      shell.store.set({ selectedId: id });
      shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      const btn = root.querySelector('[data-model-section]');
      btn.querySelector('button').click();
      const panel = await waitFor(() => root.querySelector('.dm-right [data-model-section-panel]'), 5000, 'the panel');
      assert.ok(!btn.hasAttribute('active'), 'opening the panel cuts nothing');
      const z = panel.querySelector('[data-model-section-to-z]');
      assert.ok(z && panel.querySelector('[data-model-section-from-x]'), 'two sliders per axis');
      /** @type {any} */ (z).value = '50';
      z.querySelector('input').dispatchEvent(new Event('input', { bubbles: true }));
      assert.ok(btn.hasAttribute('active'), 'a slider cuts');
      const storey = panel.querySelector('[data-model-section-storey]');
      if (storey) {
        const opts = Array.from(storey.querySelectorAll('option')).map((o) => o.value).filter(Boolean);
        assert.ok(opts.length > 0, 'the storeys to cut at');
        /** @type {any} */ (storey).value = opts[0];
        storey.dispatchEvent(new Event('change', { bubbles: true }));
        await waitFor(() => root.querySelector('.dm-right [data-model-section-panel]') !== panel, 5000, 'the panel drawn again');
        const again = () => /** @type {any} */ (root.querySelector('.dm-right [data-model-section-storey]')); assert.equal(again().value, opts[0], 'the storey cut at stays chosen (G296)');
        const low = root.querySelector('.dm-right [data-model-section-from-x]'); /** @type {any} */ (low).value = '20'; low.querySelector('input').dispatchEvent(new Event('input', { bubbles: true }));
        assert.equal(again().value, '', 'until the box is changed');
      }
      root.querySelector('[data-model-section-clear] button').click();
      await waitFor(() => !btn.hasAttribute('active'), 3000, 'the section taken away');
      return 'ok';
    } finally {
      root.remove();
      draw.clearCache();
    }
  }, 120000);

  test('navigation: a DXF drawing zooms to its rows, pinches and follows the keys', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = await imports.run(fixtures.dxfFile(), { format: 'model' }, null, 'Navigeringsritning');
      created.push(meta.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'drawing in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('bearbeta');
      const svg = await waitFor(() => root.querySelector('.dm-dxf-svg'), 8000, 'the drawing');
      const host = root.querySelector('.dm-dxf-host');
      const vb = () => svg.getAttribute('viewBox').split(/\s+/).map(Number);
      const home = vb();
      assert.equal(host.tabIndex, 0, 'the drawing can have focus');
      const key = (k) => host.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
      key('+');
      assert.ok(vb()[2] < home[2] * 0.9, '+ comes closer');
      key('ArrowLeft');
      const left = vb();
      key('ArrowRight');
      assert.ok(vb()[0] > left[0], 'the arrows move');
      key('Home');
      assert.deepEqual(vb(), home, 'Home shows all');
      // Two pointers that spread zoom in about their middle.
      const r = host.getBoundingClientRect();
      const at = (id, x, type) => host.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, clientX: r.left + x, clientY: r.top + r.height / 2 }));
      at(1, r.width * 0.45, 'pointerdown'); at(2, r.width * 0.55, 'pointerdown');
      at(2, r.width * 0.75, 'pointermove');
      at(1, r.width * 0.45, 'pointerup'); at(2, r.width * 0.75, 'pointerup');
      assert.ok(vb()[2] < home[2] * 0.8, 'a pinch zooms in: ' + vb()[2] + ' < ' + home[2]);
      key('Home');
      // A row in the table laid over the drawing (Lossa, F506 a) zooms to its object.
      /** @type {any} */ (await waitFor(() => root.querySelector('[data-table-loose]'), 8000, 'Lossa')).querySelector('button').click();
      const loosePanel = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('[data-table-floating]'), 5000, 'the table over the view'));
      const closeLoose = () => /** @type {any} */ (Array.from(loosePanel.querySelectorAll('.dm-floating-head dm-button')).pop()).querySelector('button').click();
      const row = await waitFor(() => loosePanel.querySelectorAll('[role="row"]')[1], 5000, 'a row');
      /** @type {any} */ (row.querySelector('[role="gridcell"], .dm-td') || row).click();
      await waitFor(() => vb()[2] < home[2] * 0.999 || vb()[0] !== home[0], 3000, 'the drawing zoomed to the object');
      closeLoose();
      key('Home');
      root.querySelector('[data-model-zoom-marked] button').click();
      assert.ok(JSON.stringify(vb()) !== JSON.stringify(home), 'Zooma till markerade zooms to the marked object');
      assert.ok(!root.querySelector('[data-model-ortho]') && !root.querySelector('dm-viewcube'), 'no 3D tools on a drawing');
      return 'ok';
    } finally { root.remove(); }
  }, 60000);

  test('navigation: every element under a point through the whole model, the nearest first, and every element a rectangle meets', async (assert) => {
    await withView(async (hd) => {
      hd.standardView('top');
      // Looking down, a point over a wall of the upper storey has the wall below it too (the walls are thin strips seen from above).
      let at = null;
      for (let fx = 0.02; fx < 0.99 && !at; fx += 0.02) for (let fy = 0.02; fy < 0.99 && !at; fy += 0.004) { const list = hd.elementsAt(800 * fx, 500 * fy); if (list.length >= 2) at = { x: 800 * fx, y: 500 * fy, list }; }
      assert.ok(at, 'a point with two elements or more under it');
      assert.equal(at.list[0].id, hd.pickAt(at.x, at.y), 'the nearest first, the one the click marks');
      const eye = hd.view().position;
      const dist = (p) => Math.hypot(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]);
      assert.ok(at.list.every((x, i) => i === 0 || dist(x.point) >= dist(at.list[i - 1].point) - 1e-6), 'nearer before farther');
      assert.deepEqual(hd.nearestFirst(at.list.slice().reverse()).map((x) => x.id), at.list.map((x) => x.id), 'the order kept from the camera');
      assert.ok(hd.elementsAt(1, 1).length === 0, 'nothing in the corner');
      // A small rectangle about the point has all of them; the whole view every element.
      const small = (await hd.elementsIn([at.x - 2, at.y - 2, at.x + 2, at.y + 2])).map((x) => x.id);
      assert.ok(at.list.every((x) => small.includes(x.id)), 'the rectangle about the point: ' + small.join());
      const all = (await hd.elementsIn([0, 0, 800, 500])).map((x) => x.id);
      assert.equal(all.length, hd.meshes.byElement.size, 'the whole view: every element drawn');
      assert.equal((await hd.elementsIn([0, 0, 3, 3])).length, 0, 'a corner: none');
      // Shown elements only.
      hd.setVisible([at.list[0].id]);
      assert.deepEqual(hd.elementsAt(at.x, at.y).map((x) => x.id), [at.list[0].id], 'what is hidden is not listed');
    });
    return 'ok';
  }, 60000);

  test('navigation: Bearbeta lists Utpekade och markerade under Markera, Markera med rektangel and Markera flera in the 3D view', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const id = await theModel();
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'dataset in the store');
      shell.store.set({ selectedId: id });
      shell.activate('bearbeta');
      const cube = await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the view cube');
      const canvas = /** @type {HTMLElement} */ (root.querySelector('.dm-model-canvas'));
      /** @type {any} */ (canvas).setPointerCapture = () => {}; /** @type {any} */ (canvas).releasePointerCapture = () => {};
      const right = /** @type {HTMLElement} */ (root.querySelector('.dm-right'));
      const stack = () => right.querySelector('[data-model-stack]');
      const listed = () => Array.from(right.querySelectorAll('[data-model-stack] [data-model-stack-element]')).map((li) => Number(li.getAttribute('data-model-stack-element')));
      const ticked = () => Array.from(right.querySelectorAll('[data-model-stack] [data-model-stack-element]')).filter((li) => /** @type {any} */ (li.querySelector('input')).checked).map((li) => Number(li.getAttribute('data-model-stack-element')));
      await waitFor(() => stack() && stack().getAttribute('data-model-stack') === '0', 5000, 'the list, empty');
      assert.ok(stack().textContent.includes(t('model.stack.empty.short')) && stack().getAttribute('title') === t('model.stack.empty'), 'one short line, how to fill it in its tip (B-151)');
      for (const tool of ['select', 'selectBox', 'selectMany', 'deselect']) assert.ok(root.querySelector(`[data-view-tool="${tool}"]`), 'the view bar has ' + tool);
      /** @type {any} */ (cube.querySelector('[data-view="top"]')).click();
      await wait(300);
      const box = canvas.getBoundingClientRect();
      const ev = (type, x, y, extra = {}) => canvas.dispatchEvent(new PointerEvent(type, Object.assign({ bubbles: true, clientX: box.left + x, clientY: box.top + y, pointerId: 1, button: 0, isPrimary: true }, extra)));
      const click = async (x, y, extra = {}) => { ev('pointerdown', x, y, extra); ev('pointerup', x, y, extra); await wait(250); };
      // Markera med rektangel: the next drag lists and marks every element it meets.
      /** @type {any} */ (root.querySelector('[data-view-tool="selectBox"] button') || root.querySelector('[data-view-tool="selectBox"]')).click();
      const hint = () => Array.from(document.querySelectorAll('.dm-toast')).some((x) => x.textContent.includes(t('model.select.box.on')));
      assert.ok(canvas.hasAttribute('data-model-box-mode') && hint(), 'the rectangle on, with how to draw it');
      ev('pointerdown', 2, 2); ev('pointermove', box.width - 2, box.height - 2); ev('pointerup', box.width - 2, box.height - 2);
      await waitFor(() => stack().getAttribute('data-model-stack-from') === 'box' && listed().length === 7, 8000, 'every element in the rectangle');
      assert.deepEqual(ticked().sort(), listed().sort(), 'all marked');
      assert.equal(stack().getAttribute('data-model-picked'), '7');
      assert.ok(!canvas.hasAttribute('data-model-box-mode') && !hint(), 'and the mode ends, with its line');
      // Unticking lets one go; the list stays.
      const all = listed();
      /** @type {any} */ (right.querySelector(`[data-model-stack-element="${all[0]}"] input`)).click();
      await waitFor(() => ticked().length === 6 && listed().length === 7 && !ticked().includes(all[0]), 3000, 'one let go, the list kept');
      /** @type {any} */ (right.querySelector(`[data-model-stack-element="${all[0]}"] input`)).click();
      await waitFor(() => ticked().length === 7, 3000, 'and marked again');
      // Avmarkera clears the marked and the list.
      /** @type {any} */ (right.querySelector('[data-model-picked-clear] button') || right.querySelector('[data-model-picked-clear]')).click();
      await waitFor(() => stack().getAttribute('data-model-stack') === '0', 3000, 'the list empty');
      // A click: what lies under the point listed, the nearest marked.
      let at = null;
      for (let fx = 0.2; fx < 0.85 && !at; fx += 0.05) for (let fy = 0.2; fy < 0.85 && !at; fy += 0.05) { await click(box.width * fx, box.height * fy); if (listed().length) at = [box.width * fx, box.height * fy]; }
      assert.ok(at, 'a click on an element');
      const first = listed();
      assert.deepEqual(ticked(), [first[0]], 'the nearest marked');
      assert.equal(stack().getAttribute('data-model-stack-from'), 'point');
      // Markera flera: a click on another element adds it, and its list to the list.
      /** @type {any} */ (root.querySelector('[data-view-tool="selectMany"] button') || root.querySelector('[data-view-tool="selectMany"]')).click();
      let other = false;
      for (let fx = 0.2; fx < 0.85 && !other; fx += 0.05) for (let fy = 0.2; fy < 0.85 && !other; fy += 0.05) {
        await click(box.width * fx, box.height * fy);
        if (ticked().length === 2) other = true;
        else if (!ticked().length) await click(at[0], at[1]);
      }
      assert.ok(other, 'a second element added with Markera flera');
      assert.ok(first.every((id) => listed().includes(id)), 'the list kept and added to');
      // Several elements opened from elsewhere (a control point, a clash): all of them marked in the list too.
      const pair = first.slice(0, 1).concat(all.filter((x) => x !== first[0]).slice(0, 1));
      shell.activate('hantera');
      shell.store.set({ openElement: { datasetId: id, id: pair[0], ids: pair } });
      shell.activate('bearbeta');
      await waitFor(() => right.querySelector('[data-model-stack]') && ticked().length === 2, 30000, 'both marked');
      assert.deepEqual(ticked().sort(), pair.slice().sort());
      // A dimension of the model is no row of the table: listed by its class and name, not by its number.
      const house = await imports.run(D.require('tests/fixtures/drawing-house').ifcFile({ dimension: true }), { format: 'model' }, null, 'Måttsatt hus');
      created.push(house.id);
      const read = await D.require('data/ifc-step').plan((await D.require('data/model').original(house.id)).bytes);
      const dim = read.storeys.flatMap((x) => x.dimensions || [])[0].id;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === house.id), 5000, 'the house in the store');
      shell.activate('hantera');
      shell.store.set({ selectedId: house.id, openElement: { datasetId: house.id, id: dim, ids: [dim] } });
      shell.activate('bearbeta');
      await waitFor(() => { const li = right.querySelector(`[data-model-stack-element="${dim}"]`); return li && li.textContent.includes('IfcAnnotation · Bredd'); }, 30000, 'the dimension by its name');
      // Nor is a line drawn as a tube: it has its class and name from the file (G756).
      const road = await imports.run(new File([D.require('tests/fixtures/road-fixture').text(1)], 'vag.ifc'), { format: 'model' }, null, 'Väg med linje');
      created.push(road.id); await waitFor(() => shell.store.get().datasets.some((d) => d.id === road.id), 5000, 'the road in the store');
      shell.activate('hantera'); shell.store.set({ selectedId: road.id, openElement: { datasetId: road.id, id: 46, ids: [46] } }); shell.activate('bearbeta');
      await waitFor(() => { const li = right.querySelector('[data-model-stack-element="46"]'); return li && li.textContent.includes('IfcAlignment · Infart'); }, 30000, 'the line by its name');
      return 'ok';
    } finally {
      root.remove();
      draw.clearCache();
    }
  }, 180000);

  test('navigation: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    created.length = 0;
    modelId = null;
    return 'ok';
  });
})();

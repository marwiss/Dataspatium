// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Passa in med punkter (P-222, data/photo-fit, ui/kinds/photo-fit): the camera out of three points and of more, with clicks a
 * little off, a lens the photo tells wrongly, points in line, and the clicks in the photo and the model in Kontrollera.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const camera = D.require('data/photo-camera');
  const near = (a, b, eps) => Math.abs(a - b) <= eps;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const PHOTO = { width: 4000, height: 3000 };
  const TRUE = { x: 2.4, y: -6.2, z: 1.75, heading: 12, tilt: 4, roll: 2.5, fov: 53 };
  /** Where a camera of a placement has a point, as shares of the photo. */
  function seen(p, X) {
    const a = p.heading * Math.PI / 180; const b = p.tilt * Math.PI / 180; const r = p.roll * Math.PI / 180;
    const dir = [Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b)]; const right = [Math.cos(a), -Math.sin(a), 0]; const level = [-Math.sin(a) * Math.sin(b), -Math.cos(a) * Math.sin(b), Math.cos(b)];
    const up = level.map((v, i) => v * Math.cos(r) + right[i] * Math.sin(r)); const side = right.map((v, i) => v * Math.cos(r) - level[i] * Math.sin(r));
    const d = [X[0] - p.x, X[1] - p.y, X[2] - p.z]; const dot = (u) => u[0] * d[0] + u[1] * d[1] + u[2] * d[2]; const high = 2 * Math.tan(p.fov * Math.PI / 360) * dot(dir);
    return [0.5 + dot(side) / (high * PHOTO.width / PHOTO.height), 0.5 - dot(up) / high];
  }
  /** Corners of a front, of a window in it and of something before it. */
  const CORNERS = [[0, 0, 0], [6, 0, 0], [6, 0, 2.7], [0, 0, 2.7], [3.4, -1.5, 0.9], [2.2, 0.3, 2.1]];
  const pairsOf = (p, corners, off = 0) => corners.map((at, i) => { const [u, v] = seen(p, at); return { at, uv: [u + off * Math.cos(i * 2.4), v + off * Math.sin(i * 2.4)] }; });
  /** Placed by hand on the plan: half a metre and some degrees wrong. */
  const HAND = { x: 2.9, y: -5.7, z: 1.6, heading: 7, tilt: 0, roll: 0, fov: 53 };

  test('photo fit: three corners give the camera nearest the one placed by hand, six the same with clicks a little off (P-222)', (assert) => {
    const { fit } = D.require('data/photo-fit');
    const three = fit(pairsOf(TRUE, [CORNERS[0], CORNERS[2], CORNERS[4]]), PHOTO, HAND);
    for (const k of ['x', 'y', 'z']) assert.ok(near(three[k], TRUE[k], 0.01), k + ': ' + JSON.stringify(three));
    for (const k of ['heading', 'tilt', 'roll', 'fov']) assert.ok(near(three[k], TRUE[k], 0.1), k + ': ' + JSON.stringify(three));
    assert.ok(three.rms < 1e-4);
    const six = fit(pairsOf(TRUE, CORNERS, 0.001), Object.assign({ trust: 0.04 }, PHOTO), HAND);
    for (const k of ['x', 'y', 'z']) assert.ok(near(six[k], TRUE[k], 0.12), k + ': ' + JSON.stringify(six));
    for (const k of ['heading', 'tilt', 'roll']) assert.ok(near(six[k], TRUE[k], 0.7), k + ': ' + JSON.stringify(six));
    assert.ok(six.misses.length === 6 && six.rms < 0.002, 'what it misses by: ' + six.rms);
    // The placement is what the BCF camera is made of: the corner falls where the photo has it.
    const c = camera.cameraOf({ x: three.x, y: three.y, floor: 0, eye: three.z, heading: three.heading, tilt: three.tilt, roll: three.roll, fov: three.fov, aspect: 4 / 3 });
    assert.ok(near(c.camera_view_point.z, 1.75, 0.01) && c.camera_up_vector.x > 0.02, JSON.stringify(c));
  });

  test('photo fit: a lens the photo tells wrongly is found with enough corners, a wrong corner is pointed out, and points in line are refused (P-222)', (assert) => {
    const { fit } = D.require('data/photo-fit');
    const lens = fit(pairsOf(TRUE, CORNERS), PHOTO, Object.assign({}, HAND, { fov: 60 }));
    assert.ok(near(lens.fov, TRUE.fov, 1.5) && near(lens.y, TRUE.y, 0.3), JSON.stringify(lens));
    const wrong = pairsOf(TRUE, CORNERS); wrong[1].uv = [wrong[1].uv[0] - 0.08, wrong[1].uv[1] + 0.05];
    const got = fit(wrong, Object.assign({ trust: 0.04 }, PHOTO), HAND);
    assert.equal(got.misses.indexOf(Math.max(...got.misses)), 1, JSON.stringify(got.misses)); assert.ok(got.rms > 0.01);
    const code = (pairs) => { try { fit(pairs, PHOTO, HAND); return ''; } catch (err) { return err.code; } };
    assert.equal(code(pairsOf(TRUE, [[0, 0, 0], [2, 0, 0], [5, 0, 0]])), 'line');
    assert.equal(code(pairsOf(TRUE, CORNERS.slice(0, 2))), 'few');
  });

  test('photo fit: points in one plane are said to be so, and a camera under the floor is warned of (K25)', async (assert) => {
    const fitting = D.require('data/photo-fit'); const window = [[1, 0, 0.9], [2.2, 0, 0.9], [2.2, 0, 2.1], [1, 0, 2.1]];
    assert.ok(fitting.inPlane(window) && fitting.inPlane([[0, 0, 0], [3, 3, 0], [3, 3, 2], [0, 0, 2]]) && !fitting.inPlane(CORNERS) && !fitting.inPlane(window.concat([[1, -0.4, 0.9]])) && !fitting.inPlane(window.slice(0, 3)), 'a wall at any angle, not what stands before it, and not three points alone');
    const cam = { x: 0, y: -5, floor: 3, eye: 1.6, heading: 0, tilt: 0, roll: 0, fov: 53 };
    const tool = D.require('ui/kinds/photo-fit').create({ photo: Object.assign({ exif: null, lens: { fov: 53 } }, PHOTO), cam: () => cam, view: () => null, apply: () => {}, begin: () => {}, floorName: () => 'Plan 1' });
    const at = (/** @type {string} */ sel) => tool.panel.querySelector(sel);
    tool.state.on = true; tool.state.pairs = pairsOf(TRUE, window); tool.moved();
    assert.ok(at('[data-photo-fit-flat]') && !at('[data-photo-fit-under]'), tool.panel.textContent);
    cam.eye = -0.66; tool.moved();
    assert.equal(at('[data-photo-fit-under]').textContent, t('photo.fit.under', { gap: D.require('ui/i18n').formatNumber(0.66), storey: 'Plan 1' }));
    tool.state.pairs = pairsOf(TRUE, CORNERS); cam.eye = 1.6; tool.moved();
    assert.ok(!at('[data-photo-fit-flat]') && !at('[data-photo-fit-under]'), 'nothing to doubt');
    return 'ok';
  });

  test('photo fit: in Kontrollera corners clicked in the photo and in the model move the camera to where the photo was taken (P-222)', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:1000px; z-index:9000; background:white;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root); let model = null;
    try {
      model = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Passahuset');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === model.id), 5000, 'the model');
      shell.store.set({ selectedId: model.id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'photo');
      card.querySelector('[data-photo-open] button').click();
      const view = await waitFor(() => shell.modes.get('kontrollera').photo, 3000, 'the placement');
      const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 300;
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
      await view.usePhoto(new File([blob], 'hus.jpg', { type: 'image/jpeg' }));
      const hd = await waitFor(() => view.view, 20000, 'the model beside the photo');
      // The whole model from the south, a little askew: that is where the photo was taken.
      const box = hd.boundsIfc(Array.from(hd.meshes.byElement.keys())); const mid = [0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2); const far = 1.6 * Math.hypot(...[0, 1, 2].map((k) => box.max[k] - box.min[k]));
      const fov = view.state.photo.lens.fov;
      const taken = { x: mid[0] - far * Math.sin(0.4), y: mid[1] - far * Math.cos(0.4), z: mid[2] + far * 0.3, heading: 0.4 * 180 / Math.PI, tilt: -Math.atan(0.3) * 180 / Math.PI, roll: 0, fov };
      const floor = view.state.cam.floor;
      Object.assign(view.state.cam, { x: taken.x + 0.4, y: taken.y - 0.3, eye: taken.z - floor, heading: taken.heading, tilt: taken.tilt }); view.set({ heading: taken.heading + 2 });
      const button = (sel) => /** @type {HTMLElement} */ (root.querySelector(`.dm-center ${sel} button`)).click();
      button('[data-photo-fit-on]');
      const step = () => root.querySelector('.dm-center [data-photo-fit-step]').getAttribute('data-photo-fit-step');
      const layer = (which) => /** @type {HTMLElement} */ (root.querySelector(`.dm-center [data-photo-marks="${which}"]`));
      layer('photo').scrollIntoView({ block: 'center' });
      const press = (which, x, y) => { const b = layer(which).getBoundingClientRect(); layer(which).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: b.left + x, clientY: b.top + y, pointerId: 1 })); };
      // Corners the model shows: those of the elements' boxes that a click meets.
      const corners = [];
      for (const id of hd.meshes.byElement.keys()) {
        const e = hd.boundsIfc([id]);
        for (let i = 0; i < 8; i++) {
          const q = [i & 1 ? e.max[0] : e.min[0], i & 2 ? e.max[1] : e.min[1], i & 4 ? e.max[2] : e.min[2]]; const [x, y] = hd.screenOf(q); const hit = hd.snapIn3d(x, y);
          if (hit && hit.kind === 'corner' && Math.hypot(...q.map((v, k) => v - hit.at[k])) < 0.01 && !corners.some((c) => Math.hypot(...c.map((v, k) => v - q[k])) < 0.05)) corners.push(q);
        }
      }
      assert.ok(corners.length >= 4, 'corners seen: ' + corners.length);
      // Four that lie far from each other.
      const chosen = [corners[0]]; while (chosen.length < 4) chosen.push(corners.slice().sort((a, b) => { const apart = (c) => Math.min(...chosen.map((q) => Math.hypot(...c.map((v, k) => v - q[k])))); return apart(b) - apart(a); })[0]);
      assert.equal(step(), 'photo');
      press('model', 5, 5); assert.equal(root.querySelector('.dm-center [data-photo-fit-said]').textContent, t('photo.fit.first'));
      for (const c of chosen) {
        const uv = seen(taken, c); const b = layer('photo').getBoundingClientRect(); press('photo', uv[0] * b.width, uv[1] * b.height); assert.equal(step(), 'model');
        const n = view.fit.state.pairs.length; const [x, y] = hd.screenOf(c); press('model', x, y);
        assert.equal(view.fit.state.pairs.length, n + 1, 'the corner is met in the model'); assert.ok(Math.hypot(...c.map((v, k) => v - view.fit.state.pairs[n].at[k])) < 0.02, 'and is the same corner');
      }
      const c = view.state.cam;
      assert.ok(Math.hypot(c.x - taken.x, c.y - taken.y, c.floor + c.eye - taken.z) < far * 0.02, 'the camera stands where the photo was taken: ' + JSON.stringify([c, taken]));
      assert.ok(near(c.heading, taken.heading, 1) && view.state.from.place === 'solved' && view.state.placed);
      assert.equal(root.querySelectorAll('.dm-center [data-photo-marks="model"] [data-photo-mark]').length, 4);
      button('[data-photo-fit-undo]'); assert.equal(view.fit.state.pairs.length, 3); assert.equal(root.querySelector('.dm-center [data-photo-fit-said]').textContent, t('photo.fit.three'));
      button('[data-photo-fit-on]'); assert.ok(layer('photo').hidden && layer('model').hidden, 'the marks go with the tool');
    } finally {
      if (model) await D.require('data/datasets').remove(model.id).catch(() => {});
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
  });
})();

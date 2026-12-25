// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Åk längs linje (P-1946): the place after some seconds, the look, the way back and the offset in a curve (viz/line-drive), the ride
 * that stops for less motion, and the strip in Rita on a made-up road (tests/fixtures/road-fixture), with a film of it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const load = () => D.ensure(['ai', 'draw'], () => [D.require('viz/line-drive'), D.require('data/alignment')]);
  /** 100 m straight to the east from (10, 20), then a left curve of radius 50 for 60 m; 5 m up at first and rising 4 %, ending 10 m before the line does. */
  const ROAD = { horizontal: [{ type: 'LINE', x: 10, y: 20, direction: 0, length: 100, k0: 0, k1: 0 }, { type: 'CIRCULARARC', x: 110, y: 20, direction: 0, length: 60, k0: 1 / 50, k1: 1 / 50 }],
    vertical: [{ type: 'CONSTANTGRADIENT', from: 0, length: 150, height: 5, g0: 0.04, g1: 0.04 }], cant: [], referents: [{ at: 0, station: 1000 }], frame: null };
  const near = (a, b, tol = 1e-3) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } }

  test('line drive: the eye stands at its height and side along the line and looks the way it goes, also backwards and in a curve (P-1946)', async (assert) => {
    const [drive, alignment] = await load(); const line = alignment.lineOf(ROAD); const flat = Math.hypot(1, 0.04);
    const a = drive.poseOf(line, 50, { eye: 1.1 });
    assert.ok(near(a.eye, [60, 20, 8.1]) && near(a.look, [1 / flat, 0, 0.04 / flat]) && a.station === 1050, JSON.stringify(a));
    const back = drive.poseOf(line, 50, { eye: 1.1, back: true }); assert.ok(near(back.eye, a.eye) && near(back.look, a.look.map((v) => -v)), 'the same place, the other way');
    assert.ok(near(drive.poseOf(line, 50, { left: 2 }).eye, [60, 22, 7]), 'left of a line to the east is north');
    // The curve's centre is (110, 70): 2 m to the left is on a radius of 48, 3 m to the right on 53, and the look is square to the radius.
    for (const [left, r] of [[2, 48], [-3, 53]]) {
      const p = drive.poseOf(line, 130, { left }); const out = [p.eye[0] - 110, p.eye[1] - 70];
      assert.ok(Math.abs(Math.hypot(out[0], out[1]) - r) < 1e-3 && Math.abs(out[0] * p.look[0] + out[1] * p.look[1]) < 1e-2, `${left}: ${JSON.stringify(p)}`);
    }
    // Past the profile's end the height there holds, and the ends of the line are places too.
    assert.ok(Math.abs(drive.poseOf(line, 160).eye[2] - 11) < 1e-3 && Math.abs(drive.poseOf(line, 0).eye[2] - 5) < 1e-3 && drive.poseOf(line, 999).d === 160);
    assert.equal(drive.poseOf(alignment.lineOf(Object.assign({}, ROAD, { vertical: [] })), 10, { eye: 2 }).eye[2], 2, 'without a profile from zero');
    return 'ok';
  });

  test('line drive: after t seconds it is v·t along the line, it ends where the line does, and stands still for less motion (P-1946)', async (assert) => {
    const [drive] = await load(); const s = { back: false, calm: false, d: -1, stops: 0 };
    const ride = drive.create({ length: () => 160, speed: () => 20, back: () => s.back, onMove: (d) => { s.d = d; }, onStop: () => { s.stops++; }, calm: () => s.calm });
    ride.goTo(0); for (let i = 0; i < 30; i++) ride.step(0.1); assert.ok(Math.abs(s.d - 60) < 1e-9, String(s.d));
    assert.equal(ride.step(10), false, 'no further than the end'); assert.equal(s.d, 160);
    s.back = true; ride.step(2); assert.equal(s.d, 120, 'backwards');
    s.calm = true; assert.deepEqual([ride.play(), ride.playing(), s.d], [false, false, 120], 'it does not start');
    s.calm = false; assert.ok(ride.play()); await waitFor(() => s.d < 120, 3000, 'it goes'); s.calm = true; await waitFor(() => !ride.playing(), 3000, 'it stops'); const at = s.d; await new Promise((r) => setTimeout(r, 60)); assert.deepEqual([s.d, s.stops], [at, 1]);
    // The film: ten pictures a second, the whole line, and told when it has to go faster.
    const film = drive.filmOf(160, 20, { rate: 10, most: 600 }); assert.deepEqual([film.steps.length, film.steps[1], film.steps[80], film.faster], [81, 2, 160, 1]);
    const long = drive.filmOf(20000, 20, { rate: 10, most: 600, back: true }); assert.ok(long.steps.length === 600 && long.steps[0] === 20000 && long.steps[599] === 0 && Math.abs(long.faster - 16.7) < 0.1, String(long.faster));
    return 'ok';
  });

  test('line drive: Åk längs linje in the 3D view\'s menu rides along the road\'s alignment, shows the station and is recorded (P-1946)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = []; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000;'; document.body.appendChild(root);
    const media = globalThis.matchMedia; let calm = false;
    // The person's wish for less motion, as the test says it.
    globalThis.matchMedia = /** @type {any} */ ((q) => (/reduced-motion: reduce/.test(q) ? { matches: calm, addEventListener() {}, removeEventListener() {} } : media.call(globalThis, q)));
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const text = D.require('tests/fixtures/road-fixture').text(1); const q = (sel) => /** @type {any} */ (root.querySelector(sel));
      const ds = await D.require('io/import').run(new File([text], 'vagen.ifc'), { format: 'model' }, null, 'Infarten'); made.push(ds.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store');
      shell.store.set({ selectedId: ds.id }); shell.activate('rita');
      const canvas = await waitFor(() => q('.dm-model-canvas'), 60000, 'the model drawn');
      const menu = await waitFor(() => q('[data-model-nav]'), 10000, 'the menu of the moves'); const entry = () => menu.items().find((x) => x.id === 'nav-line'); assert.ok(entry(), 'Åk längs linje is in the menu');
      // The canvas stands in the page before the view is handed over; until then every way to move is off.
      const item = await waitFor(() => { const x = entry(); return x && !x.disabled && x; }, 60000, 'Åk längs linje to be on');
      assert.ok(item.tip); item.onSelect();
      const strip = await waitFor(() => { const el = q('[data-linedrive]'); return el && el.getAttribute('data-at') === '0' && el; }, 60000, 'the ride at its start');
      const said = () => q('[data-linedrive-at]').textContent; const over = q('[data-linedrive-over]'); const press = (k) => q(`[data-linedrive-${k}] button`).click();
      assert.ok(over.textContent === said() && over.parentElement.contains(canvas) && said().includes('0/000'), said());
      assert.equal(strip.querySelectorAll('dm-button button:not([data-tip])').length, 0, 'tips on every button');
      press('next'); assert.equal(strip.getAttribute('data-at'), '10'); press('previous'); assert.equal(strip.getAttribute('data-at'), '0');
      const field = async (k, v) => { const el = q(`[data-linedrive-field="${k}"]`); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      await field('speed', '900'); assert.equal(q('[data-linedrive-field="speed"]').value, '400', 'within its limits'); await field('speed', '50');
      press('play'); await waitFor(() => Number(strip.getAttribute('data-at')) > 1, 20000, 'it rides'); assert.ok(strip.hasAttribute('data-playing'));
      // A made-up pointer cannot be captured.
      canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {};
      canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7, button: 0, clientX: 300, clientY: 300 })); canvas.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 7 }));
      assert.ok(!strip.hasAttribute('data-playing'), 'a press in the view stops it');
      calm = true; const at = strip.getAttribute('data-at'); press('play'); await new Promise((r) => setTimeout(r, 100));
      assert.deepEqual([strip.getAttribute('data-at'), strip.hasAttribute('data-playing'), q('[data-linedrive-note]').textContent], [at, false, t('linedrive.calm')]); calm = false;
      // The film, as pictures: 85 m at 400 km/h is eight steps.
      await field('speed', '400'); press('film'); await waitFor(() => q('[data-film-field="as"]') || q('[data-film-none]'), 20000, 'the film form');
      assert.ok(!q('[data-film-field="by"]') && !q('[data-film-field="pace"]'), 'nothing about days');
      const fold = q('[data-linedrive-choices]'); assert.ok(fold && !fold.hasAttribute('data-open') && fold.textContent.includes('400 km/h'), 'the ride\'s choices are folded under their own words (G693)');
      assert.ok(strip.getBoundingClientRect().height <= strip.parentElement.getBoundingClientRect().height * 0.46, `the view keeps the larger half: ${strip.getBoundingClientRect().height} of ${strip.parentElement.getBoundingClientRect().height}`);
      const as = q('[data-film-field="as"]'); if (as) { as.value = 'pictures'; as.dispatchEvent(new Event('change', { bubbles: true })); }
      press_('[data-film-record]'); const done = await waitFor(() => q('[data-film-made]') || (q('[data-film-error]') && q('[data-film-error]').textContent && q('[data-film-error]')), 60000, 'the pictures');
      assert.equal(done.getAttribute('data-film-made'), 'zip', done.textContent);
      press('close'); await waitFor(() => !q('[data-linedrive]') && !q('[data-linedrive-over]'), 3000, 'the strip and the station gone');
      return 'ok';
      function press_(sel) { q(sel + ' button').click(); }
    } finally {
      globalThis.matchMedia = media; root.remove(); D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
  }, 180000);
})();

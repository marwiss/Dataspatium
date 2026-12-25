// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Film mellan vyer (P-2445): the times of a film, the camera's way between two saved views (viz/view-film), and the strip in Rita that
 * looks at the film, stops for a press in the view, takes a view in between and makes the pictures (ui/bearbeta/view-film-view).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const load = () => D.ensure(['ai', 'draw'], () => D.require('viz/view-film'));
  const xyz = (v) => ({ x: v[0], y: v[1], z: v[2] }); const RAD = Math.PI / 180;
  const seen = (at, dir, fov = 45) => ({ perspective_camera: { camera_view_point: xyz(at), camera_direction: xyz(dir), camera_up_vector: xyz([0, 0, 1]), field_of_view: fov } });
  const flat = (at, dir, height) => ({ orthogonal_camera: { camera_view_point: xyz(at), camera_direction: xyz(dir), camera_up_vector: xyz([0, 0, 1]), view_to_world_scale: height } });
  const near = (a, b, tol = 1e-6) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
  const BOX = { min: [-5, -5, 0], max: [5, 5, 6] };
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } }

  test('view film: each view stands its time, the way between takes its own, and the last has no way on (P-2445)', async (assert) => {
    const film = await load(); const line = film.timeline([{ hold: 2, travel: 4 }, { hold: 0, travel: 0 }, { hold: 1, travel: 9 }]);
    assert.deepEqual([line.length, line.starts], [7, [0, 6, 6]]);
    assert.deepEqual([0, 2, 4, 6, 7, 99].map((x) => line.at(x)), [{ i: 0, u: 0 }, { i: 0, u: 0 }, { i: 0, u: 0.5 }, { i: 2, u: 0 }, { i: 2, u: 0 }, { i: 2, u: 0 }], 'a view without any time is passed');
    assert.equal(film.timeline([]).length, 0);
    assert.deepEqual([film.rateOf(10, 600), film.rateOf(1000, 600)], [20, 5]); assert.ok(film.rateOf(60, 600) * 60 <= 599.001, 'a minute fits within the most pictures');
    assert.deepEqual([film.ease(0), film.ease(0.5), film.ease(1), film.ease(2)], [0, 0.5, 1, 1]); assert.ok(film.ease(0.1) < 0.05, 'it starts slowly');
    return 'ok';
  });

  test('view film: the camera turns the shortest way, on the spot, round what both views look at, and straight else (P-2445)', async (assert) => {
    const film = await load(); const cam = (vp) => film.cameraOf(vp, BOX); const at = (deg) => [Math.cos(deg * RAD), Math.sin(deg * RAD), 0];
    assert.ok(Math.abs(film.turnOf(350 * RAD, 10 * RAD) - 20 * RAD) < 1e-9 && Math.abs(film.turnOf(-170 * RAD, 170 * RAD) + 20 * RAD) < 1e-9);
    const spot = film.between(cam(seen([1, 2, 3], at(350))), cam(seen([1, 2, 3], at(10), 65)));
    const mid = spot(0.5); assert.ok(near(mid.at, [1, 2, 3]) && near(mid.dir, [1, 0, 0]) && Math.abs(mid.fov - 55) < 1e-9, 'turned on the spot, the angle half way: ' + JSON.stringify(mid));
    // From the south and from the east, both towards the middle: a quarter round it, not through it.
    const round = film.between(cam(seen([0, -20, 3], [0, 1, 0])), cam(seen([20, 0, 3], [-1, 0, 0])));
    for (const u of [0, 0.25, 0.5, 0.8, 1]) { const p = round(u); assert.ok(Math.abs(Math.hypot(p.at[0], p.at[1]) - 20) < 1e-6 && Math.abs(p.at[2] - 3) < 1e-6, `${u}: ${p.at}`); }
    assert.ok(near(round(0).at, [0, -20, 3]) && near(round(1).at, [20, 0, 3]) && round(0.5).at[0] > 0 && round(0.5).at[1] < 0, 'by the south-east');
    const on = film.between(cam(seen([0, -20, 3], [0, 1, 0])), cam(seen([0, -10, 3], [0, 1, 0]))); assert.ok(near(on(0.5).at, [0, -15, 3]), 'straight ahead');
    assert.equal(film.cameraOf({ clipping_planes: [] }), null); assert.equal(film.cameraOf(null), null);
    return 'ok';
  });

  test('view film: between perspective and orthographic the size at the target goes evenly, and a person is left with a usual angle (P-2445)', async (assert) => {
    const film = await load(); const a = film.cameraOf(seen([0, -20, 3], [0, 1, 0]), BOX); const b = film.cameraOf(flat([0, 0, 30], [0, 0, -1], 40), BOX);
    const way = film.between(a, b); const size = (p) => film.heightOf(p.ahead, p.fov); const sizes = [0, 0.2, 0.4, 0.6, 0.8, 1].map((u) => size(way(u)));
    assert.ok(near(way(0).at, a.at, 1e-6) && Math.abs(sizes[5] - 40) < 1e-6 && sizes.every((v, i) => !i || v > sizes[i - 1]), String(sizes));
    assert.ok(way(1).fov === film.FLAT && near(way(1).dir, [0, 0, -1]) && way(1).near > 0 && way(0).near === 0, 'what lies behind the orthographic view is not drawn');
    const wide = film.widened(way(0.99)); assert.ok(wide.fov === 45 && Math.abs(size(wide) - size(way(0.99))) < 1e-6 && near(wide.at.map((v, k) => v + wide.dir[k] * wide.ahead), way(0.99).at.map((v, k) => v + way(0.99).dir[k] * way(0.99).ahead)), 'the same size at the same target');
    const usual = way(0); assert.equal(film.widened(usual), usual, 'a usual angle is left as it is');
    // Two orthographic views stay orthographic all the way.
    const c = film.cameraOf(flat([4, 0, 30], [0, 0, -1], 10), BOX); const plan = film.between(b, c)(0.5); assert.ok(Math.abs(plan.height - 20) < 1e-6 && Math.abs(plan.at[0] - 2) < 1e-6, JSON.stringify(plan));
    return 'ok';
  });

  test('view film: the strip plays the saved views, changes the section at the view, stops for a press, takes a view in between and makes pictures (P-2445)', async (assert) => {
    const datasets = D.require('data/datasets'); const made = []; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000;'; document.body.appendChild(root);
    const media = globalThis.matchMedia;
    // Less motion is wished for: a film that was asked for plays all the same.
    globalThis.matchMedia = /** @type {any} */ ((q) => (/reduced-motion: reduce/.test(q) ? { matches: true, addEventListener() {}, removeEventListener() {} } : media.call(globalThis, q)));
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const q = (sel) => /** @type {any} */ (root.querySelector(sel)); const press = (sel) => q(sel + ' button').click();
      const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/drawing-house').ifcText({})], 'huset.ifc'), { format: 'model' }, null, 'Huset'); made.push(ds.id);
      const cut = [{ location: xyz([0, 0, 1.5]), direction: xyz([0, 0, 1]) }]; const views = [['Framsidan', seen([6, -18, 6], [0, 0.95, -0.3])], ['Planen', Object.assign(flat([6, 3, 30], [0, 0, -1], 16), { clipping_planes: cut })], ['Baksidan', seen([6, 25, 6], [0, -0.95, -0.3], 60)]].map(([name, viewpoint]) => ({ name, viewpoint, hidden: [], colorBy: '', savedAt: '2026-12-25T10:00:00.000Z' }));
      await datasets.updateMeta(ds.id, { savedViews: views }, { quiet: true });
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store'); shell.store.set({ selectedId: ds.id }); shell.activate('rita');
      const canvas = await waitFor(() => q('.dm-model-canvas'), 60000, 'the model drawn'); await waitFor(() => { const m = q('[data-model-nav]'); const x = m && m.items().find((y) => y.id === 'nav-orbit'); return x && !x.disabled; }, 60000, 'the view handed over');
      press('[data-model-views-toggle]'); await waitFor(() => q('[data-model-views-film]'), 10000, 'the button among the saved views'); press('[data-model-views-film]');
      const strip = await waitFor(() => q('[data-viewfilm]') && q('[data-viewfilm-row]') && q('[data-viewfilm]'), 30000, 'the strip');
      const rows = () => Array.from(root.querySelectorAll('[data-viewfilm-row]')).map((x) => x.getAttribute('data-viewfilm-row')); const at = () => Number(strip.getAttribute('data-at')); const cuts = () => q('[data-model-section]').hasAttribute('active');
      assert.deepEqual(rows(), ['Framsidan', 'Planen', 'Baksidan']); assert.ok(!strip.hasAttribute('data-shown') && !strip.hasAttribute('data-playing'), 'nothing moves before it is asked for');
      assert.equal(strip.querySelectorAll('dm-button button:not([data-tip])').length, 0, 'tips on every button'); assert.equal(q('[data-viewfilm-note]').textContent, t('viewfilm.walls'));
      // The words of what is seen take the same room whatever they say, so that the slider and the strip stand still (P-2542).
      { const at2 = q('[data-viewfilm-at]'); const words = at2.textContent; const size = () => [q('[data-viewfilm-slider]').getBoundingClientRect().width, q('.dm-model-strip-time').getBoundingClientRect().height].map(Math.round); at2.textContent = 'A'; const short = size(); at2.textContent = 'Från gatan till Planlösningen'; assert.deepEqual(size(), short, 'the slider keeps its length'); at2.textContent = words;
        const [film, close] = ['[data-viewfilm-film]', '[data-viewfilm-close]'].map((s) => q(s).getBoundingClientRect()); assert.ok(Math.abs((film.top + film.bottom) - (close.top + close.bottom)) < 8, 'Spela in on the title\'s row'); }
      const slide = async (v) => { const x = q('[data-viewfilm-slider]'); x.value = String(v); x.dispatchEvent(new Event('input', { bubbles: true })); };
      // 2 s at the front, 4 s to the plan: its section comes when the plan is reached, not on the way.
      await slide(5.9); await waitFor(() => strip.getAttribute('data-shown') === 'Framsidan', 10000, 'on the way from the front'); assert.ok(!cuts(), 'uncut on the way');
      await slide(6); await waitFor(() => strip.getAttribute('data-shown') === 'Planen' && cuts(), 10000, 'the plan with its section');
      await slide(9); await new Promise((r) => setTimeout(r, 100)); assert.ok(cuts(), 'the section stays on the way from the plan');
      await slide(0); await waitFor(() => strip.getAttribute('data-shown') === 'Framsidan' && !cuts(), 10000, 'the front again');
      press('[data-viewfilm-play]'); await waitFor(() => at() > 2.2, 30000, 'it plays, also with less motion'); assert.ok(strip.hasAttribute('data-playing'));
      canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {};
      canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 7, button: 0, clientX: 300, clientY: 300 })); canvas.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 7 }));
      assert.ok(!strip.hasAttribute('data-playing'), 'a press in the view stops it');
      press('[data-viewfilm-here]'); await waitFor(() => rows().length === 4, 10000, 'the view in between'); assert.deepEqual(rows(), ['Framsidan', t('model.views.default', { n: 4 }), 'Planen', 'Baksidan']);
      const meta = async () => (await datasets.ensureOpen(ds.id)).meta; await waitFor(async () => ((await meta()).viewFilm || []).length === 4, 5000, 'kept with the model');
      assert.equal((await meta()).savedViews.length, 4, 'and among the saved views'); assert.deepEqual((await meta()).viewFilm.slice(0, 2).map((r) => r.travel), [2, 2], 'the time of the way shared');
      press('[data-viewfilm-row="Baksidan"] [data-viewfilm-up]'); assert.deepEqual(rows().slice(2), ['Baksidan', 'Planen']);
      press('[data-viewfilm-row="Baksidan"] [data-viewfilm-remove]'); press(`[data-viewfilm-row="${t('model.views.default', { n: 4 })}"] [data-viewfilm-remove]`); assert.deepEqual(rows(), ['Framsidan', 'Planen']);
      for (const [key, v] of [['hold', '0'], ['travel', '0.2']]) { const el = q(`[data-viewfilm-row="Framsidan"] [data-viewfilm-field="${key}"]`); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }
      { const el = q('[data-viewfilm-row="Planen"] [data-viewfilm-field="hold"]'); el.value = '0.1'; el.dispatchEvent(new Event('change', { bubbles: true })); }
      await waitFor(async () => JSON.stringify((await meta()).viewFilm.map((r) => [r.hold, r.travel])) === JSON.stringify([[0, 0.2], [0.1, 4]]), 5000, 'the times kept');
      press('[data-viewfilm-film]'); await waitFor(() => q('[data-film-field="as"]') || q('[data-film-none]'), 20000, 'the film form');
      assert.ok(q('[data-viewfilm-choices]') && !q('[data-viewfilm-choices]').hasAttribute('data-open') && !q('[data-film-field="by"]'), 'the choices folded, nothing about days');
      assert.ok(strip.getBoundingClientRect().height <= strip.parentElement.getBoundingClientRect().height * 0.46, 'the view keeps the larger half');
      const as = q('[data-film-field="as"]'); if (as) { as.value = 'pictures'; as.dispatchEvent(new Event('change', { bubbles: true })); }
      press('[data-film-record]'); const done = await waitFor(() => q('[data-film-made]') || (q('[data-film-error]') && q('[data-film-error]').textContent && q('[data-film-error]')), 60000, 'the pictures');
      assert.equal(done.getAttribute('data-film-made'), 'zip', done.textContent);
      press('[data-viewfilm-close]'); await waitFor(() => !q('[data-viewfilm]'), 3000, 'the strip gone');
      return 'ok';
    } finally {
      globalThis.matchMedia = media; root.remove(); D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
  }, 180000);
})();

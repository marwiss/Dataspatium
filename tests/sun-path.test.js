// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the sun's path (P-970, data/sun dayOf, viz/sun-path): the rise and set against published times, days without one, the arc
 * and its hours in the model's axes, the drawing over the model, the view from the sun, and Bearbeta's fields.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { withBoxes } = D.require('tests/fixtures/boxes');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const sunMod = () => D.ensure(['draw'], () => D.require('data/sun'));
  /** The minutes between a moment and a time of day in UTC. */
  const off = (/** @type {Date} */ when, /** @type {string} */ utc) => Math.abs(when.getTime() - new Date(utc).getTime()) / 60000;

  test('sun path: the rise and the set are the almanac\'s to the minute, and a day in the far north may have none (P-970)', async (assert) => {
    const sun = await sunMod();
    // The day runs in the computer's own time, so it is asked for near the place's own noon and its rise and set are looked up on the days around it.
    const near = (/** @type {number[]} */ ymd, lat, lon, /** @type {string} */ utc, /** @type {'rise'|'set'} */ key) => Math.min(...[-1, 0, 1].map((d) => sun.dayOf(new Date(ymd[0], ymd[1] - 1, ymd[2] + d), lat, lon)[key]).filter(Boolean).map((w) => off(w, utc)));
    // Stockholm, 59.33 N 18.07 E: 03.31 and 22.08 summer time at midsummer, 08.43 and 14.48 at midwinter.
    assert.ok(near([2026, 6, 21], 59.33, 18.07, '2026-06-21T01:31:00Z', 'rise') < 1.1); assert.ok(near([2026, 6, 21], 59.33, 18.07, '2026-06-21T20:08:00Z', 'set') < 1.1);
    assert.ok(near([2026, 12, 21], 59.33, 18.07, '2026-12-21T07:43:00Z', 'rise') < 1.1); assert.ok(near([2026, 12, 21], 59.33, 18.07, '2026-12-21T13:48:00Z', 'set') < 1.1);
    const summer = sun.dayOf(new Date(2026, 5, 21), 67.86, 20.23); const winter = sun.dayOf(new Date(2026, 11, 21), 67.86, 20.23);
    assert.deepEqual([summer.rise, summer.set, summer.always, winter.rise, winter.set, winter.always], [null, null, 'up', null, null, 'down'], 'Kiruna');
    assert.ok(Math.abs(summer.noon.altitude - (90 - 67.86 + 23.44)) < 0.05, 'the highest: ' + summer.noon.altitude);
  });

  test('sun path: a year half written is one day too, not nineteen centuries of sun', async (assert) => {
    const sun = await sunMod(); const day = sun.dayOf(new Date('0002-12-23T00:00:00'), 59.33, 18.07);
    assert.ok(day.path.length > 140 && day.path.length < 155, 'every ten minutes of one day: ' + day.path.length); assert.ok(day.rise && day.set);
    return 'ok';
  });

  test('sun path: the arc runs from the horizon to the horizon round the model, with the hours marked (P-970)', async (assert) => {
    const sun = await sunMod(); const { linesOf } = D.require('viz/sun-path'); const box = { min: [0, 0, 1], max: [10, 8, 7] };
    const day = sun.dayOf(new Date(2026, 2, 20), 0, -new Date(2026, 2, 20).getTimezoneOffset() / 4); const got = linesOf(day, { rotation: 0, convergence: 0 }, box); const r = Math.hypot(10, 8, 6) * 0.75;
    assert.equal(got.arcs.length, 1); const arc = got.arcs[0];
    assert.ok(arc.every((p) => Math.abs(Math.hypot(p[0] - 5, p[1] - 4, p[2] - 1) - r) < 1e-9 && p[2] >= 1), 'all of it as far from the middle of the ground, and over it');
    assert.ok(Math.abs(arc[0][2] - 1) < 0.01 && Math.abs(arc[arc.length - 1][2] - 1) < 0.01 && arc[0][0] > 5 && arc[arc.length - 1][0] < 5, 'from the east to the west');
    assert.ok(Math.max(...arc.map((p) => p[2])) - 1 > r * 0.999, 'overhead at the equator at the equinox');
    assert.ok(got.hours.length >= 11 && got.hours.length <= 13 && got.hours.some((x) => x.text === '12'), 'a mark an hour: ' + got.hours.map((x) => x.text || '·').join(''));
    assert.ok(Math.abs(got.north[1][1] - (4 + r)) < 1e-9, 'north is Y here');
    assert.deepEqual(linesOf(sun.dayOf(new Date(2026, 11, 21), 67.86, 20.23), { rotation: 0, convergence: 0 }, box).arcs, [], 'nothing when it stays down');
  });

  test('sun path: it is drawn over the model and taken away, and the view from the sun looks along its light (P-970)', async (assert) => {
    await withBoxes([{ id: 1, min: [-6, -0.2, -6], max: [6, 0, 6], color: [0.8, 0.8, 0.8, 1] }, { id: 2, min: [-0.5, 0, -0.5], max: [0.5, 4, 0.5], color: [0.8, 0.8, 0.8, 1] }], async (hd) => {
      const sun = D.require('data/sun'); const { linesOf } = D.require('viz/sun-path'); const box = hd.boundsIfc(null);
      const lines = linesOf(sun.dayOf(new Date(2026, 5, 21), 59.33, 18.07), { rotation: 0, convergence: 0 }, box);
      assert.ok(hd.setSunPath(lines, lines.arcs[0][20]) > 5); assert.equal(hd.setSunPath(null), 0);
      const dir = sun.towards({ azimuth: 200, altitude: 35 }, { rotation: 10, convergence: 0 }); assert.ok(hd.fitPoints([box.min, box.max], { towards: dir }));
      assert.equal(hd.projection(), 'orthographic');
      const a = hd.screenOf([0, 0, 0]); const b = hd.screenOf(dir.map((v) => v * 5)); assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5, 'a ray of the sun is a point');
    });
  });

  test('sun path: Bearbeta says when the sun rises, sets and stands highest, draws the path and turns to the sun (P-970)', async (assert) => {
    const datasets = D.require('data/datasets'); const { t } = D.require('ui/i18n'); let id = null; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); id = (await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2, spaces: true }), { format: 'model' }, null, 'Solbanehus')).id;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the dataset'); shell.store.set({ selectedId: id }); shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view'); const hd = () => /** @type {any} */ (root.querySelector('.dm-model-host'))._dmModel;
      const q = (sel) => /** @type {any} */ (root.querySelector('.dm-right ' + sel)); /** @type {any} */ (root.querySelector('[data-model-scene-toggle] button')).click();
      const sw = await waitFor(() => { const x = q('[data-model-sun-switch] input'); return x && !x.disabled ? x : null; }, 8000, 'the place read'); sw.click();
      assert.equal(q('[data-model-sun-time] input').value, '720', 'the slider stands where the clock says (G413)');
      const day = await waitFor(() => q('[data-model-sun-day] input'), 3000, 'the day'); day.value = '2026-04-10'; day.dispatchEvent(new Event('change', { bubbles: true }));
      const read = D.require('data/sun').dayOf(new Date(2026, 3, 10), 63.825, 20.262778); const at = (/** @type {Date} */ x) => { const m = new Date(Math.round(x.getTime() / 60000) * 60000); return [m.getHours(), m.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':'); };
      const said = q('[data-model-sun-times]').textContent; for (const x of [t('model.sun.rise', { time: at(read.rise) }), t('model.sun.set', { time: at(read.set) }), at(read.noon.when)]) assert.ok(said.includes(x), said + ' has ' + x);
      const time = q('[data-model-sun-time] input'); const put = (/** @type {number} */ m) => { time.value = String(m); time.dispatchEvent(new Event('input', { bubbles: true })); };
      const noon = Math.round((read.noon.when.getHours() * 60 + read.noon.when.getMinutes()) / 5) * 5 % 1440; put((noon + 720) % 1440); assert.ok(q('[data-model-sun-from]').disabled, 'nothing to see from the sun at night');
      put(noon); assert.ok(!q('[data-model-sun-from]').disabled);
      let drawn = /** @type {any} */ (undefined); const real = hd().setSunPath; hd().setSunPath = (lines, now) => { drawn = lines; return real(lines, now); };
      q('[data-model-sun-path] input').click(); assert.ok(drawn && drawn.arcs.length >= 1, 'the path is drawn');
      /** @type {any} */ (q('[data-model-sun-from]').querySelector('button') || q('[data-model-sun-from]')).click(); assert.equal(hd().projection(), 'orthographic', 'seen from the sun');
      q('[data-model-sun-path] input').click(); assert.equal(drawn, null, 'and taken away');
      // The model placed elsewhere while the panel is open (G412): the sun is there at once.
      const place = D.require('data/sun'); const placeOf = place.placeOf; let asked = 0;
      try {
        place.placeOf = async (/** @type {string} */ x) => { asked++; return Object.assign({}, await placeOf(x), { lat: 55.5, lon: 13.1 }); };
        await datasets.save(id);
        await waitFor(() => asked && q('[data-model-sun-method]').textContent.includes(D.require('ui/i18n').formatNumber(55.5)), 8000, 'the new place');
      } finally { place.placeOf = placeOf; }
      return 'ok';
    } finally { root.remove(); if (id) await datasets.remove(id); D.require('viz/model-draw').clearCache(); }
  }, 90000);
})();

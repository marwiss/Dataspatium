// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the sun over a model (P-329): its position against published values, the way into the model's axes, the place and north
 * read from a file, the shadows in the 3D view, and Bearbeta's switch with the day, the time and the method.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { withBoxes, pixels } = D.require('tests/fixtures/boxes');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  const sunMod = () => D.ensure(['draw'], () => D.require('data/sun'));

  test('sun: its position agrees with the worked example of NREL\'s algorithm, and with the solstices (P-329)', async (assert) => {
    const sun = await sunMod();
    // Reda and Andreas, Solar Position Algorithm (NREL/TP-560-34302): zenith 50.11162°, azimuth 194.34024° at this moment and place.
    const a = sun.position(new Date('2003-10-17T19:30:30Z'), 39.742476, -105.1786);
    assert.ok(near(a.azimuth, 194.34024, 0.01) && near(a.altitude, 90 - 50.11162, 0.01), JSON.stringify(a));
    const summer = sun.position(new Date('2026-06-21T10:50:00Z'), 59.33, 18.07); const winter = sun.position(new Date('2026-12-21T10:46:00Z'), 59.33, 18.07);
    assert.ok(near(summer.azimuth, 180, 1) && near(summer.altitude, 90 - 59.33 + 23.44, 0.05), 'noon at midsummer: ' + JSON.stringify(summer));
    assert.ok(near(winter.altitude, 90 - 59.33 - 23.44, 0.2), 'and at midwinter, lifted by the air: ' + JSON.stringify(winter));
    assert.ok(sun.position(new Date('2026-06-21T23:00:00Z'), 59.33, 18.07).altitude < 0, 'down at midnight');
  });

  test('sun: north and the convergence turn the direction into the model\'s axes (P-329)', async (assert) => {
    const sun = await sunMod(); const like = (a, b, m) => assert.ok(a.every((v, k) => near(v, b[k], 1e-9)), m + ': ' + a);
    like(sun.towards({ azimuth: 180, altitude: 0 }, { rotation: 0, convergence: 0 }), [0, -1, 0], 'south is minus Y');
    like(sun.towards({ azimuth: 90, altitude: 0 }, { rotation: 90, convergence: 0 }), [0, -1, 0], 'with X to the north, east is minus Y');
    like(sun.towards({ azimuth: 2, altitude: 0 }, { rotation: 0, convergence: 2 }), [0, 1, 0], 'grid north lies the convergence from true north');
    like(sun.towards({ azimuth: 45, altitude: 90 }, { rotation: 30, convergence: 1 }), [0, 0, 1], 'overhead');
  });

  test('sun: the place and north come from the map conversion, else from the site and TrueNorth (P-329)', async (assert) => {
    const sun = await sunMod();
    const map = sun.placeIn(null, { crs: 'EPSG:3006', eastings: 674032, northings: 6580822, rotation: 12 });
    assert.ok(map.from === 'map' && map.north === 'map' && near(map.lat, 59.33, 0.05) && near(map.lon, 18.06, 0.05) && map.rotation === 12, JSON.stringify(map));
    assert.ok(near(map.convergence, (18.06 - 15) * Math.sin(59.33 * Math.PI / 180), 0.05), 'the convergence east of the central meridian: ' + map.convergence);
    const site = sun.placeIn(D.require('tests/fixtures/ifc').ifcText({ spaces: true }), null);
    assert.ok(site.from === 'site' && near(site.lat, 63.825, 1e-3) && near(site.lon, 20.2628, 1e-3), JSON.stringify(site));
    const named = sun.placeIn("#1=IFCSITE('x',$,'Tomt; etapp 2 ''norr''',$,$,$,$,$,.ELEMENT.,(59,20,0,0),(18,0,0,0),$,$,$);", null); assert.ok(named && near(named.lat, 59 + 20 / 60, 1e-6) && near(named.lon, 18, 1e-6), 'a semicolon in the name (P-1507): ' + JSON.stringify(named));
    assert.equal(sun.placeIn("#1=IFCSITE('x',$,$,$,$,$,$,$,.ELEMENT.,$,$,$,$,$);", null), null);
  });

  test('sun: it casts shadows on the model and the ground, none at night, and the view\'s own light comes back (P-329)', async (assert) => {
    // A slab with a post on it, seen from above; the sun low in the east (X), so that the shadow falls to the west.
    await withBoxes([{ id: 1, min: [-6, -0.2, -6], max: [6, 0, 6], color: [0.8, 0.8, 0.8, 1] }, { id: 2, min: [-0.5, 0, -0.5], max: [0.5, 4, 0.5], color: [0.8, 0.8, 0.8, 1] }], async (hd) => {
      const canvas = hd.renderer.domElement;
      hd.standardView('top');
      const at = (x, y, z) => { const p = hd.screenOf([x, y, z]); return [p[0] / canvas.clientWidth, p[1] / canvas.clientHeight]; };
      const light = (p, x, y) => { const c = p.at(...at(x, y, 0)); return c[0] + c[1] + c[2]; };
      const plain = pixels(hd);
      assert.ok(Math.abs(light(plain, -2.5, 0) - light(plain, 2.5, 0)) < 12, 'even light before');
      hd.setSun([Math.SQRT1_2, 0, Math.SQRT1_2]);
      const lit = pixels(hd);
      assert.ok(canvas.hasAttribute('data-model-sun'));
      assert.ok(light(lit, 2.5, 0) - light(lit, -2.5, 0) > 60, `the post's shadow falls to the west: ${light(lit, -2.5, 0)} / ${light(lit, 2.5, 0)}`);
      assert.ok(Math.abs(light(lit, -2.5, 3) - light(lit, 2.5, 3)) < 12, 'and beside it the slab is lit');
      assert.ok(Math.abs(light(lit, -5.5, 0) - light(lit, 5.5, 0)) < 12, 'no longer than the post is high');
      hd.setVisible([1]);
      const alone = pixels(hd);
      assert.ok(Math.abs(light(alone, -2.5, 0) - light(alone, 2.5, 0)) < 12, 'a hidden element casts none');
      hd.setVisible(null);
      hd.setSun([0.9, 0, -0.43]);
      const night = pixels(hd);
      assert.ok(Math.abs(light(night, -2.5, 0) - light(night, 2.5, 0)) < 12 && light(night, 2.5, 0) < light(lit, 2.5, 0) - 30, 'at night only the sky\'s light');
      hd.setSun(null);
      const after = pixels(hd);
      assert.ok(Math.abs(light(after, 2.5, 0) - light(plain, 2.5, 0)) < 4 && !canvas.hasAttribute('data-model-sun'), 'as before');
    });
  });

  test('sun: Bearbeta shows it for a day and a time, says where it stands and how it is worked out (P-329)', async (assert) => {
    const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t; const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const fixtures = D.require('tests/fixtures/ifc'); const run = D.require('io/import').run;
      const placed = await run(fixtures.ifcFile({ walls: 2, spaces: true }), { format: 'model' }, null, 'Solhus'); made.push(placed.id);
      const nowhere = await run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Hus utan plats'); made.push(nowhere.id);
      await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'the datasets');
      const open = async (id) => {
        shell.store.set({ selectedId: id }); shell.activate('bearbeta');
        await waitFor(() => { const c = root.querySelector('.dm-model-host dm-viewcube'); return c && /** @type {any} */ (root.querySelector('.dm-model-host'))._dmModel; }, 30000, 'the 3D view');
        if (!root.querySelector('.dm-right [data-model-scene]')) /** @type {any} */ (root.querySelector('[data-model-scene-toggle] button')).click();
        return waitFor(() => root.querySelector('.dm-right [data-model-scene]'), 5000, 'the panel');
      };
      await open(placed.id);
      const sw = () => /** @type {any} */ (root.querySelector('[data-model-sun-switch] input'));
      await waitFor(() => sw() && !sw().disabled, 8000, 'the place read');
      sw().click();
      const day = /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-sun-day] input'), 3000, 'the day'));
      day.value = '2026-06-21'; day.dispatchEvent(new Event('change', { bubbles: true }));
      const time = /** @type {any} */ (root.querySelector('[data-model-sun-time] input'));
      time.value = '780'; time.dispatchEvent(new Event('input', { bubbles: true }));
      const said = () => root.querySelector('[data-model-sun-stands]').textContent;
      const at = D.require('data/sun').position(new Date('2026-06-21T13:00:00'), 63.825, 20.262778); const n = (v) => D.require('ui/i18n').formatNumber(Math.round(v * 10) / 10);
      assert.equal(said(), t(at.altitude > 0 ? 'model.sun.stands' : 'model.sun.down', { height: n(Math.abs(at.altitude)), azimuth: n(at.azimuth) }));
      assert.ok(root.querySelector('.dm-model-canvas').hasAttribute('data-model-sun'), 'the view has the sun');
      const method = root.querySelector('[data-model-sun-method]');
      assert.ok(/^site /.test(method.getAttribute('data-model-sun-method')) && method.textContent.includes('NOAA'), method.textContent);
      await open(nowhere.id);
      await waitFor(() => root.querySelector('[data-model-sun-none]'), 8000, 'told that the model has no place');
      assert.ok(sw().disabled, 'and the switch is off');
      return 'ok';
    } finally {
      root.remove();
      for (const id of made) await datasets.remove(id).catch(() => {});
      D.require('viz/model-draw').clearCache();
    }
  }, 120000);
})();

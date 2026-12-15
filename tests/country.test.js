// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the country for modelling (PLAN 9 d, B-131): Sweden by default; the choice is kept and heard; the app's IDS templates
 * of the country only (by the file name's code); the card Land för modelleringen in Hantera chooses; Kontrollera shows the Swedish
 * cards for Sweden and, for Norway, one notice in their place and the card Pröva mot plan- og bygningsloven; the Norwegian check's
 * eaves, ridge, distance and free-standing building on drawn buildings (data/norway-check). The choice is put back after each test.
 * Nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const country = D.require('data/country');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const fixtures = D.require('tests/fixtures/ifc');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  /** Runs `fn` and puts the choice back as it was. @param {() => Promise<any>} fn */
  async function keeping(fn) {
    const was = country.choice();
    try { return await fn(); } finally { await country.set(was); }
  }

  test('country: Sweden by default, a choice kept and heard, and the IDS templates of the country only', async (assert) => keeping(async () => {
    await country.set(null);
    assert.ok(country.current() === 'SE' && country.choice() === null && country.is('se'), 'Sweden by default');
    assert.ok(country.profile().planCheck && country.profile().area === 'SS 21054:2020', 'the plan check and SS 21054');
    const heard = [];
    const off = country.subscribe((c) => heard.push(c));
    try {
      assert.equal(await country.set('no'), 'NO', 'Norway chosen');
    } finally { off(); }
    assert.deepEqual(heard, ['NO'], 'heard once');
    assert.equal(await country.load(), 'NO', 'kept in the workspace');
    const no = country.profile();
    assert.ok(!no.planCheck && !no.rules && !no.permit && no.area === 'NS 3940:2012' && no.heights === 'NN2000', 'Norway\'s own: ' + JSON.stringify(no));
    assert.ok(!country.idsShown('presets/ids/SE-Dataspatium_Grund.ids') && country.idsShown('NO-Dataspatium_Grunn.ids'), 'a template by its code');
    const presets = await D.ensure(['bearbeta'], () => D.require('analysis/ids-presets'));
    assert.equal((await presets.list()).length, 0, 'no Swedish templates offered in Norway');
    const loaded = await presets.load(presets.PREFIX + 'SE-Dataspatium_Bygglov.ids');
    assert.ok(loaded.text.includes('<'), 'a check that names its file still reads it');
    await country.set('SE');
    assert.ok((await presets.list()).every((x) => x.file.startsWith('SE-')) && (await presets.list()).length >= 4, 'the Swedish templates in Sweden');
    let refused = null;
    try { await country.set('XX'); } catch (err) { refused = err; }
    assert.ok(refused && country.current() === 'SE', 'an unknown country is refused and changes nothing');
    return 'ok';
  }));

  /** A box [x0..x1] × [y0..y1] × [z0..z1] as its twelve triangles, flat x, y, z. */
  function boxTris(x0, y0, x1, y1, z0, z1) {
    const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    const faces = [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 5, 1], [0, 4, 5], [1, 6, 2], [1, 5, 6], [2, 7, 3], [2, 6, 7], [3, 4, 0], [3, 7, 4]];
    return faces.flatMap((f) => f.flatMap((i) => c[i]));
  }
  /** A quadrilateral as two triangles. */
  const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
  const place = { toTM: (x, y) => [574000 + x, 6640000 + y], z0: 10 };

  test('country: the Norwegian check measures eaves along level facades and the ridge, and judges pbl § 29-4 and SAK10 § 4-1 a', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const pc = D.require('data/plan-check');
    const no = D.require('data/norway-check');
    assert.equal(no.eavesOf([{ edge: { min: 5, mid: 5.2, max: 5.3 } }, { edge: { min: 5, mid: 6.4, max: 7.8 } }]), 5.2, 'the level facade gives the eaves, the gable does not');
    assert.equal(no.eavesOf([{ edge: { min: 5, mid: 6.4, max: 7.8 } }, { edge: null }]), null, 'gables only: no eaves');
    // A house of 12 × 8 m with walls to 5.5 m and a gable roof at 30°, its ridge at 5.5 + 4 · tan 30° ≈ 7.81 m along x.
    const rise = 4 * Math.tan(Math.PI / 6);
    const gable = [...quad([10, 10, 5.5], [22, 10, 5.5], [22, 14, 5.5 + rise], [10, 14, 5.5 + rise]), ...quad([10, 18, 5.5], [10, 14, 5.5 + rise], [22, 14, 5.5 + rise], [22, 18, 5.5])];
    const house = await pc.buildingOf([{ tris: boxTris(10, 10, 22, 18, 0, 5.5), storey: 'Plan 1', kind: 'IfcWall' }, { tris: gable, roof: true, storey: 'Plan 1', kind: 'IfcRoof' }], place);
    let r = no.check(house);
    assert.ok(Math.abs(r.measures.eaves - 5.5) < 0.35 && Math.abs(r.measures.ridge - 7.81) < 0.35 && Math.abs(r.measures.bya - 96) < 4, 'eaves, ridge and BYA: ' + JSON.stringify(r.measures));
    assert.equal(r.measures.ground, 'lowest', 'without ground the lowest point stands for it');
    const find = (res, c) => res.findings.find((f) => f.check === c);
    assert.ok(find(r, 'height').status === 'ok' && /29-4 første ledd/.test(find(r, 'height').rule), 'under 8 and 9 m');
    assert.ok(find(r, 'distance').needs === 4 && find(r, 'distance').facades.length === 4 && find(r, 'distance').status === 'unknown', 'never under 4 m, per facade, measured by a person: ' + JSON.stringify(find(r, 'distance')));
    assert.ok(find(r, 'exempt').status === 'fail' && find(r, 'exempt').conditions.find((c) => c.what === 'area').status === 'fail', '96 m² is no building without application');
    r = no.check(house, { groundAt: () => 11, finished: true });
    assert.ok(Math.abs(r.measures.eaves - 4.5) < 0.35 && r.measures.ground === 'terrain' && r.findings[0].assume.includes('ground.finished'), 'over the finished ground a metre up: ' + JSON.stringify(r.measures));
    // A flat-roofed block of 10 m: eaves and ridge both over, and 5 m to the boundary.
    r = no.check(await pc.buildingOf([{ tris: boxTris(0, 0, 10, 10, 0, 10), roof: false }], place));
    assert.ok(find(r, 'height').status === 'fail' && find(r, 'distance').needs === 5, 'too high without a plan, half the height to the boundary: ' + JSON.stringify(r.measures));
    // A shed of 4 × 5 m to 2.8 m: every measure within SAK10 § 4-1 a, the rest for a person.
    r = no.check(await pc.buildingOf([{ tris: boxTris(0, 0, 4, 5, 0, 2.8) }], place));
    const ex = find(r, 'exempt');
    assert.ok(ex.status === 'unknown' && ['area', 'ridge', 'eaves'].every((w) => ex.conditions.find((c) => c.what === w).status === 'ok') && ['bra', 'storeys', 'boundary', 'use'].every((w) => ex.conditions.find((c) => c.what === w).status === 'unknown'), 'the measures within, the rest said: ' + JSON.stringify(ex.conditions));
    return 'ok';
  });

  test('country: the card in Hantera chooses Norway, and Kontrollera then shows one notice instead of the Swedish cards', async (assert) => keeping(async () => {
    await country.set(null);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    let model = null;
    try {
      const shell = await D.require('app').start(root);
      model = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Landhuset');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === model.id), 5000, 'model in store');
      shell.store.set({ selectedId: model.id });
      shell.activate('kontrollera');
      await waitFor(() => root.querySelector('.dm-center [data-card="plan-check"]'), 8000, 'the Swedish cards in Sweden');
      assert.ok(root.querySelector('.dm-center [data-card="permit"]') && root.querySelector('.dm-center [data-card="rules"]') && !root.querySelector('[data-country-notice]'), 'all of them, and no notice');
      await shell.activate('hantera');
      shell.store.set({ selectedId: '__workspace' });
      const card = await waitFor(() => root.querySelector('[data-settings="country"]'), 8000, 'the card Land för modelleringen');
      assert.equal(card.getAttribute('data-country-current'), 'SE');
      assert.ok(card.textContent.includes(t('country.title')) && card.textContent.includes('SS 21054:2020') && card.textContent.includes('NS 3940:2012'), 'each country with what it governs');
      /** @type {HTMLElement} */ (card.querySelector('[data-country="NO"]')).click();
      await waitFor(() => country.current() === 'NO', 3000, 'Norway chosen');
      await waitFor(() => { const c = root.querySelector('[data-settings="country"]'); return c && c.getAttribute('data-country-current') === 'NO'; }, 3000, 'the card redrawn');
      shell.store.set({ selectedId: model.id });
      await shell.activate('kontrollera');
      const notice = await waitFor(() => root.querySelector('.dm-center [data-country-notice="SE"]'), 8000, 'the notice');
      assert.ok(!root.querySelector('.dm-center [data-card="plan-check"]') && !root.querySelector('.dm-center [data-card="permit"]') && !root.querySelector('.dm-center [data-card="rules"]'), 'no Swedish card in Norway');
      assert.ok(notice.textContent.includes(t('plancheck.title')) && notice.textContent.includes(t('country.NO')), 'the notice names them and the country: ' + notice.textContent);
      assert.ok(root.querySelector('.dm-center [data-card="designations"]'), 'the other checks stay');
      const norway = root.querySelector('.dm-center [data-card="norway-check"]');
      assert.ok(norway && norway.textContent.includes(t('norway.title')), 'the Norwegian card in Norway');
      /** @type {HTMLElement} */ (norway.querySelector('[data-norway-run] button') || norway.querySelector('[data-norway-run]')).click();
      await waitFor(() => root.querySelector('.dm-center [data-norway-measures], .dm-center [data-norway-error]'), 15000, 'measured or told why not');
      if (root.querySelector('.dm-center [data-norway-measures]')) assert.equal(root.querySelectorAll('.dm-center [data-norway-finding]').length, 3, 'three findings');
      return 'ok';
    } finally { if (model) await datasets.remove(model.id); history.replaceState(null, '', location.pathname + location.search); root.remove(); }
  }), 60000);
})();

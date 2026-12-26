// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the commands that propose steps and change nothing (P-2857, P-2860; data/commands-proposals): the site of an area on the map
 * with the heights stubbed, a model's place from points, and the provisions of a volume study, tried against a plan with
 * check_plan_changes. Made-up data, nothing on the net, no Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); commands.setStrict(true);
  const datasets = D.require('data/datasets'); const geo = D.require('data/geo'); const t = D.t;
  const run = (/** @type {string} */ name, /** @type {any} */ args) => commands.run(name, args, { approve: async () => true });
  const good = async (/** @type {string} */ name, /** @type {any} */ args) => { const r = await run(name, args); if (!r.ok) throw new Error(name + ': ' + r.error); return r.result; };
  const near = (/** @type {number} */ a, /** @type {number} */ b, e = 1e-3) => Math.abs(a - b) < e;
  const box = (/** @type {number} */ e, /** @type {number} */ n, /** @type {number} */ w, /** @type {number} */ d) => [geo.swerefToWgs84(e, n, 3006), geo.swerefToWgs84(e + w, n + d, 3006)].flat();
  /** Heights as api/heights gives them: 50.4 m, rising to the east. */
  function fakeGrid(/** @type {number[]} */ b, /** @type {number} */ cell) {
    const at = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map((c) => geo.wgs84ToSweref(c[0], c[1])); const xs = at.map((c) => c[0]); const ys = at.map((c) => c[1]);
    const x0 = Math.min(...xs); const y1 = Math.max(...ys); const nx = Math.max(2, Math.ceil((Math.max(...xs) - x0) / cell)); const ny = Math.max(2, Math.ceil((y1 - Math.min(...ys)) / cell));
    return { z: Float32Array.from({ length: nx * ny }, (_x, i) => 50.4 + 0.02 * (i % nx)), nx, ny, x0, y1, cell, tiles: 1 };
  }

  test('proposal commands: an area on the map becomes the steps of a site, short ones as they are and long ones by a reference that change_model takes (P-2857)', async (assert) => {
    const heights = await D.ensure(['api', 'kontrollera', 'model-new'], () => D.require('api/heights')); const was = heights.grid; const asked = []; const ids = [];
    heights.grid = async (/** @type {number[]} */ b, /** @type {any} */ o) => { asked.push(o); return fakeGrid(b, o.cell); };
    try {
      const [e, n] = geo.wgs84ToSweref(13.19, 55.70); const area = box(e, n, 40, 30);
      const got = await good('generate_site_steps', { area, dataset: null, cell: 5, terrain: null, layers: null, building_height: null, road_width: null });
      const steps = JSON.parse(got.steps);
      assert.deepEqual([steps.map((/** @type {any} */ s) => s.tool), got.step_count, got.crs, got.municipality, got.elevation, asked[0].ask], [['set_site', 'create_terrain'], 2, 'EPSG:5847', 'Lund', 50, true], JSON.stringify(got).slice(0, 400));
      assert.ok(near(got.area_m2, 1200, 40), 'the area: ' + got.area_m2);
      const made = await good('create_dataset', got.new_model); ids.push(made.id); const file = new TextDecoder().decode((await D.require('data/model').original(made.id)).bytes);
      assert.ok(made.name === t('sitemodel.name.place', { place: 'Lund' }) && /FILE_SCHEMA\s*\(\('IFC4'\)\)/.test(file) && /=IFCSITE\([^;]*'Lund'/.test(file) && !/=IFCBUILDING(STOREY)?\(/.test(file), 'the model the form makes: a site without a building (P-2912)');
      for (const values of [{ site_only: true, building: 'Hus' }, { site_only: 'ja' }]) { const no = await run('create_dataset', { kind: 'model', name: 'Fel', values }); assert.ok(!no.ok && no.error === t('commands.err.new.site'), JSON.stringify(no)); }
      const bare = await good('generate_site_steps', { area, dataset: null, cell: 5, terrain: false, layers: null, building_height: null, road_width: null });
      assert.deepEqual(JSON.parse(bare.steps).map((/** @type {any} */ s) => s.tool), ['set_site'], 'without the terrain');
      const fine = await good('generate_site_steps', { area: box(e, n, 90, 60), dataset: null, cell: null, terrain: null, layers: null, building_height: null, road_width: null });
      assert.ok(fine.cell_m === 1 && /^kept:\d+$/.test(fine.steps), 'long steps by reference: ' + String(fine.steps).slice(0, 40));
      const model = await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls: 2, name: 'plats.ifc' })], 'plats.ifc'), { format: 'model' }, null, 'Platsprov'); ids.push(model.id);
      const told = await commands.explain('change_model', { dataset: model.id, steps: fine.steps, note: null });
      assert.deepEqual([told.steps.length, told.steps.map((/** @type {any} */ s) => s.error).filter(Boolean)], [2, []], 'the person sees the steps themselves'); const ground = told.steps[1].args; const count = ground.grid ? ground.grid.rows.length * ground.grid.rows[0].length : ground.points.length; assert.ok(count > 4000, 'with every point: ' + count);
      const gone = await run('check_model_changes', { dataset: model.id, steps: 'kept:999' }); assert.ok(!gone.ok && gone.error === t('commands.err.steps.kept'), JSON.stringify(gone));
      for (const [more, says] of [[{ area: [1, 2] }, 'commands.err.site.area'], [{ dataset: model.id }, 'commands.err.site.place'], [{ layers: [{ kind: 'boats', dataset: 'x' }] }, 'commands.err.site.layer']]) {
        const bad = await run('generate_site_steps', Object.assign({ area, dataset: null, cell: null, terrain: null, layers: null, building_height: null, road_width: null }, more));
        assert.ok(!bad.ok && bad.error === t(String(says), { name: 'Platsprov', list: D.require('data/site-parts').KINDS.join(', ') }), says + ': ' + JSON.stringify(bad).slice(0, 300));
      }
    } finally { heights.grid = was; for (const id of ids) await datasets.remove(id); }
    return 'ok';
  }, 60000);

  test('proposal commands: points known in the model and on the map give its place, with how well they agree (P-2857)', async (assert) => {
    const turn = 30 * Math.PI / 180; const on = (/** @type {number} */ x, /** @type {number} */ y) => ({ x, y, east: 500000 + Math.cos(turn) * x - Math.sin(turn) * y, north: 6580000 + Math.sin(turn) * x + Math.cos(turn) * y });
    const got = await good('compute_georeference', { points: [on(0, 0), on(20, 0), on(20, 10)], crs: '3006', height: 12.5 });
    assert.ok(got.crs === 'EPSG:3006' && near(got.eastings, 500000) && near(got.northings, 6580000) && near(got.rotation, 30, 1e-5) && got.rms_m === 0 && got.checked && near(got.scale, 1, 1e-6), JSON.stringify(got));
    const [step] = JSON.parse(got.steps); assert.deepEqual([step.tool, step.elevation, step.crs], ['set_site', 12.5, 'EPSG:3006']);
    assert.equal((await good('compute_georeference', { points: [on(0, 0), on(20, 0)], crs: 'EPSG:3006', height: null })).checked, false, 'two points are no control');
    const off = await good('compute_georeference', { points: [on(0, 0), on(20, 0), Object.assign(on(20, 10), { north: 6580030 })], crs: 'EPSG:3006', height: null });
    assert.ok(off.rms_m > 1 && off.residuals_m.length === 3, 'a wrong point shows: ' + JSON.stringify(off.residuals_m));
    for (const [args, says] of [[{ points: [{ x: 1 }], crs: 'EPSG:3006' }, t('commands.err.georef.points')], [{ points: [on(0, 0)], crs: 'EPSG:3006' }, t('place.fit.none')], [{ points: [on(0, 0), on(9, 9)], crs: 'EPSG:1' }, t('place.err.crs', { crs: 'EPSG:1' })]]) {
      const bad = await run('compute_georeference', Object.assign({ height: null }, args)); assert.ok(!bad.ok && bad.error === says, JSON.stringify(bad));
    }
    return 'ok';
  });

  test('proposal commands: a volume study gives provisions as steps, which a detailed plan takes (P-2860)', async (assert) => {
    const plan = D.require('data/plan'); const E = 674000; const N = 6580000; const ids = [];
    const rect = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c, /** @type {number} */ d) => JSON.stringify({ type: 'Polygon', coordinates: [[[a, b], [c, b], [c, d], [a, d], [a, b]].map((p) => geo.swerefToWgs84(E + p[0], N + p[1]))] });
    try {
      const text = D.require('tests/fixtures/ifc').ifcText({ walls: 3 }).replace('ENDSEC;\nEND-ISO-10303-21;', `#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,${E + 10}.,${N + 10}.,12.,1.,0.,1.);\nENDSEC;\nEND-ISO-10303-21;`);
      const model = await D.require('io/import').run(new File([text], 'volym.ifc'), { format: 'model' }, null, 'Volymprov'); ids.push(model.id);
      const rows = [{ objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP', geometri: rect(0, 0, 100, 100) }, { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'Kvartersmark', geometri: rect(0, 0, 60, 100) }];
      const p = await D.require('data/dataset-files').createDataset({ name: 'Volymplan', kind: 'plan', columns: plan.DP_COLUMNS, rows: rows.map((/** @type {any} */ o) => plan.DP_COLUMNS.map((/** @type {any} */ c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name]))), meta: { plan: { slag: 'detaljplan', namn: 'Volymplan', crs: 'EPSG:3006', land: 'SE' } } }); ids.push(p.id);
      const got = await good('generate_plan_steps', { dataset: model.id, plan: p.id });
      assert.ok(got.provisions.length >= 2 && got.provisions.some((/** @type {any} */ x) => x.limits === 'total_height' && x.value >= x.measured) && got.crs === 'EPSG:3006', JSON.stringify(got).slice(0, 600));
      const steps = JSON.parse(got.steps); assert.equal(steps.length, got.provisions.length, 'the plan has its area');
      const tried = await good('check_plan_changes', { dataset: p.id, steps: got.steps }); assert.equal(tried.wrong, 0, JSON.stringify(tried.steps).slice(0, 600));
      assert.ok(tried.steps[0].description.includes(got.provisions[0].wording.split(' ').slice(0, 2).join(' ')), tried.steps[0].description + ' for ' + got.provisions[0].wording);
      const fresh = await good('generate_plan_steps', { dataset: model.id, plan: null }); const first = JSON.parse(fresh.steps)[0]; assert.deepEqual([first.kind, fresh.step_count], ['planomrade', got.step_count + 1], 'a new plan gets its area');
      const empty = await good('create_dataset', { kind: 'detailed_plan', name: 'Volymplan ny', values: { crs: 'EPSG:3006' } }).catch((err) => ({ error: String(err.message) })); if (empty.id) { ids.push(empty.id); assert.equal((await good('check_plan_changes', { dataset: empty.id, steps: fresh.steps })).wrong, 0, 'and takes the steps'); } else throw new Error(empty.error);
      const no = await run('generate_plan_steps', { dataset: model.id, plan: model.id }); assert.ok(!no.ok && no.error === t('commands.err.plan.detailed', { name: 'Volymprov' }), JSON.stringify(no));
    } finally { for (const id of ids) await datasets.remove(id); }
    return 'ok';
  }, 60000);
})();

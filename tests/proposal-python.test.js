// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The proposed steps carried out for real (P-2910): generate_site_steps, compute_georeference and generate_plan_steps through
 * change_model and change_plan with the core in Python (?python=1), and what was made read back from the finished file: where on the map
 * and how high its shapes lie, against the ground and the layers they came from. Made-up data, nothing on the net but Python's parts.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); commands.setStrict(true); const datasets = D.require('data/datasets'); const geo = D.require('data/geo');
  const good = async (/** @type {string} */ name, /** @type {any} */ args) => { const r = await commands.run(name, args, { approve: async () => true }); if (!r.ok) throw new Error(name + ': ' + r.error); return r.result; };
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  const skipped = async () => !wantReal() && !(await D.require('engines/python/catalog').cachedRuntime());
  const SKIP = 'skipped: Python components not cached (open the page with ?python=1)';
  const near = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ e) => Math.abs(a - b) <= e;
  const box = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ d) => [[x, y], [x + w, y], [x + w, y + d], [x, y + d]];

  /** The bodies of a model by class, each with its corners on the map (SWEREF 99 TM) and above the sea. @param {string} id @param {string[]} types */
  async function bodies(id, types) {
    const place = await D.require('data/site-steps').placeOf(id); const file = await D.require('data/model').original(id); const text = new TextDecoder().decode(file.bytes);
    const list = (await D.require('engines/ifc').bodies(file.bytes, types)).map((/** @type {any} */ b) => {
      const pts = []; for (let i = 0; i < b.pos.length; i += 3) pts.push(place.toTM(b.pos[i], b.pos[i + 1]).concat(b.pos[i + 2] + (place.z0 || 0)));
      const at = [0, 1, 2].map((k) => [Math.min(...pts.map((p) => p[k])), Math.max(...pts.map((p) => p[k]))]); return { id: b.id, line: (new RegExp(`^#${b.id}=.*$`, 'm').exec(text) || [''])[0], pts, at };
    });
    return { place, text, list };
  }

  test('proposed steps with Python: the site of an area lies in the finished model where the map and the heights have it, and more goes into it (P-2910, P-2912)', async (assert) => {
    if (await skipped()) return SKIP;
    const heights = await D.ensure(['api', 'kontrollera', 'model-new'], () => D.require('api/heights')); const was = heights.grid; const ids = /** @type {string[]} */ ([]);
    const [e, n] = geo.wgs84ToSweref(13.19, 55.70).map(Math.round); const nx = 100; const ny = 90; const x0 = e - 10; const y1 = n + 75;
    /** The ground, a plane in SWEREF 99 TM, and the cells the heights are given in. */ const ground = (/** @type {number} */ x, /** @type {number} */ y) => 50.4 + 0.02 * (x - x0) + 0.01 * (y - n);
    heights.grid = async () => ({ z: Float32Array.from({ length: nx * ny }, (_v, k) => ground(x0 + (k % nx) + 0.5, y1 - Math.floor(k / nx) - 0.5)), nx, ny, x0, y1, cell: 1, tiles: 1 });
    const wkt = (/** @type {string} */ type, /** @type {number[][]} */ pts) => { const s = (type === 'POLYGON' ? pts.concat([pts[0]]) : pts).map((c) => `${e + c[0]} ${n + c[1]}`).join(', '); return type === 'POLYGON' ? `POLYGON ((${s}))` : `${type} (${s})`; };
    const layer = async (/** @type {string} */ name, /** @type {string[]} */ columns, /** @type {any[][]} */ rows) => { const d = await datasets.create({ name, columns: ['geometry'].concat(columns).map((c) => ({ name: c, type: 'text' })), rows, source: { kind: 'api', publisher: 'Kommunen', license: 'CC0 1.0', fetchedAt: '2026-12-20T10:00:00.000Z' }, importOptions: { crs: 'EPSG:3006' } }); ids.push(d.id); return d.id; };
    try {
      const layers = [{ kind: 'buildings', dataset: await layer('Husprov', ['namn', 'hojd'], [[wkt('POLYGON', box(10, 10, 10, 8)), 'Ladan', '7,5']]) }, { kind: 'boundaries', dataset: await layer('Gränsprov', ['fastighetsbeteckning'], [[wkt('POLYGON', box(5, 5, 60, 40)), 'Lund Provet 1:1']]) },
        { kind: 'roads', dataset: await layer('Vägprov', ['bredd'], [[wkt('LINESTRING', [[-10, 25], [100, 25]]), '5']]) }, { kind: 'trees', dataset: await layer('Trädprov', ['hojd'], [[wkt('POINT', [[30, 40]]), '12']]) }];
      const area = box(0, 0, 80, 60).map((c) => geo.swerefToWgs84(e + c[0], n + c[1], 3006)); const ask = { area, dataset: null, cell: 1, terrain: null, layers, building_height: null, road_width: null };
      const got = await good('generate_site_steps', ask); assert.ok(got.new_model && got.new_model.name.includes('Lund'), JSON.stringify(got.new_model));
      const model = await good('create_dataset', got.new_model); ids.push(model.id);
      const tried = await good('check_model_changes', { dataset: model.id, steps: got.steps }); const done = await good('change_model', { dataset: model.id, steps: got.steps, note: 'Platsprov' });
      assert.ok(done.done && !(done.errors > 0), JSON.stringify([tried, done]).slice(0, 1500));
      const all = await bodies(model.id, ['IFCGEOGRAPHICELEMENT', 'IFCBUILDING', 'IFCBUILDINGELEMENTPROXY', 'IFCWALL', 'IFCSLAB']); const { place, text } = all;
      console.log('DATASPATIUM-LOG: site bodies', JSON.stringify(all.list.map((b) => [b.line.slice(0, 120), b.at.map((v) => v.map((x) => Math.round(x * 1000) / 1000)), b.pts.length])), 'origin', JSON.stringify([e, n]));
      assert.ok(place && place.from === 'map' && place.z0 === got.elevation && /IFCPROJECTEDCRS\('EPSG:5847'/.test(text), 'the place: ' + JSON.stringify(place)); assert.ok(!/=IFCBUILDINGSTOREY\(/.test(text), 'no storey');
      const terrain = all.list.find((b) => /\.TERRAIN\./.test(b.line)); assert.ok(terrain, 'a terrain');
      const off = Math.max(...terrain.pts.map((/** @type {number[]} */ p) => Math.abs(p[2] - ground(p[0], p[1])))); assert.ok(off < 0.03, 'the ground where the heights have it: ' + off);
      assert.ok(near(terrain.at[0][0], e, 1.6) && near(terrain.at[0][1], e + 80, 1.6) && near(terrain.at[1][0], n, 1.6) && near(terrain.at[1][1], n + 60, 1.6), 'over the area: ' + JSON.stringify(terrain.at));
      const house = all.list.find((b) => near(b.at[0][0], e + 10, 0.05) && near(b.at[0][1], e + 20, 0.05) && near(b.at[1][0], n + 10, 0.05) && near(b.at[1][1], n + 18, 0.05)); assert.ok(house, 'the building over its outline');
      assert.ok(near(house.at[2][1] - house.at[2][0], 7.5, 0.4) && near(house.at[2][0], ground(e + 15, n + 14), 0.4), 'on the ground and as high as said: ' + JSON.stringify(house.at[2]));
      const tree = all.list.find((b) => /'VEGETATION'/.test(b.line)); assert.ok(tree && near((tree.at[0][0] + tree.at[0][1]) / 2, e + 30, 0.3) && near((tree.at[1][0] + tree.at[1][1]) / 2, n + 40, 0.3) && near(tree.at[2][1] - ground(e + 30, n + 40), 12, 0.3), 'the tree: ' + JSON.stringify(tree && tree.at));
      const road = all.list.find((b) => /'ROAD'/.test(b.line)); assert.ok(road && near(road.at[1][1] - road.at[1][0], 5, 0.1) && near(road.at[1][0], n + 22.5, 0.1), 'the road: ' + JSON.stringify(road && road.at));

      // The same model, now placed, gets one more layer.
      const pond = await layer('Dammprov', ['objekttyp'], [[wkt('POLYGON', box(50, 45, 10, 10)), 'Sjö']]);
      const more = await good('generate_site_steps', Object.assign({}, ask, { dataset: model.id, terrain: false, layers: [{ kind: 'water', dataset: pond }] })); assert.equal(more.new_model, null);
      const again = await good('change_model', { dataset: model.id, steps: more.steps, note: null }); assert.ok(again.done && !(again.errors > 0), JSON.stringify(again).slice(0, 800));
      const after = await bodies(model.id, ['IFCGEOGRAPHICELEMENT']); const water = after.list.find((b) => /'WATER'/.test(b.line)); assert.equal(after.list.filter((b) => /\.TERRAIN\./.test(b.line)).length, 1, 'one terrain still');
      assert.ok(water && near(water.at[0][0], e + 50, 0.1) && near(water.at[1][1], n + 55, 0.1) && near(water.at[2][0], ground(e + 55, n + 50), 0.4), 'the water: ' + JSON.stringify(water && water.at));
    } finally { heights.grid = was; for (const id of ids) { try { await datasets.remove(id); } catch (_e) { /* gone */ } } }
    return 'ok';
  }, 600000);

  test('proposed steps with Python: a house placed by points stands on them, and its provisions in a new plan hold for it (P-2910)', async (assert) => {
    const real = !(await skipped());
    const ids = /** @type {string[]} */ ([]); const turn = 30 * Math.PI / 180; const E = 674000; const N = 6580000;
    const on = (/** @type {number} */ x, /** @type {number} */ y) => ({ x, y, east: E + Math.cos(turn) * x - Math.sin(turn) * y, north: N + Math.sin(turn) * x + Math.cos(turn) * y });
    // Without Python the place stands in the file from the start, so that the plan's half is tried everywhere.
    const [c, si] = [Math.cos(turn), Math.sin(turn)].map((v) => v.toFixed(12)); const text = D.require('tests/fixtures/ifc').ifcText({ walls: 3 }).replace(/ENDSEC;\s*END-ISO-10303-21;/, (end) => (real ? end : `#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,${E}.,${N}.,12.5,${c},${si},1.);\n${end}`));
    try {
      const model = await D.require('io/import').run(new File([text], 'hus.ifc'), { format: 'model' }, null, 'Husprov'); ids.push(model.id);
      const fit = await good('compute_georeference', { points: [on(0, 0), on(20, 0), on(20, 10)], crs: 'EPSG:3006', height: 12.5 });
      if (real) { const placed = await good('change_model', { dataset: model.id, steps: fit.steps, note: null }); assert.ok(placed.done && !(placed.errors > 0), JSON.stringify(placed).slice(0, 1200)); }
      await D.ensure(['kontrollera'], () => null); const { place, list } = await bodies(model.id, ['IFCWALL', 'IFCWALLSTANDARDCASE', 'IFCSLAB']); const p = on(20, 10); const at = place && place.toTM(20, 10);
      assert.ok(at && near(at[0], p.east, 0.002) && near(at[1], p.north, 0.002) && place.z0 === 12.5, 'the point where it was measured: ' + JSON.stringify([at, p, place]));
      const top = Math.max(...list.map((b) => b.at[2][1])); const low = Math.min(...list.map((b) => b.at[2][0])); assert.ok(list.length >= 3 && near(low, 12.2, 0.01), 'the walls and the slab under them above the sea: ' + JSON.stringify([low, top]));
      const got = await good('generate_plan_steps', { dataset: model.id, plan: null }); const total = got.provisions.find((/** @type {any} */ x) => x.limits === 'total_height');
      console.log('DATASPATIUM-LOG: provisions', JSON.stringify(got.provisions), 'walls', low, top);
      assert.ok(total && near(total.measured, top - low, 0.05), 'as high as the finished house, slab and all: ' + JSON.stringify([total, top - low]));
      const plan = await good('create_dataset', { kind: 'detailed_plan', name: 'Husplan', values: { crs: 'EPSG:3006' } }); ids.push(plan.id);
      const made = await good('change_plan', { dataset: plan.id, steps: got.steps, note: null }); assert.ok(made.done !== false, JSON.stringify(made).slice(0, 800));
      const rows = await datasets.query(plan.id, {}); assert.equal(rows.length, got.step_count, 'every step is a row');
      const result = await D.require('ui/kinds/plan-check-card').run(model.id, plan.id, await datasets.list()); const checks = result.findings;
      console.log('DATASPATIUM-LOG: plan check', JSON.stringify(checks).slice(0, 3000));
      assert.ok(checks.length && checks.some((/** @type {any} */ c) => c.status === 'ok') && !checks.some((/** @type {any} */ c) => c.status === 'fail'), 'the house keeps to what it was measured for');
    } finally { for (const id of ids) { try { await datasets.remove(id); } catch (_e) { /* gone */ } } }
    return real ? 'ok' : 'ok, placed in the file: Python components not cached (open the page with ?python=1)';
  }, 600000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The analyses of a building model, a drawing and a plan as commands (P-2783, F819 a; data/model-analysis-runs): each answers its
 * tool's own table, an argument goes before what is kept and nothing is kept, and what could not be reckoned with is told. Those of
 * IfcOpenShell run with ?python=1. Made-up models and plans only, no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const country = D.require('data/country');
  const PY = new URLSearchParams(location.search).get('python') === '1';
  /** Runs an analysis and holds the answer to what it says of itself. */
  async function ask(assert, name, ds, args = {}) {
    const address = 'analysis.' + name; const got = await commands.run(address, Object.assign({ dataset: ds.id }, args)); assert.ok(got.ok, `${address}: ${got.error}`); const r = got.result;
    assert.equal(r.status, !r.columns.length && !r.facts.length ? 'untried' : r.untried.length ? 'partly' : 'done', address);
    for (const s of [r.summary, ...r.notes, ...r.untried.map((u) => u.reason)]) assert.ok(!/^[a-z]\w*(\.\w+)+$|undefined|\[object|NaN|\{\w+\}/.test(s), `${address}: ${s}`);
    for (const row of r.rows) assert.equal(row.length, r.columns.length, address);
    return r;
  }
  const refused = async (assert, name, ds, args, word) => { const no = await commands.run('analysis.' + name, Object.assign({ dataset: ds.id }, args)); assert.ok(!no.ok && word.test(no.error), `${name} ${JSON.stringify(args)}: ${no.error || 'taken'}`); };
  async function made(fn) {
    await D.ensure(['import', 'analysera']); const ids = /** @type {string[]} */ ([]); const keep = async (/** @type {any} */ p) => { const m = await p; ids.push(m.id); return datasets.get(m.id); };
    const read = (/** @type {string|File} */ x, name = 'Prov') => keep(D.require('io/import').run(typeof x === 'string' ? new File([x], 'prov.ifc') : x, { format: 'model' }, null, name));
    try { return await fn(keep, read); } finally { for (const id of ids) await datasets.remove(id).catch(() => {}); }
  }
  const why = (/** @type {any} */ r) => r.untried.map((/** @type {any} */ u) => u.why);
  const house = () => D.require('tests/house-fixture').house({ windows: true }).text;

  test('model analyses: the figures, areas, lists and schedules of a model are the tools\' own (P-2783)', async (assert) => made(async (keep, read) => {
    const ds = await read(house(), 'Hus'); const before = (await datasets.get(ds.id)).updatedAt; const tables = D.require('analysis/model-tables');
    const wide = await tables.scheduleTable(ds, JSON.stringify({ applicability: [{ entity: { name: 'IFCELEMENT' } }], columns: [{ path: 'Name' }] }));
    assert.ok(wide.rows.length === 0 && wide.note.includes(D.require('ui/i18n').t('schedule.note.exact', { list: 'IFCELEMENT' })), 'why a wide class finds nothing (P-2884): ' + wide.note);
    const board = await ask(assert, 'model_board', ds); assert.ok(board.rows.length > 2 && board.untried.length >= 3 && why(board).every((w) => w === 'absent'), JSON.stringify(board.untried));
    for (const [by, own] of [['storeys', 'storeys'], ['rooms', 'rooms'], ['measured_rooms', 'measuredRooms']]) { const r = await ask(assert, 'areas', ds, { by }); assert.deepEqual(r.total, (await tables.areasTable(ds.id, own)).rows.length, by); }
    await country.set('SE'); await refused(assert, 'areas', ds, { by: 'living' }, /living/); { const r = await ask(assert, 'areas', ds, { by: 'summary' }); assert.equal(r.total, (await tables.areasTable(ds.id, 'summary')).rows.length, 'the summary of the site plan (P-225)'); }
    const doors = await ask(assert, 'schedule', ds); assert.ok(doors.total > 0, 'the doors'); const again = await ask(assert, 'schedule', ds, { definition: doors.facts[0].value }); assert.deepEqual(again.rows, doors.rows, 'its own definition gives the same'); await refused(assert, 'schedule', ds, { definition: '{' }, /\S/);
    const templates = D.require('data/check-register').entry('analysis.schedule').parameters.properties.template.enum; assert.deepEqual(templates.slice().sort(), Object.keys(D.require('analysis/schedule').TEMPLATES).sort(), 'every schedule of the app');
    const list = await commands.run('analysis.quantity_list', { dataset: ds.id }); assert.ok(list.ok, list.error); const types = await ask(assert, 'entity_types', ds); assert.ok(types.rows.some((r) => /^IfcWall/i.test(r[0])));
    const fill = await ask(assert, 'properties', ds); if (fill.total) { const p = (await D.require('analysis/model').propertyNames(ds.id))[0]; const values = await ask(assert, 'properties', ds, { set: p.set, property: p.name }); assert.equal(values.rows.reduce((s, r) => s + r[3], 0), p.count); await refused(assert, 'properties', ds, { property: 'Finns inte' }, /Finns inte/); }
    const graph = await ask(assert, 'ifc_graph', ds); const edges = await ask(assert, 'ifc_graph', ds, { part: 'edges' }); assert.ok(graph.total > 10 && edges.total === graph.facts[1].value, JSON.stringify(graph.facts)); assert.equal((await datasets.list()).filter((d) => d.kind === 'graph' && d.source && d.source.from === ds.id).length, 0, 'no graph is saved');
    assert.equal((await ask(assert, 'drawing_quantities', ds)).status, 'untried', 'a model is no drawing'); assert.equal((await ask(assert, 'road_quantities', ds)).status, 'untried'); assert.equal((await ask(assert, 'water_way', ds)).status, 'untried'); assert.equal((await ask(assert, 'issue_summary', ds)).status, 'untried');
    const table = await keep(datasets.create({ name: 'Provärenden', columns: ['guid', 'topic_status', 'priority', 'element_guid'].map((name) => ({ name, type: 'text' })), rows: [['a', 'Open', 'Normal', 'x'], ['b', 'Open', 'Normal', 'y'], ['c', 'Closed', 'Normal', 'x']], source: { kind: 'file', fileName: '', cde: { kind: 'issues', modelId: ds.id } } }));
    const issues = await ask(assert, 'issue_summary', ds, { table: table.name }); assert.deepEqual(issues.rows.map((r) => r.slice(0, 2)), [['Open', 2], ['Closed', 1]]); assert.equal((await datasets.get(ds.id)).updatedAt, before, 'the model is as it was'); return `${board.total} figures`;
  }), 120000);

  test('model analyses: the energy, the rooms, the waste and the service lives go by what is said, and nothing is kept (P-2783)', async (assert) => made(async (_keep, read) => {
    const was = [country.choice(), country.stateChoice()]; const number = D.require('analysis/energy-number'); const building = D.require('analysis/building-analysis');
    try {
      await country.set('SE'); const ds = await read(house(), 'Hus'); const kept = JSON.stringify([await number.kept(ds.id), await building.kept(ds.id)]);
      const parts = await ask(assert, 'energy', ds, { by: 'parts' }); assert.ok(parts.total > 0 && (parts.status === 'done' || why(parts).includes('unread')), JSON.stringify(parts.untried)); await ask(assert, 'energy', ds, { by: 'elements', edition: 'bbr29', building: 'house1', bridges: 5 });
      const one = await ask(assert, 'energy', ds, { by: 'number', heated_area: 150, electricity: 9000 }); const two = await ask(assert, 'energy', ds, { by: 'number', heated_area: 150, electricity: 18000 }); assert.ok(JSON.stringify(one.rows) !== JSON.stringify(two.rows), 'the energy given is what is counted'); await refused(assert, 'energy', ds, { by: 'frame' }, /frame/);
      for (const kind of building.KINDS) { const r = await ask(assert, 'building', ds, { kind }); assert.ok(r.rows.length || r.status === 'untried', kind); }
      await refused(assert, 'building', ds, {}, /kind/); assert.equal(JSON.stringify([await number.kept(ds.id), await building.kept(ds.id)]), kept, 'nothing is kept');
      for (const view of D.require('ui/analysis/inventory-panel').VIEWS) await ask(assert, 'waste_inventory', ds, { view }); await ask(assert, 'waste_inventory', ds, { view: 'flow', measure: 'volume' });
      const life = await ask(assert, 'service_life', ds, { start: 2030, years: 30 }); assert.ok(/2030/.test(life.summary) && why(life).includes('unread'), 'the kinds without a life are told: ' + JSON.stringify(life.untried));
      await country.set('DK'); const view = D.require('ui/analysis/energy-panel').views()[0]; assert.ok(view, 'Denmark has views of its own'); await ask(assert, 'energy', ds, { by: view }); await refused(assert, 'energy', ds, { by: 'number' }, /number/); return `${parts.total} parts`;
    } finally { await country.setState(null); await country.set(was[0]); if (was[1] && was[0] === 'DE') await country.setState(was[1]); }
  }), 180000);

  test('model analyses: air, pressure, sound and circuits are reckoned by the nets, with what they lack (P-2783)', async (assert) => made(async (_keep, read) => {
    const n = D.require('tests/fixtures/flow-net').start('luft.ifc'); n.part('Aggregat', 'IFCUNITARYEQUIPMENT', 'AIRHANDLER', '>ut'); n.run('K1', n.type('200x100', [0.2, 0.1]), [0, 0, 0], 10); n.part('Don1', 'IFCAIRTERMINAL', 'DIFFUSER', '<a'); n.joins('Aggregatut-K1a K1b-Don1a'); n.design('Don1', 180); n.system('LB01', 2.6);
    const ds = await read(n.file(), 'Luft'); const slow = await ask(assert, 'air_flow', ds, { velocity: 0.5 }); assert.deepEqual([slow.facts[0].value, slow.notes.some(Boolean)], [1, true], 'too fast, and the limit without its source is said'); assert.equal((await ask(assert, 'air_flow', ds, { velocity: 50, source: 'provet' })).facts[0].value, 0); assert.equal((await D.require('analysis/air-flow').choice(ds.id)).velocity, null, 'the limit is not kept');
    const bare = await ask(assert, 'pressure_drop', ds); assert.ok(bare.status !== 'done' && why(bare).includes('unread'), 'without a temperature nothing is certain'); const drop = await ask(assert, 'pressure_drop', ds, { medium: 'air', temperature: 20, roughness: 0.15 }); assert.ok(drop.rows.some((r) => r[4] > 0), JSON.stringify(drop.rows)); assert.equal((await ask(assert, 'pressure_drop', ds, { medium: 'water' })).status, 'untried');
    assert.equal((await ask(assert, 'duct_sound', ds, { reverberation: 0.5 })).status, 'untried', 'no rooms'); assert.equal((await ask(assert, 'electrical_load', ds)).status, 'untried', 'no circuits');
    const el = await read(D.require('tests/fixtures/electric-net').make('IFC4').file(), 'El'); const load = await ask(assert, 'electrical_load', el, { voltage: 230, temperature: 20, highest_drop: 0.6, source: 'provet' }); assert.ok(load.total === 4 && load.facts[0].value > 0, JSON.stringify(load.facts)); assert.ok(why(await ask(assert, 'electrical_load', el)).includes('unread'), 'without a voltage no current'); assert.equal((await ask(assert, 'air_flow', el)).status, 'untried'); return `${load.total} circuits`;
  }), 120000);

  test('model analyses: a road by stretches, the water\'s way beside an open one, and a drawing (P-2783)', async (assert) => made(async (_keep, read) => {
    const road = await read(D.require('tests/fixtures/road-fixture').text(1), 'Infart'); const by20 = await ask(assert, 'road_quantities', road); const whole = await ask(assert, 'road_quantities', road, { step: 0 }); assert.ok(by20.total > whole.total, `${by20.total} ${whole.total}`);
    const ground = await read(D.require('tests/fixtures/terrain-fixture').text(), 'Mark'); const runoff = await D.ensure(['draw'], () => D.require('analysis/runoff')); const got = await runoff.groundsOf(ground.id); assert.ok(got.terrains.length > 0, 'the fixture has ground');
    const open = await runoff.open(got.terrains[0], {}); try {
      const all = await ask(assert, 'water_way', ground); assert.ok(all.total === open.build.basins.length + open.build.more && all.total > 0, String(all.total)); const p = open.build.basins[0].at; const way = await ask(assert, 'water_way', ground, { x: p[0], y: p[1] }); assert.ok(way.facts.some((f) => f.name === 'ends'), JSON.stringify(way.facts));
      assert.ok(await open.at(p[0], p[1]), 'the one a person has open goes on'); assert.equal((await ask(assert, 'water_way', ground, { x: 1e7, y: 1e7 })).status, 'untried'); await refused(assert, 'water_way', ground, { x: 1 }, /y/);
    } finally { open.close(); }
    const dxf = await read(D.require('tests/fixtures/ifc').dxfFile(), 'Ritning'); const q = await ask(assert, 'drawing_quantities', dxf, { by: 'layer', then: 'type' }); assert.equal(q.rows.reduce((s, r) => s + r[2], 0), dxf.rowCount); assert.ok((await ask(assert, 'entity_types', dxf)).status); assert.equal((await ask(assert, 'areas', dxf)).status, 'untried', 'a drawing has no rooms'); return `${by20.total} rows`;
  }), 120000);

  test('plan analyses: a plan is summed up, listed and tried against the catalogue, which is also searched (P-2783)', async (assert) => made(async (keep) => {
    const plan = D.require('data/plan'); const geo = D.require('data/geo'); const rect = (x0, x1) => JSON.stringify({ type: 'Polygon', coordinates: [[[x0, 0], [x1, 0], [x1, 100], [x0, 100], [x0, 0]].map(([x, y]) => geo.swerefToWgs84(674000 + x, 6580000 + y))] });
    const rows = [{ objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP', geometri: rect(0, 200) }, { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'Kvartersmark', geometri: rect(0, 200) }].map((o) => plan.DP_COLUMNS.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : ['underkant', 'overkant'].includes(c.name) ? null : '') : o[c.name])));
    const create = (/** @type {any} */ info) => keep(D.require('data/dataset-files').createDataset({ name: 'Provplan', kind: 'plan', columns: plan.DP_COLUMNS, rows, meta: { plan: Object.assign({ slag: 'detaljplan', namn: 'Provplan', status: 'Laga kraft', crs: 'EPSG:3006' }, info) } })); const ds = await create({});
    assert.ok((await ask(assert, 'plan_summary', ds)).rows.some((r) => r[1] === 'Laga kraft')); assert.equal((await ask(assert, 'plan_provisions', ds)).total, 1); const areas = await ask(assert, 'plan_areas', ds); assert.ok(Math.abs(areas.rows[0][3] - 20000) < 100, JSON.stringify(areas.rows)); assert.equal((await ask(assert, 'plan_catalog', ds)).total, 1);
    const hits = await ask(assert, 'plan_search', ds, { query: 'bostäder', type: 'anvandning' }); const all = await ask(assert, 'plan_search', ds, { query: 'bostäder', expired: true }); assert.ok(hits.total > 0 && all.total >= hits.total, `${hits.total} ${all.total}`);
    const types = D.require('data/check-register').entry('analysis.plan_search').parameters.properties.type.enum; assert.deepEqual(types.filter(Boolean), D.require('data/plan-catalog').TYPES); const abroad = await create({ land: 'DK' }); assert.equal((await ask(assert, 'plan_catalog', abroad)).status, 'untried', 'the Swedish catalogue is not for a Danish plan'); assert.ok((await ask(assert, 'plan_areas', abroad)).total); return `${hits.total} hits`;
  }), 60000);

  test('model analyses: IfcOpenShell\'s tools answer when Python runs, and say so when it does not (P-2783)', async (assert) => made(async (_keep, read) => {
    const ds = await read(house(), 'Hus'); const { bridge } = D.require('data/python-bridge');
    if (!PY) { if (bridge.state === 'ready') return 'skipped: Python runs already'; const got = await commands.run('analysis.spatial_structure', { dataset: ds.id }, { trusted: false }); assert.ok(got.ok, got.error); assert.deepEqual([got.result.status, got.result.untried[0].why], ['untried', 'python']); return 'untried without Python'; }
    const tree = await ask(assert, 'spatial_structure', ds); const walls = await ask(assert, 'ifc_selection', ds, { query: 'IfcWall' }); const sets = await ask(assert, 'property_sets', ds, { ifc_class: 'IfcWall' }); const size = await ask(assert, 'geometry', ds, { ifc_class: 'IfcWall' }); assert.ok(tree.total > 2 && walls.total > 0 && sets.total === walls.total && size.total > 0, [tree.total, walls.total, sets.total, size.total].join()); return `${walls.total} walls`;
  }), 300000);
})();

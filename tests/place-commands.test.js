// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the commands for plans, map layers and drawings (P-2785; data/commands-places): the read tools answer, steps are tried
 * without changing anything, a change is one step of the log that is approved once and undone at once, an address is a change of one
 * step, and an operation that does not exist or is another kind's is told before the person is asked. Made-up data, nothing on the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); commands.setStrict(true);
  const register = D.require('data/command-register'); const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes');
  const t = D.require('ui/i18n').t; const geo = D.require('data/geo');
  const made = /** @type {string[]} */ ([]);
  const col = (/** @type {string} */ name, type = 'text') => ({ name, type });
  const box = (/** @type {number} */ e, /** @type {number} */ n, w = 100, h = 100) => `POLYGON ((${e} ${n}, ${e + w} ${n}, ${e + w} ${n + h}, ${e} ${n + h}, ${e} ${n}))`;
  const wgs = (/** @type {string} */ wkt) => geo.toWgs84(geo.wktToGeoJson(wkt), 'EPSG:3006');
  const layer = async (/** @type {string} */ name) => { const d = await datasets.create({ name, columns: [col('namn'), col('antal', 'integer'), col('geometri')], rows: [['Parken', 3, JSON.stringify(wgs(box(512000, 6571000)))], ['Torget', 5, JSON.stringify(wgs(box(512500, 6571000, 50, 50)))]] }); made.push(d.id); return d; };
  const rows = async (/** @type {string} */ id, sql = 'select rowid, * from data order by rowid') => { const r = await (await datasets.ensureOpen(id)).engine.exec(sql); return r[0] ? r[0].values : []; };
  const steps = async (/** @type {string} */ id) => (await recipes.steps(id)).length;
  /** Runs one and gives its answer. */
  async function run(assert, name, args, options = {}) { const r = await commands.run(name, args, options); assert.ok(r.ok, `${name}: ${r.error}`); return r.result; }
  /** Approves, and counts how many times it was asked. */
  function asker() { const seen = /** @type {any[]} */ ([]); return { seen, approve: async (/** @type {any} */ cmd, /** @type {any} */ args) => { seen.push(D.require('data/step-words').title(cmd.name, args)); return true; } }; }

  test('place commands: a map layer is read, tried and changed as one step, by the command and by its address', async (assert) => {
    const a = await layer('Platser A'); const other = await layer('Platser B'); const before = JSON.stringify(await rows(a.id)); const n = await steps(a.id);
    const o = await run(assert, 'query_layer', { dataset: a.name, tool: 'get_layer_overview', arguments: null }); assert.deepEqual([o.features, o.grid], [2, 'EPSG:3006']);
    const list = await run(assert, 'layer.list_features', { dataset: a.id, contains: 'torg' }); assert.deepEqual(list.features.map((/** @type {any} */ f) => f.name), ['Torget'], 'an address that reads asks nobody');
    const change = [{ tool: 'add_feature', geometry_wkt: box(513000, 6571000, 40, 40), values: [{ field: 'namn', value: 'Lekplatsen' }] }, { tool: 'layer.set_values', id: 'new-1', values: [{ field: 'antal', value: 9 }] }, { tool: 'add_feature', copy_from: other.name + '#2', values: [{ field: 'namn', value: 'Kopian' }] }];
    const tried = await run(assert, 'check_layer_changes', { dataset: a.id, steps: change });
    assert.deepEqual([tried.wrong, tried.preview.errors.length, tried.steps.map((/** @type {any} */ s) => s.made.ref || null)], [0, 0, ['new-1', null, 'new-2']], JSON.stringify(tried)); assert.equal(JSON.stringify(await rows(a.id)), before, 'a trial changes nothing');
    assert.equal((await commands.run('change_layer', { dataset: a.id, steps: change })).refused, true, 'not without the person');
    const ask = asker(); const done = await run(assert, 'change_layer', { dataset: a.id, steps: change, note: 'Prov' }, ask);
    assert.deepEqual([done.done, ask.seen, await steps(a.id)], [true, [t('commands.do.change_layer', { n: 3 })], n + 1], 'asked once, one step'); const now = await rows(a.id);
    assert.deepEqual(now.slice(2).map((/** @type {any[]} */ r) => [r[1], r[2]]), [['Lekplatsen', 9], ['Kopian', null]]);
    const there = geo.fromWgs84(...geo.firstCoordinate(JSON.parse(now[3][3]).coordinates), 3006); assert.ok(Math.hypot(there[0] - 512500, there[1] - 6571000) < 1, 'the copied place: ' + there);
    await run(assert, 'undo', { dataset: a.id }, asker()); assert.equal(JSON.stringify(await rows(a.id)), before, 'one undo takes all of it back');
    // Nothing is done when one of the steps is wrong.
    const half = await run(assert, 'change_layer', { dataset: a.id, steps: [change[0], { tool: 'delete_feature', id: '1' }, { tool: 'manage_changeset', action: 'clear' }, { tool: 'add_feature', copy_from: other.name + '#99' }] }, asker());
    assert.deepEqual([half.done, half.wrong, JSON.stringify(await rows(a.id)) === before], [false, 3, true], JSON.stringify(half)); assert.ok(/confirm true/.test(half.steps[1].error) && half.steps[2].error.includes('list_operations'), JSON.stringify(half.steps));
    const one = await commands.run('layer.delete_feature', { dataset: a.id, id: '1' }, asker()); assert.ok(!one.ok && /confirm/.test(one.error || ''), 'an address that was not done is an error: ' + JSON.stringify(one));
    await run(assert, 'layer.delete_feature', { dataset: a.id, id: '1', confirm: true }, asker()); assert.deepEqual((await rows(a.id)).map((/** @type {any[]} */ r) => r[1]), ['Torget']);
    const none = asker(); const wrong = await commands.run('layer.add_area', { dataset: a.id }, none); assert.ok(!wrong.ok && wrong.error === t('commands.err.place.tool', { name: 'add_area', group: 'layer' }) && !none.seen.length, 'told before anyone is asked: ' + JSON.stringify(wrong));
    return 'ok';
  }, 60000);

  test('place commands: a comprehensive and a detailed plan have their own operations, and another country\'s plan is left alone', async (assert) => {
    const planNew = D.require('data/plan-new'); const op = await planNew.create({ name: 'Provöversikt', kommunkod: '1880', description: 'Bostäder.' }); made.push(op.id); const dp = await planNew.createDetailed({ name: 'Provdetalj', kommunkod: '1880', syfte: 'Bostäder.' }); made.push(dp.id);
    const area = { tool: 'add_area', theme: 'markochvattenanvandning', content_type: null, name: 'Norra ängen', precision: null, geometry_wkt: box(512000, 6571000, 800, 800), copy_from: null };
    const ask = asker(); const done = await run(assert, 'change_plan', { dataset: op.id, steps: [area, { tool: 'add_section', heading: 'Bostäder', text: 'Här byggs bostäder.', type: null, after: null, areas: ['new-1'] }] }, ask);
    assert.deepEqual([done.done, ask.seen], [true, [t('commands.do.change_plan', { n: 2 })]], JSON.stringify(done)); const links = await run(assert, 'plan.list_links', { dataset: op.id }); assert.equal(links.count === undefined ? links.links.length : links.count, 1, JSON.stringify(links));
    const E = 674000; const N = 6580000; const house = (await run(assert, 'query_plan', { dataset: dp.id, tool: 'search_catalogue', arguments: { text: 'Bostäder', kind: 'anvandning', form: 'Kvartersmark', limit: 5 } })).provisions[0].catalogue_id;
    const detail = [{ tool: 'add_provision', kind: 'planomrade', geometry_wkt: box(E, N, 100, 60) }, { tool: 'add_provision', kind: 'anvandning', catalogue_id: house, geometry_wkt: box(E, N, 100, 50) }];
    const tried = await run(assert, 'check_plan_changes', { dataset: dp.id, steps: detail }); assert.deepEqual([tried.wrong, tried.preview.plan_area_ha, tried.preview.use_area_ha, (await rows(dp.id)).length], [0, 0.6, 0.5, 0], JSON.stringify(tried));
    await run(assert, 'change_plan', { dataset: dp.id, steps: detail }, asker()); assert.equal((await rows(dp.id)).length, 2);
    const list = await run(assert, 'plan.list_provisions', { dataset: dp.id }); const use = list.areas.find((/** @type {any} */ p) => p.kind === 'anvandning'); assert.ok(use, JSON.stringify(list).slice(0, 300));
    await run(assert, 'plan.edit_provision', { dataset: dp.id, objektid: use.objektid, label: 'Kvarteret' }, asker()); assert.equal((await rows(dp.id, 'select etikett from data where objekttyp = \'anvandning\''))[0][0], 'Kvarteret');
    for (const [id, name] of [[dp.id, 'add_area'], [op.id, 'add_provision'], [dp.id, 'make_coffee']]) { const none = asker(); const r = await commands.run('plan.' + name, { dataset: id }, none); assert.ok(!r.ok && r.error === t('commands.err.place.tool', { name, group: 'plan' }) && !none.seen.length, JSON.stringify(r)); }
    const german = await planNew.createDetailed({ name: 'Provplan DE', kommunkod: '1880', syfte: 'Prov.' }); made.push(german.id); (await datasets.ensureOpen(german.id)).meta.plan.land = 'DE';
    const far = await commands.run('query_plan', { dataset: german.id, tool: 'get_plan_overview', arguments: null }); assert.equal(far.error, t('commands.err.plan.land', { name: german.name }));
    const table = await layer('Platser C'); assert.equal((await commands.run('query_plan', { dataset: table.id, tool: 'get_plan_overview', arguments: null })).error, t('commands.err.plan', { name: table.name }));
    return 'ok';
  }, 90000);

  test('place commands: a drawing is changed in its own file, and which step cannot be done is told', async (assert) => {
    const text = ['0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', 'VÄGG', '10', '0', '20', '0', '11', '4', '21', '0', '0', 'TEXT', '8', '0', '10', '1', '20', '1', '40', '0.25', '1', 'Rum', '0', 'ENDSEC', '0', 'EOF'].join('\r\n') + '\r\n';
    const d = await D.ensure(['import'], () => D.require('io/import').run(new File([text], 'plan.dxf'), { format: 'model' }, null, 'Provritning')); made.push(d.id);
    const read = async () => (await run(assert, 'run_sql', { dataset: d.id, sql: 'select id, typ, lager, text from data order by id' })).rows; const was = JSON.stringify(await read()); const n = await steps(d.id);
    const good = [{ tool: 'move_objects', ids: [1], dx: 10, dy: 0 }, { tool: 'set_text', ids: [2], text: 'Kök' }, { tool: 'add_circle', center: [5, 5], radius: 1, layer: 'Pelare' }, { tool: 'add_polyline', points: [[0, 0], [1, 0], [1, 1]], closed: true }];
    const tried = await run(assert, 'check_drawing_changes', { dataset: d.id, steps: good }); assert.deepEqual([tried.wrong, tried.steps.length, JSON.stringify(await read()) === was], [0, 4, true], JSON.stringify(tried));
    const bad = await run(assert, 'check_drawing_changes', { dataset: d.id, steps: [good[0], { tool: 'move_objects', ids: [99], dx: 1, dy: 1 }, good[1]] }); assert.deepEqual([bad.wrong, bad.steps.map((/** @type {any} */ s) => !!s.error), bad.steps[1].error], [1, [false, true, false], t('dxf.err.object')], JSON.stringify(bad));
    const odd = await run(assert, 'check_drawing_changes', { dataset: d.id, steps: [{ tool: 'add_line', from: [0, 0] }] }); assert.equal(odd.wrong, 1, 'an argument is missing');
    const ask = asker(); const done = await run(assert, 'change_drawing', { dataset: d.id, steps: good, note: 'Köket ritat' }, ask); assert.deepEqual([done.done, done.objects, done.added, ask.seen.length, await steps(d.id)], [true, 4, 2, 1, n + 1], JSON.stringify(done));
    const now = JSON.stringify(await read()); assert.ok(/Kök/.test(now) && /CIRCLE/.test(now) && /Pelare/.test(now), now);
    await run(assert, 'drawing.delete_objects', { dataset: d.id, ids: [3] }, asker()); assert.ok(!/CIRCLE/.test(JSON.stringify(await read())));
    await run(assert, 'undo', { dataset: d.id }, asker()); await run(assert, 'undo', { dataset: d.id }, asker()); assert.equal(JSON.stringify(await read()), was, 'as it was');
    const table = await layer('Platser D'); const none = asker(); const no = await commands.run('drawing.move_objects', { dataset: table.id, ids: [1], dx: 1, dy: 1 }, none); assert.ok(no.error === t('commands.err.drawing', { name: table.name }) && !none.seen.length);
    return 'ok';
  }, 60000);

  test('place commands: every operation is listed and described, and the register\'s reads are the tools\'', async (assert) => {
    const seen = {}; let n = 0;
    for (const group of ['plan', 'layer', 'drawing']) {
      const got = await run(assert, 'list_operations', { group }); assert.ok(got.groups.includes(group) && got.groups.filter((/** @type {string} */ g) => g === group).length === 1, String(got.groups));
      const own = got.operations.filter((/** @type {any} */ x) => x.address.startsWith(group + '.')); seen[group] = Array.from(new Set(own.filter((/** @type {any} */ x) => !x.writes).map((/** @type {any} */ x) => x.id))).sort();
      for (const x of own) { const said = await run(assert, 'describe_operation', { operation: x.address }); assert.ok(said.address === x.address && said.help && said.parameters.properties, x.address); n++; }
    }
    assert.deepEqual(seen, { plan: register.READS.plan.slice().sort(), layer: register.READS.layer.slice().sort(), drawing: [] });
    const both = await run(assert, 'describe_operation', { operation: 'plan.get_plan_overview' }); assert.equal(both.for, 'plan');
    return n + ' operations';
  }, 60000);

  test('place commands: cleanup', async () => { for (const id of made) await datasets.remove(id, { permanent: true }).catch(() => {}); });
})();

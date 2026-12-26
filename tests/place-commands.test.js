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

  test('place commands: a German plan is read and changed in its own XPlanGML file, with refs, and what is wrong is told by its step (P-2848)', async (assert) => {
    await D.ensure(['plan', 'import', 'xplan']); const country = D.require('data/country'); const before = country.choice(); const { E0, N0, make } = D.require('tests/fixtures/xplan-plan'); const importer = D.require('io/import'); const ops = D.require('data/xplan-ops');
    const p = (/** @type {number} */ x, /** @type {number} */ y) => `${E0 + x} ${N0 + y}`; const wkt = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) => `POLYGON ((${[p(x, y), p(x + w, y), p(x + w, y + h), p(x, y + h), p(x, y)].join(', ')}))`;
    try {
      await country.set('DE'); const d = await importer.run(new File([make('6.0')], 'plan.gml'), {}, null, 'Provplan tysk'); made.push(d.id);
      const over = await run(assert, 'query_plan', { dataset: d.id, tool: 'get_plan_overview', arguments: null }); assert.deepEqual([over.standard, over.kind, over.plan_id, over.coordinate_system, over.extent, over.changeable, over.parts[0].id], ['XPlanGML 6.0', 'Bebauungsplan', 'p', 'EPSG:25832', [E0, N0, E0 + 200, N0 + 100], true, 'b'], JSON.stringify(over));
      const list = await run(assert, 'plan.list_objects', { dataset: d.id, class: 'BP_BaugebietsTeilFlaeche' }); assert.deepEqual([list.count, list.objects[0].id, list.objects[0].word, list.objects[0].area_ha], [1, 'wa', 'Baugebiet', 1], JSON.stringify(list));
      const wa = await run(assert, 'plan.get_object', { dataset: d.id, id: 'wa' }); const prop = (/** @type {any} */ o, /** @type {string} */ name) => o.properties.find((/** @type {any} */ x) => x.name === name);
      assert.deepEqual([prop(wa, 'GRZ').value, wa.texts, wa.geometry_wkt, wa.other], ['0.40', ['t1'], wkt(0, 0, 100, 100), ['flaechenschluss', 'notiz']], JSON.stringify(wa)); assert.ok(prop(wa, 'besondereArtDerBaulNutzung').meaning, 'a code in words');
      const may = await run(assert, 'plan.list_properties', { dataset: d.id, class: 'BP_GruenFlaeche' }); assert.ok(may.purpose.several && may.purpose.codes.some((/** @type {any} */ c) => c.code === '1000' && c.meaning) && may.properties.some((/** @type {any} */ x) => x.name === 'rechtscharakter' && x.must && x.codes.length), JSON.stringify(may).slice(0, 500));
      const n = await steps(d.id); const all = [{ tool: 'set_property', id: 'wa', name: 'GRZ', value: '0,35' }, { tool: 'set_height', id: 'wa', index: null, values: [{ name: 'h', value: '9.5' }, { name: 'bezugspunkt', value: '2000' }] }, { tool: 'set_purpose', id: 'gr', codes: ['1000'] },
        { tool: 'move_corners', moves: [{ from: [E0 + 100, N0], to: [E0 + 110, N0] }, { from: [E0 + 100, N0 + 100], to: [E0 + 110, N0 + 100] }] }, { tool: 'add_zone', class: 'BP_UeberbaubareGrundstuecksFlaeche', geometry_wkt: wkt(10, 50, 60, 30), values: [{ name: 'Z', value: '2' }] }, { tool: 'add_text', text: 'Nur Gründächer.', key: '3', objects: ['new-1'] }, { tool: 'link_text', id: 'gr', text: 'new-2' }];
      const tried = await run(assert, 'check_plan_changes', { dataset: d.id, steps: all }); assert.deepEqual([tried.wrong, tried.preview.errors, tried.preview.areas, tried.preview.cover, tried.steps[4].made.ref], [0, [], [], null, 'new-1'], JSON.stringify(tried));
      assert.ok(tried.steps[0].description.includes('0.40 → 0.35') && tried.preview.not_tried.length, JSON.stringify(tried.steps[0])); assert.equal(await steps(d.id), n, 'nothing is changed by trying');
      const ask = asker(); const done = await run(assert, 'change_plan', { dataset: d.id, steps: all, note: 'Nach der Auslegung' }, ask); assert.deepEqual([done.done, ask.seen.length, await steps(d.id)], [true, 1, n + 1], JSON.stringify(done));
      const list2 = await run(assert, 'plan.list_objects', { dataset: d.id, class: 'BP_UeberbaubareGrundstuecksFlaeche' }); const zone = await run(assert, 'plan.get_object', { dataset: d.id, id: list2.objects[1].id }); assert.deepEqual([zone.id === done.steps[4].made.id, prop(zone, 'Z').value, zone.texts.length], [true, '2', 1], JSON.stringify([zone, done.steps[4]]));
      const after = await run(assert, 'plan.get_object', { dataset: d.id, id: 'wa' }); assert.deepEqual([after.heights[0].values.length, after.area_ha], [2, 1.1], JSON.stringify(after));
      // Each wrong step is told by itself, and an area left without cover is told, though it stops nothing.
      const bad = await run(assert, 'check_plan_changes', { dataset: d.id, steps: [{ tool: 'set_property', id: 'nope', name: 'GRZ', value: '1' }, { tool: 'set_property', id: 'wa', name: 'GRZ', value: 'viel' }, { tool: 'set_shape', id: 'wa', geometry_wkt: 'POLYGON ((8.7 50.1, 8.8 50.1, 8.8 50.2, 8.7 50.1))' }, { tool: 'delete_object', id: 'gr' }, { tool: 'add_provision', kind: 'egenskap' }] });
      assert.deepEqual([bad.wrong, /list_objects/.test(bad.steps[0].error), /EPSG:25832/.test(bad.steps[2].error), /confirm true/.test(bad.steps[3].error), bad.steps[4].error], [5, true, true, true, t('commands.err.place.tool', { name: 'add_provision', group: 'plan' })], JSON.stringify(bad));
      const gap = await run(assert, 'check_plan_changes', { dataset: d.id, steps: [{ tool: 'delete_object', id: 'gr', confirm: true }] }); assert.deepEqual([gap.wrong, gap.preview.areas.length, gap.preview.errors], [0, 1, []], JSON.stringify(gap));
      assert.equal(await steps(d.id), n + 1); assert.ok((await ops.fileOf(d.id)).text.includes('<eigen:notiz art="x"><![CDATA[bleibt < so >]]></eigen:notiz>'), 'what the app does not know is kept');
      const has = async () => (await run(assert, 'list_operations', { group: 'plan' })).operations.some((/** @type {any} */ x) => x.address === 'plan.set_property' && x.for === 'german_plan'); assert.ok(await has(), 'listed with Germany\'s package');
      await country.set('NO'); assert.ok(!(await has())); const no = await commands.run('change_plan', { dataset: d.id, steps: [all[0]], note: null }, asker()); assert.ok(JSON.stringify(no).includes(t('commands.err.plan.edit', { name: 'Provplan tysk' })), JSON.stringify(no)); await run(assert, 'plan.get_object', { dataset: d.id, id: 'wa' });
      return 'ok';
    } finally { await country.set(before); }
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

  test('place commands: a plan\'s own facts, documents and decision are read, changed and checked as the form does, and two of its files compared (P-2855, P-2859)', async (assert) => {
    const planNew = D.require('data/plan-new'); const info = async (/** @type {string} */ id) => (await datasets.ensureOpen(id)).meta.plan; const fact = (/** @type {any} */ r, /** @type {string} */ name) => (r.facts.find((/** @type {any} */ f) => f.fact === name) || {}).value;
    const dp = await planNew.createDetailed({ name: 'Provfakta', kommunkod: '1880', syfte: 'Bostäder.' }); made.push(dp.id); const first = await run(assert, 'query_plan', { dataset: dp.id, tool: 'get_plan_facts', arguments: null });
    assert.deepEqual([fact(first, 'name'), fact(first, 'purpose'), fact(first, 'designation')], ['Provfakta', 'Bostäder.', null]); const status = first.facts.find((/** @type {any} */ f) => f.fact === 'status'); assert.ok(status.allowed.length > 2 && status.label, JSON.stringify(status));
    const set = (/** @type {any[]} */ ...facts) => ({ tool: 'set_plan_facts', facts: facts.map(([f, v]) => ({ fact: f, value: v })) }); const paper = (/** @type {any} */ a) => Object.assign({ tool: 'set_plan_document', link: null, date: null, remove: null }, a);
    const other = status.allowed.find((/** @type {string} */ x) => x !== status.value); const n = await steps(dp.id); const before = JSON.stringify(await info(dp.id));
    // Each fault is told by its step, and nothing is done.
    const bad = await run(assert, 'check_plan_changes', { dataset: dp.id, steps: [set(['status', other]), set(['status', 'påhittad']), set(['legal_force_date', '2026-02-30']), set(['implementation_months', '5 år']), set(['boundaries_corrected', 'true']), set(['position_date', '2026-01-02']), set(['colour', 'x']), paper({ kind: 'plankarta', name: 'Karta', link: 'kartan.pdf' }), paper({ kind: 'övrigt', name: 'Finns inte', remove: true })] });
    assert.equal(bad.wrong, 9, JSON.stringify(bad.steps)); assert.deepEqual(bad.steps.map((/** @type {any} */ x) => String(x.error).split(':')[0]), ['status_date', 'status', 'legal_force_date', 'implementation_months', 'boundaries_corrected and planning_basis_checked', 'position_method', 'fact', 'link', 'name'], JSON.stringify(bad.steps));
    const ask = asker(); const done = await run(assert, 'change_plan', { dataset: dp.id, note: null, steps: [set(['designation', 'DP 7'], ['status', other], ['status_date', '2026-05-04'], ['implementation_months', '60'], ['boundaries_corrected', 'true'], ['planning_basis_checked', 'false']), set(['position_method', 'digital'], ['position_uncertainty', '0,5']),
      paper({ kind: 'plankarta', name: 'Plankarta', link: 'https://kommunen.example/karta.pdf' }), paper({ kind: 'övrigt', name: 'Bullerutredning', date: '2026-01-15' }), paper({ kind: 'plankarta', name: 'Plankartan', date: '2026-05-04' })] }, ask);
    assert.deepEqual([done.done, ask.seen.length, await steps(dp.id)], [true, 1, n + 1], JSON.stringify(done)); const now = await run(assert, 'plan.get_plan_facts', { dataset: dp.id });
    assert.deepEqual(['designation', 'status', 'status_date', 'implementation_months', 'boundaries_corrected', 'planning_basis_checked', 'position_method', 'position_uncertainty'].map((k) => fact(now, k)), ['DP 7', other, '2026-05-04', '60', true, false, 'digital', '0.5']);
    assert.deepEqual(now.documents.map((/** @type {any} */ d) => [d.kind, d.name, d.link, d.date]), [['plankarta', 'Plankartan', 'https://kommunen.example/karta.pdf', '2026-05-04'], ['övrigt', 'Bullerutredning', null, '2026-01-15']]);
    await run(assert, 'undo', { dataset: dp.id }, asker()); assert.equal(JSON.stringify(await info(dp.id)), before, 'one undo takes all the facts back');
    // A comprehensive plan: its decision and its basis by kind.
    const op = await planNew.create({ name: 'Provöversikt fakta', kommunkod: '1880', description: 'Bostäder.' }); made.push(op.id); const had = await run(assert, 'query_plan', { dataset: op.id, tool: 'get_plan_facts', arguments: null }); assert.ok(had.document_kinds.length > 1, JSON.stringify(had).slice(0, 400));
    const kind = had.document_kinds[0]; await run(assert, 'change_plan', { dataset: op.id, note: null, steps: [set(['decided_by', 'Provkommun'], ['reference_number', 'KS 2026/7'], ['adoption_date', '2026-06-01'], ['born_digital', 'true']), paper({ kind, name: 'Underlaget', link: 'https://kommunen.example/u.pdf', date: '2026-02-03' })] }, asker());
    const op2 = await run(assert, 'plan.get_plan_facts', { dataset: op.id }); assert.deepEqual([fact(op2, 'decided_by'), fact(op2, 'reference_number'), fact(op2, 'adoption_date'), fact(op2, 'born_digital')], ['Provkommun', 'KS 2026/7', '2026-06-01', true]);
    assert.deepEqual(op2.documents, [{ kind, name: 'Underlaget', link: 'https://kommunen.example/u.pdf', date: '2026-02-03' }]); await run(assert, 'plan.set_plan_document', { dataset: op.id, kind, name: 'underlaget', link: null, date: null, remove: true }, asker()); assert.equal((await run(assert, 'plan.get_plan_facts', { dataset: op.id })).documents.length, 0);
    // Two files of the plan: a use more and another day; the other kind of plan is not compared.
    const E = 674000; const N = 6580000; const house = (await run(assert, 'query_plan', { dataset: dp.id, tool: 'search_catalogue', arguments: { text: 'Bostäder', kind: 'anvandning', form: 'Kvartersmark', limit: 5 } })).provisions[0].catalogue_id;
    await run(assert, 'change_plan', { dataset: dp.id, note: null, steps: [{ tool: 'add_provision', kind: 'planomrade', geometry_wkt: box(E, N, 100, 60) }, set(['designation', 'DP 7'], ['adoption_date', '2026-03-01'])] }, asker()); const later = await datasets.duplicate(dp.id, { name: 'Provfakta antagen' }); made.push(later.id);
    await run(assert, 'change_plan', { dataset: later.id, note: null, steps: [{ tool: 'add_provision', kind: 'anvandning', catalogue_id: house, geometry_wkt: box(E, N, 100, 50) }, set(['adoption_date', '2026-04-01'])] }, asker());
    const found = await run(assert, 'query_plan', { dataset: later.id, tool: 'compare_versions', arguments: null }); assert.ok(found.versions.some((/** @type {any} */ v) => v.dataset === dp.id) && found.compared === null, JSON.stringify(found));
    const diff = (await run(assert, 'plan.compare_versions', { dataset: later.id, with: 'Provfakta' })).compared; assert.deepEqual([diff.same_plan, diff.added_count, diff.removed_count, diff.changed_count, diff.same], [true, 1, 0, 0, 1], JSON.stringify(diff));
    assert.ok(Math.abs(diff.added[0].area_m2 - 5000) < 10 && diff.facts.some((/** @type {any} */ f) => f.fact === 'adoption_date'), JSON.stringify(diff));
    const none = await commands.run('query_plan', { dataset: later.id, tool: 'compare_versions', arguments: { with: op.id } }); assert.ok(!none.ok && /not the same kind/.test(none.error || ''), JSON.stringify(none));
    return 'ok';
  }, 90000);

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

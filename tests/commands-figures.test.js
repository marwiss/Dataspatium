// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the commands compare_saved_version, list_quantities, create_quantity_list and compute_climate (P-2765), and of the two
 * comparisons of models with each other: the app's own (data/model-diff), which needs no Python, and the core's (compare_versions)
 * say the same of the same pair of files. Made-up houses and a made-up climate database; nothing touches the net, and the pair is
 * held against the core only where Python is at hand.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands');
  const datasets = D.require('data/datasets');
  const idb = D.require('platform/storage/idb');
  const small = D.require('tests/fixtures/small-ifc');
  const t = D.require('ui/i18n').t;
  commands.setStrict(true); // every answer is compared with the register
  const DB = 'klimat:databas';
  /** @type {string[]} */ const created = [];
  const run = async (name, args, options = { approve: async () => true }) => commands.run(name, args, options);
  const good = async (name, args) => { const r = await run(name, args); if (!r.ok) throw new Error(name + ': ' + r.error); return r.result; };
  async function read(text, name) { const d = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); created.push(d.id); return d; }
  /** Two concrete walls, one without a quantity, and one of a material that no database has. */
  function house(name, length = 5) {
    const s = small.start({ name: name + '.ifc' }); const wall = (x, called) => s.add(`IFCWALL('${s.G()}',$,'${called}',$,$,#${s.place(x)},#${s.box(length, 0.2, 1)},$,.SOLIDWALL.)`);
    const a = wall(0, 'V1'); const b = wall(10, 'V2'); s.contain(s.storeys[0], [a, b]);
    s.properties([a, b], 'Pset_WallCommon', { LoadBearing: 'IFCBOOLEAN(.T.)', IsExternal: 'IFCBOOLEAN(.T.)' });
    s.quantities([a], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', length * 0.2], NetSideArea: ['AREA', length] });
    for (const [x, material] of [[a, 'Betong'], [b, 'Qwertium']]) s.add(`IFCRELASSOCIATESMATERIAL('${s.G()}',$,$,$,(#${x}),#${s.add(`IFCMATERIAL('${material}',$,$)`)})`);
    return s.text();
  }

  test("commands-figures: the app's own comparison and the core's say the same of the same pair of files", async (assert) => {
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['engines', 'recipes', 'model-new', 'bearbeta']);
    const { bridge } = D.require('data/python-bridge'); const text = D.require('tests/fixtures/plan-house').house;
    const wall = /=IFCWALL\('([^']+)',([^,]*),'([^']*)'/.exec(text); const door = /=IFCDOOR\('([^']+)'/.exec(text); assert.ok(wall && door, 'the fixture has a wall and a door');
    const NEW_DOOR = '0NyDorr000000000000001'; const NEW_WALL = '0NyVagg000000000000001';
    const renamed = text.replace(wall[0], wall[0].slice(0, -wall[3].length - 1) + "Nytt namn'").replace(door[0], door[0].replace(door[1], NEW_DOOR));
    const at = renamed.lastIndexOf('ENDSEC;'); const later = renamed.slice(0, at) + `#990001=IFCWALL('${NEW_WALL}',$,'Tillagd',$,$,#442,$,$,$);\n` + renamed.slice(at);
    const a = await read(text, 'Par tidigare'); const b = await read(later, 'Par senare');
    await bridge.start();
    /** The app's answer in the core's words, with the pair of the same part taken out of the core's added and removed. */
    const both = async (from, to) => {
      const core = await good('compare_versions', { a: from.id, b: to.id });
      const own = await D.require('data/model-diff').diff(to.id, { datasetId: from.id });
      const pairs = (core.replaced || []).map((x) => [x.old, x.new]); const paired = new Set(pairs.flat());
      const guids = (list) => list.map((x) => x.guid).filter((g) => !paired.has(g)).sort();
      const names = (list, k) => list.flatMap((x) => (k === 'attributes' ? x.attributes.filter((f) => f.path === 'Name').map((f) => [x.guid, f.old, f.new]) : x.fields.filter((f) => f.name === 'namn').map((f) => [x.guid, f.there, f.here])));
      const said = { added: guids(core.added), removed: guids(core.removed), pairs, changed: guids(core.changed.filter((x) => x.attributes.length)), names: names(core.changed, 'attributes') };
      assert.deepEqual({ added: guids(own.onlyHere), removed: guids(own.onlyThere), pairs: own.renewed.map((x) => [x.guidThere, x.guid]), changed: guids(own.changed), names: names(own.changed, 'fields') }, said, from.name + ' → ' + to.name);
      return said;
    };
    assert.deepEqual(await both(a, b), { added: [NEW_WALL], removed: [], pairs: [[door[1], NEW_DOOR]], changed: [wall[1]], names: [[wall[1], wall[3], 'Nytt namn']] });
    assert.deepEqual(await both(b, a), { added: [], removed: [NEW_WALL], pairs: [[NEW_DOOR, door[1]]], changed: [wall[1]], names: [[wall[1], 'Nytt namn', wall[3]]] }, 'and the other way round');
    return 'ok';
  }, 900000);

  test("commands-figures: the core tells an element's place, form and property when two versions are compared, with the app's own IfcOpenShell (P-2810)", async (assert) => {
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['engines', 'recipes', 'model-new', 'bearbeta']); const { bridge } = D.require('data/python-bridge'); const text = D.require('tests/fixtures/ifc').ifcText({ walls: 3 }).replace(/[^\x00-\x7f]/g, (c) => '\\X2\\' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '\\X0\\');
    const swap = (s, a, b) => { assert.ok(s.includes(a), a); return s.replace(a, b); }; const wall = (tag) => (new RegExp(`IFCWALL\\('([^']{22})'[^;]*'${tag}',`).exec(text) || [])[1];
    // The second wall 250 mm along x, the first 100 mm higher and of another fire rating; each stands first of its kind in the file.
    const later = swap(swap(swap(text, 'IFCCARTESIANPOINT((5000.,0.,0.))', 'IFCCARTESIANPOINT((5250.,0.,0.))'), ',2500.);', ',2600.);'), "'FireRating',$,IFCLABEL('EI60')", "'FireRating',$,IFCLABEL('EI90')");
    const a = await read(text, 'Läge tidigare'); const b = await read(later, 'Läge senare'); await bridge.start(); const version = () => bridge.engine.evalJson('__import__("json").dumps(__import__("ifcopenshell").version)');
    for (const by_guid of [false, true]) for (const whole of [false, true]) {
      const got = await good('compare_versions', { a: a.id, b: b.id, by_guid, whole }); const of = (tag) => got.changed.find((x) => x.guid === wall(tag)) || { attributes: [] }; const what = JSON.stringify([by_guid, whole, got]).slice(0, 1500);
      assert.deepEqual([got.by, got.added, got.removed, got.changed.length], [by_guid ? 'guid' : 'step', [], [], 2], what); const paths = (x) => x.attributes.map((y) => y.path).sort();
      assert.deepEqual([paths(of('V12')), paths(of('V11'))], [['ObjectPlacement'], ['Pset_WallCommon.FireRating', 'Representation']], what); assert.ok(Math.abs(of('V12').moved.vector[0] - 0.25) < 1e-9 && !of('V11').moved, what);
      const fire = of('V11').attributes.find((x) => x.path === 'Pset_WallCommon.FireRating'); assert.deepEqual([fire.old, fire.new], ['EI60', 'EI90'], what); assert.ok(!/"unread"/.test(JSON.stringify(got)), 'all of it was read: ' + what);
    }
    return 'IfcOpenShell ' + String(await version());
  }, 600000);

  test('commands-figures: a table is held against a saved version, by its rows and columns', async (assert) => {
    const d = await datasets.create({ name: 'Versionsprov', columns: [{ name: 'rum', type: 'text' }, { name: 'area', type: 'integer' }], rows: [['Hall', 4]] }); created.push(d.id);
    const none = await run('compare_saved_version', { dataset: d.id });
    assert.ok(!none.ok && none.error === t('commands.err.version.none', { name: 'Versionsprov' }), none.error);
    const v = await datasets.snapshot(d.id, 'Första');
    await datasets.rebuild(d.id, { columns: [{ name: 'rum', type: 'text' }, { name: 'höjd', type: 'number' }], rows: [['Hall', 2.4], ['Kök', 2.4]] });
    const got = await good('compare_saved_version', { dataset: 'Versionsprov' });
    assert.deepEqual([got.kind, got.version.number, got.version.label, got.rows, got.columns.added.length, got.columns.removed, got.parts], ['table', v.n, 'Första', { then: 1, now: 2 }, 1, ['area'], []]);
    const wrong = await run('compare_saved_version', { dataset: d.id, version: 99 });
    assert.ok(!wrong.ok && wrong.error.includes('99') && wrong.error.includes(String(v.n)), wrong.error);
  });

  test('commands-figures: versions are listed, saved and put back, and what was before is kept', async (assert) => {
    const cols = [{ name: 'rum', type: 'text' }]; const d = await datasets.create({ name: 'Tillbakaprov', columns: cols, rows: [['Hall']] }); created.push(d.id);
    assert.deepEqual(await good('list_versions', { dataset: d.id }), { dataset: 'Tillbakaprov', versions: [] });
    const no = await commands.run('create_version', { dataset: d.id, label: null }); assert.ok(!no.ok && no.refused, 'never without the person');
    const first = (await good('create_version', { dataset: d.id, label: 'Ett rum' })).version; assert.ok(first.number === 1 && first.label === 'Ett rum' && first.bytes > 0 && first.holds, JSON.stringify(first));
    await datasets.rebuild(d.id, { columns: cols, rows: [['Hall'], ['Kök']] });
    const wrong = await run('restore_version', { dataset: d.id, version: 9 }); assert.equal(wrong.error, t('commands.err.version', { n: 9, list: '1' }));
    const back = await good('restore_version', { dataset: d.id, version: 1 }); assert.deepEqual([back.version.number, back.kept.number, back.kept.label, back.waiting_steps], [1, 2, t('commands.version.before', { label: 'Ett rum' }), 0]);
    const count = async () => (await (await datasets.ensureOpen(d.id)).engine.exec('select count(*) from data'))[0].values[0][0]; assert.equal(Number(await count()), 1);
    await good('restore_version', { dataset: d.id, version: back.kept.number }); assert.equal(Number(await count()), 2, 'and what was before comes back');
    assert.deepEqual((await good('list_versions', { dataset: d.id })).versions.map((x) => x.number), [3, 2, 1]);
  });

  test('commands-figures: a model is held against a saved version element by element, without Python', async (assert) => {
    const text = house('Version'); const d = await read(text, 'Versionshuset'); await datasets.snapshot(d.id, 'Före');
    const later = await read(text.replace("'V1'", "'V1 ny'"), 'Versionshuset senare');
    await datasets.replaceBytes(d.id, await datasets.exportBytes(later.id), { action: 'edit', description: 'prov' });
    const got = await good('compare_saved_version', { dataset: d.id });
    assert.deepEqual([got.elements.counts, got.elements.changed.map((x) => [x.name, x.fields.filter((f) => f.name === 'namn').map((f) => [f.then, f.now])])], [{ added: 0, removed: 0, changed: 1 }, [['V1 ny', [['V1', 'V1 ny']]]]], JSON.stringify(got).slice(0, 600));
    assert.deepEqual([got.groups.counts, got.costs.counts, got.not_compared], [{ added: 0, removed: 0, changed: 0 }, { added: 0, removed: 0, changed: 0 }, []]);
  }, 120000);

  test('commands-figures: groups and costs of two model datasets are compared, also when the later has new GlobalIds (P-2890)', async (assert) => {
    const g = (n) => `'0Grupp${String(n).padStart(16, '0')}'`; const text = house('Grupper'); const wall = (/#(\d+)=IFCWALL/.exec(text) || [])[1];
    const lines = (o) => [`#9301=IFCGROUP(${g(1)},$,'Etapp 1',${o.about},$);`, `#9302=IFCRELASSIGNSTOGROUP(${g(2)},$,$,$,(#${wall}),$,#9301);`, `#9303=IFCCOSTSCHEDULE(${g(3)},$,'Kalkyl',$,$,$,.ESTIMATE.,$,$,$);`].concat(o.more || []).join('\n');
    const make = (o, name, fresh = false) => { const x = text.replace(/ENDSEC;\s*END-ISO/, lines(o) + '\nENDSEC;\nEND-ISO'); return read(fresh ? x.replace(/\('([0-9A-Za-z_$]{18})([0-9A-Za-z_$]{4})'/g, "('$1New$2'").replace(/New.(...)'/g, "N$1'") : x, name); };
    const then = await make({ about: "'Före'" }, 'Gruppmodell'); const now = await make({ about: "'Efter'", more: [`#9304=IFCCOSTSCHEDULE(${g(4)},$,'Budget',$,$,$,.BUDGET.,$,$,$);`] }, 'Gruppmodell ny');
    const got = await good('compare_model_groups', { a: 'Gruppmodell', b: now.id, limit: null });
    assert.deepEqual([got.a, got.b, got.new_guids, got.groups.counts, got.groups.changed.map((x) => [x.name, x.fields.map((f) => [f.then, f.now])]), got.costs.added.map((x) => x.name), got.schedules.counts.changed], ['Gruppmodell', 'Gruppmodell ny', false, { added: 0, removed: 0, changed: 1 }, [['Etapp 1', [['Före', 'Efter']]]], ['Budget'], 0], JSON.stringify(got));
    const again = await make({ about: "'Efter'" }, 'Gruppmodell ur programmet igen', true); const anew = await good('compare_model_groups', { a: then.id, b: again.id, limit: null });
    assert.deepEqual([anew.new_guids, anew.groups.counts.added, anew.groups.counts.removed, anew.costs.counts.added], [true, 0, 0, 0], JSON.stringify(anew));
    assert.equal((await run('compare_model_groups', { a: then.id, b: then.id, limit: null })).error, t('commands.err.beside.same'));
  }, 120000);

  test('commands-figures: the quantities of a model are listed, saved as a list and held against another model, and what lacks one is told', async (assert) => {
    const d = await read(house('Mangd'), 'Mängdhuset'); const more = await read(house('Mangd', 6), 'Mängdhuset större');
    const got = await good('list_quantities', { dataset: d.id, groups: ['material'], category: 'byggdel' });
    const at = (name) => got.columns.findIndex((c) => c.name === name); const row = (name) => got.rows.find((r) => r[at('material')] === name);
    assert.deepEqual([got.source, got.elements, got.without, row('Betong')[at('volym_m3')], row('Qwertium')[at('volym_m3')]], ['file', 2, 1, 1, null], JSON.stringify(got));
    assert.ok(got.coverage.length > 1 && got.more === 0, 'what the list covers');
    const grown = await good('list_quantities', { dataset: more.id, groups: ['material'], category: 'byggdel', against: d.id });
    assert.deepEqual([grown.differences, grown.rows.length > 0], [{ added: 0, gone: 0, changed: 1 }, true], JSON.stringify(grown));
    const three = await run('list_quantities', { dataset: d.id, groups: ['material', 'type', 'storey'] });
    assert.ok(!three.ok && three.error === t('commands.err.quantities.groups'), three.error);
    const asked = await run('create_quantity_list', { dataset: d.id }, {});
    assert.ok(!asked.ok && asked.refused, 'a new dataset is asked for');
    const list = await good('create_quantity_list', { dataset: d.id, groups: ['material'], category: 'byggdel' }); created.push(list.id);
    assert.deepEqual([list.rows, list.without, list.name], [2, 1, t('commands.quantities.name', { name: 'Mängdhuset' })]);
    assert.ok(D.require('analysis/quantity-list').isList(await datasets.get(list.id)), 'a list that can be counted again');
  }, 120000);

  test('commands-figures: the climate says its source and what lacks a figure, and takes nothing for nought', async (assert) => {
    const d = await read(house('Klimat'), 'Klimathuset'); const had = await idb.getSetting(DB, null);
    const resource = (more) => Object.assign({ id: '1', name: 'Betong, prov', nameEn: 'Concrete, test', synonyms: '', unit: 'kg', density: 2400, areal: null, waste: 1, category: 'Betong', group: '6', a1a3: { typical: 0.08, conservative: 0.1 }, a4: 0.01, a5: null, transport: [] }, more);
    const database = (resources) => ({ version: '09.09.000', published: '2026-01-01', fetchedAt: '2026-12-01T00:00:00Z', resources, energy: [] });
    try {
      await idb.deleteSetting(DB);
      const none = await run('compute_climate', { dataset: d.id });
      assert.ok(!none.ok && none.error.startsWith(t('commands.err.climate.source', { why: '' }).trim().slice(0, 12)), 'no database, no figure: ' + JSON.stringify(none).slice(0, 300));
      await idb.setSetting(DB, database([resource({})]));
      const got = await good('compute_climate', { dataset: d.id, by: 'category' });
      assert.deepEqual([got.source.version, got.source.fetched_at, got.value, got.total_kg, got.rows, got.counted, got.complete], ['09.09.000', '2026-12-01T00:00:00Z', 'conservative', 264, 2, 1, false], JSON.stringify(got));
      assert.deepEqual(got.lacking, [{ material: 'Qwertium', reason: 'no_resource', elements: 1 }]);
      const group = got.groups.find((g) => g.counted === 1);
      assert.deepEqual([group.a1_a3_kg, group.a4_kg, group.a5_kg, got.without_a5, got.proposed, got.per_m2_kg], [240, 24, null, 1, 1, null], 'a module without a value is no nought');
      assert.equal((await good('compute_climate', { dataset: d.id, value: 'typical' })).total_kg, 216);
      assert.deepEqual(got.is_external, { file: 2, topology: 0, host: 0, unknown: 0, why: null }, 'the file says it');
      // P-2891: without IsExternal the topology says it, but only when the person has started Python.
      const bare = await read(house('Tyst').replace(/IFCPROPERTYSINGLEVALUE\('IsExternal',[^;]*;/g, "IFCPROPERTYSINGLEVALUE('Reference',$,IFCIDENTIFIER('V'),$);"), 'Tysta huset'); await D.ensure(['engines']); const { bridge } = D.require('data/python-bridge'); const real = [bridge.state, bridge.runIfcTopology]; let read_ = 0;
      try {
        const walls = (await datasets.query(bare.id, {})).length ? (await datasets.ensureOpen(bare.id)).engine.exec("select id from data where typ = 'IfcWall' order by id") : null; const [one, two] = (await walls)[0].values.map((r) => r[0]);
        bridge.runIfcTopology = async () => { read_++; return [{ closed: true, external: [{ wall: one }], rooms: [{ walls: [one, two] }] }]; };
        bridge.state = 'idle'; const off = await good('compute_climate', { dataset: bare.id, by: 'category' }); assert.deepEqual([off.is_external, read_], [{ file: 0, topology: 0, host: 0, unknown: 2, why: 'python_not_running' }, 0], 'nothing is started');
        bridge.state = 'ready'; const on = await good('compute_climate', { dataset: bare.id, by: 'category' }); assert.deepEqual([on.is_external, read_], [{ file: 0, topology: 2, host: 0, unknown: 0, why: null }, 1], JSON.stringify(on));
        assert.deepEqual(on.groups.map((g) => [g.group, g.elements]).sort(), [['barande', 1], ['skarm', 1]], 'the outer wall is the envelope: ' + JSON.stringify([off.groups, on.groups]));
        await good('change_climate_data', { dataset: bare.id, resources: { Betong: '1' } }); bridge.state = 'idle'; assert.deepEqual([(await good('compute_climate', { dataset: bare.id })).is_external.topology, read_], [2, 1], 'read once for the model as it is');
        assert.equal((await D.require('analysis/climate-external').of(bare.id)).size, 2, 'and the panel counts with the same');
      } finally { [bridge.state, bridge.runIfcTopology] = real; }
      // P-2860: what lacks a figure is listed with the database's resources, and a choice is approved and kept with the model.
      await idb.setSetting(DB, database([resource({}), resource({ id: '2', name: 'Lera, prov', nameEn: 'Clay', density: 1500 }), resource({ id: '3', name: 'Hiss, prov', nameEn: 'Lift', unit: 'st', density: null })]));
      const list = await good('list_climate_materials', { dataset: d.id, lacking: true, text: 'lera', limit: null });
      assert.deepEqual([list.materials.map((m) => [m.material, m.lacks, m.chosen, m.resource]), list.resources.map((r) => r.id)], [[['Qwertium', 'no_resource', false, null]], ['2']], JSON.stringify(list));
      const pick = (resources, options) => run('change_climate_data', { dataset: d.id, resources }, options); const key = list.materials[0].key;
      const all = (await good('list_climate_materials', { dataset: d.id, lacking: null, text: null, limit: null })).materials; assert.deepEqual(all.map((m) => [m.material, m.resource && m.resource.id]).sort(), [['Betong', '1'], ['Qwertium', null]]);
      const said = (await commands.explain('change_climate_data', { dataset: d.id, resources: { Betong: '2' } })).steps; assert.equal(said[0].title, t('commands.climate.material', { material: 'Betong', to: 'Lera, prov', from: 'Betong, prov' }), 'told to the one who approves');
      const no = await pick({ Betong: '2' }, {}); assert.ok(!no.ok && no.refused, 'nothing without the person');
      const done = await pick({ Betong: '2' }); assert.deepEqual([done.ok, done.result.changed[0].from, done.result.changed[0].to, done.result.changed[0].lacks], [true, 'Betong, prov', 'Lera, prov', null], JSON.stringify(done));
      const now = async () => (await good('list_climate_materials', { dataset: d.id, lacking: null, text: null, limit: null })).materials.filter((m) => m.material === 'Betong').map((m) => [m.resource && m.resource.id, m.chosen])[0]; const recipes = D.require('data/recipes');
      assert.deepEqual(await now(), ['2', true]); assert.ok(recipes.undoLabel(d.id) && (await datasets.log(d.id)).some((e) => e.details && e.details.op === 'climate_choice' && e.details.description.includes('Lera, prov')), 'a step of the history, in words');
      await good('undo', { dataset: d.id }); assert.deepEqual(await now(), ['1', false], 'undo takes the choice back (P-2911)'); await recipes.redo(d.id); assert.deepEqual(await now(), ['2', true], 'and it is done again');
      assert.equal((await good('compute_climate', { dataset: d.id })).proposed, 0, 'and it is the person\'s choice'); assert.equal((await pick({ Betong: null })).result.changed[0].to, 'Betong, prov', 'taken back');
      for (const bad of [{ Trä: '1' }, { [key]: '99' }, { Betong: '3' }]) { const r = await pick(bad); assert.ok(!r.ok && !/^commands\./.test(r.error), JSON.stringify(r)); }
      await idb.setSetting(DB, database([resource({ name: 'Glasull, prov', nameEn: 'Wool' })]));
      const empty = await good('compute_climate', { dataset: d.id });
      assert.deepEqual([empty.total_kg, empty.counted, empty.lacking.length], [null, 0, 2], 'nothing with a figure gives none');
    } finally { if (had === null) await idb.deleteSetting(DB); else await idb.setSetting(DB, had); }
  }, 120000);

  test('commands-figures: a merged file says what of it could not be checked, and one that was checked whole says nothing of it', async (assert) => {
    await D.ensure(['bearbeta']); const { create } = D.require('ui/bearbeta/merge-report');
    const el = /** @type {HTMLElement} */ (create({ inputs: [], untried: ['schema', 'rules'] }, []));
    assert.deepEqual([...el.querySelectorAll('[data-merge-untried]')].map((x) => x.textContent), ['schema', 'rules'].map((x) => t('model.federation.merge.untried.' + x)));
    assert.equal(create({ inputs: [] }, []), null);
  });

  test('commands-figures: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
  });
})();

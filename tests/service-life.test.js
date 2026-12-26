// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Livslängd och byten (P-991, analysis/service-life): durations, the years of replacement, what the model says and the person gives, the
 * steps for Ändringar, and the tool in Analysera; and a model in IFC2X3, whose lives control its elements (P-1239), with Python written, read
 * back and carried to IFC4. Own test data only; nothing is fetched, and Python starts only for the last test.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const f = D.require('tests/strip-fixture');
  const load = () => D.ensure(['analysera'], () => D.require('analysis/service-life'));

  test('service life: years out of a duration, and the years something is replaced', async (assert) => {
    const s = await load();
    assert.deepEqual(['P30Y', 'P2Y6M', 'P18M', 'P10D', 'PT900H', '', '30'].map(s.yearsOf), [30, 2.5, 1.5, null, null, null, null]);
    assert.deepEqual(['30', 1, '0', '-5', '2.5', '1000', ''].map(s.lifeOf), [30, 1, null, null, null, null, null]);
    assert.deepEqual([s.replacements(15, 2026, 50), s.replacements(25, 2026, 50), s.replacements(50, 2026, 50), s.replacements(null, 2026, 50), s.replacements(2.5, 2026, 8)], [[2041, 2056, 2071], [2051], [], [], [2028, 2031, 2033]], 'at the end nothing is replaced');
    const g = (key, life, n) => ({ key, typ: key, typnamn: '', ids: [], n, langd: null, area: null, volym: null, life, lives: life ? [life] : [], said: life ? n : 0 });
    const groups = [g('A', 20, 3), g('B', null, 2), g('C', null, 1)]; const c = { start: 2000, period: 50, lives: { A: 40, B: 20 } };
    assert.deepEqual(s.byYear(groups, c).map((y) => [y.year, y.groups.map((x) => x.key), y.n]), [[2020, ['B'], 2], [2040, ['A', 'B'], 5]], 'the person\'s own goes before the model\'s; one without a life is not counted');
    assert.deepEqual(s.tableOf(groups, c).rows.map((r) => [r[0], r[1], r[3]]), [[2040, 'A', 40], [2020, 'B', 20], [2040, 'B', 20], [null, 'C', null]], 'a row for each year, and one for what has none');
    // P-2716: a wall 1 of the boards 2 and 3, and a door 4 of a leaf 5 and a handle 6; the wall is priced, the boards are not.
    const own = (/** @type {string} */ key, /** @type {number} */ life, /** @type {number[]} */ ids, /** @type {any} */ covers, /** @type {any} */ price) => Object.assign(g(key, life, ids.length), { ids, area: 10 }, covers ? { covers: new Map(covers) } : {}, price ? { costs: new Map(price), cost: 900 } : { cost: null });
    const wholes = [own('Wall', 40, [1], [[1, [2, 3]]], [[1, 900]]), own('Board', 20, [2, 3]), own('Door', 40, [4], [[4, [5, 6]]]), own('Handle', 10, [6])]; const w = { start: 2000, period: 50, lives: {} }; const years = s.byYear(wholes, w);
    assert.deepEqual(years.map((y) => [y.year, y.n, y.left, y.groups.filter((x) => x.n).map((x) => x.key).join('+')]), [[2010, 1, 0, 'Handle'], [2020, 3, 0, 'Board+Handle'], [2030, 1, 0, 'Handle'], [2040, 3, 2, 'Board+Door']], 'the wall in its boards, the handle in its door, and each on its own in other years');
    assert.deepEqual([s.costOf(years[1].groups), s.costOf(years[3].groups)], [null, 900], 'the wall\'s price is not lost with it');
    const rows = s.tableOf(wholes, w, 'SEK').rows.filter((r) => r[0] === 2040); assert.deepEqual(rows.map((r) => [r[1], r[5], r[7], r[9]]), [['Wall', 0, null, null], ['Board', 2, 10, 900], ['Door', 1, 10, null], ['Handle', 0, null, null]], 'the table saved adds up to the same');
    const told = Object.assign({ sources: { A: ' EPD-1 ', C: 'inget' } }, c); assert.deepEqual([s.given(groups, told).map((x) => [x.name, x.life, x.source]), s.sourceOf(groups[2], told)], [[['A', 40, 'EPD-1'], ['B', 20, '']], ''], 'a source belongs to a life the person has given (P-1420)');
    assert.deepEqual(s.tableOf(groups, told).rows.map((r) => r[4]), [D.t('service.from.source', { source: 'EPD-1' }), D.t('service.from.given'), D.t('service.from.given'), null]);
    return 'ok';
  });

  test('service life: a door and its parts out of a model are counted once in a year they are replaced together (P-2716)', async (assert) => {
    const s = await load(); const datasets = D.require('data/datasets'); const parts = await D.ensure(['analysera'], () => D.require('tests/fixtures/object-parts'));
    const ds = await D.require('io/import').run(new File([parts.more()], 'delar.ifc'), { format: 'model' }, null, 'Delar');
    try {
      const groups = await s.read(ds.id); const door = groups.find((g) => g.typ === 'IfcDoor'); const node = groups.find((g) => g.typ === 'IfcElementAssembly' && g.covers); assert.ok(door.covers && door.covers.get(door.ids[0]).length === 3 && node, 'the door is told by its three parts');
      const own = groups.filter((g) => ['IfcDoor', 'IfcDiscreteAccessory'].includes(g.typ)); const lives = Object.fromEntries(own.map((g) => [g.key, g.typ === 'IfcDoor' ? 20 : 10])); const c = { start: 2000, period: 25, lives };
      assert.deepEqual(s.byYear(groups, c).map((y) => [y.year, y.n, y.left]), [[2010, 1, 0], [2020, 1, 1]], 'the handle, then the door with its handle');
    } finally { await datasets.remove(ds.id, { quiet: true }); }
    return 'ok';
  }, 120000);

  test('service life: the tool in Analysera reads the model\'s lives, counts those entered and makes steps of them', async (assert) => {
    const s = await load(); const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb'); const made = []; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2, doors: 2 }); const door = Number((/^#(\d+)\s*=\s*IFCDOOR\(/m.exec(plain) || [])[1]);
      const text = plain.replace(/ENDSEC;\s*END-ISO-10303-21;/, () => ["#9701=IFCPROPERTYBOUNDEDVALUE('ServiceLifeDuration',$,IFCDURATION('P30Y'),IFCDURATION('P30Y'),$,$);", "#9702=IFCPROPERTYSET('0Life00000000000009702',$,'Pset_ServiceLife',$,(#9701));", `#9703=IFCRELDEFINESBYPROPERTIES('0Life00000000000009703',$,$,$,(#${door}),#9702);`].join('\n') + '\nENDSEC;\nEND-ISO-10303-21;');
      const ds = await D.require('io/import').run(new File([text], 'liv.ifc'), { format: 'model' }, null, 'Livshuset'); made.push(ds.id);
      const groups = await s.read(ds.id); const walls = groups.find((g) => g.typ === 'IfcWall'); const doors = groups.filter((g) => g.typ === 'IfcDoor');
      assert.ok(walls && walls.n >= 2 && walls.life === null && walls.area > 0, 'the walls together, with their area'); assert.ok(doors.some((g) => g.life === 30 && g.said === 1), 'the door\'s own life: ' + JSON.stringify(doors));
      const shell = await D.require('app').start(root); await f.waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'service' } }); shell.activate('analysera');
      const row = await f.waitFor(() => Array.from(root.querySelectorAll('[data-service-row]')).find((x) => /** @type {any} */ (x).dataset.serviceRow === walls.key), 60000, 'the walls\' row');
      root.style.height = '420px'; const pane = /** @type {any} */ (root.querySelector('[data-service]')); assert.ok(pane.scrollHeight <= pane.clientHeight + 1, `every row of the table is there in a low window: ${pane.scrollHeight} of ${pane.clientHeight}`); root.style.height = '900px';
      const set = (sel, v, at = root) => { const x = /** @type {any} */ (at.querySelector(sel)); x.value = v; x.dispatchEvent(new Event('change', { bubbles: true })); };
      set('[data-service-start]', '2026'); set('[data-service-life]', '20', /** @type {any} */ (row));
      assert.equal(/** @type {any} */ (row).querySelector('[data-service-when]').dataset.years, '2046 2066'); assert.ok(root.querySelector('[data-service-year="2046"]') && root.querySelector('[data-service-year="2056"]'), 'the walls, and the door by the model');
      set('[data-service-life]', '2,5', /** @type {any} */ (row)); assert.equal(/** @type {any} */ (row).querySelector('[data-service-when]').dataset.years, '', 'no whole years, no life'); set('[data-service-life]', '20', /** @type {any} */ (row));
      assert.ok(Array.from(root.querySelectorAll('[data-service-life]')).some((x) => x.getAttribute('placeholder') === '30'), 'the model\'s own life stands faint in the door\'s field');
      assert.equal(Array.from(root.querySelectorAll('[data-service-write], [data-service-save]')).filter((b) => !b.querySelector('button[data-tip]')).length, 0, 'tips');
      const source = /** @type {any} */ (row).querySelector('[data-service-source]'); assert.ok(!source.hidden && root.querySelector('[data-service-unsaid="1"]'), 'the source is asked for'); set('[data-service-source]', 'Provkälla', /** @type {any} */ (row)); assert.ok(!root.querySelector('[data-service-unsaid]'));
      const c = await f.waitFor(async () => { const x = await s.choice(ds.id); return x.lives[walls.key] === 20 && (x.sources || {})[walls.key] === 'Provkälla' ? x : null; }, 5000, 'kept'); const steps = await s.stepsOf(ds.id, groups, c);
      const type = Number((/^#(\d+)\s*=\s*IFCWALLTYPE\(/m.exec(plain) || [])[1]); 
      assert.deepEqual(steps, [{ tool: 'set_service_life', args: { ids: [type], years: 20, source: 'Provkälla' } }], 'one step, on the walls\' type, with where the years come from');
      /** @type {any} */ (root.querySelector('[data-service-write] button')).click();
      await f.waitFor(() => root.querySelectorAll('[data-ai-changes] li').length === 1, 60000, 'the step in Ändringar');
    } finally {
      root.remove(); D.require('viz/model-draw').clearCache(); for (const id of made) { await idb.deleteSetting('service-life.' + id).catch(() => {}); await datasets.remove(id).catch(() => {}); }
    }
    return 'ok';
  });

  test('service life: the replacements cost what the model\'s estimate says, and become a maintenance plan with an inspection\'s findings', async (assert) => {
    const s = await load(); const made = []; const findings = D.require('docgen/findings'); const datasets = D.require('data/datasets');
    try {
      await f.open('costs5d', async ({ root, bare }) => {
        const ds = (await datasets.list()).find((d) => d.name === 'Listhus'); const groups = await s.read(ds.id); const walls = groups.find((g) => g.typ === 'IfcWall'); const got = await s.price(ds.id, groups);
        assert.deepEqual([got && got.name, Math.round(Number(walls.cost)), groups.filter((g) => typeof g.cost === 'number').length], ['Kalkyl', 10000, 1], 'the one wall the estimate prices');
        const c = { start: 2026, period: 50, lives: { [walls.key]: 20 } }; const table = s.tableOf(groups, c, got.currency); const col = table.columns.findIndex((x) => x.name === 'kostnad');
        assert.deepEqual(table.rows.filter((r) => r[0]).map((r) => [r[0], Math.round(r[col])]), [[2046, 10000], [2066, 10000]]); assert.ok(table.rows.every((r) => r.length === table.columns.length));
        assert.ok(!s.tableOf(groups, c).columns.some((x) => x.name === 'kostnad'), 'no column without an estimate');
        await s.keep(ds.id, c); const host = document.createElement('div'); root.append(host); await D.require('ui/analysis/service-panel').show({ ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast } }, ds, host, { isCurrent: () => true, save() {} });
        assert.deepEqual(Array.from(host.querySelectorAll('[data-service-cost]')).map((x) => Math.round(Number(x.getAttribute('data-service-cost')))), [10000, 10000]); assert.ok(!/Ifc[A-Z]/.test(Array.from(host.querySelectorAll('[data-service-row]'), (x) => x.textContent).join()), 'the kinds in words, not by their classes'); assert.equal(bare('[data-service]'), 0, 'tips'); host.remove();
        const photo = new Uint8Array([1, 2, 3]); const seen = await findings.save({ name: 'Besiktning', description: '', modelId: ds.id, tool: 'inspection', files: [{ name: 'a.png', type: 'image/png', bytes: photo }],
          found: [{ photoName: 'a.png', title: 'Spricka', description: 'x', condition: 'poor', priority: 'high', action: 'Laga', date: '2026-05-01', elementClass: 'IfcWall', elementName: 'V' }] }); made.push(seen.id);
        assert.equal(findings.isInspection(seen), true); const plan = await s.planTable(ds, groups, c, { name: 'Plan', currency: got.currency, from: seen.id }); made.push(plan.id); assert.deepEqual([findings.isFindings(plan), findings.isInspection(plan)], [true, false]);
        assert.deepEqual((await D.require('data/dataset-files').list(plan.id, 'original')).map((x) => x.name), ['a.png'], 'the photo comes along');
        const body = (await D.require('docgen/documents').get(findings.PLAN)).body; const ctx = await findings.context(plan.id, {}, body); const rows = ctx.tidsplan.map((x) => [x.ar, x.bedomd]);
        assert.deepEqual(rows, [['2027', '1'], ['2046', ''], ['2066', '']], 'the finding by the rule, the replacements in their own years'); assert.ok(/10.000/.test(ctx.tidsplan[1].atgard), ctx.tidsplan[1].atgard);
      });
    } finally { for (const id of made) { await D.require('platform/storage/idb').deleteSetting('service-life.' + id).catch(() => {}); await datasets.remove(id).catch(() => {}); } }
    return 'ok';
  }, 180000);

  /**
   * A made-up house in IFC2X3 of four columns: two of the type Rund, which another program gave 30 years of 365 days in the project's days
   * and one of them a reference life too, one without a type and life, and one of 25 years in a relationship of its own.
   */
  function oldHouse() {
    const x = D.require('tests/fixtures/small-ifc').start({ name: 'gammalt.ifc' }); const { add, G, list, place, box } = x; /** @type {Record<string, number>} */ const ids = {};
    ['A', 'B', 'C', 'D'].forEach((name, i) => { ids[name] = add(`IFCCOLUMN('${G()}',$,'${name}',$,$,#${place(i * 2, 1)},#${box(0.3, 0.3, 2.6)},$)`); });
    x.contain(x.storeys[0], Object.values(ids)); ids.type = add(`IFCCOLUMNTYPE('${G()}',$,'Rund',$,$,$,$,$,$,.COLUMN.)`); add(`IFCRELDEFINESBYTYPE('${G()}',$,$,$,${list([ids.A, ids.B])},#${ids.type})`);
    const second = add('IFCSIUNIT(*,.TIMEUNIT.,$,.SECOND.)'); const day = add(`IFCCONVERSIONBASEDUNIT(#${add('IFCDIMENSIONALEXPONENTS(0,0,1,0,0,0,0)')},.TIMEUNIT.,'DAY',#${add(`IFCMEASUREWITHUNIT(IFCTIMEMEASURE(86400.),#${second})`)})`);
    const life = (kind, days, of) => add(`IFCRELASSIGNSTOCONTROL('${G()}',$,$,$,${list(of)},$,#${add(`IFCSERVICELIFE('${G()}',$,$,$,$,.${kind}.,${days}.)`)})`);
    life('EXPECTEDSERVICELIFE', 30 * 365, [ids.A, ids.B]); life('REFERENCESERVICELIFE', 50 * 365, [ids.A]); life('EXPECTEDSERVICELIFE', 25 * 365, [ids.D]);
    const owner = "#9001=IFCPERSON($,'Prov',$,$,$,$,$,$);\n#9002=IFCORGANIZATION($,'Prov',$,$,$);\n#9003=IFCPERSONANDORGANIZATION(#9001,#9002,$);\n#9004=IFCAPPLICATION(#9002,'1','Prov','P');\n#9000=IFCOWNERHISTORY(#9003,#9004,$,.ADDED.,$,$,$,0);\n";
    const text = x.text().replace("(('IFC4'))", "(('IFC2X3'))").replace(/('0Litet\d{16}'),\$/g, '$1,#9000').replace(/(IFCUNITASSIGNMENT\(\(#\d+)/, `$1,#${day}`).replace('DATA;\n', () => 'DATA;\n' + owner);
    return { text, ids };
  }
  const python = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  const said = (/** @type {any[]} */ groups) => groups.map((g) => [g.typnamn, g.life, g.lives.slice().sort((/** @type {number} */ a, /** @type {number} */ b) => a - b), g.said, g.n]);

  test('service life: in IFC2X3 the lives that control the elements are read in the project\'s time unit, and those entered can be written', async (assert) => {
    const s = await load(); const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb'); const { text, ids } = oldHouse(); let id = ''; const host = document.createElement('div'); document.body.appendChild(host);
    try {
      const ds = await D.require('io/import').run(new File([text], 'gammalt.ifc'), { format: 'model' }, null, 'Gammalt'); id = ds.id; const groups = await s.read(id);
      assert.deepEqual(said(groups), [['', 25, [25], 1, 2], ['Rund', 30, [30], 2, 2]], 'the reference life is another thing');
      const c = Object.assign(await s.choice(id), { lives: { [groups[0].key]: 15, [groups[1].key]: 40 } }); await s.keep(id, c);
      assert.deepEqual((await s.stepsOf(id, groups, c)).map((x) => [x.tool, x.args.ids.slice().sort(), x.args.years]), [['set_service_life', [ids.C, ids.D].sort(), 15], ['set_service_life', [ids.A, ids.B].sort(), 40]], 'on the elements, never the type');
      await D.ensure(['analysera'], () => true); const basic = D.require('ui/basic'); const overlays = D.require('ui/overlays');
      await D.require('ui/analysis/service-panel').show({ ui: { button: basic.button, toast: overlays.toast } }, await datasets.get(id), host, { isCurrent: () => true, save() {} });
      const write = /** @type {any} */ (host.querySelector('[data-service-write]')); assert.ok(write && !write.hasAttribute('disabled'), 'Skriv livslängderna i modellen is on');
    } finally { host.remove(); if (id) { await idb.deleteSetting('service-life.' + id).catch(() => {}); await datasets.remove(id).catch(() => {}); } }
    return 'ok';
  }, 60000);

  test('service life: set_service_life takes whole years or null, and the core\'s words about it are the app\'s', async (assert) => {
    await D.ensure(['ai'], () => true); const { t } = D.require('ui/i18n'); const tools = D.require('ai/write-tools'); const words = D.require('ai/core-words'); const cs = tools.create('liv'); const call = (/** @type {any} */ args) => tools.call(cs, 'set_service_life', args);
    assert.ok(call({ ids: [12, 13], years: 30 }).ok); assert.ok(call({ ids: [12], years: 1 }).ok); assert.ok(call({ ids: [12], years: null }).ok);
    assert.deepEqual(cs.ops, [{ tool: 'set_service_life', ids: [12, 13], years: 30 }, { tool: 'set_service_life', ids: [12], years: 1 }, { tool: 'set_service_life', ids: [12], years: null }]);
    const lines = cs.ops.map(tools.describe); assert.equal(new Set(lines).size, 3); for (const line of lines) assert.ok(line && !/\{\w+\}|ai\.change\./.test(line), line);
    for (const args of [{ ids: [12] }, { ids: [12], years: 0 }, { ids: [12], years: 1000 }, { ids: [12], years: 2.5 }, { ids: [12], years: '30' }]) assert.ok(/^years /.test(call(args).error || ''), JSON.stringify(args)); assert.ok(call({ ids: [], years: 5 }).error);
    assert.ok(call({ ids: [12], years: 25, source: 'Tillverkaren' }).ok); assert.deepEqual(cs.ops[3], { tool: 'set_service_life', ids: [12], years: 25, source: 'Tillverkaren' }); assert.ok(tools.describe(cs.ops[3]).includes('Tillverkaren')); assert.ok(call({ ids: [12], years: null, source: 'Tillverkaren' }).error, 'no source of a life taken away');
    const el = "IfcSpace #5 'Kök'"; const type = "IfcColumnType #7 'Rund'";
    assert.equal(words.wordsOf(el + ' has no service life: elements and their types have, not openings, spaces nor groups'), t('core.err.life.class', { element: el }));
    assert.equal(words.wordsOf(type + ' has no elements, and IFC2X3 gives a service life to elements, not to types'), t('core.err.life.type', { type }));
    assert.equal(words.wordsOf('nothing changed: none of the elements has a service life of its own'), t('core.err.life.none'));
    assert.equal(words.noteOf('IFC2X3 gives a service life to elements, not to types: it is set on the elements of the types'), t('core.note.life.types'));
    return 'ok';
  });

  test('service life: Python writes the lives in IFC2X3, the app reads them back, and an upgrade to IFC4 keeps them', async (assert) => {
    if (!python() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const s = await load(); await D.ensure(['ai'], () => true); const tools = D.require('ai/write-tools'); const datasets = D.require('data/datasets'); const importer = D.require('io/import'); const made = /** @type {string[]} */ ([]);
    const take = async (/** @type {any} */ bytes, /** @type {string} */ name) => { const ds = await importer.run(new File([bytes], name + '.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, name); made.push(ds.id); return ds; };
    const write = async (/** @type {string} */ from, /** @type {any} */ lives, /** @type {string} */ name) => {
      const groups = await s.read(from); const cs = tools.create(from); const key = (/** @type {string} */ typnamn) => groups.find((g) => g.typnamn === typnamn).key;
      const steps = await s.stepsOf(from, groups, { start: 2026, period: 50, lives: Object.fromEntries(Object.entries(lives).map(([k, v]) => [key(k), v])) });
      for (const x of steps) { const out = tools.call(cs, x.tool, x.args); assert.ok(out.ok, JSON.stringify(out)); }
      const res = await D.require('data/ifc-ops').previewChangeset(from, tools.toWheel(cs)); assert.equal(res.report.errors, 0, JSON.stringify(res.report.findings)); return { ds: await take(res.bytes, name), bytes: res.bytes };
    };
    try {
      const { bridge } = D.require('data/python-bridge'); await bridge.start(); await f.waitFor(() => bridge.state !== 'busy', 120000, 'Python free');
      const first = await take(oldHouse().text, 'Gammalt'); const second = await write(first.id, { '': 15, Rund: 40 }, 'Gammalt 2');
      assert.deepEqual(said(await s.read(second.ds.id)), [['', 15, [15], 2, 2], ['Rund', 40, [40], 2, 2]], 'another life in place of the first');
      const text = new TextDecoder().decode(second.bytes); assert.deepEqual([(text.match(/=\s*IFCSERVICELIFE\(/g) || []).length, (text.match(/\.REFERENCESERVICELIFE\./g) || []).length, /Pset_ServiceLife/.test(text)], [3, 1, false], 'the emptied ones are gone, the reference life stands');
      const new4 = await bridge.runIfcUpgrade(second.bytes, 'gammalt.ifc', 'IFC4'); const third = await take(new4.bytes, 'Nytt'); assert.equal(third.model.schema, 'IFC4');
      assert.deepEqual(said(await s.read(third.id)), [['', 15, [15], 2, 2], ['Rund', 40, [40], 2, 2]], 'as Pset_ServiceLife');
      const fourth = await write(third.id, { Rund: 60 }, 'Nytt 2'); assert.deepEqual(said(await s.read(fourth.ds.id)), [['', 15, [15], 2, 2], ['Rund', 60, [60], 2, 2]], 'and written there too');
      return 'ok';
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 900000);
})();

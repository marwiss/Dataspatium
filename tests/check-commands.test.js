// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The checks of Kontrollera as commands (P-2783, F819 a; data/check-register, data/check-answer, data/check-runs): every post has what
 * runs it, the addresses take their arguments and refuse others, the answer has the card's rows, and what was not tried never reads as
 * "no findings". Made-up models only; every answer is compared with the register.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); commands.setStrict(true);
  const datasets = D.require('data/datasets'); const register = D.require('data/check-register');
  const read = (/** @type {string|ArrayBuffer} */ text, /** @type {string} */ name, more = {}) => D.ensure(['import'], () => D.require('io/import').run(new File([text], name), more, null, name.replace(/\.\w+$/, '')));
  /** Runs an address and holds the answer to what it says of itself. */
  async function ask(assert, address, ds, args = {}, options = {}) {
    const got = await commands.run(address, Object.assign({ dataset: ds.id }, args), options); assert.ok(got.ok, `${address}: ${got.error}`); const r = got.result; const states = new Set((r.checks || []).map((c) => c.status));
    const found = ['fail', 'warn', 'info'].some((s) => states.has(s));
    if (r.checks) assert.equal(r.status, found ? 'findings' : !states.has('pass') ? 'untried' : r.untried.length ? 'partly' : 'none', `${address}: the status is of what was tried`);
    if (r.checks) assert.ok(['unread', 'off'].every((s) => !states.has(s)) || r.untried.length, `${address}: a check left untried is told`);
    for (const u of r.untried) assert.ok(u.reason && !/^(\w+\.)+\w+$|undefined|\{\w+\}/.test(u.reason), `${address}: the reason in words: ${u.reason}`);
    for (const s of [r.summary, ...r.notes, ...(r.checks || []).map((c) => c.title)]) assert.ok(!/^[a-z]\w*(\.\w+)+$|undefined|\{\w+\}/.test(s), `${address}: ${s}`);
    for (const row of r.rows) assert.equal(row.length, r.columns.length, address);
    return r;
  }

  test('check commands: in German the checks, the analyses and the commands are told in German, by the names of the app', async (assert) => {
    const i18n = D.require('ui/i18n'); const before = i18n.language(); await i18n.loadLanguage('de'); await i18n.loadLanguage('en');
    try {
      i18n.setLanguage('de', { persist: false }); const all = await commands.run('list_checks', { dataset: null }); assert.ok(all.ok && all.result.checks.every((c) => register.entry(c.address).summary.de === c.title), JSON.stringify(all).slice(0, 300));
      for (const [name, key] of [['check.health', 'modelhealth.title'], ['check.permit', 'permit.title'], ['analysis.schedule', 'model.tool.schedule'], ['analysis.words', 'text.tool.words']]) assert.equal(register.called(name, name.split('.')[0]), i18n.t(key), name);
      const way = D.require('data/code-commands').session({ language: 'python' }); const listed = await way.ask('?commands', '{}'); assert.equal(listed.result.find((c) => c.name === 'read_rows').what, 'Liest Zeilen, gefiltert und sortiert.');
      const help = await way.ask('?help', '{"name": "read_rows"}'); assert.ok(help.ok && help.result.startsWith('read_rows\n\nLiest Zeilen, gefiltert und sortiert.\n') && help.result.includes('dm_run('), String(help.result || help.error).slice(0, 200));
      assert.equal(i18n.inWords({ sv: 'a', en: 'b' }), 'b', 'English where the German is missing'); i18n.setLanguage('en', { persist: false }); assert.equal(register.called('check.rooms', 'check'), 'Rooms');
    } finally { i18n.setLanguage(before, { persist: false }); }
    for (const c of register.ENTRIES.concat(D.require('data/command-register').COMMANDS)) assert.ok(c.summary.de && c.summary.de !== c.summary.en, c.address || c.name);
    return 'ok';
  });

  test('check commands: every post has what runs it, and its arguments are what the module takes (P-2783)', async (assert) => {
    const runs = await D.ensure(['kontrollera'], () => D.require('data/check-law-runs').RUNS);
    assert.deepEqual(register.of('check').map((e) => e.address.slice(6)).sort(), Object.keys(runs).sort(), 'the register and the runners');
    const of = (name, arg) => register.entry(name).parameters.properties[arg].enum;
    assert.deepEqual([of('check.clearance', 'kind'), of('check.sight', 'kind'), of('check.sight', 'kind').length > 3], [D.require('analysis/line-clearance').KINDS, D.require('analysis/line-sight').KINDS, true]);
    assert.deepEqual(of('check.line_check', 'speed'), D.require('data/road-rules').SPEEDS);
    for (const e of register.of('check')) assert.equal(commands.check(e.parameters, e.example).join(), '', e.address + ': the example fits');
    const all = await commands.run('list_checks', { dataset: null }); assert.ok(all.ok && all.result.checks.some((c) => c.address === 'check.health' && c.for === 'model'), JSON.stringify(all).slice(0, 300));
    const same = await commands.run('list_operations', { group: 'check' }); assert.deepEqual(same.result.operations.map((o) => o.address), all.result.checks.map((c) => c.address), 'list_operations knows them too');
    for (const e of register.ENTRIES) assert.ok(register.called(e.address, e.address.split('.')[0]) !== e.address, e.address + ' has its name in the app');
    const told = await commands.run('describe_operation', { operation: 'check.rooms' }); assert.ok(told.ok && told.result.parameters.properties.least && told.result.writes === false, JSON.stringify(told));
    return `${register.of('check').length} checks`;
  });

  test('check commands: a house is tried by its cards\' checks, and what is not tried never reads as no findings (P-2783)', async (assert) => {
    const made = /** @type {string[]} */ ([]);
    try {
      const { text } = D.require('tests/house-fixture').house(); const ds = await read(text, 'Hus.ifc'); made.push(ds.id); const before = (await datasets.get(ds.id)).updatedAt;
      const health = await ask(assert, 'check.health', ds); const own = await D.require('analysis/model-health').run(ds.id);
      assert.deepEqual(health.checks.map((c) => [c.id, c.status, c.count]), own.checks.map((c) => [c.id, c.status, c.count]), 'the card\'s own answer');
      assert.equal(health.total, own.checks.filter((c) => ['fail', 'info'].includes(c.status)).reduce((n, c) => n + c.count, 0));
      const cut = await ask(assert, 'check.health', ds, { limit: 1 }); if (health.total > 1) assert.ok(cut.rows.length === 1 && cut.truncated && cut.total === health.total, 'limit cuts the rows and says so');
      const rooms = await ask(assert, 'check.rooms', ds); assert.ok(rooms.untried.some((u) => u.checks.includes('R08') && u.why === 'off') && rooms.status !== 'none', JSON.stringify(rooms.untried));
      const least = await ask(assert, 'check.rooms', ds, { least: 1000 }); assert.ok(least.status === 'findings' && least.rows.some((r) => r[0] === 'R08') && !least.untried.some((u) => u.checks.includes('R08')), JSON.stringify(least.checks));
      const design = await ask(assert, 'check.design', ds, { guard: 1.9 }); const as = await D.require('analysis/design-checks').run(ds.id, { guard: 1.9 }); assert.deepEqual(design.checks.map((c) => c.count), as.checks.map((c) => c.count), 'the argument reaches the check');
      for (const name of ['furniture', 'import', 'logcheck']) await ask(assert, 'check.' + name, ds);
      // A house without pipes, a line or a terrain has nothing to try: that is no "none".
      for (const name of ['network', 'road_delivery', 'line_report', 'road_parts', 'line_check', 'buried', 'terrain', 'clearance', 'sight']) { const r = await ask(assert, 'check.' + name, ds); assert.deepEqual([r.status, r.untried[0].why, r.rows.length], ['untried', 'absent', 0], name); }
      const python = D.require('data/python-bridge').bridge; const state = python.state;
      if (state !== 'ready' && state !== 'busy') { const r = await ask(assert, 'check.suspects', ds); assert.deepEqual([r.status, r.untried[0].why, python.state], ['untried', 'python', state], 'a read from outside starts no Python'); }
      for (const [name, args, word] of /** @type {any[]} */ ([['check.rooms', { most: 3 }, /most/], ['check.rooms', { least: 'sju' }, /least/], ['check.nowhere', {}, /nowhere/], ['check.cant', {}, /speed/], ['check.network', { fall: 10 }, /source/], ['check.cloud', { cloud: 'Ingen' }, /Ingen/]])) {
        const no = await commands.run(name, Object.assign({ dataset: ds.id }, args)); assert.ok(!no.ok && word.test(no.error), `${name} ${JSON.stringify(args)}: ${no.error}`);
      }
      const table = await datasets.create({ name: 'Kontrollprov tabell', columns: [{ name: 'a', type: 'text' }], rows: [['x']] }); made.push(table.id); const kind = await commands.run('run_check', { dataset: table.id, check: 'health', arguments: null, limit: null }); assert.ok(!kind.ok && /model/.test(kind.error), kind.error);
      assert.equal((await datasets.get(ds.id)).updatedAt, before, 'nothing changed the model'); return `${health.total} findings, ${rooms.untried.length} untried of the rooms`;
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  });

  test('check commands: a road, a track, pipes and points are tried with the arguments given (P-2783)', async (assert) => {
    const made = /** @type {string[]} */ ([]); const keep = (/** @type {any} */ ds) => { made.push(ds.id); return ds; };
    try {
      const road = keep(await read(D.require('tests/fixtures/road-fixture').text(1), 'Provväg.ifc')); const { lines } = await D.require('analysis/line-clearance').linesOf(road.id);
      for (const [name, args] of /** @type {any[]} */ ([['road_delivery', {}], ['line_report', { gap: 2 }], ['line_check', { speed: 80 }], ['terrain', { spike: 0.5 }], ['clearance', { line: lines[0].name, kind: 'own', need: 5 }], ['sight', { kind: 'bus', speed: 60, line: lines[0].key }]])) {
        const r = await ask(assert, 'check.' + name, road, args); assert.ok(r.checks.length && r.summary, name + ': ' + JSON.stringify(r).slice(0, 200));
      }
      const delivery = await ask(assert, 'check.road_delivery', road); assert.ok(delivery.untried.some((u) => u.checks.includes('D08')), 'no IDS chosen is told');
      const m = D.require('tests/fixtures/small-ifc').start({ name: 'del.ifc' }); const whole = m.add(`IFCROAD('${m.G()}',$,'Vägen',$,$,#${m.place()},$,$,.ELEMENT.,.NOTDEFINED.)`); m.aggregate(m.site, [whole]);
      m.aggregate(whole, [m.add(`IFCROADPART('${m.G()}',$,'Körbanan',$,$,#${m.place()},$,$,.ELEMENT.,.LONGITUDINAL.,.CARRIAGEWAY.)`)]);
      const parts = keep(await read(m.text().replace("(('IFC4'))", "(('IFC4X3_ADD2'))"), 'Vägdelar.ifc')); const facts = await ask(assert, 'check.road_parts', parts); assert.ok(facts.rows.length === 2 && facts.status === 'findings', JSON.stringify(facts).slice(0, 400));
      const lost = await commands.run('check.clearance', { dataset: road.id, line: 'Ingen linje' }); assert.ok(!lost.ok && /Ingen linje/.test(lost.error), lost.error);
      const track = keep(await read(D.require('tests/fixtures/track-fixture').text, 'Provspår.ifc')); const cant = await ask(assert, 'check.cant', track, { speed: 160 }); assert.ok(cant.total > 0 && cant.columns.length === 10, JSON.stringify(cant.columns));
      // The points of the road, 5 mm up: a table for the line, a file of points for the elements.
      const pts = keep(await datasets.create({ name: 'Provpunkter', columns: ['Punkt', 'X_koordinat (m)', 'Y_koordinat (m)', 'Höjd'].map((name, i) => ({ name, type: i ? 'number' : 'text' })), rows: Array.from({ length: 60 }, (_x, i) => ['P' + i, -3 + i * 0.6, -4, 0]) }));
      const off = await commands.run('check.linedev', { dataset: road.id, cloud: 'Provpunkter', reach: 3000, few: 1 }); assert.ok(off.ok ? off.result.columns.length > 3 : /\S/.test(off.error), 'the points are found by their name'); assert.ok(off.ok || !/Provpunkter/.test(off.error), off.error);
      assert.ok(pts.id); return `${cant.total} measures`;
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  });
  test('check commands: names, places and duplicates of a model, and what is without rules or shapes is untried (P-2783)', async (assert) => {
    const made = /** @type {string[]} */ ([]); const naming = D.require('data/naming'); const kept = await naming.list();
    try {
      const { text } = D.require('tests/house-fixture').house(); const ds = await read(text, 'Hus A.ifc'); made.push(ds.id); const two = await read(text, 'Hus B.ifc'); made.push(two.id);
      await naming.save([]); const none = await ask(assert, 'check.naming', ds); assert.deepEqual([none.status, none.untried[0].why], ['untried', 'absent'], 'no rules are no "no findings"');
      const classes = await naming.classesOf(ds.id); const door = classes.find((c) => /^IfcDoor$/.test(c)) || 'IfcWall';
      await naming.save([{ cls: door, attribute: 'namn', form: 'QQ-###', unique: '' }, { cls: 'IfcBoiler', attribute: 'namn', form: 'P-#', unique: '' }]); const names = await ask(assert, 'check.naming', ds);
      const own = await naming.run(ds.id); assert.deepEqual([names.status, names.checks.map((c) => c.status), names.checks[0].count, names.total], ['findings', ['fail', 'unread'], own[0].count, own[0].count], JSON.stringify(names).slice(0, 400));
      const tags = await ask(assert, 'check.designations', ds); assert.ok(tags.status !== 'none' || !tags.untried.length, JSON.stringify(tags).slice(0, 300));
      const place = await ask(assert, 'check.georef', ds); assert.equal(place.checks.length, 1); assert.ok(place.status === 'findings' ? place.rows.length > 0 && place.rows.every((r) => /\s/.test(r[7])) : place.summary, JSON.stringify(place).slice(0, 400));
      const twins = await ask(assert, 'check.federated', ds, { against: ['Hus B'] }); assert.ok(twins.status === 'findings' && twins.checks.find((c) => c.id === 'guid').count > 0 && twins.columns[0] === 'slag', JSON.stringify(twins.checks));
      const lost = await commands.run('check.federated', { dataset: ds.id, against: ['Hus C'] }); assert.ok(!lost.ok && /Hus C/.test(lost.error), lost.error);
      return `${own[0].count} names, ${twins.total} twins`;
    } finally { await naming.save(kept); for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  });

  test('check commands: what the wheel reads is told as its cards tell it (P-2783)', async (assert) => {
    const made = /** @type {string[]} */ ([]); const { bridge } = await D.ensure(['engines'], () => D.require('data/python-bridge')); const state = bridge.state; const kept = ['runIfcClassReport', 'runIfcBasics', 'runIfcNativeReport', 'runIfcTopology'].map((k) => [k, Object.getOwnPropertyDescriptor(bridge, k)]);
    try {
      const ds = await read(D.require('tests/house-fixture').house().text, 'Hus.ifc'); made.push(ds.id); bridge.state = 'ready'; const wall = { id: 7, ifc_class: 'IfcWall', name: 'V1' };
      bridge.runIfcClassReport = async () => ({ schema: 'IFC4', elements: 12, proxies: { count: 9, examples: [wall] }, userdefined: { count: 0, examples: [] }, untyped: { count: 0 }, type_conflicts: { count: 0 }, outside: { count: 0 } });
      const classes = await ask(assert, 'check.classes', ds); assert.deepEqual([classes.status, classes.total, classes.truncated, classes.rows[0].slice(3, 7)], ['findings', 9, true, ['IfcWall', 'V1', null, 7]], 'more are counted than named');
      bridge.runIfcClassReport = async () => ({ schema: 'IFC4', elements: 0 }); const empty = await ask(assert, 'check.classes', ds); assert.equal(empty.status, 'untried', 'a model without elements');
      bridge.runIfcBasics = async () => ({ schema: 'IFC4', checks: ['header', 'crs', 'names', 'rooms', 'psets', 'units'].map((key) => ({ key, status: key === 'crs' ? 'fail' : 'ok', facts: key === 'rooms' ? { spaces: 0 } : {}, faults: key === 'crs' ? [{ code: 'no_crs', level: 'fail', count: 1, examples: [] }] : [] })) });
      const basics = await ask(assert, 'check.basics', ds); assert.deepEqual([basics.checks.map((c) => c.status).join(), basics.untried[0].checks, basics.rows.length], ['pass,fail,pass,unread,pass,pass', ['rooms'], 1]);
      const { NATIVE_CHECKS } = D.require('ui/modes/kontrollera'); bridge.runIfcNativeReport = async () => Object.assign(Object.fromEntries(NATIVE_CHECKS.map((k) => [k, { count: 0, examples: [] }])), { material: { count: 1, examples: [Object.assign({ found: 'Material: Tegel', native: 'IfcMaterial' }, wall)] } });
      const native = await ask(assert, 'check.native', ds); assert.deepEqual([native.status, native.rows.length, native.rows[0][7]], ['findings', 1, 'Material: Tegel → IfcMaterial']); bridge.runIfcNativeReport = async () => Object.fromEntries(NATIVE_CHECKS.map((k) => [k, { count: 0 }])); assert.equal((await ask(assert, 'check.native', ds)).status, 'none');
      bridge.runIfcTopology = async () => [{ storey: 'Plan 1', closed: false, walls: 4, unread: 1, rooms: [{}], dangles: [[1, 2]], external: [{ facing: 'N' }], north: 'model' }, { storey: 'Tak', walls: 0, unread: 0 }];
      const storeys = await ask(assert, 'check.topology', ds); assert.deepEqual([storeys.status, storeys.checks.length, storeys.rows.length, storeys.untried.length], ['findings', 1, 1, 1], JSON.stringify(storeys));
      bridge.runIfcTopology = async () => []; assert.equal((await ask(assert, 'check.topology', ds)).status, 'untried'); return 'ok';
    } finally { bridge.state = state; for (const [k, d] of kept) { if (d) Object.defineProperty(bridge, k, d); else delete bridge[k]; } for (const id of made) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  });

  test('check commands: a plan, map layers, a graph, documents and pictures are tried by their kind (P-2783)', async (assert) => {
    const made = /** @type {string[]} */ ([]); const create = async (/** @type {any} */ spec) => { const m = await D.require('data/dataset-files').createDataset(spec); made.push(m.id); return datasets.get(m.id); }; const texts = (/** @type {string[]} */ names) => names.map((name) => ({ name, type: 'text' }));
    try {
      const geo = D.require('data/geo'); const ll = (/** @type {number} */ x, /** @type {number} */ y) => geo.swerefToWgs84(674000 + x, 6580000 + y); const area = (/** @type {number} */ x0, /** @type {number} */ x1) => JSON.stringify({ type: 'Polygon', coordinates: [[ll(x0, 0), ll(x1, 0), ll(x1, 100), ll(x0, 100), ll(x0, 0)]] });
      const plan = D.require('data/plan'); const planOf = (/** @type {string} */ slag, /** @type {any[]} */ rows, more = {}) => { const cols = slag === 'oversiktsplan' ? plan.OP_COLUMNS : plan.DP_COLUMNS; return create({ name: 'Prov ' + slag, kind: 'plan', columns: cols, rows: rows.map((o) => cols.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name]))), meta: { plan: Object.assign({ slag, namn: 'Prov' }, more) } }); };
      const dp = await planOf('detaljplan', [{ objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP', geometri: area(0, 100) }, { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', geometri: area(0, 60) }]);
      const got = await ask(assert, 'check.plan', dp); assert.ok(got.checks.some((c) => c.id === 'plan.gaps' && c.status === 'fail') && got.rows.some((r) => r[0] === 'plan.gaps'), 'the gap: ' + JSON.stringify(got.checks)); assert.ok(got.untried.some((u) => u.checks.includes('plan.status.empty')), 'the requirements of a plan in force were not tried');
      assert.equal((await ask(assert, 'check.comprehensive_plan', dp)).status, 'untried', 'another kind of plan'); const abroad = await planOf('detaljplan', [{ objektid: 'dp', objekttyp: 'planomrade', geometri: area(0, 100) }], { land: 'DK' }); assert.ok((await ask(assert, 'check.plan', abroad)).untried.some((u) => u.why === 'abroad'));
      const op = await planOf('oversiktsplan', [{ objektid: 'pg', tema: 'plangeometri', innehallstyp: 'Plangeometri', geometri: area(0, 100) }, { objektid: 'o', tema: 'omrade', innehallstyp: '', geometri: area(10, 20) }]); const wide = await ask(assert, 'check.comprehensive_plan', op);
      assert.ok(wide.checks.some((c) => c.id === 'op.nocategory' && c.count === 1) && wide.untried.some((u) => u.checks.some((c) => c.startsWith('op.rules.untried'))) && new Set(wide.checks.map((c) => c.id)).size === wide.checks.length, JSON.stringify(wide.checks.map((c) => c.id)));
      const round = Array.from({ length: 2400 }, (_x, i) => ll(50 * Math.cos(i * Math.PI / 1200), 50 * Math.sin(i * Math.PI / 1200))); [round[5], round[9]] = [round[9], round[5]]; round.push(round[0]);
      const layers = await create({ name: 'Provlager', kind: 'layers', columns: texts(['lager', 'fil', 'objektid', 'geometrityp', 'geometri', 'egenskaper']), rows: [['a', '', '1', 'Polygon', JSON.stringify({ type: 'Polygon', coordinates: [round] }), '{}']], meta: { layers: { lager: [{ namn: 'a', titel: 'Ytor', crs: 'EPSG:3006' }] } } });
      const long = await ask(assert, 'check.layers', layers); assert.ok(long.rows.some((r) => r[0] === 'layers.crossing'), 'a ring of 2400 corners is tried too: ' + JSON.stringify(long.checks));
      const graph = await create({ name: 'Provgraf', kind: 'graph', columns: texts(['id', 'etikett', 'namn', 'egenskaper']), rows: [['a', 'Person', 'Anna', '{}'], ['b', 'Person', 'Bo', '{}']] }); assert.equal((await ask(assert, 'check.graph', graph)).checks.find((c) => c.id === 'graph.isolated').count, 2);
      const docs = await create({ name: 'Provdokument', kind: 'document', columns: texts(['dokument']).concat([{ name: 'sida', type: 'integer' }], texts(['text'])), rows: [['a.pdf', 1, 'Hej']], meta: { documents: [{ name: 'a.pdf', pages: 2 }] } }); assert.deepEqual((await ask(assert, 'check.document', docs)).checks.map((c) => c.id), ['document.pages']);
      const pics = await create({ name: 'Provbilder', kind: 'images', columns: texts(['fil', 'datum']).concat([{ name: 'lat', type: 'number' }, { name: 'lon', type: 'number' }]), rows: [['a.jpg', '2026-01-01', 59, 18]] }); const fine = await ask(assert, 'check.images', pics); assert.deepEqual([fine.status, fine.rows.length], ['none', 0]);
      return `${got.checks.length} + ${wide.checks.length} checks of plans`;
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  });
})();

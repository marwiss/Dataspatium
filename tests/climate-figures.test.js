// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One model's climate figures wherever the app shows them (P-2891, analysis/climate-figures): the tool Klimatpåverkan, the commands, the
 * overview, the live figures, the logbook, an element's impact and the comparison of versions give the same number, with IsExternal from
 * the topology and without it, and say the same when Python is not running. A choice in the tool is a step that undo takes back, and the
 * whole life has a command. A made-up house and database; the topology is a stub, nothing starts and nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb'); const small = D.require('tests/fixtures/small-ifc'); const commands = D.require('data/commands');
  const t = D.require('ui/i18n').t; commands.setStrict(true);
  const DB = 'klimat:databas'; const SETTINGS = [DB, 'analysis.energyNumber', 'klimat:byggplats', 'klimat:livscykel', 'klimat:tidigare', 'klimat:br18', 'klimat:co2data']; /** @type {string[]} */ const created = []; const near = (a, b, d = 0.06) => Math.abs(a - b) < d;
  const good = async (name, args) => { const r = await commands.run(name, args, { approve: async () => true }); if (!r.ok) throw new Error(name + ': ' + r.error); return r.result; };
  /** Two walls of painted concrete, without IsExternal: the paint of the inner one is no part of the Swedish declaration once the topology says that it is inside. */
  function house() {
    const s = small.start({ name: 'Kvarn.ifc' }); const wall = (x, called) => s.add(`IFCWALL('${s.G()}',$,'${called}',$,$,#${s.place(x)},#${s.box(5, 0.21, 3)},$,.SOLIDWALL.)`); const a = wall(0, 'Yttre'); const b = wall(10, 'Inre'); s.contain(s.storeys[0], [a, b]);
    s.properties([a, b], 'Pset_WallCommon', { LoadBearing: 'IFCBOOLEAN(.F.)' }); s.quantities([a, b], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 3.15], NetSideArea: ['AREA', 15] });
    const layer = (name, thick) => s.add(`IFCMATERIALLAYER(#${s.add(`IFCMATERIAL('${name}',$,$)`)},${thick},$,'${name}',$,$,$)`); const set = s.add(`IFCMATERIALLAYERSET((#${layer('Betong', '0.2')},#${layer('Målarfärg', '0.01')}),'Målad vägg',$)`);
    s.add(`IFCRELASSOCIATESMATERIAL('${s.G()}',$,$,$,(#${a},#${b}),#${s.add(`IFCMATERIALLAYERSETUSAGE(#${set},.AXIS2.,.POSITIVE.,0.,$)`)})`); return s.text();
  }
  const resource = (id, name, more) => Object.assign({ id, name, nameEn: name, synonyms: '', unit: 'kg', density: 2400, areal: null, waste: 1, category: name, group: '6', a1a3: { typical: 0.08, conservative: 0.1 }, a4: 0.01, a5: null, transport: [] }, more);
  /** Runs `fn` with the made-up database, one painted house and a topology that is read only when `python.on`. */
  async function apart(fn) {
    await D.ensure(['engines', 'analysera', 'kontrollera', 'bearbeta']); const country = D.require('data/country'); const before = country.choice(); const had = await Promise.all(SETTINGS.map((k) => idb.getSetting(k, null))); const { bridge } = D.require('data/python-bridge'); const external = D.require('analysis/climate-external'); const real = [bridge.state, bridge.runIfcTopology, bridge.runIfcTopologyBehind, external.quiet.pause]; external.quiet.pause = 50;
    const ds = await D.require('io/import').run(new File([house()], 'Kvarn.ifc'), { format: 'model' }, null, 'Kvarnen'); created.push(ds.id);
    const [a, b] = (await (await datasets.ensureOpen(ds.id)).engine.exec("select id from data where typ = 'IfcWall' order by id"))[0].values.map((r) => Number(r[0])); const python = { read: 0, asked: /** @type {any[]} */ ([]), fail: /** @type {any} */ (null), set: (/** @type {string} */ state) => { bridge.state = state; } };
    try {
      await country.set('SE'); await idb.setSetting(DB, { version: '09.09.000', published: '2026-01-01', fetchedAt: '2026-12-01T00:00:00Z', energy: [], resources: [resource('1', 'Betong'), resource('2', 'Målarfärg', { density: 1500, a1a3: { typical: 1, conservative: 2 } }), resource('3', 'Lera', { density: 1500 })] });
      bridge.runIfcTopology = async (_bytes, o) => { python.read++; python.asked.push(o && o.ask); if (python.fail) throw python.fail; return [{ closed: true, external: [{ wall: a }], rooms: [{ walls: [a, b] }] }]; }; bridge.runIfcTopologyBehind = (/** @type {any} */ bytes) => bridge.runIfcTopology(bytes, { ask: false }); bridge.state = 'idle';
      return await fn(ds, { a, b, python });
    } finally { [bridge.state, bridge.runIfcTopology, bridge.runIfcTopologyBehind, external.quiet.pause] = real; await country.set(before); for (const [i, k] of SETTINGS.entries()) { if (had[i] === null) await idb.deleteSetting(k); else await idb.setSetting(k, had[i]); } }
  }
  /** The figure of every way, in kg, and what each says of what it could not tell. */
  async function everywhere(id, ref) {
    const figures = D.require('analysis/climate-figures'); const declaration = D.require('analysis/climate-declaration'); const external = D.require('analysis/climate-external');
    const said = {}; const total = {}; const cmd = await good('compute_climate', { dataset: id, by: 'category' }); total.command = cmd.total_kg; const text = external.note(cmd.is_external); said.command = text;
    const board = await D.require('analysis/model-board').climateOf(await datasets.get(id)); total.overview = board.total.total; said.overview = board.source;
    const live = (await D.require('analysis/live-figures').of(id, ['climate'])).figures[0]; total.live = live.value * 1000; said.live = live.source;
    const now = await figures.of(id); const log = (await D.require('analysis/logbook-values').compute(id)).values.find((v) => v.id === 'climate.total'); said.logbook = log.basis;
    // An element's impact as its section draws it.
    const host = document.createElement('div'); document.body.append(host); total.elements = 0; let el = 0;
    try {
      const section = D.require('ui/bearbeta/impact-section').create({ dataset: () => ds, element: () => el, add: () => {} }); const ds = await datasets.get(id); host.append(section.el);
      for (const e of now.data.elements) { el = e.id; await section.sync(); const x = /** @type {any} */ (host.querySelector('[data-impact-total]')); total.elements += Number(x.dataset.impactTotal); const line = host.querySelector('[data-climate-untold]'); said['element ' + e.id] = line ? line.textContent : ''; }
    } finally { host.remove(); }
    const against = await declaration.against(id, ref, now.rows, { db: now.db, choices: now.choices, settled: now.settled, value: now.value }); said.version = external.note(against.outside);
    const life = await good('compute_climate_life_cycle', { dataset: id, value: null }); said.life = external.note(life.is_external);
    return { cmd, board, against, life, log, total, said, text };
  }

  test('climate-figures: the tool, the commands, the overview, the live figures, the logbook, the elements and an earlier version count one model alike', async (assert) => apart(async (ds, { python }) => {
    await datasets.snapshot(ds.id, 'Före'); const versions = await D.require('data/model-diff').choices(ds.id); const ref = versions.find((x) => x.snapshot); assert.ok(ref, 'a version of its own');
    /** Every total is the command's, and the earlier version, which is the same house, differs in nothing. */
    const alike = (got, when) => { for (const [k, v] of Object.entries(got.total)) assert.ok(near(v, got.cmd.total_kg), `${when}, ${k}: ${v} and ${got.cmd.total_kg}`); assert.deepEqual([got.against.figures.rows, got.against.quantities.rows], [[], []], when + ', the version before'); assert.ok(near(got.log.value, got.life.total_kg, 1), `${when}, the logbook ${got.log.value} and the life ${got.life.total_kg}`);
      assert.deepEqual(got.board.groups.map((g) => Math.round(g.total)).sort(), got.cmd.groups.filter((g) => g.counted).map((g) => Math.round(g.total_kg)).sort(), when + ', by category'); };
    const off = await everywhere(ds.id, ref); alike(off, 'without Python'); assert.deepEqual([off.cmd.is_external, python.read], [{ file: 0, topology: 0, host: 0, unknown: 2, why: 'python_not_running' }, 0], 'nothing is started');
    assert.ok(off.text === t('climate.external.python_not_running', { n: '2' }) && !/climate\./.test(off.text), off.text); for (const [k, v] of Object.entries(off.said)) assert.ok(String(v).includes(off.text), `${k} says it: ${v}`);
    python.set('ready'); const on = await everywhere(ds.id, ref); alike(on, 'with Python'); assert.deepEqual([on.cmd.is_external, on.text, python.read], [{ file: 0, topology: 2, host: 0, unknown: 0, why: null }, '', 2], 'read once for the model and once for the version: ' + JSON.stringify(on.cmd));
    assert.ok(python.asked.every((x) => x === false), 'a figure never asks to fetch a package'); for (const [k, v] of Object.entries(on.said)) assert.ok(!String(v).includes('IsExternal'), `${k} has nothing to tell: ${v}`);
    assert.ok(on.cmd.total_kg < off.cmd.total_kg - 100, `the paint inside is left out: ${off.cmd.total_kg} and ${on.cmd.total_kg}`); assert.ok(on.log.method.endsWith('IsExternal=topology') && !off.log.method.includes('IsExternal'), 'the logbook compares no value counted so with one that was not');
    // What has been read stays when Python has stopped.
    python.set('idle'); assert.deepEqual([(await everywhere(ds.id, ref)).cmd.total_kg, python.read], [on.cmd.total_kg, 2]);
  }), 240000);

  test('climate-figures: a topology that cannot be read is told once, and a package that is not fetched is never asked for', async (assert) => apart(async (ds, { python }) => {
    const external = D.require('analysis/climate-external'); const why = async () => (await good('compute_climate', { dataset: ds.id })).is_external.why; python.set('ready');
    python.fail = Object.assign(new Error('no'), { name: 'ConsentError' }); assert.deepEqual([await why(), await why(), python.read], ['packages_not_fetched', 'packages_not_fetched', 2], 'it may have been fetched meanwhile');
    python.fail = new Error('walls'); assert.deepEqual([await why(), await why(), python.read], ['topology_failed', 'topology_failed', 3], 'not read again by every figure'); for (const w of external.WHY) assert.ok(!/^climate\./.test(external.note({ unknown: 1, why: w })), w);
    python.fail = null; assert.equal((await external.derive(ds.id)).size, 2, 'the button tries again'); assert.equal(python.asked.pop(), undefined, 'and may ask'); assert.equal(await why(), null);
  }), 120000);

  test('climate-figures: the tool shows the command\'s figure and its caveat, and a resource chosen there is taken back by undo', async (assert) => apart(async (ds, { python }) => {
    const person = D.require('tests/person'); const p = await person.start(); const recipes = D.require('data/recipes');
    try {
      await p.pick(ds.id); p.shell.store.set({ openModelTool: { datasetId: ds.id, tool: 'climate' } }); p.shell.activate('analysera'); const table = () => p.see('[data-climate-result="summary"]'); const digits = (x) => String(x).replace(/[^\d]/g, ''); const shows = (v) => person.waitFor(() => table() && digits((p.see('[data-model-result="climate"]') || table()).textContent).includes(digits(v)), 20000, 'the figure ' + v).catch((e) => { throw new Error(e.message + ': ' + (table() ? (p.see('[data-model-result="climate"]') || table()).textContent : 'no table')); });
      await person.waitFor(table, 60000, 'the summary'); const off = await good('compute_climate', { dataset: ds.id, by: 'category' }); await shows(off.total_kg); assert.ok(p.see('.dm-center').textContent.includes(D.require('analysis/climate-external').note(off.is_external)), 'and says that Python is not running');
      const view = async (v) => { const el = await p.until('[data-climate-view]'); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); await person.waitFor(() => p.see(`[data-climate-result="${v}"]`), 20000, v); };
      python.set('ready'); await view('materials'); await view('summary'); const on = await good('compute_climate', { dataset: ds.id, by: 'category' }); assert.ok(on.total_kg < off.total_kg); await shows(on.total_kg);
      await view('life'); const life = await good('compute_climate_life_cycle', { dataset: ds.id, value: null }); assert.ok(near(Number(p.see('[data-life-sum]').dataset.lifeSum), life.total_kg, 1), `${p.see('[data-life-sum]').dataset.lifeSum} and ${life.total_kg}`);
      await view('materials'); const at = '[data-climate-material="m:betong"]'; const pick = async (v) => { const el = await p.until(at); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }; const kept = () => D.require('analysis/climate-kept').choices(ds.id, ''); const read = python.read; const stood = (await kept())['m:betong'];
      await pick('3'); await person.waitFor(async () => (await kept())['m:betong'] === '3', 10000, 'kept'); await person.waitFor(() => p.see(at) && p.see(at).value === '3', 10000, 'shown'); const entry = (await datasets.log(ds.id)).find((e) => e.details && e.details.op === 'climate_choice'); assert.ok(entry && entry.details.description.includes(t('commands.climate.material', { material: 'Betong', to: 'Lera', from: 'Betong' })), JSON.stringify(entry));
      assert.equal(python.read, read, 'the walls are not read again for it'); await recipes.undo(ds.id); assert.equal((await kept())['m:betong'], stood, 'undo takes it back'); await recipes.redo(ds.id); assert.equal((await kept())['m:betong'], '3');
      // The way back stands in the message where the choice was made.
      // The message of the choice before says the same and refuses (a later change stands), and the choice is kept before its own is shown.
      const told = () => Array.from(document.querySelectorAll('.dm-toast')).filter((x) => x.textContent.includes(t('climate.chosen', { n: 1 }))); const older = new Set(told());
      await pick('1'); await person.waitFor(async () => (await kept())['m:betong'] === '1', 10000, 'another'); const back = await person.waitFor(() => told().filter((x) => !older.has(x)).pop(), 10000, 'the message');
      Array.from(back.querySelectorAll('button')).find((x) => x.textContent.trim() === t('common.undo')).click(); await person.waitFor(async () => (await kept())['m:betong'] === '3', 10000, 'taken back'); await person.waitFor(() => p.see(at) && p.see(at).value === '3', 10000, 'and shown');
    } finally { await p.leave(); }
  }), 180000);

  test('climate-figures: the whole life by command gives each module, takes nothing for nought, and leaves a household\'s energy out', async (assert) => apart(async (ds) => {
    const life = D.require('analysis/climate-life'); const declaration = D.require('analysis/climate-declaration'); const energy = D.require('analysis/energy-number'); await declaration.setSite(ds.id, { area: 100, areaFrom: 'person' });
    const run = () => good('compute_climate_life_cycle', { dataset: ds.id, value: null }); const of = (r, id) => r.modules.find((m) => m.module === id); const first = await run();
    assert.deepEqual([first.years, first.area_m2, first.complete, of(first, 'c3').state, of(first, 'c3').kg, of(first, 'b6').kg, of(first, 'a1a3').state, of(first, 'd1').in_total], [life.YEARS, 100, false, 'missing', null, null, 'whole', false], JSON.stringify(first)); assert.ok(first.open.length && near(first.per_m2_kg, first.total_kg / 100, 0.01) && first.total_kg >= of(first, 'a1a3').kg);
    await life.setEntry(ds.id, 'm:betong', { source: 'Provblad 1', kind: 'epd', unitId: 'kg', indicator: 'GWP-GHG', life: null, values: { c3: 0.01 } }); const more = await run(); assert.ok(of(more, 'c3').state === 'part' && near(of(more, 'c3').kg, 2 * 3 * 2400 * 0.01, 0.2), JSON.stringify(of(more, 'c3'))); assert.deepEqual(of(more, 'c3').rests_on, [{ kind: 'epd', n: 2 }]);
    await life.keep(ds.id, { energy: [{ out: false, carrier: 'el', resource: '', name: '', kwh: null, factor: 0.05, source: 'Prov' }] }); await energy.keep(ds.id, { energy: { el: '1000' }, typical: false }); const held = await run(); assert.deepEqual([held.energy_withheld, of(held, 'b6').kg], [true, null], 'what one household uses may be personal data: ' + JSON.stringify(of(held, 'b6')));
    await energy.keep(ds.id, { energy: { el: '1000' }, typical: true }); const typical = await run(); assert.deepEqual([typical.energy_withheld, of(typical, 'b6').kg], [false, 1000 * 0.05 * life.YEARS]);
  }), 120000);

  test('climate-figures: the life cycle\'s data by command, approved with their sources, in one step that undo takes back', async (assert) => apart(async (ds) => {
    const life = D.require('analysis/climate-life'); const declaration = D.require('analysis/climate-declaration'); const service = D.require('analysis/service-life'); const recipes = D.require('data/recipes'); await declaration.setSite(ds.id, { area: 100, areaFrom: 'person' });
    const run = () => good('compute_climate_life_cycle', { dataset: ds.id, value: null }); const args = (more) => Object.assign({ dataset: ds.id, declarations: null, materials: null, lives: null, building: null }, more); const set = (more, o) => commands.run('change_climate_life_cycle', args(more), o || { approve: async () => true });
    const kept = async () => { const x = await D.require('analysis/climate-kept').of(ds.id); return JSON.stringify([x.epd, x.life, (await service.choice(ds.id)).lives, (await life.choice(ds.id)).own]); }; const nothing = await kept(); const first = await run(); const [g] = await service.read(ds.id); const name = g.typnamn || g.typ;
    const all = { declarations: { Betong: { number: 'EPD 7', value: 0.05, unit: 'kg', indicator: 'GWP-GHG' } }, materials: { 'm:betong': { source: 'EPD 7', kind: 'epd', unit: 'kg', indicator: 'GWP-GHG', service_life: 60, values: { c3: 0.01, d1: -0.002 } } }, lives: { [name]: { years: 25, source: 'Provtabell' } }, building: { b2: { kg: 2, per_m2: true, kind: 'default', source: 'Schablon' } } };
    const said = (await commands.explain('change_climate_life_cycle', args(all))).steps.map((s) => s.title); assert.equal(said.length, 4, said.join(' | ')); assert.ok(said.every((x) => !/commands\.|undefined|NaN/.test(x)) && said[0].includes('EPD 7') && said[1].includes('C3') && said[2].includes('25') && said[3].includes('Schablon'), said.join(' | '));
    const no = await set(all, {}); assert.ok(!no.ok && no.refused, 'nothing without the person'); assert.equal(await kept(), nothing);
    const done = await set(all); assert.ok(done.ok, done.error); assert.deepEqual(done.result.changed.map((c) => c.part), ['declarations', 'materials', 'lives', 'building']); const after = await run(); const of = (r, id) => r.modules.find((m) => m.module === id);
    assert.ok(near(of(after, 'c3').kg, 2 * 3 * 2400 * 0.01, 0.2) && near(of(after, 'b2').kg, 200) && of(after, 'b4').kg > 0 && of(after, 'a1a3').kg === of(first, 'a1a3').kg, JSON.stringify(after.modules)); assert.deepEqual(done.result.changed.map((c) => c.note), [t('climate.epd.why.review'), null, null, null], 'A1–A3 waits for the person\'s word'); assert.equal((await declaration.epds(ds.id))['m:betong'].reviewed, false, 'that it is reviewed is for the person to say');
    const entry = (await datasets.log(ds.id)).find((e) => e.details && e.details.op === 'climate_data'); assert.ok(entry && entry.details.description.includes('Schablon'), JSON.stringify(entry)); await good('undo', { dataset: ds.id }); assert.equal(await kept(), nothing, 'one undo takes all of it back'); assert.equal((await run()).total_kg, first.total_kg); await recipes.redo(ds.id); assert.equal((await run()).total_kg, after.total_kg);
    // Each kind by itself takes back to what was there before it, and null takes away.
    for (const [part, more] of Object.entries({ declarations: { Betong: { number: 'EPD 8', value: 0.09, unit: 'kg', indicator: 'GWP-total' } }, materials: { Betong: null }, lives: { [name]: { years: 10, source: 'Annan' } }, building: { b2: null } })) { const was = await kept(); const r = await set({ [part]: more }); assert.ok(r.ok, r.error); assert.ok(await kept() !== was, part); await good('undo', { dataset: ds.id }); assert.equal(await kept(), was, part + ' as it was'); }
    const was = await kept(); for (const bad of [{}, { materials: { Trä: null } }, { materials: { Betong: { source: '', values: { c3: 1 }, indicator: 'GWP-GHG' } } }, { materials: { Betong: { source: 'x', values: { b6: 1 }, indicator: 'GWP-GHG' } } }, { materials: { Betong: { source: 'x', values: { c3: 1 } } } }, { materials: { Betong: { source: 'x', service_life: 0.5 } } }, { materials: { Betong: null, 'm:betong': null } }, { declarations: { Betong: { number: 'x', value: 1, unit: 'ton', indicator: 'GWP-GHG' } } }, { lives: { Okänd: { years: 5, source: 'x' } } }, { building: { b6: { kg: 1, source: 'x' } } }, { building: { b2: { kg: '1', source: 'x' } } }]) { const r = await set(bad); assert.ok(!r.ok && !/commands\.|climate\.|\{/.test(r.error), JSON.stringify([bad, r])); }
    assert.equal(await kept(), was, 'a refused one keeps nothing');
  }), 180000);

  test('climate-figures: what the person settles, shares and counts is taken back by undo, each by itself', async (assert) => apart(async (ds, { python }) => {
    const person = D.require('tests/person'); const p = await person.start(); const recipes = D.require('data/recipes'); const figures = D.require('analysis/climate-figures'); const composite = D.require('analysis/climate-composite'); const kept = () => D.require('analysis/climate-kept').of(ds.id); const sum = async () => (await good('compute_climate', { dataset: ds.id, by: 'category' })).total_kg;
    try {
      const start = await sum(); const chosen = async (picks) => { const now = await figures.of(ds.id); await figures.choose(ds.id, Object.assign({}, now, { posts: now.decided.posts }), picks); }; const key = 'm:betong'; const back = async (what, was) => { await recipes.undo(ds.id); assert.deepEqual((await kept()).res, was, what + ' is taken back'); };
      let was = (await kept()).res; await chosen({ [key]: '1', [composite.keyOf(key)]: '0.25' }); const part = await sum(); assert.ok(part < start, 'a share of the layer'); const shared = (await kept()).res; assert.equal(shared[composite.keyOf(key)], '0.25');
      await chosen({ [composite.restKeyOf(key)]: '3' }); assert.ok(await sum() > part, 'the rest is counted too'); await back('the rest', shared); assert.ok(near(await sum(), part));
      await chosen({ [composite.timesKeyOf(key)]: 3 }); assert.equal((await kept()).res[composite.timesKeyOf(key)], '3'); await back('the count', shared); await back('the share', was); assert.ok(near(await sum(), start));
      // The elements' category and a surface layer, in the tool.
      const external = D.require('analysis/climate-external'); const walls = await external.keyOf(ds.id); await p.pick(ds.id); p.shell.store.set({ openModelTool: { datasetId: ds.id, tool: 'climate' } }); p.shell.activate('analysera'); const view = await p.until('[data-climate-view]'); view.value = 'settle'; view.dispatchEvent(new Event('change', { bubbles: true })); await person.waitFor(() => p.see('[data-climate-result="settle"]'), 60000, 'the list');
      const settled = async () => (await kept()).settled; assert.deepEqual(await settled(), {}); const before = await sum(); const sel = await p.until('[data-climate-settle="0"]'); sel.value = 'ingar_inte'; sel.dispatchEvent(new Event('change', { bubbles: true })); await person.waitFor(async () => Object.values(await settled()).includes('ingar_inte'), 20000, 'settled'); assert.ok(await sum() < before, 'left out');
      const entry = (await datasets.log(ds.id)).find((e) => e.details && e.details.op === 'climate_data'); assert.ok(entry && entry.details.description.includes(t('climate.cat.ingar_inte')), JSON.stringify(entry)); await recipes.undo(ds.id); assert.deepEqual(await settled(), {}); assert.ok(near(await sum(), before)); assert.equal(await external.keyOf(ds.id), walls, 'and no wall has moved by it'); assert.equal(python.read, 0); await recipes.redo(ds.id); assert.ok(Object.values(await settled()).includes('ingar_inte'));
    } finally { await p.leave(); }
  }), 180000);

  test('climate-figures: the whole life by command under Danish, Finnish, Norwegian and Icelandic rules, held against the country\'s limits', async (assert) => apart(async (ds) => {
    const life = D.require('analysis/climate-life'); const country = D.require('data/country'); const run = () => commands.run('compute_climate_life_cycle', { dataset: ds.id, value: null }); const told = /** @type {string[]} */ ([]);
    for (const [code, kind, limit, years, own] of /** @type {any[][]} */ ([['DK', 'house', 6.7, 50, 'climate-br18'], ['FI', 'flats', 16, 50, 'climate-co2data'], ['NO', 'small', 220, 1, null], ['IS', '', null, 1, null]])) {
      await country.set(code); const db = own ? D.require('analysis/' + own) : null; const basis = db ? db.BASIS : '';
      if (db) { await db.setSource(basis); const none = await run(); assert.ok(!none.ok && !/commands\.|climate\./.test(none.error), code + ' without the authority\'s values: ' + JSON.stringify(none)); await db.setSource('boverket'); }
      await D.require('analysis/climate-declaration').setSite(ds.id, { area: 100, areaFrom: 'person' }); await life.keep(ds.id, { limit: undefined }); const free = await good('compute_climate_life_cycle', { dataset: ds.id, value: null }); assert.deepEqual(free.limits, [], code + ': no use, no limit'); assert.ok(free.total_kg > 0 && free.modules.length === life.MODULES.length, code);
      if (!limit) { told.push(code + ' has no limit'); continue; }
      const use = async (area) => { await life.keep(ds.id, { limit: { uses: [{ kind, area }], storeys: {} } }); return (await good('compute_climate_life_cycle', { dataset: ds.id, value: null })).limits; };
      const [line] = await use(100); assert.deepEqual([line.limit, line.per_year, line.state], [limit, years === 50, 'open'], code + ' says nothing while modules are missing: ' + JSON.stringify(line)); assert.ok(line.rules && line.text && !/climate\.|undefined|NaN/.test(line.rules + line.text), JSON.stringify(line));
      const mine = free.modules.filter((m) => line.modules.includes(m.module) && m.kg !== null).reduce((n, m) => n + m.kg, 0) / 100 / years; assert.ok(near(line.value, mine, 0.051), `${code}: ${line.value} and the modules' ${mine}`); const [over] = await use(0.1); assert.equal(over.state, 'over', code + ': ' + JSON.stringify(over)); told.push(`${code} ${line.modules.join('+')} ${line.value} / ${line.limit}`);
    }
    return told.join('; ');
  }), 180000);

  test('climate-figures: cleanup', async () => { for (const id of created) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the app has in memory from before counts as read: plans, layers, linked models, drawings under a model and libraries of types are
 * read once by the person and then asked for from outside, each as the only closed thing of the workspace, so that nothing else holds the
 * answer back, and each with the same question answered while it was open. And the rows beside a table of issues. Made-up data, no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const { SECRET, outside, alone, connect } = D.require('tests/fixtures/closed-projects');
  const E0 = 674000; const N0 = 6580000; const yes = { approve: async () => true };
  const rect = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c, /** @type {number} */ d) => { const p = (/** @type {number} */ x, /** @type {number} */ y) => D.require('data/geo').swerefToWgs84(E0 + x, N0 + y); return JSON.stringify({ type: 'Polygon', coordinates: [[p(a, b), p(c, b), p(c, d), p(a, d), p(a, b)]] }); };
  const text = (/** @type {string[]} */ ...names) => names.map((name) => ({ name, type: 'text' }));
  const model = (/** @type {string|File} */ file, /** @type {string} */ name) => D.require('io/import').run(typeof file === 'string' ? new File([file], name + '.ifc') : file, { format: 'model' }, null, name);
  const house = (/** @type {string} */ name, o = {}) => model(D.require('tests/fixtures/drawing-house').ifcText(o), name);
  const read = (/** @type {any} */ dataset, /** @type {string} */ tool) => ['query_model', { dataset: dataset.id, tool, arguments: '{}' }]; const check = (/** @type {any} */ dataset, /** @type {string} */ name, args = {}) => ['run_check', { dataset: dataset.id, check: name, arguments: JSON.stringify(args) }];
  /**
   * The questions answered while the thing is open, then closed, asked by the person once more so that all of it is in memory, and asked from
   * outside twice: no word of it comes, held back or, where `without` has the answers from before the thing came, those same answers.
   * @param {any} assert @param {any} world @param {string} id @param {any[]} asks @param {{tells?: number[], without?: any[]}} [o] tells: the questions whose open answer has its words
   */
  async function held(assert, world, id, asks, o = {}) {
    const free = { unattended: false }; const what = (await datasets.get(id)).name; const told = [];
    for (const [i, [name, args]] of asks.entries()) { const got = await alone(() => outside(name, args, 0, free)); assert.ok(got.ok, `${what}, open: ${name} ${got.error}`); if (SECRET.test(JSON.stringify(got))) told.push(i); }
    if (o.tells) assert.deepEqual(told, o.tells, `${what}, open: which questions tell of it`);
    await world.close(id); for (const [name, args] of asks) await alone(() => commands.run(name, args, yes));
    for (let n = 0; n < 2; n++) for (const [i, [name, args]] of asks.entries()) {
      const got = await alone(() => outside(name, args, n, free)); assert.ok(!SECRET.test(JSON.stringify(got)), `${what}, ${name}: ${JSON.stringify(got).slice(0, 400)}`); if (got.ok && o.without) assert.deepEqual(JSON.parse(JSON.stringify(got.result)), o.without[i], `${what}, ${name}: as if it were not there`);
    }
  }
  /** Runs with a world of its own, that is gone afterwards. @param {(world: any) => Promise<any>} fn */
  async function within(fn) { const world = await connect(); try { return await fn(world); } finally { await world.end(); } }

  test('ai-memory: comments and parts of a closed table beside an open table of issues are not in the list of issues', async (assert) => within(async (world) => {
    const bcf = { format: 'bcf', fileName: 'samma.bcf', size: 7 }; const issues = await datasets.create({ name: 'Granfrågor', columns: text('guid', 'title', 'topic_status'), rows: [['g-1', 'Lucka', 'Open']], source: bcf });
    const beside = [await datasets.create({ name: 'Zirkonkommentarer', columns: text('guid', 'topic_guid', 'comment', 'author', 'date'), rows: [['c-1', 'g-1', 'Obsidianskälet', 'Kryptonit', '2026-12-01']], source: bcf }), await datasets.create({ name: 'Zirkondelar', columns: text('topic_guid', 'ifc_guid'), rows: [['g-1', 'Kryptonit0000000000001']], source: bcf })];
    const ask = async () => { const got = await outside('list_issues', { dataset: issues.name }); assert.ok(got.ok && got.result.total === 1, got.error); return JSON.stringify(got); };
    const open = await ask(); assert.ok(open.includes('Obsidianskälet') && open.includes('Kryptonit0000000000001'), 'both are told while they are open');
    await world.close(beside[0].id); const one = await ask(); assert.ok(!one.includes('Obsidianskälet') && one.includes('Kryptonit0000000000001'), 'the comments alone are held back'); await world.close(beside[1].id); assert.ok(!SECRET.test(await ask()), 'and the parts'); return 'ok';
  }), 60000);

  test('ai-memory: a closed plan and a closed map layer where the model stands', async (assert) => within(async (world) => {
    const plan = D.require('data/plan'); const files = D.require('data/dataset-files'); await D.ensure(['kontrollera'], () => null); const m = await house('Grantomten', { map: [E0 + 10, N0 + 10] });
    const asks = [read(m, 'get_site_rules'), read(m, 'check_plan'), check(m, 'plan_fit'), check(m, 'site_trial', { east: E0 + 20, north: N0 + 20 })];
    const without = /** @type {any[]} */ ([]); for (const [name, args] of asks) without.push(JSON.parse(JSON.stringify((await alone(() => outside(/** @type {any} */ (name), args, 0, { unattended: false }))).result)));
    const make = async (/** @type {string} */ name, /** @type {any[]} */ columns, /** @type {any[]} */ rows, /** @type {any} */ facts) => files.createDataset({ name, kind: 'plan', columns, rows: rows.map((o) => columns.map((c) => (o[c.name] === undefined ? (c.name === 'ordning' ? 0 : null) : o[c.name]))), meta: { plan: Object.assign({ crs: 'EPSG:3006' }, facts) } });
    const detailed = [{ objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP', geometri: rect(0, 0, 100, 100) }, { objektid: 'h', objekttyp: 'egenskap', beteckning: 'h1', formulering: 'Obsidianhöjd 8 meter', kategori: 'Höjd på byggnadsverk', varde: '8', vardetyp: 'max', enhet: 'meter', geometri: rect(0, 0, 60, 100) }];
    const own = { slag: 'detaljplan', namn: 'Obsidianplanen', beteckning: 'Kryptonit-7' };
    for (const [name, columns, rows, facts, tells] of /** @type {any[]} */ ([['Zirkonplanen', plan.DP_COLUMNS, detailed, own, [0, 1, 2, 3]], ['Zirkonplanen som gällde', plan.DP_COLUMNS, detailed, Object.assign({ status: 'Upphävd' }, own), []],
      ['Zirkonöversikten', plan.OP_COLUMNS, [{ tema: 'Mark- och vattenanvändning', namn: 'Obsidianbostäder', precisering: 'Kryptonitkvarter', geometri: rect(-500, -500, 500, 500) }], { slag: 'oversiktsplan', namn: 'Obsidianöversikten' }, [0]]])) {
      const p = await make(name, columns, rows, facts); await held(assert, world, p.id, asks, { tells, without }); await datasets.remove(p.id);
    }
    const layer = await files.createDataset({ name: 'Zirkonfastigheter', columns: text('fastighetsbeteckning', 'geometri').concat([{ name: 'lagesosakerhet', type: 'number' }]), rows: [['Obsidianby 1:1', rect(0, 0, 60, 60), 0.5]] }); await held(assert, world, layer.id, asks, { without }); return 'ok';
  }), 120000);

  test('ai-memory: a sheet with a closed linked model, right after the link was made and when it is saved', async (assert) => within(async (world) => {
    const own = await house('Granlänken'); const f = D.require('tests/fixtures/small-ifc').start({ name: 'zirkonstomme.ifc' }); f.contain(f.storeys[0], [f.add(`IFCCOLUMN('${f.G()}',$,'Obsidianpelare',$,$,#${f.place(3, 4)},#${f.box(0.4, 0.4, 2.5)},'Kryptonit',.COLUMN.)`)]); const frame = await model(f.file(), 'Zirkonstomme');
    const drawings = D.require('data/model-drawings'); const links = D.require('data/model-links'); const sheet = { dataset: own.id, sheet: 1, format: 'svg' }; const free = { unattended: false }; const write = (/** @type {any} */ linked) => drawings.write(own.id, { drawings: [{ kind: 'plan', storey: 'Plan 1', ...(linked ? { linked } : {}) }] });
    await write(null); await datasets.flushSaves(); assert.ok((await outside('render_sheet', sheet, 0, free)).ok, 'the model alone is drawn'); await world.close(frame.id); await links.meshesOf(frame.id); assert.ok((await outside('render_sheet', sheet, 0, free)).ok, 'also with a closed model beside it');
    await links.write(own.id, [frame.id]); await write({ [frame.id]: 'full' });
    for (const when of ['at once', 'saved']) { for (const name of ['render_sheet', 'list_sheets', 'describe_dataset']) { const got = await outside(name, name === 'render_sheet' ? sheet : { dataset: own.id }, 0, free); assert.ok(!got.ok && !SECRET.test(JSON.stringify(got)), `${when}, ${name}: ${JSON.stringify(got).slice(0, 300)}`); } await datasets.flushSaves(); }
    return 'ok';
  }), 120000);

  test('ai-memory: a closed drawing under a model, as a PDF, a picture and a DXF file, right after it was laid and when it is saved', async (assert) => within(async (world) => {
    const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 300; const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d')); g.fillStyle = '#fff'; g.fillRect(0, 0, 400, 300); g.fillStyle = '#000'; g.fillRect(60, 60, 280, 12); const png = /** @type {Blob} */ (await new Promise((ok) => { canvas.toBlob(/** @type {any} */ (ok), 'image/png'); }));
    const line = (/** @type {number} */ y) => [0, 'LINE', 8, 'Obsidianlager', 10, 0, 20, y, 11, 10000, 21, y]; const dxf = [0, 'SECTION', 2, 'ENTITIES', line(0), line(200), 0, 'ENDSEC', 0, 'EOF'].flat().join('\r\n') + '\r\n'; const run = D.require('io/import'); const free = { unattended: false };
    const drawings = /** @type {Array<[string, () => Promise<any>]>} */ ([['pdf', () => run.runFiles([new File([D.require('tests/fixtures/plan-pdf').pdf({})], 'Zirkonritning.pdf', { type: 'application/pdf' })], { format: 'documents' }, 'Zirkonritningen')], ['image', () => run.runFiles([new File([png], 'Zirkonbild.png', { type: 'image/png' })], { format: 'images' }, 'Zirkonbilden')], ['dxf', () => run.run(new File([dxf], 'zirkonlinjer.dxf'), { format: 'model' }, null, 'Zirkonlinjerna')]]);
    for (const [kind, make] of drawings) {
      const drawing = await make(); const m = await house('Granunderlaget ' + kind); const asks = [['list_underlays', { dataset: m.id }], ['read_drawing_parts', { dataset: m.id }]];
      const laid = await commands.run('add_underlay', { dataset: m.id, drawing: drawing.id }, yes); assert.ok(laid.ok && laid.result.kind === kind, `${kind}: ${laid.error || laid.result.kind}`); const open = []; for (const [name, args] of asks) open.push((await outside(/** @type {string} */ (name), args, 0, free)).ok); assert.ok(open[0], kind + ': told while it is open');
      // Closed by its source alone, so that the model's own record may still wait to be saved.
      await datasets.updateMeta(drawing.id, { source: world.shut });
      for (const when of ['at once', 'saved']) { for (const [name, args] of asks) { const got = await outside(/** @type {string} */ (name), args, 0, free); assert.ok(!got.ok && !SECRET.test(JSON.stringify(got)), `${kind}, ${when}, ${name}: ${JSON.stringify(got).slice(0, 300)}`); } await datasets.flushSaves(); }
      await datasets.remove(m.id); await datasets.remove(drawing.id);
    }
    return 'ok';
  }), 120000);

  test('ai-memory: a closed library of types is not in the list of libraries', async (assert) => within(async (world) => {
    const own = await house('Granhuset'); const typed = await model(D.require('tests/fixtures/drawing-house').ifcText().replace('ENDSEC;\nEND-ISO-10303-21;', "#990009=IFCDOORTYPE('0Typ000000000000000001',$,'Obsidiandörr',$,$,$,$,$,$,.DOOR.,.SINGLE_SWING_LEFT.,$,$);\nENDSEC;\nEND-ISO-10303-21;"), 'Zirkontyperna');
    await held(assert, world, typed.id, [['list_type_libraries', { dataset: own.id }], ['list_type_libraries', { dataset: own.id, library: typed.id }]], { tells: [0, 1] }); return 'ok';
  }), 60000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands that digitise an older plan (P-2849, P-2850, P-2851; data/commands-scans) on the made-up sheet of tests/fixtures/plan-sheet:
 * it is placed with points and the error in each is told, a wrong point stops it, its areas and a document's provisions are kept as
 * proposals beside the plan, and nothing is put in the plan. A picture's reading is played; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); commands.setStrict(true); // every answer is compared with the register
  const datasets = D.require('data/datasets'); const sheet = D.require('tests/fixtures/plan-sheet'); const t = D.require('ui/i18n').t;
  const run = (/** @type {string} */ name, /** @type {any} */ args) => commands.run(name, args, { approve: async () => true });
  const point = (/** @type {number} */ e, /** @type {number} */ n) => { const p = sheet.at(e, n); return { x: p[0] / sheet.WIDTH, y: p[1] / sheet.HEIGHT, easting: sheet.E + e, northing: sheet.N + n, out: null }; };
  const FIVE = [[0, 0], [200, 0], [200, 150], [0, 150], [120, 75]].map(([e, n]) => point(e, n)); const DAY = '1965-06-10';
  /** @type {string[]} */ const made = [];
  async function older(/** @type {string} */ name) {
    await D.ensure(['recipes', 'plan', 'bearbeta', 'raster']); const pics = await D.require('io/import').runFiles([await sheet.file()], { format: 'images' }, name + ' karta'); made.push(pics.id);
    const plan = await D.require('data/plan-new').createDetailed({ name, kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumLagakraft: DAY }); made.push(plan.id); return { pics, plan };
  }
  const objects = async (/** @type {string} */ id) => (await datasets.allRows(id)).length;

  test('commands-scans: a map sheet is placed with its points, and a point that does not agree stops it (P-2849)', async (assert) => {
    const { pics, plan } = await older('Kommandoplan A'); const n = (await datasets.list()).length;
    const wrong = FIVE.concat([point(60, 120)]).map((p, i) => (i === 2 ? Object.assign({}, p, { easting: p.easting + 8 }) : p)); const no = await run('create_placed_scan', { plan: plan.name, sheet: pics.name, points: wrong, scale: 1000, dpi: sheet.DPI });
    assert.ok(no.ok, no.error); assert.deepEqual([no.result.placed, no.result.doubtful_point, no.result.raster, (await datasets.list()).length], [false, 3, null, n], JSON.stringify(no.result)); assert.ok(no.result.uncertain.includes(t('commands.scan.doubt', { n: 3 })));
    const out = wrong.map((p, i) => (i === 2 ? Object.assign({}, p, { out: true }) : p)); const yes = await run('create_placed_scan', { plan: plan.id, sheet: pics.id, points: out, scale: 1000, dpi: sheet.DPI }); assert.ok(yes.ok, yes.error); made.push(yes.result.raster);
    const r = yes.result; assert.deepEqual([r.placed, r.crs, r.scale, r.points.length, r.points[2].out, Math.round(r.points[2].error), r.uncertain], [true, 'EPSG:3006', 1000, 6, true, 8, []], JSON.stringify(r)); assert.ok(r.mean_error < 0.01 && r.uncertainty > 0 && Math.abs(Math.abs(r.rotation) - 2) < 0.01, JSON.stringify(r));
    assert.equal((await datasets.get(r.raster)).kind, 'raster'); assert.equal((await datasets.ensureOpen(plan.id)).meta.plan.lagesbestamning.metod, 'skannad', 'the plan says how its boundaries got their places');
    // Points in another system, two points alone, and what cannot be done is told.
    const rt = FIVE.map((p, i) => { const e = [[0, 0], [200, 0], [200, 150], [0, 150], [120, 75]][i]; const q = D.require('data/geo').fromWgs84(...sheet.lonLat(e[0], e[1]), 3021); return Object.assign({}, p, { easting: q[0], northing: q[1] }); });
    const again = await run('create_placed_scan', { plan: plan.id, sheet: pics.id, points: rt, crs: 'EPSG:3021', scale: 1000 }); assert.ok(again.ok && again.result.placed && again.result.mean_error < 0.1, JSON.stringify(again.result || again.error)); made.push(again.result.raster); assert.ok(!(await datasets.list()).some((/** @type {any} */ d) => d.id === r.raster), 'the former map is in the trash');
    const two = await run('create_placed_scan', { plan: plan.id, sheet: pics.id, points: FIVE.slice(0, 2), transform: 'affine' }); assert.equal(two.error, t('planscan.err.few', { n: 3 })); const file = await run('create_placed_scan', { plan: plan.id, sheet: pics.id, file: 'finns inte.png', points: FIVE }); assert.ok(!file.ok && file.error.includes('stadsplan.png'), file.error);
    const none = await run('create_placed_scan', { plan: pics.id, sheet: pics.id, points: FIVE }); assert.equal(none.error, t('commands.err.plan', { name: pics.name })); return 'ok';
  }, 120000);

  test('commands-scans: the areas of a placed sheet are answered as proposals, and none is in the plan (P-2850)', async (assert) => {
    const { pics, plan } = await older('Kommandoplan B'); const early = await run('find_scan_areas', { plan: plan.id }); assert.equal(early.error, t('commands.scan.err.noplace', { n: 0 }));
    const placed = await run('create_placed_scan', { plan: plan.id, sheet: pics.id, points: FIVE, scale: 1000, dpi: sheet.DPI }); assert.ok(placed.ok, placed.error); made.push(placed.result.raster);
    const got = await run('find_scan_areas', { plan: plan.id, sheet: placed.result.raster }); assert.ok(got.ok, got.error); const { areas } = got.result; assert.deepEqual([got.result.by, got.result.count, areas.map((/** @type {any} */ a) => a.id), areas[0].kind, areas.every((/** @type {any} */ a) => a.state === 'waiting')], ['lines', 5, ['plan', 'a1', 'a2', 'a3', 'a4'], 'boundary', true], JSON.stringify(got.result));
    const near = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ d) => Math.abs(a - b) <= d; assert.ok(near(areas[2].area, 80 * 150, 150) && near(areas[2].extent[0], sheet.E + 120, 1.5) && near(areas[2].extent[3], sheet.N + 150, 1.5), JSON.stringify(areas[2]));
    assert.equal(await objects(plan.id), 0, 'the plan has nothing of them'); assert.equal((await D.require('data/plan-work').read(plan.id)).found[0].areas.length, 5, 'they wait beside the plan'); const few = await run('find_scan_areas', { plan: plan.id, limit: 2 }); assert.deepEqual([few.result.areas.length, few.result.truncated], [2, true]); return 'ok';
  }, 120000);

  test('commands-scans: provisions are read out of a text and a picture with what they may be today, and none is in the plan (P-2851)', async (assert) => {
    const { pics, plan } = await older('Kommandoplan C'); const text = 'Med B betecknat område får användas endast för bostadsändamål. Med punktprickning betecknad mark får icke bebyggas.';
    const doc = await datasets.create({ name: 'Kommandoplan C bestämmelser', kind: 'document', columns: [{ name: 'dokument', type: 'text' }, { name: 'sida', type: 'integer' }, { name: 'text', type: 'text' }], rows: [['b.txt', 1, text]] }); made.push(doc.id);
    const got = await run('read_provisions', { plan: plan.id, source: doc.name }); assert.ok(got.ok, got.error); const r = got.result; assert.deepEqual([r.day, r.found, r.provisions.map((/** @type {any} */ p) => [p.designation, p.state])], [DAY, 2, [['B', 'waiting'], [null, 'waiting']]], JSON.stringify(r));
    assert.deepEqual([r.provisions[0].sure, r.provisions[0].today[0].provision, r.provisions[0].today[0].designation, r.provisions[0].today[0].kind], ['sure', 'Bostäder', 'B', 'anvandning'], JSON.stringify(r.provisions[0]));
    const engine = await D.ensure(['ocr'], () => D.require('engines/ocr')); const words = 'Med B betecknat område får användas endast för bostadsändamål.'.split(' ').map((w, i) => ({ text: w, confidence: 90, box: [40 + i * 90, 60, 80, 20], line: '1-1-1' }));
    engine.setEngine(async () => ({ text: '', confidence: 90, words })); let seen; try { seen = await run('read_provisions', { plan: plan.id, source: pics.id }); } finally { engine.setEngine(null); }
    assert.ok(seen.ok, seen.error); assert.deepEqual([seen.result.source, seen.result.provisions[0].read_confidence, seen.result.provisions[0].today[0].provision], [pics.id, 90, 'Bostäder'], JSON.stringify(seen.result));
    assert.equal(await objects(plan.id), 0); assert.equal((await D.require('data/plan-work').read(plan.id)).provisions.length, 0, 'the person takes them'); const odd = await run('read_provisions', { plan: plan.id, source: doc.id, day: 'förr' }); assert.equal(odd.error, t('commands.scan.err.day')); return 'ok';
  }, 120000);

  test('commands-scans: cleaned up', async () => { for (const id of made) if (await datasets.get(id)) await datasets.remove(id); return 'ok'; });
})();

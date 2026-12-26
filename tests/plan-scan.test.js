// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An older plan's map sheet put in its place with control points (P-1055, data/plan-scan): a known transformation found again, a
 * wrong point pointed out, what cannot be solved refused with the reason, the stated scale, points in RT 90, and the sheet as a
 * raster under the plan with the points and the error in the plan's notes. The person's way through it is in plan-digitise.test.js.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const sheet = D.require('tests/fixtures/plan-sheet');
  const { t } = D.require('ui/i18n');
  const created = [];
  const load = () => D.ensure(['recipes', 'bearbeta', 'raster'], () => D.require('data/plan-scan'));
  const near = (a, b, d) => Math.abs(a - b) <= d;
  const FOUR = [[0, 0], [200, 0], [200, 150], [0, 150]];
  const FIVE = FOUR.concat([[120, 75]]);

  test('plan sheet: a known transformation is found again by both ways, with its scale and turn', async (assert) => {
    const scan = await load();
    const f = scan.fit(sheet.pairs(FIVE));
    assert.ok(f.ok && f.used === 5, JSON.stringify(f));
    for (const [e, n] of [[30, 30], [180, 10], [-40, 200]]) { const p = scan.forward(f.m, ...sheet.at(e, n)); assert.ok(near(p[0], sheet.E + e, 0.001) && near(p[1], sheet.N + n, 0.001), JSON.stringify(p)); }
    assert.ok(f.sigma < 0.001 && f.most < 0.001 && f.suspect === -1, 'no error in exact points');
    assert.ok(near(f.pixel, sheet.PIXEL, 1e-6) && near(Math.abs(f.rotation), 2, 1e-6), JSON.stringify([f.pixel, f.rotation]));
    const back = scan.backward(f.m)(sheet.E + 30, sheet.N + 50); const want = sheet.at(30, 50);
    assert.ok(near(back[0], want[0], 1e-3) && near(back[1], want[1], 1e-3), 'and back to the sheet');
    // Paper that has shrunk one per cent across: the scale and turn alone leave an error, a scale each way none.
    const shrunk = sheet.pairs(FIVE).map((p) => Object.assign({}, p, { u: p.u * 0.99 }));
    const one = scan.fit(shrunk); const two = scan.fit(shrunk, 'affine');
    assert.ok(one.sigma > 0.2, 'an error in one scale: ' + one.sigma);
    assert.ok(two.sigma < 0.001 && near(two.scales[0] / two.scales[1], 1 / 0.99, 1e-4), JSON.stringify([two.sigma, two.scales]));
    return 'ok';
  });

  test('plan sheet G671: two points place the sheet without an error to tell, and say how many are needed', async (assert) => {
    const scan = await load(); const f = scan.fit(sheet.pairs(FIVE.slice(0, 2))); assert.deepEqual([f.ok, f.sigma, f.least], [true, null, 2]);
    assert.equal(scan.fit(sheet.pairs(FIVE.slice(0, 3)), 'affine').least, 3); return 'ok';
  });

  test('plan sheet: a wrong point is pointed out, and left out it tells how far off it is', async (assert) => {
    const scan = await load();
    const pairs = sheet.pairs(FIVE); pairs[2].e += 6;
    const bad = scan.fit(pairs);
    assert.equal(bad.suspect, 2, JSON.stringify(bad.off));
    assert.ok(bad.sigma > 1 && bad.off.every((x) => x > 0), 'the others are bent with it');
    pairs[2].out = true;
    const good = scan.fit(pairs);
    assert.ok(good.sigma < 0.001 && good.used === 4 && near(good.off[2], 6, 0.001), JSON.stringify(good.off));
    return 'ok';
  });

  test('plan sheet: what the points do not determine is refused with the reason', async (assert) => {
    const scan = await load();
    const why = (list, kind) => { const f = scan.fit(list, kind); return f.ok ? 'ok' : `${f.reason} ${f.least}`; };
    const line = sheet.pairs([[0, 0], [100, 75], [200, 150]]);
    assert.deepEqual([why([]), why(sheet.pairs([[0, 0]])), why(sheet.pairs(FOUR).slice(0, 2), 'affine'), why(line, 'affine'), why(line), why(sheet.pairs([[5, 5], [5, 5]]))], ['few 2', 'few 2', 'few 3', 'same 3', 'ok', 'same 2']);
    // East and north in each other's place turn the map over.
    assert.equal(why(sheet.pairs(FOUR).map((p) => Object.assign({}, p, { e: p.n, n: p.e })), 'affine'), 'mirrored 3');
    const two = scan.fit(sheet.pairs(FOUR).slice(0, 2));
    assert.ok(two.ok && two.sigma === null && scan.uncertainty(two, 1000) === null, 'two points give a place but no error');
    return 'ok';
  });

  test('plan sheet: the stated scale, a line on the ground, the app\'s own uncertainty and a cross in RT 90', async (assert) => {
    const scan = await load();
    const f = scan.fit(sheet.pairs(FIVE));
    const same = scan.scaleOf(f, sheet.DPI, 1000); const other = scan.scaleOf(f, sheet.DPI, 2000);
    assert.ok(near(same.scale, 1000, 0.01) && !same.wrong, JSON.stringify(same));
    assert.ok(other.wrong && near(other.off, -0.5, 1e-4), JSON.stringify(other));
    assert.equal(scan.scaleOf(f, null, 1000), null, 'no scale without the resolution');
    assert.deepEqual([scan.lineWidth(1000), scan.lineWidth(0)], [1, null]);
    assert.equal(scan.uncertainty(f, 1000), 0.6, 'half a line and half a pixel, up to the decimetre');
    const rt = D.require('data/geo').fromWgs84(...sheet.lonLat(100, 75), 3021); const back = scan.convert(rt[0], rt[1], 3021, 3006);
    assert.ok(near(back[0], sheet.E + 100, 0.01) && near(back[1], sheet.N + 75, 0.01), JSON.stringify([rt, back]));
    return 'ok';
  });

  test('plan sheet P-1188: a municipality\'s own system is typed as it is written down, kept, and carries a point to the plan\'s grid', async (assert) => {
    const scan = await load(); const grids = D.require('data/local-grids'); const geo = D.require('data/geo');
    assert.ok(near(grids.degreesOf('15 48 22,624306'), 15.80628453, 1e-8) && near(grids.degreesOf('15\u00b0 48\u2032 22.624306\u2033'), 15.80628453, 1e-8) && near(grids.degreesOf('15,80628453'), 15.80628453, 1e-9), 'the meridian both ways');
    assert.ok([grids.degreesOf('15 75 0'), grids.degreesOf(''), grids.degreesOf('1 2 3 4')].every(Number.isNaN));
    // The numbers of RT 90 2,5 gon V, which the app has itself: the same answer both ways.
    const typed = { name: ' Provstadens  system ', lon0: '15,806284529', k0: '1,00000561024', falseN: '\u2212667,711', falseE: '1 500 064,274' }; const got = grids.from(typed);
    assert.deepEqual([got.wrong, got.grid.name, got.grid.falseN, got.grid.falseE], [[], 'Provstadens system', -667.711, 1500064.274]);
    const p = geo.fromWgs84(...sheet.lonLat(100, 75), 3021); const at = scan.convert(p[0], p[1], got.grid, 3006); assert.ok(near(at[0], sheet.E + 100, 0.01) && near(at[1], sheet.N + 75, 0.01), JSON.stringify(at));
    assert.deepEqual(grids.from({ name: '', lon0: '2,3', k0: '1000', falseN: 'x', falseE: '' }).wrong, ['name', 'lon0', 'k0', 'falseN', 'falseE']);
    const kept = await grids.keep(got.grid); await grids.keep(Object.assign({}, got.grid, { falseE: 1 })); const now = (await grids.list()).filter((g) => g.name === 'Provstadens system'); assert.deepEqual(now.map((g) => g.falseE), [1], 'one of a name');
    await grids.drop(now[0].id); assert.ok(!(await grids.list()).some((g) => g.name === 'Provstadens system' || g.id === kept.id));
    return 'ok';
  });

  test('plan sheet P-1222: a large sheet is read, searched and placed in turns, and the page is not held', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const scan = await load(); const trace = D.require('data/plan-trace'); const turns = D.require('platform/turns'); const made = [];
    // The longest the page has to wait for its turn while something runs.
    const watch = async (fn) => { let on = true; let most = 0; const loop = (async () => { let was = performance.now(); while (on) { await turns.next(); const now = performance.now(); most = Math.max(most, now - was); was = now; } })(); const t0 = performance.now(); const got = await fn(); on = false; await loop; return { got, ms: Math.round(performance.now() - t0), most: Math.round(most) }; };
    try {
      const big = document.createElement('canvas'); big.width = 6240; big.height = 4800; const g = /** @type {any} */ (big.getContext('2d')); g.drawImage(sheet.canvas(), 0, 0, 6240, 4800);
      const blob = await new Promise((r) => big.toBlob(r, 'image/jpeg', 0.92)); big.width = 0;
      const pics = await D.require('io/import').runFiles([new File([/** @type {any} */ (blob)], 'stor.jpg', { type: 'image/jpeg' })], { format: 'images', originals: true }, 'Stor karta'); made.push(pics.id);
      // Taken in without its original there is only the preview, and that is told.
      const less = await D.require('io/import').runFiles([new File([/** @type {any} */ (blob)], 'liten.jpg', { type: 'image/jpeg' })], { format: 'images' }, 'Utan original'); made.push(less.id); const preview = await scan.sheet({ dataset: less.id, kind: 'image', file: 'liten.jpg' }); assert.deepEqual([preview.canvas.width, preview.small], [1600, true]);
      // What reads such a sheet tells it too: the search for areas and the reading of the provisions (P-1802).
      const small = { dataset: less.id, kind: 'image', file: 'liten.jpg' }; assert.equal((await scan.read(small)).small, true);
      const plan = await D.require('data/plan-new').createDetailed({ name: 'Plan med liten karta', kommunkod: '1880', kind: 'older', datumLagakraft: '1965-06-10' }); made.push(plan.id);
      assert.equal((await D.require('data/plan-proposals').find(plan.id, Object.assign({}, small, { pixel: 0.1625 }))).small, 1600); assert.equal((await D.require('data/plan-work').read(plan.id)).found[0].small, 1600, 'kept with what was found');
      const taken = async (from, file) => (await D.require('data/plan-reading').take(plan.id, { id: from, kind: 'image' }, { file, day: '1965-06-10', read: async () => ({ confidence: 0, words: [] }) })).small; assert.deepEqual([await taken(less.id, 'liten.jpg'), await taken(pics.id, 'stor.jpg')], [1600, undefined]);
      const file = (await D.require('data/underlays').filesOf(await datasets.get(pics.id), 'image'))[0].name; const item = { dataset: pics.id, kind: 'image', file };
      const read = await watch(() => scan.read(item)); const { width, height } = read.got; assert.deepEqual([width, height, read.got.rgba.length], [5000, 3846, 4 * 5000 * 3846]); assert.equal(read.got.small, false);
      const colour = (e, n) => { const p = sheet.at(e, n); const i = 4 * (Math.round(p[1] * height / sheet.HEIGHT) * width + Math.round(p[0] * width / sheet.WIDTH)); return Array.from(read.got.rgba.slice(i, i + 4)); };
      const patch = colour(45, 40); const flats = colour(90, 30); assert.ok(patch[0] > 180 && patch[1] < 60 && flats[1] > 160 && flats[2] < 140 && flats[3] === 255, JSON.stringify([patch, flats]));
      const found = await watch(() => trace.run({ rgba: read.got.rgba, width, height, mm: 19, lines: 'all' })); assert.ok(found.got.boundary && found.got.areas.length >= 4, 'areas: ' + found.got.areas.length);
      const { canvas } = await scan.sheet(item); const k = width / sheet.WIDTH; const f = scan.fit(sheet.pairs(FIVE).map((p) => Object.assign({}, p, { u: p.u * k, v: p.v * k })));
      const placed = await watch(() => scan.place(canvas, f, 3006)); assert.ok(placed.got.blob.size > 1000);
      let stopped = ''; const stop = new AbortController(); stop.abort(); try { await scan.read(item, stop.signal); } catch (err) { stopped = err.name; } assert.equal(stopped, 'AbortError');
      // 50 ms is the aim; a busy test machine may add its own waits, so what is refused is a sheet read in one go.
      for (const [name, x] of /** @type {any[]} */ (Object.entries({ read, found, placed }))) assert.ok(x.most < (/[?&]canvas=software/.test(location.search) ? 2000 : 400), `${name} held the page ${x.most} ms`);
      return `19 Mpx: ${Object.entries({ read, found, placed }).map(([n, x]) => `${n} ${x.ms} ms, longest hold ${x.most} ms`).join('; ')}`;
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 120000);

  test('plan sheet: placed it is a raster with every spot where it belongs, and the plan keeps the points, the error and how it was done', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const scan = await load(); const consent = D.require('platform/consent'); const asked = [];
    consent.setAsker(async (p) => { asked.push(p); return { allow: false, remember: false }; });
    try {
      const pics = await D.require('io/import').runFiles([await sheet.file()], { format: 'images' }, 'Stadsplanekartan'); created.push(pics.id);
      const plan = await D.require('data/plan-new').createDetailed({ name: 'Provet', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumLagakraft: '1965-06-10' }); created.push(plan.id);
      const found = scan.candidates(await datasets.list()).find((c) => c.id === pics.id);
      assert.ok(found && found.kind === 'image', JSON.stringify(found));
      const file = (await D.require('data/underlays').filesOf(await datasets.get(pics.id), 'image'))[0];
      const item = { dataset: pics.id, kind: 'image', file: file.name }; const got = await scan.sheet(item);
      assert.deepEqual([got.canvas.width, got.canvas.height, got.dpi], [sheet.WIDTH, sheet.HEIGHT, null]);
      const pairs = sheet.pairs(FIVE); const f = scan.fit(pairs);
      const made = await scan.place(got.canvas, f, 3006); const bmp = await createImageBitmap(made.blob);
      const c = document.createElement('canvas'); c.width = made.width; c.height = made.height; const g = /** @type {any} */ (c.getContext('2d')); g.drawImage(bmp, 0, 0);
      const [[n, w], [s, e]] = made.bounds; const y = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
      const colour = (em, nm) => { const [lon, lat] = sheet.lonLat(em, nm); return Array.from(g.getImageData(Math.floor(((lon - w) / (e - w)) * made.width), Math.floor(((y(n) - y(lat)) / (y(n) - y(s))) * made.height), 1, 1).data); };
      const red = (p) => p[0] > 150 && p[1] < 90 && p[2] < 90;
      for (const at of [[31, 31], [59, 31], [59, 49], [31, 49]]) assert.ok(red(colour(at[0], at[1])), 'the patch has its corner at ' + at + ': ' + colour(at[0], at[1]));
      for (const at of [[28, 40], [62, 40], [45, 28], [45, 52]]) assert.ok(!red(colour(at[0], at[1])), 'and ends there, at ' + at + ': ' + colour(at[0], at[1]));

      const kept = await scan.keep(plan.id, Object.assign({}, item, { pairs, transform: 'helmert', scale: 1000, dpi: sheet.DPI }), got.canvas, f, 3006); created.push(kept.raster.id);
      const open = (await datasets.ensureOpen(plan.id)).meta; const notes = open.planWork.scans[0];
      assert.deepEqual([notes.dataset, notes.file, notes.crs, notes.transform, notes.scale, notes.used, notes.pairs.length, notes.raster], [pics.id, file.name, 3006, 'helmert', 1000, 5, 5, kept.raster.id]);
      const said = open.plan.lagesbestamning;
      assert.deepEqual([said.metod, String(said.kartskala), String(said.osakerhet), said.transformation[0].typAvSamband], ['skannad', '1000', '0.6', 'tillfälligt'], JSON.stringify(said));
      assert.equal((await datasets.get(kept.raster.id)).kind, 'raster');
      // Placed again: one raster, the one from before in the trash; a method the person chose stays.
      await D.require('data/plan-edit').setFacts(plan.id, { lagesbestamning: { metod: 'cad', dag: '2026-11-01' } });
      const next = await scan.keep(plan.id, Object.assign({}, item, { pairs, transform: 'affine', scale: 1000 }), got.canvas, scan.fit(pairs, 'affine'), 3006); created.push(next.raster.id);
      assert.deepEqual([next.was, next.facts], [kept.raster.id, false]);
      const after = (await datasets.ensureOpen(plan.id)).meta;
      assert.deepEqual([after.planWork.scans.length, after.planWork.scans[0].transform, after.plan.lagesbestamning.metod], [1, 'affine', 'cad']);
      let refused = ''; try { await scan.keep(plan.id, Object.assign({}, item, { pairs: [] }), got.canvas, scan.fit([]), 3006); } catch (err) { refused = String(err.message); }
      assert.equal(refused, t('planscan.err.few', { n: 2 }));
      assert.deepEqual(asked, [], 'nothing fetched');
    } finally { consent.setAsker(null); }
    return 'ok';
  }, 90000);

  test('plan sheet: a page further in a PDF is placed as a picture is, by its own resolution and with its page kept (P-1189)', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const scan = await load(); const mm = (/** @type {number} */ px) => (px / sheet.DPI) * 25.4; const size = [mm(sheet.WIDTH), mm(sheet.HEIGHT)];
    const JsPdf = await D.ensure(['export'], () => D.require('viz/export').ensurePdfLibs()); const doc = new JsPdf({ unit: 'mm', format: size, orientation: 'landscape' }); doc.text('Beslut', 20, 20); doc.addPage(size, 'landscape'); doc.addImage(sheet.canvas(), 'PNG', 0, 0, size[0], size[1]);
    const docs = await D.require('io/import').runFiles([new File([doc.output('arraybuffer')], 'akt.pdf', { type: 'application/pdf' })], { format: 'documents' }, 'Akten'); created.push(docs.id);
    const plan = await D.require('data/plan-new').createDetailed({ name: 'Ur akten', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumLagakraft: '1965-06-10' }); created.push(plan.id);
    const found = scan.candidates(await datasets.list()).find((/** @type {any} */ c) => c.id === docs.id); assert.ok(found && found.kind === 'pdf', JSON.stringify(found));
    const item = { dataset: docs.id, kind: 'pdf', file: 'akt.pdf', page: 2 }; const got = await scan.sheet(item); const k = got.canvas.width / sheet.WIDTH;
    assert.ok(near(Number(got.dpi), sheet.DPI * k, 1) && near(got.canvas.height / sheet.HEIGHT, k, 0.01) && k > 1, JSON.stringify([got.dpi, got.canvas.width, got.canvas.height]));
    const pairs = sheet.pairs(FIVE).map((/** @type {any} */ p) => Object.assign({}, p, { u: p.u * k, v: p.v * k })); const f = scan.fit(pairs); const scale = scan.scaleOf(f, got.dpi, 1000); assert.ok(near(scale.scale, 1000, 5), JSON.stringify(scale));
    const p = sheet.at(45, 40); const c = /** @type {any} */ (got.canvas.getContext('2d')).getImageData(Math.round(p[0] * k), Math.round(p[1] * k), 1, 1).data; assert.ok(c[0] > 150 && c[1] < 90, 'the red patch: ' + c);
    const kept = await scan.keep(plan.id, Object.assign({}, item, { pairs, transform: 'helmert', scale: 1000, dpi: got.dpi }), got.canvas, f, 3006); created.push(kept.raster.id);
    const notes = (await datasets.ensureOpen(plan.id)).meta.planWork.scans[0]; assert.deepEqual([notes.kind, notes.file, notes.page, notes.used], ['pdf', 'akt.pdf', 2, 5]); assert.ok(near(Number(kept.uncertainty), 0.5, 0.2), String(kept.uncertainty));
    return `${got.canvas.width} × ${got.canvas.height}, ${Math.round(Number(got.dpi))} dpi`;
  }, 90000);

  test('plan sheet: the resolution and the scale stand in their fields with the language\'s decimal sign', async (assert) => {
    await load(); const { inField } = D.require('ui/bearbeta/plan-scan'); const i18n = D.require('ui/i18n'); const before = i18n.language(); await i18n.loadLanguage('de'); await i18n.loadLanguage('en');
    try { assert.deepEqual(['sv', 'de', 'en'].map((l) => { i18n.setLanguage(l, { persist: false }); return inField(299.7234) + ' ' + inField(1000); }), ['299,72 1000', '299,72 1000', '299.72 1000']); } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('plan sheet: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();

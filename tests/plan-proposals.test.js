// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The areas found in a plan map as proposals (P-1057): a person's way through them in an older plan's inspector (tests/person) with the
 * made-up town plan of tests/fixtures/plan-sheet, whose sheet already has its place. Nothing is in the plan before it is approved; the
 * boundary, a use and a property area are, each as one step that can be undone; one is left out and taken back; and the file for
 * delivery says that a machine found the outline, until it is redrawn by hand. Then a page of a PDF that a program has drawn, whose
 * own lines and texts are used. How well areas are found is tried in plan-trace.test.js.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { journey, waitFor } = D.require('tests/person');
  const sheet = D.require('tests/fixtures/plan-sheet');
  const { t } = D.require('ui/i18n');
  const datasets = D.require('data/datasets');
  const near = (a, b, d) => Math.abs(a - b) <= d;
  const rowsOf = async (id) => { const cols = (await datasets.columns(id)).map((c) => c.name); return (await datasets.allRows(id)).map((r) => /** @type {any} */ (Object.fromEntries(cols.map((c, i) => [c, r[i]])))); };
  /** An area's outer corners in metres from the made-up area's corner. */
  const metres = (g) => { const geo = D.require('data/geo'); return geo.parseGeometry(g).coordinates[0].map((c) => { const p = geo.fromWgs84(c[0], c[1], 3006); return [p[0] - sheet.E, p[1] - sheet.N]; }); };
  const boxOf = (g) => { const m = metres(g); return [Math.min(...m.map((c) => c[0])), Math.min(...m.map((c) => c[1])), Math.max(...m.map((c) => c[0])), Math.max(...m.map((c) => c[1]))]; };
  const isBox = (assert, got, want, slack, what) => assert.ok(got.every((v, i) => near(v, want[i], slack)), `${what}: ${JSON.stringify(got.map((v) => Math.round(v * 100) / 100))}`);

  const made = {}; const { part, end } = journey('the areas of a plan map found', test);
  const notes = async () => (await datasets.ensureOpen(made.plan)).meta.planWork;
  const count = (p) => p.see('[data-planfind-count]').textContent;
  const counted = (left, ok, out) => t('planfind.count', { left, ok, out });
  const said = (p, want) => waitFor(() => p.see('[data-planfind-count]') && count(p) === want, 15000, want);

  part('nothing is asked of a sheet without a place, and the areas found are proposals beside the plan', async (assert, p, at) => {
    await D.ensure(['recipes', 'bearbeta', 'raster', 'plan']); const scan = D.require('data/plan-scan'); const work = D.require('data/plan-work');
    const pics = await D.require('io/import').runFiles([await sheet.file()], { format: 'images' }, 'Stadsplanekartan'); at.made.push(pics.id);
    const plan = await D.require('data/plan-new').createDetailed({ name: 'Stadsplan för kvarteret Provet', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumLagakraft: '1965-06-10' }); at.made.push(plan.id); made.plan = plan.id;
    await p.shell.reloadDatasets(); await p.open(plan.id); await p.map();
    const step = async () => { await waitFor(() => p.see('[data-plandig-step="find"]'), 15000, 'the step'); if (p.see('[data-plandig-step="find"] .dm-list-item').getAttribute('aria-expanded') !== 'true') await p.press(() => p.see('[data-plandig-step="find"] .dm-list-item'), 'the step'); };
    await step(); await p.until('[data-planfind-note="nosheet"]', 'the sheet asked for first'); assert.ok(!p.see('[data-planfind-run]'));
    const file = (await D.require('data/underlays').filesOf(await datasets.get(pics.id), 'image'))[0].name; const item = { dataset: pics.id, kind: 'image', file }; const got = await scan.sheet(item); const pairs = sheet.pairs([[0, 0], [200, 0], [200, 150], [0, 150], [120, 75]]);
    const kept = await scan.keep(plan.id, Object.assign({}, item, { pairs, transform: 'helmert', scale: 1000, dpi: sheet.DPI }), got.canvas, scan.fit(pairs), 3006); at.made.push(kept.raster.id);
    const cat = D.require('data/plan-catalog'); const homes = (await cat.search('Bostäder', { typ: 'anvandning', current: true, limit: 50 })).find((e) => e.formulering === 'Bostäder'); const no = (await cat.search('', { typ: 'egenskap', current: true, limit: 2000 })).find((e) => !/\[/.test(e.formulering) && !cat.isOlder(e));
    await work.write(plan.id, { provisions: [{ id: 'b', kind: 'anvandning', mark: 'B', original: 'Med B betecknat område', choice: 'current', entry: homes.uuid }, { id: 'e', kind: 'egenskap', mark: '', original: 'Med prickar betecknad mark', choice: 'current', entry: no.uuid }] });
    await p.shell.reloadDatasets(); await p.mode('hantera'); await p.open(plan.id); await p.map(); await step();
    await p.press('[data-planfind-run]'); await waitFor(() => p.see('[data-planfind-count]'), 60000, 'the areas');
    const found = (await notes()).found[0]; const size = (a) => Math.round(a.area * sheet.PIXEL * sheet.PIXEL);
    assert.deepEqual(found.areas.map((a) => a.id), ['plan', 'a1', 'a2', 'a3', 'a4'], JSON.stringify(found.areas.map((a) => [a.id, size(a), a.colour, a.seen])));
    assert.ok(near(size(found.areas[0]), 206 * 156, 250) && near(size(found.areas[1]), 120 * 150 - 600, 200) && near(size(found.areas[2]), 80 * 150, 150), JSON.stringify(found.areas.map(size)));
    assert.equal(count(p), counted(5, 0, 0)); assert.equal((await rowsOf(plan.id)).length, 0, 'the plan has nothing of them');
    assert.equal(p.see('[data-planfind-one]').getAttribute('data-planfind-one'), 'plan', 'the plan\'s outline first'); assert.equal(p.see('[data-planfind-as]').value, 'planomrade');
    assert.deepEqual(p.asked, [], 'nothing fetched');
    // Found in the reduced copy, that is said (P-1802).
    assert.ok(!p.see('[data-planfind-small]')); await work.write(plan.id, { found: [Object.assign({}, found, { small: 1600 })] }); await p.shell.reloadDatasets(); await p.mode('hantera'); await p.open(plan.id); await p.map(); await step();
    await p.until('[data-planfind-small]', 'the reduced copy told'); assert.equal(p.see('[data-planfind-small]').textContent, t('planscan.small.read', { n: D.require('ui/i18n').formatNumber(1600) })); await work.write(plan.id, { found: [found] }); await p.shell.reloadDatasets();
  }, 120000);

  part('the designations of a scanned map read into the areas, each area proposed the provision that it names', async (assert, p) => {
    const engine = await D.ensure(['ocr'], () => D.require('engines/ocr')); let asked = 0;
    // The engine's part is made up: it says that the letters nearest the upper left are the block's designation, where they are in the picture it got.
    engine.setEngine(async (image, how) => { asked++; const bmp = await createImageBitmap(image); const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const g = c.getContext('2d'); g.drawImage(bmp, 0, 0); assert.ok(how.sparse && how.words, 'words here and there'); return { text: '', confidence: 80, words: asked === 1 ? WORDS(c.width, c.height) : [] }; });
    const lettersAt = D.require('data/scan-lines').kernel(); const c = sheet.canvas(); const px = c.getContext('2d').getImageData(0, 0, c.width, c.height); const l = lettersAt.letters({ rgba: px.data, width: c.width, height: c.height }); assert.ok(l, 'the sheet has letters');
    const WORDS = (w, h) => { const [kx, ky] = [w / l.width, h / l.height]; const box = (e, n, wide, high) => { const q = sheet.at(e, n); return [(q[0] - l.x) * kx, (q[1] - l.y - high) * ky, wide * kx, high * ky]; }; return [{ text: 'B', confidence: 88, box: box(75, 90, 26, 30), line: '1-1-1' }, { text: 'Il', confidence: 61, box: box(83, 90, 20, 30), line: '1-1-1' }, { text: 'STORGATAN', confidence: 95, box: box(135, 75, 160, 20), line: '2-1-1' }, { text: '14', confidence: 90, box: box(100, 20, 20, 16), line: '3-1-1' }]; };
    const now = () => p.see('[data-planfind-one]').getAttribute('data-planfind-one'); await p.press('[data-planfind-next]'); await waitFor(() => now() === 'a1', 5000, 'the block'); assert.ok(p.see('[data-planfind-approve]').hasAttribute('disabled'), 'not before it is said what the area is');
    try { await p.press('[data-planfind-marks]'); await waitFor(async () => (await notes()).found[0].areas.some((a) => a.texts.length), 30000, 'the designation'); } finally { engine.setEngine(null); }
    const areas = (await notes()).found[0].areas; assert.deepEqual([asked, areas.map((a) => a.texts.join())], [4, ['', 'B II', '', '', '']], 'the sheet, and each area without one by itself (G625)'); assert.equal((await rowsOf(made.plan)).length, 0, 'the plan has nothing of it');
    await waitFor(() => p.see('[data-planfind-one]') && now() === 'a1' && p.see('[data-planfind-as]').value === 'b', 10000, 'the use that the area names'); assert.ok(p.see('[data-planfind-one]').textContent.includes('B II'), 'says why');
    // The areas found again keep what was read, without a new reading (P-1496).
    const was = (await notes()).found[0]; assert.deepEqual(was.marks.map((m) => m.text), ['B II'], JSON.stringify(was.marks));
    await p.press('[data-planfind-run]'); await waitFor(async () => (await notes()).found[0] !== was && p.see('[data-planfind-run]'), 60000, 'found again');
    const again = (await notes()).found[0]; assert.deepEqual([asked, again.areas.map((a) => a.texts.join()), again.marks.length], [4, ['', 'B II', '', '', ''], 1]);
    if (now() !== 'plan') await p.press('[data-planfind-prev]'); await waitFor(() => now() === 'plan', 5000, 'the outline again');
  }, 90000);

  test('plan proposals P-1441: a text is a designation or none, stands in the smallest area, and names the provision with the longest one', (assert) => {
    const { designation, placed, named } = D.require('data/plan-proposals');
    assert.deepEqual(['B', 'B Il', 'BII', 'e1', 'll', 'Bs.', 'STORGATAN', '14', '11', 'Kv Provet', '', 'x'].map(designation), ['B', 'B II', 'BII', 'e1', 'II', 'Bs', '', '', '', '', '', '']);
    const ring = (a, b, c, d) => [[a, b], [c, b], [c, d], [a, d]]; const areas = [{ id: 'plan', area: 10000, rings: [ring(0, 0, 100, 100)] }, { id: 'a1', area: 9000, rings: [ring(0, 0, 100, 100), ring(60, 60, 80, 80)] }, { id: 'a2', area: 400, rings: [ring(10, 10, 30, 30)] }, { id: 'h', area: 100, part: true, rings: [ring(10, 10, 20, 20)] }];
    assert.deepEqual(Array.from(placed(areas, [{ at: [15, 15], text: 'A' }, { at: [50, 50], text: 'B' }, { at: [50, 55], text: 'II' }, { at: [50, 58], text: 'B' }, { at: [70, 70], text: 'G' }, { at: [200, 5], text: 'H' }, { at: [40, 40], text: 'Storgatan' }])), [['a2', ['A']], ['a1', ['B', 'II']]]);
    const list = [{ id: 'b', mark: 'B' }, { id: 'b2', mark: 'BII' }, { id: 'g', mark: 'G' }, { id: 'n', mark: '' }]; const id = (texts, all = list) => (named({ texts }, all) || { id: '' }).id;
    assert.deepEqual([id(['B II']), id(['B']), id(['B', 'G']), id(['Storgatan']), id([]), id(['B', 'II'], [{ id: 'x', mark: 'B II' }, { id: 'b', mark: 'B' }])], ['b2', 'b', '', '', '', 'x']);
    return 'ok';
  });

  part('the boundary and a use approved, chosen on the map, and undone', async (assert, p) => {
    await p.drawnAgain(() => p.press('[data-planfind-approve]'), 'the boundary'); await said(p, counted(4, 1, 0));
    // The change is saved a while after it was drawn: the map stays, and a click begun on it is not lost.
    const onScreen = (await p.map()).handle; await datasets.flushSaves(); await new Promise((r) => setTimeout(r, 400)); assert.ok((await p.map()).handle === onScreen, 'the map stays when the change is saved');
    const boundary = (await rowsOf(made.plan)).find((r) => r.objekttyp === 'planomrade'); isBox(assert, boxOf(boundary.geometri), [-3, -3, 203, 153], 0.6, 'the boundary');
    // The change is saved a moment later and the plan drawn again then, so the click waits for the map that stays (0.8.7 keeps the first).
    await datasets.flushSaves(); await new Promise((r) => setTimeout(r, 400)); await p.map();
    // One of its own is chosen on the map: the block of flats, and the street is not.
    await p.press('[data-planfind-point]'); assert.ok(p.see('[data-planfind-hint]'), 'says what to do'); assert.ok(p.see('[data-plan-digitise-fold]').details.open && p.see('[data-planfind-one]'), 'the section stays open (G628)'); await p.clickMap(sheet.lonLat(90, 120));
    await waitFor(() => p.see('[data-planfind-one]').getAttribute('data-planfind-one') === 'a1', 5000, 'the area pointed out');
    // Saved before the approval is over, as on a slow computer: the plan is drawn once, from the save.
    const proposals = D.require('data/plan-proposals'); const approve = proposals.approve;
    proposals.approve = async (...a) => { const got = await approve(...a); await datasets.flushSaves(); await new Promise((r) => setTimeout(r, 1500)); return got; };
    try { await p.choose('[data-planfind-as]', 'b', 'the use'); await p.drawnAgain(() => p.press('[data-planfind-approve]'), 'the use'); const once = (await p.map()).handle; await said(p, counted(3, 2, 0)); await new Promise((r) => setTimeout(r, 600)); assert.ok((await p.map()).handle === once, 'drawn once when the save comes first'); } finally { proposals.approve = approve; }
    const use = (await rowsOf(made.plan)).find((r) => r.objekttyp === 'anvandning'); isBox(assert, boxOf(use.geometri), [0, 0, 120, 150], 0.6, 'the use');
    assert.deepEqual([use.formulering, JSON.parse(use.egenskaper).ursprungligBestammelseformulering, D.require('data/geo').parseGeometry(use.geometri).coordinates.length], ['Bostäder', 'Med B betecknat område', 2], 'with the patch as a hole');
    // Undone, the proposal is there again.
    await D.require('data/plan-edit').undo(made.plan); assert.equal((await rowsOf(made.plan)).length, 1);
    await D.require('data/plan-edit').redo(made.plan); assert.equal((await rowsOf(made.plan)).length, 2);
  }, 90000);

  part('one left out and taken back, and what lies outside the boundary cut off', async (assert, p) => {
    if (p.see('[data-planfind-point] button[aria-pressed="true"]')) await p.press('[data-planfind-point]');
    const now = () => p.see('[data-planfind-one]').getAttribute('data-planfind-one'); const first = now();
    await p.press('[data-planfind-leave]'); await said(p, counted(2, 2, 1)); assert.ok(now() !== first, 'on to the next');
    const out = p.see('[data-planfind-showout]'); out.checked = true; out.dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => now() === first, 5000, 'the one left out');
    await p.press('[data-planfind-back]'); await said(p, counted(3, 2, 0)); const off = p.see('[data-planfind-showout]'); if (off) { off.checked = false; off.dispatchEvent(new Event('change', { bubbles: true })); }
    // The boundary moved to the middle of the street: the street is taken in as far as there.
    const planEdit = D.require('data/plan-edit'); const proposals = D.require('data/plan-proposals'); const row = (await rowsOf(made.plan)).find((r) => r.objekttyp === 'planomrade');
    await planEdit.setGeometry(made.plan, row.objektid, { type: 'Polygon', coordinates: [sheet.ring(0, 0, 160, 150).map(([e, n]) => sheet.lonLat(e, n))] });
    const cat = D.require('data/plan-catalog'); const work = D.require('data/plan-work'); const old = (await notes()).provisions.find((x) => x.id === 'e'); const spec = work.specOf(old, await cat.get(old.entry)); const f = (await notes()).found[0];
    const got = await proposals.approve(made.plan, f, ['a2'], spec); assert.deepEqual([got.ids.length, got.cut], [1, 1], JSON.stringify(got));
    const prop = (await rowsOf(made.plan)).find((r) => r.objektid === got.ids[0]); assert.equal(prop.objekttyp, 'egenskap'); isBox(assert, boxOf(prop.geometri), [120, 0, 160, 150], 0.6, 'the street'); assert.ok(near(boxOf(prop.geometri)[2], 160, 0.001), 'to the boundary itself');
    const error = async (fn) => { try { await fn(); return ''; } catch (err) { return err.message; } };
    assert.equal(await error(() => proposals.approve(made.plan, f, ['a2', 'a4'], { kind: 'planomrade' })), t('planfind.err.apart')); assert.equal(await error(() => proposals.approve(made.plan, f, ['zz'], spec)), t('planfind.err.none'));
    // A hatched part lies over the areas: made one with them it is theirs already, and it stays a proposal (P-1348).
    const kept = (await notes()).found[0]; const patch = kept.areas.find((a) => a.id === 'a4'); await work.write(made.plan, { found: [Object.assign({}, kept, { areas: kept.areas.concat([Object.assign({}, patch, { id: 'a5', sign: 'hatch', part: true, as: [] })]) })] });
    const joined = await proposals.approve(made.plan, kept, ['a4', 'a5'], spec, { join: true }); assert.equal(joined.ids.length, 1, 'one object'); assert.deepEqual((await notes()).found[0].areas.filter((a) => a.id === 'a4' || a.id === 'a5').map((a) => (a.as || []).length), [1, 0], 'the part is still to be decided');
  }, 90000);

  part('the file says that a machine found the outline, until it is redrawn by hand', async (assert) => {
    const build = async () => (await D.ensure(['export', 'plan'], () => D.require('io/exporters/detaljplan'))).build(made.plan); const uses = (file) => file.features.map((f) => f.properties).find((x) => x['feature:typ'] === 'användningsbestämmelse').bestammelsegeometri[0];
    const g = uses(await build()); assert.deepEqual([g.geometrimetadata.lagesbestamningsmetodIPlan, g.geometri.absolutLagesosakerhetPlan], [{ typ: 'vektorisering av analogt material', variant: 'skannad analog karta, automatisk tolkning', kartskala: 1000 }, 0.6], JSON.stringify(g.geometrimetadata));
    assert.ok(!('osakertLage' in g.geometrimetadata));
    const row = (await rowsOf(made.plan)).find((r) => r.objekttyp === 'anvandning'); await D.require('data/plan-edit').setGeometry(made.plan, row.objektid, { type: 'Polygon', coordinates: [sheet.ring(0, 0, 120, 150).map(([e, n]) => sheet.lonLat(e, n))] });
    assert.equal(uses(await build()).geometrimetadata.lagesbestamningsmetodIPlan.variant, 'skannad analog karta, skärmdigitalisering');
  });
  end();

  test('plan proposals P-1057: a page drawn by a program gives its own lines exactly, and the texts in the areas', async (assert) => {
    await D.ensure(['recipes', 'bearbeta', 'raster', 'plan']); const ids = []; const scan = D.require('data/plan-scan'); const proposals = D.require('data/plan-proposals');
    const box = (x, y, w, h, c) => `${c} rg ${x} ${y} ${w} ${h} re B`;
    const body = ['0 0 0 RG 1 w', box(60.5, 50.25, 120, 160, '1 0.87 0.45'), box(180.5, 50.25, 100, 160, '0.66 0.82 0.55'), '0 0 0 rg BT /F1 14 Tf 110 130 Td (BS) Tj ET'].join('\n');
    const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 360 260] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>', `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
    let out = '%PDF-1.4\n'; const at = objs.map((x, i) => { const p = out.length; out += `${i + 1} 0 obj\n${x}\nendobj\n`; return p; }); const xref = out.length; out += `xref\n0 6\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    try {
      const doc = await D.require('io/import').runFiles([new File([out], 'plankarta.pdf', { type: 'application/pdf' })], { format: 'documents' }, 'Plankartan'); ids.push(doc.id);
      const plan = await D.require('data/plan-new').createDetailed({ name: 'Ritad', kommunkod: '1880', kind: 'older' }); ids.push(plan.id);
      const file = (await D.require('data/underlays').filesOf(await datasets.get(doc.id), 'pdf'))[0].name; const item = { dataset: doc.id, kind: 'pdf', file, page: 1 }; const got = await scan.sheet(item); const k = got.canvas.width / 360;
      // A point of paper is half a metre on the ground.
      const pairs = [[0, 0], [360, 0], [360, 260], [0, 260]].map(([x, y]) => ({ u: x * k, v: (260 - y) * k, e: sheet.E + x / 2, n: sheet.N + y / 2 })); const kept = await scan.keep(plan.id, Object.assign({}, item, { pairs, transform: 'helmert', scale: null, dpi: got.dpi }), got.canvas, scan.fit(pairs), 3006); ids.push(kept.raster.id);
      const scans = (await datasets.ensureOpen(plan.id)).meta.planWork.scans; const found = await proposals.find(plan.id, scans[0]);
      assert.ok(found.vector); assert.deepEqual(D.require('data/plan-exchange').machineGeometry('{}', { day: '2026-12-23', scale: 1000, vector: true }).beskrivningar[0].geometrimetadata.lagesbestamningsmetodIPlan, { typ: 'vektorisering av analogt material', variant: 'okänd', kartskala: 1000 }, 'P-1221');
      assert.deepEqual(found.areas.map((a) => [a.id, a.texts.join()]), [['plan', ''], ['a1', 'BS'], ['a2', '']], JSON.stringify(found.areas));
      const to = proposals.placer(scans[0], found); const [a, b] = found.areas.slice(1).map((x) => boxOf(JSON.stringify(to(x.rings))));
      isBox(assert, a, [30.25, 25.125, 90.25, 105.125], 0.02, 'the first'); isBox(assert, b, [90.25, 25.125, 140.25, 105.125], 0.02, 'the second');
    } finally { for (const id of ids) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 90000);
})();

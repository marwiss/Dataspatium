// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what a walk through Rita's plans found (P-2179): the areas of a coloured map and the letters in them (G616, G617, G622), a
 * boundary with a notch moved in (G624), small gaps (G623), a provision's value in words (G620, G629), the step that stays where it was
 * (G627), designations read area by area (G625), a text file as a document (G621), and Nya planer ur en tabell (G634, G635).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { journey, waitFor } = D.require('tests/person');
  const sheet = D.require('tests/fixtures/plan-sheet');
  const { t } = D.require('ui/i18n');
  const datasets = D.require('data/datasets');
  const load = () => D.ensure(['recipes', 'bearbeta', 'raster', 'plan']);
  const poly = (list) => ({ type: 'Polygon', coordinates: [list.concat([list[0]]).map(([e, n]) => sheet.lonLat(e, n))] });
  const box = (w, s, e, n) => [[w, s], [e, s], [e, n], [w, n]];
  const HEIGHT = { uuid: 'x', beteckning: 'h#', formulering: 'Högsta nockhöjd är [höjd:decimaltal] meter.' };

  test('mends g616: a coloured map gives one proposal for each area, a pale street among them, and none for the holes of letters (G616, G617, G622)', async (assert) => {
    await load(); const c = document.createElement('canvas'); c.width = 1200; c.height = 800; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d', { willReadFrequently: true })); g.fillStyle = 'white'; g.fillRect(0, 0, 1200, 800);
    // Homes, a street in light grey, trade under it and a park beside them; the letters have holes: B, 8 and O.
    const areas = [[100, 100, 500, 300, '#ffe680', 'B'], [100, 400, 500, 80, '#d8d8d8', 'GATA 8'], [100, 480, 500, 200, '#f0a848', 'K'], [600, 100, 240, 580, '#a8c878', 'POOL']];
    for (const [x, y, w, h, colour, text] of /** @type {any[]} */ (areas)) { g.fillStyle = colour; g.fillRect(x, y, w, h); g.strokeStyle = '#222'; g.lineWidth = 3; g.strokeRect(x, y, w, h); g.fillStyle = '#222'; g.font = '46px sans-serif'; g.fillText(text, x + 60, y + h / 2 + 16); }
    const got = D.require('data/plan-trace').kernel().trace({ rgba: g.getImageData(0, 0, 1200, 800).data, width: 1200, height: 800 }); const said = JSON.stringify(got.areas.map((a) => [Math.round(a.area), a.colour, a.rings.length, a.rings[0].length]));
    assert.equal(got.areas.length, 4, said); assert.ok(got.areas.every((a) => a.rings.length === 1), 'no letter is a hole: ' + said);
    for (const [, , w, h] of /** @type {any[]} */ (areas)) assert.ok(got.areas.some((a) => Math.abs(a.area - w * h) < 0.03 * w * h), `${w * h}: ${said}`);
    assert.ok(got.boundary && got.boundary.rings[0].length <= 8, 'the four corners and the four places where the areas meet, without notches: ' + JSON.stringify(got.boundary && got.boundary.rings));
    return 'ok';
  }, 60000);

  test('mends g616: a boundary with a small notch is moved in, and one too narrow is not (G624)', async (assert) => {
    await load(); const shapes = D.require('data/plan-shapes'); const geo = D.require('data/geo');
    const corners = (g) => g.coordinates[0].map((c) => { const p = geo.fromWgs84(c[0], c[1], 3006); return [p[0] - sheet.E, p[1] - sheet.N]; });
    const notched = poly([[0, 0], [100, 0], [100, 80], [51, 80], [51, 79], [50, 79], [50, 80], [0, 80]]); const got = shapes.inset(notched, 3); assert.ok(got, 'moved in');
    const at = corners(got); const span = [Math.min(...at.map((c) => c[0])), Math.min(...at.map((c) => c[1])), Math.max(...at.map((c) => c[0])), Math.max(...at.map((c) => c[1]))]; assert.ok([3, 3, 97, 77].every((v, i) => Math.abs(span[i] - v) < 0.05), JSON.stringify(span));
    assert.equal(shapes.inset(poly(box(0, 0, 100, 5)), 3), null, 'too narrow');
    return 'ok';
  }, 60000);

  test('mends g616: a gap too small for a share is a finding with the requirement and its place, and a strip within 10 cm of the boundary is none (G623)', async (assert) => {
    await load(); const kc = D.require('data/kind-checks'); const row = (id, objekttyp, list, more = {}) => Object.assign({ objektid: id, objekttyp, beteckning: '', formulering: '', geometri: JSON.stringify(poly(list)) }, more);
    const plan = (...uses) => [row('p', 'planomrade', box(0, 0, 200, 100))].concat(uses); const homes = row('b', 'anvandning', box(0, 0, 100, 100), { beteckning: 'B', formulering: 'Bostäder' });
    const gaps = async (rows) => (await kc.detailedPlan(rows, { plan: {} })).flatMap((s) => s.findings).filter((f) => /plan\.(gaps|nogaps)/.test(f.key));
    const [thin] = await gaps(plan(homes, row('g', 'anvandning', box(100.05, 0, 200, 100), { beteckning: 'GATA' })));
    assert.deepEqual([thin.key, thin.status, thin.params.n, thin.requirements], ['kindcheck.plan.gaps.small', 'fail', 1, ['DP-0002']], JSON.stringify(thin)); assert.equal(thin.objects.length, 1); assert.ok(['b', 'g'].includes(thin.objects[0].objektid), JSON.stringify(thin.objects));
    const [edge] = await gaps(plan(homes, row('g', 'anvandning', box(100, 0, 199.93, 100), { beteckning: 'GATA' }))); assert.equal(edge.key, 'kindcheck.plan.nogaps', 'as the platform measures');
    const [wide] = await gaps(plan(homes, row('g', 'anvandning', box(120, 0, 200, 100), { beteckning: 'GATA' }))); assert.deepEqual([wide.key, wide.params.share], ['kindcheck.plan.gaps', 10]);
    return 'ok';
  }, 60000);

  test('mends g616: a provision proposed stands with the value read, and without one with the name of what is missing (G620, G629)', async (assert) => {
    await load(); const reading = D.require('data/plan-reading');
    const values = reading.valuesIn(HEIGHT.formulering, 'Högsta tillåtna nockhöjd är 8 meter'); assert.deepEqual(values, { höjd: '8' });
    assert.equal(reading.saidOf(HEIGHT, values), 'h Högsta nockhöjd är 8 meter.'); assert.equal(reading.saidOf(HEIGHT), 'h Högsta nockhöjd är [höjd] meter.');
    for (const kind of ['vertexBox', 'splitLine', 'move', 'strip', 'label', 'layer']) { const key = `plan.edit.pick.${kind}.waiting`; assert.ok(t(key) !== key, key + ' has a text (G630)'); }
    return 'ok';
  });

  test('mends g616: the step pressed keeps its place when more comes above it, until the person scrolls (G627)', async (assert) => {
    await load(); const { h } = D.require('ui/base'); const step = (id, high) => { const x = h('div', { 'data-prov-step': id }, h('button', { type: 'button', text: id })); x.style.height = high + 'px'; return x; };
    const el = h('div', {}, step('a', 200), step('b', 300), step('c', 900)); const above = h('div', {}); const scroller = h('div', {}, above, el); scroller.style.cssText = 'position:absolute; left:-9000px; top:0; width:300px; height:400px; overflow-y:auto;'; document.body.appendChild(scroller);
    const place = D.require('ui/bearbeta/plan-step-place').create(el, 'data-prov-step'); const topOf = () => Math.round(el.children[1].getBoundingClientRect().top - scroller.getBoundingClientRect().top);
    try {
      scroller.scrollTop = 100; const was = topOf(); /** @type {any} */ (el.children[1].querySelector('button')).click(); above.style.height = '250px'; el.remove(); scroller.appendChild(el); place.keep(); assert.equal(topOf(), was, 'where it was');
      scroller.dispatchEvent(new WheelEvent('wheel')); above.style.height = '400px'; const next = topOf(); place.keep(); assert.equal(topOf(), next, 'the person scrolled');
    } finally { place.destroy(); scroller.remove(); }
    return 'ok';
  });

  test('mends g616: an area where the sheet\'s reading finds no designation is read by itself, larger (G625)', async (assert) => {
    await load(); const scan = D.require('data/plan-scan'); const proposals = D.require('data/plan-proposals'); const ids = [];
    try {
      const pics = await D.require('io/import').runFiles([await sheet.file()], { format: 'images' }, 'Plankartan'); ids.push(pics.id); const plan = await D.require('data/plan-new').createDetailed({ name: 'Plan', kommunkod: '1880', kind: 'older', typ: 'stadsplan' }); ids.push(plan.id);
      const item = { dataset: pics.id, kind: 'image', file: (await D.require('data/underlays').filesOf(await datasets.get(pics.id), 'image'))[0].name }; const pairs = sheet.pairs([[0, 0], [200, 0], [200, 150], [0, 150]]); const got = await scan.sheet(item);
      const kept = await scan.keep(plan.id, Object.assign({}, item, { pairs, transform: 'helmert', scale: 1000, dpi: sheet.DPI }), got.canvas, scan.fit(pairs), 3006); ids.push(kept.raster.id);
      const notes = await D.require('data/plan-work').read(plan.id); const found = await proposals.find(plan.id, notes.scans[0]); const sizes = [];
      // The engine is made up: it finds nothing on the sheet, and a B in the middle of the largest area's own picture.
      const read = await proposals.readMarks(plan.id, found, async (picture) => { const bmp = await createImageBitmap(picture); sizes.push([bmp.width, bmp.height]); return { words: sizes.length === 2 ? [{ text: 'B', confidence: 90, box: [bmp.width * 0.65, bmp.height * 0.4, 20, 30], line: '1' }] : [] }; });
      assert.deepEqual([read.texts, read.areas], [1, 1], JSON.stringify(sizes)); const after = (await D.require('data/plan-work').read(plan.id)).found[0].areas; const first = after.filter((a) => a.id !== 'plan' && !a.part).sort((a, b) => b.area - a.area);
      assert.deepEqual(first[0].texts, ['B']); assert.equal(sizes.length, 1 + first.length, 'each area once'); const ring = first[0].rings[0]; const wide = Math.max(...ring.map((p) => p[0])) - Math.min(...ring.map((p) => p[0])); assert.ok(sizes[1][0] > 1.5 * wide, 'larger than on the sheet: ' + JSON.stringify([sizes[1], wide]));
    } finally { for (const id of ids) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 120000);

  const { part, end } = journey('mends g616', test);
  part('plans out of a table without a kind of plan are all shown, and a day that is only a year is said (G634, G635)', async (assert, p, at) => {
    await load(); const table = await p.takeIn([new File(['akt;namn;lagakraft\nP1;Kvarteret Ett;1980\nP2;Kvarteret Två;1981-02-03\nP3;Kvarteret Tre;\n'], 'planer.csv', { type: 'text/csv' })]); at.made.push(table.id);
    const first = await D.require('data/plan-new').createDetailed({ name: 'Första planen', kommunkod: '2480', kind: 'older', typ: 'stadsplan', datumLagakraft: '1950-02-03' }); at.made.push(first.id); await p.shell.reloadDatasets(); await p.open(first.id); await p.map();
    await p.press('[data-plandig-all]'); await p.press('[data-planlist-from]'); await p.choose('[data-planlist-table]', table.id, 'the table'); await waitFor(() => p.all('[data-planlist-row]').length === 3, 10000, 'all three rows'); assert.equal(p.see('[data-planlist-kind]').value, 'all');
    if (!p.see('[data-planlist-undated]')) await p.choose('[data-planlist-col-lagakraft]', 'lagakraft', 'the day'); assert.equal((await p.until('[data-planlist-undated]', 'said')).getAttribute('data-planlist-undated'), '1');
    assert.ok(p.see('[data-planlist-row="P1"]').closest('label').textContent.includes(t('planlist.undated', { text: '1980' }))); assert.ok(!p.see('[data-planlist-row="P3"]').closest('label').textContent.includes('”'), 'an empty day is no fault');
    for (const d of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (d).close();
  }, 90000);
  part('an older plan is filled without the question of an adopted plan, its provision says its state apart, and the export says what is missing (G618, G619, G636)', async (assert, p, at) => {
    await load(); const plan = await D.require('data/plan-new').createDetailed({ name: 'Tom plan', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumLagakraft: '1965-06-10' }); at.made.push(plan.id);
    await D.require('data/plan-work').write(plan.id, { provisions: [{ id: 'a', kind: 'anvandning', mark: 'B', original: 'Bostäder', choice: '', entry: '' }], steps: { read: true, papers: true } });
    await p.shell.reloadDatasets(); await p.mode('rita'); p.shell.store.set({ selectedId: plan.id }); await p.map();
    await waitFor(() => p.see('[data-plandig-step="provisions"]'), 15000, 'the steps'); if (!p.see('[data-plandig-provision="a"]')) await p.press(() => p.see('[data-plandig-step="provisions"] .dm-list-item'), 'the step');
    const one = await p.until('[data-plandig-provision="a"]', 'the provision'); assert.equal(one.querySelector('.dm-small').textContent, 'B Bostäder'); assert.equal(one.querySelector('dm-badge[data-plandig-state]').textContent.trim(), t('plandig.choice.none'));
    const [e, n] = [sheet.E, sheet.N]; await p.drawExact('drawArea', [[e, n], [e + 100, n], [e + 100, n + 80], [e, n + 80]], 'the boundary'); const asks = document.querySelector('dialog[open]'); assert.ok(!asks, 'nothing asked: ' + (asks ? asks.textContent.slice(0, 200) : ''));
    await waitFor(async () => (await datasets.allRows(plan.id)).length === 1, 10000, 'the boundary kept'); await p.map();
    await p.menu('[data-plan-export-menu]', t('plan.dp.export')); await waitFor(() => p.told().some((x) => x.includes(t('plan.edit.exported.check'))), 20000, 'what is missing'); assert.ok(p.saved.length >= 1, 'and the file is there');
  }, 120000);
  part('a text file among other files can be read as a document (G621)', async (assert, p, at) => {
    await p.mode('inhamta'); if (!p.see('.dm-center dm-dropzone')) await p.press(() => p.named(t('import.another'))() || p.see('.dm-left [data-source="file"]'), 'the drop zone'); const before = new Set(p.shell.store.get().datasets.map((d) => d.id));
    const files = [new File(['Med B betecknat område får användas för bostäder.\nHögsta nockhöjd är 8 meter.\n'], 'bestammelser.txt', { type: 'text/plain' }), new File(['a;b\n1;2\n'], 'tal.csv', { type: 'text/csv' })];
    (await p.until('.dm-center dm-dropzone', 'the drop zone')).dispatchEvent(new CustomEvent('dm-files', { detail: { files }, bubbles: true }));
    await p.choose('[data-import-sort-as="bestammelser.txt"]', 'documents', 'as a document'); await p.press(p.named(t('import.sort.run')), 'import'); await waitFor(() => p.shell.store.get().datasets.filter((d) => !before.has(d.id)).length === 2, 30000, 'both');
    const made = p.shell.store.get().datasets.filter((d) => !before.has(d.id)); for (const d of made) at.made.push(d.id); assert.ok(made.some((d) => d.kind === 'document' && /bestammelser/.test(d.name)), JSON.stringify(made.map((d) => [d.name, d.kind])));
  }, 60000);
  end();
})();

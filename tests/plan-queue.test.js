// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Several older plans (P-1060): how plans lie to their neighbours, plans out of a table as Umeå's open list has its columns, ten plans
 * at different steps that are read back as they were and exported one by one, the machine's step stopped between two plans, and the
 * list itself as a person uses it. The plans and the table are made up.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { journey, waitFor } = D.require('tests/person');
  const sheet = D.require('tests/fixtures/plan-sheet');
  const datasets = D.require('data/datasets');
  const load = async () => { await D.ensure(['recipes', 'bearbeta', 'raster', 'plan']); return D.require('data/plan-progress'); };
  const area = (w, s, e, n) => ({ type: 'Polygon', coordinates: [sheet.ring(w, s, e, n).map(([x, y]) => sheet.lonLat(x, y))] });
  const plan = (id, day, box) => ({ id, name: id, info: { datumLagakraft: day }, notes: null, rows: box ? [{ objekttyp: 'planomrade', geometri: JSON.stringify(area(.../** @type {[number, number, number, number]} */ (box))) }] : [] });
  const TYPES = ['Stadsplan', 'Byggnadsplan', 'Detaljplan'];
  const list = (n) => new File(['aktbet;popularnam;kategori;datum\n' + Array.from({ length: n }, (_x, i) => `2480K-P${i + 1}/1966;Kvarteret ${i + 1};${TYPES[i % 3]};1966-0${(i % 9) + 1}-10`).join('\n') + '\n2480K-P1/1966;Kvarteret 1;Stadsplan;1966-01-10\n'], 'planer.csv', { type: 'text/csv' });

  test('plan list P-1060: what a later plan covers, plans nearer than 3 metres, and a common boundary is as it should be', async (assert) => {
    const progress = await load();
    const got = await progress.neighbours([plan('old', '1950-01-01', [0, 0, 100, 100]), plan('later', '1980-01-01', [80, 0, 180, 100]), plan('beside', '1990-01-01', [180, 0, 200, 100]), plan('near', '1970-01-01', [0, 102, 60, 150]), plan('far', '1970-01-01', [0, 160, 60, 200]), plan('empty', '1970-01-01', null)]);
    assert.deepEqual(got.map((x) => [x.kind, x.a.id, x.b.id]), [['overlap', 'old', 'later'], ['near', 'old', 'near']]);
    assert.ok(Math.abs(got[0].area - 2000) < 5 && Math.abs(got[0].share - 0.2) < 0.001 && Math.abs(got[1].distance - 2) < 0.01, JSON.stringify([got[0].area, got[0].share, got[1].distance]));
    const turned = await progress.neighbours([plan('later', '1980-01-01', [80, 0, 180, 100]), plan('old', '1950-01-01', [0, 0, 100, 100])]); assert.deepEqual([turned[0].a.id, turned[0].b.id], ['old', 'later'], 'the older first');
    // P-1293: a common boundary drawn twice, half a metre apart at one end, is a gap; one that is the same is as it should be.
    const slant = plan('slant', '1990-01-01', [100, 0, 200, 100]); slant.rows[0].geometri = JSON.stringify({ type: 'Polygon', coordinates: [[[100, 0], [200, 0], [200, 100], [100.5, 100], [100, 0]].map(([x, y]) => sheet.lonLat(x, y))] });
    const open = await progress.neighbours([plan('first', '1950-01-01', [0, 0, 100, 100]), slant]); assert.deepEqual(open.map((x) => [x.kind, x.a.id, x.b.id]), [['gap', 'first', 'slant']]); assert.ok(Math.abs(open[0].distance - 0.5) < 0.01, String(open[0].distance));
    assert.deepEqual(['1966-05-04', '19660504', '1966-05-04T00:00:00Z', '1966-13-04', '1966', ''].map(progress.day), ['1966-05-04', '1966-05-04', '1966-05-04', '', '', '']);
    assert.deepEqual(progress.guess([{ name: 'geo_point_2d' }, { name: 'aktbet' }, { name: 'popularnam' }, { name: 'kategori' }, { name: 'datum' }]), { beteckning: 'aktbet', namn: 'popularnam', typ: 'kategori', lagakraft: '', yta: '' }, 'a day that does not say of what is left to the person');
    return 'ok';
  }, 60000);

  test('plan list P-1292: the areas of an open list tell of neighbours until the boundary is drawn, and a plan on two rows has both', async (assert) => {
    const progress = await load(); const work = D.require('data/plan-work'); const planEdit = D.require('data/plan-edit'); const ids = [];
    try {
      const shape = (...box) => JSON.stringify(area(.../** @type {[number, number, number, number]} */ (box)));
      const rows = [['A', shape(0, 0, 100, 100)], ['A', shape(300, 0, 400, 100)], ['A', shape(300, 0, 400, 100)], ['B', shape(101, 0, 200, 100)], ['C', shape(350, 50, 450, 150)], ['D', shape(0, 500, 100, 600)], ['E', 'POINT(1 2)'], ['F', '{"type":"Polygon","coordinates":[[[500000,6500000],[500100,6500000],[500100,6500100],[500000,6500000]]]}'], ['G', 'SRID=3006;POLYGON((500000 6500000,500100 6500000,500100 6500100,500000 6500000))'], ['H', 'SRID=2154;POLYGON((500000 6500000,500100 6500000,500100 6500100,500000 6500000))']];
      const table = await datasets.create({ name: 'Öppen lista', columns: [{ name: 'aktbet', type: 'text' }, { name: 'geometri', type: 'text' }], rows }); ids.push(table.id);
      const by = progress.guess(await datasets.columns(table.id)); assert.equal(by.yta, 'geometri');
      const got = await progress.listed(table.id, by);
      assert.deepEqual(got.map((x) => [x.beteckning, x.yta ? x.yta.coordinates.length : 0]), [['A', 2], ['B', 1], ['C', 1], ['D', 1], ['E', 0], ['F', 0], ['G', 1], ['H', 0]], 'both areas of A once each; no point, and none in an unnamed system'); assert.equal(got.unplaced, 2, 'the two that have a system nobody names or knows are said'); assert.ok(Math.abs(got[6].yta.coordinates[0][0][0][0] - 15) < 0.01, 'SWEREF 99 TM by its number');
      const { made } = await progress.make(got.slice(0, 4)); for (const m of made) ids.push(m.id);
      const pairs = async () => { const plans = []; for (const m of made) plans.push(await progress.read(m.id)); return (await progress.neighbours(plans)).map((x) => [x.kind, x.rough, x.a.name, x.b.name, Math.round(x.area / 100)]); };
      assert.deepEqual(await pairs(), [['beside', true, 'A', 'B', 0], ['overlap', true, 'A', 'C', 25]], 'a metre between them is no fault in an overview');
      assert.equal((await datasets.allRows(made[0].id)).length, 0, 'the area is a note, not the plan\'s boundary');
      // Drawn, the boundaries themselves tell.
      await planEdit.addProvision(made[0].id, { objekttyp: 'planomrade', geometry: area(0, 0, 100, 100) }); await planEdit.addProvision(made[1].id, { objekttyp: 'planomrade', geometry: area(101, 0, 200, 100) });
      assert.deepEqual((await pairs()).map((x) => x.slice(0, 2)), [['near', false]]);
      assert.ok(!JSON.stringify(work.normalize({ form: work.FORM, outline: { type: 'Polygon', coordinates: 'x' } })).includes('coordinates'), 'nothing but an area is kept');
    } finally { for (const id of ids) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('plan list P-1060: ten plans out of a table lie at different steps, are read back as they were and exported one by one', async (assert) => {
    const progress = await load(); const work = D.require('data/plan-work'); const planEdit = D.require('data/plan-edit'); const ids = [];
    try {
      const table = await D.require('io/import').run(list(10), { format: 'csv' }, null, 'Planer'); ids.push(table.id);
      const rows = await progress.listed(table.id, Object.assign(progress.guess(await datasets.columns(table.id)), { lagakraft: 'datum' })); assert.equal(rows.length, 10, 'each designation once');
      const { made } = await progress.make(rows, { kommunkod: '2480' }); for (const m of made) ids.push(m.id); assert.equal(made.length, 10);
      const again = await progress.make(rows.slice(0, 2)); assert.deepEqual([again.made.length, again.had.length], [0, 2], 'none twice');
      const info = (await datasets.get(made[0].id)).plan; assert.deepEqual([info.typ, info.beteckning, info.datumLagakraft, info.kommun], ['stadsplan', '2480K-P1/1966', '1966-01-10', 'Umeå']);
      const some = (id) => ({ dataset: 'x', kind: 'image', file: id + '.png', raster: '', sigma: 0.2, pairs: [] });
      for (let i = 1; i < 10; i++) await work.write(made[i].id, { reviewer: 'Granskare ' + i, scans: i > 2 ? [some(made[i].id)] : [], provisions: i > 5 ? [{ id: 'a', kind: 'egenskap', original: 'Mark som inte får bebyggas', choice: i > 7 ? 'out' : '', reason: 'Prov' }] : [], steps: { read: i > 1 } });
      for (const i of [8, 9]) await planEdit.addProvision(made[i].id, { objekttyp: 'planomrade', geometry: area(0, i * 200, 100, i * 200 + 100) }); await work.write(made[9].id, { outside: { drawn: 'no' } });
      const states = async () => { const out = []; for (const m of made) { const p = await progress.read(m.id); out.push([progress.STEPS.filter((x) => progress.stateOf(x, p).state === 'done').join('+'), progress.questions(p), p.notes.reviewer]); } return out; };
      const before = await states(); assert.ok(new Set(before.map((x) => x[0])).size >= 5, 'at different steps: ' + JSON.stringify(before)); assert.equal(before[6][1], 1, 'the provision left asks');
      await datasets.flushSaves(); for (const m of made) await datasets.close(m.id); assert.deepEqual(await states(), before, 'as they were after they are read anew');
      await D.ensure(['export', 'plan']); const files = []; for (const i of [8, 9]) files.push(await D.require('io/exporters/detaljplan').build(made[i].id));
      assert.deepEqual(files.map((f) => f.features[0].properties.beteckning), ['2480K-P9/1966', '2480K-P10/1966'], 'each its own file'); assert.ok(!JSON.stringify(files).includes('Granskare'), 'and none of the notes');
    } finally { for (const id of ids) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 120000);

  test('plan list P-1060: areas are looked for one plan at a time, a plan without a sheet is passed over, and stopping keeps those done', async (assert) => {
    const progress = await load(); const scan = D.require('data/plan-scan'); const work = D.require('data/plan-work'); const make = D.require('data/plan-new'); const ids = [];
    try {
      const pics = await D.require('io/import').runFiles([await sheet.file()], { format: 'images' }, 'Plankartan'); ids.push(pics.id); const file = (await D.require('data/underlays').filesOf(await datasets.get(pics.id), 'image'))[0].name; const plans = [];
      for (let i = 0; i < 3; i++) { const p = await make.createDetailed({ name: 'Plan ' + i, kommunkod: '1880', kind: 'older', typ: 'stadsplan' }); ids.push(p.id); plans.push(p.id); }
      const item = { dataset: pics.id, kind: 'image', file }; const pairs = sheet.pairs([[0, 0], [200, 0], [200, 150], [0, 150]]);
      for (const id of plans.slice(1)) { const got = await scan.sheet(item); ids.push((await scan.keep(id, Object.assign({}, item, { pairs, transform: 'helmert', scale: 1000, dpi: sheet.DPI }), got.canvas, scan.fit(pairs), 3006)).raster.id); }
      const stop = new AbortController(); const steps = [];
      const got = await progress.run(plans, { signal: stop.signal, onStep: (x) => { steps.push(x.id); if (x.id === plans[2]) stop.abort(); } });
      assert.deepEqual([got.none, got.done.map((x) => [x.id, x.n > 0]), got.failed, got.stopped, steps], [[plans[0]], [[plans[1], true]], [], true, plans]);
      assert.deepEqual([(await work.read(plans[1])).found.length, (await work.read(plans[2])).found.length], [1, 0]); assert.equal((await datasets.allRows(plans[1])).length, 0, 'the plan itself is not touched');
      const rest = await progress.run(plans); assert.deepEqual([rest.none.length, rest.done.map((x) => x.id), rest.stopped], [2, [plans[2]], false], 'on with the one left');
    } finally { for (const id of ids) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 120000);

  const { part, end } = journey('several older plans', test);
  part('plans are made from a table in the list, with where each stands, and one is opened', async (assert, p, at) => {
    await load(); const table = await p.takeIn([list(4)]); at.made.push(table.id);
    const first = await D.require('data/plan-new').createDetailed({ name: 'Första planen', kommunkod: '2480', kind: 'older', typ: 'stadsplan', datumLagakraft: '1950-02-03' }); at.made.push(first.id);
    await p.shell.reloadDatasets(); await p.open(first.id); await p.map();
    await p.press('[data-plandig-all]'); await p.until(`[data-planlist-plan="${first.id}"]`, 'the plan in the list'); await waitFor(() => !p.see('[data-plan-queue] dm-progress'), 15000, 'the list read');
    assert.equal(p.see(`[data-planlist-plan="${first.id}"]`).getAttribute('data-step'), 'papers');
    await p.press('[data-planlist-from]'); await p.choose('[data-planlist-table]', table.id, 'the table'); await waitFor(() => p.all('[data-planlist-row]').length === 3, 10000, 'the two older kinds first');
    await p.choose('[data-planlist-kind]', 'all', 'all kinds'); await waitFor(() => p.all('[data-planlist-row]').length === 4, 5000, 'all rows'); assert.ok(p.see('[data-planlist-make] button').disabled, 'none chosen');
    const tick = (el) => { el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); }; for (const el of p.all('[data-planlist-row]').slice(0, 2)) tick(el);
    await p.press('[data-planlist-make]'); await waitFor(() => p.all('[data-planlist-plan]').length === 3 && !p.see('[data-plan-queue] dm-progress'), 30000, 'two plans more');
    const mine = p.shell.store.get().datasets.filter((d) => d.plan && /^2480K-P/.test(String(d.plan.beteckning))); for (const d of mine) at.made.push(d.id); assert.equal(mine.length, 2);
    await p.press('[data-planlist-all]'); await p.press('[data-planlist-run]'); await waitFor(() => p.told().some((x) => x.includes(D.t('planlist.nosheet', { n: 3 }))), 15000, 'no sheets to look in');
    await p.press(() => p.see(`[data-planlist-open="${mine[0].id}"]`), 'the plan'); await waitFor(() => p.shell.store.get().selectedId === mine[0].id && !p.see('[data-plan-queue]'), 10000, 'opened'); await p.map();
    assert.deepEqual(p.asked, [], 'nothing fetched');
  }, 120000);
  part('the list with forty plans more is read without leaving them open, and the time is told', async (assert, p, at) => {
    const progress = await load(); const { made } = await progress.make(Array.from({ length: 40 }, (_x, i) => ({ beteckning: 'M' + i, namn: 'Många ' + i, typ: 'stadsplan', lagakraft: '1960-01-01', yta: area(i * 100, 0, i * 100 + 100, 100) }))); const ids = made.map((m) => m.id); at.made.push(...ids);
    await p.shell.reloadDatasets(); await datasets.flushSaves(); for (const id of ids) datasets.close(id);
    const t0 = performance.now(); let last = t0; let longest = 0; let going = true; const tick = () => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; if (going) setTimeout(tick, 0); }; tick();
    await p.press('[data-plandig-all]'); const shown = await waitFor(() => p.see('[data-planlist-plan]'), 15000, 'the first plan'); const first = performance.now() - t0;
    await waitFor(() => p.all('[data-planlist-plan]').length >= 42 && !p.see('[data-plan-queue] dm-progress'), 90000, 'all read'); going = false; const all = performance.now() - t0;
    console.log(`DATASPATIUM-LOG: plan list, 40 plans more: first after ${Math.round(first)} ms, all after ${Math.round(all)} ms, longest hold ${Math.round(longest)} ms`);
    // Of several datasets made in a row the shell shows the last (ui/shell): the plan on the page is open, and only that one.
    const on = p.shell.store.get().selectedId; assert.deepEqual(ids.filter((id) => datasets.isOpen(id) && id !== on).map((id) => ids.indexOf(id)), [], `none left open but the one shown (${ids.indexOf(on)})`); assert.ok(shown);
    assert.ok(p.all('[data-planlist-near="rough.beside"]').length >= 2, 'each beside the next by the list\'s areas'); assert.ok(all < 60000, 'all read in ' + Math.round(all) + ' ms'); for (const d of document.querySelectorAll('dialog[open]')) /** @type {HTMLDialogElement} */ (d).close();
  }, 180000);
  end();
})();

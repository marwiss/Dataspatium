// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An older plan digitised by hand (P-1055, P-1056). First the parts under it: the catalogue on the plan's own day and its way to
 * today's provisions, a boundary moved in, and a plan in force since its own day. Then a person's whole way through the interface
 * (tests/person) with a made-up town plan (tests/fixtures/plan-sheet): the sheet put in its place with points pointed out in both
 * maps, the old provisions decided, the areas drawn with them, the boundary moved in, Kontrollera and the file for delivery.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('maps.overlays');
  const { test } = D.require('tests/harness');
  const { journey, waitFor } = D.require('tests/person');
  const olh = D.require('tests/ol-helpers');
  const sheet = D.require('tests/fixtures/plan-sheet');
  const { t } = D.require('ui/i18n');
  const datasets = D.require('data/datasets');
  const HOMES = 'Med B betecknat område får användas endast för bostadsändamål.';
  const DOTTED = 'Med punktprickning betecknad mark får icke bebyggas.';
  const near = (a, b, d) => Math.abs(a - b) <= d;
  const thrown = async (fn) => { try { await fn(); return ''; } catch (err) { return String(err.message); } };

  test('old plan: the catalogue on the plan\'s day, and all the provisions used today instead of an old one', async (assert) => {
    const catalog = await D.ensure(['recipes', 'plan'], () => D.require('data/plan-catalog'));
    assert.equal((await catalog.at('1948-12-31')).length, 0, 'nothing before the catalogue begins');
    const old = await catalog.at('1965-05-01', 'anvandning');
    assert.ok(old.length > 40 && old.every((r) => r.typ === 'anvandning' && r.start <= '1965-05-01'), String(old.length));
    const homes = await catalog.suggest(catalog.alike(HOMES, old)[0], HOMES);
    assert.deepEqual([homes[0].entry.beteckning.replace('#', ''), homes[0].entry.formulering], ['B', 'Bostäder']);
    assert.ok(homes.every((x) => catalog.isCurrent(x.entry) && x.among === homes.length));
    assert.deepEqual(catalog.alike('ord som ingen bestämmelse har', old), []);
    // Boverket names several provisions used today for many of the old ones: all are offered, those most like the old text first.
    const cross = (await catalog.at('1965-05-01')).find((r) => /^Med korsprickning betecknat område/.test(r.formulering));
    const ways = await catalog.suggest(cross); const codes = ways.map((x) => x.entry.kod);
    assert.ok(ways.length > 5 && ['EjByggnadsverk', 'TypByggnadsverk'].every((k) => codes.some((c) => c.includes(k))), codes.join());
    assert.ok(!/takvinkel/i.test(ways[0].entry.formulering), 'the roof angle is not the first: ' + ways[0].entry.formulering);
    return 'ok';
  }, 60000);

  test('old plan: a boundary is moved in by its distance all the way round, and refused where it is too narrow', async (assert) => {
    const shapes = await D.ensure(['recipes', 'plan'], () => D.require('data/plan-shapes')); const geo = D.require('data/geo');
    const poly = (list) => ({ type: 'Polygon', coordinates: [list.concat([list[0]]).map(([e, n]) => sheet.lonLat(e, n))] });
    const corners = (g) => g.coordinates[0].slice(0, -1).map((c) => { const p = geo.fromWgs84(c[0], c[1], 3006); return [Math.round((p[0] - sheet.E) * 100) / 100 + 0, Math.round((p[1] - sheet.N) * 100) / 100 + 0]; });
    const L = [[0, 0], [100, 0], [100, 80], [50, 80], [50, 40], [0, 40]];
    const want = [[3, 3], [97, 3], [97, 77], [53, 77], [53, 37], [3, 37]];
    const same = (g) => corners(g).every((p, i) => near(p[0], want[i][0], 0.02) && near(p[1], want[i][1], 0.02));
    const moved = shapes.inset(poly(L), 3, 'EPSG:3006');
    assert.ok(moved && same(moved), JSON.stringify(moved && corners(moved)));
    want.reverse();
    const other = shapes.inset(poly(L.slice().reverse()), 3, 'EPSG:3006');
    assert.ok(other && same(other), 'whichever way it goes round: ' + JSON.stringify(other && corners(other)));
    assert.equal(shapes.inset(poly(L), 21, 'EPSG:3006'), null, 'too far');
    return 'ok';
  });

  test('old plan: made with its own type and days it is in force and begun on no day of today\'s', async (assert) => {
    const make = await D.ensure(['recipes'], () => D.require('data/plan-new')); const ids = [];
    try {
      const meta = await make.createDetailed({ name: 'Gammal', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumAntagande: '1965-05-01', datumLagakraft: '1965-06-10' }); ids.push(meta.id);
      const p = (await datasets.get(meta.id)).plan;
      assert.deepEqual([p.status, p.typ, p.datumAntagande, p.datumLagakraft, p.genomforandetid, p.genomforandetidStartar, 'datumPaborjat' in p], ['laga kraft', 'stadsplan', '1965-05-01', '1965-06-10', '-1', '1965-06-10', false]);
      const now = await make.createDetailed({ name: 'Ny', kommunkod: '1880', typ: 'stadsplan', datumLagakraft: '1965-06-10' }); ids.push(now.id);
      const q = (await datasets.get(now.id)).plan;
      assert.ok(q.datumPaborjat && !q.datumLagakraft && q.status !== 'laga kraft', 'a new plan takes nothing of it');
      assert.equal(await thrown(() => make.createDetailed({ name: 'Fel', kind: 'older', datumLagakraft: '1965-13-10' })), t('newdetailplan.err.day', { day: '1965-13-10' }));
    } finally { for (const id of ids) await datasets.remove(id); }
    return 'ok';
  }, 30000);

  // ---- a person's way ----
  const made = {};
  const { part, end } = journey('an old plan digitised', test);
  const rows = async () => { const cols = (await datasets.columns(made.plan)).map((c) => c.name); return (await datasets.allRows(made.plan)).map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]]))); };
  const notes = async () => (await datasets.ensureOpen(made.plan)).meta.planWork;
  const stepEl = (p, id) => p.see(`[data-plandig-step="${id}"]`);
  const stateOf = (p, id) => { const el = stepEl(p, id); return el ? el.getAttribute('data-state') : ''; };
  async function step(p, id) {
    await waitFor(() => stepEl(p, id), 15000, 'the step ' + id);
    if (stepEl(p, id).querySelector('.dm-list-item').getAttribute('aria-expanded') !== 'true') await p.press(() => stepEl(p, id).querySelector('.dm-list-item'), 'the step ' + id);
    await waitFor(() => stepEl(p, id).querySelector('.dm-plandig-body'), 5000, 'the step open');
  }
  /** Corners typed while an area is being drawn. */
  async function corners(p, list) {
    await waitFor(() => p.see('.dm-plan-view[data-plan-drawing]'), 10000, 'the drawing begun');
    if (!p.see('[data-plan-exact-field="n"]')) await p.press('[data-plan-exact]');
    for (const [e, n] of list) { await p.write('[data-plan-exact-field="n"]', sheet.N + n); await p.write('[data-plan-exact-field="e"]', sheet.E + e); await p.press('[data-plan-exact-point]'); }
    await p.drawnAgain(() => p.press('[data-plan-draw-finish]'), 'the area');
  }

  part('the plan made as an older one, and its sheet and today\'s boundaries from files', async (assert, p, at) => {
    const base = await p.takeIn([sheet.base()]); at.made.push(base.id); made.base = base.id;
    await p.mode('hantera');
    await p.menu('.dm-left [data-new-dataset]', t('import.sources.newdetailplan'));
    await p.until('[data-newdetailplan-form]', 'the form', 15000);
    await p.choose('[data-newdetailplan="kind"]', 'older', 'an older plan');
    await p.choose('[data-newdetailplan="typ"]', 'stadsplan', 'its type');
    await p.write('[data-newdetailplan="datumAntagande"]', '1965-05-01');
    await p.write('[data-newdetailplan="datumLagakraft"]', '1965-06-10');
    await p.choose('[data-newdetailplan="kommunkod"]', /Örebro/, 'the municipality');
    assert.equal(p.see('[data-newdetailplan="crs"]').value, 'EPSG:3009', 'its zone proposed');
    // The corners below are in SWEREF 99 TM, so it is chosen instead of the zone proposed.
    await p.choose('[data-newdetailplan="crs"]', 'EPSG:3006', 'the coordinate system');
    await p.write('[data-newdetailplan="name"]', 'Stadsplan för kvarteret Provet');
    await p.press('[data-newdetailplan-create]');
    await p.until('[data-newdetailplan-done]', 'the plan made', 15000);
    const ds = await waitFor(() => p.shell.store.get().datasets.find((d) => d.name === 'Stadsplan för kvarteret Provet'), 8000, 'the plan in the list');
    made.plan = ds.id; at.made.push(ds.id);
    await p.open(ds.id); await p.map();
    // P-1191: at a tier without rasters the steps are there and say which tier the sheet needs.
    const tier = D.require('platform/tier'); const before = tier.choice();
    await tier.set('documents'); await step(p, 'sheet'); await waitFor(() => stepEl(p, 'sheet').querySelector('[data-tier-hidden]'), 10000, 'which tier it needs'); assert.ok(!p.see('[data-plandig-sheet-open]'), 'no way to the sheet');
    await step(p, 'boundary'); assert.ok(p.see('[data-plandig-boundary-draw]'), 'drawn by hand it can be'); await step(p, 'sheet');
    await p.press(() => stepEl(p, 'sheet').querySelector('[data-tier-raise]'), 'the tier raised'); await waitFor(() => p.see('[data-plandig-step="sheet"]') && !p.see('[data-plandig-step="sheet"] [data-tier-hidden]'), 15000, 'the tier in effect'); await tier.set(before);
    await p.map();
    await p.press(`.dm-left [data-overlay-toggle="${made.base}"]`, 'the eye beside today\'s boundaries');
    await step(p, 'sheet');
    assert.deepEqual(['papers', 'sheet', 'boundary', 'facts'].map((id) => stateOf(p, id)), ['left', 'left', 'left', 'left']);
  });

  part('the sheet beside the map, points pointed out in both, and the sheet under the plan', async (assert, p, at) => {
    await step(p, 'sheet');
    await p.press('[data-plandig-sheet-open]');
    // P-1312: the plan map taken in from the step itself, with its original kept.
    const files = D.require('platform/files'); const real = files.pick; const own = await sheet.file(); const had0 = new Set(p.shell.store.get().datasets.map((d) => d.id)); files.pick = async () => [own];
    try { await p.press('[data-plan-scan-fetch]'); made.pics = (await waitFor(() => p.shell.store.get().datasets.find((d) => !had0.has(d.id) && d.kind === 'images'), 30000, 'the plan map taken in')).id; } finally { files.pick = real; }
    at.made.push(made.pics); assert.equal(((await datasets.get(made.pics)).images || {}).originals, 1, 'with its original'); await p.until('[data-plan-scan-dataset]', 'the plan map chosen', 15000); assert.deepEqual([p.shell.store.get().mode, p.shell.store.get().selectedId], ['bearbeta', made.plan], 'without leaving the plan');
    await waitFor(() => { const el = p.see('[data-plan-scan-sheet]'); return el && el._dmSheet && p.see('[data-plan-scan-dataset]').value === made.pics; }, 30000, 'the sheet shown');
    await p.map();
    const paper = () => p.see('[data-plan-scan-sheet]')._dmSheet;
    const handle = async () => (await p.map());
    await waitFor(async () => { const m = (await handle()).handle; return m.ol.extent.containsCoordinate(m.viewExtent(), m.toMap(sheet.lonLat(100, 75))) && m.view.getResolution() < 3; }, 10000, 'the map at the boundaries');
    await waitFor(() => { const size = paper().handle.map.getSize(); return size && size[0] > 100 && size[1] > 100; }, 5000, 'the sheet drawn');
    await p.press('[data-plan-scan-add]');
    const count = () => p.all('[data-plan-scan-point]').length;
    const point = async (e, n) => {
      const had = count();
      await waitFor(() => p.see('[data-plan-scan-pointing]'), 5000, 'the sheet waiting for a point');
      await olh.clickAt(paper(), sheet.at(e, n));
      await waitFor(() => p.see('[data-plan-scan-pick]'), 5000, 'the map waiting for the point');
      assert.ok(p.see('[data-plan-scan-hint]').textContent.includes(String(had + 1)), 'says which');
      return had;
    };
    for (const [e, n] of [[0, 0], [200, 0], [200, 150]]) {
      const had = await point(e, n);
      await p.clickMap(sheet.lonLat(e, n));
      await waitFor(() => count() === had + 1, 5000, 'the point taken');
      const got = paper().state.pairs[had];
      assert.ok(near(got.e, sheet.E + e, 0.01) && near(got.n, sheet.N + n, 0.01), 'at the corner of the property: ' + JSON.stringify(got));
    }
    // The fourth by its coordinates; a point in another country is refused.
    const had = await point(0, 150);
    await p.press('[data-plan-scan-type]');
    await p.until('[data-plan-scan-typed-dialog]', 'the dialog');
    await p.write('[data-plan-scan-typed="n"]', sheet.E); await p.write('[data-plan-scan-typed="e"]', sheet.N + 150);
    await p.press('.dm-dialog-actions dm-button[variant="primary"]');
    await waitFor(() => p.see('[data-plan-scan-typed="n"]').error, 3000, 'refused');
    // P-1188: the cross in a system of the municipality's own, with the numbers the municipality gives.
    await p.choose('[data-plan-scan-typed="crs"]', 'new', 'the municipality\'s own system'); const rt = D.require('data/geo').fromWgs84(...sheet.lonLat(0, 150), 3021);
    await p.write('[data-plan-scan-typed="n"]', rt[1].toFixed(3)); await p.write('[data-plan-scan-typed="e"]', rt[0].toFixed(3));
    await p.press('.dm-dialog-actions dm-button[variant="primary"]'); assert.ok(p.see('[data-plan-scan-typed="lon0"]').error, 'not without its numbers');
    for (const [k, v] of [['name', 'Provstadens system'], ['lon0', '15,806284529'], ['k0', '1,00000561024'], ['falseN', '-667,711'], ['falseE', '1500064,274']]) await p.write(`[data-plan-scan-typed="${k}"]`, v);
    await p.press('.dm-dialog-actions dm-button[variant="primary"]');
    await waitFor(() => count() === had + 1, 5000, 'the typed point');
    // G685: the system kept is chosen the next time, and is taken away only when the person says so again.
    { const grids = D.require('data/local-grids'); const kept = async () => (await grids.list()).some((g) => g.name === 'Provstadens system'); const top = () => /** @type {any} */ (Array.from(document.querySelectorAll('dialog[open]')).pop());
      const asked = async (/** @type {string} */ word) => { await p.press('[data-plan-scan-local-remove]'); const text = t('planscan.local.remove.confirm', { name: 'Provstadens system' }); await waitFor(() => top().textContent.includes(text) && !top().querySelector('[data-plan-scan-typed-dialog]'), 5000, 'the question'); Array.from(top().querySelectorAll('.dm-dialog-actions dm-button')).find((b) => b.textContent.trim() === word || b.getAttribute('label') === word).querySelector('button').click(); await waitFor(() => top().querySelector('[data-plan-scan-typed-dialog]'), 5000, 'answered'); };
      await point(100, 75); await p.press('[data-plan-scan-type]'); await p.until('[data-plan-scan-typed-dialog]', 'the dialog again'); await asked(t('common.cancel')); assert.ok(await kept(), 'Avbryt keeps it');
      await asked(t('planscan.local.remove')); await waitFor(async () => !(await kept()), 5000, 'taken away'); await p.press(p.named(t('common.cancel'), '.dm-dialog-actions'), 'Avbryt'); assert.equal(count(), had + 1); }
    await p.press('[data-plan-scan-stop]');
    assert.ok(!p.see('[data-plan-scan-pointing]') && !p.see('[data-plan-scan-pick]'), 'the pointing ended');
    await p.write('[data-plan-scan-scale]', '1000'); await p.write('[data-plan-scan-dpi]', String(sheet.DPI));
    const f = paper().state.fit;
    assert.ok(f.ok && f.sigma < 1.5 && near(f.pixel, sheet.PIXEL, 0.005), JSON.stringify([f.sigma, f.pixel]));
    assert.ok(p.all('[data-plan-scan-off]').every((x) => /\d,\d\d m/.test(x.textContent)), 'each point says how far off: ' + p.all('[data-plan-scan-off]').map((x) => x.textContent));
    assert.ok(!p.see('[data-plan-scan-scale-wrong]'), 'the scale agrees');
    await p.write('[data-plan-scan-scale]', '2000'); assert.ok(p.see('[data-plan-scan-scale-wrong]'), 'and another is told'); await p.write('[data-plan-scan-scale]', '1000');
    assert.ok(!/HMK/.test(p.see('[data-plan-scan]').textContent), 'never said to be HMK\'s');
    // P-1187: the points are there after the plan is closed and read again, before the sheet is placed.
    { const was = paper().state.pairs.map((x) => [x.u, x.v, x.e, x.n]); assert.ok(near(was[3][2], sheet.E, 0.01) && near(was[3][3], sheet.N + 150, 0.01), 'the cross in the plan\'s grid: ' + was[3]);
      const grids = D.require('data/local-grids'); for (const g of await grids.list()) if (g.name === 'Provstadens system') await grids.drop(g.id);
      await waitFor(async () => { const d = Object.values((await notes()).drafts || {})[0]; return d && d.scale === 1000 && d.pairs.length === 4; }, 5000, 'the points in the notes');
      await p.mode('hantera'); await datasets.flushSaves(); await datasets.close(made.plan); await p.open(made.plan); await p.map(); await step(p, 'sheet'); await p.press('[data-plandig-sheet-open]');
      await waitFor(() => { const el = p.see('[data-plan-scan-sheet]'); return el && el._dmSheet && count() === 4; }, 30000, 'the points again');
      assert.deepEqual(paper().state.pairs.map((x) => [x.u, x.v, x.e, x.n]), was); assert.equal(p.see('[data-plan-scan-scale]').value, '1000'); await p.map(); }
    await p.press('[data-plan-scan-place]');
    const kept = await waitFor(async () => { const n = await notes(); return n && n.scans[0]; }, 30000, 'the sheet placed');
    at.made.push(kept.raster);
    await waitFor(() => p.see(`.dm-left [data-overlay-toggle="${kept.raster}"]`), 10000, 'the raster in the list');
    assert.deepEqual([kept.dataset, kept.pairs.length, kept.scale], [made.pics, 4, 1000]); assert.deepEqual((await notes()).drafts, {}, 'nothing left unplaced');
    await waitFor(() => stateOf(p, 'sheet') === 'done', 10000, 'the step done');
    assert.equal(p.shell.store.get().selectedId, made.plan, 'the plan is still the one chosen');
    await p.press('[data-plan-scan-close]');
    await waitFor(() => !p.see('[data-plan-scan-sheet]'), 5000, 'the sheet away'); await p.map();
  }, 120000);

  part('the old provisions written and decided: proposed, uninterpreted and left out', async (assert, p) => {
    await step(p, 'provisions');
    const add = async (text, mark, fill) => {
      const had = p.all('[data-plandig-provision]').length;
      await p.press('[data-plandig-p-add]'); await p.until('[data-plandig-dialog]', 'the dialog');
      await p.write('[data-plandig="original"]', text); await p.write('[data-plandig="mark"]', mark);
      await fill();
      await p.press('.dm-dialog-actions dm-button[variant="primary"]');
      await waitFor(() => !p.see('[data-plandig-dialog]') && p.all('[data-plandig-provision]').length === had + 1, 8000, 'the provision listed');
    };
    await add(HOMES, 'B', async () => {
      const hit = await p.until('[data-plandig-proposal]', 'a proposal', 20000); assert.ok(hit);
      assert.ok(p.all('[data-plandig-proposal] .dm-list-main > span').every((x) => x.scrollWidth <= x.clientWidth + 1 && !x.classList.contains('dm-truncate')), 'the names whole (P-1294)');
      await p.press(() => p.all('[data-plandig-proposal]')[0], 'the first proposal');
      assert.deepEqual([p.see('[data-plandig="choice"]').value, p.see('[data-plandig="kind"]').value], ['current', 'anvandning']);
      assert.ok(/Bostäder/.test(p.see('[data-plandig-entry]').textContent), p.see('[data-plandig-entry]').textContent);
    });
    await add(DOTTED, '', async () => {
      await p.choose('[data-plandig="kind"]', 'egenskap', 'a property provision');
      await p.choose('[data-plandig="choice"]', 'older', 'left as it was');
      await p.write('[data-plandig="query"]', 'mark som inte får');
      await p.until('[data-plandig-result]', 'an interpretation provision', 10000);
      await p.press('[data-plandig-result]', 'the interpretation provision');
      await p.press('.dm-dialog-actions dm-button[variant="primary"]');
      assert.ok(p.see('[data-plandig-dialog]') && p.see('[data-plandig="reason"]').error, 'not without the reason');
      await p.write('[data-plandig="reason"]', 'eftersom bebyggas har bytt innebörd');
    });
    await add('Gränslinje ej avsedd att fastställas', '', async () => { await p.choose('[data-plandig="choice"]', 'out', 'left out'); await p.write('[data-plandig="reason"]', 'Hör inte till planen'); });
    assert.equal(stateOf(p, 'provisions'), 'done');
    assert.deepEqual((await notes()).provisions.map((x) => x.choice), ['current', 'older', 'out']);
  });

  part('the boundary, the use and the property area drawn, and the boundary moved in', async (assert, p) => {
    await step(p, 'boundary');
    await p.press('[data-plandig-boundary-draw]');
    await corners(p, [[-3, -3], [203, -3], [203, 153], [-3, 153]]);
    await step(p, 'boundary');
    assert.equal(stateOf(p, 'boundary'), 'warn', 'whether it is drawn outside is asked');
    await p.choose('[data-plandig-outside]', 'yes', 'outside');
    await p.press('[data-plandig-boundary-move]');
    await waitFor(() => stateOf(p, 'boundary') === 'done', 15000, 'the boundary moved');
    const area = D.require('data/geo').parseGeometry((await rows()).find((r) => r.objekttyp === 'planomrade').geometri);
    const at = area.coordinates[0].map((c) => D.require('data/geo').fromWgs84(c[0], c[1], 3006)); const [w, e] = [Math.min(...at.map((c) => c[0])), Math.max(...at.map((c) => c[0]))];
    assert.ok(near(w, sheet.E, 0.02) && near(e, sheet.E + 200, 0.02), 'to the area itself: ' + [w, e]);
    await p.map();
    await step(p, 'uses');
    await p.press('[data-plandig-draw]');
    const given = await p.until('[data-plan-given]', 'what is drawn'); assert.ok(/Bostäder/.test(given.textContent), 'says what is drawn');
    await corners(p, [[0, 0], [120, 0], [120, 150], [0, 150]]);
    const use = (await rows()).find((r) => r.objekttyp === 'anvandning');
    assert.deepEqual([use.beteckning, use.formulering, JSON.parse(use.egenskaper).ursprungligBestammelseformulering], ['B', 'Bostäder', HOMES]);
    await waitFor(() => stateOf(p, 'uses') === 'done', 8000, 'the uses done');
    // The property provision on the whole of the use area: what was drawn last is the one chosen, so a click on it would let it go.
    await p.press('[data-plan-edit="done"]'); await p.map();
    await step(p, 'properties');
    await p.drawnAgain(() => p.press('[data-plandig-chosen]'), 'the property provision');
    const prop = (await rows()).find((r) => r.objekttyp === 'egenskap');
    assert.ok(prop && prop.geometri === use.geometri && prop.formulering.includes(DOTTED.replace(/\.$/, '')) && /bytt innebörd/.test(prop.formulering), JSON.stringify(prop));
    // Undone and done again; the notes are no part of the plan's log.
    const before = JSON.stringify(await notes());
    await p.edit(); await p.tool('undo'); await waitFor(async () => (await rows()).length === 2, 20000, 'the property provision taken away'); await p.map();
    assert.equal(JSON.stringify(await notes()), before, 'the notes stay when the plan is undone');
    // A change draws the plan as the rows change and once more when they are saved, so a drawing is no sign that a step is done: the rows are waited for.
    await p.tool('redo'); await waitFor(async () => (await rows()).length === 3, 20000, 'the area, the use and the property provision'); await p.map(); await p.editDone();
  }, 120000);

  part('Kontrollera asks what is left of the digitising, and the file for delivery holds the old wordings', async (assert, p) => {
    const keys = async () => (await D.ensure(['bearbeta'], () => D.require('data/kind-checks')).then(async (k) => k.run(await datasets.get(made.plan), 'plan'))).flatMap((x) => x.findings.map((f) => f.key));
    assert.ok(!(await keys()).some((k) => /outside|undecided/.test(k) && /plan\.(outside|undecided)/.test(k)), 'nothing left to answer: ' + (await keys()));
    const work = D.require('data/plan-work'); const was = await work.read(made.plan);
    await work.write(made.plan, { outside: { drawn: '' }, provisions: was.provisions.concat([{ id: 'x', original: 'Något mer' }]) });
    const asked = await keys();
    assert.ok(asked.includes('kindcheck.plan.outside.unasked') && asked.includes('kindcheck.plan.undecided'), asked.join());
    await work.write(made.plan, was);
    await D.require('data/plan-edit').setFacts(made.plan, { syfte: 'Bostäder i kvarteret Provet', beteckning: '1880-P65/1', handlingar: [{ roll: 'planbeskrivning', namn: 'Planbeskrivning', lank: 'https://example.org/b.pdf' }, { roll: 'plankarta', namn: 'Plankarta', lank: 'https://example.org/k.pdf' }], kvalitet: { korrigeradeGranser: 'false', kontrolleratPlaneringsunderlag: 'false', digitaliseringsniva: 'komplett' } });
    const file = await (await D.ensure(['export', 'plan'], () => D.require('io/exporters/detaljplan'))).build(made.plan);
    assert.deepEqual(D.require('tests/fixtures/detaljplan-schema').faults(file), [], 'as the schemas ask');
    const text = JSON.stringify(file);
    assert.ok(text.includes(HOMES) && text.includes(DOTTED) && !text.includes('planWork') && !text.includes('Gränslinje ej avsedd'), 'the old wordings, and none of the notes');
    const plan = file.features[0].properties;
    assert.deepEqual([plan.typ, plan.status, plan.plangeometri[0].geometrimetadata.lagesbestamningsmetodIPlan.typ], ['stadsplan', 'laga kraft', 'vektorisering av analogt material']);
    assert.deepEqual(p.asked, [], 'nothing asked for or fetched on the whole way');
  });
  end();
})();

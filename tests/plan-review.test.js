// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The interpretation of an older plan reviewed (P-1059): what there is to review and when a review no longer holds, where an area is
 * on its sheet, the marks that go into the plan file and come back out of it, the annex, and a person's way through the review in the
 * plan's inspector (tests/person). A made-up town plan (tests/fixtures/plan-sheet).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { journey, waitFor, wait } = D.require('tests/person');
  const sheet = D.require('tests/fixtures/plan-sheet');
  const { t } = D.require('ui/i18n');
  const datasets = D.require('data/datasets');
  const ORIGINAL = 'Med B betecknat område får användas endast för bostadsändamål.';
  const rowsOf = async (id) => { const cols = (await datasets.columns(id)).map((c) => c.name); return (await datasets.allRows(id)).map((r) => /** @type {any} */ (Object.fromEntries(cols.map((c, i) => [c, r[i]])))); };
  const poly = (...box) => ({ type: 'Polygon', coordinates: [sheet.ring(.../** @type {[number, number, number, number]} */ (box)).map(([e, n]) => sheet.lonLat(e, n))] });
  const facts = (row) => JSON.parse(row.egenskaper || '{}');
  /** A plan with its sheet in place, a boundary, two uses of one provision, and a provision nobody has placed. */
  async function plan(made) {
    await D.ensure(['recipes', 'bearbeta', 'raster', 'plan', 'export', 'import']); const scan = D.require('data/plan-scan'); const work = D.require('data/plan-work'); const planEdit = D.require('data/plan-edit'); const cat = D.require('data/plan-catalog');
    const pics = await D.require('io/import').runFiles([await sheet.file()], { format: 'images' }, 'Stadsplanekartan'); made.push(pics.id);
    const ds = await D.require('data/plan-new').createDetailed({ name: 'Stadsplan för kvarteret Provet', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumLagakraft: '1965-06-10' }); made.push(ds.id);
    const file = (await D.require('data/underlays').filesOf(await datasets.get(pics.id), 'image'))[0].name; const item = { dataset: pics.id, kind: 'image', file }; const got = await scan.sheet(item); const pairs = sheet.pairs([[0, 0], [200, 0], [200, 150], [0, 150]]);
    const kept = await scan.keep(ds.id, Object.assign({}, item, { pairs, transform: 'helmert', scale: 1000, dpi: sheet.DPI }), got.canvas, scan.fit(pairs), 3006); made.push(kept.raster.id);
    const homes = (await cat.search('Bostäder', { typ: 'anvandning', current: true, limit: 50 })).find((e) => e.formulering === 'Bostäder');
    await work.write(ds.id, { provisions: [{ id: 'b', kind: 'anvandning', mark: 'B', original: ORIGINAL, choice: 'current', entry: homes.uuid, turn: 'reworded', place: Object.assign({ box: [0.5, 0.4, 0.7, 0.5] }, item) }, { id: 'o', kind: 'egenskap', original: 'Gränslinje ej avsedd att fastställas', choice: 'out', reason: 'Hör inte till planen' }] });
    const spec = work.specOf((await work.read(ds.id)).provisions[0], homes);
    await planEdit.addProvision(ds.id, { objekttyp: 'planomrade', geometry: poly(0, 0, 200, 150) });
    for (const box of [[0, 0, 60, 150], [60, 0, 120, 150]]) await planEdit.addProvision(ds.id, Object.assign({ objekttyp: 'anvandning', geometry: poly(...box) }, spec));
    return { id: ds.id, pics: pics.id, item, work, planEdit, review: D.require('data/plan-review'), items: async () => work.reviews(await work.read(ds.id), await rowsOf(ds.id)) };
  }

  test('plan review: what is said of a provision goes to its areas, an area keeps its own answer, and a changed shape is to be reviewed again', async (assert) => {
    const made = [];
    try {
      const x = await plan(made); let all = await x.items();
      assert.deepEqual(all.map((i) => [i.type, i.state]), [['area', ''], ['provision', ''], ['provision', ''], ['area', ''], ['area', '']]); assert.equal(await x.review.left(x.id), 5);
      const [boundary, homes, out, one, two] = all;
      // Unsure asks for the reason and for less than good; a quality for both its answers; an adjusted boundary for a corrected one.
      assert.deepEqual(x.review.wrong(one, { state: 'unsure' }), { beskrivningAnvandbarhet: 'why', anvandbarhet: 'unsure' }); assert.deepEqual(x.review.wrong(out, { state: 'unsure' }), { beskrivningAnvandbarhet: 'why' });
      assert.deepEqual(x.review.wrong(one, { state: 'ok', line: 'corrected' }), { lines: 'corrected' }); assert.deepEqual(x.review.wrong(one, { state: 'ok', lines: 'false' }), { basis: 'quality' }); assert.deepEqual(x.review.wrong(one, { state: 'ok' }), {});
      await x.review.finish(x.id, two, { state: 'unsure', who: 'Granskaren', line: 'property', anvandbarhet: 'låg', beskrivningAnvandbarhet: 'Gränsen syns inte under byggnaden.' });
      const done = await x.review.finish(x.id, homes, { state: 'ok', turn: 'same', anvandbarhet: 'medel', beskrivningAnvandbarhet: 'Tolkad av kommunen.', lines: 'false', basis: 'true' }); assert.equal(done.changed, 2);
      const row = async (i) => facts((await rowsOf(x.id)).find((r) => String(r.objektid) === i.id));
      const [a, b] = [await row(one), await row(two)]; const quality = { korrigeradeGranser: false, kontrolleratPlaneringsunderlag: true };
      assert.deepEqual([a.anvandbarhet, a.beskrivningAnvandbarhet, a.kvalitetsbeskrivning, a.ursprungligBestammelseformulering], ['medel', 'Tolkad av kommunen.', quality, ORIGINAL]); assert.deepEqual([b.anvandbarhet, b.beskrivningAnvandbarhet, b.kvalitetsbeskrivning], ['låg', 'Gränsen syns inte under byggnaden.', quality], 'its own answer stays');
      await x.review.finish(x.id, boundary, { state: 'ok', line: 'map', anvandbarhet: 'medel', beskrivningAnvandbarhet: D.require('data/plan-exchange').DIGITISED }); await x.review.finish(x.id, out, { state: 'ok' }); await x.review.finish(x.id, one, { state: 'ok', line: 'map', anvandbarhet: 'medel', beskrivningAnvandbarhet: 'Tolkad av kommunen.', lines: 'false', basis: 'true' });
      all = await x.items(); assert.deepEqual(all.map((i) => i.state), ['ok', 'ok', 'ok', 'ok', 'unsure']); assert.equal(all[4].who, 'Granskaren'); assert.equal(await x.review.left(x.id), 0);
      // Where an area is on the sheet: the corner of the block as the sheet was drawn.
      const at = x.review.placeOf(two.row, await x.work.read(x.id)); const want = [sheet.at(60, 0), sheet.at(120, 0), sheet.at(120, 150), sheet.at(60, 150)]; const near = (p, q) => Math.abs(p - q) < 0.002;
      assert.ok(near(at.box[0], Math.min(...want.map((c) => c[0])) / sheet.WIDTH) && near(at.box[3], Math.max(...want.map((c) => c[1])) / sheet.HEIGHT), JSON.stringify(at.box)); assert.equal(at.dataset, x.pics);
      // Another shape is another proposal; undone, the review holds again.
      await x.planEdit.setGeometry(x.id, one.id, poly(0, 0, 60, 140)); assert.equal((await x.items()).find((i) => i.id === one.id).state, ''); await x.planEdit.undo(x.id); assert.equal((await x.items()).find((i) => i.id === one.id).state, 'ok');
      // The kind check: complete is not said of what nobody has looked at.
      const keys = async () => D.require('data/kind-checks').run(await datasets.get(x.id), 'plan').then((s) => s.flatMap((y) => y.findings.map((f) => f.key + ' ' + f.status)).filter((k) => /plan\.review/.test(k)));
      assert.deepEqual(await keys(), ['kindcheck.plan.review.done ok', 'kindcheck.plan.review.unsure warn', 'kindcheck.plan.review.place warn']);
      await x.planEdit.setFacts(x.id, { kvalitet: { korrigeradeGranser: false, kontrolleratPlaneringsunderlag: true, digitaliseringsniva: 'komplett' } }); await x.planEdit.setGeometry(x.id, one.id, poly(0, 0, 60, 140)); assert.ok((await keys()).includes('kindcheck.plan.review.early fail'), String(await keys())); await x.planEdit.undo(x.id);
      // The file has the marks, and comes back with them; the notes stay.
      const built = await D.require('io/exporters/detaljplan').build(x.id); const text = JSON.stringify(built); assert.deepEqual(D.require('tests/fixtures/detaljplan-schema').faults(built), []);
      assert.ok(!/osakertLage|planWork|Granskaren|Gränslinje ej avsedd/.test(text), 'nothing of the notes, and no osakertLage');
      const back = await D.require('io/import').run(new File([text], 'plan.json', { type: 'application/json' }), {}, null, 'Tillbaka'); made.push(back.id);
      const pick = (r) => { const f = facts(r); return [r.objekttyp, f.anvandbarhet, f.beskrivningAnvandbarhet, f.kvalitetsbeskrivning, f.ursprungligBestammelseformulering]; }; const uses = async (id) => (await rowsOf(id)).filter((r) => r.objekttyp === 'anvandning').map(pick);
      assert.deepEqual(await uses(back.id), await uses(x.id)); const info = (await datasets.get(back.id)).plan; assert.deepEqual([info.anvandbarhet, info.beskrivningAnvandbarhet], ['medel', D.require('data/plan-exchange').DIGITISED]);
      // The annex has what the file has no room for, and the plan's other papers say what a digitised plan is.
      const meta = await datasets.get(x.id); const formats = D.require('io/export').formatsFor(meta).map((f) => f.id); assert.ok(formats.includes('plan-interpretation') && !D.require('io/export').formatsFor(await datasets.get(back.id)).map((f) => f.id).includes('plan-interpretation'));
      const annex = await D.require('docgen/plan-interpretation').toDocx(x.id, meta, await rowsOf(x.id)); assert.ok(annex.size > 2000);
      const notes = await x.work.read(x.id); const words = D.require('docgen/plan-interpretation').toMarkdown(meta.plan, await x.items(), { nameOf: () => 'Kartan', factsOf: (i) => x.review.factsOf(i, meta.plan), placeOf: (r) => x.review.placeOf(r, notes), became: () => 'B Bostäder' });
      for (const w of [ORIGINAL, 'Oförändrad', 'stadsplan.png', '50–70 % från vänster', 'Tas inte med', 'Tagen från fastighetsgräns', 'Osäker, Granskaren', 'ersätter inte originalhandlingen']) assert.ok(words.replace(/\\/g, '').includes(w), w + ': ' + words);
      assert.ok((await D.require('viz/plan-sheet').inputOf(meta, await rowsOf(x.id))).digitised); assert.ok(D.require('docgen/plan-description').toMarkdown(meta.plan, [], [], true).text.includes('ersätter inte originalhandlingen'));
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 120000);

  // ---- a person's way ----
  const it = {}; const { part, end } = journey('an interpretation reviewed', test);
  const said = (p) => p.see('[data-planreview-one]') && p.see('[data-planreview-one]').getAttribute('data-planreview-one');
  part('the boundary, a provision and an area gone through, one marked as unsure, and the place in the document pointed out', async (assert, p, at) => {
    const x = await plan(at.made); it.x = x; await x.planEdit.setGeometry(x.id, (await x.items())[3].id, poly(0, 0, 55.4, 150)); await p.shell.reloadDatasets(); await p.open(x.id); await p.map();
    await waitFor(() => p.see('[data-plandig-step="review"]'), 15000, 'the step'); if (p.see('[data-plandig-step="review"] .dm-list-item').getAttribute('aria-expanded') !== 'true') await p.press(() => p.see('[data-plandig-step="review"] .dm-list-item'), 'the step');
    const items = await x.items(); await waitFor(() => said(p) === items[0].id, 10000, 'the boundary first');
    const one = () => p.see('[data-planreview-one] strong') || Array.from(document.querySelectorAll('strong')).find((e) => e.textContent === t('planreview.one', { n: 1, all: 5 })); assert.equal(one() && one().textContent, t('planreview.one', { n: 1, all: 5 }), 'which of them is shown (G626)');
    await waitFor(() => p.see('[data-planreview-piece="done"]'), 15000, 'the piece of the original'); assert.ok(p.see('[data-planreview-piece]').width > 100);
    await p.write('[data-planreview-who]', 'Granskaren'); await waitFor(async () => (await x.work.read(x.id)).reviewer === 'Granskaren', 5000, 'the reviewer kept');
    await p.press('[data-planreview-boverket]'); assert.ok(p.see('[data-planreview-field="beskrivningAnvandbarhet"]').value.includes('originalhandlingen'));
    await p.choose('[data-planreview-field="line"]', 'map', 'where it comes from'); await p.press('[data-planreview-ok]'); await waitFor(() => said(p) === 'b', 15000, 'on to the provision');
    // Unsure: not without the reason and a lower usability.
    await p.press('[data-planreview-unsure]'); await waitFor(() => p.see('[data-planreview-field="beskrivningAnvandbarhet"]').error, 5000, 'asked why'); assert.equal((await x.items())[1].state, '');
    await p.write('[data-planreview-field="beskrivningAnvandbarhet"]', 'Texten är svårläst.'); await p.choose('[data-planreview-field="anvandbarhet"]', 'medel', 'the usability'); await p.press('[data-planreview-unsure]'); await waitFor(() => said(p) === 'o', 15000, 'on to the next');
    assert.deepEqual((await x.items()).map((i) => i.state), ['ok', 'unsure', '', '', '']); assert.equal((await rowsOf(x.id)).filter((r) => facts(r).beskrivningAnvandbarhet === 'Texten är svårläst.').length, 2, 'on both its areas');
    // The provision left out has no place yet: a box round it on the page.
    await p.map(); await p.until('[data-planreview-note="noplace"]', 'no place'); await p.press('[data-planreview-point]'); await p.until('[data-planreview-place-dialog]', 'the dialog');
    const page = await waitFor(() => { const c = p.see('[data-planreview-page]'); return c && c.width >= 1000 && c.getBoundingClientRect().height > 100 && c; }, 15000, 'the page'); const box = page.getBoundingClientRect();
    const fire = (type, fx, fy) => page.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 1, button: 0, clientX: box.left + fx * box.width, clientY: box.top + fy * box.height }));
    fire('pointerdown', 0.2, 0.1); fire('pointermove', 0.3, 0.15); fire('pointermove', 0.4, 0.2); fire('pointerup', 0.4, 0.2); assert.equal(p.see('[data-planreview-said]').textContent, t('planreview.place.boxed'));
    await p.press('.dm-dialog-actions dm-button[variant="primary"]'); const place = await waitFor(async () => (await x.work.read(x.id)).provisions[1].place, 8000, 'the place kept');
    assert.ok(place.dataset === x.pics && [0.2, 0.1, 0.4, 0.2].every((v, i) => Math.abs(place.box[i] - v) < 0.01), JSON.stringify(place)); await waitFor(() => p.see('[data-planreview-piece="done"]'), 15000, 'the piece shown');
    // The rest, and the step is done. Reviewed ones can be looked at again.
    for (let i = 0; i < 3; i++) { const was = said(p); await p.press('[data-planreview-ok]'); await waitFor(() => said(p) !== was, 15000, 'the next'); await p.map(); }
    await waitFor(() => p.see('[data-plandig-step="review"]').getAttribute('data-state') === 'done', 10000, 'the step done'); assert.ok(p.see('[data-planreview-note="done"]'));
    const all = p.see('[data-planreview-all]'); all.checked = true; all.dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => said(p), 5000, 'shown again'); await p.press('[data-planreview-next]'); await wait(50); assert.equal(said(p), 'b');
    assert.ok(Array.from(document.querySelectorAll('strong')).some((e) => e.textContent === t('planreview.one', { n: 2, all: 5 })), 'the count goes with what is shown (G626)');
    // What lies in no use is a share with the language's own decimal sign, over the map while the plan is drawn (G631).
    await p.edit();
    const structure = await waitFor(() => { const e = p.see('[data-plan-structure="fail"]'); return e && Array.from(e.querySelectorAll('dm-badge'), (b) => b.textContent.trim()).find((x) => /\d\D\d/.test(x)); }, 15000, 'the marks of the structure'); assert.ok(structure.includes(D.require('ui/i18n').formatNumber(42.3)) && !structure.includes('42.3'), structure);
    assert.deepEqual(p.asked, [], 'nothing fetched');
  }, 150000);
  end();
})();

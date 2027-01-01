// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person makes a detailed plan from nothing to the delivery (B-168), through the interface alone (tests/person): a new plan, a base
 * map from a file, the plan area, uses, provisions with a height and a line, the checks and what they find mended, 3D, the plan map
 * as a sheet, the provisions with their motives in Word, the delivery, and the delivery opened again. Modules only read the outcome.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('maps.overlays');
  const { test } = D.require('tests/harness');
  const { journey, waitFor, wait } = D.require('tests/person');
  const { t } = D.require('ui/i18n');
  const datasets = D.require('data/datasets');
  const geo = D.require('data/geo');
  const B = 'f9e056a6-cda8-4b92-a15d-dc70d61dfa36';
  const NOCK = 'ee5f8de3-89b0-479a-a5cb-7439d40623e8';
  /** The plan area, 200 × 150 m in Örebro, in SWEREF 99 TM; the points below count from its south-west corner. */
  const E = 512000; const N = 6571000;
  const en = (e, n) => [E + e, N + n];
  const ll = (e, n) => geo.toWgs84({ type: 'Point', coordinates: en(e, n) }, 'EPSG:3006').coordinates;
  const box = (w, s, e, n) => [en(w, s), en(e, s), en(e, n), en(w, n)];
  const ring = (w, s, e, n) => [ll(w, s), ll(e, s), ll(e, n), ll(w, n), ll(w, s)];
  /** The choice of format in Exportera. */
  /** Fler alternativ in Exportera, where every format is (X3). */
  const openFormats = async () => { for (let i = 0; i < 100 && !document.querySelector('[data-format-more]'); i++) await new Promise((r) => setTimeout(r, 50)); for (const x of /** @type {any} */ (document.querySelectorAll('[data-format-more]'))) x.open = true; };
  const FORMAT = `.dm-center dm-select[label="${t('export.format')}"]`;
  const near = (a, b, d) => Math.abs(a - b) <= d;

  const made = {};
  /** What the parts before number `n` leave: the plan as far as it had come, open where the part begins. */
  async function from(n, p, at) {
    await D.ensure(['recipes']);
    const edit = D.require('data/plan-edit'); const catalog = D.require('data/plan-catalog');
    const meta = await D.require('data/plan-new').createDetailed({ name: 'Kvarteret Resan', beteckning: 'DP 2026:9', kommunkod: '1880', syfte: 'Bostäder i fyra våningar och en gata' });
    made.plan = meta.id; at.made.push(meta.id);
    const shape = (...a) => ({ type: 'Polygon', coordinates: [ring(...a)] });
    const entryOf = async (typ, re) => (await catalog.common(typ)).find((e) => re.test(`${e.beteckning} ${e.formulering}`));
    if (n > 2) {
      await edit.addProvision(meta.id, { objekttyp: 'planomrade', geometry: shape(0, 0, 200, 150) });
      made.use = await edit.addProvision(meta.id, { objekttyp: 'anvandning', geometry: shape(0, 0, 120, 150), entry: await catalog.get(B) });
      await edit.addUse(meta.id, made.use, await entryOf('anvandning', /Centrum/));
    }
    if (n > 3) await edit.addProvision(meta.id, { objekttyp: 'egenskap', geometry: shape(10, 10, 100, 140), entry: await catalog.get(NOCK), values: { 'höjd': '14,5' }, etikett: 'Husen ska inte skymma kyrkan.' });
    if (n > 4) await edit.addProvision(meta.id, { objekttyp: 'anvandning', geometry: shape(120, 0, 200, 150), entry: await entryOf('anvandning', /GATA/) });
    if (n > 6) await edit.setFacts(meta.id, { genomforandetid: '60', status: 'samråd', datumStatusforandring: '2026-11-02' });
    await p.open(meta.id);
    await p.map();
    if (n === 2 || n === 3) await p.edit();
  }
  const { part, end } = journey('journey, a detailed plan', test, from);
  const rows = async (id = made.plan) => {
    const cols = (await datasets.columns(id)).map((c) => c.name);
    return (await datasets.allRows(id)).map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
  };
  const count = async () => (await datasets.get(made.plan)).rowCount;
  const chosen = (p) => { const el = p.see('.dm-right [data-plan-area-edit]'); return el ? el.getAttribute('data-plan-area-edit') : ''; };

  part('a new plan from Hantera opens over its municipality, ready to draw', async (assert, p, at) => {
    await p.mode('hantera');
    await p.menu('.dm-left [data-new-dataset]', t('import.sources.newdetailplan'));
    await p.until('[data-newdetailplan-form]', 'the form', 15000);
    await p.choose('[data-newdetailplan="kommunkod"]', /Örebro/, 'the municipality');
    assert.equal(p.see('[data-newdetailplan="crs"]').value, 'EPSG:3009', 'its zone proposed');
    // The corners below are in SWEREF 99 TM, so it is chosen instead of the zone proposed.
    await p.choose('[data-newdetailplan="crs"]', 'EPSG:3006', 'the coordinate system');
    await p.write('[data-newdetailplan="name"]', 'Kvarteret Resan');
    await p.write('[data-newdetailplan="beteckning"]', 'DP 2026:9');
    await p.write('[data-newdetailplan="syfte"]', 'Bostäder i fyra våningar och en gata');
    await p.press('[data-newdetailplan-create]');
    await p.until('[data-newdetailplan-done]', 'the plan made', 15000);
    // The list of datasets is read again beside the form, so the plan may come to it a moment after the form says it is made.
    const named = () => p.shell.store.get().datasets.find((d) => d.name === 'Kvarteret Resan');
    for (let i = 0; i < 100 && !named(); i++) await new Promise((r) => setTimeout(r, 50));
    const ds = named();
    assert.ok(ds, 'in the list');
    made.plan = ds.id; at.made.push(ds.id);
    assert.equal(ds.plan.kommunkod, '1880', 'the municipality kept while the rest was written');
    assert.deepEqual(['name', 'beteckning', 'syfte', 'kommunkod'].map((k) => p.see(`[data-newdetailplan="${k}"]`).value || ''), ['', '', '', '1880'], 'the form ready for the next plan, in the same municipality');
    await p.press('[data-newdetailplan-draw]');
    const { handle } = await p.map();
    await p.until('[data-plan-edit-bar]', 'editing from the start', 15000);
    assert.equal(p.see('[data-plan-edit-target]').value, 'dp:planomrade', 'the plan area first');
    assert.ok(handle.ol.extent.containsCoordinate(handle.viewExtent(), handle.toMap(ll(100, 75))), 'the map shows the municipality');
    assert.ok(handle.view.getResolution() < 300, 'and not the whole country: ' + handle.view.getResolution() + ' m per pixel');
    assert.ok(p.see('.dm-center [data-plan-edit-hint]').textContent.trim(), 'and says what to do first');
  });

  part('a base map from a file, shown under the drawing', async (assert, p, at) => {
    const feature = (namn, w, s, e, n) => ({ type: 'Feature', properties: { namn }, geometry: { type: 'Polygon', coordinates: [ring(w, s, e, n)] } });
    const file = new File([JSON.stringify({ type: 'FeatureCollection', features: [feature('Resan 1', 0, 0, 120, 150), feature('Resan 2', 120, 0, 200, 150), feature('Byggnad', 30, 30, 60, 50)] })], 'grundkarta.geojson', { type: 'application/geo+json' });
    const base = await p.takeIn([file]);
    made.base = base.id; at.made.push(base.id);
    assert.equal(base.rowCount, 3, 'the three areas of the base map');
    await p.mode('bearbeta');
    await p.pick(made.plan);
    await p.edit();
    await p.press(`.dm-left [data-overlay-toggle="${made.base}"]`, 'the eye beside the base map');
    await p.until('.dm-right [data-plan-overlays]', 'the base map in the inspector', 15000);
    const { handle } = await p.map();
    await waitFor(() => { const v = handle.viewExtent(); return handle.ol.extent.containsCoordinate(v, handle.toMap(ll(100, 75))) && handle.view.getResolution() < 3; }, 8000, 'the map gone to the base map');
  });

  part('the plan area and a use by their corners, with a second use added to the first', async (assert, p) => {
    await p.drawExact('drawArea', box(0, 0, 200, 150), 'the plan area');
    await waitFor(async () => (await count()) === 1, 10000, 'the plan area');
    await waitFor(() => p.see('[data-plan-edit-target]') && p.see('[data-plan-edit-target]').value === 'dp:anvandning', 5000, 'the uses next');
    await p.choose('[data-plan-dp-provision]', B, 'the use Bostäder');
    await p.drawExact('drawArea', box(0, 0, 120, 150), 'the use');
    const drawn = await rows();
    const use = drawn.find((r) => r.objekttyp === 'anvandning');
    assert.ok(use && use.katalogreferens === B, 'Bostäder drawn: ' + JSON.stringify([drawn.map((r) => [r.objekttyp, r.katalogreferens]), Array.from(new Set(p.told())).slice(-4)]));
    await waitFor(() => chosen(p) === use.objektid, 8000, 'the new use chosen');
    made.use = use.objektid;
    await wait(300);
    await p.press('[data-plan-use-add]');
    await p.choose('[data-plan-use-new]', /Centrum/, 'a second use');
    await p.drawnAgain(() => p.press('[data-plan-use-confirm]'), 'the second use');
    const uses = (await rows()).filter((r) => r.objekttyp === 'anvandning');
    assert.deepEqual(uses.map((r) => r.beteckning).sort(), ['B', 'C'], 'one area with both');
    assert.equal(uses[0].geometri, uses[1].geometri);
  });

  part('a height with its motive, and a line found in the catalogue', async (assert, p) => {
    await p.choose('[data-plan-edit-target]', 'dp:egenskap', 'property areas');
    await p.choose('[data-plan-dp-provision]', NOCK, 'the height');
    await p.drawExact('drawArea', box(10, 10, 100, 140), 'the height\'s area');
    await waitFor(() => p.see('.dm-right [data-plan-area-variable]'), 8000, 'the height to fill in');
    await wait(300);
    await p.write('.dm-right [data-plan-area-variable]', '14,5');
    await p.write('.dm-right [data-plan-area-motive]', 'Husen ska inte skymma kyrkan.');
    await p.drawnAgain(() => p.press('.dm-right [data-plan-area-save]'), 'the height saved');
    const height = (await rows()).find((r) => r.objekttyp === 'egenskap');
    assert.ok(/14[,.]5/.test(height.formulering) && height.etikett === 'Husen ska inte skymma kyrkan.', JSON.stringify([height.formulering, height.etikett]));
    assert.equal(p.see('[data-plan-edit-target]').value, 'dp:egenskap', 'the next one is a property provision too');
    // Where the person has gone in the map it stays: zoomed in, the change does not throw the view out again.
    await p.tool('zoomIn'); await wait(500);
    const before = (await p.map()).handle.view.getResolution();
    await p.press('[data-plan-dp-search]');
    await p.write('[data-plan-dp-query]', 'utfart');
    const hit = await p.until('[data-plan-dp-result]', 'a result for utfart');
    assert.ok(/utfart/i.test(hit.textContent), hit.textContent);
    await p.press(() => p.all('[data-plan-dp-result]').find((x) => /utfartsförbud|utfart får inte/i.test(x.textContent)) || hit, 'the provision found');
    // Within what the map shows: typed corners outside it would rightly widen the view.
    await p.drawExact('drawLine', [en(120, 45), en(120, 105)], 'the line');
    const line = (await rows()).find((r) => /LineString/.test(String(r.geometri)));
    assert.ok(line && /utfart/i.test(line.formulering), 'the line in the plan');
    const after = (await p.map()).handle.view.getResolution();
    assert.ok(near(after / before, 1, 0.01), 'the map stays where the person was: ' + before + ' to ' + after);
    // Undone and done again, by the buttons.
    const n = await count();
    await p.drawnAgain(() => p.tool('undo'), 'Ångra');
    assert.equal(await count(), n - 1, 'Ångra takes the line away');
    await p.drawnAgain(() => p.tool('redo'), 'Gör om');
    assert.equal(await count(), n, 'Gör om brings it back');
  });

  part('the checks find the gap, lead to the plan, and are content once it is filled', async (assert, p) => {
    await p.mode('kontrollera');
    await p.until('[data-kontrollera-kind]', 'the checks', 30000);
    const gap = p.see('[data-kindcheck-finding="kindcheck.plan.gaps"]');
    assert.ok(gap && gap.getAttribute('data-kindcheck-status') === 'fail', 'the part without a use is found');
    await p.press('[data-kindcheck-finding="kindcheck.plan.gaps"]', 'the finding');
    // Each gap is named by the use beside it, and opens there (DP-0002); the way to draw stands beside them.
    assert.ok(p.see('.dm-right [data-kindcheck-object]'), 'the place of the gap');
    await p.press('.dm-right [data-kindcheck-mend]', 'the way to mend it');
    await waitFor(() => p.shell.store.get().mode === 'rita', 15000, 'Rita');
    await p.edit();
    await p.tool('fill');
    await waitFor(() => p.see('.dm-plan-view[data-plan-filling]'), 5000, 'waiting for the click');
    await p.choose('[data-plan-dp-provision]', /GATA/, 'the street');
    await p.drawnAgain(() => p.clickMap(ll(165, 75)), 'the gap filled');
    const street = (await rows()).find((r) => r.objekttyp === 'anvandning' && /GATA/.test(r.beteckning));
    assert.ok(street, 'a street in the gap: ' + p.told().join('; '));
    await p.editDone();
    await p.mode('kontrollera');
    await p.until('[data-kontrollera-kind]', 'the checks again', 30000);
    const bad = p.all('[data-kindcheck-status="fail"]').map((x) => x.textContent.trim());
    assert.deepEqual(bad, [], 'nothing wrong is left');
  });

  part('3D shows the volume of the height', async (assert, p) => {
    await p.mode('bearbeta');
    await p.map();
    await p.press(() => p.all('.dm-center [data-view-tabs] [role="tab"]').find((x) => x.textContent.trim() === t('bearbeta.tab.plan.3d')), 'the tab 3D');
    const el = await p.until('.dm-center .dm-plan-3d[data-plan-3d-volumes]', 'the plan in 3D', 30000);
    assert.equal(el.getAttribute('data-plan-3d-volumes'), '1', 'one volume');
    await p.press(() => p.all('.dm-center [data-view-tabs] [role="tab"]').find((x) => x.textContent.trim() === t('bearbeta.tab.plan.map')), 'the tab with the map');
    await p.map();
  });

  part('the period the checks miss: filled in from the finding, refused when wrong, undone and done again', async (assert, p) => {
    await p.mode('kontrollera');
    await p.press('[data-kindcheck-finding="kindcheck.plan.time.missing"]', 'the period said missing', 30000);
    await p.press('.dm-right [data-kindcheck-mend="facts"]', 'the way to the facts');
    await p.until('[data-plan-fact="genomforandetid"]', 'the plan\'s facts', 20000);
    await p.choose('[data-plan-fact="status"]', 'samråd', 'the status');
    await p.write('[data-plan-fact="genomforandetid"]', '60');
    await p.press(p.named(t('common.save'), '.dm-dialog-actions'), 'Spara');
    const since = p.see('[data-plan-fact="datumStatusforandring"]');
    assert.ok(since && since.getAttribute('error') === t('plan.facts.err.status.date'), 'the new status asks for its day');
    await p.write('[data-plan-fact="datumStatusforandring"]', '2026-11-02');
    await p.write('[data-plan-fact="genomforandetid"]', 'fem år');
    await p.press(p.named(t('common.save'), '.dm-dialog-actions'), 'Spara');
    const field = p.see('[data-plan-fact="genomforandetid"]');
    assert.ok(field && field.getAttribute('error') === t('plan.facts.err.time'), 'said in the field, and the dialog stays');
    await p.write('[data-plan-fact="genomforandetid"]', '60');
    await p.press(p.named(t('common.save'), '.dm-dialog-actions'), 'Spara');
    await waitFor(async () => ((await datasets.get(made.plan)).plan || {}).genomforandetid === '60', 8000, 'the period kept');
    const facts = async () => (await datasets.get(made.plan)).plan;
    assert.deepEqual([(await facts()).syfte, (await facts()).status], ['Bostäder i fyra våningar och en gata', 'samråd'], 'the purpose untouched');
    await p.edit();
    await p.tool('undo');
    await waitFor(async () => !(await facts()).genomforandetid, 8000, 'Ångra takes the facts back');
    await p.map();
    await p.tool('redo');
    await waitFor(async () => (await facts()).genomforandetid === '60' && (await facts()).status === 'samråd', 8000, 'Gör om brings them again');
    await p.map();
    await p.editDone();
  });

  part('the plan map as a sheet, chosen in Exportera with its preview', async (assert, p) => {
    await p.mode('exportera');
    await openFormats(); await p.choose(FORMAT, 'plan-sheet-svg', 'the format');
    await p.choose('[data-sheet-paper]', 'A2', 'the paper');
    await p.choose('[data-sheet-status]', /Samråd/, 'the document\'s status');
    await waitFor(() => /A2/.test((p.see('[data-sheet-about]') || {}).textContent || ''), 20000, 'the preview on A2');
    p.saved.length = 0;
    await p.press('.dm-center [data-course="export"]', 'Exportera');
    const file = await waitFor(() => p.saved[0], 30000, 'the sheet');
    const svg = await file.blob.text();
    assert.ok(/\.svg$/.test(file.name) && svg.includes('width="594mm"'), file.name);
    const plain = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement.textContent.replace(/\s+/g, '');
    for (const word of ['Kvarteret Resan', 'Bostäder', '14,5', 'laga kraft', 'RH 2000']) assert.ok(plain.includes(word.replace(/\s+/g, '')), 'on the sheet: ' + word);
  });

  part('the provisions with purpose and motives in Word', async (assert, p) => {
    await p.mode('exportera');
    p.saved.length = 0;
    await openFormats(); await p.choose(FORMAT, 'plan-provisions', 'the format');
    await p.press('.dm-center [data-course="export"]', 'Exportera');
    const file = await waitFor(() => p.saved[0], 30000, 'the document');
    assert.ok(/\.docx$/.test(file.name), file.name);
    const zip = D.require('platform/storage/zip');
    const xml = zip.text((await zip.readZip(file.blob))['word/document.xml']);
    const plain = new DOMParser().parseFromString(xml, 'application/xml').documentElement.textContent;
    for (const word of ['Bostäder i fyra våningar', 'Husen ska inte skymma kyrkan.', '14,5']) assert.ok(plain.includes(word), 'in the document: ' + word);
  });

  part('the plan description begun, with what the plan holds and the rest marked', async (assert, p) => {
    await p.mode('exportera');
    p.saved.length = 0;
    await openFormats(); await p.choose(FORMAT, 'plan-description', 'the format');
    await p.press('.dm-center [data-course="export"]', 'Exportera');
    const file = await waitFor(() => p.saved[0], 30000, 'the document');
    const zip = D.require('platform/storage/zip');
    const xml = zip.text((await zip.readZip(file.blob))['word/document.xml']);
    const plain = new DOMParser().parseFromString(xml, 'application/xml').documentElement.textContent;
    for (const word of ['Bostäder i fyra våningar', 'Husen ska inte skymma kyrkan.', 'DP 2026:9', '3 hektar', 'Skrivs av kommunen', 'Konsekvenser']) assert.ok(plain.includes(word), 'in the document: ' + word);
  });

  part('the delivery, and the delivery opened again', async (assert, p, at) => {
    await p.mode('bearbeta');
    await p.map();
    p.saved.length = 0;
    await p.menu('[data-plan-group="data"]', t('plan.dp.export'));
    const file = await waitFor(() => p.saved[0], 30000, 'the delivery');
    assert.ok(/\.geojson$/.test(file.name), file.name);
    const back = await p.takeIn([new File([file.blob], file.name, { type: 'application/geo+json' })]);
    at.made.push(back.id);
    assert.equal(back.kind, 'plan', 'taken in as a plan');
    const facts = (await datasets.get(back.id)).plan;
    assert.deepEqual([facts.namn, facts.beteckning, facts.kommunkod || facts.kommun, String(facts.genomforandetid), facts.syfte], ['Kvarteret Resan', 'DP 2026:9', '1880', '60', 'Bostäder i fyra våningar och en gata'], 'the facts');
    const say = (list) => list.map((r) => [r.objekttyp, r.beteckning || '', r.formulering || '', r.objekttyp === 'egenskap' ? r.etikett || '' : ''].join(' | ')).sort();
    assert.deepEqual(say(await rows(back.id)), say(await rows()), 'the same provisions');
    await p.press(() => p.all('.dm-center .dm-success dm-button[variant="primary"]').pop(), 'the way on');
    await p.map();
    assert.equal(p.shell.store.get().selectedId, back.id, 'the plan opened');
    assert.deepEqual(p.asked, [], 'nothing asked for or fetched on the whole way');
  });
  end();
})();

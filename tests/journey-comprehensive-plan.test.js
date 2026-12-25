// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person makes a small comprehensive plan (B-168), through the interface alone (tests/person): a new plan with the municipality's
 * boundary, an area with its content type and name, a ställningstagande linked to it, the checks, the delivery, and the delivery
 * opened again. Modules only read the outcome.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { journey, waitFor, wait } = D.require('tests/person');
  const { t } = D.require('ui/i18n');
  const datasets = D.require('data/datasets');
  const E = 512000; const N = 6571000;
  const made = {};
  /** What the parts before number `n` leave: the plan as far as it had come, open where the part begins. */
  async function from(n, p, at) {
    await D.ensure(['recipes']);
    const edit = D.require('data/plan-edit');
    const meta = await D.require('data/plan-new').create({ kommunkod: '1880', boundary: true });
    made.plan = meta.id; at.made.push(meta.id);
    if (n > 1) {
      const ring = [[E, N], [E + 600, N], [E + 600, N + 400], [E, N + 400], [E, N]].map((c) => D.require('data/geo').toWgs84({ type: 'Point', coordinates: c }, 'EPSG:3006').coordinates);
      made.area = await edit.addArea(meta.id, { tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', namn: 'Norra Ängen', geometry: { type: 'Polygon', coordinates: [ring] } });
    }
    if (n > 2) await edit.addSection(meta.id, { rubrik: 'Bostäder i Norra Ängen', text: 'Kommunen vill bygga 300 bostäder nära stationen.', typ: edit.STATEMENT, objekt: [made.area] });
    if (n > 3) await edit.setFacts(meta.id, { status: 'Klar för granskning', datumPlanhandelse: '2026-12-01', diarienummer: 'KS 2026/7', beslutandeOrganisation: 'Örebro kommun', datumAntagande: '2026-11-30', underlag: [{ typ: 'Miljökonsekvensbeskrivning', dokument: [{ namn: 'MKB Norra Ängen', lank: 'https://kommun.example/mkb.pdf', tidsstampel: '2026-10-01' }] }] });
    await p.open(meta.id);
    await p.map();
    if (n < 3) await p.edit();
    if (n === 2) { const { handle } = await p.map(); handle.zoomTo((await rows()).filter((r) => r.objektid === made.area)); await p.clickMap(D.require('data/geo').toWgs84({ type: 'Point', coordinates: [E + 300, N + 200] }, 'EPSG:3006').coordinates); }
  }
  const { part, end } = journey('journey, a comprehensive plan', test, from);
  const rows = async (id = made.plan) => {
    const cols = (await datasets.columns(id)).map((c) => c.name);
    return (await datasets.allRows(id)).map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]])));
  };
  const sections = (id) => D.require('data/plan-delivery').sectionsOf(id);

  part('a new plan with the municipality\'s boundary opens to be edited', async (assert, p, at) => {
    await p.mode('hantera');
    await p.menu('.dm-left [data-new-dataset]', t('import.sources.newplan'));
    await p.until('[data-newplan-form]', 'the form', 15000);
    await p.choose('[data-newplan="kommun"]', /Örebro/, 'the municipality');
    await p.until('[data-newplan="boundary"]', 'the boundary offered');
    // The corners below are in SWEREF 99 TM, so it is chosen instead of the zone proposed.
    await p.choose('[data-newplan="crs"]', 'EPSG:3006', 'the coordinate system');
    await p.press('[data-newplan-create]');
    await p.until('[data-newplan-done]', 'the plan made', 20000);
    // The list of datasets is read again beside the form, so the plan may come to it a moment after the form says it is made.
    const named = () => p.shell.store.get().datasets.find((d) => d.kind === 'plan' && d.name === t('newplan.default.name.kommun', { kommun: 'Örebro' }) && d.rowCount === 1);
    for (let i = 0; i < 100 && !named(); i++) await new Promise((r) => setTimeout(r, 50));
    const ds = named();
    assert.ok(ds, 'named after the municipality, with its boundary');
    made.plan = ds.id; at.made.push(ds.id);
    await p.press('[data-newplan-open]');
    await p.map();
    await p.until('[data-plan-edit-bar]', 'editing from the start', 15000);
  });

  part('an area with its content type and name, seen where it was given', async (assert, p) => {
    await p.choose('[data-plan-edit-target]', 'theme:markochvattenanvandning', 'the land use');
    await p.drawExact('drawArea', [[E, N], [E + 600, N], [E + 600, N + 400], [E, N + 400]], 'the area');
    const row = await waitFor(async () => (await rows()).find((r) => r.tema === 'markochvattenanvandning'), 8000, 'the area in the plan');
    const { handle } = await p.map();
    const at = handle.toMap(D.require('data/geo').toWgs84({ type: 'Point', coordinates: [E + 300, N + 200] }, 'EPSG:3006').coordinates);
    assert.ok(handle.ol.extent.containsCoordinate(handle.viewExtent(), at) && handle.view.getResolution() < 10, 'the map stays at the area, not the whole municipality: ' + handle.view.getResolution());
    await waitFor(() => { const el = p.see('.dm-right [data-plan-area-edit]'); return el && el.getAttribute('data-plan-area-edit') === row.objektid && el.querySelector('[data-plan-area-type]').options.length > 3; }, 10000, 'the area to describe');
    await wait(300);
    const typ = await p.choose('.dm-right [data-plan-area-type]', /bostad|bebyggelse/i, 'the content type');
    await p.write('.dm-right [data-plan-area-name]', 'Norra Ängen');
    await p.drawnAgain(() => p.press('.dm-right [data-plan-area-save]'), 'the area saved');
    const now = (await rows()).find((r) => r.objektid === row.objektid);
    assert.deepEqual([now.namn, now.innehallstyp], ['Norra Ängen', typ.value]);
    made.area = row.objektid;
  });

  part('a ställningstagande linked to the area', async (assert, p) => {
    await p.write('.dm-right [data-plan-area-precision]', 'Ännu inte sparat');
    await p.press('[data-plan-section-add="statement"]');
    await p.write('[data-plan-new-heading]', 'Bostäder i Norra Ängen');
    await p.write('[data-plan-new-text]', 'Kommunen vill bygga 300 bostäder nära stationen.');
    const link = p.see('[data-plan-new-link]');
    assert.ok(link && link.checked, 'the chosen area linked from the start');
    await p.drawnAgain(() => p.press('[data-plan-new-add]'), 'the section');
    const list = await sections(made.plan);
    assert.equal(/** @type {any} */ (p.see('.dm-right [data-plan-area-precision]')).value, 'Ännu inte sparat', 'what was typed and not saved is still in the form');
    assert.equal(list.length, 1);
    assert.deepEqual([list[0].rubrik, list[0].objekt.length], ['Bostäder i Norra Ängen', 1]);
    assert.ok(p.see('.dm-center [data-plan-text]').textContent.includes('300 bostäder'), 'beside the map');
    await p.editDone();
  });

  part('the plan\'s facts: its planhändelse chosen in Boverket\'s catalogue, with its date, who decided and when, and its basis with a document', async (assert, p) => {
    await p.press('.dm-right [data-plan-facts-edit]');
    await p.choose('[data-plan-fact="status"]', 'Klar för granskning', 'the event');
    await p.write('[data-plan-fact="datumPlanhandelse"]', '2026-13-01');
    await p.press(p.named(t('common.save'), '.dm-dialog-actions'), 'Spara');
    assert.equal(p.see('[data-plan-fact="datumPlanhandelse"]').getAttribute('error'), t('plan.facts.err.date'), 'no such day');
    await p.write('[data-plan-fact="datumPlanhandelse"]', '2026-12-01');
    await p.write('[data-plan-fact="diarienummer"]', 'KS 2026/7');
    await p.write('[data-plan-fact="beslutandeOrganisation"]', 'Örebro kommun');
    await p.write('[data-plan-fact="datumAntagande"]', '2026-11-30');
    // The basis: a document without its kind is refused, and the row says why.
    await p.press('[data-plan-underlag-add]');
    await p.write('[data-plan-underlag-name]', 'MKB Norra Ängen');
    await p.write('[data-plan-underlag-link]', 'https://kommun.example/mkb.pdf');
    await p.write('[data-plan-underlag-day]', '2026-10-01');
    await p.press(p.named(t('common.save'), '.dm-dialog-actions'), 'Spara');
    assert.equal(p.see('[data-plan-underlag-kind]').getAttribute('error'), t('plan.underlag.err.kind'), 'what kind of document');
    await p.choose('[data-plan-underlag-kind]', 'Miljökonsekvensbeskrivning', 'the kind of document');
    await p.press(p.named(t('common.save'), '.dm-dialog-actions'), 'Spara');
    await waitFor(async () => (await datasets.get(made.plan)).plan.status === 'Klar för granskning', 8000, 'the event kept');
    const kept = (await datasets.get(made.plan)).plan;
    assert.deepEqual([kept.beslutandeOrganisation, kept.datumAntagande, kept.underlag.map((u) => [u.typ, u.dokument.map((d) => [d.namn, d.lank, d.tidsstampel])])], ['Örebro kommun', '2026-11-30', [['Miljökonsekvensbeskrivning', [['MKB Norra Ängen', 'https://kommun.example/mkb.pdf', '2026-10-01']]]]]);
  });

  part('the checks, the delivery, and the delivery opened again', async (assert, p, at) => {
    await p.mode('kontrollera');
    await p.until('[data-kontrollera-kind]', 'the checks', 30000);
    assert.deepEqual(p.all('[data-kindcheck-status="fail"]').map((x) => x.textContent.trim()), [], 'nothing wrong');
    await p.mode('bearbeta');
    await p.map();
    p.saved.length = 0;
    await p.menu('[data-plan-group="data"]', t('plan.edit.export'));
    const file = await waitFor(() => p.saved[0], 40000, 'the delivery');
    assert.ok(/\.zip$/.test(file.name), file.name);
    const back = await p.takeIn([new File([file.blob], file.name, { type: 'application/zip' })]);
    at.made.push(back.id);
    assert.deepEqual([back.kind, back.plan.kommunkod, back.rowCount], ['plan', '1880', 2], 'the same plan');
    assert.deepEqual([back.plan.status, String(back.plan.datumPlanhandelse).slice(0, 10), back.plan.diarienummer], ['Klar för granskning', '2026-12-01', 'KS 2026/7'], 'with its facts');
    assert.deepEqual([back.plan.beslutandeOrganisation, String(back.plan.datumAntagande).slice(0, 10), back.plan.underlag.map((u) => [u.typ, u.dokument.map((d) => d.namn)])], ['Örebro kommun', '2026-11-30', [['Miljökonsekvensbeskrivning', ['MKB Norra Ängen']]]], 'its decision and its basis');
    const area = (await rows(back.id)).find((r) => r.namn === 'Norra Ängen');
    assert.ok(area && area.tema === 'markochvattenanvandning', 'with its area');
    const list = await sections(back.id);
    assert.ok(list.length === 1 && list[0].text.includes('300 bostäder') && list[0].objekt.length === 1, 'and its ställningstagande, linked');
    assert.deepEqual(p.asked, [], 'nothing asked for or fetched on the whole way');
  });
  end();
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the chosen element's climate item, waste fraction and EPD (analysis/element-impact, ui/bearbeta/impact-section, P-415):
 * the same category and sums as the tools give, an element made of parts as their sum, the declaration read from IFC's own sets
 * with the element's value before its type's, the steps that write one in each release, and the section over a small model with its
 * form. The climate database is a made-up one; nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (/** @type {string} */ k) => D.t(k);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 10000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const DB = { version: 'prov', published: '2026-01-01', resources: [{ id: '1', name: 'Betong', unit: 'kg', density: 2400, areal: null, a1a3: { conservative: 0.1, typical: 0.08 }, a4: 0.01, a5: 0.005, groups: [], categories: [] }] };

  test('element impact: the category, the climate sum and the waste of an element and of one made of parts (P-415)', async (assert) => {
    const { impact, climate } = await D.ensure(['analysera'], () => ({ impact: D.require('analysis/element-impact'), climate: D.require('analysis/climate') }));
    const element = (id, cls, more = {}) => Object.assign({ id, guid: 'g' + id, cls, typ: cls, namn: '', vaning: '', typnamn: '', predefined: null, external: true, loadBearing: true, parent: null, host: null, hasParts: false }, more);
    const post = (id, name, volume, area) => ({ id, key: 'm:' + name.toLowerCase(), label: name, name, material: 7, materialCategory: null, volume, area, mass: null });
    const data = { elements: [element(1, 'IfcWall'), element(2, 'IfcWall', { hasParts: true }), element(3, 'IfcBuildingElementPart', { parent: 2 }), element(4, 'IfcSlab')], posts: [post(1, 'Betong', 2, 10), post(1, 'Mineralull', 1, 10), post(3, 'Betong', 0.5, 5)], materialProps: [] };
    const from = { data, db: DB, choices: { 'm:betong': '1', 'm:mineralull': '' }, settled: {} };
    const one = impact.of(1, from);
    assert.deepEqual([one.category, one.parts, one.missing], ['skarm', 0, 1], JSON.stringify(one));
    assert.ok(Math.abs(one.total - 2 * 2400 * 0.115) < 1e-6, 'two cubic metres of concrete: ' + one.total);
    assert.deepEqual(one.fractions.map((f) => f.fraction), ['mineral', 'ovrigt'], 'wool is left to the person');
    assert.deepEqual([one.amounts.m3, one.amounts.m2, one.amounts.st], [3, 10, 1], 'the layers share the area');
    const parts = impact.of(2, from);
    assert.ok(parts.parts === 1 && Math.abs(parts.total - 0.5 * 2400 * 0.115) < 1e-6, 'a whole is its parts: ' + parts.total);
    assert.equal(impact.of(99, from), null, 'no building element');
    assert.equal(impact.of(1, Object.assign({}, from, { db: null })).total, null, 'no database, no sum');
    assert.ok(climate.DECLARED.includes(one.category));
    const out = Object.assign({}, from, { settled: { g1: 'ingar_inte' } }); const left = impact.of(1, out);
    assert.ok(Math.abs(impact.of(1, Object.assign({}, out, { every: true })).total - 2 * 2400 * 0.115) < 1e-6, 'every material counts where no rules say otherwise'); assert.deepEqual([left.category, left.total], ['ingar_inte', null], 'and not where they do');
  });

  test('element impact: a declaration in the model is read and written in IFC\'s own places (P-415)', async (assert) => {
    const impact = await D.ensure(['analysera'], () => D.require('analysis/element-impact'));
    const row = (uppsattning, namn, varde, more = {}) => Object.assign({ uppsattning, namn, varde, tal: typeof varde === 'number' ? varde : null, enhet: null, kalla: 'objekt' }, more);
    const epd = impact.epdOf([row(impact.INDICATORS, 'ClimateChangePerUnit', 9, { kalla: 'typ', enhet: 'kg' }), row(impact.INDICATORS, 'ClimateChangePerUnit', 12000, { enhet: 'g' }), row(impact.INDICATORS, 'Unit', 'm3', { kalla: 'typ' }), row(impact.INDICATORS, 'FunctionalUnitReference', 'EPD-1'), row('Pset_WallCommon', 'Reference', 'A')]);
    assert.deepEqual([epd.perUnit, epd.fromType, epd.unitId, epd.source], [12, false, 'm3', 'EPD-1'], 'the element\'s own, in kilograms: ' + JSON.stringify(epd));
    assert.deepEqual(impact.epdTotal(epd, { m3: 2 }), { value: 24, amount: 2 });
    assert.equal(impact.epdTotal(epd, { m3: null }), null, 'without the quantity it is not counted');
    assert.equal(impact.epdTotal(impact.epdOf([row(impact.VALUES, 'ClimateChange', 30)]), {}).value, 30, 'the whole element\'s value');
    assert.equal(impact.epdOf([row('Pset_WallCommon', 'IsExternal', 'true')]), null);
    // The declarations referred to as documents: the element's own and its type's, not another document or element.
    const r = (id) => ({ r: id }); const ent = (id, typ, args) => ({ id, typ, args });
    const docs = [ent(1, 'IfcDocumentReference', ['https://example.invalid/a', 'EPD-1', 'Betong', null, null]), ent(2, 'IFCDOCUMENTINFORMATION', ['D-2', 'Miljövarudeklaration dörr', null, 'javascript:x']), ent(3, 'IFCDOCUMENTREFERENCE', ['https://example.invalid/d', 'R-1', 'Ritning', null, null]),
      ent(11, 'IFCRELASSOCIATESDOCUMENT', ['g', null, null, null, [r(50)], r(1)]), ent(12, 'IFCRELASSOCIATESDOCUMENT', ['g', null, null, null, [r(60)], r(2)]), ent(13, 'IFCRELASSOCIATESDOCUMENT', ['g', null, null, null, [r(50), r(51)], r(3)]), ent(14, 'IFCRELDEFINESBYTYPE', ['g', null, null, null, [r(50)], r(60)])];
    assert.deepEqual(impact.epdDocuments(docs, 50, 'EPD-1'), [{ name: 'Betong', number: 'EPD-1', link: 'https://example.invalid/a', fromType: false }, { name: 'Miljövarudeklaration dörr', number: 'D-2', link: '', fromType: true }]);
    assert.deepEqual(impact.epdDocuments(docs, 51), [], 'a drawing is no declaration');
    const values = { number: 'EPD-1', link: 'https://example.invalid/epd', unit: 'm3', phase: 'PRODUCTION', gwp: 12 };
    const steps = impact.epdSteps({ target: 'g1', schema: 'IFC4X3_ADD2', values });
    assert.deepEqual(steps.map((s) => s.tool), ['set_properties', 'set_document']);
    assert.deepEqual(steps[0].args.properties.map((p) => p.name), ['FunctionalUnitReference', 'IndicatorsUnit', 'LifeCyclePhase', 'ClimateChangePerUnit']);
    assert.ok(impact.epdSteps({ target: 'g1', schema: 'IFC4', values, massFactor: 0.001 })[0].args.properties.some((p) => p.name === 'Unit'), 'IFC4 names it Unit');
    assert.equal(impact.epdSteps({ target: 'g1', schema: 'IFC4', values, massFactor: 0.001 })[0].args.properties.find((p) => p.name === 'ClimateChangePerUnit').value, 12000, 'in the file\'s grams');
    assert.deepEqual(impact.epdSteps({ target: 'g1', schema: 'IFC2X3', values }).map((s) => s.tool), ['set_document'], 'IFC2X3 has no such set');
  });

  test('element impact: the section reads the model when it is unfolded and makes the declaration steps (P-415)', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'epd.ifc' });
    const wall = m.add(`IFCWALL('${m.G()}',$,'Vägg',$,$,#${m.place()},#${m.box(4, 0.2, 3)},$,.STANDARD.)`);
    m.contain(m.storeys[0], [wall]);
    m.quantities([wall], 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 2.4], NetSideArea: ['AREA', 12] });
    m.properties([wall], 'Pset_EnvironmentalImpactIndicators', { FunctionalUnitReference: "IFCLABEL('EPD-7')", Unit: "IFCTEXT('m2')", ClimateChangePerUnit: 'IFCMASSMEASURE(20.)' });
    m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,(#${wall}),#${m.add("IFCMATERIAL('Betong',$,$)")})`);
    m.add(`IFCRELASSOCIATESDOCUMENT('${m.G()}',$,$,$,(#${wall}),#${m.add("IFCDOCUMENTREFERENCE('https://example.invalid/epd7','EPD-7','EPD',$,$)")})`);
    const datasets = D.require('data/datasets');
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'EPD-hus');
    const steps = []; const box = document.createElement('div'); document.body.appendChild(box);
    try {
      const section = (await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/impact-section'))).create({ dataset: () => ds, element: () => wall, add: (s) => steps.push(...s) });
      box.appendChild(section.el);
      await section.sync();
      const at = (q) => /** @type {any} */ (section.el.querySelector(q));
      await waitFor(() => at('[data-impact-climate]'), 10000, 'the climate item');
      assert.ok(at('[data-impact-epd="EPD-7"]') && /240/.test(at('[data-impact-epd]').textContent), '12 m² of 20 kg: ' + section.el.textContent);
      assert.equal(at('[data-impact-waste]').getAttribute('data-impact-waste'), 'mineral');
      assert.ok(at('[data-impact-epd-documents="1"] a[href="https://example.invalid/epd7"]'), 'the declaration the model refers to');
      assert.ok(!/impact\./.test(section.el.textContent), section.el.textContent);
      const country = D.require('data/country'); const was = country.current();
      try {
        await country.set('FI'); await section.sync();
        await waitFor(() => at('[data-impact-climate=""]'), 10000, 'read again'); const said = section.el.textContent;
        assert.ok(said.includes(t('impact.every')) && !said.includes(t('impact.category')) && !said.includes(t('climate.cat.skarm')) && !said.includes(t('impact.climate')), 'no Swedish category in Finland: ' + said);
      } finally { await country.set(was === 'SE' ? null : was); }
      await section.sync(); await waitFor(() => at('[data-impact-climate]:not([data-impact-climate=""])'), 10000, 'and as before in Sweden');
      const add = at('[data-impact-epd-add]'); const press = () => (add.querySelector('button') || add).click();
      press();
      await waitFor(() => /nummer|number/.test(section.el.querySelector('.dm-error:not([hidden])') ? section.el.querySelector('.dm-error:not([hidden])').textContent : ''), 3000, 'nothing given is refused');
      const type = (key, v) => { const f = at(`[data-impact-form="${key}"]`); f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); };
      type('number', 'EPD-8'); type('gwp', '1,5');
      press();
      await waitFor(() => steps.length === 2, 5000, 'the steps');
      assert.deepEqual(steps[0].args.properties.map((p) => p.value), ['EPD-8', 'kg', 'PRODUCTION', 1.5]);
      assert.equal(steps[1].args.identification, 'EPD-8');
      assert.equal(await section.massFactor(ds.id), 1);
    } finally { box.remove(); await datasets.remove(ds.id).catch(() => {}); }
  }, 40000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the permit model's requirements (PLAN 25 step 9 L1): the IDS for building permits that comes with the app, Boverket's
 * catalogue of purposes as a library of classes for a building (api/purposes, data/class-library), fetched from a virtual service
 * only when chosen, and the card Redo för bygglov (data/permit-ready, ui/kinds/permit-card): the report from the IDS, the schema,
 * the georeference and the place, within a detailed plan, without one and where none is known. Python's own run of the IDS is tried
 * in ifcopenshell.test.js with ?python=1; here its answer is given. Nothing is fetched from the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');

  /** A virtual Ändamålskatalogen: the endpoint katalog with two levels. */
  const BASE = 'dataspatium-asset://tests/andamal';
  const served = { catalogue: 0 };
  const CATALOGUE = { catalogueDate: '2025-06-01T00:00:00', conceptVersions: [
    { conceptNumber: '01', version: 1, uri: BASE + '/concepts/01/1', label: 'Bostad', narrower: [
      { conceptNumber: '0101', version: 1, uri: BASE + '/concepts/0101/1', label: 'Småhus', narrower: [
        { conceptNumber: '010101', version: 2, uri: BASE + '/concepts/010101/2', label: 'Friliggande enbostadshus', narrower: [] }] }] },
    { conceptNumber: '02', version: 1, uri: BASE + '/concepts/02/1', label: 'Industri', narrower: [] }] };
  D.net.virtual('tests/andamal/', (url) => {
    const path = String(url).slice(BASE.length).split('?')[0];
    if (path === '/Catalogue') { served.catalogue++; return Promise.resolve({ kind: 'text', data: JSON.stringify(CATALOGUE) }); }
    return Promise.resolve({ kind: 'text', data: '{"message":"Not Found"}', status: 404 });
  });

  test('permit: the IDS for building permits comes with the app, with thirteen specifications, each with what to do', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const presets = D.require('analysis/ids-presets');
    const permit = D.require('data/permit-ready');
    const listed = (await presets.list()).find((x) => x.name === permit.IDS);
    assert.ok(listed && listed.title === 'SE-Dataspatium_Bygglov', 'listed by its title');
    const specs = permit.specsOf((await presets.load(permit.IDS)).text);
    assert.equal(specs.length, 13);
    assert.deepEqual(specs.map((s) => s.identifier), ['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07', 'L08', 'L09', 'L10', 'L11', 'L12', 'L13']);
    assert.ok(specs.every((s) => s.name && s.description && s.instructions), 'each has a name, a description and instructions');
    const text = (await presets.load(permit.IDS)).text;
    assert.ok(text.includes('<simpleValue>Boverket_Andamalskatalogen</simpleValue>') && text.includes(D.require('api/purposes').SYSTEM), 'the purpose asked for in the system the library writes');
    assert.ok(/EPSG:\(3006\|/.test(text) && text.includes('Pset_LandRegistration') && text.includes('Qto_SpaceBaseQuantities'), 'SWEREF 99, the property and the rooms\' areas');
    return 'ok';
  });

  test('permit: Boverket\'s catalogue of purposes is a library for a building only, fetched through its preset when chosen and once per session, and its concepts become classes with their numbers, addresses and the concepts above them', async (assert) => {
    await D.ensure(['ai'], () => null);
    const purposes = D.require('api/purposes');
    const library = D.require('data/class-library');
    const preset = await D.require('api/connectors').get(purposes.CONNECTOR);
    assert.ok(preset && preset.baseUrl === purposes.DICTIONARY && (preset.auth || {}).type === 'none', 'the preset, open and without a key');
    // Pure: the tree.
    const tree = purposes.treeOf(CATALOGUE);
    assert.deepEqual(tree.systems, [{ name: 'Boverket_Andamalskatalogen', edition: '2025-06-01', source: 'Boverket', uri: purposes.DICTIONARY }]);
    assert.deepEqual(tree.classes.map((c) => [c.code, c.depth]), [['01', 0], ['0101', 1], ['010101', 2], ['02', 0]], 'the concepts from the top down');
    const house = tree.classes[2];
    assert.equal(house.name, 'Friliggande enbostadshus');
    assert.equal(house.uri, BASE + '/concepts/010101/2', 'the concept\'s address as the class\'s');
    assert.deepEqual(house.parents.map((p) => p.code), ['01', '0101'], 'the concepts above it');
    assert.equal(library.search(tree, 'enbo').total, 1, 'searched like any library');
    // Offered for a building, fetched only when chosen.
    purposes.setConnector(Object.assign({}, preset, { id: 'test-andamal', baseUrl: BASE }));
    try {
      const none = await library.libraries('x');
      assert.ok(!none.some((l) => l.id === library.PURPOSES), 'not for another element');
      const offered = await library.libraries('x', { purposes: true });
      assert.equal(offered[0].id, library.PURPOSES, 'first for a building');
      assert.equal(offered[0].name, t('purposes.library'));
      assert.equal(served.catalogue, 0, 'nothing fetched by offering it');
      const got = await library.classesOf(library.PURPOSES);
      assert.equal(got.classes.length, 4);
      await library.classesOf(library.PURPOSES);
      assert.equal(served.catalogue, 1, 'fetched once');
    } finally { purposes.setConnector(null); }
    return 'ok';
  });

  /** The answer of the IDS check as Python gives it (dm_ifc_ids through ifcTool), and of the schema check. */
  const COLS = (names) => names.map((name) => ({ name }));
  const idsTable = (specs) => ({ columns: COLS(['specifikation', 'krav', 'status', 'guid', 'typ', 'namn', 'orsak']),
    rows: [
      [specs[0].name, 'Name', 'godkänd', 'a', 'IfcProjectedCRS', 'EPSG:3006', null],
      [specs[4].name, 'Classification', 'underkänd', 'b', 'IfcBuilding', 'Hus A', 'Det finns ingen klass i systemet'],
      [specs[7].name, 'LongName', 'godkänd', 'c', 'IfcSpace', '1', null],
    ],
    summary: { specs: specs.map((s, i) => ({ name: s.name, status: i !== 4 && i !== 1 })) } });
  const validation = (errors, warnings) => ({ columns: COLS(['niva', 'typ', 'id', 'guid', 'attribut', 'meddelande']),
    rows: [...Array(errors)].map(() => ['ERROR', 'IfcWall', 1, 'g', 'Name', 'wrong type']).concat([...Array(warnings)].map(() => ['WARNING', 'IfcSlab', 2, 'h', null, 'odd'])) });

  test('permit: Redo för bygglov gathers the IDS, the schema, the georeference and the place, says what is missing and what to do, and that the board decides', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const presets = D.require('analysis/ids-presets');
    const permit = D.require('data/permit-ready');
    const specs = permit.specsOf((await presets.load(permit.IDS)).text);
    // Pure: within no plan, a purpose missing, a map conversion missing (a status without rows), one schema error.
    const site = { place: {}, basis: 'ingen', plan: null, limits: null, overview: [{ namn: 'Landsbygd', tema: 'Användning' }], land: { label: 'Provby 1:2' } };
    const r = permit.summarize({ specs, ids: idsTable(specs), validation: validation(1, 2), basics: { checks: [{ key: 'crs', status: 'warn', faults: [{ code: 'no_height', level: 'warn', count: 1 }] }] }, site });
    assert.equal(r.ids.find((x) => x.identifier === 'L05').status, 'fail', 'the purpose missing');
    assert.equal(r.ids.find((x) => x.identifier === 'L05').examples[0], 'IfcBuilding · Hus A · Det finns ingen klass i systemet');
    assert.equal(r.ids.find((x) => x.identifier === 'L02').status, 'fail', 'a specification that asks for an element and found none, from its status');
    assert.equal(r.ids.find((x) => x.identifier === 'L01').status, 'pass');
    assert.equal(r.ids.find((x) => x.identifier === 'L11').status, 'pass', 'told passing without rows');
    assert.deepEqual([r.schema.errors, r.schema.warnings], [1, 2], 'the warnings apart');
    assert.equal(r.georef.status, 'warn', 'no height system is a warning');
    assert.equal(r.missing, 3, 'two requirements and the schema');
    assert.equal(r.ready, false);
    assert.deepEqual([r.place.basis, r.place.land, r.place.georeferenced], ['ingen', 'Provby 1:2', true]);
    const ok = permit.summarize({ specs, ids: Object.assign(idsTable(specs), { rows: [], summary: { specs: specs.map((s) => ({ name: s.name, status: true })) } }), validation: validation(0, 0), basics: null, site: Object.assign({}, site, { basis: 'detaljplan', plan: { beteckning: 'DP-7' }, limits: { height: 8, area: 200, coverage: null } }) });
    assert.equal(ok.ready, true, 'everything met within a plan');
    assert.equal(ok.place.plan, 'DP-7');
    const nogeo = permit.summarize({ specs, ids: null, validation: null, basics: null, site: { place: null } });
    assert.equal(nogeo.ready, false, 'not ready when nothing ran');
    assert.equal(nogeo.place.georeferenced, false);
    // The card: the press runs the check, and the report is drawn with what to do.
    const realRun = permit.run;
    const answers = [r, ok];
    let runs = 0;
    permit.run = async () => answers[runs++];
    const ui = { button: D.require('ui/basic').button };
    const el = D.require('ui/kinds/permit-card').card({ ui }, { id: 'model-1' });
    document.body.appendChild(el);
    try {
      assert.ok(!el.querySelector('[data-permit-ready]'), 'nothing before the press');
      /** @type {any} */ (el.querySelector('[data-permit-run]')).click();
      const wait = (ms) => new Promise((res) => setTimeout(res, ms));
      for (let i = 0; i < 50 && !el.querySelector('[data-permit-ready]'); i++) await wait(20);
      const head = el.querySelector('[data-permit-ready]');
      assert.equal(head.getAttribute('data-permit-ready'), 'false');
      assert.ok(head.textContent.includes(t('permit.notready', { n: 3 })), head.textContent);
      const purpose = el.querySelector('[data-permit-spec="L05"]');
      assert.equal(purpose.getAttribute('data-permit-status'), 'fail');
      assert.ok(purpose.textContent.includes(specs[4].instructions), 'what to do');
      assert.equal(el.querySelector('[data-permit-schema]').getAttribute('data-permit-schema'), '1');
      assert.ok(el.querySelector('[data-permit-place="ingen"]').textContent.includes('2 och 8 kap.') || el.querySelector('[data-permit-place="ingen"]').textContent === t('permit.place.ingen'), 'the board tries the location');
      assert.equal(el.querySelector('[data-permit-support]').textContent, t('permit.support'), 'a support, not a decision');
      /** @type {any} */ (el.querySelector('[data-permit-run]')).click();
      const readyNow = () => { const x = el.querySelector('[data-permit-ready]'); return x && x.getAttribute('data-permit-ready') === 'true'; };
      for (let i = 0; i < 50 && !readyNow(); i++) await wait(20);
      assert.equal(el.querySelector('[data-permit-ready]').getAttribute('data-permit-ready'), 'true');
      assert.ok(el.querySelector('[data-permit-place="detaljplan"]').textContent.includes('DP-7'), 'the plan named');
      assert.ok(el.querySelector('[data-permit-limits]').textContent.includes('8'), 'its limits');
    } finally { permit.run = realRun; el.remove(); }
    return 'ok';
  });
})();

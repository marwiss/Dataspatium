// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the permit model's requirements (PLAN 25 step 9 L1): the IDS for building permits that comes with the app, Boverket's
 * catalogue of purposes as a library of classes for a building (api/purposes, data/class-library), fetched from a virtual service
 * only when chosen, and the card Redo för bygglov (data/permit-ready, ui/kinds/permit-card): the report from the IDS, the schema,
 * the georeference and the place, within a detailed plan, without one and where none is known, and its run on a model without Python.
 * Nothing is fetched from the network.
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
    const ui = { button: D.require('ui/basic').button }; const saved = [];
    const ctx = { ui, store: { get: () => ({ datasets: [] }) }, services: { files: { download: (blob, name) => saved.push([name, blob]), safeName: (n, e) => n + '.' + e } } };
    const el = D.require('ui/kinds/permit-card').card(ctx, { id: 'model-1', name: 'Lovhuset' });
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
      // The package of a model that cannot be drawn: the card warns, and the contents say why (P-1226).
      const review = await D.ensure(['share'], () => D.require('ui/share/review')); const model = D.require('data/model'); const sheets = D.require('viz/model-sheets');
      const real = [review.warn, model.original, sheets.pdfOf];
      try {
        review.warn = async () => true; model.original = async () => ({ name: 'lovhuset.ifc', bytes: new TextEncoder().encode('ISO-10303-21;') }); sheets.pdfOf = async () => { throw new Error('Provets orsak.'); };
        /** @type {any} */ (el.querySelector('[data-permit-package]')).click();
        for (let i = 0; i < 400 && !el.querySelector('[data-permit-package-saved]') && !el.querySelector('[data-permit-error]'); i++) await wait(25);
        const lacks = el.querySelector('[data-permit-package-nodrawings]');
        assert.ok(lacks && lacks.textContent === t('permitpkg.saved.nodrawings', { message: 'Provets orsak.' }), el.textContent);
        const zipped = await D.require('platform/storage/zip').readZip(new Uint8Array(await saved[0][1].arrayBuffer()));
        assert.ok(new TextDecoder().decode(zipped[t('permitpkg.index') + '.txt']).includes(t('permitpkg.drawings.none') + ' ' + t('permitpkg.why', { message: 'Provets orsak.' })), 'the contents say why');
      } finally { [review.warn, model.original, sheets.pdfOf] = real; }
    } finally { permit.run = realRun; el.remove(); }
    return 'ok';
  });

  const STEP = (schema, rows) => [`FILE_SCHEMA(('${schema}'));`].concat(rows).join('\n');
  test('permit: the check of the coordinate system without Python gives the faults of Grunduppgifter', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const { check } = D.require('data/crs-check');
    const codes = (text) => { const c = check(text); return [c.status, c.faults.map((f) => f.code)]; };
    const conversion = "#9=IFCMAPCONVERSION(#1,#8,674000.,6580000.,0.,1.,0.,$);";
    assert.deepEqual(codes(STEP('IFC4', ["#8=IFCPROJECTEDCRS('EPSG:3006',$,'SWEREF99','RH 2000',$,$,$);", conversion])), ['ok', []]);
    assert.deepEqual(codes(STEP('IFC4', ["#8=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);", conversion])), ['warn', ['no_height']]);
    assert.deepEqual(codes(STEP('IFC4X3_ADD2', ["#8=IFCPROJECTEDCRS('EPSG:5850','a;b (c)',$,$,$,$,$);", conversion])), ['ok', []], 'a compound system has its height, and a ; in a text ends nothing');
    assert.deepEqual(codes(STEP('IFC4', ["#8=IFCPROJECTEDCRS('SWEREF 99 TM',$,$,'RH 2000',$,$,$);"])), ['fail', ['not_epsg', 'no_conversion']]);
    // A system only in IfcWellKnownText counts, with its heights (P-1428); one that says no EPSG code does not.
    const wkt = (text) => STEP('IFC4X3_ADD2', ["#8=IFCPROJECTEDCRS('Lokalt',$,$,$,$,$,$);", conversion, `#7=IFCWELLKNOWNTEXT('${text}',#8);`]); const tm = 'PROJCRS["min",BASEGEOGCRS["SWEREF99",ID["EPSG",4619]],ID["EPSG",3006]]';
    assert.deepEqual([codes(wkt(tm)), check(wkt(tm)).facts.crs, codes(wkt(`COMPOUNDCRS["x",${tm},VERTCRS["RH2000",ID["EPSG",5613]]]`)), codes(wkt('PROJCRS["Eget nat",CS[1]]'))], [['warn', ['no_height']], 'EPSG:3006', ['ok', []], ['fail', ['not_epsg', 'no_height']]]);
    assert.deepEqual(codes(STEP('IFC4', [])), ['fail', ['no_crs']]);
    assert.deepEqual(codes(STEP('IFC2X3', ["#5=IFCSITE('g',$,'Tomt',$,$,$,$,$,.ELEMENT.,$,$,$,$,$);"])), ['fail', ['no_map_sets', 'no_latlon']]);
    assert.deepEqual(codes(STEP('IFC2X3', ["#5=IFCSITE('g',$,'Tomt',$,$,$,$,$,.ELEMENT.,(59,19,0),(18,3,0),$,$,$);"])), ['warn', ['no_map_sets']]);
    return 'ok';
  });

  test('permit: Redo för bygglov runs on a model without Python and asks for no consent', async (assert) => {
    await D.ensure(['kontrollera', 'import'], () => null);
    const consent = D.require('platform/consent'); const datasets = D.require('data/datasets');
    const permit = D.require('data/permit-ready'); const tools = D.require('analysis/model');
    const { ifcFile } = D.require('tests/fixtures/ifc');
    const asked = []; const wheel = [];
    const realTool = tools.ifcTool;
    const meta = await D.require('io/import').run(ifcFile(), { format: 'model' }, null, 'Lovmodell');
    consent.setAsker(async (purpose) => { asked.push(purpose); return { allow: false }; });
    tools.ifcTool = async (_id, tool) => { wheel.push(tool); throw new Error('python'); };
    try {
      const r = await permit.run(meta.id);
      assert.deepEqual(r.ids.map((x) => x.identifier), ['L01', 'L02', 'L03', 'L04', 'L05', 'L06', 'L07', 'L08', 'L09', 'L10', 'L11', 'L12', 'L13'], 'every specification has its verdict');
      assert.equal(r.ids.find((x) => x.identifier === 'L05').status, 'fail', 'the fixture has no purpose');
      assert.ok(r.schema && Number.isFinite(r.schema.errors) && r.georef && r.georef.status, 'the schema and the coordinate system');
      assert.equal(r.ready, false);
      assert.deepEqual([asked, wheel], [[], []], 'nothing asked, nothing run in Python');
      const kept = await D.require('data/ids-check').run((await D.require('data/model').original(meta.id)).bytes, (await D.require('analysis/ids-presets').load(permit.IDS)).text);
      assert.equal(kept.summary.python, 0, 'the app\'s engine reads every pattern of the IDS');
      return r.ids.map((x) => x.identifier + ' ' + x.status).join(', ');
    } finally { tools.ifcTool = realTool; consent.setAsker(null); await datasets.remove(meta.id).catch(() => {}); }
  });
})();

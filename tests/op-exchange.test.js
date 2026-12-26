// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A comprehensive plan to and from the exchange model of Översiktsplan 1.0 and a GeoPackage in the shape of Boverket's template 1.0
 * (data/op-model, data/plan, io/exporters/oversiktsplan): nothing the file says is lost on the way through the app, what the
 * specification asks to be changed before an upload is changed and said, and a plan made in the app can be filled in until its
 * file has every mandatory field. The plans are made up; no file of Boverket's is in the repo.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const load = () => D.ensure(['plan', 'import', 'recipes', 'bearbeta']);
  const made = [];
  const PLAN = 'b7e3b2f1-4d66-4d7f-8c1f-2b3c4d5e6f70'; const OWN = 'c8f4c3a2-5e77-4e80-9d20-3c4d5e6f7081'; const OTHER = 'c8f4c3a2-5e77-4e80-9d20-3c4d5e6f7082';
  const ID = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const TIME = '2026-06-01T09:00:00+02:00';
  /** A value as the catalogue's, without its identities (the reading keeps the words; the writing finds the identities). */
  const word = (varde, grupp) => ({ varde, vardereferens: '20000000-0000-4000-8000-000000000001', grupp, gruppreferens: '20000000-0000-4000-8000-000000000000' });
  const ref = (namn, more = {}) => Object.assign({ namn, externReferens: { identitet: 'ngp-' + namn, producentensIdentitet: namn + '.pdf', tidsstampel: '2026-05-01T00:00:00+02:00', avser: 'Handling', lank: 'https://kommun.example/' + namn + '.pdf', namnrymd: 'https://kommun.example/' } }, more);
  const TEXT = ref('planbeskrivning', { kortnamn: 'PB', specifikReferens: 'Del 2' });
  const section = (typ, marks) => ({ avsnittstyp: word(typ, 'Avsnittstyp'), avsnittsbokmarke: marks, dokument: TEXT });
  const yta = (x) => ({ typ: 'yta', position: { type: 'Polygon', coordinates: [[[x, 6480000], [x + 1000, 6480000], [x + 1000, 6480800], [x, 6480800], [x, 6480000]]] }, koordinatsystemPlan: 'EPSG:3006', dimension: 2 });
  const area = (n, typ, grupp, more = {}) => Object.assign({ 'feature:typ': 'innehallOP', objektidentitet: ID(n), versionGiltigFran: TIME, oversiktsplan: PLAN, innehallstyp: word(typ, grupp), planhandelse: word('Antagen', 'Planhändelse'), datumPlanhandelse: '2026-06-01', underErsattning: false, illustrativaGranser: true }, more);
  const feature = (properties) => ({ type: 'Feature', geometry: null, properties });
  /** A plan with every field of the schema that the app keeps. */
  const FULL = () => ({ type: 'FeatureCollection', 'feature:mediatyp': 'application/vnd.lm.oversiktsplan.v2+json', features: [
    { 'feature:typ': 'oversiktsplan', objektidentitet: PLAN, versionGiltigFran: TIME, beslut: OWN, kommunkod: '1494', kommunnamn: 'Lidköping', planhandelse: word('Antagen', 'Planhändelse'), datumPlanhandelse: '2026-06-01', datumPaborjat: '2024-03-01', planensTitel: 'Översiktsplan Lidköping 2040', digitaltUrsprung: true, digitaliseringsbeskrivning: 'Ritad digitalt från början.',
      underlag: [{ underlagstyp: word('Länsstyrelsens granskningsyttrande', 'Underlag'), underlag: [ref('yttrande')] }, { underlagstyp: word('Miljökonsekvensbeskrivning', 'Underlag'), underlag: [ref('mkb'), ref('mkb-bilaga')] }], dokument: [section('Översiktsplanens syfte', ['Syfte'])] },
    { 'feature:typ': 'beslutOP', objektidentitet: OWN, versionGiltigFran: TIME, beslutandeOrganisation: { organisationsnamn: 'Lidköpings kommun', organisationsnummer: '000000-0000' }, beslutandeInstans: 'kommunfullmäktige', paverkar: [{ identitet: PLAN, objekttyp: 'oversiktsplan' }], handelse: [{ handelsetyp: 'fattat', datum: '2026-04-27' }, { handelsetyp: 'laga kraft', datum: '2026-06-01' }], diarienummer: 'KS 2024/12', rubrik: 'Antagande', innehall: 'Planen antas.', beslutsdokument: [ref('protokoll')], underlagsmaterial: [ref('tjanste')], arkividentitet: 'A1' },
    { 'feature:typ': 'beslutOP', objektidentitet: OTHER, versionGiltigFran: TIME, beslutandeOrganisation: { organisationsnamn: 'Lidköpings kommun' }, paverkar: [{ identitet: ID(2), objekttyp: 'innehallOP' }], handelse: [{ handelsetyp: 'fattat', datum: '2026-05-04' }], diarienummer: 'KS 2024/13' },
    area(1, 'Bostadsbebyggelse', 'Mark- och vattenanvändning', { namn: 'Norra staden', precisering: 'Tät stad', kompletterandeInnehallstyp: word('Skola', 'Kompletterande mark- och vattenanvändning'), anvandningsstatus: 'Ny användning', geometri: yta(380000), presentationsskala: 50000, vertikalAvgransning: 'uppåt', utbyggnadsordning: 'Etapp 1', datumPaborjat: '2024-03-01', berorAnnatInnehall: [ID(2)], dokument: [section('Ställningstagande', ['St_01', 'St_02']), section('Beskrivning', ['Besk_01'])] }),
    area(2, 'Kulturmiljövård', 'Riksintresse kommunens ställningstagande', { namn: 'Kållandsö', beslut: OTHER, geometri: yta(382000), externReferens: [{ identitet: 'RI-7', producentensIdentitet: 'R 55', tidsstampel: '2026-02-01T00:00:00Z', avser: 'Riksintresse', lank: 'https://myndighet.example/ri/7' }] }),
    area(3, 'Utvecklingsinriktning', 'Utvecklingsinriktning', { namn: 'Stråk', sambandsniva: [word('Regional', 'Sambandsnivå'), word('Lokal', 'Sambandsnivå')], geometri: { typ: 'multilinje', position: { type: 'MultiLineString', coordinates: [[[380000, 6480000], [381000, 6481000]]] }, koordinatsystemPlan: 'EPSG:3006', dimension: 2 } }),
  ].map(feature) });
  const importPlan = async (data, name) => { const meta = await D.require('io/importers/detaljplan').importFile(new File([JSON.stringify(data)], 'op.geojson', { type: 'application/geo+json' }), {}, name); made.push(meta.id); return meta.id; };
  const propsOf = (data) => data.features.map((f) => f.properties);
  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
  /** A feature's properties as compared: the catalogue values by their words, the versions of the plan's own row left out. */
  const plainly = (p) => { const out = JSON.parse(JSON.stringify(p, (k, v) => (v && typeof v === 'object' && v.varde !== undefined && 'grupp' in v ? `${v.grupp}: ${v.varde}` : v))); if (out['feature:typ'] === 'oversiktsplan') delete out.versionGiltigFran; delete out.geometri; return sorted(out); };
  const table = async (id, sql) => { const { engine } = await datasets.ensureOpen(id); const r = await engine.exec(sql); return r[0] ? r[0].values : []; };

  test('op exchange: an event that is denied is none of the plan\'s events', async (assert) => {
    await load(); const { eventOf } = D.require('data/op-model');
    assert.deepEqual(['Laga kraft', 'laga_kraft', 'överklagat', 'fattat', 'Antagande', 'ej laga kraft', 'inte överklagat', 'ännu inte antagen'].map(eventOf), ['laga kraft', 'laga kraft', 'överklagat', 'fattat', 'fattat', '', '', '']);
    return 'ok';
  });

  test('op exchange: a plan with every field comes back with the same fields, and nothing to say about what it lacks', async (assert) => {
    await load();
    const id = await importPlan(FULL(), 'ÖP med allt');
    const info = (await datasets.get(id)).plan;
    assert.deepEqual([info.beslutandeOrganisation, info.beslutandeOrgnr, info.beslutsinstans, info.diarienummer, info.datumAntagande, info.datumLagakraft, info.beslutId, info.beslut], ['Lidköpings kommun', '000000-0000', 'kommunfullmäktige', 'KS 2024/12', '2026-04-27', '2026-06-01', OWN, 2]);
    assert.deepEqual(info.underlag.map((u) => [u.typ, u.dokument.map((d) => d.namn)]), [['Länsstyrelsens granskningsyttrande', ['yttrande']], ['Miljökonsekvensbeskrivning', ['mkb', 'mkb-bilaga']]]);
    assert.deepEqual((await table(id, 'select avsnitt, typ from _sections order by ordning')).map((r) => r.join(': ')), ['Syfte: Översiktsplanens syfte', 'St_01: Ställningstagande', 'St_02: Ställningstagande', 'Besk_01: Beskrivning']);
    assert.deepEqual((await table(id, "select objektid, count(*) from _section_links group by 1 order by 1")), [['', 1], [ID(1), 3]]);
    const exporter = D.require('io/exporters/oversiktsplan');
    const out = await exporter.make(id);
    assert.deepEqual(out.missing, []);
    assert.deepEqual(out.said.map((s) => s.key), ['op.export.identity']);
    const want = propsOf(FULL()).map(plainly); const got = propsOf(out.data).map(plainly);
    want.forEach((w, i) => assert.deepEqual(got[i], w)); assert.equal(got.length, want.length);
    for (const f of out.data.features) assert.equal(f.geometry, null, 'the geometry stands in the object\'s own field');
    const again = await exporter.make(id);
    assert.deepEqual(propsOf(again.data).map((p) => p.objektidentitet), propsOf(out.data).map((p) => p.objektidentitet), 'the same identities at every export');
    return 'ok';
  }, 60000);

  test('op exchange: what the specification does not take is changed or left out in the file, said, and kept in the plan', async (assert) => {
    await load();
    const data = FULL(); const [op] = propsOf(data); const list = propsOf(data);
    op.underlag.push({ underlagstyp: word('Planeringsunderlag', 'Underlag'), underlag: [ref('utredning')] });
    list[3].innehallstyp = word('Energiproduktion', 'Mark- och vattenanvändning');
    list[4].illustrativaGranser = false; delete list[5].underErsattning; delete list[5].datumPlanhandelse; delete list[5].planhandelse;
    const id = await importPlan(data, 'ÖP att ändra');
    const exporter = D.require('io/exporters/oversiktsplan');
    const out = await exporter.make(id); const p = propsOf(out.data);
    assert.deepEqual([p[0].underlag.length, p[3].innehallstyp.varde, 'precisering' in p[3], 'kompletterandeInnehallstyp' in p[3], p[4].illustrativaGranser, p[5].underErsattning], [2, 'Teknisk infrastruktur', false, false, true, false]);
    assert.deepEqual([p[5].planhandelse.varde, p[5].datumPlanhandelse], ['Antagen', '2026-06-01'], 'the plan\'s own');
    assert.deepEqual(out.said.map((s) => s.key), ['op.export.underlag', 'op.export.energy', 'op.export.bare', 'op.export.exact', 'op.export.replaced', 'op.export.identity']);
    assert.ok(!/op\.export/.test(exporter.noteOf(out)), exporter.noteOf(out));
    assert.equal((await datasets.get(id)).plan.underlag.length, 3, 'the plan keeps all its underlag');
    // A plan that was not digital from the start has neither decisions nor links to the text in the file (OP-JSON-036).
    await D.require('data/plan-edit').setFacts(id, { digitaltUrsprung: false });
    const old = await exporter.make(id);
    assert.ok(old.said.some((s) => s.key === 'op.export.analogue'));
    assert.ok(propsOf(old.data).every((x) => x['feature:typ'] !== 'beslutOP' && !x.dokument && !x.beslut));
    // Nor has it any other content than the plan geometry, as one object (OP-JSON-032); the areas stay in the plan.
    assert.deepEqual([propsOf(old.data).length, old.said.find((s) => s.key === 'op.export.analogue.areas').params.n, old.missing.map((m) => m.field)], [1, list.length - 3, ['plangeometri']]);
    const whole = FULL(); const w = propsOf(whole); w[0].digitaltUrsprung = false; w[0].underlag = [{ underlagstyp: word('Översiktsplan', 'Underlag'), underlag: [ref('op')] }];
    for (const [n, east] of [[8, 379000], [9, 390000]]) whole.features.push(feature(area(n, 'Plangeometri', 'Plangeometri', { geometri: { typ: 'yta', position: { type: 'Polygon', coordinates: [[[east, 6479000], [east + 6000, 6479000], [east + 6000, 6483000], [east, 6483000], [east, 6479000]]] }, koordinatsystemPlan: 'EPSG:3006', dimension: 2 } })));
    const wid = await importPlan(whole, 'ÖP från papper'); const alone = await exporter.make(wid); const sent = propsOf(alone.data);
    assert.deepEqual([alone.missing, sent.length, sent[1].innehallstyp.varde, sent[1].geometri.typ, sent[1].geometri.position.coordinates.length], [[], 2, 'Plangeometri', 'multiyta', 2]);
    assert.equal((await table(wid, 'select count(*) from data'))[0][0], w.length - 3 + 2, 'the plan keeps its areas');
    return 'ok';
  }, 60000);

  test('op exchange: a GeoPackage in the shape of template 1.0 keeps its decisions, underlag, references and description', async (assert) => {
    await load();
    const table1 = (name, columns, rows) => ({ table: name, columns: columns.map((c) => ({ name: c })), rows });
    const brace = (v) => `{${v.toUpperCase()}}`;
    const bytes = await D.require('io/export-kinds').writeGeoPackage({ srs: 3006, flat: true, userVersion: 10400,
      features: [{ table: 'innehall_op_riksintressen_polygon', identifier: 'Riksintressen', geometryType: 'POLYGON', columns: ['objektidentitet', 'innehallstyp_varde', 'namn', 'beslut', 'planhandelse_varde', 'planhandelse_datum', 'objektidentitet_ri', 'hamtatdatum', 'presentationsskala', 'under_ersattning', 'illustrativa_granser'].map((name) => ({ name, type: 'text' })),
        rows: [{ geometry: { type: 'Polygon', coordinates: [[[13, 58.5], [13.1, 58.5], [13.1, 58.6], [13, 58.5]]] }, values: [brace(ID(1)), 'Riksintressen enligt 3 och 4 kap. MB', 'Kållandsö', brace(OWN), 'Antagen', '2026-06-01', 'RI-7', '2026-02-01', '50000', 0, 1] },
          { geometry: null, values: [null, 'Riksintressen enligt 3 och 4 kap. MB', 'Utan id', null, 'Antagen', '2026-06-01', null, null, null, 0, 1] }] }],
      attributes: [
        table1('oversiktsplan', ['objektidentitet', 'beslut', 'kommunkod', 'kommunnamn', 'planhandelse_varde', 'planhandelse_datum', 'datum_paborjat', 'planens_titel', 'digitalt_ursprung', 'digitaliseringsbeskrivning'], [[brace(PLAN), brace(OWN), '1494', 'Lidköping', 'Antagen', '2026-06-01', '2024-03-01', 'ÖP 2040', 1, 'Ritad i QGIS.']]),
        table1('beslut_op', ['objektidentitet', 'versiongiltigfran', 'beslutande_organisation_namn', 'beslutande_organisation_nummer', 'beslutande_instans', 'diarienummer'], [[brace(OWN), '2026-04-27', 'Lidköpings kommun', '000000-0000', 'kommunfullmäktige', 'KS 1']]),
        table1('beslut_op_handelse', ['beslut_op_id', 'handelsetyp', 'datum'], [[brace(OWN), 'fattat', '2026-04-27']]),
        table1('beslut_op_dokumentreferens', ['beslut_op_id', 'dokumentreferens_id'], [[brace(OWN), 'd3']]),
        table1('dokumentreferens_op', ['namn', 'kortnamn', 'datumangivelse', 'specifik_referens', 'dokumentreferens_id', 'referens_id', 'lank', 'identitet', 'namespace', 'producentens_identitet', 'tidsstampel', 'avser'],
          [['Yttrande', null, null, null, 'd1', null, 'https://kommun.example/y.pdf', null, null, 'y.pdf', '2026-03-01', 'Granskning'], ['MKB', null, null, null, 'd2', null, null, null, null, 'mkb.pdf', '2026-03-02', 'MKB'], ['Protokoll', null, null, null, 'd3', null, null, null, null, 'p.pdf', '2026-04-27', 'Beslut'], ['planbeskrivning', null, null, null, 'd4', null, 'planbeskrivning.docx', null, null, 'pb.docx', '2026-04-01', 'Text']]),
        table1('oversiktsplan_underlag', ['underlag_id', 'underlagstyp_varde'], [['u1', 'Länsstyrelsens granskningsyttrande'], ['u2', 'Miljökonsekvensbeskrivning']]),
        table1('oversiktsplan_underlag_underlag', ['underlag_id', 'dokumentreferens_id'], [['u1', 'd1'], ['u2', 'd2']]),
        table1('dokumentavsnitt', ['avsnittstyp_varde', 'avsnittsbokmarke_id', 'dokumentreferens_id', 'dokument_id', 'objektidentitet'], [['Beskrivning', 'Besk_01', 'd4', null, brace(ID(1))]]),
        table1('avsnittsbokmärke', ['avsnittsbokmarke_id', 'avsnittsbokmarke_text'], [['Besk_01', 'Kållandsö kulturmiljö']]),
      ] });
    const meta = await D.require('io/importers/detaljplan').importGeoPackage(new File([/** @type {any} */ (bytes)], 'op.gpkg'), {}, 'Mallens form'); made.push(meta.id);
    const out = await D.require('io/exporters/oversiktsplan').make(meta.id); const [op, decision, first, second] = propsOf(out.data);
    assert.deepEqual(out.missing, []);
    assert.deepEqual([op.digitaliseringsbeskrivning, op.beslut, decision.objektidentitet, decision.versionGiltigFran], ['Ritad i QGIS.', OWN, OWN, '2026-04-27T00:00:00Z']);
    assert.deepEqual([decision.beslutandeOrganisation, decision.beslutandeInstans, decision.diarienummer, decision.beslutsdokument[0].namn], [{ organisationsnamn: 'Lidköpings kommun', organisationsnummer: '000000-0000' }, 'kommunfullmäktige', 'KS 1', 'Protokoll']);
    assert.deepEqual(op.underlag.map((u) => [u.underlagstyp.varde, u.underlag[0].externReferens.identitet, u.underlag[0].externReferens.tidsstampel]), [['Länsstyrelsens granskningsyttrande', 'y.pdf', '2026-03-01T00:00:00Z'], ['Miljökonsekvensbeskrivning', 'mkb.pdf', '2026-03-02T00:00:00Z']], 'the producer\'s identity stands in for the platform\'s');
    assert.deepEqual([first.presentationsskala, first.externReferens], [50000, [{ identitet: 'RI-7', producentensIdentitet: 'RI-7', tidsstampel: '2026-02-01T00:00:00Z', avser: 'Riksintresse' }]]);
    assert.deepEqual(first.dokument.map((d) => [d.avsnittstyp.varde, d.avsnittsbokmarke, d.dokument.namn, d.dokument.externReferens.producentensIdentitet]), [['Beskrivning', ['Besk_01'], 'planbeskrivning', 'pb.docx']]);
    assert.ok(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(second.objektidentitet), 'an object without an identity gets a UUID: ' + second.objektidentitet);
    assert.equal(propsOf((await D.require('io/exporters/oversiktsplan').make(meta.id)).data)[3].objektidentitet, second.objektidentitet, 'the same every time');
    assert.deepEqual(await table(meta.id, 'select avsnitt, dokument, rubrik from _sections'), [['Besk_01', 'planbeskrivning', 'Kållandsö kulturmiljö']]);
    return 'ok';
  }, 60000);

  test('op exchange: a plan made in the app is filled in until its file lacks nothing, and every step is undone', async (assert) => {
    await load();
    const edit = D.require('data/plan-edit'); const exporter = D.require('io/exporters/oversiktsplan');
    const { id } = await D.require('data/plan-new').create({ name: 'Från början', kommunkod: '1494' }); made.push(id);
    const lacks = async () => (await exporter.make(id)).missing.map((m) => m.field + (m.n ? ':' + m.n : ''));
    const areaId = await edit.addArea(id, { tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', geometry: { type: 'Polygon', coordinates: [[[13.1, 58.5], [13.2, 58.5], [13.2, 58.6], [13.1, 58.5]]] } });
    assert.deepEqual(await lacks(), ['planhandelse:2', 'datumPlanhandelse:2', 'underlag'], 'no plan event is guessed');
    assert.deepEqual((await exporter.make(id)).said, [], 'the new area says that it is not being replaced');
    const before = (await datasets.get(id)).plan;
    await edit.setFacts(id, { status: 'Klar för granskning', datumPlanhandelse: '2026-09-01', underlag: [{ typ: 'Miljökonsekvensbeskrivning', dokument: [{ namn: 'MKB\u0007', lank: 'https://kommun.example/mkb.pdf', tidsstampel: '2026-08-01' }] }] });
    assert.deepEqual(await lacks(), []);
    assert.equal((await datasets.get(id)).plan.underlag[0].dokument[0].namn, 'MKB');
    await edit.setFacts(id, { diarienummer: 'KS 7' });
    // P-1281: a plan under review has a case number and no decision yet: nobody is asked who decided and when before somebody has.
    const reviewed = await exporter.make(id); assert.deepEqual([reviewed.missing, reviewed.said.some((x) => x.key === 'op.export.casenumber'), propsOf(reviewed.data).filter((x) => x['feature:typ'] === 'beslutOP').length], [[], true, 0]);
    const check = async () => (await D.require('data/op-check').run(await datasets.get(id), D.require('data/plan').fromRows((await datasets.columns(id)).map((c) => c.name), await datasets.allRows(id)))).found.map((f) => f.id); assert.ok(!(await check()).includes('ÖP-X01'), 'nor in Kontrollera');
    await edit.setFacts(id, { status: 'Antagen' }); assert.deepEqual(await lacks(), ['beslutandeOrganisation', 'handelse'], 'an adopted plan is decided by somebody, some day'); assert.ok((await check()).includes('ÖP-X01')); await edit.undo(id);
    await edit.setFacts(id, { beslutandeOrganisation: 'Lidköpings kommun' }); assert.deepEqual(await lacks(), ['handelse'], 'a decision that is begun lacks when');
    const did = propsOf((await exporter.make(id)).data)[1].objektidentitet;
    await edit.setFacts(id, { datumAntagande: '2026-11-02' });
    const p = propsOf((await exporter.make(id)).data);
    assert.deepEqual([p[1].objektidentitet, p[0].beslut, p[1].handelse, await lacks()], [did, did, [{ handelsetyp: 'fattat', datum: '2026-11-02' }], []], 'the decision keeps its identity');
    await edit.editArea(id, areaId, { planhandelse: 'Antagen', planhandelse_datum: '2026-11-02', egenskaper: JSON.stringify({ underErsattning: true }) });
    const own = propsOf((await exporter.make(id)).data).find((x) => x.objektidentitet === areaId);
    assert.deepEqual([own.planhandelse.varde, own.datumPlanhandelse, own.underErsattning], ['Antagen', '2026-11-02', true]);
    for (let i = 0; i < 5; i++) await edit.undo(id);
    const now = (await datasets.get(id)).plan; delete before.antal; delete now.antal;
    assert.deepEqual(now, before, 'as it was');
    return 'ok';
  }, 60000);

  test('op exchange: the dialog with the plan\'s facts and an area\'s fields keep what the person filled in, and only that', async (assert) => {
    await load();
    const id = await importPlan(FULL(), 'ÖP att fylla i');
    const facts = D.require('ui/bearbeta/plan-facts'); const op = D.require('ui/bearbeta/plan-op-facts'); const basic = D.require('ui/basic');
    const until = async (fn, what) => { for (let i = 0; i < 100; i++) { if (fn()) return; await new Promise((r) => setTimeout(r, 30)); } throw new Error('timeout waiting for ' + what); };
    const dialog = (act) => ({ button: basic.button, dialog: { open: async (o) => { document.body.appendChild(o.body); try { return act(o.body, () => o.actions[1].check()); } finally { o.body.remove(); } } } });
    const get = (body, key) => /** @type {any} */ (body.querySelector(`[data-plan-fact="${key}"]`));
    const info = async () => (await datasets.get(id)).plan;
    const was = await info();
    assert.equal(await facts.open(dialog((_b, check) => check()), { id, slag: 'oversiktsplan', info: was }), false, 'nothing changed, nothing kept');
    const seen = {};
    await facts.open(dialog((body, check) => {
      seen.event = get(body, 'status').value; seen.rows = body.querySelectorAll('[data-plan-underlag-row]').length; seen.digital = get(body, 'digitaltUrsprung').value;
      get(body, 'datumAntagande').value = '2026-02-30'; seen.refused = check(); get(body, 'datumAntagande').value = '2026-04-28';
      body.querySelector('[data-plan-underlag-remove] button, button[data-plan-underlag-remove]').click();
      const add = /** @type {any} */ (body.querySelector('[data-plan-underlag-add] button, button[data-plan-underlag-add]')); add.click();
      const row = Array.from(body.querySelectorAll('[data-plan-underlag-row]')).pop();
      const at = (k) => /** @type {any} */ (row.querySelector(`[data-plan-underlag-${k}]`));
      at('name').value = 'Granskningsyttrande'; seen.kindless = check(); at('kind').value = 'Länsstyrelsens granskningsyttrande'; at('link').value = 'yttrande'; seen.badlink = check(); at('link').value = 'https://kommun.example/gy.pdf';
      return check();
    }), { id, slag: 'oversiktsplan', info: was });
    assert.deepEqual([seen.event, seen.rows, seen.digital, seen.refused, seen.kindless, seen.badlink], ['Antagen', 3, 'ja', false, false, false]);
    const now = await info();
    assert.deepEqual([now.datumAntagande, now.diarienummer, now.underlag.map((u) => [u.typ, u.dokument.length])], ['2026-04-28', 'KS 2024/12', [['Miljökonsekvensbeskrivning', 2], ['Länsstyrelsens granskningsyttrande', 1]]]);
    assert.equal(now.underlag[0].dokument[0].producentensIdentitet, 'mkb.pdf', 'what the dialog does not show stays');
    const rows = D.require('data/plan').fromRows((await datasets.columns(id)).map((c) => c.name), await table(id, 'select * from data order by ordning'));
    const fields = op.areaFields(rows[1], now); const box = document.createElement('div'); box.append(...fields.els); document.body.appendChild(box);
    try {
      const field = (k) => /** @type {any} */ (box.querySelector(`[data-plan-area-${k}]`));
      await until(() => field('event').options.length > 5, 'the catalogue\'s events');
      assert.deepEqual([field('event').value, field('replaced').value, field('ri').value, field('ri-day').value, fields.changed()], ['Antagen', 'nej', 'RI-7', '2026-02-01', {}]);
      field('event').value = ''; field('ri-day').value = '2026-03-01';
      const changed = fields.changed();
      assert.deepEqual([changed.planhandelse, JSON.parse(changed.egenskaper).externReferens], ['', [{ identitet: 'RI-7', producentensIdentitet: 'R 55', tidsstampel: '2026-03-01', avser: 'Riksintresse', lank: 'https://myndighet.example/ri/7' }]]);
      field('ri-day').value = 'i mars'; let said = ''; try { fields.changed(); } catch (err) { said = err.message; }
      assert.equal(said, D.t('plan.facts.err.date'));
      assert.equal(op.areaFields(rows[0], now).els.length, 3, 'no riksintresse, no reference');
    } finally { box.remove(); }
    return 'ok';
  }, 60000);

  test('op check: the requirements are data in the form Dataregium copies, and each is tried, kept by the app or said not to be', async (assert) => {
    await load();
    const spec = D.require('data/natspec-op'); const check = D.require('data/op-check');
    assert.deepEqual(JSON.parse(JSON.stringify(spec)), spec, 'only data');
    assert.deepEqual([spec.version, spec.media_type, spec.requirements.length, new Set(spec.requirements.map((r) => r.id)).size], ['1.0', D.require('io/exporters/oversiktsplan').MEDIA_TYPE, 34, 34]);
    for (const r of spec.requirements) {
      assert.ok(['stop', 'warning'].includes(r.level) && typeof r.checked === 'boolean' && r.source && /\.$/.test(r.sv) && /\.$/.test(r.en), r.id);
      assert.equal(r.checked, !!check.TRIED[r.id] || check.KEPT.has(r.id) || check.ELSEWHERE.has(r.id), r.id + ' is tried when it says so');
    }
    assert.ok(Object.keys(check.TRIED).every((id) => check.requirement(id)), 'no rule without its words');
    const { DE } = D.require('data/natspec-words'); const ids = spec.requirements.concat(D.require('data/natspec-dp').REQUIREMENTS).map((r) => r.id); assert.deepEqual(Object.keys(DE).sort(), ids.sort(), 'and all have theirs in German');
    return 'ok';
  }, 30000);

  test('op check: a plan that follows the rules has none to say, and each rule broken is found with its objects', async (assert) => {
    await load();
    const check = D.require('data/op-check'); const plan = D.require('data/plan');
    const rowsOf = async (id) => plan.fromRows((await datasets.columns(id)).map((c) => c.name), await table(id, 'select * from data order by ordning'));
    const boundary = area(9, 'Plangeometri', 'Plangeometri', { geometri: { typ: 'yta', position: { type: 'Polygon', coordinates: [[[379000, 6479000], [385000, 6479000], [385000, 6483000], [379000, 6483000], [379000, 6479000]]] }, koordinatsystemPlan: 'EPSG:3006', dimension: 2 } });
    let n = 0;
    const tried = async (change) => { const data = FULL(); data.features.push(feature(JSON.parse(JSON.stringify(boundary)))); change(propsOf(data), data); const id = await importPlan(data, 'ÖP-regler ' + n++); const r = await check.run(await datasets.get(id), await rowsOf(id)); return r.found.map((f) => [f.id, f.as, f.rows.map((x) => Number(x.objektid.slice(-3)) || x.objektid)]); };
    const line = (points) => ({ typ: 'linje', position: { type: 'LineString', coordinates: points.map(([a, b]) => [380000 + a, 6480000 + b]) }, koordinatsystemPlan: 'EPSG:3006', dimension: 2 });
    assert.deepEqual(await tried(() => {}), [], 'nothing to say');
    const cases = [
      ['ÖP-X01', '', [], (p) => { delete p[0].underlag; }, ['OP-JSON-042']],
      ['OP-JSON-003', '', [3], (p) => { p[5].dokument = [section('Ställningstagande', ['1 fel'])]; }],
      ['OP-JSON-006', '', [3], (p) => { p[5].innehallstyp = word('Eget slag', 'Utvecklingsinriktning'); }],
      ['OP-JSON-032', '', [], (p) => { p[0].digitaltUrsprung = false; }, ['OP-JSON-036']],
      ['OP-JSON-032', 'written', [], (p) => { p[0].digitaltUrsprung = false; p[0].underlag.push({ underlagstyp: word('Översiktsplan', 'Underlag'), underlag: [ref('op')] }); }, ['OP-JSON-036']],
      ['OP-JSON-034', '', [9], (p) => { delete p[6].geometri; }],
      ['OP-JSON-038', '', [3], (p) => { p[5].innehallstyp = word('Område', 'Område'); delete p[5].geometri; }, ['OP-046']],
      ['OP-JSON-042', '', [], (p) => { p[0].underlag.pop(); }],
      ['OP-JSON-042', 'later', [], (p) => { p[0].underlag.pop(); p[0].planhandelse = word('Klar för granskning', 'Planhändelse'); }],
      ['OP-JSON-044', '', [], (p, d) => { d.features.splice(1, 2); }],
      ['OP-JSON-060', 'written', [1], (p) => { p[3].innehallstyp = word('Energiproduktion', 'Mark- och vattenanvändning'); }],
      ['OP-JSON-061', 'written', [1], (p) => { p[3].innehallstyp = word('Sjöfart', 'Mark- och vattenanvändning'); }],
      ['OP-JSON-062', 'written', [], (p) => { p[0].underlag.push({ underlagstyp: word('Planeringsunderlag', 'Underlag'), underlag: [ref('x')] }); }],
      ['OP-040', '', [2], (p) => { delete p[4].externReferens; }],
      ['OP-046', '', [], (p) => { p[5].innehallstyp = word('Bostadsförsörjning', 'Bostadsförsörjning'); }],
      ['OP-052', '', [], (p) => { p[0].digitaltUrsprung = false; p[0].datumPaborjat = '2027-01-02'; p[0].underlag.push({ underlagstyp: word('Översiktsplan', 'Underlag'), underlag: [ref('op')] }); }, ['OP-JSON-032', 'OP-JSON-036']],
      ['OP-053', 'info', [], (p) => { delete p[0].digitaliseringsbeskrivning; }],
      ['OP-054', '', [9], (p) => { p[6].geometri = line([[0, 0], [100, 0]]); }],
      ['OP-056', '', [2], (p) => { const a = yta(382000).position.coordinates; p[4].geometri = { typ: 'multiyta', position: { type: 'MultiPolygon', coordinates: [a, yta(384000).position.coordinates] }, koordinatsystemPlan: 'EPSG:3006', dimension: 2 }; }],
      ['OP-057', '', [3, 8], (p, d) => { delete p[5].geometri; d.features.push(feature(area(8, 'Utvecklingsinriktning', 'Utvecklingsinriktning'))); }],
      ['ÖP-X04', '', [3], (p) => { p[5].geometri = line([[0, 0], [100, 100], [100, 0], [0, 100]]); }],
      ['ÖP-X05', '', [3], (p) => { p[5].geometri = line([[0, 0], [1000, 0], [0, 100]]); }],
    ];
    for (const [id, as, rows, change, also = []] of cases) {
      const got = await tried(change);
      assert.deepEqual(got.filter((f) => f[0] === id), [[id, as, rows]], id + ' ' + as);
      assert.deepEqual(got.map((f) => f[0]).filter((x) => x !== id && !also.includes(x)), [], 'only ' + id);
    }
    assert.ok(!check.spiked({ points: [[0, 0], [100, 0], [0, 30]], ring: false }), 'about 17 degrees is no spike');
    assert.ok(!check.crossing({ points: [[0, 0], [10, 0], [10, 10], [0, 10]], ring: true }) && check.crossing({ points: [[0, 0], [10, 10], [10, 0], [0, 10]], ring: true }));
    // An area that is not valid (P-1347), whatever the reason; parts and holes that meet in a corner are.
    const m = (list) => list.map((c) => D.require('data/geo').swerefToWgs84(400000 + c[0], 6200000 + c[1])); const box = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]];
    const poly = (...rings) => ({ type: 'Polygon', coordinates: rings.map(m) }); const multi = (...rings) => ({ type: 'MultiPolygon', coordinates: rings.map((r) => [m(r)]) });
    assert.deepEqual([poly(box(0, 0, 100)), poly(box(0, 0, 100), box(20, 20, 10), box(30, 30, 10)), multi(box(0, 0, 100), box(100, 100, 50)), poly([[0, 0], [100, 0], [0, 0], [0, 0]]), poly([[0, 0], [50, 0], [100, 0], [0, 0]]), poly([[0, 0], [100, 100], [100, 0], [0, 100], [0, 0]]),
      poly([[0, 0], [50, 0], [100, 50], [50, 50], [50, 0], [0, -50], [0, 0]]), poly(box(0, 0, 100), box(80, 20, 50)), multi(box(0, 0, 100), box(100, 0, 100)), { type: 'Point', coordinates: [13, 55] }].map(check.invalid), ['', '', '', 'few', 'few', 'crossed', 'crossed', 'between', 'between', '']);
    // In Kontrollera: a section of its own, the breaches first, the met and the untried said.
    const id = made[made.length - 1]; const res = await D.require('data/kind-checks').run(await datasets.get(id), 'plan'); const own = res.find((s) => s.id === 'rules').findings;
    assert.deepEqual(own.map((f) => [f.status, f.key.replace('kindcheck.op.rule', '')]), [['warn', '.objects'], ['ok', 's.kept'], ['info', 's.untried']]);
    assert.ok(!/kindcheck|undefined/.test(own.map((f) => D.t(f.key, f.params)).join(' ')), own.map((f) => D.t(f.key, f.params)).join(' | '));
    return 'ok';
  }, 90000);

  // --- the delivery: template 1.0 and the Word file changed in place ---

  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const para = (inner, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}${inner}</w:p>`; const run = (text) => `<w:r><w:t>${text}</w:t></w:r>`;
  const marked = (n, name, text) => para(`<w:bookmarkStart w:id="${n}" w:name="${name}"/>${run(text)}<w:bookmarkEnd w:id="${n}"/>`);
  const PICTURE = para('<w:r><w:drawing><pic/></w:drawing></w:r>'); const TABLE = `<w:tbl><w:tblPr/><w:tr><w:tc>${para(run('Skolor'))}</w:tc></w:tr></w:tbl>`;
  const DOCUMENT = `<?xml version="1.0"?><w:document xmlns:w="${W}"><w:body>${para(run('Mål'), 'Rubrik1')}${marked(1, 'Syfte', 'Kommunen växer.')}${PICTURE}${marked(2, 'St_01', 'Staden byggs tätare.')}${TABLE}${marked(3, 'St_02', 'Skolan får plats.')}${marked(4, 'Besk_01', 'Kvarteren är små.')}</w:body></w:document>`;
  const STYLES = `<w:styles xmlns:w="${W}"><w:style w:type="paragraph" w:styleId="Rubrik1"><w:name w:val="heading 1"/></w:style></w:styles>`;
  const zip = () => D.require('platform/storage/zip');
  const wordFile = async (xml) => new Uint8Array(await (await zip().createZip({ 'word/document.xml': xml, 'word/styles.xml': STYLES, 'word/media/image1.png': new Uint8Array([9, 8, 7]) })).arrayBuffer());
  /** Every table of a GeoPackage as rows by their columns' names, without the row ids and the shapes. */
  async function tablesOf(bytes) {
    const { engine } = await D.require('io/importers/sqlite').openFile(new File([bytes], 'op.gpkg')); const out = {};
    try {
      for (const [name] of (await engine.exec("select table_name from gpkg_contents order by 1"))[0].values) {
        const r = (await engine.exec(`select * from "${name}"`))[0]; if (!r) { out[name] = []; continue; }
        out[name] = r.values.map((v) => Object.fromEntries(r.columns.map((c, i) => [c, v[i]]).filter(([c, x]) => !['fid', 'OBJECTID', 'id', 'geom'].includes(c) && x !== null))).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
      }
    } finally { engine.terminate(); }
    return out;
  }

  test('op delivery: every table of template 1.0 comes back the same through the app, and so does the plan', async (assert) => {
    await load(); await D.ensure(['export']);
    const id = await importPlan(FULL(), 'ÖP som leverans');
    const plans = D.require('io/exporters/plan-delivery'); const exporter = D.require('io/exporters/oversiktsplan');
    const first = await plans.build(id); const file = first.files.find((f) => f.role === 'plankarta'); const tables = await tablesOf(file.bytes);
    const brace = (v) => `{${v.toUpperCase()}}`;
    // P-1229: several levels in one field, as text a program filters on, and GDAL's count of the rows, which QGIS shows for a filtered layer.
    { const levels = Object.entries(tables).filter(([k]) => k.startsWith('innehall_op_utvecklingsinriktning')).flatMap(([, rows]) => rows.map((r) => r.sambandsniva_varde)).filter(Boolean); assert.ok(levels.includes('Regional'), JSON.stringify(levels)); const all = Object.entries(tables).filter(([k]) => k.startsWith('innehall_op_utvecklingsinriktning')).flatMap(([, rows]) => rows.map((r) => r.sambandsnivaer)).filter(Boolean); assert.deepEqual(all.map((x) => JSON.parse(x)), [['Regional', 'Lokal']], 'the first in the model\'s own field, which a code list answers to, and all beside it');
      const { engine } = await D.require('io/importers/sqlite').openFile(new File([file.bytes], 'op.gpkg'));
      try { const said = (await engine.exec('select table_name, feature_count from gpkg_ogr_contents'))[0].values; assert.deepEqual(said.map(([k, n]) => [k, Number(n)]).sort(), Object.entries(tables).map(([k, r]) => [k, r.length]).sort()); } finally { engine.terminate(); } }
    assert.deepEqual([tables.beslut_op.length, tables.beslut_op_handelse.length, tables.beslut_op_dokumentreferens.length, tables.oversiktsplan_underlag.length, tables.oversiktsplan_underlag_underlag.length], [2, propsOf(FULL()).slice(1, 3).reduce((n, d) => n + d.handelse.length, 0), propsOf(FULL()).slice(1, 3).reduce((n, d) => n + (d.beslutsdokument || []).length, 0), 2, 3]);
    assert.equal(tables.oversiktsplan[0].beslut, brace(OWN));
    const [own] = tables.beslut_op.filter((d) => d.objektidentitet === brace(OWN));
    assert.deepEqual([own.beslutande_organisation_namn, own.beslutande_organisation_nummer, own.beslutande_instans, own.diarienummer], ['Lidköpings kommun', '000000-0000', 'kommunfullmäktige', 'KS 2024/12']);
    const known = new Set(tables.dokumentreferens_op.map((d) => d.dokumentreferens_id));
    for (const [name, rows] of Object.entries(tables)) for (const r of rows) if (r.dokumentreferens_id) assert.ok(known.has(r.dokumentreferens_id), name + ' points at a document that is there');
    assert.ok(tables.dokumentreferens_op.some((d) => d.namn === 'mkb-bilaga' && d.producentens_identitet === 'mkb-bilaga.pdf' && d.tidsstampel && d.avser === 'Handling'));
    const meta = await D.require('io/importers/detaljplan').importGeoPackage(new File([file.bytes], 'op.gpkg'), {}, 'Tillbaka'); made.push(meta.id);
    const again = await tablesOf((await plans.build(meta.id)).files.find((f) => f.role === 'plankarta').bytes);
    assert.deepEqual(Object.keys(again), Object.keys(tables));
    for (const name of Object.keys(tables)) assert.deepEqual(again[name], tables[name], name);
    // The exchange file made of the plan that came back: what the template has a place for is the same.
    const [a, b] = [await exporter.make(id), await exporter.make(meta.id)].map((x) => { assert.deepEqual(x.missing, []); return propsOf(x.data).map(plainly); });
    assert.deepEqual(b.map((p) => p.objektidentitet), a.map((p) => p.objektidentitet), 'the same objects and decisions');
    a.forEach((p, i) => { for (const k of ['beslut', 'handelse', 'beslutandeOrganisation', 'beslutandeInstans', 'diarienummer', 'innehallstyp', 'namn', 'precisering', 'berorAnnatInnehall', 'sambandsniva', 'externReferens', 'digitaliseringsbeskrivning', 'datumPaborjat']) assert.deepEqual(b[i][k], p[k], p['feature:typ'] + ' ' + k); assert.equal((b[i].underlag || []).length, (p.underlag || []).length); });
    return 'ok';
  }, 90000);

  test('op delivery: the plan map has every table, column type and code list of database model 1.0, and one filled in elsewhere is read (P-1571)', async (assert) => {
    await load(); await D.ensure(['export']);
    const template = D.require('data/op-template'); const plans = D.require('io/exporters/plan-delivery');
    const data = FULL(); const list = propsOf(data); const word1 = 'Ny användning'; list[4].anvandningsstatus = word1;
    const id = await importPlan(data, 'ÖP i modell 1.0'); const bytes = (await plans.build(id)).files.find((f) => f.role === 'plankarta').bytes;
    const { engine } = await D.require('io/importers/sqlite').openFile(new File([bytes], 'op.gpkg'));
    const all = async (sql) => { const r = (await engine.exec(sql))[0]; return r ? r.values : []; };
    let changed = null;
    try {
      const has = new Map(await all('select table_name, data_type from gpkg_contents'));
      assert.deepEqual([has.size, Array.from(has.values()).filter((x) => x === 'features').length], [81, 47], 'every table, the empty ones too');
      const typesOf = async (table) => Object.fromEntries((await all(`pragma table_info("${table}")`)).map((r) => [r[1], String(r[2]).toLowerCase()]));
      const area1 = await typesOf('innehall_op_markochvattenanvandning_polygon'); const lis = await typesOf('innehall_op_lis_line');
      assert.deepEqual([area1.geom, area1.planhandelse_datum, area1.under_ersattning, area1.presentationsskala, 'kompletterandeInnehallstyp' in area1, lis.geom, 'anvandningsstatus' in lis], ['multipolygon', 'datetime', 'smallint', 'float', true, 'multilinestring', false]);
      assert.deepEqual([(await typesOf('beslut_op_handelse')).datum, (await typesOf('oversiktsplan')).datum_paborjat, 'versiongiltigfran' in await typesOf('oversiktsplan')], ['date', 'datetime', true]);
      for (const [name, type, srs] of await all('select table_name, geometry_type_name, srs_id from gpkg_geometry_columns')) { assert.equal(srs, 3006); assert.ok(name.endsWith('_line') ? type === 'MULTILINESTRING' : name.endsWith('_point') ? type === 'POINT' : type === 'MULTIPOLYGON', name + ': ' + type); }
      // The code lists: 23, all of the catalogue's newest version, and no list empty.
      const lists = Array.from(has.keys()).filter((k) => k.endsWith('_lookup')); assert.equal(lists.length, 23);
      for (const k of lists) { const rows = await all(`select version_opkatalogen, vardereferens from "${k}"`); assert.ok(rows.length && rows.every((r) => r[0] === '2.4' && /^\{[0-9A-F-]{36}\}$/.test(r[1])), k + ': ' + JSON.stringify(rows.slice(0, 2))); }
      assert.ok((await all("select innehallstyp_varde from innehall_op_riksintressen_lookup")).some((r) => r[0] === 'Kulturmiljövård'));
      assert.deepEqual(await all('select planhandelse_datum, kompletterandeInnehallstyp from innehall_op_markochvattenanvandning_polygon'), [['2026-06-01T00:00:00.000Z', 'Skola']]);
      // Boverket's own project for QGIS lies in it (P-2350): of this file, and of layers that it has.
      const projects = await all('select name, content from qgis_projects'); assert.deepEqual(projects.map((r) => r[0]), ['OP_projekt']); assert.ok(!has.has('qgis_projects'), 'no layer');
      const zip = D.require('platform/storage/zip'); const packed = await zip.readZip(Uint8Array.from(String(projects[0][1]).match(/../g), (x) => parseInt(x, 16))); const qgs = zip.text(packed[Object.keys(packed).find((k) => k.endsWith('.qgs'))]);
      const sources = Array.from(qgs.matchAll(/<datasource>([^<|]*)\|layername=([^<|]*)/g), (m) => [m[1], m[2]]); assert.ok(sources.length === 81 && sources.every((x) => x[0] === './databasmodell_op_1.0.gpkg' && has.has(x[1])), JSON.stringify(sources.filter((x) => !has.has(x[1])).slice(0, 5)));
      assert.ok(new DOMParser().parseFromString(qgs, 'text/xml').querySelector('qgis > projectlayers'), 'whole');
      const other = await D.require('data/op-qgis').projectFor('Plan & "ö" $1.gpkg'); const its = await zip.readZip(Uint8Array.from(other.content.match(/../g), (x) => parseInt(x, 16))); const doc = new DOMParser().parseFromString(zip.text(its[Object.keys(its).find((k) => k.endsWith('.qgs'))]), 'text/xml');
      assert.ok(Array.from(doc.querySelectorAll('maplayer > datasource')).every((x) => x.textContent.startsWith('./Plan & "ö" $1.gpkg|')), 'the name the file gets'); assert.ok(!new XMLSerializer().serializeToString(doc).includes('databasmodell_op_1.0.gpkg'), 'nothing is left of the old name');
      // What the model has no column for in that table is not lost.
      const ri = Array.from(has.keys()).filter((k) => /^innehall_op_riksintressenop_(polygon)$/.test(k))[0]; assert.deepEqual(await all(`select anvandningsstatus from ${ri}`), [[word1]]);
      // As another program fills it in: Swedish midnight in UTC.
      for (const sql of ["update oversiktsplan set planhandelse_datum = '2026-05-31T22:00:00Z', datum_paborjat = '2024-02-29T23:00:00Z'", "update innehall_op_markochvattenanvandning_polygon set planhandelse_datum = '2026-05-31T22:00:00Z'"]) await engine.run(sql);
      changed = new Uint8Array(await engine.export());
    } finally { engine.terminate(); }
    const meta = await D.require('io/importers/detaljplan').importGeoPackage(new File([changed], 'op.gpkg'), {}, 'Ifylld i ett annat program'); made.push(meta.id);
    assert.deepEqual([meta.plan.datumPlanhandelse, meta.plan.datumPaborjat], ['2026-06-01', '2024-03-01'], 'the days in Sweden');
    const got = await table(meta.id, "select tema, planhandelse_datum, geometrityp, anvandningsstatus from data order by ordning");
    assert.deepEqual(got.find((r) => r[0] === 'markochvattenanvandning').slice(0, 3), ['markochvattenanvandning', '2026-06-01', 'Polygon'], 'an area of one part is a polygon again');
    assert.equal(got.find((r) => r[0] === 'riksintressenop')[3], word1);
    assert.deepEqual(['2026-06-01', '2026-12-31T23:00:00.000Z', '2026-06-01T00:00:00', '', 'våren'].map(template.dayIn), ['2026-06-01', '2027-01-01', '2026-06-01', '', 'våren']);
    return 'ok';
  }, 90000);

  test('op delivery: the municipality\'s own colours go with the plan map and come back, and a colour column of another program is read (P-1572)', async (assert) => {
    await load(); await D.ensure(['export']); const edit = D.require('data/plan-edit'); const catalog = D.require('data/plan-catalog'); const plans = D.require('io/exporters/plan-delivery'); const importer = D.require('io/importers/detaljplan');
    assert.deepEqual(['#ABC', '#ffd37f', '#ffd37fcc', '255,211,127', '255,211,127,255,rgb:1,0.8,0.5,1', 'rgb(255, 211, 127)', 'gul', '300,1,1', 'grönaktig', null].map(catalog.colorText), ['#aabbcc', '#ffd37f', '#ffd37f', '#ffd37f', '#ffd37f', '#ffd37f', 'Gul', '', '', '']);
    const id = await importPlan(FULL(), 'ÖP med färger'); const use = (await table(id, "select objektid from data where tema = 'markochvattenanvandning'"))[0][0];
    const colourOf = async (d) => (await table(d, "select farg from data where tema = 'markochvattenanvandning'"))[0][0];
    await edit.setColour(id, [use], '#ffd37f'); assert.equal(await colourOf(id), '#ffd37f');
    const bytes = (await plans.build(id)).files.find((f) => f.role === 'plankarta').bytes;
    const back = await importer.importGeoPackage(new File([bytes], 'op.gpkg'), {}, 'ÖP med färger åter'); made.push(back.id); assert.equal(await colourOf(back.id), '#ffd37f');
    // The column as another program names and writes it.
    const { engine } = await D.require('io/importers/sqlite').openFile(new File([bytes], 'op.gpkg')); let other = null;
    try {
      for (const sql of ['alter table innehall_op_markochvattenanvandning_polygon rename column farg to fill_color', "update innehall_op_markochvattenanvandning_polygon set fill_color = '10,20,30,255'"]) await engine.run(sql);
      other = new Uint8Array(await engine.export());
    } finally { engine.terminate(); }
    const read = await importer.importGeoPackage(new File([other], 'op.gpkg'), {}, 'ÖP med andra färger'); made.push(read.id); assert.equal(await colourOf(read.id), '#0a141e');
    // A colour changed in QGIS alone, in the file the app gave it (P-1633).
    const geoEdit = D.require('data/geo-edit'); const out = await geoEdit.outgoing(id); const again = await D.require('io/importers/sqlite').openFile(new File([out.bytes], 'op.gpkg')); let saved = null;
    try { await again.engine.run("update innehall_op_markochvattenanvandning_polygon set farg = '#112233'"); saved = new Uint8Array(await again.engine.export()); } finally { again.engine.terminate(); }
    await geoEdit.adopt(id, saved, { app: 'qgis', saves: 1, out }); assert.equal(await colourOf(id), '#112233'); await edit.undo(id); assert.equal(await colourOf(id), '#ffd37f', 'undone');
    return 'ok';
  }, 90000);

  test('op delivery: the Word file the plan came with keeps its pictures and tables, and one that cannot be changed so is said', async (assert) => {
    await load(); await D.ensure(['export']);
    const plans = D.require('io/exporters/plan-delivery'); const edit = D.require('data/plan-edit'); const doc = 'planbeskrivning.docx';
    const source = await importPlan(FULL(), 'ÖP med Word'); const map = (await plans.build(source)).files.find((f) => f.role === 'plankarta').bytes;
    const original = await wordFile(DOCUMENT);
    const meta = await D.require('data/plan-delivery').importDelivery([new File([map], 'op.gpkg'), new File([/** @type {any} */ (original)], doc)], {}); made.push(meta.id);
    const wordOf = async (built) => built.files.find((f) => f.name === doc).bytes; const xmlOf = async (bytes) => new TextDecoder().decode((await zip().readZip(bytes))['word/document.xml']);
    const untouched = await plans.build(meta.id);
    assert.deepEqual([Array.from(await wordOf(untouched)), untouched.note], [Array.from(original), ''], 'nothing changed: the file as it came');
    await edit.editSection(meta.id, { avsnitt: 'St_01', dokument: doc }, { text: 'Staden byggs tätare vid stationen.' });
    const changed = await plans.build(meta.id);
    assert.equal(await xmlOf(await wordOf(changed)), DOCUMENT.replace('<w:t>Staden byggs tätare.', '<w:t xml:space="preserve">Staden byggs tätare vid stationen.'), 'only the words of that section');
    assert.equal(changed.note, '');
    // A file that cannot be changed in place is made anew, and that is said.
    const odd = new TextEncoder().encode('not a Word file');
    const files = D.require('data/dataset-files'); const kind = (await files.list(meta.id)).find((f) => f.name === doc).kind;
    const handle = await datasets.ensureOpen(meta.id); await handle.engine.exec(`delete from ${files.TABLE} where name = ?`, [doc]); await files.put(handle, [{ name: doc, kind, bytes: odd }]);
    const anew = await plans.build(meta.id);
    assert.ok(anew.note.includes(doc) && !/plan\.delivery/.test(anew.note), 'said: ' + anew.note);
    assert.ok((await D.require('data/plan-delivery').readDocx(await wordOf(anew))).some((b) => b.name === 'St_01' && b.text.includes('vid stationen')));
    return 'ok';
  }, 90000);

  test('op exchange: decisions, underlag and references changed in QGIS come back, and what is removed there goes (P-1333)', async (assert) => {
    await load(); await D.ensure(['export', 'recipes']);
    const id = await importPlan(FULL(), 'ÖP i QGIS'); const geoEdit = D.require('data/geo-edit'); const sqlite = D.require('engines/sqlite');
    const info = async () => (await datasets.get(id)).plan; const before = await info();
    const out = await geoEdit.outgoing(id); assert.equal(out.sent, 'export');
    const change = async (sql) => {
      const engine = new sqlite.SqliteEngine(); await engine.start();
      try { await engine.open(out.bytes.slice().buffer); for (const s of sql) await engine.run(s); return new Uint8Array(await engine.export()); } finally { engine.terminate(); }
    };
    await geoEdit.adopt(id, out.bytes, { app: 'qgis', saves: 1, out });
    assert.deepEqual(sorted(Object.assign({}, await info(), { antal: 0 })), sorted(Object.assign({}, before, { antal: 0 })), 'saved unchanged, nothing lost');
    const own = `'{${OWN.toUpperCase()}}'`; const other = `'{${OTHER.toUpperCase()}}'`;
    const saved = await change([`update beslut_op set diarienummer = 'KS 2024/99' where objektidentitet = ${own}`, `update beslut_op_handelse set datum = '2026-04-28' where beslut_op_id = ${own} and handelsetyp = 'fattat'`,
      `delete from beslut_op where objektidentitet = ${other}`, `delete from beslut_op_handelse where beslut_op_id = ${other}`,
      "delete from oversiktsplan_underlag_underlag where underlag_id in (select underlag_id from oversiktsplan_underlag where underlagstyp_varde = 'Miljökonsekvensbeskrivning')", "delete from oversiktsplan_underlag where underlagstyp_varde = 'Miljökonsekvensbeskrivning'",
      "update dokumentreferens_op set lank = 'https://kommun.example/nytt.pdf' where namn = 'yttrande'"]);
    const { t } = D.require('ui/i18n'); const told = (await geoEdit.check(id, saved, { out, base: out.bytes })).warnings.join(' ');
    assert.ok(told.includes(t('editapp.warn.facts', { what: ['documents', 'decisions', 'underlag'].map((k) => t('editapp.facts.' + k)).join(', ') })), told);
    await geoEdit.adopt(id, saved, { app: 'qgis', saves: 2, out, base: out.bytes });
    const now = await info();
    assert.deepEqual([now.diarienummer, now.datumAntagande, now.beslut, now.beslutslista.length, now.beslutId, now.beslutandeOrganisation], ['KS 2024/99', '2026-04-28', 1, 1, OWN, 'Lidköpings kommun']);
    assert.deepEqual(now.underlag.map((u) => [u.typ, u.dokument.map((d) => d.lank)]), [['Länsstyrelsens granskningsyttrande', ['https://kommun.example/nytt.pdf']]]);
    const file = propsOf((await D.require('io/exporters/oversiktsplan').make(id)).data); const decisions = file.filter((p) => p['feature:typ'] === 'beslutOP');
    assert.deepEqual([decisions.length, decisions[0].diarienummer, file[0].underlag.length], [1, 'KS 2024/99', 1], 'and in the plan\'s delivery');
    await D.require('data/plan-edit').undo(id);
    assert.deepEqual([(await info()).beslut, (await info()).underlag.length], [2, 2], 'undone');
    return 'ok';
  }, 60000);

  test('op exchange: links between the text and the areas made, changed and removed in QGIS come back (P-1361)', async (assert) => {
    await load(); await D.ensure(['export', 'recipes']);
    const id = await importPlan(FULL(), 'ÖP med kopplingar'); const geoEdit = D.require('data/geo-edit'); const sqlite = D.require('engines/sqlite');
    const links = async () => (await table(id, "select avsnitt, coalesce(objektid, ''), typ, kalla from _section_links order by 1, 2")).map((r) => r.slice(0, 3).join('|')); const before = await links();
    const out = await geoEdit.outgoing(id); assert.equal(out.sent, 'export');
    const change = async (sql) => {
      const engine = new sqlite.SqliteEngine(); await engine.start();
      try { await engine.open(out.bytes.slice().buffer); for (const s of sql) await engine.run(s); return new Uint8Array(await engine.export()); } finally { engine.terminate(); }
    };
    const { t } = D.require('ui/i18n'); const told = async (bytes) => (await geoEdit.check(id, bytes, { out, base: out.bytes })).warnings.join(' ');
    const word1 = t('editapp.facts.links'); assert.ok(!(await told(out.bytes)).includes(word1)); assert.ok(!(await told(await change(['drop table dokumentavsnitt']))).includes(word1), 'a table that is lost takes nothing away');
    // A link made in the app after the file went is no part of what the save changed.
    await D.require('data/plan-edit').link(id, { avsnitt: 'St_02', dokument: (await table(id, "select dokument from _sections where avsnitt = 'St_02'"))[0][0] }, [ID(2)]);
    const put = (mark, n, typ) => `insert into dokumentavsnitt (avsnittstyp_varde, avsnittsbokmarke_id, objektidentitet) values ('${typ}', '${mark}', '{${ID(n).toUpperCase()}}')`;
    const saved = await change(["delete from dokumentavsnitt where avsnittsbokmarke_id = 'Besk_01'", put('St_01', 2, 'Ställningstagande'), "insert into avsnittsbokmärke (avsnittsbokmarke_id, avsnittsbokmarke_text) values ('Ny_01', 'Nytt avsnitt')", put('Ny_01', 1, 'Beskrivning'), "update dokumentavsnitt set avsnittstyp_varde = 'Beskrivning' where avsnittsbokmarke_id = 'St_02'"]);
    assert.ok((await told(saved)).includes(word1), await told(saved));
    await geoEdit.adopt(id, saved, { app: 'qgis', saves: 1, out, base: out.bytes });
    const want = before.filter((l) => !l.startsWith('Besk_01')).map((l) => (l.startsWith('St_02') ? l.replace(/[^|]*$/, 'Beskrivning') : l)).concat([`St_01|${ID(2)}|Ställningstagande`, `St_02|${ID(2)}|Ställningstagande`, `Ny_01|${ID(1)}|Beskrivning`]);
    assert.deepEqual((await links()).sort(), want.sort());
    assert.deepEqual(await table(id, "select rubrik, typ from _sections where avsnitt = 'Ny_01'"), [['Nytt avsnitt', 'Beskrivning']]);
    await D.require('data/plan-edit').undo(id); assert.deepEqual((await links()).sort(), before.concat([`St_02|${ID(2)}|Ställningstagande`]).sort(), 'undone');
    return 'ok';
  }, 60000);

  test('op exchange: a heading changed in QGIS comes back, and the file to QGIS has the links made in the app (P-1397)', async (assert) => {
    await load(); await D.ensure(['export', 'recipes']); const geoEdit = D.require('data/geo-edit'); const planEdit = D.require('data/plan-edit'); const sqlite = D.require('engines/sqlite'); const { t } = D.require('ui/i18n');
    const first = await importPlan(FULL(), 'ÖP med rubriker'); const own = (await geoEdit.outgoing(first)).bytes;
    const meta = await D.require('io/importers/detaljplan').importGeoPackage(new File([/** @type {any} */ (own)], 'plan.gpkg'), {}, 'ÖP ur QGIS'); made.push(meta.id); const id = meta.id;
    const inFile = async (bytes, sql, save) => { const engine = new sqlite.SqliteEngine(); await engine.start(); try { await engine.open(bytes.slice().buffer); if (save) { for (const s of sql) await engine.run(s); return new Uint8Array(await engine.export()); } const r = await engine.exec(sql); return r[0] ? r[0].values : []; } finally { engine.terminate(); } };
    const original = await geoEdit.outgoing(id); assert.equal(original.sent, 'original', 'nothing changed: its own file');
    // Linked in the app, the original no longer has what the plan has; undone, it does.
    const dokument = (await table(id, "select coalesce(dokument, '') from _sections where avsnitt = 'St_02'"))[0][0]; await planEdit.link(id, { avsnitt: 'St_02', dokument }, [ID(2)]);
    const out = await geoEdit.outgoing(id); assert.deepEqual([out.sent, out.stale], ['export', true]); assert.equal((await inFile(out.bytes, `select 1 from dokumentavsnitt where avsnittsbokmarke_id = 'St_02' and lower(objektidentitet) = '{${ID(2)}}'`)).length, 1, 'the link is in the file');
    await planEdit.undo(id); assert.equal((await geoEdit.outgoing(id)).sent, 'original'); await planEdit.unlink(id, { avsnitt: 'St_01', dokument }, [ID(1)]); assert.equal((await geoEdit.outgoing(id)).sent, 'export', 'a link taken away too'); await planEdit.undo(id);
    const saved = await inFile(own, ["update avsnittsbokmärke set avsnittsbokmarke_text = 'Ny rubrik' where avsnittsbokmarke_id = 'St_01'", "update avsnittsbokmärke set avsnittsbokmarke_text = '' where avsnittsbokmarke_id = 'St_02'"], true);
    const heads = async () => table(id, "select avsnitt, coalesce(rubrik, '') from _sections where avsnitt in ('St_01', 'St_02') order by 1"); const before = await heads();
    assert.ok((await geoEdit.check(id, saved, { out: original, base: own })).warnings.join(' ').includes(t('editapp.facts.headings')));
    await geoEdit.adopt(id, saved, { app: 'qgis', saves: 1, out: original, base: own });
    assert.deepEqual(await heads(), [['St_01', 'Ny rubrik'], before[1]], 'the emptied one stays as it was');
    const facts = JSON.parse((await table(id, `select egenskaper from data where objektid = '${ID(1)}'`))[0][0]); assert.ok(facts.dokument.includes('Ny rubrik'), 'the area names it: ' + JSON.stringify(facts.dokument));
    await planEdit.undo(id); assert.deepEqual(await heads(), before, 'undone');
    // P-1416: a heading, a type or a section changed only in the app; the text alone is not in the file.
    const sent = async () => (await geoEdit.outgoing(id)).sent; const one = { avsnitt: 'St_01', dokument };
    await planEdit.editSection(id, one, { text: 'Bara texten.' }); assert.equal(await sent(), 'original', 'the text alone');
    await planEdit.editSection(id, one, { rubrik: 'Rubrik ur appen' }); const written = await geoEdit.outgoing(id); assert.deepEqual([written.sent, written.stale], ['export', true]);
    assert.deepEqual(await inFile(written.bytes, "select avsnittsbokmarke_text from avsnittsbokmärke where avsnittsbokmarke_id = 'St_01'"), [['Rubrik ur appen']]);
    // A save of the written file leaves the original behind still.
    await geoEdit.adopt(id, written.bytes, { app: 'qgis', saves: 1, out: written, base: written.bytes }); assert.equal(await sent(), 'export', 'after a save too'); await planEdit.undo(id);
    await planEdit.undo(id); assert.equal(await sent(), 'original', 'undone');
    await planEdit.deleteSection(id, one); assert.equal(await sent(), 'export', 'a section taken away'); await planEdit.undo(id); assert.equal(await sent(), 'original');
    return 'ok';
  }, 90000);

  test('op exchange: cleanup', async () => { for (const id of made) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();

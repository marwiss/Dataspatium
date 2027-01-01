// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for IDS files as their own kind (io/importers/ids, ui/bearbeta/ids-view, Kontrollera; PLAN 12 c) on a small hand-written
 * IDS 1.0 file: a required specification (a class with a predefined type, a property with choices and a data type), an optional
 * one (a classification, a material that must not be there, an attribute with a pattern) and a prohibited one (part of a storey).
 * The file is kept as the dataset's original and exported as it came; an IDS saved as .xml is recognised; a file that is not IDS,
 * one without specifications and one over the limit are refused with a message. Kontrollera opens IDS-kontroll in Analysera on a
 * model of the workspace with the file as a picked one (the check in Python is stubbed). The lint without Python (data/ids-lint):
 * nothing in a clean file, each rule's mistake in a bad one, and the card in Bearbeta, Kontrollera and Analysera; a specification
 * that matched nothing is not tested, never passed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const ids = D.require('io/importers/ids');
  const importer = D.require('io/import');
  const sniffer = D.require('io/sniff');
  const datasets = D.require('data/datasets');
  const kinds = D.require('data/kinds');
  const fixtures = D.require('tests/fixtures/ifc');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const simple = (v) => `<ids:simpleValue>${v}</ids:simpleValue>`;
  const IDS = `<?xml version="1.0" encoding="UTF-8"?>
<ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <ids:info><ids:title>Provkrav &amp; väggar</ids:title><ids:version>1.2</ids:version><ids:author>krav@example.org</ids:author><ids:date>2026-11-30</ids:date><ids:purpose>Prov</ids:purpose><ids:milestone>Systemhandling</ids:milestone></ids:info>
  <ids:specifications>
    <ids:specification name="Ytterväggar" ifcVersion="IFC4 IFC4X3_ADD2" identifier="V-01" description="Väggar säger om de är ytterväggar." instructions="Fyll i IsExternal.">
      <ids:applicability minOccurs="1" maxOccurs="unbounded"><ids:entity><ids:name>${simple('IFCWALL')}</ids:name><ids:predefinedType>${simple('SOLIDWALL')}</ids:predefinedType></ids:entity></ids:applicability>
      <ids:requirements><ids:property dataType="IFCBOOLEAN" cardinality="required"><ids:propertySet>${simple('Pset_WallCommon')}</ids:propertySet><ids:baseName>${simple('IsExternal')}</ids:baseName>
        <ids:value><xs:restriction base="xs:string"><xs:enumeration value="TRUE"/><xs:enumeration value="FALSE"/></xs:restriction></ids:value></ids:property></ids:requirements>
    </ids:specification>
    <ids:specification name="Klassade dörrar" ifcVersion="IFC4">
      <ids:applicability minOccurs="0" maxOccurs="unbounded"><ids:entity><ids:name>${simple('IFCDOOR')}</ids:name></ids:entity><ids:classification><ids:system>${simple('CoClass')}</ids:system></ids:classification></ids:applicability>
      <ids:requirements><ids:material cardinality="prohibited"><ids:value>${simple('Asbest')}</ids:value></ids:material>
        <ids:attribute cardinality="optional"><ids:name>${simple('Name')}</ids:name><ids:value><xs:restriction><xs:pattern value="D[0-9]+"/></xs:restriction></ids:value></ids:attribute></ids:requirements>
    </ids:specification>
    <ids:specification name="Inga proxyer på plan" ifcVersion="IFC4">
      <ids:applicability minOccurs="0" maxOccurs="0"><ids:entity><ids:name>${simple('IFCBUILDINGELEMENTPROXY')}</ids:name></ids:entity><ids:partOf relation="IFCRELCONTAINEDINSPATIALSTRUCTURE"><ids:entity><ids:name>${simple('IFCBUILDINGSTOREY')}</ids:name></ids:entity></ids:partOf></ids:applicability>
      <ids:requirements/>
    </ids:specification>
  </ids:specifications>
</ids:ids>`;

  test('ids: an IDS file is recognised and previewed as its specifications, a row each with what it applies to and requires', async (assert) => {
    const found = await sniffer.sniff(new Blob([IDS]));
    assert.deepEqual([found && found.ext, found && found.format], ['ids', 'IDS'], 'io/sniff gives it its own extension');
    assert.ok(ids.sniff(IDS) && !ids.sniff('<?xml version="1.0"?><ids><x/></ids>'), 'the root and the namespace');
    const p = await importer.preview(new File([IDS], 'krav.ids'), {});
    assert.equal(p.importer, 'ids');
    assert.equal(p.kind, 'ids');
    assert.equal(p.totalRows, 3);
    assert.deepEqual(p.columns, ids.COLUMNS.map((c) => c.name));
    assert.equal(p.datasetName, 'Provkrav & väggar', 'named by its title');
    assert.equal(p.ids.milestone, 'Systemhandling');
    assert.deepEqual(p.ids.ifcVersions, ['IFC4', 'IFC4X3_ADD2']);
    const col = (r, name) => p.dataRows[r][p.columns.indexOf(name)];
    assert.deepEqual([col(0, 'nr'), col(0, 'namn'), col(0, 'identifierare'), col(0, 'ifc_version'), col(0, 'kardinalitet')], [1, 'Ytterväggar', 'V-01', 'IFC4, IFC4X3_ADD2', 'required']);
    assert.equal(col(0, 'tillampning'), t('ids.facet.entity.type', { name: 'IFCWALL', type: 'SOLIDWALL' }));
    assert.equal(col(0, 'krav'), t('ids.facet.value', { what: t('ids.facet.property', { name: 'Pset_WallCommon.IsExternal' }), value: 'TRUE | FALSE' }) + ' (IFCBOOLEAN)');
    assert.deepEqual([col(0, 'antal_krav'), col(0, 'beskrivning'), col(0, 'instruktioner')], [1, 'Väggar säger om de är ytterväggar.', 'Fyll i IsExternal.']);
    assert.equal(col(1, 'kardinalitet'), 'optional');
    assert.equal(col(1, 'tillampning'), [t('ids.facet.entity', { name: 'IFCDOOR' }), t('ids.facet.classification.system', { system: 'CoClass' })].join('\n'), 'a facet per line');
    assert.equal(col(1, 'krav'), [t('ids.facet.prohibited', { what: t('ids.facet.value', { what: t('ids.facet.material'), value: 'Asbest' }) }),
      t('ids.facet.optional', { what: t('ids.facet.value', { what: t('ids.facet.attribute', { name: 'Name' }), value: t('ids.value.pattern', { p: 'D[0-9]+' }) }) })].join('\n'));
    assert.deepEqual([col(2, 'kardinalitet'), col(2, 'krav'), col(2, 'antal_krav')], ['prohibited', null, 0]);
    assert.equal(col(2, 'tillampning').split('\n')[1], t('ids.facet.relation', { what: t('ids.facet.partof', { name: 'IFCBUILDINGSTOREY' }), relation: 'IFCRELCONTAINEDINSPATIALSTRUCTURE' }));
    const asXml = await importer.preview(new File([IDS], 'krav.xml', { type: 'application/xml' }), {});
    assert.equal(asXml.importer, 'ids', 'an IDS saved as .xml');
    return 'ok';
  });

  test('ids: a specification without minOccurs and maxOccurs is required, as XSD\'s own default of 1 says, in the preview and the check alike', async (assert) => {
    const cases = [['', 'required'], [' maxOccurs="unbounded"', 'required'], [' minOccurs="0"', 'optional'], [' minOccurs="1"', 'required'], [' maxOccurs="0"', 'prohibited'], [' minOccurs="0" maxOccurs="0"', 'prohibited']];
    const text = '<ids xmlns="http://standards.buildingsmart.org/IDS"><info><title>Antal</title></info><specifications>' + cases.map(([a], i) => `<specification name="S${i}" ifcVersion="IFC4"><applicability${a}><entity><name><simpleValue>IFCWALL</simpleValue></name></entity></applicability></specification>`).join('') + '</specifications></ids>';
    const p = await importer.preview(new File([text], 'antal.ids'), {});
    assert.deepEqual(p.dataRows.map((r) => r[p.columns.indexOf('kardinalitet')]), cases.map((c) => c[1]));
    const checked = await D.require('data/ids-check').parse(text);
    assert.deepEqual([checked.specs[0].min, checked.specs[0].max, checked.specs[2].min], [1, 1, 0], 'the check reads the same');
    return 'ok';
  });

  test('ids: the import keeps the file, the kind says what it is, and the export gives the file back as it came', async (assert) => {
    const meta = await importer.run(new File([IDS], 'krav.ids'), { format: 'ids' }, null, null);
    created.push(meta.id);
    const got = await datasets.get(meta.id);
    assert.equal(got.kind, 'ids');
    assert.equal(got.name, 'Provkrav & väggar');
    assert.equal(got.ids.specifications, 3);
    assert.equal(got.rowCount, 3);
    assert.equal(kinds.ownView(got), 'ids');
    assert.equal(kinds.summary(got), t('ids.specs.n', { n: '3' }));
    const facts = kinds.facts(got).map((f) => f.label + ': ' + f.value).join('\n');
    assert.ok(facts.includes(t('ids.field.milestone') + ': Systemhandling') && facts.includes(t('datasets.kind') + ': ' + t('datasets.kind.ids')), facts);
    const exporter = D.require('io/export');
    const formats = exporter.formatsFor(got).map((f) => f.id);
    assert.ok(formats.includes('ids-original'), formats.join());
    const out = await exporter.exportDataset(meta.id, 'ids-original');
    assert.equal(out.filename, 'krav.ids');
    assert.equal(await out.blob.text(), IDS, 'the file as it came');
    assert.equal(kinds.of(got).wholeFormat, 'ids-original');
    return 'ok';
  });

  test('ids: a file that is not IDS, one without specifications and one over the limit are refused with a message', async (assert) => {
    const refused = async (content, name = 'fel.ids') => { try { await importer.preview(new File([content], name), {}); return ''; } catch (err) { return err.message; } };
    assert.equal(await refused('<?xml version="1.0"?><krav/>'), t('import.err.ids'));
    assert.equal(await refused('<ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS"><ids:info>'), t('import.err.ids'), 'XML that does not close');
    assert.equal(await refused('<ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS"><ids:info><ids:title>Tom</ids:title></ids:info><ids:specifications/></ids:ids>'), t('import.err.ids.empty'));
    const before = ids.limits.maxBytes;
    try {
      ids.limits.maxBytes = 1024;
      assert.equal(await refused(IDS), t('import.err.ids.large', { size: Math.ceil(new Blob([IDS]).size / 1024) + ' kB', max: '1 kB' }));
    } finally { ids.limits.maxBytes = before; }
    return 'ok';
  });

  test('ids: Bearbeta shows the specifications, and Kontrollera checks a model of the workspace against the file in Analysera', async (assert) => {
    const meta = await importer.run(new File([IDS], 'krav.ids'), { format: 'ids' }, null, 'IDS-prov');
    created.push(meta.id);
    const model = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'IDS-modell');
    created.push(model.id);
    const analysis = D.require('analysis/model');
    const bridge = D.require('data/python-bridge').bridge;
    const realTool = analysis.ifcTool; const realWrite = bridge.writeFile;
    const calls = [];
    // ifctester's answer: the walls passed, the doors matched nothing (not tested), no proxy was found (a prohibited one passes).
    analysis.ifcTool = async (id, tool, params) => { calls.push({ id, tool, params }); return { columns: ['specifikation', 'krav', 'status'].map((name) => ({ name, type: 'text' })), rows: [['Ytterväggar', 'IsExternal', 'godkänd'], ['Klassade dörrar', 'Name', 'ej tillämpligt']], total: 2,
      summary: { specifications: 3, checks: 1, checks_pass: 1, checks_fail: 0, specs: [{ name: 'Ytterväggar', status: true, applicable: 1, cardinality: 'required' }, { name: 'Klassade dörrar', status: true, applicable: 0, skipped: true, cardinality: 'optional' }, { name: 'Inga proxyer på plan', status: true, applicable: 0, cardinality: 'prohibited' }] } }; };
    bridge.writeFile = async (path, bytes) => { calls.push({ path, text: new TextDecoder().decode(bytes) }); };
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id) && shell.store.get().datasets.some((d) => d.id === model.id), 5000, 'the datasets');
      shell.store.set({ selectedId: meta.id, openIdsSpec: { datasetId: meta.id, nr: 2 } });
      shell.activate('bearbeta');
      const card = await waitFor(() => root.querySelector('[data-ids-spec="2"]'), 10000, 'the view');
      assert.equal(root.querySelectorAll('[data-ids-spec]').length, 3);
      assert.equal(card.getAttribute('aria-current'), 'true', 'the specification asked for from Söka');
      assert.ok(card.textContent.includes(t('ids.cardinality.optional')) && card.textContent.includes(t('ids.facet.classification.system', { system: 'CoClass' })), card.textContent);
      // The file's lint first: the boolean TRUE and FALSE of the first specification, marked on its card.
      const lint = await waitFor(() => root.querySelector('[data-ids-view] [data-ids-lint]'), 30000, 'the lint');
      assert.equal(lint.getAttribute('data-ids-lint'), '2', lint.textContent);
      const badge = (/** @type {string} */ severity) => D.require('ui/bearbeta/ids-lint-view').card({ findings: [{ rule: 'IDS-L09', severity, nr: 1, message: 'm', path: 'p' }], tables: true, ok: true }).querySelector('dm-badge').textContent;
      assert.deepEqual([badge('warning'), badge('info')], [t('ids.lint.badge.warnings', { n: 1 }), t('ids.lint.badge.ok')], 'the badge says the warnings');
      assert.deepEqual(Array.from(lint.querySelectorAll('[data-ids-lint-rule]')).map((x) => [x.getAttribute('data-ids-lint-rule'), x.getAttribute('data-ids-lint-nr')]), [['IDS-L07', '1'], ['IDS-L07', '1']]);
      assert.ok(lint.querySelector('[data-ids-lint-suggestion]').textContent.includes(t('ids.lint.suggest', { s: 'true' })), 'with the fix');
      const marked = await waitFor(() => root.querySelector('[data-ids-spec="1"] [data-ids-lint-spec]'), 5000, 'the mark');
      assert.equal(marked.getAttribute('kind'), 'error');
      assert.ok(!root.querySelector('[data-ids-spec="2"] [data-ids-lint-spec]'), 'a specification without findings is not marked');
      /** @type {any} */ (root.querySelector('[data-ids-check]')).click();
      const run = await waitFor(() => root.querySelector('[data-kontrollera-ids-run]'), 10000, 'Kontrollera');
      const before = await waitFor(() => root.querySelector('[data-ids-lint]'), 30000, 'the lint in Kontrollera');
      assert.equal(before.getAttribute('data-ids-lint-ok'), 'false', 'Kontrollera shows the lint before the check');
      const sel = /** @type {any} */ (root.querySelector('[data-kontrollera-ids-model]'));
      assert.ok(sel.options.some((o) => o.value === model.id), 'the model is offered');
      sel.value = model.id;
      /** @type {any} */ (run).click();
      // The app's own check first, without Python; ifctester is a choice beside it.
      const engine = /** @type {any} */ (await waitFor(() => root.querySelector('[data-ifc-ids-engine]'), 15000, 'the engine'));
      assert.equal(engine.value, 'app');
      await waitFor(() => Array.from(root.querySelectorAll('.dm-help')).some((x) => x.textContent.includes(t('model.ids.note', { specs: '3', checks: '0', pass: '0', fail: '0' }))), 30000, 'the walls are not SOLIDWALL: nothing to try');
      assert.equal(calls.length, 0, 'nothing ran in Python');
      engine.value = 'ifctester'; engine.dispatchEvent(new Event('change'));
      await waitFor(() => calls.some((c) => c.tool === 'ids'), 15000, 'the check');
      assert.equal(shell.store.get().selectedId, model.id, 'the model is chosen');
      const written = calls.find((c) => c.path);
      assert.ok(written && /krav\.ids$/.test(written.path) && written.text === IDS, 'the IDS file is checked as a picked file: ' + (written && written.path));
      const call = calls.find((c) => c.tool === 'ids');
      assert.deepEqual([call.id, call.params.ids], [model.id, written.path]);
      const pick = /** @type {any} */ (await waitFor(() => root.querySelector('[data-ifc-ids-preset]'), 10000, 'the IDS choice'));
      assert.equal(pick.value, 'ds:' + meta.id, 'the IDS dataset is the choice');
      const beside = await waitFor(() => root.querySelector('[data-ifc-ids-pick]') && root.querySelector('[data-ids-lint]'), 30000, 'the lint in Analysera');
      assert.equal(beside.getAttribute('data-ids-lint'), '2', 'the IDS check in Analysera shows the lint without Python');
      const note = await waitFor(() => Array.from(root.querySelectorAll('.dm-help')).find((x) => x.textContent.includes(t('ids.untested.n', { n: '1' }))), 15000, 'the note');
      assert.ok(note.textContent.includes(t('model.ids.note', { specs: '3', checks: '1', pass: '1', fail: '0' })), 'the doors not tested, apart from the passed: ' + note.textContent);
    } finally {
      analysis.ifcTool = realTool; bridge.writeFile = realWrite;
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
    return 'ok';
  }, 120000);

  test('ids: with Norway\'s rules the IDS check has a way to Statsbygg\'s SIMBA beside the choice of a file, and the app carries no such file (P-751)', async (assert) => {
    const country = D.require('data/country'); const was = country.choice(); const model = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'SIMBA-modell'); created.push(model.id);
    const seen = async (/** @type {string} */ code) => {
      await country.set(code); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
      try {
        history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === model.id), 5000, 'the model');
        shell.store.set({ selectedId: model.id, openModelTool: { datasetId: model.id, tool: 'ids' } }); shell.activate('analysera'); const pick = await waitFor(() => root.querySelector('[data-ifc-ids-pick]'), 30000, 'the choice of a file'); const link = /** @type {any} */ (pick.parentElement.querySelector('[data-ifc-ids-elsewhere]'));
        return link && { href: link.href, rel: link.rel, target: link.target, text: link.textContent };
      } finally { root.remove(); }
    };
    try {
      const no = await seen('NO'); assert.ok(no && new URL(no.href).host === 'simba.statsbygg.no' && no.target === '_blank' && /noopener/.test(no.rel), JSON.stringify(no)); assert.equal(no.text, t('model.ids.simba'));
      assert.equal(await seen('SE'), null, 'not with Swedish rules'); assert.ok(!D.assets.names('presets/').some((/** @type {string} */ n) => /simba/i.test(n)), 'no file of it in the app'); return no.href;
    } finally { await country.set(was); }
  }, 120000);

  // ---- the lint without Python (data/ids-lint) -----------------------------------------------------------------------------------
  const lintMod = D.require('data/ids-lint');
  const spec = (name, versions, app, req = '') => `<specification name="${name}"${versions === null ? '' : ` ifcVersion="${versions}"`}><applicability minOccurs="0" maxOccurs="unbounded">${app}</applicability><requirements>${req}</requirements></specification>`;
  const doc = (specs) => `<?xml version="1.0" encoding="UTF-8"?><ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema"><info><title>Lint</title></info><specifications>${specs.join('')}</specifications></ids>`;
  const sv = (v) => `<simpleValue>${v}</simpleValue>`;
  const ent = (name, type) => `<entity><name>${sv(name)}</name>${type ? `<predefinedType>${sv(type)}</predefinedType>` : ''}</entity>`;
  const prop = (set, name, type, value) => `<property${type ? ` dataType="${type}"` : ''} cardinality="required"><propertySet>${sv(set)}</propertySet><baseName>${sv(name)}</baseName>${value || ''}</property>`;
  const attr = (name, value) => `<attribute cardinality="required"><name>${sv(name)}</name>${value || ''}</attribute>`;
  const pattern = (p) => `<value><xs:restriction base="xs:string"><xs:pattern value="${p}"/></xs:restriction></value>`;
  const CLEAN = doc([
    spec('Väggar', 'IFC4 IFC4X3_ADD2', ent('IFCWALL', 'SOLIDWALL'), prop('Pset_WallCommon', 'IsExternal', 'IFCBOOLEAN', `<value>${sv('true')}</value>`) + attr('Name', pattern('V[0-9]+')) + prop('Qto_WallBaseQuantities', 'NetSideArea', 'IFCAREAMEASURE')),
    spec('Dörrar', 'IFC2X3', ent('IFCDOOR'), attr('Name', pattern('[^a]+')) + `<partOf relation="IFCRELCONTAINEDINSPATIALSTRUCTURE">${ent('IFCBUILDINGSTOREY')}</partOf>`),
  ]);
  const BAD = doc([
    spec('Fel klass', 'IFC2X3 IFC4', ent('IFCWALLL')),
    spec('Gemener', 'IFC4', ent('IfcWall', 'solidwall')),
    spec('Egen typ', 'IFC4', ent('IFCWALL', 'MYWALL')),
    spec('Attribut', 'IFC4', ent('IFCWALL'), attr('Nmae') + attr('LongName')),
    spec('Datatyper', 'IFC4', ent('IFCWALL'), prop('Pset_WallCommon', 'FireRating', 'ifclabel') + prop('PSet_WallCommon', 'AcousticRating', 'IFCSTRING') + prop('Qto_WallBaseQuantities', 'Length', 'IFCLABEL')),
    spec('Booleskt', 'IFC4', ent('IFCWALL'), prop('Pset_WallCommon', 'IsExternal', 'IFCBOOLEAN', `<value>${sv('FALSE')}</value>`)),
    spec('Mönster', 'IFC4', ent('IFCWALL'), attr('Name', pattern('^D[0-9]+$'))),
    spec('Tillämplighet', 'IFC4', ent('IFCWALL') + prop('Pset_WallCommon', 'LoadBearing', 'IFCBOOLEAN') + attr('Description'), attr('Name')),
    spec('Version', 'IFC4X3', ent('IFCWALL')),
    spec('Ingen version', null, ent('IFCWALL')),
    spec('Väg', 'IFC2X3 IFC4X3_ADD2', ent('IFCROAD')),
  ]);

  test('ids: the lint finds nothing in a clean IDS file, with IFC2X3, IFC4 and IFC4X3_ADD2 from IFClite\'s tables', async (assert) => {
    const r = await lintMod.lint(CLEAN);
    assert.ok(r.tables, 'the schema tables were read');
    assert.deepEqual(r.findings.map((f) => f.rule + ' ' + f.message), []);
    assert.deepEqual([r.ok, r.specifications], [true, 2]);
    const tables = await lintMod.tables();
    assert.ok(tables.IFC4.entities.IFCWALL.p.includes('SOLIDWALL') && tables.IFC4.entities.IFCWALL.a.includes('GlobalId'), 'a class with its attributes and predefined types');
    assert.ok(!tables.IFC2X3.entities.IFCROAD && tables.IFC4X3.entities.IFCROAD && tables.IFC4.types.includes('IFCLABEL'), 'the classes per version, and the defined types');
    assert.equal(lintMod.nearest('IFCWALLL', Object.keys(tables.IFC4.entities)), 'IFCWALL');
    assert.equal(lintMod.nearest('WALL', Object.keys(tables.IFC4.entities)), 'IFCWALL', 'IFC before it');
    assert.equal(lintMod.nearest('QWERTYUIOP', Object.keys(tables.IFC4.entities)), null, 'nothing near');
    assert.deepEqual([lintMod.anchorsIn('^a$'), lintMod.anchorsIn('[^a]+'), lintMod.anchorsIn('a\\$')], [[0, 2], [], []], 'an anchor, a negated class, an escaped dollar');
    return 'ok';
  });

  test('ids: the lint finds each rule\'s mistake, with the specification, where, the message and the suggestion', async (assert) => {
    const r = await lintMod.lint(BAD);
    const of = (nr, rule) => r.findings.filter((f) => f.nr === nr && f.rule === rule);
    const one = (nr, rule) => { const x = of(nr, rule); assert.equal(x.length, 1, `${nr} ${rule}: ` + JSON.stringify(r.findings.filter((f) => f.nr === nr).map((f) => f.rule + ' ' + f.message))); return x[0] || /** @type {any} */ ({}); };
    assert.equal(r.ok, false);
    let f = one(1, 'IDS-L01');
    assert.deepEqual([f.severity, f.spec, f.path, f.suggestion], ['error', 'Fel klass', 'applicability/entity[1]/name', 'IFCWALL']);
    assert.equal(f.message, t('ids.lint.entity.unknown', { name: 'IFCWALLL', versions: 'IFC2X3, IFC4' }), 'once for both versions');
    f = one(2, 'IDS-L02');
    assert.deepEqual([f.severity, f.suggestion], ['warning', 'IFCWALL']);
    f = one(2, 'IDS-L03');
    assert.deepEqual([f.severity, f.suggestion, f.key], ['warning', 'SOLIDWALL', 'ids.lint.type.case']);
    f = one(3, 'IDS-L03');
    assert.deepEqual([f.severity, f.key, f.path], ['info', 'ids.lint.type.unknown', 'applicability/entity[1]/predefinedType'], 'a type of its own can only match USERDEFINED');
    const attrs = of(4, 'IDS-L04');
    assert.deepEqual(attrs.map((x) => [x.severity, x.params.name, x.suggestion, x.path]), [['error', 'Nmae', 'Name', 'requirements/attribute[1]/name'], ['error', 'LongName', null, 'requirements/attribute[2]/name']]);
    assert.equal(attrs[1].message, t('ids.lint.attribute.unknown', { name: 'LongName', classes: 'IfcWall', versions: 'IFC4' }));
    const types = of(5, 'IDS-L05').map((x) => [x.severity, x.params.type, x.key]);
    assert.deepEqual(types, [['error', 'IFCSTRING', 'ids.lint.datatype.unknown'], ['warning', 'ifclabel', 'ids.lint.datatype.case']]);
    const sets = of(5, 'IDS-L06').map((x) => [x.severity, x.key, x.suggestion]);
    assert.deepEqual(sets, [['error', 'ids.lint.set.case', 'Pset_WallCommon'], ['warning', 'ids.lint.set.quantity', null]]);
    f = one(6, 'IDS-L07');
    assert.deepEqual([f.severity, f.params.value, f.suggestion, f.path], ['error', 'FALSE', 'false', 'requirements/property[1]/value']);
    f = one(7, 'IDS-L08');
    assert.deepEqual([f.severity, f.suggestion, f.path], ['warning', 'D[0-9]+', 'requirements/attribute/value']);
    const app = of(8, 'IDS-L09');
    assert.deepEqual(app.map((x) => [x.severity, x.key, x.params.name]), [['warning', 'ids.lint.applicability.property', 'Pset_WallCommon.LoadBearing'], ['warning', 'ids.lint.applicability.attribute', 'Description']]);
    f = one(9, 'IDS-L10');
    assert.deepEqual([f.severity, f.suggestion], ['error', 'IFC4X3_ADD2']);
    f = one(10, 'IDS-L10');
    assert.deepEqual([f.severity, f.key], ['warning', 'ids.lint.version.none']);
    f = one(11, 'IDS-L01');
    assert.equal(f.params.versions, 'IFC2X3', 'IfcRoad is in IFC 4.3 only');
    assert.deepEqual(Array.from(new Set(r.findings.map((x) => x.rule))).sort(), lintMod.RULES, 'every rule found its mistake');
    assert.ok(r.findings.every((x) => x.message && !x.message.startsWith('ids.lint')), 'every message is a text');
    const notIds = lintMod.check('<krav/>', null);
    assert.deepEqual([notIds.ok, notIds.findings[0].rule], [false, 'IDS-L00']);
    const noTables = lintMod.check(BAD, null);
    assert.ok(!noTables.tables && noTables.findings.some((x) => x.rule === 'IDS-L07') && !noTables.findings.some((x) => x.rule === 'IDS-L01'), 'without the tables the rules that need them are left out');
    return 'ok';
  }, 60000);

  // ---- the standard's sets (P-1096) ---------------------------------------------------------------------------------------------
  const SETS = {
    IFC4: { Pset_WallCommon: { IsExternal: ['IFCBOOLEAN'], FireRating: ['IFCLABEL'], Curve: [] }, Qto_WallBaseQuantities: { NetSideArea: ['IFCAREAMEASURE'], Length: ['IFCLENGTHMEASURE'] } },
    IFC2X3: { Pset_WallCommon: { IsExternal: ['IFCBOOLEAN'] }, Qto_WallBaseQuantities: { Length: ['IFCLENGTHMEASURE'] } },
  };
  const STANDARD = doc([
    spec('Rätt', 'IFC4', ent('IFCWALL'), prop('Pset_WallCommon', 'IsExternal', 'IFCBOOLEAN') + prop('Pset_WallCommon', 'Curve', 'IFCREAL') + prop('Qto_WallBaseQuantities', 'NetSideArea', 'IFCAREAMEASURE') + prop('Egen_Uppsättning', 'Vad som helst', 'IFCTEXT')),
    spec('Uppsättningen', 'IFC4', ent('IFCWALL'), prop('Pset_WallComon', 'IsExternal', 'IFCBOOLEAN')),
    spec('Egenskapen', 'IFC2X3 IFC4', ent('IFCWALL'), prop('Pset_WallCommon', 'FireRatings', 'IFCLABEL') + prop('Pset_WallCommon', 'FireRating', 'IFCLABEL')),
    spec('Datatypen', 'IFC4', ent('IFCWALL'), prop('Pset_WallCommon', 'IsExternal', 'IFCLABEL') + prop('PSet_WallCommon', 'FireRating', 'IFCTEXT')),
    spec('Mängden', 'IFC2X3', ent('IFCWALL'), prop('Qto_WallBaseQuantities', 'NetSideArea', 'IFCAREAMEASURE')),
  ]);

  test('ids: Pset_ and Qto_ are tried against the standard\'s sets when they are read: the set, the property and the data type, per version', async (assert) => {
    const schemas = await lintMod.tables();
    const before = lintMod.check(STANDARD, schemas);
    assert.deepEqual([before.standard.versions, before.standard.tried], [['IFC4', 'IFC2X3'], false], 'the versions whose templates are needed');
    assert.ok(!before.findings.some((f) => lintMod.STANDARD_RULES.includes(f.rule)), 'nothing is said before they are read');
    const r = lintMod.check(STANDARD, schemas, SETS);
    assert.equal(r.standard.tried, true);
    const found = r.findings.filter((f) => lintMod.STANDARD_RULES.includes(f.rule)).map((f) => [f.nr, f.rule, f.severity, f.path, f.params.versions, f.suggestion]);
    assert.deepEqual(found, [
      [2, 'IDS-L11', 'error', 'requirements/property[1]/propertySet', 'IFC4', 'Pset_WallCommon'],
      [3, 'IDS-L12', 'error', 'requirements/property[1]/baseName', 'IFC2X3, IFC4', null],
      [3, 'IDS-L12', 'error', 'requirements/property[2]/baseName', 'IFC2X3', null],
      [4, 'IDS-L13', 'error', 'requirements/property[1]/@dataType', 'IFC4', 'IFCBOOLEAN'],
      [4, 'IDS-L13', 'error', 'requirements/property[2]/@dataType', 'IFC4', 'IFCLABEL'],
      [5, 'IDS-L12', 'warning', 'requirements/property[1]/baseName', 'IFC2X3', null],
    ]);
    assert.ok(r.findings.every((f) => f.message && !f.message.startsWith('ids.lint')), 'every message is a text');
    assert.deepEqual(lintMod.check(doc([spec('Egen', 'IFC4', ent('IFCWALL'), prop('Egen', 'A', 'IFCLABEL'))]), schemas).standard.versions, [], 'a file without the standard\'s sets needs none');
    return 'ok';
  }, 60000);

  test('ids: a pattern is tried against the standard\'s names, and a value against its list of values (P-1135)', async (assert) => {
    const facet = (set, name, type, value) => `<property dataType="${type}" cardinality="required"><propertySet>${set}</propertySet><baseName>${name}</baseName>${value || ''}</property>`;
    const re = (p) => `<xs:restriction base="xs:string"><xs:pattern value="${p}"/></xs:restriction>`;
    const any = (...vs) => `<value><xs:restriction base="xs:string">${vs.map((v) => `<xs:enumeration value="${v}"/>`).join('')}</xs:restriction></value>`;
    const status = { types: ['IFCLABEL'], values: ['NEW', 'EXISTING', 'DEMOLISH'] };
    const sets = { IFC4: { Pset_WallCommon: { Status: status, IsExternal: ['IFCBOOLEAN'], FireRating: ['IFCLABEL'] }, Pset_DoorCommon: { Status: status, FireRating: ['IFCLABEL'] }, Pset_Free: { Status: ['IFCLABEL'] } } };
    const file = doc([
      spec('Rätt', 'IFC4', ent('IFCWALL'), facet(re('Pset_.*Common'), sv('FireRating'), 'IFCLABEL') + facet(re('(Pset_(Wall|Door)Common|Pset_Free)'), sv('Status'), 'IFCLABEL', any('OLD')) + facet(sv('Pset_WallCommon'), re('Fire.*'), 'IFCLABEL') + facet(sv('Pset_WallCommon'), sv('Status'), 'IFCLABEL', any('NEW', 'EXISTING'))),
      spec('Inte standardens', 'IFC4', ent('IFCWALL'), facet(re('Pset_X.*|Egen_.*'), sv('A'), 'IFCLABEL') + facet(re('.*Comon'), sv('A'), 'IFCLABEL') + facet(re('Pset_\\p{Lu}+'), sv('A'), 'IFCLABEL')),
      spec('Uppsättningen', 'IFC4', ent('IFCWALL'), facet(re('Pset_wall.*'), sv('FireRating'), 'IFCLABEL')),
      spec('Egenskapen', 'IFC4', ent('IFCWALL'), facet(re('Pset_.*Common'), sv('FireRatings'), 'IFCLABEL') + facet(sv('Pset_WallCommon'), re('Acoustic.*'), 'IFCLABEL')),
      spec('Datatypen', 'IFC4', ent('IFCWALL'), facet(re('Pset_.*Common'), sv('FireRating'), 'IFCTEXT')),
      spec('Värdet', 'IFC4', ent('IFCWALL'), facet(sv('Pset_WallCommon'), sv('Status'), 'IFCLABEL', any('NEW', 'New', 'RIVS')) + facet(re('Pset_.*Common'), sv('Status'), 'IFCLABEL', `<value>${re('E.*')}</value>`) + facet(re('Pset_.*Common'), sv('Status'), 'IFCLABEL', `<value>${re('R.*')}</value>`)),
    ]);
    const r = lintMod.check(file, null, sets);
    const found = r.findings.map((f) => [f.nr, f.rule, f.severity, f.path, f.suggestion]);
    assert.deepEqual(found, [
      [3, 'IDS-L11', 'error', 'requirements/property[1]/propertySet', 'Pset_WallCommon'],
      [4, 'IDS-L12', 'error', 'requirements/property[1]/baseName', 'FireRating'],
      [4, 'IDS-L12', 'error', 'requirements/property[2]/baseName', null],
      [5, 'IDS-L13', 'error', 'requirements/property[1]/@dataType', 'IFCLABEL'],
      [6, 'IDS-L14', 'warning', 'requirements/property[1]/value', 'NEW'],
      [6, 'IDS-L14', 'warning', 'requirements/property[1]/value', null],
      [6, 'IDS-L14', 'warning', 'requirements/property[3]/value', null],
    ]);
    assert.ok(r.findings.every((f) => f.message && !f.message.startsWith('ids.lint')), 'every message is a text');
    assert.ok(r.findings[4].message.includes('NEW, EXISTING, DEMOLISH'), r.findings[4].message);
    return 'ok';
  }, 60000);

  test('ids: the card tries the standard\'s sets on the person\'s press only, and the next file is tried by itself', async (assert) => {
    const view = D.require('ui/bearbeta/ids-lint-view');
    const bridge = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge);
    const real = bridge.runIfcTemplateTable; const calls = []; let fail = true;
    bridge.runIfcTemplateTable = async (v) => { calls.push(v); if (fail) throw new Error('avbruten'); return SETS[v]; };
    lintMod.forget();
    const host = document.createElement('div'); document.body.appendChild(host);
    try {
      const seen = [];
      host.appendChild(view.mount(STANDARD, { onDone: (r) => seen.push(r.standard.tried) }));
      const go = /** @type {any} */ (await waitFor(() => host.querySelector('[data-ids-lint-standard-run]'), 30000, 'the button'));
      assert.equal(calls.length, 0, 'nothing is read by itself');
      go.click();
      await waitFor(() => host.textContent.includes('avbruten'), 10000, 'the failure said');
      fail = false; go.click();
      await waitFor(() => host.querySelector('[data-ids-lint-standard="tried"]'), 10000, 'tried');
      assert.equal(host.querySelectorAll('[data-ids-lint-rule="IDS-L11"], [data-ids-lint-rule="IDS-L12"], [data-ids-lint-rule="IDS-L13"]').length, 6, host.textContent);
      assert.deepEqual([calls, seen], [['IFC4', 'IFC4', 'IFC2X3'], [false, true]], 'once per version, and the view is told again');
      host.replaceChildren(view.mount(STANDARD));
      await waitFor(() => host.querySelector('[data-ids-lint-standard="tried"]'), 10000, 'the next file');
      assert.equal(calls.length, 3, 'without reading them again');
    } finally { bridge.runIfcTemplateTable = real; lintMod.forget(); host.remove(); }
    return 'ok';
  }, 60000);

  test('ids: IfcOpenShell\'s templates give the standard\'s sets for IFC2X3, IFC4 and IFC 4.3, and a wrong name is found (Pyodide)', async (assert) => {
    const wanted = new URLSearchParams(location.search).get('python') === '1';
    if (!wanted && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const bridge = await D.ensure(['engines'], () => D.require('data/python-bridge').bridge);
    await bridge.start();
    lintMod.forget();
    try {
      const file = doc([spec('Väggar', 'IFC2X3 IFC4 IFC4X3_ADD2', ent('IFCWALL'), prop('Pset_WallCommon', 'IsExternal', 'IFCBOOLEAN') + prop('Pset_WallCommon', 'FireRatings', 'IFCLABEL') + prop('Qto_WallBaseQuantities', 'NetSideArea', 'IFCAREAMEASURE') + prop('Pset_WallCommon', 'Status', 'IFCLABEL', `<value>${sv('Ny')}</value>`))]);
      const sets = await lintMod.standards(file);
      assert.deepEqual(Object.keys(sets).sort(), ['IFC2X3', 'IFC4', 'IFC4X3_ADD2']);
      for (const v of Object.keys(sets)) assert.ok(Object.keys(sets[v]).length > 300 && sets[v].Pset_WallCommon.IsExternal[0] === 'IFCBOOLEAN', v + ': ' + Object.keys(sets[v]).length);
      const r = await lintMod.lint(file);
      assert.deepEqual(r.findings.map((f) => [f.rule, f.params.versions, f.suggestion]), [['IDS-L12', 'IFC2X3, IFC4, IFC4X3_ADD2', 'FireRating'],
        ['IDS-L12', 'IFC2X3', null], ['IDS-L14', 'IFC4, IFC4X3_ADD2', 'NEW']]);
      return Object.keys(sets).map((v) => v + ' ' + Object.keys(sets[v]).length).join(', ');
    } finally { lintMod.forget(); }
  }, 600000);

  test('ids: a specification whose applicability matched nothing is not tested, never passed', async (assert) => {
    const validation = D.require('data/ifc-validation');
    const cols = ['specifikation', 'krav', 'status'].map((name) => ({ name }));
    const out = { columns: cols, rows: [['A', 'x', 'godkänd'], ['B', 'x', 'underkänd'], ['C', 'x', 'ej tillämpligt'], ['E', 'x', 'ej tillämpligt']],
      summary: { specs: [{ name: 'A', status: true, applicable: 1 }, { name: 'B', status: false, applicable: 1 }, { name: 'C', status: true, applicable: 0, skipped: true, cardinality: 'optional' },
        { name: 'D', status: false, applicable: 0, skipped: true, version: false, cardinality: 'optional' }, { name: 'E', status: true, applicable: 0, cardinality: 'prohibited' }, { name: 'F', status: false, applicable: 0, cardinality: 'required' }] } };
    assert.deepEqual(validation.verdicts(out).map((v) => [v.name, v.verdict]), [['A', 'pass'], ['B', 'fail'], ['C', 'untested'], ['D', 'untested'], ['E', 'pass'], ['F', 'fail']],
      'optional and nothing matched, or another IFC version: not tested; prohibited and none found: passed; required and none found: failed');
    assert.equal(validation.localResult('ids', out).untested, 2); assert.equal(validation.localResult('ids', out).why, undefined, 'some of them were tried');
    // None of them tried is no finding, and the reason is told (J142).
    const { outcome } = D.require('docgen/model-quality'); const t = D.require('ui/i18n').t; const only = (spec) => validation.localResult('ids', { columns: cols, rows: [], summary: { specifications: 1, checks: 0, checks_pass: 0, checks_fail: 0, specs: [Object.assign({ name: 'X', applicable: 0 }, spec)] } }, { file: 'Krav' });
    for (const [spec, why] of /** @type {Array<[any, string]>} */ ([[{ status: false, version: false }, 'version'], [{ status: null, skipped: true, python: true, version: true }, 'python'], [{ status: true, skipped: true, version: true, cardinality: 'optional' }, 'none']])) {
      const r = only(spec); assert.equal(r.why, why); assert.deepEqual(outcome('ids', r), { state: why === 'none' ? 'empty' : 'untried', text: t('modelquality.untried.' + why, { file: 'Krav' }) });
    }
    assert.deepEqual(validation.verdicts({ columns: cols, rows: [['A', 'x', 'ej tillämpligt'], ['B', 'x', 'godkänd']] }).map((v) => v.verdict), ['untested', 'pass'], 'without ifctester\'s account the rows decide');
    assert.equal(validation.verdictOf({ status: true }, 0, 0), 'pass', 'an older account without applicable keeps its status');
    assert.equal(D.require('ai/ids-writer').summarise(out).not_tested.join(), 'C,D', 'the AI is told which were not tested');
    return 'ok';
  });

  // ---- the check without Python (data/ids-check, P-352) ----------------------------------------------------------------------
  const check = D.require('data/ids-check');
  const fixture = D.require('tests/ids-fixture');
  const bytesOf = (s) => new TextEncoder().encode(s);
  const MARK = { 'godkänd': 'P', 'underkänd': 'F' };
  /** A check's table as the fixture writes it: per specification its status, how many it applied to and each requirement's outcomes. */
  const digest = (out) => out.summary.specs.map((s) => {
    /** @type {Record<string, string[]>} */ const by = {};
    for (const r of out.rows) if (r[0] === s.name && r[1] !== null) (by[r[1]] = by[r[1]] || []).push((r[3] || '') + (MARK[r[2]] || '-'));
    return [s.name, !!s.status, s.applicable, Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.sort().map((x) => x.slice(-1)).join('')]))];
  });

  test('ids: the check without Python gives ifctester\'s verdict on every facet, unit, value and pattern', async (assert) => {
    const out = await check.run(bytesOf(fixture.IFC), fixture.IDS);
    const got = digest(out);
    for (let i = 0; i < fixture.EXPECTED.length; i++) assert.deepEqual(got[i], fixture.EXPECTED[i]);
    assert.equal(got.length, fixture.EXPECTED.length);
    const s = out.summary;
    assert.deepEqual([s.specifications, s.python, s.checks - s.checks_pass, s.status], [fixture.EXPECTED.length, 0, s.checks_fail, false]);
    const why = (spec, name) => out.rows.filter((r) => r[0] === spec && r[1].startsWith(name) && r[2] === 'underkänd').map((r) => r[6]);
    assert.deepEqual(why('Units', 'Qto_WallBaseQuantities.Length: 4').sort(), [t('ids.check.why.datatype', { v: 'IfcLengthMeasure', want: 'IFCAREAMEASURE' }), t('ids.check.why.datatype', { v: 'IfcLengthMeasure', want: 'IFCAREAMEASURE' }), t('ids.check.why.set.none'), t('ids.check.why.set.none')].sort(), 'why, in the person\'s language');
    const validation = D.require('data/ifc-validation');
    assert.deepEqual(validation.verdicts(out).filter((v) => v.verdict === 'untested').map((v) => v.name), ['Optional absent', 'Another version'], 'what matched nothing and what is for another IFC version are not tested');
    return `${out.rows.length} rows`;
  }, 60000);

  test('ids: what needs Python is said, and a file that does not follow IDS 1.0 is refused with the place', async (assert) => {
    const named = attr('Name', pattern('\\p{IsBasicLatin}+')) + attr('GlobalId');
    const out = await check.run(bytesOf(fixture.IFC), doc([spec('Block', 'IFC4', ent('IFCWALL'), named), spec('Namn', 'IFC4', ent('IFCWALL'), attr('GlobalId'))]));
    assert.deepEqual(out.rows.map((r) => [r[0], r[2]]), [['Block', check.NEEDS_PYTHON]].concat(Array(3).fill(['Namn', 'godkänd'])), 'one specification needs Python, the other is tried');
    assert.deepEqual([out.summary.python, out.summary.status, out.rows[0][6]], [1, false, t('ids.check.python.pattern', { p: '\\p{IsBasicLatin}+' })]);
    assert.deepEqual(D.require('data/ifc-validation').verdicts(out).map((v) => v.verdict), ['untested', 'pass'], 'never counted as passed');
    const refused = async (text, ifc = fixture.IFC) => { try { await check.run(bytesOf(ifc), text); return ''; } catch (err) { return err.message; } };
    assert.equal(await refused(doc([spec('Fel', 'IFC4', ent('IFCWALL'), '<property><baseName>' + sv('X') + '</baseName></property>')])), t('ids.check.err.missing', { where: '1. Fel, property/propertySet' }));
    assert.equal(await refused(doc([spec('Fel', 'IFC4X3', ent('IFCWALL'))])), t('ids.check.err.unknown', { where: '1. Fel/@ifcVersion IFC4X3' }));
    assert.equal(await refused(doc([spec('Fel', 'IFC4', ent('IFCWALL'), prop('A', 'B', 'IfcLabel'))])), t('ids.check.err.case', { where: '1. Fel, property/@dataType' }));
    assert.equal(await refused('<krav/>'), t('import.err.ids'));
    assert.equal(await refused(CLEAN, fixture.IFC.replace("'IFC4'", "'IFC4X1'")), t('ids.check.err.schema', { schema: 'IFC4X1' }), 'a schema without tables');
    return 'ok';
  }, 60000);

  // The same files through ifctester in the app's Python (?python=1), so that a new version of either shows where they part.
  if (/[?&]python=1/.test(location.search)) test('ids: ifctester in Python gives the fixture\'s outcomes and the app\'s', async (assert) => {
    const bridge = D.require('data/python-bridge').bridge;
    const meta = await importer.run(new File([fixture.IFC], 'ids-prov.ifc'), { format: 'model' }, null, 'IDS-python');
    created.push(meta.id);
    await bridge.start();
    await bridge.writeFile('/data/ids/jamfor.ids', bytesOf(fixture.IDS));
    const theirs = digest(await bridge.ifcTool(meta.id, 'ids', { ids: '/data/ids/jamfor.ids' }));
    const ours = digest(await check.run(bytesOf(fixture.IFC), fixture.IDS));
    assert.deepEqual(theirs.filter((x, i) => JSON.stringify(x) !== JSON.stringify(ours[i])), []);
    return 'ok';
  }, 900000);

  test('ids: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();

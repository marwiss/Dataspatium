// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for IDS files as their own kind (io/importers/ids, ui/bearbeta/ids-view, Kontrollera; PLAN 12 c) on a small hand-written
 * IDS 1.0 file: a required specification (a class with a predefined type, a property with choices and a data type), an optional
 * one (a classification, a material that must not be there, an attribute with a pattern) and a prohibited one (part of a storey).
 * The file is kept as the dataset's original and exported as it came; an IDS saved as .xml is recognised; a file that is not IDS,
 * one without specifications and one over the limit are refused with a message. Kontrollera opens IDS-kontroll in Analysera on a
 * model of the workspace with the file as a picked one (the check in Python is stubbed).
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
    analysis.ifcTool = async (id, tool, params) => { calls.push({ id, tool, params }); return { columns: [{ name: 'specifikation', type: 'text' }], rows: [], total: 0, summary: { specifications: 3, checks: 0, checks_pass: 0, checks_fail: 0 } }; };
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
      /** @type {any} */ (root.querySelector('[data-ids-check]')).click();
      const run = await waitFor(() => root.querySelector('[data-kontrollera-ids-run]'), 10000, 'Kontrollera');
      const sel = /** @type {any} */ (root.querySelector('[data-kontrollera-ids-model]'));
      assert.ok(sel.options.some((o) => o.value === model.id), 'the model is offered');
      sel.value = model.id;
      /** @type {any} */ (run).click();
      await waitFor(() => calls.some((c) => c.tool === 'ids'), 15000, 'the check');
      assert.equal(shell.store.get().selectedId, model.id, 'the model is chosen');
      const written = calls.find((c) => c.path);
      assert.ok(written && /krav\.ids$/.test(written.path) && written.text === IDS, 'the IDS file is checked as a picked file: ' + (written && written.path));
      const call = calls.find((c) => c.tool === 'ids');
      assert.deepEqual([call.id, call.params.ids], [model.id, written.path]);
      const pick = /** @type {any} */ (await waitFor(() => root.querySelector('[data-ifc-ids-preset]'), 10000, 'the IDS choice'));
      assert.equal(pick.value, 'ds:' + meta.id, 'the IDS dataset is the choice');
    } finally {
      analysis.ifcTool = realTool; bridge.writeFile = realWrite;
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
    return 'ok';
  }, 120000);

  test('ids: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the check of a model's file against its EXPRESS schema with IFClite's validation, in a worker and without Python
 * (data/ifc-step `validate`, analysis/model `schemaCheck`): the schema itself (a GlobalId that is no GlobalId, a missing mandatory
 * attribute), the schema's rules (a direction of length zero), `rules: false`, a schema it does not have, and the tool in Analysera,
 * whose engine is IFClite unless IfcOpenShell is chosen, with its result kept for the card Validera modellen.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const ifcStep = D.require('data/ifc-step');
  const datasets = D.require('data/datasets');
  const fixtures = D.require('tests/fixtures/ifc');
  const made = { datasets: [] };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const bytesOf = (text) => new TextEncoder().encode(text);
  const WALL = '3vB2YO$MX4xv5uCqZZG05x';
  /**
   * The fixture with four faults: a direction of length zero, a GlobalId of the wrong form, an IfcWall without its mandatory GlobalId,
   * and a wall of its own type (USERDEFINED) without an ObjectType.
   */
  function broken() {
    const text = fixtures.ifcText();
    const lines = ["#990001=IFCDIRECTION((0.,0.,0.));", "#990002=IFCBUILDINGELEMENTPROXY('not a guid',$,'Fel',$,$,$,$,$,$);", "#990003=IFCWALL($,$,'Utan id',$,$,$,$,$,$);",
      `#990004=IFCWALL('${WALL}',$,'Egen',$,$,$,$,$,.USERDEFINED.);`];
    const at = text.lastIndexOf('ENDSEC;');
    return text.slice(0, at) + lines.join('\n') + '\n' + text.slice(at);
  }

  test('ifc validate: the fixture is tried against the schema and its rules in a worker, with the IFC4 tables', async (assert) => {
    const rep = await ifcStep.validate(bytesOf(fixtures.ifcText()));
    assert.equal(rep.schema, 'IFC4_ADD2_TC1');
    assert.deepEqual(rep.identifiers, ['IFC4']);
    assert.ok(rep.instances > 40, String(rep.instances));
    // Its one fault is real: the owner history says ADDED without a LastModifiedDate, which the rule CorrectChangeAction forbids.
    const errors = rep.findings.filter((f) => f.category !== 'evaluation_error');
    assert.deepEqual(errors.map((f) => [f.category, f.rule, f.entity]), [['entity_rule', 'IfcOwnerHistory.CorrectChangeAction', 'IfcOwnerHistory']], JSON.stringify(errors.slice(0, 3)));
    return `${rep.instances} instances, ${rep.total} findings`;
  }, 30000);

  test('ifc validate: a GlobalId of the wrong form, a missing mandatory attribute and a broken WHERE rule are found, with the instance', async (assert) => {
    const rep = await ifcStep.validate(bytesOf(broken()));
    const find = (rule, id) => rep.findings.find((f) => f.rule === rule && f.id === id);
    const zero = find('IfcDirection.MagnitudeGreaterZero', 990001);
    assert.ok(zero && zero.category === 'entity_rule' && zero.entity === 'IfcDirection', JSON.stringify(rep.findings));
    const guid = rep.findings.find((f) => f.id === 990002 && f.category === 'schema');
    assert.ok(guid, 'the GlobalId of the wrong form');
    const missing = rep.findings.find((f) => f.id === 990003 && f.rule === 'not-optional');
    assert.ok(missing && /GlobalId/.test(String(missing.attribute)), JSON.stringify(missing));
    assert.equal(missing.guid, null, 'no GlobalId to give');
    const own = find('IfcWall.CorrectPredefinedType', 990004);
    assert.ok(own && own.guid === WALL, JSON.stringify(own));
    assert.equal(rep.valid, false);
    // Without the rules only the schema itself is tried.
    const plain = await ifcStep.validate(bytesOf(broken()), { rules: false });
    assert.ok(plain.findings.every((f) => f.category === 'schema' || f.category === 'header' || f.category === 'evaluation_error'), JSON.stringify(plain.findings.map((f) => f.category)));
    assert.ok(!plain.findings.some((f) => f.rule === 'IfcDirection.MagnitudeGreaterZero'));
    return `${rep.total} findings, ${plain.total} without the rules`;
  }, 30000);

  test('ifc validate: a schema IFClite does not have, and a file that is not IFC, are told apart', async (assert) => {
    const other = await ifcStep.validate(bytesOf(fixtures.ifcText().replace("FILE_SCHEMA(('IFC4'))", "FILE_SCHEMA(('IFC2X2_FINAL'))")));
    assert.equal(other.schema, 'unsupported');
    assert.deepEqual(other.identifiers, ['IFC2X2_FINAL']);
    let refused = null;
    try { await ifcStep.validate(bytesOf('not a model')); } catch (err) { refused = err; }
    assert.ok(refused && refused.message === t('model.err.notifc'), String(refused));
  }, 30000);

  test('ifc validate: the tool in Analysera checks with IFClite without Python, gives each finding its GlobalId and keeps the result', async (assert) => {
    const imports = D.require('io/import');
    const modelDs = await imports.run(new File([broken()], 'fel.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Felhus');
    made.datasets.push(modelDs.id);
    const analysis = D.require('analysis/model');
    assert.deepEqual(analysis.VALIDATORS, ['ifclite', 'ifcopenshell']);
    const out = await analysis.schemaCheck(modelDs.id, { rules: true });
    assert.deepEqual(out.columns.map((c) => c.name), ['niva', 'kategori', 'regel', 'typ', 'id', 'guid', 'attribut', 'meddelande']);
    const row = out.rows.find((r) => r[4] === 990001);
    assert.ok(row && row[0] === 'error' && row[3] === 'IfcDirection' && row[6] === 'IfcDirection.MagnitudeGreaterZero', JSON.stringify(row));
    assert.ok(out.rows.some((r) => r[4] === 990002), 'the proxy');
    assert.equal(out.summary.schema, 'IFC4_ADD2_TC1');
    const wall = out.rows.find((r) => r[4] === 990004);
    assert.ok(wall && wall[5] === WALL && wall[2] === 'IfcWall.CorrectPredefinedType', JSON.stringify(wall));
    // ?python=1 may have started Python earlier in the suite; this tool must not start it.
    const pythonOn = () => D.has('data/python-bridge') && !!D.require('data/python-bridge').bridge.ready;
    const pythonBefore = pythonOn();
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === modelDs.id), 3000, 'dataset');
      shell.store.set({ selectedId: modelDs.id, openModelTool: { datasetId: modelDs.id, tool: 'validate' } });
      shell.activate('analysera');
      const chooser = await waitFor(() => root.querySelector('[data-ifc-validator]'), 8000, 'the engine choice');
      assert.ok(chooser, 'IFClite or IfcOpenShell');
      await waitFor(() => root.textContent.includes(t('model.validate.note.schema', { schema: 'IFC4_ADD2_TC1' })), 30000, 'the result')
        .catch(() => { throw new Error('no result: ' + root.textContent.slice(0, 600)); });
      const kept = await waitFor(async () => (await D.require('data/ifc-validation').results(modelDs.id)).schema, 5000, 'the kept result');
      assert.ok(kept.findings >= 3 && kept.express === true, JSON.stringify(kept));
      assert.equal(pythonOn(), pythonBefore, 'Python did not start');
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
    return `${out.total} findings`;
  }, 90000);

  test('ifc validate: cleanup', async () => {
    for (const id of made.datasets) { try { await datasets.remove(id, { quiet: true }); } catch (_e) { /* removed earlier */ } }
  });
})();

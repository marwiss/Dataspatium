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
      // With a place, so that it is one of the model's building elements.
      `#990004=IFCWALL('${WALL}',$,'Egen',$,$,${/** @type {RegExpExecArray} */ (/(#\d+)\s*=\s*IFCLOCALPLACEMENT\(/.exec(text))[1]},$,$,.USERDEFINED.);`];
    const at = text.lastIndexOf('ENDSEC;');
    return text.slice(0, at) + lines.join('\n') + '\n' + text.slice(at);
  }

  test('ifc validate: the fixture is tried against the schema and its rules in a worker, with the IFC4 tables', async (assert) => {
    const rep = await ifcStep.validate(bytesOf(fixtures.ifcText()));
    assert.equal(rep.schema, 'IFC4_ADD2_TC1');
    assert.deepEqual(rep.identifiers, ['IFC4']);
    assert.ok(rep.instances > 40, String(rep.instances));
    const real = (/** @type {any} */ r) => r.findings.filter((/** @type {any} */ f) => f.category !== 'evaluation_error');
    assert.deepEqual(real(rep), [], 'the house has no fault');
    // An owner history that says ADDED without a LastModifiedDate, which IFC2X3 allows, breaks the rule CorrectChangeAction (P-2520).
    const errors = real(await ifcStep.validate(bytesOf(fixtures.ifcText().replace('.ADDED.,1320688800,', '.ADDED.,$,'))));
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
    assert.ok(/GlobalId/.test(missing.message) && /IfcWall/.test(missing.message), 'the message names the attribute and the class (IFClite 0.2.0): ' + missing.message);
    assert.ok(rep.findings.some((f) => f.id === 990002 && f.rule === 'guid-format' && /10 characters/.test(f.message)), 'and how many characters the GlobalId has');
    const own = find('IfcWall.CorrectPredefinedType', 990004);
    assert.ok(own && own.guid === WALL, JSON.stringify(own));
    assert.equal(rep.valid, false);
    // Without the rules only the schema itself is tried.
    const plain = await ifcStep.validate(bytesOf(broken()), { rules: false });
    assert.ok(plain.findings.every((f) => f.category === 'schema' || f.category === 'header' || f.category === 'evaluation_error'), JSON.stringify(plain.findings.map((f) => f.category)));
    assert.ok(!plain.findings.some((f) => f.rule === 'IfcDirection.MagnitudeGreaterZero'));
    return `${rep.total} findings, ${plain.total} without the rules`;
  }, 30000);

  test('ifc validate: a storey with very many elements is checked, and one named twice is found (P-1877)', async (assert) => {
    const A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
    const guid = (n) => { let s = ''; for (let i = 0; i < 22; i++) { s = A[n % 64] + s; n = Math.floor(n / 64); } return s; };
    const file = (n) => {
      const rows = []; const refs = [];
      for (let i = 1; i <= n; i++) { rows.push(`#${i}=IFCBUILDINGELEMENTPROXY('${guid(i)}',$,'p',$,$,$,$,$,$);`); refs.push('#' + i); }
      rows.push(`#${n + 1}=IFCBUILDINGSTOREY('${guid(n + 1)}',$,'V',$,$,$,$,$,.ELEMENT.,0.);`, `#${n + 2}=IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid(n + 2)}',$,$,$,(${refs.join(',')},#1),#${n + 1});`);
      return bytesOf("ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('x','2026-12-23T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n" + rows.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;\n');
    };
    const rep = await ifcStep.validate(file(60000), { rules: false });
    // IFClite compared every pair before 0.1.4, and looks each up in a set since; the element named twice is still found.
    const twice = rep.findings.filter((f) => f.entity === 'IfcRelContainedInSpatialStructure');
    assert.ok(twice.length === 1 && /UNIQUE/.test(twice[0].message), JSON.stringify(rep.findings.slice(0, 3)));
    return 'ok';
  }, 60000);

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
      shell.activate('kontrollera');
      const chooser = await waitFor(() => root.querySelector('[data-ifc-validator]'), 8000, 'the engine choice');
      assert.ok(chooser, 'IFClite or IfcOpenShell');
      await waitFor(() => root.textContent.includes(t('model.validate.note.schema', { schema: 'IFC4_ADD2_TC1' })), 30000, 'the result')
        .catch(() => { throw new Error('no result: ' + root.textContent.slice(0, 600)); });
      const kept = await waitFor(async () => (await D.require('data/ifc-validation').results(modelDs.id)).schema, 5000, 'the kept result');
      assert.ok(kept.findings >= 3 && kept.express === true, JSON.stringify(kept));
      assert.equal(pythonOn(), pythonBefore, 'Python did not start');
      // The codes are words, and a chosen row stands whole in the inspector with the way to its element.
      const table = await waitFor(() => root.querySelector('[data-model-result="validate"] dm-table .dm-tr') && root.querySelector('[data-model-result="validate"] dm-table'), 5000, 'the table');
      assert.ok(table.querySelector('.dm-tr').textContent.includes(t('model.code.error')) && !/_rule/.test(table.textContent), table.textContent.slice(0, 300));
      const at = out.rows.findIndex((r) => r[4] === 990004);
      table.dispatchEvent(new CustomEvent('dm-row', { bubbles: true, detail: { index: at } }));
      const chosen = await waitFor(() => root.querySelector('.dm-right [data-model-row]'), 3000, 'the row in the inspector');
      assert.ok(chosen.textContent.includes(WALL) && chosen.textContent.includes(String(out.rows[at][7]).slice(0, 40)), chosen.textContent);
      // The volumes along a line that IfcOpenShell's check finds stand for themselves, in the file's unit, and count as no finding (P-1901).
      const real = analysis.ifcTool;
      // IfcOpenShell's check says how far it has come and is stopped, with a way to begin again (P-2142).
      try {
        let runs = 0; analysis.ifcTool = (_id, _tool, _params, o) => { runs++; o.onProgress({ done: 3000, total: 12000 }); return new Promise((_resolve, reject) => { o.signal.addEventListener('abort', () => reject(Object.assign(new Error('stopped'), { name: 'AbortError' }))); }); };
        const engine = /** @type {any} */ (root.querySelector('[data-ifc-validator]')); engine.value = 'ifcopenshell'; engine.dispatchEvent(new Event('change'));
        const bar = await waitFor(() => root.querySelector('[data-ifc-tool-progress][value="25"]'), 10000, 'how far'); const f = D.require('ui/i18n').formatNumber;
        assert.equal(bar.getAttribute('label'), t('model.validate.progress.n', { done: f(3000), total: f(12000) })); /** @type {any} */ (root.querySelector('[data-ifc-tool-stop] button')).click();
        await waitFor(() => root.querySelector('[data-ifc-tool-stopped]'), 5000, 'stopped'); assert.ok(!root.querySelector('[data-ifc-tool-progress]')); /** @type {any} */ (root.querySelector('[data-ifc-tool-again] button')).click();
        await waitFor(() => runs === 2 && root.querySelector('[data-ifc-tool-stop] button'), 5000, 'again').then((b) => /** @type {any} */ (b).click()); await waitFor(() => root.querySelector('[data-ifc-tool-stopped]'), 5000, 'stopped again');
        const back = /** @type {any} */ (root.querySelector('[data-ifc-validator]')); back.value = 'ifclite'; back.dispatchEvent(new Event('change')); await waitFor(() => root.querySelector('[data-model-result="validate"] dm-table .dm-tr'), 30000, 'the app\'s own again');
      } finally { analysis.ifcTool = real; }
      analysis.ifcTool = async () => ({ columns: ['niva', 'typ', 'id', 'guid', 'attribut', 'meddelande'].map((name) => ({ name, type: 'text' })), rows: [], total: 0,
        summary: { volumes: [{ typ: 'IfcCourse', id: 129, guid: WALL, mangd: 'Qto_CourseBaseQuantities.GrossVolume', anges: 151306, formen: 25.831, enhet: 'm\u00b3', omojlig: true, raknas: true }, { typ: 'IfcCourse', id: 130, guid: 'Annat0000000000000001', mangd: 'Egen.Volume', anges: 27, formen: 25.831, enhet: 'm\u00b3', omojlig: false, raknas: false }] } });
      try {
        const engine = /** @type {any} */ (root.querySelector('[data-ifc-validator]')); engine.value = 'ifcopenshell'; engine.dispatchEvent(new Event('change'));
        const apart = await waitFor(() => root.querySelector('[data-model-volumes="2"]'), 10000, 'the volumes for themselves');
        const n = D.require('ui/i18n').formatNumber; assert.ok([t('model.volumes.title'), t('model.volumes.schema'), 'm\u00b3', n(151306), n(25.831), WALL].every((x) => apart.textContent.includes(x)), apart.textContent);
        // A volume that no shape of that size has is told apart from what may be right, measured in another way, whose own method is left alone (P-1894).
        const [over, other] = ['over', 'other'].map((kind) => apart.querySelector(`[data-model-volumes-part="${kind}"]`));
        assert.ok(over.textContent.includes(t('model.volumes.over', { n: 1 })) && over.textContent.includes(WALL) && !over.textContent.includes('Annat0'), over.textContent); assert.ok(over.querySelector('[data-model-volumes-measure="over"]'), 'measured again');
        assert.ok(other.textContent.includes(t('model.volumes.other', { n: 1 })) && other.textContent.includes(t('model.volumes.kept', { n: 1 })) && !other.querySelector('.dm-warn') && !other.querySelector('[data-model-volumes-measure]'), 'no fault said, and a method of its own is left: ' + other.textContent);
        assert.ok(!apart.closest('[data-model-result]'), 'not in the table of findings'); await waitFor(async () => { const r = (await D.require('data/ifc-validation').results(modelDs.id)).schema; return r && r.findings === 0; }, 5000, 'no finding kept');
        const back = /** @type {any} */ (root.querySelector('[data-ifc-validator]')); back.value = 'ifclite'; back.dispatchEvent(new Event('change'));
        const again = await waitFor(() => !root.querySelector('[data-model-volumes]') && root.querySelector('[data-model-result="validate"] dm-table .dm-tr') && root.querySelector('[data-model-result="validate"] dm-table'), 30000, 'the table again');
        again.dispatchEvent(new CustomEvent('dm-row', { bubbles: true, detail: { index: at } }));
        await waitFor(() => root.querySelector('.dm-right [data-model-row-show]'), 3000, 'the row again');
      } finally { analysis.ifcTool = real; }
      const go = root.querySelector('.dm-right [data-model-row-show]');
      /** @type {HTMLElement} */ (go.querySelector('button') || go).click();
      await waitFor(() => shell.store.get().mode === 'bearbeta' || /bearbeta/.test(location.hash), 5000, 'Bearbeta with the element');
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

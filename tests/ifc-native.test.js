// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the card Native IFC in Kontrollera (PLAN 28 step 4, phase 5 of modelling; the study's idea 8): with the wheel stubbed,
 * the card reads the model on the button, draws every check with its examples and what has no step, and hands the steps to the
 * model's change set in Bearbeta. With the real Pyodide (`?python=1` or cached components) the wheel finds Bonsai's EPset_Status on
 * two walls, a CoClass code and a classification without its system, a material as text on a door and an EPSG code on the site in
 * the fixture model, leaves what stands in IFC's place, and its steps pass the write tools and the core's preview.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const writeTools = D.require('ai/write-tools');
  const catalog = D.require('engines/python/catalog');
  const { bridge } = D.require('data/python-bridge');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const ifcOps = D.require('data/ifc-ops');
  const fixtures = D.require('tests/fixtures/ifc');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const W11 = '0Dataspatium0000000011'; const W12 = '0Dataspatium0000000016'; const W21 = '0Dataspatium0000000026';
  const SLAB = '0Dataspatium0000000021'; const DOOR = '0Dataspatium0000000023'; const SITE = '0Dataspatium0000000002';
  /** The fixture model with what other programs write their own way: Bonsai's status on two walls, a CoClass code on the slab and a
   * classification without its system on a third wall, a material as text on the door, an EPSG code on the site, Bonsai's
   * EPset_Parametric on a wall and an unused door type named left whose OperationType says right (K8). */
  function ownWays() {
    const own = [
      "#9001=IFCPROPERTYSINGLEVALUE('Status',$,IFCLABEL('Befintlig'),$);",
      "#9002=IFCPROPERTYSET('3NativeStatusSet000001',#1004,'EPset_Status',$,(#9001));",
      "#9003=IFCRELDEFINESBYPROPERTIES('3NativeStatusRel000001',#1004,$,$,(#1060,#1081),#9002);",
      "#9004=IFCPROPERTYSINGLEVALUE('CoClass',$,IFCLABEL('UAA Floor slab'),$);",
      "#9005=IFCPROPERTYSET('3NativeClassSet0000001',#1004,'SE-Prov_Data',$,(#9004));",
      "#9006=IFCRELDEFINESBYPROPERTIES('3NativeClassRel0000001',#1004,$,$,(#1102),#9005);",
      "#9007=IFCPROPERTYSINGLEVALUE('Klassifikation',$,IFCLABEL('X1'),$);",
      "#9008=IFCPROPERTYSET('3NativeClassSet0000002',#1004,'SE-Prov_Data',$,(#9007));",
      "#9009=IFCRELDEFINESBYPROPERTIES('3NativeClassRel0000002',#1004,$,$,(#1124),#9008);",
      "#9010=IFCPROPERTYSINGLEVALUE('Material',$,IFCLABEL('Ek'),$);",
      "#9011=IFCPROPERTYSET('3NativeMaterialSet0001',#1004,'SE-Prov_Data',$,(#9010));",
      "#9012=IFCRELDEFINESBYPROPERTIES('3NativeMaterialRel0001',#1004,$,$,(#1107),#9011);",
      "#9013=IFCPROPERTYSINGLEVALUE('EPSG',$,IFCLABEL('3006'),$);",
      "#9014=IFCPROPERTYSET('3NativeGeoSet000000001',#1004,'SE-Prov_Geo',$,(#9013));",
      "#9015=IFCRELDEFINESBYPROPERTIES('3NativeGeoRel000000001',#1004,$,$,(#1020),#9014);",
      "#9016=IFCPROPERTYSINGLEVALUE('LayerSetDirection',$,IFCLABEL('AXIS2'),$);",
      "#9017=IFCPROPERTYSET('3NativeParamSet0000001',#1004,'EPset_Parametric',$,(#9016));",
      "#9018=IFCRELDEFINESBYPROPERTIES('3NativeParamRel0000001',#1004,$,$,(#1060),#9017);",
      "#9019=IFCDOORTYPE('3NativeHandType0000001',#1004,'D9L',$,$,$,$,$,$,.DOOR.,.SINGLE_SWING_RIGHT.,$,$);",
    ];
    const text = fixtures.ifcText({ walls: 2 });
    const end = text.lastIndexOf('ENDSEC;');
    return new File([text.slice(0, end) + own.join('\n') + '\n' + text.slice(end)], 'egna-satt.ifc', { type: 'application/octet-stream' });
  }
  const STEPS = [
    { tool: 'set_properties', args: { ids: [W11, W12], pset: 'Pset_WallCommon', properties: [{ name: 'Status', value: 'EXISTING' }] } },
    { tool: 'set_classification', args: { ids: [SLAB], system: 'CoClass', code: 'UAA', name: 'Floor slab', uri: null } },
    { tool: 'assign', args: { ids: [DOOR], storey: null, material: 'Ek' } },
  ];
  const REPORT = {
    schema: 'IFC4',
    status: { count: 2, rule: 'Pset_*Common.Status', unplaced: 0, examples: [{ id: 1060, ifc_class: 'IfcWall', name: 'Vägg 1.1', found: 'EPset_Status.Status = Befintlig', native: 'Pset_WallCommon.Status = EXISTING' }, { id: 1081, ifc_class: 'IfcWall', name: 'Vägg 1.2', found: 'EPset_Status.Status = Befintlig', native: 'Pset_WallCommon.Status = EXISTING' }] },
    classification: { count: 2, rule: 'IfcRelAssociatesClassification', unplaced: 1, examples: [{ id: 1102, ifc_class: 'IfcSlab', name: 'Bjälklag', found: 'SE-Prov_Data.CoClass = UAA Floor slab', system: 'CoClass' }, { id: 1124, ifc_class: 'IfcWall', name: 'Vägg 2.1', found: 'SE-Prov_Data.Klassifikation = X1' }] },
    material: { count: 1, rule: 'IfcRelAssociatesMaterial', examples: [{ id: 1107, ifc_class: 'IfcDoor', name: 'Dörr 1', found: 'SE-Prov_Data.Material = Ek' }] },
    land: { count: 0, rule: 'Pset_LandRegistration.LandID', examples: [] },
    georef: { count: 1, rule: 'IfcProjectedCRS and IfcMapConversion', examples: [{ id: 1020, ifc_class: 'IfcSite', name: 'Tomten', found: 'SE-Prov_Geo.EPSG = 3006' }] },
    own_sets: { count: 1, rule: 'IfcPropertySet', unplaced: 0, examples: [{ id: 1060, ifc_class: 'IfcWall', name: 'Vägg 1.1', found: 'EPset_Parametric × 1', native: 'IfcMaterialLayerSetUsage, IfcMaterialProfileSetUsage' }] },
    structure: { count: 0, rule: 'IfcRelAggregates, IfcRelSpaceBoundary', spaces: 3, examples: [] },
    people: { count: 1, rule: 'IfcOwnerHistory', owner_histories: 1, applications: 1, distinct_applications: 1, addresses: 0, examples: [{ id: 1003, ifc_class: 'IfcPerson', found: 'IfcPerson: FamilyName' }] },
    steps: STEPS,
  };

  test('ifc native: the card Native IFC in Kontrollera reads the model on the button, draws every check and what has no step, and hands the steps to Bearbeta', async (assert) => {
    const ds = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Nativeprov');
    created.push(ds.id);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const real = bridge.runIfcNativeReport;
    bridge.runIfcNativeReport = async () => { await wait(20); return REPORT; };
    try {
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'model in store');
      shell.store.set({ selectedId: ds.id });
      shell.activate('kontrollera');
      const card = await waitFor(() => root.querySelector('.dm-center [data-kontrollera-model] [data-card="native"]'), 8000, 'the card');
      assert.ok(card.textContent.includes(t('kontrollera.native')) && !card.querySelector('[data-native-check]') && !card.querySelector('[data-native-write]'), 'the card waits for the button');
      /** @type {HTMLElement} */ (card.querySelector('[data-native-run] button') || card.querySelector('[data-native-run]')).click();
      await waitFor(() => card.querySelector('[data-native-check="georef"]'), 5000, 'the checks');
      const counts = Array.from(card.querySelectorAll('[data-native-check]')).map((x) => [x.getAttribute('data-native-check'), x.getAttribute('data-native-count')]);
      assert.deepEqual(counts, [['status', '2'], ['classification', '2'], ['material', '1'], ['land', '0'], ['georef', '1'], ['own_sets', '1'], ['groups', '0'], ['styles', '0'], ['templates', '0'], ['leftovers', '0'], ['structure', '0'], ['hand', '0'], ['people', '1'], ['names', '0']], 'every check in order, K8\'s after');
      assert.ok(card.querySelector('[data-native-check="own_sets"]').textContent.includes('→ IfcMaterialLayerSetUsage'), 'where a program set\'s content goes');
      assert.equal(card.querySelector('[data-native-spaces]').getAttribute('data-native-spaces'), '3', 'the spaces without boundaries');
      assert.equal(card.querySelector('[data-native-owners]').getAttribute('data-native-owners'), '1', 'the owner history\'s facts');
      assert.ok(card.querySelector('[data-native-check="status"]').textContent.includes('→ Pset_WallCommon.Status = EXISTING'), 'where the status goes');
      assert.equal(card.querySelector('[data-native-unplaced]').getAttribute('data-native-unplaced'), '1', 'the classification without its system');
      assert.ok(card.querySelector('[data-native-check="georef"]').textContent.includes(t('kontrollera.native.georef.help')), 'georeferencing points to Placera på kartan');
      const write = card.querySelector('[data-native-write]');
      assert.equal(write.getAttribute('data-native-write'), '3', 'three steps');
      // The hand-over as Python's dm_changeset makes it; Bearbeta itself is not opened here (the climate panel's tests try it).
      const handed = []; const opened = [];
      const set = shell.store.set; const activate = shell.activate;
      shell.store.set = (patch) => { if (patch && patch.openModelAi) handed.push(patch.openModelAi); else set.call(shell.store, patch); };
      shell.activate = (mode) => { opened.push(mode); };
      try { /** @type {HTMLElement} */ (write.querySelector('button') || write).click(); } finally { shell.store.set = set; shell.activate = activate; }
      assert.deepEqual(handed, [{ datasetId: ds.id, mode: 'change', steps: STEPS }], 'the steps to the model\'s change set');
      assert.deepEqual(opened, ['bearbeta'], 'and Bearbeta opens');
      return 'ok';
    } finally { bridge.runIfcNativeReport = real; history.replaceState(null, '', location.pathname + location.search); root.remove(); }
  }, 60000);

  test('ifc native: Python finds the fixture\'s own ways, leaves what stands in IFC\'s place, and its steps pass the write tools and the preview', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them, about 13 MB more for IfcOpenShell)';
    const meta = await importer.run(ownWays(), { format: 'model' }, null, 'Nativeprov Python');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const r = await ifcOps.nativeReportOf(meta.id);
    const ids = (key) => (r[key].examples || []).map((x) => x.guid).sort();
    assert.deepEqual([r.status.count, r.classification.count, r.material.count, r.land.count, r.georef.count], [2, 2, 1, 0, 1], JSON.stringify(r));
    assert.deepEqual(ids('status'), [W11, W12].sort(), 'Bonsai\'s status on the two walls, not on the walls of Pset_WallCommon alone');
    assert.deepEqual(ids('classification'), [SLAB, W21].sort(), 'the CoClass code and the classification without a system; the door\'s own class is IFC\'s already');
    assert.equal(r.classification.unplaced, 1, 'no system, no step');
    assert.deepEqual(ids('material'), [DOOR], 'the door, which has no material; the slab\'s is IFC\'s already');
    assert.deepEqual(ids('georef'), [SITE]);
    assert.deepEqual((r.own_sets.examples || []).map((x) => x.found.split(' ')[0]).sort(), ['EPset_Parametric', 'EPset_Status'], 'Bonsai\'s sets, each once');
    assert.deepEqual(r.hand.examples.map((x) => [x.found, x.native]), [['D9L.OperationType = SINGLE_SWING_RIGHT', 'SINGLE_SWING_LEFT']], 'the door type named left but swinging right, without a step as it has no doors');
    assert.ok(r.leftovers.examples.some((x) => x.guid === '3NativeHandType0000001'), 'the unused door type is a leftover');
    assert.ok(r.people.count >= 1 && r.people.owner_histories >= 1, 'the fixture\'s person in the owner history');
    assert.deepEqual(r.steps, [...STEPS, { tool: 'purge_unused', args: { confirm: true } }], 'the steps, the purge last');
    const cs = writeTools.create(meta.id);
    for (const step of r.steps) { const out = writeTools.call(cs, step.tool, step.args); assert.ok(out.ok, step.tool + ': ' + JSON.stringify(out)); }
    const preview = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal(preview.report.errors, 0, 'no errors: ' + JSON.stringify(preview.report.findings));
    const text = new TextDecoder().decode(preview.bytes);
    assert.ok(text.includes('IFCCLASSIFICATIONREFERENCE(') && text.includes("'UAA'") && text.includes("IFCMATERIAL('Ek'") && text.includes('EXISTING'), 'written IFC\'s way');
    return 'ok';
  }, 900000);

  test('ifc native: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();

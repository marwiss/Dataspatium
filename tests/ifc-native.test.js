// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the card Native IFC in Kontrollera (PLAN 28 step 4, phase 5 of modelling; the study's idea 8): with the wheel stubbed,
 * the card reads the model on the button, draws every check with its examples and what has no step, and hands the steps to the
 * model's change set in Bearbeta. With the real Pyodide (`?python=1` or cached components) the wheel finds Bonsai's EPset_Status on
 * two walls, a CoClass code and a classification without its system, a material as text on a door and an EPSG code on the site in
 * the fixture model, leaves what stands in IFC's place, and its steps pass the write tools and the core's preview. Since
 * ifc-model-ops 1.36.0 the steps also take EPset_Status off the walls whose status they write, Bonsai's EPset_MapConversion where
 * the model's IfcMapConversion says the same (but not an EPset_ProjectedCRS that says more), give a material named with its
 * specification its first line as a name unique among the materials, take a part out of a container of its own, purge and merge
 * the repeated application; anonymising the people is a button of its own.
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
  const PROJECT = '0Dataspatium0000000001';
  /** The fixture model with what other programs write their own way: Bonsai's status on two walls, a CoClass code on the slab and a
   * classification without its system on a third wall, a material as text on the door, an EPSG code on the site, Bonsai's
   * EPset_Parametric on a wall and an unused door type named left whose OperationType says right (K8); a second application alike
   * the first, a material named with its specification on a line of its own, and a member of an assembly that its storey contains
   * as well as the assembly (K8, ifc-model-ops 1.36.0). With map, an IfcMapConversion and Bonsai's backported sets on the project:
   * EPset_MapConversion as the conversion says, EPset_ProjectedCRS with a vertical datum IFC lacks. */
  function ownWays(map = false) {
    const text = fixtures.ifcText({ walls: 2 });
    const storey = (text.match(/#(\d+)=IFCBUILDINGSTOREY\('[^']*',#\d+,'Plan 1'/) || [])[1];
    const project = (text.match(/#(\d+)=IFCPROJECT\(/) || [])[1];
    const context = (text.match(/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/) || [])[1];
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
      "#9020=IFCAPPLICATION(#1001,'1.0','Testprogram','TP');",
      "#9021=IFCOWNERHISTORY(#1002,#9020,$,.ADDED.,$,$,$,1320688800);",
      "#9022=IFCMATERIAL('Betong\\X2\\000A\\X0\\C30/37 XC4',$,$);",
      "#9023=IFCELEMENTASSEMBLY('3NativeAssembly0000001',#9021,'Stomme',$,$,$,$,$,.NOTDEFINED.,.NOTDEFINED.);",
      "#9024=IFCMEMBER('3NativeMember000000001',#9021,'Regel',$,$,$,$,$,.STUD.);",
      "#9025=IFCRELAGGREGATES('3NativeAggregate000001',#9021,$,$,#9023,(#9024));",
      `#9026=IFCRELCONTAINEDINSPATIALSTRUCTURE('3NativeContained000001',#9021,$,$,(#9023,#9024),#${storey});`,
      "#9027=IFCRELASSOCIATESMATERIAL('3NativeMaterialRel0002',#9021,$,$,(#9024),#9022);",
    ].concat(map ? [
      "#9030=IFCPROJECTEDCRS('EPSG:3006','SWEREF 99 TM','SWEREF99',$,$,$,$);",
      `#9031=IFCMAPCONVERSION(#${context},#9030,150000.,6400000.,0.,$,$,$);`,
      "#9032=IFCPROPERTYSINGLEVALUE('Eastings',$,IFCLENGTHMEASURE(150000.),$);",
      "#9033=IFCPROPERTYSINGLEVALUE('Northings',$,IFCLENGTHMEASURE(6400000.),$);",
      "#9034=IFCPROPERTYSINGLEVALUE('OrthogonalHeight',$,IFCLENGTHMEASURE(0.),$);",
      "#9035=IFCPROPERTYSET('3NativeMapSet000000001',#1004,'EPset_MapConversion',$,(#9032,#9033,#9034));",
      `#9036=IFCRELDEFINESBYPROPERTIES('3NativeMapRel000000001',#1004,$,$,(#${project}),#9035);`,
      "#9037=IFCPROPERTYSINGLEVALUE('Name',$,IFCLABEL('EPSG:3006'),$);",
      "#9038=IFCPROPERTYSINGLEVALUE('VerticalDatum',$,IFCLABEL('RH2000'),$);",
      "#9039=IFCPROPERTYSET('3NativeCrsSet000000001',#1004,'EPset_ProjectedCRS',$,(#9037,#9038));",
      `#9040=IFCRELDEFINESBYPROPERTIES('3NativeCrsRel000000001',#1004,$,$,(#${project}),#9039);`,
    ] : []);
    const end = text.lastIndexOf('ENDSEC;');
    return new File([text.slice(0, end) + own.join('\n') + '\n' + text.slice(end)], map ? 'egna-satt-karta.ifc' : 'egna-satt.ifc', { type: 'application/octet-stream' });
  }
  const STEPS = [
    { tool: 'set_properties', args: { ids: [W11, W12], pset: 'Pset_WallCommon', properties: [{ name: 'Status', value: 'EXISTING' }] } },
    { tool: 'set_classification', args: { ids: [SLAB], system: 'CoClass', code: 'UAA', name: 'Floor slab', uri: null } },
    { tool: 'assign', args: { ids: [DOOR], storey: null, material: 'Ek' } },
  ];
  const LONG = 'Betong\nC30/37 XC4';
  /** The steps of ifc-model-ops 1.36.0 the fixture gets after those: EPset_Status off the walls whose status is written, the material's
   * first line as its name (Betong is taken), the member out of the storey, the purge and the repeated application merged. */
  const K8_STEPS = [
    { tool: 'remove_psets', args: { ids: [W11, W12], psets: ['EPset_Status'], confirm: true } },
    { tool: 'set_material', args: { material: LONG, category: null, density: null, resource: null, rename: 'Betong (2)', description: LONG } },
    { tool: 'tidy_relations', args: { confirm: true } },
    { tool: 'purge_unused', args: { confirm: true } },
    { tool: 'tidy_owner_history', args: { anonymise: false, confirm: true } },
  ];
  const ANONYMISE = { tool: 'tidy_owner_history', args: { anonymise: true, confirm: true } };
  const REPORT = {
    schema: 'IFC4',
    status: { count: 2, rule: 'Pset_*Common.Status', unplaced: 0, examples: [{ id: 1060, ifc_class: 'IfcWall', name: 'Vägg 1.1', found: 'EPset_Status.Status = Befintlig', native: 'Pset_WallCommon.Status = EXISTING' }, { id: 1081, ifc_class: 'IfcWall', name: 'Vägg 1.2', found: 'EPset_Status.Status = Befintlig', native: 'Pset_WallCommon.Status = EXISTING' }] },
    classification: { count: 2, rule: 'IfcRelAssociatesClassification', unplaced: 1, examples: [{ id: 1102, ifc_class: 'IfcSlab', name: 'Bjälklag', found: 'SE-Prov_Data.CoClass = UAA Floor slab', system: 'CoClass' }, { id: 1124, ifc_class: 'IfcWall', name: 'Vägg 2.1', found: 'SE-Prov_Data.Klassifikation = X1' }] },
    material: { count: 1, rule: 'IfcRelAssociatesMaterial', examples: [{ id: 1107, ifc_class: 'IfcDoor', name: 'Dörr 1', found: 'SE-Prov_Data.Material = Ek' }] },
    land: { count: 0, rule: 'Pset_LandRegistration.LandID', examples: [] },
    georef: { count: 1, rule: 'IfcProjectedCRS and IfcMapConversion', examples: [{ id: 1020, ifc_class: 'IfcSite', name: 'Tomten', found: 'SE-Prov_Geo.EPSG = 3006' }] },
    own_sets: { count: 1, rule: 'IfcPropertySet', unplaced: 0, examples: [{ id: 1060, ifc_class: 'IfcWall', name: 'Vägg 1.1', found: 'EPset_Parametric × 1', native: 'IfcMaterialLayerSetUsage, IfcMaterialProfileSetUsage' }] },
    structure: { count: 0, rule: 'IfcRelAggregates, IfcRelSpaceBoundary', spaces: 3, examples: [] },
    people: { count: 2, rule: 'IfcOwnerHistory', owner_histories: 2, applications: 2, distinct_applications: 1, addresses: 0, personal: 1, examples: [{ id: 1000, ifc_class: 'IfcPerson', found: 'IfcPerson: FamilyName' }] },
    steps: STEPS.concat(K8_STEPS),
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
      assert.deepEqual(counts, [['status', '2'], ['classification', '2'], ['material', '1'], ['land', '0'], ['georef', '1'], ['own_sets', '1'], ['groups', '0'], ['styles', '0'], ['templates', '0'], ['leftovers', '0'], ['structure', '0'], ['hand', '0'], ['people', '2'], ['names', '0']], 'every check in order, K8\'s after');
      assert.ok(card.querySelector('[data-native-check="own_sets"]').textContent.includes('→ IfcMaterialLayerSetUsage'), 'where a program set\'s content goes');
      assert.equal(card.querySelector('[data-native-spaces]').getAttribute('data-native-spaces'), '3', 'the spaces without boundaries');
      assert.equal(card.querySelector('[data-native-owners]').getAttribute('data-native-owners'), '2', 'the owner history\'s facts');
      assert.ok(card.querySelector('[data-native-check="status"]').textContent.includes('→ Pset_WallCommon.Status = EXISTING'), 'where the status goes');
      assert.equal(card.querySelector('[data-native-unplaced]').getAttribute('data-native-unplaced'), '1', 'the classification without its system');
      assert.ok(card.querySelector('[data-native-check="georef"]').textContent.includes(t('kontrollera.native.georef.help')), 'georeferencing points to Placera på kartan');
      const write = card.querySelector('[data-native-write]');
      assert.equal(write.getAttribute('data-native-write'), '8', 'eight steps');
      const anonymise = card.querySelector('[data-native-anonymise]');
      assert.ok(anonymise && anonymise.getAttribute('data-native-anonymise') === '1', 'anonymising, a button of its own');
      const tip = await waitFor(() => anonymise.querySelector('button[data-tip]'), 2000, 'the tip');
      assert.equal(tip.getAttribute('data-tip'), t('kontrollera.native.anonymise.hint'), 'with its tip');
      // Every step, and the anonymising one, as the write tools take them (a model of the change set's own: the core checks the names).
      const cs = writeTools.create('native-steps');
      for (const step of REPORT.steps.concat([ANONYMISE])) { const out = writeTools.call(cs, step.tool, step.args); assert.ok(out.ok, step.tool + ': ' + JSON.stringify(out)); }
      assert.deepEqual(writeTools.toWheel(cs).slice(3), [{ tool: 'remove_psets', ids: [W11, W12], psets: ['EPset_Status'], confirm: true },
        { tool: 'set_material', material: LONG, category: null, density: null, resource: null, rename: 'Betong (2)', description: LONG },
        { tool: 'tidy_relations', confirm: true }, { tool: 'purge_unused', confirm: true }, { tool: 'tidy_owner_history', confirm: true },
        { tool: 'tidy_owner_history', anonymise: true, confirm: true }], 'the operations, anonymise only when asked');
      assert.equal(writeTools.summary(cs).deletes, 2, 'removing the sets and purging are deletions the person confirms again');
      // The hand-over as Python's dm_changeset makes it; Bearbeta itself is not opened here (the climate panel's tests try it).
      const handed = []; const opened = [];
      const set = shell.store.set; const activate = shell.activate;
      shell.store.set = (patch) => { if (patch && patch.openModelAi) handed.push(patch.openModelAi); else set.call(shell.store, patch); };
      shell.activate = (mode) => { opened.push(mode); };
      try {
        /** @type {HTMLElement} */ (write.querySelector('button') || write).click();
        /** @type {HTMLElement} */ (anonymise.querySelector('button') || anonymise).click();
      } finally { shell.store.set = set; shell.activate = activate; }
      assert.deepEqual(handed, [{ datasetId: ds.id, mode: 'change', steps: REPORT.steps }, { datasetId: ds.id, mode: 'change', steps: [ANONYMISE] }], 'the steps to the model\'s change set, and the anonymising alone');
      assert.deepEqual(opened, ['bearbeta', 'bearbeta'], 'and Bearbeta opens');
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
    assert.ok(r.people.applications === 2 && r.people.distinct_applications === 1 && r.people.personal === 1, 'the repeated application and the person: ' + JSON.stringify(r.people));
    assert.ok(r.structure.examples.some((x) => x.guid === '3NativeMember000000001') && r.names.examples.some((x) => x.found === 'IfcMaterial.Name = Betong / C30/37 XC4'), 'the member in its storey and the material\'s name');
    assert.deepEqual(r.steps, [...STEPS, ...K8_STEPS], 'the steps: the sets after what they held, the owner history last');
    const cs = writeTools.create(meta.id);
    for (const step of r.steps.concat([ANONYMISE])) { const out = writeTools.call(cs, step.tool, step.args); assert.ok(out.ok, step.tool + ': ' + JSON.stringify(out)); }
    const preview = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal(preview.report.errors, 0, 'no errors: ' + JSON.stringify(preview.report.findings));
    const text = new TextDecoder().decode(preview.bytes);
    assert.ok(text.includes('IFCCLASSIFICATIONREFERENCE(') && text.includes("'UAA'") && text.includes("IFCMATERIAL('Ek'") && text.includes('EXISTING'), 'written IFC\'s way');
    assert.ok(!text.includes("'EPset_Status'") && text.includes("'EPset_Parametric'"), 'EPset_Status gone with its content written, EPset_Parametric left');
    assert.ok(/=IFCMATERIAL\('Betong \(2\)','Betong/.test(text) && /=IFCMATERIAL\('Betong',/.test(text), 'the material renamed beside Betong, its specification its description');
    assert.ok(/=IFCRELCONTAINEDINSPATIALSTRUCTURE\('3NativeContained000001',[^\n]*,\(#\d+\),#\d+\);/.test(text), 'the storey holds the assembly alone');
    assert.equal((text.match(/=IFCAPPLICATION\([^\n]*'Testprogram'/g) || []).length, 1, 'one Testprogram');
    assert.ok(/=IFCPERSON\('user','User',/.test(text) && !/=IFCPERSON\([^\n]*'Testare'/.test(text), 'the person anonymised');
    // Bonsai's backported map sets: the one IFC's conversion says goes, the one with a vertical datum IFC lacks stays.
    const mapped = await importer.run(ownWays(true), { format: 'model' }, null, 'Nativeprov karta');
    created.push(mapped.id);
    const m = await ifcOps.nativeReportOf(mapped.id);
    const removals = m.steps.filter((s) => s.tool === 'remove_psets');
    assert.deepEqual(removals, [K8_STEPS[0], { tool: 'remove_psets', args: { ids: [PROJECT], psets: ['EPset_MapConversion'], confirm: true } }], 'EPset_MapConversion on the project, not EPset_ProjectedCRS');
    assert.equal(m.georef.count, 0, 'the model has its conversion');
    const cs2 = writeTools.create(mapped.id);
    for (const step of m.steps) { const out = writeTools.call(cs2, step.tool, step.args); assert.ok(out.ok, step.tool + ': ' + JSON.stringify(out)); }
    const mapPreview = await ifcOps.previewChangeset(mapped.id, writeTools.toWheel(cs2));
    assert.equal(mapPreview.report.errors, 0, 'no errors: ' + JSON.stringify(mapPreview.report.findings));
    const mapText = new TextDecoder().decode(mapPreview.bytes);
    assert.ok(!mapText.includes("'EPset_MapConversion'") && mapText.includes("'EPset_ProjectedCRS'") && /=IFCMAPCONVERSION\(/.test(mapText), 'the conversion IFC\'s way alone');
    return 'ok';
  }, 900000);

  test('ifc native: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();

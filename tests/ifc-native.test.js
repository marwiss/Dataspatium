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
      "#9021=IFCOWNERHISTORY(#1002,#9020,$,.ADDED.,1320688800,$,$,1320688800);",
      "#9022=IFCMATERIAL('Betong\\X2\\000A\\X0\\C30/37 XC4',$,$);",
      "#9023=IFCELEMENTASSEMBLY('3NativeAssembly0000001',#9021,'Stomme',$,$,$,$,$,.NOTDEFINED.,.NOTDEFINED.);",
      "#9024=IFCMEMBER('3NativeMember000000001',#9021,'Regel',$,$,$,$,$,.STUD.);",
      "#9025=IFCRELAGGREGATES('3NativeAggregate000001',#9021,$,$,#9023,(#9024));",
      `#9026=IFCRELCONTAINEDINSPATIALSTRUCTURE('3NativeContained000001',#9021,$,$,(#9023,#9024),#${storey});`,
      "#9027=IFCRELASSOCIATESMATERIAL('3NativeMaterialRel0002',#9021,$,$,(#9024,#9060),#9022);",
      // A door without OverallWidth and OverallHeight, as Bonsai writes them, of a type named left that swings right.
      "#9060=IFCDOOR('3NativeHandDoor0000001',#9021,'Door without size',$,$,$,$,$,$,$,.DOOR.,$,$);",
      "#9061=IFCDOORTYPE('3NativeHandType0000002',#1004,'D8L',$,$,$,$,$,$,.DOOR.,.SINGLE_SWING_RIGHT.,$,$);",
      "#9062=IFCRELDEFINESBYTYPE('3NativeHandTypeRel0001',#1004,$,$,(#9060),#9061);",
      `#9063=IFCRELCONTAINEDINSPATIALSTRUCTURE('3NativeContained000002',#9021,$,$,(#9060,#9076,#9080,#9086),#${storey});`,
      // Two labels of the first wall with templates, one whose value the model has and one without; a roof that is a plate; a group
      // of Bonsai's own (P-852).
      '#9070=IFCCARTESIANPOINT((0.,0.,0.));', '#9071=IFCAXIS2PLACEMENT3D(#9070,$,$);', '#9072=IFCLOCALPLACEMENT($,#9071);', '#9073=IFCPLANAREXTENT(1000.,200.);',
      "#9074=IFCTEXTLITERALWITHEXTENT('Se {{Tag}}',#9071,.RIGHT.,#9073,'center');",
      `#9075=IFCSHAPEREPRESENTATION(#${context},'Annotation','Annotation3D',(#9074));`,
      "#9076=IFCANNOTATION('3NativeLabel0000000001',#9021,'Etikett',$,'TEXT',#9072,#9077);", '#9077=IFCPRODUCTDEFINITIONSHAPE($,$,(#9075));',
      "#9078=IFCTEXTLITERALWITHEXTENT('{{Egen.Saknas}}',#9071,.RIGHT.,#9073,'center');",
      `#9079=IFCSHAPEREPRESENTATION(#${context},'Annotation','Annotation3D',(#9078));`,
      "#9080=IFCANNOTATION('3NativeLabel0000000002',#9021,'Etikett',$,'TEXT',#9072,#9081);", '#9081=IFCPRODUCTDEFINITIONSHAPE($,$,(#9079));',
      "#9082=IFCRELASSIGNSTOPRODUCT('3NativeLabelRel0000001',#9021,$,$,(#9076,#9080),$,#1060);",
      '#9083=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,4000.,3000.);', '#9084=IFCDIRECTION((0.,0.,1.));', '#9085=IFCEXTRUDEDAREASOLID(#9083,#9071,#9084,200.);',
      "#9086=IFCROOF('3NativeRoof00000000001',#9021,'Takplatta',$,$,#9072,#9087,$,.NOTDEFINED.);", '#9087=IFCPRODUCTDEFINITIONSHAPE($,$,(#9088));',
      `#9088=IFCSHAPEREPRESENTATION(#${context},'Body','SweptSolid',(#9085));`,
      "#9089=IFCGROUP('3NativeGroup0000000001',#9021,'BBIM_Linked_Aggregate',$,$);",
      "#9090=IFCRELASSIGNSTOGROUP('3NativeGroupRel0000001',#9021,$,$,(#1081),$,#9089);",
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
   * a label's value over its template and a roof that is a plate made a slab (P-852), the material's first line as its name (Betong is taken), the member out of the storey, the purge and the repeated application merged. */
  const K8_STEPS = [
    { tool: 'remove_psets', args: { ids: [W11, W12], psets: ['EPset_Status'], confirm: true } },
    { tool: 'set_entity_attributes', args: { id: 9074, attributes: { Literal: 'Se V11' } } },
    { tool: 'change_class', args: { ids: ['3NativeRoof00000000001'], ifc_class: 'IfcSlab', predefined_type: 'ROOF' } },
    { tool: 'set_material', args: { material: LONG, category: null, density: null, resource: null, rename: 'Betong (2)', description: LONG } },
    { tool: 'tidy_relations', args: { confirm: true } },
    { tool: 'purge_unused', args: { confirm: true } },
    { tool: 'tidy_owner_history', args: { anonymise: false, confirm: true } },
  ];
  /** What takes the program's own data away, which nothing else in the model says: a button of its own (P-852). */
  const DISCARD = [
    { tool: 'remove_psets', args: { ids: [W11], psets: ['EPset_Parametric'], confirm: true } },
    { tool: 'delete_elements', args: { ids: ['3NativeGroup0000000001'], confirm: true } },
  ];
  const ANONYMISE = { tool: 'tidy_owner_history', args: { anonymise: true, confirm: true } };
  const REPORT = {
    schema: 'IFC4',
    status: { count: 2, rule: 'Pset_*Common.Status', unplaced: 0, examples: [{ id: 1060, ifc_class: 'IfcWall', name: 'Vägg 1.1', found: 'EPset_Status.Status = Befintlig', native: 'Pset_WallCommon.Status = EXISTING' }, { id: 1081, ifc_class: 'IfcWall', name: 'Vägg 1.2', found: 'EPset_Status.Status = Befintlig', native: 'Pset_WallCommon.Status = EXISTING' }] },
    classification: { count: 2, rule: 'IfcRelAssociatesClassification', unplaced: 1, examples: [{ id: 1102, ifc_class: 'IfcSlab', name: 'Bjälklag', found: 'SE-Prov_Data.CoClass = UAA Floor slab', system: 'CoClass' }, { id: 1124, ifc_class: 'IfcWall', name: 'Vägg 2.1', found: 'SE-Prov_Data.Klassifikation = X1' }] },
    material: { count: 1, rule: 'IfcRelAssociatesMaterial', examples: [{ id: 1107, ifc_class: 'IfcDoor', name: 'Dörr 1', found: 'SE-Prov_Data.Material = Ek' }] },
    land: { count: 0, rule: 'Pset_LandRegistration.LandID', examples: [] },
    georef: { count: 1, rule: 'IfcProjectedCRS, IfcMapConversion', examples: [{ id: 1020, ifc_class: 'IfcSite', name: 'Tomten', found: 'SE-Prov_Geo.EPSG = 3006' }] },
    own_sets: { count: 1, rule: 'IfcPropertySet', unplaced: 0, examples: [{ id: 1060, ifc_class: 'IfcWall', name: 'Vägg 1.1', found: 'EPset_Parametric × 1', native: 'IfcMaterialLayerSetUsage, IfcMaterialProfileSetUsage' }] },
    structure: { count: 0, rule: 'IfcRelAggregates, IfcRelSpaceBoundary', spaces: 3, examples: [] },
    people: { count: 2, rule: 'IfcOwnerHistory', owner_histories: 2, applications: 2, distinct_applications: 1, addresses: 0, personal: 1, header: 2, examples: [{ id: 1000, ifc_class: 'IfcPerson', found: 'IfcPerson: FamilyName' }] },
    steps: STEPS.concat(K8_STEPS), discard: DISCARD,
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
      const card = await D.require('tests/open-check').open(root, 'native');
      assert.ok(card.textContent.includes(t('kontrollera.native')) && !card.querySelector('[data-native-check]') && !card.querySelector('[data-native-write]'), 'the card waits for the button');
      // Refused internet access has its way on in the card, which runs the check again (P-1000).
      const consent = D.require('platform/consent'); const answers = bridge.runIfcNativeReport;
      bridge.runIfcNativeReport = async () => { throw new consent.ConsentError('python', 'denied'); };
      /** @type {HTMLElement} */ (card.querySelector('[data-native-run] button') || card.querySelector('[data-native-run]')).click();
      const way = /** @type {HTMLElement} */ (await waitFor(() => card.querySelector('[data-consent-way="python"]'), 5000, 'the way on'));
      assert.ok(card.querySelector('[data-native-error]'), 'beside the error');
      let asked = 0; bridge.runIfcNativeReport = () => { asked++; return new Promise((r) => setTimeout(() => r({}), 20)); };
      way.click();
      await waitFor(() => asked === 1 && !card.querySelector('[data-native-error]') && card.querySelector('[data-native-check]'), 5000, 'the check run again');
      bridge.runIfcNativeReport = answers;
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
      assert.equal(write.getAttribute('data-native-write'), '10', 'ten steps');
      const discard = card.querySelector('[data-native-discard]');
      assert.equal(discard && discard.getAttribute('data-native-discard'), '2', 'the program\'s own data, a button of its own');
      const anonymise = card.querySelector('[data-native-anonymise]');
      assert.ok(anonymise && anonymise.getAttribute('data-native-anonymise') === '3' && card.querySelector('[data-native-header="2"]'), 'anonymising, a button of its own');
      const tip = await waitFor(() => anonymise.querySelector('button[data-tip]'), 2000, 'the tip');
      assert.equal(tip.getAttribute('data-tip'), t('kontrollera.native.anonymise.hint'), 'with its tip');
      // Every step, and the anonymising one, as the write tools take them (a model of the change set's own: the core checks the names).
      const cs = writeTools.create('native-steps');
      for (const step of REPORT.steps.concat([ANONYMISE], DISCARD)) { const out = writeTools.call(cs, step.tool, step.args); assert.ok(out.ok, step.tool + ': ' + JSON.stringify(out)); }
      assert.deepEqual(writeTools.toWheel(cs).slice(3), [{ tool: 'remove_psets', ids: [W11, W12], psets: ['EPset_Status'], confirm: true },
        { tool: 'set_entity_attributes', id: 9074, attributes: { Literal: 'Se V11' } }, { tool: 'change_class', ids: ['3NativeRoof00000000001'], ifc_class: 'IfcSlab', predefined_type: 'ROOF' },
        { tool: 'set_material', material: LONG, category: null, density: null, resource: null, rename: 'Betong (2)', description: LONG },
        { tool: 'tidy_relations', confirm: true }, { tool: 'purge_unused', confirm: true }, { tool: 'tidy_owner_history', confirm: true },
        { tool: 'tidy_owner_history', anonymise: true, confirm: true }, ...DISCARD.map((x) => ({ tool: x.tool, ...x.args }))], 'the operations, anonymise only when asked');
      assert.equal(writeTools.summary(cs).deletes, 4, 'removing the sets, purging and deleting the group are deletions the person confirms again');
      // The hand-over as Python's dm_changeset makes it; Bearbeta itself is not opened here (the climate panel's tests try it).
      const handed = []; const opened = [];
      const set = shell.store.set; const activate = shell.activate;
      shell.store.set = (patch) => { if (patch && patch.openModelAi) handed.push(patch.openModelAi); else set.call(shell.store, patch); };
      shell.activate = (mode) => { opened.push(mode); };
      try {
        /** @type {HTMLElement} */ (write.querySelector('button') || write).click();
        /** @type {HTMLElement} */ (anonymise.querySelector('button') || anonymise).click();
        /** @type {HTMLElement} */ (discard.querySelector('button') || discard).click();
      } finally { shell.store.set = set; shell.activate = activate; }
      assert.deepEqual(handed, [{ datasetId: ds.id, mode: 'change', steps: REPORT.steps }, { datasetId: ds.id, mode: 'change', steps: [ANONYMISE] }, { datasetId: ds.id, mode: 'change', steps: DISCARD }], 'the steps to the model\'s change set, and the anonymising and the program\'s own data alone');
      assert.deepEqual(opened, ['rita', 'rita', 'rita'], 'and Rita opens');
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
    // The card shows the rule after its own words in the person's language: only names out of IFC (J162).
    for (const [key, x] of Object.entries(r)) if (x && x.rule) assert.ok(x.rule.split(', ').every((/** @type {string} */ w) => /^(Ifc|ePSet_|Pset_)[\w.*]+$|^(OperationType|purge_unused)$/.test(w)), key + ': ' + x.rule);
    assert.deepEqual([r.status.count, r.classification.count, r.material.count, r.land.count, r.georef.count], [2, 2, 1, 0, 1], JSON.stringify(r));
    assert.deepEqual(ids('status'), [W11, W12].sort(), 'Bonsai\'s status on the two walls, not on the walls of Pset_WallCommon alone');
    assert.deepEqual(ids('classification'), [SLAB, W21].sort(), 'the CoClass code and the classification without a system; the door\'s own class is IFC\'s already');
    assert.equal(r.classification.unplaced, 1, 'no system, no step');
    assert.deepEqual(ids('material'), [DOOR], 'the door, which has no material; the slab\'s is IFC\'s already');
    assert.deepEqual(ids('georef'), [SITE]);
    assert.deepEqual((r.own_sets.examples || []).map((x) => x.found.split(' ')[0]).sort(), ['EPset_Parametric', 'EPset_Status'], 'Bonsai\'s sets, each once');
    assert.deepEqual(r.hand.examples.map((x) => [x.found, x.native]).sort(), [['D8L.OperationType = SINGLE_SWING_RIGHT', 'SINGLE_SWING_LEFT'], ['D9L.OperationType = SINGLE_SWING_RIGHT', 'SINGLE_SWING_LEFT']],
      'the door types named left but swinging right, without a step: D9L has no doors and D8L\'s door no size to make it anew from (K8 on the course\'s model)');
    assert.ok(!r.steps.some((x) => x.tool === 'edit_fill_type'), 'no step for the hand');
    assert.ok(r.leftovers.examples.some((x) => x.guid === '3NativeHandType0000001'), 'the unused door type is a leftover');
    assert.ok(r.people.count >= 1 && r.people.owner_histories >= 1, 'the fixture\'s person in the owner history');
    assert.ok(r.people.applications === 2 && r.people.distinct_applications === 1 && r.people.personal === 1, 'the repeated application and the person: ' + JSON.stringify(r.people));
    assert.ok(r.structure.examples.some((x) => x.guid === '3NativeMember000000001') && r.names.examples.some((x) => x.found === 'IfcMaterial.Name = Betong / C30/37 XC4'), 'the member in its storey and the material\'s name');
    assert.deepEqual(r.steps, [...STEPS, ...K8_STEPS], 'the steps: the sets after what they held, the owner history last');
    assert.deepEqual(r.discard, DISCARD, 'what takes the program\'s own data away, apart from the steps');
    assert.deepEqual([r.templates.count, r.templates.unplaced], [2, 1], 'the label whose property the wall lacks is left');
    const bare = writeTools.create(meta.id + '-own');
    for (const step of r.discard) { const out = writeTools.call(bare, step.tool, step.args); assert.ok(out.ok, step.tool + ': ' + JSON.stringify(out)); }
    const without = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(bare));
    const left = new TextDecoder().decode(without.bytes);
    assert.ok(without.report.errors === 0 && !left.includes("'EPset_Parametric'") && !left.includes('BBIM_') && left.includes("'EPset_Status'"), 'the program\'s own data gone, the status that a step writes left');
    const cs = writeTools.create(meta.id);
    for (const step of r.steps.concat([ANONYMISE])) { const out = writeTools.call(cs, step.tool, step.args); assert.ok(out.ok, step.tool + ': ' + JSON.stringify(out)); }
    const preview = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal(preview.report.errors, 0, 'no errors: ' + JSON.stringify(preview.report.findings));
    const text = new TextDecoder().decode(preview.bytes);
    assert.ok(text.includes('IFCCLASSIFICATIONREFERENCE(') && text.includes("'UAA'") && text.includes("IFCMATERIAL('Ek'") && text.includes('EXISTING'), 'written IFC\'s way');
    assert.ok(!text.includes("'EPset_Status'") && text.includes("'EPset_Parametric'"), 'EPset_Status gone with its content written, EPset_Parametric left');
    assert.ok(/=IFCSLAB\('3NativeRoof00000000001',[^\n]*\.ROOF\.\)/.test(text) && !text.includes('{{Tag}}') && text.includes('{{Egen.Saknas}}'), 'the roof a slab, the label\'s value written');
    assert.ok(/=IFCMATERIAL\('Betong \(2\)','Betong/.test(text) && /=IFCMATERIAL\('Betong',/.test(text), 'the material renamed beside Betong, its specification its description');
    assert.ok(/=IFCRELCONTAINEDINSPATIALSTRUCTURE\('3NativeContained000001',[^\n]*,\(#\d+\),#\d+\);/.test(text), 'the storey holds the assembly alone');
    assert.equal((text.match(/=IFCAPPLICATION\([^\n]*'Testprogram'/g) || []).length, 1, 'one Testprogram');
    assert.ok(/FILE_NAME\('[^']*','[^']*',\(''\),\(''\),'[^']*','[^']*',''\)/.test(text), 'the file header names nobody either (P-145): ' + (text.match(/FILE_NAME[^;]*/) || [''])[0]);
    assert.equal(r.people.header, 2, 'the header\'s author and organisation are among the people');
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

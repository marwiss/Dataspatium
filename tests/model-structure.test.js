// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a model's structures (B-144; data/ifc-step `structures`, data/model-structure): a small IFC4 model written by hand
 * with a spatial structure, a type, a classification in levels, a material layer set usage, a system, an assembly, a wall joined
 * to a wall, ducts joined by ports and elements with a function designation in their Tag gives each structure's tree, a search
 * keeps the matches' ancestors and the elements under a branch are its rows; IFC2X3's forms (ports on the element, a document's
 * references in its information, an approval's name) read the same; and the test house and the example house give their trees.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const step = D.require('data/ifc-step');
  const ms = D.require('data/model-structure');
  const fixtures = D.require('tests/fixtures/ifc');
  const t = D.require('ui/i18n').t;
  const log = (what, data) => console.log('DATASPATIUM-LOG: model-structure ' + what + ' ' + JSON.stringify(data));

  const guid = (n) => ('0Struct' + String(n).padStart(15, '0'));
  const ifc = (schema, lines) => ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');", "FILE_NAME('s.ifc','2026-12-19T00:00:00',(''),(''),'','','');",
    `FILE_SCHEMA(('${schema}'));`, 'ENDSEC;', 'DATA;'].concat(lines.map((l) => l.replace(/\bG(\d+)\b/g, (_m, n) => "'" + guid(n) + "'")), ['ENDSEC;', 'END-ISO-10303-21;']).join('\n');
  const PLACE = ['#4=IFCCARTESIANPOINT((0.,0.,0.));', '#5=IFCAXIS2PLACEMENT3D(#4,$,$);', '#6=IFCLOCALPLACEMENT($,#5);'];
  const MODEL = ifc('IFC4', PLACE.concat([
    '#1=IFCPROJECT(G1,$,\'Projekt\',$,$,$,$,$,#2);', '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);',
    "#10=IFCSITE(G10,$,'Tomt',$,$,#6,$,$,.ELEMENT.,$,$,$,$,$);", "#11=IFCBUILDING(G11,$,'Hus',$,$,#6,$,$,.ELEMENT.,$,$,$);",
    "#12=IFCBUILDINGSTOREY(G12,$,'Plan 2',$,$,#6,$,$,.ELEMENT.,3000.);", "#13=IFCBUILDINGSTOREY(G13,$,'Plan 1',$,$,#6,$,$,.ELEMENT.,0.);",
    "#14=IFCBUILDINGSTOREY(G14,$,'Källare',$,$,#6,$,$,.ELEMENT.,-2500.);", "#15=IFCSPACE(G15,$,'101',$,$,#6,$,'Kök',.ELEMENT.,.SPACE.,$);",
    '#20=IFCRELAGGREGATES(G20,$,$,$,#1,(#10));', '#21=IFCRELAGGREGATES(G21,$,$,$,#10,(#11));', '#22=IFCRELAGGREGATES(G22,$,$,$,#11,(#12,#13,#14));', '#23=IFCRELAGGREGATES(G23,$,$,$,#13,(#15));',
    "#30=IFCWALL(G30,$,'Vägg A',$,$,#6,$,'=A1.B2',.SOLIDWALL.);", "#31=IFCWALL(G31,$,'Vägg B',$,$,#6,$,'=A1.B3-Q1',.SOLIDWALL.);",
    "#32=IFCDOOR(G32,$,'Dörr',$,$,#6,$,'D1',2100.,900.,.DOOR.,$,$);", "#33=IFCOPENINGELEMENT(G33,$,'Hål',$,$,#6,$,$,.OPENING.);",
    "#34=IFCELEMENTASSEMBLY(G34,$,'Takstol',$,$,#6,$,$,.FACTORY.,.TRUSS.);", "#35=IFCMEMBER(G35,$,'Överram',$,$,#6,$,$,.CHORD.);", "#36=IFCMEMBER(G36,$,'Underram',$,$,#6,$,$,.CHORD.);",
    "#37=IFCFURNITURE(G37,$,'Stol',$,$,#6,$,'=A1',$);",
    '#40=IFCRELCONTAINEDINSPATIALSTRUCTURE(G40,$,$,$,(#30,#31,#32,#34),#13);', '#41=IFCRELREFERENCEDINSPATIALSTRUCTURE(G41,$,$,$,(#30),#12);',
    '#42=IFCRELCONTAINEDINSPATIALSTRUCTURE(G42,$,$,$,(#37),#15);', '#43=IFCRELAGGREGATES(G43,$,$,$,#34,(#35,#36));',
    '#44=IFCRELVOIDSELEMENT(G44,$,$,$,#30,#33);', '#45=IFCRELFILLSELEMENT(G45,$,$,$,#33,#32);',
    '#46=IFCRELCONNECTSPATHELEMENTS(G46,$,$,$,$,#30,#31,(),(),.ATSTART.,.ATEND.);',
    "#50=IFCWALLTYPE(G50,$,'Yttervägg',$,$,(#51),$,$,$,.STANDARD.);", "#51=IFCPROPERTYSET(G51,$,'Pset_WallCommon',$,(#52));",
    "#52=IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.T.),$);", '#53=IFCRELDEFINESBYTYPE(G53,$,$,$,(#30,#31),#50);',
    "#54=IFCPROPERTYSET(G54,$,'Pset_WallCommon',$,(#52));", '#55=IFCRELDEFINESBYPROPERTIES(G55,$,$,$,(#31),#54);',
    "#56=IFCPROPERTYSET(G56,$,'Pset_DoorCommon',$,(#52));", '#57=IFCRELDEFINESBYPROPERTIES(G57,$,$,$,(#32),#56);',
    "#60=IFCCLASSIFICATION('BSAB',$,$,'BSAB 96',$,$,$);", "#61=IFCCLASSIFICATIONREFERENCE($,'2','Byggdelar',#60,$,$);", "#62=IFCCLASSIFICATIONREFERENCE($,'27','Väggar',#61,$,$);",
    '#63=IFCRELASSOCIATESCLASSIFICATION(G63,$,$,$,(#30,#31),#62);',
    "#70=IFCMATERIAL('Betong',$,$);", "#71=IFCMATERIAL('Mineralull',$,$);", '#72=IFCMATERIALLAYER(#70,150.,$,$,$,$,$);', '#73=IFCMATERIALLAYER(#71,50.,$,$,$,$,$);',
    "#74=IFCMATERIALLAYERSET((#72,#73),'Vägg 200',$);", '#75=IFCMATERIALLAYERSETUSAGE(#74,.AXIS2.,.POSITIVE.,0.,$);',
    '#76=IFCRELASSOCIATESMATERIAL(G76,$,$,$,(#30,#31),#75);', '#77=IFCRELASSOCIATESMATERIAL(G77,$,$,$,(#32),#70);',
    "#80=IFCDISTRIBUTIONSYSTEM(G80,$,'Ventilation',$,$,$,.VENTILATION.);", "#81=IFCDUCTSEGMENT(G81,$,'Kanal 1',$,$,#6,$,$,.RIGIDSEGMENT.);",
    "#82=IFCDUCTSEGMENT(G82,$,'Kanal 2',$,$,#6,$,$,.RIGIDSEGMENT.);", '#83=IFCRELASSIGNSTOGROUP(G83,$,$,$,(#81,#82),$,#80);',
    "#84=IFCDISTRIBUTIONPORT(G84,$,'P1',$,$,#6,$,.SOURCE.,.DUCT.,.NOTDEFINED.);", "#85=IFCDISTRIBUTIONPORT(G85,$,'P2',$,$,#6,$,.SINK.,.DUCT.,.NOTDEFINED.);",
    '#86=IFCRELNESTS(G86,$,$,$,#81,(#84));', '#87=IFCRELNESTS(G87,$,$,$,#82,(#85));', '#88=IFCRELCONNECTSPORTS(G88,$,$,$,#84,#85,$);',
    '#89=IFCRELCONTAINEDINSPATIALSTRUCTURE(G89,$,$,$,(#81,#82),#12);',
  ]));
  const bytes = (s) => new TextEncoder().encode(s);
  /** A tree as nested [name, children] with the notes, for comparing shapes. */
  const shape = (nodes) => nodes.map((n) => (n.children.length ? [n.n + (n.note ? ' (' + n.note + ')' : ''), shape(n.children)] : n.n + (n.note ? ' (' + n.note + ')' : '')));
  const find = (tree, name) => Array.from(tree.byKey.values()).find((n) => n.n === name);

  test('model structure: the kinds and structures a model has, in IFC\'s order, with their labels', async (assert) => {
    const r = await step.structures(bytes(MODEL));
    assert.equal(r.schema, 'IFC4');
    const kinds = ms.kindsOf(r);
    assert.deepEqual(kinds.map((k) => [k.id, k.structures.map((s) => s.id)]), [
      ['decomposition', ['spatial', 'assemblies', 'nesting', 'openings', 'functions']], ['membership', ['systems']], ['network', ['connections', 'ports']],
      ['definition', ['types', 'psets']], ['association', ['classification', 'materials']]]);
    assert.equal(kinds[0].label, t('model.structure.kind.decomposition'));
    assert.equal(kinds[0].structures[0].label, t('model.structure.spatial'));
    const types = kinds[3].structures[0];
    assert.equal(types.count, 3, 'the type and its two walls');
    assert.equal(types.elements, 2);
  });

  test('model structure: decomposition, spatial by elevation, assemblies, nesting, openings and the function designations', async (assert) => {
    const r = await step.structures(bytes(MODEL));
    const spatial = ms.treeOf(r, 'spatial');
    assert.deepEqual(shape(spatial.roots), [['Projekt', [['Tomt', [['Hus', [
      'Källare',
      ['Plan 1', [['101', ['Stol']], 'Dörr', ['Takstol', ['Underram', 'Överram']], 'Vägg A', 'Vägg B']],
      ['Plan 2', ['Kanal 1', 'Kanal 2', 'Vägg A (referenced)']]]]]]]]]);
    const plan1 = find(spatial, 'Plan 1');
    assert.equal(plan1.z, 0); assert.equal(find(spatial, 'Källare').z, -2.5);
    assert.equal(plan1.c, 'IfcBuildingStorey');
    assert.equal(find(spatial, 'Dörr').p, 'DOOR', 'the door\'s PredefinedType after its sizes');
    assert.equal(find(spatial, 'Vägg A').g, guid(30));
    assert.deepEqual(ms.elementsUnder(spatial, plan1.key), [13, 15, 30, 31, 32, 34, 35, 36, 37], 'the storey, its room and every element in it, parts too');
    assert.deepEqual(ms.elementsUnder(spatial, 'nope'), []);
    assert.deepEqual(shape(ms.treeOf(r, 'assemblies').roots), [['Takstol', ['Underram', 'Överram']]]);
    assert.deepEqual(shape(ms.treeOf(r, 'nesting').roots), [['Kanal 1', ['P1']], ['Kanal 2', ['P2']]]);
    assert.deepEqual(shape(ms.treeOf(r, 'openings').roots), [['Vägg A', [['Hål', ['Dörr']]]]]);
    const fn = ms.treeOf(r, 'functions');
    assert.deepEqual(shape(fn.roots), [['=A1', [['=A1.B2', ['Vägg A']], ['=A1.B3', ['Vägg B']], 'Stol']]], 'the function aspect only, its product aspect (-Q1) left out');
    assert.deepEqual(ms.elementsUnder(fn, fn.roots[0].key), [30, 31, 37]);
  });

  test('model structure: membership, network, definition and association', async (assert) => {
    const r = await step.structures(bytes(MODEL));
    assert.deepEqual(shape(ms.treeOf(r, 'systems').roots), [['Ventilation', ['Kanal 1', 'Kanal 2']]]);
    assert.deepEqual(shape(ms.treeOf(r, 'connections').roots), [['Vägg A', ['Vägg B (ATEND/ATSTART)']], ['Vägg B', ['Vägg A (ATSTART/ATEND)']]], 'a tree per element, one level');
    assert.deepEqual(shape(ms.treeOf(r, 'ports').roots), [['Kanal 1', ['Kanal 2 (P1/P2)']], ['Kanal 2', ['Kanal 1 (P2/P1)']]], 'the ports\' elements, through their nesting');
    assert.deepEqual(shape(ms.treeOf(r, 'types').roots), [['Yttervägg', ['Vägg A', 'Vägg B']]]);
    const psets = ms.treeOf(r, 'psets');
    assert.deepEqual(shape(psets.roots), [['Pset_DoorCommon', ['Dörr']], ['Pset_WallCommon', ['Vägg B', ['Yttervägg', ['Vägg A', 'Vägg B']]]]], 'by name, the type\'s with its occurrences');
    assert.deepEqual(ms.elementsUnder(psets, psets.roots[1].key), [30, 31]);
    assert.equal(psets.roots[1].c, 'IfcPropertySet');
    assert.deepEqual(shape(ms.treeOf(r, 'classification').roots), [['BSAB 96', [['2 Byggdelar', [['27 Väggar', ['Vägg A', 'Vägg B']]]]]]], 'the references in their levels');
    const materials = ms.treeOf(r, 'materials');
    assert.deepEqual(shape(materials.roots), [['Betong', ['Dörr']], ['Vägg 200', [['Betong', ['Vägg A', 'Vägg B']], ['Mineralull', ['Vägg A', 'Vägg B']]]]], 'the usage read as its set and the set\'s materials');
    const inSet = find(materials, 'Mineralull');
    assert.equal(inSet.ref, 71, 'a material within a set stands for its IfcMaterial');
    assert.deepEqual(ms.elementsUnder(materials, materials.roots[1].key), [30, 31]);
  });

  test('model structure: search keeps the matches with their ancestors, case aside and å, ä, ö apart', async (assert) => {
    const tree = ms.treeOf(await step.structures(bytes(MODEL)), 'spatial');
    const found = ms.search(tree, 'VÄGG');
    assert.equal(found.matches.length, 3, 'two walls on Plan 1 and the one referenced on Plan 2');
    assert.deepEqual(shape(found.roots), [['Projekt', [['Tomt', [['Hus', [['Plan 1', ['Vägg A', 'Vägg B']], ['Plan 2', ['Vägg A (referenced)']]]]]]]]]);
    assert.ok(found.roots[0].match === false && found.roots[0].children[0].children[0].children[0].children[0].match === true);
    assert.equal(ms.search(tree, 'vagg').matches.length, 0, 'a is not ä');
    assert.deepEqual(ms.search(tree, 'kök').matches.map((k) => tree.byKey.get(k).n), ['101'], 'a room by its LongName');
    assert.deepEqual(ms.search(tree, 'ifcmember').matches.length, 2, 'by class');
    assert.deepEqual(ms.search(tree, guid(35).toLowerCase()).matches.map((k) => tree.byKey.get(k).n), ['Överram'], 'by GlobalId');
    assert.equal(ms.search(tree, '  ').roots, tree.roots, 'no text: the whole tree');
    const hit = ms.search(tree, 'takstol');
    assert.deepEqual(ms.elementsUnder(tree, hit.matches[0]), [34, 35, 36], 'a match\'s key answers in the tree');
  });

  test('model structure: IFC2X3\'s ports on the element, document information listing its references, an approval and a layer set usage', async (assert) => {
    const r = await step.structures(bytes(ifc('IFC2X3', PLACE.concat([
      "#1=IFCPROJECT(G1,$,'P',$,$,$,$,$,$);", "#2=IFCBUILDING(G2,$,'Hus',$,$,#6,$,$,.ELEMENT.,$,$,$);", '#3=IFCRELAGGREGATES(G3,$,$,$,#1,(#2));',
      "#10=IFCFLOWSEGMENT(G10,$,'Rör 1',$,$,#6,$,$);", "#11=IFCFLOWSEGMENT(G11,$,'Rör 2',$,$,#6,$,$);", '#9=IFCRELCONTAINEDINSPATIALSTRUCTURE(G9,$,$,$,(#10,#11),#2);',
      "#12=IFCDISTRIBUTIONPORT(G12,$,'A',$,$,#6,$,.SOURCE.);", "#13=IFCDISTRIBUTIONPORT(G13,$,'B',$,$,#6,$,.SINK.);",
      '#14=IFCRELCONNECTSPORTTOELEMENT(G14,$,$,$,#12,#10);', '#15=IFCRELCONNECTSPORTTOELEMENT(G15,$,$,$,#13,#11);', '#16=IFCRELCONNECTSPORTS(G16,$,$,$,#12,#13,$);',
      "#20=IFCDOCUMENTREFERENCE('ritning.pdf','A-01','Ritning');", "#21=IFCDOCUMENTINFORMATION('D1','Bygghandling',$,(#20),$,$,$,$,$,$,$,$,$,$,$,$,$);",
      '#22=IFCRELASSOCIATESDOCUMENT(G22,$,$,$,(#10),#20);',
      '#31=IFCCALENDARDATE(1,1,2026);', "#30=IFCAPPROVAL($,#31,'Approved',$,$,'Granskad','ID1');", '#32=IFCRELASSOCIATESAPPROVAL(G32,$,$,$,(#11),#30);',
      "#40=IFCMATERIAL('Stål');", '#41=IFCMATERIALLAYER(#40,5.,$);', "#42=IFCMATERIALLAYERSET((#41),'Plåt');", '#43=IFCMATERIALLAYERSETUSAGE(#42,.AXIS2.,.POSITIVE.,0.);',
      '#44=IFCRELASSOCIATESMATERIAL(G44,$,$,$,(#10,#11),#43);',
    ]))));
    assert.equal(r.schema, 'IFC2X3'); assert.deepEqual([r.nodes[12].at.length, r.nodes[12].j, r.nodes[13].j], [3, 13, 12], 'where a port is, and which it is connected to');
    assert.deepEqual(shape(ms.treeOf(r, 'spatial').roots), [['P', [['Hus', ['Rör 1', 'Rör 2']]]]]);
    assert.deepEqual(shape(ms.treeOf(r, 'nesting').roots), [['Rör 1', ['A']], ['Rör 2', ['B']]]);
    assert.deepEqual(shape(ms.treeOf(r, 'ports').roots), [['Rör 1', ['Rör 2 (A/B)']], ['Rör 2', ['Rör 1 (B/A)']]]);
    assert.deepEqual(shape(ms.treeOf(r, 'documents').roots), [['Bygghandling', [['Ritning', ['Rör 1']]]]]);
    assert.equal(find(ms.treeOf(r, 'documents'), 'Bygghandling').c, 'IfcDocumentInformation');
    assert.deepEqual(shape(ms.treeOf(r, 'approvals').roots), [['Granskad', ['Rör 2']]]);
    assert.deepEqual(shape(ms.treeOf(r, 'materials').roots), [['Plåt', [['Stål', ['Rör 1', 'Rör 2']]]]]);
  });

  test('model structure: the test house and the example house', async (assert) => {
    const text = fixtures.ifcText({ walls: 3, groups: true, spaces: true });
    let t0 = performance.now();
    const r = await step.structures(bytes(text));
    log('testhouse', { ms: Math.round(performance.now() - t0), bytes: text.length, present: r.present });
    const spatial = ms.treeOf(r, 'spatial');
    const storeys = find(spatial, 'Testhuset').children;
    assert.deepEqual(storeys.map((s) => s.n), ['Plan 1', 'Plan 2'], 'from the lowest');
    assert.equal(storeys[0].children.filter((n) => n.c === 'IfcWall').length, 3);
    assert.equal(storeys[0].children[0].n, '101', 'the room first');
    assert.deepEqual(shape(ms.treeOf(r, 'types').roots).map((x) => [x[0], x[1].length]), [['Yttervägg 200', 6]]);
    assert.deepEqual(shape(ms.treeOf(r, 'classification').roots), [['B123 Bärande vägg', ['Dörr 1']]], 'a reference without its system is a root');
    const materials = ms.treeOf(r, 'materials');
    assert.deepEqual(materials.roots.map((n) => [n.n, n.children.map((c) => c.n)]), [['Betong', ['Bjälklag ÅÄÖ']], ['Vägg 200', ['Betong', 'Mineralull']]]);
    assert.equal(ms.elementsUnder(materials, materials.roots[1].key).length, 6);
    assert.deepEqual(shape(ms.treeOf(r, 'systems').roots).map((x) => [x[0], x[1].length]), [['Stomme', 2]]);
    const org = ms.treeOf(r, 'organisation');
    assert.deepEqual(org.roots.map((n) => [n.n, n.children.length]), [['Byggbolaget', 6], ['', 1]], 'an actor by its organisation; one that is only a person has no name here');
    assert.ok(!JSON.stringify(r.nodes).includes('Persson'), 'never a person\'s name');
    assert.equal(r.present.find((p) => p.id === 'psets').elements, 6);

    const example = D.require('presets').examples.find((x) => x.id === 'bjorreds-vangar-hus');
    const house = bytes(await D.assets.loadText(example.asset));
    t0 = performance.now();
    const h = await step.structures(house);
    log('example', { ms: Math.round(performance.now() - t0), bytes: house.length, present: h.present });
    const kinds = ms.kindsOf(h);
    assert.ok(kinds.some((k) => k.structures.some((s) => s.id === 'zones')), 'the example\'s zone');
    const tree = ms.treeOf(h, 'spatial');
    assert.equal(tree.roots[0].c, 'IfcProject');
    const rows = ms.elementsUnder(tree, tree.roots[0].key);
    assert.ok(rows.length >= 20, 'the house\'s rows under the project: ' + rows.length);
  });

  test('ifc-step: a radial grid\'s crossings, circles and arcs with lines, one of each pair that meets once (P-70)', async (assert) => {
    const lines = ['#1=IFCPROJECT(G1,$,\'P\',$,$,$,$,$,#2);', '#2=IFCUNITASSIGNMENT((#3,#9));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#9=IFCCONVERSIONBASEDUNIT(#93,.PLANEANGLEUNIT.,\'DEGREE\',#91);',
      '#91=IFCMEASUREWITHUNIT(IFCPLANEANGLEMEASURE(0.017453292519943295),#92);', '#92=IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.);', '#93=IFCDIMENSIONALEXPONENTS(0,0,0,0,0,0,0);',
      '#4=IFCCARTESIANPOINT((1000.,0.,0.));', '#5=IFCAXIS2PLACEMENT3D(#4,$,$);', '#6=IFCLOCALPLACEMENT($,#5);', '#7=IFCCARTESIANPOINT((0.,0.));', '#8=IFCAXIS2PLACEMENT2D(#7,$);',
      '#10=IFCCIRCLE(#8,4000.);', "#11=IFCGRIDAXIS('A',#10,.T.);",
      '#12=IFCCIRCLE(#8,8000.);', '#13=IFCTRIMMEDCURVE(#12,(IFCPARAMETERVALUE(0.)),(IFCPARAMETERVALUE(60.)),.T.,.PARAMETER.);', "#14=IFCGRIDAXIS('B',#13,.T.);",
      '#20=IFCCARTESIANPOINT((9000.,0.));', '#21=IFCPOLYLINE((#7,#20));', "#22=IFCGRIDAXIS('1',#21,.T.);",
      '#23=IFCCARTESIANPOINT((0.,9000.));', '#24=IFCPOLYLINE((#7,#23));', "#25=IFCGRIDAXIS('2',#24,.T.);",
      '#26=IFCCARTESIANPOINT((-9000.,0.));', '#27=IFCPOLYLINE((#26,#20));', "#28=IFCGRIDAXIS('3',#27,.T.);",
      '#30=IFCCARTESIANPOINT((4000.,0.));', '#31=IFCAXIS2PLACEMENT2D(#30,$);', '#32=IFCCIRCLE(#31,4000.);', '#33=IFCTRIMMEDCURVE(#32,(#7),(#34),.F.,.CARTESIAN.);', '#34=IFCCARTESIANPOINT((4000.,4000.));', "#35=IFCGRIDAXIS('4',#33,.T.);",
      "#40=IFCGRID(G40,$,'Rund',$,$,#6,$,(#11,#14),(#22,#25,#28,#35),$,.RADIAL.);"];
    const grid = (await step.setup(bytes(ifc('IFC4', lines)))).grid;
    const near = (key, at) => assert.ok(grid[key] && at.every((v, i) => Math.abs(v - grid[key][i]) < 1e-5), key + ': ' + JSON.stringify(grid[key]));
    near('A/1', [5, 0, 0]); near('A/2', [1, 4, 0]); near('B/1', [9, 0, 0]);
    assert.ok(!grid['B/2'], 'the arc ends at 60°, before the line at 90°');
    assert.ok(!grid['A/3'], 'a line through the circle meets it twice: neither is meant');
    near('B/3', [9, 0, 0]);
    near('A/4', [3, 3.464102, 0]);
  });

  // ---- Ny … (PLAN 27 b): what may lie under what, and what the menu offers and makes --------------------------------------
  const rules = D.require('data/ifc-structure-rules');
  const made = D.require('ui/bearbeta/structure-new');
  const writeTools = D.require('ai/write-tools');
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }

  test('structure rules: per schema what a project, site, building, storey and facility may hold, from the review of the standards (PLAN 27 a)', (assert) => {
    assert.deepEqual(['IFC2X3', 'IFC4', 'IFC4X3_ADD2', 'IFC4X3', 'ifc4', 'IFC5', ''].map(rules.schemaOf), ['IFC2X3', 'IFC4', 'IFC4X3', 'IFC4X3', 'IFC4', null, null]);
    for (const [parents, relationship, children, schemas, sources] of rules.RULES) {
      assert.ok(parents.split(' ').every((x) => /^(Ifc[A-Za-z]+|@structure|@spatial)$/.test(x)) && children.split(' ').every((x) => /^Ifc[A-Za-z]+$/.test(x)), 'classes: ' + parents + ' / ' + children);
      assert.ok(['aggregates', 'contains', 'references', 'assigns'].includes(relationship) && schemas.split(' ').every((x) => ['2X3', '4', '4X3'].includes(x)) && sources.split(' ').every((x) => 'EDP'.includes(x)), 'the rule\'s form: ' + [relationship, schemas, sources].join(' | '));
    }
    const kids = (schema, parent, rel) => rules.childrenOf(schema, parent).filter((x) => x.relationship === rel).map((x) => x.cls);
    assert.deepEqual(kids('IFC2X3', 'IfcProject', 'aggregates'), ['IfcSite', 'IfcBuilding'], 'IFC2X3: a site and a building under the project');
    assert.deepEqual(kids('IFC4', 'IfcProject', 'aggregates'), ['IfcSite', 'IfcBuilding', 'IfcSpatialZone', 'IfcExternalSpatialElement', 'IfcSpace'], 'IFC4: the text\'s spatial zone and the validation\'s');
    assert.ok(kids('IFC4X3', 'IfcProject', 'aggregates').includes('IfcRoad') && kids('IFC4X3', 'IfcProject', 'aggregates').includes('IfcAlignment'), 'IFC 4.3\'s facilities and alignment');
    assert.deepEqual(kids('IFC4', 'IfcProject', 'contains'), [], 'nothing is contained in the project, a grid neither (SPS007)');
    assert.ok(!rules.allows('IFC4X3', 'IfcProject', 'IfcGrid'), 'no grid under the project');
    for (const schema of ['IFC2X3', 'IFC4', 'IFC4X3']) {
      for (const parent of ['IfcSite', 'IfcBuilding', 'IfcBuildingStorey', 'IfcSpace']) assert.ok(rules.allows(schema, parent, 'IfcGrid', 'contains'), `${schema}: a grid in ${parent}`);
      assert.ok(rules.allows(schema, 'IfcBuildingStorey', 'IfcGrid', 'references') === false && rules.allows(schema, 'IfcBuildingStorey', 'IfcProduct', 'references'), `${schema}: a storey references products`);
      assert.ok(rules.allows(schema, 'IfcSite', 'IfcBuilding', 'aggregates') && rules.allows(schema, 'IfcBuilding', 'IfcBuildingStorey', 'aggregates') && rules.allows(schema, 'IfcBuildingStorey', 'IfcSpace', 'aggregates'), `${schema}: site, building, storey, space`);
      assert.ok(!rules.allows(schema, 'IfcBuildingStorey', 'IfcBuilding') && !rules.allows(schema, 'IfcSpace', 'IfcBuildingStorey'), `${schema}: never a building under a storey or a storey under a space`);
    }
    assert.ok(!rules.allows('IFC4', 'IfcBuilding', 'IfcSpace') && rules.allows('IFC4X3', 'IfcBuilding', 'IfcSpace'), 'a space right under a building only in IFC 4.3');
    assert.ok(!rules.allows('IFC4', 'IfcRoad', 'IfcRoadPart') && rules.allows('IFC4X3', 'IfcRoad', 'IfcRoadPart') && rules.allows('IFC4X3', 'IfcRoadPart', 'IfcRoadPart'), 'a road and its parts only in IFC 4.3, a part in a part by the validation');
    assert.deepEqual(rules.childrenOf('IFC4X3', 'IfcRoadPart').find((x) => x.cls === 'IfcRoadPart').sources, ['P'], 'that one from practice only');
    assert.ok(rules.childrenOf('IFC2X3', 'IfcProject').find((x) => x.cls === 'IfcSite').one && !rules.childrenOf('IFC4', 'IfcProject').find((x) => x.cls === 'IfcSite').one, 'one site in IFC2X3\'s project (SPS001)');
    assert.deepEqual(rules.childrenOf('IFC5', 'IfcProject'), [], 'an unknown schema holds nothing');
  });

  test('structure Ny …: the choices per row and schema, only what the core\'s catalogue has (writeTools.has stubbed), and the steps\' arguments', (assert) => {
    // The choices of the operations named; create_spatial's further choices (catalogue 1.42.0) are tried below with `spatial`, and
    // create_group's (catalogue 1.45.0) in the test of the other structures.
    const all = { has: (name) => name !== 'create_spatial' && name !== 'create_group', takes: () => true };
    const spatial = { has: (name) => name !== 'create_group', takes: () => true };
    const today = { has: (name) => name !== 'create_site' && name !== 'create_grid' && name !== 'create_spatial' && name !== 'create_group', takes: () => false };
    const ids = (c, schema, o, sites = 1) => made.choicesFor({ c }, Object.assign({ schema, sites }, o)).map((x) => x.id);
    // With create_site, create_grid and create_building's site in the catalogue.
    assert.deepEqual(ids('IfcProject', 'IFC4', all, 1), ['site'], 'a site under the project');
    assert.deepEqual(ids('IfcProject', 'IFC2X3', all, 1), [], 'IFC2X3: not a second site (SPS001)');
    assert.deepEqual(ids('IfcProject', 'IFC2X3', all, 0), ['site'], 'IFC2X3: the first site');
    assert.deepEqual(ids('IfcSite', 'IFC4', all, 3), ['building', 'grid'], 'a building in this site, of several, and a grid');
    assert.deepEqual(ids('IfcBuilding', 'IFC4X3_ADD2', all), ['storey', 'grid']);
    assert.deepEqual(ids('IfcBuildingStorey', 'IFC2X3', all), ['spaces', 'grid', 'assembly'], 'and an assembly of the marked elements on it');
    assert.deepEqual(ids('IfcSpace', 'IFC4', all), [], 'nothing the core makes under a space');
    assert.deepEqual(ids('IfcWall', 'IFC4', all), [], 'nor under an element');
    assert.deepEqual(ids('IfcBuilding', null, all), [], 'nor without a schema');
    // create_spatial: the rest of what the rules allow under the row, a part where the class is the row's own.
    assert.deepEqual(ids('IfcProject', 'IFC4', spatial, 1), ['site', 'spatial-IfcBuilding', 'spatial-IfcSpace', 'spatial-IfcSpatialZone', 'spatial-IfcExternalSpatialElement']);
    assert.deepEqual(ids('IfcProject', 'IFC2X3', spatial, 1), ['spatial-IfcBuilding'], 'IFC2X3: still not a second site');
    assert.deepEqual(ids('IfcSite', 'IFC4', spatial, 3), ['building', 'grid', 'part-IfcSite', 'spatial-IfcSpace', 'spatial-IfcExternalSpatialElement']);
    assert.deepEqual(ids('IfcBuildingStorey', 'IFC2X3', spatial), ['spaces', 'grid', 'part-IfcBuildingStorey', 'spatial-IfcSpace', 'assembly'], 'the rooms from the walls and an empty space both');
    assert.deepEqual(ids('IfcSpace', 'IFC4', spatial), ['part-IfcSpace']);
    assert.deepEqual(ids('IfcRoad', 'IFC4X3_ADD2', spatial), ['spatial-IfcSpace', 'part-IfcRoad', 'spatial-IfcRoadPart']);
    assert.deepEqual(ids('IfcRoadPart', 'IFC4X3_ADD2', spatial), ['spatial-IfcSpace', 'spatial-IfcFacility', 'part-IfcRoadPart']);
    assert.deepEqual(ids('IfcRoad', 'IFC4', spatial), [], 'no road before IFC 4.3');
    assert.equal(made.wordsOf('part-IfcBuildingStorey').label, t('model.structure.new.part.IfcBuildingStorey'));
    assert.equal(made.wordsOf('spatial-IfcRoadPart').label, t('model.structure.new.cls.IfcRoadPart'));
    assert.equal(made.wordsOf('site').label, t('model.structure.new.site'));
    for (const [c] of made.SPATIAL) for (const k of ['cls', 'part']) assert.ok(t(`model.structure.new.${k}.${c}`) !== `model.structure.new.${k}.${c}`, `${k} ${c} has words`);
    // Today's catalogue: no create_site, no create_grid, create_building without site.
    assert.deepEqual(ids('IfcProject', 'IFC4', today, 0), [], 'no site without create_site');
    assert.deepEqual(ids('IfcSite', 'IFC4', today, 1), ['building'], 'a building in the one site');
    assert.deepEqual(ids('IfcSite', 'IFC4', today, 2), [], 'not with two sites: create_building would choose the first');
    assert.deepEqual(ids('IfcBuilding', 'IFC4', today), ['storey']);
    assert.deepEqual(ids('IfcBuildingStorey', 'IFC4', today), ['spaces', 'assembly']);
    // And as the app's catalogue has it now.
    const real = made.choicesFor({ c: 'IfcBuilding' }, { schema: 'IFC4', sites: 1 }).map((x) => x.id);
    assert.equal(real.includes('storey'), writeTools.has('create_storeys_and_grid'), 'Ny våning by the catalogue');
    assert.equal(real.includes('grid'), writeTools.has('create_grid'), 'Nytt rutnät by the catalogue');
    assert.equal(made.takes('create_building', 'name'), true, 'takes reads the catalogue\'s parameters');
    assert.equal(made.takes('create_building', 'no_such_argument'), false);

    // The steps.
    const project = { c: 'IfcProject', id: 1, g: guid(1), n: 'Projekt' };
    const site = { c: 'IfcSite', id: 10, g: guid(10), n: 'Tomt' };
    const building = { c: 'IfcBuilding', id: 11, g: guid(11), n: 'Hus' };
    const storey = { c: 'IfcBuildingStorey', id: 13, g: guid(13), n: 'Plan 1' };
    const storeys = [{ c: 'IfcBuildingStorey', id: 12, g: guid(12), n: 'Plan 2' }, storey];
    assert.deepEqual(made.stepFor('site', project, { name: ' Tomt 2 ', x: '10', y: '-5', elevation: '1,5' }, all),
      { tool: 'create_site', args: { name: 'Tomt 2', long_name: null, description: null, at: [10, -5], elevation: 1.5, rotation: null } }, 'create_site');
    assert.deepEqual(made.stepFor('building', site, { name: 'Hus B', x: '', y: '20', elevation: '' }, all),
      { tool: 'create_building', args: { name: 'Hus B', long_name: null, description: null, at: [0, 20], elevation: 0, rotation: null, site: guid(10) } }, 'create_building in the site given');
    assert.ok(!('site' in /** @type {any} */ (made.stepFor('building', site, { name: 'Hus B' }, today)).args), 'without site where the catalogue lacks it');
    assert.equal(/** @type {any} */ (made.stepFor('building', site, { name: 'A/B' }, all)).error, t('model.edit.building.slash'));
    assert.equal(/** @type {any} */ (made.stepFor('site', project, { name: '' }, all)).error, t('model.structure.new.noname'));
    assert.equal(/** @type {any} */ (made.stepFor('site', project, { name: 'T', x: 'öst' }, all)).error, t('model.structure.new.number'));
    assert.deepEqual(made.stepFor('storey', building, { name: 'Plan 3', elevation: '6' }, { storeys }),
      { tool: 'create_storeys_and_grid', args: { storeys: [{ name: 'Plan 3', elevation: 6 }], grid: null, building: guid(11) } }, 'a storey in this building');
    assert.equal(/** @type {any} */ (made.stepFor('storey', building, { name: 'plan 1', elevation: '0' }, { storeys })).error, t('model.edit.storey.twin', { name: 'plan 1' }), 'not a name the building has');
    assert.deepEqual(made.stepFor('spaces', storey, { height: '' }),
      { tool: 'create_spaces', args: { storey: guid(13), rooms: null, height: null } }, 'every room the walls enclose on the storey');
    assert.equal(/** @type {any} */ (made.stepFor('spaces', storey, { height: '2,7' })).args.height, 2.7);
    assert.ok(/** @type {any} */ (made.stepFor('spaces', storey, { height: '-1' })).error, 'a height above zero');
    assert.deepEqual(made.stepFor('grid', building, { name: 'Stomme', x_count: '4', x_spacing: '6', y_count: '2', y_spacing: '7,2' }, { storeys }),
      { tool: 'create_grid', args: { name: 'Stomme', container: guid(11), rectangular: { x_spacing: 6, x_count: 4, y_spacing: 7.2, y_count: 2 }, storeys: [guid(12), guid(13)] } }, 'a grid in the building, referenced to its storeys');
    assert.deepEqual(made.stepFor('grid', storey, { name: '', x_count: '1', x_spacing: '3', y_count: '1', y_spacing: '3' }),
      { tool: 'create_grid', args: { name: t('model.structure.new.grid.default'), container: guid(13), rectangular: { x_spacing: 3, x_count: 1, y_spacing: 3, y_count: 1 } } }, 'on a storey it is contained there, no reference');
    assert.equal(/** @type {any} */ (made.stepFor('grid', site, { x_count: '0', x_spacing: '3', y_count: '1', y_spacing: '3' })).error, t('model.structure.new.grid.counts'));
    assert.equal(/** @type {any} */ (made.stepFor('grid', site, { x_count: '2', x_spacing: '0', y_count: '1', y_spacing: '3' })).error, t('model.structure.new.grid.spacing'));
    assert.equal(made.stepFor('storey', { c: 'IfcBuilding', id: 11 }, { name: 'Plan 4' }).args.building, 11, 'by its STEP id without a GlobalId');
    // The write tools take today's steps as the form makes them.
    const cs = writeTools.create('structure-new');
    for (const step of [made.stepFor('building', site, { name: 'Hus C' }, today), made.stepFor('storey', building, { name: 'Plan 5', elevation: '9' }), made.stepFor('spaces', storey, {})]) {
      const out = writeTools.call(cs, /** @type {any} */ (step).tool, /** @type {any} */ (step).args);
      assert.ok(out.ok, /** @type {any} */ (step).tool + ': ' + JSON.stringify(out));
    }
    assert.deepEqual(cs.ops.map((op) => op.tool), ['create_building', 'create_storeys_and_grid', 'create_spaces']);
    assert.equal(cs.ops[1].building, guid(11), 'the storey goes into the building by its GlobalId');
    // And, since core 1.47.0, the new site, the building in a site and the grids.
    for (const step of [made.stepFor('site', project, { name: 'Tomt B' }, all), made.stepFor('building', site, { name: 'Hus D' }, all), made.stepFor('grid', building, { name: 'Stomme', x_count: '4', x_spacing: '6', y_count: '2', y_spacing: '7,2' }, { storeys }), made.stepFor('grid', storey, { x_count: '1', x_spacing: '3', y_count: '1', y_spacing: '3' })]) {
      const out = writeTools.call(cs, /** @type {any} */ (step).tool, /** @type {any} */ (step).args);
      assert.ok(out.ok, /** @type {any} */ (step).tool + ': ' + JSON.stringify(out));
    }
    assert.deepEqual(cs.ops.slice(3).map((op) => op.tool), ['create_site', 'create_building', 'create_grid', 'create_grid']);
    // And, since core 1.49.0, create_spatial: the row's own place where none is given, the project as null.
    const part = made.stepFor('part-IfcBuildingStorey', storey, { name: ' Entresol ', x: '', y: '', elevation: '1,5' });
    assert.deepEqual(part, { tool: 'create_spatial', args: { ifc_class: 'IfcBuildingStorey', parent: guid(13), name: 'Entresol', long_name: null, description: null,
      predefined_type: null, object_type: null, usage_type: null, at: null, elevation: 1.5, rotation: null } });
    const depot = /** @type {any} */ (made.stepFor('spatial-IfcBuilding', project, { name: 'Förråd', x: '5', y: '' }));
    assert.equal(depot.args.parent, null);
    assert.deepEqual(depot.args.at, [5, 0]);
    assert.equal(depot.args.elevation, null);
    assert.equal(/** @type {any} */ (made.stepFor('spatial-IfcBuilding', project, { name: 'A/B' })).error, t('model.edit.building.slash'));
    assert.equal(/** @type {any} */ (made.stepFor('part-IfcSpace', { c: 'IfcSpace', id: 20 }, { name: '' })).error, t('model.structure.new.noname'));
    assert.equal(/** @type {any} */ (made.stepFor('part-IfcSpace', { c: 'IfcSpace', id: 20 }, { name: 'S', elevation: 'hög' })).error, t('model.structure.new.number'));
    for (const step of [part, depot]) assert.ok(writeTools.call(cs, step.tool, step.args).ok, step.tool);
    assert.deepEqual(cs.ops.slice(7).map((op) => op.ifc_class), ['IfcBuildingStorey', 'IfcBuilding']);
  });

  test('structure Ny … in the other structures (PLAN 27 c): a whole\'s parts, an assembly of the marked, a zone\'s and a system\'s members, and a facility part\'s type, usage and turn, each step as writeTools.call takes it', async (assert) => {
    const all = { has: () => true, takes: () => true };
    const ids = (c, schema, structure, n) => made.choicesFor({ c, n }, Object.assign({ schema, sites: 1, structure }, all)).map((x) => x.id);
    // Element composition (strukturerna.md 3): a railing along a stair, a member, beam, column, plate, element part or fastener
    // where the rules allow it in the whole, a roof's slab and a stair's or ramp's landing, and in Sammansättning the marked as parts.
    const ALL_PARTS = ['element-IfcMember', 'element-IfcBeam', 'element-IfcColumn', 'element-IfcPlate', 'element-IfcBuildingElementPart', 'element-IfcMechanicalFastener'];
    assert.deepEqual(ids('IfcStair', 'IFC2X3'), ['railing', 'landing'], 'a stair: a railing along it and a landing');
    assert.deepEqual(ids('IfcElementAssembly', 'IFC4'), ALL_PARTS, 'an assembly holds any element');
    assert.deepEqual(ids('IfcCurtainWall', 'IFC4'), ['element-IfcMember', 'element-IfcPlate'], 'a curtain wall its members and plates');
    assert.deepEqual(ids('IfcWall', 'IFC4X3'), [], 'a wall offers parts only in Sammansättning, not on every wall in the spatial structure');
    assert.deepEqual(ids('IfcWall', 'IFC4X3', 'assemblies'), ['element-IfcMember', 'element-IfcBuildingElementPart', 'element-IfcMechanicalFastener', 'join'], 'IFC 4.3: a wall\'s members, parts and fasteners');
    assert.deepEqual(ids('IfcWall', 'IFC4', 'assemblies'), [], 'IFC4: only IfcWallElementedCase, not even the marked as parts');
    assert.deepEqual(ids('IfcWallElementedCase', 'IFC4', 'assemblies'), ['element-IfcMember', 'element-IfcBuildingElementPart', 'element-IfcMechanicalFastener', 'join'], 'IfcWallElementedCase');
    assert.deepEqual(ids('IfcSlab', 'IFC4X3', 'assemblies'), ['element-IfcBeam', 'element-IfcPlate', 'element-IfcBuildingElementPart', 'join'], 'IFC 4.3: a slab\'s beams, plates and parts');
    assert.deepEqual(ids('IfcRoof', 'IFC4', 'assemblies'), ['roofslab', 'join'], 'a roof\'s slabs (create_slab part_of, catalogue 1.45.0)');
    assert.deepEqual(ids('IfcRamp', 'IFC4', 'assemblies'), ['landing', 'join'], 'a ramp\'s landing');
    assert.deepEqual(ids('IfcBuildingStorey', 'IFC4', 'assemblies'), [], 'nothing spatial in Sammansättning');
    assert.deepEqual(made.choicesFor({ c: 'IfcStair' }, { schema: 'IFC4', has: (n) => n !== 'create_element' && n !== 'create_slab' }), [], 'not without create_element and create_slab');
    // Zones and systems (strukturerna.md 6): a spatial zone in a spatial zone, the marked into a zone or a system by its name.
    assert.deepEqual(ids('IfcZone', 'IFC4', 'zones', 'Lgh 1'), ['members-zone', 'group-IfcZone']);
    assert.deepEqual(ids('IfcZone', 'IFC4', 'zones'), ['group-IfcZone'], 'set_group finds a zone by its name, so not one without; create_group goes by its id');
    assert.deepEqual(ids('IfcSpatialZone', 'IFC4X3', 'zones'), ['part-IfcSpatialZone'], 'IFC 4.3: a spatial zone in a spatial zone');
    assert.deepEqual(ids('IfcSpatialZone', 'IFC4', 'zones'), [], 'not in IFC4');
    assert.deepEqual(ids('IfcDistributionSystem', 'IFC4', 'systems', 'VS1'), ['members-system', 'group-IfcDistributionSystem', 'group-IfcDistributionCircuit']);
    assert.deepEqual(ids('IfcBuiltSystem', 'IFC4X3', 'systems', 'Stomme'), ['members-system'], 'IfcBuiltSystem');
    assert.deepEqual(ids('IfcZone', 'IFC4', 'spatial', 'Lgh 1'), [], 'a zone\'s members only in Zoner');
    assert.deepEqual(made.choicesFor({ c: 'IfcZone', n: 'Z' }, { schema: 'IFC4', structure: 'zones', has: (n) => n !== 'set_group' && n !== 'create_group' }), [], 'not without set_group and create_group');
    for (const st of ['groups', 'ports', 'nesting', 'types']) {
      assert.deepEqual(ids('IfcGroup', 'IFC4', st, 'G').concat(ids('IfcBuildingStorey', 'IFC4', st)), [], st + ': nothing the core makes');
      assert.deepEqual(ids('IfcDuctSegment', 'IFC4', st), st === 'ports' || st === 'nesting' ? ['port'] : [], st + ': a port on a duct where ports stand');
    }
    for (const id of ['railing', 'assembly', 'members-zone', 'members-system', 'port', 'connect', 'join', 'roofslab', 'landing'].concat(made.PARTS.map(([c]) => 'element-' + c), made.GROUPS.map(([c]) => 'group-' + c))) {
      const w = made.wordsOf(id);
      assert.ok(!/^model\./.test(w.label) && !/^model\./.test(w.tip) && !/^model\./.test(t('model.structure.new.' + id.replace(/-/g, '.') + '.title', { name: 'X' })), id + ' has words');
    }
    for (const x of made.USAGE) assert.ok(!/^model\./.test(t('model.structure.new.usage.' + x)), x + ' has words');
    assert.deepEqual(made.USAGE, ['LATERAL', 'LONGITUDINAL', 'REGION', 'VERTICAL'], 'IfcFacilityUsageEnum as the catalogue has it, the person\'s choice');

    // The hand-written model's trees: the assembly Takstol on Plan 1 and the system Ventilation.
    const r = await step.structures(bytes(MODEL));
    const o = (structure) => Object.assign({ schema: r.schema, sites: 1, structure }, all);
    const spatialTree = ms.treeOf(r, 'spatial');
    assert.deepEqual(made.choicesFor(find(spatialTree, 'Takstol'), o('spatial')).map((x) => x.id), ALL_PARTS, 'Takstol in the spatial structure');
    assert.deepEqual(made.choicesFor(find(ms.treeOf(r, 'assemblies'), 'Takstol'), o('assemblies')).map((x) => x.id), ALL_PARTS.concat(['join']), 'and in Sammansättning, with the marked as parts');
    assert.deepEqual(made.choicesFor(find(ms.treeOf(r, 'systems'), 'Ventilation'), o('systems')).map((x) => x.id), ['members-system', 'group-IfcDistributionSystem', 'group-IfcDistributionCircuit'], 'Ventilation in Systems');
    const plan1 = find(spatialTree, 'Plan 1');
    assert.ok(made.choicesFor(plan1, o('spatial')).some((x) => x.id === 'assembly'), 'an assembly on Plan 1');

    // The steps, checked, and taken by the write tools.
    // The marked as model-view gives them: the tree's records by their STEP ids.
    const node = (id) => Object.assign({}, r.nodes[id], { id });
    const wallA = node(30); const wallB = node(31); const room = node(15); const duct = node(81);
    const asm = made.stepFor('assembly', plan1, { name: 'Ram', kind: 'TRUSS' }, { marked: [wallA, wallB, room, duct], schema: 'IFC4' });
    assert.deepEqual(asm, { tool: 'create_assembly', args: { ids: [guid(30), guid(31)], name: 'Ram', predefined_type: 'TRUSS', object_type: null, type_name: null } }, 'the marked elements standing on Plan 1, not the room or a duct elsewhere');
    assert.equal(/** @type {any} */ (made.stepFor('assembly', plan1, {}, { marked: [room] })).error, t('model.structure.new.assembly.none', { name: 'Plan 1' }), 'none marked there');
    assert.equal(/** @type {any} */ (made.stepFor('assembly', plan1, { kind: 'USERDEFINED' }, { marked: [wallA] })).error, t('model.structure.new.objecttype'), 'an own kind in words');
    const stair = { c: 'IfcStair', id: 90, g: guid(90), n: 'Trappa' };
    const rail = made.stepFor('railing', stair, { sides: 'left', height: '0,9', predefined: 'HANDRAIL' });
    assert.deepEqual(rail, { tool: 'create_element', args: { ifc_class: 'IfcRailing', storey: null, predefined_type: 'HANDRAIL', object_type: null, name: null, at: null, z: null, rotation: null,
      shape: null, stair: null, part_of: guid(90), host: null, railing: { path: null, sides: 'left', inset: null, height: 0.9, rail: null, spacing: null, panel: null } } }, 'along the stair, a part of it');
    assert.ok(/** @type {any} */ (made.stepFor('railing', stair, { height: '0' })).error, 'a height above zero');
    const truss = { c: 'IfcElementAssembly', id: 34, g: guid(34), n: 'Takstol' };
    const beam = made.stepFor('element-IfcBeam', truss, { name: 'Bjälke', section_x: '0,09', section_y: '0.27', length: '4', x: '1', y: '2', z: '2.5', rotation: '90' });
    assert.deepEqual(beam, { tool: 'create_element', args: { ifc_class: 'IfcBeam', storey: null, predefined_type: null, object_type: null, name: 'Bjälke', at: [1, 2], z: 2.5, rotation: 90,
      shape: { profile: 'rectangle', x: 0.09, y: 0.27, depth: 4, along: 'x' }, stair: null, part_of: guid(34), host: null } }, 'a beam lying in the truss');
    const post = /** @type {any} */ (made.stepFor('element-IfcColumn', truss, { section_x: '0.2', section_y: '0.2', length: '3', x: '0', y: '0', z: '0', rotation: '0' }));
    assert.equal(post.args.shape.along, 'z', 'a column stands');
    assert.equal(/** @type {any} */ (made.stepFor('element-IfcMember', truss, { section_x: '', section_y: '0.1', length: '2' })).error, t('model.structure.new.number'), 'its section in metres');
    const zone = { c: 'IfcZone', id: 95, g: guid(95), n: 'Lgh 1' };
    assert.deepEqual(made.stepFor('members-zone', zone, {}, { marked: [room, wallA, zone], schema: 'IFC4' }),
      { tool: 'set_group', args: { kind: 'zone', name: 'Lgh 1', ids: [guid(15)], predefined_type: null, long_name: null } }, 'the marked room into the zone, not the wall or the zone itself');
    assert.equal(/** @type {any} */ (made.stepFor('members-zone', zone, {}, { marked: [wallA] })).error, t('model.structure.new.members.zone.none', { name: 'Lgh 1' }));
    const system = { c: 'IfcDistributionSystem', id: 80, g: guid(80), n: 'Ventilation' };
    assert.deepEqual(made.stepFor('members-system', system, {}, { marked: [duct, room] }),
      { tool: 'set_group', args: { kind: 'system', name: 'Ventilation', ids: [guid(81)], predefined_type: null, long_name: null } }, 'the marked duct into the system, not the room');
    // A facility part's PredefinedType, UsageType and turn (core 1.49.0's create_spatial), USERDEFINED with its kind in words.
    const road = { c: 'IfcRoad', id: 5, g: guid(5), n: 'Väg 1' };
    const lane = made.stepFor('spatial-IfcRoadPart', road, { name: 'Körbana', predefined: 'carriageway', usage: 'LONGITUDINAL', rotation: '90', x: '', y: '', elevation: '' });
    assert.deepEqual(lane, { tool: 'create_spatial', args: { ifc_class: 'IfcRoadPart', parent: guid(5), name: 'Körbana', long_name: null, description: null,
      predefined_type: 'CARRIAGEWAY', object_type: null, usage_type: 'LONGITUDINAL', at: null, elevation: null, rotation: 90 } });
    assert.equal(/** @type {any} */ (made.stepFor('spatial-IfcRoadPart', road, { name: 'D', predefined: 'USERDEFINED' })).error, t('model.structure.new.objecttype'));
    assert.equal(/** @type {any} */ (made.stepFor('spatial-IfcRoadPart', road, { name: 'D', predefined: 'USERDEFINED', object_type: 'Busskörfält' })).args.object_type, 'Busskörfält');
    assert.equal(/** @type {any} */ (made.stepFor('part-IfcRoad', road, { name: 'Väg 1a', usage: 'REGION' })).args.usage_type, null, 'a usage type only for a facility part');
    assert.equal(/** @type {any} */ (made.stepFor('spatial-IfcRoadPart', road, { name: 'D', rotation: 'tvärs' })).error, t('model.structure.new.number'));
    // The PredefinedType's values from IFClite's tables as data/ids-lint reduces them, NOTDEFINED left to the empty choice.
    const tables = { IFC4X3: { entities: { IFCROADPART: { n: 'IfcRoadPart', a: [], p: ['CARRIAGEWAY', 'SHOULDER', 'USERDEFINED', 'NOTDEFINED'] }, IFCFACILITY: { n: 'IfcFacility', a: [], p: null } } } };
    assert.deepEqual(made.typesIn(tables, 'IFC4X3', 'IfcRoadPart'), ['CARRIAGEWAY', 'SHOULDER', 'USERDEFINED']);
    assert.equal(made.typesIn(tables, 'IFC4X3', 'IfcFacility'), null, 'a class without a PredefinedType');
    assert.equal(made.typesIn(tables, 'IFC4', 'IfcRoadPart'), null, 'a schema the tables lack');
    const cs = writeTools.create('structure-new-c');
    for (const s of [asm, rail, beam, post, made.stepFor('members-zone', zone, {}, { marked: [room] }), made.stepFor('members-system', system, {}, { marked: [duct] }), lane]) {
      const out = writeTools.call(cs, /** @type {any} */ (s).tool, /** @type {any} */ (s).args);
      assert.ok(out.ok, /** @type {any} */ (s).tool + ': ' + JSON.stringify(out));
    }
    assert.deepEqual(cs.ops.map((op) => op.tool), ['create_assembly', 'create_element', 'create_element', 'create_element', 'set_group', 'set_group', 'create_spatial']);
    assert.deepEqual([cs.ops[1].railing.sides, cs.ops[1].railing.path, cs.ops[1].part_of], ['left', null, guid(90)], 'the railing along the stair, by its GlobalId');
    assert.deepEqual([cs.ops[6].predefined_type, cs.ops[6].usage_type, cs.ops[6].rotation], ['CARRIAGEWAY', 'LONGITUDINAL', 90]);
  });

  test('structure Ny … with catalogue 1.45.0 (PLAN 27 c): zones and systems for a building or storey and in a zone or system, ports, connections, the marked as a whole\'s parts, roof slabs and landings, each only where IFC allows it and each step as writeTools.call takes it', async (assert) => {
    const all = { has: () => true, takes: () => true };
    const ids = (c, schema, structure, n) => made.choicesFor({ c, n }, Object.assign({ schema, sites: 1, structure }, all)).map((x) => x.id);
    const groups = (c, schema, structure, n) => ids(c, schema, structure, n).filter((x) => /^group-/.test(x));
    // Groups that serve a building or storey: IFC 4.3 references them as the rules have it; IFC4's IfcRelServicesBuildings relates a
    // system, which a zone is there; IFC2X3's a system only (its zone is no system).
    assert.deepEqual(groups('IfcBuilding', 'IFC4X3_ADD2', 'spatial'), ['group-IfcZone', 'group-IfcSystem', 'group-IfcDistributionSystem', 'group-IfcBuiltSystem'], 'IFC 4.3: IfcBuiltSystem, not the deprecated IfcBuildingSystem');
    assert.deepEqual(groups('IfcBuildingStorey', 'IFC4', 'spatial'), ['group-IfcZone', 'group-IfcSystem', 'group-IfcDistributionSystem', 'group-IfcBuildingSystem'], 'IFC4');
    assert.deepEqual(groups('IfcBuildingStorey', 'IFC2X3', 'spatial'), ['group-IfcSystem'], 'IFC2X3: a system only');
    assert.deepEqual(groups('IfcSite', 'IFC4', 'spatial').concat(groups('IfcSpace', 'IFC4X3', 'spatial'), groups('IfcProject', 'IFC4', 'spatial')), [], 'not under a site, a space or the project');
    assert.deepEqual(groups('IfcBuilding', 'IFC4', 'spatial').map((id) => made.choicesFor({ c: 'IfcBuilding' }, { schema: 'IFC4', sites: 1, has: all.has, takes: all.takes }).find((x) => x.id === id).relationship), ['references', 'references', 'references', 'references']);
    assert.deepEqual(made.choicesFor({ c: 'IfcBuilding' }, { schema: 'IFC4', sites: 1, has: (n) => n !== 'create_group' }).filter((x) => /^group-/.test(x.id)), [], 'not without create_group');
    // In a group: a zone in a zone (a member), a distribution system or circuit in a distribution system (a part); nothing else.
    assert.deepEqual(groups('IfcZone', 'IFC2X3', 'zones', 'Lgh 1'), ['group-IfcZone'], 'a zone in a zone in every schema');
    assert.deepEqual(groups('IfcDistributionSystem', 'IFC4X3', 'systems', 'VS1'), ['group-IfcDistributionSystem', 'group-IfcDistributionCircuit']);
    assert.deepEqual(groups('IfcDistributionCircuit', 'IFC4', 'systems', 'K1').concat(groups('IfcSystem', 'IFC4', 'systems', 'S'), groups('IfcBuiltSystem', 'IFC4X3', 'systems', 'B')), [], 'nothing in a circuit, a plain system or a built system');
    assert.deepEqual(groups('IfcSpatialZone', 'IFC4X3', 'zones').concat(groups('IfcGroup', 'IFC4', 'groups', 'G')), [], 'nor in a spatial zone or a plain group');
    // A port on a distribution element and a connection from a port, where they stand: Systems, Nesting and (elements only) Ports.
    for (const st of ['systems', 'nesting', 'ports']) assert.deepEqual(ids('IfcPipeSegment', 'IFC4', st).concat(ids('IfcSanitaryTerminal', 'IFC2X3', st)), ['port', 'port'], st + ': a port on a pipe or a terminal');
    assert.deepEqual(ids('IfcDistributionPort', 'IFC4', 'nesting').concat(ids('IFCDISTRIBUTIONPORT', 'IFC4X3', 'systems'), ids('IfcPort', 'IFC2X3', 'nesting')), ['connect', 'connect', 'connect'], 'a port connected, its class in any case');
    assert.deepEqual(ids('IfcDistributionPort', 'IFC4', 'ports').concat(ids('IfcPipeSegment', 'IFC4', 'spatial'), ids('IfcWall', 'IFC4', 'nesting'), ids('IfcWall', 'IFC4', 'systems')), [], 'not in the spatial structure (every pipe would carry the button), nor on a wall');
    assert.deepEqual(made.choicesFor({ c: 'IfcPipeSegment' }, { schema: 'IFC4', structure: 'nesting', has: (n) => n !== 'create_port' }).concat(made.choicesFor({ c: 'IfcDistributionPort' }, { schema: 'IFC4', structure: 'nesting', has: (n) => n !== 'connect_ports' })), [], 'not without create_port or connect_ports');
    assert.deepEqual(made.choicesFor({ c: 'IfcRoof' }, { schema: 'IFC4', structure: 'spatial', has: all.has }).map((x) => x.id), [], 'a roof\'s slab in Sammansättning only');

    // The hand-written model: Kanal 1 with its port P1, which connects to P2 on Kanal 2; Takstol with Överram and Underram.
    const r = await step.structures(bytes(MODEL));
    const o = (structure) => Object.assign({ schema: r.schema, sites: 1, structure }, all);
    const nesting = ms.treeOf(r, 'nesting');
    assert.deepEqual(made.choicesFor(find(nesting, 'Kanal 1'), o('nesting')).map((x) => x.id), ['port'], 'a port on Kanal 1');
    assert.deepEqual(made.choicesFor(find(nesting, 'P1'), o('nesting')).map((x) => x.id), ['connect'], 'P1 connected');
    assert.deepEqual(made.choicesFor(find(ms.treeOf(r, 'ports'), 'Kanal 1'), o('ports')).map((x) => x.id), ['port'], 'in Portar');
    assert.deepEqual(made.choicesFor(find(ms.treeOf(r, 'systems'), 'Kanal 2'), o('systems')).map((x) => x.id), ['port'], 'and in Systems');
    const ports = made.portsOf(r);
    assert.deepEqual(ports.map(({ id, g, n, owner, on }) => ({ id, g, n, owner, on })), [{ id: 84, g: guid(84), n: 'P1', owner: 81, on: 'Kanal 1' }, { id: 85, g: guid(85), n: 'P2', owner: 82, on: 'Kanal 2' }], 'the model\'s ports and their elements');
    assert.deepEqual(made.portsOf(null), []);

    // The steps.
    const node = (id) => Object.assign({}, r.nodes[id], { id });
    const storey = node(13); const room = node(15); const wallA = node(30); const door = node(32); const duct = node(81); const p1 = node(84);
    const zone = { c: 'IfcZone', id: 95, g: guid(95), n: 'Lgh 1' };
    const flat = made.stepFor('group-IfcZone', storey, { name: ' Lgh 1 ', long_name: 'Två rum' }, { marked: [room, wallA, storey], schema: 'IFC4' });
    assert.deepEqual(flat, { tool: 'create_group', args: { ifc_class: 'IfcZone', name: 'Lgh 1', description: null, object_type: null, long_name: 'Två rum', predefined_type: null,
      ids: [guid(15)], parent: null, spatial: guid(13), origin_port: null } }, 'a zone of the marked room, serving the storey');
    const bedroom = /** @type {any} */ (made.stepFor('group-IfcZone', zone, { name: 'Lgh 1 sovdel' }, { marked: [room, zone], schema: 'IFC4' }));
    assert.deepEqual([bedroom.args.parent, bedroom.args.spatial, bedroom.args.ids], [guid(95), null, [guid(15)]], 'a zone in the zone, not the zone itself a member');
    const vent = /** @type {any} */ (made.stepFor('group-IfcDistributionSystem', node(80), { name: 'VS1 norr', predefined: 'ventilation' }, { marked: [duct, wallA, room], schema: 'IFC4' }));
    assert.deepEqual([vent.args.parent, vent.args.ids, vent.args.predefined_type], [guid(80), [guid(81)], 'VENTILATION'], 'a part system of Ventilation with the duct, not the wall or the room');
    const frame = /** @type {any} */ (made.stepFor('group-IfcBuildingSystem', storey, { name: 'Stomme' }, { marked: [wallA, duct], schema: 'IFC4' }));
    assert.deepEqual([frame.args.ids, frame.args.spatial], [[guid(30)], guid(13)], 'a building system of the wall, not the duct');
    assert.equal(/** @type {any} */ (made.stepFor('group-IfcSystem', storey, { name: 'El' }, { marked: [], schema: 'IFC4' })).args.ids, null, 'IFC4: a group without members');
    assert.equal(/** @type {any} */ (made.stepFor('group-IfcSystem', storey, { name: 'El' }, { marked: [], schema: 'IFC2X3' })).error, t('model.structure.new.group.members'), 'IFC2X3: a group has members');
    assert.equal(/** @type {any} */ (made.stepFor('group-IfcZone', zone, { name: 'Z', long_name: 'L' }, { marked: [room], schema: 'IFC2X3' })).args.long_name, null, 'IFC2X3\'s zone has no LongName');
    assert.equal(/** @type {any} */ (made.stepFor('group-IfcZone', storey, { name: '' }, { schema: 'IFC4' })).error, t('model.structure.new.noname'));
    assert.equal(/** @type {any} */ (made.stepFor('group-IfcDistributionSystem', storey, { name: 'D', predefined: 'USERDEFINED' }, { schema: 'IFC4' })).error, t('model.structure.new.objecttype'));
    const out = made.stepFor('port', duct, { name: ' Ut ', flow: 'SOURCE', predefined: 'duct', system_type: 'ventilation', x: '', y: '', z: '' });
    assert.deepEqual(out, { tool: 'create_port', args: { element: guid(81), name: 'Ut', flow_direction: 'SOURCE', predefined_type: 'DUCT', system_type: 'VENTILATION', object_type: null, at: null } }, 'a port at the element\'s origin');
    assert.deepEqual(/** @type {any} */ (made.stepFor('port', duct, { name: 'In', flow: 'UP', x: '0,2' })).args.at, [0.2, 0, 0], 'a place in the element\'s coordinates, an unknown flow left out');
    assert.equal(/** @type {any} */ (made.stepFor('port', duct, { name: 'In', flow: 'UP' })).args.flow_direction, null);
    assert.equal(/** @type {any} */ (made.stepFor('port', duct, { name: '' })).error, t('model.structure.new.noname'));
    assert.equal(/** @type {any} */ (made.stepFor('port', duct, { name: 'P', z: 'högt' })).error, t('model.structure.new.number'));
    assert.equal(/** @type {any} */ (made.stepFor('connect', p1, { other: '85' }, { ports })).error, t('model.structure.new.connect.none'), 'P1 and P2 are connected already (G368)');
    const free = ports.map((/** @type {any} */ p) => Object.assign({}, p, { joined: undefined })); const link = made.stepFor('connect', p1, { other: '85' }, { ports: free });
    assert.deepEqual(link, { tool: 'connect_ports', args: { port: guid(84), other: guid(85), realizing_element: null, remove: null } }, 'P1 to P2');
    assert.equal(/** @type {any} */ (made.stepFor('connect', p1, { other: '84' }, { ports: free })).error, t('model.structure.new.connect.none'), 'not to itself');
    assert.equal(/** @type {any} */ (made.stepFor('connect', p1, { other: '86' }, { ports: free.concat([{ id: 86, g: guid(86), n: 'P3', owner: 81, on: 'Kanal 1' }]) })).error, t('model.structure.new.connect.none'), 'not to a port on its own element');
    const truss = find(ms.treeOf(r, 'assemblies'), 'Takstol');
    const join = made.stepFor('join', truss, {}, { marked: [wallA, node(35), room, truss], schema: 'IFC4' });
    assert.deepEqual(join, { tool: 'add_to_assembly', args: { whole: guid(34), ids: [guid(30)] } }, 'the wall, not a part it has, the room or itself');
    assert.equal(/** @type {any} */ (made.stepFor('join', truss, {}, { marked: [node(35)], schema: 'IFC4' })).error, t('model.structure.new.join.there', { names: node(35).n, name: 'Takstol' }), 'a part it has already');
    const roof = { c: 'IfcRoof', id: 96, g: guid(96), n: 'Tak' };
    const slabs = [{ c: 'IfcSlab', id: 97, g: guid(97), x: 1 }, { c: 'IfcSlabStandardCase', id: 98, g: guid(98), x: 1 }];
    assert.deepEqual(/** @type {any} */ (made.stepFor('join', roof, {}, { marked: slabs.concat([wallA, door]), schema: 'IFC4' })).args.ids, [guid(97), guid(98)], 'a roof\'s parts are slabs');
    const roofSlab = made.stepFor('roofslab', roof, { name: 'Takfall', x: '1', y: '2', width: '4', length: '6,5', thickness: '0.25' });
    assert.deepEqual(roofSlab, { tool: 'create_slab', args: { storey: null, outline: [[1, 2], [5, 2], [5, 8.5], [1, 8.5]], thickness: 0.25, name: 'Takfall', type: null, load_bearing: null, status: null, part_of: guid(96) } });
    // G361: a height over the storey, and a slope for the roof slab.
    const steep = /** @type {any} */ (made.stepFor('roofslab', roof, { x: '0', y: '0', width: '4', length: '6', thickness: '0.25', top: '2,7', angle: '27', toward: '180' }));
    assert.deepEqual([steep.args.top, steep.args.slope], [2.7, { direction: 180, angle: 27, rise: null, at: null }]);
    assert.ok(writeTools.call(writeTools.create('g361'), 'create_slab', steep.args).ok, 'the write tools take it');
    assert.equal(/** @type {any} */ (made.stepFor('roofslab', roof, { width: '4', length: '6', thickness: '0.25', angle: '-3' })).error, t('model.structure.new.number'));
    assert.equal(/** @type {any} */ (made.stepFor('landing', { c: 'IfcStair', id: 90, g: guid(90) }, { width: '1', length: '1', thickness: '0.2', top: '1.35' })).args.top, 1.35);
    // G362: a wall is no part of a roof: said with what is.
    const unfit = /** @type {any} */ (made.stepFor('join', roof, {}, { marked: [wallA], schema: 'IFC4' })).error;
    assert.ok(unfit.includes(wallA.n) && unfit.includes('IfcSlab') && unfit !== t('model.structure.new.join.none', { name: 'Tak' }), unfit);
    assert.equal(/** @type {any} */ (made.stepFor('join', roof, {}, { marked: [], schema: 'IFC4' })).error, t('model.structure.new.join.none', { name: 'Tak' }));
    const landing = /** @type {any} */ (made.stepFor('landing', { c: 'IfcStair', id: 90, g: guid(90), n: 'Trappa' }, { width: '1.2', length: '1.2', thickness: '0.2' }));
    assert.deepEqual([landing.args.part_of, landing.args.name], [guid(90), null]);
    assert.equal(/** @type {any} */ (made.stepFor('landing', roof, { width: '0', length: '1', thickness: '0.2' })).error, t('model.structure.new.number'));
    const plate = /** @type {any} */ (made.stepFor('element-IfcPlate', truss, { section_x: '1,2', section_y: '0.012', length: '2.4', x: '0', y: '0', z: '0', rotation: '0' }));
    const bolt = /** @type {any} */ (made.stepFor('element-IfcMechanicalFastener', truss, { section_x: '0.016', section_y: '0.016', length: '0.2', x: '1', y: '0', z: '1', rotation: '0' }));
    assert.deepEqual([plate.args.ifc_class, plate.args.shape.along, bolt.args.ifc_class, bolt.args.shape.along, bolt.args.part_of], ['IfcPlate', 'z', 'IfcMechanicalFastener', 'x', guid(34)]);
    // The write tools take them as the forms make them, and describe each.
    const cs = writeTools.create('structure-new-1-45');
    const steps = [flat, bedroom, vent, frame, out, link, join, roofSlab, landing, plate, bolt];
    for (const x of steps) {
      const res = writeTools.call(cs, /** @type {any} */ (x).tool, /** @type {any} */ (x).args);
      assert.ok(res.ok, /** @type {any} */ (x).tool + ': ' + JSON.stringify(res));
    }
    assert.deepEqual(cs.ops.map((op) => op.tool), ['create_group', 'create_group', 'create_group', 'create_group', 'create_port', 'connect_ports', 'add_to_assembly', 'create_slab', 'create_slab', 'create_element', 'create_element']);
    for (const op of cs.ops) { const line = writeTools.describe(op); assert.ok(line && !/\{\w+\}/.test(line) && !line.includes('ai.change.'), 'described: ' + line); }
  });

  test('structure Ny … forms with catalogue 1.45.0: a zone\'s name, long name and members, a port\'s flow, a connection\'s other port and Lägg till\'s step, every button with its tip', async (assert) => {
    if (typeof document === 'undefined') return 'skipped: no DOM';
    D.require('ui/components');
    const added = [];
    const add = (tool, args) => { added.push({ tool, args }); return { ok: true }; };
    const storey = { c: 'IfcBuildingStorey', id: 13, g: guid(13), n: 'Plan 1', children: [] };
    const room = { c: 'IfcSpace', id: 15, g: guid(15), n: '101', s: 1 };
    const zoneForm = made.create({ choice: 'group-IfcZone', row: storey, schema: 'IFC4', marked: () => [room], add, predefined: () => Promise.resolve(null) });
    document.body.appendChild(zoneForm.el);
    try {
      const under = made.create({ choice: 'part-IfcBuilding', row: { c: 'IfcBuilding', id: 12, g: guid(12), n: 'Hus', children: [] }, schema: 'IFC4', marked: () => [], add, predefined: () => Promise.resolve(null) });
      const headed = under.el.querySelector('h4').textContent; under.destroy(); assert.ok(headed.includes('Hus') && !headed.includes('…'), 'the menu\'s dots are not in the heading (G540): ' + headed);
      assert.ok(zoneForm.el.querySelector('[data-structure-new-field="long_name"]'), 'IFC4\'s zone has a long name');
      // Each field on a line of its own, the labels and the boxes in the same columns.
      document.body.append(zoneForm.el);
      const boxes = ['name', 'long_name'].map((k) => zoneForm.el.querySelector(`[data-structure-new-field="${k}"] .dm-field`).getBoundingClientRect());
      assert.ok(boxes[0].width > 0 && Math.abs(boxes[0].left - boxes[1].left) < 1 && Math.abs(boxes[0].width - boxes[1].width) < 1, 'the fields in one column: ' + boxes.map((x) => x.left + '+' + x.width).join(', '));
      assert.equal(zoneForm.el.querySelector('[data-structure-new-taken]').getAttribute('data-structure-new-taken'), '1', 'the marked room');
      assert.deepEqual(Array.from(zoneForm.el.querySelectorAll('dm-button, button')).filter((b) => !(b.getAttribute('title') || b.getAttribute('data-tip') || (b.localName === 'dm-button' && b.querySelector('button[data-tip]')))).map((b) => b.outerHTML.slice(0, 160)), [], 'every button has its tip');
      zoneForm.state.values.name = 'Lgh 1';
      assert.equal(await zoneForm.make(), true);
      assert.deepEqual(added.pop(), { tool: 'create_group', args: { ifc_class: 'IfcZone', name: 'Lgh 1', description: null, object_type: null, long_name: null, predefined_type: null, ids: [guid(15)], parent: null, spatial: guid(13), origin_port: null } });
    } finally { zoneForm.destroy(); }
    const old = made.create({ choice: 'group-IfcZone', row: { c: 'IfcZone', id: 95, g: guid(95), n: 'Lgh 1' }, schema: 'IFC2X3', marked: () => [], add, predefined: () => Promise.resolve(null) });
    try {
      assert.ok(!old.el.querySelector('[data-structure-new-field="long_name"]'), 'IFC2X3\'s zone has none');
      old.state.values.name = 'Z';
      assert.equal(await old.make(), false);
      assert.equal(old.el.querySelector('[data-structure-new-error]').textContent, t('model.structure.new.group.members'), 'IFC2X3: members first');
      const again = /** @type {any} */ (old.el.querySelector('[data-structure-new-field="name"]')); again.value = 'Z2'; again.dispatchEvent(new Event('input')); assert.ok(!old.el.querySelector('[data-structure-new-error]'), 'and the refusal goes with the next change');
    } finally { old.destroy(); }
    const duct = { c: 'IfcDuctSegment', id: 81, g: guid(81), n: 'Kanal 1', x: 1 };
    const portForm = made.create({ choice: 'port', row: duct, schema: 'IFC4', add, predefined: (_s, cls) => Promise.resolve(cls === 'IfcDistributionPort' ? ['DUCT', 'PIPE', 'USERDEFINED'] : ['VENTILATION', 'HEATING', 'USERDEFINED']) });
    document.body.appendChild(portForm.el);
    try {
      assert.ok(portForm.el.querySelector('[data-structure-new-field="flow"]'), 'the flow');
      await waitFor(() => portForm.el.querySelector('[data-structure-new-field="system_type"]'), 3000, 'the system type from the tables');
      Object.assign(portForm.state.values, { name: 'Ut', flow: 'SOURCE', predefined: 'DUCT', system_type: 'VENTILATION' });
      assert.equal(await portForm.make(), true);
      assert.deepEqual(added.pop(), { tool: 'create_port', args: { element: guid(81), name: 'Ut', flow_direction: 'SOURCE', predefined_type: 'DUCT', system_type: 'VENTILATION', object_type: null, at: null } });
    } finally { portForm.destroy(); }
    const ports = [{ id: 84, g: guid(84), n: 'P1', owner: 81, on: 'Kanal 1' }, { id: 85, g: guid(85), n: 'P2', owner: 82, on: 'Kanal 2' }, { id: 86, g: guid(86), n: 'P3', owner: 83, on: 'Don' }];
    const linkForm = made.create({ choice: 'connect', row: { c: 'IfcDistributionPort', id: 84, g: guid(84), n: 'P1' }, schema: 'IFC4', ports: () => ports, add });
    try {
      assert.equal(linkForm.el.querySelector('[data-structure-new-taken]').getAttribute('data-structure-new-taken'), '2', 'the two other ports');
      assert.equal(linkForm.state.values.other, '85', 'the first chosen');
      linkForm.state.values.other = '86';
      assert.equal(await linkForm.make(), true);
      assert.deepEqual(added.pop(), { tool: 'connect_ports', args: { port: guid(84), other: guid(86), realizing_element: null, remove: null } });
    } finally { linkForm.destroy(); }
    // Free ports only, the nearest first, each told from the others by where it is (G368).
    const read = { nodes: { 84: { c: 'IfcDistributionPort', n: 'Port', at: [0, 0, 0] }, 85: { c: 'IfcDistributionPort', n: 'Port', p: 'PIPE', at: [5, 0, 2.5] }, 86: { c: 'IfcDistributionPort', n: 'Port', at: [1, 0, 0] }, 87: { c: 'IfcDistributionPort', n: 'Port', at: [0.1, 0, 0], j: 99 }, 81: { c: 'IfcPipeSegment', n: 'R1' }, 82: { c: 'IfcPipeSegment', n: 'R2' } }, structures: { nesting: [[81, 84], [82, 85], [82, 86], [82, 87]] } };
    const near = made.create({ choice: 'connect', row: { c: 'IfcDistributionPort', id: 84, n: 'Port' }, schema: 'IFC4', ports: () => made.portsOf(read), add });
    try {
      const listed = /** @type {any} */ (near.el.querySelector('[data-structure-new-field="other"]')).options.map((/** @type {any} */ x) => x.value); assert.deepEqual(listed, ['86', '85']);
      const words = made.portsOf(read).map(made.portLabel); assert.equal(new Set(words).size, 4); assert.ok(words[1].includes(t('model.structure.predefined.IfcDistributionPort.PIPE')) && words[1].includes(D.require('ui/i18n').formatNumber(2.5)), words[1]);
    } finally { near.destroy(); }
    const alone = made.create({ choice: 'connect', row: { c: 'IfcDistributionPort', id: 84, g: guid(84), n: 'P1' }, schema: 'IFC4', ports: () => ports.slice(0, 1), add });
    try {
      assert.equal(alone.el.querySelector('[data-structure-new-taken]').getAttribute('data-structure-new-taken'), '0', 'no other port');
      assert.equal(await alone.make(), false);
    } finally { alone.destroy(); }
    return 'ok';
  });
  test('structure: a whole with neither a place nor a form of its own is an element of the table and of the structure (P-2501)', async (assert) => {
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }); const storey = (/^#(\d+)\s*=\s*IFCBUILDINGSTOREY\(/m.exec(text) || [])[1]; const walls = Array.from(text.matchAll(/^#(\d+)\s*=\s*IFCWALL\w*\(/gm)).map((x) => x[1]); assert.ok(storey && walls.length >= 2);
    const g = (/** @type {number} */ n) => '0Enhet' + String(n).padStart(16, '0'); const end = text.lastIndexOf('ENDSEC;');
    const rows = [`#95001=IFCELEMENTASSEMBLY('${g(1)}',$,'Badrumsenhet',$,$,$,$,$,.FACTORY.,.NOTDEFINED.);`, `#95002=IFCRELAGGREGATES('${g(2)}',$,$,$,#95001,(#${walls[0]}));`, `#95003=IFCRELCONTAINEDINSPATIALSTRUCTURE('${g(3)}',$,$,$,(#95001),#${storey});`, `#95004=IFCTASK('${g(4)}',$,'Montage',$,$,$,$,$,$,.F.,$,$,$);`];
    const ds = await D.require('io/import').run(new File([text.slice(0, end) + rows.join('\n') + '\n' + text.slice(end)], 'enhet.ifc'), { format: 'model' }, null, 'Enheten');
    try {
      const got = await D.require('data/model').rowsOf(ds.id, `select typ, namn, vaning from data where guid in ('${g(1)}', '${g(4)}')`);
      assert.equal(got.length, 1, 'the assembly, and not the task: ' + JSON.stringify(got)); assert.deepEqual([got[0].typ, got[0].namn], ['IfcElementAssembly', 'Badrumsenhet']); assert.ok(got[0].vaning, 'on its storey: ' + JSON.stringify(got));
    } finally { await D.require('data/datasets').remove(ds.id); }
    return 'ok';
  });

})();

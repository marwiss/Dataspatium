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
    assert.equal(r.schema, 'IFC2X3');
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
})();

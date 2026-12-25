// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of schedules (K6, analysis/schedule): a definition with the selection as IDS's applicability and the columns as
 * IfcTableColumn's ReferencePath; a door, room and wall schedule of the test house; a schedule saved with its definition in the
 * recipe, counted again with the person's step when the model changes; its CSV, Excel and PDF; the IFC file untouched; and the tool
 * Förteckning in Analysera.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (k, p) => D.t(k, p);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const schedule = () => D.ensure(['model'], () => D.require('analysis/schedule'));
  async function house(options, name) {
    const fixtures = D.require('tests/fixtures/ifc');
    return D.require('io/import').run(fixtures.ifcFile(options), { format: 'model' }, null, name);
  }
  const col = (out, id) => out.columns.findIndex((c) => c.name === id);

  test('schedule: paths are IfcTableColumn\'s ReferencePath, the definition is checked, and values meet IDS\'s', async (assert) => {
    const s = await schedule();
    const p = s.referenceOf(s.parsePath('Pset_DoorCommon.FireRating'));
    assert.equal(p.AttributeIdentifier, 'IsDefinedBy');
    assert.equal(p.InnerReference.TypeIdentifier, 'IfcRelDefinesByProperties');
    assert.deepEqual(p.InnerReference.InnerReference, { TypeIdentifier: 'IfcPropertySet', InstanceName: 'Pset_DoorCommon', AttributeIdentifier: 'HasProperties', InnerReference: { InstanceName: 'FireRating', AttributeIdentifier: 'NominalValue' } });
    assert.equal(s.referenceOf(s.parsePath('Qto_DoorBaseQuantities.Width')).InnerReference.InnerReference.TypeIdentifier, 'IfcElementQuantity');
    for (const text of ['class', 'Name', 'Tag', 'OverallWidth', 'Pset_DoorCommon.FireRating', 'Qto_SpaceBaseQuantities.NetFloorArea', 'type.Name', 'type.Pset_DoorTypeCommon.FireRating', 'storey.Name', 'room.Name', 'room.LongName', 'material.Name', 'material.1.Name', 'material.12.Name', 'classification.Identification', 'classification.Name', 'line.Name', 'line.Station', 'line.From', 'line.To', 'line.Distance', 'line.Side', 'line.Offset', 'line.Height']) {
      assert.equal(s.textOf(s.fromReference(JSON.parse(JSON.stringify(s.referenceOf(s.parsePath(text)))))), text, 'round trip ' + text);
    }
    const said = (key, params) => new RegExp(t(key, params).slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    await assert.throws(() => s.parsePath('storey.Elevation.x'), said('schedule.err.path', { path: 'storey.Elevation.x' }));
    await assert.throws(() => s.normalise({ applicability: [{ entity: {} }], columns: [{ path: 'Name' }] }), said('schedule.err.facet', { n: 1 }));
    await assert.throws(() => s.normalise('{"columns": ['), said('schedule.err.json', { message: '' }));
    await assert.throws(() => s.normalise({ columns: [{ path: 'Name', Unit: 'yard' }] }), said('schedule.err.unit', { unit: 'yard', units: '' }));
    await assert.throws(() => s.normalise({ columns: [{ path: 'Name', Decimals: 7 }] }), said('schedule.err.decimals', { value: '7' }));
    await assert.throws(() => s.parsePath('material.0.Name'), said('schedule.err.path', { path: 'material.0.Name' }));
    assert.deepEqual(s.referenceOf(s.parsePath('material.2.Name')).InnerReference.InnerReference, { ListPositions: [2], InnerReference: { AttributeIdentifier: 'Material', InnerReference: { AttributeIdentifier: 'Name' } } }, 'the layer by IfcReference.ListPositions');
    const def = s.template('doors');
    assert.equal(def.format, 'dataspatium-schedule/1');
    assert.ok(def.columns.every((c) => c.Identifier && c.Name && c.ReferencePath && !c.path), 'kept as IfcTableColumn');
    assert.deepEqual(s.normalise(def), def, 'checking again changes nothing');
    assert.equal(s.compact(def).columns.find((c) => c.Identifier === 'brandklass').path, 'Pset_DoorCommon.FireRating', 'the short form for writing');
    // Identifiers are unique, and never the group count's.
    assert.deepEqual(s.normalise({ columns: [{ Name: 'Antal', path: 'Name' }, { Name: 'Bredd', path: 'Tag' }, { Name: 'Bredd', path: 'Name' }] }).columns.map((c) => c.Identifier), ['antal_2', 'bredd', 'bredd_2']);
    assert.ok(s.matches('EI30', 'EI30') && !s.matches('EI30', 'EI60'));
    assert.ok(s.matches({ enumeration: ['A', 'B'] }, 'B') && s.matches({ pattern: 'EI[0-9]+' }, 'EI60') && !s.matches({ pattern: 'EI' }, 'EI60'), 'restrictions');
    assert.ok(s.matches({ minInclusive: 0.8 }, 0.9) && !s.matches({ maxExclusive: 0.9 }, 0.9), 'bounds');
    assert.ok(s.matches('TRUE', 'true') && s.matches('0.9', 0.9000000001) && s.matches(undefined, 'x') && !s.matches(undefined, null), 'booleans, numbers and existence');
    assert.deepEqual(s.argsOf("'g',#5,$,'D\\X2\\00F6\\X0\\rr',(#1,#2),.T.,2100.,IFCLABEL('x')"), ['g', { r: 5 }, null, 'Dörr', [{ r: 1 }, { r: 2 }], { e: 'T' }, 2100, { t: 'IFCLABEL', v: 'x' }]);
    return 'ok';
  });

  test('schedule: the least and the greatest of very many rows', async (assert) => {
    const s = await D.ensure(['model'], () => D.require('analysis/schedule'));
    const def = { columns: ['a', 'b', 'c'].map((x) => ({ Identifier: x, Name: x, ReferencePath: { TypeIdentifier: 'IfcWall', AttributeIdentifier: 'Name' } })), groupBy: ['a'], totals: { b: 'min', c: 'max' }, sortBy: [], grandTotal: false };
    const out = s.shape(def, Array.from({ length: 300000 }, (_x, i) => ['x', i - 7, i]));
    assert.deepEqual(out.rows[0].slice(0, 3), ['x', -7, 299999]);
    return 'ok';
  });

  test('schedule: the cut list puts studs of a type and a length together, the longest first, with their running metres (P-433)', async (assert) => {
    const s = await D.ensure(['model'], () => D.require('analysis/schedule'));
    const def = s.template('members');
    const out = s.shape(def, [['45x145', 'C24', 2400, 2.4], ['45x145', 'C24', 3000, 3], ['45x145', 'C24', 2400, 2.4], ['45x220', 'C24', 5000, 5]]);
    const names = out.columns.map((c) => c.name); const pick = (r) => ['typ', 'langd', 'antal', 'lopmeter'].map((n) => r[names.indexOf(n)]);
    assert.deepEqual(out.rows.slice(0, 3).map(pick), [['45x145', 3000, 1, 3], ['45x145', 2400, 2, 4.8], ['45x220', 5000, 1, 5]]);
    assert.equal(out.rows.length, 4); assert.equal(out.rows[3][names.indexOf('lopmeter')], 12.8, 'the total');
    return 'ok';
  });

  test('schedule: the cutting plan says which stock lengths to buy, how each is cut and what is left (P-433)', async (assert) => {
    const s = await D.ensure(['model'], () => D.require('analysis/schedule'));
    const { plan } = D.require('analysis/cutting-plan');
    // Two of 2400 with a cut between go in 4804, not in 4800; without a kerf they do.
    assert.deepEqual(plan([2400, 2400], { stock: [4800, 5400], kerf: 4 }).bars, [{ stock: 5400, count: 1, pieces: [{ length: 2400, count: 2 }], waste: 600 }]);
    assert.deepEqual(plan([2400, 2400], { stock: [4800, 5400] }).bars, [{ stock: 4800, count: 1, pieces: [{ length: 2400, count: 2 }], waste: 0 }]);
    // Filling the longest would buy 5400 + 5400; the stock of 2700 leaves nothing.
    assert.deepEqual(plan([2700, 2700, 2700], { stock: [2700, 5000], kerf: 4 }).bars, [{ stock: 2700, count: 3, pieces: [{ length: 2700, count: 1 }], waste: 0 }]);
    // Whatever the pieces are, each is cut once and none of the lengths is overfull.
    const pieces = Array.from({ length: 400 }, (_x, i) => 300 + ((i * 7919) % 4700)); const stock = [5400, 4800, 4200, 3600, 3000]; const got = plan(pieces, { stock, kerf: 4 });
    const cut = []; for (const b of got.bars) { const n = b.pieces.reduce((k, x) => k + x.count, 0); assert.ok(b.pieces.reduce((k, x) => k + x.count * x.length, 0) + 4 * (n - 1) <= b.stock + 1e-6, 'fits'); for (let i = 0; i < b.count; i++) for (const x of b.pieces) for (let j = 0; j < x.count; j++) cut.push(x.length); }
    const up = (a, b) => a - b; assert.deepEqual(cut.sort(up), pieces.slice().sort(up)); assert.deepEqual(got.long, []);
    const def = Object.assign(s.template('cutting'), { cutting: { length: 'langd', stock: [5400, 4800], kerf: 4 } });
    const out = s.shape(s.normalise(s.compact(def)), [['45x145', 'C24', 2400], ['45x145', 'C24', 2400], ['45x145', 'C24', 2400], ['45x145', 'C24', null], ['45x220', 'C24', 6000]]);
    assert.deepEqual(out.columns.map((c) => c.name), ['typ', 'material', 'handelslangd', 'antal', 'kapas_till', 'spill', 'kop', 'spill_summa']);
    const n = (v) => D.require('ui/i18n').formatNumber(v);
    assert.deepEqual(out.rows, [
      ['45x145', 'C24', 5400, 1, `2 × ${n(2400)}`, 600, 5.4, 0.6],
      ['45x145', 'C24', 4800, 1, `1 × ${n(2400)}`, 2400, 4.8, 2.4],
      ['45x145', 'C24', null, null, t('schedule.cutting.nolength', { n: 1 }), null, null, null],
      ['45x220', 'C24', null, null, t('schedule.cutting.long', { pieces: `1 × ${n(6000)}` }), null, null, null],
      [t('schedule.total'), null, null, 2, null, null, 10.2, 3]], JSON.stringify(out.rows));
    for (const cutting of [{ length: 'typ', stock: [5400] }, { length: 'langd', stock: [] }, { length: 'langd', stock: ['x'] }, { length: 'langd', stock: [100], kerf: 100 }]) await assert.throws(() => s.normalise(Object.assign({}, def, { cutting })));
    return 'ok';
  });

  /** Bars and pipes of a file in millimetres: a bar with its own measures, two whose type has them, and pipes in two systems. */
  function domains() {
    const L = []; let n = 100; let k = 0;
    const G = () => ('0domain' + String(++k)).padEnd(22, 'x'); const add = (x) => { L.push(`#${++n}=${x};`); return n; };
    const at = add('IFCCARTESIANPOINT((0.,0.,0.))'); const ax = add(`IFCAXIS2PLACEMENT3D(#${at},$,$)`); const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${ax},$)`);
    const mm = add('IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)'); const mm2 = add('IFCSIUNIT(*,.AREAUNIT.,.MILLI.,.SQUARE_METRE.)'); const units = add(`IFCUNITASSIGNMENT((#${mm},#${mm2}))`);
    const project = add(`IFCPROJECT('${G()}',$,'P',$,$,$,$,(#${ctx}),#${units})`); const place = add(`IFCLOCALPLACEMENT($,#${ax})`);
    const building = add(`IFCBUILDING('${G()}',$,'Hus',$,$,#${place},$,$,.ELEMENT.,$,$,$)`); const storey = add(`IFCBUILDINGSTOREY('${G()}',$,'Plan 1',$,$,#${place},$,$,.ELEMENT.,0.)`);
    add(`IFCRELAGGREGATES('${G()}',$,$,$,#${project},(#${building}))`); add(`IFCRELAGGREGATES('${G()}',$,$,$,#${building},(#${storey}))`);
    const bar = (more) => add(`IFCREINFORCINGBAR('${G()}',$,'Bar',$,$,#${place},$,$,${more})`);
    const own = bar("'B500B',16.,201.,2000.,.MAIN.,.TEXTURED."); const typed = [bar("'B500B',$,$,$,$,$"), bar("'B500B',$,$,$,$,$")];
    const type = add(`IFCREINFORCINGBARTYPE('${G()}',$,'D12',$,$,$,$,$,$,.MAIN.,12.,113.,3000.,.TEXTURED.,$,$)`);
    const list = (ids) => ids.map((x) => '#' + x).join(',');
    add(`IFCRELDEFINESBYTYPE('${G()}',$,$,$,(${list(typed)}),#${type})`);
    const pipe = (d, l) => {
      const id = add(`IFCPIPESEGMENT('${G()}',$,'Pipe',$,$,#${place},$,$,.RIGIDSEGMENT.)`);
      const value = add(`IFCPROPERTYSINGLEVALUE('NominalDiameter',$,IFCPOSITIVELENGTHMEASURE(${d}.),$)`); const ps = add(`IFCPROPERTYSET('${G()}',$,'Pset_PipeSegmentTypeCommon',$,(#${value}))`);
      add(`IFCRELDEFINESBYPROPERTIES('${G()}',$,$,$,(#${id}),#${ps})`);
      const length = add(`IFCQUANTITYLENGTH('Length',$,$,${l}.,$)`); const q = add(`IFCELEMENTQUANTITY('${G()}',$,'Qto_PipeSegmentBaseQuantities',$,$,(#${length}))`);
      add(`IFCRELDEFINESBYPROPERTIES('${G()}',$,$,$,(#${id}),#${q})`);
      return id;
    };
    const pipes = [pipe(22, 1500), pipe(22, 2500), pipe(110, 4000)];
    const group = (line, ids) => { const id = add(line); add(`IFCRELASSIGNSTOGROUP('${G()}',$,$,$,(${list(ids)}),$,#${id})`); };
    group(`IFCDISTRIBUTIONSYSTEM('${G()}',$,'KV1',$,$,$,$)`, pipes.slice(0, 2)); group(`IFCSYSTEM('${G()}',$,'S1',$,$)`, [pipes[2]]); group(`IFCGROUP('${G()}',$,'Etapp 1',$,$)`, pipes);
    add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${G()}',$,$,$,(${list([own, ...typed, ...pipes])}),#${storey})`);
    return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('d.ifc','2026-12-23T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', ...L, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
  }

  /** One bar element per case, each with its body in metres, and the number of bars it holds. */
  function barShapes() {
    const L = []; let n = 100; let k = 0; const G = () => ('0bars' + String(++k)).padEnd(22, 'x'); const add = (x) => { L.push(`#${++n}=${x};`); return n; };
    const at = (p) => add(`IFCCARTESIANPOINT((${p.map((v) => v.toFixed(4)).join(',')}))`); const refs = (ids) => ids.map((x) => '#' + x).join(',');
    const ax = add(`IFCAXIS2PLACEMENT3D(#${at([0, 0, 0])},$,$)`); const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${ax},$)`); const m = add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)'); const units = add(`IFCUNITASSIGNMENT((#${m}))`);
    add(`IFCPROJECT('${G()}',$,'P',$,$,$,$,(#${ctx}),#${units})`); const place = add(`IFCLOCALPLACEMENT($,#${ax})`);
    const line = (...ps) => add(`IFCPOLYLINE((${refs(ps.map(at))}))`); const disk = (curve) => add(`IFCSWEPTDISKSOLID(#${curve},0.006,$,$,$)`);
    const rep = (items, id = 'Body') => add(`IFCSHAPEREPRESENTATION(#${ctx},'${id}','AdvancedSweptSolid',(${refs(items)}))`);
    const bar = (name, reps) => add(`IFCREINFORCINGBAR('${G()}',$,'${name}',$,$,#${place},${reps ? '#' + add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${refs(reps)}))`) : '$'},$,'B500B',12.E-3,$,2.,.MAIN.,.TEXTURED.)`);
    const row = [0, 1, 2, 3].map((i) => disk(line([0, i * 0.15, 0], [2, i * 0.15, 0])));
    const map = add(`IFCREPRESENTATIONMAP(#${ax},#${rep([row[0], row[1]])})`); const op = add(`IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#${at([0, 0, 1])},1.,$)`);
    const list = add('IFCCARTESIANPOINTLIST3D(((2.,0.,0.),(2.,0.,1.),(2.,1.,1.)))');
    const profile = add(`IFCCIRCLEPROFILEDEF(.AREA.,$,$,0.006)`); const up = add('IFCDIRECTION((0.,0.,1.))'); const about = add(`IFCAXIS1PLACEMENT(#${at([0.1, 0, 0])},#${up})`);
    const straight = () => add(`IFCEXTRUDEDAREASOLID(#${profile},#${ax},#${up},1.)`); const bend = () => add(`IFCREVOLVEDAREASOLID(#${profile},#${ax},#${about},1.57)`);
    const ids = { row: bar('row', [rep(row), rep([line([0, 0, 0], [2, 0, 0])], 'Axis')]), mapped: bar('mapped', [rep([1, 2, 3].map(() => add(`IFCMAPPEDITEM(#${map},#${op})`)))]),
      bent: bar('bent', [rep([row[0], disk(add(`IFCINDEXEDPOLYCURVE(#${list},$,.F.)`)), row[3]])]), pieces: bar('pieces', [rep([straight(), bend(), straight(), bend(), straight()])]), bare: bar('bare', null) };
    return { ids, text: ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('b.ifc','2026-12-23T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', ...L, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n') };
  }

  test('schedule: a bar element that holds several bars counts each of them, and one bent of several pieces once (P-244)', async (assert) => {
    const { ids, text } = barShapes(); const s = await schedule();
    const got = new Map(await D.require('data/ifc-step').barCounts('test:bars', async () => new TextEncoder().encode(text), Object.values(ids)));
    assert.deepEqual(Object.values(ids).map((id) => got.get(id)), [4, 6, 2, 1, 0], 'a row, a shape mapped three times, two of which one is bent, a bar of straights and bends, and one without a shape');
    const m = await D.require('io/import').run(new File([text], 'b.ifc'), { format: 'model' }, null, 'Bars');
    try {
      const out = await s.run(m.id, s.template('bars'));
      assert.deepEqual(out.rows[0].slice(0, 6), [12, 'B500B', 2000, 14, 28, 24.9], JSON.stringify(out.rows)); assert.equal(out.rows[0][col(out, 'antal')], 5, 'five elements');
      assert.ok(String(out.rows[0][col(out, 'ur_geometrin')]).startsWith(t('schedule.col.bars')), 'said to be read from the shape');
    } finally { await D.require('data/datasets').remove(m.id); }
    return 'ok';
  }, 60000);

  /** A site with a borehole of a clay and a water layer, and a ground model with a body of rock (IFC4X3's IfcGeotechnicalElement). */
  const GROUND = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('g.ifc','2026-12-23T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4X3_ADD2'));", 'ENDSEC;', 'DATA;',
    "#1=IFCCARTESIANPOINT((0.,0.,0.));",
    "#2=IFCAXIS2PLACEMENT3D(#1,$,$);",
    "#3=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#2,$);",
    "#4=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);",
    "#5=IFCUNITASSIGNMENT((#4));",
    "#6=IFCPROJECT('0geo00000000000000001x',$,'P',$,$,$,$,(#3),#5);",
    "#7=IFCLOCALPLACEMENT($,#2);",
    "#8=IFCSITE('0geo00000000000000002x',$,'Tomt',$,$,#7,$,$,.ELEMENT.,$,$,$,$,$);",
    "#9=IFCRELAGGREGATES('0geo00000000000000003x',$,$,$,#6,(#8));",
    "#10=IFCBOREHOLE('0geo00000000000000004x',$,'BH1',$,$,#7,$,$);",
    "#20=IFCCIRCLEPROFILEDEF(.AREA.,$,$,0.1);",
    "#21=IFCDIRECTION((0.,0.,1.));",
    "#22=IFCEXTRUDEDAREASOLID(#20,#2,#21,2.5);",
    "#23=IFCSHAPEREPRESENTATION(#3,'Body','SweptSolid',(#22));",
    "#24=IFCPRODUCTDEFINITIONSHAPE($,$,(#23));",
    "#30=IFCGEOTECHNICALSTRATUM('0geo00000000000000005x',$,'Lera',$,$,#7,#24,$,.SOLID.);",
    "#31=IFCGEOTECHNICALSTRATUM('0geo00000000000000006x',$,'Grundvatten',$,$,#7,#24,$,.WATER.);",
    "#32=IFCRELAGGREGATES('0geo00000000000000007x',$,$,$,#10,(#30,#31));",
    "#33=IFCRELCONTAINEDINSPATIALSTRUCTURE('0geo00000000000000008x',$,$,$,(#10),#8);",
    "#40=IFCGEOMODEL('0geo00000000000000009x',$,'Jordmodell',$,$,#7,$,$);",
    "#41=IFCRELCONTAINEDINSPATIALSTRUCTURE('0geo00000000000000010x',$,$,$,(#40),#8);",
    "#42=IFCMATERIAL('Lera',$,$);",
    "#44=IFCGEOTECHNICALSTRATUM('0geo00000000000000012x',$,'Berg',$,$,#7,$,$,.SOLID.);",
    "#45=IFCRELAGGREGATES('0geo00000000000000013x',$,$,$,#40,(#44));",
    "#46=IFCQUANTITYLENGTH('Length',$,$,2.5,$);",
    "#47=IFCELEMENTQUANTITY('0geo00000000000000014x',$,'Qto_LinearStratumBaseQuantities',$,$,(#46));",
    "#48=IFCRELDEFINESBYPROPERTIES('0geo00000000000000015x',$,$,$,(#30),#47);",
    "#49=IFCQUANTITYVOLUME('Volume',$,$,120.5,$);",
    "#50=IFCELEMENTQUANTITY('0geo00000000000000016x',$,'Qto_VolumetricStratumBaseQuantities',$,$,(#49));",
    "#51=IFCRELDEFINESBYPROPERTIES('0geo00000000000000017x',$,$,$,(#44),#50);",
    "#43=IFCRELASSOCIATESMATERIAL('0geo00000000000000011x',$,$,$,(#30),#42);",
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n');

  test('schedule: boreholes and the ground\'s layers are read, stand under the site in Struktur and are listed with their thickness (P-244)', async (assert) => {
    const s = await schedule();
    assert.equal(s.textOf(s.fromReference(JSON.parse(JSON.stringify(s.referenceOf(s.parsePath('whole.Name')))))), 'whole.Name');
    const structure = await D.ensure(['model'], () => D.require('data/model-structure')); const read = await D.require('data/ifc-step').structures(new TextEncoder().encode(GROUND));
    const shape = (n) => [n.n, n.c, n.children.map(shape)];
    assert.deepEqual(shape(structure.treeOf(read, 'spatial').roots[0].children[0]), ['Tomt', 'IfcSite', [['BH1', 'IfcBorehole', [['Grundvatten', 'IfcGeotechnicalStratum', []], ['Lera', 'IfcGeotechnicalStratum', []]]], ['Jordmodell', 'IfcGeomodel', [['Berg', 'IfcGeotechnicalStratum', []]]]]]);
    const q = D.require('analysis/element-quantities');
    assert.deepEqual([q.measuresOf('IfcGeotechnicalStratum', { plan: 0.03, height: 2.5, volume: 0.075, side: 0.5, length: 0.2 }).Length, q.measuresOf('IfcGeotechnicalStratum', { plan: 400, height: 3, volume: 700, side: 60, length: 20 }).Volume], [2.5, 700]);
    const m = await D.require('io/import').run(new File([GROUND], 'g.ifc'), { format: 'model' }, null, 'Ground');
    try {
      const out = await s.run(m.id, Object.assign(s.template('strata'), { geometry: false }));
      assert.deepEqual(out.rows, [['BH1', 'Lera', 'SOLID', 'Lera', 2.5, null], ['BH1', 'Grundvatten', 'WATER', null, null, null], ['Jordmodell', 'Berg', 'SOLID', null, null, 120.5]], JSON.stringify(out.rows));
    } finally { await D.require('data/datasets').remove(m.id); }
    return 'ok';
  }, 60000);

  test('schedule: bars by diameter with their weight, also where the type has the measures, and pipes per system (P-244)', async (assert) => {
    const s = await schedule();
    assert.equal(s.textOf(s.fromReference(JSON.parse(JSON.stringify(s.referenceOf(s.parsePath('system.Name')))))), 'system.Name');
    const m = await D.require('io/import').run(new File([domains()], 'd.ifc'), { format: 'model' }, null, 'Domains');
    try {
      const bars = await s.run(m.id, s.template('bars'));
      assert.deepEqual(bars.rows, [[12, 'B500B', 3000, 2, 6, 5.3, 2, null], [16, 'B500B', 2000, 1, 2, 3.2, 1, null], [null, t('schedule.total'), null, 3, 8, 8.5, 3, null]], JSON.stringify(bars));
      // The bars' area in the file's own unit too: mm².
      const areas = await s.run(m.id, { name: 'A', applicability: [{ entity: { name: 'IFCREINFORCINGBAR' } }], columns: [{ Name: 'Tvärsnitt', Unit: 'm²', path: 'CrossSectionArea' }] });
      assert.deepEqual(areas.rows.map((r) => Math.round(r[0] * 1e6)).sort((a, b) => a - b), [113, 113, 201], JSON.stringify(areas.rows));
      const pipes = await s.run(m.id, Object.assign(s.template('pipes'), { geometry: false }));
      assert.deepEqual(pipes.rows.map((r) => [r[0], r[2], r[3], r[4]]), [['KV1', 22, 4, 2], ['S1', 110, 4, 1], [t('schedule.total'), null, 8, 3]], JSON.stringify(pipes));
      assert.equal((await s.run(m.id, s.template('ducts'))).rows.length, 0);
    } finally { await D.require('data/datasets').remove(m.id); }
    return 'ok';
  }, 60000);

  test('schedule: a pipe\'s and a duct\'s size is read from the material\'s profile or the body where the properties lack it (P-1578)', async (assert) => {
    const s = await schedule(); const m = D.require('tests/fixtures/small-ifc').start({ name: 'dim.ifc' });
    const round = (r) => m.add(`IFCCIRCLEHOLLOWPROFILEDEF(.AREA.,$,$,${r.toFixed(4)},0.002)`); const flat = (x, y) => m.add(`IFCRECTANGLEHOLLOWPROFILEDEF(.AREA.,$,$,${x.toFixed(3)},${y.toFixed(3)},0.001,$,$)`);
    const frame = m.add(`IFCAXIS2PLACEMENT3D(#${m.add('IFCCARTESIANPOINT((0.,0.,0.))')},$,$)`); const up = m.add('IFCDIRECTION((0.,0.,1.))'); const ctx = m.add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${frame},$)`);
    const body = (profile) => m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${m.add(`IFCEXTRUDEDAREASOLID(#${profile},#${frame},#${up},2.)`)}))`)}))`);
    const part = (cls, name, profile) => m.add(`${cls}('${m.G()}',$,'${name}',$,$,#${m.place()},#${body(profile)},$,.RIGIDSEGMENT.)`);
    const setOf = (profile) => m.add(`IFCMATERIALPROFILESET($,$,(#${m.add(`IFCMATERIALPROFILE($,$,#${m.add("IFCMATERIAL('Koppar',$,$)")},#${profile},$,$)`)}),$)`);
    const typed = part('IFCPIPESEGMENT', 'Med typ', round(0.02)); const own = part('IFCPIPESEGMENT', 'Med egen', round(0.02)); const bare = part('IFCPIPESEGMENT', 'Utan', round(0.0545)); const said = part('IFCPIPESEGMENT', 'Sagd', round(0.0545));
    const type = m.add(`IFCPIPESEGMENTTYPE('${m.G()}',$,'Cu 22',$,$,$,$,$,$,.RIGIDSEGMENT.)`); m.add(`IFCRELDEFINESBYTYPE('${m.G()}',$,$,$,(#${typed}),#${type})`);
    m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,(#${type}),#${setOf(round(0.011))})`); m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,(#${own}),#${m.add(`IFCMATERIALPROFILESETUSAGE(#${setOf(round(0.0075))},5,$)`)})`);
    m.properties([said], 'Pset_PipeSegmentTypeCommon', { NominalDiameter: 'IFCPOSITIVELENGTHMEASURE(0.1)' });
    const ducts = [part('IFCDUCTSEGMENT', 'Kant', flat(0.4, 0.2)), part('IFCDUCTSEGMENT', 'Spiro', round(0.08))]; m.contain(m.storeys[0], [typed, own, bare, said, ...ducts]);
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Dimensioner');
    try {
      const of = async (name, more = {}) => { const got = await s.run(ds.id, Object.assign(s.template(name), more)); return { sizes: Object.fromEntries(Array.from(got.byId, ([id, row]) => [id, row.slice(2, name === 'ducts' ? 4 : 3)])), got }; };
      const pipes = await of('pipes');
      assert.deepEqual(pipes.sizes, { [typed]: [22], [own]: [15], [bare]: [109], [said]: [100] }, 'the type\'s profile, its own, the body\'s, and the file\'s word first');
      const at = pipes.got.columns.findIndex((c) => c.name === 'ur_geometrin'); const row = pipes.got.rows.find((r) => r[2] === 109);
      assert.ok(String(row[at]).includes(t('schedule.col.diameter')), 'said to be read from the shape: ' + row[at]);
      assert.deepEqual((await of('ducts')).sizes, { [ducts[0]]: [400, 200], [ducts[1]]: [160, null] });
      assert.deepEqual((await of('pipes', { geometry: false })).sizes[bare], [null], 'only when it is asked for');
    } finally { await D.require('data/datasets').remove(ds.id); }
    return 'ok';
  }, 60000);

  test('schedule: a round pipe whose profile is drawn with arcs has its diameter and its wall, and a curve that is not one circle has none (P-1684)', async (assert) => {
    const s = await schedule(); const m = D.require('tests/fixtures/small-ifc').start({ name: 'bagar.ifc' });
    const frame = m.add(`IFCAXIS2PLACEMENT3D(#${m.add('IFCCARTESIANPOINT((0.,0.,0.))')},$,$)`); const up = m.add('IFCDIRECTION((0.,0.,1.))'); const ctx = m.add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${frame},$)`);
    const part = (cls, name, profile) => m.add(`${cls}('${m.G()}',$,'${name}',$,$,#${m.place()},#${m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${m.add(`IFCEXTRUDEDAREASOLID(#${profile},#${frame},#${up},2.)`)}))`)}))`)},$,.RIGIDSEGMENT.)`);
    const list = (pts) => m.add(`IFCCARTESIANPOINTLIST2D((${pts.map((p) => `(${p.map((v) => v.toFixed(5)).join()})`).join()}))`); const ways = (l, words) => m.add(`IFCINDEXEDPOLYCURVE(#${l},(${words}),$)`);
    const arcs = (r, x = 0) => ways(list([[x - r, 0], [x, r], [x + r, 0], [x, -r]]), 'IFCARCINDEX((1,2,3)),IFCARCINDEX((3,4,1))'); const middle = m.add(`IFCAXIS2PLACEMENT2D(#${m.add('IFCCARTESIANPOINT((0.,0.))')},$)`);
    const circle = m.add(`IFCCIRCLE(#${middle},0.05)`); const half = (a, b) => m.add(`IFCCOMPOSITECURVESEGMENT(.CONTINUOUS.,.T.,#${m.add(`IFCTRIMMEDCURVE(#${circle},(IFCPARAMETERVALUE(${a}.)),(IFCPARAMETERVALUE(${b}.)),.T.,.PARAMETER.)`)})`);
    const closed = (curve, holes = []) => m.add(holes.length ? `IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,#${curve},(${holes.map((h) => '#' + h).join()}))` : `IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${curve})`);
    const ids = { pipe: part('IFCPIPESEGMENT', 'Rör', closed(arcs(0.0075, 0.2), [arcs(0.005, 0.2)])), whole: part('IFCPIPESEGMENT', 'Cirkel', closed(circle)), halves: part('IFCPIPESEGMENT', 'Halvor', closed(m.add(`IFCCOMPOSITECURVE((#${half(0, 180)},#${half(180, 360)}),.F.)`))),
      long: part('IFCPIPESEGMENT', 'Avlång', closed(ways(list([[-0.1, 0.05], [0.1, 0.05], [0.15, 0], [0.1, -0.05], [-0.1, -0.05], [-0.15, 0]]), 'IFCLINEINDEX((1,2)),IFCARCINDEX((2,3,4)),IFCLINEINDEX((4,5)),IFCARCINDEX((5,6,1))'))),
      lens: part('IFCPIPESEGMENT', 'Lins', closed(ways(list([[-0.1, 0], [0, 0.03], [0.1, 0], [0, -0.05]]), 'IFCARCINDEX((1,2,3)),IFCARCINDEX((3,4,1))'))) };
    m.contain(m.storeys[0], Object.values(ids)); const file = m.file();
    const got = new Map(await D.require('data/ifc-step').runShapes('test:arcs', async () => new Uint8Array(await file.arrayBuffer()), Object.values(ids)));
    const said = Object.fromEntries(Object.entries(ids).map(([k, id]) => { const x = got.get(id); return [k, x && x.size ? [x.size.w, x.size.h, x.size.round, Math.round(x.wall * 1e6) / 1e6] : null]; }));
    assert.deepEqual(said, { pipe: [0.015, 0.015, true, 0.0025], whole: [0.1, 0.1, true, 0], halves: [0.1, 0.1, true, 0], long: null, lens: null });
    assert.deepEqual(D.require('data/run-line').lineOf(got.get(ids.pipe)).stretches[0].a.map((v) => Math.round(v * 1e6) / 1e6).slice(0, 2), [0.2, 0], 'the line follows the middle of the circle');
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Bagar');
    try { const list2 = await s.run(ds.id, s.template('pipes')); assert.deepEqual(Array.from(list2.byId, ([id, row]) => [id, row[2]]).sort((a, b) => a[0] - b[0]), [[ids.pipe, 15], [ids.whole, 100], [ids.halves, 100], [ids.long, null], [ids.lens, null]]); } finally { await D.require('data/datasets').remove(ds.id); }
    return 'ok';
  }, 60000);

  test('schedule: the installations as a take-off, an order list and cutting plans with joints, whichever class a part is (P-1606)', async (assert) => {
    const s = await schedule(); const m = D.require('tests/fixtures/small-ifc').start({ name: 'mangder.ifc' });
    for (const path of ['run.Size', 'run.Length']) assert.equal(s.textOf(s.fromReference(JSON.parse(JSON.stringify(s.referenceOf(s.parsePath(path)))))), path);
    const frame = m.add(`IFCAXIS2PLACEMENT3D(#${m.add('IFCCARTESIANPOINT((0.,0.,0.))')},$,$)`); const up = m.add('IFCDIRECTION((0.,0.,1.))'); const ctx = m.add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${frame},$)`);
    const round = m.add('IFCCIRCLEHOLLOWPROFILEDEF(.AREA.,$,$,0.011,0.001)'); const flat = m.add('IFCRECTANGLEHOLLOWPROFILEDEF(.AREA.,$,$,0.2,0.4,0.001,$,$)'); const port = {}; const id = {};
    const part = (key, cls, kind, ports, body) => {
      const shape = body ? '#' + m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${m.add(`IFCEXTRUDEDAREASOLID(#${body[0]},#${frame},#${up},${body[1].toFixed(3)})`)}))`)}))`) : '$';
      id[key] = m.add(`${cls}('${m.G()}',$,'${key}',$,$,#${m.place()},${shape},$,.${kind}.)`);
      const own = ports.map((p) => (port[key + p] = m.add(`IFCDISTRIBUTIONPORT('${m.G()}',$,'${p}',$,$,$,$,.NOTDEFINED.,.PIPE.,.HEATING.)`))); if (own.length) m.add(`IFCRELNESTS('${m.G()}',$,$,$,#${id[key]},${m.list(own)})`);
    };
    const join = (a, b) => m.add(`IFCRELCONNECTSPORTS('${m.G()}',$,$,$,#${port[a]},#${port[b]},$)`);
    part('Lang', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', ['1', '2'], [round, 8]); part('Mellan', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', ['1', '2'], [round, 2.5]); part('Kort', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', [], [round, 1.5]); part('Formlos', 'IFCPIPESEGMENT', 'RIGIDSEGMENT', []);
    part('Bojd', 'IFCPIPEFITTING', 'BEND', ['1', '2']); part('Ventil', 'IFCVALVE', 'ISOLATING', ['1', '2']); part('Kanal', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [], [flat, 4]);
    join('Lang2', 'Bojd1'); join('Bojd2', 'Mellan1'); join('Mellan2', 'Ventil1'); m.properties([port.Ventil1, port.Ventil2], 'Pset_DistributionPortTypePipe', { NominalDiameter: 'IFCPOSITIVELENGTHMEASURE(0.02)' });
    // The file's own length of the duct goes before its shape's.
    m.quantities([id.Kanal], 'Qto_DuctSegmentBaseQuantities', { Length: ['LENGTH', 4.1] });
    const value = (name, v) => m.add(`IFCPROPERTYSINGLEVALUE('${name}',$,${v},$)`); const set = (name, ...list) => m.add(`IFCPROPERTYSET('${m.G()}',$,'${name}',$,${m.list(list)})`);
    const type = m.add(`IFCPIPESEGMENTTYPE('${m.G()}',$,'Cu 22',$,$,(#${set('Pset_ManufacturerTypeInformation', value('Manufacturer', "IFCLABEL('Provbolaget')"), value('ArticleNumber', "IFCIDENTIFIER('A-22')"))},#${set('Pset_PipeSegmentTypeCommon', value('Length', 'IFCPOSITIVELENGTHMEASURE(5.)'))}),$,$,$,.RIGIDSEGMENT.)`);
    m.add(`IFCRELDEFINESBYTYPE('${m.G()}',$,$,$,${m.list([id.Lang, id.Mellan, id.Kort, id.Formlos])},#${type})`);
    m.contain(m.storeys[0], Object.values(id)); m.add(`IFCRELASSIGNSTOGROUP('${m.G()}',$,$,$,${m.list([id.Lang, id.Mellan, id.Kort, id.Bojd, id.Ventil])},$,#${m.add(`IFCDISTRIBUTIONSYSTEM('${m.G()}',$,'VS1',$,$,$,.HEATING.)`)})`);
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Installationer');
    try {
      const pick = (out, ...names) => out.rows.map((r) => names.map((n) => r[col(out, n)])); const sum = t('schedule.total'); const n = (v) => D.require('ui/i18n').formatNumber(v);
      const all = await s.run(ds.id, s.template('installations'));
      assert.deepEqual(pick(all, 'system', 'klass', 'dimension', 'lopmeter', 'antal'), [['VS1', 'IfcPipeFitting', 'Ø22', null, 1], ['VS1', 'IfcPipeSegment', 'Ø22', 12, 3], ['VS1', 'IfcValve', 'DN20', null, 1],
        [null, 'IfcDuctSegment', '400×200', 4.1, 1], [null, 'IfcPipeSegment', null, null, 1], [sum, null, null, 16.1, 7]], JSON.stringify(all.rows));
      const order = await s.run(ds.id, s.template('installorder'));
      assert.deepEqual(pick(order, 'tillverkare', 'artikel', 'typ', 'dimension', 'lopmeter', 'antal')[0], ['Provbolaget', 'A-22', 'Cu 22', 'Ø22', 12, 3], JSON.stringify(order.rows));
      // 8 m of a pipe delivered in 5 m is 5 + 3 with a joint; the ducts have no length of their own and take the 3 m given.
      const cut = await s.run(ds.id, s.template('pipecut'));
      assert.deepEqual(pick(cut, 'dimension', 'handelslangd', 'antal', 'kapas_till', 'kop'), [['Ø22', 5000, 1, `1 × ${n(5000)}`, 5], ['Ø22', 5000, 1, `1 × ${n(3000)} + 1 × ${n(1500)}`, 5], ['Ø22', 5000, 1, `1 × ${n(2500)}`, 5],
        ['Ø22', null, null, t('schedule.cutting.joints', { n: 1, pieces: `1 × ${n(8000)}` }), null], [null, null, null, t('schedule.cutting.nolength', { n: 1 }), null], [null, null, 3, t('schedule.cutting.joints.total', { n: 1 }), 15]], JSON.stringify(cut.rows));
      const ducts = await s.run(ds.id, s.template('ductcut')); assert.deepEqual(pick(ducts, 'dimension', 'handelslangd', 'antal', 'kapas_till')[0], ['400×200', 3000, 1, `1 × ${n(3000)}`]);
      const plain = await s.run(ds.id, Object.assign(s.template('pipecut'), { geometry: false })); assert.ok(plain.rows.some((r) => String(r).includes(t('schedule.cutting.nolength', { n: 4 }))), 'the shapes are read only when asked for');
    } finally { await D.require('data/datasets').remove(ds.id); }
    return 'ok';
  }, 60000);

  test('schedule: doors with number, type, size, storey, room and fire rating; the selection as IDS; rooms and walls grouped and summed', async (assert) => {
    const s = await schedule();
    const datasets = D.require('data/datasets');
    const made = [];
    try {
      const m = await house({ doors: 1, spaces: true, walls: 2 }, 'Förteckningshuset');
      made.push(m.id);
      const out = await s.run(m.id, s.template('doors'));
      assert.deepEqual(out.columns.map((c) => c.name), ['nr', 'typ', 'bredd', 'hojd', 'vaning', 'rum', 'brandklass']);
      assert.equal(out.columns[col(out, 'bredd')].label, t('schedule.col.width') + ' (mm)');
      assert.equal(out.columns[col(out, 'bredd')].type, 'number');
      assert.deepEqual(out.rows, [['D1', null, 900, 2100, 'Plan 1', '101', 'EI60'], ['D21', 'D 10x21', 1000, 2100, 'Plan 2', '201', 'EI30']], JSON.stringify(out.rows));
      const count = async (applicability, columns = [{ path: 'Tag' }]) => (await s.run(m.id, { applicability, columns })).rows.map((r) => r[0]);
      assert.deepEqual(await count([{ entity: { name: 'IFCDOOR' } }, { property: { propertySet: 'Pset_DoorCommon', baseName: 'FireRating', value: 'EI30' } }]), ['D21'], 'a property, from the type too');
      assert.deepEqual(await count([{ entity: { name: 'IFCDOOR' } }, { classification: { value: 'B123' } }]), ['D1'], 'a classification');
      assert.deepEqual(await count([{ entity: { name: 'IfcDoor', predefinedType: 'DOOR' } }]), ['D1', 'D21'], 'a predefined type');
      assert.deepEqual(await count([{ entity: { name: 'IFCDOOR' } }, { attribute: { name: 'Name', value: { pattern: 'Dörr 2\\..*' } } }]), ['D21'], 'an attribute');
      assert.deepEqual(await count([{ entity: { name: 'IFCDOOR' } }, { partOf: { entity: { name: 'IFCBUILDING' }, relation: 'IFCRELCONTAINEDINSPATIALSTRUCTURE' } }]), ['D1', 'D21'], 'part of the building, through the storey');
      assert.deepEqual(await count([{ entity: { name: 'IFCDOOR' } }, { partOf: { entity: { name: 'IFCBUILDING' }, relation: 'IFCRELAGGREGATES' } }]), [], 'not aggregated');
      assert.equal((await count([{ entity: { name: 'IFCWALL' } }, { material: { value: 'Mineralull' } }])).length, 4, 'a material of the layers');
      assert.equal((await count([{ material: { value: 'Mineralull' } }, { entity: { name: 'IFCSLAB' } }])).length, 0);
      const typed = await s.run(m.id, { applicability: [{ entity: { name: 'IFCDOOR' } }], columns: [{ path: 'Tag' }, { path: 'type.Pset_DoorCommon.FireRating' }, { path: 'type.PredefinedType' }, { path: 'PredefinedType' }, { path: 'class' }, { path: 'room.LongName' }, { path: 'classification.Identification' }] });
      assert.deepEqual(typed.rows, [['D1', null, null, 'DOOR', 'IfcDoor', 'Kök', 'B123'], ['D21', 'EI30', 'DOOR', 'DOOR', 'IfcDoor', 'Sovrum', null]], JSON.stringify(typed.rows));
      // Rooms with their long names and a total; walls per type with sums in metres whatever the file's millimetres.
      const rooms = await s.run(m.id, s.template('rooms'));
      assert.deepEqual(rooms.rows.slice(0, 2).map((r) => r.slice(0, 3)), [['101', 'Kök', 'Plan 1'], ['201', 'Sovrum', 'Plan 2']]);
      assert.equal(rooms.rows.length, 3, 'and the total');
      const walls = await s.run(m.id, s.template('walls'));
      assert.deepEqual(walls.columns.map((c) => c.name), ['typ', 'langd', 'area', 'volym', 'antal']);
      assert.deepEqual(walls.rows, [['Yttervägg 200', 16, 40, 8, 4], [t('schedule.total'), 16, 40, 8, 4]], JSON.stringify(walls.rows));
      assert.equal(walls.columns[4].type, 'integer');
    } finally {
      for (const id of made.reverse()) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('schedule P-817: the rows stay under a heading per group with a subtotal after each, in the table, the workbook, the PDF and on the sheet', async (assert) => {
    const s = await schedule(); const datasets = D.require('data/datasets'); const made = [];
    const word = (k) => t('schedule.row.' + k); const total = t('schedule.total');
    const def = s.normalise({ name: 'Rum', applicability: [{ entity: { name: 'IFCSPACE' } }], columns: [{ Identifier: 'nr', Name: 'Nummer', path: 'Name' }, { Identifier: 'plan', Name: 'Våning', path: 'storey.Name' }, { Identifier: 'area', Name: 'Area', Unit: 'm²', Decimals: 1, path: 'Qto_SpaceBaseQuantities.NetFloorArea' }],
      groupBy: ['plan'], headings: true, totals: { area: 'sum' }, sortBy: ['-plan', 'nr'], grandTotal: true });
    // Pure: two rooms on one storey, one without a storey; the groups the way sortBy has them, the rows within them by number.
    const out = s.shape(def, [['102', 'Plan 1', 10.04], ['101', 'Plan 1', 5], ['201', 'Plan 2', 7], ['x', null, 1]]);
    assert.deepEqual(out.columns.map((c) => [c.name, c.type]), [['radslag', 'text'], ['nr', 'text'], ['plan', 'text'], ['area', 'number'], ['antal', 'integer']]);
    const one = (kind, ...r) => [kind === total ? total : word(kind), ...r];
    assert.deepEqual(out.rows.slice(-8), [one('heading', null, 'Plan 2', null, null), one('item', '201', 'Plan 2', 7, null), one('subtotal', null, 'Plan 2', 7, 1),
      one('heading', null, 'Plan 1', null, null), one('item', '101', 'Plan 1', 5, null), one('item', '102', 'Plan 1', 10, null), one('subtotal', null, 'Plan 1', 15, 2), one(total, null, null, 23, 4)], JSON.stringify(out.rows));
    assert.equal(out.rows.length, 11, 'the room without a storey has a group too');
    const paper = s.paperOf(def, out.columns, out.rows);
    assert.deepEqual([paper.columns.map((c) => c.name), paper.rows[0], paper.kinds.filter((k) => k === 'heading').length], [['nr', 'area', 'antal'], [t('schedule.group.none', { column: 'Våning' }), '', ''], 3], 'the group\'s column is in the headings');
    assert.deepEqual(paper.rows[5].slice(0, 1).concat(paper.rows[10][0]), [t('schedule.subtotal.of', { name: 'Plan 2' }), total]);
    // Two levels, a number as a group with its column's name, and every other column a sum: the group's own column stays for the words.
    const two = s.normalise(Object.assign({}, def, { columns: [{ Identifier: 'bredd', Name: 'Bredd', Unit: 'mm', path: 'OverallWidth' }, { Identifier: 'plan', path: 'storey.Name' }, { Identifier: 'area', path: 'Qto_DoorBaseQuantities.Area' }], groupBy: ['plan', 'bredd'], sortBy: [] }));
    const deep = s.shape(two, [[900, 'P1', 2], [800, 'P1', 1], [900, 'P1', 2]]); const dp = s.paperOf(two, deep.columns, deep.rows);
    assert.deepEqual([dp.kinds.join(), dp.levels.slice(0, 2), dp.rows[1][0]], ['heading,heading,item,subtotal,heading,item,item,subtotal,subtotal,total', [0, 1], 'Bredd (mm): ' + D.require('ui/i18n').formatNumber(800)]);
    assert.ok(dp.rows[3].includes(t('schedule.subtotal.of', { name: dp.rows[1][0] })) && dp.rows[8].includes(t('schedule.subtotal.of', { name: 'P1' })), JSON.stringify(dp.rows));
    assert.ok(!('headings' in s.normalise({ columns: [{ path: 'Tag' }], headings: true })) && s.compact(def).headings, 'only with groups');
    // The sheet: headings over the whole width, never last on a sheet, and only the rows counted.
    const table = await D.ensure(['draw'], () => D.require('viz/schedule-sheet')); const frame = D.require('viz/plan-sheet').frameOf('A3');
    const many = s.shape(def, Array.from({ length: 200 }, (_x, i) => [String(i), 'Plan ' + Math.floor(i / 7), i])); const mp = s.paperOf(def, many.columns, many.rows);
    const laid = table.layout({ heads: mp.columns.map((c) => c.label), rows: mp.rows, numeric: [false, true, true], total: true, kinds: mp.kinds, levels: mp.levels }, frame);
    assert.ok(laid.count === 200 && laid.pages.length > 1 && laid.pages.every((p) => p.rows[p.rows.length - 1].indent === undefined), JSON.stringify(laid.pages.map((p) => [p.from, p.to])));
    assert.ok(laid.pages.every((p, i) => p.from === (i ? laid.pages[i - 1].to + 1 : 1)) && laid.pages[laid.pages.length - 1].to === 200);
    try {
      const m = await house({ doors: 1, spaces: true, walls: 2 }, 'Rubrikhuset'); made.push(m.id);
      const list = await D.require('analysis/quantity-list').create(m.id, Object.assign({}, def, { name: 'Rum per våning' }), 'Rum per våning', s.TOOL); made.push(list.id);
      const exporter = D.require('io/export');
      await D.assets.loadVendorScript('vendor/sheetjs/xlsx.full.min.js'); const XLSX = /** @type {any} */ (globalThis).XLSX;
      for (const format of ['xlsx', 'ods']) {
        const book = XLSX.read(new Uint8Array(await (await exporter.exportDataset(list.id, format)).blob.arrayBuffer()), { type: 'array' });
        const rows = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1 });
        assert.deepEqual(rows.map((r) => r[0]), ['radslag'].concat(['heading', 'item', 'subtotal', 'heading', 'item', 'subtotal'].map(word), total), format);
      }
      const pdf = await exporter.exportDataset(list.id, 'schedule-pdf'); const bytes = new Uint8Array(await pdf.blob.arrayBuffer());
      const doc = await D.require('engines/pdf').open(bytes.slice());
      try {
        const words = (await (await doc.getPage(1)).getTextContent()).items.map((x) => x.str).join(' ');
        assert.ok(words.includes('Plan 2') && words.includes(t('schedule.subtotal.of', { name: 'Plan 1' })) && !words.includes(t('schedule.col.row')), words.slice(0, 400));
      } finally { await doc.destroy(); }
      const sheets = await D.require('viz/model-sheets').sheetsOf(m, { drawings: [{ kind: 'schedule', schedule: def }] });
      const svg = D.require('viz/plan-sheet').build(sheets.sheets[0]).pages[0];
      assert.ok(sheets.sheets[0].facts.rows === 2 && svg.includes(t('schedule.subtotal.of', { name: 'Plan 1' })) && !svg.includes('>' + word('item') + '<'), 'on the sheet');
    } finally { for (const id of made.reverse()) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('schedule: the material of each layer in its order, elements without a group value left out, and numbers rounded as shown (K6)', async (assert) => {
    const s = await schedule();
    const datasets = D.require('data/datasets');
    const made = [];
    try {
      const m = await house({ doors: 1, spaces: true, walls: 2 }, 'Skikthuset');
      made.push(m.id);
      // A layer set usage on the walls: the layers' materials by their place, the same material twice kept, and none past the last.
      const walls = await s.run(m.id, { applicability: [{ entity: { name: { enumeration: ['IFCWALL', 'IFCWALLSTANDARDCASE'] } } }], columns: [
        { Identifier: 'typ', path: 'type.Name' }, { Identifier: 'l1', path: 'material.1.Name' }, { Identifier: 'l2', path: 'material.2.Name' },
        { Identifier: 'l3', path: 'material.3.Name' }, { Identifier: 'area', Unit: 'm²', Decimals: 0, path: 'Qto_WallBaseQuantities.NetSideArea' }],
        groupBy: ['typ'], totals: { area: 'sum' } });
      assert.deepEqual(walls.rows, [['Yttervägg 200', 'Betong', 'Mineralull', null, 40, 4]], JSON.stringify(walls.rows));
      // Doors by type: the door without a type is a group of its own, unless omitEmpty leaves it out.
      const def = { applicability: [{ entity: { name: 'IFCDOOR' } }], columns: [{ Identifier: 'typ', path: 'type.Name' }, { Identifier: 'bredd', Unit: 'm', Decimals: 0, path: 'OverallWidth' }], groupBy: ['typ'] };
      const all = await s.run(m.id, def);
      assert.deepEqual(all.rows, [['D 10x21', 1, 1], [null, 1, 1]], JSON.stringify(all.rows));
      const typed = await s.run(m.id, Object.assign({}, def, { omitEmpty: true }));
      assert.deepEqual(typed.rows, [['D 10x21', 1, 1]], JSON.stringify(typed.rows));
      assert.equal(typed.elements, 1, 'the door without a type is not taken');
      assert.ok(s.normalise(Object.assign({}, def, { omitEmpty: true })).omitEmpty && !('omitEmpty' in s.normalise(def)), 'kept only when it is asked for');
      // Without Decimals the width is as the model has it: 0.9 m and 1 m.
      const plain = await s.run(m.id, { applicability: [{ entity: { name: 'IFCDOOR' } }], columns: [{ path: 'Tag' }, { Unit: 'm', path: 'OverallWidth' }] });
      assert.deepEqual(plain.rows, [['D1', 0.9], ['D21', 1]], JSON.stringify(plain.rows));
      assert.equal(s.compact(Object.assign({}, def)).columns[1].Decimals, 0, 'the short form keeps Decimals');
    } finally {
      for (const id of made.reverse()) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('schedule: saved with its definition in the recipe, counted again with the person\'s step, out as CSV, Excel and PDF, and the IFC file untouched', async (assert) => {
    const s = await schedule();
    const datasets = D.require('data/datasets');
    const model = D.require('data/model');
    const fixtures = D.require('tests/fixtures/ifc');
    const made = [];
    let el = null;
    try {
      const m = await house({ doors: 1, spaces: true }, 'Dörrhuset');
      made.push(m.id);
      const ql = await D.ensure(['draw'], () => D.require('analysis/quantity-list'));
      const before = new Uint8Array((await model.original(m.id)).bytes);
      const list = await ql.create(m.id, s.template('doors'), 'Dörrförteckning', s.TOOL);
      made.push(list.id);
      let ds = await datasets.get(list.id);
      assert.ok(ql.isList(ds) && ds.source.tool === 'model:schedule' && ds.source.from === m.id && /^[0-9a-f]{64}$/.test(ds.source.sha256), JSON.stringify(ds.source).slice(0, 300));
      assert.equal(ds.source.settings.format, 'dataspatium-schedule/1');
      assert.deepEqual(ds.source.settings.applicability, [{ entity: { name: 'IFCDOOR' } }]);
      assert.equal(ds.source.settings.columns.find((c) => c.Identifier === 'brandklass').ReferencePath.InnerReference.InnerReference.InstanceName, 'Pset_DoorCommon', 'the column\'s ReferencePath kept');
      assert.equal(ds.rowCount, 2);
      // A computed field as the person's step in Bearbeta: the door's area.
      const recipes = await D.ensure(['bearbeta'], () => D.require('data/recipes'));
      await recipes.apply(list.id, 'add_column', { name: 'yta_m2', type: 'number', expression: 'bredd * hojd / 1000000.0' });
      // Nothing of the schedule went into the model.
      const after = (await model.original(m.id)).bytes;
      assert.ok(after.length === before.length && after.every((b, i) => b === before[i]), 'the IFC file is as it was');
      const text = new TextDecoder().decode(after);
      assert.ok(!/IFCTABLE|IFCPROPERTYREFERENCEVALUE|IFCMETRIC/.test(text), 'no IfcTable or set of its own');
      // The model gets a new version with two doors on the second storey.
      const handle = await datasets.ensureOpen(m.id);
      await model.replaceOriginal({ engine: handle.engine, datasetId: m.id }, new TextEncoder().encode(fixtures.ifcText({ doors: 2, spaces: true })), 'testhus.ifc');
      await datasets.save(m.id);
      ds = await datasets.get(list.id);
      assert.equal((await ql.state(ds)).stale, true, 'the model has changed');
      // The card in Hantera says so and counts again.
      const card = await D.ensure(['cards'], () => D.require('ui/kinds/quantity-card'));
      el = card.card({ ui: { button: D.require('ui/basic').button } }, ds);
      document.body.appendChild(el);
      assert.equal(el.getAttribute('data-card'), 'schedule');
      assert.ok(el.textContent.includes(t('schedule.card.title')) && el.textContent.includes('IFCDOOR'), el.textContent);
      await waitFor(() => el.querySelector('[data-qlist-state="stale"]'), 10000, 'out of date');
      /** @type {any} */ (el.querySelector('[data-qlist-recount] button')).click();
      await waitFor(() => el.querySelector('[data-qlist-state="current"]'), 30000, 'counted again');
      const rows = await datasets.query(list.id, { limit: 100 });
      const cols = (await datasets.ensureOpen(list.id)).columns.map((c) => c.name);
      assert.deepEqual(cols, ['nr', 'typ', 'bredd', 'hojd', 'vaning', 'rum', 'brandklass', 'yta_m2'], 'the step replayed');
      assert.deepEqual(rows.map((r) => r[0]), ['D1', 'D21', 'D22'], 'three doors now');
      assert.equal(rows[2][cols.indexOf('yta_m2')], 2.1, 'the computed field');
      assert.equal((await datasets.get(list.id)).name, 'Dörrförteckning', 'the same schedule');
      // Out: CSV and Excel as every table; the PDF only for a schedule, marked with the model's version.
      const exporter = D.require('io/export');
      const meta = await datasets.get(list.id);
      assert.ok(exporter.formatsFor(meta).some((f) => f.id === 'schedule-pdf') && !exporter.formatsFor({ kind: 'table' }).some((f) => f.id === 'schedule-pdf'), 'the PDF only for a schedule');
      const csv = await (await exporter.exportDataset(list.id, 'csv')).blob.text();
      assert.ok(/nr[;,]typ[;,]bredd/.test(csv) && csv.includes('D22') && csv.includes('EI30'), csv.slice(0, 200));
      await D.assets.loadVendorScript('vendor/sheetjs/xlsx.full.min.js');
      const XLSX = /** @type {any} */ (globalThis).XLSX;
      const book = XLSX.read(new Uint8Array(await (await exporter.exportDataset(list.id, 'xlsx')).blob.arrayBuffer()), { type: 'array' });
      const sheet = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1 });
      assert.equal(sheet.length, 4, 'a header and three doors');
      assert.ok(sheet.some((r) => r.includes('D21') && r.includes(1000)), JSON.stringify(sheet));
      const pdfBlob = (await exporter.exportDataset(list.id, 'schedule-pdf')).blob;
      const pdf = D.require('engines/pdf');
      const doc = await pdf.open(new Uint8Array(await pdfBlob.arrayBuffer()));
      try {
        const page = await doc.getPage(1);
        const words = (await page.getTextContent()).items.map((x) => x.str).join(' ');
        assert.ok(words.includes('Dörrförteckning') && words.includes('D22') && words.includes('EI60') && words.includes('Dörrhuset') && words.includes(meta.source.sha256.slice(0, 12)), words.slice(0, 300));
      } finally { await doc.destroy(); }
    } finally {
      if (el) el.remove();
      for (const id of made.reverse()) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 90000);

  test('schedule: the tool Förteckning in Analysera shows a door schedule, switches to walls, says what is wrong, and saves', async (assert) => {
    const datasets = D.require('data/datasets');
    const m = await house({ doors: 1, spaces: true }, 'Analyshuset');
    const made = [m.id];
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === m.id), 3000, 'the dataset');
      shell.store.set({ selectedId: m.id, openModelTool: { datasetId: m.id, tool: 'schedule' } });
      shell.activate('analysera');
      await waitFor(() => root.querySelector('[data-model-result="schedule"]'), 30000, 'the schedule');
      await waitFor(() => root.textContent.includes(t('schedule.note', { n: 2, rows: 2 })), 10000, 'two doors');
      assert.ok(root.querySelector('[data-schedule-definition]') && root.querySelector('[data-schedule-run]'), 'the definition and Visa');
      const pick = /** @type {any} */ (root.querySelector('[data-schedule-template]'));
      pick.value = 'walls'; pick.dispatchEvent(new Event('change'));
      await waitFor(() => root.textContent.includes(t('schedule.note', { n: 4, rows: 2 })), 10000, 'four walls in a group and the total');
      // A definition that cannot be read says why.
      const editor = /** @type {any} */ (root.querySelector('[data-schedule-definition]'));
      await waitFor(() => editor.cm, 10000, 'the editor');
      editor.value = '{"columns": [{"path": "storey.Elevation.x"}]}';
      /** @type {any} */ (root.querySelector('[data-schedule-run] button')).click();
      await waitFor(() => root.textContent.includes(t('schedule.err.path', { path: 'storey.Elevation.x' })), 10000, 'the error');
      // Headings by a column keep the rows (P-817), and none gives the definition its groups back.
      pick.value = 'walls'; pick.dispatchEvent(new Event('change'));
      const heads = () => /** @type {any} */ (root.querySelector('[data-schedule-headings]'));
      const text = () => JSON.parse(/** @type {any} */ (root.querySelector('[data-schedule-definition]')).value);
      await waitFor(heads, 5000, 'the headings'); heads().value = 'typ'; heads().dispatchEvent(new Event('change'));
      await waitFor(() => root.textContent.includes(t('schedule.note', { n: 4, rows: 7 })), 10000, 'a heading, four walls, a subtotal and the total');
      assert.deepEqual([text().headings, text().groupBy, heads().value], [true, ['typ'], 'typ']);
      heads().value = ''; heads().dispatchEvent(new Event('change'));
      assert.ok(!text().headings && text().groupBy[0] === 'typ', 'the groups are as they were');
      // The columns with buttons (P-1325) write the same definition: name, unit, order, removal, and new ones from the model itself.
      pick.value = 'doors'; pick.dispatchEvent(new Event('change'));
      await waitFor(() => text().columns.length === 7, 5000, 'the door schedule');
      const list = /** @type {any} */ (root.querySelector('[data-schedule-columns]')); list.open = true;
      const button = (what, i) => /** @type {any} */ (root.querySelector(`[data-schedule-column-${what}="${i}"] button`)); const ids = () => text().columns.map((c) => c.Identifier);
      button('down', 0).click(); assert.deepEqual(ids().slice(0, 2), ['typ', 'nr'], 'moved');
      button('remove', 6).click(); assert.ok(ids().length === 6 && !ids().includes('brandklass'), 'removed');
      const label = /** @type {any} */ (root.querySelector('[data-schedule-column="nr"] input')); label.value = 'Dörr nr'; label.dispatchEvent(new Event('change', { bubbles: true }));
      assert.deepEqual([text().columns[1].Name, text().columns[1].Identifier], ['Dörr nr', 'nr'], 'renamed, with the identifier the order uses');
      const unit = /** @type {any} */ (root.querySelector('[data-schedule-column="bredd"] dm-select')); unit.value = 'cm'; unit.dispatchEvent(new Event('change'));
      assert.equal(text().columns.find((c) => c.Identifier === 'bredd').Unit, 'cm');
      const add = /** @type {any} */ (await waitFor(() => root.querySelector('[data-schedule-column-add]'), 5000, 'what can be added'));
      assert.ok(add.options.some((x) => x.value === 'GlobalId') && add.options.some((x) => /^(Pset|Qto)_/.test(x.value)), add.options.map((x) => x.value).join(' '));
      add.value = 'class'; add.dispatchEvent(new Event('change'));
      assert.equal(text().columns[6].path, 'class');
      await waitFor(() => { const heading = root.querySelector('[data-model-result="schedule"]'); return heading && heading.textContent.includes('Dörr nr') && heading.textContent.includes(t('schedule.path.class')); }, 10000, 'the schedule with the columns chosen');
      // What names a removed column goes with it, and a formula that would lose its column keeps it.
      const without = D.require('ui/analysis/schedule-columns').without;
      assert.deepEqual(without({ columns: [{ Identifier: 'a' }, { Identifier: 'b' }], groupBy: ['a'], headings: true, sortBy: ['-a', 'b'], totals: { a: 'sum' }, grandTotal: true }, 0), { columns: [{ Identifier: 'b' }], sortBy: ['b'] });
      // The cutting plan's fields write its definition (P-433).
      pick.value = 'cutting'; pick.dispatchEvent(new Event('change'));
      const stock = /** @type {any} */ (await waitFor(() => root.querySelector('[data-schedule-cutting-stock] input'), 5000, 'the stock lengths'));
      stock.value = '4 800; 3000,5'; stock.dispatchEvent(new Event('input', { bubbles: true })); stock.dispatchEvent(new Event('change', { bubbles: true }));
      assert.deepEqual(JSON.parse(/** @type {any} */ (root.querySelector('[data-schedule-definition]')).value).cutting.stock, [4800, 3000.5]);
      const shown = () => JSON.parse(/** @type {any} */ (root.querySelector('[data-schedule-definition]')).value); const kerf = /** @type {any} */ (root.querySelector('[data-schedule-cutting-kerf]'));
      const say = (el, value) => { const i = el.querySelector('input'); i.value = value; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); };
      say(kerf, 'fyra'); assert.ok(shown().cutting.kerf === 4 && kerf.textContent.includes(t('field.err.number')), 'what is no number is said and changes nothing');
      say(kerf, '3,5'); assert.ok(shown().cutting.kerf === 3.5 && !kerf.textContent.includes(t('field.err.number')), 'and goes when it is mended');
      assert.ok(kerf.textContent.includes('(mm)'), 'in the unit of the column'); const inMetres = shown(); inMetres.columns.find((c) => c.Identifier === 'langd').Unit = 'm';
      const written = /** @type {any} */ (root.querySelector('[data-schedule-definition]')); written.value = JSON.stringify(inMetres); written.dispatchEvent(new Event('dm-change')); assert.ok(kerf.textContent.includes('(m)'), 'whichever it is');
      // The waste of a room description (P-816).
      pick.value = 'finishes'; pick.dispatchEvent(new Event('change'));
      const loss = /** @type {any} */ (await waitFor(() => root.querySelector('[data-schedule-waste="FLOORING"]'), 5000, 'the waste'));
      say(loss, '7,5'); assert.equal(shown().waste.FLOORING, 7.5);
      say(loss, '120'); assert.ok(shown().waste.FLOORING === 7.5 && loss.textContent.includes(t('schedule.err.waste')), 'no more than all of it');
      pick.value = 'doors'; pick.dispatchEvent(new Event('change'));
      await waitFor(() => root.textContent.includes(t('schedule.note', { n: 2, rows: 2 })), 10000, 'doors again');
      assert.equal(root.querySelector('[data-schedule-cutting-stock]'), null, 'only for a cutting plan');
      /** @type {any} */ (await waitFor(() => root.querySelector('[data-model-save] button'), 5000, 'save')).click();
      const box = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open] input, dialog[open] dm-input'), 3000, 'the name'));
      box.value = 'Sparad dörrförteckning'; box.dispatchEvent(new Event('input', { bubbles: true }));
      const ok = await waitFor(() => Array.from(document.querySelectorAll('dialog[open] dm-button')).find((x) => x.textContent.trim() === t('common.ok')), 5000, 'OK');
      /** @type {any} */ (ok.querySelector('button')).click();
      const saved = await waitFor(async () => (await datasets.list()).find((d) => d.name === 'Sparad dörrförteckning'), 10000, 'the schedule saved');
      made.push(saved.id);
      const meta = await datasets.get(saved.id);
      assert.equal(meta.source.tool, 'model:schedule');
      assert.equal(meta.rowCount, 2);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
      for (const id of made.reverse()) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);
})();

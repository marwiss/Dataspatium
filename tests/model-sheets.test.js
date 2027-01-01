// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the model's own drawings (viz/model-sheets, PLAN 28.6): a floor plan per storey cut 1.2 m above the floor, with the rooms
 * named and their areas, the overall measures and the section marks, the north arrow turned to the model's north and the declaration
 * of the model's coordinates instead of a base map; a section with the storeys' levels; the elevations (data/model-elevations) with
 * the near hiding the far and only the edges where a surface turns; the scale chosen to fit A3; and the PDF in Exportera from an IFC
 * model, marked with the file's SHA-256. K7: the definition kept with the model and not in its IFC file (data/model-drawings),
 * the cut height, the section's line and the view depth, the styles by class, Status and material, the demolition plan, labels from
 * a chosen path, the chains of measures, the document in the title block and the SVG beside the PDF.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;

  /** A storey of 8 × 10 m with two rooms, as data/photo-plans gives it. */
  function storey() {
    const ring = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0];
    const tris = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y1, x0, y0, x1, y1, x0, y1];
    return {
      name: 'Plan 1', floor: 0, box: [0, 0, 8, 10], walls: ring(0, 0, 8, 10).concat(ring(0.2, 0.2, 7.8, 9.8), [4, 0.2, 4, 9.8]), truncated: false,
      rooms: [{ name: '101 Kök', tris: tris(0.2, 0.2, 4, 9.8), outline: ring(0.2, 0.2, 4, 9.8) }, { name: '', tris: tris(4, 0.2, 7.8, 9.8), outline: ring(4, 0.2, 7.8, 9.8) }],
    };
  }
  const facts = { model: 'Provhuset', file: 'provhuset.ifc', sha256: 'ab'.repeat(32), date: '2026-12-06' };

  test('model sheets: a floor plan names its rooms with their areas, measures the building and turns the north arrow', async (assert) => {
    const sheets = D.require('viz/model-sheets');
    const planSheet = D.require('viz/plan-sheet');
    assert.ok(Math.abs(sheets.areaOf([0, 0, 4, 0, 4, 3]) - 6) < 1e-9, 'a triangle\'s area');
    const o = sheets.planSheetOf(storey(), { facts, north: { rotation: 30, from: 'map' }, sections: [{ id: 'A', axis: 'y', at: 5 }, { id: 'B', axis: 'x', at: 4 }], sheet: [1, 3] });
    assert.equal(o.facts.scale, 100, 'an 8 × 10 m house with its margins fits A3 at 1:100: ' + o.facts.scale);
    assert.equal(sheets.scaleFor([0, 0, 3, 4]), 50, 'a small shed at 1:50');
    assert.deepEqual(o.facts.rooms.map((r) => r.area), [36.5, 36.5], 'the rooms\' floor areas');
    const sheet = planSheet.build(o);
    assert.equal(sheet.pages.length, 1);
    assert.equal(sheet.scale, 100, 'the sheet keeps the scale');
    const svg = sheet.pages[0];
    // Numbers may be grouped with a (narrow) no-break space, written as a character or an entity.
    const flat = svg.replace(/[\s  ]|&#160;|&#8239;|&#x202f;|&#xa0;|&nbsp;/gi, '');
    for (const text of ['101 Kök', t('drawing.room.unnamed'), '36,5 m²', t('drawing.decl.north.map'), t('drawing.page', { n: 1, of: 3 }), 'abababababababab', '8 000', '10 000'])
      assert.ok(flat.includes(text.replace(/[\s  ]/g, '')), 'the sheet says ' + text);
    assert.ok(!svg.includes(t('plan.sheet.base')), 'no base map is declared');
    assert.ok(/rotate\(|matrix\(/.test(svg), 'the north arrow is turned');
    // A larger building takes a smaller scale.
    assert.equal(sheets.scaleFor([0, 0, 40, 25]), 200, 'a 40 m building at 1:200');
  });

  test('model sheets: a section\'s line goes past the texts it would go through (G574)', async (assert) => {
    const past = D.require('viz/sheet-room').past; const wrong = /** @type {string[]} */ ([]); const check = (/** @type {any} */ ok, /** @type {string} */ what) => { if (!ok) wrong.push(what); };
    const two = JSON.stringify(past([0, 0], [100, 0], [{ at: [50, 0], angle: 0, size: [9, 3] }]).map((x) => x.map((p) => p.map((v) => Math.round(v * 10) / 10)))); check(two === '[[[0,0],[44.5,0]],[[55.5,0],[100,0]]]', two);
    check(past([0, 0], [100, 0], [{ at: [50, 9], angle: 0, size: [9, 3] }]).length === 1, 'a text beside it'); check(past([0, 0], [100, 0], [{ at: [50, 4], angle: Math.PI / 2, size: [9, 3] }]).length === 2, 'a text that stands');
    // Through the first room's name, on the sheet as it is drawn.
    const sheets = D.require('viz/model-sheets'); const at = sheets.planSheetOf(storey(), { facts, sheet: [1, 1] }).facts.roomsAt[0];
    const pieces = (/** @type {number} */ y) => { const svg = D.require('viz/plan-sheet').build(sheets.planSheetOf(storey(), { facts, sections: [{ id: 'A', axis: 'y', at: y }], sheet: [1, 1] })).pages[0]; return (svg.match(/stroke-dasharray="6[ ,]/g) || []).length; };
    check(pieces(at[1] + 1.3) >= 1 && pieces(at[1]) > pieces(at[1] + 1.3), `through the name ${pieces(at[1])}, beside it ${pieces(at[1] + 1.3)}`);
    assert.deepEqual(wrong, [], wrong.join('\n'));
  });

  const G = (n) => '0Sheet' + String(n).padStart(16, '0');
  /**
   * A storey in millimetres at (10, 20) m: a wall with an axis from (0, 0) to (8, 0), a wall of 0.2 × 6 m with only its body, a door
   * at (1, −0.1) whose OperationType comes from its type (SINGLE_SWING_RIGHT), a double door with its own and a window, each with a
   * body of 0.9 (1.6, 1.2) × 0.1 m from its placement.
   */
  const FILLS = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');", "FILE_NAME('fills.ifc','2026-12-06T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPROJECT('" + G(1) + "',$,'Fills',$,$,$,$,(#9),#2);", '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);',
    "#9=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#10,$);", '#10=IFCAXIS2PLACEMENT3D(#11,$,$);', '#11=IFCCARTESIANPOINT((0.,0.,0.));', '#12=IFCDIRECTION((0.,0.,1.));',
    "#20=IFCBUILDINGSTOREY('" + G(20) + "',$,'Plan 1',$,$,#21,$,$,.ELEMENT.,0.);", '#21=IFCLOCALPLACEMENT($,#22);', '#22=IFCAXIS2PLACEMENT3D(#23,$,$);', '#23=IFCCARTESIANPOINT((10000.,20000.,0.));',
    "#30=IFCWALL('" + G(30) + "',$,'V1',$,$,#31,#34,$,.SOLIDWALL.);", '#31=IFCLOCALPLACEMENT(#21,#10);',
    '#34=IFCPRODUCTDEFINITIONSHAPE($,$,(#35));', "#35=IFCSHAPEREPRESENTATION(#9,'Axis','Curve2D',(#36));", '#36=IFCPOLYLINE((#37,#38));', '#37=IFCCARTESIANPOINT((0.,0.));', '#38=IFCCARTESIANPOINT((8000.,0.));',
    "#40=IFCWALL('" + G(40) + "',$,'V2',$,$,#41,#44,$,.SOLIDWALL.);", '#41=IFCLOCALPLACEMENT(#21,#42);', '#42=IFCAXIS2PLACEMENT3D(#43,$,$);', '#43=IFCCARTESIANPOINT((8000.,0.,0.));',
    '#44=IFCPRODUCTDEFINITIONSHAPE($,$,(#45));', "#45=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#46));", '#46=IFCEXTRUDEDAREASOLID(#47,#10,#12,2500.);',
    '#47=IFCRECTANGLEPROFILEDEF(.AREA.,$,#48,200.,6000.);', '#48=IFCAXIS2PLACEMENT2D(#49,$);', '#49=IFCCARTESIANPOINT((0.,3000.));',
    // The doors and the window: a body of the width × 0.1 m from the placement, so that the panel's face is at y = 0.1 m.
    "#50=IFCDOOR('" + G(50) + "',$,'Dörr 1',$,$,#51,#54,'D1',2100.,900.,.DOOR.,$,$);", '#51=IFCLOCALPLACEMENT(#21,#52);', '#52=IFCAXIS2PLACEMENT3D(#53,$,$);', '#53=IFCCARTESIANPOINT((1000.,-100.,0.));',
    '#54=IFCPRODUCTDEFINITIONSHAPE($,$,(#55));', "#55=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#56));", '#56=IFCEXTRUDEDAREASOLID(#57,#10,#12,2100.);',
    '#57=IFCRECTANGLEPROFILEDEF(.AREA.,$,#58,900.,100.);', '#58=IFCAXIS2PLACEMENT2D(#59,$);', '#59=IFCCARTESIANPOINT((450.,50.));',
    "#60=IFCDOORTYPE('" + G(60) + "',$,'DT1',$,$,$,$,$,$,.DOOR.,.SINGLE_SWING_RIGHT.,.F.,$);", "#61=IFCRELDEFINESBYTYPE('" + G(61) + "',$,$,$,(#50),#60);",
    "#70=IFCDOOR('" + G(70) + "',$,'Pardörr',$,$,#71,#74,'D2',2100.,1600.,.DOOR.,.DOUBLE_DOOR_SINGLE_SWING.,$);", '#71=IFCLOCALPLACEMENT(#21,#72);', '#72=IFCAXIS2PLACEMENT3D(#73,$,$);', '#73=IFCCARTESIANPOINT((4000.,-100.,0.));',
    '#74=IFCPRODUCTDEFINITIONSHAPE($,$,(#75));', "#75=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#76));", '#76=IFCEXTRUDEDAREASOLID(#77,#10,#12,2100.);',
    '#77=IFCRECTANGLEPROFILEDEF(.AREA.,$,#78,1600.,100.);', '#78=IFCAXIS2PLACEMENT2D(#79,$);', '#79=IFCCARTESIANPOINT((800.,50.));',
    "#80=IFCWINDOW('" + G(80) + "',$,'Fönster',$,$,#81,#84,'F1',1200.,1200.,.WINDOW.,.SINGLE_PANEL.,$);", '#81=IFCLOCALPLACEMENT(#21,#82);', '#82=IFCAXIS2PLACEMENT3D(#83,$,$);', '#83=IFCCARTESIANPOINT((6000.,-100.,900.));',
    '#84=IFCPRODUCTDEFINITIONSHAPE($,$,(#85));', "#85=IFCSHAPEREPRESENTATION(#9,'Body','SweptSolid',(#86));", '#86=IFCEXTRUDEDAREASOLID(#87,#10,#12,1200.);',
    '#87=IFCRECTANGLEPROFILEDEF(.AREA.,$,#88,1200.,100.);', '#88=IFCAXIS2PLACEMENT2D(#89,$);', '#89=IFCCARTESIANPOINT((600.,50.));',
    "#90=IFCRELCONTAINEDINSPATIALSTRUCTURE('" + G(90) + "',$,$,$,(#30,#40,#50,#70,#80),#20);",
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n');

  test('model sheets: a floor plan measures every wall along its axis, draws the doors\' leaves after their OperationType and tags the doors and windows', async (assert) => {
    const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
    const planSheet = D.require('viz/plan-sheet');
    const plan = await D.require('data/ifc-step').plan(new TextEncoder().encode(FILLS));
    const step = plan.storeys[0];
    assert.deepEqual(step.fills.map((f) => [f.tag, f.type, f.width, f.operation, f.origin, f.angle]),
      [['D1', 'IfcDoor', 0.9, 'SINGLE_SWING_RIGHT', [1, -0.1], 0], ['D2', 'IfcDoor', 1.6, 'DOUBLE_DOOR_SINGLE_SWING', [4, -0.1], 0], ['F1', 'IfcWindow', 1.2, null, [6, -0.1], 0]],
      'the doors and the window in the storey\'s plane, a door\'s OperationType its own or its type\'s');
    assert.deepEqual(step.fills.map((f) => !!f.hand), [true, false, false], 'whose type states a hand');
    const walls = sheets.wallLinesOf(step);
    assert.deepEqual(walls.map((w) => [w.a.map((v) => Math.round(v * 1000) / 1000), w.b.map((v) => Math.round(v * 1000) / 1000), Math.round(w.length * 1000)]),
      [[[10, 20], [18, 20], 8000], [[18, 26], [18, 20], 6000]], 'along the axis, and along the middle of a body without one, in the model\'s coordinates');
    const fills = sheets.fillsOf(step);
    const one = fills[0];
    // A right-hand door: hinged at x = 0.9 m of its frame, the leaf open square to the opening from the panel's face (y = 0.1 m).
    const round = (p) => p.map((v) => Math.round(v * 1000) / 1000);
    assert.deepEqual(one.lines[0].map(round), [[11.9, 20], [11.9, 20.9]], 'the leaf from the hinge, open toward +y');
    assert.deepEqual([round(one.lines[1][0]), round(one.lines[1][16])], [[11.9, 20.9], [11, 20]], 'the swing back to where it closes');
    assert.deepEqual(fills.map((f) => [f.label, f.leaves, f.lines.length]), [['D1', 1, 2], ['D2', 2, 4], ['F1', 0, 0]], 'two leaves for a double door, none for a window');
    const storey = { name: 'Plan 1', floor: 0, box: [10, 19, 18, 26], walls: [10, 19.9, 18, 19.9, 18, 19.9, 18, 26, 18, 26, 10, 26, 10, 26, 10, 19.9], rooms: [] };
    const o = sheets.planSheetOf(storey, { facts, step, sheet: [1, 1] });
    assert.deepEqual(o.facts.walls, [8000, 6000]);
    assert.deepEqual(o.facts.fills.map((f) => [f.label, f.kind, f.operation]), [['D1', 'door', 'SINGLE_SWING_RIGHT'], ['D2', 'door', 'DOUBLE_DOOR_SINGLE_SWING'], ['F1', 'window', null]]);
    const flat = planSheet.build(o).pages[0].replace(/[\s  ]|&#160;|&#8239;|&#x202f;|&#xa0;|&nbsp;/gi, '');
    for (const text of ['D1', 'D2', 'F1', '6000']) assert.ok(flat.includes(text), 'the sheet says ' + text);
    // Without the file's plan the sheet is drawn as before.
    assert.deepEqual(sheets.planSheetOf(storey, { facts }).facts.walls, []);
  });

  test('model sheets P-552: a door or a window that has a plan symbol in the file is drawn with it, its type\'s too, turned and mirrored, and never with half of one', async (assert) => {
    const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
    const step = D.require('data/ifc-step');
    const symbols = [
      "#200=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Plan',2,1.E-5,#201,$);", '#201=IFCAXIS2PLACEMENT2D(#202,$);', '#202=IFCCARTESIANPOINT((0.,0.));',
      "#203=IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Annotation','Plan',*,*,*,*,#200,$,.PLAN_VIEW.,$);",
      // The type's symbol: the leaf open from the hinge at x = 900, and its swing, a trimmed circle about the hinge.
      "#210=IFCREPRESENTATIONMAP(#201,#211);", "#211=IFCSHAPEREPRESENTATION(#203,'Annotation','GeometricCurveSet',(#212));", '#212=IFCGEOMETRICCURVESET((#213,#216));',
      '#213=IFCPOLYLINE((#214,#215));', '#214=IFCCARTESIANPOINT((900.,100.));', '#215=IFCCARTESIANPOINT((900.,1000.));',
      '#216=IFCTRIMMEDCURVE(#217,(#215),(#220),.T.,.CARTESIAN.);', '#217=IFCCIRCLE(#218,900.);', '#218=IFCAXIS2PLACEMENT2D(#214,$);', '#220=IFCCARTESIANPOINT((0.,100.));',
      // Door 1 takes it as it is; door 2 mirrored in its second axis and moved, so that it opens the other way.
      '#221=IFCMAPPEDITEM(#210,#222);', '#222=IFCCARTESIANTRANSFORMATIONOPERATOR2D($,$,#202,$);', "#223=IFCSHAPEREPRESENTATION(#203,'Annotation','MappedRepresentation',(#221));",
      '#230=IFCMAPPEDITEM(#210,#231);', '#231=IFCCARTESIANTRANSFORMATIONOPERATOR2D(#232,#233,#234,1.);', '#232=IFCDIRECTION((1.,0.));', '#233=IFCDIRECTION((0.,-1.));', '#234=IFCCARTESIANPOINT((700.,0.));',
      "#235=IFCSHAPEREPRESENTATION(#203,'Annotation','MappedRepresentation',(#230));",
      // The window: two lines, the second a curve the reader follows or not.
      "#240=IFCSHAPEREPRESENTATION(#203,'Annotation','Curve2D',(#241,#244));", '#241=IFCPOLYLINE((#202,#243));', '#243=IFCCARTESIANPOINT((1200.,0.));',
    ];
    const withSymbols = (second) => FILLS.replace("(#55));", '(#55,#223));').replace("(#75));", '(#75,#235));').replace("(#85));", '(#85,#240));').replace(/ENDSEC;\nEND-ISO/, () => symbols.concat(second).join('\n') + '\nENDSEC;\nEND-ISO');
    const plan = async (text) => (await step.plan(new TextEncoder().encode(text))).storeys[0];
    const near = (got, want, what) => { got.flat().forEach((v, i) => assert.ok(Math.abs(v - want.flat()[i]) < 0.001, what + ': ' + JSON.stringify(got))); assert.equal(got.length, want.length, what); };
    const read = await plan(withSymbols(['#244=IFCPOLYLINE((#245,#246));', '#245=IFCCARTESIANPOINT((0.,60.));', '#246=IFCCARTESIANPOINT((1200.,60.));']));
    const [one, two, three] = sheets.fillsOf(read);
    assert.equal(one.lines.length, 2, 'the leaf and its swing');
    near(one.lines[0], [[11.9, 20], [11.9, 20.9]], 'the type\'s leaf at the door, in the model\'s coordinates');
    const swing = one.lines[1];
    near([swing[0], swing[swing.length - 1]], [[11.9, 20.9], [11, 20]], 'the swing');
    assert.ok(swing.every((p) => Math.abs(Math.hypot(p[0] - 11.9, p[1] - 20) - 0.9) < 0.003), 'a true arc');
    near(two.lines[0], [[15.6, 19.8], [15.6, 18.9]], 'mirrored: the leaf opens the other way');
    near(three.lines[1], [[16, 19.96], [17.2, 19.96]], 'the window\'s own symbol, which the drawings have none for');
    assert.deepEqual([one.label, one.leaves, two.leaves], ['D1', 1, 2], 'the tag and the operation as before');
    // A spline is not followed: the whole symbol is left out, and the drawing's own takes its place.
    const half = await plan(withSymbols(['#244=IFCBSPLINECURVE(3,(#202,#243,#202,#243),.UNSPECIFIED.,.F.,.F.);']));
    assert.deepEqual(half.fills.map((f) => (f.symbol || []).length), [2, 2, 0]);
    // A map of itself, and symbols without end, are given up.
    const loop = await plan(withSymbols(['#244=IFCMAPPEDITEM(#250,$);', '#250=IFCREPRESENTATIONMAP(#201,#240);']));
    assert.equal(loop.fills[2].symbol, undefined, 'a map of itself');
    const many = await plan(withSymbols(['#244=IFCGEOMETRICCURVESET((' + Array(5000).fill('#241').join(',') + '));']));
    assert.equal(many.fills[2].symbol, undefined, 'too many curves');
    // The same curves in a context that is not seen in plan are no symbol.
    const side = await plan(withSymbols(['#244=IFCPOLYLINE((#202,#243));']).replace('.PLAN_VIEW.', '.ELEVATION_VIEW.'));
    assert.deepEqual(side.fills.map((f) => f.symbol), [undefined, undefined, undefined]);
    assert.deepEqual(sheets.fillsOf(side).map((f) => f.lines.length), [2, 4, 0]);
  });

  test('model sheets: a section shows its cut and the storeys\' levels, without a north arrow', async (assert) => {
    const sheets = D.require('viz/model-sheets');
    const planSheet = D.require('viz/plan-sheet');
    const segments = [0, 0, 8, 0, 8, 0, 8, 6, 8, 6, 0, 6, 0, 6, 0, 0, 0, 3, 8, 3];
    const o = sheets.sectionSheetOf({ id: 'A', axis: 'y', at: 5, segments, storeys: [{ name: 'Plan 1', floor: 0 }, { name: 'Plan 2', floor: 3 }] }, { facts, sheet: [3, 3] });
    assert.equal(o.facts.levels, 2);
    const svg = planSheet.build(o).pages[0];
    for (const text of [t('drawing.section', { name: 'A-A' }), 'Plan 2 +3,00', t('drawing.decl.section.y', { at: '5,00' })]) assert.ok(svg.includes(text), 'the section says ' + text);
    assert.ok(!svg.includes('>N<'), 'no north arrow on a section');
  });

  test('permit package: the model, its drawings and the report with every file\'s SHA-256, for a permit or an advance notice', async (assert) => {
    const pkg = await D.ensure(['kontrollera'], () => D.require('data/permit-package'));
    const zip = D.require('platform/storage/zip');
    const components = D.require('platform/components');
    const report = { ready: false, missing: 1, ids: [{ name: 'Rum med användning', status: 'fail', failed: 2, instructions: 'Ge rummen en användning.', examples: ['#12 IfcSpace'] }, { name: 'Fastigheten', status: 'pass', failed: 0, examples: [] }],
      schema: { errors: 0, warnings: 0, examples: [] }, georef: null, place: { georeferenced: true, basis: 'detaljplan', plan: 'Provplanen', land: 'Provbyn 1:1' } };
    const model = { name: 'provhuset.ifc', bytes: new TextEncoder().encode('ISO-10303-21;\nEND-ISO-10303-21;\n') };
    const got = await pkg.build({ model, drawings: new Blob([new TextEncoder().encode('%PDF-1.4 test')]), report, facts: { model: 'Provhuset', date: '2026-12-06' } });
    assert.equal(got.kind, 'permit');
    assert.equal(got.files.length, 3, 'the model, the drawings and the report');
    const files = await zip.readZip(got.blob);
    const index = JSON.parse(new TextDecoder().decode(files[t('permitpkg.index') + '.json']));
    assert.equal(index.format, 'dataspatium-permit-package/1');
    for (const f of index.files) assert.equal(await components.sha256Hex(files[f.path]), f.sha256, f.path + ' has the checksum the contents say');
    assert.equal(index.files[0].sha256, await components.sha256Hex(model.bytes), 'the model as it is');
    const text = new TextDecoder().decode(files[`${t('permit.title')} Provhuset.txt`]);
    assert.ok(text.includes(t('permit.notready', { n: 1 })) && text.includes('Ge rummen en användning.') && text.includes('#12 IfcSpace') && text.includes('Provplanen') && text.includes(t('permit.support')), text.slice(0, 400));
    const contents = new TextDecoder().decode(files[t('permitpkg.index') + '.txt']);
    assert.ok(contents.includes(index.files[1].sha256) && contents.includes(t('permitpkg.siteplan')), 'the contents for a person');
    // The site plan is one of the drawings, with its checksum, and the contents no longer ask for it (P-480).
    const whole = await pkg.build({ model, drawings: null, sitePlan: new Blob([new TextEncoder().encode('%PDF-1.4 site')]), report, facts: { model: 'Provhuset', date: '2026-12-06' } });
    const inside = await zip.readZip(whole.blob);
    const at = whole.files.find((f) => f.path === `${t('permitpkg.folder.drawings')}/${t('siteplan.title')} Provhuset.pdf`);
    assert.ok(at && at.sha256 === await components.sha256Hex(inside[at.path]), 'the site plan in the package');
    assert.ok(!new TextDecoder().decode(inside[t('permitpkg.index') + '.txt']).includes(t('permitpkg.siteplan')), 'not to attach on its own');
    // The building as map data (P-1089), or why it is not there.
    const mapped = await pkg.build({ model, drawings: null, building: { blob: new Blob(['{"type":"FeatureCollection"}']), note: 'Taket slöts plant.' }, report, facts: { model: 'Provhuset', date: '2026-12-06' } });
    const geo = await zip.readZip(mapped.blob); const place = `${t('permitpkg.folder.geodata')}/${t('permitpkg.building.file', { model: 'Provhuset' })}.geojson`;
    const say = (x) => new TextDecoder().decode(x[t('permitpkg.index') + '.txt']);
    assert.ok(geo[place] && mapped.files.some((f) => f.path === place) && say(geo).includes(t('permitpkg.building')) && say(geo).includes('Taket slöts plant.'), Object.keys(geo).join(', '));
    const lacking = await zip.readZip((await pkg.build({ model, drawings: null, building: { error: 'Ändamål saknas.' }, report, facts: { model: 'Provhuset', date: '2026-12-06' } })).blob);
    assert.ok(!lacking[place] && say(lacking).includes(t('permitpkg.building.none', { message: 'Ändamål saknas.' })), 'left out, and said');
    // Drawings that could not be made (P-1226): the contents say so and why, claim nothing about drawings, and the reader keeps it.
    const without = await pkg.build({ model, drawings: null, why: { drawings: 'Modellen har ingen geometri att rita.' }, report, facts: { model: 'Provhuset', date: '2026-12-06' } });
    const told = await zip.readZip(without.blob);
    assert.ok(say(told).includes(t('permitpkg.drawings.none') + ' ' + t('permitpkg.why', { message: 'Modellen har ingen geometri att rita.' })) && say(told).includes(t('permitpkg.note.made.report')) && !say(told).includes(t('permitpkg.note.made')), say(told));
    assert.deepEqual(without.missing.map((x) => x.part), ['drawings', 'siteplan', 'building']); assert.ok(!contents.includes(t('permitpkg.drawings.none')) && !index.missing.some((x) => x.part === 'drawings'), 'nothing said when they are there');
    const kept = await D.require('io/importers/permit-package').read(new File([without.blob], 'paket.zip')); assert.equal(kept.index.missing[0].part, 'drawings');
    // Without a detailed plan the package is also for an advance notice.
    const notice = await pkg.build({ model, drawings: null, report: Object.assign({}, report, { place: { georeferenced: true, basis: 'ingen' } }), facts: { model: 'Provhuset', date: '2026-12-06' } });
    assert.ok(notice.kind === 'notice' && notice.files.length === 2 && notice.name.startsWith(t('permitpkg.title.notice', { model: 'Provhuset' })), notice.name);
  });

  test('model sheets: an elevation draws each element far to near with its outline, not its triangles, and names the side by the compass', async (assert) => {
    const el = D.require('data/model-elevations');
    // Two boxes as triangles: a house 8 × 10 × 6 m and a shed 2 × 2 × 2 m behind it (larger y), seen from the side facing −Y.
    const box = (x0, y0, z0, x1, y1, z1) => {
      const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      const faces = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [0, 3, 2, 1], [4, 5, 6, 7]];
      const positions = v.flat(); const index = [];
      for (const f of faces) index.push(f[0], f[1], f[2], f[0], f[2], f[3]);
      return { positions, index };
    };
    const house = box(0, 0, 0, 8, 10, 6); const shed = box(3, 12, 0, 5, 14, 2);
    const meshes = { batches: [house, shed], byElement: new Map([[1, [0, 0, 36]], [2, [1, 0, 36]]]) };
    const same = (x, y, z) => [x, y, z];
    const front = await el.elevationAsync(meshes, [1, 2], '-y', same);
    assert.deepEqual(front.elements.map((e) => e.id), [2, 1], 'the shed behind is drawn first, the house over it');
    assert.deepEqual(front.box, [0, 0, 8, 6]);
    const houseEdges = front.elements[1].edges;
    const diagonal = (e) => { for (let i = 0; i < e.length; i += 4) if (e[i] !== e[i + 2] && e[i + 1] !== e[i + 3]) return true; return false; };
    assert.ok(!diagonal(houseEdges), 'no triangulation lines');
    assert.ok(houseEdges.length / 4 >= 4, 'the outline is drawn: ' + houseEdges.length / 4);
    assert.ok(front.elements[1].tris.length >= 12 && !front.truncated, 'the face is filled');
    const side = await el.elevationAsync(meshes, [1, 2], '+x', same);
    assert.deepEqual(side.box, [0, 0, 14, 6], 'seen from +X the width runs along Y');
    assert.deepEqual(Object.keys(el.SIDES).map((k) => el.compassOf(k, { rotation: 0 })), ['s', 'e', 'n', 'w'], 'with +Y north');
    assert.deepEqual(Object.keys(el.SIDES).map((k) => el.compassOf(k, { rotation: 90 })), ['e', 'n', 'w', 's'], 'with the model\'s X towards north');
    const sheets = D.require('viz/model-sheets');
    const o = sheets.elevationSheetOf(Object.assign({ side: '-y', compass: 's', storeys: [{ name: 'Plan 1', floor: 0 }, { name: 'Plan 2', floor: 3 }] }, front), { facts, sheet: [5, 8] });
    const svg = D.require('viz/plan-sheet').build(o).pages[0];
    for (const text of [t('drawing.elevation.s'), 'Plan 2 +3,00', t('drawing.decl.elevation', { towards: '+Y' })]) assert.ok(svg.includes(text), 'the elevation says ' + text);
    assert.ok(!svg.includes('>N<'), 'no north arrow on an elevation');
    assert.equal(o.facts.elements, 2);
  });

  test('model sheets: an IFC model gives a plan per storey, two sections and four elevations, as a PDF in Exportera', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const importer = D.require('io/import');
    const datasets = D.require('data/datasets');
    const exporter = D.require('io/export');
    let house = null;
    try {
      house = await importer.run(fixtures.ifcFile({ walls: 2, spaces: true }), { format: 'model' }, null, 'Ritningshuset');
      assert.ok(exporter.formatsFor(house).some((f) => f.id === 'model-drawings'), 'offered for an IFC model');
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
      const got = await sheets.sheetsOf(house);
      assert.equal(got.sheets.length, 8, 'two storeys, two sections and four elevations');
      const first = got.sheets[0];
      assert.ok(first.facts.rooms.some((r) => r.name === '101 Kök' && r.area > 0), 'the kitchen with its area: ' + JSON.stringify(first.facts.rooms));
      // The marks of the other sheets on a plan (P-909): the sections' and the elevations' with their sheets' numbers.
      assert.deepEqual(first.facts.marks, { sections: [['A', [3]], ['B', [4]]], elevations: [['-y', [5]], ['+x', [6]], ['+y', [7]], ['-x', [8]]] }, 'where each is drawn: ' + JSON.stringify(first.facts.marks));
      const said = D.require('viz/plan-sheet').build(first).pages[0];
      for (const [name, n] of [['s', 5], ['e', 6], ['n', 7], ['w', 8]]) assert.ok(said.includes(`${t('drawing.elevation.' + name)}, ${t('drawing.mark.sheet', { n })}<`), 'the mark of the elevation ' + name);
      assert.equal(said.split(`>${t('drawing.mark.sheet', { n: 3 })}<`).length, 3, 'section A says its sheet at both ends');
      // On one sheet with the plan a drawing's mark has no number, a detail says the sheet it is on, and a side drawn twice says both.
      const storey1 = got.drawings[0].storey;
      const set = await sheets.sheetsOf(house, { drawings: [{ kind: 'plan', storey: storey1, also: [{ kind: 'section', id: 'A', axis: 'y' }] }, { kind: 'elevation', side: '-y' }, { kind: 'plan', storey: storey1, crop: [0, 0, 1, 1], detail: 'D1' }, { kind: 'elevation', side: '-y', hidden: 'dashed' }, { kind: 'plan', storey: storey1 }] });
      const joint = (set.sheets[0].cells || [])[0]; assert.deepEqual(joint.facts.marks, { sections: [['A', [1]]], elevations: [['-y', [2, 4]]] }, 'the marks of the shared sheet');
      const alone = D.require('viz/plan-sheet').build(set.sheets[4]).pages[0]; const shared = D.require('viz/plan-sheet').build(set.sheets[0]).pages[0];
      assert.ok(alone.includes(t('drawing.mark.sheet', { n: '2, 4' })) && alone.includes(`>${t('drawing.mark.sheet', { n: 1 })}<`), 'both sheets of the side, and the section\'s');
      assert.ok(!shared.includes(`>${t('drawing.mark.sheet', { n: 1 })}<`), 'nothing said of the sheet it is on');
      assert.ok(new RegExp(`${t('drawing.detail', { name: 'D1' })}[^<]*, ${t('drawing.mark.sheet', { n: 3 })}<`).test(alone), 'the detail\'s sheet');
      // An elevation's mark keeps clear of the sections' letters: beside them along a long side, outside them on a short one.
      const place = (ext, taken) => D.require('viz/sheet-marks').placesOf([{ side: '-x', name: 'Fasad mot väster', sheets: [8] }], { ext, scale: 100, margin: 2, off: () => 10, taken: () => taken })[0];
      const long = place([0, 0, 8, 20], [10]); const short = place([0, 0, 8, 1], [0.5]);
      assert.ok(long.off === 10 && Math.abs(long.along - 10) * 10 > 29, 'clear along the side: ' + JSON.stringify(long)); assert.ok(short.off === 26 && short.along === 0.5, 'outside the letters: ' + JSON.stringify(short));
      const section = got.sheets[2];
      assert.ok(section.facts.levels === 2 && section.facts.height > 2, 'the section spans the storeys: ' + JSON.stringify(section.facts));
      const fronts = got.sheets.slice(4);
      assert.deepEqual(fronts.map((x) => x.facts.compass), ['s', 'e', 'n', 'w'], 'named by the compass: ' + JSON.stringify(fronts.map((x) => x.facts)));
      assert.ok(fronts.every((x) => x.facts.elements > 0 && x.facts.height > 2), 'each elevation shows the building');
      const sha = (got.sheets[0].site.title.find((r) => /SHA-256/.test(r.text)) || {}).text || '';
      assert.ok(/SHA-256 [0-9a-f]{16}/.test(sha), 'marked with the file\'s checksum: ' + sha);
      // A saved picture of one drawing is that drawing's sheet, never the 3D view.
      const picture = { kind: 'model', name: 'Sektion', datasetId: house.id, model: { datasetId: house.id, drawing: 2 } };
      const render = D.require('viz/render');
      const page = new TextDecoder('latin1').decode(new Uint8Array(await (await render.toBlob(picture, 'pdf')).arrayBuffer()));
      assert.equal((page.match(/\/Type\s*\/Page\b/g) || []).length, 1, 'the one sheet as a PDF');
      const drawn = await (await render.toBlob(picture, 'svg')).text();
      assert.equal(drawn, await (await sheets.svgOf(house.id, { only: 2 })).text(), 'and as the same SVG');
      assert.equal((await render.toBlob(picture, 'png', { width: 1200, scale: 1 })).type, 'image/png');
      const { blob, filename } = await exporter.exportDataset(house.id, 'model-drawings');
      const head = new TextDecoder().decode(new Uint8Array(await blob.slice(0, 5).arrayBuffer()));
      assert.equal(head, '%PDF-', 'a PDF');
      assert.ok(/\.pdf$/.test(filename), filename);
      const text = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()));
      assert.equal((text.match(/\/Type\s*\/Page\b/g) || []).length, 8, 'eight sheets');
    } finally { if (house) await datasets.remove(house.id).catch(() => {}); }
  }, 60000);
  test('model sheets K7: what is seen is clipped to the view depth, cuts close into rings, chains pass the openings and styles follow Status', async (assert) => {
    const el = D.require('data/model-elevations');
    const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
    const box = (x0, y0, z0, x1, y1, z1) => {
      const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      const index = [];
      for (const f of [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [0, 3, 2, 1], [4, 5, 6, 7]]) index.push(f[0], f[1], f[2], f[0], f[2], f[3]);
      return { positions: v.flat(), index };
    };
    const meshes = { batches: [box(0, 0, 0, 8, 10, 6), box(3, 12, 0, 5, 14, 2)], byElement: new Map([[1, [0, 0, 36]], [2, [1, 0, 36]]]) };
    const same = (x, y, z) => [x, y, z];
    const ids = (got) => got.elements.map((e) => e.id).sort();
    assert.deepEqual(ids(await el.elevationAsync(meshes, [1, 2], '-y', same, { near: 11 })), [2], 'beyond Y = 11 only the shed');
    assert.deepEqual(ids(await el.elevationAsync(meshes, [1, 2], '-y', same, { near: 5, far: 11 })), [1], 'between 5 and 11 only the house');
    const top = await el.elevationAsync(meshes, [1, 2], 'top', same, { near: -1, far: 0.01 });
    assert.deepEqual(ids(top), [1, 2], 'from above, what lies between the floor and a cut at 1 m');
    assert.deepEqual(top.box, [0, 0, 8, 14], 'seen from above the plan is x and y');
    // A square's sides in any order close into one ring; an open line is left out.
    const rings = sheets.ringsOf([1, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 0, 1, 5, 5, 6, 5]);
    assert.equal(rings.length, 1); assert.equal(rings[0].length, 4);
    // Styles: weights by class, ink by Status, dashed when to be demolished, hatched by material; the phases leave out what they should.
    const inks = { ink: '#000000', new: '#c0392b', demolish: '#e69f00' };
    const wall = sheets.styleOf({ cls: 'IfcWall', status: 'DEMOLISH', material: 'Betong, Mineralull' }, inks);
    assert.ok(wall.cut === 0.5 && wall.color === inks.demolish && wall.dash.length === 2 && wall.hatch && wall.hatch.id === 'concrete', JSON.stringify(wall));
    const door = sheets.styleOf({ cls: 'IfcDoor', status: 'NEW', material: '' }, inks);
    assert.ok(door.cut === 0.25 && door.color === inks.new && !door.dash.length && !door.hatch, JSON.stringify(door));
    assert.deepEqual(['NEW', 'EXISTING', 'DEMOLISH', ''].map((status) => [sheets.shows({ status }, 'demolition'), sheets.shows({ status }, 'new'), sheets.shows({ status }, '')]),
      [[false, true, true], [true, true, true], [true, false, true], [true, true, true]]);
    // The chain along the side the doors and the window are in (data/ifc-step's plan of the fixture above).
    const step = (await D.require('data/ifc-step').plan(new TextEncoder().encode(FILLS))).storeys[0];
    const storey = { name: 'Plan 1', floor: 0, box: [10, 19, 18, 26], walls: [10, 19.9, 18, 19.9, 18, 19.9, 18, 26, 18, 26, 10, 26, 10, 26, 10, 19.9], rooms: [] };
    const o = sheets.planSheetOf(storey, { facts, step, labels: new Map([[50, 'EI30']]) });
    assert.deepEqual(o.facts.chains, [{ side: '-y', measures: [1000, 900, 2100, 1600, 400, 1200, 800] }], JSON.stringify(o.facts.chains));
    assert.deepEqual(o.facts.fills.map((f) => f.label), ['EI30', '', ''], 'the chosen value as the label, nothing where it has none');
    const flat = D.require('viz/plan-sheet').build(o).pages[0].replace(/[\s  ]|&#160;|&#8239;|&#x202f;|&#xa0;|&nbsp;/gi, '');
    for (const text of ['EI30', '2100', '1600']) assert.ok(flat.includes(text), 'the sheet says ' + text);
  });

  test('model sheets: the dates of the documents in IFC2X3, which are entities of their own, are read (P-1759)', async (assert) => {
    const drawings = D.require('data/model-drawings'); const m = D.require('tests/fixtures/small-ifc').start({ name: 'handlingar.ifc' });
    const moment = (d, mon, y) => m.add(`IFCDATEANDTIME(#${m.add(`IFCCALENDARDATE(${d},${mon},${y})`)},#${m.add('IFCLOCALTIME(10,30,$,$,$)')})`);
    const doc = (id, rev, made, last) => m.add(`IFCDOCUMENTINFORMATION('${id}','Plan 1',$,$,$,$,$,'${rev}',$,$,${made ? '#' + made : '$'},${last ? '#' + last : '$'},$,$,$,$,.FINAL.)`);
    doc('A-1', 'B', moment(1, 2, 2026), moment(9, 12, 2026)); doc('A-2', 'A', moment(1, 2, 2026)); doc('A-3', 'A');
    const ds = await D.require('io/import').run(new File([m.text().replace("FILE_SCHEMA(('IFC4'))", "FILE_SCHEMA(('IFC2X3'))")], 'handlingar.ifc'), { format: 'model' }, null, 'Handlingar');
    try {
      assert.equal(ds.model.schema, 'IFC2X3');
      const want = [['A-1', '2026-12-09'], ['A-2', '2026-02-01'], ['A-3', '']];
      assert.deepEqual((await drawings.documentsOf(ds.id)).map((x) => [x.identification, x.date]), want, 'the last revision, else the day it was made');
      assert.deepEqual((await drawings.revisionsOf(ds.id)).map((x) => [x.identification, x.date]), want);
    } finally { await D.require('data/datasets').remove(ds.id); }
    return 'ok';
  });

  test('model sheets K7: a definition kept with the model, not in its IFC file, gives a demolition plan, a styled plan, a chosen section and the SVG', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const importer = D.require('io/import');
    const datasets = D.require('data/datasets');
    const exporter = D.require('io/export');
    const model = D.require('data/model');
    const drawings = D.require('data/model-drawings');
    const components = D.require('platform/components');
    let house = null;
    try {
      // The fixture's house with Status on the walls (the first NEW, the rest EXISTING) and a document for the title block.
      const text = fixtures.ifcText({ walls: 2, spaces: true, groups: true }).replace('ENDSEC;\nEND-ISO-10303-21;',
        "#99001=IFCDOCUMENTINFORMATION('A-40-1-101','Plan 1',$,$,$,$,'SHEET','B',$,$,$,'2026-12-19T10:00:00',$,$,$,$,.FINAL.);\nENDSEC;\nEND-ISO-10303-21;");
      house = await importer.run(new File([text], 'rivningshuset.ifc'), { format: 'model' }, null, 'Rivningshuset');
      assert.ok(exporter.formatsFor(house).some((f) => f.id === 'model-drawings-svg'), 'SVG offered beside the PDF');
      const before = await components.sha256Hex((await model.original(house.id)).bytes);
      assert.equal((await drawings.read(house.id)).drawings.length, 8, 'without a definition: two plans, two sections, four elevations');
      assert.deepEqual((await drawings.documentsOf(house.id)).map((x) => [x.identification, x.revision, x.status, x.date]), [['A-40-1-101', 'B', 'FINAL', '2026-12-19']]);
      let wrong = null;
      try { await drawings.write(house.id, { drawings: [{ kind: 'plan', storey: 'Plan 1', labels: 'storey.Height' }] }); } catch (err) { wrong = err; }
      assert.ok(wrong, 'a path the schedules do not read is refused');
      const kept = await drawings.write(house.id, { drawings: [
        { kind: 'plan', storey: 'Plan 1', cut: 1, labels: 'Name', phase: 'demolition', document: 'A-40-1-101' },
        { kind: 'plan', storey: 'Plan 1', phase: 'new' },
        { kind: 'plan', storey: 'Plan 1', include: [{ entity: { name: 'IFCSLAB' } }] },
        { kind: 'section', id: 'C', axis: 'y', at: 0, depth: 5 },
        { kind: 'elevation', side: '-y', bogus: 1 },
        { kind: 'nothing' },
      ] });
      assert.equal(kept.drawings.length, 5, 'what is not a drawing is left out');
      assert.deepEqual(kept.drawings[4], { kind: 'elevation', side: '-y' });
      assert.deepEqual((await drawings.read(house.id)).drawings, kept.drawings, 'read back as kept');
      const after = await model.original(house.id);
      assert.equal(await components.sha256Hex(after.bytes), before, 'the IFC file is the same: no property set or entity of the app');
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
      const got = await sheets.sheetsOf(await datasets.get(house.id));
      assert.equal(got.sheets.length, 5);
      const [demolition, built, slabs, section, front] = got.sheets;
      assert.ok(built.facts.cut >= 2 && built.facts.marked, 'the plan of what will stand marks the new wall: ' + JSON.stringify(built.facts));
      assert.ok(demolition.facts.cut === built.facts.cut - 1 && !demolition.facts.marked, 'the demolition plan leaves out the new wall: ' + JSON.stringify(demolition.facts));
      assert.ok(built.facts.below >= 1, 'what lies below the cut is seen: ' + built.facts.below);
      assert.equal(slabs.facts.cut, 0, 'the rule takes only the slab, which a cut 1.2 m up does not meet');
      assert.ok(section.facts.at === 0 && section.facts.cut >= 4 && section.facts.heights.length >= 2, 'the chosen line cuts the walls of both storeys: ' + JSON.stringify(section.facts));
      assert.equal(front.facts.side, '-y');
      const build = D.require('viz/plan-sheet').build;
      const svg0 = build(demolition).pages[0];
      // The words as the sheet has them, its lines run together (a long text is wrapped).
      const said = (svg) => svg.replace(/<[^>]+>/g, '').replace(/\s+/g, '');
      const esc = (x) => D.require('platform/text').escapeHtml(x).replace(/\s+/g, '');
      for (const words of [t('drawing.plan.demolition').toLocaleUpperCase(D.require('ui/i18n').locale()), 'A-40-1-101 Plan 1', t('drawing.doc.revision', { revision: 'B', status: t('drawing.doc.status.final'), date: '2026-12-19' }), t('drawing.decl.phase.demolition')])
        assert.ok(said(svg0).includes(esc(words)), 'the demolition plan says ' + words);
      const materials = Array.from((await drawings.elementsOf(house.id)).values()).filter((x) => /wall/i.test(x.cls)).map((x) => x.material);
      if (materials.some((m) => /betong/i.test(m))) assert.ok(/stroke-width="0.09/.test(svg0) && !/<pattern/.test(svg0), 'the concrete walls are hatched in the cut, with lines of their own');
      else assert.ok(true, 'the walls\' material: ' + materials.join('; '));
      const svg1 = build(built).pages[0];
      const inks = D.require('viz/theme').tokens().drawing;
      assert.ok(svg1.includes(`stroke="${inks.new}"`), 'the new wall in the ink of the new: ' + inks.new);
      const { blob, filename } = await exporter.exportDataset(house.id, 'model-drawings-svg');
      const all = await blob.text();
      assert.ok(/\.svg$/.test(filename) && all.startsWith('<svg'), filename);
      assert.equal((all.match(/<svg/g) || []).length, 6, 'five sheets in one SVG');
      assert.ok(!/id="ps1-/.test(all), 'each sheet\'s ids its own');
    } finally { if (house) await datasets.remove(house.id).catch(() => {}); }
  }, 90000);
  test('svg-dxf: the lines and arcs become polylines with bulges, y turned up, and inks the nearest index colour', async (assert) => {
    const dxf = await D.ensure(['kontrollera'], () => D.require('viz/svg-dxf'));
    const parts = dxf.partsOf('M0 0L10 0A5 5 0 0 1 10 10Z M20 20L30 20');
    assert.equal(parts.length, 2, 'two parts');
    assert.ok(parts[0].closed && !parts[1].closed, 'the first closed');
    assert.ok(Math.abs(parts[0].points[1][2] - 1) < 1e-9, 'a half circle swept the positive way is bulge 1: ' + parts[0].points[1][2]);
    assert.ok(Math.abs(dxf.partsOf('M0 0A5 5 0 0 0 0 10')[0].points[0][2] + 1) < 1e-9, 'the other way -1');
    assert.equal(dxf.colourOf('#000000'), 7, 'black is 7');
    assert.equal(dxf.colourOf('#e00000'), 1, 'red is 1');
    assert.equal(dxf.colourOf('#ffffff'), null, 'the white paper is left out');
    assert.equal(dxf.colourOf('url(#p1)'), null, 'a pattern has no colour of its own');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="50mm" viewBox="0 0 100 50"><rect x="0" y="0" width="100" height="50" fill="#ffffff"/>' +
      '<path d="M10 10L20 10" fill="none" stroke="#000000" stroke-dasharray="2 1"/><path d="M30 30L40 30L40 40Z" fill="#202020"/>' +
      '<text x="50" y="25" font-size="5" text-anchor="middle" fill="#000000" transform="rotate(-90 50 25)">Våning 1</text></svg>';
    const got = await dxf.toDxf([svg, svg]);
    assert.equal(got.sheets, 2);
    assert.equal(got.entities, 6, 'a line, a fill and a text on each sheet; the paper left out');
    assert.ok(got.text.includes('AC1009') && got.text.includes('$INSUNITS'), 'release 12 in millimetres');
    assert.ok(got.text.includes('V\\U+00E5ning 1'), 'å written as \\U+00E5');
    assert.ok(/\r\n6\r\nDASHED\r\n/.test(got.text), 'the dashed line has the linetype DASHED');
    assert.ok(/\r\n50\r\n90\r\n/.test(got.text), 'the text turned a quarter counter-clockwise');
    assert.ok(/\r\n10\r\n130\r\n20\r\n40\r\n/.test(got.text), 'the second sheet 120 mm along, y up: (10, 10) on it is (130, 40)');
  });

  test('model sheets G8: the drawings as DXF for CAD programs, which the app reads back with their lines and texts', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const importer = D.require('io/import');
    const datasets = D.require('data/datasets');
    const exporter = D.require('io/export');
    let house = null;
    try {
      house = await importer.run(new File([fixtures.ifcText({ walls: 2, spaces: true, groups: true })], 'dxfhuset.ifc'), { format: 'model' }, null, 'DXF-huset');
      assert.ok(exporter.formatsFor(house).some((f) => f.id === 'model-drawings-dxf'), 'DXF offered beside the PDF and the SVG');
      const { blob, filename } = await exporter.exportDataset(house.id, 'model-drawings-dxf', { units: 'sheet' });
      assert.ok(/\.dxf$/.test(filename), filename);
      const text = await blob.text();
      const back = await D.require('data/dxf').read(text);
      assert.equal(back.summary.version, 'AC1009', 'release 12');
      assert.equal(back.summary.units, 'mm', 'in millimetres on the paper');
      const layers = back.summary.layers.map((l) => l.name);
      for (const name of ['LINES', 'FILLS', 'TEXT']) assert.ok(layers.includes(name), 'the layer ' + name + ': ' + layers.join(', '));
      const kinds = new Set(back.rows.map((r) => r[1]));
      assert.ok(kinds.has('POLYLINE') && kinds.has('TEXT'), 'polylines and texts: ' + Array.from(kinds).join(', '));
      const words = back.rows.filter((r) => r[1] === 'TEXT').map((r) => String(r[6] || '')).join(' ');
      assert.ok(words.includes('Plan 1'), 'the storey\'s plan is named: ' + words.slice(0, 200));
      // The eight drawings without a definition (two plans, two sections, four elevations) side by side: A3 sheets, 420 mm wide.
      assert.ok(back.summary.bounds[2] > 7 * 420, 'eight sheets side by side: ' + back.summary.bounds.join(', '));
    } finally { if (house) await datasets.remove(house.id).catch(() => {}); }
  }, 90000);
  test('model sheets B3: a drawing shows only the elements of the phases chosen, with the tasks nested in them, and Visualisera offers the model\'s phases', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const datasets = D.require('data/datasets');
    const drawings = D.require('data/model-drawings');
    const waitFor = async (fn, ms, label) => { const t0 = performance.now(); while (!(await fn())) { if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } };
    let house = null; let form = null; const host = document.createElement('div');
    try {
      // The fixture's house with three phases as ifc-model-ops writes them: Rivning operates on wall 1.1, and Nybyggnad has the task
      // Stomme nested in it, which operates on wall 1.2.
      const base = fixtures.ifcText({ walls: 2, spaces: true });
      const wall = (name) => Number(new RegExp(`#(\\d+)=IFCWALL\\('[^']*',#\\d+,'${name.replace('.', '\\.')}'`).exec(base)[1]);
      const [w1, w2] = [wall('Vägg 1.1'), wall('Vägg 1.2')];
      const text = base.replace('ENDSEC;\nEND-ISO-10303-21;', [
        "#99101=IFCTASK('0PhaseTaskDemolition01',$,'Rivning',$,$,'E1',$,$,$,.F.,$,$,.DEMOLITION.);",
        `#99102=IFCRELASSIGNSTOPROCESS('0PhaseAssignDemolitio1',$,$,$,(#${w1}),$,#99101,$);`,
        "#99103=IFCTASK('0PhaseTaskNewBuilding1',$,'Nybyggnad',$,$,'N1',$,$,$,.F.,$,$,.CONSTRUCTION.);",
        "#99104=IFCRELNESTS('0PhaseNestsNewBuildin1',$,$,$,#99103,(#99105));",
        "#99105=IFCTASK('0PhaseTaskFrameWork001',$,'Stomme',$,$,'N1.1',$,$,$,.F.,$,$,.CONSTRUCTION.);",
        `#99106=IFCRELASSIGNSTOPROCESS('0PhaseAssignFrameWork1',$,$,$,(#${w2}),$,#99105,$);`,
        'ENDSEC;', 'END-ISO-10303-21;'].join('\n'));
      house = await D.require('io/import').run(new File([text], 'fashuset.ifc'), { format: 'model' }, null, 'Fashuset');
      const phases = await drawings.phasesOf(house.id);
      assert.deepEqual(phases.map((p) => [p.name, p.identification, p.type, p.ids]), [['Rivning', 'E1', 'DEMOLITION', [w1]], ['Nybyggnad', 'N1', 'CONSTRUCTION', [w2]], ['Stomme', 'N1.1', 'CONSTRUCTION', [w2]]],
        'each phase with its elements, a phase with those of the tasks nested in it');
      assert.equal(drawings.phaseIds(phases, ['Okänd']), null, 'a phase the model lacks does not filter');
      const kept = await drawings.write(house.id, { drawings: [
        { kind: 'plan', storey: 'Plan 1' },
        { kind: 'plan', storey: 'Plan 1', phases: ['Rivning', 'Rivning', ''] },
        { kind: 'plan', storey: 'Plan 1', phases: ['Nybyggnad'] },
        { kind: 'plan', storey: 'Plan 1', phases: ['Okänd'] },
        { kind: 'elevation', side: '-y', phases: ['Rivning'] },
      ] });
      assert.deepEqual(kept.drawings[1].phases, ['Rivning'], 'each name once');
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
      const got = await sheets.sheetsOf(await datasets.get(house.id));
      const [all, demolition, building, unknown, front] = got.sheets;
      assert.ok(all.facts.cut >= 2, 'everything: ' + JSON.stringify(all.facts));
      assert.deepEqual([demolition.facts.cut, building.facts.cut, unknown.facts.cut], [all.facts.cut - 1, all.facts.cut - 1, all.facts.cut], 'one wall each; a phase the model lacks shows everything');
      const said = (svg) => svg.replace(/<[^>]+>/g, '').replace(/\s+/g, '');
      const esc = (x) => D.require('platform/text').escapeHtml(x).replace(/\s+/g, '');
      const build = D.require('viz/plan-sheet').build;
      assert.ok(said(build(demolition).pages[0]).includes(esc(t('drawing.decl.phases', { names: 'Rivning' }))), 'the sheet says which phase it shows');
      assert.ok(!said(build(unknown).pages[0]).includes(esc(t('drawing.decl.phases', { names: 'Okänd' }))), 'and says nothing of a phase it does not have');
      assert.ok(front.facts && front.facts.side === '-y', 'an elevation of a phase');
      // Visualisera: a box per phase; ticking one keeps it with the drawing.
      await drawings.write(house.id, { drawings: [{ kind: 'plan', storey: 'Plan 1' }] });
      const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form'));
      form = formMod.create(house.id, { index: 0 }, {});
      host.append(form.side, form.preview); document.body.append(host);
      await waitFor(() => host.querySelectorAll('[data-drawing-phase-name]').length === 3, 30000, 'the phases');
      const box = /** @type {any} */ (host.querySelector('[data-drawing-phase-name="Stomme"]'));
      box.checked = true; box.dispatchEvent(new Event('change'));
      await waitFor(async () => JSON.stringify((await drawings.read(house.id)).drawings[0].phases) === '["Stomme"]', 30000, 'the phase kept with the drawing');
      assert.ok(host.querySelector('[data-drawing-phases]').textContent.includes(t('model.phase.type.CONSTRUCTION')), 'each phase with its type');
    } finally {
      if (form) form.dispose(); host.remove();
      if (house) await datasets.remove(house.id).catch(() => {});
    }
  }, 120000);
  test('model sheets P-818: a plan\'s rooms are coloured by name, zone or classification with a legend, printed too and hatched on layers in DXF, and the model is as it was', async (assert) => {
    const datasets = D.require('data/datasets'); const drawings = D.require('data/model-drawings'); const model = D.require('data/model');
    const waitFor = async (fn, ms, label) => { const t0 = performance.now(); while (!(await fn())) { if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } };
    /** The two rooms, one of them in a zone and classified. */
    const zoned = (text) => {
      const rooms = [...text.matchAll(/#(\d+)=\s*IFCSPACE/g)].map((m) => m[1]); const G = (n) => `'${('0Rumsfarg' + String(n).padStart(13, '0')).slice(0, 22)}'`;
      const more = [`#900001=IFCZONE(${G(1)},$,'Dag',$,$,$);`, `#900002=IFCRELASSIGNSTOGROUP(${G(2)},$,$,$,(#${rooms[0]}),$,#900001);`, "#900003=IFCCLASSIFICATIONREFERENCE($,'K1','Matlagning',$,$,$);", `#900004=IFCRELASSOCIATESCLASSIFICATION(${G(3)},$,$,$,(#${rooms[0]}),#900003);`,
        `#900005=IFCSPATIALZONE(${G(4)},$,'Natt',$,$,$,$,$,.OCCUPANCY.);`, `#900006=IFCRELREFERENCEDINSPATIALSTRUCTURE(${G(5)},$,$,$,(#${rooms[1]}),#900005);`];
      return text.replace(/ENDSEC;\s*END-ISO/, more.join('\n') + '\nENDSEC;\nEND-ISO');
    };
    let house = null; let form = null; const host = document.createElement('div');
    try {
      house = await D.require('io/import').run(new File([zoned(D.require('tests/fixtures/drawing-house').ifcText({}))], 'farghus.ifc'), { format: 'model' }, null, 'Kvarnen A-modell');
      const before = (await model.original(house.id)).bytes.slice(); const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form'));
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const colours = D.require('viz/room-colours'); const planSheet = D.require('viz/plan-sheet');
      assert.deepEqual(['Sovrum 1', 'Sovrum 12b', 'WC', '101', 'Rum-3', null].map(colours.useOf), ['Sovrum', 'Sovrum', 'WC', '', 'Rum', '']);
      const scale = colours.scaleOf(new Map([[1, 'Sovrum'], [2, 'sovrum'], [3, 'Kök'], [4, '']]));
      assert.ok(scale(1) === scale(2) && scale(1).colour !== scale(3).colour && scale(4) === null, 'one colour per use, whatever its case');
      const many = colours.scaleOf(new Map(Array.from({ length: 16 }, (_x, i) => [i, 'A' + i])));
      assert.equal(new Set(Array.from({ length: 16 }, (_x, i) => many(i).colour)).size, 16, 'the palette twice, lighter and stronger');
      const looks = (n) => { const s = colours.scaleOf(new Map(Array.from({ length: n }, (_x, i) => [i, 'A' + i]))); return Array.from({ length: n }, (_x, i) => s(i)); };
      const lookOf = (p) => p.colour + p.lines; const cadOf = (p) => p.ink + p.cad;
      assert.deepEqual([new Set(looks(40).map(lookOf)).size, new Set(looks(40).map(cadOf)).size, looks(40)[0].again, looks(41)[0].again], [40, 40, false, true], 'patterns over the colours when they run out');
      const legend = (n) => colours.legendOf(looks(n).map((paint) => ({ area: 1, paint })), 'name');
      assert.ok(!legend(40).note && legend(41).note === t('drawing.colours.again'), 'and the legend says when the patterns come again');
      const ink = D.require('viz/svg-context').create(); legend(20).swatches.forEach((draw) => draw(ink, [[0, 0], [12, 0], [12, 5], [0, 5]]));
      assert.ok((ink.toSvg().match(/stroke=/g) || []).length === 4 && (ink.toSvg().match(/data-hatch=/g) || []).length === 20, 'the lines in the legend too');
      const plan = (by) => ({ drawings: [{ kind: 'plan', storey: 'Plan 1', colours: by }] });
      assert.ok(!drawings.normalise(plan('blue')).drawings[0].colours && drawings.normalise(plan('zone')).drawings[0].colours === 'zone' && !drawings.normalise({ drawings: [{ kind: 'ceiling', storey: 'Plan 1', colours: 'name' }] }).drawings[0].colours);
      const by = async (k) => (await sheets.sheetsOf(house, plan(k))).sheets[0];
      const o = await by('name');
      assert.deepEqual(o.facts.colours.map((g) => [g.name, g.n, g.area]), [['Kök', 1, 41.2], ['Sovrum', 1, 25.9]]);
      const svg = planSheet.build(o).pages[0]; const fills = (colour) => svg.split(`fill="${colour}"`).length - 1;
      assert.ok(o.facts.colours.every((g) => fills(g.colour) >= 2), 'each colour in its room and in the legend');
      assert.ok(svg.includes(t('drawing.colours.name').toLocaleUpperCase('sv')), 'the legend\'s heading');
      assert.deepEqual((await by('zone')).facts.colours.map((g) => [g.name, g.n]), [['Dag', 1], ['Natt', 1]], 'an IfcZone and an IfcSpatialZone');
      assert.deepEqual((await by('class')).facts.colours.map((g) => g.name), ['K1 Matlagning', ''], 'a room without one stays white and is said');
      assert.deepEqual((await by(undefined)).facts.colours, [], 'no colours unless they are asked for');
      // In Visualisera's form, kept with the model's drawings.
      document.body.append(host); form = formMod.create(house.id, { index: 0 }, {}); host.append(form.side, form.preview);
      const img = /** @type {HTMLImageElement} */ (host.querySelector('[data-drawing-preview]'));
      await waitFor(() => !!img.getAttribute('src'), 60000, 'the preview');
      const pick = /** @type {any} */ (host.querySelector('[data-drawing-colours]')); const was = img.getAttribute('src');
      pick.value = 'name'; pick.dispatchEvent(new Event('change'));
      await waitFor(async () => (await drawings.read(house.id)).drawings[0].colours === 'name' && img.getAttribute('src') !== was, 30000, 'the colours kept and drawn');
      const drawn = await (await form.blob('svg')).text();
      assert.ok(drawn.includes(o.facts.colours[0].colour), 'in the form\'s sheet');
      const pdf = await sheets.pdfOf(house.id); assert.ok(pdf.size > 3000, 'the PDF');
      const back = await D.require('data/dxf').read(await (await sheets.dxfOf(house.id)).text()); const layers = back.summary.layers.map((l) => l.name);
      assert.ok(['ROOMS-Kok', 'ROOMS-Sovrum'].every((l) => layers.includes(l)), 'a layer per use: ' + layers.join(', '));
      // On the sheets too: the rooms and the legend hatched, a layer per use, within the frame.
      const paper = await (await sheets.dxfOf(house.id, { units: 'sheet' })).text(); const sheet = await D.require('data/dxf').read(paper);
      const lines = (layer) => paper.split(`\r\n0\r\nLINE\r\n8\r\n${layer}\r\n`).length - 1;
      assert.ok(['ROOMS-KOK', 'ROOMS-SOVRUM'].every((l) => sheet.summary.layers.some((x) => x.name === l) && lines(l) > 10), [lines('ROOMS-KOK'), sheet.summary.layers.map((l) => l.name)].join(', '));
      const after = (await model.original(house.id)).bytes;
      assert.ok(after.length === before.length && after.every((b, i) => b === before[i]), 'the IFC file is as it was');
    } finally { if (form) form.dispose(); host.remove(); if (house) await datasets.remove(house.id).catch(() => {}); }
  }, 120000);

  test('model sheets K7: Visualisera shows a drawing of the model with its settings, keeps a change with the model and gives the sheet as SVG', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const datasets = D.require('data/datasets');
    const drawings = D.require('data/model-drawings');
    const waitFor = async (fn, ms, label) => { const t0 = performance.now(); while (!(await fn())) { if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } };
    let house = null; let form = null; const host = document.createElement('div');
    try {
      house = await D.require('io/import').run(fixtures.ifcFile({ walls: 2, spaces: true }), { format: 'model' }, null, 'Visningshuset');
      const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form'));
      const state = { index: 0 };
      form = formMod.create(house.id, state, {});
      host.append(form.side, form.preview); document.body.append(host);
      const img = /** @type {HTMLImageElement} */ (host.querySelector('[data-drawing-preview]'));
      await waitFor(() => !!img.getAttribute('src'), 60000, 'the preview');
      assert.ok(host.querySelector('[data-drawing-pick]') && host.querySelector('[data-drawing-cut]') && host.querySelector('[data-drawing-labels]') && host.querySelector('[data-drawing-phase]'), 'a plan\'s settings');
      // V5: in front the drawing, its measures, the rooms' colours, the paper and the scale; the rest under Fler alternativ, its words in the fields' tips.
      const field = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`)); const under = (name) => field('more').contains(field(name));
      assert.deepEqual(['pick', 'measures', 'colours', 'paper', 'scale'].filter(under), [], 'in front'); assert.deepEqual(['kind', 'storey', 'cut', 'depth', 'labels', 'above', 'orientation', 'text', 'phase', 'qr', 'rule'].filter((x) => !under(x)), [], 'under Fler alternativ');
      assert.equal(field('more').open, false, 'closed from the start'); assert.ok(!host.textContent.includes(D.t('drawing.form.cut.help')) && [field('cut').getAttribute('title'), field('cut').getAttribute('data-tip')].includes(D.t('drawing.form.cut.help')), 'what the cut is for is its tip');
      const cut = field('cut');
      cut.value = '1.5'; cut.dispatchEvent(new Event('change'));
      await waitFor(async () => (await drawings.read(house.id)).drawings[0].cut === 1.5, 30000, 'the cut kept with the model');
      assert.equal((await drawings.read(house.id)).drawings.length, 8);
      /** @type {any} */ (host.querySelector('[data-drawing-add]')).click();
      await waitFor(async () => (await drawings.read(house.id)).drawings.length === 9, 30000, 'the new drawing');
      assert.equal(state.index, 1, 'the copy is chosen'); assert.ok(field('more').open, 'a new drawing shows its kind and storey to change');
      const blob = await form.blob('svg');
      assert.ok((await blob.text()).startsWith('<svg'), 'the sheet as SVG');
    } finally {
      if (form) form.dispose(); host.remove();
      if (house) await datasets.remove(house.id).catch(() => {});
    }
  }, 120000);

  test('model sheets B-147: a plan, a section and an elevation as IFC holds a drawing: camera, view volume, scale and labels', async (assert) => {
    const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
    // A storey turned a quarter turn and raised 3 m: the camera and the labels in its coordinates, the drawing's right the model's X.
    const frame = { origin: [10, 0, 3], angle: Math.PI / 2 };
    const plan = sheets.planIfcOf({ name: 'Plan 2', floor: 3 }, [0, 0, 8, 10], 100, { cut: 1.2, depth: 1.2, frame, labels: [{ element: '0Dataspatium0000000023', text: 'D1', at: [4, 2] }] });
    assert.deepEqual([plan.target_view, plan.target_scale, plan.storey], ['PLAN_VIEW', 100, 'Plan 2']);
    assert.deepEqual(plan.camera, { location: [5, 6, 1.2], axis: [0, 0, -1], ref_direction: [0, -1, 0] }, 'the middle of the extent at the cut, in the storey\'s coordinates');
    assert.deepEqual(plan.volume, { width: 12, height: 14, near: 0, far: 1.2 }, 'the extent with its margins, down to the depth');
    assert.deepEqual(plan.labels, [{ element: '0Dataspatium0000000023', text: 'D1', position: [2, 6, 1.2], extent: [0.3, 0.25] }], 'a label where the sheet writes it, 2.5 mm high at 1:100');
    const flat = sheets.planIfcOf({ name: 'Plan 1', floor: 0 }, [0, 0, 8, 10], 50, { cut: 1, depth: 0, frame: null });
    assert.ok(flat.storey === null && flat.camera.location.join() === '4,5,1' && flat.volume.far === 0.01, 'without the storey\'s frame in the project\'s coordinates, a depth of nothing kept above zero');
    const pointed = sheets.sectionIfcOf('y', 5, [0, -1, 8, 6], 100, 4, { notes: [{ text: 'Ny balk', at: [2, 3], to: [6, 4] }, { text: 'Fri', at: [2, 1] }] }).labels;
    assert.deepEqual(pointed.map((l) => l.leader), [[[2 + pointed[0].extent[0], 5, 3], [6, 5, 4]], undefined], 'a leader from the text\'s nearest end to what it points at');
    assert.deepEqual(sheets.sectionIfcOf('y', 5, [0, -1, 8, 6], 50, 4), { target_view: 'SECTION_VIEW', target_scale: 50, storey: null, camera: { location: [4, 5, 2.5], axis: [0, 1, 0], ref_direction: [1, 0, 0] }, volume: { width: 12, height: 11, near: 0, far: 4 }, labels: [] }, 'section along X looking toward +Y');
    assert.deepEqual(sheets.sectionIfcOf('x', 4, [0, 0, 10, 6], 100, 5).camera, { location: [4, 5, 3], axis: [-1, 0, 0], ref_direction: [0, 1, 0] }, 'section along Y looking toward −X');
    const box = { min: [0, 0, 0], max: [8, 10, 6] };
    const views = ['-y', '+x', '+y', '-x'].map((side) => sheets.elevationIfcOf(side, side === '-y' ? [0, 0, 8, 6] : side === '+x' ? [0, 0, 10, 6] : side === '+y' ? [-8, 0, 0, 6] : [-10, 0, 0, 6], 100, box));
    assert.deepEqual(views.map((v) => v.camera), [
      { location: [4, -2, 3], axis: [0, 1, 0], ref_direction: [1, 0, 0] }, { location: [10, 5, 3], axis: [-1, 0, 0], ref_direction: [0, 1, 0] },
      { location: [4, 12, 3], axis: [0, -1, 0], ref_direction: [-1, 0, 0] }, { location: [-2, 5, 3], axis: [1, 0, 0], ref_direction: [0, -1, 0] }], 'each side seen from outside, its right as data/model-elevations draws it');
    assert.deepEqual(views.map((v) => v.volume.far), [14, 12, 14, 12], 'through the whole box');
    assert.deepEqual(sheets.materialStyleOf('Betong C30/37').args, { material: 'Betong C30/37', curve: { colour: '#000000', width: 0.5 }, hatching: [45, 135].map((angle) => ({ angle, spacing: 1.131, colour: '#000000', width: 0.09 })), fill: null }, 'concrete\'s hatching');
    assert.ok(sheets.materialStyleOf('Stål S355').args.fill === '#000000' && sheets.materialStyleOf('Stål S355').args.hatching === null && sheets.materialStyleOf('Glas') === null, 'steel solid, glass not hatched');
    return 'ok';
  });

  /**
   * The fixture's house with a sheet (IfcDocumentInformation SHEET) for the title block, and its door given a shape (the first
   * one the file has), since the plan's reading of the file draws and labels only doors and windows with one.
   */
  function sheetHouse(fixtures) {
    const text = fixtures.ifcText({ walls: 2, spaces: true });
    const shape = (text.match(/#(\d+)=IFCPRODUCTDEFINITIONSHAPE\(/) || [])[1];
    return new File([text.replace(/(=IFCDOOR\('[^']+',#\d+,'D[^']*',\$,\$,#\d+,)\$/, `$1#${shape}`).replace('ENDSEC;\nEND-ISO-10303-21;',
      "#99001=IFCDOCUMENTINFORMATION('A-40-1-101','Planer',$,$,$,$,'SHEET','B',$,$,$,'2026-12-19T10:00:00',$,$,$,$,.FINALDRAFT.);\nENDSEC;\nEND-ISO-10303-21;")], 'ritningshuset.ifc');
  }

  test('model sheets G8: the sheet list numbers every sheet with its drawing, kind, scale, paper and document, and Visualisera keeps it as a table', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const datasets = D.require('data/datasets');
    const drawings = D.require('data/model-drawings');
    const overlays = D.require('ui/overlays');
    const waitFor = async (fn, ms, label) => { const t0 = performance.now(); while (!(await fn())) { if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } };
    const t = D.require('ui/i18n').t;
    let house = null; let form = null; let made = null; const host = document.createElement('div');
    const realPrompt = overlays.dialog.prompt;
    try {
      house = await D.require('io/import').run(sheetHouse(fixtures), { format: 'model' }, null, 'Arkhuset');
      const def = await drawings.write(house.id, { drawings: [{ kind: 'plan', storey: 'Plan 1', document: 'A-40-1-101' }, { kind: 'plan', storey: 'Plan 2' }, { kind: 'section', id: 'A', axis: 'y', at: 0 }, { kind: 'elevation', side: '+x' }] });
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
      const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form'));
      const got = await sheets.listOf(await datasets.get(house.id), def, { nameOf: formMod.titleOf });
      assert.deepEqual(got.columns.map((c) => c.name), sheets.LIST_COLUMNS);
      assert.equal(got.rows.length, 4, 'a row per sheet');
      assert.deepEqual(got.rows.map((r) => r[0]), [1, 2, 3, 4], 'numbered as the sheets are');
      assert.deepEqual(got.rows.map((r) => r[2]), ['plan', 'plan', 'section', 'elevation'].map((k) => t('drawing.list.kind.' + k)));
      assert.ok(got.rows.every((r) => /^1:\d+$/.test(r[3]) && r[4] === 'A3'), 'scale and paper: ' + JSON.stringify(got.rows.map((r) => r.slice(3, 5))));
      assert.deepEqual(got.rows[0].slice(1, 2).concat(got.rows[0].slice(5)), [formMod.titleOf(def.drawings[0]), 'A-40-1-101', 'Planer', 'B', t('drawing.doc.status.finaldraft'), '2026-12-19'], 'the first with its sheet document');
      assert.deepEqual(got.rows[1].slice(5), ['', '', '', '', ''], 'the second without one');
      form = formMod.create(house.id, { index: 0 }, {});
      host.append(form.side, form.preview); document.body.append(host);
      await waitFor(() => !!host.querySelector('[data-drawing-list-show]'), 30000, 'the button');
      /** @type {any} */ (host.querySelector('[data-drawing-list-show]')).click();
      await waitFor(() => !!host.querySelector('[data-drawing-list] dm-table'), 60000, 'the list');
      assert.ok(host.querySelector('[data-drawing-list]').textContent.includes(t('drawing.list.count', { n: 4 })), 'the count');
      overlays.dialog.prompt = async () => 'Arklistan';
      const before = new Set((await datasets.list()).map((d) => d.id));
      /** @type {any} */ (host.querySelector('[data-drawing-list-save]')).click();
      await waitFor(async () => (made = (await datasets.list()).find((d) => !before.has(d.id) && d.name === 'Arklistan')), 30000, 'the table');
      assert.equal(made.rowCount, 4, 'kept as a table of four rows'); assert.ok(made.source && made.source.beside, 'beside the model, which stays marked (G589)');
      // The list follows a change of the drawings (L39), and the sheet is enlarged by the view bar's tools (L38).
      const scale = /** @type {any} */ (host.querySelector('[data-drawing-scale]')); scale.value = '200'; scale.dispatchEvent(new Event('change'));
      await waitFor(() => host.querySelector('[data-drawing-list]').textContent.includes('1:200'), 60000, 'the list anew');
      const zoom = host.querySelector('[data-drawing-zoom]'); assert.equal(zoom.getAttribute('data-drawing-zoom'), '1');
      form.adapter.zoomIn(); assert.ok(zoom.hasAttribute('data-zoomed') && Number(zoom.getAttribute('data-drawing-zoom')) > 1, 'enlarged');
      form.adapter.fit(); assert.ok(!zoom.hasAttribute('data-zoomed'), 'whole again');
      return 'ok';
    } finally {
      overlays.dialog.prompt = realPrompt;
      if (form) form.dispose(); host.remove();
      if (made) await datasets.remove(made.id).catch(() => {});
      if (house) await datasets.remove(house.id).catch(() => {});
    }
  }, 180000);

  test('model sheets B-147: Visualisera\'s drawing form writes the drawings into the model through Bearbeta\'s change set, creating those the model lacks and changing those it has', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const datasets = D.require('data/datasets');
    const drawings = D.require('data/model-drawings');
    const writeTools = await D.ensure(['ai'], () => D.require('ai/write-tools'));
    const waitFor = async (fn, ms, label) => { const t0 = performance.now(); while (!(await fn())) { if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } };
    let panel = /** @type {any} */ (null); let house = null; let form = null; const host = document.createElement('div');
    const realInModel = drawings.inModel;
    try {
      house = await D.require('io/import').run(sheetHouse(fixtures), { format: 'model' }, null, 'Ritningshuset');
      const defined = await drawings.write(house.id, { drawings: [{ kind: 'plan', storey: 'Plan 1', document: 'A-40-1-101' }, { kind: 'section', id: 'A', axis: 'y', at: 0, depth: 3 }, { kind: 'elevation', side: '-y' }] });
      const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form'));
      const handed = []; const opened = [];
      const ctx = { store: { set: (patch) => handed.push(patch) }, shell: { activate: (mode) => opened.push(mode) } };
      form = formMod.create(house.id, { index: 0 }, { ctx });
      host.append(form.side, form.preview); document.body.append(host);
      await waitFor(() => !!host.querySelector('[data-drawing-preview]').getAttribute('src'), 60000, 'the preview');
      const button = host.querySelector('[data-drawing-write]');
      assert.ok(button, 'the button');
      const tip = await waitFor(() => button.querySelector('button[data-tip]'), 2000, 'the tip').then(() => button.querySelector('button[data-tip]'));
      assert.equal(tip.getAttribute('data-tip'), t('drawing.form.write.hint'), 'with its tip');
      /** @type {HTMLElement} */ (button.querySelector('button') || button).click();
      await waitFor(() => handed.length === 1, 60000, 'the steps handed over');
      const { openModelAi, selectedId } = handed[0];
      assert.ok(selectedId === house.id && openModelAi.datasetId === house.id && openModelAi.mode === 'change', 'to the model\'s change set');
      assert.deepEqual(opened, ['rita'], 'and Rita opens');
      const steps = openModelAi.steps;
      const made = steps.filter((s) => s.tool === 'create_drawing');
      assert.deepEqual(made.map((s) => s.args.name), defined.drawings.map((d) => formMod.titleOf(d)), 'a drawing each, named as the form names it');
      assert.deepEqual(made.map((s) => s.args.target_view), ['PLAN_VIEW', 'SECTION_VIEW', 'ELEVATION_VIEW']);
      const [plan, section, front] = made.map((s) => s.args);
      assert.ok(plan.storey === 'Plan 1' && plan.camera.axis.join() === '0,0,-1' && Math.abs(plan.camera.location[2] - 1.2) < 1e-9 && plan.volume.far === 1.2, 'the plan looks down from 1.2 m in its storey: ' + JSON.stringify(plan.camera));
      assert.ok([50, 100, 200].includes(plan.target_scale), 'the sheet\'s scale: ' + plan.target_scale);
      assert.deepEqual(plan.sheet, { identification: 'A-40-1-101', name: 'Planer', revision: 'B', status: 'FINALDRAFT' }, 'its document as its sheet');
      assert.ok(plan.labels && plan.labels.length >= 1 && plan.labels.every((l) => /^[0-9A-Za-z_$]{22}$/.test(String(l.element)) && l.text && l.position[2] === 1.2), 'the doors\' and windows\' labels by their GlobalIds: ' + JSON.stringify(plan.labels));
      assert.ok(section.camera.location[1] === 0 && section.camera.axis.join() === '0,1,0' && section.volume.far === 3 && !('storey' in section), 'the section on its line, its depth beyond: ' + JSON.stringify(section));
      assert.ok(front.camera.axis.join() === '0,1,0' && front.camera.location[1] < 0, 'the front seen from −Y: ' + JSON.stringify(front.camera));
      assert.deepEqual(steps.filter((s) => s.tool === 'set_material_style').map((s) => s.args.material).sort(), ['Betong', 'Mineralull'], 'the hatched materials\' styles');
      const cs = writeTools.create(house.id);
      for (const step of steps) { const out = writeTools.call(cs, step.tool, step.args); assert.ok(out.ok, step.tool + ': ' + JSON.stringify(out)); }
      // Once the model has the plan (its name, a GlobalId), the next writing changes it in place and the definition remembers it.
      const G = '3DrawingPlan0000000001';
      drawings.inModel = async () => [{ id: 9, guid: G, name: formMod.titleOf(defined.drawings[0]) }];
      const button2 = await waitFor(() => !host.querySelector('[data-drawing-write][loading]') && host.querySelector('[data-drawing-write]'), 10000, 'the button again').then(() => host.querySelector('[data-drawing-write]'));
      /** @type {HTMLElement} */ (button2.querySelector('button') || button2).click();
      await waitFor(() => handed.length === 2, 60000, 'the steps handed over again');
      const again = handed[1].openModelAi.steps;
      assert.deepEqual(again.slice(0, 3).map((s) => s.tool), ['update_drawing', 'create_drawing', 'create_drawing'], 'the plan changed, the others made');
      assert.ok(again[0].args.id === G && Array.isArray(again[0].args.members) && again[0].args.members.length === 0 && again[0].args.sheet.identification === 'A-40-1-101', 'in place by its GlobalId: ' + JSON.stringify(again[0].args));
      await waitFor(async () => (await drawings.read(house.id)).drawings[0].ifc === G, 10000, 'the GlobalId remembered');
      assert.ok(!('ifc' in (await drawings.read(house.id)).drawings[1]), 'only the plan\'s');
      // Visualisera's panel: the whole sheet in its box, and *Större* gives it the whole width, over the settings.
      host.style.width = '1200px';
      panel = (await D.ensure(['visualisera'], () => D.require('ui/viz/model-chart-panel'))).create({ chart: { kind: 'model', datasetId: house.id, model: { datasetId: house.id, drawing: 0 } }, onChange() {}, log() {} });
      host.replaceChildren(panel.el);
      const sheet = () => /** @type {HTMLImageElement} */ (panel.el.querySelector('[data-drawing-preview]'));
      await waitFor(() => !!sheet() && sheet().naturalWidth > 0 && sheet().complete, 60000, 'the sheet in the panel');
      const box = () => panel.el.querySelector('.dm-model-preview').getBoundingClientRect();
      const beside = sheet().getBoundingClientRect().width;
      assert.ok(sheet().getBoundingClientRect().bottom <= box().bottom, 'the box holds the whole sheet');
      const size = () => /** @type {HTMLElement} */ (panel.el.querySelector('[data-drawing-size] button'));
      size().click();
      assert.ok(panel.el.classList.contains('dm-viz-wide') && sheet().getBoundingClientRect().width >= beside, 'larger: ' + beside + ' to ' + sheet().getBoundingClientRect().width);
      assert.ok(box().bottom <= panel.el.querySelector('.dm-viz-side').getBoundingClientRect().top, 'the settings under it');
      size().click();
      assert.ok(!panel.el.classList.contains('dm-viz-wide'), 'and beside again');
      // Another theme is no reason to begin the form again: what was folded out, and a field half written, stay (P-3310).
      const more = panel.el.querySelector('[data-drawing-more]'); more.open = true; panel.redraw(); await new Promise((r) => setTimeout(r, 300));
      assert.ok(panel.el.querySelector('[data-drawing-more]') === more && more.open && !!sheet(), 'the same form, as it was left');
    } finally {
      drawings.inModel = realInModel;
      if (panel) panel.destroy();
      if (form) form.dispose(); host.remove();
      if (house) await datasets.remove(house.id).catch(() => {});
    }
  }, 180000);

  test('model sheets B-147: the drawings\' steps pass the write tools and the core\'s preview, which writes the IfcAnnotation DRAWING in its sub-context', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    const catalog = D.require('engines/python/catalog');
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them, about 13 MB more for IfcOpenShell)';
    const fixtures = D.require('tests/fixtures/ifc');
    const datasets = D.require('data/datasets');
    const drawings = D.require('data/model-drawings');
    const writeTools = await D.ensure(['ai'], () => D.require('ai/write-tools'));
    const ifcOps = D.require('data/ifc-ops');
    const { bridge } = D.require('data/python-bridge');
    const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form'));
    const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
    let house = null;
    try {
      house = await D.require('io/import').run(sheetHouse(fixtures), { format: 'model' }, null, 'Ritningshuset Python');
      const def = await drawings.write(house.id, { drawings: [{ kind: 'plan', storey: 'Plan 1', document: 'A-40-1-101' }, { kind: 'plan', storey: 'Plan 2' }, { kind: 'section', id: 'A', axis: 'y', at: 0 }, { kind: 'elevation', side: '+x' }] });
      const { steps } = await sheets.ifcStepsOf(await datasets.get(house.id), def, { nameOf: formMod.titleOf });
      assert.equal(steps.filter((s) => s.tool === 'create_drawing').length, 4, 'four drawings');
      await bridge.start();
      for (const t0 = performance.now(); bridge.state === 'busy' && performance.now() - t0 < 60000;) await new Promise((r) => setTimeout(r, 50));
      const cs = writeTools.create(house.id);
      for (const step of steps) { const out = writeTools.call(cs, step.tool, writeTools.rebase(step.args, cs.refs)); assert.ok(out.ok, step.tool + ': ' + JSON.stringify(out)); }
      const preview = await ifcOps.previewChangeset(house.id, writeTools.toWheel(cs), { changesetId: cs.id });
      assert.equal(preview.report.errors, 0, 'no errors: ' + JSON.stringify(preview.report.findings));
      const text = new TextDecoder().decode(preview.bytes);
      const name = formMod.titleOf(def.drawings[0]);
      assert.ok(new RegExp(`=IFCANNOTATION\\('[^']{22}',#\\d+,'${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}',\\$,'DRAWING'`).test(text), 'the plan an IfcAnnotation DRAWING');
      assert.equal((text.match(/=IFCANNOTATION\([^\n]*,'DRAWING',/g) || []).length, 4, 'four drawings');
      assert.ok(/=IFCGEOMETRICREPRESENTATIONSUBCONTEXT\('Annotation','Model',[^\n]*\.PLAN_VIEW\.[^\n]*\);/.test(text) && /\.SECTION_VIEW\./.test(text) && /\.ELEVATION_VIEW\./.test(text), 'each view\'s Annotation sub-context: ' + (text.match(/=IFCGEOMETRICREPRESENTATIONSUBCONTEXT\([^\n]*/g) || []).join(' '));
      assert.ok(/=IFCSHAPEREPRESENTATION\(#\d+,'Box','BoundingBox',\(#\d+\)\);/.test(text) && /=IFCTEXTLITERALWITHEXTENT\(/.test(text), 'the view volume and the labels');
      assert.ok(/=IFCDOCUMENTINFORMATION\('A-40-1-101','Planer',[^\n]*'SHEET'/.test(text) && /=IFCDOCUMENTINFORMATIONRELATIONSHIP\(/.test(text), 'the plan on its sheet');
      assert.ok(/=IFCMATERIALDEFINITIONREPRESENTATION\(/.test(text) && /=IFCFILLAREASTYLEHATCHING\(/.test(text), 'the materials\' hatching');
      return 'ok';
    } finally { if (house) await datasets.remove(house.id).catch(() => {}); }
  }, 900000);
})();

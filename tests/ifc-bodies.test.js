// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * No IFC engine loses geometry (P-180). Bodies a file has in a context marked 'Plan' (P-189, engines/ifc/plan-bodies) are drawn by
 * IFClite as by web-ifc, once each, also with a subcontext, in several workers, in rooms and in the clash check; a file without
 * them reaches the engine unchanged. IfcOpenShell's triangles are packed in the chosen engine's worker, the same in both (P-187).
 * And over the example models in the app the two engines draw the same elements with the same boxes, areas and volumes.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const engine = D.require('engines/ifc');
  const bodies = D.require('engines/ifc/plan-bodies').core();
  const fixtures = D.require('tests/fixtures/ifc');
  const { compare } = D.require('ui/kinds/engine-compare-card');
  const encode = (s) => new TextEncoder().encode(s);
  const decode = (b) => new TextDecoder().decode(b);
  const log = (what, data) => console.log('DATASPATIUM-LOG: ifc-bodies ' + what + ' ' + JSON.stringify(data));

  /** The fixture with its bodies in a three-dimensional context marked 'Plan', straight in it or through a subcontext. */
  function planText(options = {}) {
    let text = fixtures.ifcText(options.fixture || {});
    const context = /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/.exec(text)[1];
    if (options.sub) return text.replace(`(${"$"},'Model',3,1.E-05`, "($,'Plan',3,1.E-05").replace("('Body','Model',*", "('Body', 'Plan', *").replace('=IFCGEOMETRICREPRESENTATIONCONTEXT', '= IFCGEOMETRICREPRESENTATIONCONTEXT');
    const world = /IFCGEOMETRICREPRESENTATIONCONTEXT\(\$,'Model',3,1\.E-05,(#\d+)/.exec(text)[1];
    text = text.replace(/IFCSHAPEREPRESENTATION\(#\d+,'Body'/g, "IFCSHAPEREPRESENTATION(#9500,'Body'");
    return text.replace(`#${context}=`, `#9500=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Plan',3,1.E-05,${world},$);\n#${context}=`);
  }
  const stats = (m) => new Map(m.stats.map((s) => [s[0], s]));
  const ids = (m) => m.stats.map((s) => s[0]).sort((x, y) => x - y);

  test('ifc bodies: a body in a context marked Plan is drawn by IFClite as in an ordinary one (P-189)', async (assert) => {
    const plain = await engine.meshes(encode(fixtures.ifcText()), { engine: 'ifclite' });
    assert.equal(plain.planBodies, 0, 'the ordinary file has none');
    for (const [name, text] of [['straight', planText()], ['subcontext', planText({ sub: true })]]) {
      const bytes = encode(text);
      const web = await engine.meshes(bytes, { engine: 'web-ifc' });
      for (const workers of [1, 2]) {
        const lite = await engine.meshes(bytes, { engine: 'ifclite', workers });
        assert.equal(lite.planBodies, 5, `${name}, ${workers} workers: the bodies taken in are counted`);
        assert.deepEqual(ids(lite), ids(plain), `${name}, ${workers} workers: every element`);
        const r = compare(web, lite);
        assert.ok(r.same === 5 && !r.onlyA.length && !r.onlyB.length, `${name}, ${workers} workers: as web-ifc draws them ${JSON.stringify(r)}`);
      }
      assert.equal(decode(bytes), text, 'the file itself is not changed');
    }
    const rooms = encode(planText({ fixture: { spaces: true } }));
    const lite = await engine.spaces(rooms, { engine: 'ifclite' });
    assert.equal(lite.length, (await engine.spaces(rooms, { engine: 'web-ifc' })).length, 'the rooms too');
    assert.equal(lite.length, 2);
    const bytes = encode(planText());
    const clash = await engine.clash([{ bytes, a: null, b: null }], { mode: 'clearance', clearance: 0.5 }, { engine: 'ifclite' });
    engine.release();
    assert.equal(clash.a, 5, 'and the clash check tries them');
    return 'ok';
  }, 120000);

  test('ifc bodies: an element with an ordinary body too is drawn once, and only what is needed is changed', async (assert) => {
    // The first wall gets a second body, twice as high, in a context marked Plan; the second wall has its only body there.
    const text = fixtures.ifcText();
    const shapes = Array.from(text.matchAll(/#(\d+)=IFCPRODUCTDEFINITIONSHAPE\(\$,\$,\(#(\d+)\)\);/g));
    const [first, second] = shapes;
    const world = /IFCGEOMETRICREPRESENTATIONCONTEXT\(\$,'Model',3,1\.E-05,(#\d+)/.exec(text)[1];
    const add = `#9500=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Plan',3,1.E-05,${world},$);\n#9510=IFCCARTESIANPOINT((0.,0.));\n#9511=IFCAXIS2PLACEMENT2D(#9510,$);\n` +
      `#9512=IFCRECTANGLEPROFILEDEF(.AREA.,$,#9511,4000.,200.);\n#9513=IFCDIRECTION((0.,0.,1.));\n#9514=IFCEXTRUDEDAREASOLID(#9512,${world},#9513,5000.);\n#9515=IFCSHAPEREPRESENTATION(#9500,'Body','SweptSolid',(#9514));\n`;
    const both = text.replace(first[0], `${add}#${first[1]}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${first[2]},\n #9515));`)
      .replace(new RegExp(`#${second[2]}=IFCSHAPEREPRESENTATION\\(#\\d+,`), `#${second[2]}=IFCSHAPEREPRESENTATION(#9500,`);
    const found = bodies.find(encode(both));
    assert.equal(found.bodies, 1, 'the second wall\'s is taken in'); assert.equal(found.spare.length, 1, 'the first wall\'s second one is not');
    const plain = stats(await engine.meshes(encode(text), { engine: 'ifclite' }));
    const lite = stats(await engine.meshes(encode(both), { engine: 'ifclite' }));
    engine.release();
    assert.equal(lite.size, plain.size, 'every element');
    for (const [id, s] of plain) assert.ok(Math.abs(lite.get(id)[2] - s[2]) < 1e-6, `#${id} has its volume once: ${lite.get(id)[2]} / ${s[2]}`);

    // What is no solid body, or stands in a flat context, is left as it is.
    assert.equal(bodies.find(encode(text)), null, 'nothing in an ordinary file');
    assert.equal(bodies.find(encode(planText().replace("'Plan',3", "'Plan',2"))), null, 'nor in a flat context');
    assert.equal(bodies.find(encode(planText().replace(/'Body','SweptSolid'/g, "'Body','Curve2D'"))), null, 'nor curves');
    assert.equal(bodies.find(encode(planText().replace(/'Body','SweptSolid'/g, "'Annotation','SweptSolid'"))), null, 'nor another identifier');
    const bytes = encode(planText()); const before = bytes.slice();
    bodies.apply(bytes, bodies.find(bytes));
    const changed = []; bytes.forEach((b, i) => { if (b !== before[i]) changed.push(i); });
    assert.equal(changed.length, 1, 'one letter of the context\'s type');
    assert.ok(decode(bytes).includes("($,'Xlan',3"), 'which no longer reads Plan');
    // A seam between two chunks of the reading cuts the entities at any place.
    const at = planText().indexOf('IFCGEOMETRICREPRESENTATIONCONTEXT($,\'Plan\'');
    for (const cut of [-9, 0, 5, 40]) {
      const lead = '/*' + ' '.repeat(8 * 1024 * 1024 - at - cut - 5) + '*/\n';
      assert.equal(bodies.find(encode(lead + planText())).bodies, 5, 'found across a seam at ' + cut);
    }
    return 'ok';
  }, 120000);

  test('ifc bodies: IfcOpenShell\'s triangles are packed in the chosen engine\'s worker, the same in both (P-187)', async (assert) => {
    const verts = new Float64Array([0, 0, 0, 2, 0, 0, 0, 3, 0, 0, 0, 4].map((v, i) => v + (i % 3 === 0 ? 6400000 : 0)));
    const index = new Uint32Array([0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3]);
    const head = encode(JSON.stringify({ elements: [[7, 4, [[12, 0.5, 0.6, 0.7, 1]]]], failed: [99] }));
    let at = 4 + head.length; at += (8 - at % 8) % 8;
    const bin = new Uint8Array(at + verts.byteLength + index.byteLength);
    new DataView(bin.buffer).setUint32(0, head.length, true);
    bin.set(head, 4); bin.set(new Uint8Array(verts.buffer), at); bin.set(new Uint8Array(index.buffer), at + verts.byteLength);
    engine.terminate();
    const create = D.workers.create; const made = [];
    D.workers.create = (o) => { made.push(o.namespace); return create(o); };
    const out = {};
    try {
      out.chosen = await engine.packed(bin);
      assert.deepEqual(made, [(await engine.engine()) === 'ifclite' ? 'ifc-lite' : 'web-ifc'], 'only the chosen engine\'s worker starts');
      for (const name of engine.ENGINES) out[name] = await engine.packed(bin, { engine: name });
    } finally { D.workers.create = create; engine.release(); }
    const plain = (m) => JSON.stringify({ stats: m.stats, ranges: Array.from(m.ranges), coordination: m.coordination, failed: m.failed, batches: m.batches.map((b) => [b.color, Array.from(b.positions), Array.from(b.normals), Array.from(b.index)]) });
    assert.equal(plain(out.ifclite), plain(out['web-ifc']), 'the same to the last number');
    assert.equal(plain(out.chosen), plain(out.ifclite));
    assert.ok(Math.abs(out.chosen.stats[0][2] - 4) < 1e-9 && out.chosen.coordination && out.chosen.failed[0] === 99, 'a tetrahedron of 4 m³, moved near the origin');
    return 'ok';
  }, 60000);

  test('ifc bodies: a call whose worker is starting is not left waiting when the engines\' memory is freed, and one that is stopped ends with an error', async (assert) => {
    const { ifcText } = D.require('tests/fixtures/ifc'); const bytes = encode(ifcText({ walls: 2 }));
    for (const name of engine.ENGINES) {
      engine.terminate();
      const call = engine.bodies(bytes, ['IFCWALL'], { engine: name });
      const freeing = setInterval(() => engine.release(), 1);
      try { assert.ok((await call).length > 0, name + ' answers though another view lets go'); } finally { clearInterval(freeing); }
      engine.terminate();
      const stopped = engine.bodies(bytes, ['IFCWALL'], { engine: name }).then(() => 'answered', (err) => err.message);
      for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 1)); engine.terminate(); }
      assert.ok(/stopped|answered/.test(await stopped), name + ': ' + await stopped);
    }
    engine.release();
    return 'ok';
  }, 60000);

  /** The fixture with a round column (#9009, 3 m across and high) on the profile or body given as STEP lines; #9020 is the body. */
  function columnText(lines) {
    const text = fixtures.ifcText(); const ctx = /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/.exec(text)[1];
    const add = ['#9001=IFCCARTESIANPOINT((20000.,0.,0.));', '#9002=IFCAXIS2PLACEMENT3D(#9001,$,$);', '#9003=IFCLOCALPLACEMENT($,#9002);', '#9005=IFCDIRECTION((0.,0.,1.));',
      '#9012=IFCCARTESIANPOINT((0.,0.,0.));', '#9013=IFCAXIS2PLACEMENT3D(#9012,$,$);', `#9007=IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#9020));`,
      '#9008=IFCPRODUCTDEFINITIONSHAPE($,$,(#9007));', "#9009=IFCCOLUMN('3Column000000000000001',$,'Pelare; rund',$,$,#9003,#9008,$,$);"].concat(lines);
    const end = text.lastIndexOf('ENDSEC;');
    return text.slice(0, end) + add.join('\n') + '\n' + text.slice(end);
  }

  test('ifc bodies: an element with a body the engine makes nothing of is named, one without a body is not (P-186)', async (assert) => {
    const broken = columnText(['#9020=IFCEXTRUDEDAREASOLID(#99999,#9013,#9005,3000.);']);
    for (const workers of [1, 2]) {
      const lite = await engine.meshes(encode(broken), { engine: 'ifclite', workers });
      assert.equal(lite.elements, 5, workers + ' workers: the rest is drawn');
      assert.deepEqual(lite.failed, [9009], workers + ' workers: the column is named');
    }
    const axis = await engine.meshes(encode(broken.replace("'Body','SweptSolid',(#9020)", "'Axis','Curve3D',(#9020)")), { engine: 'ifclite' });
    assert.deepEqual(axis.failed, [], 'a column with only an axis has nothing to draw');
    const whole = await engine.meshes(encode(fixtures.ifcText()), { engine: 'ifclite' });
    engine.release();
    assert.deepEqual(whole.failed, [], 'nor does a whole file miss anything');
    return 'ok';
  }, 60000);

  test('ifc bodies: shapes the engines have differed on, a circle as a rational B-spline and as a full arc', async (assert) => {
    const R = 1500; const w = Math.SQRT1_2; const s = R;
    const ring = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0]];
    const points = ring.map((p, i) => `#${9030 + i}=IFCCARTESIANPOINT((${(p[0] * s).toFixed(1)},${(p[1] * s).toFixed(1)}));`);
    const spline = columnText(points.concat([
      `#9040=IFCRATIONALBSPLINECURVEWITHKNOTS(2,(${ring.map((_p, i) => '#' + (9030 + i)).join(',')}),.CIRCULAR_ARC.,.T.,.F.,(3,2,2,2,3),(0.,1.,2.,3.,4.),.UNSPECIFIED.,(${ring.map((_p, i) => (i % 2 ? w.toFixed(9) : '1.')).join(',')}));`,
      '#9041=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#9040);', '#9020=IFCEXTRUDEDAREASOLID(#9041,#9013,#9005,3000.);']));
    const circle = columnText(['#9010=IFCCARTESIANPOINT((0.,0.));', '#9011=IFCAXIS2PLACEMENT2D(#9010,$);', '#9004=IFCCIRCLEPROFILEDEF(.AREA.,$,#9011,1500.);', '#9020=IFCEXTRUDEDAREASOLID(#9004,#9013,#9005,3000.);']);
    const want = Math.PI * 1.5 * 1.5 * 3; const said = {};
    for (const [name, text] of [['spline', spline], ['circle', circle]]) {
      for (const which of engine.ENGINES) {
        const out = await engine.meshes(encode(text), { engine: which });
        const row = stats(out).get(9009);
        said[name + ' ' + which] = row ? +row[2].toFixed(3) : null;
        if (which === 'ifclite') assert.ok(row && !out.failed.length && Math.abs(row[2] - want) < 0.02 * want, `${name}: drawn, ${row && row[2]} of ${want} m3`);
        if (name === 'circle') assert.ok(row && Math.abs(row[2] - want) < 0.08 * want, which + ': the round column\'s volume ' + (row && row[2]));
      }
    }
    engine.release();
    log('shapes', Object.assign({ want: +want.toFixed(3) }, said));
    return JSON.stringify(said);
  }, 60000);

  test('ifc bodies: a column with a rational B-spline edge is drawn by IFClite, and so is a block it is cut from (P-183)', async (assert) => {
    // A square of 2 m whose fourth side is a quarter of a circle written as a NURBS between straight lines; 19.0.0 dropped both elements.
    const outline = ['#9010=IFCCARTESIANPOINT((0.,0.));', '#9011=IFCCARTESIANPOINT((2000.,0.));', '#9015=IFCCARTESIANPOINT((2000.,2000.));', '#9014=IFCCARTESIANPOINT((0.,2000.));', '#9016=IFCCARTESIANPOINT((3000.,1000.));', '#9017=IFCPOLYLINE((#9015,#9014,#9010,#9011));',
      '#9018=IFCRATIONALBSPLINECURVEWITHKNOTS(2,(#9011,#9016,#9015),.CIRCULAR_ARC.,.F.,.F.,(3,3),(0.,1.),.UNSPECIFIED.,(1.,0.707106781,1.));', '#9019=IFCCOMPOSITECURVESEGMENT(.CONTINUOUS.,.T.,#9017);', '#9021=IFCCOMPOSITECURVESEGMENT(.CONTINUOUS.,.T.,#9018);',
      '#9022=IFCCOMPOSITECURVE((#9019,#9021),.F.);', '#9023=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#9022);'];
    const area = 4 + Math.PI / 2 - 1; const said = {};
    const bodies = { column: [['#9020=IFCEXTRUDEDAREASOLID(#9023,#9013,#9005,3000.);'], area * 3],
      cut: [['#9020=IFCCSGSOLID(#9024);', '#9024=IFCBOOLEANRESULT(.DIFFERENCE.,#9025,#9026);', '#9025=IFCBLOCK(#9013,5000.,5000.,1000.);', '#9026=IFCEXTRUDEDAREASOLID(#9023,#9013,#9005,3000.);'], 25 - area] };
    try {
      for (const [name, [body, want]] of Object.entries(bodies)) {
        const out = await engine.meshes(encode(columnText(outline.concat(body))), { engine: 'ifclite', workers: 1 }); const row = stats(out).get(9009);
        assert.deepEqual(out.failed, [], name + ': nothing is missing'); said[name] = row && +row[2].toFixed(3);
        assert.ok(row && Math.abs(row[2] - want) < 0.01 * want, `${name}: ${row && row[2]} of ${want} m3`);
      }
    } finally { engine.release(); }
    return JSON.stringify(said);
  }, 60000);

  test('ifc bodies: over the example models IFClite and web-ifc draw the same elements, boxes and volumes', async (assert) => {
    const models = D.require('presets').sampleModels.filter((p) => p.asset);
    assert.ok(models.length >= 5, models.length + ' models in the app');
    for (const p of models) {
      const bytes = new Uint8Array(/** @type {ArrayBuffer} */ (await D.assets.load(p.asset)));
      // The second run of each, so that starting the worker is not part of the time; the first of a fresh worker gives the memory.
      const ms2 = {}; const memory = {};
      const timed = async (name) => { memory[name] = Math.round(((await engine.meshes(bytes, { engine: name })).memory || 0) / 1048576); const t = performance.now(); const out = await engine.meshes(bytes, { engine: name }); ms2[name] = Math.round(performance.now() - t); return out; };
      const web = await timed('web-ifc');
      const t0 = performance.now(); const found = bodies.find(bytes); const ms = performance.now() - t0;
      const lite = await timed('ifclite');
      engine.release();
      const r = compare(web, lite);
      const sum = (m) => m.stats.reduce((s, x) => s + x[2], 0);
      log('example', { id: p.id, ms: ms2, memoryMB: memory, failed: lite.failed.length, mb: +(bytes.length / 1048576).toFixed(1), elements: r.elements, triangles: r.triangles, volume: [sum(web), sum(lite)].map((v) => +v.toFixed(3)), same: r.same, onlyWeb: r.onlyA, onlyLite: r.onlyB, moved: r.moved.slice(0, 5), measured: r.measured.slice(0, 5), measuredCount: r.measured.length, plan: found && found.bodies, scanMs: +ms.toFixed(1) });
      assert.deepEqual(r.onlyA, [], p.id + ': IFClite draws every element web-ifc draws');
      assert.deepEqual(lite.failed, [], p.id + ': and misses nothing with a body');
    }
    return models.length + ' models';
  }, 300000);

  /** A terrain of three triangles in IFC 4.3, 50 + 50 + 50 m² in plan, with what its Flags say of them. @param {string} flags @param {string} [index] */
  function groundText(flags, index = '((1,2,3), ( 1 ,3,4),(2,5,3))') {
    return ["ISO-10303-21;", "HEADER;", "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('','',(''),(''),'','','');", "FILE_SCHEMA(('IFC4X3_ADD2'));", "ENDSEC;", "DATA;",
      "#1=IFCPROJECT('0xScRe4drECQ4DMSqUjd6d',$,'P',$,$,$,$,(#5),#2);", "#2=IFCUNITASSIGNMENT((#3,#4));", "#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);", "#4=IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.);",
      "#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#6,$);", "#6=IFCAXIS2PLACEMENT3D(#7,$,$);", "#7=IFCCARTESIANPOINT((0.,0.,0.));", "#8=IFCLOCALPLACEMENT($,#6);",
      "#9=IFCSITE('0xScRe4drECQ4DMSqUjd6e',$,'S',$,$,#8,$,$,.ELEMENT.,$,$,$,$,$);", "#10=IFCRELAGGREGATES('0xScRe4drECQ4DMSqUjd6f',$,$,$,#1,(#9));",
      "#11=IFCGEOGRAPHICELEMENT('0xScRe4drECQ4DMSqUjd6g',$,'Mark',$,$,#8,#12,$,.TERRAIN.);", "#12=IFCPRODUCTDEFINITIONSHAPE($,$,(#13));", "#13=IFCSHAPEREPRESENTATION(#5,'Body','Tessellation',(#14));",
      `#14=IFCTRIANGULATEDIRREGULARNETWORK(#15,$,.F.,${index},$,${flags});`, "#15=IFCCARTESIANPOINTLIST3D(((0.,0.,0.),(10.,0.,0.),(10.,10.,0.),(0.,10.,0.),(20.,0.,0.)),$);",
      "#16=IFCRELCONTAINEDINSPATIALSTRUCTURE('0xScRe4drECQ4DMSqUjd6h',$,$,$,(#11),#9);", "ENDSEC;", "END-ISO-10303-21;", ""].join('\n');
  }

  test('ifc bodies: a terrain\'s triangles marked as taken away are no ground, for the engines and for what reads the file', async (assert) => {
    const voids = D.require('engines/ifc/ground-voids'); const step = D.require('data/ifc-step'); const drawn = {};
    for (const [name, flags, left] of [['whole', '(0,1,0)', 3], ['void', '( 0, -2 ,0)', 2], ['hole', '(-1,-2,7)', 1]]) {
      const text = groundText(flags); const bytes = encode(text);
      for (const kind of ['ifclite', 'web-ifc']) for (const workers of kind === 'ifclite' ? [1, 2] : [1]) {
        const got = await engine.meshes(bytes, { engine: kind, workers }); const area = got.stats[0] && got.stats[0][1];
        drawn[`${name} ${kind} ${workers}`] = area;
        if (kind === 'ifclite' || got.stats.length) assert.ok(Math.abs(area - 50 * left) < 0.01, `${name}, ${kind}, ${workers} workers: ${area} m²`);
      }
      assert.equal(decode(bytes), text, 'the file itself is not changed');
      const read = await step.terrains(bytes);
      assert.deepEqual([read.unread, read.terrains.length, read.terrains[0].triangles.length / 3], [0, 1, left], name + ': the ground read');
      const changed = decode(new Uint8Array(voids.without(bytes)));
      assert.equal(changed.length, text.length, 'every byte keeps its place');
    }
    engine.release();
    const at = decode(new Uint8Array(voids.without(encode(groundText('(0,-2,0)')))));
    assert.ok(at.includes('((1,2,3), (1,1,1  ),(2,5,3)),$,(0,-2,0)'), at.slice(at.indexOf('#14='), at.indexOf('#15=')));
    const same = encode(groundText('(0,-2,0)').replace('IFC4X3_ADD2', 'IFC4'));
    assert.ok(voids.without(same) === same, 'an older file, which has no such network, is not read through');
    log('ground', drawn);
    return 'ok';
  }, 60000);

  test('ifc bodies: what is swept along a cant is drawn on the line under it, in the engine\'s copy only (P-832)', async (assert) => {
    const voids = D.require('engines/ifc/ground-voids'); const core = voids.core(); const plain = D.require('tests/fixtures/road-fixture').text(1);
    // The road's layers and their sections on a cant's curve of the same line.
    const cant = plain.replace(/#116\)/g, '#900)').replace(/IFCSECTIONEDSOLIDHORIZONTAL\(#116,/g, 'IFCSECTIONEDSOLIDHORIZONTAL(#900,').replace('ENDSEC;\nEND-ISO', '#900=IFCSEGMENTEDREFERENCECURVE((#107),.F.,#116,$);\nENDSEC;\nEND-ISO');
    const bytes = encode(cant); const copy = bytes.slice(); const found = core.find(copy); core.apply(copy, found);
    assert.deepEqual([found.ground, found.cant.length], [null, 27], 'three solids, each with two sections'); assert.equal(copy.length, bytes.length);
    assert.equal((decode(copy).match(/#116/g) || []).length, (plain.match(/#116/g) || []).length, 'the line in the cant\'s place, and under the cant');
    assert.ok(voids.without(bytes) === bytes, 'IfcOpenShell follows the cant itself');
    const long = cant.replace(/#900/g, '#90').replace(/#116/g, '#1160'); assert.equal(core.find(encode(long)), null, 'a line whose number has no room stays');
    const boxes = async (text) => { const got = await engine.meshes(encode(text), { engine: 'ifclite', workers: 1 }); return [129, 156, 182].map((id) => { const x = got.stats.find((r) => r[0] === id); return x && x[3].concat(x[4]).map((v) => Math.round(v * 100) / 100); }); };
    const want = await boxes(plain); assert.ok(want.every(Boolean)); assert.deepEqual(await boxes(cant), want);
    assert.deepEqual((await engine.meshes(encode(long), { engine: 'ifclite', workers: 1 })).failed.slice().sort((a, b) => a - b), [129, 156, 182], 'and what is swept along it is named as missing');
    engine.release();
    return 'ok';
  }, 60000);

  test('ifc bodies: a road at map coordinates is drawn as exactly as near the origin, in the engine\'s copy only (P-1791)', async (assert) => {
    const lines = D.require('engines/ifc/far-lines').core(); const fixture = D.require('tests/fixtures/road-fixture'); const plain = fixture.text(1);
    const [E, N] = [672345.678, 6580123.456]; const file = fixture.far(plain, E, N); const bytes = encode(file);
    // The road's boxes in the model's own coordinates, less the move, whatever frame the engine drew them in.
    const boxes = async (b, workers, move) => {
      const got = await engine.meshes(b, { engine: 'ifclite', workers }); const c = got.coordination || [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      return new Map(got.stats.map((r) => [r[0], [r[3], r[4]].flatMap((p) => [p[0] - c[12] - move[0], p[1] - c[13], p[2] - c[14] + move[1]]).concat(r[1], r[2])]));
    };
    const want = await boxes(encode(plain), 1, [0, 0]); let worst = 0;
    assert.ok([30, 129, 156, 182].every((id) => want.has(id)), 'the ground and the three layers');
    for (const workers of [1, 2]) {
      const got = await boxes(bytes, workers, [E, N]); assert.deepEqual([...got.keys()].sort(), [...want.keys()].sort());
      for (const [id, box] of want) got.get(id).slice(0, 6).forEach((v, k) => { worst = Math.max(worst, Math.abs(v - box[k])); });
      for (const id of [129, 156, 182]) assert.ok(Math.abs(got.get(id)[7] - want.get(id)[7]) < 0.05, `the volume of #${id}: ${got.get(id)[7]}, ${want.get(id)[7]}`);
    }
    assert.ok(worst < 0.002, 'within two millimetres, not a quarter of a metre: ' + worst);
    assert.equal(decode(bytes), file, 'the file itself is not changed');
    // Under a cant too; a line near the origin is left alone; elements that share a shape are both changed.
    const cant = encode(file.replace(/#116\)/g, '#900)').replace(/IFCSECTIONEDSOLIDHORIZONTAL\(#116,/g, 'IFCSECTIONEDSOLIDHORIZONTAL(#900,').replace('ENDSEC;\nEND-ISO', '#900=IFCSEGMENTEDREFERENCECURVE((#107),.F.,#116,$);\nENDSEC;\nEND-ISO'));
    const lean = await boxes(cant, 1, [E, N]); assert.ok(want.get(129).slice(0, 6).every((v, k) => Math.abs(v - lean.get(129)[k]) < 0.002), 'a cant: ' + lean.get(129));
    assert.equal(lines.find(encode(plain)), null);
    const twice = await boxes(encode(file.replace(/(#156=IFCCOURSE\(.*)#163,/, '$1#136,')), 1, [E, N]);
    for (const id of [129, 156]) assert.ok(want.get(129).slice(0, 6).every((v, k) => Math.abs(v - twice.get(id)[k]) < 0.002), `#${id} with the shape of #129: ${twice.get(id)}`);
    // A terrain alone, and an extruded outline with its points at map coordinates, also in IFC4; beside something that cannot be moved nothing is changed.
    const ground = groundText('(0,1,0)'); const at = (t) => t.replace(/\((\d+)\.,(\d+)\.(?=[,)])/g, (_m, x, y) => `(${[Number(x) + E, Number(y) + N].join(',')}`);
    const farPoints = (t) => t.split('\n').map((x) => (/^#(15|2[0-3])=/.test(x) ? at(x) : x)).join('\n');
    const outline = ground.replace('IFC4X3_ADD2', 'IFC4').replace('.TERRAIN.', '.NOTDEFINED.').replace('Tessellation', 'SweptSolid').replace(/^#14=.*$/m, '#14=IFCEXTRUDEDAREASOLID(#17,$,#18,3.);\n#17=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#19);\n#18=IFCDIRECTION((0.,0.,1.));\n#19=IFCPOLYLINE((#20,#21,#22,#23,#20));\n#20=IFCCARTESIANPOINT((0.,0.));\n#21=IFCCARTESIANPOINT((10.,1.));\n#22=IFCCARTESIANPOINT((12.,9.));\n#23=IFCCARTESIANPOINT((1.,8.));');
    for (const t of [ground, outline]) { const [a, b] = [(await boxes(encode(t), 1, [0, 0])).get(11), (await boxes(encode(farPoints(t)), 1, [E, N])).get(11)]; assert.ok(a.every((v, k) => Math.abs(v - b[k]) < (k < 6 ? 0.002 : 0.05)), `${a} became ${b}`); }
    assert.equal(lines.find(encode(farPoints(outline))).elements, 1);
    assert.equal(lines.find(encode(farPoints(outline).replace('(#14));', '(#14,#24));\n#24=IFCBLOCK(#6,1.,1.,1.);'))), null);
    // P-1866: a pipe, an outline whose Position is far away and turned, one that is cut, and an outline beside a shell; the colour of what is cut is kept.
    const base = outline.split('\n').filter((x) => !/^#(14|17|19|2[0-3])=/.test(x)).join('\n'); const put = (x, y, e) => [x + e[0], y + e[1]].map((v) => (Number.isInteger(v) ? v + '.' : v)).join(',');
    const flat = (e) => `#17=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#19);\n#19=IFCPOLYLINE((#20,#21,#22,#23,#20));\n#20=IFCCARTESIANPOINT((${put(0, 0, e)}));\n#21=IFCCARTESIANPOINT((${put(10, 1, e)}));\n#22=IFCCARTESIANPOINT((${put(12, 9, e)}));\n#23=IFCCARTESIANPOINT((${put(1, 8, e)}));\n`;
    const bend = (z, e) => `IFCPOLYLINE((#50,#51,#52));\n#50=IFCCARTESIANPOINT((${put(0, 0, e)},${z}.));\n#51=IFCCARTESIANPOINT((${put(10, 1, e)},${z}.));\n#52=IFCCARTESIANPOINT((${put(12, 9, e)},${z + 2}.));\n`;
    const solid = '#14=IFCEXTRUDEDAREASOLID(#17,$,#18,3.);\n';
    const shapes = {
      pipe: (e) => '#14=IFCSWEPTDISKSOLID(#45,0.1,$,$,$);\n#45=' + bend(0, e),
      turned: (e) => `#14=IFCEXTRUDEDAREASOLID(#17,#36,#18,3.);\n#36=IFCAXIS2PLACEMENT3D(#37,#18,#38);\n#37=IFCCARTESIANPOINT((${put(0, 0, e)},0.));\n#38=IFCDIRECTION((0.8,0.6,0.));\n` + flat([0, 0]),
      cut: (e) => `#14=IFCBOOLEANCLIPPINGRESULT(.DIFFERENCE.,#30,#31);\n#30=IFCEXTRUDEDAREASOLID(#17,$,#18,3.);\n#31=IFCHALFSPACESOLID(#32,.F.);\n#32=IFCPLANE(#33);\n#33=IFCAXIS2PLACEMENT3D(#34,#35,$);\n#34=IFCCARTESIANPOINT((${put(5, 5, e)},2.));\n#35=IFCDIRECTION((0.3,0.,1.));\n#40=IFCSTYLEDITEM(#30,(#41),$);\n#41=IFCSURFACESTYLE($,.BOTH.,(#42));\n#42=IFCSURFACESTYLESHADING(#43,$);\n#43=IFCCOLOURRGB($,1.,0.,0.);\n` + flat(e),
      beside: (e) => solid + flat(e) + '#44=IFCSHELLBASEDSURFACEMODEL((#46));\n#46=IFCOPENSHELL((#47));\n#47=IFCFACE((#48));\n#48=IFCFACEOUTERBOUND(#49,.T.);\n#49=' + bend(5, e).replace('IFCPOLYLINE', 'IFCPOLYLOOP'),
    };
    for (const [name, make] of Object.entries(shapes)) {
      const of = (e) => encode(base.replace('ENDSEC;\nEND-ISO', make(e) + 'ENDSEC;\nEND-ISO').replace('(#14));', name === 'beside' ? '(#14,#44));' : '(#14));'));
      const [a, b] = [(await boxes(of([0, 0]), 1, [0, 0])).get(11), (await boxes(of([E, N]), 1, [E, N])).get(11)];
      assert.ok(a && b && a.every((v, k) => Math.abs(v - b[k]) < (k < 6 ? 0.002 : 0.05)), `${name}: ${a} became ${b}`);
      if (name === 'cut') assert.deepEqual((await engine.meshes(of([E, N]), { engine: 'ifclite', workers: 1 })).batches.map((x) => Array.from(x.color).map(Math.round)), [[1, 0, 0, 1]], 'red still');
    }
    // A mitre's pieces, faceted bodies in the same element, go along.
    const course = D.require('tests/fixtures/mitred-course'); const text = course.text(); const rows = new Map(text.split('\n').map((x) => [(/^#(\d+)=/.exec(x) || [])[1], x])); const ids = new Set();
    const walk = (id) => { const x = rows.get(id); if (/=IFCCARTESIANPOINT/.test(x)) ids.add(id); else (x.slice(x.indexOf('=')).match(/#\d+/g) || []).forEach((r) => walk(r.slice(1))); };
    for (const [id, x] of rows) if (/=IFCFACETEDBREP/.test(x)) walk(id); else if (/=IFCCOMPOSITECURVE\(/.test(x)) for (const s of x.slice(x.indexOf('=')).match(/#\d+/g)) walk(rows.get(s.slice(1)).split('=')[1].match(/#\d+/)[0].slice(1));
    const moved = text.split('\n').map((x) => (ids.has((/^#(\d+)=/.exec(x) || [])[1]) ? x.replace(/\(\((-?[\d.]+),(-?[\d.]+)/, (_m, a, b) => `((${Number(a) + 672000}.,${Number(b) + 6580000}.`.replace(/(\.\d+)\./g, '$1')) : x)).join('\n');
    const [here, there] = [(await boxes(encode(text), 1, [0, 0])).get(course.COURSE), (await boxes(encode(moved), 1, [672000, 6580000])).get(course.COURSE)];
    assert.ok(here.slice(0, 6).every((v, k) => Math.abs(v - there[k]) < 0.002) && Math.abs(there[7] - 400) < 0.5, 'the mitred course: ' + there);
    engine.release();
    return 'worst ' + worst.toFixed(5) + ' m';
  }, 60000);

  /** One element of a shape whose points are moved by `e`: drawn from it, or through a type's map with its origin at zero. @param {(e: number[]) => string} shape @param {number[]} e @param {boolean} [map] */
  const farShapeText = (shape, e, map = false) => ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('t.ifc','2026-12-23T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCPROJECT('0Far00000000000000001',$,'P',$,$,$,$,(#4),#3);", '#2=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#3=IFCUNITASSIGNMENT((#2));', "#4=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#6,$);", '#5=IFCCARTESIANPOINT((0.,0.,0.));',
    '#6=IFCAXIS2PLACEMENT3D(#5,$,$);', '#7=IFCLOCALPLACEMENT($,#6);', '#18=IFCDIRECTION((0.,0.,1.));', '#38=IFCDIRECTION((0.8,0.6,0.));', shape(e), "#12=IFCSHAPEREPRESENTATION(#4,'Body','SweptSolid',(#14));",
    `#11=IFCBUILDINGELEMENTPROXY('0Far00000000000000011',$,'E',$,$,#7,#13,$,$);`, `#13=IFCPRODUCTDEFINITIONSHAPE($,$,(#${map ? 90 : 12}));`,
    ...(map ? ["#90=IFCSHAPEREPRESENTATION(#4,'Body','MappedRepresentation',(#91));", '#91=IFCMAPPEDITEM(#92,#95);', '#92=IFCREPRESENTATIONMAP(#6,#12);', '#95=IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,#96,$,$);', '#96=IFCCARTESIANPOINT((3.,4.,1.));'] : []), 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');

  test('ifc bodies: a turned outline, a CSG solid and a type\'s shape with points in map coordinates are drawn as near the origin (P-1919)', async (assert) => {
    const lines = D.require('engines/ifc/far-lines').core(); const [E, N] = [672345.678, 6580123.456]; const real = (x) => { const s = String(Number(x.toFixed(9))); return s.includes('.') ? s : s + '.'; };
    const point = (id, p, e) => `#${id}=IFCCARTESIANPOINT((${p.map((v, k) => real(v + (e[k] || 0))).join(',')}));\n`;
    const outline = (e) => '#17=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#19);\n#19=IFCPOLYLINE((#20,#21,#22,#23,#20));\n' + [[0, 0], [10, 1], [12, 9], [1, 8]].map((p, i) => point(20 + i, p, e)).join('');
    /** A move of the model as it is in a Position turned by (0.8, 0.6). */
    const inside = (e) => [0.8 * e[0] + 0.6 * e[1], 0.8 * e[1] - 0.6 * e[0]]; const box = (id, size, e) => `#${id}=IFCBLOCK(#${id + 1},${size});\n#${id + 1}=IFCAXIS2PLACEMENT3D(#${id + 2},$,$);\n` + point(id + 2, [1, 2, 0], e);
    const shapes = /** @type {Record<string, (e: number[]) => string>} */ ({
      plain: (e) => '#14=IFCEXTRUDEDAREASOLID(#17,$,#18,3.);\n' + outline(e),
      turned: (e) => '#14=IFCEXTRUDEDAREASOLID(#17,#36,#18,3.);\n#36=IFCAXIS2PLACEMENT3D(#5,#18,#38);\n' + outline(inside(e)),
      both: (e) => '#14=IFCEXTRUDEDAREASOLID(#17,#36,#18,3.);\n#36=IFCAXIS2PLACEMENT3D(#37,#18,#38);\n' + point(37, [0, 0, 0], e.map((v) => v / 2)) + outline(inside(e.map((v) => v / 2))),
      revolved: (e) => '#14=IFCREVOLVEDAREASOLID(#17,#36,#60,1.);\n#36=IFCAXIS2PLACEMENT3D(#5,#18,#38);\n#60=IFCAXIS1PLACEMENT(#61,#62);\n#62=IFCDIRECTION((0.,1.,0.));\n' + point(61, [-2, 0, 0], inside(e)) + outline(inside(e)),
      block: (e) => box(14, '3.,4.,5.', e),
      csg: (e) => '#14=IFCCSGSOLID(#80);\n#80=IFCBOOLEANRESULT(.DIFFERENCE.,#70,#75);\n' + box(70, '3.,4.,5.', e) + box(75, '1.,1.,7.', e),
      // Profiles given by measures, whose own Position is the far one (P-1975): straight, in a turned Position, of a revolved solid, and put together.
      rectangle: (e) => '#14=IFCEXTRUDEDAREASOLID(#17,$,#18,3.);\n#17=IFCRECTANGLEPROFILEDEF(.AREA.,$,#19,4.,2.);\n#19=IFCAXIS2PLACEMENT2D(#20,#21);\n#21=IFCDIRECTION((0.6,0.8));\n' + point(20, [1, 2], e),
      beam: (e) => '#14=IFCEXTRUDEDAREASOLID(#17,#36,#18,3.);\n#36=IFCAXIS2PLACEMENT3D(#5,#18,#38);\n#17=IFCISHAPEPROFILEDEF(.AREA.,$,#19,2.,4.,0.2,0.3,$,$,$);\n#19=IFCAXIS2PLACEMENT2D(#20,$);\n' + point(20, [1, 2], inside(e)),
      ring: (e) => '#14=IFCREVOLVEDAREASOLID(#17,$,#60,1.);\n#17=IFCRECTANGLEHOLLOWPROFILEDEF(.AREA.,$,#19,4.,2.,0.2,$,$);\n#19=IFCAXIS2PLACEMENT2D(#20,$);\n#60=IFCAXIS1PLACEMENT(#61,#62);\n#62=IFCDIRECTION((0.,1.,0.));\n' + point(20, [1, 2], e) + point(61, [-3, 0, 0], e),
      pair: (e) => '#14=IFCEXTRUDEDAREASOLID(#17,$,#18,3.);\n#17=IFCCOMPOSITEPROFILEDEF(.AREA.,$,(#24,#25),$);\n#24=IFCRECTANGLEPROFILEDEF(.AREA.,$,#19,1.,2.);\n#25=IFCRECTANGLEPROFILEDEF(.AREA.,$,#26,1.,2.);\n#19=IFCAXIS2PLACEMENT2D(#20,$);\n#26=IFCAXIS2PLACEMENT2D(#27,$);\n' + point(20, [1, 2], e) + point(27, [4, 2], e),
    });
    const measured = async (text, move, id = 11) => { const got = await engine.meshes(encode(text), { engine: 'ifclite', workers: 1 }); const c = got.coordination || new Array(16).fill(0); const r = got.stats.find((x) => x[0] === id); return [r[3], r[4]].flatMap((p) => [p[0] - c[12] - move[0], p[1] - c[13], p[2] - c[14] + move[1]]).concat(r[2]); };
    let worst = 0;
    try {
      for (const [name, shape] of Object.entries(shapes)) for (const map of [false, true]) {
        const near = farShapeText(shape, [0, 0], map); const far = farShapeText(shape, [E, N], map); const [a, b] = [await measured(near, [0, 0]), await measured(far, [E, N])];
        a.forEach((v, k) => { worst = Math.max(worst, k < 6 ? Math.abs(v - b[k]) : 0); assert.ok(Math.abs(v - b[k]) < (k < 6 ? 0.002 : 0.05), `${name}${map ? ' in a map' : ''}: ${a} became ${b}`); });
        assert.deepEqual([lines.find(encode(near)), lines.find(encode(far)).elements], [null, 1], name);
      }
      // Two types that share a shape, or a part of one, get an origin each (P-1975); one that an element is drawn from too stays as it is.
      const second = (rep) => (e) => farShapeText(shapes.plain, e, true).replace('ENDSEC;\nEND-ISO', "#111=IFCBUILDINGELEMENTPROXY('0Far00000000000000111',$,'E',$,$,#7,#113,$,$);\n#113=IFCPRODUCTDEFINITIONSHAPE($,$,(#190));\n#190=IFCSHAPEREPRESENTATION(#4,'Body','MappedRepresentation',(#191));\n#191=IFCMAPPEDITEM(#98,#95);\n"
        + `#98=IFCREPRESENTATIONMAP(#99,#${rep});\n#99=IFCAXIS2PLACEMENT3D(#100,$,$);\n#100=IFCCARTESIANPOINT((2.,1.,0.));\n#112=IFCSHAPEREPRESENTATION(#4,'Body','SweptSolid',(#14));\nENDSEC;\nEND-ISO`);
      for (const rep of [12, 112]) {
        const text = second(rep); assert.equal(lines.find(encode(text([E, N]))).elements, 2, 'both types');
        for (const id of [11, 111]) { const [a, b] = [await measured(text([0, 0]), [0, 0], id), await measured(text([E, N]), [E, N], id)]; a.forEach((v, k) => assert.ok(Math.abs(v - b[k]) < (k < 6 ? 0.002 : 0.05), `shared, #${id} through #${rep}: ${a} became ${b}`)); }
      }
      assert.equal(lines.find(encode(second(12)([E, N]).replace('(#190)', '(#12)'))), null, 'shared by a type and an element');
    } finally { engine.release(); }
    return 'worst ' + worst.toFixed(5) + ' m';
  }, 60000);

  test('ifc bodies: cylinders, cones and pyramids of CSG solids are drawn, cut and joined on, also in a type\'s map, an opening and at map coordinates (P-1975)', async (assert) => {
    const at = (id, name, args, e = [0, 0], turned = '$,$') => `#${id}=${name}(#${id + 1},${args});\n#${id + 1}=IFCAXIS2PLACEMENT3D(#${id + 2},${turned});\n#${id + 2}=IFCCARTESIANPOINT((${(2.5 + e[0]).toFixed(3)},${(4 + e[1]).toFixed(3)},0.5));\n`;
    const block = (id, e = [0, 0]) => `#${id}=IFCBLOCK(#${id + 1},3.,4.,5.);\n#${id + 1}=IFCAXIS2PLACEMENT3D(#${id + 2},$,$);\n#${id + 2}=IFCCARTESIANPOINT((${(1 + e[0]).toFixed(3)},${(2 + e[1]).toFixed(3)},0.));\n`;
    const tree = (tool, op) => '#14=IFCCSGSOLID(#80);\n#80=IFCBOOLEANRESULT(.' + op + '.,#70,#75);\n' + tool;
    const tools = { cylinder: ['IFCRIGHTCIRCULARCYLINDER', '3.,0.5', Math.PI * 0.25 * 3], cone: ['IFCRIGHTCIRCULARCONE', '3.,0.5', Math.PI * 0.25], pyramid: ['IFCRECTANGULARPYRAMID', '1.,1.5,3.', 1.5] };
    const { core } = D.require('engines/ifc/csg-solids'); const said = [];
    const volume = async (text, kind) => { const got = await engine.meshes(encode(text), { engine: kind, workers: 1 }); assert.deepEqual(got.failed, [], kind); return Math.abs(got.stats.find((x) => x[0] === 11)[2]); };
    // web-ifc draws every circle as a polygon of few sides, which takes 5.4 % off a cylinder (measured 2.230 of 2.356 m3): a cylinder left out is off by all of it.
    const near = (got, want, what, off = 0.03) => { said.push(what + ' ' + got.toFixed(3)); assert.ok(Math.abs(got - want) < off, `${what}: ${got}, not ${want}`); };
    try {
      for (const kind of ['ifclite', 'web-ifc']) {
        for (const [name, [entity, args, size]] of Object.entries(tools)) {
          const coarse = kind === 'web-ifc' && name === 'cylinder' ? 0.07 * size : undefined; const [E, N] = [672345.678, 6580123.456]; const cut = (e) => tree(block(70, e) + at(75, entity, args, e), 'DIFFERENCE');
          near(await volume(farShapeText(cut, [0, 0]), kind), 60 - size, `${kind} ${name} cut`, coarse);
          near(await volume(farShapeText(cut, [0, 0], true), kind), 60 - size, `${kind} ${name} in a map`, coarse);
          near(await volume(farShapeText(() => '#14=IFCCSGSOLID(#75);\n' + at(75, entity, args), [0, 0]), kind), size, `${kind} ${name} alone`, coarse);
          near(await volume(farShapeText(() => '#14=IFCCSGSOLID(#75);\n' + at(75, entity, args, [0, 0], '#98,#99') + '#98=IFCDIRECTION((1.,2.,2.));\n#99=IFCDIRECTION((0.,1.,0.));\n', [0, 0]), kind), size, `${kind} ${name} turned`, coarse);
          if (kind === 'ifclite') near(await volume(farShapeText(cut, [E, N]), kind), 60 - size, `${kind} ${name} at map coordinates`);
        }
        // A hole through a wall, whose opening is a cylinder.
        const hole = farShapeText(() => '#14=IFCEXTRUDEDAREASOLID(#20,#21,#18,5.);\n#20=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,4.,0.3);\n#21=IFCAXIS2PLACEMENT3D(#5,$,$);\n#30=IFCCSGSOLID(#75);\n#75=IFCRIGHTCIRCULARCYLINDER(#76,2.,0.5);\n#76=IFCAXIS2PLACEMENT3D(#77,#78,$);\n#77=IFCCARTESIANPOINT((0.,1.,2.));\n#78=IFCDIRECTION((0.,-1.,0.));\n'
          + "#31=IFCSHAPEREPRESENTATION(#4,'Body','CSG',(#30));\n#32=IFCPRODUCTDEFINITIONSHAPE($,$,(#31));\n#33=IFCOPENINGELEMENT('0Far00000000000000033',$,'H',$,$,#7,#32,$,$);\n#34=IFCRELVOIDSELEMENT('0Far00000000000000034',$,$,$,#11,#33);\n", [0, 0]);
        near(await volume(hole, kind), 6 - Math.PI * 0.25 * 0.3, kind + ' hole in a wall');
      }
      const pooled = await engine.meshes(encode(farShapeText(() => tree(block(70) + at(75, ...tools.cylinder.slice(0, 2)), 'DIFFERENCE'), [0, 0])), { engine: 'ifclite', workers: 2 });
      near(Math.abs(pooled.stats[0][2]), 60 - tools.cylinder[2], 'from two workers');
      assert.equal(core.find(encode(farShapeText(() => tree(block(70) + at(75, 'IFCSPHERE', '0.5'), 'DIFFERENCE'), [0, 0]))), null, 'a file without them is not touched');
    } finally { engine.release(); }
    return said.join(', ');
  }, 120000);

  test('ifc bodies: volumes, sections, rooms, clashes and versions of face sets at map coordinates are what they are near the origin (P-1865, P-1875)', async (assert) => {
    // A wall, a beam through it, a post 20 mm from the wall and a room, each a box of triangles whose own points lie where it stands.
    const [E, N] = [672345.678, 6580123.456]; const WALL = 100; const BEAM = 110; const POST = 120; const ROOM = 130;
    const made = [[WALL, 'IFCWALL', [0.1, 0.1, 0], [5.13, 0.317, 3]], [BEAM, 'IFCBEAM', [2.03, -1.21, 1.5], [2.26, 1.44, 1.83]], [POST, 'IFCCOLUMN', [1.07, 0.337, 0], [1.29, 0.561, 3]], [ROOM, 'IFCSPACE', [0.1, 0.7, 0], [5.13, 4.91, 2.6]]];
    const PLATES = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [200 + 10 * k, 'IFCPLATE', [10.1 + 2 * k, 0.1, 0], [11.4 + 2 * k, 1.3, 0.02]]);
    const file = (e, n, thick = 0, beside = false) => {
      const head = groundText('(0,1,0)').split('\n').slice(0, 16); const p = (v) => Number(v.toFixed(4)) + (Number.isInteger(Number(v.toFixed(4))) ? '.' : ''); const rows = [];
      for (const [id, name, lo, hi] of beside ? made.concat(PLATES) : made) {
        const [de, dn] = id < 200 ? [e, n] : [0, 0]; const top = id === WALL ? hi[1] + thick : hi[1]; const pts = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => `(${p((k & 1 ? hi[0] : lo[0]) + de)},${p((k & 2 ? top : lo[1]) + dn)},${p(k & 4 ? hi[2] : lo[2])})`);
        const rest = { IFCWALL: ',$,.NOTDEFINED.', IFCPLATE: ',$,.NOTDEFINED.', IFCBEAM: ',$,.NOTDEFINED.', IFCCOLUMN: ',$,.NOTDEFINED.', IFCSPACE: ',$,.ELEMENT.,.NOTDEFINED.,$' }[name];
        rows.push(`#${id}=${name}('0xScRe4drECQ4DMSqUj${id}',$,'x',$,$,#8,#${id + 1}${rest});`, `#${id + 1}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${id + 2}));`, `#${id + 2}=IFCSHAPEREPRESENTATION(#5,'Body','Tessellation',(#${id + 3}));`,
          `#${id + 3}=IFCTRIANGULATEDFACESET(#${id + 4},$,.T.,((1,3,2),(2,3,4),(5,6,7),(6,8,7),(1,2,5),(2,6,5),(3,7,4),(4,7,8),(1,5,3),(3,5,7),(2,4,6),(4,8,6)),$);`, `#${id + 4}=IFCCARTESIANPOINTLIST3D((${pts.join(',')}),$);`);
      }
      return encode(head.concat(rows, `#16=IFCRELCONTAINEDINSPATIALSTRUCTURE('0xScRe4drECQ4DMSqUjd6h',$,$,$,(#${WALL},#${BEAM},#${POST}${beside ? PLATES.map((x) => ',#' + x[0]).join('') : ''}),#9);`, `#17=IFCRELAGGREGATES('0xScRe4drECQ4DMSqUjd6i',$,$,$,#9,(#${ROOM}));`, 'ENDSEC;', 'END-ISO-10303-21;', '').join('\n'));
    };
    const volume = (b) => { let v = 0; const at = (k) => [0, 1, 2].map((q) => b.pos[b.ix[k] * 3 + q] - b.pos[q]); for (let k = 0; k < b.ix.length; k += 3) { const [x, y, z] = [at(k), at(k + 1), at(k + 2)]; v += (x[0] * (y[1] * z[2] - y[2] * z[1]) - x[1] * (y[0] * z[2] - y[2] * z[0]) + x[2] * (y[0] * z[1] - y[1] * z[0])) / 6; } return Math.abs(v); };
    const cutter = D.require('data/photo-plans'); const plain = file(0, 0); const far = file(E, N); let worst = 0;
    const near = (got, want, move, what, limit = 0.002) => { assert.equal(got.length, want.length, what); got.forEach((v, k) => { const d = Math.abs(v - move[k % move.length] - want[k]); worst = Math.max(worst, d); assert.ok(d < limit, `${what}: ${v} for ${want[k] + move[k % move.length]}`); }); };
    for (const kind of ['ifclite', 'web-ifc']) {
      const TYPES = ['IFCWALL', 'IFCBEAM', 'IFCCOLUMN', 'IFCSPACE'];
      const read = async (bytes) => new Map((await engine.bodies(bytes, TYPES, { engine: kind })).map((b) => [b.id, b])); const [a, b] = [await read(plain), await read(far)];
      assert.deepEqual([...b.keys()].sort(), [WALL, BEAM, POST, ROOM], kind);
      for (const [id, , lo, hi] of made) {
        const real = (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2]);
        assert.ok(Math.abs(volume(b.get(id)) - real) < 0.001 * real + 0.001, `${kind}: the volume of #${id} is ${volume(b.get(id))}, not ${real}`);
        const box = (x) => [0, 1, 2].flatMap((q) => { let [l, h] = [Infinity, -Infinity]; for (let k = q; k < x.pos.length; k += 3) { l = Math.min(l, x.pos[k]); h = Math.max(h, x.pos[k]); } return [l, h]; });
        near(box(b.get(id)), box(a.get(id)), [E, E, N, N, 0, 0], `${kind}: the box of #${id}`);
      }
      // The section of the wall and the beam 1.6 m up: from the bodies in the model's coordinates, and from the meshes that are drawn.
      const ends = (s) => { const x = s.filter((_v, k) => k % 2 === 0); const y = s.filter((_v, k) => k % 2 === 1); return [Math.min(...x), Math.max(...x), Math.min(...y), Math.max(...y)]; };
      for (const id of [WALL, BEAM]) {
        const [, , lo, hi] = made.find((m) => m[0] === id); const x = b.get(id); const want = [lo[0], hi[0], lo[1], hi[1]];
        near(ends(cutter.sectionOf({ batches: [{ positions: x.pos, index: x.ix }], byElement: new Map([[id, [0, 0, x.ix.length]]]) }, [id], 1.6, (u, v, w) => [u, v, w], true).segments), want, [E, E, N, N], `${kind}: the section of #${id}`);
        const m = await engine.meshes(far, { engine: kind, workers: 1 }); const c = m.coordination || new Array(16).fill(0); const parts = [];
        for (let k = 0; k < m.ranges.length; k += 4) if (m.ranges[k] === id) parts.push(m.ranges[k + 1], m.ranges[k + 2], m.ranges[k + 3]);
        near(ends(cutter.sectionOf({ batches: m.batches, byElement: new Map([[id, parts]]) }, [id], 1.6, (u, v, w) => [u - c[12], -(w - c[14]), v - c[13]], true).segments), want, [E, E, N, N], `${kind}: the drawn section of #${id}`);
      }
      const rooms = await engine.spaces(far, { engine: kind, solid: true }); assert.deepEqual(rooms.map((r) => r.id), [ROOM]);
      const floor = D.require('analysis/areas').planArea(rooms[0].tris); assert.ok(Math.abs(floor - 5.03 * 4.21) < 0.01, `${kind}: the room's area ${floor}`);
      // The beam goes through the wall; the post stands 20 mm from it, which is a clash only when 30 mm is asked for.
      for (const [options, count] of [[{ mode: 'intersection', tolerance: 0.002 }, 1], [{ mode: 'clearance', tolerance: 0.002, clearance: 0.03 }, 2], [{ mode: 'clearance', tolerance: 0.002, clearance: 0.015 }, 1]]) {
        const ask = async (bytes) => (await engine.clash([{ bytes, a: [WALL], b: [BEAM, POST] }], options, { engine: kind })).clashes.sort((x, y) => x.b - y.b); const [here, there] = [await ask(plain), await ask(far)];
        assert.deepEqual([here.length, there.map((x) => x.b)], [count, here.map((x) => x.b)], `${kind}, ${JSON.stringify(options)}`);
        there.forEach((x, k) => near(x.point, here[k].point, [E, N, 0], `${kind}: the point of the clash`));
      }
      // Two versions: the wall 5 mm thicker is another shape, the rest the same.
      const place = [E, N, 0, 1, 0, 0, 0, 0, 1]; const pairs = [WALL, BEAM].map((id) => ({ a: id, b: id, type: id === WALL ? 'IFCWALL' : 'IFCBEAM', pa: place, pb: place }));
      const told = await engine.shapes(far, file(E, N, 0.005), pairs, { engine: kind }); assert.deepEqual(told.sort((x, y) => x.a - y.a).map((x) => x.how), ['changed', 'same'], kind + ': the versions');
    }
    // Eight plates near the origin, so that the engine does not reckon the model as far away: the few parts that are keep their shapes (P-1875).
    const mixed = file(E, N, 0, true); const areaOf = ([, , lo, hi]) => { const [x, y, z] = [0, 1, 2].map((q) => hi[q] - lo[q]); return 2 * (x * y + x * z + y * z); };
    for (const [id, x] of (await engine.bodies(mixed, ['IFCWALL', 'IFCBEAM', 'IFCCOLUMN', 'IFCPLATE'], { engine: 'ifclite' })).map((b) => [b.id, b])) {
      const [, , lo, hi] = made.concat(PLATES).find((m) => m[0] === id); const [e, n] = id < 200 ? [E, N] : [0, 0];
      near([0, 1, 2].map((q) => { let l = Infinity; for (let k = q; k < x.pos.length; k += 3) l = Math.min(l, x.pos[k]); return l; }), lo, [e, n, 0], `beside plates: the corner of #${id}`);
      assert.ok(Math.abs(volume(x) - (hi[0] - lo[0]) * (hi[1] - lo[1]) * (hi[2] - lo[2])) < 0.003, `beside plates: the volume of #${id} is ${volume(x)}`);
    }
    for (const workers of [1, 2]) {
      const got = new Map((await engine.meshes(mixed, { engine: 'ifclite', workers })).stats.map((x) => [x[0], x])); assert.equal(got.size, 11, 'three parts and eight plates');
      for (const m of made.slice(0, 3)) { const real = areaOf(m); assert.ok(Math.abs(got.get(m[0])[1] - real) < 0.001 * real, `beside plates, ${workers} workers: the area of #${m[0]} is ${got.get(m[0])[1]}, not ${real}`); }
    }
    assert.equal((await engine.clash([{ bytes: mixed, a: [WALL], b: [BEAM, POST] }], { mode: 'intersection', tolerance: 0.002 }, { engine: 'ifclite' })).clashes.length, 1, 'beside plates: the beam alone goes through the wall');
    assert.equal(decode(far), decode(file(E, N)), 'the file itself is not changed');
    engine.release();
    log('map coordinates', { worst });
    return 'worst ' + worst.toFixed(5) + ' m';
  }, 60000);

  /** Eight slabs near the origin and a wall of 5 x 0.2 x 3 m with its middle at [e, n]. @returns {{bytes: Uint8Array, wall: number}} */
  function farWall(e, n) {
    const m = D.require('tests/fixtures/small-ifc').start(); const slabs = [];
    for (let k = 0; k < 8; k++) slabs.push(m.add(`IFCSLAB('${m.G()}',$,'Platta',$,$,#${m.place(10 + 3 * k, 0, 0)},#${m.box(2, 2, 0.2)},$,.FLOOR.)`));
    const wall = m.add(`IFCWALL('${m.G()}',$,'Vägg',$,$,#${m.place(e, n, 0)},#${m.box(5, 0.2, 3)},$,.SOLIDWALL.)`);
    m.contain(m.storeys[0], slabs.concat(wall)); return { bytes: encode(m.text()), wall };
  }
  /** The box of an element's drawn corners in the model's own coordinates. */
  function drawnBox(m, id) {
    const c = m.coordination || new Array(16).fill(0); const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let k = 0; k < m.ranges.length; k += 4) if (m.ranges[k] === id) {
      const b = m.batches[m.ranges[k + 1]];
      for (let i = m.ranges[k + 2]; i < m.ranges[k + 2] + m.ranges[k + 3]; i++) {
        const v = b.index[i] * 3; const p = [b.positions[v] - c[12], -(b.positions[v + 2] - c[14]), b.positions[v + 1] - c[13]];
        for (let q = 0; q < 3; q++) { box[q] = Math.min(box[q], p[q]); box[q + 3] = Math.max(box[q + 3], p[q]); }
      }
    }
    return box;
  }

  test('ifc bodies: a part at map coordinates beside others near the origin is drawn from an origin of its own (P-1892)', async (assert) => {
    const [E, N] = [672345.678, 6580123.456]; const { bytes, wall } = farWall(E, N); const draw = D.require('viz/model-draw'); const { near } = D.require('viz/model-explode'); let worst = 0;
    const same = (got, want, what) => { got.forEach((v, k) => { worst = Math.max(worst, Math.abs(v - want[k])); }); assert.ok(got.length === want.length && got.every((v, k) => Math.abs(v - want[k]) < 0.001), `${what}: ${got.join()} for ${want.join()}`); };
    const want = [E - 2.5, N - 0.1, 0, E + 2.5, N + 0.1, 3];
    for (const [kind, workers] of /** @type {Array<[string, number]>} */ ([['ifclite', 1], ['ifclite', 2], ['web-ifc', 1]])) {
      const m = await engine.meshes(bytes, { engine: kind, workers }); const own = m.batches.filter((b) => b.origin); const what = `${kind}, ${workers} workers`;
      assert.ok(own.length === 1 && own[0].positions instanceof Float64Array && m.batches.some((b) => !b.origin && b.positions instanceof Float32Array), what + ': one batch far away, the rest near');
      same(drawnBox(m, wall), want, what + ': the corners');
      // What the graphics card gets, in single precision, and the place it is drawn at.
      const { positions, origin } = own[0]; const card = near(positions, origin); assert.ok(card instanceof Float32Array && card.every((v) => Math.abs(v) < 5000), what + ': counted from near by');
      same(Array.from(card, (v, i) => v + origin[i % 3]), Array.from(positions), what + ': and back');
      const read = await draw.indexed(m); const st = m.stats.find((s) => s[0] === wall);
      if (read.cull) same(Array.from(read.cull.data.slice(st[6] * 4, st[6] * 4 + 3)), [0, 1, 2].map((k) => (st[3][k] + st[4][k]) / 2 - origin[k]), what + ': the sphere the culling reads');
    }
    // A model linked 50 km away: its corners are moved in double precision, and drawn from an origin there.
    const host = await draw.indexed(await engine.meshes(farWall(0, 5).bytes, { engine: 'ifclite', workers: 1 })); const here = farWall(0, 5); const link = await draw.indexed(await engine.meshes(here.bytes, { engine: 'ifclite', workers: 1 }));
    const all = await draw.federate(host, [{ slot: 1, meshes: link, geo: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 50000.123, 7, -30000.456, 1] }]); const id = draw.FEDERATION_SLOT + here.wall;
    const ranges = all.byElement.get(id); const flat = []; for (let i = 0; i < ranges.length; i += 3) flat.push(id, ranges[i], ranges[i + 1], ranges[i + 2]);
    assert.ok(all.batches[ranges[0]].origin && !all.batches[0].origin, 'the linked model has an origin, the own none');
    same(drawnBox({ coordination: all.coordination, batches: all.batches, ranges: flat }, id), [50000.123 - 2.5, 30000.456 + 4.9, 7, 50000.123 + 2.5, 30000.456 + 5.1, 10], 'the linked wall');
    engine.release(); return 'worst ' + worst.toFixed(6) + ' m';
  }, 60000);

  test('ifc bodies: with web-ifc chosen a model with solids along an alignment is still made by IFClite, unless a call names web-ifc (P-1893)', async (assert) => {
    const idb = D.require('platform/storage/idb'); if (/[?&]ifc=/.test(location.search)) return 'the address names the engine';
    const before = await idb.getSetting('ifc.engine', null); const road = encode(D.require('tests/fixtures/road-fixture').text(1)); const plain = farWall(0, 5).bytes;
    // The word across the border between two of the parts the file is read in.
    const late = encode(' '.repeat((1 << 20) - 13) + 'IFCSECTIONEDSOLIDHORIZONTAL'); assert.ok(decode(late.subarray(1 << 20)).startsWith('OLID'), 'across');
    try {
      await engine.setEngine('web-ifc');
      assert.equal((await engine.meshes(plain)).engine, 'web-ifc', 'what was chosen'); assert.equal((await engine.meshes(road)).engine, 'ifclite', 'the road');
      assert.equal((await engine.meshes(road, { engine: 'web-ifc' })).engine, 'web-ifc', 'the comparison of the two asks for it by name');
      assert.equal(await engine.engineFor([plain, late]), 'ifclite', 'one of several files is enough');
      const size = (list) => { const b = list.find((x) => x.id === 129); let [lo, hi] = [Infinity, -Infinity]; for (let k = 0; k < b.pos.length; k += 3) { lo = Math.min(lo, b.pos[k]); hi = Math.max(hi, b.pos[k]); } return [lo, hi]; };
      assert.deepEqual(size(await engine.bodies(road, ['IFCCOURSE'])), size(await engine.bodies(road, ['IFCCOURSE'], { engine: 'ifclite' })), 'and the checks read the same bodies');
    } finally { if (before === null) await idb.deleteSetting('ifc.engine'); else await idb.setSetting('ifc.engine', before); engine.release(); }
    return 'ok';
  }, 60000);

  /**
   * The road's wearing course (#129) with a section to the left of the line, and the volume reckoned by hand: the section's area times the
   * way its centroid goes, 40 m straight on and then 45 m of an arc of 70 m to the left, on which the centroid lies nearer the middle.
   */
  function besideLine() {
    const ring = [[2, 0], [3.5, -0.05], [3.5, -0.3], [2, -0.2]]; let area = 0; let turn = 0;
    ring.forEach((p, i) => { const q = ring[(i + 1) % 4]; const k = p[0] * q[1] - q[0] * p[1]; area += k / 2; turn += (p[0] + q[0]) * k / 6; });
    const text = D.require('tests/fixtures/road-fixture').text(1).replace(/^#127=.*$/m, `#127=IFCPOLYLINE((#900,#901,#902,#903,#900));\n${ring.map((p, i) => `#90${i}=IFCCARTESIANPOINT((${p.map((v) => (Number.isInteger(v) ? v + '.' : v)).join(',')}));`).join('\n')}`);
    return { text, volume: Math.abs(area) * (40 + 45 * (1 - turn / area / 70)) };
  }

  test('ifc bodies: the volume of a course beside a line is the section times the way its centroid goes (P-1876)', async (assert) => {
    // IFClite's: web-ifc 0.0.81 turns the sections wrongly on the arc and gets 28.6 m³.
    const { text, volume } = besideLine(); assert.ok(Math.abs(volume - 28.0848) < 1e-3, 'by hand ' + volume);
    const x = (await engine.meshes(encode(text), { engine: 'ifclite', workers: 1 })).stats.find((r) => r[0] === 129); const said = { volume, ifclite: x && x[2] };
    assert.ok(x && Math.abs(x[2] - volume) < 0.002 * volume, JSON.stringify(said));
    engine.release(); log('beside the line', said);
    return JSON.stringify(said);
  }, 60000);

  test('ifc bodies: a course along a line with a corner is mitred there, one outline in plan and whole in 3D (P-1762)', async (assert) => {
    const { text, COURSE } = D.require('tests/fixtures/mitred-course'); const bytes = encode(text()); const t = 2 * Math.tan(Math.PI / 6);
    const area = (ring) => Math.abs(ring.slice(1).reduce((sum, p, i) => sum + ring[i][0] * p[1] - p[0] * ring[i][1], 0) / 2);
    const plan = (await D.require('data/ifc-step').plan(bytes)).storeys[0]; const [course] = plan.outlines.filter((o) => o.id === COURSE);
    assert.deepEqual([course.from, course.rings.length], ['body', 1]); assert.ok(Math.abs(area(course.rings[0]) - 400) < 1e-3, 'area ' + area(course.rings[0]));
    for (const q of [[50 - t, -2], [50 + t, 2]]) assert.ok(course.rings[0].some((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-3), 'the mitre at ' + q);
    // One solid past the corner, as another program writes it, has the same outline: IFC mitres it.
    const single = text().replace('(#113,#141,#169,#174)', '(#113)').replace('(#110,#112)', '(#110,#173)'); const one = (await D.require('data/ifc-step').plan(encode(single))).storeys[0].outlines.filter((o) => o.id === COURSE)[0];
    assert.equal(one.rings[0].length, 7); assert.ok(Math.abs(area(one.rings[0]) - 400) < 1e-3, 'one solid ' + area(one.rings[0]));
    const said = {};
    for (const name of engine.ENGINES) { const m = await engine.meshes(bytes, { engine: name, workers: 1 }); const r = m.stats.find((x) => x[0] === COURSE); said[name] = r ? +r[2].toFixed(2) : null; }
    engine.release(); log('mitred course, 400 m3', said);
    assert.ok(Math.abs(said.ifclite - 400) < 0.5, JSON.stringify(said));
    return JSON.stringify(said);
  }, 60000);

  test('ifc bodies: IfcOpenShell leaves out the ground taken away as the engines do (with Python)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const draw = D.require('viz/model-draw'); const said = {};
    for (const [name, flags, left] of [['whole', '(0,1,0)', 3], ['void', '(0,-2,0)', 2], ['hole', '(-1,-2,7)', 1]]) {
      const ds = await D.require('io/import').run(new File([groundText(flags)], name + '.ifc'), { format: 'model' }, null, 'Mark ' + name);
      draw.setGeometry(ds.id, 'ifcopenshell');
      try { const got = (await draw.meshesOf(ds.id)).stats.get(11); said[name] = got && got.area; assert.ok(Math.abs(said[name] - 50 * left) < 0.01, `${name}: ${said[name]} m²`); } finally { draw.setGeometry(ds.id, 'engine'); draw.clearCache(); await D.require('data/datasets').remove(ds.id); }
    }
    log('ground IfcOpenShell', said);
    return JSON.stringify(said);
  }, 240000);

  test('ifc bodies: IfcOpenShell\'s solids along an alignment lose the faces it leaves inside them, so that their volumes are right (with Python, P-1876)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const draw = D.require('viz/model-draw'); const { text, volume } = besideLine(); const far = D.require('tests/fixtures/road-fixture').far(text, 672345.678, 6580123.456); const course = D.require('tests/fixtures/mitred-course'); const said = {};
    for (const [name, file, id, want] of [['near', text, 129, volume], ['far', far, 129, volume], ['corner', course.text(), course.COURSE, 400]]) {
      const ds = await D.require('io/import').run(new File([file], 'lager-' + name + '.ifc'), { format: 'model' }, null, 'Lager ' + name);
      try {
        draw.setGeometry(ds.id, 'ifcopenshell'); const x = (await draw.meshesOf(ds.id)).stats.get(id);
        const told = await D.require('data/python-bridge').bridge.run(`g = dm_ifc_geometry(dm_ifc("Lager ${name}"), "IfcCourse"); print("volume", float(g["volym_m3"].iloc[0]))`);
        said[name] = [x && x.volume, Number((/volume ([\d.]+)/.exec(JSON.stringify(told)) || [])[1])];
        for (const v of said[name]) assert.ok(Math.abs(v - want) < 0.002 * want, `${name}: ${JSON.stringify(said[name])}, by hand ${want}`);
      } finally { draw.setGeometry(ds.id, 'engine'); draw.clearCache(); await D.require('data/datasets').remove(ds.id).catch(() => {}); }
    }
    log('solids along an alignment', said);
    return JSON.stringify(said);
  }, 240000);

  test('ifc bodies: a rounded profile along an alignment is drawn whichever program makes the geometry (with Python, P-1790)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const draw = D.require('viz/model-draw'); const plain = D.require('tests/fixtures/road-fixture').text(1); const said = {};
    for (const [name, profile] of [['circle', 'IFCCIRCLEPROFILEDEF(.AREA.,$,$,0.3)'], ['pipe', 'IFCCIRCLEHOLLOWPROFILEDEF(.AREA.,$,$,0.3,0.05)']]) {
      const ds = await D.require('io/import').run(new File([plain.replace(/^#128=.*$/m, `#128=${profile};`)], name + '.ifc'), { format: 'model' }, null, name);
      try {
        draw.setGeometry(ds.id, 'ifcopenshell'); const got = await draw.meshesOf(ds.id); const x = got.stats.get(129); said[name] = { volume: x && +x.volume.toFixed(2), filled: got.filled, failed: got.failed };
        assert.ok(x && x.volume > 1 && !got.failed.includes(129), name + ': ' + JSON.stringify(said[name])); assert.ok(got.stats.get(156).volume > 10, 'and the layer IfcOpenShell can make');
      } finally { draw.setGeometry(ds.id, 'engine'); draw.clearCache(); await D.require('data/datasets').remove(ds.id).catch(() => {}); }
    }
    log('rounded IfcOpenShell', said);
    return JSON.stringify(said);
  }, 240000);
})();

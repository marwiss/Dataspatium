// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of road equipment (Väg 16): the outlines of the boards, the steps of a sign and a lamp and how they are turned to the traffic,
 * Vägmärke, the list of what stands along a road, and with the core a sign that faces the traffic and follows its line; the posts of a
 * guardrail, the arm of a lamp, what they are made of and the code written at the board (P-2189).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => D.ensure(['ai', 'bearbeta', 'step'], () => null);
  const LINE = { name: 'Väg 1', description: null, start: [0, 0], direction: 0, horizontal: [{ type: 'line', length: 100, start_radius: null, end_radius: null }], start_height: 10, vertical: [{ type: 'gradient', length: null, start_gradient: 0, end_gradient: null }], cant: null, rail_head_distance: null, start_station: 1000 };

  test('road equipment: the boards\' outlines are as wide as asked for, turn the same way round, and lamps stand evenly (P-1950)', async (assert) => {
    await ready(); const E = D.require('data/road-equipment');
    for (const [shape, make] of Object.entries(E.OUTLINES)) {
      const h = E.heightOf(shape, 0.8, 0.5); const pts = /** @type {number[][]} */ (/** @type {any} */ (make)(0.8, h)); const span = (/** @type {number} */ k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k]));
      assert.ok(Math.abs(span(0) - 0.8) < 1e-9 && Math.abs(span(1) - h) < 1e-6, `${shape}: ${span(0)} ${span(1)}`);
      assert.ok(pts.reduce((sum, p, i) => { const q = pts[(i + 1) % pts.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) > 0, shape + ' runs counter-clockwise');
    }
    assert.deepEqual([E.along('auto', -3), E.along('auto', 3), E.along('along', 3), E.along('against', -3)], [true, false, true, false]);
    assert.deepEqual([E.spread(10, 70, 30), E.spread(70, 15, 30), E.spread(0, 5, 30), E.spread(0, 100, 0), E.spread(0, 1000, 10)], [[10, 40, 70], [70, 40], [0], null, null]);
    return 'ok';
  }, 60000);

  test('road equipment: Vägmärke places a sign where one clicks, turned by its side, classified by its code, and a row of lamps (P-1950)', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const w = D.require('ai/write-tools'); const cs = w.create('roadsign'); assert.ok(!w.call(cs, 'create_alignment', LINE).error);
    const s = /** @type {any} */ ({ tool: 'roadsign', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const none = () => document.createElement('span'); let ground = /** @type {any} */ (null);
    const options = /** @type {any} */ ({ schema: () => 'IFC4X3_ADD2', ops: () => cs.ops, ground: () => ground });
    const add = (/** @type {string} */ name, /** @type {any} */ args) => { const out = w.call(cs, name, args); if (out.error) s.error = out.error; return !out.error; };
    const addAll = (/** @type {any[]} */ list) => { const refs = /** @type {any[]} */ ([]); let last = /** @type {any[]} */ ([]); return list.every((x) => { const ok = add(x.tool, typeof x.args === 'function' ? x.args(refs, last) : x.args); refs.push(cs.ops[cs.ops.length - 1].ref); last = cs.ops[cs.ops.length - 1].refs || []; return ok; }); };
    const kit = { s, options, add, addAll, storeyArg: () => 'Plan 1', render() {}, toModel: (/** @type {number[]} */ p) => p, fromModel: (/** @type {number[]} */ p) => p, num: none, optionalNumber: none, textField: none };
    const { roadsign: tool, state } = D.require('ui/bearbeta/line-tools').create(kit); const o = state.roadsign; const since = (/** @type {number} */ n) => cs.ops.slice(n); let n = cs.ops.length;
    o.code = 'C31'; o.title = 'Hastighetsbegränsning'; tool.place([40, -4]); assert.equal(s.error, '');
    assert.deepEqual(since(n).map((/** @type {any} */ x) => x.tool), ['create_element', 'create_element', 'create_element', 'set_properties', 'set_classification', 'create_assembly', 'place_along', 'assign', 'set_material_style', 'assign', 'set_material_style', 'assign', 'set_material_style']);
    const stuff = since(n).filter((/** @type {any} */ x) => x.tool === 'assign'); assert.deepEqual(stuff.map((/** @type {any} */ x) => [x.ids, x.material]), [[[cs.ops[n].ref], t('model.edit.road.material.steel')], [[cs.ops[n + 1].ref], t('model.edit.road.material.concrete')], [[cs.ops[n + 2].ref], t('model.edit.road.material.aluminium')]]);
    Object.assign(o, { material: '', base: '', board: '' });
    const [post, footing, board, , code, whole, place] = since(n); assert.deepEqual([post.ifc_class, footing.ifc_class, board.ifc_class, board.predefined_type], ['IfcMember', 'IfcFooting', 'IfcSign', 'PICTORAL']);
    assert.deepEqual([code.ids, code.code, code.system, whole.ids, whole.name], [[board.ref], 'C31', t('model.edit.roadsign.system.value'), [post.ref, footing.ref, board.ref], `${t('model.edit.roadsign.what.sign')} C31`]);
    assert.deepEqual([place.ids, place.distance, place.offset_lateral, place.rotation || 0], [[whole.ref], 40, -4, 0]); assert.ok(board.shape.path.every((/** @type {number[]} */ p) => p[0] < 40), 'on the side the traffic comes from');
    for (const op of since(n)) { const said = w.describe(op); assert.ok(said && !/ai\.change|undefined|\{/.test(said), said); }
    // The other side, at a measure of its own, is turned round, and one for traffic along the line is not.
    n = cs.ops.length; o.left = '5'; tool.place([60, 2]); assert.deepEqual([since(n).pop().offset_lateral, since(n).pop().rotation], [5, 180]); n = cs.ops.length; o.facing = 'along'; tool.place([60, 2]); assert.equal(since(n).pop().rotation || 0, 0); o.left = '';
    // Every shape, no foundation, no code.
    Object.assign(o, { facing: 'auto', footing: 0, code: '' }); for (const shape of D.require('data/road-equipment').SHAPES) { n = cs.ops.length; o.shape = shape; tool.place([20, -3]); assert.equal(s.error, '', shape); assert.deepEqual(since(n).map((/** @type {any} */ x) => x.tool), ['create_element', 'create_element', 'set_properties', 'create_assembly', 'place_along']); }
    n = cs.ops.length; o.width = 0; tool.place([20, -3]); assert.equal(s.error, t('model.edit.roadsign.wrong.size')); o.width = 0.6; o.code = 'C31'; o.system = ''; tool.place([20, -3]); assert.equal(s.error, t('model.edit.roadsign.wrong.system')); assert.equal(cs.ops.length, n);
    // On the terrain, two metres under the line there, and none beside it.
    o.code = ''; o.stand = 'ground'; ground = { key: 'g', read: async () => [{ points: [0, -10, 8, 100, -10, 8, 100, 10, 8, 0, 10, 8], triangles: [0, 1, 2, 0, 2, 3] }] };
    tool.place([20, -3]); assert.equal(s.error, t('model.edit.spaceline.reading')); await new Promise((r) => { setTimeout(r, 30); }); s.error = ''; tool.place([20, -3]); assert.equal(s.error, ''); assert.ok(Math.abs(cs.ops[cs.ops.length - 1].offset_vertical + 2) < 1e-6, String(cs.ops[cs.ops.length - 1].offset_vertical));
    n = cs.ops.length; tool.place([20, -30]); assert.equal(s.error, t('model.edit.roadsign.outside')); assert.equal(cs.ops.length, n); o.stand = 'line'; n = cs.ops.length;
    assert.equal(tool.named(), '', 'a sign is what the tool is called by'); Object.assign(o, { system: 'X', what: 'light', spacing: '30' }); assert.equal(tool.named(), t('model.edit.roadsign.what.light'), 'a lamp is not'); s.error = ''; tool.place([10, -5]); assert.equal(cs.ops.length, n, 'the first click only begins the row'); s.hover = [75, -5]; assert.ok(tool.sketch().length >= 1 + 3, 'three lamps are shown'); tool.place([75, -5]); assert.equal(s.error, '');
    const lamps = since(n).filter((/** @type {any} */ x) => x.tool === 'place_along'); assert.deepEqual(lamps.map((/** @type {any} */ x) => [x.distance, x.offset_lateral]), [[10, -5], [40, -5], [70, -5]]); assert.equal(since(n).filter((/** @type {any} */ x) => x.ifc_class === 'IfcLightFixture').length, 3);
    o.spacing = '1'; tool.place([0, 5]); tool.place([90, 5]); assert.equal(s.error, t('model.edit.roadsign.wrong.spacing', { n: 30 })); tool.leave(); s.error = '';
    // The arm carries the lamp out over the road, and the two are of the same material as the post.
    n = cs.ops.length; Object.assign(o, { spacing: '', arm: 2, material: 'Eget stål' }); tool.place([50, -5]); assert.equal(s.error, ''); const made = since(n); const arm = made.find((/** @type {any} */ x) => x.predefined_type === 'MEMBER'); const lamp = made.find((/** @type {any} */ x) => x.ifc_class === 'IfcLightFixture');
    assert.ok(Math.abs(arm.shape.path[1][1] - arm.shape.path[0][1] - 2) < 1e-9 && lamp.at[1] > arm.shape.path[1][1], JSON.stringify([arm.shape.path, lamp.at]));
    assert.deepEqual(made.filter((/** @type {any} */ x) => x.tool === 'assign').map((/** @type {any} */ x) => [x.ids.length, x.material]), [[2, 'Eget stål']]); assert.ok(!made.some((/** @type {any} */ x) => x.tool === 'set_material_style'), 'a material of the person\'s own has the look the program gives it');
    const { SWEPT } = D.require('ui/bearbeta/line-tools'); assert.deepEqual([SWEPT.guardrail.cls, SWEPT.guardrail.type], ['IfcRailing', 'GUARDRAIL']); return 'ok';
  }, 60000);

  test('road equipment: a guardrail stands on posts that are copies of one, in wholes along the line, on both sides (P-2189)', async (assert) => {
    await ready(); const E = D.require('data/road-equipment'); const { t } = D.require('ui/i18n');
    assert.deepEqual([E.wholesOf(10, 50, 4), E.wholesOf(0, 3, 4), E.wholesOf(0, 100, 0), E.wholesOf(0, 9000, 4)], [[{ from: 10, to: 50, count: 11, rows: [{ first: 10, count: 11, spacing: 4 }] }], [{ from: 0, to: 3, count: 1, rows: [{ first: 0, count: 1, spacing: 0 }] }], null, null]);
    // As many posts as one more than a whole takes: two alike, and the rail is whole.
    const two = E.wholesOf(0, 398, 2); assert.deepEqual(two.map((/** @type {any} */ x) => [x.from, x.to, x.rows[0].first, x.count, x.rows.length]), [[0, 200, 0, 100, 1], [200, 398, 200, 100, 1]]);
    const w = D.require('ai/write-tools'); const cs = w.create('racke'); assert.ok(!w.call(cs, 'create_alignment', LINE).error); const s = /** @type {any} */ ({ tool: 'sweep', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const none = () => document.createElement('span');
    const add = (/** @type {string} */ name, /** @type {any} */ args) => { const out = w.call(cs, name, args); if (out.error) s.error = out.error; return !out.error; };
    const addAll = (/** @type {any[]} */ list) => { const refs = /** @type {any[]} */ ([]); let last = /** @type {any[]} */ ([]); return list.every((x) => { const ok = add(x.tool, typeof x.args === 'function' ? x.args(refs, last) : x.args); const op = cs.ops[cs.ops.length - 1]; refs.push(op.ref); last = op.refs || []; return ok; }); };
    const kit = { s, options: { schema: () => 'IFC4X3_ADD2', ops: () => cs.ops }, add, addAll, storeyArg: () => 'Plan 1', render() {}, toModel: (/** @type {number[]} */ p) => p, fromModel: (/** @type {number[]} */ p) => p, num: none, optionalNumber: none, textField: none };
    const { sweep: tool, state } = D.require('ui/bearbeta/line-tools').create(kit); const o = state.sweep; const k = D.require('ui/bearbeta/line-tools').SWEPT.guardrail; Object.assign(o, { kind: 'guardrail', width: k.width, height: k.height, top: k.top, left: k.left, both: true, spacing: '4' });
    tool.place([10, 0]); tool.place([30, 0]); assert.equal(s.error, ''); const ops = cs.ops.slice(1);
    assert.deepEqual(ops.map((/** @type {any} */ x) => x.tool), ['create_element', 'create_element', 'create_element', 'assign', 'set_material_style', 'define_type_from_element', 'array_elements', 'array_elements', 'create_assembly', 'create_assembly', 'place_along', 'place_along', 'assign']);
    const [left, right, post] = ops; const [rowA, rowB] = [ops[6], ops[7]]; const [one, other] = [ops[8], ops[9]]; const [atA, atB] = [ops[10], ops[11]];
    assert.deepEqual([left.shape.alignment.offset_lateral, right.shape.alignment.offset_lateral, left.shape.alignment.from, left.shape.alignment.to], [3.75, -3.75, 10, 30]); assert.deepEqual([post.predefined_type, post.shape.depth], ['POST', 1.75]); const shaped = () => cs.ops.filter((/** @type {any} */ x) => x.predefined_type === 'POST').map((/** @type {any} */ x) => !!x.shape);
    assert.deepEqual([rowA.count, rowB.count, one.ids, other.ids], [6, 7, [left.ref, post.ref, ...rowA.refs], [right.ref, ...rowB.refs]], 'the first post is one of the left side');
    assert.deepEqual([atA.ids, atA.distance, atA.spacing, atA.offset_vertical], [[post.ref, ...rowA.refs], 10, 4, -1]); assert.ok(atA.offset_lateral > 3.79 && atB.offset_lateral < -3.79, 'behind the rail on either side');
    for (const op of ops) { const said = w.describe(op); assert.ok(said && !/ai\.change|undefined|\{/.test(said), said); }
    // The row is not drawn where it was copied, before the core has placed it.
    const drawn = D.require('data/draft-moves').settled(cs.ops); assert.ok(!drawn.some((/** @type {any} */ x) => x.tool === 'create_element' && x.ifc_class === 'IfcMember'), 'no post out of its place');
    // Once more, with the type the first one makes, and with one the model has; another material is another type (P-2225).
    assert.ok(/50 × 100 × 1750 mm/.test(ops[5].name) && ops[5].name.endsWith(o.material), ops[5].name); let at = cs.ops.length; const again = () => { at = cs.ops.length; tool.place([10, 0]); tool.place([30, 0]); assert.equal(s.error, ''); const got = cs.ops.slice(at); return [got.find((/** @type {any} */ x) => x.predefined_type === 'POST').type, got.filter((/** @type {any} */ x) => x.tool === 'define_type_from_element').length]; };
    const steel = o.material; assert.deepEqual(again(), [ops[5].ref, 0]); o.material = 'Trä'; assert.deepEqual(again(), [null, 1]); o.material = 'Ek'; /** @type {any} */ (kit.options).types = () => [{ ref: '0Stolpe000000000000001', kind: 'member', name: ops[5].name.replace(steel, 'ek') }, { ref: 'x', kind: 'beam', name: ops[5].name }]; assert.deepEqual(again(), ['0Stolpe000000000000001', 0]); assert.deepEqual(shaped(), [true, false, true, false], 'the first post of a type there is has the type\'s shape (P-2262)');
    o.material = steel; const n = cs.ops.length; o.spacing = '0'; tool.place([10, 0]); tool.place([30, 0]); assert.equal(s.error, t('model.edit.sweep.posts.wrong', { n: D.require('ui/i18n').formatNumber(1000) })); assert.equal(cs.ops.length, n); tool.leave(); s.error = '';
    o.spacing = ''; tool.place([10, 0]); tool.place([30, 0]); assert.deepEqual(cs.ops.slice(n).map((/** @type {any} */ x) => x.tool), ['create_element', 'create_element', 'assign'], 'without posts it is as before'); return 'ok';
  }, 60000);

  test('road equipment: posts stand as far apart in a bend as on a straight, measured where they stand (P-2227)', async (assert) => {
    await ready(); const E = D.require('data/road-equipment'); const R = 60; const near = (/** @type {number} */ a, /** @type {number} */ b, tol = 0.012) => Math.abs(a - b) < tol;
    // Straight for 50 m, a clothoid of 30 m and a circle to the left: a post 4 m to the right has its circle 64 m wide.
    const heading = (/** @type {number} */ d) => (d < 50 ? 0 : d < 80 ? (d - 50) ** 2 / (60 * R) : 30 / (2 * R) + (d - 80) / R); const gone = (/** @type {number} */ d, /** @type {number} */ left) => d - left * heading(d);
    for (const left of [4, -4]) {
      const list = E.evenly(0, 140, 4, left, heading); assert.equal(list.length, Math.floor(gone(140, left) / 4) + 1); assert.ok(list.every((/** @type {number} */ d, /** @type {number} */ i) => near(gone(d, left), 4 * i)), String(left));
      const rows = E.rowsOf(list); assert.ok(rows.length > 2 && rows.length <= 12 && near(rows[rows.length - 1].spacing, 4 * R / (R - left), 0.005), JSON.stringify(rows)); let i = 0; for (const r of rows) for (let k = 0; k < r.count; k++) assert.ok(near(r.first + k * r.spacing, list[i++], 0.021));
    }
    assert.equal(E.rowsOf(E.evenly(80, 140, 4, -4, heading)).length, 1, 'in a circle one step is enough'); assert.deepEqual(E.evenly(0, 12, 4, 4, () => 1), [0, 4, 8, 12]);
    const steps = E.guardrail({ type: null, sides: [{ side: -4, wholes: E.wholesOf(0, 140, 4, E.standsAt(-4, 0.04, 0.1), heading) }], spacing: 4, across: 0.1, long: 0.05, half: 0.04, top: 0.75, deep: 1, line: 'l', storey: 's', at: [0, 0], names: { post: 'p', type: 't', whole: 'w' }, material: () => [], rail: () => ({}) });
    const refs = /** @type {any[]} */ ([]); let last = /** @type {any[]} */ ([]); const ids = /** @type {any[]} */ ([]); let whole = /** @type {any[]} */ ([]);
    for (const x of steps) { const a = typeof x.args === 'function' ? x.args(refs, last) : x.args; last = x.tool === 'array_elements' ? Array.from({ length: a.count - 1 }, (_v, k) => 'c' + k) : []; refs.push('r' + refs.length); if (x.tool === 'create_assembly') whole = a.ids.slice(1); if (x.tool === 'place_along') ids.push(...a.ids); }
    assert.deepEqual(ids, whole, 'every post is placed once, in its order'); return 'ok';
  }, 60000);

  test('road equipment: a plan sheet writes the signs\' codes where they stand, and one read back from the file does so by itself (P-2226)', async (assert) => {
    await D.ensure(['model', 'model-new', 'ai', 'bearbeta', 'import', 'road'], () => null); const datasets = D.require('data/datasets'); const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const { text } = D.require('tests/fixtures/road-furniture-fixture');
    const ds = await D.require('io/import').run(new File([text()], 'vagen.ifc'), { format: 'model' }, null, 'Väg med märken');
    try {
      const plan = { kind: 'plan', storey: 'Plan 1' }; const sheet = async (/** @type {any} */ more = {}) => (await sheets.sheetsOf(await datasets.get(ds.id), { drawings: [Object.assign({}, plan, more)] })).sheets[0]; const one = await sheet(); const said = (/** @type {any} */ x) => (x.facts.tags || []).map((/** @type {any} */ y) => y.lines.join()).sort();
      assert.deepEqual(said(one), ['A1', 'B1', 'C31'], JSON.stringify(one.facts.tags)); const svg = D.require('viz/plan-sheet').build(one).pages[0]; for (const code of ['A1', 'B1', 'C31']) assert.ok(svg.includes(`>${code}<`), code);
      const c31 = one.facts.tags.find((/** @type {any} */ x) => x.lines[0] === 'C31'); assert.ok(c31.to && Math.abs(c31.to[0] - 16) < 0.3 && Math.abs(c31.to[1] + 8.2) < 0.3, 'its leader goes to where it stands: ' + JSON.stringify(c31));
      assert.deepEqual(one.ifc.labels.filter((/** @type {any} */ x) => /^(A1|B1|C31)$/.test(x.text)).map((/** @type {any} */ x) => String(x.element).length), [22, 22, 22], 'on its sign in IFC');
      assert.deepEqual([said(await sheet({ kind: 'ceiling' })), said(await sheet({ tags: [{ cls: 'IFCSIGN', paths: ['Name'] }] })).some((/** @type {string} */ x) => x === 'A1')], [[], false], 'not on a ceiling, and the labels of one\'s own go before');
    } finally { await datasets.remove(ds.id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
    return 'ok';
  }, 120000);

  test('road equipment: a sign\'s code is read from its class, else from its reference, and where it stands (P-2189)', async (assert) => {
    await ready(); const { text } = D.require('tests/fixtures/pavement-fixture'); const step = D.require('data/ifc-step');
    const more = ["#9001=IFCCARTESIANPOINT((12.,-4.,2.5));", '#9002=IFCAXIS2PLACEMENT3D(#9001,$,$);', '#9003=IFCLOCALPLACEMENT($,#9002);', "#9004=IFCSIGN('0000000000000000009004',$,'A',$,$,#9003,$,$,.PICTORAL.);", "#9005=IFCSIGN('0000000000000000009005',$,'B',$,$,#9003,$,$,.PICTORAL.);", "#9006=IFCSIGN('0000000000000000009006',$,'C',$,$,#9003,$,$,.PICTORAL.);",
      "#9007=IFCCLASSIFICATION($,$,$,'Prov',$,$,$);", "#9008=IFCCLASSIFICATIONREFERENCE($,'A1','Ett',#9007,$,$);", "#9009=IFCRELASSOCIATESCLASSIFICATION('0000000000000000009009',$,$,$,(#9004),#9008);",
      "#9010=IFCPROPERTYSINGLEVALUE('Reference',$,IFCIDENTIFIER('B2'),$);", "#9011=IFCPROPERTYSET('0000000000000000009011',$,'Pset_SignCommon',$,(#9010));", "#9012=IFCRELDEFINESBYPROPERTIES('0000000000000000009012',$,$,$,(#9004,#9005),#9011);"].join('\n');
    const at = text.lastIndexOf('ENDSEC;'); const got = await step.plan(new TextEncoder().encode(text.slice(0, at) + more + '\n' + text.slice(at)));
    assert.deepEqual((got.plot || []).filter((/** @type {any} */ x) => x.kind === 'sign').map((/** @type {any} */ x) => [x.id, x.name, x.world[0]]), [[9004, 'A1', [12, -4, 2.5]], [9005, 'B2', [12, -4, 2.5]]]); return 'ok';
  }, 60000);

  test('road equipment: the list has the distances the file gives, not the middles of the shapes, and says so', async (assert) => {
    await D.ensure(['draw', 'import', 'road', 'model']); const datasets = D.require('data/datasets'); const schedule = D.require('analysis/schedule'); const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 1e-6;
    const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/road-furniture-fixture').text()], 'vag.ifc'), { format: 'model' }, null, 'Väg med utrustning');
    try {
      const list = await schedule.run(ds.id, schedule.template('roadequipment')); const col = list.columns.findIndex((/** @type {any} */ c) => c.name === 'avstand'); const got = list.rows.map((/** @type {any[]} */ r) => Number(r[col])).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b);
      for (const v of [10, 12, 15, 20, 45, 75]) assert.ok(got.some((/** @type {number} */ x) => near(x, v)), v + ' m: ' + got);
      const reading = D.require('data/road-reading'); const src = await reading.sourceOf(ds.id); const at = await reading.placesOf(src, await D.require('viz/model-draw').meshesOf(ds.id), [286, 1015]); const [sign, rail] = [at.get(286), at.get(1015)];
      assert.ok(sign.set && sign.place.distance === 10 && sign.place.feet[0].distance !== 10, JSON.stringify(sign.place)); assert.ok(rail.set && rail.at === 'stretch' && near(rail.from, 25) && near(rail.to, 80), JSON.stringify([rail.at, rail.from, rail.to]));
      const card = document.createElement('div'); card.append(...D.require('ui/kinds/road-place-card').drawn(sign).filter(Boolean)); assert.ok(card.querySelector('[data-road-place-set]') && card.querySelector('[data-road-place-at="10"]'), card.textContent);
    } finally { await datasets.remove(ds.id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
    return 'ok';
  }, 60000);

  test('road equipment with Python: a sign on each side faces its traffic, stands in the list where Väg 1 has it, and follows the line (P-1950)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['engines', 'ai', 'model-new', 'draw', 'bearbeta', 'import', 'road'], () => null); await D.require('data/python-bridge').bridge.start(); const { text } = D.require('tests/fixtures/pavement-fixture'); const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const w = D.require('ai/write-tools'); const E = D.require('data/road-equipment');
    const ds = await D.require('io/import').run(new File([text], 'vag.ifc'), { format: 'model' }, null, 'Väg med märken'); const reading = D.require('data/road-reading'); const draw = D.require('viz/model-draw');
    // Saved at once, as a command does it: what is read of the file is kept by when the model was saved.
    const apply = async (/** @type {any} */ cs) => { const out = await recipes.apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id }); await datasets.saveNow(ds.id); return out; };
    const rows = async (/** @type {string} */ sql) => { const { engine } = await datasets.ensureOpen(ds.id); const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
    try {
      const cs = w.create('marken'); assert.ok(!w.call(cs, 'create_spatial', { ifc_class: 'IfcRoad', parent: null, name: 'Vägen', long_name: null, description: null, predefined_type: null, object_type: null, usage_type: null, at: null, elevation: null, rotation: null }).error); const home = cs.ops[0].ref;
      for (const [code, distance, left] of /** @type {[string, number, number][]} */ ([['A1', 40, -5], ['B2', 60, 5]])) {
        const refs = /** @type {any[]} */ ([]);
        for (const step of E.stepsOf({ what: 'sign', name: 'Märke ' + code, names: { post: 'Stolpe', footing: 'Fundament' }, object: 'Vägmärke', code, title: '', system: 'Provsystem', shape: 'triangle', width: 0.9, height: 0, low: 2, post: 0, postWidth: 0.06, footing: 0.4, deep: 0.7, storey: home, at: [0, 0], line: 30, distance, left, up: 0, facing: 'auto' })) {
          const out = w.call(cs, step.tool, typeof step.args === 'function' ? step.args(refs) : step.args); assert.ok(!out.error, `${step.tool}: ${out.error}`); refs.push(cs.ops[cs.ops.length - 1].ref);
        }
      }
      await apply(cs);
      const where = async () => {
        const ids = (await rows("select id, namn from data where typ in ('IfcSign', 'IfcMember') order by id")).map((/** @type {any[]} */ r) => [Number(r[0]), String(r[1])]); const src = await reading.sourceOf(ds.id); const at = await reading.placesOf(src, await draw.meshesOf(ds.id), ids.map((/** @type {any[]} */ x) => x[0])); const [line] = await reading.linesOf(src);
        return { line, all: ids.map((/** @type {any[]} */ x) => Object.assign({ id: x[0], name: x[1] }, at.get(x[0]))) };
      };
      const one = await where(); const signs = one.all.filter((/** @type {any} */ x) => x.name.startsWith('Märke')); const posts = one.all.filter((/** @type {any} */ x) => x.name === 'Stolpe'); assert.deepEqual([signs.length, posts.length], [2, 2]);
      assert.deepEqual(signs.map((/** @type {any} */ x) => [x.by, x.place.side]), [['relation', 'right'], ['relation', 'left']], 'a part of what stands along the line stands along it');
      const ahead = signs.map((/** @type {any} */ x, /** @type {number} */ i) => x.place.feet[0].distance - posts[i].place.feet[0].distance); assert.ok(ahead[0] < -0.02 && ahead[0] > -0.1 && ahead[1] > 0.02 && ahead[1] < 0.1, 'each board lies towards its own traffic: ' + ahead);
      const schedule = await D.ensure(['model'], () => D.require('analysis/schedule')); const list = await schedule.run(ds.id, schedule.template('roadequipment')); const col = (/** @type {string} */ name) => list.columns.findIndex((/** @type {any} */ c) => c.name === name);
      assert.deepEqual(list.rows.map((/** @type {any[]} */ r) => [r[col('kod')], r[col('avstand')]]), [['A1', 40], ['B2', 60]], 'where the post was set, not where the board\'s middle is');
      for (const [i, r] of list.rows.entries()) assert.ok(Math.abs(r[col('avstand')] - signs[i].place.distance) < 0.011 && Math.abs(r[col('sidomatt')] - signs[i].place.offset) < 0.011 && r[col('linje')] === one.line.name, JSON.stringify(r));
      // A guardrail of its own there: every post shows the one shape of its type, and the label of each sign is written in 3D.
      const last = /** @type {any} */ ({ refs: [], all: [] }); const out = (/** @type {any} */ x) => { assert.ok(!x.error, String(x.error)); };
      const railed = (/** @type {any} */ rail, /** @type {any} */ type) => { last.refs = []; last.all = []; for (const step of E.guardrail({ type, sides: [4, -4].map((side) => ({ side, wholes: E.wholesOf(10, 50, 4) })), spacing: 4, across: 0.1, long: 0.05, half: 0.04, top: 0.75, deep: 1, line: 30, storey: 'Vägen', at: [0, 0], names: { post: 'Räckesstolpe', type: 'Räckesstolpe, 50 × 100 × 1750 mm, Stål', whole: 'Vägräcke' }, material: (/** @type {(refs: any[]) => any[]} */ ids) => [{ tool: 'assign', args: (/** @type {any[]} */ refs) => ({ ids: ids(refs), storey: null, material: 'Stål', category: 'steel' }) }],
        rail: (/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ side) => ({ storey: 'Vägen', ifc_class: 'IfcRailing', predefined_type: 'GUARDRAIL', object_type: null, type: null, name: 'Räcke', at: null, z: null, rotation: null, stair: null, part_of: null, host: null, shape: { profile: 'polygon', x: null, y: null, radius: null, outline: [[-0.04, -0.31], [0.04, -0.31], [0.04, 0], [-0.04, 0]], depth: null, along: null, alignment: { id: 30, from, to, offset_lateral: side, offset_vertical: 0.75, follow: 'profile' } } }) })) {
        out(w.call(rail, step.tool, typeof step.args === 'function' ? step.args(last.all, last.refs) : step.args)); const op = rail.ops[rail.ops.length - 1]; last.all.push(op.ref); last.refs = op.refs || [];
      } return rail; };
      await apply(railed(w.create('racke'), null)); const file = new TextDecoder().decode(await (await reading.sourceOf(ds.id)).bytes()); const many = (/** @type {string} */ name) => (file.match(new RegExp('=\\s*' + name + '\\(', 'gi')) || []).length;
      assert.deepEqual([many('IFCMAPPEDITEM'), many('IFCMEMBERTYPE'), many('IFCREPRESENTATIONMAP'), many('IFCRAILING')], [22, 1, 1, 2], 'eleven posts on each side, of one shape');
      const src2 = await reading.sourceOf(ds.id); const posts2 = (await rows("select id from data where typ = 'IfcMember' and namn like 'Räckesstolpe%'")).map((/** @type {any[]} */ r) => Number(r[0])); const where2 = await reading.placesOf(src2, await draw.meshesOf(ds.id), posts2);
      assert.deepEqual(['left', 'right'].map((side) => posts2.map((/** @type {number} */ id) => where2.get(id).place).filter((/** @type {any} */ p) => p.side === side).map((/** @type {any} */ p) => Math.round(p.distance)).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b)), [0, 1].map(() => Array.from({ length: 11 }, (_x, i) => 10 + 4 * i)));
      const plotted = (await D.require('data/ifc-step').plan(new TextEncoder().encode(file))).plot.filter((/** @type {any} */ x) => x.kind === 'sign'); assert.deepEqual(plotted.map((/** @type {any} */ x) => x.name).sort(), ['A1', 'B2']);
      const holder = document.createElement('div'); holder.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(holder); const view = await draw.render(holder, { datasetId: ds.id }, { width: 600, height: 400, pixelRatio: 1 });
      try { view.setDimensions([], plotted.map((/** @type {any} */ x) => ({ id: x.id, at: x.world[0], text: x.name }))); assert.deepEqual(Array.from(holder.querySelectorAll('[data-model-name-of]'), (e) => e.textContent).sort(), ['A1', 'B2']);
        // A station's bubble where a sign stands: the sign's name goes beside it, over or under it.
        const spot = plotted[0].world[0]; view.setDimensions([], [{ id: plotted[0].id, at: spot, text: 'A1' }]); view.setGrids([{ pts: [spot, [spot[0] + 1, spot[1], spot[2]]], marks: [{ at: spot, text: '1/030' }] }]);
        const box = (/** @type {string} */ q) => holder.querySelector(q).getBoundingClientRect(); const [name, bubble] = [box('[data-model-name-of]:not([hidden])'), box('.dm-model-grid-tag:not([hidden])')]; assert.ok(name.width > 0 && bubble.width > 0 && (name.right <= bubble.left + 1 || name.left >= bubble.right - 1 || name.bottom <= bubble.top + 1 || name.top >= bubble.bottom - 1), JSON.stringify([name, bubble]));
      } finally { view.destroy(); holder.remove(); }
      const move = w.create('flytta'); assert.ok(!w.call(move, 'edit_alignment', { id: 30, name: null, description: null, start: [200, 300], direction: 90, horizontal: null, start_height: null, vertical: null, cant: null, rail_head_distance: null }).error); await apply(move);
      const two = await where(); const moved = two.all.filter((/** @type {any} */ x) => x.name.startsWith('Märke'));
      for (const [i, x] of moved.entries()) assert.ok(Math.abs(x.place.distance - signs[i].place.distance) < 0.01 && Math.abs(x.place.offset - signs[i].place.offset) < 0.01 && Math.abs(two.line.line.at(0).x - 200) < 0.01, 'the sign has followed its line: ' + JSON.stringify(x.place));
      // Another guardrail with the type the first one made: its first post shows the type's shape too (P-2262).
      const type = (/IFCMEMBERTYPE\('([^']+)'/i.exec(file) || [])[1]; assert.ok(type, 'the type has a GlobalId'); await apply(railed(w.create('racke-2'), type)); const after = new TextDecoder().decode(await (await reading.sourceOf(ds.id)).bytes());
      assert.deepEqual(['IFCMAPPEDITEM', 'IFCMEMBERTYPE', 'IFCREPRESENTATIONMAP'].map((name) => (after.match(new RegExp('=\\s*' + name + '\\(', 'gi')) || []).length), [44, 1, 1], 'twenty-two posts more, of the same shape');
    } finally { await datasets.remove(ds.id).catch(() => {}); draw.clearCache(); }
    return 'ok';
  }, 300000);
})();

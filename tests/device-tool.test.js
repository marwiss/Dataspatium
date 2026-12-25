// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Eluttag och armaturer (P-984, ui/bearbeta/device-tool and data/devices): a click by a wall puts an outlet on its nearest
 * side, turned out and nested in it, the next of the same size takes its type, an opening and a place without a wall are refused with
 * the reason, a detector goes under the ceiling, and the symbols stand at the wall in the plan and on the drawing.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = async () => { await D.ensure(['bearbeta'], () => true); await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject)); };
  const text = () => D.require('tests/fixtures/drawing-house').ifcText();

  /** The tools over the drawing house's lowest storey, clicked in its own plane. @param {any} [options] @param {any} [seen] what a 3D view has under the pointer */
  async function toolsOf(options = {}, seen = null) {
    const read = await D.require('data/ifc-step').plan(new TextEncoder().encode(text())); const st = read.storeys[0];
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('build'); const now = { sketch: /** @type {any} */ (null) };
    const view = Object.assign({ rayIfc: (x, y) => ({ origin: [x, y, seen ? -100 : 100], direction: [0, 0, seen ? 1 : -1] }), pickAt: () => null, draftAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch(x) { now.sketch = x; }, setTool() {} }, seen || {});
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [st], planOf: () => st, ops: () => cs.ops, pending: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args), marked: () => [], setMarked() {}, ...options });
    document.body.appendChild(bar.el);
    const field = (key) => /** @type {any} */ (bar.el.querySelector(`[data-model-tools-build="devices.${key}"]`));
    return { bar, cs, st, now, idOf: (name) => st.outlines.find((x) => x.name === name && /^IfcWall/.test(x.type)).id, field, click: (x, y) => bar.tool.click(x, y, {}), set: (key, value) => { const el = field(key); el.value = String(value); el.dispatchEvent(new Event('change')); },
      made: () => cs.ops.filter((o) => o.tool === 'create_element'), error: () => { const el = bar.el.querySelector('[data-model-tools-error]'); return el ? el.textContent : ''; }, done: () => { bar.destroy(); bar.el.remove(); } };
  }

  test('devices: an outlet on the side of the wall nearest the click, turned out and nested in the wall, the next with its type, one Ångra each (P-984)', async (assert) => {
    await ready(); const x = await toolsOf();
    try {
      const wall = x.idOf('V1'); const ring = x.st.outlines.find((o) => o.id === wall).rings[0]; const inner = Math.max(...ring.map((p) => p[1]));
      x.bar.use('devices'); x.click(4, inner + 0.3);
      assert.equal(x.error(), '');
      const [one] = x.made(); const nest = x.cs.ops.find((o) => o.tool === 'nest_elements');
      assert.deepEqual([one.ifc_class, one.predefined_type, one.rotation, one.at.map((v) => Math.round(v * 1000)), Math.round(one.z * 10000)], ['IfcOutlet', 'POWEROUTLET', 0, [4000, Math.round((inner + 0.01) * 1000)], 2575], 'its back on the inner side, its middle at 0.3 m');
      assert.deepEqual([nest.ids, String(nest.host)], [[one.ref], String(wall)], 'nested in the wall');
      const type = x.cs.ops.find((o) => o.tool === 'define_type_from_element'); assert.ok(/85 × 20 × 85 mm$/.test(type.name), type.name);
      x.click(4.5, -0.3); const two = x.made()[1];
      assert.deepEqual([two.rotation, two.type, Math.round(two.at[1] * 1000)], [180, type.ref, -10], 'on the outside it faces out, with the same type');
      x.bar.undo(); assert.equal(x.made().length, 1, 'one Ångra takes one'); x.bar.undo(); assert.equal(x.cs.ops.length, 0);
      const door = x.st.voids.filter((v) => v.wall === wall).sort((a, b) => a.low - b.low)[0]; const middle = (Math.min(...door.ring.map((p) => p[0])) + Math.max(...door.ring.map((p) => p[0]))) / 2;
      x.click(middle, inner + 0.2); assert.deepEqual([x.cs.ops.length, x.error()], [0, t('devices.err.opening', { wall: 'V1' })], 'not in the doorway');
      x.click(3, inner + 3); assert.deepEqual([x.cs.ops.length, x.error()], [0, t('devices.err.nowall')], 'not in the middle of the room');
    } finally { x.done(); }
    const old = await toolsOf({ schema: () => 'IFC2X3' });
    try { old.bar.use('devices'); old.click(4, 0.5); assert.deepEqual([old.cs.ops.length, old.error()], [0, t('devices.err.schema')]); } finally { old.done(); }
    return 'ok';
  }, 60000);

  test('devices: what is placed before the model\'s types have been read waits for them, and takes the type with its name (P-1305)', async (assert) => {
    await ready(); const own = /** @type {any[]} */ ([]); let read = /** @type {any} */ (null); const reading = new Promise((resolve) => { read = resolve; }); let pending = /** @type {any} */ (reading);
    const x = await toolsOf({ pieceTypes: () => own, modelRead: () => pending });
    try {
      const inner = Math.max(...x.st.outlines.find((o) => o.id === x.idOf('V1')).rings[0].map((p) => p[1])); x.bar.use('devices'); x.click(4, inner + 0.3); x.click(4.5, inner + 0.3); x.set('kind', 'smoke'); x.click(3, 3);
      assert.deepEqual([x.cs.ops.length, x.error()], [0, '']); assert.ok(x.bar.el.textContent.includes(t('model.edit.fitout.reading')), 'says what it waits for');
      own.push({ ref: '1TypeOfTheFile00000001', cls: 'IfcOutlet', predefined: 'POWEROUTLET', name: `${t('devices.kind.outlet')} 85 × 20 × 85 mm` }); pending = null; read(); await reading; await new Promise((r) => setTimeout(r, 0));
      assert.deepEqual([x.made().map((o) => [o.ifc_class, o.type || null]), x.cs.ops.filter((o) => o.tool === 'define_type_from_element').length, x.error()], [[['IfcOutlet', own[0].ref], ['IfcOutlet', own[0].ref], ['IfcSensor', null]], 1, ''], 'all three in their order, each as it was chosen; a new type only for the detector');
      assert.equal(x.field('kind').value, 'smoke', 'the tool stands as it stood');
    } finally { x.done(); }
    return 'ok';
  }, 60000);

  test('devices: a detector under the ceiling height given in plan, and on the ceiling clicked from below in 3D, nested in it (P-984)', async (assert) => {
    await ready(); const x = await toolsOf();
    try {
      x.bar.use('devices'); x.set('kind', 'smoke'); x.set('ceiling', 2.5); x.click(3, 3);
      const [one] = x.made();
      assert.deepEqual([one.ifc_class, one.predefined_type, one.at, Math.round(one.z * 1000), one.shape.profile], ['IfcSensor', 'SMOKESENSOR', [3, 3], 2460, 'circle']);
      assert.ok(!x.cs.ops.some((o) => o.tool === 'nest_elements'), 'in plan no ceiling is known');
    } finally { x.done(); }
    const up = await toolsOf({}, { snapIn3d: (px, py) => ({ at: [px, py, 2.35] }), pickAt: () => 7, typeOf: () => 'IfcCovering' });
    try {
      up.bar.use('devices'); up.set('kind', 'ceilinglight'); up.click(3, 3);
      const nest = up.cs.ops.find((o) => o.tool === 'nest_elements');
      assert.deepEqual([Math.round(up.made()[0].z * 1000), nest && String(nest.host)], [2270, '7'], 'at the surface seen, in the covering');
    } finally { up.done(); }
    return 'ok';
  }, 60000);

  test('devices: the openings that wait in the change set are kept clear of, and those they move, widen or take away as they then are (P-1071)', async (assert) => {
    await ready(); const x = await toolsOf(); const say = (name, args) => D.require('ai/write-tools').call(x.cs, name, args);
    try {
      const wall = x.idOf('V1'); const inner = Math.max(...x.st.outlines.find((o) => o.id === wall).rings[0].map((p) => p[1])); const axis = x.st.axes.find((a) => a.id === wall).pts; const way = Math.sign(axis[axis.length - 1][0] - axis[0][0]);
      const voids = x.st.voids.filter((v) => v.wall === wall).map((v) => ({ v, from: Math.min(...v.ring.map((p) => p[0])), to: Math.max(...v.ring.map((p) => p[0])) })); const free = (k) => !voids.some((o) => k > o.from - 0.5 && k < o.to + 0.5);
      const ends = axis.map((p) => p[0]).sort((a, b) => a - b); let at = ends[0] + 1; while (at < ends[1] - 1 && !free(at)) at += 0.1; assert.ok(free(at), 'the wall has a free stretch'); const offset = (k) => (k - axis[0][0]) * way;
      const no = t('devices.err.opening', { wall: 'V1' }); const tried = (k) => { const n = x.made().length; x.click(k, inner + 0.1); const made = x.made().length > n; if (made) x.bar.undo(); return made ? '' : x.error(); };
      x.bar.use('devices'); assert.equal(tried(at), '', 'free to begin with');
      const cut = x.cs.ops.length; say('create_opening', { wall_id: wall, offset: offset(at) - 0.3, width: 0.6, height: 2.1, sill: 0, fill: null, name: null, type: null, side: null });
      assert.equal(tried(at), no, 'not where a step cuts an opening'); assert.equal(tried(at + 0.4), '', 'beside it');
      say('edit_element', { id: x.cs.ops[cut].ref, sill: 1.2 }); assert.equal(tried(at), '', 'under it when it is raised');
      const door = voids.sort((a, b) => a.v.low - b.v.low)[0]; const mid = (door.from + door.to) / 2; assert.equal(tried(mid), no);
      x.cs.ops.push({ tool: 'delete_elements', ids: [door.v.id], confirm: true }); assert.equal(tried(mid), '', 'an opening taken away is wall');
    } finally { x.done(); }
    return 'ok';
  }, 60000);

  test('device hosts: the openings now, by the opening or its door, with the wall, of a type\'s size, and no recess (P-1071)', async (assert) => {
    await ready(); const hosts = D.require('data/device-hosts'); const plan = { axes: [{ id: 1, guid: 'g1', type: 'IfcWall', name: 'V1', pts: [[0, 0], [8, 0]] }], outlines: [{ id: 1, guid: 'g1', type: 'IfcWall', name: 'V1', rings: [[[0, -0.1], [8, -0.1], [8, 0.1], [0, 0.1]]] }], voids: [{ id: 5, guid: 'g5', wall: 1, low: 0, high: 2.1, ring: [[1, -0.1], [2, -0.1], [2, 0.1], [1, 0.1]] }], fills: [{ id: 6, guid: 'g6', void: 5, type: 'IfcDoor', wall: 1, origin: [1, 0], angle: 0, width: 1 }], apart: [] };
    const span = (ops, types) => hosts.of(plan, ops, () => true, types).voids.map((v) => [Math.min(...v.ring.map((p) => p[0])), Math.max(...v.ring.map((p) => p[0])), v.low, v.high].map((n) => Math.round(n * 1000) / 1000));
    assert.deepEqual(span([]), [[1, 2, 0, 2.1]]);
    assert.deepEqual(span([{ tool: 'edit_element', id: 'g6', offset: 4, width: 1.2 }]), [[4, 5.2, 0, 2.1]], 'by its door');
    assert.deepEqual(span([{ tool: 'edit_element', id: 5, sill: 0.8, height: 1 }]), [[1, 2, 0.8, 1.8]], 'raised');
    assert.deepEqual(span([{ tool: 'create_opening', ref: 'new-1', wall_id: 1, offset: 5, width: 1, height: 1, sill: 0 }, { tool: 'move_opening', id: 'new-1', wall_id: 1, offset: 6, sill: 0.5 }])[1], [6, 7, 0.5, 1.5], 'one of the steps, moved by a later one');
    assert.deepEqual(span([{ tool: 'transform_elements', ids: [1], dx: 0.5, dy: 1, dz: 0 }]), [[1.5, 2.5, 0, 2.1]], 'with its wall');
    assert.deepEqual(span([{ tool: 'create_opening', ref: 'new-1', wall_id: 1, offset: 5, width: null, height: null, sill: 0.9, type: 'T' }], [{ ref: 'T', width: 1.1, drawn: { width: 1.1, height: 1.3 } }])[1], [5, 6.1, 0.9, 2.2], 'as wide and high as its type');
    assert.equal(span([{ tool: 'create_opening', ref: 'new-1', wall_id: 1, offset: 5, width: 1, height: 1, sill: 0, depth: 0.05 }]).length, 1, 'a recess is wall still');
    return 'ok';
  }, 60000);

  test('devices: from the plan a lamp hangs under the ceiling that is there, nested in it, and follows it (P-1071)', async (assert) => {
    await ready(); const box = (a, b) => [[a, a], [b, a], [b, b], [a, b]];
    const x = await toolsOf(); const base = x.st.outlines.slice();
    try {
      x.st.outlines.push({ id: 9001, guid: 'gCeiling', type: 'IfcCovering', name: 'Undertak', rings: [box(2, 4)], under: [0, 0, 2.25], over: true });
      x.bar.use('devices'); x.set('kind', 'ceilinglight'); x.set('ceiling', 2.6); x.click(3, 3); const nest = () => x.cs.ops.filter((o) => o.tool === 'nest_elements');
      assert.deepEqual([x.error(), Math.round(x.made()[0].z * 1000), nest().map((o) => String(o.host))], ['', 2170, ['9001']], 'at the ceiling, not at the height given');
      x.click(5, 3); assert.deepEqual([Math.round(x.made()[1].z * 1000), nest().length], [2520, 1], 'beside it at the height given');
      x.cs.ops.push({ tool: 'transform_elements', ids: ['gCeiling'], dx: 2, dy: 0, dz: 0.1 }); x.click(5, 3);
      assert.deepEqual([Math.round(x.made()[2].z * 1000), nest().length], [2270, 2], 'where a step has moved the ceiling');
    } finally { x.st.outlines.length = 0; x.st.outlines.push(...base); x.done(); }
    return 'ok';
  }, 60000);

  test('device hosts: the ceilings now, those of the file and those the steps make or hang anew, and the lamp in one moved goes with it (P-1071)', async (assert) => {
    await ready(); const hosts = D.require('data/device-hosts'); const box = (a, b) => [[a, a], [b, a], [b, b], [a, b]];
    const plan = { axes: [], voids: [], fills: [], outlines: [{ id: 20, guid: 'gRoom', type: 'IfcSpace', rings: [box(0, 5)] }, { id: 30, guid: 'gTak', type: 'IfcCovering', rings: [box(0, 5)], under: null }], devices: [{ id: 40, guid: 'g40', type: 'IfcLightFixture', predefined: 'POINTSOURCE', origin: [1, 1], whole: 30 }] };
    const at = (ops, on = true) => { const got = hosts.ceilingAt(hosts.of(plan, ops, () => on).ceilings, [1, 1]); return got && [got.id, got.z]; };
    assert.deepEqual(at([]), [30, null], 'one that slopes is known, not its height');
    assert.deepEqual(at([{ tool: 'create_coverings', ids: ['gRoom'], refs: ['new-1'], predefined_type: 'CEILING', height: 2.3 }]), ['new-1', 2.3]);
    assert.deepEqual(at([{ tool: 'update_coverings', ids: [20], height: 2.2 }]), [30, 2.2], 'hung anew by its room');
    assert.equal(at([{ tool: 'delete_elements', ids: [30] }]), null);
    const made = { tool: 'create_element', ref: 'new-2', ifc_class: 'IfcCovering', predefined_type: 'CEILING', at: [1, 1], z: 2.1, rotation: 90, shape: { profile: 'rectangle', x: 1, y: 1, depth: 0.02, along: 'z' } };
    assert.deepEqual([at([made]), at([made], false)], [['new-2', 2.1], [30, null]], 'one drawn on this storey');
    const lamp = D.require('data/wall-follow').shaped(plan, [], [{ tool: 'transform_elements', ids: [30], dx: 1, dy: 0.5, dz: 0 }]).devices;
    assert.deepEqual(lamp.map((d) => [d.id, d.origin]), [[40, [2, 1.5]]], 'the symbol goes with the ceiling while it is moved');
    return 'ok';
  }, 60000);

  test('devices: the plan reads the plane of the underside of a ceiling, a slab and a sloping roof (P-1071, P-1455)', async (assert) => {
    await ready(); const src = text(); const slab = /#(\d+)\s*=\s*IFCSLAB\([^;]*'Tak'/.exec(src); assert.ok(slab, 'the house has a roof slab'); const line = src.slice(slab.index, src.indexOf(';', slab.index));
    const read = async (s) => (await D.require('data/ifc-step').plan(new TextEncoder().encode(s))).storeys.flatMap((x) => x.outlines).find((o) => String(o.id) === slab[1]); const as = (cls, kind) => src.replace(line, line.replace('IFCSLAB(', cls + '(').replace(/,[^,]*\)$/, `,${kind})`));
    assert.deepEqual([(await read(src)).under, (await read(as('IFCCOVERING', '.CEILING.'))).under, (await read(as('IFCCOVERING', '.FLOORING.'))).under], [[0, 0, -0.2], [0, 0, -0.2], undefined], 'a flooring has none');
    // The same body laid in a plane that rises 0.5 a metre along x, extruded straight up, as the core draws a roof's face.
    const own = line.match(/,(#\d+),(#\d+),'T1'/); const solid = "#99101=IFCCARTESIANPOINT((0.,0.,3.));\n#99102=IFCDIRECTION((-0.4472135955,0.,0.894427191));\n#99103=IFCDIRECTION((0.894427191,0.,0.4472135955));\n#99104=IFCAXIS2PLACEMENT3D(#99101,#99102,#99103);\n#99105=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,8.,6.);\n#99106=IFCDIRECTION((0.4472135955,0.,0.894427191));\n#99107=IFCEXTRUDEDAREASOLID(#99105,#99104,#99106,0.3);\n";
    const context = /IFCSHAPEREPRESENTATION\((#\d+),'Body'/.exec(src)[1]; const at = src.lastIndexOf('ENDSEC;'); const sloping = src.replace(line, line.replace(own[2], '#99109'));
    const end = sloping.lastIndexOf('ENDSEC;'); assert.ok(at > 0); const got = (await read(sloping.slice(0, end) + solid + `#99108=IFCSHAPEREPRESENTATION(${context},'Body','SweptSolid',(#99107));\n#99109=IFCPRODUCTDEFINITIONSHAPE($,$,(#99108));\n` + sloping.slice(end))).under;
    assert.ok(got && Math.abs(got[0] - 0.5) < 1e-6 && Math.abs(got[1]) < 1e-9 && Math.abs(got[2] - 3) < 1e-6, JSON.stringify(got));
    return 'ok';
  }, 60000);

  test('device hosts: under a sloping roof the height at the place, clear of it on the upper side, and what the steps do to the roof (P-1455)', async (assert) => {
    await ready(); const hosts = D.require('data/device-hosts'); const box = (a, b) => [[a, a], [b, a], [b, b], [a, b]]; const round = (v) => (v === null ? null : Math.round(v * 1000) / 1000);
    const plan = { axes: [], voids: [], fills: [], roofs: [{ id: 50, guid: 'gRoof', parts: [51] }], outlines: [{ id: 51, guid: 'g51', type: 'IfcSlab', whole: 50, rings: [box(0, 6)], under: [0.5, 0, 2], over: true }, { id: 52, guid: 'g52', type: 'IfcSlab', rings: [box(0, 6)], under: [0, 0, -0.2] }] };
    const at = (ops, q = [2, 2], half = 0) => { const got = hosts.ceilingAt(hosts.of(plan, ops, () => true).ceilings, q, half); return got && [got.id, round(got.z)]; };
    assert.deepEqual([at([]), at([], [2, 2], 0.2), at([], [4, 2])], [[51, 3], [51, 2.9], [51, 4]], 'the floor under the feet is no ceiling');
    assert.deepEqual(at([{ tool: 'transform_elements', ids: ['gRoof'], dx: 1, dy: 0, dz: 0.2 }]), [51, 2.7], 'moved with its roof'); assert.deepEqual(at([{ tool: 'rotate_elements', ids: [51], angle: 90, about: [3, 3] }]), [51, 3]);
    assert.deepEqual(at([{ tool: 'edit_element', id: 'gRoof', pitch: 40 }]), [51, null], 'given another pitch it is the core that knows'); assert.deepEqual(at([{ tool: 'edit_element', id: 'gRoof', name: 'Tak' }]), [51, 3]);
    const bare = { axes: [], voids: [], fills: [], outlines: [] }; const drawn = (op, q = [2, 1]) => { const got = hosts.ceilingAt(hosts.of(bare, [op], () => true).ceilings, q); return got && [got.id, round(got.z)]; };
    assert.deepEqual(drawn({ tool: 'create_slab', ref: 'new-1', outline: box(0, 6), top: 3, thickness: 0.3 }), ['new-1', 2.7]);
    assert.deepEqual([drawn({ tool: 'create_roof', ref: 'new-2', shape: 'gable', outline: [[0, 0], [8, 0], [8, 4], [0, 4]], pitch: 45, overhang: 0, base: 2.5, thickness: 0.2 }), drawn({ tool: 'create_roof', ref: 'new-2', shape: 'gable', outline: [[0, 0], [8, 0], [8, 4], [0, 4]], pitch: 45, overhang: 0, thickness: 0.2 })], [['new-2', 3.5], ['new-2', null]], 'a roof with its ridge along the long side');
    const seen = hosts.seenFrom([{ id: 1, under: [0.5, 0, 0], ceiling: false, rings: [box(0, 2)] }], { origin: [10, 0, 3], angle: Math.PI / 2 }, { origin: [0, 0, 0], angle: 0 })[0];
    assert.deepEqual([seen.under.map(round), seen.rings[0][1].map(round)], [[0, 0.5, 3], [10, 2]], 'a storey above that is turned');
    return 'ok';
  }, 60000);

  test('devices: from the plan a lamp hangs under the roof slab of the storey above, nested in it, lower only when a lower height is given (P-1455)', async (assert) => {
    await ready(); const read = await D.require('data/ifc-step').plan(new TextEncoder().encode(text())); const by = (key) => read.storeys.find((s) => s.name === key) || read.storeys[0]; const x = await toolsOf({ storeys: () => read.storeys, planOf: by });
    try {
      const roof = read.storeys.flatMap((s) => s.outlines).find((o) => o.name === 'Tak' && /^IfcSlab/.test(o.type)); const up = read.storeys.find((s) => s.outlines.includes(roof)); const under = up.elevation + roof.under[2] - read.storeys[0].elevation;
      x.bar.use('devices'); x.set('kind', 'ceilinglight'); x.click(3, 3); const nest = () => x.cs.ops.filter((o) => o.tool === 'nest_elements').map((o) => String(o.host));
      assert.deepEqual([x.error(), Math.round(x.made()[0].z * 1000), nest()], ['', Math.round((under - 0.08) * 1000), [String(roof.id)]]);
      x.set('ceiling', 2.2); x.click(4, 3); assert.deepEqual([Math.round(x.made()[1].z * 1000), nest().length], [2120, 2], 'hung down from it');
      x.set('ceiling', 3.5); x.click(5, 3); assert.equal(Math.round(x.made()[2].z * 1000), Math.round((under - 0.08) * 1000), 'never up in it');
    } finally { x.done(); }
    return 'ok';
  }, 60000);

  test('devices: the symbols by class and kind, at the wall whichever way the element is turned, and what has none (P-984)', async (assert) => {
    await ready(); const devices = D.require('data/devices');
    assert.deepEqual([['IfcOutlet', 'DATAOUTLET'], ['IfcOutlet', ''], ['IfcSwitchingDevice', 'CONTACTOR'], ['IfcSwitchingDevice', 'DIMMERSWITCH'], ['IfcSensor', 'SMOKESENSOR'], ['IfcSensor', 'TEMPERATURESENSOR'], ['IfcWall', '']].map(([c, k]) => devices.symbolOf(c, k)), ['data', 'outlet', '', 'switch', 'smoke', '', '']);
    const ring = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const plan = { outlines: [{ id: 1, type: 'IfcWall', name: 'V', rings: [ring(0, 0, 5, 0.2).reverse()] }, { id: 2, type: 'IfcOutlet', rings: [ring(2, 0.2, 2.1, 0.22)] }, { id: 3, type: 'IfcSensor', rings: [ring(2, 2, 2.1, 2.1)] }],
      devices: [{ id: 2, type: 'IfcOutlet', predefined: '', origin: [9, 9] }, { id: 3, type: 'IfcSensor', predefined: 'SMOKESENSOR', origin: [2, 2] }] };
    assert.deepEqual(devices.marksOf(plan), [{ id: 2, guid: '', symbol: 'outlet', at: [2.05, 0.2], out: [0, 1] }, { id: 3, guid: '', symbol: 'smoke', at: [2.05, 2.05], out: null }]);
    const high = devices.linesOf('outlet', [2.05, 0.2], [0, 1], 0.3).flat(); assert.ok(high.every((p) => p[1] >= 0.2 - 1e-9 && p[1] <= 0.5), 'drawn into the room');
    const draft = D.require('viz/ol-storey').draftOf(Object.assign({ tool: 'create_element', ref: 'new-1' }, devices.stepOf('switch', devices.KINDS.switch, { storey: null, name: 'S', at: [1, 0], z: 1, out: [0, -1] }).args));
    assert.deepEqual([draft[0].symbol, draft[0].mark], ['switch', [[1, 0], [1, -1]]], 'also before the preview');
    return 'ok';
  }, 60000);

  test('devices: an outlet nested in a wall goes with it while the wall is moved and comes back, and pales with what lies outside the whole one is in (P-1157)', async (assert) => {
    await ready(); const { wallsOf, shaped } = D.require('data/wall-follow');
    const ring = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
    const storey = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, axes: [{ id: 1, guid: 'g1', type: 'IfcWall', name: 'V', pts: [[0, 0.1], [5, 0.1]] }],
      outlines: [{ id: 1, type: 'IfcWall', name: 'V', rings: [ring(0, 0, 5, 0.2)] }, { id: 2, type: 'IfcOutlet', rings: [ring(2, 0.2, 2.1, 0.22)] }, { id: 3, type: 'IfcOutlet', rings: [ring(3, 0.2, 3.1, 0.22)] }],
      devices: [{ id: 2, type: 'IfcOutlet', predefined: '', origin: [2.05, 0.2], whole: 1 }, { id: 3, type: 'IfcOutlet', predefined: '', origin: [3.05, 0.2] }] };
    const now = shaped(storey, wallsOf(storey, [{ tool: 'transform_elements', ids: [1], dx: 1, dy: 2, dz: 0 }]));
    assert.deepEqual([now.devices.map((x) => [x.id, x.origin]), now.outlines.find((x) => x.id === 2).rings[0][0]], [[[2, [3.05, 2.2]]], [3, 2.2]], 'the one in the wall, and only that');
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:500px'; document.body.appendChild(el);
    const view = await D.require('viz/ol-storey').create(el, storey);
    try {
      const layer = view.map.getLayers().getArray().find((l) => l.getSource && l.getSource().getFeatures && l.getSource().getFeatures().some((f) => f.get('dmMark') && f.get('dmId') === 2));
      const mark = (id) => layer.getSource().getFeatures().find((f) => f.get('dmId') === id); const at = (id) => mark(id).getGeometry().getCoordinates();
      const colour = (id) => layer.getStyleFunction()(mark(id), 0.01).getStroke().getColor(); const near = (got, want, what) => assert.ok(JSON.stringify(got.flat().map((v) => Math.round(v * 1e6))) === JSON.stringify(want.flat().map((v) => Math.round(v * 1e6))), `${what}: ${JSON.stringify(got)}`);
      const plain = colour(2); near(at(2).concat(at(3)), [2.05, 0.2, 3.05, 0.2], 'in the file');
      view.setShaped(now); near(at(2).concat(at(3)), [3.05, 2.2, 3.05, 0.2], 'at the side of the moved wall'); near(mark(2).get('dmMark'), [[3.05, 2.2], [3.05, 3.2]], 'drawn out of it');
      view.setShaped(null); near(at(2), [2.05, 0.2], 'undone: back'); near(mark(2).get('dmMark'), [[2.05, 0.2], [2.05, 1.2]], 'and turned as it was');
      view.setWithin(9, [3]); assert.ok(colour(2) !== plain && colour(3) === plain, 'pale outside the whole');
      view.setWithin(null, null); assert.equal(colour(2), plain);
    } finally { view.destroy(); el.remove(); }
    return 'ok';
  }, 60000);

  test('devices: the drawing shows the symbols and the legend names them; a ceiling plan shows what is in the ceiling (P-984)', async (assert) => {
    await D.ensure(['bearbeta', 'kontrollera'], () => true); const sheets = D.require('viz/model-sheets');
    const facts = { model: 'M', file: 'm.ifc', sha256: '0'.repeat(64), date: '2026-12-23' };
    const walls = [0, 0, 6, 0, 6, 0, 6, 5, 6, 5, 0, 5, 0, 5, 0, 0]; const storey = { name: 'Plan 1', floor: 0, box: [0, 0, 6, 5], walls, rooms: [] };
    const box = (x0, y0, x1, y1) => [[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]];
    const step = { frame: { origin: [0, 0, 0], angle: 0 }, axes: [], fills: [], grids: [], outlines: [{ id: 1, type: 'IfcWall', rings: box(0, 0, 6, 0.2) }, { id: 2, type: 'IfcOutlet', rings: box(2, 0.2, 2.1, 0.22) }, { id: 3, type: 'IfcLightFixture', rings: box(3, 3, 3.2, 3.2) }],
      devices: [{ id: 2, type: 'IfcOutlet', predefined: 'POWEROUTLET', origin: [2, 0.2] }, { id: 3, type: 'IfcLightFixture', predefined: '', origin: [3, 3] }] };
    const of = (more) => sheets.planSheetOf(storey, Object.assign({ facts, step, sheet: [1, 1] }, more));
    assert.deepEqual(of({}).facts.signs, ['outlet', 'light']); assert.deepEqual(of({ drawing: { kind: 'ceiling' } }).facts.signs, ['light']); assert.deepEqual(of({ shown: (id) => id !== 2 }).facts.signs, ['light'], 'an element left out has no symbol');
    const o = of({ drawing: { legend: true } });
    assert.deepEqual(o.site.sections.flatMap((x) => (x.legend ? x.items : [])).filter((x) => /^sign/.test(x.key)).map((x) => x.text), [t('devices.symbol.outlet'), t('devices.symbol.light')], 'the legend names them');
    assert.equal(D.require('viz/plan-sheet').build(o).pages.length, 1, 'and the sheet is drawn');
    return 'ok';
  }, 60000);
})();

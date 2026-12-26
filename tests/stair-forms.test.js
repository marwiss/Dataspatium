// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The forms of core 1.60.0 in Bygg (P-64, P-65, P-412, P-413, P-497, P-625): a stair of boards with stringers, stairs and ramps flight
 * by flight (ui/bearbeta/stair-parts), a slab's opening over a stair, a cladding on a room's walls, the volumes of a cut kept in the
 * model, a stair's boards and stringers in Ändra (ui/bearbeta/measure-fields) and the core's words in the app's. The forms of core
 * 1.61.0: a spiral stair, steps that wind through a turn, and what they become in Ändra.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));

  /** The tools over a plan seen from above, a pixel a decimetre, on two storeys 3 m apart; pick is what lies under the pointer. */
  function toolsOf(more = {}) {
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('stairs');
    const at = { pick: /** @type {any} */ (null), space: /** @type {any} */ (null) };
    const view = { rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => at.pick, spaceAt: () => at.space, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create(Object.assign({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }, { name: 'Plan 2', elevation: 3 }], types: () => [], ops: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args) }, more));
    document.body.appendChild(bar.el);
    const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel));
    const set = (sel, value) => { const el = q(sel); if (!el) throw new Error('no field ' + sel); el.value = String(value); el.dispatchEvent(new Event('change')); };
    return { cs, at, bar, q, set, flight: (key, value) => set(`[data-model-tools-flight="${key}"]`, value), click: (...pts) => { for (const [x, y] of pts) bar.tool.click(x, y, {}); }, ops: (n) => cs.ops.slice(-n),
      error: () => (q('[data-model-tools-error]') ? q('[data-model-tools-error]').textContent : ''), hint: () => q('[data-model-tools-step]').getAttribute('data-model-tools-step'), done: () => { bar.destroy(); bar.el.remove(); } };
  }

  test('stair forms: a field of a measure takes a unit and a sum, says what it cannot read, and steps with the arrows (P-539)', async (assert) => {
    await ai(); const x = toolsOf(); const comma = (v) => D.require('ui/i18n').formatNumber(v);
    try {
      x.bar.use('stair');
      const f = () => x.q('[data-model-tools-stair="width"]');
      const give = (v) => { f().value = v; f().dispatchEvent(new Event('change', { bubbles: true })); };
      give('900 mm + 10 cm'); assert.equal(x.bar.state.stair.width, 1); assert.equal(f().value, '1');
      give('brett'); assert.equal(x.bar.state.stair.width, 1, 'the value stays'); const wrong = () => !!f().error || f().hasAttribute('error'); assert.ok(wrong(), 'and the field says so');
      give('1,2'); assert.equal(x.bar.state.stair.width, 1.2); assert.ok(!wrong()); assert.equal(f().value, comma(1.2));
      f().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true })); assert.equal(x.bar.state.stair.width, 1.25);
    } finally { x.done(); }
    return 'ok';
  });

  test('stair forms: a stair of boards with stringers, and one made flight by flight with a landing between, its height kept and taken back', async (assert) => {
    await ai();
    const x = toolsOf();
    try {
      x.bar.use('stair');
      for (const f of x.q('[data-model-tools-fields]').querySelectorAll('[data-model-tools-flight]')) assert.ok(f.getAttribute('title'), f.getAttribute('data-model-tools-flight') + ' has a tip');
      x.flight('stair.build', 'closed'); x.flight('stair.board', '0.05'); x.flight('stair.strings', 'both'); x.flight('stair.string.depth', '0,3');
      x.click([0, 0], [45, 0]);
      assert.equal(x.error(), '');
      const whole = x.ops(1)[0];
      assert.equal(whole.ifc_class, 'IfcStair');
      assert.deepEqual([whole.stair.tread_thickness, whole.stair.riser_thickness, whole.stair.stringers], [0.05, 0.02, { thickness: 0.05, depth: 0.3, sides: 'both' }]);
      // Flight by flight: the first rises 1.5 m to a landing, the second from there to the storey above.
      x.flight('stair.build', 'open'); x.flight('flight.whole', 'new');
      assert.ok(!x.q('[data-model-tools-stair="turn"]') && !x.q('[data-model-tools-stair="rail"]'), 'a flight neither turns nor gets a railing');
      x.flight('flight.form', 'QUARTER_TURN_STAIR'); x.set('[data-model-tools-stair="rise"]', '1.5'); x.set('[data-model-tools-stair="landing"]', '1');
      x.click([100, 0], [125, 0]);
      assert.equal(x.error(), '');
      const [stair, first, landing] = x.ops(3);
      assert.deepEqual([stair.ifc_class, stair.predefined_type, stair.storey, stair.stair], ['IfcStair', 'QUARTER_TURN_STAIR', 'Plan 1', null], 'the whole, without a flight of its own');
      assert.deepEqual([first.ifc_class, first.part_of, first.z, first.at, first.stair.rise, first.stair.end, first.stair.tread_thickness, first.stair.riser_thickness], ['IfcStairFlight', stair.ref, 0, [10, 0], 1.5, [12.5, 0], 0.05, undefined]);
      assert.deepEqual([landing.ifc_class, landing.predefined_type, landing.part_of, landing.at, landing.z, landing.shape.x, landing.shape.y, landing.shape.depth], ['IfcSlab', 'LANDING', stair.ref, [13, 0], 1.3, 1, 1, 0.2], 'its top at the flight\'s');
      assert.equal(x.q('[data-model-tools-flight="flight.z"]').value, D.require('ui/i18n').formatNumber(1.5), 'the next starts where it ended');
      assert.equal(x.q('[data-model-tools-flight="flight.whole"]').value, stair.ref);
      x.set('[data-model-tools-stair="rise"]', ''); x.set('[data-model-tools-stair="landing"]', '');
      x.click([130, 5], [130, 30]);
      assert.equal(x.error(), '');
      assert.deepEqual([x.ops(1)[0].part_of, x.ops(1)[0].z, x.ops(1)[0].stair.rise], [stair.ref, 1.5, 1.5], 'up to the storey above');
      assert.deepEqual([x.q('[data-model-tools-flight="flight.whole"]').value, x.q('[data-model-tools-flight="flight.z"]').value], ['new', '0'], 'the storey is reached: the next is another stair');
      const n = x.cs.ops.length;
      x.q('[data-model-tools-undo]').click();
      assert.deepEqual([x.cs.ops.length, x.q('[data-model-tools-flight="flight.whole"]').value, x.q('[data-model-tools-flight="flight.z"]').value], [n - 1, stair.ref, D.require('ui/i18n').formatNumber(1.5)], 'Ångra steg gives the height back');
      x.q('[data-model-tools-undo]').click();
      assert.deepEqual([x.cs.ops.length, x.q('[data-model-tools-flight="flight.whole"]').value, x.q('[data-model-tools-flight="flight.z"]').value], [n - 4, 'new', '0'], 'the first flight goes with its whole and landing');
    } finally { x.done(); }
  });

  test('stair forms: ramps flight by flight, in a ramp the model has too, and a slab\'s opening over a stair with the headroom asked for', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t;
    const x = toolsOf({ stairs: () => [{ id: 70, name: 'Entréramp', typ: 'IfcRamp' }, { id: 71, name: null, typ: 'IfcStair' }] });
    try {
      x.bar.use('ramp');
      x.flight('flight.whole', '70'); x.flight('flight.z', '0.5'); x.set('[data-model-tools-build="ramp.rise"]', '0.5'); x.set('[data-model-tools-build="ramp.landing"]', '2');
      x.click([0, 0], [60, 0]);
      assert.equal(x.error(), '');
      const [ramp, landing] = x.ops(2);
      assert.deepEqual([ramp.ifc_class, ramp.part_of, ramp.z, ramp.ramp.length, ramp.ramp.rise, ramp.ramp.landing], ['IfcRampFlight', 70, 0.5, 6, 0.5, null]);
      assert.deepEqual([landing.at, landing.z, landing.shape.x], [[7, 0], 0.8, 2]);
      x.bar.use('slabhole'); x.flight('slabhole.by', 'stair');
      assert.equal(x.hint(), 'model.edit.slabhole.over');
      x.at.pick = 80; const n = x.cs.ops.length;
      x.click([10, 10]);
      assert.deepEqual([x.error(), x.cs.ops.length], [t('model.edit.slabhole.clear.needed'), n], 'the headroom is asked for, never assumed');
      x.flight('slabhole.clear', '2,1'); x.flight('slabhole.margin', '0.05');
      x.click([10, 10]);
      assert.deepEqual([x.ops(1)[0].slab_id, x.ops(1)[0].stair, x.ops(1)[0].clear_height, x.ops(1)[0].margin], [80, 71, 2.1, 0.05], 'the only stair there is');
    } finally { x.done(); }
  });

  test('stair forms: a cladding on a room\'s walls, and the volumes of a cut kept where the file is IFC 4.3', async (assert) => {
    await ai();
    let schema = 'IFC4X3_ADD2';
    const x = toolsOf({ terrains: () => [{ id: 90, name: 'Mark' }], schema: () => schema });
    try {
      x.bar.use('covering'); x.set('[data-model-tools-covering-kind]', 'CLADDING');
      assert.ok(x.q('[data-model-tools-covering-side]'), 'a wall has two sides');
      x.set('[data-model-tools-covering-on]', 'room');
      assert.ok(!x.q('[data-model-tools-covering-side]'), 'a room\'s walls have one');
      x.at.pick = 1; x.at.space = 60;
      x.click([10, 10]);
      x.q('[data-model-tools-covering-make]').click();
      assert.equal(x.error(), '');
      assert.deepEqual([x.ops(1)[0].ids, x.ops(1)[0].predefined_type, x.ops(1)[0].side], [[60], 'CLADDING', null]);
      x.bar.use('cutterrain');
      assert.ok(!x.q('[data-model-tools-cut-earthworks]'), 'no level, no volumes to it');
      x.set('[data-model-tools-cut-level]', '1.5');
      const el = x.q('[data-model-tools-cut-earthworks]'); el.checked = true; el.dispatchEvent(new Event('change'));
      x.click([0, 0], [100, 0], [100, 100], [0, 0]);
      assert.equal(x.error(), '');
      assert.deepEqual([x.ops(1)[0].tool, x.ops(1)[0].level, x.ops(1)[0].earthworks], ['cut_terrain', 1.5, true]);
      schema = 'IFC4'; x.bar.render();
      assert.ok(!x.q('[data-model-tools-cut-earthworks]'), 'IFC4 has no class for them');
    } finally { x.done(); }
  });

  test('stair forms: Ändra gives a stair boards and stringers, and takes them away with 0 and none', async (assert) => {
    await ai();
    const measures = D.require('ui/bearbeta/measure-fields');
    const formOf = (stair) => measures.create({ parameters: { kind: 'stair', width: 1, base: 0, stair: Object.assign({ risers: 10, riser_height: 0.17, tread_length: 0.28, thickness: 0.2, landing: null, turn: null }, stair) }, render: () => {} });
    const set = (form, key, value) => { const el = form.rows().find((r) => r.getAttribute && r.getAttribute('data-element-edit-measure') === key); if (!el) throw new Error('no field ' + key); el.value = value; el.dispatchEvent(new Event('change')); };
    const solid = formOf({});
    assert.deepEqual(solid.edit(), { edit: {} });
    set(solid, 'closing', '0.02');
    assert.ok(solid.edit().error, 'risers between no treads');
    set(solid, 'board', '0,04'); set(solid, 'strings', 'both');
    assert.deepEqual(solid.edit(), { edit: { stair: { tread_thickness: 0.04, riser_thickness: 0.02, stringers: { thickness: 0.05, depth: null, sides: 'both' } } } });
    const boards = formOf({ tread_thickness: 0.04, riser_thickness: 0.02, stringers: { thickness: 0.06, depth: 0.25, sides: 'left' } });
    assert.deepEqual(boards.edit(), { edit: {} });
    set(boards, 'stringdepth', '0.3');
    assert.deepEqual(boards.edit(), { edit: { stair: { stringers: { thickness: 0.06, depth: 0.3, sides: 'left' } } } });
    set(boards, 'board', '0'); set(boards, 'strings', 'none');
    assert.deepEqual(boards.edit(), { edit: { stair: { tread_thickness: 0, stringers: { sides: 'none' } } } });
    const w = D.require('ai/write-tools'); const cs = w.create('edit');
    for (const f of [solid, boards]) { const out = w.call(cs, 'edit_element', Object.assign({ id: 5 }, f.edit().edit)); assert.ok(out.ok, JSON.stringify(out)); }
  });

  test('stair forms: a spiral stair by its centre and first step, and steps that wind through a turn, without the fields they cannot have', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t; const writeTools = D.require('ai/write-tools');
    const x = toolsOf();
    const has = (key) => !!x.q(`[data-model-tools-flight="${key}"]`);
    try {
      x.bar.use('stair');
      assert.ok(!has('stair.winders') && !has('stair.inner'), 'a straight stair neither winds nor is a spiral');
      x.flight('stair.build', 'closed'); x.flight('stair.strings', 'both');
      x.set('[data-model-tools-stair="turn"]', 'spiralleft');
      assert.equal(x.hint(), 'model.edit.stair.centre');
      assert.deepEqual(['stair.inner', 'stair.angle', 'stair.tread', 'stair.risers', 'stair.column'].map(has), [true, true, true, true, true]);
      assert.deepEqual(['stair.closing', 'stair.strings', 'stair.string.thickness', 'stair.winders'].map(has), [false, false, false, false], 'no boards between the treads, no stringers');
      for (const f of x.q('[data-model-tools-fields]').querySelectorAll('[data-model-tools-flight]')) assert.ok(f.getAttribute('title'), f.getAttribute('data-model-tools-flight') + ' has a tip');
      x.flight('stair.angle', '270'); x.flight('stair.risers', '16'); x.flight('stair.column', '0.1');
      // The centre, then the first step straight east of it: turning left it rises to the north at its foot.
      x.click([50, 50]); assert.equal(x.hint(), 'model.edit.stair.foot'); x.click([60, 50]);
      assert.equal(x.error(), '');
      const spiral = x.ops(1)[0];
      assert.deepEqual([spiral.at, spiral.rotation, spiral.stair.turn, spiral.stair.spiral, spiral.stair.risers, spiral.stair.stringers, spiral.stair.riser_thickness], [[5, 5], 90, 'left', { inner_radius: 0.15, angle: 270, column: 0.1 }, 16, undefined, undefined]);
      assert.ok(spiral.stair.tread_thickness > 0 && ['SPIRAL_STAIR', undefined, null].includes(spiral.predefined_type), 'of boards, a spiral by its type');
      assert.ok(/270/.test(writeTools.describe(spiral)) && !/undefined|\{\w+\}|ai\.change/.test(writeTools.describe(spiral)), writeTools.describe(spiral));
      x.set('[data-model-tools-stair="turn"]', 'spiralright'); x.click([50, 50], [60, 50]);
      assert.deepEqual([x.ops(1)[0].rotation, x.ops(1)[0].stair.turn], [270, 'right'], 'turning right it rises to the south');
      const n = x.cs.ops.length;
      x.flight('stair.tread', '0,25'); x.click([50, 50], [60, 50]);
      assert.deepEqual([x.error(), x.cs.ops.length], [t('model.edit.stair.spiral.either'), n], 'the angle or the tread, not both');
      // A quarter turn wound by three steps after five risers.
      x.set('[data-model-tools-stair="turn"]', 'right');
      assert.ok(has('stair.winders') && !has('stair.before') && has('stair.strings'), 'a landing until steps are given');
      x.flight('stair.winders', '3');
      assert.ok(has('stair.before') && !has('stair.strings') && !has('stair.closing'));
      x.flight('stair.before', '5'); x.click([100, 0], [130, 0]);
      assert.equal(x.error(), '');
      const winding = x.ops(1)[0];
      assert.deepEqual([winding.stair.turn, winding.stair.winders, winding.stair.first, winding.stair.spiral, winding.stair.stringers], ['right', 3, 5, undefined, undefined]);
      assert.ok(!/undefined|\{\w+\}|ai\.change/.test(writeTools.describe(winding)), writeTools.describe(winding)); assert.equal(winding.stair.more_turns, undefined);
      // And on round another corner (P-2903).
      x.flight('stair.more', 'left'); x.click([100, 100], [130, 100]); assert.equal(x.error(), ''); assert.deepEqual(x.ops(1)[0].stair.more_turns, [{ turn: 'left', first: null, winders: 3 }]);
    } finally { x.done(); }
  });

  test('stair forms: Ändra makes a stair a spiral, a spiral another, and gives a turn its winding steps or its landing', async (assert) => {
    await ai();
    const measures = D.require('ui/bearbeta/measure-fields'); const w = D.require('ai/write-tools'); const cs = w.create('edit');
    const formOf = (stair) => measures.create({ parameters: { kind: 'stair', width: 1, base: 0, stair: Object.assign({ risers: 16, riser_height: 0.17, tread_length: 0.25, thickness: 0.2, landing: null, turn: null }, stair) }, render: () => {} });
    const row = (form, key) => form.rows().find((r) => r && r.getAttribute && r.getAttribute('data-element-edit-measure') === key);
    const set = (form, key, value) => { const el = row(form, key); if (!el) throw new Error('no field ' + key); el.value = value; el.dispatchEvent(new Event('change')); };
    const taken = (form) => { const out = w.call(cs, 'edit_element', Object.assign({ id: 5 }, form.edit().edit)); assert.ok(out.ok, JSON.stringify(out)); const said = w.describe(cs.ops[cs.ops.length - 1]); assert.ok(!/undefined|\{\w+\}|ai\.change/.test(said), said); };
    const straight = formOf({ tread_thickness: 0.04, riser_thickness: 0.02, stringers: { thickness: 0.05, depth: null, sides: 'both' } });
    set(straight, 'turn', 'spiralright'); set(straight, 'inner', '0,2'); set(straight, 'sweep', '300');
    assert.ok(!row(straight, 'closing') && !row(straight, 'strings') && !row(straight, 'winders'), 'a spiral has no such fields');
    const st = straight.edit().edit.stair;
    assert.deepEqual([st.turn, st.spiral, st.riser_thickness, st.stringers], ['right', { inner_radius: 0.2, angle: 300 }, 0, { sides: 'none' }]);
    taken(straight);
    const spiral = formOf({ turn: 'left', spiral: { inner_radius: 0.15, outer_radius: 1.15, angle: 270, column: 0.1 } });
    assert.deepEqual(spiral.edit(), { edit: {} });
    set(spiral, 'column', '0');
    assert.deepEqual(spiral.edit(), { edit: { stair: { spiral: { column: 0 } } } });
    taken(spiral);
    set(spiral, 'turn', 'straight');
    assert.equal(spiral.edit().edit.stair.turn, 'straight'); taken(spiral);
    const quarter = formOf({ turn: 'left', angle: 90, first: 8 });
    set(quarter, 'winders', '3');
    assert.deepEqual(quarter.edit(), { edit: { stair: { winders: 3 } } }); taken(quarter);
    // Winding steps in further turns (P-2903): as many in each, and what is not changed stays.
    const twice = formOf({ turn: 'left', angle: 90, first: 3, winders: 3, more_turns: [{ turn: 'left', first: 4, winders: 4 }] }); assert.deepEqual(twice.edit(), { edit: {} });
    set(twice, 'more', 'left right'); assert.deepEqual(twice.edit(), { edit: { stair: { more_turns: [{ turn: 'left', first: null, winders: 3 }, { turn: 'right', first: null, winders: 3 }] } } }); taken(twice);
    set(twice, 'more', ''); assert.deepEqual(twice.edit(), { edit: { stair: { more_turns: [] } } }); taken(twice);
    const wound = formOf({ turn: 'left', angle: 90, first: 6, winders: 3 });
    assert.deepEqual(wound.edit(), { edit: {} });
    set(wound, 'winders', '0');
    assert.deepEqual(wound.edit(), { edit: { stair: { winders: 0 } } }); taken(wound);
  });

  test('stair forms: the write tools refuse a spiral or winding steps the core would, and give the type of the form', async (assert) => {
    await ai();
    const w = D.require('ai/write-tools'); const cs = w.create('turns');
    const call = (stair, more) => w.call(cs, 'create_element', Object.assign({ ref: null, ifc_class: 'IfcStair', name: 'T', storey: 'Plan 1', at: [0, 0], stair: Object.assign({ width: 1, rise: 2.7 }, stair) }, more));
    const refused = (stair, word) => { const n = cs.ops.length; const out = call(stair); assert.ok(out.error && word.test(out.error) && cs.ops.length === n, JSON.stringify(out)); };
    refused({ spiral: { inner_radius: 0.15, angle: 270 }, tread_length: 0.25 }, /one of stair\.spiral\.angle/);
    refused({ spiral: { inner_radius: 0.15, angle: 270 }, winders: 3 }, /winds/);
    refused({ spiral: { inner_radius: 0.15, angle: 270, column: 0.3 } }, /column/);
    refused({ spiral: { inner_radius: 0.15, angle: 1200 } }, /at most/);
    refused({ spiral: { inner_radius: 0.15 }, tread_thickness: 0.04, riser_thickness: 0.02 }, /riser_thickness/);
    refused({ winders: 3 }, /turn left or right/);
    refused({ turn: 'left', angle: 180, winders: 3, risers: 16 }, /from 4/);
    refused({ turn: 'left', winders: 3, first: 14, risers: 16 }, /from 1 to 13/);
    for (const stair of [{ turn: 'right', spiral: { inner_radius: 0.15, angle: 270 }, risers: 16 }, { turn: 'left', winders: 3, first: 1, risers: 16 }]) { const out = call(stair); assert.ok(!out.error, JSON.stringify(out)); }
  });

  test('stair forms: what the core says of stairs, openings, cuts and symbols is said in the app\'s words', async (assert) => {
    await ai();
    const words = D.require('ai/core-words');
    for (const text of ['the parts of IfcStair #12 that need the opening do not meet; give an outline for each', 'IfcStair #12 keeps 2.1 m free under slab #3 all the way, so it needs no opening there',
      'stair.stringers.depth (0.1 m, at right angles to the slope) must be at least 0.1843 m to carry the treads', 'stringers of 0.5 m leave less than 0.1 m of the stair\'s width (1 m) for the treads']) {
      const said = words.wordsOf(text); assert.ok(said !== text && !/\{\w+\}|core\.err/.test(said), said);
    }
    for (const text of ['the cut in IfcGeographicElement Mark takes 12.5 m³ of ground away and fills 3 m³, between the surfaces before and after it (no swelling or compaction counted)', 'IfcStair #12 is a STRAIGHT_RUN_STAIR, a stair of one flight, and has 2 now: give it the type of its form with set_attributes',
      'the opening for IfcStair #12 begins 0.62 m from the first riser of its first flight', '1 has no body whose width and depth can be read, so no symbol: #4', '2 doors or door types have no operation that says how the leaf moves (a swinging, sliding or folding one), so no symbol: #4, #5']) {
      const said = words.noteOf(text); assert.ok(said !== text && !/\{\w+\}|core\.note/.test(said), said);
    }
  });
  test('stair forms: a refusal by a limit, a name or a field says in the app\'s words what to do, whatever the operation (P-117, P-403)', async (assert) => {
    await ai();
    const words = D.require('ai/core-words'); const t = D.require('ui/i18n').t;
    for (const [text, key, values] of [
      ['create_wall takes no field colour; its fields are storey, start', 'core.err.field', { op: 'create_wall', field: 'colour' }],
      ['create_storeys_and_grid: storeys[0] takes no field height; its fields are name', 'core.err.field', { op: 'create_storeys_and_grid', field: 'height' }],
      ["unknown operation 'make_magic'", 'core.err.operation', { op: 'make_magic' }],
      ['at most 500 ids in one step', 'core.err.limit.step', { n: '500' }],
      ['pitch must be more than 0 and at most 75 degrees; use shape flat for a flat roof', 'core.err.limit.pitch', { n: '75' }],
      ['width and height must be 0.3 to 20 m', 'core.err.limit.fill', { least: '0,3', most: '20' }],
      ['transom_width must be 0.02 to 0.5 m and transom_depth 0.02 to 1 m', 'core.err.limit.member', { least: '0,02', most: '0,5', low: '0,02', high: '1' }],
      ['curtain.height is at most 200 m', 'core.err.limit.height', { n: '200' }],
      ["no building named 'Hus C'; the buildings are Hus A, Hus B", 'core.err.nobuilding', { name: 'Hus C', list: 'Hus A, Hus B' }],
      ["the model has no approval named 'B1'", 'core.err.approval.none', { name: 'B1' }],
      ["the model has no widget named 'B1'", 'core.err.code.not_found', { error: "the model has no widget named 'B1'" }],
      ['a drawing has at most 500 labels', 'core.err.code.limit_exceeded', { error: 'a drawing has at most 500 labels' }],
    ]) assert.equal(words.wordsOf(text), t(key, values), key);
    assert.equal(words.wordsOf('something new'), 'something new', 'an error without words here stays as the core wrote it');
    assert.equal(words.noteOf('create_wall: name was longer than 200 characters and is shortened to them: Yttervägg...'), t('core.note.shortened', { field: 'name', n: '200', text: 'Yttervägg' }));
  });
})();

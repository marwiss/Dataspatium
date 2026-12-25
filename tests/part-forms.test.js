// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The forms of core 1.60.0 (P-713): Flytta öppning, Vänd dörr and Passa in ytskikt (ui/bearbeta/form-tools), what the parts of an
 * element are made of and called (data/element-parts), their steps in ai/write-parts and the core's refusals in the app's words. What
 * needs the operations is skipped where the catalogue lacks them; reading a file's parts needs no core.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  const NEW = 'skipped: the core\'s catalogue has no move_opening';
  const has = () => D.require('ai/write-tools').has('move_opening');
  const settle = () => new Promise((r) => setTimeout(r, 0));

  test('part forms: the write tools take an opening\'s move, a flip, coverings and constituents, give only what is given, and refuse the rest', async (assert) => {
    await ai(); if (!has()) return NEW;
    const w = D.require('ai/write-tools'); const cs = w.create('parts');
    const step = (tool, args) => { const out = w.call(cs, tool, args); assert.ok(out.ok, tool + ': ' + JSON.stringify(out)); const op = Object.assign({}, cs.ops[cs.ops.length - 1]); delete op.ref; return op; };
    const refused = (tool, args, part) => { const n = cs.ops.length; const out = w.call(cs, tool, args); assert.ok(out.error && out.error.includes(part), tool + ': ' + JSON.stringify(out)); assert.equal(cs.ops.length, n); };
    assert.deepEqual(step('move_opening', { id: 11, wall_id: 12, offset: 1.5, sill: null }), { tool: 'move_opening', id: 11, wall_id: 12, offset: 1.5 });
    refused('move_opening', { id: 11, wall_id: 11 }, 'same element');
    assert.deepEqual(step('flip_fill', { ids: [21, 22], flip: 'Hand' }), { tool: 'flip_fill', ids: [21, 22], flip: 'hand' });
    refused('flip_fill', { ids: [21], flip: 'over' }, 'flip must be');
    if (D.require('ai/write-tools').has('swap_fill')) {
      assert.deepEqual(step('swap_fill', { id: 21, fill: 'Window', type: null, sill: 0.9, side: null }), { tool: 'swap_fill', id: 21, fill: 'window', sill: 0.9 });
      refused('swap_fill', { id: 21, fill: 'gate' }, 'fill must be');
      assert.deepEqual(step('set_revisions', { document: ' A-1 ', revisions: [{ revision: 'A', date: '2026-10-01', description: null }, { revision: 'B' }] }), { tool: 'set_revisions', document: 'A-1', revisions: [{ revision: 'A', date: '2026-10-01' }, { revision: 'B' }] });
      assert.deepEqual(step('set_revisions', { document: 'A-1', revisions: [{ revision: 'A', status: 'final' }], adopt: true }), { tool: 'set_revisions', document: 'A-1', revisions: [{ revision: 'A', status: 'FINAL' }], adopt: true });
      refused('set_revisions', { document: 'A-1', revisions: [{ revision: 'A', status: 'old' }] }, 'status must be'); refused('set_revisions', { document: 'A-1', revisions: [{ revision: 'A', date: '2026-02-30' }] }, 'YYYY-MM-DD'); refused('set_revisions', { document: 'A-1', revisions: [{ revision: 'A' }, { revision: 'a' }] }, 'twice');
    }
    assert.deepEqual(step('update_coverings', { ids: [31], height: null, under_slab: true }), { tool: 'update_coverings', ids: [31], under_slab: true });
    refused('update_coverings', { ids: [31], height: 2.4, under_slab: true }, 'not both');
    const parts = [{ name: 'Karm', material: 'Furu', fraction: 0.6, category: 'wood', description: null }, { name: 'Glas', material: 'Glas', fraction: 0.4, category: null, description: null }];
    assert.deepEqual(step('set_constituents', { set: null, name: 'Fönster', description: null, constituents: parts, ids: [41] }),
      { tool: 'set_constituents', name: 'Fönster', constituents: [{ name: 'Karm', material: 'Furu', fraction: 0.6, category: 'wood' }, { name: 'Glas', material: 'Glas', fraction: 0.4 }], ids: [41] });
    refused('set_constituents', { name: 'X', constituents: [{ material: 'A', fraction: 0.7 }, { material: 'B', fraction: 0.7 }] }, 'at most 1');
    refused('set_constituents', { name: 'X', constituents: [{ material: 'A' }, { material: 'A' }] }, 'same name');
    refused('set_constituents', { set: 'Fönster' }, 'nothing to change');
    const named = step('set_shape_aspect', { id: 41, name: 'Karm', description: null, items: [1, 2], remove: null });
    assert.deepEqual(named, { tool: 'set_shape_aspect', id: 41, name: 'Karm', items: [1, 2] });
    refused('set_shape_aspect', { id: 41, name: 'Karm', items: [1, 1] }, 'each once');
    assert.deepEqual(w.withGuids([named], (id) => 'G-' + id), [{ tool: 'set_shape_aspect', id: 'G-41', name: 'Karm', items: [1, 2] }], 'the places of solids are no elements');
    for (const op of cs.ops) { const said = w.describe(op); assert.ok(said && !/ai\.change|undefined|\{/.test(said), String(said)); }
  });

  test('part forms: the core\'s refusals and remarks on openings, doors, coverings and parts are said in the app\'s words', async (assert) => {
    await ai();
    const words = D.require('ai/core-words'); const { t } = D.require('ui/i18n');
    for (const [text, key, values] of [
      ["#5 'Dörr' is in wall #9 'V1' already; give offset or sill to move it along that wall", 'core.err.move.same', { opening: "#5 'Dörr'", wall: "#9 'V1'" }],
      ["#5 'Dörr', 0.9 m wide and 2.1 m high, does not fit 5.5 m from the start and 0 m up in wall #9 'V1', whose body runs from 0 to 6 m from its start and from 0 to 3 m up; give an offset and a sill within it", 'core.err.move.fit', { opening: "#5 'Dörr'", wall: "#9 'V1'" }],
      ["IfcDoor #5 'D1' cannot be changed in place: its type 'D 9x21' states a hand and has a shape the app cannot mirror, so give flip both, or another type. edit_element can still", 'core.err.flip.hand', { element: "IfcDoor #5 'D1'", type: 'D 9x21' }],
      ["space #7 'Rum 1' has no flooring or ceiling to update; create_coverings makes one", 'core.err.cover.none', { space: "#7 'Rum 1'" }],
      ["#9 'V1' is not a flooring, a ceiling, a room's wall finish or a wall's cladding, or insulation or a membrane on a slab: update_coverings fits those to their rooms, walls and slabs", 'core.err.cover.kind', { element: "#9 'V1'" }],
      ["slab #11 'B1' has no insulation or membrane to update; create_coverings makes them", 'core.err.cover.slabbare', { slab: "#11 'B1'" }],
      ["#12 'Duk' covers no slab, so there is nothing to fit it to; make it anew with create_coverings on the slab", 'core.err.cover.noslab', { element: "#12 'Duk'" }],
      ['height and under_slab are for ceilings, and none is given; a flooring lies on the room\'s floor', 'core.err.cover.nonetohang', {}],
      ["the shape of #5 'F1' is that of its type IfcWindowType #8 'F 12x12'; name its parts there", 'core.err.aspect.type', { type: "IfcWindowType #8 'F 12x12'" }],
      ["the model has a constituent set 'Fönster' already; name it in set to change it, or give another name", 'parts.err.taken', {}],
    ]) assert.equal(words.wordsOf(text), t(key, values), key);
    for (const [text, key, values] of [
      ["2 coverings fitted the room already: #3 'Golv', #4 'Tak'", 'core.note.cover.same', { elements: "#3 'Golv', #4 'Tak'" }],
      ["the ceiling #4 'Tak' would reach past what is above the room and is lowered to 2.7 m above the floor", 'core.note.cover.lowered', { element: "#4 'Tak'", value: '2,7' }],
      ["#5 'F1' had material layers, which the constituents of 'Fönster' replace", 'core.note.layers.replaced', { element: "#5 'F1'" }],
    ]) assert.equal(words.noteOf(text), t(key, values), key);
  });

  /** A window type of two solids of its own, whose set names the frame and whose aspect ties it, and two windows, one with a set of its own. */
  const FILE = ['ISO-10303-21;', 'HEADER;', "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
    "#1=IFCMATERIAL('Furu',$,$);", "#2=IFCMATERIAL('Glas',$,$);",
    "#3=IFCMATERIALCONSTITUENT('Karm',$,#1,0.25,'wood');", "#4=IFCMATERIALCONSTITUENT('Glas',$,#2,$,$);", "#5=IFCMATERIALCONSTITUENTSET('F\\X2\\00F6\\X0\\nster',$,(#3,#4));",
    "#6=IFCMATERIALCONSTITUENTSET('Eget',$,(#4));",
    "#10=IFCSHAPEREPRESENTATION(#90,'Body','SweptSolid',(#21));", "#11=IFCSHAPEASPECT((#10),'Karm',$,.U.,#30);",
    "#12=IFCSHAPEREPRESENTATION(#90,'FootPrint','Curve2D',(#22));", "#13=IFCSHAPEASPECT((#12),'Plan',$,.U.,#30);",
    "#40=IFCRELASSOCIATESMATERIAL('2xS3BCk291UvhgP2a6eflK',$,$,$,(#50),#5);", "#41=IFCRELASSOCIATESMATERIAL('3xS3BCk291UvhgP2a6eflK',$,$,$,(#61),#6);",
    'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
  const mapped = (id) => ({ id, typeId: 50, typeName: 'F 12x12', shape: 70 + id, items: [{ kind: 'mapped', map: 30, items: [{ id: 21, kind: 'extrusion' }, { id: 22, kind: 'extrusion' }] }] });

  test('element parts: a file\'s constituents and shape aspects are read, an element has its type\'s or its own, and a shared shape is named at the type', async (assert) => {
    await ai();
    const parts = D.require('data/element-parts');
    const model = await parts.load(new TextEncoder().encode(FILE));
    assert.deepEqual(model.sets.map((s) => [s.id, s.name, s.on, s.parts.map((p) => [p.name, p.material, p.fraction, p.category])]), [[5, 'Fönster', [50], [['Karm', 'Furu', 0.25, 'wood'], ['Glas', 'Glas', null, '']]], [6, 'Eget', [61], [['Glas', 'Glas', null, '']]]]);
    const one = parts.of(model, mapped(60)); const two = parts.of(model, mapped(61));
    assert.deepEqual([one.set.id, one.own, two.set.id, two.own], [5, false, 6, true], 'its own set goes before the type\'s');
    assert.deepEqual([one.typed, one.why, one.solids.map((x) => [x.place, x.aspect])], [true, '', [[1, 'Karm'], [2, '']]]);
    assert.equal(parts.of(model, { id: 70, typeId: 0, shape: 1, items: [] }).why, 'none');
    assert.equal(parts.of(model, Object.assign(mapped(60), { typeId: 0 })).why, 'mapped', 'a shape shared without a type');
    assert.equal(parts.of(Object.assign({}, model, { schema: 'IFC2X3' }), mapped(60)).why, 'old');
  });

  test('element parts: the form gives the step that makes a set or what differs from it, and says what is wrong with it', async (assert) => {
    await ai();
    const parts = D.require('data/element-parts'); const model = await parts.load(new TextEncoder().encode(FILE)); const set = model.sets[0];
    const o = { to: 50, sets: model.sets, most: 100 }; const v = parts.valuesOf(set);
    assert.deepEqual(v.rows.map((r) => r.share), ['25', '']);
    assert.deepEqual(parts.constituentStep(v, set, o), { why: 'same' });
    v.rows[1].share = '75 %';
    assert.deepEqual(parts.constituentStep(v, set, o).step.args, { set: 'Fönster', name: null, description: null, constituents: [{ name: 'Karm', material: 'Furu', fraction: 0.25, category: 'wood', description: null }, { name: 'Glas', material: 'Glas', fraction: 0.75, category: null, description: null }], ids: null });
    const given = parts.constituentStep(parts.valuesOf(set), set, Object.assign({}, o, { to: 60 })).step.args;
    assert.deepEqual([given.constituents, given.ids], [null, [60]], 'the set as it is, to one element more');
    v.rows[1].share = '76'; assert.equal(parts.constituentStep(v, set, o).why, 'sum');
    v.rows[1].share = '0'; assert.equal(parts.constituentStep(v, set, o).why, 'share');
    v.rows[1].share = ''; v.rows[1].name = 'Karm'; assert.equal(parts.constituentStep(v, set, o).why, 'twice');
    const row = (more) => Object.assign({ name: '', material: '', share: '', category: '', description: '' }, more);
    assert.equal(parts.constituentStep({ name: 'Eget', rows: [row({ material: 'Stål' })] }, null, o).why, 'taken');
    assert.equal(parts.constituentStep({ name: 'Nytt', rows: [row({}), row({ name: 'Karm' })] }, null, o).why, 'material');
    assert.equal(parts.constituentStep({ name: 'Nytt', rows: [row({})] }, null, o).why, 'rows');
    const fresh = parts.constituentStep({ name: 'Nytt', rows: [row({ material: 'Stål' }), row({})] }, null, o).step;
    assert.deepEqual([fresh.tool, fresh.args.set, fresh.args.name, fresh.args.constituents.length, fresh.args.ids], ['set_constituents', null, 'Nytt', 1, [50]], 'an empty row is no part');
    assert.deepEqual([parts.aspectStep(50, ' ', [1], 2).why, parts.aspectStep(50, 'Karm', [], 2).why], ['part', 'solids']);
    assert.deepEqual(parts.aspectStep(50, 'Karm', [2, 1], 2).step.args.items, [1, 2]);
    if (has()) for (const st of [fresh, parts.aspectStep(50, 'Karm', [1], 2).step]) { const w = D.require('ai/write-tools'); const out = w.call(w.create('p'), st.tool, st.args); assert.ok(out.ok, JSON.stringify(out)); }
  });

  /** The tools over a plan, a pixel a decimetre, with a wall 9 of 6 m, an arc 8 and what lies under the pointer. */
  function toolsOf(state) {
    const w = D.require('ai/write-tools'); const cs = w.create('forms'); const TYPES = { 5: 'IfcDoor', 6: 'IfcWindow', 7: 'IfcCovering', 9: 'IfcWallStandardCase', 11: 'IfcSlab' };
    const axes = { 9: [[0, 0], [6, 0]], 8: [[0, 0], [3, 0], [3, 3]] };
    const view = { tool: null, picked: [], rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: (_x, _y, host) => (host ? state.wall || null : state.under), spaceAt: () => state.room || null, snapNear: () => null, cornerNear: () => null,
      axisOf: (id) => axes[id] || null, typeOf: (id) => TYPES[id] || '', select(ids) { this.picked = ids; }, setSketch() {}, setTool(tl) { this.tool = tl; } };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], nameOf: (id) => (state.names || {})[id] || '', ops: () => cs.ops, add: (name, args) => w.call(cs, name, args), openingOf: async () => state.opening, marked: () => state.marked || [] });
    document.body.appendChild(bar.el);
    const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel));
    return { bar, view, cs, q, op: () => cs.ops[cs.ops.length - 1], click: async (x, y) => { bar.tool.click(x, y, {}); await settle(); await settle(); },
      set: (sel, value) => { const el = q(sel); if (!el) throw new Error('no field ' + sel); el.value = String(value); el.dispatchEvent(new Event('change')); },
      error: () => (q('[data-model-tools-error]') ? q('[data-model-tools-error]').textContent : ''), done: () => { bar.destroy(); bar.el.remove(); } };
  }

  test('part forms: Flytta öppning takes a door and its place in a wall, centred on the click or at the distance typed, and along an arc', async (assert) => {
    await ai(); if (!has()) return NEW;
    const { t } = D.require('ui/i18n'); const state = /** @type {any} */ ({ under: 7, wall: null, opening: { width: 1 } }); const x = toolsOf(state);
    try {
      x.bar.use('reseat'); await x.click(10, 0);
      assert.deepEqual([x.cs.ops.length, x.error()], [0, t('model.edit.reseat.pick')], 'a covering is no door');
      state.under = 5; await x.click(10, 0);
      assert.deepEqual(x.view.picked, [5]);
      state.wall = 9; await x.click(30, 0);
      assert.deepEqual(x.op(), { tool: 'move_opening', id: 5, wall_id: 9, offset: 2.5 });
      await x.click(10, 0); await x.click(59, 0);
      assert.equal(x.op().offset, 5, 'it stays within the wall');
      await x.click(10, 0); state.wall = 8; await x.click(30, 20);
      assert.deepEqual([x.op().wall_id, x.op().offset], [8, 4.5], 'along the bend');
      state.wall = 9; await x.click(10, 0); x.set('[data-model-tools-form="reseat.offset"]', '0,3'); x.set('[data-model-tools-form="reseat.sill"]', '0.9'); await x.click(30, 0);
      assert.deepEqual([x.op().offset, x.op().sill], [0.3, 0.9]);
      x.set('[data-model-tools-form="reseat.offset"]', ''); state.opening = null; const n = x.cs.ops.length; await x.click(10, 0); await x.click(30, 0);
      assert.deepEqual([x.cs.ops.length, x.error()], [n, t('model.edit.reseat.offset.needed')]);
    } finally { x.done(); }
  }, 30000);

  test('part forms: when the steps are rejected the points set out for them go too (G399)', async (assert) => {
    await ai(); const x = toolsOf({ under: null });
    try {
      x.bar.use('wall'); await x.click(10, 10); await x.click(60, 10); x.bar.tool.key(/** @type {any} */ ({ key: 'Escape', preventDefault() {} }));
      const was = x.cs.ops.slice(); assert.ok(was.length && x.bar.state.drawn.length, 'a wall, and the points of it');
      x.bar.stepsGone(was, [], was.map((/** @type {any} */ _op, /** @type {number} */ i) => i), (/** @type {string} */ ref) => ref);
      assert.deepEqual([x.bar.state.made.length, x.bar.state.drawn.length, x.bar.state.chain.length], [0, 0, 0]);
    } finally { x.done(); }
  }, 30000);

  test('part forms: Vänd dörr turns the door clicked as chosen, and Passa in ytskikt fits a room\'s or a covering\'s finishes', async (assert) => {
    await ai(); if (!has()) return NEW;
    const { t } = D.require('ui/i18n'); const state = /** @type {any} */ ({ under: 9 }); const x = toolsOf(state);
    try {
      x.bar.use('turn'); await x.click(10, 0);
      assert.deepEqual([x.cs.ops.length, x.error()], [0, t('model.edit.turn.pick')]);
      state.under = 5; await x.click(10, 0);
      assert.deepEqual(x.op(), { tool: 'flip_fill', ids: [5], flip: 'side' });
      x.set('[data-model-tools-form="turn.flip"]', 'hand'); state.under = 6; await x.click(10, 0);
      assert.deepEqual([x.op().ids, x.op().flip], [[6], 'hand']);
      // The button makes the marked a window or a door (P-843); the sill is a new window's.
      if (D.require('ai/write-tools').has('swap_fill')) {
        const press = async () => { x.q('[data-model-tools-form="turn.swap"]').click(); await settle(); await settle(); }; let n = x.cs.ops.length; await press();
        assert.deepEqual([x.cs.ops.length, x.error()], [n, t('model.edit.turn.swap.pick')]);
        state.marked = [5]; x.bar.use('refit'); x.bar.use('turn'); await press();
        assert.deepEqual(x.op(), { tool: 'swap_fill', id: 5, fill: 'window', sill: 0.9 });
        // A name its kind gave it follows to the other kind, with its number; one the person chose stays (G391).
        state.names = { 5: t('model.name.door') + ' 2', 6: 'Skyltfönstret' }; n = x.cs.ops.length; state.marked = [5, 6]; x.bar.use('refit'); x.bar.use('turn'); await press();
        assert.deepEqual(x.cs.ops.slice(n).map((o) => o.name || null), [t('model.name.window') + ' 2', null]); state.names = null;
        n = x.cs.ops.length; state.marked = [5, 6, 9]; x.bar.use('refit'); x.bar.use('turn'); await press();
        assert.deepEqual(x.cs.ops.slice(n), [{ tool: 'swap_fill', id: 5, fill: 'window', sill: 0.9 }, { tool: 'swap_fill', id: 6, fill: 'door' }], 'the wall is left');
        // A marked door is given how it opens (P-2048).
        state.marked = [5]; x.bar.use('refit'); x.bar.use('turn'); x.set('[data-model-tools-form="turn.operation"]', 'SLIDING_TO_LEFT'); x.q('[data-model-tools-form="turn.operation.go"]').click(); await settle();
        assert.deepEqual(x.op(), { tool: 'swap_fill', id: 5, operation: 'SLIDING_TO_LEFT' });
        state.marked = null;
      }
      x.bar.use('refit'); state.under = 7; await x.click(10, 0);
      assert.deepEqual(x.op(), { tool: 'update_coverings', ids: [7] });
      state.under = null; state.room = 77; x.set('[data-model-tools-form="refit.ceiling"]', 'height'); x.set('[data-model-tools-form="refit.height"]', '2.5'); await x.click(10, 0);
      assert.deepEqual(x.op(), { tool: 'update_coverings', ids: [77], height: 2.5 });
      x.set('[data-model-tools-form="refit.ceiling"]', 'slab'); await x.click(10, 0);
      assert.deepEqual(x.op(), { tool: 'update_coverings', ids: [77], under_slab: true });
      state.under = 9; await x.click(10, 0); assert.deepEqual(x.op().ids, [77], 'the room behind a wall');
      state.room = null; await x.click(10, 0); assert.deepEqual(x.op().ids, [9], 'the wall itself, with its cladding');
      state.under = 11; await x.click(10, 0); assert.deepEqual(x.op().ids, [11], 'a slab with its insulation (P-1404)');
      state.under = null; const n = x.cs.ops.length; await x.click(10, 0);
      assert.deepEqual([x.cs.ops.length, x.error()], [n, t('model.edit.refit.pick')]);
    } finally { x.done(); }
  }, 30000);
})();

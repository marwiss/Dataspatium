// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Dela on a slab (P-969, split_slab) and for a door type's light above, threshold and casings (P-967): the steps the write
 * tools take and refuse, Dela's two clicks, what Karm och bågar sends of what differs, the core's words, and with Python the bodies.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test, said } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = async () => { await D.ensure(['bearbeta'], () => true); await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject)); };
  const python = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  const near = (/** @type {number} */ a, /** @type {number} */ b, d = 1e-6) => Math.abs(a - b) < d;
  const DOOR = { kind: 'door', name: 'D1', layers: null, predefined_type: null, material: null, material_category: null, operation: 'SINGLE_SWING_LEFT', width: 1, height: 2.4, lining_depth: 0.2 };

  test('slab split: split_slab is a create with a ref, takes a slab and two different points, and its ref is a slab (P-969)', async (assert) => {
    await ready(); const tools = D.require('ai/write-tools'); const cs = tools.create('split'); const call = (/** @type {string} */ name, /** @type {any} */ args) => tools.call(cs, name, args);
    assert.ok(call('create_slab', { storey: 'Plan 1', outline: [[0, 0], [10, 0], [10, 6], [0, 6]], thickness: 0.2, name: null, type: null }).ok);
    const done = call('split_slab', { id: 'new-1', line: [[6, 0], [6, 6]] });
    assert.deepEqual(cs.ops[1], { tool: 'split_slab', id: 'new-1', line: [[6, 0], [6, 6]], ref: 'new-2' });
    assert.equal(done.description, said(t('ai.change.split_slab', { ref: 'new-2', id: 'new-1', x1: '6', y1: '0', x2: '6', y2: '6' })));
    assert.ok(call('create_slab_opening', { slab_id: 'new-2', outline: null, at: [8, 3], width: 1, length: 1, depth: null, side: null, name: null }).ok, 'the new part takes an opening');
    // What reaches across the line kept whole, and a drain for the part without one (P-1179): on the step only when given.
    const more = call('split_slab', { id: 'new-1', line: [[3, 0], [3, 6]], across: 'whole', drains: [[1, 3]] });
    assert.deepEqual(cs.ops[3], { tool: 'split_slab', id: 'new-1', line: [[3, 0], [3, 6]], across: 'whole', drains: [[1, 3]], ref: 'new-4' });
    for (const k of ['whole', 'drains']) assert.ok(more.description.includes(said(t('ai.change.split_slab.' + k, { n: 1 }))), more.description);
    for (const bad of [{ across: 'half' }, { drains: [] }, { drains: [[1]] }]) assert.ok(call('split_slab', Object.assign({ id: 'new-1', line: [[2, 0], [2, 6]] }, bad)).error, JSON.stringify(bad));
    for (const args of [{ line: [[6, 0], [6, 6]] }, { id: 'new-1' }, { id: 'new-1', line: [[1, 1]] }, { id: 'new-1', line: [[1, 1], [1, 1]] }, { id: 'new-1', line: [[1, 1], [1, 'x']] }, { id: 'new-9', line: [[6, 0], [6, 6]] }]) assert.ok(call('split_slab', args).error, JSON.stringify(args));
  });

  test('slab split: Dela takes a slab and the two points of a line, lets a line of no length wait, and still splits a wall (P-969)', async (assert) => {
    await ready(); const st = (await D.require('data/ifc-step').plan(new TextEncoder().encode(D.require('tests/fixtures/drawing-house').ifcText({ arc: true })))).storeys[0];
    const tools = D.require('ai/write-tools'); const cs = tools.create('dela'); let at = /** @type {any} */ (null); let fails = false; const picked = /** @type {any[]} */ ([]);
    const TYPES = /** @type {Record<string, string>} */ ({ 7: 'IfcSlab', 8: 'IfcWall', 9: 'IfcFurniture' });
    const view = { rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x, y, 100], direction: [0, 0, -1] }), pickAt: () => at, typeOf: (/** @type {any} */ id) => TYPES[id] || '', axisOf: (/** @type {any} */ id) => (id === 8 ? [[0, 20], [40, 20]] : null), draftAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select: (/** @type {any[]} */ ids) => picked.push(ids), setSketch() {}, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [st], planOf: () => st, ops: () => cs.ops, pending: () => cs.ops, marked: () => [], setMarked() {}, render() {},
      add: (/** @type {string} */ name, /** @type {any} */ args) => (fails ? { error: 'the line does not cross slab x: draw it over the slab, from one of its edges to another' } : tools.call(cs, name, args)) });
    document.body.appendChild(bar.el); const hint = () => bar.el.querySelector('[data-model-tools-hint]').textContent; const error = () => (bar.el.querySelector('[data-model-tools-error]') || { textContent: '' }).textContent;
    try {
      bar.use('split'); assert.equal(hint(), t('model.edit.split.pick'));
      at = 9; bar.tool.click(1, 1, {}); assert.deepEqual([error(), bar.state.picked], [t('model.edit.split.none'), null], 'furniture is not split');
      at = 7; bar.tool.click(1, 1, {}); assert.deepEqual([bar.state.picked, hint(), error()], [7, t('model.edit.split.slab.first'), '']); assert.deepEqual(picked[picked.length - 1], [7]);
      bar.tool.click(40, 0, {}); assert.equal(hint(), t('model.edit.split.slab.second')); bar.tool.click(40, 0, {}); assert.equal(cs.ops.length, 0, 'the same point twice is no line');
      fails = true; bar.tool.click(40, 60, {}); assert.deepEqual([bar.state.picked, bar.state.base, cs.ops.length], [7, null, 0], 'refused: the slab is kept and the line drawn anew'); fails = false;
      bar.tool.click(40, 0, {}); bar.tool.click(40, 60, {}); assert.deepEqual([cs.ops[0].tool, cs.ops[0].id, cs.ops[0].line, bar.state.picked], ['split_slab', 7, [[40, 0], [40, 60]], null]);
      // Behåll balkar hela and Ny brunn (P-1179): the line's two points and then the drain's; the choices are a slab's alone.
      at = 7; bar.tool.click(1, 1, {}); for (const k of ['whole', 'drain']) { const sw = bar.el.querySelector(`[data-model-tools-split-${k}]`); sw.checked = true; sw.dispatchEvent(new Event('change')); }
      bar.tool.click(20, 0, {}); bar.tool.click(20, 60, {}); assert.deepEqual([hint(), cs.ops.length], [t('model.edit.split.slab.drain'), 1]); bar.tool.click(10, 30, {});
      assert.deepEqual([cs.ops[1].line, cs.ops[1].across, cs.ops[1].drains, bar.state.ref], [[[20, 0], [20, 60]], 'whole', [[10, 30]], null]); cs.ops.splice(1, 1);
      // The first point let go before the drain: the line is drawn anew from its start, not to its old end.
      at = 7; bar.tool.click(1, 1, {}); bar.tool.click(20, 0, {}); bar.tool.click(20, 60, {}); bar.state.base = null; bar.tool.click(30, 0, {}); bar.tool.click(30, 60, {}); assert.deepEqual([bar.state.ref, cs.ops.length], [[30, 60], 1]);
      bar.tool.click(10, 30, {}); assert.deepEqual(cs.ops[1].line, [[30, 0], [30, 60]]); cs.ops.splice(1, 1);
      at = 8; bar.tool.click(1, 1, {}); assert.equal(hint(), t('model.edit.split.second')); assert.equal(bar.el.querySelector('[data-model-tools-split-whole]'), null); bar.tool.click(10, 20, {}); assert.deepEqual([cs.ops[1].tool, cs.ops[1].at], ['split_wall', 10]);
    } finally { bar.destroy(); bar.el.remove(); }
  }, 60000);

  test('slab split: a door type takes a light above, a threshold and casings, a sliding door too, and a window says why not (P-967, P-1180)', async (assert) => {
    await ready(); const tools = D.require('ai/write-tools'); const cs = tools.create('dorr'); const call = (/** @type {string} */ name, /** @type {any} */ args) => tools.call(cs, name, args);
    const done = call('define_type', Object.assign({}, DOOR, { transom_offset: 2.05, threshold_thickness: 0, casing_thickness: 0.07 })); const op = cs.ops[0];
    assert.deepEqual([op.transom_offset, op.threshold_thickness, op.casing_thickness, 'transom_thickness' in op, 'casing_depth' in op], [2.05, 0, 0.07, false, false], 'only what is given: ' + JSON.stringify(done));
    for (const words of [t('ai.change.edit_fill_type.transom_offset', { value: said('2.05') }), t('ai.change.edit_fill_type.threshold_thickness.none'), t('ai.change.edit_fill_type.casing_thickness', { value: said('0.07') })]) assert.ok(done.description.includes(words), done.description);
    assert.ok(call('define_type', Object.assign({}, DOOR, { name: 'D2' })).ok); assert.ok(!Object.keys(cs.ops[1]).some((k) => /transom|threshold|casing/.test(k)), 'an older change set keeps its form');
    const no = /** @type {Array<[any, RegExp]>} */ ([[{ transom_thickness: 0.05 }, /needs transom_offset/], [{ casing_depth: 0.02 }, /need casing_thickness/], [{ transom_offset: 0.9 }, /transom_offset must be/], [{ kind: 'window', operation: null, partitioning: 'SINGLE_PANEL', threshold_thickness: 0.02 }, /a door type's/], [{ leaf_gap: 0.2 }, /leaf_gap must be/]]);
    for (const [more, why] of no) { const out = call('define_type', Object.assign({}, DOOR, { name: 'D3' }, more)); assert.ok(why.test(out.error || ''), JSON.stringify(more) + ' ' + out.error); }
    const slides = call('define_type', Object.assign({}, DOOR, { name: 'D4', operation: 'SLIDING_TO_LEFT', transom_offset: 2, casing_thickness: 0.07 })); assert.ok(slides.ok, JSON.stringify(slides));
    assert.ok(/a door type's/.test(call('edit_fill_type', { type: 9, partitioning: 'SINGLE_PANEL', transom_offset: 2 }).error)); assert.ok(call('edit_fill_type', { type: 9, transom_thickness: 0, casing_thickness: 0 }).ok);
    const gap = call('edit_fill_type', { type: 9, leaf_gap: 0.02 }); assert.ok(gap.ok && cs.ops[cs.ops.length - 1].leaf_gap === 0.02 && gap.description.includes(t('ai.change.edit_fill_type.leaf_gap', { value: said('0.02') })), JSON.stringify(gap));
  });

  test('slab split: Karm och bågar sends of a door\'s light, threshold and casings only what differs, and one emptied is taken away (P-967)', async (assert) => {
    await ready(); const { extraChange, EXTRAS } = D.require('ui/bearbeta/type-fills'); const none = Object.fromEntries(EXTRAS.flat().map((/** @type {string} */ k) => [k, null])); const read = (/** @type {string} */ x) => Number(x.replace(',', '.'));
    const has = Object.assign({}, none, { transom_offset: 2.1, leaf_gap: 0.02, transom_thickness: 0.05, threshold_thickness: 0.025, threshold_depth: 0.1, casing_thickness: 0.07, casing_depth: 0.02 }); const texts = Object.fromEntries(Object.entries(has).map(([k, v]) => [k, String(v)]));
    const of = (/** @type {any} */ values, /** @type {any} */ now) => extraChange(values, now, read);
    assert.deepEqual([of(texts, has).args, of({}, none).args, of({ transom_offset: '0', casing_thickness: '0' }, none).args], [{}, {}, {}], 'nothing changed, nothing sent');
    assert.deepEqual(of(Object.assign({}, texts, { transom_offset: '', threshold_thickness: '', casing_thickness: '0' }), has).args, { transom_thickness: 0, threshold_thickness: 0, casing_thickness: 0 });
    assert.deepEqual(of({ transom_offset: '2,05', casing_thickness: '0,07', casing_depth: '0,015' }, none).args, { transom_offset: 2.05, casing_thickness: 0.07, casing_depth: 0.015 });
    assert.deepEqual([of({ leaf_gap: '0,02' }, none).args, of({ leaf_gap: '' }, { leaf_gap: 0.02 }).args, of({ leaf_gap: '0' }, none).args, of({ leaf_gap: '0.02' }, { leaf_gap: 0.02 }).args], [{ leaf_gap: 0.02 }, { leaf_gap: 0 }, { leaf_gap: 0 }, {}], 'the gap under the leaf (P-3041)');
    assert.deepEqual([of({ transom_offset: 'hög' }, none).bad, of({ casing_thickness: '0.07', casing_depth: '-1' }, none).bad], ['transom_offset', 'casing_depth']);
  });

  test('slab split: the core\'s refusals and notes about a split slab and a door type are said in the app\'s words (P-969, P-967)', async (assert) => {
    await ready(); const { wordsOf, noteOf } = D.require('ai/core-words');
    const list = /** @type {Array<[string, string, any]>} */ ([
      ["the line does not cross slab #12 'B1': draw it over the slab, from one of its edges to another", 'core.err.split.beside', { slab: "#12 'B1'" }],
      ["opening #30 'Trapphål' reaches across the line: draw the line beside it, or move or delete the opening first", 'core.err.split.opening', { opening: "'Trapphål'" }],
      ["slab #12 'B1' falls toward drains and one of the parts would have none: give the part a drain with drains, draw the line between its drains, or make it level first with edit_element (level)", 'core.err.split.drains', { slab: "#12 'B1'" }],
      ["the drain at [6, 3] must lie within one of the parts of slab #12 'B1', not on the line or outside it", 'core.err.split.drain.where', { x: said('6'), y: said('3'), slab: "#12 'B1'" }],
      ["slab #12 'B1' has no falls, so it takes no drains: leave drains null", 'core.err.split.drain.level', { slab: "#12 'B1'" }],
      ["IfcBeam #40 'Balk', a part of slab #12 'B1', reaches across the line and is no flat layer that can be divided: give across whole to keep it whole", 'core.err.split.part', { part: "IfcBeam #40 'Balk'", slab: "#12 'B1'" }],
      ["IfcPlate #41 'Skiva' would have a strip too narrow to keep on one side of the line; draw the line elsewhere, or delete it first", 'core.err.split.covering', { covering: "IfcPlate #41 'Skiva'" }],
      ["the parts of slab 'B1' are clipped again by 'Grop', 'Schakt', as it stands now", 'core.note.split.clipped', { slab: "'B1'", by: "'Grop', 'Schakt'" }],
      ["1 part across the line stays whole with slab 'B1': 'Balk'", 'core.note.split.whole', { slab: "'B1'", parts: "'Balk'" }],
      ['transom_thickness must be at most 0.1 m, twice the lining\'s thickness, for SLIDING_TO_LEFT', 'core.err.door.sliding', { most: said('0.1') }],
      ["the casing of type D1 lies inside wall V (0.4 m) on one side, since the type's doors stand in walls of different thicknesses, the thinnest 0.25 m; give the doors", 'core.note.casing', { type: 'D1', wall: 'V', thickness: said('0.4'), least: said('0.25') }],
      ['leaf_gap must be 0 to 0.1 m', 'core.err.leafgap', { most: said('0.1') }],
      ['leaf_gap 0.1 m leaves nothing of the leaf of a door 0.3 m high', 'core.err.leafgap.low', { gap: said('0.1'), height: said('0.3') }],
      ['the form of type D1 does not say how far its leaf is above the threshold or the floor, so it is drawn with no gap there; give leaf_gap when it has one', 'core.note.leafgap', { type: 'D1' }],
      ['a door 2.1 m high is too low for a light above its leaf; it takes 2.4 m', 'core.err.door.low', { height: said('2.1'), least: said('2.4') }],
    ]);
    for (const [text, key, values] of list) assert.equal(key.startsWith('core.note') ? noteOf(text) : wordsOf(text), t(key, values), text);
  });

  test('slab split: Python splits a slab with its hole and covering, and gives a door type its light, threshold and casings and takes them away (P-969, P-967)', async (assert) => {
    if (!python() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); const tools = D.require('ai/write-tools'); const ifcOps = D.require('data/ifc-ops'); const importer = D.require('io/import'); const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]);
    try {
      const { bridge } = D.require('data/python-bridge'); await bridge.start(); for (let i = 0; bridge.state === 'busy' && i < 1200; i++) await new Promise((r) => setTimeout(r, 50));
      const { dataset } = await D.require('data/ifc-new').create({ name: 'Delprov', schema: 'IFC4X3_ADD2', storey: 'Plan 1' }); made.push(dataset.id); const cs = tools.create(dataset.id);
      const steps = /** @type {Array<[string, any]>} */ ([['create_slab', { storey: 'Plan 1', outline: [[0, 0], [10, 0], [10, 6], [0, 6]], thickness: 0.2, name: 'Golv', type: null }], ['create_slab_opening', { slab_id: 'new-1', outline: null, at: [8, 3], width: 1, length: 1, depth: null, side: null, name: 'Hål' }],
        ['split_slab', { id: 'new-1', line: [[6, 1], [6, 5]] }], ['create_wall', { storey: 'Plan 1', start: [0, 10], end: [8, 10], thickness: 0.2, height: 2.6, name: 'V', type: null }], ['define_type', Object.assign({}, DOOR, { transom_offset: 2.05, leaf_gap: 0.02, casing_thickness: 0.07 })],
        ['create_opening', { wall_id: 'new-4', offset: 2, sill: 0, width: null, height: null, fill: 'door', name: 'Dörr', type: 'new-5' }],
        ['define_type', Object.assign({}, DOOR, { name: 'Skjut', operation: 'SLIDING_TO_LEFT', transom_offset: 2.05, casing_thickness: 0.07 })]]);
      for (const [name, args] of steps) { const out = tools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
      const res = await ifcOps.previewChangeset(dataset.id, tools.toWheel(cs)); assert.equal(res.report.errors, 0, JSON.stringify(res.report.findings));
      assert.ok((res.report.notes || []).some((/** @type {any} */ n) => /was split: it keeps 36/.test(String(n && n.text || n))), JSON.stringify(res.report.notes));
      const slabs = (res.report.created || []).filter((/** @type {any} */ e) => e.ifc_class === 'IfcSlab'); assert.equal(slabs.length, 2);
      const again = await importer.run(new File([res.bytes], 'delprov.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Delprov 2'); made.push(again.id);
      const door = (res.report.created || []).find((/** @type {any} */ e) => e.ifc_class === 'IfcDoor'); const type = (res.report.created || []).find((/** @type {any} */ e) => e.ifc_class === 'IfcDoorType'); const { fill } = await ifcOps.editInfoOf(again.id, door.guid);
      assert.ok(near(fill.transom_offset, 2.05) && fill.transom_thickness > 0 && near(fill.casing_thickness, 0.07) && fill.threshold_thickness > 0 && near(fill.leaf_gap, 0.02), 'read back: ' + JSON.stringify(fill));
      const cs2 = tools.create(again.id); assert.ok(tools.call(cs2, 'edit_fill_type', { type: type.guid, transom_thickness: 0, threshold_thickness: 0, casing_thickness: 0 }).ok);
      const second = await ifcOps.previewChangeset(again.id, tools.toWheel(cs2)); assert.equal(second.report.errors, 0, JSON.stringify(second.report.findings));
      const third = await importer.run(new File([second.bytes], 'delprov3.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Delprov 3'); made.push(third.id); const gone = (await ifcOps.editInfoOf(third.id, door.guid)).fill;
      assert.deepEqual([gone.transom_offset, gone.casing_thickness, gone.threshold_thickness || 0], [null, null, 0], 'taken away: ' + JSON.stringify(gone));
      return 'ok';
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 900000);
})();

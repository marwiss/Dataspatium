// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of core 1.115.0 (catalogue 1.99.0, Väg 26): a row of an element along a line (array_along) as a step and in words, and the
 * sleepers that Slipers lays along a track.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => D.ensure(['ai', 'bearbeta', 'step'], () => null);
  const TRACK = { name: 'Spår 1', description: null, start: [0, 0], direction: 0, horizontal: [{ type: 'line', length: 60, start_radius: null, end_radius: null }], start_height: 5, vertical: [{ type: 'gradient', length: null, start_gradient: 0, end_gradient: null }], cant: null, rail_head_distance: null, start_station: null };

  test('core 1.115.0: a row along a line as a step, checked and in words', async (assert) => {
    await ready(); const w = D.require('ai/write-tools'); const cs = w.create('core1115'); const { t } = D.require('ui/i18n');
    const step = (/** @type {any} */ args) => w.call(cs, 'array_along', Object.assign({ id: 12, alignment: 'Spår 1', count: 5, spacing: 0.6, distance: 0, station: null, offset_lateral: null, offset_vertical: -0.4, rotation: null, follow: 'cant' }, args));
    const out = step({}); assert.ok(out.ok, out.error || ''); assert.deepEqual([cs.ops[0].count, cs.ops[0].refs], [5, ['new-1', 'new-2', 'new-3', 'new-4']]);
    const said = w.describe(cs.ops[0]); for (const part of ['new-1–new-4', '#12', 'Spår 1', t('ai.change.along.follow.cant')]) assert.ok(said.includes(part), `${part}: ${said}`);
    assert.ok(!/ai\.change|undefined|\{/.test(said), said);
    for (const [args, words] of /** @type {[any, string][]} */ ([[{ count: 1 }, 'from 2 to 2000'], [{ count: 2001 }, 'from 2 to 2000'], [{ spacing: 0.001 }, 'at least 0.01'], [{ station: 4 }, 'give one of distance'], [{ follow: 'up' }, 'follow must be'], [{ id: null }, 'id is required']])) {
      const error = String(step(args).error); assert.ok(error.includes(words), `${words}: ${error}`);
    }
    assert.equal(cs.ops.length, 1, 'nothing refused was added');
    assert.equal(D.require('ai/core-words').wordsOf('the last of 201 elements would stand 130 m along the line, which is 120 m long'), t('core.err.line.row', { n: '201', at: '130', length: '120' }));
    const words = D.require('ai/core-words').wordsOf; assert.equal(words("IfcElementAssembly #5 'Växel 1' is not moved: its part IfcTrackElement #9 'Sliper' stands along an alignment and would stay there; move the parts themselves, those along the line with place_along"), t('core.err.line.bound', { element: "IfcElementAssembly #5 'Växel 1'", other: "IfcTrackElement #9 'Sliper'" }));
    return 'ok';
  }, 60000);

  test('core 1.115.0: Slipers lays one sleeper with a type and the rest as its copies', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const w = D.require('ai/write-tools'); const cs = w.create('sleepers'); assert.ok(!w.call(cs, 'create_alignment', TRACK).error);
    const s = /** @type {any} */ ({ tool: 'sleepers', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const none = () => document.createElement('span');
    const add = (/** @type {string} */ name, /** @type {any} */ args) => { const out = w.call(cs, name, args); if (out.error) s.error = out.error; return !out.error; };
    const addAll = (/** @type {any[]} */ list) => { const refs = /** @type {any[]} */ ([]); return list.every((x) => { const ok = add(x.tool, typeof x.args === 'function' ? x.args(refs) : x.args); if (ok) refs.push(cs.ops[cs.ops.length - 1].ref || null); return ok; }); };
    const kit = { s, options: { schema: () => 'IFC4X3_ADD2', ops: () => cs.ops, marked: () => [] }, add, addAll, storeyArg: () => 'Plan 1', render() {}, toModel: (/** @type {number[]} */ p) => p, fromModel: (/** @type {number[]} */ p) => p, num: none, optionalNumber: none, textField: none };
    const tools = D.require('ui/bearbeta/line-tools').create(kit); const { sleepers, state } = tools; const o = state.sleepers; const { countOf } = D.require('ui/bearbeta/sleeper-tool');
    // 0.60 m apart in 60 m: one at each end and one at every 0.60 m between them.
    assert.deepEqual([countOf(0, 60, 0.6), countOf(0, 0.5, 0.6), countOf(0, 60, 0)], [101, 1, 0]);
    sleepers.place([12, 0]); assert.equal(cs.ops.length, 1, 'one click only begins'); s.hover = [18, 0]; assert.ok(sleepers.sketch().length >= 11, 'each sleeper is drawn before the second click'); s.hover = null;
    sleepers.place([18, 0]); assert.equal(s.error, '');
    assert.deepEqual(cs.ops.slice(1).map((/** @type {any} */ x) => x.tool), ['create_element', 'assign', 'set_material_style', 'define_type_from_element', 'set_properties', 'array_along']);
    const [, one, , , type, kind, row] = cs.ops; assert.deepEqual([kind.ids, kind.pset, kind.properties], [[type.ref], 'Pset_TrackElementTypeSleeper', { SleeperType: 'CONCRETESLEEPER' }]); assert.deepEqual([one.ifc_class, one.predefined_type, one.shape.x, one.shape.y, one.shape.depth], ['IfcTrackElement', 'SLEEPER', 0.3, 2.5, 0.2]);
    assert.deepEqual([type.id, row.id, row.alignment, row.count, row.spacing, row.distance, row.offset_vertical, row.follow], [one.ref, one.ref, 'new-1', 11, 0.6, 12, -0.38, 'profile']);
    const said = w.describe(row); assert.ok(said.includes(t('ai.change.along.down', { d: D.require('ui/i18n').formatNumber(0.38) })) && !/[-\u2212]0[.,]38/.test(said), 'a depth is said as down (P-2674): ' + said);
    // The next row of the same sleeper takes the type there is, also one that the file has; another material or size is a type of its own.
    sleepers.place([20, 0]); sleepers.place([26, 0]); const second = cs.ops.slice(-2); assert.deepEqual(second.map((/** @type {any} */ x) => x.tool), ['create_element', 'array_along']); assert.deepEqual([second[0].type, second[0].shape, second[0].predefined_type], [type.ref, null, null]);
    const rows = cs.ops.filter((/** @type {any} */ x) => x.tool === 'array_along').map((/** @type {any} */ x) => [x, tools.draftOf(x, (/** @type {number[]} */ p) => p)]); assert.equal(rows.length, 2); for (const [x, drawn] of rows) { assert.equal(drawn.length, x.count - 1, 'the rest of the row is seen in the plan before the preview'); const [ring] = drawn.map((/** @type {any} */ y) => y.outline); assert.ok(Math.abs((ring[0][0] + ring[2][0]) / 2 - x.distance - x.spacing) < 1e-6 && Math.abs(ring[2][1] - ring[0][1] - 2.5) < 1e-6, JSON.stringify(ring)); }
    o.material = 'wood'; o.pad = 'SOFT'; sleepers.place([26.4, 0]); sleepers.place([29, 0]); o.material = 'concrete'; o.pad = ''; const [other, wood, pad] = cs.ops.slice(-4); assert.ok(other.tool === 'define_type_from_element' && other.name !== type.name, 'wood is a type of its own');
    assert.deepEqual([wood.ids, wood.properties, pad.pset, pad.properties], [[other.ref], { SleeperType: 'WOODENSLEEPER' }, 'Pset_TrackElementOccurrenceSleeper', { UnderSleeperPadStiffness: 'SOFT' }]);
    // The look of a material there is stays as it is, and a row too long or too close is refused.
    sleepers.place([30, 0]); sleepers.place([36, 0]); assert.equal(cs.ops.filter((/** @type {any} */ x) => x.tool === 'set_material_style' && x.material === cs.ops[3].material).length, 1); const n = cs.ops.length;
    o.spacing = 0.05; sleepers.place([40, 0]); sleepers.place([50, 0]); assert.equal(s.error, t('model.edit.sleepers.close')); assert.equal(cs.ops.length, n);
    return 'ok';
  }, 60000);
})();

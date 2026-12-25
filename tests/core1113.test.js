// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of core 1.113.0 (catalogue 1.98.0, Väg 19): a road's body that follows its line's widths and crossfalls, as sections, as a
 * step in words, from Svep längs linje, and as the engine draws it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => D.ensure(['ai', 'bearbeta', 'step'], () => null);
  const LINE = { name: 'Väg 1', description: null, start: [0, 0], direction: 0, horizontal: [{ type: 'line', length: 60, start_radius: null, end_radius: null }], start_height: 0, vertical: [{ type: 'gradient', length: null, start_gradient: 0.01, end_gradient: null }], cant: null, rail_head_distance: null, start_station: null };
  const LAYERS = { wearing: 0.05, base: 0.15, subbase: 0.4 };
  const HOW = { width: 6, layers: LAYERS, fall: 0.025, way: 'both', side: 1.5, from: 0, to: 60 };
  const ev = (/** @type {string} */ kind, /** @type {number} */ distance, /** @type {string} */ side, /** @type {number} */ value, /** @type {string|null} */ transition = null) => ({ kind, distance, side, value, transition });

  test('core 1.113.0: the sections of a road follow the widths and the crossfalls of its line', async (assert) => {
    await ready(); const varying = D.require('data/road-body-varying'); const road = D.require('data/road-body');
    assert.deepEqual([varying.has([]), varying.has(null), varying.has([ev('width', 0, 'LEFT', 3)])], [false, false, true]);
    // Without a change it is the road of the form, with the corner on the line, from two sections.
    const same = varying.layersOf([ev('width', 10, 'BOTH', 3)], HOW); const plain = road.layersOf(HOW);
    assert.deepEqual([same.error, same.layers.map((/** @type {any} */ x) => x.sections.map((/** @type {any} */ y) => y.distance))], ['', [[0, 60], [0, 60], [0, 60]]]);
    assert.deepEqual(same.layers.map((/** @type {any} */ x) => x.sections[0].outline), plain.map((/** @type {any} */ x) => x.outline));
    same.layers.forEach((/** @type {any} */ x, /** @type {number} */ i) => assert.ok(Math.abs(x.volume - plain[i].area * 60) < 1e-6, x.layer));
    // Wider to the left from 20 m to 40 m, and leaning all to the right from 30 m at once.
    const events = [ev('width', 20, 'LEFT', 3), ev('width', 40, 'LEFT', 4.5, 'LINEAR'), ev('superelevation', 0, 'LEFT', -0.025), ev('superelevation', 30, 'LEFT', 0.04, 'CONST'), ev('superelevation', 0, 'RIGHT', 0.025), ev('superelevation', 30, 'RIGHT', 0.04, 'CONST')];
    const got = varying.layersOf(events, HOW); assert.equal(got.error, ''); const [top] = got.layers; const at = (/** @type {number} */ d) => top.sections.find((/** @type {any} */ x) => Math.abs(x.distance - d) < 1e-6);
    for (const d of [0, 20, 29.98, 30, 40, 60]) assert.ok(at(d), `a section at ${d} m: ${top.sections.map((/** @type {any} */ x) => x.distance)}`);
    const up = (/** @type {number} */ d, /** @type {number} */ i) => at(d).outline[i];
    // The surface's corners are the last three: left, the line, right.
    assert.deepEqual([up(0, 3), up(0, 4), up(0, 5)], [[3, -0.075], [0, 0], [-3, -0.075]]);
    assert.deepEqual([up(30, 3), up(30, 5)], [[3.75, 0.15], [-3, -0.12]]); assert.deepEqual([up(60, 3), up(60, 5)], [[4.5, 0.18], [-3, -0.12]]);
    assert.ok(got.layers.every((/** @type {any} */ x) => x.sections.every((/** @type {any} */ y, /** @type {number} */ i) => y.outline.length === 6 && y.distance === top.sections[i].distance)), 'the same corners in every section');
    // The wearing course: its width times its thickness, and the sides' triangles are small.
    assert.ok(Math.abs(top.volume - 0.05 * (20 * 6 + 20 * 6.75 + 20 * 7.5)) < 0.35, String(top.volume));
    // One number for the width and the fall where they hold all along, none where they change (P-2197).
    assert.deepEqual([same.steady, got.steady, varying.layersOf(events, Object.assign({}, HOW, { from: 0, to: 15 })).steady, varying.layersOf(events, Object.assign({}, HOW, { from: 45, to: 60 })).steady], [{ width: 6, slope: 0.025 }, { width: null, slope: null }, { width: 6, slope: 0.025 }, { width: 7.5, slope: 0.04 }]);
    // A stretch of its own, and a change at its very end that is not drawn as a corner there.
    const part = varying.layersOf(events, Object.assign({}, HOW, { from: 25, to: 30 })).layers[0].sections; assert.deepEqual([part[0].distance, part[part.length - 1].distance], [25, 30]); assert.ok(part[part.length - 1].outline[3][1] < 0, 'the fall before the change');
    // What cannot be drawn says why and where.
    const no = (/** @type {any[]} */ e, /** @type {any} */ more) => { const x = varying.layersOf(e, Object.assign({}, HOW, more)); return [x.error, x.distance, x.layers.length]; };
    assert.deepEqual(no([ev('width', 0, 'LEFT', 3), ev('width', 20, 'LEFT', 4)], {}), ['unsaid', 20, 0]);
    assert.deepEqual(no([ev('width', 0, 'LEFT', 3), ev('width', 20, 'LEFT', 0, 'LINEAR')], {}), ['flat', 20, 0]);
    return 'ok';
  }, 60000);

  test('core 1.113.0: sections along a line as a step, checked and in words', async (assert) => {
    await ready(); const w = D.require('ai/write-tools'); const cs = w.create('core1113'); const { t } = D.require('ui/i18n');
    const box = (/** @type {number} */ left) => [[-3, -0.05], [left, -0.05], [left, 0], [-3, 0]];
    const step = (/** @type {any} */ sections, /** @type {any} */ along = {}, /** @type {any} */ shape = {}) => w.call(cs, 'create_element', { storey: 'Plan 1', ifc_class: 'IfcCourse', predefined_type: 'PAVEMENT', object_type: null, name: null, at: null, z: null, rotation: null,
      shape: Object.assign({ profile: 'polygon', x: null, y: null, radius: null, outline: null, depth: null, along: null, alignment: Object.assign({ id: 'Väg 1', from: null, to: null, offset_lateral: null, offset_vertical: null, follow: 'profile', sections }, along) }, shape) });
    const list = [{ distance: 0, outline: box(3) }, { distance: 40, outline: box(4) }]; const out = step(list); assert.ok(out.ok, out.error || '');
    assert.deepEqual([cs.ops[0].shape.outline, cs.ops[0].shape.alignment.sections], [null, list]);
    const said = w.describe(cs.ops[0]); assert.ok(said.includes(t('ai.change.along.sections', { n: 2, from: '0', to: '40' })), said); assert.ok(!/ai\.change|undefined|NaN|\{/.test(said), said);
    for (const [args, words] of /** @type {[any[], string][]} */ ([[[list.slice(0, 1)], '2 to 500'], [[list, { to: 30 }], 'leave from and to null'], [[list, {}, { outline: box(3) }], 'leave shape.outline null'], [[list, {}, { profile: 'rectangle', x: 1, y: 1 }], 'give shape.profile polygon'],
      [[[list[0], { distance: 0.005, outline: box(4) }]], 'at least 0.01 m'], [[[list[0], { distance: 40, outline: box(4).slice(0, 3) }]], 'has 3 corners and the first one 4'], [[[list[0], { distance: 40 }]], 'at least three']])) {
      const error = String(step(...args).error); assert.ok(error.includes(words), `${words}: ${error}`);
    }
    assert.equal(cs.ops.length, 1, 'nothing refused was added');
    return 'ok';
  }, 60000);

  test('core 1.113.0: Svep längs linje draws a road after the events of its line', async (assert) => {
    await ready(); const w = D.require('ai/write-tools'); const cs = w.create('varies'); const { t } = D.require('ui/i18n'); assert.ok(!w.call(cs, 'create_alignment', LINE).error);
    const width = [{ distance: 0, side: 'BOTH', value: 3, transition: null }, { distance: 40, side: 'LEFT', value: 5, transition: 'LINEAR' }];
    const made = w.call(cs, 'set_line_events', { id: 'new-1', width, superelevation: null, edges: null }); assert.ok(made.ok, made.error || '');
    const s = /** @type {any} */ ({ tool: 'sweep', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const none = () => document.createElement('span');
    const add = (/** @type {string} */ name, /** @type {any} */ args) => { const out = w.call(cs, name, args); if (out.error) s.error = out.error; return !out.error; };
    const addAll = (/** @type {any[]} */ list) => { const refs = /** @type {any[]} */ ([]); return list.every((x) => { const ok = add(x.tool, typeof x.args === 'function' ? x.args(refs) : x.args); if (ok) refs.push(cs.ops[cs.ops.length - 1].ref || null); return ok; }); };
    const kit = { s, options: { schema: () => 'IFC4X3_ADD2', ops: () => cs.ops, marked: () => [] }, add, addAll, storeyArg: () => 'Plan 1', render() {}, toModel: (/** @type {number[]} */ p) => p, fromModel: (/** @type {number[]} */ p) => p, num: none, optionalNumber: none, textField: none };
    const tools = D.require('ui/bearbeta/line-tools').create(kit); const { sweep, state } = tools; const o = state.sweep;
    const field = (/** @type {string} */ key) => { const el = document.createElement('div'); el.append(...sweep.fields().filter(Boolean)); return el.querySelector(`[data-model-tools-build="sweep.${key}"]`); };
    Object.assign(o, { kind: 'rail' }); assert.equal(field('varies'), null, 'a rail has no width to follow');
    Object.assign(o, { kind: 'road', width: 6, top: 0, left: 0, both: false, name: '' }); const box = /** @type {any} */ (field('varies')); assert.ok(box, 'the choice is there when the line has events'); assert.ok(field('both'));
    box.checked = true; box.dispatchEvent(new Event('change')); assert.equal(o.varies, true); assert.equal(field('both'), null, 'the line says where the road lies');
    assert.ok(String(/** @type {any} */ (field('volumes')).textContent).startsWith(t('model.edit.sweep.varies.volumes', { list: '' }).slice(0, 10)));
    const n = cs.ops.length; sweep.place([10, 0]); sweep.place([50, 0]); assert.equal(s.error, ''); const own = cs.ops.slice(n);
    const parts = own.filter((/** @type {any} */ x) => x.tool === 'create_element'); assert.equal(parts.length, 3);
    for (const p of parts) assert.deepEqual([p.shape.outline, p.shape.alignment.from, p.shape.alignment.to, p.shape.alignment.sections.map((/** @type {any} */ x) => x.distance)], [null, null, null, [10, 40, 50]]);
    assert.deepEqual([parts[0].shape.alignment.sections[0].outline[3][0], parts[0].shape.alignment.sections[2].outline[3][0]], [3.5, 5]);
    const props = own.filter((/** @type {any} */ x) => x.tool === 'set_properties'); assert.deepEqual(Object.keys(props[props.length - 1].properties), ['NominalThickness', 'StructuralSlope'], 'the fall holds all along, the width does not');
    // The band in the plan is as wide as the road is there: to the left of a line that runs along x.
    const [band] = /** @type {any[]} */ (tools.draftOf(parts[0], (/** @type {number[]} */ p) => p)); const ys = band.outline.filter((/** @type {number[]} */ p) => p[0] < 10.01).map((/** @type {number[]} */ p) => p[1]); assert.ok(Math.max(...ys) > 3.5 && Math.max(...ys) < 3.7, String(ys));
    // An event that does not say how it is come to is told of, and nothing is added.
    cs.ops.find((/** @type {any} */ x) => x.tool === 'set_line_events').width[1].transition = null; const before = cs.ops.length; s.error = ''; sweep.place([10, 0]); sweep.place([50, 0]);
    assert.equal(s.error, t('model.edit.sweep.varies.unsaid', { d: '40' })); assert.equal(cs.ops.length, before);
    return 'ok';
  }, 60000);

  test('core 1.113.0: the engine draws the road as wide and as leaning as each section says', async (assert) => {
    await ready(); const { text } = D.require('tests/fixtures/varying-road-fixture'); const bytes = new TextEncoder().encode(text);
    const engine = D.require('engines/ifc'); const draw = await D.ensure(['draw', 'model'], () => D.require('viz/model-draw')); const out = await engine.meshes(bytes, {});
    // The core's own GrossVolume of each layer, round the bend too.
    for (const [name, want] of /** @type {[string, number][]} */ ([['wearing', 33.811], ['base', 106.008], ['subbase', 316.224]])) {
      const id = Number(/** @type {any} */ (new RegExp(`#(\\d+)=IFCCOURSE\\([^\\n]*'${name}'`).exec(text))[1]); let volume = 0; let count = 0; let left = -Infinity;
      for (let k = 0; k < out.ranges.length; k += 4) if (out.ranges[k] === id) {
        const b = out.batches[out.ranges[k + 1]];
        for (let i = out.ranges[k + 2]; i < out.ranges[k + 2] + out.ranges[k + 3]; i += 3) {
          const [p, q, u] = [0, 1, 2].map((m) => { const j = b.index[i + m] * 3; return draw.toIfc(out.coordination, [b.positions[j], b.positions[j + 1], b.positions[j + 2]]); });
          volume += (p[0] * (q[1] * u[2] - q[2] * u[1]) - p[1] * (q[0] * u[2] - q[2] * u[0]) + p[2] * (q[0] * u[1] - q[1] * u[0])) / 6; count += 1;
          for (const v of [p, q, u]) if (v[0] > 41 && v[0] < 59) left = Math.max(left, v[1]);
        }
      }
      assert.ok(count > 100 && Math.abs(Math.abs(volume) - want) < want * 0.002, `${name}: ${volume} m³ of ${want}`);
      if (name === 'wearing') assert.ok(left > 4 && left < 4.1, `4 m to the left of the line after 40 m: ${left}`);
    }
    return 'ok';
  }, 60000);
})();

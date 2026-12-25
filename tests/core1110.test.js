// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of core 1.110.0 (catalogue 1.95.0, Väg 17): a marking on a road (create_surface_feature) as a step and in words, its faces along a
 * line and in an area drawn, the tool Vägmarkering, and that the engine draws one.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (/** @type {number} */ a, /** @type {number} */ b, d = 1e-3) => Math.abs(a - b) <= d;
  const ready = () => D.ensure(['ai', 'bearbeta', 'step'], () => null);
  const FACE = [[0, 0, 0], [3, 0, 0], [3, 0.1, 0], [0, 0.1, 0]];
  const LINE = { name: 'Väg 1', description: null, start: [0, 0], direction: 0, horizontal: [{ type: 'line', length: 60, start_radius: null, end_radius: null }, { type: 'arc', length: 60, start_radius: 80, end_radius: null }], start_height: 10, vertical: [{ type: 'gradient', length: 120, start_gradient: 0.02, end_gradient: null }], cant: null, rail_head_distance: null, start_station: null };
  /** A road 7 m wide along a line, 2.5 % down to both sides, as triangles with an underside. @param {any} line */
  function roadOf(line) {
    const pts = /** @type {number[][]} */ ([]); const out = /** @type {number[]} */ ([]); const n = 240;
    for (let i = 0; i <= n; i++) {
      const d = i * line.length / n; const p = line.at(d); const [a, b] = [line.at(Math.max(0, d - 0.01)), line.at(Math.min(line.length, d + 0.01))]; const l = Math.hypot(b.x - a.x, b.y - a.y);
      for (const [k, dz] of [[-3.5, -0.0875], [0, 0], [3.5, -0.0875], [-3.5, -0.3], [0, -0.3], [3.5, -0.3]]) pts.push([p.x - (b.y - a.y) / l * k, p.y + (b.x - a.x) / l * k, p.z + dz]);
      if (i) for (const k of [0, 1, 3, 4]) { const [q, r] = [(i - 1) * 6 + k, i * 6 + k]; for (const j of [q, r, r + 1, q, r + 1, q + 1]) out.push(...pts[j]); }
    }
    return out;
  }

  test('core 1.110.0: a marking on an element as a step, checked and in words', async (assert) => {
    await ready(); const w = D.require('ai/write-tools'); const cs = w.create('core1110'); const { t } = D.require('ui/i18n');
    const step = (/** @type {any} */ args) => w.call(cs, 'create_surface_feature', Object.assign({ name: 'Mittlinje', element: 12, kind: 'LINEMARKING', faces: [FACE], length: null, object_type: null, description: null }, args));
    const out = step({ kind: 'linemarking', length: 3 }); assert.ok(out.ok, out.error || '');
    assert.deepEqual([cs.ops[0].kind, cs.ops[0].element, cs.ops[0].faces, cs.ops[0].length, cs.ops[0].ref], ['LINEMARKING', 12, [FACE], 3, 'new-1']);
    const said = w.describe(cs.ops[0]); for (const part of ['Mittlinje', t('model.edit.roadmark.kind.LINEMARKING').toLowerCase(), '#12']) assert.ok(said.includes(part), `${part}: ${said}`);
    assert.ok(!/ai\.change|undefined|\{/.test(said), said);
    assert.ok(step({ kind: 'USERDEFINED', object_type: 'Yta för buss' }).ok); assert.ok(w.describe(cs.ops[1]).includes('Yta för buss'), 'a kind of one\'s own by its name');
    for (const [args, words] of /** @type {[any, string][]} */ ([[{ name: ' ' }, 'needs a name'], [{ element: null }, 'element is required'], [{ kind: 'STRIPE' }, 'kind must be'], [{ kind: 'USERDEFINED' }, 'needs object_type'], [{ faces: [] }, 'faces is a list'],
      [{ faces: [FACE.slice(0, 2)] }, 'face 1 must be 3'], [{ faces: [FACE, [[0, 0], [1, 0], [1, 1]]] }, 'face 2 must have corners'], [{ length: 0 }, 'length must be']])) {
      const error = String(step(args).error); assert.ok(error.includes(words), `${words}: ${error}`);
    }
    assert.equal(cs.ops.length, 2, 'nothing refused was added');
    const { wordsOf } = D.require('ai/core-words');
    assert.equal(wordsOf('the corners of face 3 do not lie in one plane: one is 0.01 m off; divide it into triangles'), t('core.err.feature.bent', { n: '3', value: D.require('ui/i18n').formatNumber(0.01) }));
    assert.equal(wordsOf('create_surface_feature needs IFC 4.3: IFC4 has no markings that adhere to an element'), t('core.err.feature.schema', { schema: 'IFC4' }));
    return 'ok';
  }, 60000);

  test('core 1.110.0: dashes along a line lie on the road\'s own surface, through its curve and crossfall, and nothing is painted outside it', async (assert) => {
    await ready(); const R = D.require('data/road-marking'); const line = D.require('data/alignment-draft').lineOf(Object.assign({ referents: [], events: [], edges: [] }, LINE, { cant: [] }));
    const mesh = R.meshOf(roadOf(line)); const height = D.require('data/road-masses').groundOf([mesh]); const middle = () => 0;
    const dashes = /** @type {any} */ (R.alongLine(line, { from: 0, to: 120, width: 0.1, dash: 3, gap: 9, left: middle }, height));
    assert.deepEqual([dashes.parts, dashes.length], [10, 30], '3 m and 9 m over 120 m are ten dashes'); assert.ok(near(dashes.area, 3, 0.005), String(dashes.area));
    const whole = /** @type {any} */ (R.alongLine(line, { from: 0, to: 120, width: 0.1, dash: null, gap: null, left: () => 3.2 }, height));
    assert.ok(whole.faces.length > 20, 'divided in the curve'); for (const [x, y, z] of whole.faces.flat()) assert.ok(near(z, height(x, y), 1e-4), 'every corner lies on the surface');
    assert.ok(near(whole.area, 0.1 * (60 + 60 * (80 - 3.2) / 80), 0.01), String(whole.area));
    assert.deepEqual(R.alongLine(line, { from: 0, to: 120, width: 0.1, dash: null, gap: null, left: (/** @type {number} */ d) => (d < 50 ? 0 : 3.6) }, height).error, 'outside');
    // A road made along the whole line ends within its rounding of it, and is painted to its very ends; one that begins a metre in is not (G748).
    const short = (/** @type {number} */ by) => (/** @type {number} */ x, /** @type {number} */ y) => (x < by ? null : height(x, y)); const all = { from: 0, to: 120, width: 0.1, dash: null, gap: null, left: middle };
    const ends = /** @type {any} */ (R.alongLine(line, all, short(0.0006))); assert.ok(!ends.error && near(ends.area, 12, 0.02), JSON.stringify([ends.error, ends.area]));
    assert.ok(ends.faces.flat().some((/** @type {number[]} */ p) => near(p[0], 0, 1e-6)), 'to the very end'); assert.equal(R.alongLine(line, all, short(1)).error, 'outside');
    assert.deepEqual(R.stretches(0, 13, 3, 9), [[0, 3], [12, 13]], 'the last dash is cut where the stretch ends');
    // An area drawn on one side of the crown is one face; over it, it is divided there.
    const stop = /** @type {any} */ (R.inRing([[5, 0.5], [5.5, 0.5], [5.5, 3], [5, 3]], height, mesh)); assert.deepEqual([stop.faces.length, near(stop.area, 1.25, 0.005)], [1, true]);
    const over = /** @type {any} */ (R.inRing([[5, -1], [8, -1], [8, 1], [5, 1]], height, mesh)); assert.ok(over.faces.length > 1 && near(over.area, 6, 0.02), String(over.area));
    assert.deepEqual([R.inRing([[5, 1], [8, 1], [8, 5], [5, 5]], height, mesh).error, R.inRing([[5, 1], [8, 1]], height, mesh).error], ['outside', 'none']);
    // What is drawn of a marking before it is made is its outline, not the pieces it lies in.
    const sizes = (/** @type {number[][][]} */ faces) => R.edgesOf(faces).map((/** @type {any[]} */ r) => r.length).sort();
    assert.deepEqual(sizes([[[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 1], [0, 1]]]), [4], 'two triangles are one square, whichever way they turn'); assert.deepEqual(sizes([[[0, 0], [1, 0], [1, 1]], [[0, 0], [0, 1], [1, 1]]]), [4]);
    assert.deepEqual(sizes([[[0, 0], [1, 0], [1, 1]], [[5, 0], [6, 0], [6, 1], [5, 1]]]), [3, 4], 'separate pieces are separate');
    const at = (/** @type {number} */ x, /** @type {number} */ y) => [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]]; const frame = [0, 1, 2].flatMap((x) => [0, 1, 2].filter((y) => x !== 1 || y !== 1).map((y) => at(x, y)));
    assert.deepEqual(sizes(frame), [12, 4], 'a hole has an edge of its own'); assert.equal(sizes(dashes.faces).length, 10, 'a dash is one outline');
    return 'ok';
  }, 60000);

  test('core 1.110.0: Vägmarkering paints on what is marked, between two clicks on a line or corner by corner, with its colour, and says why it cannot', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const w = D.require('ai/write-tools'); const cs = w.create('roadmark'); assert.ok(!w.call(cs, 'create_alignment', LINE).error);
    let marked = /** @type {any[]} */ ([]); const s = /** @type {any} */ ({ tool: 'roadmark', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const none = () => document.createElement('span');
    const corners = roadOf(D.require('data/alignment-draft').lineOf(Object.assign({ referents: [], events: [], edges: [] }, LINE, { cant: [] })));
    const options = /** @type {any} */ ({ schema: () => 'IFC4X3_ADD2', ops: () => cs.ops, marked: () => marked, volume: async (/** @type {number} */ id) => (id === 7 ? corners : null) });
    const add = (/** @type {string} */ name, /** @type {any} */ args) => { const out = w.call(cs, name, args); if (out.error) s.error = out.error; return !out.error; };
    const addAll = (/** @type {any[]} */ list) => { const refs = /** @type {any[]} */ ([]); return list.every((x) => { const ok = add(x.tool, typeof x.args === 'function' ? x.args(refs) : x.args); if (ok) refs.push(cs.ops[cs.ops.length - 1].ref); return ok; }); };
    const kit = { s, options, add, addAll, storeyArg: () => null, render() {}, toModel: (/** @type {number[]} */ p) => p, fromModel: (/** @type {number[]} */ p) => p, num: none, optionalNumber: none, textField: none };
    const { roadmark: tool, state, draftOf } = D.require('ui/bearbeta/line-tools').create(kit); const o = state.roadmark; const read = () => new Promise((r) => { setTimeout(r, 30); });
    tool.place([0, 0]); assert.equal(s.error, t('model.edit.roadmark.nomarked'));
    marked = [9]; tool.fields(); await read(); s.error = ''; tool.place([0, 0]); assert.equal(s.error, t('model.edit.roadmark.noface'));
    marked = [7]; tool.fields(); s.error = ''; tool.place([0, 0]); assert.equal(s.error, t('model.edit.roadmark.reading')); await read(); s.error = '';
    o.dash = '3'; tool.place([0, 1]); tool.place([48, -1]); assert.deepEqual([s.error, cs.ops.length], [t('model.edit.roadmark.wrong.dashes'), 1]);
    s.error = ''; o.gap = '9'; s.hover = [48, -1]; assert.equal(tool.sketch().length, 1 + 4 + 1, 'the line, the dashes as they will be and the measure'); tool.place([48, -1]);
    assert.equal(s.error, ''); assert.deepEqual(cs.ops.slice(1).map((/** @type {any} */ x) => x.tool), ['create_surface_feature', 'assign', 'set_material_style', 'set_properties']);
    const [mark, , , props] = cs.ops.slice(1); assert.deepEqual([mark.element, mark.kind, mark.faces.length, mark.length, mark.name], [7, 'LINEMARKING', 4, 12, t('model.edit.roadmark.kind.LINEMARKING')]);
    assert.deepEqual([props.pset, props.ids, cs.ops[2].ids], ['Pset_RoadMarkingCommon', [mark.ref], [mark.ref]]); assert.equal(draftOf(mark, (/** @type {number[]} */ p) => p).length, 4, 'seen in the plan before the preview');
    // A second one uses the material there is; beside the edge only where the line has a width.
    tool.leave(); o.dash = ''; o.gap = ''; o.beside = 'RIGHT'; tool.place([10, 0]); tool.place([20, 0]); assert.equal(s.error, t('model.edit.roadmark.wrong.noedge'));
    s.error = ''; assert.ok(!w.call(cs, 'set_line_events', { id: 'Väg 1', superelevation: null, width: [{ distance: 0, side: 'RIGHT', value: 3.5 }], edges: null }).error); o.left = 0.25; let n = cs.ops.length; tool.place([20, 0]);
    assert.deepEqual([s.error, cs.ops.slice(n).map((/** @type {any} */ x) => x.tool)], ['', ['create_surface_feature', 'assign', 'set_properties']]); assert.ok(near(cs.ops[n].faces[0][0][1], -3.3), JSON.stringify(cs.ops[n].faces[0]));
    // An arrow drawn corner by corner, the first corner once more at the end.
    Object.assign(o, { way: 'drawn', colour: 'none', name: 'Pil' }); n = cs.ops.length; for (const p of [[30, 1], [32, 1], [32, 0.8], [33, 1.1], [32, 1.4], [32, 1.2], [30, 1.2], [30, 1]]) tool.place(p);
    assert.deepEqual([s.error, s.chain.length, cs.ops.length - n, cs.ops[n].kind, cs.ops[n].name, cs.ops[n].faces.length, cs.ops[n].length], ['', 0, 1, 'SYMBOLMARKING', 'Pil', 1, null]);
    for (const p of [[30, 1], [32, 1], [32, 9], [30, 1]]) tool.place(p); assert.equal(s.error, t('model.edit.roadmark.wrong.outside'), 'nothing is guessed beside the road'); assert.equal(cs.ops.length, n + 1);
    return 'ok';
  }, 60000);

  test('core 1.110.0: the engine draws a marking on its slab where the file says', async (assert) => {
    await ready(); const { text } = D.require('tests/fixtures/road-marking-fixture'); const bytes = new TextEncoder().encode(text);
    const id = Number(/#(\d+)=IFCSURFACEFEATURE\(/.exec(text)[1]);
    const engine = D.require('engines/ifc'); const draw = D.require('viz/model-draw'); const out = await engine.meshes(bytes, {});
    let area = 0; let low = Infinity; let high = -Infinity;
    for (let k = 0; k < out.ranges.length; k += 4) if (out.ranges[k] === id) {
      const b = out.batches[out.ranges[k + 1]];
      for (let i = out.ranges[k + 2]; i < out.ranges[k + 2] + out.ranges[k + 3]; i += 3) {
        const [p, q, u] = [0, 1, 2].map((m) => { const j = b.index[i + m] * 3; return draw.toIfc(out.coordination, [b.positions[j], b.positions[j + 1], b.positions[j + 2]]); });
        area += Math.abs((q[0] - p[0]) * (u[1] - p[1]) - (u[0] - p[0]) * (q[1] - p[1])) / 2; for (const v of [p, q, u]) { low = Math.min(low, v[2]); high = Math.max(high, v[2]); }
      }
    }
    assert.ok(near(area, 0.9, 0.005), `three dashes of 3 by 0.1 m: ${area}`); assert.ok(near(low, 0.1) && near(high, 0.1), `on the slab: ${low}–${high}`);
    return 'ok';
  }, 60000);
})();

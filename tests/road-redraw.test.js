// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a road drawn anew after its line (P-2203, P-2206): its layers, kerbs, signs and markings by the widths, the crossfalls and
 * the course the line has got (data/road-redraw), what the file says lies along the line (data/ifc-details `followers`), and the tool.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => D.ensure(['ai', 'bearbeta', 'step', 'road'], () => null);
  const LINE = { name: 'Väg 1', description: null, start: [0, 0], direction: 0, horizontal: [{ type: 'line', length: 60, start_radius: null, end_radius: null }], start_height: 10, vertical: [{ type: 'gradient', length: null, start_gradient: 0.01, end_gradient: null }], cant: null, rail_head_distance: null, start_station: null };
  const HOW = { width: 6, layers: { wearing: 0.05, base: 0.15, subbase: 0.4 }, fall: 0.025, way: 'both', side: 1.5, from: 0, to: 60 };
  const ev = (/** @type {string} */ kind, /** @type {number} */ distance, /** @type {string} */ side, /** @type {number} */ value, /** @type {string|null} */ transition = null) => ({ kind, distance, side, value, transition });
  const line = (/** @type {any} */ more = {}) => D.require('data/alignment-draft').lineOf(Object.assign({ referents: [], events: [], edges: [] }, LINE, more));
  /** The road of the form as the file has it, two kerbs' worth of things beside it. */
  function things(/** @type {any} */ how = HOW) {
    const swept = D.require('data/road-body').layersOf(how).map((/** @type {any} */ x, /** @type {number} */ i) => ({ id: 11 + i, cls: 'IfcCourse', name: x.layer, off: [0, 0], sections: [0, 60].map((at) => ({ at, points: x.outline })) }));
    swept.push({ id: 20, cls: 'IfcKerb', name: 'Kerb', off: [3.075, -0.075], sections: [0, 60].map((at) => ({ at, points: [[3, -0.255], [3.15, -0.255], [3.15, 0.045], [3, 0.045]] })) });
    return { swept, left: [], placed: [10, 20, 30].map((distance, i) => ({ id: 30 + i, name: 'Post', distance, lateral: 4, vertical: 0, rotation: 0, follow: 'plan' })).concat([{ id: 40, name: 'Sign', distance: 50, lateral: -4, vertical: 0, rotation: 90, follow: 'plan' }]),
      pavements: [{ id: 9, name: 'Road', courses: [11, 12, 13], width: 6, slope: 0.025 }], features: [], junctions: [] };
  }
  const o = (/** @type {any} */ more) => Object.assign({ ref: 'Väg 1', was: line(), now: line(), before: [], events: [], things: things() }, more);
  const close = (/** @type {any} */ a, /** @type {any} */ b, d = 1e-5) => a.length === b.length && a.every((/** @type {number[]} */ p, /** @type {number} */ i) => p.every((v, k) => Math.abs(v - b[i][k]) <= d));

  test('road redraw: the surface is read from the road and nothing is done when nothing has changed', async (assert) => {
    await ready(); const R = D.require('data/road-redraw'); const top = things().swept[0].sections[0].points;
    const near = (/** @type {any} */ x, /** @type {number} */ base, /** @type {number[]} */ v) => Math.abs(x.base - base) + Math.abs(x.left.w - v[0]) + Math.abs(x.left.fall - v[1]) + Math.abs(x.right.w - v[2]) + Math.abs(x.right.fall - v[3]) < 1e-6;
    assert.ok(near(R.surfaceOf(top), 0, [3, 0.025, 3, 0.025]), JSON.stringify(R.surfaceOf(top)));
    assert.ok(near(R.surfaceOf(top.slice().reverse()), 0, [3, 0.025, 3, 0.025]), 'the other way round');
    // One that leans all to the right, without a corner on the line.
    assert.ok(near(R.surfaceOf([[-3.2, -0.2], [3.1, 0], [3, 0.075], [-3, -0.075]]), 0, [3, -0.025, 3, 0.025]));
    assert.equal(R.surfaceOf([[1, 0], [2, 0], [2, 1]]), null, 'a road that the line does not pass over');
    const got = R.plan(o({})); assert.deepEqual([got.steps, got.follows, got.stays, got.error], [[], [], [], '']);
    // Events that say what the road already is change nothing either, and one that does not say how the road comes there is not guessed.
    assert.deepEqual(R.plan(o({ events: [ev('width', 0, 'BOTH', 3), ev('superelevation', 0, 'LEFT', -0.025), ev('superelevation', 0, 'RIGHT', 0.025)] })).steps, []);
    const unsaid = R.plan(o({ events: [ev('width', 0, 'LEFT', 3), ev('width', 20, 'LEFT', 4)] })); assert.deepEqual([unsaid.error, unsaid.distance, unsaid.steps], ['unsaid', 20, []]);
    return 'ok';
  }, 60000);

  test('road redraw: a wider and leaning road is the one that Svep längs linje would draw', async (assert) => {
    await ready(); const R = D.require('data/road-redraw'); const varying = D.require('data/road-body-varying');
    const events = [ev('width', 20, 'LEFT', 3), ev('width', 40, 'LEFT', 4.5, 'LINEAR'), ev('superelevation', 0, 'LEFT', -0.025), ev('superelevation', 30, 'LEFT', 0.04, 'CONST'), ev('superelevation', 0, 'RIGHT', 0.025), ev('superelevation', 30, 'RIGHT', 0.04, 'CONST')];
    const got = R.plan(o({ events })); const right = varying.layersOf(events, HOW).layers; const of = (/** @type {any} */ id) => got.steps.find((x) => x.tool === 'edit_sections' && x.args.id === id).args.sections;
    right.forEach((/** @type {any} */ x, /** @type {number} */ i) => { const mine = of(11 + i); assert.deepEqual(mine.map((/** @type {any} */ y) => y.distance), x.sections.map((/** @type {any} */ y) => y.distance), x.layer); mine.forEach((/** @type {any} */ y, /** @type {number} */ k) => assert.ok(close(y.outline, x.sections[k].outline), `${x.layer} at ${y.distance}: ${JSON.stringify(y.outline)} for ${JSON.stringify(x.sections[k].outline)}`)); });
    // The kerb goes out with the edge and up with it, against its own offsets.
    const kerb = of(20); const last = kerb[kerb.length - 1]; assert.ok(close([last.outline[3]], [[4.5 - 3.075, 0.045 + 0.075 + 0.075 + 0.18]]), JSON.stringify(last)); assert.ok(close(kerb[0].outline, [[-0.075, -0.18], [0.075, -0.18], [0.075, 0.12], [-0.075, 0.12]]), JSON.stringify(kerb[0]));
    // The post before the change stays, the others move each as much as the edge there; the sign keeps its turn.
    const moved = got.steps.filter((x) => x.tool === 'place_along').map((x) => [x.args.ids, x.args.offset_lateral, x.args.offset_vertical, x.args.rotation]);
    assert.deepEqual(moved, [[[32], 4.75, 0.225, null], [[40], -4, -0.045, 90]]);
    assert.deepEqual(got.steps.filter((x) => x.tool === 'remove_properties').map((x) => x.args), [{ ids: [9], pset: 'Pset_PavementCommon', properties: ['NominalWidth', 'StructuralSlope'], confirm: true }]);
    // The same width all along says the number, and a row of posts goes as one step.
    const even = R.plan(o({ events: [ev('width', 0, 'LEFT', 4)] })); assert.deepEqual(even.steps.filter((x) => x.tool === 'set_properties')[0].args.properties, [{ name: 'NominalWidth', value: 7 }]);
    const row = even.steps.find((x) => x.tool === 'place_along').args; assert.deepEqual([row.ids, row.distance, row.spacing, row.offset_lateral, row.offset_vertical], [[30, 31, 32], 10, 10, 5, -0.025]);
    assert.equal(even.steps.find((x) => x.tool === 'edit_sections').args.sections.length, 2, 'two sections are enough');
    return 'ok';
  }, 60000);

  test('road redraw: a flat road gets a crown, and what is drawn, cut or taken away is left', async (assert) => {
    await ready(); const R = D.require('data/road-redraw'); const flat = things(Object.assign({}, HOW, { way: 'none' })); assert.equal(flat.swept[0].sections[0].points.length, 4);
    const events = [ev('superelevation', 0, 'LEFT', -0.025), ev('superelevation', 0, 'RIGHT', 0.025)]; const got = R.plan(o({ events, things: flat })); const top = got.steps[0].args.sections[0].outline;
    assert.equal(top.length, 6, JSON.stringify(top)); assert.ok(top.some((/** @type {number[]} */ p) => p[0] === 0 && p[1] === 0) && top.some((/** @type {number[]} */ p) => p[0] === 3 && p[1] === -0.075), JSON.stringify(top));
    const some = R.plan(o({ events, things: flat, done: new Set(['11']), cut: new Set(['12']), gone: new Set(['13', '20']) }));
    assert.deepEqual([some.steps.filter((x) => x.tool === 'edit_sections').length, some.stays.map((x) => [x.why, x.id])], [0, [['cut', 12]]]);
    // A side that would never reach the ground under it.
    assert.deepEqual(R.plan(o({ events: [ev('superelevation', 0, 'LEFT', -0.8)] })).stays[0].why, 'flat');
    const none = R.plan(o({ events, things: Object.assign(things(), { swept: things().swept.slice(3) }) })); assert.deepEqual([none.steps, none.stays.map((x) => x.why)], [[], ['apart']]);
    return 'ok';
  }, 60000);

  test('road redraw: markings are painted where the line and the surface have come to lie', async (assert) => {
    await ready(); const R = D.require('data/road-redraw'); const M = D.require('data/road-marking'); const was = line();
    const height = (/** @type {number} */ x, /** @type {number} */ y) => 10 + x * 0.01 - Math.abs(y) * 0.025;
    const edge = M.alongLine(was, { from: 0, to: 60, width: 0.1, dash: null, gap: null, left: () => 2.8 }, height); const stop = [[[50, 0.2, height(50, 0.2)], [50.3, 0.2, height(50.3, 0.2)], [50.3, 2.6, height(50.3, 2.6)], [50, 2.6, height(50, 2.6)]]];
    const sign = [[[30, 1, height(30, 1)], [31, 1, height(31, 1)], [31, 2, height(31, 2)], [30, 2, height(30, 2)]]];
    const features = [{ id: 51, name: 'Edge', kind: 'LINEMARKING', length: 60, faces: edge.faces }, { id: 52, name: 'Stop', kind: 'PAVEMENTSURFACEMARKING', length: 0.3, faces: stop }, { id: 53, name: 'Arrow', kind: 'SYMBOLMARKING', length: null, faces: sign }, { id: 54, name: 'Other', kind: 'LINEMARKING', length: null, faces: null }, { id: 55, name: 'Far', kind: 'LINEMARKING', length: 2, faces: [[[1, 9, 10], [3, 9, 10], [3, 9.1, 10]]] }];
    const list = (/** @type {any} */ got) => new Map(got.steps.filter((/** @type {any} */ x) => x.tool === 'edit_surface_feature').map((/** @type {any} */ x) => [x.args.id, x.args]));
    // Two metres wider: the edge line follows the edge, the stop line is stretched, the arrow nearer the line stays.
    const wide = R.plan(o({ things: Object.assign(things(), { features }), events: [ev('width', 0, 'LEFT', 5)] })); const got = list(wide); const span = (/** @type {any} */ x) => { const l = x.faces.flat().map((/** @type {number[]} */ p) => p[1]); return [Math.min(...l), Math.max(...l)].map((v) => Math.round(v * 1000) / 1000); };
    assert.deepEqual([span(got.get(51)), span(got.get(52)), got.has(53)], [[4.75, 4.85], [0.333, 4.333], false]);
    assert.deepEqual([got.get(51).length, got.get(52).length], [60, null]); assert.ok(Array.from(got.values()).every((/** @type {any} */ x) => x.faces.flat().every((/** @type {number[]} */ p) => Math.abs(p[2] - height(p[0], p[1])) < 1e-3)), 'on the surface');
    assert.deepEqual(wide.stays.map((x) => [x.id, x.why]), [[54, 'shape'], [55, 'off']]);
    // One nearer the edge moves with it, whole.
    const right = R.plan(o({ things: Object.assign(things(), { features: [Object.assign({}, features[2], { faces: [sign[0].map((p) => [p[0], p[1] + 0.6, height(p[0], p[1] + 0.6)])] })] }), events: [ev('width', 0, 'LEFT', 5), ev('superelevation', 0, 'LEFT', 0.02)] })); const x = list(right).get(53); assert.deepEqual(span(x), [3.6, 4.6]); assert.ok(x.faces.flat().every((/** @type {number[]} */ p) => Math.abs(p[2] - 10 - p[0] * 0.01 - p[1] * 0.02) < 1e-3), JSON.stringify(x.faces));
    // The line moved three metres north and a metre up: everything painted goes with it, and nothing else needs a step.
    const now = line({ start: [0, 3], start_height: 11 }); const moved = R.plan(o({ now, things: Object.assign(things(), { features: features.slice(0, 1), junctions: [{ name: 'Crossing', at: 5 }], turnouts: [{ id: 70, name: 'Turnout', at: 8 }] }) }));
    assert.deepEqual([moved.steps.map((x) => x.tool), moved.stays.map((x) => [x.why, x.distance])], [['edit_surface_feature'], [['junction', 5], ['turnout', 8]]]); const p = moved.steps[0].args.faces[0][0]; assert.ok(Math.abs(p[1] - edge.faces[0][0][1] - 3) < 1e-4 && Math.abs(p[2] - edge.faces[0][0][2] - 1) < 1e-4, String(p));
    return 'ok';
  }, 60000);

  test('road redraw: the file tells what lies along its line, and the tool lists it and draws it anew as one change', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const { text } = D.require('tests/fixtures/changed-road-fixture'); const bytes = async () => new TextEncoder().encode(text); const step = D.require('data/ifc-step'); const key = 'road-redraw:' + text.length;
    const { alignments } = await step.details('alignments', key, bytes); const [a] = alignments; const got = await step.details('followers', key, bytes, a.id);
    assert.deepEqual([got.swept.map((/** @type {any} */ x) => [x.cls, x.name, x.sections.length, x.off]), got.left, got.junctions, got.turnouts], [[['IfcCourse', 'wearing', 2, [0, 0]], ['IfcCourse', 'base', 2, [0, 0]], ['IfcCourse', 'subbase', 2, [0, 0]], ['IfcKerb', 'Kerb', 2, [3.075, -0.075]]], [], [], []]);
    assert.deepEqual(got.placed.map((/** @type {any} */ x) => [x.name, x.distance, x.lateral, x.vertical, x.rotation, x.follow]), [['Post 0', 40, 4, 0, 0, 'plan'], ['Post 1', 70, 4, 0, 0, 'plan'], ['Post 2', 50, -4, 0.1, 90, 'plan']]);
    assert.deepEqual(got.features.map((/** @type {any} */ x) => [x.name, x.kind, Math.round(x.length), x.faces.length]), [['Edge', 'LINEMARKING', 120, 40], ['Middle', 'LINEMARKING', 30, 15]]);
    assert.deepEqual(got.pavements.map((/** @type {any} */ x) => [x.name, x.courses, x.width, x.slope]), [['Road', got.swept.slice(0, 3).map((/** @type {any} */ x) => x.id), 6, 0.025]]);
    // The tool: the road is not as its line says, though no step has changed it.
    const s = /** @type {any} */ ({ tool: 'lineredraw', chain: [], drawn: [], hover: null, error: '', grid: 0 }); let ops = /** @type {any[]} */ ([]); const added = /** @type {any[]} */ ([]); const wait = { done: () => {} }; const drawn = new Promise((r) => { wait.done = () => r(null); });
    const options = { schema: () => 'IFC4X3_ADD2', ops: () => ops, marked: () => [], alongLine: () => ({ key, lines: async () => alignments, things: (/** @type {number} */ id) => step.details('followers', key, bytes, id) }) };
    const kit = { s, options, add: () => true, addAll: (/** @type {any[]} */ list) => { added.push(list); return true; }, storeyArg: () => null, render() { wait.done(); }, toModel: (/** @type {number[]} */ p) => p, fromModel: (/** @type {number[]} */ p) => p, num: () => null, optionalNumber: () => null, textField: () => null };
    const { lineredraw: tool } = D.require('ui/bearbeta/line-tools').create(kit); const said = () => tool.fields().map((/** @type {any} */ x) => x.textContent || '').join(' ');
    assert.ok(said().includes(t('model.edit.lineredraw.reading')), said()); await drawn;
    const now = said(); for (const word of ['Line', t('model.edit.lineredraw.follows'), 'wearing, base, subbase', 'Kerb', 'Post 0, Post 1, Post 2', 'Edge, Middle', t('model.edit.lineredraw.about')]) assert.ok(now.includes(word), `${word}: ${now}`);
    assert.ok(!now.includes(t('model.edit.lineredraw.stays')), now); assert.equal(tool.waits(), false, 'no step has changed the line'); assert.equal(tool.sketch().length, 2, 'the road\'s two edges');
    tool.end(); assert.equal(s.error, ''); assert.deepEqual(added.length, 1, 'all as one change'); const count = (/** @type {string} */ name) => added[0].filter((/** @type {any} */ x) => x.tool === name).length;
    assert.deepEqual([count('edit_sections'), count('place_along'), count('edit_surface_feature'), count('remove_properties')], [4, 3, 2, 1]);
    // Each step is taken by the write tools, and said in words.
    const w = D.require('ai/write-tools'); const cs = w.create('road-redraw'); for (const x of added[0]) { const out = w.call(cs, x.tool, x.args); assert.ok(!out.error, `${x.tool}: ${out.error}`); const words = w.describe(cs.ops[cs.ops.length - 1]); assert.ok(!/ai\.change|undefined|\{/.test(words), words); }
    // Once it is done there is nothing left, until the line is changed again: with a course of its own the markings go to where it has come.
    ops = added[0].map((/** @type {any} */ x) => Object.assign({ tool: x.tool }, x.args)); assert.ok(said().includes(t('model.edit.lineredraw.nothing')), said()); tool.end(); assert.equal(s.error, t('model.edit.lineredraw.nothing'));
    ops = Array.from({ length: 200 }, () => ({ tool: 'set_name' })); s.error = ''; tool.end(); assert.equal(s.error, t('model.edit.lineredraw.room', { n: '10', max: '200' })); assert.equal(added.length, 1, 'nothing fits');
    ops = added[0].map((/** @type {any} */ x) => Object.assign({ tool: x.tool }, x.args)).concat({ tool: 'edit_alignment', id: 'Line', start: [100, 60] }); assert.equal(tool.waits(), true); tool.end(); const edge = added[1].find((/** @type {any} */ x) => x.tool === 'edit_surface_feature').args.faces.flat(); const old = added[0].find((/** @type {any} */ x) => x.tool === 'edit_surface_feature').args.faces.flat();
    const low = (/** @type {number[][]} */ list) => Math.min(...list.map((p) => p[1])); assert.ok(Math.abs(low(edge) - low(old) - 10) < 0.01, `${low(edge)} ${low(old)}`);
    ops = [{ tool: 'set_line_events', id: 'Line', width: [{ distance: 0, side: 'LEFT', value: 3, transition: null }, { distance: 9, side: 'LEFT', value: 4, transition: null }], superelevation: null }]; assert.ok(said().includes(t('model.edit.lineredraw.why.unsaid', { d: '9' })), said());
    return 'ok';
  }, 60000);

  test('road redraw: Forma terrängen gives the ground under each section of a road that varies', async (assert) => {
    await ready(); const events = [ev('width', 0, 'BOTH', 3), ev('width', 40, 'LEFT', 5, 'LINEAR')]; const R = D.require('data/road-redraw'); const got = D.require('data/road-body-varying').layersOf(events, HOW);
    const ground = R.groundOf(got.layers, 0, 0.1); assert.deepEqual(ground.map((/** @type {any} */ y) => [y.distance, y.outline.length]), [[0, 3], [40, 3], [60, 3]]);
    for (const y of ground) { assert.ok(y.outline.every((/** @type {number[]} */ p, /** @type {number} */ i) => !i || p[0] > y.outline[i - 1][0]), 'from right to left'); assert.deepEqual(y.outline[1], [0, -0.5], 'under the line the layers\' thickness'); }
    // The tool gives them in place of one section, on the line's own terrain.
    const s = /** @type {any} */ ({ tool: 'sweep', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const added = /** @type {any[]} */ ([]); const none = () => document.createElement('span'); const op = Object.assign({ tool: 'create_alignment', ref: 'new-1' }, LINE);
    const width = events.map((x) => ({ distance: x.distance, side: x.side, value: x.value, transition: x.transition })); const ops = [op, { tool: 'set_line_events', id: 'new-1', width, superelevation: null, edges: null }];
    const kit = { s, options: { schema: () => 'IFC4X3_ADD2', ops: () => ops, marked: () => [], terrains: () => [{ id: 44, name: 'Terrain' }] }, add: () => true, addAll: (/** @type {any[]} */ list) => { added.push(...list); return true; }, storeyArg: () => null, render() {}, toModel: (/** @type {number[]} */ p) => p, fromModel: (/** @type {number[]} */ p) => p, num: none, optionalNumber: none, textField: none };
    const { sweep, state } = D.require('ui/bearbeta/line-tools').create(kit); Object.assign(state.sweep, { kind: 'road', width: 6, top: 0, left: 0, both: false, varies: true });
    const press = async () => { const el = document.createElement('div'); el.append(...sweep.fields().filter(Boolean)); const b = /** @type {any} */ (el.querySelector('[data-model-tools-build="sweep.grade"]')); assert.ok(b, 'the button is there'); b.click(); await new Promise((r) => setTimeout(r, 30)); };
    await press(); assert.equal(s.error, ''); const { args } = added[0]; assert.deepEqual([added.length, added[0].tool, args.id, args.alignment, args.section, args.sections.map((/** @type {any} */ y) => y.distance)], [1, 'grade_terrain', 44, 'new-1', null, [0, 40, 60]]);
    const w = D.require('ai/write-tools'); const cs = w.create('road-ground'); const out = w.call(cs, 'grade_terrain', Object.assign({}, args, { alignment: 'Väg 1' })); assert.ok(!out.error, String(out.error));
    state.sweep.varies = false; await press(); assert.deepEqual([added[1].args.section.length, added[1].args.sections], [3, undefined]);
    return 'ok';
  }, 60000);
})();

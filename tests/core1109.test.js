// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of core 1.109.0 (catalogue 1.94.0, Väg 18): where a road's crossfall and width change along its line (set_line_events) as a step,
 * in words, read from a file, with the edges they give, and in the line's dialog; and Linje i rummet, the tool of create_line.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const near = (/** @type {number} */ a, /** @type {number} */ b, d = 1e-3) => Math.abs(a - b) <= d;
  const ready = () => D.ensure(['ai', 'bearbeta', 'step'], () => null);
  const WIDTH = [{ distance: 0, side: 'BOTH', value: 3.5 }, { distance: 40, side: 'RIGHT', value: 4.5, transition: 'LINEAR' }];

  test('core 1.109.0: a road\'s crossfall, width and edges as a step, checked and in words', async (assert) => {
    await ready(); const w = D.require('ai/write-tools'); const cs = w.create('core1109'); const { t } = D.require('ui/i18n');
    const step = (/** @type {any} */ args) => w.call(cs, 'set_line_events', Object.assign({ id: 'Väg 1', superelevation: null, width: null, edges: null }, args));
    const out = step({ superelevation: [{ distance: 0, side: 'left', value: -0.025 }, { distance: 0, side: 'RIGHT', value: 0.025 }], width: WIDTH, edges: [{ side: 'RIGHT', name: 'Höger kant' }] }); assert.ok(out.ok, out.error || '');
    assert.deepEqual(w.toWheel(cs)[0], { tool: 'set_line_events', id: 'Väg 1', superelevation: [{ distance: 0, side: 'LEFT', value: -0.025 }, { distance: 0, side: 'RIGHT', value: 0.025 }], width: WIDTH, edges: [{ side: 'RIGHT', name: 'Höger kant' }] });
    const said = w.describe(cs.ops[0]); for (const part of ['Väg 1', 'Höger kant', t('ai.change.set_line_events.side.LEFT')]) assert.ok(said.includes(part), `${part}: ${said}`);
    assert.ok(!/ai\.change|undefined|\{/.test(said), said);
    assert.ok(step({ width: [], edges: [] }).ok, 'taken away'); assert.ok(w.describe(cs.ops[1]).includes(t('ai.change.set_line_events.edges.none')));
    const one = (/** @type {any} */ x) => [Object.assign({ distance: 0, side: 'LEFT', value: 0.02 }, x)];
    for (const [args, words] of /** @type {[any, string][]} */ ([[{}, 'give superelevation'], [{ width: one({ distance: -1 }) }, 'needs distance'], [{ width: one({ side: 'UP' }) }, 'side must be'], [{ width: one({ value: -1 }) }, 'at least 0'], [{ superelevation: one({ value: 2.5 }) }, 'a ratio'],
      [{ superelevation: one({ transition: 'CONST' }) }, 'transition'], [{ width: one({}).concat(one({ side: 'BOTH' })) }, 'for the same side'], [{ edges: [{ side: 'BOTH' }] }, "edge's side"], [{ id: null, width: [] }, 'id is required']])) {
      const error = String(step(args).error); assert.ok(error.includes(words), `${words}: ${error}`);
    }
    assert.equal(cs.ops.length, 2, 'nothing refused was added');
    const words = D.require('ai/core-words').wordsOf('the width event at 40 m gives no transition from the one before, so the edge RIGHT cannot be drawn there; give it one');
    assert.equal(words, t('core.err.line.edge.change', { value: '40' }));
    return 'ok';
  }, 60000);

  test('core 1.109.0: read from the file, the events stand apart from the stations and the edges lie where the core draws them', async (assert) => {
    await ready(); const { text } = D.require('tests/fixtures/line-events-fixture'); const E = D.require('data/line-events');
    const got = (await D.require('data/ifc-step').details('alignments', 'core1109', async () => new TextEncoder().encode(text))).alignments;
    const [road, left, right] = got; const line = D.require('data/alignment').lineOf(road);
    assert.deepEqual([got.length, road.referents.length, road.events.length, road.edges.map((/** @type {any} */ x) => x.side), left.edge, right.edge], [3, 1, 5, ['LEFT', 'RIGHT'], { side: 'LEFT', line: 'Line' }, { side: 'RIGHT', line: 'Line' }]);
    assert.deepEqual(road.events.filter((/** @type {any} */ x) => x.kind === 'width').map((/** @type {any} */ x) => [x.distance, x.side, x.value, x.transition]), [[0, 'BOTH', 3.5, null], [40, 'RIGHT', 4.5, 'LINEAR'], [70, 'LEFT', 5, 'CONST']]);
    const at = (/** @type {string} */ side, /** @type {number} */ d) => { const p = E.edgeOf(line, road.events, side, 1).find((/** @type {any} */ x) => near(x.distance, d, 1e-6)); return [p.x, p.y, p.z].map((v) => Number(v.toFixed(4))); };
    assert.deepEqual([at('LEFT', 20), at('RIGHT', 40), at('LEFT', 69), at('LEFT', 90)], [[20, 3.5, 10.1312], [40, -4.5, 9.775], [69, 3.5, 10.175], [90, 5, 10.25]]);
    assert.equal(E.edgeOf(line, road.events.map((/** @type {any} */ x) => Object.assign({}, x, { transition: null })), 'RIGHT', 1), null, 'nothing is guessed where no transition is said');
    // The tools draw the edges and do not offer them as lines to change, and a step's events replace the file's.
    const { linesOf } = D.require('ui/bearbeta/line-tools'); const lines = linesOf(got, [{ tool: 'set_line_events', id: road.guid, width: WIDTH }]);
    assert.deepEqual([lines.map((/** @type {any} */ x) => !!x.edge), lines[0].draft.events.length, lines[0].draft.edges.length], [[false, true, true], 4, 2]);
    return 'ok';
  }, 60000);

  test('core 1.109.0: the line\'s dialog gives the events and the edges that were changed, and says what is missing', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const form = D.require('ui/bearbeta/line-form');
    const f = form.create({ fresh: false, draft: { name: 'Väg 1', horizontal: [{ type: 'line', length: 100 }], events: [], edges: [] } }); document.body.appendChild(f.node);
    const q = (/** @type {string} */ sel) => { const el = /** @type {any} */ (f.node.querySelector(sel)); if (!el) throw new Error('no ' + sel); return el; };
    const press = (/** @type {string} */ sel) => { const el = q(sel); (el.querySelector('button') || el).click(); }; const set = (/** @type {string} */ sel, /** @type {string} */ v) => { const el = q(sel); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    const edge = (/** @type {string} */ side, /** @type {boolean} */ on) => { const el = q(`[data-line-edge="${side}"]`); el.checked = on; el.dispatchEvent(new Event('change')); }; const said = () => q('[data-line-error]').textContent;
    try {
      press('[data-line-start="width"]'); assert.equal(said(), t('line.err.number', { n: 1 }), 'no width is guessed'); set('[data-line-cell="width.value.0"]', '3,5'); assert.equal(said(), '');
      press('[data-line-add="width.0"]'); set('[data-line-cell="width.distance.1"]', '40'); set('[data-line-cell="width.side.1"]', 'RIGHT'); set('[data-line-cell="width.value.1"]', '4,5'); assert.equal(q('[data-line-cell="width.transition.1"]').value, 'LINEAR');
      press('[data-line-start="superelevation"]'); set('[data-line-cell="superelevation.value.0"]', '2,5'); edge('RIGHT', true);
      assert.equal(f.node.querySelectorAll('[data-line-sketch="plan"] polyline').length, 2, 'the edge is drawn beside the line');
      const got = f.result(); assert.deepEqual([got.line, got.referents], [{}, null]);
      assert.deepEqual(got.events, { superelevation: [{ distance: 0, side: 'BOTH', value: 0.025, transition: null }], width: [{ distance: 0, side: 'BOTH', value: 3.5, transition: null }, { distance: 40, side: 'RIGHT', value: 4.5, transition: 'LINEAR' }], edges: [{ side: 'RIGHT', name: t('line.edge.name.RIGHT', { name: 'Väg 1' }) }] });
      set('[data-line-cell="width.transition.1"]', ''); assert.equal(said(), t('line.err.width.unsaid', { n: 2 })); set('[data-line-cell="width.transition.1"]', 'CONST');
      set('[data-line-cell="width.distance.1"]', '140'); assert.equal(said(), t('line.err.event', { n: 2 })); set('[data-line-cell="width.distance.1"]', '0'); assert.equal(said(), t('line.err.event.twice', { n: 2 }));
      press('[data-line-remove="width.1"]'); press('[data-line-remove="width.0"]'); assert.equal(said(), t('line.err.edge.nowidth.RIGHT')); edge('RIGHT', false); assert.deepEqual(f.result().events.edges, []);
      for (const el of f.node.querySelectorAll('[data-line-part="events"] :is(dm-input, dm-select, dm-switch, dm-button)')) assert.ok(el.getAttribute('title') || el.getAttribute('data-tip') || el.querySelector('[data-tip]'), 'a tip: ' + el.outerHTML.slice(0, 120));
      assert.ok(!/line\.(\w+\.)*\w+|\{\w+\}/.test(f.node.textContent), 'every text is there: ' + f.node.textContent.slice(0, 400));
    } finally { f.node.remove(); }
    // Untouched, what the file has is left out of the step.
    const had = form.create({ fresh: false, draft: { name: 'Väg 1', horizontal: [{ type: 'line', length: 100 }], events: WIDTH.map((x) => Object.assign({ kind: 'width' }, x)), edges: [{ side: 'LEFT', name: 'Kant' }] } });
    let error = ''; try { had.result(); } catch (err) { error = had.errorOf(err); } assert.equal(error, t('line.err.same'));
    return 'ok';
  }, 60000);

  test('core 1.109.0: Linje i rummet takes each point\'s height from the field or the terrain and belongs to the site or to what is marked', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const w = D.require('ai/write-tools'); const cs = w.create('spaceline'); let marked = /** @type {any[]} */ ([]);
    const s = /** @type {any} */ ({ tool: 'spaceline', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const none = () => document.createElement('span');
    const options = /** @type {any} */ ({ schema: () => 'IFC4', ops: () => cs.ops, marked: () => marked });
    // The storey lies 5 m over the project's zero.
    const kit = { s, options, add: (/** @type {string} */ name, /** @type {any} */ args) => { const out = w.call(cs, name, args); s.error = out.error || ''; return !out.error; }, addAll: () => true, storeyArg: () => 'Plan 1', render() {}, toModel: (/** @type {number[]} */ p) => [p[0], p[1], p[2] + 5], fromModel: (/** @type {number[]} */ p) => [p[0], p[1], p[2] - 5], num: none, optionalNumber: none, textField: none };
    const { spaceline: tool, state, draftOf } = D.require('ui/bearbeta/line-tools').create(kit); const o = state.spaceline;
    o.level = 0.12; tool.place([0, 3]); o.level = 0.05; tool.place([6, 0]); assert.deepEqual(tool.sketch()[0].pts.map((/** @type {number[]} */ p) => p.map((v) => Number(v.toFixed(6)))), [[0, 3, 0.12], [6, 0, 0.05]]);
    tool.place([6, 0]); assert.deepEqual([s.error, cs.ops.length, s.chain.length], [t('model.edit.spaceline.noname'), 0, 2], 'the points stay');
    s.error = ''; Object.assign(o, { name: 'Vatten', what: 'Rinnväg' }); tool.end();
    assert.deepEqual([s.error, s.chain.length, cs.ops[0]], ['', 0, Object.assign({}, cs.ops[0], { tool: 'create_line', name: 'Vatten', points: [[0, 3, 5.12], [6, 0, 5.05]], element: null, object_type: 'Rinnväg' })]);
    assert.deepEqual(draftOf(cs.ops[0], (/** @type {number[]} */ p) => p)[0].line, [[0, 3], [6, 0]], 'seen in the plan before the preview');
    o.at = 'marked'; tool.place([0, 0]); tool.place([1, 0]); tool.end(); assert.equal(s.error, t('model.edit.spaceline.nomarked')); marked = [12]; s.error = ''; tool.end(); assert.equal(cs.ops[1].element, 12);
    // On the terrain, read once: outside it nothing is guessed.
    options.ground = () => ({ key: 'g', read: async () => [{ id: 4, points: [0, 0, 1, 10, 0, 2, 0, 10, 1], triangles: [0, 1, 2] }] }); tool.fields(); o.height = 'ground'; await new Promise((r) => { setTimeout(r, 30); });
    tool.place([2, 1]); tool.place([50, 50]); assert.deepEqual([s.error, s.chain.length], [t('model.edit.spaceline.outside'), 1]); s.error = ''; tool.place([5, 1]); tool.end();
    assert.deepEqual(cs.ops[2].points.map((/** @type {number[]} */ p) => p.map((v) => Number(v.toFixed(6)))), [[2, 1, 1.2], [5, 1, 1.5]]);
    return 'ok';
  }, 60000);

  test('lines without a design (P-2172): a curve at distances from another line lies where the events draw the edge, and one through points where they stand', async (assert) => {
    await ready(); const { text } = D.require('tests/fixtures/line-events-fixture'); const E = D.require('data/line-events'); const { t } = D.require('ui/i18n');
    const read = async (/** @type {string} */ name, /** @type {string} */ s) => (await D.require('data/ifc-step').details('alignments', name, async () => new TextEncoder().encode(s))).alignments;
    const [road, left, right] = await read('offset-1', text); const line = D.require('data/alignment').lineOf(road);
    assert.deepEqual([road.offset, road.space, left.offset.of, left.space], [null, null, road.id, null]);
    for (const [x, side] of /** @type {[any, string][]} */ ([[left, 'LEFT'], [right, 'RIGHT']])) {
      const pts = E.offsetOf(line, x.offset.at, 1); const drawn = E.edgeOf(line, road.events, side, 1);
      for (const d of [0, 20, 40, 55, 90, 100]) { const at = (/** @type {any[]} */ all) => all.find((p) => near(p.distance, d, 1e-6)); const [a, b] = [at(pts), at(drawn)]; assert.ok(a && b && near(a.x, b.x) && near(a.y, b.y) && near(a.z, b.z), `${side} at ${d}: ${JSON.stringify([a, b])}`); }
    }
    // The left one drawn through points of its own: no design, a line in space.
    const own = text.replace(/#188=IFCOFFSETCURVEBYDISTANCES\([^;]*;/, "#188=IFCPOLYLINE((#901,#902,#903));\n#901=IFCCARTESIANPOINT((1.,2.,3.));\n#902=IFCCARTESIANPOINT((5.,2.,3.5));\n#903=IFCCARTESIANPOINT((9.,6.,4.));");
    const got = await read('offset-2', own); assert.deepEqual([got[1].space, got[1].offset, got[1].edge], [[[1, 2, 3], [5, 2, 3.5], [9, 6, 4]], null, null]);
    for (const key of ['align.offset', 'align.space']) assert.ok(!/align\./.test(t(key, { line: 'Väg', n: 3 })), key);
    return 'ok';
  }, 60000);

  test('the diagram of the crossfall (P-2172): a jump, a slope and a way that is not said, both sides or one, in the dialog and by itself', async (assert) => {
    await ready(); const E = D.require('data/line-events'); const { t } = D.require('ui/i18n'); const ev = (/** @type {any} */ x) => Object.assign({ kind: 'superelevation', side: 'BOTH', transition: null }, x);
    const rows = [ev({ distance: 10, value: 0.02 }), ev({ distance: 40, value: -0.02, transition: 'LINEAR' }), ev({ distance: 60, value: 0.03, transition: 'CONST' }), ev({ distance: 80, value: 0.01 })];
    assert.deepEqual(E.alongOf(rows, 'superelevation', 'LEFT', 100).map((/** @type {any} */ p) => [p.d, p.v]), [[0, 0.02], [10, 0.02], [40, -0.02], [60, -0.02], [60, 0.03], [70, null], [80, 0.01], [100, 0.01]]);
    assert.deepEqual([E.alongOf(rows, 'width', 'LEFT', 100), E.alongOf([], 'superelevation', 'LEFT', 100)], [[], []]);
    const { draw } = D.require('ui/bearbeta/line-event-diagram'); const station = (/** @type {number} */ d) => String(d);
    const both = draw(rows, 100, station); assert.equal(both.getAttribute('data-line-fall-shown'), 'both'); assert.ok(both.textContent.includes(t('line.fall.broken')), both.textContent);
    const sides = draw([ev({ distance: 0, side: 'LEFT', value: -0.025 }), ev({ distance: 0, side: 'RIGHT', value: 0.025 })], 100, station); assert.equal(sides.getAttribute('data-line-fall-shown'), 'sides'); assert.ok(!sides.textContent.includes(t('line.fall.broken')));
    assert.equal(draw([ev({ distance: 0, side: 'LEFT', value: 0.02 })], 100, station).getAttribute('data-line-fall-shown'), 'LEFT'); assert.equal(draw([ev({ kind: 'width', distance: 0, value: 3 })], 100, station), null);
    assert.ok(!/line\.fall/.test(both.textContent + sides.textContent));
    const f = D.require('ui/bearbeta/line-form').create({ fresh: false, draft: { name: 'Väg 1', horizontal: [{ type: 'line', length: 100 }], events: rows, edges: [] } }); document.body.appendChild(f.node);
    try { assert.ok(f.node.querySelector('[data-line-sketch="fall"] [data-line-fall-shown="both"] svg'), 'in the dialog'); } finally { f.node.remove(); }
    return 'ok';
  }, 60000);

  test('a saved line in space (P-2172) is read with its heights and drawn in plan and in 3D, and a drawing\'s own marks are not', async (assert) => {
    await ready(); const m = D.require('tests/fixtures/small-ifc').start({ storeys: ['Plan 1', 'Plan 2'] }); const ctx = Number(/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(m.text())[1]);
    const point = (/** @type {number[]} */ p) => m.add(`IFCCARTESIANPOINT((${p.map((v) => v.toFixed(3)).join(',')}))`);
    const note = (/** @type {string} */ name, /** @type {string} */ type, /** @type {number[][]} */ pts, on = ctx, z = 0) => m.add(`IFCANNOTATION('${m.G()}',$,'${name}',$,${type},#${m.place(2, 1, z)},#${m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(#${on},'Annotation','GeometricSet',(#${m.add(`IFCGEOMETRICCURVESET((#${m.add(`IFCPOLYLINE(${m.list(pts.map(point))})`)}))`)}))`)}))`)})`);
    const section = m.add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Annotation','Model',*,*,*,*,#${ctx},$,.SECTION_VIEW.,$)`);
    const water = note('Vattnets väg', "'Rinnväg'", [[0, 0, 0.5], [3, 0, 0.4], [3, 2, 0.2]]); const pipe = note('Dragning', '$', [[0, 0, 0], [4, 0, 1]], ctx, 3); const flat = note('Text', '$', [[0, 0], [1, 0]]); const mark = note('Snitt', '$', [[0, 0, 0], [1, 0, 0]], section); const drawing = note('A-101', "'DRAWING'", [[0, 0, 0], [1, 0, 0]]);
    m.contain(m.site, [water, flat, mark, drawing]); m.contain(m.storeys[1], [pipe]);
    const read = await D.require('data/ifc-step').plan(new TextEncoder().encode(m.text()));
    assert.deepEqual(read.plot, [{ id: water, name: 'Vattnets väg', kind: 'line', world: [[2, 1, 0.5], [5, 1, 0.4], [5, 3, 0.2]] }, { storey: m.storeys[1], id: pipe, name: 'Dragning', kind: 'line', world: [[2, 1, 3], [6, 1, 4]] }]);
    assert.ok(read.storeys.every((/** @type {any} */ st) => !st.dimensions.length), 'no dimension');
    // In plan it is a line to click, with its name along it.
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el);
    const v = await D.require('viz/ol-storey').create(el, Object.assign({}, read.storeys[0], { plot: [{ id: water, name: 'Vattnets väg', kind: 'line', pts: [[2, 1], [5, 1], [5, 3]] }] }), {});
    try {
      v.map.renderSync(); const at = v.pixelOf([5, 2]); assert.deepEqual([v.pickAt(at[0], at[1]), v.typeOf(water)], [water, 'IfcAnnotation']);
      const lay = v.map.getLayers().getArray().find((/** @type {any} */ l) => l.getSource && l.getSource().getFeatures && l.getSource().getFeatures().some((/** @type {any} */ x) => x.get('dmLine'))); const styles = lay.getStyleFunction()(lay.getSource().getFeatures()[0], 0.01);
      assert.ok(styles.some((/** @type {any} */ x) => x.getText() && x.getText().getText() === 'Vattnets väg'), 'named');
    } finally { v.destroy(); el.remove(); }
    return 'ok';
  }, 60000);
})();

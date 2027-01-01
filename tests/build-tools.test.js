// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Bygg's Glasfasad, Takkupa and Ramp (ui/bearbeta/build-tools, P-471) through ui/bearbeta/model-tools with a view stubbed
 * without WebGL: the clicks, the fields and the steps the write tools take.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));

  /**
   * The tools over a plan seen from above, a pixel a decimetre, on two storeys 3 m apart; `more` adds to the view, `planOf` gives a
   * storey's plan. `sketch` holds what was last drawn over the model.
   */
  function toolsOf(more = {}, planOf = undefined, options = {}) {
    const writeTools = D.require('ai/write-tools');
    const tools = D.require('ui/bearbeta/model-tools');
    const cs = writeTools.create('build');
    const seen = { sketch: /** @type {any} */ (null) };
    const view = Object.assign({ tool: null, picked: [], rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null,
      select(ids) { this.picked = ids; }, setSketch(x) { seen.sketch = x; }, setTool(tl) { this.tool = tl; } }, more);
    const steps = [];
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }, { name: 'Plan 2', elevation: 3 }], types: () => cs.ops.filter((o) => o.tool === 'define_type').map((o) => ({ ref: o.ref, kind: o.kind, name: o.name })),
      ops: () => cs.ops, planOf, add: (name, args) => { const out = writeTools.call(cs, name, args); steps.push([name, args, out]); return out; }, ...options });
    document.body.appendChild(bar.el);
    const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel));
    const build = (key) => q(`[data-model-tools-build="${key}"]`);
    const set = (key, value) => { const el = build(key); if (!el) throw new Error('no field ' + key); el.value = String(value); el.dispatchEvent(new Event('change')); };
    /** Kök och badrum without the ports of its pieces, which tests/port-uses.test.js tries. */
    const bare = () => { const el = build('fitout.ports'); el.checked = false; el.dispatchEvent(new Event('change')); };
    return { tools, cs, view, seen, steps, bar, q, build, set, bare, last: () => steps[steps.length - 1], op: () => cs.ops[cs.ops.length - 1], click: (...pts) => { for (const [x, y] of pts) bar.tool.click(x, y, {}); },
      hint: () => q('[data-model-tools-step]').getAttribute('data-model-tools-step'), error: () => (q('[data-model-tools-error]') ? q('[data-model-tools-error]').textContent : ''), done: () => { bar.destroy(); bar.el.remove(); } };
  }

  test('build tools: the head of every tool that makes an element of one class is a text, never its key', async (assert) => {
    await ai();
    const i18n = D.require('ui/i18n');
    const bare = Object.entries(D.require('ui/bearbeta/model-tools').CLASSES).filter(([name, cls]) => cls && !i18n.has('model.edit.new.' + name)).map(([name]) => name);
    assert.deepEqual(bare, []);
  });

  test('build tools: Glasfasad makes a curtain wall between two clicks, its grid by size or by number, with a type chosen and its fields drawn (P-472)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t;
    const x = toolsOf();
    const i18n = D.require('ui/i18n');
    try {
      x.bar.use('dormer');
      assert.equal(x.build('dormer.window').value, i18n.formatNumber(0.9), 'a size written as the language writes it');
      for (const name of ['curtain_wall', 'dormer', 'ramp', 'portal', 'grossarea', 'trim', 'fitout']) {
        assert.ok(x.tools.GROUPS[0][1].includes(name) && x.tools.ICONS[name], name + ' under Bygg with an icon');
        x.bar.use(name);
        for (const f of x.q('[data-model-tools-fields]').querySelectorAll('[data-model-tools-build]')) assert.ok(f.getAttribute('title'), `${f.getAttribute('data-model-tools-build')} has a tip`);
        x.bar.use(name);
      }
      x.bar.use('curtain_wall');
      assert.equal(x.hint(), 'model.edit.curtain_wall.first');
      assert.equal(x.q('[data-model-tools-creates]').textContent, t('model.edit.class.creates', { cls: 'IfcCurtainWall' }));
      x.click([0, 0]);
      assert.equal(x.hint(), 'model.edit.curtain_wall.second');
      x.bar.tool.move(60, 0, {});
      assert.equal(x.seen.sketch.labels[0].text, t('model.edit.curtain_wall.fields', { bays: 4, rows: 2 }), 'the fields it will get, as it is drawn');
      assert.equal(x.seen.sketch.lines.length, 6, 'the axis and five posts');
      x.click([60, 0]);
      assert.equal(x.error(), '');
      assert.deepEqual(x.op().curtain, { start: [0, 0], end: [6, 0], height: 3, base: 0, bays: null, bay_width: 1.5, rows: null, row_height: 1.5 });
      assert.deepEqual([x.op().ifc_class, x.op().storey, x.hint()], ['IfcCurtainWall', 'Plan 1', 'model.edit.curtain_wall.first']);
      const draft = D.require('viz/ol-storey').draftOf(x.op(), null);
      assert.equal(draft.length, 1); assert.deepEqual(draft[0].part.map((p) => [Math.round(p[0] * 1000) / 1000, Math.round(p[1] * 1000) / 1000]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).filter((p, i, l) => !i || String(p) !== String(l[i - 1])), [[0, -0.075], [0, 0.075], [6, -0.075], [6, 0.075]], 'in plan before it is approved');
      // By number, with a type of the change set.
      const ref = D.require('ai/write-tools').call(x.cs, 'define_type', { kind: 'curtain_wall', name: 'GF1', layers: null }).ref;
      x.bar.use('curtain_wall'); x.bar.use('curtain_wall');
      const type = x.q('[data-model-tools-type]');
      type.value = ref; type.dispatchEvent(new Event('change'));
      x.set('curtain_wall.by', 'count'); x.set('curtain_wall.bays', '3'); x.set('curtain_wall.rows', '1'); x.set('curtain_wall.height', '2.4');
      x.click([0, 100], [0, 145]);
      assert.deepEqual([x.op().type, x.op().curtain], [ref, { start: [0, 10], end: [0, 14.5], height: 2.4, base: 0, bays: 3, bay_width: null, rows: 1, row_height: null }]);
      // Too short: said in the app's words, the first point kept.
      const n = x.cs.ops.length;
      x.click([0, 200], [2, 200]);
      assert.equal(x.error(), t('core.err.curtain.short')); assert.equal(x.cs.ops.length, n); assert.equal(x.hint(), 'model.edit.curtain_wall.second');
      assert.ok(/Ändringar/.test(D.t('model.edit.undo.tip')) && /Väntar inget steg/.test(D.t('model.edit.undo.tip')) && [x.q('[data-model-tools-undo]').getAttribute('title'), x.q('[data-model-tools-undo]').tipText].includes(D.t('model.edit.undo.tip')), 'the tip says what is undone, also when no step waits');
      x.q('[data-model-tools-undo]').click();
    } finally { x.done(); }
  }, 30000);

  test('build tools: Ramp rises between two clicks or at a slope to the storey above, and says when it is too steep or has nowhere to go (P-474)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t;
    const x = toolsOf();
    try {
      x.bar.use('ramp');
      assert.equal(x.hint(), 'model.edit.ramp.first');
      x.click([0, 0]);
      x.bar.tool.move(360, 0, {});
      assert.ok(/^1:12\b/.test(x.seen.sketch.labels[0].text), 'its slope as it is drawn: ' + x.seen.sketch.labels[0].text);
      x.click([360, 0]);
      assert.deepEqual([x.op().at, x.op().rotation, x.op().ramp], [[0, 0], 0, { length: 36, rise: 3, width: 1.3, thickness: 0.2, landing: null }], 'up to the storey above');
      // By its slope: the second click gives only the way.
      x.set('ramp.by', 'slope'); x.set('ramp.rise', '0,5'); x.set('ramp.slope', '15'); x.set('ramp.landing', '1.5');
      x.click([0, 100]);
      assert.equal(x.hint(), 'model.edit.ramp.toward');
      x.click([0, 110]);
      assert.deepEqual([x.op().at, x.op().rotation, x.op().ramp], [[0, 10], 90, { length: 7.5, rise: 0.5, width: 1.3, thickness: 0.2, landing: 1.5 }]);
      const part = D.require('viz/ol-storey').draftOf(x.op(), null)[0].part;
      assert.deepEqual([Math.min(...part.map((p) => p[1])), Math.max(...part.map((p) => p[1]))].map((v) => Math.round(v * 1000) / 1000), [10, 19], 'its flight and landing in plan');
      // Steeper than 45° is refused in words, and the first point stays.
      x.set('ramp.by', 'clicks'); x.set('ramp.rise', '');
      const n = x.cs.ops.length;
      x.click([0, 0], [20, 0]);
      const f = D.require('ui/i18n').formatNumber;
      assert.equal(x.error(), t('model.edit.ramp.steep', { rise: f(3), length: f(2) })); assert.equal(x.cs.ops.length, n);
      // The top storey has none above it.
      x.bar.setStorey('Plan 2');
      x.bar.use('ramp'); x.bar.use('ramp');
      x.click([0, 0], [360, 0]);
      assert.equal(x.error(), t('model.edit.ramp.norise'));
    } finally { x.done(); }
  }, 30000);

  test('build tools: Portalram makes a row of frames from the first one\'s two feet, taken back as one change (P-430)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t;
    const x = toolsOf();
    try {
      x.bar.use('portal');
      assert.equal(x.hint(), 'model.edit.portal.first');
      x.set('portal.frames', '3'); x.set('portal.pitch', '10'); x.set('portal.spacing', '5');
      x.click([0, 0]);
      x.bar.tool.move(120, 0, {});
      assert.equal(x.seen.sketch.labels[0].text, t('model.edit.portal.label', { span: D.require('ui/i18n').formatNumber(12), ridge: D.require('ui/i18n').formatNumber(5.56) }));
      x.click([120, 0]);
      assert.equal(x.error(), '');
      assert.deepEqual(x.cs.ops.map((o) => o.tool + (o.ifc_class || '')), ['create_elementIfcColumn', 'create_elementIfcColumn', 'create_elementIfcMember', 'create_elementIfcMember', 'create_assembly', 'array_elements']);
      const [left, , rafter, , whole, row] = x.cs.ops;
      assert.deepEqual([left.at, left.rotation, left.shape.y], [[0, 0], 90, 0.45], 'the depth along the frame');
      assert.ok(left.shape.depth < 4.5 && left.shape.depth > 4.1, 'the column ends under the rafter: ' + left.shape.depth);
      const [low, high] = rafter.shape.path;
      assert.ok(low[0] === -0.225 && high[0] < 6 && high[0] > 5.9 && high[2] > 5.4 && Math.abs((high[2] - low[2]) / (high[0] - low[0]) - Math.tan(10 * Math.PI / 180)) < 1e-5, JSON.stringify(rafter.shape.path));
      assert.deepEqual([whole.ids, whole.predefined_type, row.ids, row.count, row.dx, row.dy], [['new-1', 'new-2', 'new-3', 'new-4'], 'RIGID_FRAME', ['new-5'], 3, 0, 5]);
      x.q('[data-model-tools-undo]').click();
      assert.equal(x.cs.ops.length, 0, 'the whole row in one Ångra');
      // Two metres are too short for columns 1.2 m deep.
      x.set('portal.columnY', '1.2');
      x.click([0, 0], [20, 0]);
      assert.equal(x.error(), t('model.edit.portal.err.span')); assert.equal(x.cs.ops.length, 0);
    } finally { x.done(); }
  }, 30000);

  test('build tools: List och sockel lays a board per stretch on the side chosen, mitred at the corners, closed round a room, one change (P-430)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t; const trim = D.require('ui/bearbeta/trim-tool');
    // A room 4 by 3 m clicked with the room on the left: each board is cut back at both ends; clicked the other way they go past the corners.
    const room = [[0, 0], [4, 0], [4, 3], [0, 3]];
    const inner = trim.pieces(room, true, { side: 'left', width: 0.012 });
    assert.deepEqual(inner[0], { ring: [[0, 0], [4, 0], [3.988, 0.012], [0.012, 0.012]], length: 4 }, JSON.stringify(inner));
    assert.deepEqual(inner[1].ring, [[4, 0], [4, 3], [3.988, 2.988], [3.988, 0.012]], 'the next one has the same mitre');
    const outer = trim.pieces(room, true, { side: 'right', width: 0.012 });
    assert.deepEqual(outer[0].ring, [[-0.012, -0.012], [4.012, -0.012], [4, 0], [0, 0]], 'round the outside, counter-clockwise too: ' + JSON.stringify(outer));
    // Any angle: at a turn of 60 degrees the two share the mitre's two corners.
    const slant = trim.pieces([[0, 0], [2, 0], [3, Math.sqrt(3)]], false, { side: 'left', width: 0.02 });
    assert.deepEqual([slant[0].ring[1], slant[0].ring[2]], [slant[1].ring[0], slant[1].ring[3]], JSON.stringify(slant));
    assert.ok(Math.abs(slant[0].ring[2][0] - (2 - 0.02 * Math.tan(Math.PI / 6))) < 1e-6 && slant[0].ring[3][0] === 0, 'square at the free end');
    assert.deepEqual([trim.pieces([[0, 0], [2, 0], [0, 0.1]], false, { side: 'left', width: 0.02 }).error, trim.pieces([[0, 0], [2, 0], [2, 0.01]], false, { side: 'left', width: 0.02 }).error], ['model.edit.trim.err.sharp', 'model.edit.trim.err.short']);
    const x = toolsOf();
    try {
      x.bar.use('trim');
      assert.equal(x.hint(), 'model.edit.trim.first');
      x.click([0, 0], [40, 0]);
      assert.equal(x.hint(), 'model.edit.trim.end');
      x.bar.tool.move(40, 30, {});
      assert.ok(x.seen.sketch.labels.some((l) => l.text === '7 m'), JSON.stringify(x.seen.sketch.labels));
      x.click([40, 30], [40, 30]);
      assert.equal(x.error(), '');
      assert.deepEqual(x.cs.ops.map((o) => [o.ifc_class, o.predefined_type, o.name, o.z, o.shape.profile, o.shape.depth, o.shape.outline.length, o.shape.along]), Array(2).fill(['IfcCovering', 'SKIRTINGBOARD', t('model.edit.trim.kind.SKIRTINGBOARD'), 0, 'polygon', 0.07, 4, 'z']));
      assert.equal(x.hint(), 'model.edit.trim.first', 'the last corner again ends it');
      x.q('[data-model-tools-undo]').click();
      assert.equal(x.cs.ops.length, 0, 'all of it in one Ångra');
      x.set('trim.kind', 'MOLDING');
      x.click([0, 0], [40, 0], [40, 30], [0, 30], [0, 0]);
      assert.deepEqual([x.cs.ops.length, x.op().predefined_type, x.op().z], [4, 'MOLDING', 2.36], 'closed by the first corner');
    } finally { x.done(); }
  }, 30000);

  test('build tools: List och sockel snaps to the wall\'s face before the footing under the floor, and says when a stretch lies along no wall (G398)', async (assert) => {
    await ai(); const t = D.require('ui/i18n').t; const trim = D.require('ui/bearbeta/trim-tool');
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'grund.ifc' }); const wall = m.add(`IFCWALL('${m.G()}',$,'Vägg',$,$,#${m.place(0, -0.1, 0)},#${m.box(8, 0.2, 2.5)},$,$)`);
    const footing = m.add(`IFCFOOTING('${m.G()}',$,'Grundsula',$,$,#${m.place(0, -0.1, -0.6)},#${m.box(8, 0.5, 0.4)},$,.STRIP_FOOTING.)`); m.contain(m.storeys[0], [wall, footing]);
    const door = m.add(`IFCOPENINGELEMENT('${m.G()}',$,'Hål',$,$,#${m.place(1, -0.1, 0)},#${m.box(1, 0.4, 2.1)},$,.OPENING.)`); m.add(`IFCRELVOIDSELEMENT('${m.G()}',$,$,$,#${wall},#${door})`);
    const plan = (await D.require('data/ifc-step').plan(new TextEncoder().encode(m.text()))).storeys[0]; const own = plan.outlines.find((/** @type {any} */ o) => o.id === wall).rings[0].map((/** @type {number[]} */ p) => p[0]); const [from, to] = [Math.min(...own), Math.max(...own)]; const face = Math.max(...plan.outlines.find((/** @type {any} */ o) => o.id === wall).rings[0].map((/** @type {number[]} */ p) => p[1])); const gap = plan.voids[0].ring.map((/** @type {number[]} */ p) => p[0]);
    const a = to - 0.5; const b = Math.min(...gap) - 0.5; const x = toolsOf({ snapNear: undefined }, () => plan); const said = () => x.q('[data-trim-apart]');
    try {
      x.bar.use('trim'); x.click([b * 10, face * 10 + 1.4], [a * 10, face * 10 + 1.4], [a * 10, face * 10 + 1.4]); assert.equal(x.error(), '');
      const boards = () => x.cs.ops.filter((/** @type {any} */ o) => o.tool === 'create_element').map((/** @type {any} */ o) => o.shape.outline);
      assert.ok(boards().length === 2 && boards().flat().every((/** @type {number[]} */ p) => Math.abs(p[1] - face) < 0.02), 'at the wall\'s face, on both sides of the door, and not on the footing\'s edge 0.15 m out: ' + JSON.stringify(boards()));
      assert.equal(said(), null, 'along the wall'); assert.ok(from < b);
      // Out on the floor it is said while it is drawn, beside the pointer and in the panel, and not where the pointer is back at the face (P-2024).
      x.bar.tool.key({ key: 'F3', preventDefault() {} }); const label = () => x.seen.sketch.labels.map((/** @type {any} */ l) => l.text).join(); const short = t('model.edit.trim.apart.short');
      x.click([b * 10, 5]); assert.equal(said(), null, 'no stretch yet'); x.bar.tool.move(a * 10, 5); assert.equal(said() && said().textContent, t('model.edit.trim.apart.now', { n: 1 })); assert.ok(label().endsWith(short), label()); assert.equal(x.error(), '');
      x.bar.tool.key({ key: 'Escape', preventDefault() {} }); x.bar.use('trim'); if (!x.q('[data-model-tools-build="trim.kind"]')) x.bar.use('trim');
      x.click([b * 10, face * 10]); x.bar.tool.move(a * 10, face * 10); assert.equal(said(), null, 'along the wall'); assert.ok(label() && !label().includes(short), label()); x.bar.tool.key({ key: 'Escape', preventDefault() {} }); if (!x.q('[data-model-tools-build="trim.kind"]')) x.bar.use('trim');
      // It is made all the same, and said; the next first click takes the words away.
      x.click([b * 10, 5], [a * 10, 5], [a * 10, 5]);
      assert.equal(said() && said().textContent, t('model.edit.trim.apart', { n: 1 })); assert.equal(boards().length, 3, 'one piece past the door'); x.click([a * 10, 5]); assert.equal(said(), null);
    } finally { if (!x.bar.snapping.on) x.bar.tool.key({ key: 'F3', preventDefault() {} }); x.done(); }
    const sides = trim.sidesOf(null, [{ tool: 'create_wall', ref: 'new-1', storey: 'Plan 1', start: [0, 0], end: [4, 0], thickness: 0.2 }], 'Plan 1', []);
    assert.deepEqual([trim.loose([[0, 0.1], [4, 0.1], [4, 3]], false, sides), trim.loose([[0, 0.25], [4, 0.25]], false, sides), trim.loose([[2, 0.1], [9, 0.1]], false, sides), trim.loose([[0, 9], [4, 9]], false, trim.sidesOf(null, [], 'Plan 1', []))], [1, 1, 1, 0], 'a step\'s wall; most of the stretch beside it; no walls known, nothing told');
  });

  test('build tools: List och sockel leaves out the openings of the model\'s walls and of the steps that reach down to it (P-430)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t; const trim = D.require('ui/bearbeta/trim-tool');
    // The wall's own body is 0.2 m thick round its axis at y = -0.1, its face at y = 0; a door, a window over the board and a passage at the far end.
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'sockel.ifc' });
    const wall = m.add(`IFCWALL('${m.G()}',$,'Vägg',$,$,#${m.place(0, -0.1, 0)},#${m.box(8, 0.2, 2.5)},$,$)`); m.contain(m.storeys[0], [wall]);
    const hole = (x, z, w, h, kind) => { const o = m.add(`IFCOPENINGELEMENT('${m.G()}',$,'Hål',$,$,#${m.place(x, -0.1, z)},#${m.box(w, 0.4, h)},$,.${kind}.)`); m.add(`IFCRELVOIDSELEMENT('${m.G()}',$,$,$,#${wall},#${o})`); return o; };
    const ids = [hole(1, 0, 1, 2.1, 'OPENING'), hole(3, 0.9, 1, 1.2, 'OPENING'), hole(7, 0, 1, 2.1, 'OPENING')]; hole(5, 0, 1, 1, 'RECESS');
    const plan = (await D.require('data/ifc-step').plan(new TextEncoder().encode(m.text()))).storeys[0];
    assert.deepEqual(plan.voids.map((v) => [v.id, v.wall, v.low, v.high]), [[ids[0], wall, 0, 2.1], [ids[1], wall, 0.9, 2.1], [ids[2], wall, 0, 2.1]], 'the openings through the wall and how high they reach');
    const xs = plan.voids.map((v) => [Math.min(...v.ring.map((p) => p[0])), Math.max(...v.ring.map((p) => p[0]))]);
    const x = toolsOf({}, () => plan);
    try {
      x.bar.use('trim');
      x.click([0, 0], [80, 0]);
      assert.equal(x.seen.sketch.lines.length > 0, true);
      x.click([80, 0]);
      assert.equal(x.error(), '');
      const spans = () => x.cs.ops.filter((o) => o.tool === 'create_element').map((o) => [Math.min(...o.shape.outline.map((p) => p[0])), Math.max(...o.shape.outline.map((p) => p[0]))]);
      const want = [[0, xs[0][0]], [xs[0][1], xs[2][0]], [xs[2][1], 8]].filter(([a, b]) => b - a > 0.005);
      assert.deepEqual(spans(), want, 'on each side of the door and the passage, on under the window');
      x.q('[data-model-tools-undo]').click();
      // A moulding at the ceiling goes over them all, and so does a board that is not to leave them.
      x.set('trim.kind', 'MOLDING'); x.click([0, 0], [80, 0], [80, 0]);
      assert.deepEqual(spans(), [[0, 8]]);
      x.q('[data-model-tools-undo]').click();
      x.set('trim.kind', 'SKIRTINGBOARD'); const sw = x.build('trim.leave'); sw.checked = false; sw.dispatchEvent(new Event('change'));
      x.click([0, 0], [80, 0], [80, 0]);
      assert.deepEqual(spans(), [[0, 8]]);
    } finally { x.done(); }
    // The steps' own: a door in a wall of the change set and one in a wall of the plan; a recess goes through neither.
    const o = Object.assign(trim.defaults());
    const ops = [{ tool: 'create_wall', ref: 'new-1', storey: 'Plan 1', start: [0, 5], end: [4, 5], thickness: 0.2 }, { tool: 'create_opening', wall_id: 'new-1', offset: 1, width: 0.9, height: 2.1, sill: 0 },
      { tool: 'create_opening', wall_id: 'new-1', offset: 3, width: 0.5, height: 1, sill: 0, depth: 0.1 }];
    const rings = trim.openingsOf(null, ops, o, 'Plan 1', []);
    assert.equal(rings.length, 1);
    assert.deepEqual(trim.pieces([[0, 4.9], [4, 4.9]], false, { side: 'right', width: 0.012 }, rings).map((p) => p.length), [1, 2.1]);
    assert.equal(trim.pieces([[1.1, 4.9], [1.8, 4.9]], false, { side: 'right', width: 0.012 }, rings).error, 'model.edit.trim.err.open');
    assert.ok(t('model.edit.trim.err.open') !== 'model.edit.trim.err.open');
  }, 30000);

  test('build tools: List och sockel follows a curved wall as one board swept along it, on round the corner, and stops at its door', async (assert) => {
    await ai();
    const trim = D.require('ui/bearbeta/trim-tool'); const o = Object.assign(trim.defaults(), { side: 'left' });
    // A quarter of a circle round the origin, its axis 5 m out, with a door in it and a straight wall going on from its end.
    const r = Math.SQRT1_2 * 5; const walls = [{ tool: 'create_wall', ref: 'new-1', storey: 'Plan 1', start: [5, 0], through: [r, r], end: [0, 5], thickness: 0.2 }];
    const faces = trim.facesOf(null, walls, 'Plan 1', []);
    assert.deepEqual(faces.map((f) => [Math.round(f.radius * 1000) / 1000, Math.round(f.sweep * 1000) / 1000]), [[4.9, 1.571], [5.1, 1.571]]);
    const run = trim.route([[4.9, 0], [0, 4.9], [-3, 4.9]], false, faces);
    assert.ok(run.length > 10 && run.every((p) => p[0] < 0 || Math.abs(Math.hypot(p[0], p[1]) - 4.9) < 1e-6), 'the corners and the curve between them');
    assert.equal(trim.route([[4.9, 0], [0, 0], [0, 4.9]], false, faces), null, 'corners elsewhere stay straight');
    const got = /** @type {any} */ (trim.stepsOf([[4.9, 0], [0, 4.9], [-3, 4.9]], false, o, 'Plan 1', 'IFC4', [], faces));
    assert.equal(got.steps.length, 1);
    const { shape, at, z } = got.steps[0].args;
    assert.deepEqual([shape.profile, shape.x, shape.y, shape.depth, at, z, shape.path.length, shape.path[0]], ['rectangle', 0.012, 0.07, null, null, null, run.length, shape.path[0]]);
    assert.ok(shape.path.every((p) => p[2] === 0.035) && Math.abs(shape.path[0][0] - 4.894) < 2e-3, 'its middle, half its thickness in: ' + shape.path[0]);
    // The door from 3 m along the axis, 0.9 m wide, leaves a piece on each side.
    const rings = trim.openingsOf(null, walls.concat(/** @type {any} */ ({ tool: 'create_opening', wall_id: 'new-1', offset: 3, width: 0.9, height: 2.1, sill: 0 })), o, 'Plan 1', []);
    const two = /** @type {any} */ (trim.stepsOf([[4.9, 0], [0, 4.9]], false, o, 'Plan 1', 'IFC4', rings, faces)).steps.map((x) => x.args.shape.path);
    const deg = (p) => Math.atan2(p[1], p[0]) * 180 / Math.PI;
    assert.equal(two.length, 2);
    assert.ok(Math.abs(deg(two[0][two[0].length - 1]) - (3.45 / 5 * 180 / Math.PI - Math.asin(0.45 / 4.894) * 180 / Math.PI)) < 0.3 && Math.abs(deg(two[1][0]) - (3.45 / 5 * 180 / Math.PI + Math.asin(0.45 / 4.894) * 180 / Math.PI)) < 0.3, JSON.stringify([deg(two[0][two[0].length - 1]), deg(two[1][0])]));
    // Closed round the room, the piece after the last opening goes on into the first.
    const closed = /** @type {any} */ (trim.stepsOf([[4.9, 0], [0, 4.9], [0, 0]], true, o, 'Plan 1', 'IFC4', rings, faces)).steps;
    assert.equal(closed.length, 1);
    // In the tool: the wall drawn first, then the board along its inner side.
    const x = toolsOf();
    try {
      assert.ok(!D.require('ai/write-tools').call(x.cs, 'create_wall', { storey: 'Plan 1', start: [5, 0], through: [r, r], end: [0, 5], thickness: 0.2, height: 2.5, name: null, type: null }).error);
      x.bar.use('trim'); x.click([49, 0]); x.bar.tool.move(0, 49, {});
      assert.ok(x.seen.sketch.labels.some((l) => /^7[.,]7 m$/.test(l.text)), 'the length along the curve: ' + JSON.stringify(x.seen.sketch.labels));
      assert.ok(!x.seen.sketch.lines.some((l) => l.length === 2 && Math.hypot(l[1][0] - l[0][0], l[1][1] - l[0][1]) > 5), 'no straight line between the points (P-834)');
      x.click([0, 49], [0, 49]);
      assert.deepEqual([x.error(), x.cs.ops.length, x.op().ifc_class, x.op().shape.path.length > 10, x.op().shape.depth], ['', 2, 'IfcCovering', true, null]);
    } finally { x.done(); }
  }, 30000);

  test('build tools: what is drawn can lie in a road or a bridge instead of on a storey, in that one\'s own plane (P-763)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t; const E4 = '3HgLy8Jdj4VA250KHCg0uu';
    const x = toolsOf({}, undefined, { facilities: () => [{ guid: E4, type: 'IfcRoad', name: 'E4', frame: { origin: [10, 0, 1], angle: Math.PI / 2 } }] });
    const home = () => x.q('[data-model-tools-home]');
    const choose = (v) => { const el = home(); el.value = v; el.dispatchEvent(new Event('change')); };
    try {
      for (const name of x.tools.FACILITY.filter((n) => n !== 'sweep')) { x.bar.use(name); assert.ok(home() && home().getAttribute('title'), name + ' asks where it lies'); }
      for (const name of ['rebar']) { x.bar.use(name); assert.equal(home(), null, name + ' lies on a storey'); }
      x.bar.use('column'); x.click([120, 30]);
      assert.deepEqual([x.op().storey, x.op().at], ['Plan 1', [12, 3]], 'the storey until something else is chosen');
      choose(E4);
      x.click([120, 30]);
      assert.deepEqual([x.error(), x.op().storey, x.op().at], ['', E4, [3, -2]], 'the same place in the road\'s own plane');
      assert.ok(x.bar.title().text.includes('E4'), x.bar.title().text);
      const said = D.require('ai/write-tools').describe(x.op(), (guid) => (guid === E4 ? { name: 'Väg 226', width: null } : null));
      assert.ok(said.includes('Väg 226') && !said.includes(E4), 'the step names the road: ' + said);
      assert.deepEqual(x.bar.frameFor(E4), { origin: [10, 0, 1], angle: Math.PI / 2 });
      x.bar.use('stair'); x.click([120, 30], [120, 80]);
      assert.equal(x.error(), t('model.edit.stair.norise'), 'no storey above to reach');
      x.bar.use('ramp'); x.click([120, 30], [120, 80]);
      assert.equal(x.error(), t('model.edit.ramp.norise'));
      // Since core 1.105.0 a wall, a slab and a roof lie there too (P-2082), and the choice is kept for the next column.
      const tidy = (list) => list.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6 + 0));
      x.bar.use('wall'); assert.equal(home().value, E4); x.click([0, 0], [50, 0]);
      assert.deepEqual([x.op().tool, x.op().storey, tidy([x.op().start, x.op().end])], ['create_wall', E4, [[0, 10], [0, 5]]]);
      for (const name of ['slab', 'roof']) {
        x.bar.use(name); x.click([0, 0], [50, 0], [50, 40], [0, 40], [0, 0]);
        assert.deepEqual([x.error(), x.op().tool, x.op().storey, tidy(x.op().outline)], ['', 'create_' + name, E4, [[0, 10], [0, 5], [4, 5], [4, 10]]]);
      }
      x.bar.use('column'); assert.equal(home().value, E4);
      // The storey's plan seen from the road: a point, and how high an opening reaches.
      const from = x.tools.frameOf({ elevation: 3 }); const seen = x.tools.planFrom({ axes: [{ pts: [[12, 3], [12, 4]] }], outlines: [], grids: [], voids: [{ ring: [[12, 3]], low: 0, high: 2 }] }, from, x.bar.frameFor(E4));
      assert.deepEqual([seen.axes[0].pts[0].map((v) => Math.round(v * 1e6) / 1e6), seen.voids[0].low, seen.voids[0].high], [[3, -2], 2, 4]);
    } finally { x.done(); }
  }, 30000);

  test('build tools: Ny våning stands in Lägg till under Bjälklag och tak too, and opens the same form (R4)', async (assert) => {
    await ai(); const t = D.require('ui/i18n').t; const x = toolsOf();
    const storey = () => x.bar.strip.querySelector('[data-model-tools-storey]') || x.q('[data-model-tools-storey]'); const add = () => (x.bar.strip.querySelector('[data-model-tools-group="build"]') || x.q('[data-model-tools-group="build"]')).items();
    try {
      const list = add(); const at = list.findIndex((/** @type {any} */ i) => i.id === 'storey'); const head = list.slice(0, at).reverse().find((/** @type {any} */ i) => i.separator); assert.deepEqual([list[at].label, head.label, list[at].tab], [t('model.edit.storey.new'), t('model.edit.section.build.slabs'), 'building']);
      list[at].onSelect(); assert.ok(x.bar.state.storeyOpen && x.bar.el.querySelector('[data-model-tools-storey-name]'), 'the form'); assert.ok(storey().items().find((/** @type {any} */ i) => i.id === 'new').checked, 'the same as the storey\'s menu opens');
      storey().items().find((/** @type {any} */ i) => i.id === 'new').onSelect(); assert.ok(!x.bar.state.storeyOpen);
    } finally { x.done(); }
    return 'ok';
  });

  test('build tools: the storey\'s button says Våning: Plan 1 where there is room, Plan 1 where there is less, and is a symbol last (R4)', async (assert) => {
    await ai(); const t = D.require('ui/i18n').t; const { h } = D.require('ui/base'); const viewBar = D.require('ui/view-bar'); const label = t('model.edit.storey.now', { name: 'Plan 1' });
    const btn = /** @type {any} */ (h('dm-menu-button', { label, title: label, short: 'Plan 1', 'data-bar-whole': '', icon: 'layers', 'icon-only': true, size: 'sm', variant: 'ghost', 'data-bar-overflow': '' })); const bar = /** @type {any} */ (viewBar.create({ label: 'Rad', lead: [btn] })); const box = h('div', { style: 'position:fixed; left:0; top:0; width:600px;' }, bar); document.body.appendChild(box);
    const at = (/** @type {number} */ w) => { box.style.width = w + 'px'; bar.fitSides(); return [btn.hasAttribute('icon-only') ? '' : btn.labelEl.textContent, btn.querySelector('button').getAttribute('aria-label')]; };
    try {
      assert.deepEqual(at(600), [label, label]); const need = Math.ceil(btn.getBoundingClientRect().width); const gone = [];
      for (let w = need + 40; w > 20; w -= 4) { const said = at(w)[0]; if (gone[gone.length - 1] !== said) gone.push(said); } assert.deepEqual(gone, [label, 'Plan 1', ''], 'one step at a time'); assert.equal(at(600)[0], label, 'and back');
    } finally { box.remove(); }
    return 'ok';
  });

  test('build tools: a facility has a plan of its own: chosen in the storey menu or Hör till, followed by the plan, and left again (P-763)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t; const E4 = '3HgLy8Jdj4VA250KHCg0uu'; const asked = []; const plans = { [E4]: { axes: [{ id: 7, pts: [[0, 0], [1, 0]] }], outlines: [], fills: [], dimensions: [] } };
    let marked = [7, 8];
    const view = { drawn: () => [7], name: 'Plan 1' };
    const x = toolsOf(view, (key) => plans[key] || null, { facilities: () => [{ guid: E4, type: 'IfcRoad', name: 'E4', frame: { origin: [10, 0, 1], angle: 0 } }], onStorey: (key) => asked.push(key), marked: () => marked, setMarked: (ids) => { marked = ids; } });
    const menu = () => x.bar.strip.querySelector('[data-model-tools-storey]') || x.q('[data-model-tools-storey]');
    try {
      const entry = menu().items().find((i) => i.id === E4);
      assert.equal(entry && entry.label, 'E4', 'the road after the storeys');
      x.bar.use('column');
      entry.onSelect();
      assert.deepEqual([asked, x.bar.state.facility, x.bar.home()], [[E4], E4, E4], 'the plan is asked to follow');
      // The road's plan shows: what lies in it stays marked, and the menu says where one is.
      x.view.name = E4; x.bar.setStorey(E4);
      assert.deepEqual([marked, menu().getAttribute('data-model-tools-storey'), menu().getAttribute('label')], [[7], E4, t('model.edit.home.now', { name: 'E4' })]);
      assert.equal(menu().getAttribute('short'), 'E4', 'the button says whose plan shows');
      x.click([110, 10]);
      assert.deepEqual([x.op().storey, x.op().at], [E4, [1, 1]]);
      // A storey's plan shows again: the next column stands on it.
      menu().items().find((i) => i.id === 'Plan 2').onSelect(); x.view.name = 'Plan 2'; x.bar.setStorey('Plan 2');
      assert.deepEqual([asked[1], x.bar.state.facility, x.bar.home()], ['Plan 2', '', 'Plan 2']);
      // Back in 3D from the road's plan, the menu says the storey again.
      x.bar.use('column'); x.view.name = E4; x.bar.setStorey(E4); assert.equal(menu().getAttribute('data-model-tools-storey'), E4);
      delete x.view.name; delete x.view.drawn; x.bar.attach(); assert.deepEqual([menu().getAttribute('data-model-tools-storey'), menu().getAttribute('short')], ['Plan 2', null], 'and in 3D no name');
      assert.ok(!menu().items().some((i) => i.id === E4), 'no road without its plan or a tool for it');
      x.bar.use('column'); x.bar.state.facility = '';
      const home = x.q('[data-model-tools-home]'); home.value = E4; home.dispatchEvent(new Event('change'));
      assert.deepEqual(asked, [E4, 'Plan 2', E4], 'Hör till too');
    } finally { x.done(); }
  }, 30000);

  test('build tools: what lies in a road or a part of it is read in that one\'s own plan, and no storey\'s plan has it (P-763)', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'vag.ifc' });
    const road = m.add(`IFCROAD('${m.G()}',$,'E4',$,$,#${m.place(100, 50, 10)},$,$,.ELEMENT.,$)`);
    const part = m.add(`IFCROADPART('${m.G()}',$,'Körbana',$,$,#${m.place(110, 50, 10.5)},$,$,.ELEMENT.,.LONGITUDINAL.,.CARRIAGEWAY.)`);
    m.add(`IFCRELAGGREGATES('${m.G()}',$,$,$,#${road},(#${part}))`);
    const mast = (x, y, z, name) => m.add(`IFCCOLUMN('${m.G()}',$,'${name}',$,$,#${m.place(x, y, z)},#${m.box(0.2, 0.2, 3)},$,$)`);
    const [a, b] = [mast(103, 52, 10, 'M1'), mast(115, 52, 10.5, 'M2')];
    for (const [at, id] of [[road, a], [part, b]]) m.add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${m.G()}',$,$,$,(#${id}),#${at})`);
    const got = await D.require('data/ifc-step').plan(new TextEncoder().encode(m.text().replace("(('IFC4'))", "(('IFC4X3_ADD2'))")));
    const mid = (o) => [0, 1].map((k) => { const v = o.rings[0].map((p) => p[k]); return Math.round((Math.min(...v) + Math.max(...v)) * 500) / 1000; });
    assert.deepEqual(got.facilities.map((f) => [f.type, f.name, f.id, f.outlines.map((o) => [o.id, mid(o)])]), [['IfcRoad', 'E4', road, [[a, [3, 2]]]], ['IfcRoadPart', 'Körbana', part, [[b, [5, 2]]]]]);
    assert.ok(got.facilities.every((f) => /^[0-9A-Za-z_$]{22}$/.test(f.guid)) && got.storeys.every((s) => !s.guid && !s.outlines.some((o) => o.id === a || o.id === b)));
    // The handles and the tools' own buttons in 3D find it too.
    const at = D.require('viz/model-handles').elementIn(got, b);
    assert.deepEqual([at.type, at.storey.name], ['IfcColumn', 'Körbana']);
  }, 30000);

  test('build tools: a model\'s roads and their parts are read with where they lie', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'vag.ifc' });
    const road = m.add(`IFCROAD('${m.G()}',$,'E4',$,$,#${m.place(100, 50, 10)},$,$,.ELEMENT.,$)`); m.add(`IFCROADPART('${m.G()}',$,'Körbana',$,$,#${m.place(110, 50, 10.5)},$,$,.ELEMENT.,.LONGITUDINAL.,.CARRIAGEWAY.)`);
    const got = await D.require('data/ifc-step').summary(new TextEncoder().encode(m.text().replace("(('IFC4'))", "(('IFC4X3_ADD2'))")));
    assert.ok(road > 0);
    assert.deepEqual(got.facilities.map((x) => [x.type, x.name, x.frame.origin]), [['IfcRoad', 'E4', [100, 50, 10]], ['IfcRoadPart', 'Körbana', [110, 50, 10.5]]]);
  }, 30000);

  test('build tools: Kök och badrum fills a row along a wall with what is chosen and units, keeps it together, and places a single fitting by its back (P-430)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t; const fit = D.require('ui/bearbeta/fitout-tool');
    const row = fit.rowOf(3.6, fit.defaults());
    assert.deepEqual(row.map((x) => x.kind), ['fridge', 'dishwasher', 'sink', 'unit', 'unit', 'cooker'], 'the units first between the sink and the cooker');
    assert.deepEqual([row[5].from, row[5].width, fit.rowOf(2, fit.defaults()).needs], [3, 0.6, 2.4]);
    assert.ok(fit.rowOf(4.1, fit.defaults()).filter((x) => x.kind === 'unit').every((x) => x.width <= 0.6 && x.width > 0.4), 'units that fill what is left');
    const x = toolsOf();
    try {
      x.bar.use('fitout'); x.bare();
      assert.equal(x.hint(), 'model.edit.fitout.row.first');
      x.build('fitout.types').checked = false; x.build('fitout.types').dispatchEvent(new Event('change'));
      x.click([0, 0]); x.bar.tool.move(36, 0, {});
      assert.equal(x.seen.sketch.labels[0].text, t('model.edit.fitout.units', { n: 2, m: D.require('ui/i18n').formatNumber(3.6) }));
      x.click([36, 0]);
      assert.equal(x.error(), '');
      const made = x.cs.ops; const of = (type) => made.filter((o) => o.predefined_type === type);
      assert.deepEqual(['FRIDGE_FREEZER', 'DISHWASHER', 'SINK', 'ELECTRICCOOKER'].map((k) => of(k).length), [1, 1, 1, 1]);
      assert.deepEqual([of('SINK')[0].at, of('SINK')[0].z, of('ELECTRICCOOKER')[0].at, of('FRIDGE_FREEZER')[0].ifc_class], [[1.5, 0.3], 0.86, [3.3, 0.3], 'IfcElectricAppliance'], 'the room on the left');
      const tops = made.filter((o) => o.name === t('model.edit.fitout.part.top'));
      assert.deepEqual(tops.map((o) => [o.at[0], o.shape.x, o.z]), [[0.9, 0.6, 0.86], [2.4, 1.2, 0.86]], 'a worktop on each side of the sink');
      assert.equal(made.filter((o) => o.name === t('model.edit.fitout.part.wall')).length, 4, 'wall units but not over the fridge and the cooker');
      const whole = made[made.length - 1];
      assert.deepEqual([whole.tool, whole.ids.length, whole.predefined_type, whole.object_type], ['create_assembly', made.length - 1, 'USERDEFINED', t('model.edit.fitout.what.kitchen')]);
      x.q('[data-model-tools-undo]').click();
      assert.equal(x.cs.ops.length, 0, 'the whole kitchen in one Ångra');
      x.click([0, 0], [20, 0]);
      assert.deepEqual([x.error(), x.cs.ops.length], [t('model.edit.fitout.err.short', { m: D.require('ui/i18n').formatNumber(2.4) }), 0]);
      x.bar.use('fitout'); x.bar.use('fitout');
      x.set('fitout.what', 'bath');
      assert.equal(x.hint(), 'model.edit.fitout.single.first');
      x.click([20, 0], [20, 10]);
      assert.deepEqual([x.op().predefined_type, x.op().at, x.op().rotation, x.op().shape.x, x.op().shape.y], ['BATH', [2, 0.35], 0, 1.6, 0.7], 'its long side to the wall');
      x.set('fitout.what', 'toilet');
      x.click([0, 20], [10, 20]);
      const ring = x.op().shape.outline;
      assert.deepEqual([x.op().predefined_type, Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[1]))], ['TOILETPAN', 0, 0.65, 2.18], 'round in front, from the wall out');
      assert.ok(!/undefined|\{\w+\}|ai\.change/.test(D.require('ai/write-tools').describe(x.op())));
    } finally { x.done(); }
  }, 30000);

  test('build tools: Badrum sets a shower, a toilet and a washbasin along a wall with types of their sizes, and shows where a wheelchair turns (P-430)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t; const i18n = D.require('ui/i18n'); const fit = D.require('ui/bearbeta/fitout-tool');
    const o = Object.assign(fit.defaults(), { what: 'bathroom' });
    assert.deepEqual(fit.bathOf(2.46, o), [{ kind: 'shower', from: 0, width: 0.9 }, { kind: 'toilet', from: 1.1, width: 0.36 }, { kind: 'basin', from: 1.66, width: 0.6 }], 'the shower in the corner, the free length shared');
    assert.equal(fit.bathOf(2, o).needs, 2.16);
    assert.deepEqual(fit.bathOf(3, Object.assign({}, o, { wet: 'none', washer: true })).map((x) => x.kind), ['toilet', 'basin', 'washer']);
    // A room 2.5 m wide between walls: deep enough for the circle of a dwelling, or not for that of another building.
    const ring = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const room = (deep) => () => ({ axes: [], grids: [], dimensions: [], outlines: [[-0.2, -0.2, 2.7, 0], [-0.2, deep, 2.7, deep + 0.2], [-0.2, 0, 0, deep], [2.5, 0, 2.7, deep]].map((r, i) => ({ id: i + 1, type: 'IfcWall', from: 0, rings: [ring(...r)] })) });
    const words = (key, m) => t('model.edit.fitout.turn.' + key, { m: i18n.formatNumber(m, { minimumFractionDigits: 2 }) });
    for (const [deep, turn, want] of [[2.3, 'home', words('yes', 1.3)], [2.05, 'other', words('no', 1.5)], [2.5, 'other', words('yes', 1.5)], [1.5, 'home', words('no', 1.3)]]) {
      const x = toolsOf({}, room(deep));
      try {
        x.bar.use('fitout'); x.set('fitout.what', 'bathroom'); x.set('fitout.turn', turn);
        x.click([0, 0]); x.bar.tool.move(25, 0, {});
        assert.deepEqual(x.seen.sketch.labels.map((l) => l.text), [want], `${deep} m deep, ${turn}`);
      } finally { x.done(); }
    }
    const x = toolsOf({}, room(2.4));
    try {
      x.bar.use('fitout'); x.bare(); x.set('fitout.what', 'bathroom');
      assert.equal(x.hint(), 'model.edit.fitout.bathroom.first');
      x.click([0, 0], [25, 0]);
      assert.equal(x.error(), '');
      const ops = x.cs.ops; const made = ops.filter((s) => s.tool === 'create_element');
      assert.deepEqual(made.map((s) => [s.ifc_class, s.predefined_type]), [['IfcSanitaryTerminal', 'SHOWER'], ['IfcSanitaryTerminal', 'TOILETPAN'], ['IfcSanitaryTerminal', 'WASHHANDBASIN']]);
      assert.deepEqual(ops.filter((s) => s.tool === 'define_type_from_element').map((s) => [s.id, s.name]), made.map((s, i) => [s.ref, `${t('model.edit.fitout.what.' + ['shower', 'toilet', 'basin'][i])} ${['900 × 900 × 30', '360 × 650 × 420', '600 × 450 × 150'][i]} mm`]));
      const move = ops.find((s) => s.tool === 'transform_elements');
      assert.deepEqual([move.ids, move.dx, move.dy, Math.min(...made[1].shape.outline.map((p) => p[1]))], [[made[1].ref], 1.293333, 0, 0], 'the toilet, drawn at the origin of its type, stands with its back to the wall');
      const whole = ops[ops.length - 1];
      assert.deepEqual([whole.tool, whole.ids, whole.object_type], ['create_assembly', made.map((s) => s.ref), t('model.edit.fitout.what.bathroom')]);
      // The next bathroom of the same sizes takes the same types, and stands turned the other way.
      const before = ops.length;
      x.click([25, 60], [0, 60]);
      const next = x.cs.ops.slice(before);
      assert.deepEqual(next.map((s) => s.tool), ['create_element', 'create_element', 'create_element', 'create_assembly'], x.error());
      assert.deepEqual(next.slice(0, 3).map((s) => [s.type, s.shape, s.rotation]), ops.filter((s) => s.tool === 'define_type_from_element').map((s) => [s.ref, null, 180]));
      assert.deepEqual(next[1].at, [1.206667, 6]);
      x.q('[data-model-tools-undo]').click();
      assert.equal(x.cs.ops.length, before, 'the whole bathroom in one Ångra');
      for (const s of x.cs.ops) assert.ok(!/undefined|\{\w+\}|ai\.change/.test(D.require('ai/write-tools').describe(s)), D.require('ai/write-tools').describe(s));
    } finally { x.done(); }
  }, 30000);

  test('build tools: a kitchen goes round a corner or has an island, with the corner unit and the worktops where they belong (P-430)', async (assert) => {
    await ai();
    const i18n = D.require('ui/i18n'); const t = i18n.t; const word = (k) => t('model.edit.fitout.part.' + k); const fit = D.require('ui/bearbeta/fitout-tool');
    const label = (n, m) => t('model.edit.fitout.units', { n, m: i18n.formatNumber(m) });
    const x = toolsOf();
    try {
      x.bar.use('fitout'); x.build('fitout.types').checked = false; x.build('fitout.types').dispatchEvent(new Event('change'));
      assert.equal(x.build('fitout.leg'), null, 'a straight one has no other side');
      x.set('fitout.form', 'corner');
      x.click([0, 0]); x.bar.tool.move(36, 0, {});
      assert.equal(x.seen.sketch.labels[0].text, label(4, 5.4), 'one unit in the row, the corner and two along the next wall');
      x.click([36, 0]);
      assert.equal(x.error(), '');
      const of = (name) => x.cs.ops.filter((o) => o.name === name && o.tool === 'create_element').map((o) => [o.at, o.rotation, o.shape.x, o.shape.y]);
      assert.deepEqual(of(word('corner')), [[[3.3, 0.3], 0, 0.6, 0.6]]);
      assert.deepEqual(of(word('unit')).slice(-2), [[[3.3, 0.9], 90, 0.6, 0.6], [[3.3, 1.5], 90, 0.6, 0.6]], 'their backs to the next wall');
      assert.deepEqual(of(word('top')).slice(-2), [[[3.3, 0.3], 0, 0.6, 0.6], [[3.3, 1.2], 90, 1.2, 0.6]], 'a worktop over the corner and one over the other side');
      const n = x.cs.ops.length;
      x.set('fitout.leg', 0.7); x.click([0, 0], [36, 0]);
      assert.deepEqual([x.error(), x.cs.ops.length], [t('model.edit.fitout.err.leg', { m: i18n.formatNumber(0.75) }), n]);
    } finally { x.done(); }
    const ring = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const room = () => ({ axes: [], grids: [], dimensions: [], outlines: [[-0.2, -0.2, 3.8, 0], [-0.2, 5, 3.8, 5.2], [-0.2, 0, 0, 5], [3.6, 0, 3.8, 5]].map((r, i) => ({ id: i + 1, type: 'IfcWall', from: 0, rings: [ring(...r)] })) });
    const y = toolsOf({}, room);
    try {
      y.bar.use('fitout'); y.build('fitout.types').checked = false; y.build('fitout.types').dispatchEvent(new Event('change')); y.set('fitout.form', 'island');
      y.click([0, 0]); y.bar.tool.move(36, 0, {});
      assert.deepEqual(y.seen.sketch.labels.map((l) => l.text), [label(5, 5.4), t('model.edit.fitout.turn.yes', { m: i18n.formatNumber(1.3, { minimumFractionDigits: 2 }) })], 'a wheelchair turns between the row and the island');
      y.click([36, 0]);
      assert.deepEqual(y.cs.ops.filter((o) => o.name === word('unit')).slice(-3).map((o) => [o.at, o.shape.y]), [[[1.2, 2.35], 0.9], [[1.8, 2.35], 0.9], [[2.4, 2.35], 0.9]]);
      assert.equal(y.cs.ops.filter((o) => o.name === word('wall')).length, 4, 'no wall units over the island');
      assert.deepEqual(fit.legsOf([0, 0], [3.6, 0], Object.assign(fit.defaults(), { form: 'island', islandLength: 0.05 })).of, 'island');
    } finally { y.done(); }
  }, 30000);

  test('build tools: the turning circle keeps clear of what waits in the change set, stands on a level shower, and the file\'s own types are taken again (P-430)', async (assert) => {
    await ai();
    const i18n = D.require('ui/i18n'); const t = i18n.t; const fit = D.require('ui/bearbeta/fitout-tool');
    const words = (key) => t('model.edit.fitout.turn.' + key, { m: i18n.formatNumber(1.3, { minimumFractionDigits: 2 }) });
    const ring = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    const room = () => ({ axes: [], grids: [], dimensions: [], outlines: [[-0.2, -0.2, 2.7, 0], [-0.2, 1.9, 2.7, 2.1], [-0.2, 0, 0, 1.9], [2.5, 0, 2.7, 1.9]].map((r, i) => ({ id: i + 1, type: 'IfcWall', from: 0, rings: [ring(...r)] })) });
    const own = [{ ref: '1TypeOfTheFile00000001', cls: 'IfcSanitaryTerminal', predefined: 'WASHHANDBASIN', name: `${t('model.edit.fitout.what.basin')} 600 × 450 × 150 mm` }];
    const x = toolsOf({}, room, { pieceTypes: () => own });
    try {
      const turns = () => { x.set('fitout.what', 'bathroom'); x.click([0, 0]); x.bar.tool.move(25, 0, {}); const got = x.seen.sketch.labels.map((l) => l.text); x.bar.use('fitout'); x.bar.use('fitout'); return got; };
      const raise = (v) => { x.set('fitout.what', 'shower'); x.set('fitout.height', v); };
      x.bar.use('fitout'); raise(0.15);
      assert.deepEqual(turns(), [words('yes')], 'beside a raised shower');
      x.set('fitout.what', 'washer'); x.click([25, 16], [19, 16]);
      assert.equal(x.error(), '');
      const standing = fit.waitingOf(x.cs.ops, x.cs.ops[0].storey || null, []).map((r) => [Math.min(...r.map((p) => p[0])), Math.max(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[1]))].map((v) => Math.round(v * 1000) / 1000));
      assert.deepEqual(standing, [[1.9, 2.5, 1.3, 1.9]], 'the washing machine that waits');
      assert.deepEqual(turns(), [words('no')], 'no room left beside it');
      raise(0.03);
      assert.deepEqual(turns(), [words('yes')], 'on the level shower');
      x.set('fitout.what', 'bathroom'); const before = x.cs.ops.length; x.click([0, 0], [25, 0]);
      const next = x.cs.ops.slice(before);
      assert.equal(x.error(), '');
      assert.deepEqual(next.filter((o) => o.predefined_type === 'WASHHANDBASIN' || o.type).map((o) => [o.type, o.shape]), [[own[0].ref, null]], 'the washbasin of the file\'s type');
      assert.equal(next.filter((o) => o.tool === 'define_type_from_element').length, 2, 'types only for the shower and the toilet');
      // What waits, of the file's type by the size in its name and of a type of the change set: both stand where they were set.
      assert.equal(fit.waitingOf(x.cs.ops, x.cs.ops[0].storey || null, own).length, 3, 'the machine, the toilet and the washbasin; the level shower is floor');
      const basin = next.find((o) => o.type); const at = fit.waitingOf([basin], basin.storey || null, own)[0];
      assert.ok(Math.abs(Math.min(...at.map((p) => p[1]))) < 1e-6 && Math.abs(Math.max(...at.map((p) => p[1])) - 0.45) < 1e-6, 'its back to the wall');
      assert.deepEqual(fit.waitingOf(x.cs.ops.concat([{ tool: 'delete_elements', ids: [basin.ref] }]), basin.storey || null, own).length, 2, 'gone when a later step takes it away');
    } finally { x.done(); }
  }, 30000);

  test('build tools: a bathroom placed before the model\'s types have been read waits for them (P-1305)', async (assert) => {
    await ai(); const t = D.require('ui/i18n').t; const own = /** @type {any[]} */ ([]); let read = /** @type {any} */ (null); const reading = new Promise((resolve) => { read = resolve; }); let pending = /** @type {any} */ (reading);
    const x = toolsOf({}, undefined, { pieceTypes: () => own, modelRead: () => pending });
    try {
      x.bar.use('fitout'); x.bare(); x.set('fitout.what', 'washer'); x.click([0, 0], [6, 0]); assert.deepEqual([x.cs.ops.length, x.error(), x.hint()], [0, '', 'model.edit.fitout.reading']);
      const { name } = (() => { const y = toolsOf(); try { y.bar.use('fitout'); y.set('fitout.what', 'washer'); y.click([0, 0], [6, 0]); return y.cs.ops.find((o) => o.tool === 'define_type_from_element'); } finally { y.done(); } })();
      own.push({ ref: '1TypeOfTheFile00000001', cls: 'IfcElectricAppliance', predefined: 'WASHINGMACHINE', name }); pending = null; read(); await reading; await new Promise((r) => setTimeout(r, 0));
      assert.deepEqual([x.cs.ops.map((o) => [o.tool, o.type]), x.error()], [[['create_element', own[0].ref]], ''], t('model.edit.fitout.reading'));
    } finally { x.done(); }
  }, 30000);

  test('build tools: Bruttoarea makes a room of the kind GFA of the corners drawn, with its area in Pset_SpaceCommon (P-430)', async (assert) => {
    await ai();
    const x = toolsOf();
    try {
      x.bar.use('grossarea');
      x.click([0, 0], [100, 0], [100, 80]);
      assert.equal(x.hint(), 'model.edit.grossarea.close');
      x.click([0, 80], [0, 0]);
      assert.equal(x.error(), '');
      const [space, props] = x.cs.ops;
      assert.deepEqual([space.tool, space.ifc_class, space.predefined_type, space.parent, space.name], ['create_spatial', 'IfcSpace', 'GFA', 'Plan 1', D.t('model.edit.grossarea.name', { n: 1 })]);
      assert.deepEqual([props.tool, props.ids, props.pset, props.properties], ['set_properties', ['new-1'], 'Pset_SpaceCommon', { GrossPlannedArea: 80 }]);
      assert.equal(x.hint(), 'model.edit.grossarea.first');
      x.q('[data-model-tools-undo]').click();
      assert.equal(x.cs.ops.length, 0);
    } finally { x.done(); }
  }, 30000);

  test('build tools: Takkupa on the face of the roof clicked, of the change set or the model, in plan and by the slope in 3D (P-473)', async (assert) => {
    await ai();
    const t = D.require('ui/i18n').t;
    const build = D.require('ui/bearbeta/build-tools');
    // The way a face falls: a gable, a shed and a hip from their steps, and a gable from its faces in plan.
    const outline = [[0, 0], [10, 0], [10, 8], [0, 8]];
    const side = (p, op) => build.sideOfStep(p, Object.assign({ outline, overhang: 0.4 }, op));
    assert.deepEqual([side([5, 1], { shape: 'gable' }), side([5, 7], { shape: 'gable' }), side([1, 4], { shape: 'gable', direction: 90 }), side([5, 1], { shape: 'gable', direction: 30 })], ['-y', '+y', '-x', null]);
    assert.deepEqual([side([5, 7], { shape: 'shed' }), side([5, 7], { shape: 'shed', direction: 0 }), side([5, 1], { shape: 'flat' })], ['-y', '+x', null]);
    assert.deepEqual([side([1, 4], { shape: 'hip' }), side([9, 4], { shape: 'hip' }), side([5, 1], { shape: 'hip' }), side([20, 4], { shape: 'hip' })], ['-x', '+x', '-y', null]);
    const faces = [[[0, 0], [10, 0], [10, 4], [0, 4]], [[0, 4], [10, 4], [10, 8], [0, 8]]];
    assert.deepEqual([build.sideOf([5, 1], faces), build.sideOf([5, 7], faces), build.sideOf([5, 1], faces.slice(0, 1))], ['-y', '+y', null]);
    const x = toolsOf();
    try {
      const roof = D.require('ai/write-tools').call(x.cs, 'create_roof', { storey: 'Plan 1', shape: 'gable', outline, pitch: 35, overhang: 0.4, thickness: 0.25 }).ref;
      x.bar.use('dormer');
      assert.equal(x.hint(), 'model.edit.dormer.pick');
      x.click([300, 300]);
      assert.equal(x.error(), t('model.edit.dormer.noroof'));
      x.click([32, 12]);
      assert.equal(x.error(), '');
      const { roof_id: id, side: fell, center, shape, width, window_width: glass, window_height: high } = x.op();
      assert.deepEqual([x.op().tool, id, fell, center, shape, width, glass, high], ['create_dormer', roof, '-y', 3.2, 'gable', 1.8, 0.9, null]);
      x.set('dormer.shape', 'shed');
      assert.equal(x.build('dormer.pitch').value, '10', 'a shed dormer starts gentler');
      x.set('dormer.window', ''); x.set('dormer.side', '+y');
      assert.ok(!x.build('dormer.sill'), 'no window, no sill');
      x.click([70, 12]);
      assert.deepEqual([x.op().side, x.op().center, x.op().pitch, x.op().window_width], ['+y', 7, 10, null], 'the face chosen before the one read');
    } finally { x.done(); }
    // A roof of the model: in plan from its slabs' outlines, in 3D from the surface's slope.
    const planOf = (name) => (name === 'Plan 1' ? { name, axes: [], outlines: faces.map((r, i) => ({ id: 41 + i, type: 'IfcSlab', whole: 40, rings: [r] })) } : null);
    const plan = toolsOf({ axisOf: () => null, hitsAt: (_x, _y, _take, _others, over) => (over ? [42] : []), pickAt: () => 40, wholeOf: () => 40 }, planOf);
    try {
      plan.bar.use('dormer'); plan.click([50, 70]);
      assert.deepEqual([plan.op().roof_id, plan.op().side, plan.op().center], [40, '+y', 5]);
    } finally { plan.done(); }
    const solid = toolsOf({ pickAt: () => 41, snapIn3d: (px, py) => ({ at: [px / 10, py / 10, 3 + (px / 10) * 0.7] }) }, planOf);
    try {
      solid.bar.use('dormer'); solid.click([20, 30]);
      assert.deepEqual([solid.op().roof_id, solid.op().side, solid.op().center], [40, '-x', 3], 'the face rises toward +x, so it falls toward -x');
    } finally { solid.done(); }
  }, 30000);

  test('build tools: a name used twice, a profile too thick, a steep ramp and a rail too wide are refused in the app\'s words (P-1518)', async (assert) => {
    await ai();
    const words = D.require('ai/core-words').wordsOf; const { t, formatNumber } = D.require('ui/i18n');
    for (const [text, key, values] of [
      ['this change set makes a building named Grannhus already; give the new one another name', 'twice.name', { name: 'Grannhus' }],
      ['this change set makes a phase named Rivning in that schedule already; a schedule takes one phase of a name', 'twice.name', { name: 'Rivning' }],
      ["#5 is a wall type of the same name already; give its ref as type, or choose another name", 'twice.type', { type: '#5' }],
      ['the eaves must lie at least 0.1 m above the base (0 m) and below the top (4.5 m); 5 m does not', 'eaves.between', { least: formatNumber(0.1), low: '0', high: formatNumber(4.5), value: '5' }],
      ['shape.wall 0.2 m leaves no hollow in 0.1 × 0.3 m', 'profile.thick', { thickness: formatNumber(0.2) }],
      ['shape.flange 0.2 m is too thick for the depth y 0.1 m', 'profile.thick', { thickness: formatNumber(0.2) }],
      ['ramp.rise 2 m must be less than its length, 1.5 m: a steeper way up is a stair', 'ramp.steep', { rise: '2', length: formatNumber(1.5) }],
      ["railing.rail 0.6 m must be less than half the height, 1 m", 'railing.rail', { width: formatNumber(0.6), height: '1' }],
    ]) assert.equal(words(text), t('core.err.' + key, values), key);
    return 'ok';
  });

  test('build tools: the core\'s refusals of a dormer and a curtain wall in the app\'s words', async (assert) => {
    await ai();
    const words = D.require('ai/core-words').wordsOf; const t = D.require('ui/i18n').t;
    assert.equal(words("the dormer does not fit on the roof's face toward -y: keep it below the ridge and between the face's hips or ends; make it narrower or lower, or move center"), t('core.err.dormer.fit'));
    const { i18n } = D.require('ui/base'); const cm = (/** @type {number} */ v) => i18n.formatNumber(v, { maximumFractionDigits: 4 }); const fit = "the dormer does not fit on the roof's face toward -y: keep it below the ridge and between the face's hips or ends; make it narrower or lower, or move center; it fits ";
    assert.deepEqual([words(fit + 'at most 1.35 m high'), words(fit + 'at most 1.05 m wide'), words(fit + 'at most 1.35 m high or at most 1.05 m wide')], [t('core.err.dormer.fit.high', { high: cm(1.35) }), t('core.err.dormer.fit.wide', { most: cm(1.05) }), t('core.err.dormer.fit.both', { high: cm(1.35), most: cm(1.05) })], 'and how large it may be (G403)');
    assert.equal(words("a dormer goes on a gable, hip or shed roof of create_roof's form, not on roof #81 (another form)"), t('core.err.dormer.roof', { roof: '81' }));
    assert.equal(words("roof #3855 'Tak' carries dormers, or openings cut otherwise than create_slab_opening cuts them, in a face that would change under them: delete them first, or keep that face's side, pitch and place"), t('core.err.dormer.carried', { roof: "#3855 'Tak'" }));
    assert.equal(words('a dormer goes on a gable, hip or shed roof, not on new-3, a flat roof'), t('core.err.dormer.roof', { roof: 'new-3' }));
    assert.equal(words("a shed dormer's pitch must be more than 0 and at least 2 degrees gentler than the roof's (12 degrees)"), t('core.err.dormer.shed', { pitch: '12' }));
    assert.equal(words('100 bays by 5 rows are 500 panels; at most 200 in one curtain wall, so give fewer or make several'), t('core.err.curtain.many', { n: '100', m: '5', panels: '500', most: '200' }));
    assert.equal(words('curtain.bay_width 0.1 m divides 30 m into 300; at most 100, so give a larger spacing'), t('core.err.curtain.spacing', { span: '30', n: '300', most: '100' }));
  });
})();

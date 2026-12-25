// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The forms of core 1.62.0 (P-753): their steps through ai/write-tools, the core's refusals and remarks in the app's words, the line a run
 * follows (data/run-line), the tools Rördelar, Regelstomme, Byglar, Armeringsjärn, Rita rum and Element från annan fil in Bygg with a
 * view stubbed without WebGL, the kabelstege and the bent pipe of the pipe tool, Ny typ's pipes, ducts and cables and, with Python, that
 * IfcOpenShell writes every form and both of the app's readers draw it. No network calls.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => { Promise.resolve(D.ensure(['ai'], resolve)).catch(reject); });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const made = [];
  const load = async (file) => { const ds = await D.require('io/import').run(file, { format: 'model' }, null, file.name); made.push(ds.id); return ds; };
  const clean = async () => { for (const id of made.splice(0)) await D.require('data/datasets').remove(id).catch(() => {}); };

  /** Bygg over a plan seen from above, a pixel a decimetre; `state.under` is the element at the pointer. */
  function toolsOf(state = /** @type {any} */ ({}), more = {}) {
    const w = D.require('ai/write-tools'); const cs = w.create('runs');
    const TYPES = { 1: 'IfcPipeSegment', 2: 'IfcPipeSegment', 3: 'IfcWall', 4: 'IfcBeam', 5: 'IfcDoor', 6: 'IfcDuctSegment' };
    const seen = { sketch: /** @type {any} */ (null), picked: /** @type {any[]} */ ([]) };
    const view = { rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => state.under || null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, typeOf: (id) => TYPES[id] || '', draftOn: () => !!state.draft,
      select(ids) { seen.picked = ids; }, setSketch(x) { seen.sketch = x; }, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create(Object.assign({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, schema: () => 'IFC4', shapeOf: async () => state.shape || null, add: (name, args) => w.call(cs, name, args) }, more));
    document.body.appendChild(bar.el);
    const q = (sel) => /** @type {any} */ (bar.el.querySelector(sel));
    const field = (key) => q(`[data-model-tools-form="${key}"]`) || q(`[data-model-tools-build="${key}"]`);
    return { cs, bar, seen, q, field, op: () => { const op = Object.assign({}, cs.ops[cs.ops.length - 1]); delete op.ref; delete op.refs; return op; },
      set: (key, value) => { const el = field(key); if (!el) throw new Error('no field ' + key); el.value = String(value); el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); },
      click: async (...pts) => { for (const [x, y] of pts) { bar.tool.click(x, y, {}); await wait(0); await wait(0); } },
      hint: () => q('[data-model-tools-step]').getAttribute('data-model-tools-step'), error: () => (q('[data-model-tools-error]') ? q('[data-model-tools-error]').textContent : ''),
      /** Every field has a tip and every text is there. */
      said: (assert, tool) => {
        const own = Array.from(bar.el.querySelectorAll(`[data-model-tools-form^="${tool}."], [data-model-tools-build^="${tool}."]`));
        assert.ok(own.length > 0, tool + ' has fields');
        for (const f of own) assert.ok(f.getAttribute('title') || f.getAttribute('data-tip') || f.querySelector('[data-tip]') || !/^DM-(INPUT|SELECT|BUTTON)$/.test(f.tagName), (f.getAttribute('data-model-tools-form') || f.getAttribute('data-model-tools-build')) + ' has a tip');
        assert.ok(!/model\.edit\.|\{\w+\}/.test(bar.el.textContent + bar.options.textContent), tool + ': every text is there');
      },
      done: () => { bar.destroy(); bar.el.remove(); } };
  }

  test('run forms: every tool that makes a class has the words for its new element', async (assert) => {
    await ai();
    const tools = D.require('ui/bearbeta/model-tools'); const i18n = D.require('ui/i18n');
    assert.deepEqual(Object.keys(tools.CLASSES).filter((k) => tools.CLASSES[k] && !i18n.has('model.edit.new.' + k)), []);
  });

  test('run forms: the write tools take bends, ports, fittings, a cut, another file\'s element, a drawn room, a frame and bars, and refuse what cannot be', async (assert) => {
    await ai();
    const w = D.require('ai/write-tools'); const cs = w.create('runs');
    const step = (tool, args) => { const out = w.call(cs, tool, args); assert.ok(out.ok, tool + ': ' + JSON.stringify(out)); const op = Object.assign({}, cs.ops[cs.ops.length - 1]); delete op.ref; delete op.refs; return op; };
    const refused = (tool, args) => { const n = cs.ops.length; const out = w.call(cs, tool, args); assert.ok(out.error, `${tool} ${JSON.stringify(args)}: ${JSON.stringify(out)}`); assert.equal(cs.ops.length, n); };
    assert.deepEqual(step('create_fitting', { kind: 'bend', segments: [1, 2], radius: 0.15, length: null, name: null, type: null, predefined_type: null }), { tool: 'create_fitting', kind: 'bend', segments: [1, 2], radius: 0.15 });
    refused('create_fitting', { kind: 'cross', segments: [1, 2] }); refused('create_fitting', { kind: 'bend', segments: [1] }); refused('create_fitting', { kind: 'bend', segments: [1, 1] });
    assert.deepEqual(step('split_segment', { id: 1, at: 1.5, gap: null }), { tool: 'split_segment', id: 1, at: 1.5 });
    refused('split_segment', { id: 1, at: 0 });
    assert.deepEqual(step('append_element', { library: 'L', element: 'Panna', storey: 'Plan 1', at: [1, 2], z: null, rotation: 90, name: null }), { tool: 'append_element', library: 'L', element: 'Panna', storey: 'Plan 1', at: [1, 2], rotation: 90 });
    assert.deepEqual(step('create_wall_framing', { id: 3, spacing: 0.6, thickness: null, layer: null, top_plates: 2, header: null, name: null, material: null, material_category: null }), { tool: 'create_wall_framing', id: 3, spacing: 0.6, top_plates: 2 });
    step('create_reinforcing_bar', { storey: 'Plan 1', path: [[0, 0, 0], [3, 0, 0]], diameter: 0.012, count: 3, spacing: 0.2, direction: [0, 1, 0] });
    refused('create_reinforcing_bar', { storey: 'Plan 1', path: [[0, 0, 0]], diameter: 0.012 });
    step('create_stirrups', { id: 4, spacing: 0.2, diameter: 0.008, cover: 0.03 });
    const room = step('create_spatial', { ifc_class: 'IfcSpace', parent: 'Plan 1', name: '101', outline: [[0, 0], [4, 0], [4, 3]], height: 2.4 });
    assert.deepEqual([room.outline.length, room.height], [3, 2.4]);
    const pipe = step('create_element', { storey: 'Plan 1', ifc_class: 'IfcPipeSegment', name: 'R', shape: { profile: 'circle', radius: 0.05, path: [[0, 0, 2], [3, 0, 2], [3, 3, 2]], bend: 0.15 }, ports: { system_type: 'HEATING' } });
    assert.deepEqual([pipe.shape.bend, pipe.ports.system_type], [0.15, 'HEATING']);
    const { t } = D.require('ui/i18n');
    for (const op of cs.ops) { const said = w.describe(op); assert.ok(said && !/ai\.change|undefined|\{/.test(said), String(said)); }
    assert.ok(w.describe(cs.ops.find((o) => o.tool === 'create_wall_framing')).includes(t('ai.change.create_wall_framing.follow')), 'the frame is said not to follow the wall');
    // The catalogue's own examples of the six, every one taken.
    const catalogue = JSON.parse(await D.assets.loadText('python/ifc-model-ops/model-ops.json'));
    for (const o of catalogue.operations.filter((x) => ['create_fitting', 'split_segment', 'append_element', 'create_wall_framing', 'create_reinforcing_bar', 'create_stirrups'].includes(x.name))) for (const e of o.examples) {
      const out = w.call(w.create('one'), o.name, e.tool); assert.ok(out.ok, o.name + ': ' + JSON.stringify(out));
    }
  });

  test('run forms: the core\'s refusals and remarks on runs, fittings, frames, bars and drawn rooms are said in the app\'s words', async (assert) => {
    await ai();
    const words = D.require('ai/core-words'); const { t, formatNumber } = D.require('ui/i18n');
    /** The numbers as the language writes them, 0,02 in Swedish. */
    const written = (values) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, /^-?\d+\.\d+$/.test(v) ? formatNumber(Number(v), { maximumFractionDigits: 4 }) : v]));
    for (const [text, key, values] of [
      ['a bend of the radius 0.02 m is too tight at point 2 of the path: the profile reaches 0.05 m inward', 'core.err.run.tight', { radius: '0.02', n: '2', least: '0.05' }],
      ["#4 'R1' runs round in a ring and has no ends", 'core.err.run.ring', { element: "#4 'R1'" }],
      ["1.2 m along #4 'R1' is in a bend or at a corner; cut a straight stretch", 'core.err.run.cutbend', { at: '1.2', element: "#4 'R1'" }],
      ['the two sections are turned 30 degrees to each other', 'core.err.fit.turned', { angle: '30' }],
      ['the branch leaves the run at 10 degrees; a tee takes 30 to 150', 'core.err.fit.branchangle', { angle: '10', least: '30', most: '150' }],
      ["library 'Produkter' has no element 'Panna'", 'core.err.lib.none', { library: "'Produkter'", name: 'Panna' }],
      ["the outline overlaps the space '101'", 'core.err.overlap', { name: '101' }],
      ['the outline crosses itself or encloses less than 0.1 m²', 'core.err.outline', { least: '0.1' }],
      ["id must name a wall, not the IfcSlab #9 'B1'", 'core.err.frame.wall', { cls: 'IfcSlab', element: "#9 'B1'" }],
      ['the frame would have 900 parts, at most 500', 'core.err.frame.many', { n: '900', most: '500' }],
      ['the bar turns 170 degrees at point 2 of path; a bend is at most 160', 'core.err.bar.sharp', { angle: '170', n: '2', most: '160' }],
      ["#5 'A' and #6 'B' run in the same direction, so no bend joins them; a transition joins two in one line", 'core.err.fit.same', { elements: `#5 'A' ${D.require('ui/i18n').t('core.and')} #6 'B'` }],
      ["the model has a building named 'Granne' already (#703); give the new one another name", 'core.err.building.taken', { q: "'", name: 'Granne' }],
      ['the stirrups do not fit in the section 0.05 × 0.05 m', 'core.err.bar.fit', { x: '0.05', y: '0.05' }],
      // Alignments and what follows them (core 1.62.0, P-82, P-83).
      ["create_alignment needs IFC 4.3: IFC4 has no alignments with design parameters", 'core.err.line.schema', { schema: 'IFC4' }],
      ["the model has an alignment named 'Spår 1' already; give another name, or change it with edit_alignment", 'core.err.line.twin', { name: 'Spår 1' }],
      ["the station 12 m is at 2 places on the alignment 'Spår 1'; give distance (10, 40)", 'core.err.line.stations', { value: '12', n: '2', name: 'Spår 1', list: '10, 40' }],
      ["the station 12 m is not on the alignment 'Spår 1'", 'core.err.line.station', { value: '12', name: 'Spår 1' }],
      ['from 10 to 90 m is not a stretch of the line, which is 55 m long', 'core.err.line.stretch', { from: '10', to: '90', length: '55' }],
      ["no storey named 'Plan 9'; the storeys, facilities and facilities' parts are 'E4', 'Plan 1'", 'core.err.noplace', { storey: 'Plan 9', storeys: "'E4', 'Plan 1'" }],
      ['no two of the walls are joined or meet end to end', 'core.err.join.noends', {}],
    ]) assert.equal(words.wordsOf(text), t(key, written(values)), key);
    for (const [text, key, values] of [
      ["new-9 'C1' is cut in two at the tee: #1325 'C1' goes on beyond it (GlobalId 3zZtT8NT954udT1kxxzjv$)", 'core.note.fit.cut', { element: "new-9 'C1'", rest: "#1325 'C1'" }],
      ["new-15 'Stomme' lies in the whole thickness of new-14 'YV1': 11 studs 0.045 × 0.145 m, 13 parts; it does not follow when the wall changes", 'core.note.frame', { frame: "new-15 'Stomme'", wall: "new-14 'YV1'", n: '11', x: '0.045', y: '0.145', parts: '13' }],
      ["new-16 'Järn': 3 bars 16 mm, 4.566 m each along the axis", 'core.note.bar', { element: "new-16 'Järn'", n: '3', diameter: '16', length: '4.566' }],
      ["IfcSpace '101' has the shape of its outline, 10 m², 2.4 m high", 'core.note.outline', { cls: 'IfcSpace', name: '101', area: '10', height: '2.4' }],
      ["the profile is swept past a corner of the line, 50, 52 m along it, without a mitre of its own: IFC mitres it there, but programs draw it differently", 'core.note.line.swept', { list: '50, 52' }],
      ["IfcCourse #108 'Slitlager' is swept along the line in a form that is not read, so its corners stay as they are; make it anew", 'core.note.line.unread', { element: "IfcCourse #108 'Slitlager'" }],
      ["3 elements stood along the alignment 'Spår 1'; they keep their places without it", 'core.note.line.left', { n: '3', name: 'Spår 1' }],
      ["IfcColumn #90 'S1' was moved, so the file no longer says that the alignment places it (IfcRelPositions); place_along puts it along the line again", 'core.note.line.moved', { element: "IfcColumn #90 'S1'" }],
      ['12 second-level boundaries of 2 spaces', 'core.note.bounds.made', { n: '12', m: '2' }],
    ]) assert.equal(words.noteOf(text), t(key, written(values)), key);
  });

  /** A run three metres along x, round a bend of the radius 0.2 and two metres along y, at the point (1, 1). */
  const RUN = { placement: { o: [1, 1, 2], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }, items: [
    { kind: 'extrusion', depth: 3, dir: [0, 0, 1], frame: { o: [0, 0, 0], x: [0, 1, 0], y: [0, 0, 1], z: [1, 0, 0] } }, { kind: 'revolved', angle: 90 },
    { kind: 'extrusion', depth: 2, dir: [0, 0, 1], frame: { o: [3.2, 0.2, 0], x: [0, 0, 1], y: [1, 0, 0], z: [0, 1, 0] } }] };

  test('run line: a click says how far along a run it lies, past its bends, and a body made in another way has no line', async (assert) => {
    await ai();
    const line = D.require('data/run-line'); const got = line.lineOf(RUN);
    assert.ok(got && got.stretches.length === 2);
    assert.ok(Math.abs(got.length - (5 + 0.1 * Math.PI)) < 1e-6, 'the bend along its arc: ' + got.length);
    const down = (x, y) => ({ origin: [x, y, 50], direction: [0, 0, -1] });
    assert.equal(line.along(got, down(2.5, 1.02)), 1.5);
    assert.ok(Math.abs(line.along(got, down(4.2, 2.2)) - (3 + 0.1 * Math.PI + 1)) < 1e-5, 'past the bend');
    assert.equal(line.along(got, down(2.53, 1), 0.1), 1.5, 'in whole steps');
    assert.deepEqual([line.lineOf(null), line.lineOf({ placement: RUN.placement, items: [{ kind: 'brep' }] })], [null, null]);
  });

  test('run forms: Rördelar joins the two clicked, and cuts one where it is clicked or at the distance typed', async (assert) => {
    await ai();
    const { t } = D.require('ui/i18n'); const state = /** @type {any} */ ({ under: 3, shape: RUN }); const x = toolsOf(state);
    try {
      x.bar.use('fitting'); x.said(assert, 'fitting');
      assert.equal(x.hint(), 'model.edit.fitting.pick');
      await x.click([10, 10]);
      assert.deepEqual([x.cs.ops.length, x.error()], [0, t('model.edit.fitting.pick')], 'a wall is no run');
      state.under = 1; await x.click([10, 10]);
      assert.deepEqual([x.seen.picked, x.hint()], [[1], 'model.edit.fitting.second']);
      state.under = 6; await x.click([20, 10]);
      assert.deepEqual([x.cs.ops.length, x.error()], [0, t('model.edit.fitting.mixed')], 'a duct is not joined to a pipe');
      x.set('fitting.radius', '0,15'); state.under = 2; await x.click([30, 10]);
      assert.deepEqual([x.error(), x.op()], ['', { tool: 'create_fitting', kind: 'bend', segments: [1, 2], radius: 0.15 }]);
      x.set('fitting.kind', 'transition'); x.said(assert, 'fitting'); x.set('fitting.length', '0.3');
      state.under = 1; await x.click([10, 10]); state.under = 2; await x.click([30, 10]);
      assert.deepEqual(x.op(), { tool: 'create_fitting', kind: 'transition', segments: [1, 2], length: 0.3 });
      x.set('fitting.kind', 'tee'); x.set('fitting.length', ''); x.said(assert, 'fitting');
      assert.equal(x.hint(), 'model.edit.fitting.run');
      state.under = 1; await x.click([10, 10]); assert.equal(x.hint(), 'model.edit.fitting.branch'); state.under = 2; await x.click([30, 10]);
      assert.deepEqual(x.op(), { tool: 'create_fitting', kind: 'tee', segments: [1, 2] });
      x.set('fitting.kind', 'split'); x.said(assert, 'fitting');
      state.under = 1; const n = x.cs.ops.length; await x.click([25, 10]);
      await waitFor(() => x.cs.ops.length > n, 5000, 'the cut');
      assert.deepEqual([x.op().tool, x.op().id, x.op().at], ['split_segment', 1, 1.5]);
      state.shape = null; const m = x.cs.ops.length; await x.click([25, 10]); await wait(50);
      assert.deepEqual([x.cs.ops.length, x.error()], [m, t('model.edit.fitting.at.needed')], 'a body without a line needs the distance');
      x.set('fitting.at', '2'); x.set('fitting.gap', '0.1'); await x.click([25, 10]); await wait(50);
      assert.deepEqual(x.op(), { tool: 'split_segment', id: 1, at: 2, gap: 0.1 });
    } finally { x.done(); }
  }, 30000);

  test('run forms: Regelstomme frames the wall clicked and says that it does not follow it, and Byglar stirrups the beam clicked', async (assert) => {
    await ai();
    const { t } = D.require('ui/i18n'); const state = /** @type {any} */ ({ under: 4 }); const x = toolsOf(state);
    try {
      x.bar.use('framing'); x.said(assert, 'framing');
      await x.click([10, 10]);
      assert.deepEqual([x.cs.ops.length, x.error()], [0, t('model.edit.framing.pick')]);
      const hint = x.bar.el.querySelector('[data-model-tools-hint]'); assert.ok(hint.hidden || hint.textContent !== x.error(), 'said once (G483)');
      state.under = 3; x.set('framing.spacing', '0.45'); x.set('framing.plates', '2'); x.set('framing.header', '0,22'); x.set('framing.material', 'C24');
      await x.click([10, 10]);
      assert.deepEqual([x.error(), x.op()], ['', { tool: 'create_wall_framing', id: 3, spacing: 0.45, thickness: 0.045, top_plates: 2, header: 0.22, material: 'C24', material_category: 'wood' }]);
      assert.ok(/följer inte|does not follow/.test(t('model.edit.tool.framing.tip') + t('ai.change.create_wall_framing.follow')), 'and says so');
      x.bar.use('stirrups'); x.said(assert, 'stirrups');
      await x.click([10, 10]);
      assert.equal(x.error(), t('model.edit.stirrups.pick'), 'a wall has no stirrups');
      state.under = 4; await x.click([10, 10]);
      assert.deepEqual([x.op().tool, x.op().id, x.op().spacing, x.op().diameter, x.op().cover], ['create_stirrups', 4, 0.2, 0.008, 0.03]);
      assert.equal(x.op().name, t('model.edit.tool.stirrups'), 'named in the language of the app');
      // The step says the word once (G594).
      const word = t('model.edit.tool.stirrups'); const w = D.require('ai/write-tools'); const last = x.cs.ops[x.cs.ops.length - 1]; const said = w.describe(last); assert.ok(said.split(word).length === 2, 'said once: ' + said);
      const own = w.describe(Object.assign({}, last, { name: 'BY-1' })); assert.ok(own.includes(word + ' BY-1'), 'a name of its own stands: ' + own);
      const slab = w.describe({ tool: 'create_slab', ref: 'new-1', name: t('model.edit.tool.slab'), storey: 'Hus G/Plan 1', thickness: 0.2, at: [0, 0], width: 1, depth: 1, outline: null }); assert.equal(slab.split(t('model.edit.tool.slab')).length, 2, 'a slab too: ' + slab);
      // A beam that waits in Ändringar lies over a slab of the model: it is said to wait (G593).
      const n = x.cs.ops.length; state.under = 3; state.draft = true; await x.click([10, 10]); assert.deepEqual([x.cs.ops.length, x.error()], [n, t('model.edit.miss.draft')], 'a step not approved'); state.draft = false;
    } finally { x.done(); }
  }, 30000);

  test('run forms: Armeringsjärn bends a bar at each point clicked, turns its ends up and repeats it, and a shape code needs its mark', async (assert) => {
    await ai();
    const { t } = D.require('ui/i18n'); const x = toolsOf();
    try {
      x.bar.use('rebar'); x.bar.state.exact = true; x.said(assert, 'rebar');
      assert.equal(x.hint(), 'model.edit.rebar.first');
      x.set('rebar.ends', '0.3'); x.set('rebar.count', '3'); x.set('rebar.spacing', '0.1');
      await x.click([0, 0], [40, 0]);
      x.bar.tool.move(40, 0, {});
      x.bar.finish();
      assert.equal(x.error(), '');
      const bar = x.op();
      assert.deepEqual([bar.tool, bar.path, bar.diameter, bar.count, bar.spacing, bar.direction], ['create_reinforcing_bar', [[0, 0, 0.35], [0, 0, 0.05], [4, 0, 0.05], [4, 0, 0.35]], 0.012, 3, 0.1, [0, 1, 0]]);
      x.set('rebar.count', '1'); x.set('rebar.ends', '0');
      await x.click([0, 20]); x.set('rebar.z', '1'); await x.click([30, 20], [30, 20]);
      assert.deepEqual([x.op().path, 'count' in x.op(), x.bar.state.chain.length], [[[0, 2, 0.05], [0, 2, 1], [3, 2, 1]], false, 0], 'plumb where the height was changed, and the last point again ends it');
    } finally { x.done(); }
    const fields = D.require('ui/bearbeta/bar-fields'); const o = (more) => fields.argsOf(Object.assign(fields.start(12), more));
    assert.equal(o({ code: '21' }).error, t('core.err.bar.code')); assert.equal(o({ mark: 'A1', measures: '300 x' }).error, t('model.edit.bar.measures.wrong'));
    const good = o({ mark: 'A1', code: '21', measures: '300; 4900 300', mandrel: '48' });
    assert.deepEqual([good.args.mark, good.args.shape_code, good.args.parameters], ['A1', '21', [0.3, 4.9, 0.3]]);
  }, 30000);

  test('run forms: reinforcing bars and stirrups are seen in plan and in 3D, as steps and in the file (G271)', async (assert) => {
    await ai();
    const op = { tool: 'create_reinforcing_bar', storey: 'Plan 1', path: [[0, 0, 0.1], [0, 0, 0], [4, 0, 0], [4, 0, 0.1]], diameter: 0.02, count: 3, spacing: 0.5, direction: [0, 1, 0], ref: 'new-1' };
    const { draftOf } = D.require('viz/ol-storey'); const reach = (pts) => [0, 1].flatMap((k) => [Math.min(...pts.map((p) => p[k])), Math.max(...pts.map((p) => p[k]))].map((v) => Math.round(v * 1000) / 1000));
    assert.deepEqual(draftOf(op).map((x) => reach(x.part)), [0, 0.5, 1].map((y) => [0, 4, y - 0.01, y + 0.01]), 'each bar as thick as it is, the ends turned up not seen');
    assert.equal(draftOf(Object.assign({}, op, { direction: [0, 0, 1] })).length, 1, 'bars over each other are one from above');
    assert.deepEqual(reach(draftOf(Object.assign({}, op, { path: [[1, 1, 0], [1, 1, 2]], count: 1 }))[0].part), [0.99, 1.01, 0.99, 1.01], 'a plumb bar is its circle');
    const marks = D.require('viz/model-draft').marksOf([op], () => ({ origin: [0, 0, 3], angle: 0 }));
    assert.deepEqual([marks.lines.length, marks.lines[2]], [3, [[0, 1, 3.1], [0, 1, 3], [4, 1, 3], [4, 1, 3.1]]], 'in 3D at their height');
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'jarn.ifc' }); const context = /IFCSHAPEREPRESENTATION\((#\d+)/.exec((m.box(1, 1, 1), m.text()))[1];
    const bar = (points) => {
      const list = m.add(`IFCCARTESIANPOINTLIST3D((${points.map((p) => `(${p.map((v) => v.toFixed(3)).join(',')})`).join(',')}))`); const line = m.add(`IFCINDEXEDPOLYCURVE(#${list},$,.F.)`);
      const shape = m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION(${context},'Body','AdvancedSweptSolid',(#${m.add(`IFCSWEPTDISKSOLID(#${line},0.01,$,$,$)`)}))`)}))`);
      const id = m.add(`IFCREINFORCINGBAR('${m.G()}',$,'Järn',$,$,#${m.place(0, 0, 0)},#${shape},$,$,0.02,$,1.,.LIGATURE.,.PLAIN.)`); m.contain(m.storeys[0], [id]); return id;
    };
    const ids = [bar([[0, 0, 0.1], [0, 0, 0], [4, 0, 0], [4, 0, 0.1]]), bar([[1, 2, 0], [1, 2, 2]]), bar([[2, 1, 0], [2, 1.3, 0], [2, 1.3, 0.4], [2, 1, 0.4], [2, 1, 0]]), bar([[5, 0, 0], [5, 1, 0], [6, 1, 0]])];
    const plan = (await D.require('data/ifc-step').plan(new TextEncoder().encode(m.text()))).storeys[0]; const seen = ids.map((id) => { const o = plan.outlines.find((x) => x.id === id); return o ? reach(o.rings.flat()) : null; });
    assert.deepEqual(seen, [[0, 4, -0.01, 0.01], [0.99, 1.01, 1.99, 2.01], [1.99, 2.01, 1, 1.3], [4.99, 6, 0, 1.01]], 'a bar with turned ends, a plumb one, a stirrup on edge and one bent in plan');
    assert.deepEqual(plan.unread, {}, 'and none is told as not drawn');
  }, 30000);

  test('run forms: Rita rum makes the space its corners enclose, and Element från annan fil copies one found by its name to the place clicked', async (assert) => {
    await ai();
    const { t } = D.require('ui/i18n');
    const x = toolsOf();
    try {
      x.bar.use('roomoutline'); x.said(assert, 'roomoutline');
      await x.click([0, 0], [40, 0], [40, 30], [0, 30], [0, 0]);
      assert.deepEqual([x.cs.ops.length, x.error(), x.bar.state.outline.length], [0, t('model.edit.space.noname'), 4], 'the corners stay until it has a name');
      x.set('roomoutline.number', '109'); x.set('roomoutline.name', 'Kök'); x.set('roomoutline.height', '2,4');
      await x.click([0, 0]);
      assert.equal(x.error(), '');
      assert.deepEqual([x.op().tool, x.op().name, x.op().long_name, x.op().outline, x.op().height], ['create_spatial', '109', 'Kök', [[0, 0], [4, 0], [4, 3], [0, 3]], 2.4]);
      assert.equal(x.field('roomoutline.number').value, '110', 'the next number');
    } finally { x.done(); }
    let y = null;
    try {
      const ds = await load(D.require('tests/fixtures/run-parts').library().file());
      y = toolsOf({}, { datasets: () => [ds], datasetId: () => null });
      y.bar.use('copyin');
      await waitFor(() => y.field('copyin.library'), 10000, 'the files');
      y.set('copyin.library', ds.id); y.set('copyin.find', 'panna');
      await waitFor(() => y.field('copyin.element') && y.field('copyin.element').value, 10000, 'the elements');
      y.said(assert, 'copyin');
      y.set('copyin.z', '0.2'); y.set('copyin.rotation', '90');
      await y.click([150, 50]);
      assert.equal(y.error(), '');
      const op = y.op();
      assert.deepEqual([op.tool, op.library, op.storey, op.at, op.z, op.rotation], ['append_element', ds.id, 'Plan 1', [15, 5], 0.2, 90]);
      assert.ok(/^[0-9A-Za-z_$]{22}$/.test(op.element), 'by its GlobalId');
      y.field('copyin.same').click();
      assert.ok(y.cs.ops.length === 2 && !('at' in y.op()), 'or where it lies in its own file');
      y.set('copyin.find', 'finns inte');
      await waitFor(() => y.field('copyin.empty') && y.field('copyin.empty').textContent === t('model.edit.copyin.empty'), 10000, 'nothing found');
    } finally { if (y) y.done(); await clean(); }
  }, 60000);

  test('run forms: Element från annan fil says what each storey of the file holds, and a storey chosen narrows the elements, from the lowest storey up (P-989, P-1108)', async (assert) => {
    await ai(); let y = null;
    try {
      const m = D.require('tests/fixtures/small-ifc').start({ name: 'vaningar.ifc', storeys: ["Plan 2''s", 'Entresol'] });
      const chair = (name) => m.add(`IFCFURNITURE('${m.G()}',$,'${name}',$,$,#${m.place()},#${m.box()},$,$)`); const wall = (name) => m.add(`IFCWALL('${m.G()}',$,'${name}',$,$,#${m.place()},#${m.box()},$,$)`);
      m.contain(m.storeys[1], [chair('Stol A'), chair('Stol B'), wall('Vägg')]); m.contain(m.storeys[0], [chair('Bord')]); chair('Lös');
      const ds = await load(m.file()); y = toolsOf({}, { datasets: () => [ds], datasetId: () => null }); y.bar.use('copyin');
      await waitFor(() => y.field('copyin.library'), 10000, 'the files'); y.set('copyin.library', ds.id);
      await waitFor(() => y.field('copyin.storey') && y.field('copyin.element'), 10000, 'the storeys'); y.said(assert, 'copyin');
      const options = (key) => { const el = y.field(key); return Array.from(el.options && el.options.length ? el.options : el.querySelectorAll('option')); };
      const { t } = D.require('ui/i18n'); const said = D.require('ui/thing-words').countOf; const lines = options('copyin.storey').map((o) => o.textContent || o.label);
      assert.deepEqual(lines, [t('model.edit.copyin.storey.all', { n: '5' }), `Plan 2's: ${said(1, 'IfcFurniture')}`, `Entresol: ${said(2, 'IfcFurniture')}, ${said(1, 'IfcWall')}`, `${t('model.edit.copyin.storey.none')}: ${said(1, 'IfcFurniture')}`]);
      assert.deepEqual([said(2, 'IFCFURNITURE') === said(2, 'IfcFurniture'), said(2, 'IfcWall') === `2 ${t('thing.many.IfcWall')}`, said(2, 'IfcFurniture').endsWith(' ' + D.require('ui/thing-words').classWord('IfcFurniture')), said(3, 'IfcOffsetCurve2D')], [true, true, false, '3 IfcOffsetCurve2D'], 'several in the plural (P-1383)');
      const names = async (storey, n) => { y.set('copyin.storey', storey); await waitFor(() => y.field('copyin.element') && options('copyin.element').length === n, 10000, 'the elements of ' + storey); return options('copyin.element').map((o) => String(o.textContent || o.label).split(' · ')[0]); };
      assert.deepEqual(await names('Entresol', 3), ['Stol A', 'Stol B', 'Vägg']);
      assert.deepEqual(await names("Plan 2's", 1), ['Bord']);
      assert.deepEqual(await names(' ', 1), ['Lös']);
      assert.equal((await names('', 5)).length, 5);
      // A door in a wall comes with the wall and is not offered, and two of the same words are told apart (G323).
      y.done(); const k = D.require('tests/fixtures/small-ifc').start({ name: 'dorr.ifc', storeys: ['Plan 1'] }); const w = k.add(`IFCWALL('${k.G()}',$,'Vägg',$,$,#${k.place()},#${k.box()},$,$)`); const twin = k.add(`IFCWALL('${k.G()}',$,'Vägg',$,$,#${k.place()},#${k.box()},$,$)`);
      const o = k.add(`IFCOPENINGELEMENT('${k.G()}',$,'Hål',$,$,#${k.place()},#${k.box()},$,$)`); const door = k.add(`IFCDOOR('${k.G()}',$,'Dörr',$,$,#${k.place()},#${k.box()},$,2.1,0.9,$,$,$)`); k.contain(k.storeys[0], [w, twin, door]);
      k.add(`IFCRELVOIDSELEMENT('${k.G()}',$,$,$,#${w},#${o})`); k.add(`IFCRELFILLSELEMENT('${k.G()}',$,$,$,#${o},#${door})`);
      const two = await load(k.file()); y = toolsOf({}, { datasets: () => [two], datasetId: () => null }); y.bar.use('copyin'); await waitFor(() => y.field('copyin.library'), 10000, 'the files'); y.set('copyin.library', two.id);
      await waitFor(() => y.field('copyin.element') && options('copyin.element').length, 10000, 'the walls'); const said2 = options('copyin.element').map((e) => String(e.textContent || e.label));
      assert.ok(said2.length === 2 && said2[0] !== said2[1] && said2.every((l) => l.startsWith(`Vägg · ${D.require('ui/thing-words').classWord('IfcWall')} · Plan 1 · `)), JSON.stringify(said2));
    } finally { if (y) y.done(); await clean(); }
  }, 60000);

  test('run forms: one panel of Klass och egenskaper at a time, and Fler alternativ stays open (G308, G320)', async (assert) => {
    await ai(); const y = toolsOf();
    const open = () => ['makerOpen', 'typesOpen', 'tablesOpen', 'templatesOpen'].filter((k) => y.bar.state[k]);
    const press = (key) => { const b = y.q(`[data-model-tools-${key}-toggle]`); if (!b) throw new Error('no ' + key); (b.querySelector('button') || b).click(); };
    try {
      press('maker'); assert.deepEqual(open(), ['makerOpen']);
      press('templates'); assert.deepEqual(open(), ['templatesOpen'], 'the other closes'); press('templates'); assert.deepEqual(open(), []);
      y.bar.use('wall'); const more = /** @type {any} */ (y.bar.options.querySelector('details[data-model-tools-more]')); more.open = true; y.bar.render();
      assert.ok(/** @type {any} */ (y.bar.options.querySelector('details[data-model-tools-more]')).open, 'open after a redraw before its own word of it');
    } finally { y.done(); }
    return 'ok';
  }, 60000);

  test('run forms: a cable ladder and a pipe bent in one piece are drawn as runs, and a round one turns sideways and in height at once', async (assert) => {
    await ai();
    const run = D.require('data/pipe-run');
    const twist = run.partsOf([[0, 0, 0], [5, 0, 0], [8, 3, 2]], { across: 0.1, upright: 0.1, bend: 1.5, round: true });
    assert.deepEqual(twist.map((p) => p.bend), [false, true, false]);
    const x = toolsOf();
    try {
      x.bar.use('pipe'); x.set('pipe.kind', 'cable'); x.said(assert, 'pipe');
      x.set('pipe.carrier', 'CABLELADDERSEGMENT'); await x.click([0, 0], [40, 0], [40, 30]); x.bar.finish();
      assert.equal(x.error(), '');
      const made1 = x.cs.ops.filter((o) => o.tool === 'create_element');
      assert.deepEqual(made1.map((o) => o.ifc_class), ['IfcCableCarrierSegment', 'IfcCableCarrierFitting', 'IfcCableCarrierSegment']);
      assert.deepEqual([made1[0].predefined_type, x.cs.ops.find((o) => o.tool === 'create_port').predefined_type], ['CABLELADDERSEGMENT', 'CABLECARRIER']);
      assert.ok(made1[1].shape.bend > 0 && made1[1].shape.path.length === 3, 'a round bend');
      const m = x.cs.ops.length;
      x.set('pipe.carrier', 'CONDUITSEGMENT'); x.said(assert, 'pipe'); assert.ok(x.field('pipe.conduitSize') && !x.field('pipe.trayWidth') && !x.field('pipe.trayHeight'), 'a tube has a diameter');
      await x.click([0, 50], [40, 50], [40, 80]); x.bar.finish(); assert.equal(x.error(), '');
      const tube = x.cs.ops.slice(m).filter((o) => o.tool === 'create_element'); const p = tube[0].shape;
      assert.deepEqual([tube.length, tube[0].predefined_type, p.profile, p.radius, p.wall], [3, 'CONDUITSEGMENT', 'circle_hollow', 0.01, 0.0015], 'a conduit is a tube');
      const n = x.cs.ops.length;
      x.set('pipe.kind', 'pipe'); x.set('pipe.bends', 'whole'); await x.click([0, 100], [40, 100], [40, 130]); x.bar.finish();
      assert.equal(x.error(), '');
      const whole = x.cs.ops.slice(n).filter((o) => o.tool === 'create_element');
      assert.deepEqual([whole.length, whole[0].ifc_class, whole[0].shape.path.length, whole[0].shape.bend > 0], [1, 'IfcPipeSegment', 3, true]);
    } finally { x.done(); }
  }, 30000);

  test('run forms: Ny typ makes a member, pipe, duct and cable type, each with its own profile and kinds', async (assert) => {
    await ai();
    const maker = D.require('ui/bearbeta/type-maker'); const w = D.require('ai/write-tools'); const cs = w.create('types'); const { t } = D.require('ui/i18n');
    const form = maker.create({ kind: () => 'pipe_segment', datasetId: () => null, ops: () => cs.ops, onMade: () => {}, add: (name, args) => w.call(cs, name, args) });
    document.body.appendChild(form.el);
    const q = (sel) => /** @type {any} */ (form.el.querySelector(sel));
    const set = (sel, v) => { const el = q(sel); el.value = String(v); el.dispatchEvent(new Event('change', { bubbles: true })); };
    try {
      for (const kind of ['member', ...Object.keys(maker.RUNS)]) {
        set('[data-type-maker-kind]', kind);
        assert.ok(!/model\.|ai\.change|\{\w+\}/.test(form.el.textContent), kind + ': every text is there');
        const n = cs.ops.length;
        set('[data-type-maker-name]', kind + ' 1'); set('[data-type-maker-material]', 'Stål');
        q('[data-type-maker-make]').click();
        assert.equal(q('[data-type-maker-error]') ? q('[data-type-maker-error]').textContent : '', '', kind);
        assert.deepEqual([cs.ops.length, cs.ops[n].kind], [n + 1, kind]);
        assert.equal(!!cs.ops[n].profile, !/fitting$|^junction_box$/.test(kind), kind + ' and its profile');
        assert.ok(t('ai.change.type.' + kind) !== 'ai.change.type.' + kind);
      }
      set('[data-type-maker-kind]', 'cable_carrier_segment'); set('[data-type-maker-predefined]', 'CONDUITSEGMENT');
      assert.deepEqual([q('[data-type-maker-profile]').value, !!q('[data-type-maker-radius]')], ['circle_hollow', true], 'a conduit starts on a tube');
      set('[data-type-maker-predefined]', 'CABLETRAYSEGMENT'); assert.equal(q('[data-type-maker-profile]').value, 'rectangle_hollow', 'and a tray on a box again');
    } finally { form.el.remove(); }
  }, 30000);

  test('run forms: IfcOpenShell writes every form, the rules hold, and web-ifc and IFClite both draw each of them with the same size', async (assert) => {
    const wanted = new URLSearchParams(location.search).get('python') === '1';
    if (!wanted && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['engines', 'ai', 'model-new', 'draw'], resolve)).catch(reject); });
    const { bridge } = D.require('data/python-bridge'); const w = D.require('ai/write-tools'); const parts = D.require('tests/fixtures/run-parts');
    try {
      const source = await load(parts.library().file());
      const ds = await load(D.require('tests/fixtures/small-ifc').start({ name: 'former.ifc' }).file());
      await bridge.start();
      await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
      const cs = w.create('forms');
      parts.steps((tool, args) => { const out = w.call(cs, tool, args); if (!out.ok) throw new Error(tool + ': ' + JSON.stringify(out)); return out.ref; }, source.id);
      const out = await D.require('data/ifc-ops').previewChangeset(ds.id, w.toWheel(cs), { changesetId: cs.id });
      assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings));
      const bytes = typeof out.bytes === 'string' ? new TextEncoder().encode(out.bytes) : new Uint8Array(out.bytes);
      const text = new TextDecoder().decode(bytes);
      for (const cls of ['IFCREVOLVEDAREASOLID', 'IFCBOOLEANRESULT', 'IFCSWEPTDISKSOLID', 'IFCINDEXEDPOLYCURVE', 'IFCMAPPEDITEM', 'IFCFACETEDBREP']) assert.ok(text.includes('=' + cls + '('), cls + ' is in the file');
      // What was made: by its class and its name, unescaped.
      const plain = (s) => s.replace(/\\X2\\([0-9A-F]+)\\X0\\/g, (_m, hex) => hex.match(/.{4}/g).map((c) => String.fromCharCode(parseInt(c, 16))).join(''));
      const rows = Array.from(text.matchAll(/^#(\d+)=(IFC[A-Z]+)\('[^']{22}',[^,]*,'([^']*)'/gm)).map((m) => ({ id: Number(m[1]), cls: m[2], name: plain(m[3]) }));
      const want = [];
      for (const [cls, names] of Object.entries(parts.MADE)) for (const name of names) {
        const own = rows.filter((r) => r.cls === cls && r.name === name);
        assert.ok(own.length, `${cls} ${name} is in the file`); want.push(...own);
      }
      const engine = D.require('engines/ifc'); const faults = []; const sizes = {};
      for (const kind of ['web-ifc', 'ifclite']) {
        const m = await engine.meshes(bytes.slice(), { engine: kind });
        const by = new Map(m.stats.map((s) => [s[0], s])); const rooms = await engine.spaces(bytes.slice(), { engine: kind });
        for (const r of want) {
          if (r.cls === 'IFCSPACE') { if (!rooms.some((x) => x.id === r.id)) faults.push(`${kind}: no space ${r.name}`); continue; }
          const s = by.get(r.id);
          if (!s || !(s[1] > 0)) { faults.push(`${kind}: ${r.cls} ${r.name} #${r.id} is not drawn`); continue; }
          (sizes[r.id] = sizes[r.id] || {})[kind] = { box: s[4].map((v, k) => Math.abs(v - s[3][k])).sort((p, q) => p - q), volume: s[2] };
        }
      }
      for (const r of want) {
        const a = sizes[r.id] && sizes[r.id]['web-ifc']; const b = sizes[r.id] && sizes[r.id].ifclite;
        if (!a || !b) continue;
        const off = Math.max(...a.box.map((v, k) => Math.abs(v - b.box[k])));
        if (off > 0.02 || Math.abs(a.volume - b.volume) > 0.25 * Math.max(a.volume, b.volume)) faults.push(`${r.cls} ${r.name}: ${JSON.stringify(a)} by web-ifc, ${JSON.stringify(b)} by IFClite`);
      }
      assert.deepEqual(faults, [], 'every form drawn by both, alike');
      return `${want.length} elements`;
    } finally { await clean(); }
  }, 300000);
})();

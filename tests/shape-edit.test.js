// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the shapes of the elements (P-75): how a body is made as data/ifc-shape reads it from the file, what of it can change
 * and why not (data/shape-edit), the steps a change becomes and how the change set's own steps are counted in, and Form in the
 * inspector (ui/bearbeta/shape-section). The steps were tried against the core itself when they were written; tests/fixtures'
 * model was made by it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const model = D.require('tests/shape-fixture');
  const step = D.require('data/ifc-step');
  const shapes = D.require('data/shape-edit');
  const IDS = model.IDS;
  const read = (id) => step.shape('test:shape', async () => model.bytes(), id);
  const flat = (list) => list.map((x) => Object.assign({ tool: x.tool }, x.args));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, label) { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 8000) throw new Error('timeout waiting for ' + label); await wait(30); } }

  test('shapes: how each body is made, its measures, and why one cannot change (P-75)', async (assert) => {
    const said = {};
    for (const [name, id] of Object.entries(IDS)) {
      const f = await read(id); const s = shapes.stateOf(f);
      said[name] = [shapes.bodyOf(f).form, s.kind || s.why, shapes.measures(s).map((m) => `${m.key} ${m.value}${m.lock ? ' ' + m.lock : ''}`).join(', ')];
    }
    assert.deepEqual(said, {
      wall: ['extrusion', 'wall', 'length 8, height 3, thickness 0.2'], turned: ['extrusion', 'wall', 'length 5, height 3, thickness 0.2'],
      opening: ['extrusion', 'opening', 'width 1.2, height 1.2, sill 0.9, offset 2'], window: ['extrusion', 'opening', 'width 1.2, height 1.2, sill 0.9, offset 2'],
      slab: ['extrusion', 'slab', 'thickness 0.2, top 0'], column: ['extrusion', 'prism', 'height 3, size.x 0.3, size.y 0.4'],
      beam: ['extrusion', 'prism', 'length 6, size.x 0.15, size.y 0.3, size.wall 0.0071, size.flange 0.0107'], footing: ['extrusion', 'prism', 'height 0.4'],
      curtain: ['parts', 'curtain', ''], panel: ['extrusion', 'curtain', ''], dimension: ['none', 'spatial', ''],
      mapped: ['mapped', 'mapped', ''], mesh: ['mesh', 'faces', ''], cut: ['boolean', 'boolean', ''],
    });
    const f = await read(IDS.beam);
    assert.deepEqual([f.items[0].profile.kind, f.plane.o, f.items[0].profile.users], ['i', [0, 0, 3], 1], 'the profile and the storey\'s plane');
    // Layers give the thickness, a clipped wall its height, a shared profile its sizes.
    const wall = await read(IDS.wall);
    assert.deepEqual(shapes.stateOf(Object.assign({}, wall, { layers: { name: 'YV', thickness: 0.2 } })).lock, { thickness: 'layers', base: 'openings' });
    const column = await read(IDS.column);
    const shared = JSON.parse(JSON.stringify(column)); shared.items[0].profile.users = 2;
    assert.deepEqual(shapes.measures(shapes.stateOf(shared)).map((m) => m.lock), ['', 'shared', 'shared']);
    return 'ok';
  }, 30000);

  test('shapes: a change becomes the core\'s steps, and the change set\'s steps are counted in (P-72, P-75)', async (assert) => {
    const made = async (id, change) => { const f = await read(id); const s = shapes.stateOf(f); const to = change(s); return { f, s, to, steps: shapes.steps(f, s, to) }; };
    const wall = await made(IDS.wall, (s) => shapes.given(s, 'length', 8.5));
    assert.deepEqual(wall.steps, [{ tool: 'edit_element', args: { id: IDS.wall, end: [8.5, 0] } }]);
    const foot = await made(IDS.turned, (s) => shapes.moved(s, 'bottom', 0.5));
    assert.deepEqual(foot.steps, [{ tool: 'edit_element', args: { id: IDS.turned, base: -0.5, height: 3.5 } }]);
    const left = await made(IDS.window, (s) => shapes.moved(s, 'left', 9));
    assert.deepEqual(left.steps[0].args, { id: IDS.window, offset: 0, width: 3.2 }, 'an opening stops at its wall\'s end');
    // The handle, the measure typed and Flytta along the wall leave the window in the same place (P-2014).
    const slid = await made(IDS.window, (s) => shapes.given(s, 'offset', s.offset + 1.5)); const x = slid.f.opening.frame.x; const after = (/** @type {any} */ op) => { const s = shapes.stateOf(slid.f, [op]); return [s.offset, s.sill].map((v) => Math.round(v * 1e6) / 1e6); };
    assert.deepEqual(after({ tool: 'transform_elements', ids: [IDS.window], dx: x[0] * 1.5, dy: x[1] * 1.5, dz: 0 }), after(Object.assign({ tool: 'edit_element' }, slid.steps[0].args)));
    const slab = await made(IDS.slab, (s) => shapes.moved(shapes.moved(s, 'mid:0', [4, -1]), 'top', 0.1));
    assert.deepEqual(slab.steps, [{ tool: 'edit_element', args: { id: IDS.slab, outline: [[0, 0], [4, -1], [8, 0], [8, 6], [0, 6]], top: 0.1, thickness: 0.3 } }], 'its top by the core\'s top (core 1.57.0)');
    const sunk = await made(IDS.slab, (s) => shapes.given(s, 'level', -0.15));
    assert.deepEqual([sunk.steps, shapes.stateOf(sunk.f, [Object.assign({ tool: 'edit_element' }, sunk.steps[0].args)]).top], [[{ tool: 'edit_element', args: { id: IDS.slab, top: -0.15 } }], -0.15]);
    assert.equal(shapes.stateOf(sunk.f, [{ tool: 'edit_element', id: IDS.slab, slope: { direction: 0, angle: 2, rise: null, at: null } }]).why, 'pending', 'a slope waits for the preview');
    assert.equal(shapes.without(slab.to, 1).outline.length, 4, 'and a corner taken away');
    const beam = await made(IDS.beam, (s) => shapes.moved(shapes.given(s, 'y', 0.4), 'end', 1));
    assert.deepEqual(beam.steps, [{ tool: 'edit_element', args: { id: IDS.beam, shape: { y: 0.4, depth: 7 } } }], 'one step (core 1.59.0)');
    const back = await made(IDS.beam, (s) => shapes.moved(s, 'start', 1));
    assert.deepEqual(back.steps.map((x) => x.tool), ['transform_elements', 'edit_element'], 'a lying one\'s start moves with it');
    const column = await made(IDS.column, (s) => shapes.given(shapes.moved(s, 'start', 0.2), 'x', 0.45));
    assert.deepEqual(column.steps, [{ tool: 'edit_element', args: { id: IDS.column, shape: { x: 0.45, depth: 3.2 }, base: -0.2 } }], 'a standing one\'s foot is its base');
    const plate = await made(IDS.footing, (s) => shapes.moved(s, 'corner:2', [2.5, 12.5]));
    assert.deepEqual(plate.steps.map((x) => [x.tool, x.args.outline.length]), [['edit_element', plate.s.ring.length]]);
    assert.ok(plate.steps[0].args.outline.some((q) => Math.hypot(q[0] - 2.5, q[1] - 12.5) < 1e-6), JSON.stringify(plate.steps));
    for (const x of [wall, foot, left, slab, beam, back, column, plate]) {
      const again = shapes.stateOf(x.f, flat(x.steps));
      assert.deepEqual(shapes.steps(x.f, x.to, again), [], 'the steps give the shape asked for: ' + JSON.stringify(x.steps));
    }
    assert.equal(shapes.stateOf(wall.f, [{ tool: 'rotate_elements', ids: [IDS.wall], angle: 10 }]).why, 'pending');
    assert.equal(shapes.stateOf(left.f, [{ tool: 'edit_element', id: IDS.wall, height: 4 }]).why, 'pending', 'an opening waits for its wall');
    assert.equal(shapes.stateOf(beam.f, [{ tool: 'edit_element', id: IDS.beam, shape: { profile: 'circle', radius: 0.1 } }]).why, 'pending', 'another section waits for the preview');
    // What edit_element does not take, a section of another kind, is written on its records, in millimetres in a file of millimetres.
    const odd = JSON.parse(JSON.stringify(beam.f)); odd.items[0].profile.kind = 'z'; odd.unit = 0.001;
    const was = shapes.stateOf(odd); const steps = shapes.steps(odd, was, shapes.moved(shapes.given(was, 'y', 0.4), 'end', 1));
    assert.deepEqual(steps.map((x) => x.args.attributes || x.args.items[0].name), [{ Depth: 7000 }, { Depth: 400 }, 'Balk 1'], 'and the name as it is, so that the quantities follow');
    return 'ok';
  }, 30000);

  test('shapes: Redigera form in plan takes what stands on an outline of its own, and says why of the rest (P-1009)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const facts = Object.fromEntries(await Promise.all(['footing', 'column', 'beam', 'mesh', 'cut'].map(async (k) => [k, await read(IDS[k])])));
    const own = shapes.planRing(facts.footing); assert.ok(own.ring.length >= 4 && own.why === '', JSON.stringify(own));
    assert.deepEqual(['column', 'beam', 'mesh', 'cut'].map((k) => [shapes.planRing(facts[k]).ring, shapes.planRing(facts[k]).why]), [[null, 'section'], [null, 'lying'], [null, 'faces'], [null, 'boolean']]);
    const more = own.ring.concat([[own.ring[0][0] - 0.2, own.ring[0][1] + 0.1]]);
    assert.deepEqual(shapes.planRing(facts.footing, [{ tool: 'edit_element', id: IDS.footing, outline: more }]).ring, more, 'a step before it is counted in, with a corner more');
    assert.equal(shapes.planRing(facts.footing, [{ tool: 'rotate_elements', ids: [IDS.footing], angle: 10 }]).why, 'pending');
    // In the plan itself: the corners dragged, and one step.
    const tools = D.require('ui/bearbeta/model-tools'); const t = D.require('ui/i18n').t; const plan = await step.plan(model.bytes());
    const storey = plan.storeys.find((st) => (st.outlines || []).some((o) => o.id === IDS.footing)); assert.ok(storey, 'the footing is drawn in plan');
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el);
    const view = await D.require('viz/ol-storey').create(el, storey, {}); const steps = [];
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => { steps.push([name, args]); return {}; }, ops: () => [], shapeOf: read }); document.body.appendChild(bar.el);
    const ev = (type, at) => view.map.dispatchEvent({ type, pixel: view.pixelOf(at), originalEvent: {} });
    try {
      assert.equal(tools.ownTools({ type: 'IfcFooting', outline: view.outlineOf(IDS.footing) })[0], 'shape', 'offered first');
      assert.ok(bar.editShape(IDS.footing)); await waitFor(() => bar.state.shape, 'the corners');
      const at = bar.state.shape.ring[0].slice(); const to = [at[0] - 1.2, at[1] - 0.8]; ev('pointerdown', at); ev('pointerdrag', to); ev('pointerup', to);
      bar.tool.key(/** @type {any} */ ({ key: 'Escape', preventDefault() {}, stopImmediatePropagation() {} }));
      assert.deepEqual([steps.length, steps[0][0], steps[0][1].id, steps[0][1].outline.length], [1, 'edit_element', IDS.footing, own.ring.length]); assert.ok(Math.hypot(steps[0][1].outline[0][0] - at[0], steps[0][1].outline[0][1] - at[1]) > 0.8 && JSON.stringify(steps[0][1].outline.slice(1)) === JSON.stringify(own.ring.slice(1)), 'one corner moved, the others where they were: ' + JSON.stringify(steps[0]));
      bar.editShape(IDS.column); await waitFor(() => bar.state.error && bar.state.error !== t('model.edit.shape.reading.form'), 'the reason');
      assert.equal(bar.state.error, t('model.edit.shape.cannot', { why: t('model.shape.why.section') })); assert.ok(!bar.state.shape && steps.length === 1);
    } finally { bar.destroy(); bar.el.remove(); view.destroy(); el.remove(); }
    return 'ok';
  }, 60000);

  /** The model with an opening in its slab. */
  function withShaft() {
    // The opening as the core's create_slab_opening writes it (tried against core 1.60.0): 2 by 1.5 m through the slab.
    const more = "#1041=IFCOPENINGELEMENT('0BH3kecNLFqwx3IFePBZ3O',$,'Schakt',$,$,#1066,#1060,$,.OPENING.);#1047=IFCCARTESIANPOINT((0.,0.,-0.22));#1048=IFCDIRECTION((0.,0.,1.));#1049=IFCDIRECTION((1.,0.,0.));#1050=IFCAXIS2PLACEMENT3D(#1047,#1048,#1049);"
      + '#1051=IFCCARTESIANPOINT((1.,1.));#1052=IFCCARTESIANPOINT((3.,1.));#1053=IFCCARTESIANPOINT((3.,2.5));#1054=IFCCARTESIANPOINT((1.,2.5));#1055=IFCPOLYLINE((#1051,#1052,#1053,#1054,#1051));#1056=IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#1055);'
      + "#1058=IFCEXTRUDEDAREASOLID(#1056,#1050,#1048,0.24);#1059=IFCSHAPEREPRESENTATION(#12,'Body','SweptSolid',(#1058));#1060=IFCPRODUCTDEFINITIONSHAPE($,$,(#1059));#1061=IFCRELVOIDSELEMENT('37dhB4xMHCfxhcXuJlC_kr',$,$,$,#149,#1041);"
      + '#1062=IFCCARTESIANPOINT((0.,0.,0.));#1065=IFCAXIS2PLACEMENT3D(#1062,#1048,#1049);#1066=IFCLOCALPLACEMENT(#173,#1065);';
    return new TextEncoder().encode(model.text.replace('\nENDSEC;\nEND-ISO', '\n' + more.replace(/;#/g, ';\n#') + '\nENDSEC;\nEND-ISO'));
  }

  test('shapes: Redigera form in plan has the corners of the slab\'s openings too, and leaves a step for each outline changed (P-1381)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools'); const bytes = withShaft(); const plan = await step.plan(bytes); const storey = plan.storeys.find((st) => (st.outlines || []).some((o) => o.id === IDS.slab));
    assert.deepEqual(['IfcFooting', 'IfcPlate', 'IfcCovering', 'IfcWall', 'IfcDoor'].map((type) => tools.cornered({ type, outline: [[0, 0], [1, 0], [1, 1]] })), [true, true, true, false, false], 'what a double click opens');
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:400px'; document.body.appendChild(el);
    const view = await D.require('viz/ol-storey').create(el, storey, {}); const steps = [];
    const bar = tools.create({ handle: () => view, storeys: () => [storey], add: (name, args) => { steps.push([name, args]); return { ok: true, description: name }; }, ops: () => [], shapeOf: (id) => step.shape('test:shape-hole', async () => bytes, id) }); document.body.appendChild(bar.el);
    const ev = (type, at) => view.map.dispatchEvent({ type, pixel: view.pixelOf(at), originalEvent: {} });
    const drag = (from, to) => { ev('pointerdown', from); ev('pointerdrag', to); ev('pointerup', to); }; const key = (name, more) => bar.tool.key(/** @type {any} */ (Object.assign({ key: name, preventDefault() {}, stopImmediatePropagation() {} }, more)));
    try {
      assert.ok(bar.editShape(IDS.slab)); await waitFor(() => bar.state.shape && bar.state.shape.rings.length === 2, 'the opening\'s corners');
      const sh = bar.state.shape; const own = JSON.stringify(sh.rings[0].ring); const hole = sh.rings[1].ring[1].slice(); assert.deepEqual(hole, [3, 1]);
      drag(hole, [hole[0] + 1.5, hole[1] - 0.6]); assert.equal(sh.on, 1); assert.ok(Math.hypot(sh.ring[1][0] - hole[0], sh.ring[1][1] - hole[1]) > 0.8, JSON.stringify(sh.ring)); assert.equal(JSON.stringify(sh.rings[0].ring), own, 'the slab\'s own corners stay');
      const kept = JSON.stringify(sh.ring); const corner = sh.rings[0].ring[0].slice(); drag(corner, [corner[0] - 1.2, corner[1] - 0.8]); assert.equal(sh.on, 0);
      key('z', { ctrlKey: true }); assert.deepEqual([JSON.stringify(sh.rings[0].ring), JSON.stringify(sh.rings[1].ring)], [own, kept], 'Ctrl+Z takes back the slab\'s corner alone');
      drag(corner, [corner[0] - 1.2, corner[1] - 0.8]); key('Escape');
      assert.deepEqual(steps.map(([name, args]) => [name, args.id, args.outline.length]), [['edit_element', IDS.slab, JSON.parse(own).length], ['edit_element', 1041, 4]]); assert.equal(JSON.stringify(steps[1][1].outline), kept);
      assert.equal(bar.state.made.filter((m) => !m.classifies).length, 1, 'one change for Ångra');
    } finally { bar.destroy(); bar.el.remove(); view.destroy(); el.remove(); }
    return 'ok';
  }, 60000);

  test('shapes: the corners of an opening in a slab move, come and go by a step of its own (P-696)', async (assert) => {
    const bytes = withShaft();
    const f = await step.shape('test:shape-hole', async () => bytes, IDS.slab);
    const s = shapes.stateOf(f); const hole = [[1, 1], [3, 1], [3, 2.5], [1, 2.5]];
    assert.deepEqual(s.holes, [{ id: 1041, guid: '0BH3kecNLFqwx3IFePBZ3O', outline: hole }]);
    const at = shapes.handles(s).find((x) => x.key === 'hole:1:0');
    assert.deepEqual([at.q, at.at], [[3, 1], shapes.out(s.plane, [3, 1, 0])], 'a handle at the opening\'s corner, on the slab\'s top');
    assert.equal(shapes.handles(s).filter((x) => /^hole/.test(x.key)).length, 8, 'its corners and what lies between them'); assert.equal(shapes.linesOf(s).length, 8, 'drawn with the slab: two rings, four edges, the opening twice');
    const next = shapes.moved(s, 'hole:1:0', [3.5, 1]); const steps = flat(shapes.steps(f, s, next));
    assert.deepEqual(steps, [{ tool: 'edit_element', id: 1041, outline: [[1, 1], [3.5, 1], [3, 2.5], [1, 2.5]] }], 'the slab itself is not changed');
    const pending = shapes.stateOf(f, steps);
    assert.deepEqual([pending.kind, pending.holes[0].outline[1]], ['slab', [3.5, 1]], 'counted in at the next change');
    const five = shapes.moved(pending, 'holemid:0:0', [2, 0.5]);
    assert.deepEqual([five.holes[0].outline.length, shapes.without(five, 1, 0).holes[0].outline.length, shapes.without(shapes.without(shapes.without(five, 1, 0), 0, 0), 0, 0).holes[0].outline.length], [5, 4, 3], 'a corner more, a corner less, never fewer than three');
    assert.deepEqual(shapes.stateOf(f, [{ tool: 'transform_elements', ids: [IDS.slab], dx: 1, dy: 0, dz: 0 }]).holes[0].outline[0], [2, 1], 'the opening goes with the slab');
    assert.equal(shapes.stateOf(f, [{ tool: 'delete_elements', ids: [1041] }]).holes.length, 0, 'and one deleted has no corners');
    return 'ok';
  }, 30000);

  test('shapes: Form in the inspector has a field for each measure that can change and the reason for the others (P-75)', async (assert) => {
    const t = D.require('ui/i18n').t;
    const host = document.createElement('div'); document.body.appendChild(host);
    const steps = []; let id = IDS.column; const ops = [];
    const form = D.require('ui/bearbeta/shape-section').create({ element: () => id, view: () => null, add: (list) => { steps.push(list); ops.push(...flat(list)); },
      source: () => ({ key: 'test:shape', bytes: async () => model.bytes(), ops }) });
    host.appendChild(form.el);
    try {
      const show = async (next) => { id = next; form.sync(); await waitFor(() => form.facts(), 'the shape read'); return form.el; };
      await show(IDS.column);
      assert.ok(form.el.textContent.includes(t('model.shape.form.extrusion')) && form.el.textContent.includes(t('model.shape.profile.rectangle')), form.el.textContent);
      const field = (key) => /** @type {any} */ (form.el.querySelector(`[data-shape-measure="${key}"]`));
      const set = (key, value) => { const f = field(key); f.value = value; f.dispatchEvent(new Event('change', { bubbles: true })); };
      const first = field('height');
      set('height', '3,25');
      assert.deepEqual(steps[0][0].args.shape, { depth: 3.25 });
      await waitFor(() => field('height') !== first, 'drawn with the change');
      assert.equal(D.require('ui/i18n').formatNumber(3.25), field('height').value, 'the change is counted in');
      // The field in use keeps the focus and its caret over the redraw, also when the section is moved to a new inspector (P-687).
      const control = (key) => field(key).querySelector('input');
      control('height').focus();
      const was = field('height');
      was.value = '3,5'; control('height').setSelectionRange(1, 2); // setting the value moves the caret to its end
      was.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => field('height') !== was, 'the section drawn again');
      assert.equal(document.activeElement, control('height'), 'the focus is in the field drawn anew');
      assert.equal(control('height').selectionStart, 1);
      form.hold(); host.replaceChildren(); host.appendChild(form.el); form.sync();
      assert.equal(document.activeElement, control('height'), 'and follows the section');
      // Tab: the change comes as the focus leaves, and the next field is the one in use.
      const old = field('height');
      set('height', '3,25'); control('size.x').focus();
      await waitFor(() => field('height') !== old, 'drawn again after the focus moved');
      assert.equal(document.activeElement, control('size.x'), 'the next field keeps it');
      steps.length = 1;
      set('height', 'x');
      assert.equal(steps.length, 1, 'no number, no step');
      set('size.x', '0');
      assert.equal(steps.length, 1, 'and no measure of nothing');
      await show(IDS.mesh);
      assert.equal(form.el.querySelector('[data-shape-why]').textContent, t('model.shape.why.faces'));
      assert.ok(!field('height') && form.el.textContent.includes(t('model.shape.faces')));
      ops.push({ tool: 'mirror_elements', ids: [IDS.wall] });
      await show(IDS.wall);
      assert.equal(form.el.querySelector('[data-shape-why]').getAttribute('data-shape-why'), 'pending');
    } finally { form.destroy(); host.remove(); }
    return 'ok';
  }, 30000);
})();

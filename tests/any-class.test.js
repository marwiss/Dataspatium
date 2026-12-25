// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Element av valfri klass (P-615, ui/bearbeta/any-class): the classes of each schema, the steps with their checks, the panel
 * whose steps the change set takes whole or not at all, and the panel opened from Bygg in Bearbeta.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }
  const VALUES = { cls: 'IfcPump', predefined: 'CIRCULATOR', object_type: '', name: 'P1', storey: 'Plan 1', profile: 'box', width: '0,4', depth: '0.3', height: '0.5', x: '1', y: '2', z: '0', rotation: '90' };

  test('any class: the concrete classes of IfcElement in each schema, never a feature, a type, a space or a class with a tool of its own', async (assert) => {
    const any = await D.ensure(['ai'], () => D.require('ui/bearbeta/any-class'));
    for (const [release, has, not] of [['IFC2X3', ['IfcFurnishingElement', 'IfcFlowTerminal', 'IfcWall'], ['IfcPump', 'IfcBuildingElement']], ['IFC4', ['IfcPump', 'IfcSolarDevice', 'IfcGeographicElement', 'IfcTransportElement'], ['IfcSign', 'IfcBuildingElement', 'IfcWallStandardCase']], ['IFC4X3', ['IfcSign', 'IfcKerb', 'IfcPump', 'IfcRail'], ['IfcTrackElementType']]]) {
      const list = await any.classesOf(release); const names = list.map((c) => c.name);
      for (const c of has) assert.ok(names.includes(c), `${release} has ${c}`);
      for (const c of not.concat(['IfcElement', 'IfcOpeningElement', 'IfcSpace', 'IfcStair', 'IfcWallStandardCase', 'IfcPumpType', 'IfcAnnotation'])) assert.ok(!names.includes(c), `${release}: not ${c}`);
      assert.ok(names.includes('IfcBuildingElementProxy') && names.includes('IfcReinforcingBar') === (release !== 'IFC2X3'), release + ': as the core makes them');
      // The words of the person's language find them, the closest first, and those named after the first (G314).
      const walls = await any.named(release, D.require('ui/thing-words').classWord('IfcWall')); assert.ok(walls[0] === 'IfcWall' && walls.includes('IfcCurtainWall') && !walls.includes('IfcWallStandardCase'), release + ': ' + walls.join());
      if (release === 'IFC4') assert.ok(/** @type {any} */ (list.find((c) => c.name === 'IfcPump')).types.includes('CIRCULATOR'), 'with its predefined types');
    }
    return 'ok';
  }, 120000);

  test('any class: one step of the class itself, with a body or without, the checks, and the change set that takes them', async (assert) => {
    const any = await D.ensure(['ai'], () => D.require('ui/bearbeta/any-class'));
    const writeTools = D.require('ai/write-tools');
    const make = /** @type {any} */ (any.stepFor(VALUES)).step;
    assert.deepEqual([make.tool, make.args.ifc_class, make.args.predefined_type, make.args.at, make.args.shape.x, make.args.shape.y, make.args.shape.depth], ['create_element', 'IfcPump', 'CIRCULATOR', [1, 2], 0.4, 0.3, 0.5]);
    const bodiless = /** @type {any} */ (any.stepFor(Object.assign({}, VALUES, { profile: 'none', width: '', height: '' }))).step;
    assert.deepEqual([bodiless.args.shape, bodiless.args.at], [null, [1, 2]], 'without a body, at its place');
    const own = /** @type {any} */ (any.stepFor(Object.assign({}, VALUES, { cls: 'IfcColumn', predefined: 'COLUMN', profile: 'cylinder', depth: '' }))).step;
    assert.deepEqual([own.args.ifc_class, own.args.predefined_type, own.args.shape.profile, own.args.shape.radius], ['IfcColumn', 'COLUMN', 'circle', 0.2]);
    for (const [more, key] of [[{ cls: '' }, 'anyclass.err.class'], [{ storey: '' }, 'anyclass.err.storey'], [{ width: '0' }, 'model.structure.new.number'], [{ x: '' }, 'model.structure.new.number'], [{ predefined: 'USERDEFINED' }, 'model.structure.new.objecttype']]) assert.equal(/** @type {any} */ (any.stepFor(Object.assign({}, VALUES, more))).error, t(key));
    const cs = writeTools.create('anyclass');
    writeTools.call(cs, 'create_element', make.args);
    let refuse = false;
    const add = (tool, args) => (refuse ? { error: 'no' } : writeTools.call(cs, tool, args));
    const panel = any.create({ schema: 'IFC4', storeys: () => [{ key: 'Plan 1', name: 'Plan 1' }], add, classes: async () => [{ name: 'IfcColumn', types: ['COLUMN'] }, { name: 'IfcPump', types: ['CIRCULATOR'] }, { name: 'IfcValve', types: [] }] });
    document.body.appendChild(panel.el);
    try {
      await panel.loading;
      const search = /** @type {any} */ (panel.el.querySelector('[data-any-class-search]'));
      assert.equal(panel.make(), false, 'no class yet'); assert.ok(!panel.el.querySelector('[data-any-class-error]').hidden);
      const look = (/** @type {string} */ q) => { const f = /** @type {any} */ (panel.el.querySelector('[data-any-class-search]')); f.value = q; f.dispatchEvent(new Event('input')); };
      look('pelare'); assert.equal(panel.state.values.cls, 'IfcColumn', 'the class by its word in the app\'s language (G251)');
      look('zebra'); assert.equal(panel.el.querySelector('[data-any-class-none]').textContent, D.t('element.edit.ifcclass.none')); look('');
      search.value = 'pum'; search.dispatchEvent(new Event('input'));
      assert.equal(panel.state.values.cls, 'IfcPump', 'the class the search leaves');
      assert.equal(panel.make(), true, panel.state.error);
      assert.deepEqual(cs.ops.map((op) => op.tool), ['create_element', 'create_element', 'create_port', 'create_port', 'create_port']);
      assert.deepEqual(cs.ops.slice(2).map((op) => [op.element, op.name]), [[cs.ops[1].ref, 'Power'], [cs.ops[1].ref, 'Inlet'], [cs.ops[1].ref, 'Outlet']], 'with the ports IFC names for a pump (P-1597)');
      assert.equal(cs.ops[1].ifc_class, 'IfcPump');
      refuse = true;
      assert.equal(panel.make(), false);
      assert.ok(cs.ops.length === 5 && panel.el.querySelector('[data-any-class-error]').textContent === 'no', 'a refusal is said and nothing is made');
      const bare = Array.from(panel.el.querySelectorAll('dm-button')).filter((b) => !(b.getAttribute('title') || b.querySelector('button[data-tip]')));
      assert.deepEqual(bare.map((b) => b.outerHTML.slice(0, 120)), [], 'every button has its tip');
    } finally { panel.destroy(); }
    return 'ok';
  }, 60000);

  test('any class: an outline drawn corner by corner is the body, and the element may belong to a part of a facility (P-82)', async (assert) => {
    const any = await D.ensure(['ai'], () => D.require('ui/bearbeta/any-class'));
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('outline');
    const values = Object.assign({}, VALUES, { cls: 'IfcPavement', predefined: 'FLEXIBLE', profile: 'outline', height: '0,1', z: '-0.1' });
    assert.equal(/** @type {any} */ (any.stepFor(values)).error, t('anyclass.err.outline'));
    const ring = [[0, 0], [12, 0], [12, 3.5], [0, 3.5]]; const part = '1hOSvn6df7F8_7GcBWlR72';
    const got = /** @type {any} */ (any.stepFor(Object.assign({}, values, { corners: ring, container: part })));
    assert.deepEqual([got.step.args.at, got.step.args.z, got.step.args.shape.profile, got.step.args.shape.outline, got.step.args.shape.depth], [null, -0.1, 'polygon', ring, 0.1]);
    // The view is a plane at height 0 seen from above, a pixel a decimetre.
    const view = { tl: /** @type {any} */ (null), name: 'Plan 1', tool() { return this.tl; }, setTool(x) { this.tl = x; }, setSketch() {}, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), snapNear: () => null };
    let refuse = false; let undone = 0;
    const panel = any.create({ schema: 'IFC4X3_ADD2', storeys: () => [{ key: 'Plan 1', name: 'Plan 1' }], view: () => view, frame: () => ({ origin: [0, 0, 0], angle: 0 }), containers: async () => [{ key: part, name: 'Körbana (IfcRoadPart)' }], undo: () => { undone += 1; cs.ops.pop(); },
      add: (tool, args) => (refuse && tool === 'assign' ? { error: 'no' } : writeTools.call(cs, tool, args)), classes: async () => [{ name: 'IfcPavement', types: ['FLEXIBLE'] }] });
    document.body.appendChild(panel.el);
    try {
      await panel.loading;
      const q = (sel) => /** @type {any} */ (panel.el.querySelector(sel));
      Object.assign(panel.state.values, { cls: 'IfcPavement', predefined: 'FLEXIBLE', profile: 'outline', height: '0.1', container: part }); panel.render();
      assert.ok(q('[data-any-class-field="container"]') && !q('[data-any-class-field="x"]') && !q('[data-any-class-field="width"]'), 'an outline has its corners, not a place and a width');
      panel.pick();
      assert.equal(q('[data-any-class-picking]').textContent, t('anyclass.draw.first'));
      for (const [x, y] of [[0, 0], [120, 0], [120, 35]]) view.tl.click(x, y, {});
      assert.equal(q('[data-any-class-picking]').textContent, t('anyclass.draw.now', { n: 3 }));
      view.tl.click(0, 35, {}); view.tl.click(0, 0, {});
      assert.ok(!view.tl && !q('[data-any-class-picking]') && q('[data-any-class-drawn]').textContent.includes('42'), 'closed by its first corner, 42 m²');
      assert.deepEqual(panel.state.values.corners, ring);
      refuse = true; assert.equal(panel.make(), false);
      assert.deepEqual([undone, cs.ops.length, panel.state.values.corners.length], [1, 0, 4], 'refused, nothing is left half made and the outline stays');
      refuse = false; assert.equal(panel.make(), true, panel.state.error);
      assert.deepEqual(cs.ops.map((o) => o.tool), ['create_element', 'assign']);
      assert.deepEqual([cs.ops[1].ids, cs.ops[1].container], [[cs.ops[0].ref], part]);
      // Enter closes it too, once it has three corners (G319).
      panel.pick(); for (const [x, y] of [[0, 0], [120, 0]]) view.tl.click(x, y, {}); view.tl.key({ key: 'Enter', preventDefault() {} }); assert.ok(view.tl && panel.state.drawing.length === 2, 'two corners are no outline');
      view.tl.click(120, 35, {}); view.tl.key({ key: 'Enter', preventDefault() {} }); assert.ok(!view.tl && panel.state.values.corners.length === 3, 'three are'); panel.state.values.corners = [];
      panel.pick(); view.tl.click(0, 0, {}); view.tl.key({ key: 'Escape', preventDefault() {} });
      assert.ok(!view.tl && !panel.state.drawing && !panel.state.values.corners.length, 'Esc lets go of the outline');
    } finally { panel.destroy(); }
    return 'ok';
  }, 60000);

  test('any class in Bearbeta: Bygg opens the panel, the element goes into Ändringar, and Projektets grund shows the units beside it', async (assert) => {
    const datasets = D.require('data/datasets');
    const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls: 2, name: 'klass.ifc' })], 'klass.ifc'), { format: 'model' }, null, 'Klasshus');
      made.push(ds.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store');
      shell.store.set({ selectedId: ds.id });
      shell.activate('rita');
      await waitFor(() => root.querySelector('[data-model-frame] .dm-model-host canvas'), 60000, 'the model drawn');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel));
      const menu = await waitFor(() => q('[data-model-tools-group="build"]'), 20000, 'Bygg');
      menu.items().find((x) => x.id === 'anyclass').onSelect();
      await waitFor(() => q('.dm-right [data-any-class] [data-any-class-search]'), 60000, 'the panel');
      const search = q('[data-any-class-search]');
      search.value = 'IfcSolarDevice'; search.dispatchEvent(new Event('input'));
      // The place pointed out (P-679): in 3D at a corner of a wall, with the height there; Esc lets go; in plan at the end of its line.
      const value = (key) => D.require('data/measure-text').valueOf(q(`[data-any-class-field="${key}"] input`).value);
      const near = (key, want, label) => assert.ok(Math.abs(value(key) - want) < 0.02, `${label}: ${key} ${value(key)}, not ${want}`);
      const pick = () => q('[data-any-class-pick] button').click();
      const hd = await waitFor(() => { const x = q('[data-model-frame] .dm-model-host'); return x && x._dmModel; }, 60000, 'the view ready');
      hd.standardView('top'); hd.redraw();
      pick();
      const tool = hd.tool();
      assert.ok(tool && q('[data-any-class-picking]') && q('[data-any-class-pick] button').getAttribute('aria-pressed') === 'true', 'the view waits for the place');
      const canvas = hd.renderer.domElement; let hit = null;
      for (let i = 5; i < 95 && !hit; i++) for (let j = 5; j < 95 && !hit; j += 3) { const p = [canvas.clientWidth * i / 100, canvas.clientHeight * j / 100]; const got = hd.snapIn3d(...p); if (got && got.kind === 'corner') hit = { p, at: got.at }; }
      assert.ok(hit, 'a corner in the view');
      tool.move(...hit.p); assert.ok(hd.sketchLabels().includes(t('model.edit.snap.kind.corner')), 'what the point meets is named: ' + hd.sketchLabels());
      tool.click(...hit.p);
      near('x', hit.at[0], '3D'); near('y', hit.at[1], '3D'); near('z', hit.at[2], '3D');
      assert.ok(!hd.tool() && !q('[data-any-class-picking]'), 'the pointer is let go of');
      pick(); hd.tool().key({ key: 'Escape', preventDefault() {} });
      assert.ok(!hd.tool() && !q('[data-any-class-picking]'), 'Esc lets go'); near('x', hit.at[0], 'kept');
      const plane = (on) => { if (on) q('[data-model-tools-storey]').items().find((x) => x.id === 'Plan 1').onSelect(); q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: on ? 'model:2d' : 'model:3d' } })); };
      plane(true);
      const plan = await waitFor(() => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey; }, 30000, 'the plan');
      pick();
      const end = plan.snapNear([...hit.at.slice(0, 2), 0], 1, null, { end: true, cross: false, mid: false, perp: false, on: false, ext: false });
      assert.ok(end, 'an end by the corner');
      const px = plan.screenOf(end.at); const z = value('z');
      plan.tool().click(px[0] + 2, px[1] + 1);
      near('x', end.at[0], '2D'); near('y', end.at[1], '2D'); assert.equal(value('z'), z, 'the plan leaves the height');
      plane(false);
      q('[data-any-class-make]').click();
      await waitFor(() => root.querySelectorAll('[data-ai-changes] li').length === 1, 20000, 'the step in Ändringar');
      q('[data-model-basis-toggle]').click();
      await waitFor(() => q('.dm-right [data-model-basis] [data-basis-units="4"]'), 60000, 'the units');
      assert.equal(q('[data-basis-schema]').getAttribute('data-basis-schema'), 'IFC4');
      // A tool's options stand over the bar while the inspector is closed, and in the inspector when it is open (narrow: always over the bar).
      const shellEl = q('.dm-shell'); const dock = () => q('[data-model-tools-dock]');
      shellEl.setAttribute('data-right', 'closed');
      q('[data-model-tools-group="build"]').items().find((x) => x.id === 'wall').onSelect();
      await waitFor(() => !dock().hidden && dock().querySelector('dm-input, dm-select'), 10000, 'the options over the bar');
      assert.ok(!q('[data-any-class]'), 'the panel of any class goes when another tool is taken (G253)'); assert.equal(root.querySelectorAll('[data-ai-changes] li').length, 1, 'and its step stays');
      if (!matchMedia('(max-width: 1099px)').matches) {
        shellEl.setAttribute('data-right', 'open');
        await waitFor(() => dock().hidden && q('.dm-right [data-model-tools-panel]'), 10000, 'the options in the inspector');
      }
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 240000);
})();

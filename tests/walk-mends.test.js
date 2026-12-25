// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what a walk through Rita and Bearbeta found (P-2131): the kind chosen for a run stands at a port of another kind, a cable
 * ladder is one, the word that there is nothing to undo goes with the next action, only types that fit are offered, a step says the
 * height that was given, a cut wall says that it is cut, and a type the other model already has is used there. What shows in the 3D
 * view is in gui-fixes; the finds of Bygg delar are in drawing-parts.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const datasets = D.require('data/datasets');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(30); } }
  const ai = () => D.ensure(['ai', 'bearbeta', 'kontrollera'], () => D.require('ai/write-tools'));

  /** The modelling tools over a plan seen from above, a pixel a decimetre. @param {any[]} [ports] the model's open ports */
  function toolOf(ports = []) {
    const write = D.require('ai/write-tools'); const cs = write.create('walk');
    const view = { rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, openPorts: () => ports, obstacles: async () => null, schema: () => 'IFC4', add: (name, args) => write.call(cs, name, args) });
    document.body.appendChild(bar.el);
    const q = (/** @type {string} */ sel) => /** @type {any} */ (bar.el.querySelector(sel)); const field = (/** @type {string} */ key) => q(`[data-model-tools-build="pipe.${key}"]`);
    return { cs, bar, q, field, set: (key, value) => { const el = field(key); if (!el) throw new Error('no field ' + key); el.value = value; el.dispatchEvent(new Event('change')); },
      click: (...pts) => { for (const [x, y] of pts) bar.tool.click(x, y, {}); }, error: () => (q('[data-model-tools-error]') ? q('[data-model-tools-error]').textContent : ''), done: () => { bar.destroy(); bar.el.remove(); } };
  }

  test('walk mends: the kind chosen stands when the run begins at a port of another kind, and Kabelstege is a ladder (G591, G592)', async (assert) => {
    await ai(); const port = { guid: '0PortInTheModel00000A1', at: [10, 3, 0.5], dir: [1, 0, 0], flow: 'SOURCE', system: null, kind: 'DUCT' };
    let x = toolOf([port]);
    try {
      x.bar.use('pipe'); x.set('kind', 'cable'); x.click([100, 30], [200, 30]); x.bar.finish();
      const made = x.cs.ops.filter((/** @type {any} */ o) => o.tool === 'create_element').map((/** @type {any} */ o) => [o.ifc_class, o.predefined_type]);
      assert.deepEqual(made, [['IfcCableCarrierSegment', 'CABLELADDERSEGMENT']], 'the ladder chosen, not the duct of the port: ' + x.error());
    } finally { x.done(); }
    x = toolOf([port]);
    try { x.bar.use('pipe'); x.click([100, 30]); assert.equal(x.field('kind').value, 'duct', 'nothing chosen: the run is what the port is'); } finally { x.done(); }
    return 'ok';
  }, 30000);

  test('walk mends: that there is nothing to undo stands until the next action (G581)', async (assert) => {
    await ai(); const x = toolOf(); const none = t('model.edit.undo.none'); const undo = () => x.bar.tool.key({ key: 'z', ctrlKey: true, preventDefault() {} });
    try {
      x.bar.use('wall'); undo(); assert.equal(x.error(), none, 'said'); await wait(30); assert.equal(x.error(), none, 'and it stands while nothing is done');
      undo(); await wait(30); assert.equal(x.error(), none, 'asked for again, said again');
      document.body.dispatchEvent(new Event('click', { bubbles: true })); await wait(30); assert.equal(x.error(), '', 'gone at the next action');
    } finally { x.done(); }
    return 'ok';
  }, 30000);

  test('walk mends: Byt typ offers the types that fit what is marked, and the core\'s refusal is in the app\'s words (G582)', async (assert) => {
    await ai(); const { create, fits } = D.require('ui/bearbeta/type-library-panel');
    const pairs = [['IfcWall', 'wall', true], ['IfcWallStandardCase', 'wall', true], ['IfcWall', 'slab', false], ['IfcSlab', 'slab', true], ['IfcSlab', 'roof', true], ['IfcDoor', 'window', false], ['IfcPipeSegment', 'pipe_segment', true], ['IfcFlowSegment', 'pipe_segment', true], ['IfcFlowSegment', 'wall', false],
      ['IfcSanitaryTerminal', 'IfcSanitaryTerminalType', true], ['IfcSanitaryTerminal', 'IfcFurnitureType', false], ['IfcStair', 'IfcStairType', true], ['IfcWall', '', true]];
    assert.deepEqual(pairs.filter(([cls, of, yes]) => fits(cls, of) !== yes).map((x) => x.join(' ')), [], 'the pairs that came out the other way');
    const core = "IfcWall #247 takes a type of IfcWallType, not the IfcSlabType #60 'Bjälklag 250 mm'";
    assert.equal(D.require('ai/core-words').refusalOf(core), t('core.err.type.fits', { element: 'IfcWall #247', cls: 'IfcWallType', type: "IfcSlabType #60 'Bjälklag 250 mm'" }), 'the refusal');
    const ds = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1, doors: true }), { format: 'model' }, null, 'Bytbara typer'); let marked = /** @type {any[]} */ ([]); let panel = null;
    try {
      const rows = await D.require('data/model').rowsOf(ds.id, "select id, typ from data where typ in ('IfcWall', 'IfcDoor')"); const one = (/** @type {string} */ typ) => Number(rows.find((/** @type {any} */ r) => r.typ === typ).id);
      for (const [typ, name, other] of [['IfcWall', 'Yttervägg 200', 'D 10x21'], ['IfcDoor', 'D 10x21', 'Yttervägg 200']]) {
        marked = [one(typ)]; panel = create({ datasetId: () => ds.id, marked: () => marked, add: () => true }); const p = panel;
        const labels = () => { const el = /** @type {any} */ (p.el.querySelector('[data-type-library-target]')); return el ? el.options.map((/** @type {any} */ o) => o.label) : []; };
        await waitFor(() => !p.state.loading && labels().length === 1, 10000, 'one type for ' + typ + ', got ' + labels().join());
        assert.ok(labels()[0].includes(name) && !labels()[0].includes(other), typ + ': ' + labels().join()); panel.gallery.destroy(); panel = null;
      }
    } finally { if (panel) panel.gallery.destroy(); await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('walk mends: a step says the height that was given, and a wall that is cut says so (G579, G580)', async (assert) => {
    const write = await ai(); const shapes = D.require('data/shape-edit'); const step = D.require('data/ifc-step'); const model = D.require('tests/shape-fixture'); const read = (/** @type {number} */ id) => step.shape('test:walk', async () => model.bytes(), id);
    const said = async (/** @type {number} */ id, /** @type {number} */ depth) => { const f = await read(id); const a = shapes.stateOf(f); const b = Object.assign({}, a, { depth }); const [one] = shapes.steps(f, a, b); return write.describe(Object.assign({ tool: one.tool }, one.args)); };
    const footing = await said(model.IDS.footing, 1.5); const height = t('ai.change.edit.shape.depth.height', { value: D.require('ui/i18n').formatNumber(1.5) }); assert.ok(footing.includes(height), `"${footing}" has "${height}"`);
    const beam = await said(model.IDS.beam, 7); assert.ok(beam.includes(t('ai.change.edit.shape.depth.length', { value: '7' })), beam);
    const other = write.describe({ tool: 'edit_element', id: 999999, shape: { depth: 2 } }); assert.ok(other.includes(t('ai.change.edit.shape.depth', { value: '2' })), 'one that nobody drew: ' + other);
    const wall = await read(model.IDS.wall); const cut = await read(model.IDS.cut); const as = (/** @type {any} */ more) => shapes.stateOf(Object.assign({}, cut, { axis: wall.axis, placement: wall.placement, plane: wall.plane, openings: 0, layers: null }, more)).why;
    assert.deepEqual([as({ type: 'IfcWall' }), as({ type: 'IfcWall', axis: null }), shapes.stateOf(cut).why], ['cutwall', 'boolean', 'boolean'], 'a wall with its axis alone');
    return 'ok';
  }, 30000);

  test('walk mends: a type of the same name and layers in the other model is used there, and the step has the wall\'s thickness (G578)', async (assert) => {
    const write = await ai(); const copy = D.require('data/model-copy');
    const type = (/** @type {string} */ guid, /** @type {number} */ thickness, name = 'Yttervägg 300 mm') => ({ guid, name, ifcClass: 'IfcWallType', predefinedType: 'SOLIDWALL', layers: [{ material: 'Betong', thickness }] });
    const mine = type('A', 0.3);
    assert.deepEqual([copy.likeOf(mine, [type('B', 0.3)]), copy.likeOf(mine, [type('B', 0.25)]), copy.likeOf(mine, [type('B', 0.3, 'Annan')]), copy.likeOf(mine, [type('B', 0.3), type('C', 0.3)]), copy.likeOf(Object.assign({}, mine, { layers: [] }), [type('B', 0.3)])].map((x) => x && x.guid), ['B', null, null, null, null], 'the same layers, one alone');
    const plain = { typed_shape: false, part_of: null, description: null, tag: null, layered: true, material: null, classes: [], sets: [], storey: 'P', place: { at: [0, 0, 0], angle: 0, upright: true } };
    const wall = Object.assign({}, plain, { guid: 'W', ifc_class: 'IfcWall', name: 'V1', kind: 'wall', start: [0, 0], end: [4, 0], thickness: 0.3, height: 2.7, type: { guid: 'A', name: mine.name } });
    const level = { storeys: [{ guid: 'P', name: 'Plan 1', at: [0, 0, 0], angle: 0 }] }; const steps = (/** @type {any} */ more) => copy.stepsOf(Object.assign({ elements: [wall] }, level), Object.assign({ elements: [] }, level), Object.assign({ library: 'src', types: new Set() }, more));
    const there = steps({ like: () => type('B', 0.3) }); assert.deepEqual([there.steps[0].tool, there.steps[0].args.type, there.notes], ['create_wall', 'B', [t('modelcopy.note.same', { name: mine.name })]], 'no type brought');
    const brought = steps({}); assert.deepEqual([brought.steps[0].tool, brought.steps[1].args.type], ['append_type', 'new-1'], 'else it comes along');
    const cs = write.create('copy'); for (const s of brought.steps) write.call(cs, s.tool, s.args);
    const text = write.describe(cs.ops.find((/** @type {any} */ o) => o.tool === 'create_wall'), (/** @type {string} */ ref) => (ref === 'new-1' ? { name: mine.name, width: 0.3 } : null));
    assert.ok(text.includes(D.require('ui/i18n').formatNumber(0.3)) && text.includes(mine.name) && !text.includes('–'), text);
    const library = D.require('data/type-library'); library.learn('ds_walk', 'Grannhuset'); assert.equal(library.nameOf('ds_walk'), 'Grannhuset', 'the step says the model\'s name');
    return 'ok';
  }, 30000);

  test('walk mends: a button that is off for good after its press gives the focus to the one beside it (Lägg på)', async (assert) => {
    const { h, replace } = D.require('ui/base'); const ui = D.require('ui/basic'); const pane = h('div', { class: 'dm-pane-body' }); const card = h('div'); pane.appendChild(card); document.body.appendChild(pane);
    let off = false; const draw = () => { replace(card, ui.button({ label: 'Före', onClick() {} }), ui.button({ label: 'Lägg på', disabled: off ? '' : null, 'data-walk-put': '', onClick: () => { off = true; draw(); } })); };
    const put = () => /** @type {any} */ (card.querySelector('[data-walk-put] button'));
    try {
      draw(); put().focus(); put().click(); await waitFor(() => document.activeElement !== document.body, 2500, 'the focus somewhere'); assert.equal(/** @type {any} */ (document.activeElement).textContent.trim(), 'Före', 'on the button beside it');
    } finally { pane.remove(); }
    return 'ok';
  }, 20000);
})();

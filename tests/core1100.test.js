// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** What the app takes from the core 1.100.0: arcs in rooms and lines of the plot (P-1869), a nosing on every stair (P-1870) and a junction box's type (P-1895). The last test runs the core (?python=1). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t, formatNumber: n } = D.require('ui/i18n');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const BAY = [[0, 0], [4, 0, 6, 2], [4, 4], [0, 4]];
  const stair = (/** @type {any} */ more, /** @type {number[]} */ at = [0, 0]) => ({ storey: 'Plan 1', ifc_class: 'IfcStair', predefined_type: null, object_type: null, type: null, name: null, at, z: 0, rotation: 0, shape: null, part_of: null, host: null,
    stair: Object.assign({ risers: 10, riser_height: 0.17, tread_length: 0.28, width: 1, thickness: 0.2, landing: null, turn: null }, more) });
  const spiral = { tread_length: null, turn: 'left', spiral: { inner_radius: 0.2, angle: 270 } };

  /** The tools over a plan seen from above, a pixel a decimetre. */
  function toolsOf() {
    const w = D.require('ai/write-tools'); const cs = w.create('core1100');
    const view = { sketch: /** @type {any} */ (null), rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch(/** @type {any} */ x) { this.sketch = x; }, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, add: (/** @type {string} */ name, /** @type {any} */ args) => w.call(cs, name, args) });
    document.body.appendChild(bar.el); const q = (/** @type {string} */ sel) => /** @type {any} */ (bar.el.querySelector(sel));
    return { bar, view, cs, q, click: (/** @type {number[][]} */ ...pts) => { for (const [x, y] of pts) bar.tool.click(x * 10, y * 10, {}); }, set: (/** @type {string} */ sel, /** @type {any} */ value) => { const el = q(sel); if (!el) throw new Error('no field ' + sel); el.value = String(value); el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); },
      key: (/** @type {string} */ key) => bar.tool.key(new KeyboardEvent('keydown', { key })), error: () => (q('[data-model-tools-error]') ? q('[data-model-tools-error]').textContent : ''), done: () => { bar.destroy(); bar.el.remove(); } };
  }

  test('core 1.100: rooms and lines of the plot keep their arcs through the write tools, a move and what reads them (P-1869)', async (assert) => {
    await ready(['ai', 'model-new']); const w = D.require('ai/write-tools'); const cs = w.create('c1100'); const arcs = D.require('data/arc-outline');
    const go = (/** @type {string} */ tool, /** @type {any} */ args) => { const r = w.call(cs, tool, args); assert.ok(r.ok, tool + ' ' + JSON.stringify(r)); return cs.ops[cs.ops.length - 1]; };
    const rooms = go('create_spaces', { storey: 'Plan 1', height: 2.4, rooms: [{ at: null, index: null, outline: BAY, name: 'Burspråk', long_name: null }] }); assert.deepEqual(rooms.rooms[0].outline, BAY);
    assert.deepEqual(go('create_spatial', { ifc_class: 'IfcSpace', parent: 5, name: '101', outline: BAY, height: 2.4 }).outline, BAY);
    const plot = go('create_property_line', { outline: BAY, points: null, kind: 'boundary' }); assert.deepEqual(plot.outline, BAY);
    const line = go('create_property_line', { outline: null, points: [[0, 0], [4, 0, 6, 2], [4, 4]], kind: 'setback' }); assert.equal(line.points[1].length, 4);
    assert.deepEqual(go('edit_property_line', { id: plot.ref, outline: BAY.map((p) => p.map((v) => v + 1)) }).outline[1], [5, 1, 7, 3]);
    const flat = arcs.flat(cs.ops); assert.ok(flat.every((/** @type {any} */ o) => o.arcs && (o.outline || o.points || o.rooms[0].outline).every((/** @type {number[]} */ p) => p.length === 2)) && rooms.rooms[0].outline[1].length === 4);
    // The area of half a circle of the radius 2 beside the square.
    const { value } = D.require('analysis/live-figures').roomsAfter(new Map(), [rooms], new Map()); assert.ok(Math.abs(value - 16 - 2 * Math.PI) < 0.02, String(value));
    const drawn = D.require('viz/ol-storey').draftOf(plot); assert.ok(drawn[0].outline.length > 20, 'the arc is seen in plan');
    for (const [tool, args] of /** @type {Array<[string, any]>} */ ([['create_property_line', { points: [[0, 0], [4, 0], [4, 4, 5, 5]] }], ['create_property_line', { outline: [[0, 0], [4, 0, 6], [4, 4]] }], ['create_spatial', { ifc_class: 'IfcSpace', parent: 5, name: 'x', outline: [[0, 0], [4, 0, 6, 2, 1], [4, 4]] }], ['create_existing_building', { name: 'B', outline: BAY, base: 0, height: 3 }]])) assert.ok(w.call(cs, tool, args).error, tool + ' ' + JSON.stringify(args));
    assert.ok(!/undefined|NaN/.test(cs.ops.map((/** @type {any} */ o) => w.describe(o)).join(' '))); return 'ok';
  });

  test('core 1.100: Rita rum and Fastighetsgräns take curved sides, a point taken back, and an open line ended by a double click (P-1869)', async (assert) => {
    await ready(['ai', 'bearbeta']); const x = toolsOf(); const sides = '[data-model-tools-sides]';
    try {
      x.bar.use('roomoutline'); x.set('[data-model-tools-build="roomoutline.name"]', 'Burspråk'); x.click([0, 0], [4, 0]); x.set(sides, 'arc'); x.click([4, 4], [6, 2]); x.set(sides, 'straight'); x.click([0, 4], [0, 0]);
      assert.deepEqual([x.error(), x.cs.ops.length, x.cs.ops[0] && x.cs.ops[0].outline], ['', 1, BAY]);
      // Closed by an arc, and kept while it has no name.
      x.set('[data-model-tools-build="roomoutline.name"]', ''); x.click([10, 0], [14, 0], [14, 4]); x.set(sides, 'arc'); x.click([10, 0], [11, 3]); assert.equal(x.error(), t('model.edit.space.noname'));
      x.set('[data-model-tools-build="roomoutline.name"]', 'Hörn'); x.click([10, 0]); assert.deepEqual(x.cs.ops[1] && x.cs.ops[1].outline, [[10, 0], [14, 0], [14, 4, 11, 3]], x.error());
      x.bar.use('propertyline'); x.set(sides, 'straight'); x.click([0, 0], [4, 0]); x.set(sides, 'arc'); x.click([4, 4]); assert.equal(x.q('[data-model-tools-step]').getAttribute('data-model-tools-step'), 'model.edit.side.by');
      x.key('Backspace'); x.click([4, 4]); x.bar.tool.move(60, 20, {}); assert.ok(x.view.sketch.lines.some((/** @type {any[]} */ l) => l.length > 10), 'the arc by the pointer');
      x.click([6, 2]); x.set(sides, 'straight'); x.click([0, 4], [0, 0]); assert.deepEqual(x.cs.ops[2] && [x.cs.ops[2].tool, x.cs.ops[2].outline], ['create_property_line', BAY], x.error());
      x.click([20, 0], [24, 0]); x.set(sides, 'arc'); x.click([24, 4], [26, 2], [24, 4]); assert.deepEqual(x.cs.ops[3] && x.cs.ops[3].points, [[20, 0], [24, 0, 26, 2], [24, 4]], 'open: ' + x.error());
      // The last point taken back takes its arc with it; an easement and a line from distances have none to choose.
      x.click([30, 0], [34, 4], [34, 0]); x.key('Backspace'); x.set(sides, 'straight'); x.click([30, 4]); x.key('Enter'); assert.deepEqual(x.cs.ops[4] && x.cs.ops[4].points, [[30, 0], [30, 4]], x.error());
      x.set('[data-model-tools-plot-kind]', 'easement'); assert.ok(!x.q(sides)); x.set('[data-model-tools-plot-kind]', 'setback'); assert.ok(x.q(sides));
      assert.ok(D.require('ui/bearbeta/setback-tool').boundariesOf(x.cs.ops)[0].outline.length > 20, 'a distance is measured to the arc');
    } finally { x.done(); }
    return 'ok';
  }, 30000);

  test('core 1.100: a solid, a spiral and a winding stair take a nosing in the tools and by hand, and what the core says has words (P-1870)', async (assert) => {
    await ready(['ai', 'bearbeta']); const w = D.require('ai/write-tools'); const words = D.require('ai/core-words'); const cs = w.create('c1100n');
    for (const more of [{ nosing: 0.03 }, Object.assign({ nosing: 0.03 }, spiral), { nosing: 0.03, turn: 'left', winders: 3 }]) { const got = w.call(cs, 'create_element', stair(more)); assert.ok(got.ok, JSON.stringify(got)); assert.equal(cs.ops[cs.ops.length - 1].stair.nosing, 0.03); }
    const no = w.call(cs, 'create_element', stair({ nosing: 0.28 })); assert.equal(words.wordsOf(no.error), t('core.err.stair.nosing.long', { nosing: n(0.28), tread: n(0.28) }));
    assert.equal(words.wordsOf("stair.nosing (0.3 m) must be less than a spiral's tread length (0.262 m) and at most its inner radius (0.2 m)"), t('core.err.stair.nosing.spiral', { nosing: n(0.3), tread: n(0.262, { maximumFractionDigits: 4 }), length: n(0.2) }));
    assert.equal(words.wordsOf("stair.nosing (0.3 m) must be less than the winding steps' length in the middle of the width (0.262 m)"), t('core.err.stair.nosing.winders', { nosing: n(0.3), tread: n(0.262, { maximumFractionDigits: 4 }) }));
    const form = D.require('ui/bearbeta/measure-fields').create({ parameters: { kind: 'stair', width: 1, base: 0, stair: { risers: 10, riser_height: 0.17, tread_length: 0.28, thickness: 0.2, landing: null, turn: null } }, render: () => {} });
    const field = form.rows().find((/** @type {any} */ r) => r.getAttribute && r.getAttribute('data-element-edit-measure') === 'nosing'); assert.ok(field, 'a solid stair has the field'); field.value = '0.02'; field.dispatchEvent(new Event('change')); assert.deepEqual(form.edit(), { edit: { stair: { nosing: 0.02 } } });
    const type = w.call(cs, 'define_type', { kind: 'junction_box', name: 'Dosa', layers: null, predefined_type: 'POWER' }); assert.ok(type.ok, JSON.stringify(type)); assert.ok(w.describe(cs.ops[cs.ops.length - 1]).toLowerCase().includes(t('ai.change.type.junction_box').toLowerCase()));
    return 'ok';
  });

  test('core 1.100 with Python: rooms, a plot and stairs of the app\'s steps become true arcs and nosings', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'bearbeta']); const w = D.require('ai/write-tools'); const cs = w.create('core1100p'); let id = '';
    try {
      id = (await D.require('io/import').run(new File([D.require('tests/fixtures/core182').house], 'hallet.ifc'), { format: 'model' }, null, 'Hallet')).id;
      const go = (/** @type {string} */ tool, /** @type {any} */ args) => { const r = w.call(cs, tool, args); assert.ok(r.ok, tool + ' ' + JSON.stringify(r)); return r.ref; };
      const far = (/** @type {number} */ d) => BAY.map((p) => p.map((v, i) => (i % 2 ? v : v + d)));
      go('create_spaces', { storey: 'Plan 1', height: 2.4, rooms: [{ at: null, index: null, outline: far(40), name: 'Burspråk', long_name: null }] }); go('create_property_line', { outline: far(60), points: null, kind: 'boundary', name: 'Tomten' });
      go('create_element', stair({ nosing: 0.03 }, [20, 40])); go('create_element', stair(Object.assign({ nosing: 0.03 }, spiral), [30, 40])); go('define_type', { kind: 'junction_box', name: 'Dosa', layers: null, predefined_type: null });
      const out = await D.require('data/ifc-ops').previewChangeset(id, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); const text = new TextDecoder().decode(out.bytes);
      assert.ok((text.match(/IFCARCINDEX\(/g) || []).length >= 2, 'the room and the plot'); assert.ok(/IFCJUNCTIONBOXTYPE\(/.test(text)); assert.ok(/'NosingLength',\$,IFCPOSITIVELENGTHMEASURE|'NosingLength',\$,IFCLENGTHMEASURE/.test(text), 'the nosing told');
    } finally { if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 420000);
})();

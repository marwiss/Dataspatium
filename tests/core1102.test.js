// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** What the app takes from the core 1.102.0: the names of a dormer's parts and of a member's nodes, axes that still cross a moved one, and old volumes known by the browser's kernel. The last test runs the core (?python=1). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const AXES = { u_axes: [{ tag: 'A', start: [0, -1], end: [0, 11] }, { tag: 'B', start: [6, -1], end: [6, 11] }], v_axes: [{ tag: '1', start: [-1, 0], end: [7, 0] }, { tag: '2', start: [-1, 10], end: [7, 10] }] };
  /** Moves of the grid's axes and how long the others are then. @type {Array<[any[], Record<string, number[][]>]>} */
  const MOVES = [
    [[{ tag: 'B', move: [4, 0] }], { A: [[0, -1], [0, 11]], B: [[10, -1], [10, 11]], 1: [[-1, 0], [11, 0]], 2: [[-1, 10], [11, 10]] }],
    [[{ tag: 'B', move: [-2, 0] }], { A: [[0, -1], [0, 11]], B: [[4, -1], [4, 11]], 1: [[-1, 0], [7, 0]], 2: [[-1, 10], [7, 10]] }],
    [[{ tag: 'A', move: [-3, 0] }, { tag: '1', move: [0, -5] }, { tag: '1', rename: '0' }], { A: [[-3, -6], [-3, 11]], B: [[6, -6], [6, 11]], 0: [[-4, -5], [7, -5]], 2: [[-4, 10], [7, 10]] }],
  ];

  test('core 1.102: a dormer\'s parts, a member\'s nodes and a grid\'s longer axes in the write tools, and the plan draws the axes as the core makes them (P-1988, P-1989, P-1990)', async (assert) => {
    await ready(['ai', 'model-new']); const w = D.require('ai/write-tools'); const cs = w.create('core1102');
    const go = (/** @type {string} */ tool, /** @type {any} */ args) => { const r = w.call(cs, tool, args); assert.ok(r.ok, tool + ' ' + JSON.stringify(r)); return cs.ops[cs.ops.length - 1]; };
    assert.deepEqual(go('create_dormer', { roof_id: 5, side: '-y', name: 'Kupa' }).part_names, { front: t('ai.change.dormer.part.front'), cheek: t('ai.change.dormer.part.cheek'), opening: t('ai.change.dormer.part.opening'), window: t('ai.change.dormer.part.window') });
    assert.deepEqual(['extend' in go('edit_grid', { grid: 'G', changes: MOVES[0][0] }), go('edit_grid', { grid: 'G', changes: MOVES[0][0], extend: true }).extend], [false, true]);
    assert.deepEqual(go('create_structural_member', { start: [0, 0, 0], end: [0, 0, 4], node_names: ['Knut 1', null] }).node_names, ['Knut 1', null]);
    assert.ok(!('node_names' in go('create_structural_member', { start: [0, 0, 4], end: [4, 0, 4], node_names: [null, ''] })));
    assert.ok(/two names/.test(w.call(cs, 'create_structural_member', { start: [0, 0, 0], end: [0, 0, 4], node_names: ['a'] }).error)); assert.ok(/node_names is for a line member/.test(w.call(cs, 'create_structural_member', { outline: [[0, 0, 0], [1, 0, 0], [1, 1, 0]], node_names: ['a', 'b'] }).error));
    // The names of the nodes that lines meet in: one each, and none where a node is.
    const a = D.require('data/model-analysis'); const state = { nodes: [{ id: 'n', name: t('analysis.auto.node', { n: 1 }), model: 'm', at: [0, 0, 0] }], members: [], loads: [], load_groups: [], models: [{ id: 'm' }] };
    const name = (/** @type {number} */ n) => t('analysis.auto.node', { n });
    assert.deepEqual(a.endNames(state, 'm', [{ start: [0, 0, 0], end: [0, 0, 4] }, { start: [0, 0, 4], end: [6, 0, 4] }, { outline: [] }, { start: [6, 0, 4], end: [0, 0, 0] }]), [[null, name(2)], [null, name(3)], null, null]);
    // In plan: the grid turned a quarter and moved, so the axes are drawn where they lie in the storey.
    const at = (/** @type {number[]} */ p) => [100 - p[1], 50 + p[0]]; const plan = { walls: [], outlines: [], grids: [...AXES.u_axes.map((x) => Object.assign({ dir: 'U' }, x)), ...AXES.v_axes.map((x) => Object.assign({ dir: 'V' }, x))].map((x) => ({ id: 60, guid: 'g60', name: 'G', tag: x.tag, dir: x.dir, pts: [at(x.start), at(x.end)], at: [100, 50], angle: Math.PI / 2 })) };
    const round = (/** @type {number[][]} */ pts) => pts.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6 + 0));
    for (const [changes, want] of MOVES) {
      const got = D.require('data/plan-moves').grids(plan, [{ tool: 'edit_grid', grid: 'g60', changes, extend: true }]); assert.deepEqual(Object.fromEntries(got.map((/** @type {any} */ g) => [g.tag, round(g.pts)])), Object.fromEntries(Object.entries(want).map(([tag, pts]) => [tag, round(pts.map(at))])));
    }
    const words = D.require('ai/core-words'); assert.ok(words, 'the words'); return 'ok';
  });

  test('core 1.102 with Python: the axes, the names, what is swept along a line and an old volume near the origin (P-1930, P-1991)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines']); const { bridge } = D.require('data/python-bridge'); await bridge.start(); await bridge.ensurePackages(['ifcopenshell', 'shapely', 'numpy']); await bridge.engine.mkdir('/data/step');
    await bridge.engine.writeFile('/data/step/road-1102.ifc', new TextEncoder().encode(D.require('tests/fixtures/road-fixture').text(1)));
    const script = ['import json, ifcopenshell, ifcopenshell.geom, dataspatium as d, ifc_model_ops as m', 'moves = json.loads(' + JSON.stringify(JSON.stringify(MOVES.map((x) => x[0]))) + ')', 'axes = json.loads(' + JSON.stringify(JSON.stringify(AXES)) + ')', 'out = {"grids": []}',
      'def new():', '    x = m.new_model()', '    return x[0] if isinstance(x, tuple) else x',
      'for changes in moves:', '    model = new()', '    d._ChangeSet(model).apply([{"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}], "grid": None}, dict({"tool": "create_grid", "name": "G", "container": "Plan 1"}, **axes), {"tool": "edit_grid", "grid": "G", "changes": changes, "extend": True}])',
      '    out["grids"].append({a.AxisTag: [[round(c, 6) for c in p.Coordinates[:2]] for p in a.AxisCurve.Points] for a in model.by_type("IfcGridAxis")})',
      'model = new()', 'd._ChangeSet(model).apply([{"tool": "create_structural_model", "name": "A"}, {"tool": "create_structural_member", "start": [0, 0, 0], "end": [0, 0, 4], "node_names": ["Knut 1", "Knut 2"]}])', 'out["nodes"] = sorted(n.Name for n in model.by_type("IfcStructuralPointConnection"))',
      'model = new()', 'd._ChangeSet(model).apply([{"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}], "grid": None}, {"tool": "create_alignment", "name": "Line", "start": [0, 0], "direction": 0, "start_height": 10, "horizontal": [{"type": "line", "length": 50}], "vertical": [{"type": "gradient", "length": None, "start_gradient": 0}]}, {"tool": "create_element", "ifc_class": "IfcCourse", "name": "Layer", "shape": {"profile": "polygon", "outline": [[-1, -0.5], [1, -0.5], [1, 0], [-1, 0]], "alignment": {"id": "Line"}}}])',
      'out["related"] = [[p.Name for p in r.RelatedProducts] for r in model.by_type("IfcRelPositions")]',
      'road = ifcopenshell.open("/data/step/road-1102.ifc")', 'held = ifcopenshell.geom.create_shape(ifcopenshell.geom.settings(), road.by_id(129))', 'along = m._solids_along(road)',
      'out["strays"] = len(m._kernel_mesh(held.geometry, along)[1]) * 3 < len(held.geometry.faces)', 'out["old"] = [abs(m._plain_volume(held.geometry))] if out["strays"] else m._caps_back(road, held.geometry, along)',
      // Safari once gave nothing here, in a session where all else was right (P-2927): the shape drawn once more tells whether it stays.
      'once = ifcopenshell.geom.create_shape(ifcopenshell.geom.settings(), road.by_id(129))', 'out["again"] = m._caps_back(road, once.geometry, along)', 'out["sizes"] = [[len(g.geometry.verts), len(g.geometry.faces), len(g.geometry.item_ids)] for g in (held, once)]',
      'model = new()', 'd._ChangeSet(model).apply([{"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}], "grid": None}, {"tool": "create_alignment", "name": "Line", "start": [5, -3], "direction": 0, "start_height": 10, "horizontal": [{"type": "arc", "length": 45.3, "start_radius": 70}], "vertical": [{"type": "gradient", "length": None, "start_gradient": 0}]}, {"tool": "create_element", "ifc_class": "IfcCourse", "name": "Layer", "shape": {"profile": "polygon", "outline": [[-1, -0.5], [1, -0.5], [1, 0], [-1, 0]], "alignment": {"id": "Line"}}}])',
      'held = ifcopenshell.geom.create_shape(ifcopenshell.geom.settings(), model.by_type("IfcCourse")[0])', 'out["arc"] = m._caps_back(model, held.geometry, m._solids_along(model)) if not out["strays"] else [abs(m._plain_volume(held.geometry))]', 'print("SAID" + json.dumps(out))'].join('\n');
    const res = await bridge.run(script); const line = res.entries.map((/** @type {any} */ e) => e.text || '').join('\n').split('\n').find((/** @type {string} */ x) => x.startsWith('SAID')); assert.ok(line, JSON.stringify(res.entries).slice(-1500));
    const out = JSON.parse(String(line).slice(4)); console.log('DATASPATIUM-LOG: core 1.102: ' + line);
    assert.deepEqual(out.grids, MOVES.map((x) => x[1])); assert.deepEqual([out.nodes, out.related], [['Knut 1', 'Knut 2'], [['Layer']]]);
    // What 0.9.0 gave for the road's wearing course at the origin (tests/core199), reckoned from the browser kernel's right shape, which divides the curves a little otherwise (ALONG_RECKONED).
    assert.ok(out.old.some((/** @type {number} */ v) => Math.abs(v - 25.076140231874916) < 25 * 2e-4), `${JSON.stringify(out.old)}, and drawn once more ${JSON.stringify(out.again)}; sizes ${JSON.stringify(out.sizes)}`);
    // The same of a layer along an arc from its start, by 0.9.0.post1.
    assert.ok(out.arc.some((/** @type {number} */ v) => Math.abs(v - 48.79173063259026) < 48 * 2e-4), JSON.stringify(out.arc)); return 'ok';
  }, 420000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** What the core 1.124.0 draws with the browser's own IfcOpenShell (?python=1): a curved wall's cladding cut along the roof's faces and fitted again, and corners whose point is cut off; and how the app reads and draws such a corner (P-2324). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const SCRIPT = `
import json, math, ifcopenshell, ifcopenshell.util.element as el, dataspatium as d, ifc_model_ops as m
def new(*steps):
    x = m.new_model()
    model = x[0] if isinstance(x, tuple) else x
    cs = d._ChangeSet(model)
    cs.apply([{"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}, {"name": "Plan 2", "elevation": 3}], "grid": None}] + list(steps))
    return model, cs
def body(e):
    return next(r for r in e.Representation.Representations if r.RepresentationIdentifier == "Body")
def told(e):
    return next(iter(el.get_psets(e, qtos_only=True).values()))
w = lambda a, b, **more: dict({"tool": "create_wall", "storey": "Plan 1", "start": a, "end": b, "thickness": 0.2, "height": 3, "name": None}, **more)
roof = {"tool": "create_roof", "storey": "Plan 1", "shape": "gable", "outline": [[-1, -1], [7, -1], [7, 5], [-1, 5]], "pitch": 30, "overhang": 0, "thickness": 0.2, "ridge": "x", "base": 2.5, "name": "R"}
out = {"version": ifcopenshell.version, "clad": [], "corners": []}
for side in ("left", "right"):
    model, cs = new(w([1, 0], [5, 0], through=[3, 3]), roof, {"tool": "extend_walls", "ids": ["new-1"], "to": "new-2"}, {"tool": "create_coverings", "ids": ["new-1"], "predefined_type": "CLADDING", "thickness": 0.02, "side": side})
    wall, c = cs.refs["new-1"], cs.refs["new-3"]
    for through in (None, [3, 2.5]):
        if through:
            d._ChangeSet(model).apply([{"tool": "edit_element", "id": wall.GlobalId, "through": through}, {"tool": "update_coverings", "ids": [c.GlobalId]}])
        out["clad"].append([side, body(c).RepresentationType, told(c)["NetArea"] * 0.02, m.ChangeSet.solid_volume(c), told(wall)["NetSideArea"]])
for angle, t in ((30, 0.2), (45, 0.3), (75, 0.2)):
    a = math.radians(180 - angle)
    model, cs = new(w([0, 0], [4, 0], thickness=t), w([4, 0], [4 + 4 * math.cos(a), 4 * math.sin(a)]))
    walls = [cs.refs[r] for r in ("new-1", "new-2")]
    out["corners"].append([angle, [body(x).RepresentationType for x in walls], [told(x)["NetVolume"] for x in walls], [m.ChangeSet.solid_volume(x) for x in walls]])
    if angle == 30:
        out["file"] = model.to_string()
print("SAID" + json.dumps(out))`;

  /** The area of a ring in the plan. */
  const area = (/** @type {number[][]} */ r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

  test('core 1.124: the sketch cuts the point off a sharp corner, in plan and in 3D, and leaves a blunt one and a line (P-2324)', async (assert) => {
    await ready(['bearbeta', 'ai', 'draw']); const { bands } = D.require('viz/plan-snap'); const { bodiesOf } = D.require('viz/draft-bodies');
    const at = (/** @type {number} */ angle) => { const a = (180 - angle) * Math.PI / 180; return [4 + 4 * Math.cos(a), 4 * Math.sin(a)]; };
    for (const angle of [15, 30, 59, 61, 90, 150]) {
      const rings = bands([{ pts: [[0, 0], [4, 0]], width: 0.2 }, { pts: [[4, 0], at(angle)], width: 0.2 }]); const half = angle * Math.PI / 360; const off = Math.max(0, 0.1 / Math.sin(half) - 0.2);
      assert.deepEqual(rings.map((/** @type {any} */ r) => r.length), off ? [6, 6] : [5, 5], angle + ' degrees'); assert.ok(Math.abs(area(rings[0].slice(0, -1)) + area(rings[1].slice(0, -1)) - (1.6 - off * off * Math.tan(half))) < 1e-9, angle + ' degrees: what is cut off');
      const far = Math.max(...rings.flat().filter((/** @type {number[]} */ p) => p[0] > 4).map((/** @type {number[]} */ p) => Math.hypot(p[0] - 4, p[1]))); if (off) assert.ok(Math.abs(far - Math.hypot(0.2, off * Math.tan(half))) < 1e-9, angle + ' degrees: ' + far);
    }
    assert.deepEqual(bands([{ pts: [[0, 0], [4, 0]], width: 0.2 }, { pts: [[4, 0], at(175)], width: 0.2 }])[0].slice(1, 3), [[4, 0.1], [4, -0.1]], 'all but in line');
    // As a solid: no corner of it reaches further than the cut.
    const steps = [{ tool: 'create_wall', ref: 'a', storey: null, start: [0, 0], end: [4, 0], thickness: 0.2, height: 2.7 }, { tool: 'create_wall', ref: 'b', storey: null, start: [4, 0], end: at(30), thickness: 0.2, height: 2.7 }];
    const { body } = bodiesOf(steps, { plans: [{ names: ['P'], plan: null, elevation: 0 }], frameFor: () => ({ origin: [0, 0, 0], angle: 0 }) }); const x = body.filter((/** @type {number} */ _v, /** @type {number} */ i) => i % 3 === 0); assert.ok(x.length > 50 && Math.max(...x) < 4.21, String(Math.max(...x)));
    return 'ok';
  });

  test('core 1.124 with Python: a curved wall\'s cladding along the roof, and sharp corners without long points, also as the app reads them from the file (P-58, P-2324)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines']); const { bridge } = D.require('data/python-bridge'); await bridge.start(); await bridge.ensurePackages(['ifcopenshell', 'ifc5d', 'shapely', 'numpy']);
    const res = await bridge.run(SCRIPT); const line = res.entries.map((/** @type {any} */ e) => e.text || '').join('\n').split('\n').find((/** @type {string} */ x) => x.startsWith('SAID')); assert.ok(line, JSON.stringify(res.entries).slice(0, 2000));
    const { file, ...out } = JSON.parse(String(line).slice(4)); console.log('DATASPATIUM-LOG: core 1.124: ' + JSON.stringify(out));
    const near = (/** @type {number} */ got, /** @type {number} */ want, /** @type {number} */ by, /** @type {string} */ what) => assert.ok(typeof got === 'number' && Math.abs(got - want) < by, what + ': ' + got + ', not ' + want);
    assert.equal(out.clad.length, 4); for (const [side, kind, told, made, wall] of out.clad) { assert.equal(kind, 'Clipping', side); near(told, made, 2e-3, 'the cladding to the ' + side); near(told / 0.02, wall, wall * 0.1, 'as much as the wall\'s face to the ' + side); }
    for (const [angle, kinds, told, made] of out.corners) { assert.deepEqual(kinds, angle < 60 ? ['Clipping', 'Clipping'] : ['SweptSolid', 'SweptSolid'], angle + ' degrees'); told.forEach((/** @type {number} */ v, /** @type {number} */ i) => near(v, made[i], 1e-4, angle + ' degrees')); }
    // The plan that the app reads from the file has the cut too, and the walls may still be drawn longer there.
    const plan = (await D.require('data/ifc-step').plan(new TextEncoder().encode(file))).storeys.find((/** @type {any} */ s) => s.name === 'Plan 1'); const walls = plan.outlines.filter((/** @type {any} */ o) => /^IfcWall/.test(o.type)); assert.equal(walls.length, 2);
    walls.forEach((/** @type {any} */ o) => { const all = out.corners[0][2]; const own = area(o.rings[0]); assert.ok(all.some((/** @type {number} */ v) => Math.abs(v / 3 - own) < 1e-3), own + ' of ' + all); });
    assert.ok(plan.axes.every((/** @type {any} */ a) => !a.fixed), JSON.stringify(plan.axes)); return 'ok';
  }, 600000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building line from a distance per side of the property boundary, and the easement as a strip (P-983): the geometry
 * (data/setback-lines), the model's own boundaries (data/ifc-details) and the ways in Fastighetsgräns (ui/bearbeta/setback-tool).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const PLOT = [[80, 10], [130, 10], [130, 70], [80, 70]];
  const turfOf = async () => { if (!(/** @type {any} */ (globalThis).turf)) await D.assets.loadVendorScript('vendor/turf/turf.min.js'); return D.require('data/clip-shapes').safe(/** @type {any} */ (globalThis).turf); };
  const until = async (fn, label) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > 10000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 20)); } };
  /** The boundaries both work building lines out of, and the distances of their sides, taken in turn. @type {Array<[string, number[][], number[]]>} */
  const CASES = [
    ['rectangle', PLOT, [4.5]], ['each side its own', PLOT, [6, 4.5, 3, 0]], ['on the map', PLOT.map((p) => [p[0] + 674000, p[1] + 6580000]), [4.5, 6]], ['clockwise', PLOT.slice().reverse(), [6, 4.5, 3, 0]],
    ['inner corner', [[0, 0], [40, 0], [40, 20], [15, 20], [15, 50], [0, 50]], [4.5, 4.5, 4.5, 8, 4.5, 4.5]], ['two areas', [[0, 0], [20, 0], [20, 8], [40, 8], [40, 0], [60, 0], [60, 20], [40, 20], [40, 12], [20, 12], [20, 20], [0, 20]], [3]], ['slanted', [[0, 0], [42, -6], [55, 21], [30, 44], [3, 31]], [4.5, 6, 0, 12, 3]],
    ['arc outwards', [[0, 0], [40, 0, 45, 15], [40, 30], [0, 30]], [4.5]], ['arc outwards, its own distance', [[0, 0], [40, 0, 45, 15], [40, 30], [0, 30]], [4.5, 7, 4.5, 2]], ['arc inwards', [[0, 0], [40, 0, 35, 15], [40, 30], [0, 30]], [3]], ['arc inwards, its own distance', [[0, 0], [40, 0, 35, 15], [40, 30], [0, 30]], [3, 6, 2, 0]],
    ['across a notch', [[-2.851, 37.069], [1.311, -44.099], [8.239, -26.756], [16.656, -35.555]], [0, 1.9, 0, 0]], ['along a side with none', [[35.304, 2.799], [10.473, 26.848], [-35.002, 27.345], [-18.522, -4.181], [-9.427, -21.347], [24.8, -40.043]], [5.9, 0.6, 7.9, 0, 3.3]],
    ['half a circle', [[0, 0], [40, 0, 55, 15], [40, 30], [0, 30]], [4.5]], ['circle', [[10, 0, 0, 10], [-10, 0, 0, -10]], [4]], ['two arcs that meet', [[0, 0], [30, 0, 36, 10], [30, 20, 38, 32], [30, 44], [0, 44]], [4]], ['arc on the map, clockwise', [[674000, 6580000], [674000, 6580030], [674040, 6580030, 674045, 6580015], [674040, 6580000]], [4.5, 6, 3, 5]], ['an arc that goes on into a line', [[20.823, 8.187], [9.456, 17.063], [-28.47, 23.524], [-18.452, -2.692], [-13.525, -39.797, 4.99, -28.869], [14.497, -9.587]], [0, 1.9, 3.3, 3.2, 6.5]], ['nothing left', PLOT, [30]],
  ];
  /** In Python: the core's lines beside the app's. The last two are a step with distances, which the core works out, beside the app's own step with the line. */
  const COMPARE = `import math, tempfile, ifcopenshell, dataspatium as d, ifc_model_ops as core_of
fine = lambda r: core_of._cs_fine_chords([tuple(p) for p in r])
# The farthest a corner of one ring lies from the other, both ways; hausdorff_distance of Shapely in Pyodide tells 65 m of two equal rings.
def to_run(p, a, b):
    v = (b[0] - a[0], b[1] - a[1])
    k = max(0.0, min(1.0, ((p[0] - a[0]) * v[0] + (p[1] - a[1]) * v[1]) / ((v[0] ** 2 + v[1] ** 2) or 1.0)))
    return math.dist(p[:2], (a[0] + v[0] * k, a[1] + v[1] * k))
def apart(r, q):
    r, q = fine(r), fine(q)
    return max(min(to_run(p, a, b) for a, b in zip(y, y[1:] + y[:1])) for x, y in ((r, q), (q, r)) for p in x)
arcs = lambda r: sum(len(p) == 4 for p in r)
def beside(name, own, app):
    if len(own) != len(app):
        return {"name": name, "same": False, "core": own, "app": app}
    off = max([apart(a, b) for a, b in zip(own, app)] or [0.0])
    like = all((len(a), arcs(a)) == (len(b), arcs(b)) for a, b in zip(own, app))
    x = {"name": name, "same": like and off < 0.003, "off": round(off, 5)}
    return x if x["same"] else dict(x, core=own, app=app)
def model():
    return d._ifc_open_bytes(tempfile.mkdtemp() + "/a.ifc", text.encode())
core, said = d._ChangeSet(model(), changeset_id="ab" * 16), []
for row in rows:
    outline = [tuple(p) for p in row["outline"]]
    lengths = [sum(math.dist(a, b) for a, b in zip(s, s[1:])) for s in core.boundary_sides(outline)]
    x = beside(row["name"], core.setback_rings(outline, row["distances"]), row["rings"])
    if len(lengths) != len(row["lengths"]) or any(abs(a - b) > 0.002 for a, b in zip(lengths, row["lengths"])):
        x.update(same=False, lengths=lengths, sides=row["lengths"])
    said.append(x)
for name in ("two areas", "arc outwards, its own distance"):
    row, drawn = next(r for r in rows if r["name"] == name), []
    for step in ({"distances": row["distances"]}, {"outline": row["rings"][0], "further_outlines": row["rings"][1:] or None}):
        cs = d._ChangeSet(model(), changeset_id="ab" * 16)
        cs.apply([{"tool": "create_property_line", "outline": row["outline"], "kind": "boundary"}])
        cs.apply([dict(step, tool="create_property_line", kind="setback", boundary=cs.m.by_type("IfcAnnotation")[0].id())])
        line = next(e for e in cs.m.by_type("IfcAnnotation") if e.ObjectType == "SETBACK")
        drawn.append(sorted(cs.property_rings(line)[0], key=lambda r: min(p[0] for p in r)))
    said.append(beside("the step: " + name, *drawn))
print("SAID " + json.dumps(said))`;

  test('setback: the line keeps each side\'s own distance, also round inner corners and where the area falls apart', async (assert) => {
    await D.ensure(['bearbeta']);
    const lines = D.require('data/setback-lines'); const turf = await turfOf();
    assert.deepEqual(lines.sidesOf(PLOT).map((x) => [x.no, x.length]), [[1, 50], [2, 60], [3, 50], [4, 60]]);
    assert.deepEqual(lines.setback(turf, PLOT, [4.5, 4.5, 4.5, 4.5]), [[[84.5, 14.5], [125.5, 14.5], [125.5, 65.5], [84.5, 65.5]]]);
    assert.deepEqual(lines.setback(turf, PLOT, [6, 4.5, 4.5, 0]), [[[80, 16], [125.5, 16], [125.5, 65.5], [80, 65.5]]], 'none to the last side');
    assert.deepEqual(lines.setback(turf, PLOT, [30, 0, 30, 0]), [], 'nothing left');
    const far = lines.setback(turf, PLOT.map((p) => [p[0] + 674000, p[1] + 6580000]), [4.5, 6, 4.5, 4.5])[0];
    assert.deepEqual(far, [[674084.5, 6580014.5], [674124, 6580014.5], [674124, 6580065.5], [674084.5, 6580065.5]], 'the same in a map\'s coordinates');
    const ell = [[0, 0], [40, 0], [40, 20], [15, 20], [15, 50], [0, 50]];
    assert.deepEqual(lines.setback(turf, ell, Array(6).fill(4.5)), [[[4.5, 4.5], [35.5, 4.5], [35.5, 15.5], [10.5, 15.5], [10.5, 45.5], [4.5, 45.5]]], 'the parallels meet at the inner corner');
    const uneven = lines.setback(turf, ell, [4.5, 4.5, 4.5, 8, 4.5, 4.5])[0];
    assert.ok(uneven.every((p) => Math.hypot(p[0] - 15, p[1] - 20) >= 7.999), 'the larger distance goes round the inner corner');
    const neck = [[0, 0], [20, 0], [20, 8], [40, 8], [40, 0], [60, 0], [60, 20], [40, 20], [40, 12], [20, 12], [20, 20], [0, 20]];
    assert.equal(lines.setback(turf, neck, Array(12).fill(3)).length, 2, 'the narrow part falls away between two areas');
    const bow = [[0, 0], [40, 0], [40, 30]].concat([1, 2, 3, 4, 5].map((i) => [40 - i * 7, 30 + 3 * Math.sin(i * Math.PI / 6)]), [[0, 30]]);
    assert.equal(lines.sidesOf(bow).length < bow.length, true, 'what only bends is one side');
  }, 30000);

  test('setback: a side that is an arc has an arc beside it, inwards and outwards, and a round plot a round line (P-1992)', async (assert) => {
    await D.ensure(['bearbeta']); const lines = D.require('data/setback-lines'); const turf = await turfOf(); const arcs = D.require('data/arc-outline');
    const near = (/** @type {number[][]} */ a, /** @type {number[][]} */ b, /** @type {string} */ why) => assert.ok(a.length === b.length && a.every((p, i) => p.length === b[i].length && p.every((v, j) => Math.abs(v - b[i][j]) < 0.002)), why + ': ' + JSON.stringify(a));
    // The far side bows out by a circle of 25 m about (20, 15); also in a map's coordinates, and drawn the other way.
    const out = [[0, 0], [40, 0, 45, 15], [40, 30], [0, 30]]; const x = 20 + Math.sqrt(20.5 ** 2 - 10.5 ** 2); const want = [[4.5, 4.5], [x, 4.5, 40.5, 15], [x, 25.5], [4.5, 25.5]];
    assert.equal(lines.sidesOf(out).length, 4); near(lines.setback(turf, out, [4.5, 4.5, 4.5, 4.5])[0], want, 'outwards');
    const far = lines.setback(turf, arcs.mapped(out, (p) => [p[0] + 674000, p[1] + 6580000]), [4.5, 4.5, 4.5, 4.5])[0]; near(far.map((p) => p.map((v, i) => v - (i % 2 ? 6580000 : 674000))), want, 'on the map');
    near(lines.setback(turf, [[0, 0], [0, 30], [40, 30, 45, 15], [40, 0]], [4.5, 4.5, 4.5, 4.5])[0], want.slice(1).concat([want[0]]), 'drawn clockwise');
    // A half circle goes on from its neighbours without a corner: they are one side.
    const half = [[0, 0], [40, 0, 55, 15], [40, 30], [0, 30]]; assert.equal(lines.sidesOf(half).length, 2); near(lines.setback(turf, half, [4.5, 4.5])[0], [[4.5, 4.5], [40, 4.5, 50.5, 15], [40, 25.5], [4.5, 25.5]], 'half a circle');
    const into = lines.setback(turf, [[0, 0], [40, 0, 35, 15], [40, 30], [0, 30]], [3, 3, 3, 3])[0]; const o = arcs.circle([40, 0], [35, 15], [40, 30]); const bow = into.find((p) => p.length === 4);
    assert.equal(into.filter((p) => p.length === 4).length, 1); assert.ok(o && bow && [bow.slice(0, 2), bow.slice(2)].every((p) => Math.abs(Math.hypot(p[0] - o.center[0], p[1] - o.center[1]) - o.radius - 3) < 0.002), 'inwards: ' + JSON.stringify(into));
    // Its own distance on the arc alone; none on it leaves the boundary's own arc.
    const alone = lines.setback(turf, out, [0, 5, 0, 0])[0]; assert.deepEqual(alone.filter((p) => p.length === 4).map((p) => Math.round(Math.hypot(p[2] - 20, p[3] - 15) * 100) / 100), [20], JSON.stringify(alone));
    near(lines.setback(turf, out, [0, 0, 0, 5])[0], [[5, 0], [40, 0, 45, 15], [40, 30], [5, 30]], 'the arc itself');
    const round = lines.setback(turf, [[10, 0, 0, 10], [-10, 0, 0, -10]], [4])[0]; assert.ok(round.length === 3 && round.every((p) => p.length === 4 && Math.abs(Math.hypot(p[2], p[3]) - 6) < 0.002), 'a circle: ' + JSON.stringify(round)); assert.ok(Math.abs(lines.areaOf(round) - Math.PI * 36) < 0.05);
    assert.deepEqual(lines.setback(turf, [[10, 0, 0, 10], [-10, 0, 0, -10]], [11]), [], 'nothing left');
  }, 30000);

  test('setback: Turf\'s empty answer is tried again, and neither the corner after an arc nor a side without a distance leaves a needle (P-2024)', async (assert) => {
    await D.ensure(['bearbeta']); const lines = D.require('data/setback-lines'); const turf = await turfOf(); const at = (/** @type {string} */ name) => CASES.find((x) => x[0] === name) || CASES[0];
    const got = lines.setback(turf, [[25.168, 18.617], [-0.02, 19.278], [-16.988, -1.431], [8.965, -16.961]], [0, 5.9, 0, 0]); assert.ok(got.length === 1 && Math.abs(lines.areaOf(got[0]) - 685.02) < 0.05, 'much is left: ' + JSON.stringify(got.map(lines.areaOf)));
    const far = (/** @type {number[]} */ p, /** @type {number[][]} */ r) => Math.min(...r.map((q) => Math.hypot(q[0] - p[0], q[1] - p[1])));
    const [, bent, own] = at('an arc that goes on into a line'); const [line] = lines.setback(turf, bent, own); assert.ok(far([14.497, -9.587], line) > 6.4, 'the corner keeps its distance: ' + JSON.stringify(line));
    const [, slant, some] = at('slanted'); const [ring] = lines.setback(turf, slant, some); assert.ok(far([38.838, 35.868], ring) > 0.5, 'no needle along the third side: ' + JSON.stringify(ring));
  }, 30000);

  test('setback: the core works out the same building lines from the same boundaries and distances, with arcs and without (P-2024)', async (assert) => {
    const real = new URLSearchParams(location.search).get('python') === '1'; if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['bearbeta']); const lines = D.require('data/setback-lines'); const turf = await turfOf(); const rows = CASES.map(([name, outline, all]) => { const sides = lines.sidesOf(outline); const distances = sides.map((_x, i) => all[i % all.length]); return { name, outline, distances, lengths: sides.map((x) => x.length), rings: lines.setback(turf, outline, distances) }; });
    const { bridge } = await D.ensure(['engines'], () => D.require('data/python-bridge')); const bytes = D.require('tests/fixtures/small-ifc').start({ name: 'tomt.ifc' }).text();
    const res = await bridge.run(`import json
rows, text = json.loads(${JSON.stringify(JSON.stringify([rows, bytes]))})
${COMPARE}`);
    const said = res.entries.filter((/** @type {any} */ e) => e.kind !== 'input').map((/** @type {any} */ e) => e.text || '').join('\n'); const m = /SAID (.*)/.exec(said); assert.ok(m, said.slice(-1500)); const got = JSON.parse(m[1]);
    assert.equal(got.length, rows.length + 2); assert.deepEqual(got.filter((/** @type {any} */ x) => !x.same), [], 'the same sides, areas, corners and arcs, and nowhere three millimetres apart'); return JSON.stringify(got.map((/** @type {any} */ x) => [x.name, x.off]));
  }, 300000);

  test('setback: how far a building stands from each side, and the strip along a line', async (assert) => {
    await D.ensure(['bearbeta']);
    const lines = D.require('data/setback-lines');
    assert.deepEqual(lines.standing(PLOT, [[[84, 20], [94, 20], [94, 30], [84, 30]]]), { distances: [10, 36, 40, 4], beyond: false });
    assert.deepEqual(lines.standing(PLOT, [[[70, 20], [94, 20], [94, 30], [70, 30]]]), { distances: [10, 36, 40, 0], beyond: true });
    assert.deepEqual(lines.strip([[0, 0], [10, 0], [10, 10]], 4), { outline: [[0, -2], [12, -2], [12, 10], [8, 10], [8, 2], [0, 2]] });
    assert.deepEqual(lines.strip([[0, 0], [10, 0]], 3, 'left'), { outline: [[0, -3], [10, -3], [10, 0], [0, 0]] }, 'the line is its left edge');
    assert.deepEqual([lines.strip([[0, 0], [10, 0], [0, 0.5]], 3), lines.strip([[1, 1]], 3)], [{ error: 'sharp' }, { error: 'short' }]);
  });

  test('setback: the model\'s own closed boundaries are read in the project\'s plan, and the building lines and easements beside them', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'tomt.ifc' });
    const line = (type, pts, at) => m.add(`IFCANNOTATION('${m.G()}',$,'${type}',$,'${type}',#${at},#${m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION($,'Annotation','Curve2D',(#${m.add(`IFCPOLYLINE((${pts.map((p) => '#' + m.add(`IFCCARTESIANPOINT((${p.map((v) => v.toFixed(1)).join(',')}))`)).join(',')}))`)}))`)}))`)})`);
    const ring = [[0, 0], [20, 0], [20, 10], [0, 10], [0, 0]]; const at = m.place(5, 7, 0);
    const id = line('PROPERTYLINE', ring, at); const back = line('SETBACK', ring, at); const way = line('EASEMENT', ring.slice(0, 2), at); line('SURVEY', ring, at); line('PROPERTYLINE', ring.slice(0, 3), at);
    const { boundaries, lines } = await D.require('data/ifc-step').details('boundaries', 'prov-tomt', async () => new TextEncoder().encode(m.text()));
    assert.deepEqual(boundaries, [{ id, name: 'PROPERTYLINE', outline: [[5, 7], [25, 7], [25, 17], [5, 17]] }]);
    assert.deepEqual(lines, [{ id: back, name: 'SETBACK', kind: 'setback', rings: [[[5, 7], [25, 7], [25, 17], [5, 17]]], open: false }, { id: way, name: 'EASEMENT', kind: 'easement', rings: [[[5, 7], [25, 7]]], open: true }]);
  }, 30000);

  test('setback: a boundary and a building line with arcs are read with them, indexed and as trimmed circles (P-1992)', async (assert) => {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'tomt.ifc' }); const at = m.place(5, 7, 0); const pt = (/** @type {number[]} */ p) => '#' + m.add(`IFCCARTESIANPOINT((${p.map((v) => v.toFixed(3)).join(',')}))`);
    const line = (/** @type {string} */ type, /** @type {number} */ curve) => m.add(`IFCANNOTATION('${m.G()}',$,'${type}',$,'${type}',#${at},#${m.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${m.add(`IFCSHAPEREPRESENTATION($,'Annotation','Curve2D',(#${curve}))`)}))`)})`);
    const list = m.add('IFCCARTESIANPOINTLIST2D(((0.,0.),(40.,0.),(55.,15.),(40.,30.),(0.,30.)))'); line('PROPERTYLINE', m.add(`IFCINDEXEDPOLYCURVE(#${list},(IFCLINEINDEX((1,2)),IFCARCINDEX((2,3,4)),IFCLINEINDEX((4,5,1))),.F.)`));
    const axes = m.add(`IFCAXIS2PLACEMENT2D(${pt([40, 15])},$)`); const bow = m.add(`IFCTRIMMEDCURVE(#${m.add(`IFCCIRCLE(#${axes},15.)`)},(${pt([40, 0])}),(${pt([40, 30])}),.T.,.CARTESIAN.)`);
    const part = (/** @type {number} */ c) => '#' + m.add(`IFCCOMPOSITECURVESEGMENT(.CONTINUOUS.,.T.,#${c})`); const poly = (/** @type {number[][]} */ pts) => m.add(`IFCPOLYLINE((${pts.map(pt).join(',')}))`);
    line('SETBACK', m.add(`IFCCOMPOSITECURVE((${[part(poly([[0, 0], [40, 0]])), part(bow), part(poly([[40, 30], [0, 30], [0, 0]]))].join(',')}),.F.)`));
    const got = await D.require('data/ifc-step').details('boundaries', 'prov-tomt-bage', async () => new TextEncoder().encode(m.text())); const want = [[5, 7], [45, 7, 60, 22], [45, 37], [5, 37]];
    assert.deepEqual([got.boundaries.map((/** @type {any} */ x) => x.outline), got.lines.map((/** @type {any} */ x) => [x.rings, x.open])], [[want], [[[want], false]]]);
  }, 30000);

  test('setback: ui: distances on a plot with an arc make a step with the arc in it (P-1992)', async (assert) => {
    await D.ensure(['ai', 'bearbeta']); await turfOf(); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('bagen'); writeTools.call(cs, 'create_property_line', { outline: [[0, 0], [40, 0, 55, 15], [40, 30], [0, 30]], kind: 'boundary' });
    const same = (/** @type {any} */ p) => p; const s = { tool: 'propertyline', error: '', chain: [], hover: null }; const plot = { kind: 'setback', land_id: '', name: '' };
    const tool = D.require('ui/bearbeta/setback-tool').create({ s, plot, options: { ops: () => cs.ops }, addAll: (/** @type {any[]} */ list) => list.every((x) => { const got = writeTools.call(cs, x.tool, x.args); s.error = got.error || ''; return !got.error; }), optionalNumber: () => document.createElement('span'), render() {}, card() {}, draw() {}, world: same, toStorey: same, storey: () => null });
    Object.assign(plot, { way: 'distance', all: '4,5' }); tool.fields(); await until(() => (tool.result() || { rings: [] }).rings.length === 1, 'the line');
    const drawn = tool.sketch(); assert.ok(drawn[drawn.length - 1].pts.length > 20 && drawn.every((/** @type {any} */ x) => x.pts.every((/** @type {number[]} */ p) => p.length === 2)), 'shown as it curves');
    tool.write(); assert.equal(s.error, ''); assert.deepEqual([cs.ops[1].boundary, cs.ops[1].outline.map((/** @type {number[]} */ p) => p.length)], ['new-1', [2, 4, 2, 2]], JSON.stringify(cs.ops[1].outline));
  }, 30000);

  test('setback: ui: distances that leave two areas give one line round both, which belongs to its boundary', async (assert) => {
    await D.ensure(['ai', 'bearbeta']); await turfOf(); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('halsen'); const { t } = D.require('ui/base');
    const neck = [[0, 0], [20, 0], [20, 8], [40, 8], [40, 0], [60, 0], [60, 20], [40, 20], [40, 12], [20, 12], [20, 20], [0, 20]];
    writeTools.call(cs, 'create_property_line', { outline: neck, kind: 'boundary' });
    const same = (p) => p; const s = { tool: 'propertyline', error: '', chain: [], hover: null }; const plot = { kind: 'setback', land_id: '', name: '' };
    const tool = D.require('ui/bearbeta/setback-tool').create({ s, plot, options: { ops: () => cs.ops }, addAll: (list) => list.every((x) => { const got = writeTools.call(cs, x.tool, x.args); s.error = got.error || ''; return !got.error; }), optionalNumber: () => document.createElement('span'), render() {}, card() {}, draw() {}, world: same, toStorey: same, storey: () => null });
    Object.assign(plot, { way: 'distance', all: '3' }); tool.fields();
    await until(() => (tool.result() || { rings: [] }).rings.length === 2, 'the two areas'); tool.write();
    assert.equal(s.error, ''); assert.equal(cs.ops.length, 2); assert.deepEqual([cs.ops[1].boundary, cs.ops[1].further_outlines.length], ['new-1', 1]);
    assert.equal(D.require('viz/ol-storey').draftOf(cs.ops[1]).length, 2, 'both are drawn'); assert.ok(writeTools.describe(cs.ops[1]).includes(t('ai.change.create_property_line.areas', { n: '2' })));
    plot.again = 'new-2'; assert.equal(tool.sketch().length, 12 + 2 + 2, 'the sides, the line there is and the new one');
  }, 30000);

  test('setback: ui: distances typed per side give the building line and say how the walls stand; a width gives an easement', async (assert) => {
    await D.ensure(['ai', 'bearbeta']);
    const tools = D.require('ui/bearbeta/model-tools'); const writeTools = D.require('ai/write-tools'); const { t, i18n } = D.require('ui/base'); const two = (v) => i18n.formatNumber(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const cs = writeTools.create('tomten'); let sketch = /** @type {any} */ ({ lines: [], labels: [] });
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [100 + x / 10, 50 + y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch(x) { sketch = x; }, setTool(x) { this.tool = x; } };
    const storey = { name: 'Plan 1', elevation: 3, frame: { origin: [100, 50, 3], angle: 0 } }; const wall = { id: 9, type: 'IfcWall', name: 'V1', rings: [[[-15.6, -30], [-5, -30], [-5, -29.8], [-15.6, -29.8]]] };
    let reads = 0;
    const bar = tools.create({ handle: () => view, storeys: () => [storey], ops: () => cs.ops, add: (name, args) => writeTools.call(cs, name, args), planOf: () => ({ frame: storey.frame, axes: [], grids: [], outlines: [wall] }),
      propertyLines: () => ({ key: 'filen', read: async () => { reads++; return [{ id: 77, name: 'Exempelby 1:2', outline: [[0, 0], [30, 0], [30, 30], [0, 30]] }, { id: 78, name: 'Mot vägen', kind: 'setback', rings: [[[1, 1], [9, 1], [9, 9], [1, 9]], [[12, 1], [20, 1], [20, 9], [12, 9]]], open: false }]; } }) });
    document.body.appendChild(bar.el);
    const q = (sel) => bar.el.querySelector(sel); const press = (sel) => q(sel).querySelector('button').click();
    const set = (sel, value) => { const el = /** @type {any} */ (q(sel)); assert.ok(el, 'there is ' + sel); el.value = value; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); };
    const clicks = (pts) => { for (const p of pts) bar.tool.click(p[0], p[1], {}); };
    const error = () => (q('[data-model-tools-error]') || { textContent: '' }).textContent; const said = (kind) => { const el = q(`[data-setback-said="${kind}"]`); return el ? el.textContent : ''; };
    try {
      bar.use('propertyline');
      clicks([[-200, -400], [300, -400], [300, 200], [-200, 200], [-200, -400]]);
      assert.deepEqual(cs.ops[0].outline, PLOT, 'the boundary: ' + error());
      set('[data-model-tools-plot-kind]', 'setback'); set('[data-setback-way]', 'distance');
      await until(() => reads === 1 && q('[data-setback-from]'), 'the model\'s boundary beside the one drawn');
      assert.deepEqual(q('[data-setback-from]').options.map((x) => x.value), ['new-1', '#77']);
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.setback.hint'));
      assert.equal(q('[data-model-tools-plot-land]'), null, 'the designation belongs to the boundary');
      assert.equal(bar.el.querySelectorAll('[data-setback-side]').length, 4);
      press('[data-setback-make]');
      assert.equal(error(), t('model.edit.setback.err.distance')); assert.equal(cs.ops.length, 1);
      set('[data-setback-all]', '4,5');
      await until(() => said('area'), 'the area inside the line');
      // The wall begins 4.4 m from the last side.
      assert.equal(said('close'), t('model.edit.setback.close', { storey: 'Plan 1', sides: t('model.edit.setback.close.side', { no: 4, has: two(4.4), asked: two(4.5) }) }));
      assert.equal(sketch.lines.length, 5, 'four sides and the line'); assert.equal(sketch.labels.length, 4, 'each side with its number');
      set('[data-setback-side="4"]', '4,4'); set('[data-setback-side="1"]', '6');
      assert.equal(said('keeps'), t('model.edit.setback.keeps', { storey: 'Plan 1' }), 'the wall keeps them now: ' + said('close'));
      clicks([[0, 0]]);
      assert.equal(error(), t('model.edit.setback.click'), 'a click draws nothing here'); assert.equal(cs.ops.length, 1);
      press('[data-setback-make]');
      assert.deepEqual([cs.ops[1].tool, cs.ops[1].kind, cs.ops[1].outline], ['create_property_line', 'setback', [[84.4, 16], [125.5, 16], [125.5, 65.5], [84.4, 65.5]]], 'the building line in the change set: ' + error());
      assert.equal(cs.ops[1].boundary, 'new-1', 'which follows its boundary');
      set('[data-setback-all]', '60');
      assert.equal(said('none'), t('model.edit.setback.nothing'));
      // The model's own boundary has distances of its own.
      set('[data-setback-from]', '#77'); set('[data-setback-all]', '3'); press('[data-setback-make]');
      assert.deepEqual([cs.ops[2].outline, cs.ops[2].boundary], [[[3, 3], [27, 3], [27, 27], [3, 27]], 77], error());
      // Servitut: a width first, then a line, ended by Enter; the first point again does not close it.
      set('[data-model-tools-plot-kind]', 'easement');
      clicks([[0, 0]]);
      assert.equal(error(), t('model.edit.easement.err.width'));
      set('[data-easement-width]', '4');
      assert.deepEqual([error(), q('[data-model-tools-hint]').textContent], ['', t('model.edit.propertyline.first')], 'then the line');
      clicks([[0, 0], [100, 0], [100, 100]]);
      assert.equal(q('[data-model-tools-hint]').textContent, t('model.edit.propertyline.next'));
      bar.tool.key(/** @type {any} */ ({ key: 'Enter', preventDefault() {} }));
      assert.deepEqual([cs.ops[3].outline, cs.ops[3].name], [[[100, 48], [112, 48], [112, 60], [108, 60], [108, 52], [100, 52]], t('model.edit.easement.name')], error());
      assert.ok(!writeTools.describe(cs.ops[3]).includes(t('model.edit.easement.name') + ' ' + t('model.edit.easement.name')), 'an unnamed one is said once');
      assert.deepEqual([cs.ops.length, cs.ops[3].kind], [4, 'easement'], 'told apart from a boundary, in one step');
      assert.deepEqual(D.require('ui/bearbeta/setback-tool').boundariesOf(cs.ops).map((op) => op.ref), ['new-1'], 'and no boundary to measure from');
      // The model's own boundary drawn anew in place: named, then the new line; the one after is a new line again.
      set('[data-model-tools-plot-kind]', 'boundary'); set('[data-model-tools-plot-name]', '');
      set('[data-plot-again]', '#77'); assert.equal(sketch.lines.length, 1, 'the line there is'); assert.equal(q('[data-model-tools-plot-land]'), null);
      clicks([[-200, -400], [300, -400], [300, 100], [-200, 100], [-200, -400]]);
      assert.deepEqual([cs.ops[4].tool, cs.ops[4].id, cs.ops[4].outline], ['edit_property_line', 77, [[80, 10], [130, 10], [130, 60], [80, 60]]], error());
      assert.equal(q('[data-plot-again]').value, '');
      const drawn = D.require('ui/bearbeta/setback-tool').boundariesOf(cs.ops.concat([{ tool: 'edit_property_line', id: 'new-1', outline: [[0, 0], [9, 0], [9, 9]] }]));
      assert.deepEqual(drawn[0].outline, [[0, 0], [9, 0], [9, 9]], 'a boundary of the change set as it is last drawn');
      // P-1354: a building line and an easement drawn anew in place, by hand (its own from then on), from distances, and as another strip.
      const last = () => { const { tool, ...args } = cs.ops[cs.ops.length - 1]; return [tool, args]; }; const n = cs.ops.length;
      set('[data-model-tools-plot-kind]', 'setback'); set('[data-setback-way]', 'draw');
      assert.deepEqual(q('[data-plot-again]').options.map((x) => x.value), ['', 'new-2', 'new-3', '#78'], 'those of the change set and the model\'s');
      set('[data-plot-again]', '#78'); assert.equal(sketch.lines.length, 2, 'it goes round two areas');
      clicks([[-200, -400], [300, -400], [300, 100], [-200, 100], [-200, -400]]);
      assert.deepEqual(last(), ['edit_property_line', { id: 78, outline: [[80, 10], [130, 10], [130, 60], [80, 60]], boundary: '' }], error());
      set('[data-plot-again]', 'new-2'); set('[data-setback-way]', 'distance'); set('[data-setback-from]', '#77'); set('[data-setback-all]', '5');
      assert.equal(q('[data-setback-make]').textContent.trim(), t('model.edit.setback.redraw')); press('[data-setback-make]');
      assert.deepEqual(last(), ['edit_property_line', { id: 'new-2', outline: [[85, 15], [125, 15], [125, 55], [85, 55]], boundary: 77 }], error()); assert.equal(q('[data-plot-again]').value, '');
      set('[data-model-tools-plot-kind]', 'easement'); set('[data-plot-again]', 'new-4'); clicks([[0, 0], [100, 0]]); bar.tool.key(/** @type {any} */ ({ key: 'Enter', preventDefault() {} }));
      assert.deepEqual(last(), ['edit_property_line', { id: 'new-4', outline: [[100, 48], [110, 48], [110, 52], [100, 52]] }], error()); assert.equal(cs.ops.length, n + 3);
      // The fields come along from Bearbeta to Rita, and the kind chosen there still decides what is asked for.
      bar.refill(bar.half().fields); set('[data-model-tools-plot-kind]', 'boundary'); assert.equal(q('[data-setback-way]'), null);
      set('[data-model-tools-plot-kind]', 'setback'); assert.ok(q('[data-setback-way]'), 'how the line comes'); set('[data-model-tools-plot-kind]', 'easement'); assert.ok(q('[data-easement-width]'), 'how wide it is');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** What the core 1.123.0 measures with the browser's own IfcOpenShell (?python=1): a hole cut out of a solid along a line, in a wall of the core's form and in a swept one, a curved wall under a roof, a corner at another angle than a right one and another surface for a layer. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const SCRIPT = `
import json, math, ifcopenshell, ifcopenshell.geom, ifcopenshell.util.element as el, dataspatium as d, ifc_model_ops as m
def new(*steps):
    x = m.new_model()
    model = x[0] if isinstance(x, tuple) else x
    cs = d._ChangeSet(model)
    cs.apply([{"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}, {"name": "Plan 2", "elevation": 3}], "grid": None}] + list(steps))
    return model, cs
def drill(model, e, at, voids):
    k = m.ChangeSet(model).scale
    point = lambda c: model.createIfcCartesianPoint(tuple(float(v) for v in c))
    up = model.createIfcDirection((0.0, 0.0, 1.0))
    tool = lambda c: model.createIfcExtrudedAreaSolid(model.createIfcCircleProfileDef("AREA", None, None, 0.8 / k), model.createIfcAxis2Placement3D(point(c)), up, 8.0 / k)
    body = next(r for r in e.Representation.Representations if r.RepresentationIdentifier == "Body")
    at = [v / k for v in at]
    if not voids:
        body.Items, body.RepresentationType = [model.createIfcBooleanResult("DIFFERENCE", body.Items[0], tool(m._cs_at(m._cs_invert(m._cs_placement(e.ObjectPlacement)), at)))], "CSG"
        return
    shape = model.createIfcProductDefinitionShape(None, None, [model.createIfcShapeRepresentation(body.ContextOfItems, "Body", "SweptSolid", [tool((0, 0, 0))])])
    o = model.create_entity("IfcOpeningElement", GlobalId=ifcopenshell.guid.new(), Representation=shape, ObjectPlacement=model.createIfcLocalPlacement(None, model.createIfcAxis2Placement3D(point(at))))
    model.create_entity("IfcRelVoidsElement", GlobalId=ifcopenshell.guid.new(), RelatingBuildingElement=e, RelatedOpeningElement=o)
def net(model, e):
    d._ChangeSet(model).apply([{"tool": "compute_quantities", "ids": None}])
    got = [v for q in el.get_psets(e, qtos_only=True).values() for k, v in q.items() if k in ("NetVolume", "Volume")]
    return got + [m.ChangeSet.solid_volume(e)]
out = {"version": ifcopenshell.version, "holes": []}
line = {"tool": "create_alignment", "name": "Line", "start": [0, 0], "direction": 0, "start_height": 10, "vertical": [{"type": "gradient", "length": None, "start_gradient": 0}]}
course = {"tool": "create_element", "name": "Layer", "shape": {"profile": "polygon", "outline": [[-1, -0.5], [1, -0.5], [1, 0.5], [-1, 0.5]], "alignment": {"id": "Line"}}}
for cls in ("IfcCourse", "IfcWall"):
    for plan in ([{"type": "line", "length": 10}], [{"type": "line", "length": 8}, {"type": "arc", "length": 12, "start_radius": 40}]):
        for voids in (False, True):
            model, cs = new(dict(line, horizontal=plan), dict(course, ifc_class=cls))
            e = model.by_type(cls)[0]
            drill(model, e, [5, 0, 6], voids)
            raw = ifcopenshell.geom.create_shape(ifcopenshell.geom.settings(), e)
            out["holes"].append([cls, len(plan), voids, 2 * sum(p["length"] for p in plan) - math.pi * 0.64, net(model, e), abs(m._plain_volume(raw.geometry)), len(m.volumes_along(model))])
for more in ({}, {"through": [2, 1.5]}):
    for voids in (False, True):
        model, cs = new(dict({"tool": "create_wall", "storey": "Plan 1", "start": [0, 0], "end": [4, 0], "thickness": 2.0, "height": 3, "name": None}, **more))
        e = model.by_type("IfcWall")[0]
        whole = m.ChangeSet.solid_volume(e)
        drill(model, e, [2, 1.5 if more else 0, -1], voids)
        out["holes"].append(["wall", len(more), voids, whole - math.pi * 0.64 * 3, net(model, e), 0, 0])
roof = {"tool": "create_roof", "storey": "Plan 1", "shape": "gable", "outline": [[-1, -1], [7, -1], [7, 5], [-1, 5]], "pitch": 30, "overhang": 0, "thickness": 0.2, "ridge": "x", "base": 2.5, "name": "R"}
model, cs = new({"tool": "create_wall", "storey": "Plan 1", "start": [1, 0], "end": [5, 0], "through": [3, 3], "thickness": 0.2, "height": 3, "name": None}, roof, {"tool": "extend_walls", "ids": ["new-1"], "to": "new-2"})
e = cs.refs["new-1"]
out["curved"] = [next(iter(el.get_psets(e, qtos_only=True).values()))["NetVolume"], m.ChangeSet.solid_volume(e), cs.parameters(e)["height"]]
w = lambda a, b: {"tool": "create_wall", "storey": "Plan 1", "start": a, "end": b, "thickness": 0.2, "height": 3, "name": None}
model, cs = new(w([0, 0], [4, 0]), w([4, 0], [7, 3]))
out["skew"] = sum(m.ChangeSet.solid_volume(cs.refs[r]) for r in ("new-1", "new-2"))
square = lambda x, z: {"points": [[x, 0, z], [x + 6, 0, z], [x + 6, 6, z], [x, 6, z]], "triangles": [[0, 1, 2], [0, 2, 3]]}
model, cs = new({"tool": "create_surface_layer", "storey": "Plan 1", "ifc_class": "IfcCourse", "predefined_type": "PAVEMENT", "name": "Wearing", "surface": square(0, 10), "thickness": 0.05})
e = cs.refs["new-1"]
guid = e.GlobalId
d._ChangeSet(model).apply([{"tool": "edit_surface_layer", "id": guid, "surface": square(2, 11), "thickness": 0.1}])
out["layer"] = [model.by_guid(guid).id() == e.id(), m.ChangeSet.solid_volume(e)]
print("SAID" + json.dumps(out))`;

  test('core 1.123: another surface for a layer as a step, what is refused, and its thickness changed in Form with the length kept (edit_surface_layer)', async (assert) => {
    await ready(['ai', 'bearbeta']); const w = D.require('ai/write-tools'); const { t } = D.require('ui/i18n'); const cs = w.create('layer'); const surface = { points: [[0, 0, 10], [6, 0, 10], [6, 6, 10], [0, 6, 10]], triangles: [[0, 1, 2], [0, 2, 3]] };
    const made = w.call(cs, 'create_surface_layer', { storey: null, ifc_class: 'IfcCourse', predefined_type: 'PAVEMENT', object_type: null, name: 'Slitlager', surface, thickness: 0.05, length: null, description: null }); assert.ok(made.ok, made.error || '');
    const edit = (/** @type {any} */ more) => w.call(cs, 'edit_surface_layer', Object.assign({ id: 'new-1', surface, thickness: null, underside: null, length: null }, more)); assert.ok(edit({ thickness: 0.1, length: 6 }).ok);
    assert.deepEqual(cs.ops[1], { tool: 'edit_surface_layer', id: 'new-1', surface, thickness: 0.1, length: 6 }); const said = w.describe(cs.ops[1]); assert.ok(said.includes('new-1') && said.includes(t('ai.change.edit_surface_layer.length', { length: '6' })) && !/ai\.change|undefined|[{}|]/.test(said), said);
    assert.ok(edit({}).ok, 'the thickness it has'); assert.ok(edit({ id: 41, underside: surface.points.map(([x, y, z]) => [x, y, z - 0.2]) }).ok); assert.equal(cs.ops[3].underside[0][2], 9.8);
    assert.ok(w.call(cs, 'create_pavement', { ids: ['new-1'], name: 'Bana', kind: null, object_type: null, description: null }).ok); const pavement = cs.ops[4].ref;
    for (const [more, words] of /** @type {[any, string][]} */ ([[{ id: null }, 'id is required'], [{ id: pavement }, 'each of its courses'], [{ thickness: 0 }, 'thickness must be'], [{ length: 0 }, 'length must be'], [{ surface: null }, 'surface'], [{ underside: [[0, 0, 9]] }, 'as many points'], [{ underside: surface.points }, 'must lie below']])) { const error = String(edit(more).error); assert.ok(error.includes(words), `${words}: ${error}`); }
    // Read from a file: a course and a kerb 0.2 m and 0.12 m deep, turned a right angle in the project, and one whose sides slope.
    const box = (/** @type {number} */ d, /** @type {number} */ out) => `((0.,0.,0.),(6.,0.,0.),(6.,6.,0.),(0.,6.,0.),(${-out}.,0.,-${d}),(6.,0.,-${d}),(6.,6.,-${d}),(0.,6.,-${d}))`; const FACES = '((1,2,3),(1,3,4),(7,6,5),(8,7,5),(1,5,6),(1,6,2),(2,6,7),(2,7,3),(3,7,8),(3,8,4),(4,8,5),(4,5,1))';
    const one = (/** @type {number} */ at, /** @type {string} */ cls, /** @type {number} */ d, out = 0) => [`#${at}=IFCCARTESIANPOINTLIST3D(${box(d, out)},$);`, `#${at + 1}=IFCTRIANGULATEDFACESET(#${at},$,.T.,${FACES},$);`, `#${at + 2}=IFCSHAPEREPRESENTATION(#5,'Body','Tessellation',(#${at + 1}));`, `#${at + 3}=IFCPRODUCTDEFINITIONSHAPE($,$,(#${at + 2}));`, `#${at + 4}=${cls}('0Lager000000000000000${at / 10}',$,'L',$,$,#9,#${at + 3},$,$);`].join('\n');
    const text = ["ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('','',(''),(''),'','','');\nFILE_SCHEMA(('IFC4X3_ADD2'));\nENDSEC;\nDATA;", "#1=IFCPROJECT('0Projekt00000000000001',$,'P',$,$,$,$,(#5),#2);", '#2=IFCUNITASSIGNMENT((#3));', '#3=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);', '#4=IFCCARTESIANPOINT((100.,50.,10.));', "#5=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#6,$);", '#6=IFCAXIS2PLACEMENT3D(#4,#7,#8);', '#7=IFCDIRECTION((0.,0.,1.));', '#8=IFCDIRECTION((0.,1.,0.));', '#9=IFCLOCALPLACEMENT($,#6);',
      one(10, 'IFCCOURSE', 0.2), one(20, 'IFCKERB', 0.12), one(30, 'IFCCOURSE', 0.2, 1), "#40=IFCQUANTITYLENGTH('Length',$,$,6.,$);", "#41=IFCELEMENTQUANTITY('0Mangd0000000000000001',$,'Qto_KerbBaseQuantities',$,$,(#40));", "#42=IFCRELDEFINESBYPROPERTIES('0Mangd0000000000000002',$,$,$,(#24),#41);", 'ENDSEC;\nEND-ISO-10303-21;'].join('\n');
    const shapes = D.require('data/shape-edit'); const read = (/** @type {number} */ id) => D.require('data/ifc-step').shape('test:layer', async () => new TextEncoder().encode(text), id); const [course, kerb, sloped] = [await read(14), await read(24), await read(34)]; const of = (/** @type {any} */ f, ops = []) => shapes.stateOf(f, ops);
    assert.deepEqual([course, kerb].map((f) => shapes.measures(of(f)).map((/** @type {any} */ m) => [m.key, m.value, m.lock])), [[['thickness', 0.2, '']], [['height', 0.12, '']]]); assert.deepEqual([of(sloped).kind, of(sloped).why], ['', 'faces'], 'an underside of its own is not made plumb');
    const steps = shapes.steps(kerb, of(kerb), shapes.given(of(kerb), 'thickness', 0.15)); const want = { points: [[100, 50, 10], [100, 56, 10], [94, 56, 10], [94, 50, 10]], triangles: [[0, 1, 2], [0, 2, 3]] }; assert.deepEqual(steps, [{ tool: 'edit_surface_layer', args: { id: 24, surface: want, thickness: 0.15, underside: null, length: 6 } }]);
    assert.ok(w.call(cs, steps[0].tool, steps[0].args).ok); const now = cs.ops[cs.ops.length - 1]; const next = shapes.steps(kerb, of(kerb, [now, { tool: 'transform_elements', ids: [24], dx: 0, dy: 0, dz: 1 }]), shapes.given(of(kerb, [now, { tool: 'transform_elements', ids: [24], dx: 0, dy: 0, dz: 1 }]), 'thickness', 0.2)); assert.deepEqual([next[0].args.surface.points[0], next[0].args.thickness, next[0].args.length], [[100, 50, 11], 0.2, 6], 'after what the change set has');
    assert.equal(shapes.measures(of(Object.assign({}, course, { layers: { name: 'B', thickness: 0.2 } })))[0].lock, 'layers'); return 'ok';
  }, 60000);

  test('core 1.123 with Python: holes in what is swept along a line and in walls, a curved wall under a roof, a skew corner and a layer\'s other surface (P-2236, P-2264, P-1994)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines']); const { bridge } = D.require('data/python-bridge'); await bridge.start(); await bridge.ensurePackages(['ifcopenshell', 'ifc5d', 'shapely', 'numpy']);
    const res = await bridge.run(SCRIPT); const line = res.entries.map((/** @type {any} */ e) => e.text || '').join('\n').split('\n').find((/** @type {string} */ x) => x.startsWith('SAID')); assert.ok(line, JSON.stringify(res.entries).slice(-1500));
    const out = JSON.parse(String(line).slice(4)); console.log('DATASPATIUM-LOG: core 1.123: ' + line);
    const near = (/** @type {number} */ got, /** @type {number} */ want, /** @type {number} */ off, /** @type {string} */ what) => assert.ok(typeof got === 'number' && Math.abs(got - want) < off, what + ': ' + got + ', not ' + want);
    assert.equal(out.holes.length, 12);
    for (const [cls, plan, voids, want, got, , told] of out.holes) {
      const what = [cls, plan, voids].join(' '); assert.ok(got.length > 1, what + ' measured');
      for (const v of got) near(v, want, 0.05, what);
      assert.equal(told, 0, what + ' told as wrong');
    }
    near(out.curved[0], out.curved[1], 0.02, 'the curved wall'); near(out.curved[2], 2.5 + 3 * Math.tan(Math.PI / 6), 1e-4, 'its height');
    near(out.skew, (4 + Math.sqrt(18)) * 0.6, 1e-3, 'the skew corner'); assert.equal(out.layer[0], true); near(out.layer[1], 3.6, 1e-6, 'the layer'); return 'ok';
  }, 600000);
})();

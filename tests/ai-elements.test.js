// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for more building elements and door and window types (recommendations 4 and 11 of the native IFC study): create_element is a
 * create with a ref for the classes without a tool of their own (never a proxy) that checks its shape, PredefinedType, type, part_of,
 * host and a straight stair; define_type makes covering, column, beam, footing, railing, door and window types; create_opening takes a
 * door or window type with its size and side; the step list describes the new steps in every language; and the build text and
 * the class search point to create_element. With the real Pyodide (`?python=1` or cached components) the wheel makes the elements in
 * an IFC4 model in millimetres, with the stair's flight and landing and its railing as parts, and places typed doors and windows in an
 * IFC4.3 model by the known convention: flush with the wall's left face, a door opening toward it with a LEFT door's hinges toward
 * the wall's start, and turned around with side right; a second change set takes the type by its GlobalId. The columns, beams,
 * members, footings and a stair's flight get their base quantities from their bodies in the model's units (PLAN.md item 7), keep them
 * through a move and a new name, and pass the app's own IDS Avfallshantering in an IFC4.3 model in the same change set: the stair's
 * material reaches its flight and landing, which have no refs (decision F84 a), and a later change set gives a part another material
 * by GlobalId, which a stair's material given in the same change set leaves alone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test, said } = D.require('tests/harness');
  const writeTools = D.require('ai/write-tools');
  const agent = D.require('ai/agent');
  const modelTools = D.require('ai/model-tools');
  const i18n = D.require('ui/i18n');
  const catalog = D.require('engines/python/catalog');
  const { bridge } = D.require('data/python-bridge');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const ifcOps = D.require('data/ifc-ops');
  const ifcNew = D.require('data/ifc-new');
  const fixtures = D.require('tests/fixtures/ifc');
  const presets = D.require('analysis/ids-presets');
  const WASTE = 'presets/ids/SE-Dataspatium_Avfallshantering.ids';
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const SKIPPED = 'skipped: Python components not cached (open the page with ?python=1 to fetch them, about 13 MB more for IfcOpenShell)';
  const near = (a, b, eps = 1e-4) => typeof a === 'number' && Math.abs(a - b) <= eps;
  const nearAll = (a, b, eps = 1e-4) => Array.isArray(a) && a.length === b.length && a.every((v, i) => near(v, b[i], eps));
  const rect = (x, y, depth, along) => ({ profile: 'rectangle', x, y, radius: null, outline: null, depth, along: along || null });
  const polygon = (outline, depth) => ({ profile: 'polygon', x: null, y: null, radius: null, outline, depth, along: null });
  const circle = (radius, depth, along) => ({ profile: 'circle', x: null, y: null, radius, outline: null, depth, along: along || null });
  /** A create_element call with every field, null where not given. */
  const element = (patch) => Object.assign({ storey: 'Plan 3', ifc_class: 'IfcColumn', predefined_type: null, object_type: null, type: null, name: null, at: [0, 0], z: null, rotation: null, shape: rect(0.3, 0.3, 3), stair: null, part_of: null, host: null }, patch);
  const STAIR = { risers: 15, riser_height: 0.18, tread_length: 0.25, width: 1, thickness: null, landing: 1.2 };
  const door = (patch) => Object.assign({ kind: 'door', name: 'D1', layers: null, predefined_type: null, material: null, material_category: null, operation: 'SINGLE_SWING_LEFT', partitioning: null, width: 1, height: 2.1, lining_depth: 0.1 }, patch);
  const windowType = (patch) => Object.assign({ kind: 'window', name: 'F1', layers: null, predefined_type: null, material: null, material_category: null, operation: null, partitioning: 'DOUBLE_PANEL_VERTICAL', width: 1.2, height: 1.2, lining_depth: 0.1 }, patch);
  const opening = (patch) => Object.assign({ wall_id: 'new-1', offset: 2, width: null, height: null, sill: 0, fill: null, name: null, type: null, side: null }, patch);
  const WALL = { storey: 'Plan 3', start: [0, 0], end: [12, 0], thickness: 0.3, height: 2.7, name: 'Syd' };
  const layer = (material, thickness, category, role) => ({ material, thickness, category, role });
  /** The elements of the Python test: on Plan 3, new-1 the wall, then the types and elements in the order of their refs. */
  const STEPS = [
    ['create_storeys_and_grid', { storeys: [{ name: 'Plan 3', elevation: 6 }], grid: null }],
    ['create_wall', WALL],
    ['define_type', { kind: 'column', name: 'P1', layers: null, predefined_type: null, material: 'Stål', material_category: 'steel' }],
    ['create_element', element({ name: 'Pelare A', type: 'new-2', at: [3, 4], shape: rect(0.3, 0.3, 3) })],
    ['create_element', element({ ifc_class: 'IfcBeam', predefined_type: 'LINTEL', name: 'Balk', at: [0, 4], z: 2.5, rotation: 90, shape: rect(0.2, 0.4, 6, 'x') })],
    ['create_element', element({ ifc_class: 'IfcFooting', predefined_type: 'STRIP_FOOTING', name: 'Sula', at: null, z: -0.6, shape: polygon([[-0.3, -0.3], [12.3, -0.3], [12.3, 0.3], [-0.3, 0.3]], 0.4) })],
    ['define_type', { kind: 'covering', name: 'Golv1', layers: [layer('Ek', 0.014, 'wood', 'inner_finish'), layer('Underlag', 0.003, 'plastic', null)], predefined_type: 'FLOORING' }],
    ['create_element', element({ ifc_class: 'IfcCovering', name: 'Golv', type: 'new-6', at: null, shape: polygon([[0, 0.15], [12, 0.15], [12, 8], [0, 8]], null) })],
    ['create_element', element({ ifc_class: 'IfcCovering', predefined_type: 'CLADDING', name: 'Panel', at: [6, -0.161], shape: rect(12, 0.022, 2.7), host: 'new-1' })],
    ['create_element', element({ ifc_class: 'IfcStair', name: 'Trappa', at: [8, 2], rotation: 90, shape: null, stair: STAIR })],
    ['create_element', element({ storey: null, ifc_class: 'IfcRailing', predefined_type: 'HANDRAIL', name: 'Ledstång', at: [8.55, 2], z: 0.9, rotation: 90, shape: circle(0.025, 3.5, 'x'), part_of: 'new-9' })],
    ['create_element', element({ ifc_class: 'IfcFurniture', predefined_type: 'TABLE', name: 'Bord', at: [4, 6], shape: rect(1.2, 0.8, 0.72) })],
  ];
  const stdoutOf = (out) => out.entries.filter((e) => e.kind === 'stdout').map((e) => e.text).join('');
  /** Facts of a written IFC, read back with IfcOpenShell in the app's Python: the code ends by printing one line of JSON. */
  async function factsOf(bytes, code) {
    await bridge.writeFile('/data/step/elements-facts.ifc', bytes.slice());  // the engine transfers, and a browser detaches, the buffer
    const out = await bridge.run(['import json', 'import ifcopenshell', 'import ifcopenshell.util.element as el', 'import ifcopenshell.util.placement as pl', 'import ifcopenshell.util.unit',
      'm = ifcopenshell.open("/data/step/elements-facts.ifc")', 'scale = ifcopenshell.util.unit.calculate_unit_scale(m)',
      'matrix = getattr(pl, "get_placement", None) or pl.get_local_placement',
      'def world(e, items):',
      '    M = matrix(e.ObjectPlacement)',
      '    return [[(M[k][0] * p[0] + M[k][1] * p[1] + M[k][2] * p[2] + M[k][3]) * scale for k in range(3)] for i in items for p in _dataspatium._cs_item_points(i)]',
      'def box(points):',
      '    return [round(min(p[k] for p in points), 4) for k in range(3)] + [round(max(p[k] for p in points), 4) for k in range(3)] if points else None',
      'def items(e):',
      '    out = []',
      '    for r in (e.Representation.Representations if e.Representation else ()):',
      '        for i in r.Items:',
      '            out += list(i.MappingSource.MappedRepresentation.Items) if i.is_a("IfcMappedItem") else [i]',
      '    return out',
      'def frame(e):',
      '    M = matrix(e.ObjectPlacement)',
      '    return {"origin": [round(M[k][3] * scale, 4) for k in range(3)], "x": [round(M[k][0], 4) + 0.0 for k in range(3)], "y": [round(M[k][1], 4) + 0.0 for k in range(3)]}',
    ].concat(code).join('\n'));
    const error = out.entries.find((e) => e.kind === 'error');
    if (error) throw new Error(String(error.text));
    return JSON.parse(stdoutOf(out).trim().split('\n').pop() || 'null');
  }
  /** Per element by name (openings left out): class, PredefinedType, direct storey, whole, type, material, representation, box, frame,
   * and its own quantity sets in the file's units. */
  const ELEMENTS = [
    'def qtos(e):',
    '    return {d.Name: dict({q.Name: round(float(q[3]), 6) for q in d.Quantities}, method=d.MethodOfMeasurement)',
    '            for r in e.IsDefinedBy or () if r.is_a("IfcRelDefinesByProperties") for d in [r.RelatingPropertyDefinition] if d.is_a("IfcElementQuantity")}',
    'facts = {}',
    'for e in m.by_type("IfcElement"):',
    '    if e.is_a("IfcFeatureElement"):',
    '        continue',
    '    t = el.get_type(e)',
    '    c = el.get_container(e, should_get_direct=True)',
    '    mat = el.get_material(e)',
    '    rec = {"class": e.is_a(), "pt": getattr(e, "PredefinedType", None), "storey": c.Name if c else None, "part_of": e.Decomposes[0].RelatingObject.Name if e.Decomposes else None,',
    '           "type": t.Name if t else None, "type_class": t.is_a() if t else None, "type_pt": getattr(t, "PredefinedType", None) if t else None,',
    '           "material": getattr(mat, "Name", None) if mat is not None else None, "rep": [r.RepresentationType for r in e.Representation.Representations] if e.Representation else [],',
    // IFC4 deprecates IfcRelCoversBldgElements (IFC102): a covering is then part of the element it covers.
    '           "box": box(world(e, items(e))), "frame": frame(e), "covers": [r.RelatingBuildingElement.Name for r in getattr(e, "CoversElements", None) or ()]',
    '                    + [r.RelatingObject.Name for r in getattr(e, "Decomposes", None) or () if e.is_a("IfcCovering") and r.RelatingObject.is_a("IfcElement")], "qto": qtos(e)}',
    '    if e.is_a("IfcStairFlight"):',
    '        rec["pset"] = {k: v for k, v in el.get_psets(e).get("Pset_StairFlightCommon", {}).items() if k != "id"}',
    // IFC4 deprecates the flight's own counts (IFC102): they are read from Pset_StairFlightCommon there.
    '        sf = el.get_pset(e, "Pset_StairFlightCommon") or {}',
    '        rec["counts"] = [e.NumberOfRisers if e.NumberOfRisers is not None else sf.get("NumberOfRiser"), e.NumberOfTreads if e.NumberOfTreads is not None else sf.get("NumberOfTreads"),',
    '                         round((e.RiserHeight if e.RiserHeight is not None else sf.get("RiserHeight")) * scale, 6), round((e.TreadLength if e.TreadLength is not None else sf.get("TreadLength")) * scale, 6)]',
    '    if e.is_a("IfcRampFlight"):',
    '        rec["pset"] = {k: v for k, v in el.get_psets(e).get("Pset_RampFlightCommon", {}).items() if k != "id"}',
    '        rec["angle"] = ifcopenshell.util.unit.calculate_unit_scale(m, "PLANEANGLEUNIT")',
    '    facts[e.Name] = rec',
    'print(json.dumps({"scale": scale, "elements": facts}))',
  ];
  /** Per door and window by name: its type and attributes, frame, and the boxes of the type's mapped items: all, the panel, the handles. */
  const FILLS = [
    'facts = {}',
    'for e in m.by_type("IfcDoor") + m.by_type("IfcWindow"):',
    '    t = el.get_type(e)',
    '    parts = [(i, box(world(e, [i]))) for i in items(e)]',
    '    rec = {"type": t.Name if t else None, "type_class": t.is_a() if t else None, "type_pt": getattr(t, "PredefinedType", None) if t else None,',
    '           "operation": getattr(t, "OperationType", None) if t else None, "partitioning": getattr(t, "PartitioningType", None) if t else None,',
    '           "pt": e.PredefinedType, "own_operation": getattr(e, "OperationType", None), "own_partitioning": getattr(e, "PartitioningType", None),',
    '           "rep": [r.RepresentationType for r in e.Representation.Representations], "size": [round(e.OverallWidth * scale, 4), round(e.OverallHeight * scale, 4)],',
    '           "frame": frame(e), "all": box(world(e, items(e))),',
    '           "panel": box([p for i, b in parts if abs(b[3] - b[0] - 0.95) < 1e-3 for p in world(e, [i])]),',
    '           "handles": box([p for i, b in parts if b[3] - b[0] < 0.15 and b[2] - frame(e)["origin"][2] > 0.5 for p in world(e, [i])]),',
    // IFC4.3 deprecates IfcDoorLiningProperties and IfcWindowLiningProperties (IFC102) for the standard sets of the same name.
    '           "lining": ([p.LiningDepth * scale for p in (t.HasPropertySets or ()) if p.is_a("IfcDoorLiningProperties") or p.is_a("IfcWindowLiningProperties")]',
    '                      + [v * scale for v in (el.get_pset(t, "Pset_DoorLiningProperties", "LiningDepth"), el.get_pset(t, "Pset_WindowLiningProperties", "LiningDepth")) if v]) if t else [],',
    '           "qto": {q.Name: round(float(q[3]), 6) for r in e.IsDefinedBy or () if r.is_a("IfcRelDefinesByProperties") and r.RelatingPropertyDefinition.is_a("IfcElementQuantity") for q in r.RelatingPropertyDefinition.Quantities}}',
    '    facts[e.Name] = rec',
    'print(json.dumps({"scale": scale, "fills": facts}))',
  ];

  /** The wheel's notes other than those every new change set may carry: IsExternal left out on an open storey, no CRS yet. */
  // The core's summary of a stair's geometry (1.38.0: risers, treads, 2R+G and pitch) is information, not something left out.
  const ownNotes = (notes) => (notes || []).filter((n) => !/^IsExternal was left out|^GRF003|^stair .+: \d+ risers of /.test(String(n)));
  /** The base quantities of a profile of `area` and `perimeter` extruded `length` (in the file's units: `k` file units per metre). */
  const profileQto = (length, area, perimeter, k = 1) => ({ Length: length * k, CrossSectionArea: area, OuterSurfaceArea: perimeter * length, GrossSurfaceArea: perimeter * length + 2 * area,
    NetSurfaceArea: perimeter * length + 2 * area, GrossVolume: area * length, NetVolume: area * length, method: 'BaseQuantities' });
  /** The base quantities of a standing footing, its longer and shorter side and its height (in the file's units as profileQto). */
  const footingQto = (length, width, height, k = 1) => ({ Length: length * k, Width: width * k, Height: height * k, GrossVolume: length * width * height, NetVolume: length * width * height, method: 'BaseQuantities' });
  /** The volume of create_stair's flight t thick: the band between the nosings' line and the underside, less its part below the
   * floor and the triangles between that line and the steps, across the width. */
  const flightVolume = ({ risers: n, riser_height: h, tread_length: g, width }, t) => {
    const drop = t * Math.hypot(g, h) / g; const x0 = (drop - h) * g / h;
    return (drop * (n - 1) * g - x0 * (drop - h) / 2 - (n - 1) * g * h / 2) * width;
  };
  const flightQto = (volume) => ({ GrossVolume: volume, NetVolume: volume, method: 'BaseQuantities' });
  const RAMP = { length: 6, rise: 0.5, width: 1.5, thickness: null, landing: 1.5 };
  /** A balcony's railing (catalogue 1.12.0): out from the wall at y = 0, along the front and back, with a glass panel. */
  const RAILING = { path: [[0, 0], [0, -1.5], [4, -1.5], [4, 0]], height: null, rail: null, spacing: null, panel: 0.01 };
  /** A section of create_element's shape (catalogue 1.10.0): every field, null where not given. */
  const section = (profile, patch) => Object.assign({ profile, x: null, y: null, radius: null, outline: null, wall: null, flange: null, fillet: null, section: null, depth: 3, along: null }, patch);
  const HEA200 = section('i', { x: 0.2, y: 0.19, wall: 0.0065, flange: 0.01, fillet: 0.018, section: 'HEA 200' });
  const IPE300 = section('i', { x: 0.15, y: 0.3, wall: 0.0071, flange: 0.0107, fillet: 0.015, section: 'IPE 300', depth: 6, along: 'x' });
  const VKR = section('rectangle_hollow', { x: 0.1, y: 0.1, wall: 0.005, section: 'VKR 100x100x5', depth: 2.7 });
  const KKR = section('circle_hollow', { radius: 0.0571, wall: 0.004, section: 'KKR 114.3x4' });
  /** define_type's profile (catalogue 1.11.0): every field, null where not given. */
  const typeProfile = (profile, patch) => Object.assign({ profile, x: null, y: null, radius: null, wall: null, flange: null, fillet: null, section: null }, patch);
  const TYPE_HEA = typeProfile('i', { x: 0.2, y: 0.19, wall: 0.0065, flange: 0.01, fillet: 0.018, section: 'HEA 200' });
  const TYPE_GLULAM = typeProfile('rectangle', { x: 0.09, y: 0.225, section: 'L40 90x225' });
  /** create_element's shape that takes the profile of the element's type. */
  const typeShape = (depth, along) => ({ profile: 'type', x: null, y: null, radius: null, outline: null, depth, along: along || null });
  /** The area and the outline of an I section with root fillets, as IFC's IfcIShapeProfileDef draws it. */
  const iFace = ({ x, y, wall, flange, fillet }) => [2 * x * flange + (y - 2 * flange) * wall + (4 - Math.PI) * fillet * fillet, 4 * x + 2 * y - 2 * wall + (2 * Math.PI - 8) * fillet];
  /** The volume of create_ramp's flight t thick: its outline in the walking line's vertical plane (ramp_solid) across the width. */
  const rampVolume = ({ length: l, rise: r, width }, t) => {
    const drop = t * Math.hypot(l, r) / l;
    const pts = r - drop <= 1e-9 ? [[0, 0], [l, r], [l, 0]] : [[0, 0], [l, r], [l, r - drop], [drop * l / r, 0]];
    let area = 0;
    for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i]; const [x2, y2] = pts[(i + 1) % pts.length]; area += x1 * y2 - x2 * y1; }
    return Math.abs(area) / 2 * width;
  };
  /** That a quantity set has exactly the quantities wanted, each within 1e-6. */
  const sameQto = (assert, got, want, label) => {
    assert.ok(got && Object.keys(got).sort().join() === Object.keys(want).sort().join(), label + ': ' + JSON.stringify(got));
    for (const [k, v] of Object.entries(want)) assert.ok(typeof v === 'string' ? got[k] === v : near(got[k], v, 1e-6), label + ' ' + k + ': ' + JSON.stringify(got));
  };
  test('ai elements: create_element is a create with a ref for the classes without a tool of their own and any other class, and checks its shape, PredefinedType, type, part_of and host', async (assert) => {
    assert.ok(writeTools.has('create_element') && writeTools.CREATES.includes('create_element'), 'a write tool that creates');
    const tool = writeTools.TOOLS.find((x) => x.name === 'create_element');
    assert.deepEqual(Object.keys(tool.parameters.properties), ['storey', 'ifc_class', 'predefined_type', 'object_type', 'type', 'name', 'at', 'z', 'rotation', 'shape', 'stair', 'curtain', 'ramp', 'railing', 'part_of', 'host', 'nested_in', 'ports']);
    assert.deepEqual(tool.parameters.properties.shape.required, ['profile', 'x', 'y', 'radius', 'outline', 'depth', 'along'], 'every field of the shape is required, null when not given');
    assert.deepEqual(tool.parameters.properties.stair.required, ['risers', 'riser_height', 'tread_length', 'width', 'thickness', 'landing']);
    assert.deepEqual(writeTools.ELEMENT_CLASSES, ['IfcColumn', 'IfcBeam', 'IfcMember', 'IfcFooting', 'IfcPile', 'IfcCovering', 'IfcRailing', 'IfcChimney', 'IfcShadingDevice', 'IfcSanitaryTerminal', 'IfcFurniture', 'IfcFurnishingElement', 'IfcStair', 'IfcCurtainWall', 'IfcRamp', 'IfcPlate', 'IfcBuildingElementPart', 'IfcMechanicalFastener']);
    assert.ok(writeTools.ELEMENT_CLASSES.every((c) => tool.description.includes(c)) && tool.description.includes('IfcBuildingElementProxy only when no class says what it is'), 'the tool names its classes, and a proxy last');
    assert.ok(['FLOORING', 'CEILING', 'CLADDING', 'ROOFING', 'INSULATION', 'search_ifc_class', 'USERDEFINED only with object_type'].every((w) => tool.description.includes(w)), 'the coverings\' values and how to choose');
    const cs = writeTools.create('elements-test');
    for (const [name, args] of STEPS) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    assert.deepEqual(cs.ops.map((op) => op.ref || null), [null, 'new-1', 'new-2', 'new-3', 'new-4', 'new-5', 'new-6', 'new-7', 'new-8', 'new-9', 'new-10', 'new-11'], 'one ref per create, as the wheel counts them');
    assert.deepEqual(cs.ops[3], { tool: 'create_element', storey: 'Plan 3', ifc_class: 'IfcColumn', predefined_type: null, object_type: null, name: 'Pelare A', at: [3, 4], z: 0, rotation: 0, shape: { profile: 'rectangle', x: 0.3, y: 0.3, radius: null, outline: null, depth: 3, along: 'z' }, stair: null, part_of: null, host: null, type: 'new-2', ref: 'new-3' }, 'the column as the wheel reads it');
    assert.equal(cs.ops[5].at, null, 'a polygon is in the storey\'s plane, without at');
    assert.equal(cs.ops[7].shape.depth, 0.017, 'a typed covering\'s depth is its layers\'');
    assert.ok(cs.ops[8].host === 'new-1' && cs.ops[10].part_of === 'new-9' && cs.ops[10].shape.along === 'x', 'host and part_of');
    assert.deepEqual(cs.ops[9].stair, { risers: 15, riser_height: 0.18, tread_length: 0.25, width: 1, thickness: 0.2, landing: 1.2 }, 'the stair, its thickness 0.2 by default');
    assert.ok(cs.ops[9].shape === null && cs.ops[9].at[0] === 8, 'a stair has no shape');
    const refused = (args, label) => { const out = writeTools.call(cs, 'create_element', args); assert.ok(out.error, label + ': ' + JSON.stringify(out)); return String(out.error || ''); };
    // Any class of IfcElement since catalogue 1.49.0; what the file's schema has is the core's to say.
    for (const [cls, as] of [['IfcBuildingElementProxy', 'IfcBuildingElementProxy'], ['IfcWall', 'IfcWall'], ['ifcBoiler', 'IfcBoiler'], ['IfcGeographicElement', 'IfcGeographicElement']])
      assert.ok(writeTools.call(cs, 'create_element', element({ ifc_class: cls })).ok && cs.ops[cs.ops.length - 1].ifc_class === as, cls);
    for (const cls of ['IfcSpace', 'IfcOpeningElement', 'IfcEarthworksCut', 'IfcWallType', 'IfcBuildingStorey']) assert.ok(refused(element({ ifc_class: cls }), cls).includes('tools of their own'), cls);
    assert.ok(refused(element({ ifc_class: 'IfcWallStandardCase' }), 'a deprecated case').includes('deprecated'));
    assert.ok(refused(element({ ifc_class: 'Wall' }), 'no IFC name').includes('search_ifc_class'));
    assert.ok(writeTools.call(cs, 'create_element', element({ ifc_class: 'ifccolumn' })).ok && cs.ops[cs.ops.length - 1].ifc_class === 'IfcColumn', 'the class in any case');
    assert.ok(refused(element({ predefined_type: 'pad footing' }), 'not a value').includes('predefined_type'));
    assert.ok(refused(element({ predefined_type: 'USERDEFINED' }), 'USERDEFINED without object_type').includes('object_type'));
    assert.ok(writeTools.call(cs, 'create_element', element({ predefined_type: 'USERDEFINED', object_type: 'Stolpe' })).ok, 'USERDEFINED with object_type');
    // A blank PredefinedType is none (null), never "" in the operation (model-ops.json 1.0.0 refuses "").
    assert.ok(writeTools.call(cs, 'create_element', element({ predefined_type: '  ' })).ok && cs.ops[cs.ops.length - 1].predefined_type === null, 'a blank predefined_type is null');
    assert.ok(writeTools.call(cs, 'create_element', element({ shape: null })).ok && cs.ops[cs.ops.length - 1].shape === null && cs.ops[cs.ops.length - 1].at, 'without a shape, at its place');
    assert.ok(/utan form|without a shape/.test(writeTools.describe(cs.ops[cs.ops.length - 1])), 'and the step says so');
    assert.ok(writeTools.call(cs, 'create_element', element({ shape: null, at: null })).ok && cs.ops[cs.ops.length - 1].at === null, 'or at the storey\'s origin');
    assert.ok(refused(element({ shape: Object.assign(rect(0.3, 0.3, 3), { profile: 'hexagon' }) }), 'another profile').includes('rectangle, circle, polygon'));
    assert.ok(refused(element({ shape: rect(0.3, null, 3) }), 'a rectangle without y').includes('shape.y'));
    assert.ok(refused(element({ shape: rect(0.3, 0.3, null) }), 'no depth').includes('shape.depth'));
    assert.ok(refused(element({ shape: Object.assign(polygon([[0, 0], [1, 0], [1, 1]], 1), { along: 'x' }) }), 'a lying polygon').includes('along must be z'));
    assert.ok(refused(element({ shape: polygon([[0, 0], [1, 0], [0, 0]], 1) }), 'two corners').includes('corners'));
    assert.ok(refused(element({ at: null }), 'a column without at').includes('at must be'));
    assert.ok(refused(element({ type: 'new-6' }), 'a covering type on a column').includes('column type'));
    assert.ok(refused(element({ type: 'new-3' }), 'an element is no type').includes('not a type'));
    assert.ok(refused(element({ ifc_class: 'IfcPlate', type: 'new-2' }), 'a plate with a define_type ref').includes('define_type makes no type for IfcPlate'));
    assert.ok(writeTools.call(cs, 'create_element', element({ ifc_class: 'IfcMember', type: 77 })).ok, 'but a member type of the model by id');
    assert.ok(refused(element({ ifc_class: 'IfcCovering', type: 'new-6', shape: polygon([[0, 0], [1, 0], [1, 1]], 0.02) }), 'a depth other than the layers\'').includes('leave depth null'));
    assert.ok(refused(element({ host: 'new-1' }), 'a host for a column').includes('host is for IfcCovering'));
    assert.ok(refused(element({ ifc_class: 'IfcCovering', host: 'new-2' }), 'a type as host').includes('define_type step'));
    assert.ok(writeTools.call(cs, 'create_element', element({ part_of: 'new-1' })).ok, 'a part of a wall (catalogue 1.45.0)');
    assert.ok(refused(element({ part_of: 'new-2' }), 'part of a type').includes('part_of takes'));
    assert.ok(refused(element({ ifc_class: 'IfcStair', shape: rect(1, 1, 1), stair: STAIR }), 'a stair with a shape').includes('takes stair'));
    assert.ok(refused(element({ ifc_class: 'IfcStair', shape: null, stair: null }), 'a stair without its flight').includes('stair:'));
    assert.ok(refused(element({ ifc_class: 'IfcStair', shape: null, stair: Object.assign({}, STAIR, { risers: 1 }) }), 'one riser').includes('risers'));
    assert.ok(refused(element({ ifc_class: 'IfcStair', shape: null, stair: Object.assign({}, STAIR, { thickness: 0.1 }) }), 'too thin').includes('at least the riser height'));
    assert.ok(refused(element({ ifc_class: 'IfcStair', shape: null, stair: STAIR, predefined_type: 'SPIRAL_STAIR' }), 'a spiral').includes('STRAIGHT_RUN_STAIR'));
    assert.ok(refused(element({ ifc_class: 'IfcStair', shape: null, stair: STAIR, part_of: 'new-9' }), 'a stair in a stair').includes('part_of and host must be null'));
    assert.ok(refused(element({ stair: STAIR }), 'a column with a stair').includes('stair is for IfcStair'));
    const wheel = writeTools.toWheel(cs);
    assert.ok(wheel.every((op) => !('ref' in op)) && wheel[10].part_of === 'new-9', 'the wheel counts the refs itself');
    const guids = writeTools.withGuids([Object.assign({}, wheel[10], { part_of: 501 }), Object.assign({}, wheel[8], { host: 502 })], (id) => (id === 501 ? '0YvctVUKr0kugbFTf53O9L' : id === 502 ? '1kTvXnbbzCWw8lcMd1dR4o' : null));
    assert.ok(guids[0].part_of === '0YvctVUKr0kugbFTf53O9L' && guids[1].host === '1kTvXnbbzCWw8lcMd1dR4o', 'part_of and host go to a server by their GlobalIds');
    return 'ok';
  });

  test('ai elements: create_element makes a straight ramp with its flight checked, refuses the others\' fields and the ramp\'s on other classes, and describes it (catalogue 1.9.0)', async (assert) => {
    const tool = writeTools.TOOLS.find((x) => x.name === 'create_element');
    assert.deepEqual(tool.parameters.properties.ramp.required, ['length', 'rise', 'width', 'thickness', 'landing']);
    assert.ok(tool.description.includes('IfcRamp'), 'the tool names the ramp');
    const cs = writeTools.create('elements-ramp');
    assert.ok(writeTools.call(cs, 'create_storeys_and_grid', STEPS[0][1]).ok);
    const ramp = element({ ifc_class: 'IfcRamp', name: 'Ramp', at: [2, 2], rotation: 90, shape: null, ramp: RAMP });
    const out = writeTools.call(cs, 'create_element', ramp);
    assert.ok(out.ok, JSON.stringify(out));
    const op = cs.ops[1];
    assert.ok(op.ref === 'new-1' && op.ifc_class === 'IfcRamp' && op.shape === null && op.stair === null, 'a create with a ref and no shape: ' + JSON.stringify(op));
    assert.deepEqual(op.ramp, { length: 6, rise: 0.5, width: 1.5, thickness: 0.2, landing: 1.5 }, 'the flight, its thickness 0.2 by default');
    assert.ok(writeTools.call(cs, 'create_element', element({ ifc_class: 'IfcRamp', at: [0, 0], shape: null, ramp: { length: 4, rise: 0.2, width: null, thickness: null, landing: null }, predefined_type: 'straight_run_ramp' })).ok
      && cs.ops[2].ramp.width === 1.2 && cs.ops[2].ramp.landing === null && cs.ops[2].predefined_type === 'STRAIGHT_RUN_RAMP', 'width 1.2 by default, no landing, the value in any case: ' + JSON.stringify(cs.ops[2]));
    const refused = (args, label) => { const res = writeTools.call(cs, 'create_element', args); assert.ok(res.error, label + ': ' + JSON.stringify(res)); return String(res.error || ''); };
    const withRamp = (patch, rampPatch) => Object.assign({}, ramp, patch || {}, { ramp: rampPatch === null ? null : Object.assign({}, RAMP, rampPatch || {}) });
    assert.ok(refused(withRamp({}, null), 'a ramp without its flight').includes('ramp:'));
    assert.ok(refused(withRamp({ shape: rect(1, 1, 1) }), 'a ramp with a shape').includes('takes ramp'));
    assert.ok(refused(withRamp({ stair: STAIR }), 'a ramp with a stair').includes('takes ramp'));
    assert.ok(refused(withRamp({}, { length: null }), 'no length').includes('ramp.length'));
    assert.ok(refused(withRamp({}, { rise: 0 }), 'no rise').includes('ramp.rise'));
    assert.ok(refused(withRamp({}, { length: 120 }), 'too long').includes('at most 100'));
    assert.ok(refused(withRamp({}, { length: 2, rise: 2 }), 'as steep as a stair').includes('a steeper way up is a stair'));
    assert.ok(refused(withRamp({ predefined_type: 'SPIRAL_RAMP' }), 'a spiral').includes('STRAIGHT_RUN_RAMP'));
    assert.ok(refused(withRamp({ part_of: 'new-1' }), 'a ramp in a ramp').includes('part_of and host must be null'));
    assert.ok(refused(element({ ramp: RAMP }), 'a column with a ramp').includes('ramp is for IfcRamp'));
    assert.ok(refused(element({ ifc_class: 'IfcStair', shape: null, stair: STAIR, ramp: RAMP }), 'a stair with a ramp').includes('takes stair'));
    assert.equal(cs.ops.length, 3, 'nothing refused was added');
    const before = i18n.language();
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, code);
        i18n.setLanguage(code, { persist: false });
        const line = writeTools.describe(op);
        assert.ok(line.startsWith('new-1 IfcRamp Ramp') && !/\{\w+\}|ai\.change\./.test(line) && ['6', said('0.5'), '1:12', said('1.5'), '90°'].every((w) => line.includes(w))
          && line.includes(i18n.t('ai.change.stair.landing', { landing: said('1.5') })), code + ': ' + line);
      }
    } finally { await i18n.loadLanguage(before); i18n.setLanguage(before, { persist: false }); }
  });
  test('ai elements: create_element makes a quarter-turn stair with stair.turn and first, refuses them on a straight one, and describes it (catalogue 1.13.0)', async (assert) => {
    const tool = writeTools.TOOLS.find((x) => x.name === 'create_element');
    assert.ok('turn' in tool.parameters.properties.stair.properties && 'first' in tool.parameters.properties.stair.properties && tool.description.includes('QUARTER_TURN_STAIR'), 'the tool has turn and first');
    const cs = writeTools.create('elements-turning-stair');
    assert.ok(writeTools.call(cs, 'create_storeys_and_grid', STEPS[0][1]).ok);
    const stair = (patch, own) => element(Object.assign({ ifc_class: 'IfcStair', name: 'Trappa', at: [2, 2], shape: null, stair: Object.assign({}, STAIR, { landing: null, turn: 'Left', first: null }, patch) }, own));
    assert.ok(writeTools.call(cs, 'create_element', stair({})).ok);
    assert.deepEqual(cs.ops[1].stair, { risers: 15, riser_height: 0.18, tread_length: 0.25, width: 1, thickness: 0.2, landing: null, turn: 'left', first: 7 }, 'turning left after half the risers, rounded down');
    assert.ok(writeTools.call(cs, 'create_element', stair({ turn: 'right', first: 10, landing: 1.2 }, { predefined_type: 'quarter_turn_stair' })).ok && cs.ops[2].stair.first === 10 && cs.ops[2].predefined_type === 'QUARTER_TURN_STAIR', 'right, ten first, the value in any case');
    assert.ok(writeTools.call(cs, 'create_element', element({ ifc_class: 'IfcStair', at: [0, 0], shape: null, stair: STAIR })).ok && !('turn' in cs.ops[3].stair), 'a straight stair carries no turn, as before');
    const refused = (args, label) => { const res = writeTools.call(cs, 'create_element', args); assert.ok(res.error, label + ': ' + JSON.stringify(res)); return String(res.error || ''); };
    assert.ok(refused(stair({ turn: 'around' }), 'another turn').includes('stair.turn must be left, right'));
    assert.ok(refused(stair({ first: 1 }), 'one riser first').includes('from 2 to 13'));
    assert.ok(refused(stair({ first: 14 }), 'one riser after').includes('from 2 to 13'));
    assert.ok(refused(stair({ turn: null, first: 5 }), 'first on a straight stair').includes('leave it null'));
    assert.ok(refused(stair({}, { predefined_type: 'STRAIGHT_RUN_STAIR' }), 'a turning stair called straight').includes('QUARTER_TURN_STAIR or null'));
    assert.ok(refused(element({ ifc_class: 'IfcStair', at: [0, 0], shape: null, stair: STAIR, predefined_type: 'QUARTER_TURN_STAIR' }), 'a straight stair called quarter-turn').includes('STRAIGHT_RUN_STAIR or null'));
    assert.equal(cs.ops.length, 4, 'nothing refused was added');
    const before = i18n.language();
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, code);
        i18n.setLanguage(code, { persist: false });
        const [left, right, straight] = [1, 2, 3].map((i) => writeTools.describe(cs.ops[i]));
        for (const line of [left, right]) assert.ok(!/\{\w+\}|ai\.change\./.test(line), code + ': every placeholder and key filled: ' + line);
        assert.ok(left.includes(i18n.t('ai.change.stair.turn.left', { first: '7' })) && left.includes('15'), code + ': ' + left);
        assert.ok(right.includes(i18n.t('ai.change.stair.turn.right', { first: '10' })) && right.includes(i18n.t('ai.change.stair.landing', { landing: said('1.2') })), code + ': ' + right);
        assert.ok(left !== straight && !straight.includes(i18n.t('ai.change.stair.turn.left', { first: '7' })), code + ': ' + straight);
      }
    } finally { await i18n.loadLanguage(before); i18n.setLanguage(before, { persist: false }); }
  });
  test('ai elements: create_element makes a half-turn stair with stair.angle 180, keeps a quarter turn as before, refuses an angle on a straight stair, and describes it (catalogue 1.16.0)', async (assert) => {
    const tool = writeTools.TOOLS.find((x) => x.name === 'create_element');
    assert.ok('angle' in tool.parameters.properties.stair.properties, 'the tool has the angle');
    assert.ok(tool.description.includes('HALF_TURN_STAIR'), 'the tool tells the half turn');
    const cs = writeTools.create('elements-half-turn-stair');
    assert.ok(writeTools.call(cs, 'create_storeys_and_grid', STEPS[0][1]).ok);
    const stair = (patch, own) => element(Object.assign({ ifc_class: 'IfcStair', name: 'Trappa', at: [2, 2], shape: null, stair: Object.assign({}, STAIR, { landing: null, turn: 'left', first: null, angle: 180 }, patch) }, own));
    assert.ok(writeTools.call(cs, 'create_element', stair({})).ok && !cs.ops[1].predefined_type);
    assert.deepEqual(cs.ops[1].stair, { risers: 15, riser_height: 0.18, tread_length: 0.25, width: 1, thickness: 0.2, landing: null, turn: 'left', first: 7, angle: 180 }, 'turning back after half the risers');
    assert.ok(writeTools.call(cs, 'create_element', stair({ turn: 'right' }, { predefined_type: 'half_turn_stair' })).ok && cs.ops[2].predefined_type === 'HALF_TURN_STAIR', 'right, the value in any case');
    assert.ok(writeTools.call(cs, 'create_element', stair({ angle: 90 })).ok && !('angle' in cs.ops[3].stair), 'a quarter turn given as 90 is kept as before, without the angle');
    const refused = (args, label) => { const res = writeTools.call(cs, 'create_element', args); assert.ok(res.error, label + ': ' + JSON.stringify(res)); return String(res.error || ''); };
    assert.ok(refused(stair({ angle: 45 }), 'another angle').includes('90 (a quarter turn), 180 (a half turn) or null'));
    assert.ok(refused(stair({ turn: null }), 'an angle on a straight stair').includes('leave it null for a straight stair'));
    assert.ok(refused(stair({}, { predefined_type: 'QUARTER_TURN_STAIR' }), 'a half-turn stair called quarter-turn').includes('HALF_TURN_STAIR or null'));
    assert.ok(refused(stair({ angle: null }, { predefined_type: 'HALF_TURN_STAIR' }), 'a quarter-turn stair called half-turn').includes('QUARTER_TURN_STAIR or null'));
    assert.equal(cs.ops.length, 4, 'nothing refused was added');
    const before = i18n.language();
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, code);
        i18n.setLanguage(code, { persist: false });
        const [left, right, quarter] = [1, 2, 3].map((i) => writeTools.describe(cs.ops[i]));
        for (const line of [left, right]) assert.ok(!/\{\w+\}|ai\.change\./.test(line), code + ': every placeholder and key filled: ' + line);
        assert.ok(left.includes(i18n.t('ai.change.stair.back.left', { first: '7' })), code + ': ' + left);
        assert.ok(right.includes(i18n.t('ai.change.stair.back.right', { first: '7' })), code + ': ' + right);
        assert.ok(quarter.includes(i18n.t('ai.change.stair.turn.left', { first: '7' })), code + ': ' + quarter);
      }
    } finally { await i18n.loadLanguage(before); i18n.setLanguage(before, { persist: false }); }
  });
  test('ai elements: create_element makes a railing along an edge with its run checked, refuses it on other classes and beside a shape, and describes it (catalogue 1.12.0)', async (assert) => {
    const tool = writeTools.TOOLS.find((x) => x.name === 'create_element');
    assert.deepEqual(tool.parameters.properties.railing.required, ['path', 'height', 'rail', 'spacing', 'panel']);
    assert.ok(tool.description.includes('IfcRailing along an edge'), 'the tool tells the railing along an edge');
    const cs = writeTools.create('elements-railing');
    assert.ok(writeTools.call(cs, 'create_storeys_and_grid', STEPS[0][1]).ok);
    const railing = element({ ifc_class: 'IfcRailing', predefined_type: 'GUARDRAIL', name: 'Balkongräcke', at: null, shape: null, railing: RAILING });
    const out = writeTools.call(cs, 'create_element', railing);
    assert.ok(out.ok && out.ref === 'new-1', JSON.stringify(out));
    assert.deepEqual(cs.ops[1], { tool: 'create_element', storey: 'Plan 3', ifc_class: 'IfcRailing', predefined_type: 'GUARDRAIL', object_type: null, name: 'Balkongräcke', at: null, z: 0, rotation: 0, shape: null, stair: null,
      part_of: null, host: null, railing: { path: [[0, 0], [0, -1.5], [4, -1.5], [4, 0]], height: 1.1, rail: 0.05, spacing: 1.2, panel: 0.01 }, ref: 'new-1' }, 'the railing as the wheel reads it, its sizes by default');
    assert.ok(writeTools.call(cs, 'create_element', element({ ifc_class: 'IfcRailing', at: null, shape: null, railing: { path: [[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]], height: 0.9, rail: 0.04, spacing: 0.8, panel: null } })).ok
      && cs.ops[2].railing.panel === null && cs.ops[2].railing.path.length === 5, 'a closed railing around an opening, without a panel');
    const refused = (args, label) => { const res = writeTools.call(cs, 'create_element', args); assert.ok(res.error, label + ': ' + JSON.stringify(res)); return String(res.error || ''); };
    const withRun = (patch) => Object.assign({}, railing, { railing: Object.assign({}, RAILING, patch) });
    assert.ok(refused(element({ railing: RAILING, shape: null }), 'a column along an edge').includes('railing is for IfcRailing'));
    assert.ok(refused(Object.assign({}, railing, { shape: rect(0.05, 0.05, 4, 'x') }), 'a railing with a shape').includes('takes railing, not shape'));
    assert.ok(refused(Object.assign({}, railing, { host: 'new-2' }), 'a railing with a host').includes('host is for IfcCovering'));
    assert.ok(refused(withRun({ path: [[0, 0]] }), 'one point').includes('railing.path must be two'));
    assert.ok(refused(withRun({ path: [[0, 0], [0, 0.005], [1, 1]] }), 'a point twice').includes('are the same'));
    assert.ok(refused(withRun({ path: [[0, 0], [1, 0], [0, 0]] }), 'closed on two corners').includes('at least three corners'));
    assert.ok(refused(withRun({ height: 3.5 }), 'too high').includes('at most 3'));
    assert.ok(refused(withRun({ height: 0.08 }), 'lower than the rail twice').includes('less than half the height'));
    assert.ok(refused(withRun({ spacing: 0.01 }), 'posts closer than the rail').includes('at least the rail'));
    assert.ok(refused(withRun({ panel: 0.06 }), 'a panel thicker than the rail').includes('at most the rail'));
    assert.equal(cs.ops.length, 3, 'nothing refused was added');
    const before = i18n.language();
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, code);
        i18n.setLanguage(code, { persist: false });
        const line = writeTools.describe(cs.ops[1]);
        assert.ok(!/\{\w+\}|ai\.change\./.test(line), code + ': every placeholder and key filled: ' + line);
        assert.ok(line.includes(i18n.t('ai.change.railing', { n: '4', length: '7', height: said('1.1'), spacing: said('1.2') })) && line.includes(i18n.t('ai.change.railing.panel', { panel: '10' })), code + ': ' + line);
        assert.ok(!writeTools.describe(cs.ops[2]).includes(i18n.t('ai.change.railing.panel', { panel: '10' })), code + ': no panel');
      }
    } finally { await i18n.loadLanguage(before); i18n.setLanguage(before, { persist: false }); }
  });
  test('ai elements: create_element takes IFC\'s parameterized profiles for columns and beams, checks their sizes as the core does and describes them (catalogue 1.10.0)', async (assert) => {
    const tool = writeTools.TOOLS.find((x) => x.name === 'create_element');
    assert.ok(['wall', 'flange', 'fillet', 'section'].every((k) => k in tool.parameters.properties.shape.properties), 'the tool\'s shape has the section\'s fields');
    assert.ok(['HEA 200', 'rectangle_hollow', 'looks up no tables'].every((w) => tool.description.includes(w)), 'the tool tells the sections and that the sizes are given');
    const cs = writeTools.create('elements-sections');
    assert.ok(writeTools.call(cs, 'create_storeys_and_grid', STEPS[0][1]).ok);
    assert.ok(writeTools.call(cs, 'create_element', element({ name: 'HEA', at: [1, 1], shape: HEA200 })).ok);
    assert.deepEqual(cs.ops[1].shape, { profile: 'i', x: 0.2, y: 0.19, radius: null, outline: null, depth: 3, along: 'z', wall: 0.0065, flange: 0.01, fillet: 0.018, section: 'HEA 200' }, 'the I section as the wheel reads it');
    assert.ok(writeTools.call(cs, 'create_element', element({ ifc_class: 'IfcColumn', at: [7, 1], shape: KKR })).ok && cs.ops[2].shape.radius === 0.0571 && cs.ops[2].shape.flange === null, 'a round tube');
    assert.ok(writeTools.call(cs, 'create_element', element({ ifc_class: 'IfcMember', at: [2, 2], shape: section('l', { x: 0.08, y: 0.1, wall: 0.008 }) })).ok && cs.ops[3].shape.section === null, 'an angle without a designation');
    assert.ok(writeTools.call(cs, 'create_element', element({ at: [3, 3], shape: rect(0.3, 0.3, 3) })).ok && !('wall' in cs.ops[4].shape), 'a rectangle carries no section fields, as before');
    const refused = (shape, label) => { const res = writeTools.call(cs, 'create_element', element({ at: [0, 0], shape })); assert.ok(res.error, label + ': ' + JSON.stringify(res)); return String(res.error || ''); };
    assert.ok(refused(section('hexagon', { x: 1, y: 1, wall: 0.1 }), 'another profile').includes('rectangle_hollow, circle_hollow or type'));
    assert.ok(refused(Object.assign({}, HEA200, { wall: null }), 'no web').includes('shape.wall'));
    assert.ok(refused(Object.assign({}, HEA200, { flange: null }), 'no flanges').includes('shape.flange'));
    assert.ok(refused(Object.assign({}, HEA200, { y: 0.015 }), 'flanges deeper than the section').includes('too thick'));
    assert.ok(refused(Object.assign({}, HEA200, { wall: 0.3 }), 'a web wider than the flanges').includes('less than the width'));
    assert.ok(refused(Object.assign({}, HEA200, { fillet: 0.2 }), 'a fillet too large').includes('does not fit'));
    assert.ok(refused(section('l', { x: 0.08, y: 0.1, wall: 0.008, flange: 0.01 }), 'an angle with flanges').includes('one thickness'));
    assert.ok(refused(Object.assign({}, VKR, { wall: 0.05 }), 'a tube without a hollow').includes('no hollow'));
    assert.ok(refused(Object.assign({}, KKR, { fillet: 0.001 }), 'a round tube with a fillet').includes('no fillet'));
    assert.equal(cs.ops.length, 5, 'nothing refused was added');
    const before = i18n.language();
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, code);
        i18n.setLanguage(code, { persist: false });
        const lines = cs.ops.slice(1, 4).map((op) => writeTools.describe(op));
        for (const line of lines) assert.ok(!/\{\w+\}|ai\.change\./.test(line), code + ': every placeholder and key filled: ' + line);
        assert.ok(lines[0].includes('HEA 200, ') && [said('0.2'), said('0.19'), said('6.5 mm'), '10 mm'].every((w) => lines[0].includes(w)), code + ': ' + lines[0]);
        assert.ok(lines[1].includes('KKR 114.3x4, ') && lines[1].includes(said('57.1 mm')) && lines[1].includes('4 mm'), code + ': ' + lines[1]);
        assert.ok(lines[2].includes(i18n.t('ai.change.shape.l', { x: said('0.08'), y: said('0.1'), wall: '8' })), code + ': ' + lines[2]);
      }
    } finally { await i18n.loadLanguage(before); i18n.setLanguage(before, { persist: false }); }
  });
  test('ai elements: define_type gives a column or beam type its profile, and create_element takes it with shape profile type (catalogue 1.11.0)', async (assert) => {
    assert.ok('profile' in writeTools.TOOLS.find((x) => x.name === 'define_type').parameters.properties, 'define_type has profile');
    assert.ok(writeTools.TOOLS.find((x) => x.name === 'create_element').description.includes('{profile: type, depth, along}'), 'create_element tells the shape that takes the type\'s profile');
    const cs = writeTools.create('elements-type-profiles');
    assert.ok(writeTools.call(cs, 'create_storeys_and_grid', STEPS[0][1]).ok);
    const hea = writeTools.call(cs, 'define_type', { kind: 'column', name: 'HEA 200', layers: null, predefined_type: null, material: 'Stål', material_category: 'steel', profile: TYPE_HEA });
    assert.ok(hea.ok && hea.ref === 'new-1', JSON.stringify(hea));
    assert.deepEqual(cs.ops[1], { tool: 'define_type', kind: 'column', name: 'HEA 200', layers: null, predefined_type: null, material: 'Stål', material_category: 'steel', profile: TYPE_HEA, ref: 'new-1' }, 'the column type with its profile as the wheel reads it');
    assert.ok(writeTools.call(cs, 'define_type', { kind: 'beam', name: 'L40', layers: null, predefined_type: null, material: 'Limträ', material_category: 'wood', profile: { profile: 'Rectangle', x: 0.09, y: 0.225, section: 'L40 90x225' } }).ok);
    assert.deepEqual(cs.ops[2].profile, TYPE_GLULAM, 'a rectangle, every field given');
    assert.ok(writeTools.call(cs, 'create_element', element({ name: 'P1', type: 'new-1', at: [1, 1], shape: typeShape(3) })).ok);
    assert.deepEqual(cs.ops[3].shape, { profile: 'type', x: null, y: null, radius: null, outline: null, depth: 3, along: 'z' }, 'the column takes its type\'s profile');
    assert.ok(writeTools.call(cs, 'create_element', element({ ifc_class: 'IfcBeam', name: 'B1', type: 'new-2', at: [0, 4], z: 2.5, rotation: 90, shape: typeShape(6, 'x') })).ok && cs.ops[4].shape.along === 'x', 'a beam lying');
    const types = (args, label) => { const out = writeTools.call(cs, 'define_type', args); assert.ok(out.error, label + ': ' + JSON.stringify(out)); return String(out.error || ''); };
    assert.ok(types({ kind: 'wall', name: 'V', layers: [layer('Betong', 0.2, 'concrete', null)], predefined_type: null, profile: TYPE_HEA }, 'a wall type with a profile').includes('column, beam, member, footing, pipe, duct or cable type'));
    assert.ok(types({ kind: 'column', name: 'X', layers: null, predefined_type: null, profile: typeProfile('polygon', {}) }, 'a polygon').includes('rectangle, circle, i, l'));
    assert.ok(types({ kind: 'column', name: 'X', layers: null, predefined_type: null, profile: Object.assign({}, TYPE_HEA, { wall: null }) }, 'a section without its web').includes('profile.wall'));
    assert.ok(types({ kind: 'column', name: 'X', layers: null, predefined_type: null, profile: Object.assign({}, TYPE_HEA, { fillet: 0.2 }) }, 'a fillet too large').includes('profile.fillet'));
    assert.ok(types({ kind: 'beam', name: 'X', layers: null, predefined_type: null, profile: typeProfile('circle', {}) }, 'a circle without its radius').includes('profile.radius'));
    assert.ok(writeTools.call(cs, 'define_type', { kind: 'column', name: 'P0', layers: null, predefined_type: null, material: null, material_category: null }).ok && !('profile' in cs.ops[5]), 'a column type without a profile, as before');
    const elements = (args, label) => { const out = writeTools.call(cs, 'create_element', element(args)); assert.ok(out.error, label + ': ' + JSON.stringify(out)); return String(out.error || ''); };
    assert.ok(elements({ at: [2, 2], shape: typeShape(3) }, 'no type').includes('give type'));
    assert.ok(elements({ at: [2, 2], type: 'new-5', shape: typeShape(3) }, 'a type without a profile').includes('carries no profile'));
    assert.ok(elements({ at: [2, 2], type: 'new-1', shape: typeShape(null) }, 'no length').includes('shape.depth'));
    assert.equal(cs.ops.length, 6, 'nothing refused was added');
    assert.ok(writeTools.call(cs, 'create_element', element({ name: 'P2', type: 'new-1', at: [3, 1], shape: HEA200 })).ok, 'a shape of its own with a profiled type, as a library\'s types often have');
    assert.ok(writeTools.call(cs, 'create_element', element({ name: 'P3', type: 77, at: [5, 1], shape: typeShape(3) })).ok, 'a type of the model: the wheel checks its profile');
    const before = i18n.language();
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, code);
        i18n.setLanguage(code, { persist: false });
        const [type, glulam, column] = [1, 2, 3].map((i) => writeTools.describe(cs.ops[i]));
        for (const line of [type, glulam, column]) assert.ok(!/\{\w+\}|ai\.change\./.test(line), code + ': every placeholder and key filled: ' + line);
        assert.ok(type.includes('HEA 200, ') && [said('6.5 mm'), '10 mm'].every((w) => type.includes(w)) && type.endsWith(')'), code + ': ' + type);
        assert.ok(glulam.includes('L40 90x225, ') && glulam.includes(said('0.09')) && glulam.includes(said('0.225')), code + ': ' + glulam);
        assert.ok(column.includes(i18n.t('ai.change.shape.type')) && column.endsWith(i18n.t('ai.change.typed', { type: 'new-1' })), code + ': ' + column);
      }
    } finally { await i18n.loadLanguage(before); i18n.setLanguage(before, { persist: false }); }
  });
  test('ai elements: define_type makes covering, column, beam, footing, railing, door and window types, a door with its operation and a window with its partitioning and size', async (assert) => {
    assert.deepEqual(writeTools.TYPE_KINDS, ['wall', 'slab', 'roof', 'covering', 'column', 'beam', 'footing', 'railing', 'door', 'window', 'curtain_wall', 'member', 'pipe_segment', 'pipe_fitting', 'duct_segment', 'duct_fitting', 'cable_carrier_segment', 'cable_carrier_fitting', 'cable_segment', 'cable_fitting', 'junction_box']);
    const tool = writeTools.TOOLS.find((x) => x.name === 'define_type');
    assert.ok(writeTools.DOOR_OPERATIONS.concat(writeTools.WINDOW_PARTITIONS, ['IfcDoorStyle', 'IfcWindowStyle', 'lining_depth', 'create_element', 'create_opening']).every((w) => tool.description.includes(w)), 'the tool names the operations, partitionings and IFC2X3\'s styles');
    assert.ok(['material', 'material_category', 'operation', 'partitioning', 'width', 'height', 'lining_depth'].every((k) => k in tool.parameters.properties), 'the new fields');
    const cs = writeTools.create('element-types');
    const column = writeTools.call(cs, 'define_type', { kind: 'Column', name: 'P1', layers: null, predefined_type: 'column', material: 'Stål', material_category: 'Steel' });
    assert.ok(column.ok && column.ref === 'new-1', JSON.stringify(column));
    assert.deepEqual(cs.ops[0], { tool: 'define_type', kind: 'column', name: 'P1', layers: null, predefined_type: 'COLUMN', material: 'Stål', material_category: 'steel', ref: 'new-1' }, 'a column type with its material');
    assert.ok(writeTools.call(cs, 'define_type', door({ operation: 'single swing right', width: null, height: null, lining_depth: null })).ok);
    assert.deepEqual(cs.ops[1], { tool: 'define_type', kind: 'door', name: 'D1', layers: null, predefined_type: null, operation: 'SINGLE_SWING_RIGHT', width: 0.9, height: 2.1, lining_depth: 0.05, ref: 'new-2' }, 'a door type with the defaults');
    assert.ok(writeTools.call(cs, 'define_type', windowType({ partitioning: null, width: null, height: null })).ok);
    assert.deepEqual([cs.ops[2].partitioning, cs.ops[2].width, cs.ops[2].height, cs.ops[2].lining_depth], ['SINGLE_PANEL', 1.2, 1.2, 0.1], 'a window type with the defaults');
    for (const kind of ['beam', 'footing', 'railing']) assert.ok(writeTools.call(cs, 'define_type', { kind, name: kind, layers: null, predefined_type: null, material: null, material_category: null }).ok, kind);
    assert.ok(writeTools.call(cs, 'define_type', { kind: 'covering', name: 'Golv1', layers: [layer('Ek', 0.014, 'wood', null)], predefined_type: 'FLOORING' }).ok, 'a covering type is layered');
    assert.deepEqual(Object.keys(cs.ops[6]), ['tool', 'kind', 'name', 'layers', 'predefined_type', 'ref'], 'as a slab type is');
    const refused = (args, label) => { const out = writeTools.call(cs, 'define_type', args); assert.ok(out.error, label + ': ' + JSON.stringify(out)); return String(out.error || ''); };
    assert.ok(refused({ kind: 'stair', name: 'T', layers: null, predefined_type: null }, 'a stair type').includes(`${writeTools.TYPE_KINDS.slice(0, -1).join(', ')} or junction_box`));
    assert.ok(refused({ kind: 'column', name: 'X', layers: [layer('Stål', 0.3, null, null)], predefined_type: null }, 'a column with layers').includes('no layers'));
    assert.ok(refused({ kind: 'covering', name: 'X', layers: null, predefined_type: null }, 'a covering without layers').includes('layers'));
    assert.ok(refused({ kind: 'beam', name: 'X', layers: null, predefined_type: null, material: 'Trä', material_category: 'timber' }, 'a category outside the list').includes('material_category'));
    assert.ok(refused({ kind: 'beam', name: 'X', layers: null, predefined_type: 'USERDEFINED' }, 'USERDEFINED').includes('USERDEFINED'));
    assert.ok(refused(door({ name: 'X', operation: 'REVOLVING' }), 'a door IfcOpenShell cannot draw').includes('SINGLE_SWING_LEFT'));
    assert.ok(refused(windowType({ name: 'X', partitioning: 'QUADRUPLE' }), 'a partitioning outside the list').includes('SINGLE_PANEL'));
    assert.ok(refused(door({ name: 'X', lining_depth: 0.03 }), 'a lining thinner than 5 cm').includes('lining_depth'));
    assert.ok(refused(door({ name: 'X', width: 0.2 }), 'a door of 20 cm').includes('0.3 to 20 m'));
    assert.ok(refused(door({ name: 'd1' }), 'a door type of the same name').includes('new-2'));
    assert.ok(writeTools.call(cs, 'define_type', windowType({ name: 'D1' })).ok, 'a window type may have a door type\'s name');
    return 'ok';
  });

  test('ai elements: create_opening takes a door or window type, its size and its side, and the wheel and a server get the type', async (assert) => {
    const tool = writeTools.TOOLS.find((x) => x.name === 'create_opening');
    assert.ok('type' in tool.parameters.properties && 'side' in tool.parameters.properties, 'type and side');
    assert.ok(/flush, with its lining's depth, with the wall's left face/.test(tool.description) && /side right turns it around/.test(tool.description) && /hinges at the opening's side nearest the wall's start/.test(tool.description), 'the convention in the tool');
    const cs = writeTools.create('typed-openings');
    assert.ok(writeTools.call(cs, 'create_wall', WALL).ok && writeTools.call(cs, 'define_type', door()).ok && writeTools.call(cs, 'define_type', windowType()).ok);
    const left = writeTools.call(cs, 'create_opening', opening({ type: 'new-2' }));
    assert.ok(left.ok && left.ref === 'new-4', JSON.stringify(left));
    assert.deepEqual(cs.ops[3], { tool: 'create_opening', wall_id: 'new-1', offset: 2, width: 1, height: 2.1, sill: 0, fill: 'door', name: null, type: 'new-2', side: 'left', ref: 'new-4' }, 'the fill and the size from the type');
    assert.ok(writeTools.call(cs, 'create_opening', opening({ offset: 5, width: 1, height: 2.1, fill: 'door', type: 'new-2', side: 'Right' })).ok && cs.ops[4].side === 'right', 'side right');
    assert.ok(writeTools.call(cs, 'create_opening', opening({ offset: 8, sill: 0.9, type: 'new-3' })).ok && cs.ops[5].fill === 'window' && cs.ops[5].width === 1.2, 'a window type');
    const refused = (args, label) => { const out = writeTools.call(cs, 'create_opening', args); assert.ok(out.error, label + ': ' + JSON.stringify(out)); return String(out.error || ''); };
    assert.ok(refused(opening({ type: 'new-2', width: 0.8 }), 'a width other than the type\'s').includes('leave width and height null'));
    assert.ok(refused(opening({ type: 'new-2', fill: 'window' }), 'a door type as a window').includes('fill must be door'));
    assert.ok(refused(opening({ type: 'new-1' }), 'a wall as a type').includes('not a type'));
    assert.ok(refused(opening({ type: 77 }), 'a type of the model without fill').includes('give fill door or window'));
    assert.ok(refused(opening({ type: 'new-2', side: 'inside' }), 'another side').includes('side must be left or right'));
    const theirs = writeTools.call(cs, 'create_opening', opening({ offset: 10, fill: 'door', type: 77 }));
    assert.ok(theirs.ok && cs.ops[6].width === null && cs.ops[6].height === null && cs.ops[6].type === 77, 'a type of the model: the wheel takes its size: ' + JSON.stringify(cs.ops[6]));
    assert.ok(writeTools.call(cs, 'create_opening', opening({ offset: 1, width: null, fill: 'door', side: 'right' })).ok, 'an untyped door');
    assert.deepEqual(cs.ops[7], { tool: 'create_opening', wall_id: 'new-1', offset: 1, width: 0.9, height: 2.1, sill: 0, fill: 'door', name: null, side: 'right', ref: 'new-8' }, 'without a type no type, and the side it opens toward');
    const guids = writeTools.withGuids(writeTools.toWheel(cs), (id) => (id === 77 ? '2O2Fr$t4X7Zf8NOew3FLOH' : null));
    assert.ok(guids[6].type === '2O2Fr$t4X7Zf8NOew3FLOH' && guids[3].type === 'new-2', 'a type of the model goes to a server by its GlobalId, a ref stays a ref');
    return 'ok';
  });

  test('ai elements: the step list describes the elements, the stair, the new types and the typed openings in every language', async (assert) => {
    const cs = writeTools.create('elements-languages');
    for (const [name, args] of STEPS) assert.ok(writeTools.call(cs, name, args).ok, name);
    assert.ok(writeTools.call(cs, 'define_type', door()).ok && writeTools.call(cs, 'define_type', windowType()).ok, 'door and window types');
    assert.ok(writeTools.call(cs, 'create_opening', opening({ type: 'new-12', side: 'right' })).ok);
    const codes = i18n.LANGUAGES.map((x) => x.code);
    assert.ok(codes.length === 3 && codes.includes('de'), codes.join(','));
    const before = i18n.language();
    const seen = new Map();
    try {
      for (const code of codes) {
        assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
        assert.ok(i18n.setLanguage(code, { persist: false }), 'switched to ' + code);
        const lines = cs.ops.map((op) => writeTools.describe(op));
        for (const line of lines) assert.ok(line && !/\{\w+\}/.test(line) && !/ai\.change\./.test(line), code + ': every placeholder and key filled: ' + line);
        const [column, beam, footing, covering, stair, rail, typedDoor, typedOpening] = [lines[3], lines[4], lines[5], lines[7], lines[9], lines[10], lines[12], lines[14]];
        assert.ok(column.startsWith('new-3 IfcColumn Pelare A') && column.includes(said('(3, 4)')) && column.endsWith(i18n.t('ai.change.typed', { type: 'new-2' })), code + ': ' + column);
        assert.ok(beam.includes('IfcBeam LINTEL Balk') && beam.includes('6') && beam.includes('90°'), code + ': ' + beam);
        assert.ok(footing.includes('IfcFooting STRIP_FOOTING') && footing.includes('4') && !footing.includes('(null'), code + ': ' + footing);
        assert.ok(covering.includes(said('0.017')), code + ': the typed covering\'s depth: ' + covering);
        assert.ok(stair.includes('IfcStair') && stair.includes('15') && stair.includes(said('0.18')) && stair.includes(said('0.25')) && stair.includes(said('1.2')), code + ': ' + stair);
        assert.ok(rail.includes(i18n.t('ai.change.storey.whole')) && rail.endsWith(i18n.t('ai.change.part_of', { whole: 'new-9' })), code + ': the railing in its whole: ' + rail);
        assert.ok(lines[8].endsWith(i18n.t('ai.change.host', { host: 'new-1' })), code + ': the cladding\'s host: ' + lines[8]);
        assert.ok(typedDoor.startsWith('new-12 ' + i18n.t('ai.change.type.door') + ' D1') && typedDoor.includes('SINGLE_SWING_LEFT') && typedDoor.includes(said('1×2.1')), code + ': ' + typedDoor);
        assert.ok(lines[2].includes(i18n.t('ai.change.type.column')) && lines[2].endsWith(i18n.t('ai.change.define_type.material', { material: 'Stål' })), code + ': the column type and its material: ' + lines[2]);
        assert.ok(typedOpening.includes(i18n.t('ai.change.typed', { type: 'new-12' })) && typedOpening.endsWith(i18n.t('ai.change.side.right')), code + ': the typed door turned around: ' + typedOpening);
        for (const [i, line] of [stair, typedOpening].entries()) { const key = String(i); seen.set(key, (seen.get(key) || new Set()).add(line)); }
      }
      for (const [key, lines] of seen) assert.ok(lines.size >= 2, 'Swedish and English differ (the other five may show English, F49 a): (' + key + ') ' + Array.from(lines).join(' | '));
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('ai elements: the build text makes the elements with create_element and types the doors and windows, and the class search points to create_element', async (assert) => {
    for (const [label, text] of [['build', agent.SYSTEM_BUILD], ['change', agent.SYSTEM_CHANGE]]) {
      assert.ok(text.includes('Make columns, beams, members, footings, piles, stairs, railings, coverings and the other building elements without a tool of their own with create_element') && text.includes('never IfcBuildingElementProxy'), label + ': create_element, never a proxy');
    }
    assert.ok(agent.SYSTEM_BUILD.includes('give every door and window its type in create_opening'), 'typed doors and windows');
    assert.ok(/a stair's railing is part_of the stair, and a covering names what it covers as host/.test(agent.SYSTEM_BUILD), 'parts and hosts');
    const search = modelTools.TOOLS.find((x) => x.name === 'search_ifc_class').description;
    assert.ok(/IfcBuildingElementProxy is the last resort/.test(search) && /create_element/.test(search), 'the class search points to create_element');
    return 'ok';
  });

  test('ai elements: Python makes the column, beam, footing, coverings, stair with its flight, landing and railing, and the furniture in an IFC4 model in millimetres', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Elementprov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const cs = writeTools.create(meta.id);
    for (const [name, args] of STEPS) { const out = writeTools.call(cs, name, args); if (!out.ok) throw new Error(name + ': ' + JSON.stringify(out)); }
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    assert.deepEqual(ownNotes(res.report.notes), [], 'nothing left out in IFC4');
    const refs = (res.report.created || []).filter((e) => e.ref).map((e) => [e.ref, e.ifc_class, e.name]);
    assert.deepEqual(refs.slice(1), [['new-2', 'IfcColumnType', 'P1'], ['new-3', 'IfcColumn', 'Pelare A'], ['new-4', 'IfcBeam', 'Balk'], ['new-5', 'IfcFooting', 'Sula'], ['new-6', 'IfcCoveringType', 'Golv1'],
      ['new-7', 'IfcCovering', 'Golv'], ['new-8', 'IfcCovering', 'Panel'], ['new-9', 'IfcStair', 'Trappa'], ['new-10', 'IfcRailing', 'Ledstång'], ['new-11', 'IfcFurniture', 'Bord']], 'the refs the panel gave');
    const { elements: f } = await factsOf(res.bytes, ELEMENTS);
    const col = f['Pelare A'];
    assert.ok(col && col.class === 'IfcColumn' && col.pt === null && col.type === 'P1' && col.type_class === 'IfcColumnType' && col.type_pt === 'COLUMN' && col.material === 'Stål' && col.storey === 'Plan 3', 'the column typed, its material and PredefinedType on the type: ' + JSON.stringify(col));
    assert.deepEqual(col.rep, ['SweptSolid']);
    assert.ok(nearAll(col.box, [2.85, 3.85, 6, 3.15, 4.15, 9]), 'the column 0.3 × 0.3 m at (3, 4), 3 m up from Plan 3 at 6 m: ' + JSON.stringify(col.box));
    assert.ok(f.Balk.pt === 'LINTEL' && nearAll(f.Balk.box, [-0.1, 4, 8.3, 0.1, 10, 8.7]), 'the beam lies along +y from (0, 4), its axis 2.5 m up: ' + JSON.stringify(f.Balk));
    // The base quantities in the file's units: lengths in millimetres, areas in square and volumes in cubic metres.
    sameQto(assert, col.qto.Qto_ColumnBaseQuantities, profileQto(3, 0.09, 1.2, 1000), 'the column\'s Qto_ColumnBaseQuantities, 3000 mm');
    sameQto(assert, f.Balk.qto.Qto_BeamBaseQuantities, profileQto(6, 0.08, 1.2, 1000), 'the beam\'s Qto_BeamBaseQuantities, 6000 mm');
    assert.ok(Object.keys(col.qto).join() === 'Qto_ColumnBaseQuantities' && Object.keys(f.Balk.qto).join() === 'Qto_BeamBaseQuantities', 'one set each: ' + JSON.stringify([col.qto, f.Balk.qto]));
    assert.ok(f.Sula.pt === 'STRIP_FOOTING' && nearAll(f.Sula.box, [-0.3, -0.3, 5.4, 12.3, 0.3, 5.8]), 'the strip footing under the wall: ' + JSON.stringify(f.Sula));
    assert.ok(Object.keys(f.Sula.qto).join() === 'Qto_FootingBaseQuantities', 'one set: ' + JSON.stringify(f.Sula.qto));
    sameQto(assert, f.Sula.qto.Qto_FootingBaseQuantities, footingQto(12.6, 0.6, 0.4, 1000), 'the footing\'s Qto_FootingBaseQuantities, its outline a rectangle 12600 × 600 mm, 400 mm high');
    assert.ok(f.Golv.type === 'Golv1' && f.Golv.type_pt === 'FLOORING' && f.Golv.pt === null && near(f.Golv.box[5] - f.Golv.box[2], 0.017), 'the floor covering 17 mm, its layers\'s sum: ' + JSON.stringify(f.Golv));
    assert.ok(f.Panel.pt === 'CLADDING' && f.Panel.covers.join() === 'Syd', 'the cladding covers the wall: ' + JSON.stringify(f.Panel));
    const stair = f.Trappa;
    assert.ok(stair && stair.class === 'IfcStair' && stair.pt === 'STRAIGHT_RUN_STAIR' && stair.storey === 'Plan 3' && stair.rep.length === 0, 'the stair in the storey, its body in its parts: ' + JSON.stringify(stair));
    const flight = f['Trappa 1'];
    assert.ok(flight && flight.class === 'IfcStairFlight' && flight.pt === 'STRAIGHT' && flight.part_of === 'Trappa' && flight.storey === null, 'the flight aggregated in the stair, not contained: ' + JSON.stringify(flight));
    assert.deepEqual(flight.pset, { NumberOfRiser: 15, NumberOfTreads: 14, RiserHeight: 180, TreadLength: 250, WaistThickness: 200 }, 'Pset_StairFlightCommon in millimetres (the waist since core 1.38.0)');
    assert.deepEqual(flight.counts, [15, 14, 0.18, 0.25], 'and the flight\'s attributes');
    assert.ok(Object.keys(flight.qto).join() === 'Qto_StairFlightBaseQuantities', 'one set: ' + JSON.stringify(flight.qto));
    sameQto(assert, flight.qto.Qto_StairFlightBaseQuantities, flightQto(flightVolume(STAIR, 0.2)), 'the flight\'s Qto_StairFlightBaseQuantities, its steps\' outline across the width');
    assert.ok(nearAll(flight.box, [7.5, 2, 6, 8.5, 5.5, 8.52]), 'the flight 1 m wide, rising along +y from (8, 2) over 14 treads to the 14th riser\'s top: ' + JSON.stringify(flight.box));
    const landing = f['Trappa 2'];
    assert.ok(landing && landing.class === 'IfcSlab' && landing.pt === 'LANDING' && landing.part_of === 'Trappa' && nearAll(landing.box, [7.5, 5.5, 8.5, 8.5, 6.7, 8.7]), 'the landing at the top, its edge the last riser: ' + JSON.stringify(landing));
    const rail = f['Ledstång'];
    assert.ok(rail && rail.class === 'IfcRailing' && rail.pt === 'HANDRAIL' && rail.part_of === 'Trappa' && rail.storey === null, 'the handrail a part of the stair: ' + JSON.stringify(rail));
    assert.ok(nearAll(rail.frame.origin, [8.55, 2, 6.9]) && nearAll(rail.frame.x, [0, 1, 0]), 'placed through the stair at the storey\'s (8.55, 2), 0.9 m up, along +y: ' + JSON.stringify(rail.frame));
    assert.ok(f.Bord && f.Bord.class === 'IfcFurniture' && f.Bord.pt === 'TABLE', 'the table: ' + JSON.stringify(f.Bord));
    return 'ok';
  }, 900000);

  test('ai elements: Python makes a quarter-turn stair in an IFC4 model in millimetres: two flights with their own risers, the turning landing between them, and the top landing after the second (core 1.17.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Kvartsvarvsprov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const cs = writeTools.create(meta.id);
    const left = Object.assign({}, STAIR, { landing: null, turn: 'left', first: 7 });
    const right = Object.assign({}, STAIR, { landing: 1.2, turn: 'right', first: 7 });
    for (const [name, args] of [STEPS[0], ['create_element', element({ ifc_class: 'IfcStair', name: 'Vänster', at: [2, 2], shape: null, stair: left })],
      ['create_element', element({ ifc_class: 'IfcStair', name: 'Höger', at: [2, 9], shape: null, stair: right })]]) {
      const out = writeTools.call(cs, name, args); if (!out.ok) throw new Error(name + ': ' + JSON.stringify(out));
    }
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    assert.deepEqual(ownNotes(res.report.notes), [], 'nothing left out in IFC4');
    const { elements: f } = await factsOf(res.bytes, ELEMENTS);
    assert.ok(f['Vänster'].pt === 'QUARTER_TURN_STAIR' && f['Vänster'].storey === 'Plan 3', 'a quarter-turn stair: ' + JSON.stringify(f['Vänster']));
    const [one, landing, two] = [f['Vänster 1'], f['Vänster 2'], f['Vänster 3']];
    assert.ok(one.class === 'IfcStairFlight' && two.class === 'IfcStairFlight' && landing.class === 'IfcSlab' && landing.pt === 'LANDING' && [one, landing, two].every((x) => x.part_of === 'Vänster'), 'two flights and a landing in the stair');
    assert.ok(one.pset.NumberOfRiser === 7 && two.pset.NumberOfRiser === 8 && one.pset.NumberOfTreads === 6 && two.pset.NumberOfTreads === 7, 'seven risers, then eight: ' + JSON.stringify([one.pset, two.pset]));
    // Plan 3 is at 6 m: the first flight from (2, 2) along +x, 1.5 m on the plan over 6 treads to the 6th riser's top (its 7th
    // riser is the landing's edge, as a straight flight's last is); the landing 1 × 1 m beyond it, its top 7 × 0.18 m up; the
    // second flight from the landing's left side along +y, 1.75 m on the plan over 7 treads to 14 × 0.18 m, the 15th riser the
    // edge of the floor above or of the top landing.
    assert.ok(nearAll(one.box, [2, 1.5, 6, 3.5, 2.5, 7.08]), 'the first flight: ' + JSON.stringify(one.box));
    assert.ok(nearAll(landing.box, [3.5, 1.5, 7.06, 4.5, 2.5, 7.26]), 'the turning landing, its top at the first flight\'s: ' + JSON.stringify(landing.box));
    assert.ok(nearAll(two.box, [3.5, 2.5, 7.26, 4.5, 4.25, 8.52]), 'the second flight turned left: ' + JSON.stringify(two.box));
    const [rTwo, top] = [f['Höger 3'], f['Höger 4']];
    assert.ok(nearAll(rTwo.box, [3.5, 6.75, 7.26, 4.5, 8.5, 8.52]), 'the second flight turned right: ' + JSON.stringify(rTwo.box));
    assert.ok(top.pt === 'LANDING' && nearAll(top.box, [3.5, 5.55, 8.5, 4.5, 6.75, 8.7]), 'the top landing after the second flight: ' + JSON.stringify(top.box));
    sameQto(assert, one.qto.Qto_StairFlightBaseQuantities, flightQto(flightVolume(Object.assign({}, STAIR, { risers: 7 }), 0.2)), 'the first flight\'s volume');
    sameQto(assert, two.qto.Qto_StairFlightBaseQuantities, flightQto(flightVolume(Object.assign({}, STAIR, { risers: 8 }), 0.2)), 'the second flight\'s volume');
  });
  test('ai elements: Python makes a half-turn stair in an IFC4 model in millimetres: the landing across both flights and the second flight back beside the first, on its left or right (core 1.20.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Halvvarvsprov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const cs = writeTools.create(meta.id);
    const left = Object.assign({}, STAIR, { landing: 1.2, turn: 'left', first: 7, angle: 180 });
    const right = Object.assign({}, STAIR, { landing: null, turn: 'right', first: 7, angle: 180 });
    for (const [name, args] of [STEPS[0], ['create_element', element({ ifc_class: 'IfcStair', name: 'Vänster', at: [2, 2], shape: null, stair: left })],
      ['create_element', element({ ifc_class: 'IfcStair', name: 'Höger', at: [2, 9], shape: null, stair: right })]]) {
      const out = writeTools.call(cs, name, args); if (!out.ok) throw new Error(name + ': ' + JSON.stringify(out));
    }
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    assert.deepEqual(ownNotes(res.report.notes), [], 'nothing left out in IFC4');
    const { elements: f } = await factsOf(res.bytes, ELEMENTS);
    assert.ok(f['Vänster'].pt === 'HALF_TURN_STAIR' && f['Höger'].pt === 'HALF_TURN_STAIR', 'two half-turn stairs: ' + JSON.stringify([f['Vänster'], f['Höger']]));
    const [one, landing, two, top] = [f['Vänster 1'], f['Vänster 2'], f['Vänster 3'], f['Vänster 4']];
    assert.ok(one.class === 'IfcStairFlight' && two.class === 'IfcStairFlight' && landing.pt === 'LANDING' && top.pt === 'LANDING' && [one, landing, two, top].every((x) => x.part_of === 'Vänster'), 'two flights and two landings in the stair');
    assert.ok(one.pset.NumberOfRiser === 7 && two.pset.NumberOfRiser === 8, 'seven risers, then eight: ' + JSON.stringify([one.pset, two.pset]));
    // Plan 3 is at 6 m: the first flight from (2, 2) along +x to x 3.5, as in a quarter turn; the landing 1 m long and 2 m wide,
    // over both flights; the second flight from its near edge back along -x, 1.75 m on the plan, a flight's width to the side;
    // the top landing 1.2 m on beyond it.
    assert.ok(nearAll(one.box, [2, 1.5, 6, 3.5, 2.5, 7.08]), 'the first flight: ' + JSON.stringify(one.box));
    assert.ok(nearAll(landing.box, [3.5, 1.5, 7.06, 4.5, 3.5, 7.26]), 'the turning landing over both flights: ' + JSON.stringify(landing.box));
    assert.ok(nearAll(two.box, [1.75, 2.5, 7.26, 3.5, 3.5, 8.52]), 'the second flight back on the left: ' + JSON.stringify(two.box));
    assert.ok(nearAll(top.box, [0.55, 2.5, 8.5, 1.75, 3.5, 8.7]), 'the top landing after the second flight: ' + JSON.stringify(top.box));
    assert.ok(nearAll(f['Höger 2'].box, [3.5, 7.5, 7.06, 4.5, 9.5, 7.26]), 'the right one\'s landing: ' + JSON.stringify(f['Höger 2'].box));
    assert.ok(nearAll(f['Höger 3'].box, [1.75, 7.5, 7.26, 3.5, 8.5, 8.52]), 'the second flight back on the right: ' + JSON.stringify(f['Höger 3'].box));
    sameQto(assert, two.qto.Qto_StairFlightBaseQuantities, flightQto(flightVolume(Object.assign({}, STAIR, { risers: 8 }), 0.2)), 'the second flight\'s volume');
  });
  test('ai elements: Python makes a gambrel and a mansard roof in an IFC4 model in millimetres: steep lower faces up to the break and gentler upper faces to the ridge (core 1.18.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Takformsprov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const cs = writeTools.create(meta.id);
    const box = [[0, 0], [12, 0], [12, 8], [0, 8]];
    const roofArgs = (shape, name) => ({ storey: 'Plan 3', shape, outline: box, pitch: null, overhang: null, thickness: null, ridge: null, base: 2.7, name, lower_pitch: null, break: null });
    for (const [name, args] of [STEPS[0], ['create_roof', roofArgs('gambrel', 'Brutet')], ['create_roof', roofArgs('mansard', 'Mansard')]]) {
      const out = writeTools.call(cs, name, args); if (!out.ok) throw new Error(name + ': ' + JSON.stringify(out));
    }
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    const { elements: f } = await factsOf(res.bytes, ELEMENTS);
    assert.ok(f.Brutet.pt === 'GAMBREL_ROOF' && f.Mansard.pt === 'MANSARD_ROOF', 'IFC\'s own shapes: ' + [f.Brutet.pt, f.Mansard.pt]);
    const slabs = (prefix) => Object.keys(f).filter((k) => k.startsWith(prefix + ' ')).map((k) => f[k]);
    assert.equal(slabs('Brutet').length, 4, 'a gambrel: two faces on each long side');
    assert.equal(slabs('Mansard').length, 8, 'a mansard: four lower faces and a hip roof of four above');
    // The eaves at 6 + 2.7 m; the break a third of the half span (4 m) in, rounded to mm, reached at 60°; the ridge 4 m in, reached from there at 25°.
    const tan = (deg) => Math.tan(deg * Math.PI / 180);
    const k = 1.333; const atBreak = 8.7 + k * tan(60); const ridge = atBreak + (4 - k) * tan(25) + 0.25 / Math.cos(25 * Math.PI / 180);
    for (const prefix of ['Brutet', 'Mansard']) {
      const boxes = slabs(prefix).map((x) => x.box);
      assert.ok(near(Math.max(...boxes.map((b) => b[5])), ridge, 1e-3), prefix + ': the ridge\'s top at ' + ridge + ': ' + JSON.stringify(boxes));
      assert.ok(near(Math.min(...boxes.map((b) => b[2])), 8.7 - 0.4 * tan(60), 1e-3), prefix + ': the eaves\' underside 0.4 m out at 60°');
      assert.ok(slabs(prefix).every((x) => x.pt === 'ROOF' && x.part_of === prefix), prefix + ': roof slabs of the roof');
    }
    const south = f['Brutet 1'].box;
    assert.ok(nearAll(south, [-0.4, -0.4, 8.7 - 0.4 * tan(60), 12.4, k, atBreak + 0.5], 1e-3), 'the gambrel\'s lower south face up to the break: ' + JSON.stringify(south));
  });
  test('ai elements: the attic under a gable roof made by the app\'s steps is measured from its slab to the roof, the ceiling or the collar beams (P-1995)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Vindsprov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const { meter, pc } = await D.ensure(['bearbeta', 'kontrollera'], () => ({ meter: D.require('data/plan-meter'), pc: D.require('data/plan-check') }));
    const box = [[0, 0], [12, 0], [12, 8], [0, 8]];
    const attic = async (more) => {
      const cs = writeTools.create(meta.id);
      for (const [name, args] of [STEPS[0], ['create_slab', { storey: 'Plan 3', outline: box, thickness: 0.25, name: 'Vindsgolv' }],
        ['create_roof', { storey: 'Plan 3', shape: 'gable', outline: box, pitch: 45, overhang: 0, thickness: null, ridge: null, base: 0.5, name: 'Tak', lower_pitch: null, break: null }], ...more]) {
        const out = writeTools.call(cs, name, args); if (!out.ok) throw new Error(name + ': ' + JSON.stringify(out));
      }
      const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
      assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings));
      const { parts, levels } = await meter.partsOf(meta.id, res.bytes, { unplaced: true });
      const b = await pc.buildingOf(parts, { toTM: (x, y) => [574000 + x, 6640000 + y], z0: 10 }, { levels });
      return b.storeys.find((s) => s.name === 'Plan 3');
    };
    const ceiling = (z) => ['create_element', element({ ifc_class: 'IfcCovering', predefined_type: 'CEILING', name: 'Innertak', at: null, z, shape: polygon(box, 0.03) })];
    // 1.9 m over the slab at 6 m is reached 1.4 m in from the walls, and 0.6 m past it counts.
    const free = await attic([]); assert.ok(near(free.floor, 6) && near(free.measured, 12 * (8 - 1.6), 2), 'the roof: ' + JSON.stringify([free.floor, free.gross, free.measured]));
    assert.ok(near((await attic([ceiling(2.4)])).measured, free.measured, 0.01), 'a ceiling at 2.4 m takes nothing');
    assert.equal((await attic([ceiling(1.8)])).measured, 0, 'under a ceiling at 1.8 m');
    const beams = Array.from({ length: 11 }, (_v, i) => ['create_element', element({ ifc_class: 'IfcBeam', name: 'Hanbjälke ' + (i + 1), at: [0.4 + i * 1.12, 1], z: 1.7, rotation: 90, shape: rect(0.1, 0.2, 6, 'x') })]);
    assert.equal((await attic(beams)).measured, 0, 'under collar beams at 1.6 m');
    return 'ok';
  }, 240000);
  test('ai elements: Python makes a railing along a balcony\'s edge in an IFC4 model in millimetres: its rail, posts and panel in one body, its path as its axis, its height and its length (core 1.16.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Räckesprov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const cs = writeTools.create(meta.id);
    for (const [name, args] of [STEPS[0], ['create_element', element({ ifc_class: 'IfcRailing', predefined_type: 'GUARDRAIL', name: 'Räcke', at: null, shape: null, railing: RAILING })]]) {
      const out = writeTools.call(cs, name, args); if (!out.ok) throw new Error(name + ': ' + JSON.stringify(out));
    }
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    assert.deepEqual(ownNotes(res.report.notes), [], 'nothing left out in IFC4');
    const { elements: f } = await factsOf(res.bytes, ELEMENTS);
    const r = f['Räcke'];
    assert.ok(r && r.class === 'IfcRailing' && r.pt === 'GUARDRAIL' && r.storey === 'Plan 3', 'the railing in the storey: ' + JSON.stringify(r));
    // The rail 0.05 m square reaches half its width past the path's ends and sides; its top 1.1 m above Plan 3 at 6 m.
    assert.ok(nearAll(r.box, [-0.025, -1.525, 6, 4.025, 0.025, 7.1]), 'the railing out from y = 0 around the balcony: ' + JSON.stringify(r.box));
    const { railing: g } = await factsOf(res.bytes, [
      'e = [x for x in m.by_type("IfcRailing") if x.Name == "Räcke"][0]',
      'reps = {r.RepresentationIdentifier: r for r in e.Representation.Representations}',
      'pts = [[round(c * scale, 6) + 0.0 for c in p.Coordinates] for p in reps["Axis"].Items[0].Points]',
      'print(json.dumps({"railing": {"body": [reps["Body"].RepresentationType, len(reps["Body"].Items), sorted(set(i.is_a() for i in reps["Body"].Items))],',
      '    "axis": [reps["Axis"].RepresentationType, reps["Axis"].Items[0].is_a(), pts], "height": round(el.get_pset(e, "Pset_RailingCommon", "Height") * scale, 6)}}))']);
    // Three rails and three panels, and nine posts: two, four and two along the segments of 1.5, 4 and 1.5 m (at most 1.2 m apart) and one at the end.
    assert.deepEqual(g.body, ['SweptSolid', 15, ['IfcExtrudedAreaSolid']], 'one body of extrusions');
    assert.deepEqual(g.axis, ['Curve3D', 'IfcPolyline', [[0, 0, 0], [0, -1.5, 0], [4, -1.5, 0], [4, 0, 0]]], 'the path as its axis, at its foot');
    assert.equal(g.height, 1.1, 'Pset_RailingCommon.Height');
    sameQto(assert, r.qto.Qto_RailingBaseQuantities, { Length: 7000, method: 'BaseQuantities' }, 'the railing\'s length along its path');
  });
  test('ai elements: Python makes a straight ramp in an IFC4 model in millimetres: the ramp in the storey, its sloped flight with its slope, clear width and volume, and its landing (core 1.13.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Rampprov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const cs = writeTools.create(meta.id);
    for (const [name, args] of [STEPS[0], ['create_element', element({ ifc_class: 'IfcRamp', name: 'Ramp', at: [2, 2], rotation: 90, shape: null, ramp: RAMP })]]) {
      const out = writeTools.call(cs, name, args); if (!out.ok) throw new Error(name + ': ' + JSON.stringify(out));
    }
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    assert.deepEqual(ownNotes(res.report.notes), [], 'nothing left out in IFC4');
    const { elements: f } = await factsOf(res.bytes, ELEMENTS);
    const ramp = f.Ramp; const flight = f['Ramp 1']; const landing = f['Ramp 2'];
    assert.ok(ramp && ramp.class === 'IfcRamp' && ramp.pt === 'STRAIGHT_RUN_RAMP' && ramp.storey === 'Plan 3' && ramp.rep.length === 0, 'the ramp in the storey, its body in its parts: ' + JSON.stringify(ramp));
    assert.ok(flight && flight.class === 'IfcRampFlight' && flight.pt === 'STRAIGHT' && flight.part_of === 'Ramp' && flight.storey === null, 'the flight aggregated in the ramp: ' + JSON.stringify(flight));
    // Rising along +y from its foot at (2, 2) on Plan 3 at 6 m: 6 m on the plan, 0.5 m up, 1.5 m wide.
    assert.ok(nearAll(flight.box, [1.25, 2, 6, 2.75, 8, 6.5]), 'the flight from (2, 2) along +y: ' + JSON.stringify(flight.box));
    assert.ok(landing && landing.class === 'IfcSlab' && landing.pt === 'LANDING' && landing.part_of === 'Ramp' && nearAll(landing.box, [1.25, 8, 6.3, 2.75, 9.5, 6.5]), 'the landing at the top, its top at the rise: ' + JSON.stringify(landing));
    assert.ok(near(flight.pset.Slope * flight.angle, Math.atan2(0.5, 6), 1e-6) && near(flight.pset.ClearWidth, 1500, 1e-6), 'the slope in the file\'s angle unit and the clear width in millimetres: ' + JSON.stringify(flight.pset));
    sameQto(assert, flight.qto.Qto_RampFlightBaseQuantities, flightQto(rampVolume(RAMP, 0.2)), 'the flight\'s volume');
  });
  test('ai elements: Python extrudes columns, beams and members from IFC\'s parameterized profiles in an IFC4 model in millimetres, named by their designation, with base quantities from the profiles\' own areas (core 1.14.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Profilprov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const cs = writeTools.create(meta.id);
    const steps = [STEPS[0], ['create_element', element({ name: 'HEA', at: [1, 1], shape: HEA200 })],
      ['create_element', element({ ifc_class: 'IfcBeam', name: 'IPE', at: [0, 4], z: 2.5, rotation: 90, shape: IPE300 })],
      ['create_element', element({ ifc_class: 'IfcMember', name: 'VKR', at: [5, 5], shape: VKR })],
      ['create_element', element({ name: 'KKR', at: [7, 1], shape: KKR })]];
    for (const [name, args] of steps) { const out = writeTools.call(cs, name, args); if (!out.ok) throw new Error(name + ': ' + JSON.stringify(out)); }
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    assert.deepEqual(ownNotes(res.report.notes), [], 'nothing left out in IFC4');
    const { elements: f } = await factsOf(res.bytes, ELEMENTS);
    const { profiles: p } = await factsOf(res.bytes, [
      'keys = ("OverallWidth", "OverallDepth", "WebThickness", "FlangeThickness", "FilletRadius", "XDim", "YDim", "WallThickness", "InnerFilletRadius", "Radius")',
      'profiles = {}',
      'for e in m.by_type("IfcElement"):',
      '    if e.Representation and not e.is_a("IfcWall"):',
      '        sa = items(e)[0].SweptArea',
      '        profiles[e.Name] = dict({k: round(getattr(sa, k) * scale, 6) for k in keys if getattr(sa, k, None) is not None}, cls=sa.is_a(), name=sa.ProfileName)',
      'print(json.dumps({"profiles": profiles}))']);
    assert.deepEqual(p.HEA, { OverallWidth: 0.2, OverallDepth: 0.19, WebThickness: 0.0065, FlangeThickness: 0.01, FilletRadius: 0.018, cls: 'IfcIShapeProfileDef', name: 'HEA 200' }, 'the HEA 200 as IFC\'s I shape');
    assert.ok(p.IPE.cls === 'IfcIShapeProfileDef' && p.IPE.name === 'IPE 300' && p.IPE.OverallDepth === 0.3, 'the IPE 300: ' + JSON.stringify(p.IPE));
    assert.deepEqual(p.VKR, { XDim: 0.1, YDim: 0.1, WallThickness: 0.005, cls: 'IfcRectangleHollowProfileDef', name: 'VKR 100x100x5' }, 'the rectangular tube');
    assert.deepEqual(p.KKR, { WallThickness: 0.004, Radius: 0.0571, cls: 'IfcCircleHollowProfileDef', name: 'KKR 114.3x4' }, 'the round tube');
    assert.ok(nearAll(f.HEA.box, [0.9, 0.905, 6, 1.1, 1.095, 9]), 'the HEA 200 standing at (1, 1), its flanges along x: ' + JSON.stringify(f.HEA.box));
    assert.ok(nearAll(f.IPE.box, [-0.075, 4, 8.35, 0.075, 10, 8.65]), 'the IPE 300 lying along +y, its web upright: ' + JSON.stringify(f.IPE.box));
    const [area, perimeter] = iFace(HEA200);
    assert.ok(near(area, 0.005383, 1e-6) && near(perimeter, 1.136, 1e-3), 'the HEA 200 as the tables give it, 53.8 cm² and 1.136 m²/m: ' + [area, perimeter]);
    sameQto(assert, f.HEA.qto.Qto_ColumnBaseQuantities, profileQto(3, area, perimeter, 1000), 'the HEA 200\'s base quantities');
    sameQto(assert, f.IPE.qto.Qto_BeamBaseQuantities, profileQto(6, ...iFace(IPE300), 1000), 'the IPE 300\'s base quantities');
    sameQto(assert, f.VKR.qto.Qto_MemberBaseQuantities, profileQto(2.7, 0.01 - 0.09 * 0.09, 0.4, 1000), 'the tube\'s, its outer surface its outside');
    sameQto(assert, f.KKR.qto.Qto_ColumnBaseQuantities, profileQto(3, Math.PI * (0.0571 ** 2 - 0.0531 ** 2), 2 * Math.PI * 0.0571, 1000), 'the round tube\'s');
  });
  test('ai elements: Python gives a column and a beam type its profile as an IfcMaterialProfileSet, and their elements extrude the same profile with an IfcMaterialProfileSetUsage and an axis (core 1.15.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Typprofilprov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const cs = writeTools.create(meta.id);
    const steps = [STEPS[0],
      ['define_type', { kind: 'column', name: 'HEA 200', layers: null, predefined_type: null, material: 'Stål', material_category: 'steel', profile: TYPE_HEA }],
      ['define_type', { kind: 'beam', name: 'L40', layers: null, predefined_type: null, material: null, material_category: null, profile: TYPE_GLULAM }],
      ['create_element', element({ name: 'P1', type: 'new-1', at: [1, 1], shape: typeShape(3) })],
      ['create_element', element({ ifc_class: 'IfcBeam', name: 'B1', type: 'new-2', at: [0, 4], z: 2.5, rotation: 90, shape: typeShape(6, 'x') })],
      ['create_element', element({ name: 'P2', type: 'new-1', at: [3, 1], shape: HEA200 })]];
    for (const [name, args] of steps) { const out = writeTools.call(cs, name, args); if (!out.ok) throw new Error(name + ': ' + JSON.stringify(out)); }
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    assert.deepEqual(ownNotes(res.report.notes), [], 'nothing left out in IFC4');
    const { elements: f } = await factsOf(res.bytes, ELEMENTS);
    const { typed: p } = await factsOf(res.bytes, [
      'def material(o):',
      '    return [r.RelatingMaterial for r in (o.HasAssociations or ()) if r.is_a("IfcRelAssociatesMaterial")] if o else []',
      'typed = {}',
      'for e in m.by_type("IfcColumn") + m.by_type("IfcBeam"):',
      '    t = el.get_type(e)',
      '    own, ts = material(e), (material(t) or [None])[0]',
      '    sa = items(e)[0].SweptArea',
      '    sets = ts.is_a("IfcMaterialProfileSet") if ts else False',
      '    typed[e.Name] = {"usage": [u.is_a() for u in own], "cardinal": [u.CardinalPoint for u in own if u.is_a("IfcMaterialProfileSetUsage")],',
      '        "for_type": [u.ForProfileSet.id() == ts.id() for u in own if u.is_a("IfcMaterialProfileSetUsage")],',
      '        "type_set": [ts.Name, [[q.Name, q.Material.Name if q.Material else None, q.Profile.is_a(), q.Profile.ProfileName] for q in ts.MaterialProfiles]] if sets else None,',
      '        "shared": sets and sa.id() == ts.MaterialProfiles[0].Profile.id(),',
      '        "reps": [[r.RepresentationIdentifier, r.RepresentationType] for r in e.Representation.Representations]}',
      'print(json.dumps({"typed": typed}))']);
    assert.deepEqual(p.P1, { usage: ['IfcMaterialProfileSetUsage'], cardinal: [5], for_type: [true], type_set: ['HEA 200', [['HEA 200', 'Stål', 'IfcIShapeProfileDef', 'HEA 200']]], shared: true,
      reps: [['Body', 'SweptSolid'], ['Axis', 'Curve3D']] }, 'the column takes its type\'s profile set, with the profile\'s centre on its axis');
    assert.deepEqual(p.B1, { usage: ['IfcMaterialProfileSetUsage'], cardinal: [5], for_type: [true], type_set: ['L40', [['L40', null, 'IfcRectangleProfileDef', 'L40 90x225']]], shared: true,
      reps: [['Body', 'SweptSolid'], ['Axis', 'Curve3D']] }, 'the beam\'s, without a material');
    assert.ok(p.P2.usage.length === 0 && !p.P2.shared && p.P2.type_set && p.P2.reps.length === 1, 'a shape of its own keeps its own profile beside its type\'s: ' + JSON.stringify(p.P2));
    assert.ok(f.P1.type === 'HEA 200' && f.P1.type_class === 'IfcColumnType' && f.B1.type_class === 'IfcBeamType', 'typed');
    assert.ok(nearAll(f.P1.box, [0.9, 0.905, 6, 1.1, 1.095, 9]), 'the column standing at (1, 1) as one of its own HEA 200: ' + JSON.stringify(f.P1.box));
    assert.ok(nearAll(f.B1.box, [-0.045, 4, 8.3875, 0.045, 10, 8.6125]), 'the beam lying along +y, its depth upright: ' + JSON.stringify(f.B1.box));
    sameQto(assert, f.P1.qto.Qto_ColumnBaseQuantities, profileQto(3, ...iFace(HEA200), 1000), 'the column\'s base quantities from the type\'s profile');
    sameQto(assert, f.B1.qto.Qto_BeamBaseQuantities, profileQto(6, 0.09 * 0.225, 2 * (0.09 + 0.225), 1000), 'the beam\'s');
  });

  test('ai elements: Python classifies a profile by its name, Ändra reads the profiles of an element\'s type and swept body with their classes, and the class comes off again (core 1.22.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Profilklassprov');
    created.push(meta.id);
    const cs = writeTools.create(meta.id);
    const steps = [STEPS[0],
      ['define_type', { kind: 'beam', name: 'L40', layers: null, predefined_type: null, material: null, material_category: null, profile: TYPE_GLULAM }],
      ['create_element', element({ ifc_class: 'IfcBeam', name: 'B1', type: 'new-1', at: [0, 4], z: 2.5, rotation: 90, shape: typeShape(6, 'x') })],
      ['create_element', element({ name: 'P2', at: [3, 1], shape: HEA200 })],
      ['set_classification', { profiles: ['L40 90x225'], system: 'Exempel_P', code: 'P1', name: 'Limträbalk' }]];
    for (const [name, args] of steps) { const out = writeTools.call(cs, name, args); if (!out.ok) throw new Error(name + ': ' + JSON.stringify(out)); }
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    const copy = await importer.run(new File([res.bytes], 'profilklass.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Profilklass');
    created.push(copy.id);
    const of = (name) => (res.report.created || []).find((e) => e.name === name);
    const beam = await ifcOps.editInfoOf(copy.id, of('B1').guid);
    assert.deepEqual(beam.profileClasses, { profiles: ['L40 90x225'], classes: [{ profile: 'L40 90x225', system: 'Exempel_P', edition: null, code: 'P1', name: 'Limträbalk' }] },
      'the type\'s profile with its class: ' + JSON.stringify(beam.profileClasses));
    const column = await ifcOps.editInfoOf(copy.id, of('P2').guid);
    assert.deepEqual(column.profileClasses, { profiles: ['HEA 200'], classes: [] }, 'a column\'s own profile, without a class: ' + JSON.stringify(column.profileClasses));
    const cs2 = writeTools.create(copy.id);
    assert.ok(writeTools.call(cs2, 'remove_classification', { profiles: ['L40 90x225'], system: 'Exempel_P', code: 'P1' }).ok);
    const off = await ifcOps.previewChangeset(copy.id, writeTools.toWheel(cs2));
    assert.equal(off.report.errors, 0, JSON.stringify(off.report.findings));
    const again = await importer.run(new File([off.bytes], 'profilklass-2.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Profilklass 2');
    created.push(again.id);
    const bare = await ifcOps.editInfoOf(again.id, of('B1').guid);
    assert.deepEqual(bare.profileClasses.classes, [], 'the class off the profile');
    return 'ok';
  }, 900000);
  test('ai elements: Python places typed doors and windows flush with the wall\'s left face, a LEFT door opening toward it with its hinges toward the wall\'s start, turns one around with side right, and takes a type by its GlobalId', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const { dataset } = await ifcNew.create({ name: 'Dörrprov', schema: 'IFC4X3_ADD2', storey: 'Plan 3' });
    created.push(dataset.id);
    const cs = writeTools.create(dataset.id);
    const steps = [['create_wall', WALL], ['define_type', door({ material: 'Trä', material_category: 'wood' })], ['define_type', windowType()],
      ['create_opening', opening({ name: 'Vänster', type: 'new-2' })], ['create_opening', opening({ name: 'Höger', offset: 5, type: 'new-2', side: 'right' })],
      ['create_opening', opening({ name: 'Fönster', offset: 8, sill: 0.9, type: 'new-3' })]];
    for (const [name, args] of steps) { const out = writeTools.call(cs, name, args); if (!out.ok) throw new Error(name + ': ' + JSON.stringify(out)); }
    const res = await ifcOps.previewChangeset(dataset.id, writeTools.toWheel(cs));
    assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    assert.deepEqual(ownNotes(res.report.notes), [], 'no notes');
    const { fills: f } = await factsOf(res.bytes, FILLS);
    for (const name of ['Vänster', 'Höger', 'Fönster']) {
      const e = f[name];
      assert.ok(e && e.rep.join() === 'MappedRepresentation' && e.pt === null && e.own_operation === null && e.own_partitioning === null, name + ': the type\'s geometry mapped, nothing of its own (OJT001, BLT001, BLT002): ' + JSON.stringify(e));
    }
    const L = f['Vänster'];
    assert.ok(L.type === 'D1' && L.type_class === 'IfcDoorType' && L.type_pt === 'DOOR' && L.operation === 'SINGLE_SWING_LEFT' && nearAll(L.lining, [0.1]) && nearAll(L.size, [1, 2.1]), 'the door type: ' + JSON.stringify(L));
    assert.ok(nearAll(L.frame.origin, [2, 0.05, 0]) && nearAll(L.frame.x, [1, 0, 0]) && nearAll(L.frame.y, [0, 1, 0]), 'its origin 0.1 m inside the wall\'s left face at y 0.15, its axes the wall\'s: ' + JSON.stringify(L.frame));
    assert.ok(nearAll([L.all[0], L.all[1], L.all[2], L.all[3], L.all[5]], [2, 0.05, 0, 3, 2.1]), 'across the opening from 2 to 3, the lining from y 0.05, floor to 2.1: ' + JSON.stringify(L.all));
    assert.ok(nearAll([L.panel[0], L.panel[1], L.panel[3], L.panel[4]], [2.025, 0.115, 2.975, 0.15]), 'the panel flush with the left face, so it opens toward it: ' + JSON.stringify(L.panel));
    assert.ok(L.handles && L.handles[0] > 2.5, 'the handles away from the hinges, so the hinges are at x 2, toward the wall\'s start: ' + JSON.stringify(L.handles));
    assert.ok(near(L.qto.Width, L.size[0] / 1, 1e-3) || near(L.qto.Width, 1000, 1e-3), 'its quantities from the type\'s size: ' + JSON.stringify(L.qto));
    const R = f['Höger'];
    assert.ok(nearAll(R.frame.origin, [6, -0.05, 0]) && nearAll(R.frame.x, [-1, 0, 0]) && nearAll(R.frame.y, [0, -1, 0]), 'side right: turned around at the opening\'s far side: ' + JSON.stringify(R.frame));
    assert.ok(nearAll([R.panel[1], R.panel[3], R.panel[4]], [-0.15, 5.975, -0.115]), 'the panel flush with the right face, the hinges at x 6, toward the wall\'s end: ' + JSON.stringify(R.panel));
    assert.ok(R.handles && R.handles[3] < 5.5, 'the handles toward the wall\'s start: ' + JSON.stringify(R.handles));
    const W = f['Fönster'];
    assert.ok(W.type === 'F1' && W.type_class === 'IfcWindowType' && W.partitioning === 'DOUBLE_PANEL_VERTICAL' && nearAll(W.size, [1.2, 1.2]), 'the window type: ' + JSON.stringify(W));
    assert.ok(nearAll([W.all[0], W.all[2], W.all[3], W.all[5]], [8, 0.9, 9.2, 2.1]) && W.all[1] >= 0.05 - 1e-4 && W.all[4] <= 0.15 + 1e-4, 'the window at sill 0.9 within the lining at the left face: ' + JSON.stringify(W.all));
    // The written model as a model of its own: a second change set adds a door of the type by its GlobalId, without a size.
    const typeGuid = (res.report.created || []).find((e) => e.ifc_class === 'IfcDoorType' && e.name === 'D1');
    const wallGuid = (res.report.created || []).find((e) => e.ifc_class === 'IfcWall' && e.name === 'Syd');
    assert.ok(typeGuid && wallGuid, 'the type and the wall among the created');
    const again = await importer.run(new File([res.bytes], 'dorrprov-2.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Dörrprov 2');
    created.push(again.id);
    const cs2 = writeTools.create(again.id);
    assert.ok(writeTools.call(cs2, 'create_opening', opening({ wall_id: wallGuid.guid, offset: 10.5, fill: 'door', name: 'Igen', type: typeGuid.guid })).ok);
    const second = await ifcOps.previewChangeset(again.id, writeTools.toWheel(cs2));
    assert.equal(second.report.errors, 0, 'no errors the second time: ' + JSON.stringify(second.report.findings));
    const { fills: g } = await factsOf(second.bytes, FILLS);
    assert.ok(g.Igen && g.Igen.type === 'D1' && nearAll(g.Igen.size, [1, 2.1]) && nearAll(g.Igen.frame.origin, [10.5, 0.05, 0]), 'the size from the type\'s doors and the depth from its lining: ' + JSON.stringify(g.Igen));
    // Karm och bågar (core 1.12.0): the inspector reads the type's lining, and edit_fill_type deepens it with its doors kept flush.
    const left = (res.report.created || []).find((e) => e.ifc_class === 'IfcDoor' && e.name === 'Vänster');
    const info = await ifcOps.editInfoOf(again.id, left.guid);
    assert.ok(info.fill && info.fill.kind === 'door' && info.fill.operation === 'SINGLE_SWING_LEFT' && near(info.fill.lining_depth, 0.1, 1e-6) && info.fill.occurrences === 2, 'the type\'s lining and its two doors: ' + JSON.stringify(info.fill));
    const cs3 = writeTools.create(again.id);
    assert.ok(writeTools.call(cs3, 'edit_fill_type', { type: typeGuid.guid, lining_depth: 0.15, frame_depth: 0.05 }).ok);
    const third = await ifcOps.previewChangeset(again.id, writeTools.toWheel(cs3));
    assert.equal(third.report.errors, 0, 'no errors with the deeper lining: ' + JSON.stringify(third.report.findings));
    const { fills: k } = await factsOf(third.bytes, FILLS);
    assert.ok(nearAll(k['Vänster'].lining, [0.15]) && nearAll(k['Vänster'].frame.origin, [2, 0, 0]) && nearAll(k['Höger'].frame.origin, [6, 0, 0]), 'the lining 0.15 deep, both doors still flush with their faces: ' + JSON.stringify([k['Vänster'], k['Höger']]));
    return 'ok';
  }, 900000);

  test('ai elements: Python gives columns, beams, members, footings and a stair\'s flight their base quantities from their profiles, keeps them through a move and a new name, and the app\'s IDS Avfallshantering passes them', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const { dataset } = await ifcNew.create({ name: 'Stomprov', schema: 'IFC4X3_ADD2', storey: 'Plan 3' });
    created.push(dataset.id);
    const waste = await presets.load(WASTE);
    const L = [[0, 0], [0.4, 0], [0.4, 0.1], [0.1, 0.1], [0.1, 0.4], [0, 0.4]];
    const steps = [
      ['define_type', { kind: 'column', name: 'P1', layers: null, predefined_type: null, material: 'Stål', material_category: 'steel' }],
      ['define_type', { kind: 'beam', name: 'B1', layers: null, predefined_type: null, material: 'Limträ', material_category: 'wood' }],
      ['create_element', element({ name: 'Pelare A', type: 'new-1', at: [3, 4], shape: rect(0.3, 0.3, 3) })],
      ['create_element', element({ name: 'Pelare B', at: [9, 4], shape: circle(0.15, 3) })],
      ['create_element', element({ name: 'Pelare C', at: null, shape: polygon(L, 3) })],
      ['create_element', element({ ifc_class: 'IfcBeam', name: 'Balk', type: 'new-2', at: [3, 4], z: 2.8, rotation: 0, shape: rect(0.2, 0.4, 6, 'x') })],
      ['create_element', element({ ifc_class: 'IfcMember', predefined_type: 'BRACE', name: 'Stag', at: [0, 0], z: 0.5, rotation: 45, shape: rect(0.045, 0.095, 2.4, 'x') })],
      ['create_element', element({ ifc_class: 'IfcFooting', predefined_type: 'PAD_FOOTING', name: 'Plint', at: [3, 4], z: -0.5, shape: rect(0.8, 1.2, 0.5) })],
      ['create_element', element({ ifc_class: 'IfcFooting', predefined_type: 'STRIP_FOOTING', name: 'Sula', at: null, z: -0.6, shape: polygon([[-0.3, -0.3], [12.3, -0.3], [12.3, 0.3], [-0.3, 0.3]], 0.4) })],
      ['create_element', element({ ifc_class: 'IfcStair', name: 'Trappa', at: [8, 2], rotation: 90, shape: null, stair: STAIR })],
      ['assign', { ids: ['new-4', 'new-5', 'new-8', 'new-9', 'new-10'], storey: null, material: 'Betong', category: 'concrete' }],
      ['assign', { ids: ['new-7'], storey: null, material: 'Furu', category: 'wood' }],
    ];
    const cs = writeTools.create(dataset.id);
    for (const [name, args] of steps) { const out = writeTools.call(cs, name, args); if (!out.ok) throw new Error(name + ': ' + JSON.stringify(out)); }
    const res = await ifcOps.previewChangeset(dataset.id, writeTools.toWheel(cs), { ids: { name: waste.name, text: waste.text } });
    assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings).slice(0, 2000));
    assert.ok(res.report.rules && res.report.rules.errors === 0 && res.report.rules.warnings === 0, 'no rule failures (QTY001 …): ' + JSON.stringify(res.report.rules));
    assert.deepEqual(ownNotes(res.report.notes), [], 'nothing left out');
    // The stair's flight and landing get no refs, but the stair's material reaches them (F84 a); every volume is there (AH-02).
    const ids = res.report.ids;
    const failed = ids && Array.isArray(ids.failed) ? ids.failed : [];
    assert.ok(ids && !ids.error && ids.specifications >= 4 && failed.length === 0, 'the AI\'s preview: the app\'s IDS passes the model in the same change set: ' + JSON.stringify(ids));
    const want = {
      'Pelare A': ['Qto_ColumnBaseQuantities', profileQto(3, 0.09, 1.2)], 'Pelare B': ['Qto_ColumnBaseQuantities', profileQto(3, Math.PI * 0.0225, Math.PI * 0.3)],
      'Pelare C': ['Qto_ColumnBaseQuantities', profileQto(3, 0.07, 1.6)], Balk: ['Qto_BeamBaseQuantities', profileQto(6, 0.08, 1.2)], Stag: ['Qto_MemberBaseQuantities', profileQto(2.4, 0.045 * 0.095, 0.28)],
      // A footing's Length and Width are its longer and shorter side, whichever way it is drawn; its Height the extrusion's.
      Plint: ['Qto_FootingBaseQuantities', footingQto(1.2, 0.8, 0.5)], Sula: ['Qto_FootingBaseQuantities', footingQto(12.6, 0.6, 0.4)],
      'Trappa 1': ['Qto_StairFlightBaseQuantities', flightQto(flightVolume(STAIR, 0.2))],
      'Trappa 2': ['Qto_SlabBaseQuantities', { Width: 0.2, Perimeter: 4.4, Length: 1.2, Depth: 1, GrossArea: 1.2, NetArea: 1.2, GrossVolume: 0.24, NetVolume: 0.24, method: 'BaseQuantities' }],
    };
    const check = (f, label, names) => {
      for (const [name, [set, q]] of Object.entries(want)) {
        const e = f[names[name] || name];
        assert.ok(e && Object.keys(e.qto).join() === set, label + name + ': one set, ' + set + ': ' + JSON.stringify(e && e.qto));
        sameQto(assert, e.qto[set], q, label + name);
      }
    };
    const { elements: f } = await factsOf(res.bytes, ELEMENTS);
    check(f, '', {});
    assert.ok(f['Pelare A'].material === 'Stål' && f.Balk.material === 'Limträ' && f['Pelare B'].material === 'Betong' && f.Stag.material === 'Furu' && f.Plint.material === 'Betong' && f.Sula.material === 'Betong', 'the materials the IDS asks for');
    assert.ok(f.Trappa.material === 'Betong' && f['Trappa 1'].material === 'Betong' && f['Trappa 2'].material === 'Betong', 'the stair material on its flight and landing: ' + JSON.stringify([f.Trappa.material, f['Trappa 1'].material, f['Trappa 2'].material]));
    // The model as a model of its own: a move and a new name keep the quantities, written anew in the element's own sets.
    const guid = (name) => (res.report.created || []).find((e) => e.name === name).guid;
    const again = await importer.run(new File([res.bytes], 'stomprov-2.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Stomprov 2');
    created.push(again.id);
    // IDS-kontroll element by element: the volume (AH-02) and a material with a category (AH-01) on every column, beam, member,
    // footing and stair part.
    await bridge.writeFile('/data/ids/' + waste.name, waste.bytes.slice());
    const checked = await bridge.ifcTool(again.id, 'ids', { ids: '/data/ids/' + waste.name });
    const named = (spec, state) => checked.rows.filter((r) => r[0] === spec && r[2] === state).map((r) => r[5]).sort();
    const all = ['Balk', 'Pelare A', 'Pelare B', 'Pelare C', 'Plint', 'Stag', 'Sula', 'Trappa 1', 'Trappa 2'];
    assert.deepEqual(named('Basmängd: volym', 'godkänd'), all, 'Basmängd: volym: ' + JSON.stringify(checked.summary));
    assert.deepEqual(named('Material med kategori', 'godkänd'), all, 'Material med kategori: ' + JSON.stringify(checked.summary));
    assert.deepEqual(checked.rows.filter((r) => r[2] === 'underkänd').map((r) => r[0] + ': ' + r[5]).sort(), [], 'nothing fails');
    const cs2 = writeTools.create(again.id);
    assert.ok(writeTools.call(cs2, 'transform_elements', { ids: [guid('Pelare A'), guid('Stag')], dx: 1, dy: 0, dz: 0 }).ok && writeTools.call(cs2, 'edit_element', { id: guid('Balk'), name: 'Balk 2' }).ok
      && writeTools.call(cs2, 'assign', { ids: [guid('Trappa 1')], storey: null, material: 'Furu', category: 'wood' }).ok
      && writeTools.call(cs2, 'assign', { ids: [guid('Trappa')], storey: null, material: 'Stål', category: 'steel' }).ok);
    const second = await ifcOps.previewChangeset(again.id, writeTools.toWheel(cs2), { ids: { name: waste.name, text: waste.text } });
    assert.ok(second.report.errors === 0 && second.report.rules.errors === 0 && second.report.rules.warnings === 0, 'moved and renamed without errors: ' + JSON.stringify([second.report.findings, second.report.rules]).slice(0, 2000));
    assert.ok(second.report.ids && !second.report.ids.error && Array.isArray(second.report.ids.failed) && second.report.ids.failed.length === 0, 'with a part\'s own material by GlobalId and the stair\'s new one the app\'s IDS passes the model: ' + JSON.stringify(second.report.ids));
    assert.deepEqual((second.report.changed || []).map((e) => e.name).sort(), ['Balk 2', 'Pelare A', 'Stag', 'Trappa', 'Trappa 1', 'Trappa 2'], 'the six changed');
    const { elements: g } = await factsOf(second.bytes, ELEMENTS);
    check(g, 'after the move and the new name: ', { Balk: 'Balk 2' });
    assert.ok(g.Trappa.material === 'Stål' && g['Trappa 1'].material === 'Furu' && g['Trappa 2'].material === 'Stål', 'the flight keeps the material the change set gave it, the landing takes the stair material: ' + JSON.stringify([g.Trappa.material, g['Trappa 1'].material, g['Trappa 2'].material]));
    assert.ok(near(g['Pelare A'].box[0] - f['Pelare A'].box[0], 1) && near(g.Stag.box[0] - f.Stag.box[0], 1), 'the column and the brace moved 1 m: ' + JSON.stringify([f['Pelare A'].box, g['Pelare A'].box]));
    return 'ok';
  }, 900000);

  test('ai elements: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();

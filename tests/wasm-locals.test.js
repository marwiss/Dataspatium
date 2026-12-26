// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for engines/python/wasm-locals: a WebAssembly function with thousands of locals keeps its meaning when they become globals of the
 * module, and everything else is given to the browser as it was (P-2985).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  const enc = (n) => { const o = []; do { const x = n & 127; n >>>= 7; o.push(n ? x | 128 : x); } while (n); return o; };
  const section = (id, body) => [id, ...enc(body.length), ...body];
  const name = (s) => [s.length, ...Array.from(s, (c) => c.charCodeAt(0))];
  /**
   * (n: i32, start: i32) -> i32 with `count` i32 locals, one i64 and one f64, and a global of its own: a loop that adds the i64 and the
   * f64 n times, a tee, and a local nobody has set.
   */
  function made(count, again = false) {
    const last = 2 + count - 1; const wide = 2 + count; const real = wide + 1; const L = (x) => enc(x);
    const body = [3, ...enc(count), 0x7f, 1, 0x7e, 1, 0x7c,
      0x20, 1, 0x21, ...L(last), // last = start
      0x03, 0x40, // loop
      0x20, ...L(wide), 0x42, 2, 0x7c, 0x21, ...L(wide), // wide += 2
      0x20, ...L(real), 0x44, 0, 0, 0, 0, 0, 0, 0xe0, 0x3f, 0xa0, 0x21, ...L(real), // real += 0.5
      0x20, 0, 0x41, 1, 0x6b, 0x22, 0, 0x22, 2, 0x0d, 0, 0x0b, // the first own local = n - 1; again while it is not 0
      0x20, ...L(last), 0x20, ...L(wide), 0xa7, 0x6a, 0x20, ...L(real), 0xaa, 0x6a, 0x20, 2, 0x6a, 0x20, 3, 0x6a, 0x23, 0, 0x6a,
      // Asked to, it calls itself with 1 before it ends.
      ...(again ? [0x20, 1, 0x41, 5, 0x46, 0x04, 0x40, 0x41, 1, 0x41, 1, 0x10, 0, 0x1a, 0x0b] : []),
      // A way out in the middle, and a branch out of the whole function.
      0x20, 1, 0x41, 9, 0x46, 0x04, 0x40, 0x41, 9, 0x0f, 0x0b, 0x20, 1, 0x41, 8, 0x46, 0x04, 0x40, 0x41, 8, 0x0c, 1, 0x0b, 0x0b];
    return new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
      ...section(1, [1, 0x60, 2, 0x7f, 0x7f, 1, 0x7f]), ...section(3, [1, 0]), ...section(6, [1, 0x7f, 0, 0x41, 7, 0x0b]),
      ...section(7, [1, ...name('f'), 0, 0]), ...section(10, [1, ...enc(body.length), ...body])]);
  }

  const LIMITS = { locals: 2000, bytes: 0 };
  const f = (b) => /** @type {any} */ (new WebAssembly.Instance(new WebAssembly.Module(b)).exports).f;

  test('python: a WebAssembly function with thousands of locals means the same when they are globals, at every call and by every way out of it', (assert) => {
    const { fewerLocals } = D.require('engines/python/wasm-locals');
    const bytes = made(3000); const slim = /** @type {any} */ (fewerLocals(bytes, LIMITS));
    assert.ok(slim !== bytes && WebAssembly.validate(slim), 'rewritten, and still a module');
    const was = f(bytes); const now = f(slim);
    const signed = new Int8Array(bytes.buffer, 0, bytes.length); assert.equal(f(fewerLocals(signed, LIMITS))(10, 100), 132, 'as Pyodide hands them over');
    // start + 2n + n/2 + 0 + 0 + 7
    assert.equal(was(10, 100), 132);
    for (const [n, start] of [[10, 100], [4, 1], [1, 0], [3, 9], [10, 100], [3, 8], [1000, -5], [10, 100]]) assert.equal(now(n, start), was(n, start), `${n}, ${start}`);
    assert.ok(slim.byteLength < bytes.length + 3002 * 16, 'no larger than the locals explain');
  });

  test('python: entered again before it has ended, the rewritten function stops with an error instead of reckoning wrong', (assert) => {
    const { fewerLocals } = D.require('engines/python/wasm-locals');
    const bytes = made(3000, true); const was = f(bytes); const now = f(fewerLocals(bytes, LIMITS));
    assert.equal(now(10, 100), was(10, 100)); assert.equal(was(10, 5), 37, 'the module itself may call itself');
    let said = null; try { now(10, 5); } catch (err) { said = err; } assert.ok(said instanceof WebAssembly.RuntimeError, String(said));
  });

  test('python: a module without such a function, and what is not understood, is given on untouched, and the console hears of the latter', (assert) => {
    const { fewerLocals } = D.require('engines/python/wasm-locals'); const told = []; const with_ = Object.assign({ told: (x) => told.push(x) }, LIMITS);
    for (const b of [made(1500), new Uint8Array([1, 2, 3]), new Uint8Array(0)]) assert.ok(fewerLocals(b, with_) === b);
    assert.ok(fewerLocals(made(3000)).byteLength === made(3000).length, 'many locals in a small function: not worth it');
    assert.equal(told.length, 0, told.join());
    const cut = made(3000).subarray(0, 100); assert.ok(fewerLocals(cut, with_) === cut && told.length === 1, 'a module that ends too early'); told.length = 0;
    // An instruction that is not known here (vectors), at the function's last place.
    const odd = made(3000); odd[odd.length - 2] = 0xfd; assert.ok(fewerLocals(odd, with_) === odd); assert.ok(told.length === 1 && /instruction 253|does not accept|add up/.test(told[0]), told.join());
  });

  /** Every declaration of a schema as the parser has it, and a small model of it written, read, drawn and checked. */
  const TRY = `
import hashlib, json, re, ifcopenshell, ifcopenshell.geom, ifcopenshell.validate, ifcopenshell.ifcopenshell_wrapper as w
def tell(name):
    s = w.schema_by_name(name); out = []
    for d in s.declarations():
        row = [d.name(), type(d).__name__]
        if d.as_entity():
            e = d.as_entity(); up = e.supertype()
            row += [e.is_abstract(), up.name() if up else None, [[a.name(), a.optional(), str(a.type_of_attribute())] for a in e.attributes()], list(e.derived()), [[i.name(), i.entity_reference().name(), i.attribute_reference().name()] for i in e.inverse_attributes()]]
        elif d.as_enumeration_type(): row += [list(d.as_enumeration_type().enumeration_items())]
        elif d.as_select_type(): row += [sorted(x.name() for x in d.as_select_type().select_list())]
        elif d.as_type_declaration(): row += [str(d.as_type_declaration().declared_type())]
        out.append(row)
    f = ifcopenshell.file(schema=name); new = f.create_entity; g = lambda n: "0" * 20 + "%02d" % n
    p = lambda *c: new("IfcCartesianPoint", tuple(map(float, c))); place = lambda *c: new("IfcAxis2Placement3D", p(*c))
    owner = new("IfcOwnerHistory", new("IfcPersonAndOrganization", new("IfcPerson", None, "A"), new("IfcOrganization", None, "B")), new("IfcApplication", new("IfcOrganization", None, "B"), "1", "C", "D"), None, "ADDED", 1, None, None, 1)
    ctx = new("IfcGeometricRepresentationContext", None, "Model", 3, 1e-5, place(0, 0, 0), None)
    units = new("IfcUnitAssignment", (new("IfcSIUnit", None, "LENGTHUNIT", None, "METRE"), new("IfcSIUnit", None, "PLANEANGLEUNIT", None, "RADIAN")))
    project = new("IfcProject", g(1), owner, "P", None, None, None, None, (ctx,), units); local = lambda *c: new("IfcLocalPlacement", None, place(*c))
    def body(*size):
        ring = new("IfcRectangleProfileDef", "AREA", None, new("IfcAxis2Placement2D", p(0, 0)), float(size[0]), float(size[1]))
        solid = new("IfcExtrudedAreaSolid", ring, place(0, 0, 0), new("IfcDirection", (0.0, 0.0, 1.0)), float(size[2]))
        return new("IfcProductDefinitionShape", None, None, (new("IfcShapeRepresentation", ctx, "Body", "SweptSolid", (solid,)),))
    storey = new("IfcBuildingStorey", g(2), owner, "S", None, None, local(0, 0, 0), None, None, "ELEMENT", 0.0)
    wall = new("IfcWall", g(3), owner, "W", None, None, local(1, 2, 0), body(4, .3, 2.5), None); hole = new("IfcOpeningElement", g(4), owner, "O", None, None, local(1, 2, .5), body(1, .6, 1), None)
    new("IfcRelAggregates", g(5), owner, None, None, project, (storey,)); new("IfcRelContainedInSpatialStructure", g(6), owner, None, None, (wall,), storey); new("IfcRelVoidsElement", g(7), owner, None, None, wall, hole)
    new("IfcRelDefinesByProperties", g(8), owner, None, None, (wall,), new("IfcPropertySet", g(9), owner, "Pset_WallCommon", None, (new("IfcPropertySingleValue", "FireRating", None, new("IfcLabel", "EI60"), None),)))
    text = f.to_string(); text = text[text.index("DATA;"):]; again = ifcopenshell.file.from_string(f.to_string()); wall = again.by_guid(g(3)); wall.Name = "W2"
    shape = ifcopenshell.geom.create_shape(ifcopenshell.geom.settings(), wall).geometry; log = ifcopenshell.validate.json_logger(); ifcopenshell.validate.validate(again, log, express_rules=True)
    broken = ifcopenshell.file.from_string(f.to_string()); broken.by_guid(g(3)).GlobalId = "x"; log2 = ifcopenshell.validate.json_logger(); ifcopenshell.validate.validate(broken, log2)
    ruled = ifcopenshell.file.from_string(f.to_string()); ruled.by_type("IfcOwnerHistory")[0].LastModifiedDate = None; log3 = ifcopenshell.validate.json_logger(); ifcopenshell.validate.validate(ruled, log3, express_rules=True)
    # Where an object lies in memory is told in a rule's remark, and is another every time.
    told = lambda l: sorted(re.sub(r" at 0x[0-9a-fA-F]+", "", str(x.get("message"))) for x in l.statements)
    return [name, len(out), hashlib.sha256(json.dumps(out).encode()).hexdigest(), text, again.to_string()[-len(text):], [round(x, 6) for x in shape.verts], list(shape.faces), told(log), told(log2), told(log3)]
json.dumps([tell(x) for x in ("IFC2X3", "IFC4", "IFC4X3_ADD2")])`;

  test('python: IfcOpenShell says the same of IFC2X3, IFC4 and IFC4X3 with and without fewer locals, and its kept files are as they came', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1') return 'skipped: open the page with ?python=1';
    const { PythonBridge } = D.require('data/python-bridge'); const { PythonEngine } = D.require('engines/python'); const catalog = D.require('engines/python/catalog'); const components = D.require('platform/components');
    const said = [];
    for (const plain of [true, false]) {
      const b = new PythonBridge({ createEngine: () => new PythonEngine({ plain }) });
      try {
        await b.start(); await b.ensurePackages(['ifcopenshell', 'pytest']); const t0 = performance.now();
        const lines = TRY.trim().split('\n'); const last = lines.pop(); const r = await b.engine.run(lines.join('\n') + '\n' + `answer = ${last}\nNone`); assert.ok(r.ok !== false, String(r.error || ''));
        said.push(await b.engine.evalJson('answer')); D.log('wasm-locals', `${plain ? 'as it came' : 'fewer locals'}: ${Math.round(performance.now() - t0)} ms for three schemas`);
      } finally { await b.engine.close(); }
    }
    for (const [i, name] of ['IFC2X3', 'IFC4', 'IFC4X3_ADD2'].entries()) {
      const [was, now] = [said[0][i], said[1][i]]; assert.ok(was[0] === name && was[1] > 600 && was[5].length > 24, `${name}: ${was[1]} declarations, ${was[5].length} numbers`);
      for (const [how, x] of [['as it came', was], ['fewer locals', now]]) {
        D.log('wasm-locals', `${name}, ${how}: whole ${JSON.stringify(x[7])}, broken ${JSON.stringify(x[8])}, against a rule ${JSON.stringify(x[9])}`);
        assert.deepEqual(x[7], [], `${name}, ${how}: the whole model follows the schema and its rules`);
        assert.ok(x[8].length === 1 && /GlobalId should be valid/.test(x[8][0]), `${name}, ${how}: the broken GlobalId: ${x[8].join('; ')}`);
        // IFC2X3 has no rule about when a change was made.
        assert.ok(name === 'IFC2X3' ? !x[9].length : x[9].length === 1 && /exists\(lastmodifieddate\)/.test(x[9][0]), `${name}, ${how}: the change without a time: ${x[9].join('; ')}`);
      }
      ['the schema', 'how many declarations', 'every declaration', 'what is written', 'what is read, changed and written', 'the shape', 'its faces', 'the check of the whole model with the EXPRESS rules', 'the check of a broken model', 'the check of a model against a rule'].forEach((what, n) => assert.deepEqual(now[n], was[n], `${name}: ${what}`));
    }
    const specs = (await catalog.specsFor(['ifcopenshell'])).filter((x) => /ifcopenshell/.test(x.id)); assert.ok(specs.length === catalog.IFC_WHEELS.length, String(specs.length));
    for (const x of specs) { const kept = await components.cached(x.id); assert.equal(await components.sha256Hex(kept.bytes), x.sha256, x.id + ' is kept as it came'); }
  }, 180000);
})();

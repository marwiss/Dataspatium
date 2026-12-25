// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for IFC5 files (IFCX, engines/ifcx, F562 b): the reader is a component from the app's own address on GitHub Pages, pinned by
 * the SHA-256 vendor/manifest.js records, and read as a wrapper line without running it; a hand-written IFCX file (its own, made for
 * these tests) becomes an IFC 4.3 file with the spatial structure, the elements, their triangles, properties, quantities, material and
 * classification on IFC's places, the same GlobalIds each time and without the header's author; the IFC file draws in 3D with the
 * right volume; a layer adds its properties; and Inhämta imports an .ifcx file as a model dataset with the IFCX file attached. The tests
 * load the reader from the checkout (a script tag), never from the network; `?ifcx=pages` fetches it from Pages as the app does.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ifcx = D.require('engines/ifcx');
  const engine = D.require('engines/ifc');
  const step = D.require('data/ifc-step');
  const components = D.require('platform/components');
  const encode = (s) => new TextEncoder().encode(s);
  const decode = (b) => new TextDecoder().decode(b);
  const created = [];

  const uuid = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  const P = uuid(1); const S = uuid(2); const B = uuid(3); const ST = uuid(4); const W = uuid(5); const WB = uuid(6); const K = uuid(7); const KB = uuid(8); const M = uuid(9);
  /** A box as a USD mesh, Z up. */
  function box(x0, y0, z0, x1, y1, z1) {
    return {
      points: [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]],
      faceVertexIndices: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7],
    };
  }
  const cls = (code) => ({ 'bsi::ifc::class': { code } });
  /** A small building in IFCX, written for these tests: a wall of 4 × 0.2 × 2.5 m in concrete and a course of a class the writer does not know. */
  function house() {
    return {
      header: { id: 'dataspatium-tests/house.ifcx', ifcxVersion: 'ifcx_alpha', dataVersion: '1.0.0', author: 'author@example.org', timestamp: '2026-12-17T00:00:00' },
      imports: [{ uri: 'https://ifcx.dev/@standards.buildingsmart.org/ifc/core/ifc@v5a.ifcx' }, { uri: 'https://ifcx.dev/@openusd.org/usd@v1.ifcx' }],
      schemas: {},
      data: [
        { path: P, children: { Site: S }, attributes: cls('IfcProject') },
        { path: S, children: { Building: B }, attributes: cls('IfcSite') },
        { path: B, children: { Storey: ST }, attributes: cls('IfcBuilding') },
        { path: ST, children: { Wall: W, Course: K }, attributes: Object.assign(cls('IfcBuildingStorey'), {}) },
        { path: W, children: { Body: WB }, inherits: { material: M }, attributes: Object.assign(cls('IfcWall'), { 'bsi::ifc::prop::IsExternal': true, 'bsi::ifc::prop::Volume': 2.0, 'coclass::class': { code: 'NCB', uri: 'https://example.org/classes/NCB' } }) },
        { path: WB, attributes: { 'usd::usdgeom::mesh': box(0, 0, 0, 4, 0.2, 2.5) } },
        { path: K, children: { Body: KB }, attributes: cls('IfcCourse') },
        { path: KB, attributes: { 'usd::usdgeom::mesh': box(0, 1, 0, 1, 2, 0.3), 'bsi::ifc::presentation::diffuseColor': [0.2, 0.4, 0.6] } },
        { path: M, attributes: { 'bsi::ifc::material': { code: 'CONCRETE', uri: 'https://example.org/materials/CONCRETE' }, 'bsi::ifc::presentation::diffuseColor': [0.5, 0.5, 0.5], 'bsi::ifc::presentation::opacity': 1 } },
      ],
    };
  }
  /** A layer on top of the house: the wall gets a fire rating. */
  function fireLayer() {
    return { header: { id: 'dataspatium-tests/fire.ifcx', ifcxVersion: 'ifcx_alpha', dataVersion: '1.0.0', author: '', timestamp: '2026-12-17T00:00:00' }, imports: [], schemas: {}, data: [{ path: W, attributes: { 'bsi::ifc::prop::FireRating': 'EI60' } }] };
  }
  /**
   * The reader from the checkout, put in memory as the component would be; with `?ifcx=pages` from Pages after consent instead.
   * False where the checkout has no reader: the release ZIP leaves it out (.gitattributes, F562 b), and the app fetches it then.
   */
  async function reader() {
    if (/[?&]ifcx=pages\b/.test(location.search)) { await ifcx.prepare(); return true; }
    if (D.assets.peek(ifcx.NAME)) return true;
    const c = D.assets.component(ifcx.NAME);
    try { await D.assets.loadVendorScript(c.file); } catch (e) { return false; }
    await D.assets.loadText(ifcx.NAME);
    return true;
  }
  const NO_READER = 'skipped: the IFCX reader is not in the release ZIP (a component from Pages, F562 b; open with ?ifcx=pages)';

  test('ifcx: the reader is a component from the app\'s own Pages address, pinned by SHA-256, and read without running it', async (assert) => {
    const c = D.assets.component(ifcx.NAME);
    assert.ok(c && /^[0-9a-f]{64}$/.test(c.sha256) && c.size > 1e6, 'the manifest pins the reader');
    assert.equal(c.file, 'vendor/ifc-lite-ifcx/ifcx-' + c.sha256.slice(0, 16) + '.js', 'the file is named by its digest, so every version stays on Pages');
    assert.ok(c.size < 3e6, 'without the EPSG table it never reads (P-305): ' + c.size);
    if (await reader()) assert.ok(/^\/\/ Left out: \S+epsg-index\.generated\.js, /m.test(await D.assets.loadText(ifcx.NAME)), 'and the script says what is left out');
    const spec = ifcx.spec();
    assert.deepEqual(spec.urls, ['https://marwiss.github.io/Dataspatium/' + c.file], 'fetched from the app\'s own address');
    assert.equal(spec.sha256, c.sha256);
    assert.equal(spec.version, D.assets.libraries()['ifc-lite-ifcx'].version);
    assert.equal(D.assets.info(ifcx.NAME), undefined, 'not an asset: the ZIP does not have it');
    assert.equal(ifcx.unwrap(encode('Dataspatium.assets.register("ifc-lite-ifcx/ifcx.js","text","self.x = 1;");\n')), 'self.x = 1;');
    for (const bad of ['self.x = 1;', 'Dataspatium.assets.register("other/x.js","text","1");', 'Dataspatium.assets.register("ifc-lite-ifcx/ifcx.js","text","1"); alert(1);', 'Dataspatium.assets.register("ifc-lite-ifcx/ifcx.js","text",{});']) {
      await assert.throws(() => ifcx.unwrap(encode(bad)), /./);
    }
    // Other bytes than the pinned ones are never stored or used.
    const fake = Object.assign({}, spec, { id: 'ifc-lite-ifcx-test' });
    let err = null;
    try { await components.ensure(fake, { fetch: async () => new Response(encode('Dataspatium.assets.register("ifc-lite-ifcx/ifcx.js","text","self.evil = 1;");\n')) }); } catch (e) { err = e; }
    assert.ok(err && err.integrity, 'a file with another digest is refused');
    assert.equal(await components.meta('ifc-lite-ifcx-test'), null, 'and not kept');
    assert.ok(ifcx.isIfcx(encode(JSON.stringify(house()))) && !ifcx.isIfcx(encode('ISO-10303-21;')) && !ifcx.isIfcx(encode('{"a": 1}')), 'an IFCX file is known by its ifcxVersion');
    return 'ok';
  });

  test('ifcx: a name with å, € and an emoji goes into the STEP file in \\X4\\ (P-867)', async (assert) => {
    if (!(await reader())) return NO_READER;
    const base = house(); base.data.find((n) => n.path === W).attributes['bsi::ifc::prop::Name'] = 'V\u00e5g \u20ac \u{1F600}';
    const text = decode((await ifcx.toIfc([{ name: 'house.ifcx', bytes: encode(JSON.stringify(base)) }], { created: '2026-12-17T00:00:00' })).bytes);
    assert.ok(text.includes("'V\\X4\\000000E5\\X0\\g \\X4\\000020AC\\X0\\ \\X4\\0001F600\\X0\\'"), (/IFCWALL\([^;]*/.exec(text) || [''])[0]);
    return 'ok';
  });

  test('ifcx: a file on the map gets true north beside its map position, and none where nobody can say it (P-1508)', async (assert) => {
    if (!(await reader())) return NO_READER;
    const georef = await D.ensure(['draw'], () => D.require('data/georef'));
    const placed = async (crs, turn) => { const f = house(); if (crs) f.data[0].attributes['ifclite::georeference::v1'] = { IfcProjectedCRS: { Name: crs, MapUnit: 'METRE' }, IfcMapConversion: { Eastings: 720000, Northings: 7090000, OrthogonalHeight: 12, XAxisAbscissa: Math.cos(turn * Math.PI / 180), XAxisOrdinate: Math.sin(turn * Math.PI / 180), Scale: 1 } }; return decode((await ifcx.toIfc([{ name: 'house.ifcx', bytes: encode(JSON.stringify(f)) }])).bytes); };
    const text = await placed('EPSG:3006', 30); const d = georef.diagnose(text); assert.ok(/IFCGEOMETRICREPRESENTATIONCONTEXT\(\$,'Model',3,1\.E-05,#\d+,#\d+\)/.test(text) && d.trueNorth.agrees === true, 'TrueNorth is true north: ' + JSON.stringify(d.trueNorth));
    assert.ok(Math.abs(d.placement.rotation - 30) < 1e-3 && Math.abs(d.trueNorth.rotation - (30 - georef.convergence('EPSG:3006', 720000, 7090000))) < 1e-3 && Math.abs(d.trueNorth.rotation - 30) > 3, 'past the map\'s by the meridian convergence, over 3 degrees at Umeå');
    assert.ok(!d.findings.some((f) => /north|rotation/.test(f.code)), JSON.stringify(d.findings));
    const none = /IFCGEOMETRICREPRESENTATIONCONTEXT\(\$,'Model',3,1\.E-05,#\d+,\$\)/; const unknown = await placed('EPSG:2193', 30); assert.ok(none.test(unknown) && /IFCMAPCONVERSION\(/.test(unknown), 'a system the app cannot convert');
    assert.ok(none.test(await placed('', 0)), 'and a file that is not on the map');
    return 'ok';
  });

  test('ifcx: an IFCX file becomes an IFC 4.3 file on IFC\'s places, the same each time, and draws with its volume', async (assert) => {
    if (!(await reader())) return NO_READER;
    const bytes = encode(JSON.stringify(house()));
    const a = await ifcx.toIfc([{ name: 'house.ifcx', bytes }], { created: '2026-12-17T00:00:00' });
    const b = await ifcx.toIfc([{ name: 'house.ifcx', bytes }], { created: '2026-12-17T00:00:00' });
    const text = decode(a.bytes);
    assert.equal(text, decode(b.bytes), 'the same file gives the same IFC file');
    assert.ok(/FILE_SCHEMA\(\('IFC4X3_ADD2'\)\);/.test(text), 'IFC 4.3');
    assert.ok(!/author@example\.org/.test(text), 'the header\'s author is not copied');
    const guidOf = (u) => { const hex = u.replace(/-/g, ''); let bits = ''; for (const c of hex) bits += parseInt(c, 16).toString(2).padStart(4, '0'); const A = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$'; let out = A[parseInt(bits.slice(0, 2), 2)]; for (let i = 2; i < 128; i += 6) out += A[parseInt(bits.slice(i, i + 6), 2)]; return out; };
    assert.ok(text.includes("IFCWALL('" + guidOf(W) + "'"), 'the wall keeps its IFCX path as its GlobalId');
    assert.ok(text.includes("IFCPROJECT('" + guidOf(P) + "'") && /IFCSITE\(/.test(text) && /IFCBUILDING\(/.test(text) && /IFCBUILDINGSTOREY\(/.test(text), 'the spatial structure');
    assert.ok(new RegExp("IFCBUILDINGELEMENTPROXY\\('" + guidOf(K).replace(/\$/g, '\\$') + "',\\$,'Course',\\$,'IfcCourse',#\\d+,#\\d+,\\$,\\.USERDEFINED\\.\\)").test(text), 'a class the writer does not know is a proxy with the class as ObjectType');
    assert.ok(/IFCPROPERTYSET\('[^']{22}',\$,'Pset_WallCommon',\$,\(#\d+\)\)/.test(text) && text.includes("IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.T.),$)"), 'IFCX\'s IFC properties are the class\'s Pset_…Common');
    assert.ok(text.includes("IFCQUANTITYVOLUME('Volume',$,$,2.,$)"), 'the volume is a quantity');
    assert.ok(text.includes("IFCMATERIAL('CONCRETE',$,$)") && /IFCRELASSOCIATESMATERIAL\(/.test(text), 'the material is associated');
    assert.ok(text.includes("IFCCLASSIFICATIONREFERENCE('https://example.org/classes/NCB','NCB',$,") && /IFCRELASSOCIATESCLASSIFICATION\(/.test(text), 'the classification is a reference');
    assert.ok(/IFCTRIANGULATEDFACESET\(/.test(text) && /IFCSTYLEDITEM\(/.test(text), 'triangles with their colour');
    assert.equal(a.facts.elements, 2); assert.equal(a.facts.proxies, 1); assert.equal(a.facts.spatial, 3); assert.equal(a.facts.version, 'ifcx_alpha');
    // The app's own STEP reader and the geometry engine read it as any IFC file.
    const summary = await step.summary(a.bytes);
    assert.equal(summary.schema, 'IFC4X3_ADD2');
    assert.deepEqual(summary.elementTypes.map((x) => x.name).sort(), ['IfcBuildingElementProxy', 'IfcWall']);
    const drawn = await engine.meshes(a.bytes);
    const ids = drawn.stats.map((s) => s[0]);
    assert.equal(ids.length, 2, 'both elements are drawn');
    const wallId = Number((new RegExp("#(\\d+)=IFCWALL\\(").exec(text) || [])[1]);
    const wall = drawn.stats.find((s) => s[0] === wallId);
    assert.ok(wall && Math.abs(wall[2] - 2.0) < 1e-3, 'the wall\'s volume is 4 × 0.2 × 2.5 m: ' + (wall && wall[2]));
    const lo = wall[3]; const hi = wall[4];
    const height = Math.max(lo[1], hi[1]) - Math.min(lo[1], hi[1]);
    assert.ok(Math.abs(height - 2.5) < 1e-3, 'Z is up again: the wall stands 2.5 m high (' + height + ')');
    return 'ok';
  }, 60000);

  test('ifcx: a layer on top adds its properties to the IFC file', async (assert) => {
    if (!(await reader())) return NO_READER;
    const out = await ifcx.toIfc([{ name: 'house.ifcx', bytes: encode(JSON.stringify(house())) }, { name: 'fire.ifcx', bytes: encode(JSON.stringify(fireLayer())) }]);
    const text = decode(out.bytes);
    assert.ok(text.includes("IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('EI60'),$)"), 'the fire rating from the layer');
    assert.equal(out.facts.layers, 2);
    return 'ok';
  }, 60000);

  test('ifcx: Inhämta imports an .ifcx file as a model dataset with the IFCX file attached', async (assert) => {
    if (!(await reader())) return NO_READER;
    const importer = D.require('io/import');
    const files = D.require('data/dataset-files');
    const datasets = D.require('data/datasets');
    const file = new File([JSON.stringify(house())], 'house.ifcx', { type: 'application/json' });
    try {
      const meta = await importer.run(file, { format: 'model' }, null, 'Ifcxhus');
      created.push(meta.id);
      const handle = await datasets.ensureOpen(meta.id);
      assert.equal(handle.meta.kind, 'model');
      assert.equal(handle.meta.model.converted.from, 'ifcx');
      assert.equal(handle.meta.model.converted.file, 'house.ifcx');
      assert.equal(handle.meta.model.schema, 'IFC4X3_ADD2');
      const kept = await files.list(meta.id);
      assert.ok(kept.some((f) => f.kind === 'original' && f.name === 'house.ifc') && kept.some((f) => f.kind === 'bilaga' && f.name === 'house.ifcx'), JSON.stringify(kept.map((f) => [f.kind, f.name])));
      const facts = D.require('data/kinds').facts(handle.meta);
      assert.ok(facts.some((f) => f && f.value === D.t('ifcx.converted', { file: 'house.ifcx', version: 'ifcx_alpha' })), 'the facts say where the model comes from');
    } finally {
      for (const id of created.splice(0)) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  const WT = uuid(20); const VO = uuid(21); const FR = uuid(22); const W1 = uuid(23); const W2 = uuid(24);
  /** The house with two windows of one type, after buildingSMART's Hello Wall: the type has the void, hidden, and the frame. */
  function windowLayer() {
    const at = (x) => ({ transform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [x, 0, 1, 1]] });
    return { header: { id: 'dataspatium-tests/windows.ifcx', ifcxVersion: 'ifcx_alpha', dataVersion: '1.0.0', author: '', timestamp: '2026-12-17T00:00:00' }, imports: [{ uri: 'dataspatium-tests/house.ifcx' }], schemas: {}, data: [
      { path: WT, children: { Void: VO, Frame: FR }, attributes: Object.assign(cls('IfcWindow'), { 'bsi::ifc::prop::TypeName': 'F-01', 'bsi::ifc::prop::FireRating': 'E30' }) },
      { path: VO, attributes: { 'usd::usdgeom::mesh': box(0, 0, 0, 1, 0.2, 1), 'usd::usdgeom::visibility': { visibility: 'invisible' } } },
      { path: FR, attributes: { 'usd::usdgeom::mesh': box(0, 0.05, 0, 1, 0.15, 1) } },
      { path: W1, inherits: { windowType: WT }, attributes: Object.assign(cls('IfcWindow'), { 'usd::xformop': at(0.5) }) },
      { path: W2, inherits: { windowType: WT }, attributes: Object.assign(cls('IfcWindow'), { 'usd::xformop': at(2.5) }) },
      { path: W, children: { Window: W1, Window_001: W2 } },
    ] };
  }
  const file = (name, json) => new File([typeof json === 'string' ? json : JSON.stringify(json)], name, { type: 'application/json' });

  test('ifcx: a type inherited is the class\'s type object with its occurrences, and its void an opening in the wall that the window fills (P-254, P-255)', async (assert) => {
    if (!(await reader())) return NO_READER;
    const out = await ifcx.toIfc([{ name: 'house.ifcx', bytes: encode(JSON.stringify(house())) }, { name: 'windows.ifcx', bytes: encode(JSON.stringify(windowLayer())) }], { created: '2026-12-17T00:00:00' });
    const text = decode(out.bytes);
    const ref = (re) => (re.exec(text) || [])[1];
    const wall = ref(/#(\d+)=IFCWALL\(/); const type = ref(/#(\d+)=IFCWINDOWTYPE\('[^']{22}',\$,'F-01',/);
    const windows = Array.from(text.matchAll(/#(\d+)=IFCWINDOW\(/g), (m) => m[1]);
    assert.equal(windows.length, 2);
    assert.ok(type && new RegExp(`IFCRELDEFINESBYTYPE\\('[^']{22}',\\$,\\$,\\$,\\(#${windows[0]},#${windows[1]}\\),#${type}\\)`).test(text), 'one type, both windows of it');
    assert.ok(/IFCPROPERTYSET\('[^']{22}',\$,'Pset_WindowCommon',\$,\(#\d+\)\)/.test(text) && !text.includes("'TypeName'"), 'the type\'s own set, and its name on no window');
    const openings = Array.from(text.matchAll(/#(\d+)=IFCOPENINGELEMENT\(/g), (m) => m[1]);
    assert.equal(openings.length, 2);
    openings.forEach((o, i) => {
      assert.ok(new RegExp(`IFCRELVOIDSELEMENT\\('[^']{22}',\\$,\\$,\\$,#${wall},#${o}\\)`).test(text), 'voids the wall');
      assert.ok(new RegExp(`IFCRELFILLSELEMENT\\('[^']{22}',\\$,\\$,\\$,#${o},#${windows[i]}\\)`).test(text), 'filled by its window');
    });
    assert.ok(/IFCSHAPEREPRESENTATION\(#\d+,'Reference','Tessellation'/.test(text) && text.includes('(0.5,0.,1.)') && text.includes('(3.5,0.2,2.)'), 'its shape where it stands, outside the wall\'s body');
    assert.deepEqual([out.facts.types, out.facts.openings, out.facts.elements, out.facts.skipped.IfcWindowType], [1, 2, 4, undefined]);
    const rep = await step.validate(out.bytes);
    assert.deepEqual(rep.findings, [], 'valid: ' + JSON.stringify(rep.findings.slice(0, 5)));
    const drawn = await engine.meshes(out.bytes);
    const found = drawn.stats.find((x) => x[0] === Number(wall));
    assert.ok(found && Math.abs(found[2] - 2) < 1e-3, 'an IFCX mesh is drawn as it is, its holes are not cut twice: ' + (found && found[2]));
    return 'ok';
  }, 60000);

  test('ifcx: broken and hostile files are refused in words, without hanging', async (assert) => {
    if (!(await reader())) return NO_READER;
    const refused = async (json, re) => { let err = null; try { await ifcx.toIfc([{ name: 'x.ifcx', bytes: encode(json) }]); } catch (e) { err = e; } assert.ok(err && re.test(err.message), String(err && err.message)); };
    const of = (data) => JSON.stringify({ header: { ifcxVersion: 'ifcx_alpha' }, imports: [], schemas: {}, data });
    await refused('{"header":{"ifcxVersion":"ifcx_alpha"},"data":[', /x\.ifcx/);
    await refused('{"header":{"ifcxVersion":"ifcx_alpha"},"data":{}}', /data/);
    // 60 nodes, each holding the next twice: 2^60 places for the last.
    await refused(of(Array.from({ length: 60 }, (_x, i) => ({ path: 'n' + i, children: i < 59 ? { a: 'n' + (i + 1), b: 'n' + (i + 1) } : {} }))), /ways/);
    // Nodes that hold and inherit each other end somewhere.
    const loop = await ifcx.toIfc([{ name: 'loop.ifcx', bytes: encode(of([{ path: P, children: { S }, attributes: cls('IfcProject') }, { path: S, children: { P, W }, attributes: cls('IfcSite') }, { path: W, inherits: { wallType: K }, children: { W }, attributes: cls('IfcWall') }, { path: K, inherits: { wallType: W }, attributes: cls('IfcWall') }])) }]);
    assert.ok(/END-ISO-10303-21/.test(decode(loop.bytes)), 'a ring is read once round');
    return 'ok';
  }, 60000);

  test('ifcx: files chosen together are sorted into models with their layers in order (P-253)', async (assert) => {
    const layers = D.require('io/importers/ifcx-layers');
    const other = JSON.parse(JSON.stringify(house()).replace(/00000000-0000-4000/g, '00000000-1111-4000'));
    const nested = { header: { id: 'z', ifcxVersion: 'ifcx_alpha' }, data: [{ path: W1, attributes: { 'bsi::ifc::prop::FireRating': 'E60' } }] };
    const got = await layers.bundle([file('a-fire.ifcx', fireLayer()), file('b-nested.ifcx', nested), file('c-windows.ifcx', windowLayer()), file('house.ifcx', house()), file('other.ifcx', other), file('broken.ifcx', '{'), file('t.csv', 'a,b')]);
    assert.deepEqual(got.map((f) => layers.layersOf(f).map((x) => x.name)), [['t.csv'], ['house.ifcx', 'a-fire.ifcx', 'c-windows.ifcx', 'b-nested.ifcx'], ['other.ifcx'], ['broken.ifcx']], 'by project, a layer to the model it names, also by way of another layer');
    const reordered = ['house.ifcx', 'c-windows.ifcx', 'a-fire.ifcx', 'b-nested.ifcx'];
    assert.deepEqual(layers.layersOf(layers.moved(got[1], 1, 1)).map((x) => x.name), reordered);
    // The form: the layers in their order, moved with the arrows, or each on its own.
    let next = null; let apart = 0;
    const form = D.require('ui/import/ifcx-layers-form').create({ file: got[1], onChange: (f) => { next = f; }, onApart: () => { apart++; } });
    document.body.appendChild(form);
    try {
      assert.equal(form.querySelectorAll('li').length, 4);
      form.querySelector('[data-ifcx-layer-down="1"]').click();
      assert.deepEqual(layers.layersOf(next).map((x) => x.name), reordered);
      form.querySelector('[data-ifcx-layers-apart]').click();
      assert.equal(apart, 1);
      assert.equal(D.require('ui/import/ifcx-layers-form').create({ file: got[0], onChange() {}, onApart() {} }), null, 'nothing for one file');
    } finally { form.remove(); }
    if (!(await reader())) return NO_READER;
    const importer = D.require('io/import'); const datasets = D.require('data/datasets');
    const sorted = await importer.sortFiles([file('fire.ifcx', fireLayer()), file('house.ifcx', house())]);
    assert.equal(sorted.groups.length, 1, 'two files, one model');
    const meta = await importer.run(sorted.groups[0].files[0], { format: 'model' }, null, 'Ifcxlager');
    created.push(meta.id);
    try {
      assert.deepEqual([meta.model.converted.layers, meta.model.converted.files], [2, ['house.ifcx', 'fire.ifcx']]);
      const kept = await D.require('data/dataset-files').list(meta.id);
      assert.deepEqual(kept.filter((f) => f.kind === 'bilaga').map((f) => f.name).sort(), ['fire.ifcx', 'house.ifcx'], 'both kept');
      assert.ok(D.require('data/kinds').facts(meta).some((f) => f && f.value === D.t('ifcx.converted.layers', { files: 'house.ifcx, fire.ifcx', version: 'ifcx_alpha' })));
    } finally { for (const id of created.splice(0)) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('ifcx: a point cloud becomes a dataset of its own, beside the model or alone (P-256)', async (assert) => {
    const parts = D.require('engines/ifcx-parts');
    assert.equal(parts.lasOf([]), null);
    assert.equal(parts.lasOf([{ positions: Float32Array.from([1, 2, -3, NaN, 0, 0, 4, 5, -6]) }]).points, 2, 'a point without a place is left out');
    if (!(await reader())) return NO_READER;
    const importer = D.require('io/import'); const datasets = D.require('data/datasets');
    const CL = uuid(30);
    const cloud = { path: CL, attributes: { 'usd::xformop': { transform: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 2, 1]] }, 'points::array': { positions: [[0, 0, 0], [1, 0, 0], [0, 3, 0.5]], colors: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] } } };
    const scanned = house(); scanned.data[3].children.Cloud = CL; scanned.data.push(cloud);
    const alone = { header: { id: 'scan', ifcxVersion: 'ifcx_alpha' }, imports: [], schemas: {}, data: [cloud] };
    try {
      const meta = await importer.run(file('scan.ifcx', scanned), { format: 'model' }, null, 'Skannat hus');
      created.push(meta.id, ...(meta.also || []).map((x) => x.id));
      assert.ok(!meta.alsoFailed && meta.also.length === 1, String(meta.alsoFailed));
      const own = meta.also[0];
      assert.deepEqual([own.name, own.kind, own.model.format, own.model.points, meta.model.converted.points], [D.t('ifcx.cloud.name', { name: 'Skannat hus' }), 'model', 'las', 3, 3]);
      const b = own.model.bounds;
      assert.ok(Math.abs(b.min[2] - 2) < 1e-3 && Math.abs(b.max[1] - 3) < 1e-3 && Math.abs(b.max[2] - 2.5) < 1e-3, 'Z up, where the file has it: ' + JSON.stringify(b));
      const only = await importer.run(file('moln.ifcx', alone), { format: 'model' }, null, 'Moln');
      created.push(only.id);
      assert.deepEqual([only.name, only.model.format, only.model.points], ['Moln', 'las', 3], 'a file of points alone is a point cloud, no empty model');
    } finally { for (const id of created.splice(0)) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('ifcx: IFClite\'s validation finds the IFC file valid by all the schema\'s rules, without Python', async (assert) => {
    if (!(await reader())) return NO_READER;
    const out = await ifcx.toIfc([{ name: 'house.ifcx', bytes: encode(JSON.stringify(house())) }, { name: 'fire.ifcx', bytes: encode(JSON.stringify(fireLayer())) }], { created: '2026-12-17T00:00:00' });
    const rep = await step.validate(out.bytes);
    assert.ok(/^IFC4X3/.test(rep.schema), 'checked as IFC 4.3: ' + rep.schema);
    assert.deepEqual(rep.findings, [], 'no findings: ' + JSON.stringify(rep.findings.slice(0, 5)));
    assert.ok(rep.valid && rep.instances > 20, 'valid, ' + rep.instances + ' instances');
    return 'ok';
  }, 60000);

  test('ifcx: IfcOpenShell finds the IFC file valid, also by the schema\'s rules (with ?python=1 or Python cached)', async (assert) => {
    const catalog = D.require('engines/python/catalog');
    const wantReal = /[?&]python=1\b/.test(location.search);
    if (!wantReal && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    if (!(await reader())) return NO_READER;
    const importer = D.require('io/import');
    const datasets = D.require('data/datasets');
    const { bridge } = D.require('data/python-bridge');
    const meta = await importer.run(new File([JSON.stringify(house())], 'house.ifcx', { type: 'application/json' }), { format: 'model' }, null, 'Ifcxgiltig');
    try {
      await bridge.start();
      const t0 = performance.now();
      while (bridge.state === 'busy' && performance.now() - t0 < 120000) await new Promise((r) => setTimeout(r, 50));
      const found = await bridge.ifcTool(meta.id, 'validate', { express: true });
      assert.deepEqual(found.rows, [], 'no findings: ' + JSON.stringify(found.rows.slice(0, 5)));
      const tree = await bridge.ifcTool(meta.id, 'structure', {});
      assert.deepEqual(tree.rows.slice(0, 4).map((r) => r[2]), ['IfcProject', 'IfcSite', 'IfcBuilding', 'IfcBuildingStorey'], JSON.stringify(tree.rows.slice(0, 6)));
    } finally { await datasets.remove(meta.id).catch(() => {}); }
    return 'ok';
  }, 600000);
  test('ifcx: a removed element is gone though its node is still in a weaker layer, and a node\'s name is no property', async (assert) => {
    if (!(await reader())) return NO_READER;
    const base = house(); base.data.find((n) => n.path === W).attributes['bsi::ifc::prop::Name'] = 'Yttervägg';
    const without = Object.assign(fireLayer(), { data: [{ path: ST, children: { Course: null } }] });
    assert.deepEqual(D.require('engines/ifcx-parts').removedOf([base, without]).sort(), [K, KB].sort());
    const text = decode((await ifcx.toIfc([{ name: 'house.ifcx', bytes: encode(JSON.stringify(base)) }, { name: 'less.ifcx', bytes: encode(JSON.stringify(without)) }])).bytes);
    assert.ok(/IFCWALL\(/.test(text) && !text.includes("'IfcCourse'"), 'the course is gone, the wall stays');
    assert.ok(!text.includes("IFCPROPERTYSINGLEVALUE('Name'") && /IFCWALL\('[^']{22}',\$,'Ytterv/.test(text), 'the name is the wall\'s Name alone');
    return 'ok';
  }, 60000);

  /** A model read from the house and its windows, changed in its IFC file by `edit` (lines in, lines out). */
  async function changedModel(name, edit) {
    const importer = D.require('io/import'); const datasets = D.require('data/datasets'); const model = D.require('data/model');
    const sorted = await importer.sortFiles([file('house.ifcx', house()), file('windows.ifcx', windowLayer())]);
    const meta = await importer.run(sorted.groups[0].files[0], { format: 'model' }, null, name);
    created.push(meta.id);
    const was = await model.original(meta.id);
    const lines = edit(decode(was.bytes).split('\n'));
    await model.replaceOriginal({ engine: (await datasets.ensureOpen(meta.id)).engine, datasetId: meta.id }, encode(lines.join('\n')), was.name);
    return meta;
  }
  /** What a model says of each element, to compare two: shapes as their boxes. */
  const told = (m) => Array.from(m.nodes.values(), (n) => [n.cls, n.name, n.guid, (m.nodes.get(n.parent) || {}).name, n.material, n.classes.map((c) => c.code).join(), n.type,
    [n.props, n.quantities].map((sets) => Array.from(sets, ([s, p]) => Array.from(p, ([k, v]) => `${s}.${k}=${v}`)).flat().sort().join(';')).join('|'),
    n.pieces.map((p) => [0, 1, 2].map((i) => [Math.min(...p.points.map((q) => q[i])), Math.max(...p.points.map((q) => q[i]))].map((v) => (Math.round(v * 100) / 100 + 0).toFixed(2)).join('..')).join(' ')).sort().join(' + ')].join(' / ')).sort();

  test('ifcx: a model\'s changes are written as a layer that gives the model back on its files (P-257)', async (assert) => {
    if (!(await reader())) return NO_READER;
    const datasets = D.require('data/datasets'); const exporter = D.require('io/export'); const model = D.require('data/model');
    try {
      const meta = await changedModel('Ifcxändrat', (lines) => {
        const text = lines.join('\n'); let next = 90000; const more = []; const add = (s) => { more.push(`#${next}=${s};`); return '#' + next++; };
        const at = (re) => lines.findIndex((l) => re.test(l));
        // The wall is renamed, moved and turned, and gets a property of the common set and one of a set of its own.
        const w = at(/=IFCWALL\(/); const id = /^#(\d+)/.exec(lines[w])[1]; const place = /,(#\d+),#\d+,\$,/.exec(lines[w])[1];
        lines[w] = lines[w].replace(/^(#\d+=IFCWALL\('[^']+',\$,)(?:'[^']*'|\$)/, "$1'Norra'");
        const l = at(new RegExp(`^${place}=`)); const axis = add(`IFCAXIS2PLACEMENT3D(${add('IFCCARTESIANPOINT((10.,2.,0.))')},${add('IFCDIRECTION((0.,0.,1.))')},${add('IFCDIRECTION((0.,1.,0.))')})`);
        lines[l] = lines[l].replace(/#\d+\);$/, axis + ');');
        const set = (n, name, prop) => add(`IFCRELDEFINESBYPROPERTIES('0Own00000000000000Rel${n}',$,$,$,(#${id}),${add(`IFCPROPERTYSET('0Own00000000000000Set${n}',$,'${name}',$,(${add(prop)}))`)})`);
        set(1, 'Pset_WallCommon', "IFCPROPERTYSINGLEVALUE('LoadBearing',$,IFCBOOLEAN(.T.),$)"); set(2, 'Egen', "IFCPROPERTYSINGLEVALUE('Anteckning',$,IFCLABEL('prov'),$)");
        // The course is taken away, and a proxy with a pyramid is new in the storey.
        const c = at(/IFCBUILDINGELEMENTPROXY\(/); const old = /^(#\d+)=/.exec(lines[c])[1]; const body = /^(#\d+)=IFCGEOMETRICREPRESENTATIONSUBCONTEXT/m.exec(text)[1];
        const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${body},'Body','Tessellation',(${add(`IFCTRIANGULATEDFACESET(${add('IFCCARTESIANPOINTLIST3D(((5.,5.,0.),(6.,5.,0.),(5.,6.,0.),(5.,5.,1.)),$)')},$,$,((1,3,2),(1,2,4),(2,3,4),(3,1,4)),$)`)}))`)}))`);
        const fresh = add(`IFCBUILDINGELEMENTPROXY('0New000000000000000New',$,'Ny',$,$,$,${shape},$,.NOTDEFINED.)`);
        lines[c] = '';
        for (let i = 0; i < lines.length; i++) if (/=IFCREL/.test(lines[i])) lines[i] = lines[i].replace(new RegExp(`${old}(?=[,)])`, 'g'), fresh);
        lines.splice(lines.lastIndexOf('ENDSEC;'), 0, ...more);
        return lines;
      });
      assert.ok(exporter.formatsFor(await datasets.get(meta.id)).some((f) => f.id === 'model-ifcx-changes') && !exporter.formatsFor({ kind: 'model', model: { format: 'ifc' } }).some((f) => f.id === 'model-ifcx-changes'), 'offered for a model from IFCX only');
      const made = await exporter.exportDataset(meta.id, 'model-ifcx-changes');
      assert.ok(/\.ifcx$/.test(made.filename), made.filename);
      const layer = JSON.parse(await made.blob.text());
      assert.deepEqual([layer.header.ifcxVersion, layer.header.author], ['ifcx_alpha', '']);
      assert.deepEqual(layer.imports.slice(0, 2).map((x) => x.uri), ['dataspatium-tests/house.ifcx', 'dataspatium-tests/windows.ifcx'], 'it says what it goes on top of');
      const wall = layer.data.find((n) => n.path === W);
      assert.equal(wall.attributes['bsi::ifc::prop::Name'], 'Norra');
      assert.equal(wall.attributes['bsi::ifc::prop::LoadBearing'], true); assert.equal(wall.attributes['bsi::ifc::v5a::Egen::Anteckning'], 'prov');
      assert.ok(wall.attributes['usd::xformop'] && !layer.data.some((n) => n.path === WB), 'moved by its matrix, its mesh not written again');
      assert.ok(!('bsi::ifc::prop::IsExternal' in wall.attributes), 'what is the same is not in it');
      assert.equal(layer.data.find((n) => n.path === ST).children.Course, null, 'the removed one is null where it hung');
      assert.deepEqual(layer.schemas['bsi::ifc::prop::LoadBearing'], { value: { dataType: 'Boolean' } });
      // On its files it is the model as it is now.
      const out = D.require('io/exporters/ifcx');
      const whole = await ifcx.toIfc([house(), windowLayer(), layer].map((j, i) => ({ name: `${i}.ifcx`, bytes: encode(JSON.stringify(j)) })), { name: 'house.ifc' });
      assert.deepEqual(told(await out.read(whole.bytes)), told(await out.read((await model.original(meta.id)).bytes)));
      // Without changes there is nothing to write.
      const same = await changedModel('Ifcxlika', (lines) => lines);
      let err = null; try { await exporter.exportDataset(same.id, 'model-ifcx-changes'); } catch (e) { err = e; }
      assert.equal(err && err.message, D.t('ifcx.out.same'));
    } finally { for (const id of created.splice(0)) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 120000);

  /** A layer with a grid in the storey, turned a quarter and moved: A and B along its x, 2 across, R an arc, and X with bends that are no circle. */
  function gridLayer() {
    const curve = (...points) => ({ attributes: { 'usd::usdgeom::basiscurves': { points } } });
    const bow = Array.from({ length: 10 }, (_x, i) => { const a = i * Math.PI / 18; return [5 * Math.cos(a), 5 * Math.sin(a), 0]; });
    return { header: { id: 'dataspatium-tests/grid.ifcx', ifcxVersion: 'ifcx_alpha', dataVersion: '1.0.0', author: '', timestamp: '2026-12-23T00:00:00' }, imports: [], schemas: {}, data: [
      { path: ST, children: { Stomme: uuid(60), Lone: uuid(70) } },
      { path: uuid(60), children: { A: uuid(61), B: uuid(62), 2: uuid(63), R: uuid(64), X: uuid(65) }, attributes: Object.assign(cls('IfcGrid'), { 'usd::xformop': { transform: [[0, 1, 0, 0], [-1, 0, 0, 0], [0, 0, 1, 0], [10, 0, 3, 1]] } }) },
      Object.assign({ path: uuid(61) }, curve([0, 0, 0], [8, 0, 0])), Object.assign({ path: uuid(62) }, curve([0, 5, 0], [8, 5, 0])), Object.assign({ path: uuid(63) }, curve([1, -1, 0], [1, 6, 0])),
      Object.assign({ path: uuid(64) }, curve(...bow)), Object.assign({ path: uuid(65) }, curve([0, 0, 0], [1, 3, 0], [2, -2, 0], [9, 1, 0])),
      // One with axes one way only: IFC has no grid for it.
      { path: uuid(70), children: { A: uuid(71) }, attributes: cls('IfcGrid') }, Object.assign({ path: uuid(71) }, curve([0, 0, 0], [8, 0, 0])),
    ] };
  }

  test('ifcx: a grid\'s curves are an IfcGrid\'s axes by their tags, straight and circular, and go out as curves again (P-252)', async (assert) => {
    if (!(await reader())) return NO_READER;
    const sources = [{ name: 'house.ifcx', bytes: encode(JSON.stringify(house())) }, { name: 'grid.ifcx', bytes: encode(JSON.stringify(gridLayer())) }];
    const out = await ifcx.toIfc(sources, { created: '2026-12-23T00:00:00' });
    assert.equal(out.facts.grids, 1); assert.deepEqual(out.facts.skipped, { IfcGrid: 1, IfcMaterial: 1 }, 'the one that IFC cannot hold is said to be left out');
    const rep = await step.validate(out.bytes); assert.deepEqual(rep.findings, [], 'valid: ' + JSON.stringify(rep.findings.slice(0, 5)));
    const brief = (g) => [g.name, g.tag, g.dir, g.arc ? [g.arc.center, g.arc.radius] : g.pts.map((p) => p.map((v) => Math.round(v * 1e3) / 1e3 + 0))];
    const grids = (await step.plan(out.bytes)).storeys[0].grids; const said = grids.map(brief);
    assert.deepEqual(said, [['Stomme', '2', 'u', [[11, 1], [4, 1]]], ['Stomme', 'A', 'v', [[10, 0], [10, 8]]], ['Stomme', 'B', 'v', [[5, 0], [5, 8]]], ['Stomme', 'R', 'v', [[10, 0], 5]]]);
    // Written as IFCX and read back it is the same.
    const io = D.require('io/exporters/ifcx'); const made = await io.divided(await io.read(out.bytes, { grids: true }), () => 'A');
    const files = [];
    for (const w of [made.base, ...made.layers.values()]) files.push({ name: `${files.length}.ifcx`, bytes: new Uint8Array(await (await w.file(String(files.length), [], '2026-12-23T00:00:00')).arrayBuffer()) });
    const back = (await step.plan((await ifcx.toIfc(files)).bytes)).storeys[0].grids;
    assert.deepEqual(back.map((g) => g.guid), grids.map((g) => g.guid)); assert.deepEqual(back.slice(0, 3).map(brief), said.slice(0, 3));
    const arc = back[3].arc; assert.ok(Math.hypot(arc.center[0] - 10, arc.center[1]) < 1e-3 && Math.abs(arc.radius - 5) < 1e-3 && back[3].dir === 'v', JSON.stringify(arc));
    return 'ok';
  }, 60000);

  test('ifcx: a model as a base and a layer per discipline or party reads back as one model (P-88)', async (assert) => {
    if (!(await reader())) return NO_READER;
    const importer = D.require('io/import'); const datasets = D.require('data/datasets'); const exporter = D.require('io/export'); const model = D.require('data/model');
    const zip = D.require('platform/storage/zip'); const layers = D.require('io/importers/ifcx-layers'); const out = D.require('io/exporters/ifcx');
    const meta = await importer.run(D.require('tests/fixtures/ifc').ifcFile(), { format: 'model' }, null, 'Ifcxdelat');
    created.push(meta.id);
    try {
      const made = await exporter.exportDataset(meta.id, 'model-ifcx-layers');
      const entries = await zip.readZip(made.blob); const names = Object.keys(entries);
      assert.ok(names.length >= 2 && names.includes(`Ifcxdelat - ${D.t('ifcx.out.base')}.ifcx`) && names.includes(`Ifcxdelat - ${D.t('clash.discipline.arc')}.ifcx`), names.join(', '));
      const got = await layers.bundle(names.sort().reverse().map((n) => file(n, decode(entries[n]))));
      assert.equal(got.length, 1, 'chosen together they are one model');
      const files = await Promise.all(layers.layersOf(got[0]).map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
      assert.ok(files[0].name.includes(D.t('ifcx.out.base')), 'the base first');
      const back = await out.read((await ifcx.toIfc(files)).bytes); const was = await out.read((await model.original(meta.id)).bytes);
      const brief = (m) => told(m).map((s) => s.split(' / ')).map((p) => [p[0], p[1], p[2], p[3], p[8]].join(' / '));
      assert.deepEqual(brief(back), brief(was), 'the same elements at the same places');
      const wall = Array.from(back.nodes.values()).find((n) => n.cls === 'IfcWall'); const old = was.nodes.get(wall.guid);
      assert.equal(wall.material, old.material); assert.equal(wall.props.get('Pset_WallCommon').get('FireRating'), 'EI60');
      // One layer per party when the model says who answers.
      const read = await out.divided(was, (n) => (n.cls === 'IfcWall' ? 'A' : 'B'));
      assert.deepEqual(Array.from(read.layers.keys()).sort(), ['A', 'B']);
    } finally { for (const id of created.splice(0)) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 120000);
})();

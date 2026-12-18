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
  /** The reader from the checkout, put in memory as the component would be; with `?ifcx=pages` from Pages after consent instead. */
  async function reader() {
    if (/[?&]ifcx=pages\b/.test(location.search)) { await ifcx.prepare(); return; }
    if (D.assets.peek(ifcx.NAME)) return;
    const c = D.assets.component(ifcx.NAME);
    await D.assets.loadVendorScript(c.file);
    await D.assets.loadText(ifcx.NAME);
  }

  test('ifcx: the reader is a component from the app\'s own Pages address, pinned by SHA-256, and read without running it', async (assert) => {
    const c = D.assets.component(ifcx.NAME);
    assert.ok(c && /^[0-9a-f]{64}$/.test(c.sha256) && c.size > 1e6, 'the manifest pins the reader');
    assert.equal(c.file, 'vendor/ifc-lite-ifcx/ifcx-' + c.sha256.slice(0, 16) + '.js', 'the file is named by its digest, so every version stays on Pages');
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

  test('ifcx: an IFCX file becomes an IFC 4.3 file on IFC\'s places, the same each time, and draws with its volume', async (assert) => {
    await reader();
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
    await reader();
    const out = await ifcx.toIfc([{ name: 'house.ifcx', bytes: encode(JSON.stringify(house())) }, { name: 'fire.ifcx', bytes: encode(JSON.stringify(fireLayer())) }]);
    const text = decode(out.bytes);
    assert.ok(text.includes("IFCPROPERTYSINGLEVALUE('FireRating',$,IFCLABEL('EI60'),$)"), 'the fire rating from the layer');
    assert.equal(out.facts.layers, 2);
    return 'ok';
  }, 60000);

  test('ifcx: Inhämta imports an .ifcx file as a model dataset with the IFCX file attached', async (assert) => {
    await reader();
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

  test('ifcx: IFClite\'s validation finds the IFC file valid by all the schema\'s rules, without Python', async (assert) => {
    await reader();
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
    await reader();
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
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Pictures and face colours of an IFC file in the 3D view (data/ifc-surfaces, data/model-surfaces, ui/bearbeta/surface-pictures): those
 * in the file at once, a picture that is a file only from the model's folder or ZIP or the person's own choice, and never from the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixture = D.require('tests/surface-fixture');
  const r2 = (v) => Math.round(v * 100) / 100;
  const bytesOf = (text) => new TextEncoder().encode(text);
  const png = () => Uint8Array.from(atob(fixture.PNG), (c) => c.charCodeAt(0));
  const load = async () => { await D.ensure(['import', 'draw', 'bearbeta']); return { surfaces: D.require('data/model-surfaces'), draw: D.require('viz/model-draw'), files: D.require('data/dataset-files') }; };
  /** Each element's triangles by colour or picture, by name: 'colour r,g,b,a' or the picture's type. */
  async function shown(id, meshes) {
    const names = new Map((await D.require('data/model').rowsOf(id, 'select id, namn from data')).map((r) => [Number(r.id), String(r.namn)])); const out = {};
    for (const [el, list] of meshes.byElement) {
      const o = out[names.get(el) || el] = {};
      for (let i = 0; i < list.length; i += 3) { const b = meshes.batches[list[i]]; const key = b.texture ? b.texture.picture.type : b.color.map(r2).join(); o[key] = (o[key] || 0) + list[i + 2] / 3; }
    }
    return out;
  }
  const PLAIN = '0.2,0.4,0.6,1'; const RED = '1,0,0,1'; const BLUE = '0,0,1,1';

  test('model surfaces: the pictures in the file and the colours of faces are laid on the engine\'s triangles, and a picture beside it is asked for', async (assert) => {
    const { draw, surfaces } = await load(); const importer = D.require('io/import'); const made = []; const consent = D.require('platform/consent'); let asked = 0;
    consent.setAsker(async () => { asked++; return 'denied'; });
    try {
      // An address on a server is the name of a file, nothing more; a picture of 300 kB in the file is read whole.
      const meta = await importer.run(new File([fixture.ifc({ url: 'https://example.org/tex/brick%20wall.png?x=1', pad: 300000 })], 'ytor.ifc'), { format: 'model' }, null, 'Ytor');
      made.push(meta.id);
      const m = await draw.meshesOf(meta.id);
      const got = await shown(meta.id, m);
      assert.deepEqual(got.Blob, { 'image/png': 2 }); assert.deepEqual(got.Pixels, { rgba: 2 }); assert.deepEqual(got.Image, { [PLAIN]: 2 }, 'its own colour until the file is there');
      assert.deepEqual(got.Generated, { [PLAIN]: 2 }); assert.deepEqual(got['Colour map'], { '1,0,0,0.5': 1, '0,0,1,0.5': 1 });
      assert.deepEqual([got.Polygons, got.Shared], [{ [RED]: 2, [BLUE]: 2 }, { [RED]: 1, [BLUE]: 1 }]);
      assert.deepEqual(got.Brep, { [PLAIN]: 10, [RED]: 2 }, 'the styled face alone');
      const tex = m.batches.filter((b) => b.texture);
      assert.deepEqual(tex.map((b) => [b.texture.wrapS, b.uv.length, b.elems.length * 2]), [[33071, 12, 12], [10497, 12, 12]]);
      assert.equal(tex.find((b) => b.texture.picture.type === 'image/png').texture.picture.bytes.length, png().length + 300000);
      const px = tex.find((b) => b.texture.picture.type === 'rgba').texture.picture;
      assert.deepEqual(Array.from(px.bytes.slice(0, 4)), [0, 0, 255, 255], 'the rows from the lowest, as X3D');
      // The upper left corner of the square has the picture's upper left corner.
      const b = tex[0]; const top = Math.max(...Array.from(b.positions).filter((_v, i) => i % 3 === 1)); const leftX = Math.min(...Array.from(b.positions).filter((_v, i) => i % 3 === 0));
      for (let i = 0; i < b.uv.length / 2; i++) assert.deepEqual([r2(b.uv[i * 2]), r2(b.uv[i * 2 + 1])], [Math.abs(b.positions[i * 3] - leftX) < 0.01 ? 0 : 1, Math.abs(b.positions[i * 3 + 1] - top) < 0.01 ? 0 : 1]);
      assert.deepEqual(m.surfaces.pictures.map((p) => [p.name, p.ids.length, p.found]), [['', 1, true], ['', 1, true], ['brick wall.png', 1, false]]);
      assert.deepEqual([m.surfaces.unread, asked], [1, 0], 'the generator gives no coordinates, and nothing was asked of the net');
      // Pointed out by the person: kept with the model and drawn.
      const form = D.require('ui/bearbeta/surface-pictures');
      assert.equal(await form.take(meta.id, ['brick wall.png'], [new File(['x'], 'anteckning.txt')]), 0, 'no picture');
      assert.equal(await form.take(meta.id, ['brick wall.png'], [new File([png()], 'Annat namn.PNG', { type: 'image/png' })]), 1, 'the one missing, whatever the file is called');
      const again = await draw.meshesOf(meta.id);
      assert.deepEqual((await shown(meta.id, again)).Image, { 'image/png': 2 });
      assert.ok(again.surfaces.pictures.every((p) => p.found));
      const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:0;top:0;width:240px;height:160px'; document.body.appendChild(box); let hd = null;
      try {
        hd = await draw.render(box, { datasetId: meta.id }, { preserve: true, width: 240, height: 160, pixelRatio: 1 });
        assert.equal(box.querySelector('canvas[data-model-textures]').getAttribute('data-model-textures'), '3');
      } finally { if (hd) hd.destroy(); box.remove(); }
      return 'ok';
    } finally { consent.setAsker(null); for (const id of made) await D.require('data/datasets').remove(id).catch(() => null); }
  }, 120000);

  test('model surfaces: a picture in the model\'s ZIP or folder comes with it, one beside another file does not', async (assert) => {
    const { files, surfaces } = await load(); const importer = D.require('io/import'); const made = [];
    try {
      const packed = await D.require('platform/storage/zip').createZip({ 'modell.ifc': bytesOf(fixture.ifc()), 'textures/Brick wall.png': png(), 'textures/other.png': png() });
      const zipped = await importer.run(new File([packed], 'ytor.ifczip'), { format: 'model' }, null, 'Zip'); made.push(zipped.id);
      assert.deepEqual((await files.list(zipped.id, surfaces.KIND)).map((f) => f.name), ['brick wall.png'], 'the one it names');
      const at = (file, path) => { Object.defineProperty(file, 'dmPath', { value: path }); return file; };
      const pipeline = D.require('io/import-pipeline');
      const ifc = at(new File([fixture.ifc()], 'a.ifc'), 'mapp/a/a.ifc');
      const sorted = await pipeline.sortFiles([ifc, at(new File([png()], 'brick wall.png', { type: 'image/png' }), 'mapp/a/textures/brick wall.png'), at(new File([png()], 'brick wall.png', { type: 'image/png' }), 'mapp/b/brick wall.png')]);
      assert.deepEqual(/** @type {any} */ (ifc).dmPictures.map((f) => f.dmPath), ['mapp/a/textures/brick wall.png'], 'its own folder and those below');
      const model = sorted.groups.filter((g) => g.importer === 'model'); assert.equal(model.length, 1);
      assert.deepEqual(sorted.groups.filter((g) => g.collection).map((g) => g.files.map((f) => f.dmPath)), [['mapp/b/brick wall.png']], 'the model\'s picture is no image of its own, the other is');
      const [out] = await pipeline.runSorted(model); assert.deepEqual(out.meta.alsoPictures, ['brick wall.png'], 'which is said'); made.push(out.meta.id);
      assert.deepEqual((await files.list(out.meta.id, surfaces.KIND)).map((f) => f.name), ['brick wall.png']);
      return 'ok';
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => null); }
  }, 120000);

  test('model surfaces: a file without pictures and coloured faces is not read once more', async (assert) => {
    const { surfaces } = await load(); const plain = D.require('tests/fixtures/small-ifc').start({ name: 'a.ifc', storeys: ['Plan 1'] }); plain.add(`IFCWALL('${plain.G()}',$,'Vägg',$,$,#${plain.place()},#${plain.box(4, 0.2, 3)},$,.SOLIDWALL.)`);
    const bytes = new Uint8Array(await plain.file().arrayBuffer());
    assert.equal(await surfaces.mayHave(bytes), false); assert.equal(await surfaces.mayHave(bytesOf(fixture.ifc())), true); assert.equal(await surfaces.mayHave(bytesOf(fixture.old())), true, 'an IFC2X3 annotation surface');
    const styled = '#1=IFCFACE((#9));\n#2=IFCFACETEDBREP(#8);\n#3=IFCSTYLEDITEM(#2,(#7),$);\n';
    assert.equal(await surfaces.mayHave(bytesOf(styled)), false, 'a whole body has the style');
    assert.equal(await surfaces.mayHave(bytesOf(styled + '#4 = IFCSTYLEDITEM( #1,(#7),$);')), true, 'a face has it');
    for (let piece = 1; piece < 60; piece += 7) assert.equal(await surfaces.mayHave(bytesOf(' '.repeat(piece) + '#4=IFCSTYLEDITEM(#1,(#7),$);\n#1=IFCFACE((#9));'), piece), true, 'over the edge of a piece of ' + piece);
    const create = D.workers.create; const made = []; const mesh = { batches: [], ranges: new Uint32Array(0) };
    D.workers.create = (o) => { made.push(o.namespace); return create(o); };
    try { assert.equal(await surfaces.meshed(bytes, null, async () => mesh), mesh); assert.deepEqual(made, []); await surfaces.meshed(bytesOf(fixture.ifc()), null, async () => mesh); assert.deepEqual(made, ['ifc-surfaces']); } finally { D.workers.create = create; }
    return 'ok';
  }, 60000);

  test('model surfaces: a colour map with one colour is laid only where the engine has not drawn that colour (P-2457)', async (assert) => {
    const { surfaces } = await load(); const ifc = D.require('engines/ifc');
    /** The fixture with one colour in each map: the styled square's as given, the two without a style blue. @param {string} colour @param {string} [clear] */
    const textOf = (colour, clear = '$') => fixture.ifc().replace(/(IFCINDEXEDCOLOURMAP\(#\d+,)([^,]+)(,#(\d+)),\(1,2\)\)/g, (_all, head, _clear, list) => `${head}${clear}${list},(2,2))`).replace(/IFCCOLOURRGBLIST\(\(\(1\.,0\.,0\.\),\(0\.,0\.,1\.\)\)\)/, `IFCCOLOURRGBLIST(((1.,0.,0.),(${colour})))`);
    const idOf = (/** @type {string} */ text, /** @type {string} */ name) => Number((new RegExp(`#(\\d+)=IFCBUILDINGELEMENTPROXY\\('[^']*',\\$,'${name}'`).exec(text) || [])[1]);
    const drawn = (/** @type {any} */ m, /** @type {number} */ id) => { const out = []; for (let i = 0; i < m.ranges.length; i += 4) if (m.ranges[i] === id) out.push(m.batches[m.ranges[i + 1]].color.map(r2).join() + ' x' + m.ranges[i + 3] / 3); return out; };
    const same = textOf('0.2,0.4,0.6'); const got = await surfaces.read(bytesOf(same)); const ids = got.elements.map((/** @type {any} */ e) => e.id);
    assert.ok(!ids.includes(idOf(same, 'Colour map')) && ids.includes(idOf(same, 'Polygons')) && ids.includes(idOf(same, 'Shared')), 'the map that says what the style says is not laid');
    // Told apart: a body in one colour by its map alone is named with its colour, and its faces are read only when asked for.
    const apart = await surfaces.read(bytesOf(same), []); const one = idOf(same, 'Polygons'); const two = idOf(same, 'Shared');
    assert.deepEqual(apart.whole.map((/** @type {any} */ x) => [x[0], x[1].join()]).sort(), [[one, BLUE], [two, BLUE]].sort()); assert.ok(!apart.elements.some((/** @type {any} */ e) => e.id === one || e.id === two), 'without their faces');
    const some = await surfaces.read(bytesOf(same), [one]); assert.deepEqual([some.whole.length, some.elements.find((/** @type {any} */ e) => e.id === one).look.length], [1, 2]);
    const other = await surfaces.read(bytesOf(textOf('0.2,0.4,0.5'))); const clear = await surfaces.read(bytesOf(textOf('0.2,0.4,0.6', '0.5')));
    for (const x of [other, clear]) assert.ok(x.elements.some((/** @type {any} */ e) => e.id === idOf(same, 'Colour map')), 'another colour, and another opacity, is');
    const had = await ifc.engine();
    try {
      // A material's colour gives way to the map's.
      const painted = same.replace('ENDSEC;\nEND-ISO', `#9001=IFCCOLOURRGB($,0.,1.,0.);\n#9002=IFCSURFACESTYLESHADING(#9001,$);\n#9003=IFCSURFACESTYLE('M',.BOTH.,(#9002));\n#9004=IFCSTYLEDITEM($,(#9003),$);\n#9005=IFCSTYLEDREPRESENTATION(#9,'Style','Material',(#9004));\n#9006=IFCMATERIAL('Grön',$,$);\n#9007=IFCMATERIALDEFINITIONREPRESENTATION($,$,(#9005),#9006);\n#9008=IFCRELASSOCIATESMATERIAL('0SurfaceFixture0000700',$,$,$,(#${one}),#9006);\nENDSEC;\nEND-ISO`); assert.ok(painted.length > same.length);
      for (const name of ['ifclite', 'web-ifc']) {
        await ifc.setEngine(name); assert.deepEqual(drawn(await surfaces.meshed(bytesOf(painted), null, (b) => ifc.meshes(b)), one), [BLUE + ' x4'], name + ', with a coloured material');
        await ifc.setEngine(name); let raw = /** @type {any} */ (null); let before = /** @type {any[]} */ ([]);
        const m = await surfaces.meshed(bytesOf(same), null, async (b) => { raw = await ifc.meshes(b); before = raw.batches.slice(); return raw; });
        assert.deepEqual(['Colour map', 'Polygons', 'Shared'].map((n) => drawn(m, idOf(same, n))), [[PLAIN + ' x2'], [BLUE + ' x4'], [BLUE + ' x2']], name);
        const kept = before.filter((b) => b.color.map(r2).join() === BLUE); assert.equal(kept.length > 0 && kept.every((b) => m.batches.includes(b)), name === 'ifclite', name + ': the engine\'s own triangles stay where it knows the map');
      }
    } finally { await ifc.setEngine(had); }
    return 'ok';
  }, 60000);

  test('model surfaces: the face under a point is found among 80 000 fine ones close together (P-2457)', async (assert) => {
    const { surfaces } = await load(); const N = 200; const size = 0.06 / N; const points = []; const loops = []; const faces = []; const look = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (const t of [[[0, 0], [1, 0], [1, 1]], [[0, 0], [1, 1], [0, 1]]]) { faces.push(loops.length); loops.push(points.length / 3); look.push(look.length % 7); for (const [a, b] of t) points.push((i + a) * size, (j + b) * size, 0); }
    faces.push(loops.length); loops.push(points.length / 3); const t0 = performance.now();
    const find = await surfaces.finder({ points: new Float64Array(points), loops: new Uint32Array(loops), faces: new Uint32Array(faces), look: new Uint32Array(look) }); let wrong = 0;
    for (let i = 0; i < look.length; i++) { const at = [0, 1, 2].map((k) => (points[i * 9 + k] + points[i * 9 + 3 + k] + points[i * 9 + 6 + k]) / 3); if (find.faceAt(at, [0, 0, 1], 0.002) !== i) wrong++; }
    const ms = Math.round(performance.now() - t0); assert.equal(wrong, 0); assert.ok(ms < 20000, ms + ' ms'); return `${look.length} faces in ${ms} ms`;
  }, 60000);

  test('model surfaces: a photo on a surface is kept without where it was taken, and the review before sharing names it and can leave it out', async (assert) => {
    const { files, surfaces } = await load(); await D.ensure(['dela']); const share = D.require('data/share-scan'); const exif = D.require('data/exif'); const datasets = D.require('data/datasets'); const made = [];
    try {
      const c = document.createElement('canvas'); c.width = c.height = 8; c.getContext('2d').fillRect(0, 0, 8, 8);
      const jpeg = new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg'))).arrayBuffer());
      const photo = exif.insertApp1(jpeg, exif.buildApp1({ lat: 59.5, lon: 17.5 })); assert.ok(photo.length > jpeg.length && exif.parse(photo).lat);
      const meta = await D.require('io/import').run(new File([fixture.ifc()], 'ytor.ifc'), { format: 'model' }, null, 'Foto'); made.push(meta.id);
      const part = async () => (await share.inspect(meta.id)).parts.find((p) => p.id === 'surfaces');
      assert.equal(await part(), undefined, 'nothing beside the file');
      assert.equal(await surfaces.keep(meta.id, [{ name: 'brick wall.png', bytes: photo }]), 1);
      const kept = await files.read(meta.id, 'brick wall.png', surfaces.KIND);
      assert.ok(kept.bytes.length < photo.length && !(exif.parse(kept.bytes) || {}).lat, 'no position');
      const p = await part(); assert.deepEqual([p.count, p.names, p.choices, p.start], [1, ['brick wall.png'], ['keep', 'remove'], 'keep']);
      assert.ok(share.changes({ surfaces: true }));
      const copy = async (tr) => { const x = await datasets.importBytes(await share.copy(meta.id, tr), { name: 'Kopia' }, { quiet: true }); made.push(x.id); return [(await files.list(x.id, surfaces.KIND)).length, (await files.list(x.id, 'original')).length]; };
      assert.deepEqual([await copy({ surfaces: true }), await copy({})], [[0, 1], [1, 1]], 'left out, or along; the model\'s file stays');
      return 'ok';
    } finally { for (const id of made) await datasets.remove(id).catch(() => null); }
  }, 60000);

  test('model surfaces: the picture of IFC 4.3\'s polygons is laid by each face\'s own corners, evenly or in triangles', async (assert) => {
    const { surfaces } = await load();
    const got = await surfaces.read(bytesOf(fixture.ifc({ polygon: true }))); const el = got.elements[got.elements.length - 1];
    assert.deepEqual([got.unread, Array.from(el.loops)], [1, [0, 4, 7, 10]], 'the square whole, the uneven one as two triangles');
    assert.deepEqual(Array.from(el.uv.slice(0, 12), r2), [0, 1, 1, 1, 1, 0, 0, 1, 1, 1, 0.5, 0], 'v counted from the top');
    return 'ok';
  }, 60000);

  test('model surfaces: a picture of an IFC2X3 file is laid by its annotation surface', async (assert) => {
    const { draw, surfaces } = await load();
    assert.deepEqual(await surfaces.names(bytesOf(fixture.old('a%20b.png'))), ['a%20b.png']);
    const got = await surfaces.read(bytesOf(fixture.old()));
    assert.deepEqual([got.unread, got.elements.length, Array.from(got.elements[0].uv, r2), got.looks[0].wrapT], [0, 1, [0, 1, 1, 1, 1, 0], 33071], 'the front alone, and the relief is no colour');
    const id = (await D.require('io/import').run(new File([fixture.old()], 'old.ifc'), { format: 'model' }, null, 'Ytor 2X3')).id;
    try { assert.deepEqual((await shown(id, await draw.meshesOf(id)))['Old box'], { [PLAIN]: 10, rgba: 2 }); } finally { await D.require('data/datasets').remove(id).catch(() => null); }
    return 'ok';
  }, 120000);

  test('model surfaces: IFCZIP takes the pictures along where the file points, the plain file says that they are left out', async (assert) => {
    const { files, surfaces } = await load(); await D.ensure(['forms', 'share']); const importer = D.require('io/import'); const exporter = D.require('io/export'); const zip = D.require('platform/storage/zip'); const made = [];
    try {
      const packed = await zip.createZip({ 'modell.ifc': bytesOf(fixture.ifc()), 'textures/brick wall.png': png() });
      const ds = await importer.run(new File([packed], 'ytor.ifczip'), { format: 'model' }, null, 'Ytor ut'); made.push(ds.id);
      const out = await exporter.exportDataset(ds.id, 'model-ifczip'); assert.ok(/\.ifczip$/.test(out.filename), out.filename);
      const inside = await zip.readZip(new Uint8Array(await out.blob.arrayBuffer())); const ifc = Object.keys(inside).find((n) => /\.ifc$/.test(n)) || '';
      assert.deepEqual(Object.keys(inside).filter((n) => n !== ifc), ['textures/brick wall.png']);
      assert.deepEqual([inside[ifc].length, (await surfaces.names(inside[ifc]))[0]], [bytesOf(fixture.ifc()).length, 'textures/brick%20wall.png'], 'the address holds as it is');
      const back = await importer.run(new File([out.blob], out.filename), { format: 'model' }, null, 'Ytor in'); made.push(back.id);
      assert.deepEqual((await files.list(back.id, surfaces.KIND)).map((f) => f.name), ['brick wall.png']);
      // An address on a server, a drive or a folder above is written anew in the copy.
      for (const url of ['https://example.org/tex/brick%20wall.png?x=1', '../brick wall.png']) {
        const one = await zip.readZip(new Uint8Array(await (await surfaces.packed('m.ifc', bytesOf(fixture.ifc({ url })), new Map([['brick wall.png', { bytes: png() }]]))).arrayBuffer()));
        assert.deepEqual([Object.keys(one).sort(), await surfaces.names(one['m.ifc'])], [['m.ifc', 'textures/brick_wall.png'], ['textures/brick_wall.png']], url);
      }
      const datasets = D.require('data/datasets'); const note = D.require('ui/share/picture-note');
      assert.deepEqual(await surfaces.outside(await datasets.get(ds.id)), { kept: ['brick wall.png'], missing: [] });
      for (const [asZip, key] of /** @type {Array<[boolean, string]>} */ ([[false, 'export.pictures.left'], [true, 'export.pictures.with']])) {
        const el = /** @type {any} */ (note.create(await datasets.get(ds.id), asZip)); for (let i = 0; i < 200 && el.hidden; i++) await new Promise((r) => setTimeout(r, 20));
        assert.equal(el.textContent, D.t(key, { names: 'brick wall.png' }));
      }
      let taken = 0; const offer = /** @type {any} */ (note.create(await datasets.get(ds.id), false, () => { taken++; })); for (let i = 0; i < 200 && offer.hidden; i++) await new Promise((r) => setTimeout(r, 20));
      const take = offer.querySelector('[data-picture-note-take]'); (take.querySelector('button') || take).click(); assert.equal(taken, 1, 'Dela sends the ZIP instead');
      assert.equal(note.said({ kept: [], missing: ['a.png'] }, true), D.t('export.pictures.missing', { names: 'a.png' }));
      return 'ok';
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => null); }
  }, 120000);

  test('model surfaces: the inspector lists the pictures, asks for those missing and takes one off with a step per element', async (assert) => {
    await load(); await D.ensure(['ai']); const w = D.require('ai/write-tools');
    const form = D.require('ui/bearbeta/surface-pictures'); const steps = [];
    assert.equal(form.part({ id: 'x', surfaces: null, editable: true, addAll: () => null, redraw: async () => null }), null);
    const told = { pictures: [{ name: 'ortofoto.jpg', ids: [7, 8], found: true }, { name: 'tegel.png', ids: [9], found: false }], coloured: 0, unread: 2 };
    const el = /** @type {any} */ (form.part({ id: 'x', surfaces: told, editable: true, addAll: (list) => { steps.push(...list); return {}; }, redraw: async () => null, pick: async () => [] }));
    assert.ok(el.querySelector('[data-model-pictures-missing]').textContent.includes('tegel.png') && el.querySelector('[data-model-pictures-point]') && el.querySelector('[data-model-pictures-unread]').textContent.includes('2'));
    const off = el.querySelector('[data-model-picture-off="ortofoto.jpg"]'); (off.querySelector('button') || off).click();
    for (let i = 0; i < 100 && steps.length < 2; i++) await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(steps.map((s) => [s.tool, s.args.id, s.args.remove]), [['set_surface_texture', 7, true], ['set_surface_texture', 8, true]]);
    const cs = w.create('surfaces'); const out = w.call(cs, steps[0].tool, steps[0].args); assert.ok(out.ok, JSON.stringify(out));
    const read = form.part({ id: 'x', surfaces: told, editable: false, addAll: () => null, redraw: async () => null });
    assert.equal(/** @type {any} */ (read).querySelector('[data-model-picture-off]'), null, 'nothing to take off where the model cannot change');
    // A picture on more elements than a change set holds goes in rounds, past the steps that wait.
    const many = Array.from({ length: 450 }, (_x, i) => i + 1); const op = (id) => ({ tool: 'set_surface_texture', id, remove: true });
    assert.equal(form.stepsOff(many.slice(0, w.MAX_OPS)).length, w.MAX_OPS, 'as many as fit');
    const first = form.round(many, [], w.MAX_OPS); assert.deepEqual([first.now.length, first.left, first.waiting], [w.MAX_OPS, 450 - w.MAX_OPS, 0]);
    const next = form.round(many, [{ tool: 'create_wall' }, op(1), op(3)], w.MAX_OPS); assert.deepEqual([next.now.length, next.now[0], next.now[1], next.left, next.waiting], [w.MAX_OPS - 3, 2, 4, 451 - w.MAX_OPS, 2]);
    assert.deepEqual(form.round([1], [op(1)], w.MAX_OPS), { now: [], left: 0, waiting: 1 });
    return 'ok';
  }, 60000);
})();

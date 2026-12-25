// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for IFC5 models as graphs of their layers (kind "ifcx", tier Experimentell, P-799): a base and its layers are read in the
 * order they import each other, later values win and `null` takes away; the graph is there after the dataset is opened anew, with its
 * layers and their changes, each known by its file's SHA-256; the files leave as they came; the kind is hidden below its tier, where an .ifcx file
 * is read as a building model as before; and the graph view shows the graph and the layers, and changes nothing. The files are
 * written for these tests.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const exporter = D.require('io/export');
  const kinds = D.require('data/kinds');
  const tier = D.require('platform/tier');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const layered = () => D.ensure(['import'], () => D.require('io/importers/ifcx-layers'));
  const store = () => D.ensure(['ifcx'], () => D.require('data/ifcx-store'));
  const created = [];
  const cls = (code) => ({ 'bsi::ifc::class': { code } });
  const NAME = 'bsi::ifc::prop::Name'; const MESH = 'usd::usdgeom::mesh';
  const MAIL = 'asa.ek@example.org';
  const header = (id, author) => ({ id, ifcxVersion: 'ifcx_alpha', dataVersion: '1', author, timestamp: '2026-12-20T08:00:00Z' });
  /** A project with a wall, whose body is a long mesh, and a window that is only named. */
  const BASE = { header: header('hus', 'Arkitekten'), imports: [{ uri: 'https://example.org/schema.ifcx' }], schemas: {}, data: [
    { path: 'projekt', children: { Vagg: 'vagg', Dorr: 'dorr' }, attributes: Object.assign(cls('IfcProject'), { [NAME]: 'Huset' }) },
    { path: 'vagg', children: { Kropp: 'kropp', Fonster: 'fonster' }, inherits: { typ: 'vaggtyp' }, attributes: Object.assign(cls('IfcWall'), { [NAME]: 'Yttervägg', brand: 'EI30', ljud: 40 }) },
    { path: 'vaggtyp', attributes: Object.assign(cls('IfcWallType'), { [NAME]: 'YV1', tjocklek: 400 }) },
    { path: 'kropp', attributes: { [MESH]: { points: Array.from({ length: 900 }, (_x, i) => [i, 0.5, 1]) } } },
    { path: 'dorr', attributes: cls('IfcDoor') },
  ] };
  const FIRE = { header: header('brand', MAIL), imports: [{ uri: 'hus' }], data: [
    { path: 'vagg', attributes: { brand: 'EI60', ljud: null, granne: { ref: 'dorr' } } },
    { path: 'projekt', children: { Dorr: null } },
  ] };
  /** With its own spacing, which must come back, and without a type, as a browser gives a chosen .ifcx file. */
  const file = (doc, name) => new File([JSON.stringify(doc, null, 3) + '\r\n'], name, { lastModified: 1766217600000 });
  const bytesOf = async (blob) => new Uint8Array(await blob.arrayBuffer());
  const equalBytes = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  /** The two files as one model, given with the layer first: its import puts the base under it. */
  async function house(name = 'IFC5-hus') {
    const files = [file(FIRE, 'brand.ifcx'), file(BASE, 'hus.ifcx')];
    const meta = await importer.run((await layered()).join(files), { format: 'ifcx' }, null, name);
    created.push(meta.id);
    return { meta, files };
  }

  test('ifcx graph: a base and its layer become one graph that is there after a reload, with what each layer says', async (assert) => {
    const { meta, files } = await house();
    datasets.close(meta.id); // as after a reload: read again from where it is stored
    const ds = await datasets.get(meta.id);
    assert.equal(ds.kind, 'ifcx');
    const graph = D.require('data/graph');
    const g = await graph.whole(meta.id);
    const node = (id) => g.nodes.find((n) => n.id === id);
    assert.equal(g.nodes.length, 6, g.nodes.map((n) => n.id).join(', '));
    assert.deepEqual([node('vagg').label, node('vagg').name, node('vagg').properties.brand, 'ljud' in node('vagg').properties], ['IfcWall', 'Yttervägg', 'EI60', false], 'the layer wins, and null takes away');
    assert.equal(node('kropp').name, 'Kropp', 'a node without a name goes by what its parent calls it');
    assert.ok(node('kropp').properties[MESH].size > 4096, 'a mesh is its size: ' + JSON.stringify(node('kropp').properties).slice(0, 200));
    assert.equal(node('fonster').properties['#stub'], true, 'a path that is only named');
    assert.deepEqual(g.edges.map((e) => `${e.source} ${e.type} ${e.target}`).sort(), ['projekt CHILD vagg', 'vagg CHILD fonster', 'vagg CHILD kropp', 'vagg INHERITS vaggtyp', 'vagg REF dorr'], 'the door is no longer the project\'s');
    assert.deepEqual([ds.ifcx.layers, ds.ifcx.conflicts, ds.ifcx.missing, ds.ifcx.stubs, ds.ifcx.version], [2, 3, 1, 1, 'ifcx_alpha']);
    const s = await store();
    const layers = await s.layers(meta.id);
    assert.deepEqual(layers.map((x) => [x.id, x.change.file]), [['hus', 'hus.ifcx'], ['brand', 'brand.ifcx']], 'the base first, as the layer imports it');
    const changes = await s.changes(meta.id);
    assert.deepEqual(changes.map((x) => [x.nr, x.layer, x.parent, x.author]), [[1, 0, null, 'Arkitekten'], [2, 1, null, MAIL]], 'a file is a layer with one change, and none before it');
    assert.equal(changes[1].time, '2026-12-20T08:00:00Z');
    const sum = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await files[0].arrayBuffer())), (b) => b.toString(16).padStart(2, '0')).join('');
    assert.equal(changes[1].id, sum, 'known by its bytes, the same for everyone');
    const read = await D.require('data/ifcx-graph').open(await Promise.all(files.map(async (f) => ({ name: f.name, bytes: await f.arrayBuffer() }))), { sums: true });
    try { assert.equal(read.info.sums[0], sum, 'also where the page has no crypto.subtle'); } finally { read.close(); }
    const said = (await s.opinions(meta.id, 'vagg')).filter((o) => o.name === 'brand' || o.name === 'ljud');
    assert.deepEqual(said.map((o) => [o.layer, o.change, o.name, o.kind, o.value]), [[0, 1, 'brand', 'value', 'EI30'], [0, 1, 'ljud', 'value', 40], [1, 2, 'brand', 'value', 'EI60'], [1, 2, 'ljud', 'delete', undefined]]);
    assert.ok((await s.opinions(meta.id, 'kropp'))[0].size > 4096, 'a long value by its size');
    // Cypher asks it as any graph.
    const cypher = await D.ensure(['bearbeta'], () => D.require('analysis/cypher'));
    const r = await cypher.run(meta.id, "MATCH (p:IfcProject)-[:CHILD]->(w:IfcWall) RETURN p.name, w.brand");
    assert.equal(r.rows.length, 1);
    return ds.ifcx.opinions + ' opinions';
  }, 60000);

  test('ifcx graph: the layers leave byte for byte, one as it is and several in a ZIP, and the rows are not changed by hand', async (assert) => {
    const { meta, files } = await house('Oförändrat');
    const format = exporter.formatsFor(meta).find((f) => f.id === 'ifcx-original');
    assert.equal(format.ext, 'zip');
    assert.deepEqual(exporter.ownChoice(meta), { what: 'original', format: 'ifcx-original' });
    assert.ok(exporter.formatsFor(meta).some((f) => f.id === 'graphml'), 'and as any graph');
    const out = await exporter.exportDataset(meta.id, 'ifcx-original');
    assert.ok(out.filename.endsWith('.zip'), out.filename);
    const inZip = await D.require('platform/storage/zip').readZip(await bytesOf(out.blob));
    for (const f of files) assert.ok(equalBytes(inZip.get ? inZip.get(f.name) : inZip[f.name], await bytesOf(f)), f.name + ' as it came');
    const s = await store();
    assert.ok(equalBytes((await s.changeFile(meta.id, (await s.changes(meta.id))[1].id)).bytes, await bytesOf(files[0])), 'a change by its id');
    const one = await importer.run(files[1], { format: 'ifcx' }, null, 'Ett lager');
    created.push(one.id);
    const alone = await exporter.exportDataset(one.id, 'ifcx-original');
    assert.equal(alone.filename, 'hus.ifcx');
    assert.ok(equalBytes(await bytesOf(alone.blob), await bytesOf(files[1])), 'one file as it is');
    let refused = '';
    try { await D.ensure(['bearbeta'], () => D.require('data/recipes').apply(meta.id, 'graph_delete_nodes', { ids: ['vagg'], detach: true })); } catch (err) { refused = String(err.message); }
    assert.equal(refused, t('recipes.err.computed', { name: meta.name }));
    // Two files with the same name are both kept.
    const twins = await importer.run((await layered()).join([file(BASE, 'lager.ifcx'), file(FIRE, 'lager.ifcx')]), { format: 'ifcx' }, null, 'Samma namn');
    created.push(twins.id);
    assert.deepEqual((await s.layers(twins.id)).map((x) => x.change.file), ['lager.ifcx', 'lager (2).ifcx']);
    return 'ok';
  }, 60000);

  test('ifcx graph: a shared copy without the originals has none of the layers\' words', async (assert) => {
    const { meta } = await house('Delas');
    const scan = await D.ensure(['share'], () => D.require('data/share-scan'));
    const found = await scan.inspect(meta.id);
    const part = found.parts.find((p) => p.id === 'originals');
    assert.ok(part && part.start === 'remove', 'an address in a layer: ' + JSON.stringify(found.parts));
    assert.ok(!found.parts.some((p) => p.kind === 'side' && /_layers|_changes|_opinions|_large/.test(p.table)), 'the layers follow the originals');
    const bytes = await scan.copy(meta.id, { originals: true });
    assert.ok(!new TextDecoder('latin1').decode(bytes).includes(MAIL), 'the address is not in the copy');
    const copy = await datasets.importBytes(bytes, { name: 'Kopia' });
    created.push(copy.id);
    assert.deepEqual(await (await store()).layers(copy.id), []);
    assert.equal((await D.require('data/graph').whole(copy.id)).nodes.length, 6, 'the graph is');
    assert.equal(exporter.formatsFor(await datasets.get(copy.id)).find((f) => f.id === 'ifcx-original').unavailable, 'export.needs.original');
    assert.ok(kinds.facts(await datasets.get(copy.id)).some((f) => f.value === t('ifcxgraph.layers.left')));
    const view = await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/graph-view'));
    assert.deepEqual([(view.subViews(await datasets.get(meta.id)) || []).length, view.subViews(await datasets.get(copy.id))], [2, null], 'no 3D of shapes that stayed behind');
    // Kept with their files under masked names, a change still finds its file.
    const named = await importer.run(file({ data: [{ path: 'a', attributes: cls('IfcWall') }] }, `${MAIL}.ifcx`), { format: 'ifcx' }, null, 'Filnamn');
    created.push(named.id);
    const masked = await datasets.importBytes(await scan.copy(named.id, { filenames: true }), { name: 'Maskerad' });
    created.push(masked.id);
    const s = await store(); const [layer] = await s.layers(masked.id);
    assert.ok(!layer.id.includes(MAIL) && !layer.change.file.includes(MAIL), layer.id + ' ' + layer.change.file);
    assert.equal((await s.changeFile(masked.id, layer.change.id)).name, layer.change.file);
    return 'ok';
  }, 60000);

  /** Two windows of one type: the second says its own width, has no sill and another glass; a layer takes back the first one's note. */
  const WINDOWS = { header: header('fonster', ''), data: [
    { path: 'typ', children: { Glas: 'glas', Karm: 'karm' }, inherits: { grund: 'grundtyp' }, attributes: Object.assign(cls('IfcWindowType'), { [NAME]: 'F12', bredd: 1200, hojd: 1400, brosthojd: 800 }) },
    { path: 'grundtyp', attributes: { [NAME]: 'Grundtyp', hojd: 1000, tillverkare: 'Verkstaden' } },
    { path: 'glas', attributes: { lager: 3, u: 0.9 } }, { path: 'karm', attributes: { trä: true } },
    { path: 'f1', inherits: { typ: 'typ' }, attributes: Object.assign(cls('IfcWindow'), { [NAME]: 'Fönster 1' }) },
    { path: 'f2', inherits: { typ: 'typ' }, children: { Karm: null }, attributes: Object.assign(cls('IfcWindow'), { [NAME]: 'Fönster 2', bredd: 900, brosthojd: null }) },
    { path: 'f2/Glas', attributes: { u: 0.7 } },
    { path: 'visar', children: { Glas: 'f2/Glas', Annat: 'f1/Glas' } },
    { path: 'x', inherits: { a: 'y' } }, { path: 'y', inherits: { b: 'x' } },
  ] };

  test('ifcx graph: a window has its type\'s values and parts, each with where it comes from (P-801)', async (assert) => {
    const meta = await importer.run(file(WINDOWS, 'fonster.ifcx'), { format: 'ifcx' }, null, 'Fönster');
    created.push(meta.id);
    const s = await store();
    const of = async (path) => (await s.inherited(meta.id, path)).map((g) => [g.from, Object.fromEntries(g.attributes.map((x) => [x.name, x.value])), g.children.map((c) => c.name + '>' + c.target)]);
    assert.deepEqual(await of('f1'), [['typ', { hojd: 1400, bredd: 1200, brosthojd: 800 }, ['Glas>glas', 'Karm>karm']], ['grundtyp', { tillverkare: 'Verkstaden' }, []]], 'the type goes before what it inherits itself');
    assert.deepEqual(await of('f2'), [['typ', { hojd: 1400 }, ['Glas>glas']], ['grundtyp', { tillverkare: 'Verkstaden' }, []]], 'its own width, no sill height and no frame');
    assert.deepEqual(await of('f2/Glas'), [['glas', { lager: 3 }, []]], 'the part of this one window, with its own U value');
    assert.deepEqual(await of('f1/Glas'), [['glas', { lager: 3, u: 0.9 }, []]], 'a part that no entry says anything of');
    assert.equal((await s.inherited(meta.id, 'f1')).find((g) => g.from === 'typ').name, 'F12', 'named as the type is');
    let said = ''; try { await s.inherited(meta.id, 'x'); } catch (err) { said = String(err.message); }
    assert.equal(said, t('ifcxgraph.err.inherits', { path: 'x → y → x' }));
    // The strongest layer's word holds, and `none` takes back a layer's own.
    const word = (layer, kind, value) => ({ layer, part: 'attributes', name: 'a', kind, value });
    const got = async (...words) => { const x = (await D.require('data/ifcx-graph').resolve('p', async () => words)).attributes.get('a'); return x ? x.value : undefined; };
    assert.equal(await got(word(0, 'value', 1), word(1, 'value', 2)), 2);
    assert.equal(await got(word(0, 'value', 1), word(1, 'value', 2), word(1, 'none')), 1);
    assert.equal(await got(word(0, 'value', 1), word(1, 'delete')), undefined);
    return 'ok';
  }, 30000);

  test('ifcx graph: layers are composed as IFC-DB composes them', async (assert) => {
    const cases = D.require('tests/fixtures/ifcx-facit');
    const reader = await D.ensure(['ifcx'], () => D.require('data/ifcx-graph'));
    /** JSON as one text whatever the order of the members, with names that are special in a program kept. */
    const plain = (v) => (Array.isArray(v) ? '[' + v.map(plain).join() + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + plain(v[k])).join() + '}' : JSON.stringify(v));
    const sorted = (list) => list.map(plain).sort();
    // How a number is written (1 or 1.0) is told by the browser's JSON.parse; one that does not tell counts them as the same.
    let told = false;
    /** @type {any} */ (JSON).parse('1', (/** @type {string} */ _k, /** @type {any} */ v, /** @type {any} */ c) => { told = !!(c && c.source); return v; });
    let refused = 0;
    for (const c of cases) {
      const files = c.files.map((f) => ({ name: f.name, bytes: new TextEncoder().encode(f.text).buffer }));
      if (c.expect.error) {
        let said = ''; try { (await reader.open(files)).close(); } catch (err) { said = String(err.message); }
        assert.ok(said, c.name + ': refused'); refused++;
        continue;
      }
      const model = await reader.open(files);
      try {
        const all = async (table) => { const out = []; await model.rows(table, (part) => { out.push(...part); }); return out; };
        assert.deepEqual(model.info.layers, c.expect.layers, c.name + ': the order of the layers');
        assert.deepEqual(sorted(model.info.warnings), sorted(c.expect.warnings), c.name + ': the warnings');
        if (told || !/1\.0|signed/.test(c.name)) assert.deepEqual(sorted(await all('conflicts')), sorted(c.expect.conflicts), c.name + ': where they disagree');
        const nodes = (await all('nodes')).map(([path, label, , text]) => { const o = JSON.parse(text || '{}'); return [path, label, o['#stub'] ? null : o]; });
        assert.deepEqual(sorted(nodes), sorted(c.expect.nodes.map(([path, label, text]) => [path, label, text && JSON.parse(text)])), c.name + ': the nodes');
        const edges = (await all('edges')).map(([, from, to, type, text]) => [from, type, JSON.parse(text).name, to]);
        assert.deepEqual(sorted(edges), sorted(c.expect.edges), c.name + ': the edges');
      } finally { model.close(); }
    }
    return `${cases.length} cases, ${refused} refused` + (told ? '' : ', numbers as written not told');
  }, 60000);

  test('ifcx graph: files that cannot be read say why', async (assert) => {
    const refused = async (doc, name = 'fel.ifcx') => {
      const f = doc instanceof File ? doc : new File([typeof doc === 'string' ? doc : JSON.stringify(doc)], name);
      try { await importer.preview(f, { format: 'ifcx' }); return ''; } catch (err) { return String(err.message); }
    };
    assert.ok((await refused('{ trasig')).startsWith('fel.ifcx'), 'no JSON');
    assert.equal(await refused({ header: {} }), t('ifcxgraph.err.data', { file: 'fel.ifcx' }));
    assert.equal(await refused({ header: {}, data: [] }), t('ifcxgraph.err.empty', { file: 'fel.ifcx' }));
    assert.equal(await refused({ header: {}, data: [{ path: 'a', children: { b: 1 } }] }), t('ifcxgraph.err.entry', { file: 'fel.ifcx', where: 'a children' }));
    let deep = {}; for (let i = 0; i < 40; i++) deep = { deep };
    assert.equal(await refused({ header: {}, data: [{ path: 'a', attributes: { deep } }] }), t('ifcxgraph.err.depth', { file: 'fel.ifcx', max: 32 }));
    const ring = (await layered()).join([file({ header: header('a', ''), imports: [{ uri: 'b' }], data: [] }, 'a.ifcx'), file({ header: header('b', ''), imports: [{ uri: 'a' }], data: [] }, 'b.ifcx')]);
    assert.equal(await refused(ring), t('ifcxgraph.err.circle', { file: 'a.ifcx' }));
    return 'ok';
  }, 30000);

  test('ifcx graph: below Experimentell the kind is its table, the import is refused and an .ifcx file is a building model', async (assert) => {
    const { meta } = await house('Nivå');
    const pipeline = await D.ensure(['import'], () => D.require('io/import-pipeline'));
    assert.equal(pipeline.importerFor(file(BASE, 'hus.ifcx')).id, 'model', 'the default in every tier');
    assert.equal(pipeline.importerFor(new File(['{}'], 'hus.ifcx', { type: 'application/json' })).id, 'model', 'the name goes before the media type (P-855)');
    assert.equal(pipeline.importerFor(new File(['{}'], 'svar', { type: 'application/json' })).id, 'json', 'which decides where the name says nothing');
    try {
      await tier.set(2);
      assert.ok(!kinds.shown(meta)); assert.equal(kinds.ownView(meta), null);
      let refused = null;
      try { await importer.run(file(BASE, 'hus.ifcx'), { format: 'ifcx' }, null, 'Nej'); } catch (err) { refused = err; }
      assert.ok(refused && refused.tierFeature, 'refused by the tier: ' + (refused && refused.message));
    } finally { await tier.set(3); }
    assert.equal(kinds.ownView(meta), 'graph');
    return 'ok';
  }, 30000);

  test('ifcx graph: Inhämta offers the graph for an IFCX file, and Bearbeta shows it with its layers and no way to draw', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const button = (text) => Array.from(root.querySelectorAll('.dm-center dm-button')).find((b) => b.textContent.trim() === text);
    const click = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      shell.activate('inhamta');
      const zone = await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 5000, 'the drop zone');
      zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [file(FIRE, 'brand.ifcx'), file(BASE, 'hus.ifcx')] }, bubbles: true }));
      const select = /** @type {any} */ (await waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-select')).find((el) => el.getAttribute('label') === t('import.format')), 20000, 'the format'));
      assert.equal(select.value, 'ifcx', 'the graph is the choice in this tier');
      assert.ok(select.options.some((o) => o.value === 'model'), 'and the building model can be chosen');
      assert.ok(root.querySelector('.dm-center').textContent.includes(t('ifcxgraph.import.hint', { model: t('import.format.model') })), 'what comes of it');
      assert.ok(root.querySelector('.dm-center [data-ifcx-layers="2"]'), 'the layers can still be put in order');
      // As a graph of another kind it cannot be read: what was shown of it goes with the error, and nothing leads on (G526).
      const choose = () => /** @type {any} */ (Array.from(root.querySelectorAll('.dm-center dm-select')).find((el) => el.getAttribute('label') === t('import.format')));
      const hint = () => root.querySelector('.dm-center').textContent.includes(t('ifcxgraph.import.hint', { model: t('import.format.model') }));
      choose().value = 'graph'; choose().dispatchEvent(new Event('change'));
      await waitFor(() => root.querySelector('.dm-center .dm-error'), 20000, 'the error');
      const on = button(t('common.next')) || button(t('common.import')); assert.ok(!hint() && (!on || on.hasAttribute('disabled')), 'nothing of the preview before');
      choose().value = 'ifcx'; choose().dispatchEvent(new Event('change')); await waitFor(() => hint() && !root.querySelector('.dm-center .dm-error'), 20000, 'the graph again');
      const before = new Set(shell.store.get().datasets.map((d) => d.id));
      click(await waitFor(() => button(t('common.import')), 3000, 'Importera'));
      const ds = await waitFor(() => shell.store.get().datasets.find((d) => !before.has(d.id)), 20000, 'the dataset');
      created.push(ds.id);
      assert.equal(ds.kind, 'ifcx');
      shell.store.set({ selectedId: ds.id });
      shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-graph-view canvas'), 30000, 'the graph drawn');
      const list = await waitFor(() => root.querySelector('.dm-right [data-ifcx-graph-layers="2"]'), 5000, 'the layers in the inspector');
      assert.ok(/hus[\s\S]*brand/.test(list.textContent), 'the base first: ' + list.textContent);
      assert.ok(!root.querySelector('[data-graph-tool]'), 'nothing to change it with');
      // The wall, found by its name: what it has from its type, and the way there.
      const search = /** @type {any} */ (root.querySelector('.dm-right dm-input'));
      search.value = 'Yttervägg'; search.dispatchEvent(new Event('input'));
      click(await waitFor(() => Array.from(root.querySelectorAll('.dm-right dm-button')).find((b) => b.textContent.trim() === t('common.search')), 3000, 'Sök'));
      /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('.dm-right .dm-graph-hits .dm-list-item'), 5000, 'the wall')).click();
      await waitFor(() => root.querySelector('.dm-right [data-ifcx-inherited="vaggtyp"]'), 10000, 'what the wall inherits');
      assert.ok(root.querySelector('.dm-right').textContent.includes(t('ifcxgraph.inherited.from', { name: 'YV1' })), 'and from where');
      click(root.querySelector('.dm-right [data-ifcx-inherited-open="vaggtyp"]'));
      await waitFor(() => !root.querySelector('.dm-right [data-ifcx-inherited]') && /IfcWallType/.test(root.querySelector('.dm-right dm-kv').textContent + root.querySelector('.dm-right').textContent), 10000, 'the type');
      return 'ok';
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }, 120000);

  test('ifcx graph: below Experimentell Inh\u00e4mta says of an IFCX file that it can be read as a graph in a higher tier (G527)', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      await tier.set(2);
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); shell.activate('inhamta');
      const zone = await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 5000, 'the drop zone');
      zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [file(BASE, 'hus.ifcx')] }, bubbles: true }));
      const note = await waitFor(() => root.querySelector('.dm-center [data-tier-hidden="kind.ifcx"]'), 30000, 'the notice');
      assert.ok(note.textContent.includes(t('tier.feature.kind.ifcx')), note.textContent);
      return 'ok';
    } finally { await tier.set(3); root.remove(); }
  }, 60000);

  test('ifcx graph: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
  });
})();

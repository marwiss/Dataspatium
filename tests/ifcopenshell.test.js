// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for IfcOpenShell in the app (2.4.0): the pinned wheel set and its install order, the bridge paths (dm_ifc mirrors the
 * model, an IFC written by dm_ifc_write becomes a model dataset, the tools and steps call Python), the recipe steps that make a
 * changed IFC the dataset's content (rebuilt tables, log, undo), the Mängder tab's new tools, and, with the real Pyodide
 * (`?python=1` or cached components), the whole round trip: open, select, property sets, write a table back, a Python step,
 * geometry, a new dataset from Python and the changes from a base version in Dataregium's proposal form.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const catalog = D.require('engines/python/catalog');
  const { bridge, PythonBridge } = D.require('data/python-bridge');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const model = D.require('data/model');
  const ops = D.require('data/operations');
  const recipes = D.require('data/recipes');
  const fixture = D.require('tests/fixtures/ifc');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const stdoutOf = (res) => res.entries.filter((e) => e.kind === 'stdout').map((e) => e.text).join('');
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const FAKE_LOCK = { packages: {
    numpy: { version: '2', file_name: 'numpy-2.whl', sha256: 'a', depends: [], imports: ['numpy'] },
    shapely: { version: '2', file_name: 'shapely-2.whl', sha256: 'b', depends: ['numpy'], imports: ['shapely'] },
    pyparsing: { version: '3', file_name: 'pyparsing-3.whl', sha256: 'c', depends: [], imports: ['pyparsing'] },
    'python-dateutil': { version: '2', file_name: 'dateutil-2.whl', sha256: 'd', depends: [], imports: ['dateutil'] },
    'typing-extensions': { version: '4', file_name: 'te-4.whl', sha256: 'e', depends: [], imports: ['typing_extensions'] },
    pytest: { version: '8', file_name: 'pytest-8.whl', sha256: 'f', depends: [], imports: ['pytest'] },
  } };
  /** Walls with a FireRating and no AcousticRating, against the fixture: one requirement passes, one fails. */
  const IDS_XML = '<?xml version="1.0" encoding="UTF-8"?>\n<ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://standards.buildingsmart.org/IDS http://standards.buildingsmart.org/IDS/1.0/ids.xsd"><info><title>Provkrav</title></info><specifications><specification name="Väggar har brandklass och ljudklass" ifcVersion="IFC4" identifier="S1"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCWALL</simpleValue></name></entity></applicability><requirements><property dataType="IFCLABEL" cardinality="required"><propertySet><simpleValue>Pset_WallCommon</simpleValue></propertySet><baseName><simpleValue>FireRating</simpleValue></baseName></property><property dataType="IFCLABEL" cardinality="required"><propertySet><simpleValue>Pset_WallCommon</simpleValue></propertySet><baseName><simpleValue>AcousticRating</simpleValue></baseName></property></requirements></specification></specifications></ids>';
  /** A room's lowest temperature, at least 20 °C, which an IDS file gives in kelvin (P-1389), and a model with such a room. */
  const IDS_CLIMATE = IDS_XML.replace(/<specifications>[^]*<\/specifications>/, '<specifications><specification name="Rummen är varma" ifcVersion="IFC4"><applicability minOccurs="0" maxOccurs="unbounded"><entity><name><simpleValue>IFCSPACE</simpleValue></name></entity></applicability><requirements><property dataType="IFCTHERMODYNAMICTEMPERATUREMEASURE" cardinality="required"><propertySet><simpleValue>Pset_SpaceThermalRequirements</simpleValue></propertySet><baseName><simpleValue>SpaceTemperatureMin</simpleValue></baseName><value><xs:restriction base="xs:double"><xs:minInclusive value="293.15"/></xs:restriction></value></property></requirements></specification></specifications>');
  const roomOf = (degrees, unit) => `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');\nFILE_NAME('rum.ifc','2026-12-23T08:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#1=IFCSIUNIT(*,.THERMODYNAMICTEMPERATUREUNIT.,$,.${unit}.);\n#2=IFCUNITASSIGNMENT((#1));\n#3=IFCPROJECT('0Temp00000000000000001',$,'Rum',$,$,$,$,$,#2);\n#4=IFCSPACE('0Temp00000000000000002',$,'101',$,$,$,$,'Badrum',.ELEMENT.,.INTERNAL.,$);\n#5=IFCPROPERTYSINGLEVALUE('SpaceTemperatureMin',$,IFCTHERMODYNAMICTEMPERATUREMEASURE(${degrees}),$);\n#6=IFCPROPERTYSET('0Temp00000000000000003',$,'Pset_SpaceThermalRequirements',$,(#5));\n#7=IFCRELDEFINESBYPROPERTIES('0Temp00000000000000004',$,$,$,(#4),#6);\nENDSEC;\nEND-ISO-10303-21;\n`;

  test('ifcopenshell: the wheels are pinned with their digests, install in upstream\'s order after their dependencies, and dm_ifc implies the package', (assert) => {
    catalog.reset();
    try {
      catalog.parse(FAKE_LOCK);
      assert.equal(catalog.IFC_WHEELS.length, 9, 'core, three schema parsers with their mappings, the pure-Python part and the OpenCASCADE kernel');
      assert.ok(catalog.IFC_WHEELS.every((w) => /^[0-9a-f]{64}$/.test(w.sha256) && w.size > 0), 'digests and sizes');
      const core = catalog.info('ifcopenshell');
      assert.ok(core && core.url.startsWith('https://ifcopenshell.github.io/wasm-wheels/modular/') && core.url.includes('%2B') && core.file.includes('+a963c38'), 'the core wheel at its GitHub Pages address: ' + (core && core.url));
      assert.equal(core.version, catalog.IFC_VERSION);
      const closure = catalog.closure(['ifcopenshell']);
      for (const w of catalog.IFC_WHEELS) assert.ok(closure.includes(w.name), 'in the closure: ' + w.name);
      for (const dep of ['numpy', 'shapely', 'lark', 'isodate', 'pyparsing', 'python-dateutil', 'typing-extensions']) assert.ok(closure.includes(dep), 'dependency ' + dep);
      const ordered = closure.map((n) => catalog.info(n)).filter((e) => e.url && e.order).sort((a, b) => a.order - b.order).map((e) => e.name);
      assert.deepEqual(ordered, catalog.IFC_WHEELS.map((w) => w.name), 'the plug-ins install after the core, each mapping after its schema parser, the kernel last');
      assert.ok(catalog.info('lark').url.startsWith('https://files.pythonhosted.org/') && catalog.info('isodate').url.startsWith('https://files.pythonhosted.org/'), 'lark and isodate pinned from PyPI');
      assert.deepEqual(catalog.referenced('m = dm_ifc("Hus")\nprint(m.schema)'), ['ifcopenshell'], 'dm_ifc implies the package');
      assert.deepEqual(catalog.referenced('import ifcopenshell.util.element as el\nimport pytest'), ['ifcopenshell', 'pytest']);
      assert.deepEqual(catalog.referenced('print("dm_ifc")'), [], 'a bare mention without a call is not a reference');
      assert.ok(catalog.IFC_SIZE > 12 * 1024 * 1024 && catalog.IFC_SIZE < 13.5 * 1024 * 1024, 'about 12.7 MB in all: ' + catalog.IFC_SIZE);
      // The IDS checker and its XML schema library travel in the ZIP as vendored wheels, installed like the others.
      for (const name of ['elementpath', 'xmlschema', 'ifctester']) {
        const e = catalog.info(name);
        assert.ok(e && e.asset && e.asset.startsWith(name + '/') && /^[0-9a-f]{64}$/.test(e.sha256) && e.size > 0 && !e.url, 'vendored wheel ' + name);
        const info = D.assets.info ? D.assets.info(e.asset) : null;
        assert.ok(!D.assets.info || (info && info.sha256 === e.sha256 && info.size === e.size), name + ' in vendor/manifest.js with the same digest');
      }
      assert.ok(catalog.info('ifctester').size < 60000, 'ifctester without its web app is small: ' + catalog.info('ifctester').size);
      assert.deepEqual(catalog.closure(['ifctester']).filter((n) => ['ifctester', 'xmlschema', 'elementpath', 'ifcopenshell'].includes(n)).sort(), ['elementpath', 'ifcopenshell', 'ifctester', 'xmlschema']);
      assert.deepEqual(catalog.referenced('r = dm_ifc_ids(m, "krav.ids")'), ['ifcopenshell', 'ifctester'], 'dm_ifc_ids implies both packages');
    } finally { catalog.reset(); }
    return 'IfcOpenShell ' + catalog.IFC_VERSION;
  });

  test('ifcopenshell: the bridge mirrors the model named in dm_ifc, installs the wheels one by one, takes an IFC from dm_ifc_write as a model dataset and reaches the tools and steps', async (assert) => {
    const meta = await importer.run(fixture.ifcFile(), { format: 'model' }, null, 'Ifcbrygga');
    created.push(meta.id);
    const ifcBytes = new Uint8Array(await fixture.ifcFile().arrayBuffer());
    let hang = /** @type {((err: Error) => void)|null} */ (null); const fs = new Map(); const loads = []; const evals = []; let given = /** @type {string[]} */ ([]);
    const fake = {
      python: '3.13.2', version: '0.29.5', handlers: {},
      on(ev, fn) { this.handlers[ev] = fn; return this; },
      async start() { return this; },
      async mkdir(p) { fs.set(p + '/', true); },
      async writeFile(p, bytes) { fs.set(p, bytes); },
      async readFile(p) { if (!fs.has(p)) throw new Error('no file ' + p); return new Uint8Array(fs.get(p)); },
      async listdir(p) { return Array.from(fs.keys()).filter((k) => k.startsWith(p + '/') && k !== p + '/' && !k.slice(p.length + 1).includes('/')).map((k) => k.slice(p.length + 1)); },
      async unlink(p) { fs.delete(p); },
      async shipAssets() { return []; },
      async loadPackages(names) { loads.push(names.slice()); return names; },
      async run(code) {
        if (code.includes('dm_ifc_write')) {
          fs.set('/data/out/ds_ifc1.ifc', ifcBytes.slice().buffer);
          fs.set('/data/out/ds_ifc1.ifc.json', new TextEncoder().encode(JSON.stringify({ name: 'Kopia av huset', description: 'från provet', file: 'kopia.ifc', from: meta.id })).buffer);
        }
        return { ok: true, value: null };
      },
      async evalJson(code) {
        evals.push(code);
        given = Array.from(fs.keys()).filter((k) => k.startsWith('/data/step/') && !k.endsWith('/')).sort();
        if (code.includes('_ifc_tool')) {
          fs.delete('/data/step/model.in'); fs.delete('/data/step/model.in.json'); if (code.includes('"elements"')) throw new Error('MemoryError');
          if (code.includes('"validate"')) { this.handlers.told({ done: 1000, total: 4000 }); return new Promise((_resolve, reject) => { hang = reject; }); }
          fs.set('/data/step/tool.json', new TextEncoder().encode('[["abc",0],["å\\nä",1]]\n[["def",2]]\n').buffer); return { columns: [{ name: 'guid', type: 'text' }, { name: 'niva', type: 'integer' }], total: 3 };
        }
        if (code.includes('MemoryError')) throw new Error('MemoryError');
        if (code.includes('_ifc_step') || code.includes('_ifc_apply')) { fs.set('/data/step/model-out.ifc', ifcBytes.slice().buffer); return { elements: 10, entities: 120, changed: 2, rows: 3, file: 'testhus.ifc' }; }
        return null;
      },
      interrupt() { if (hang) hang(new Error('KeyboardInterrupt')); }, async close() { if (hang) hang(new Error('closed')); },
    };
    const b = new PythonBridge({ createEngine: () => fake });
    // No network in this test: the catalog's package fetching is stubbed for the whole run (the real catalog would download the
    // Pyodide lock and the wheels when the component cache is empty, as on a fresh origin such as Pages).
    const realEnsure = catalog.ensurePackages;
    catalog.ensurePackages = async () => ({ packages: [], assets: [] });
    try {
    await b.start();
    assert.deepEqual(b.referencedNames('m = dm_ifc("Ifcbrygga"); x = dm_read(\'y\')'), ['Ifcbrygga', 'y'], 'dm_ifc names a dataset to mirror');
    const res = await b.run('m = dm_ifc("Ifcbrygga")\ndm_ifc_write(m, "Kopia av huset")');
    assert.ok(fs.has(`/data/${meta.id}.sqlite`), 'the model was mirrored for dm_ifc');
    const ds = res.entries.find((e) => e.kind === 'dataset');
    assert.ok(ds && ds.meta.kind === 'model', 'a model dataset came back: ' + JSON.stringify(res.entries.map((e) => e.kind)));
    created.push(ds.meta.id);
    assert.equal(ds.meta.name, 'Kopia av huset');
    assert.equal(ds.meta.description, 'från provet');
    const orig = await model.original(ds.meta.id);
    assert.ok(orig && orig.name === 'kopia.ifc' && orig.bytes.byteLength === ifcBytes.byteLength, 'the written IFC is the new dataset\'s original');
    assert.ok(!fs.has('/data/out/ds_ifc1.ifc') && !fs.has('/data/out/ds_ifc1.ifc.json'), 'the output and its sidecar are removed');
    // The wheels: dependencies from the distribution first, then the IfcOpenShell set one wheel at a time in order.
    catalog.reset(); catalog.parse(FAKE_LOCK);
    {
      loads.length = 0;
      await b.ensurePackages(['ifcopenshell']);
      assert.ok(loads.length === catalog.IFC_WHEELS.length + 3, 'one call for the distribution packages, one per extra wheel: ' + loads.length);
      const urls = loads.slice(1).map((l) => l[0]);
      assert.ok(urls.slice(2).every((u) => u.startsWith(catalog.INDEX_URL)) && urls.filter((u) => u.includes('ifcopenshell')).length === catalog.IFC_WHEELS.length, JSON.stringify(urls));
      const names = urls.filter((u) => u.includes('ifcopenshell')).map((u) => u.slice(catalog.INDEX_URL.length).split('-')[0].replace(/_/g, '-'));
      assert.deepEqual(names, catalog.IFC_WHEELS.map((w) => w.name), 'in upstream\'s order');
      loads.length = 0;
      await b.ensurePackages(['ifctester']);
      const tail = loads.slice(-3).map((l) => l[0].slice(catalog.INDEX_URL.length).split('-')[0]);
      assert.deepEqual(tail, ['elementpath', 'xmlschema', 'ifctester'], 'the vendored wheels install after the IfcOpenShell set, in order: ' + JSON.stringify(loads.map((l) => l[0])));
    }
    // The tools and the steps reach Python with the model's IFC file alone (P-2142) and come back as tables and files; a table is read by its lines.
    const table = await b.ifcTool(meta.id, 'structure', {});
    assert.equal(table.total, 3); assert.deepEqual(table.columns.map((c) => c.name), ['guid', 'niva']); assert.deepEqual(table.rows, [['abc', 0], ['å\nä', 1], ['def', 2]]); assert.deepEqual(given, ['/data/step/model.in', '/data/step/model.in.json'], 'the file and its facts');
    const over = () => Array.from(fs.keys()).filter((p) => p.startsWith('/data/step/') && !p.endsWith('/')); assert.deepEqual(over(), [], 'nothing is left of it');
    const short = await b.ifcTool(meta.id, 'elements').then(() => '', (e) => e.message); assert.equal(short, D.t('model.err.memory.python')); assert.deepEqual([over(), b.state], [[], 'ready']);
    assert.ok(evals.some((c) => c.includes('_ifc_tool(') && c.includes('"structure"')), 'the tool call');
    // The schema check tells how far it has come, and is stopped: the job alone, or with its session where the page cannot interrupt it (P-2142).
    const stopping = new AbortController(); const seen = /** @type {any[]} */ ([]); const end = await b.ifcTool(meta.id, 'validate', {}, { signal: stopping.signal, onProgress: (p) => { seen.push(p); setTimeout(() => stopping.abort(), 0); } }).then(() => null, (e) => e);
    hang = null; assert.ok(end && end.name === 'AbortError', String(end)); assert.deepEqual([seen, b.telling, b.state], [[{ done: 1000, total: 4000 }], null, b.canInterrupt ? 'ready' : 'idle']); assert.equal((await b.ifcTool(meta.id, 'structure', {})).total, 3, 'and the next goes well');
    const asked = evals.length; assert.equal((await b.ifcTool(meta.id, 'validate', {}, { signal: stopping.signal }).then(() => null, (e) => e)).name, 'AbortError'); assert.equal(evals.length, asked, 'one stopped before it began asks Python nothing');
    const step = await b.runIfcStep('def step(model):\n    return model', await datasets.exportBytes(meta.id), { name: 'Ifcbrygga' });
    assert.ok(step.bytes.byteLength === ifcBytes.byteLength && step.info.elements === 10, 'the step returns the written IFC with counts');
    assert.ok(!Array.from(fs.keys()).some((p) => p.startsWith('/data/step/model.in')) && !fs.has('/data/step/model-out.ifc'), 'step files cleaned up');
    const applied = await b.runIfcApply(await datasets.exportBytes(meta.id), await datasets.exportBytes(meta.id), 'guid');
    assert.equal(applied.info.changed, 2);
    // A job is given the model's IFC file alone, with its name and the highest STEP id kept, not the dataset's tables (P-2040).
    const own = bridge.runIfcBasics; let alone = /** @type {any} */ (null);
    try { bridge.runIfcBasics = async (/** @type {any} */ m) => { alone = m; return {}; }; await D.require('data/ifc-ops').basicsOf(meta.id); } finally { bridge.runIfcBasics = own; }
    assert.deepEqual(Object.keys(alone).sort(), ['ifc', 'maxId', 'name']); assert.deepEqual([alone.name, alone.maxId], ['testhus.ifc', (await datasets.get(meta.id)).model.maxId]); assert.ok(alone.maxId > 0, 'an id is kept');
    assert.equal(new TextDecoder().decode(alone.ifc), new TextDecoder().decode(ifcBytes), 'the file as it was read in');
    await b.runIfcStep('def step(model):\n    return model', { ...alone, ifc: alone.ifc.slice() });
    assert.deepEqual(given, ['/data/step/model.in', '/data/step/model.in.json'], 'what Python had while it worked'); const left = () => Array.from(fs.keys()).filter((k) => k.startsWith('/data/step/') && !k.endsWith('/'));
    assert.deepEqual(left(), [], 'and nothing is left');
    const full = await b.runIfcStep('raise MemoryError', { ...alone, ifc: alone.ifc.slice() }).then(() => '', (e) => e.message);
    assert.equal(full, t('model.err.memory.python')); assert.deepEqual(left(), [], 'nor after a job that failed');
    assert.equal(b.state, 'ready');
    } finally { catalog.ensurePackages = realEnsure; catalog.reset(); }
    return 'ok';
  }, 30000);

  test('ifcopenshell: a changed IFC becomes the dataset\'s content as a recipe step, with the tables rebuilt, logged and undoable; the palette offers the group only for models', async (assert) => {
    const meta = await importer.run(fixture.ifcFile(), { format: 'model' }, null, 'Ifcsteg');
    created.push(meta.id);
    const changed = new TextEncoder().encode(fixture.ifcText().replace("'Vägg 1.1'", "'Vägg A'"));
    assert.ok(new TextDecoder().decode(changed).includes("'Vägg A'"), 'the fixture names a wall Vägg 1.1');
    const realStep = bridge.runIfcStep;
    bridge.runIfcStep = async () => ({ bytes: changed, info: { elements: 10, entities: 1, file: 'testhus.ifc' }, log: [] });
    try {
      assert.ok(ops.get('ifc_python') && ops.get('ifc_apply_table'), 'the operations are registered');
      assert.equal(ops.get('ifc_apply_table').params[0].type, 'dataset');
      const before = (await datasets.get(meta.id)).model;
      const result = await recipes.apply(meta.id, 'ifc_python', { code: 'def step(model):\n    return model' });
      assert.equal(result.rows, before.elements, 'as many elements as before: ' + JSON.stringify(result));
      assert.equal((await model.rowsOf(meta.id, "select namn from data where namn = 'Vägg A'")).length, 1, 'the renamed wall is in the table');
      assert.equal((await model.rowsOf(meta.id, "select namn from data where namn = 'Vägg 1.1'")).length, 0, 'the old name is gone');
      const orig = await model.original(meta.id);
      assert.ok(orig && new TextDecoder().decode(orig.bytes).includes("'Vägg A'"), 'the original file is the changed one');
      const after = await datasets.get(meta.id);
      assert.equal(after.model.elements, before.elements);
      assert.equal(after.model.file, 'testhus.ifc');
      const log = await datasets.log(meta.id);
      assert.ok(log.some((e) => JSON.stringify(e).includes('ifc_python')), 'the step is in the log');
      assert.ok(recipes.canUndo(meta.id), 'undo is possible');
      await recipes.undo(meta.id);
      assert.equal((await model.rowsOf(meta.id, "select namn from data where namn = 'Vägg 1.1'")).length, 1, 'undo brings the old wall back');
      assert.ok(new TextDecoder().decode((await model.original(meta.id)).bytes).includes("'Vägg 1.1'"), 'and the old original');
      const dialogs = D.require('ui/dialogs');
      const g = dialogs.GROUPS.find((x) => x.id === 'model');
      assert.ok(g && g.kinds.includes('model') && g.ops.includes('ifc_apply_table') && g.ops.includes('ifc_python'), 'the group Modell for model datasets');
      assert.ok(ops.get('ifc_python').toSQL({ code: 'x' }).join('\n').includes('x') && ops.get('ifc_apply_table').toR({ table: 'T', key: 'guid' }).includes('T'), 'the recipe export shows the step');
    } finally { bridge.runIfcStep = realStep; }
    return 'ok';
  }, 30000);

  test('ifcopenshell: the Mängder tab offers the IfcOpenShell tools and asks for a selection before it starts Python', async (assert) => {
    const meta = await importer.run(fixture.ifcFile(), { format: 'model' }, null, 'Ifcflik');
    created.push(meta.id);
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const stateBefore = bridge.state;
      shell.store.set({ selectedId: meta.id });
      shell.activate('analysera');
      // The tools stand in groups (P-1324): the first row has the groups, the second the tools of the one open.
      const { groupOf, GROUPS } = D.require('ui/analysis/model-panel'); const ids = GROUPS.flatMap(([, list]) => list);
      for (const id of ['structure', 'psets', 'select', 'geometry', 'graph']) assert.ok(ids.includes(id), id + ' of ' + ids.join(','));
      // Validation, IDS and Krockar open in Kontrollera (B-143); the other IfcOpenShell tools stay here.
      assert.ok(!ids.includes('validate'), 'without the checks');
      const press = async (text) => /** @type {HTMLElement} */ (await waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-tabs button')).find((b) => b.textContent.trim() === text), 8000, 'the tab ' + text)).click();
      await press(t('model.toolgroup.' + groupOf('select'))); await press(t('model.tool.select'));
      await waitFor(() => root.querySelector('[data-ifc-query]'), 5000, 'the selection field');
      await waitFor(() => Array.from(root.querySelectorAll('.dm-tool-result .dm-help')).some((el) => el.textContent === t('model.select.empty')), 5000, 'the note asking for a selection');
      assert.equal(bridge.state, stateBefore, 'looking at the tab does not start Python');
      // The property sets and the measures wait for the person's press too (L50); the real run below covers what they answer.
      for (const id of ['psets', 'geometry']) {
        await press(t('model.toolgroup.' + groupOf(id))); await press(t('model.tool.' + id));
        await waitFor(() => root.querySelector('[data-ifc-tool-run]') && Array.from(root.querySelectorAll('.dm-tool-result .dm-help')).some((el) => el.textContent === t('model.ifc.waiting')), 8000, 'the button for ' + id);
      }
      assert.equal(bridge.state, stateBefore, 'nor do these');
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
    return 'ok';
  }, 30000);

  test('ifcopenshell: Pyodide opens the model with dm_ifc, the tools answer, a table writes back, a Python step makes a new version, geometry is measured and dm_ifc_write makes a dataset', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them, about 13 MB more for IfcOpenShell)';
    const meta = await importer.run(fixture.ifcFile(), { format: 'model' }, null, 'Ifcriktig');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const opened = await bridge.run('m = dm_ifc("Ifcriktig")\nprint(m.schema, len(m.by_type("IfcWall")) > 0, "Pset_WallCommon.LoadBearing" in dm_ifc_psets(m, "IfcWall").columns)');
    assert.equal(stdoutOf(opened).trim(), 'IFC4 True True', JSON.stringify(opened.entries.map((e) => (e.text || '').slice(0, 300))));
    // Characters written straight into the file, in UTF-8 or Windows-1252, are read and written again; IfcOpenShell alone leaves them out.
    const read = await bridge.run(['import ifcopenshell', 'p = "/data/tecken.ifc"', 'm.by_type("IfcWall")[0].Name = "QQ"', 'text = m.to_string()', 'for code in ("utf-8", "cp1252"):',
      '    open(p, "wb").write(text.replace("\'QQ\'", "\'V\\u00e4gg \\u20ac\'").encode(code))', '    f = ifcopenshell.open(p)', '    print([w.Name for w in f.by_type("IfcWall")][0] == "V\\u00e4gg \\u20ac", "X2" in f.to_string())'].join('\n'));
    assert.equal(stdoutOf(read).trim().replace(/\s+/g, ' '), 'True True True True', JSON.stringify(read.entries.map((e) => (e.text || '').slice(0, 300))));
    // An emoji: as a surrogate pair in \X2\, which IfcOpenShell alone reads as nothing, also in a file otherwise in ASCII, and in \X4\ (P-867).
    const wide = await bridge.run(['name = "V\\u00e5g \\u20ac \\U0001F600"', 'pair = "V" + chr(92) + "X2" + chr(92) + "00E5" + chr(92) + "X0" + chr(92) + "g " + chr(92) + "X2" + chr(92) + "20AC" + chr(92) + "X0" + chr(92) + " " + chr(92) + "X2" + chr(92) + "D83DDE00" + chr(92) + "X0" + chr(92)',
      'for given in (pair, name, pair + "\\u00e4"):', '    data = text.replace("QQ", given).encode("utf-8")', '    open(p, "wb").write(data)', '    for f in (ifcopenshell.open(p), ifcopenshell.file.from_string(data.decode("utf-8"))):',
      '        print(f.by_type("IfcWall")[0].Name.startswith(name) and "D83D" not in f.to_string(), open(p, "rb").read() == data)'].join('\n'));
    assert.equal(stdoutOf(wide).trim().replace(/\s+/g, ' '), Array(12).fill('True').join(' '), JSON.stringify(wide.entries.map((e) => (e.text || '').slice(0, 300))));
    const tree = await bridge.ifcTool(meta.id, 'structure', {});
    assert.ok(tree.rows.some((r) => r[2] === 'IfcBuildingStorey') && tree.rows[0][2] === 'IfcProject', JSON.stringify(tree.rows.slice(0, 4)));
    const heard = /** @type {any[]} */ ([]); const validated = await bridge.ifcTool(meta.id, 'validate', {}, { onProgress: (p) => heard.push(p) }); assert.ok(heard.length && heard[heard.length - 1].done === heard[heard.length - 1].total && heard[0].total > 100, 'how far it has come: ' + JSON.stringify(heard.slice(-2)));
    assert.ok(Array.isArray(validated.rows) && validated.columns.map((c) => c.name).includes('meddelande'), 'validation answers with a table');
    const selected = await bridge.ifcTool(meta.id, 'select', { query: 'IfcWall' });
    assert.ok(selected.total > 0 && selected.rows.every((r) => r[1] === 'IfcWall'), 'the selector finds the walls');
    // A selection that cannot be read says from where, in words and not the parser's (L51).
    for (const query of ['IfcVägg[[', 'IfcWall, ']) {
      const err = await bridge.ifcTool(meta.id, 'select', { query }).then(() => null, (e) => String((e && e.message) || e)); const last = String(err).trim().split('\n').pop();
      assert.ok(err && last.includes('Pset_WallCommon.FireRating=EI60') && !/DOT|LSQB/.test(last), query + ': ' + last);
    }
    const psets = await bridge.ifcTool(meta.id, 'psets', { ifc_class: 'IfcWall', qtos: true });
    assert.ok(psets.columns.some((c) => c.name === 'Pset_WallCommon.LoadBearing') && psets.columns.some((c) => c.name.includes('BaseQuantities.')), psets.columns.map((c) => c.name).join(','));
    // A table with a GUID column writes attributes and properties back into the model, as a recipe step.
    const guid = String(selected.rows[0][0]);
    const table = await datasets.create({ name: 'Ifcvarden', columns: [{ name: 'guid', type: 'text' }, { name: 'Pset_WallCommon.FireRating', type: 'text' }, { name: 'namn', type: 'text' }], rows: [[guid, 'EI90', 'Vägg X']] });
    created.push(table.id);
    const preview = await recipes.preview(meta.id, 'ifc_apply_table', { table: table.id, key: 'guid' });
    assert.equal(preview.rows, 1, 'the preview counts the elements that change: ' + JSON.stringify(preview));
    await recipes.apply(meta.id, 'ifc_apply_table', { table: table.id, key: 'guid' });
    const fire = await model.rowsOf(meta.id, `select p.varde from _properties p join data d on d.id = p.id where d.guid = '${guid}' and p.namn = 'FireRating'`);
    assert.equal(fire.length && fire[0].varde, 'EI90', 'the property is in the rebuilt tables');
    assert.equal((await model.rowsOf(meta.id, `select namn from data where guid = '${guid}'`))[0].namn, 'Vägg X', 'the attribute too');
    await recipes.apply(meta.id, 'ifc_python', { code: 'def step(model):\n    for w in model.by_type("IfcWall"):\n        w.Description = "prov"\n    return model' });
    const described = await model.rowsOf(meta.id, "select count(*) as n from data where typ = 'IfcWall' and beskrivning = 'prov'");
    assert.ok(Number(described[0].n) > 0, 'the Python step changed the walls');
    // Undone and done again, and code that reads the dataset itself has the tables and the model as they stand (P-2040).
    const count = async () => { const r = await bridge.run('m = dm_ifc("Ifcriktig")\nprint(int((dm_read("Ifcriktig")["beskrivning"] == "prov").sum()), sum(w.Description == "prov" for w in m.by_type("IfcWall")))'); return stdoutOf(r).trim() || JSON.stringify(r.entries.map((/** @type {any} */ e) => String(e.text || '').slice(-600))); };
    const walls = Number(described[0].n); assert.equal(await count(), `${walls} ${walls}`); await recipes.undo(meta.id); assert.equal(await count(), '0 0', 'undone'); await recipes.redo(meta.id); assert.equal(await count(), `${walls} ${walls}`, 'done again');
    assert.ok(recipes.canUndo(meta.id));
    const geometry = await bridge.ifcTool(meta.id, 'geometry', { ifc_class: 'IfcWall' });
    assert.ok(geometry.rows.some((r) => Number(r[3]) > 0), 'a wall has a volume: ' + JSON.stringify(geometry.rows[0]));
    // An IDS file: the walls have a FireRating but no AcousticRating, so one requirement passes and one fails.
    await bridge.writeFile('/data/ids/prov.ids', new TextEncoder().encode(IDS_XML));
    const checked = await bridge.ifcTool(meta.id, 'ids', { ids: '/data/ids/prov.ids' });
    assert.deepEqual(checked.columns.map((c) => c.name), ['specifikation', 'krav', 'status', 'guid', 'typ', 'namn', 'orsak']);
    assert.ok(checked.summary && checked.summary.specifications === 1 && checked.summary.checks > 0 && checked.summary.checks_fail > 0 && checked.summary.checks_pass > 0, JSON.stringify(checked.summary));
    const told = checked.summary.specs.map((x) => ({ name: x.name, status: x.status, some: x.applicable > 0, skipped: x.skipped, version: x.version, cardinality: x.cardinality }));
    assert.deepEqual(told, [{ name: 'Väggar har brandklass och ljudklass', status: false, some: true, skipped: false, version: true, cardinality: 'required' }],
      'the status of each specification, for Redo för bygglov, and what it applied to, so that one that matched nothing is not tested');
    assert.equal(D.require('data/ifc-validation').verdicts(checked)[0].verdict, 'fail');
    const statuses = new Set(checked.rows.map((r) => r[2]));
    assert.ok(statuses.has('godkänd') && statuses.has('underkänd'), 'FireRating passes and AcousticRating fails: ' + JSON.stringify(checked.rows.slice(0, 4)));
    assert.ok(checked.rows.filter((r) => r[2] === 'underkänd').every((r) => r[4] === 'IfcWall' && r[6]), 'the failed rows name the wall and a reason');
    const viaPython = await bridge.run('r = dm_ifc_ids(dm_ifc("Ifcriktig"), "/data/ids/prov.ids")\nprint(len(r) > 0, r.attrs["ids"]["checks_fail"] > 0, sorted(set(r["status"])))');
    assert.equal(stdoutOf(viaPython).trim(), "True True ['godkänd', 'underkänd']", JSON.stringify(viaPython.entries.map((e) => (e.text || '').slice(0, 300))));
    // A temperature: IDS asks in kelvin, and the app's check and ifctester say the same of a room in degrees Celsius (P-1389).
    const climate = IDS_CLIMATE; await bridge.writeFile('/data/ids/klimat.ids', new TextEncoder().encode(climate));
    const said = { app: [], python: [] };
    for (const [degrees, unit] of [['21.', 'DEGREE_CELSIUS'], ['18.', 'DEGREE_CELSIUS'], ['294.15', 'KELVIN']]) {
      const bytes = new TextEncoder().encode(roomOf(degrees, unit)); await bridge.writeFile('/data/ids/klimat.ifc', bytes.slice());
      said.app.push((await D.require('data/ids-check').run(bytes, climate)).rows.map((r) => r[2]).join());
      said.python.push(stdoutOf(await bridge.run('import ifcopenshell\nprint(",".join(dm_ifc_ids(ifcopenshell.open("/data/ids/klimat.ifc"), "/data/ids/klimat.ids")["status"]))')).trim());
    }
    assert.deepEqual(said, { app: ['godkänd', 'underkänd', 'godkänd'], python: ['godkänd', 'underkänd', 'godkänd'] }, 'the two agree');
    const copied = await bridge.run('m = dm_ifc("Ifcriktig")\ndm_ifc_write(m, "Ifckopia")');
    const ds = copied.entries.find((e) => e.kind === 'dataset');
    assert.ok(ds && ds.meta.name === 'Ifckopia' && ds.meta.kind === 'model', JSON.stringify(copied.entries.map((e) => e.kind + ':' + (e.text || '').slice(0, 200))));
    created.push(ds.meta.id);
    return 'ok';
  }, 900000);

  test('ifcopenshell: the IDS check reads ids.xsd without the network, where xmlschema by itself tries www.w3.org for each W3C schema it imports', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them, about 13 MB more for IfcOpenShell)';
    const meta = await importer.run(fixture.ifcFile(), { format: 'model' }, null, 'Ifcnatlos');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    await bridge.writeFile('/data/ids/natlos.ids', new TextEncoder().encode(IDS_XML));
    // A spy in place of Python's socket functions records every connection tried and refuses it itself, so the test reaches no
    // server even if the block breaks; ifctester's schema is built anew, first by the app's check, then as xmlschema builds it.
    const res = await bridge.run([
      'import json, os, socket, xmlschema, ifctester.ids',
      'seen = []',
      'real = (socket.create_connection, socket.getaddrinfo, socket.socket.connect)',
      'def spy(where):',
      '    def wrapper(*args, **kwargs):',
      '        seen.append("%s:%s" % tuple(where(args)[:2]))',
      '        raise OSError("refused by the test")',
      '    return wrapper',
      'socket.create_connection = spy(lambda a: a[0])',
      'socket.getaddrinfo = spy(lambda a: a)',
      'socket.socket.connect = spy(lambda a: a[1])',
      'try:',
      '    ifctester.ids.schema = None',
      '    r = dm_ifc_ids(dm_ifc("Ifcnatlos"), "/data/ids/natlos.ids")',
      '    app = list(seen)',
      '    del seen[:]',
      '    xmlschema.XMLSchema(os.path.join(os.path.dirname(os.path.realpath(ifctester.ids.__file__)), "ids.xsd"))',
      '    alone = list(seen)',
      'finally:',
      '    socket.create_connection, socket.getaddrinfo, socket.socket.connect = real',
      'print(json.dumps({"app": app, "alone": alone, "allow": ifctester.ids.schema.source.allow, "checks": r.attrs["ids"]["checks"], "failed": r.attrs["ids"]["checks_fail"]}))',
    ].join('\n'));
    const lines = stdoutOf(res).trim().split('\n');
    const out = JSON.parse(lines[lines.length - 1] || 'null');
    assert.ok(out, JSON.stringify(res.entries.map((e) => (e.text || '').slice(0, 300))));
    assert.deepEqual(out.app, [], 'the app\'s IDS check tries no connection');
    assert.equal(out.allow, 'local', 'ifctester\'s schema reads local files only');
    assert.ok(out.checks > 0 && out.failed > 0, 'the check runs as before: ' + JSON.stringify(out));
    assert.deepEqual(out.alone, ['www.w3.org:80', 'www.w3.org:80', 'www.w3.org:80'], 'by itself xmlschema tries xml.xsd, XMLSchema.xsd and XMLSchema-instance on the network before its own copies');
    return out.checks + ' checks offline';
  }, 900000);

  test('ifcopenshell: the changes from a base version to the model come in Dataregium\'s proposal form, and what the form cannot say is counted (F123 a)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them, about 13 MB more for IfcOpenShell)';
    const ifcOps = D.require('data/ifc-ops');
    const meta = await importer.run(fixture.ifcFile(), { format: 'model' }, null, 'Ifcforslag');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const base = (await model.original(meta.id)).bytes;
    const none = { created: 0, deleted: 0, relations: 0, geometry: 0 };
    assert.deepEqual(await ifcOps.proposalBetween(meta.id, base), { changes: [], truncated: false, instances: 0, unexpressed: none }, 'nothing between the file and itself');
    // A table written into the model and a Python step, as the person makes them in Bearbeta.
    const walls = await model.rowsOf(meta.id, "select guid from data where typ = 'IfcWall' order by id");
    const guid = String(walls[0].guid);
    const table = await datasets.create({ name: 'Ifcforslagvarden', columns: [{ name: 'guid', type: 'text' }, { name: 'Pset_WallCommon.FireRating', type: 'text' }, { name: 'namn', type: 'text' }], rows: [[guid, 'EI90', 'Vägg X']] });
    created.push(table.id);
    await recipes.apply(meta.id, 'ifc_apply_table', { table: table.id, key: 'guid' });
    await recipes.apply(meta.id, 'ifc_python', { code: 'def step(model):\n    for w in model.by_type("IfcWall"):\n        w.Description = "prov"\n    return model' });
    const out = await ifcOps.proposalBetween(meta.id, base);
    assert.ok(out.changes.some((c) => c.guid === guid && !c.path && c.attribute === 'Name' && c.op === 'set' && c.new === 'Vägg X'), 'the name by the wall\'s GlobalId: ' + JSON.stringify(out.changes.slice(0, 6)));
    assert.ok(out.changes.some((c) => c.guid && /^HasProperties\[\d+\]$/.test(String(c.path)) && c.attribute === 'NominalValue' && c.new && c.new.type === 'IfcLabel' && c.new.value === 'EI90'), 'the property by its set\'s GlobalId and path');
    assert.equal(out.changes.filter((c) => c.attribute === 'Description' && c.new === 'prov').length, walls.length, 'every wall\'s description from the Python step');
    assert.ok(out.instances >= walls.length && !out.truncated, 'the instances changed');
    assert.deepEqual([out.unexpressed.created, out.unexpressed.deleted, out.unexpressed.geometry], [0, 0, 0], 'nothing created, deleted or reshaped: ' + JSON.stringify(out.unexpressed));
    // A new wall and a thicker slab: neither can be said in the form, and both are counted.
    await recipes.apply(meta.id, 'ifc_python', { code: 'import ifcopenshell.api\ndef step(model):\n    ifcopenshell.api.run("root.create_entity", model, ifc_class="IfcWall", name="Ny")\n    model.by_type("IfcSlab")[0].Representation.Representations[0].Items[0].Depth = 999.0\n    return model' });
    const more = await ifcOps.proposalBetween(meta.id, base);
    assert.equal(more.unexpressed.created, 1, 'the new wall: ' + JSON.stringify(more.unexpressed));
    assert.equal(more.unexpressed.geometry, 1, 'the slab\'s new shape');
    assert.equal(more.changes.length, out.changes.length, 'the other changes as before');
    return `${out.changes.length} changes`;
  }, 900000);

  for (const which of ['provhuset', 'planering']) test(`ifcopenshell: the wheel builds the core's case ${which} from its steps and gives the case's facts on this IfcOpenShell, the GlobalIds derived from its change set id too (fas 1 d, e)`, async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them, about 13 MB more for IfcOpenShell)';
    const conformance = D.require('tests/fixtures/conformance');
    const house = await conformance[which]();
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    await bridge.engine.writeFile('/tmp/provhuset.json', new TextEncoder().encode(JSON.stringify(house)).buffer);
    // The wheel's change set, the one the app previews and approves with, on the core's new model.
    const res = await bridge.run([
      'import json, ifcopenshell',
      'import dataspatium, ifc_model_ops',
      'case = json.load(open("/tmp/provhuset.json", encoding="utf-8"))',
      'import time',
      'model = ifc_model_ops.new_model(**case["base"])',
      'cs = dataspatium._ChangeSet(model, changeset_id=case.get("changeset_id"))',
      't = time.perf_counter()',
      'cs.apply(case["steps"])',
      'seconds = time.perf_counter() - t',
      'facts = ifc_model_ops.facts(model)',
      'if case.get("changeset_id") is not None: facts["global_ids"] = cs.global_ids()',
      'print(json.dumps({"errors": cs.findings()[1], "version": ifcopenshell.version, "seconds": round(seconds, 2), "facts": facts}))',
    ].join('\n'));
    const lines = stdoutOf(res).trim().split('\n');
    let out = null;
    try { out = JSON.parse(lines[lines.length - 1]); } catch (_e) { throw new Error('no facts printed: ' + JSON.stringify(res.entries.map((e) => (e.text || '').slice(0, 400)))); }
    assert.equal(out.errors, 0, 'no schema errors');
    const diff = conformance.differences(house.facts, out.facts);
    assert.deepEqual(diff.slice(0, 12), [], `the facts of IfcOpenShell ${out.version} against those written with ${house.made_with.ifcopenshell}`);
    assert.ok(which !== 'provhuset' || (house.changeset_id && house.facts.global_ids.length), 'Provhuset has a change set id, and its facts the GlobalIds derived from it');
    return `IfcOpenShell ${out.version}; ${house.steps.length} steps in ${out.seconds} s; ${(house.facts.global_ids || []).length} GlobalIds derived as with ${house.made_with.ifcopenshell}`;
  }, 900000);

  test('ifcopenshell: Hämta ur planen\'s steps write the plan, its limits and the property on IfcSite\'s own places, read back from the file, with no set of our own (P2)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them, about 13 MB more for IfcOpenShell)';
    const sf = D.require('data/site-facts');
    const writeTools = D.require('ai/write-tools');
    const cs = writeTools.create('site-facts');
    const facts = { plan: { beteckning: 'DP-7', namn: 'Provplanen', slag: 'detaljplan' }, limits: { height: 8, absolute: null, area: 200, coverage: 0.3 }, land: { label: 'Provby 1:1', layer: 'Fastigheter' } };
    for (const [tool, args] of sf.stepsOf(facts, 'SITEGLOBALIDPLACEHOLD0')) { const r = writeTools.call(cs, tool, args); assert.ok(r.ok, tool + ': ' + JSON.stringify(r)); }
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    await bridge.engine.writeFile('/tmp/sitesteps.json', new TextEncoder().encode(JSON.stringify(writeTools.toWheel(cs))).buffer);
    const res = await bridge.run([
      'import json, ifcopenshell, ifcopenshell.util.element as el',
      'import dataspatium, ifc_model_ops',
      'steps = open("/tmp/sitesteps.json", encoding="utf-8").read()',
      'model = ifc_model_ops.new_model(schema="IFC4X3_ADD2")',
      'site = model.by_type("IfcSite")[0]',
      'cs = dataspatium._ChangeSet(model)',
      'cs.apply(json.loads(steps.replace("SITEGLOBALIDPLACEHOLD0", site.GlobalId)))',
      'model.write("/tmp/sitesteps.ifc")',
      'back = ifcopenshell.open("/tmp/sitesteps.ifc")',
      'site = back.by_type("IfcSite")[0]',
      'docs = [[r.RelatingDocument.Identification, r.RelatingDocument.Name, r.RelatingDocument.Description] for r in site.HasAssociations if r.is_a("IfcRelAssociatesDocument")]',
      'psets = {k: {p: v for p, v in d.items() if p != "id"} for k, d in el.get_psets(site).items()}',
      'print(json.dumps({"errors": cs.findings()[1], "docs": docs, "psets": psets}))',
    ].join('\n'));
    const lines = stdoutOf(res).trim().split('\n');
    let out = null;
    try { out = JSON.parse(lines[lines.length - 1]); } catch (_e) { throw new Error('nothing printed: ' + JSON.stringify(res.entries.map((e) => (e.text || '').slice(0, 400)))); }
    assert.equal(out.errors, 0, 'no schema errors');
    assert.deepEqual(out.docs, [['DP-7', 'Provplanen', D.t('planbasis.detaljplan')]], 'the plan as an IfcDocumentReference on the site');
    assert.deepEqual(out.psets.Pset_SiteCommon, { BuildingHeightLimit: 8, BuildableArea: 200, SiteCoverageRatio: 0.3 }, 'the limits in Pset_SiteCommon');
    assert.equal(out.psets.Pset_LandRegistration.LandID, 'Provby 1:1', 'the property in Pset_LandRegistration');
    assert.deepEqual(Object.keys(out.psets).filter((k) => !k.startsWith('Pset_')), [], 'no set of our own: ' + JSON.stringify(Object.keys(out.psets)));
    return 'ok';
  }, 900000);

  test('ifcopenshell: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();

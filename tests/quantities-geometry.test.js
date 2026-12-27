// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for base quantities measured on the geometry (PLAN 19 a, B-194): the change set step compute_quantities, which ifc-model-ops
 * catalogue 1.37.0 brings (its core measures with ifc5d's IfcOpenShell calculator). Until the app's copy of the catalogue has the
 * operation, the write tools refuse it and neither *Räkna mängder* in Ändra de markerade nor *Räkna mängder i modellen* under Mängder
 * in Analysera shows; with it (put into the catalogue's tool list for the test) the step is built and described in Swedish and
 * English, the marked elements' steps keep within max_ids, the whole model's step goes to the model's change set in Bearbeta, and the
 * bridge fetches ifc5d, pinned on PyPI with its digest, only for a change set that holds the step. With the real Pyodide (`?python=1`
 * or cached components) ifc5d is fetched by its digest and measures a model the app made as the core does.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const ensureAi = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  /** The catalogue 1.37.0 tool, as tools/model_ops.py writes it, put into the app's list while `fn` runs. */
  async function withTool(fn) {
    const writeTools = D.require('ai/write-tools');
    if (writeTools.has('compute_quantities')) return fn();
    const tool = { name: 'compute_quantities', description: 'Measure base quantities on the geometry.', parameters: { type: 'object', properties: { ids: { type: ['array', 'null'], items: { type: ['integer', 'string'] } } } } };
    writeTools.TOOLS.push(tool);
    try { return await fn(); } finally { writeTools.TOOLS.splice(writeTools.TOOLS.indexOf(tool), 1); }
  }

  test('quantities: ifc5d is pinned on PyPI with its digest after IfcOpenShell, and fetched only for a change set that measures', async (assert) => {
    const catalog = D.require('engines/python/catalog');
    const { changesetPackages } = D.require('data/python-bridge');
    await catalog.load();
    const w = catalog.info('ifc5d');
    assert.ok(w && /^https:\/\/files\.pythonhosted\.org\/packages\/.+\/ifc5d-0\.9\.0-py3-none-any\.whl$/.test(w.url) && catalog.pinnedNet(w.url), 'the unchanged wheel from PyPI: ' + JSON.stringify(w));
    assert.ok(/^[0-9a-f]{64}$/.test(w.sha256) && w.size > 0, 'its digest and size');
    assert.deepEqual(w.imports, ['ifc5d']);
    assert.ok(w.depends.includes('ifcopenshell') && w.order > catalog.info('ifcopenshell-geometry-kernel-opencascade').order, 'installed after the whole of IfcOpenShell');
    assert.ok(catalog.closure(['ifc5d']).includes('ifcopenshell-geometry-kernel-opencascade'), 'ifc5d brings IfcOpenShell and its geometry kernel');
    assert.deepEqual(changesetPackages([{ tool: 'create_wall' }]), ['ifcopenshell']);
    assert.deepEqual(changesetPackages([{ tool: 'create_wall' }, { tool: 'compute_quantities' }]), ['ifcopenshell', 'ifc5d']);
    assert.deepEqual(changesetPackages(null), ['ifcopenshell']);
  });

  test('quantities: a step that may have to measure an opening takes ifc5d along and goes on without it, but never without IfcOpenShell (P-3140)', async (assert) => {
    const catalog = D.require('engines/python/catalog'); const { PythonBridge, changesetPackages, asidePackages } = D.require('data/python-bridge'); const { ConsentError } = D.require('platform/consent');
    const of = (/** @type {string[]} */ ...tools) => { const steps = tools.map((tool) => ({ tool })); return [changesetPackages(steps), asidePackages(steps)]; };
    for (const tool of ['edit_type', 'swap_fill', 'move_opening', 'edit_element']) assert.deepEqual(of('create_wall', tool), [['ifcopenshell'], ['ifc5d']], tool);
    assert.deepEqual(of('create_dormer', 'create_slab_opening', 'delete_elements'), [['ifcopenshell'], []]); assert.deepEqual(asidePackages(/** @type {any} */ (null)), []);
    assert.deepEqual(of('edit_type', 'compute_quantities'), [['ifcopenshell', 'ifc5d'], []], 'compute_quantities still needs it');
    const real = catalog.ensurePackages; const asked = /** @type {any[]} */ ([]); let fails = /** @type {(name: string) => Error|null} */ (() => null); let ran = 0;
    const engine = () => ({ on() { return this; }, async start() { return this; }, async mkdir() {}, async writeFile() {}, async readFile() { return new Uint8Array([1]); }, async listdir() { return []; }, async unlink() {}, async shipAssets() { return []; },
      async loadPackages(/** @type {string[]} */ n) { return n; }, async run() { return { ok: true, value: null }; }, async evalJson(/** @type {string} */ code) { if (!code.includes('_ifc_changeset(')) return null; ran++; return { changed: 1 }; }, interrupt() {}, async close() {} });
    catalog.ensurePackages = async (/** @type {string[]} */ names, /** @type {any} */ o) => { asked.push([names, o.ask]); const err = names.map(fails).find(Boolean); if (err) throw err; return { packages: names, assets: [] }; };
    /** One change set in a Python of its own, or in `b`: whether it ran, and what was asked for. @param {string} tool @param {any} [o] @param {any} [b] */
    const go = async (tool, o = {}, b = new PythonBridge({ createEngine: () => /** @type {any} */ (engine()) })) => {
      asked.length = 0; ran = 0; const err = await b.runIfcChangeset([{ tool }], { ifc: new Uint8Array([1]), name: 'hus.ifc', maxId: 1 }, o).then(() => null, (/** @type {any} */ e) => e); return { ran, err, names: asked.map((x) => x[0]), b };
    };
    const no = (/** @type {string} */ which, /** @type {string} */ how) => (/** @type {string} */ name) => (name === which ? new ConsentError('components', how) : null);
    try {
      let got = await go('swap_fill'); assert.deepEqual([got.ran, got.err, got.names], [1, null, [['ifcopenshell'], ['ifc5d']]], 'fetched the usual way, on its own');
      got = await go('edit_element', {}, got.b); assert.deepEqual([got.ran, got.names], [1, [['ifcopenshell']]], 'once for each Python');
      for (const [why, err, o] of /** @type {[string, any, any][]} */ ([['a no', no('ifc5d', 'denied'), {}], ['no network', (/** @type {string} */ n) => (n === 'ifc5d' ? new TypeError('Failed to fetch') : null), {}], ['a run that may not ask', no('ifc5d', 'unattended'), { ask: false }]])) {
        fails = err; got = await go('edit_type', o); assert.deepEqual([got.ran, got.err, got.names], [1, null, [['ifcopenshell'], ['ifc5d']]], why);
        got = await go('edit_type', {}, got.b); assert.equal(got.names.length, o.ask === false ? 2 : 1, why + ': a person is not asked twice, and is asked when nobody was');
      }
      fails = no('ifcopenshell', 'unattended'); got = await go('edit_type', { ask: false }); assert.ok(got.err && got.err.name === 'ConsentError' && got.ran === 0, 'IfcOpenShell stops it');
      fails = no('ifc5d', 'unattended'); got = await go('compute_quantities', { ask: false }); assert.ok(got.err && got.err.name === 'ConsentError' && got.ran === 0, 'and ifc5d the step that is nothing without it');
    } finally { catalog.ensurePackages = real; }
    return 'ok';
  });

  test('quantities: Python fetches ifc5d by its digest, and its IfcOpenShell calculator measures a model the app made as the core does', async (assert) => {
    const catalog = D.require('engines/python/catalog');
    const { bridge } = D.require('data/python-bridge');
    const wantReal = (() => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } })();
    if (!wantReal && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    await bridge.ensurePackages(['ifcopenshell']); const started = performance.now(); await bridge.ensurePackages(['ifc5d']); const fetched = Math.round(performance.now() - started);
    // One thread: Pyodide says one processor, and IfcOpenShell's geometry iterator with more threads never returns in WebAssembly.
    const run = await bridge.run([
      'import json, os, multiprocessing, time',
      'import ifcopenshell, ifcopenshell.util.element as el, ifcopenshell.geom, ifcopenshell.api.pset',
      'began = time.time()',
      'import ifc5d.qto as qto',
      'imported = time.time() - began',
      'D = _dataspatium',
      'os.makedirs("/data/step", exist_ok=True)',
      'ops = [{"tool": "create_wall", "storey": "Plan 1", "start": [0, 0], "end": [6, 0], "thickness": 0.2, "height": 3, "name": "W1"},',
      '       {"tool": "create_slab", "storey": "Plan 1", "outline": [[0, 0], [6, 0], [6, 4], [0, 4]], "thickness": 0.25, "name": "S1"},',
      '       {"tool": "create_opening", "wall_id": "new-1", "offset": 2, "width": 1, "height": 2.1, "sill": 0, "fill": "door", "name": "D1"}]',
      'out = {"cpus": multiprocessing.cpu_count()}',
      'for schema in ("IFC4", "IFC4X3_ADD2"):',
      '    path = "/data/step/qto-%s.ifc" % schema',
      '    D._ifc_new_model(schema, json.dumps({"storey": "Plan 1"}), path)',
      '    m = ifcopenshell.open(path)',
      '    D._ChangeSet(m).apply(ops)',
      '    wall = [e for e in m.by_type("IfcWall") if e.Name == "W1"][0]',
      '    rules = qto.rules["IFC4X3QtoBaseQuantities" if schema.startswith("IFC4X3") else "IFC4QtoBaseQuantities"]',
      '    got = qto.quantify(m, {wall}, rules)[wall]["Qto_WallBaseQuantities"]',
      '    core = {k: v for k, v in el.get_pset(wall, "Qto_WallBaseQuantities").items() if k != "id"}',
      '    out[schema] = {"measured": {k: round(v, 6) for k, v in got.items()}, "core": {k: round(v, 6) for k, v in core.items()}}',
      '# An opening of a form the core does not reckon itself, whose old quantities it counts anew with ifc5d (P-3140)',
      'opening = m.by_type("IfcOpeningElement")[0]',
      'solid = opening.Representation.Representations[0].Items[0]',
      'opening.Representation.Representations[0].Items = [m.createIfcBooleanResult("UNION", solid, solid)]',
      'made = ifcopenshell.api.pset.add_qto(m, product=opening, name="Qto_OpeningElementBaseQuantities")',
      'made.MethodOfMeasurement = "BaseQuantities"',
      'ifcopenshell.api.pset.edit_qto(m, qto=made, properties={"Width": 9.0, "Height": 9.0, "Depth": 9.0, "Area": 9.0, "Volume": 9.0})',
      'cs = D._ChangeSet(m)',
      'cs.leave_behind(opening, *cs.OPENING_KEYS)',
      'began = time.time()',
      'cs.count_left()',
      'out["opening"] = {"names": sorted(q.Name for q in made.Quantities), "old": sum(q[3] == 9.0 for q in made.Quantities), "ms": round((time.time() - began) * 1000), "import_ms": round(imported * 1000)}',
      'print(json.dumps(out))',
    ].join('\n'));
    const error = run.entries.find((e) => e.kind === 'error');
    assert.ok(!error, 'ifc5d ran: ' + (error && error.text));
    const facts = JSON.parse(run.entries.filter((e) => e.kind === 'stdout').map((e) => e.text).join('').trim().split('\n').pop() || 'null');
    assert.equal(facts.cpus, 1, 'one thread for the iterator');
    for (const schema of ['IFC4', 'IFC4X3_ADD2']) {
      const f = facts[schema];
      for (const [k, v] of Object.entries(f.core)) assert.ok(Math.abs(f.measured[k] - Number(v)) < 1e-6, `${schema} ${k}: measured ${f.measured[k]}, the core's ${v}`);
      assert.ok(f.measured.NetVolume < f.measured.GrossVolume, schema + ': net without the door\'s opening');
    }
    assert.deepEqual([facts.opening.names, facts.opening.old], [['Area', 'Depth', 'Height', 'Volume', 'Width'], 0], 'all of an unusual opening is counted anew');
    return `ifc5d: ${fetched} ms to fetch and install, ${facts.opening.import_ms} ms to import, ${facts.opening.ms} ms for an opening`;
  }, 300000);

  test('quantities: compute_quantities is refused until the catalogue has it, and then built for ids or the whole model and described', async (assert) => {
    const writeTools = D.require('ai/write-tools');
    const i18n = D.require('ui/i18n');
    if (!writeTools.has('compute_quantities')) {
      const cs = writeTools.create('q');
      assert.ok(/no operation compute_quantities/.test(String(writeTools.call(cs, 'compute_quantities', { ids: null }).error)), 'catalogue 1.36.0 has no such operation');
    }
    await withTool(async () => {
      const cs = writeTools.create('q');
      writeTools.call(cs, 'create_wall', { storey: 'Plan 1', start: [0, 0], end: [4, 0], thickness: 0.2, height: 3, name: 'A', type: null, partition: null, load_bearing: null, status: null });
      const all = writeTools.call(cs, 'compute_quantities', { ids: null });
      const some = writeTools.call(cs, 'compute_quantities', { ids: [12, 'new-1', '2O2Fr$t4X7Zf8NOew3FLOH'] });
      assert.ok(all.ok && some.ok, JSON.stringify([all, some]));
      assert.deepEqual(cs.ops.slice(1), [{ tool: 'compute_quantities' }, { tool: 'compute_quantities', ids: [12, 'new-1', '2O2Fr$t4X7Zf8NOew3FLOH'] }], 'ids only when given');
      assert.ok(writeTools.call(cs, 'compute_quantities', { ids: ['new-9'] }).error, 'a ref the change set has not made is refused');
      assert.ok(writeTools.call(cs, 'compute_quantities', { ids: [] }).error, 'an empty list is refused, null is the whole model');
      const was = i18n.language();
      try {
        await i18n.loadLanguage('sv'); i18n.setLanguage('sv', { persist: false });
        assert.equal(writeTools.describe(cs.ops[1]), 'Räkna basmängder ur geometrin för alla element och rum i modellen');
        assert.equal(writeTools.describe(cs.ops[2]), 'Räkna basmängder ur geometrin för 12, new-1, 2O2Fr$t4X7Zf8NOew3FLOH');
        await i18n.loadLanguage('en'); i18n.setLanguage('en', { persist: false });
        assert.equal(writeTools.describe(cs.ops[1]), 'Measure base quantities on the geometry of every element and space in the model');
      } finally { i18n.setLanguage(was, { persist: false }); }
    });
  });

  test('quantities: Räkna mängder in Ändra de markerade shows with the operation and adds steps of at most max_ids elements', async (assert) => {
    await ensureAi();
    const t = D.require('ui/i18n').t;
    const ifcOps = D.require('data/ifc-ops');
    const batch = D.require('ui/bearbeta/elements-batch');
    const max = D.require('ai/model-ops').LIMITS.max_ids;
    const many = Array.from({ length: max + 3 }, (_, i) => ({ id: i + 1, typ: 'IfcWall' }));
    const got = batch.stepsFor(many, { IfcWall: [] }, { quantities: true });
    assert.deepEqual(got.steps.map((s) => [s.tool, s.args.ids.length]), [['compute_quantities', max], ['compute_quantities', 3]], 'split at max_ids');
    assert.deepEqual(batch.stepsFor(many.slice(0, 2), { IfcWall: [] }, {}).steps, [], 'nothing without the choice');
    const real = ifcOps.templatesOf;
    ifcOps.templatesOf = async (_id, ids) => ids.map(() => []);
    const settled = (b) => new Promise((resolve) => { const tick = () => (b.state.loading ? setTimeout(tick, 20) : resolve(b)); tick(); });
    const added = [];
    const open = () => settled(batch.create({ datasetId: 'q', elements: [{ id: 1, typ: 'IfcWall' }, { id: 2, typ: 'IfcBuildingElementProxy' }], add: (name, args) => { added.push([name, args]); return { ok: true }; }, onDone: () => {} }));
    try {
      const before = await open();
      if (!D.require('ai/write-tools').has('compute_quantities')) {
        assert.ok(!before.el.querySelector('[data-model-batch-quantities]'), 'no switch before the catalogue has the operation');
        assert.equal(await before.apply(), 0);
        assert.equal(before.state.error, t('model.batch.err.none'), 'the old words while it cannot be chosen');
      }
      await withTool(async () => {
        const b = await open();
        const sw = /** @type {any} */ (b.el.querySelector('[data-model-batch-quantities]'));
        assert.ok(sw, 'the switch');
        assert.equal(await b.apply(), 0);
        assert.equal(b.state.error, t('model.batch.err.none.quantities'), 'the words name it too');
        sw.checked = true; sw.dispatchEvent(new Event('change'));
        assert.equal(await b.apply(), 1);
        assert.deepEqual(added, [['compute_quantities', { ids: [1, 2] }]], 'every marked element, whatever its class');
      });
    } finally { ifcOps.templatesOf = real; }
  }, 30000);

  test('quantities: Räkna mängder i modellen under Mängder hands the whole model\'s step to its change set in Bearbeta', async (assert) => {
    const importer = D.require('io/import');
    const datasets = D.require('data/datasets');
    const fixtures = D.require('tests/fixtures/ifc');
    const ds = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Mängdhuset');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 3000, 'the dataset');
      await new Promise((resolve, reject) => D.ensure(['analysera'], resolve).catch(reject));
      await withTool(async () => {
        const asked = [];
        const set = shell.store.set.bind(shell.store);
        shell.store.set = (patch) => { if (patch && patch.openModelAi) asked.push(patch.openModelAi); return set(patch); };
        try {
          shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'quantities' } });
          shell.activate('analysera');
          const button = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('[data-model-quantities-compute]'), 30000, 'the button'));
          button.click();
          assert.deepEqual(asked, [{ datasetId: ds.id, mode: 'change', steps: [{ tool: 'compute_quantities', args: { ids: null } }] }]);
          await waitFor(() => shell.store.get().openModelAi === null, 30000, 'the model view took the step');
        } finally { shell.store.set = set; }
      });
    } finally { root.remove(); await datasets.remove(ds.id).catch(() => {}); }
  }, 120000);
})();

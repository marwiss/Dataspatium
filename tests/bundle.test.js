// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for sharing bundles: selective export and restore that skips what already exists. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const charts = D.require('viz/charts');
  const builder = D.require('viz/vega-builder');
  const workspace = D.require('data/workspace');
  const zip = D.require('platform/storage/zip');
  const created = []; const chartIds = [];

  test('bundle: a package holds the chosen datasets and objects; restoring skips what exists and brings back what is missing', async (assert) => {
    const a = await importer.run(new File(['kommun;befolkning\nStockholm;984748\nGöteborg;596841\n'], 'a.csv'), {}, null, 'Paket A');
    const b = await importer.run(new File(['x;y\n1;2\n'], 'b.csv'), {}, null, 'Paket B');
    created.push(a.id, b.id);
    const chart = charts.create('vega', a, 'Paketdiagram');
    chart.vega.state = builder.defaultState('bar', await datasets.columns(a.id));
    const savedChart = await charts.save(chart);
    chartIds.push(savedChart.id);
    const before = (await datasets.get(a.id)).updatedAt;
    const res = await workspace.bundle({ name: 'Testpaket', datasetIds: [a.id], include: { charts: true, dashboards: false, documents: false, notebooks: false } });
    assert.equal((await datasets.get(a.id)).updatedAt, before, 'to share is no change of the dataset');
    assert.ok((await datasets.log(a.id)).some((e) => e.action === 'shared'), 'but it is noted in its history');
    assert.equal(res.counts.datasets, 1);
    const entries = await zip.readZip(res.blob);
    const paths = Object.keys(entries);
    assert.ok(paths.includes(`datasets/${a.id}.sqlite`), 'chosen dataset included');
    assert.ok(!paths.includes(`datasets/${b.id}.sqlite`), 'other dataset left out');
    assert.ok(paths.includes(`charts/${savedChart.id}.viz.json`), 'chart included');
    const manifest = JSON.parse(new TextDecoder().decode(entries['manifest.json']));
    assert.equal(manifest.kind, 'bundle');
    assert.equal(manifest.name, 'Testpaket');
    assert.equal(manifest.datasets.length, 1, 'manifest lists only the chosen dataset');
    // Restoring into the same workspace: everything exists already.
    const r1 = await workspace.restore(res.blob);
    assert.equal(r1.imported.length, 0, 'no duplicate dataset');
    assert.equal(r1.charts.length, 0, 'no duplicate chart');
    assert.ok(r1.existing >= 2, 'existing counted: ' + r1.existing);
    // After deleting the dataset and the chart, the package brings both back with the same dataset id.
    await datasets.remove(a.id); created.splice(created.indexOf(a.id), 1);
    await charts.remove(savedChart.id); chartIds.splice(chartIds.indexOf(savedChart.id), 1);
    const r2 = await workspace.restore(res.blob);
    assert.equal(r2.imported.length, 1);
    assert.equal(r2.imported[0].id, a.id, 'same dataset id as before');
    created.push(a.id);
    assert.equal(r2.charts.length, 1);
    chartIds.push(r2.charts[0].id);
    assert.equal(r2.charts[0].datasetId, a.id, 'chart re-linked to the dataset by name');
    assert.equal((await datasets.query(a.id)).length, 2);
    return paths.join(', ');
  }, 60000);

  test('bundle: a backup restored beside what is here points its lists and flows at the datasets it brought', async (assert) => {
    await D.ensure(['flows']); const lists = D.require('data/lists'); const flows = D.require('data/flows');
    const a = await importer.run(new File(['kommun;befolkning\nStockholm;984748\n'], 'a.csv'), {}, null, 'Kopia A'); created.push(a.id);
    const bytes = async (o) => new TextEncoder().encode(typeof o === 'string' ? o : JSON.stringify(o));
    const list = await lists.save({ name: 'Kopians lista', datasetId: a.id, kind: 'query', spec: { from: { datasetId: a.id }, joins: [{ datasetId: a.id }, { datasetId: 'ds_annan' }] } });
    const flow = await flows.save({ name: 'Kopians flöde', steps: [{ type: 'each', params: { items: '', dataset: a.id }, steps: [{ type: 'export', params: { datasetId: a.id, format: 'csv' } }] }] });
    const got = await workspace.restoreEntries({ [`datasets/${a.id}.sqlite`]: new Uint8Array(await datasets.exportBytes(a.id)), 'lists/l.list.json': await bytes(lists.exportJson(list)), 'flows/f.flow.json': await bytes(flows.exportJson(flow)) });
    try {
      const id = got.imported[0].id; assert.ok(id !== a.id, 'a dataset of its own');
      assert.deepEqual([got.lists[0].datasetId, got.lists[0].spec.from.datasetId, got.lists[0].spec.joins.map((j) => j.datasetId)], [id, id, [id, 'ds_annan']]);
      assert.deepEqual([got.flows[0].steps[0].params.dataset, got.flows[0].steps[0].steps[0].params.datasetId], [id, id]);
      assert.equal((await lists.get(list.id)).datasetId, a.id, 'the one here stays');
    } finally {
      for (const m of got.imported) created.push(m.id);
      for (const l of got.lists.concat([list])) await lists.remove(l.id);
      for (const f of got.flows.concat([flow])) await flows.remove(f.id);
    }
    return JSON.stringify(got.skipped);
  }, 60000);

  test('bundle: a file from somebody else writes over no script here, brings no place or id that is a path, and its names change nothing in the app', async (assert) => {
    await D.ensure(['flows', 'import', 'step']); const idb = D.require('platform/storage/idb'); const enc = (/** @type {any} */ o) => new TextEncoder().encode(JSON.stringify(o));
    const own = { id: 'sc_prov_eget', name: 'Mitt skript', language: 'python', code: 'print(1)', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }; await idb.putScript(own);
    const file = (/** @type {string} */ name, /** @type {string} */ code) => enc({ kind: 'script', id: own.id, name, language: 'python', code }); const extra = /** @type {string[]} */ ([]); let flow = /** @type {any} */ (null);
    try {
      const flows = D.require('data/flows'); flow = await flows.save({ name: 'Provflöde skript', steps: [{ type: 'code', params: { scriptId: own.id } }] }); const text = JSON.parse(flows.exportJson(flow)); await flows.remove(flow.id);
      const got = await workspace.restoreEntries({ 'flows/f.flow.json': enc(text), 'scripts/s.script.json': file('Annat', 'print(2)') }); extra.push(got.scripts[0].id); flow = got.flows[0];
      assert.equal((await idb.getScript(own.id)).code, 'print(1)', 'the person\'s own stays'); assert.ok(got.scripts[0].id !== own.id); assert.equal(flow.steps[0].params.scriptId, got.scripts[0].id, 'the flow goes with its script');
      const n = (await idb.listScripts()).length; await workspace.restoreEntries({ 'scripts/s.script.json': file(own.name, own.code) }); assert.equal((await idb.listScripts()).length, n, 'the same one is not doubled');
      // A dataset's file: an id that is a path, a place and a mark of the trash.
      const a = await importer.run(new File(['x\n1\n'], 'x.csv'), {}, null, 'Konstig fil'); const engine = (await datasets.ensureOpen(a.id)).engine;
      for (const [k, v] of [['id', 'out/../x'], ['place', 'p'], ['placeFile', 'x.sqlite'], ['trashed', '{"at":"2026-01-01"}'], ['versions', '[]']]) await engine.run('insert or replace into _meta (key, value) values (?, ?)', [k, v]);
      const bytes = await engine.export(); await datasets.remove(a.id); const meta = await datasets.importBytes(bytes); created.push(meta.id);
      assert.ok(/^ds_\w+$/.test(meta.id), meta.id); assert.deepEqual(['place', 'placeFile', 'trashed', 'versions'].filter((k) => { const v = meta[k]; return Array.isArray(v) ? v.length : v; }), []); assert.ok((await datasets.list()).some((d) => d.id === meta.id));
      // Names in a ZIP and in an IFC file that JavaScript has a meaning for.
      await D.require('io/importers/shapefile').preview(new File([await zip.createZip({ '__proto__.shp': new Uint8Array([1, 2]) })], 'namn.zip')).catch(() => null); assert.equal(/** @type {any} */ ({}).shp, undefined);
      const ifc = D.require('tests/fixtures/ifc').ifcText({ walls: 1 }); const set = /IFCPROPERTYSET\('[^']*',[^,]*,'([^']*)'/.exec(ifc)[1];
      // The reader's own worker, which also says what every object there has: the same before the file as after it.
      const probe = function dmProbe() { const read = self.onmessage; self.onmessage = (ev) => { if (ev.data.type === 'names') self.postMessage({ names: Object.getOwnPropertyNames(Object.prototype).sort() }); else /** @type {any} */ (read)(ev); }; };
      const worker = D.workers.create({ namespace: 'ifc-step', source: D.require('data/ifc-step-worker').source() + D.workers.functionSource(probe), name: 'ifc-step-prov' });
      const said = (/** @type {string} */ key, /** @type {any} */ msg) => new Promise((resolve, reject) => { worker.onerror = (/** @type {any} */ e) => reject(new Error(String(e.message))); worker.onmessage = (/** @type {any} */ ev) => { const m = ev.data || {}; if (m.ok === false) reject(new Error(m.error)); else if (m[key]) resolve(m[key]); }; if (msg) worker.postMessage(msg); });
      try {
        await said('ready', null); const names = await said('names', { type: 'names' });
        assert.ok(await said('tables', { id: 1, type: 'tables', bytes: new TextEncoder().encode(ifc.split("'" + set + "'").join("'__proto__'")).buffer }), 'the file is read');
        assert.deepEqual(await said('names', { type: 'names' }), names);
      } finally { worker.terminate(); }
    } finally {
      for (const k of ['shp', 'dbf']) delete /** @type {any} */ (Object.prototype)[k];
      for (const id of [own.id, ...extra]) await idb.deleteScript(id); if (flow) await D.require('data/flows').remove(flow.id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('bundle: the tables also as a Frictionless data package inside the bundle, from the reviewed copies, and the bundle still opens as one', async (assert) => {
    const a = await importer.run(new File(['namn;personnummer;belopp\nAnna;19800101-1234;12,5\nBo;19790202-2345;7\n'], 'pn.csv'), {}, null, 'Paket med data');
    created.push(a.id);
    const res = await workspace.bundle({ name: 'Datapaket', datasetIds: [a.id], include: { charts: false, dashboards: false, documents: false, notebooks: false }, datapackage: true,
      transform: { [a.id]: { drop: ['personnummer'], hash: [], mask: [], side: {} } } });
    const entries = await zip.readZip(res.blob);
    const descriptor = JSON.parse(new TextDecoder().decode(entries['datapackage/datapackage.json']));
    assert.equal(descriptor.resources.length, 1);
    const r = descriptor.resources[0];
    assert.deepEqual(r.schema.fields.map((f) => [f.name, f.type]), [['namn', 'string'], ['belopp', 'number']], 'the reviewed copy: the dropped column is not there');
    const csv = new TextDecoder().decode(entries['datapackage/' + r.path]);
    assert.ok(csv.startsWith('namn,belopp') && csv.includes('Anna,12.5') && !csv.includes('19800101'), csv);
    // The bundle is still a bundle, and the data package in it reads as one.
    assert.equal(await D.require('io/import-pipeline').zipKind(new File([res.blob], 'paket.zip')), 'bundle');
    const dp = await D.ensure(['import'], () => D.require('io/datapackage'));
    assert.ok(await dp.sniff(new File([await zip.createZip({ 'datapackage/datapackage.json': entries['datapackage/datapackage.json'], ['datapackage/' + r.path]: entries['datapackage/' + r.path] })], 'dp.zip')), 'the folder alone is a data package');
    const plain = await workspace.bundle({ name: 'Utan', datasetIds: [a.id], include: {} });
    assert.ok(!Object.keys(await zip.readZip(plain.blob)).some((x) => x.startsWith('datapackage/')), 'only when asked');
    return 'ok';
  });

  test('bundle: cleanup', async (assert) => {
    for (const id of chartIds) { try { await charts.remove(id); } catch (_err) { /* ignore */ } }
    for (const id of created) { try { await datasets.remove(id); } catch (_err) { /* ignore */ } }
    assert.ok(true);
  });
})();

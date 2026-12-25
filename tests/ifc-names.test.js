// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the names of IFC's classes (P-1703, data/ifc-names): every class of the three schemas is written as its schema writes it, in
 * the list and by the STEP reader; and a dataset, a version, an undo and what a person has saved from when some were written wrong are
 * put right as they are read, without a change to the dataset. No network calls and no Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const RELEASES = ['IFC2X3', 'IFC4', 'IFC4X3'];

  /** The classes' names in the schema tables the app carries, read in a worker of its own. */
  async function schemas() {
    function dataspatiumSchemaNames() {
      const g = /** @type {any} */ (self);
      g.onmessage = (/** @type {any} */ ev) => Promise.all(ev.data.map((/** @type {string} */ r) => g.IfcLiteValidate.loadSchema(r))).then((list) => g.postMessage({ names: list.map((s) => Object.values(s.meta.entities).map((/** @type {any} */ e) => e.name)) }));
      g.postMessage({ ready: true });
    }
    const source = (await D.assets.loadText('ifc-lite-validate/validate.js')) + '\n' + D.workers.functionSource(dataspatiumSchemaNames); const worker = D.workers.create({ namespace: 'schema-names', source, name: 'schema-names' });
    try { return await new Promise((resolve, reject) => { worker.onerror = (/** @type {any} */ e) => reject(new Error(e.message)); worker.onmessage = (/** @type {any} */ ev) => { if (ev.data.ready) worker.postMessage(RELEASES); else resolve(ev.data.names); }; }); } finally { worker.terminate(); }
  }

  test('ifc names: every class of IFC2X3, IFC4 and IFC 4.3 is written as its schema writes it (P-1703)', async (assert) => {
    const names = D.require('data/ifc-names'); const lists = /** @type {string[][]} */ (await schemas()); assert.ok(lists.length === 3 && lists.every((x) => x.length > 600), lists.map((x) => x.length).join());
    const all = Array.from(new Set(lists.flat())); assert.deepEqual(all.filter((n) => names.of(n.toUpperCase()) !== n), [], 'the list');
    // One record of each class, whatever is in it: the reader counts them by name.
    const guid = (/** @type {number} */ i) => String(i).padStart(22, '0'); const text = ['ISO-10303-21;', 'HEADER;', "FILE_SCHEMA(('IFC4X3_ADD2'));", 'ENDSEC;', 'DATA;', ...all.map((n, i) => `#${i + 1}=${n.toUpperCase()}('${guid(i)}');`), `#${all.length + 1}=IFCSPACESHIPWALL('${guid(all.length)}');`, 'ENDSEC;', 'END-ISO-10303-21;'].join('\n');
    const rows = /** @type {any[]} */ ([]); await D.ensure(['step'], () => D.require('data/ifc-step')).then((s) => s.tables(new TextEncoder().encode(text), { onRows: (/** @type {string} */ table, /** @type {any[]} */ list) => { if (table === 'entities') rows.push(...list); } }));
    const read = new Map(rows.map((r) => [Number(r[0]), r[1]])); assert.equal(read.size, all.length + 1); assert.deepEqual(all.filter((n, i) => read.get(i + 1) !== n), [], 'the reader');
    assert.equal(read.get(all.length + 1), 'IfcSpaceShipwall', 'a class no schema has is split where it can be');
    return 'ok';
  }, 60000);

  test('ifc names: texts and keys that were kept are put right, and nothing else is touched (P-1703)', async (assert) => {
    const names = D.require('data/ifc-names'); const bytes = new Uint8Array([1]); const day = new Date(0);
    const was = { sql: "select * from data where typ in ('IfcSpaceHeatEr', 'IfcWall')", colours: { IfcCooledbeam: '#111', IfcWall: '#222' }, list: ['IfcLiquidterminal', 'IFCSPACEHEATER', 'IfcOwnthing', 'MinIfcCooledbeam', 7, null], bytes, day };
    assert.deepEqual(names.rightIn(was), { sql: "select * from data where typ in ('IfcSpaceHeater', 'IfcWall')", colours: { IfcCooledBeam: '#111', IfcWall: '#222' }, list: ['IfcLiquidTerminal', 'IFCSPACEHEATER', 'IfcOwnthing', 'MinIfcCooledbeam', 7, null], bytes, day });
    assert.ok(was.bytes === bytes && was.day === day); assert.deepEqual([names.rightIn(null), names.rightIn(3), names.rightIn(undefined)], [null, 3, undefined]);
    const idb = D.require('platform/storage/idb'); const key = 'test.ifc-names';
    try { await idb.setSetting(key, { typ: 'IfcSpaceHeatEr' }); assert.deepEqual(await idb.getSetting(key, null), { typ: 'IfcSpaceHeater' }); } finally { await idb.deleteSetting(key); }
    return 'ok';
  });

  test('ifc names: a model saved with the wrong names is right when it is opened, unchanged, also its versions and its undo (P-1703)', async (assert) => {
    const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb'); const m = D.require('tests/fixtures/small-ifc').start({ name: 'radiator.ifc' });
    const heater = m.add(`IFCSPACEHEATER('${m.G()}',$,'Radiator',$,$,#${m.place()},$,$,.RADIATOR.)`); m.contain(m.storeys[0], [heater]); m.add(`IFCSPACEHEATERTYPE('${m.G()}',$,'Typ',$,$,$,$,$,$,.RADIATOR.)`);
    const id = (await D.require('io/import').run(m.file(), { format: 'model' }, null, 'radiator')).id;
    const one = async (/** @type {string} */ sql) => { const r = await (await datasets.ensureOpen(id)).engine.exec(sql); return r[0] ? r[0].values.map((/** @type {any[]} */ x) => x[0]) : []; };
    try {
      assert.deepEqual(await one("select typ from data where namn = 'Radiator'"), ['IfcSpaceHeater']); assert.deepEqual(await one("select value from _meta where key = 'ifcNames'"), ['1'], 'a model read now needs no going through');
      // As it was saved before: in the table, the entities, the facts and the record.
      const h = await datasets.ensureOpen(id); const old = (/** @type {any} */ x) => JSON.parse(JSON.stringify(x).replace(/IfcSpaceHeaterType/g, 'IfcSpaceHeatErtype').replace(/IfcSpaceHeater\b/g, 'IfcSpaceHeatEr'));
      await h.engine.run("update data set typ = 'IfcSpaceHeatEr' where typ = 'IfcSpaceHeater'"); await h.engine.run("update _entities set typ = replace(replace(typ, 'IfcSpaceHeaterType', 'IfcSpaceHeatErtype'), 'IfcSpaceHeater', 'IfcSpaceHeatEr')");
      await h.engine.run("delete from _meta where key = 'ifcNames'"); h.meta.model = old(h.meta.model); h.meta.savedViews = [{ name: 'Värme', typ: ['IfcSpaceHeatEr'] }]; await h.engine.run("insert or replace into _meta (key, value) values ('model', ?)", [JSON.stringify(h.meta.model)]);
      await datasets.save(id); await datasets.snapshot(id, 'före'); const bytes = await h.engine.export(); const at = (await datasets.get(id)).updatedAt; datasets.close(id);

      const now = await datasets.get(id); assert.ok(JSON.stringify(now.model).includes('IfcSpaceHeaterType') && !/HeatEr/.test(JSON.stringify(now)), 'the record'); assert.deepEqual(now.savedViews[0].typ, ['IfcSpaceHeater']);
      assert.deepEqual([await one("select typ from data where namn = 'Radiator'"), await one("select typ from _entities where typ like 'IfcSpaceHeat%' order by typ")], [['IfcSpaceHeater'], ['IfcSpaceHeater', 'IfcSpaceHeaterType']], 'the tables');
      assert.deepEqual(await one("select count(*) from _meta where value glob '*HeatEr*'"), [0], 'the file\'s own facts');
      assert.deepEqual([(await datasets.get(id)).updatedAt, datasets.hasPendingSaves(id)], [at, false], 'the dataset is not changed by it'); const kept = await idb.getDataset(id); assert.equal(kept.updatedAt, at);
      const diff = await D.ensure(['bearbeta'], () => D.require('data/model-diff')); const got = await diff.diff(id, { datasetId: id, snapshot: 1 }); assert.deepEqual([got.counts.changed, got.counts.onlyHere, got.counts.onlyThere], [0, 0, 0], 'a version from then is the same model');
      await datasets.replaceBytes(id, bytes, { action: 'undo' }); assert.deepEqual(await one("select typ from data where namn = 'Radiator'"), ['IfcSpaceHeater'], 'an undo to a file from then');
      datasets.close(id); assert.deepEqual(await one("select value from _meta where key = 'ifcNames'"), ['1'], 'saved with the next save, so gone through once');
    } finally { await datasets.remove(id); }
    return 'ok';
  }, 60000);

  test('ifc names: radiators are in the matrix of clashes (P-1703)', async (assert) => {
    const matrix = await D.ensure(['draw'], () => D.require('analysis/clash-matrix')); const names = D.require('data/ifc-names');
    for (const c of Object.values(matrix.GROUPS).flat()) assert.equal(names.of(c), c, 'a class of the matrix is one the reader gives');
    assert.ok(matrix.GROUPS.pipes.includes(names.of('IFCSPACEHEATER')));
    return 'ok';
  });

  test('ifc names: the files the app writes itself have no letter beyond ASCII, and give the names back (P-1775)', async (assert) => {
    const NAME = 'Vägg Å é 🏠'; const [volumes, mesh] = await D.ensure(['kontrollera', 'bearbeta'], () => [D.require('data/plan-volumes'), D.require('data/mesh-ifc')]); await D.ensure(['raster'], () => null);
    const names = { project: NAME, site: NAME, building: NAME, storey: NAME }; const read = (/** @type {Uint8Array} */ bytes) => new TextDecoder().decode(bytes);
    const e = 500000; const n = 6600000; const ring = [[e, n], [e + 20, n], [e + 20, n + 20], [e, n]];
    const part = { name: NAME, positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]), index: new Uint32Array([0, 2, 1, 0, 1, 3, 0, 3, 2, 1, 2, 3]) };
    const written = {
      start: read(D.require('data/ifc-start').write('IFC4', Object.assign({ elevation: 0 }, names), { fileName: NAME + '.ifc' }).bytes),
      volumes: volumes.ifcText({ name: NAME, volumes: [{ name: NAME, text: NAME, polys: [[ring]], bottom: 0, height: 8 }] }),
      mesh: read((await mesh.write({ format: 'obj', parts: [part] }, { up: 'z', scale: 1, classes: [{ cls: 'IfcWall' }], names, fileName: NAME + '.ifc' })).bytes),
      fixture: D.require('tests/fixtures/void-house').make({}).text,
    };
    const decode = D.require('data/step-attr').decodeString;
    for (const [what, text] of Object.entries(written)) {
      const at = text.search(/[^\x00-\x7f]/); assert.equal(at, -1, what + ': ' + text.slice(Math.max(0, at - 40), at + 40));
      const back = Array.from(text.matchAll(/'((?:[^']|'')*)'/g), (m) => decode(m[1])); assert.ok(back.includes(what === 'fixture' ? 'Vägg' : NAME), what + ' gives the name back');
    }
    return Object.keys(written).join(', ');
  });
})();

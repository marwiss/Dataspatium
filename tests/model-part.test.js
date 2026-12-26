// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a selection out of a model as an IFC file of its own (data/ifc-step part, P-482): one wall keeps its storey, type,
 * properties, material, system and style, under the ids and GlobalIds of the model, and reads as a model again; an element's
 * parts, openings and ports follow, while the neighbours, the people of a control plan and a wall that is not chosen do not; the map
 * conversion and the layers follow what they are about; and Exportera offers it only when there is a selection.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const exporter = D.require('io/export');
  const datasets = D.require('data/datasets');
  const model = D.require('data/model');
  const selection = D.require('data/selection');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  /** The references of a STEP text that name no record in it. */
  function dangling(text) {
    const bare = text.replace(/'(?:[^']|'')*'/g, "''");
    const ids = new Set(Array.from(bare.matchAll(/#(\d+)=/g), (m) => m[1]));
    return Array.from(bare.matchAll(/#(\d+)/g), (m) => m[1]).filter((id) => !ids.has(id));
  }
  const count = (text, type) => (text.match(new RegExp('=' + type + '\\(', 'g')) || []).length;

  test('model part: one wall out of a house keeps its storey, type, properties and system, and reads as a model again', async (assert) => {
    const made = [];
    try {
      const ds = await importer.run(fixtures.ifcFile({ groups: true, spaces: true, doors: 2 }), { format: 'model' }, null, 'Delhuset');
      made.push(ds.id);
      const format = (facts) => exporter.formatsFor(ds, facts).find((f) => f.id === 'model-selection');
      assert.equal(format().unavailable, 'export.needs.selection', 'nothing to write without a selection');
      assert.ok(!format({ selection: true }).unavailable, 'offered with one');
      assert.ok(!exporter.sendFormats(ds).some((f) => f.id === 'model-selection'), 'not among what is sent');
      selection.clear();
      assert.equal((await exporter.exportDataset(ds.id, 'model-selection').catch((e) => e)).message, D.t('selection.none'), 'refused in words');
      await selection.setFromWhere(ds.id, "namn = 'Vägg 2.1'");
      const { blob, filename } = await exporter.exportDataset(ds.id, 'model-selection');
      assert.ok(/\.ifc$/.test(filename), filename);
      const text = await blob.text();
      const whole = new TextDecoder().decode((await model.original(ds.id)).bytes);
      assert.deepEqual(dangling(text), [], 'nothing refers to what is not there');
      assert.deepEqual(['IFCPROJECT', 'IFCSITE', 'IFCBUILDING', 'IFCBUILDINGSTOREY', 'IFCWALL', 'IFCSLAB', 'IFCDOOR', 'IFCSPACE', 'IFCWALLTYPE', 'IFCBUILDINGSYSTEM', 'IFCMATERIALLAYERSETUSAGE', 'IFCSTYLEDITEM', 'IFCACTOR'].map((type) => count(text, type)),
        [1, 1, 1, 1, 1, 0, 0, 0, 1, 1, 1, 1, 0], 'the wall and what is about it');
      const lines = new Set(whole.split('\n'));
      const changed = text.split('\n').filter((line) => /^#/.test(line) && !lines.has(line));
      assert.ok(changed.length && changed.every((line) => /=IFCREL\w+\(|'StepIdGuard'/.test(line)), 'every record as it stood but the shortened relationships and the guard: ' + changed.join('\n'));
      const top = Math.max(...Array.from(whole.matchAll(/^#(\d+)=/gm), (m) => Number(m[1])));
      assert.ok(text.includes(`#${top + 1}=IFCDOCUMENTREFERENCE($,'${top}','StepIdGuard'`), 'numbers the model has are not given again');
      const back = await importer.run(new File([blob], 'del.ifc'), { format: 'model' }, null, 'Delen');
      made.push(back.id);
      const rows = await model.rowsOf(back.id, "select id, guid, namn, vaning, typ from data where typ not in ('IfcSite', 'IfcBuilding', 'IfcBuildingStorey')");
      const own = (await model.rowsOf(ds.id, "select id, guid, namn, vaning from data where namn = 'Vägg 2.1'"))[0];
      assert.deepEqual(rows.map((r) => [r.id, r.guid, r.namn, r.vaning]), [[own.id, own.guid, own.namn, own.vaning]], 'the same wall on the same storey, and beside it only the places it lies in');
      const props = async (id, el) => (await model.rowsOf(id, `select uppsattning, namn, varde from _properties where id = ${Number(el)} order by uppsattning, namn`)).map((r) => [r.uppsattning, r.namn, r.varde]);
      assert.deepEqual(await props(back.id, own.id), await props(ds.id, own.id), 'its properties, the type\'s too');
    } finally { selection.clear(); for (const id of made) await datasets.remove(id, { quiet: true }).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('model part: parts, openings and ports follow their element, a whole follows its part without the others, and a neighbour stays behind', async (assert) => {
    const g = (n) => ('0Dataspatiumdel' + String(n).padStart(7, '0')).slice(0, 22);
    const text = ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('d.ifc','2026-12-22T12:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;',
      `#1=IFCPROJECT('${g(1)}',$,'P; #99',$,$,$,$,(#2),$);`, "#2=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,$,$);", "#3=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);", '#4=IFCMAPCONVERSION(#2,#3,1.,2.,3.,$,$,$);',
      `#5=IFCBUILDINGSTOREY('${g(5)}',$,'Plan 1',$,$,$,$,$,.ELEMENT.,0.);`, `#6=IFCRELAGGREGATES('${g(6)}',$,$,$,#1,(#5));`,
      `#10=IFCWALL('${g(10)}',$,'A',$,$,$,#30,$,$);`, `#11=IFCWALL('${g(11)}',$,'B',$,$,$,#31,$,$);`, `#12=IFCOPENINGELEMENT('${g(12)}',$,'O',$,$,$,$,$,$);`, `#13=IFCDOOR('${g(13)}',$,'D',$,$,$,$,$,$,$,$,$,$);`,
      `#14=IFCROOF('${g(14)}',$,'Tak',$,$,$,$,$,$);`, `#15=IFCSLAB('${g(15)}',$,'Fall 1',$,$,$,$,$,$);`, `#16=IFCSLAB('${g(16)}',$,'Fall 2',$,$,$,$,$,$);`,
      `#17=IFCPIPESEGMENT('${g(17)}',$,'R',$,$,$,$,$,$);`, `#18=IFCDISTRIBUTIONPORT('${g(18)}',$,'In',$,$,$,$,$,$,$);`,
      `#20=IFCRELCONTAINEDINSPATIALSTRUCTURE('${g(20)}',$,$,$,(#10,#11,#13,#14,#17),#5);`, `#21=IFCRELVOIDSELEMENT('${g(21)}',$,$,$,#10,#12);`, `#22=IFCRELFILLSELEMENT('${g(22)}',$,$,$,#12,#13);`,
      `#23=IFCRELAGGREGATES('${g(23)}',$,$,$,#14,(#15,#16));`, `#24=IFCRELNESTS('${g(24)}',$,$,$,#17,(#18));`, `#25=IFCRELCONNECTSPATHELEMENTS('${g(25)}',$,$,$,$,#10,#11,(),(),.ATEND.,.ATSTART.);`,
      `#26=IFCTASK('${g(26)}',$,'Kontroll',$,$,$,$,$,$,.F.,$,$,$);`, `#27=IFCRELASSIGNSTOPROCESS('${g(27)}',$,$,$,(#10),$,#26,$);`,
      "#30=IFCSHAPEREPRESENTATION(#2,'Body','Brep',(#32));", "#31=IFCSHAPEREPRESENTATION(#2,'Body','Brep',(#33));", '#32=IFCPOLYLOOP(());', '#33=IFCPOLYLOOP(());', "#34=IFCPRESENTATIONLAYERASSIGNMENT('A-vägg',$,(#30,#31),$);",
      'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
    const step = D.require('data/ifc-step');
    const bytes = new TextEncoder().encode(text);
    const part = async (...ids) => { const r = await step.part(bytes, ids); const out = new TextDecoder().decode(r.bytes); assert.deepEqual(dangling(out), [], 'whole: ' + ids); return { r, out, has: Array.from(out.matchAll(/^#(\d+)=/gm), (m) => Number(m[1])).filter((n) => n !== 35) }; };
    try {
      const wall = await part(10);
      assert.deepEqual(wall.has, [1, 2, 3, 4, 5, 6, 10, 12, 20, 21, 30, 32, 34], 'the wall with its opening, storey, map conversion and layer, not the door, the neighbour or the check');
      assert.ok(wall.out.includes('$,$,$,(#10),#5);') && wall.out.includes("'A-vägg',$,(#30),$);") && wall.out.includes("'P; #99'"), 'the lists cut, the strings left');
      assert.ok((await part(10, 13)).has.includes(22), 'the door stays in its opening when both are chosen');
      assert.ok((await part(10, 11)).has.includes(25), 'two joined walls keep the joint');
      assert.deepEqual((await part(13)).has.filter((n) => n > 9), [13, 20], 'a door alone has no opening');
      assert.deepEqual((await part(14)).has.filter((n) => n > 9), [14, 15, 16, 20, 23], 'a roof with its slopes');
      const slope = await part(15);
      assert.deepEqual(slope.has.filter((n) => n > 9), [14, 15, 20, 23], 'a slope with the roof it is part of, not the other slope');
      assert.ok(slope.out.includes('#14,(#15));'), 'in a shortened list');
      assert.deepEqual((await part(17)).has.filter((n) => n > 9), [17, 18, 20, 24], 'a pipe with its port');
      assert.deepEqual((await part(5)).has.filter((n) => n > 4), [5, 6], 'a storey alone is no choice of what stands on it');
      assert.deepEqual(await step.part(bytes, [999]), { bytes: null, found: 0, records: 0 }, 'an element the file does not have');
    } finally { step.stop(); }
    return 'ok';
  }, 30000);

  test('model part: glTF and the drawings of a selection hold the selection alone, and a drawing file is always whole', async (assert) => {
    const share = D.require('data/share-scan');
    const ds = await importer.run(fixtures.ifcFile(), { format: 'model' }, null, 'Urvalsformat');
    const meta = await datasets.get(ds.id);
    const fmt = (id) => exporter.FORMATS.find((f) => f.id === id);
    /** The corners in a binary glTF. */
    const corners = async (blob) => {
      const bytes = await blob.arrayBuffer();
      const json = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 20, new DataView(bytes).getUint32(12, true))));
      return json.meshes.reduce((n, m) => n + json.accessors[m.primitives[0].attributes.POSITION].count, 0);
    };
    try {
      for (const id of ['model-glb', 'model-glb-elements', 'model-obj', 'model-drawings', 'model-drawings-svg', 'model-drawings-dxf', 'model-quantities']) assert.equal(exporter.takesSelection(fmt(id), meta), true, id);
      for (const id of ['model-original', 'model-selection', 'model-control-plan', 'model-drawings-bonsai']) assert.equal(exporter.takesSelection(fmt(id), meta), false, id);
      assert.equal(exporter.takesSelection(fmt('model-pdf'), { kind: 'model', model: { format: 'dxf' } }), false, 'a DXF drawing');
      assert.equal(exporter.takesSelection(fmt('model-glb'), { kind: 'model', model: { format: 'ifc', geometry: 'server' } }), false, 'no IFC file to take a part of');
      const walls = await model.rowsOf(ds.id, "select rowid as r from data where namn = 'Vägg 1.1'");
      const whole = await corners((await exporter.exportDataset(ds.id, 'model-glb')).blob);
      const one = await corners((await share.exportCopy(meta, 'model-glb', { only: [Number(walls[0].r)] })).blob);
      assert.ok(one > 0 && one < whole / 2, `the wall alone: ${one} of ${whole}`);
      const all = await (await exporter.exportDataset(ds.id, 'model-drawings-svg')).blob.text();
      const part = await (await share.exportCopy(meta, 'model-drawings-svg', { only: [Number(walls[0].r)] })).blob.text();
      assert.ok(part.includes('<svg') && part.length < all.length, `the drawings of the wall: ${part.length} of ${all.length}`);
      assert.ok((await model.rowsOf(ds.id, 'select count(*) as n from data'))[0].n > 1, 'the model is as it was');
    } finally { await datasets.remove(ds.id, { quiet: true }).catch(() => {}); }
    return 'ok';
  }, 90000);

  test('model part: a file per storey holds the storey\'s own elements and rooms, and what is on none has its own file', async (assert) => {
    const made = [];
    try {
      const ds = await importer.run(fixtures.ifcFile({ spaces: true, doors: 2 }), { format: 'model' }, null, 'Våningshuset'); made.push(ds.id);
      const kit = await D.ensure(['model', 'export'], () => D.require('io/exporters/storey-files')); const plan = await kit.plan(ds.id);
      const walls = await model.rowsOf(ds.id, "select vaning, count(*) as n from data where typ = 'IfcWall' group by vaning order by vaning");
      const { blob, filename } = await exporter.exportDataset(ds.id, 'model-storeys'); assert.ok(/\.zip$/.test(filename), filename);
      const zip = await D.require('platform/storage/zip').readZip(new Uint8Array(await blob.arrayBuffer())); const names = Object.keys(zip).sort();
      assert.deepEqual(names, kit.fileNames(plan.parts), 'numbered from the lowest storey up'); assert.ok(names.length >= 2 && /^01 /.test(names[0]), names.join(', '));
      const less = await exporter.exportDataset(ds.id, 'model-storeys', { leaveStoreys: [plan.parts[0].id] }); assert.deepEqual(Object.keys(await D.require('platform/storage/zip').readZip(new Uint8Array(await less.blob.arrayBuffer()))).sort(), names.slice(1), 'the lowest left out, the others with their own numbers');
      // The same by the command, with the storeys by name (P-2858).
      const commands = D.require('data/commands'); const one = await commands.run('export_dataset', { dataset: ds.id, format: 'model-storeys', storeys: [kit.nameOf(plan.parts[0]).toUpperCase()] }, { approve: async () => true }); assert.ok(one.ok, one.error);
      assert.deepEqual(Object.keys(await D.require('platform/storage/zip').readZip(new Uint8Array(await commands.take(one.result.files[0]).blob.arrayBuffer()))), names.slice(0, 1), 'the storey named alone');
      const lost = await commands.run('export_dataset', { dataset: ds.id, format: 'model-storeys', storeys: ['Plan 99'] }, { approve: async () => true }); assert.ok(!lost.ok && lost.error.includes('Plan 99') && lost.error.includes(kit.nameOf(plan.parts[0])), JSON.stringify(lost));
      await assert.throws(() => kit.make(ds.id, { leave: plan.parts.map((p) => p.id) }));
      const texts = names.map((x) => new TextDecoder().decode(zip[x]));
      for (const x of texts) assert.deepEqual([dangling(x), count(x, 'IFCPROJECT')], [[], 1], 'a whole file');
      const per = plan.parts.map((p, i) => [p.name, count(texts[i], 'IFCWALL')]).filter((x) => x[1]).sort();
      assert.deepEqual(per, walls.map((w) => [w.vaning, w.n]), 'each storey its own walls'); assert.equal(texts.reduce((n, x) => n + count(x, 'IFCSPACE'), 0), Number((await model.rowsOf(ds.id, "select count(*) as n from data where typ = 'IfcSpace'"))[0].n), 'every room once');
      // Pure: two buildings with a Plan 1 each, an element on the site and one in a whole on a storey.
      const r = (x) => ({ r: x }); const rel = (c, id, a, b) => [id, c, c === 'IFCRELAGGREGATES' ? [null, null, null, null, r(a), b.map(r)] : [null, null, null, null, b.map(r), r(a)]];
      const storey = (id, name, z) => [id, 'IFCBUILDINGSTOREY', ['g', null, name, null, null, null, null, null, null, z]];
      const got = { records: [[1, 'IFCBUILDING', ['g', null, 'A']], [2, 'IFCBUILDING', ['g', null, 'B']], storey(11, 'Plan 1', 3), storey(12, 'Plan 1', 0), storey(13, 'Plan 0', 0), rel('IFCRELAGGREGATES', 20, 1, [11, 13]), rel('IFCRELAGGREGATES', 21, 2, [12]),
        rel('IFCRELCONTAINEDINSPATIALSTRUCTURE', 22, 11, [100]), rel('IFCRELCONTAINEDINSPATIALSTRUCTURE', 23, 12, [101]), rel('IFCRELAGGREGATES', 24, 100, [102])] };
      const parts = kit.storeysOf(got);
      assert.deepEqual([parts.map((p) => [kit.nameOf(p), p.ids]), kit.restOf(got, parts, [100, 101, 102, 103])], [[['A Plan 0', []], ['A Plan 1', [100]], ['B Plan 1', [101]]], [103]]);
    } finally { for (const id of made) await datasets.remove(id, { quiet: true }).catch(() => {}); }
    return 'ok';
  }, 90000);

  test('model part: Exportera offers the selection as an IFC file with its own name', async (assert) => {
    const ds = await importer.run(fixtures.ifcFile(), { format: 'model' }, null, 'Delval');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    const files = D.require('platform/files');
    const download = files.download;
    const got = [];
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await selection.setFromWhere(ds.id, "namn = 'Vägg 1.1'");
      shell.store.set({ selectedId: ds.id });
      await shell.activate('exportera');
      const pick = async (value) => {
        const sel = await waitFor(() => Array.from(root.querySelectorAll('.dm-center dm-select')).find((el) => /** @type {any} */ (el).options.some((o) => o.value === value)), 8000, 'the formats');
        /** @type {any} */ (sel).value = value;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      };
      await pick('model-selection');
      const hint = await waitFor(() => root.querySelector('[data-model-part]'), 5000, 'what the file holds');
      assert.equal(hint.textContent, D.t('export.selection.hint.one'));
      files.download = (blob, name) => { got.push([blob, name]); };
      /** @type {any} */ (root.querySelector('[data-course="export"]')).click();
      await waitFor(() => got.length, 10000, 'the file');
      assert.ok(/^Delval[ _-]urval\.ifc$/i.test(got[0][1]) || got[0][1].endsWith('.ifc') && got[0][1] !== files.safeName('Delval', 'ifc'), 'not the model\'s own name: ' + got[0][1]);
      assert.equal(count(await got[0][0].text(), 'IFCWALL'), 1, 'the wall alone');
      // En IFC-fil per våning (P-961): the files are listed before they are written, and nothing is asked of the selection.
      await pick('model-storeys');
      const rows = await waitFor(() => { const x = root.querySelectorAll('[data-storey-file]'); return x.length ? Array.from(x) : null; }, 20000, 'the files');
      const box = /** @type {any} */ (rows[0].querySelector('[data-storey-pick]')); assert.ok(box.checked, 'every storey to begin with'); box.click(); rows.shift();
      /** @type {any} */ (root.querySelector('[data-course="export"]')).click();
      await waitFor(() => got.length > 1, 20000, 'the ZIP');
      const inside = await D.require('platform/storage/zip').readZip(new Uint8Array(await got[1][0].arrayBuffer()));
      assert.deepEqual(Object.keys(inside).sort(), rows.map((tr) => tr.querySelector('td').textContent), 'the files that were listed');
    } finally {
      files.download = download; selection.clear(); root.remove();
      await datasets.remove(ds.id, { quiet: true }).catch(() => {});
    }
    return 'ok';
  }, 60000);
})();

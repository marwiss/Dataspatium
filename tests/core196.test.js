// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** What the app takes from the core 1.96.0 (P-1466, P-1567): arcs in an element's own outline, a stair's nosing, the flow along a run and the notes of an offset. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const BAY = [[0, 0], [4, 0, 6, 2], [4, 4], [0, 4]];
  const plate = (/** @type {any} */ outline) => ({ storey: 'Plan 1', ifc_class: 'IfcPlate', predefined_type: null, object_type: null, type: null, name: null, at: null, z: 0, rotation: 0, shape: { profile: 'polygon', x: null, y: null, radius: null, outline, depth: 0.1, along: 'z' }, stair: null, part_of: null, host: null });
  const stair = (/** @type {any} */ more) => ({ storey: 'Plan 1', ifc_class: 'IfcStair', predefined_type: null, object_type: null, type: null, name: null, at: [0, 0], z: 0, rotation: 0, shape: null, part_of: null, host: null,
    stair: Object.assign({ risers: 10, riser_height: 0.17, tread_length: 0.28, width: 1, thickness: 0.05, landing: null, turn: null }, more) });

  test('core 1.96: an element\'s outline keeps its arcs through the write tools, a move and what reads it', async (assert) => {
    await ready(['ai', 'model-new']); const w = D.require('ai/write-tools'); const cs = w.create('c196');
    const got = w.call(cs, 'create_element', plate(BAY)); assert.ok(got.ok, JSON.stringify(got));
    const op = w.toModel(cs)[0]; assert.deepEqual(op.shape.outline, BAY);
    assert.ok(w.call(cs, 'create_element', plate([[0, 0], [4, 0, 6], [4, 4]])).error, 'three numbers are no corner');
    const arcs = D.require('data/arc-outline'); const [flat] = arcs.flat([op]);
    assert.ok(flat.arcs && flat.shape.outline.length > 6 && flat.shape.outline.every((/** @type {number[]} */ p) => p.length === 2) && op.shape.outline.length === 4, JSON.stringify(flat.shape));
    return 'ok';
  });

  test('core 1.96: a stair of boards takes a nosing, by hand and in the tools', async (assert) => {
    await ready(['ai', 'bearbeta']); const w = D.require('ai/write-tools'); const cs = w.create('c196b');
    const got = w.call(cs, 'create_element', stair({ tread_thickness: 0.04, riser_thickness: 0.02, nosing: 0.03 })); assert.ok(got.ok, JSON.stringify(got));
    const op = w.toModel(cs)[0]; assert.equal(op.stair.nosing, 0.03);
    assert.ok(w.call(cs, 'create_element', stair({ tread_thickness: 0.04, nosing: 0.28 })).error);
    const form = D.require('ui/bearbeta/measure-fields').create({ parameters: { kind: 'stair', width: 1, base: 0, stair: { risers: 10, riser_height: 0.17, tread_length: 0.28, thickness: 0.2, landing: null, turn: null, tread_thickness: 0.04, nosing: 0.03 } }, render: () => {} });
    assert.deepEqual(form.edit(), { edit: {} });
    const set = (/** @type {string} */ key, /** @type {string} */ value) => { const el = form.rows().find((/** @type {any} */ r) => r.getAttribute && r.getAttribute('data-element-edit-measure') === key); if (!el) throw new Error('no field ' + key); el.value = value; el.dispatchEvent(new Event('change')); };
    set('nosing', '0'); assert.deepEqual(form.edit(), { edit: { stair: { nosing: 0 } } });
    const edit = w.call(cs, 'edit_element', Object.assign({ id: 5 }, form.edit().edit)); assert.ok(edit.ok, JSON.stringify(edit));
    return 'ok';
  });

  test('core 1.96: the flow along a run needs a direction, and what the core says of it and of an offset has words', async (assert) => {
    await ready(['ai']); const w = D.require('ai/write-tools'); const words = D.require('ai/core-words'); const cs = w.create('c196c');
    assert.ok(w.call(cs, 'edit_port', { port: 5012, name: 'Ut', along: true }).error);
    const got = w.call(cs, 'edit_port', { port: 5012, flow_direction: 'SINK', along: true }); assert.ok(got.ok, JSON.stringify(got)); assert.equal(w.toModel(cs)[0].along, true);
    assert.equal(words.wordsOf('along carries a flow on through the run: give flow_direction too, or leave along null'), t('core.err.port.noflow'));
    assert.equal(words.wordsOf('stair.nosing (0.3 m) must be less than the tread length (0.28 m)'), t('core.err.stair.nosing.long', { nosing: D.require('ui/i18n').formatNumber(0.3), tread: D.require('ui/i18n').formatNumber(0.28) }));
    return 'ok';
  });

  test('core 1.96 with Python: a pipe that something fixed holds gets an offset with two bends, and a plate a round side', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'bearbeta']); const w = D.require('ai/write-tools'); const cs = w.create('core196p'); let id = '';
    try {
      id = (await D.require('io/import').run(new File([D.require('tests/fixtures/core182').house], 'hallet.ifc'), { format: 'model' }, null, 'Hallet')).id;
      const go = (/** @type {string} */ tool, /** @type {any} */ args) => { const r = w.call(cs, tool, args); assert.ok(r.ok, tool + ' ' + JSON.stringify(r)); return r.ref; };
      const pipe = (/** @type {string} */ name, /** @type {number} */ x) => go('create_element', { storey: 'Plan 1', ifc_class: 'IfcPipeSegment', name, shape: { profile: 'circle', radius: 0.05, path: [[x, 30, 2], [x + 3, 30, 2]] } });
      const port = (/** @type {string} */ element, /** @type {string} */ name, /** @type {string} */ flow, /** @type {number[]} */ at) => go('create_port', { element, name, flow_direction: flow, predefined_type: 'PIPE', at });
      const a = pipe('R1', 1); const b = pipe('R2', 4); const boiler = go('create_element', { storey: 'Plan 1', ifc_class: 'IfcBoiler', name: 'Panna', at: [7.2, 30], shape: { profile: 'circle', radius: 0.2, depth: 2.5 } });
      const p1 = port(a, 'Ut', 'SOURCE', [3, 0, 0]); const p2 = port(b, 'In', 'SINK', [0, 0, 0]); const p3 = port(b, 'Ut', 'SOURCE', [3, 0, 0]); const p4 = port(boiler, 'In', 'SINK', [-0.2, 0, 2]);
      go('connect_ports', { port: p1, other: p2 }); go('connect_ports', { port: p3, other: p4 });
      go('transform_elements', { ids: [a], dx: 0, dy: 1, dz: 0, follow: true }); go('edit_port', { port: p1, flow_direction: 'SINK', along: true }); go('create_element', Object.assign(plate(BAY), { name: 'Rund' }));
      go('create_element', Object.assign(stair({ tread_thickness: 0.04, riser_thickness: 0.02, nosing: 0.03 }), { at: [20, 20] }));
      const out = await D.require('data/ifc-ops').previewChangeset(id, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); const text = new TextDecoder().decode(out.bytes);
      assert.deepEqual([(text.match(/=\s*IFCPIPEFITTING\(/g) || []).length, (text.match(/=\s*IFCPIPESEGMENT\(/g) || []).length], [2, 4], 'three parts of the held pipe, and two bends');
      assert.ok(/IFCARCINDEX\(/.test(text) && /'NosingLength'/.test(text)); const notes = /** @type {string[]} */ (out.report.notes); const words = D.require('ai/core-words');
      for (const part of ['got an offset with two bends of 90 degrees', 'the flow was carried on to']) { const said = notes.find((n) => n.includes(part)); assert.ok(said, part + JSON.stringify(notes)); assert.ok(!words.noteOf || words.noteOf(said) !== said, said); }
    } finally { if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 300000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the app takes from the core 1.148.0 (catalogue 1.123.0): a whole run of pipe, duct or cable in one step (create_run), whose segments,
 * bends and end ports a later step of the same change names, and many drawings in one. The last test runs the core (?python=1).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const G = '0Port67890123456789012';
  const TUBE = { profile: 'circle_hollow', x: null, y: null, radius: 0.05, wall: 0.005, section: null };
  const RUN = { storey: 'Plan 1', ifc_class: 'IfcPipeSegment', path: [[0, 0, 2], [4, 0, 2], [4, 3, 2], [4, 3, 0.5]], shape: TUBE, bend: 0.2, type: null, bend_type: null, predefined_type: null, object_type: null, name: 'V1', flow: 'along', system_type: 'HEATING', from_port: null, to_port: null };
  const HEATER = { storey: 'Plan 1', ifc_class: 'IfcSpaceHeater', name: 'R1', at: [4, 3], z: 0, shape: { profile: 'rectangle', x: 1, y: 0.2, depth: 0.5 } };

  test('core 1.148: a run in one step is checked, said in words and gives its segments, bends and end ports refs', async (assert) => {
    await ready(['ai']); const w = D.require('ai/write-tools'); const many = D.require('ai/many-steps'); const cs = w.create('run');
    const call = (/** @type {string} */ name, /** @type {any} */ args) => w.call(cs, name, args);
    const refused = (/** @type {any} */ more, /** @type {string} */ part) => { const out = call('create_run', Object.assign({}, RUN, more)); assert.ok(out.error && String(out.error).includes(part), JSON.stringify(out)); };
    const out = call('create_run', RUN); assert.deepEqual(out.refs, ['new-1', 'new-2', 'new-3', 'new-4', 'new-5', 'new-6', 'new-7'], JSON.stringify(out));
    assert.ok(!/ai\.change\.|undefined|\{\w+\}|\{n\|/.test(out.description) && out.description.includes('V1'), out.description);
    assert.deepEqual(w.toWheel(cs)[0], { tool: 'create_run', ifc_class: 'IfcPipeSegment', path: RUN.path, shape: { profile: 'circle_hollow', radius: 0.05, wall: 0.005 }, storey: 'Plan 1', bend: 0.2, name: 'V1', flow: 'along', system_type: 'HEATING' });
    const all = many.each(cs.ops); assert.deepEqual(all.map((/** @type {any} */ x) => [x.tool, x.ref]), [['create_element', 'new-1'], ['create_element', 'new-2'], ['create_element', 'new-3'], ['create_fitting', 'new-4'], ['create_fitting', 'new-5'], ['create_port', 'new-6'], ['create_port', 'new-7']]);
    assert.deepEqual(all.slice(0, 3).map((/** @type {any} */ x) => x.shape.path), [[[0, 0, 2], [3.8, 0, 2]], [[4, 0.2, 2], [4, 2.8, 2]], [[4, 3, 1.8], [4, 3, 0.5]]]);
    // What follows is joined to it: a branch off its first segment, and a heater at its end.
    assert.ok(call('create_run', Object.assign({}, RUN, { path: [[2, -2, 2], [2, -0.5, 2]], flow: 'against', name: 'V2' })).ok); const tee = call('create_fitting', { kind: 'tee', segments: ['new-1', 'new-8'] }); assert.ok(tee.ok, JSON.stringify(tee));
    assert.ok(call('create_element', HEATER).ok); assert.equal(call('create_port', { element: 'new-12', name: 'In', flow_direction: 'SINK', at: [0, 0, 0.5] }).ref, 'new-13');
    const joined = call('connect_ports', { port: 'new-7', other: 'new-13' }); assert.ok(joined.ok, JSON.stringify(joined));
    assert.ok(String(call('create_run', Object.assign({}, RUN, { path: [[4, 3, 0.5], [5, 3, 0.5]], from_port: 'new-1' })).error).includes('names a port'), 'a segment is no port');
    const on = call('create_run', Object.assign({}, RUN, { path: [[2, -2, 2], [2, -4, 2]], from_port: 'new-9', to_port: G })); assert.ok(on.ok && on.description.includes(G), JSON.stringify(on));
    assert.ok(String(call('connect_ports', { port: 'new-9', other: G }).error).includes('already'), 'taken by the run');
    assert.deepEqual(w.withGuids([{ tool: 'create_run', from_port: 7, to_port: 8, type: 9, bend_type: 10 }], (/** @type {number} */ n) => 'G' + n)[0], { tool: 'create_run', from_port: 'G7', to_port: 'G8', type: 'G9', bend_type: 'G10' });
    refused({ ifc_class: 'IfcBeam' }, 'ifc_class'); refused({ path: [[0, 0]] }, '2 to'); refused({ path: [[0, 0], [1, 0], [1, 1], [0, 0]] }, 'ends where it begins'); refused({ path: [[0, 0], [0, 0.001]] }, 'less than');
    refused({ shape: { profile: 'i' } }, 'profile'); refused({ shape: { profile: 'type' } }, 'give type'); refused({ shape: { profile: 'circle', radius: 0.1, wall: 0.01 } }, 'shape.wall'); refused({ flow: 'up' }, 'flow');
    return 'ok';
  });

  test('core 1.148: the pipe tool sees a run\'s segments where they lie, and only what has a status gets one', async (assert) => {
    await ready(['ai', 'model-new', 'draw', 'bearbeta']); const w = D.require('ai/write-tools'); const cs = w.create('net'); const steps = D.require('data/run-steps');
    const point = Object.assign({}, RUN, { ifc_class: 'IfcDuctSegment', shape: { profile: 'rectangle', x: 0.4, y: 0.2 }, bend: null, path: [[0, 0, 0], [2, 0, 0], [6, 0, 0], [6, 5, 0], [6, 5, 3]] }); assert.ok(w.call(cs, 'create_run', point).ok);
    assert.equal(cs.ops[0].refs.length, 8); const { segs } = D.require('data/run-net').after([], [], cs.ops);
    assert.deepEqual(segs.map((/** @type {any} */ x) => [x.id, Math.round(x.line.length * 1e6) / 1e6, x.flow, x.system, !!x.loose]), [['new-1', 2, 'along', 'HEATING', false], ['new-2', 3.4, '', '', false], ['new-3', 4.1, '', '', false], ['new-4', 2.7, 'along', 'HEATING', false]]);
    const status = D.require('data/draw-status'); assert.deepEqual(status.follow('create_run', cs.ops[0], cs.ops[0], { status: 'NEW', schema: 'IFC4', typeOf: () => '' }).ids, cs.ops[0].refs.slice(0, -2));
    assert.deepEqual(['new-4', 'new-5', 'new-8'].map((id) => status.classOf(id, cs.ops, () => '')), ['IfcDuctSegment', 'IfcDuctFitting', 'IfcDistributionPort']); assert.equal(steps.count(point), 8);
    return 'ok';
  });

  test('core 1.148: the core\'s words about a run, and many drawings in one step', async (assert) => {
    await ready(['ai']); const words = D.require('ai/core-words'); const { t } = D.require('ui/i18n'); const w = D.require('ai/write-tools');
    const near = 'the bends do not fit between points 2 and 3 of path: they are 0.3 m apart, and the bends take 0.4 m and need 0.01 m straight between them; move the points apart';
    for (const [text, key] of [[near + ', or give bend, the radius, at most 0.145 m', 'fits'], [near, 'short'], ['the path ends where it begins; a run has two ends: end it a point before, and join the ends with another run and create_fitting', 'closed'], ['points 1 and 2 of path are less than 0.01 m apart', 'near'],
      ["the path begins 0.1 m from port #9 'Out' of IfcBoiler #5 'P1', which lies at [0.5, 0, 0.6] in the storey's plane; let it begin there", 'port'], ["shape.profile type takes the profile of a type with one; the run's type has none, so give its shape", 'type']]) {
      const said = words.refusalOf(text); assert.ok(said !== text && !/\{\w+\}/.test(said) && said.startsWith(t('core.err.lay.' + key).split('{')[0]), said);
    }
    const note = 'the run turns both in height and sideways, so its section lies on its side on stretch 3: its x stands up there'; assert.equal(words.noteOf(note), t('core.note.lay.aside', { stretch: '3' }));
    const cs = w.create('drawings'); const one = { target_view: 'PLAN_VIEW', target_scale: 50, storey: 'Plan 1', camera: { location: [3, 2, 1.2], axis: [0, 0, -1], ref_direction: [1, 0, 0] }, volume: { width: 8, height: 6, near: 0, far: 1.2 } };
    const made = w.call(cs, 'create_elements', { operation: 'create_drawing', common: one, items: [{ name: 'Plan A' }, { name: 'Plan B', target_scale: 100 }] }); assert.deepEqual(made.refs, ['new-1', 'new-2'], JSON.stringify(made)); assert.ok(made.description.includes(t('ai.change.many.create_drawing')), made.description);
    return 'ok';
  });

  test('core 1.148 with Python: a run, a branch and a heater in one change go through the core', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'draw', 'bearbeta']); const w = D.require('ai/write-tools'); const cs = w.create('core1148p'); let id = '';
    try {
      id = (await D.require('io/import').run(new File([D.require('tests/fixtures/core182').house], 'ledning.ifc'), { format: 'model' }, null, 'Ledning')).id;
      const go = (/** @type {string} */ tool, /** @type {any} */ args) => { const r = w.call(cs, tool, args); assert.ok(r.ok, tool + ' ' + JSON.stringify(r)); return r.refs || r.ref; };
      const run = go('create_run', Object.assign({}, RUN)); const side = go('create_run', Object.assign({}, RUN, { path: [[2, -2, 2], [2, -0.5, 2]], flow: 'against', name: 'V2' })); go('create_fitting', { kind: 'tee', segments: [run[0], side[0]] });
      const heater = go('create_element', HEATER); const port = go('create_port', { element: heater, name: 'In', flow_direction: 'SINK', predefined_type: 'PIPE', system_type: 'HEATING', at: [0, 0, 0.5] }); go('connect_ports', { port: run[run.length - 1], other: port });
      const out = await D.require('data/ifc-ops').previewChangeset(id, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); const text = new TextDecoder().decode(out.bytes);
      assert.deepEqual([/IFCPIPESEGMENT\(/g, /IFCPIPEFITTING\(/g, /IFCSPACEHEATER\(/g].map((x) => (text.match(x) || []).length), [5, 3, 1], 'the tee cuts the first segment in two');
    } finally { if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 300000);
})();

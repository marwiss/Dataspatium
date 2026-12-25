// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the app takes from the core 1.89.0 (catalogue 1.77.0): an element put in a segment, another section of a run, a fall, a cross and a
 * cap, and ports made and connected many at once. The last test runs the core (?python=1).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const A = '0Pipe67890123456789012'; const B = '1Pipe67890123456789012'; const C = '2Pipe67890123456789012'; const V = '0Valv67890123456789012';

  test('core 1.89: a valve in a pipe, another section, a fall, a cross and a cap are checked, and only what is given goes on the step', async (assert) => {
    await ready(['ai']); const w = D.require('ai/write-tools'); const cs = w.create('core189');
    const step = (/** @type {string} */ name, /** @type {any} */ args) => { const out = w.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); assert.ok(!/ai\.change\.|undefined|\{\w+\}/.test(out.description), out.description); return cs.ops[cs.ops.length - 1]; };
    const refused = (/** @type {string} */ name, /** @type {any} */ args, /** @type {string} */ part) => { const out = w.call(cs, name, args); assert.ok(out.error && String(out.error).includes(part), `${name}: ${JSON.stringify(out)}`); };
    assert.deepEqual(step('insert_in_segment', { id: A, at: 1.5, element: V, reverse: null }), { tool: 'insert_in_segment', id: A, at: 1.5, element: V, ref: 'new-1' });
    assert.equal(step('insert_in_segment', { id: 'new-1', at: 0.5, element: B, reverse: true }).reverse, true, 'the new segment takes another');
    refused('insert_in_segment', { id: A, at: 1.5, element: A }, 'not the segment itself'); refused('insert_in_segment', { id: A, at: 0, element: V }, 'at'); refused('insert_in_segment', { id: A, at: 1, element: V, reverse: 'yes' }, 'reverse');
    assert.deepEqual(step('resize_run', { ids: [A, A, B], shape: { profile: 'circle_hollow', x: null, y: null, radius: 0.08, wall: 0.004 }, extent: 'given', radius: null, length: null }), { tool: 'resize_run', ids: [A, B], shape: { profile: 'circle_hollow', radius: 0.08, wall: 0.004 } });
    assert.equal(step('resize_run', { ids: [A], shape: { profile: 'rectangle', x: 0.4, y: 0.2, radius: null, wall: null }, extent: 'system', radius: 0.6, length: 0.3 }).extent, 'system');
    refused('resize_run', { ids: [A], shape: { profile: 'circle', radius: null } }, 'radius'); refused('resize_run', { ids: [A], shape: { profile: 'circle', radius: 0.1, x: 1 } }, 'shape.x'); refused('resize_run', { ids: [A], shape: { profile: 'polygon' } }, 'new section');
    refused('resize_run', { ids: [A], shape: { profile: 'circle_hollow', radius: 0.01, wall: 0.01 } }, 'half the section'); refused('resize_run', { ids: [A], shape: { profile: 'circle', radius: 0.1 }, extent: 'all' }, 'extent');
    assert.deepEqual(step('set_run_fall', { outlet: V, per_mille: 10, ids: null }), { tool: 'set_run_fall', per_mille: 10, outlet: V }); assert.deepEqual(step('set_run_fall', { outlet: null, per_mille: 0, ids: [A, B] }), { tool: 'set_run_fall', per_mille: 0, ids: [A, B] });
    refused('set_run_fall', { outlet: null, per_mille: 10, ids: null }, 'give outlet'); refused('set_run_fall', { outlet: V, per_mille: 101 }, '0 to 100');
    assert.equal(step('create_fitting', { kind: 'cross', segments: [A, B, C], length: 0.4 }).segments.length, 3); assert.equal(step('create_fitting', { kind: 'cap', segments: [A], end: 'end' }).end, 'end');
    refused('create_fitting', { kind: 'cross', segments: [A, B] }, 'two branches'); refused('create_fitting', { kind: 'cap', segments: [A, B] }, 'the one segment'); refused('create_fitting', { kind: 'bend', segments: [A, B], end: 'end' }, 'end is for a cap');
    const sent = w.withGuids([{ tool: 'set_run_fall', per_mille: 10, outlet: 7, ids: [8] }], (/** @type {number} */ n) => (n === 7 ? V : A)); assert.deepEqual([sent[0].outlet, sent[0].ids], [V, [A]], 'a server gets GlobalIds');
    return 'ok';
  });

  test('core 1.89: ports are made and connected many at once, and what connects them gives no refs', async (assert) => {
    await ready(['ai']); const w = D.require('ai/write-tools'); const many = D.require('ai/many-steps'); const cs = w.create('core189m');
    const made = w.call(cs, 'create_elements', { operation: 'create_port', common: { predefined_type: 'PIPE' }, items: [{ element: A, name: 'Ut' }, { element: B, name: 'In' }, { element: B, name: 'Ut' }, { element: C, name: 'In' }] });
    assert.deepEqual(made.refs, ['new-1', 'new-2', 'new-3', 'new-4'], JSON.stringify(made));
    const out = w.call(cs, 'create_elements', { operation: 'connect_ports', common: null, items: [{ port: 'new-1', other: 'new-2' }, { port: 'new-3', other: 'new-4' }] });
    assert.ok(out.ok && !out.refs && !out.ref, JSON.stringify(out)); assert.ok(!/ai\.change\.|undefined|\{\w+\}/.test(out.description), out.description); assert.equal(cs.refs, 4);
    const again = w.call(cs, 'connect_ports', { port: 'new-1', other: 'new-4' }); assert.ok(String(again.error).includes('connected to new-2 already'), JSON.stringify(again));
    const twice = w.call(cs, 'create_elements', { operation: 'connect_ports', items: [{ port: A, other: B }, { port: A, other: C }] }); assert.ok(String(twice.error).startsWith('items[1]:'), JSON.stringify(twice));
    assert.equal(w.call(cs, 'create_port', { element: C, name: 'Ut' }).ref, 'new-5', 'the next ref goes on from the ports'); assert.equal(many.each(cs.ops).filter((/** @type {any} */ op) => op.tool === 'connect_ports').length, 2);
    // A script's steps, laid together by the app, name what the steps before them make.
    const script = D.require('ai/change-script'); const own = w.create('core189s');
    const got = await script.apply(own, [['create_port', { element: A, name: 'Ut' }], ['create_port', { element: B, name: 'In' }], ['create_port', { element: B, name: 'Ut' }], ['create_port', { element: C, name: 'In' }]].concat(/** @type {any} */ ([['connect_ports', { port: '@step-1', other: '@step-2' }], ['connect_ports', { port: '@step-3', other: '@step-4' }]])));
    assert.ok(got.ok && got.script_steps === 6, JSON.stringify(got)); assert.deepEqual([own.refs, own.ops.length, own.ops[1].operation, own.ops[1].refs, own.ops[1].items[1].port], [4, 2, 'connect_ports', undefined, 'new-3']);
    return 'ok';
  });

  test('core 1.89: the core\'s words about a run that changes', async (assert) => {
    await ready(['ai']); const words = D.require('ai/core-words'); const { t } = D.require('ui/i18n'); const P = "IfcPipeSegment #9 'R3'"; const Q = "IfcPipeSegment #5 'R1'"; const F = "IfcPipeFitting #7 'B1'";
    for (const [text, key, params, ids] of /** @type {any[]} */ ([
      [`${P} got the section 160 mm`, 'core.note.net.section', { elements: P, what: '160 mm' }, [9]], [`${F} was put in where the section changes`, 'core.note.net.transition', { fitting: F }, [7]],
      [`${F} was taken away: ${P} and ${Q} are of one section now and meet there`, 'core.note.net.away', { fitting: F, element: P, other: Q }, [7, 9, 5]],
      [`the fall is 10 per mille now for ${P}; the highest point, on ${Q}, went from 3.250 to 3.300 m`, 'core.note.net.fall', { now: '10', elements: P, element: Q }, [9, 5]],
    ])) { const said = words.noteOf(text); assert.ok(said !== text && !/\{\w+\}/.test(said), said); if (key !== 'core.note.net.fall') assert.equal(said, t(key, params), text); else assert.ok(said.startsWith(t('core.note.net.fall', { now: '1', elements: '|' }).split('|')[0]) && !said.includes('core.note'), said); assert.deepEqual(words.networkOf(text), ids, text); }
    const inner = "radius must be at least half the segment's width in the bend, 0.08 m, and at most 200 m"; const why = words.refusalOf(inner); assert.ok(why !== inner, why);
    assert.equal(words.refusalOf(`${F} cannot be made anew: ${inner}`), t('core.err.net.anew', { element: F, err: why })); assert.deepEqual(words.networkOf(`${F} cannot be made anew: ${inner}`, true), [7]);
    assert.equal(words.refusalOf('the segments have that section already'), t('core.err.net.same')); assert.equal(words.refusalOf(`${P} has two open ends; give end, start or end`), t('core.err.net.twoends', { element: P }));
    assert.equal(words.refusalOf(`${P} would have to move, and it keeps its place; it is connected beside its end`), t('core.err.net.stays', { element: P }));
    return 'ok';
  });

  test('core 1.89 with Python: a valve in a pipe, ports many at once, a larger section, a cap and a fall go through the core', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'draw', 'bearbeta']); const w = D.require('ai/write-tools'); const cs = w.create('core189p'); let id = '';
    try {
      id = (await D.require('io/import').run(new File([D.require('tests/fixtures/core182').house], 'ledning.ifc'), { format: 'model' }, null, 'Ledning')).id;
      const go = (/** @type {string} */ tool, /** @type {any} */ args) => { const r = w.call(cs, tool, args); assert.ok(r.ok, tool + ' ' + JSON.stringify(r)); return r.ref || r.refs; };
      const pipe = (/** @type {string} */ name, /** @type {number} */ x) => go('create_element', { storey: 'Plan 1', ifc_class: 'IfcPipeSegment', name, shape: { profile: 'circle_hollow', radius: 0.05, wall: 0.003, path: [[x, 1, 2], [x + 3, 1, 2]] } });
      const a = pipe('R1', 1); const b = pipe('R2', 4); const valve = go('create_element', { storey: 'Plan 1', ifc_class: 'IfcValve', name: 'AV1', at: [2, 6], shape: { profile: 'rectangle', x: 0.2, y: 0.12, depth: 0.12 } });
      const [out1, in2] = go('create_elements', { operation: 'create_port', common: { predefined_type: 'PIPE' }, items: [{ element: a, name: 'Ut', flow_direction: 'SOURCE', at: [3, 0, 0] }, { element: b, name: 'In', flow_direction: 'SINK', at: [0, 0, 0] }] });
      go('create_elements', { operation: 'connect_ports', items: [{ port: out1, other: in2 }] }); const rest = go('insert_in_segment', { id: a, at: 1.5, element: valve }); assert.ok(/^new-\d+$/.test(rest), String(rest));
      go('resize_run', { ids: [a, rest, b], shape: { profile: 'circle_hollow', radius: 0.08, wall: 0.004 } }); go('create_fitting', { kind: 'cap', segments: [a], end: 'start' }); go('set_run_fall', { outlet: b, per_mille: 10 });
      const out = await D.require('data/ifc-ops').previewChangeset(id, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); const text = new TextDecoder().decode(out.bytes);
      for (const part of [/IFCVALVE\(/, /IFCCIRCLEHOLLOWPROFILEDEF\(/, /IFCPIPEFITTING\(/, /IFCRELCONNECTSPORTS\(/]) assert.ok(part.test(text), String(part));
      const words = D.require('ai/core-words'); const notes = /** @type {string[]} */ (out.report.notes); assert.ok(notes.some((n) => n.startsWith('the fall is 10 per mille now')), JSON.stringify(notes));
      for (const n of notes) if (words.networkOf(n).length) assert.ok(words.noteOf(n) !== n, n);
    } finally { if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 300000);
})();

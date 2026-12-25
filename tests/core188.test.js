// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the app takes from the core 1.87.0 and 1.88.0 (catalogue 1.76.0): round openings by their diameter, a set point alone, pipes that turn
 * with what they are connected to, and the quantities a file has wrong told of in a copy after a model view. The last test runs the
 * core (?python=1).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const A = '0Wall67890123456789012'; const B = '0Slab67890123456789012';

  test('core 1.88: a round opening, a set point alone and a turn that follows are checked, and only what is given goes on the step', async (assert) => {
    await ready(['ai']); const w = D.require('ai/write-tools'); const cs = w.create('core188');
    const step = (/** @type {string} */ name, /** @type {any} */ args) => { const out = w.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); assert.ok(!/ai\.change\.|undefined|\{\w+\}/.test(out.description), out.description); return cs.ops[cs.ops.length - 1]; };
    const refused = (/** @type {string} */ name, /** @type {any} */ args, /** @type {string} */ part) => { const out = w.call(cs, name, args); assert.ok(out.error && String(out.error).includes(part), `${name}: ${JSON.stringify(out)}`); };
    const hole = step('create_opening', { wall_id: A, offset: 1, sill: 1.2, diameter: 0.2 }); assert.deepEqual([hole.diameter, hole.width, hole.height, hole.offset, hole.sill], [0.2, null, null, 1, 1.2]);
    refused('create_opening', { wall_id: A, diameter: 0.2, width: 1 }, 'not both'); refused('create_opening', { wall_id: A, diameter: 0.2, fill: 'door' }, 'no door or window'); refused('create_opening', { wall_id: A, diameter: 0 }, 'diameter');
    assert.equal(step('create_opening', { wall_id: A, offset: 1 }).diameter, undefined, 'another opening is as before');
    const slab = step('create_slab_opening', { slab_id: B, at: [2, 3], diameter: 0.3 }); assert.deepEqual([slab.at, slab.diameter, slab.width, slab.outline], [[2, 3], 0.3, null, null]);
    refused('create_slab_opening', { slab_id: B, at: [2, 3], diameter: 0.3, width: 1 }, 'leave outline'); refused('create_slab_opening', { slab_id: B, diameter: 0.3 }, 'centre');
    assert.equal(step('edit_element', { id: A, diameter: 0.25 }).diameter, 0.25); refused('edit_element', { id: A, diameter: 0.25, width: 1 }, 'one of them');
    assert.deepEqual(step('set_properties', { ids: [A], pset: 'Pset_DistributionPortTypeDuct', properties: [{ name: 'Velocity', value: { set_point: 3 } }] }).properties.Velocity, { set_point: 3 });
    refused('set_properties', { ids: [A], pset: 'Pset_DistributionPortTypeDuct', properties: [{ name: 'Velocity', value: { lower: null } }] }, 'set point');
    assert.equal(step('rotate_elements', { ids: [A], angle: 30, about: [0, 0], follow: true }).follow, true); assert.ok(!('follow' in step('rotate_elements', { ids: [A], angle: 30, about: [0, 0], follow: null })));
    refused('rotate_elements', { ids: [A], angle: 30, about: [0, 0], follow: 'yes' }, 'follow');
    return 'ok';
  });

  test('core 1.88: Vrid takes what a pipe is connected to along, unless only the chosen one is to turn', async (assert) => {
    await ready(['ai', 'bearbeta']); const moves = D.require('ui/bearbeta/wall-moves'); const made = /** @type {any[]} */ ([]);
    const kit = moves.create({ add: (/** @type {string} */ tool, /** @type {any} */ args) => { made.push([tool, args.follow]); return true; }, addAll: () => true, say() {}, render() {}, ops: () => [], plans: () => [], typeOf: (/** @type {any} */ id) => (id === 1 ? 'IfcPipeSegment' : 'IfcColumn') });
    try {
      moves.reset(); assert.deepEqual([kit.flowing([1]), kit.flowing([2])], [true, false]); kit.turn([1, 2], 30, [0, 0]); kit.turn([2], 30, [0, 0]); kit.button().click(); kit.turn([1], 30, [0, 0]);
      assert.deepEqual(made, [['rotate_elements', true], ['rotate_elements', undefined], ['rotate_elements', undefined]]);
    } finally { moves.reset(); }
    return 'ok';
  });

  test('core 1.88: the core\'s words about what turned, and the quantities that a copy put right', async (assert) => {
    await ready(['ai', 'kontrollera']); const words = D.require('ai/core-words'); const { t } = D.require('ui/i18n'); const P = "IfcPipeSegment #9 'R3'"; const Q = "IfcPipeSegment #5 'R1'"; const F = "IfcPipeFitting #7 'B1'";
    for (const [text, key, params, ids] of /** @type {any[]} */ ([
      [`${P} became longer or shorter to meet what they are connected to`, 'core.note.flow.met', { elements: P }, [9]], [`${F} was put in between ${P} and ${Q}, which ran on in one line before`, 'core.note.flow.bend', { fitting: F, element: P, other: Q }, [7, 9, 5]],
      [`${F} was made anew with its radius and turns 80 degrees, 90 before`, 'core.note.flow.angle', { fitting: F, now: '80', was: '90' }, [7]], [`${F} went along, connected to what turned`, 'core.note.flow.turned', { elements: F }, [7]],
    ])) { assert.equal(words.noteOf(text), t(key, params), text); assert.deepEqual(words.networkOf(text), ids, text); }
    assert.equal(words.refusalOf("opening #12 'Hål' is round: give diameter, not width and height"), t('core.err.round.sizes', { opening: "#12 'Hål'" }));
    assert.equal(words.refusalOf("the run would turn 170 degrees between #9 'R3' and #5 'R1'; a bend turns 0.5 to 150"), t('core.err.flow.angle', { angle: '170', element: "#9 'R3'", other: "#5 'R1'", most: '150' }));
    const view = D.require('io/exporters/model-view'); const row = (/** @type {number} */ id, written = true) => ({ id, guid: A, name: 'Vägg ' + id, qto: 'Qto_WallBaseQuantities', quantity: 'NetVolume', was: 4.5, now: 4.2, written });
    const base = { view: 'ReferenceView', header: 'ReferenceView_V1.2', why: null, changed: [{ kind: 'wrong quantities', n: 7 }], removed: [], left: [], unchecked: ['the net volumes that the file gives 3 elements with openings, whose bodies are not closed'] };
    const said = view.told(Object.assign({}, base, { quantities: [1, 2, 3, 4, 5, 6, 7].map((n) => row(n)).concat(row(8, false)) }));
    assert.ok(said.includes('Vägg 5 NetVolume') && !said.includes('Vägg 6') && said.includes('Vägg 8') && said.includes(t('export.view.kind.wrong')) && said.includes(t('export.view.quantities.open', { n: '3' })) && !/\{\w+\}|export\.view/.test(said), said);
    assert.ok(!view.told(Object.assign({}, base, { changed: [], unchecked: [], quantities: [] })).includes('NetVolume'));
    return 'ok';
  });

  test('core 1.88 with Python: a round hole, a set point and a pipe that turns with a bend put in go through the core', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'draw', 'bearbeta']); const w = D.require('ai/write-tools'); const cs = w.create('core188p'); let id = '';
    try {
      id = (await D.require('io/import').run(new File([D.require('tests/fixtures/core182').house], 'runda.ifc'), { format: 'model' }, null, 'Runda')).id; const wall = Number((await D.require('data/model').rowsOf(id, "select id from data where typ = 'IfcWall' order by id"))[0].id);
      const go = (/** @type {string} */ tool, /** @type {any} */ args) => { const r = w.call(cs, tool, args); assert.ok(r.ok, tool + ' ' + JSON.stringify(r)); return r.ref; };
      const pipe = (/** @type {string} */ name, /** @type {number} */ x) => go('create_element', { storey: 'Plan 1', ifc_class: 'IfcPipeSegment', name, shape: { profile: 'circle', radius: 0.05, path: [[x, 1, 2], [x + 3, 1, 2]] } });
      const a = pipe('R1', 1); const b = pipe('R2', 4); const pa = go('create_port', { element: a, name: 'Ut', predefined_type: 'PIPE', at: [3, 0, 0] }); const pb = go('create_port', { element: b, name: 'In', predefined_type: 'PIPE', at: [0, 0, 0] }); go('connect_ports', { port: pa, other: pb });
      go('rotate_elements', { ids: [b], angle: 90, about: [4, 1], follow: true }); go('create_opening', { wall_id: wall, offset: 0.5, sill: 1, diameter: 0.2 }); go('set_properties', { ids: [pa], pset: 'Pset_DistributionPortTypePipe', properties: [{ name: 'Velocity', value: { set_point: 1.5 } }] });
      const out = await D.require('data/ifc-ops').previewChangeset(id, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); const text = new TextDecoder().decode(out.bytes);
      for (const part of [/IFCPIPEFITTING\([^;]*\.BEND\./, /IFCCIRCLEPROFILEDEF\(\.AREA\.,[^;]*,0?\.1\)|IFCCIRCLEPROFILEDEF\(\.AREA\.,[^;]*,100\.?\)/, /IFCPROPERTYBOUNDEDVALUE\('Velocity'[^;]*\$,\$,[^;]*1\.5/]) assert.ok(part.test(text), String(part));
      assert.ok(out.report.notes.some((/** @type {string} */ n) => n.includes('was put in between')), JSON.stringify(out.report.notes));
    } finally { if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 300000);
})();

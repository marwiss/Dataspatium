// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the round openings of core 1.87.0 where they are changed (P-1807): their diameter in Ändra, in a wall and in a slab, and in the
 * drawing of the wall face-on, where they are as high as they are wide. With ?python=1 through the core.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const WALL = { no: '', id: 5, guid: 'g5', name: 'V1', from: 0, to: 6, height: 2.5, low: 0, flip: false, cuts: [], holes: [{ id: 7, names: ['7', 'g7'], fill: [], kind: '', name: '', offset: 1, width: 0.2, sill: 1, height: 0.2, round: true }] };

  test('round openings: the wall face-on draws a circle, keeps it round and gives its diameter with its place', async (assert) => {
    await ready(['ai', 'bearbeta']); const front = D.require('ui/bearbeta/wall-front'); const st = (/** @type {any} */ more) => ({ height: 2.5, holes: [Object.assign({}, WALL.holes[0], more)] });
    const args = (/** @type {any} */ more) => front.stepsOf(WALL, st(more)).map((/** @type {any} */ x) => x.args);
    assert.deepEqual(args({}), []); assert.deepEqual(args({ offset: 2 }), [{ id: 7, offset: 2 }]); assert.deepEqual(args({ width: 0.3, height: 0.3 }), [{ id: 7, diameter: 0.3, offset: 1, sill: 1 }], 'the place is said, or it would grow about its middle');
    // Steps that wait: a new diameter goes about the middle, and a round hole drawn in the change set is known by its own.
    const now = front.waiting([{ tool: 'edit_element', id: 7, diameter: 0.4 }, { tool: 'create_opening', ref: 'new-1', wall_id: 5, offset: 3, sill: 0.5, diameter: 0.1, width: null, height: null, fill: null }], WALL);
    assert.deepEqual(now.holes.map((/** @type {any} */ x) => [x.offset, x.sill, x.width, x.height, x.round]), [[0.9, 0.9, 0.4, 0.4, true], [3, 0.5, 0.1, 0.1, true]]);
    const form = front.create(WALL, 2.5, []); assert.equal(form.node.querySelectorAll('circle[data-wall-front-part="0"]').length, 1);
    const cell = /** @type {any} */ (form.node.querySelector('[data-wall-front-cell="height.0"]')); cell.value = '0,3'; cell.dispatchEvent(new Event('change'));
    assert.deepEqual([form.state.holes[0].width, form.state.holes[0].height, form.state.holes[0].offset], [0.3, 0.3, 1]);
    return 'ok';
  });

  test('round openings: Ändra has a round hole in a slab by its diameter, not by its corners', async (assert) => {
    await ready(['ai', 'bearbeta']); const fields = D.require('ui/bearbeta/measure-fields');
    const p = { id: 9, kind: 'opening', slab: 4, outline: [[0.9, 1, -0.1], [1.1, 1, -0.1]], at: [1, 1], diameter: 0.2, depth: null, side: null }; const form = fields.create({ parameters: p, render() {} });
    const rows = () => { const host = document.createElement('div'); host.append(...form.rows()); return host; }; const host = rows();
    assert.deepEqual(Array.from(host.querySelectorAll('[data-element-edit-measure]')).map((el) => el.getAttribute('data-element-edit-measure')), ['diameter']); assert.deepEqual(form.edit().edit || {}, {});
    const el = /** @type {any} */ (host.querySelector('[data-element-edit-measure="diameter"]')); el.value = '0,3'; el.dispatchEvent(new Event('change')); assert.deepEqual(form.edit().edit, { diameter: 0.3 });
    el.value = '0'; el.dispatchEvent(new Event('change')); assert.equal(form.edit().error, t('element.edit.err.number', { field: t('element.edit.diameter') }));
    const square = fields.create({ parameters: { id: 9, kind: 'opening', slab: 4, outline: [[0, 0], [1, 0], [1, 1], [0, 1]], depth: null, side: null }, render() {} }); const other = document.createElement('div'); other.append(...square.rows()); assert.ok(!other.querySelector('[data-element-edit-measure="diameter"]') && other.querySelector('[data-element-edit-measure="outline"]'));
    return 'ok';
  });

  test('round openings with Python: a round hole in a wall is read as round and changed from the wall face-on', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'draw', 'bearbeta']); const w = D.require('ai/write-tools'); const io = D.require('data/ifc-ops'); const front = D.require('ui/bearbeta/wall-front'); const made = /** @type {string[]} */ ([]);
    const load = async (/** @type {any} */ bytes) => { const id = (await D.require('io/import').run(new File([bytes], 'runda.ifc'), { format: 'model' }, null, 'Runda hål')).id; made.push(id); return id; };
    const idOf = async (/** @type {string} */ ds, /** @type {string} */ name) => Number((await D.require('data/model').rowsOf(ds, `select id from data where namn = '${name}'`))[0].id);
    try {
      const first = await load(D.require('tests/fixtures/core182').house); const cs = w.create('rundap'); const go = (/** @type {string} */ tool, /** @type {any} */ args) => { const r = w.call(cs, tool, args); assert.ok(r.ok, tool + ' ' + JSON.stringify(r)); return r.ref; };
      const wall = go('create_wall', { storey: 'Plan 1', start: [0, 30], end: [6, 30], thickness: 0.2, height: 2.5, name: 'V194' }); go('create_opening', { wall_id: wall, offset: 1, sill: 1, diameter: 0.2 }); go('create_opening', { wall_id: wall, offset: 3, sill: 0, width: 0.9, height: 2 });
      const out = await io.previewChangeset(first, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings));
      const look = async (/** @type {any} */ bytes) => { const ds = await load(bytes); const id = await idOf(ds, 'V194'); const st = (await D.require('data/ifc-step').plan(bytes)).storeys.find((/** @type {any} */ x) => x.name === 'Plan 1'); return { ds, wall: front.read(st, (await io.editInfoOf(ds, id)).parameters) }; };
      const got = await look(out.bytes); assert.deepEqual(got.wall.holes.map((/** @type {any} */ x) => [x.round, x.offset, x.sill, x.width, x.height]), [[true, 1, 1, 0.2, 0.2], [false, 3, 0, 0.9, 2]]);
      const own = (await io.editInfoOf(got.ds, got.wall.holes[0].id)).parameters; assert.deepEqual([own.diameter, own.width, own.height], [0.2, null, null], 'as Ändra reads it');
      const steps = front.stepsOf(got.wall, { height: got.wall.height, holes: got.wall.holes.map((/** @type {any} */ x) => (x.round ? Object.assign({}, x, { width: 0.3, height: 0.3 }) : x)) });
      const next = await io.previewChangeset(got.ds, steps.map((/** @type {any} */ x) => Object.assign({ tool: x.tool }, x.args)), { changesetId: 'rundaq' }); assert.equal(next.report.errors || 0, 0, JSON.stringify(next.report.findings));
      assert.deepEqual((await look(next.bytes)).wall.holes.map((/** @type {any} */ x) => [x.round, x.offset, x.sill, x.width]), [[true, 1, 1, 0.3], [false, 3, 0, 0.9]]);
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 300000);
})();

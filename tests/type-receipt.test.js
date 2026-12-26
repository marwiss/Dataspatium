// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The receipt after a change of type (P-987): the elements, the openings that followed and the rooms with another area
 * (data/type-receipt), and its line in Ändringar (ui/bearbeta/type-receipt). The report has the core's form (1.62.0).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const room = (id, name, ring) => ({ id, guid: 'g' + id, type: 'IfcSpace', name, rings: [ring] });
  const wall = (id, ring) => ({ id, guid: 'g' + id, type: 'IfcWall', name: 'V' + id, rings: [ring] });
  const plan = (outlines, voids) => ({ storeys: [{ name: 'Plan 1', outlines, axes: [], voids: voids.map((id) => ({ id, wall: 1, ring: [] })) }] });
  const before = plan([wall(1, box(0, -0.05, 6, 0.05)), wall(2, box(0, 4, 6, 4.1)), room(10, '101', box(0, 0.05, 6, 4)), room(11, '102', box(0, 20, 6, 24))], [20, 21]);
  const after = plan([wall(1, box(0, -0.15, 6, 0.15)), wall(2, box(0, 4, 6, 4.1)), room(10, '101', box(0, 0.15, 6, 4)), room(11, '102', box(0, 20, 6, 23))], [20]);
  const rec = (id, cls) => ({ id, guid: 'g' + id, ifc_class: cls, name: 'V' + id, storey: 'Plan 1' });
  const report = { created: [], changed: [rec(1, 'IfcWall'), rec(10, 'IfcSpace')], deleted: [], findings: [], errors: 0, steps: [{ step: 1, tool: 'change_type', created: [], changed: [1, 20], deleted: [] }, { step: 0, tool: null, created: [], changed: [1, 10], deleted: [] }] };
  const ops = [{ tool: 'change_type', ids: [1, 2], type: 5 }];

  test('type receipt: what got another type, the openings that followed, and the rooms beside the walls with another area (P-987)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const { of, has } = D.require('data/type-receipt'); const got = of(ops, report, before, after);
    assert.deepEqual([got.elements, got.openings, got.lost], [1, 1, 1], 'the wall that had the type already is not counted');
    assert.deepEqual(got.rooms.map((r) => [r.name, r.from.toFixed(2), r.to.toFixed(2)]), [['101', '23.70', '23.10']], 'not the room that something else changed far away');
    assert.deepEqual([has([{ tool: 'create_wall' }]), of([{ tool: 'create_wall' }], report, before, after)], [false, null]);
    const made = Object.assign({}, report, { created: [Object.assign(rec(1, 'IfcWall'), { ref: 'new-1' })], changed: [], steps: [{ step: 1, tool: 'create_wall', created: [1], changed: [], deleted: [] }, { step: 2, tool: 'change_type', created: [], changed: [], deleted: [] }] });
    assert.equal(of([{ tool: 'create_wall' }, { tool: 'change_type', ids: ['new-1'], type: 5 }], made, before, after).elements, 1, 'a wall drawn in the same change set');
    assert.equal(of([{ tool: 'change_type', ids: ['g1'], type: 5 }], report, before, after).elements, 1, 'by its GlobalId');
    const words = D.require('ui/bearbeta/type-receipt').words;
    const many = words({ elements: 2, openings: 0, lost: 0, rooms: [1, 2, 3, 4, 5].map((id) => ({ id, name: 'R' + id, from: 10, to: 9 })) });
    assert.ok(many.includes('R3') && !many.includes('R4'), 'three rooms by name, the rest counted: ' + many);
    assert.equal(words(null), '');
    return 'ok';
  }, 30000);

  test('type receipt: doors and windows swapped, once each though named by their opening too, and the openings with another size (P-1108)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const { of, has } = D.require('data/type-receipt'); const { words } = D.require('ui/bearbeta/type-receipt'); const { t } = D.require('ui/i18n');
    const hole = (id, w, high) => ({ id, wall: 1, low: 0, high, ring: box(1, 0, 1 + w, 0.2) }); const at = (voids) => ({ storeys: [{ name: 'Plan 1', outlines: [], axes: [], voids, fills: [{ id: 30, guid: 'g30', void: 20 }, { id: 31, guid: 'g31', void: 21 }] }] });
    const swap = (id) => ({ tool: 'swap_fill', id, fill: null, type: 5 }); const said = { created: [], changed: [{ id: 30, guid: 'g30' }], steps: [] };
    const got = of([swap('g30'), swap(20), swap(31)], said, at([hole(20, 0.9, 2.1), hole(21, 0.9, 2.1)]), at([hole(20, 1, 2.1), hole(21, 0.9, 2.1)]));
    assert.deepEqual([has([swap(1)]), got.fills, got.resized, got.elements], [true, 2, 1, 0]);
    assert.equal(words(got), `${t('typereceipt.fills', { n: 2 })} ${t('typereceipt.resized', { n: 1 })}`, 'nothing of rooms');
    assert.ok(words(Object.assign({}, got, { resized: 0 })).endsWith(t('typereceipt.resized.none')));
    return 'ok';
  }, 30000);

  test('type receipt: the preview shows it on one line, and a change set without a change of type reads no plan (P-987)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const ifcOps = D.require('data/ifc-ops'); const step = D.require('data/ifc-step'); const real = [ifcOps.previewChangeset, step.plan]; let read = 0; let p = null; let id = '';
    try {
      const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2, name: 'typbyte.ifc' });
      id = (await D.require('io/import').run(new File([text], 'typbyte.ifc'), { format: 'model' }, null, 'Typbyte')).id;
      p = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, { datasetId: id, mode: 'change', changesApart: true });
      document.body.appendChild(p.changesEl);
      ifcOps.previewChangeset = async () => ({ bytes: new Uint8Array(4), report });
      step.plan = async (bytes) => { read++; return bytes.length === 4 ? after : before; };
      p.add('create_storeys_and_grid', { storeys: [{ name: 'Vind', elevation: 9 }] }); await p.preview();
      assert.deepEqual([read, p.changesEl.querySelectorAll('[data-type-receipt]').length], [0, 0]);
      p.add('change_type', { ids: [1], type: 5 }); report.steps[0].step = 2; await p.preview();
      const t0 = performance.now(); while (!p.changesEl.querySelector('[data-type-receipt]')) { if (performance.now() - t0 > 5000) throw new Error('timeout waiting for the receipt'); await new Promise((r) => setTimeout(r, 30)); }
      assert.equal(read, 2); assert.ok(String(p.changesEl.querySelector('[data-type-receipt]').textContent).includes('101'));
      // Approved: the history and Ångra say the first step in words and how many more there were, not only that it was a change set.
      const { t } = D.require('ui/i18n'); const recipes = D.require('data/recipes'); const apply = recipes.apply; const first = p.stepText(p.state.changeset.ops[0]); const told = /** @type {any[]} */ ([]); recipes.apply = async (/** @type {any[]} */ ...a) => { told.push(a[3]); return {}; };
      try { await p.approve(); } finally { recipes.apply = apply; }
      const want = t('changes.said.more', { kind: t('op.ifc_changeset.hand'), first, n: '1' }); assert.ok(first && want.includes(first)); assert.deepEqual(told, [{ description: want, undoLabel: want, ai: false }]);
    } finally {
      [ifcOps.previewChangeset, step.plan] = real; report.steps[0].step = 1;
      if (p) { p.destroy(); p.changesEl.remove(); } if (id) await D.require('data/datasets').remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Snitt's box round a part of the model (P-965, ui/bearbeta/section-round): round the marked, a room, a storey, a type and a
 * group, a material, a status and a system, the margin, the box turned with the house (P-1461), and the view straight at the box.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }

  test('section round: a group holds what the groups in it hold, and a group in itself ends (P-965)', async (assert) => {
    await D.ensure(['bearbeta'], () => true);
    const round = D.require('ui/bearbeta/section-round');
    assert.deepEqual(round.reach(1, new Map([[1, [10, 2]], [2, [11, 1]]])).sort((a, b) => a - b), [2, 10, 11]);
    const house = { min: [0, 0, -0.3], max: [10, 8, 2.6] };
    assert.deepEqual([round.floorOf(house, 0), round.floorOf(house, 124.5), round.floorOf(house, null)], [0, -0.3, -0.3], 'a cut goes from the storey\'s level, not from under its slab');
    assert.deepEqual([30, -30, 60, 45, -45, 90, 180, 0].map(round.quarter), [30, -30, -30, 45, 45, 0, 0, 0], 'a box turned a quarter is the same box');
    assert.deepEqual(round.grown({ min: [0, 1, 2], max: [3, 4, 5] }, 0.5), { min: [-0.5, 0.5, 1.5], max: [3.5, 4.5, 5.5] });
  });

  test('section round: in Bearbeta the box goes round the marked, a storey, a type, a group and a room, and the view turns straight at it (P-965)', async (assert) => {
    const { t } = D.require('ui/i18n'); const datasets = D.require('data/datasets'); const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root); let id = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      id = (await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 3, spaces: true, groups: true }), { format: 'model' }, null, 'Lådhus')).id;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the dataset');
      shell.store.set({ selectedId: id }); shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      const hd = () => /** @type {any} */ (root.querySelector('.dm-model-host'))._dmModel; const q = (sel) => /** @type {any} */ (root.querySelector('.dm-right ' + sel));
      /** @type {any} */ (root.querySelector('[data-model-section] button')).click();
      await waitFor(() => q('[data-model-section-lay]'), 5000, 'the panel');
      const draw = D.require('viz/model-draw'); const box = () => (hd().section().length ? draw.boxOfPlanes(hd().section(), { min: [-1e6, -1e6, -1e6], max: [1e6, 1e6, 1e6] }) : null);
      const like = (/** @type {number[]} */ ids, /** @type {number} */ margin, /** @type {string} */ what) => {
        const b = hd().boundsIfc(ids, true); const got = box();
        assert.ok(b && got && [0, 1, 2].every((k) => Math.abs(got.min[k] - b.min[k] + margin) < 1e-6 && Math.abs(got.max[k] - b.max[k] - margin) < 1e-6), what + ': ' + JSON.stringify([got, b]));
      };
      const press = (sel) => { const el = q(sel); (el.querySelector('button') || el).click(); };
      const set = (sel, value) => { const el = q(sel); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
      hd().select([]);
      press('[data-model-section-lay]');
      await waitFor(() => q('[data-model-section-error]'), 5000, 'told to mark something');
      assert.equal(q('[data-model-section-error]').textContent, t('model.section.round.none')); assert.equal(box(), null);
      assert.equal(q('[data-model-section-look]'), null, 'no way to look at a box that is not there');
      const model = D.require('data/model'); const walls = (await model.rowsOf(id, "select id from data where typ like 'IfcWall%' order by id")).map((r) => Number(r.id));
      hd().select([walls[0]]); press('[data-model-section-lay]');
      await waitFor(box, 5000, 'the box'); like([walls[0]], 0.5, 'the marked wall');
      set('[data-model-section-margin]', '1'); await waitFor(() => Math.abs(box().min[2] - hd().boundsIfc([walls[0]], true).min[2] + 1) < 1e-6, 5000, 'a wider margin'); like([walls[0]], 1, 'with the margin');
      // The view straight at it from the front: no perspective, and the box's middle in the middle.
      press('[data-model-section-look="front"]');
      const b = box(); const at = hd().screenOf([0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2)); const c = hd().renderer.domElement;
      assert.equal(hd().projection(), 'orthographic'); assert.ok(Math.abs(at[0] - c.clientWidth / 2) < 2 && Math.abs(at[1] - c.clientHeight / 2) < 2, 'its middle in the middle: ' + at);
      const from = hd().screenOf(b.min); const to = hd().screenOf([b.min[0], b.max[1], b.min[2]]); assert.ok(Math.hypot(from[0] - to[0], from[1] - to[1]) < 2, 'a side that runs from the eye is a point');
      const chosen = async (/** @type {string} */ kind, /** @type {(o: any) => boolean} */ pick) => {
        const old = JSON.stringify(box()); set('[data-model-section-round]', kind);
        const el = await waitFor(() => q(`[data-model-section-item="${kind}"]`), 10000, 'the list: ' + kind); const one = Array.from(el.options).find((o) => o.value && pick(o)); if (!one) throw new Error('nothing of the kind ' + kind);
        set('[data-model-section-item]', one.value); await waitFor(() => JSON.stringify(box()) !== old || q('[data-model-section-error]'), 20000, 'the box: ' + kind); assert.equal(q('[data-model-section-error]'), null, kind); return one.value;
      };
      const ids = async (/** @type {string} */ where) => (await model.rowsOf(id, 'select id from data where ' + where)).map((r) => Number(r.id));
      const storey = await chosen('storey', () => true); like(await ids(`vaning = '${storey}'`), 1, 'the storey');
      const type = await chosen('type', () => true); like(await ids(`typnamn = '${type}'`), 1, 'the type');
      await chosen('system', (o) => (o.label || o.textContent) === 'Stomme'); like(walls.filter((_x, i) => i % 3 === 0), 1, 'the system');
      const material = await chosen('material', () => true); like(await ids(`material = '${material}'`), 1, 'the material');
      await chosen('status', (o) => o.value === 'NEW'); like(await ids("id in (select id from _properties where namn = 'Status' and varde = 'NEW')"), 1, 'the status');
      set('[data-model-section-round]', 'group'); await waitFor(() => q('[data-model-section-noitems]'), 10000, 'no groups beside the system');
      const room = await chosen('room', (o) => /\S+ · /.test(o.label || o.textContent)); like([Number(room)], 1, 'the room, whose shape is read for it');
      press('[data-model-section-clear]'); await waitFor(() => !box(), 5000, 'the section taken away');
      return 'ok';
    } finally { root.remove(); if (id) await datasets.remove(id); D.require('viz/model-draw').clearCache(); }
  }, 90000);

  test('section round: a turned box and its planes are the same, also far from the origin, and other planes are no box (P-1461)', async (assert) => {
    await D.ensure(['model'], () => true);
    const draw = D.require('viz/model-draw'); const wide = { min: [-9, -9, -9], max: [9, 9, 9] };
    for (const [turn, x, y] of [[30, 0, 0], [-12.5, 674000, 6580000], [45, 3, -4]]) {
      const mid = draw.turnedTo([x, y, 0], turn); const box = { min: [mid[0] - 5, mid[1] - 3, 0], max: [mid[0] + 5, mid[1] + 3, 4], turn };
      const planes = draw.boxPlanes(box); const back = draw.boxOfPlanes(planes, wide);
      assert.equal(planes.length, 6); assert.equal(back.turn, turn);
      assert.ok([0, 1, 2].every((k) => Math.abs(back.min[k] - box.min[k]) < 1e-6 && Math.abs(back.max[k] - box.max[k]) < 1e-6), turn + ': ' + JSON.stringify([box, back]));
      const level = draw.boxOfPlanes(planes.slice(0, 4), wide); assert.deepEqual([level.min[2], level.max[2]], [-9, 9], 'without a top and a bottom the bounds\'');
      assert.equal(draw.boxOfPlanes(planes.slice(1), wide), null, 'three sides are no box');
      assert.equal(draw.boxOfPlanes(planes.slice(0, 5).concat({ location: [x, y, 4], direction: [0, 1, 1] }), wide), null, 'nor with a leaning top');
    }
    return 'ok';
  });

  test('section round: the box turns after a house that stands askew, its sides move along it, and the view turns straight at it (P-1461)', async (assert) => {
    const { t } = D.require('ui/i18n'); const datasets = D.require('data/datasets'); const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root); let id = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      id = (await D.require('io/import').run(D.require('tests/fixtures/drawing-house').ifcFile({ turn: 30 }), { format: 'model' }, null, 'Snett hus')).id;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the dataset');
      shell.store.set({ selectedId: id }); shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      const hd = () => /** @type {any} */ (root.querySelector('.dm-model-host'))._dmModel; const q = (sel) => /** @type {any} */ (root.querySelector('.dm-right ' + sel));
      const press = (sel) => { const el = q(sel); (el.querySelector('button') || el).click(); }; const draw = D.require('viz/model-draw');
      const box = () => (hd().section().length ? draw.boxOfPlanes(hd().section(), { min: [-1e6, -1e6, -1e6], max: [1e6, 1e6, 1e6] }) : null);
      /** @type {any} */ (root.querySelector('[data-model-section] button')).click();
      await waitFor(() => q('[data-model-section-follow]'), 5000, 'the panel');
      const angle = () => Number(String((q('[data-model-section-turn] input') || q('[data-model-section-turn]')).value).replace(',', '.'));
      press('[data-model-section-follow]'); await waitFor(() => Math.abs(angle() - 30) < 0.05, 10000, 'the house\'s angle: ' + angle());
      assert.equal(box(), null, 'nothing is cut yet'); assert.ok(q('.dm-model-section-axis').textContent.includes(t('model.section.axis.x.turned')), 'the sliders go along the box');
      const wall = (await D.require('data/model').rowsOf(id, "select id from data where typ like 'IfcWall%' order by id")).map((r) => Number(r.id))[0];
      hd().select([wall]); press('[data-model-section-lay]'); await waitFor(box, 5000, 'the box');
      const b = box(); const straight = hd().boundsIfc([wall], true); const size = [0, 1].map((k) => b.max[k] - b.min[k] - 1).sort((x, y) => x - y);
      assert.ok(Math.abs(b.turn - 30) < 0.05 && size[0] < 0.6 && size[0] < Math.min(straight.max[0] - straight.min[0], straight.max[1] - straight.min[1]), 'as thick as the wall: ' + JSON.stringify([b, straight]));
      const corner = draw.turnedTo(b.min, -b.turn); const deep = draw.turnedTo([b.min[0], b.max[1], b.min[2]], -b.turn);
      hd().setProjection('perspective'); press('[data-model-section-look="front"]'); assert.equal(hd().projection(), 'orthographic');
      const from = hd().screenOf(corner); const to = hd().screenOf(deep); assert.ok(Math.hypot(from[0] - to[0], from[1] - to[1]) < 2, 'the side that runs from the eye is a point');
      hd().redraw(); const side = await waitFor(() => root.querySelector('[data-model-section-handle="to-x"]:not([hidden])'), 5000, 'the handle');
      side.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true, cancelable: true }));
      assert.ok(Math.abs(box().max[0] - b.max[0] + 0.1) < 1e-6 && Math.abs(box().max[1] - b.max[1]) < 1e-6 && box().turn === b.turn, 'moved along the box: ' + JSON.stringify(box()));
      // A standard view is straight at the cut too, and a plane by itself has a button of its own.
      hd().setProjection('perspective'); hd().standardView('top'); assert.equal(hd().projection(), 'orthographic');
      hd().setProjection('perspective'); hd().setSection([{ location: corner, direction: [1, 1, 0] }]);
      press('[data-model-section-clear]'); await waitFor(() => !box(), 5000, 'the section taken away');
      hd().setSection([{ location: corner, direction: [1, 1, 0] }]); /** @type {any} */ (root.querySelector('[data-model-section] button')).click(); /** @type {any} */ (root.querySelector('[data-model-section] button')).click();
      await waitFor(() => q('[data-model-section-face="0"]'), 5000, 'the plane\'s button'); press('[data-model-section-face="0"]'); assert.equal(hd().projection(), 'orthographic');
      return 'ok';
    } finally { root.remove(); if (id) await datasets.remove(id); D.require('viz/model-draw').clearCache(); }
  }, 90000);
})();

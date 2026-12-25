// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the storeys drawn apart (P-431, viz/model-explode): the levels, the picture, the rays and the boxes that follow, the
 * meshes read that never change, a tool that puts the storeys together, and Bearbeta's sliders;
 * and for the small pictures from three sides (viz/model-sides).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { meshes, withBoxes } = D.require('tests/fixtures/boxes');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }

  test('explode: storeys at nearly the same height are one level, whatever file they are in (P-431)', (assert) => {
    const { levelsOf } = D.require('viz/model-explode');
    assert.deepEqual(levelsOf([0, 3, 6]), [0, 1, 2]);
    assert.deepEqual(levelsOf([6, 0.2, 3.1, 0, 3, 7]), [2, 0, 1, 0, 1, 2]);
    assert.deepEqual(levelsOf([0, NaN, 3]), [0, 0, 1]);
  });

  test('explode: marked elements go away from their common centre, on top of their storey (P-431)', (assert) => {
    const { outward } = D.require('viz/model-explode');
    const box = (x, y) => ({ min: [x, y, 0], max: [x + 1, y + 1, 1] }); const stats = new Map([[1, box(0, 0)], [2, box(4, 0)], [3, box(0, 6)]]);
    assert.deepEqual(outward([], { ids: [1, 2, 9], by: 0.5 }, stats), [{ ids: [1], shift: [-1, 0, 0] }, { ids: [2], shift: [1, 0, 0] }], 'one without a shape is left out');
    assert.deepEqual(outward([{ ids: [2, 3], shift: [0, 4, 0] }], { ids: [1, 2], by: 1 }, stats), [{ ids: [3], shift: [0, 4, 0] }, { ids: [1], shift: [-2, 0, 0] }, { ids: [2], shift: [2, 4, 0] }]);
  });

  test('explode: three small pictures show the same from other sides, follow what is shown, and leave the view as it was (P-431)', async (assert) => {
    const { heightOf } = D.require('viz/model-sides');
    assert.ok(Math.abs(heightOf({ min: [0, 0, 0], max: [6, 3, 2] }, [1, 0, 0], [0, 1, 0], 1.5) - 4 * 1.08) < 1e-9, 'as wide as it is'); assert.ok(Math.abs(heightOf({ min: [0, 0, 0], max: [6, 5, 2] }, [1, 0, 0], [0, 1, 0], 1.5) - 5 * 1.08) < 1e-9, 'as high as it is');
    const red = [1, 0, 0, 1]; const blue = [0, 0, 1, 1];
    // Seen from the front red stands to the left of blue; from the right only blue; from above both.
    await withBoxes([{ id: 1, min: [0, 0, 0], max: [2, 4, 2], color: red }, { id: 2, min: [3, 0, 0], max: [5, 4, 2], color: blue }], async (hd, host) => {
      const list = ['top', 'front', 'right'].map((name) => { const canvas = document.createElement('canvas'); canvas.style.cssText = 'position:absolute; left:0; top:0; width:150px; height:100px;'; host.appendChild(canvas); return { name, canvas }; });
      const camera = JSON.stringify(hd.view()); hd.redraw(); const before = hd.png();
      hd.setSides(list);
      const turns = () => list.map((x) => Number(x.canvas.getAttribute('data-model-side-drawn')) || 0);
      await waitFor(() => turns().every((n) => n > 0), 10000, 'the pictures');
      const tint = (k, u, v) => { const c = list[k].canvas; const d = /** @type {any} */ (c.getContext('2d')).getImageData(Math.floor(u * c.width), Math.floor(v * c.height), 1, 1).data; return d[0] > d[2] + 40 ? 'red' : d[2] > d[0] + 40 ? 'blue' : 'none'; };
      assert.deepEqual([tint(1, 0.3, 0.5), tint(1, 0.5, 0.5), tint(1, 0.7, 0.5)], ['red', 'none', 'blue'], 'from the front');
      assert.deepEqual([tint(2, 0.5, 0.5), tint(0, 0.3, 0.5), tint(0, 0.7, 0.5)], ['blue', 'red', 'blue'], 'from the right and from above');
      assert.equal(JSON.stringify(hd.view()), camera, 'the view stands where it did'); assert.equal(hd.png(), before, 'and shows what it did');
      const was = Math.max(...turns()); hd.setVisible([1]);
      await waitFor(() => turns().every((n) => n > was), 10000, 'drawn anew');
      assert.deepEqual([tint(2, 0.5, 0.5), tint(1, 0.5, 0.5)], ['red', 'red'], 'only what is shown, framed about it');
      hd.setSides(null); const now = turns(); hd.setVisible(null); await wait(600); assert.deepEqual(turns(), now, 'and none when they are off');
    }, {}, {});
  });

  test('explode: the picture, the clicks and the boxes follow, the meshes read stay, and all comes back (P-431)', async (assert) => {
    const draw = D.require('viz/model-draw');
    const read = await draw.indexed(meshes([{ id: 1, min: [0, 0, 0], max: [6, 3, 6] }, { id: 2, min: [0, 3, 0], max: [6, 6, 6] }]));
    const kept = read.batches[1].positions.slice(); const box = JSON.stringify(read.box);
    let together = 0;
    await withBoxes([], async (hd, host) => {
      const canvas = hd.renderer.domElement;
      hd.standardView('front'); hd.fit(null, [0, 0, 1]); hd.redraw();
      const at = (z) => hd.screenOf([3, -6, z]);
      const met = (z) => hd.elementsAt(...at(z)).map((x) => x.id);
      assert.deepEqual(met(4.5), [2]);
      hd.select([2]);
      assert.equal(await hd.setApart([{ ids: [1], shift: [0, 0, 0] }, { ids: [2], shift: [0, 0, 4] }]), true);
      hd.fit(null, [0, 0, 1]); hd.redraw();
      assert.ok(hd.apart() && host.hasAttribute('data-model-apart'));
      assert.deepEqual(met(8.5), [2], 'the upper one is met where it is drawn');
      assert.deepEqual(met(5), [], 'and nothing between them');
      assert.equal(hd.pickAt(...at(8.5)), 2); assert.equal(hd.pickAt(...at(5)), null, 'the same in the picture for picking');
      assert.deepEqual([hd.boundsIfc([2]).min[2], hd.boundsIfc([2]).max[2]], [7, 10]);
      assert.deepEqual(Array.from(read.batches[1].positions), Array.from(kept), 'the meshes read are untouched'); assert.equal(JSON.stringify(read.box), box);
      // Two calls at once: the last one counts.
      const first = hd.setApart([{ ids: [2], shift: [0, 0, 9] }]); const last = hd.setApart([{ ids: [2], shift: [0, 0, 1] }]);
      await Promise.all([first, last]);
      assert.equal(hd.boundsIfc([2]).min[2], 4);
      hd.setTool({ click() {}, move() {} });
      assert.ok(!hd.apart() && !host.hasAttribute('data-model-apart') && together === 1, 'a tool puts them together');
      hd.setTool(null); hd.fit(null, [0, 0, 1]); hd.redraw();
      assert.deepEqual(met(4.5), [2]); assert.equal(hd.boundsIfc([2]).min[2], 3);
      assert.ok(canvas.width > 0);
    }, { onTogether: () => { together++; } }, { meshes: read });
  });

  test('explode: an element the steps have moved is drawn, met and measured in its new place, also with the storeys apart, and comes back (P-1021)', async (assert) => {
    const draw = D.require('viz/model-draw'); const inView = (id, a, b) => ({ id, min: [a[0], a[2], -b[1]], max: [b[0], b[2], -a[1]] });
    const read = await draw.indexed(meshes([inView(1, [0, 0, 0], [2, 1, 3]), inView(2, [4, 0, 0], [6, 1, 3])]));
    const kept = read.batches.map((b) => [b.positions.slice(), b.normals.slice()]);
    await withBoxes([], async (hd) => {
      hd.standardView('top'); const met = (x, y) => hd.pickAt(...hd.screenOf([x, y, 3])); const box = (id) => { const b = hd.boundsIfc([id]); return [...b.min, ...b.max].map((v) => Math.round(v * 1000) / 1000 + 0); };
      hd.redraw(); assert.deepEqual([met(1, 0.5), met(1, 4)], [1, null]);
      const up = { moves: new Map([[1, { at: (p) => [p[0], p[1] + 3.5, p[2]], turn: [1, 0] }]]) };
      hd.setDraft(up); hd.redraw(); assert.deepEqual([met(1, 0.5), met(1, 4), met(5, 0.5), box(1)], [null, 1, 2, [0, 3.5, 0, 2, 4.5, 3]], 'moved, and only that one');
      assert.equal(await hd.setApart([{ ids: [1], shift: [0, 0, 5] }]), true); assert.deepEqual(box(1), [0, 3.5, 5, 2, 4.5, 8], 'apart from its new place'); await hd.setApart(null); assert.deepEqual(box(1), [0, 3.5, 0, 2, 4.5, 3]);
      // Mirrored in the line y = 0 (P-1236).
      hd.setDraft({ moves: new Map([[1, { at: (p) => [p[0], -p[1], p[2]], turn: [1, 0], over: true }]]) }); assert.deepEqual(box(1), [0, -1, 0, 2, 0, 3]); hd.redraw(); assert.equal(met(1, -0.5), 1);
      // A quarter of a turn about its corner: the faces are lit as they lie.
      hd.setDraft({ moves: new Map([[1, { at: (p) => [-p[1], p[0], p[2]], turn: [0, 1] }]]) }); assert.deepEqual(box(1), [-1, 0, 0, 0, 2, 3]);
      const b = hd.meshes.batches[hd.meshes.byElement.get(1)[0]]; const [, first, n] = hd.meshes.byElement.get(1);
      for (let k = first; k < first + n; k += 3) {
        const [p, q, r] = [0, 1, 2].map((i) => { const v = b.index[k + i] * 3; return [b.positions[v], b.positions[v + 1], b.positions[v + 2]]; }); const u = q.map((v, i) => v - p[i]); const w = r.map((v, i) => v - p[i]);
        const c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...c); const v = b.index[k] * 3;
        assert.ok(Math.abs(c.reduce((sum, x, i) => sum + x / l * b.normals[v + i], 0) - 1) < 1e-4, 'the normal stands out from its face');
      }
      hd.setDraft(null); hd.redraw(); assert.deepEqual([met(1, 0.5), box(1)], [1, [0, 0, 0, 2, 1, 3]], 'undone');
      read.batches.forEach((x, i) => assert.deepEqual([Array.from(x.positions), Array.from(x.normals)], kept[i].map((y) => Array.from(y)), 'the meshes read are untouched'));
    }, {}, { meshes: read });
  }, 30000);

  test('explode: Bearbeta draws the storeys of a model apart with a slider, and a saved view remembers it (P-431)', async (assert) => {
    const datasets = D.require('data/datasets');
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    let id = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      id = (await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Isärhus')).id;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the dataset');
      shell.store.set({ selectedId: id });
      shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      const hd = /** @type {any} */ (root.querySelector('.dm-model-host'))._dmModel;
      const upper = (await (await datasets.ensureOpen(id)).engine.exec("select id from data where vaning = (select max(vaning) from data) and typ like 'IfcWall%'"))[0].values.map((r) => Number(r[0])).filter((x) => hd.meshes.byElement.has(x));
      assert.ok(upper.length > 0, 'walls on the upper storey');
      const from = hd.boundsIfc(upper).min[2];
      /** @type {any} */ (root.querySelector('[data-model-scene-toggle] button')).click();
      const slider = () => /** @type {any} */ (root.querySelector('.dm-right [data-model-apart] input'));
      await waitFor(() => slider() && !slider().disabled, 8000, 'the slider');
      slider().value = '4'; slider().dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => hd.apart(), 5000, 'apart');
      assert.ok(Math.abs(hd.boundsIfc(upper).min[2] - from - 4) < 0.01, 'the upper storey four metres up: ' + (hd.boundsIfc(upper).min[2] - from));
      const click = (sel) => /** @type {any} */ (root.querySelector(sel + ' button')).click();
      click('[data-model-views-toggle]');
      await waitFor(() => root.querySelector('.dm-right [data-model-views-add]'), 5000, 'the saved views');
      click('[data-model-views-add]');
      await waitFor(() => root.querySelector('[data-model-saved-view]'), 5000, 'the view saved');
      slider().value = '0'; slider().dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => !hd.apart(), 5000, 'together');
      // The marked parts apart: two are needed, and they go away from each other while the rest stays.
      const spread = () => /** @type {any} */ (root.querySelector('.dm-right [data-model-spread] input')); const pull = (v) => { spread().value = v; spread().dispatchEvent(new Event('change', { bubbles: true })); };
      hd.select([]); pull('1'); assert.ok(!(/** @type {any} */ (root.querySelector('[data-model-spread-few]')).hidden) && spread().value === '0', 'two must be marked');
      const all = Array.from(hd.meshes.byElement.keys()); const mid = (id) => { const b = hd.boundsIfc([id]); return b.min.map((v, k) => (v + b.max[k]) / 2); };
      const pair = upper.concat(all.filter((id) => !upper.includes(id))).slice(0, 2); const far = () => Math.hypot(...mid(pair[0]).map((v, k) => v - mid(pair[1])[k])); const at = far();
      hd.select(pair); pull('1'); await waitFor(() => hd.apart(), 5000, 'the parts apart'); assert.ok(Math.abs(far() - 2 * at) < 0.01, 'twice as far from each other');
      pull('0'); await waitFor(() => !hd.apart(), 5000, 'the parts together'); assert.ok(Math.abs(far() - at) < 0.01);
      // The small views: on with the switch, and a click turns the view.
      const sw = /** @type {any} */ (root.querySelector('.dm-right [data-model-sides]'));
      // A narrow window has no room for them, and then the switch is away too.
      const narrow = matchMedia('(max-width: 760px)').matches; assert.equal(getComputedStyle(sw).display === 'none', narrow, 'the switch shows where the small views do');
      if (!narrow) {
        sw.checked = true; sw.dispatchEvent(new Event('change', { bubbles: true }));
        await waitFor(() => root.querySelectorAll('.dm-model-host [data-model-side] canvas[data-model-side-drawn]').length === 3, 10000, 'the small views');
        /** @type {any} */ (root.querySelector('[data-model-side="top"]')).click(); const v = hd.view(); assert.ok(v.position[1] - v.target[1] > 10 * Math.hypot(v.position[0] - v.target[0], v.position[2] - v.target[2]), 'seen from above');
        sw.checked = false; sw.dispatchEvent(new Event('change', { bubbles: true })); assert.ok(!root.querySelector('[data-model-sides-shown]'));
      }
      click('[data-model-saved-view]');
      await waitFor(() => hd.apart(), 5000, 'apart again');
      assert.equal(slider().value, '4');
      // With the panel closed a line under the view says so, with the way back (G297).
      const line = () => /** @type {any} */ (root.querySelector('[data-model-apart-bar]')); assert.ok(line().hidden, 'not beside the slider');
      click('[data-model-scene-toggle]'); assert.ok(!line().hidden && line().textContent.includes(D.t('model.apart.bar')), line().textContent);
      click('[data-model-apart-join]'); await waitFor(() => !hd.apart() && line().hidden, 5000, 'put together');
      return 'ok';
    } finally {
      root.remove();
      if (id) await datasets.remove(id);
      D.require('viz/model-draw').clearCache();
    }
  }, 120000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the section's handles in 3D (P-357, viz/section-handles) and the views kept by name with a model (ui/bearbeta/model-scene):
 * a side dragged with the pointer and moved with the keys, a plane at another angle, and in Bearbeta the sliders that follow and a
 * view saved, shown again, kept over an undo and taken away.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { withBoxes } = D.require('tests/fixtures/boxes');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const near = (a, b, tol) => Math.abs(a - b) <= tol;
  /** A pointer pressed on a handle, moved to a point of the canvas and let go. */
  function drag(canvas, el, to, how = 'pointerup') {
    const box = canvas.getBoundingClientRect(); const at = el.getBoundingClientRect();
    const ev = (type, x, y, target) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, button: type === 'pointermove' ? -1 : 0, buttons: 1, clientX: x, clientY: y }));
    ev('pointerdown', at.left + at.width / 2, at.top + at.height / 2, el);
    ev('pointermove', box.left + to[0], box.top + to[1], window);
    ev(how, box.left + to[0], box.top + to[1], window);
  }
  const BOX = [{ id: 1, min: [0, 0, 0], max: [8, 4, 6] }];
  const BOUNDS = { min: [0, -6, 0], max: [8, 0, 4] };

  test('section handles: the nearest point of a line to a ray, and none along the ray (P-357)', (assert) => {
    const { nearest } = D.require('viz/section-handles');
    assert.ok(near(nearest([0, 0, 0], [0, 0, 1], { origin: [10, 0, 3], direction: [-1, 0, 0] }), 3, 1e-9));
    assert.ok(near(nearest([0, 0, 1], [0, 0, 1], { origin: [5, 0, 0], direction: [-Math.SQRT1_2, 0, Math.SQRT1_2] }), 4, 1e-9), 'from an angle');
    assert.equal(nearest([0, 0, 0], [0, 0, 1], { origin: [1, 0, 9], direction: [0, 0, -1] }), null);
  });

  test('section handles: a side follows the pointer, a pointer taken back leaves it and the keys move it (P-357)', async (assert) => {
    await withBoxes(BOX, async (hd, host) => {
      const canvas = hd.renderer.domElement; const draw = D.require('viz/model-draw');
      let done = 0;
      const handles = D.require('viz/section-handles').create(hd, { bounds: BOUNDS, done: () => { done++; } });
      try {
        hd.standardView('front'); hd.redraw();
        const names = handles.shown().map((x) => x.side).sort();
        assert.deepEqual(names, ['from-x', 'from-z', 'to-x', 'to-z'], 'from the front the two that point at the eye cannot be dragged');
        const el = (side) => /** @type {HTMLElement} */ (host.querySelector(`[data-model-section-handle="${side}"]`));
        assert.equal(el('to-z').getAttribute('role'), 'slider');
        const box = () => draw.boxOfPlanes(hd.section(), BOUNDS);
        drag(canvas, el('to-z'), hd.screenOf([4, -3, 2.5]));
        assert.ok(near(box().max[2], 2.5, 0.05), 'the upper side dragged to 2.5 m: ' + box().max[2]);
        assert.ok(near(box().min[2], 0, 1e-6) && near(box().max[0], 8, 1e-6), 'the others where they were');
        assert.equal(done, 1);
        hd.redraw();
        const shown = handles.shown().find((x) => x.side === 'to-z'); const at = hd.screenOf([4, -3, box().max[2]]);
        assert.ok(near(shown.x, at[0], 1.5) && near(shown.y, at[1], 1.5), 'the handle follows its side');
        assert.ok(near(Number(el('to-z').getAttribute('aria-valuenow')), 2.5, 0.05));
        drag(canvas, el('to-z'), hd.screenOf([4, -3, 1]), 'pointercancel');
        assert.ok(near(box().max[2], 2.5, 0.05), 'a pointer taken back leaves it: ' + box().max[2]);
        el('to-x').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true, cancelable: true }));
        assert.ok(near(box().max[0], 7, 1e-6), 'a metre with Shift');
        hd.redraw();
        drag(canvas, el('from-z'), hd.screenOf([3.5, -3, 3.9]));
        assert.ok(box().min[2] < box().max[2], 'a side never passes the other');
        // A plane at an angle has a handle of its own.
        hd.setSection([{ location: [4, -3, 2], direction: [1, 0, 1] }]); hd.redraw();
        assert.deepEqual(handles.shown().map((x) => x.side), ['plane-0']);
        el('plane-0').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
        const c = hd.section()[0];
        assert.ok(near((c.location[0] + c.location[2]) / Math.SQRT2, 6 / Math.SQRT2 + 0.1, 1e-6), 'moved along its direction');
        hd.setSection([]); hd.standardView('top'); hd.redraw();
        assert.ok(!handles.shown().some((x) => x.side === 'to-z'), 'from above the height cannot be dragged');
      } finally { handles.destroy(); }
      assert.equal(host.querySelector('[data-model-section-handles]'), null);
    });
  });

  test('section: in Bearbeta the sliders follow the handles, and a view is saved by name, shown again and kept over a restored version (P-357)', async (assert) => {
    const datasets = D.require('data/datasets');
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    let id = null; let other = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      id = (await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Snitthus')).id;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the dataset');
      shell.store.set({ selectedId: id });
      shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      const hd = () => /** @type {any} */ (root.querySelector('.dm-model-host'))._dmModel;
      const click = (sel) => /** @type {any} */ (root.querySelector(sel + ' button')).click();
      assert.equal(root.querySelector('[data-model-section-handles]'), null, 'no handles before the panel is open');
      click('[data-model-section]');
      const side = /** @type {HTMLElement} */ (await waitFor(() => root.querySelector('[data-model-section-handle="to-z"]'), 5000, 'the handles'));
      const slider = () => Number(/** @type {any} */ (root.querySelector('.dm-right [data-model-section-to-z] input')).value);
      await waitFor(() => root.querySelector('.dm-right [data-model-section-to-z] input'), 5000, 'the sliders');
      assert.equal(slider(), 100);
      side.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', shiftKey: true, bubbles: true, cancelable: true }));
      await waitFor(() => slider() < 99, 5000, 'the slider follows');
      assert.equal(hd().section().length, 6);
      // STEP-kod has no 3D view to cut: Snitt and 3D-bilden go from the inspector, their buttons are off, and both come back with 3D.
      const to = (view) => root.querySelector('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:' + view } })); const panels = () => ['[data-model-section-panel]', '[data-model-scene]'].map((x) => !!root.querySelector('.dm-right ' + x));
      click('[data-model-scene-toggle]'); await waitFor(() => panels().every(Boolean), 5000, 'both panels'); to('step');
      await waitFor(() => !panels().some(Boolean), 5000, 'neither in STEP-kod'); assert.ok(root.querySelector('[data-model-section]').hasAttribute('disabled') && root.querySelector('[data-model-scene-toggle]').hasAttribute('disabled'), 'their buttons off');
      to('3d'); await waitFor(() => panels().every(Boolean), 5000, 'back with 3D'); assert.equal(hd().section().length, 6, 'the section too'); click('[data-model-scene-toggle]');

      click('[data-model-views-toggle]');
      const panel = await waitFor(() => root.querySelector('.dm-right [data-model-views]'), 5000, 'the panel');
      const name = /** @type {any} */ (panel.querySelector('[data-model-views-name] input'));
      name.value = 'Plan 1'; name.dispatchEvent(new Event('input', { bubbles: true }));
      const from = hd().toIfc(hd().view().position);
      click('[data-model-views-add]');
      await waitFor(() => root.querySelector('[data-model-saved-view="Plan 1"]'), 5000, 'the view saved');
      const kept = (await datasets.ensureOpen(id)).meta.savedViews;
      assert.equal(kept.length, 1); assert.equal(kept[0].viewpoint.clipping_planes.length, 6); assert.equal(kept[0].looks.caps, true);
      hd().setSection([]); hd().standardView('top'); to('step'); await waitFor(() => root.querySelector('[data-model-section]').hasAttribute('disabled'), 5000, 'STEP-kod');
      // A view kept is of the 3D view, which opens with it.
      click('[data-model-saved-view="Plan 1"]'); await waitFor(() => !root.querySelector('[data-model-section]').hasAttribute('disabled'), 5000, '3D');
      await waitFor(() => hd().section().length === 6, 5000, 'the section back');
      const now = hd().toIfc(hd().view().position);
      assert.ok(now.every((v, k) => near(v, from[k], 0.01)), 'the camera where it stood: ' + now + ' / ' + from);
      // The views are the person's, not the version's: an earlier file laid back leaves them.
      const bytes = await datasets.exportBytes(id);
      await datasets.updateMeta(id, { savedViews: kept.concat([Object.assign({}, kept[0], { name: 'Tak' })]) }, { quiet: true });
      await datasets.replaceBytes(id, bytes, { action: 'restore' });
      assert.deepEqual((await datasets.ensureOpen(id)).meta.savedViews.map((v) => v.name), ['Plan 1', 'Tak']);
      // A view of another model gives its look alone (P-433): the camera and the section stay. The model read in is the one chosen,
      // so the first is chosen again once the other is drawn.
      const drawn = () => (root.querySelector('.dm-model-loading') || !hd() ? 0 : hd().meshes.stats.size); const size = await waitFor(drawn, 30000, 'the model drawn again');
      other = (await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 3 }), { format: 'model' }, null, 'Mallhus')).id;
      await datasets.updateMeta(other, { savedViews: [{ name: 'Per klass', viewpoint: kept[0].viewpoint, hidden: [], colorBy: 'class', looks: { contours: true, shade: false, caps: true }, sun: null, apart: 0 }] }, { quiet: true });
      await waitFor(() => shell.store.get().selectedId === other && drawn() && drawn() !== size, 30000, 'the other model');
      shell.store.set({ selectedId: id });
      await waitFor(() => drawn() === size, 30000, 'the first model again');
      click('[data-model-views-toggle]');
      await waitFor(() => root.querySelector('.dm-right [data-model-saved-view="Plan 1"]'), 5000, 'its views');
      click('.dm-right [data-model-saved-view="Plan 1"]');
      await waitFor(() => hd().section().length === 6, 5000, 'its section');
      const look = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-right [data-model-views-look]'), 5000, 'the looks of other models'));
      const before = { at: hd().view().position.slice(), planes: hd().section().length };
      // Chosen by its name: other tests' models may have views too.
      look.value = look.options.find((o) => o.label === 'Per klass (Mallhus)').value; look.dispatchEvent(new Event('change'));
      await waitFor(() => /** @type {any} */ (root.querySelector('[data-model-color]')).value === 'class', 10000, 'the colours');
      await waitFor(() => D.require('ui/bearbeta/model-scene').looks.contours === true, 5000, 'the contours');
      assert.equal(before.planes, 6); assert.equal(hd().section().length, 6); assert.ok(hd().view().position.every((v, k) => near(v, before.at[k], 0.01)), 'the camera stays');
      return 'ok';
    } finally {
      root.remove();
      Object.assign(D.require('ui/bearbeta/model-scene').looks, { contours: false });
      if (other) await datasets.remove(other);
      if (id) await datasets.remove(id);
      D.require('viz/model-draw').clearCache();
    }
  }, 120000);
})();

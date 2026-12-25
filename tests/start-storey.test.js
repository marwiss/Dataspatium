// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what a model is met with when its lowest storey is an empty one for a height far from the building (P-862): 2D and the
 * modelling tools start on the lowest storey with parts of the building and keep the one the person chooses, and the 3D view frames
 * the building without a cube that stands far away by itself, which Anpassa till allt pressed again brings in; Modell ur foton starts
 * on the same storey (P-866). Own test data.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }

  test('start storey: the lowest with parts of the first building, else the first at or above ground (P-862)', (assert) => {
    const { startStorey } = D.require('ui/bearbeta/model-tools');
    const name = (list) => { const x = startStorey(list); return x ? x.name : null; };
    assert.equal(name([]), null);
    assert.equal(name([{ name: 'Hav', elevation: 0, empty: true }, { name: 'Grund', elevation: 47 }, { name: 'Plan 1', elevation: 50 }]), 'Grund');
    assert.equal(name([{ name: 'Källare', elevation: -3 }, { name: 'Plan 1', elevation: 0 }]), 'Källare', 'below ground, but built');
    assert.equal(name([{ name: 'Källare', elevation: -3, empty: true }, { name: 'Plan 1', elevation: 0, empty: true }, { name: 'Plan 2', elevation: 3, empty: true }]), 'Plan 1', 'nothing built yet');
    assert.equal(name([{ name: 'K2', elevation: -6, empty: true }, { name: 'K1', elevation: -3, empty: true }]), 'K2', 'none above ground');
    assert.equal(name([{ name: 'Plan 1', elevation: 0, building: 'Hus A', empty: true }, { name: 'Plan 1', elevation: 0, building: 'Hus B' }]), 'Plan 1');
    assert.equal(startStorey([{ name: 'P', elevation: 0, building: 'Hus A', empty: true }, { name: 'P', elevation: 0, building: 'Hus B' }]).building, 'Hus A', 'the first building\'s, not a neighbour\'s');
  });

  test('model framing: a cube far from the building is left out at first, and Anpassa till allt again brings it in (P-862)', async (assert) => {
    const house = [0, 1, 2, 3, 4].map((i) => ({ id: i + 1, min: [i * 2, 0, 0], max: [i * 2 + 2, 6, 8] }));
    const { withBoxes } = D.require('tests/fixtures/boxes');
    /** How far the camera stands from what it looks at. */
    const reach = (hd) => { const v = hd.view(); return Math.hypot(...v.position.map((x, k) => x - v.target[k])); };
    let bare = 0; await withBoxes(house, (hd) => { bare = reach(hd); hd.adapter.fit(); assert.ok(Math.abs(reach(hd) - bare) < 1e-6, 'nothing far: the same again'); });
    await withBoxes(house.concat([{ id: 9, min: [-3, -47, -3], max: [-2, -46, -2] }]), async (hd) => {
      assert.ok(Math.abs(reach(hd) - bare) < 1e-6, `as without the cube: ${reach(hd)}, ${bare}`);
      hd.adapter.fit(); assert.ok(reach(hd) > bare * 2.5, 'all of it: ' + reach(hd));
      hd.adapter.fit(); assert.ok(Math.abs(reach(hd) - bare) < 1e-6, 'and the building again');
      hd.adapter.zoomOut(); hd.redraw(); hd.adapter.fit(); assert.ok(Math.abs(reach(hd) - bare) < 1e-6, 'moved: the building first');
      hd.fit([9]); assert.ok(reach(hd) < bare / 2, 'the cube itself is still reached');
    });
    // One that stands near is no odd one.
    await withBoxes(house.concat([{ id: 9, min: [-6, 0, 0], max: [-5, 1, 1] }]), (hd) => { assert.ok(reach(hd) > bare * 1.05, 'a shed beside the house is framed'); });
    return 'ok';
  });

  test('start storey in Bearbeta: 2D and the tools start on Plan 1, and a storey chosen is kept (P-862)', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root);
    const q = (sel) => /** @type {any} */ (root.querySelector(sel));
    let meta = null; let photos = '';
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const text = D.require('tests/fixtures/drawing-house').ifcText({ gridAt: -47 });
      meta = await D.require('io/import').run(new File([text], 'hojd.ifc'), { format: 'model' }, null, 'Höjdhuset');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'in the store');
      shell.store.set({ selectedId: meta.id }); shell.activate('rita');
      await waitFor(() => q('.dm-model-host:not(.dm-model-plan) canvas.dm-model-canvas'), 60000, 'the 3D view');
      const at = () => { const m = q('[data-model-tools-storey]'); return m ? m.getAttribute('data-model-tools-storey') : ''; };
      assert.equal(at(), 'Plan 1', 'the tools');
      // Modell ur foton for new photos starts on the same storey.
      const c = document.createElement('canvas'); c.width = 80; c.height = 60; const g = /** @type {CanvasRenderingContext2D} */ (c.getContext('2d')); g.fillRect(10, 10, 20, 20);
      const png = /** @type {Blob} */ (await new Promise((resolve) => c.toBlob(resolve, 'image/png')));
      const images = await D.ensure(['import'], () => D.require('io/importers/images'));
      photos = (await images.importFiles([new File([png], 'foto 1.png', { type: 'image/png' })], { originals: true, beside: true }, 'Höjdhusets foton')).id;
      await shell.reloadDatasets(); await waitFor(() => shell.store.get().datasets.some((d) => d.id === photos), 5000, 'the photos in the store');
      const more = await waitFor(() => q('[data-model-photos]'), 5000, 'Modell ur foton'); (more.querySelector('button') || more).click();
      const pick = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open] [data-photo-model-collection]'), 15000, 'the dialog'));
      pick.value = photos; pick.dispatchEvent(new Event('change'));
      await waitFor(() => { const x = /** @type {any} */ (document.querySelector('dialog[open] [data-photo-model-storey]')); return x && x.value === 'Plan 1'; }, 10000, 'the photos\' parts on Plan 1 too');
      /** @type {HTMLDialogElement} */ (document.querySelector('dialog[open]')).close();
      const to = (id) => q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:' + id } }));
      const plan = (name) => waitFor(() => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey && m._dmStorey.name === name; }, 30000, name + ' in plan');
      to('2d'); await plan('Plan 1');
      q('[data-model-tools-storey]').items().find((x) => x.id === 'Havsnivå').onSelect(); await plan('Havsnivå');
      to('3d'); await waitFor(() => !q('[data-model-plan] .dm-model-plan-map'), 10000, '3D again');
      to('2d'); await plan('Havsnivå'); assert.equal(at(), 'Havsnivå', 'the one chosen, empty or not');
      // P-893: another storey of the same file is not read again; one chosen while the last is on its way takes its place, and a
      // tool chosen meanwhile works in the one that comes; the 3D view is not drawn while it does not show.
      await D.require('data/datasets').flushSaves(); const step = D.require('data/ifc-step'); const own = step.plan; let reads = 0;
      const choose = (id) => q('[data-model-tools-storey]').items().find((x) => x.id === id).onSelect(); choose('Plan 1'); await plan('Plan 1');
      step.plan = (...a) => { reads++; return own(...a); };
      try {
        choose('Havsnivå'); choose('Plan 1'); await wait(20); choose('Havsnivå'); await wait(5); choose('Plan 1');
        q('[data-model-tools-group="build"]').items().find((x) => x.id === 'wall').onSelect();
        await plan('Plan 1'); await waitFor(() => q('[data-model-plan] .dm-model-plan-map')._dmStorey?.tool(), 20000, 'the wall tool on the storey'); await wait(300);
      } finally { step.plan = own; }
      const shown = q('[data-model-plan] .dm-model-plan-map')._dmStorey;
      assert.deepEqual([reads, shown.name, at(), root.querySelectorAll('[data-model-plan] .ol-viewport').length, root.querySelectorAll('.dm-model-still').length], [0, 'Plan 1', 'Plan 1', 1, 0], 'the last one, alone, from what was read');
      const hd = q('.dm-model-host:not(.dm-model-plan)')._dmModel; const frames = () => hd.renderer.info.render.frame; const before = frames();
      hd.setVisible([]); hd.setVisible(null); await wait(200); assert.equal(frames(), before, 'the 3D view out of sight draws nothing');
      to('3d'); await waitFor(() => frames() > before, 10000, 'and is drawn when it shows');
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const d of document.querySelectorAll('dialog[open]')) /** @type {HTMLDialogElement} */ (d).close();
      for (const id of [meta && meta.id, photos]) if (id) await D.require('data/datasets').remove(id).catch(() => {});
    }
    return 'ok';
  }, 180000);
})();

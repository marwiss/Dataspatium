// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the tab 3D + 2D in Bearbeta (P-814): the 3D view and a storey in plan beside each other are the drawings the two tabs show
 * alone; an element chosen in either is marked in both, the storey follows the element chosen, a line begun in one goes on in the
 * other, a step is drafted in both, the bar and the 3D view's own buttons answer for the side worked in, and the bar between them
 * is moved with the keys. Under 1100 px the tab is not there. Own test data (tests/fixtures/ifc-fixture.js).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  test('3D + 2D: the model and a storey beside each other, with one choice, one storey and the same steps, and the bar of the side worked in (P-814)', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root);
    const q = (sel) => /** @type {any} */ (root.querySelector(sel));
    const { waitFor } = D.require('tests/pointer').hands(root, assert);
    let meta = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      // Two walls of 4 × 0.2 m on each of two storeys, centred at x = 0 and x = 5 m.
      meta = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Bredvidhuset');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'the dataset');
      shell.store.set({ selectedId: meta.id }); shell.activate('rita');
      await waitFor(() => q('.dm-model-host dm-viewcube'), 60000, 'the 3D view');
      const tabs = () => q('[data-view-tabs]'); const to = (id) => tabs().dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:' + id } }));
      if (matchMedia('(max-width: 1099px)').matches) {
        assert.ok(!tabs().tabs.some((x) => x.id === 'model:both'), 'one view at a time where the window is narrow');
        to('both'); await wait(100);
        assert.equal(q('[data-model-halves]').getAttribute('data-model-halves'), '', 'and nothing asks for two');
        return 'narrow: one view at a time';
      }
      const box3d = q('.dm-model-halves > .dm-model-host:not(.dm-model-plan)'); const box2d = q('[data-model-plan]'); const hd = box3d._dmModel; const canvas = hd.renderer.domElement;
      // The model whole in the view but the camera turned by the person: it is whole in the half of the view too.
      hd.fit(null, [-0.7, 0.4, 0.6]); hd.adapter.zoomIn(); hd.adapter.zoomOut(); hd.adapter.rotate(); hd.redraw(); const wholeBefore = hd.wholeSeen();
      to('both');
      const plan = () => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey; };
      const view = await waitFor(plan, 30000, 'the storey'); await wait(300);
      assert.equal(tabs().active, 'model:both');
      assert.deepEqual([wholeBefore, hd.wholeSeen()], [true, true], 'the model whole before and beside the plan');
      const [a, b] = [box3d, box2d].map((x) => x.getBoundingClientRect());
      assert.ok(a.width > 150 && b.width > 150 && a.right <= b.left && Math.abs(a.top - b.top) < 1, `beside each other: ${Math.round(a.width)} and ${Math.round(b.width)} px`);
      assert.ok(box3d._dmModel === hd && root.querySelectorAll('.dm-model-canvas').length === 1, 'the same 3D drawing, one of it');
      assert.ok(Math.abs(canvas.getBoundingClientRect().width - box3d.clientWidth) < 2, 'the 3D view as wide as its side');
      assert.ok(Math.abs(view.map.getSize()[0] - q('.dm-model-plan-map').clientWidth) < 2, 'and the storey as its');

      // The 3D side is worked in first: its buttons answer. A press in the storey turns the bar to it.
      const off = () => q('[data-model-section]').hasAttribute('disabled'); const worked = () => q('[data-model-halves]').getAttribute('data-model-halves');
      assert.deepEqual([worked(), off(), box3d.hasAttribute('data-model-worked')], ['3d', false, true]);
      const down = (el) => el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, isPrimary: true, pointerId: 1, button: 0 }));
      down(box2d); assert.deepEqual([worked(), off(), box2d.hasAttribute('data-model-worked')], ['2d', true, true]);
      const res = view.map.getView().getResolution(); const at = JSON.stringify(hd.view().position);
      q('dm-view-bar [data-view-tool="zoomIn"] button').click(); await wait(100);
      assert.ok(view.map.getView().getResolution() < res && JSON.stringify(hd.view().position) === at, 'the bar zooms the storey, not the 3D view');
      view.fit(); view.map.renderSync();

      // Chosen in the storey, marked in 3D.
      const px = view.pixelOf([5, 0]); const wall = view.pickAt(px[0], px[1]);
      view.map.dispatchEvent({ type: 'click', pixel: px, originalEvent: {} });
      await waitFor(() => hd.marked().includes(wall), 5000, 'the wall marked in 3D');
      // Chosen in 3D on the other storey: the storey follows, and marks it.
      const rows = (await (await D.require('data/datasets').ensureOpen(meta.id)).engine.exec("select id from data where typ like 'IfcWall%' and vaning = 'Plan 2'"))[0].values.map((r) => Number(r[0]));
      assert.ok(rows.length, 'walls on Plan 2');
      const seen = await waitFor(async () => {
        const w = canvas.clientWidth; const hgt = canvas.clientHeight;
        for (let y = 10; y < hgt; y += Math.max(6, hgt / 40)) for (let x = 10; x < w; x += Math.max(6, w / 40)) { const hit = hd.pickAt ? hd.pickAt(x, y) : null; const id = Number(hit && typeof hit === 'object' ? hit.id : hit); if (rows.includes(id)) return [x, y, id]; }
        return null;
      }, 20000, 'a wall of Plan 2 in sight');
      canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {};
      const r = canvas.getBoundingClientRect();
      for (const type of ['pointerdown', 'pointerup']) canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 1, button: 0, clientX: r.left + seen[0], clientY: r.top + seen[1] }));
      assert.equal(worked(), '3d', 'the press turned the bar to 3D');
      const second = await waitFor(() => { const v = plan(); return v && v.name === 'Plan 2' && v; }, 30000, 'the storey that has the wall');
      assert.ok(second.drawn().has(seen[2]) && box3d._dmModel === hd, 'with the wall in it, and the 3D view as it was');
      await waitFor(() => q('[data-model-tools-storey]').getAttribute('data-model-tools-storey') === 'Plan 2', 5000, 'the tools on the same storey');

      // A wall begun in the storey, its other end pressed in 3D: one step, drafted in the storey.
      down(box2d); q('[data-model-tools-group="build"]').items().find((x) => x.id === 'wall').onSelect();
      const tool = await waitFor(() => second.tool(), 20000, 'the tool on the storey'); assert.ok(!hd.tool(), 'on one side at a time');
      tool.click(...second.pixelOf([1, 3]), {});
      down(box3d); assert.ok(hd.tool() && !second.tool(), 'the tool goes with the press');
      // The tool's line stands under the two, not over the storey's own rows (P-1560).
      const under = q('[data-model-tools-prompt]').getBoundingClientRect(); const foot = Math.max(...[box3d, box2d].map((x) => x.getBoundingClientRect().bottom));
      assert.ok(under.height > 10 && under.top >= foot - 1, `the line at ${Math.round(under.top)} px, the views to ${Math.round(foot)} px`);
      const floor = second.frame.origin[2]; hd.tool().click(...hd.screenOf([3, 3, floor]), {});
      await waitFor(() => root.querySelectorAll('[data-changes-panel] [data-ai-changes] li').length === 1, 20000, 'one wall from a click on each side');
      await waitFor(() => plan() && plan().drafted() === 1, 5000, 'drafted in the storey');

      // The bar between them, with the keys: the storey wider, the 3D view narrower.
      const bar = q('.dm-model-halves > dm-splitter'); const before = box2d.getBoundingClientRect().width;
      bar.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); await wait(100);
      const after = box2d.getBoundingClientRect().width; const room = bar.parentElement.clientWidth > 600;
      if (room) assert.ok(after > before && after < before + 40, `a step wider: ${Math.round(before)} to ${Math.round(after)} px`);
      bar.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await wait(50);

      // To each of the tabs alone and back: the storey is not drawn anew on the way to 2D, and 3D takes the plan away.
      const kept = plan(); to('2d'); await wait(100);
      assert.ok(plan() === kept && box3d.hidden && !box2d.hidden && worked() === '', '2D alone, the storey as it stood');
      // A row under the storey with nothing in it takes no room, and the storey fitted in the wide view is whole in the half one (P-1560).
      const idle = Array.from(box2d.querySelectorAll('.dm-model-plan-note')).filter((x) => !x.firstChild);
      assert.ok(idle.length && idle.every((x) => x.getBoundingClientRect().height === 0), `${idle.length} empty rows, none of them seen`);
      kept.fit(); kept.map.renderSync(); const wide = kept.map.getSize()[0];
      to('both'); await wait(400);
      assert.ok(plan() === kept && !box3d.hidden && worked() === '2d', 'both again, in the storey');
      const half = kept.map.getSize()[0]; const ends = [kept.pixelOf([-2, 0])[0], kept.pixelOf([7, 0])[0]];
      assert.ok(half < wide && Math.min(...ends) >= 0 && Math.max(...ends) <= half, `both walls whole in ${half} px: ${ends.map(Math.round)}`);
      to('3d'); await wait(100);
      assert.ok(!plan() && !box3d.hidden && box2d.hidden && !off(), '3D alone');
      return `${Math.round(a.width)} + ${Math.round(b.width)} px`;
    } finally {
      await D.require('platform/storage/idb').deleteSetting('ui.model.split').catch(() => {});
      root.remove(); D.require('viz/model-draw').clearCache();
      if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {});
      history.replaceState(null, '', location.pathname + location.search);
    }
  }, 180000);

  test('3D: a model moved away, as to the origin, is seen where it now lies (G463)', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root);
    const { waitFor } = D.require('tests/pointer').hands(root, assert); const datasets = D.require('data/datasets'); const fixtures = D.require('tests/fixtures/ifc');
    let meta = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const text = fixtures.ifcText({ walls: 2 });
      /** The same house so many metres to the east (the file is in millimetres). */
      const moved = (m) => { const out = text.replace(/IFCLOCALPLACEMENT\(\$,#\d+\)/g, 'IFCLOCALPLACEMENT($,#900001)').replace(/ENDSEC;\s*END-ISO/, `#900001=IFCAXIS2PLACEMENT3D(#900002,$,$);\n#900002=IFCCARTESIANPOINT((${m * 1000}.,0.,0.));\nENDSEC;\nEND-ISO`); assert.ok(out !== text && out.includes('#900002='), 'moved'); return out; };
      meta = await D.require('io/import').run(new File([moved(400)], 'bort.ifc'), { format: 'model' }, null, 'Borthuset');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'the dataset');
      shell.store.set({ selectedId: meta.id }); shell.activate('rita');
      const drawn = () => { const el = /** @type {any} */ (root.querySelector('.dm-model-host:not(.dm-model-plan)')); return el && el.querySelector('dm-viewcube') && el._dmModel; };
      const hd = await waitFor(drawn, 60000, 'the 3D view'); assert.ok(hd.wholeSeen() && hd.boundsIfc().min[0] > 390, 'away: ' + hd.boundsIfc().min);
      const again = async (m) => {
        const was = drawn(); const ops = await datasets.ensureOpen(meta.id);
        await D.require('data/model').replaceOriginal({ engine: ops.engine, datasetId: meta.id }, new TextEncoder().encode(moved(m)), 'bort.ifc'); await datasets.save(meta.id);
        return waitFor(() => { const x = drawn(); return x && x !== was && x; }, 60000, 'drawn anew');
      };
      const home = await again(0); await waitFor(() => home.wholeSeen(), 5000, 'seen at the origin'); assert.ok(home.boundsIfc().max[0] < 50);
      // A little step leaves the camera where the person put it.
      home.adapter.zoomIn(); home.redraw(); const at = JSON.stringify(home.view().position.map((/** @type {number} */ v) => Math.round(v * 100))); const step = await again(1); await wait(200);
      assert.equal(JSON.stringify(step.view().position.map((/** @type {number} */ v) => Math.round(v * 100))), at, 'the camera kept');
      return 'ok';
    } finally {
      root.remove(); D.require('viz/model-draw').clearCache(); if (meta) await datasets.remove(meta.id).catch(() => {});
      history.replaceState(null, '', location.pathname + location.search);
    }
  }, 180000);

  test('model tabs: a tab pressed has the focus still when the tabs are drawn anew', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root);
    const { waitFor } = D.require('tests/pointer').hands(root, assert);
    let meta = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      meta = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Flikhuset');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'the dataset');
      shell.store.set({ selectedId: meta.id }); shell.activate('rita');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 60000, 'the 3D view');
      const t = D.require('ui/i18n').t;
      const tab = (key) => /** @type {any} */ (Array.from(root.querySelectorAll('[data-view-tabs] [role="tab"]')).find((x) => x.textContent.trim() === t(key)));
      for (const key of ['model.tab.2d', 'bearbeta.tab.model', 'model.tab.2d']) {
        // With its icon come, as when a person presses it.
        const old = await waitFor(() => { const x = tab(key); return x && x.querySelector('svg') && x; }, 5000, 'the tab');
        old.focus(); old.click();
        await waitFor(() => !old.isConnected && tab(key), 5000, 'the tabs drawn anew');
        const at = document.activeElement;
        assert.ok(at === tab(key) && at.getAttribute('aria-selected') === 'true', `the focus is on ${at && at.tagName} "${at && at !== document.body ? at.textContent.trim().slice(0, 40) : ''}"`);
        await wait(100); assert.ok(document.activeElement === tab(key), 'and stays there');
      }
      return 'ok';
    } finally {
      root.remove(); D.require('viz/model-draw').clearCache();
      if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {});
      history.replaceState(null, '', location.pathname + location.search);
    }
  }, 120000);
})();

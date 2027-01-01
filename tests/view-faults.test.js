// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the drawing view does while one draws, in the app itself: the plan and the 3D view stay where they are when lines come and go
 * around them (P-1156, P-1020), several rooms marked in 3D get the rooms' tools (P-1008), and a wall moved stands in its new place in
 * 3D before the preview (P-1021).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const until = async (fn, what, ms = 30000) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + what); await new Promise((r) => setTimeout(r, 30)); } };

  /** The app over the whole window with a model open in Bearbeta, 3D drawn, for `fn`; put away after. @param {string} text @param {(x: any) => Promise<any>} fn @param {number|null} [chosen] an element chosen from the start */
  async function inApp(text, fn, chosen = null) {
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; inset:0; z-index:9000; background:white;'; document.body.appendChild(root);
    const q = (sel) => /** @type {any} */ (root.querySelector(sel)); let meta = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      meta = await D.require('io/import').run(new File([text], 'vyn.ifc'), { format: 'model' }, null, 'Vyhuset');
      await until(() => shell.store.get().datasets.some((d) => d.id === meta.id), 'the model listed');
      shell.store.set(Object.assign({ selectedId: meta.id }, chosen ? { openElement: { datasetId: meta.id, id: chosen } } : {})); shell.activate('rita');
      const host = await until(() => { const el = q('.dm-model-host:not(.dm-model-plan)'); return el && el.querySelector('canvas.dm-model-canvas') && el._dmModel ? el : null; }, 'the model drawn', 60000);
      const plan = () => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey ? { el: m, view: m._dmStorey } : null; };
      return await fn({ q, root, shell, host, plan, view: () => host._dmModel,
        to: (id) => q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:' + id } })),
        storey: async (name) => { (await until(() => { const m = q('[data-model-tools-storey]'); return m && m.items().find((x) => x.id === name); }, 'the storey ' + name)).onSelect(); },
        use: async (group, name) => { (await until(() => { const m = q(`[data-model-tools-group="${group}"]`); return m && m.items().find((x) => x.id === name); }, name)).onSelect(); } });
    } finally {
      root.remove(); D.require('viz/model-draw').clearCache();
      if (meta) await D.require('data/datasets').remove(meta.id).catch(() => {});
    }
  }

  test('drawing view: the plan of an empty storey stays where it is when its first wall is drawn and when that is undone (P-1156)', async (assert) => {
    // The storey with its grid alone: the cube to place the file by is taken out of it.
    const text = D.require('tests/fixtures/drawing-house').ifcText({ gridAt: -47 }).replace(/(,\(#\d+),#\d+(\),#\d+\);\s*ENDSEC;\s*END-ISO)/, '$1$2');
    await inApp(text, async ({ q, plan, storey, to, use }) => {
      to('2d'); await until(plan, 'a plan'); await storey('Havsnivå');
      const on = await until(() => { const p = plan(); return p && p.view.name === 'Havsnivå' ? p : null; }, 'the empty storey');
      const line = () => q('[data-model-plan-empty]'); await until(() => line() && !line().hidden, 'the line that says it is empty');
      const spot = () => { on.view.map.updateSize(); on.view.map.renderSync(); const p = on.view.pixelOf([3, 2]); const r = on.el.getBoundingClientRect(); return [r.left + p[0], r.top + p[1]]; };
      const seen = []; const rowsOf = () => Array.from(q('[data-model-pane]').children).concat(Array.from(q('[data-model-plan]').children)).filter((x) => x.offsetHeight).map((x) => `${x.className.split(' ').pop()} ${x.offsetHeight}`).join(', ');
      const told = (what) => { const look = on.view.map.getView(); seen.push(`${what}: window ${innerWidth}x${innerHeight}, plan ${on.el.offsetWidth}x${on.el.offsetHeight}, map ${on.view.map.getSize()}, middle ${look.getCenter()}, resolution ${look.getResolution()}, rows ${rowsOf()}`); };
      // Where the plan stood the moment each row of the tool came, and where it stands once they have: a row moves nothing in between.
      const moments = /** @type {number[][]} */ ([]); const rows = new MutationObserver((list) => { if (list.every((x) => on.el.contains(x.target))) return; told('a row'); moments.push(spot()); }); rows.observe(q('[data-model-pane]'), { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
      await use('build', 'wall'); await until(() => on.view.tool(), 'Vägg on the plan'); await new Promise((r) => setTimeout(r, 400)); rows.disconnect(); told('before');
      const first = spot(); const last = moments[moments.length - 1] || first; assert.ok(Math.hypot(last[0] - first[0], last[1] - first[1]) < 1, `the tool's last row: ${last} became ${first} || ${seen.join(' || ')}`); told('first'); const still = (what) => { told(what); const now = spot(); assert.ok(plan().view === on.view && Math.hypot(now[0] - first[0], now[1] - first[1]) < 1, `${what}: ${first} became ${now} || ${seen.join(' || ')}`); };
      for (const p of [[0, 0], [4, 0]]) { const px = on.view.pixelOf(p); on.view.tool().click(px[0], px[1], {}); }
      await until(() => line().hidden, 'the line gone with the wall'); still('the wall drawn');
      q('[data-model-tools-undo]').click();
      await until(() => !line().hidden, 'the line back'); still('undone'); await new Promise((r) => setTimeout(r, 500)); still('later');
      return seen.join(' || ');
    });
  }, 120000);

  for (const way of ['the tool told', 'pressed at once', 'pressed calmly']) test(`drawing view: the first wall of an empty storey as a person sees it, ${way}: the plan painted stays, and the wall ends where it was pressed`, async (assert) => {
    const text = D.require('tests/fixtures/drawing-house').ifcText({ gridAt: -47 }).replace(/(,\(#\d+),#\d+(\),#\d+\);\s*ENDSEC;\s*END-ISO)/, '$1$2');
    return inApp(text, async ({ q, plan, storey, to, use }) => {
      to('2d'); await until(plan, 'a plan'); await storey('Havsnivå');
      const on = await until(() => { const p = plan(); return p && p.view.name === 'Havsnivå' ? p : null; }, 'the empty storey');
      const line = () => q('[data-model-plan-empty]'); await until(() => line() && !line().hidden, 'the line that says it is empty');
      const pause = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)); const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))); await pause(300);
      // Where a point is in the picture painted last: nothing is drawn or told of a size here.
      const map = on.view.map; const at = (/** @type {number[]} */ p) => { const px = map.getPixelFromCoordinate(p); const r = on.el.getBoundingClientRect(); return px ? [r.left + px[0], r.top + px[1]] : [NaN, NaN]; };
      const t0 = performance.now(); const seen = []; let last = ''; let going = true; const near = (/** @type {number} */ v) => Math.round(v * 10) / 10;
      const rows = () => Array.from(q('[data-model-pane]').children).concat(Array.from(q('[data-model-plan]').children)).filter((/** @type {any} */ x) => x.offsetHeight).map((/** @type {any} */ x) => `${x.className.split(' ').filter((/** @type {string} */ c) => c !== 'dm-row-wrap').pop()} ${x.offsetHeight}`).join(', ');
      const look = () => { if (!going) return; const now = `${at([3, 2]).map(near)} in ${on.el.offsetWidth}x${on.el.offsetHeight} (${rows()})`; if (now !== last) { last = now; seen.push(`${Math.round(performance.now() - t0)} ms ${now}`); } requestAnimationFrame(() => setTimeout(look, 0)); }; look();
      const mark = (/** @type {string} */ what) => { seen.push(`${Math.round(performance.now() - t0)} ms [${what}]`); };
      const press = async (/** @type {number[]} */ p) => { const o = { bubbles: true, cancelable: true, composed: true, view: window, clientX: p[0], clientY: p[1], pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0 }; const vp = map.getViewport();
        vp.dispatchEvent(new PointerEvent('pointermove', Object.assign({}, o, { button: -1 }))); await pause(20); vp.dispatchEvent(new PointerEvent('pointerdown', Object.assign({ buttons: 1 }, o))); await pause(20); document.dispatchEvent(new PointerEvent('pointerup', o)); vp.dispatchEvent(new PointerEvent('pointerup', o)); };
      try {
        mark(`window ${innerWidth}x${innerHeight}, a metre is ${near(1 / map.getView().getResolution())} px`); await use('build', 'wall'); await until(() => on.view.tool(), 'Vägg on the plan'); mark('the tool in hand');
        if (way === 'pressed calmly') await pause(800); await frames();
        const first = at([3, 2]); const aims = [[2, 3], [4, 6]].map(at); mark('before the first press');
        if (way === 'the tool told') for (const a of aims) { const r = on.el.getBoundingClientRect(); on.view.tool().click(a[0] - r.left, a[1] - r.top, {}); }
        else { await press(aims[0]); mark('pressed once'); await pause(way === 'pressed calmly' ? 800 : 320); mark(`the second point now at ${at([4, 6]).map(near)}, pressed at ${aims[1].map(near)}`); await press(aims[1]); }
        mark('pressed twice'); await until(() => line().hidden, 'the line gone with the wall'); mark('the line gone'); await frames(); const soon = at([3, 2]); await pause(700); await frames(); const then = at([3, 2]);
        const wall = map.getAllLayers().flatMap((/** @type {any} */ l) => { const src = l.getSource && l.getSource(); return src && src.getFeatures ? src.getFeatures() : []; }).find((/** @type {any} */ f) => f.get('dmDraft') === 'wall'); const box = wall ? wall.getGeometry().getExtent().map((/** @type {number} */ v) => Math.round(v * 1000) / 1000) : []; mark(`the wall ${box}, from 2, 3 to 4, 6`);
        const off = (/** @type {number[]} */ p) => Math.hypot(p[0] - first[0], p[1] - first[1]); const told = ` || ${seen.join(' || ')}`;
        assert.ok(off(soon) < 1 && off(then) < 1, `the picture: ${first.map(near)} became ${soon.map(near)} and ${then.map(near)}` + told);
        assert.ok(box.length === 4 && Math.abs((box[0] + box[2]) / 2 - 3) < 0.12 && Math.abs((box[1] + box[3]) / 2 - 4.5) < 0.12 && Math.abs(box[3] - box[1] - 3.11) < 0.2, 'the wall where it was pressed' + told);
        return seen.join(' || ');
      } finally { going = false; }
    });
  }, 120000);

  test('drawing view: the 3D view keeps its height and the model its place when a tool starts, says an error and ends (P-1020)', async (assert) => {
    await inApp(D.require('tests/house-fixture').house({}).text, async ({ q, host, view, use }) => {
      const canvas = host.querySelector('canvas.dm-model-canvas');
      const now = () => { const r = canvas.getBoundingClientRect(); return [r.top, r.height, ...view().screenOf([8, 5, 2.8])].map((v) => Math.round(v * 10) / 10); };
      // Narrow, the tool's own options stand in a dock, which lies over the view's foot under the line (P-1237).
      const line = () => q('[data-model-tools-prompt]'); await until(() => q('[data-model-tools-group="modify"]'), 'Ändra'); await new Promise((r) => setTimeout(r, 400)); const first = now();
      await use('modify', 'delete'); await until(() => !line().hidden && line().textContent, 'the line');
      await new Promise((r) => setTimeout(r, 200));
      assert.deepEqual(now(), first, 'a tool started');
      const dock = q('[data-model-tools-dock]'); if (innerWidth < 1100) assert.ok(!dock.hidden && dock.offsetHeight > 20 && line().firstElementChild.getBoundingClientRect().bottom <= dock.getBoundingClientRect().top + 1, 'the line stands on the fields');
      const text = line().firstElementChild.getBoundingClientRect(); const c = canvas.getBoundingClientRect();
      assert.ok(text.height > 10 && text.bottom <= c.bottom + 2 && text.top < c.bottom, `the line lies over the view's foot: ${text.top}–${text.bottom}, the view to ${c.bottom}`);
      assert.ok(parseFloat(line().parentElement.style.getPropertyValue('--dm-hint-over')) > 10, 'and what stands there rises above it');
      view().tool().key({ key: 'Escape', preventDefault() {} }); await until(() => line().hidden, 'the line gone'); await new Promise((r) => setTimeout(r, 200));
      assert.deepEqual(now(), first, 'and ended');
      return 'ok';
    });
  }, 120000);

  test('drawing view: a wall of the file moved in 3D stands in its new place at once, and back when that is undone (P-1021)', async (assert) => {
    const { text, ids } = D.require('tests/house-fixture').house({}); const wall = ids['Vagg O1'];
    await inApp(text, async ({ q, view }) => {
      (await until(() => q('[data-model-own-tool="move"]'), 'the wall\'s own tools')).click();
      const tool = await until(() => view().tool(), 'Flytta'); const at = () => view().boundsIfc([wall]).min[0]; const first = at();
      for (const p of [[9, 7, 0], [11, 7, 0]]) { const px = view().screenOf(p); tool.click(px[0], px[1], { altKey: true }); }
      await until(() => at() > first + 1, 'the wall two metres out'); assert.ok(Math.abs(at() - first - 2) < 0.3, `from ${first} to ${at()}`);
      q('[data-model-tools-undo]').click(); await until(() => Math.abs(at() - first) < 1e-3, 'the wall back');
      return 'ok';
    }, wall);
  }, 120000);

  test('drawing view: several rooms marked in 3D get the rooms\' own tools before any plan is read (P-1008)', async (assert) => {
    const { text, ids } = D.require('tests/house-fixture').house({});
    await inApp(text, async ({ q, root }) => {
      const own = () => Array.from(root.querySelectorAll('[data-model-tools-own] [data-model-own-tool]')).map((b) => b.getAttribute('data-model-own-tool'));
      await until(() => root.querySelector('[data-model-tools-group="build"]'), 'the tools');
      // One room chosen, then Välj lika: all four, marked in 3D.
      const alike = await until(() => { const m = q('[data-model-similar]'); return m && m.items && (typeof m.items === 'function' ? m.items() : m.items).find((x) => x && x.id === 'class'); }, 'Välj lika for the room');
      alike.onSelect();
      await until(() => own().includes('batch') && own().includes('covering'), 'the rooms\' tools');
      assert.deepEqual(own(), ['covering', 'refit', 'move', 'copy', 'batch', 'delete']);
      return 'ok';
    }, ids['Hall 1']);
  }, 120000);
})();

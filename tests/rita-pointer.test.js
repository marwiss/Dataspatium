// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What is done with windows in Rita, with the pointer and a finger and to the saved file (?python=1): several removed at once with their holes (P-1856), rows of
 * them in plan and in 3D (P-2060), a copy round a curved wall, a round hole and a demolition in plan (P-2562). Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  test('Rita: a door and a window pressed in plan, the second with Ctrl and just as a row under the plan has made it lower, are both marked, and Delete asks of both holes', async (assert) => {
    await D.ensure(['ai', 'kontrollera', 'draw', 'bearbeta', 'model-new']); const datasets = D.require('data/datasets'); let id = null;
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    const { q, waitFor, press } = D.require('tests/pointer').hands(root, assert);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); id = (await D.require('io/import').run(D.require('tests/fixtures/drawing-house').ifcFile(), { format: 'model' }, null, 'Två hål')).id;
      await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'the model in the store'); shell.store.set({ selectedId: id }); shell.activate('rita');
      await waitFor(() => q('[data-model-tools-group="build"]'), 60000, 'Bygg'); q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
      const planOf = () => waitFor(() => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey; }, 30000, 'the plan');
      /** Pressed where it is seen; the plan is made lower in the same moment, before the browser has drawn it so. */
      const at = async (/** @type {number[]} */ p, /** @type {number} */ less, /** @type {any} */ more = {}) => {
        const plan = await planOf(); plan.map.renderSync(); const el = plan.map.getViewport(); const px = plan.pixelOf(p); const b = el.getBoundingClientRect(); const on = el.querySelector('canvas') || el; for (const x of [el, on]) { x.setPointerCapture = () => {}; x.releasePointerCapture = () => {}; }
        const was = el.style.height; if (less) { el.style.height = (b.height - less) + 'px'; assert.ok(Math.abs(el.getBoundingClientRect().height - b.height + less) < 1 && Math.abs(plan.map.getSize()[1] - b.height) < 2, 'lower, and the map has not heard of it'); }
        for (const type of ['pointermove', 'pointerdown', 'pointerup']) on.dispatchEvent(new PointerEvent(type, Object.assign({ bubbles: true, cancelable: true, composed: true, view: window, isPrimary: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'pointerdown' ? 1 : 0, clientX: b.left + px[0], clientY: b.top + px[1] }, more)));
        el.style.height = was; return plan.marked().length;
      };
      await planOf(); await new Promise((r) => setTimeout(r, 600));
      assert.equal(await at([1.45, 0.1], 0), 1, 'the door'); assert.equal(await at([7.6, 0.1], 35, { ctrlKey: true }), 2, 'the window too');
      (q('[data-model-plan] .dm-model-plan-map canvas')).dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true, composed: true }));
      const holes = await waitFor(() => document.querySelector('[data-delete-holes]'), 20000, 'the question of the holes'); assert.equal(holes.getAttribute('data-delete-holes'), '2', 'both holes'); press(holes.closest('dialog').querySelector('.dm-dialog-actions dm-button'));
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); if (id) await datasets.remove(id).catch(() => {}); }
  }, 120000);
  test('Rita with the pointer and Python: windows removed together, repeated in plan and with a finger in 3D, copied round a curved wall, a round hole and a window demolished in plan (P-1856, P-2060, P-2562)', async (assert) => {
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['ai', 'kontrollera', 'draw', 'bearbeta', 'model-new']);
    const datasets = D.require('data/datasets'); const model = D.require('data/model'); const wt = D.require('ai/write-tools'); const fillsOf = D.require('data/opening-fills'); const step = D.require('data/ifc-step'); const { t } = D.require('ui/i18n'); const arcs = D.require('data/arc-slide');
    const made = []; let snapped = false; const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    const { q, waitFor, press, view, steps, approve } = D.require('tests/pointer').hands(root, assert); const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const id = (await D.require('data/ifc-new').create({ name: 'Fönsterraden', schema: 'IFC4', project: 'Fönsterraden', site: 'Tomten', building: 'Huset', storey: 'Plan 1' })).dataset.id; made.push(id);
      const cs = wt.create(id); const refs = /** @type {any} */ ({}); const make = (/** @type {string} */ name, /** @type {any} */ args) => { const r = wt.call(cs, name, args); assert.ok(r.ok, name + ': ' + JSON.stringify(r).slice(0, 300)); return r.ref; };
      const walls = { Rad: { start: [0, 0], end: [14, 0] }, Krok: { start: [18, 0], through: [22, 1.5], end: [26, 0] }, Rund: { start: [0, 5], end: [6, 5] }, Riv: { start: [0, 10], end: [6, 10], status: 'EXISTING' } };
      for (const [name, w] of Object.entries(walls)) refs[name] = make('create_wall', Object.assign({ storey: 'Plan 1', name, height: 3, thickness: 0.3 }, w));
      for (const [name, wall, offset] of /** @type {Array<[string, string, number]>} */ ([['A', 'Rad', 1], ['B', 'Rad', 3], ['C', 'Rad', 6], ['K', 'Krok', 1], ['R', 'Riv', 2]])) make('create_opening', { wall_id: refs[wall], offset, width: 0.8, height: 1, sill: 1, fill: 'window', name: 'F ' + name });
      await D.require('data/recipes').apply(id, 'ifc_changeset', { changes: JSON.stringify(wt.toWheel(cs)), changeset_id: cs.id });
      const idOf = async (/** @type {string} */ name) => Number((await model.rowsOf(id, `select id from data where namn = '${name}'`))[0].id);
      await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'the model in the store'); shell.store.set({ selectedId: id }); shell.activate('rita');
      await waitFor(view, 60000, 'the 3D view'); await waitFor(() => q('[data-model-tools-group="build"]'), 20000, 'Bygg');
      const snap = q('[data-model-tools-snapping]'); if (snap.getAttribute('data-model-tools-snapping') === 'on') { snapped = true; snap.items()[0].onSelect(); }
      const idle = () => { const x = q('[data-model-tools-hint]'); return !x || x.textContent.startsWith(t('model.edit.none').slice(0, 30)); };
      const pick = (/** @type {string} */ tool) => { for (const b of root.querySelectorAll('[data-model-tools-group]')) { const all = /** @type {any} */ (b).items().flatMap((/** @type {any} */ x) => [x].concat(x.items || [])); const x = all.find((/** @type {any} */ y) => y.id === tool); if (x) { x.onSelect(); return; } } throw new Error('no tool ' + tool); };
      /** Chooses a tool; one still in hand is put down by the first press. */
      const choose = async (/** @type {string} */ tool) => { pick(tool); await wait(200); if (idle()) { pick(tool); await wait(200); } };
      const field = async (/** @type {string} */ sel, /** @type {any} */ v) => { const el = await waitFor(() => q(sel), 10000, sel); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); await wait(100); };
      const said = () => String((q('[data-model-tools-error]') || {}).textContent || '');
      const shows = (/** @type {string} */ kind) => q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:' + kind } }));
      const point = async (/** @type {any} */ canvas, /** @type {number[]} */ px, /** @type {any} */ target = canvas, /** @type {any} */ more = {}) => {
        const b = canvas.getBoundingClientRect(); assert.ok(px[0] > 2 && px[1] > 2 && px[0] < b.width - 2 && px[1] < b.height - 2, 'in the view: ' + px); for (const x of [canvas, target]) { x.setPointerCapture = () => {}; x.releasePointerCapture = () => {}; }
        for (const type of ['pointermove', 'pointerdown', 'pointerup']) if (type !== 'pointermove' || more.pointerType !== 'touch') target.dispatchEvent(new PointerEvent(type, Object.assign({ bubbles: true, cancelable: true, composed: true, view: window, isPrimary: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'pointerdown' ? 1 : 0, clientX: b.left + px[0], clientY: b.top + px[1] }, more)));
        await wait(350);
      };
      const inPlan = async (/** @type {number[]} */ p, /** @type {any} */ more = {}) => { const now = await waitFor(() => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey; }, 30000, 'the plan'); now.map.renderSync(); const el = now.map.getViewport(); const px = now.pixelOf(p); const b = el.getBoundingClientRect(); if (now.fit && !(px[0] > 2 && px[1] > 2 && px[0] < b.width - 2 && px[1] < b.height - 2)) { now.map.updateSize(); now.fit(); await wait(500); now.map.renderSync(); } await point(el, now.pixelOf(p), el.querySelector('canvas') || el, more); };
      const more = async (/** @type {number} */ n, /** @type {string} */ what) => { await waitFor(() => steps() > n, 20000, what); return steps(); };
      const yes = (/** @type {any} */ body) => { const at = body.closest('dialog').querySelector('.dm-dialog-actions'); press(at.querySelector('dm-button[variant="primary"]') || at.querySelector('dm-button[variant="danger"]')); };

      // Two windows marked, the second with Ctrl, and Delete: their holes go along, asked about once.
      shows('2d'); const plan = await waitFor(() => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey; }, 30000, 'the plan'); if (plan.fit) plan.fit(); await wait(1000);
      await inPlan([1.4, 0]); await inPlan([3.4, 0], { ctrlKey: true }); const on = await waitFor(() => q('[data-model-plan] .dm-model-plan-map'), 30000, 'the plan, drawn anew after the press'); (on.querySelector('canvas') || on).dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true, composed: true }));
      const holes = await waitFor(() => document.querySelector('[data-delete-holes]'), 20000, 'the question of the holes'); assert.equal(holes.getAttribute('data-delete-holes'), '2', 'both holes at once'); yes(holes); let n = await more(0, 'the windows removed'); assert.equal(n, 1, 'one step for both');

      // A row of three in plan, 1.5 m apart, the pointer beside the wall; the second point says the step.
      await choose('array'); await field('[data-model-tools-array-count]', '3'); for (const p of [[6.4, 0], [6.4, 0.05], [7.9, 0.4]]) await inPlan(p); assert.equal(said(), ''); n = await more(n, 'the row in plan');

      // Round the curved wall one is copied; a row there is refused in words, with nothing made.
      const r = (16 + 2.25) / 3; const bow = { center: [22, 1.5 - r], radius: r, from: Math.atan2(r - 1.5, -4), turn: -2 * Math.atan2(4, r - 1.5) }; const [a, b] = [arcs.middleAt(bow, 1, 0.8), arcs.middleAt(bow, 5, 0.8)]; const by = (/** @type {number[]} */ p) => p.map((v) => v + 0.05);
      await choose('copy'); for (const p of [a, by(a), by(b)]) await inPlan(p); assert.equal(said(), ''); n = await more(n, 'the copy round the curved wall');
      await choose('array'); for (const p of [a, by(a), by(b)]) await inPlan(p); await waitFor(() => said() === t('model.edit.arc.array'), 10000, 'why a row is refused in a curved wall: ' + said()); assert.equal(steps(), n, 'and nothing is made');

      // A round hole through a wall.
      await choose('recess'); await field('[data-model-tools-recess-shape]', 'round'); await field('[data-model-tools-recess-diameter]', '0,6'); await field('[data-model-tools-recess-depth]', '0'); await inPlan([3, 5]); assert.equal(said(), ''); n = await more(n, 'the round hole');

      // A window that stands, demolished in plan.
      (await waitFor(() => { const x = q('[data-model-tools-drawstatus]'); return x && x.items ? x : null; }, 20000, 'Status')).items().find((/** @type {any} */ x) => x.id === 'NEW').onSelect(); await wait(300);
      await choose('delete'); await inPlan([2.4, 10]); const asked = await waitFor(() => document.querySelector('[data-rebuild-demolish]'), 20000, 'whether it is to be demolished'); yes(asked); n = await more(n, 'demolished in plan');
      { const status = q('[data-model-tools-drawstatus]'); status.items()[0].onSelect(); await wait(300); }

      // With a finger in 3D: the last of the row's own window repeated once more, the other way.
      shows('3d'); await waitFor(view, 30000, 'the 3D view again'); view().setProjection('orthographic'); view().standardView('iso'); await wait(1000); const FINGER = { pointerType: 'touch', pointerId: 5 };
      const touch = async (/** @type {number[]} */ p) => { const v = await waitFor(view, 60000, 'the 3D view'); await point(v.renderer.domElement, v.screenOf(p), undefined, FINGER); };
      const box = view().boundsIfc([await idOf('F C')]); const middle = [0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2);
      await choose('array'); await field('[data-model-tools-array-count]', '2'); await touch(middle); await touch([6.4, -2, 0]); await touch([11.4, -2, 0]); assert.equal(said(), ''); n = await more(n, 'the row with a finger in 3D');
      // What is taken away is asked about at the approval.
      const done = approve(); const ask = await Promise.race([done, waitFor(() => Array.from(document.querySelectorAll('dialog[open]')).find((d) => d.querySelector('dm-button[variant="danger"]')), 300000, 'the question of what is removed')]); assert.ok(ask, 'the approval asks first'); yes(/** @type {any} */ (ask).querySelector('.dm-dialog-body')); await done;

      const st = (await step.plan((await model.original(id)).bytes)).storeys[0]; const windows = st.fills.filter((/** @type {any} */ f) => /^F /.test(f.name)); const at = (/** @type {any} */ f) => [f.origin[0] + Math.cos(f.angle) * f.width / 2, f.origin[1] + Math.sin(f.angle) * f.width / 2];
      const along = windows.filter((/** @type {any} */ f) => Math.abs(at(f)[1]) < 0.3 && at(f)[0] < 15).map((/** @type {any} */ f) => Math.round(at(f)[0] * 10) / 10).sort((/** @type {number} */ x, /** @type {number} */ y) => x - y);
      assert.ok(along.length === 4 && [6.4, 7.9, 9.4, 11.4].every((x, i) => Math.abs(along[i] - x) < 0.25), 'the removed gone, the rows along the wall: ' + along); assert.equal(st.voids.filter((/** @type {any} */ v) => !v.round).length, windows.length, 'no hole is left behind, and none lacks its window: ' + JSON.stringify(st.voids.map((/** @type {any} */ v) => v.id)));
      const round = windows.filter((/** @type {any} */ f) => at(f)[0] > 15); assert.ok(round.length === 2 && [a, b].every((p) => round.some((/** @type {any} */ f) => Math.hypot(at(f)[0] - p[0], at(f)[1] - p[1]) < 0.25)), 'round the curved wall: ' + JSON.stringify(round.map(at)) + ' for ' + JSON.stringify([a, b]));
      assert.equal(st.voids.filter((/** @type {any} */ v) => v.round).length, 1, 'one round hole'); const facts = await fillsOf.read(id); assert.equal(facts.words.get(await idOf('F R')), 'DEMOLISH', 'the window that stood');
    } finally {
      const off = q('[data-model-tools-snapping="off"]'); if (off && snapped) off.items()[0].onSelect(); const status = q('[data-model-tools-drawstatus]'); if (status && status.items) { const none = status.items()[0]; if (none && none.onSelect) none.onSelect(); }
      root.remove(); D.require('viz/model-draw').clearCache(); for (const x of made) await datasets.remove(x).catch(() => {});
    }
    return 'ok';
  }, 900000);
})();

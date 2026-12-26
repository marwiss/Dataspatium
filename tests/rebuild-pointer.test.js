// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Windows moved and demolished with the pointer in a house that stands (P-2562), in Rita's plan and in its 3D view and with the real core (?python=1):
 * in a straight wall, one that leans and a curved one. The file is read afterwards: what stood is to be demolished with its hole closed, and the new
 * window stands in its wall with the piece that was cut out for it. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  test('Rebuilding with Python: windows moved and demolished with the pointer in plan and in 3D, in a straight, a leaning and a curved wall, and a round hole (P-2562)', async (assert) => {
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['ai', 'kontrollera', 'draw', 'bearbeta', 'model-new']);
    const datasets = D.require('data/datasets'); const model = D.require('data/model'); const wt = D.require('ai/write-tools'); const fillsOf = D.require('data/opening-fills'); const step = D.require('data/ifc-step');
    const made = []; let snapped = false; const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    const { q, waitFor, press, view, steps, approve } = D.require('tests/pointer').hands(root, assert); const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const id = (await D.require('data/ifc-new').create({ name: 'Ombyggnaden', schema: 'IFC4', project: 'Ombyggnaden', site: 'Tomten', building: 'Huset', storey: 'Plan 1' })).dataset.id; made.push(id);
      const apply = async (/** @type {Array<[string, any]>} */ list) => { const cs = wt.create(id); const refs = []; for (const [name, args] of list) { const r = wt.call(cs, name, typeof args === 'function' ? args(refs) : args); assert.ok(r.ok, name + ': ' + JSON.stringify(r).slice(0, 300)); refs.push(r.ref); } await D.require('data/recipes').apply(id, 'ifc_changeset', { changes: JSON.stringify(wt.toWheel(cs)), changeset_id: cs.id }); };
      const walls = { Rak: { start: [0, 0], end: [6, 0] }, Lutar: { start: [0, 4], end: [6, 4], slant: 8 }, Krok: { start: [10, 0], through: [14, 1.5], end: [18, 0] }, Riv: { start: [0, 8], end: [6, 8] } };
      const list = /** @type {Array<[string, any]>} */ ([]); Object.entries(walls).forEach(([name, w], i) => list.push(['create_wall', Object.assign({ storey: 'Plan 1', name, height: 3, thickness: 0.3, status: 'EXISTING' }, w)], ['create_opening', (/** @type {any[]} */ refs) => ({ wall_id: refs[2 * i], offset: 1, width: 1, height: 1, sill: 1, fill: 'window', name: 'F ' + name })]));
      await apply(list); const idOf = async (/** @type {string} */ name) => Number((await model.rowsOf(id, `select id from data where namn = '${name}'`))[0].id);
      // The hole of the first one says itself that it stands, as programs write it (P-2563).
      const before = await fillsOf.read(id); const hole = before.fills.get(await idOf('F Rak')).opening; await apply([['set_status', { ids: [hole], status: 'EXISTING' }]]);
      await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'the model in the store'); shell.store.set({ selectedId: id }); shell.activate('rita');
      await waitFor(view, 60000, 'the 3D view'); await waitFor(() => q('[data-model-tools-group="build"]'), 20000, 'Bygg');
      const snap = q('[data-model-tools-snapping]'); if (snap.getAttribute('data-model-tools-snapping') === 'on') { snapped = true; snap.items()[0].onSelect(); }
      (await waitFor(() => { const b = q('[data-model-tools-drawstatus]'); return b && b.items ? b : null; }, 20000, 'Status')).items().find((/** @type {any} */ x) => x.id === 'NEW').onSelect();
      /** Chooses a tool; one still in hand is put down by the first press. */
      const idle = () => { const x = q('[data-model-tools-hint]'); return !x || x.textContent.startsWith(D.require('ui/i18n').t('model.edit.none').slice(0, 30)); };
      const choose = async (/** @type {string} */ tool) => { pick(tool); await wait(200); if (idle()) { pick(tool); await wait(200); } };
      const pick = (/** @type {string} */ tool) => { for (const b of root.querySelectorAll('[data-model-tools-group]')) { const all = /** @type {any} */ (b).items().flatMap((/** @type {any} */ x) => [x].concat(x.items || [])); const x = all.find((/** @type {any} */ y) => y.id === tool); if (x) { x.onSelect(); return; } } throw new Error('no tool ' + tool); };
      const shows = (/** @type {string} */ kind) => q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:' + kind } }));
      const point = async (/** @type {any} */ canvas, /** @type {number[]} */ px, /** @type {any} */ target = canvas) => {
        const b = canvas.getBoundingClientRect(); assert.ok(px[0] > 2 && px[1] > 2 && px[0] < b.width - 2 && px[1] < b.height - 2, 'in the view: ' + px); canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {}; target.setPointerCapture = () => {}; target.releasePointerCapture = () => {};
        for (const type of ['pointermove', 'pointerdown', 'pointerup']) target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, view: window, isPrimary: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'pointerdown' ? 1 : 0, clientX: b.left + px[0], clientY: b.top + px[1] }));
        await wait(350);
      };
      const facts = async () => { const f = await waitFor(async () => { const x = await fillsOf.read(id); return x.words.get(hole) === 'EXISTING' ? x : null; }, 10000, 'the status of the hole'); return f; }; await facts(); await wait(1000);

      // In plan: the window in the straight wall goes three metres along it, the one in the curved wall a third of the way round.
      shows('2d'); const plan = await waitFor(() => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey; }, 30000, 'the plan'); const map = plan.map.getViewport(); if (plan.fit) plan.fit(); await wait(500);
      const inPlan = async (/** @type {number[]} */ p) => { const now = await waitFor(() => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey; }, 20000, 'the plan drawn anew'); now.map.renderSync(); const el = now.map.getViewport(); const px = now.pixelOf(p); const b = el.getBoundingClientRect(); if (now.fit && !(px[0] > 2 && px[1] > 2 && px[0] < b.width - 2 && px[1] < b.height - 2)) { now.map.updateSize(); now.fit(); await wait(500); now.map.renderSync(); } await point(el, now.pixelOf(p), el.querySelector('canvas') || el); };
      // The first move is made before the app has read what stands in the openings, as on a slow computer: it waits for that and is a rebuilding all the same (P-2943).
      const reads = fillsOf.read; fillsOf.read = async (/** @type {string} */ x) => { await wait(6000); return reads(x); };
      assert.ok(map); try { await choose('move'); for (const p of [[1.5, 0], [1.5, 0.05], [4.5, 0.05]]) await inPlan(p); assert.ok(!steps(), 'the move waits for the reading'); } finally { fillsOf.read = reads; }
      const first = await waitFor(() => steps(), 20000, 'the window moved in plan'); const r = (16 + 2.25) / 3; const bow = { center: [14, 1.5 - r], radius: r, from: Math.atan2(r - 1.5, -4), turn: -2 * Math.atan2(4, r - 1.5) }; const arcs = D.require('data/arc-slide'); const [a, b] = [arcs.middleAt(bow, 1, 1), arcs.middleAt(bow, 5, 1)];
      await choose('move'); for (const p of [a, a.map((/** @type {number} */ v) => v + 0.05), b.map((/** @type {number} */ v) => v + 0.05)]) await inPlan(p);
      const second = await waitFor(() => (steps() > first ? steps() : 0), 20000, 'the window in the curved wall moved');

      // In 3D: the one in the leaning wall is moved, the last one demolished.
      shows('3d'); await waitFor(view, 30000, 'the 3D view again'); view().setProjection('orthographic'); view().standardView('iso'); await wait(800);
      const in3d = async (/** @type {number[]} */ p) => { const v = view(); await point(v.renderer.domElement, v.screenOf(p)); };
      const sight = async (/** @type {string} */ name) => { const box = view().boundsIfc([await idOf(name)]); return [0, 1, 2].map((k) => (box.min[k] + box.max[k]) / 2); };
      await choose('move'); await in3d(await sight('F Lutar')); await in3d([1.5, 2, 0]); await in3d([4.5, 2, 0]); const third = await waitFor(() => (steps() > second ? steps() : 0), 20000, 'the window in the leaning wall moved in 3D');
      await choose('delete'); await in3d(await sight('F Riv')); const asked = await waitFor(() => document.querySelector('[data-rebuild-demolish]'), 20000, 'whether it is to be demolished'); press(asked.closest('dialog').querySelector('.dm-dialog-actions dm-button[variant="primary"]')); await waitFor(() => steps() > third, 20000, 'demolished');
      await approve();

      const now = await fillsOf.read(id); const st = (await step.plan((await model.original(id)).bytes)).storeys[0]; const said = st.fills.map((/** @type {any} */ f) => [f.name, now.words.get(f.id), now.words.get(f.void), (now.pieces.get(f.void) || []).map((/** @type {any} */ x) => x.status).join()].join(' ')).sort();
      assert.deepEqual(said, ['F Krok DEMOLISH DEMOLISH NEW', 'F Krok NEW NEW DEMOLISH', 'F Lutar DEMOLISH DEMOLISH NEW', 'F Lutar NEW NEW DEMOLISH', 'F Rak DEMOLISH DEMOLISH NEW', 'F Rak NEW NEW DEMOLISH', 'F Riv DEMOLISH DEMOLISH NEW'], 'every window, its hole and the piece in it');
      const middleOf = (/** @type {string} */ name) => { const f = st.fills.find((/** @type {any} */ x) => x.name === name && now.words.get(x.id) === 'NEW'); return [f.origin[0] + Math.cos(f.angle) * f.width / 2, f.origin[1] + Math.sin(f.angle) * f.width / 2]; }; const near = (/** @type {number[]} */ p, /** @type {number[]} */ want, /** @type {string} */ what) => assert.ok(Math.hypot(p[0] - want[0], p[1] - want[1]) < 0.2, what + ': ' + p.map((v) => v.toFixed(3)) + ' for ' + want);
      near(middleOf('F Rak'), [4.5, 0], 'three metres along the straight wall'); near(middleOf('F Krok'), b, 'round the curved wall'); assert.ok(Math.abs(middleOf('F Lutar')[0] - 4.5) < 0.2, 'three metres along the leaning wall: ' + middleOf('F Lutar'));

      // A round hole cut in a wall that stands, in the curved one too, with its piece.
      const cs = wt.create(id); const host = { rak: await idOf('Riv'), krok: await idOf('Krok') }; const refs = /** @type {string[]} */ ([]); const holes = D.require('ui/bearbeta/rebuild-holes').create({ facts: () => now, ops: () => cs.ops, status: () => 'NEW', schema: () => 'IFC4', has: wt.has, typeOf: () => 'IfcWall' });
      for (const [wall, offset] of [[host.rak, 4], [host.krok, 3]]) for (const x of holes.stepsFor('create_opening', { wall_id: wall, offset, sill: 1, diameter: 0.6, name: 'Rund' }).steps) { const got = wt.call(cs, x.tool, typeof x.args === 'function' ? x.args(refs.slice(-1)) : x.args, { by: 'hand' }); assert.ok(got.ok, JSON.stringify(got).slice(0, 300)); refs.push(got.ref); }
      const out = await D.require('data/ifc-ops').previewChangeset(id, wt.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings));
      const round = (await step.plan(out.bytes)).storeys[0]; const mine = round.voids.filter((/** @type {any} */ v) => v.round); assert.deepEqual(mine.map((/** @type {any} */ v) => round.outlines.concat(round.axes).some((/** @type {any} */ x) => x.inVoid === v.id)), [true, true], 'both round holes have their piece');
    } finally {
      const off = q('[data-model-tools-snapping="off"]'); if (off && snapped) off.items()[0].onSelect(); const status = q('[data-model-tools-drawstatus]'); if (status && status.items) { const none = status.items()[0]; if (none && none.onSelect) none.onSelect(); }
      root.remove(); D.require('viz/model-draw').clearCache(); for (const x of made) await datasets.remove(x).catch(() => {});
    }
    return 'ok';
  }, 900000);
})();

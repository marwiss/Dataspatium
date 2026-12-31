// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A window that another program drew made another size in the app (P-3252, core 1.173.0): that Form reads its measures and offers them, the steps they become, and with
 * the real core (?python=1) its height changed in the inspector's Form and in Ändra objektet in Rita, drawn right in 3D while the other of its type stands. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium; const { test } = D.require('tests/harness'); const { t, formatNumber } = D.require('ui/i18n');
  const drawn = D.require('tests/fixtures/drawn-windows'); const shapes = D.require('data/shape-edit'); const step = D.require('data/ifc-step');
  const factsOf = (/** @type {any} */ m, /** @type {number} */ id, /** @type {string} */ key) => step.shape('drawn:' + key, async () => m.bytes.slice(), id);

  test('drawn windows: Form reads a window of another program and gives its measures as fields (P-3252)', async (assert) => {
    for (const way of /** @type {Array<'revit'|'archicad'>} */ (['revit', 'archicad'])) {
      const m = drawn.make(way, { round: true }); const f = await factsOf(m, m.windows[1], way); const s = shapes.stateOf(f);
      assert.deepEqual([s.kind, s.width, s.height, s.sill, s.offset, s.x0, s.x1, s.lock, f.opening.drawn], ['opening', 1, 1.2, 0.9, 4, 0, 8, {}, true], way + ': ' + JSON.stringify(f.opening));
      assert.deepEqual(shapes.steps(f, s, shapes.given(s, 'height', 1.5)), [{ tool: 'edit_element', args: { id: m.windows[1], height: 1.5 } }]);
      assert.deepEqual(shapes.handles(s).map((/** @type {any} */ x) => x.key), ['right', 'left', 'top', 'bottom'], 'handles for its size'); assert.equal(shapes.stateOf(await factsOf(m, m.round, way)).why, 'opening', 'a round hole is not offered');
    }
    // A window that says another size than its hole: its own is what is shown and given, and the hole changes as much, also with the step counted in.
    const m = drawn.make('revit', { own: [0.9, 1.1] }); const id = m.windows[0]; const f = await factsOf(m, id, 'own'); const s = shapes.stateOf(f); const of = (/** @type {any} */ x, /** @type {string} */ key) => shapes.measures(x).find((/** @type {any} */ y) => y.key === key).value;
    assert.deepEqual([of(s, 'width'), of(s, 'height'), s.width], [0.9, 1.1, 1]); const [one] = shapes.steps(f, s, shapes.given(s, 'height', 1.3)); assert.deepEqual(one.args, { id, height: 1.3 });
    const next = shapes.stateOf(f, [{ tool: one.tool, ...one.args }]); assert.deepEqual([of(next, 'height'), next.height], [1.3, 1.4]);
    return 'ok';
  });

  test('drawn windows: the height is changed in the inspector and in Rita, and drawn right in 3D (P-3252)', async (assert) => {
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['ai', 'draw', 'bearbeta', 'model', 'import', 'engines']); const datasets = D.require('data/datasets'); const model = D.require('data/model'); const io = D.require('data/ifc-ops'); const words = D.require('ai/core-words');
    for (const way of /** @type {Array<'revit'|'archicad'>} */ (['revit', 'archicad'])) {
      const m = drawn.make(way, way === 'archicad' ? { own: [0.9, 1.1] } : {}); const [first, second] = m.windows; let id = '';
      const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); const { q, waitFor, press, view, steps, approve } = D.require('tests/pointer').hands(root, assert);
      try {
        history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); id = (await D.require('io/import').run(m.file, { format: 'model' }, null, 'Fönstren ' + way)).id;
        await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'in the store'); shell.store.set({ openElement: { datasetId: id, id: second, ids: [second] } }); shell.activate('rita'); await waitFor(view, 60000, 'the 3D view');
        /** A window's lower and upper edge, and its left and right along the wall, as 3D draws it. @param {number} x */
        const box = (x) => { const b = view() && view().boundsIfc([x]); return b ? [b.min[0] - 2, b.max[0] - 2, b.min[2], b.max[2]].map((v) => Math.round(v * 1000) / 1000) : null; };
        const drawnAs = (/** @type {number} */ x, /** @type {number[]} */ want) => waitFor(() => { const b = box(x); return b && b.every((v, i) => Math.abs(v - want[i]) < 0.002); }, 240000, `${way}: ${x} drawn as ${want}, not ${JSON.stringify(box(x))}`);
        await drawnAs(second, [4, 5, 0.9, 2.1]); const was = box(first); const own = way === 'archicad' ? 0.1 : 0;

        // Form in the inspector: half a metre higher; the sill and the sides stay.
        const fold = await waitFor(() => q('.dm-right [data-model-inspector-section="shape"]'), 30000, 'Form'); fold.open = true; fold.dispatchEvent(new CustomEvent('dm-toggle', { bubbles: false }));
        const field = await waitFor(() => q('.dm-right [data-shape-measure="height"]'), 30000, 'a field for the height'); assert.equal(field.value, formatNumber(1.2 - own)); assert.ok(!q('.dm-right [data-shape-why]'), 'and no reason against it');
        field.value = formatNumber(1.5 - own); field.dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => steps() === 1, 20000, 'the step'); await approve(); await drawnAs(second, [4, 5, 0.9, 2.4]); assert.deepEqual(box(first), was, way + ': the other of the type stands');

        // Ändra objektet, the editor of measures, on the model as it is now.
        press(await waitFor(() => q('.dm-right [data-model-edit-element]'), 30000, 'Ändra')); const high = await waitFor(() => q('.dm-right [data-element-edit-field="height"]'), 120000, 'the height in the editor'); assert.equal(Number(String(high.value).replace(',', '.')), Math.round((1.5 - own) * 1000) / 1000, 'the size the window says');
        high.value = formatNumber(1.3 - own); high.dispatchEvent(new Event('input')); press(q('.dm-right [data-element-edit-add]')); await waitFor(() => steps() === 1, 60000, 'the step of the editor'); await approve(); await drawnAs(second, [4, 5, 0.9, 2.2]); assert.deepEqual(box(first), was);

        // The file says the same, and what the core tells of it is in the app's words.
        const f = await step.shape(`drawn:${id}`, async () => (await model.original(id)).bytes, second); assert.deepEqual([f.opening.height, f.overall.height, f.typeName === 'Fast 10x12'], [1.3, Math.round((1.3 - own) * 1000) / 1000, false], 'the hole, the window and a type of its own');
        const out = await io.previewChangeset(id, [{ tool: 'edit_element', id: first, height: 1.4 }], { changesetId: 'ab'.repeat(16) }); const notes = out.report.notes || []; for (const x of notes) assert.ok(words.noteOf(x) !== x, 'in the app\'s language: ' + x);
        let no = ''; try { await io.previewChangeset(id, [{ tool: 'edit_element', id: first, height: 0.1 }], { changesetId: 'cd'.repeat(16) }); } catch (err) { no = words.refusalOf(err); } assert.equal(no, t('core.err.drawn.least.high', { element: `#${first} 'F1'`, height: formatNumber(0.1), least: formatNumber(Math.round((0.228 - own) * 1000) / 1000) }), 'a refusal in the app\'s language, with the height that was given');
      } finally { io.forgetPreview(); root.remove(); D.require('viz/model-draw').clearCache(); if (id) await datasets.remove(id).catch(() => {}); }
    }
    return 'ok';
  }, 900000);
})();

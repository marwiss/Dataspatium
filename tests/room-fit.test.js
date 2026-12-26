// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Anpassa rummet till väggarna (P-3106, ui/bearbeta/room-fit): the rooms a merge leaves with walls from both sides, their button, the question
 * with the area before and after, the step that can be undone with the merge, and what the core refuses in the app's words; with the real
 * Pyodide (`?python=1` or cached components) the core fits the room and refuses one that is open.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t, h } = D.require('ui/base'); const datasets = D.require('data/datasets'); const overlays = D.require('ui/overlays');
  const ready = () => D.ensure(['draw', 'recipes', 'ai', 'cde', 'dela']);
  const OUTLINES = [{ guid: 'rum101', name: '101', walls: ['Norr', 'Öster'] }, { guid: 'rum102', name: '102', walls: ['Norr'] }];

  test('room fit: the button asks with the area before and after, lays one step that goes with the merge, and says what the core refuses', async (assert) => {
    await ready();
    const fitter = D.require('ui/bearbeta/room-fit'); const ops = D.require('data/ifc-ops'); const recipes = D.require('data/recipes'); const ifcMerge = D.require('data/ifc-merge');
    const real = { preview: ops.previewChangeset, forget: ops.forgetPreview, apply: recipes.apply, marks: recipes.undoMarks, mark: recipes.undoMark, undo: recipes.undo, confirm: overlays.dialog.confirm };
    /** @type {any[]} */ const applied = []; const mark = { label: 'merge' }; /** @type {any[]} */ let stack = [mark]; let answer = false; let asked = ''; let forgot = 0; /** @type {any} */ let notes = [];
    ops.previewChangeset = async (/** @type {string} */ _id, /** @type {string} */ changes) => { assert.deepEqual(JSON.parse(changes)[0].tool, 'fit_spaces'); if (typeof notes === 'string') throw new Error(notes); return { report: { notes } }; };
    ops.forgetPreview = () => { forgot += 1; }; recipes.apply = async (/** @type {any[]} */ ...a) => { applied.push(a); stack.push({ label: a[3].description }); };
    recipes.undoMarks = () => stack.slice(); recipes.undoMark = () => stack[stack.length - 1] || null; recipes.undo = async () => { stack.pop(); }; overlays.dialog.confirm = async (/** @type {string} */ text) => { asked = text; return answer; };
    try {
      const rows = fitter.rowsOf({ outlines: OUTLINES }); const host = h('div'); const redraw = () => host.replaceChildren(...fitter.view('x', rows, { mark, redraw })); redraw();
      assert.ok(host.textContent.includes('101') && host.textContent.includes('Öster')); assert.equal(host.querySelectorAll('[data-room-fit-do]').length, 2);
      const grown = ["space 101 'Kontor' was fitted to the walls round it: 92.04 m² where it had 76.44 m², 15.60 m² more", "FLOORING of space 101 keeps the old outline: update_coverings with the space fits it to it"]; notes = grown;
      const press = async (/** @type {number} */ i) => { const b = /** @type {any} */ (host.querySelectorAll('[data-room-fit]')[i]).querySelector('[data-room-fit-do]'); b.click(); for (let n = 0; n < 200 && (rows[i].state === 'busy'); n++) await new Promise((r) => setTimeout(r, 10)); };
      await press(0); assert.deepEqual([rows[0].state, applied.length, forgot], ['due', 0, 1], 'no is no step'); assert.ok(/92[.,]04/.test(asked) && /76[.,]44/.test(asked) && /15[.,]60/.test(asked), asked); assert.ok(!/update_coverings|FLOORING/.test(asked) && asked.includes(t('model.edit.covering.kind.FLOORING')) && asked.split('\n').length === 3, 'the finishes in words: ' + asked);
      answer = true; await press(0); assert.deepEqual([rows[0].state, applied.length, applied[0][1], JSON.parse(applied[0][2].changes)], ['done', 1, 'ifc_changeset', [{ tool: 'fit_spaces', ids: ['rum101'] }]]);
      assert.ok(/15[.,]60/.test(host.textContent), host.textContent); assert.ok(ifcMerge.standing('x', mark), 'the merge can still be made again');
      // A smaller room, then a step taken back with Ångra: that room waits again and the merge stands.
      notes = ['space 102 was fitted to the walls round it: 10.00 m² where it had 12.50 m², 2.50 m² less']; await press(1); assert.equal(rows[1].text, fitter.areaWords('102', { now: 10, was: 12.5 })); assert.ok(rows[1].text !== fitter.areaWords('102', { now: 15, was: 12.5 }));
      await recipes.undo('x'); redraw(); assert.deepEqual([rows.map((x) => x.state), ifcMerge.standing('x', mark)], [['done', 'due'], true]);
      // Refused: said in the app's words, no step, and the button is still there.
      notes = "<IfcSpace #12 '102'> keeps its outline: the walls round it do not close a room; wall ends stand open at (12, 0), (12, 8). Close the walls, or draw a room separation line (create_separation_line), first"; await press(1);
      assert.deepEqual([rows[1].state, applied.length], ['failed', 2]); const why = host.querySelector('[data-room-fit-why]').textContent; assert.ok(why.includes('(12, 8)') && why.includes('102') && !/IfcSpace|#12/.test(why) && !why.includes('create_separation_line') && why.startsWith(t('roomfit.failed', { why: '' })), why);
      notes = ["1 space fitted the walls already: 102"]; await press(1); assert.deepEqual([rows[1].state, rows[1].text, applied.length], ['done', t('roomfit.fits', { room: '102' }), 2]);
      // Another step after it: the merge no longer stands. Without it, taking the merge back takes the room's step first.
      stack.push({ label: 'other' }); assert.equal(ifcMerge.standing('x', mark), false); stack.pop();
      const get = datasets.get; datasets.get = async () => null; try { await ifcMerge.takeBack('x', mark); } finally { datasets.get = get; } assert.equal(stack.length, 0);
    } finally { Object.assign(ops, { previewChangeset: real.preview, forgetPreview: real.forget }); Object.assign(recipes, { apply: real.apply, undoMarks: real.marks, undoMark: real.mark, undo: real.undo }); overlays.dialog.confirm = real.confirm; }
    return 'ok';
  }, 60000);

  test('room fit: every refusal and note of fit_spaces has words of its own, and the view of a merge shows the button once', async (assert) => {
    await ready();
    const words = D.require('ai/core-words'); const S = "<IfcSpace #12 'Kök'>"; const k = `${S} keeps its outline: `;
    const said = [k + 'the walls round it do not close a room. Close the walls, or draw a room separation line (create_separation_line), first', k + "the walls round it do not close a room; the app cannot read 2 of the storey's walls. Close the walls, or draw a room separation line (create_separation_line), first",
      k + "the walls make one room of it and space 102. Draw the wall that parted them, or make them one with join_spaces, first", k + 'the walls now part it into 2 rooms (12.10, 7.40 m²), and which of them it is cannot be told. split_space gives each its space', `${S} is a storey's gross area, which holds the rooms and is not one of them, so it keeps its outline`].map((x) => words.refusalOf(new Error(x)));
    assert.equal(new Set(said).size, 5); assert.ok(said.every((x) => !/keeps its outline|join_spaces|split_space|create_separation_line/.test(x)), said.join(' | ')); assert.ok(said[3].includes('7.40') && said[1].includes('2'));
    const { mergeView } = D.require('ui/share/cde-send'); const fitter = D.require('ui/bearbeta/room-fit'); const result = { outlines: OUTLINES.slice(0, 1) };
    assert.deepEqual([D.require('data/ifc-merge').tells(result, false), D.require('data/ifc-merge').tells(result).length], [[], 1]);
    const el = mergeView({ state: 'clean', derived: 1, tells: [], fits: fitter.rowsOf(result) }, new Proxy({}, { get: () => 'x' }), { fits: () => fitter.view('x', fitter.rowsOf(result), { redraw() {} }) });
    assert.equal(el.querySelectorAll('[data-room-fit-do]').length, 1);
    return 'ok';
  }, 60000);

  test('room fit: writer and words of the step, for the assistant and the commands', async (assert) => {
    await ready();
    const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('x'); const out = writeTools.call(cs, 'fit_spaces', { ids: [10, 10, 11] });
    assert.ok(out.ok, JSON.stringify(out)); assert.deepEqual([cs.ops[0].tool, cs.ops[0].ids], ['fit_spaces', [10, 11]]); assert.ok(writeTools.call(cs, 'fit_spaces', { ids: [] }).error); assert.ok(writeTools.describe(cs.ops[0]).includes('10'));
    return 'ok';
  }, 30000);

  test('room fit: with Python the core fits the room as one step that is undone, and leaves an open one as it is', async (assert) => {
    const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
    const catalog = D.require('engines/python/catalog');
    if (!wantReal() && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    await ready();
    const { bridge } = D.require('data/python-bridge'); await bridge.start(); const recipes = D.require('data/recipes'); const fitter = D.require('ui/bearbeta/room-fit'); const importer = D.require('io/import');
    // The east wall moved out by 2 m, and the room as it was before it, as a merge leaves it that took it from the other side.
    const made = await bridge.run(['import ifcopenshell.util.element as el, ifc_model_ops as core', 'm = core.new_model(schema="IFC4")', 'def go(*ops):', '    cs = core.ChangeSet(m); cs.apply(list(ops)); return cs',
      'w = lambda a, b: {"tool": "create_wall", "storey": "Plan 1", "start": a, "end": b, "thickness": 0.2, "height": 3}', 'c = [[0, 0], [10, 0], [10, 8], [0, 8], [0, 0]]',
      'go({"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}], "grid": None}, *[w(a, b) for a, b in zip(c, c[1:])])',
      'go({"tool": "create_spaces", "storey": "Plan 1", "rooms": [{"at": [5, 4], "index": None, "name": "Kontor", "long_name": None, "number": "101"}], "height": 3})',
      'r = m.by_type("IfcSpace")[0]; g = r.GlobalId; old = el.copy_deep(m, core.ChangeSet(m).body_item(r)[1].SweptArea); ws = [x.GlobalId for x in m.by_type("IfcWall")]',
      'go(*[{"tool": "edit_element", "id": ws[i], "start": a, "end": b} for i, a, b in ((0, [0, 0], [12, 0]), (1, [12, 0], [12, 8]), (2, [12, 8], [0, 8]))])',
      'core.ChangeSet(m).body_item(m.by_guid(g))[1].SweptArea = old', 'print("ROOM " + g + " " + ws[1]); print(m.to_string())'].join('\n'));
    const text = made.entries.filter((/** @type {any} */ e) => e.kind === 'stdout').map((/** @type {any} */ e) => e.text).join(''); const head = /ROOM (\S+) (\S+)/.exec(text); assert.ok(head, JSON.stringify(made.entries).slice(0, 800));
    const ds = await importer.run(new File([text.slice(text.indexOf('ISO-10303-21;'))], 'rum.ifc'), { format: 'model' }, null, 'Rumsprov'); const real = overlays.dialog.confirm; let asked = ''; overlays.dialog.confirm = async (/** @type {string} */ x) => { asked = x; return true; };
    try {
      const [row] = fitter.rowsOf({ outlines: [{ guid: head[1], name: '101', walls: ['Öster'] }] }); const before = recipes.undoMarks(ds.id).length; await fitter.fit(ds.id, row);
      assert.equal(row.state, 'done', row.text); assert.ok(/92[.,]04/.test(asked) && /76[.,]44/.test(asked), asked); assert.equal(recipes.undoMarks(ds.id).length, before + 1);
      const [again] = fitter.rowsOf({ outlines: [{ guid: head[1], name: '101', walls: ['Öster'] }] }); await fitter.fit(ds.id, again); assert.deepEqual([again.text, recipes.undoMarks(ds.id).length], [t('roomfit.fits', { room: '101' }), before + 1]);
      await recipes.undo(ds.id); fitter.view(ds.id, [row], { redraw() {} }); assert.equal(row.state, 'due', 'undone, and the room waits again');
      // Without the east wall the room is open: refused in words, and nothing laid.
      await recipes.apply(ds.id, 'ifc_changeset', { changes: JSON.stringify([{ tool: 'delete_elements', ids: [head[2]], confirm: true }]) }, { description: 'x' }); const n = recipes.undoMarks(ds.id).length; await fitter.fit(ds.id, row);
      assert.deepEqual([row.state, recipes.undoMarks(ds.id).length], ['failed', n]); assert.ok(!/keeps its outline/.test(row.text), row.text); return 'ok: ' + asked.split('\n')[0] + ' | ' + row.text;
    } finally { overlays.dialog.confirm = real; await datasets.remove(ds.id).catch(() => {}); }
  }, 600000);
})();

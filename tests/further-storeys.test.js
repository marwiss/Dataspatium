// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of an element in several storeys (P-971, reference_elements; IfcRelReferencedInSpatialStructure): the steps the write tools take
 * and refuse, the switches in Ändra and the choice in Struktur, the further storey's plan, the inspector, and with Python the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = async () => { await D.ensure(['bearbeta'], () => true); await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject)); };
  const python = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  const house = () => D.require('tests/fixtures/through-house').house();
  const bytes = (/** @type {string} */ text) => new TextEncoder().encode(text);
  const GUIDS = ['2O2Fr$t4X7Zf8NOew3F001', '2O2Fr$t4X7Zf8NOew3F002', '2O2Fr$t4X7Zf8NOew3F003'];

  test('further storeys: reference_elements takes storeys by name or id, takes elements out of some or all, and refuses what says nothing', async (assert) => {
    await ready(); const tools = D.require('ai/write-tools'); const cs = tools.create('vaningar'); const call = (/** @type {any} */ args) => tools.call(cs, 'reference_elements', args);
    assert.ok(call({ ids: [12, 13], structures: ['Plan 2', GUIDS[0]], remove: null }).ok); assert.deepEqual(cs.ops[0], { tool: 'reference_elements', ids: [12, 13], structures: ['Plan 2', GUIDS[0]] });
    assert.ok(call({ ids: [12], structures: ['Plan 2'], remove: true }).ok); assert.ok(call({ ids: [12], structures: null, remove: true }).ok);
    assert.deepEqual(cs.ops.slice(1), [{ tool: 'reference_elements', ids: [12], structures: ['Plan 2'], remove: true }, { tool: 'reference_elements', ids: [12], structures: null, remove: true }]);
    const lines = cs.ops.map(tools.describe); assert.equal(new Set(lines).size, 3); for (const line of lines) assert.ok(line && !/\{\w+\}|ai\.change\./.test(line), line);
    for (const [args, why] of /** @type {Array<[any, RegExp]>} */ ([[{ ids: [12], structures: null }, /structures is required/], [{ ids: [12], structures: [] }, /must be a list/], [{ ids: [12], structures: 'Plan 2' }, /must be a list/], [{ ids: [12], structures: ['Plan 2', 'Plan 2'] }, /twice/],
      [{ ids: [12], structures: [12] }, /itself/], [{ ids: [], structures: ['Plan 2'] }, /ids/], [{ ids: [12], structures: ['Plan 2'], remove: 'ja' }, /remove must be/]])) { const out = call(args); assert.ok(why.test(out.error || ''), JSON.stringify(args) + ' ' + out.error); }
  });

  test('further storeys: the core\'s refusals and its note are said in the app\'s words', async (assert) => {
    await ready(); const words = D.require('ai/core-words');
    for (const [text, key, values] of /** @type {Array<[string, string, any]>} */ ([["IfcColumn #12 'P1' stands in IfcBuildingStorey #5 'Plan 1' already; a reference is for the others it belongs to", 'core.err.further.home', { element: "IfcColumn #12 'P1'", storey: "IfcBuildingStorey #5 'Plan 1'" }],
      ['nothing changed: none of the elements is referenced there', 'core.err.further.none', {}], ['nothing changed: the elements are referenced there already', 'core.err.further.same', {}]])) assert.equal(words.wordsOf(text), t(key, values), text);
    const said = ["IfcColumn #12 'P1' is referenced in IfcBuildingStorey #6 'Plan 2' already", "IfcColumn #12 'P1' is not referenced in IfcBuildingStorey #6 'Plan 2'"].map((x) => words.noteOf(x));
    assert.equal(said[0], said[1]); assert.ok(!/referenced in/.test(said[0]) && said[0].includes('P1') && said[0].includes('Plan 2'), said[0]);
  });

  test('further storeys: Ändra has a switch for each storey and sends only what was changed, never what the new storey takes care of', async (assert) => {
    await ready(); const f = D.require('ui/bearbeta/further-storeys'); const at = (/** @type {number} */ n, building = 'Hus') => ({ id: n, guid: GUIDS[n - 1], ifc_class: 'IfcBuildingStorey', name: 'Plan ' + (n + 1), building });
    assert.deepEqual([f.start(null), f.fields(null), f.stepsFor([7], null, null)], [null, [], []], 'an opening or a type has none');
    const s = f.start({ container: null, structures: [at(1)], offered: [at(2), at(3)] }); const [fold] = f.fields(s); document.body.appendChild(fold);
    try {
      const switches = /** @type {any[]} */ ([...fold.querySelectorAll('[data-element-edit-further-storey]')]); assert.deepEqual([switches.length, switches.map((x) => x.checked), fold.hasAttribute('open')], [3, [true, false, false], true]);
      assert.deepEqual(f.stepsFor([7], s, null), [], 'nothing changed');
      const turn = (/** @type {number} */ i, /** @type {boolean} */ on) => { switches[i].checked = on; switches[i].dispatchEvent(new Event('change')); };
      turn(0, false); turn(2, true); const [out, add] = f.stepsFor([7], s, null);
      assert.deepEqual([out.args, add.args], [{ ids: [7], structures: [GUIDS[0]], remove: true }, { ids: [7], structures: [GUIDS[2]], remove: null }]);
      assert.deepEqual(f.stepsFor([7], s, 'Plan 2').map((/** @type {any} */ x) => x.args.structures[0]), [GUIDS[2]], 'put in the storey it leaves as a further one');
    } finally { fold.remove(); }
    assert.deepEqual(f.start({ structures: [], offered: [at(1, 'A'), Object.assign(at(2, 'B'), { name: 'Plan 2' })] }).all.map((/** @type {any} */ x) => x.label), ['A/Plan 2', 'B/Plan 2'], 'two of one name by their buildings');
    assert.equal(f.fields(f.start({ structures: [], offered: [at(1)] }))[0].hasAttribute('open'), false, 'folded while there is none');
  });

  test('further storeys: the filter Våning and Välj innehållet tell what belongs to a storey from what stands there', async (assert) => {
    await ready(); const { text, ids } = house(); const read = await D.require('data/ifc-step').structures(bytes(text)); const structure = D.require('data/model-structure'); const model = D.require('data/model');
    const further = structure.furtherOn(read, 'Plan 2'); assert.deepEqual([further, structure.furtherOn(read, 'Plan 1'), structure.furtherOn(null, 'Plan 2')], [[ids.tall, ids.low, ids.shaft].sort((a, b) => a - b), [], []]);
    const by = await structure.readFurther(bytes(text)); assert.deepEqual([[...by.keys()], by.get('Plan 2')], [['Plan 2'], [ids.tall, ids.low, ids.shaft, ids.window, ids.door].sort((a, b) => a - b)], 'with the window and the door that reach into Plan 2, not the door below (P-1308)');
    assert.deepEqual([model.whereOf({ vaning: 'Plan 2', further }, false, []), model.whereOf({ vaning: 'Plan 1', further: [] }, false, []), model.whereOf({ further }, false, [])], [` where (vaning = 'Plan 2' or id in (${further.join(', ')}))`, " where vaning = 'Plan 1'", '']);
    const tree = structure.treeOf(read, 'spatial'); const key = [...tree.byKey.values()].find((/** @type {any} */ n) => n.id === ids.plan2).key; assert.deepEqual([structure.elementsUnder(tree, key).length, structure.elementsUnder(tree, key, true)], [5, [ids.plan2, ids.upper]], 'with the storey itself');
    const house1 = tree.roots[0].key; assert.deepEqual(structure.elementsUnder(tree, house1, true), structure.elementsUnder(tree, house1), 'the whole building holds them anyway');
  });

  test('further storeys: a storey in Struktur lets the marked belong there too, or takes them out', async (assert) => {
    await ready(); const { text, ids } = house(); const read = await D.require('data/ifc-step').structures(bytes(text)); const change = D.require('ui/bearbeta/structure-change'); const names = D.require('data/model-structure').furtherNames;
    assert.deepEqual([names(read, ids.tall), names(read, ids.own), names(null, ids.tall)], [['Plan 2'], [], []]);
    const row = Object.assign({}, read.nodes[ids.plan3], { id: ids.plan3 }); assert.ok(change.choicesFor(row, { schema: 'IFC4' }).some((/** @type {any} */ c) => c.id === 'change-also'));
    const marked = [{ id: ids.tall, g: GUIDS[0] }]; assert.deepEqual(change.stepFor('also', row, {}, marked), { tool: 'reference_elements', args: { ids: [GUIDS[0]], structures: [row.g], remove: null } });
    assert.equal(change.stepFor('also', row, { out: true }, marked).args.remove, true); assert.equal(change.stepFor('also', row, {}, []).error, t('model.structure.change.mark'));
  });

  test('further storeys: the plan of a further storey has what reaches into it, apart from its own, with the storey it stands on and its openings there', async (assert) => {
    const { text, ids } = house(); const { storeys } = await D.require('data/ifc-step').plan(bytes(text)); const upper = storeys[1];
    assert.deepEqual(upper.further.map((/** @type {any} */ x) => x.id).sort(), [ids.tall, ids.shaft, ids.window, ids.door].sort(), 'not the low column and the door below, which end under the floor'); assert.ok(!storeys[0].further && !storeys[2].further);
    assert.deepEqual([upper.outlines.map((/** @type {any} */ x) => x.id), upper.further[0].home], [[ids.upper], { id: ids.plan1, name: 'Plan 1' }]);
    const shaft = upper.further.find((/** @type {any} */ x) => x.id === ids.shaft); const [hole] = shaft.voids; assert.deepEqual([hole.id, Math.round(hole.low * 100), Math.round(hole.high * 100), upper.voids.length], [ids.hole, 90, 210, 0]);
    assert.deepEqual(shaft.rings, storeys[0].outlines.find((/** @type {any} */ x) => x.id === ids.shaft).rings, 'the storeys lie over each other');
    const fills = Object.fromEntries((upper.furtherFills || []).map((/** @type {any} */ x) => [x.id, x])); assert.deepEqual([Object.keys(fills).map(Number).sort(), upper.fills.length], [[ids.window, ids.door].sort(), 0], 'the window and the door in the wall there, apart from its own (P-1242)');
    assert.deepEqual([fills[ids.door].wall, fills[ids.door].void, fills[ids.door].operation, fills[ids.door].width, fills[ids.door].home.name], [ids.shaft, ids.doorHole, 'SINGLE_SWING_LEFT', 0.9, 'Plan 1']);
    assert.deepEqual(D.require('viz/model-sheets').fillsOf(upper).map((/** @type {any} */ x) => [x.id, x.kind]), [[ids.window, 'window'], [ids.door, 'door']], 'and on the sheets');
  });

  test('further storeys: what reaches into the storey is chosen in its plan, the doors and windows by their symbols, and says where it stands', async (assert) => {
    const { text, ids } = house(); const upper = (await D.require('data/ifc-step').plan(bytes(text))).storeys[1];
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:500px'; document.body.appendChild(el);
    const view = await D.require('viz/ol-storey').create(el, upper, {});
    try {
      assert.deepEqual([view.pickAt(...view.pixelOf([2, 2])), view.homeOf(ids.tall), view.homeOf(ids.upper)], [ids.tall, { id: ids.plan1, name: 'Plan 1' }, null]);
      assert.deepEqual([view.typeOf(ids.tall), view.axisOf(ids.shaft)], ['IfcColumn', null], 'its ends are moved on its own storey');
      assert.deepEqual([view.pickAt(...view.pixelOf([3.45, 5])), view.pickAt(...view.pixelOf([6, 5])), view.homeOf(ids.door)], [ids.door, ids.window, { id: ids.plan1, name: 'Plan 1' }], 'the door and the window are chosen there');
    } finally { view.destroy(); el.remove(); }
  }, 30000);

  test('further storeys: Bearbeta says the further storey in the inspector and in Struktur, and an element drawn above is edited where it stands', async (assert) => {
    await ready(); const { text, ids } = house(); let id = /** @type {string|null} */ (null); const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel));
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const ds = await D.require('io/import').run(new File([text], 'genomhuset.ifc'), { format: 'model' }, null, 'Genomhuset'); id = ds.id;
      await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'in the store');
      shell.store.set({ openElement: { datasetId: id, id: ids.tall, ids: [ids.tall] } }); shell.activate('rita');
      await waitFor(() => q('[data-model-frame] .dm-model-host canvas'), 60000, 'the model drawn');
      const row = await waitFor(() => { const right = q('.dm-right'); return right && [...right.querySelectorAll('*')].find((x) => !x.children.length && x.textContent.trim() === t('model.structure.further.label')); }, 30000, 'the further storey in the inspector');
      assert.ok(/Plan 2/.test(row.parentElement.textContent), row.parentElement.textContent);
      // The filter Våning shows what belongs to the storey too (P-1242): the wall that stands there, and what comes from below.
      const filter = await waitFor(() => /** @type {any} */ ([...root.querySelectorAll('[data-model-controls] dm-select')].find((x) => x.getAttribute('aria-label') === t('model.filter.storey'))), 10000, 'the filter\'s storey');
      const pick = (/** @type {string} */ name) => { filter.value = name; filter.dispatchEvent(new Event('change', { bubbles: true })); }; const canvas = q('[data-model-frame] .dm-model-host canvas');
      const label = await waitFor(() => { const o = filter.options.find((/** @type {any} */ x) => x.value === 'Plan 2'); return o.label !== 'Plan 2 (1)' && o.label; }, 20000, 'the number with those of other storeys'); assert.equal(label, t('model.filter.storey.further', { name: 'Plan 2', n: '6', m: '5' })); assert.ok(!/varav|of which/.test(filter.options.find((/** @type {any} */ x) => x.value === 'Plan 3' || x.value === 'Plan 1').label));
      pick('Plan 2'); await waitFor(() => canvas.getAttribute('data-model-shown') === '6', 8000, 'the six of Plan 2, with the window and the door in the shaft wall'); pick(''); await waitFor(() => canvas.getAttribute('data-model-shown') !== '6', 8000, 'the whole model');
      // Välj innehållet on Plan 2 asks whether what stands on another storey comes along.
      if (q('.dm-shell').getAttribute('data-left') === 'closed') (q('[data-panel-toggle="left"] button') || q('[data-panel-toggle="left"]')).click();
      const section = await waitFor(() => q('.dm-left dm-collapsible[data-pane-section="structure"]'), 10000, 'Struktur'); if (!section.details.open) section.querySelector('summary').click();
      const rowOf = (/** @type {RegExp} */ re) => /** @type {any} */ ([...root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')].find((b) => re.test(b.textContent || ''))); await waitFor(() => rowOf(/Plan 2/), 30000, 'the storey in the tree');
      // What was folded out stands when the tree is drawn anew, and what was folded in as well (G286).
      const isOpen = () => rowOf(/Plan 2/).getAttribute('aria-expanded'); const first = isOpen(); const old = rowOf(/Plan 2/);
      for (const want of [first === 'true' ? 'false' : 'true', first]) {
        rowOf(/Plan 2/).closest('[data-tree-row]').querySelector('.dm-tree-toggle').click(); assert.equal(isOpen(), want, 'folded by the person');
        q('[data-model-structure-choose]').dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => rowOf(/Plan 2/) && rowOf(/Plan 2/) !== old, 10000, 'the tree drawn anew'); assert.equal(isOpen(), want, 'as it was left');
      }
      const ask = async (/** @type {string} */ label) => {
        rowOf(/Plan 2/).dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true })); const box = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open]'), 8000, 'the question')); assert.ok(box.textContent.includes('Plan 2'), box.textContent);
        const button = [...box.querySelectorAll('.dm-dialog-actions dm-button')].find((x) => x.textContent.trim() === label); assert.ok(button, box.textContent); (button.querySelector('button') || button).click();
      };
      await ask(t('model.structure.contents.further.all', { n: '4' })); await waitFor(() => q('.dm-model-host')._dmModel.marked().length === 4, 10000, 'the four marked');
      await ask(t('model.structure.contents.further.standing', { n: '1' })); await waitFor(() => q('.dm-model-host')._dmModel.marked().join() === String(ids.upper), 10000, 'the one that stands there');
      // Shift+click marks the rows seen between, never what the search hides.
      const search = q('[data-model-structure-search] input') || q('[data-model-structure-search]'); const all = root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]').length;
      search.value = 'IfcW'; search.dispatchEvent(new Event('input', { bubbles: true })); await waitFor(() => { const n = root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]').length; return rowOf(/IfcWindow/) && n !== all; }, 8000, 'the walls and the window');
      const found = [...root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')].filter((x) => /IfcW/.test(x.textContent) && !x.hasAttribute('aria-expanded')); assert.ok(found.length >= 2, String(found.length));
      const last = found[found.length - 1].textContent; found[0].click(); await waitFor(() => q('.dm-model-host')._dmModel.marked().length === 1, 8000, 'the first');
      const end = [...root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')].filter((x) => x.textContent === last).pop(); end.dispatchEvent(new MouseEvent('click', { shiftKey: true, bubbles: true, cancelable: true }));
      await waitFor(() => q('.dm-model-host')._dmModel.marked().length > 1, 8000, 'the rows between'); const marked = q('.dm-model-host')._dmModel.marked(); assert.ok(!marked.includes(ids.tall) && !marked.includes(ids.door) && marked.includes(ids.window), 'nothing hidden is marked: ' + marked.join() + ' ' + JSON.stringify(ids));
      search.value = ''; search.dispatchEvent(new Event('input', { bubbles: true })); await waitFor(() => rowOf(/IfcColumn/), 8000, 'all the rows');
      (await waitFor(() => { const m = q('[data-model-tools-storey]'); return m && m.items().find((/** @type {any} */ x) => x.id === 'Plan 2'); }, 20000, 'the storey')).onSelect();
      q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
      const plan = () => { const x = q('[data-model-plan] .dm-model-plan-map'); return x && x._dmStorey; };
      const view = await waitFor(() => { const v = plan(); return v && v.name === 'Plan 2' && v; }, 30000, 'Plan 2 in plan'); assert.ok(view.homeOf(ids.tall));
      const px = view.pixelOf([2, 2]); view.select([ids.tall]); view.map.dispatchEvent({ type: 'dblclick', pixel: px, originalEvent: {}, stopPropagation() {}, preventDefault() {} });
      await waitFor(() => { const v = plan(); return v && v.name === 'Plan 1'; }, 20000, 'its own storey');
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); if (id) await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 180000);

  test('further storeys: a model chart narrowed to a storey shows what belongs there too (P-1308)', async (assert) => {
    const { create } = await D.ensure(['visualisera'], () => D.require('ui/viz/model-chart-panel')); const { text, ids } = house(); const ds = await D.require('io/import').run(new File([text], 'genomhuset.ifc'), { format: 'model' }, null, 'Genomhuset');
    const chart = { kind: 'model', datasetId: ds.id, model: /** @type {any} */ ({ datasetId: ds.id, visible: null, filter: { typ: '', vaning: '', lager: '', search: '' }, view: null }) }; const said = /** @type {string[]} */ ([]); const panel = create({ chart, onChange() {}, log: (/** @type {string} */ x) => said.push(x) }); document.body.appendChild(panel.el);
    try {
      const storey = await waitFor(() => /** @type {any} */ ([...panel.el.querySelectorAll('dm-select')].find((/** @type {any} */ x) => x.options.some((/** @type {any} */ o) => o.value === 'Plan 2'))), 30000, 'the storeys');
      storey.value = 'Plan 2'; storey.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => chart.model.visible, 20000, 'the storey'); assert.deepEqual([chart.model.visible.slice().sort((/** @type {number} */ a, /** @type {number} */ b) => a - b), said], [[ids.tall, ids.low, ids.shaft, ids.upper, ids.window, ids.door].sort((a, b) => a - b), []]);
    } finally { panel.destroy(); panel.el.remove(); D.require('viz/model-draw').clearCache(); await D.require('data/datasets').remove(ds.id).catch(() => {}); }
  }, 90000);

  test('further storeys: Python lets a column belong to a further storey, Ändra reads it back, and assign to that storey takes the reference away', async (assert) => {
    if (!python() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); const tools = D.require('ai/write-tools'); const ifcOps = D.require('data/ifc-ops'); const importer = D.require('io/import'); const { text, ids } = house(); const made = /** @type {string[]} */ ([]);
    const run = async (/** @type {string} */ from, /** @type {Array<[string, any]>} */ steps, /** @type {string} */ name) => {
      const cs = tools.create(from); for (const [tool, args] of steps) { const out = tools.call(cs, tool, args); assert.ok(out.ok, tool + ': ' + JSON.stringify(out)); }
      const res = await ifcOps.previewChangeset(from, tools.toWheel(cs)); assert.equal(res.report.errors, 0, JSON.stringify(res.report.findings));
      const next = await importer.run(new File([res.bytes], name + '.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, name); made.push(next.id); return next.id;
    };
    try {
      const { bridge } = D.require('data/python-bridge'); await bridge.start(); for (let i = 0; bridge.state === 'busy' && i < 1200; i++) await wait(50);
      const first = await importer.run(new File([text], 'genomhuset.ifc'), { format: 'model' }, null, 'Genomhuset'); made.push(first.id);
      const far = async (/** @type {string} */ of, /** @type {number} */ el) => { const got = (await ifcOps.editInfoOf(of, el)).further; return got && [got.container.name, got.structures.map((/** @type {any} */ x) => x.name), got.offered.map((/** @type {any} */ x) => x.name)]; };
      assert.deepEqual(await far(first.id, ids.tall), ['Plan 1', ['Plan 2'], ['Plan 3']]);
      const second = await run(first.id, [['reference_elements', { ids: [ids.tall, ids.own], structures: ['Plan 3'], remove: null }], ['reference_elements', { ids: [ids.low], structures: null, remove: true }]], 'Genomhuset 2');
      const rows = await D.require('data/model').rowsOf(second, "select id, namn from data where typ = 'IfcColumn' or typ = 'IfcWall'"); const idOf = (/** @type {string} */ name) => Number(rows.find((/** @type {any} */ r) => r.namn === name).id);
      assert.deepEqual([await far(second, idOf('Genomgående pelare')), await far(second, idOf('Låg pelare')), await far(second, idOf('Vägg i Plan 1'))], [['Plan 1', ['Plan 2', 'Plan 3'], []], ['Plan 1', [], ['Plan 2', 'Plan 3']], ['Plan 1', ['Plan 3'], ['Plan 2']]]);
      const third = await run(second, [['assign', { ids: [idOf('Genomgående pelare')], storey: 'Plan 2', material: null }]], 'Genomhuset 3');
      const again = Number((await D.require('data/model').rowsOf(third, "select id from data where namn = 'Genomgående pelare'"))[0].id); assert.deepEqual(await far(third, again), ['Plan 2', ['Plan 3'], ['Plan 1']]);
      return 'ok';
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 900000);
})();

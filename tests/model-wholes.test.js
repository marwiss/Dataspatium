// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Wholes made of parts in several levels (P-944 to P-947): what lies in what and what can be done (data/model-wholes), going in and out
 * and the actions of Helhet (ui/bearbeta/whole-mode), the steps as the write tools take and say them, what the tools draw inside a
 * whole, the plan with the rest faint, and the whole way in Bearbeta.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await wait(40); } }
  const hall = () => D.require('tests/fixtures/framed-hall').hall();
  const read = (text) => D.require('data/ifc-step').structures(new TextEncoder().encode(text));
  const sorted = (list) => list.slice().sort((a, b) => a - b);

  test('wholes: what lies in what, the way in from an element, and what can be done with it', async (assert) => {
    await ai();
    const { text, ids } = hall(); const w = D.require('data/model-wholes'); const ix = w.indexOf(await read(text));
    assert.deepEqual([w.chain(ix, ids.c1), w.chain(ix, ids.hall), w.chain(ix, ids.loose)], [[ids.frame1, ids.hall], [], []]);
    assert.deepEqual(sorted(w.within(ix, ids.frame2)), sorted([ids.frame2, ids.c3, ids.c4, ids.b2, ids.post]));
    assert.equal(w.expand(ix, [ids.hall, ids.loose]).length, 12, 'the hall, its frames and their parts, and the column beside');
    assert.deepEqual([w.inward(ix, ids.c1, null), w.inward(ix, ids.c1, ids.hall), w.inward(ix, ids.c1, ids.frame1), w.inward(ix, ids.frame1, ids.hall), w.inward(ix, ids.loose, null)], [ids.hall, ids.frame1, null, ids.frame1, null], 'the outermost first, then one level at a time');
    assert.deepEqual([w.partTowards(ix, ids.c1, ids.hall), w.partTowards(ix, ids.c1, ids.frame1), w.partTowards(ix, ids.loose, ids.hall)], [ids.frame1, ids.c1, null]);
    assert.deepEqual(w.alike(ix, ids.frame1), [ids.frame2]);
    const stair = { nodes: { 1: { c: 'IfcStair', n: 'Trappa', bare: 1 }, 2: { c: 'IfcStairFlight' }, 3: { c: 'IfcStairFlight' } }, up: new Map([[2, 1], [3, 1]]), down: new Map([[1, [2, 3]]]) };
    assert.deepEqual([w.emptied(stair, [2]), w.emptied(stair, [2, 3]), w.emptied(ix, [ids.c1, ids.b1])], [null, 1, null], 'a stair without a shape keeps a part, an assembly need not (G354)');
    const can = (list, inside = null) => w.actionsFor(ix, list, inside).join(' ');
    assert.equal(can([ids.c1]), 'enter whole out above move');
    assert.equal(can([ids.c1, ids.b1]), 'whole out above move group');
    assert.equal(can([ids.c1, ids.c3]), 'out above move', 'of two wholes: no group');
    assert.equal(can([ids.frame1]), 'enter whole parts out move dissolve alike release');
    assert.equal(can([ids.hall]), 'enter parts dissolve');
    assert.equal(can([ids.loose]), ''); assert.equal(can([ids.loose], ids.frame1), 'here'); assert.equal(can([ids.hall], ids.frame1), 'enter parts dissolve', 'a whole never into its own part');
    assert.equal(can([ids.c1], ids.frame1), 'out above move');
  }, 30000);

  test('wholes: a part referenced on another storey than its whole counts there', async (assert) => {
    const { text, ids } = hall();
    const plan = await D.require('data/ifc-step').plan(new TextEncoder().encode(text));
    const on = (i) => plan.storeys[i].outlines.map((o) => o.id);
    assert.ok(on(1).includes(ids.post) && !on(0).includes(ids.post), JSON.stringify([on(0), on(1)]));
    assert.ok(on(0).includes(ids.c3), 'the rest of the frame stays');
  }, 30000);

  test('wholes: every action is a step the write tools take and describe, in both languages', async (assert) => {
    await ai();
    const w = D.require('data/model-wholes'); const tools = D.require('ai/write-tools'); const i18n = D.require('ui/i18n'); const cs = tools.create('wholes'); const lang = i18n.language();
    const want = { here: { tool: 'add_to_assembly', whole: 7, ids: [12, 13], move: true }, out: { tool: 'remove_from_assembly', ids: [12, 13] }, above: { tool: 'remove_from_assembly', ids: [12, 13], to: 'whole' },
      dissolve: { tool: 'remove_assembly', ids: [12, 13] }, alike: { tool: 'update_alike_assemblies', id: 12, confirm: true }, release: { tool: 'release_assemblies', ids: [12, 13] } };
    for (const action of ['here', 'out', 'above', 'group', 'dissolve', 'alike', 'release']) {
      const step = /** @type {any} */ (w.stepOf(action, [12, 13], 7)); assert.equal(step.tool, w.TOOLS[action]);
      const out = tools.call(cs, step.tool, step.args); assert.ok(out.ok, action + ': ' + JSON.stringify(out));
      const op = cs.ops[cs.ops.length - 1]; const given = Object.fromEntries(Object.entries(op).filter(([, v]) => v !== null && v !== undefined));
      if (want[action]) assert.deepEqual(given, want[action]);
      try { for (const l of ['sv', 'en']) { await i18n.loadLanguage(l); i18n.setLanguage(l, { persist: false }); const line = tools.describe(op); assert.ok(line && !/\{\w+\}|ai\.change\./.test(line), l + ': ' + line); } } finally { i18n.setLanguage(lang, { persist: false }); }
    }
    assert.equal(w.stepOf('move', [12], 7), null, 'needs a whole to go to');
    assert.ok(tools.call(cs, 'remove_from_assembly', { ids: [12], to: 'Plan 1' }).error, 'to is storey or whole');
    assert.ok(tools.call(cs, 'update_alike_assemblies', { id: 12 }).ok, 'only the core knows whether a part is deleted, which needs confirm');
  }, 30000);

  test('wholes: in and out level by level, Esc, the levels as links, and the actions of Helhet', async (assert) => {
    await ai();
    const { t } = D.require('ui/base'); const { text, ids } = hall(); const data = await read(text);
    const pane = document.createElement('div'); pane.innerHTML = '<div class="dm-model-host"><canvas tabindex="0"></canvas></div>'; document.body.appendChild(pane);
    const q = (sel) => /** @type {any} */ (pane.querySelector(sel)); const state = { chosen: [ids.c1], steps: /** @type {any[]} */ ([]), shown: /** @type {any} */ (null), forms: /** @type {any[]} */ ([]), busy: false, read: /** @type {any} */ (null), error: '' };
    const mode = D.require('ui/bearbeta/whole-mode').create({ key: () => 'hall', read: () => state.read, load: async () => { state.read = data; return data; }, may: () => true, chosen: () => state.chosen, choose: (list) => { state.chosen = list; },
      add: (tool, args) => { state.steps.push([tool, args]); return Promise.resolve(state.error ? { error: state.error } : { ok: true, description: 'steget' }); }, form: (choice, node) => state.forms.push([choice, node.id]), refOf: (id) => id,
      busy: () => state.busy, pane: () => pane, show: (list, inside) => { state.shown = [inside, list && list.length]; }, changed: () => {} });
    const key = (name, on = q('canvas')) => on.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }));
    try {
      mode.attach(); assert.ok(q('[data-whole-bar]').hidden, 'nothing at the foot outside');
      key('Enter'); await waitFor(() => mode.inside() === ids.hall, 3000, 'inside the hall');
      assert.deepEqual([state.chosen, state.shown], [[ids.frame1], [ids.hall, 11]], 'the frame that the column lies in is chosen, and the hall alone drawn in full');
      key('Enter'); assert.deepEqual([mode.inside(), state.chosen], [ids.frame1, []]);
      assert.ok(!q('[data-whole-bar]').hidden); assert.equal(q('[data-whole-inside]').textContent, 'Ram 1'); assert.equal(q('[data-whole-count]').textContent, t('model.whole.count', { n: '4' }));
      assert.deepEqual(Array.from(pane.querySelectorAll('[data-whole-level]')).map((x) => x.textContent.trim()), ['Hallstomme']);
      state.busy = true; key('Escape'); assert.equal(mode.inside(), ids.frame1, 'a tool at work has Esc'); state.busy = false;
      key('Escape'); assert.deepEqual([mode.inside(), state.chosen], [ids.hall, [ids.frame1]], 'one level up, what was left stays chosen');
      key('Escape'); assert.deepEqual([mode.inside(), state.chosen, state.shown], [null, [ids.hall], [null, null]]);
      // The section of the inspector.
      state.chosen = [ids.c1]; let el = /** @type {any} */ (mode.section());
      pane.appendChild(el); assert.deepEqual(Array.from(el.querySelectorAll('[data-whole-link]')).map((x) => x.textContent.trim()), ['Hallstomme', 'Ram 1'], 'every level, the outermost first');
      el.querySelector(`[data-whole-link="${ids.frame1}"] button`).click(); await wait(0); assert.deepEqual(state.chosen, [ids.frame1]);
      el.remove(); el = mode.section(); pane.appendChild(el);
      assert.equal(el.querySelector('[data-whole-parts]').getAttribute('data-whole-parts'), '4');
      assert.deepEqual(Array.from(el.querySelectorAll('[data-whole-action]')).map((x) => x.getAttribute('data-whole-action')), ['enter', 'whole', 'parts', 'alike']);
      assert.deepEqual(el.querySelector('[data-whole-more]').items().map((x) => x.id), ['out', 'move', 'dissolve', 'release']);
      await mode.run('parts', [ids.frame1]); assert.deepEqual(sorted(state.chosen), sorted([ids.c1, ids.c2, ids.b1, ids.brace]));
      await mode.run('move', [ids.c1]); assert.deepEqual(state.forms, [['change-into', ids.c1]]);
      let done = 0; assert.ok(await mode.run('out', [ids.c1, ids.c2], { done: () => { done++; } }));
      assert.deepEqual([done, state.steps.pop()], [1, ['remove_from_assembly', { ids: [ids.c1, ids.c2], to: null }]]);
      state.error = 'nej'; assert.equal(await mode.run('dissolve', [ids.frame1], { done: () => { done++; } }), false); assert.equal(done, 1, 'refused: nothing done'); state.error = ''; state.steps.length = 0;
      // The others alike: how many is asked first.
      const asked = mode.run('alike', [ids.frame1]); const dialog = await waitFor(() => document.querySelector('dialog[open]'), 3000, 'the question');
      assert.ok(dialog.textContent.includes(t('model.whole.alike.confirm', { n: 1, type: 'Ram A', name: 'Ram 1' })), dialog.textContent);
      Array.from(dialog.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === t('model.whole.alike.ok')).querySelector('button').click();
      assert.ok(await asked); assert.deepEqual(state.steps, [['update_alike_assemblies', { id: ids.frame1, ids: null, confirm: true }]]);
      state.chosen = [ids.loose]; assert.equal(mode.section(), null, 'nothing about wholes for what is in none');
    } finally { mode.destroy(); pane.remove(); }
  }, 30000);

  test('wholes: Flytta till en annan helhet offers every whole but its own and those inside it', async (assert) => {
    await ai();
    const change = D.require('ui/bearbeta/structure-change'); const { text, ids } = hall(); const data = await read(text);
    const row = (id) => Object.assign({ id }, data.nodes[id]); const to = (id) => sorted(change.targetsOf('into', row(id), data).map((n) => n.id));
    assert.deepEqual([to(ids.c1), to(ids.frame1), to(ids.hall)], [sorted([ids.frame2, ids.hall]), [ids.frame2], []], 'a frame may go into the other, the hall into nothing of its own');
    assert.ok(!change.choicesFor(row(ids.c1), { schema: 'IFC4' }).some((c) => c.id === 'change-into'), 'offered by Helhet, not twice');
    const step = change.stepFor('into', row(ids.c1), { target: row(ids.frame2).g }, []);
    assert.deepEqual([step.tool, step.args], ['add_to_assembly', { whole: row(ids.frame2).g, ids: [row(ids.c1).g], move: true }]);
  }, 30000);

  test('wholes: what a tool draws inside a whole becomes a part of it, and Ångra takes both steps', async (assert) => {
    await ai();
    const tools = D.require('ui/bearbeta/model-tools'); const w = D.require('ai/write-tools'); const cs = w.create('wholes-draw'); let inside = /** @type {any} */ (17);
    const view = { rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: () => null, axisOf: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } }], add: (name, args) => w.call(cs, name, args), marked: () => [], within: () => inside });
    document.body.appendChild(bar.el);
    try {
      bar.use('wall'); bar.tool.click(0, 0, {}); bar.tool.click(40, 0, {});
      assert.deepEqual(cs.ops.map((o) => o.tool), ['create_wall', 'add_to_assembly'], JSON.stringify(cs.ops)); assert.deepEqual([cs.ops[1].whole, cs.ops[1].ids], [17, ['new-1']]);
      bar.undo(); assert.equal(cs.ops.length, 0, 'both taken back');
      inside = null; bar.use(''); bar.use('wall'); bar.tool.click(0, 0, {}); bar.tool.click(40, 0, {});
      assert.deepEqual(cs.ops.map((o) => o.tool), ['create_wall'], 'outside only the wall');
    } finally { bar.destroy(); bar.el.remove(); }
  }, 30000);

  test('wholes in the plan: the rest is drawn faintly, a double click goes in through a part', async (assert) => {
    await ai();
    const { text, ids } = hall(); const w = D.require('data/model-wholes'); const ix = w.indexOf(await read(text)); const plan = await D.require('data/ifc-step').plan(new TextEncoder().encode(text));
    const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:600px;height:500px'; document.body.appendChild(el); const chosen = /** @type {any[]} */ ([]); const edits = /** @type {any[]} */ ([]);
    const view = await D.require('viz/ol-storey').create(el, plan.storeys[0], { onSelect: (id, how) => { chosen.push([id, how || null]); view.select(id === null ? [] : [id]); }, onEdit: (id, hit) => { edits.push([id, hit]); return true; }, over: (id) => w.chain(ix, id) });
    try {
      const at = view.pixelOf([2, 0]); const click = (type, px) => view.map.dispatchEvent({ type, pixel: px, originalEvent: {}, stopPropagation() {}, preventDefault() {} });
      click('click', at); assert.equal(chosen[0][0], ids.c1);
      view.select([ids.hall]); click('dblclick', at); assert.deepEqual(edits, [[ids.hall, ids.c1]], 'the hall, met through its column');
      view.setWithin(ids.frame1, w.within(ix, ids.frame1)); assert.equal(el.getAttribute('data-plan-within'), '4');
      chosen.length = 0; click('click', at); click('click', at); assert.ok(chosen.every((x) => x[0] === ids.c1), 'inside, a second click does not choose the whole one is in: ' + JSON.stringify(chosen));
      view.setWithin(null, null); assert.ok(!el.hasAttribute('data-plan-within'));
    } finally { view.destroy(); el.remove(); }
  }, 30000);

  test('wholes in Bearbeta: Helhet in the inspector, in and out in 3D and in the plan, and a part taken out', async (assert) => {
    await ai();
    const datasets = D.require('data/datasets'); const { text, ids } = hall(); let id = /** @type {string|null} */ (null); const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); const q = (sel) => /** @type {any} */ (root.querySelector(sel));
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const ds = await D.require('io/import').run(new File([text], 'hall.ifc'), { format: 'model' }, null, 'Ramhallen'); id = ds.id;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'in the store');
      shell.store.set({ openElement: { datasetId: id, id: ids.c1, ids: [ids.c1] } }); shell.activate('rita');
      const canvas = await waitFor(() => q('[data-model-frame] .dm-model-host canvas'), 60000, 'the model drawn');
      const section = () => q('.dm-right [data-whole-section]'); const press = (sel) => q(sel + ' button').click();
      await waitFor(section, 30000, 'Helhet'); assert.equal(root.querySelectorAll('.dm-right [data-whole-link]').length, 2, 'both levels');
      press('.dm-right [data-whole-action="enter"]'); await waitFor(() => q('[data-whole-bar]:not([hidden]) [data-whole-inside]'), 10000, 'inside');
      assert.equal(q('[data-whole-inside]').getAttribute('data-whole-inside'), String(ids.hall));
      await waitFor(() => Number(canvas.getAttribute('data-model-shown')) > 0, 10000, 'the rest faint'); const shown = Number(canvas.getAttribute('data-model-shown')); assert.ok(shown >= 8 && shown <= 11, 'the hall: ' + shown);
      await waitFor(() => section() && section().getAttribute('data-whole-section') === String(ids.frame1), 10000, 'the frame chosen');
      press('.dm-right [data-whole-action="enter"]'); await waitFor(() => q('[data-whole-inside]').textContent === 'Ram 1', 10000, 'inside the frame');
      // The same place in the plan.
      (await waitFor(() => { const m = q('[data-model-tools-storey]'); return m && m.items().find((x) => x.id === 'Plan 1'); }, 20000, 'the storey')).onSelect();
      q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
      const map = await waitFor(() => { const x = q('[data-model-plan] .dm-model-plan-map'); return x && x._dmStorey && x.hasAttribute('data-plan-within') && x; }, 30000, 'the plan, the rest faint');
      assert.ok(!q('[data-whole-bar]').hidden); map.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await waitFor(() => q('[data-whole-inside]').textContent === 'Hallstomme', 5000, 'one level up');
      press('[data-whole-up]'); await waitFor(() => q('[data-whole-bar]').hidden && !map.hasAttribute('data-plan-within'), 5000, 'out');
      // G351: Ctrl+click in the plan adds to the marked, as in 3D, and still when the inspector has followed; Struktur colours both (G357).
      const view = map._dmStorey; const spots = [...view.drawn()].flatMap((/** @type {number} */ x) => { const m = view.middleOf([x]); const px = m && view.pixelOf(view.toPlan(m)); return px && view.hitsAt(px[0], px[1], undefined, true)[0] === x ? [{ x, px }] : []; }).slice(0, 2);
      assert.equal(spots.length, 2, 'two elements each met alone'); const click = (/** @type {any} */ spot, /** @type {any} */ keys) => view.map.dispatchEvent({ type: 'click', pixel: spot.px, originalEvent: keys });
      click(spots[0], {}); await waitFor(() => String(view.marked()) === String([spots[0].x]), 5000, 'the first'); click(spots[1], { ctrlKey: true });
      await wait(500); assert.deepEqual(view.marked().map(Number).sort(), spots.map((z) => z.x).sort(), 'both marked');
      // Flytta till en annan helhet opens its form where it is seen, though Helhet stands further down.
      shell.store.set({ openElement: { datasetId: id, id: ids.c1, ids: [ids.c1] } }); shell.activate('hantera'); await wait(200); shell.activate('rita');
      await waitFor(() => section() && section().getAttribute('data-whole-section') === String(ids.c1), 30000, 'the column again'); section().scrollIntoView();
      q('.dm-right [data-whole-more]').items().find((x) => x.id === 'move').onSelect();
      const form = await waitFor(() => q('.dm-right [data-structure-change]'), 10000, 'the form'); await wait(300); const r = form.getBoundingClientRect(); const pane = q('.dm-right').getBoundingClientRect();
      assert.ok(r.height > 0 && r.top >= pane.top && r.bottom <= pane.bottom, `in sight, in the narrow window's sheet too: ${r.top}–${r.bottom} in ${pane.top}–${pane.bottom}`);
      // A part taken out becomes a step in Ändringar.
      shell.store.set({ openElement: { datasetId: id, id: ids.brace, ids: [ids.brace] } }); shell.activate('hantera'); await wait(200); shell.activate('rita');
      await waitFor(() => section() && section().getAttribute('data-whole-section') === String(ids.brace), 20000, 'the brace');
      const more = q('.dm-right [data-whole-more]'); more.items().find((x) => x.id === 'out').onSelect();
      await waitFor(() => document.body.textContent.includes(D.require('ui/i18n').t('model.whole.laid', { step: '' }).trim()), 60000, 'the step laid');
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); if (id) await datasets.remove(id).catch(() => {}); }
  }, 180000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the mode Rita (P-1064, ui/modes/rita): in the switcher, the palette, the keys and the address from the tier that `mode.rita` in
 * platform/tier says, at every tier when that is the first; where new datasets, links and tools lead with it and without (P-1067); from
 * a model in Bearbeta with the button Rita and back, with the camera and the choice; 3D and 2D without Tabell, STEP and Graf; a
 * dataset without a form; a plan, open for editing at once, with an area half drawn that follows and an adopted plan that asks first
 * (P-1065, P-1062); a map layer of one's own (P-1066), with a feature's value typed (P-1159) and a line half drawn that another dataset
 * ends (P-1160); a wall half drawn that follows; and the one way to open a dataset (data/open-in). Own test data; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const tier = D.require('platform/tier');
  const { t } = D.require('ui/base');
  const near = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 0.01);

  /** The app on the page, at an address; every dataset made is removed afterwards and the tier put back. @param {any} assert @param {string} hash @param {(app: any) => Promise<any>} fn */
  async function withApp(assert, hash, fn) {
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root);
    const made = /** @type {string[]} */ ([]);
    try {
      history.replaceState(null, '', location.pathname + location.search + hash);
      const shell = await D.require('app').start(root);
      await D.ensure(['bearbeta']);
      const { waitFor } = D.require('tests/pointer').hands(root, assert);
      const listed = (id) => waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the dataset listed');
      const mode = () => shell.store.get().mode;
      return await fn({ root, shell, waitFor, made, listed, mode, q: (sel) => /** @type {any} */ (root.querySelector(sel)) });
    } finally {
      for (const id of made) await datasets.remove(id).catch(() => {});
      root.remove();
      await tier.set(3);
      history.replaceState(null, '', location.pathname + location.search);
    }
  }
  const ids = (root) => Array.from(root.querySelectorAll('.dm-mode-btn'), (b) => b.getAttribute('data-mode'));
  const press = (el) => (el.querySelector('button') || el).click();
  /** `fn` with Rita shown from a tier, the one switch in platform/tier, which is put back afterwards. @param {number} from @param {() => Promise<any>} fn */
  async function ritaFrom(from, fn) { const f = tier.FEATURES['mode.rita']; const was = f.tier; f.tier = from; try { return await fn(); } finally { f.tier = was; await tier.set(3); } }

  test('rita: a dataset is opened through one function, in one step', async (assert) => {
    const openIn = D.require('data/open-in'); const sets = []; const modes = [];
    openIn.open({ store: { set: (x) => sets.push(x) }, shell: { activate: (id) => modes.push(id) } }, 'a', { openElement: { datasetId: 'a', id: 7 } });
    assert.equal(sets.length, 1, 'one step'); assert.equal(sets[0].selectedId, 'a'); assert.equal(sets[0].openElement.id, 7);
    openIn.open({ store: { set: () => {} }, shell: { activate: (id) => modes.push(id) } }, 'a', { openModelBuild: 'a' });
    assert.deepEqual(modes, ['bearbeta', 'rita'], 'to look at, and to draw in');
    assert.equal(openIn.purposeOf({ openElement: { id: 7 } }), 'look'); assert.equal(openIn.purposeOf({ openModelBuild: 'a' }), 'draw'); assert.equal(openIn.purposeOf(), 'look');
    return 'ok';
  });

  test('rita: where the tier hides it everything is as without it: nine modes, and what is new, links and tools in Bearbeta (P-1067)', async (assert) => ritaFrom(3, async () => {
    await tier.set(2);
    return withApp(assert, '#/rita', async ({ root, shell, waitFor, mode, made, listed, q }) => {
      const { MODES, shownModes } = D.require('ui/shell'); const openIn = D.require('data/open-in'); const course = D.require('ui/course'); const nine = MODES.filter((x) => x !== 'rita');
      const key = (k) => shell.onKey(new KeyboardEvent('keydown', { key: k, altKey: true, cancelable: true })); const bearbeta = t('mode.bearbeta'); const rita = t('mode.rita');
      await waitFor(() => mode() === 'bearbeta', 15000, 'Bearbeta for the address of Rita');
      assert.deepEqual(ids(root), nine, 'nine modes'); assert.deepEqual(shownModes(), nine); assert.equal(shell.parseRoute().mode, 'bearbeta');
      assert.ok(!shell.builtinCommands().some((c) => c.id === 'mode:rita'), 'not in the palette');
      key('0'); assert.equal(mode(), 'bearbeta', 'Alt+0 is nobody\'s'); key('9'); await waitFor(() => mode() === 'dela', 15000, 'Alt+9'); key('4'); await waitFor(() => mode() === 'bearbeta', 15000, 'Alt+4');
      assert.ok(!course.shownSteps().some((s) => s.id === 'draw') && course.shownSteps().length === course.STEPS.length - 1, 'the course without its step');
      assert.ok(t('newlayer.draw.hint').includes(bearbeta) && !t('newlayer.draw.hint').includes(rita), 'the texts name Bearbeta');
      const layer = await D.require('data/layer-new').create({ name: 'Dolda stigar', geometry: 'line' }); made.push(layer.id); await listed(layer.id);
      assert.equal(openIn.modeFor('draw', shell.store.get().datasets.find((d) => d.id === layer.id)), 'bearbeta', 'what is new in Bearbeta');
      openIn.open({ store: shell.store, shell }, layer.id, undefined, 'draw'); await waitFor(() => q('.dm-map-view canvas') && q('[data-layer-edit="start"]'), 30000, 'the layer, drawn in here');
      assert.ok(!q('[data-layer-draw-mode]'), 'without the button Rita');
      const meta = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Dolda huset'); made.push(meta.id); await listed(meta.id);
      shell.store.set({ selectedId: meta.id }); await waitFor(() => q('[data-model-tools-group="build"]'), 60000, 'the model');
      const tool = async () => (await shell.palette.collect()).find((x) => x.id === 'model-tool:wall');
      const wall = await tool(); assert.ok(wall && !wall.off, String(wall && wall.off)); wall.run(); await waitFor(() => q('[data-model-tool="wall"]'), 60000, 'the tool'); assert.equal(mode(), 'bearbeta', 'here');
      shell.activate('hantera'); await waitFor(() => mode() === 'hantera', 5000, 'Hantera'); const away = await tool(); assert.ok(!away || away.off === t('palette.off.view'), 'asks for the view first');
      // The tier raised shows it, and lowered while it shows gives Bearbeta.
      await tier.set(3); assert.deepEqual(ids(root), MODES); assert.ok(t('newlayer.draw.hint').includes(rita)); assert.equal(course.shownSteps().length, course.STEPS.length);
      key('4'); await waitFor(() => mode() === 'rita', 15000, 'Alt+4'); assert.equal(location.hash.split('/')[1], 'rita');
      await tier.set(2); await waitFor(() => mode() === 'bearbeta', 15000, 'Bearbeta'); assert.deepEqual(ids(root), nine); assert.equal(location.hash.split('/')[1], 'bearbeta');
      return 'ok';
    });
  }), 240000);

  test('rita: with the switch at the first tier it is in the switcher, the palette, the keys and the address at every tier, between Söka and Bearbeta (P-1067)', async (assert) => ritaFrom(1, async () => {
    await tier.set(1);
    return withApp(assert, '#/rita', async ({ root, shell, waitFor, mode, made, listed, q }) => {
      const { MODES } = D.require('ui/shell'); const key = (k) => shell.onKey(new KeyboardEvent('keydown', { key: k, altKey: true, cancelable: true }));
      await waitFor(() => mode() === 'rita', 15000, 'the address of Rita'); assert.equal(location.hash, '#/rita');
      assert.equal(MODES.indexOf('rita'), 3); assert.equal(MODES[4], 'bearbeta'); assert.equal(MODES.length, 10);
      key('0'); await waitFor(() => mode() === 'dela', 15000, 'Alt+0'); key('4'); await waitFor(() => mode() === 'rita', 15000, 'Alt+4');
      assert.deepEqual(D.require('data/deep-link').parse('https://example.org/#/rita/hus'), { mode: 'rita', object: 'hus' });
      const meta = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Nivåhuset'); made.push(meta.id); await listed(meta.id);
      for (const n of [1, 2, 3]) {
        await tier.set(n); assert.deepEqual(ids(root), MODES, 'ten modes at tier ' + n); assert.equal(mode(), 'rita', 'the mode stays');
        assert.ok(shell.builtinCommands().some((c) => c.id === 'mode:rita'), 'in the palette');
      }
      // A form the tier in effect hides says so and leads to the tier; from Dokument och tabeller a model is one.
      await tier.set(1); shell.store.set({ selectedId: meta.id }); await waitFor(() => q('.dm-center dm-empty-state') && !q('[data-model-frame]') && !q('[data-rita-none]'), 15000, 'the notice');
      assert.ok(q('.dm-center dm-empty-state').querySelector('dm-button, button'), 'with a way on');
      await tier.set(2); await waitFor(() => q('[data-model-tools-group="build"]'), 60000, 'the tools at the tier BIM och GIS');
      return 'ok';
    });
  }), 120000);

  test('rita: what is new is opened to draw in, and a tool from the palette in Bearbeta is taken up in Rita (P-1067)', async (assert) => withApp(assert, '', async ({ shell, waitFor, made, listed, mode, q }) => {
    const openIn = D.require('data/open-in'); const table = await datasets.create({ name: 'En tabell', columns: [{ name: 'namn', type: 'text' }], rows: [['a']] }); made.push(table.id); await listed(table.id);
    const layer = await D.require('data/layer-new').create({ name: 'Stigar', geometry: 'line' }); made.push(layer.id); await listed(layer.id);
    const of = (id) => shell.store.get().datasets.find((d) => d.id === id);
    assert.deepEqual([openIn.modeFor('draw', of(table.id)), openIn.modeFor('draw', of(layer.id)), openIn.modeFor('look', of(layer.id)), openIn.modeFor('draw', { kind: 'plan', plan: { slag: 'detaljplan', land: 'DK' } })], ['bearbeta', 'rita', 'bearbeta', 'bearbeta']);
    openIn.open({ store: shell.store, shell }, layer.id, undefined, 'draw'); await waitFor(() => mode() === 'rita', 10000, 'a new layer in Rita');
    const meta = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Palettens hus'); made.push(meta.id); await listed(meta.id);
    shell.store.set({ selectedId: meta.id }); shell.activate('bearbeta'); await waitFor(() => q('[data-model-tool="measure"]'), 60000, 'the model in Bearbeta'); assert.ok(!q('[data-model-tools-group]'), 'without the tools that draw (P-1068)');
    const tool = async (id) => { const c = (await shell.palette.collect()).find((x) => x.id === 'model-tool:' + id); assert.ok(c && !c.off, `${id}: ${c && c.off}`); c.run(); await waitFor(() => mode() === 'rita' && q(`[data-model-tool="${id}"]`), 60000, id + ' in Rita'); };
    await tool('wall');
    // Also from a mode where the model does not show.
    shell.activate('hantera'); await waitFor(() => mode() === 'hantera', 5000, 'Hantera'); await tool('column');
    // A door is placed in plan: from the palette the view opens there, with the tool still in hand, as from Lägg till (P-3186).
    const paper = () => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m.getClientRects().length && m._dmStorey; }; const inHand = () => q('[data-model-tool="door"]:is([pressed="true"], [data-near-out])');
    const to = async (id) => { q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id } })); await waitFor(() => (id === 'model:3d' ? !paper() : paper()), 60000, id); };
    const stands = async (from) => { await waitFor(() => paper() && paper().tool && paper().tool() && inHand(), 60000, 'the plan with Dörr in hand, from ' + from); await new Promise((r) => setTimeout(r, 1200)); assert.ok(paper() && inHand(), 'it stays in hand, from ' + from); };
    await waitFor(() => q('[data-view-tabs]'), 20000, 'the tabs'); await to('model:3d');
    shell.activate('hantera'); await waitFor(() => mode() === 'hantera', 5000, 'Hantera again'); await tool('door'); await stands('Hantera');
    await to('model:3d'); const c = (await shell.palette.collect()).find((x) => x.id === 'model-tool:door'); assert.ok(c && !c.off, c && c.off); c.run(); await stands('the 3D view');
    return 'ok';
  }), 240000);

  test('rita: a wall begun and what its fields hold follow from one mode to the other, and what cannot follow is said', async (assert) => withApp(assert, '', async ({ shell, waitFor, made, listed, q }) => {
    const small = D.require('tests/fixtures/ifc');
    const meta = await D.require('io/import').run(small.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Halvritad vägg'); made.push(meta.id); await listed(meta.id);
    shell.store.set({ selectedId: meta.id }); shell.activate('rita');
    const to = (id) => q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id } }));
    await waitFor(() => q('[data-view-tabs]') && q('[data-model-tools-group="build"]'), 60000, 'the tools'); to('model:2d');
    const plan = () => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey; };
    const first = await waitFor(plan, 60000, 'the storey');
    q('[data-model-tools-group="build"]').items().find((x) => x.id === 'wall').onSelect(); await waitFor(() => plan() && plan().tool(), 20000, 'the tool');
    const height = () => q('[data-model-tools-height]'); const field = await waitFor(height, 5000, 'the wall\'s height');
    field.value = '2.4'; for (const type of ['input', 'change']) field.dispatchEvent(new Event(type, { bubbles: true }));
    const { kept, toasts } = { kept: () => D.require('ui/bearbeta/kept-view').of(shell).held, toasts: () => Array.from(document.querySelectorAll('.dm-toast, dm-toast'), (x) => x.textContent) };
    // The first corner, given in the storey.
    const map = plan().map; map.renderSync(); const size = map.getSize(); plan().tool().click(size[0] * 0.3, size[1] * 0.3, {});
    await new Promise((r) => setTimeout(r, 500));
    shell.activate('hantera'); const half = kept().what.open.half;
    assert.equal(half.tool, 'wall'); assert.equal(half.fields.height, 2.4, 'the height'); assert.equal(half.lost, '');
    const begun = half.points && JSON.stringify(half.points.chain); assert.ok(begun && half.points.chain.length === 1, 'the first corner: ' + begun);
    shell.activate('bearbeta'); await waitFor(() => plan() && plan() !== first, 60000, 'the storey in Bearbeta'); assert.ok(!plan().tool() && !height(), 'which only shows it (P-1068)'); await new Promise((r) => setTimeout(r, 500));
    shell.activate('rita');
    await waitFor(() => height() && Number(String(height().value).replace(',', '.')) === 2.4, 60000, 'the height again');
    await waitFor(() => plan() && plan().tool(), 60000, 'the storey again'); await new Promise((r) => setTimeout(r, 500));
    shell.activate('hantera'); assert.equal(JSON.stringify((kept().what.open.half.points || {}).chain), begun, 'the corner still there after two changes');
    assert.ok(!toasts().some((x) => x.includes(t('kept.lost', { tool: t('model.edit.tool.wall') }))), 'nothing said to be lost');
    // What cannot follow is said, once, and is not held.
    let said = 0; const ctx = { ui: { toast: { show: () => { said++; } } }, shell: { log: () => { said++; } } };
    D.require('ui/bearbeta/kept-view').tellLost(ctx, 'Vägg'); assert.equal(said, 2, 'in a toast and in the log');
    return 'ok';
  }), 240000);

  test('rita: a plan is open for editing at once, an area half drawn follows to 3D and to other modes, and an adopted plan asks before its first change', async (assert) => withApp(assert, '', async ({ root, shell, waitFor, made, listed, mode, q }) => {
    const plan = D.require('data/plan'); const planEdit = D.require('data/plan-edit');
    const box = (x, y, d) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
    const rows = [{ objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP 1', formulering: 'Kvarnen', geometri: box(15.2, 59.28, 0.01) }, { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'Kvartersmark', geometri: box(15.2, 59.28, 0.004) }];
    const make = async (name, status) => { const d = await D.require('data/dataset-files').createDataset({ name, kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows(rows, plan.DP_COLUMNS), meta: { plan: { slag: 'detaljplan', beteckning: 'DP 1', namn: name, crs: 'EPSG:3006', status } } }); made.push(d.id); await listed(d.id); return d; };
    const draft = await make('Rita planen', 'samråd'); const adopted = await make('Antagen plan', 'laga kraft');
    const map = () => { const m = q('.dm-center .dm-plan-view'); return m && m._dmPlan && m._dmPlan.alive() && m.hasAttribute('data-plan-layers-drawn') ? m._dmPlan : null; };
    const bar = () => q('[data-plan-edit-bar]'); const tabs = () => q('[data-view-tabs]'); const to = (id) => tabs().dispatchEvent(new CustomEvent('dm-change', { detail: { id } }));
    const olh = D.require('tests/ol-helpers');

    shell.store.set({ selectedId: draft.id }); shell.activate('bearbeta');
    await waitFor(map, 30000, 'the plan'); assert.ok(!bar(), 'only shown in Bearbeta');
    assert.ok(q('[data-plan-head] [data-plan-draw-mode]') && !q('[data-plan-head] [data-plan-edit]'), 'one main action, to Rita'); assert.ok(!q('[data-plan-edit]'), 'and Redigera planen nowhere (P-1068)');
    press(q('[data-plan-draw-mode]')); assert.equal(mode(), 'rita');
    await waitFor(() => bar() && map(), 30000, 'edited at once'); assert.ok(!q('[data-plan-edit]'), 'without Redigera planen and Klar');
    assert.deepEqual(tabs().tabs.map((x) => x.id), ['plan:map', 'plan:3d']);

    // An area begun: two corners, then 3D and back, another mode and back, and Bearbeta.
    const drawing = () => { const m = map(); return m && m.el.getAttribute('data-plan-drawing') ? m : null; };
    await olh.tool(root, 'drawArea'); await waitFor(drawing, 10000, 'drawing');
    if (!q('[data-plan-exact-field="n"]')) press(q('[data-plan-exact]'));
    const near = D.require('data/geo').wgs84ToSweref(15.206, 59.286); const at = [near, [near[0] + 60, near[1]]];
    for (const [e, n] of at) { for (const [k, v] of [['n', n], ['e', e]]) { const f = q(`[data-plan-exact-field="${k}"]`); f.value = String(v); for (const type of ['input', 'change']) f.dispatchEvent(new Event(type, { bubbles: true })); } press(q('[data-plan-exact-point]')); }
    const corners = () => { const h = D.require('ui/bearbeta/kept-view').of(shell).held; return h && h.what.half && h.what.half.drawing ? h.what.half.drawing.corners.length : 0; };
    to('plan:3d'); await waitFor(() => tabs() && tabs().active === 'plan:3d' && !bar(), 30000, '3D without the tools');
    to('plan:map'); await waitFor(drawing, 30000, 'the area still drawn');
    shell.activate('hantera'); assert.equal(corners(), 2, 'both corners held');
    shell.activate('rita'); await waitFor(drawing, 30000, 'drawing again');
    shell.activate('bearbeta'); await waitFor(map, 30000, 'and Bearbeta'); assert.ok(!drawing() && !bar(), 'which only shows the plan (P-1068)');
    shell.activate('hantera'); assert.equal(corners(), 2, 'both corners after three changes');

    // The adopted plan: a no leaves it as it is, a yes is asked for once.
    shell.store.set({ selectedId: adopted.id }); shell.activate('rita'); await waitFor(() => bar() && map(), 30000, 'the adopted plan');
    const steps = async () => (await datasets.log(adopted.id)).length; const before = await steps();
    const dialog = () => Array.from(document.querySelectorAll('dialog[open]')).find((d) => d.textContent.includes(t('plan.edit.adopted'))) || null;
    const answer = async (label) => { const d = await waitFor(dialog, 5000, 'the question'); press(Array.from(d.querySelectorAll('dm-button')).find((b) => b.getAttribute('label') === label || b.textContent.trim() === label)); };
    let edit = planEdit.editArea(adopted.id, 'b', { etikett: 'x' }).then(() => 'done', (err) => err.name); await answer(t('common.cancel')); assert.equal(await edit, 'KeptAsIs'); assert.equal(await steps(), before, 'nothing changed');
    edit = planEdit.editArea(adopted.id, 'b', { etikett: 'x' }).then(() => 'done', (err) => err.name); await answer(t('plan.edit.adopted.yes')); assert.equal(await edit, 'done'); assert.equal(await steps(), before + 1);
    await planEdit.editArea(adopted.id, 'b', { etikett: 'y' }); assert.ok(!dialog(), 'asked once');
    // Outside Rita nothing asks, as before.
    shell.activate('hantera'); await planEdit.editArea(adopted.id, 'b', { etikett: 'z' }); assert.equal(await steps(), before + 3);
    return 'ok';
  }), 240000);

  test('rita: a map layer is open for drawing at once, a line half drawn and a value typed follow, and another dataset says what was lost', async (assert) => withApp(assert, '', async ({ root, shell, waitFor, made, listed, mode, q }) => {
    const layerNew = D.require('data/layer-new');
    const layer = await layerNew.create({ name: 'Stigar att rita', geometry: 'line', columns: 'namn' }); made.push(layer.id); await listed(layer.id);
    const rowid = await layerNew.addFeature(layer.id, { type: 'LineString', coordinates: [[15.2, 59.28], [15.21, 59.285]] });
    const points = await datasets.create({ name: 'Punkter', columns: [{ name: 'namn', type: 'text' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }], rows: [['P1', 17.1, 60.1]] }); made.push(points.id); await listed(points.id);
    const map = () => { const el = q('.dm-center .dm-map-view'); const m = el && el._dmMap; return m && m.getSize() && m.getView().getCenter() ? m : null; };
    const bar = () => q('dm-view-bar'); const tool = () => { const b = bar(); return b && b.actions && b.actions.drawLine ? b : null; };
    const held = () => D.require('ui/bearbeta/kept-view').of(shell).held;

    shell.store.set({ selectedId: layer.id }); shell.activate('bearbeta'); await waitFor(map, 30000, 'the map');
    const button = await waitFor(() => q('.dm-view-head [data-layer-draw-mode]'), 10000, 'the button Rita'); assert.ok(!tool(), 'only shown in Bearbeta'); assert.ok(!q('[data-layer-edit]'), 'and Rita i lagret nowhere (P-1068)');
    press(button); assert.equal(mode(), 'rita'); await waitFor(() => tool() && map(), 30000, 'open for drawing'); assert.ok(!q('[data-layer-edit]') && !q('[data-view-tabs]'), 'without Klar and Tabell');

    // A line begun, by a corner put into the drawing, in another mode and back, and in Bearbeta.
    const drawing = () => q('.dm-center [data-layer-drawing]');
    await D.require('tests/ol-helpers').tool(root, 'drawLine'); await waitFor(drawing, 10000, 'drawing');
    const m = map(); const c = m.getView().getCenter(); const draw = m.getInteractions().getArray().find((x) => typeof x.appendCoordinates === 'function');
    D.require('ui/bearbeta/draw-lock').append(m, draw, c); D.require('ui/bearbeta/draw-lock').append(m, draw, [c[0] + 200, c[1]]);
    shell.activate('hantera'); assert.equal(held().what.half.corners.length, 2, 'both corners held'); assert.equal(held().what.begun, t('viewbar.drawLine'));
    shell.activate('bearbeta'); await waitFor(() => map() && map() !== m, 30000, 'the map in Bearbeta'); assert.ok(!drawing(), 'which only shows it (P-1068)'); shell.activate('rita'); await waitFor(drawing, 30000, 'and in Rita');

    // Drawn, the line leaves the map where it was (P-1297).
    const still = map().getView(); const was = [...still.getCenter(), still.getResolution()]; const old = map(); const rows = async () => (await datasets.get(layer.id)).rowCount; const n = await rows();
    press(await waitFor(() => q('[data-layer-draw-finish]'), 5000, 'Avsluta formen')); await waitFor(async () => await rows() === n + 1, 15000, 'the new line'); await waitFor(() => map() && map() !== old, 15000, 'the map drawn anew'); await new Promise((r) => setTimeout(r, 900));
    const v = map().getView(); const is = [...v.getCenter(), v.getResolution()]; assert.ok(near(is.slice(0, 2), was.slice(0, 2)) || is.slice(0, 2).every((x, i) => Math.abs(x - was[i]) < was[2] * 2), `the middle: ${JSON.stringify([is, was])}`); assert.ok(Math.abs(is[2] - was[2]) < was[2] * 0.001, 'the scale');
    await D.require('tests/ol-helpers').tool(root, 'drawLine'); await waitFor(drawing, 10000, 'drawing again'); const m2 = map(); const c2 = m2.getView().getCenter();
    D.require('ui/bearbeta/draw-lock').append(m2, m2.getInteractions().getArray().find((x) => typeof x.appendCoordinates === 'function'), c2);
    D.require('ui/bearbeta/draw-lock').append(m2, m2.getInteractions().getArray().find((x) => typeof x.appendCoordinates === 'function'), [c2[0], c2[1] + 100]);

    // Corners by their numbers, as in a plan (G469): one north and east of the last, in the layer's own system.
    const exact = (sel) => q(`.dm-right [data-measure-exact] ${sel}`); press(await waitFor(() => exact('[data-measure-exact-toggle]'), 5000, 'Exakt inmatning')); await waitFor(() => exact('[data-measure-exact-field="dn"]'), 3000, 'the fields');
    const sketch = () => D.require('ui/bearbeta/draw-lock').fixed(m2.getInteractions().getArray().find((x) => typeof x.appendCoordinates === 'function').getOverlay().getSource().getFeatures().map((f) => f.getGeometry()).find((g) => g.getType() === 'LineString'));
    assert.equal(sketch().length, 2); for (const [k, v] of [['dn', '10'], ['de', '20']]) { const f = exact(`[data-measure-exact-field="${k}"]`); f.value = v; for (const type of ['input', 'change']) f.dispatchEvent(new Event(type, { bubbles: true })); } press(exact('[data-measure-exact-relative]'));
    const ol = await D.require('viz/ol').ensure(); const inGrid = (c) => { const ll = ol.proj.toLonLat(c, m2.getView().getProjection()); return D.require('data/geo').fromWgs84(ll[0], ll[1], 3006); }; const [last, added] = sketch().slice(-2).map(inGrid);
    assert.equal(sketch().length, 3, 'a corner more'); assert.ok(Math.hypot(added[0] - last[0] - 20, added[1] - last[1] - 10) < 0.01, JSON.stringify([last, added]));

    // Another dataset: the line is said to be lost, and the points have no form to draw in.
    const lost = () => Array.from(document.querySelectorAll('.dm-toast, dm-toast')).some((x) => (x.textContent || '').includes(t('kept.lost', { tool: t('viewbar.drawLine') })));
    assert.ok(!lost(), 'nothing lost so far'); shell.store.set({ selectedId: points.id }); await waitFor(lost, 5000, 'what is said'); await waitFor(() => q('[data-rita-none]'), 10000, 'a table of points');

    // A feature's value typed and not saved is there again after another mode.
    shell.store.set({ selectedId: layer.id }); await waitFor(() => tool() && map() && !drawing(), 30000, 'the layer again');
    const field = () => q(`.dm-right [data-layer-feature="${rowid}"] [data-layer-value="namn"]`);
    const own = map().getAllLayers().find((l) => l.get('dmPick')); const line = own.getSource().getFeatures().find((f) => Number(f.get('dm').properties._rowid) === Number(rowid));
    own.get('dmPick')(line); await waitFor(field, 10000, 'its values'); field().value = 'Stigen vid ån';
    shell.activate('hantera'); shell.activate('rita'); await waitFor(() => field() && field().value === 'Stigen vid ån', 30000, 'the name typed');
    shell.store.set({ selectedId: points.id }); await waitFor(() => q('[data-rita-none]'), 10000, 'the points again'); shell.store.set({ selectedId: layer.id });
    await waitFor(() => tool() && map() && !field(), 30000, 'the layer, with nothing chosen'); const again = map().getAllLayers().find((l) => l.get('dmPick'));
    again.get('dmPick')(again.getSource().getFeatures().find((f) => Number(f.get('dm').properties._rowid) === Number(rowid))); await waitFor(() => field() && field().value === 'Stigen vid ån', 10000, 'and after another dataset');
    return 'ok';
  }), 240000);

  test('rita: from a model in Bearbeta and back with its camera and choice, in 3D and 2D without the table, and a table says where it opens', async (assert) => withApp(assert, '', async ({ shell, waitFor, made, listed, mode, q }) => {
    const small = D.require('tests/fixtures/ifc');
    const meta = await D.require('io/import').run(small.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Ritas i'); made.push(meta.id); await listed(meta.id);
    const wall = Number((await D.require('data/model').rowsOf(meta.id, "select id from data where typ like 'IfcWall%' order by id"))[0].id);
    const box = () => q('.dm-model-host:not(.dm-model-plan)');
    const drawn = (before) => waitFor(() => { const b = box(); return b && b.querySelector('dm-viewcube') && b._dmModel && b._dmModel !== before && !b.querySelector('.dm-model-still') ? b._dmModel : null; }, 60000, 'the 3D view');
    const tabs = () => q('[data-view-tabs]'); const parts = () => tabs().tabs.map((x) => x.id);
    const to = (id) => tabs().dispatchEvent(new CustomEvent('dm-change', { detail: { id } }));
    const button = () => q('[data-model-head] [data-model-draw]');

    shell.store.set({ selectedId: meta.id, openElement: { datasetId: meta.id, id: wall } }); shell.activate('bearbeta');
    let hd = await drawn(null); await waitFor(() => hd.marked().length === 1, 10000, 'the wall marked');
    assert.ok(parts().includes('table') && parts().includes('model:step'), 'Bearbeta has its tabs');
    // STEP-kod shows no form: the button is away there and comes back.
    to('model:step'); assert.ok(!button(), 'not beside STEP'); to('model:3d'); await waitFor(button, 5000, 'the button Rita');
    hd = await waitFor(() => box() && box()._dmModel, 60000, 'the 3D view again');
    q('dm-view-bar [data-view-tool="zoomIn"] button').click(); await new Promise((r) => setTimeout(r, 500));
    const was = hd.view(); let gone = hd;
    press(button());
    assert.equal(mode(), 'rita'); hd = await drawn(gone);
    assert.ok(near(hd.view().position, was.position) && near(hd.view().target, was.target), `the camera: ${JSON.stringify([hd.view().position, was.position])}`);
    assert.deepEqual(hd.marked().map(Number), [wall], 'the wall');
    assert.ok(parts().every((x) => ['model:3d', 'model:2d', 'model:both', 'model:object'].includes(x)) && parts().includes('model:2d'), parts().join(', '));
    assert.ok(!button(), 'no button to where one is'); assert.ok(q('[data-model-tools-group="build"]'), 'the tools');

    // The palette lists each command once, and an operation on the rows opens Bearbeta.
    const items = await shell.palette.collect();
    const seen = items.map((c) => c.id).filter((id) => /^(op|model-tool):/.test(id)); assert.ok(seen.length > 20, 'the commands'); assert.equal(seen.length, new Set(seen).size, 'once each');

    // Back: the same view of it.
    gone = hd; shell.activate('bearbeta'); hd = await drawn(gone);
    assert.ok(near(hd.view().position, was.position), 'the camera back again'); assert.deepEqual(hd.marked().map(Number), [wall]);

    // Bearbeta looks and marks (P-1068, F649 b): no tool that draws, no field, and the menus' other half only in the palette, which leads to Rita.
    assert.ok(q('[data-model-tool="measure"]') && !q('[data-model-tools-group]') && !q('[data-model-own-tool]') && !q('[data-model-edit-element]'), 'Mät and nothing that changes');
    const data = () => q('[data-model-group="data"]').items().map((x) => x.id); assert.ok(data().includes('labels') && !['place', 'phases', 'links', 'underlays'].some((x) => data().includes(x)), 'the menu Data: ' + data().join(', '));
    // Ångra takes back what was saved here (G487), and leaves the steps that wait to Rita.
    const recipes = D.require('data/recipes'); const real = { canUndo: recipes.canUndo, undo: recipes.undo }; let undone = 0; Object.assign(recipes, { canUndo: () => true, undo: async () => { undone++; return 'prov G487'; } });
    const toast = (text) => [...document.querySelectorAll('.dm-toast')].some((x) => x.textContent.includes(text));
    try { press(q('[data-model-tools-undo]')); await waitFor(() => undone === 1 && toast(t('bearbeta.undone', { label: 'prov G487' })), 5000, 'the saved change undone'); } finally { Object.assign(recipes, real); }
    // Steps that wait are said, with the way to them; the STEP code lists them itself, with Ångra and Gör om beside it.
    shell.store.set({ openModelAi: { datasetId: meta.id, mode: 'change', steps: [{ tool: 'transform_elements', args: { ids: [wall], dx: 0.5, dy: 0, dz: 0 } }] } });
    const waits = () => { const el = q('[data-model-waiting]'); return el && !el.hidden ? el : null; };
    await waitFor(waits, 20000, 'the line of the step that waits'); assert.ok(waits().textContent.includes(t('rita.waiting', { n: 1 })), waits().textContent); assert.ok(!q('[data-changes-heading]'), 'the list is not here');
    press(q('[data-model-tools-undo]')); assert.ok(q('[data-model-tools-error]').textContent.includes(t('rita.undo.waiting')) && waits(), 'they wait still');
    to('model:step'); await waitFor(() => q('[data-changes-heading]') && !waits() && q('[data-step-undo]') && q('[data-step-redo]'), 20000, 'the list beside STEP'); to('model:3d'); await waitFor(() => waits() && !q('[data-changes-heading]'), 20000, 'and not beside 3D'); to('table'); await waitFor(() => q('[data-table-waiting]:not([hidden]) [data-table-waiting-show]') && q('[data-table-waiting]').textContent.includes(t('rita.waiting', { n: 1 })), 20000, 'said in the table too'); to('model:3d'); await waitFor(waits, 60000, '3D again');
    // Egenskapsmallar is about properties, not form: made here too, a step that waits with the other, and none of the panels that make form.
    press(await waitFor(() => q('.dm-right [data-model-tools-templates-toggle]'), 20000, 'Egenskapsmallar in Bearbeta')); assert.ok(!q('[data-model-tools-maker-toggle]') && !q('[data-model-tools-types-toggle]'), 'the templates alone');
    const fill = (sel, v) => { const el = q(sel); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }; await waitFor(() => q('[data-pset-template-make]'), 20000, 'the form');
    fill('[data-pset-template-name]', 'Brf_Underhall'); fill('[data-pset-template-prop-name="0"]', 'Intervall'); press(q('[data-pset-template-make]'));
    await waitFor(() => waits() && waits().textContent.includes(t('rita.waiting', { n: 2 })), 10000, 'the template waits too');
    press(q('[data-model-waiting-show]')); assert.equal(mode(), 'rita'); await waitFor(() => q('[data-changes-heading]') && !waits(), 60000, 'Ändringar in Rita');
    press(await waitFor(() => q('[data-ai-reject]'), 5000, 'Avvisa')); press(await waitFor(() => document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="danger"]'), 5000, 'the question')); await waitFor(() => !document.querySelector('dialog[open]'), 5000, 'the question closed'); shell.activate('bearbeta'); await drawn(null); await waitFor(() => !waits(), 10000, 'nothing waits');
    const place = (await shell.palette.collect()).find((x) => x.id === 'model-head:data:place'); assert.ok(place && !place.off, 'Placera på kartan in the palette'); place.run();
    await waitFor(() => mode() === 'rita' && q('[data-model-inspector-panel="place"]'), 60000, 'opened in Rita'); q('[data-model-group="data"]').items().find((x) => x.id === 'place').onSelect(); shell.activate('bearbeta'); await drawn(null);

    // Left in STEP-kod, Rita shows 3D.
    to('model:step'); shell.activate('rita'); await waitFor(() => tabs() && tabs().active === 'model:3d', 30000, '3D');

    // A table has no form: the mode stays, says so, and leads to Bearbeta.
    const table = await datasets.create({ name: 'Bygglov', columns: [{ name: 'namn', type: 'text' }], rows: [['a']] }); made.push(table.id); await listed(table.id);
    shell.store.set({ selectedId: table.id });
    const none = await waitFor(() => q('[data-rita-none]'), 10000, 'what is said of a table');
    assert.equal(mode(), 'rita'); assert.ok(!tabs() && !q('dm-view-bar'), 'nothing left of the model');
    assert.equal(none.querySelector('[data-rita-none-text]').textContent, t('rita.none', { name: 'Bygglov' }));
    press(q('[data-rita-to-bearbeta]')); assert.equal(mode(), 'bearbeta'); await waitFor(() => q('.dm-center dm-table'), 10000, 'the table');
    return 'ok';
  }), 240000);

  const { watcher } = D.require('tests/row-watch');

  test('rita: another dataset takes its place in Hantera and Rita at once: the focus stands and the tools never show half-way (P-1924)', async (assert) => withApp(assert, '#/hantera', async ({ root, shell, waitFor, made, listed, q }) => {
    const { ifcFile } = D.require('tests/fixtures/ifc'); for (const name of ['Ena huset', 'Andra huset']) made.push((await D.require('io/import').run(ifcFile({ walls: 2 }), { format: 'model' }, null, name)).id);
    for (const id of made) await listed(id);
    const watched = watcher(root);
    shell.store.set({ selectedId: made[0] }); await waitFor(() => q(`[data-dataset-page="${made[0]}"] .dm-card`), 20000, 'the first page'); await waitFor(() => q('.dm-toolrow [data-dataset-tool="rename"] button'), 5000, 'its tools');
    q('.dm-toolrow [data-dataset-tool="rename"] button').focus();
    let got = await watched(['data-dataset-tool'], async () => { shell.store.set({ selectedId: made[1] }); await waitFor(() => q(`[data-dataset-page="${made[1]}"] .dm-card`), 20000, 'the second page'); });
    assert.deepEqual(got.seen, [got.now], 'Hantera: the same tools all the time'); assert.deepEqual(got.places, ['tools'], 'and the focus among them'); assert.equal(document.activeElement.closest('[data-dataset-tool]').getAttribute('data-dataset-tool'), 'rename', 'on the same tool');
    shell.activate('rita'); await waitFor(() => q('.dm-model-host canvas') && q('.dm-toolrow [data-model-tools-group="build"]'), 60000, 'the model in Rita'); await new Promise((go) => setTimeout(go, 500));
    const names = ['data-model-tools-group', 'data-model-group', 'data-view-tool']; q('.dm-toolrow [data-model-tools-group="build"] button').focus();
    got = await watched(names, async () => { shell.store.set({ selectedId: made[0] }); await waitFor(() => q('.dm-model-head') && q('.dm-model-head').textContent.includes('Ena huset') && q('.dm-model-host canvas'), 60000, 'the other model'); });
    const group = (x) => x.split(' | ').filter((n) => /-group:/.test(n)).join(' ');
    assert.deepEqual(Array.from(new Set(got.seen.map(group))), [group(got.now)], 'Rita: the menus stand in their order all the time: ' + got.seen.join(' | '));
    assert.ok(!got.places.includes('nowhere'), 'the focus is never nowhere: ' + got.places); assert.ok(document.activeElement.closest('[data-model-tools-group="build"]'), 'and stands on Bygg');
    assert.deepEqual(got.seen, [got.now], 'and the navigation with them, turned off while the model is read (P-2017)');
    // The keyboard's place stands on the navigation too, on a button that answers nothing until the model is drawn (Markera, which is never folded away).
    const marks = () => q('.dm-toolrow [data-view-tool="select"]'); marks().querySelector('button').focus(); let off = false;
    const see = new MutationObserver(() => { const b = marks(); if (off || !b || !b.hasAttribute('waiting')) return; off = b.querySelector('button').getAttribute('aria-disabled') === 'true'; b.querySelector('button').click(); }); see.observe(q('.dm-toolrow'), { childList: true, subtree: true, attributes: true });
    got = await watched(names, async () => { shell.store.set({ selectedId: made[1] }); await waitFor(() => q('.dm-model-head').textContent.includes('Andra huset') && q('.dm-model-host canvas') && !q('.dm-toolrow [waiting]'), 60000, 'the first model again'); });
    see.disconnect(); assert.ok(off, 'turned off while the model is read'); assert.deepEqual(got.seen, [got.now], 'the same row all the time'); assert.deepEqual(got.places, ['tools'], 'the focus among the tools');
    assert.ok(document.activeElement.closest('[data-view-tool="select"]') && !document.activeElement.hasAttribute('aria-disabled'), 'on Markera, which answers again');
    return got.seen.length + ' looks of the tools';
  }), 180000);

  test('rita: another kind of dataset, and another mode, never shows half a row of tools: the one before, none, or the one that comes (P-2017)', async (assert) => withApp(assert, '#/bearbeta', async ({ root, shell, waitFor, made, listed, q }) => {
    const plan = D.require('data/plan'); const square = (x, y, d) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] }); const text = (name) => ({ name, type: 'text' });
    const planRows = [{ objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP 1', formulering: 'Kvarnen', geometri: square(15.2, 59.28, 0.004) }, { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', geometri: square(15.201, 59.281, 0.002) }];
    const { ifcFile } = D.require('tests/fixtures/ifc'); /** @type {Record<string, any>} */ const ds = {};
    ds.model = await D.require('io/import').run(ifcFile({ walls: 2 }), { format: 'model' }, null, 'Raden modell'); made.push(ds.model.id);
    ds.table = await datasets.create({ name: 'Raden tabell', columns: [text('namn')], rows: [['a'], ['b']] }); made.push(ds.table.id);
    ds.map = await datasets.create({ name: 'Raden karta', columns: [text('namn'), text('geometry')], rows: [['Ruta', square(17, 59, 0.5)]] }); made.push(ds.map.id);
    ds.layer = await D.require('data/layer-new').create({ name: 'Raden lager', geometry: 'line', columns: 'namn' }); made.push(ds.layer.id); await D.require('data/layer-new').addFeature(ds.layer.id, { type: 'LineString', coordinates: [[15.2, 59.28], [15.21, 59.285]] });
    ds.plan = await D.require('data/dataset-files').createDataset({ name: 'Raden plan', kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows(planRows, plan.DP_COLUMNS), meta: { plan: { slag: 'detaljplan', beteckning: 'DP 1', namn: 'Raden plan', crs: 'EPSG:3006' } } }); made.push(ds.plan.id);
    ds.document = await datasets.create({ name: 'Raden handlingar', kind: 'document', columns: [text('dokument'), { name: 'sida', type: 'integer' }, { name: 'stycke', type: 'integer' }, text('typ'), text('text')], rows: [['a.pdf', 1, 1, 'text', 'Första sidan.'], ['a.pdf', 3, 1, 'text', 'Tredje sidan.']] }); made.push(ds.document.id);
    ds.graph = await D.require('data/graph').createGraphDataset({ name: 'Raden graf', graph: { nodes: [{ id: 'a', name: 'A', label: 'X' }, { id: 'b', name: 'B', label: 'X' }], edges: [{ id: 'e', source: 'a', target: 'b', type: 'till' }] }, source: { kind: 'test' } }); made.push(ds.graph.id);
    for (const id of made) await listed(id);
    const watched = watcher(root); const wrong = []; let looks = 0;
    const page = (kind) => waitFor(() => { const title = q('.dm-center .dm-view-title .dm-truncate'); return title && title.textContent === ds[kind].name && q('.dm-toolrow dm-view-bar') && !q('.dm-toolrow [waiting]'); }, 60000, 'the page of ' + kind);
    const step = async (what, fn) => {
      const got = await watched([], fn); looks += got.seen.length; if (!got.now) wrong.push(`${what}: no tools at the end`);
      // The one before, then none, then the one that comes: each at most once and in that order.
      const order = [got.before, '', got.now]; let at = 0; const ok = got.seen.every((x) => { while (at < 3 && order[at] !== x) at++; return at < 3; });
      if (!ok) { wrong.push(`${what}: ${got.seen.join('  =>  ')}`); console.log('DATASPATIUM-LOG: half a row, ' + wrong[wrong.length - 1]); }
    };
    shell.store.set({ selectedId: ds.table.id }); await page('table');
    for (const kind of ['model', 'table', 'map', 'layer', 'model', 'plan', 'document', 'graph', 'model', 'document', 'map', 'plan', 'graph', 'table']) await step('Bearbeta, ' + kind, async () => { shell.store.set({ selectedId: ds[kind].id }); await page(kind); });
    // Another mode with the same dataset: Hantera has the dataset's page, Rita and Bearbeta its view.
    for (const kind of ['model', 'plan', 'layer']) {
      shell.store.set({ selectedId: ds[kind].id }); await page(kind);
      for (const mode of ['hantera', 'rita', 'bearbeta', 'rita', 'hantera', 'bearbeta']) await step(`${kind}, ${mode}`, async () => { await shell.activate(mode); if (mode === 'hantera') await waitFor(() => q(`[data-dataset-page="${ds[kind].id}"] .dm-card`), 20000, 'its page in Hantera'); else await page(kind); });
    }
    assert.deepEqual(wrong, [], 'never half a row: ' + wrong.join('\n'));
    return looks + ' looks of the row';
  }), 300000);
})();

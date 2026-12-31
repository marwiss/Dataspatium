// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the defects found when the app was used through its buttons: the 3D view keeps its picture from Förhandsvisa through
 * Godkänn (P-41), the steps of Ändringar are drawn in 3D before a preview, which comes by itself where it is quick and never starts
 * Python (P-40), what is marked is marked again in a new drawing and shows above the colours (P-43), a label's unit stays with its
 * word (P-42), and the tools go into Fler alternativ before the menus (P-45). The sheet over the tool row (P-284) is in pane-heads.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixtures = D.require('tests/fixtures/ifc');
  const datasets = D.require('data/datasets');
  const model = D.require('data/model');
  const { bridge } = D.require('data/python-bridge');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  let ds = null;
  async function house() {
    if (!ds) ds = await D.require('io/import').run(fixtures.ifcFile({ walls: 3 }), { format: 'model' }, null, 'Gränssnittshus');
    return ds;
  }
  const idOf = async (name) => Number((await model.rowsOf(ds.id, `select id from data where namn = '${name}'`))[0].id);
  /** The model's 3D view on the page, beside its inspector. @param {(view: any, center: HTMLElement, right: HTMLElement, draw: () => Promise<any>, shell: any) => any} fn */
  async function withView(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute; left:-10000px; width:1000px; height:800px;';
    const center = document.createElement('div'); center.style.height = '700px';
    const right = document.createElement('div');
    host.append(center, right);
    document.body.append(root, host);
    let view = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      view = D.require('ui/bearbeta/model-view').create(shell.ctx, { onTable() {} });
      const draw = () => view.render(shell.store.get().datasets.find((d) => d.id === ds.id), { center, right });
      await draw();
      return await fn(view, center, right, draw, shell);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      if (view) view.destroy();
      host.remove(); root.remove();
    }
  }
  const press = (root, sel) => /** @type {HTMLElement} */ (root.querySelector(sel + ' button')).click();
  const wall = (y) => ({ storey: 'Plan 1', start: [0, y], end: [4, y], thickness: 0.2, height: 3, name: 'Vägg ' + y });

  test('gui fixes: a mesh given another axis up is shown whole again (G461)', async (assert) => {
    const before = ds;
    ds = await D.require('io/import').run(new File(['o Skiva\nv 0 0 0\nv 4 0 0\nv 4 3 0\nv 0 3 0\nv 0 0 1\nf 1 2 3 4\nf 1 2 5\n'], 'skiva.obj'), {}, null, 'Skivan');
    try {
      await withView(async (view, _center, _right, draw, shell) => {
        await waitFor(() => view.handle && view.handle.wholeSeen(), 20000, 'the mesh, whole'); const first = view.handle;
        await D.require('io/importers/mesh').turnUp(ds.id, 'z');
        await waitFor(() => shell.store.get().datasets.find((d) => d.id === ds.id).model.up === 'z', 10000, 'the list says so'); await draw();
        await waitFor(() => view.handle && view.handle !== first, 20000, 'drawn anew');
        const now = view.handle.view().position.map((v) => Math.round(v * 1000));
        view.handle.fit(); assert.deepEqual(now, view.handle.view().position.map((v) => Math.round(v * 1000)), 'stood where the whole of it is seen');
      });
    } finally { await datasets.remove(ds.id).catch(() => {}); ds = before; }
  }, 60000);

  test('gui fixes: a step shows in 3D before the preview, and a picture stays in the view from Förhandsvisa through Godkänn (P-40, P-41)', async (assert) => {
    await house();
    const wt = D.require('ai/write-tools'); const drafts = D.require('data/model-drafts');
    const cs = wt.create(ds.id);
    for (const [tool, args] of /** @type {Array<[string, any]>} */ ([['create_wall', wall(8)], ['delete_elements', { ids: [await idOf('Vägg 1.1')], confirm: true }]])) { const out = wt.call(cs, tool, args); assert.ok(!out.error, String(out.error || '')); }
    drafts.keeper(ds.id).keep(cs, 'change');
    await drafts.open(ds.id);
    const real = bridge.runIfcChangeset; const state = bridge.state; let calls = 0;
    const text = fixtures.ifcText({ walls: 4 }); const next = new TextEncoder().encode(text); const changed = Number((/#(\d+)=IFCWALL\w*\([^\n]*Vägg 1\.2/.exec(text) || [])[1]);
    const fetching = () => { const e = document.querySelector('[data-ai-fetching]'); return e ? e.textContent : null; }; const told = /** @type {any[]} */ ([]);
    bridge.runIfcChangeset = async (changes) => { calls++; await wait(150); const dl = D.downloads.begin({ name: 'pyodide', label: 'Python', total: 20e6 }); dl.update(5e6); told.push(fetching()); dl.done(); told.push(fetching()); return { bytes: next, info: { elements: 9, entities: 1, file: 'hus.ifc', operations: changes.length, created: [], changed: [{ id: changed, ifc_class: 'IfcWall' }], deleted: [], findings: [], errors: 0 }, log: [] }; };
    try {
      await withView(async (view, center, right, draw, shell) => {
        const colored = () => Number(center.querySelector('.dm-model-host canvas').getAttribute('data-model-colored') || 0);
        await waitFor(() => center.querySelector('canvas[data-model-draft]'), 20000, 'the steps in 3D');
        assert.ok(Number(center.querySelector('canvas[data-model-draft]').getAttribute('data-model-draft')) >= 7, 'the wall\'s edges and the wall to be removed');
        assert.deepEqual([calls, bridge.state], [0, state], 'nothing run and Python not started');
        const before = view.handle.view().position.slice();
        let empty = 0; let frames = 0; let going = true;
        const look = () => { if (!going) return; frames++; if (!center.querySelector('.dm-model-host canvas')) empty++; };
        const watch = () => { look(); if (going) setTimeout(watch, 5); };
        watch();
        // The page changed is looked at as it is changed too: an empty view stands for a turn, which a timer meets only now and then.
        const changes = new MutationObserver(look); changes.observe(center, { childList: true, subtree: true });
        press(right, '[data-ai-preview]');
        const approve = () => /** @type {any} */ (right.querySelector('[data-ai-approve]'));
        await waitFor(() => approve() && !approve().disabled && view.handle, 20000, 'the preview');
        assert.ok(!center.querySelector('canvas[data-model-draft]'), 'no marks beside the preview, which has the steps');
        assert.ok(colored() > 0, 'the wall changed has the colour of a change in the preview');
        const F = D.require('ui/i18n').formatBytes; assert.ok(told[0].includes('Python') && told[0].includes(F(5e6)) && told[0].includes(F(20e6)) && !String(told[1]).includes('Python'), 'what is fetched and how far, while it is (P-2376): ' + JSON.stringify(told));
        // Over http a file of the app itself can be on its way at the same time, and is told too until it has come.
        await waitFor(() => fetching() === null, 5000, 'nothing is told once all has come');
        assert.ok(!center.querySelector('.dm-model-still'), 'the picture before is gone once the new one is drawn');
        const handed = () => center.querySelector('.dm-model-host canvas').hasAttribute('data-model-handed'); assert.ok(handed(), 'the preview is drawn with what the graphics card had (viz/model-handed)');
        const previewed = view.handle; const listed = () => shell.store.get().datasets.find((d) => d.id === ds.id).updatedAt; const was = listed(); press(right, '[data-ai-approve]');
        // The change set removes a wall, which is asked first.
        const ask = await waitFor(() => document.querySelector('dialog[open] dm-button[variant="danger"] button'), 5000, 'the question');
        /** @type {HTMLElement} */ (ask).click();
        await waitFor(async () => new TextDecoder().decode((await model.original(ds.id)).bytes).includes('Vägg 1.4'), 20000, 'the approval');
        // The preview's drawing stands until the mode draws the new version, as here: that drawing is waited for, not the preview's (P-2174).
        await waitFor(() => listed() !== was, 10000, 'the list says so'); await draw();
        await waitFor(() => view.handle && view.handle !== previewed && !center.querySelector('.dm-model-still, .dm-model-loading'), 20000, 'the new version drawn');
        assert.ok(handed(), 'and so is the approved version');
        going = false; changes.disconnect();
        await wait(300); assert.equal(colored(), 0, 'the colours of the changes go with the approval');
        assert.ok(frames > 5 && empty === 0, `never an empty view: ${empty} of ${frames}`);
        const after = view.handle.view().position;
        assert.ok(before.every((v, i) => Math.abs(v - after[i]) < 0.5), 'the camera stays: ' + before.map((v) => v.toFixed(1)) + ' → ' + after.map((v) => v.toFixed(1)));
      });
    } finally { bridge.runIfcChangeset = real; bridge.state = state; }
    return 'ok';
  }, 90000);

  test('gui fixes: a step is previewed by itself only after the person\'s own Förhandsvisa, with Python running, a small file and no step half made (P-40)', async (assert) => {
    await house();
    const real = bridge.runIfcChangeset; const state = bridge.state;
    const calls = []; const shown = [];
    let may = /** @type {any} */ ('now');
    const bytes = (await model.original(ds.id)).bytes;
    bridge.runIfcChangeset = async (changes, _b, opts) => { calls.push([changes.length, !!opts && opts.ask]); return { bytes, info: { elements: 1, entities: 1, file: 'x', operations: changes.length, created: [], changed: [], deleted: [], findings: [], errors: 0 }, log: [] }; };
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: ds.id, mode: 'change', preview: (p) => { shown.push(p); }, auto: () => may });
    document.body.appendChild(panel.el);
    try {
      bridge.state = 'idle';
      assert.ok(!panel.add('create_wall', wall(10)).error);
      await wait(500);
      assert.equal(calls.length, 0, 'Python does not run: nothing by itself');
      bridge.state = 'ready';
      await panel.preview();
      assert.equal(calls.length, 1, 'the person\'s own');
      panel.add('create_wall', wall(11));
      assert.ok(panel.state.changeset.ops.length === 2);
      await waitFor(() => calls.length === 2 && panel.state.preview, 5000, 'the preview by itself');
      assert.deepEqual(calls[1], [2, false], 'both steps, and nothing asked');
      assert.ok(!shown.includes(null), 'the preview before stays meanwhile');
      may = 'wait';
      panel.add('create_wall', wall(12));
      await wait(600);
      assert.equal(calls.length, 2, 'waits while a step is half made');
      panel.add('create_wall', wall(13));
      may = 'now';
      await waitFor(() => calls.length === 3 && panel.state.preview, 5000, 'then one preview');
      await wait(400);
      assert.deepEqual(calls[2], [4, false], 'of all the steps, once');
      may = '';
      panel.add('create_wall', wall(14));
      await wait(500);
      assert.equal(calls.length, 3, 'not in the other views');
      assert.equal(shown[shown.length - 1], null, 'where the preview goes');
      // A large model that Python has open is tried by itself, and one it would have to read first is not (B-437).
      const original = model.original; const open = bridge.modelsOpen; const before = calls.length; const big = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: ds.id, mode: 'change', preview: () => {}, auto: () => 'now' });
      try {
        model.original = async (/** @type {string} */ id) => { const got = await original(id); return Object.assign({}, got, { bytes: { length: 30e6 } }); };
        big.add('create_wall', wall(20)); await big.preview(); bridge.modelsOpen = false; big.add('create_wall', wall(21)); await wait(600); assert.equal(calls.length, before + 1, 'not one to be read first'); assert.ok(!big.state.preview);
        bridge.modelsOpen = true; big.add('create_wall', wall(22)); await waitFor(() => calls.length === before + 2 && big.state.preview, 5000, 'one that is open');
      } finally { model.original = original; bridge.modelsOpen = open; big.destroy(); calls.length = before; }
      // A step taken while Python is not running leaves the button.
      may = 'now'; bridge.state = 'idle';
      panel.add('create_wall', wall(15));
      await wait(500);
      assert.equal(calls.length, 3, 'never started by itself');
    } finally { bridge.runIfcChangeset = real; bridge.state = state; panel.destroy(); panel.el.remove(); }
    return 'ok';
  }, 60000);

  test('gui fixes: the marks of a step are its body\'s edges on its storey, and what it changes or removes (P-40)', async (assert) => {
    const { marksOf } = D.require('viz/model-draft');
    const frame = (name) => (name === 'Plan 2' ? { origin: [0, 0, 3], angle: 0 } : { origin: [0, 0, 0], angle: 0 });
    const got = marksOf([Object.assign({ tool: 'create_wall' }, wall(0), { storey: 'Plan 2' })], frame);
    const zs = got.lines.flat().map((p) => p[2]);
    assert.deepEqual([Math.min(...zs), Math.max(...zs)], [3, 6], 'from the storey to the wall\'s height');
    assert.equal(got.lines.length, 6, 'two rings and four uprights');
    const slab = marksOf([{ tool: 'create_slab', storey: 'Plan 1', outline: [[0, 0], [4, 0], [4, 3], [0, 3]], thickness: 0.2 }], frame);
    assert.ok(Math.abs(Math.min(...slab.lines.flat().map((p) => p[2])) + 0.2) < 1e-9, 'a slab goes down from its level');
    const marks = marksOf([{ tool: 'transform_elements', ids: [5, 'new-1', 7] }, { tool: 'delete_elements', ids: ['7'] }], frame);
    assert.deepEqual([marks.changed, marks.removed], [[5], [7]], 'the model\'s own elements; removed goes before changed');
    assert.deepEqual(marksOf([], frame), { lines: [], points: [], changed: [], removed: [] });
    return 'ok';
  });

  test('gui fixes: a new drawing marks everything marked, and the choice shows above the colours (P-43)', async (assert) => {
    await house();
    const draw = D.require('viz/model-draw'); const real = draw.render; const asked = [];
    const ids = [await idOf('Vägg 1.1'), await idOf('Vägg 1.2')];
    draw.render = (host, def, cb) => { asked.push(def.selected); return real(host, def, cb); };
    try {
      await withView(async (view, center, right, again) => {
        view.state.picked = ids.slice(); view.state.selected = ids[1];
        await again();
        assert.deepEqual(asked[asked.length - 1], ids, 'both, not the last alone');
        // The list of the marked says a name read again, not the one before an approved step (P-47).
        view.state.names.set(ids[0], 'IfcWall · Förr');
        await again();
        await waitFor(() => right.textContent.includes('Vägg 1.1'), 10000, 'the names');
        assert.ok(!right.textContent.includes('Förr'), 'read again');
        const hd = view.handle;
        hd.select([]);
        hd.setColors([{ color: '#00aa00', ids }]);
        const pixels = () => { const c = hd.still(); return c.getContext('2d').getImageData(0, 0, c.width, c.height).data; };
        const green = pixels();
        hd.select(ids);
        const chosen = pixels();
        const isGreen = (a, i) => a[i + 1] > a[i] + 20 && a[i + 1] > a[i + 2] + 20;
        let was = 0; let left = 0;
        for (let i = 0; i < green.length; i += 4) if (isGreen(green, i)) { was++; if (isGreen(chosen, i)) left++; }
        assert.ok(was > 50, 'the colour is drawn: ' + was);
        assert.ok(left < was * 0.1, `the choice covers the colour: ${left} of ${was} pixels still green`);
      });
    } finally { draw.render = real; }
    return 'ok';
  }, 60000);

  test('gui fixes: a label\'s unit keeps to its word, and Mät has a symbol of its own (P-42, P-285)', async (assert) => {
    const { h } = D.require('ui/base'); D.require('ui/components');
    const box = document.createElement('div');
    document.body.appendChild(box);
    try {
      const unit = (label, tag = 'dm-input') => { const el = /** @type {any} */ (h(tag, { label, inline: '' })); box.appendChild(el); const u = el.querySelector('label .dm-label-unit'); return [el.querySelector('label').textContent, u ? u.textContent : null, u ? getComputedStyle(u).whiteSpace : null]; };
      assert.deepEqual(unit('Bredd (m)'), ['Bredd (m)', 'Bredd (m)', 'nowrap']);
      assert.deepEqual(unit('Största avstånd (m)', 'dm-select').slice(0, 2), ['Största avstånd (m)', 'avstånd (m)']);
      assert.deepEqual(unit('Namn'), ['Namn', null, null]);
      // A long IFC name wraps between its words instead of lying over its value.
      const kv = /** @type {any} */ (h('dm-kv')); kv.style.width = '190px'; box.appendChild(kv);
      kv.items = [{ label: 'GrossFootPrintArea', value: '2,462 m²' }];
      const dt = kv.querySelector('dt');
      assert.equal(dt.textContent, 'GrossFootPrintArea', 'its text as it was');
      assert.ok(dt.scrollWidth <= dt.clientWidth, `inside its column: ${dt.scrollWidth} of ${dt.clientWidth}`);
    } finally { box.remove(); }
    await house();
    await withView(async (view, center) => {
      const root = center.closest('body');
      const icon = (sel) => { const el = root.querySelector(sel); return el && el.getAttribute('icon'); };
      await waitFor(() => icon('[data-model-tool="measure"]'), 10000, 'Mät');
      const measure = icon('[data-model-tool="measure"]');
      assert.ok(icon('[data-view-tool="fit"]') && measure !== icon('[data-view-tool="fit"]'), `Mät ${measure}, Anpassa ${icon('[data-view-tool="fit"]')}`);
    });
    return 'ok';
  }, 60000);

  test('gui fixes: Vy is a menu that stays open while its arrows are pressed, and Fler alternativ has the ways to measure, to move the view and to mark under headings (F878 a)', async (assert) => {
    const viewBar = D.require('ui/view-bar'); const menu = D.require('ui/menu'); const t = D.t; const box = document.createElement('div'); box.style.cssText = 'position:absolute; left:0; top:0; width:1300px;'; document.body.appendChild(box);
    const calls = /** @type {string[]} */ ([]); const actions = Object.fromEntries(['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit', 'rotate', 'rotateBack', 'select', 'selectBox', 'selectMany', 'deselect'].map((id) => [id, () => { calls.push(id); }]));
    const own = (/** @type {string} */ x, /** @type {string|null} */ part) => viewBar.tool({ label: x, icon: 'plus', fold: true, 'data-bar-part': part, onClick: () => {} }); const at = (/** @type {string[]} */ ids) => ids.map((x) => t('viewbar.' + x));
    const long = () => { const el = /** @type {any} */ (D.require('ui/base').h('dm-menu-button', { label: 'Fästning', icon: 'magnet', 'icon-only': true, size: 'sm', 'data-bar-overflow': '', 'data-bar-last': '' })); el.items = [{ label: 'Ändpunkt' }, { label: 'Mittpunkt' }]; return el; };
    const make = (/** @type {boolean} */ gather) => viewBar.create({ gather, actions, lead: [own('Mät', 'measure'), own('Måttsätt', 'measure'), long(), own('Ångra', null)], trail: [] });
    const press = (/** @type {string} */ k) => /** @type {Element} */ (document.activeElement).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
    try {
      const bar = make(true); box.appendChild(bar); await wait(50);
      const vy = /** @type {any} */ (bar.querySelector('[data-view-tool="viewMenu"]')); assert.ok(vy && !bar.querySelector('[data-view-tool="panLeft"], [data-view-tool="rotate"]'), 'the arrows and the two that turn are in Vy');
      assert.ok(['zoomIn', 'zoomOut', 'fit', 'select', 'selectBox', 'selectMany', 'deselect'].every((x) => { const b = bar.querySelector(`[data-view-tool="${x}"]`); return b && !b.hidden; }), 'the others stand in the row');
      vy.btn.focus(); press('ArrowDown'); const open = menu.current(); assert.ok(open, 'the keyboard opens it'); const items = /** @type {HTMLElement[]} */ (Array.from(open.el.querySelectorAll('.dm-menu-item')));
      assert.deepEqual(items.map((x) => x.getAttribute('aria-label')), at(['panLeft', 'panRight', 'panUp', 'panDown', 'rotate', 'rotateBack'])); assert.ok(items.every((x) => (x.getAttribute('data-tip') || '').startsWith(x.getAttribute('aria-label') || '-')), 'each with its tip');
      if (matchMedia('(any-pointer: coarse), (max-width: 1099px)').matches) assert.ok(items.every((x) => x.getBoundingClientRect().height >= 43.5), 'high enough for a finger');
      items[1].click(); items[1].click(); items[4].click(); assert.ok(menu.current() === open, 'still open'); press('Enter'); assert.deepEqual(calls, ['panRight', 'panRight', 'rotate', 'panLeft'], 'every press does its work, with Enter too');
      press('Escape'); assert.ok(!menu.current() && vy.contains(document.activeElement), 'Escape closes it and gives the button the focus back');
      const said = [t('viewbar.part.measure'), t('viewbar.part.view'), t('viewbar.part.choose')].map((x) => '# ' + x);
      const folded = (/** @type {any} */ el) => { box.style.width = '60px'; el.fitSides(); const list = el.querySelector('[data-view-bar-more]').items(); assert.ok(list.every((/** @type {any} */ x) => !x.stay)); return list.map((/** @type {any} */ x) => (x.separator ? '# ' : '') + x.label); };
      const want = (/** @type {string[]} */ moves) => [said[0], 'Mät', 'Måttsätt', said[2], ...at(['select', 'selectBox', 'selectMany', 'deselect']), said[1], ...at(moves), '# ', 'Ångra', '# ', 'Ändpunkt', 'Mittpunkt'];
      assert.deepEqual(folded(bar), want(['panLeft', 'panRight', 'panUp', 'panDown', 'rotate', 'rotateBack', 'zoomIn', 'zoomOut', 'fit']), 'one press on Fler alternativ and one on the tool');
      bar.remove(); box.style.width = '1300px'; const other = make(false); box.appendChild(other); await wait(50); assert.ok(!other.querySelector('[data-view-tool="viewMenu"]') && other.querySelector('[data-view-tool="panLeft"]'), 'another view keeps its arrows');
      assert.deepEqual(folded(other), want(['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit', 'rotate', 'rotateBack']));
    } finally { const m = menu.current(); if (m) m.close(false); box.remove(); }
    return 'ok';
  });

  test('gui fixes: the tools go into Fler alternativ before the menus, which go last (P-45)', async (assert) => {
    const { h } = D.require('ui/base');
    const viewBar = D.require('ui/view-bar');
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute; left:-10000px; top:0; width:1200px;';
    document.body.appendChild(box);
    try {
      const tools = ['a', 'b', 'c', 'd', 'e', 'f'].map((x) => viewBar.tool({ label: x, icon: 'plus', fold: true, 'data-t': x, onClick: () => {} }));
      const storey = /** @type {any} */ (h('dm-menu-button', { label: 'Plan 1', icon: 'layers', size: 'sm', 'data-bar-overflow': '', 'data-t': 'storey' }));
      storey.items = [];
      const bar = viewBar.create({ actions: { select: () => {}, fit: () => {}, zoomIn: () => {} }, lead: tools.slice(0, 2).concat([storey], tools.slice(2)), trail: [] });
      box.appendChild(bar);
      await wait(50);
      const hidden = () => tools.concat([storey]).filter((x) => x.hidden).map((x) => x.getAttribute('data-t'));
      assert.deepEqual(hidden(), [], 'room for all');
      let seen = 0;
      for (let w = 600; w >= 160; w -= 20) {
        box.style.width = w + 'px'; bar.fitSides();
        const gone = hidden();
        if (gone.includes('storey')) assert.equal(gone.length, 7, w + ' px: the storey menu only after every tool: ' + gone);
        else if (gone.length) seen++;
      }
      assert.ok(seen > 1, 'the tools alone fold first');
    } finally { box.remove(); }
    return 'ok';
  });

  test('gui fixes: a toast stands over the fields and lines at the foot of a view, and back at the edge without them (P-42)', async (assert) => {
    const { toast } = D.require('ui/overlays');
    const foot = document.createElement('div');
    foot.style.cssText = 'position:fixed; left:0; right:0; bottom:60px; height:120px;';
    document.body.appendChild(foot);
    const el = toast.show('Prov', { timeout: 0 });
    try {
      const free = el.getBoundingClientRect().bottom;
      toast.above(foot);
      await waitFor(() => el.getBoundingClientRect().bottom <= foot.getBoundingClientRect().top, 3000, 'over the fields');
      // A foot whose fields are scrolled moves the message no higher: it left the window's top before.
      const at = el.getBoundingClientRect().top; const long = document.createElement('div'); long.style.height = '3000px'; foot.style.overflow = 'auto'; foot.appendChild(long); foot.scrollTop = 2000;
      assert.ok(foot.scrollTop > 1000, 'the foot is scrolled'); const other = toast.show('Prov 2', { timeout: 0 });
      try { assert.ok(other.getBoundingClientRect().bottom <= foot.getBoundingClientRect().top && el.getBoundingClientRect().top >= 0 && at - el.getBoundingClientRect().top < 200, `${el.getBoundingClientRect().top} ${at}`); } finally { other.remove(); }
      foot.hidden = true; foot.style.display = 'none';
      await waitFor(() => Math.abs(el.getBoundingClientRect().bottom - free) < 1, 3000, 'back at the edge');
    } finally { el.remove(); foot.remove(); }
    return 'ok';
  });

  test('gui fixes: the plan stands still when the model is drawn anew after a save, also when its box has another size (B-168)', async (assert) => {
    await house();
    await withView(async (view, center, _right, draw) => {
      const plan = () => { const el = /** @type {any} */ (center.querySelector('[data-model-plan] .dm-model-plan-map')); return el && el._dmStorey; };
      await waitFor(() => view.handle, 20000, 'the model'); view.setView('2d');
      const first = await waitFor(plan, 20000, 'the plan'); const v = first.map.getView();
      assert.ok(first.drawnIds().length > 0, 'the storey has its walls');
      v.setCenter([v.getCenter()[0] + 1.5, v.getCenter()[1] - 0.7]); v.setResolution(v.getResolution() * 1.3);
      // What stands still is the drawing on the screen, not the view's middle: the plan's own rows (the drawings under it) come a moment after the plan, before
      // or after it is read here, and the middle goes with half of such a row (viz/ol-storey settle). Where a point of the storey is on the page, and its size:
      const point = v.getCenter().slice();
      const spot = (p) => { p.left(); const w = p.map.getView(); const box = p.map.getTargetElement().getBoundingClientRect(); const [x, y] = w.getCenter(); const k = w.getResolution(); return { x: box.left + box.width / 2 + (point[0] - x) / k, y: box.top + box.height / 2 - (point[1] - y) / k, k, middle: y, high: box.height }; };
      center.style.height = '520px';
      let last = first; const was = spot(first);
      for (let i = 1; i <= 6; i++) {
        await draw(); const next = await waitFor(() => plan() && plan() !== last && plan(), 20000, 'the plan drawn anew'); last = next;
        // Read once the plan has been drawn, when a fit would have been made too.
        await wait(100); const now = spot(next);
        assert.ok(Math.abs(now.x - was.x) < 1 && Math.abs(now.y - was.y) < 1 && Math.abs(now.k - was.k) < 1e-6, `drawn anew ${i}: ${JSON.stringify(was)} → ${JSON.stringify(now)}`);
      }
    });
    return 'ok';
  }, 60000);

  test('gui fixes: a filter says that it is on, with a way out of it, and the detail level chosen stands in a new drawing (G575, G583)', async (assert) => {
    await house();
    await withView(async (view, center, right, draw) => {
      await waitFor(() => view.handle, 20000, 'the model'); const note = () => center.querySelector('[data-model-filtered]'); const counted = () => Array.from(right.querySelectorAll('dm-collapsible[count]')).map((x) => x.getAttribute('count'));
      assert.ok(!note(), 'nothing said without a filter');
      view.state.filter.search = 'Vägg 1.1'; view.state.filter.typ = 'IfcWall'; view.state.detail = 'coarse'; const before = view.handle; await draw(); await waitFor(() => view.handle && view.handle !== before, 20000, 'drawn anew');
      assert.equal(note() && note().getAttribute('data-model-filtered'), '2', 'two choices, in the view'); assert.ok(counted().includes('2'), 'and in the heading: ' + counted().join());
      const level = view.handle.detail(); assert.ok(level === 'coarse' || level === null, 'the detail level: ' + level);
      press(center, '[data-model-filter-clear]'); await waitFor(() => !note(), 5000, 'the note gone'); assert.deepEqual([view.state.filter.search, view.state.filter.typ], ['', ''], 'the filter empty');
    });
    return 'ok';
  }, 60000);

  test('gui fixes: a preview whose steps lie outside the picture brings all into it, and one that shows some leaves the camera (G563)', async (assert) => {
    await house(); const id = await idOf('Vägg 1.1'); const text = fixtures.ifcText({ walls: 3 }); const bytes = new TextEncoder().encode(text); const made = Number((/#(\d+)=IFCWALL\w*\([^\n]*Vägg 1\.1/.exec(text) || [])[1]);
    await withView(async (view, _center, _right, draw) => {
      const shown = async () => { const before = view.handle; await draw(); await waitFor(() => view.handle && view.handle !== before, 20000, 'drawn anew'); return view.handle; };
      await waitFor(() => view.handle, 20000, 'the model'); assert.ok(view.handle.anySeen([id]), 'the wall is seen from the start');
      const at = view.handle.view(); view.state.preview = { bytes, steps: 1, report: { created: [{ id: made, ifc_class: 'IfcWall' }] } };
      const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 0.001); assert.ok(near((await shown()).view().position, at.position), 'the camera stands when the new wall is seen');
      view.handle.setViewpoint({ perspective_camera: { camera_view_point: { x: 0, y: -40, z: 2 }, camera_direction: { x: 0, y: -1, z: 0 }, camera_up_vector: { x: 0, y: 0, z: 1 }, field_of_view: 60 } });
      assert.ok(!view.handle.anySeen([made]), 'looking away from it'); assert.ok((await shown()).anySeen([made]), 'and it is brought into the picture'); view.state.preview = null;
    });
    return 'ok';
  }, 90000);

  test('gui fixes: Färga efter system leaves what is in no system see-through, and all is as before without it (G576)', async (assert) => {
    const before = ds; const systems = D.require('tests/fixtures/systems'); ds = await D.require('io/import').run(new File([systems.text()], 'system.ifc'), { format: 'model' }, null, 'Systemhuset');
    try {
      await withView(async (view, _center, _right, draw) => {
        await waitFor(() => view.handle, 20000, 'the model'); const shown = () => Array.from(view.handle.shownIds(), Number).sort((a, b) => a - b); const all = shown(); const inOne = systems.PARTS.map((p) => p[0]).filter((x) => x !== 98006);
        assert.ok(all.length > inOne.length, 'the house and its pipes: ' + all.length);
        view.state.colorBy = 'system'; await draw(); await waitFor(() => view.handle && shown().length === inOne.length, 20000, 'the systems alone, now ' + (view.handle ? shown().length : 0)); assert.deepEqual(shown(), inOne);
        view.state.colorBy = ''; await draw(); await waitFor(() => view.handle && shown().length === all.length, 20000, 'all again');
      });
    } finally { await datasets.remove(ds.id).catch(() => {}); ds = before; }
    return 'ok';
  }, 90000);

  test('gui fixes: Återställ of a version says how many steps are not approved (G564)', async (assert) => {
    await house(); const wt = await D.ensure(['ai', 'bearbeta'], () => D.require('ai/write-tools')); const drafts = D.require('data/model-drafts'); const overlays = D.require('ui/overlays'); const { t } = D.require('ui/i18n');
    const v = await datasets.snapshot(ds.id, 'Före'); const cs = wt.create(ds.id); for (const y of [12, 14]) { const out = wt.call(cs, 'create_wall', wall(y)); assert.ok(!out.error, String(out.error || '')); }
    const keeper = drafts.keeper(ds.id); keeper.keep(cs, 'change'); const kept = await drafts.open(ds.id); const n = [kept.current, ...kept.waiting].reduce((sum, d) => sum + (d ? d.ops.length : 0), 0); assert.ok(n >= 2, 'the steps kept: ' + n);
    const real = overlays.dialog.confirm; const asked = []; overlays.dialog.confirm = async (text) => { asked.push(text); return false; };
    try {
      await withView(async () => {
        const opened = D.require('ui/dialogs').versionsDialog({ datasetId: ds.id, columns: [], onApplied() {} });
        const button = () => Array.from(document.querySelectorAll('dialog[open] dm-button')).find((b) => b.textContent.trim() === t('versions.restore'));
        /** @type {any} */ (await waitFor(button, 5000, 'the version')).querySelector('button').click(); await waitFor(() => asked.length, 5000, 'the question');
        assert.equal(asked[0], t('versions.restore.confirm', { label: v.label }) + ' ' + t('versions.restore.steps', { n }));
        for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); await Promise.race([opened, wait(200)]);
      });
    } finally { overlays.dialog.confirm = real; keeper.keep(null); }
    return 'ok';
  }, 60000);

  test('gui fixes: cleanup', async () => { await datasets.flushSaves(); if (ds) await datasets.remove(ds.id); });
})();

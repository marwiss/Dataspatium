// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for dm-view-bar (ui/view-bar, F146): only the buttons a view has callbacks for, each with its tip and key, the keys in the
 * view and in the bar (not in a field), the choice tools pressed as the view says, and Avmarkera off with nothing chosen; the bar
 * under the graph view (Cytoscape with the rectangle, sigma without) and under the 3D model, each moving its view.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const viewBar = D.require('ui/view-bar');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (el, k, extra = {}) => el.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key: k, bubbles: true, cancelable: true }, extra)));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  /** The tools of the view itself: Ångra and Gör om, or the menu they are in where the window is narrow, are left out. */
  const viewTools = (bar) => toolsOf(bar).filter((id) => !['undo', 'redo', 'editMenu'].includes(id));
  const toolsOf = (bar) => Array.from(bar.querySelectorAll('[data-view-tool]')).map((b) => b.getAttribute('data-view-tool'));
  const press = (bar, id) => /** @type {HTMLElement} */ (bar.querySelector(`[data-view-tool="${id}"] button`)).click();
  const clearOff = (bar) => !!(/** @type {any} */ (bar.querySelector('[data-view-tool="deselect"]')).disabled);
  /** A bar that has its tools, under `sel` in the root. */
  const barIn = (root, sel) => waitFor(() => { const b = root.querySelector(sel); return b && b.querySelector('[data-view-tool]:not([waiting])') ? b : null; }, 20000, 'the bar ' + sel);
  /** The app in a box on the page; the callback gets the shell and the box. */
  async function withApp(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      return await fn(shell, root);
    } finally { root.remove(); }
  }

  test('view bar: only the view\'s buttons, with tips and keys, the keys in the view, the tools pressed as the view says', async (assert) => {
    const calls = [];
    const st = { mode: '', chosen: 0 };
    const act = (id) => () => { calls.push(id); };
    const target = document.createElement('div'); target.tabIndex = 0;
    const field = document.createElement('input');
    target.appendChild(field);
    const bar = viewBar.create({ actions: { panLeft: act('panLeft'), panRight: act('panRight'), zoomIn: act('zoomIn'), zoomOut: act('zoomOut'), fit: act('fit'), select: () => { st.mode = 'select'; }, selectBox: () => { st.mode = 'box'; }, deselect: () => { st.chosen = 0; calls.push('deselect'); } }, target, state: () => st });
    document.body.append(target, bar);
    try {
      const tools = Array.from(bar.querySelectorAll('[data-view-tool]')).map((b) => b.getAttribute('data-view-tool'));
      assert.deepEqual(tools, ['panLeft', 'panRight', 'zoomIn', 'zoomOut', 'fit', 'select', 'selectBox', 'deselect'], 'only the buttons the view supports, in order');
      assert.equal(bar.getAttribute('role'), 'toolbar');
      const tip = (id) => { const b = bar.querySelector(`[data-view-tool="${id}"] button`); return b ? b.getAttribute('data-tip') : ''; };
      assert.equal(tip('panLeft'), `${t('viewbar.panLeft')} (←)`, 'the tip names the key');
      assert.ok(Array.from(bar.querySelectorAll('button')).every((b) => b.getAttribute('aria-label')), 'every button has a name');
      const icons = Array.from(bar.querySelectorAll('[data-view-tool]')).map((b) => b.getAttribute('icon'));
      assert.deepEqual(icons, ['chevron-left', 'chevron-right', 'plus', 'minus', 'scan-line', 'mouse-pointer-2', 'square-dashed', 'x'], 'the icons of the app\'s set');
      assert.ok(icons.every((n) => D.assets.info(`lucide/icons/${n}.svg`)), 'every icon ships with the app');
      // Keys in the view.
      key(target, 'ArrowLeft'); key(target, '+'); key(target, 'f'); key(field, 'ArrowRight');
      await wait(20);
      assert.deepEqual(calls, ['panLeft', 'zoomIn', 'fit'], 'the keys in the view, not in a field: ' + calls.join(','));
      // The choice tools follow the view's state.
      const pressed = (id) => bar.querySelector(`[data-view-tool="${id}"] button`).getAttribute('aria-pressed');
      assert.ok(/** @type {any} */ (bar.querySelector('[data-view-tool="deselect"]')).disabled, 'Avmarkera off with nothing chosen');
      /** @type {HTMLElement} */ (bar.querySelector('[data-view-tool="selectBox"] button')).click();
      await wait(20);
      assert.equal(pressed('selectBox'), 'true'); assert.equal(pressed('select'), 'false');
      st.chosen = 2; bar.sync();
      assert.ok(!(/** @type {any} */ (bar.querySelector('[data-view-tool="deselect"]')).disabled), 'Avmarkera on with something chosen');
      key(target, 'Escape');
      await wait(20);
      assert.ok(calls.includes('deselect') && st.chosen === 0, 'Escape clears the choice');
      // A tool under way takes Esc before the choice does (G255).
      let left = 0; bar.letGo = () => { left++; return left === 1; }; st.chosen = 1; bar.sync(); const cleared = calls.length;
      key(target, 'Escape'); assert.deepEqual([left, calls.length], [1, cleared], 'the tool first');
      key(target, 'Escape'); assert.deepEqual([left, calls.length], [2, cleared + 1], 'then the choice'); bar.letGo = null;
      // A view with no callbacks has no bar.
      const none = viewBar.create({ actions: {} });
      document.body.appendChild(none);
      assert.ok(none.hidden, 'hidden without tools');
      none.remove();
    } finally { target.remove(); bar.remove(); }
  });

  test('view bar: a tool with a word of its own says it where there is room, and is a symbol before anything folds (the storey shown in 2D)', async (assert) => {
    const { h } = D.require('ui/base');
    const box = document.createElement('div'); box.style.cssText = 'position:absolute; left:0; top:0; width:900px;'; document.body.appendChild(box);
    const place = /** @type {any} */ (h('dm-menu-button', { label: 'Våning: Plan 1', icon: 'layers', 'icon-only': true, size: 'sm', variant: 'ghost', title: 'Våning: Plan 1', short: 'Plan 1', 'data-bar-overflow': '' }));
    const act = () => {}; const bar = viewBar.create({ actions: { panLeft: act, panRight: act, zoomIn: act, zoomOut: act, fit: act, select: act, deselect: act } });
    try {
      bar.lead = [place]; box.appendChild(bar); bar.fitSides();
      const btn = place.querySelector('button'); const word = place.querySelector('.dm-btn-label');
      assert.deepEqual([word.textContent, word.hidden, btn.getAttribute('aria-label'), btn.getAttribute('data-tip')], ['Plan 1', false, 'Våning: Plan 1', 'Våning: Plan 1'], 'the word on the button, the whole name read');
      const type = getComputedStyle(word); assert.ok(parseFloat(type.lineHeight) >= parseFloat(type.fontSize) * 1.3, 'the line is high enough for the dots over Ä and the tail of g, which the word cuts off outside it');
      const wide = bar.scrollWidth; const shown = () => Array.from(bar.querySelectorAll('[data-view-tool]')).filter((b) => !(/** @type {any} */ (b)).hidden).length; const all = shown();
      // Narrower by degrees: the word goes before the first tool does.
      let at = Math.min(wide, 900); while (!place.hasAttribute('icon-only') && at > 100) { at -= 10; box.style.width = at + 'px'; bar.fitSides(); }
      assert.ok(place.hasAttribute('icon-only') && word.hidden, 'a symbol'); assert.equal(shown(), all, 'with every tool still there');
      box.style.width = '900px'; bar.fitSides();
      assert.ok(!place.hasAttribute('icon-only') && !word.hidden, 'the word again when there is room');
    } finally { box.remove(); }
    return 'ok';
  });

  test('view bar: a key told to the page itself is taken as where the focus is, without a fault (P-2449)', async (assert) => {
    const calls = []; const faults = /** @type {string[]} */ ([]); const onError = (/** @type {ErrorEvent} */ e) => { faults.push(e.message); };
    const bar = viewBar.create({ actions: { fit: () => {}, deselect: () => { calls.push('deselect'); } }, state: () => ({ mode: '', chosen: 1 }) });
    const slot = document.createElement('div'); slot.className = 'dm-toolrow-slot'; const row = document.createElement('div'); row.className = 'dm-toolrow'; row.appendChild(slot); slot.appendChild(bar);
    const field = document.createElement('input'); document.body.append(row, field); window.addEventListener('error', onError);
    try {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      key(document, 'Escape'); assert.deepEqual([calls.length, faults], [1, []], 'with the focus nowhere the key is the view\'s');
      key(document.body, 'Escape'); assert.equal(calls.length, 2, 'as one on the page\'s body');
      field.focus(); key(document, 'Escape'); key(document, 'z', { ctrlKey: true }); assert.deepEqual([calls.length, faults], [2, []], 'a field that has the focus keeps it');
      // With a tool of the view's own to let go of, the same.
      bar.letGo = () => { calls.push('letGo'); return true; }; field.blur(); key(document, 'Escape'); assert.deepEqual([calls[2], faults], ['letGo', []]);
    } finally { window.removeEventListener('error', onError); row.remove(); field.remove(); }
    return 'ok';
  });

  test('view bar: the edit tools after Markera, pressed and off as the view says, Ctrl+Z and Delete, and the menu Redigera where narrow (B-129)', async (assert) => {
    const calls = [];
    const st = { mode: 'select', chosen: 1, pressed: ['drawArea'], off: ['redo', 'join'] };
    const act = (id) => () => { calls.push(id); };
    const ids = ['drawArea', 'drawLine', 'drawPoint', 'fromLayer', 'editVertices', 'moveShape', 'reshape', 'moveEdge', 'strip', 'placeLabel', 'split', 'hole', 'removeHoles', 'join', 'fill', 'remove', 'snap', 'trace', 'undo', 'redo'];
    const actions = { select: act('select'), deselect: act('deselect') };
    for (const id of ids) actions[id] = act(id);
    const target = document.createElement('div'); target.tabIndex = 0;
    const bar = viewBar.create({ actions, target, state: () => st, toolAttrs: { drawArea: { 'data-plan-draw': 'polygon', title: 'Klicka ut hörnen' } } });
    // Wide, whatever the window: the tools as buttons.
    bar._media = { matches: false, addEventListener() {}, removeEventListener() {} };
    document.body.append(target, bar);
    try {
      assert.deepEqual(toolsOf(bar), ['select', 'deselect'].concat(ids), 'the edit tools after the choice tools, in order');
      assert.equal(bar.querySelectorAll('.dm-view-bar-sep').length, 4, 'in groups of their own: draw, shape, snap, history');
      assert.ok(bar.querySelector('[data-view-tool="drawArea"][data-plan-draw="polygon"]'), 'the view\'s own attribute on the button');
      const tip = (id) => bar.querySelector(`[data-view-tool="${id}"] button`).getAttribute('data-tip');
      assert.equal(tip('drawArea'), `${t('viewbar.drawArea')} (O) – Klicka ut hörnen`, 'the view\'s tip after the name and key');
      assert.equal(tip('moveShape'), t('viewbar.moveShape'), 'a tool without a key: its name');
      const icons = ids.map((id) => bar.querySelector(`[data-view-tool="${id}"]`).getAttribute('icon'));
      assert.ok(icons.every((n) => D.assets.info(`lucide/icons/${n}.svg`)), 'every icon ships with the app: ' + icons.join(','));
      assert.equal(bar.querySelector('[data-view-tool="drawArea"] button').getAttribute('aria-pressed'), 'true', 'Rita område pressed');
      assert.ok(bar.querySelector('[data-view-tool="redo"]').disabled && !bar.querySelector('[data-view-tool="undo"]').disabled, 'Gör om off, Ångra on');
      // Keys: a letter alone, Ctrl+Z and Ctrl+Y (and Ctrl+Shift+Z), Delete; z alone and an off tool do nothing.
      key(target, 'l'); key(target, 't'); key(target, 'z'); key(target, 'z', { ctrlKey: true }); key(target, 'Delete'); key(target, 'y', { ctrlKey: true }); key(target, 'Z', { ctrlKey: true, shiftKey: true });
      press(bar, 'join');
      await wait(20);
      assert.deepEqual(calls, ['drawLine', 'trace', 'undo', 'remove'], 'L, T, Ctrl+Z and Delete; Gör om and Slå ihop off: ' + calls.join(','));
      st.off = []; st.pressed = []; bar.sync();
      key(target, 'y', { metaKey: true });
      await wait(20);
      assert.equal(calls[calls.length - 1], 'redo', 'Cmd+Y on a Mac');
      assert.equal(bar.querySelector('[data-view-tool="drawArea"] button').getAttribute('aria-pressed'), 'false', 'let go as the view says');
      // Narrow: the edit tools in the menu Redigera, the navigation and choice as before.
      bar._media = { matches: true, addEventListener() {}, removeEventListener() {} };
      bar.render();
      assert.deepEqual(toolsOf(bar), ['select', 'deselect', 'editMenu'], 'the edit tools gathered in Redigera');
      st.off = ['join']; st.pressed = ['snap'];
      const items = /** @type {any} */ (bar.querySelector('[data-view-tool="editMenu"]')).items();
      assert.deepEqual(items.map((x) => x.id), ids, 'every edit tool in the menu');
      assert.ok(items.find((x) => x.id === 'join').disabled && !items.find((x) => x.id === 'split').disabled, 'off in the menu too');
      assert.deepEqual(['snap', 'split'].map((id) => items.find((x) => x.id === id).checked), [true, undefined], 'the snapping is a switch, told as on; a tool that acts at once is none');
      items.find((x) => x.id === 'split').onSelect();
      await wait(20);
      assert.equal(calls[calls.length - 1], 'split', 'chosen in the menu, the tool runs');
      key(target, 'o');
      await wait(20);
      assert.equal(calls[calls.length - 1], 'drawArea', 'the keys work with the tools in the menu');
    } finally { target.remove(); bar.remove(); }
  });

  test('view bar: the graph view has a head and the bar, Cytoscape with the rectangle and sigma without, and the bar moves the view', async (assert) => {
    const graph = D.require('data/graph');
    const datasets = D.require('data/datasets');
    let meta = null;
    try {
      await withApp(async (shell, root) => {
        const g = { directed: true, nodes: [{ id: 'a', label: 'Rum', name: 'A' }, { id: 'b', label: 'Rum', name: 'B' }, { id: 'c', label: 'Dorr', name: 'C' }], edges: [{ id: 'e1', source: 'a', target: 'c', type: 'GENOM' }, { id: 'e2', source: 'b', target: 'c', type: 'GENOM' }] };
        meta = await graph.createGraphDataset({ name: 'Vyradsgraf', graph: g, source: { kind: 'test' } });
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset in the store');
        // A node handed over from Söka: the focus with the node chosen.
        shell.store.set({ openNode: { datasetId: meta.id, id: 'a', data: { id: 'a', namn: 'A', etikett: 'Rum' } } });
        shell.activate('bearbeta');
        shell.store.set({ selectedId: meta.id });
        const view = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-view-frame > .dm-graph-view canvas') && root.querySelector('.dm-view-frame > .dm-graph-view'), 20000, 'the graph drawn'));
        assert.ok(root.querySelector('.dm-center > .dm-view-frame > .dm-view-head h1') && root.querySelector('.dm-right [data-graph-mode]') && root.querySelector('.dm-right [data-graph-layout]'), 'the head with the name, what is drawn in the inspector');
        const bar = await barIn(root, '.dm-toolrow dm-view-bar');
        assert.deepEqual(viewTools(bar), ['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit', 'select', 'selectBox', 'deselect'], 'Cytoscape: no turn');
        const cy = view._cyreg && view._cyreg.cy;
        assert.ok(cy, 'Cytoscape on its container');
        const zoom = cy.zoom();
        press(bar, 'zoomOut');
        assert.ok(cy.zoom() < zoom * 0.9, `Zooma ut zooms out: ${zoom} -> ${cy.zoom()}`);
        const x = cy.pan().x;
        key(view, 'ArrowLeft');
        assert.ok(cy.pan().x > x, 'the left arrow in the view looks left');
        key(view, 'b');
        assert.ok(cy.boxSelectionEnabled() && !cy.userPanningEnabled(), 'B: a drag draws the rectangle');
        assert.equal(bar.querySelector('[data-view-tool="selectBox"] button').getAttribute('aria-pressed'), 'true');
        key(view, 'v');
        assert.ok(cy.userPanningEnabled(), 'V: a drag moves the view again');
        assert.ok(!clearOff(bar), 'Avmarkera on with the node chosen');
        key(view, 'Escape');
        await waitFor(() => clearOff(bar), 3000, 'Escape clears the choice');
        assert.equal(cy.$(':selected').length, 0, 'nothing chosen in the drawing');
        // The whole graph with sigma: no rectangle.
        const mode = /** @type {any} */ (root.querySelector('.dm-right [data-graph-mode]'));
        mode.value = 'whole'; mode.dispatchEvent(new Event('change'));
        await waitFor(() => toolsOf(bar).length && !toolsOf(bar).includes('selectBox'), 20000, 'the bar for sigma');
        assert.deepEqual(viewTools(bar), ['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit', 'select', 'deselect'], 'sigma: no rectangle, no turn');
      });
      // Sigma's camera follows the adapter (the drawing alone, as in Visualisera); one move at a time, since a new one stops the last.
      const graphDraw = D.require('viz/graph-draw');
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed; left:0; top:0; width:600px; height:400px; z-index:9000;';
      document.body.appendChild(host);
      const hd = await graphDraw.render(host, Object.assign(graphDraw.defaultDef(meta), { mode: 'whole' }));
      try {
        const cam = hd.sigma.getCamera(); const st = cam.getState();
        hd.adapter.zoomIn();
        await waitFor(() => cam.getState().ratio < st.ratio * 0.9, 3000, 'sigma zooms in');
        const x = cam.getState().x;
        hd.adapter.panRight();
        await waitFor(() => cam.getState().x > x, 3000, 'sigma pans right');
      } finally { hd.destroy(); host.remove(); }
      return 'ok';
    } finally { if (meta) await datasets.remove(meta.id).catch(() => {}); }
  }, 120000);

  test('view bar: the 3D model has the bar under its view, and a turn moves the camera', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const draw = D.require('viz/model-draw');
    const datasets = D.require('data/datasets');
    let meta = null;
    try {
      await withApp(async (shell, root) => {
        meta = await D.require('io/import').run(fixtures.ifcFile({ walls: 3 }), { format: 'model' }, null, 'Vyradshus');
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset in the store');
        shell.store.set({ selectedId: meta.id });
        shell.activate('bearbeta');
        const cube = await waitFor(() => root.querySelector('.dm-model-halves > .dm-model-host dm-viewcube'), 60000, 'the 3D view');
        const bar = await barIn(root, '.dm-toolrow dm-view-bar');
        assert.deepEqual(toolsOf(bar), ['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit', 'rotate', 'rotateBack', 'select', 'selectBox', 'selectMany', 'deselect'], 'Markera med rektangel and Markera flera in the 3D view too');
        assert.ok(clearOff(bar), 'Avmarkera off with nothing chosen');
        const inner = cube.querySelector('.dm-viewcube-cube');
        await waitFor(() => /matrix3d/.test(inner.style.transform), 5000, 'the cube follows the camera');
        const before = inner.style.transform;
        press(bar, 'rotate');
        await waitFor(() => inner.style.transform !== before, 5000, 'Rotera medurs turns the camera');
        const turned = inner.style.transform;
        key(/** @type {HTMLElement} */ (root.querySelector('.dm-model-canvas')), 'R', { shiftKey: true });
        await waitFor(() => inner.style.transform !== turned, 5000, 'Shift+R in the view turns it back');
      });
      return 'ok';
    } finally {
      if (meta) await datasets.remove(meta.id).catch(() => {});
      draw.clearCache();
    }
  }, 120000);

  test('view bar: a hint longer than its line rises over the view, and the map\'s scale and attribution with it, while the map keeps still', async (assert) => {
    const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:260px;height:300px;display:flex;flex-direction:column;';
    const map = document.createElement('div'); map.className = 'dm-ol'; map.style.cssText = 'position:relative;flex:1 1 auto;min-height:0;';
    for (const cls of ['ol-scale-line', 'ol-attribution']) { const el = document.createElement('div'); el.className = cls; el.textContent = '100 m'; map.appendChild(el); }
    const line = viewBar.hintLine(); host.append(map, line.el); document.body.appendChild(host);
    const frames = () => new Promise((resolve) => { requestAnimationFrame(() => requestAnimationFrame(resolve)); });
    const foot = () => Array.from(map.children).map((el) => el.getBoundingClientRect().bottom);
    try {
      line.show('Linje', 'Peka.'); await frames();
      const still = map.getBoundingClientRect().height; const before = foot();
      line.show('Linje', 'Peka ut nästa punkt. '.repeat(12)); await frames();
      const top = line.el.firstElementChild.getBoundingClientRect().top;
      for (const bottom of foot()) assert.ok(bottom <= top + 1, `above the hint: ${bottom} and ${top}`);
      if (innerWidth < 1100) {
        assert.equal(map.getBoundingClientRect().height, still, 'the map keeps its size');
        assert.ok(foot()[0] < before[0] - 10, 'risen');
        const dock = document.createElement('div'); dock.className = 'dm-view-tool-dock'; dock.textContent = 'Fält'; host.append(dock); const over = parseFloat(host.style.getPropertyValue('--dm-hint-over')); assert.ok(over > 0 && dock.scrollHeight - dock.clientHeight >= over - 1, `a dock of fields can be scrolled clear of it (P-2564): ${dock.scrollHeight} in ${dock.clientHeight}, ${over} over`);
        const tall = dock.offsetHeight; line.show('Linje', 'Peka.'); await frames(); assert.ok(Math.abs(dock.offsetHeight - tall) < 1 && dock.scrollHeight <= dock.clientHeight + 1, 'and is as high whatever the hint says, so that the view keeps its own height'); line.show('Linje', 'Peka ut nästa punkt. '.repeat(12)); await frames(); dock.remove();
        line.show('Linje', 'Peka.'); await frames(); assert.deepEqual(foot(), before, 'and down again');
        line.show('Linje', 'Peka ut nästa punkt. '.repeat(12)); await frames(); line.show('', ''); await frames();
        assert.equal(host.style.getPropertyValue('--dm-hint-over'), '0px', 'nothing said, nothing over the map');
      }
      return 'ok';
    } finally { host.remove(); }
  });

  test('view bar: the geodata layers view and the map view share the plan map\'s head', async (assert) => {
    const head = viewBar.head({ icon: 'map', title: 'Lager', badges: ['3 rader', { kind: 'accent', text: 'EPSG:3006' }, null], actions: [document.createElement('button'), null], attrs: { class: 'x-own', 'data-own-head': '' }, titleClass: 'x-title' });
    assert.ok(head.matches('.dm-view-head.x-own[data-own-head]'), 'the head with its own class and attribute');
    assert.ok(head.querySelector('h1.dm-view-title.x-title > svg, h1.dm-view-title.x-title > span'), 'the title with its icon');
    assert.deepEqual(Array.from(head.querySelectorAll('dm-badge')).map((b) => b.getAttribute('kind') || b.textContent), ['3 rader', 'accent'], 'the badges, empty ones left out');
    assert.equal(head.querySelectorAll('.dm-toolbar.dm-view-actions > button').length, 1, 'the row of actions');
    const body = document.createElement('div'); const bar = viewBar.create({ actions: { fit() {} } });
    const frame = viewBar.frame({ head, between: [null], body, bar, attrs: { 'data-x-frame': '' } });
    assert.deepEqual(Array.from(frame.children), [head, body, bar], 'the frame: head, view, bar');
    assert.ok(frame.matches('.dm-view-frame[data-x-frame]'));
    // The layers of a geodata set (ui/bearbeta/layers-view) in that frame.
    const datasets = D.require('data/datasets');
    let meta = null;
    try {
      await withApp(async (shell, root) => {
        meta = await datasets.create({ name: 'Vyradslager', columns: [{ name: 'namn', type: 'text' }, { name: 'geometry', type: 'text' }], rows: [['Ruta', JSON.stringify({ type: 'Polygon', coordinates: [[[17, 59], [17.5, 59], [17.5, 59.5], [17, 59.5], [17, 59]]] })]] });
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset in the store');
        shell.activate('bearbeta');
        shell.store.set({ selectedId: meta.id });
        const own = await waitFor(() => root.querySelector('.dm-center > .dm-view-frame[data-map-frame], .dm-center > .dm-view-frame[data-layers-frame]'), 20000, 'the map frame');
        assert.ok(own.querySelector(':scope > .dm-view-head > h1.dm-view-title dm-badge') && own.querySelector(':scope > .dm-view-head > .dm-view-actions'), 'the head as on the plan map');
        const mapBar = await barIn(root, '.dm-toolrow dm-view-bar');
        assert.deepEqual(toolsOf(mapBar).slice(0, 7), ['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit'], 'the bar under it');
        assert.ok(!toolsOf(mapBar).includes('rotate'), 'no turn on a map (F146 b)');
      });
    } finally { if (meta) await datasets.remove(meta.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('view bar: Visualisera\'s map, graph and model have the bar under the view, with the tools each can do, and the tools act', async (assert) => {
    const datasets = D.require('data/datasets');
    const charts = D.require('viz/charts');
    const created = [];
    const mount = document.createElement('div');
    mount.style.cssText = 'position:fixed; left:0; top:0; width:1000px; height:800px; z-index:9000; background:white;';
    document.body.appendChild(mount);
    let panel = null;
    const open = (p) => { panel = p; mount.replaceChildren(p.el); return p; };
    const close = () => { if (panel) panel.destroy(); panel = null; mount.replaceChildren(); };
    try {
      // The map: pan, zoom and fit, Avmarkera; no turn (F146 b).
      const geo = await datasets.create({ name: 'Vyrad i Visualisera', columns: [{ name: 'namn', type: 'text' }, { name: 'geometry', type: 'text' }], rows: [['Ruta', JSON.stringify({ type: 'Polygon', coordinates: [[[17, 59], [17.5, 59], [17.5, 59.5], [17, 59.5], [17, 59]]] })]] });
      created.push(geo.id);
      const mapChart = charts.create('map', geo, 'Vyradskarta');
      mapChart.map = D.require('viz/leaflet').defaultMap(await datasets.columns(geo.id), geo);
      mapChart.map.basemap = 'none'; mapChart.map.height = 300;
      open(D.require('ui/viz/map-panel').create({ chart: mapChart, columns: await datasets.columns(geo.id), onChange() {}, log() {}, onInspect() {} }));
      const live = await waitFor(() => { const m = /** @type {any} */ (mount.querySelector('.dm-map-preview.dm-ol')); return m && m._dmMap ? m : null; }, 8000, 'the live map');
      let bar = await barIn(mount, '.dm-viz-main > dm-view-bar');
      assert.equal(bar.previousElementSibling, live, 'the bar right under the map');
      assert.deepEqual([live.getAttribute('role'), live.getAttribute('aria-label')], ['region', mapChart.name || t('map.view')], 'the map\'s box has a name from the start');
      assert.deepEqual(toolsOf(bar), ['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit', 'deselect'], 'the map\'s tools');
      assert.ok(clearOff(bar), 'Avmarkera off with nothing chosen');
      const zoom = live._dmMap.getView().getZoom();
      press(bar, 'zoomIn');
      await waitFor(() => live._dmMap.getView().getZoom() > zoom + 0.5, 3000, 'Zooma in zooms in');
      const center = live._dmMap.getView().getCenter()[0];
      key(live, 'ArrowRight');
      await waitFor(() => live._dmMap.getView().getCenter()[0] > center, 3000, 'the right arrow in the map looks right');
      close();
      // The graph: Cytoscape with the rectangle, no turn.
      const g = { directed: true, nodes: [{ id: 'a', label: 'Rum', name: 'A' }, { id: 'b', label: 'Rum', name: 'B' }, { id: 'c', label: 'Dorr', name: 'C' }], edges: [{ id: 'e1', source: 'a', target: 'c', type: 'GENOM' }, { id: 'e2', source: 'b', target: 'c', type: 'GENOM' }] };
      const gm = await D.require('data/graph').createGraphDataset({ name: 'Vyradsgraf i Visualisera', graph: g, source: { kind: 'test' } });
      created.push(gm.id);
      open(D.require('ui/viz/graph-chart-panel').create({ chart: charts.create('graph', gm, 'Vyradsgraf'), onChange() {}, log() {}, onInspect() {} }));
      const view = /** @type {any} */ (await waitFor(() => { const v = /** @type {any} */ (mount.querySelector('.dm-graph-preview')); return v && v._cyreg && v._cyreg.cy ? v : null; }, 20000, 'the graph drawn'));
      bar = await barIn(mount, '.dm-viz-main > dm-view-bar');
      assert.equal(view.getAttribute('aria-label'), 'Vyradsgraf', 'and the graph\'s');
      assert.deepEqual(toolsOf(bar), ['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit', 'select', 'selectBox', 'deselect'], 'the graph\'s tools');
      const cy = view._cyreg.cy; const gz = cy.zoom();
      press(bar, 'zoomOut');
      assert.ok(cy.zoom() < gz * 0.9, `Zooma ut zooms out: ${gz} -> ${cy.zoom()}`);
      key(view, 'b');
      assert.ok(cy.boxSelectionEnabled(), 'B: a drag draws the rectangle');
      assert.equal(bar.querySelector('[data-view-tool="selectBox"] button').getAttribute('aria-pressed'), 'true');
      close();
      // The 3D model: pan, dolly, fit and turn; the camera a tool leaves is the chart's view.
      const fixtures = D.require('tests/fixtures/ifc');
      const mm = await D.require('io/import').run(fixtures.ifcFile({ walls: 3 }), { format: 'model' }, null, 'Vyradshus i Visualisera');
      created.push(mm.id);
      const mc = charts.create('model', mm, 'Vyradsmodell');
      mc.model = { datasetId: mm.id, visible: null, view: null };
      const kept = [];
      open(D.require('ui/viz/model-chart-panel').create({ chart: mc, onChange: (def) => kept.push(def.view), log() {} }));
      bar = await waitFor(() => { const b = mount.querySelector('.dm-viz-main > dm-view-bar'); return b && b.querySelector('[data-view-tool]:not([waiting])') ? b : null; }, 60000, 'the model\'s bar');
      assert.deepEqual(toolsOf(bar), ['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit', 'rotate', 'rotateBack'], 'the model\'s tools: no choice in a chart');
      press(bar, 'rotate');
      const turned = await waitFor(() => kept.find((v) => v && v.position), 3000, 'Rotera medurs keeps the camera in the chart');
      press(bar, 'zoomIn');
      await waitFor(() => { const v = kept[kept.length - 1]; return v && v.position && v.position.join() !== turned.position.join(); }, 3000, 'Zooma in moves the camera');
      press(bar, 'fit');
      await waitFor(() => kept[kept.length - 1] === null, 3000, 'Anpassa till allt forgets the kept view');
      close();
      D.require('viz/model-draw').clearCache();
    } finally {
      close(); mount.remove();
      for (const id of created) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);

  test('view bar: the model in a frame without margins, its arrows in the 3D canvas OrbitControls\' small steps, and the DXF drawing with its own bar', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const draw = D.require('viz/model-draw');
    const datasets = D.require('data/datasets');
    const made = [];
    try {
      await withApp(async (shell, root) => {
        const meta = await D.require('io/import').run(fixtures.ifcFile({ walls: 3 }), { format: 'model' }, null, 'Ramhus');
        made.push(meta.id);
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'dataset in the store');
        shell.store.set({ selectedId: meta.id });
        shell.activate('bearbeta');
        const cube = await waitFor(() => root.querySelector('.dm-model-halves > .dm-model-host dm-viewcube'), 60000, 'the 3D view');
        const frame = root.querySelector('.dm-center > .dm-view-frame[data-model-frame]');
        assert.ok(frame && frame.querySelector(':scope > .dm-view-head > h1.dm-view-title dm-badge') && frame.querySelector(':scope > .dm-model-layout > .dm-model-pane') && !frame.querySelector('dm-table') && frame.querySelector(':scope > .dm-view-head > [class="dm-view-tabs-wrap"] [data-view-tabs]'), 'the head with the tabs, and the view with its bar without a table under it');
        const center = /** @type {HTMLElement} */ (root.querySelector('.dm-center'));
        assert.equal(getComputedStyle(center).paddingLeft, '0px', 'no margins');
        const bar = await barIn(root, '.dm-toolrow dm-view-bar');
        let thirds = 0;
        bar.actions = Object.assign({}, bar.actions, { panLeft: () => { thirds++; } });
        const inner = cube.querySelector('.dm-viewcube-cube');
        await waitFor(() => /matrix3d/.test(inner.style.transform), 5000, 'the cube follows the camera');
        const canvas = /** @type {HTMLElement} */ (root.querySelector('.dm-model-canvas'));
        key(canvas, 'ArrowLeft');
        await wait(100);
        assert.equal(thirds, 0, 'the arrow in the canvas is not the bar\'s third of the view');
        press(bar, 'panLeft');
        assert.equal(thirds, 1, 'the bar\'s button is');
        // A DXF drawing: the same frame and a bar of its own, without a turn or a choice tool.
        const dxf = await D.require('io/import').run(fixtures.dxfFile(), { format: 'model' }, null, 'Ramritning');
        made.push(dxf.id);
        await waitFor(() => shell.store.get().datasets.some((d) => d.id === dxf.id), 5000, 'the drawing in the store');
        shell.store.set({ selectedId: dxf.id });
        const svg = await waitFor(() => root.querySelector('.dm-view-frame[data-model-frame] .dm-model-pane > .dm-dxf-host .dm-dxf-svg'), 10000, 'the drawing in the frame');
        const dbar = await waitFor(() => { const b = root.querySelector('.dm-toolrow dm-view-bar'); return b && b !== bar && b.querySelector('[data-view-tool]:not([waiting])') ? b : null; }, 20000, 'the drawing\'s bar');
        assert.deepEqual(toolsOf(dbar), ['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit', 'deselect'], 'the drawing\'s tools');
        const vb = () => svg.getAttribute('viewBox').split(/\s+/).map(Number);
        const home = vb();
        press(dbar, 'panRight');
        assert.ok(vb()[0] > home[0] + home[2] * 0.3, 'a third to the right');
        press(dbar, 'zoomIn');
        assert.ok(vb()[2] < home[2], 'closer');
        press(dbar, 'fit');
        assert.deepEqual(vb(), home, 'all of it');
      });
    } finally {
      for (const id of made) await datasets.remove(id).catch(() => {});
      draw.clearCache();
    }
    return 'ok';
  }, 120000);
})();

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
  const toolsOf = (bar) => Array.from(bar.querySelectorAll('[data-view-tool]')).map((b) => b.getAttribute('data-view-tool'));
  const press = (bar, id) => /** @type {HTMLElement} */ (bar.querySelector(`[data-view-tool="${id}"] button`)).click();
  const clearOff = (bar) => !!(/** @type {any} */ (bar.querySelector('[data-view-tool="deselect"]')).disabled);
  /** A bar that has its tools, under `sel` in the root. */
  const barIn = (root, sel) => waitFor(() => { const b = root.querySelector(sel); return b && b.querySelector('[data-view-tool]') ? b : null; }, 20000, 'the bar ' + sel);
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
      // A view with no callbacks has no bar.
      const none = viewBar.create({ actions: {} });
      document.body.appendChild(none);
      assert.ok(none.hidden, 'hidden without tools');
      none.remove();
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
        assert.ok(root.querySelector('.dm-center > .dm-view-frame > .dm-view-head h1') &&root.querySelector('.dm-view-head .dm-view-actions dm-select'), 'the head with the title and the actions');
        const bar = await barIn(root, '.dm-view-frame > dm-view-bar');
        assert.deepEqual(toolsOf(bar), ['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit', 'select', 'selectBox', 'deselect'], 'Cytoscape: no turn');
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
        const mode = /** @type {any} */ (root.querySelector(`.dm-view-head dm-select[aria-label="${t('graph.mode')}"]`));
        mode.value = 'whole'; mode.dispatchEvent(new Event('change'));
        await waitFor(() => toolsOf(bar).length && !toolsOf(bar).includes('selectBox'), 20000, 'the bar for sigma');
        assert.deepEqual(toolsOf(bar), ['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit', 'select', 'deselect'], 'sigma: no rectangle, no turn');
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
        const cube = await waitFor(() => root.querySelector('.dm-model-pane > .dm-model-host dm-viewcube'), 60000, 'the 3D view');
        const bar = await barIn(root, '.dm-model-pane > dm-view-bar');
        assert.deepEqual(toolsOf(bar), ['panLeft', 'panRight', 'panUp', 'panDown', 'zoomIn', 'zoomOut', 'fit', 'rotate', 'rotateBack', 'select', 'deselect'], 'no rectangle in the 3D view');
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
})();

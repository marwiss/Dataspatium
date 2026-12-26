// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Graf, the model as a graph in the model view (B-185, B-186, F613 a, ui/bearbeta/model-graph and data/ifc-step graphAsk):
 * the worker's questions on a small IFC model (tests/fixtures/ifc-fixture.js) held by key, so that the bytes go only once: Översikt's
 * folded places with their counts per class, a storey and a class group unfolded, a group of more than 50 folded with the rest behind
 * Fler, the detail levels, the way opened to an element; Struktur one node per object; Grannskap a step at a time, a relationship as an
 * edge or as a node; Klasser's counts against the file; Poster's records with their attributes' names and the geometry folded per
 * representation. Then in the app: the tab Graf beside 3D, 2D, STEP-kod and Tabell, its tools in the view bar, the choice both ways,
 * Struktur following the panel, Grannskap growing with Visa grannar, Ändringar's colours, and Visa i 3D.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const model = D.require('data/model');
  const ifcStep = D.require('data/ifc-step');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  async function withApp(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      return await fn(shell, root);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }
  /** The STEP ids of a class's records in a file's text. @param {string} text @param {string} name */
  const idsOf = (text, name) => Array.from(text.matchAll(new RegExp('#(\\d+)=' + name + '\\(', 'g'))).map((m) => Number(m[1]));
  /** A file's text as the bytes the worker is given, counting how often it is asked for them. */
  function source(text) {
    const bytes = new TextEncoder().encode(text);
    const src = { asked: 0, bytes: async () => { src.asked++; return bytes; } };
    return src;
  }
  const ids = (g) => g.nodes.map((n) => n.id);

  test('model graph: Översikt folds places with counts per class, unfolds a storey, a group and the rest, by level and to an element', async (assert) => {
    const text = fixtures.ifcText({ walls: 60, spaces: true });
    const src = source(text);
    const key = 'graph-test-overview';
    try {
      const g1 = await ifcStep.graphAsk('overview', key, src.bytes, { level: 2 });
      assert.deepEqual(g1.nodes.map((n) => n.c), ['IfcProject', 'IfcSite', 'IfcBuilding', 'IfcBuildingStorey', 'IfcBuildingStorey'], 'the spatial structure down to the storeys');
      const storeys = g1.nodes.filter((n) => n.c === 'IfcBuildingStorey');
      assert.ok(storeys.every((s) => !s.open && s.can), 'the storeys folded');
      assert.deepEqual(storeys[0].counts, [['IfcDoor', 1], ['IfcSlab', 1], ['IfcWall', 60]], 'a folded storey with its count per class');
      assert.equal(g1.edges.length, 4, 'one edge per place');
      const g2 = await ifcStep.graphAsk('overview', key, src.bytes, { level: 2, open: [storeys[0].id] });
      assert.equal(src.asked, 1, 'the bytes sent once; the worker holds the file');
      const walls = g2.nodes.find((n) => n.id === 'k:' + storeys[0].id + ':IfcWall');
      assert.ok(walls && walls.group && walls.count === 60 && !walls.open, 'the storey unfolded into a group per class: IfcWall 60');
      assert.ok(g2.nodes.some((n) => n.c === 'IfcSpace') && g2.nodes.some((n) => n.id === 'k:' + storeys[0].id + ':IfcSlab'), 'its space and its other groups');
      const g3 = await ifcStep.graphAsk('overview', key, src.bytes, { level: 2, open: [storeys[0].id, walls.id] });
      assert.equal(g3.nodes.filter((n) => n.c === 'IfcWall' && !n.group && !n.more).length, 50, 'a group of more than 50 shows 50');
      const more = g3.nodes.find((n) => n.more);
      assert.ok(more && more.count === 10 && g3.edges.some((e) => e.s === walls.id && e.t === more.id), 'and the rest behind Fler (10)');
      const g4 = await ifcStep.graphAsk('overview', key, src.bytes, { level: 2, open: [storeys[0].id, walls.id, more.id] });
      assert.equal(g4.nodes.filter((n) => n.c === 'IfcWall' && !n.group).length, 60, 'Fler unfolded: all 60');
      const l1 = await ifcStep.graphAsk('overview', key, src.bytes, { level: 1, open: [storeys[0].id] });
      assert.ok(!l1.nodes.some((n) => n.group) && l1.nodes.some((n) => n.c === 'IfcSpace'), 'level 1: the spatial structure only');
      const l3 = await ifcStep.graphAsk('overview', key, src.bytes, { level: 3, open: [storeys[0].id, walls.id] });
      assert.ok(l3.nodes.some((n) => n.c === 'IfcWallType') && l3.nodes.some((n) => n.n === 'Pset_WallCommon') && l3.nodes.some((n) => n.c === 'IfcMaterial'), 'level 3: the type, the property sets and the materials');
      assert.ok(l3.edges.some((e) => e.type === 'IfcRelDefinesByType') && l3.edges.some((e) => e.type === 'IfcRelAssociatesMaterial'), 'named by their relationships');
      const l4 = await ifcStep.graphAsk('overview', key, src.bytes, { level: 4, open: [storeys[0].id, walls.id] });
      assert.ok(l4.nodes.some((n) => n.c === 'IfcPropertySingleValue'), 'level 4: everything but geometry, the single values too');
      assert.ok(!l4.nodes.some((n) => /^Ifc(CartesianPoint|LocalPlacement|ShapeRepresentation|ExtrudedAreaSolid)$/.test(n.c)), 'no geometry');
      // The way to an element: its storey, its group and the group's rest opened.
      const last = idsOf(text, 'IFCWALL')[59];
      const shown = await ifcStep.graphAsk('overview', key, src.bytes, { level: 2, reveal: [last] });
      assert.ok(shown.nodes.some((n) => n.id === String(last)), 'the 60th wall drawn when it is chosen');
    } finally { ifcStep.graphStop(); }
  });

  test('model graph: Struktur one node per object, Grannskap a step at a time, Klasser counted, Poster in IFC-DB\'s form', async (assert) => {
    const text = fixtures.ifcText({ walls: 2, spaces: true, doors: 2 });
    const src = source(text);
    const key = 'graph-test-near';
    try {
      const spatial = await ifcStep.graphAsk('structure', key, src.bytes, { structure: 'spatial' });
      assert.equal(new Set(ids(spatial)).size, spatial.nodes.length, 'one node per object');
      assert.ok(spatial.nodes.some((n) => n.c === 'IfcDoor') && spatial.edges.length === spatial.nodes.length - 1, 'the spatial structure is a tree');
      const materials = await ifcStep.graphAsk('structure', key, src.bytes, { structure: 'materials' });
      const concrete = materials.nodes.filter((n) => n.c === 'IfcMaterial' && n.n === 'Betong');
      const wallIds = idsOf(text, 'IFCWALL');
      assert.ok(wallIds.every((w) => materials.edges.some((e) => e.t === String(w))), 'every wall under its materials');
      assert.ok(concrete.length >= 1 && materials.edges.filter((e) => e.t === String(wallIds[0])).length === 2, 'a wall under both of its layers\' materials, drawn once');

      const wall = wallIds[0];
      const d1 = await ifcStep.graphAsk('near', key, src.bytes, { ids: [wall], depth: 1 });
      assert.deepEqual(d1.nodes.map((n) => n.c).slice(1).sort(), ['IfcBuildingStorey', 'IfcElementQuantity', 'IfcMaterialLayerSetUsage', 'IfcPropertySet', 'IfcWallType'], 'one step: the storey, the type, the property set, the quantities and the material');
      assert.ok(d1.edges.some((e) => e.type === 'IfcRelContainedInSpatialStructure' && e.t === String(wall)), 'a relationship as an edge with its class');
      const d2 = await ifcStep.graphAsk('near', key, src.bytes, { ids: [wall], depth: 1, more: [Number(d1.nodes.find((n) => n.c === 'IfcPropertySet').id)] });
      assert.ok(d2.nodes.length > d1.nodes.length && d2.nodes.some((n) => n.c === 'IfcPropertySingleValue'), 'Visa grannar on the property set: its values');
      const rel = await ifcStep.graphAsk('near', key, src.bytes, { ids: [wall], depth: 1, relNodes: true });
      assert.ok(rel.nodes.some((n) => n.c === 'IfcRelDefinesByType') && !rel.nodes.some((n) => n.c === 'IfcWallType'), 'relationships as nodes: a step reaches the relationship');
      const missing = await ifcStep.graphAsk('near', key, src.bytes, { ids: [999999], depth: 1 });
      assert.deepEqual(missing.missing, [999999], 'an id the file lacks');

      const classes = await ifcStep.graphAsk('classes', key, src.bytes);
      const wallClass = classes.nodes.find((n) => n.c === 'IfcWall');
      assert.ok(wallClass && wallClass.count === wallIds.length && wallClass.cat === 'element', 'IfcWall with its count, an element');
      assert.ok(classes.nodes.find((n) => n.c === 'IfcCartesianPoint').cat === 'geometry', 'points under geometry');
      assert.ok(!classes.nodes.some((n) => /^IfcRel/.test(n.c)), 'relationships are edges');
      const contained = classes.edges.find((e) => e.type === 'IfcRelContainedInSpatialStructure' && e.t === 'c:IFCWALL');
      assert.equal(contained && contained.count, wallIds.length, 'the storeys contain every wall');
      assert.equal(src.asked, 1, 'the bytes sent once for all the questions');

      const records = await ifcStep.graphAsk('records', key, src.bytes, { ids: [wall], depth: 1 });
      const own = records.nodes.find((n) => n.id === String(wall));
      assert.ok(own && own.attrs.some((a) => a[0] === 'Name' && a[1] === 'Vägg 1.1'), 'the wall with its attributes by name');
      assert.ok(records.edges.some((e) => e.s === String(wall) && e.type === 'OWNER_HISTORY'), 'an edge named after its attribute');
      assert.ok(records.edges.some((e) => e.t === String(wall) && e.type === 'RELATED_OBJECTS'), 'what refers to it, by the referrer\'s attribute');
      const folded = records.nodes.find((n) => n.fold && n.c === 'IfcShapeRepresentation');
      assert.ok(folded && folded.count > 1 && !records.nodes.some((n) => n.c === 'IfcExtrudedAreaSolid'), 'the representation folded with its count');
      const unfolded = await ifcStep.graphAsk('records', key, src.bytes, { ids: [wall], depth: 1, open: [folded.id], inverse: true });
      assert.ok(unfolded.nodes.some((n) => n.c === 'IfcExtrudedAreaSolid') && unfolded.nodes.some((n) => n.shut === folded.id), 'unfolded: its records, foldable again');
      assert.ok(unfolded.edges.some((e) => e.inv && e.type === 'IS_DEFINED_BY'), 'the inverse attributes when asked');
    } finally { ifcStep.graphStop(); }
  }, 60000);

  let ds = null;
  async function house() {
    if (!ds) ds = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Graf-hus');
    return ds;
  }
  const byName = async (name) => (await model.rowsOf(ds.id, `select rowid, * from data where namn = '${name}'`))[0];

  /** The bar in a phone's width (366 px of 390): what stands past its edge, what is hidden, and what Fler alternativ holds. @param {any} bar */
  async function phoneBar(bar) {
    const was = bar.style.cssText;
    bar.style.cssText = 'flex: none; width: 366px; max-width: 366px;';
    await wait(150);
    const right = bar.getBoundingClientRect().right;
    const tools = /** @type {any[]} */ (Array.from(bar.querySelectorAll('.dm-view-bar-lead :is(dm-button, dm-menu-button, dm-input, dm-select), .dm-view-bar-trail > :is(dm-button, dm-menu-button), :scope > :is(dm-button, dm-menu-button)')));
    const name = (el) => el.getAttribute('label') || el.getAttribute('aria-label') || '';
    const seen = tools.filter((el) => el.getClientRects().length);
    const search = bar.querySelector('[data-bar-slim]').getBoundingClientRect();
    const out = { all: tools.map(name), over: bar.scrollWidth - bar.clientWidth, outside: seen.filter((el) => el.getBoundingClientRect().right > right + 0.5).map(name),
      hidden: tools.filter((el) => el.hidden && el.tagName === 'DM-BUTTON' && el.hasAttribute('data-bar-overflow')).map(name), menu: bar._more.items().map((x) => x.label), search: search.width };
    bar.style.cssText = was;
    await wait(150);
    return out;
  }

  test('model graph: the tab Graf with its tools in the bar, the choice both ways, Struktur following, Grannskap growing, colours and Visa i 3D', async (assert) => {
    await house();
    const wall = await byName('Vägg 1.1');
    const wall2 = await byName('Vägg 1.2');
    await withApp(async (shell, root) => {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'dataset');
      shell.store.set({ selectedId: ds.id });
      shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-model-host dm-viewcube'), 30000, 'the 3D view');
      const tabs = /** @type {any} */ (root.querySelector('[data-view-tabs]'));
      assert.ok(tabs.tabs.some((x) => x.id === 'model:graph'), 'the tab Graf among the model\'s');
      const tab = /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('[data-view-tabs] [role="tab"]')).find((x) => x.textContent.trim() === t('model.tab.graph')));
      assert.ok(tab && tab.getAttribute('data-tip'), 'the tab with its tip');
      tab.click();
      const el = /** @type {HTMLElement} */ (await waitFor(() => { const v = root.querySelector('[data-model-graph]'); return v && !(/** @type {any} */ (v)).hidden ? v : null; }, 10000, 'Graf shown'));
      await waitFor(() => el.querySelector('[data-model-graph-canvas] canvas'), 20000, 'the drawing');
      assert.equal(tabs.active, 'model:graph', 'the tab Graf active');
      assert.ok((/** @type {any} */ (root.querySelector('.dm-model-host:not([data-model-graph]):not([data-step-view])'))).hidden, 'the 3D view hidden meanwhile');
      const bar = /** @type {HTMLElement} */ (root.querySelector('dm-view-bar'));
      assert.ok(bar.querySelector('[data-model-graph-tools] [data-model-graph-mode]') && bar.querySelector('[data-model-graph-search]') && bar.querySelector('[data-model-graph-reset]'), 'the mode, the search and Återställ in the bar');
      assert.ok(!bar.querySelector('[data-model-tools-strip]'), 'not the modelling tools');
      for (const sel of ['[data-model-graph-mode]', '[data-model-graph-level]', '[data-model-graph-reset]', '[data-model-graph-layout]', '[data-model-graph-export]']) {
        const b = /** @type {HTMLElement} */ (bar.querySelector(sel + ' button'));
        assert.ok(b && b.getAttribute('data-tip') && (b.getAttribute('aria-label') || b.textContent.trim()), 'a tip and a name: ' + sel);
      }
      // As narrow as a phone's: nothing past the edge, the search left, and what is not seen is in Fler alternativ.
      const slack = await phoneBar(bar);
      assert.ok(slack.all.length >= 6, 'the tools are there: ' + slack.all.join());
      assert.deepEqual(slack.outside, [], 'no tool past the edge of a bar of 366 px');
      assert.ok(slack.over <= 0, 'the bar itself is no wider: ' + slack.over);
      assert.ok(slack.search >= 90, 'the search still in sight');
      assert.ok(slack.hidden.length && slack.hidden.every((x) => slack.menu.includes(x)), 'the rest in Fler alternativ: ' + slack.hidden.join() + ' / ' + slack.menu.join());
      assert.ok(bar.scrollWidth <= bar.clientWidth + 1, 'whole again at its own width');
      // Back to 3D: the modelling tools again.
      const tab3d = /** @type {HTMLElement} */ (Array.from(root.querySelectorAll('[data-view-tabs] [role="tab"]')).find((x) => x.textContent.trim() === t('bearbeta.tab.model')));
      tab3d.click();
      await waitFor(() => (/** @type {any} */ (el)).hidden, 5000, 'Graf hidden');
      await waitFor(() => root.querySelector('dm-view-bar [data-model-tools-strip]') && !root.querySelector('dm-view-bar [data-model-graph-tools]'), 5000, 'the modelling tools back in the bar');
      return 'ok';
    });

    // The view itself, as STEP-kod's test drives it.
    await withApp(async (shell) => {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'dataset');
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed; left:0; top:0; width:1000px; height:800px; z-index:9001; background:white;';
      const center = document.createElement('div'); center.style.cssText = 'height:700px; display:flex; flex-direction:column;';
      const right = document.createElement('div');
      host.append(center, right);
      document.body.appendChild(host);
      const view = D.require('ui/bearbeta/model-view').create(shell.ctx, { onTable() {} });
      try {
        await view.render(shell.store.get().datasets.find((d) => d.id === ds.id), { center, right });
        assert.equal(view.setView('graph'), true, 'Graf chosen');
        const graph = view.graph;
        const drawn = () => graph.cy && !graph.state.busy && graph.state.graph;
        await waitFor(drawn, 20000, 'Översikt drawn');
        assert.equal(graph.state.mode, 'overview', 'Översikt first');
        const node = (step) => graph.cy.nodes().filter((n) => String(n.data('step')) === String(step));

        // The search finds an element folded away in its group too, and opens the way to it.
        assert.ok(node(wall2.id).empty(), 'the walls folded in their group');
        const search = /** @type {any} */ (graph.tools.querySelector('[data-model-graph-search]')); search.value = String(wall2.guid); search.dispatchEvent(new Event('input'));
        search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        await waitFor(() => drawn() && node(wall2.id).nonempty() && node(wall2.id).hasClass('dm-g-chosen'), 20000, 'the wall found, drawn and chosen');
        await waitFor(() => graph.tools.querySelector('[data-model-graph-count]').textContent === t('model.graph.search.at', { i: '1', n: '1' }), 5000, 'said which hit it is');

        // The table's row marked: Översikt opens the way to the wall and marks it.
        await view.mark(Number(wall.rowid));
        await waitFor(() => node(wall.id).nonempty() && node(wall.id).hasClass('dm-g-chosen'), 10000, 'the wall drawn and marked');
        // A click on the other wall's node chooses it in the model view.
        node(wall2.id).emit('tap');
        await waitFor(() => view.state.selected === Number(wall2.id), 5000, 'the second wall chosen in the model view');
        assert.ok(node(wall2.id).hasClass('dm-g-chosen') && !node(wall.id).hasClass('dm-g-chosen'), 'its node marked, the first no longer');
        assert.ok(!graph.el.querySelector('[data-model-graph-card]').hidden, 'its card');
        // A click on a group folds and unfolds it.
        const group = graph.cy.nodes('.dm-g-group').filter((n) => n.data('c') === 'IfcSlab');
        assert.ok(group.nonempty(), 'the storey\'s slab group');
        group.emit('tap');
        await waitFor(() => drawn() && graph.cy.nodes().some((n) => n.data('c') === 'IfcSlab' && !n.data('group')), 5000, 'the slab group unfolded');

        // Struktur follows the panel's structure.
        await graph.setMode('structure');
        await waitFor(() => drawn() && graph.state.mode === 'structure', 10000, 'Struktur drawn');
        assert.ok(graph.cy.nodes().some((n) => n.data('c') === 'IfcBuildingStorey'), 'the spatial structure by default');
        view.state.structure = 'materials';
        graph.structureChanged();
        await waitFor(() => drawn() && graph.cy.nodes().some((n) => n.data('c') === 'IfcMaterialLayerSet'), 10000, 'the materials drawn');
        assert.ok(!graph.cy.nodes().some((n) => n.data('c') === 'IfcBuildingStorey'), 'the spatial structure gone');

        // Grannskap grows from the chosen with Visa grannar.
        await graph.setMode('near');
        await waitFor(() => drawn() && graph.state.mode === 'near', 10000, 'Grannskap drawn');
        const one = graph.cy.nodes().length;
        assert.ok(node(wall2.id).nonempty() && one > 1 && one < 10, 'the chosen wall with its neighbours: ' + one);
        /** @type {HTMLElement} */ (graph.tools.querySelector('[data-model-graph-grow] button')).click();
        await waitFor(() => drawn() && graph.state.depth === 2 && graph.cy.nodes().length > one, 10000, 'a step further');

        // Klasser: one node per class, grouped.
        await graph.setMode('classes');
        await waitFor(() => drawn() && graph.state.mode === 'classes', 10000, 'Klasser drawn');
        const wallClass = graph.cy.nodes().filter((n) => n.data('c') === 'IfcWall');
        assert.ok(wallClass.nonempty() && wallClass.data('count') === 4 && wallClass.parent().nonempty(), 'IfcWall 4 in its group');

        // The change colours: on the nodes in the other modes, and Ändringar draws the changed with their neighbours.
        await graph.setMode('overview');
        await waitFor(() => drawn() && graph.state.mode === 'overview', 10000, 'Översikt again');
        await view.mark(Number(wall.rowid));
        await waitFor(() => node(wall.id).nonempty(), 10000, 'the wall drawn');
        graph.setColors([{ kind: 'added', ids: [Number(wall.id)] }]);
        assert.ok(node(wall.id).hasClass('dm-g-added'), 'added on the wall');
        const color = node(wall.id).style('border-color');
        assert.ok(color, 'its border coloured: ' + color);
        // Ändringar with a preview of colours on this version.
        const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
        await graph.setMode('changes');
        await waitFor(() => !graph.state.busy && graph.state.mode === 'changes', 10000, 'Ändringar asked');
        assert.equal(graph.state.note, t('model.graph.changes.none'), 'nothing to show without changes');
        assert.ok(css('--dm-change-added'), 'the token --dm-change-added');

        // Visa i 3D: the 3D view with the wall chosen.
        await graph.setMode('near');
        await waitFor(() => drawn() && graph.state.mode === 'near', 10000, 'Grannskap again');
        node(wall.id).emit('tap');
        await waitFor(() => view.state.selected === Number(wall.id), 5000, 'the wall chosen');
        /** @type {HTMLElement} */ (graph.el.querySelector('[data-model-graph-card-3d] button')).click();
        await waitFor(() => view.state.view === '3d' && graph.el.hidden, 5000, 'the 3D view again');
        assert.equal(view.state.selected, Number(wall.id), 'the wall still chosen');
        return 'ok';
      } finally { view.destroy(); host.remove(); }
    });
  }, 180000);

  test('model graph: Ändringar draws the changed with their neighbours, what only the other version has dashed', async (assert) => {
    await house();
    const wall = await byName('Vägg 1.1');
    await withApp(async (shell) => {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'dataset');
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed; left:0; top:0; width:1000px; height:800px; z-index:9001; display:flex; background:white;';
      document.body.appendChild(host);
      const other = new TextEncoder().encode(fixtures.ifcText({ walls: 3 }));
      const otherWall = idsOf(new TextDecoder().decode(other), 'IFCWALL')[2];
      const bytes = (await model.original(ds.id)).bytes;
      const graph = D.require('ui/bearbeta/model-graph').create(shell.ctx, {
        choose() {}, isElement: () => false, show3d() {}, structure: () => 'spatial', name: () => 'Graf-hus',
        changes: () => ({ groups: [{ kind: 'changed', ids: [Number(wall.id)] }], other: { key: 'graph-test-other', bytes: async () => other, groups: [{ kind: 'added', ids: [otherWall] }] } }),
      });
      host.appendChild(graph.el);
      try {
        await graph.show('graph-test-here', async () => bytes);
        await graph.setMode('changes');
        await waitFor(() => graph.cy && !graph.state.busy && graph.state.mode === 'changes' && graph.state.graph, 10000, 'Ändringar drawn');
        const changed = graph.cy.nodes().filter((n) => String(n.data('step')) === String(wall.id) && !n.data('other'));
        assert.ok(changed.nonempty() && changed.hasClass('dm-g-changed'), 'the changed wall in its colour');
        assert.ok(changed.neighborhood('node').nonempty(), 'with its neighbours');
        const away = graph.cy.nodes('.dm-g-other');
        assert.ok(away.nonempty() && away.hasClass('dm-g-added') && away.style('border-style') === 'dashed', 'the other version\'s wall dashed, added');
        return 'ok';
      } finally { graph.destroy(); host.remove(); }
    });
  }, 60000);

  test('model graph: cleanup', async () => { await datasets.flushSaves(); if (ds) await datasets.remove(ds.id); ds = null; });
})();

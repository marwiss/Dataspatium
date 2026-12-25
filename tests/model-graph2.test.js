// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * More tests of Graf in the model view (tests/model-graph.test.js has the first): the keyboard between the nodes (P-96,
 * ui/bearbeta/graph-keys); IFC's 50 structures in Struktur and Poster (P-97, data/ifc-structures) and the EXPRESS-G notation (P-98), on a small IFC model (tests/fixtures/ifc-fixture.js).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  D.require('tests/harness').restores('dataspatium.theme');
  const fixtures = D.require('tests/fixtures/ifc');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 10000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  /** The view on a file's text alone, without a model view around it; `picked` gets the nodes chosen. */
  async function withGraph(text, fn, options = {}) {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1000px; height:700px; z-index:9000; display:flex; flex-direction:column; background:var(--dm-surface);';
    document.body.appendChild(root);
    const app = document.createElement('div');
    document.body.appendChild(app);
    let graph = null;
    try {
      const shell = await D.require('app').start(app);
      const picked = [];
      graph = D.require('ui/bearbeta/model-graph').create(shell.ctx, Object.assign({ choose: (n) => picked.push(n), isElement: () => false, show3d() {}, structure: () => 'spatial', changes: () => null, name: () => 'Prov' }, options));
      root.append(graph.el);
      const drawn = (label = 'the drawing') => waitFor(() => graph.cy && !graph.state.busy && graph.state.graph, 20000, label);
      await graph.show('graph2-' + Math.random(), async () => new TextEncoder().encode(text));
      await drawn();
      return await fn(graph, drawn, picked);
    } finally {
      if (graph) graph.destroy();
      root.remove(); app.remove();
    }
  }
  const structures = D.require('data/ifc-structures');
  const ifcStep = D.require('data/ifc-step');
  const idsOf = (text, name) => Array.from(text.matchAll(new RegExp('#(\\d+)=' + name + '\\(', 'g'))).map((m) => Number(m[1]));

  test('ifc links: by release and name, and none for anything but a plain name', (assert) => {
    const links = D.require('ui/bearbeta/ifc-links');
    assert.equal(links.of('IFC4X3', 'IfcWall').standard, 'https://ifc43-docs.standards.buildingsmart.org/IFC/RELEASE/IFC4x3/HTML/lexical/IfcWall.htm');
    assert.equal(links.of('IFC2X3', 'IfcWall').viewer, 'https://marwiss.github.io/IFC-Schema-Viewer/#/IFC2X3/IfcWall');
    for (const bad of ['', 'Wall', 'IfcWall/../x', 'IfcWall"', 'javascript:x']) assert.equal(links.of('IFC4', bad), null, bad);
    assert.equal(links.of(null, 'IfcWall'), null, 'no release, no link');
  });

  test('model graph: labels of neighbours in the overview keep apart, and the drawing takes the other theme as it stands', async (assert) => {
    await withGraph(fixtures.ifcText({ walls: 2 }), async (graph, drawn) => {
      await graph.setMode('overview'); await drawn();
      const boxes = graph.cy.nodes().map((n) => ({ id: n.id(), b: n.boundingBox({ includeLabels: true }) }));
      const over = boxes.flatMap((a, i) => boxes.slice(i + 1).filter((c) => Math.min(a.b.x2, c.b.x2) - Math.max(a.b.x1, c.b.x1) > 2 && Math.min(a.b.y2, c.b.y2) - Math.max(a.b.y1, c.b.y1) > 2).map((c) => a.id + ' over ' + c.id));
      assert.deepEqual(over, [], 'no label over another');
      const theme = D.require('ui/theme'); const was = theme.get(); const node = graph.cy.nodes()[0]; const at = JSON.stringify(node.position());
      try {
        theme.set('light'); const light = node.style('color'); theme.set('dark');
        assert.ok(node.style('color') !== light, 'the text in the dark theme\'s colour: ' + light + ', ' + node.style('color'));
        assert.equal(JSON.stringify(node.position()), at, 'nothing moved');
      } finally { theme.set(was); }
    });
  }, 60000);

  test('model graph: the whole graph gives way for the card of the node chosen, and one somebody has moved stays (G440)', async (assert) => {
    await withGraph(fixtures.ifcText({ walls: 2 }), async (graph) => {
      const cy = graph.cy; const list = cy.nodes(); const card = /** @type {HTMLElement} */ (graph.el.querySelector('[data-model-graph-card]'));
      // Wide and tall, with a node in the corner where the card comes.
      list.forEach((n, i) => { n.position(i === 0 ? { x: 0, y: 600 } : { x: 900 * i / (list.length - 1), y: i % 2 ? 0 : 600 }); });
      cy.emit('resize');
      const under = () => cy.nodes().filter((n) => { const b = n.renderedBoundingBox(); return b.x1 < card.offsetLeft + card.offsetWidth && b.y2 > card.offsetTop; }).length;
      list[list.length - 1].emit('tap');
      await waitFor(() => !card.hidden, 5000, 'the card'); assert.ok(under() > 0, 'a node lies under the card at first');
      await waitFor(() => under() === 0, 5000, 'the graph beside the card');
      const all = cy.elements().renderedBoundingBox(); assert.ok(all.x1 >= 0 && all.y1 >= 0 && all.x2 <= cy.width() && all.y2 <= cy.height(), 'and still all of it in view');
      cy.pan({ x: 5, y: 5 }); const moved = JSON.stringify(cy.pan()); list[0].emit('tap'); await wait(800);
      assert.equal(JSON.stringify(cy.pan()), moved, 'moved by hand: left as it is');
    });
  }, 60000);

  test('graph keys: the nearest node that way, straight ahead before to the side', (assert) => {
    const { nearest } = D.require('ui/bearbeta/graph-keys');
    const points = [{ id: 'right', x: 100, y: 10 }, { id: 'near-side', x: 20, y: 60 }, { id: 'left', x: -50, y: 0 }, { id: 'below', x: 5, y: 80 }];
    assert.equal(nearest({ x: 0, y: 0 }, [1, 0], points), 'right');
    assert.equal(nearest({ x: 0, y: 0 }, [-1, 0], points), 'left');
    assert.equal(nearest({ x: 0, y: 0 }, [0, 1], points), 'below', 'straight below before the nearer one to the side');
    assert.equal(nearest({ x: 0, y: 0 }, [0, -1], points), null, 'nothing above');
  });

  test('graph keys: one stop in the tab order, arrows between the nodes, Space unfolds, Enter chooses, Escape closes the card', async (assert) => {
    await withGraph(fixtures.ifcText({ walls: 2 }), async (graph, drawn, picked) => {
      const canvas = /** @type {HTMLElement} */ (graph.el.querySelector('[data-model-graph-canvas]'));
      const said = () => graph.el.querySelector('[data-model-graph-said]').textContent;
      const at = () => { const n = graph.cy.nodes('.dm-g-current'); return n.length === 1 ? n[0] : null; };
      const press = (key, more = {}) => canvas.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ key, bubbles: true, cancelable: true }, more)));
      assert.equal(canvas.tabIndex, 0, 'in the tab order');
      assert.ok(canvas.getAttribute('aria-label'), 'with a name');
      canvas.focus();
      assert.equal(at() && at().data('c'), 'IfcProject', 'the first node: the top of the tree');
      assert.ok(/IfcProject/.test(said()) && said().includes(t('model.graph.keys.near', { n: 1 })), 'said with its class and neighbours: ' + said());
      press('ArrowDown'); press('ArrowDown'); press('ArrowDown');
      assert.equal(at().data('c'), 'IfcBuildingStorey', 'down to a storey');
      const storey = at().id();
      assert.ok(said().includes(t('model.graph.keys.folded')), 'said to be folded');
      press(' ');
      await waitFor(() => graph.cy.nodes('.dm-g-group').nonempty(), 10000, 'the storey unfolded');
      await waitFor(() => at() && at().id() === storey && said().includes(t('model.graph.keys.open')), 5000, 'the storey still the current, said to be unfolded');
      press('ArrowRight'); press('ArrowLeft');
      press('Home');
      assert.equal(at().data('c'), 'IfcProject', 'Home: the first');
      const pan = graph.cy.pan('x');
      press('ArrowRight', { shiftKey: true });
      assert.ok(graph.cy.pan('x') < pan && at().data('c') === 'IfcProject', 'Shift with an arrow moves the view alone');
      press('Enter');
      await waitFor(() => picked.length === 1, 5000, 'chosen');
      const card = /** @type {HTMLElement} */ (graph.el.querySelector('[data-model-graph-card]'));
      assert.ok(!card.hidden, 'its card');
      assert.ok(Array.from(card.querySelectorAll('[data-ifc-link]')).every((x) => x.getAttribute('href').includes('fcProject') || x.getAttribute('href').includes('ifcproject') || x.getAttribute('href').endsWith('alphabeticalorder_entities.htm')) && card.querySelectorAll('[data-ifc-link]').length === 2, 'with links to the class in the standard and IFC-Schema-Viewer');
      press('Escape');
      assert.ok(card.hidden, 'Escape closes the card');
      canvas.blur();
      assert.equal(at(), null, 'no ring when the keyboard is elsewhere');
    });
  }, 60000);

  test('ifc structures: 50 with a name each, those a file has, and a structure\'s relationships with their attributes and inverses', async (assert) => {
    assert.equal(structures.STRUCTURES.length, 50);
    assert.equal(new Set(structures.STRUCTURES.map((x) => x.id)).size, 50, 'each once');
    assert.ok(structures.STRUCTURES.every((x) => structures.GROUPS.includes(x.group) && structures.label(x.id) !== 'model.ifcstructure.' + x.id), 'each in a group, with a name');
    const text = fixtures.ifcText({ walls: 60, spaces: true, doors: 2 });
    let asked = 0;
    const bytes = async () => { asked++; return new TextEncoder().encode(text); };
    const ask = (kind, fields) => ifcStep.graphAsk(kind, 'ifc-structures-test', bytes, fields);
    const one = (id, more) => ask('ifcStructure', Object.assign({ spec: structures.byId(id) }, more));
    try {
      const present = new Map((await ask('ifcStructures', { specs: structures.STRUCTURES })).present.map((x) => [x.id, x.count]));
      assert.equal(present.get('spatial-structure'), idsOf(text, 'IFCRELAGGREGATES').length, 'the aggregations of the spatial structure');
      assert.equal(present.get('openings'), idsOf(text, 'IFCRELVOIDSELEMENT').length || undefined, 'the openings');
      assert.ok(present.has('material-layers') && present.has('types') && present.has('properties') && present.has('objects'), 'layers, types, properties, objects');
      assert.ok(!present.has('infrastructure') && !present.has('ports') && !present.has('costs') && !present.has('alignment'), 'not what the file lacks, nor what its schema lacks');

      const spatial = await one('spatial-structure');
      const rels = spatial.nodes.filter((n) => n.rel);
      assert.equal(rels.length, present.get('spatial-structure'), 'each relationship a node');
      const agg = rels[0];
      const from = spatial.edges.find((e) => e.s === agg.id && /^RelatingObject/.test(e.type));
      assert.equal(from.type, 'RelatingObject · IsDecomposedBy', 'the attribute with the inverse that points back');
      assert.ok(spatial.edges.some((e) => e.type === 'RelatedObjects · Decomposes'), 'and the related');
      assert.ok(!spatial.nodes.some((n) => n.c === 'IfcWall'), 'no elements in it');

      const layers = await one('material-layers');
      assert.ok(layers.nodes.some((n) => n.c === 'IfcMaterialLayer') && layers.nodes.some((n) => n.c === 'IfcMaterial'), 'the usage down to the layers and their materials');
      assert.ok(layers.edges.some((e) => /^Material( |$)/.test(e.type) && e.o), 'IfcMaterialLayer.Material is optional');

      const walls = idsOf(text, 'IFCWALL');
      const contained = await one('spatial-containment', { reveal: [walls[59]] });
      const group = contained.nodes.find((n) => n.group && n.c === 'IfcWall');
      assert.ok(group && group.count === 59 && contained.nodes.some((n) => n.id === String(walls[59])), 'more than 50 alike in a group, the chosen beside it');
      const opened = await one('spatial-containment', { open: [group.id] });
      assert.equal(opened.nodes.filter((n) => n.c === 'IfcWall' && !n.group).length, 60, 'opened: all of the storey\'s');

      const placement = await one('placement', { ids: [walls[0]] });
      assert.equal(placement.nodes.filter((n) => n.c === 'IfcWall').length, 1, 'a structure without relationships is drawn from the chosen');
      assert.ok(placement.nodes.some((n) => n.c === 'IfcLocalPlacement'), 'its placement');

      const tree = await one('objects');
      const wall = tree.nodes.find((n) => n.c === 'IfcWall');
      assert.ok(wall && wall.count === 120 && tree.nodes.find((n) => n.c === 'IfcProduct').abs === 1, 'the classes with their number, the abstract ones marked');
      assert.ok(tree.edges.every((e) => e.sub), 'joined by inheritance');

      const all = await ask('records', { ids: [walls[0]], depth: 1 });
      const kept = await ask('records', { ids: [walls[0]], depth: 1, spec: structures.byId('types') });
      assert.deepEqual(kept.nodes.map((n) => n.c).sort(), ['IfcRelDefinesByType', 'IfcWall'], 'Poster kept to one structure');
      assert.ok(all.nodes.length > kept.nodes.length && all.edges.some((e) => e.type === 'OBJECT_PLACEMENT' && e.o) && all.edges.some((e) => e.type === 'RELATED_OBJECTS' && !e.o), 'all of them otherwise, the optional marked');
      assert.equal(asked, 1, 'the bytes sent once');
    } finally { ifcStep.graphStop(); }
  }, 60000);

  test('ifc structures: chosen in Struktur and Poster from the menu, drawn as EXPRESS-G, and in the exported picture', async (assert) => {
    const text = fixtures.ifcText({ walls: 2 });
    await withGraph(text, async (graph, drawn) => {
      const button = graph.tools.ownerDocument.createElement('div'); button.append(graph.tools); graph.el.append(button);
      assert.ok(!graph.tools.querySelector('[data-model-graph-ifc]'), 'no menu in Översikt');
      await graph.setMode('structure'); await drawn();
      const menu = graph.tools.querySelector('[data-model-graph-ifc]');
      assert.ok(menu, 'the menu in Struktur');
      await waitFor(() => graph.state.present, 10000, 'which the file has');
      const items = menu.items();
      assert.equal(items[0].checked, true, 'as the panel Struktur first');
      assert.ok(items.some((x) => x.separator && x.label === structures.groupLabel('association')), 'by group');
      const layers = items.find((x) => x.id === 'model-graph-ifc-material-layers');
      assert.ok(layers && /IfcMaterialLayerSet/.test(layers.tip) && Number(layers.hint) > 0, 'with their number and classes');
      layers.onSelect();
      await waitFor(() => graph.cy && graph.cy.nodes('.dm-g-rel').nonempty(), 10000, 'the relationships as nodes');
      const rel = graph.cy.nodes('.dm-g-rel')[0]; const layer = graph.cy.nodes().filter((n) => n.data('c') === 'IfcMaterialLayer')[0];
      assert.equal(rel.style('shape'), 'round-diamond', 'a rhombus');
      assert.equal(layer.style('shape'), 'rectangle', 'a box');
      const line = layer.connectedEdges().filter((e) => e.data('type').startsWith('Material') && e.data('source') === layer.id())[0];
      assert.ok(line.style('line-style') === 'dashed' && line.style('target-arrow-shape') === 'circle' && line.style('target-arrow-fill') === 'hollow', 'an optional attribute dashed, with an open circle');
      assert.equal(graph.state.note, t('model.graph.ifc.note', { name: structures.label('material-layers') }));
      const download = D.require('platform/files').download; let got = null;
      D.require('platform/files').download = () => {};
      try { got = await graph.exportImage('svg'); } finally { D.require('platform/files').download = download; }
      const svg = await got.blob.text();
      assert.ok(svg.includes('stroke-dasharray') && svg.includes('>IfcRelAssociatesMaterial</text>') && /MaterialLayers/.test(svg), 'the notation in the picture');

      graph.select([idsOf(text, 'IFCWALL')[0]]);
      await graph.setMode('records'); await drawn('Poster');
      assert.equal(graph.state.ifc, 'material-layers', 'Poster keeps to the same structure');
      assert.ok(graph.cy.nodes('.dm-g-rel').nonempty() && graph.cy.nodes().every((n) => ['IfcWall', 'IfcRelAssociatesMaterial', 'IfcMaterialLayerSetUsage', 'IfcMaterialLayerSet'].includes(n.data('c'))), 'only its records');
      const n = graph.cy.nodes().length;
      await graph.setIfc(''); await drawn();
      assert.ok(graph.cy.nodes().length > n, 'all of them again');
      await graph.setMode('near'); await drawn();
      assert.ok(!graph.tools.querySelector('[data-model-graph-ifc]'), 'no menu in Grannskap');
    });
  }, 60000);
})();

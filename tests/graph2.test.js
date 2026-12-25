// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Graphs II: editing as recipe steps (data/graph-ops) and Cypher writing clauses (analysis/cypher-write),
 * PageRank, communities, centrality and the force layout in the worker, graph charts (viz/graph-draw headless SVG,
 * the chart kind in viz/charts and viz/render), the Neo4j family (connector, record conversion, the browser with a
 * fake driver) and the graph view's editing buttons. Own test data only; nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  D.require('tests/harness').restores('dataspatium.theme');
  const olh = D.require('tests/ol-helpers');
  const graph = D.require('data/graph');
  const cypher = D.require('analysis/cypher');
  const cypherWrite = D.require('analysis/cypher-write');
  const measures = D.require('analysis/graph');
  const recipes = D.require('data/recipes');
  const datasets = D.require('data/datasets');
  const draw = D.require('viz/graph-draw');
  const charts = D.require('viz/charts');
  const render = D.require('viz/render');
  const neo4j = D.require('api/families/neo4j');
  const families = D.require('api/families/databases');
  const connectors = D.require('api/connectors');
  const secrets = D.require('api/secrets');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const SAMPLE = () => ({ directed: true, nodes: [
    { id: 'p1', label: 'Person', name: 'Anna', properties: { name: 'Anna', age: 34 } }, { id: 'p2', label: 'Person', name: 'Bo', properties: { name: 'Bo', age: 41 } },
    { id: 'p3', label: 'Person', name: 'Cecilia', properties: { name: 'Cecilia', age: 29 } }, { id: 'c1', label: 'City', name: 'Stockholm', properties: { name: 'Stockholm' } },
  ], edges: [
    { id: 'e1', source: 'p1', target: 'p2', type: 'KNOWS', properties: { since: 2001 } }, { id: 'e2', source: 'p2', target: 'p3', type: 'KNOWS', properties: {} },
    { id: 'e3', source: 'p1', target: 'c1', type: 'LIVES_IN', properties: {} }, { id: 'e4', source: 'p3', target: 'c1', type: 'LIVES_IN', properties: {} },
  ] });
  const ids = []; const chartIds = []; const connIds = [];
  async function sampleDataset(name) { const meta = await graph.createGraphDataset({ name: name || 'Graf II', graph: SAMPLE() }); ids.push(meta.id); return meta; }
  const count = async (id, q) => (await cypher.run(id, q)).rows[0][0];

  test('graph2: editing steps add, change, connect, merge and remove nodes and edges; every step is logged and undoable', async (assert) => {
    const meta = await sampleDataset('Redigering');
    await recipes.apply(meta.id, 'graph_add_node', { id: 'p4', etikett: 'Person', namn: 'David', egenskaper: 'age: 50\ncity: Malmö' });
    let n = await graph.nodes(meta.id, { ids: ['p4'] });
    assert.equal(n[0].name, 'David'); assert.equal(n[0].properties.age, 50); assert.equal(n[0].properties.city, 'Malmö');
    const added = await recipes.apply(meta.id, 'graph_add_edge', { kalla: 'p4', mal: 'p1', typ: 'KNOWS', egenskaper: '{"since": 2015}' });
    assert.ok(added.id && /^e\d+$/.test(added.id), 'edge id made: ' + added.id);
    assert.equal(await count(meta.id, "MATCH (a {id: 'p4'})-[r:KNOWS]->(b) RETURN count(*)"), 1);
    await recipes.apply(meta.id, 'graph_set_node', { ids: ['p1', 'p2'], egenskaper: 'vip: true', remove: 'age' });
    n = await graph.nodes(meta.id, { ids: ['p1'] });
    assert.equal(n[0].properties.vip, true); assert.equal(n[0].properties.age, undefined); assert.equal(n[0].properties.name, 'Anna');
    await recipes.apply(meta.id, 'graph_set_edge', { ids: ['e1'], typ: 'FRIENDS', egenskaper: 'weight: 2' });
    const e1 = (await graph.edges(meta.id, { type: 'FRIENDS' }))[0];
    assert.ok(e1 && e1.id === 'e1' && e1.properties.weight === 2 && e1.properties.since === 2001, JSON.stringify(e1));
    const merged = await recipes.apply(meta.id, 'graph_merge_nodes', { ids: ['p4'], into: 'p1' });
    assert.equal(merged.rows, 1);
    assert.equal((await graph.nodes(meta.id, { ids: ['p4'] })).length, 0, 'p4 gone');
    assert.equal(await count(meta.id, "MATCH (a {id: 'p1'})-[r]->(b {id: 'p1'}) RETURN count(*)"), 0, 'self-loop from the merge dropped');
    n = await graph.nodes(meta.id, { ids: ['p1'] });
    assert.equal(n[0].properties.city, 'Malmö', 'missing property filled from the merged node');
    const err = await recipes.apply(meta.id, 'graph_delete_nodes', { ids: ['c1'], detach: false }).catch((e) => e);
    assert.ok(err instanceof Error && /kanter|edges/.test(err.message), 'attached node needs detach: ' + (err && err.message));
    const del = await recipes.apply(meta.id, 'graph_delete_nodes', { ids: ['c1'], detach: true });
    assert.equal(del.rows, 1); assert.equal(del.edges, 2);
    await recipes.apply(meta.id, 'graph_delete_edges', { ids: ['e2'] });
    await datasets.flushSaves();
    const after = await datasets.get(meta.id);
    assert.equal(after.rowCount, 3); assert.equal(after.graph.edges, 1, 'meta.graph refreshed: ' + JSON.stringify(after.graph));
    assert.deepEqual(after.graph.labels.map((l) => l.name), ['Person']);
    const log = await datasets.log(meta.id);
    assert.ok(log.filter((e) => e.action === 'op' && /^graph_/.test((e.details || {}).op)).length >= 7, 'steps logged: ' + log.length);
    assert.ok(recipes.canUndo(meta.id), 'undoable');
    await recipes.undo(meta.id);
    await datasets.flushSaves();
    assert.equal((await datasets.get(meta.id)).graph.edges, 2, 'undo restored the edge');
    const steps = await recipes.steps(meta.id);
    assert.ok(steps.some((s) => s.op === 'graph_add_node'), 'recipe lists the graph steps');
    const sql = await recipes.toSQL(meta.id);
    assert.ok(/INSERT INTO data/.test(sql) && /DELETE FROM _edges/.test(sql), 'SQL export mentions the graph tables');
    return 'ok';
  });

  test('graph2: Cypher CREATE, MERGE, SET, REMOVE and DELETE become recipe steps', async (assert) => {
    const meta = await sampleDataset('Cypher-skrivning');
    assert.ok(cypherWrite.isWrite("CREATE (n:Person {name: 'X'})") && cypherWrite.isWrite("MATCH (n) SET n.x = 1") && !cypherWrite.isWrite("MATCH (n) WHERE n.name = 'SET' RETURN n"), 'write detection');
    let w = await cypherWrite.execute(meta.id, "CREATE (d:Person {id: 'p4', name: 'David', age: 50}), (e:Person {id: 'p5', name: 'Eva'}), (d)-[:KNOWS {since: 2020}]->(e)");
    assert.equal(w.steps, 3); assert.equal(w.nodes, 2); assert.equal(w.edges, 1);
    assert.equal(await count(meta.id, "MATCH (a:Person {name: 'David'})-[r:KNOWS]->(b {name: 'Eva'}) RETURN r.since"), 2020);
    w = await cypherWrite.execute(meta.id, "MATCH (a:Person {name: 'Anna'}), (b:Person {name: 'Eva'}) CREATE (a)-[:KNOWS]->(b)");
    assert.equal(w.steps, 1); assert.equal(await count(meta.id, "MATCH (a {id: 'p1'})-[:KNOWS]->(b {id: 'p5'}) RETURN count(*)"), 1);
    w = await cypherWrite.execute(meta.id, "MATCH (n:Person) WHERE n.age > 40 SET n.senior = true, n:Senior");
    assert.equal(w.steps, 1); assert.equal(w.matched, 2, 'Bo and David matched: ' + w.matched);
    const seniors = await graph.nodes(meta.id, { label: 'Senior' });
    assert.deepEqual(seniors.map((n) => n.name).sort(), ['Bo', 'David']); assert.equal(seniors[0].properties.senior, true);
    w = await cypherWrite.execute(meta.id, "MERGE (c:City {id: 'c1', name: 'Stockholm'})");
    assert.equal(w.steps, 0, 'existing node: nothing created');
    w = await cypherWrite.execute(meta.id, "MERGE (c:City {id: 'c2', name: 'Göteborg'})");
    assert.equal(w.steps, 1);
    w = await cypherWrite.execute(meta.id, "MATCH (n:Person {name: 'Anna'}) REMOVE n.age");
    assert.equal((await graph.nodes(meta.id, { ids: ['p1'] }))[0].properties.age, undefined);
    w = await cypherWrite.execute(meta.id, "MATCH (a {id: 'p1'})-[r:KNOWS]->(b {id: 'p2'}) DELETE r");
    assert.equal(w.edges, 1); assert.equal(await count(meta.id, "MATCH (a {id: 'p1'})-[:KNOWS]->(b {id: 'p2'}) RETURN count(*)"), 0);
    const blocked = await cypherWrite.execute(meta.id, "MATCH (n {id: 'c1'}) DELETE n").catch((e) => e);
    assert.ok(blocked instanceof Error, 'DELETE of an attached node fails without DETACH');
    w = await cypherWrite.execute(meta.id, "MATCH (n {id: 'c1'}) DETACH DELETE n");
    assert.equal(w.nodes, 1); assert.equal((await graph.nodes(meta.id, { ids: ['c1'] })).length, 0);
    const none = await cypherWrite.execute(meta.id, 'MATCH (n) RETURN n').catch((e) => e);
    assert.ok(none instanceof Error && /CREATE/.test(none.message), 'no writing part is explained');
    await datasets.flushSaves();
    const after = await datasets.get(meta.id);
    assert.equal(after.graph.labels.find((l) => l.name === 'Senior').count, 2, 'labels recounted');
    return 'ok';
  });

  test('graph2: PageRank, communities, centrality and the force layout come from the worker', async (assert) => {
    const meta = await sampleDataset('Mått II');
    const pr = await measures.pagerank(meta.id);
    const total = pr.reduce((s, r) => s + r[1], 0);
    assert.ok(Math.abs(total - 1) < 1e-6, 'ranks sum to 1: ' + total);
    const byId = Object.fromEntries(pr);
    assert.ok(byId.c1 > byId.p1 && byId.p3 > byId.p1, 'the city (two in-edges) outranks Anna (none): ' + JSON.stringify(byId));
    const comm = await measures.communities(meta.id);
    assert.equal(comm.members.length, 4); assert.ok(comm.count >= 1 && comm.sizes[0] >= 2, JSON.stringify(comm));
    const ce = await measures.centrality(meta.id);
    const c = Object.fromEntries(ce.map((r) => [r[0], r]));
    assert.ok(c.p2[2] > 0, 'Bo lies between Anna and Cecilia: ' + JSON.stringify(c.p2));
    assert.ok(c.p1[1] > 0 && c.p1[1] <= 1, 'closeness in range: ' + c.p1[1]);
    const pos = await measures.layout(meta.id, { iterations: 30, save: true });
    assert.equal(pos.length, 4); assert.ok(pos.every((p) => Number.isFinite(p[1]) && Number.isFinite(p[2])), 'finite positions');
    const d12 = Math.hypot(pos[0][1] - pos[1][1], pos[0][2] - pos[1][2]);
    assert.ok(d12 > 1, 'nodes spread out: ' + d12);
    const cached = await graph.layoutGet(meta.id);
    assert.equal(cached.size, 4, 'layout saved to the dataset');
    return 'ok';
  });

  test('graph2: graph charts draw headless SVG, export, join the chart kinds and render into a container', async (assert) => {
    const meta = await sampleDataset('Diagramgraf');
    const def = Object.assign(draw.defaultDef(meta), { mode: 'whole' });
    const svg = await draw.toSvg(def, { width: 400, height: 300 });
    assert.ok(/^<svg/.test(svg) && (svg.match(/<circle/g) || []).length === 4 && (svg.match(/<line/g) || []).length === 4 && /Cecilia/.test(svg), 'whole graph SVG');
    const focus = Object.assign(draw.defaultDef(meta), { mode: 'focus', focus: ['p1', 'p2', 'c1'] });
    const svg2 = await draw.toSvg(focus, { width: 400, height: 300 });
    assert.equal((svg2.match(/<circle/g) || []).length, 3, 'focus SVG has three nodes');
    assert.ok(charts.KINDS.includes('graph'));
    const record = charts.create('graph', meta, 'Graf som diagram');
    record.graph = def;
    const saved = await charts.save(record); chartIds.push(saved.id);
    const exported = charts.exportJson(saved);
    assert.ok(/"kind": "graph"/.test(exported) && /"mode": "whole"/.test(exported), exported.slice(0, 200));
    const png = await render.toBlob(saved, 'png', { width: 300 });
    assert.ok(png.size > 500 && png.type === 'image/png', 'PNG ' + png.size);
    const svgBlob = await render.toBlob(saved, 'svg', { width: 300 });
    assert.ok(/<svg/.test(await svgBlob.text()));
    const html = await draw.htmlFor('g1', saved, { width: 300 });
    assert.ok(/<div id="g1" class="dm-graph-html"><svg/.test(html), 'inline SVG for published pages');
    const holder = document.createElement('div'); holder.style.cssText = 'position:absolute; left:-10000px; width:600px; height:400px;'; document.body.appendChild(holder);
    try {
      const hd = await render.renderInto(saved, holder, {});
      assert.equal(hd.kind, 'graph'); assert.equal(hd.info.nodes, 4); assert.ok(hd.legend.length === 2, 'legend');
      await waitFor(() => holder.querySelector('canvas'), 10000, 'sigma canvas');
      assert.ok(Array.from(holder.querySelectorAll('canvas')).every((c) => c.getBoundingClientRect().width > 0), 'the sigma canvases have their width on screen');
      const live = await hd.svg();
      assert.ok((live.match(/<circle/g) || []).length === 4, 'SVG from the live positions');
      hd.finalize();
    } finally { holder.remove(); }
    const imported = await charts.importJson(exported); chartIds.push(imported.id);
    assert.equal(imported.kind, 'graph'); assert.equal(imported.graph.datasetId, meta.id, 'dataset matched by name on import');
    return 'ok';
  });

  test('graph2: a graph drawn again keeps its nodes where they stood, with a new one beside its neighbour', async (assert) => {
    const meta = await sampleDataset('Platsgraf');
    const holder = document.createElement('div'); holder.style.cssText = 'position:absolute; left:-10000px; width:600px; height:400px;'; document.body.appendChild(holder);
    const def = Object.assign(draw.defaultDef(meta), { mode: 'focus', focus: ['p1', 'p2', 'p3', 'c1'], layout: 'fcose' });
    const places = new Map([['p1', [0, 0]], ['p2', [100, 0]], ['p3', [100, 100]]]);
    let hd = null;
    try {
      hd = await draw.render(holder, def, { places });
      const at = Object.fromEntries(hd.positions().map((p) => [p[0], [Math.round(p[1]), Math.round(p[2])]]));
      assert.deepEqual([at.p1, at.p2, at.p3], [[0, 0], [100, 0], [100, 100]], 'they stand still');
      assert.ok(Math.min(...[at.p1, at.p3].map((p) => Math.hypot(at.c1[0] - p[0], at.c1[1] - p[1]))) < 82 && Object.entries(at).every(([k, p]) => k === 'c1' || Math.hypot(at.c1[0] - p[0], at.c1[1] - p[1]) > 60), 'the new one near a neighbour, on no other: ' + at.c1);
      hd.destroy(); hd = await draw.render(holder, Object.assign({}, def, { mode: 'whole' }));
      assert.ok(hd.sigma.getGraph().getNodeAttribute('p1', 'size') >= hd.sigma.getSetting('labelRenderedSizeThreshold'), 'the whole of a small graph has room for its names');
      // A node is drawn to another place with the pointer, and the others stand still (G525).
      const G = hd.sigma.getGraph(); const at2 = (n) => [G.getNodeAttribute(n, 'x'), G.getNodeAttribute(n, 'y')]; const was = [at2('p1'), at2('p2')]; let stopped = 0;
      const to = { x: 120, y: 80 }; const want = hd.sigma.viewportToGraph(to);
      hd.sigma.emit('moveBody', { event: to, preventSigmaDefault: () => { stopped++; } }); assert.deepEqual([at2('p1'), stopped], [was[0], 0], 'nothing without a node in hand');
      hd.sigma.emit('downNode', { node: 'p1' }); hd.sigma.emit('moveBody', { event: to, preventSigmaDefault: () => { stopped++; } }); hd.sigma.emit('upNode', { node: 'p1' });
      hd.sigma.emit('moveBody', { event: { x: 5, y: 5 }, preventSigmaDefault: () => { stopped++; } });
      assert.ok(Math.hypot(at2('p1')[0] - want.x, at2('p1')[1] - want.y) < 1e-6 && stopped === 1, JSON.stringify([at2('p1'), want, stopped])); assert.deepEqual(at2('p2'), was[1]);
      assert.deepEqual(hd.positions().find((p) => p[0] === 'p1').slice(1, 3).map(Math.round), at2('p1').map(Math.round), 'and that is what Spara layout keeps');
    } finally { if (hd) hd.destroy(); holder.remove(); }
    return 'ok';
  });

  test('graph2: the whole of a small graph is shown with its names inside the view, also when it is fitted again (G590)', async (assert) => {
    const meta = await sampleDataset('Namn vid kanten'); const all = await graph.nodes(meta.id, {});
    await recipes.apply(meta.id, 'graph_set_node', { ids: ['p2'], namn: 'Den östligaste noden med ett långt namn' });
    await graph.layoutSet(meta.id, all.map((n, i) => [n.id, n.id === 'p2' ? 500 : i * 40, n.id === 'p2' ? 0 : i * 90]));
    const holder = document.createElement('div'); holder.style.cssText = 'position:absolute; left:-10000px; width:600px; height:400px;'; document.body.appendChild(holder); let hd = null;
    try {
      hd = await draw.render(holder, Object.assign(draw.defaultDef(meta), { mode: 'whole', layout: 'fcose' })); const s = hd.sigma; const pen = document.createElement('canvas').getContext('2d');
      const outside = () => { pen.font = `${s.getSetting('labelWeight')} ${s.getSetting('labelSize')}px ${s.getSetting('labelFont')}`; const { width, height } = s.getDimensions();
        return s.getGraph().mapNodes((id, a) => { const p = s.graphToViewport(a); const end = p.x + a.size + 3 + pen.measureText(a.label).width; return p.x - a.size < 0 || end > width || p.y < 0 || p.y > height ? `${a.label}: ${Math.round(p.x)}–${Math.round(end)} of ${width}` : ''; }).filter(Boolean); };
      s.refresh(); assert.ok(s.getGraph().mapNodes((_id, a) => a.label).some((x) => x.startsWith('Den östligaste')), 'the long name'); assert.deepEqual(outside(), [], 'as it is drawn');
      s.getCamera().setState({ x: 0.2, ratio: 0.5 }); hd.fit(); await waitFor(() => !s.getCamera().isAnimated(), 5000, 'fitted'); await new Promise((r) => setTimeout(r, 100)); s.refresh();
      assert.deepEqual(outside(), [], 'fitted again');
    } finally { if (hd) hd.destroy(); holder.remove(); }
    return 'ok';
  });

  test('graph2: the names in a graph follow the theme when it is changed while the graph is shown', async (assert) => {
    const theme = D.require('ui/theme'); const before = theme.get(); const meta = await sampleDataset('Temagraf');
    const holder = document.createElement('div'); holder.style.cssText = 'position:absolute; left:-10000px; width:600px; height:400px;'; const probe = document.createElement('span'); probe.style.color = 'var(--dm-text)'; document.body.append(holder, probe);
    const drawn = [];
    try {
      theme.set('light');
      const focus = await draw.render(holder, Object.assign(draw.defaultDef(meta), { mode: 'focus', focus: ['p1', 'p2', 'c1'] })); drawn.push(focus);
      const colour = () => String(focus.cy.nodes()[0].style('color')).replace(/ /g, ''); const token = () => getComputedStyle(probe).color.replace(/ /g, '');
      const light = colour(); assert.equal(light, token());
      const lum = (c) => { const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const edge = () => { probe.style.backgroundColor = 'var(--dm-surface)'; const [a, b] = [String(focus.cy.edges()[0].style('line-color')), getComputedStyle(probe).backgroundColor].map((x) => lum((x.match(/[\d.]+/g) || []).slice(0, 3).map(Number))); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
      const edges = [edge()];
      theme.set('dark');
      assert.ok(colour() === token() && colour() !== light, `${light} became ${colour()}`);
      edges.push(edge());
      focus.setLabels(false); theme.set('light');
      assert.ok(edges.length === 2 && edges.every((x) => x >= 3), 'an edge stands out from the surface in both themes (P-939): ' + edges.join(', '));
      assert.deepEqual([colour(), focus.cy.nodes()[0].style('label')], [light, ''], 'names that are off stay off');
      focus.destroy(); theme.set('dark');
      const whole = await draw.render(holder, Object.assign(draw.defaultDef(meta), { mode: 'whole' })); drawn.push(whole);
      const was = whole.sigma.getSetting('labelColor').color; theme.set('light');
      assert.ok(was !== whole.sigma.getSetting('labelColor').color, 'the whole graph too');
    } finally { for (const h of drawn) h.destroy(); theme.set(before); holder.remove(); probe.remove(); }
    return 'ok';
  });

  test('graph2: ForceAtlas2 separates two groups and settles the same each time, as Cytoscape\'s layout forceatlas2 too', async (assert) => {
    const fa2 = D.require('viz/forceatlas2');
    // Two groups of five, each fully connected, joined by one edge.
    const edges = [];
    for (const base of [0, 5]) for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) edges.push([base + i, base + j]);
    edges.push([0, 5]);
    const pos = fa2.layout(10, edges, { iterations: 200 });
    assert.ok(pos.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1])), 'finite positions');
    const centre = (from) => [0, 1].map((k) => pos.slice(from, from + 5).reduce((sum, p) => sum + p[k], 0) / 5);
    const spread = (from) => { const c = centre(from); return Math.max(...pos.slice(from, from + 5).map((p) => Math.hypot(p[0] - c[0], p[1] - c[1]))); };
    const apart = Math.hypot(centre(0)[0] - centre(5)[0], centre(0)[1] - centre(5)[1]);
    assert.ok(apart > spread(0) && apart > spread(5), 'the groups lie apart: ' + JSON.stringify({ apart, a: spread(0), b: spread(5) }));
    assert.deepEqual(fa2.layout(10, edges, { iterations: 200 }), pos, 'the same graph, the same picture');
    await draw.ensureCytoscape();
    const cy = globalThis.cytoscape({ headless: true, elements: [0, 1, 2, 3].map((i) => ({ data: { id: 'n' + i } })).concat([[0, 1], [1, 2], [2, 3]].map(([a, b]) => ({ data: { id: `e${a}${b}`, source: 'n' + a, target: 'n' + b } }))) });
    try {
      cy.layout(draw.layoutOptions('forceatlas2')).run();
      const xs = cy.nodes().map((n) => n.position('x'));
      assert.ok(new Set(xs.map((x) => Math.round(x))).size > 1 && xs.every(Number.isFinite), 'laid out by Cytoscape: ' + xs.join(', '));
    } finally { cy.destroy(); }
    assert.ok(draw.LAYOUTS.includes('forceatlas2') && t('graph.layout.forceatlas2') !== 'graph.layout.forceatlas2', 'in the list of layouts');
    return 'ok';
  });

  test('graph2: Rita kanter draws an edge from one node to another with the mouse, and the graph view adds it as a step', async (assert) => {
    const meta = await graph.createGraphDataset({ name: 'Ritgraf', graph: SAMPLE() });
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute; left:-10000px; width:600px; height:400px;';
    document.body.appendChild(box);
    let handle = null;
    try {
      handle = await draw.render(box, { datasetId: meta.id, mode: 'focus', focus: ['p1', 'p2', 'p3', 'c1'], layout: 'grid', labels: true });
      const asked = [];
      assert.ok(handle.edgeTool.set(true, (a, b) => asked.push([a, b])), 'on in the drawing');
      assert.ok(handle.cy.autoungrabify() && !handle.cy.userPanningEnabled(), 'nodes stand still and the view does not pan');
      // The mouse's path through Cytoscape's events: a press on p1, a drag, and a release over c1.
      const p1 = handle.cy.getElementById('p1'); const c1 = handle.cy.getElementById('c1');
      p1.emit({ type: 'tapstart', position: Object.assign({}, p1.position()) });
      assert.ok(handle.cy.getElementById('dm-ghost-edge').nonempty(), 'a line follows the pointer');
      handle.cy.emit({ type: 'tapdrag', position: { x: 10, y: 10 } });
      assert.deepEqual(handle.cy.getElementById('dm-ghost').position(), { x: 10, y: 10 });
      c1.emit({ type: 'tapend', position: Object.assign({}, c1.position()) });
      assert.deepEqual(asked, [['p1', 'c1']], 'the two nodes');
      assert.ok(handle.cy.getElementById('dm-ghost').empty(), 'the line gone');
      // Let go on empty ground or on the same node: nothing.
      assert.ok(handle.edgeTool.start('p2') && !handle.edgeTool.end(null) && handle.edgeTool.start('p2') && !handle.edgeTool.end('p2'), 'nothing');
      assert.equal(asked.length, 1);
      handle.edgeTool.set(false);
      assert.ok(handle.cy.userPanningEnabled() && !handle.edgeTool.start('p1'), 'off again');
    } finally {
      if (handle) handle.destroy();
      box.remove();
      await datasets.remove(meta.id).catch(() => {});
    }
    return 'ok';
  });

  test('graph2: a Neo4j source is a database family; records become a table and a graph; the browser runs a query with a fake driver', async (assert) => {
    const r = await families.createConnector('neo4j', { baseUrl: 'neo4j+s://demo.databases.neo4j.io/', database: 'neo4j', username: 'neo4j', password: 'hemligt' }, { discover: false });
    connIds.push(r.connector.id);
    assert.equal(r.connector.family.type, 'neo4j'); assert.equal(r.connector.family.database, 'neo4j'); assert.equal(r.connector.baseUrl, 'neo4j+s://demo.databases.neo4j.io'); assert.equal(r.connector.auth.type, 'basic'); assert.equal(r.connector.level, 2);
    assert.equal(secrets.get(r.connector.id).password, 'hemligt'); assert.ok(!JSON.stringify(r.connector).includes('hemligt'));
    assert.ok(neo4j.isNeo4j(r.connector));
    // Records as the driver shapes them (identity, labels, properties; start/end for relationships).
    const int = (n) => ({ low: n, high: 0, toNumber: () => n, inSafeRange: () => true });
    const node = (id, label, props) => ({ identity: int(id), labels: [label], properties: props, elementId: String(id) });
    const rel = (id, a, b, type, props) => ({ identity: int(id), start: int(a), end: int(b), type, properties: props, startNodeElementId: String(a), endNodeElementId: String(b) });
    const rec = (obj) => ({ keys: Object.keys(obj), get: (k) => obj[k] });
    const fake = { isNode: (v) => !!(v && v.labels), isRelationship: (v) => !!(v && v.type && v.start !== undefined), isPath: (v) => !!(v && v.segments), isInt: (v) => !!(v && v.low !== undefined && typeof v.toNumber === 'function') };
    const records = [rec({ n: node(1, 'Person', { name: 'Anna', age: int(34) }), r: rel(10, 1, 2, 'KNOWS', { since: int(2001) }), m: node(2, 'Person', { name: 'Bo' }), antal: int(3) }), rec({ n: node(2, 'Person', { name: 'Bo' }), r: rel(11, 2, 3, 'LIVES_IN', {}), m: node(3, 'City', { name: 'Stockholm' }), antal: int(1) })];
    const table = neo4j.recordsToTable(records, fake);
    assert.deepEqual(table.columns, ['n', 'r', 'm', 'antal', 'n.name', 'n.age', 'r.since', 'm.name']);
    assert.deepEqual(table.rows[0].slice(0, 4), ['1', '10', '2', 3]); assert.equal(table.rows[0][4], 'Anna'); assert.equal(table.rows[0][5], 34); assert.equal(table.rows[0][6], 2001);
    assert.equal(table.graph.nodes.length, 3); assert.equal(table.graph.edges.length, 2); assert.equal(table.graph.nodes[0].label, 'Person'); assert.equal(table.graph.edges[1].type, 'LIVES_IN');
    // The temporal values and the points of the driver as it ships: its minified classes have no names to go by.
    const real = await neo4j.ensureDriver();
    const own = real.types;
    const spoken = neo4j.recordsToTable([rec({ dag: new own.Date(2024, 2, 29), tid: new own.DateTime(2024, 2, 29, 13, 5, 0, 0, 3600), lokal: new own.LocalDateTime(2024, 2, 29, 13, 5, 0, 0), tiden: new own.Duration(1, 2, 3, 0), stor: real.int('9007199254740993') })], real);
    assert.deepEqual(spoken.rows[0], ['2024-02-29', '2024-02-29T13:05:00+01:00', '2024-02-29T13:05:00', 'P1M2DT3S', '9007199254740993'], JSON.stringify(spoken.rows[0]));
    // The browser with a fake driver: consent (granted in the test page), a query, a saved graph.
    const sessions = [];
    const prev = globalThis.neo4j;
    globalThis.neo4j = Object.assign({ driver: (url, auth, opts) => ({ session: (o) => { sessions.push({ url, auth, o }); return { run: (text) => { const list = /LIMIT 1/.test(text) ? records.slice(0, 1) : records; return { [Symbol.asyncIterator]() { let i = 0; return { next: async () => (i < list.length ? { value: list[i++], done: false } : { value: undefined, done: true }), return: async () => ({ value: undefined, done: true }) }; }, keys: async () => [], summary: async () => ({ counters: { updates: () => ({}) }, database: { name: o.database } }) }; }, close: async () => {} }; }, close: async () => {} }), auth: { basic: (u, p) => ({ u, p }) }, session: { READ: 'READ' } }, fake);
    try {
      const out = await neo4j.run(r.connector, 'MATCH (n)-[r]->(m) RETURN n, r, m, 3 AS antal');
      assert.equal(out.rows.length, 2); assert.equal(sessions[0].url, 'neo4j+s://demo.databases.neo4j.io'); assert.equal(sessions[0].auth.u, 'neo4j'); assert.equal(sessions[0].o.database, 'neo4j');
      const view = D.require('ui/api/neo4j-view').create({ connector: r.connector, log() {}, onDataset: (m) => ids.push(m.id) });
      view.start();
      view.state.query = 'MATCH (n)-[r]->(m) RETURN n, r, m, 3 AS antal';
      await view.run();
      assert.ok(view.state.result && view.state.result.graph && view.state.result.graph.nodes.length === 3, 'result with a graph: ' + view.state.error);
      assert.ok(view.el.querySelector('dm-table'), 'table shown');
      await view.saveGraph('Neo4j-graf');
      const saved = (await datasets.list()).find((d) => d.name === 'Neo4j-graf');
      assert.ok(saved && saved.kind === 'graph' && saved.graph.edges === 2 && saved.source.cypher, 'graph dataset saved from Neo4j: ' + JSON.stringify(saved && saved.source));
    } finally { globalThis.neo4j = prev; }
    const noCreds = Object.assign({}, r.connector, { id: 'neo4j-without-creds' });
    const err = await neo4j.run(noCreds, 'MATCH (n) RETURN n').catch((e) => e);
    assert.ok(err instanceof Error && /Autentisering|Authentication|lösenord|password/i.test(err.message), 'missing credentials explained: ' + (err && err.message));
    return 'ok';
  });

  test('graph2: the graph view edits through its buttons and the Graf tab has the new tools', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    let meta = null;
    const buttonByText = (text) => Array.from(root.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === text);
    const tabByText = (text) => /** @type {any} */ (Array.from(root.querySelectorAll('.dm-center dm-tabs [role="tab"]')).find((e) => e.textContent.trim() === text));
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      meta = await graph.createGraphDataset({ name: 'UI-graf II', graph: SAMPLE() });
      await waitFor(() => shell.store.get().datasets.find((d) => d.id === meta.id), 5000, 'dataset in store');
      shell.activate('bearbeta');
      shell.store.set({ selectedId: meta.id });
      await waitFor(() => root.querySelector('.dm-graph-view canvas'), 20000, 'graph canvas');
      assert.ok(root.querySelector('.dm-toolrow [data-graph-tool="add"]') && root.querySelector('.dm-toolrow [data-graph-save-chart]'), 'edit and save-chart buttons');
      // A node added through the dialog: refused without a name, drawn among the others, taken back and put back in the bar.
      const idle = () => waitFor(() => !root.querySelector('.dm-right dm-progress'), 20000, 'the graph drawn');
      const nodes = async () => (await graph.nodes(meta.id, {})).length;
      const until = async (n) => { const t0 = performance.now(); while (await nodes() !== n) { if (performance.now() - t0 > 20000) throw new Error('timeout waiting for ' + n + ' nodes'); await wait(50); } await idle(); };
      assert.ok((await olh.toolStatus(root, 'undo')).off, 'nothing to take back');
      root.querySelector('.dm-toolrow [data-graph-tool="add"]').click();
      const dialog = await waitFor(() => document.querySelector('dialog[open]'), 5000, 'the form');
      const fields = /** @type {any[]} */ (Array.from(dialog.querySelectorAll('dm-input')));
      const press = () => { const e = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }); fields[2].querySelector('input').dispatchEvent(e); };
      press(); await wait(100);
      assert.ok(dialog.open && await nodes() === 4, 'a node without a name or an id is not made');
      fields[2].value = 'Disa'; press();
      await until(5);
      await waitFor(() => /Disa/.test(root.querySelector('.dm-right').textContent), 20000, 'the new node as the one shown');
      await olh.tool(root, 'undo', 10000); await until(4);
      await olh.tool(root, 'redo', 10000); await until(5);
      await olh.tool(root, 'undo', 10000); await until(4);
      // The drawing follows the step a moment later.
      await waitFor(() => { const reg = /** @type {any} */ (root.querySelector('.dm-graph-view') || {})._cyreg; return reg && reg.cy && reg.cy.nodes().length && !reg.cy.nodes().some((n) => n.data('namn') === 'Disa'); }, 20000, 'the drawing after the undo');
      await idle();
      // An id that is taken keeps the form with what was written.
      root.querySelector('.dm-toolrow [data-graph-tool="add"]').click();
      const again = await waitFor(() => document.querySelector('dialog[open]'), 5000, 'the form again');
      const [idIn] = /** @type {any[]} */ (Array.from(again.querySelectorAll('dm-input')));
      const taken = (await graph.nodes(meta.id, { limit: 1 }))[0].id; idIn.value = taken;
      /** @type {HTMLElement} */ (again.querySelector('.dm-dialog-actions dm-button[variant="primary"] button')).click();
      await waitFor(() => document.body.textContent.includes(t('graph.op.err.exists', { id: taken })), 5000, 'the taken id told');
      assert.ok(again.open && idIn.value === taken && await nodes() === 4, 'the form stays');
      /** @type {HTMLElement} */ (again.querySelector('.dm-dialog-actions dm-button button')).click(); await waitFor(() => !document.querySelector('dialog[open]'), 5000, 'the form closed');
      // Several marked at once can be taken away, joined or merged, and the inspector says which.
      const cy = () => ((/** @type {any} */ (root.querySelector('.dm-graph-view')) || {})._cyreg || {}).cy; const tool = (id) => /** @type {any} */ (root.querySelector(`[data-graph-tool="${id}"]`));
      let some = /** @type {any} */ (null);
      const listed = await waitFor(() => {
        // Marked in the drawing that stands: one that is drawn anew has nothing marked, and for a moment there is none.
        if (!cy()) return null;
        if (!some || some.cy() !== cy()) { some = cy().nodes().filter((n) => n.data('kind') === 'node').slice(0, 3); some.select(); }
        return root.querySelector('.dm-right [data-graph-chosen="3"]');
      }, 10000, 'the marked nodes in the inspector');
      assert.ok(some.toArray().every((n) => listed.textContent.includes(n.data('namn'))), listed.textContent);
      // The same three stay marked when the graph is drawn anew by something else, a save or a step taken back a moment ago (P-2330).
      const were = some.toArray().map((n) => n.id()).sort(); const drawn = cy(); await datasets.updateMeta(meta.id, { description: 'Ritas om' });
      await waitFor(() => cy() && cy() !== drawn && !root.querySelector('.dm-right dm-progress'), 20000, 'the graph drawn anew'); await wait(100);
      some = cy().nodes(':selected'); assert.deepEqual(some.toArray().map((n) => n.id()).sort(), were, 'still marked in the drawing'); assert.ok(root.querySelector('.dm-right [data-graph-chosen="3"]'), 'and in the inspector');
      assert.deepEqual(['delete', 'merge', 'connect', 'pick'].map((id) => !!tool(id).disabled), [false, false, true, true], 'what three marked nodes can do');
      some[2].unselect(); await waitFor(() => !tool('connect').disabled, 5000, 'two can be joined');
      // One alone is the node of the inspector; picked as the start it is let go of by the same button and by Avmarkera.
      some[1].unselect(); await waitFor(() => !tool('pick').disabled, 5000, 'one marked node is chosen');
      const hint = () => (root.querySelector('[data-graph-hint]') || { textContent: '' }).textContent; const start = t('graph.edit.picked', { ids: some[0].data('namn') });
      tool('pick').click(); await waitFor(() => hint().includes(start), 5000, 'the start said');
      tool('pick').click(); assert.ok(!hint().includes(start), 'let go of by the same button');
      tool('pick').click(); assert.ok(hint().includes(start)); await olh.tool(root, 'deselect', 10000);
      await waitFor(() => !hint().includes(start), 5000, 'let go of by Avmarkera');
      const view = root.querySelector('.dm-graph-view');
      assert.ok(view, 'view mounted');
      const kindView = D.require('ui/bearbeta/graph-view');
      assert.ok(typeof kindView.create === 'function');
      // The layout list also lays out the whole graph.
      const select = (which) => /** @type {any} */ (root.querySelector(`.dm-right dm-select[data-graph-${which}]`));
      select('mode').value = 'whole'; select('mode').dispatchEvent(new Event('change'));
      await waitFor(() => root.querySelector('.dm-graph-view canvas') && !root.querySelector('.dm-right dm-progress'), 20000, 'whole graph drawn');
      select('layout').value = 'circle'; select('layout').dispatchEvent(new Event('change'));
      await wait(100);
      await waitFor(() => !root.querySelector('.dm-right dm-progress'), 20000, 'circle laid out');
      assert.equal([select('layout').value, ...Array.from(root.querySelectorAll('.dm-right .dm-error')).map((x) => x.textContent)].join(' '), 'circle', 'the whole graph in a circle without an error');
      // Saved as a chart: the message's button opens that chart, and the drawing's layers stay under the message.
      assert.equal(getComputedStyle(root.querySelector('.dm-graph-view')).isolation, 'isolate', 'the drawing keeps its layers to itself');
      root.querySelector('.dm-toolrow [data-graph-save-chart]').click();
      const open = await waitFor(() => Array.from(document.querySelectorAll('.dm-toast dm-button')).find((b) => b.textContent.trim() === t('map.open.visualisera')), 10000, 'the message of the saved chart');
      const chart = (await charts.list()).find((c) => c.datasetId === meta.id); chartIds.push(chart.id); (open.querySelector('button') || open).click();
      await waitFor(() => shell.store.get().mode === 'visualisera' && root.querySelector(`[data-viz-chart="${chart.id}"][aria-current="true"]`), 20000, 'the saved chart open, not the gallery');
      shell.activate('analysera');
      await waitFor(() => tabByText(t('analysera.tabs.graph')), 5000, 'Graf tab');
      tabByText(t('analysera.tabs.graph')).click();
      await waitFor(() => tabByText(t('graph.tool.pagerank')) && tabByText(t('graph.tool.pattern')) && tabByText(t('graph.tool.layout')), 5000, 'new tools');
      tabByText(t('graph.tool.pagerank')).click();
      await waitFor(() => buttonByText(t('common.run')), 5000, 'run button');
      buttonByText(t('common.run')).click();
      await waitFor(() => root.querySelectorAll('.dm-tool-result dm-table .dm-tr').length === 4, 10000, 'four pagerank rows');
      // A save of the same content must not clear the result on screen.
      await datasets.save(meta.id);
      await wait(300);
      assert.equal(root.querySelectorAll('.dm-tool-result dm-table .dm-tr').length, 4, 'the result stays after a save');
      tabByText(t('graph.tool.pattern')).click();
      await waitFor(() => buttonByText(t('common.run')), 5000, 'pattern run');
      buttonByText(t('common.run')).click();
      await waitFor(() => root.querySelectorAll('.dm-tool-result dm-table .dm-tr').length === 4, 10000, 'four pattern rows (every edge)');
      assert.ok(Array.from(root.querySelectorAll('.dm-tool-result dm-table .dm-th-label')).some((e) => e.textContent === t('graph.col.till')), 'the columns are read as words, not as names in SQL');
      assert.ok(/MATCH \(a\)-\[r\]->\(b\)/.test(root.querySelector('.dm-tool-result .dm-graph-sql').textContent), 'generated Cypher shown');
      // The name typed for the result is kept while another tab is shown (P-1539).
      const resultName = () => /** @type {any} */ (root.querySelector('.dm-tool-result .dm-api-save dm-input')); assert.ok(resultName().value, 'a name is proposed');
      resultName().value = 'Mina kanter'; resultName().dispatchEvent(new Event('input')); tabByText(t('analysera.tabs.cypher')).click(); await waitFor(() => root.querySelector('.dm-center dm-code'), 5000, 'the other tab');
      tabByText(t('analysera.tabs.graph')).click(); await waitFor(() => !root.querySelector('.dm-center dm-code') && resultName(), 5000, 'the result again'); assert.equal(resultName().value, 'Mina kanter', 'the name typed stands');
      // Cypher tab: a writing statement becomes recipe steps.
      tabByText(t('analysera.tabs.cypher')).click();
      await waitFor(() => root.querySelector('.dm-center dm-code'), 5000, 'editor');
      const editor = /** @type {any} */ (root.querySelector('.dm-center dm-code'));
      editor.value = "CREATE (x:Person {id: 'p9', name: 'Xenia'})"; editor.dispatchEvent(new Event('input'));
      buttonByText(t('common.run')).click();
      await waitFor(() => /receptsteg|recipe steps/.test(root.querySelector('.dm-tool-result') ? root.querySelector('.dm-tool-result').textContent : ''), 10000, 'write result');
      assert.equal((await graph.nodes(meta.id, { ids: ['p9'] })).length, 1, 'node created from the Cypher tab');
      // Visualisera: a graph chart from the dataset opens with the graph panel.
      shell.activate('visualisera');
      const record = charts.create('graph', await datasets.get(meta.id), 'UI-grafdiagram'); record.graph = Object.assign(draw.defaultDef(meta), { mode: 'focus', focus: ['p1', 'p2'] });
      const savedChart = await charts.save(record); chartIds.push(savedChart.id);
      shell.store.set({ openChartId: savedChart.id });
      await waitFor(() => root.querySelector('.dm-graph-preview canvas'), 20000, 'chart preview drawn');
      assert.ok(Array.from(root.querySelectorAll('.dm-viz-side dm-select')).length >= 3, 'graph chart controls');
      return 'ok';
    } finally {
      if (meta) await datasets.remove(meta.id).catch(() => {});
      root.remove();
    }
  }, 120000);

  test('graph2: the whole graph follows the chosen layout; the force layout is kept, an old ring placement replaced, and large graphs use formulas and the worker', async (assert) => {
    const meta = await sampleDataset('Hela grafens layout');
    // Earlier versions kept the ring placement when they drew the whole graph; it is not taken for a layout.
    const ring = draw.ringPositions(await graph.whole(meta.id));
    await graph.layoutSet(meta.id, Array.from(ring, ([id, p]) => [id, p[0], p[1]]));
    const holder = document.createElement('div'); holder.style.cssText = 'position:absolute; left:-10000px; width:600px; height:400px;'; document.body.appendChild(holder);
    let hd = null;
    try {
      hd = await draw.render(holder, Object.assign(draw.defaultDef(meta), { mode: 'whole', layout: 'fcose' }));
      const saved = await graph.layoutGet(meta.id);
      assert.equal(saved.size, 4, 'the force layout saved');
      assert.ok(Array.from(ring).some(([id, p]) => Math.abs(saved.get(id)[0] - p[0]) > 1e-3), 'the ring placement replaced by the force layout');
      const at = () => new Map(hd.positions().map((p) => [p[0], [p[1], p[2]]]));
      const same = (a, b) => Array.from(a).every(([id, p]) => Math.abs(p[0] - b.get(id)[0]) < 1e-6 && Math.abs(p[1] - b.get(id)[1]) < 1e-6);
      assert.ok(same(at(), saved), 'drawn where saved');
      assert.equal(await hd.runLayout('circle'), true);
      const pts = Array.from(at().values());
      const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length; const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
      const radii = pts.map((p) => Math.hypot(p[0] - cx, p[1] - cy));
      assert.ok(Math.max(...radii) - Math.min(...radii) < 1 && Math.min(...radii) > 1, 'circle: every node as far from the middle: ' + radii.join(', '));
      assert.equal(await hd.runLayout('grid'), true);
      const grid = Array.from(at().values());
      assert.ok(new Set(grid.map((p) => Math.round(p[0]))).size === 2 && new Set(grid.map((p) => Math.round(p[1]))).size === 2, 'grid: four nodes in two rows and two columns: ' + JSON.stringify(grid));
      assert.ok(same(await graph.layoutGet(meta.id), saved), 'the other layouts leave the saved force layout alone');
      assert.equal(await hd.runLayout('fcose'), true);
      assert.ok(same(at(), saved), 'the force layout back from the dataset');
    } finally { if (hd) hd.destroy(); holder.remove(); }
    // Beyond the focus limit: grid, circle and concentric by formula, the force layout from the worker, no hierarchical layout.
    const big = { nodes: [], edges: [] };
    for (let i = 0; i < 2100; i++) big.nodes.push({ id: 'n' + i, label: i % 3 ? 'A' : 'B' });
    for (let i = 1; i < 2100; i++) big.edges.push({ id: 'e' + i, source: 'n0', target: 'n' + i });
    const grid = await draw.wholePositions(big, 'grid', null);
    assert.equal(grid.size, 2100); assert.equal(new Set(Array.from(grid.values()).map((p) => p[0])).size, 46, 'grid of 46 columns');
    const circle = Array.from((await draw.wholePositions(big, 'circle', null)).values()).map((p) => Math.hypot(p[0], p[1]));
    assert.ok(Math.max(...circle) - Math.min(...circle) < 1e-6, 'circle');
    assert.deepEqual((await draw.wholePositions(big, 'concentric', null)).get('n0'), [0, 0], 'concentric: the most connected node in the middle');
    assert.equal(await draw.wholePositions(big, 'dagre', null), null, 'no hierarchical layout beyond the limit');
    assert.equal(await draw.wholePositions(big, 'fcose', null), null, 'no force layout without the worker');
    const forced = await draw.wholePositions(big, 'fcose', async () => big.nodes.map((n, i) => [n.id, i, -i]));
    assert.deepEqual(forced.get('n5'), [5, -5], 'the force layout from the worker');
    return 'ok';
  }, 60000);

  test('graph2: the name under the pointer is read in the dark theme, and the chosen node comes along into the focus (L35, L36)', async (assert) => {
    const theme = D.require('ui/theme'); const before = theme.get ? theme.get() : null; theme.set('dark');
    try {
      const canvas = document.createElement('canvas'); canvas.width = 200; canvas.height = 40; const context = canvas.getContext('2d');
      const names = [];
      draw.nodeUnderPointer(context, { x: 20, y: 20, size: 9, label: 'Station 4' }, { labelSize: 14, labelWeight: 'normal', labelFont: 'sans-serif', defaultDrawNodeLabel: (_c, d) => names.push(d.label) });
      const plate = context.getImageData(60, 12, 1, 1).data;
      assert.ok(plate[3] > 200 && plate[0] + plate[1] + plate[2] < 240, 'a dark plate: ' + Array.from(plate));
      assert.deepEqual(names, ['Station 4']);
    } finally { theme.set(before || 'light'); }
    const node = { kind: 'node', id: 'p1', data: {} };
    const def = { mode: 'focus', focus: [] };
    assert.equal(draw.keepsChoice(def, node), false, 'an empty focus has no chosen node');
    draw.keepChoice(def, node); draw.keepChoice(def, node);
    assert.deepEqual(def.focus, ['p1']); assert.equal(draw.keepsChoice(def, node), true);
    const whole = { mode: 'whole', focus: [] }; draw.keepChoice(whole, node);
    assert.ok(!whole.focus.length && draw.keepsChoice(whole, node) && draw.keepsChoice(def, null));
    return 'ok';
  });

  test('graph2: cleanup', async (assert) => {
    measures.terminate();
    for (const id of ids) await datasets.remove(id).catch(() => {});
    for (const id of chartIds) await charts.remove(id).catch(() => {});
    for (const id of connIds) { await connectors.remove(id).catch(() => {}); secrets.forget(id); }
    assert.ok(true);
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the graphs a model gives (P-234, data/derived-graph): the rooms with doors, openings and the outside from space boundaries
 * and from the geometry, the doors to the outside counted, and the installations' network along the flow, drawn together when large.
 * Then both in Graf in the model view.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const derived = D.require('data/derived-graph');
  const ifcStep = D.require('data/ifc-step');
  const core = D.require('analysis/design-core');
  const t = D.require('ui/i18n').t;
  const id22 = (n) => 'DerivedGraph' + String(n).padStart(10, '0');
  const file = (lines) => `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('g.ifc','2026-12-23T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#1=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);\n#2=IFCUNITASSIGNMENT((#1));\n#3=IFCPROJECT('${id22(3)}',$,'Hus',$,$,$,$,$,#2);\n${lines.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
  const bytesOf = (text) => async () => new TextEncoder().encode(text);
  const space = (n, name, long, kind = 'INTERNAL') => `#${n}=IFCSPACE('${id22(n)}',$,'${name}',$,$,$,$,'${long}',.ELEMENT.,.${kind}.,$);`;
  const bound = (n, room, thing, side = 'INTERNAL') => `#${n}=IFCRELSPACEBOUNDARY('${id22(n)}',$,$,$,#${room},#${thing},$,.PHYSICAL.,.${side}.);`;

  test('derived graph: rooms with a door through its opening, a thought boundary, the way out and a room without one', async (assert) => {
    const text = file([space(10, '101', 'Hall'), space(11, '102', 'Kok'), space(12, '103', 'Bad'), space(13, '104', 'Schakt'), space(14, 'BTA', 'Plan', 'GFA'),
      `#20=IFCDOOR('${id22(20)}',$,'Ytter',$,$,$,$,$,2100.,1000.,$,$,$);`, `#21=IFCDOOR('${id22(21)}',$,'Bad',$,$,$,$,$,2100.,800.,$,$,$);`, `#22=IFCDOOR('${id22(22)}',$,'Garderob',$,$,$,$,$,2100.,600.,$,$,$);`,
      `#23=IFCOPENINGELEMENT('${id22(23)}',$,'H',$,$,$,$,$,.OPENING.);`, `#24=IFCWALL('${id22(24)}',$,'V',$,$,$,$,$,$);`, `#25=IFCRELVOIDSELEMENT('${id22(25)}',$,$,$,#24,#23);`, `#26=IFCRELFILLSELEMENT('${id22(26)}',$,$,$,#23,#21);`, `#27=IFCVIRTUALELEMENT('${id22(27)}',$,$,$,$,$,$,$);`,
      bound(30, 10, 20, 'EXTERNAL'), bound(31, 11, 23), bound(32, 12, 21), bound(33, 10, 27), bound(34, 11, 27), bound(35, 13, 24)]);
    const facts = await ifcStep.graphAsk('rooms', 'derived-rooms', bytesOf(text), {});
    assert.deepEqual(facts.rooms.map((r) => [r.id, r.n]), [['10', '101 Hall'], ['11', '102 Kok'], ['12', '103 Bad'], ['13', '104 Schakt']], 'a room for the gross area is none to walk into');
    assert.deepEqual(facts.doors.map((d) => [d.n, d.w, d.rooms, d.ext]), [['Ytter', 1, [10], true], ['Bad', 0.8, [11, 12], false], ['Garderob', 0.6, [], null]]);
    assert.deepEqual(facts.open, [{ id: 27, type: 'open', rooms: [10, 11] }]);
    const g = derived.roomGraph(facts);
    assert.deepEqual(g.nodes.map((n) => [n.id, n.doors]), [['10', 1], ['11', 1], ['12', 2], ['13', null], ['out', 0]]);
    assert.deepEqual([g.stuck, g.loose, g.edges.map((e) => [e.s, e.t, e.type])], [1, 1, [['10', 'out', 'door'], ['11', '12', 'door'], ['10', '11', 'open']]]);
    // The geometry is asked only about the doors the boundaries leave open, and does not change the others.
    assert.deepEqual(derived.unclear(facts).map((d) => d.id), [22]);
    const more = derived.roomGraph(facts, [{ type: 'door', id: 22, rooms: [12, 13], ext: false }, { type: 'door', id: 21, rooms: [10, 13], ext: false }]);
    assert.deepEqual(more.nodes.map((n) => n.doors), [1, 1, 2, 3, 0]);
    assert.deepEqual([more.stuck, more.loose, more.edges.length], [0, 0, 4]);
    const inner = derived.roomGraph({ rooms: facts.rooms, doors: [facts.doors[1]], open: [] });
    assert.deepEqual([inner.outside, inner.stuck], [false, 0], 'without a door out no room is said to be shut in');
  });

  test('derived graph: the geometry says which rooms a door joins, which meet without a wall, and what a stair joins', (assert) => {
    const box = (x0, y0, z0, x1, y1, z1) => ({ pos: [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], ix: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7] });
    const item = (id, kind, b, more) => Object.assign({ id, kind }, box(...b), more);
    const got = core.dataspatiumDesignCore({ only: 'ways', items: [item(1, 'room', [0, 0, 0, 4, 4, 2.5]), item(2, 'room', [4.1, 0, 0, 8, 4, 2.5]), item(3, 'room', [8, 0, 0, 12, 4, 2.5]),
      item(4, 'wall', [4, 0, 0, 4.1, 4, 2.5]), item(5, 'door', [4, 1, 0, 4.1, 2, 2.1]), item(6, 'door', [1, -0.1, 0, 2, 0, 2.1], { external: true })] });
    assert.deepEqual(got.ways.map((w) => [w.type, w.id, w.rooms.slice().sort(), w.ext]).filter((w, i, l) => l.findIndex((x) => String(x) === String(w)) === i), [['door', 5, [1, 2], null], ['door', 6, [1], true], ['open', null, [2, 3], null]]);
  });

  /** A line of parts: a fan, `n` pipes and a terminal, each with an inlet and an outlet port; and two parts apart without a direction. */
  function network(n) {
    const lines = []; const port = []; let at = 100000;
    const add = (id, cls) => { lines.push(`#${id}=${cls}('${id22(id)}',$,'${cls.slice(3)} ${id}',$,$,$,$,$,$);`); };
    const ports = (id, a, b) => { const p = at++; const q = at++; lines.push(`#${p}=IFCDISTRIBUTIONPORT('${id22(p)}',$,'in',$,$,$,$,.${a}.,$,$);`, `#${q}=IFCDISTRIBUTIONPORT('${id22(q)}',$,'ut',$,$,$,$,.${b}.,$,$);`); const r = at++; lines.push(`#${r}=IFCRELNESTS('${id22(r)}',$,$,$,#${id},(#${p},#${q}));`); port.push([p, q]); };
    add(1000, 'IFCFAN'); ports(1000, 'SINK', 'SOURCE');
    for (let i = 1; i <= n; i++) { add(1000 + i, 'IFCDUCTSEGMENT'); ports(1000 + i, 'SINK', 'SOURCE'); }
    add(1001 + n, 'IFCAIRTERMINAL'); ports(1001 + n, 'SINK', 'SOURCE');
    // Every other connection is written from the inlet's side.
    for (let i = 1; i < port.length; i++) { const r = at++; const pair = [port[i - 1][1], port[i][0]]; if (i % 2) pair.reverse(); lines.push(`#${r}=IFCRELCONNECTSPORTS('${id22(r)}',$,$,$,#${pair[0]},#${pair[1]},$);`); }
    const last = port.length;
    add(50, 'IFCPUMP'); ports(50, 'NOTDEFINED', 'NOTDEFINED'); add(51, 'IFCTANK'); ports(51, 'NOTDEFINED', 'NOTDEFINED');
    const r = at++; lines.push(`#${r}=IFCRELCONNECTSPORTS('${id22(r)}',$,$,$,#${port[last][1]},#${port[last + 1][0]},$);`);
    return file(lines);
  }
  test('derived graph: the network along the flow whichever port the file names first, the chosen part, and long runs drawn together', async (assert) => {
    const small = network(3);
    const all = await ifcStep.graphAsk('flow', 'derived-flow', bytesOf(small), {});
    assert.deepEqual(all.edges.map((e) => [e.s, e.t, e.u]), [['1000', '1001', 0], ['1001', '1002', 0], ['1002', '1003', 0], ['1003', '1004', 0], ['50', '51', 1]]);
    assert.deepEqual([all.parts, all.elements, all.folded, all.undirected, all.nodes.length], [2, 7, 0, 1, 7]);
    const part = await ifcStep.graphAsk('flow', 'derived-flow', bytesOf(small), { ids: [51] });
    assert.deepEqual([part.nodes.map((n) => n.c).sort(), part.chosen], [['IfcPump', 'IfcTank'], 1]);
    const large = await ifcStep.graphAsk('flow', 'derived-flow-large', bytesOf(network(400)), { ids: [1200] });
    assert.deepEqual(large.nodes.map((n) => n.id), ['1000', '1200', '1401'], 'the ends and the chosen stay');
    assert.deepEqual(large.edges.map((e) => [e.s, e.t, e.u, e.n]), [['1000', '1200', 0, 199], ['1200', '1401', 0, 200]]);
    assert.equal(large.folded, 399);
  });

  test('derived graph: Rum and Flöde in Graf, with a word for a model without them', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc'); const datasets = D.require('data/datasets');
    const meta = await D.require('io/import').run(new File([fixtures.ifcText({ walls: 2, spaces: true })], 'rumsgraf.ifc'), { format: 'ifc' }, null, 'rumsgraf');
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const wait = async (fn, label) => { const end = Date.now() + 20000; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); } };
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const graph = D.require('ui/bearbeta/model-graph').create({ ui: Object.assign({ button: D.require('ui/basic').button }, D.require('ui/overlays')), shell: { log() {} } }, { choose: () => {}, isElement: () => true, show3d: () => {}, structure: () => 'spatial', changes: () => null, files: () => [{ slot: 0, datasetId: meta.id, name: 'rumsgraf' }] });
      root.append(graph.tools, graph.el);
      const model = D.require('data/model');
      await graph.show(meta.id + ':1', async () => (await model.original(meta.id)).bytes);
      const say = () => /** @type {HTMLElement} */ (graph.el.querySelector('[data-model-graph-note]')).textContent;
      const go = async (mode) => { const btn = /** @type {any} */ (graph.tools.querySelector('[data-model-graph-mode]')); await btn.items().find((x) => x.id === 'model-graph-mode-' + mode).onSelect(); };
      await go('rooms');
      const rooms = (await ifcStep.graphAsk('rooms', meta.id + ':1', async () => null, {})).rooms.length;
      await wait(() => say().startsWith(t('model.graph.rooms.note', { rooms, doors: 1 })), 'the rooms: ' + say());
      await go('flow');
      await wait(() => say() === t('model.graph.flow.none'), 'no network: ' + say());
      graph.destroy();
    } finally { root.remove(); await datasets.remove(meta.id); }
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Graf with linked models (B-199, ui/bearbeta/model-graph with data/federation and data/model-links): no Fil without
 * links; with one link Fil lists the model and the link, choosing the link draws its graph and choosing the model draws the model's
 * again; an element of the link chosen in 3D (a federated id) shows the link's file with the element marked; a node of the link
 * chosen in Graf is reported to the model view by its federated id, and the colours are kept to the file shown.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  /** The STEP ids of a class's records in a file's text. @param {string} text @param {string} name */
  const idsOf = (text, name) => Array.from(text.matchAll(new RegExp('#(\\d+)=' + name + '\\(', 'g'))).map((m) => Number(m[1]));

  test('federation graph: Fil only with links, the link\'s graph chosen, its elements by federated id both ways (B-199)', async (assert) => {
    await D.ensure(['draw']);
    const datasets = D.require('data/datasets');
    const model = D.require('data/model');
    const fixtures = D.require('tests/fixtures/ifc');
    const imports = D.require('io/import');
    const links = D.require('data/model-links');
    const federation = D.require('data/federation');
    const modelGraph = D.require('ui/bearbeta/model-graph');
    const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const host = document.createElement('div');
    host.style.cssText = 'position:fixed; left:0; top:0; width:1000px; height:800px; z-index:9001; display:flex; background:white;';
    let graph = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const hostText = fixtures.ifcText({ walls: 2, name: 'ark.ifc' });
      const linkText = fixtures.ifcText({ walls: 3, name: 'k.ifc' });
      const a = await imports.run(new File([hostText], 'ark.ifc'), { format: 'model' }, null, 'Federation A');
      made.push(a.id);
      const k = await imports.run(new File([linkText], 'k.ifc'), { format: 'model' }, null, 'Federation K');
      made.push(k.id);
      const linkWall = idsOf(linkText, 'IFCWALL').slice(-1)[0];
      const fid = federation.idOf(1, linkWall);
      const chosen = []; const in3d = [];
      graph = modelGraph.create(shell.ctx, {
        choose: (node) => { chosen.push(node); }, isElement: () => true, show3d: (id) => { in3d.push(id); }, structure: () => 'spatial',
        changes: () => null, name: () => a.name, files: () => modelGraph.filesOf(a.id, a.name),
      });
      document.body.appendChild(host);
      host.appendChild(graph.el);
      const bytes = (await model.original(a.id)).bytes;
      const drawn = () => graph.cy && !graph.state.busy && graph.state.graph;
      const fileSel = () => /** @type {any} */ (graph.tools.querySelector('[data-model-graph-file]'));
      const wallCount = () => { const n = graph.cy.nodes().filter((x) => x.data('c') === 'IfcWall'); return n.nonempty() ? n.data('count') : 0; };

      // Without links: no Fil, the model's graph.
      await graph.show('fed-test-a', async () => bytes);
      await waitFor(drawn, 20000, 'Översikt drawn');
      assert.ok(!fileSel(), 'no Fil without links');
      assert.equal(graph.state.files.length, 1, 'the model alone');

      // One link: Fil lists the model and the link.
      await links.write(a.id, [k.id]);
      await graph.show('fed-test-a', async () => bytes);
      const sel = fileSel();
      assert.ok(sel, 'Fil in the bar with a link');
      assert.deepEqual(sel.options.map((o) => [o.value, o.label]), [['0', 'Federation A'], ['1', 'Federation K']], 'the model and the link');
      assert.ok(sel.getAttribute('title') && sel.getAttribute('aria-label'), 'its tip and its name');
      assert.equal(graph.tools.firstElementChild, sel, 'first in the tools');

      // Choosing the link draws its graph; the model again draws the model's.
      await graph.setMode('classes');
      await waitFor(() => drawn() && graph.state.mode === 'classes', 10000, 'Klasser drawn');
      const hostWalls = wallCount();
      assert.equal(hostWalls, idsOf(hostText, 'IFCWALL').length, 'the model\'s walls counted');
      sel.value = '1';
      sel.dispatchEvent(new Event('change'));
      await waitFor(() => graph.state.slot === 1 && drawn() && wallCount() === idsOf(linkText, 'IFCWALL').length, 15000, 'the link\'s Klasser drawn');
      assert.ok(String(graph.state.key).startsWith('link:' + k.id + ':'), 'asked by the link\'s key: ' + graph.state.key);
      sel.value = '0';
      sel.dispatchEvent(new Event('change'));
      await waitFor(() => graph.state.slot === 0 && drawn() && wallCount() === hostWalls, 15000, 'the model\'s Klasser again');
      assert.equal(graph.state.key, 'fed-test-a', 'the model\'s own key');

      // An element of the link chosen in 3D: the link's file shown, the element drawn and marked.
      await graph.setMode('overview');
      await waitFor(() => drawn() && graph.state.mode === 'overview', 10000, 'Översikt again');
      graph.select([fid], { from: 'draw' });
      const node = () => graph.cy.nodes().filter((n) => String(n.data('step')) === String(linkWall));
      await waitFor(() => graph.state.slot === 1 && drawn() && node().nonempty() && node().hasClass('dm-g-chosen'), 15000, 'the link\'s wall drawn and marked');
      assert.equal(fileSel().value, '1', 'Fil follows');
      assert.deepEqual(graph.state.focus, [linkWall], 'kept as its STEP id');
      // The colours: only the file shown's.
      graph.setColors([{ kind: 'added', ids: [fid, linkWall] }]);
      assert.deepEqual(graph.state.colors, [{ kind: 'added', ids: [linkWall] }], 'the model\'s own id left out');
      assert.ok(node().hasClass('dm-g-added'), 'the link\'s wall coloured');

      // A node of the link chosen in Graf: the model view is told its federated id.
      node().emit('tap');
      await waitFor(() => chosen.length, 5000, 'chosen');
      const last = chosen[chosen.length - 1];
      assert.ok(last.step >= federation.SLOT, 'a federated id: ' + last.step);
      assert.equal(last.step, fid, 'the link\'s slot and the wall\'s STEP id');
      /** @type {HTMLElement} */ (graph.el.querySelector('[data-model-graph-card-3d] button')).click();
      await waitFor(() => in3d.length, 5000, 'Visa i 3D');
      assert.equal(in3d[0], fid, 'Visa i 3D by its federated id');
      // The model's own element chosen in 3D: the model's file again.
      const hostWall = idsOf(hostText, 'IFCWALL')[0];
      graph.select([hostWall], { from: 'draw' });
      await waitFor(() => graph.state.slot === 0 && drawn() && graph.state.focus[0] === hostWall, 15000, 'the model again');
    } finally {
      if (graph) graph.destroy();
      host.remove();
      root.remove();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);
})();

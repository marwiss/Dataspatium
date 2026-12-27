// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the order of the inspector of a detailed plan, a map and map layers (P-3194, as a model's in P-3164): what is chosen
 * first, then what the dataset has, and Fråga AI last of it; with nothing chosen the dataset's own first. What is chosen on the map is
 * seen though the inspector was scrolled down, a choice made in the inspector leaves what one works with where it was, and Fråga AI
 * opened from its heading is in sight, and stands in the same place when it opens by itself with the view. The answers tell how far down the parts stand. Made-up data; nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('ai.section');
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const dsFiles = D.require('data/dataset-files');
  const olh = D.require('tests/ol-helpers');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 10000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const box = (x, y, d) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
  const AI = '[data-ai-section]';

  /** How far down in the inspector a part begins, in pixels; -1 when it is not there. */
  const down = (right, sel) => { const el = right.querySelector(sel); return el ? Math.round(el.getBoundingClientRect().top - right.getBoundingClientRect().top + right.scrollTop) : -1; };
  const inSight = (right, sel) => { const el = right.querySelector(sel); if (!el) return false; const y = el.getBoundingClientRect().top - right.getBoundingClientRect().top; return y >= -2 && y < right.clientHeight - 30; };
  /** The parts that are there, from the top. */
  const order = (right, parts) => Object.keys(parts).filter((k) => down(right, parts[k]) >= 0).sort((a, b) => down(right, parts[a]) - down(right, parts[b]));

  /**
   * A view in a low inspector that scrolls, and what is asked of all three.
   * @param {any} assert @param {{ds: any, view: string, options?: any, ready: (view: any, center: HTMLElement) => any, parts: Record<string, string>, none: string[], chosen: string[], at: number[], other: number[], memory: string,
   *   inside?: (view: any, right: HTMLElement) => Promise<void>}} o `parts` by name; the names in the order with nothing chosen and with the object at `at` chosen
   */
  async function asks(assert, o) {
    const memory = D.require('ui/tree').memory(D.require('ui/bearbeta/inspector-sections').AI_MEMORY, false); await memory.ready; const wasOpen = memory.isOpen(o.memory); memory.setOpen(o.memory, false);
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    const host = document.createElement('div'); host.style.cssText = 'position:absolute; left:-10000px; top:0; width:1000px; height:800px; display:flex;';
    const center = document.createElement('div'); center.style.cssText = 'width:680px; height:700px; display:flex; flex-direction:column;';
    const right = document.createElement('div'); right.style.cssText = 'width:320px; height:260px; overflow:auto;';
    host.append(center, right); document.body.append(root, host);
    const consent = D.require('platform/consent'); consent.setAsker(async () => ({ allow: false, remember: false }));
    /** @type {any} */ let view = null;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      view = D.require(o.view).create(shell.ctx, { onTable() {}, tileFactory: () => ({}) });
      await view.render(o.ds, { center, right });
      await waitFor(() => o.ready(view, center), 20000, 'the map'); await waitFor(() => right.querySelector(AI), 10000, 'Fråga AI'); await wait(500);
      const none = order(right, o.parts); const aiNone = down(right, AI);
      await olh.clickAt(view, o.at); await waitFor(() => right.querySelector(o.parts.selected), 10000, 'what was clicked'); await wait(300);
      const chosen = order(right, o.parts);
      const told = `nothing chosen: ${none.join(', ')}, Fråga AI ${aiNone} px down; chosen: ${chosen.join(', ')}, the object ${down(right, o.parts.selected)} px and Fråga AI ${down(right, AI)} px down`;
      assert.deepEqual(none, o.none, told); assert.deepEqual(chosen, o.chosen, told);
      // Scrolled to the end, another object is chosen on the map: it is what is seen.
      right.scrollTop = right.scrollHeight; await wait(100); assert.ok(right.scrollTop > 40, 'there is something to scroll: ' + right.scrollTop);
      await olh.clickAt(view, o.other); await wait(500);
      assert.ok(right.scrollTop === 0 && inSight(right, chosen[0] === 'stack' ? o.parts.stack : o.parts.selected), 'what is chosen is seen, scrolled ' + right.scrollTop);
      if (o.inside) await o.inside(view, right);
      // Fråga AI, the last section, grows as it is opened, and is seen.
      const head = /** @type {HTMLElement} */ (right.querySelector(AI + ' summary')); head.scrollIntoView({ block: 'end' }); await wait(100); head.focus(); head.click();
      await waitFor(() => right.querySelector(AI + ' [data-plan-ai]'), 20000, 'the AI panel'); await wait(1000);
      assert.ok(inSight(right, AI), 'Fråga AI is seen when it has been opened: ' + (down(right, AI) - right.scrollTop) + ' px');
      // Left unfolded it opens by itself with the view, in the same place, and stays open.
      view.destroy(); center.replaceChildren(); right.replaceChildren(); view = D.require(o.view).create(shell.ctx, { onTable() {}, tileFactory: () => ({}) }); await view.render(o.ds, { center, right });
      await waitFor(() => o.ready(view, center), 20000, 'the map again'); await waitFor(() => right.querySelector(AI + ' [data-plan-ai]'), 20000, 'Fråga AI open by itself'); await wait(500);
      assert.deepEqual(order(right, o.parts), o.none, 'the same order with Fråga AI open'); assert.ok(right.querySelector(AI + ' [data-plan-ai]'), 'and it is still open');
      return told;
      // The fold is kept in the page too, which `restores` does not reach: left open, the next test's Fråga AI opens by itself.
    } finally { memory.setOpen(o.memory, wasOpen); if (view) view.destroy(); consent.setAsker(null); root.remove(); host.remove(); await datasets.remove(o.ds.id); }
  }

  test('inspector order: a detailed plan has the chosen area first, then the plan, and Fråga AI last (P-3194)', async (assert) => {
    const plan = D.require('data/plan');
    const rows = [
      { objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP 1', geometri: box(15.2, 59.27, 0.02) },
      { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'Kvartersmark', farg: 'gul', geometri: box(15.2, 59.27, 0.01) },
      { objektid: 'g', objekttyp: 'anvandning', beteckning: 'GATA', formulering: 'Gata', anvandningsform: 'Allmän plats', geometri: box(15.21, 59.27, 0.01) },
    ];
    const ds = await dsFiles.createDataset({ name: 'Ordning detaljplan', kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows(rows, plan.DP_COLUMNS), meta: { plan: { slag: 'detaljplan', namn: 'Ordning detaljplan', crs: 'EPSG:3006' } } });
    const LINE = '[data-plan-provision-chosen]';
    return asks(assert, { ds: await datasets.get(ds.id), view: 'ui/bearbeta/plan-view', memory: 'plan', ready: (view, center) => view.handle && center.querySelector('.dm-plan-view[data-plan-layers-drawn]'),
      parts: { stack: '[data-plan-stack]', selected: '[data-plan-selected]', about: '[data-plan-about]', ai: AI }, none: ['about', 'ai', 'stack'], chosen: ['stack', 'selected', 'about', 'ai'], at: [15.205, 59.275], other: [15.215, 59.275],
      async inside(view, right) {
        // A line of the provisions pressed in the inspector: its area is chosen, and the line stays under the pointer.
        const lines = /** @type {HTMLElement[]} */ (Array.from(right.querySelectorAll('.dm-plan-provision'))).filter((b) => !b.matches(LINE)); const line = lines.find((b) => /Bostäder/.test(b.textContent || '')) || lines[0];
        line.scrollIntoView({ block: 'center' }); await wait(100); const y = line.getBoundingClientRect().top; line.focus(); line.click();
        await waitFor(() => view.state.picked.length === 1 && view.state.picked[0].objektid === 'b' && right.querySelector(LINE), 5000, 'its area chosen'); await wait(500);
        const now = /** @type {HTMLElement} */ (right.querySelector(LINE)).getBoundingClientRect().top; assert.ok(Math.abs(now - y) < 30, `the line stays where it was pressed: ${Math.round(y)} to ${Math.round(now)}`);
      } });
  }, 90000);

  test('inspector order: a map has the chosen place first, then the layer, and Fråga AI last (P-3194)', async (assert) => {
    const ds = await datasets.create({ name: 'Ordning karta', columns: [{ name: 'namn', type: 'text' }, { name: 'geometri', type: 'text' }], rows: [['Parken', box(15.2, 59.27, 0.01)], ['Torget', box(15.22, 59.27, 0.01)]] });
    return asks(assert, { ds: await datasets.get(ds.id), view: 'ui/bearbeta/map-view', memory: 'map', ready: (view) => view.handle && view.handle.map.getSize(),
      parts: { selected: '[data-pane-section="selected"]', comments: '[data-pane-section="comments"]', layer: '[data-pane-section="layer"]', ai: AI }, none: ['layer', 'ai'], chosen: ['selected', 'comments', 'layer', 'ai'], at: [15.205, 59.275], other: [15.225, 59.275] });
  }, 90000);

  test('inspector order: map layers have the chosen object first, then the layers, and Fråga AI last (P-3194)', async (assert) => {
    const columns = ['lager', 'fil', 'objektid', 'geometrityp', 'geometri', 'egenskaper', 'ordning'].map((name) => ({ name, type: name === 'ordning' ? 'integer' : 'text' }));
    const facts = JSON.stringify({ byggar: 1962, material: 'tegel' });
    const ds = await dsFiles.createDataset({ name: 'Ordning lager', kind: 'layers', columns, rows: [['hus', 'hus.gpkg', '1', 'POLYGON', box(15.2, 59.27, 0.01), facts, 0], ['hus', 'hus.gpkg', '2', 'POLYGON', box(15.22, 59.27, 0.01), facts, 1]],
      meta: { layers: { filer: ['hus.gpkg'], lager: [{ namn: 'hus', fil: 'hus.gpkg', geometrityp: 'POLYGON', antal: 2, crs: 'EPSG:3006' }] } } });
    return asks(assert, { ds: await datasets.get(ds.id), view: 'ui/bearbeta/layers-view', memory: 'map', ready: (view) => view.handle && view.layers && view.handle.map.getSize(),
      parts: { selected: '[data-pane-section="selected"]', facts: '[data-pane-section="layers-facts"]', list: '[data-pane-section="layers-list"]', ai: AI }, none: ['facts', 'list', 'ai'], chosen: ['selected', 'facts', 'list', 'ai'], at: [15.205, 59.275], other: [15.225, 59.275] });
  }, 90000);
})();

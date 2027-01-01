// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the order of the inspector of a detailed plan, a map, map layers (P-3194, as a model's in P-3164), a table, a graph, documents
 * and pictures (P-3257, which have no Fråga AI): what is chosen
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

  /**
   * A dataset in Bearbeta in the whole app, its inspector low: the order with nothing chosen, with `first` chosen and, scrolled down, with `second` (P-3257).
   * @param {any} assert @param {{ds: any, first: (root: HTMLElement) => any, second: (root: HTMLElement) => any, press?: (el: any) => void, parts: string[], none: string[], chosen: string[], inside?: (root: HTMLElement, right: HTMLElement) => Promise<void>}} o
   *   `first` and `second` find what is pressed; `parts` the sections asked for, by their ids
   */
  async function asksKind(assert, o) {
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    const consent = D.require('platform/consent'); consent.setAsker(async () => ({ allow: false, remember: false }));
    const part = (/** @type {string} */ id) => `[data-pane-section="${id}"]`; const press = o.press || ((el) => el.click());
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === o.ds.id), 5000, 'the dataset in the list');
      shell.store.set({ selectedId: o.ds.id }); await shell.activate('bearbeta'); await waitFor(() => o.first(root), 20000, 'the view'); shell.showInspector();
      const right = /** @type {HTMLElement} */ (root.querySelector('.dm-right .dm-pane-body')); right.style.cssText = 'height:260px; flex:none; overflow:auto;';
      const there = () => Array.from(right.querySelectorAll(':scope > dm-collapsible')).map((x) => x.getAttribute('data-pane-section') || (x.hasAttribute('data-ai-section') ? 'ai' : '')).filter((x) => x === 'ai' || o.parts.includes(x));
      await waitFor(() => there().length >= o.none.length, 10000, 'the inspector'); await wait(500); const none = there();
      press(o.first(root)); await waitFor(() => right.querySelector(part(o.chosen[0])), 10000, 'what was chosen'); await wait(500); const chosen = there();
      const told = `nothing chosen: ${none.join(', ')}; chosen: ${chosen.join(', ')}, the object ${down(right, part(o.chosen[0]))} px down of ${right.scrollHeight}; ${right.querySelector(AI) ? 'Fråga AI ' + down(right, AI) + ' px down' : 'no Fråga AI'}`;
      assert.deepEqual(none, o.none, told); assert.deepEqual(chosen, o.chosen, told);
      right.scrollTop = right.scrollHeight; await wait(100); assert.ok(right.scrollTop > 40, 'there is something to scroll: ' + right.scrollTop);
      press(o.second(root)); await wait(700);
      assert.ok(right.scrollTop === 0 && inSight(right, part(o.chosen[0])), 'what is chosen is seen, scrolled ' + right.scrollTop);
      if (o.inside) await o.inside(root, right);
      return told;
    } finally { consent.setAsker(null); root.remove(); await datasets.remove(o.ds.id); }
  }

  test('inspector order: a table has the chosen column first, then its rows, and the filter written in stays in sight (P-3257)', async (assert) => {
    const ds = await datasets.create({ name: 'Ordning tabell', columns: [{ name: 'rum', type: 'text' }, { name: 'plan', type: 'text' }, { name: 'area', type: 'number' }], rows: Array.from({ length: 30 }, (_, i) => ['Rum ' + i, 'Plan ' + (i % 4), 6 + i]) });
    const head = (/** @type {number} */ n) => (/** @type {HTMLElement} */ root) => root.querySelectorAll('.dm-center dm-table .dm-th')[n];
    return asksKind(assert, { ds, first: head(1), second: head(2), parts: ['rows', 'hint', 'column', 'quick', 'top', 'comments'], none: ['rows', 'hint'], chosen: ['column', 'quick', 'top', 'comments', 'rows'],
      async inside(root, right) {
        const on = root.querySelectorAll('.dm-center dm-table .dm-th[data-picked]'); assert.equal(on.length, 1, 'one heading is shown as chosen'); assert.equal(on[0].querySelector('.dm-th-pick').getAttribute('aria-current'), 'true', 'and heard as it');
        // Written in the filter, further down now: the figures over it are counted anew, and the field stays in sight with the focus.
        const input = /** @type {HTMLInputElement} */ (right.querySelector('[data-pane-section="rows"] dm-input input')); input.scrollIntoView({ block: 'center' }); input.focus(); await wait(100);
        input.value = 'Plan 1'; input.dispatchEvent(new Event('input', { bubbles: true })); await waitFor(() => right.querySelector('[data-column-rows]'), 10000, 'the figures of the rows left'); await wait(300);
        const y = input.getBoundingClientRect().top - right.getBoundingClientRect().top; assert.ok(document.activeElement === input && y >= -2 && y < right.clientHeight, 'the filter is in sight with the focus: ' + Math.round(y) + ' px');
      } });
  }, 60000);

  test('inspector order: a graph has the chosen node first, then the search and what is drawn (P-3257)', async (assert) => {
    const node = (id, name) => ({ id, labels: ['Person'], name, properties: { ort: 'Kvarnen', roll: 'granne' } });
    const ds = await D.require('data/graph').createGraphDataset({ name: 'Ordning graf', graph: { directed: true, nodes: [node('a', 'Ärlig'), node('b', 'Bo'), node('c', 'Ceder')], edges: [{ id: 'e1', source: 'a', target: 'b', type: 'KANNER', properties: {} }, { id: 'e2', source: 'b', target: 'c', type: 'KANNER', properties: {} }] } });
    const at = (/** @type {string} */ id) => (/** @type {HTMLElement} */ root) => { const reg = (/** @type {any} */ (root.querySelector('.dm-graph-view')) || {})._cyreg; const n = reg && reg.cy && !root.querySelector('.dm-right dm-progress') ? reg.cy.nodes().filter((/** @type {any} */ x) => String(x.data('id')) === id) : null; return n && n.length ? n[0] : null; };
    return asksKind(assert, { ds, first: at('b'), second: at('c'), press: (n) => n.emit('tap'), parts: ['search', 'drawing', 'selected', 'comments', 'labels', 'types'], none: ['search', 'drawing', 'labels', 'types'], chosen: ['selected', 'comments', 'search', 'drawing', 'labels', 'types'] });
  }, 60000);

  test('inspector order: the hits of a search in a graph stand still while one after another is pressed, the first eight at first (P-3257)', async (assert) => {
    const told = [];
    // With one label the nodes stand in the drawing; with two they are folded in their labels, and the drawing is made anew around the hit.
    const CASES = /** @type {Array<{labels: string[], count: number, scrolled?: number, all?: boolean, press: number[]}>} */ ([
      { labels: ['Person'], count: 3, press: [0, 1, 2] }, { labels: ['Person', 'Hus'], count: 3, press: [0, 1, 2] }, { labels: ['Person', 'Hus'], count: 3, scrolled: 25, press: [0, 1, 2] },
      { labels: ['Person', 'Hus'], count: 8, press: [0, 7] }, { labels: ['Person', 'Hus'], count: 50, press: [0, 7] }, { labels: ['Person', 'Hus'], count: 50, all: true, press: [20, 21, 49] }]);
    for (const c of CASES) {
      const nodes = Array.from({ length: c.count + 3 }, (_, i) => ({ id: 'n' + i, labels: [c.labels[i % c.labels.length]], name: (i < c.count ? 'Kvarn ' : 'Annan ') + String(i).padStart(2, '0'), properties: i % 2 ? { ort: 'Provby', roll: 'granne', not: 'ja' } : { ort: 'Provby' } }));
      const ds = await D.require('data/graph').createGraphDataset({ name: 'Träffar ' + told.length, graph: { directed: true, nodes, edges: nodes.slice(1).map((n, i) => ({ id: 'e' + i, source: nodes[i].id, target: n.id, type: 'KANNER', properties: {} })) } });
      const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
      const consent = D.require('platform/consent'); consent.setAsker(async () => ({ allow: false, remember: false }));
      try {
        history.replaceState(null, '', location.pathname + location.search);
        const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset in the list');
        const cy = () => ((/** @type {any} */ (root.querySelector('.dm-graph-view')) || {})._cyreg || {}).cy; const right = /** @type {HTMLElement} */ (root.querySelector('.dm-right .dm-pane-body'));
        const idle = () => waitFor(() => cy() && cy().nodes().length && !right.querySelector('dm-progress'), 20000, 'the graph drawn');
        shell.store.set({ selectedId: ds.id }); await shell.activate('bearbeta'); await idle(); shell.showInspector(); right.style.cssText = 'height:420px; flex:none; overflow:auto;';
        const field = /** @type {any} */ (right.querySelector('[data-pane-section="search"] dm-input')); field.value = 'Kvarn'; field.dispatchEvent(new Event('input', { bubbles: true })); field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        const hits = () => /** @type {HTMLElement[]} */ (Array.from(right.querySelectorAll('.dm-graph-hits .dm-list-item'))); await waitFor(() => hits().length > 0, 10000, 'the hits'); await wait(300);
        const tops = () => hits().map((x) => Math.round(x.getBoundingClientRect().top - right.getBoundingClientRect().top));
        const said = (/** @type {number} */ most) => `${c.count} hits${c.all ? ', all shown' : ''}, ${c.labels.length} label(s), scrolled ${c.scrolled || 0}: they moved ${most} px at most`;
        const first = hits().length;
        if (c.all) { const more = /** @type {HTMLElement} */ (right.querySelector('[data-graph-hits-all] button, button[data-graph-hits-all]')); more.focus({ preventScroll: true }); more.click(); await waitFor(() => hits().length === c.count, 5000, 'all hits'); assert.ok(document.activeElement === hits()[8] && !right.querySelector('[data-graph-hits-all]'), 'the focus on the first of the rest'); }
        right.scrollTop = c.scrolled || 0; await wait(100); let most = 0;
        for (const n of c.press) {
          const hit = hits()[n]; const name = String((hit.querySelector('.dm-truncate') || {}).textContent); if (c.all && n !== 21) { hit.scrollIntoView({ block: 'center' }); await wait(100); }
          const were = tops(); const moved = () => { const now = tops(); return now.length === were.length ? Math.max(...now.map((y, k) => Math.abs(y - were[k]))) : 999; };
          hit.focus({ preventScroll: true }); hit.click();
          // Also while the drawing is made anew: the next hit may be pressed at once.
          for (let i = 0; i < 25; i++) { most = Math.max(most, moved()); await wait(40); }
          await idle(); await waitFor(() => { const el = right.querySelector('[data-pane-section="selected"]'); return el && String(el.textContent).includes(name); }, 10000, name + ' chosen'); most = Math.max(most, moved());
        }
        const last = hits(); const facts = down(right, '[data-pane-section="selected"]'); const from = (/** @type {number} */ k) => facts - (tops()[k] + Math.round(right.scrollTop));
        told.push(`${said(most)}, the node's facts ${from(0)} px under the first hit and ${from(last.length - 1)} px under the last shown`); assert.ok(most <= 1, told.join('; '));
        assert.equal(first, Math.min(8, c.count), 'the first eight at first'); assert.equal(!!right.querySelector('[data-graph-hits-all]'), c.count > 8 && !c.all, 'the rest at a press');
        assert.ok(document.activeElement === last[c.press[c.press.length - 1]], 'the hit pressed keeps the focus');
        // Chosen in the drawing instead, the node is first again.
        if (c.labels.length === 1) {
          cy().nodes().filter((/** @type {any} */ x) => String(x.data('id')) === 'n0')[0].emit('tap');
          await waitFor(() => /** @type {Element} */ (right.querySelector(':scope > dm-collapsible')).getAttribute('data-pane-section') === 'selected' && right.scrollTop === 0, 5000, 'the node chosen in the drawing first');
        }
      } finally { consent.setAsker(null); root.remove(); await datasets.remove(ds.id); }
    }
    return told.join('; ');
  }, 180000);

  test('inspector order: a document has the chosen paragraph first, then the search and the document (P-3257)', async (assert) => {
    const ds = await datasets.create({ name: 'Ordning dokument', kind: 'document', columns: [['dokument', 'text'], ['sida', 'integer'], ['stycke', 'integer'], ['typ', 'text'], ['text', 'text']].map(([name, type]) => ({ name, type })),
      rows: [['a.pdf', 1, 1, 'text', 'Första stycket.'], ['a.pdf', 1, 2, 'text', 'Andra stycket.'], ['b.txt', 1, 1, 'text', 'En annan text.']] });
    const p = (/** @type {number} */ n) => (/** @type {HTMLElement} */ root) => root.querySelectorAll('.dm-center .dm-document-text p')[n];
    return asksKind(assert, { ds, first: p(0), second: p(1), parts: ['search', 'document', 'paragraph', 'comments'], none: ['search', 'document', 'comments'], chosen: ['paragraph', 'search', 'document', 'comments'] });
  }, 60000);

  test('inspector order: pictures have the chosen picture first, then the search among them (P-3257)', async (assert) => {
    const ds = await datasets.create({ name: 'Ordning bilder', kind: 'images', columns: [['fil', 'text'], ['typ', 'text'], ['storlek', 'integer'], ['bredd', 'integer'], ['hojd', 'integer']].map(([name, type]) => ({ name, type })),
      rows: [['a.jpg', 'image/jpeg', 1000, 200, 150], ['b.jpg', 'image/jpeg', 2000, 200, 150]] });
    const item = (/** @type {number} */ n) => (/** @type {HTMLElement} */ root) => root.querySelectorAll('.dm-center .dm-photos-item')[n];
    return asksKind(assert, { ds, first: item(0), second: item(1), parts: ['find', 'picture', 'picture-edit', 'comments'], none: ['find', 'picture'], chosen: ['picture', 'picture-edit', 'comments', 'find'] });
  }, 60000);
})();

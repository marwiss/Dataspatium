// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a grid that the file has on a storey of its own far from the building (sea level, as Archicad and Revit write it): read
 * for the building's storeys too (data/ifc-step), its crossings set out there (data/set-out), written where the file has it
 * (io/exporters/ifcx), and in Bearbeta drawn in 3D at the storey worked on with no tag over another, shown and hidden with Rutnät in
 * Visning och filter in 3D and in plan, and its card saying where it stands. Own test data (tests/fixtures/drawing-house).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const step = D.require('data/ifc-step');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  const house = (gridAt) => D.require('tests/fixtures/drawing-house').ifcText({ gridAt });
  const bytes = (text) => new TextEncoder().encode(text);

  test('grid on a storey of its own: given to the building\'s storeys with where it stands, and only when that one lies clear of them', async (assert) => {
    const { storeys } = await step.plan(bytes(house(-47)));
    assert.deepEqual(storeys.map((s) => [s.name, s.grids.length]), [['Havsnivå', 8], ['Plan 1', 8], ['Tak', 8]]);
    const [sea, one, two] = storeys;
    assert.ok(sea.grids.every((g) => g.away && !g.home), 'marked where it stands');
    const home = { id: sea.id, name: 'Havsnivå', elevation: -47 };
    assert.ok([...one.grids, ...two.grids].every((g) => !g.away && JSON.stringify(g.home) === JSON.stringify(home)), JSON.stringify(one.grids[0]));
    assert.deepEqual(one.grids.find((g) => g.tag === 'Bdu').pts, [[5.2, -2], [5.2, 10]], 'in the storey\'s own plane');
    // Half a metre down is the building's own ground, and above it the same holds.
    const low = (await step.plan(bytes(house(-0.5)))).storeys;
    assert.deepEqual(low.map((s) => s.grids.length), [8, 0, 0]); assert.ok(!low[0].grids.some((g) => g.away || g.home));
    const high = (await step.plan(bytes(house(60)))).storeys;
    assert.deepEqual(high.map((s) => [s.name, s.grids.length, !!s.grids[0].away]), [['Plan 1', 8, false], ['Tak', 8, false], ['Havsnivå', 8, true]]);

    const setOut = D.require('data/set-out');
    const points = setOut.pointsOf({ storeys }, { ids: [], grid: true }).points;
    assert.equal(points.length, 12, 'six axes by two');
    assert.ok(points.every((p) => p.storey === 'Plan 1' && p.at[2] === 0), 'at the building\'s lowest storey: ' + JSON.stringify(points[0]));
    assert.deepEqual(new Set(setOut.pointsOf({ storeys }, { ids: [], grid: true, storey: 'Havsnivå' }).points.map((p) => p.at[2])), new Set([-47]), 'and at its own when that one is asked for');
    return 'ok';
  });

  test('grid on a storey of its own: written as IFCX where the file has it', async (assert) => {
    if (!D.require('engines/ifc')) return 'skipped';
    const text = house(-47); const { storeys } = await step.plan(bytes(text));
    const io = D.require('io/exporters/ifcx'); const got = await io.read(bytes(text), { grids: true });
    const sea = (text.match(/IFCBUILDINGSTOREY\('([^']+)',\$,'Havsniv/) || [])[1];
    assert.ok(sea, 'the storey in the text');
    assert.deepEqual(got.grids.map((g) => [g.name, g.parent, g.axes.length]), [['Stomnät', sea, 8]]);
    assert.ok(got.grids[0].axes.every((a) => a.points.every((p) => Math.abs(p[2] + 47) < 1e-6)), 'at its own height');
    assert.equal(storeys.length, 3);
    return 'ok';
  }, 120000);

  test('grid on a storey of its own in Bearbeta: at the storey worked on, no tag over another, Rutnät on and off, and its card', async (assert) => {
    const made = [];
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root);
    const q = (sel) => /** @type {any} */ (root.querySelector(sel));
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const ds = await D.require('io/import').run(new File([house(-47)], 'rutnat.ifc'), { format: 'model' }, null, 'Rutnätshus');
      made.push(ds.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store');
      shell.store.set({ selectedId: ds.id }); shell.activate('rita');
      const canvas = await waitFor(() => q('.dm-model-host:not(.dm-model-plan) canvas.dm-model-canvas'), 60000, 'the 3D view');
      await waitFor(() => canvas.getAttribute('data-model-grids') === '8', 30000, 'the grid drawn');
      const hd = q('.dm-model-host:not(.dm-model-plan)')._dmModel;
      const tags = () => /** @type {HTMLElement[]} */ (Array.from(root.querySelectorAll('.dm-model-grid-tag'))).filter((e) => !e.hidden);
      /** Whether A's first bubble stands where the end of the axis is at a height. */
      const standsAt = (z) => { hd.redraw(); const e = tags().find((x) => x.textContent === 'A'); const p = hd.screenOf([0, -2, z]); return !!e && Math.abs(parseFloat(e.style.left) - p[0]) <= 1.5 && Math.abs(parseFloat(e.style.top) - p[1]) <= 1.5; };
      assert.ok(standsAt(0) && !standsAt(-47), 'at Plan 1, not 47 m under it');
      /** The visible bubbles that lie over one another. */
      const over = () => { const r = tags().map((e) => [e.textContent, e.getBoundingClientRect()]); return r.flatMap(([a, x], i) => r.slice(i + 1).filter(([, y]) => /** @type {DOMRect} */ (x).left < /** @type {DOMRect} */ (y).right - 0.5 && /** @type {DOMRect} */ (y).left < /** @type {DOMRect} */ (x).right - 0.5 && /** @type {DOMRect} */ (x).top < /** @type {DOMRect} */ (y).bottom - 0.5 && /** @type {DOMRect} */ (y).top < /** @type {DOMRect} */ (x).bottom - 0.5).map(([b]) => `${a}/${b}`)); };
      for (const name of ['top', 'iso', 'front']) { hd.standardView(name); hd.redraw(); await wait(60); assert.deepEqual(over(), [], name + ': no tag over another'); }
      hd.standardView('top'); hd.redraw();
      assert.ok(['A', 'B', 'C', '1', '2'].every((x) => tags().some((e) => e.textContent === x)) && tags().length > 10, 'and most of them seen from above: ' + tags().map((e) => e.textContent));
      hd.standardView('iso');

      // The filter's storey takes the grid with it, and Rutnät takes it away and back.
      const storey = await waitFor(() => /** @type {any} */ (Array.from(root.querySelectorAll('[data-model-controls] dm-select')).find((x) => x.getAttribute('aria-label') === t('model.filter.storey'))), 10000, 'the filter\'s storey');
      const pick = (name) => { storey.value = name; storey.dispatchEvent(new Event('change', { bubbles: true })); };
      pick('Tak'); await waitFor(() => standsAt(2.8), 5000, 'the grid at Tak');
      pick(''); await waitFor(() => standsAt(0), 5000, 'and at Plan 1 again');
      const turn = (on) => { const sw = q('[data-model-grid-switch]'); sw.checked = on; sw.dispatchEvent(new Event('change', { bubbles: true })); };
      assert.ok(q('[data-model-grid-switch]').checked, 'on from the start');
      turn(false); assert.equal(canvas.getAttribute('data-model-grids'), '0'); assert.equal(tags().length, 0, 'no bubble left');
      turn(true); assert.equal(canvas.getAttribute('data-model-grids'), '8');

      // In plan on the building's storey: seen, picked with its true place, and neither when hidden.
      const menu = await waitFor(() => q('[data-model-tools-storey]'), 10000, 'the storey menu');
      menu.items().find((x) => x.id === 'Plan 1').onSelect();
      q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
      const plan = await waitFor(() => { const m = q('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey && m._dmStorey.name === 'Plan 1' && m._dmStorey; }, 30000, 'Plan 1 in plan');
      plan.map.renderSync();
      const at = () => { const p = plan.pixelOf([5.2, -1.2]); return plan.gridAt(p[0], p[1]); };
      assert.deepEqual([at().tag, at().at, at().axes.length], ['Bdu', [0, 0], 8]);
      turn(false); assert.equal(at(), null, 'hidden, not picked'); assert.equal(plan.gridNear([5.2, -1.2, 0]), null);
      turn(true); assert.equal(at().tag, 'Bdu');

      // The card, from the grid's row in Struktur.
      const shellEl = q('.dm-shell');
      if (shellEl.getAttribute('data-left') === 'closed') (q('[data-panel-toggle="left"] button') || q('[data-panel-toggle="left"]')).click();
      const section = /** @type {any} */ (await waitFor(() => q('.dm-left dm-collapsible[data-pane-section="structure"]'), 10000, 'the section Struktur'));
      if (!section.details.open) section.querySelector('summary').click();
      const rowOf = (re) => /** @type {any} */ (Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')).find((b) => re.test(b.textContent || '')));
      await waitFor(() => rowOf(/Havsnivå/), 30000, 'the storey in the tree');
      if (!rowOf(/Stomnät/)) { const box = rowOf(/Havsnivå/).closest('[data-tree-row]'); const fold = (box || rowOf(/Havsnivå/)).querySelector('[data-part="toggle"]'); if (fold) fold.click(); }
      (await waitFor(() => rowOf(/Stomnät/), 10000, 'the grid in the tree')).click();
      const line = await waitFor(() => { const e = q('.dm-right [data-record-grid-home]'); return e && !e.hidden && e.textContent && e; }, 60000, 'where it stands');
      assert.ok(line.textContent.includes('Havsnivå') && /[-−]47/.test(line.textContent), line.textContent);
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made) await D.require('data/datasets').remove(id).catch(() => {});
    }
    return 'ok';
  }, 240000);
})();

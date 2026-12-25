// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Bearbeta with an IFC model, a walk for each of its views: every button of the view, its bars, its menus and the side panels pressed
 * once (P-871; tests/walk.js says what a fault is). `?walk=<view>` runs one view alone (3d, 2d, both, step, graph, table).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('ai.section', 'finding-marks.off');
  const { test } = D.require('tests/harness');
  const { walk, end } = D.require('tests/walk');
  const { t } = D.require('ui/i18n');
  const asked = (() => { try { return new URLSearchParams(location.search).get('walk'); } catch (_e) { return null; } })();
  const VIEWS = { '3d': 'bearbeta.tab.model', '2d': 'model.tab.2d', both: 'model.tab.both', step: 'model.tab.step', graph: 'model.tab.graph', table: 'bearbeta.tab.table' };
  for (const [view, key] of Object.entries(VIEWS)) {
    test(`every button: bearbeta with the model, ${view}`, async (assert) => {
      if (asked && asked !== view) return 'skipped: another walk was asked for';
      if (view === 'both' && matchMedia('(max-width: 1099px)').matches) return 'no such view in a narrow window';
      const got = await walk('bearbeta', 'model', { only: t(key) });
      assert.deepEqual(got.faults, [], 'faults');
      return `${got.pressed} presses`;
    }, 300000);
  }
  test('every button in Bearbeta with a model: cleanup', end, 60000);
})();

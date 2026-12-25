// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The modes with the datasets that tests/journey-modes.test.js leaves out: a detailed plan, a map layer, a graph and a collection of
 * pictures, every button pressed once and every item of the menus (P-1539; tests/walk.js says what a fault is), and Bearbeta with the
 * graph and the map layer, which tests/journey-work.test.js has not. Nothing is fetched. `?walk=<mode>,<kind>` runs one walk alone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('maps.overlays', 'github.sync', 'plan.textScale');
  const { test } = D.require('tests/harness');
  const { walk, end } = D.require('tests/walk');
  const MODES = ['rita', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela'];
  const asked = (() => { try { return new URLSearchParams(location.search).get('walk'); } catch (_e) { return null; } })();

  for (const kind of ['plan', 'layer', 'graph', 'images']) for (const mode of (kind === 'graph' || kind === 'layer' ? ['bearbeta'] : []).concat(MODES)) {
    test(`every button: ${mode} with the ${kind}`, async (assert) => {
      if (asked && asked !== `${mode},${kind}` && asked !== mode && asked !== kind) return 'skipped: another walk was asked for';
      const got = await walk(mode, kind);
      assert.deepEqual(got.faults, [], 'faults');
      return `${got.pressed} presses`;
    }, 300000);
  }

  test('every button with the other kinds: cleanup', end, 60000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Bearbeta with a table, a collection of documents, one of pictures and a detailed plan: every button of each view, its bars, its
 * menus and the side panels pressed once (P-871; tests/walk.js says what a fault is). The table has a column chosen, whose quick
 * actions stand to the right. A model's views are in tests/journey-work-model.test.js. `?walk=<kind>` runs one kind alone.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('maps.overlays', 'ai.section', 'plan.textScale');
  const { test } = D.require('tests/harness');
  const { waitFor, wait } = D.require('tests/person');
  const { V, calm, walk, end } = D.require('tests/walk');
  const asked = (() => { try { return new URLSearchParams(location.search).get('walk'); } catch (_e) { return null; } })();
  /** A column chosen in the table, as a click on its head with Shift does. */
  async function column() {
    const head = V.p.root.querySelector('.dm-center dm-table button[role="columnheader"]');
    if (!head || V.p.root.querySelector('.dm-right [data-pane-section="quick"]')) return;
    head.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true }));
    await waitFor(() => V.p.root.querySelector('.dm-right [data-pane-section="quick"]'), 5000, 'the column in the inspector').catch(() => {});
    await wait(40); await calm();
  }
  for (const kind of ['table', 'document', 'images', 'plan']) {
    test(`every button: bearbeta with the ${kind}`, async (assert) => {
      if (asked && asked !== kind) return 'skipped: another walk was asked for';
      const got = await walk('bearbeta', kind, { prepare: column });
      assert.deepEqual(got.faults, [], 'faults');
      return `${got.pressed} presses`;
    }, 300000);
  }
  test('every button in Bearbeta: cleanup', end, 60000);
})();

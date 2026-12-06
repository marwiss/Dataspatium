// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the process guide (F192 a, PLAN 28.8): the processes as checklists with marks set by the checks or by the person, a
 * person's tick that a passing check does not take over but a failing one does, and the card in Hantera with its statuses, the
 * person's tick and Öppna, which goes to the step's mode with the model chosen.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const idb = D.require('platform/storage/idb');

  test('process guide: the steps are marked by the checks or by the person, and a failing check takes over a tick', async (assert) => {
    const guide = D.require('data/process-guide');
    const id = 'process-test-' + Date.now();
    try {
      assert.deepEqual(guide.PROCESSES.map((p) => p.id), ['bygglov', 'bygghandling', 'kontrollplan', 'lovgranskning']);
      for (const p of guide.PROCESSES) for (const s of p.steps) {
        assert.ok(t('process.step.' + p.id + '.' + s.id) !== 'process.step.' + p.id + '.' + s.id, p.id + '.' + s.id + ' has its words');
        assert.ok(['inhamta', 'hantera', 'soka', 'bearbeta', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela'].includes(s.mode), s.id + ' goes to a mode');
      }
      let p = await guide.progress(id, 'bygglov');
      assert.ok(p.done === 0 && p.steps.every((s) => s.status === 'todo'), 'nothing done');
      await guide.mark(id, 'permit', { ok: false });
      await guide.mark(id, 'drawings', {});
      p = await guide.progress(id, 'bygglov');
      assert.equal(p.steps.find((s) => s.id === 'permit').status, 'fail', 'a check that did not pass');
      assert.equal(p.steps.find((s) => s.id === 'drawings').status, 'done', 'an action that ran');
      assert.equal(p.done, 1);
      await guide.mark(id, 'rules', { by: 'person', ok: true });
      await guide.mark(id, 'rules', { ok: true });
      assert.equal((await guide.marks(id)).rules.by, 'person', 'a passing check leaves the person\'s tick');
      await guide.mark(id, 'rules', { ok: false });
      assert.equal((await guide.progress(id, 'bygghandling')).steps.find((s) => s.id === 'rules').status, 'fail', 'a failing check takes over, also in the other process');
      await guide.unmark(id, 'rules');
      assert.ok(!(await guide.marks(id)).rules, 'unticked');
    } finally { await idb.deleteSetting('process.' + id); }
  });

  test('process guide: the card shows the steps with their status, takes a tick and opens the step\'s mode with the model', async (assert) => {
    const guide = D.require('data/process-guide');
    const id = 'process-card-' + Date.now();
    const opened = []; const set = [];
    const ctx = { ui: { button: D.require('ui/basic').button }, store: { set: (o) => set.push(o) }, shell: { activate: async (mode) => { opened.push(mode); } } };
    await guide.mark(id, 'permit', { ok: true });
    const el = D.require('ui/kinds/process-card').card(ctx, { id, kind: 'model' });
    document.body.appendChild(el);
    try {
      const permit = await waitFor(() => el.querySelector('[data-process-step="permit"]'), 3000, 'the steps');
      assert.equal(permit.getAttribute('data-process-status'), 'done');
      assert.equal(el.querySelector('[data-process-step="place"]').getAttribute('data-process-status'), 'todo');
      assert.ok(el.textContent.includes(t('process.done', { n: 1, of: 7 })), 'one of seven done');
      const tick = /** @type {any} */ (el.querySelector('[data-process-tick="place"]'));
      tick.checked = true; tick.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => el.querySelector('[data-process-step="place"][data-process-status="done"]'), 3000, 'the tick');
      assert.equal((await guide.marks(id)).place.by, 'person');
      /** @type {any} */ (el.querySelector('[data-process-open="drawings"] button')).click();
      await waitFor(() => opened.length, 3000, 'the mode');
      assert.deepEqual(opened, ['exportera'], 'the drawings are made in Exportera');
      assert.ok(set.some((o) => o.selectedId === id), 'with the model chosen');
      const choose = /** @type {any} */ (el.querySelector('[data-process-choose]'));
      choose.value = 'kontrollplan'; choose.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => el.querySelector('[data-process-step="publish"]'), 3000, 'the control plan\'s steps');
    } finally { el.remove(); await idb.deleteSetting('process.' + id); }
  });
})();

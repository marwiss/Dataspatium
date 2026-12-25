// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The hands of a test that models through the interface (P-127, P-108): the tools chosen in the strip, the pointer pressed at points of
 * the project's plan on the 3D view, and the steps previewed and approved in Ändringar.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/pointer', [], () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    /** @param {HTMLElement} root the element the app is started in @param {any} assert */
    function hands(root, assert) {
      const q = (sel) => /** @type {any} */ (root.querySelector(sel));
      /** What the panels say, for the message of a wait that fails. */
      const said = () => ['[data-model-tools-error]', '[data-model-tools-hint]', '[data-ai-error]', '[data-changes-error]', '[data-ai-report]'].map((s) => (q(s) ? `${s} ${q(s).textContent.slice(0, 300)}` : '')).filter(Boolean).join(' | ');
      const waitFor = async (fn, ms, what) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`timed out: ${what}; ${said()}`); await wait(40); } };
      const press = (el) => (el.querySelector('button') || el).click();
      const set = (sel, value, kind = 'change') => { const el = q(sel); el.value = value; el.dispatchEvent(new Event(kind)); };
      const view = () => { const host = q('[data-model-frame] .dm-model-host'); return host && host._dmModel && host.querySelector('canvas') ? host._dmModel : null; };
      /** The steps in Ändringar, a folded run of one kind by its number. */
      const steps = () => Array.from(root.querySelectorAll('.dm-right [data-ai-changes] > li')).reduce((sum, li) => sum + Number(li.getAttribute('data-ai-steps-run') || 1), 0);
      const use = async (tool, sel) => {
        q('[data-model-tools-group="build"]').items().find((x) => x.id === tool).onSelect();
        await waitFor(() => q(sel) && view(), 20000, tool);
      };
      /** Presses the pointer at points of the project's plan, on the 3D view as it is at each press. @param {number[][]} pts */
      const clicks = async (pts) => {
        for (const p of pts) {
          const inside = (v, px) => { const b = v.renderer.domElement.getBoundingClientRect(); return px[0] > 2 && px[1] > 2 && px[0] < b.width - 2 && px[1] < b.height - 2; };
          let v = await waitFor(() => { const x = view(); return x && x.tool() ? x : null; }, 20000, 'the tool on the view');
          if (!inside(v, v.screenOf([p[0], p[1], 0]))) { v.setProjection('orthographic'); v.standardView('top'); await wait(400); v = await waitFor(() => { const x = view(); return x && x.tool() ? x : null; }, 20000, 'the tool on the view from above'); }
          const px = v.screenOf([p[0], p[1], 0]);
          assert.ok(inside(v, px), 'the point ' + p + ' in the view: ' + px);
          const canvas = v.renderer.domElement; const b = canvas.getBoundingClientRect();
          canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {};
          for (const type of ['pointerdown', 'pointerup']) canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 1, button: 0, clientX: b.left + px[0], clientY: b.top + px[1] }));
          await wait(60);
        }
      };
      /** Förhandsgranska and Godkänn, until the change set is empty. */
      const approve = async () => {
        let pressed = 0;
        await waitFor(() => {
          const ok = q('.dm-right [data-ai-approve]');
          // The person's own steps can be approved unseen; the journeys read the preview first.
          if (ok && !ok.disabled && q('.dm-right [data-ai-findings]')) return true;
          const pre = q('.dm-right [data-ai-preview]');
          if (pre && !pre.disabled && !pre.loading && Date.now() - pressed > 5000) { pressed = Date.now(); press(pre); }
          return false;
        }, 240000, 'the preview');
        assert.equal(q('.dm-right [data-ai-findings]').getAttribute('data-ai-findings'), '0', 'no errors in the preview: ' + said());
        press(q('.dm-right [data-ai-approve]'));
        await waitFor(() => steps() === 0, 240000, 'the approval');
      };
      return { q, said, waitFor, press, set, view, steps, use, clicks, approve };
    }
    return { hands };
  });
})();

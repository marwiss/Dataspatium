// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A press on Godkänn that outlives the panel it was made in (P-2603). The steps are tried before they are approved, and that takes a while; when
 * the view is drawn anew meanwhile, the panel of the change set is another one, with the same steps out of their draft (data/model-drafts). The
 * press then holds for that panel, for the same steps and a few seconds only. When none takes it, the person is told that nothing was approved.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/approval-asked', ['ui/base', 'ui/overlays'], (base, overlays) => {
    /** How long a press waits for the next panel, in ms. */ const WAITS = 10000;
    /** @type {Map<string, {steps: string, timer: any}>} */ const asked = new Map();
    /** The panels that stand, by dataset. @type {Map<string, Set<{steps: () => string, approve: () => any}>>} */ const standing = new Map();
    /** A panel stands. @param {string} id the dataset @param {{steps: () => string, approve: () => any}} panel @returns {() => void} it is gone */
    function stand(id, panel) {
      const all = standing.get(id) || new Set(); all.add(panel); standing.set(id, all);
      return () => { all.delete(panel); if (!all.size && standing.get(id) === all) standing.delete(id); };
    }
    /** The press goes on to the panel that has the same steps, now or in a moment. @param {string} id @param {string} steps their text @param {number} [ms] */
    function pass(id, steps, ms = WAITS) {
      const next = Array.from(standing.get(id) || []).find((x) => x.steps() === steps); if (next) { void next.approve(); return; }
      const was = asked.get(id); if (was) clearTimeout(was.timer);
      asked.set(id, { steps, timer: setTimeout(() => { asked.delete(id); overlays.toast.show(base.t('changes.approve.lost'), { kind: 'warn' }); }, ms) });
    }
    /** Whether a press waits for these steps; it is then taken. @param {string} id @param {string} steps */
    function take(id, steps) { const x = asked.get(id); if (!x || x.steps !== steps) return false; clearTimeout(x.timer); asked.delete(id); return true; }
    return { stand, pass, take };
  });
})();

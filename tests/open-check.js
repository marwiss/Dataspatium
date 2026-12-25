// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's checks in Kontrollera are a list (ui/modes/model-checks): `open` chooses one by its row and gives its card, in the
 * inspector or, for a wide one, in the work area. From a wide card it goes back to the list first.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/open-check', [], () => {
    /** One step towards the card, for a wait of the caller's own. @param {ParentNode} root @param {string} id @returns {any} the card, null when it is not shown yet */
    function step(root, id) {
      const card = () => (root.querySelector('[data-kontrollera-model]') ? root.querySelector(`[data-card="${id}"]`) : null);
      // On a narrow window, or with the inspector hidden, a check shown there is not seen until its row is pressed.
      const hidden = (el) => { const shell = el.closest('.dm-shell'); return !!el.closest('.dm-right') && !!shell && shell.getAttribute('data-right') === 'closed'; };
      if (card() && !hidden(card())) return card();
      const wide = root.querySelector('[data-check-wide]:not([hidden]) [data-check-back]');
      if (wide) /** @type {HTMLElement} */ (wide.querySelector('button') || wide).click();
      const row = /** @type {HTMLElement|null} */ (root.querySelector(`[data-check-open="${id}"]`));
      if (row) row.click();
      return card();
    }
    /** @param {ParentNode} root @param {string} id @param {number} [ms] @returns {Promise<any>} the card */
    async function open(root, id, ms = 20000) {
      for (const end = Date.now() + ms; ;) {
        const card = step(root, id); if (card) return card;
        if (Date.now() > end) throw new Error(`the check ${id} is not in the list: ` + Array.from(root.querySelectorAll('[data-check-open]')).map((x) => x.getAttribute('data-check-open')).join(', '));
        await new Promise((r) => setTimeout(r, 40));
      }
    }
    /** Chooses an entry of the schedule's menus in Bearbeta (ui/bearbeta/schedule-view; P-1487). @param {ParentNode} root @param {string} id */
    function schedule(root, id) {
      const all = Array.from(root.querySelectorAll('[data-schedule4d-menu]')).flatMap((x) => /** @type {any} */ (x).items()); const it = all.find((x) => x.id === id);
      if (!it) throw new Error(`no ${id} among ${all.map((x) => x.id).join(', ')}`); it.onSelect(); return it;
    }
    return { open, step, schedule };
  });
})();

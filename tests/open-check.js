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
    /**
     * The Modell tab's tools in Analysera (ui/analysis/model-panel) the way a person has them: a row of groups and a row of the open
     * group's tools, or on a narrow window one list with the groups as headings. What is not shown is never pressed.
     */
    const shown = (/** @type {any} */ el) => !!el && el.getClientRects().length > 0;
    async function until(/** @type {() => any} */ find, /** @type {string} */ what, ms = 8000) {
      for (const end = Date.now() + ms; ;) { const got = find(); if (got) return got; if (Date.now() > end) throw new Error('not shown: ' + what); await new Promise((r) => setTimeout(r, 40)); }
    }
    /** The list when that is what is shown, else null. @param {ParentNode} root @returns {HTMLSelectElement|null} */
    const toolList = (root) => { const list = /** @type {any} */ (root.querySelector('.dm-center [data-model-tool-pick] select')); return shown(list) ? list : null; };
    /** Presses a tab that is shown, by its text. @param {ParentNode} root @param {string} text */
    const tab = async (root, text) => { (await until(() => Array.from(root.querySelectorAll('.dm-center dm-tabs button')).find((b) => b.textContent.trim() === text && shown(b)), 'the tab ' + text)).click(); };
    /** Chooses a tool by its tabs or in the list. @param {ParentNode} root @param {string} id */
    async function tool(root, id) {
      const { t } = D.require('ui/i18n'); const group = t('model.toolgroup.' + D.require('ui/analysis/model-panel').groupOf(id)); const name = t('model.tool.' + id);
      await until(() => toolList(root) || shown(root.querySelector('.dm-center [data-model-analysis-groups]')), 'the tools');
      const list = toolList(root); if (!list) { await tab(root, group); await tab(root, name); return; }
      const option = Array.from(list.options).find((o) => o.textContent.trim() === name && /** @type {any} */ (o.parentElement).label === group);
      if (!option) throw new Error(`no ${name} under ${group} in the list of tools: ` + Array.from(list.options, (o) => o.textContent).join(', '));
      list.value = option.value; list.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return { open, step, schedule, tool, tab, toolList };
  });
})();

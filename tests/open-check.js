// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's checks in Kontrollera are a list (ui/modes/model-checks): `open` chooses one by its row and gives its card, in the
 * inspector or, for a wide one, in the work area. From a wide card it goes back to the list first. The groups of the list start folded (P-3195):
 * `row` opens them by their headings until the check's row is there, `groups` all of them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/open-check', [], () => {
    const heading = (/** @type {Element} */ g) => /** @type {HTMLElement} */ (g.querySelector('[data-part="main"]') || g);
    const folded = (/** @type {ParentNode} */ root) => Array.from(root.querySelectorAll('[data-check-group]')).filter((g) => heading(g).getAttribute('aria-expanded') === 'false').map((g) => String(g.getAttribute('data-check-group')));
    /** Presses the heading of a group that is folded; the rows are drawn anew by it. */
    const unfold = (/** @type {ParentNode} */ root, /** @type {string} */ g) => { const el = root.querySelector(`[data-check-group="${g}"]`); if (el && heading(el).getAttribute('aria-expanded') === 'false') heading(el).click(); };
    /** Opens every group of the list. @param {ParentNode} root */
    function groups(root) { for (const g of folded(root)) unfold(root, g); }
    /** A check's row, its group opened when it is folded. @param {ParentNode} root @param {string} id @returns {any} null when no group has it */
    function row(root, id) {
      const find = () => root.querySelector(`[data-check-row="${id}"]`); if (find()) return find();
      for (const g of folded(root)) { unfold(root, g); if (find()) break; }
      return find();
    }
    /** One step towards the card, for a wait of the caller's own. @param {ParentNode} root @param {string} id @returns {any} the card, null when it is not shown yet */
    function step(root, id) {
      const card = () => (root.querySelector('[data-kontrollera-model]') ? root.querySelector(`[data-card="${id}"]`) : null);
      // On a narrow window, or with the inspector hidden, a check shown there is not seen until its row is pressed.
      const hidden = (el) => { const shell = el.closest('.dm-shell'); return !!el.closest('.dm-right') && !!shell && shell.getAttribute('data-right') === 'closed'; };
      if (card() && !hidden(card())) return card();
      const wide = root.querySelector('[data-check-wide]:not([hidden]) [data-check-back]');
      if (wide) /** @type {HTMLElement} */ (wide.querySelector('button') || wide).click();
      const line = row(root, id); if (line) line.querySelector('[data-check-open]').click();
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
     * Analysera the way a person has it (A1): over the page the row Verktyg, Kod and Anteckningsbok, under it in Kod the languages, and the
     * tools as a list in the object panel, or on a narrow window as a select with the groups as headings. What is not shown is never pressed.
     */
    const shown = (/** @type {any} */ el) => !!el && el.getClientRects().length > 0;
    async function until(/** @type {() => any} */ find, /** @type {string} */ what, ms = 8000) {
      for (const end = Date.now() + ms; ;) { const got = find(); if (got) return got; if (Date.now() > end) throw new Error('not shown: ' + what); await new Promise((r) => setTimeout(r, 40)); }
    }
    /** The list when that is what is shown, else null. @param {ParentNode} root @returns {HTMLSelectElement|null} */
    const toolList = (root) => { const list = /** @type {any} */ (root.querySelector('.dm-center .dm-tool-pick select')); return shown(list) ? list : null; };
    /** Presses a tab that is shown, by its text. @param {ParentNode} root @param {string} text */
    const tab = async (root, text) => { (await until(() => Array.from(root.querySelectorAll('.dm-center dm-tabs button')).find((b) => b.textContent.trim() === text && shown(b)), 'the tab ' + text)).click(); };
    /** A model's tool. @param {ParentNode} root @param {string} id */
    const tool = (root, id) => analysis(root, 'model', id);
    const CODE = ['r', 'python', 'sql', 'cypher', 'regex'];
    /** The tab Analysera has open: `r` to `regex`, `notebook`, or the kind of the tools. @param {ParentNode} root @returns {string} */
    function at(root) {
      const areas = /** @type {any} */ (root.querySelector('.dm-center [data-areas]')); if (!areas) return '';
      if (areas.active === 'notebook') return 'notebook';
      const el = /** @type {any} */ (root.querySelector(areas.active === 'code' ? '.dm-center [data-code-tabs]' : '.dm-center [data-tool-pick]')); return !el ? '' : areas.active === 'code' ? el.active : el.getAttribute('data-tool-pick');
    }
    /** The tool that is open. @param {ParentNode} root @returns {string} */
    const toolNow = (root) => { const el = /** @type {any} */ (root.querySelector('.dm-center [data-tool-pick]')); return el ? el.active : ''; };
    /** What Analysera offers: the tabs that can be opened, and the tools as `at:tool`, whether their group is folded or not. @param {ParentNode} root */
    function offers(root) {
      const el = /** @type {any} */ (root.querySelector('.dm-center [data-tool-pick]')); if (!el) return [];
      const own = el.getAttribute('data-tool-pick'); return el.options.map((/** @type {any} */ x) => (String(x.value).includes(':') ? String(x.value) : own + ':' + x.value));
    }
    /**
     * Opens one of Analysera's tabs, and a tool in it. Without a tool its first one when another kind's is open. @param {ParentNode} root @param {string} id @param {string} [name]
     */
    async function analysis(root, id, name) {
      const row = (/** @type {string} */ part, /** @type {string} */ want) => until(() => { const el = root.querySelector(`.dm-center [data-${part}]`); const i = el ? /** @type {any} */ (el).tabs.findIndex((/** @type {any} */ x) => x.id === want) : -1; return i < 0 ? null : /** @type {any} */ (el).querySelectorAll('[role="tab"]')[i]; }, `the tab ${want} in ${part}`);
      const press = (/** @type {any} */ el) => { if (el.getAttribute('aria-selected') !== 'true') el.click(); };
      press(await row('areas', id === 'notebook' ? 'notebook' : CODE.includes(id) ? 'code' : 'tools'));
      if (id === 'notebook') return;
      if (CODE.includes(id)) { press(await row('code-tabs', id)); return; }
      const key = await until(() => offers(root).find((/** @type {string} */ x) => (name ? x === id + ':' + name : x.startsWith(id + ':'))), `the tool ${id} ${name || ''} among ${offers(root).join(', ')}`);
      if (!name && at(root) === id) return;
      const list = toolList(root);
      if (list) { list.value = at(root) === id ? key.slice(id.length + 1) : key; list.dispatchEvent(new Event('change', { bubbles: true })); return; }
      const line = () => /** @type {any} */ (root.querySelector(`.dm-left [data-tool="${key}"]`));
      if (!line()) for (const g of Array.from(root.querySelectorAll('.dm-left [data-tool-group] > [data-part="main"][aria-expanded="false"]')).map((x) => /** @type {any} */ (x.parentElement).getAttribute('data-tool-group'))) {
        const head = root.querySelector(`.dm-left [data-tool-group="${g}"] > [data-part="main"]`); if (head) /** @type {any} */ (head).click(); if (line()) break;
      }
      (await until(line, `the tool ${key} in the list`)).click();
    }
    /** Every tab of Analysera as its name and the way to it, the languages in place of Kod. @param {ParentNode} root @returns {Array<{id: string, name: string, go: () => Promise<void>}>} */
    function tabs(root) {
      const { t } = D.require('ui/i18n'); const areas = /** @type {any} */ (root.querySelector('.dm-center [data-areas]')); if (!areas) return [];
      const row = /** @type {any} */ (root.querySelector('.dm-center [data-code-tabs]'));
      const press = (/** @type {string} */ id) => until(() => { const i = /** @type {any} */ (root.querySelector('.dm-center [data-areas]')).tabs.findIndex((/** @type {any} */ x) => x.id === id); return root.querySelectorAll('.dm-center [data-areas] [role="tab"]')[i]; }, 'the tab ' + id).then((el) => { if (el.getAttribute('aria-selected') !== 'true') el.click(); });
      return [{ id: 'tools', name: t('analysera.tabs.tools'), go: () => press('tools') }].concat((row ? row.tabs.map((/** @type {any} */ x) => x.id) : CODE.filter((x) => x !== 'cypher')).map((/** @type {string} */ id) => ({ id, name: t('analysera.tabs.' + id), go: () => analysis(root, id) })), [{ id: 'notebook', name: t('analysera.tabs.notebook'), go: () => press('notebook') }]);
    }
    return { tabs, open, step, row, groups, schedule, tool, tab, toolList, analysis, at, toolNow, offers };
  });
})();

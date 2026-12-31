// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The page Inställningar (P-3270): what holds for the whole app, opened from the cog in the top bar over whatever mode is active and
 * closed back to it: the language, the look, the tier, the country, the rules, the internet access and the components, each a row
 * (ui/settings/rows). What belongs to the workspace (backup, restore, folder, storage) stands on its page in Hantera; the field here
 * finds that too and leads there.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/settings/page', ['ui/base', 'ui/settings/rows', 'ui/settings/network', 'ui/settings/tier', 'ui/settings/country', 'ui/settings/rulesets', 'platform/tier', 'data/country', 'data/ruleset-choice', 'api/place-choice'], (base, rows, network, tierUi, countryUi, rulesetsUi, tier, country, ruleChoice, places) => {
    const { h, t, replace } = base;
    /** The rows of the workspace's page in Hantera, by their names. */
    const WORKSPACE = [['backup', 'datasets.backup.row'], ['restore', 'datasets.restore'], ['folder', 'folder.title'], ['storage', 'datasets.storage.place']];
    const ofWorkspace = (/** @type {string} */ name) => WORKSPACE.some(([id]) => id === name);

    /**
     * The page, drawn. It draws itself again when a choice changes what the rows say, with what was written, the place and the focus kept.
     * @param {any} ctx @returns {Promise<{el: HTMLElement, changed: () => boolean, stop: () => void}>} `changed`: whether the modes draw something else now
     */
    async function create(ctx) {
      const el = h('div', { 'data-page': 'settings' }); const photon = places.photonOn(); let other = false; let turn = 0;
      async function draw() {
        const my = ++turn; const cards = [await network.networkCard(ctx, draw), await network.componentsCard(ctx, draw)]; if (my !== turn) return;
        const focused = /** @type {any} */ (document.activeElement); const row = el.contains(focused) ? focused.closest('[data-settings]') : null; const chosen = !!row && focused.getAttribute('role') === 'radio';
        const old = /** @type {any} */ (el.querySelector('[data-settings-find]')); const box = el.closest('.dm-dialog-body'); const top = box ? box.scrollTop : 0;
        replace(el, rows.list([rows.languageRow(ctx.shell), rows.lookRow(ctx.shell), tierUi.tierCard(ctx), countryUi.countryCard(ctx, draw), rulesetsUi.rulesetsCard(ctx), ...cards],
          WORKSPACE.map(([name, title]) => ({ name, title: t(title), open: () => ctx.shell.openSetting(name) }))));
        const find = /** @type {any} */ (el.querySelector('[data-settings-find]'));
        if (old && old.value) { find.value = old.value; find.dispatchEvent(new Event('input')); }
        if (box) box.scrollTop = top;
        const now = row && /** @type {any} */ (el.querySelector(`[data-settings="${row.getAttribute('data-settings')}"]`));
        if (now) (chosen && now.querySelector('[aria-checked="true"]') || now.querySelector('summary')).focus({ preventScroll: true });
      }
      const again = () => { draw().catch((err) => D.log('settings', err)); };
      const offs = [tier.subscribe(again), country.subscribe(() => { other = true; }), ruleChoice.subscribe(() => { other = true; })];
      await draw();
      return { el, changed: () => other || places.photonOn() !== photon, stop: () => { turn++; for (const off of offs) off(); rows.forget(Array.from(el.querySelectorAll('[data-settings]'), (x) => String(x.getAttribute('data-settings')))); } };
    }
    return { create, ofWorkspace };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Application entry point: loads fonts, builds the shell and registers the ten modes. Inhämta and Hantera, where the app
 * lands, are part of the start; the other seven are groups of scripts (src/boot.js GROUPS) that the shell loads the first
 * time the mode is opened, and creates at once where the group is loaded already (the test page loads every group). Once the
 * page has drawn, the groups of the landing mode's next steps load ahead on idle time (PREFETCH).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  /** The modes loaded at first use; each one's group has the mode's id as its name. */
  const LAZY_MODES = ['soka', 'bearbeta', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela'];
  /** Analysera opens without the model's tools, which are the group of its name (A7). @type {Record<string, string>} */
  const MODE_GROUP = { analysera: 'analysera-mode' };
  /**
   * The groups the landing mode's next steps need (F138 a), loaded ahead on idle time once the page has drawn: in Inhämta the
   * importers and a dataset's page, in Hantera a dataset's page, the importers and the recipes and drawings every other mode needs.
   */
  const PREFETCH = { inhamta: ['import', 'cards'], hantera: ['cards', 'import', 'recipes', 'draw'] };
  D.define('app', ['ui/shell', 'ui/fonts', 'ui/theme', 'ui/modes/inhamta', 'ui/modes/hantera', 'platform/startup-profile'],
    (shellMod, fonts, _theme, inhamta, hantera, startupProfile) => ({
      LAZY_MODES,
      MODE_GROUP,
      PREFETCH,
      /** @param {HTMLElement} root */
      async start(root) {
        const shell = shellMod.create(root);
        // The app's own font comes after the first drawing and is wider than the one shown until then: the top bar is fitted once more.
        fonts.loadFonts().then(() => shell.fitTopbar());
        shell.registerMode(inhamta.createMode(shell.ctx));
        shell.registerMode(hantera.createMode(shell.ctx));
        for (const id of LAZY_MODES) shell.registerLazyMode(id, MODE_GROUP[id] || id, 'ui/modes/' + id);
        // Rita (P-1064) is made of the same files as Bearbeta.
        shell.registerLazyMode('rita', 'bearbeta', 'ui/modes/rita');
        await shell.init();
        // The start profile (?profil=start, platform/startup-profile) notes the first render; nothing happens without it.
        startupProfile.rendered();
        // A text asked for before the whole dictionary had come (src/boot.js loadTexts) left its place empty: the mode is drawn again.
        const words = () => { if (D.require('ui/i18n').late().length && shell.active) shell.activate(shell.active.id, { redraw: true }); };
        document.addEventListener('dataspatium:texts', words, { once: true }); words();
        // Then the groups of the next steps, one per idle period (src/boot.js prefetch): it asks nothing and fetches only the app's own
        // files; shell.prefetch.cancel() drops those not yet begun.
        shell.prefetch = D.groups.prefetch(PREFETCH[shell.store.get().mode] || []);
        // A new version that took over the running page (src/boot.js watchVersion, LD-146): what is not loaded yet would not fit,
        // so the page asks for a reload; the work is kept in the browser's storage.
        const updated = () => {
          shell.prefetch.cancel();
          shell.ctx.ui.toast.show(D.t('app.updated'), { kind: 'warn', timeout: 0, action: { label: D.t('app.updated.reload'), onClick: () => location.reload() } });
        };
        if (D.groups.updated) updated(); else document.addEventListener('dataspatium:updated', updated, { once: true });
        // Resume auto-save to the portable folder when it was on (Chromium only, see data/workspace.js).
        D.require('data/workspace').initFolder().catch((err) => D.log('folder', 'init failed', err));
        // Exposed on the Dataspatium namespace for debugging and for tools/screenshot.ps1 -EvalFile scripts.
        D.shell = shell;
        shell.log(D.t('app.started', { version: D.version, protocol: location.protocol === 'file:' ? 'file://' : location.origin }));
        return shell;
      },
    }));
})();

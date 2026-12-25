// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Safari deletes what a site has stored after seven days of using Safari without using the site; a page on the home screen or in
 * the Dock counts for itself (webkit.org/blog/10218). The app and Dataspatium Mobil say so once each, in Safari only (P-583):
 * never in an installed app and never from a folder, where the advice cannot be followed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/storage/safari-advice', ['platform/storage/idb'], (idb) => {
    const key = (page) => 'safari.advice.' + page;
    /** What the browser says of itself. @returns {{userAgent: string, touch: boolean, protocol: string, installed: boolean}} */
    const here = () => ({
      userAgent: navigator.userAgent, touch: navigator.maxTouchPoints > 1, protocol: location.protocol,
      installed: (/** @type {any} */ (navigator)).standalone === true || matchMedia('(display-mode: standalone)').matches,
    });
    /**
     * Which advice fits: `touch` (iPhone and iPad: the home screen), `mac` (the Dock), or null for none.
     * @param {{userAgent: string, touch: boolean, protocol: string, installed: boolean}} [env]
     */
    function place(env = here()) {
      const ua = env.userAgent;
      // Safari alone says Version/ and Safari/ without another browser's name.
      if (!/AppleWebKit\/.*Version\/.*Safari\//.test(ua) || /Chrom(e|ium)\/|CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|Android/.test(ua)) return null;
      if (!/^https?:$/.test(env.protocol) || env.installed) return null;
      return env.touch || /iPhone|iPad|iPod/.test(ua) ? 'touch' : 'mac';
    }
    /** The advice a page (`app` or `mobile`) has still to give, or null. @param {string} page @param {any} [env] @returns {Promise<string|null>} */
    async function pending(page, env) {
      const where = place(env);
      if (!where) return null;
      try { return (await idb.getSetting(key(page), false)) ? null : where; } catch (_err) { return null; }
    }
    /** The page has given it. @param {string} page */
    async function given(page) { await idb.setSetting(key(page), true); }
    return { place, pending, given, key };
  });
})();

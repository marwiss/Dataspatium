// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The way on from a refused internet access (P-986): the button that stands beside the error. It takes back the answer kept for the
 * purpose and does the thing again, so that the app's own question comes once more with its address and size; nothing is fetched
 * before the person has said yes there.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/consent-way', ['ui/base', 'ui/basic', 'platform/consent'], (base, basic, consent) => {
    const { t } = base;
    /** Whether an error is a refused internet access that the person can answer anew. @param {any} err */
    const refused = (err) => !!purposeOf(err);
    /** The purpose refused: the error's own, or the one its text names, since a card keeps the text and an engine may wrap the error. @param {any} err an error or its text */
    function purposeOf(err) {
      if (err && err.name === 'ConsentError') return consent.PURPOSES.includes(err.purpose) ? err.purpose : '';
      const text = String((err && err.message) || err || ''); if (!text) return '';
      return consent.PURPOSES.find((p) => text.includes(t('consent.denied', { purpose: t('consent.purpose.' + p) }))) || '';
    }
    /**
     * @param {any} err the error or its text @param {() => any} again what was refused, done again
     * @returns {HTMLElement|null} null when the error is another one
     */
    function button(err, again) {
      const purpose = purposeOf(err); if (!purpose) return null;
      return basic.button({ label: t('consent.way'), icon: 'globe', size: 'sm', title: t('consent.way.tip', { purpose: t('consent.purpose.' + purpose) }), 'data-consent-way': purpose,
        onClick: async () => { if ((await consent.state(purpose)) === 'denied') await consent.set(purpose, null); await again(); } });
    }
    return { refused, button };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What IfcOpenShell could not read of a model's file, in words (P-486; the wheel's `losses` in a change set's report,
 * python/dataspatium.py `_ifc_read_loss`): a new version is written from what was read, so instances and values it could not read are
 * not in it, and the person is told before Godkänn makes it the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/read-loss', ['ui/i18n'], (i18n) => {
    const { t } = i18n;
    const SHOWN = 5;
    const fmt = (n) => i18n.formatNumber(Number(n) || 0);
    /** @param {any} losses the report's `losses` @returns {boolean} whether a new version would lack something the file has */
    const any = (losses) => !!losses && (Number(losses.instances) > 0 || Number(losses.references) > 0 || Number(losses.values) > 0 || !!losses.cut);
    /**
     * The account, a line per kind of loss; empty when nothing was lost. @param {any} losses @returns {string[]}
     */
    function lines(losses) {
      if (!losses) return [];
      if (losses.error) return [t('readloss.error', { error: String(losses.error) })];
      const out = [];
      const top = (o) => Object.entries(o || {}).slice(0, SHOWN).map(([k, n]) => `${k} (${fmt(n)})`).join(', ');
      if (losses.cut) out.push(t('readloss.cut'));
      if (Number(losses.instances)) out.push(t('readloss.instances', { n: Number(losses.instances), list: top(losses.types) }));
      if (Number(losses.values)) out.push(t('readloss.values', { n: Number(losses.values), list: top(losses.fields) }));
      if (Number(losses.references)) out.push(t('readloss.references', { n: Number(losses.references), list: top(losses.broken) }));
      const who = (losses.examples || []).slice(0, SHOWN).map((x) => `#${x.id}`).join(', ');
      if (who) out.push(t('readloss.examples', { list: who }));
      return out;
    }
    return { any, lines };
  });
})();

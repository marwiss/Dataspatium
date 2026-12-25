// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The view of Energi for the rooms' temperature in summer by Finland's decrees (P-1713): the use class, the degree hours of the
 * person's own calculation, and for a small house what makes one needless. It uses the makers of ui/analysis/heat-loss-panel, so
 * what is written is kept for the model and by country. The arithmetic lives in analysis/summer-heat.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/summer-panel', ['ui/base', 'analysis/summer-heat', 'analysis/energy'], (base, summer, energy) => {
    const { h, t, i18n } = base;
    /** @returns {string[]} */
    const views = () => (summer.current() ? ['summer'] : []);
    /** @param {{values: (ds: any) => Promise<any>}} options @param {any} loss ui/analysis/heat-loss-panel's, for the makers */
    function create(options, loss) {
      /** @param {any} ds @returns {Promise<any[]>} */
      async function summerFields(ds) {
        const v = await options.values(ds); const held = summer.current(); if (!held) return [];
        const { now, put, field, pick } = loss.makers(ds, v, 'summer', held);
        const flag = (key) => { const el = /** @type {any} */ (h('dm-switch', { label: t('energy.h.' + key), title: t(`energy.h.${key}.tip`), [`data-energy-summer-${key}`]: '' })); el.checked = !!now[key]; el.addEventListener('change', () => put({ [key]: el.checked })); return el; };
        const say = (key, unit) => t('energy.h.' + key) + (unit ? ` (${unit})` : '');
        return [loss.row(pick('kind', say('kind'), t('energy.h.kind.tip'), loss.opt('energy.h.kind.', summer.CLASSES), t('climate.limit.kind.choose'), true), held.summer.over[now.kind] ? field('hours', say('hours', '°Ch'), t('energy.h.hours.tip')) : null),
          now.kind === '1' && held.summer.spare ? loss.row(field('floors', say('floors', 'm²'), t('energy.h.floors.tip')), field('g', say('g'), t('energy.h.g.tip')), flag('shade'), flag('cooling')) : null].filter(Boolean);
      }
      /** The rooms' temperature as the model panel's `out`. @param {any} ds @returns {Promise<any>} */
      async function summerOut(ds) {
        const held = summer.current(); if (!held) return null;
        const env = await energy.envelopeOf(ds.id); const input = loss.inputOf(await options.values(ds), 'summer', held); const got = summer.evaluate(held.summer, env, input);
        return Object.assign(summer.tableOf(held.summer, got, input, t), { note: D.require('data/element-standing').withGone(env.gone, summer.noteOf(held.set, got, env.unknown, t, (x) => (x === null ? '–' : i18n.formatNumber(x, { maximumFractionDigits: 1 })))) });
      }
      return { summerFields, summerOut };
    }
    return { create, views };
  });
})();

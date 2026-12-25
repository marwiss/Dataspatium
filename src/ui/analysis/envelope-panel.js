// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Views of Energi that hold the envelope against a country's rules: the design loss and the airtightness in Denmark and the Faroes
 * (P-1690, P-1691), and Norway's energy measures for dwellings and its supply of energy (P-1689), three views in all. The model gives the areas and the U-values; what it lacks is
 * written here and kept for the model and by country, with ui/analysis/heat-loss-panel's fields. The arithmetic lives in
 * analysis/transmission-loss and analysis/energy-measures.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/analysis/envelope-panel', ['ui/base', 'analysis/transmission-loss', 'analysis/energy-measures', 'analysis/energy', 'analysis/energy-supply'], (base, transmission, measures, energy, supply) => {
    const { t, i18n } = base; const shown = (v) => (v === null ? '–' : i18n.formatNumber(v, { maximumFractionDigits: 2 }));
    /** The views the country in effect has. @returns {string[]} */
    const views = () => [transmission.current() ? 'transmission' : '', measures.current() ? 'measures' : '', supply.current() ? 'supply' : ''].filter(Boolean);

    /** @param {{values: (ds: any) => Promise<any>, redraw: () => void}} options @param {any} tools what heat-loss-panel's create gives: makers, inputOf, row, opt */
    function create(options, tools) {
      const { makers, inputOf, row, opt } = tools; const choose = () => t('climate.limit.kind.choose'); const answer = () => t('energy.choose');
      /** @param {any} ds @returns {Promise<any[]>} */
      async function transmissionFields(ds) {
        const v = await options.values(ds); const held = transmission.current(); if (!held) return [];
        const { field, pick } = makers(ds, v, 'transmission', held); const byFloor = held.rules.by === 'floor'; const code = held.set.country;
        const one = (key, unit) => field(key, `${t('energy.t.f.' + key)} (${unit})`, t('energy.t.f.' + key + '.tip')); const warm = (key) => field(key, `${t('energy.t.f.' + key)} (°C)`, t(`energy.t.f.${key}.tip`), undefined, undefined, transmission.signed);
        const outside = warm('outside'); if (held.rules.outside !== undefined) outside.setAttribute('placeholder', String(held.rules.outside).replace('-', '−'));
        return [row(one('area', 'm²'), byFloor ? one('built', 'm²') : pick('storeys', t('energy.l.f.storeys'), t('energy.t.f.storeys.tip'), opt('energy.t.storeys.', Object.keys(held.rules.storeys)), answer()), byFloor ? one('basement', 'm²') : null, byFloor ? one('height', 'm') : null),
          row(warm('inside'), outside, warm('under'), one('bridges', 'W/K')), row(field('leak', `${t('energy.t.f.leak')} (l/s m²)`, t('energy.t.f.leak.tip.' + code)))];
      }
      /** @param {any} ds @returns {Promise<any>} the loss as the model panel's `out` */
      async function transmissionOut(ds) {
        const held = transmission.current(); if (!held) return null;
        const env = await energy.envelopeOf(ds.id); const got = transmission.evaluate(held.rules, env, inputOf(await options.values(ds), 'transmission', held));
        return Object.assign(transmission.tableOf(held.rules, got, t), { note: D.require('data/element-standing').withGone(env.gone, transmission.noteOf(held.set, got, env.unknown, t, shown)) });
      }
      /** @param {any} ds @returns {Promise<any[]>} */
      async function measureFields(ds) {
        const v = await options.values(ds); const held = measures.current(); if (!held) return [];
        const { now, field, pick, toggle } = makers(ds, v, 'measures', held); const { mode, table, least } = measures.tableFor(held.rules, now); const asks = (id) => table[id] !== undefined || least[id] !== undefined;
        const one = (key, unit) => (asks(key) ? field(key, `${t('energy.m.f.' + key)} (${unit})`, t(`energy.m.f.${key}.tip`)) : null);
        const area = field('area', `${t('energy.f.area.NO')} (m²)`, t('energy.f.area.tip.NO'), undefined, (x) => { if (inputOf(v, 'measures', held).kind === 'cabin') setTimeout(options.redraw, 0); return { area: x }; });
        return [row(pick('kind', t('energy.f.kind'), t('energy.m.f.kind.tip'), opt('energy.m.kind.', measures.KINDS), choose(), true), area), row(toggle('laft', true)),
          mode === 'choose' ? null : row(asks('log') ? pick('log', t('energy.m.f.log'), t('energy.m.f.log.tip'), opt('energy.m.log.', measures.LOGS), answer()) : null, one('back', '%'), one('sfp', 'kW/(m³/s)'), one('leak', '1/h'), one('bridge', 'W/(m²K)'))].filter(Boolean);
      }
      /** @param {any} ds @returns {Promise<any>} the measures as the model panel's `out` */
      async function measureOut(ds) {
        const held = measures.current(); if (!held) return null;
        const env = await energy.envelopeOf(ds.id); const got = measures.evaluate(held.rules, env, inputOf(await options.values(ds), 'measures', held));
        return Object.assign(measures.tableOf(held.rules, got, t), { note: D.require('data/element-standing').withGone(env.gone, measures.noteOf(got, env.unknown, t, shown)) });
      }
      /** @param {any} ds @returns {Promise<any[]>} */
      async function supplyFields(ds) {
        const v = await options.values(ds); const held = supply.current(); if (!held) return [];
        const { now, field, pick } = makers(ds, v, 'supply', held); const { large, fire, free, mode } = supply.scopeOf(held.rules, now); const said = (key) => pick(key, t('energy.s.f.' + key), t(`energy.s.f.${key}.tip`), opt('common.', ['yes', 'no']), answer(), key === 'free');
        const area = field('area', `${t('energy.f.area.NO')} (m²)`, t('energy.f.area.tip.NO'), undefined, (x) => { setTimeout(options.redraw, 0); return { area: x }; });
        return [row(pick('kind', t('energy.f.kind'), t('energy.s.f.kind.tip'), opt('energy.s.kind.', supply.KINDS), choose(), true), area, free ? said('free') : null), mode === 'first' || mode === 'all' ? row(said('fossil'), fire ? pick('heat', t('energy.s.f.heat'), t('energy.s.f.heat.tip'), opt('energy.s.heat.', supply.HEATS), answer()) : null) : null,
          large ? row(field('share', `${t('energy.s.f.share')} (%)`, t('energy.s.f.share.tip')), said('low'), said('central')) : null].filter(Boolean);
      }
      /** @param {any} ds @returns {Promise<any>} the supply of energy as the model panel's `out` */
      async function supplyOut(ds) {
        const held = supply.current(); if (!held) return null;
        const facts = await supply.factsOf(ds.id); const got = supply.evaluate(held.rules, inputOf(await options.values(ds), 'supply', held), facts);
        return Object.assign(supply.tableOf(got, t), { note: supply.noteOf(held.rules, got, facts, t, shown) });
      }
      return { transmissionFields, transmissionOut, measureFields, measureOut, supplyFields, supplyOut };
    }
    return { create, views };
  });
})();

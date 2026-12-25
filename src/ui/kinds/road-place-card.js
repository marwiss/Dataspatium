// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Läge längs väg (P-1935), a section of the model view's inspector for the object chosen, in a model with a road's or a railway's line:
 * which line it stands along and whether the file says so, its station, the side and how far from the line, and its height over it
 * (data/road-reading). One long along the line has its stretch instead. Read when the section is unfolded; nothing is written.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/kinds/road-place-card', ['ui/base', 'data/alignment', 'data/road-reading'], (base, alignment, reading) => {
    const { h, t, i18n, replace } = base;
    const n = (/** @type {number} */ v) => i18n.formatNumber(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const m = (/** @type {number} */ v) => n(v) + ' m';
    const station = (/** @type {number} */ v) => alignment.stationText(v, (/** @type {number} */ x) => i18n.formatNumber(x, { maximumFractionDigits: 2, useGrouping: false }));
    /** A side measure in words: 3,50 m V. @param {number} v plus to the left */
    const aside = (v) => (Math.abs(v) < 0.005 ? t('road.place.on') : `${m(Math.abs(v))} ${t(v > 0 ? 'road.place.left' : 'road.place.right')}`);
    const help = (/** @type {string} */ text, at = {}) => h('p', { class: 'dm-help dm-small', ...at, text });

    /** What the section says of an object. @param {any} x data/road-reading standing @returns {any[]} */
    function drawn(x) {
      if (!x || (!x.item && !x.at)) return [help(t('road.place.noform'), { 'data-road-place-none': 'form' })];
      if (!x.item) return [help(t('road.place.besideall'), { 'data-road-place-none': 'all' })];
      const why = help(t(x.by === 'relation' ? 'road.place.by.relation' : 'road.place.by.nearest'), { 'data-road-place-by': x.by });
      const kv = /** @type {any} */ (h('dm-kv')); const p = x.place; const line = x.item.line; const rows = [{ label: t('road.place.line'), value: x.item.name }];
      if (!p) { kv.items = rows; return [kv, help(t('road.place.beside'), { 'data-road-place-none': 'beside' }), why]; }
      if (x.at === 'stretch') rows.push({ label: t('road.place.stretch'), value: `${station(line.station(x.from))} – ${station(line.station(x.to))}` }, { label: t('road.place.length'), value: m(x.to - x.from) },
        { label: t('road.place.reach'), value: `${aside(x.left)} – ${aside(x.right)}` });
      else rows.push({ label: t('road.place.station'), value: station(p.station) }, { label: t('road.place.offset'), value: aside(p.offset) });
      if (x.at !== 'stretch') rows.push({ label: t('road.place.distance'), value: m(p.distance) });
      if (p.height !== null) rows.push({ label: t('road.place.height'), value: (p.height > 0.005 ? '+' : p.height < -0.005 ? '−' : '') + m(Math.abs(p.height)) });
      kv.items = rows;
      return [h('div', { 'data-road-place': x.at, 'data-road-place-at': String(Math.round(p.distance * 1000) / 1000), 'data-road-place-offset': String(Math.round(p.offset * 1000) / 1000) }, kv),
        p.feet.length > 1 ? help(t('road.place.feet', { list: p.feet.map((/** @type {any} */ f) => `${station(f.station)} (${m(f.distance)})`).join(', ') }), { 'data-road-place-feet': String(p.feet.length) }) : null, why, help(t('road.place.from.' + x.at)), x.set ? help(t('road.place.from.set'), { 'data-road-place-set': '' }) : null];
    }

    /** @param {{source: () => any, element: () => number|null, meshes: () => Promise<any>}} o the file shown, the object chosen alone and the meshes of the file shown */
    function create(o) {
      const el = h('div', { class: 'dm-stack-sm', 'data-road-place-section': '' }); let asked = '';
      async function sync() {
        const fold = /** @type {any} */ (el.closest('dm-collapsible')); const src = o.source(); const id = o.element();
        if (!src || id === null || (fold && !fold.open)) return;
        const question = `${src.key}|${id}`; if (asked === question) return;
        asked = question; replace(el, help(t('align.reading')));
        try {
          const got = await reading.placesOf(src, await o.meshes(), [id]); if (asked !== question) return;
          replace(el, ...(got.size ? drawn(got.get(id)) : [help(t('road.place.noplan'), { 'data-road-place-none': 'plan' })]).filter(Boolean));
        } catch (err) {
          if (asked !== question) return;
          asked = ''; D.log('road', err); replace(el, h('p', { class: 'dm-error dm-small', text: String((err && /** @type {any} */ (err).message) || err) }));
        }
      }
      return { el, sync };
    }
    return { create, drawn, station };
  });
})();

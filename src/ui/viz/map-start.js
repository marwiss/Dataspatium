// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What an empty map begins with (P-2402, F692 a), the same in Inhämta, Rita and Visualisera: the button *Visa karta* in the
 * middle of a map without a background map, and a field that takes the map to a place by its name. The button turns the
 * background map on, and only then is the consent for background maps asked. The field sends what is written only when the person
 * presses Sök or Enter (api/place-search), and is there only in a country whose service can be searched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/map-start', ['ui/base', 'ui/basic', 'api/place-search', 'platform/consent', 'platform/tier'], (base, basic, placeSearch, consent, tier) => {
    const { h, t, replace, keepText } = base;
    /** The places found last in each view's field, while the app is open: the field drawn anew has them, as it has what was typed. @type {Map<string, {country: any, list: any[]}>} */
    const found = new Map();

    /**
     * *Visa karta* over the middle of a map; everything beside the button still reaches the map.
     * @param {any} handle the map's (viz/ol-map) @param {() => any} onShow draws the map with its background @returns {HTMLElement|null} null in a tier without background maps
     */
    function button(handle, onShow) {
      if (!tier.shows('map.basemap')) return null;
      const el = handle.el;
      const cover = h('div', { class: 'dm-map-start' }, basic.button({ label: t('mapstart.show'), icon: 'map', title: t('mapstart.show.tip'), 'data-map-start-show': '',
        onClick: async () => { cover.remove(); await onShow(); if (el.isConnected) el.focus({ preventScroll: true }); } }));
      el.appendChild(cover);
      return cover;
    }

    /**
     * The field *Sök ort* (*Sök ort eller adress* where the service has addresses), or null in a country without a service.
     * What is typed and the places found are kept while the app is open, for each view by itself, and nothing is sent again.
     * @param {{map: () => any, key?: string}} options map: the map drawn now, or null; key: the view @returns {{el: HTMLElement, run: (text: string) => Promise<void>}|null}
     */
    function search(options) {
      const service = placeSearch.service();
      if (!service) return null;
      const label = t(service.addresses ? 'mapstart.search.address' : 'mapstart.search');
      const tip = service.photon ? t(service.own ? 'mapstart.search.photon.tip.own' : 'mapstart.search.photon.tip', { own: service.own }) : t(service.addresses ? 'mapstart.search.address.tip' : service.words ? `mapstart.search.${service.words}.tip` : 'mapstart.search.tip');
      const key = options.key || 'map';
      const field = keepText('mapsearch.' + key, h('dm-input', { label, inline: '', maxlength: '100', 'data-map-search': '' }));
      const said = h('p', { class: 'dm-help dm-xs', role: 'status', 'data-map-search-said': '', text: tip });
      const hits = h('div', { class: 'dm-row-wrap', 'data-map-search-hits': '' });
      let seq = 0;
      /** The search whose hits are shown: a one-time yes to it holds for the hit chosen too, and the next search asks anew. */ let asked = {};
      const go = basic.button({ label: t('mapstart.search.go'), icon: 'search', size: 'sm', title: tip, 'data-map-search-go': '', onClick: () => { void run(String(field.value || '')); } });
      field.addEventListener('keydown', (/** @type {KeyboardEvent} */ e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); void run(String(field.value || '')); } });

      /** Work of one press: what goes wrong is told under the field, and a later press takes over. @param {(mine: () => boolean) => Promise<void>} work */
      async function press(work) {
        const my = ++seq;
        said.textContent = t('mapstart.search.busy');
        try { await consent.during(() => work(() => my === seq)); } catch (err) { if (my === seq) said.textContent = String((err && /** @type {any} */ (err).message) || err); }
      }
      /** @param {any} place @param {() => boolean} mine */
      async function show(place, mine) {
        const box = await placeSearch.extentOf(place, asked);
        const map = options.map();
        if (!mine()) return;
        if (!box || !map) { said.textContent = t('mapstart.search.none'); return; }
        map.fitExtent(map.ol.proj.transformExtent(box, 'EPSG:4326', map.proj), { maxZoom: place.near });
        // Without a background there is nothing to see at the place yet: the map is said to have moved there, and what shows it is named.
        said.textContent = t(map.el && map.el.querySelector('[data-map-start-show]') ? 'mapstart.search.moved' : 'mapstart.search.shown', { place: [place.name, place.detail].filter(Boolean).join(', '), credit: place.credit || service.credit });
      }
      /** @param {string} text */
      async function run(text) {
        if (!text.trim()) { seq++; replace(hits); found.delete(key); said.textContent = t('mapstart.search.empty'); field.focus(); return; }
        replace(hits); found.delete(key);
        asked = {};
        await press(async (mine) => {
          const list = await placeSearch.find(text, asked);
          if (!mine()) return;
          if (!list.length) { said.textContent = t(service.addresses ? 'mapstart.search.none' : 'mapstart.search.none.places' + (service.words ? '.' + service.words : '')); return; }
          if (list.length === 1) { await show(list[0], mine); return; }
          found.set(key, { country: service, list });
          offer(list);
        });
      }
      /** The places to choose among. @param {any[]} list */
      function offer(list) {
        said.textContent = t('mapstart.search.many', { credit: (list[0] && list[0].credit) || service.credit });
        replace(hits, ...list.map((p) => basic.button({ label: [p.name, p.detail].filter(Boolean).join(', '), size: 'sm', variant: 'ghost', title: t('mapstart.search.hit.tip'), 'data-map-search-hit': '', onClick: () => { void press((still) => show(p, still)); } })));
      }
      const kept = found.get(key); if (kept && kept.country === service && String(field.value || '').trim()) offer(kept.list);
      return { el: h('div', { class: 'dm-stack-xs', role: 'search', 'aria-label': label }, h('div', { class: 'dm-row-wrap' }, field, go), said, hits), run };
    }
    return { button, search };
  });
})();

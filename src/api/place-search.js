// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where a place is, looked up by its name for a map (P-2402, F692 a): one public authority's open service per country of the
 * national package (data/country), read without a key. Nothing is sent while the person types: a search is one press, and
 * api/http asks the consent for API fetches in the words of a place search (`sends: 'place'`, ui/consent-dialog).
 *
 * The services and their terms, read on 2026-12-25 on the services' own pages:
 * - Sweden: Statistics Sweden's urban areas (geodata.scb.se, WFS, layer Tatorter_2025). The service's own capabilities say
 *   Creative Commons CC0 1.0, no fees and no access constraints. Urban areas alone, with at least 200 inhabitants: no addresses.
 *   Of a text with a comma only what stands after the last one, the locality, is sent.
 * - Norway: Kartverket's place names (SSR) and addresses (api.kartverket.no). CC BY 4.0, credited "© Kartverket", and no sign-in.
 * Swedish addresses have no service here: Lantmäteriet's needs an agreement and a key.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/place-search', ['data/country', 'data/boundaries'], (country, boundaries) => {
    /** The most answers shown to choose among. */
    const MOST = 8;
    const LONGEST = 100;
    const SCB = 'https://geodata.scb.se/geoserver/stat/wfs';
    const KARTVERKET = 'https://api.kartverket.no/';
    /** The kinds of Norwegian place names a person means first. */
    const SETTLEMENTS = ['By', 'Tettsted', 'Bydel', 'Tettbebyggelse', 'Bygdelag (bygd)', 'Kommune'];
    /** @typedef {{name: string, detail: string, extent?: number[], code?: string, near: number}} Place `extent` in degrees [west, south, east, north]; `near`: the closest zoom */

    /** What was typed, trimmed, on one line and of a bounded length. @param {any} text */
    const clean = (text) => String(text || '').replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LONGEST);
    /** What is asked of the Swedish service: the locality after the last comma, without the pattern's own signs. @param {string} text */
    const locality = (text) => clean(clean(text).split(',').filter((p) => p.trim()).pop() || '').replace(/[%_\\]/g, '').trim();
    const query = (/** @type {Record<string, any>} */ o) => new URLSearchParams(o).toString();

    async function read(url) {
      const http = D.require('api/http');
      const res = await http.request({ url, sends: 'place', timeoutMs: 20000, retries: 1, rateLimit: { requests: 5, perSeconds: 5 } });
      if (!res.ok) throw http.httpError(res);
      const wrong = http.owsError(res.text);
      if (wrong) throw wrong;
      return JSON.parse(res.text);
    }

    const scbUrl = (/** @type {string} */ filter, /** @type {Record<string, any>} */ more) => SCB + '?' + query(Object.assign({ service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'stat:Tatorter_2025', outputFormat: 'application/json', cql_filter: filter }, more));
    /** @param {string} text @returns {Promise<Place[]>} */
    async function sweden(text) {
      const name = locality(text);
      if (!name) return [];
      const got = await read(scbUrl(`officielltnamn ILIKE '${name.replace(/'/g, "''")}%'`, { propertyName: 'kod,officielltnamn,befolkning', sortBy: 'befolkning DESC', count: 50 }));
      const all = (got.features || []).map((/** @type {any} */ f) => f.properties || {}).filter((/** @type {any} */ p) => /^\w{4,20}$/.test(String(p.kod)) && p.officielltnamn);
      // The very name first, then the others that begin so, the larger before the smaller as they came.
      const same = (/** @type {any} */ p) => String(p.officielltnamn).toLocaleLowerCase('sv') === name.toLocaleLowerCase('sv');
      const list = all.filter(same).concat(all.filter((/** @type {any} */ p) => !same(p))).slice(0, MOST);
      const kommuner = list.length > 1 ? await boundaries.features('kommuner').catch(() => []) : [];
      return list.map((/** @type {any} */ p) => ({ name: String(p.officielltnamn), detail: (kommuner.find((k) => String(k.code) === String(p.kod).slice(0, 4)) || { name: '' }).name, code: String(p.kod), near: 15 }));
    }
    /** The extent of a Swedish locality, read when it is the one chosen. @param {string} code */
    async function swedenExtent(code) {
      const got = await read(scbUrl(`kod = '${code.replace(/\W/g, '')}'`, { srsName: 'EPSG:4326', count: 1 }));
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      const walk = (/** @type {any} */ c) => { if (!Array.isArray(c)) return; if (typeof c[0] === 'number') { box[0] = Math.min(box[0], c[0]); box[1] = Math.min(box[1], c[1]); box[2] = Math.max(box[2], c[0]); box[3] = Math.max(box[3], c[1]); } else c.forEach(walk); };
      for (const f of got.features || []) walk(f.geometry && f.geometry.coordinates);
      return box;
    }

    const point = (/** @type {any} */ lon, /** @type {any} */ lat) => [Number(lon), Number(lat), Number(lon), Number(lat)];
    /** @param {string} text @returns {Promise<Place[]>} */
    async function norwayAddresses(text) {
      const got = await read(KARTVERKET + 'adresser/v1/sok?' + query({ sok: text, treffPerSide: MOST }));
      return (got.adresser || []).filter((/** @type {any} */ a) => a.representasjonspunkt).map((/** @type {any} */ a) => ({ name: String(a.adressetekst || ''), detail: [a.postnummer, a.poststed].filter(Boolean).join(' '), extent: point(a.representasjonspunkt.lon, a.representasjonspunkt.lat), near: 18 }));
    }
    /** @param {string} text @returns {Promise<Place[]>} */
    async function norwayNames(text) {
      const got = await read(KARTVERKET + 'stedsnavn/v1/navn?' + query({ sok: text, treffPerSide: 50, utkoordsys: 4258 }));
      const rank = (/** @type {any} */ n) => { const i = SETTLEMENTS.indexOf(n.navneobjekttype); return i < 0 ? SETTLEMENTS.length : i; };
      return (got.navn || []).filter((/** @type {any} */ n) => n.representasjonspunkt).sort((/** @type {any} */ a, /** @type {any} */ b) => rank(a) - rank(b)).slice(0, MOST)
        .map((/** @type {any} */ n) => ({ name: String(n['skrivemåte'] || ''), detail: [n.navneobjekttype, (n.kommuner || []).map((/** @type {any} */ k) => k.kommunenavn).join(', ')].filter(Boolean).join(', '), extent: point(n.representasjonspunkt['øst'], n.representasjonspunkt.nord), near: rank(n) < SETTLEMENTS.length ? 13 : 15 }));
    }
    /** A number in the text means an address first; what gives nothing is asked as the other. @param {string} text */
    async function norway(text) {
      const asked = clean(text);
      if (!asked) return [];
      const [first, then] = /\d/.test(asked) ? [norwayAddresses, norwayNames] : [norwayNames, norwayAddresses];
      const got = await first(asked);
      return got.length ? got : then(asked);
    }

    /** @type {Record<string, {addresses: boolean, credit: string, find: (text: string) => Promise<Place[]>}>} */
    const SERVICES = {
      SE: { addresses: false, credit: 'SCB (CC0)', find: sweden },
      NO: { addresses: true, credit: '© Kartverket (CC BY 4.0)', find: norway },
    };
    /** The service of the country chosen, or null when it has none. */
    const service = () => SERVICES[country.current()] || null;

    /**
     * The places a text names, at most MOST; asks for the consent. The caller runs it, and `extentOf`, in consent.during.
     * @param {string} text @returns {Promise<Place[]>}
     */
    async function find(text) { const s = service(); return s ? s.find(text) : []; }
    /** Where a place found is, in degrees, or null. @param {Place} place @returns {Promise<number[]|null>} */
    async function extentOf(place) {
      const box = place.extent || (place.code ? await swedenExtent(place.code) : []);
      return box.length === 4 && box.every(Number.isFinite) ? box : null;
    }
    return { MOST, service, find, extentOf, locality };
  });
})();

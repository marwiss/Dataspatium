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
 * - Germany (P-2773): the towns and municipalities of the federal mapping agency BKG (sgx.geodatenzentrum.de, WFS VG250, layer
 *   vg250_pk). The service's own capabilities say Datenlizenz Deutschland Namensnennung 2.0, credited "© BKG (year)", and no access
 *   constraints; it answers pages of any origin. No addresses: the agency's address search needs a contract. Of a text with a comma only
 *   what stands after the last one, without a postal code, is sent.
 * Swedish addresses have no authority's service here: Lantmäteriet's needs an agreement and a key.
 * - Photon (B-375, P-2627), a choice of the person's that is off from the start: addresses in Sweden and Germany, and places and addresses in the
 *   other countries. komoot's server in Germany (photon.komoot.io) searches OpenStreetMap's data (ODbL), credited "© OpenStreetMap". Its
 *   terms, read on 2026-12-25: it may be used in projects with moderation, for very occasional searches, without any guarantee. It has a
 *   consent of its own (`geocode`), and one press sends one question with what was written and nothing else.
 *
 * A country's services stand in a list and are asked in order until one has an answer; Photon stands last. A new source, such as an
 * extract of Lantmäteriet's place names that sends nothing (P-2455), is one more entry in OWN, first in its country's list.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/place-search', ['data/country', 'data/boundaries', 'api/place-choice'], (country, boundaries, choice) => {
    /** The most answers shown to choose among. */
    const MOST = 8;
    const LONGEST = 100;
    const SCB = 'https://geodata.scb.se/geoserver/stat/wfs';
    const KARTVERKET = 'https://api.kartverket.no/';
    const PHOTON = 'https://photon.komoot.io/api/';
    /** The kinds of Norwegian place names a person means first. */
    const SETTLEMENTS = ['By', 'Tettsted', 'Bydel', 'Tettbebyggelse', 'Bygdelag (bygd)', 'Kommune'];
    /** @typedef {{name: string, detail: string, extent?: number[], code?: string, near: number, credit?: string}} Place `credit`: the source, as the map says it; `extent` in degrees [west, south, east, north]; `near`: the closest zoom */

    /** What was typed, trimmed, on one line and of a bounded length. @param {any} text */
    const clean = (text) => String(text || '').replace(/[\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, LONGEST);
    /** What is asked of the Swedish service: the locality after the last comma, without the pattern's own signs. @param {string} text */
    const locality = (text) => clean(clean(text).split(',').filter((p) => p.trim()).pop() || '').replace(/[%_\\]/g, '').trim();
    const query = (/** @type {Record<string, any>} */ o) => new URLSearchParams(o).toString();

    /** @param {string} url @param {any} [more] of the request */
    async function read(url, more) {
      const http = D.require('api/http');
      const res = await http.request(Object.assign({ url, sends: 'place', timeoutMs: 20000, retries: 1, rateLimit: { requests: 5, perSeconds: 5 } }, more));
      if (!res.ok) throw http.httpError(res);
      const wrong = http.owsError(res.text);
      if (wrong) throw wrong;
      return JSON.parse(res.text);
    }

    const scbUrl = (/** @type {string} */ filter, /** @type {Record<string, any>} */ more) => SCB + '?' + query(Object.assign({ service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'stat:Tatorter_2025', outputFormat: 'application/json', cql_filter: filter }, more));
    /** @param {string} text @param {object} [view] @returns {Promise<Place[]>} */
    async function sweden(text, view) {
      const name = locality(text);
      if (!name) return [];
      const got = await read(scbUrl(`officielltnamn ILIKE '${name.replace(/'/g, "''")}%'`, { propertyName: 'kod,officielltnamn,befolkning', sortBy: 'befolkning DESC', count: 50 }), { openView: view });
      const all = (got.features || []).map((/** @type {any} */ f) => f.properties || {}).filter((/** @type {any} */ p) => /^\w{4,20}$/.test(String(p.kod)) && p.officielltnamn);
      // The very name first, then the others that begin so, the larger before the smaller as they came.
      const same = (/** @type {any} */ p) => String(p.officielltnamn).toLocaleLowerCase('sv') === name.toLocaleLowerCase('sv');
      const list = all.filter(same).concat(all.filter((/** @type {any} */ p) => !same(p))).slice(0, MOST);
      const kommuner = list.length > 1 ? await boundaries.features('kommuner').catch(() => []) : [];
      return list.map((/** @type {any} */ p) => ({ name: String(p.officielltnamn), detail: (kommuner.find((k) => String(k.code) === String(p.kod).slice(0, 4)) || { name: '' }).name, code: String(p.kod), near: 15 }));
    }
    /** The box around a service's features, in degrees. @param {any[]} features */
    function boxOf(features) {
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      const walk = (/** @type {any} */ c) => { if (!Array.isArray(c)) return; if (typeof c[0] === 'number') { box[0] = Math.min(box[0], c[0]); box[1] = Math.min(box[1], c[1]); box[2] = Math.max(box[2], c[0]); box[3] = Math.max(box[3], c[1]); } else c.forEach(walk); };
      for (const f of features) walk(f.geometry && f.geometry.coordinates);
      return box;
    }
    /** The extents of Swedish localities, read when they are those chosen, by code. @param {string[]} codes @param {object} [view] @returns {Promise<Map<string, number[]>>} */
    async function swedenExtents(codes, view) {
      const list = codes.map((c) => c.replace(/\W/g, ''));
      const got = await read(scbUrl(list.length === 1 ? `kod = '${list[0]}'` : `kod IN (${list.map((c) => `'${c}'`).join(',')})`, { srsName: 'EPSG:4326', count: list.length }), { openView: view });
      return new Map(list.map((c) => [c, boxOf((got.features || []).filter((/** @type {any} */ f) => list.length === 1 || String((f.properties || {}).kod) === c))]));
    }

    const BKG = 'https://sgx.geodatenzentrum.de/wfs_vg250';
    const bkgUrl = (/** @type {string} */ layer, /** @type {string} */ filter, /** @type {Record<string, any>} */ more) => BKG + '?' + query(Object.assign({ service: 'WFS', version: '2.0.0', request: 'GetFeature', typeNames: 'vg250:' + layer, outputFormat: 'application/json', cql_filter: filter }, more));
    /** What is asked of the German service: the town after the last comma, without its postal code. @param {string} text */
    const town = (text) => locality(text).replace(/^(D-)?\d{5}\b\s*/i, '');
    /** @param {string} text @returns {Promise<Place[]>} */
    async function germany(text) {
      const name = town(text);
      if (!name) return [];
      const got = await read(bkgUrl('vg250_pk', `gen ILIKE '${name.replace(/'/g, "''")}%'`, { propertyName: 'gen,bez,lkz,ars,lon_dez,lat_dez', sortBy: 'gen', count: 100 }));
      const seen = new Set();
      const all = (got.features || []).map((/** @type {any} */ f) => f.properties || {}).filter((/** @type {any} */ p) => p.gen && /^\d{5,12}$/.test(String(p.ars)) && Number.isFinite(p.lon_dez) && Number.isFinite(p.lat_dez) && !seen.has(p.ars) && seen.add(p.ars));
      // The very name first, then the towns, then the other municipalities, in the order of the alphabet as they came.
      const rank = (/** @type {any} */ p) => (String(p.gen).toLocaleLowerCase('de') === name.toLocaleLowerCase('de') ? 0 : /stadt/i.test(String(p.bez)) ? 1 : 2);
      const list = all.sort((/** @type {any} */ a, /** @type {any} */ b) => rank(a) - rank(b)).slice(0, MOST);
      // Several towns have the same name: the district tells them apart.
      const codes = Array.from(new Set(list.map((/** @type {any} */ p) => String(p.ars).slice(0, 5))));
      const districts = list.length > 1 ? await read(bkgUrl('vg250_krs', `ars IN (${codes.map((c) => `'${c}'`).join(',')})`, { propertyName: 'gen,bez,ars' })).then((g) => (g.features || []).map((/** @type {any} */ f) => f.properties || {})).catch(() => []) : [];
      return list.map((/** @type {any} */ p) => {
        const d = districts.find((/** @type {any} */ k) => String(k.ars) === String(p.ars).slice(0, 5));
        return { name: String(p.gen), detail: [p.bez, d && d.gen !== p.gen ? `${d.bez} ${d.gen}` : '', p.lkz].filter(Boolean).join(', '), extent: point(p.lon_dez, p.lat_dez), near: 13 };
      });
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

    /** A part of a town or a country, by what Photon calls it, and how close the map goes to a point of it. @type {Record<string, number>} */
    const NEAR = { house: 18, street: 16, locality: 15, district: 14, city: 13, county: 9, state: 8, country: 6 };
    /** The places and addresses of OpenStreetMap, those of the country chosen first. Names stand as they do there. @param {string} text @returns {Promise<Place[]>} */
    async function photon(text) {
      const asked = clean(text);
      if (!asked) return [];
      const got = await read(PHOTON + '?' + query({ q: asked, limit: 15, lang: 'default' }), { purpose: 'geocode', sends: undefined, retries: 0, rateLimit: { requests: 1, perSeconds: 1 } });
      const word = (/** @type {any} */ v) => (typeof v === 'string' || typeof v === 'number' ? clean(v) : ''); const seen = new Set(); const home = country.current();
      return (Array.isArray(got && got.features) ? got.features : []).flatMap((/** @type {any} */ f) => {
        const p = (f && f.properties) || {}; const at = f && f.geometry && f.geometry.type === 'Point' ? f.geometry.coordinates : null;
        if (!Array.isArray(at) || !Number.isFinite(at[0]) || !Number.isFinite(at[1]) || Math.abs(at[0]) > 180 || Math.abs(at[1]) > 90) return [];
        const address = [word(p.street), word(p.housenumber)].filter(Boolean).join(' '); const name = word(p.name) || address; if (!name) return [];
        const detail = Array.from(new Set([address, [word(p.postcode), word(p.city)].filter(Boolean).join(' '), word(p.county), word(p.country)])).filter((x) => x && x !== name).join(', ');
        const key = name + '\n' + detail; if (seen.has(key)) return []; seen.add(key);
        const e = Array.isArray(p.extent) && p.extent.length === 4 && p.extent.every(Number.isFinite) ? [Math.min(p.extent[0], p.extent[2]), Math.min(p.extent[1], p.extent[3]), Math.max(p.extent[0], p.extent[2]), Math.max(p.extent[1], p.extent[3])] : null;
        return [{ here: word(p.countrycode).toUpperCase() === home, place: { name, detail, extent: e || point(at[0], at[1]), near: NEAR[word(p.type)] || 15 } }];
      }).sort((/** @type {any} */ a, /** @type {any} */ b) => Number(b.here) - Number(a.here)).slice(0, MOST).map((/** @type {any} */ x) => x.place);
    }

    /** @typedef {{name: string, addresses: boolean, credit: string, words?: string, find: (text: string, view?: object) => Promise<Place[]>}} Source `words`: the country whose own words the field has, where they are not Sweden's */
    /** The authorities' services by country, in the order they are asked. @type {Record<string, Source[]>} */
    const OWN = {
      SE: [{ name: 'SCB', addresses: false, credit: 'SCB (CC0)', find: sweden }],
      NO: [{ name: 'Kartverket', addresses: true, credit: '© Kartverket (CC BY 4.0)', find: norway }],
      DE: [{ name: 'BKG', addresses: false, words: 'de', credit: `© BKG (${new Date().getFullYear()}) dl-de/by-2-0`, find: germany }],
    };
    /** @type {Source} */
    const PHOTON_SOURCE = { name: 'Photon', addresses: true, credit: '© OpenStreetMap (ODbL), Photon', find: photon };

    /** @type {Map<string, {sources: Source[], addresses: boolean, credit: string, own: string, words: string, photon: boolean}>} */
    const services = new Map();
    /** What can be searched in the country chosen, the same object until the country or the choice changes, or null when it has nothing. `own`: the authority's service, '' without one. */
    function service() {
      const code = country.current(); const on = choice.photonOn(); const key = code + (on ? '+' : '');
      if (!services.has(key)) {
        const own = OWN[code] || []; const sources = on ? own.concat(PHOTON_SOURCE) : own;
        if (sources.length) services.set(key, { sources, addresses: sources.some((s) => s.addresses), credit: Array.from(new Set(sources.map((s) => s.credit))).join('; '), own: own.map((s) => s.name).join(', '), words: (own[0] && own[0].words) || '', photon: on });
      }
      return services.get(key) || null;
    }

    /**
     * The places a text names, at most MOST, from the first source that has any; asks for the consent. A text with a number or a comma may be
     * an address, and goes first to a source that has them. The caller runs it, and `extentOf`, in consent.during.
     * `view` stands for the one search: a one-time yes given to it holds for the place chosen among its hits too (platform/consent, openView).
     * @param {string} text @param {object} [view] @returns {Promise<Place[]>}
     */
    async function find(text, view) {
      const s = service(); if (!s) return [];
      const order = /[\d,]/.test(text) ? s.sources.filter((x) => x.addresses).concat(s.sources.filter((x) => !x.addresses)) : s.sources;
      for (const x of order) { const got = await x.find(text, view); if (got.length) return got.map((p) => Object.assign(p, { credit: x.credit })); }
      return [];
    }
    /** Where a place found is, in degrees, or null. @param {Place} place @param {object} [view] @returns {Promise<number[]|null>} */
    async function extentOf(place, view) {
      const box = place.extent || (place.code ? (await swedenExtents([place.code], view)).get(place.code) || [] : []);
      return box.length === 4 && box.every(Number.isFinite) ? box : null;
    }
    /** The places a text names, each with where it is (the command find_place): one question more for the localities that have none, not one each. @param {string} text @returns {Promise<Place[]>} */
    async function located(text) {
      const list = await find(text); const codes = list.filter((p) => !p.extent && p.code).map((p) => String(p.code));
      const boxes = codes.length ? await swedenExtents(codes) : new Map();
      return list.map((p) => Object.assign({}, p, { extent: p.extent || boxes.get(p.code) })).filter((p) => p.extent && p.extent.every(Number.isFinite));
    }
    return { MOST, service, find, extentOf, located, locality };
  });
})();

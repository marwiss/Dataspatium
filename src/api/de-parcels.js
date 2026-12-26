// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The German parcels (*Flurstücke*) and the land use round a building, for the *Abstandsflächen* and the plot's area (data/germany-boundary,
 * P-2737). A state keeps its own cadastre: Hesse's *ALKIS vereinfacht* is an open WFS without a key that answers every origin (tried
 * 2026-12-25), the same address as in presets/geodata, and so is North Rhine-Westphalia's of the same product (2026-12-26). So is
 * Lower Saxony's (LGLN, CC BY 4.0, 2026-12-26). Bavaria's is not open, and Baden-Württemberg's asks for a login. Fetched only on the person's press, and api/http asks the consent for the purpose
 * api and the host. What leaves the app is the box round the building, widened by REACH and rounded outwards to whole ten metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/de-parcels', ['api/http', 'data/geo', 'data/germany-boundary'], (http, geo, boundary) => {
    /** The cadastral service of each state that has one here. */
    const SERVICES = { HE: { id: 'hessen-alkis', name: 'Hessen: ALKIS vereinfacht', url: 'https://www.gds.hessen.de/wfs2/aaa-suite/cgi-bin/alkis/vereinf/wfs' },
      NW: { id: 'nrw-alkis', name: 'Nordrhein-Westfalen: ALKIS vereinfacht', url: 'https://www.wfs.nrw.de/geobasis/wfs_nw_alkis_vereinfacht' },
      NI: { id: 'ni-alkis', name: 'Niedersachsen: ALKIS vereinfacht', url: 'https://opendata.lgln.niedersachsen.de/doorman/noauth/alkis_wfs_einfach', credit: 'LGLN ({year}), CC BY 4.0 (creativecommons.org/licenses/by/4.0)' } };
    /** Metres round the building: more than any Abstandsfläche of a building of 100 metres. */
    const REACH = 50;
    const TYPES = ['ave:Flurstueck', 'ave:Nutzung'];
    /** The buildings' outlines, asked for only where the surroundings decide (BauGB § 34). */
    const BUILDINGS = 'ave:GebaeudeBauwerk';
    const CRS = 'urn:ogc:def:crs:EPSG::25832';
    const MOST = 2000;
    /** @type {string} */ let override = '';
    /** Another address instead of the state's (tests point it at a virtual one); '' restores it. @param {string} url */
    function setAddress(url) { override = url || ''; }
    /** Whether the app knows a state's cadastral service. @param {string} state */
    const has = (state) => Object.prototype.hasOwnProperty.call(SERVICES, state);
    /** The source a state's terms ask for, with the year the data were fetched in; '' where none is asked for. @param {string} state @param {number} [year] */
    const creditOf = (state, year = new Date().getFullYear()) => String((has(state) && /** @type {any} */ (SERVICES)[state].credit) || '').replace('{year}', String(year));

    /** The box round a building's outline (SWEREF 99 TM), in EPSG:25832. @param {number[][]} outline */
    function boxOf(outline) {
      const zone = geo.TM_ZONES[25832]; const at = outline.map((p) => { const w = geo.swerefToWgs84(p[0], p[1]); return geo.tmFromWgs84(w[0], w[1], Object.assign({ falseN: 0 }, zone)); });
      const xs = at.map((p) => p[0]); const ys = at.map((p) => p[1]);
      return [Math.floor((Math.min(...xs) - REACH) / 10) * 10, Math.floor((Math.min(...ys) - REACH) / 10) * 10, Math.ceil((Math.max(...xs) + REACH) / 10) * 10, Math.ceil((Math.max(...ys) + REACH) / 10) * 10];
    }
    /** The requests' addresses. @param {string} base @param {number[][]} outline @param {boolean} [buildings] */
    function urlsOf(base, outline, buildings = false) {
      const box = boxOf(outline); return TYPES.concat(buildings ? [BUILDINGS] : []).map((type) => `${base}?service=WFS&version=2.0.0&request=GetFeature&typeNames=${encodeURIComponent(type)}&srsName=${encodeURIComponent(CRS)}&count=${MOST}&bbox=${box.join(',')},${encodeURIComponent(CRS)}`);
    }
    /**
     * The parcels and the land use round a building. @param {string} state @param {number[][]} outline in SWEREF 99 TM @param {{signal?: AbortSignal, buildings?: boolean}} [options]
     * @returns {Promise<any>} data/germany-boundary read's answer, with the `credit` its terms ask for
     */
    async function fetchAround(state, outline, options = {}) {
      const service = SERVICES[/** @type {'HE'|'NW'|'NI'} */ (state)]; if (!service) throw new Error(D.t('germany.err.noservice'));
      const gml = await D.ensure(['import'], () => D.require('io/importers/gml')); const features = [];
      for (const url of urlsOf(override || service.url, outline, options.buildings === true)) {
        const res = await http.request({ url, method: 'GET', rateKey: service.id, signal: options.signal });
        if (!res.ok) throw http.httpError(res, service.name);
        if (!gml.sniff(res.text)) throw new Error(D.t('germany.err.reply', { name: service.name }));
        const got = await gml.read(res.text);
        if (got.features.length >= MOST) throw new Error(D.t('germany.err.many'));
        features.push(...got.features);
      }
      return Object.assign(boundary.read(features, boxOf(outline)), { credit: creditOf(state) });
    }
    return { SERVICES, REACH, has, creditOf, urlsOf, fetchAround, setAddress };
  });
})();

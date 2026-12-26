// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The German parcels (*Flurstücke*) and the land use round a building, for the *Abstandsflächen* and the plot's area (data/germany-boundary,
 * P-2737). A state keeps its own cadastre: Hesse's *ALKIS vereinfacht* is an open WFS without a key that answers every origin (tried
 * 2026-12-25), the same address as in presets/geodata, and so is North Rhine-Westphalia's of the same product (2026-12-26). So is
 * Lower Saxony's (LGLN, CC BY 4.0, 2026-12-26), and Saxony's, Brandenburg's, Hamburg's, Rhineland-Palatinate's, Thuringia's, Saxony-Anhalt's and Mecklenburg-Vorpommern's,
 * whose terms ask for `credit` to be shown (P-2923, tried 2026-12-26 with origin null), some with the year the data were fetched in; Hesse and North Rhine-Westphalia ask for none. Berlin's and Bremen's hold the parcels alone, in forms of their own: there nothing is known of what lies beyond the edge (`landless`). Saarland's is of another form still and is not read. Bavaria's is not open, and Baden-Württemberg's asks for a login. Fetched only on the person's press, and api/http asks the consent for the purpose
 * api and the host. What leaves the app is the box round the building, widened by REACH and rounded outwards to whole ten metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/de-parcels', ['api/http', 'data/geo', 'data/germany-boundary'], (http, geo, boundary) => {
    /** The cadastral service of each state that has one here. */
    const SERVICES = { HE: { id: 'hessen-alkis', name: 'Hessen: ALKIS vereinfacht', url: 'https://www.gds.hessen.de/wfs2/aaa-suite/cgi-bin/alkis/vereinf/wfs' },
      NW: { id: 'nrw-alkis', name: 'Nordrhein-Westfalen: ALKIS vereinfacht', url: 'https://www.wfs.nrw.de/geobasis/wfs_nw_alkis_vereinfacht' },
      NI: { id: 'ni-alkis', name: 'Niedersachsen: ALKIS vereinfacht', url: 'https://opendata.lgln.niedersachsen.de/doorman/noauth/alkis_wfs_einfach', credit: 'LGLN ({year}), CC BY 4.0 (creativecommons.org/licenses/by/4.0)' },
      SN: { id: 'sn-alkis', name: 'Sachsen: ALKIS vereinfacht', url: 'https://geodienste.sachsen.de/aaa/public_alkis/vereinf/wfs', credit: 'GeoSN' },
      BB: { id: 'bb-alkis', name: 'Brandenburg: ALKIS vereinfacht', url: 'https://isk.geobasis-bb.de/ows/alkis_vereinf_wfs', credit: '© GeoBasis-DE/LGB, dl-de/by-2-0 (www.govdata.de/dl-de/by-2-0)' },
      HH: { id: 'hh-alkis', name: 'Hamburg: ALKIS vereinfacht', url: 'https://geodienste.hamburg.de/WFS_HH_ALKIS_vereinfacht', credit: 'Freie und Hansestadt Hamburg, Landesbetrieb Geoinformation und Vermessung (LGV)' },
      RP: { id: 'rp-alkis', name: 'Rheinland-Pfalz: ALKIS vereinfacht', url: 'https://www.geoportal.rlp.de/registry/wfs/519', credit: '© GeoBasis-DE / LVermGeoRP ({year}), dl-de/by-2-0 (www.govdata.de/dl-de/by-2-0), www.lvermgeo.rlp.de' },
      TH: { id: 'th-alkis', name: 'Thüringen: ALKIS vereinfacht', url: 'https://www.geoproxy.geoportal-th.de/geoproxy/services/adv_alkis_wfs', credit: '© GDI-Th, CC BY 4.0 (creativecommons.org/licenses/by/4.0)' },
      ST: { id: 'st-alkis', name: 'Sachsen-Anhalt: ALKIS vereinfacht', url: 'https://www.geodatenportal.sachsen-anhalt.de/wss/service/ST_LVermGeo_ALKIS_WFS_OpenData/guest', credit: '© GeoBasis-DE / LVermGeo ST, dl-de/by-2-0 (www.govdata.de/dl-de/by-2-0)' },
      // The parcels alone, without the land use and the buildings; Berlin's licence (dl-de/zero-2-0) asks for no source.
      BE: { id: 'be-alkis', name: 'Berlin: ALKIS Flurstücke', url: 'https://gdi.berlin.de/services/wfs/alkis_flurstuecke', types: ['alkis_flurstuecke:flurstuecke'] },
      HB: { id: 'hb-alkis', name: 'Bremen: ALKIS Flurstücke', url: 'https://geodienste.bremen.de/wfs_hduk2958loah3976niun', types: ['app:flurstuecke'], credit: 'Landesamt GeoInformation Bremen, CC BY 4.0 (creativecommons.org/licenses/by/4.0)' },
      // The only one of them that does not answer in zone 32.
      MV: { id: 'mv-alkis', name: 'Mecklenburg-Vorpommern: ALKIS vereinfacht', url: 'https://www.geodaten-mv.de/dienste/alkis_wfs_einfach', credit: '© GeoBasis-DE/M-V {year}', epsg: 25833 } };
    /** Metres round the building: more than any Abstandsfläche of a building of 100 metres. */
    const REACH = 50;
    const TYPES = ['ave:Flurstueck', 'ave:Nutzung'];
    /** The buildings' outlines, asked for only where the surroundings decide (BauGB § 34). */
    const BUILDINGS = 'ave:GebaeudeBauwerk';
    const crsOf = (/** @type {number} */ epsg) => 'urn:ogc:def:crs:EPSG::' + epsg;
    const MOST = 2000;
    /** @type {string} */ let override = '';
    /** Another address instead of the state's (tests point it at a virtual one); '' restores it. @param {string} url */
    function setAddress(url) { override = url || ''; }
    /** Whether the app knows a state's cadastral service. @param {string} state */
    const has = (state) => Object.prototype.hasOwnProperty.call(SERVICES, state);
    /** The words a state's terms ask for beside its data, or ''. @param {string} state @param {number} [year] the one the data were fetched in */
    const creditOf = (state, year = new Date().getFullYear()) => String((has(state) && /** @type {any} */ (SERVICES)[state].credit) || '').replace('{year}', String(year));

    /** The box round a building's outline (SWEREF 99 TM), in the service's zone. @param {number[][]} outline @param {number} epsg */
    function boxOf(outline, epsg) {
      const zone = /** @type {any} */ (geo.TM_ZONES)[epsg]; const at = outline.map((p) => { const w = geo.swerefToWgs84(p[0], p[1]); return geo.tmFromWgs84(w[0], w[1], Object.assign({ falseN: 0 }, zone)); });
      const xs = at.map((p) => p[0]); const ys = at.map((p) => p[1]);
      return [Math.floor((Math.min(...xs) - REACH) / 10) * 10, Math.floor((Math.min(...ys) - REACH) / 10) * 10, Math.ceil((Math.max(...xs) + REACH) / 10) * 10, Math.ceil((Math.max(...ys) + REACH) / 10) * 10];
    }
    /** The requests' addresses. @param {string} base @param {number[][]} outline @param {boolean} [buildings] @param {number} [epsg] @param {string[]|null} [types] a service's own, when it has the parcels alone */
    function urlsOf(base, outline, buildings = false, epsg = 25832, types = null) {
      const box = boxOf(outline, epsg); const crs = encodeURIComponent(crsOf(epsg)); return (types || TYPES.concat(buildings ? [BUILDINGS] : [])).map((type) => `${base}?service=WFS&version=2.0.0&request=GetFeature&typeNames=${encodeURIComponent(type)}&srsName=${crs}&count=${MOST}&bbox=${box.join(',')},${crs}`);
    }
    /**
     * The parcels and the land use round a building. @param {string} state @param {number[][]} outline in SWEREF 99 TM @param {{signal?: AbortSignal, buildings?: boolean}} [options]
     * @returns {Promise<any>} data/germany-boundary read's answer, with the `credit` its terms ask for and `landless` when it says nothing of the land use and the buildings
     */
    async function fetchAround(state, outline, options = {}) {
      const service = /** @type {any} */ (SERVICES)[state]; if (!service) throw new Error(D.t('germany.err.noservice')); const epsg = service.epsg || 25832;
      const gml = await D.ensure(['import'], () => D.require('io/importers/gml')); const features = [];
      for (const url of urlsOf(override || service.url, outline, options.buildings === true, epsg, service.types || null)) {
        const res = await http.request({ url, method: 'GET', rateKey: service.id, signal: options.signal });
        if (!res.ok) throw http.httpError(res, service.name);
        if (!gml.sniff(res.text)) throw new Error(D.t('germany.err.reply', { name: service.name }));
        const got = await gml.read(res.text);
        if (got.features.length >= MOST) throw new Error(D.t('germany.err.many'));
        features.push(...got.features);
      }
      return Object.assign(boundary.read(features, boxOf(outline, epsg), epsg), { credit: creditOf(state), landless: !!service.types });
    }
    return { SERVICES, REACH, has, creditOf, urlsOf, fetchAround, setAddress };
  });
})();

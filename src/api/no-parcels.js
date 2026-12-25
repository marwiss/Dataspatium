// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The Norwegian parcels and boundary lines round a building, from Kartverket's *Matrikkelen – Eiendomskart Teig* (WFS, open, no
 * key, CORS for every origin; tried 2026-12-23), for the distance to the neighbour's boundary (data/norway-boundary, P-719).
 * The address is the preset kartverket-teig's. The WFS is asked and not Kartverket's REST service, since only the WFS tells each
 * line's own class of accuracy. Fetched only on the person's press, and api/http asks the consent for the purpose api and the host.
 * What leaves the app is the box round the building, widened by REACH and rounded outwards to whole ten metres; nothing is kept.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/no-parcels', ['api/connectors', 'api/http', 'data/norway-boundary'], (connectors, http, boundary) => {
    const CONNECTOR = 'kartverket-teig';
    /** Metres round the building: half of any height the law's rule meets, with room. */
    const REACH = 50;
    const TYPES = ['app:Teig', 'app:Eiendomsgrense', 'app:Hjelpelinje'];
    const CRS = 'urn:ogc:def:crs:EPSG::25833';
    /** The most features of a kind asked for; more than that is no answer to judge by. */
    const MOST = 2000;
    /** @type {any} */ let override = null;
    /** Another connector instead of the preset (tests point it at a virtual address); null restores the preset. @param {any} connector */
    function setConnector(connector) { override = connector || null; }

    /** The requests' addresses for a building's outline (SWEREF 99 TM). @param {string} base @param {number[][]} outline */
    function urlsOf(base, outline) {
      const xs = outline.map((p) => p[0]); const ys = outline.map((p) => p[1]);
      const box = [Math.floor((Math.min(...xs) - REACH) / 10) * 10, Math.floor((Math.min(...ys) - REACH) / 10) * 10, Math.ceil((Math.max(...xs) + REACH) / 10) * 10, Math.ceil((Math.max(...ys) + REACH) / 10) * 10];
      return TYPES.map((type) => `${base}?service=WFS&version=2.0.0&request=GetFeature&typeNames=${encodeURIComponent(type)}&srsName=${encodeURIComponent(CRS)}&count=${MOST}&bbox=${box.join(',')},${encodeURIComponent(CRS)}`);
    }

    /**
     * The parcels and lines round a building. @param {number[][]} outline in SWEREF 99 TM @param {{signal?: AbortSignal}} [options]
     * @returns {Promise<{parcels: any[], lines: any[]}>}
     */
    async function fetchAround(outline, options = {}) {
      const c = override || (await connectors.get(CONNECTOR));
      if (!c) throw new Error(D.t('norway.boundary.err.noconnector'));
      const gml = await D.ensure(['import'], () => D.require('io/importers/gml'));
      const features = [];
      for (const url of urlsOf(c.baseUrl, outline)) {
        const res = await http.request({ url, method: 'GET', rateKey: c.id, rateLimit: c.rateLimit, cors: c.cors, signal: options.signal });
        if (!res.ok) throw http.httpError(res, c.name);
        if (!gml.sniff(res.text)) throw new Error(D.t('norway.boundary.err.answer'));
        const got = await gml.read(res.text);
        if (got.features.length >= MOST) throw new Error(D.t('norway.boundary.err.many'));
        features.push(...got.features);
      }
      return boundary.read(features);
    }
    return { CONNECTOR, REACH, urlsOf, fetchAround, setConnector };
  });
})();

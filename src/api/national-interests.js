// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The national interests (*riksintressen*, 3 and 4 kap. miljöbalken) where a building stands, from the map service Boverket gathers
 * them in (P-714), by one question about the building's outline (ArcGIS identify over every layer). For the site's conditions: each
 * hit names the claim, its section and the authority that answers for it (förordningen (1998:896) 2 §), as a fact and no decision.
 * Boverket says itself that it cannot promise that the layers are current, and some kinds are not mapped at all (NOT_MAPPED), so no
 * hit never means no national interest. The address is the preset boverket-riksintressen's, whose `held` keeps the source from being
 * offered until Boverket has answered on its licence (api/connectors). Asked only on the person's press, after the consent for the
 * purpose api and the host.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/national-interests', ['api/connectors', 'api/http'], (connectors, http) => {
    const CONNECTOR = 'boverket-riksintressen';
    /** The kinds whose groups are empty in the service. */
    const NOT_MAPPED = ['varmekraft', 'energidistribution', 'vattenforsorjning', 'avfall', 'elkom'];
    /** Per kind: its section of the Environmental Code, the authority that answers for it, and the service's layers. */
    const KINDS = [
      ['yrkesfiske', '3:5', 'Havs- och vattenmyndigheten', [18, 3, 4, 5, 6, 7]], ['rennaring', '3:5', 'Sametinget', [9, 10]],
      ['friluftsliv', '3:6', 'Naturvårdsverket', [11]], ['naturvard', '3:6', 'Naturvårdsverket', [12]], ['kulturmiljo', '3:6', 'Riksantikvarieämbetet', [13]],
      ['amnen', '3:7', 'Sveriges geologiska undersökning', [15, 16]], ['vindbruk', '3:8', 'Energimyndigheten', [19]],
      ['luftfart', '3:8', 'Trafikverket', [150, 152, 153, 154, 155, 156, 157, 158, 159, 160, 161]], ['sjofart', '3:8', 'Trafikverket', [142, 144, 145, 146, 147, 148, 149]],
      ['jarnvag', '3:8', 'Trafikverket', [132, 134, 135, 137, 138, 140, 141]], ['vag', '3:8', 'Trafikverket', [128, 129, 131]],
      ['slutforvar', '3:8', 'Strålsäkerhetsmyndigheten', [55]], ['industri', '3:8', 'Tillväxtverket', [162]],
      ['forsvar', '3:9', 'Försvarsmakten', [91, 92, 93, 94, 117, 118, 119, 120, 121, 122, 123, 124]], ['civilforsvar', '3:9', 'Myndigheten för civilt försvar', [125, 126, 127]],
      ['turism', '4:2', '', [169]], ['obrutenkust', '4:3', '', [165]], ['exploateradkust', '4:4', '', [164]], ['fjall', '4:5', '', [170]], ['vattendrag', '4:6', '', [171]],
      ['nationalstadspark', '4:7', '', [172]], ['natura2000', '4:8', 'Naturvårdsverket', [83, 85, 86, 87]],
    ];
    const BY_LAYER = new Map(KINDS.flatMap(([kind, section, authority, layers]) => /** @type {number[]} */ (layers).map((id) => /** @type {[number, any]} */ ([id, { kind, section, authority }]))));
    /** The attributes that name a claim, in the order asked. */
    const NAMES = ['NAMN', 'Specifikt namn', 'SpecNamn', 'OBJNAMN', 'Generellt Namn', 'GenNamn', 'AMNESOMRAD'];
    const LINKS = ['OBJEKTLANK', 'Länk till funktionsbeskrivning', 'Lank'];
    /** The most corners of an outline sent in the address. */
    const CORNERS = 60;
    /** @type {any} */ let override = null;
    /** Another connector instead of the preset (tests point it at a virtual address); null restores the preset. @param {any} connector */
    function setConnector(connector) { override = connector || null; }
    /** The source, or null while it is held back. */
    async function source() { return override || connectors.get(CONNECTOR); }

    const said = (v) => { const s = v === null || v === undefined ? '' : String(v).trim(); return /^null$/i.test(s) ? '' : s; };
    /**
     * The service's answer as claims, one per kind, layer and name. Pure. @param {any} data identify's answer
     * @returns {Array<{kind: string, section: string, authority: string, layer: string, name: string, link: string}>}
     */
    function read(data) {
      const out = []; const seen = new Set();
      for (const r of (data && data.results) || []) {
        const a = r.attributes || {};
        const at = BY_LAYER.get(Number(r.layerId)) || { kind: 'annat', section: '', authority: '' };
        const name = NAMES.map((k) => said(a[k])).find(Boolean) || said(r.value);
        const link = LINKS.map((k) => said(a[k])).find((v) => /^https:\/\//i.test(v)) || '';
        const key = [at.kind, r.layerName, name].join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ kind: at.kind, section: at.section, authority: at.authority, layer: said(r.layerName), name, link });
      }
      const order = (x) => { const i = KINDS.findIndex((k) => k[0] === x.kind); return i < 0 ? KINDS.length : i; };
      return out.sort((x, y) => order(x) - order(y));
    }

    /** The question's address. @param {string} base @param {number[][]} ring the building's outline in SWEREF 99 TM */
    function urlOf(base, ring) {
      const step = Math.max(1, Math.ceil(ring.length / CORNERS));
      const points = ring.filter((_p, i) => i % step === 0).map((p) => [Math.round(p[0]), Math.round(p[1])]);
      const first = points[0]; const last = points[points.length - 1];
      if (first[0] !== last[0] || first[1] !== last[1]) points.push(first);
      const xs = points.map((p) => p[0]); const ys = points.map((p) => p[1]);
      const q = { f: 'json', geometry: JSON.stringify({ rings: [points] }), geometryType: 'esriGeometryPolygon', sr: '3006', layers: 'all', tolerance: '0',
        mapExtent: [Math.min(...xs) - 100, Math.min(...ys) - 100, Math.max(...xs) + 100, Math.max(...ys) + 100].join(','), imageDisplay: '400,400,96', returnGeometry: 'false' };
      return base + '/identify?' + Object.entries(q).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
    }
    /** The claims where a building stands. @param {number[][]} ring in SWEREF 99 TM @param {{signal?: AbortSignal}} [options] */
    async function at(ring, options = {}) {
      const c = await source();
      if (!c) throw new Error(D.t('interests.err.held'));
      const res = await http.request({ url: urlOf(c.baseUrl, ring), method: 'GET', rateKey: c.id, rateLimit: c.rateLimit, cors: c.cors, signal: options.signal });
      if (!res.ok) throw http.httpError(res, c.name);
      let data = null;
      try { data = JSON.parse(res.text); } catch (_e) { data = null; }
      // ArcGIS tells its errors in a good answer.
      if (!data || data.error || !Array.isArray(data.results)) throw new Error(D.t('interests.err.answer'));
      return read(data);
    }
    return { CONNECTOR, KINDS, NOT_MAPPED, source, setConnector, read, urlOf, at };
  });
})();

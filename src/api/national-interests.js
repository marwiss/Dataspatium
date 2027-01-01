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
 *
 * What Boverket does offer for a program of one's own is its viewing service (WMS): "Informationen går att titta på i ditt eget system,
 * men du kan inte bearbeta den" (its page Kartor riksintressen, read 2027-01-01). So `picture` shows one kind round the building as the
 * service draws it: nothing is read out of it, and it is not kept.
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
    /** The viewing service, as Boverket's page gives its address; the name says 2025, the page that it was brought up to date in 2026. */
    const VIEW = 'https://gis2.boverket.se/arcgis/services/Riksintressen___Februari_2025_WMS/MapServer/WMSServer';
    /** The picture's side in metres and in pixels. */
    const SIDE = 2000; const PIXELS = 800;
    /** What the service calls each kind, in the titles of a layer and of the groups it lies in; the layers' names are numbers that move when it is changed. */
    const TITLES = /** @type {Record<string, RegExp>} */ ({ yrkesfiske: /yrkesfiske/i, rennaring: /rennäring/i, friluftsliv: /naturvårdsverket.*friluftsliv/i, naturvard: /naturvårdsverket.*naturvård 6/i, kulturmiljo: /kulturmiljövård/i,
      amnen: /värdefulla ämnen/i, vindbruk: /vindbruk/i, luftfart: /riksintresse luftfart/i, sjofart: /riksintresse sjöfart/i, jarnvag: /riksintresse järnväg/i, vag: /riksintresse väg/i, slutforvar: /slutförvaring/i, industri: /industriell produktion/i,
      forsvar: /försvarsmakten/i, civilforsvar: /civilt försvar/i, turism: /turism och friluftsliv/i, obrutenkust: /obruten kust/i, exploateradkust: /högexploaterad kust/i, fjall: /obrutet fjäll/i, vattendrag: /skyddade vattendrag/i,
      nationalstadspark: /nationalstadspark/i, natura2000: /natura 2000 8/i });
    let view = VIEW; /** @type {Map<string, Array<{name: string, titles: string}>>} */ const services = new Map();
    /** Another address of the viewing service (tests); null restores Boverket's. @param {string|null} url */
    function setView(url) { view = url || VIEW; services.clear(); }
    /** The layers that can be drawn in a viewing service's capabilities, each with its own title after its groups'. Pure. @param {string} xml */
    function drawable(xml) {
      const doc = new DOMParser().parseFromString(String(xml || ''), 'text/xml'); const out = /** @type {Array<{name: string, titles: string}>} */ ([]);
      const child = (/** @type {Element} */ el, /** @type {string} */ name) => Array.from(el.children).filter((c) => c.localName === name);
      const walk = (/** @type {Element} */ el, /** @type {string[]} */ above) => {
        const said = child(el, 'Title')[0]; const titles = above.concat(said ? String(said.textContent || '').trim() : ''); const below = child(el, 'Layer'); const name = child(el, 'Name')[0];
        if (!below.length && name) out.push({ name: String(name.textContent || '').trim(), titles: titles.join(' / ') });
        for (const c of below) walk(c, titles);
      };
      for (const cap of Array.from(doc.documentElement ? doc.documentElement.children : [])) if (cap.localName === 'Capability') for (const l of child(cap, 'Layer')) walk(l, []);
      return out.filter((l) => l.name && !/\(TOM\)/.test(l.titles));
    }
    /** The names of the layers of a kind. Pure. @param {Array<{name: string, titles: string}>} layers @param {string} kind */
    const layersOf = (layers, kind) => { const re = TITLES[kind]; return re ? layers.filter((l) => re.test(l.titles)).map((l) => l.name) : []; };
    /** The square round a building, its middle rounded to ten metres so that the address says no more than it must. @param {number[][]} ring */
    function boxOf(ring) {
      const mid = (/** @type {number} */ k) => { const v = ring.map((p) => p[k]); return Math.round((Math.min(...v) + Math.max(...v)) / 20) * 10; };
      const [e, n] = [mid(0), mid(1)]; return [e - SIDE / 2, n - SIDE / 2, e + SIDE / 2, n + SIDE / 2];
    }
    /**
     * One kind of national interest round a building, as the viewing service draws it. @param {number[][]} ring in SWEREF 99 TM
     * @param {string} kind one of KINDS @param {{signal?: AbortSignal}} [options]
     * @returns {Promise<{blob: Blob, box: number[], side: number, kind: string, section: string, authority: string}>}
     */
    async function picture(ring, kind, options = {}) {
      const known = KINDS.find((k) => k[0] === kind); if (!known) throw new Error(D.t('interests.err.answer'));
      const ask = async (/** @type {Record<string, any>} */ q, /** @type {string} */ type) => {
        const res = await http.request({ url: view + '?' + Object.entries(q).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&'), method: 'GET', responseType: type, rateKey: CONNECTOR, rateLimit: { requests: 5, perSeconds: 1 }, signal: options.signal });
        if (!res.ok) throw http.httpError(res, D.t('interests.service')); return res;
      };
      let layers = services.get(view);
      if (!layers) { layers = drawable((await ask({ SERVICE: 'WMS', VERSION: '1.1.1', REQUEST: 'GetCapabilities' }, 'text')).text); if (layers.length) services.set(view, layers); }
      const names = layersOf(layers, kind); if (!names.length) throw new Error(D.t('interests.err.layer'));
      const box = boxOf(ring);
      const res = await ask({ SERVICE: 'WMS', VERSION: '1.1.1', REQUEST: 'GetMap', LAYERS: names.join(','), STYLES: '', SRS: 'EPSG:3006', BBOX: box.join(','), WIDTH: PIXELS, HEIGHT: PIXELS, FORMAT: 'image/png', TRANSPARENT: 'FALSE' }, 'arraybuffer');
      // A viewing service tells its errors in a good answer too.
      const bytes = new Uint8Array(res.buffer || new ArrayBuffer(0)); if (bytes[0] !== 0x89 || bytes[1] !== 0x50) throw new Error(D.t('interests.err.answer'));
      return { blob: new Blob([bytes], { type: 'image/png' }), box, side: SIDE, kind, section: String(known[1]), authority: String(known[2]) };
    }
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
    return { CONNECTOR, KINDS, NOT_MAPPED, VIEW, setView, drawable, layersOf, boxOf, picture, source, setConnector, read, urlOf, at };
  });
})();

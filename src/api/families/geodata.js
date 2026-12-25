// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Open geodata families: WFS (OGC Web Feature Service 2.0 with GeoJSON output), OGC API Features, STAC (a SpatioTemporal Asset
 * Catalog's item search: one endpoint per collection, its items as footprints with their asset addresses as columns `asset_<key>`)
 * and ArcGIS REST (FeatureServer and MapServer query). Like the database families, each knows its fields, how to discover the layers
 * of a service and how to write the endpoints of an ordinary connector, so that "Lägg till geodatakälla" in Inhämta
 * turns a service address into a connector with one endpoint per layer plus a generic one. Every endpoint answers
 * GeoJSON in WGS 84, so the datasets get a geometry column and open as maps: a WFS in the GeoJSON format its
 * capabilities name, or in GML when it offers none (F130 a: Kartverket and other INSPIRE and deegree services; read by
 * io/importers/gml, asked for in urn:ogc:def:crs:EPSG::4326 with the box in CRS84), pages no larger than the service sends.
 * Keys (for example Lantmäteriet's national geodata platform) are Bearer tokens kept in api/secrets. A source added from a
 * catalogue post carries `perHost`: its requests ask consent for their host (F102 a, F103 a). A CDE project's geodata (Dataregium's
 * OGC API Features, `family.cde`) signs in through its OpenCDE source, and its form follows the server: the filter only with Basic
 * CQL2 in the conformance, the datetime field only for a layer whose extent has a time, and a choice of the layer's versions.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/families/geodata', ['api/http', 'api/auth', 'api/connectors', 'api/secrets', 'api/schema', 'api/families/databases', 'api/request'], (http, auth, connectors, secrets, schema, databases, { cleanAddress, joinAddress }) => {
    const t = (k, p) => D.t(k, p);
    const fullSlug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'x';
    const slug = (s) => fullSlug(s).slice(0, 60) || 'x';
    /**
     * Endpoint ids for layers: the short slug as before, the whole name when two layers share its first 60 characters
     * (HaV, Helsingfors and Plandata.dk have such layers, and duplicate ids made the source fail), a number after that.
     */
    function endpointIds(prefix, entities) {
      const seen = new Set();
      return entities.map((e) => {
        let id = prefix + slug(e.id);
        if (seen.has(id)) id = prefix + fullSlug(e.id);
        for (let n = 2, base = id; seen.has(id); n++) id = base + '-' + n;
        seen.add(id);
        return id;
      });
    }
    const hostOf = (url) => { try { return new URL(url).host || String(url); } catch (_e) { return String(url); } };
    /** Query parameter with a label. */
    const P = (name, extra) => Object.assign({ name, in: 'query', type: 'string' }, extra || {});
    const bboxParam = () => P('bbox', { label: t('geodata.param.bbox'), help: t('geodata.param.bbox.help'), example: '17.5,59.2,18.5,59.5' });
    const PAGE = 1000;

    /** GET text with the connector's authentication (XML capabilities); an OGC exception report is the service's error. */
    async function getText(connector, url, onRequest) {
      const req = await auth.apply(connector, { url, method: 'GET', headers: { Accept: 'application/xml, text/xml, application/json;q=0.8, */*;q=0.5' } });
      const { res } = await databases.sent(connector, url, onRequest, () => http.request(Object.assign({}, req, { retries: 0, rateKey: connector.id, perHost: !!connector.perHost })));
      if (!res.ok) throw http.httpError(res, connector.name);
      const ows = http.owsError(res.text, connector.name);
      if (ows) throw ows;
      return res.text;
    }
    const xml = (text) => { const doc = new DOMParser().parseFromString(String(text), 'application/xml'); if (doc.getElementsByTagName('parsererror').length) throw new Error(t('import.err.notxml')); return doc; };
    const byLocal = (root, name) => Array.from(root.getElementsByTagNameNS('*', name));
    const kidText = (el, name) => { const k = Array.from(el.children).find((c) => c.localName === name); return k ? String(k.textContent || '').trim() : ''; };

    /**
     * The output formats a WFS lists for GetFeature in its capabilities: the operation's own parameter, else the one for
     * all operations. Empty when the capabilities say nothing.
     */
    function wfsFormats(doc) {
      const params = (el) => Array.from(el.children).filter((c) => c.localName === 'Parameter' && /^outputformat$/i.test(c.getAttribute('name') || ''));
      const values = (p) => byLocal(p, 'Value').map((x) => String(x.textContent || '').trim()).filter(Boolean);
      const op = byLocal(doc, 'Operation').find((o) => o.getAttribute('name') === 'GetFeature');
      const own = op ? params(op).flatMap(values) : [];
      return own.length ? own : byLocal(doc, 'OperationsMetadata').flatMap(params).flatMap(values);
    }
    /** GeoJSON output names in order of preference; servers spell them differently (ArcGIS Server: GEOJSON). */
    const JSON_FORMATS = ['application/json', 'application/geo+json', 'json', 'geojson'];
    /** The GeoJSON format among a WFS's output formats, spelled as the server spells it, or null. */
    function jsonFormat(formats) {
      const lower = formats.map((f) => f.toLowerCase());
      for (const want of JSON_FORMATS) { const i = lower.indexOf(want); if (i >= 0) return formats[i]; }
      const i = lower.findIndex((f) => /^application\/(geo\+)?json\s*;/.test(f));
      return i >= 0 ? formats[i] : null;
    }
    /**
     * The GML format among a WFS's output formats, as the server spells it: GML 3.2 first (WFS 2.0's own), then 3.1.1, then
     * 2.1.2 ("text/xml; subtype=gml/3.2.1", "application/gml+xml; version=3.2", GML32, gml3, GML2), or null.
     */
    function gmlFormat(formats) {
      const gml = formats.filter((f) => /gml/i.test(f));
      for (const re of [/3\.?2/, /3\.?1|^gml3$/i, /2\.?1|^gml2$/i, /./]) { const f = gml.find((x) => re.test(x)); if (f) return f; }
      return null;
    }
    /** True for an output format that is GML (the endpoints then ask for and read GML). */
    const isGml = (format) => /gml/i.test(String(format || '')) && !/json/i.test(String(format || ''));
    /** The system a GML answer is asked for in: WGS 84 as a URN, whose axis order every server reads the same way. */
    const GML_SRS = 'urn:ogc:def:crs:EPSG::4326';
    /** The box's system in a GML request: CRS84 (longitude first), since a service's own system may be another (Kartverket). */
    const GML_BBOX_CRS = 'urn:ogc:def:crs:OGC:1.3:CRS84';
    /** The German cadastre's simplified product (AdV's ALKIS-vereinfacht, the prefix ave): Hesse's server knows only the systems it names, EPSG's, and answers a box in CRS84 with nothing. Its box goes in WGS 84 with the latitude first. */
    const AVE = /^ave:/;
    const CRS84 = 'http://www.opengis.net/def/crs/OGC/1.3/CRS84';
    /**
     * True when an OGC API collection is stored in a system other than CRS84 and offers CRS84 (its own `crs` list, or the
     * collections' list that '#/crs' points to): its items are then asked for in CRS84.
     */
    function asksCrs84(c, data) {
      const own = Array.isArray(c && c.crs) ? c.crs : [];
      const offered = own.flatMap((x) => (x === '#/crs' ? (Array.isArray(data && data.crs) ? data.crs : []) : [x]));
      return !!(c && c.storageCrs) && !/CRS84h?$/i.test(String(c.storageCrs)) && offered.some((x) => /\/OGC\/1\.3\/CRS84$/i.test(String(x)));
    }
    /** Whether an OGC API's conformance classes offer the items' filter in Basic CQL2 (Features Part 3 and CQL2). @param {any} list */
    function hasFilter(list) {
      const all = Array.isArray(list) ? list.map(String) : [];
      return all.some((c) => /\/cql2\/1\.0\/conf\/basic-cql2$/.test(c)) && all.some((c) => /\/ogcapi-features-3\/1\.0\/conf\/(features-)?filter$/.test(c));
    }
    /** Whether an OGC API collection's extent has a time: an interval with a start or an end. @param {any} c */
    function hasTime(c) {
      const iv = c && c.extent && c.extent.temporal && c.extent.temporal.interval;
      return Array.isArray(iv) && iv.some((x) => Array.isArray(x) && x.some((v) => v !== null && v !== undefined && v !== ''));
    }
    /**
     * The details of a CDE project's collections (Dataregium's geodata, SA-200, SA-206): whether the server filters (its conformance),
     * and for each layer its versions, whether its fid is stable, whether its extent has a time and the version before the latest
     * (its link `predecessor-version`). The collections list carries no versions, so each collection is read, six at a time.
     * @param {any} v @param {any} data the /collections answer @param {any[]} list @param {(url: string) => Promise<any>} get
     */
    async function cdeDetails(v, data, list, get) {
      const conformance = await get(joinAddress(v.baseUrl, '/conformance')).catch(() => null);
      v.filter = hasFilter(conformance && conformance.conformsTo);
      const raw = new Map((data && Array.isArray(data.collections) ? data.collections : []).map((c) => [c.id, c]));
      const docs = await pool(list.slice(0, 100), 6, (e) => get(joinAddress(v.baseUrl, '/collections/' + encodeURIComponent(e.id))).catch(() => null));
      return list.map((e, i) => {
        const c = docs[i] || raw.get(e.id) || {};
        const versions = (Array.isArray(c.versions) ? c.versions : []).map((x) => ({ index: Number(x.version_index), at: String(x.created_at || '') })).filter((x) => Number.isInteger(x.index) && x.index > 0);
        const links = versionLinks(c);
        return Object.assign(e, { geo: { collection: String(e.id), versionIndex: Number(c.version_index) || null, versions, fidStable: c.fid_stable === true, time: hasTime(c), previous: links.predecessor } });
      });
    }
    /**
     * The versions a Dataregium collection links to (SA-206): `predecessor-version`, `successor-version` and `latest-version`, as the
     * version numbers in their `?version=`. A link to the latest version has none (the latest link, and a successor that is the
     * latest): it is the newest of `versions`. Null where a link is missing.
     * @param {any} c a collection @returns {{predecessor: number|null, successor: number|null, latest: number|null}}
     */
    function versionLinks(c) {
      const links = c && Array.isArray(c.links) ? c.links : [];
      const newest = c && Array.isArray(c.versions) && c.versions[0] ? Number(c.versions[0].version_index) || null : null;
      const of = (rel) => {
        const l = links.find((x) => x && x.rel === rel && x.href);
        if (!l) return null;
        let n = null;
        try { n = new URL(String(l.href), 'http://x/').searchParams.get('version'); } catch (_e) { /* not an address */ }
        return n !== null && /^\d+$/.test(n) ? Number(n) : (rel === 'predecessor-version' ? null : newest);
      };
      return { predecessor: of('predecessor-version'), successor: of('successor-version'), latest: of('latest-version') };
    }
    /**
     * The version field of a CDE layer: a choice among its versions, the latest first and sent as no version at all, or a number for
     * any layer; none for a layer of one version. @param {any} e an entity with `geo`, or null for the layer named by hand
     */
    function versionParam(e) {
      const help = t('cdegeo.param.version.help');
      if (!e) return [P('version', { type: 'number', label: t('cdegeo.param.version'), help })];
      const versions = (e.geo && e.geo.versions) || [];
      if (versions.length < 2) return [];
      const i18n = D.require('ui/i18n');
      const when = (x) => (x.at ? ' · ' + i18n.formatDateTime(x.at) : '');
      // No value is the latest, which a fetch saved later fetches again as it then is; an older one stays that version.
      const options = versions.slice(1).map((x) => ({ value: String(x.index), label: t('cdegeo.version.n', { n: x.index }) + when(x) }));
      return [P('version', { label: t('cdegeo.param.version'), help, options, emptyLabel: t('cdegeo.version.latest', { n: versions[0].index }) + when(versions[0]) })];
    }
    /** A CDE layer's line under its name: the server's description, its versions and whether its fid is stable. @param {any} e */
    function cdeNote(e) {
      if (!e.geo) return e.abstract || '';
      const n = e.geo.versions.length;
      return [e.abstract, n > 1 ? t('cdegeo.versions.count', { n }) : '', t(e.geo.fidStable ? 'cdegeo.fid.stable' : 'cdegeo.fid.rows')].filter(Boolean).join(' · ');
    }
    /** The number of features a WFS sends at most per request (the constraint CountDefault), or 0 when not stated. */
    function wfsCountDefault(doc) {
      const c = byLocal(doc, 'Constraint').find((el) => el.getAttribute('name') === 'CountDefault');
      const n = c ? Number(kidText(c, 'DefaultValue')) : NaN;
      return Number.isFinite(n) && n > 0 ? n : 0;
    }
    /** A page no larger than the service sends (WFS CountDefault, ArcGIS maxRecordCount), so that paging does not stop early. */
    const pageSize = (max) => (Number(max) > 0 && Number(max) < PAGE ? Number(max) : PAGE);

    /** An ArcGIS error ({error: {code, message, details}}) as the service's message. */
    function arcgisError(data) {
      if (!(data && data.error)) return;
      const e = data.error;
      throw new Error(t('api.err.service', { message: [e.message].concat(Array.isArray(e.details) ? e.details : []).filter(Boolean).join(' ') || JSON.stringify(e) }));
    }
    /** The layers and tables of an ArcGIS service that answer a query: not group, raster or annotation layers. */
    const arcgisQueryable = (data) => (data && Array.isArray(data.layers) ? data.layers : []).concat(data && Array.isArray(data.tables) ? data.tables : [])
      .filter((l) => !(Array.isArray(l.subLayerIds) && l.subLayerIds.length) && (!l.type || /^(Feature Layer|Table)$/.test(l.type)));
    /** Run `fn` over `items`, `n` at a time, and keep the results in order. */
    async function pool(items, n, fn) {
      const out = new Array(items.length); let next = 0;
      const worker = async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i]); } };
      await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
      return out;
    }
    const ARCGIS_SKIP = /(^|\/)(Utilities|System)$/i;
    const ARCGIS_SERVICES = 100;
    /**
     * The layers of an ArcGIS services directory. Many catalogues keep their services in folders and list only the folders
     * at the root (Riksantikvaren, SYKE), or an Esri sample beside them (Skogsstyrelsen): the folders are read one and two
     * levels down. Each feature or map service is then read for its queryable layers (layer 0 is often a group layer, or
     * missing), the feature service where both exist. Services beyond the first hundred keep their first layer.
     * @param {string} root the directory's address @param {any} data its description @param {(url: string) => Promise<any>} get
     */
    async function arcgisDirectory(root, data, get) {
      const top = root.replace(/(\/rest\/services)\/.*$/i, '$1');
      const prefix = root.length > top.length ? root.slice(top.length + 1) : '';
      const rel = (name) => (prefix && name.startsWith(prefix + '/') ? name.slice(prefix.length + 1) : name);
      const found = new Map();
      const add = (d) => {
        for (const s of (d && Array.isArray(d.services) ? d.services : [])) {
          if (!/^(FeatureServer|MapServer)$/.test(s.type) || /(^|\/)SampleWorldCities$/.test(s.name)) continue;
          if (!found.has(s.name) || s.type === 'FeatureServer') found.set(s.name, s);
        }
      };
      add(data);
      const under = (parent, f) => (String(f).includes('/') || !parent ? String(f) : parent + '/' + f);
      let folders = (data && Array.isArray(data.folders) ? data.folders : []).map((f) => under(prefix, f));
      for (let depth = 0; depth < 2 && folders.length; depth++) {
        const open = folders.filter((f) => !ARCGIS_SKIP.test(f));
        const read = await pool(open, 6, (f) => get(top + '/' + f + '?f=pjson').catch(() => null));
        read.forEach(add);
        folders = read.flatMap((d, i) => (d && Array.isArray(d.folders) ? d.folders.map((f) => under(open[i], f)) : []));
      }
      const services = Array.from(found.values());
      const described = await pool(services.slice(0, ARCGIS_SERVICES), 6, (s) => get(top + '/' + s.name + '/' + s.type + '?f=pjson').catch(() => null));
      const short = (s) => String(s.name).split('/').pop();
      const list = [];
      services.forEach((s, i) => {
        const d = described[i];
        if (i >= ARCGIS_SERVICES) { list.push({ id: `${rel(s.name)}/${s.type}/0`, name: short(s), abstract: s.type, service: true }); return; }
        if (!d || d.error) return;
        for (const l of arcgisQueryable(d)) list.push({ id: `${rel(s.name)}/${s.type}/${l.id}`, name: `${short(s)}: ${l.name || l.id}`, abstract: l.geometryType ? String(l.geometryType).replace(/^esriGeometry/, '') : '', pageSize: pageSize(d.maxRecordCount) });
      });
      return list;
    }

    /** The service address without its query string (GetCapabilities links are often pasted whole). */
    function serviceUrl(input) {
      const s = String(input || '').trim();
      try { const u = new URL(s); u.search = ''; u.hash = ''; return cleanAddress(u.toString()); } catch (_e) { return cleanAddress(s.split('?')[0]); }
    }
    /** What a pasted address asks for, which the source writes itself (WFS; OGC API and STAC), and a key, which is never kept in the address. */
    const WFS_ASKED = /^(service|version|request|typenames?|outputformat|srsname|bbox|count|maxfeatures|startindex|resulttype|cql_filter|filter|propertyname|featureid|resourceid|sortby|namespaces|acceptversions|token|(api[-_]?)?key|access_token|password)$/i;
    const API_ASKED = /^(f|collections|limit|offset|startindex|page|next|bbox|bbox-crs|crs|datetime|filter|filter-lang|filter-crs|ids|sortby|properties|token|(api[-_]?)?key|access_token|password)$/i;
    /** An address without the parameters of its query that `asked` names; the others (MapServer's `map=`) go with every request. */
    function withoutAsked(input, asked) {
      const [path, query] = String(input || '').split(/\?([\s\S]*)/);
      return cleanAddress(path + '?' + String(query || '').split('&').filter((p) => !asked.test(p.split('=')[0])).join('&'));
    }
    /** An OGC API's address, without the page of it that was pasted (`pages`: its collections, a search). */
    const apiRoot = (input, pages) => withoutAsked(String(input || '').replace(pages, '$2'), API_ASKED);
    /**
     * Host and path of a service address as an id part and a label. One host often serves several services (GeoServer
     * workspaces, Geonorge's wfs.* paths), so the path tells them apart; a bare /geoserver/wfs or /ows adds nothing.
     */
    function serviceLabel(url) {
      let u = null;
      try { u = new URL(String(url)); } catch (_e) { return { id: String(url), label: String(url) }; }
      const path = u.pathname.replace(/\/+$/, '');
      const plain = path === '' || /^(\/geoserver)?\/(wfs|ows|wms)$/i.test(path) || /^\/arcgis\/rest\/services$/i.test(path);
      // Two services at one path (MapServer's `map=`) are told apart by their query.
      return { id: `${u.host}-${path}${u.search}`, label: plain ? u.host : u.host + path };
    }
    /** A pasted ArcGIS URL: the FeatureServer/MapServer root, also when a layer or /query was pasted. */
    function arcgisRoot(input) {
      const s = serviceUrl(input);
      const m = /^(.*\/(?:FeatureServer|MapServer))(?:\/\d+)?(?:\/query)?$/i.exec(s);
      return m ? m[1] : s;
    }

    /** @type {Array<any>} */
    const FAMILIES = [
      {
        id: 'wfs', name: 'WFS (OGC Web Feature Service)', docs: 'https://www.ogc.org/standards/wfs',
        fields: [{ name: 'baseUrl', type: 'url', required: true, placeholder: 'https://geodata.scb.se/geoserver/stat/wfs' }, { name: 'token', type: 'secret' }],
        auth: (v) => (v.token ? { type: 'bearer' } : { type: 'none' }),
        secrets: (v) => (v.token ? { token: v.token } : null),
        normalize: (v) => Object.assign({}, v, { baseUrl: withoutAsked(v.baseUrl, WFS_ASKED) }),
        // The capabilities decide the output format (GeoJSON as the server names it) and the page size (CountDefault); both
        // are kept in `v` for the endpoints and so saved with the source.
        async discover(v, connector, _get, onRequest) {
          const doc = xml(await getText(connector, joinAddress(v.baseUrl, '?service=WFS&request=GetCapabilities'), onRequest));
          const list = byLocal(doc, 'FeatureType').map((ft) => ({ id: kidText(ft, 'Name'), name: kidText(ft, 'Title') || kidText(ft, 'Name'), abstract: kidText(ft, 'Abstract'), crs: kidText(ft, 'DefaultCRS') || kidText(ft, 'DefaultSRS') || kidText(ft, 'SRS') }));
          if (!list.length) throw new Error(t('geodata.err.nolayers'));
          const formats = wfsFormats(doc);
          const json = jsonFormat(formats);
          const gml = json ? null : gmlFormat(formats);
          if (formats.length && !json && !gml) throw new Error(t('geodata.err.nojson', { formats: formats.slice(0, 6).join(', ') }));
          v.outputFormat = json || gml || 'application/json';
          v.pageSize = pageSize(wfsCountDefault(doc));
          return list.filter((e) => e.id);
        },
        endpoints(v, entities) {
          // GML: asked for in WGS 84 as a URN and read in its axis order. The box, typed in WGS 84, is always sent with its system: without
          // it GeoServer reads it in the layer's own (SWEREF 99 TM at MCF and SCB) and finds nothing (IB-20 d).
          const gml = isGml(v.outputFormat);
          const fixed = [P('service', { default: 'WFS', hidden: true }), P('version', { default: '2.0.0', hidden: true }), P('request', { default: 'GetFeature', hidden: true }), P('outputFormat', { default: v.outputFormat || 'application/json', hidden: true }), P('srsName', { default: gml ? GML_SRS : 'EPSG:4326', hidden: true })];
          const box = (/** @type {string} */ id = '') => Object.assign(bboxParam(), { type: 'bbox', bboxCrs: gml && AVE.test(id) ? GML_SRS : GML_BBOX_CRS });
          const common = (id = '') => [box(id), P('CQL_FILTER', { label: t('geodata.param.cql'), help: t('geodata.param.cql.help'), example: "kommunkod = '0180'" }), P('propertyName', { label: t('geodata.param.properties'), help: t('geodata.param.properties.help') })];
          const pagination = { type: 'offset', param: 'startIndex', sizeParam: 'count', size: v.pageSize || PAGE, totalPath: 'numberMatched', maxPages: 200 };
          // A GML answer whose geometries name no system is in the one asked for.
          const response = gml ? { format: 'gml', options: { srsName: GML_SRS } } : { format: 'geojson' };
          const ids = endpointIds('layer-', entities);
          const list = entities.map((e, i) => ({ id: ids[i], name: e.name, description: e.abstract || '', method: 'GET', path: '', params: fixed.concat([P('typeNames', { default: e.id, hidden: true })], common(e.id)), pagination, response, dataset: { name: e.name }, ...(e.crs ? { nativeCrs: e.crs } : {}) }));
          list.push({ id: 'layer', name: t('geodata.generic.layer'), method: 'GET', path: '', params: fixed.concat([P('typeNames', { required: true, label: t('geodata.param.layer') })], common((entities[0] || {}).id)), pagination, response, dataset: { name: '{typeNames}' } });
          return list;
        },
      },
      {
        id: 'ogcapi', name: 'OGC API Features', docs: 'https://ogcapi.ogc.org/features/',
        fields: [{ name: 'baseUrl', type: 'url', required: true, placeholder: 'https://api.lantmateriet.se/distribution/geodatakatalog/sokning/v1/detaljplan/v2' }, { name: 'token', type: 'secret' }],
        auth: (v) => (v.token ? { type: 'bearer' } : { type: 'none' }),
        secrets: (v) => (v.token ? { token: v.token } : null),
        normalize: (v) => Object.assign({}, v, { baseUrl: apiRoot(v.baseUrl, /\/collections(\/[^?]*)?(\?.*)?$/i) }),
        async discover(v, connector, get) {
          // A CDE project's geodata (Dataregium): the form follows the server, and each layer has its versions.
          if (connector && connector.family && connector.family.cde) v.cde = true;
          let data;
          try { data = await get(joinAddress(v.baseUrl, '/collections?f=json')); }
          catch (err) {
            // A strict server refuses the format parameter (Lantmäteriet's NGP: 400 "Unsupported query parameters: f"): ask with the
            // Accept header alone, and leave f out of the layers' requests too (endpoints reads v.noFormatParam).
            if (!(err && err.status === 400 && /\bf\b/.test(String(err.detail || err.message || '')))) throw err;
            data = await get(joinAddress(v.baseUrl, '/collections'));
            v.noFormatParam = true;
          }
          const list = (data && Array.isArray(data.collections) ? data.collections : []).map((c) => Object.assign({ id: c.id, name: c.title || c.id, abstract: c.description || '' }, asksCrs84(c, data) ? { crs84: true } : {}));
          if (!list.length) throw new Error(t('geodata.err.nolayers'));
          return v.cde ? cdeDetails(v, data, list, get) : list;
        },
        endpoints(v, entities) {
          const format = v.noFormatParam ? [] : [P('f', { default: 'json', hidden: true })];
          const datetime = () => P('datetime', { label: t('geodata.param.datetime'), help: t('geodata.param.datetime.help'), example: '2024-01-01T00:00:00Z/..' });
          const filter = () => P('filter', { label: t('geodata.param.filter'), help: t('geodata.param.filter.help') });
          // A CDE project's layer: the datetime field only when its extent has a time, the filter only when the server conforms to
          // Basic CQL2, and a choice of version when it has more than one (kept on every page).
          const common = (e) => format.concat([P('limit', { type: 'number', default: PAGE, hidden: true }), bboxParam()],
            !v.cde || (e && e.geo && e.geo.time) ? [datetime()] : [], !v.cde || v.filter ? [filter()] : [], v.cde ? versionParam(e) : []);
          const pagination = Object.assign({ type: 'link-rel', path: 'links', rel: 'next', maxPages: 200 }, v.cde ? { keep: ['version'] } : {});
          // Without f the answer's form comes from the Accept header.
          const accept = v.noFormatParam ? { headers: { Accept: 'application/geo+json, application/json;q=0.9' } } : {};
          const ids = endpointIds('collection-', entities);
          // A collection stored in another system that offers CRS84 (Lantmäteriet's NGP, in SWEREF 99 TM unless asked) is asked for
          // CRS84 and given the box in it, so that the answer is in WGS 84 like the others (OGC API Features part 2).
          const crs84 = () => [P('crs', { default: CRS84, hidden: true }), P('bbox-crs', { default: CRS84, hidden: true })];
          const list = entities.map((e, i) => Object.assign({ id: ids[i], name: e.name, description: cdeNote(e), method: 'GET', path: '/collections/' + encodeURIComponent(e.id) + '/items', params: common(e).concat(e.crs84 ? crs84() : []), pagination, response: { format: 'geojson' }, dataset: { name: e.name } }, e.geo ? { geo: e.geo } : {}, accept));
          list.push(Object.assign({ id: 'collection', name: t('geodata.generic.collection'), method: 'GET', path: '/collections/{collection}/items', params: [{ name: 'collection', in: 'path', type: 'string', required: true, label: t('geodata.param.collection') }].concat(common(null)), pagination, response: { format: 'geojson' }, dataset: { name: '{collection}' } }, accept));
          return list;
        },
      },
      {
        // A STAC API: its collections as layers, each searched with /search (the item search every STAC API has, also where the
        // collections are no OGC API Features), by area and time, a page at a time through the answer's next link.
        id: 'stac', name: 'STAC (SpatioTemporal Asset Catalog)', docs: 'https://stacspec.org/',
        fields: [{ name: 'baseUrl', type: 'url', required: true, placeholder: 'https://earth-search.aws.element84.com/v1' }, { name: 'token', type: 'secret' }],
        auth: (v) => (v.token ? { type: 'bearer' } : { type: 'none' }),
        secrets: (v) => (v.token ? { token: v.token } : null),
        normalize: (v) => Object.assign({}, v, { baseUrl: apiRoot(v.baseUrl, /\/(?:collections|search)(\/[^?]*)?(\?.*)?$/i) }),
        async discover(v, connector, get) {
          const data = await get(joinAddress(v.baseUrl, '/collections'));
          const list = (data && Array.isArray(data.collections) ? data.collections : []).filter((c) => c && c.id).map((c) => ({ id: String(c.id), name: String(c.title || c.id), abstract: String(c.description || '').slice(0, 500) }));
          if (!list.length) throw new Error(t('geodata.err.nolayers'));
          return list;
        },
        endpoints(v, entities) {
          const datetime = () => P('datetime', { label: t('geodata.param.datetime'), help: t('geodata.param.datetime.help'), example: '2024-06-01T00:00:00Z/2024-08-31T23:59:59Z' });
          const common = () => [P('limit', { type: 'number', default: 100, hidden: true }), bboxParam(), datetime()];
          const pagination = { type: 'link-rel', path: 'links', rel: 'next', maxPages: 50 };
          const ids = endpointIds('collection-', entities);
          const list = entities.map((e, i) => ({ id: ids[i], name: e.name, description: e.abstract || '', method: 'GET', path: '/search', params: [P('collections', { default: e.id, hidden: true })].concat(common()), pagination, response: { format: 'geojson' }, dataset: { name: e.name } }));
          list.push({ id: 'collection', name: t('geodata.generic.collection'), method: 'GET', path: '/search', params: [P('collections', { required: true, label: t('geodata.param.collection') })].concat(common()), pagination, response: { format: 'geojson' }, dataset: { name: '{collections}' } });
          return list;
        },
      },
      {
        id: 'arcgis', name: 'ArcGIS REST (FeatureServer, MapServer)', docs: 'https://developers.arcgis.com/rest/services-reference/enterprise/query-feature-service-layer/',
        fields: [{ name: 'baseUrl', type: 'url', required: true, placeholder: 'https://server.exempel.se/arcgis/rest/services/Mapp/Tjanst/FeatureServer' }, { name: 'token', type: 'secret' }],
        auth: (v) => (v.token ? { type: 'apiKey', in: 'query', name: 'token' } : { type: 'none' }),
        secrets: (v) => (v.token ? { apiKey: v.token } : null),
        normalize: (v) => Object.assign({}, v, { baseUrl: arcgisRoot(v.baseUrl) }),
        async discover(v, connector, get) {
          const root = arcgisRoot(v.baseUrl);
          const data = await get(root + '?f=pjson');
          arcgisError(data);
          if (/\/(FeatureServer|MapServer)$/i.test(root) || (data && Array.isArray(data.layers))) {
            const layers = arcgisQueryable(data);
            if (!layers.length) throw new Error(t('geodata.err.nolayers'));
            const size = pageSize(data && data.maxRecordCount);
            return layers.map((l) => ({ id: String(l.id), name: l.name || String(l.id), abstract: l.geometryType ? String(l.geometryType).replace(/^esriGeometry/, '') : '', pageSize: size }));
          }
          const list = await arcgisDirectory(root, data, get);
          if (!list.length) throw new Error(t('geodata.err.nolayers'));
          return list;
        },
        endpoints(v, entities) {
          const common = (size) => [P('where', { label: t('geodata.param.where'), default: '1=1', help: t('geodata.param.where.help') }), P('outFields', { default: '*', hidden: true }), P('outSR', { default: '4326', hidden: true }), P('f', { default: 'geojson', hidden: true }), P('returnGeometry', { default: 'true', hidden: true }), P('resultRecordCount', { type: 'number', default: size, hidden: true }),
            P('geometry', { label: t('geodata.param.bbox'), help: t('geodata.param.bbox.help'), example: '17.5,59.2,18.5,59.5' }), P('geometryType', { default: 'esriGeometryEnvelope', hidden: true }), P('inSR', { default: '4326', hidden: true })];
          // A page too heavy for the server (large polygons: 500 at a thousand features) is asked for again smaller.
          const pagination = (size) => ({ type: 'offset', param: 'resultOffset', sizeParam: 'resultRecordCount', size, maxPages: 200, shrink: true });
          // An answer that is an ArcGIS error ({error: {message, details}}) is reported, not read as an empty layer.
          const response = { format: 'geojson', errorPath: 'error' };
          const ids = endpointIds('layer-', entities);
          const list = entities.map((e, i) => ({ id: ids[i], name: e.name, description: e.abstract || '', method: 'GET', path: '/' + e.id + '/query', params: common(e.pageSize || PAGE), pagination: pagination(e.pageSize || PAGE), response, dataset: { name: e.name } }));
          // In a directory the layer is a path (Mapp/Tjanst/MapServer/3), so its slashes are kept.
          list.push({ id: 'layer', name: t('geodata.generic.layer'), method: 'GET', path: '/{layer}/query', params: [{ name: 'layer', in: 'path', type: 'string', required: true, raw: true, label: t('geodata.param.layerid'), default: '0' }].concat(common(PAGE)), pagination: pagination(PAGE), response, dataset: { name: t('geodata.generic.layer') + ' {layer}' } });
          return list;
        },
      },
    ];
    const byId = (id) => FAMILIES.find((f) => f.id === id) || null;

    /** Family id from a catalogue link's protocol or URL, or null when the service is not a data service. */
    function familyForLink(protocol, url) {
      const p = String(protocol || '').toUpperCase(); const u = String(url || '');
      if (/STAC/.test(p) || /\/stac(\/|$|-)/i.test(u)) return 'stac';
      if (/API-FEATURES|OGC:API|OAPIF/.test(p) || /\/collections(\/|$)/i.test(u)) return 'ogcapi';
      if (/WFS/.test(p) || /service=WFS/i.test(u)) return 'wfs';
      if (/ESRI|ARCGIS/.test(p) || /\/(FeatureServer|MapServer)(\/|$|\?)/i.test(u)) return 'arcgis';
      if (/WMS|WMTS/.test(p) || /service=WMS/i.test(u)) return 'wms';
      return null;
    }

    /**
     * Build, discover and save a geodata connector (same contract as api/families/databases.createConnector).
     * @param {string} familyId @param {Record<string, string>} values
     * @param {{discover?: boolean, keep?: boolean, perHost?: boolean, authFrom?: any, cde?: {connectorId: string, projectId: string, projectName?: string, host?: string}}} [options]
     *   perHost: the address came from content (a catalogue post), so every request of the source asks consent for its host; cde: the
     *   project's geodata on an OpenCDE source (api/families/opencde-geo), which signs in through that source
     */
    async function createConnector(familyId, values, options = {}) {
      const fam = byId(familyId);
      if (!fam) throw new Error('unknown family ' + familyId);
      let v = {};
      for (const [k, val] of Object.entries(values || {})) v[k] = typeof val === 'string' ? val.trim() : val;
      if (v.baseUrl) v.baseUrl = cleanAddress(v.baseUrl);
      for (const f of fam.fields) {
        if (f.required && !v[f.name]) throw new Error(t('families.err.required', { field: t('families.field.' + f.name) }));
        if (v[f.name] && f.type === 'url' && !/^(https?|dataspatium-asset):\/\//i.test(v[f.name])) throw new Error(t('families.err.url', { field: t('families.field.' + f.name) }));
      }
      if (fam.normalize) v = fam.normalize(v);
      const connector = databases.build(fam, v);
      // Id and name from host and path (the same service added twice replaces itself); the family marks the connector
      // for the layer browser in Inhämta and for refresh().
      const where = serviceLabel(v.baseUrl);
      connector.id = slug(`${fam.id}-${where.id}`);
      if (!String(v.name || '').trim()) connector.name = `${where.label} (${t('geodata.badge.' + fam.id)})`;
      connector.family = { type: 'geodata', kind: fam.id };
      if (options.perHost) connector.perHost = true;
      // A CDE project's geodata signs in through its OpenCDE source: that source's token, only for its server (api/auth).
      if (options.cde) {
        // One source per server and project: the project's whole id, which a cut at 60 characters could lose.
        connector.id = fullSlug(`ogcapi-${hostOf(v.baseUrl)}-${options.cde.projectId}`);
        connector.family.cde = Object.assign({}, options.cde);
        connector.auth = { type: 'oauth2_pkce', via: String(options.cde.connectorId) };
        connector.level = 2;
      }
      const creds = fam.secrets ? fam.secrets(v) : null;
      const heldBefore = secrets.get(connector.id);
      if (creds) secrets.set(connector.id, creds);
      // A service that logs in like another source (NGP's other datasets like its detailed plans) takes that source's login, and
      // the keys already given there for this session, so that one consumer key serves all of them.
      if (options.authFrom) {
        connector.auth = JSON.parse(JSON.stringify(options.authFrom.auth || { type: 'none' }));
        if (!creds && secrets.has(options.authFrom.id)) secrets.set(connector.id, secrets.get(options.authFrom.id));
      }
      let entities = []; let discoveryError = null; const requests = /** @type {any[]} */ ([]); const told = (r) => requests.push(r);
      if (fam.discover && options.discover !== false) {
        try { entities = (await fam.discover(v, connector, (url, headers) => databases.getJson(connector, url, headers, undefined, told), told)) || []; }
        catch (err) { discoveryError = (err && err.message) || String(err); }
      }
      // `keep: false`: a service that did not answer is not saved, so that the form asks first; the keys go back to what they were.
      if (discoveryError && options.keep === false) {
        databases.keepAdded(connector.id, requests);
        if (creds) { if (heldBefore) secrets.set(connector.id, heldBefore); else if (!(await secrets.isPersisted(connector.id))) await secrets.forget(connector.id); }
        return { connector: null, entities, discoveryError };
      }
      connector.endpoints = fam.endpoints(v, entities);
      const errors = schema.validate(connector);
      if (errors.length) throw new Error(errors.join('; '));
      const saved = await connectors.save(connector); databases.keepAdded(saved.id, requests);
      return { connector: saved, entities, discoveryError };
    }

    /** The layer endpoints of a geodata connector (the generic one excluded). */
    const layerEndpoints = (connector) => (connector.endpoints || []).filter((e) => /^(layer|collection)-/.test(String(e.id)));
    /** The generic endpoint (any layer or collection by name), or null. */
    const genericEndpoint = (connector) => (connector.endpoints || []).find((e) => e.id === 'layer' || e.id === 'collection') || null;

    /**
     * Read the layers of a saved geodata connector again (presets ship without layers) and rewrite its endpoints; the
     * connector is saved as the user's copy. Returns the entities found; throws when the service cannot be read.
     * @param {any} connector a connector with `family: {type: 'geodata', kind}` @param {{onRequest?: (request: any) => void}} [options] onRequest: told of each request
     */
    async function refresh(connector, options = {}) {
      const kind = connector.family && connector.family.kind;
      const fam = byId(kind);
      if (!fam) throw new Error('not a geodata connector: ' + connector.id);
      const v = fam.normalize ? fam.normalize({ baseUrl: connector.baseUrl }) : { baseUrl: connector.baseUrl };
      const entities = (await fam.discover(v, connector, (url, headers) => databases.getJson(connector, url, headers, undefined, options.onRequest), options.onRequest)) || [];
      connector.endpoints = fam.endpoints(v, entities);
      const errors = schema.validate(connector);
      if (errors.length) throw new Error(errors.join('; '));
      const saved = await connectors.save(connector);
      return { connector: saved, entities };
    }

    return { FAMILIES, byId, createConnector, refresh, layerEndpoints, genericEndpoint, familyForLink, serviceUrl, arcgisRoot, getText, jsonFormat, gmlFormat, hasFilter, hasTime, versionLinks };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Response parsers: turn an API response body into {columns, rows}. Formats: json (records at a path,
 * optionally exploding a nested array), jsonstat, sdmx (SDMX-JSON 1.0 and 2.0), csv, geojson, gml (a WFS answer in GML, read by
 * io/importers/gml and converted to WGS 84), xml (repeated element), entryscape
 * (Sveriges dataportal search), shapefile (a ZIP, in the system `options.crs` names) and text. Post-processing shared by all formats: constants from the
 * root document, rename, convert (epoch timestamps) and drop.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/parsers', ['io/importers/json', 'io/importers/csv', 'io/importers/gml', 'api/jsonstat', 'api/sdmx', 'data/types', 'data/geo', 'api/http'], (jsonImp, csv, gml, jsonstat, sdmx, types, geo, http) => {
    function resolvePath(data, path) {
      if (!path) return data;
      // A key that itself contains dots (OData's "@odata.nextLink") is tried whole before the path is split.
      if (data && typeof data === 'object' && Object.prototype.hasOwnProperty.call(data, path)) return data[path];
      let node = data;
      for (const part of String(path).split('.').filter(Boolean)) {
        if (node === null || node === undefined) return undefined;
        node = node[part];
      }
      return node;
    }

    function omit(obj, key) { const out = {}; for (const [k, v] of Object.entries(obj)) if (k !== key) out[k] = v; return out; }

    /** Records with a nested array exploded into one record per item. */
    function explode(records, key) {
      const out = [];
      for (const r of records) {
        const items = r && typeof r === 'object' ? r[key] : null;
        if (Array.isArray(items) && items.length) for (const it of items) out.push(Object.assign(omit(r, key), it && typeof it === 'object' && !Array.isArray(it) ? it : { [key]: it }));
        else out.push(omit(r || {}, key));
      }
      return out;
    }

    function jsonRecords(data, spec) {
      let records = spec.path ? resolvePath(data, spec.path) : jsonImp.toRecords(data, '');
      if (records && !Array.isArray(records) && typeof records === 'object') records = jsonImp.toRecords(records, '');
      if (!Array.isArray(records)) records = records === undefined || records === null ? [] : [records];
      if (spec.explode) records = explode(records, spec.explode);
      if (spec.lift) records = lift(records, spec.lift);
      if (spec.geometry) records = geometryRecords(records, spec.geometry);
      if (spec.nested === 'json') records = nestedAsJson(records);
      return records;
    }
    /** Documents with their nested objects and lists as JSON text, one column each (ArangoDB, SurrealDB). */
    function nestedAsJson(records) {
      return records.map((r) => {
        if (!r || typeof r !== 'object' || Array.isArray(r)) return r;
        const out = {};
        for (const [k, v] of Object.entries(r)) out[k] = v && typeof v === 'object' ? JSON.stringify(v) : v;
        return out;
      });
    }
    /**
     * SurrealDB's answer to /sql: one entry per statement ({time, status, result}). The last statement's result is the table, and a
     * statement that failed is the service's error (its text in `result`, or `detail` in older servers).
     */
    function surrealRecords(data) {
      const list = Array.isArray(data) ? data : [data];
      const failed = list.find((s) => s && typeof s === 'object' && s.status && s.status !== 'OK');
      if (failed) throw new Error(D.t('api.err.service', { message: String(failed.result !== undefined && failed.result !== null ? failed.result : failed.detail || failed.status) }));
      const last = list[list.length - 1];
      const result = last && typeof last === 'object' && 'result' in last ? last.result : last;
      return Array.isArray(result) ? result : (result === null || result === undefined ? [] : [result]);
    }

    /**
     * Records with their geometry as WKT (or GeoJSON) at `path`, in `crs` (NVDB: "Geometry.WKT-SWEREF99TM-3D" in EPSG:3006),
     * get the columns the geojson format gives, geometri_typ and geometri in WGS 84, so that the dataset opens as a map. The
     * object the path starts in is dropped. A system the app cannot convert gives no geometry rather than a wrong place.
     * @param {any[]} records @param {{path: string, crs?: string}} spec
     */
    function geometryRecords(records, spec) {
      const top = String(spec.path || '').split('.')[0];
      return records.map((r) => {
        if (!r || typeof r !== 'object') return r;
        const raw = resolvePath(r, spec.path);
        let g = raw === undefined || raw === null ? null : geo.parseGeometry(raw);
        if (g && spec.crs) g = geo.toWgs84(g, spec.crs);
        const rec = omit(r, top);
        rec.geometri_typ = g ? g.type : null;
        rec.geometri = g ? JSON.stringify(g) : null;
        return rec;
      });
    }

    function geojsonRecords(data, options = {}) {
      const features = data && Array.isArray(data.features) ? data.features : (Array.isArray(data) ? data : (data && data.type === 'Feature' ? [data] : []));
      const keepGeometry = options.geometry !== false && options.geometry !== 'false';
      return features.map((f) => {
        const rec = Object.assign({}, f.id !== undefined ? { id: f.id } : {}, f.properties || {});
        if (f.bbox) rec.bbox = JSON.stringify(f.bbox);
        if (f.assets) for (const [k, a] of Object.entries(f.assets)) rec['asset_' + k] = a && a.href ? a.href : JSON.stringify(a);
        if (keepGeometry) { rec.geometri_typ = f.geometry ? f.geometry.type : null; rec.geometri = f.geometry ? JSON.stringify(f.geometry) : null; }
        else if (f.geometry && f.geometry.type === 'Point' && Array.isArray(f.geometry.coordinates)) { rec.longitud = f.geometry.coordinates[0]; rec.latitud = f.geometry.coordinates[1]; }
        return rec;
      });
    }

    function xmlRecords(text, spec) {
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      const error = doc.querySelector('parsererror');
      if (error) throw new Error(D.t('api.err.xml'));
      const tag = spec.recordTag || '';
      const nodes = tag ? Array.from(doc.getElementsByTagNameNS('*', tag)) : Array.from(doc.documentElement.children);
      const flattenEl = (el, prefix, out) => {
        for (const a of Array.from(el.attributes || [])) out[(prefix ? prefix + '.' : '') + '@' + a.name] = a.value;
        const kids = Array.from(el.children);
        if (!kids.length) { out[prefix || el.localName] = el.textContent; return out; }
        for (const k of kids) flattenEl(k, (prefix ? prefix + '.' : '') + k.localName, out);
        return out;
      };
      return nodes.map((n) => flattenEl(n, '', {}));
    }

    const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
    const DCAT = 'http://www.w3.org/ns/dcat#';
    const DCT = 'http://purl.org/dc/terms/';
    const FOAF = 'http://xmlns.com/foaf/0.1/';
    function literal(objs, lang) {
      if (!Array.isArray(objs) || !objs.length) return null;
      const byLang = lang ? objs.find((o) => o.lang === lang) : null;
      return (byLang || objs.find((o) => o.type === 'literal') || objs[0]).value;
    }
    /** Sveriges dataportal (EntryScape search): one row per dataset with title, publisher, formats, links. */
    function entryscapeRecords(data) {
      const children = (data && data.resource && data.resource.children) || [];
      return children.map((child) => {
        const graph = child.metadata || {};
        // The dataset node; a search without a type filter may return distributions, so fall back to any titled node.
        const [subject, preds] = Object.entries(graph).find(([, p]) => (p[RDF_TYPE] || []).some((o) => o.value === DCAT + 'Dataset'))
          || Object.entries(graph).find(([, p]) => p[DCT + 'title']) || [null, {}];
        const nameOf = (uri) => { const node = graph[uri]; return node ? literal(node[FOAF + 'name'], 'sv') : null; };
        const publisherUri = preds[DCT + 'publisher'] && preds[DCT + 'publisher'][0] ? preds[DCT + 'publisher'][0].value : null;
        const dists = (preds[DCAT + 'distribution'] || []).map((o) => graph[o.value] || {});
        const formats = Array.from(new Set(dists.map((d) => literal(d[DCT + 'format']) || literal(d[DCAT + 'mediaType'])).filter(Boolean)));
        const download = dists.map((d) => (d[DCAT + 'downloadURL'] && d[DCAT + 'downloadURL'][0]) || (d[DCAT + 'accessURL'] && d[DCAT + 'accessURL'][0])).filter(Boolean).map((o) => o.value)[0] || null;
        return {
          titel: literal(preds[DCT + 'title'], 'sv'),
          utgivare: publisherUri ? (nameOf(publisherUri) || publisherUri) : null,
          beskrivning: (literal(preds[DCT + 'description'], 'sv') || '').slice(0, 500) || null,
          nyckelord: (preds[DCAT + 'keyword'] || []).map((o) => o.value).join(', ') || null,
          format: formats.join(', ') || null,
          distributioner: dists.length,
          nedladdning: download,
          licens: preds[DCT + 'license'] && preds[DCT + 'license'][0] ? preds[DCT + 'license'][0].value : null,
          uppdaterad: literal(preds[DCT + 'modified']) || literal(preds[DCT + 'issued']) || null,
          sida: child.contextId && child.entryId ? `https://www.dataportal.se/datasets/${child.contextId}_${child.entryId}` : null,
          identifierare: subject,
        };
      });
    }

    function epochToIso(v, unit) {
      if (v === null || v === undefined || v === '') return null;
      const n = Number(v);
      if (!Number.isFinite(n)) return v;
      return types.parseDateTime(new Date(unit === 'epoch-s' ? n * 1000 : n));
    }

    /** Apply constants, rename, convert and drop to a table in place. */
    /** A table of the records that `omit` ({field, prefix}) does not leave out; `meta.read` is how many there were, for the paging. */
    function tabulateRest(records, omitted) {
      if (!omitted) return jsonImp.tabulate(records);
      const rest = records.filter((r) => !(r && String(r[omitted.field]).startsWith(omitted.prefix)));
      return Object.assign(jsonImp.tabulate(rest), { meta: { read: records.length } });
    }
    /** Records with the fields of a nested object merged into the record (CouchDB doc, Elasticsearch _source, Airtable fields). */
    function lift(records, key) {
      return records.map((r) => {
        const inner = r && typeof r === 'object' ? r[key] : null;
        return inner && typeof inner === 'object' && !Array.isArray(inner) ? Object.assign(omit(r, key), inner) : omit(r || {}, key);
      });
    }
    /** The first list under `data` in a GraphQL response (directly, or a connection's nodes/edges/items), as a path. */
    function graphqlPath(data) {
      const root = data && data.data;
      if (!root || typeof root !== 'object') return 'data';
      for (const [k, v] of Object.entries(root)) {
        if (Array.isArray(v)) return 'data.' + k;
        if (v && typeof v === 'object') for (const sub of ['nodes', 'edges', 'items']) if (Array.isArray(v[sub])) return 'data.' + k + '.' + sub;
      }
      return 'data';
    }
    /** SPARQL JSON results: one column per variable, the plain values (URIs and literals as text). */
    function sparqlTable(data) {
      const vars = data && data.head && Array.isArray(data.head.vars) ? data.head.vars : [];
      const bindings = data && data.results && Array.isArray(data.results.bindings) ? data.results.bindings : [];
      return { columns: vars.slice(), rows: bindings.map((b) => vars.map((v) => (b && b[v] && b[v].value !== undefined ? b[v].value : null))) };
    }
    /** One CSV line (RFC 4180 quoting, comma) to cells. */
    function csvLine(line) {
      const out = []; let cur = ''; let quoted = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (quoted) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else quoted = false; } else cur += ch; }
        else if (ch === '"') quoted = true;
        else if (ch === ',') { out.push(cur); cur = ''; }
        else cur += ch;
      }
      out.push(cur);
      return out;
    }
    /** InfluxDB annotated CSV: annotation lines (#...) dropped, each table's header read, the leading annotation column removed, all tables stacked. */
    function influxTable(text) {
      const records = []; let header = null;
      for (const raw of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
        if (!raw.trim()) { header = null; continue; }
        if (raw.startsWith('#')) continue;
        const cells = csvLine(raw);
        if (!header) { header = cells; continue; }
        const rec = {};
        header.forEach((name, i) => { if (name !== '') rec[name] = cells[i] === undefined || cells[i] === '' ? null : cells[i]; });
        records.push(rec);
      }
      return jsonImp.tabulate(records);
    }

    function postProcess(table, spec, root) {
      if (spec.constants) {
        const names = Object.keys(spec.constants);
        const values = names.map((n) => { const v = resolvePath(root, spec.constants[n]); return v && typeof v === 'object' ? JSON.stringify(v) : (v === undefined ? null : v); });
        table.columns = names.concat(table.columns);
        table.rows = table.rows.map((r) => values.concat(r));
      }
      if (spec.convert) {
        for (const [col, how] of Object.entries(spec.convert)) {
          const i = table.columns.indexOf(col);
          if (i < 0) continue;
          for (const r of table.rows) r[i] = how === 'epoch-ms' || how === 'epoch-s' ? epochToIso(r[i], how) : (how === 'number' ? types.parseNumber(String(r[i]), 'point') : r[i]);
        }
      }
      if (spec.rename) table.columns = table.columns.map((c) => (spec.rename[c] !== undefined ? spec.rename[c] : c));
      if (spec.drop && spec.drop.length) {
        const keep = table.columns.map((c, i) => (spec.drop.includes(c) ? -1 : i)).filter((i) => i >= 0);
        table.columns = keep.map((i) => table.columns[i]);
        table.rows = table.rows.map((r) => keep.map((i) => r[i]));
      }
      return table;
    }

    /** A service that reports errors inside an answer it otherwise sends as data (Trafikverket: RESPONSE.RESULT.0.ERROR.MESSAGE). */
    function serviceError(data, spec) {
      if (!spec.errorPath) return;
      const e = resolvePath(data, spec.errorPath);
      // An ArcGIS error ({code, message, details}) reads as its message and details; other objects as JSON.
      const text = e && typeof e === 'object' ? (typeof e.message === 'string' ? [e.message].concat(Array.isArray(e.details) ? e.details : []).filter(Boolean).join(' ') : JSON.stringify(e)) : String(e);
      if (e !== undefined && e !== null && e !== '') throw new Error(D.t('api.err.service', { message: text }));
    }

    /**
     * A shapefile in a ZIP as the geojson format's columns, its shapes in WGS 84. The system is the endpoint's (`crs`): a .prj names
     * it in words, and a wrong guess would put the shapes in the wrong place. Without it only degrees are taken as they are.
     * @param {ArrayBuffer} bytes @param {{crs?: string, layer?: string}} options
     */
    async function shapefileTable(bytes, options) {
      await D.ensure(['import']);
      const read = await D.require('io/importers/shapefile').parse(new File([bytes], 'svar.zip'), { layer: options.layer });
      const n = read.columns.length - 2;
      const degrees = (/** @type {any} */ c) => (typeof c[0] === 'number' ? Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90 : c.every(degrees));
      const rows = read.rows.map((r) => {
        if (!options.crs && r[n + 1] && !degrees(JSON.parse(r[n + 1]).coordinates || [])) throw new Error(D.t('api.err.shapefile.crs', { crs: read.meta.crs || '–' }));
        const g = r[n + 1] ? geo.toWgs84(JSON.parse(r[n + 1]), options.crs || 'EPSG:4326') : null;
        return r.slice(0, n).concat([g ? g.type : null, g ? JSON.stringify(g) : null]);
      });
      return { columns: read.columns.slice(0, n).concat(['geometri_typ', 'geometri']), rows, types: Object.fromEntries(read.columns.slice(0, n).map((c, i) => [c, read.meta.declaredTypes[i]])) };
    }

    /**
     * Parse a response body.
     * @param {any} text the body as text, or an ArrayBuffer for a shapefile
     * @param {{format?: string, path?: string, explode?: string, geometry?: {path: string, crs?: string}, errorPath?: string, constants?: any, rename?: any, convert?: any, drop?: string[], recordTag?: string, options?: any}} [spec]
     * @param {{options?: Record<string, any>}} [ctx] runtime options (from params with in: "option")
     * @returns {Promise<{columns: string[], rows: any[][], data: any, types?: Record<string, string>, meta?: any}>}
     */
    async function parse(text, spec = {}, ctx = {}) {
      const format = spec.format || 'json';
      const options = Object.assign({}, spec.options || {}, ctx.options || {});
      let data = null;
      let table;
      // An OGC exception report (a WFS that refuses the output format, a disabled service) is the service's error, not data.
      if (format !== 'text' && format !== 'shapefile' && /^\s*</.test(String(text || ''))) { const ows = http.owsError(text); if (ows) throw ows; }
      const parseJson = () => { try { return jsonImp.parseJsonText(text); } catch (err) { throw new Error(D.t('api.err.json', { text: String(text || '').slice(0, 120) })); } };
      if (format === 'json') { data = parseJson(); serviceError(data, spec); table = tabulateRest(jsonRecords(data, spec), spec.omit); }
      else if (format === 'jsonstat') { data = parseJson(); const t = jsonstat.toTable(data, options); table = { columns: t.columns, rows: t.rows, types: t.types, meta: t.meta }; }
      else if (format === 'sdmx') { data = parseJson(); const t = sdmx.toTable(data, options); table = { columns: t.columns, rows: t.rows, types: t.types, meta: t.meta }; }
      else if (format === 'geojson') { data = parseJson(); serviceError(data, spec); table = jsonImp.tabulate(geojsonRecords(spec.path ? resolvePath(data, spec.path) : data, options)); }
      else if (format === 'shapefile') table = await shapefileTable(text, options);
      else if (format === 'csv') {
        let body = text;
        for (const mark of [].concat(options.skipUntil || [])) { const i = body.indexOf(mark); if (i > 0) { body = body.slice(i); break; } }
        const parsed = await csv.parseText(body, { delimiter: options.delimiter || 'auto', header: options.header === undefined ? true : options.header, decimal: options.decimal });
        table = { columns: parsed.columns, rows: parsed.rows };
      }
      else if (format === 'gml') {
        // WFS's numberMatched (a number, or "unknown" as deegree says) is where offset paging looks for the total.
        const got = await gml.read(text, { srsName: options.srsName });
        data = { numberMatched: got.numberMatched === null ? undefined : got.numberMatched, numberReturned: got.numberReturned === null ? undefined : got.numberReturned };
        table = jsonImp.tabulate(gml.records(got.features, { wgs84: true }));
      }
      else if (format === 'xml') { table = jsonImp.tabulate(xmlRecords(text, spec)); }
      else if (format === 'graphql') {
        data = parseJson();
        if (data && Array.isArray(data.errors) && data.errors.length) throw new Error(D.t('api.err.graphql', { message: data.errors.map((e) => e && e.message).filter(Boolean).join('; ') }));
        table = jsonImp.tabulate(jsonRecords(data, Object.assign({}, spec, { path: spec.path || graphqlPath(data) })));
      }
      else if (format === 'sparql') { data = parseJson(); table = sparqlTable(data); }
      else if (format === 'influx-csv') { table = influxTable(text); }
      else if (format === 'surrealdb') { data = parseJson(); table = jsonImp.tabulate(nestedAsJson(surrealRecords(data))); }
      else if (format === 'entryscape') { data = parseJson(); table = jsonImp.tabulate(entryscapeRecords(data)); table.meta = { total: data.results }; }
      else if (format === 'geonetwork') { data = parseJson(); table = jsonImp.tabulate(geonetworkRecords(data)); table.meta = { total: data && data.hits && data.hits.total ? (typeof data.hits.total === 'object' ? data.hits.total.value : data.hits.total) : undefined }; }
      else { table = { columns: ['text'], rows: [[text]] }; }
      postProcess(table, spec, data);
      return Object.assign({ data, types: {}, meta: {} }, table);
    }

    /** Hosts whose services need a key: Lantmäteriet's API platform (STAC, the national geodata platform). */
    const KEY_HOSTS = /(^|\.)api\.lantmateriet\.se$/i;
    /** Access constraints that say there are none ("Ingen begränsning", INSPIRE noLimitations, "inga tillämpliga villkor"). */
    const OPEN_ACCESS = /^(ingen|inga)\b|no ?limitations|inga tillämpliga|no conditions/i;
    /**
     * Access constraints that need a key, a permit or an agreement: "kräver tillstånd", "Licens för användning av resurs krävs",
     * an agreement or secrecy, INSPIRE's limitations under article 13; "Du har tillstånd att dela" (CC BY) is no constraint.
     */
    const CLOSED_ACCESS = /(licens|tillstånd|avtal|inloggning|nyckel|registrering)[^.;]{0,40}krävs|kräver[^.;]{0,30}(licens|tillstånd|avtal|inloggning|nyckel)|användaravtal|licensavtal|sekretess|api-?nyckel|requires?[^.;]{0,30}(licen[cs]e|key|agreement|login|permission)|(licen[cs]e|key|agreement|login|permission)[^.;]{0,30}required|Article13/i;
    /**
     * GeoNetwork 4 catalogue search (Elasticsearch hits, as Geodataportalen answers): one row per metadata record with
     * title, abstract, organisation and the links sorted by what they are: WFS, OGC API Features, ArcGIS, WMS, WMTS, a file to
     * download (nedladdning), an INSPIRE ATOM feed (atom), and the access constraints (villkor) with `begransad` when they
     * need a key or an agreement (or a link goes to a host that needs a key).
     */
    function geonetworkRecords(data) {
      const hits = data && data.hits && Array.isArray(data.hits.hits) ? data.hits.hits : [];
      const text = (o) => (o && typeof o === 'object' ? (o.default || o.langswe || o.langeng || Object.values(o).find((v) => typeof v === 'string') || null) : (typeof o === 'string' ? o : null));
      const linkUrl = (l) => (l && (text(l.urlObject) || l.url || null));
      const pick = (links, re) => { const l = links.find((x) => re.test(String(x.protocol || '')) || re.test(String(linkUrl(x) || ''))); return l ? linkUrl(l) : null; };
      const proto = (l) => String((l && l.protocol) || '');
      const isAtom = (l) => /atom/i.test(proto(l)) || (/download|nedladdning/i.test(proto(l)) && /atom/i.test(String(linkUrl(l) || '')));
      // A file: a download link that is not a feed or an API (HTTP:Nedladdning:API is Lantmäteriet's STAC), or an address of a file.
      const isFile = (l) => !isAtom(l) && !/:API\b/i.test(proto(l)) && (/DOWNLOAD|nedladdning/i.test(proto(l)) || /\.(zip|gpkg|geojson|gml)(\?|$)/i.test(String(linkUrl(l) || '')));
      const find = (links, fn) => { const l = links.find(fn); return l ? linkUrl(l) : null; };
      // Each constraint as its words (or its code list link) and whether it closes access: a code (INSPIRE article 13) counts too.
      const terms = (s) => [].concat(s.licenseObject || [], s.MD_LegalConstraintsOtherConstraintsObject || []).map((o) => {
        const words = String(text(o) || (o && o.link) || '').trim();
        return { words, closed: CLOSED_ACCESS.test(words + ' ' + String((o && o.link) || '')) && !OPEN_ACCESS.test(words) };
      }).filter((x) => x.words);
      return hits.map((hit) => {
        const s = hit._source || {};
        const links = Array.isArray(s.link) ? s.link : [];
        const org = text(s.OrgForResourceObject) || (Array.isArray(s.OrgForResource) ? s.OrgForResource[0] : null) || (Array.isArray(s.contact) && s.contact[0] ? text(s.contact[0].organisationObject) || s.contact[0].organisation : null);
        const conditions = terms(s);
        const restricted = conditions.some((x) => x.closed) || links.some((l) => KEY_HOSTS.test(http.hostOf(String(linkUrl(l) || ''))));
        return {
          id: hit._id || s.id || null,
          titel: text(s.resourceTitleObject),
          beskrivning: text(s.resourceAbstractObject),
          organisation: org || null,
          typ: Array.isArray(s.resourceType) ? s.resourceType.join(', ') : (s.resourceType || null),
          wfs: pick(links, /WFS|service=WFS/i),
          ogc_api: pick(links, /API-Features|OGC:API|\/collections(\/|$)/i),
          arcgis: pick(links, /ESRI|ARCGIS|\/(FeatureServer|MapServer)(\/|$|\?)/i),
          wms: pick(links, /WMS|service=WMS/i),
          wmts: pick(links, /WMTS|service=WMTS/i),
          nedladdning: find(links, isFile),
          atom: find(links, isAtom),
          villkor: Array.from(new Set(conditions.map((x) => x.words))).join('; ').slice(0, 500) || null,
          begransad: restricted,
          lankar: links.length ? JSON.stringify(links.map((l) => ({ protocol: l.protocol || null, url: linkUrl(l), name: text(l.nameObject) || l.name || null }))) : null,
          metadata: hit._id ? 'https://www.geodata.se/geodataportalen/srv/swe/catalog.search#/metadata/' + hit._id : null,
        };
      });
    }

    return { parse, resolvePath, explode, lift, jsonRecords, geometryRecords, geojsonRecords, xmlRecords, entryscapeRecords, geonetworkRecords, postProcess, epochToIso, graphqlPath, sparqlTable, influxTable, nestedAsJson, surrealRecords };
  });
})();

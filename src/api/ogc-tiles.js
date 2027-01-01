// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Client for OGC API – Tiles (OGC 20-057): reads a service from its landing page (the dataset's own tile sets and those of
 * every collection, `/collections`, `/tileMatrixSets`), lists a source's tile sets and turns one into a Leaflet address
 * template. The map views draw raster tiles (PNG, JPEG, WebP) and vector tiles (Mapbox Vector Tiles, with OpenLayers' own
 * reader, PLAN 0 d) in Web Mercator: the tile matrix set WebMercatorQuad (also under its older names) or any set whose
 * definition is the same grid. A service whose collections do not link their tile sets but whose conformance has the geodata
 * tile sets is read at the standard's path, `/collections/{collectionId}/tiles` (Dataregium's geodata module). A WMTS (OGC Web Map Tile Service 1.0) is read the same way from its
 * capabilities (XML): its layers are the sources, their tile matrix set links the tile sets, and a set in Web Mercator's grid
 * becomes the same template, from the layer's ResourceURL (REST) or from the GetTile address (KVP). Every request goes out
 * after consent "basemaps", asked once per reading of a service (a client), and only on the person's action. A service on the
 * server of a signed-in OpenCDE source (`via`) is read with that source's token (api/map-logins.fetchVia).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('api/ogc-tiles', ['platform/consent', 'api/map-logins'], (consent, logins) => {
    const t = (k, p) => D.t(k, p);
    const REL = 'http://www.opengis.net/def/rel/ogc/1.0/';
    const RASTER = /^image\/(png|jpe?g|webp)\b/i;
    const VECTOR = /(mapbox-vector-tile|x-protobuf|\bmvt\b|\bpbf\b)/i;
    const MVT = 'application/vnd.mapbox-vector-tile';
    /** The names Web Mercator's tile matrix set has had (OGC 17-083r2/r4 and the drafts, WMTS's well-known scale set). */
    const WEB_MERCATOR = /^(WebMercatorQuad|GoogleMapsCompatible|GoogleMapsCompatible_Level\d*|EPSG:?3857|EPSG:?900913)$/i;
    /** Scale denominator of WebMercatorQuad's level 0 (256-pixel tiles of 0.28 mm) and the grid's half width in metres. */
    const SCALE0 = 559082264.0287178;
    const HALF = 20037508.3427892;

    const trim = (u) => String(u || '').trim().replace(/\/+$/, '');
    const hostOf = (url) => { try { return new URL(url).host || String(url); } catch (_e) { return String(url); } };
    const lastSegment = (u) => { const s = String(u || '').replace(/[?#].*$/, '').replace(/\/+$/, ''); return decodeURIComponent(s.slice(s.lastIndexOf('/') + 1)); };
    /** True when a link's relation is `name`, written out, as a CURIE or as the bare word. */
    const relIs = (link, name) => { const r = String((link && link.rel) || ''); return r === name || r === REL + name || r === 'ogc-rel:' + name || r === '[ogc-rel:' + name + ']'; };
    const linksOf = (doc) => (doc && Array.isArray(doc.links) ? doc.links : []);
    /** Plain text of a service's attribution (it may be HTML or Markdown), never markup. */
    function plain(s) {
      const text = String(s || '');
      if (!/[<&]/.test(text)) return text.trim();
      try { return String(new DOMParser().parseFromString(text, 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim(); } catch (_e) { return text.replace(/<[^>]*>/g, '').trim(); }
    }

    /**
     * The landing page of a pasted address (a collection, tiles or tile matrix set link works too) and the collection it named.
     * @param {string} input @returns {{landing: string, collection: string}}
     */
    function landingOf(input) {
      let s = String(input || '').trim();
      try { const u = new URL(s); u.search = ''; u.hash = ''; s = u.toString(); } catch (_e) { s = s.replace(/[?#].*$/, ''); }
      s = trim(s);
      const m = /^(.*?)\/collections(?:\/([^/]+))?(?:\/.*)?$/i.exec(s);
      if (m) return { landing: trim(m[1]), collection: m[2] ? decodeURIComponent(m[2]) : '' };
      return { landing: trim(s.replace(/\/(tileMatrixSets|(map\/)?tiles)(\/.*)?$/i, '')), collection: '' };
    }
    /** The address with `f=json` unless it names a format already. */
    function withJson(url) {
      try { const u = new URL(url); if (!u.searchParams.has('f')) u.searchParams.set('f', 'json'); return u.toString(); } catch (_e) { return url + (url.includes('?') ? '&' : '?') + 'f=json'; }
    }
    /** An address in a document, resolved against the document's own address; template placeholders survive. */
    function resolveHref(href, base) {
      const keep = []; const masked = String(href || '').replace(/\{[^}]+\}/g, (m) => { keep.push(m); return `__dmv${keep.length - 1}__`; });
      let out = masked;
      try { out = new URL(masked, base).toString(); } catch (_e) { /* left as given */ }
      return out.replace(/__dmv(\d+)__/g, (_m, i) => keep[Number(i)]);
    }

    /**
     * A reading of one service: GETs JSON after consent "basemaps", asked once for this client (one action of the person).
     * Tests and other callers may pass their own `fetch`; `perHost` (an address from content, such as a catalogue post) asks
     * consent for its host (F102 a, F103 a). A host with a login (api/map-logins, PLAN 27 b) gets it; `via` (an OpenCDE source's
     * id) reads a CDE project's geodata with that source's token, only on its server (PLAN 0 d).
     * @param {{fetch?: (url: string, init?: any) => Promise<Response>, perHost?: boolean, openView?: object, via?: string}} [options] openView: the element of the map it is read for (platform/consent)
     */
    function client(options = {}) {
      let allowed = false;
      const fetcher = options.fetch || (options.via ? (url, init) => logins.fetchVia(String(options.via), url, init) : logins.fetchWith);
      const ask = (url) => consent.require('basemaps', Object.assign({ host: hostOf(url), url, openView: options.openView }, options.perHost ? { perHost: true } : {}));
      return {
        /** @param {string} url @returns {Promise<any>} */
        async get(url) {
          if (!/^(https?|dataspatium-asset):\/\//i.test(String(url))) throw new Error(t('families.err.url', { field: t('map.tiles.url') }));
          if (!allowed) { await ask(url); allowed = true; }
          const res = await fetcher(withJson(url), { headers: { Accept: 'application/json, application/geo+json;q=0.9, */*;q=0.5' } });
          if (!res.ok) throw new Error(t('geodata.err.http', { status: res.status }));
          const text = await res.text();
          try { return JSON.parse(text); } catch (_e) { throw new Error(t('map.tiles.err.json')); }
        },
        /** A document as text (a WMTS's capabilities), after the same consent. @param {string} url @returns {Promise<string>} */
        async getText(url) {
          if (!/^(https?|dataspatium-asset):\/\//i.test(String(url))) throw new Error(t('families.err.url', { field: t('map.tiles.url') }));
          if (!allowed) { await ask(url); allowed = true; }
          const res = await fetcher(url, { headers: { Accept: 'application/xml, text/xml;q=0.9, */*;q=0.5' } });
          if (!res.ok) throw new Error(t('geodata.err.http', { status: res.status }));
          return res.text();
        },
      };
    }

    // ---- WMTS ----------------------------------------------------------------------------------------------------
    /** True for an address of a WMTS: its capabilities document, or an address that names the service. */
    const isWmts = (input) => /service=wmts|wmts|WMTSCapabilities/i.test(String(input || ''));
    /** The capabilities address of a WMTS: as given when it asks for them or is a document, else with the KVP request. */
    function wmtsCapabilities(input) {
      const s = String(input || '').trim();
      if (/request=getcapabilities/i.test(s) || /\.xml(\?|#|$)/i.test(s)) return s;
      try {
        const u = new URL(s);
        for (const k of Array.from(u.searchParams.keys())) if (/^(service|request|version)$/i.test(k)) u.searchParams.delete(k);
        u.searchParams.set('SERVICE', 'WMTS'); u.searchParams.set('REQUEST', 'GetCapabilities'); u.searchParams.set('VERSION', '1.0.0');
        return u.toString();
      } catch (_e) { return s + (s.includes('?') ? '&' : '?') + 'SERVICE=WMTS&REQUEST=GetCapabilities&VERSION=1.0.0'; }
    }
    const kids = (el, name) => (el ? Array.from(el.children).filter((c) => c.localName === name) : []);
    const kid = (el, name) => kids(el, name)[0] || null;
    const textOf = (el, name) => { const k = kid(el, name); return k ? String(k.textContent || '').trim() : ''; };
    /**
     * Read a WMTS from its capabilities: {landing, title, attribution, collection: '', sources (one per layer, kind 'map', with
     * `wmts`), tileMatrixSets: '', wmts: true}. @param {string} input @param {{getText: (url: string) => Promise<string>}} reader
     */
    async function wmtsDiscover(input, reader) {
      const capsUrl = wmtsCapabilities(input);
      if (!/^(https?|dataspatium-asset):\/\//i.test(capsUrl)) throw new Error(t('families.err.url', { field: t('map.tiles.url') }));
      const doc = new DOMParser().parseFromString(await reader.getText(capsUrl), 'application/xml');
      const root = doc.documentElement;
      if (doc.getElementsByTagName('parsererror').length || !root || root.localName !== 'Capabilities') throw new Error(t('map.tiles.err.wmts'));
      const contents = kid(root, 'Contents');
      const sets = new Map();
      for (const s of kids(contents, 'TileMatrixSet')) {
        const id = textOf(s, 'Identifier');
        if (!id) continue;
        sets.set(id, { id, supportedCRS: textOf(s, 'SupportedCRS'), tileMatrix: kids(s, 'TileMatrix').map((m) => ({
          identifier: textOf(m, 'Identifier'), scaleDenominator: Number(textOf(m, 'ScaleDenominator')),
          topLeftCorner: textOf(m, 'TopLeftCorner').split(/\s+/).map(Number), tileWidth: Number(textOf(m, 'TileWidth')) || 256, tileHeight: Number(textOf(m, 'TileHeight')) || 256 })) });
      }
      // The GetTile address for KVP requests: the operation's GET address, else the capabilities' own without its query.
      let getTile = '';
      for (const op of kids(kid(root, 'OperationsMetadata'), 'Operation')) {
        if (op.getAttribute('name') !== 'GetTile') continue;
        const get = op.getElementsByTagNameNS('*', 'Get')[0];
        if (get) getTile = get.getAttribute('xlink:href') || get.getAttributeNS('http://www.w3.org/1999/xlink', 'href') || '';
      }
      if (!getTile) getTile = capsUrl.replace(/[?#].*$/, '');
      getTile = resolveHref(getTile, capsUrl);
      const ident = kid(root, 'ServiceIdentification');
      const provider = kid(root, 'ServiceProvider');
      const title = textOf(ident, 'Title') || hostOf(capsUrl);
      const sources = [];
      for (const l of kids(contents, 'Layer')) {
        const id = textOf(l, 'Identifier');
        if (!id) continue;
        const styles = kids(l, 'Style');
        const style = styles.find((s) => s.getAttribute('isDefault') === 'true') || styles[0];
        sources.push({ key: 'wmts:' + id, id, title: textOf(l, 'Title') || id, kind: 'map', url: '', wmts: {
          layer: id, style: style ? textOf(style, 'Identifier') : 'default', formats: kids(l, 'Format').map((f) => String(f.textContent || '').trim()),
          links: kids(l, 'TileMatrixSetLink').map((k) => ({ id: textOf(k, 'TileMatrixSet'), limits: kids(kid(k, 'TileMatrixSetLimits'), 'TileMatrixLimits').map((m) => ({ tileMatrix: textOf(m, 'TileMatrix') })) })),
          resources: kids(l, 'ResourceURL').filter((r) => (r.getAttribute('resourceType') || 'tile') === 'tile').map((r) => ({ href: resolveHref(r.getAttribute('template') || '', capsUrl), type: r.getAttribute('format') || '' })),
          getTile, sets } });
      }
      if (!sources.length) throw new Error(t('map.tiles.err.none'));
      return { landing: String(input || '').trim(), title, attribution: textOf(provider, 'ProviderName'), collection: '', sources, tileMatrixSets: '', wmts: true };
    }
    /** A WMTS layer's tile sets, without a request: each with its template and its Web Mercator levels (null for another grid). */
    function wmtsTilesets(source) {
      const w = source.wmts;
      const format = w.formats.find((f) => RASTER.test(f)) || w.formats[0] || 'image/png';
      const out = [];
      for (const link of w.links) {
        const def = w.sets.get(link.id);
        if (!def) continue;
        const levels = webMercatorLevels(def);
        const rest = w.resources.find((r) => RASTER.test(r.type)) || w.resources.find((r) => !r.type) || null;
        let items;
        if (rest && rest.href) items = [{ href: rest.href.replace(/\{TileMatrixSet\}/gi, encodeURIComponent(link.id)).replace(/\{Style\}/gi, encodeURIComponent(w.style)), type: rest.type || format }];
        else {
          const q = { SERVICE: 'WMTS', REQUEST: 'GetTile', VERSION: '1.0.0', LAYER: w.layer, STYLE: w.style, TILEMATRIXSET: link.id, FORMAT: format };
          const base = w.getTile.replace(/[?&]+$/, '');
          const sep = base.includes('?') ? '&' : '?';
          items = [{ href: base + sep + Object.entries(q).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&') + '&TILEMATRIX={TileMatrix}&TILEROW={TileRow}&TILECOL={TileCol}', type: format }];
        }
        out.push({ id: link.id, title: link.id, kind: 'map', webMercator: !!levels, crs: def.supportedCRS, url: '', tms: '', items, limits: link.limits.length ? link.limits : null, attribution: '', levels, wmts: true });
      }
      if (!out.length) throw new Error(t('map.tiles.err.none'));
      return out.sort((a, b) => Number(b.webMercator) - Number(a.webMercator));
    }

    /** The tile set lists a document links to: map (raster) and vector tiles; coverage tiles are data, not pictures. */
    function tileLinks(doc, base) {
      const out = [];
      for (const l of linksOf(doc)) {
        const kind = relIs(l, 'tilesets-map') ? 'map' : relIs(l, 'tilesets-vector') ? 'vector' : relIs(l, 'tiles') ? '' : null;
        if (kind === null || !l.href) continue;
        const url = resolveHref(l.href, base);
        if (!out.some((o) => o.url === url)) out.push({ kind, url });
      }
      return out;
    }

    /**
     * Read a service: its title and attribution, and every source of tiles (the dataset's own tile sets first, then the
     * collections'), each {key, id, title, kind: 'map'|'vector'|'', url}.
     * @param {string} input the landing page (a collection's or a tiles address works too)
     * @param {{get: (url: string) => Promise<any>}} reader a client()
     */
    async function discover(input, reader) {
      if (isWmts(input)) return wmtsDiscover(input, reader);
      const { landing, collection } = landingOf(input);
      if (!/^(https?|dataspatium-asset):\/\//i.test(landing)) throw new Error(t('families.err.url', { field: t('map.tiles.url') }));
      let home;
      // An address that answers with something other than JSON may be a WMTS whose address does not say so: its capabilities are tried.
      // A service whose landing page ends with a slash leads on to it, and a reading with a sign-in follows no redirect: it is then asked at that address.
      try { home = await reader.get(landing).catch((/** @type {any} */ err) => { if (err instanceof TypeError) return reader.get(landing + '/'); throw err; }); } catch (err) { if (err && err.message === t('map.tiles.err.json') && reader.getText) return wmtsDiscover(input, reader); throw err; }
      const title = String((home && home.title) || hostOf(landing));
      const sources = tileLinks(home, landing).map((l) => ({ key: `${l.kind}:`, id: '', title, kind: l.kind, url: l.url }));
      const dataLink = linksOf(home).find((l) => relIs(l, 'data') && l.href);
      const collectionsUrl = dataLink ? resolveHref(dataLink.href, landing) : landing + '/collections';
      let list = [];
      try {
        const doc = await reader.get(collectionsUrl);
        list = doc && Array.isArray(doc.collections) ? doc.collections : [];
      } catch (err) { if (!sources.length) throw err; }
      for (const c of list) {
        if (!c || !c.id) continue;
        for (const l of tileLinks(c, collectionsUrl)) {
          const key = `${l.kind}:${c.id}`;
          if (!sources.some((s) => s.key === key)) sources.push({ key, id: String(c.id), title: String(c.title || c.id), kind: l.kind, url: l.url });
        }
      }
      // Collections without links to their tile sets, at a service that says it has geodata tile sets: the standard's path.
      const unlinked = list.filter((c) => c && c.id && !tileLinks(c, collectionsUrl).length);
      if (unlinked.length && (await geodataTilesets(home, landing, reader))) {
        for (const c of unlinked) {
          const key = `vector:${c.id}`;
          if (!sources.some((s) => s.key === key)) sources.push({ key, id: String(c.id), title: String(c.title || c.id), kind: 'vector', url: `${trim(collectionsUrl)}/${encodeURIComponent(String(c.id))}/tiles` });
        }
      }
      if (!sources.length) throw new Error(t('map.tiles.err.none'));
      const tmsLink = linksOf(home).find((l) => relIs(l, 'tiling-schemes') && l.href);
      return { landing, title, attribution: plain(home && home.attribution), collection, sources, tileMatrixSets: tmsLink ? resolveHref(tmsLink.href, landing) : landing + '/tileMatrixSets' };
    }

    /** Whether a service's conformance (the landing page's own list, or its conformance document) has geodata tile sets. */
    async function geodataTilesets(home, landing, reader) {
      const has = (list) => Array.isArray(list) && list.some((c) => /\/ogcapi-tiles-1\/[^/]+\/conf\/geodata-tilesets$/.test(String(c)));
      if (home && has(home.conformsTo)) return true;
      const link = linksOf(home).find((l) => l.rel === 'conformance' && l.href);
      const doc = await reader.get(link ? resolveHref(link.href, landing) : landing + '/conformance').catch(() => null);
      return !!doc && has(doc.conformsTo);
    }
    /** The names of a vector tile set's layers: TileJSON's `vector_layers`, or OGC 20-057's `layers`. */
    function vectorLayers(doc) {
      const list = doc && Array.isArray(doc.vector_layers) ? doc.vector_layers : doc && Array.isArray(doc.layers) ? doc.layers : [];
      return list.map((l) => String((l && l.id) || '')).filter(Boolean);
    }

    /** The tile matrix set a tile set uses: its URI's or id's last part. */
    function tmsIdOf(ts) {
      const uri = ts.tileMatrixSetURI || ts.tileMatrixSetUri || (ts.tileMatrixSetDefinition && String(ts.tileMatrixSetDefinition));
      if (uri) return lastSegment(uri);
      if (ts.tileMatrixSetId || ts.tileMatrixSet) return String(ts.tileMatrixSetId || ts.tileMatrixSet);
      const scheme = linksOf(ts).find((l) => relIs(l, 'tiling-scheme') && l.href);
      if (scheme) return lastSegment(scheme.href);
      const self = linksOf(ts).find((l) => l.rel === 'self' && l.href);
      return self ? lastSegment(self.href) : '';
    }
    /** The templated tile addresses of a document: [{href, type}]. */
    function itemsOf(doc, base) {
      return linksOf(doc).filter((l) => (relIs(l, 'item') || l.rel === 'item') && l.href && (l.templated || /\{tile(Matrix|Row|Col)\}/i.test(l.href))).map((l) => ({ href: resolveHref(l.href, base), type: String(l.type || '') }));
    }

    /**
     * The tile sets of a source, each {id (the tile matrix set), title, kind, webMercator, crs, url (its own document), tms
     * (its definition's address), items, limits}.
     * @param {{url: string, kind: string, title?: string}} source @param {{get: (url: string) => Promise<any>}} reader
     */
    async function tilesets(source, reader) {
      if (source.wmts) return wmtsTilesets(source);
      const doc = await reader.get(source.url);
      const out = [];
      if (doc && Array.isArray(doc.tilesets)) {
        for (const ts of doc.tilesets) {
          const id = tmsIdOf(ts);
          const self = linksOf(ts).find((l) => l.rel === 'self' && l.href);
          const scheme = linksOf(ts).find((l) => relIs(l, 'tiling-scheme') && l.href);
          out.push({ id, title: String(ts.title || id), kind: String(ts.dataType || source.kind || ''), webMercator: WEB_MERCATOR.test(id), crs: crsText(ts.crs), url: self ? resolveHref(self.href, source.url) : '', tms: scheme ? resolveHref(scheme.href, source.url) : '', items: itemsOf(ts, source.url), limits: ts.tileMatrixSetLimits || null, attribution: plain(ts.attribution) });
        }
      } else if (doc && Array.isArray(doc.tileMatrixSetLinks)) {
        // The 2020 drafts: the sets are named and the templates hold {tileMatrixSetId}.
        const items = itemsOf(doc, source.url);
        for (const l of doc.tileMatrixSetLinks) {
          const id = String(l.tileMatrixSet || lastSegment(l.tileMatrixSetURI || ''));
          out.push({ id, title: id, kind: source.kind || '', webMercator: WEB_MERCATOR.test(id), crs: '', url: '', tms: '', items: items.map((i) => ({ href: i.href.replace(/\{tileMatrixSetId\}/gi, encodeURIComponent(id)), type: i.type })), limits: l.tileMatrixSetLimits || null, attribution: '' });
        }
      } else if (doc && (doc.tileMatrixSetURI || doc.tileMatrixSetId || itemsOf(doc, source.url).length)) {
        // The address was one tile set.
        const id = tmsIdOf(doc);
        out.push({ id, title: String(doc.title || id), kind: String(doc.dataType || source.kind || ''), webMercator: WEB_MERCATOR.test(id), crs: crsText(doc.crs), url: source.url, tms: '', items: itemsOf(doc, source.url), limits: doc.tileMatrixSetLimits || null, attribution: plain(doc.attribution) });
      }
      if (!out.length) throw new Error(t('map.tiles.err.none'));
      // Web Mercator first: the sets the map can draw.
      return out.sort((a, b) => Number(b.webMercator) - Number(a.webMercator));
    }
    const crsText = (crs) => (typeof crs === 'string' ? crs : crs && typeof crs === 'object' ? String(crs.uri || (crs.wkt ? 'WKT' : '')) : '');

    /**
     * Leaflet's zoom per tile matrix of a definition, or null when the set is not Web Mercator's grid: EPSG:3857, 256-pixel
     * tiles from the top left corner at (−20 037 508, 20 037 508), each level's scale a halving of level 0's.
     * @param {any} def a tile matrix set (2.0 `tileMatrices` or 1.0 `tileMatrix`)
     * @returns {Map<string, number>|null}
     */
    function webMercatorLevels(def) {
      if (!def) return null;
      const crs = crsText(def.crs) || String(def.supportedCRS || '');
      if (!/(3857|900913)$/.test(crs.replace(/\/+$/, ''))) return null;
      const matrices = Array.isArray(def.tileMatrices) ? def.tileMatrices : Array.isArray(def.tileMatrix) ? def.tileMatrix : [];
      const out = new Map();
      for (const m of matrices) {
        const id = String(m.id !== undefined ? m.id : m.identifier);
        const z = Math.log2(SCALE0 / Number(m.scaleDenominator));
        const origin = m.pointOfOrigin || m.topLeftCorner || [-HALF, HALF];
        const corner = String(m.cornerOfOrigin || 'topLeft');
        if (!Number.isFinite(z) || Math.abs(z - Math.round(z)) > 0.01 || Math.round(z) < 0) return null;
        if ((m.tileWidth && Number(m.tileWidth) !== 256) || (m.tileHeight && Number(m.tileHeight) !== 256) || corner !== 'topLeft') return null;
        if (Math.abs(Number(origin[0]) + HALF) > 1 || Math.abs(Number(origin[1]) - HALF) > 1) return null;
        out.set(id, Math.round(z));
      }
      return out.size ? out : null;
    }
    /** The Leaflet text for {tileMatrix}: '{z}' when the ids are the zoom levels, a fixed prefix and '{z}', else null. */
    function matrixPattern(levels) {
      const pairs = Array.from(levels.entries());
      if (pairs.every(([id, z]) => id === String(z))) return '{z}';
      const [id0, z0] = pairs[0];
      if (!id0.endsWith(String(z0))) return null;
      const prefix = id0.slice(0, id0.length - String(z0).length);
      return pairs.every(([id, z]) => id === prefix + z) ? prefix + '{z}' : null;
    }

    /**
     * A tile set as a map layer's tiles: {template ({z}/{x}/{y}), format, tileset, minNativeZoom, maxNativeZoom, attribution}, and
     * for vector tiles (Mapbox Vector Tiles) `vector: true` with the names of the set's layers. A picture is preferred when a set
     * offers both. Throws a message the person can read when the set cannot be drawn (another grid, no template).
     * @param {any} set one of tilesets() @param {any} service discover()'s result @param {{get: (url: string) => Promise<any>}} reader
     */
    async function resolve(set, service, reader) {
      let items = set.items || []; let limits = set.limits; let attribution = set.attribution || '';
      let tmsUrl = set.tms; let names = []; let zoom = null;
      if (!items.some((i) => RASTER.test(i.type)) && set.url && !set.wmts) {
        const doc = await reader.get(set.url);
        items = items.concat(itemsOf(doc, set.url));
        limits = limits || doc.tileMatrixSetLimits || null;
        attribution = attribution || plain(doc.attribution);
        names = vectorLayers(doc);
        // TileJSON's levels, which a service may give beside the tile matrix set (Dataregium's geodata stops at 22).
        if (Number.isInteger(doc.minzoom) && Number.isInteger(doc.maxzoom) && doc.minzoom <= doc.maxzoom) zoom = [doc.minzoom, doc.maxzoom];
        const scheme = linksOf(doc).find((l) => relIs(l, 'tiling-scheme') && l.href);
        if (!tmsUrl && scheme) tmsUrl = resolveHref(scheme.href, set.url);
      }
      // An item without a type is taken for a picture (or a vector tile) when its address ends like one.
      const raster = items.find((i) => RASTER.test(i.type)) || items.find((i) => !i.type && /\.(png|jpe?g|webp)(\?|$)/i.test(i.href));
      const vector = raster ? null : items.find((i) => VECTOR.test(i.type)) || items.find((i) => !i.type && /\.(mvt|pbf)(\?|$)/i.test(i.href)) || (set.kind === 'vector' ? items.find((i) => !i.type) : null) || null;
      const item = raster || vector;
      if (!item) throw new Error(t('map.tiles.err.template'));
      let levels = null;
      if (set.wmts) {
        // A WMTS set carries its own levels from the capabilities; another grid cannot be drawn.
        levels = set.levels;
        if (!levels) throw new Error(t('map.tiles.err.tms', { tms: set.id || '?' }));
      } else if (WEB_MERCATOR.test(set.id)) levels = new Map(Array.from({ length: 25 }, (_, z) => [String(z), z]));
      else {
        const def = await reader.get(tmsUrl || `${service.tileMatrixSets}/${encodeURIComponent(set.id)}`).catch(() => null);
        levels = webMercatorLevels(def);
        if (!levels) throw new Error(t('map.tiles.err.tms', { tms: set.id || '?' }));
      }
      const pattern = matrixPattern(levels);
      if (!pattern) throw new Error(t('map.tiles.err.tms', { tms: set.id }));
      // Only the levels the service has: Leaflet enlarges the closest one beyond them.
      let zs = Array.from(levels.values());
      if (Array.isArray(limits) && limits.length) {
        const limited = limits.map((l) => levels.get(String(l.tileMatrix))).filter((z) => typeof z === 'number');
        if (limited.length) zs = limited;
      }
      if (zoom) { const inside = zs.filter((z) => z >= zoom[0] && z <= zoom[1]); if (inside.length) zs = inside; }
      const template = item.href
        .replace(/\{tileMatrixSetId\}/gi, encodeURIComponent(set.id))
        .replace(/\{tileMatrix\}/gi, pattern).replace(/\{tileRow\}/gi, '{y}').replace(/\{tileCol\}/gi, '{x}');
      if (!/\{z\}/.test(template) || !/\{x\}/.test(template) || !/\{y\}/.test(template) || /\{[^}]*\}/.test(template.replace(/\{[xyz]\}/g, ''))) throw new Error(t('map.tiles.err.template'));
      const out = { template, format: item.type || (vector ? MVT : 'image/png'), tileset: set.id, minNativeZoom: Math.min(...zs), maxNativeZoom: Math.max(...zs), attribution: attribution || service.attribution || '' };
      return vector ? Object.assign(out, { vector: true, layers: names }) : out;
    }

    return { REL, WEB_MERCATOR, landingOf, client, discover, tilesets, resolve, webMercatorLevels, matrixPattern, resolveHref, isWmts, wmtsCapabilities };
  });
})();

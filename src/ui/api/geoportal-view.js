// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Geodataportalen (PLAN 12 a4): search in a geodata catalogue (GeoNetwork), in Inhämta's page Geodata (ui/api/geodata-page) and as the view of
 * the catalogue source. Free text, by default only the posts that have something the app can fetch (the search endpoint
 * `fetchable`, filtered on the links' protocols), then one card per post with its title, organisation, abstract and an action
 * per kind of link:
 * - *Lägg till som geodatakälla* for WFS, OGC API Features and ArcGIS REST: the form that adds a geodata source opens in the
 *   workspace with the address filled in (`actions.add`), and the source asks consent for its host (F102 a, F103 a);
 * - *Hämta lagret* for the same services: the source is added at once (consent for its host), the person picks a layer when it
 *   has several, and the layer's first page (at most what the service sends in one answer) becomes a dataset (`actions.fetched`);
 * - *Hämta filen* for a download (ZIP, GeoPackage, GeoJSON, GML): fetched by io/url-import with consent for its host and handed
 *   to the import wizard (`actions.open`); an INSPIRE ATOM feed is read first and lists its files (and the feeds of its
 *   datasets), each fetched the same way;
 * - *Visa på kartan* for WMS: the service's layers (GetCapabilities, consent for its host) and the chosen one as a WMS layer on
 *   a small map in the card in OpenLayers (viz/ol-map), the way the map views draw WMS overlays (viz/leaflet wmsLayer, consent per host);
 *   for WMTS the same with the layer's tiles in Web Mercator (api/ogc-tiles, viz/leaflet tilesLayer).
 * Posts whose access needs a key or an agreement are marked. A service that does not let the browser read it (CORS) is named,
 * with the bridge's text (api.err.nocors) and a way to the bridge (`actions.bridge`). The hit list itself can be fetched as a
 * table from the Ändpunkter tab.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/api/geoportal-view', ['ui/base', 'ui/basic', 'ui/overlays', 'api/runner', 'viz/leaflet', 'viz/ol-map', 'ui/consent-way', 'api/http', 'platform/consent'], (base, basic, overlays, runner, leaflet, olMap, consentWay, http, consent) => {
    /** The WMTS reader (api/ogc-tiles) loads with the group 'bearbeta', on the person's first WMTS map. */
    const tilesApi = () => D.ensure(['bearbeta'], () => D.require('api/ogc-tiles'));
    const { h, t, i18n, replace } = base;
    const ABSTRACT_MAX = 280;
    const SERVICES = [
      { column: 'ogc_api', family: 'ogcapi', key: 'geoportal.add.ogcapi' },
      { column: 'wfs', family: 'wfs', key: 'geoportal.add.wfs' },
      { column: 'arcgis', family: 'arcgis', key: 'geoportal.add.arcgis' },
    ];
    /** The person's own proxy, for services that do not allow the browser: the same choice in a source's inspector and where a request failed. */
    function proxyField() {
      const input = /** @type {any} */ (h('dm-input', { label: t('api.proxy'), help: t('api.proxy.help'), placeholder: 'https://…/?url={url}', 'data-api-proxy': '' }));
      http.getProxy().then((p) => { input.value = p; });
      input.addEventListener('change', async () => { await http.setProxy(input.value); overlays.toast.show(t('api.proxy.saved'), { kind: 'ok' }); });
      return input;
    }
    const hostOf = (url) => { try { return new URL(String(url)).host; } catch (_e) { return String(url || ''); } };
    /** The actions of a post in the order they bring the most, by their hooks. */
    const MAIN = ['data-geoportal-fetch', 'data-geoportal-download', 'data-geoportal-atom', 'data-geoportal-map-button', 'data-geoportal-add'];
    /** The catalogue's kinds of post in words (G644): its own code where the app has none. @param {any} typ */
    const typeWords = (typ) => Array.from(new Set(String(typ).split(/\s*,\s*/).filter(Boolean).map((x) => { const key = 'geoportal.type.' + x.toLowerCase(); const text = t(key); return text === key ? x : text; }))).join(' · ');
    const LINKS = [['wmts', /WMTS/i], ['wms', /WMS/i], ['wfs', /WFS/i], ['atom', /ATOM/i], ['arcgis', /ESRI|ARCGIS/i], ['api', /OGC:?API|:API\b/i], ['file', /download|nedladdning|FILE/i]];
    /** What a link leads to, by the protocol the catalogue gives it. @param {any} protocol */
    const linkWords = (protocol) => t('geoportal.link.' + (LINKS.find(([, re]) => /** @type {RegExp} */ (re).test(String(protocol))) || ['page'])[0]);
    /** True for an error of a request that got no answer: the browser was not let to read it (the catalogue itself answered). */
    const unreachable = (err) => !!err && (err.kind === 'network' || err.name === 'TypeError');

    /**
     * The entries of an ATOM feed (INSPIRE download service): per entry its title, the files it links to and the feeds of its
     * datasets (a service feed links to dataset feeds, a dataset feed to files). Relative addresses are made absolute.
     * @param {string} text @param {string} baseUrl
     * @returns {{title: string, entries: Array<{title: string, files: Array<{url: string, type: string, title: string}>, feeds: Array<{url: string, title: string}>}>}}
     */
    function atomFeed(text, baseUrl) {
      const doc = new DOMParser().parseFromString(String(text || ''), 'application/xml');
      const root = doc.documentElement;
      if (doc.getElementsByTagName('parsererror').length || !root || root.localName !== 'feed') throw new Error(t('geoportal.atom.notfeed'));
      const kids = (el, name) => Array.from(el.children).filter((c) => c.localName === name);
      const textOf = (el, name) => { const k = kids(el, name)[0]; return k ? String(k.textContent || '').trim() : ''; };
      const abs = (href) => { try { return new URL(String(href), baseUrl).toString(); } catch (_e) { return ''; } };
      const FILE = /\.(zip|gpkg|geojson|json|gml|gz|kml|kmz|csv|shp|xml|tif|tiff)(\?|$)/i;
      const entries = kids(root, 'entry').map((e) => {
        const links = kids(e, 'link').map((l) => ({ url: abs(l.getAttribute('href') || ''), rel: l.getAttribute('rel') || 'alternate', type: String(l.getAttribute('type') || '').toLowerCase(), title: l.getAttribute('title') || '' })).filter((l) => l.url);
        const own = links.filter((l) => l.rel === 'alternate' || l.rel === 'section' || l.rel === 'enclosure');
        const feeds = own.filter((l) => /atom\+xml/.test(l.type) && !/\.pdf(\?|$)/i.test(l.url)).map((l) => ({ url: l.url, title: l.title }));
        const files = own.filter((l) => !/atom\+xml|text\/html/.test(l.type) && (l.type || FILE.test(l.url))).map((l) => ({ url: l.url, type: l.type, title: l.title }));
        return { title: textOf(e, 'title') || (files[0] && files[0].url) || '', files, feeds };
      }).filter((e) => e.files.length || e.feeds.length);
      return { title: textOf(root, 'title'), entries };
    }
    /** A short name of a file's format from its type or address: ZIP, GeoPackage, GeoJSON, GML, … */
    function formatOf(file) {
      const s = `${file.type} ${file.url}`.toLowerCase();
      if (/geopackage|\.gpkg/.test(s)) return 'GeoPackage';
      if (/geo\+json|\.geojson/.test(s)) return 'GeoJSON';
      if (/gml|\.gml/.test(s)) return 'GML';
      if (/zip|\.zip/.test(s)) return 'ZIP';
      if (/json/.test(s)) return 'JSON';
      if (/csv/.test(s)) return 'CSV';
      const m = /\.([a-z0-9]{2,5})(\?|$)/.exec(file.url.toLowerCase());
      return m ? m[1].toUpperCase() : t('geoportal.file');
    }

    /**
     * @param {{connector: any, log?: Function, onConnector?: Function, field?: boolean, actions?: {add?: (family: string, url: string, rec: any) => void, open?: (file: File, url: string) => void, bridge?: () => void}, tileFactory?: Function}} api
     *   actions: what Inhämta does with a post (the form of a geodata source, the import wizard, the bridge); field: false when the page has the field for the word (ui/api/geodata-page); tileFactory for tests
     */
    function create(api) {
      const { connector } = api;
      const actions = api.actions || {};
      const state = { q: '', fetchable: true, rows: null, total: 0, loading: false, error: '', unreached: false, busy: '', problems: new Map(), feeds: new Map(), maps: new Map(), picks: new Map(), shut: new Set() };
      const el = h('div', { class: 'dm-stack dm-geoportal' });
      let abort = null;
      /** How far the hits are scrolled: the list is drawn anew at every change, and taken out of the page with its source. */
      let top = 0;
      const listEl = () => el.querySelector('.dm-geoportal-list');
      const leave = () => { const list = listEl(); if (list && list.isConnected) top = list.scrollTop; };
      const back = () => { const list = listEl(); if (list && top) list.scrollTop = top; };
      const endpointOf = (id) => (connector.endpoints || []).find((e) => e.id === id) || null;
      const endpoint = () => (state.fetchable && endpointOf('fetchable')) || endpointOf('search') || (connector.endpoints || []).find((e) => e.response && e.response.format === 'geonetwork') || (connector.endpoints || [])[0] || null;
      const log = (m, k) => { if (api.log) api.log(m, k); };
      /** What the post links to that the app can fetch. */
      const fetchable = (rec) => SERVICES.some((s) => rec[s.column]) || !!(rec.nedladdning || rec.atom || rec.wms || rec.wmts);

      async function search() {
        const ep = endpoint();
        const q = state.q.trim();
        if (!ep || state.loading) return;
        if (!q) { state.error = t('geoportal.query.empty'); state.rows = null; render(); return; }
        if (abort) abort.abort();
        abort = new AbortController();
        state.loading = true; state.error = ''; state.unreached = false; state.rows = null; state.problems.clear(); state.feeds.clear(); state.picks.clear(); top = 0; closeMaps(); render();
        try {
          const table = await runner.fetchTable(connector, ep, { q }, { signal: abort.signal, firstPageOnly: true });
          let rows = table.rows.map((r) => { const o = {}; table.columns.forEach((c, i) => { o[c] = r[i]; }); return o; });
          // A catalogue without the filtered search is filtered here.
          if (state.fetchable && ep.id !== 'fetchable') rows = rows.filter(fetchable);
          state.rows = rows;
          state.total = (table.meta && table.meta.total) || rows.length;
          log(t('geoportal.found', { n: i18n.formatNumber(state.total), q }), 'ok');
        } catch (err) {
          if (!(err && err.kind === 'aborted')) { state.error = (err && err.message) || String(err); state.unreached = unreachable(err); log(`${connector.name}: ${state.error}`, 'error'); }
        }
        state.loading = false; abort = null; render();
      }

      /** The post's title, which names the source; without one the address does (api/families/geodata). */
      const nameOf = (rec) => String(rec.titel || '').trim().slice(0, 120);
      /** What a file's button says: its format when the address or the type tells it, else that it is the file. */
      const fetchLabel = (file) => { const f = formatOf(file); return f === t('geoportal.file') ? t('geoportal.download') : t('geoportal.download.format', { format: f }); };
      /** Something a post's service or file did: the bridge's text when the browser could not read it, else the error. */
      function problem(rec, url, err) {
        const host = hostOf(url);
        if (unreachable(err)) state.shut.add(host);
        const text = unreachable(err) ? t('api.err.nocors', { host }) : String((err && err.message) || err);
        state.problems.set(rec.id, { text, bridge: unreachable(err) });
        log(`${rec.titel || rec.id}: ${text}`, 'warn');
      }

      /** The form of a geodata source with the address filled in; it asks for the host when it is sent. */
      function add(rec, svc) {
        const url = String(rec[svc.column] || '');
        if (!url) return;
        if (actions.add) { actions.add(svc.family, url, rec); return; }
        D.ensure(['sources'], () => D.require('ui/api/family-dialog')).then((dlg) => dlg.open(null, { group: 'geodata', family: svc.family, values: { baseUrl: url, name: nameOf(rec) }, perHost: true }))
          .then((c) => { if (c && api.onConnector) api.onConnector(c); })
          .catch((err) => overlays.toast.show(String((err && err.message) || err), { kind: 'error' }));
      }

      /**
       * A post's service straight into a dataset: the source is added (consent for its host, as the form would), and a service with
       * one layer is fetched at once; with several the card lets the person pick one first. One press, one errand: a yes to the host
       * holds for the source's calls until it is done (P-2170).
       */
      const fetchLayer = (rec, svc) => consent.during(() => fetchLayerNow(rec, svc));
      async function fetchLayerNow(rec, svc) {
        const url = String(rec[svc.column] || '');
        if (!url || state.busy) return;
        state.busy = rec.id + ':fetch'; state.problems.delete(rec.id); render();
        try {
          const geodata = await D.ensure(['families'], () => D.require('api/families/geodata'));
          const { connector: made, discoveryError } = await geodata.createConnector(svc.family, { baseUrl: url, name: nameOf(rec) }, { perHost: true, keep: false });
          if (!made) throw new Error(discoveryError || t('geodata.err.nolayers'));
          if (api.onConnector) api.onConnector(made);
          const layers = geodata.layerEndpoints(made);
          if (!layers.length) throw new Error(t('geodata.err.nolayers'));
          if (layers.length > 1) { state.picks.set(rec.id, { connector: made, layers, chosen: layers[0].id }); state.busy = ''; render(); return; }
          state.busy = ''; await fetchIntoNow(rec, made, layers[0]);
          return;
        } catch (err) {
          if (!(err && err.name === 'ConsentError')) problem(rec, url, err);
        }
        state.busy = ''; render();
      }
      /** The chosen layer's first page as a dataset. */
      const fetchInto = (rec, made, ep) => consent.during(() => fetchIntoNow(rec, made, ep));
      async function fetchIntoNow(rec, made, ep) {
        if (state.busy) return;
        state.busy = rec.id + ':fetch'; state.problems.delete(rec.id); render();
        try {
          const table = await runner.fetchTable(made, ep, {}, { firstPageOnly: true });
          const meta = await runner.toDataset(table, { name: ep.name || rec.titel || made.name, source: runner.describeSource(made, ep, {}, table) });
          state.picks.delete(rec.id);
          const more = !!(table.meta && (table.meta.truncated || table.meta.hasMore));
          overlays.toast.show(t(more ? 'geoportal.fetched.more' : 'geoportal.fetched', { n: i18n.formatNumber(table.rows.length), name: meta.name }), { kind: 'ok' });
          log(t('geoportal.fetched', { n: i18n.formatNumber(table.rows.length), name: meta.name }), 'ok');
          if (actions.fetched) actions.fetched(meta);
        } catch (err) {
          if (!(err && err.name === 'ConsentError')) problem(rec, String(made.baseUrl || ''), err);
        }
        state.busy = ''; render();
      }
      function pickBlock(rec, pick) {
        const sel = /** @type {any} */ (h('dm-select', { label: t('geoportal.fetch.layer'), inline: true, 'data-geoportal-layer': '' }));
        sel.options = pick.layers.map((e) => ({ value: e.id, label: e.name }));
        sel.value = pick.chosen;
        sel.addEventListener('change', () => { pick.chosen = sel.value; });
        return h('div', { class: 'dm-row-end', 'data-geoportal-pick': rec.id }, sel,
          basic.button({ label: t('geoportal.fetch.go'), icon: 'download', size: 'sm', title: t('geoportal.fetch.go.hint'), loading: busyAt(rec.id + ':fetch'), 'data-geoportal-fetch-go': '',
            onClick: () => fetchInto(rec, pick.connector, pick.layers.find((e) => e.id === pick.chosen) || pick.layers[0]) }));
      }

      /** Fetch a file (consent for its host) and hand it to the import wizard. */
      async function download(rec, url) {
        if (state.busy) return;
        state.busy = rec.id + ':file:' + url; state.problems.delete(rec.id); render();
        try {
          const file = await D.require('io/url-import').fetchFile(url, { perHost: true });
          if (actions.open) actions.open(file, url);
          else window.open(String(url), '_blank', 'noopener');
        } catch (err) {
          if (!(err && err.name === 'ConsentError')) problem(rec, url, err);
        }
        state.busy = ''; render();
      }

      /** Read an ATOM feed (consent for its host) and list its files under the post. */
      async function openFeed(rec, url) {
        if (state.busy) return;
        state.busy = rec.id + ':feed:' + url; state.problems.delete(rec.id); render();
        try {
          const file = await D.require('io/url-import').fetchFile(url, { perHost: true });
          const feed = atomFeed(await file.text(), url);
          state.feeds.set(rec.id, Object.assign({ url }, feed));
        } catch (err) {
          if (!(err && err.name === 'ConsentError')) problem(rec, url, err);
        }
        state.busy = ''; render();
      }

      /** The WMS service's layers (a WMTS's when the post has no WMS; consent for its host), then the first one on a small map in the card. */
      async function showMap(rec) {
        const wmts = !rec.wms && !!rec.wmts;
        const url = String(rec.wms || rec.wmts || '');
        if (!url || state.busy) return;
        state.busy = rec.id + ':map'; state.problems.delete(rec.id); render();
        // The map's own element: a yes to the host holds for its layers and its tiles while the map is open (P-2170).
        const mapEl = h('div', { class: 'dm-geoportal-map', 'data-geoportal-map': rec.id });
        try {
          let layers; let reader = null; let service = null;
          if (wmts) {
            const ogcTiles = await tilesApi();
            reader = ogcTiles.client({ perHost: true, openView: mapEl });
            service = await ogcTiles.discover(ogcTiles.isWmts(url) ? url : ogcTiles.wmtsCapabilities(url), reader);
            layers = service.sources.map((s) => ({ id: s.id, name: s.title, source: s }));
          } else layers = await leaflet.wmsLayers(url, { perHost: true, openView: mapEl });
          const entry = { url, layers, layer: layers[0].id, handle: null, wmts, reader, service, el: mapEl };
          const old = state.maps.get(rec.id);
          if (old && old.handle) old.handle.finalize();
          state.maps.set(rec.id, entry);
          state.busy = ''; render();
          await drawMap(rec, entry);
          return;
        } catch (err) {
          if (!(err && err.name === 'ConsentError')) problem(rec, url, err);
        }
        state.busy = ''; render();
      }
      /** Draw the chosen layer of a post's WMS over the counties (bundled, nothing fetched for them). */
      async function drawMap(rec, entry) {
        if (entry.handle) { entry.handle.finalize(); entry.handle = null; }
        const chosen = entry.layers.find((l) => l.id === entry.layer) || {};
        const name = chosen.name || entry.layer;
        let layers;
        if (entry.wmts) {
          // The layer's first tile set in Web Mercator; one the map cannot draw says why.
          try {
            const ogcTiles = await tilesApi();
            const sets = await ogcTiles.tilesets(chosen.source, entry.reader);
            const r = await ogcTiles.resolve(sets[0], entry.service, entry.reader);
            layers = [leaflet.tilesLayer({ template: r.template, minNativeZoom: r.minNativeZoom, maxNativeZoom: r.maxNativeZoom, attribution: r.attribution, url: entry.url, collection: entry.layer, title: name }, name)];
          } catch (err) { problem(rec, entry.url, err); render(); return; }
        } else layers = [leaflet.wmsLayer({ url: entry.url, layers: entry.layer, transparent: true }, name)];
        const lan = leaflet.boundaryLayer('lan');
        if (lan) layers.push(Object.assign(lan, { style: Object.assign({}, lan.style, { fillOpacity: 0 }) }));
        // The address came from the catalogue: the map asks for its host (viz/leaflet `received`), not for background maps at large.
        const chart = { map: { basemap: 'none', layers, legend: false, received: true } };
        try {
          entry.handle = await olMap.create(entry.el, chart, Object.assign({ height: 280 }, api.tileFactory ? { tileFactory: api.tileFactory } : {}));
          if (entry.handle.info.basemapDenied) { entry.denied = true; render(); }
        } catch (err) { problem(rec, entry.url, err); render(); }
      }
      function closeMaps() { for (const m of state.maps.values()) if (m.handle) m.handle.finalize(); state.maps.clear(); }

      const open = (url) => window.open(String(url), '_blank', 'noopener');
      const busyAt = (key) => state.busy === key;

      function feedList(rec, feed) {
        const items = feed.entries.flatMap((e) => e.files.map((f) => h('li', { class: 'dm-row-wrap', 'data-atom-file': f.url },
          h('span', { class: 'dm-truncate', text: e.title || f.title || f.url }),
          basic.button({ label: fetchLabel(f), icon: 'download', size: 'sm', title: f.url, loading: busyAt(rec.id + ':file:' + f.url), onClick: () => download(rec, f.url) })))
          .concat(e.feeds.map((f) => h('li', { class: 'dm-row-wrap', 'data-atom-feed': f.url },
            h('span', { class: 'dm-truncate', text: e.title || f.title || f.url }),
            basic.button({ label: t('geoportal.atom.open'), icon: 'folder-open', size: 'sm', variant: 'ghost', title: f.url, loading: busyAt(rec.id + ':feed:' + f.url), onClick: () => openFeed(rec, f.url) })))));
        return h('div', { class: 'dm-stack-sm dm-geoportal-feed', 'data-atom': feed.url },
          h('p', { class: 'dm-help dm-xs', text: t('geoportal.atom.title', { title: feed.title || feed.url }) }),
          items.length ? h('ul', { class: 'dm-geoportal-links' }, items) : h('p', { class: 'dm-help dm-xs', text: t('geoportal.atom.empty') }));
      }
      function mapBlock(rec, entry) {
        const sel = /** @type {any} */ (h('dm-select', { label: t('geoportal.map.layer'), inline: true }));
        sel.options = entry.layers.map((l) => ({ value: l.id, label: l.name }));
        sel.value = entry.layer;
        sel.addEventListener('change', () => { entry.layer = sel.value; drawMap(rec, entry); });
        return h('div', { class: 'dm-stack-sm' }, entry.layers.length > 1 ? sel : null, entry.el,
          entry.denied ? h('p', { class: 'dm-help dm-xs', text: t('geoportal.map.denied') }) : null);
      }

      /** What a post is, in the reader's words; the catalogue's other kinds are named by typeWords (J170). @param {any} rec */
      function kindOf(rec) {
        const said = String(rec.typ || '').split(',').map((x) => x.trim().toLowerCase());
        return said.includes('service') ? 'service' : said.includes('series') ? 'series' : said.some((x) => x === 'dataset' || x === 'nongeographicdataset') ? 'dataset' : '';
      }
      /**
       * A post's actions (G645): the one that brings the most (its layer, its file, its files, the map) as a button, the rest in a
       * menu over the real buttons (ui/menu itemsOf), which keep their hooks. @param {any[]} buttons
       */
      function actionRow(buttons) {
        const rank = (b) => { const i = MAIN.findIndex((x) => b.hasAttribute(x)); return i < 0 ? MAIN.length : i; };
        const main = buttons.slice().sort((a, b) => rank(a) - rank(b))[0]; const rest = buttons.filter((b) => b !== main);
        if (!rest.length) return h('div', { class: 'dm-row-wrap' }, main);
        const more = /** @type {any} */ (h('dm-menu-button', { label: t('common.more'), icon: 'more-horizontal', 'icon-only': true, size: 'sm', title: t('geoportal.more.hint'), 'data-geoportal-actions': '' }));
        more.items = () => D.require('ui/menu').itemsOf(rest);
        return h('div', { class: 'dm-row-wrap' }, main, more, h('div', { hidden: true }, rest), rest.some((b) => b.hasAttribute('loading')) ? h('dm-progress', { indeterminate: true, label: t('common.loading') }) : null);
      }
      function card(rec) {
        const kind = kindOf(rec);
        const abstract = String(rec.beskrivning || '');
        const buttons = [];
        for (const svc of SERVICES) if (rec[svc.column]) buttons.push(basic.button({ label: t(svc.key), icon: 'plus', size: 'sm', title: t('geoportal.add.hint', { url: String(rec[svc.column]) }), 'data-geoportal-add': svc.family, onClick: () => add(rec, svc) }));
        // The first service the post has, fetched straight into a dataset.
        const direct = SERVICES.find((svc) => rec[svc.column]);
        if (direct) buttons.push(basic.button({ label: t('geoportal.fetch'), icon: 'download', size: 'sm', title: t('geoportal.fetch.hint', { url: String(rec[direct.column]) }), 'data-geoportal-fetch': direct.family, loading: busyAt(rec.id + ':fetch'), onClick: () => fetchLayer(rec, direct) }));
        if (rec.nedladdning) buttons.push(basic.button({ label: fetchLabel({ url: String(rec.nedladdning), type: '' }), icon: 'download', size: 'sm', title: t('geoportal.download.hint', { url: String(rec.nedladdning) }), 'data-geoportal-download': '', loading: busyAt(rec.id + ':file:' + rec.nedladdning), onClick: () => download(rec, String(rec.nedladdning)) }));
        if (rec.atom) buttons.push(basic.button({ label: t('geoportal.atom.list'), icon: 'folder-open', size: 'sm', title: t('geoportal.atom.hint', { url: String(rec.atom) }), 'data-geoportal-atom': '', loading: busyAt(rec.id + ':feed:' + rec.atom), onClick: () => openFeed(rec, String(rec.atom)) }));
        if (rec.wms) buttons.push(basic.button({ label: t('geoportal.map'), icon: 'map', size: 'sm', title: t('geoportal.map.hint', { url: String(rec.wms) }), 'data-geoportal-map-button': '', loading: busyAt(rec.id + ':map'), onClick: () => showMap(rec) }));
        if (rec.wms) buttons.push(basic.button({ label: t('geoportal.copy.wms'), icon: 'copy', size: 'sm', variant: 'ghost', title: t('geoportal.copy.wms.hint'), onClick: () => copy(rec.wms) }));
        if (!rec.wms && rec.wmts) buttons.push(basic.button({ label: t('geoportal.map'), icon: 'map', size: 'sm', title: t('geoportal.map.hint', { url: String(rec.wmts) }), 'data-geoportal-map-button': 'wmts', loading: busyAt(rec.id + ':map'), onClick: () => showMap(rec) }));
        if (rec.metadata) buttons.push(basic.button({ label: t('geoportal.metadata'), icon: 'external-link', size: 'sm', variant: 'ghost', title: t('geoportal.metadata.hint'), onClick: () => open(rec.metadata) }));
        let links = [];
        try { links = rec.lankar ? JSON.parse(String(rec.lankar)) : []; } catch (_e) { links = []; }
        const known = new Set([rec.wfs, rec.ogc_api, rec.arcgis, rec.wms, rec.wmts, rec.nedladdning, rec.atom].filter(Boolean).map(String));
        const pick = state.picks.get(rec.id);
        const other = links.filter((l) => l && l.url && !known.has(String(l.url)));
        const trouble = state.problems.get(rec.id);
        const feed = state.feeds.get(rec.id);
        const map = state.maps.get(rec.id);
        const shut = [direct && rec[direct.column], rec.nedladdning, rec.atom, rec.wms, rec.wmts].find((u) => u && state.shut.has(hostOf(u)));
        const restricted = rec.begransad === true || rec.begransad === 'true' || rec.begransad === 1;
        return h('div', { class: 'dm-card dm-stack-sm dm-geoportal-card', 'data-geoportal-post': String(rec.id || '') },
          h('div', { class: 'dm-row-wrap' }, h('strong', { text: String(rec.titel || rec.id || '') }), kind ? h('dm-badge', { text: t('geoportal.kind.' + kind), 'data-geoportal-kind': kind }) : rec.typ ? h('dm-badge', { text: typeWords(rec.typ) }) : null,
            shut ? h('dm-badge', { kind: 'warn', text: t('geoportal.shut'), title: t('geoportal.shut.hint', { host: hostOf(shut) }), 'data-geoportal-shut': '' }) : null,
            restricted ? h('dm-badge', { kind: 'warn', text: t('geoportal.restricted'), 'data-tip': rec.villkor ? String(rec.villkor) : t('geoportal.restricted.hint'), 'data-geoportal-restricted': '' }) : null),
          rec.organisation ? h('p', { class: 'dm-help dm-xs', text: String(rec.organisation) }) : null,
          abstract ? h('p', { class: 'dm-small', text: abstract.length > ABSTRACT_MAX ? abstract.slice(0, ABSTRACT_MAX - 1) + '…' : abstract }) : null,
          restricted && rec.villkor ? h('p', { class: 'dm-help dm-xs', text: t('geoportal.restricted.text', { text: String(rec.villkor).slice(0, 240) }) }) : null,
          buttons.length ? actionRow(buttons) : h('p', { class: 'dm-help dm-xs', text: t('geoportal.noservice') }),
          trouble ? h('div', { class: 'dm-stack-sm', 'data-geoportal-problem': '' }, h('p', { class: 'dm-error dm-small', text: trouble.text }),
            trouble.bridge && actions.bridge ? h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('geoportal.bridge'), icon: 'hard-drive', size: 'sm', title: t('bridge.hint'), onClick: () => actions.bridge() })) : null) : null,
          pick ? pickBlock(rec, pick) : null,
          feed ? feedList(rec, feed) : null,
          map ? mapBlock(rec, map) : null,
          other.length ? h('details', { class: 'dm-more' }, h('summary', { text: t('geoportal.links', { n: other.length }) }), h('ul', { class: 'dm-geoportal-links' }, other.slice(0, 20).map((l) => h('li', null, l.protocol ? h('span', { class: 'dm-muted dm-xs', text: linkWords(l.protocol) + ': ', 'data-tip': String(l.protocol) }) : null, h('a', { href: String(l.url), target: '_blank', rel: 'noopener', class: 'dm-break', text: String(l.name || l.url) }))))) : null);
      }
      async function copy(text) {
        try { await navigator.clipboard.writeText(String(text)); overlays.toast.show(t('geoportal.copied'), { kind: 'ok' }); }
        catch (_err) { overlays.toast.show(String(text), { timeout: 15000 }); }
      }

      function render() {
        const field = api.field !== false;
        const input = /** @type {any} */ (h('dm-input', { label: t('geoportal.query'), placeholder: t('geoportal.query.placeholder') }));
        input.value = state.q;
        input.addEventListener('input', () => { state.q = input.value; });
        input.addEventListener('keydown', (e) => { if (/** @type {KeyboardEvent} */ (e).key === 'Enter') search(); });
        const only = /** @type {any} */ (h('dm-switch', { label: t('geoportal.fetchable'), title: t('geoportal.fetchable.hint'), 'data-geoportal-fetchable': '' }));
        only.checked = state.fetchable;
        only.addEventListener('change', () => { state.fetchable = !!only.checked; if (state.rows) search(); });
        const nodes = [
          field ? h('div', { class: 'dm-row-end dm-geoportal-search' }, input, basic.button({ title: t('tip.geoportal.search'), label: t('geoportal.search'), icon: 'search', variant: 'primary', loading: state.loading, onClick: search })) : null,
          only,
          field ? h('p', { class: 'dm-help', text: t('geoportal.help') }) : state.loading ? h('dm-progress', { indeterminate: true, label: t('common.loading') }) : null,
        ];
        if (state.error) nodes.push(h('p', { class: 'dm-error dm-small', text: state.error }), consentWay.button(state.error, search),
          // The error names Fler alternativ for a proxy: here it is, on the page that failed.
          state.unreached ? h('details', { class: 'dm-more', open: true, 'data-geoportal-more': '' }, h('summary', { text: t('common.more') }), proxyField()) : null);
        if (state.rows) {
          nodes.push(h('p', { class: 'dm-help', text: state.rows.length ? t('geoportal.result', { shown: i18n.formatNumber(state.rows.length), total: i18n.formatNumber(state.total) }) : t('geoportal.empty') }));
          nodes.push(h('div', { class: 'dm-stack-sm dm-fill dm-geoportal-list' }, state.rows.map(card)));
        }
        leave();
        replace(el, nodes.filter(Boolean));
        back();
        if (field && !state.rows && !state.loading) requestAnimationFrame(() => { try { input.focus(); } catch (_e) { /* ignore */ } });
      }
      function start() { render(); }
      function destroy() { if (abort) abort.abort(); closeMaps(); }
      /** Out of sight: nothing goes on, and the word, the hits and the switch stay for the next visit. */
      function rest() { const drawn = state.maps.size; destroy(); if (drawn) render(); }
      return { el, start, leave, back, rest, destroy, state, search, connector: connector.id };
    }
    return { create, atomFeed, proxyField };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The orthophotos in the maps' choice of background map (decision B-64), shared by the map in Bearbeta, the map views in
 * Visualisera, the plan map and the place of a new building: the choices for a grid and an area, and the key that a provider
 * asks for, entered in the credentials panel (ui/api/auth-panel) and kept in api/secrets. Choosing an orthophoto contacts
 * nothing; the map asks the consent for background maps before its first tile.
 * Sweden's orthophoto (Lantmäteriet's files, api/orthophoto-cog) is one image over what the map shows: `drawView` reads it when
 * the person chose it or asked for the view, after the consent for API fetches and with the key of the connector
 * lantmateriet-stac, and lays it under the features; a map drawn again over the same view takes the image read before. When
 * Lantmäteriet's file host refuses the key's token, the credentials panel asks for the Geotorget login (once a session; after a
 * cancel the message has a button for it).
 * The image a map shows in Web Mercator can be kept as a dataset of the kind raster (`saveView`, the button *Spara ortofotot*,
 * data/raster fromView): from the image already read, with its attribution and licence, and without the key. Rasters in the
 * workspace are offered as an offline background (`rasterChoices`), drawn from their own pictures.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/viz/basemap-choice', ['ui/base', 'ui/basic', 'ui/overlays', 'ui/api/auth-panel', 'viz/orthophotos', 'api/connectors', 'api/auth', 'api/orthophoto-cog', 'api/topo-map', 'data/datasets', 'data/kinds'], (base, basic, overlays, authPanel, orthophotos, connectors, auth, cog, topo, datasets, kinds) => {
    const { h, t } = base;

    /**
     * The orthophoto choices {value, label} for a map: those that can be drawn in its grid (an EPSG code, 0 or missing for
     * Web Mercator) and, when a box {minX, minY, maxX, maxY} in degrees is given, those that cover it.
     * @param {{grid?: number, box?: any}} [where] @returns {Promise<Array<{value: string, label: string}>>}
     */
    async function options(where = {}) {
      let list = [];
      try { list = await orthophotos.list(); } catch (err) { D.log('basemaps', err); return []; }
      const code = where.grid || 3857;
      return orthophotos.covering(list, where.box || null).filter((b) => orthophotos.sourceFor(b, code)).map((b) => ({ value: b.id, label: t('map.basemap.' + b.id) }));
    }

    /**
     * Make a chosen background map ready: an orthophoto that needs a key asks for it once per session (or unlocks a saved
     * one). Resolves true when the map can be drawn with it, false when the person cancelled.
     * @param {string} id the background map's id @param {{title?: string, help?: string}} [words] what the key is for, when it is another product under the same key
     */
    async function ensure(id, words = {}) {
      if (!orthophotos.isPreset(id)) return true;
      const preset = await orthophotos.get(id);
      if (!preset) return false;
      if (orthophotos.ready(preset)) return true;
      let connector;
      if (preset.key.connector) {
        connector = await keyConnector(preset, words.help);
        if (!connector) return false;
      } else connector = orthophotos.connector(preset, t('map.basemap.key.help', { name: preset.name, publisher: preset.publisher, host: hostOf(preset) }));
      let panel = null;
      const done = await overlays.dialog.open({
        title: words.title || t('map.basemap.key', { name: t('map.basemap.' + preset.id) }),
        help: 'kartor#ortofoton-och-andra-bilder',
        body: (finish) => {
          panel = authPanel.create(connector, { onChange: () => { if (orthophotos.ready(preset)) finish(true); } });
          return h('div', { class: 'dm-stack-sm', 'data-basemap-key': preset.id }, panel.el,
            words.title ? null : h('p', { class: 'dm-help dm-xs', text: t('map.basemap.licence', { attribution: orthophotos.attributionText(preset) }) }));
        },
        actions: [{ label: t('common.cancel'), value: false }],
      });
      if (panel) panel.destroy();
      return done === true && orthophotos.ready(preset);
    }
    /**
     * Reads heights from Lantmäteriet's height model (api/heights); without the key, which is the orthophoto's, the same dialog asks for it
     * where the person is and the heights are read then (G543). Let go of, it throws with `code` nokey, which is nothing to tell.
     * @template T @param {() => Promise<T>} read @returns {Promise<T>}
     */
    async function withHeightKey(read) {
      try { return await read(); } catch (err) {
        if (!err || /** @type {any} */ (err).code !== 'key') throw err;
        if (!(await ensure('ortho-se', { title: t('heights.key'), help: 'heights.key.help' }))) throw Object.assign(new Error(String(/** @type {any} */ (err).message)), { code: 'nokey' });
        return read();
      }
    }
    /**
     * The text of a background map read per view, by its key under `ortho.se.` (the orthophoto) or `topo.se.` (the topographic
     * map, F515 c). @param {any} preset @param {string} key @param {any} [params]
     */
    function say(preset, key, params) { return t((preset && preset.service === 'gpkg' ? 'topo.se.' : 'ortho.se.') + key, params); }
    /**
     * The label and tip of the button that reads a background map for the view, by the map's id, the note while nothing is read,
     * and whether the image can be kept as a raster (the orthophoto's, not the topographic map's).
     * @param {string} id @returns {{label: string, hint: string, idle: string, keep: boolean}}
     */
    function viewLabels(id) {
      const preset = orthophotos.cached().find((b) => b.id === id);
      return { label: say(preset, 'load'), hint: say(preset, 'load.hint'), idle: say(preset, 'idle'), keep: !preset || preset.service !== 'gpkg' };
    }
    /** Sweden: the Lantmäteriet connector for the credentials panel, the same key as the height model's, with the map's help. */
    async function keyConnector(preset, help = '') {
      const own = await connectors.get(preset.key.connector);
      return own ? Object.assign({}, own, { auth: Object.assign({}, own.auth, { help: help ? t(help, { hosts: hostsOf(own).join(', ') }) : say(preset, 'key.help', { hosts: hostsOf(own).join(', ') }), signupUrl: preset.key.signupUrl }) }) : null;
    }
    /** Whether the person cancelled the file host's login in this session: then it is not asked again by itself. */
    let loginDeclined = false;
    /**
     * Sweden's file host refused the key's token: the credentials panel with the file host's login (Geotorget's user name and
     * password). Asked by itself once a session; `again` is the person's own button. Resolves true when the login is entered.
     * @param {any} preset @param {{again?: boolean}} [opts]
     */
    async function askLogin(preset, opts = {}) {
      if (loginDeclined && !opts.again) return false;
      const connector = preset.key && preset.key.connector ? await keyConnector(preset) : null;
      if (!connector) return false;
      const ok = await authPanel.askFileLogin(connector, { why: say(preset, 'login.why', { host: auth.fileLoginHosts(connector).join(', ') }), attrs: { 'data-ortho-login': preset.id } });
      if (!ok) loginDeclined = true;
      return ok;
    }
    function hostOf(preset) { try { return new URL(orthophotos.sourceFor(preset, 3857).url).host; } catch (_e) { return ''; } }
    /** The hosts a connector's key goes to: the token's and the file host's. */
    function hostsOf(connector) {
      const out = [];
      try { if (connector.auth && connector.auth.tokenUrl) out.push(new URL(connector.auth.tokenUrl).host); } catch (_e) { /* no token address */ }
      return out.concat((connector.files && connector.files.hosts) || []);
    }

    /** A sentence for a map that drew without its orthophoto because the key is missing (`info.basemapKey`), or ''. */
    function keyNotice(info) {
      return info && info.basemapKey ? t('map.basemap.key.missing', { name: t('map.basemap.' + info.basemapKey) }) : '';
    }

    /**
     * Tell the person that a map drew without its orthophoto for want of a key, with a button that asks for the key and then
     * calls `redraw`. Does nothing when the key was not missing.
     * @param {any} info the map's info @param {() => any} redraw
     */
    function notifyKey(info, redraw) {
      const id = info && info.basemapKey;
      if (!id) return;
      overlays.toast.show(keyNotice(info), { kind: 'warn', timeout: 12000, action: { label: t('map.basemap.key.enter'), onClick: () => { ensure(id).then((ok) => { if (ok) redraw(); }).catch((err) => D.require('ui/overlays').failed(null, err)); } } });
    }

    // ---- Sweden: one image for the view ---------------------------------------------------------------------
    /** True when a background map id is drawn as one image over the view (Sweden's files), not as tiles. @param {string} id */
    function isView(id) { return orthophotos.isView(orthophotos.cached().find((b) => b.id === id)); }
    /** Images read in this session by background map, grid and box, so that a map drawn again over the same view reads nothing anew. */
    const images = new Map();
    const KEEP = 4;
    function remember(key, result) {
      images.set(key, result);
      while (images.size > KEEP) { const first = images.keys().next().value; cog.release(images.get(first)); images.delete(first); }
    }
    const boxKey = (id, grid, box) => id + ':' + grid + ':' + box.map((v) => v.toFixed(5)).join(',');

    /**
     * Sweden's orthophoto under the features of a map whose background map is it (`handle.info.basemapView`). An image read
     * before for the same view and grid is laid again without contacting anything; a new one is read only with `load` (the
     * person chose the orthophoto or asked for the view). Problems are told in a toast: a missing key with the button that asks
     * for it (then `redraw`), a view that is too large or outside Sweden, a refused consent or file, a file host that wants the
     * Geotorget login (asked in the credentials panel while reading, once a session; then the toast's button asks for it).
     * @param {any} handle the map's handle in OpenLayers (viz/ol-map, viz/ol-plan: `viewBox`, `pixelsOf`, `showImage`, `alive`)
     * @param {{load?: boolean, minSide?: number, redraw?: () => any, quiet?: boolean}} [opts] quiet: no toasts (the caller says it)
     * @returns {Promise<string>} 'drawn', 'kept', 'idle' (not read without the person's action), 'key', 'large', 'outside', 'none',
     *   'denied', 'login', 'failed', or '' when the map's background is no such orthophoto
     */
    async function drawView(handle, opts = {}) {
      const id = handle && handle.info && handle.info.basemapView;
      if (!id) return '';
      const preset = await orthophotos.get(id);
      if (!preset) return '';
      const map = handle.map;
      // The map says its view (widened to `minSide` metres a side) and lays the image itself.
      const grid = handle.code === 3006 ? 3006 : 3857;
      const box = handle.viewBox(opts.minSide || 0);
      const key = boxKey(id, grid, box);
      let result = images.get(key) || null;
      let status = result ? 'kept' : 'drawn';
      const tell = (text, kind, action) => { if (!opts.quiet) overlays.toast.show(text, Object.assign({ kind, timeout: 9000 }, action ? { action } : {})); };
      const again = opts.redraw || (() => drawView(handle, Object.assign({}, opts, { load: true })));
      if (!result) {
        if (!opts.load) return orthophotos.ready(preset) ? 'idle' : 'key';
        // Without the key nothing is contacted; the map's own drawing has already said so when it knew (`info.basemapKey`).
        if (!orthophotos.ready(preset)) {
          if (!opts.quiet && handle.info.basemapKey !== id) notifyKey({ basemapKey: id }, again);
          return 'key';
        }
        // The output as large as the box on the screen, in the screen's own pixels.
        const px = handle.pixelsOf(box);
        const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
        const busy = opts.quiet ? null : overlays.toast.show(say(preset, 'loading'), { kind: 'info', timeout: 0 });
        try {
          const how = { grid, width: px.w * dpr, height: px.h * dpr, login: () => askLogin(preset) };
          result = preset.service === 'gpkg' ? await topo.load(box, Object.assign({ preset }, how)) : await cog.load(box, how);
        } catch (err) {
          const code = err && err.name === 'ConsentError' ? 'denied' : (err && err.code) || 'failed';
          if (code === 'denied') tell(say(preset, 'denied'), 'warn');
          else if (code === 'login') tell(String(err.message), 'warn', { label: t('ortho.se.login.enter'), onClick: () => { askLogin(preset, { again: true }).then((ok) => { if (ok) again(); }).catch((e) => D.log('basemaps', e)); } });
          else tell(String((err && err.message) || err), code === 'failed' || code === 'file' || code === 'ranges' ? 'error' : 'warn');
          D.log('basemaps', err);
          return code === 'file' || code === 'ranges' ? 'failed' : code;
        } finally { if (busy) busy.remove(); }
        if (result.needsKey) { if (!opts.quiet) notifyKey({ basemapKey: id }, again); return 'key'; }
        remember(key, result);
      }
      // The map may have been closed while the image was read.
      if (!handle.alive()) return status;
      // Lantmäteriet's terms: the product, © Lantmäteriet, the year, that the image was processed (resampled and placed on the
      // map) and the licence.
      const attribution = orthophotos.attributionHtml(Object.assign({}, preset, { attribution: `${result.attribution}, ${say(preset, 'processed')}` }));
      handle.showImage(result.url, result.bounds, attribution, t('map.basemap.' + id));
      shown.set(map, { result, preset });
      handle.info.basemapImage = { years: result.years, resolution: result.resolution, items: result.items.length, shown: say(preset, 'shown', { years: result.years.join(', '), resolution: base.i18n.formatNumber(result.resolution, { maximumFractionDigits: 2 }) }) };
      return status;
    }

    // ---- the image shown, kept as a raster (B-64) ---------------------------------------------------------------
    /** What each map shows of Sweden's orthophoto: the image read (api/orthophoto-cog) and its preset, set when it is laid. */
    const shown = new WeakMap();
    /** The prefix of a background that is a raster of the workspace (`raster:<id>`). */
    const RASTER = 'raster:';
    /**
     * Whether a map shows an orthophoto that can be kept as a raster: the image read for it in Web Mercator (on a map in SWEREF 99
     * TM the image lies in the files' own grid, which a raster's preview is not).
     * @param {any} handle the map's handle @returns {boolean}
     */
    function savable(handle) {
      const x = handle && handle.map ? shown.get(handle.map) : null;
      // The topographic map (F515 c) is shown, not kept: Spara ortofotot is the orthophoto's.
      return !!(x && x.result && x.result.blob instanceof Blob && Number(x.result.grid) === 3857 && x.preset.service !== 'gpkg');
    }
    /**
     * The orthophoto a map shows, kept as a dataset of the kind raster (data/raster fromView): the image already read, with its
     * attribution and licence and without the key, the token or the files' addresses; nothing is read again. Throws
     * `raster.ortho.none` when the map shows none that can be kept.
     * @param {any} handle the map's handle @param {{name?: string}} [opts] @returns {Promise<any>} the new dataset's meta
     */
    async function saveView(handle, opts = {}) {
      if (!savable(handle)) throw new Error(t('raster.ortho.none'));
      const x = shown.get(handle.map);
      const raster = await D.ensure(['raster'], () => D.require('data/raster'));
      return raster.fromView(x.result, { name: opts.name, preset: x.preset });
    }
    /**
     * The button *Spara ortofotot*, shown beside *Hämta ortofoto för vyn*: it asks the dataset's name, keeps the image the map
     * shows as a raster and says so, with a button that opens it when `onOpen` is given; when the map shows no image to keep, it
     * says what to do first.
     * @param {() => any} getHandle the map's handle now
     * @param {{defaultName?: string, onOpen?: (meta: any) => void, size?: string}} [opts]
     * @returns {HTMLElement}
     */
    function saveButton(getHandle, opts = {}) {
      let busy = false;
      return basic.button({ label: t('raster.ortho.save'), icon: 'save', size: opts.size, title: t('raster.ortho.save.hint'), 'data-ortho-save': '', onClick: async () => {
        if (busy) return;
        const handle = getHandle();
        if (!savable(handle)) { overlays.toast.show(t('raster.ortho.none'), { kind: 'info', timeout: 9000 }); return; }
        const years = (shown.get(handle.map).result.years || []).join(', ');
        const name = await overlays.dialog.prompt(t('import.name'), { title: t('raster.ortho.save'), value: opts.defaultName || t('raster.ortho.name', { years }) });
        if (!name || !name.trim()) return;
        busy = true;
        try {
          const meta = await saveView(handle, { name: name.trim() });
          const open = opts.onOpen ? { action: { label: t('import.open.bearbeta'), onClick: () => opts.onOpen(meta) } } : {};
          overlays.toast.show(t('raster.ortho.saved', { name: meta.name }), Object.assign({ kind: 'ok', timeout: 9000 }, open));
        } catch (err) {
          D.log('basemaps', err);
          overlays.toast.show(String((err && err.message) || err), { kind: 'error' });
        } finally { busy = false; }
      } });
    }
    /**
     * The rasters of the workspace a map can lie on without the net: those the tier shows (platform/tier `kind:raster`) whose
     * extent meets the box {minX, minY, maxX, maxY} in degrees (all of them without a box), as the choices `raster:<id>` of a group
     * of their own, by name.
     * @param {{minX: number, minY: number, maxX: number, maxY: number}|null} [box]
     * @returns {Promise<Array<{value: string, label: string, group: string}>>}
     */
    async function rasterChoices(box) {
      let list = [];
      try { list = await datasets.list(); } catch (err) { D.log('basemaps', err); return []; }
      const meets = (e) => !box || (e[0] <= box.maxX && e[2] >= box.minX && e[1] <= box.maxY && e[3] >= box.minY);
      const group = t('map.basemap.group.rasters');
      return list.filter((d) => kinds.of(d).mapLayer === 'raster' && kinds.shown(d) && d.raster && Array.isArray(d.raster.extent) && d.raster.extent.length === 4 && d.raster.extent.every(Number.isFinite) && meets(d.raster.extent))
        .map((d) => ({ value: RASTER + d.id, label: String(d.name), group }))
        .sort((a, b) => a.label.localeCompare(b.label));
    }

    /** A map in a panel that scrolls: the wheel scrolls the panel past it, and zooms the map once it is chosen (clicked or tabbed to), or with Ctrl. @param {HTMLElement} el what the map is drawn in */
    const calmWheel = (el) => { el.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey && !el.contains(document.activeElement)) e.stopPropagation(); }, { capture: true, passive: true }); return el; };

    return { calmWheel, RASTER, options, ensure, withHeightKey, askLogin, keyNotice, notifyKey, isView, viewLabels, drawView, savable, saveView, saveButton, rasterChoices };
  });
})();

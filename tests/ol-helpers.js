// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Helpers for tests of the plan map in OpenLayers (viz/ol-plan, B-90): the features drawn for a plan object, a choice as a click on
 * one makes it, pointer drags on the map as a mouse makes them, and extents in degrees. Used by the plan tests.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('tests/ol-helpers', [], () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    /**
     * The features drawn and shown for a plan object, found by its identity, each with `fire('click', {originalEvent: {shiftKey}})`
     * (the choice a click on it makes), `options` ({color, fillColor}: the colours it is drawn in) and `extent`.
     * @param {any} view the plan view @param {string} objektid
     */
    function drawnFor(view, objektid) {
      const hd = view.handle;
      const rows = view.state.rows.filter((r) => String(r.objektid) === String(objektid));
      return rows.flatMap((r) => (hd.featureByRow.get(r) || []).filter((f) => hd.isShown(f)).map((f) => ({
        feature: f, row: r,
        fire: (_type, e) => hd.clickFeature(f, { shift: !!(e && e.originalEvent && e.originalEvent.shiftKey) }),
        get options() { const st = hd.styleOf(f); return { color: st.stroke, fillColor: st.fill }; },
        get extent() { return f.getGeometry().getExtent(); },
      })));
    }
    /**
     * Wait until the plan view shows the plan as it is stored: its rows are those of the dataset, and the map has been drawn from
     * them. After a step the dataset has it before the view has; a choice or a drag made in between is dropped by the drawing.
     * @param {any} view the plan view @param {string} id the plan's dataset @param {number} [ms]
     */
    async function settled(view, id, ms = 20000) {
      const datasets = D.require('data/datasets'); const t0 = performance.now();
      const text = (list) => JSON.stringify(list.map(([a, b]) => [String(a), String(b)]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)));
      for (;;) {
        const res = await (await datasets.ensureOpen(id)).engine.exec('select objektid, geometri from data');
        if (!view.redrawing && view.handle && text(view.state.rows.map((r) => [r.objektid, r.geometri])) === text(res[0] ? res[0].values : [])) return;
        if (performance.now() - t0 > ms) throw new Error('timeout waiting for the plan drawn as stored');
        await wait(40);
      }
    }
    /** Whether an extent holds another. */
    const contains = (outer, inner) => outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];
    /** A box in degrees [west, south] to [east, north] as an extent in the map's coordinates. */
    function extentOf(view, sw, ne) {
      const a = view.handle.toMap(sw); const b = view.handle.toMap(ne);
      return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
    }
    /** A pointer event at a point [lon, lat] of the map, as a mouse makes it. */
    function pointer(view, type, lonLat, extra = {}) {
      const map = view.handle.map; const vp = map.getViewport();
      // A frame drawn now, always: a browser window in the background draws none on its own (no animation frames), and the pixel is
      // read from the last frame, which after a fit or a zoom still shows the view before it.
      map.renderSync();
      const px = map.getPixelFromCoordinate(view.handle.toMap(lonLat));
      const r = vp.getBoundingClientRect();
      const ev = new PointerEvent(type, Object.assign({ bubbles: true, cancelable: true, composed: true, clientX: r.left + px[0], clientY: r.top + px[1], pointerId: 7, pointerType: 'mouse', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, view: window }, extra));
      (type === 'pointerup' ? document : vp).dispatchEvent(ev);
    }
    /** A drag on the map from one point [lon, lat] to another, Shift held or not. */
    async function drag(view, from, to, shiftKey = false) {
      pointer(view, 'pointermove', from, { buttons: 0, shiftKey }); await wait(20);
      pointer(view, 'pointerdown', from, { shiftKey }); await wait(20);
      for (let i = 1; i <= 4; i++) { pointer(view, 'pointermove', [from[0] + ((to[0] - from[0]) * i) / 4, from[1] + ((to[1] - from[1]) * i) / 4], { shiftKey }); await wait(20); }
      pointer(view, 'pointerup', to, { shiftKey }); await wait(60);
    }
    /** A click on the map at a point [lon, lat], 300 ms after any other, so that OpenLayers never sees a double click. */
    async function clickAt(view, lonLat, shiftKey = false) {
      await wait(300);
      pointer(view, 'pointermove', lonLat, { buttons: 0, shiftKey }); await wait(20);
      pointer(view, 'pointerdown', lonLat, { shiftKey }); await wait(20);
      pointer(view, 'pointerup', lonLat, { shiftKey }); await wait(350);
    }
    // ---- the maps of geodata (viz/ol-map) and the layers drawn on them ----
    /** A CSS colour (#rrggbb or rgba()) as #rrggbb in lower case. */
    function hexOf(css) {
      const s = String(css || '').trim().toLowerCase();
      if (/^#[0-9a-f]{6}$/.test(s)) return s;
      const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(s);
      return m ? '#' + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('') : s;
    }
    /** The features of a vector layer (or of a group's `source`). */
    const featuresOf = (layer) => (layer.getSource ? layer.getSource().getFeatures() : []);
    /** The colours a feature of a layer is drawn in: {fill, stroke} as #rrggbb (a point's from its marker), and its line dash. */
    function colorsOf(layer, feature) {
      const own = feature.getStyle();
      const st0 = own || layer.getStyleFunction()(feature, 1);
      const st = Array.isArray(st0) ? st0[0] : st0;
      const point = /Point/.test(feature.getGeometry().getType());
      const img = point && st.getImage ? st.getImage() : null;
      const fill = img && img.getFill ? img.getFill() : st.getFill();
      const stroke = img && img.getStroke ? img.getStroke() : st.getStroke();
      return { fill: fill ? hexOf(fill.getColor()) : null, stroke: stroke ? hexOf(stroke.getColor()) : null, width: stroke ? stroke.getWidth() : 0, dash: stroke && stroke.getLineDash() ? stroke.getLineDash().join(' ') : null };
    }
    /** A click on a feature as the map gives it to its layer (shift held or not). */
    function pick(layer, feature, shiftKey = false) { layer.get('dmPick')(feature, { originalEvent: { shiftKey } }, layer); }
    /** Whether a layer is on a map and shows. */
    const shows = (map, layer) => map.getLayers().getArray().includes(layer) && layer.getVisible();
    /** Whether the map's view holds an extent (with a little room for the rounding of a fit). */
    function inView(map, extent) {
      const ol = /** @type {any} */ (globalThis).ol;
      const v = map.getView().calculateExtent(map.getSize());
      return ol.extent.containsExtent(ol.extent.buffer(v, ol.extent.getWidth(v) * 0.02), extent);
    }
    /**
     * A published map's data (viz/leaflet.htmlFor, B-122): the JSON beside the map, {data, tiles: [{url, opts}], view}, or null.
     * @param {string} html @param {string} id
     */
    function publishedSpec(html, id) {
      const doc = new DOMParser().parseFromString(`<!doctype html><body>${html}</body>`, 'text/html');
      const el = doc.getElementById(id + '-spec');
      return el ? JSON.parse(el.textContent || 'null') : null;
    }
    /** The view bar in edit mode, once it has the edit tools (B-129): a plan map's, or with `need` another view's. @param {Element} root @param {string} [need] a tool */
    async function editBar(root, need = 'remove') {
      const t0 = performance.now();
      for (;;) {
        const bar = /** @type {any} */ (root.querySelector('dm-view-bar'));
        if (bar && bar.actions && typeof bar.actions[need] === 'function') return bar;
        if (performance.now() - t0 > 10000) throw new Error('timeout waiting for the edit tools under the map');
        await wait(40);
      }
    }
    /**
     * Run an edit tool under the plan map, once it is on: its button, or where the window is narrow (the tools in the menu
     * Redigera) what the menu runs. @param {Element} root @param {string} id @param {number} [ms]
     */
    async function tool(root, id, ms = 8000) {
      const t0 = performance.now();
      for (;;) {
        const bar = await editBar(root, id);
        if (!bar.status(id).off) {
          bar.sync();
          const b = bar.querySelector(`[data-view-tool="${id}"] button`);
          if (b) b.click(); else bar.run(id);
          return;
        }
        if (performance.now() - t0 > ms) throw new Error('the tool ' + id + ' stays off');
        await wait(40);
      }
    }
    /** Whether an edit tool under the plan map is pressed and whether it is off. @param {Element} root @param {string} id */
    async function toolStatus(root, id) { return (await editBar(root, id)).status(id); }
    /**
     * Why nothing is seen on a canvas: whether it still takes a plain square and a copy of another canvas. One that does not is the browser's own fault
     * (Safari on a machine without a graphics card), and one that does was given nothing by the app. The square stays there: only for an error's words.
     * With the map it is told too whether the picture of its first mark still holds anything: OpenLayers draws it once and keeps it for every map of the page.
     * @param {HTMLCanvasElement|null} c @param {any} [map]
     */
    function whyBlank(c, map) {
      if (!c) return 'no canvas'; const g = /** @type {any} */ (c.getContext('2d')); const says = [];
      const tried = (/** @type {string} */ what, /** @type {() => void} */ draw) => {
        try { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, 4, 4); draw(); says.push(`${what} ${g.getImageData(1, 1, 1, 1).data[3] ? 'is seen' : 'is NOT seen'}`); } catch (err) { says.push(`${what} ${String(err)}`); } finally { g.restore(); }
      };
      tried('a square', () => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, 4, 4); });
      tried('a circle', () => { g.fillStyle = '#ffffff'; g.beginPath(); g.arc(2, 2, 2, 0, 7); g.fill(); });
      tried('a copy', () => { const x = document.createElement('canvas'); x.width = x.height = 4; const y = /** @type {any} */ (x.getContext('2d')); y.fillStyle = '#ffffff'; y.fillRect(0, 0, 4, 4); g.drawImage(x, 0, 0); });
      for (const layer of map ? map.getLayers().getArray().slice() : []) {
        const f = layer.getSource && layer.getSource() && layer.getSource().getFeatures ? layer.getSource().getFeatures()[0] : null; if (!f) continue;
        try {
          const style = [].concat(layer.getStyleFunction()(f, map.getView().getResolution()))[0]; const mark = style.getImage() && style.getImage().getImage(window.devicePixelRatio || 1); if (!mark) { says.push('no mark'); continue; }
          const x = document.createElement('canvas'); x.width = mark.width; x.height = mark.height; const y = /** @type {any} */ (x.getContext('2d')); y.drawImage(mark, 0, 0);
          says.push(`the mark, ${Object.prototype.toString.call(mark)} ${mark.width} x ${mark.height}, ${y.getImageData(0, 0, x.width, x.height).data.some((/** @type {number} */ v) => v) ? 'holds its picture' : 'is EMPTY'}`);
        } catch (err) { says.push(`the mark: ${String(err)}`); }
      }
      return `${c.width} x ${c.height}: ${says.join(', ')}`;
    }
    return { whyBlank, drawnFor, settled, contains, extentOf, pointer, drag, clickAt, hexOf, featuresOf, colorsOf, pick, shows, inView, publishedSpec, editBar, tool, toolStatus };
  });
})();

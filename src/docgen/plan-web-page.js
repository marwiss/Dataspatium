// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The script and the style of a plan's website (docgen/plan-web, P-1260–P-1265). `page` is a standalone function without outer references
 * that the site carries as its file sida.js: it draws the map with OpenLayers from karta.js, lets the map and the text follow each other,
 * answers the site's lasting addresses (#avsnitt/…, #omrade/…), searches, turns themes on and off, tells when the time for comments has
 * run out and prints. The page's text, lists and links work without it. Everything it writes is text, never markup, and it fetches
 * nothing but the pictures of the background map that the municipality chose.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('docgen/plan-web-page', ['docgen/web-find'], (webFind) => {
    /**
     * What stands first in both files (F661): the municipality spreads them with its site, so what the app writes into them is CC BY 4.0,
     * not PolyForm Strict as the app itself. This file, which makes them, keeps the app's licence.
     */
    const NOTICE = '/* SPDX-License-Identifier: CC-BY-4.0\n * From Dataspatium, https://marwiss.github.io/Dataspatium/\n * Free to use, change and share when Dataspatium is named as the source: https://creativecommons.org/licenses/by/4.0/ */\n';
    /** The site's script. @param {any} dt viz/op-symbols' drawTile @param {number} tile the hatch tile's side @param {any} [more] what a detailed plan adds (docgen/plan-web-detail-page) @param {any} finder docgen/web-find's find */
    function page(dt, tile, more, finder) {
      const win = /** @type {any} */ (window); const O = win.ol; const plan = win.dmPlan;
      if (!plan) return;
      const T = plan.texts; const $ = (id) => /** @type {any} */ (document.getElementById(id)); const all = (sel, at) => /** @type {any[]} */ (Array.from((at || document).querySelectorAll(sel)));
      const make = (tag, cls, words) => { const e = document.createElement(tag); if (cls) e.className = cls; if (words) e.textContent = words; return e; };
      const AREA = plan.address || 'omrade'; const KINDS = more ? ['avsnitt', AREA, 'yta', 'plats'].concat(plan.plans ? ['plan'] : []) : ['avsnitt', AREA]; let detail = /** @type {any} */ (null);
      const F = finder(); const fold = F.fold;
      /** What the visitor has chosen, kept in the browser between visits; a browser that keeps nothing goes on without it. */
      const store = { get: (k) => { try { return win.localStorage.getItem('dataspatium-web.' + k) || ''; } catch (_e) { return ''; } }, set: (k, v) => { try { win.localStorage.setItem('dataspatium-web.' + k, v); } catch (_e) { /* not kept */ } } };
      document.documentElement.classList.add('skript');
      const wide = () => win.matchMedia('(min-width: 60em)').matches;
      const still = () => win.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const hashOf = (kind, id) => '#' + kind + '/' + encodeURIComponent(id);
      /** The page's address with this end, kept in the browser's history; a page shown inside another may have none. */
      const addressed = (hash) => { try { history.pushState(null, '', location.href.split('#')[0] + hash); } catch (_e) { /* the page goes on without it */ } };

      // ---- the stage: the time for comments, by the visitor's own calendar -------------------------------------------------
      const stage = $('skede');
      function look() {
        const n = new Date(); const day = [n.getFullYear(), String(n.getMonth() + 1).padStart(2, '0'), String(n.getDate()).padStart(2, '0')].join('-');
        if (!stage) return;
        const state = stage.dataset.till && day > stage.dataset.till ? 'slut' : stage.dataset.fran && day < stage.dataset.fran ? 'snart' : 'nu';
        for (const e of all('[data-nar]')) e.hidden = !e.dataset.nar.split(' ').includes(state);
        stage.dataset.lage = state;
      }
      look();
      document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); });

      // ---- the map --------------------------------------------------------------------------------------------------------------
      const areas = plan.areas; const byId = new Map(); areas.forEach((a, i) => { for (const id of a.ids || [a.id]) if (id && !byId.has(id)) byId.set(id, i); });
      const off = new Set(plan.groups.map((g, i) => (g.on ? -1 : i)).filter((i) => i >= 0)); const marked = new Set();
      let map = null; let layer = null; let marks = null; const featuresOf = new Map();
      const ratio = win.devicePixelRatio || 1; const pats = {}; const styles = new Map();
      const rgba = (c, a) => { const m = /^#([0-9a-f]{6})$/i.exec(c || ''); if (!m) return 'rgba(0,0,0,0)'; const n = parseInt(m[1], 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };
      const pattern = (kind, color) => {
        const key = kind + color; if (pats[key]) return pats[key];
        const s = Math.max(2, Math.round(tile * ratio)); const c = document.createElement('canvas'); c.width = s; c.height = s; dt(c.getContext('2d'), kind, color, s, ratio);
        let made = null; try { made = /** @type {any} */ (c.getContext('2d')).createPattern(c, 'repeat'); } catch (_e) { /* no memory for a canvas (Safari): the colour alone */ }
        return (pats[key] = made || rgba(color, 0.35));
      };
      function styleOf(i) {
        if (styles.has(i)) return styles.get(i);
        const s = plan.symbols[i]; const S = O.style; const stroke = new S.Stroke({ color: s.stroke, width: s.width, lineDash: s.dash || undefined, lineCap: 'butt' }); let out;
        if (s.mark === 'line') out = [new S.Style({ stroke })];
        else if (s.mark === 'point') {
          const fill = new S.Fill({ color: s.fill || s.stroke }); const edge = new S.Stroke({ color: '#222222', width: 1 }); const r = 6;
          out = [new S.Style({ image: s.shape === 'circle' ? new S.Circle({ radius: r, fill, stroke: edge }) : new S.RegularShape({ points: s.shape === 'triangle' ? 3 : 4, radius: r * 1.2, angle: s.shape === 'square' ? Math.PI / 4 : 0, fill, stroke: edge }) })];
        } else {
          out = [new S.Style({ fill: s.edgeOnly ? undefined : new S.Fill({ color: s.fill ? rgba(s.fill, plan.tiles.length ? 0.65 : 1) : 'rgba(0,0,0,0)' }), stroke: s.hatch ? undefined : stroke })];
          if (s.hatch) out.push(new S.Style({ fill: new S.Fill({ color: pattern(s.hatch, s.hatchColor || s.stroke) }), stroke }));
        }
        styles.set(i, out); return out;
      }
      function drawMap() {
        const el = $('kartyta');
        if (!O || !el) { if (el) el.appendChild(make('p', 'not', T.nomap)); return; }
        const tiles = plan.tiles.map((t) => {
          const o = t.opts || {}; const attributions = o.attribution ? [String(o.attribution)] : undefined;
          const className = 'ol-layer bakgrund'; if (o.layers) return new O.layer.Image({ className, source: new O.source.ImageWMS({ url: t.url, params: { LAYERS: o.layers, FORMAT: o.format || 'image/png', TRANSPARENT: !!o.transparent, VERSION: o.version || '1.3.0' }, attributions, ratio: 1 }) });
          return new O.layer.Tile({ className, source: new O.source.XYZ({ url: String(t.url).replace(/\{s\}/g, 'a').replace(/\{r\}/g, ''), attributions, maxZoom: o.maxZoom || 19 }) });
        });
        const source = new O.source.Vector({ features: new O.format.GeoJSON().readFeatures(plan.geo, { featureProjection: 'EPSG:3857' }) });
        for (const f of source.getFeatures()) { const i = f.get('i'); if (!featuresOf.has(i)) featuresOf.set(i, []); featuresOf.get(i).push(f); }
        // A canvas of its own, apart from the background's: one that holds another host's pictures cannot be read back for the print.
        layer = new O.layer.Vector({ className: 'planlager', source, style: (f, r) => (off.has(f.get('g')) ? null : detail ? detail.style(f, r) : styleOf(f.get('s'))) });
        const S = O.style; const halo = new S.Style({ stroke: new S.Stroke({ color: '#ffffff', width: 7 }), zIndex: 1 }); const edge = new S.Style({ stroke: new S.Stroke({ color: plan.mark, width: 3.5 }), fill: new S.Fill({ color: 'rgba(0,0,0,0.06)' }), zIndex: 2 });
        const ring = new S.Style({ image: new S.Circle({ radius: 11, stroke: new S.Stroke({ color: plan.mark, width: 3.5 }) }), zIndex: 2 });
        marks = new O.layer.Vector({ className: 'planlager', source: new O.source.Vector(), style: (f) => (f.get('k') !== undefined ? detail.changeStyle(f) : /Point/.test(f.getGeometry().getType()) ? [ring] : [halo, edge]) });
        // The middle of the map stays on the plan (a detailed plan's or beside it), so that the plan cannot be lost out of sight (P-1736).
        const x = source.getExtent(); const most = Math.max(x[2] - x[0], x[3] - x[1]); const held = O.extent.isEmpty(x) ? {} : { extent: O.extent.buffer(x, detail ? Math.max(500, most) : Math.max(0, 500 - most)), constrainOnlyCenter: true };
        const focused = O.events.condition.focusWithTabindex; const acts = O.interaction.defaults.defaults({ altShiftDragRotate: false, pinchRotate: false, onFocusOnly: true, mouseWheelZoom: false });
        acts.push(new O.interaction.MouseWheelZoom({ condition: (e) => e.originalEvent.ctrlKey || e.originalEvent.metaKey || focused(e) }));
        map = new O.Map({ target: el, layers: tiles.concat([layer], detail ? detail.layers() : [], lettersLayer(), [marks]), controls: O.control.defaults.defaults({ rotate: false, zoomOptions: { zoomInTipLabel: T.zoomin, zoomOutTipLabel: T.zoomout }, attributionOptions: { collapsible: false } }), interactions: acts, view: new O.View(Object.assign({ center: [0, 0], zoom: 2, maxZoom: detail ? 22 : 20 }, held)) });
        // The wheel and one finger move the page until the map has the focus. A mouse's button gives it that before the map is asked, so that the first drag moves the map.
        el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') el.focus({ preventScroll: true }); }, true);
        el.dmMap = map; const button = make('button'); button.type = 'button'; button.id = 'hela'; button.title = T.whole; button.setAttribute('aria-label', T.whole); el.querySelector('.ol-zoom').append(button); hints(el); limit(); if (detail) detail.start(map, source); if (letters) startLetters(); whole(true); map.on('change:size', () => { const s = map.getSize(); limit(); if (!before && kept && s && s[0] && s[1] && (kept === GOING || placeNow() === kept)) again(kept !== GOING); });
        /** What lies at a point of the map, by the pointer or, with the focus on what is told, in its middle by the keyboard. @param {number[]} at @param {number[]} pixel @param {boolean} [focus] */
        const press = (at, pixel, focus) => {
          const hit = []; map.forEachFeatureAtPixel(pixel, (f) => { const i = f.get('i'); if (i !== undefined && !hit.includes(i) && !off.has(f.get('g'))) hit.push(i); }, { hitTolerance: 5, layerFilter: (l) => l === layer });
          if (!hit.length && focus) { spoken(T.nothinghere); return; }
          if (!hit.length) { const had = location.hash.startsWith('#' + AREA + '/'); if (had) addressed(''); if (had || !panel.hidden) clear(); else if (marked.size) mark([]); return; }
          opener = null; if (hit.length === 1) { choose(hit[0], { move: false, read: true, focus }); uncover(at); return; }
          mark(hit); several(hit); if (focus) panel.querySelector('h2').focus({ preventScroll: true }); uncover(at);
        };
        map.on('singleclick', (e) => { if (detail) { opener = null; detail.here(e.coordinate, { address: true, follow: true }); } else press(e.coordinate, e.pixel); });
        el.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || e.target !== el) return; opener = null; if (detail) return; e.preventDefault(); const at = map.getView().getCenter(); const pixel = map.getPixelFromCoordinate(at); if (pixel) press(at, pixel, true); });
        const tag = make('p', 'kartnamn'); tag.setAttribute('aria-hidden', 'true'); tag.hidden = true; el.append(tag); const quit = () => { tag.hidden = true; }; map.on('change:size', quit); el.addEventListener('pointerleave', quit); el.addEventListener('keydown', quit);
        map.on('pointermove', (e) => {
          if (e.dragging || (e.originalEvent && e.originalEvent.pointerType === 'touch')) { quit(); return; } const names = []; let any = false; map.forEachFeatureAtPixel(e.pixel, (f) => { any = true; if (off.has(f.get('g'))) return; const i = f.get('i'); const name = detail ? detail.nameOf(f) : i !== undefined ? areas[i].name : ''; if (name && !names.includes(name)) names.push(name); }, { layerFilter: (l) => l === layer });
          el.style.cursor = any ? 'pointer' : ''; tag.hidden = !names.length; if (!names.length) return; tag.replaceChildren(...names.slice(0, 3).map((x) => make('span', '', x)), ...(names.length > 3 ? [make('span', '', T.andmore.replace('{n}', String(names.length - 3)))] : []));
          const size = map.getSize(); tag.style.left = Math.max(4, Math.min(e.pixel[0] + 14, size[0] - tag.offsetWidth - 4)) + 'px'; tag.style.top = (e.pixel[1] + 18 + tag.offsetHeight > size[1] ? e.pixel[1] - tag.offsetHeight - 8 : e.pixel[1] + 18) + 'px';
        });
        for (const t of tiles) t.getSource().on(['tileloaderror', 'imageloaderror'], () => { const n = $('bakgrundsfel'); if (n) n.hidden = false; });
      }
      /** How much of the map's lower part what is told lies over: nothing where it is a sheet at the foot of the page, or on paper (P-1735). */
      const under = () => (panel.hidden || !wide() || document.body.classList.contains('utskrift') ? 0 : Math.min(panel.offsetHeight + 18, (map.getSize() || [0, 400])[1] * 0.55));
      /** Moves the map up when a place that was pressed came under what is told of it. @param {number[]} at */
      function uncover(at) {
        const p = under() && map.getPixelFromCoordinate(at); if (!p || p[0] < panel.offsetLeft - 12 || p[1] < panel.offsetTop - 12) return; const v = map.getView(); const c = v.getCenter();
        v.animate({ center: [c[0], c[1] - (p[1] - panel.offsetTop + 40) * v.getResolution()], duration: still() ? 0 : 250 });
      }
      /** What was last fitted in view, all or what is chosen, is fitted again when the window changes until somebody moves the map (P-1664). */
      const GOING = 'going'; let kept = /** @type {any} */ (null); let again = /** @type {(now: boolean) => void} */ (() => {});
      /** Room for the note and the buttons, which lie on the map: no plan is under them. */
      const noteRoom = () => { const n = letters && letters.note; if (!n) return 0; const was = n.hidden; n.hidden = false; const down = n.offsetTop + n.offsetHeight + 12; n.hidden = was; return down; };
      const edge = () => { const down = plan.plans ? detail.room() : noteRoom(); return [Math.min(down || 16, (map.getSize() || [0, 400])[1] / 2), 16, 16 + under(), 60]; }; const placeNow = () => { const v = map.getView(); return [v.getResolution()].concat(v.getCenter()).join(' '); };
      /** Fit a part of the map in view. @param {() => any} extentOf @param {() => any} how the view's options for it @param {boolean} [now] without the way there */
      function fitTo(extentOf, how, now) {
        const x = extentOf(); if (O.extent.isEmpty(x)) return; const v = map.getView(); v.cancelAnimations(); again = (at) => fitTo(extentOf, how, at);
        if (now || still()) { v.fit(x, how()); kept = placeNow(); return; }
        const own = again; kept = GOING; v.fit(x, Object.assign({ duration: 400, callback: (done) => { if (again === own) kept = done ? placeNow() : null; } }, how()));
      }
      function whole(now) { fitTo(() => layer.getSource().getExtent(), () => ({ padding: edge() }), now); if (!marked.size && !current) shows(T.whole); }
      /** The plan never gets smaller than a fourth of the map (P-1736). */
      let least = -1; function limit() { const s = map.getSize(); const x = layer.getSource().getExtent(); if (!s || !s[0] || !s[1] || O.extent.isEmpty(x)) return; const v = map.getView(); const z = v.getZoomForResolution(Math.max(1, v.getResolutionForExtent(x, s)) * 4); if (Math.abs(z - least) > 0.01) { least = z; v.setMinZoom(z); } }
      /** How the map is moved and zoomed, told the first time somebody rolls over it without having pressed it (P-1733). */
      function hints(el) {
        const p = make('p', 'karthjalp'); p.hidden = true; el.append(p); const told = new Set(); let timer = 0; const tell = (k) => { if (told.has(k) || el.contains(document.activeElement)) return; told.add(k); p.textContent = T[k]; p.hidden = false; clearTimeout(timer); timer = setTimeout(() => { p.hidden = true; }, 3000); };
        el.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) tell('hint.wheel'); }, { passive: true }); el.addEventListener('touchmove', (e) => { if (e.touches.length === 1) tell('hint.touch'); }, { passive: true }); el.addEventListener('focusin', () => { p.hidden = true; });
      }
      function mark(list) {
        marked.clear(); for (const i of list) marked.add(i);
        if (!map) return;
        put(list.flatMap((i) => featuresOf.get(i) || []));
      }
      /** These features marked on the map, and no others. */
      function put(features) { const s = marks.getSource(); s.clear(); s.addFeatures(features); }
      function fit(list) {
        if (!map) return;
        const x = O.extent.createEmpty(); for (const i of list) for (const f of featuresOf.get(i) || []) O.extent.extend(x, f.getGeometry().getExtent());
        fitTo(() => x, () => ({ padding: [48, 48, 48 + under(), 60], maxZoom: detail ? 19 : 16 }));
      }

      // ---- the areas' names and the land uses' letters -----------------------------------------------------------------------------------------------------
      const coded = plan.symbols.some((s) => s.code); const letters = !detail && (coded || areas.some((a) => a.own)) ? { layer: /** @type {any} */ (null), note: /** @type {any} */ (null) } : null;
      const NAME = '600 13px Arial, Helvetica, sans-serif'; const LINE = 16; const pen = /** @type {any} */ (document.createElement('canvas').getContext('2d'));
      /** A name in lines no wider than this, or null. @param {string} name @param {number} wide */
      function linesOf(name, wide) {
        if (!pen) return null; pen.font = NAME; const lines = []; let most = 0; for (const x of name.split(/\s+/)) { const last = lines.length - 1; const both = last >= 0 ? lines[last] + ' ' + x : x; const w = pen.measureText(both).width; if (last >= 0 && w <= wide) { lines[last] = both; most = Math.max(most, w); continue; } const own = pen.measureText(x).width; if (own > wide || lines.length === 3) return null; lines.push(x); most = Math.max(most, own); }
        return { text: lines.join('\n'), w: most, h: lines.length * LINE };
      }
      function lettersLayer() {
        if (!letters) return []; const S = O.style; const line = [new S.Style({ stroke: new S.Stroke({ color: '#ffffff', width: 3 }) }), new S.Style({ stroke: new S.Stroke({ color: '#000000', width: 1 }) })]; const words = {};
        const wordOf = (code) => words[code] || (words[code] = new S.Style({ zIndex: 1, text: new S.Text({ text: code, font: 'bold 12px Arial, Helvetica, sans-serif', fill: new S.Fill({ color: '#000000' }), stroke: new S.Stroke({ color: '#ffffff', width: 3 }) }) }));
        const nameOf = (code, name) => words[code + '|' + name] || (words[code + '|' + name] = new S.Style({ zIndex: 1, text: new S.Text({ text: (code ? [code, 'bold 12px Arial, Helvetica, sans-serif', '\n', ''] : []).concat(name.split('\n').flatMap((x, i) => (i ? ['\n', ''] : []).concat(x, NAME))), font: NAME, fill: new S.Fill({ color: '#1c2026' }), stroke: new S.Stroke({ color: '#ffffff', width: 4 }) }) }));
        letters.layer = new O.layer.Vector({ className: 'planlager', zIndex: 1, source: new O.source.Vector(), style: (f) => (f.get('name') ? nameOf(f.get('code') || '', f.get('name')) : f.get('code') ? wordOf(f.get('code')) : line) }); return [letters.layer];
      }
      /**
       * Two letters in each area in view that has room for them, beside a smaller one with a line to it where there is a free place, and a
       * word about zooming in for the rest (P-1650). An area that has room for it has its name too, under its letters (P-1734). @returns {boolean} whether the map was there to place them on
       */
      function placeLetters() {
        if (!letters) return true; const size = map.getSize(); const v = map.getView(); if (!size || !size[0] || !size[1] || !map.getPixelFromCoordinate(v.getCenter())) return false;
        const W = 20; const H = 14; const LEAST = 4; const MOST = 60; const res = v.getResolution(); const s = letters.layer.getSource(); const spots = []; const taken = []; const out = []; let left = 0;
        for (const f of layer.getSource().getFeaturesInExtent(v.calculateExtent(size))) {
          const code = plan.symbols[f.get('s')].code || ''; const a = areas[f.get('i')]; const name = a && a.own ? a.name : ''; if ((!code && !name) || off.has(f.get('g'))) continue; const g = f.getGeometry();
          for (const p of g.getPolygons ? g.getPolygons() : g.getInteriorPoint ? [g] : []) { const c = p.getInteriorPoint().getCoordinates(); const at = map.getPixelFromCoordinate([c[0], c[1]]); if (at[0] >= 0 && at[1] >= 0 && at[0] <= size[0] && at[1] <= size[1]) spots.push({ code, name, p, at, w: c[2] / res }); }
        }
        const boxAt = (p) => [p[0] - W / 2, p[1] - H / 2, p[0] + W / 2, p[1] + H / 2]; const free = (b) => !taken.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]); const back = (p) => map.getCoordinateFromPixel(p);
        const write = (p, code) => { taken.push(boxAt(p)); const f = new O.Feature(new O.geom.Point(back(p))); f.set('code', code); out.push(f); };
        // The names first, the largest areas' before the rest: inside the area, and never on the middle of another.
        const named = new Set(); const meets = (b, q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]; spots.sort((a, b) => b.w - a.w);
        for (const x of spots.slice(0, 200)) {
          if (!x.name || x.w < 34) continue; const n = linesOf(x.name, Math.min(x.w - 10, 150)); if (!n) continue; const h = n.h + (x.code ? LINE : 0); const w = Math.max(n.w, x.code ? W : 0) + 6; const b = [x.at[0] - w / 2, x.at[1] - h / 2 - 2, x.at[0] + w / 2, x.at[1] + h / 2 + 2];
          if (b[0] < 0 || b[1] < 0 || b[2] > size[0] || b[3] > size[1] || !free(b) || spots.some((q) => q !== x && meets(b, boxAt(q.at))) || [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]], [x.at[0], b[1]], [x.at[0], b[3]]].some((q) => !x.p.intersectsCoordinate(back(q)))) continue;
          taken.push(b); named.add(x); const f = new O.Feature(new O.geom.Point(back(x.at))); f.set('name', n.text); if (x.code) f.set('code', x.code); out.push(f);
        }
        const small = spots.filter((x) => { if (!x.code || named.has(x)) return false; if (x.w < W || !free(boxAt(x.at))) return true; write(x.at, x.code); return false; });
        // No letters lie on another small area that is to have its own.
        const pins = small.filter((x) => x.w >= LEAST).slice(0, MOST); const clear = (b, own) => !pins.some((q) => q !== own && q.at[0] > b[0] - 2 && q.at[0] < b[2] + 2 && q.at[1] > b[1] - 2 && q.at[1] < b[3] + 2);
        const beside = (x) => {
          for (const far of [22, 34]) for (let k = 0; k < 8; k++) {
            const u = [Math.cos(k * Math.PI / 4), Math.sin(k * Math.PI / 4)]; const p = [x.at[0] + u[0] * far, x.at[1] + u[1] * far]; const b = boxAt(p); const end = [p[0] - u[0] * 10, p[1] - u[1] * 8]; const mid = [(x.at[0] + end[0]) / 2, (x.at[1] + end[1]) / 2];
            if (b[0] < 0 || b[1] < 0 || b[2] > size[0] || b[3] > size[1] || !free(b) || !clear(b, x) || [x.at, mid, end].some((q) => !free([q[0] - 1, q[1] - 1, q[0] + 1, q[1] + 1]))) continue;
            out.push(new O.Feature(new O.geom.LineString([back(x.at), back(end)]))); write(p, x.code); return true;
          }
          return false;
        };
        small.forEach((x, i) => { if (x.w < LEAST || i >= MOST || !beside(x)) left++; });
        s.clear(); s.addFeatures(out); if (letters.note) letters.note.hidden = !left; return true;
      }
      function startLetters() {
        if (coded) { letters.note = make('p', 'kartnotis', T.zoomletters); letters.note.setAttribute('role', 'status'); letters.note.hidden = true; $('kartyta').append(letters.note); }
        // OpenLayers tells of a rest only from its second frame, and a map that nobody touches may have but one.
        const first = () => { map.un('postrender', first); if (!placeLetters()) map.once('postrender', () => setTimeout(first)); }; map.on('postrender', first); map.on('moveend', placeLetters);
      }

      // ---- what is chosen ---------------------------------------------------------------------------------------------------------
      const panel = $('valt'); let quiet = 0; let current = null; let opener = /** @type {any} */ (null);
      panel.addEventListener('keydown', (e) => { if (e.key === 'Escape') { const x = panel.querySelector('button'); if (x) x.click(); } });
      /** Told to who listens, also when it is the same as the last time. */
      const spoken = (words) => { const e = $('kartsvar'); e.textContent = ''; setTimeout(() => { e.textContent = words; }, 50); };
      /** Where the focus goes when what is told is closed: the link it was opened by, if it is still in sight, else the map. */
      const cameFrom = () => (opener && opener.isConnected && opener.getClientRects().length ? opener : $('kartyta'));
      const say = (words) => { const m = $('meddelande'); m.textContent = words || ''; m.hidden = !words; };
      /** What the map shows, in a line of its own over it (P-1730). @param {string} title @param {string} [more] */
      function shows(title, more) { const p = $('kartrubrik'); if (!p || !map) return; p.replaceChildren(make('strong', '', title)); if (more) p.append(' ', more); p.hidden = false; }
      /** A section and its areas, or that it is about the whole plan or about no place. */
      function showsText(art) {
        const names = areasOf(art).map((i) => areas[i].name).filter((x, n, list) => x !== art.dataset.titel && list.indexOf(x) === n); const some = names.slice(0, 3).join(', ') + (names.length > 3 ? ' ' + T.andmore.replace('{n}', String(names.length - 3)) : '');
        shows(art.dataset.titel, art.dataset.omraden ? some : art.dataset.hela !== undefined ? T.aboutwhole : T.aboutnone);
      }
      /** Closes what is told; the section that is read has its areas marked again (P-1738). */
      function clear() { panel.hidden = true; panel.replaceChildren(); mark(current ? areasOf(current) : []); if (current) showsText(current); else shows(T.nochoice); }
      function head(words) {
        const h = make('h2', '', words); h.tabIndex = -1; shows(words);
        const x = make('button', 'knapp', T.close); x.type = 'button'; x.addEventListener('click', () => { const to = cameFrom(); clear(); addressed(''); to.focus({ preventScroll: true }); });
        const row = make('div', 'rad'); row.append(h, x); return row;
      }
      const link = (words, href) => { const a = make('a', '', words); a.href = href; return a; };
      /** An area's facts and the sections that concern it. */
      function show(i, focus) {
        const a = areas[i]; panel.replaceChildren(head(a.name)); about(a, 'h3', panel); panel.scrollTop = 0;
        panel.hidden = false; if (focus) panel.querySelector('h2').focus({ preventScroll: true });
      }
      /** @param {any} a @param {string} level of the heading over its sections @param {any} into */
      function about(a, level, into) {
        const dl = make('dl'); for (const [k, v] of a.facts) dl.append(make('dt', '', k), make('dd', '', v)); into.append(dl); if (detail) detail.facts(a);
        if (a.sections.length) {
          const ul = make('ul'); into.append(make(level, '', T.sections), ul);
          for (const [name, title, inferred] of a.sections) { const li = make('li'); li.append(link(title, hashOf('avsnitt', name))); if (inferred) li.append(' ', make('span', 'liten', T.inferred)); ul.append(li); }
        } else into.append(make('p', 'liten', T.nosections));
        if (a.id) { const b = make('button', 'knapp', T.copy); b.type = 'button'; b.dataset.lank = hashOf(AREA, a.id); b.dataset.titel = a.name; b.setAttribute('aria-label', T.copy + ': ' + a.name); into.append(b); }
      }
      /** Several areas at one place, each with its facts and sections at once (P-1735); its name takes that one alone. */
      function several(list) {
        panel.replaceChildren(head(T.several)); shows(T.several, list.slice(0, 3).map((i) => areas[i].name).join(', ') + (list.length > 3 ? ' ' + T.andmore.replace('{n}', String(list.length - 3)) : ''));
        for (const i of list) { const box = make('section', 'traffad'); const h = make('h3'); const b = make('button', 'lank', areas[i].name); b.type = 'button'; b.addEventListener('click', () => choose(i, { move: false, read: true, focus: true })); h.append(b, make('span', 'liten', ' ' + plan.groups[areas[i].group].label)); box.append(h); about(areas[i], 'h4', box); panel.append(box); }
        panel.scrollTop = 0; panel.hidden = false;
      }
      function choose(i, o) {
        const a = areas[i]; say(''); mark([i]); show(i, o.focus); if (o.move) { clearTimeout(waiting); fit([i]); }
        if (a.id && o.address !== false && location.hash !== hashOf(AREA, a.id)) addressed(hashOf(AREA, a.id));
        // The text follows the map: its first section that the map links, when there is room for both.
        const own = a.sections.find((s) => !s[2] || detail); if (o.read && own && wide()) bring('avsnitt/' + own[0]);
      }
      /** The page to an element: a short way is rolled, so that one sees where one comes, a long one is gone at once (P-1740). @param {any} e @param {boolean} [now] @param {string} [block] */
      const roll = (e, now, block = 'start') => e.scrollIntoView({ block, behavior: now || still() || Math.abs(e.getBoundingClientRect().top) > win.innerHeight * 1.5 ? 'auto' : 'smooth' });
      /** The text to a section or a line of its lists. @param {string} id */
      function bring(id) {
        const e = id ? $(id) : null; if (!e) return; const art = e.closest('article'); quiet = Date.now() + 1200;
        const fold = e.closest('details'); if (fold) fold.open = true; roll(art || e); if (art) paint(art);
      }

      // ---- the text -------------------------------------------------------------------------------------------------------------------
      const articles = all('article[data-omraden]');
      const sectionAt = (name) => { const e = $('avsnitt/' + name); return e ? e.closest('article') : null; };
      const areasOf = (art) => (art.dataset.omraden ? art.dataset.omraden.split(' ').map(Number) : []);
      function paint(art) { if (current) current.classList.remove('vald'); current = art; if (art) { art.classList.add('vald'); here(art); } setTimeout(hold, 0); }

      // ---- the contents, always in reach, with the row of what is read (P-1729) --------------------------------------------------------------
      const side = $('innehall'); const spots = all('article[data-omraden], .bilagt[id]'); const rowOf = new Map(); let row = /** @type {any} */ (null); let opened = /** @type {any} */ (null); const folds = new Map();
      { const at = new Map(all('nav a[href^="#"]', side).map((a) => { let id = a.getAttribute('href').slice(1); try { id = decodeURIComponent(id); } catch (_e) { /* as it is */ } return [id, a]; })); let last = null; for (const e of spots) { last = at.get(e.id) || last; rowOf.set(e, last); } }
      { const chapters = all('nav > ol > li', side).filter((li) => li.querySelector(':scope > ul')); const many = all('nav > ol > li > ul > li', side).length > 8;
        for (const li of chapters) {
          const list = li.querySelector(':scope > ul'); const b = make('button', 'vik'); b.type = 'button'; b.setAttribute('aria-label', T.sectionsin.replace('{name}', () => li.querySelector('a').textContent));
          const fold = (open) => { list.hidden = !open; b.setAttribute('aria-expanded', String(open)); }; fold(!many); b.addEventListener('click', () => { fold(list.hidden); if (opened === li) opened = null; }); li.querySelector('a').after(b); li.classList.add('vikbar'); folds.set(li, fold);
        } }
      /** Marks the row of what is read, unfolds its chapter and folds the one that was unfolded for the row before. */
      function here(e) {
        const a = rowOf.get(e) || null; if (a === row) return; if (row) row.removeAttribute('aria-current'); row = a; if (!a) return; a.setAttribute('aria-current', 'location');
        const li = Array.from(folds.keys()).find((x) => x.contains(a)); if (opened && opened !== li) { folds.get(opened)(false); opened = null; } if (li && li.querySelector(':scope > ul').hidden) { folds.get(li)(true); opened = li; }
        const b = side.getBoundingClientRect(); const q = a.getBoundingClientRect(); if (q.height && (q.top < b.top + 8 || q.bottom > b.bottom - 8)) side.scrollTop += q.top - b.top - b.height / 3;
      }
      const broad = win.matchMedia('(min-width: 75em)'); const beside = () => all('body > *, .delar > *').filter((e) => !e.contains(side) && e.tagName !== 'SCRIPT'); let from = /** @type {any} */ (null);
      /** The contents as a sheet over the page, where there is no room for them beside the map. */
      function sheet(open, back) {
        if (open === side.classList.contains('oppen') || (open && broad.matches)) return; side.classList.toggle('oppen', open); for (const e of beside()) e.inert = open; $('oppnainnehall').setAttribute('aria-expanded', String(open)); document.body.classList.toggle('blad', open);
        if (open) { from = document.activeElement; side.setAttribute('role', 'dialog'); side.setAttribute('aria-modal', 'true'); $('stanginnehall').focus({ preventScroll: true }); const r = row; row = null; if (r) for (const [e, a] of rowOf) if (a === r) { here(e); break; } } else { side.removeAttribute('role'); side.removeAttribute('aria-modal'); if (back && from && from.isConnected) from.focus({ preventScroll: true }); }
      }
      broad.addEventListener('change', () => sheet(false)); $('stanginnehall').addEventListener('click', () => sheet(false, true)); side.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented) sheet(false, true); });
      function read(art, move) { paint(art); themed(art); const list = areasOf(art); mark(list); showsText(art); if (panel.contains(document.activeElement)) cameFrom().focus({ preventScroll: true }); panel.hidden = true; if (move && map) { if (list.length) fit(list); else if (art.dataset.hela !== undefined) whole(false); } }
      const follow = $('folj');
      function followText() {
        if (Date.now() < quiet) return; here(readOf(spots)); if (!follow || !follow.checked) return; const at = readOf(articles); if (at && at !== current) read(at, true);
      }
      /** The last of these that has come up to the line that is read; at the page's end the last one in sight. */
      function readOf(list) {
        const line = (wide() ? 0 : Math.max(0, $('karta').getBoundingClientRect().bottom)) + win.innerHeight * (list === spots && win.scrollY > 0 && win.scrollY + win.innerHeight >= document.documentElement.scrollHeight - 2 ? 0.75 : 0.25); let at = null;
        for (const art of list) { if (art.getBoundingClientRect().top <= line) at = art; else break; }
        return at;
      }
      const reset = $('amnenigen'); const first = plan.groups.map((_g, i) => i).filter((i) => !off.has(i)); let due = first; let mine = false;
      const redraw = () => { if (layer) { layer.changed(); if (letters) placeLetters(); } }; const same = (list) => plan.groups.every((_g, i) => off.has(i) !== list.includes(i));
      /** These themes on the map, and no others. @param {number[]} list */
      function lit(list) { if (same(list)) return; plan.groups.forEach((_g, i) => { if (list.includes(i)) off.delete(i); else off.add(i); }); for (const box of all('[data-lager]')) box.checked = !off.has(Number(box.dataset.lager)); redraw(); }
      /** The themes that belong to a section's chapter, or those the page started with. What the visitor has chosen stays until it is taken back. */
      function themed(art) { if (detail) return; const c = art && art.closest('[data-amnen]'); due = c ? c.dataset.amnen.split(' ').map(Number) : first; if (mine) { mine = !same(due); reset.hidden = !mine; } else lit(due); }
      let waiting = 0; win.addEventListener('scroll', () => { clearTimeout(waiting); waiting = setTimeout(followText, 200); }, { passive: true });
      // A new size of the window moves the text without anybody reading on: the map stays where it was put (P-1664).
      // The section that is read stays where it was on the screen, also when a phone is turned: by its own height when it is read into.
      let reading = /** @type {any} */ (null); let breadth = win.innerWidth; const bottom = () => wide() ? 0 : $('karta').offsetHeight;
      function hold() { if (win.innerWidth !== breadth) return; const b = current && current.getBoundingClientRect(); const line = bottom(); reading = b && b.height && b.bottom > line && b.top < win.innerHeight ? { art: current, by: b.top < line ? (b.top - line) / b.height : 0, gap: Math.max(0, b.top - line) } : null; }
      win.addEventListener('scroll', hold, { passive: true });
      win.addEventListener('resize', () => {
        quiet = Math.max(quiet, Date.now() + 700); if (win.innerWidth === breadth) return; breadth = win.innerWidth; if (!reading || reading.art !== current) return;
        const b = current.getBoundingClientRect(); win.scrollBy(0, b.top - bottom() - (reading.by * b.height || Math.min(reading.gap, 48)));
      });

      // ---- how much is read, and the reader's own size of the text (P-1742) --------------------------------------------------------------------
      const bar = $('last'); const told = $('lastdel');
      function far() { const most = document.documentElement.scrollHeight - win.innerHeight; const p = most > 0 ? Math.max(0, Math.min(100, Math.round(win.scrollY / most * 100))) : 0; bar.hidden = most <= 0; bar.value = p; bar.textContent = p + ' %'; if (told) told.textContent = most > 0 ? T.readpart.replace('{n}', String(p)) : ''; }
      if (bar) { far(); win.addEventListener('scroll', far, { passive: true }); win.addEventListener('resize', far); }
      const SIZES = [90, 100, 115, 130, 150, 175, 200]; let size = Number(store.get('text')); if (!SIZES.includes(size)) size = 100; const main = $('text');
      function sized(tell) { main.style.setProperty('--text', size / 100 + 'em'); for (const b of all('[data-storlek]')) b.setAttribute('aria-disabled', String(SIZES[SIZES.indexOf(size) + Number(b.dataset.storlek)] === undefined)); if (tell) $('storleken').textContent = T.sizenow.replace('{n}', String(size)); }
      for (const b of all('[data-storlek]')) b.addEventListener('click', () => {
        const to = SIZES[SIZES.indexOf(size) + Number(b.dataset.storlek)]; if (to === undefined) return; const seen = b.getBoundingClientRect(); const fixed = current && (seen.bottom < 0 || seen.top > win.innerHeight) ? current : b; const top = fixed.getBoundingClientRect().top; size = to; store.set('text', String(size)); quiet = Date.now() + 700; sized(true); win.scrollBy(0, fixed.getBoundingClientRect().top - top); if (bar) far();
      });
      sized(false);

      /** Open what an address names. A section or area that is no longer in the plan is told, never a silent start page. */
      function go(first) {
        const m = /^#([a-z]+)\/(.+)$/.exec(location.hash);
        if (!m || !KINDS.includes(m[1])) {
          say(''); let own = null; try { own = location.hash.length > 1 ? $(decodeURIComponent(location.hash.slice(1))) : null; } catch (_e) { /* no such mark */ }
          if (own && own.matches('article[data-omraden]')) land(own, first); else if (!first && location.hash) clear(); else if (!first) begin(); return;
        }
        let id = m[2]; try { id = decodeURIComponent(id); } catch (_e) { /* as it is */ }
        quiet = Date.now() + 1200;
        if (m[1] === 'avsnitt') {
          const art = sectionAt(id);
          if (!art) { gone('avsnitt', id); return; }
          say(''); land(art, first); return;
        }
        if (m[1] !== AREA) { if (m[1] === 'yta' && waits('yta', ((plan.alias || {}).yta || {})[id] || id, first)) return; if (!detail.open(m[1], id)) gone(m[1], id); else if (m[1] !== 'plan' || !wide()) $('karta').scrollIntoView({ block: 'start' }); return; }
        const led = ((plan.alias || {})[AREA] || {})[id]; if (waits(AREA, led || id, first)) return; const i = byId.has(id) ? byId.get(id) : byId.has(led) ? byId.get(led) : byId.get(id.toLowerCase());
        if (i === undefined) { gone(AREA, id); return; }
        choose(i, { move: true, address: false, focus: true }); $('karta').scrollIntoView({ block: 'start' });
      }
      /** To a section: its areas on the map, the page at it, and the words that were searched for marked in it. */
      function land(art, now) {
        quiet = Date.now() + 1200; read(art, true); room(); const h = art.querySelector('h2, h3, h4, h5, h6'); { const e = h || art; e.tabIndex = -1; e.focus({ preventScroll: true }); }
        const terms = found && found.href === location.hash ? found.terms : null; found = null; let first = null;
        if (terms) { unmark(); const list = [h, art.querySelector('.brod')].filter(Boolean).flatMap((e) => markWords(e, terms)); if (!h || !terms.every((x) => fold(h.textContent).includes(x))) first = list.find((e) => !h || !h.contains(e)); }
        // A hit far down in a section is what one came for, not its heading.
        if (first && first.getBoundingClientRect().top - art.getBoundingClientRect().top > win.innerHeight * 0.5) roll(first, now, 'center'); else roll(art, now);
      }
      /** Back at the page's start: the section at the line that is read, or the whole plan (P-1738). */
      function begin() { quiet = 0; paint(null); themed(null); clear(); const at = win.scrollY > 0 && follow && follow.checked ? readOf(articles) : null; if (at) read(at, true); if (map && !(at && areasOf(at).length)) whole(false); clearTimeout(waiting); waiting = setTimeout(followText, 200); }
      /** Whether the plan that holds an address is on its way; the address is opened when it has come. */
      function waits(kind, id, first) { const at = location.hash; return !!detail && !!detail.wait && detail.wait(id, (ok) => { if (location.hash !== at) return; if (ok) go(first); else say(T.notloaded); }); }
      function gone(kind, id) {
        paint(null); clear(); const was = (plan.before[kind] || {})[id];
        say(was ? (kind === 'avsnitt' ? T.gonesection : kind === 'yta' ? T.goneplace : kind === 'plan' ? T.goneplan : T.gonearea).replace('{name}', () => was[0]).replace('{version}', () => was[1]) : kind === 'avsnitt' ? T.nosection : kind === 'yta' || kind === 'plats' ? T.nosuchplace : kind === 'plan' ? T.noplan : T.noarea);
        const m = $('meddelande'); if (was && was[2]) m.append(' ', link(T.older, was[2] + hashOf(kind, id))); m.scrollIntoView({ block: 'center' }); m.focus({ preventScroll: true });
      }
      win.addEventListener('hashchange', () => go(false));

      // ---- buttons and links --------------------------------------------------------------------------------------------------------------
      async function copy(words) {
        try { await navigator.clipboard.writeText(words); return true; } catch (_e) { /* the older way, which a page from a folder has */ }
        const t = /** @type {any} */ (make('textarea')); t.value = words; document.body.append(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (_e) { ok = false; } t.remove(); return ok;
      }
      /** The buttons that tell that their link is copied, with the words and the name they get back: the name begins with the words that stand there. */
      const said = new Map();
      document.addEventListener('click', (e) => {
        const el = /** @type {any} */ (e.target).closest(KINDS.map((k) => `a[href^="#${k}/"], `).join('') + '[data-lank], [data-visa], [data-skriv], #hela, #hitta, #mitt, #dolj, #oppnainnehall, #traffar a, #innehall a, a[href="#innehall"]');
        if (side.classList.contains('oppen') && !document.body.contains(/** @type {any} */ (e.target).parentElement)) { sheet(false, true); return; }
        if (!el || e.ctrlKey || e.metaKey || e.shiftKey) return;
        if (el.id === 'oppnainnehall') { sheet(true); return; }
        if (el.getAttribute('href') === '#innehall') { e.preventDefault(); sheet(true); field.focus({ preventScroll: true }); return; }
        if (side.contains(el)) sheet(false);
        if (el.dataset.lank) { copy(el.dataset.titel + '\n' + location.href.split('#')[0] + el.dataset.lank).then((ok) => { const was = said.get(el) || { text: el.textContent, name: el.getAttribute('aria-label') }; clearTimeout(was.timer); said.set(el, was); const put = (text) => { el.textContent = text; if (was.name) el.setAttribute('aria-label', was.name.replace(was.text, text)); }; put(ok ? T.copied : T.notcopied); spoken(el.textContent); was.timer = setTimeout(() => { put(was.text); said.delete(el); }, 2500); }); return; }
        if (el.dataset.visa !== undefined) { if (document.body.classList.contains('utan-karta')) $('dolj').click(); const art = el.closest('article'); read(art, true); quiet = Date.now() + 1200; if (!wide()) $('karta').scrollIntoView({ block: 'start' }); return; }
        if (el.dataset.skriv) { print(el.dataset.skriv); return; }
        if (el.id === 'hela') { if (map) whole(false); return; }
        if (el.id === 'mitt') { opener = el; return; }
        if (el.id === 'hitta') { locate(el); return; }
        if (el.id === 'dolj') { const hide = document.body.classList.toggle('utan-karta'); el.setAttribute('aria-expanded', String(!hide)); el.textContent = hide ? T.showmap : T.hidemap; if (!hide && map) map.updateSize(); return; }
        const to = el.getAttribute('href'); if (!to) return; if (el.closest('#traffar')) found = { href: el.hash, terms: sought() };
        // A name in the text moves the map alone: whoever reads goes on reading (P-1731).
        if (el.dataset.platser !== undefined && map) { e.preventDefault(); const list = el.dataset.platser.split(' ').map(Number); if (location.hash !== to) addressed(to); say(''); panel.hidden = true; quiet = Date.now() + 1200; if (document.body.classList.contains('utan-karta')) $('dolj').click(); mark(list); fit(list); shows(areas[list[0]].name); $('kartsvar').textContent = T.shown.replace('{name}', () => areas[list[0]].name); return; }
        if (to === location.hash && (el.closest('#traffar') || KINDS.some((k) => to.startsWith('#' + k + '/')))) { e.preventDefault(); go(false); return; }
        opener = el;
        // To a section by the page itself: the browser's own way there is a leap, and a short way is rolled (P-1740).
        if (to.startsWith('#avsnitt/')) { e.preventDefault(); addressed(el.hash); if (location.hash === el.hash) go(false); else location.hash = el.hash; return; }
        // From the contents and the hits by the page itself, as a page inside another needs.
        if (side.contains(el) && to.startsWith('#')) { if (to !== location.hash) { e.preventDefault(); location.hash = to; } return; }
        // An area named in the text is shown on the map without leaving the place in the text.
        if (to.startsWith('#' + AREA + '/') && el.closest('article')) { e.preventDefault(); addressed(to); opener = el; quiet = Date.now() + 1200; let id = to.slice(AREA.length + 2); try { id = decodeURIComponent(id); } catch (_e) { /* as it is */ } const i = byId.get(id); if (i !== undefined) choose(i, { move: true, address: false, focus: true }); if (!wide()) $('karta').scrollIntoView({ block: 'start' }); }
      });
      function print(what) {
        const art = current || articles[0]; const chapter = art && art.closest('.kapitel');
        for (const img of all('img[loading]')) img.loading = 'eager';
        if (what === 'kapitel' && chapter) { document.body.classList.add('ett-kapitel'); chapter.classList.add('skrivs'); }
        win.print();
      }
      // What is folded in is printed too, and folded again afterwards.
      const unfolded = [];
      win.addEventListener('beforeprint', () => { for (const d of all('details:not([open])')) { d.open = true; unfolded.push(d); } });
      win.addEventListener('afterprint', () => { while (unfolded.length) unfolded.pop().open = false; document.body.classList.remove('ett-kapitel'); for (const x of all('.skrivs')) x.classList.remove('skrivs'); });
      /** Where the visitor is, asked of the browser and kept in it. */
      function locate(btn) {
        const n = $('platssvar'); const fail = () => { n.textContent = T.noplace; btn.disabled = false; };
        if (!navigator.geolocation || !map) { fail(); return; }
        btn.disabled = true; n.textContent = T.placing;
        navigator.geolocation.getCurrentPosition((p) => {
          btn.disabled = false; const at = O.proj.fromLonLat([p.coords.longitude, p.coords.latitude]); const s = O.style; const inside = O.extent.containsCoordinate(layer.getSource().getExtent(), at);
          const f = new O.Feature(new O.geom.Point(at)); if (locate.layer) map.removeLayer(locate.layer);
          locate.layer = new O.layer.Vector({ source: new O.source.Vector({ features: [f] }), style: new s.Style({ image: new s.Circle({ radius: 7, fill: new s.Fill({ color: '#1a5fd0' }), stroke: new s.Stroke({ color: '#ffffff', width: 3 }) }) }) });
          map.addLayer(locate.layer); n.textContent = inside ? T.placed : T.outside; if (inside && detail) { map.getView().setCenter(at); map.getView().setZoom(18); detail.here(at, { focus: true }); return; } if (inside) map.getView().animate({ center: at, zoom: 14, duration: still() ? 0 : 400 });
        }, fail, { timeout: 15000 });
      }
      locate.layer = /** @type {any} */ (null);
      // ---- the map's themes: the chapter's, until the visitor chooses (P-1741) ----------------------------------------------------------------
      const boxes = all('[data-lager]'); for (const box of boxes) { const g = Number(box.dataset.lager); box.checked = !off.has(g); box.addEventListener('change', () => { if (box.checked) off.delete(g); else off.add(g); redraw(); mine = !same(due); if (reset) reset.hidden = !mine; }); }
      if (reset) reset.addEventListener('click', () => { mine = false; reset.hidden = true; lit(due); $('kartsvar').textContent = T.themesback; $('kartyta').focus({ preventScroll: true }); });

      // ---- search ---------------------------------------------------------------------------------------------------------------------------
      /** An element's words, with a space between what stands in different cells, points and paragraphs. */
      const wordsOf = (e) => { let s = ''; for (const n of e.childNodes) s += n.nodeType === 3 ? n.data : n.nodeType === 1 ? (/^(A|B|EM|I|MARK|SPAN|STRONG|SUB|U)$/.test(n.tagName) ? wordsOf(n) : ' ' + wordsOf(n) + ' ') : ''; return s; };
      const field = $('sokord'); let index = null; let typing = 0;
      let found = /** @type {any} */ (null); const sought = () => F.terms(field.value);
      /** These words marked in what an element says. @returns {any[]} the marks in their order */
      function markWords(el, terms) {
        const texts = []; const walk = document.createTreeWalker(el, 4); while (walk.nextNode()) texts.push(walk.currentNode); const out = [];
        for (let n of /** @type {any[]} */ (texts)) for (;;) { const low = fold(n.data); let at = -1; let length = 0; for (const x of terms) { const i = low.indexOf(x); if (i >= 0 && (at < 0 || i < at || (i === at && x.length > length))) { at = i; length = x.length; } } if (at < 0) break; const own = n.splitText(at); n = own.splitText(length); const m = make('mark', 'traff'); own.replaceWith(m); m.append(own); out.push(m); }
        return out;
      }
      const unmark = () => { for (const m of all('main mark.traff')) { const p = m.parentNode; m.replaceWith(...m.childNodes); p.normalize(); } };
      function search() {
        const terms = sought(); const list = $('traffar'); const said = $('traffantal'); list.replaceChildren(); const on = terms.join(' ').length >= 2; $('rensa').hidden = !field.value; side.classList.remove('soker');
        if (!on) { said.textContent = ''; if (!field.value) unmark(); return; }
        if (!index) index = articles.map((art) => { const own = art.querySelector('.brod') || art; const words = wordsOf(own).replace(/\s+/g, ' ').trim(); return { title: art.dataset.titel, href: art.dataset.adress, words, low: fold(art.dataset.titel + ' ' + words) }; });
        const has = (low) => terms.every((x) => low.includes(x)); const MAX = 30; const groups = { titles: [], text: [], areas: [] };
        for (const x of index) if (x.href && has(x.low)) groups[has(fold(x.title)) ? 'titles' : 'text'].push([x.title, x.href, x.words, '']);
        if (plan.plans) { if (!win.dmSok) detail.words(search); for (const [k, id, name, more] of win.dmSok || []) if (has(fold(name + ' ' + more))) groups.areas.push([name, hashOf(AREA, id), more, plan.plans[k].name]); } else areas.forEach((a) => { if (a.id && has(fold(a.name + ' ' + a.facts.map((f) => f[1]).concat(a.motives || []).join(' ')))) groups.areas.push([a.name, hashOf(AREA, a.id), (a.motives || []).join(' '), '']); });
        let n = 0;
        for (const [k, hits] of Object.entries(groups)) {
          if (!hits.length) continue; n += hits.length; const ul = make('ul'); list.append(make('h3', '', T['hits.' + k] + ' (' + hits.length + ')'), ul);
          for (const [title, href, words, kind] of hits.slice(0, MAX)) {
            const li = make('li'); li.append(link(title, href)); if (kind) li.append(' ', make('span', 'liten', kind)); const low = fold(words); const at = Math.min(...terms.map((x) => low.indexOf(x)).filter((i) => i >= 0));
            if (Number.isFinite(at)) { const from = Math.max(0, at - 60); const p = make('p', 'liten', (from ? '… ' : '') + words.slice(from, at + 110) + (words.length > at + 110 ? ' …' : '')); markWords(p, terms); li.append(p); }
            ul.append(li);
          }
          if (hits.length > MAX) list.append(make('p', 'liten', T['hits.first'].replace('{n}', String(MAX))));
        }
        side.classList.toggle('soker', n > 0); said.textContent = n === 1 ? T['hits.one'] : n ? T.hits.replace('{n}', String(n)) : T.nohits;
      }
      if (field) {
        const now = () => { clearTimeout(typing); search(); }; const empty = () => { field.value = ''; now(); };
        field.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(search, 150); }); $('rensa').addEventListener('click', () => { empty(); field.focus({ preventScroll: true }); });
        F.keys({ field, list: $('traffar'), hits: () => all('#traffar a'), empty, now });
      }

      // In a narrow window the map stays above the text: a heading that is gone to stops under it, however high it is just then.
      const room = () => { const e = $('karta'); const h = !wide() && getComputedStyle(e).position === 'sticky' ? e.offsetHeight : 0; document.documentElement.style.setProperty('--karta', h + 'px'); };
      room(); win.addEventListener('resize', room); if (win.ResizeObserver) new win.ResizeObserver(room).observe($('karta'));
      // The boundary between the map and the text is moved by the pointer or the arrow keys, and kept in the browser (P-1739).
      const border = $('grans');
      if (border) {
        let part = Number(store.get('karta')); if (!(part > 0 && part < 1)) part = 0.5;
        const span = () => { const a = $('karta').getBoundingClientRect(); return { from: a.left, w: a.width + $('text').parentElement.getBoundingClientRect().right - a.right }; }; const ends = () => { const w = span().w; const lo = Math.min(0.5, 320 / w); return [lo, Math.max(0.5, 1 - 352 / w)]; };
        const put = () => { if (!wide()) return; const [lo, hi] = ends(); const p = Math.min(hi, Math.max(lo, part)); const css = document.documentElement.style; css.setProperty('--k', p.toFixed(4) + 'fr'); css.setProperty('--t', (1 - p).toFixed(4) + 'fr'); for (const [k, v] of [['now', p], ['min', lo], ['max', hi]]) border.setAttribute('aria-value' + k, String(Math.round(Number(v) * 100))); };
        const set = (p) => { const [lo, hi] = ends(); part = Math.min(hi, Math.max(lo, p)); quiet = Math.max(quiet, Date.now() + 700); put(); }; const keep = () => store.set('karta', String(part));
        let held = false; border.addEventListener('pointerdown', (e) => { if (e.button) return; held = true; e.preventDefault(); border.focus({ preventScroll: true }); try { border.setPointerCapture(e.pointerId); } catch (_e) { /* a pointer that is gone */ } });
        border.addEventListener('pointermove', (e) => { if (held) { const s = span(); set((e.clientX - s.from) / s.w); } }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) border.addEventListener(k, () => { if (held) { held = false; keep(); } });
        border.addEventListener('dblclick', () => { set(0.5); keep(); }); border.addEventListener('keydown', (e) => { const to = { ArrowLeft: part - 0.03, ArrowRight: part + 0.03, Home: 0, End: 1, Enter: 0.5 }[e.key]; if (to === undefined) return; e.preventDefault(); set(to); keep(); });
        border.hidden = false; put(); win.addEventListener('resize', put);
      }
      // In a narrow window the map's lower edge is moved in the same way: its height is a share of the window's, and the text keeps some lines (P-1754).
      const lower = $('hojd');
      if (lower) {
        const START = 0.32; let share = Number(store.get('hojd')); if (!(share > 0 && share < 1)) share = START; const plane = $('kartyta');
        const limits = () => { const h = win.innerHeight; const lo = Math.min(START, 120 / h); return [lo, Math.max(lo, 1 - ($('karta').offsetHeight - plane.offsetHeight + 120) / h)]; };
        const lay = () => { if (wide() || !lower.offsetHeight) return; const [lo, hi] = limits(); const p = Math.min(hi, Math.max(lo, share)); document.documentElement.style.setProperty('--h', (p * 100).toFixed(2) + 'vh'); for (const [k, v] of [['now', p], ['min', lo], ['max', hi]]) lower.setAttribute('aria-value' + k, String(Math.round(Number(v) * 100))); };
        const to = (p) => { const [lo, hi] = limits(); share = Math.min(hi, Math.max(lo, p)); quiet = Math.max(quiet, Date.now() + 700); lay(); }; const keep = () => store.set('hojd', String(share)); let from = /** @type {any} */ (null);
        lower.addEventListener('pointerdown', (e) => { if (e.button) return; from = { y: e.clientY, h: plane.offsetHeight }; e.preventDefault(); lower.focus({ preventScroll: true }); try { lower.setPointerCapture(e.pointerId); } catch (_e) { /* a pointer that is gone */ } });
        lower.addEventListener('pointermove', (e) => { if (from) to((from.h + e.clientY - from.y) / win.innerHeight); }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) lower.addEventListener(k, () => { if (from) { from = null; keep(); } });
        lower.addEventListener('dblclick', () => { to(START); keep(); }); lower.addEventListener('keydown', (e) => { const p = { ArrowUp: share - 0.03, ArrowDown: share + 0.03, Home: 0, End: 1, Enter: START }[e.key]; if (p === undefined) return; e.preventDefault(); to(p); keep(); });
        lower.hidden = false; lay(); win.addEventListener('resize', lay);
      }
      // On paper the map has the size of the sheet, with the whole plan or what is marked in it.
      let before = /** @type {any} */ (null);
      // Chromium prints what is drawn just then as lines and leaves the hatches out, so the sheet gets the finished picture of each canvas.
      // A background from another host cannot be read back: its canvas, which has no hatches, is printed as it is.
      const flat = () => { for (const c of $('kartyta').querySelectorAll('canvas')) { try { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height); const x = /** @type {any} */ (make('canvas', 'avtryck')); x.width = c.width; x.height = c.height; x.style.cssText = c.style.cssText; x.getContext('2d').putImageData(d, 0, 0); c.after(x); c.hidden = true; } catch (_e) { /* as it is */ } } };
      const unflat = () => { for (const x of all('.avtryck')) { x.previousSibling.hidden = false; x.remove(); } };
      win.addEventListener('beforeprint', () => { if (!map || before) return; const v = map.getView(); before = [v.getCenter(), v.getResolution(), kept === GOING || kept === placeNow(), again]; document.body.classList.add('utskrift'); map.updateSize(); if (document.body.classList.contains('ett-kapitel') && marked.size) { const s = marks.getSource().getExtent(); v.fit(s, { padding: [48, 48, 48, 48], maxZoom: 16 }); } else whole(true); map.renderSync(); if (detail) { detail.place(); map.renderSync(); } else if (letters) { placeLetters(); map.renderSync(); } flat(); });
      win.addEventListener('afterprint', () => { if (!before) return; unflat(); document.body.classList.remove('utskrift'); map.updateSize(); if (before[2]) before[3](true); else { map.getView().setCenter(before[0]); map.getView().setResolution(before[1]); kept = null; } before = null; });

      if (more) detail = more({ win, O, plan, T, $, all, make, link, head, hashOf, addressed, say, still, wide, put, shows, under, uncover, fitTo, panel, bring, learn: (from, features) => { for (let i = from; i < areas.length; i++) for (const id of areas[i].ids) if (id && !byId.has(id)) byId.set(id, i); for (const f of features) { const i = f.get('i'); if (!featuresOf.has(i)) featuresOf.set(i, []); featuresOf.get(i).push(f); } }, show: () => { panel.hidden = true; } });
      drawMap(); go(true); room();
    }

    /** The site's style; `vars` are its colours, already looked over. @param {{colour: string, onColour: string, link: string}} vars @returns {string} */
    const css = (vars) => `${NOTICE}:root{--farg:${vars.colour};--pa-farg:${vars.onColour};--lank:${vars.link};--linje:#8a9099;color-scheme:light}
*{box-sizing:border-box}
html{scroll-padding-top:1rem}
body{margin:0;font:1rem/1.6 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:#1c2026;background:#fff;overflow-wrap:break-word}
a{color:var(--lank)}
a:focus-visible,button:focus-visible,input:focus-visible,summary:focus-visible,[tabindex]:focus-visible{outline:3px solid #1c2026;outline-offset:2px;box-shadow:0 0 0 6px #fff}
[hidden]{display:none!important}
h1,h2,h3,h4,h5,h6{line-height:1.25;margin:1.6em 0 .5em}h1{margin:0;font-size:1.7rem}h2{font-size:1.45rem}h3{font-size:1.2rem}h4,h5,h6{font-size:1.05rem}
.dold{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.hoppa{position:absolute;left:-999rem;background:#fff;padding:.7rem 1rem;z-index:20}.hoppa:focus{left:.5rem;top:.5rem}
.sidhuvud{background:var(--farg);color:var(--pa-farg);padding:1rem 1.25rem;display:flex;gap:1rem;align-items:center;flex-wrap:wrap}.sidhuvud img{max-height:4rem;max-width:12rem;background:#fff;padding:.3rem;border-radius:4px}.sidhuvud p{margin:0}
.skede,.andra,.besked{padding:.75rem 1.25rem;margin:0;border-bottom:1px solid var(--linje)}.skede{background:#f3f4f6;display:flex;gap:.5rem 1.25rem;align-items:center;flex-wrap:wrap}.skede p{margin:0}.andra ul{display:inline;margin:0;padding:0}.andra li{display:inline-block;margin:0 1rem 0 0}
.besked{background:#fff4ce;border-left:6px solid #8a6100}
.knapp,.knapplank{display:inline-flex;align-items:center;min-height:44px;padding:.4rem .9rem;border:1px solid #5b626d;border-radius:6px;background:#fff;color:#1c2026;font:inherit;text-decoration:none;cursor:pointer}.knapp:hover,.knapplank:hover{background:#eceef1}
.knapplank.huvud{background:var(--farg);color:var(--pa-farg);border-color:var(--pa-farg);font-weight:600}
.lank{border:0;background:none;padding:.5rem 0;min-height:44px;font:inherit;color:var(--lank);text-decoration:underline;cursor:pointer;text-align:left}
.liten{font-size:.875rem;color:#4a515c}.liten a{color:var(--lank)}
.delar{display:block}.kartrubrik{margin:0;padding:.35rem .9rem;border-bottom:1px solid var(--linje);line-height:1.35;height:calc(2.7em + .7rem);overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}
.spalt{padding:0 1.25rem}.spalt nav ol,.spalt nav ul{margin:0}.spalt nav ol{padding-left:1.6rem}.spalt nav li{position:relative}.spalt nav a{display:block;padding:.3rem .3rem;border-left:3px solid transparent}.spalt nav a[aria-current]{border-left-color:var(--farg);background:#eceef1;color:#1c2026;font-weight:600}.spalt nav li.vikbar>a{margin-right:44px}.spalt h2{font-size:1.1rem}.spalt h3{font-size:1rem;margin:1rem 0 .3rem}.spalt h2:first-child{margin-top:.8rem}
.vik{position:absolute;right:0;top:-.3rem;width:44px;height:44px;border:0;background:none;color:#1c2026;cursor:pointer}.vik::before{content:"";display:block;width:9px;height:9px;margin:auto;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(-45deg)}.vik[aria-expanded=true]::before{transform:rotate(45deg)}
#stanginnehall,#oppnainnehall{display:none}.soker nav{display:none}#innehall nav{hyphens:auto}.blad{overflow:hidden}
.kartdel{position:sticky;top:0;z-index:5;background:#fff;border-bottom:2px solid var(--linje)}
#kartyta{position:relative;overflow:hidden;height:var(--h,32vh);background:#fbfbfa}html:not(.skript) #kartyta{height:auto;padding:1rem}
.hojd{display:none}.utan-karta #kartyta,.utan-karta #valt,.utan-karta .kartval{display:none}
.kartram{position:relative}.kartram>#valt{position:absolute;right:8px;bottom:26px;width:min(24rem,calc(100% - 16px));max-height:calc(50% - 40px);border:1px solid #5b626d;border-radius:6px;box-shadow:0 2px 10px rgba(28,32,38,.3);z-index:3}.kartram>#valt .rad{position:sticky;top:-.5rem;background:#fff;padding:.3rem 0;margin-top:-.3rem;z-index:1}.traffad{border-top:1px solid var(--linje);margin-top:.5rem}#valt .traffad h3{margin:0}
.kartnamn{position:absolute;margin:0;padding:.2rem .5rem;max-width:min(16rem,90%);background:#1c2026;color:#fff;border-radius:4px;font-size:.875rem;line-height:1.3;pointer-events:none;z-index:2}.kartnamn span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.grans{display:none}
.kartknappar{display:flex;flex-wrap:wrap;gap:.4rem;padding:.4rem .75rem;align-items:center}.kartknappar label{display:inline-flex;align-items:center;gap:.5rem;min-height:44px}.kartknappar input{margin:0}
html:not(.skript) .kartknappar,html:not(.skript) .sok,html:not(.skript) .verktyg button,html:not(.skript) .skriv{display:none}
#valt{padding:.5rem .9rem;max-height:28vh;overflow:auto;border-top:1px solid var(--linje);background:#fff}#valt h2{margin:0;font-size:1.1rem}#valt h3{font-size:1rem;margin:.5rem 0 .2rem}#valt h4{font-size:.95rem;margin:.4rem 0 .1rem}.rad{display:flex;justify-content:space-between;gap:.75rem;align-items:start}.rad h2{min-width:0}.rad .knapp{flex:none}
dl{display:grid;grid-template-columns:fit-content(45%) minmax(0,1fr);gap:.2rem .9rem;margin:.5rem 0}dt{font-weight:600}dd{margin:0}
.lager{padding:0 .9rem .5rem}.lager>div{max-height:40vh;overflow:auto}.lager label{display:flex;gap:.6rem;align-items:center;min-height:44px;font-weight:600}.lager input,.kartknappar input{width:1.35rem;height:1.35rem}.lager ul{list-style:none;margin:0 0 .5rem 2rem;padding:0}.lager li{display:flex;gap:.5rem;align-items:center;overflow-wrap:anywhere}.lager h2{font-size:1rem;margin:.8rem 0 .3rem}
summary{cursor:pointer;min-height:44px;padding:.6rem 0;font-weight:600}
.text{padding:0 1.25rem 3rem;max-width:52rem}
.sok input{font:inherit;width:100%;min-height:44px;padding:.4rem .7rem;border:1px solid #5b626d;border-radius:6px}.sok ol{padding-left:1.4rem}.sok ul{padding-left:0;list-style:none;margin:0}.sok ul li{margin:.2rem 0}.sok ul li a{display:inline-block;padding:.2rem 0}.sok li p{margin:0 0 .5rem}.soktal{display:flex;gap:.75rem;align-items:center;justify-content:space-between}.soktal p{margin:.4rem 0}mark{background:#ffe08a;color:inherit}
article,article h2,article h3,article h4,article h5,article h6,.brod [id],.omraden li{scroll-margin-top:calc(var(--karta,0px) + 1rem)}article{border-left:4px solid transparent;padding-left:.8rem;margin-left:-1rem}article.vald{border-left-color:var(--farg)}.omraden summary,.omraden [id]{scroll-margin-top:calc(var(--karta,0px) + 1rem)}
.verktyg{display:flex;flex-wrap:wrap;gap:.4rem .8rem;align-items:center;margin:.4rem 0 1rem}
.brod img{max-width:100%;height:auto}figure{margin:1rem 0}.tabell{overflow-x:auto;margin:1rem 0}table{border-collapse:collapse}th,td{border:1px solid var(--linje);padding:.35rem .6rem;text-align:left;vertical-align:top}th{background:#f3f4f6}.ruta{border:1px solid var(--linje);border-radius:6px;padding:.1rem 1rem;margin:1rem 0;background:#f7f8f9}.saknas{color:#7a3b00}.noter{font-size:.875rem;border-top:1px solid var(--linje)}
.omraden li{margin:.35rem 0}nav ul{list-style:none;padding-left:1.2rem;margin:0}main>h1,body>h1{margin-top:1.25rem}
footer{border-top:1px solid var(--linje);padding:1rem 1.25rem}.skript .last{display:block;position:fixed;top:0;left:0;z-index:12;width:100%;height:5px;border:0;appearance:none;-webkit-appearance:none;background:#d9dce1;color:var(--farg);pointer-events:none}.last{display:none}.last::-webkit-progress-bar{background:#d9dce1}.last::-webkit-progress-value{background:var(--farg)}.last::-moz-progress-bar{background:var(--farg)}
.skriv{display:flex;flex-wrap:wrap;gap:.4rem .8rem;align-items:center;margin:1rem 0}.storlek{display:inline-flex;gap:.4rem;align-items:center}.knapp[aria-disabled=true]{opacity:.55;cursor:default}
.text>section,.text>p:not(.liten){font-size:var(--text,1em)}.text h2{font-size:1.45em}.text h3{font-size:1.2em}.text :is(h4,h5,h6){font-size:1.05em}.text section .liten,.text .noter{font-size:.875em}.text section .liten .liten{font-size:1em}
.ol-zoom{position:absolute;left:8px;top:8px;display:flex;flex-direction:column;gap:4px}.bakgrund{opacity:.62;filter:saturate(.45)}.omradeslank{text-decoration-style:dotted;text-underline-offset:.2em}.karthjalp{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);margin:0;padding:.6rem 1rem;width:max-content;max-width:calc(100% - 32px);background:#1c2026;color:#fff;border-radius:6px;text-align:center;z-index:2;pointer-events:none}#hela::before{content:"";display:block;width:20px;height:16px;margin:auto;border:2px solid currentColor;border-radius:2px;background:linear-gradient(currentColor,currentColor) center/8px 6px no-repeat}
.ol-zoom button{width:44px;height:44px;font-size:1.4rem;line-height:1;border:1px solid #5b626d;border-radius:6px;background:#fff;color:#1c2026;cursor:pointer;padding:0}
.kartnotis{position:absolute;left:50%;top:.5rem;width:max-content;max-width:calc(100% - 128px);transform:translateX(-50%);margin:0;padding:.3rem .8rem;background:#fff;border:1px solid var(--linje);border-radius:6px;font-size:.875rem;z-index:1;pointer-events:none}#kartyta:focus-visible::after{content:"";position:absolute;left:calc(50% - 11px);top:calc(50% - 11px);width:22px;height:22px;pointer-events:none;background:linear-gradient(#1c2026,#1c2026) center/22px 2px no-repeat,linear-gradient(#1c2026,#1c2026) center/2px 22px no-repeat}
#valt ul{margin:.2rem 0 .4rem;padding-left:1.2rem}#valt li p,#valt li div p{margin:.1rem 0}#valt details summary{min-height:24px;padding:.2rem 0;font-size:.875rem}.teckenforklaring{padding:0 .9rem .5rem}.teckenforklaring ul{list-style:none;margin:0;padding:0}.teckenforklaring li{display:flex;gap:.6rem;align-items:center;margin:.3rem 0}.teckenforklaring svg{flex:none}.stillkarta{max-width:100%;height:auto}del{color:#7a2500}ins{text-decoration-thickness:2px}
.ol-attribution{position:absolute;right:0;bottom:0;max-width:calc(100% - 16px);background:rgba(255,255,255,.9);font-size:.75rem;padding:1px 6px}.ol-attribution ul{list-style:none;margin:0;padding:0}.ol-attribution li{display:inline}.ol-attribution button{display:none}
@media (min-width:60em){.delar{display:grid;grid-template-columns:minmax(0,var(--k,1fr)) minmax(0,var(--t,1fr))}.kartdel>.kartram{flex:1 1 auto;min-height:12rem;display:flex}.kartram>#kartyta{min-width:0}
.delar>.grans{display:block;grid-column:2;grid-row:1/span 3;justify-self:start;position:sticky;top:0;height:100vh;width:13px;margin-left:-7px;z-index:6;cursor:col-resize;touch-action:none}.grans::before{content:"";position:absolute;left:4px;top:calc(50% - 24px);width:5px;height:48px;border-radius:3px;background:#5b626d}.grans:hover::before,.grans:focus-visible::before{background:#1c2026}
.delar>.spalt{grid-column:1/-1;grid-row:1}.delar>.text{grid-column:2;grid-row:2}.kartdel{grid-column:1;grid-row:2/span 2;height:100vh;display:flex;flex-direction:column;border-bottom:0;border-right:1px solid var(--linje)}.kartdel>*{flex:none}#kartyta{flex:1 1 auto;height:auto;min-height:12rem}footer{grid-column:2;grid-row:3;align-self:end}#dolj{display:none}}
@media (min-width:75em){.tre{grid-template-columns:17rem minmax(0,var(--k,1fr)) minmax(0,var(--t,1fr))}.tre>.grans{grid-column:3}.delar>.spalt{grid-column:1;grid-row:1/span 3;position:sticky;top:0;height:100vh;overflow:auto;padding:0 .75rem 1rem 1rem;border-right:1px solid var(--linje)}.tre>.kartdel{grid-column:2;grid-row:1/span 3}.tre>.text,.tre>footer{grid-column:3}}
@media screen and (max-width:74.99em){.skript #oppnainnehall{display:inline-flex}.kartrubrik{font-size:.875rem}.skript .spalt{display:none}.skript .spalt.oppen{display:block;position:fixed;inset:0 auto 0 0;z-index:15;width:min(26rem,100%);overflow:auto;overscroll-behavior:contain;background:#fff;padding-bottom:2rem;box-shadow:0 0 0 100vmax rgba(28,32,38,.45)}.skript #stanginnehall{display:inline-flex;position:sticky;top:.5rem;float:right;margin:.5rem 0 0 .5rem;z-index:1}.spalt nav a{padding:.55rem .3rem}.vik{top:0}}
@media screen and (max-width:59.99em) and (min-height:30.01em){.skript .hojd:not([hidden]){display:block;position:relative;z-index:2;height:28px;cursor:row-resize;touch-action:none}.skript .utan-karta .hojd{display:none}.hojd::before{content:"";position:absolute;left:calc(50% - 24px);top:12px;width:48px;height:5px;border-radius:3px;background:#5b626d}.hojd::after{content:"";position:absolute;inset:-8px 0}.hojd:hover::before,.hojd:focus-visible::before{background:#1c2026}.hojd:focus-visible{outline-offset:-3px}}
@media screen and (max-width:59.99em){#valt:not([hidden])~.lager{display:none}.kartram>#valt{position:fixed;inset:auto 0 0 0;width:auto;max-height:45vh;border-width:1px 0 0;border-radius:10px 10px 0 0;padding-bottom:1rem;overscroll-behavior:contain;box-shadow:0 -4px 16px rgba(28,32,38,.3)}.utan-karta .kartram>#valt{display:block}}
@media (max-width:59.99em) and (max-height:30em){.kartdel{position:static}#kartyta{height:60vh}.skript #oppnainnehall{position:fixed;left:.5rem;bottom:.5rem;z-index:6}}
@media (prefers-reduced-motion:no-preference){html{scroll-behavior:auto}}
.utskrift #kartyta{flex:none!important;width:180mm;height:120mm!important;min-height:0}
@media print{.last,#lastdel{display:none!important}.traffad .lank{display:inline!important;min-height:0;padding:0;color:inherit;font-weight:700;text-decoration:none}.text>section,.text>p:not(.liten){font-size:1em}:focus,:focus-visible{outline:0!important}.spalt{position:static!important;height:auto!important;overflow:visible!important;border:0!important;padding:0!important}.spalt nav ul[hidden]{display:block!important}.soker nav{display:block}mark.traff{background:none}.omradeslank{text-decoration:none}.kartram{display:block!important}.kartram>#valt{position:static;width:auto;max-height:none;border:0;padding:.5rem 0;box-shadow:none}.grans,.hojd,.kartnamn,.kartrubrik,.karthjalp,.kartnotis,.paskarm,button,.hoppa,.kartknappar,.sok,.verktyg,.skriv,.lager>summary,.ol-zoom,.andra,.knapp,.knapplank,.ett-kapitel #valt{display:none!important}#valt{max-height:none;overflow:visible;border:0;padding:.5rem 0}.kartdel #valt:not([hidden])~.lager{display:block}body{font-size:10.5pt}.delar{display:block}.kartdel{position:static;height:auto;border:0}#kartyta{height:120mm}.lager>div{max-height:none;overflow:visible;columns:2}.lager ul{break-inside:avoid;break-before:avoid}.lager input,.lager label:has(input:not(:checked)),.lager label:has(input:not(:checked))+ul{display:none}.text{max-width:none;padding:0}article{border:0;margin:0;padding:0}h2,h3,h4,h5,h6,summary{break-after:avoid}summary{break-after:avoid}details>ul{break-before:avoid}details:not(:has(li:nth-child(9))),li{break-inside:avoid}figure,tr,.ruta,.omraden details{break-inside:avoid}.tabell{overflow:visible}.kapitel~.kapitel{break-before:page}a{color:inherit}.sidhuvud{color:#000;background:none}.ett-kapitel .kapitel{break-before:auto}.ett-kapitel .kapitel:not(.skrivs),.ett-kapitel .bilagt{display:none}}
`;
    /** The site's script as a file. @param {any} drawTile @param {number} tile @param {string} [more] a detailed plan's own part, as source @returns {string} */
    const code = (drawTile, tile, more) => `${NOTICE}(${page.toString()})(${drawTile.toString()},${Number(tile) || 8},${more || 'null'},${webFind.find.toString()});\n`;
    return { NOTICE, code, css };
  });
})();

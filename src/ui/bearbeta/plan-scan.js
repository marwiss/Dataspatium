// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Plankarta på plats* (P-1055): the map sheet of an older plan beside the plan's map, and control points pointed out in both. A
 * point is first clicked on the sheet and then on the map, where it goes to the nearest corner or edge of the datasets shown over it
 * (property boundaries, buildings), or is given by its coordinates (a grid cross). In the inspector are the sheet, the points with how
 * far off each is, the transformation, the scale the map states, and the errors (data/plan-scan); *Lägg kartan under planen* makes the
 * sheet a raster shown under the plan and keeps the points and the errors with the plan. A point can be left out and still tells how
 * far off it is. Nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-scan', ['ui/base', 'ui/basic', 'data/plan-scan', 'data/plan-work', 'data/geo', 'data/underlays', 'data/local-grids', 'viz/theme'], (base, basic, scan, work, geo, underlays, grids, theme) => {
    const { h, t, i18n, replace } = base;
    /** How near (pixels) a point on the map goes to a corner or an edge shown there. */
    const PICK = 10;
    /** The system the last point was typed in, per plan: the crosses of a sheet are all in one. */
    const lastSystem = new Map();
    /** The systems a grid cross may be given in: the plan's own first, then SWEREF 99 TM, its zones and those of RT 90. */
    const SYSTEMS = [3006, 3007, 3008, 3009, 3010, 3011, 3012, 3013, 3014, 3015, 3016, 3017, 3018, 3021, 3019, 3020, 3022, 3023, 3024];
    const metres = (v) => `${i18n.formatNumber(v, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} m`;
    const numberIn = (v) => { const s = String(v || '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return s && Number.isFinite(Number(s)) ? Number(s) : NaN; };
    /** A number as it is typed in a field, with the language's decimal comma. @param {any} v */
    const inField = (v) => { const s = String(Math.round(Number(v) * 100) / 100); return /,/.test(i18n.formatNumber(1.5)) ? s.replace('.', ',') : s; };

    /**
     * @param {any} ctx shell context
     * @param {{ds: () => any, map: () => any, grid: () => number, overlays: any, before: () => void, changed: () => void, placed: () => void, onClose: () => void}} o
     *   map: the plan's map (viz/ol-plan) or null; before: lets the other tools go; changed: what the inspector or the hint shows changed;
     *   placed: the plan's facts changed; onClose: the person closed the part
     */
    function create(ctx, o) {
      const { ui, shell } = ctx;
      const el = h('div', { class: 'dm-stack-sm', 'data-plan-scan': '' });
      const host = h('div', { class: 'dm-map-view dm-plan-sheet', 'aria-label': t('planscan.sheet'), 'data-plan-scan-sheet': '' });
      const bar = h('div', { class: 'dm-row-wrap dm-plan-sheet-bar', role: 'group', 'aria-label': t('planscan.add') });
      const side = h('section', { class: 'dm-plan-sheet-pane', 'aria-label': t('planscan.sheet') }, bar, host);
      const s = { list: /** @type {any[]} */ ([]), files: /** @type {any[]} */ ([]), item: /** @type {any} */ (null), notes: /** @type {any} */ (null), pairs: /** @type {any[]} */ ([]), transform: /** @type {'helmert'|'affine'} */ ('helmert'), scale: '', dpi: '',
        step: /** @type {''|'sheet'|'map'} */ (''), point: /** @type {any} */ (null), busy: '', error: '', fit: /** @type {any} */ (null), canvas: /** @type {any} */ (null), small: false };
      let gone = false; let sheetMap = /** @type {any} */ (null); let url = ''; let armed = /** @type {any} */ (null); let marks = /** @type {any} */ (null); let reading = 0;
      const plan = () => o.ds();
      const failed = (err) => { s.busy = ''; s.error = String((err && err.message) || err); D.log('plan-scan', err); if (!gone) draw(); };
      const refit = () => { s.fit = scan.fit(s.pairs, s.transform); };
      const grid = () => Number(o.grid());
      let waiting = 0;
      /** What is not placed yet kept in the plan's notes (P-1187), so that neither another mode nor a reload costs it. */
      function remember() {
        clearTimeout(waiting); waiting = 0; if (!s.item || !s.canvas || !s.notes) return;
        const key = scan.keyOf(s.item); const was = s.notes.scans.some((x) => scan.keyOf(x) === key);
        const one = s.pairs.length || was ? { crs: grid(), pairs: s.pairs.map((p) => Object.assign({}, p)), transform: s.transform, scale: numberIn(s.scale), dpi: numberIn(s.dpi), width: s.canvas.width, height: s.canvas.height } : null;
        const next = (/** @type {any} */ notes) => ({ drafts: Object.assign(Object.fromEntries(Object.entries(notes.drafts).filter((e) => e[0] !== key)), one ? { [key]: one } : {}) });
        Object.assign(s.notes, next(s.notes)); work.write(plan().id, next).catch((err) => D.log('plan-scan', err));
      }
      /** The points changed: counted again, and remembered until the sheet is placed. */
      const altered = () => { remember(); refit(); };
      /** A number being typed is kept when the hand rests. */
      const later = () => { if (!s.pairs.length) return; clearTimeout(waiting); waiting = window.setTimeout(remember, 400); };

      // ---- the sheet ---------------------------------------------------------------------------------------------
      async function load() {
        s.list = scan.candidates(ctx.store.get().datasets || []).filter((c) => c.id !== plan().id);
        s.notes = await work.read(plan().id);
        if (gone) return;
        // A sheet with points not placed yet first, else the one placed last.
        const open1 = Object.keys(s.notes.drafts).reverse().map((k) => { const [dataset, file, page] = k.split('|'); return { dataset, file, page: Number(page) || 1 }; });
        const last = open1.concat(s.notes.scans.slice().reverse()).find((x) => s.list.some((c) => c.id === x.dataset));
        const first = last ? s.list.find((c) => c.id === last.dataset) : s.list[0];
        if (first) await choose(first.id, last); else draw();
      }
      /** A dataset chosen, with its first sheet or the one kept. @param {string} id @param {any} [kept] */
      async function choose(id, kept) {
        const c = s.list.find((x) => x.id === id); if (!c) return;
        const ds = (ctx.store.get().datasets || []).find((d) => d.id === id);
        s.files = await underlays.filesOf(ds, c.kind);
        const file = (kept && s.files.find((f) => f.name === kept.file)) || s.files[0];
        await open(Object.assign({ dataset: id, kind: c.kind }, file ? { file: file.name } : {}, c.kind === 'pdf' ? { page: (kept && kept.page) || 1 } : {}));
      }
      /** A sheet read and shown, with the points kept for it. @param {any} item */
      async function open(item) {
        stopPick(); if (waiting) remember(); const my = ++reading;
        s.item = item; s.error = ''; s.busy = 'read'; s.canvas = null; draw();
        try {
          const got = await scan.sheet(item);
          if (gone || my !== reading) return;
          const kept = s.notes.drafts[scan.keyOf(item)] || s.notes.scans.find((x) => scan.keyOf(x) === scan.keyOf(item));
          s.small = got.small; s.canvas = got.canvas; s.transform = kept && kept.transform === 'affine' ? 'affine' : 'helmert'; s.scale = kept && kept.scale ? inField(kept.scale) : s.scale;
          s.dpi = got.dpi || kept && kept.dpi ? inField(got.dpi || kept.dpi) : '';
          // Points kept in another grid (the plan's was assumed and has been named since) are carried over.
          const from = kept && kept.crs;
          s.pairs = scan.pairsOf(kept, got.canvas).map((p) => { const q = from && from !== grid() ? scan.convert(p.e, p.n, from, grid()) : null; return Object.assign({}, p, q ? { e: q[0], n: q[1] } : {}); });
          refit(); s.busy = ''; await showSheet(); draw(); mark();
        } catch (err) { if (my === reading) failed(err); }
      }
      async function showSheet() {
        const olMod = D.require('viz/ol'); const ol = await olMod.ensure(); const { width, height } = s.canvas; const canvas = s.canvas;
        const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.9));
        if (gone || canvas !== s.canvas) return;
        dropSheet(); url = URL.createObjectURL(/** @type {Blob} */ (blob));
        const extent = [0, -height, width, 0]; const projection = new ol.proj.Projection({ code: 'dm-sheet', units: 'pixels', extent, metersPerUnit: 1 });
        const view = new ol.View({ projection, center: ol.extent.getCenter(extent), resolution: Math.max(width, height) / 400, minResolution: 1 / 8, constrainOnlyCenter: true, extent, enableRotation: false });
        const source = new ol.source.Vector();
        sheetMap = new ol.Map(Object.assign({ target: host, view, controls: [new ol.control.Zoom({ zoomInTipLabel: t('viewbar.zoomIn'), zoomOutTipLabel: t('viewbar.zoomOut') })],
          layers: [new ol.layer.Image({ source: new ol.source.ImageStatic({ url, imageExtent: extent, projection }) }), new ol.layer.Vector({ source, zIndex: 10 })] }, olMod.touchOptions()));
        for (const b of Array.from(host.querySelectorAll('.ol-control button[title]'))) { b.setAttribute('data-tip', b.getAttribute('title') || ''); b.setAttribute('aria-label', b.getAttribute('title') || ''); b.removeAttribute('title'); }
        sheetMap.dmMarks = source;
        /** @type {any} */ (host)._dmSheet = { handle: { map: sheetMap, toMap: (p) => [p[0], -p[1]] }, state: s };
        const fitted = () => { const size = sheetMap && sheetMap.getSize(); if (size && size[0] > 0 && size[1] > 0) view.fit(extent, { size, padding: [8, 8, 8, 8] }); };
        sheetMap.once('change:size', fitted); fitted();
        sheetMap.on('click', (/** @type {any} */ e) => { if (s.step !== 'sheet') return; const [u, y] = e.coordinate; if (u < 0 || u > width || y > 0 || y < -height) return; toMap({ u, v: -y }); });
      }
      function dropSheet() { if (sheetMap) { sheetMap.setTarget(undefined); sheetMap = null; } if (url) { URL.revokeObjectURL(url); url = ''; } host.querySelectorAll('.ol-viewport').forEach((x) => x.remove()); }

      // ---- the points ----------------------------------------------------------------------------------------------
      /** A new point: first where it is on the sheet. */
      function begin() {
        if (!s.canvas || !o.map()) return;
        o.before(); s.step = 'sheet'; s.point = null; step();
      }
      function toMap(p) { s.point = p; s.step = 'map'; arm(); step(); mark(); }
      /** The point's place on the map in the plan's grid: the pair is whole, and the next begins. @param {number} e @param {number} n */
      function whole(e, n) {
        s.pairs.push(Object.assign({}, s.point, { e, n })); s.point = null; disarm(); s.step = 'sheet'; altered(); step(); mark();
      }
      function step() { host.toggleAttribute('data-plan-scan-pointing', s.step === 'sheet'); draw(); o.changed(); }
      /** The corner within PICK pixels, else the nearest place on an edge, of what is shown over the plan; else the click itself. @param {any} hd @param {number[]} at */
      function snapped(hd, at) {
        const r = hd.map.getView().getResolution() * PICK; const ext = [at[0] - r, at[1] - r, at[0] + r, at[1] + r];
        let corner = null; let cd = r; let edge = null; let ed = r;
        const near = (c, d, isCorner) => { if (isCorner ? d < cd : d < ed) { if (isCorner) { cd = d; corner = c; } else { ed = d; edge = c; } } };
        for (const source of (o.overlays && o.overlays.snapSources ? o.overlays.snapSources() : [])) source.forEachFeatureIntersectingExtent(ext, (/** @type {any} */ f) => {
          const g = f.getGeometry(); if (!g || !g.getFlatCoordinates) return;
          const flat = g.getFlatCoordinates(); const by = g.getStride();
          for (let i = 0; i + 1 < flat.length; i += by) near([flat[i], flat[i + 1]], Math.hypot(flat[i] - at[0], flat[i + 1] - at[1]), true);
          // The nearest point of an area is the point itself inside it, so its boundary is asked.
          const lines = /Polygon$/.test(g.getType()) ? (g.getType() === 'Polygon' ? [g] : g.getPolygons()).flatMap((/** @type {any} */ x) => x.getLinearRings()) : [g];
          for (const line of lines) { const c = line.getClosestPoint(at); near(c.slice(0, 2), Math.hypot(c[0] - at[0], c[1] - at[1]), false); }
        });
        return corner || edge || at;
      }
      function arm() {
        disarm(); const hd = o.map(); if (!hd || s.step !== 'map') return;
        hd.setInteractive(false); hd.el.setAttribute('data-plan-scan-pick', '');
        const key = hd.map.on('click', (/** @type {any} */ e) => {
          const ll = hd.toLonLat(snapped(hd, e.coordinate.slice())); const p = geo.fromWgs84(ll[0], ll[1], grid());
          // After the click's own handling, so that the map does not choose an area with it.
          if (p) setTimeout(() => { if (s.step === 'map' && s.point) whole(p[0], p[1]); }, 0);
        });
        armed = { hd, key };
      }
      function disarm() { if (!armed) return; armed.hd.ol.Observable.unByKey(armed.key); if (armed.hd.alive()) { armed.hd.setInteractive(true); armed.hd.el.removeAttribute('data-plan-scan-pick'); } armed = null; }
      function stopPick() { if (!s.step) return false; disarm(); s.step = ''; s.point = null; step(); mark(); return true; }
      /** The point's coordinates typed: a grid cross on the sheet, or a point measured elsewhere. */
      async function typed() {
        const own = grid(); const field = (key) => /** @type {any} */ (h('dm-input', { label: t('planscan.typed.' + key), inputmode: 'decimal', 'data-plan-scan-typed': key }));
        const n = field('n'); const e = field('e'); const sys = /** @type {any} */ (h('dm-select', { label: t('newplan.crs'), 'data-plan-scan-typed': 'crs' }));
        // A system of the municipality's own, from before SWEREF 99 (data/local-grids): typed once, chosen again after.
        let locals = await grids.list(); const parts = { name: field('name'), lon0: field('lon0'), k0: field('k0'), falseN: field('falseN'), falseE: field('falseE') };
        parts.name.removeAttribute('inputmode'); parts.lon0.removeAttribute('inputmode'); parts.lon0.setAttribute('help', t('planscan.typed.lon0.help'));
        const own2 = h('div', { class: 'dm-stack-sm', 'data-plan-scan-local': '' }, h('p', { class: 'dm-help dm-small', text: t('planscan.local.help') }), ...Object.values(parts));
        const away = basic.button({ label: t('planscan.local.remove'), icon: 'trash-2', size: 'sm', variant: 'ghost', title: t('planscan.local.remove'), 'data-plan-scan-local-remove': '', onClick: async () => { const gone = locals.find((g) => 'local:' + g.id === sys.value); if (!gone || !(await ui.dialog.confirm(t('planscan.local.remove.confirm', { name: gone.name }), { okLabel: t('planscan.local.remove'), danger: true }))) return; await grids.drop(gone.id); locals = await grids.list(); offer(String(own)); } });
        const offer = (value) => {
          sys.options = [own].concat(SYSTEMS.filter((c) => c !== own)).map((c) => ({ value: String(c), label: geo.crsText(c) })).concat(locals.map((g) => ({ value: 'local:' + g.id, label: g.name })), [{ value: 'new', label: t('planscan.local.new') }]);
          sys.value = sys.options.some((x) => x.value === value) ? value : String(own); shown();
        };
        const shown = () => { own2.hidden = sys.value !== 'new'; away.hidden = !sys.value.startsWith('local:'); };
        sys.addEventListener('change', shown); offer(lastSystem.get(plan().id) || String(own));
        /** @type {number[]|null} */ let at = null; let fresh = /** @type {any} */ (null);
        const check = () => {
          const [vn, ve] = [numberIn(n.value), numberIn(e.value)]; n.error = Number.isFinite(vn) ? '' : t('planscan.typed.err'); e.error = Number.isFinite(ve) ? '' : t('planscan.typed.err');
          fresh = null; let from = /** @type {any} */ (locals.find((g) => 'local:' + g.id === sys.value) || Number(sys.value));
          if (sys.value === 'new') {
            const got = grids.from(Object.fromEntries(Object.entries(parts).map(([k, x]) => [k, x.value]))); for (const [k, x] of Object.entries(parts)) x.error = got.wrong.includes(k) ? t('planscan.typed.err.' + (k === 'falseN' || k === 'falseE' ? 'number' : k)) : '';
            if (!got.grid) return false; fresh = from = got.grid;
          }
          if (n.error || e.error) return false;
          at = scan.convert(ve, vn, from, own);
          const g = at && geo.toWgs84({ type: 'Point', coordinates: at }, 'EPSG:' + own); const c = g && g.coordinates;
          // Outside Sweden: north and east in each other's place, or another system.
          if (!c || !(c[0] > 8 && c[0] < 28 && c[1] > 54 && c[1] < 70)) { n.error = t('planscan.typed.err.place'); return false; }
          return true;
        };
        const ok = await ui.dialog.open({ title: t('planscan.typed'), help: 'planer', body: h('div', { class: 'dm-stack', 'data-plan-scan-typed-dialog': '' }, sys, away, own2, n, e), actions: [{ label: t('common.cancel'), value: false }, { label: t('common.add'), value: true, variant: 'primary', check }] });
        if (ok !== true || !at) return;
        lastSystem.set(plan().id, fresh ? 'local:' + (await grids.keep(fresh)).id : sys.value);
        if (s.step === 'map' && s.point) whole(at[0], at[1]);
      }

      // ---- the marks -----------------------------------------------------------------------------------------------
      function styleOf(ol, label, p) {
        const tk = theme.tokens(); const color = p.out ? tk.muted : p.suspect ? tk.error : tk.accent;
        return new ol.style.Style({ image: new ol.style.Circle({ radius: 6, fill: new ol.style.Fill({ color }), stroke: new ol.style.Stroke({ color: tk.background, width: 2 }) }),
          text: new ol.style.Text({ text: label, offsetX: 14, offsetY: -10, font: '600 13px sans-serif', fill: new ol.style.Fill({ color }), stroke: new ol.style.Stroke({ color: tk.background, width: 4 }) }) });
      }
      /** The points drawn on the sheet and on the map, with their numbers. */
      function mark() {
        const ol = /** @type {any} */ (globalThis).ol; if (!ol || gone) return;
        const all = s.pairs.map((p, i) => Object.assign({}, p, { nr: i + 1, suspect: !!s.fit && s.fit.ok && s.fit.suspect === i })).concat(s.point ? [Object.assign({ nr: s.pairs.length + 1 }, s.point)] : []);
        const feature = (p, at) => { const f = new ol.Feature(new ol.geom.Point(at)); f.setStyle(styleOf(ol, String(p.nr), p)); return f; };
        if (sheetMap) { sheetMap.dmMarks.clear(); sheetMap.dmMarks.addFeatures(all.map((p) => feature(p, [p.u, -p.v]))); }
        const hd = o.map(); if (!hd || !hd.alive()) return;
        if (!marks || marks.hd !== hd) { const source = new ol.source.Vector(); const layer = new ol.layer.Vector({ source, zIndex: hd.nextZ() }); hd.map.addLayer(layer); marks = { hd, source, layer }; }
        marks.source.clear();
        marks.source.addFeatures(all.filter((p) => Number.isFinite(p.e)).map((p) => { const g = geo.toWgs84({ type: 'Point', coordinates: [p.e, p.n] }, 'EPSG:' + grid()); return g ? feature(p, hd.toMap(g.coordinates)) : null; }).filter(Boolean));
      }

      // ---- the inspector --------------------------------------------------------------------------------------------
      function points() {
        const f = s.fit; const off = (i) => (f && f.ok && (f.sigma !== null || s.pairs[i].out) && f.off[i] !== null ? metres(f.off[i]) : '–');
        return s.pairs.map((p, i) => {
          const sus = !!f && f.ok && f.suspect === i; const name = t('planscan.point', { n: i + 1 });
          const use = /** @type {any} */ (h('dm-switch', { label: t('planscan.point.use'), 'data-plan-scan-use': String(i) })); use.checked = !p.out;
          use.addEventListener('change', () => { p.out = !use.checked; altered(); draw(); mark(); });
          return h('div', { class: 'dm-row-wrap', 'data-plan-scan-point': String(i), 'data-plan-scan-suspect': sus ? '' : null }, h('strong', { text: name }), h('span', { class: 'dm-num', 'data-plan-scan-off': '', text: off(i) }), sus ? h('dm-badge', { kind: 'warn', text: t('planscan.suspect') }) : null, use,
            basic.button({ label: t('planscan.point.remove', { n: i + 1 }), icon: 'trash-2', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('planscan.point.remove', { n: i + 1 }), 'data-plan-scan-remove': String(i), onClick: () => { s.pairs.splice(i, 1); altered(); draw(); mark(); } }));
        });
      }
      const results = h('div', { class: 'dm-stack-sm', 'data-plan-scan-result': '' });
      function drawResults() {
        const f = s.fit; if (!f || !s.canvas) { replace(results); return; }
        if (!f.ok) { replace(results, h('p', { class: f.reason === 'few' ? 'dm-help dm-small' : 'dm-warn dm-small', 'data-plan-scan-reason': f.reason, text: t('planscan.err.' + f.reason, { n: f.least }) })); return; }
        const stated = numberIn(s.scale); const sc = scan.scaleOf(f, numberIn(s.dpi), stated); const line = scan.lineWidth(stated); const sure = scan.uncertainty(f, stated);
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = [
          { label: t('planscan.sigma'), value: f.sigma === null ? t('planscan.sigma.none', { n: f.least + 1 }) : metres(f.sigma) }, f.sigma === null ? null : { label: t('planscan.most'), value: metres(f.most) },
          { label: t('planscan.pixel'), value: metres(f.pixel) }, line ? { label: t('planscan.line'), value: metres(line) } : null,
          sc ? { label: t('planscan.scale.found'), value: '1:' + i18n.formatNumber(Math.round(sc.scale)) + (sc.off === null ? '' : ` (${sc.off >= 0 ? '+' : '−'}${i18n.formatNumber(Math.abs(sc.off) * 100, { maximumFractionDigits: 1 })} %)`) } : null,
          f.kind === 'affine' ? { label: t('planscan.skew'), value: `${i18n.formatNumber(Math.abs(f.scales[0] / f.scales[1] - 1) * 100, { maximumFractionDigits: 2 })} %` } : null,
          sure ? { label: t('planscan.sure'), value: `${i18n.formatNumber(sure, { maximumFractionDigits: 1 })} m` } : null,
        ].filter(Boolean);
        const kept = s.notes.scans.find((x) => scan.keyOf(x) === scan.keyOf(s.item));
        replace(results, kv, sc && sc.wrong ? h('p', { class: 'dm-warn dm-small', 'data-plan-scan-scale-wrong': '', text: t('planscan.scale.wrong') }) : null,
          h('div', { class: 'dm-row-wrap' }, basic.button({ label: t(kept ? 'planscan.place.again' : 'planscan.place'), icon: 'layers', variant: 'primary', size: 'sm', title: t('planscan.place.hint'), loading: s.busy === 'place', disabled: s.step === 'map' ? true : null, 'data-plan-scan-place': '', onClick: () => { place(); } })));
      }
      async function place() {
        if (s.busy || !s.fit || !s.fit.ok) return;
        stopPick(); clearTimeout(waiting); waiting = 0; s.busy = 'place'; s.error = ''; draw();
        try {
          const id = plan().id; const done = await scan.keep(id, Object.assign({}, s.item, { pairs: s.pairs, transform: s.transform, scale: numberIn(s.scale), dpi: numberIn(s.dpi), small: !!s.small }), s.canvas, s.fit, grid());
          if (gone) return;
          s.notes = await work.read(id); s.busy = '';
          if (o.overlays) { if (done.was && o.overlays.shown.includes(done.was)) await o.overlays.toggle(done.was); if (!o.overlays.shown.includes(done.raster.id)) await o.overlays.toggle(done.raster.id); }
          const said = t(done.facts ? 'planscan.placed' : 'planscan.placed.kept'); shell.log(said, 'ok'); ui.toast.show(said, { kind: 'ok', timeout: 9000 });
          o.placed(); draw(); mark();
        } catch (err) { failed(err); ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 9000 }); }
      }
      /** A plan map from the computer taken in where the person stands, with its original kept: without it only a small preview could be read (P-1312). */
      const fetchButton = () => basic.button({ label: t('planscan.fetch'), icon: 'download', size: 'sm', title: t('planscan.fetch.hint'), disabled: s.busy ? true : null, 'data-plan-scan-fetch': '', onClick: () => { fetchSheet().catch(failed); } });
      async function fetchSheet() {
        const files = await D.require('platform/files').pick({ accept: 'image/png,image/jpeg,image/webp,.pdf', multiple: true }); if (!files.length || gone) return;
        const importer = await D.ensure(['import'], () => D.require('io/import')); s.error = ''; s.busy = 'fetch'; draw(); let first = '';
        try {
          const pdfs = files.filter((f) => /\.pdf$/i.test(f.name)); const pictures = files.filter((f) => !pdfs.includes(f));
          const take = async (list, options) => { if (!list.length) return; const meta = await importer.runFiles(list, options, importer.baseName(list[0].name)); first = first || meta.id; };
          // Beside the plan: a dataset made is chosen otherwise, and the plan with this step would be left.
          await take(pictures, { format: 'images', originals: true, beside: true }); await take(pdfs, { format: 'documents', beside: true });
        } finally { s.busy = ''; await shell.reloadDatasets(); }
        if (gone) return;
        s.list = scan.candidates(ctx.store.get().datasets || []).filter((c) => c.id !== plan().id);
        if (s.list.some((c) => c.id === first)) await choose(first, null); else throw new Error(t('planscan.fetch.none'));
      }
      function draw() {
        if (gone) return;
        if (!s.list.length) {
          replace(bar); replace(el, h('p', { class: 'dm-help dm-small', text: t('planscan.none') }), h('div', { class: 'dm-row-wrap' }, fetchButton(), closeButton()), s.busy ? h('dm-progress', { indeterminate: true, said: true, label: t('planscan.busy.' + s.busy) }) : null, s.error ? h('p', { class: 'dm-error dm-small', text: s.error }) : null);
          return;
        }
        const select = (label, attr, options, value, change) => { const x = /** @type {any} */ (h('dm-select', { label, ['data-plan-scan-' + attr]: '' })); x.options = options; x.value = value; x.addEventListener('change', () => change(x.value)); return x; };
        const again = (patch) => { open(Object.assign({}, s.item, patch)).catch(failed); };
        const file = s.item && s.files.find((f) => f.name === s.item.file);
        const input = (key, label, help) => { const x = /** @type {any} */ (h('dm-input', { label, help, inputmode: 'decimal', ['data-plan-scan-' + key]: '' })); x.value = s[key]; x.addEventListener('input', () => { s[key] = x.value; later(); drawResults(); }); return x; };
        const ready = !!s.canvas && !s.busy;
        // The pointing's own buttons stand over the sheet, in reach also where the inspector is a sheet over the map.
        replace(bar,
          s.step ? basic.button({ label: t('planscan.stop'), icon: 'check', size: 'sm', title: t('planscan.stop'), 'data-plan-scan-stop': '', onClick: () => stopPick() })
            : basic.button({ label: t('planscan.add'), icon: 'map-pin', size: 'sm', title: t('planscan.add.hint'), disabled: ready && o.map() ? null : true, 'data-plan-scan-add': '', onClick: begin }),
          s.step === 'map' ? basic.button({ label: t('planscan.typed'), icon: 'square-pen', size: 'sm', title: t('planscan.typed.hint'), 'data-plan-scan-type': '', onClick: () => { typed().catch(failed); } }) : null,
          s.fit && s.fit.ok && s.fit.sigma !== null ? h('span', { class: 'dm-small', 'data-plan-scan-sigma': '', text: `${t('planscan.sigma')}: ${metres(s.fit.sigma)}` }) : null, closeButton());
        drawResults();
        replace(el,
          select(t('planscan.sheet'), 'dataset', s.list.map((c) => ({ value: c.id, label: c.name })), s.item ? s.item.dataset : '', (v) => { choose(v, null).catch(failed); }),
          h('div', { class: 'dm-row-wrap' }, fetchButton()),
          s.files.length > 1 ? select(t('planscan.file'), 'file', s.files.map((f) => ({ value: f.name, label: f.name })), s.item ? s.item.file : '', (v) => again({ file: v, page: 1 })) : null,
          file && file.pages > 1 ? select(t('planscan.page'), 'page', Array.from({ length: file.pages }, (_x, i) => ({ value: String(i + 1), label: String(i + 1) })), String(s.item.page || 1), (v) => again({ page: Number(v) })) : null,
          s.busy ? h('dm-progress', { indeterminate: true, said: true, label: t('planscan.busy.' + s.busy) }) : null, s.error ? h('p', { class: 'dm-error dm-small', text: s.error }) : null,
          s.canvas && s.small ? h('p', { class: 'dm-warn dm-small', 'data-plan-scan-small': '', text: t('planscan.small', { n: i18n.formatNumber(Math.max(s.canvas.width, s.canvas.height)) }) }) : null,
          ...points(),
          h('div', { class: 'dm-row-wrap' }, input('scale', t('planscan.scale'), t('planscan.scale.help')), input('dpi', t('planscan.dpi'), t('planscan.dpi.help'))),
          select(t('planscan.transform'), 'transform', ['helmert', 'affine'].map((k) => ({ value: k, label: t('planscan.transform.' + k) })), s.transform, (v) => { s.transform = v === 'affine' ? 'affine' : 'helmert'; if (s.pairs.length) altered(); else refit(); draw(); mark(); }),
          results);
      }
      const closeButton = () => basic.button({ label: t('common.close'), icon: 'x', size: 'sm', variant: 'ghost', title: t('common.close'), 'data-plan-scan-close': '', onClick: () => o.onClose() });

      draw(); load().catch(failed);
      return {
        id: plan().id, el, side, state: s, place, escape: stopPick,
        /** The plan's map was drawn anew: the marks and the pick go on it. */
        mapDrawn() { marks = null; if (s.step === 'map') { armed = null; arm(); } mark(); if (sheetMap) sheetMap.updateSize(); },
        /** What to do next, for the line at the view's foot; '' while no point is being pointed out. */
        hint: () => (s.step ? t('planscan.step.' + s.step, { n: s.pairs.length + 1 }) : ''),
        get busy() { return !!s.step; }, get sheetMap() { return sheetMap; },
        destroy() { if (waiting) remember(); disarm(); gone = true; if (marks && marks.hd.alive()) marks.hd.map.removeLayer(marks.layer); dropSheet(); side.remove(); },
      };
    }
    return { create, PICK, inField };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * *Underlag* under a storey in plan (PLAN 15 f, K5, as Bonsai's and BIMCraft's underlays): a line under the plan in Bearbeta's model
 * view with the button *Underlag*, which opens the model's underlays on the storey shown. *Lägg till underlag* lists the workspace's
 * DXF drawings, image collections and PDF documents (data/underlays `candidates`); each underlay has *Visa*, its opacity, *Placering*
 * (origin, scale, rotation, the DXF's units or the PDF's page, the picture or document of a collection) and *Kalibrera*: one known
 * length (ui/bearbeta/underlay-measure), or two points
 * pointed at on the underlay and the two points of the model they are, pointed at in the plan or typed in, give the placement
 * (`twoPoint`). Pointing snaps as the modelling tools do, so a DXF's ends and the model's corners are hit exactly. The underlays are
 * kept in the model's `_meta` (data/underlays `write`), never in the IFC file (B-134); the plan draws them (viz/ol-storey
 * `setDrawing`), and a DXF's lines snap as the plan's do. *Bygg delar* finds walls, openings and more in a DXF's lines
 * (ui/bearbeta/drawing-parts), and *En våning per sida* lays the pages of a PDF under a storey each (ui/bearbeta/page-storeys). The handle stays on the line's element as `_dmUnderlays` for the tests.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-underlays', ['ui/base', 'ui/basic', 'data/underlays', 'data/underlay-place', 'data/page-storeys', 'ui/bearbeta/underlay-measure', 'ui/bearbeta/scale-note', 'ui/bearbeta/underlay-straight'], (base, basic, underlays, underlayPlace, pageStoreys, measure, scaleNote, straightening) => {
    const { h, t, i18n, replace } = base;
    /** Whether the panel was open, per model, while the app runs. @type {Map<string, boolean>} */
    const opened = new Map();
    /** The height given by hand to Bygg delar's list. */ let listHeight = '';
    /** The lines of underlays that show, the model's storeys as last seen, and the underlays that went with a storey undone, per model. */
    /** Which underlay an item is, also in a line made anew, whose items are other objects: what it shows, and which of those alike. @param {any[]} items @param {any} item */
    const whichOf = (items, item) => { const what = (/** @type {any} */ x) => JSON.stringify([x.dataset, x.storey, x.file || '', x.page || 0]); return what(item) + ' ' + items.filter((x) => what(x) === what(item)).indexOf(item); };
    /** What was pointed at when a line was made anew (a tablet turned, another theme): Kalibrera and Räta upp go on in the next one. @type {Map<string, any>} */ const pointed = new Map();
    const lines = new Map(); const seen = new Map(); const away = new Map(); let following = Promise.resolve();
    /**
     * The underlays follow the model's storeys (P-1844): those laid with a storey made for them go when it is undone, and come back when
     * it is made again. Told of the storeys whenever they may have changed. @param {string} id the model @param {Array<{key: string, name: string, id?: any}>} now
     * @returns {Promise<void>}
     */
    function follow(id, now) {
      const was = seen.get(id) || [];
      if (!now.length || JSON.stringify(was) === JSON.stringify(now)) return following;
      seen.set(id, now);
      following = following.then(async () => {
        const line = lines.get(id); if (line) await line.ready;
        const items = line ? line.state.items : await underlays.read(id); if (!away.has(id)) away.set(id, await underlays.readAway(id));
        const got = pageStoreys.follow(items, away.get(id) || [], was, now);
        if (!got.changed) return;
        away.set(id, got.away); if (line) line.take(got.items); await underlays.write(id, got.items, got.away);
      }).catch((err) => D.log('plan-underlays', err));
      return following;
    }
    /** How long after the last change the underlays are kept (ms). */
    const SAVE_DELAY = 400;
    /** How near (pixels) a point snaps when pointing. */
    const PICK = 10;
    /** The scale a picture or a page that says none is laid at before it is placed: 1:100. */
    const PAPER_SCALE = 100;
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/[\s  ]/g, '').replace(',', '.'); return x && /^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(x) ? Number(x) : NaN; };
    const fmt = (v, digits = 4) => i18n.formatNumber(Number(v), { maximumFractionDigits: digits }).replace(/[\s  ]/g, '');
    const STEPS = ['own1', 'own2', 'model1', 'model2'];

    /**
     * The line of underlays under one storey's plan.
     * @param {any} ctx the shell's context (ui)
     * @param {{view: any, datasetId: string, storey: string, el: HTMLElement, datasets: () => any[], parts?: any}} o the plan's handle
     *   (viz/ol-storey), the model, the storey's key, the element to draw in, the workspace's datasets, and what Bygg delar
     *   (ui/bearbeta/drawing-parts) needs of the model, when parts can be built out of an underlay
     * @returns {{state: any, destroy: () => void, ready: Promise<void>}}
     */
    function create(ctx, o) {
      const ui = { toast: ctx.ui.toast, button: basic.button, select: basic.select };
      const view = o.view;
      const s = {
        /** Every underlay of the model, on every storey. @type {any[]} */ items: [],
        open: !!opened.get(o.datasetId), fetching: false, placing: /** @type {any} */ (null), loading: new Set(), errors: new Map(),
        /** The units a DXF gives itself ($INSUNITS), per dataset. @type {Map<string, string>} */ fileUnits: new Map(),
        /** The files of a collection, per dataset. @type {Map<string, any[]>} */ files: new Map(),
        /** Kalibrera: the underlay, the step pointed at (or -1), its own points and the model's. */
        cal: /** @type {{item: any, how: string, step: number, own: Array<number[]|null>, model: Array<number[]|null>}|null} */ (null),
        /** Räta upp: the photo and the corners pointed at, in its own coordinates. */ straight: /** @type {{item: any, own: number[][]}|null} */ (null),
        /** What the drawings calibrated say of their size (data/drawing-scale), null while it is read, by the underlay's key. @type {Map<string, any>} */ checks: new Map(),
        /** Bygg delar: the underlay and its panel. */
        parts: /** @type {{item: any, panel: any}|null} */ (null),
      };
      const keys = new WeakMap(); let nextKey = 0;
      const keyOf = (item) => { if (!keys.has(item)) keys.set(item, 'underlay-' + (++nextKey)); return keys.get(item); };
      let alive = true; let saveTimer = null;
      /** The tool the plan had before pointing, given back after. */
      let before = null; let pointer = null;
      const here = () => s.items.filter((x) => x.storey === o.storey);
      const nameOf = (item) => {
        const ds = (o.datasets() || []).find((d) => d.id === item.dataset);
        const base = ds ? ds.name : t('model.plan.underlays.gone');
        const file = item.file && s.files.has(item.dataset) && s.files.get(item.dataset).length > 1 ? ' · ' + item.file : '';
        return base + file + (item.kind === 'pdf' ? ' · ' + t('model.plan.underlays.page.n', { n: item.page || 1 }) : '');
      };
      const toast = (err) => ui.toast.show(String((err && err.message) || err), { kind: 'error' });

      function save() {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(() => { saveTimer = null; underlays.write(o.datasetId, s.items).catch((err) => { D.log('plan-underlays', err); toast(err); }); }, SAVE_DELAY);
      }
      /** Keeps the underlays now (tests, and when the view goes with a change waiting). */
      function flush() {
        if (!saveTimer) return Promise.resolve();
        clearTimeout(saveTimer); saveTimer = null;
        return underlays.write(o.datasetId, s.items);
      }

      /** Draws an underlay in the plan, read the first time it shows. @param {any} item */
      async function draw(item) {
        const key = keyOf(item);
        if (!item.visible) { view.drawingStyle(key, { visible: false }); return; }
        s.loading.add(key); s.errors.delete(key); render();
        try {
          const src = await underlays.sourceOf(item);
          if (!alive || !s.items.includes(item) || item.storey !== o.storey) return;
          if (src.kind === 'dxf') s.fileUnits.set(item.dataset, src.units || '');
          const geo = underlays.geometryOf(item, src);
          view.setDrawing(key, Object.assign(geo, { opacity: item.opacity, visible: item.visible }));
          if (src.kind === 'dxf' && src.cut) s.errors.set(key, t('model.plan.underlays.cut'));
        } catch (err) {
          D.log('plan-underlays', err);
          s.errors.set(key, String((err && err.message) || err));
          view.dropDrawing(key);
        } finally { s.loading.delete(key); if (alive) render(); }
      }
      /** The files of a collection, read once. @param {string} id @param {string} kind */
      async function filesOf(id, kind) {
        if (s.files.has(id)) return s.files.get(id);
        const ds = (o.datasets() || []).find((d) => d.id === id);
        const list = ds ? await underlays.filesOf(ds, kind) : [];
        s.files.set(id, list);
        return list;
      }

      /** The scale each page says, by the page. @type {Map<string, number|null>} */ const saidScale = new Map();
      const pageKey = (/** @type {any} */ x) => [x.dataset, x.file || '', x.page || 1].join('|');
      /** Whether a person has given the underlay its scale: neither the page's own nor the one assumed. */
      const scaled = (/** @type {any} */ x) => x.scale !== PAPER_SCALE && x.scale !== saidScale.get(pageKey(x));
      /** A page gets the scale it says itself, unless a person has given it one; another page of the document gets its own. @param {any} item @param {(() => void)|null} turn to the other page, once it is known whether the scale is a person's */
      async function toOwnScale(item, turn) {
        const given = scaled(item); if (turn) turn(); if (item.kind !== 'pdf' || given) return; const key = pageKey(item);
        if (!saidScale.has(key)) saidScale.set(key, await D.require('data/underlay-drawing').scaleOn(item).catch((/** @type {any} */ err) => { D.log('plan-underlays', err); return null; }));
        if (key === pageKey(item)) item.scale = saidScale.get(key) || PAPER_SCALE;
      }
      /**
       * Lays a dataset under the storey: a DXF at its own coordinates in its units ($INSUNITS, else millimetres to be chosen), a
       * page at the scale it says (P-2975), a picture or a page that says none at 1:100; one that would lie outside what the plan shows is moved to its middle. A DXF with a known coordinate
       * system lies where it says, when the model is placed on the map (data/underlay-place).
       * @param {{id: string, kind: string}} c
       */
      async function add(c) {
        const item = underlays.normalize({ dataset: c.id, kind: c.kind, storey: o.storey, origin: [0, 0], scale: c.kind === 'dxf' ? 1 : PAPER_SCALE, rotation: 0, units: c.kind === 'dxf' ? 'mm' : undefined, opacity: 0.6, visible: true });
        if (c.kind !== 'dxf') { const files = await filesOf(c.id, c.kind); if (files[0]) item.file = files[0].name; }
        const src = await underlays.sourceOf(item); await toOwnScale(item, null);
        if (!alive) return null;
        if (src.kind === 'dxf' && src.units) item.units = src.units;
        if (src.kind === 'dxf' && src.swapped) item.swapped = true;
        const mapped = await onMap(item, src);
        if (!alive) return null;
        const ext = underlays.extentOf(item, src);
        const size = view.map.getSize();
        const shown = size ? view.map.getView().calculateExtent(size) : null;
        const outside = shown && (ext[2] < shown[0] || ext[0] > shown[2] || ext[3] < shown[1] || ext[1] > shown[3]);
        if (outside && mapped) showBoth(ext, shown);
        else if (outside || src.kind !== 'dxf') {
          const c0 = view.map.getView().getCenter() || [0, 0];
          item.origin = [Math.round((item.origin[0] + c0[0] - (ext[0] + ext[2]) / 2) * 1000) / 1000, Math.round((item.origin[1] + c0[1] - (ext[1] + ext[3]) / 2) * 1000) / 1000];
        }
        s.items.push(item);
        s.placing = item;
        save();
        await draw(item);
        return item;
      }
      /**
       * Hämta en fil (P-2914): a drawing, a picture or a PDF of the computer's taken into the workspace, beside the model that stays
       * chosen, and laid under the storey at once. @param {File} [given] the file (tests)
       */
      async function fetchFile(given) {
        const file = given || (await D.require('platform/files').pick({ accept: '.dxf,.pdf,image/png,image/jpeg,image/webp' }))[0]; if (!file || s.fetching) return null;
        s.fetching = true; render();
        try {
          const importer = await D.ensure(['import'], () => D.require('io/import')); const format = /\.dxf$/i.test(file.name) ? 'model' : /\.pdf$/i.test(file.name) ? 'documents' : 'images';
          const meta = await importer.run(file, format === 'images' ? { format, originals: true, beside: true } : { format, beside: true }, null, importer.baseName(file.name));
          if (ctx.shell) await ctx.shell.reloadDatasets();
          const c = underlays.candidates([meta])[0]; if (!c) throw new Error(t('commands.err.import.unknown', { name: file.name }));
          // The plan may have been drawn anew meanwhile: the line that stands there now takes it, when it is of the same storey.
          const line = alive ? api : lines.get(o.datasetId); return line && line.storey === o.storey ? await line.add(c) : null;
        } finally { s.fetching = false; if (alive) render(); }
      }
      /** The plan zoomed out so that a drawing beside what it shows is seen with it. */
      function showBoth(ext, shown) { view.map.getView().fit([Math.min(ext[0], shown[0]), Math.min(ext[1], shown[1]), Math.max(ext[2], shown[2]), Math.max(ext[3], shown[3])]); }
      /** Puts a drawing where its coordinate system and the model's say it lies, and tells; false when they do not say. @param {any} item @param {any} src */
      async function onMap(item, src) {
        if (item.kind !== 'dxf') return false;
        const got = await underlayPlace.find(o.datasetId, item, src, (p) => view.toPlan(p)).catch((err) => { D.log('plan-underlays', err); return null; });
        if (!alive || !got || !got.crs) return false;
        if (!got.at) { ui.toast.show(t(got.why === 'far' ? 'model.plan.underlays.map.far' : 'model.plan.underlays.map.none', { km: i18n.formatNumber(Math.round((got.distance || 0) / 1000)), crs: got.crs }), { kind: 'warn' }); return false; }
        Object.assign(item, got.at);
        ui.toast.show(t('model.plan.underlays.map.done', { crs: got.crs }), { kind: 'ok' });
        return true;
      }
      /**
       * En våning per sida: the pages of a PDF each under a storey of its own, the storeys made where the model lacks them.
       * @param {string} id the document's dataset @param {string} file
       */
      async function addPages(id, file) {
        const ds = (o.datasets() || []).find((d) => d.id === id);
        return D.require('ui/bearbeta/page-storeys').open(ctx, { dataset: id, file, name: file || (ds && ds.name) || '', storey: o.storey, host: o.parts,
          // The first page's middle in the middle of what the plan shows, and the other pages corner to corner with it.
          origin: (item, size) => { const c0 = (view.map && view.map.getView() && view.map.getView().getCenter()) || [0, 0]; const f = underlays.UNITS[item.units] * item.scale; return [0, 1].map((q) => Math.round((c0[q] - f * size[q] / 2) * 1000) / 1000); },
          // The plan may have been made anew while the dialog stood open (a tablet turned): the one shown now gets them.
          lay: (items) => { const line = alive ? api : lines.get(o.datasetId) || api; return line.layPages(items); } });
      }
      async function layPages(/** @type {any[]} */ items) {
        // A page laid again under its storey takes its former place in the list.
        const same = (x, y) => x.dataset === y.dataset && x.storey === y.storey && (x.file || '') === (y.file || '') && x.page === y.page;
        for (const old of s.items.filter((x) => items.some((y) => same(x, y)))) { view.dropDrawing(keyOf(old)); if (s.placing === old) s.placing = null; }
        s.items = s.items.filter((x) => !items.some((y) => same(x, y))).concat(items); away.set(o.datasetId, []);
        await underlays.write(o.datasetId, s.items, []);
        if (alive) { render(); await Promise.all(here().filter((x) => items.includes(x)).map((x) => draw(x))); }
      }
      /** Other underlays than those shown, by `follow`: what is no longer there leaves the plan, what came is drawn. @param {any[]} items */
      function take(items) {
        if (!alive) return;
        for (const old of s.items.filter((x) => !items.includes(x))) { if (s.cal && s.cal.item === old) stopCalibration(); if (s.straight && s.straight.item === old) stopStraight(); if (s.parts && s.parts.item === old) stopParts(); view.dropDrawing(keyOf(old)); if (s.placing === old) s.placing = null; }
        const fresh = items.filter((x) => !s.items.includes(x)); s.items = items; render();
        for (const x of here().filter((y) => fresh.includes(y))) draw(x).catch((err) => D.log('plan-underlays', err));
      }
      function remove(item) {
        if (s.cal && s.cal.item === item) stopCalibration();
        if (s.straight && s.straight.item === item) stopStraight();
        if (s.parts && s.parts.item === item) stopParts();
        view.dropDrawing(keyOf(item));
        s.items = s.items.filter((x) => x !== item);
        if (s.placing === item) s.placing = null;
        save(); render();
      }
      /** A changed placement, file or page: drawn anew and kept. */
      function changed(item) { save(); draw(item).catch((err) => D.log('plan-underlays', err)); if (s.parts && s.parts.item === item) s.parts.panel.moved(); }
      /** Bygg delar on an underlay, one at a time; the button chosen again closes it. @param {any} item */
      function openParts(item, go = false) {
        const was = s.parts && s.parts.item === item;
        stopParts(); stopCalibration(); stopStraight();
        // The placement's fields would stand between the buttons and what is found.
        if (!was) s.placing = null;
        if (!was) s.parts = { item, panel: D.require('ui/bearbeta/drawing-parts').create(ctx, { view, item, name: nameOf(item), storey: o.storey, host: o.parts, go, again: (/** @type {boolean} */ measured) => { inNext(item, (line, same) => (measured ? line.calibrate(same) : line.openParts(same, true))).catch((err) => D.log('plan-underlays', err)); }, calibrate: () => { calibrate(item); render(); }, placed: () => { save(); draw(item).catch((err) => D.log('plan-underlays', err)); }, laid: () => item.kind === 'dxf' || scaled(item), done: () => { s.parts = null; render(); } }) };
        render();
      }
      /** The line that shows now, once it has its underlays: this one was taken away while a question stood open. @param {any} item @param {(line: any, same: any) => void} act */
      async function inNext(item, act) {
        const which = whichOf(s.items, item);
        for (let i = 0; i < 100; i++) {
          const line = lines.get(o.datasetId); if (line) await line.ready;
          if (line && lines.get(o.datasetId) === line) { const same = line.state.items.find((/** @type {any} */ x) => whichOf(line.state.items, x) === which); if (same && line.storey === item.storey) act(line, same); return; }
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
      function stopParts() { if (s.parts) s.parts.panel.destroy(); s.parts = null; }

      // ---- Kalibrera ----
      /** The point under a pixel in the storey's plane, snapped as the tools snap (ends, crossings, middles) within PICK pixels. */
      function pointAt(x, y) {
        const q = view.map.getCoordinateFromPixel([x, y]);
        const res = view.map.getView().getResolution() || 1;
        const hit = view.snapNear ? view.snapNear(view.toWorld(q), PICK * res, null, { ext: false, perp: false, on: false }) : null;
        return hit ? view.toPlan(hit.at) : q;
      }
      function marks() {
        if (s.straight) { const tr = underlays.transformOf(s.straight.item); const pts = s.straight.own.map((p) => view.toWorld(tr.to(p))); view.setSketch({ handles: pts, lines: pts.length > 1 ? [pts.length > 3 ? pts.concat([pts[0]]) : pts] : [] }); return; }
        if (!s.cal) { view.setSketch(null); return; }
        const tr = underlays.transformOf(s.cal.item);
        const pts = s.cal.own.filter(Boolean).map((p) => tr.to(p)).concat(s.cal.model.filter(Boolean));
        view.setSketch({ handles: pts.map((q) => view.toWorld(q)) });
      }
      /** The points a calibration asks for. @param {any} c */
      const stepsOf = (c) => (c.how === 'length' ? [0, 1] : [0, 1, 2, 3]);
      function point(step) {
        if (!s.cal) return;
        s.cal.step = step;
        if (!pointer) {
          before = view.tool();
          pointer = {
            click: (x, y) => {
              if (!s.cal || s.cal.step < 0) return;
              const q = pointAt(x, y);
              const i = s.cal.step;
              if (i < 2) s.cal.own[i] = underlays.transformOf(s.cal.item).from(q);
              else s.cal.model[i - 2] = [Math.round(q[0] * 1e4) / 1e4, Math.round(q[1] * 1e4) / 1e4];
              const next = stepsOf(s.cal).find((k) => (k < 2 ? !s.cal.own[k] : !s.cal.model[k - 2]));
              if (next === undefined) stopPointing(); else s.cal.step = next;
              marks(); render();
            },
            key: (ev) => { if (ev.key === 'Escape') { if (ev.preventDefault) ev.preventDefault(); stopPointing(); render(); } },
          };
        }
        view.setTool(pointer);
        render();
      }
      function stopPointing() {
        if (s.cal) s.cal.step = -1;
        if (pointer && view.tool() === pointer) view.setTool(before);
        pointer = null; before = null;
      }
      /** The four corners of a photo pointed at; the clicks go to nothing's ends, since the photo has none. @param {any} item @param {boolean} [look] whether it is shown whole */
      function straighten(item, look = true) {
        stopCalibration(); stopParts(); stopStraight(); s.placing = null; s.straight = { item, own: [] }; before = view.tool();
        pointer = { click: (/** @type {number} */ x, /** @type {number} */ y) => { const c = s.straight; if (!c || c.own.length >= 4) return; c.own.push(underlays.transformOf(c.item).from(view.map.getCoordinateFromPixel([x, y]))); if (c.own.length === 4) stopPointing(); marks(); render(); },
          key: (/** @type {any} */ ev) => { if (ev.key === 'Escape') { if (ev.preventDefault) ev.preventDefault(); stopStraight(); render(); } } };
        view.setTool(pointer); if (look) whole(item, () => !!s.straight).catch((err) => D.log('plan-underlays', err));
      }
      function stopStraight() { if (!s.straight) return; stopPointing(); s.straight = null; marks(); }
      /** The photo made straight by the corners, or as it came. @param {boolean} on */
      async function applyStraight(on) {
        const c = s.straight; if (!c) return false; const src = await underlays.sourceOf(c.item); const got = underlays.straightened(c.item, /** @type {any} */ (src), on ? c.own : null);
        if (!got) { ui.toast.show(t('model.plan.underlays.straight.bad'), { kind: 'warn' }); c.own = []; straighten(c.item, false); render(); return false; }
        const measured = scaled(c.item); stopStraight(); if (got.corners) c.item.corners = got.corners; else delete c.item.corners; c.item.origin = got.origin; s.checks.delete(keyOf(c.item)); changed(c.item); render();
        if (measured) ui.toast.show(t('model.plan.underlays.straight.measure'), { kind: 'info' }); return true;
      }
      function calibrate(item) {
        stopStraight(); stopCalibration(); stopParts();
        s.placing = null; s.cal = measure.begin(item);
        point(0); if (item.kind !== 'dxf') whole(item, () => !!s.cal).catch((err) => D.log('plan-underlays', err));
      }
      function stopCalibration() { stopPointing(); s.cal = null; marks(); }
      /** The two pairs of points as a placement. */
      function applyCalibration() {
        const c = s.cal;
        if (c && c.how === 'length') return applyLength(c);
        if (!c || !c.own[0] || !c.own[1] || !c.model[0] || !c.model[1]) { ui.toast.show(t('model.plan.underlays.cal.missing'), { kind: 'warn' }); return false; }
        const got = underlays.twoPoint(c.own[0], c.own[1], c.model[0], c.model[1], c.item.units, c.item.swapped);
        if (!got) { ui.toast.show(t('model.plan.underlays.cal.same'), { kind: 'warn' }); return false; }
        Object.assign(c.item, got);
        const item = c.item;
        stopCalibration();
        changed(item);
        render();
        return true;
      }

      /** A known length as the underlay's scale, and then what its doors become, so that the person can tell it is right. @param {any} c */
      function applyLength(c) {
        const wants = !c.own[0] || !c.own[1] ? 'missing.points' : !Number.isFinite(measure.metres(c)) ? 'missing.length' : ''; const got = wants ? null : measure.placement(c);
        if (!got) { ui.toast.show(t('model.plan.underlays.cal.' + (wants || 'same')), { kind: 'warn' }); return false; }
        const item = c.item; Object.assign(item, got); stopCalibration(); changed(item); check(item).catch((err) => D.log('plan-underlays', err)); render();
        return true;
      }
      /** An underlay whole in the plan, so that what is to be pointed at is seen, whatever its scale is: the rows under the plan have come first, since they change its height. @param {any} item @param {() => boolean} [still] */
      async function whole(item, still = () => true) {
        const src = await underlays.sourceOf(item); await new Promise((resolve) => setTimeout(resolve, 60)); if (!alive || !still()) return;
        view.map.updateSize(); view.map.getView().fit(underlays.extentOf(item, src), { padding: [24, 24, 24, 24] });
      }
      /** The underlay whole in the plan, and what its new scale makes of its doors. @param {any} item */
      async function check(item) {
        const key = keyOf(item); await whole(item); if (!alive) return;
        if (item.kind === 'dxf') return; s.checks.set(key, null); render();
        const facts = await D.require('data/underlay-drawing').factsFor(item).catch((/** @type {any} */ err) => { D.log('plan-underlays', 'scale', err); return undefined; });
        if (facts) s.checks.set(key, facts); else s.checks.delete(key); if (alive) render();
      }

      // ---- the line and its panel ----
      function field(label, value, onValue, attrs) {
        const input = /** @type {any} */ (h('dm-input', Object.assign({ label, value, inline: '', inputmode: 'decimal' }, attrs)));
        input.addEventListener('change', () => { const v = numberOf(input.value); if (Number.isFinite(v)) onValue(v); else render(); });
        return input;
      }
      function placement(item) {
        const parts = [
          field(t('model.plan.underlays.x'), fmt(item.origin[0]), (v) => { item.origin = [v, item.origin[1]]; changed(item); }, { title: t('model.plan.underlays.x.tip'), 'data-plan-underlay-field': 'x' }),
          field(t('model.plan.underlays.y'), fmt(item.origin[1]), (v) => { item.origin = [item.origin[0], v]; changed(item); }, { title: t('model.plan.underlays.y.tip'), 'data-plan-underlay-field': 'y' }),
          field(t('model.plan.underlays.scale'), fmt(item.scale, 6), (v) => { if (v > 0) { item.scale = v; changed(item); } else render(); }, { title: t(item.kind === 'dxf' ? 'model.plan.underlays.scale.dxf.tip' : 'model.plan.underlays.scale.tip'), 'data-plan-underlay-field': 'scale' }),
          field(t('model.plan.underlays.rotation'), fmt(item.rotation), async (v) => { const src = await underlays.sourceOf(item).catch((err) => { toast(err); return null; }); if (!alive || !src) return; item.origin = underlays.originTurned(item, src, v); item.rotation = v; changed(item); render(); }, { title: t('model.plan.underlays.rotation.tip'), 'data-plan-underlay-field': 'rotation' }),
        ];
        if (item.kind === 'dxf') {
          const own = s.fileUnits.get(item.dataset) || '';
          parts.push(ui.select(t('model.plan.underlays.units'), underlays.DXF_UNITS.concat(own && !underlays.DXF_UNITS.includes(own) ? [own] : []).map((u) => ({ value: u, label: t('model.plan.underlays.unit.' + u) + (u === own ? ' ' + t('model.plan.underlays.unit.file') : '') })), item.units,
            (v) => { item.units = v; changed(item); }, { inline: '', title: t(own ? 'model.plan.underlays.units.file.tip' : 'model.plan.underlays.units.tip'), 'data-plan-underlay-field': 'units' }));
          const swap = /** @type {any} */ (h('dm-switch', { label: t('dxf.swapped'), 'data-plan-underlay-field': 'swapped' }));
          swap.checked = !!item.swapped;
          swap.addEventListener('change', () => { if (swap.checked) item.swapped = true; else delete item.swapped; changed(item); });
          parts.push(swap);
          if (underlayPlace.crsOf((o.datasets() || []).find((d) => d.id === item.dataset))) parts.push(ui.button({ label: t('model.plan.underlays.map'), icon: 'map-pin', size: 'sm', title: t('model.plan.underlays.map.tip'), 'data-plan-underlay-map': '',
            onClick: async () => { const src = await underlays.sourceOf(item).catch((err) => { toast(err); return null; }); if (src && await onMap(item, src)) changed(item); } }));
        }
        const files = s.files.get(item.dataset) || [];
        if (item.kind !== 'dxf' && files.length > 1) {
          parts.push(ui.select(t(item.kind === 'pdf' ? 'model.plan.underlays.document' : 'model.plan.underlays.picture'), files.map((f) => ({ value: f.name, label: f.name })), item.file || files[0].name,
            async (v) => { await toOwnScale(item, () => { item.file = v; item.page = 1; delete item.corners; s.checks.delete(keyOf(item)); }); if (alive) { changed(item); render(); } }, { inline: '', 'data-plan-underlay-field': 'file' }));
        }
        if (item.kind === 'pdf') {
          const doc = files.find((f) => f.name === item.file) || files[0];
          const pages = (doc && doc.pages) || 1;
          parts.push(field(t('model.plan.underlays.page'), String(item.page || 1), (v) => { const n = Math.round(v); if (!(n >= 1 && n <= pages)) { render(); return; } toOwnScale(item, () => { item.page = n; s.checks.delete(keyOf(item)); }).then(() => { if (alive) { changed(item); render(); } }); },
            { inputmode: 'numeric', title: t('model.plan.underlays.page.tip', { n: pages }), 'data-plan-underlay-field': 'page' }));
        }
        return h('div', { class: 'dm-row-wrap', 'data-plan-underlay-placement': '' }, parts);
      }
      function calibration(item) {
        const c = s.cal;
        const row = (i) => {
          const done = i < 2 ? c.own[i] : c.model[i - 2];
          const pointing = c.step === i;
          const label = t('model.plan.underlays.cal.' + STEPS[i]);
          const cells = [h('span', { class: pointing ? 'dm-xs' : 'dm-help dm-xs', text: (pointing ? '› ' : '') + label })];
          cells.push(ui.button({ label: t('model.plan.underlays.cal.point'), icon: 'map-pin', size: 'sm', variant: 'ghost', active: pointing ? '' : null, title: t(i < 2 ? 'model.plan.underlays.cal.point.own.tip' : 'model.plan.underlays.cal.point.model.tip'), 'data-plan-underlay-cal-point': String(i), onClick: () => point(i) }));
          if (i < 2) cells.push(h('span', { class: 'dm-help dm-xs', 'data-plan-underlay-cal-own': String(i), text: done ? t('model.plan.underlays.cal.got') : '' }));
          else {
            for (const axis of [0, 1]) {
              cells.push(field(t(axis ? 'model.plan.underlays.y' : 'model.plan.underlays.x'), done ? fmt(done[axis]) : '', (v) => { const p = c.model[i - 2] || [0, 0]; p[axis] = v; c.model[i - 2] = p; if (c.step === i) stopPointing(); marks(); render(); },
                { title: t('model.plan.underlays.cal.typed.tip'), 'data-plan-underlay-cal-model': i - 2 + ':' + 'xy'[axis] }));
            }
          }
          return h('div', { class: 'dm-row-wrap', 'data-plan-underlay-cal-step': String(i) }, cells);
        };
        return h('div', { class: 'dm-stack-sm', 'data-plan-underlay-cal': '' },
          measure.how(c, () => { if (c.step > 1) c.step = -1; marks(); render(); }),
          h('p', { class: 'dm-help dm-xs', text: t(c.how === 'length' ? 'model.plan.underlays.cal.hint.length' : 'model.plan.underlays.cal.hint') }),
          stepsOf(c).map(row), c.how === 'length' ? measure.fields(c) : null,
          h('div', { class: 'dm-row-wrap' },
            ui.button({ label: t('model.plan.underlays.cal.apply'), icon: 'check', size: 'sm', title: t(c.how === 'length' ? 'model.plan.underlays.cal.apply.length.tip' : 'model.plan.underlays.cal.apply.tip'), 'data-plan-underlay-cal-apply': '', onClick: () => applyCalibration() }),
            ui.button({ label: t('common.cancel'), size: 'sm', variant: 'ghost', title: t('model.plan.underlays.cal.cancel.tip'), 'data-plan-underlay-cal-cancel': '', onClick: () => { stopCalibration(); render(); } })));
      }
      /** What a calibration came to, once the drawing is read. */
      const checked = (/** @type {any} */ item, /** @type {any} */ facts) => (facts ? scaleNote.create({ item, facts, scale: item.scale, after: true }) : h('p', { class: 'dm-help dm-small', role: 'status', text: t('model.plan.scale.checking') }));
      function entry(item) {
        const key = keyOf(item);
        const visible = /** @type {any} */ (h('dm-switch', { label: t('model.plan.underlays.visible'), title: t('model.plan.underlays.visible.tip'), 'data-plan-underlay-visible': '' }));
        visible.checked = item.visible;
        visible.addEventListener('change', () => {
          item.visible = !!visible.checked;
          if (item.visible && !view.drawingsShown().some((d) => d.key === key)) draw(item).catch((err) => D.log('plan-underlays', err));
          else view.drawingStyle(key, { visible: item.visible });
          save();
        });
        const opacity = /** @type {any} */ (h('dm-input', { type: 'range', min: '0', max: '100', step: '5', label: t('model.plan.underlays.opacity'), inline: '', title: t('model.plan.underlays.opacity.tip'), 'data-plan-underlay-opacity': '' }));
        opacity.value = String(Math.round(item.opacity * 100));
        opacity.addEventListener('input', () => { const v = numberOf(opacity.value); if (!Number.isFinite(v)) return; item.opacity = Math.min(1, Math.max(0, v / 100)); view.drawingStyle(key, { opacity: item.opacity }); save(); });
        const err = s.errors.get(key);
        return h('div', { class: 'dm-stack-sm dm-model-plan-underlay', 'data-plan-underlay': key, 'data-plan-underlay-kind': item.kind },
          h('div', { class: 'dm-row-wrap' },
            h('strong', { class: 'dm-xs', text: nameOf(item) }),
            s.loading.has(key) ? h('span', { class: 'dm-help dm-xs', text: t('model.plan.underlays.loading') }) : null,
            visible, opacity,
            o.look ? null : h('div', { class: 'dm-row-wrap' }, ui.button({ label: t('model.plan.underlays.place'), icon: 'move', size: 'sm', variant: 'ghost', active: s.placing === item ? '' : null, title: t('model.plan.underlays.place.tip'), 'data-plan-underlay-place': '', onClick: () => { s.placing = s.placing === item ? null : item; if (s.placing && item.kind !== 'dxf') filesOf(item.dataset, item.kind).then(render).catch(toast); render(); } }),
            ui.button({ label: t('model.plan.underlays.calibrate'), icon: 'ruler', size: 'sm', variant: 'ghost', active: s.cal && s.cal.item === item ? '' : null, title: t('model.plan.underlays.calibrate.tip'), 'data-plan-underlay-calibrate': '', onClick: () => { if (s.cal && s.cal.item === item) stopCalibration(); else calibrate(item); render(); } }),
            straightening.can(item) ? ui.button({ label: t('model.plan.underlays.straight'), icon: 'square-dashed', size: 'sm', variant: 'ghost', active: s.straight && s.straight.item === item ? '' : null, title: t('model.plan.underlays.straight.tip'), 'data-plan-underlay-straight': '', onClick: () => { if (s.straight && s.straight.item === item) stopStraight(); else straighten(item); render(); } }) : null,
            o.parts ? ui.button({ label: t('model.plan.parts'), icon: 'building-2', size: 'sm', variant: 'ghost', active: s.parts && s.parts.item === item ? '' : null, title: t('model.plan.parts.tip'), 'data-plan-underlay-parts': '', onClick: () => openParts(item) }) : null,
            ui.button({ label: t('model.plan.underlays.remove', { name: nameOf(item) }), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('model.plan.underlays.remove', { name: nameOf(item) }), 'data-plan-underlay-remove': '', onClick: () => remove(item) }))),
          err ? h('p', { class: 'dm-error dm-xs', 'data-plan-underlay-error': '', text: err }) : null,
          s.placing === item ? placement(item) : null,
          s.straight && s.straight.item === item ? straightening.panel(s.straight, { apply: () => { applyStraight(true).catch(toast); }, back: () => { applyStraight(false).catch(toast); }, cancel: () => { stopStraight(); render(); } }) : null,
          s.cal && s.cal.item === item ? calibration(item) : null,
          s.checks.has(key) && !(s.cal && s.cal.item === item) && !(s.parts && s.parts.item === item) ? checked(item, s.checks.get(key)) : null,
          s.parts && s.parts.item === item ? s.parts.panel.el : null);
      }
      function render() {
        if (!alive) return;
        const list = here();
        // Bearbeta's view shows the underlays there are; Rita adds and places them (P-1068).
        if (o.look && !list.length) { replace(o.el); return; }
        const toggle = ui.button({ label: list.length ? t('model.plan.underlays.n', { n: i18n.formatNumber(list.length) }) : t('model.plan.underlays'), icon: 'image', size: 'sm', variant: 'ghost', active: s.open ? '' : null, title: t('model.plan.underlays.tip'), 'aria-expanded': s.open ? 'true' : 'false', 'data-plan-underlays-toggle': '',
          onClick: () => { s.open = !s.open; opened.set(o.datasetId, s.open); render(); } });
        if (!s.open) { replace(o.el, h('div', { class: 'dm-row-wrap' }, toggle)); return; }
        const free = underlays.candidates(o.datasets()).filter((c) => c.kind !== 'dxf' || !list.some((x) => x.dataset === c.id));
        let adder = /** @type {any} */ (null);
        if (o.look) adder = null;
        else if (free.length) {
          const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('model.plan.underlays.add'), inline: true, title: t('model.plan.underlays.add.tip'), 'data-plan-underlays-add': '' }));
          // A PDF with several pages can also become a storey per page.
          const many = o.parts && o.parts.storeyList ? free.filter((c) => c.kind === 'pdf').flatMap((c) => { const ds = (o.datasets() || []).find((d) => d.id === c.id); return (ds.documents || []).filter((d) => /\.pdf$/i.test((d && d.name) || '') && Number(d.pages) > 1).map((d) => ({ id: c.id, file: d.name, pages: Number(d.pages) })); }) : [];
          sel.options = [{ value: '', label: t('model.plan.underlays.add') }].concat(free.map((c) => ({ value: c.id + '|' + c.kind, label: c.name + ' (' + t('model.plan.underlays.kind.' + c.kind) + ')' })),
            many.map((m) => ({ value: m.id + '|pages|' + m.file, label: t('pagestoreys.option', { name: m.file, n: m.pages }) })));
          sel.value = '';
          sel.addEventListener('change', () => {
            const [id, kind] = String(sel.value || '').split('|');
            if (kind === 'pages') { const file = String(sel.value).split('|').slice(2).join('|'); sel.value = ''; addPages(id, file).catch((err) => { D.log('plan-underlays', err); toast(err); render(); }); return; }
            const c = free.find((x) => x.id === id && x.kind === kind);
            if (c) add(c).catch((err) => { D.log('plan-underlays', err); toast(err); render(); });
          });
          adder = sel;
        } else adder = h('span', { class: 'dm-help dm-xs', 'data-plan-underlays-none': '', text: t('model.plan.underlays.none') });
        const fetcher = o.look ? null : ui.button({ label: t('model.plan.underlays.fetch'), icon: 'upload', size: 'sm', loading: s.fetching, title: t('model.plan.underlays.fetch.tip'), 'data-plan-underlays-fetch': '', onClick: () => { fetchFile().catch((err) => { D.log('plan-underlays', err); toast(err); }); } });
        // Bygg delar's list and the plan share the height as the person wants it (G538), kept while the app is open.
        const edge = s.parts ? h('dm-splitter', { for: 'strip', 'aria-label': t('model.plan.parts.split') }) : null;
        if (edge) { edge.addEventListener('dm-resize', () => { listHeight = o.el.style.getPropertyValue('--dm-strip-own-h'); }); if (listHeight) o.el.style.setProperty('--dm-strip-own-h', listHeight); }
        replace(o.el, edge, h('div', { class: 'dm-row-wrap' }, toggle, adder, fetcher), list.map(entry));
      }

      function destroy() {
        if (!alive) return;
        flush().catch((err) => D.log('plan-underlays', err));
        const open = s.cal || s.straight; pointed.delete(o.datasetId); const checks = s.items.filter((x) => s.checks.has(keyOf(x))).map((x) => [whichOf(s.items, x), s.checks.get(keyOf(x))]);
        if (open || checks.length) pointed.set(o.datasetId, { which: open ? whichOf(s.items, open.item) : '', checks, storey: o.storey, cal: s.cal && Object.assign({}, s.cal), own: s.straight && s.straight.own, at: performance.now() });
        stopParts(); stopStraight(); stopPointing();
        alive = false; if (lines.get(o.datasetId) === api) lines.delete(o.datasetId); letGo();
        delete /** @type {any} */ (o.el)._dmUnderlays;
      }
      view.onDestroy(destroy);
      /** Goes on with what was being pointed at in the line before this one. */
      function goOn() {
        const was = pointed.get(o.datasetId); pointed.delete(o.datasetId); if (!was || was.storey !== o.storey || performance.now() - was.at > 20000) return;
        // What the new scale made of the doors is still said; what was not yet known is asked again.
        for (const [which, facts] of was.checks) { const x = here().find((y) => whichOf(s.items, y) === which); if (x && facts) s.checks.set(keyOf(x), facts); else if (x) check(x).catch((err) => D.log('plan-underlays', err)); }
        if (!was.which || s.cal || s.straight || s.parts) return;
        const item = here().find((x) => whichOf(s.items, x) === was.which); if (!item) return;
        if (was.cal) { s.cal = Object.assign(was.cal, { item }); if (was.cal.step >= 0) point(was.cal.step); if (item.kind !== 'dxf') whole(item, () => !!s.cal).catch((err) => D.log('plan-underlays', err)); } else { straighten(item); /** @type {any} */ (s.straight).own.push(...was.own); if (was.own.length === 4) stopPointing(); }
        marks();
      }
      render();
      const ready = (async () => {
        try { s.items = await underlays.read(o.datasetId); } catch (err) { D.log('plan-underlays', err); s.items = []; }
        if (!alive) return;
        render();
        await Promise.all(here().filter((x) => x.visible).map((x) => draw(x)));
        // The files of the collections shown, so that their names and pages can be chosen.
        await Promise.all(here().filter((x) => x.kind !== 'dxf').map((x) => filesOf(x.dataset, x.kind).catch(() => [])));
        if (alive) { goOn(); render(); }
      })();
      const api = { state: s, storey: o.storey, ready, add, fetchFile, addPages, layPages, take, remove, calibrate, straighten, applyStraight, point, applyCalibration, openParts, flush, keyOf, destroy };
      /** @type {any} */ (o.el)._dmUnderlays = api; lines.set(o.datasetId, api);
      const letGo = underlays.hold(o.datasetId, { ready, flush, items: () => s.items, take });
      return api;
    }
    /** The line stands open the next time a model's plan is shown: a model made of a drawing goes on with Bygg delar. @param {string} id */
    const openLine = (id) => { opened.set(id, true); };
    return { create, follow, openLine, PICK, PAPER_SCALE };
  });
})();

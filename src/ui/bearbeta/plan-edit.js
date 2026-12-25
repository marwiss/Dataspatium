// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Editing a digital comprehensive plan in the plan view (ui/bearbeta/plan-view, F65): the buttons *Redigera planen* (and *Klar*)
 * and *Exportera som leverans*, and in edit mode a bar over the map with the layer or theme to draw into, the measurements and the
 * exact input, and the edit tools in the view bar under the map (B-129: draw an area, a line or a point with OpenLayers' Draw and
 * Snap on the plan map, viz/ol-plan, B-90; edit the vertices with Modify, the vertices it shares with its neighbours moving in all
 * of them; move one or several with Translate; split, a hole, join, fill a gap, remove one or several, the snapping, undo and
 * redo), the area's attributes in the inspector, the sections of the areas chosen
 * with *Ta bort koppling*, the areas chosen (a click, Shift-click, *Markera område* or Shift and drag: the plan view's own choice)
 * linked to a ställningstagande, and the plan description's sections edited in place, added and removed beside the map
 * (ui/bearbeta/plan-sections). Every change goes through data/plan-edit, so it is logged and undone with the app's undo (*Ångra*
 * in the bar); the view draws the plan again afterwards. Texts are plain text and reach the page only as text.
 *
 * A Swedish detailed plan (Inhämta's Ny detaljplan, or one read from a file) is drawn the same way (PLAN 12 e): the bar chooses
 * the plan boundary, a use area or a property area and, for the last two, a provision from Boverket's catalogue (data/plan-catalog:
 * the common ones, or any found with *Sök i katalogen*); the inspector changes an area's provision, the values of its variables,
 * its designation and motive. A use area may have several uses (BFS 2020:6 allmänt råd 2.5, BD): the inspector lists them, adds
 * one (*Lägg till användning*) and removes one of several; its shape is edited, moved, split and removed as one. A property
 * provision's *Gäller för* links it to the uses it applies to (BFS 2020:5 2 kap. 7 §). It is exported as the national specification's GeoJSON (io/exporters/detaljplan).
 *
 * The plan view hands over what it knows (`api`): its state (rows, `picked`, the area chosen last, the layers), the dataset, how to
 * choose areas, draw the plan again and draw the inspector again. The view calls `buttons`, `bar`, `mapDrawn`, `inspector` and
 * `selection`; the plan description calls `textHead`, `sectionTools` and `objectSectionTools`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/plan-edit', ['ui/base', 'ui/basic', 'data/plan', 'data/plan-edit', 'data/plan-delivery', 'data/plan-links', 'data/plan-catalog', 'data/recipes', 'data/plan-geometry', 'viz/ol', 'viz/theme', 'platform/files', 'ui/bearbeta/plan-layers', 'data/kind-checks', 'data/geo', 'viz/op-symbols', 'data/measure', 'data/plan-shapes', 'ui/menu', 'ui/bearbeta/draw-lock', 'ui/bearbeta/snap-points', 'data/clip-shapes', 'ui/bearbeta/unsaved'], (base, basic, plan, planEdit, delivery, planLinks, catalog, recipes, pg, olMod, theme, files, planLayers, kindChecks, geo, opSymbols, measure, shapes, menu, drawLock, snapPoints, clipShapes, unsaved) => {
    const { h, t, i18n, replace } = base;
    /** The status of a plan that has been adopted, in the Nordic languages and the national specification's code. */
    const ADOPTED = /laga kraft|antagen|vedtaget|í gildi|voimassa|^13$/i;
    /** The adopted plans the person has said may be changed, in this session. */
    const agreed = new Set();
    /** OpenLayers' types of the shapes drawn, by the kind of geometry. */
    const TYPES = { polygon: 'Polygon', line: 'LineString', point: 'Point' };
    const AREA_ONLY = new Set(['omrade', 'plangeometri']);
    /** What a detailed plan's bar draws: its plan boundary, a use area or a property area (data/plan object types). */
    const DP_TARGETS = ['planomrade', 'anvandning', 'egenskap'];
    /** A catalogue provision as one line: its designation and formulation. @param {any} e */
    const provisionLabel = (e) => [String(e.beteckning || '').replace(/#/g, '').trim(), e.formulering ? planEdit.shownTemplate(e.formulering) : ''].filter(Boolean).join(' ');
    /** A provision's line inside a sentence: without its own full stop. @param {string} s */
    const inSentence = (s) => String(s || '').replace(/\.$/, '');
    /** The fields of a provision's values checked: the first wrong one says why and takes the focus. @param {any[]} vars @param {any[]} inputs */
    function valuesOk(vars, inputs) {
      vars.forEach((v, i) => { inputs[i].error = planEdit.valueError(v, inputs[i].value); });
      const wrong = inputs.find((x) => x.error); if (wrong) wrong.focus();
      return !wrong;
    }
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    /** An id as compared (data/plan-links): without braces, in lower case. */
    const idOf = (v) => planLinks.key(v);
    /** The steps a direction locks to with Shift while drawing: 15°, from the last segment (the first from the boundary it starts on, else from north). */
    /** A number as written in a field: with a decimal comma or point and spaces between the thousands. @param {any} v */
    const numberOf = (v) => { const s = String(v === null || v === undefined ? '' : v).replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'); return s && /^[-+]?\d*\.?\d+(e[-+]?\d+)?$/i.test(s) ? Number(s) : NaN; };
    /** The most corners the inspector's corner table lists (B-129). */
    const CORNER_MAX = 200;
    /** The snapping tolerance in pixels to start with, and those to choose among (B-129). */
    const SNAP_PX = 10;
    const SNAP_CHOICES = [5, 10, 15, 25];
    /** A colour #rrggbb with an opacity, for OpenLayers. @param {string} hex @param {number} a */
    const rgba = (c, a) => { const s = String(c).trim(); const m = /^#?([0-9a-f]{6})$/i.exec(s); if (m) { const n = parseInt(m[1], 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; } const r = /^rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/i.exec(s); return r ? `rgba(${r[1]},${r[2]},${r[3]},${a})` : s; };
    /** The area of a ring in the map's plane. @param {number[][]} ring */
    const ringArea = (ring) => { let a = 0; for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]; return Math.abs(a) / 2; };
    /** The area of a Polygon in the map's plane, without its holes. @param {any} p GeoJSON */
    const polygonArea = (p) => ringArea(p.coordinates[0]) - p.coordinates.slice(1).reduce((s, r) => s + ringArea(r), 0);
    /** The nearest point of a ring (closed) to a point: its segment `i`, the place along it `t` and the distance. */
    function nearestOnRing(ring, q) {
      let best = { i: 0, t: 0, point: ring[0], d: Infinity };
      for (let i = 0; i < ring.length - 1; i++) {
        const a = ring[i]; const b = ring[i + 1];
        const dx = b[0] - a[0]; const dy = b[1] - a[1]; const len = dx * dx + dy * dy;
        const t = len ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / len)) : 0;
        const p = [a[0] + t * dx, a[1] + t * dy];
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d < best.d) best = { i, t, point: p, d };
      }
      return best;
    }
    /**
     * A ring with the part between where a line starts and ends on it put in the line's place (QGIS' Omforma, B-129): of the two
     * rings that make, the larger, so that a line outside the area adds to it and one inside cuts the smaller part off. Null when the
     * line does not start and end within `tol` of the ring. @param {number[][]} ring closed @param {number[][]} line @param {number} tol
     */
    function reshapeRing(ring, line, tol) {
      if (line.length < 2) return null;
      const n = ring.length - 1;
      const s = nearestOnRing(ring, line[0]); const e = nearestOnRing(ring, line[line.length - 1]);
      if (s.d > tol || e.d > tol) return null;
      const pos = (x) => x.i + x.t;
      const inner = line.slice(1, -1);
      // The ring's vertices strictly between e and s, walking forward (dir 1) or back (dir -1) from e.
      const walk = (dir) => {
        const out = [];
        const span = dir > 0 ? ((pos(s) - pos(e)) % n + n) % n : ((pos(e) - pos(s)) % n + n) % n;
        for (let m = 0; m < n; m++) {
          const k = dir > 0 ? (e.i + 1 + m) % n : ((e.i - m) % n + n) % n;
          const dk = dir > 0 ? ((k - pos(e)) % n + n) % n : ((pos(e) - k) % n + n) % n;
          if (dk <= 1e-12) continue;
          if (dk >= span - 1e-12) break;
          out.push(ring[k]);
        }
        return out;
      };
      const rings = [1, -1].map((dir) => { const r = [s.point].concat(inner, [e.point], walk(dir), [s.point]); return r.length >= 4 ? r : null; }).filter(Boolean);
      if (!rings.length) return null;
      return rings.reduce((m, r) => (ringArea(r) > ringArea(m) ? r : m));
    }
    /** The coordinates of a geometry (GeoJSON or OpenLayers' nesting) with every point passed through `fn`. */
    const mapPoints = (c, fn) => (typeof c[0] === 'number' ? fn(c) : c.map((x) => mapPoints(x, fn)));
    /** The points over the plan area for the structure while editing (data/kind-checks takes 4000 for the check itself). */
    const LIVE_SAMPLES = 1000;

    /** The drawing library: OpenLayers (viz/ol), loaded on first use. @returns {Promise<any>} ol */
    function ensureLibrary() { return olMod.ensure(); }
    /** Turf (vendor/turf, the global `turf`, as analysis/geo loads it), on first use: splitting, cutting and joining areas, whose edges are often the same (data/clip-shapes). */
    let turfLoading = null;
    function ensureTurf() {
      if (!turfLoading) turfLoading = (globalThis.turf ? Promise.resolve() : D.assets.loadVendorScript('vendor/turf/turf.min.js')).then(() => { if (!globalThis.turf) throw new Error(t('geo.err.load')); return clipShapes.safe(globalThis.turf); }).catch((err) => { turfLoading = null; throw err; });
      return turfLoading;
    }
    /** The polygons of an area as single Polygon geometries. @param {any} g GeoJSON */
    const polygonsIn = (g) => (!g ? [] : g.type === 'Polygon' ? [g] : g.type === 'MultiPolygon' ? g.coordinates.map((c) => ({ type: 'Polygon', coordinates: c })) : []);
    /**
     * An area cut along a line (B-105 b), in the map's plane: the line carried on straight from its ends to well outside the area,
     * the side of it left of its way, and the area's parts on each side (Turf's intersect and difference, which put the same
     * points on the cut in both). Empty when the line does not cut it. @param {any} turf @param {any} area GeoJSON
     * @param {number[][]} line @returns {any[]} Polygon geometries
     */
    function cutAlong(turf, area, line) {
      if (line.length < 2) return [];
      const bb = turf.bbox(turf.featureCollection([turf.feature(area), turf.lineString(line)]));
      const pad = Math.max(bb[2] - bb[0], bb[3] - bb[1]) || 1;
      const box = [bb[0] - pad, bb[1] - pad, bb[2] + pad, bb[3] + pad];
      const w = box[2] - box[0]; const hh = box[3] - box[1]; const round = 2 * (w + hh);
      // From b on away from a to the box, with the place on the box's edge counted counterclockwise from its lower left corner.
      const out = (a, b) => {
        const dx = b[0] - a[0]; const dy = b[1] - a[1];
        const hits = [];
        if (dx > 0) hits.push([(box[2] - b[0]) / dx, 'right']); else if (dx < 0) hits.push([(box[0] - b[0]) / dx, 'left']);
        if (dy > 0) hits.push([(box[3] - b[1]) / dy, 'top']); else if (dy < 0) hits.push([(box[1] - b[1]) / dy, 'bottom']);
        const [k, side] = hits.reduce((m, x) => (x[0] < m[0] ? x : m));
        const p = [b[0] + dx * k, b[1] + dy * k];
        if (side === 'right') p[0] = box[2]; else if (side === 'left') p[0] = box[0]; else if (side === 'top') p[1] = box[3]; else p[1] = box[1];
        const s = side === 'bottom' ? p[0] - box[0] : side === 'right' ? w + p[1] - box[1] : side === 'top' ? w + hh + box[2] - p[0] : 2 * w + hh + box[3] - p[1];
        return { p, s };
      };
      const start = out(line[1], line[0]); const end = out(line[line.length - 2], line[line.length - 1]);
      // Round the box from the end back to the start, counterclockwise, through the corners between.
      const corners = [[w, [box[2], box[1]]], [w + hh, [box[2], box[3]]], [2 * w + hh, [box[0], box[3]]], [round, [box[0], box[1]]]];
      const way = (start.s - end.s + round) % round;
      const between = corners.map(([s, c]) => [(s - end.s + round) % round, c]).filter(([d]) => d > 0 && d < way).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      const ring = [start.p].concat(line, [end.p], between, [start.p]);
      const side = turf.polygon([ring]);
      const fc = turf.featureCollection([turf.feature(area), side]);
      const left = turf.intersect(fc); const right = turf.difference(fc);
      if (!left || !right) return [];
      return polygonsIn(left.geometry).concat(polygonsIn(right.geometry));
    }
    /** Several geometries of one kind as one (a MultiPolygon, MultiLineString or MultiPoint); one stays as it is. */
    function combine(list) {
      const parts = list.filter((g) => g && g.type);
      if (parts.length === 1) return parts[0];
      const multi = { Polygon: 'MultiPolygon', LineString: 'MultiLineString', Point: 'MultiPoint' };
      const type = multi[parts[0].type] || parts[0].type;
      return { type, coordinates: parts.flatMap((g) => (g.type === type ? g.coordinates : [g.coordinates])) };
    }

    /**
     * The plan view's editor.
     * @param {any} ctx shell context
     * @param {{state: () => any, dataset: () => any, pick: (rows: any[]) => void, changed: () => void, inspector: () => void, redrawing?: () => boolean, drawn?: () => Promise<void>, idle?: () => void}} api idle: a shape is no longer drawn or being kept
     */
    function create(ctx, api) {
      const { ui, shell } = ctx;
      const st = { given: /** @type {any} */ (null), addingUse: false, addingFor: '', editing: false, /** The shape to go on drawing when the map is drawn. */ again: /** @type {any} */ (null), target: '', drawing: '', shape: /** @type {any} */ (null), pending: '', snapOthers: true, trace: false, tolerance: SNAP_PX, edgePick: '', edgeKey: /** @type {any} */ (null), stripWidth: '4', drawShape: '', measure: '', exact: false, operation: /** @type {{kind: string, objektid: string}|null} */ (null), filling: false, fillKey: /** @type {any} */ (null), exactValues: /** @type {Record<string, string>} */ ({}), catalogue: /** @type {Map<string, string[]>|null} */ (null), catalogueFor: '',
        /** A detailed plan's provisions to draw with: the common ones per type, those found in the catalogue, the one chosen per type. */
        common: /** @type {Record<string, any[]>} */ ({ anvandning: [], egenskap: [] }), found: /** @type {Record<string, any[]>} */ ({ anvandning: [], egenskap: [] }), provision: /** @type {Record<string, string>} */ ({}) };
      /** The plan map's handle (viz/ol-plan), the drawing going on, the interactions of a shape edited, and the bar. */
      let handle = null; let drawing = null; let shaping = []; let corners = /** @type {any} */ (null); let barEl = null; let vertexBox = null;
      /** The line of measurements while drawing, written to as the pointer moves; a detailed plan's structure, per set of rows. */
      let measureEl = null; let structure = { rows: /** @type {any[]|null} */ (null), result: /** @type {any} */ (null) };
      const ds = () => api.dataset();
      const view = () => api.state();
      /** A detailed plan in the view (a Swedish one: a Nordic plan has its own model). */
      const isDp = () => view().slag === 'detaljplan';
      const available = () => { const d = ds(); const info = view().info || {}; return !!(d && d.kind === 'plan' && ((view().slag === 'oversiktsplan' && info.land !== 'DE') || (isDp() && (!info.land || info.land === 'SE')))); };
      const rowOf = (id) => view().rows.find((r) => idOf(r.objektid) === idOf(id)) || null;
      /** A row's features on the map; a row held since before the plan was drawn again is found by its id. @param {any} row @returns {any[]} */
      const featuresOf = (row) => (!row ? [] : handle.featureByRow.get(row) || handle.featureByRow.get(rowOf(str(row.objektid))) || []);
      /**
       * An action that waits while the plan is drawn again after a step: until then the map still has the shapes from before the
       * step, and a tool that read them would do nothing or write the old shapes back over the step. @param {Function} fn
       */
      const whenDrawn = (fn) => (...args) => (api.redrawing && api.redrawing() ? api.drawn().then(() => (handle ? fn(...args) : undefined)) : fn(...args));
      /** The areas chosen on the map (the plan view's `picked`) and their ids. */
      const picked = () => (view().picked || []).filter(Boolean);
      const pickedIds = () => picked().map((r) => str(r.objektid)).filter((x) => idOf(x));
      /** An action from a button: its error as a toast, the details in the log. */
      const guard = (fn) => async (...args) => { try { await fn(...args); } catch (err) { tell(err); } };
      /** An action's error in a toast and the log; a plan the person chose to leave as it is, is drawn as it is. @param {any} err */
      function tell(err) {
        const text = String((err && err.message) || err); const kept = !!err && err.name === 'KeptAsIs';
        ui.toast.show(text, { kind: kept ? 'info' : 'error', timeout: 9000 });
        if (kept) api.changed(); else shell.log(text, 'error');
      }
      /**
       * In Rita the plan is open for editing at once, so the first change of an adopted plan asks (P-1065), once in a session.
       * @returns {Promise<boolean>}
       */
      async function mayChange() {
        const d = ds(); const status = str((view().info || {}).status);
        // An older plan is made empty and drawn after its papers: filling it changes no adopted plan (G618).
        if (d && !view().rows.some((r) => r.geometri)) agreed.add(d.id);
        // A change of a comprehensive plan that is still a matter is no adopted plan, though the plan it changes is (data/plan-change).
        const change = (view().info || {}).andring;
        if (!d || !ADOPTED.test(status) || agreed.has(d.id) || (change && !['antagen', 'lagakraft'].includes(change.skede))) return true;
        const yes = await D.require('ui/overlays').dialog.confirm(t('plan.edit.adopted.text', { name: d.name, status }), { title: t('plan.edit.adopted'), okLabel: t('plan.edit.adopted.yes') });
        if (yes) agreed.add(d.id);
        return yes;
      }
      let askedFor = '';
      function askFirst(id) { if (askedFor && askedFor !== id) planEdit.askFirst(askedFor, null); askedFor = api.draw ? id : ''; if (askedFor) planEdit.askFirst(id, mayChange); }

      // ---- edit mode -----------------------------------------------------------------------------------------
      /** *Redigera planen* and *Klar*, for the plan view's toolbar. */
      function buttons() {
        if (!available()) return [];
        const toggle = basic.button({ label: t(st.editing ? 'plan.edit.done' : 'plan.edit.start'), icon: st.editing ? 'check' : 'pencil', size: 'sm', title: t(st.editing ? 'plan.edit.done.hint' : 'plan.edit.start.hint'), 'data-plan-edit': st.editing ? 'done' : 'start',
          onClick: guard(async () => { toggle.setAttribute('loading', ''); try { await (st.editing ? stop() : start()); } finally { toggle.removeAttribute('loading'); } }) });
        return [toggle];
      }
      /** *Exportera som detaljplan* or *Exportera som leverans*, for the plan view's menu Exportera (ui/menu items). */
      function exports() {
        if (!available()) return [];
        return isDp()
          ? [{ id: 'detaljplan', label: t('plan.dp.export'), icon: 'package', hint: t('plan.dp.export.hint'), onSelect: guard(exportDetailed) }]
          : [{ id: 'delivery', label: t('plan.edit.export'), icon: 'package', hint: t('plan.edit.export.hint'), onSelect: guard(exportDelivery) }];
      }
      /** Edit mode on, without drawing the plan again (the view draws it next): the drawing library and the plan's value lists. */
      async function begin() {
        await ensureLibrary();
        st.editing = true; st.target = '';
        const id = ds().id;
        askFirst(id);
        if (st.catalogueFor !== id) {
          st.catalogue = null; st.catalogueFor = id; st.provision = {}; st.found = { anvandning: [], egenskap: [] };
          if (isDp()) Promise.all([catalog.common('anvandning'), catalog.common('egenskap')]).then(([a, e]) => { if (st.catalogueFor === id) { st.common = { anvandning: a, egenskap: e }; fillBar(); api.inspector(); } }).catch((err) => D.log('plan-edit', err));
          else planEdit.catalogue(id).then((c) => { if (st.catalogueFor === id) { st.catalogue = c; api.inspector(); } }).catch((err) => D.log('plan-edit', err));
        }
      }
      async function start() { await begin(); api.changed(); }
      /** Edit mode off without drawing the plan again: Rita's 3D, which has no tools of its own. */
      function pause() { stopDrawing(); stopFilling(); stopPick(); dropShape(); st.editing = false; }
      async function stop() {
        stopDrawing(); dropShape(); stopPick();
        st.editing = false; st.shape = null;
        api.changed();
      }
      /** The plan as a delivery (io/exporters/plan-delivery), downloaded. */
      async function exportDelivery() {
        const d = ds();
        const { blob, note } = await D.ensure(['export'], () => D.require('io/export-kinds').make(d.id, 'plan-delivery'));
        const name = files.safeName(d.name, 'zip');
        files.download(blob, name);
        shell.log(t('plan.edit.exported', { name }) + ` (${i18n.formatBytes(blob.size)})`, 'ok');
        ui.toast.show(t('plan.edit.exported', { name }), { kind: 'ok' });
        if (note) { shell.log(note, 'warn'); ui.toast.show(note, { kind: 'warn', timeout: 12000 }); }
      }
      /** How many requirements of the national specification the plan's check finds not met (G636); 0 when it cannot be tried. @param {any} d */
      async function lacking(d) {
        try { const found = (await D.require('data/kind-checks').run(d, 'plan')).flatMap((s) => s.findings).filter((f) => f.status === 'fail' || f.status === 'warn'); return new Set(found.flatMap((f) => f.requirements || [])).size; } catch (err) { D.log('plan-edit', err); return 0; }
      }
      /** A detailed plan as the national specification's GeoJSON (io/exporters/detaljplan), downloaded. */
      async function exportDetailed() {
        const d = ds();
        const { blob, note } = await D.ensure(['export'], () => D.require('io/exporters/detaljplan').make(d.id));
        const name = files.safeName(d.name, 'geojson'); const lacks = await lacking(d);
        files.download(blob, name);
        shell.log(t('plan.edit.exported', { name }) + ` (${i18n.formatBytes(blob.size)})`, 'ok');
        ui.toast.show(t('plan.edit.exported', { name }), { kind: 'ok' });
        if (lacks) { const said = t('plan.edit.exported.lacks', { n: lacks }); shell.log(said, 'warn'); ui.toast.show(said, { kind: 'warn', timeout: 12000, action: { label: t('plan.edit.exported.check'), title: t('plan.edit.exported.check.tip'), onClick: () => { ctx.store.set({ selectedId: d.id }); shell.activate('kontrollera'); } } }); }
        if (note) { shell.log(note, 'warn'); ui.toast.show(note, { kind: 'warn', timeout: 12000 }); }
      }
      async function undo() {
        stopDrawing(); dropShape();
        const label = await planEdit.undo(ds().id);
        shell.log(t('bearbeta.undone', { label }), 'ok');
        api.changed();
      }
      /** *Gör om*: the last change undone done again (B-129). */
      async function redo() {
        stopDrawing(); dropShape();
        const label = await planEdit.redo(ds().id);
        shell.log(t('plan.edit.redone', { label }), 'ok');
        api.changed();
      }

      // ---- the bar -----------------------------------------------------------------------------------------------
      /** The layers and themes to draw into: the plan map's layers (not the underlag), then every theme of the ÖP model. */
      function targets() {
        if (isDp()) return DP_TARGETS.map((typ) => ({ value: 'dp:' + typ, label: t('plan.dp.target.' + typ) }));
        const out = [];
        for (const l of view().layers || []) {
          if (l.tema === 'underlag' || !l.lager) continue;
          out.push({ value: 'layer:' + l.key, label: l.groupLabel ? `${l.label} · ${l.groupLabel}` : l.label, group: t('plan.edit.target.layers') });
        }
        for (const key of Object.keys(plan.OP_CATEGORIES)) out.push({ value: 'theme:' + key, label: planLayers.themeLabel(key), group: t('plan.edit.target.themes') });
        return out;
      }
      const layerOf = (value) => (value.startsWith('layer:') ? (view().layers || []).find((l) => 'layer:' + l.key === value) || null : null);
      /** The kind of geometry a target takes: a layer's own, an area-only theme's, else any (''). */
      function familyOf(value) {
        if (value.startsWith('dp:')) return value === 'dp:egenskap' ? '' : 'polygon';
        const l = layerOf(value);
        if (l) return planEdit.layerFamily(l.lager, l.tema) || l.mark || '';
        const tema = value.replace(/^theme:/, '');
        return AREA_ONLY.has(tema) ? 'polygon' : '';
      }
      function defaultTarget(list) {
        const s = view();
        // A detailed plan starts with its boundary, then its uses.
        if (isDp()) return s.rows.some((r) => r.objekttyp === 'planomrade') ? 'dp:anvandning' : 'dp:planomrade';
        const own = s.selected && (view().layers || []).find((l) => l.rows && l.rows.includes(s.selected));
        if (own && list.some((o) => o.value === 'layer:' + own.key)) return 'layer:' + own.key;
        return (list.find((o) => o.value.startsWith('layer:')) || list.find((o) => o.value === 'theme:markochvattenanvandning') || list[0] || { value: '' }).value;
      }
      /** The step said in the view's hint line while the plan is edited. */
      const hintStep = h('span', { class: 'dm-view-hint-step', 'data-plan-edit-hint': '' });
      /**
       * The hint line's parts while the plan is edited: the tool at work, the step and, while drawing, the measure; none outside
       * edit mode. @returns {Element[]}
       */
      function hint() {
        if (!st.editing || !available()) return [];
        return [h('strong', { class: 'dm-view-hint-tool', text: toolLabel() }), hintStep, measureEl].filter(Boolean);
      }
      /** The tool at work by its name in the view bar (with the layer drawn into), or Redigera planen while none works. @returns {string} */
      function toolLabel() {
        const on = (barState().pressed || []).find((id) => id !== 'snap' && id !== 'trace');
        const target = targets().find((o) => o.value === st.target);
        if (on && /^draw/.test(on) && target) return `${t('viewbar.' + on)} · ${st.given ? st.given.label : target.label}`;
        return on ? t('viewbar.' + on) : st.filling ? t('viewbar.fill') : t(api.draw ? 'mode.rita' : 'plan.edit.start');
      }
      /** The edit tools' options (the inspector's top, or the panel over the bar in a narrow window), or null outside edit mode. */
      function bar() {
        if (!st.editing || !available()) { barEl = null; return null; }
        barEl = h('div', { class: 'dm-stack-sm dm-plan-edit', 'data-plan-edit-bar': '' });
        fillBar();
        return barEl;
      }
      function fillBar() {
        if (!barEl) return;
        const list = targets();
        if (!list.some((o) => o.value === st.target)) st.target = defaultTarget(list);
        const sel = /** @type {any} */ (h('dm-select', { 'aria-label': t('plan.edit.target'), inline: true, title: t('plan.edit.target'), 'data-plan-edit-target': '' }));
        sel.options = list; sel.value = st.target;
        sel.addEventListener('change', () => { st.target = sel.value; fillBar(); });
        const drawing = st.drawing ? [
          // A point is done with its press.
          st.drawing === 'point' ? null : basic.button({ label: t('plan.edit.draw.finish'), icon: 'check', size: 'sm', title: t('plan.edit.draw.finish.hint'), 'data-plan-draw-finish': '', onClick: () => finishDraw() }),
          basic.button({ label: t('common.cancel'), icon: 'x', size: 'sm', variant: 'ghost', title: t('plan.edit.draw.cancel.hint'), 'data-plan-draw-cancel': '', onClick: () => stopDrawing() }),
        ] : [];
        // A shape being edited is kept or let go here (its tool pressed again keeps it too).
        const shapeBtns = st.shape ? [
          basic.button({ label: t('plan.edit.shape.save'), icon: 'check', size: 'sm', title: t('plan.edit.shape.save.hint'), 'data-plan-shape-save': '', onClick: guard(saveShape) }),
          basic.button({ title: t('tip.cancel.form'), label: t('common.cancel'), icon: 'x', size: 'sm', variant: 'ghost', 'data-plan-shape-cancel': '', onClick: () => { dropShape(); api.changed(); } }),
        ] : [];
        measureEl = st.drawing && st.drawing !== 'point' ? h('span', { class: 'dm-view-hint-measure', 'data-plan-measure': '', 'data-tip': gridWhy() || null, text: st.measure || t('plan.edit.measure.none') }) : null;
        // What to do next goes to the line at the view's foot (F585 d), not into the options.
        hintStep.textContent = t(st.operation ? 'plan.edit.' + st.operation.kind + '.drawing' : st.filling ? 'plan.edit.fill.waiting' : st.edgePick ? 'plan.edit.pick.' + st.edgePick + '.waiting' : st.drawing ? (isDp() ? 'plan.dp.drawing.hint' : 'plan.edit.drawing.hint') : st.shape ? 'plan.edit.shape.bar.hint' : isDp() ? 'plan.dp.hint' : 'plan.edit.hint');
        const exactBtn = st.drawing ? basic.button({ label: t('plan.edit.exact'), icon: 'ruler', size: 'sm', variant: 'ghost', pressed: String(st.exact), title: t('plan.edit.exact.hint'), 'data-plan-exact': '', onClick: () => { st.exact = !st.exact; fillBar(); } }) : null;
        replace(barEl,
          h('div', { class: 'dm-toolbar' }, sel, ...(st.edgePick === 'strip' ? [] : provisionPicker()), ...drawing, exactBtn, ...shapeBtns, ...pickRow(), toleranceMore()),
          st.drawing && st.exact ? exactRow() : null,
          structureLine());
        if (api.syncBar) api.syncBar();
      }

      /**
       * While *Remsa längs gräns* waits for an edge: the strip's width and its property provision (prickmark first); while
       * *Beteckningens placering* waits: *Automatisk placering* (B-129).
       */
      function pickRow() {
        if (st.edgePick === 'strip') {
          const width = /** @type {any} */ (h('dm-input', { label: t('plan.edit.strip.width'), inline: true, inputmode: 'decimal', title: t('plan.edit.strip.width.hint'), 'data-plan-strip-width': '' }));
          width.value = st.stripWidth;
          width.addEventListener('input', () => { st.stripWidth = width.value; });
          const options = provisionOptions('egenskap', null);
          if (!st.provision.egenskap && options.length) st.provision.egenskap = options[0].value;
          const kind = /** @type {any} */ (h('dm-select', { label: t('plan.edit.strip.provision'), inline: true, 'data-plan-strip-provision': '' }));
          kind.options = options; kind.value = st.provision.egenskap || '';
          kind.addEventListener('change', () => { st.provision.egenskap = kind.value; });
          return [width, kind];
        }
        const one = single();
        if (st.edgePick === 'label' && one && labelPlaceOf(one)) {
          return [basic.button({ label: t('plan.edit.label.auto'), icon: 'rotate-ccw', size: 'sm', variant: 'ghost', title: t('plan.edit.label.auto.hint'), 'data-plan-label-auto': '', onClick: guard(async () => { stopPick(); await placeLabel(one, null); }) })];
        }
        return [];
      }
      /** *Fäst inom* under Fler alternativ: how close in pixels a corner snaps (B-129). */
      function toleranceMore() {
        const sel = /** @type {any} */ (h('dm-select', { label: t('plan.edit.tolerance'), inline: true, title: t('plan.edit.tolerance.hint'), 'data-plan-tolerance': '' }));
        sel.options = SNAP_CHOICES.map((n) => ({ value: String(n), label: t('plan.edit.tolerance.px', { n }) }));
        sel.value = String(st.tolerance);
        sel.addEventListener('change', () => { st.tolerance = Number(sel.value) || SNAP_PX; });
        return h('details', { class: 'dm-more' }, h('summary', { text: t('common.more') }), sel);
      }

      // ---- the edit tools under the map (B-129) ---------------------------------------------------------------------
      /** The object chosen alone, for the tools that change one. */
      const single = () => { const p = picked(); return p.length === 1 ? p[0] : null; };
      const busy = () => !!(st.drawing || st.shape || st.filling || st.edgePick);
      /** Whether *Dela med linje* and *Hål* take an object: an area, not the plan boundary. @param {any} r */
      const reshapable = (r) => !!r && isArea(r) && r.objekttyp !== 'planomrade';
      /**
       * The edit tools of the view bar under the map (ui/view-bar), while the plan is edited; none else. A tool pressed again
       * stops what it does: a drawing is let go, a shape kept. @returns {Record<string, Function>}
       */
      function barActions() {
        if (!st.editing || !available()) return {};
        const drawTool = (family) => guard(async () => { if (st.drawing === family && !st.operation) stopDrawing(); else startDraw(family); });
        const shapeTool = (mode) => guard(async () => {
          if (st.shape && st.shape.mode === mode) { await saveShape(); return; }
          const rows = mode === 'move' ? picked() : [single()].filter(Boolean);
          if (rows.length) editShape(rows, mode);
        });
        const pickTool = (kind, can) => guard(async () => { if (st.edgePick === kind) stopPick(); else if (can()) startPick(kind); });
        const operation = (kind) => guard(async () => {
          if (st.operation && st.operation.kind === kind) stopDrawing();
          else if (reshapable(single())) await startOperation(kind, single());
        });
        const out = {
          drawArea: drawTool('polygon'), drawLine: drawTool('line'), drawPoint: drawTool('point'),
          editVertices: shapeTool('vertices'), moveShape: shapeTool('move'),
          reshape: guard(async () => { if (st.operation && st.operation.kind === 'reshape') stopDrawing(); else if (isArea(single() || {})) await startOperation('reshape', single()); }),
          moveEdge: pickTool('move', () => isArea(single() || {})),
          fromLayer: pickTool('layer', () => layerSources().length > 0),
          removeHoles: guard(async () => { const one = single(); if (holesIn(one)) await removeHoles(one); }),
          split: operation('split'), hole: operation('cut'),
          join: guard(join), remove: guard(removePicked), more: () => { openMore(); },
          snap: () => { st.snapOthers = !st.snapOthers; fillBar(); },
          trace: () => { st.trace = !st.trace; if (drawing) drawing.draw.setTrace(st.trace); fillBar(); },
          undo: guard(undo), redo: guard(redo),
        };
        // A gap is filled with a use: the bar's target becomes the use area.
        if (isDp()) Object.assign(out, { strip: pickTool('strip', () => isArea(single() || {})), placeLabel: pickTool('label', () => labelled(single())) });
        if (isDp()) out.fill = guard(async () => { if (st.filling) stopFilling(); else { st.target = 'dp:anvandning'; await startFilling(); } });
        for (const id of Object.keys(out)) out[id] = whenDrawn(out[id]);
        return out;
      }
      /** The edit tools pressed (what goes on) and off (what cannot be done now), for the view bar. @returns {{pressed?: string[], off?: string[]}} */
      function barState() {
        if (!st.editing || !available()) return {};
        const pressed = []; const off = [];
        const b = busy(); const fam = familyOf(st.target); const p = picked(); const one = single(); const id = ds().id;
        const tool = (name, on, can) => { if (on) pressed.push(name); else if (!can) off.push(name); };
        for (const [name, family] of [['drawArea', 'polygon'], ['drawLine', 'line'], ['drawPoint', 'point']]) tool(name, st.drawing === family && !st.operation, !b && (!fam || fam === family));
        tool('editVertices', !!st.shape && st.shape.mode === 'vertices', !b && !!(one && one.geometri));
        tool('moveShape', !!st.shape && st.shape.mode === 'move', !b && p.length > 0 && p.every((r) => r.geometri));
        tool('reshape', !!st.operation && st.operation.kind === 'reshape', !b && !!one && isArea(one));
        tool('moveEdge', st.edgePick === 'move', !b && !!one && isArea(one));
        tool('strip', st.edgePick === 'strip', !b && isDp() && !!one && isArea(one));
        tool('placeLabel', st.edgePick === 'label', !b && labelled(one));
        tool('fromLayer', st.edgePick === 'layer', !b && layerSources().length > 0 && (!fam || fam === 'polygon'));
        tool('removeHoles', false, !b && holesIn(one));
        tool('split', !!st.operation && st.operation.kind === 'split', !b && reshapable(one));
        tool('hole', !!st.operation && st.operation.kind === 'cut', !b && reshapable(one));
        tool('join', false, !b && p.filter(isArea).length > 1);
        tool('fill', st.filling, !b && view().rows.some((r) => r.objekttyp === 'planomrade'));
        tool('remove', false, !b && p.length > 0);
        if (st.edgePick === 'splitLine' || st.edgePick === 'vertexBox' || st.drawShape) pressed.push('more');
        const others = api.snapSources ? api.snapSources() || [] : [];
        if (st.snapOthers && others.length) pressed.push('snap');
        if (b || !others.length) off.push('snap');
        if (st.trace) pressed.push('trace');
        tool('undo', false, !b && recipes.canUndo(id));
        tool('redo', false, !b && recipes.canRedo(id));
        return { pressed, off };
      }
      /** The edit tools' tips and the attributes the plan's tests and pages know them by, for the view bar. */
      function barAttrs() {
        if (!st.editing || !available()) return {};
        const id = ds().id;
        const others = api.snapSources ? api.snapSources() || [] : [];
        const hasBoundary = view().rows.some((r) => r.objekttyp === 'planomrade');
        return {
          drawArea: { 'data-plan-draw': 'polygon', title: t('plan.edit.draw.polygon.hint') },
          drawLine: { 'data-plan-draw': 'line', title: t('plan.edit.draw.line.hint') },
          drawPoint: { 'data-plan-draw': 'point', title: t('plan.edit.draw.point.hint') },
          editVertices: { title: t('plan.edit.shape.edit.hint') },
          moveShape: { title: t('plan.edit.move.hint') },
          reshape: { title: t('plan.edit.reshape.hint') },
          moveEdge: { title: t('plan.edit.edge.hint') },
          strip: { title: t('plan.edit.strip.hint') },
          // Dotted ground and the like have no designation to place, and the tip says so (G667).
          placeLabel: { title: t(single() && isArea(single()) && !labelled(single()) ? 'plan.edit.label.none' : 'plan.edit.label.hint') },
          fromLayer: { title: t(layerSources().length ? 'plan.edit.layer.hint' : 'plan.edit.layer.none') },
          removeHoles: { title: t('plan.edit.holes.hint') },
          split: { title: t('plan.edit.split.hint') },
          hole: { title: t('plan.edit.cut.hint') },
          join: { title: t('plan.edit.join.hint') },
          fill: { 'data-plan-fill': '', title: t(hasBoundary ? 'plan.edit.fill.hint' : 'plan.edit.fill.err.boundary') },
          remove: { title: t('plan.edit.remove.hint') },
          more: { 'data-plan-more': '', title: t('plan.edit.more.hint') },
          snap: { 'data-plan-snap-others': '', title: t(others.length ? 'plan.edit.snap.others.hint' : 'plan.edit.snap.others.none') },
          trace: { title: t('plan.edit.trace.hint') },
          undo: { 'data-plan-edit-undo': '', title: recipes.canUndo(id) ? t('bearbeta.undo.title', { label: recipes.undoLabel(id) }) : t('bearbeta.undo.none') },
          redo: { 'data-plan-edit-redo': '', title: recipes.canRedo(id) ? t('plan.edit.redo.title', { label: recipes.redoLabel(id) }) : t('plan.edit.redo.none') },
        };
      }
      /** Esc while a tool works: the drawing, the filling or the shape let go; false when none was at work. */
      function escape() {
        if (st.drawing) { stopDrawing(); return true; }
        if (st.filling) { stopFilling(); return true; }
        if (st.edgePick) { stopPick(); return true; }
        if (st.shape) { dropShape(); api.changed(); return true; }
        return false;
      }
      /** *Ta bort*: the objects chosen, after asking, as one step of the plan's log (a use area with all its uses). */
      async function removePicked() {
        const rows = picked();
        if (!rows.length) return;
        const one = rows.length === 1 ? rows[0] : null;
        let name = '';
        if (one && isDp()) name = one.objekttyp === 'anvandning' ? pg.areaRows(view().rows, one).map(provisionLabel).join(', ') : one.objekttyp === 'planomrade' ? t('plan.type.planomrade') : provisionLabel(one);
        else if (one) name = one.namn || one.innehallstyp || '';
        const ask = one ? t('plan.edit.area.delete.confirm', { name: inSentence(name) || str(one.objektid) }) : t('plan.edit.areas.delete.confirm', { n: rows.length });
        if (!(await ui.dialog.confirm(ask, { okLabel: t('common.delete'), danger: true }))) return;
        dropShape();
        await planEdit.deleteAreas(ds().id, rows.map((r) => str(r.objektid)).filter((x) => idOf(x)));
        api.pick([]);
        ui.toast.show(one ? t('plan.edit.area.deleted') : t('plan.edit.areas.deleted', { n: rows.length }), { kind: 'ok' });
        api.changed();
      }

      /**
       * Exact input while drawing (B-105 d): a corner by N and E in the plan's own grid, or by length and direction from the last
       * corner, clockwise from the grid's north. The values stay while the bar is drawn again. @returns {HTMLElement}
       */
      function exactRow() {
        const code = api.grid ? api.grid() : 3006;
        const field = (name) => {
          const el = /** @type {any} */ (h('dm-input', { label: t('plan.edit.exact.' + name), inputmode: 'decimal', 'data-plan-exact-field': name, value: st.exactValues[name] || '' }));
          el.addEventListener('input', () => { st.exactValues[name] = el.value; el.error = ''; });
          return el;
        };
        const els = { n: field('n'), e: field('e'), length: field('length'), direction: field('direction'), dn: field('dn'), de: field('de') };
        /** The numbers of fields, or null with the faulty ones marked. */
        const read = (...names) => {
          const out = names.map((n) => numberOf(els[n].value));
          names.forEach((n, i) => { els[n].error = Number.isFinite(out[i]) ? '' : t('plan.edit.exact.err.' + (/^[ne]$/.test(n) ? 'number' : n === 'direction' ? 'direction' : 'length')); });
          return out.every(Number.isFinite) ? out : null;
        };
        const point = () => { const v = read('n', 'e'); if (v) addExact(gridToMap([v[1], v[0]], code)); };
        const polar = () => {
          const v = read('length', 'direction');
          if (!v) return;
          const prev = lastVertex();
          if (!prev) throw new Error(t('plan.edit.exact.err.first'));
          const [e, n] = mapToGrid(prev, code);
          const b = (v[1] * Math.PI) / 180;
          addExact(gridToMap([e + v[0] * Math.sin(b), n + v[0] * Math.cos(b)], code));
        };
        /** A corner by its difference in north and east from the last one (P-418). */
        const relative = () => {
          const v = read('dn', 'de');
          if (!v) return;
          const prev = lastVertex();
          if (!prev) throw new Error(t('plan.edit.exact.err.first'));
          const [e, n] = mapToGrid(prev, code);
          addExact(gridToMap([e + v[1], n + v[0]], code));
        };
        const enter = (fn) => (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); guard(async () => fn())(); } };
        els.n.addEventListener('keydown', enter(point)); els.e.addEventListener('keydown', enter(point));
        els.length.addEventListener('keydown', enter(polar)); els.direction.addEventListener('keydown', enter(polar));
        els.dn.addEventListener('keydown', enter(relative)); els.de.addEventListener('keydown', enter(relative));
        return h('div', { class: 'dm-stack-sm', 'data-plan-exact-row': '' },
          h('div', { class: 'dm-toolbar' }, els.n, els.e, basic.button({ label: t('plan.edit.exact.point'), icon: 'map-pin', size: 'sm', title: t('plan.edit.exact.point.hint'), 'data-plan-exact-point': '', onClick: guard(async () => point()) }),
            ...(st.drawing === 'point' ? [] : [els.length, els.direction, basic.button({ label: t('plan.edit.exact.polar'), icon: 'trending-up', size: 'sm', title: t('plan.edit.exact.polar.hint'), 'data-plan-exact-polar': '', onClick: guard(async () => polar()) }),
              els.dn, els.de, basic.button({ label: t('plan.edit.exact.relative'), icon: 'move', size: 'sm', title: t('plan.edit.exact.relative.hint'), 'data-plan-exact-relative': '', onClick: guard(async () => relative()) })])),
          h('p', { class: 'dm-help dm-small', text: [t('plan.edit.exact.grid', { crs: geo.crsLabel(code) || 'EPSG:' + code }), gridWhy()].filter(Boolean).join(' ') }));
      }
      /** What the system that measures is called: a zone by its name, and abroad the meridian it follows. @param {any} g */
      const gridName = (g) => (g.code ? g.label : t('measure.grid.meridian', { lon: g.label }));
      /** Why the measure is reckoned in another system than the plan's, or '' when it is the same (G466). */
      function gridWhy() {
        const code = api.grid ? api.grid() : 3006; const at = handle && handle.map.getView().getCenter(); if (!at) return '';
        const grid = measure.gridFor(code, ...(/** @type {[number, number]} */ (handle.toLonLat(at))));
        return grid.own ? '' : t(code === 3006 ? 'plan.edit.measure.why.tm' : 'plan.edit.measure.why', { grid: gridName(grid), crs: geo.crsLabel(code) || 'EPSG:' + code });
      }
      /** A point [E, N] of the plan's grid on the map. @param {number[]} p @param {number} code */
      function gridToMap(p, code) {
        const g = geo.toWgs84({ type: 'Point', coordinates: p }, code);
        if (!g) throw new Error(t('plan.edit.exact.err.grid'));
        return handle.toMap(g.coordinates);
      }
      /** A point of the map in the plan's grid [E, N]. @param {number[]} c @param {number} code */
      function mapToGrid(c, code) {
        const ll = handle.toLonLat(c);
        const p = geo.fromWgs84(ll[0], ll[1], code);
        if (!p) throw new Error(t('plan.edit.exact.err.grid'));
        return p;
      }
      /** The corners of the shape being drawn, without the one that follows the pointer. @returns {number[][]} */
      const fixedVertices = () => drawLock.fixed(drawing && drawing.sketch);
      const lastVertex = () => { const v = fixedVertices(); return v.length ? v[v.length - 1] : null; };
      /** A corner given exactly: the next corner of a line or an area, or a point, which is then made. @param {number[]} c */
      function addExact(c) {
        if (!drawing) return;
        if (st.drawing === 'point') { created(new handle.ol.geom.Point(c)); return; }
        drawLock.show(handle, fixedVertices().concat([c]));
        drawLock.append(handle.map, drawing.draw, c);
      }

      /**
       * The measurements of the shape being drawn (B-105 c, PLAN 29 b): a line's length, an area's area and perimeter, and the
       * segment the pointer draws, in the plan's own local zone or the local zone for the place when the plan is in SWEREF 99 TM
       * (data/measure, F536 a), with the grid named. @param {any} geom @returns {string}
       */
      function measureOf(geom) {
        const planCrs = api.grid ? api.grid() : 3006;
        const ll = (c) => handle.toLonLat(c);
        const tx = measure.texts(i18n.formatNumber);
        /** The last segment: to the pointer, or to the last corner when that was written and the loose point lies on it. @param {number[][]} c */
        const segment = (c) => { let i = c.length - 1; while (i > 0 && c[i][0] === c[i - 1][0] && c[i][1] === c[i - 1][1]) i--; return i > 0 ? measure.measure({ kind: 'line', coords: [ll(c[i - 1]), ll(c[i])], planCrs }).length : 0; };
        if (geom.getType() === 'LineString') {
          const c = geom.getCoordinates();
          const r = measure.measure({ kind: 'line', coords: c.map(ll), planCrs });
          if (!r) return '';
          return t('plan.edit.measure.line', { length: tx.length(r.length, true), segment: tx.length(segment(c), true), grid: gridName(r.grid) });
        }
        if (geom.getType() === 'Circle') {
          const c = geom.getCenter();
          const r = measure.measure({ kind: 'line', coords: [ll(c), ll([c[0] + geom.getRadius(), c[1]])], planCrs });
          return r ? t('plan.edit.measure.circle', { radius: tx.length(r.length, true), grid: gridName(r.grid) }) : '';
        }
        if (geom.getType() === 'Polygon') {
          // Draw's sketch ring is closed and ends with the pointer before the first vertex again.
          const ring = geom.getCoordinates()[0] || [];
          const r = measure.measure({ kind: 'area', coords: [ring.map(ll)], planCrs });
          if (!r) return '';
          return t('plan.edit.measure.area', { area: tx.area(r.area), perimeter: tx.length(r.perimeter, true),
            segment: tx.length(segment(ring.slice(0, -1)), true), grid: gridName(r.grid) });
        }
        return '';
      }
      /**
       * A detailed plan's structure as the drawing goes (B-105 c, data/kind-checks planStructure): what is wrong, with *Visa* to
       * choose the objects concerned, or that it holds. Computed once per set of rows. @returns {HTMLElement|null}
       */
      /** A detailed plan's structure (data/kind-checks planStructure), once per set of rows. @param {any[]} rows */
      function structureOf(rows) {
        if (structure.rows !== rows) structure = { rows, result: kindChecks.planStructure(rows, LIVE_SAMPLES) };
        return structure.result;
      }
      function structureLine() {
        if (!isDp()) return null;
        const rows = view().rows || [];
        const r = structureOf(rows);
        /** @type {Array<{short: string, tip: string}>} */
        const found = []; const objects = [];
        const say = (short, key, params) => found.push({ short: t('plan.dp.structure.' + short, params), tip: t('kindcheck.plan.' + key, params) });
        if (!r.boundary) say('noboundary', 'noboundary');
        else {
          if (r.outside.length) { say('outside', 'use.outside', { n: r.outside.length }); objects.push(...r.outside); }
          if (r.gaps !== null && r.gaps >= kindChecks.GAP_SHARE) say('gaps', 'gaps', { share: i18n.formatNumber(r.gaps) });
          else if (r.holes && r.holes.n) say('gaps.small', 'gaps.small', { n: r.holes.n, area: kindChecks.metres(r.holes.area) });
          if (r.overlaps.length) { say('overlaps', 'overlaps', { n: r.overlaps.length }); for (const pair of r.overlaps) objects.push(...pair); }
          if (r.shared.length) { say('shared', 'overlaps.shared', { n: r.shared.length }); for (const pair of r.shared) objects.push(...pair); }
        }
        if (r.uses && r.propsOutside.length) { say('props', 'prop.outside', { n: r.propsOutside.length }); objects.push(...r.propsOutside); }
        const ok = !found.length;
        if (ok) found.push({ short: t('plan.dp.structure.holds'), tip: t('plan.dp.structure.ok') });
        const chosen = Array.from(new Set(objects));
        // One mark per finding, with the whole sentence in its tip (B-151); the marks take focus, so that the keyboard reaches the tip.
        return h('div', { class: 'dm-toolbar', role: 'group', 'aria-label': t('plan.dp.structure'), 'data-plan-structure': ok ? 'ok' : 'fail' },
          ...found.map((f) => h('dm-badge', { kind: ok ? 'ok' : 'warn', text: f.short, tabindex: '0', role: 'note', 'aria-label': f.tip, 'data-tip': f.tip })),
          r.holes && r.holes.n ? basic.button({ label: t('plan.dp.structure.gaps.show'), icon: 'search', size: 'sm', variant: 'ghost', title: t('plan.dp.structure.gaps.show.hint'), 'data-plan-gaps-show': '', onClick: nextGap }) : null,
          chosen.length ? basic.button({ label: t('plan.dp.structure.show'), icon: 'eye', size: 'sm', variant: 'ghost', title: t('plan.dp.structure.show.hint'), 'data-plan-structure-show': '', onClick: () => api.pick(chosen) }) : null);
      }

      /** The provisions of a type to choose from: the one an area has, the common ones, then those found in the catalogue. */
      function provisionOptions(typ, current) {
        const seen = new Set();
        const out = [];
        for (const [list, group] of [[current ? [current] : [], ''], [st.common[typ] || [], t('plan.dp.common')], [st.found[typ] || [], t('plan.dp.found')]]) {
          for (const e of list) { if (!e || seen.has(e.uuid)) continue; seen.add(e.uuid); out.push({ value: e.uuid, label: provisionLabel(e), group: group || e.form || '' }); }
        }
        return out;
      }
      const entryOf = (typ, uuid) => [].concat(st.common[typ] || [], st.found[typ] || []).find((e) => e.uuid === uuid) || null;
      /** A detailed plan's provision for the next use or property area, and *Sök i katalogen*; nothing for the plan boundary. */
      function provisionPicker() {
        const typ = st.target.replace(/^dp:/, '');
        if (!isDp() || typ === 'planomrade') return [];
        if (st.given && st.drawing) return [h('p', { class: 'dm-small', 'data-plan-given': '', text: st.given.label })];
        const options = provisionOptions(typ, null);
        if (!st.provision[typ] && options.length) st.provision[typ] = options[0].value;
        // Rita: what the next area drawn gets (F516 a), apart from the inspector's provision of the area chosen.
        const sel = /** @type {any} */ (h('dm-select', { label: t('plan.dp.draw'), inline: true, title: t('plan.dp.draw.hint'), 'data-plan-dp-provision': '' }));
        sel.options = options; sel.value = st.provision[typ] || '';
        sel.addEventListener('change', () => { st.provision[typ] = sel.value; });
        return [sel, basic.button({ label: t('plan.dp.search'), icon: 'search', size: 'sm', title: t('plan.dp.search.hint'), 'data-plan-dp-search': '', onClick: guard(async () => {
          const e = await searchDialog(typ);
          if (e) { st.provision[typ] = e.uuid; fillBar(); }
        }) })];
      }
      /**
       * Boverket's catalogue as the app ships it, searched for a provision of a type in force; the one chosen is kept with those
       * found. @param {string} typ @param {string} [changes] the object whose kind changes with the choice, which the dialog then says (G665) @returns {Promise<any|null>}
       */
      async function searchDialog(typ, changes = '') {
        const cat = await catalog.load();
        const input = /** @type {any} */ (h('dm-input', { type: 'search', label: t('plan.dp.search.label'), placeholder: t('plan.dp.search.placeholder'), 'data-plan-dp-query': '' }));
        const list = h('div', { class: 'dm-list', 'data-plan-dp-results': '' });
        let done = null;
        const draw = async () => {
          const found = await catalog.search(input.value, { typ, current: true, limit: 60 });
          replace(list, found.length ? found.map((e) => h('button', { type: 'button', class: 'dm-list-item', 'data-plan-dp-result': e.uuid, onclick: () => { if (done) done(e); } },
            h('span', { class: 'dm-list-main' }, h('span', { class: 'dm-truncate', text: provisionLabel(e) }), h('span', { class: 'dm-list-sub dm-truncate', text: [e.form, e.kategori, e.underkategori].filter(Boolean).join(' · ') })))) : h('p', { class: 'dm-help', text: t('plan.dp.search.none') }));
        };
        input.addEventListener('input', () => { draw().catch((err) => D.log('plan-edit', err)); });
        const chosen = await ui.dialog.open({
          title: changes ? t('plan.kind.to.' + typ) : t('plan.dp.search.title', { type: t('plan.type.' + typ) }), help: 'planer#så-börjar-du-rita-en-plan', size: 'lg',
          body: (finish) => { done = finish; draw().catch((err) => D.log('plan-edit', err)); return h('div', { class: 'dm-stack', 'data-plan-dp-search-dialog': '' }, changes ? h('p', { 'data-plan-kind-changes': typ, text: t('plan.kind.changes.' + typ, { name: changes }) }) : null, h('p', { class: 'dm-help dm-small', text: t('plan.dp.search.release', { release: cat.release || '' }) }), input, list); },
          actions: [{ label: t('common.cancel'), value: null }],
        });
        if (!chosen || typeof chosen !== 'object') return null;
        if (!st.found[typ].some((e) => e.uuid === chosen.uuid)) st.found[typ].push(chosen);
        return chosen;
      }

      // ---- the map -----------------------------------------------------------------------------------------------
      /**
       * The plan's map is drawn (again; viz/ol-plan's handle): in edit mode a new area is chosen, and a shape being edited stays so.
       * @param {any} hd the map's handle
       */
      function mapDrawn(hd) {
        handle = hd; drawing = null; shaping = []; corners = null;
        if (!st.editing || !available() || !handle) return;
        const s = view();
        // A new area is the one chosen (the view draws it as chosen and lists it in the inspector).
        if (st.pending) { const row = rowOf(st.pending); st.pending = ''; if (row) { s.picked = [row]; s.selected = row; handle.highlight([row]); } }
        if (st.shape) setupShape();
        armPick();
        drawOn();
        showCoverage().catch((err) => D.log('plan-edit', err));
      }
      /**
       * A detailed plan's gaps (the plan area with no use) and overlapping uses drawn on the map while it is edited (B-129), in the
       * error colour, with the structure's own pairs (data/kind-checks), so that what the line over the map counts can be seen.
       */
      async function showCoverage() {
        if (!isDp() || !handle) return;
        const hd = handle;
        const rows = view().rows || [];
        let r = structureOf(rows);
        const boundary = rows.find((x) => x.objekttyp === 'planomrade' && isArea(x));
        if (!boundary && !r.overlaps.length) { hd.el.setAttribute('data-plan-coverage', '0/0'); return; }
        const turf = await ensureTurf();
        if (handle !== hd) return;
        // The line under the bar was written by points before Turf was there: now it tells every gap.
        if (r.boundary && !r.holes) { structure.rows = null; r = structureOf(rows); const line = barEl && barEl.querySelector('[data-plan-structure]'); const next = line && structureLine(); if (line && next) line.replaceWith(next); }
        const shapes = r.holes ? r.holes.gaps.map((x) => ({ g: gapShape(x), kind: 'gap' })) : [];
        for (const [a, b] of r.overlaps) {
          const x = turf.intersect(turf.featureCollection([turf.feature(shapeOf(a)), turf.feature(shapeOf(b))]));
          if (x) for (const g of polygonsIn(x.geometry)) shapes.push({ g, kind: 'overlap' });
        }
        const ol = hd.ol;
        const color = theme.tokens().error;
        const style = (f) => new ol.style.Style({ stroke: new ol.style.Stroke({ color, width: 1.5, lineDash: f.get('kind') === 'gap' ? [6, 4] : undefined }), fill: new ol.style.Fill({ color: rgba(color, f.get('kind') === 'gap' ? 0.18 : 0.35) }) });
        const features = shapes.map((s) => new ol.Feature({ geometry: planar().readGeometry(s.g), kind: s.kind }));
        hd.map.addLayer(new ol.layer.Vector({ source: new ol.source.Vector({ features }), style, zIndex: hd.nextZ() }));
        hd.el.setAttribute('data-plan-coverage', `${shapes.filter((s) => s.kind === 'gap').length}/${shapes.filter((s) => s.kind === 'overlap').length}`);
      }
      /** A gap (data/plan-gaps, in SWEREF 99 TM) in the map's plane. @param {any} gap */
      const gapShape = (gap) => planar().writeGeometryObject(new handle.ol.format.GeoJSON().readGeometry({ type: 'Polygon', coordinates: gap.rings.map((r) => r.map((p) => geo.swerefToWgs84(p[0], p[1]))) }, { featureProjection: handle.proj, dataProjection: 'EPSG:4326' }));
      /** The gaps shown one by one, the largest first (G623). */
      let gapAt = -1;
      function nextGap() {
        const r = structureOf(view().rows || []); if (!handle || !r.holes || !r.holes.gaps.length) return;
        gapAt = (gapAt + 1) % r.holes.gaps.length; const e = planar().readGeometry(gapShape(r.holes.gaps[gapAt])).getExtent(); const far = Math.max(e[2] - e[0], e[3] - e[1], 4);
        handle.view.fit(handle.ol.extent.buffer(e, far), { duration: 0 }); handle.el.setAttribute('data-plan-gap', `${gapAt + 1}/${r.holes.gaps.length}`);
      }
      /** A geometry of the map as GeoJSON in WGS 84, as the plan keeps it. */
      const geometryOut = (g) => new handle.ol.format.GeoJSON().writeGeometryObject(g, { featureProjection: handle.proj, dataProjection: 'EPSG:4326', decimals: 9 });
      /** The style of a shape being drawn or a new one: the accent colour. */
      function accent(ol) {
        const color = theme.tokens().accent;
        return new ol.style.Style({ stroke: new ol.style.Stroke({ color, width: 2 }), fill: new ol.style.Fill({ color: 'rgba(0,0,0,0)' }), image: new ol.style.Circle({ radius: 5, fill: new ol.style.Fill({ color }), stroke: new ol.style.Stroke({ color: theme.tokens().background, width: 1 }) }) });
      }
      /**
       * The snapping while drawing or shaping: to every vertex and edge of the plan, and, unless *Fäst mot andra lager* is off, of the
       * datasets shown over the map (B-105 a: property boundaries, buildings, other datasets). Added after the interaction it serves,
       * so that it sees the pointer first. @returns {any[]}
       */
      function snapsFor() {
        const ol = handle.ol;
        const others = st.snapOthers && api.snapSources ? api.snapSources() || [] : [];
        const sources = [handle.areaSource].concat(others);
        const pixelTolerance = st.tolerance;
        // The crossings last, so that they see the pointer first: where a use's edge crosses a property boundary or a street's.
        // The edges' midpoints (PLAN 30 b) before the crossings, so that a crossing still goes first.
        return sources.map((source) => new ol.interaction.Snap({ source, pixelTolerance })).concat(/** @type {const} */ (['midpoints', 'crossings']).map((kind) => snapPoints.create(ol, handle.map, sources, pixelTolerance, kind)));
      }
      /** What Draw traces along (B-129): the plan's edges, and those of the datasets shown over it unless their snapping is off. Only the shapes: a source leaves out a feature whose id it has, and two datasets may count alike (P-1398). */
      function traceAlong() {
        const others = st.snapOthers && api.snapSources ? api.snapSources() || [] : [];
        return [handle.areaSource].concat(others).flatMap((s) => s.getFeatures()).filter((f) => f.getGeometry()).map((f) => new handle.ol.Feature(f.getGeometry()));
      }
      /**
       * What lies over the plan has changed while a tool is at work (P-1074): what it snaps to and traces follows, and the shape
       * being drawn stays. The snaps go on again after the others, so that they still see the pointer first.
       */
      function resnap() {
        if (!handle) return;
        const again = (old) => { for (const x of old) handle.map.removeInteraction(x); const fresh = snapsFor(); for (const x of fresh) handle.map.addInteraction(x); return fresh; };
        if (drawing) {
          drawing.snaps = again(drawing.snaps);
          // OpenLayers' Draw keeps the source it was given to trace along, so what is in it is changed (P-1362).
          drawing.traced.clear(true); drawing.traced.addFeatures(traceAlong());
        } else if (st.shape && st.shape.mode !== 'move' && shaping.length) shaping = shaping.slice(0, 1).concat(again(shaping.slice(1)));
        if (st.editing) fillBar();
      }
      /** Draw a new area, line or point: OpenLayers' Draw, with Snap to every vertex and edge of the plan and the layers over it. */
      function startDraw(family, operation = null, shape = '') {
        if (!handle) throw new Error(t('plan.edit.err.library'));
        stopDrawing(); stopFilling(); st.given = null;
        if (api.beforeTool) api.beforeTool();
        const ol = handle.ol;
        const source = new ol.source.Vector();
        const layer = new ol.layer.Vector({ source, style: accent(ol), zIndex: handle.nextZ() });
        // Shift locks the direction (below): a click with it adds a corner, and it never draws freehand.
        const plainOrShift = (e) => { const oe = e.originalEvent; return !oe.altKey && !oe.ctrlKey && !oe.metaKey; };
        // A rectangle and a circle (PLAN 30 b) are dragged from a corner or the middle; freehand follows the pointer while pressed.
        const round = shape === 'box' || shape === 'circle';
        const traced = new ol.source.Vector({ features: traceAlong() });
        const draw = new ol.interaction.Draw(Object.assign({ source, type: round ? 'Circle' : TYPES[family], style: accent(ol), condition: plainOrShift, freehandCondition: shape === 'freehand' ? () => true : () => false, trace: !shape && st.trace && family !== 'point', traceSource: traced },
          shape === 'box' ? { geometryFunction: ol.interaction.Draw.createBox() } : {}));
        const snaps = snapsFor().concat(round ? [] : [drawLock.enter(ol, { sketch: () => (drawing ? drawing.sketch : null), finish: finishDraw })]);
        // Shift locks the segment the pointer draws to 15° steps from the last segment, for the first from the boundary it starts on, else from north: the event's
        // coordinate is moved before Draw sees it, after Snap (added between them).
        const lock = drawLock.interaction(ol, { sketch: () => (drawing ? drawing.sketch : null), sources: () => [handle.areaSource] });
        // The measurements follow the pointer, written straight into their line (not the whole bar).
        draw.on('drawstart', (e) => {
          const geom = e.feature.getGeometry();
          if (drawing) drawing.sketch = geom;
          const show = () => { st.measure = measureOf(geom); if (measureEl) measureEl.textContent = st.measure || t('plan.edit.measure.none'); };
          geom.on('change', show);
          show();
        });
        draw.on('drawabort', () => { st.measure = ''; if (drawing) drawing.sketch = null; if (measureEl) measureEl.textContent = t('plan.edit.measure.none'); });
        draw.on('drawend', (e) => created(e.feature.getGeometry()));
        handle.map.addLayer(layer);
        handle.map.addInteraction(draw);
        handle.map.addInteraction(lock);
        // Snap last, so that it sees the pointer before the lock and Draw do.
        for (const snap of snaps) handle.map.addInteraction(snap);
        drawing = { draw, traced, lock, snaps, layer, sketch: /** @type {any} */ (null) };
        st.drawing = family; st.operation = operation; st.drawShape = shape;
        handle.setInteractive(false);
        handle.el.setAttribute('data-plan-drawing', family);
        handle.el.toggleAttribute('data-plan-draw-shape', !!shape); if (shape) handle.el.setAttribute('data-plan-draw-shape', shape);
        fillBar();
      }
      /**
       * A shape drawn: a vertex snapped onto a neighbour's edge goes into the neighbour too, and a neighbour's vertex on the new
       * shape's edge into the shape, so that they share it; the neighbours changed are kept in the same step as the new shape.
       * @param {any} geom the shape on the map
       */
      function created(geom) {
        const op = st.operation;
        // Until the shape is kept the map stays the one it was drawn on (`drawing` below).
        placing++;
        const kept = () => { placing--; idle(); };
        if (op) { const cutter = geom.clone(); setTimeout(() => { stopDrawing(); reshape(op, cutter).catch(failed).finally(kept); }, 0); return; }
        // After Draw's own handling of the event, so that the source can be left behind.
        const shape = st.drawShape;
        setTimeout(() => { stopDrawing(); place(drawnShape(geom, shape)).catch((err) => { if (err && err.name === 'KeptAsIs') { tell(err); return; } ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 9000 }); api.changed(); }).finally(kept); }, 0);
      }
      /** A shape drawn made an object: cut by the plan's rules, its vertices shared with its neighbours. @param {any} geom */
      async function place(geom) {
        // A click too many or a straight stroke by hand encloses nothing: a mean width under a centimetre is no area.
        if (geom.getType() === 'Polygon' && geom.getArea() / (new handle.ol.geom.LineString(geom.getLinearRing(0).getCoordinates()).getLength() / 2 || 1) < 0.01) throw new Error(t('plan.edit.err.flat'));
        const shape = await avoidOverlap(geom);
        const neighbours = nodeShape([shape], []);
        await onCreate(geometryOut(shape), geometrySteps(neighbours));
      }
      /**
       * The areas a new shape must not overlap by the plan's rules, and the one it must stay in (B-129): a detailed plan's uses,
       * within its plan boundary (BFS 2020:6), and a comprehensive plan's land use; none for property areas and the themes that may
       * lie over others. @returns {{others: any[], within: any|null}|null}
       */
      function overlapRule() {
        const rows = view().rows;
        if (isDp()) return st.target === 'dp:anvandning' ? { others: rows.filter((r) => r.objekttyp === 'anvandning' && isArea(r)), within: rows.find((r) => r.objekttyp === 'planomrade' && isArea(r)) || null } : null;
        const target = layerOf(st.target);
        const tema = target ? target.tema : st.target.replace(/^theme:/, '');
        return tema === 'markochvattenanvandning' ? { others: rows.filter((r) => r.tema === tema && isArea(r)), within: null } : null;
      }
      /**
       * A new area with the neighbours it may not overlap taken out and kept within the plan boundary, so that it can be drawn
       * roughly over them and get their boundary exactly; its largest part where it falls apart. @param {any} geom @returns {Promise<any>}
       */
      async function avoidOverlap(geom) {
        const rule = geom.getType() === 'Polygon' ? overlapRule() : null;
        if (!rule) return geom;
        const turf = await ensureTurf();
        const own = planar().writeGeometryObject(geom);
        const ext = geom.getExtent();
        const near = Array.from(new Set(rule.others.flatMap((r) => featuresOf(r)))).filter((f) => f.getGeometry() && handle.ol.extent.intersects(ext, f.getGeometry().getExtent()));
        let shape = turf.feature(own);
        if (near.length) shape = turf.difference(turf.featureCollection([shape].concat(near.map((f) => turf.feature(planar().writeGeometryObject(f.getGeometry()))))));

        if (!shape) throw new Error(t('plan.edit.avoid.err.none'));
        if (rule.within) shape = turf.intersect(turf.featureCollection([shape, turf.feature(shapeOf(rule.within))]));
        if (!shape) throw new Error(t('plan.edit.avoid.err.outside'));
        const parts = polygonsIn(shape.geometry);
        if (!parts.length) throw new Error(t('plan.edit.avoid.err.none'));
        const kept = parts.reduce((m, x) => (polygonArea(x) > polygonArea(m) ? x : m));
        if (parts.length > 1 || Math.abs(polygonArea(kept) - polygonArea(own)) > polygonArea(own) * 1e-9) ui.toast.show(t(parts.length > 1 ? 'plan.edit.avoid.parts' : 'plan.edit.avoid.done'), { kind: 'info' });
        return planar().readGeometry(kept);
      }
      /** The fields of the edit tools, which stay as they were through a change of mode (P-1062). */
      const FIELDS = ['target', 'provision', 'found', 'stripWidth', 'snapOthers', 'trace', 'tolerance', 'exact'];
      /**
       * What the tools hold as the plan is left for another mode: their fields, the shape being drawn with the corners given so far
       * (WGS 84), and in `lost` the tool's name when what it holds cannot come along (a shape dragged and not kept, or drawn freehand).
       * @returns {{fields: any, drawing: any, lost: string}|null}
       */
      function half() {
        if (!st.editing || !available()) return null;
        const own = st.drawing && !st.drawShape && drawing && handle;
        const lost = (st.drawShape && drawing && drawing.sketch) || (st.shape && st.shape.changed.size) ? toolLabel() : '';
        return { fields: JSON.parse(JSON.stringify(Object.fromEntries(FIELDS.map((k) => [k, st[k]])))), lost,
          drawing: own ? { family: st.drawing, operation: st.operation, corners: fixedVertices().map((c) => handle.ol.proj.transform(c, handle.proj, 'EPSG:4326')) } : st.again };
      }
      /** The name of what is half drawn: corners given, or a shape changed and not kept; '' for nothing. */
      const begun = () => { const h = half(); return h ? h.lost || (h.drawing && h.drawing.corners.length ? toolLabel() || t('viewbar.drawArea') : '') : ''; };
      /** What `half` gave, taken up when the plan is edited again: the fields at once, the shape when the map is drawn. @param {any} h */
      function resume(h) { Object.assign(st, h.fields); st.again = h.drawing || null; fillBar(); }
      function drawOn() {
        const a = st.again; st.again = null;
        if (!a || (a.operation && !rowOf(a.operation.objektid))) return;
        startDraw(a.family, a.operation);
        for (const c of a.corners) drawLock.append(handle.map, drawing.draw, handle.ol.proj.transform(c, 'EPSG:4326', handle.proj));
      }
      function finishDraw() {
        if (!drawing) return;
        if (!drawing.sketch || (!st.drawShape && !drawLock.enough(drawing.sketch))) { ui.toast.show(t('measure.exact.err.few'), { kind: 'warn' }); return; }
        drawing.draw.finishDrawing();
      }
      /** How many shapes drawn are being kept, and the word to the view when none is and nothing is drawn. */
      let placing = 0;
      const drawingNow = () => !!drawing || placing > 0;
      const idle = () => setTimeout(() => { if (api.idle && !drawingNow()) api.idle(); }, 0);
      function stopDrawing() {
        if (drawing) idle();
        if (drawing && handle) { handle.map.removeInteraction(drawing.draw); handle.map.removeInteraction(drawing.lock); for (const snap of drawing.snaps) handle.map.removeInteraction(snap); handle.map.removeLayer(drawing.layer); }
        drawing = null;
        if (handle) { handle.el.removeAttribute('data-plan-drawing'); handle.el.removeAttribute('data-plan-draw-shape'); }
        st.drawing = ''; st.measure = ''; st.operation = null; st.drawShape = '';
        if (!st.shape && handle) handle.setInteractive(true);
        fillBar();
      }
      /**
       * Put each shape's vertices into the edges of the plan's other features where they lie on one (and their vertices into the
       * shapes' edges), in place on the map; returns the features of the plan that changed, the shapes' own aside.
       * @param {any[]} geometries the shapes (OpenLayers geometries) @param {any[]} own the plan's features they belong to
       */
      function nodeShape(geometries, own) {
        const ol = handle.ol;
        const ext = ol.extent.createEmpty();
        const verticesOf = (g) => { const flat = g.getFlatCoordinates(); const stride = g.getStride(); const out = []; for (let i = 0; i < flat.length; i += stride) out.push([flat[i], flat[i + 1]]); return out; };
        const mine = geometries.flatMap(verticesOf);
        for (const g of geometries) ol.extent.extend(ext, g.getExtent());
        if (!mine.length || ol.extent.isEmpty(ext)) return [];
        // Within a millimetre in a metric grid; the tolerance follows the map's units in Web Mercator too.
        const tol = 1e-3;
        const near = handle.areaSource.getFeaturesInExtent(ol.extent.buffer(ext, 1)).filter((f) => !own.includes(f) && f.getGeometry());
        const changed = [];
        for (const f of near) if (putInto(f.getGeometry(), mine, tol)) changed.push(f);
        const theirs = near.flatMap((f) => verticesOf(f.getGeometry()));
        for (const g of geometries) putInto(g, theirs, tol);
        if (changed.length) handle.syncAreas();
        return changed;
      }
      /** Points into a geometry's edges (data/plan-geometry insertOnEdges); true when it changed. */
      function putInto(g, points, tol) {
        const tp = g.getType();
        const c = g.getCoordinates();
        let n = 0;
        if (tp === 'Polygon' || tp === 'MultiLineString') for (const ring of c) n += pg.insertOnEdges(ring, points, tol);
        else if (tp === 'MultiPolygon') for (const poly of c) for (const ring of poly) n += pg.insertOnEdges(ring, points, tol);
        else if (tp === 'LineString') n += pg.insertOnEdges(c, points, tol);
        if (n) g.setCoordinates(c);
        return n > 0;
      }
      /** The rows of features as steps that give them their geometry on the map now. @param {any[]} features */
      function geometrySteps(features) {
        const rows = Array.from(new Set(features.map((f) => f.get('row')).filter(Boolean)));
        return rows.map((r) => ({ op: 'plan_area_geometry', params: { objektid: str(r.objektid), geometri: JSON.stringify(rowGeometry(r)) } }));
      }
      /**
       * A new object as a step of the plan's log, with the neighbours it was put into (as one change set, undone at once).
       * @param {any} row the new row (data/plan-edit areaRow or provisionRow) @param {any[]} extra the neighbours' geometry steps
       */
      async function addWith(row, extra) {
        const steps = [{ op: 'plan_area_add', params: { row: JSON.stringify(row) } }].concat(extra);
        await planEdit.applyChanges(ds().id, steps, { tool: 'plan-edit', at: new Date().toISOString() });
        return row.objektid;
      }

      /**
       * Put one object over or under another it lies on in the map (the arrows in the plan view's list): their places in the
       * plan's drawing order (`ordning`) swapped, or the one put just past the other where they share a place; one step of the
       * plan's log, undone at once. @param {any} row @param {any} other @param {boolean} up over it, else under it
       */
      async function restack(row, other, up) {
        const at = (r) => { const v = r.ordning; const n = v === null || v === undefined || v === '' ? NaN : Number(v); return Number.isFinite(n) ? Math.trunc(n) : null; };
        const a = at(row); const b = at(other);
        let mine; let theirs = b;
        if (a !== null && b !== null && (up ? a < b : a > b)) { mine = b; theirs = a; } else { theirs = b !== null ? b : a !== null ? a : 0; mine = up ? theirs + 1 : theirs - 1; }
        const set = (r, v) => ({ op: 'plan_area_set', params: { objektid: str(r.objektid), fields: JSON.stringify({ ordning: v }) } });
        const steps = [set(row, mine)].concat(theirs !== b ? [set(other, theirs)] : []);
        await planEdit.applyChanges(ds().id, steps, { tool: 'plan-edit', at: new Date().toISOString() });
        api.changed();
      }

      /**
       * Put the plan file's order (`ordning`) right where it breaks the plan map's rules: `order` is every row of the plan in the
       * order it should be stored, the lowest first, and each row whose `ordning` is not its place gets it, in one step of the
       * plan's log, undone at once. The map draws by the rules either way; the file's order is what other programs draw by.
       * @param {any[]} order @returns {Promise<number>} the rows changed
       */
      async function putInOrder(order) {
        const steps = [];
        order.forEach((r, i) => { if (r && r.objektid && Number(r.ordning) !== i + 1) steps.push({ op: 'plan_area_set', params: { objektid: str(r.objektid), fields: JSON.stringify({ ordning: i + 1 }) } }); });
        if (!steps.length) return 0;
        await planEdit.applyChanges(ds().id, steps, { tool: 'plan-edit', at: new Date().toISOString() });
        api.changed();
        return steps.length;
      }

      /**
       * Change an object's kind and with it its level on the map and its heading in the list (B-128): a detailed plan's use to a
       * property provision or back, with the provision chosen in the catalogue for the new type; a comprehensive plan's area to
       * another group, with the content type it has when that group's catalogue holds it, else the group's first, after asking
       * unless `ask` is false. The object stays chosen. @param {any} row @param {string} target 'anvandning' or 'egenskap', or a
       * group's id @param {{ask?: boolean}} [opts] @returns {Promise<boolean>} whether it was changed
       */
      async function changeKind(row, target, opts = {}) {
        const id = ds().id;
        const name = provisionLabel(row) || row.namn || row.innehallstyp || str(row.objektid);
        if (isDp()) {
          const entry = await searchDialog(target, name);
          if (!entry) return false;
          await planEdit.changeKind(id, str(row.objektid), { objekttyp: target, entry });
          shell.log(t('plan.kind.done.' + target, { name }), 'ok');
        } else {
          const types = (st.catalogue && st.catalogue.get(target)) || [];
          const innehallstyp = types.includes(row.innehallstyp) ? row.innehallstyp : types[0] || plan.OP_CATEGORIES[target] || '';
          const group = opSymbols.groupLabel(target);
          if (opts.ask !== false && !(await ui.dialog.confirm(t('plan.kind.confirm.op', { name, group }), { title: t('plan.kind.title'), okLabel: t('plan.kind.move') }))) return false;
          await planEdit.changeKind(id, str(row.objektid), { tema: target, innehallstyp });
          shell.log(t('plan.kind.done.op', { name, group }), 'ok');
        }
        st.pending = str(row.objektid);
        api.changed();
        return true;
      }
      /** The groups a comprehensive plan's area can be moved to, as the legend names them (B-128). */
      const groupOptions = () => opSymbols.GROUPS.filter((g) => !planEdit.NO_GROUP.has(g.id)).map((g) => ({ value: g.id, label: opSymbols.groupLabel(g.id) }));

      /** A shape drawn: a new area in the layer or theme chosen, chosen when the plan is drawn again. @param {any} g GeoJSON @param {any[]} [extra] */
      async function onCreate(g, extra = []) {
        if (!g) return;
        if (isDp()) { await createProvision(g, extra); return; }
        const target = layerOf(st.target);
        const tema = target ? target.tema || 'omrade' : st.target.replace(/^theme:/, '') || 'omrade';
        const types = (st.catalogue && st.catalogue.get(tema)) || [];
        const same = target && target.rows ? target.rows.find((r) => r.innehallstyp) : null;
        const area = { tema, geometry: g, innehallstyp: same ? same.innehallstyp : types[0] || plan.OP_CATEGORIES[tema] || '' };
        if (target) Object.assign(area, { lager: target.lager, fil: target.fil || '' });
        const objektid = extra.length ? await addWith(await planEdit.areaRow(ds().id, area), extra) : await planEdit.addArea(ds().id, area);
        st.pending = objektid;
        shell.log(t('plan.edit.area.added', { layer: target ? target.label : planLayers.themeLabel(tema) }), 'ok');
        api.changed();
      }

      /**
       * Draw an area with a provision decided beforehand (ui/bearbeta/plan-digitise), or the plan boundary without one; the edit mode
       * starts when it is off. @param {{kind: string, label: string, entry: any, values: any, facts: any, fields: any}|null} given
       */
      async function drawWith(given) {
        if (!st.editing) await start();
        if (api.drawn) await api.drawn();
        st.target = given && given.target ? given.target : 'dp:' + (given ? given.kind : 'planomrade');
        startDraw('polygon'); st.given = given && given.target ? null : given; fillBar();
      }

      /** A shape drawn in a detailed plan: the plan boundary (the one there is gets the new shape), or an area with its provision. */
      async function createProvision(g, extra = []) {
        const id = ds().id;
        const typ = st.target.replace(/^dp:/, '') || 'anvandning';
        const boundary = typ === 'planomrade' ? view().rows.find((r) => r.objekttyp === 'planomrade') : null;
        const given = st.given && st.given.kind === typ ? st.given : null;
        const spec = given ? { objekttyp: typ, geometry: g, entry: given.entry, values: given.values, facts: given.facts, fields: given.fields } : { objekttyp: typ, geometry: g, entry: typ === 'planomrade' ? null : entryOf(typ, st.provision[typ]) };
        if (boundary && extra.length) { await planEdit.applyChanges(id, [{ op: 'plan_area_geometry', params: { objektid: str(boundary.objektid), geometri: JSON.stringify(planEdit.checkGeometry(g)) } }].concat(extra.filter((x) => x.params.objektid !== str(boundary.objektid))), { tool: 'plan-edit', at: new Date().toISOString() }); st.pending = String(boundary.objektid); }
        else if (boundary) { await planEdit.setGeometry(id, boundary.objektid, g); st.pending = String(boundary.objektid); }
        else st.pending = extra.length ? await addWith(await planEdit.provisionRow(id, spec), extra) : await planEdit.addProvision(id, spec);
        // With its boundary drawn the plan gets its uses next.
        if (typ === 'planomrade') st.target = 'dp:anvandning';
        shell.log(t('plan.edit.area.added', { layer: t('plan.dp.target.' + typ) }), 'ok');
        api.changed();
      }

      // ---- splitting, cutting, joining and filling (B-105 b) -----------------------------------------------------------
      const failed = (err) => { if (err && err.name === 'KeptAsIs') { tell(err); return; } ui.toast.show(String((err && err.message) || err), { kind: 'error', timeout: 9000 }); shell.log(String((err && err.message) || err), 'error'); };
      const isArea = (r) => /Polygon$/.test(str(r.geometrityp) || ((geo.parseGeometry(r.geometri) || {}).type) || '');
      /** GeoJSON in the map's plane (no reprojection), for Turf. */
      const planar = () => new handle.ol.format.GeoJSON();
      /** A row's shape in the map's plane, all its parts together. @param {any} row */
      const shapeOf = (row) => combine(featuresOf(row).map((f) => planar().writeGeometryObject(f.getGeometry())));
      /** A shape in the map's plane as the plan keeps it (WGS 84). @param {any} g GeoJSON */
      const kept = (g) => geometryOut(planar().readGeometry(g));
      const provenance = () => ({ tool: 'plan-edit', at: new Date().toISOString() });
      /** *Dela med linje* or *Hål*: a line or an area drawn over the area chosen. @param {'split'|'cut'} kind @param {any} row */
      async function startOperation(kind, row) {
        dropShape();
        await ensureTurf();
        startDraw(kind === 'cut' ? 'polygon' : 'line', { kind, objektid: str(row.objektid) });
      }
      /** The line or area drawn for an operation applied to its area, as one step. @param {{kind: string, objektid: string}} op @param {any} cutter */
      async function reshape(op, cutter) {
        const turf = await ensureTurf();
        const row = rowOf(op.objektid);
        if (!row || !handle) return;
        const area = shapeOf(row);
        const id = ds().id;
        const own = featuresOf(row);
        if (op.kind === 'reshape') { await reshapeAlong(turf, row, planar().writeGeometryObject(cutter).coordinates); return; }
        if (op.kind === 'split') {
          const parts = cutAlong(turf, area, planar().writeGeometryObject(cutter).coordinates);
          if (parts.length < 2) throw new Error(t('plan.edit.split.err.none'));
          // The new vertices on the area's edge go into the neighbours that share it, so that no gap opens later.
          const geoms = parts.map((g) => planar().readGeometry(g));
          const neighbours = nodeShape(geoms, own);
          const made = await planEdit.partSteps(id, row.objektid, geoms.map(geometryOut));
          await planEdit.applyChanges(id, made.steps.concat(geometrySteps(neighbours)), provenance());
          st.pending = made.ids[0];
          ui.toast.show(t('plan.edit.split.done', { n: parts.length }), { kind: 'ok' });
        } else {
          const hole = planar().writeGeometryObject(cutter);
          if (!turf.booleanIntersects(turf.feature(area), turf.feature(hole))) throw new Error(t('plan.edit.cut.err.none'));
          const left = turf.difference(turf.featureCollection([turf.feature(area), turf.feature(hole)]));
          if (!left) throw new Error(t('plan.edit.cut.err.all'));
          const geom = planar().readGeometry(left.geometry);
          const neighbours = nodeShape([geom], own);
          await planEdit.applyChanges(id, [{ op: 'plan_area_geometry', params: { objektid: str(row.objektid), geometri: JSON.stringify(geometryOut(geom)) } }].concat(geometrySteps(neighbours)), provenance());
          st.pending = str(row.objektid);
          ui.toast.show(t('plan.edit.cut.done'), { kind: 'ok' });
        }
        api.changed();
      }
      /**
       * *Omforma gräns* (B-129): a line drawn from the area's boundary to its boundary takes the place of the part between, and the
       * neighbours on the same level follow: a part the area takes is taken out of them, and a part it lets go goes to the one
       * neighbour it touches. One step of the plan's log. @param {any} turf @param {any} row @param {number[][]} line in the map's plane
       */
      async function reshapeAlong(turf, row, line) {
        const id = ds().id;
        const feats = featuresOf(row);
        const before = shapeOf(row);
        const polys = polygonsIn(before);
        const tol = st.tolerance * handle.map.getView().getResolution();
        // The part of the area the line starts at, its outer ring reshaped, its holes kept.
        const part = polys.reduce((m, p) => (nearestOnRing(p.coordinates[0], line[0]).d < nearestOnRing(m.coordinates[0], line[0]).d ? p : m));
        const ring = reshapeRing(part.coordinates[0], line, tol);
        if (!ring) throw new Error(t('plan.edit.reshape.err.ends'));
        const next = { type: 'Polygon', coordinates: [ring].concat(part.coordinates.slice(1)) };
        const after = polys.length > 1 ? { type: 'MultiPolygon', coordinates: polys.map((p) => (p === part ? next.coordinates : p.coordinates)) } : next;
        // The neighbours on the same level (a detailed plan's uses, a comprehensive plan's group): their features, once each.
        const level = handle.levelOfRow(row);
        const others = Array.from(new Set(view().rows.filter((r) => r !== row && isArea(r) && level && (handle.levelOfRow(r) || {}).key === level.key).flatMap((r) => featuresOf(r)))).filter((f) => !feats.includes(f) && f.get('row'));
        const taken = turf.difference(turf.featureCollection([turf.feature(after), turf.feature(before)]));
        const given = turf.difference(turf.featureCollection([turf.feature(before), turf.feature(after)]));
        const shapes = new Map(others.map((f) => [f, turf.feature(planar().writeGeometryObject(f.getGeometry()))]));
        const changed = new Set();
        // The whole new area out of a neighbour, not only the part it took: the line's ends lie on the shared edge only to the last
        // digits, and the part alone would leave a hole a hair inside the neighbour's edge.
        for (const [f, s] of shapes) {
          if (taken && turf.booleanIntersects(s, taken)) { const left = turf.difference(turf.featureCollection([s, turf.feature(after)])); if (left) { shapes.set(f, left); changed.add(f); } }
        }
        if (given) {
          for (const piece of polygonsIn(given.geometry)) {
            const touching = Array.from(shapes.keys()).filter((f) => turf.booleanIntersects(shapes.get(f), turf.feature(piece)));
            if (touching.length !== 1) continue;
            const f = touching[0];
            const joined = turf.union(turf.featureCollection([shapes.get(f), turf.feature(piece)]));
            if (joined) { shapes.set(f, joined); changed.add(f); }
          }
        }
        // The new shapes on the map, then their vertices shared, as one step.
        const parts = polygonsIn(after);
        if (feats.length === 1) feats[0].setGeometry(planar().readGeometry(after));
        else feats.forEach((f, i) => { if (parts[i]) f.setGeometry(planar().readGeometry(parts[i])); });
        for (const f of changed) f.setGeometry(planar().readGeometry(shapes.get(f).geometry));
        for (const f of nodeShape(feats.map((f) => f.getGeometry()), feats)) changed.add(f);
        await planEdit.applyChanges(id, [{ op: 'plan_area_geometry', params: { objektid: str(row.objektid), geometri: JSON.stringify(rowGeometry(row)) } }].concat(geometrySteps(Array.from(changed))), provenance());
        st.pending = str(row.objektid);
        ui.toast.show(t('plan.edit.reshape.done', { n: changed.size }), { kind: 'ok' });
        api.changed();
      }
      /**
       * A tool that waits for a click on the map (B-129): *Flytta gränslinje* ('move') and *Remsa längs gräns* ('strip') on an edge
       * of the area chosen, *Beteckningens placering* ('label') in it and *Form från lager* ('layer') in a shape of a dataset over
       * the plan. A strip leaves the tool pressed for the next edge; the others let it go. @param {string} kind
       */
      function startPick(kind) {
        if (!handle) throw new Error(t('plan.edit.err.library'));
        stopDrawing(); dropShape(); stopFilling(); stopPick();
        if (api.beforeTool) api.beforeTool();
        st.edgePick = kind;
        armPick();
        fillBar();
      }
      /** The pick on the map drawn now (again after each change, as the map is drawn anew). */
      function armPick() {
        if (!handle || !st.edgePick) return;
        const kind = st.edgePick;
        handle.setInteractive(false);
        handle.el.setAttribute('data-plan-pick', kind);
        handle.el.toggleAttribute('data-plan-edge-pick', kind === 'move' || kind === 'strip');
        // On the click itself, not a quarter second later (singleclick), when the view may have changed under it.
        st.edgeKey = handle.map.on('click', (e) => {
          const at = e.coordinate.slice();
          // A double click is two clicks: the second must not lay a second strip on the same edge.
          const now = Date.now(); if (now - (st.pickClickAt || 0) < 500) return; st.pickClickAt = now;
          const row = single();
          if (kind === 'strip') { if (row) stripAt(row, at).catch(failed); return; }
          if (kind === 'vertexBox') return;
          stopPick();
          if (kind === 'move' && row) moveEdgeAt(row, at).catch(failed);
          else if (kind === 'label' && row) placeLabelAt(row, at).catch(failed);
          else if (kind === 'layer') shapeFromLayer(at).catch(failed);
          else if (kind === 'splitLine' && row) splitLineAt(row, at).catch(failed);
        });
        if (kind === 'vertexBox') armVertexBox();
      }
      function stopPick() {
        if (!st.edgePick) return;
        if (st.edgeKey) handle && handle.ol.Observable.unByKey(st.edgeKey);
        if (vertexBox && handle) { handle.map.removeInteraction(vertexBox); vertexBox = null; }
        st.edgePick = ''; st.edgeKey = null;
        if (handle) { handle.el.removeAttribute('data-plan-edge-pick'); handle.el.removeAttribute('data-plan-pick'); if (!st.drawing && !st.shape && !st.filling) handle.setInteractive(true); }
        fillBar();
      }
      /** How far to move an edge, in metres (outwards from the area positive), or null. */
      async function askDistance() {
        const input = /** @type {any} */ (h('dm-input', { label: t('plan.edit.edge.distance'), help: t('plan.edit.edge.distance.help'), inputmode: 'decimal', 'data-plan-edge-distance': '' }));
        let done = null;
        const ok = () => { const v = numberOf(input.value); if (!Number.isFinite(v) || v === 0) { input.error = t('plan.edit.edge.err.number'); return; } if (done) done(v); };
        input.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ok(); } });
        const v = await ui.dialog.open({
          title: t('plan.edit.edge.title'), help: 'planer#så-börjar-du-rita-en-plan',
          body: (finish) => { done = finish; setTimeout(() => input.focus(), 0); return h('div', { class: 'dm-stack', 'data-plan-edge-dialog': '' }, input, h('div', { class: 'dm-row' }, basic.button({ title: t('tip.plan.do'), label: t('plan.edit.edge.ok'), icon: 'move-horizontal', variant: 'primary', 'data-plan-edge-ok': '', onClick: ok }))); },
          actions: [{ label: t('common.cancel'), value: null }],
        });
        await whenDrawn(async () => {})();
        return typeof v === 'number' ? v : null;
      }
      /** The edge of an area's features nearest a point, within twice the snapping tolerance: its ring and place on it. */
      function edgeNear(row, at) {
        const tol = 2 * st.tolerance * handle.map.getView().getResolution();
        let best = null;
        for (const f of featuresOf(row)) {
          const g = f.getGeometry(); const tp = g.getType();
          const rings = tp === 'Polygon' ? g.getCoordinates() : tp === 'MultiPolygon' ? g.getCoordinates().flat() : [];
          for (const ring of rings) { const hit = nearestOnRing(ring, at); if (hit.d <= tol && (!best || hit.d < best.hit.d)) best = { ring, hit }; }
        }
        if (!best) throw new Error(t('plan.edit.edge.err.none'));
        return best;
      }
      /**
       * An edge of an area moved `d` metres (on the ground) square to itself in the plan's grid, outwards from the area when positive: its ends P
       * and Q and where they go, slid along the edges before and after (the moved edge meeting the lines through them).
       * @returns {Promise<{P: number[], Q: number[], nP: number[], nQ: number[]}>} in the map's coordinates
       */
      async function offsetEdge(row, ring, hit, d) {
        const turf = await ensureTurf();
        const n = ring.length - 1;
        const P = ring[hit.i]; const Q = ring[(hit.i + 1) % n];
        const before = ring[(hit.i - 1 + n) % n]; const after = ring[(hit.i + 2) % n];
        const code = api.grid ? api.grid() : 3006;
        const [gP, gQ, gB, gA] = [P, Q, before, after].map((c) => mapToGrid(c, code));
        const len = Math.hypot(gQ[0] - gP[0], gQ[1] - gP[1]);
        if (!len) throw new Error(t('plan.edit.edge.err.none'));
        // `d` is metres on the ground (F536 a): in a plan in SWEREF 99 TM a grid metre is up to 1.7 per mille off, so the distance
        // is scaled by the grid's length of the edge over its length in the local zone for the place (data/measure).
        const ground = measure.measure({ kind: 'line', coords: [handle.toLonLat(P), handle.toLonLat(Q)], planCrs: code });
        if (ground && ground.length > 0) d *= len / ground.length;
        let nrm = [-(gQ[1] - gP[1]) / len, (gQ[0] - gP[0]) / len];
        // Outwards: the side of the edge away from the area.
        const mid = gridToMap([(gP[0] + gQ[0]) / 2 + nrm[0] * 0.01, (gP[1] + gQ[1]) / 2 + nrm[1] * 0.01], code);
        if (turf.booleanPointInPolygon(turf.point(mid), turf.feature(shapeOf(row)))) nrm = [-nrm[0], -nrm[1]];
        const p2 = [gP[0] + nrm[0] * d, gP[1] + nrm[1] * d]; const q2 = [gQ[0] + nrm[0] * d, gQ[1] + nrm[1] * d];
        // Where the moved edge meets the line through an end and its other neighbour, the end slid along it.
        const meet = (a, b, fallback) => {
          const r = [q2[0] - p2[0], q2[1] - p2[1]]; const s = [b[0] - a[0], b[1] - a[1]];
          const den = r[0] * s[1] - r[1] * s[0];
          if (Math.abs(den) < 1e-9 * len * Math.hypot(s[0], s[1])) return fallback;
          const u = ((a[0] - p2[0]) * s[1] - (a[1] - p2[1]) * s[0]) / den;
          const x = [p2[0] + u * r[0], p2[1] + u * r[1]];
          return Math.hypot(x[0] - fallback[0], x[1] - fallback[1]) > 10 * (Math.abs(d) + len) ? fallback : x;
        };
        return { P, Q, nP: gridToMap(meet(gB, gP, p2), code), nQ: gridToMap(meet(gQ, gA, q2), code) };
      }
      /**
       * The edge of an area nearest a point moved a distance square to it, measured in the plan's grid; its ends slide along the
       * edges before and after, and every vertex of the plan on the edge (the neighbours', the property areas') moves with it.
       * One step of the plan's log. @param {any} row @param {number[]} at the map's coordinates
       */
      async function moveEdgeAt(row, at) {
        const { ring, hit } = edgeNear(row, at);
        const d = await askDistance();
        if (d === null || !handle) return;
        const { P, Q, nP, nQ } = await offsetEdge(row, ring, hit, d);
        // Every vertex of the plan on the old edge to its place on the new one.
        const eps = 1e-3;
        const dx = Q[0] - P[0]; const dy = Q[1] - P[1]; const l2 = dx * dx + dy * dy;
        const changed = [];
        for (const f of handle.areaSource.getFeatures()) {
          const g = f.getGeometry();
          if (!g || !f.get('row')) continue;
          let moved = false;
          const c = mapPoints(g.getCoordinates(), (v) => {
            const t2 = ((v[0] - P[0]) * dx + (v[1] - P[1]) * dy) / l2;
            if (t2 < -1e-9 || t2 > 1 + 1e-9) return v;
            if (Math.hypot(v[0] - (P[0] + t2 * dx), v[1] - (P[1] + t2 * dy)) > eps) return v;
            moved = true;
            return [nP[0] + t2 * (nQ[0] - nP[0]), nP[1] + t2 * (nQ[1] - nP[1])];
          });
          if (moved) { g.setCoordinates(c); changed.push(f); }
        }
        handle.syncAreas();
        await planEdit.applyChanges(ds().id, geometrySteps(changed), provenance());
        st.pending = str(row.objektid);
        ui.toast.show(t('plan.edit.edge.done', { n: new Set(changed.map((f) => f.get('row'))).size }), { kind: 'ok' });
        api.changed();
      }
      /**
       * *Remsa längs gräns* (B-129): a property area along the edge of the area chosen nearest a click, the bar's width into the
       * area, with the bar's property provision (prickmark four metres from the street); its corners on the area's edges go into the
       * area and its neighbours. One step; the area stays chosen for the next edge. @param {any} row @param {number[]} at
       */
      async function stripAt(row, at) {
        const width = numberOf(st.stripWidth);
        if (!Number.isFinite(width) || width <= 0) throw new Error(t('plan.edit.strip.err.width'));
        const entry = entryOf('egenskap', st.provision.egenskap);
        if (!entry) throw new Error(t('plan.edit.strip.err.provision'));
        const { ring, hit } = edgeNear(row, at);
        const { P, Q, nP, nQ } = await offsetEdge(row, ring, hit, -width);
        const turf = await ensureTurf();
        const band = { type: 'Polygon', coordinates: [[P, Q, nQ, nP, P]] };
        const kept = turf.intersect(turf.featureCollection([turf.feature(band), turf.feature(shapeOf(row))]));
        const parts = kept ? polygonsIn(kept.geometry) : [];
        if (!parts.length) throw new Error(t('plan.edit.strip.err.none'));
        const geom = planar().readGeometry(parts.reduce((m, x) => (polygonArea(x) > polygonArea(m) ? x : m)));
        const neighbours = nodeShape([geom], []);
        const made = await planEdit.provisionRow(ds().id, { objekttyp: 'egenskap', geometry: geometryOut(geom), entry });
        await addWith(made, geometrySteps(neighbours));
        st.pending = str(row.objektid);
        ui.toast.show(t('plan.edit.strip.done', { name: inSentence(provisionLabel(entry)), width: st.stripWidth }), { kind: 'ok' });
        api.changed();
      }
      /** A row's own place for its designation ([lon, lat] in `egenskaper.beteckningLage`), or null. */
      function labelPlaceOf(row) {
        let facts = {};
        try { facts = row && row.egenskaper ? JSON.parse(row.egenskaper) : {}; } catch (_e) { facts = {}; }
        const at = facts && facts.beteckningLage;
        return Array.isArray(at) && at.length === 2 && at.every(Number.isFinite) ? at : null;
      }
      /** Whether a row is a detailed plan's area with a designation of its own to place: a use or a property area. */
      const labelled = (row) => !!row && isDp() && isArea(row) && (row.objekttyp === 'anvandning' ? pg.areaRows(view().rows, row) : row.objekttyp === 'egenskap' ? [row] : []).some((r) => str(r.beteckning).trim());
      /** *Beteckningens placering*: the designation where the click is, in the area chosen (B-129). */
      async function placeLabelAt(row, at) {
        const turf = await ensureTurf();
        if (!turf.booleanPointInPolygon(turf.point(at), turf.feature(shapeOf(row)))) throw new Error(t('plan.edit.label.err.outside'));
        const ll = handle.toLonLat(at).map((v) => Math.round(v * 1e8) / 1e8);
        await placeLabel(row, ll);
      }
      /**
       * A designation's place kept with its area, or let go for the map to place (null); for a use area on every use of it, as one
       * step. @param {any} row @param {number[]|null} ll [lon, lat]
       */
      async function placeLabel(row, ll) {
        const rows = row.objekttyp === 'anvandning' ? pg.areaRows(view().rows, row) : [row];
        const steps = rows.map((r) => {
          let facts = {};
          try { facts = r.egenskaper ? JSON.parse(r.egenskaper) : {}; } catch (_e) { facts = {}; }
          if (!facts || typeof facts !== 'object' || Array.isArray(facts)) facts = {};
          if (ll) facts.beteckningLage = ll; else delete facts.beteckningLage;
          return { op: 'plan_area_set', params: { objektid: str(r.objektid), fields: JSON.stringify({ egenskaper: Object.keys(facts).length ? JSON.stringify(facts) : '' }) } };
        });
        await planEdit.applyChanges(ds().id, steps, provenance());
        st.pending = str(row.objektid);
        ui.toast.show(t(ll ? 'plan.edit.label.done' : 'plan.edit.label.auto.done'), { kind: 'ok' });
        api.changed();
      }
      /** The sources a shape can be taken from: the datasets shown over the plan. */
      const layerSources = () => (api.snapSources ? api.snapSources() || [] : []);
      /**
       * *Form från lager* (B-129): the smallest area under a click among the datasets shown over the plan (a property, an older
       * plan's area) as a new object of the layer chosen, cut by the plan's rules as a drawn one. @param {number[]} at
       */
      async function shapeFromLayer(at) {
        const fam = familyOf(st.target);
        if (fam && fam !== 'polygon') throw new Error(t('plan.edit.layer.err.family'));
        const turf = await ensureTurf();
        const found = [];
        for (const s of layerSources()) {
          for (const f of s.getFeaturesAtCoordinate(at)) {
            const g = f.getGeometry(); const tp = g ? g.getType() : '';
            if (tp !== 'Polygon' && tp !== 'MultiPolygon') continue;
            const parts = polygonsIn(planar().writeGeometryObject(g)).filter((x) => turf.booleanPointInPolygon(turf.point(at), turf.feature(x)));
            for (const x of parts) found.push(x);
          }
        }
        if (!found.length) throw new Error(t('plan.edit.layer.err.none'));
        const shape = found.reduce((m, x) => (polygonArea(x) < polygonArea(m) ? x : m));
        await place(planar().readGeometry(shape));
      }
      /** Whether the area chosen has holes, for *Ta bort hål*. @param {any} row */
      function holesIn(row) {
        if (!row || !handle || !isArea(row) || !featuresOf(row).some((f) => f.getGeometry())) return false;
        return polygonsIn(shapeOf(row)).some((x) => x.coordinates.length > 1);
      }
      /** *Ta bort hål*: the area chosen without its holes, one step (B-129). @param {any} row */
      async function removeHoles(row) {
        const outer = polygonsIn(shapeOf(row)).map((x) => [x.coordinates[0]]);
        const g = planar().readGeometry(outer.length === 1 ? { type: 'Polygon', coordinates: outer[0] } : { type: 'MultiPolygon', coordinates: outer });
        await planEdit.setGeometry(ds().id, str(row.objektid), geometryOut(g));
        st.pending = str(row.objektid);
        ui.toast.show(t('plan.edit.holes.done'), { kind: 'ok' });
        api.changed();
      }
      /** *Slå ihop*: the areas chosen as one, the first's; they must share a border. */
      async function join() {
        const rows = picked().filter(isArea);
        if (rows.length < 2 || !handle) return;
        const turf = await ensureTurf();
        const joined = turf.union(turf.featureCollection(rows.map((r) => turf.feature(shapeOf(r)))));
        if (!joined || joined.geometry.type !== 'Polygon') throw new Error(t('plan.edit.join.err.apart'));
        const id = ds().id;
        await planEdit.applyChanges(id, await planEdit.joinSteps(id, rows.map((r) => str(r.objektid)), kept(joined.geometry)), provenance());
        st.pending = str(rows[0].objektid);
        api.pick([]);
        ui.toast.show(t('plan.edit.join.done', { n: rows.length }), { kind: 'ok' });
        api.changed();
      }
      /** *Fyll en lucka*: the next click on the map, in a part of the plan area with no use, makes that part a use. */
      async function startFilling() {
        if (!handle) throw new Error(t('plan.edit.err.library'));
        await ensureTurf();
        stopDrawing(); dropShape();
        if (api.beforeTool) api.beforeTool();
        st.filling = true;
        handle.setInteractive(false);
        handle.el.setAttribute('data-plan-filling', '');
        // The point is read before the bar changes under the map (LD-164).
        const key = handle.map.once('click', (e) => { const at = e.coordinate.slice(); stopFilling(); fillAt(at).catch(failed); });
        st.fillKey = key;
        fillBar();
      }
      function stopFilling() {
        if (!st.filling) return;
        if (handle && st.fillKey) handle.ol.Observable.unByKey(st.fillKey);
        st.filling = false; st.fillKey = null;
        if (handle) { handle.el.removeAttribute('data-plan-filling'); if (!st.drawing && !st.shape) handle.setInteractive(true); }
        fillBar();
      }
      /** The gap in the plan area under a point of the map, made a use with the provision chosen. @param {number[]} at */
      async function fillAt(at) {
        const turf = await ensureTurf();
        const rows = view().rows;
        const boundary = rows.find((r) => r.objekttyp === 'planomrade');
        if (!boundary || !handle) throw new Error(t('plan.edit.fill.err.boundary'));
        const uses = rows.filter((r) => r.objekttyp === 'anvandning' && isArea(r));
        const whole = turf.feature(shapeOf(boundary));
        // The difference needs two shapes: in a plan without a use the whole of it is the gap.
        const left = uses.length ? turf.difference(turf.featureCollection([whole].concat(uses.map((r) => turf.feature(shapeOf(r)))))) : whole;
        const gap = left ? polygonsIn(left.geometry).find((p) => turf.booleanPointInPolygon(turf.point(at), turf.feature(p))) : null;
        if (!gap) throw new Error(t('plan.edit.fill.err.none'));
        await createProvision(kept(gap), []);
        ui.toast.show(t('plan.edit.fill.done'), { kind: 'ok' });
      }

      // ---- Fler verktyg (PLAN 30 b, F537 b, UL-104) ----------------------------------------------------------------
      /** The plan's system, for data/plan-shapes and data/measure. */
      const planCrs = () => (api.grid ? api.grid() : 3006);
      /** GeoJSON in longitude and latitude as a geometry of the map. @param {any} gj */
      const geometryIn = (gj) => new handle.ol.format.GeoJSON().readGeometry(gj, { dataProjection: 'EPSG:4326', featureProjection: handle.proj });
      const typeOf = (r) => str(r && (r.geometrityp || ((geo.parseGeometry(r.geometri) || {}).type))) || '';
      const isLine = (r) => !!r && /LineString$/.test(typeOf(r));
      /** Metres on the ground that one pixel of the map covers where the shape is. @param {number[]} c map coordinates */
      function pixelGround(c) {
        const px = handle.map.getView().getResolution() || 1;
        const r = measure.measure({ kind: 'line', coords: [handle.toLonLat(c), handle.toLonLat([c[0] + px, c[1]])], planCrs: planCrs() });
        return r && r.length > 0 ? r.length : px;
      }
      /**
       * A shape drawn with *Rita cirkel* or *Rita på frihand* made what is kept: the circle a polygon with its radius on the ground,
       * and a freehand shape without the vertices closer than half a pixel to it. @param {any} geom @param {string} shape
       */
      function drawnShape(geom, shape) {
        if (geom.getType() === 'Circle') {
          const c = geom.getCenter();
          const r = measure.measure({ kind: 'line', coords: [handle.toLonLat(c), handle.toLonLat([c[0] + geom.getRadius(), c[1]])], planCrs: planCrs() });
          return geometryIn(shapes.circle(handle.toLonLat(c), r ? r.length : 0, planCrs()));
        }
        if (shape === 'freehand') return geometryIn(shapes.simplify(geometryOut(geom), pixelGround(geom.getFirstCoordinate()) / 2, planCrs()).geometry);
        return geom;
      }
      /**
       * A dialog asking for numbers, each field a number in its own unit; the values by key, or null when cancelled.
       * @param {string} key the dialog's keys' stem ('plan.edit.more.rotate': .title, .ok) @param {Array<{key: string, label: string, help?: string, value?: string, check?: (v: number) => boolean}>} fields
       * @returns {Promise<Record<string, number>|null>}
       */
      async function askNumbers(key, fields) {
        const inputs = fields.map((f) => {
          const el = /** @type {any} */ (h('dm-input', { label: t(f.label), help: f.help ? t(f.help) : null, inputmode: 'decimal', 'data-plan-more-input': f.key }));
          if (f.value !== undefined) el.value = f.value;
          return el;
        });
        let done = null;
        const ok = () => {
          const out = {};
          for (let i = 0; i < fields.length; i++) {
            const v = numberOf(inputs[i].value);
            if (!Number.isFinite(v) || (fields[i].check && !fields[i].check(v))) { inputs[i].error = t('plan.edit.more.err.number'); inputs[i].focus(); inputs[i].select(); return; }
            inputs[i].error = ''; out[fields[i].key] = v;
          }
          if (done) done(out);
        };
        for (const el of inputs) el.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ok(); } });
        const v = await ui.dialog.open({
          title: t(key + '.title'), help: 'planer#så-börjar-du-rita-en-plan',
          body: (finish) => { done = finish; setTimeout(() => { inputs[0].focus(); inputs[0].select(); }, 0); return h('div', { class: 'dm-stack', 'data-plan-more-dialog': key.split('.').pop() }, ...inputs); },
          actions: [{ label: t('common.cancel'), value: null }, { title: t('tip.plan.do'), label: t(key + '.ok'), variant: 'primary', attrs: { 'data-plan-more-ok': '' }, check: () => { ok(); return false; } }],
        });
        // The plan may have been drawn again while the dialog was open: what follows reads the map's shapes.
        await whenDrawn(async () => {})();
        return v && typeof v === 'object' ? v : null;
      }
      /** Shapes kept for objects, as one step of the plan's log. @param {Array<{row: any, geometry: any}>} list @param {string} done the toast */
      async function keepShapes(list, done) {
        const steps = list.map(({ row, geometry }) => ({ op: 'plan_area_geometry', params: { objektid: str(row.objektid), geometri: JSON.stringify(planEdit.checkGeometry(geometry)) } }));
        if (steps.length === 1) await planEdit.setGeometry(ds().id, steps[0].params.objektid, JSON.parse(steps[0].params.geometri));
        else await planEdit.applyChanges(ds().id, steps, provenance());
        st.pending = str(list[0].row.objektid);
        ui.toast.show(done, { kind: 'ok' });
        api.changed();
      }
      /** The menu *Fler verktyg* at its button in the bar: what can be done now with what is chosen. */
      function openMore() {
        if (!st.editing || !available() || !handle) return;
        const p = picked(); const one = single(); const fam = familyOf(st.target); const b = busy();
        const shaped = p.length > 0 && p.every((r) => r.geometri);
        const multi = !!one && /^Multi/.test(typeOf(one));
        const families = new Set(p.map((r) => (isArea(r) ? 'polygon' : isLine(r) ? 'line' : 'point')));
        const item = (id, icon, can, fn) => ({ id, icon, label: t('plan.edit.more.' + id), disabled: b || !can, onSelect: whenDrawn(guard(fn)) });
        const draw = (shape, family) => async () => startDraw(family, null, shape);
        const items = [
          item('box', 'square', !fam || fam === 'polygon', draw('box', 'polygon')),
          item('circle', 'circle-dot', !fam || fam === 'polygon', draw('circle', 'polygon')),
          item('freehand', 'pencil', !fam || fam !== 'point', draw('freehand', fam === 'line' ? 'line' : 'polygon')),
          item('zone', 'scan-line', !!one && !!one.geometri && (!fam || fam === 'polygon'), () => zoneAround(one)),
          { separator: true, label: '' },
          item('rotate', 'rotate-cw', shaped, () => rotateChosen(p)),
          item('moveBy', 'move', shaped, () => moveChosen(p)),
          item('copy', 'copy', shaped && p.every((r) => !(isDp() && r.objekttyp === 'planomrade')), () => copyChosen(p)),
          item('simplify', 'spline', !!one && (isArea(one) || isLine(one)), () => simplifyChosen(one)),
          item('vertexBox', 'square-dashed', !!one && !!one.geometri, async () => startPick('vertexBox')),
          item('explode', 'scissors', multi, () => explodeChosen(one)),
          item('merge', 'combine', p.length > 1 && shaped && families.size === 1, () => mergeChosen(p)),
          { separator: true, label: '' },
          item('reverse', 'arrow-right-left', isLine(one), () => keepShapes([{ row: one, geometry: shapes.reverse(rowGeometry(one)) }], t('plan.edit.more.reverse.done'))),
          item('offset', 'move-horizontal', isLine(one) && typeOf(one) === 'LineString', () => offsetChosen(one)),
          item('extendStart', 'chevron-left', isLine(one) && typeOf(one) === 'LineString', () => extendChosen(one, 'start')),
          item('extendEnd', 'chevron-right', isLine(one) && typeOf(one) === 'LineString', () => extendChosen(one, 'end')),
          item('splitLine', 'scissors', isLine(one) && typeOf(one) === 'LineString', async () => startPick('splitLine')),
          item('joinLines', 'combine', p.length === 2 && p.every((r) => typeOf(r) === 'LineString'), () => joinLinesChosen(p)),
        ];
        const anchor = document.querySelector('dm-view-bar [data-view-tool="more"]') || document.querySelector('dm-view-bar [data-view-tool="editMenu"]') || undefined;
        menu.open({ items, anchor, label: t('plan.edit.more') });
      }
      /** The middle of the objects' extent, in longitude and latitude: what *Rotera* turns them round. @param {any[]} rows */
      function middleOf(rows) {
        const ext = handle.ol.extent.createEmpty();
        for (const r of rows) for (const f of featuresOf(r)) handle.ol.extent.extend(ext, f.getGeometry().getExtent());
        return handle.toLonLat(handle.ol.extent.getCenter(ext));
      }
      /** *Rotera*: the objects chosen turned a number of degrees clockwise round the middle of them all. @param {any[]} rows */
      async function rotateChosen(rows) {
        const v = await askNumbers('plan.edit.more.rotate', [{ key: 'degrees', label: 'plan.edit.more.rotate.degrees', help: 'plan.edit.more.rotate.help', check: (x) => x !== 0 }]);
        if (!v) return;
        const at = middleOf(rows);
        await keepShapes(rows.map((row) => ({ row, geometry: shapes.rotate(rowGeometry(row), v.degrees, planCrs(), at) })), t('plan.edit.more.rotate.done', { n: rows.length }));
      }
      /** *Flytta en sträcka*: the objects chosen moved metres east and north in the plan's grid. @param {any[]} rows */
      async function moveChosen(rows) {
        const v = await askNumbers('plan.edit.more.moveBy', [{ key: 'east', label: 'plan.edit.more.east', value: '0' }, { key: 'north', label: 'plan.edit.more.north', value: '0' }]);
        if (!v || (!v.east && !v.north)) return;
        await keepShapes(rows.map((row) => ({ row, geometry: shapes.translate(rowGeometry(row), v.east, v.north, planCrs()) })), t('plan.edit.more.moveBy.done', { n: rows.length }));
      }
      /**
       * *Kopiera*: each object chosen once more, with its provision or content and its links, moved metres east and north; as one
       * step, the copies chosen after. A copy in place lies on its original until it is moved. @param {any[]} rows
       */
      async function copyChosen(rows) {
        const v = await askNumbers('plan.edit.more.copy', [{ key: 'east', label: 'plan.edit.more.east', value: '0' }, { key: 'north', label: 'plan.edit.more.north', value: '0' }]);
        if (!v) return;
        const id = ds().id; const steps = []; const ids = [];
        for (const row of rows) {
          const g = rowGeometry(row);
          const made = await planEdit.partSteps(id, str(row.objektid), [g, shapes.translate(g, v.east, v.north, planCrs())]);
          steps.push(...made.steps.slice(1)); ids.push(made.ids[1]);
        }
        await planEdit.applyChanges(id, steps, provenance());
        st.pending = ids[0];
        ui.toast.show(t('plan.edit.more.copy.done', { n: rows.length }), { kind: 'ok' });
        api.changed();
      }
      /** The vertices of the plan's other objects near a row, in longitude and latitude: those *Förenkla* keeps. @param {any} row */
      function othersVertices(row) {
        const own = new Set(featuresOf(row));
        const ext = handle.ol.extent.createEmpty();
        for (const f of own) handle.ol.extent.extend(ext, f.getGeometry().getExtent());
        const out = [];
        for (const f of handle.areaSource.getFeaturesInExtent(handle.ol.extent.buffer(ext, 1))) {
          if (own.has(f) || !f.getGeometry()) continue;
          const c = geometryOut(f.getGeometry()).coordinates;
          const walk = (x) => { if (typeof x[0] === 'number') out.push(x); else x.forEach(walk); };
          walk(c);
        }
        return out;
      }
      /** *Förenkla*: an area or a line with fewer vertices, none moving more than the tolerance; those shared with neighbours stay. @param {any} row */
      async function simplifyChosen(row) {
        const v = await askNumbers('plan.edit.more.simplify', [{ key: 'tolerance', label: 'plan.edit.more.simplify.tolerance', help: 'plan.edit.more.simplify.help', value: '0,5', check: (x) => x > 0 }]);
        if (!v) return;
        const r = shapes.simplify(rowGeometry(row), v.tolerance, planCrs(), othersVertices(row));
        if (r.after === r.before) { ui.toast.show(t('plan.edit.more.simplify.none'), { kind: 'info' }); return; }
        await keepShapes([{ row, geometry: r.geometry }], t('plan.edit.more.simplify.done', { before: r.before, after: r.after }));
      }
      /** *Zon runt objekt*: an area a distance round the object chosen, made in what is drawn now (a comprehensive plan's theme or layer, a detailed plan's provision). @param {any} row */
      async function zoneAround(row) {
        const v = await askNumbers('plan.edit.more.zone', [{ key: 'distance', label: 'plan.edit.more.zone.distance', help: 'plan.edit.more.zone.help', check: (x) => x > 0 }]);
        if (!v) return;
        const turf = await ensureTurf();
        const z = turf.buffer(turf.feature(rowGeometry(row)), v.distance, { units: 'meters', steps: 16 });
        if (!z || !z.geometry) throw new Error(t('plan.edit.more.zone.err'));
        await place(geometryIn(z.geometry));
      }
      /** *Dela upp i delar*: each part of a multi-part object an object of its own, as one step. @param {any} row */
      async function explodeChosen(row) {
        const list = shapes.parts(rowGeometry(row));
        const made = await planEdit.partSteps(ds().id, str(row.objektid), list);
        await planEdit.applyChanges(ds().id, made.steps, provenance());
        st.pending = str(row.objektid);
        ui.toast.show(t('plan.edit.more.explode.done', { n: list.length }), { kind: 'ok' });
        api.changed();
      }
      /** *Slå ihop till flera delar*: objects of one kind as one object of several parts, the first's (data/plan-edit joinSteps). @param {any[]} rows */
      async function mergeChosen(rows) {
        const id = ds().id;
        const g = shapes.merge(rows.map(rowGeometry));
        await planEdit.applyChanges(id, await planEdit.joinSteps(id, rows.map((r) => str(r.objektid)), g), provenance());
        st.pending = str(rows[0].objektid);
        api.pick([]);
        ui.toast.show(t('plan.edit.more.merge.done', { n: rows.length }), { kind: 'ok' });
        api.changed();
      }
      /** *Förskjut linje*: a line moved square to itself, to the left of its direction when the distance is positive. @param {any} row */
      async function offsetChosen(row) {
        const v = await askNumbers('plan.edit.more.offset', [{ key: 'distance', label: 'plan.edit.more.offset.distance', help: 'plan.edit.more.offset.help', check: (x) => x !== 0 }]);
        if (!v) return;
        await keepShapes([{ row, geometry: { type: 'LineString', coordinates: shapes.offsetLine(rowGeometry(row).coordinates, v.distance, planCrs()) } }], t('plan.edit.more.offset.done'));
      }
      /** *Förläng eller förkorta*: a line longer at one end (a positive distance) or shorter (a negative one). @param {any} row @param {'start'|'end'} end */
      async function extendChosen(row, end) {
        const v = await askNumbers('plan.edit.more.extend', [{ key: 'distance', label: 'plan.edit.more.extend.distance', help: 'plan.edit.more.extend.help', check: (x) => x !== 0 }]);
        if (!v) return;
        let line;
        try { line = shapes.extendLine(rowGeometry(row).coordinates, end, v.distance, planCrs()); } catch (_e) { throw new Error(t('plan.edit.more.extend.err')); }
        await keepShapes([{ row, geometry: { type: 'LineString', coordinates: line } }], t('plan.edit.more.extend.done'));
      }
      /** *Dela linje*: the line chosen cut in two where the map is clicked, the second part an object of its own. @param {any} row @param {number[]} at */
      async function splitLineAt(row, at) {
        const halves = shapes.splitLine(rowGeometry(row).coordinates, handle.toLonLat(at), planCrs());
        if (!halves) throw new Error(t('plan.edit.more.splitLine.err'));
        const made = await planEdit.partSteps(ds().id, str(row.objektid), halves.map((c) => ({ type: 'LineString', coordinates: c })));
        await planEdit.applyChanges(ds().id, made.steps, provenance());
        st.pending = str(row.objektid);
        ui.toast.show(t('plan.edit.more.splitLine.done'), { kind: 'ok' });
        api.changed();
      }
      /** *Slå ihop linjer*: two lines that meet at an end as one, the first's. @param {any[]} rows */
      async function joinLinesChosen(rows) {
        const line = shapes.joinLines(rowGeometry(rows[0]).coordinates, rowGeometry(rows[1]).coordinates, planCrs());
        if (!line) throw new Error(t('plan.edit.more.joinLines.err'));
        const id = ds().id;
        await planEdit.applyChanges(id, await planEdit.joinSteps(id, rows.map((r) => str(r.objektid)), { type: 'LineString', coordinates: line }), provenance());
        st.pending = str(rows[0].objektid);
        api.pick([]);
        ui.toast.show(t('plan.edit.more.joinLines.done'), { kind: 'ok' });
        api.changed();
      }
      /**
       * *Flytta hörn i en rektangel*: a rectangle dragged over the object chosen takes its vertices in it, which then move metres
       * east and north; every vertex of the plan in the same place moves with them, so that neighbours stay joined. One step.
       */
      function armVertexBox() {
        const ol = handle.ol;
        vertexBox = new ol.interaction.DragBox({ condition: ol.events.condition.always });
        vertexBox.on('boxend', () => { const ext = vertexBox.getGeometry().getExtent(); const row = single(); stopPick(); if (row) moveVerticesIn(row, ext).catch(failed); });
        handle.map.addInteraction(vertexBox);
      }
      /** @param {any} row @param {number[]} ext the rectangle, in the map's coordinates */
      async function moveVerticesIn(row, ext) {
        const ol = handle.ol;
        const keys = new Set();
        const key = (c) => c[0].toFixed(6) + ',' + c[1].toFixed(6);
        for (const f of featuresOf(row)) mapPoints(f.getGeometry().getCoordinates(), (c) => { if (ol.extent.containsCoordinate(ext, c)) keys.add(key(c)); return c; });
        if (!keys.size) throw new Error(t('plan.edit.more.vertexBox.none'));
        const v = await askNumbers('plan.edit.more.vertexBox', [{ key: 'east', label: 'plan.edit.more.east', value: '0' }, { key: 'north', label: 'plan.edit.more.north', value: '0' }]);
        if (!v || (!v.east && !v.north)) return;
        const moved = new Map();
        const to = (c) => {
          const k = key(c);
          if (!keys.has(k)) return c;
          if (!moved.has(k)) moved.set(k, handle.toMap(shapes.translate({ type: 'Point', coordinates: handle.toLonLat(c) }, v.east, v.north, planCrs()).coordinates));
          return moved.get(k).slice();
        };
        const changed = [];
        for (const f of handle.areaSource.getFeatures()) {
          const g = f.getGeometry();
          if (!g || !f.get('row')) continue;
          let any = false;
          const c = mapPoints(g.getCoordinates(), (p) => { const q = to(p); if (q !== p) any = true; return q; });
          if (any) { g.setCoordinates(c); changed.push(f); }
        }
        handle.syncAreas();
        await planEdit.applyChanges(ds().id, geometrySteps(changed), provenance());
        st.pending = str(row.objektid);
        ui.toast.show(t('plan.edit.more.vertexBox.done', { n: keys.size }), { kind: 'ok' });
        api.changed();
      }

      // ---- an area's shape ----------------------------------------------------------------------------------
      /**
       * Edit an area's shape on the map: its vertices with Modify over the whole plan, so that a vertex the area shares with its
       * neighbours moves in all of them (and a vertex put on a shared edge goes into both; Alt and a click removes one), with Snap;
       * or the objects chosen moved with Translate. *Spara formen* keeps every object that changed as one step of the plan's log.
       * @param {any[]} rows the object whose vertices are edited, or those moved @param {'vertices'|'move'} mode
       */
      function editShape(rows, mode) {
        if (!handle) throw new Error(t('plan.edit.err.library'));
        stopDrawing(); stopFilling();
        if (api.beforeTool) api.beforeTool();
        st.shape = { objektid: idOf(rows[0].objektid), objektids: rows.map((r) => idOf(r.objektid)), mode, changed: new Set() };
        setupShape();
        fillBar();
        api.inspector();
      }
      function setupShape() {
        removeShape();
        const rows = st.shape ? st.shape.objektids.map(rowOf).filter(Boolean) : [];
        const feats = handle ? rows.flatMap((r) => featuresOf(r)) : [];
        if (!handle || !feats.length) { st.shape = null; return; }
        const ol = handle.ol;
        const add = (x) => { handle.map.addInteraction(x); shaping.push(x); };
        if (st.shape.mode === 'move') {
          const tr = new ol.interaction.Translate({ features: new ol.Collection(feats) });
          tr.on('translateend', () => { if (!st.shape) return; for (const r of rows) st.shape.changed.add(r); for (const f of nodeShape(feats.map((x) => x.getGeometry()), feats)) if (f.get('row')) st.shape.changed.add(f.get('row')); handle.syncAreas(); });
          add(tr);
        } else {
          const mod = new ol.interaction.Modify({ source: handle.areaSource, deleteCondition: olMod.dropsCorner(ol) });
          mod.on('modifyend', (e) => {
            if (!st.shape) return;
            const moved = e.features.getArray();
            for (const f of moved) if (f.get('row')) st.shape.changed.add(f.get('row'));
            // A vertex dropped on a neighbour's edge goes into the neighbour, so that the next drag moves both.
            for (const f of nodeShape(moved.map((x) => x.getGeometry()), moved)) if (f.get('row')) st.shape.changed.add(f.get('row'));
            handle.syncAreas();
          });
          add(mod);
          for (const snap of snapsFor()) add(snap);
          corners = olMod.cornerMarks(ol, feats, accent(ol)); corners.setZIndex(handle.nextZ()); handle.map.addLayer(corners);
        }
        handle.setInteractive(false);
        handle.highlight(rows);
        handle.el.setAttribute('data-plan-edit-shape', st.shape.mode);
      }
      function removeShape() {
        if (handle) for (const x of shaping) handle.map.removeInteraction(x);
        if (handle && corners) handle.map.removeLayer(corners);
        corners = null;
        shaping = [];
        if (handle) handle.el.removeAttribute('data-plan-edit-shape');
      }
      /** Stop editing a shape without keeping it: the map is drawn again from the plan (Modify may have moved neighbours too). */
      function dropShape() { removeShape(); st.shape = null; if (handle) handle.setInteractive(true); }
      /** A row's geometry as the map has it now, all its parts together. */
      function rowGeometry(row) {
        // A row chosen before the plan was drawn again is found by its id: the menu may be open while the map is redrawn, and
        // a row the map has not drawn yet (it is drawn again after a step) has its stored shape.
        const fresh = rowOf(str(row.objektid)) || row;
        const own = featuresOf(row);
        return own.length ? combine(own.map((f) => geometryOut(f.getGeometry()))) : geo.parseGeometry(fresh.geometri) || undefined;
      }
      async function saveShape() {
        if (!st.shape || !handle) return;
        const own = st.shape.objektids.map(rowOf).filter(Boolean);
        const rows = st.shape.changed.size ? Array.from(st.shape.changed) : own;
        const steps = rows.map((r) => ({ op: 'plan_area_geometry', params: { objektid: str(r.objektid), geometri: JSON.stringify(rowGeometry(r)) } }));
        dropShape();
        if (steps.length === 1) await planEdit.setGeometry(ds().id, steps[0].params.objektid, JSON.parse(steps[0].params.geometri));
        else if (steps.length) await planEdit.applyChanges(ds().id, steps, { tool: 'plan-edit', at: new Date().toISOString() });
        ui.toast.show(t('plan.edit.shape.saved'), { kind: 'ok' });
        api.changed();
      }

      // ---- the inspector ----------------------------------------------------------------------------------------
      /** The areas chosen, in edit mode: *Koppla till ställningstagande*; null outside edit mode, with none chosen or in a detailed plan. */
      function selection() {
        const n = pickedIds().length;
        if (!st.editing || !available() || !n) return null;
        const same = n > 1 ? sameProvision() : null;
        if (isDp()) return same;
        return h('div', { class: 'dm-stack-sm' }, same, h('div', { class: 'dm-row-wrap', 'data-plan-edit-selection': String(n) },
          basic.button({ label: t('plan.edit.link'), icon: 'link', size: 'sm', title: t('plan.edit.link.hint'), 'data-plan-link': '', onClick: guard(linkDialog) }),
          basic.button({ label: t('planorder.touch'), icon: 'shapes', size: 'sm', title: t('planorder.touch.hint'), 'data-plan-touch': '', onClick: guard(touchDialog) })));
      }
      /** *Berör annat innehåll* (P-1268): which other content the areas chosen concern, those that share their place first. */
      async function touchDialog() {
        const turf = await ensureTurf(); const rows = picked();
        const own = rows.map((r) => geo.parseGeometry(r.geometri)).filter(Boolean).map((g) => turf.feature(g));
        const near = (r) => { const g = geo.parseGeometry(r.geometri); try { return !!g && own.some((s) => turf.booleanIntersects(s, turf.feature(g))); } catch (_err) { return false; } };
        const steps = await D.require('ui/bearbeta/plan-order-view').touch(ui, { rows, all: view().rows, near });
        if (steps) await change(steps, t('planorder.touch.done', { n: steps.length }));
      }
      /** Edits made in the inspector's other sections, as one step of the plan's log. @param {any[]} steps @param {string} said */
      async function change(steps, said) {
        if (steps.length) { await planEdit.applyChanges(ds().id, steps, provenance()); ui.toast.show(said, { kind: 'ok' }); }
        api.changed();
      }
      /**
       * *Samma bestämmelse på flera* (B-129): with several of one kind chosen (a detailed plan's uses or property areas, a
       * comprehensive plan's areas of one theme), the provision or the content type to give them all, as one step.
       * @returns {HTMLElement|null}
       */
      function sameProvision() {
        const rows = picked();
        const id = ds().id;
        const apply = async (fieldsOf, name) => {
          const steps = rows.map((r) => ({ op: 'plan_area_set', params: { objektid: str(r.objektid), fields: JSON.stringify(fieldsOf(r)) } }));
          await planEdit.applyChanges(id, steps, provenance());
          ui.toast.show(t('plan.edit.same.done', { n: rows.length, name }), { kind: 'ok' });
          api.changed();
        };
        const box = (fields, save) => h('div', { class: 'dm-stack-sm', 'data-plan-same-provision': String(rows.length) }, h('h4', { text: t('plan.edit.same.title', { n: rows.length }) }), ...fields, h('div', { class: 'dm-row-wrap' }, save));
        if (isDp()) {
          const typ = str(rows[0].objekttyp);
          if (!(typ in st.common) || !rows.every((r) => str(r.objekttyp) === typ)) return null;
          const sel = /** @type {any} */ (h('dm-select', { label: t('plan.edit.same.provision'), 'data-plan-same-provision-choice': '' }));
          const vars = h('div', { class: 'dm-stack-sm' });
          const draw = () => {
            const entry = entryOf(typ, sel.value);
            replace(vars, ...(entry ? planEdit.variablesOf(entry.formulering) : []).map((v) => /** @type {any} */ (h('dm-input', { label: planEdit.variableLabel(entry.formulering, v), help: t('plan.dp.variable.' + (v.type === 'decimaltal' ? 'number' : 'text')), 'data-plan-same-variable': v.name }))));
          };
          sel.options = provisionOptions(typ, null);
          sel.value = st.provision[typ] || (sel.options[0] || { value: '' }).value;
          sel.addEventListener('change', draw);
          draw();
          const search = basic.button({ label: t('plan.dp.search'), icon: 'search', size: 'sm', title: t('plan.dp.search.hint'), onClick: guard(async () => { const e = await searchDialog(typ); if (e) { sel.options = provisionOptions(typ, null); sel.value = e.uuid; draw(); } }) });
          const save = basic.button({ label: t('plan.edit.same.save'), icon: 'list-checks', variant: 'primary', size: 'sm', title: t('plan.edit.same.hint'), 'data-plan-same-provision-save': '', onClick: guard(async () => {
            const entry = entryOf(typ, sel.value);
            if (!entry) return;
            const given = {};
            if (!valuesOk(planEdit.variablesOf(entry.formulering), Array.from(vars.children))) return;
            for (const el of Array.from(vars.children)) given[el.getAttribute('data-plan-same-variable')] = /** @type {any} */ (el).value;
            await apply((r) => { let facts = {}; try { facts = r.egenskaper ? JSON.parse(r.egenskaper) : {}; } catch (_e) { facts = {}; } return planEdit.provisionFields(entry, given, facts); }, provisionLabel(entry));
          }) });
          return box([h('div', { class: 'dm-row-end' }, sel, search), vars], save);
        }
        const tema = str(rows[0].tema);
        if (!tema || !rows.every((r) => str(r.tema) === tema)) return null;
        const values = ((st.catalogue && st.catalogue.get(tema)) || []).slice();
        for (const r of rows) if (r.innehallstyp && !values.includes(r.innehallstyp)) values.push(r.innehallstyp);
        const sel = /** @type {any} */ (h('dm-select', { label: t('plan.field.innehallstyp'), 'data-plan-same-provision-choice': '' }));
        sel.options = values.map((v) => ({ value: v, label: v }));
        sel.value = rows[0].innehallstyp || values[0] || '';
        const save = basic.button({ label: t('plan.edit.same.save'), icon: 'list-checks', variant: 'primary', size: 'sm', title: t('plan.edit.same.hint'), 'data-plan-same-provision-save': '', onClick: guard(async () => {
          if (sel.value) await apply(() => ({ innehallstyp: sel.value }), sel.value);
        }) });
        return box([sel], save);
      }
      /**
       * The chosen area's attributes to change (its shape, place and removal are the tools under the map); null outside edit mode
       * (the view then shows its facts as before). @param {any} row
       */
      function inspector(row) {
        if (!st.editing || !row || !available()) return null;
        if (isDp()) return provisionInspector(row);
        const id = ds().id;
        const objektid = str(row.objektid).trim();
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = [{ label: t('plan.field.tema'), value: planLayers.themeLabel(row.tema) }, row.lager ? { label: t('plan.edit.layer'), value: row.lager } : null, { label: t('plan.field.identitet'), value: objektid }].filter(Boolean);
        const values = ((st.catalogue && st.catalogue.get(str(row.tema))) || []).slice();
        if (row.innehallstyp && !values.includes(row.innehallstyp)) values.unshift(row.innehallstyp);
        // The group (its theme), which moves the area to that group's level on the map (B-128).
        const own = opSymbols.groupOf(row);
        const groupSel = planEdit.NO_GROUP.has(own) ? null : /** @type {any} */ (h('dm-select', { label: t('plan.kind.group'), help: t('plan.kind.group.help'), 'data-plan-area-group': '' }));
        if (groupSel) {
          groupSel.options = groupOptions();
          groupSel.value = own;
          groupSel.addEventListener('change', () => { if (groupSel.value && groupSel.value !== own) guard(() => changeKind(row, groupSel.value, { ask: false }))(); });
        }
        const typeSel = /** @type {any} */ (h('dm-select', { label: t('plan.field.innehallstyp'), 'data-plan-area-type': '' }));
        typeSel.options = values.map((v) => ({ value: v, label: v }));
        typeSel.value = row.innehallstyp || '';
        const other = /** @type {any} */ (h('dm-input', { label: t('plan.edit.type.other'), 'data-plan-area-type-other': '' }));
        const name = /** @type {any} */ (h('dm-input', { label: t('common.name'), 'data-plan-area-name': '' }));
        name.value = row.namn || '';
        const prec = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '3', label: t('plan.field.precisering'), 'data-plan-area-precision': '' }));
        prec.value = row.precisering || '';
        const order = /** @type {any} */ (h('dm-input', { label: t('plan.prop.utbyggnadsordning'), help: t('planorder.field.help'), 'data-plan-area-order': '' }));
        order.value = row.utbyggnadsordning || '';
        const asked = D.require('ui/bearbeta/plan-op-facts').areaFields(row, view().info);
        const save = basic.button({ label: t('common.save'), icon: 'save', variant: 'primary', size: 'sm', title: t('plan.edit.area.save.hint'), 'data-plan-area-save': '', onClick: guard(async () => {
          await planEdit.editArea(id, objektid, Object.assign({ innehallstyp: str(other.value).trim() || typeSel.value, namn: name.value, precisering: prec.value }, str(order.value).trim() === str(row.utbyggnadsordning).trim() ? {} : { utbyggnadsordning: str(order.value).trim() }, asked.changed()));
          ui.toast.show(t('plan.edit.area.saved'), { kind: 'ok' });
          api.changed();
        }) });
        const form = h('div', { class: 'dm-stack-sm', 'data-plan-area-edit': objektid }, nearNotes(row), kv, groupSel, typeSel,
          h('details', { class: 'dm-more' }, h('summary', { text: t('common.more') }), h('div', { class: 'dm-stack-sm' }, other, order, ...asked.els)),
          name, prec, h('div', { class: 'dm-row-wrap' }, save), cornerTable(row), toolsHint());
        unsaved.form({ datasetId: id, key: 'area:' + objektid, name: row.namn || row.innehallstyp || objektid, el: form, fields: [typeSel, other, name, prec, order, ...asked.els] });
        return form;
      }
      /**
       * What an area of a comprehensive plan leaves almost done against the others of its theme (P-998), with the button that puts it
       * right; a detailed plan's gaps and overlaps have their own (showCoverage). @param {any} row
       */
      function nearNotes(row) {
        if (!handle || st.shape || st.drawing || !isArea(row)) return null;
        const own = featuresOf(row).filter((f) => f.getGeometry()); if (own.length !== 1) return null;
        const { unit, reach } = D.require('ui/bearbeta/layer-draw').nearPlane(handle.ol, handle.map, own[0].getGeometry());
        const list = (view().rows || []).filter((r) => r !== row && str(r.objektid) !== str(row.objektid) && r.tema === row.tema && isArea(r)).map((r) => ({ r, f: featuresOf(r).filter((f) => f.getGeometry() && f.getGeometry().intersectsExtent(reach)) })).filter((x) => x.f.length)
          .map(({ r }) => ({ key: str(r.objektid), name: str(r.namn || r.innehallstyp), geometry: shapeOf(r) }));
        return D.require('ui/bearbeta/near-notes').shapes(D.require('data/near-shapes').find(planar().writeGeometryObject(own[0].getGeometry()), list, { unit }), { scope: ds().id + '|' + str(row.objektid) + '|', again: () => api.changed(),
          save: guard(whenDrawn(async (/** @type {any} */ g) => { await planEdit.setGeometry(ds().id, str(row.objektid), kept(g)); st.pending = str(row.objektid); api.changed(); })) });
      }
      /**
       * *Hörn*: the corners of the object chosen as N and E in the plan's grid, to change by number (B-129); a corner it shares with
       * a neighbour moves in both, and *Spara hörnen* keeps them as one step. Null for a shape with more than CORNER_MAX corners.
       * @param {any} row @returns {HTMLElement|null}
       */
      function cornerTable(row) {
        if (!handle || !row || !row.geometri) return null;
        const feats = featuresOf(row).filter((f) => f.getGeometry());
        if (!feats.length) return null;
        const code = api.grid ? api.grid() : 3006;
        // Each corner once: a ring's closing corner is its first.
        const corners = [];
        feats.forEach((f, fi) => {
          const c = f.getGeometry().getCoordinates();
          const walk = (x, path) => {
            if (typeof x[0] === 'number') { corners.push({ fi, path, at: x }); return; }
            const closed = x.length > 3 && typeof x[0][0] === 'number' && x[0][0] === x[x.length - 1][0] && x[0][1] === x[x.length - 1][1];
            (closed ? x.slice(0, -1) : x).forEach((y, k) => walk(y, path.concat(k)));
          };
          walk(c, []);
        });
        if (corners.length > CORNER_MAX) return h('p', { class: 'dm-help dm-small', 'data-plan-corners-many': '', text: t('plan.edit.corners.many', { n: corners.length }) });
        const inputs = corners.map((k, i) => {
          const [e, n] = mapToGrid(k.at, code);
          const ni = /** @type {any} */ (h('dm-input', { 'aria-label': t('plan.edit.corners.n', { n: i + 1 }), inline: true, inputmode: 'decimal', 'data-plan-corner-n': String(i) }));
          const ei = /** @type {any} */ (h('dm-input', { 'aria-label': t('plan.edit.corners.e', { n: i + 1 }), inline: true, inputmode: 'decimal', 'data-plan-corner-e': String(i) }));
          ni.value = n.toFixed(3); ei.value = e.toFixed(3);
          return { k, ni, ei, n0: ni.value, e0: ei.value };
        });
        const save = basic.button({ label: t('plan.edit.corners.save'), icon: 'save', size: 'sm', title: t('plan.edit.corners.save.hint'), 'data-plan-corners-save': '', onClick: guard(async () => {
          const moves = [];
          for (const x of inputs) {
            if (x.ni.value === x.n0 && x.ei.value === x.e0) continue;
            const n = numberOf(x.ni.value); const e = numberOf(x.ei.value);
            if (!Number.isFinite(n) || !Number.isFinite(e)) throw new Error(t('plan.edit.exact.err.number'));
            moves.push({ from: x.k.at, to: gridToMap([e, n], code) });
          }
          if (!moves.length) return;
          // Every vertex of the plan at a corner moved goes with it: the object's own and its neighbours'.
          const changed = [];
          for (const f of handle.areaSource.getFeatures()) {
            const g = f.getGeometry();
            if (!g || !f.get('row')) continue;
            let moved = false;
            const c = mapPoints(g.getCoordinates(), (v) => { const m = moves.find((x) => Math.hypot(v[0] - x.from[0], v[1] - x.from[1]) < 1e-3); if (!m) return v; moved = true; return m.to; });
            if (moved) { g.setCoordinates(c); changed.push(f); }
          }
          await planEdit.applyChanges(ds().id, geometrySteps(changed), provenance());
          st.pending = str(row.objektid);
          ui.toast.show(t('plan.edit.corners.saved', { n: moves.length }), { kind: 'ok' });
          api.changed();
        }) });
        const head = h('div', { class: 'dm-row dm-small' }, h('span', { text: '' }), h('span', { text: 'N' }), h('span', { text: 'E' }));
        const table = /** @type {HTMLDetailsElement} */ (h('details', { class: 'dm-more', 'data-plan-corners': String(corners.length) }, h('summary', { text: t('plan.edit.corners', { n: corners.length }) }),
          h('p', { class: 'dm-help dm-small', text: t('plan.edit.corners.help', { crs: 'EPSG:' + code }) }), head,
          ...inputs.map((x, i) => h('div', { class: 'dm-row', 'data-plan-corner': String(i) }, h('span', { class: 'dm-small', text: String(i + 1) }), x.ni, x.ei)),
          h('div', { class: 'dm-row-wrap' }, save)));
        unsaved.form({ datasetId: ds().id, key: 'corners:' + str(row.objektid), name: t('plan.edit.corners', { n: corners.length }), el: table });
        if (inputs.some((x) => x.ni.value !== x.n0 || x.ei.value !== x.e0)) table.open = true;
        return table;
      }
      /** Where the shape is changed now: the tools under the map. */
      const toolsHint = () => h('p', { class: 'dm-help dm-small', 'data-plan-tools-hint': '', text: t('plan.edit.tools.hint') });
      /**
       * A detailed plan's area in edit mode: under *Vald användning* (or *Vald bestämmelse*; F516 a) its provision (the catalogue's,
       * chosen as in the bar), the values of the provision's variables, its designation and motive (a provision outside the
       * catalogue: its formulation) and *Spara ändringen*, which changes this provision and adds none; its shape and place.
       * The plan boundary has only its shape: the plan's name and designation are the plan's facts. @param {any} row
       */
      function provisionInspector(row) {
        const id = ds().id;
        const objektid = str(row.objektid).trim();
        const typ = str(row.objekttyp);
        const kv = /** @type {any} */ (h('dm-kv'));
        kv.items = [{ label: t('plan.field.objekttyp'), value: t('plan.type.' + (typ || 'annan')) }, { label: t('plan.field.identitet'), value: objektid }];
        const box = h('div', { class: 'dm-stack-sm', 'data-plan-area-edit': objektid }, kv);
        // A use becomes a property provision or the other way, with a provision of the new type (B-128).
        if (planEdit.KIND_SWAP.has(typ)) {
          const other = typ === 'anvandning' ? 'egenskap' : 'anvandning';
          box.appendChild(h('div', { class: 'dm-row-wrap' }, basic.button({ label: t('plan.kind.to.' + other), icon: 'repeat', size: 'sm', variant: 'ghost', title: t('plan.kind.to.hint'), 'data-plan-area-kind': other, onClick: guard(() => changeKind(row, other)) })));
        }
        if (typ === 'planomrade' || !(typ in st.common)) { box.append(cornerTable(row) || '', toolsHint()); return box; }
        const fields = h('div', { class: 'dm-stack-sm', 'data-plan-area-chosen': objektid });
        // A use area: its uses, the one chosen to change, and *Lägg till användning* last (F516 a).
        if (typ === 'anvandning') box.appendChild(usesBlock(row, fields));
        else box.appendChild(fields);
        if (typ === 'egenskap') box.appendChild(appliesBlock(row));
        const corners = cornerTable(row);
        if (corners) box.appendChild(corners);
        box.appendChild(toolsHint());
        let facts = {};
        try { facts = row.egenskaper ? JSON.parse(row.egenskaper) : {}; } catch (_e) { facts = {}; }
        /** The fields for a provision: `entry` the catalogue's (null outside it); `values` its variables' values. */
        const fill = (entry, values) => {
          const sel = /** @type {any} */ (h('dm-select', { label: t('plan.dp.provision.change'), 'data-plan-area-provision': '' }));
          sel.options = provisionOptions(typ, entry).concat(entry ? [] : [{ value: '', label: t('plan.dp.provision.none') }]);
          sel.value = entry ? entry.uuid : '';
          sel.addEventListener('change', () => fill(entryOf(typ, sel.value) || (entry && entry.uuid === sel.value ? entry : null), {}));
          const search = basic.button({ label: t('plan.dp.search'), icon: 'search', size: 'sm', title: t('plan.dp.search.hint'), onClick: guard(async () => { const e = await searchDialog(typ); if (e) fill(e, {}); }) });
          const vars = entry ? planEdit.variablesOf(entry.formulering) : [];
          const inputs = vars.map((v) => { const el = /** @type {any} */ (h('dm-input', { label: planEdit.variableLabel(entry.formulering, v), help: t('plan.dp.variable.' + (v.type === 'decimaltal' ? 'number' : 'text')), 'data-plan-area-variable': v.name })); el.value = values[v.name] === undefined ? '' : values[v.name]; return el; });
          const mark = /** @type {any} */ (h('dm-input', { label: t('plan.field.beteckning'), help: t('plan.dp.beteckning.help'), 'data-plan-area-designation': '' }));
          mark.value = entry && entry.uuid !== str(row.katalogreferens) ? String(entry.beteckning || '').replace(/#/g, '').trim() : row.beteckning || '';
          const text = entry ? null : /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '3', label: t('plan.field.formulering'), 'data-plan-area-formulation': '' }));
          if (text) text.value = row.formulering || '';
          const motive = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '3', label: t('plan.field.motiv'), 'data-plan-area-motive': '' }));
          motive.value = row.etikett || '';
          // The heights a provision applies between (P-515; BFS 2020:5 3 kap.), over the height system's zero; empty is without limit.
          const system = geo.heightLabel((view().info || {}).hojdsystem) || 'RH 2000';
          const heights = ['underkant', 'overkant'].map((k) => { const el = /** @type {any} */ (h('dm-input', { label: t('plan.dp.heights.' + k), inputmode: 'decimal', ['data-plan-area-' + k]: '' })); el.value = row[k] === null || row[k] === undefined || row[k] === '' ? '' : i18n.formatNumber(Number(row[k]), { useGrouping: false, maximumFractionDigits: 3 }); return el; });
          const was = heights.map((el) => el.value);
          const heightBox = h('div', { class: 'dm-stack-sm', 'data-plan-area-heights': '' }, h('div', { class: 'dm-row-wrap' }, ...heights), h('p', { class: 'dm-help dm-small', text: t('plan.dp.heights.help', { system }) }));
          const chosen = provisionLabel(row) || objektid;
          const save = basic.button({ label: t('plan.dp.save'), icon: 'save', variant: 'primary', size: 'sm', title: t(typ === 'anvandning' ? 'plan.dp.save.use.hint' : 'plan.dp.save.hint', { name: chosen }), 'data-plan-area-save': '', onClick: guard(async () => {
            const given = {};
            if (!valuesOk(vars, inputs)) return;
            vars.forEach((v, i) => { given[v.name] = inputs[i].value; });
            const next = entry ? planEdit.provisionFields(entry, given, facts) : { formulering: text.value };
            next.beteckning = mark.value; next.etikett = motive.value;
            if (heights.some((el, i) => el.value !== was[i])) Object.assign(next, planEdit.heightFields(heights[0].value, heights[1].value, next.egenskaper === undefined ? facts : next.egenskaper));
            await planEdit.editArea(id, objektid, next);
            ui.toast.show(t('plan.edit.area.saved'), { kind: 'ok' });
            api.changed();
          }) });
          replace(fields, h('h4', { class: 'dm-own-name', 'data-plan-area-chosen-title': '', text: t(typ === 'anvandning' ? 'plan.dp.chosen.use' : 'plan.dp.chosen', { name: chosen }) }), h('div', { class: 'dm-row-end' }, sel, search), entry ? h('p', { class: 'dm-help dm-small', text: planEdit.shownTemplate(entry.formulering) }) : null, ...inputs, mark, text, motive, heightBox, h('div', { class: 'dm-row-wrap' }, save));
        };
        const ref = str(row.katalogreferens);
        const start = (entry, values) => { fill(entry, values); unsaved.form({ datasetId: id, key: 'area:' + objektid, name: provisionLabel(row) || objektid, el: fields }); };
        if (!ref) start(null, {});
        else catalog.get(ref).then((entry) => start(entry, entry ? planEdit.valuesIn(entry.formulering, row.formulering) : {})).catch(() => start(null, {}));
        return box;
      }
      /**
       * The uses of a use area (BFS 2020:6 allmänt råd 2.5: a combination such as BD, each use a provision of its own): the use
       * chosen marked, a click on another chooses it, each with *Ta bort användningen* while the area has more than one (the last
       * is changed, or the area removed), then the fields of the use chosen (`fields`), and last *Lägg till användning*, which unfolds
       * a choice of a use (the same choice as the bar's) with *Sök i katalogen* and *Lägg till* (F516 a).
       * @param {any} row the use chosen @param {HTMLElement} fields @returns {HTMLElement}
       */
      function usesBlock(row, fields) {
        const id = ds().id;
        const area = pg.areaRows(view().rows, row);
        const nameOf = (r) => provisionLabel(r) || str(r.objektid);
        const items = area.map((r) => h('div', { class: 'dm-row', 'data-plan-use': str(r.objektid) },
          h('button', { type: 'button', class: 'dm-list-item', 'aria-current': r === row ? 'true' : 'false', 'data-tip': t('plan.dp.use.choose'), 'data-plan-use-choose': str(r.objektid), onclick: () => api.pick([r]) },
            h('span', { class: 'dm-list-main dm-truncate', text: nameOf(r) })),
          area.length > 1 ? basic.button({ label: t('plan.dp.use.remove', { name: nameOf(r) }), icon: 'x', 'icon-only': true, size: 'sm', variant: 'ghost', title: t('plan.dp.use.remove.hint'), 'data-plan-use-remove': str(r.objektid), onClick: guard(async () => {
            await planEdit.removeUse(id, r.objektid);
            // The use chosen stays chosen, or the next one when it was the one removed.
            st.pending = str((r === row ? area.find((x) => x !== r) : row).objektid);
            ui.toast.show(t('plan.dp.use.removed', { name: nameOf(r) }), { kind: 'ok' });
            api.changed();
          }) }) : null));
        const options = provisionOptions('anvandning', null);
        const have = new Set(area.map((r) => str(r.katalogreferens).toLowerCase()).filter(Boolean));
        const sel = /** @type {any} */ (h('dm-select', { label: t('plan.dp.use.new'), 'data-plan-use-new': '' }));
        sel.options = options;
        sel.value = (options.find((o) => !have.has(String(o.value).toLowerCase())) || options[0] || { value: '' }).value;
        const search = basic.button({ label: t('plan.dp.search'), icon: 'search', size: 'sm', title: t('plan.dp.search.hint'), 'data-plan-use-search': '', onClick: guard(async () => {
          const e = await searchDialog('anvandning');
          if (e) { sel.options = provisionOptions('anvandning', null); sel.value = e.uuid; }
        }) });
        const confirm = basic.button({ label: t('plan.dp.use.confirm'), icon: 'plus', variant: 'primary', size: 'sm', title: t('plan.dp.use.add.hint'), disabled: options.length ? null : true, 'data-plan-use-confirm': '', onClick: guard(async () => {
          const entry = entryOf('anvandning', sel.value);
          if (!entry) return;
          if (have.has(String(entry.uuid).toLowerCase())) throw new Error(t('plan.dp.use.err.twice', { name: provisionLabel(entry) }));
          st.pending = await planEdit.addUse(id, row.objektid, entry, {});
          st.addingUse = false;
          ui.toast.show(t('plan.dp.use.added', { name: provisionLabel(entry) }), { kind: 'ok' });
          api.changed();
        }) });
        const adding = h('div', { class: 'dm-stack-sm', 'data-plan-use-adding': '' });
        /** *Lägg till användning* folded (the button) or unfolded (the choice, the search, *Lägg till* and *Avbryt*). */
        const showAdding = () => replace(adding, st.addingUse && st.addingFor === str(row.objektid)
          ? h('div', { class: 'dm-stack-sm' },
            h('h4', { text: t('plan.dp.use.new') }),
            h('div', { class: 'dm-row-end' }, sel, search),
            h('div', { class: 'dm-row-wrap' }, confirm, basic.button({ title: t('tip.cancel.form'), label: t('common.cancel'), size: 'sm', variant: 'ghost', 'data-plan-use-cancel': '', onClick: () => { st.addingUse = false; showAdding(); } })),
            h('p', { class: 'dm-help dm-small', text: t('plan.dp.uses.hint') }))
          : basic.button({ label: t('plan.dp.use.add'), icon: 'plus', size: 'sm', title: t('plan.dp.use.open.hint'), disabled: options.length ? null : true, 'data-plan-use-add': '', onClick: () => { st.addingUse = true; st.addingFor = str(row.objektid); showAdding(); } }));
        showAdding();
        return h('div', { class: 'dm-stack-sm', 'data-plan-uses': String(area.length) },
          h('h4', { text: t('plan.dp.uses') + (area.length > 1 ? ' · ' + pg.combinedCode(area) : '') }),
          h('div', { class: 'dm-list' }, ...items),
          fields,
          adding);
      }
      /**
       * *Gäller för* of a property provision (BFS 2020:5 2 kap. 7 §): a switch per use whose area it lies in or overlaps (and any
       * it is linked to elsewhere), each change kept at once as a step; when it applies to only some of a use area's uses, a hint
       * that its wording should say so too (BFS 2020:6 2.5). @param {any} row @returns {HTMLElement}
       */
      function appliesBlock(row) {
        const id = ds().id;
        const rows = view().rows;
        const keys = new Set(pg.linksOf(row).map(pg.idKey));
        const near = pg.usesOf(rows, row);
        const list = near.concat(rows.filter((r) => r.objekttyp === 'anvandning' && keys.has(pg.idKey(r.objektid)) && !near.includes(r)));
        const switches = list.map((u) => {
          const sw = /** @type {any} */ (h('dm-switch', { label: provisionLabel(u) || str(u.objektid), 'data-plan-applies': str(u.objektid) }));
          sw.checked = keys.has(pg.idKey(u.objektid));
          sw.addEventListener('change', guard(async () => {
            await planEdit.setLinks(id, row.objektid, list.filter((_u, i) => switches[i].checked).map((x) => str(x.objektid)));
            ui.toast.show(t('plan.dp.applies.saved'), { kind: 'ok' });
            api.changed();
          }));
          return sw;
        });
        const part = pg.partOf(rows, row);
        const uses = part.map((u) => pg.subscript(u.beteckning) || planEdit.shownTemplate(u.formulering)).join(', ');
        return h('div', { class: 'dm-stack-sm' },
          h('div', { class: 'dm-stack-sm', 'data-plan-applies-to': String(keys.size) },
            h('h4', { text: t('plan.dp.applies') }),
            ...(switches.length ? switches : [h('p', { class: 'dm-help dm-small', text: t('plan.dp.applies.none') })]),
            part.length ? h('p', { class: 'dm-warn dm-small', 'data-plan-applies-part': uses, text: t('plan.dp.applies.part.hint', { uses }) }) : null,
            h('p', { class: 'dm-help dm-small', text: t('plan.dp.applies.hint') })),
          underBlock(near));
      }
      /**
       * *Användningar under området* of a property provision: the uses its area lies in or overlaps, each chosen with a click, since
       * a click in the map chooses the property area drawn above them; chosen, a use shows its uses and *Lägg till användning*.
       * @param {any[]} near the uses under the property area @returns {HTMLElement|null}
       */
      function underBlock(near) {
        if (!near.length) return null;
        return h('div', { class: 'dm-stack-sm', 'data-plan-under': String(near.length) },
          h('h4', { text: t('plan.dp.under') }),
          h('div', { class: 'dm-list' }, ...near.map((u) => h('button', { type: 'button', class: 'dm-list-item', 'data-tip': t('plan.dp.under.choose'), 'data-plan-under-choose': str(u.objektid), onclick: () => api.pick([u]) },
            h('span', { class: 'dm-list-main dm-truncate', text: provisionLabel(u) || str(u.objektid) })))),
          h('p', { class: 'dm-help dm-small', text: t('plan.dp.under.hint') }));
      }
      /**
       * *Ta bort koppling* beside a section that concerns the areas chosen: the links of those areas to the section go.
       * @param {any} section @param {any[]} rows the chosen areas the section covers
       */
      function objectSectionTools(section, rows) {
        if (!st.editing || !available() || isDp()) return null;
        const ids = (rows || []).map((r) => str(r && r.objektid)).filter((x) => idOf(x));
        if (!ids.length) return null;
        return basic.button({ label: t('plan.edit.unlink'), icon: 'x', size: 'sm', variant: 'ghost', title: t('plan.edit.unlink.hint'), 'data-plan-unlink': section.avsnitt, onClick: guard(async () => {
          const res = await planEdit.unlink(ds().id, section, ids);
          ui.toast.show(t('plan.edit.unlinked', { n: res.rows || 0 }), { kind: 'ok' });
          api.changed();
        }) });
      }
      /** The sections to link to, ställningstaganden first, in a dialog; the selected areas linked to the one chosen. */
      async function linkDialog() {
        const id = ds().id;
        const sections = await delivery.sectionsOf(id);
        if (!sections.length) { ui.toast.show(t('plan.edit.link.none'), { kind: 'info', timeout: 9000 }); return; }
        const keyOf = (s) => JSON.stringify([s.avsnitt, s.dokument]);
        const pick = /** @type {any} */ (h('dm-select', { label: t('plan.edit.link.pick'), 'data-plan-link-pick': '' }));
        const statements = sections.filter(planEdit.isStatement);
        // The heading alone; the section's own id only where two headings are the same (G638).
        const label = (s) => (!s.rubrik ? s.avsnitt : sections.filter((x) => x.rubrik === s.rubrik).length > 1 ? `${s.rubrik} (${s.avsnitt})` : s.rubrik);
        pick.options = statements.map((s) => ({ value: keyOf(s), label: label(s), group: t('plan.sections.statements') }))
          .concat(sections.filter((s) => !planEdit.isStatement(s)).map((s) => ({ value: keyOf(s), label: label(s), group: t('plan.sections.others') })));
        pick.value = keyOf(statements[0] || sections[0]);
        const ok = await ui.dialog.open({
          title: t('plan.edit.link'), help: 'planer#så-börjar-du-rita-en-plan',
          body: h('div', { class: 'dm-stack' }, h('p', { class: 'dm-help', text: t('plan.edit.selected', { n: pickedIds().length }) }), pick),
          actions: [{ label: t('common.cancel'), value: false }, { label: t('plan.edit.link.ok'), variant: 'primary', value: true, primary: true }],
        });
        if (!ok) return;
        const [avsnitt, dokument] = JSON.parse(pick.value);
        const res = await planEdit.link(id, { avsnitt, dokument }, pickedIds());
        ui.toast.show(t('plan.edit.linked', { n: res.rows || 0 }), { kind: 'ok' });
        api.changed();
      }

      // ---- the plan description's sections -------------------------------------------------------------------------
      /** *Nytt ställningstagande* and *Nytt avsnitt* at the top of the tab Ställningstaganden; null outside edit mode. */
      function textHead() {
        if (!st.editing || !available() || isDp()) return null;
        return h('div', { class: 'dm-stack-sm', 'data-plan-text-edit': '' },
          h('div', { class: 'dm-row-wrap' },
            basic.button({ label: t('plan.edit.section.add.statement'), icon: 'plus', title: t('plan.edit.section.add.hint'), 'data-plan-section-add': 'statement', onClick: guard(() => sectionDialog(planEdit.STATEMENT)) }),
            basic.button({ label: t('plan.edit.section.add'), icon: 'plus', variant: 'ghost', title: t('plan.edit.section.add.hint'), 'data-plan-section-add': 'other', onClick: guard(() => sectionDialog('Beskrivning')) })));
      }
      /** A new section: heading, text, type, document and (under Fler alternativ) its bookmark, linked to the selected areas. */
      async function sectionDialog(typ) {
        const id = ds().id;
        const sections = await delivery.sectionsOf(id);
        const taken = sections.map((s) => s.avsnitt);
        const field = (label, attrs = {}) => /** @type {any} */ (h('dm-input', Object.assign({ label }, attrs)));
        const head = field(t('plan.edit.section.heading'), { 'data-plan-new-heading': '' });
        const body = field(t('plan.edit.section.text'), { type: 'textarea', rows: '6', 'data-plan-new-text': '' });
        const type = /** @type {any} */ (h('dm-select', { label: t('plan.edit.section.type'), 'data-plan-new-type': '' }));
        type.options = plan.SECTION_TYPES.map((v) => ({ value: v, label: v }));
        type.value = typ;
        const docs = Array.from(new Set(sections.map((s) => s.dokument).filter(Boolean)));
        const doc = /** @type {any} */ (h('dm-select', { label: t('plan.edit.section.document'), 'data-plan-new-document': '' }));
        doc.options = docs.map((d) => ({ value: d, label: d }));
        if (docs.length) doc.value = docs[0];
        const mark = field(t('plan.edit.section.bookmark.label'), { help: t('plan.edit.section.bookmark.help'), mono: true, 'data-plan-new-bookmark': '' });
        let typed = false;
        mark.addEventListener('input', () => { typed = true; });
        head.addEventListener('input', () => { if (!typed) mark.value = planEdit.bookmarkName(head.value, taken); });
        mark.value = planEdit.bookmarkName('', taken);
        const chosen = pickedIds();
        const linkSel = chosen.length ? /** @type {any} */ (h('dm-switch', { label: t('plan.edit.section.link', { n: chosen.length }), 'data-plan-new-link': '' })) : null;
        if (linkSel) linkSel.checked = true;
        let done = null;
        const add = () => {
          const name = str(mark.value).trim();
          mark.error = !planEdit.validBookmark(name) ? t('plan.edit.err.bookmark', { name }) : taken.some((x) => x.toLowerCase() === name.toLowerCase()) ? t('plan.edit.err.bookmark.taken', { name }) : '';
          head.error = !planEdit.cleanLine(head.value) && !planEdit.cleanText(body.value) ? t('plan.edit.err.empty') : '';
          const wrong = [head, mark].find((x) => x.getAttribute('error'));
          if (wrong) { const more = wrong.closest('details'); if (more) more.open = true; wrong.focus(); return; }
          if (done) done({ avsnitt: name, rubrik: head.value, text: body.value, typ: type.value, dokument: docs.length > 1 ? doc.value : docs[0] || '', link: !!(linkSel && linkSel.checked) });
        };
        const values = await ui.dialog.open({
          title: t(typ === planEdit.STATEMENT ? 'plan.edit.section.add.statement' : 'plan.edit.section.add'), help: 'planer#så-börjar-du-rita-en-plan', size: 'lg',
          body: (finish) => { done = finish; return h('div', { class: 'dm-stack', 'data-plan-new-section': '' }, head, body, type, docs.length > 1 ? doc : null, linkSel, h('details', { class: 'dm-more' }, h('summary', { text: t('common.more') }), mark)); },
          actions: [{ label: t('common.cancel'), value: null }, { title: t('tip.plan.new'), label: t('common.add'), variant: 'primary', attrs: { 'data-plan-new-add': '' }, check: () => { add(); return false; } }],
        });
        if (!values || typeof values !== 'object') return;
        // The inspector is drawn anew: what is typed in the object's form and not saved goes with it.
        unsaved.collect(id);
        const made = await planEdit.addSection(id, { avsnitt: values.avsnitt, rubrik: values.rubrik, text: values.text, typ: values.typ, dokument: values.dokument, objekt: values.link ? chosen : [] });
        ui.toast.show(t('plan.edit.section.added', { name: values.rubrik || made.avsnitt }), { kind: 'ok' });
        api.changed();
      }
      /**
       * The edit buttons of a section in the tab Ställningstaganden: *Ändra* (in place), *Koppla markerade områden*, *Ta bort
       * kopplingen till markerade* and *Ta bort*; null outside edit mode. @param {any} section
       */
      function sectionTools(section) {
        if (!st.editing || !available() || isDp()) return null;
        const tools = h('div', { class: 'dm-row-wrap', 'data-plan-section-tools': section.avsnitt },
          basic.button({ label: t('common.edit'), icon: 'pencil', size: 'sm', title: t('plan.edit.section.edit.hint'), 'data-plan-section-edit': section.avsnitt, onClick: (e) => editInPlace(/** @type {any} */ (e.currentTarget).closest('article'), section) }),
          basic.button({ label: t('plan.edit.link.selected'), icon: 'link', size: 'sm', title: t('plan.edit.link.selected.hint'), 'data-plan-section-link': section.avsnitt, onClick: guard(() => linkSelected(section, true)) }),
          basic.button({ label: t('plan.edit.unlink.selected'), icon: 'x', size: 'sm', variant: 'ghost', title: t('plan.edit.unlink.selected.hint'), 'data-plan-section-unlink': section.avsnitt, onClick: guard(() => linkSelected(section, false)) }),
          basic.button({ label: t('common.delete'), icon: 'trash-2', size: 'sm', variant: 'danger', title: t('plan.edit.section.delete.hint'), 'data-plan-section-delete': section.avsnitt, onClick: guard(() => deleteSection(section)) }));
        // Left while it was edited: it is edited again once it stands in its place.
        if (unsaved.waits(ds().id, 'section:' + str(section.dokument) + '/' + section.avsnitt)) queueMicrotask(() => { if (st.editing) editInPlace(tools.closest('article'), section, false); });
        return tools;
      }
      /** The heading, text and type of a section edited where it stands; Spara keeps them, Avbryt puts the section back. */
      function editInPlace(article, section, focus = true) {
        if (!article || article.querySelector('[data-plan-section-form]')) return;
        const id = ds().id; const key = 'section:' + str(section.dokument) + '/' + section.avsnitt;
        const kept = Array.from(article.childNodes);
        const head = /** @type {any} */ (h('dm-input', { label: t('plan.edit.section.heading'), 'data-plan-section-heading': '' }));
        head.value = section.rubrik || '';
        const body = /** @type {any} */ (h('dm-input', { type: 'textarea', rows: '8', label: t('plan.edit.section.text'), 'data-plan-section-body': '' }));
        body.value = planEdit.bodyOf(section);
        const type = /** @type {any} */ (h('dm-select', { label: t('plan.edit.section.type'), 'data-plan-section-type': '' }));
        const types = plan.SECTION_TYPES.slice();
        if (section.typ && !types.includes(section.typ)) types.unshift(section.typ);
        type.options = [{ value: '', label: '–' }].concat(types.map((v) => ({ value: v, label: v })));
        type.value = section.typ || '';
        const save = basic.button({ title: t('tip.plan.section'), label: t('common.save'), icon: 'save', variant: 'primary', size: 'sm', 'data-plan-section-save': '', onClick: guard(async () => {
          await planEdit.editSection(ds().id, section, { rubrik: head.value, text: planEdit.composeText(section, head.value, body.value), typ: type.value });
          unsaved.drop(id, key);
          ui.toast.show(t('plan.edit.section.saved'), { kind: 'ok' });
          api.changed();
        }) });
        const cancel = basic.button({ label: t('common.cancel'), size: 'sm', variant: 'ghost', 'data-plan-section-cancel': '', onClick: () => { unsaved.drop(id, key); base.replace(article, ...kept); } });
        const form = h('div', { class: 'dm-stack-sm', 'data-plan-section-form': section.avsnitt }, head, body, type,
          h('p', { class: 'dm-help dm-small', text: t('plan.edit.section.bookmark', { name: section.avsnitt }) }), h('div', { class: 'dm-row-wrap' }, save, cancel));
        base.replace(article, form);
        unsaved.form({ datasetId: id, key, name: section.rubrik || section.avsnitt, el: form });
        if (focus) head.focus();
      }
      /** The selected areas linked to a section, or unlinked from it. */
      async function linkSelected(section, on) {
        const ids = pickedIds();
        if (!ids.length) { ui.toast.show(t('plan.edit.select.first'), { kind: 'info' }); return; }
        const res = await (on ? planEdit.link(ds().id, section, ids) : planEdit.unlink(ds().id, section, ids));
        ui.toast.show(t(on ? 'plan.edit.linked' : 'plan.edit.unlinked', { n: res.rows || 0 }), { kind: 'ok' });
        api.changed();
      }
      async function deleteSection(section) {
        if (!(await ui.dialog.confirm(t('plan.edit.section.delete.confirm', { name: section.rubrik || section.avsnitt }), { okLabel: t('common.delete'), danger: true }))) return;
        await planEdit.deleteSection(ds().id, section);
        ui.toast.show(t('plan.edit.section.deleted'), { kind: 'ok' });
        api.changed();
      }

      function destroy() { askFirst(''); stopDrawing(); stopPick(); removeShape(); handle = null; barEl = null; }
      return { buttons, exports, bar, hint, toolLabel, barActions, barState, barAttrs, escape, get busy() { return st.editing && busy(); }, get drawing() { return drawingNow(); }, mapDrawn, resnap, selection, inspector, objectSectionTools, textHead, sectionTools, restack, putInOrder, changeKind, change: guard(change), NO_GROUP: planEdit.NO_GROUP, destroy, begin, start, stop, pause, half, begun, resume, drawWith, state: st, get can() { return available(); }, get editing() { return st.editing && available(); } };
    }
    return { create, ensureLibrary, combine, ADOPTED };
  });
})();

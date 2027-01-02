// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Four of Bygg's tools (P-471, B-109: what the AI and code can make is made by hand too), which ui/bearbeta/model-tools shows,
 * snaps for and undoes as its own:
 *
 * - Glasfasad (P-472, create_element's IfcCurtainWall): two clicks give its axis, as a wall's; the fields its height, its grid of
 *   bays and rows (a largest size or a number) and, without a type, the core's own mullions and panels. The grid shows on the line
 *   while the second point is chosen.
 * - Takkupa (P-473, create_dormer): one click on a roof's face, in 3D or in plan, places it there; the face and the way it falls
 *   are read from the click, and the core fits the dormer to the roof (its walls, the hole in the roof and the window).
 * - Ramp (P-474, create_element's IfcRamp): a click at its foot and one at its top, or the way it rises with a slope given, which
 *   then gives the length; the slope shows on the line.
 * - Portalram (P-430, ui/bearbeta/portal-tool): the two feet of a frame, and a row of it.
 * - Bruttoarea (P-430): the corners of the gross area drawn on a storey, which becomes an IfcSpace of the kind GFA with its area as
 *   Pset_SpaceCommon.GrossPlannedArea; Areor in Analysera sums them as the storey's BTA. What counts is for the one who draws to judge.
 * - List och sockel (P-430, ui/bearbeta/trim-tool): skirting boards and mouldings along points.
 * - Kök och badrum (P-430, ui/bearbeta/fitout-tool): a kitchen along a wall, a toilet, a washbasin, a shower, a bath, a washing machine.
 * - Rör, kanal och kabelstege (P-722, ui/bearbeta/pipe-tool): a run along points, made of segments, bends, ports and connections.
 * - Since core 1.62.0 (P-753): Armeringsjärn (ui/bearbeta/rebar-tool), Rita rum, a room by its corners and height (create_spatial's
 *   outline), Element från annan fil (ui/bearbeta/copy-in-tool) and Placera typ (ui/bearbeta/type-place, P-2635); and Linje, Svep längs linje, Placera längs linje
 *   and Linje i rummet (ui/bearbeta/line-tools, P-82).
 * - Hus ur mått (P-905, ui/bearbeta/house-tool): a simple house from its sizes, put by its corner.
 * - Upprepa lägenhet (P-2446, ui/bearbeta/flat-tool): a flat's or a bathroom's rooms laid again with what stands in them.
 * - Lägenhet från annan fil (P-3340, ui/bearbeta/flat-in-tool): a flat of another model of the workspace fetched whole.
 * - Borrhål ur tabell (Väg 23, ui/bearbeta/borehole-form): boreholes with their soil layers out of a dataset's table.
 * - Måttsätt vägg (P-907, ui/bearbeta/wall-dims-tool), in Mät: a click on a wall gives its openings and its full length as dimensions.
 * - Eluttag och armaturer (P-984, ui/bearbeta/device-tool): outlets, switches, luminaires and smoke detectors on a wall or in a ceiling.
 * - Analysmodell (P-764, ui/bearbeta/analysis-tool): the nodes and members of a structural analysis model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/build-tools', ['ui/base', 'ui/basic', 'ui/bearbeta/portal-tool', 'ui/bearbeta/pipe-tool', 'ui/bearbeta/trim-tool', 'ui/bearbeta/fitout-tool', 'ui/bearbeta/rebar-tool', 'ui/bearbeta/copy-in-tool', 'ui/bearbeta/type-place', 'ui/bearbeta/line-tools', 'ui/bearbeta/analysis-tool', 'ui/bearbeta/house-tool', 'ui/bearbeta/flat-tool', 'ui/bearbeta/flat-in-tool', 'ui/bearbeta/wall-dims-tool', 'ui/bearbeta/edge-round', 'ui/bearbeta/device-tool', 'ui/bearbeta/borehole-form', 'data/geo'], (base, basic, portalTool, pipeTool, trimTool, fitoutTool, rebarTool, copyInTool, typePlace, lineTools, analysisTool, houseTool, flatTool, flatInTool, wallDimsTool, edgeRound, deviceTool, boreholeForm, geo) => {
    const { t, i18n } = base;
    /** The tools, with the class each makes, and its icon. */
    const TOOLS = {
      curtain_wall: { cls: 'IfcCurtainWall', icon: 'chart-column' },
      dormer: { cls: 'IfcRoof', icon: 'image' },
      ramp: { cls: 'IfcRamp', icon: 'chart-line' },
      portal: { cls: 'IfcElementAssembly', icon: 'chart-candlestick' },
      grossarea: { cls: 'IfcSpace', icon: 'chart-pie' },
      pipe: { cls: '', icon: 'share-2' },
      trim: { cls: 'IfcCovering', icon: 'logs' },
      fitout: { cls: '', icon: 'paint-bucket' },
      rebar: { cls: 'IfcReinforcingBar', icon: 'activity' },
      roomoutline: { cls: 'IfcSpace', icon: 'map' },
      copyin: { cls: '', icon: 'folder-input' },
      placetype: { cls: '', icon: 'type-place' },
      alignment: { cls: '', icon: 'network' },
      sweep: { cls: '', icon: 'list' },
      along: { cls: '', icon: 'chart-scatter' },
      swept: { cls: 'IfcVirtualElement', icon: 'swept-path' },
      spaceline: { cls: 'IfcAnnotation', icon: 'space-line' },
      survey: { cls: 'IfcAnnotation', icon: 'survey-point' },
      roadmark: { cls: 'IfcSurfaceFeature', icon: 'road-marking' },
      sleepers: { cls: 'IfcTrackElement', icon: 'track-sleepers' },
      turnout: { cls: 'IfcElementAssembly', icon: 'track-turnout' },
      splitalong: { cls: '', icon: 'road-cut' },
      roadsign: { cls: 'IfcSign', icon: 'road-sign' },
      lineredraw: { cls: '', icon: 'road-redraw' },
      junction: { cls: 'IfcRoadPart', icon: 'road-junction' },
      analysis: { cls: '', icon: 'cpu' },
      house: { cls: '', icon: 'house-size' },
      flat: { cls: 'IfcElementAssembly', icon: 'flat-repeat' },
      flatin: { cls: 'IfcElementAssembly', icon: 'door-open' },
      walldims: { cls: '', icon: 'wall-size' },
      devices: { cls: '', icon: 'wall-outlet' },
      boreholes: { cls: '', icon: 'text-search' },
    };
    const each = (key) => Object.fromEntries(Object.entries(TOOLS).map(([name, x]) => [name, x[key]]));
    /** The class each makes ('' for several), and its icon, by its name. */
    const CLASSES = each('cls'); const ICONS = each('icon');
    /** The tools whose element runs from a first point to a second. */
    const LINED = ['curtain_wall', 'ramp', 'portal', 'fitout'];
    /** The tools whose element is drawn by its corners, the first again closing it. */
    const OUTLINED = ['grossarea', 'roomoutline'];
    /** The tools that follow points until the last is given again, Enter or Klar; and those that take one point. */
    /** The tools that need IFC 4.3 whatever is chosen in them. */ const BARRED = ['alignment', 'junction', 'along', 'sleepers', 'turnout', 'roadsign', 'splitalong', 'lineredraw', 'roadmark'];
    const PATHS = ['pipe', 'trim', 'rebar', 'alignment', 'sweep', 'swept', 'spaceline', 'survey', 'roadmark', 'sleepers', 'turnout', 'splitalong', 'lineredraw', 'analysis']; const PLACED = ['copyin', 'placetype', 'along', 'roadsign', 'junction', 'house', 'flat', 'flatin'];
    /** How a façade's grid is given: a largest width and height of a field, or how many there are. */
    const DIVIDE = ['size', 'count'];
    /** How a ramp's length is found: from the two clicks, or from its slope and rise. */
    const RAMP_BY = ['clicks', 'slope'];
    /** The faces a dormer may stand on, by the way they fall in the storey's plane; auto reads it from the click. */
    const SIDES = ['auto', '-y', '+y', '-x', '+x'];
    const tidy = (v) => Math.round(v * 1e6) / 1e6;
    const numberOf = (v) => { const x = String(v === null || v === undefined ? '' : v).replace(/[\s  ]/g, '').replace(',', '.'); return /^[-+]?\d*\.?\d+$/.test(x) ? Number(x) : null; };
    const fmt = (v, digits = 3) => i18n.formatNumber(Math.round(v * 10 ** digits) / 10 ** digits);

    /** A ring's area in square metres. @param {number[][]} ring */
    const areaOf = (ring) => Math.abs(ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
    /** The largest member of a direction, as the way it falls: +x, -x, +y or -y. @param {number} x @param {number} y */
    const wayOf = (x, y) => (Math.abs(x) > Math.abs(y) ? (x > 0 ? '+x' : '-x') : y > 0 ? '+y' : '-y');
    /** Whether a point lies in a ring. @param {number[]} p @param {number[][]} ring */
    const inside = geo.inRing;
    /** The box round points: [west, south, east, north]. @param {number[][]} pts */
    const boxOf = (pts) => [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))];
    /**
     * The way the face of a roof under a point falls, from the roof's faces in plan (each an outline): the face that holds the
     * point lies toward the way it falls from the roof's middle, which holds for a gable's two faces and a hip's four. Null for a
     * roof of one face, whose plan does not say it. @param {number[]} p @param {number[][][]} faces
     */
    function sideOf(p, faces) {
      if (faces.length < 2) return null;
      const face = faces.find((r) => inside(p, r));
      if (!face) return null;
      const b = boxOf(faces.flat()); const f = boxOf(face);
      return wayOf((f[0] + f[2] - b[0] - b[2]) / (b[2] - b[0]), (f[1] + f[3] - b[1] - b[3]) / (b[3] - b[1]));
    }
    /**
     * The way the face of a roof the change set makes falls under a point, from its step (create_roof): a gable's ridge along its
     * direction or its longer side, a shed's own direction (south without one), a hip's nearest eaves. Null outside it, over a flat
     * one or when it lies turned. @param {number[]} p @param {any} op
     */
    function sideOfStep(p, op) {
      const b = boxOf(D.require('data/arc-outline').chords(op.outline)); const o = Number(op.overhang) || 0;
      if (p[0] < b[0] - o || p[0] > b[2] + o || p[1] < b[1] - o || p[1] > b[3] + o) return null;
      const turn = op.direction === null || op.direction === undefined ? null : ((Math.round(op.direction) % 360) + 360) % 360;
      if (turn !== null && turn % 90) return null;
      if (op.shape === 'shed') return turn === null ? (op.ridge === 'x' ? '-x' : '-y') : ['+x', '+y', '-x', '-y'][turn / 90];
      if (op.shape === 'gable') {
        const alongX = turn !== null ? turn % 180 === 0 : op.ridge ? op.ridge === 'x' : b[2] - b[0] >= b[3] - b[1];
        return alongX ? (2 * p[1] > b[1] + b[3] ? '+y' : '-y') : 2 * p[0] > b[0] + b[2] ? '+x' : '-x';
      }
      if (op.shape !== 'hip') return null;
      return [['-x', p[0] - b[0]], ['+x', b[2] - p[0]], ['-y', p[1] - b[1]], ['+y', b[3] - p[1]]].sort((x, y) => Number(x[1]) - Number(y[1]))[0][0];
    }

    /**
     * The tools of one model-tools: `kit` is what they take from it.
     * @param {{s: any, flights: any, add: (name: string, args: any) => boolean, options: any, storey: () => any, storeys: () => any[], keyOf: (x: any) => string, storeyArg: () => string|null,
     *   planPoint: (view: any, x: number, y: number) => number[]|null, inStorey: (p: number[]) => number[], num: Function, optionalNumber: Function, textField: Function, addAll: (list: any[]) => boolean, render: () => void, toModel: (p: number[]) => number[], fromModel: (p: number[]) => number[]}} kit
     */
    function create(kit) {
      const { s } = kit;
      const pipe = pipeTool.create({ s, addAll: kit.addAll, options: kit.options, storeyArg: kit.storeyArg, toStorey: kit.fromModel, toModel: kit.toModel, levels: () => (kit.storeys ? kit.storeys() : []).map((/** @type {any} */ x) => ({ key: kit.keyOf(x), name: String(x.name || kit.keyOf(x)), frame: x.frame, elevation: Number(x.elevation) || 0 })), num: kit.num, textField: kit.textField, render: kit.render });
      const st = {
        curtain_wall: { height: 3, base: 0, by: 'size', bayWidth: 1.5, rowHeight: 1.5, bays: 4, rows: 2, name: '' },
        dormer: { side: 'auto', shape: 'gable', width: 1.8, height: 1.3, pitch: 35, setback: 0.5, overhang: 0.2, wall: 0.15, window: '0.9', windowHeight: '', sill: 0.2, name: '' },
        ramp: { by: 'clicks', rise: '', slope: 12, width: 1.3, thickness: 0.2, landing: '', name: '' },
        grossarea: { name: '' },
        roomoutline: { number: '', name: '', height: '' },
      };
      const portal = portalTool.create(kit); const trim = trimTool.create(kit); const fitout = fitoutTool.create(kit);
      const lines = lineTools.create(kit);
      /** The tools that follow points (PATHS), and those with a file of their own that make their steps from two clicks. */
      const paths = /** @type {Record<string, any>} */ ({ pipe, trim, rebar: rebarTool.create(kit), alignment: lines.alignment, sweep: lines.sweep, swept: lines.swept, spaceline: lines.spaceline, survey: lines.survey, roadmark: lines.roadmark, sleepers: lines.sleepers, turnout: lines.turnout, splitalong: lines.splitalong, lineredraw: lines.lineredraw, analysis: analysisTool.create(kit) }); const copyIn = copyInTool.create(kit); const placeType = typePlace.create(kit); const ownHouse = houseTool.create(kit); const flat = flatTool.create(kit); const flatIn = flatInTool.create(kit); const wallDims = wallDimsTool.create(kit); const devices = deviceTool.create(kit); const boreholes = boreholeForm.tool(kit); const PAIRED = /** @type {Record<string, any>} */ ({ portal, fitout });
      const OWN = /** @type {Record<string, any>} */ ({ ...PAIRED, ...paths, copyin: copyIn, placetype: placeType, along: lines.along, roadsign: lines.roadsign, junction: lines.junction, house: ownHouse, flat, flatin: flatIn, walldims: wallDims, devices, boreholes });
      const is = (name) => Object.prototype.hasOwnProperty.call(TOOLS, name);

      /** How many bays or rows a span gets: the number given, else as many as keep each within the size (the core's own count). */
      const count = (n, size, span) => (n !== null ? n : Math.max(1, Math.ceil(span / size - 1e-9)));
      /** Glasfasad's bays and rows over a length. @param {number} length */
      function gridOf(length) {
        const o = st.curtain_wall; const sized = o.by === 'size';
        return [count(sized ? null : o.bays, o.bayWidth, length), count(sized ? null : o.rows, o.rowHeight, o.height)];
      }
      /** Ramp's rise in metres: the one typed, else up to the next storey of the same building; null when there is none. */
      function riseOf() {
        const typed = numberOf(st.ramp.rise);
        if (typed !== null) return typed > 0 ? typed : null;
        const top = kit.flights.up();
        return top !== null && top > kit.flights.foot('ramp') ? tidy(top - kit.flights.foot('ramp')) : null;
      }
      /** Ramp's length in plan from its foot toward a point. @param {number[]} a @param {number[]} b */
      function lengthOf(a, b) {
        const rise = riseOf();
        return st.ramp.by === 'slope' ? (rise === null ? 0 : tidy(rise * st.ramp.slope)) : tidy(Math.hypot(b[0] - a[0], b[1] - a[1]));
      }

      /** Glasfasad's step from a to b. @param {number[]} a @param {number[]} b */
      function curtain(a, b) {
        const o = st.curtain_wall; const sized = o.by === 'size';
        return kit.add('create_element', { storey: kit.storeyArg(), ifc_class: 'IfcCurtainWall', predefined_type: null, type: s.types.curtain_wall || null, name: o.name.trim() || null, at: null, z: null, rotation: null, shape: null, stair: null,
          curtain: { start: a, end: b, height: o.height, base: o.base, bays: sized ? null : o.bays, bay_width: sized ? o.bayWidth : null, rows: sized ? null : o.rows, row_height: sized ? o.rowHeight : null }, part_of: null, host: null });
      }
      /** Ramp's step from its foot toward its top. @param {number[]} a @param {number[]} b */
      function ramp(a, b) {
        const o = st.ramp; const rise = riseOf();
        if (rise === null) { s.error = t('model.edit.ramp.norise'); return false; }
        const length = lengthOf(a, b);
        if (length <= rise) { s.error = t('model.edit.ramp.steep', { rise: fmt(rise), length: fmt(length) }); return false; }
        const args = { storey: kit.storeyArg(), ifc_class: 'IfcRamp', predefined_type: null, type: null, name: o.name.trim() || null, at: a, z: 0,
          rotation: tidy(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI), shape: null, stair: null, ramp: { length, rise, width: o.width, thickness: o.thickness, landing: numberOf(o.landing) }, part_of: null, host: null };
        // Flight by flight (core 1.60.0): this one of the ramp chosen, from the height the one before ended at.
        return kit.flights.on('ramp') ? kit.flights.flight('ramp', a, b, args) : kit.add('create_element', args);
      }
      /**
       * A point given to Glasfasad, Ramp or Portalram: the first is kept, the second makes the step; a step refused keeps the first.
       * Bruttoarea keeps its corners until the first is clicked again.
       * @param {number[]} q
       */
      function place(q) {
        if (OUTLINED.includes(s.tool)) { corner(q); return; }
        if (OWN[s.tool] && !PAIRED[s.tool]) { OWN[s.tool].place(q); return; }
        if (!s.base) { s.base = q; return; }
        if (q[0] === s.base[0] && q[1] === s.base[1]) return;
        if ((s.tool === 'ramp' ? ramp : PAIRED[s.tool] ? PAIRED[s.tool].place : curtain)(s.base, q)) { s.drawn.push(s.base, q); s.base = null; }
      }

      /** Bruttoarea's corner: kept, or the first again, which closes the outline and makes its two steps. @param {number[]} q */
      function corner(q) {
        const first = s.outline[0]; const last = s.outline[s.outline.length - 1];
        if (!first || s.outline.length < 3 || first[0] !== q[0] || first[1] !== q[1]) {
          if (!last || last[0] !== q[0] || last[1] !== q[1]) s.outline.push(q);
          return;
        }
        if (s.tool === 'roomoutline') { room(); return; }
        const area = Math.round(areaOf(s.outline) * 100) / 100;
        const storey = kit.storeyArg();
        const same = (kit.options.ops ? kit.options.ops() || [] : []).filter((/** @type {any} */ x) => x.tool === 'create_spatial' && x.predefined_type === 'GFA').length;
        const name = st.grossarea.name.trim() || t('model.edit.grossarea.name', { n: same + 1 });
        if (storey && area > 0 && kit.addAll([{ tool: 'create_spatial', args: { ifc_class: 'IfcSpace', parent: storey, name, predefined_type: 'GFA' } },
          { tool: 'set_properties', args: (/** @type {string[]} */ refs) => ({ ids: [refs[0]], pset: 'Pset_SpaceCommon', properties: [{ name: 'GrossPlannedArea', value: area }] }) }])) s.drawn.push(...s.outline);
        else if (!storey) s.error = t('model.edit.grossarea.nostorey');
        s.outline = [];
      }

      /** Rita rum's step: the room its corners enclose, in the project's coordinates; refused, it keeps them. */
      function room() {
        const o = st.roomoutline; const storey = kit.storeyArg(); const number = o.number.trim(); const name = o.name.trim();
        if (!storey) { s.error = t('model.edit.grossarea.nostorey'); return; }
        if (!number && !name) { s.error = t('model.edit.space.noname'); return; }
        const old = /^IFC2X3/i.test(kit.options.schema ? kit.options.schema() || '' : '');
        const outline = D.require('data/arc-outline').mapped(s.outline, (/** @type {number[]} */ p) => kit.toModel([p[0], p[1], 0]).slice(0, 2).map(tidy));
        if (!kit.add('create_spatial', { ifc_class: 'IfcSpace', parent: storey, name: number || name, long_name: number && name ? name : null, predefined_type: old ? null : 'SPACE', outline, height: numberOf(o.height) })) return;
        s.drawn.push(...s.outline.map((/** @type {number[]} */ p) => p.slice(0, 2))); s.outline = [];
        // The next room's number, when this one's ends in digits.
        o.number = number.replace(/\d+$/, (d) => String(Number(d) + 1).padStart(d.length, '0'));
      }

      /**
       * The roof under a point of the view: its id or ref, the point on it in the storey's plane and the way its face falls (null
       * when neither the change set, the surface nor the plan says it). The change set's roofs come first, by their outlines, since
       * the model does not have them yet. In 3D the face's own slope is measured at the pointer.
       * @param {any} view @param {number} x @param {number} y @returns {{id: any, at: number[], side: string|null}|null}
       */
      function roofAt(view, x, y) {
        const solid = view && view.snapIn3d ? view.snapIn3d(x, y, { snap: false }) : null;
        const at = solid ? kit.inStorey(solid.at) : kit.planPoint(view, x, y);
        if (!at) return null;
        const key = kit.storeyArg();
        for (const op of (kit.options.ops ? kit.options.ops() || [] : []).slice().reverse()) {
          if (!op || op.tool !== 'create_roof' || !op.ref || !Array.isArray(op.outline) || (op.storey && op.storey !== key)) continue;
          const b = boxOf(D.require('data/arc-outline').chords(op.outline)); const o = Number(op.overhang) || 0;
          if (inside(at, [[b[0] - o, b[1] - o], [b[2] + o, b[1] - o], [b[2] + o, b[3] + o], [b[0] - o, b[3] + o]])) return { id: op.ref, at, side: sideOfStep(at, op) };
        }
        /** The roofs' faces as the storeys' plans hold them: a slab's outline and the roof it is a part of. */
        const plans = kit.options.planOf ? kit.storeys().map((z) => kit.options.planOf(kit.keyOf(z))).filter(Boolean) : [];
        const drawn = plans.flatMap((p) => p.outlines || []);
        const accept = (type) => /^Ifc(Roof|Slab)/i.test(String(type || ''));
        const hits = view && view.hitsAt && view.axisOf ? view.hitsAt(x, y, accept, false, true) : [view && view.pickAt ? view.pickAt(x, y) : null].filter((v) => v !== null && v !== undefined);
        for (const id of hits) {
          const one = drawn.find((d) => String(d.id) === String(id));
          const type = one ? one.type : view.typeOf ? view.typeOf(id) : '';
          const whole = one && one.whole !== undefined && one.whole !== null ? one.whole : view.wholeOf ? view.wholeOf(id) : null;
          const roof = whole !== null && whole !== undefined ? whole : /^IfcRoof/i.test(String(type || '')) ? id : null;
          if (roof === null) continue;
          return { id: roof, at, side: (solid && slopeAt(view, x, y, solid)) || sideOf(at, drawn.filter((d) => String(d.whole) === String(roof)).map((d) => d.rings[0])) };
        }
        return null;
      }
      /**
       * The way the surface under a point of the 3D view falls, from three points on it a few pixels apart; null on a level or an
       * upright one. @param {any} view @param {number} x @param {number} y @param {any} hit
       */
      function slopeAt(view, x, y, hit) {
        const p = kit.inStorey(hit.at); const z0 = hit.at[2];
        for (const d of [6, -6]) {
          const u = view.snapIn3d(x + d, y, { snap: false }); const v = view.snapIn3d(x, y + d, { snap: false });
          if (!u || !v) continue;
          const a = kit.inStorey(u.at); const b = kit.inStorey(v.at);
          const e = [a[0] - p[0], a[1] - p[1], u.at[2] - z0]; const f = [b[0] - p[0], b[1] - p[1], v.at[2] - z0];
          const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
          const flat = Math.hypot(n[0], n[1]);
          if (!(Math.abs(n[2]) > 1e-12) || flat / Math.abs(n[2]) < 0.02 || flat / Math.abs(n[2]) > 20) continue;
          const up = n[2] > 0 ? 1 : -1;
          return wayOf(n[0] * up, n[1] * up);
        }
        return null;
      }
      /** Takkupa's click: the dormer on the roof's face there, its middle at the click along the eaves, on the grid. */
      function dormer(view, x, y) {
        const o = st.dormer;
        const roof = roofAt(view, x, y);
        if (!roof) { s.error = t('model.edit.dormer.noroof'); return; }
        const side = o.side === 'auto' ? roof.side : o.side;
        if (!side) { s.error = t('model.edit.dormer.noside'); return; }
        const along = side === '-y' || side === '+y' ? roof.at[0] : roof.at[1];
        const step = s.grid > 0 ? s.grid : 0.1;
        const glass = numberOf(o.window);
        kit.add('create_dormer', { roof_id: roof.id, side, center: tidy(Math.round(along / step) * step), shape: o.shape, width: o.width, height: o.height, setback: o.setback, pitch: o.pitch, overhang: o.overhang, thickness: null,
          wall_thickness: o.wall, window_width: glass, window_height: glass !== null ? numberOf(o.windowHeight) : null, sill: glass !== null ? o.sill : null, name: o.name.trim() || null, status: null });
      }

      /**
       * What the line being drawn will be, for the sketch: Glasfasad's posts across it and the number of fields, Ramp's outline and
       * its slope. @returns {Array<{pts: number[][], at?: number[], label?: string, high?: boolean}>} `high`: the points have
       *   their own height over the storey
       */
      function sketch() {
        if (OWN[s.tool] && !PAIRED[s.tool] && OWN[s.tool].sketch) return OWN[s.tool].sketch();
        const a = s.base; const b = s.hover;
        if (OUTLINED.includes(s.tool) && s.outline.length >= 2) {
          const ring = b ? s.outline.concat([b]) : s.outline;
          if (ring.length >= 3) return [{ pts: [ring[0], ring[0]], at: [0, 1].map((i) => tidy(ring.reduce((sum, p) => sum + p[i], 0) / ring.length)), label: `${fmt(areaOf(ring), 1)} m²` }];
        }
        if (PAIRED[s.tool] && a && b) return PAIRED[s.tool].sketch(a, b);
        if (!LINED.includes(s.tool) || !a || !b) return [];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (!(l > 0)) return [];
        const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
        const at = (d, side) => [tidy(a[0] + u[0] * d - u[1] * side), tidy(a[1] + u[1] * d + u[0] * side)];
        if (s.tool === 'curtain_wall') {
          const [bays, rows] = gridOf(l);
          const posts = Array.from({ length: Math.min(bays, 100) + 1 }, (_, i) => ({ pts: [at(l * i / bays, -0.1), at(l * i / bays, 0.1)] }));
          return [Object.assign(posts[0], { at: at(l / 2, 0.3), label: t('model.edit.curtain_wall.fields', { bays, rows }) })].concat(posts.slice(1));
        }
        const o = st.ramp; const rise = riseOf(); const length = lengthOf(a, b); const w = o.width / 2;
        if (!(length > 0)) return [];
        const end = length + (numberOf(o.landing) || 0);
        const out = [{ pts: [at(0, -w), at(end, -w), at(end, w), at(0, w), at(0, -w)], at: at(length / 2, w + 0.3), label: rise === null ? '' : t('model.edit.ramp.label', { slope: fmt(length / rise, 1), length: fmt(length, 2), rise: fmt(rise, 2) }) }];
        if (end > length) out.push({ pts: [at(length, -w), at(length, w)] });
        return out;
      }

      /** The attributes of a field, with its tip. @param {string} tool @param {string} key @param {any} [more] */
      const attr = (tool, key, more) => Object.assign({ title: t(`model.edit.${tool}.${key}.tip`), 'data-model-tools-build': `${tool}.${key}` }, more || {});
      /** A select of a tool's choice, drawn again when it changes. @param {string} tool @param {string} key @param {string[]} values */
      const choose = (tool, key, values) => basic.select(t(`model.edit.${tool}.${key}`), values.map((v) => ({ value: v, label: t(`model.edit.${tool}.${key}.${v}`) })), st[tool][key], (v) => {
        st[tool][key] = v;
        if (tool === 'dormer' && key === 'shape') st.dormer.pitch = v === 'shed' ? 10 : 35;
        kit.render();
      }, Object.assign({ inline: '' }, attr(tool, key)));
      /** The tool's own options, those used most first. @returns {Array<HTMLElement|null>} */
      function fields() {
        if (OWN[s.tool]) return OWN[s.tool].fields();
        const o = st[s.tool]; const tool = s.tool;
        const num = (key, more, zero) => kit.num(t(`model.edit.${tool}.${key}`), o[key], attr(tool, key, more), (v) => { o[key] = v; }, zero);
        const free = (key) => kit.optionalNumber(t(`model.edit.${tool}.${key}`), o, key, attr(tool, key));
        const name = kit.textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-build': `${tool}.name` });
        const int = (key, most) => kit.counted(t(`model.edit.${tool}.${key}`), o[key], attr(tool, key, { min: '1', max: String(most) }), (v) => { o[key] = v; kit.render(); });
        if (tool === 'grossarea') return [name];
        if (tool === 'roomoutline') return [kit.textField(t('model.edit.space.number'), o, 'number', { title: t('model.edit.space.number.tip'), 'data-model-tools-build': 'roomoutline.number' }), kit.textField(t('model.edit.space.name'), o, 'name', { title: t('model.edit.space.name.tip'), 'data-model-tools-build': 'roomoutline.name' }),
          kit.optionalNumber(t('model.edit.space.height'), o, 'height', { title: t('model.edit.space.height.tip'), 'data-model-tools-build': 'roomoutline.height' })];
        if (tool === 'curtain_wall') {
          return [num('height'), choose(tool, 'by', DIVIDE), ...(o.by === 'size' ? [num('bayWidth'), num('rowHeight')] : [int('bays', 100), int('rows', 40)]), num('base', {}, 'signed'), name];
        }
        if (tool === 'ramp') {
          return [...kit.flights.partFields('ramp'), free('rise'), choose(tool, 'by', RAMP_BY), o.by === 'slope' ? num('slope', { step: '1' }) : null, num('width'), num('thickness'), free('landing'), name];
        }
        return [choose(tool, 'shape', ['gable', 'shed']), num('width'), num('height'), num('pitch', { step: '5' }), num('setback', {}, true), free('window'),
          ...(numberOf(o.window) !== null ? [free('windowHeight'), num('sill', {}, true)] : []), choose(tool, 'side', SIDES), name];
      }
      /** The options used seldom, under Fler alternativ. @returns {HTMLElement[]} */
      function more() {
        if (OWN[s.tool]) return OWN[s.tool].more ? OWN[s.tool].more() : [];
        if (s.tool !== 'dormer') return [];
        const o = st.dormer;
        return ['overhang', 'wall'].map((key) => kit.num(t(`model.edit.dormer.${key}`), o[key], attr('dormer', key), (v) => { o[key] = v; }, key === 'overhang'));
      }
      /** What the tool makes by the choices in it, when that has a name of its own; '' for the tool's. */
      const named = () => (OWN[s.tool] && OWN[s.tool].named ? OWN[s.tool].named() : '');
      /** The key of what to click next. */
      const step = () => (OWN[s.tool] && OWN[s.tool].step ? OWN[s.tool].step() : s.tool === 'dormer' ? 'model.edit.dormer.pick' : OUTLINED.includes(s.tool) ? (s.outline.length >= 3 ? 'model.edit.grossarea.close' : s.outline.length ? 'model.edit.slab.next' : `model.edit.${s.tool}.first`) : `model.edit.${s.tool}.${s.base ? (s.tool === 'ramp' && st.ramp.by === 'slope' ? 'toward' : 'second') : 'first'}`);
      /** Why the tool can make nothing in this model whatever is pressed (a line for road and track before IFC 4.3), '' when it can. */
      const barred = () => (BARRED.includes(s.tool) ? lines.barred() : '');
      /** The choices that shape what the tool makes, for the line at the bottom of the view. @param {(key: string, value: any) => string} say */
      function choices(say) {
        if (OWN[s.tool]) return OWN[s.tool].choices(say);
        if (s.tool === 'grossarea') return [];
        if (s.tool === 'roomoutline') return [[st.roomoutline.number.trim(), st.roomoutline.name.trim()].filter(Boolean).join(' ')];
        const o = st[s.tool];
        if (s.tool === 'curtain_wall') return [say('model.edit.curtain_wall.height', o.height), ...(o.by === 'size' ? [say('model.edit.curtain_wall.bayWidth', o.bayWidth)] : [t('model.edit.curtain_wall.fields', { bays: o.bays, rows: o.rows })])];
        if (s.tool === 'ramp') { const rise = riseOf(); return [rise !== null ? say('model.edit.ramp.rise', rise) : '', o.by === 'slope' ? `1:${fmt(o.slope, 1)}` : '', say('model.edit.ramp.width', o.width), ...kit.flights.choices('ramp')]; }
        return [t('model.edit.dormer.shape.' + o.shape), say('model.edit.dormer.width', o.width)];
      }
      return { state: Object.assign(st, { portal: portal.state, trim: trim.state, fitout: fitout.state, rebar: paths.rebar.state, copyin: copyIn.state, placetype: placeType.state, house: ownHouse.state, flat: flat.state, flatin: flatIn.state, walldims: wallDims.state, devices: devices.state, analysis: paths.analysis.state, ...lines.state }), lines, pipe, trim, paths, copyIn, placeType, wallDims, edges: edgeRound.create(kit), devices, boreholes, is, place, dormer, sketch, fields, more, step, barred, choices, named };
    }
    return { TOOLS, LINED, OUTLINED, PATHS, PLACED, CLASSES, ICONS, create, sideOf, sideOfStep, inside };
  });
})();

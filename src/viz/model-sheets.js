// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The model's own drawings (PLAN 28.6, fas 9; B-106 C3 L2): a floor plan per storey, two sections through the building and its four
 * elevations (data/model-elevations), drawn by
 * the app from the model, since IfcOpenShell's drawing (ifcopenshell.draw) needs OpenCASCADE's hidden-line removal, which the browser's
 * build lacks (LD-159). A floor plan is what is cut 1.2 m above the storey's floor, as the light drawings have it (data/photo-plans),
 * with the rooms (IfcSpace) named and their floor areas, the overall measures, every wall's length along its axis, the doors' leaves
 * and swings after their OperationType, the doors' and windows' tags (data/ifc-step's plan) and where the sections are cut; a section is the same
 * cut made upright through the middle of the building, with the storeys' levels. Each is an A3 sheet of viz/plan-sheet (frame, scale,
 * scale bar, north arrow turned to the model's north and title block), marked with the model file's SHA-256 as the site plan is, so
 * that a drawing can be shown to say what the model says. Nothing is drawn beside the model and nothing leaves the computer.
 * K7 (B-143): which drawings there are and how each is made (cut height, section line, view depth, phase, rule, labels, document)
 * is the model dataset's definition (data/model-drawings); what is seen below a plan's cut or beyond a section's is drawn thin, far
 * to near (data/model-elevations); lines are weighted by IFC class, inked after Pset_*Common.Status (new red, to be demolished
 * yellow and dashed, as Swedish permit drawings have them; a demolition plan leaves out the new) and what is cut is hatched after
 * its material; a plan has chains of measures along its outer sides past the openings, and a section and an elevation the heights
 * of the storeys; the title block takes the project, the building and the chosen IfcDocumentInformation. Out as PDF or SVG.
 * B-147: each sheet also says how IFC holds its drawing (ifc-model-ops 1.37.0's create_drawing: camera, view volume, scale and
 * labels), and ifcStepsOf turns the definition into steps for the model's change set, with the materials' hatching.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-sheets', ['data/model-plans', 'data/photo-plans', 'data/model-elevations', 'data/model-drawings', 'data/model', 'analysis/schedule', 'engines/ifc', 'viz/model-draw', 'viz/plan-sheet', 'viz/theme', 'ui/i18n'], (modelPlans, plansMod, elevations, drawingsMod, model, schedule, ifc, draw, planSheet, theme, i18n) => {
    const t = (k, p) => i18n.t(k, p);
    /** The scales a drawing is made in, the largest that holds it first (building drawings are 1:50 or 1:100, a large house 1:200). */
    const SCALES = [50, 100, 200, 400, 500, 1000];
    /** Metres around the building on the sheet, for the measures and the section marks. */
    const MARGIN = 2;
    /** Millimetres of the frame kept free below the drawing for the declaration, and at the sides. */
    const FREE_BELOW = 50; const FREE_SIDES = 20;
    /** The wall's line on the paper (mm): what is cut is drawn heavy, as building drawings do. */
    const LINE_CUT = 0.5;
    const LINE_ROOM = 0.13;
    /** The paper under the drawing, where what is seen or cut hides what lies behind it. */
    const PAPER = '#ffffff';
    /** Line weights on the paper (mm) by IFC class (the app's drawing style), for what is cut and what is seen. */
    const WEIGHTS = [
      { re: /wall|column|slab|beam|footing|roof|pile|member|plate|chimney|stair|ramp/i, cut: 0.5, seen: 0.25 },
      { re: /door|window|railing|covering/i, cut: 0.25, seen: 0.18 },
    ];
    const FINE = { cut: 0.18, seen: 0.13 };
    /** The hatching of what is cut by its material's name (Swedish or English): its lines' angles and spacing on the paper (mm), or solid. */
    const HATCHES = [
      { id: 'concrete', re: /betong|concrete|cement/i, angles: [45, 135], gap: 1.6 },
      { id: 'masonry', re: /tegel|brick|block|murverk|masonry|sten|stone/i, angles: [45], gap: 1 },
      { id: 'wood', re: /trä|timber|wood|lumber|plywood|osb|gran|furu/i, angles: [135], gap: 2 },
      { id: 'insulation', re: /isolering|insulation|mineralull|wool|cellplast/i, angles: [45, 135], gap: 3.2 },
      { id: 'steel', re: /stål|steel|metal|alumin/i, solid: true },
    ];
    /** The door and window classes, whose labels a plan shows. */
    const OPENINGS = ['IFCDOOR', 'IFCWINDOW', 'IFCDOORSTANDARDCASE', 'IFCWINDOWSTANDARDCASE'];
    /**
     * How an element is drawn: its weights by class, its ink by its Status (new, to be demolished, else the ink), dashed when it is to
     * be demolished, and the hatching of its cut by its material. @param {{cls: string, status: string, material: string}|undefined} el
     * @param {{ink: string, new: string, demolish: string}} inks
     */
    function styleOf(el, inks) {
      const w = (el && WEIGHTS.find((x) => x.re.test(el.cls))) || FINE;
      const status = el ? el.status : '';
      const mark = status === 'DEMOLISH' ? 'demolish' : status === 'NEW' || status === 'TEMPORARY' ? 'new' : '';
      return { cut: w.cut, seen: w.seen, mark, color: mark ? inks[mark] : inks.ink, dash: mark === 'demolish' ? [1.6, 0.9] : [],
        hatch: (el && el.material && HATCHES.find((x) => x.re.test(el.material))) || null };
    }
    /** Whether a drawing of a phase shows an element: a demolition plan leaves out the new, a plan of the new what is to be demolished. */
    function shows(el, phase) {
      const s = el ? el.status : '';
      return phase === 'demolition' ? s !== 'NEW' && s !== 'TEMPORARY' : phase === 'new' ? s !== 'DEMOLISH' : true;
    }
    const num = (v, d = 1) => i18n.formatNumber(v, { minimumFractionDigits: d, maximumFractionDigits: d });
    const signed = (v) => (v >= 0 ? '+' : '−') + num(Math.abs(v), 2);
    const mm = (metres) => i18n.formatNumber(Math.round(metres * 1000), { maximumFractionDigits: 0 });

    /** The floor area of a room seen from above: the sum of its triangles (x, y pairs), in m². @param {number[]} tris */
    function areaOf(tris) {
      let sum = 0;
      for (let i = 0; i + 5 < tris.length; i += 6) sum += Math.abs((tris[i + 2] - tris[i]) * (tris[i + 5] - tris[i + 1]) - (tris[i + 4] - tris[i]) * (tris[i + 3] - tris[i + 1])) / 2;
      return sum;
    }
    /** Where a room's name stands: the middle of its area, or of its largest triangle when the middle falls outside it (an L). */
    function middleOf(tris) {
      let a = 0; let x = 0; let y = 0; let best = null;
      const inside = (px, py, i) => {
        const s = (ax, ay, bx, by) => (px - bx) * (ay - by) - (ax - bx) * (py - by);
        const d1 = s(tris[i], tris[i + 1], tris[i + 2], tris[i + 3]); const d2 = s(tris[i + 2], tris[i + 3], tris[i + 4], tris[i + 5]); const d3 = s(tris[i + 4], tris[i + 5], tris[i], tris[i + 1]);
        return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
      };
      for (let i = 0; i + 5 < tris.length; i += 6) {
        const w = areaOf(tris.slice(i, i + 6));
        const cx = (tris[i] + tris[i + 2] + tris[i + 4]) / 3; const cy = (tris[i + 1] + tris[i + 3] + tris[i + 5]) / 3;
        a += w; x += w * cx; y += w * cy;
        if (!best || w > best.w) best = { w, c: [cx, cy] };
      }
      if (!a || !best) return null;
      const c = [x / a, y / a];
      for (let i = 0; i + 5 < tris.length; i += 6) if (inside(c[0], c[1], i)) return c;
      return best.c;
    }
    /** The box [x0, y0, x1, y1] of flat segments (x1, y1, x2, y2, …), or null. @param {number[]} segs */
    function boxOfSegments(segs) {
      if (!segs || segs.length < 4) return null;
      const b = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i + 1 < segs.length; i += 2) { b[0] = Math.min(b[0], segs[i]); b[1] = Math.min(b[1], segs[i + 1]); b[2] = Math.max(b[2], segs[i]); b[3] = Math.max(b[3], segs[i + 1]); }
      return b;
    }
    /** The A3 sheet's frame for the drawing (mm), as viz/plan-sheet lays it out. */
    function frame() {
      const P = planSheet.PAPERS.A3;
      return { w: P.w - P.left - P.right - P.gap - P.column, h: P.h - P.top - P.bottom };
    }
    /** The largest scale (smallest denominator) at which an extent in metres and its margin fit the frame with room for the declaration. */
    function scaleFor(ext) {
      const f = frame();
      const w = Math.max(1, ext[2] - ext[0]) + 2 * MARGIN; const h = Math.max(1, ext[3] - ext[1]) + 2 * MARGIN;
      return SCALES.find((s) => (w * 1000) / s <= f.w - 2 * FREE_SIDES && (h * 1000) / s <= f.h - FREE_BELOW) || SCALES[SCALES.length - 1];
    }
    /** The focus that centres the drawing in what is left above the declaration, at a scale. */
    function focusOf(ext, scale) {
      const shift = ((FREE_BELOW / 2) * scale) / 1000;
      return [ext[0] - MARGIN, ext[1] - MARGIN - shift, ext[2] + MARGIN, ext[3] + MARGIN - shift];
    }
    /** A document's Status (IfcDocumentStatusEnum) in words. */
    const DOC_STATUS = ['DRAFT', 'FINALDRAFT', 'FINAL', 'REVISION'];
    /**
     * The title block's rows: the kind of drawing, the model, its project and building, what is drawn, the chosen document's
     * identification, name, revision, status and date (IfcDocumentInformation), the file and its SHA-256, the day.
     */
    function titleOf(kind, what, facts) {
      const doc = facts.doc;
      const status = doc && doc.status ? (DOC_STATUS.includes(doc.status) ? t('drawing.doc.status.' + doc.status.toLowerCase()) : doc.status) : '–';
      return [
        { text: kind.toLocaleUpperCase(i18n.locale()), size: 'status', bold: true, gap: 1 },
        { text: String(facts.model || ''), size: 'name', bold: true, gap: 1 },
        ...(facts.project && facts.project !== facts.model ? [{ text: t('drawing.project', { name: String(facts.project) }) }] : []),
        ...(facts.building ? [{ text: t('drawing.building', { name: String(facts.building) }) }] : []),
        { text: what, gap: 1 },
        ...(doc ? [{ text: [doc.identification, doc.name].filter(Boolean).join(' '), bold: true },
          { text: t('drawing.doc.revision', { revision: doc.revision || '–', status, date: doc.date || '–' }), gap: 1 }] : []),
        { text: t('siteplan.file', { file: String(facts.file || '') }) },
        { text: t('siteplan.sha', { sha: String(facts.sha256 || '').slice(0, 16) }), gap: 1 },
        { text: t('plan.sheet.printed', { date: facts.date }), gap: 1.5 },
        { text: t('drawing.law'), size: 'small', gap: 1 },
      ];
    }
    /** The declaration bottom left: drawn from the model, its coordinates and measures, its north and how it is cut. */
    function declarationOf(north, cut) {
      const from = north && north.from === 'map' ? 'map' : north && north.from === 'true_north' ? 'true_north' : 'model';
      return [t('drawing.decl'), t('drawing.decl.coords'), ...(north === false ? [] : [t('drawing.decl.north.' + from)]), cut];
    }

    // ---- the drawing as IFC holds one (B-147, ifc-model-ops 1.37.0's create_drawing) ---------------------------------------------
    /** A label's height on the paper (mm), and the width of a character as a share of it, for its IfcTextLiteralWithExtent. */
    const LABEL_MM = 2.5; const CHAR_SHARE = 0.6;
    /** The view volume's largest side (the catalogue's max_drawing_extent) and the least depth one may have (metres). */
    const MOST = 10000; const LEAST = 0.01;
    const mmRound = (v) => Math.round(v * 1000) / 1000 || 0;
    const box3 = (v) => v.map(mmRound);
    /** A volume of the sheet's extent and margin, from near to far, within the catalogue's limits. */
    const volumeOf = (ext, far) => ({ width: mmRound(Math.min(MOST, ext[2] - ext[0] + 2 * MARGIN)), height: mmRound(Math.min(MOST, ext[3] - ext[1] + 2 * MARGIN)), near: 0, far: mmRound(Math.min(MOST, Math.max(LEAST, far))) });
    /** A label's extent [width, height] in metres at a scale. */
    const extentOf = (text, scale) => { const h = (LABEL_MM * scale) / 1000; return [mmRound(Math.max(h, String(text).length * CHAR_SHARE * h)), mmRound(h)]; };
    /**
     * A floor plan as create_drawing takes it: looking down from the cut, the drawing's right the model's X, its volume the sheet's
     * extent with its margins down to `depth` below the cut, its labels the doors' and windows' as the sheet places them; in the
     * storey's coordinates when its frame is known (data/ifc-step's plan), else in the project's.
     * @param {{name: string, floor: number}} storey @param {number[]} ext [x0, y0, x1, y1] in the model's coordinates @param {number} scale
     * @param {{cut: number, depth: number, frame?: {origin: number[], angle: number}|null, labels?: Array<{element: (string|number), text: string, at: number[]}>}} o
     */
    function planIfcOf(storey, ext, scale, o) {
      const z = storey.floor + o.cut;
      const f = o.frame || null;
      const c = f ? Math.cos(f.angle) : 1; const s = f ? Math.sin(f.angle) : 0;
      const local = (p) => (f ? [c * (p[0] - f.origin[0]) + s * (p[1] - f.origin[1]), -s * (p[0] - f.origin[0]) + c * (p[1] - f.origin[1]), p[2] - f.origin[2]] : p);
      const centre = [(ext[0] + ext[2]) / 2, (ext[1] + ext[3]) / 2, z];
      return {
        target_view: 'PLAN_VIEW', target_scale: scale, storey: f ? storey.name : null,
        camera: { location: box3(local(centre)), axis: [0, 0, -1], ref_direction: box3([c, -s, 0]) },
        volume: volumeOf(ext, o.depth),
        labels: (o.labels || []).map((l) => ({ element: l.element, text: l.text, position: box3(local([l.at[0], l.at[1], z])), extent: extentOf(l.text, scale) })),
      };
    }
    /**
     * A section as create_drawing takes it, in the project's coordinates: 'y' at Y = at looking toward +Y (its right +X), 'x' at
     * X = at looking toward −X (its right +Y), the camera on the cut and the volume the sheet's extent with its margins, `far` beyond.
     * @param {'x'|'y'} axis @param {number} at @param {number[]} ext [u0, z0, u1, z1] @param {number} scale @param {number} far
     */
    function sectionIfcOf(axis, at, ext, scale, far) {
      const u = (ext[0] + ext[2]) / 2; const v = (ext[1] + ext[3]) / 2;
      return { target_view: 'SECTION_VIEW', target_scale: scale, storey: null,
        camera: axis === 'y' ? { location: box3([u, at, v]), axis: [0, 1, 0], ref_direction: [1, 0, 0] } : { location: box3([at, u, v]), axis: [-1, 0, 0], ref_direction: [0, 1, 0] },
        volume: volumeOf(ext, far), labels: [] };
    }
    /** How each side's elevation sees the model: its view direction, its right, and the world's axis and sign of the sheet's u. */
    const SEEN = {
      '-y': { axis: [0, 1, 0], right: [1, 0, 0] }, '+x': { axis: [-1, 0, 0], right: [0, 1, 0] },
      '+y': { axis: [0, -1, 0], right: [-1, 0, 0] }, '-x': { axis: [1, 0, 0], right: [0, -1, 0] },
    };
    /**
     * An elevation as create_drawing takes it, in the project's coordinates: the camera outside the model's box on its side, looking
     * across it, the volume the sheet's extent with its margins through the whole box.
     * @param {string} side @param {number[]} ext [u0, z0, u1, z1] as data/model-elevations gives it @param {number} scale
     * @param {{min: number[], max: number[]}} box the model's box
     */
    function elevationIfcOf(side, ext, scale, box) {
      const seen = SEEN[side] || SEEN['-y'];
      const u = (ext[0] + ext[2]) / 2; const v = (ext[1] + ext[3]) / 2;
      // The sheet's u along the drawing's right: x for −Y, y for +X, −x for +Y, −y for −X.
      const k = seen.axis[0] !== 0 ? 0 : 1;  // the axis the camera looks along
      const back = seen.axis[k] > 0 ? box.min[k] - MARGIN : box.max[k] + MARGIN;
      const location = [0, 0, v];
      location[1 - k] = u * (seen.right[1 - k] || 1);
      location[k] = back;
      return { target_view: 'ELEVATION_VIEW', target_scale: scale, storey: null, camera: { location: box3(location), axis: seen.axis.slice(), ref_direction: seen.right.slice() },
        volume: volumeOf(ext, box.max[k] - box.min[k] + 2 * MARGIN), labels: [] };
    }

    // ---- what the plan reads of the file (data/ifc-step's plan) -----------------------------------------------------------------
    /** A point of a storey's plane [x, y] in the model's coordinates, as viz/ol-storey's toWorld. */
    function worldOf(frame, q) {
      const c = Math.cos(frame.angle); const s = Math.sin(frame.angle);
      return [frame.origin[0] + c * q[0] - s * q[1], frame.origin[1] + s * q[0] + c * q[1]];
    }
    /**
     * Every wall's length on a storey, as lines in the model's coordinates: along its axis (IFC's Axis representation), or along the
     * longer middle line of a body that is a rectangle in plan. Shorter than 0.3 m is not measured.
     * @param {any} step a storey of data/ifc-step's plan @returns {Array<{a: number[], b: number[], length: number}>}
     */
    function wallLinesOf(step) {
      if (!step) return [];
      const frame = step.frame || { origin: [0, 0, 0], angle: 0 };
      const wall = (x) => /wall/i.test(String(x.type || ''));
      const out = [];
      const push = (p, q) => { const length = Math.hypot(q[0] - p[0], q[1] - p[1]); if (length >= 0.3) out.push({ a: worldOf(frame, p), b: worldOf(frame, q), length }); };
      const axed = new Set();
      for (const ax of (step.axes || []).filter(wall)) {
        if (!Array.isArray(ax.pts) || ax.pts.length < 2) continue;
        axed.add(ax.id);
        for (let i = 0; i + 1 < ax.pts.length; i++) push(ax.pts[i], ax.pts[i + 1]);
      }
      for (const o of (step.outlines || []).filter((x) => wall(x) && !axed.has(x.id))) {
        const ring = (o.rings || [])[0] || [];
        const pts = ring.length === 5 && Math.hypot(ring[4][0] - ring[0][0], ring[4][1] - ring[0][1]) < 1e-6 ? ring.slice(0, 4) : ring;
        if (pts.length !== 4) continue;
        const e = (i) => Math.hypot(pts[(i + 1) % 4][0] - pts[i][0], pts[(i + 1) % 4][1] - pts[i][1]);
        const long = e(0) >= e(1) ? 0 : 1;
        const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        // The middle line runs between the middles of the two short sides.
        push(mid(pts[(long + 1) % 4], pts[(long + 2) % 4]), mid(pts[(long + 3) % 4], pts[long]));
      }
      return out;
    }
    /** The leaves of a door after its OperationType: hinge at 0 or 1 of the width, the share of the width, the sides it swings to. */
    const LEAVES = {
      SINGLE_SWING_LEFT: [{ hinge: 0, share: 1, sides: [1] }], SINGLE_SWING_RIGHT: [{ hinge: 1, share: 1, sides: [1] }],
      DOUBLE_SWING_LEFT: [{ hinge: 0, share: 1, sides: [1, -1] }], DOUBLE_SWING_RIGHT: [{ hinge: 1, share: 1, sides: [1, -1] }],
      DOUBLE_DOOR_SINGLE_SWING: [{ hinge: 0, share: 0.5, sides: [1] }, { hinge: 1, share: 0.5, sides: [1] }],
      DOUBLE_DOOR_DOUBLE_SWING: [{ hinge: 0, share: 0.5, sides: [1, -1] }, { hinge: 1, share: 0.5, sides: [1, -1] }],
    };
    /**
     * The doors and windows of a storey as lines to draw in the model's coordinates: a door's leaf from its hinge, open square to the
     * opening, and its swing as an arc back to where it closes, on the side it opens to (+y in the door's frame, IFC's and
     * data/ifc-model-ops' convention: a *_LEFT door has its hinges at x = 0); a sliding door a line along its opening; and each one's
     * tag (or name) beside its opening, on either side (`at`, the sheet takes the one toward the building's middle). An OperationType
     * the drawing does not know gives the tag only.
     * @param {any} step a storey of data/ifc-step's plan
     * @returns {Array<{id: number, label: string, kind: string, operation: string|null, leaves: number, lines: number[][][], at: number[][]}>}
     */
    function fillsOf(step) {
      if (!step) return [];
      const frame = step.frame || { origin: [0, 0, 0], angle: 0 };
      const outlines = new Map((step.outlines || []).map((o) => [o.id, o]));
      return (step.fills || []).map((f) => {
        const c = Math.cos(f.angle || 0); const s = Math.sin(f.angle || 0);
        const toPlan = (x, y) => [f.origin[0] + c * x - s * y, f.origin[1] + s * x + c * y];
        const local = (p) => { const dx = p[0] - f.origin[0]; const dy = p[1] - f.origin[1]; return [c * dx + s * dy, -s * dx + c * dy]; };
        // The opening's width and the panel's face (the far side of the lining) from the outline, when the file has one.
        const ring = outlines.has(f.id) ? [].concat(...outlines.get(f.id).rings).map(local) : [];
        const width = Number(f.width) > 0 ? Number(f.width) : ring.length ? Math.max(...ring.map((p) => p[0])) - Math.min(...ring.map((p) => p[0])) : 0;
        const depth = ring.length ? Math.max(0, Math.max(...ring.map((p) => p[1]))) : 0;
        const door = /door/i.test(String(f.type || ''));
        const op = f.operation ? String(f.operation) : null;
        const lines = [];
        // The tag inside, clear of the leaves: inside the first leaf's swing when the door has one, else just past the opening.
        let inside = [width / 2, depth + 0.3];
        if (door && width > 0) {
          for (const leaf of LEAVES[op || ''] || []) {
            const len = width * leaf.share; const hx = leaf.hinge * width; const toward = leaf.hinge ? -1 : 1;
            if (lines.length === 0) inside = [hx + toward * 0.42 * len, depth + 0.42 * len];
            for (const side of leaf.sides) {
              const y0 = side > 0 ? depth : 0;
              lines.push([toPlan(hx, y0), toPlan(hx, y0 + side * len)]);
              const arc = [];
              for (let i = 0; i <= 16; i++) { const tt = (i / 16) * (Math.PI / 2); arc.push(toPlan(hx + toward * len * Math.sin(tt), y0 + side * len * Math.cos(tt))); }
              lines.push(arc);
            }
          }
          if (op && /SLIDING/.test(op)) lines.push([toPlan(0, depth + 0.05), toPlan(width, depth + 0.05)]);
        }
        const label = String(f.tag || f.name || '');
        // `ends`: the opening's ends at its placement, in the model's coordinates, for the chains of measures.
        return { id: f.id, guid: f.guid || null, label, kind: door ? 'door' : 'window', operation: op, leaves: (LEAVES[op || ''] || []).length,
          ends: width > 0 ? [worldOf(frame, toPlan(0, 0)), worldOf(frame, toPlan(width, 0))] : null,
          lines: lines.map((l) => l.map((p) => worldOf(frame, p))), at: [worldOf(frame, toPlan(inside[0], inside[1])), worldOf(frame, toPlan(width / 2, -0.3))] };
      });
    }

    // ---- drawing on the sheet ------------------------------------------------------------------------------------------------
    function stroke(ctx, segs, toMm, width, color = '#000000', dash = []) {
      if (!segs || segs.length < 4) return;
      ctx.setLineDash(dash); ctx.lineWidth = width; ctx.strokeStyle = color; ctx.lineCap = dash.length ? 'butt' : 'round';
      ctx.beginPath();
      for (let i = 0; i + 3 < segs.length; i += 4) { const a = toMm([segs[i], segs[i + 1]]); const b = toMm([segs[i + 2], segs[i + 3]]); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      ctx.stroke();
      ctx.lineCap = 'butt'; ctx.setLineDash([]);
    }
    /**
     * The closed rings of a cut (segments x1, y1, x2, y2, … rounded to centimetres, as data/photo-plans cuts them), chained end to end;
     * what does not close is left out. @param {number[]} segs @returns {number[][][]}
     */
    function ringsOf(segs) {
      const key = (i, e) => segs[i * 4 + e * 2] + ',' + segs[i * 4 + e * 2 + 1];
      const n = Math.floor(segs.length / 4); const used = new Uint8Array(n); const ends = new Map();
      for (let i = 0; i < n; i++) for (const e of [0, 1]) { const k = key(i, e); const l = ends.get(k); if (l) l.push(i); else ends.set(k, [i]); }
      const rings = [];
      for (let s = 0; s < n; s++) {
        if (used[s]) continue;
        used[s] = 1;
        const ring = [[segs[s * 4], segs[s * 4 + 1]]]; const first = key(s, 0); let at = key(s, 1); let next = s; let end = 1;
        while (at !== first) {
          ring.push([segs[next * 4 + end * 2], segs[next * 4 + end * 2 + 1]]);
          next = (ends.get(at) || []).find((i) => !used[i]);
          if (next === undefined) break;
          used[next] = 1; end = key(next, 0) === at ? 1 : 0; at = key(next, end);
        }
        if (at === first && ring.length >= 3) rings.push(ring);
      }
      return rings;
    }
    /** A hatching as an SVG pattern in its ink (solid steel is the ink itself); null where the context has no vector patterns. */
    function hatchOf(ctx, hatch, color) {
      if (hatch.solid) return color;
      if (!ctx.vectorPattern) return null;
      const g = hatch.gap;
      return ctx.vectorPattern(g, (c) => {
        c.strokeStyle = color; c.lineWidth = 0.09; c.beginPath();
        // Each line drawn into the tiles beside too, so that the corners meet.
        for (const a of hatch.angles) for (const o of [-g, 0, g]) { if (a === 45) { c.moveTo(o, g); c.lineTo(o + g, 0); } else { c.moveTo(o, 0); c.lineTo(o + g, g); } }
        c.stroke();
      });
    }
    /**
     * What is seen (an elevation, what lies below a plan's cut or beyond a section's): far to near, each element's face on the paper
     * and its edges in its style, `thin` the heaviest line it may have.
     */
    function drawSeen(ctx, toMm, elements, style, thin = Infinity) {
      for (const e of elements) {
        const s = style(e.id);
        if (e.tris.length) {
          ctx.fillStyle = PAPER; ctx.beginPath();
          for (let i = 0; i + 5 < e.tris.length; i += 6) {
            const a = toMm([e.tris[i], e.tris[i + 1]]); const c = toMm([e.tris[i + 2], e.tris[i + 3]]); const d = toMm([e.tris[i + 4], e.tris[i + 5]]);
            ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath();
          }
          ctx.fill();
        }
        stroke(ctx, e.edges, toMm, Math.min(thin, s.seen), s.color, s.dash);
      }
    }
    /** What is cut: each element's rings on the paper and hatched after its material, then its lines in its style, one path per style. */
    function drawCut(ctx, toMm, cuts, style) {
      const patterns = new Map(); const groups = new Map();
      for (const c of cuts) {
        const s = style(c.id);
        const rings = ringsOf(c.segments);
        const path = () => { ctx.beginPath(); for (const r of rings) { r.forEach((p, i) => { const q = toMm(p); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); } };
        if (rings.length) { path(); ctx.fillStyle = PAPER; ctx.fill(); }
        if (rings.length && s.hatch) {
          const k = s.hatch.id + s.color;
          if (!patterns.has(k)) patterns.set(k, hatchOf(ctx, s.hatch, s.color));
          if (patterns.get(k)) { path(); ctx.fillStyle = patterns.get(k); ctx.fill(); }
        }
        const gk = s.cut + '|' + s.color + '|' + s.dash.join(',');
        const g = groups.get(gk) || groups.set(gk, { s, segs: [] }).get(gk);
        for (const v of c.segments) g.segs.push(v);
      }
      for (const g of groups.values()) stroke(ctx, g.segs, toMm, g.s.cut, g.s.color, g.s.dash);
    }
    /**
     * The chains of measures along the outer sides of a plan's box: from corner to corner past the ends of the openings that lie in
     * that side (within 0.8 m of it and along it), one per side that has any. @param {any[]} fills fillsOf's @param {number[]} ext
     * @returns {Array<{side: string, at: number[]}>} the side ('-y', '-x', '+y', '+x') and the positions along it (m)
     */
    function chainsOf(fills, ext) {
      const sides = [{ side: '-y', along: 0, line: ext[1] }, { side: '-x', along: 1, line: ext[0] }, { side: '+y', along: 0, line: ext[3] }, { side: '+x', along: 1, line: ext[2] }];
      return sides.map((s) => {
        const lo = ext[s.along]; const hi = ext[s.along + 2]; const across = 1 - s.along; const at = [];
        for (const f of fills) {
          if (!f.ends || f.ends.some((p) => Math.abs(p[across] - s.line) > 0.8) || Math.abs(f.ends[0][s.along] - f.ends[1][s.along]) < 0.1) continue;
          for (const p of f.ends) if (p[s.along] > lo + 0.005 && p[s.along] < hi - 0.005) at.push(p[s.along]);
        }
        const list = [lo, hi, ...at].sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 0.005);
        return at.length ? { side: s.side, at: list } : null;
      }).filter(Boolean);
    }
    /** A chain drawn outside its side, `off` mm out: each step measured, the way round that puts the measure outside. */
    function drawChain(ctx, toMm, chain, ext, off, h) {
      const pt = (v) => (chain.side === '-y' ? [v, ext[1]] : chain.side === '+y' ? [v, ext[3]] : chain.side === '-x' ? [ext[0], v] : [ext[2], v]);
      // Bottom and right run with the axis, top and left against it, so that the measure's normal points out.
      const back = chain.side === '+y' || chain.side === '-x';
      for (let i = 0; i + 1 < chain.at.length; i++) {
        const a = pt(chain.at[i]); const b = pt(chain.at[i + 1]);
        measure(ctx, toMm(back ? b : a), toMm(back ? a : b), off, mm(chain.at[i + 1] - chain.at[i]), h);
      }
    }
    /** The storeys' heights as a chain on the left of a section or an elevation, from the lowest floor to the top. */
    function heightsOf(levels, ext) {
      const list = [...levels.map((l) => l.floor), ext[1], ext[3]].filter((v) => v >= ext[1] - 1e-6 && v <= ext[3] + 1e-6).sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 0.005);
      return list.length >= 2 ? { side: '-x', at: list } : null;
    }
    /** A measure between two points on the paper (mm) with ticks, its text along it, `off` mm to the side of the measured line. */
    function measure(ctx, p, q, off, text, h) {
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const nx = -(q[1] - p[1]) / len; const ny = (q[0] - p[0]) / len;
      const a = [p[0] + nx * off, p[1] + ny * off]; const b = [q[0] + nx * off, q[1] + ny * off];
      ctx.setLineDash([]); ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = '#000000'; ctx.fillStyle = '#000000';
      ctx.beginPath();
      // Extension lines from the building to the measure, and a slash at each end, as building drawings mark them.
      for (const [from, to] of [[p, a], [q, b]]) { ctx.moveTo(from[0] + nx * 1.5 * Math.sign(off), from[1] + ny * 1.5 * Math.sign(off)); ctx.lineTo(to[0] + nx * 1.2 * Math.sign(off), to[1] + ny * 1.2 * Math.sign(off)); }
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      const ux = (q[0] - p[0]) / len; const uy = (q[1] - p[1]) / len;
      for (const e of [a, b]) { ctx.moveTo(e[0] - (ux + nx) * 0.9, e[1] - (uy + ny) * 0.9); ctx.lineTo(e[0] + (ux + nx) * 0.9, e[1] + (uy + ny) * 0.9); }
      ctx.stroke();
      let angle = Math.atan2(q[1] - p[1], q[0] - p[0]);
      if (angle > Math.PI / 2) angle -= Math.PI; else if (angle <= -Math.PI / 2) angle += Math.PI;
      ctx.save(); ctx.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); ctx.rotate(angle);
      ctx.font = h.font(h.SIZE.small); ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText(text, 0, -0.6);
      ctx.restore();
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
    /** A section's mark on the plan: a dash-dot line across, its letter at each end and an arrow the way it looks. */
    function sectionMark(ctx, toMm, s, ext, h) {
      const over = MARGIN * 0.7;
      const ends = s.axis === 'y' ? [[ext[0] - over, s.at], [ext[2] + over, s.at]] : [[s.at, ext[1] - over], [s.at, ext[3] + over]];
      const a = toMm(ends[0]); const b = toMm(ends[1]);
      ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = '#000000'; ctx.fillStyle = '#000000';
      ctx.setLineDash([6, 1.2, 0.8, 1.2]);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      ctx.setLineDash([]);
      // A section along the model's X looks to +Y (up on the sheet); one along Y looks to −X (left).
      const look = s.axis === 'y' ? [0, -1] : [-1, 0];
      ctx.font = h.font(h.SIZE.head, true); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const e of [a, b]) {
        ctx.beginPath(); ctx.moveTo(e[0], e[1]); ctx.lineTo(e[0] + look[0] * 4, e[1] + look[1] * 4); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(e[0] + look[0] * 5.2, e[1] + look[1] * 5.2); ctx.lineTo(e[0] + look[0] * 3.4 - look[1] * 1, e[1] + look[1] * 3.4 + look[0] * 1); ctx.lineTo(e[0] + look[0] * 3.4 + look[1] * 1, e[1] + look[1] * 3.4 - look[0] * 1); ctx.closePath(); ctx.fill();
        ctx.fillText(s.id, e[0] - look[0] * 3, e[1] - look[1] * 3);
      }
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }

    /** The ink without a definition: what the sheets drew before styles (black), and no element marked. */
    const PLAIN = () => ({ cut: LINE_CUT, seen: LINE_VIEW, mark: '', color: '#000000', dash: [], hatch: null });
    /**
     * The declaration's line for a phase, or for the marks when everything is shown and something is marked, and for the phases of
     * the work whose elements alone are shown (B3). @param {string} phase @param {boolean} marked @param {string[]} [phases]
     */
    function phaseLine(phase, marked, phases) {
      const only = phases && phases.length ? t('drawing.decl.phases', { names: phases.join(', ') }) : null;
      const line = phase ? t('drawing.decl.phase.' + phase) : marked ? t('drawing.decl.status') : null;
      return [line, only].filter(Boolean).join(' ') || null;
    }
    /**
     * The options of viz/plan-sheet.build for a storey's floor plan.
     * @param {{name: string, floor: number, box: number[], walls: number[], truncated?: boolean, rooms: Array<{name?: string, tris: number[], outline: number[]}>}} storey
     *   a storey of data/photo-plans.build
     * @param {{facts: {model: string, file: string, sha256: string, date: string}, north?: any, sections?: Array<{id: string, axis: 'x'|'y', at: number}>, sheet?: number[], step?: any,
     *   cuts?: Array<{id: number, segments: number[]}>, below?: any[], labels?: Map<number, string>|null, style?: (id: number) => any, shown?: (id: number) => boolean,
     *   cut?: number, depth?: number, phase?: string, phases?: string[]}} o
     *   sections the sections to mark; sheet [n, of] the sheet's number in the set; step the same storey of data/ifc-step's plan, for
     *   the walls' lengths and the doors and windows; cuts each element's cut (else the storey's walls in black); below what is seen
     *   below the cut (data/model-elevations from 'top'); labels the doors' and windows' labels by id (else their tags); style and
     *   shown an element's style and whether it is drawn; cut the cut's height, depth how far below it is seen, phase the drawing's
     */
    function planSheetOf(storey, o) {
      const ext = boxOfSegments(storey.walls) || storey.box;
      const scale = scaleFor(ext);
      const style = o.style || PLAIN;
      const shown = o.shown || (() => true);
      const walls = wallLinesOf(o.step);
      const fills = fillsOf(o.step).filter((f) => shown(f.id)).map((f) => (o.labels ? Object.assign(f, { label: o.labels.get(f.id) || '' }) : f));
      const chains = chainsOf(fills, ext);
      const middle = [(ext[0] + ext[2]) / 2, (ext[1] + ext[3]) / 2];
      const rooms = (storey.rooms || []).map((r) => ({ name: String(r.name || ''), area: Math.round(areaOf(r.tris) * 10) / 10, at: middleOf(r.tris), outline: r.outline }));
      const total = rooms.reduce((s, r) => s + r.area, 0);
      const marked = (o.cuts || []).concat(o.below || []).some((c) => style(c.id).mark);
      const sections = [{ heading: t('drawing.rooms'), lines: rooms.length
        ? [...rooms.map((r) => t('drawing.room', { name: r.name || t('drawing.room.unnamed'), area: num(r.area) })), t('drawing.rooms.total', { area: num(total), n: rooms.length })]
        : [t('drawing.rooms.none')], note: t('drawing.rooms.note') }];
      if (storey.truncated) sections.push({ heading: t('drawing.cut'), lines: [t('drawing.truncated')] });
      const what = t('drawing.storey', { name: storey.name, floor: signed(storey.floor) });
      const north = o.north || { rotation: 0, from: 'model' };
      const cut = typeof o.cut === 'number' ? o.cut : plansMod.CUT;
      const decl = [t('drawing.decl.cut', { cut: num(cut, 2) }), typeof o.depth === 'number' ? t('drawing.decl.below', { depth: num(o.depth, 2) }) : null, phaseLine(o.phase || '', marked, o.phases)].filter(Boolean).join(' ');
      return {
        rows: [], info: {}, title: String(o.facts.model || ''), paper: 'A3', scale, grid: false, ground: [],
        site: {
          focus: focusOf(ext, scale), sections, title: titleOf(t(o.phase === 'demolition' ? 'drawing.plan.demolition' : 'drawing.plan'), what, o.facts), north: Number(north.rotation) || 0,
          declaration: declarationOf(north, decl), page: pageOf(o.sheet),
          draw: (ctx, toMm, h) => {
            if (o.below) drawSeen(ctx, toMm, o.below, style, LINE_VIEW);
            for (const r of rooms) stroke(ctx, r.outline || [], toMm, LINE_ROOM);
            if (o.cuts) drawCut(ctx, toMm, o.cuts, style); else stroke(ctx, storey.walls, toMm, LINE_CUT);
            for (const f of fills) { const s = style(f.id); for (const line of f.lines) stroke(ctx, line.slice(1).flatMap((p, i) => [line[i][0], line[i][1], p[0], p[1]]), toMm, LINE_ROOM, s.color, s.dash); }
            // Each wall's length along its axis, on the side away from the building's middle (outside for the outer walls).
            const mid = toMm(middle);
            for (const w of walls) {
              const a = toMm(w.a); const b = toMm(w.b);
              const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
              const n = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
              const away = ((a[0] + b[0]) / 2 - mid[0]) * n[0] + ((a[1] + b[1]) / 2 - mid[1]) * n[1];
              measure(ctx, a, b, away >= 0 ? 4.5 : -4.5, mm(w.length), h);
            }
            ctx.fillStyle = '#000000'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = h.font(h.SIZE.small, true);
            // The tags inside, toward the building's middle, clear of the walls' measures outside.
            const near = (q) => Math.hypot(q[0] - middle[0], q[1] - middle[1]);
            for (const f of fills) if (f.label) { const p = toMm(near(f.at[0]) <= near(f.at[1]) ? f.at[0] : f.at[1]); ctx.fillText(f.label, p[0], p[1]); }
            for (const s of o.sections || []) sectionMark(ctx, toMm, s, ext, h);
            // The chains past the openings, and the overall measures outside them.
            for (const c of chains) drawChain(ctx, toMm, c, ext, 8, h);
            const out = chains.length ? 12.5 : 8;
            measure(ctx, toMm([ext[0], ext[1]]), toMm([ext[2], ext[1]]), out, mm(ext[2] - ext[0]), h);
            measure(ctx, toMm([ext[0], ext[3]]), toMm([ext[0], ext[1]]), out, mm(ext[3] - ext[1]), h);
            ctx.fillStyle = '#000000'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            for (const r of rooms) {
              if (!r.at) continue;
              const c = toMm(r.at);
              ctx.font = h.font(h.SIZE.body, true); ctx.fillText(r.name || t('drawing.room.unnamed'), c[0], c[1] - 1.6);
              ctx.font = h.font(h.SIZE.small); ctx.fillText(t('drawing.area', { area: num(r.area) }), c[0], c[1] + 1.8);
            }
            ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
          },
        },
        // What the sheet shows, for the tests.
        facts: { scale, rooms: rooms.map((r) => ({ name: r.name, area: r.area })), width: ext[2] - ext[0], depth: ext[3] - ext[1],
          walls: walls.map((w) => Math.round(w.length * 1000)), fills: fills.map((f) => ({ label: f.label, kind: f.kind, operation: f.operation, leaves: f.leaves })),
          chains: chains.map((c) => ({ side: c.side, measures: c.at.slice(1).map((v, i) => Math.round((v - c.at[i]) * 1000)) })),
          cut: (o.cuts || []).length, below: (o.below || []).length, marked, ext },
        // The drawing as IFC holds one (B-147): the labels where the sheet writes them, toward the building's middle.
        ifc: planIfcOf(storey, ext, scale, { cut, depth: typeof o.depth === 'number' ? o.depth : cut, frame: o.step ? o.step.frame : null,
          labels: fills.filter((f) => f.label).map((f) => {
            const near = (q) => Math.hypot(q[0] - middle[0], q[1] - middle[1]);
            return { element: f.guid || f.id, text: f.label, at: near(f.at[0]) <= near(f.at[1]) ? f.at[0] : f.at[1] };
          }) }),
      };
    }
    /**
     * The options of viz/plan-sheet.build for a section: what is cut upright (u, z), with the storeys' levels.
     * @param {{id: string, axis: 'x'|'y', at: number, segments: number[], storeys: Array<{name: string, floor: number}>, truncated?: boolean,
     *   cuts?: Array<{id: number, segments: number[]}>, beyond?: any[], chosen?: boolean, depth?: number, reach?: number}} section
     *   axis 'y' a cut at y = at seen towards +Y (u is x), 'x' a cut at x = at seen towards −X (u is y); cuts each element's cut (else
     *   the segments in black), beyond what is seen beyond the cut, chosen whether the line was chosen (else through the middle), reach how far the model goes beyond the cut
     * @param {{facts: any, sheet?: number[], style?: (id: number) => any, phase?: string, phases?: string[]}} o
     */
    function sectionSheetOf(section, o) {
      const segExt = boxOfSegments(section.segments) || [0, 0, 1, 1];
      const floors = section.storeys.map((s) => s.floor);
      const ext = [segExt[0], Math.min(segExt[1], ...floors), segExt[2], Math.max(segExt[3], ...floors)];
      const scale = scaleFor(ext);
      const style = o.style || PLAIN;
      const name = `${section.id}-${section.id}`;
      const levels = section.storeys.map((s) => ({ name: s.name, floor: s.floor }));
      const heights = section.cuts ? heightsOf(levels, ext) : null;
      const marked = (section.cuts || []).concat(section.beyond || []).some((c) => style(c.id).mark);
      const sections = [{ heading: t('drawing.levels'), lines: levels.length ? levels.map((l) => t('drawing.level', { name: l.name, floor: signed(l.floor) })) : [t('drawing.levels.none')] }];
      if (section.truncated) sections.push({ heading: t('drawing.cut'), lines: [t('drawing.truncated')] });
      const cut = [t(section.axis === 'y' ? 'drawing.decl.section.y' : 'drawing.decl.section.x', { at: num(section.at, 2) }),
        typeof section.depth === 'number' ? t('drawing.decl.beyond', { depth: num(section.depth, 2) }) : null, phaseLine(o.phase || '', marked, o.phases)].filter(Boolean).join(' ');
      return {
        rows: [], info: {}, title: String(o.facts.model || ''), paper: 'A3', scale, grid: false, ground: [],
        site: {
          focus: focusOf(ext, scale), sections, title: titleOf(t('drawing.section', { name }), t(section.chosen ? 'drawing.section.chosen' : 'drawing.section.what', { name }), o.facts), north: false,
          declaration: declarationOf(false, cut), page: pageOf(o.sheet),
          draw: (ctx, toMm, h) => {
            ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = '#000000'; ctx.fillStyle = '#000000';
            ctx.setLineDash([3, 1.5]);
            for (const l of levels) {
              const a = toMm([ext[0] - MARGIN * 0.6, l.floor]); const b = toMm([ext[2] + MARGIN * 0.3, l.floor]);
              ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
            }
            ctx.setLineDash([]);
            if (section.beyond) drawSeen(ctx, toMm, section.beyond, style);
            if (section.cuts) drawCut(ctx, toMm, section.cuts, style); else stroke(ctx, section.segments, toMm, LINE_CUT);
            ctx.fillStyle = '#000000'; ctx.font = h.font(h.SIZE.small); ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
            for (const l of levels) { const b = toMm([ext[2] + MARGIN * 0.3, l.floor]); ctx.fillText(`${l.name} ${signed(l.floor)}`, b[0] + 1, b[1] - 0.4); }
            ctx.textBaseline = 'alphabetic';
            measure(ctx, toMm([ext[0], ext[1]]), toMm([ext[2], ext[1]]), 8, mm(ext[2] - ext[0]), h);
            if (heights) drawChain(ctx, toMm, heights, ext, 8, h);
          },
        },
        facts: { scale, levels: levels.length, width: ext[2] - ext[0], height: ext[3] - ext[1], at: section.at, cut: (section.cuts || []).length, beyond: (section.beyond || []).length,
          heights: heights ? heights.at.slice(1).map((v, i) => Math.round((v - heights.at[i]) * 1000)) : [], marked },
        // The drawing as IFC holds one (B-147): beyond the cut its view depth, else to the model's far side (reach).
        ifc: sectionIfcOf(section.axis, section.at, ext, scale, typeof section.depth === 'number' ? section.depth : (section.reach || ext[2] - ext[0])),
      };
    }
    const pageOf = (sheet) => (Array.isArray(sheet) ? t('drawing.page', { n: sheet[0], of: sheet[1] }) : '');
    /** The line of an element's edges on an elevation (mm on the paper). */
    const LINE_VIEW = 0.25;
    /** How each side is seen, for the declaration. */
    const TOWARDS = { '-y': '+Y', '+x': '−X', '+y': '−Y', '-x': '+X' };
    /**
     * An elevation's sheet: the elements far to near, each filled white and drawn with its edges, the storeys' levels and the overall
     * width. @param {{side: string, compass: string, elements: any[], box: number[]|null, truncated: boolean, storeys: Array<{name: string, floor: number}>}} view
     * @param {{facts: any, sheet?: number[], style?: (id: number) => any, phase?: string, phases?: string[], bounds?: {min: number[], max: number[]}}} o bounds the model's box, for the drawing as IFC holds one
     */
    function elevationSheetOf(view, o) {
      const floors = view.storeys.map((s) => s.floor);
      const b = view.box || [0, 0, 1, 1];
      const ext = [b[0], Math.min(b[1], ...floors), b[2], Math.max(b[3], ...floors)];
      const scale = scaleFor(ext);
      const style = o.style || PLAIN;
      const name = t('drawing.elevation.' + view.compass);
      const levels = view.storeys;
      const heights = o.style ? heightsOf(levels, ext) : null;
      const marked = view.elements.some((e) => style(e.id).mark);
      const sections = [{ heading: t('drawing.levels'), lines: levels.length ? levels.map((l) => t('drawing.level', { name: l.name, floor: signed(l.floor) })) : [t('drawing.levels.none')] }];
      if (view.truncated) sections.push({ heading: t('drawing.view'), lines: [t('drawing.view.truncated')] });
      const decl = [t('drawing.decl.elevation', { towards: TOWARDS[view.side] }), phaseLine(o.phase || '', marked, o.phases)].filter(Boolean).join(' ');
      return {
        rows: [], info: {}, title: String(o.facts.model || ''), paper: 'A3', scale, grid: false, ground: [],
        site: {
          focus: focusOf(ext, scale), sections, title: titleOf(name, name, o.facts), north: false,
          declaration: declarationOf(false, decl), page: pageOf(o.sheet),
          draw: (ctx, toMm, h) => {
            drawSeen(ctx, toMm, view.elements, style);
            ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = '#000000'; ctx.fillStyle = '#000000';
            ctx.setLineDash([3, 1.5]);
            for (const l of levels) {
              const a = toMm([ext[2] + MARGIN * 0.05, l.floor]); const c = toMm([ext[2] + MARGIN * 0.3, l.floor]);
              ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.stroke();
            }
            ctx.setLineDash([]);
            ctx.font = h.font(h.SIZE.small); ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
            for (const l of levels) { const c = toMm([ext[2] + MARGIN * 0.3, l.floor]); ctx.fillText(`${l.name} ${signed(l.floor)}`, c[0] + 1, c[1] - 0.4); }
            ctx.textBaseline = 'alphabetic';
            measure(ctx, toMm([ext[0], ext[1]]), toMm([ext[2], ext[1]]), 8, mm(ext[2] - ext[0]), h);
            if (heights) drawChain(ctx, toMm, heights, ext, 8, h);
          },
        },
        facts: { scale, side: view.side, compass: view.compass, elements: view.elements.length, width: ext[2] - ext[0], height: ext[3] - ext[1], marked },
        // The drawing as IFC holds one (B-147), when the model's box is known.
        ifc: o.bounds ? elevationIfcOf(view.side, ext, scale, o.bounds) : null,
      };
    }

    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** What every drawing of a model reads once: kept for the model's file and the IFC engine, so that a changed setting is quick. */
    let memo = null;
    /** @param {any} ds the model dataset */
    async function contextOf(ds) {
      const file = await model.original(ds.id);
      const sha = file ? await D.require('platform/components').sha256Hex(file.bytes) : '';
      const key = [ds.id, sha, await ifc.engineKey()].join('|');
      if (memo && memo.key === key && file) return memo.c;
      const m = await modelPlans.modelOf(ds);
      if (!m.meshes || !m.meshes.byElement.size) throw new Error(t('drawing.err.none'));
      const rooms = await modelPlans.roomsOfModel(ds, m.names);
      const { north } = await modelPlans.northFor(ds);
      const toModel = plansMod.affineOf((p) => draw.toIfc(m.meshes.coordination, p));
      // The file's own plan for the walls' axes and the doors and windows; the drawings stand without it.
      const step = file ? await D.require('data/ifc-step').plan(file.bytes).catch((err) => { D.log('model-sheets', 'plan', err); return null; }) : null;
      const meta = await D.require('data/datasets').get(ds.id);
      const mf = (meta && meta.model) || {};
      const facts = { model: String(ds.name || ''), file: file ? file.name : '', sha256: sha, date: new Date().toISOString().slice(0, 10), project: mf.project || '', building: mf.building || '' };
      const c = { id: ds.id, m, rooms, north, toModel, step, facts, all: Array.from(m.meshes.byElement.keys()),
        levels: m.storeys.filter((s) => typeof s.elevation === 'number').map((s) => ({ name: s.name, floor: s.floor })),
        elements: await drawingsMod.elementsOf(ds.id), documents: await drawingsMod.documentsOf(ds.id), phases: await drawingsMod.phasesOf(ds.id), middle: null,
        box: modelPlans.extentOf(m.meshes, null) };
      memo = { key, c };
      return c;
    }
    /** The middle of everything the plans cut at 1.2 m, where a section goes when its line is not chosen. */
    async function middleOfModel(c) {
      if (c.middle) return c.middle;
      let ext = null;
      for (const st of c.m.storeys) {
        const got = await plansMod.sectionAsync(c.m.meshes, st.ids || c.all, st.floor + plansMod.CUT, c.toModel);
        const b = boxOfSegments(got.segments) || [st.box.min[0], st.box.min[1], st.box.max[0], st.box.max[1]];
        ext = ext ? [Math.min(ext[0], b[0]), Math.min(ext[1], b[1]), Math.max(ext[2], b[2]), Math.max(ext[3], b[3])] : b;
      }
      c.middle = ext ? [Math.round(((ext[0] + ext[2]) / 2) * 100) / 100, Math.round(((ext[1] + ext[3]) / 2) * 100) / 100] : [0, 0];
      return c.middle;
    }
    /** Each element's cut at a height (or a turned plane), with a turn for the main thread now and then. */
    async function cutsOf(meshes, ids, z, toModel) {
      const cuts = []; let n = 0; let truncated = false;
      for (let k = 0; k < ids.length; k++) {
        const got = plansMod.sectionOf(meshes, [ids[k]], z, toModel);
        if (got.segments.length) { cuts.push({ id: ids[k], segments: got.segments }); n += got.segments.length / 4; }
        if (got.truncated) truncated = true;
        if (n > plansMod.MAX_SEGMENTS * 2) { truncated = true; break; }
        if (k % 200 === 199) await turn();
      }
      return { cuts, truncated, segments: cuts.reduce((all, x) => { for (const v of x.segments) all.push(v); return all; }, []) };
    }
    /** The elements a drawing's rule takes (IDS's applicability through analysis/schedule), or null for all. */
    async function ruleOf(c, d) {
      if (!d.include) return null;
      return new Set((await schedule.run(c.id, { applicability: d.include, columns: [{ path: 'GlobalId' }] })).byId.keys());
    }
    /** The doors' and windows' labels: the value of the chosen path (an attribute or a property), by id. */
    async function labelsOf(c, path) {
      const got = await schedule.run(c.id, { applicability: [{ entity: { name: { enumeration: OPENINGS } } }], columns: [{ path }] });
      const out = new Map();
      for (const [id, v] of got.byId) out.set(id, v[0] === null || v[0] === undefined ? '' : typeof v[0] === 'number' ? i18n.formatNumber(v[0]) : String(v[0]));
      return out;
    }
    /** The sections of the definition with their lines, to mark on the plans. */
    async function marksOf(c, list) {
      const mid = await middleOfModel(c);
      return list.filter((d) => d.kind === 'section').map((d) => ({ id: d.id, axis: d.axis, at: typeof d.at === 'number' ? d.at : (d.axis === 'y' ? mid[1] : mid[0]) }));
    }
    /**
     * One drawing of the definition as the options of viz/plan-sheet.build; null for a plan of a storey the model does not have.
     * @param {any} c contextOf's @param {any} d the drawing @param {any[]} list all of them @param {number[]} sheet [n, of]
     */
    async function sheetOf(c, d, list, sheet) {
      const keep = await ruleOf(c, d);
      const phase = d.phase || '';
      // The phases of the work chosen (B3): only their elements, when the model has any of them.
      const inPhases = d.phases ? drawingsMod.phaseIds(c.phases, d.phases) : null;
      const phases = inPhases ? c.phases.filter((p) => d.phases.includes(p.name)).map((p) => p.name) : [];
      const take = (id) => (!keep || keep.has(id)) && (!inPhases || inPhases.has(id)) && shows(c.elements.get(id), phase);
      const inks = theme.tokens().drawing;
      const style = (id) => styleOf(c.elements.get(id), inks);
      const doc = d.document ? c.documents.find((x) => x.identification === d.document) || null : null;
      const facts = Object.assign({}, c.facts, { doc });
      if (d.kind === 'plan') {
        const i = c.m.storeys.findIndex((s) => String(s.name).toLowerCase() === String(d.storey).toLowerCase());
        if (i < 0) return null;
        const st = c.m.storeys[i];
        const cut = typeof d.cut === 'number' ? d.cut : plansMod.CUT; const z = st.floor + cut;
        const ids = (st.ids || c.all).filter(take);
        const got = await cutsOf(c.m.meshes, ids, z, c.toModel);
        const depth = typeof d.depth === 'number' ? d.depth : cut;
        const below = depth > 0 ? (await elevations.elevationAsync(c.m.meshes, ids, 'top', c.toModel, { near: -z, far: -(z - depth) + 0.01 })).elements : [];
        const rooms = c.rooms.filter((r) => r.z[0] <= st.floor + 0.5 && r.z[1] >= st.floor + 0.5).map((r) => ({ name: r.name || '', tris: r.tris, outline: plansMod.outlineOf(r.tris) }));
        const list2 = (c.step && c.step.storeys) || [];
        const step = list2.find((x) => String(x.name).toLowerCase() === String(st.name).toLowerCase()) || (list2.length === c.m.storeys.length ? list2[i] : null);
        const storey = { name: st.name, floor: st.floor, box: [st.box.min[0], st.box.min[1], st.box.max[0], st.box.max[1]], walls: got.segments, truncated: got.truncated, rooms };
        return planSheetOf(storey, { facts, north: c.north, sections: await marksOf(c, list), sheet, step, cuts: got.cuts, below, style, shown: take,
          labels: d.labels ? await labelsOf(c, d.labels) : null, cut, depth: d.depth, phase, phases });
      }
      if (d.kind === 'section') {
        const at = (await marksOf(c, [d]))[0].at;
        const turned = d.axis === 'y'
          ? (x, y, z) => { const p = c.toModel(x, y, z); return [p[0], p[2], p[1]]; }
          : (x, y, z) => { const p = c.toModel(x, y, z); return [p[1], p[2], p[0]]; };
        const ids = c.all.filter(take);
        const got = await cutsOf(c.m.meshes, ids, at, turned);
        // What lies beyond the cut, seen the way the section looks: data/model-elevations' side with the cut as its near plane.
        const near = d.axis === 'y' ? at : -at;
        const beyond = (await elevations.elevationAsync(c.m.meshes, ids, d.axis === 'y' ? '-y' : '+x', c.toModel, { near, far: typeof d.depth === 'number' ? near + d.depth : undefined })).elements;
        return sectionSheetOf({ id: d.id, axis: d.axis, at, segments: got.segments, truncated: got.truncated, storeys: c.levels, cuts: got.cuts, beyond, chosen: typeof d.at === 'number', depth: d.depth,
          reach: d.axis === 'y' ? c.box.max[1] - at + MARGIN : at - c.box.min[0] + MARGIN },
          { facts, sheet, style, phase, phases });
      }
      const got = await elevations.elevationAsync(c.m.meshes, c.all.filter(take), d.side, c.toModel);
      return elevationSheetOf(Object.assign({ side: d.side, compass: elevations.compassOf(d.side, c.north), storeys: c.levels }, got), { facts, sheet, style, phase, phases, bounds: c.box });
    }
    /**
     * A model's drawings as the options of viz/plan-sheet.build, one sheet each, after its definition (data/model-drawings; without
     * one a floor plan per storey, the sections A-A along X and B-B along Y through the middle, and the four elevations). Reads the
     * model through data/model-plans; nothing is sent.
     * @param {any} ds the model dataset @param {any} [definition] instead of the one kept with the model (a draft being edited)
     * @param {number} [only] only this drawing of the definition (its index there; none when it is a plan of a storey without geometry)
     * @returns {Promise<{sheets: any[], name: string, drawings: any[]}>}
     */
    async function sheetsOf(ds, definition, only) {
      const c = await contextOf(ds);
      const saved = definition !== undefined ? definition : ((await D.require('data/datasets').get(ds.id)) || {}).drawings;
      const def = drawingsMod.normalise(saved, c.m.storeys.map((s) => s.name));
      // A plan of a storey without geometry is left out; the rest are numbered as they come.
      const known = new Set(c.m.storeys.map((s) => String(s.name).toLowerCase()));
      const kept = def.drawings.map((d) => d.kind !== 'plan' || known.has(String(d.storey).toLowerCase()));
      const count = kept.filter(Boolean).length;
      const sheets = [];
      for (let i = 0, n = 0; i < def.drawings.length; i++) {
        if (!kept[i]) continue;
        n++;
        if (typeof only === 'number' && i !== only) continue;
        const o = await sheetOf(c, def.drawings[i], def.drawings, [n, count]);
        if (o) sheets.push(Object.assign(o, { index: i }));
      }
      return { sheets, name: c.facts.model, drawings: def.drawings };
    }
    /** The most members a drawing names (the catalogue's max_ids); a rule that takes more leaves the drawing to show its volume. */
    const MOST_MEMBERS = 500;
    /**
     * How a material whose name the app hatches is drawn where it is cut, as set_material_style takes it in every view: the cut's
     * outline, and the hatching's lines at their angles and spacing (the pattern's tile across the diagonal), or solid.
     * @param {string} material @returns {any|null}
     */
    function materialStyleOf(material) {
      const hatch = HATCHES.find((x) => x.re.test(material));
      if (!hatch) return null;
      const ink = '#000000';
      return { tool: 'set_material_style', args: { material, curve: { colour: ink, width: LINE_CUT },
        hatching: hatch.solid ? null : hatch.angles.map((angle) => ({ angle, spacing: mmRound(hatch.gap / Math.SQRT2), colour: ink, width: 0.09 })), fill: hatch.solid ? ink : null } };
    }
    /**
     * The model's drawings as steps for its change set (B-147: the definition stays the app's, the drawing as a document goes into
     * IFC through the core): create_drawing for a drawing the model lacks, update_drawing for one it has, found by the GlobalId the
     * definition remembers (`ifc`) or else by its name, each with its camera, view volume, scale and labels as the sheet has them,
     * its rule's elements as members and its document as its sheet; then set_material_style for the model's materials the app
     * hatches. Drawings of the model the definition lacks are left. The definition comes back with the GlobalIds found.
     * @param {any} ds the model dataset @param {any} definition @param {{nameOf?: (d: any) => string}} [options] a drawing's name
     * @returns {Promise<{steps: Array<{tool: string, args: any}>, drawings: any[]}>}
     */
    async function ifcStepsOf(ds, definition, options = {}) {
      const c = await contextOf(ds);
      const got = await sheetsOf(ds, definition);
      const known = await drawingsMod.inModel(ds.id);
      const used = new Set(); const names = new Set();
      const steps = [];
      for (const o of got.sheets) {
        const d = got.drawings[o.index];
        if (!o.ifc) continue;
        let name = String(options.nameOf ? options.nameOf(d) : `${d.kind} ${o.index + 1}`).replace(/\//g, '-').trim().slice(0, 200);
        for (let k = 2; names.has(name.toLowerCase()); k++) name = `${name.replace(/ \(\d+\)$/, '')} (${k})`;
        names.add(name.toLowerCase());
        const keep = await ruleOf(c, d);
        const members = keep && keep.size <= MOST_MEMBERS ? Array.from(keep) : null;
        const doc = d.document ? c.documents.find((x) => x.identification === d.document && x.scope.toUpperCase() !== 'DRAWING') || null : null;
        const status = doc && drawingsMod.DOCUMENT_STATUSES.includes(doc.status) ? doc.status : null;
        const sheet = doc ? { identification: doc.identification || doc.name, name: doc.name || doc.identification, revision: doc.revision || null, status } : null;
        const args = { name, target_view: o.ifc.target_view, target_scale: o.ifc.target_scale, camera: o.ifc.camera, volume: o.ifc.volume };
        if (o.ifc.storey) args.storey = o.ifc.storey;
        const hit = known.find((x) => !used.has(x.guid) && d.ifc && x.guid === d.ifc) || known.find((x) => !used.has(x.guid) && x.name.toLowerCase() === name.toLowerCase());
        if (hit) {
          used.add(hit.guid);
          d.ifc = hit.guid;
          // In place: the members and labels replaced ([] removes them), the sheet moved when the drawing has one.
          steps.push({ tool: 'update_drawing', args: Object.assign({ id: hit.guid }, args, { members: members || [], labels: o.ifc.labels }, sheet ? { sheet } : {}) });
        } else {
          if (members) args.members = members;
          if (o.ifc.labels.length) args.labels = o.ifc.labels;
          if (sheet) args.sheet = sheet;
          steps.push({ tool: 'create_drawing', args });
        }
      }
      const materials = [...new Set(await drawingsMod.materialsOf(ds.id))];
      for (const m of materials) { const step = materialStyleOf(m); if (step) steps.push(step); }
      return { steps, drawings: got.drawings };
    }
    /** The sheets built (viz/plan-sheet), the process guide's step marked. */
    async function builtOf(id) {
      const ds = await D.require('data/datasets').get(id);
      if (!ds) throw new Error(t('drawing.err.none'));
      const { sheets, name } = await sheetsOf(ds);
      if (!sheets.length) throw new Error(t('drawing.err.none'));
      // The process guide's step (data/process-guide): the drawings are made.
      if (D.has('data/process-guide')) D.require('data/process-guide').mark(id, 'drawings', {}).catch((err) => D.log('process-guide', err));
      return { built: sheets.map((o) => planSheet.build(o)), name };
    }
    /**
     * A model's drawings as one PDF of A3 sheets (Exportera's format model-drawings). @param {string} id the model dataset
     * @returns {Promise<Blob>}
     */
    async function pdfOf(id) {
      const { built, name } = await builtOf(id);
      return planSheet.toPdf({ pages: built.flatMap((b) => b.pages), width: built[0].width, height: built[0].height }, { title: `${t('drawing.title')} ${name}`.trim() });
    }
    /**
     * Sheets as one SVG, one under the other, each sheet's own ids (its clip and its patterns) made its own so that they do not meet.
     * @param {Array<{pages: string[], width: number, height: number}>} built @returns {string}
     */
    function svgOfBuilt(built) {
      const pages = built.flatMap((b) => b.pages).map((p, i) => p.replace(/(id="|url\(#)ps(\d+)-/g, (_m, pre, n) => `${pre}ms${i + 1}-${n}-`));
      return planSheet.toSvg({ pages, width: built[0].width, height: built[0].height });
    }
    /** A model's drawings as one SVG (Exportera's format model-drawings-svg). @param {string} id @returns {Promise<Blob>} */
    async function svgOf(id) {
      const { built } = await builtOf(id);
      return new Blob([svgOfBuilt(built)], { type: 'image/svg+xml' });
    }

    return { SCALES, MARGIN, HATCHES, areaOf, middleOf, scaleFor, wallLinesOf, fillsOf, ringsOf, chainsOf, styleOf, shows, planSheetOf, sectionSheetOf, elevationSheetOf, sheetsOf, svgOfBuilt, pdfOf, svgOf,
      planIfcOf, sectionIfcOf, elevationIfcOf, materialStyleOf, ifcStepsOf };
  });
})();

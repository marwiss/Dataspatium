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
 * P-136: what is cut is drawn material by material, a layered wall layer by layer (viz/model-hatch), with the model's own styles of its
 * materials where it has them; the paper, the scale, the part shown, the measures inside the rooms, the texts and the details are
 * viz/model-sheet-parts'. A reflected ceiling plan is drawn by planSheetOf too, from what lies above its cut.
 * In CAD (P-455, viz/model-dxf) the same drawings are lines in natural size: `ctx.layer` names what is drawn, which the paper's contexts
 * leave unread, and a context of its own takes the measures as dimensions and the hatching as lines.
 * P-496: a drawing with others on its sheet is one sheet of viz/sheet-cells, whose `cells` are the drawings as they are made there.
 * P-136: an elevation and a section have the ground as its line, the new and the existing, and the roof's heights and slopes (viz/model-ground).
 * P-842: a drawing's keynotes, its legend and its sheet's revisions are lists in the column (viz/sheet-notes).
 * P-1616: a plan with `services` has the installations drawn as their trades have them (viz/sheet-services), over the building thin and grey.
 * P-870: the model's grid is on the plans, the sections and the elevations with its axes' tags outside the building (viz/sheet-grid), unless the drawing's `grid` is false.
 * P-887: what stands on a storey far from the building is not in the sections and the elevations, whose sheets name it (viz/sheet-far).
 * G8: listOf gives the sheet list (ritningsförteckning), a row per sheet with its drawing, scale, paper and document.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-sheets', ['data/model-plans', 'data/photo-plans', 'data/model-elevations', 'data/drawing-view', 'data/interior-views', 'data/hidden-lines', 'data/model-drawings', 'data/model', 'data/geo', 'data/georef', 'analysis/schedule', 'engines/ifc', 'viz/model-draw', 'viz/plan-sheet', 'viz/theme', 'ui/i18n', 'viz/svg-dxf', 'viz/schedule-sheet', 'viz/model-hatch', 'viz/model-sheet-parts', 'viz/model-dxf', 'viz/sheet-cells', 'viz/model-axo', 'viz/model-ground', 'viz/room-colours', 'viz/sheet-notes', 'viz/sheet-grid', 'viz/sheet-far', 'viz/plan-marks', 'viz/sheet-marks', 'data/devices', 'viz/sheet-tags', 'viz/sheet-signs', 'viz/sheet-links', 'data/title-block', 'viz/sheet-room', 'viz/sheet-holes', 'viz/mesh-bounds', 'viz/sheet-services', 'viz/sheet-numbers', 'platform/turns', 'viz/sheet-wholes', 'viz/sheet-apart'], (modelPlans, plansMod, elevations, views, interiors, hiddenLines, drawingsMod, model, geo, georef, schedule, ifc, draw, planSheet, theme, i18n, svgDxf, scheduleSheet, hatch, parts, modelDxf, cells, axo, groundMod, roomColours, sheetNotes, sheetGrid, sheetFar, marks, sheetMarks, devices, sheetTags, sheetSigns, sheetLinks, titleBlock, roomFor, sheetHoles, bounds, sheetServices, sheetNumbers, turns, sheetWholes, sheetApart) => {
    const t = (k, p) => i18n.t(k, p);
    const { SCALES, MARGIN } = parts; const { HATCHES } = hatch;
    /** The wall's line on the paper (mm): what is cut is drawn heavy, as building drawings do. */
    const LINE_CUT = 0.5;
    const LINE_ROOM = 0.13;
    /** An outlet's or a luminaire's symbol on paper (P-984): its height and its lines, in mm. */
    const SIGN = 3; const LINE_SIGN = 0.25;
    /** How a door that does not say how it opens is dashed (mm). */
    const UNSURE = [1, 0.7];
    /** What is filled whole, as the lines of a CAD drawing's hatching (mm on the paper). */
    const CLOSE = { angle: 45, spacing: 0.35 };
    /** The paper under the drawing, where what is seen or cut hides what lies behind it. */
    const PAPER = '#ffffff';
    /** Line weights on the paper (mm) by IFC class (the app's drawing style), for what is cut and what is seen. */
    const WEIGHTS = [
      { re: /wall|column|slab|beam|footing|roof|pile|member|plate|chimney|stair|ramp/i, cut: 0.5, seen: 0.25 },
      { re: /door|window|railing|covering/i, cut: 0.25, seen: 0.18 },
    ];
    const FINE = { cut: 0.18, seen: 0.13 };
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
      return { cls: el ? el.cls : '', cut: w.cut, seen: w.seen, mark, color: mark ? inks[mark] : inks.ink, dash: mark === 'demolish' ? [1.6, 0.9] : [],
        material: el ? el.material : '', hatch: (el && hatch.hatchOfName(el.material)) || null };
    }
    /**
     * An element's style as a drawing's look has it (P-2833): the pens of what is heavy, of the finer (doors, windows) and of what is seen, the ink where no Status marks it,
     * and `paint` for what fills a heavy cut whatever its material (null for nothing). @param {any} s styleOf's @param {any} look data/model-drawings lookOf's @param {string} ink
     */
    function lookedAt(s, look, ink) {
      const heavy = s.cut >= LINE_CUT; const own = look.ink || ink; const out = Object.assign({}, s, { cut: heavy ? look.cut || s.cut : look.open || s.cut, seen: look.seen ? (heavy ? look.seen : Math.min(s.seen, look.seen)) : s.seen, color: s.mark ? s.color : own, outline: !!(look.cut || look.ink) });
      if (heavy && look.fill) out.paint = look.fill === 'none' ? null : { own: false, curve: null, fill: look.fill === 'solid' ? look.fillColor || own : null,
        lines: look.fill === 'lines' ? look.angles.map((angle) => ({ angle, spacing: look.spacing, width: look.hatch || hatch.HATCH_WIDTH, color: look.fillColor || own })) : [] };
      return out;
    }
    /**
     * Who draws a line that several elements share (data/hidden-lines): what is to be demolished, then what is new, since the mark says
     * something that the other's line would hide (a window that fills its opening), then the heavier line (P-2500). @param {{seen: number, mark: string}} style
     */
    const rankOf = (style) => style.seen + (style.mark === 'demolish' ? 20 : style.mark ? 10 : 0);
    /** Whether a drawing of a phase shows an element: a demolition plan leaves out the new, a plan of the new what is to be demolished, and one after the demolition (P-2546) both; what is temporary is in none. */
    function shows(el, phase) {
      const s = el ? el.status : '';
      return !phase || (s !== 'TEMPORARY' && !(s === 'NEW' && phase !== 'new') && !(s === 'DEMOLISH' && phase !== 'demolition'));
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
    /** How far a plan's installations and rooms reach on it, or null for none. @param {any} meshes @param {number[]} ids @param {any[]} rooms @param {(p: number[]) => number[]} flat */
    function reachedBy(meshes, ids, rooms, flat) {
      const at = ids.filter((id) => meshes.stats.has(id)).flatMap((id) => { const b = modelPlans.extentOf(meshes, [id]); return [0, 1, 2, 3].map((k) => [k % 2 ? b.max[0] : b.min[0], k > 1 ? b.max[1] : b.min[1]]); });
      for (const r of rooms) for (let i = 0; i + 1 < r.tris.length; i += 2) at.push([r.tris[i], r.tris[i + 1]]);
      return at.length ? at.map((p) => flat(p)).reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]) : null;
    }
    /** The frame's inside on a drawing shown whole, in its metres, and the box of the declaration in its corner (mm on the paper). @param {any} L viz/model-sheet-parts layoutOf's @param {any} d */
    function edgeOf(L, d) {
      const f = 1000 / L.scale; const F = parts.frameOf(L.paper, L.orientation); const [x, y] = [(L.focus[0] + L.focus[2]) / 2, (L.focus[1] + L.focus[3]) / 2]; const half = d.cell ? [(L.focus[2] - L.focus[0]) / 2, (L.focus[3] - L.focus[1]) / 2] : [F.w / f / 2, F.h / f / 2];
      const edge = [x - half[0] + 1 / f, y - half[1] + 1 / f, x + half[0] - 1 / f, y + half[1] - 1 / f];
      return { edge, below: d.cell ? [] : [[edge[0] * f, -edge[1] * f - 30, edge[0] * f + 76, -edge[1] * f]] };
    }
    /** The scale that is chosen for an extent on a paper when none is (viz/model-sheet-parts layoutOf). */
    const scaleFor = (ext, o) => parts.layoutOf(ext, o).scale;
    /** A document's Status (IfcDocumentStatusEnum) in words. */
    const DOC_STATUS = ['DRAFT', 'FINALDRAFT', 'FINAL', 'REVISION'];
    /**
     * The title block's rows: the kind of drawing, the model, its project and building, the name the drawing was given (P-2941), what is drawn, the chosen document's
     * identification, name, revision, status and date (IfcDocumentInformation), the file and its SHA-256, the day.
     */
    function titleOf(kind, what, facts) {
      const doc = facts.doc;
      const status = doc && doc.status ? (DOC_STATUS.includes(doc.status) ? t('drawing.doc.status.' + doc.status.toLowerCase()) : doc.status) : '–';
      return [
        { text: kind.toLocaleUpperCase(i18n.locale()), size: 'status', bold: true, gap: 1, tag: 'H1' },
        { text: String(facts.model || ''), size: 'name', bold: true, gap: 1, tag: 'P' },
        ...(facts.project && facts.project !== facts.model ? [{ text: t('drawing.project', { name: String(facts.project) }) }] : []),
        ...(facts.building ? [{ text: t('drawing.building', { name: String(facts.building) }) }] : []),
        ...(facts.name && facts.name !== what ? [{ text: String(facts.name), bold: true }] : []),
        { text: what, gap: 1 },
        ...(doc ? [{ text: [doc.identification, doc.name].filter(Boolean).join(' '), bold: true },
          { text: t('drawing.doc.revision', { revision: doc.revision || '–', status, date: doc.date || '–' }), gap: 1 }] : []),
        { text: t('siteplan.file', { file: String(facts.file || '') }), at: 'file' },
        { text: t('siteplan.sha', { sha: String(facts.sha256 || '').slice(0, 16) }), gap: 1 },
        { text: t('plan.sheet.printed', { date: facts.date }), gap: 1.5 },
        { text: t(facts.added ? 'drawing.law.added' : 'drawing.law'), size: 'small', gap: 1 },
        // A code that opens the model in the app (P-222), when the drawing asks for one.
        ...(facts.qr ? [{ qr: facts.qr, text: t('drawing.qr.text') }] : []),
      ];
    }
    /** A drawing in words, for the PDF's structure: what it is of and how it is cut or seen; its rooms and levels stand beside it as text. */
    const altOf = (kind, what, cut) => t('drawing.alt', { what: kind === what ? kind : `${kind}, ${what}`, cut }).trim();
    /** The declaration bottom left: drawn from the model, its coordinates and measures, its north and how it is cut. */
    function declarationOf(north, cut) {
      const from = north && north.from === 'map' ? 'map' : north && north.from === 'true_north' ? 'true_north' : 'model';
      return [t('drawing.decl'), t('drawing.decl.coords'), ...(north === false ? [] : [t('drawing.decl.north.' + from)]), cut];
    }

    // ---- the drawing as IFC holds one (B-147, ifc-model-ops 1.37.0's create_drawing) ---------------------------------------------
    /** A label's height on the paper (mm), and the width of a character as a share of it, for its IfcTextLiteralWithExtent. */
    const LABEL_MM = 2.5; const CHAR_SHARE = 0.6;
    /** The view volume's largest side (the catalogue's max_drawing_extent) and the least depth one may have (metres). */
    const MOST = 10000; const LEAST = 0.01; const MOST_LABELS = 500;
    const mmRound = (v) => Math.round(v * 1000) / 1000 || 0;
    const box3 = (v) => v.map(mmRound);
    /** A volume of the sheet's extent and margin (`pad`, none round a part of a drawing), from near to far, within the catalogue's limits. */
    const volumeOf = (ext, far, pad = MARGIN) => ({ width: mmRound(Math.min(MOST, ext[2] - ext[0] + 2 * pad)), height: mmRound(Math.min(MOST, ext[3] - ext[1] + 2 * pad)), near: 0, far: mmRound(Math.min(MOST, Math.max(LEAST, far))) });
    /** A label's extent [width, height] in metres at a scale, `k` times the usual height. */
    const extentOf = (text, scale, k = 1) => { const h = (LABEL_MM * k * scale) / 1000; return [mmRound(Math.max(h, String(text).length * CHAR_SHARE * h)), mmRound(h)]; };
    /**
     * The drawing's own texts as its labels, each one's middle at `at3` of the point on the drawing's plane where the sheet has it (its
     * left end is its place); one that points at something has its leader from its nearest end to there (core 1.60.0). @param {any[]} notes @param {(p: number[]) => number[]} at3
     */
    const noteLabels = (notes, scale, k, at3) => (notes || []).map((x) => { const extent = extentOf(x.text, scale, k); const mid = x.at[0] + extent[0] / 2;
      const out = /** @type {any} */ ({ text: x.text, position: box3(at3([mid, x.at[1]])), extent });
      if (x.to) out.leader = [[x.at[0] + (x.to[0] > mid ? extent[0] : 0), x.at[1]], x.to].map((p) => box3(at3(p)));
      return out;
    });
    /** The drawing's signs (viz/sheet-signs) as its own annotations (P-1403); nothing when it has none. @param {any} o signs and k @param {number} scale @param {boolean} upright @param {(p: number[]) => number[]} at3 */
    const withSigns = (o, scale, upright, at3) => ((o.signs || []).length ? { annotations: sheetSigns.annotationsOf(o.signs, { upright, scale, k: Math.max(1, o.k || 1) }, extentOf, (p) => box3(at3(p))) } : {});
    /** The installations' symbols (viz/sheet-services symbolsOf) as annotations of ObjectType SYMBOL on their elements (P-1683), without the points that the millimetre makes one. @param {any[]|undefined} list @param {(p: number[]) => number[]} at3 */
    const withSymbols = (list, at3) => {
      const symbols = (list || []).map((x) => ({ type: 'SYMBOL', element: x.element, lines: x.lines.map((l) => l.map((p) => box3(at3(p))).filter((p, i, all) => !i || p.join() !== all[i - 1].join())).filter((l) => l.length > 1) })).filter((x) => x.lines.length);
      return symbols.length ? { symbols } : {};
    };
    /** The keynotes and the elements' labels (viz/sheet-tags) after the drawing's others, as many as a drawing may have (the catalogue's max_labels). @param {any[]} labels @param {any[]|undefined} marks @param {any[]} [tags] */
    const withMarks = (labels, marks, scale, k, at3, tags = []) => labels.concat(...[[sheetNotes, marks || []], [sheetTags, tags]].map(([by, list]) => by.labelsOf(list, scale, k || 1, extentOf, (p) => box3(at3(p))))).slice(0, MOST_LABELS);
    /** The most signs a drawing has in IFC (max_drawing_annotations), the most axes, the most points one has (the catalogue's max_drawing_axes and max_dimension_points), and how near two must be to be the same (metres). */
    const MOST_ANNOTATIONS = 500; const MOST_AXES = 500; const MOST_POINTS = 100; const SAME = 0.02;
    /**
     * The sheet's axes as create_drawing's `axes` (core 1.68.0): each with its IfcGrid, its tag and its line at `at3`, once. One without a tag
     * cannot go along, since the axis is known by it. @param {any} grid viz/sheet-grid's @param {(p: number[]) => number[]} at3
     */
    const axesIn = (grid, at3) => {
      const out = [];
      for (const a of (grid && grid.axes) || []) {
        if (!a.tag || !a.guid) continue;
        const step = Math.max(1, (a.pts.length - 1) / (MOST_POINTS - 1)); const n = Math.min(MOST_POINTS, a.pts.length);
        const points = Array.from({ length: n }, (_v, i) => box3(at3(a.pts[Math.min(a.pts.length - 1, Math.round(i * step))]))).filter((p, i, l) => !i || p.join() !== l[i - 1].join());
        const has = (o) => o.grid === a.guid && o.tag === a.tag && [[0, 0], [o.points.length - 1, points.length - 1]].every(([i, j]) => Math.hypot(...o.points[i].map((v, k) => v - points[j][k])) < SAME);
        if (points.length > 1 && !out.some(has)) out.push({ grid: a.guid, tag: a.tag, points });
      }
      return out;
    };
    /** What a drawing in IFC has of the grid: nothing when it draws none. */
    const withAxes = (grid, at3) => (hasGrid(grid) ? { axes: axesIn(grid, at3), nameless: grid.axes.filter((a) => !a.tag).length } : {});
    /**
     * A floor plan as create_drawing takes it: looking down from the cut, the drawing's right the model's X, its volume the sheet's
     * extent with its margins down to `depth` below the cut, its labels the doors' and windows' as the sheet places them; in the
     * storey's coordinates when its frame is known (data/ifc-step's plan), else in the project's.
     * @param {{name: string, floor: number}} storey @param {number[]} ext [x0, y0, x1, y1] in the model's coordinates @param {number} scale
     * @param {{cut: number, depth: number, frame?: {origin: number[], angle: number}|null, labels?: Array<{element: (string|number), text: string, at: number[]}>, notes?: any[], marks?: any[], k?: number, pad?: number, up?: boolean, grid?: any, turned?: number, symbols?: any[]}} o
     *   turned how a plan without a frame is turned (degrees); notes the drawing's own texts, marks its keynotes (viz/sheet-notes), k how much larger its texts are, pad the margin of its volume, grid its axes (viz/sheet-grid), up a reflected ceiling plan: the
     *   camera looks up from the cut, the drawing's up the model's Y as the plan's, so that its right is the model's −X (IFC's
     *   placement cannot mirror)
     */
    function planIfcOf(storey, ext, scale, o) {
      const z = storey.floor + o.cut;
      const f = o.frame || (o.turned ? { origin: [0, 0, 0], angle: (-o.turned * Math.PI) / 180 } : null);
      const c = f ? Math.cos(f.angle) : 1; const s = f ? Math.sin(f.angle) : 0;
      const local = (p) => (f ? [c * (p[0] - f.origin[0]) + s * (p[1] - f.origin[1]), -s * (p[0] - f.origin[0]) + c * (p[1] - f.origin[1]), p[2] - f.origin[2]] : p);
      const centre = [(ext[0] + ext[2]) / 2, (ext[1] + ext[3]) / 2, z];
      return {
        target_view: o.up ? 'REFLECTED_PLAN_VIEW' : 'PLAN_VIEW', target_scale: scale, storey: o.frame ? storey.guid || storey.name : null,
        camera: o.up ? { location: box3(local(centre)), axis: [0, 0, 1], ref_direction: box3([-c, s, 0]) } : { location: box3(local(centre)), axis: [0, 0, -1], ref_direction: box3([c, -s, 0]) },
        volume: volumeOf(ext, o.depth, o.pad),
        labels: withMarks((o.labels || []).map((l) => ({ element: l.element, text: l.text, position: box3(local([l.at[0], l.at[1], z])), extent: extentOf(l.text, scale, o.k) }))
          .concat(noteLabels(o.notes, scale, o.k, (p) => local([p[0], p[1], z]))), o.marks, scale, o.k, (p) => local([p[0], p[1], z]), o.tags),
        ...withSigns(o, scale, false, (p) => local([p[0], p[1], z])), ...withSymbols(o.symbols, (p) => local([p[0], p[1], z])), ...withAxes(o.grid, (p) => local([p[0], p[1], z])),
      };
    }
    /**
     * A section as create_drawing takes it, in the project's coordinates: 'y' at Y = at looking toward +Y (its right +X), 'x' at
     * X = at looking toward −X (its right +Y), or a view of data/drawing-view with how deep its cut lies, the camera on the cut and the volume the sheet's extent with its margins, `far` beyond.
     * @param {any} axis @param {number} at @param {number[]} ext [u0, z0, u1, z1] @param {number} scale @param {number} far
     * @param {{notes?: any[], marks?: any[], k?: number, pad?: number, grid?: any}} [o] the drawing's own texts, its keynotes, how much larger they are, the volume's margin and its axes
     */
    function sectionIfcOf(axis, at, ext, scale, far, o = {}) {
      const { view, near } = typeof axis === 'string' ? views.section({ axis, at }) : { view: axis, near: at }; const at3 = (p) => view.at3(p, near);
      return { target_view: 'SECTION_VIEW', target_scale: scale, storey: null,
        camera: { location: box3(at3([(ext[0] + ext[2]) / 2, (ext[1] + ext[3]) / 2])), axis: view.axis, ref_direction: view.ref },
        volume: volumeOf(ext, far, o.pad), labels: withMarks(noteLabels(o.notes, scale, o.k, at3), o.marks, scale, o.k, at3, o.tags), ...withSigns(o, scale, true, at3), ...withAxes(o.grid, at3) };
    }
    /**
     * An elevation as create_drawing takes it, in the project's coordinates: the camera outside the model's box on its side, looking
     * across it, the volume the sheet's extent with its margins through the whole box.
     * @param {any} side one of data/model-elevations' SIDES or a view of data/drawing-view @param {number[]} ext [u0, z0, u1, z1] as data/model-elevations gives it @param {number} scale
     * @param {{min: number[], max: number[]}} box the model's box @param {{notes?: any[], marks?: any[], k?: number, pad?: number, grid?: any}} [o] as sectionIfcOf's
     */
    function elevationIfcOf(side, ext, scale, box, o = {}) {
      const view = typeof side === 'string' ? views.elevation({ side }) : side;
      const [from, to] = views.reachOf(box, view.look); const at3 = (p) => view.at3(p, from - MARGIN);
      const location = at3([(ext[0] + ext[2]) / 2, (ext[1] + ext[3]) / 2]);
      return { target_view: 'ELEVATION_VIEW', target_scale: scale, storey: null, camera: { location: box3(location), axis: view.axis, ref_direction: view.ref },
        volume: volumeOf(ext, to - from + 2 * MARGIN, o.pad), labels: withMarks(noteLabels(o.notes, scale, o.k, at3), o.marks, scale, o.k, at3, o.tags), ...withSigns(o, scale, true, at3), ...withAxes(o.grid, at3) };
    }

    // ---- what the plan reads of the file (data/ifc-step's plan) -----------------------------------------------------------------
    /** A point of a storey's plane [x, y] in the model's coordinates, as viz/ol-storey's toWorld. */
    function worldOf(frame, q) {
      const c = Math.cos(frame.angle); const s = Math.sin(frame.angle);
      return [frame.origin[0] + c * q[0] - s * q[1], frame.origin[1] + s * q[0] + c * q[1]];
    }
    /**
     * Every wall's length on a storey, as lines in the model's coordinates: along its axis (IFC's Axis representation), or along the
     * longer middle line of a body that is a rectangle in plan. Shorter than 0.3 m is not measured. A bent wall (P-538) is one line
     * with its points and its length along the arc. A piece of wall in an opening is no wall to measure (P-2561), nor is one not shown.
     * @param {any} step a storey of data/ifc-step's plan @param {(id: number) => boolean} [shown] @returns {Array<{id: number, a: number[], b: number[], length: number, pts?: number[][]}>}
     */
    function wallLinesOf(step, shown = () => true) {
      if (!step) return [];
      const frame = step.frame || { origin: [0, 0, 0], angle: 0 };
      const wall = (x) => /wall/i.test(String(x.type || '')) && !x.inVoid && shown(x.id);
      const out = [];
      const push = (id, p, q) => { const length = Math.hypot(q[0] - p[0], q[1] - p[1]); if (length >= 0.3) out.push({ id, a: worldOf(frame, p), b: worldOf(frame, q), length }); };
      const axed = new Set();
      for (const ax of (step.axes || []).filter(wall)) {
        if (!Array.isArray(ax.pts) || ax.pts.length < 2) continue;
        axed.add(ax.id);
        if (ax.bent) { const pts = ax.pts.map((p) => worldOf(frame, p)); if (ax.length >= 0.3) out.push({ id: ax.id, a: pts[0], b: pts[pts.length - 1], length: ax.length, pts }); continue; }
        for (let i = 0; i + 1 < ax.pts.length; i++) push(ax.id, ax.pts[i], ax.pts[i + 1]);
      }
      for (const o of (step.outlines || []).filter((x) => wall(x) && !axed.has(x.id))) {
        const ring = (o.rings || [])[0] || [];
        const pts = ring.length === 5 && Math.hypot(ring[4][0] - ring[0][0], ring[4][1] - ring[0][1]) < 1e-6 ? ring.slice(0, 4) : ring;
        if (pts.length !== 4) continue;
        const e = (i) => Math.hypot(pts[(i + 1) % 4][0] - pts[i][0], pts[(i + 1) % 4][1] - pts[i][1]);
        const long = e(0) >= e(1) ? 0 : 1;
        const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        // The middle line runs between the middles of the two short sides.
        push(o.id, mid(pts[(long + 1) % 4], pts[(long + 2) % 4]), mid(pts[(long + 3) % 4], pts[long]));
      }
      return out;
    }
    /**
     * The doors and windows of a storey as lines to draw in the model's coordinates: a door's leaf from its hinge, open square to the
     * opening, and its swing as an arc back to where it closes, on the side it opens to (+y in the door's frame, IFC's and
     * data/ifc-model-ops' convention: a *_LEFT door has its hinges at x = 0); a sliding door a line along its opening; and each one's
     * tag (or name) beside its opening, on either side (`at`, the sheet takes the one toward the building's middle). An OperationType
     * the drawing does not know gives the tag only; a door that does not say how it opens is drawn as hung on its left, `unsure` (P-1023). A door or a window with a plan symbol in the file itself (`symbol`, data/ifc-step)
     * is drawn with that one instead, a window's too (P-552).
     * @param {any} step a storey of data/ifc-step's plan
     * @returns {Array<{id: number, label: string, kind: string, operation: string|null, leaves: number, unsure: boolean, lines: number[][][], at: number[][]}>}
     */
    function fillsOf(step) {
      if (!step) return [];
      const frame = step.frame || { origin: [0, 0, 0], angle: 0 };
      const outlines = new Map((step.outlines || []).concat(step.further || []).map((o) => [o.id, o])); const holes = sheetHoles.of(step);
      // What stands on another storey and is seen in this one's plan too (P-1242) with its symbol and tag as the storey's own.
      return (step.fills || []).concat(step.furtherFills || []).map((f) => {
        const op = f.operation ? String(f.operation) : null; const { door, width, leaves, lines, inside, toPlan } = marks.fillOf(marks.assumed(f), outlines.has(f.id) ? outlines.get(f.id).rings : null);
        const drawn = f.symbol && f.symbol.length ? f.symbol : lines;
        // ArchiCAD writes its own id of 36 characters as the tag: the name says more on a drawing.
        const label = String((/^[0-9A-F]{8}(-[0-9A-F]+){4,}$/i.test(f.tag || '') ? '' : f.tag) || f.name || '');
        // `ends`: the ends of the hole it stands in along its wall, in the model's coordinates, for the chains of measures; its own without a hole that is read.
        const hole = holes.get(f.void); const ends = hole ? hole.ends || sheetHoles.endsOf(hole, { o: toPlan(0, 0), u: [Math.cos(f.angle || 0), Math.sin(f.angle || 0)] }) : width > 0 ? [toPlan(0, 0), toPlan(width, 0)] : null;
        return { id: f.id, guid: f.guid || null, label, kind: door ? 'door' : 'window', operation: op, leaves, unsure: marks.isUnsure(f),
          ends: ends ? ends.map((p) => worldOf(frame, p)) : null,
          lines: drawn.map((l) => l.map((p) => worldOf(frame, p))), at: [worldOf(frame, toPlan(inside[0], inside[1])), worldOf(frame, toPlan(width / 2, -0.3))] };
      });
    }

    /** A room's name in as many lines as its room is wide for, broken between its words, at most three (P-2967). @param {any} r with name and outline @param {number} f millimetres on the paper for a metre @param {number} k @returns {string[]} */
    function nameLines(r, f, k) {
      const name = r.name || t('drawing.room.unnamed'); const words = name.split(/\s+/).filter(Boolean); const b = r.outline && words.length > 1 ? boxOfSegments(r.outline) : null; if (!b) return [name];
      const wide = (b[2] - b[0]) * f - 1; const lines = /** @type {string[]} */ ([]);
      for (const w of words) { const last = lines.length - 1; if (last >= 0 && (lines.length === 3 || roomFor.sizeOf(lines[last] + ' ' + w, 1.2 * k)[0] <= wide)) lines[last] += ' ' + w; else lines.push(w); }
      return lines;
    }
    /** How far the lines before a name's last reach over it (mm on the paper, before the texts' size). */
    const NAME_LINE = 3.3;
    /** How deep a wall's measure may lie in another text and still be drawn (mm); one that lies deeper is left out and counted. */
    const LEAST_ON = 0.3;
    /** Where the walls' own measures are drawn, as lines for the words to stand clear of. @param {any[]} walls wallLinesOf's @param {number[]} middle @param {number} scale @param {number} k */
    function measuredAt(walls, middle, scale, k) {
      return walls.filter((w) => !w.pts).flatMap((w) => {
        const n = [-(w.b[1] - w.a[1]) / w.length, (w.b[0] - w.a[0]) / w.length]; const side = ((w.a[0] + w.b[0]) / 2 - middle[0]) * n[0] + ((w.a[1] + w.b[1]) / 2 - middle[1]) * n[1] >= 0 ? 1 : -1;
        const line = (d) => { const q = (side * d * k * scale) / 1000; return [w.a[0] + n[0] * q, w.a[1] + n[1] * q, w.b[0] + n[0] * q, w.b[1] + n[1] * q]; }; return [line(4.5), ...wordsAt(line(4.5), scale, k)];
      });
    }
    /** The two lines through the words of a measure, as long as it is, on the side they stand. @param {number[]} l from and to in metres @param {number} scale @param {number} k */
    function wordsAt(l, scale, k) {
      const a = roomFor.readable(Math.atan2(l[1] - l[3], l[2] - l[0])); return [1.3, 2.6].map((d) => { const q = (d * k * scale) / 1000; const v = [Math.sin(a) * q, Math.cos(a) * q]; return [l[0] + v[0], l[1] + v[1], l[2] + v[0], l[3] + v[1]]; });
    }
    /** Whether a measure in a room lies along a wall's own, too near for the words of both. @param {number[][]} walls measuredAt's @param {number} scale @param {number} k @returns {(m: {a: number[], b: number[], length: number}) => boolean} */
    const crowded = (walls, scale, k) => (m) => walls.some((w) => {
      const u = [(m.b[0] - m.a[0]) / m.length, (m.b[1] - m.a[1]) / m.length]; const at = [[w[0], w[1]], [w[2], w[3]]].map((p) => [(p[0] - m.a[0]) * u[0] + (p[1] - m.a[1]) * u[1], (p[1] - m.a[1]) * u[0] - (p[0] - m.a[0]) * u[1]]);
      return at.every((p) => Math.abs(p[1]) < (4 * k * scale) / 1000) && Math.min(at[0][0], at[1][0]) < m.length && Math.max(at[0][0], at[1][0]) > 0;
    });
    /**
     * Rooms whose name a luminaire's or an outlet's symbol, a measure or another room's name would cross (two trades' rooms on one place) have it at the nearest place in the room that is free.
     * @param {any[]} rooms with `at` and `outline`, whose `at` is moved @param {any[]} signs @param {any[]} measures the rooms' @param {number} scale @param {number} k
     */
    const clearNames = (rooms, signs, measures, scale, k, pipes = null) => turns.whole(clearing(rooms, signs, measures, scale, k, pipes));
    /** The work of clearNames, resting between places (P-1917). */
    function* clearing(rooms, signs, measures, scale, k, pipes) {
      const f = 1000 / scale; const big = Math.max(1, k); const boxes = signs.map((m) => roomFor.around([m.at[0] * f, -m.at[1] * f], [SIGN * k + 1, SIGN * k + 1])).concat(pipes ? pipes.boxes : []);
      const lines = roomFor.linesOf(measures.flatMap((m) => { const l = [m.a[0], m.a[1], m.b[0], m.b[1]]; const words = roomFor.sizeOf(mm(m.length), big)[0] / f / m.length / 2; const mid = (p) => [0.5 - words, 0.5 + words].flatMap((s) => [p[0] + (p[2] - p[0]) * s, p[1] + (p[3] - p[1]) * s]); return [l, ...wordsAt(l, scale, big).map(mid)]; }).concat(pipes ? pipes.lines : []), scale); const nearLines = roomFor.nearOf(lines); const stood = /** @type {number[][]} */ ([]);
      for (const r of rooms) {
        yield; if (!r.at || !r.outline) continue;
        const under = (r.tag ? r.tag.lines.length * sheetTags.LINE : 0) * k; const names = r.lines || [r.name || t('drawing.room.unnamed')]; const over = (names.length - 1) * NAME_LINE * k; const size = [Math.max(...names.map((x) => roomFor.sizeOf(x, 1.35 * k)[0]), 9 * k), 7 * k + under + over]; const c = [r.at[0] * f, -r.at[1] * f + (under - over) / 2]; const reach = 25 * big + size[0]; const beside = boxes.filter((b) => Math.abs(b[0] - c[0]) < reach && Math.abs(b[1] - c[1]) < reach); const own = nearLines(c, reach);
        const free = (p) => !beside.some((b) => { const a = roomFor.around(p, size); return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]; }) && !roomFor.crosses(own, p, size); const stand = (p) => { boxes.push(roomFor.around(p, size)); stood.push(roomFor.around(p, size)); }; if (free(c)) { stand(c); continue; }
        const fits = (p) => { const a = roomFor.around(p, size); return [[a[0], a[1]], [a[2], a[1]], [a[0], a[3]], [a[2], a[3]]].every((q) => interiors.within(r.outline, q[0] / f, -q[1] / f)); };
        const near = []; for (let x = -10; x <= 10; x++) for (let y = -10; y <= 10; y++) if (x || y) near.push([x * 1.5 * k, y * 1.5 * k]); near.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
        // Whether a place lies in the room is told sooner than whether it is free.
        let to = null; for (let i = 0; i < near.length && !to; i++) { if (i % 20 === 19) yield; const p = [c[0] + near[i][0], c[1] + near[i][1]]; if (fits(p) && free(p)) to = p; }
        // A room too small for its name has it where it lies least on another room's, with its middle in the room.
        const on = (p) => stood.reduce((sum, b) => sum + Math.max(0, sheetApart.depth({ at: p, angle: 0, size }, sheetApart.boxed(b))), 0); let least = to ? 0 : on(c);
        for (let i = 0; i < near.length && least; i++) { if (i % 20 === 19) yield; const p = [c[0] + near[i][0], c[1] + near[i][1]]; if (!interiors.within(r.outline, p[0] / f, -p[1] / f)) continue; const v = on(p); if (v < least) { least = v; to = p; } }
        if (to) r.at = [to[0] / f, -(to[1] - (under - over) / 2) / f]; stand(to || c);
      }
    }
    /**
     * Where each door's and window's tag stands (P-1141): beside its opening toward the building's middle, else on its other side, past its leaf's swing or
     * further out, the first place that no line crosses and nothing else is written at. @param {any[]} fills fillsOf's @param {number[]} middle
     * @param {{scale: number, k: number, within: (p: number[]) => boolean, lines: () => number[], taken: number[][], chains?: number[][], left?: Set<any>}} o left takes those with no room; taken as keynotesOf's boxes, chains where the measures along the sides are written, on the paper @returns {Map<any, number[]>}
     */
    function tagPlaces(fills, middle, o) {
      const out = new Map(); const list = fills.filter((f) => f.label); if (!list.length) return out;
      const f = 1000 / o.scale; const k = Math.max(1, o.k); const near = roomFor.nearOf(o.lines()); const far = (q) => Math.hypot(q[0] - middle[0], q[1] - middle[1]);
      const taken = o.taken.map((b) => [b[0] * f - b[2], -b[1] * f - b[3], b[0] * f + b[4], -b[1] * f + b[5]]).concat(o.chains || []);
      for (const x of list) {
        const size = roomFor.sizeOf(x.label, k); const places = far(x.at[0]) <= far(x.at[1]) ? x.at.slice() : x.at.slice().reverse();
        if (x.ends) {
          const m = [(x.ends[0][0] + x.ends[1][0]) / 2, (x.ends[0][1] + x.ends[1][1]) / 2]; const l = Math.hypot(m[0] - x.at[1][0], m[1] - x.at[1][1]) || 1; const n = [(m[0] - x.at[1][0]) / l, (m[1] - x.at[1][1]) / l];
          // How far its box reaches along the way out, and its lines on each side.
          const half = (Math.abs(n[0]) * size[0] + Math.abs(n[1]) * size[1]) / 2 / f; const reach = x.lines.flat().map((p) => (p[0] - m[0]) * n[0] + (p[1] - m[1]) * n[1]);
          const ways = [1, -1].map((s) => [s, Math.max(0, ...reach.map((v) => v * s)) + half + 0.8 / f]); if (places[0] === x.at[1]) ways.reverse();
          for (const step of [0, 2.5, 5, 8]) for (const [s, d] of ways) places.push([m[0] + n[0] * s * (d + (step * k) / f), m[1] + n[1] * s * (d + (step * k) / f)]);
          // Beside the opening along its wall, where another's stands straight out from it.
          const beside = (Math.abs(n[1]) * size[0] + Math.abs(n[0]) * size[1]) / f; for (const step of [0, 2.5]) for (const q of [0.6, -0.6, 1.1, -1.1, 0.3, -0.3, 1.6, -1.6, 2.4, -2.4, 3.2, -3.2]) for (const [s, d0] of ways) { const d = d0 + (step * k) / f; places.push([m[0] + n[0] * s * d - n[1] * q * beside, m[1] + n[1] * s * d + n[0] * q * beside]); }
        }
        const mm2 = places.filter((p) => o.within(p)).map((p) => [p[0] * f, -p[1] * f]); if (!mm2.length) { out.set(x.id, places[0]); continue; }
        const lines = near(mm2[0], 60 * k); const box = (p) => sheetApart.boxed(roomFor.around(p, size)); const by = taken.filter((b) => Math.abs((b[0] + b[2]) / 2 - mm2[0][0]) < 60 * k + b[2] - b[0] && Math.abs((b[1] + b[3]) / 2 - mm2[0][1]) < 60 * k + b[3] - b[1]);
        // The first that is free, else the one that lies least on what is written.
        const cost = (p) => by.reduce((sum, b) => sum + Math.max(0, sheetApart.depth(box(p), sheetApart.boxed(b))), 0) + (roomFor.crosses(lines, p, size) ? 0.5 : 0); let c = mm2[0]; let least = Infinity; for (const p of mm2) { const v = cost(p); if (v < least) { least = v; c = p; } if (!v) break; }
        // The boxes have a little air of their own: deeper than that a tag cannot be read, and is left out and counted.
        if (o.left && least > 0.5 && cost(c) - (roomFor.crosses(lines, c, size) ? 0.5 : 0) > 0.5 * k) { o.left.add(x.id); continue; } taken.push(roomFor.around(c, size)); out.set(x.id, [c[0] / f, -c[1] / f]);
      }
      return out;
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
    /** A curve in one stroke, for CAD: a door's swing becomes one arc there (viz/model-dxf). */
    function strokeCurve(ctx, line, toMm, width, color, dash = []) {
      ctx.setLineDash(dash); ctx.lineWidth = width; ctx.strokeStyle = color; ctx.beginPath();
      line.forEach((p, i) => { const q = toMm(p); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
      ctx.stroke(); ctx.setLineDash([]);
    }
    /**
     * The closed rings of a cut (segments x1, y1, x2, y2, … rounded to centimetres, as data/photo-plans cuts them), chained end to end;
     * what does not close is left out. A chain that ends within 3 mm of an unused end goes on there (a sliver left out of the cut).
     * @param {number[]} segs @returns {number[][][]}
     */
    function ringsOf(segs) {
      const NEAR = 0.003;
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
          if (next === undefined) {
            const p = ring[ring.length - 1];
            if (ring.length >= 3 && Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]) <= NEAR) { ring.pop(); at = first; break; }
            let gap = NEAR;
            for (let i = 0; i < n; i++) if (!used[i]) for (const e of [0, 1]) { const d = Math.hypot(segs[i * 4 + e * 2] - p[0], segs[i * 4 + e * 2 + 1] - p[1]); if (d <= gap) { gap = d; next = i; end = 1 - e; } }
            if (next === undefined) break;
          } else end = key(next, 0) === at ? 1 : 0;
          used[next] = 1; at = key(next, end);
        }
        if (at === first && ring.length >= 3) rings.push(ring);
      }
      return rings;
    }
    /** A room's outline; in CAD one closed line, whole along the walls' faces, which hide it on the paper. @param {number[]} segs */
    function strokeRoom(ctx, segs, toMm) {
      const rings = ctx.layered ? ringsOf(segs) : [];
      if (!rings.length) { stroke(ctx, segs, toMm, LINE_ROOM); return; }
      ctx.setLineDash([]); ctx.lineWidth = LINE_ROOM; ctx.strokeStyle = '#000000';
      for (const ring of rings) { ctx.beginPath(); ring.forEach((p, i) => { const q = toMm(p); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); ctx.stroke(); }
    }
    /** Every line of an element in a view, the hidden ones too. */
    const linesOf = (e) => (e.dark && e.dark.length ? e.edges.concat(e.dark) : e.edges);
    /** What the sheet says when the lines were not calculated exactly (data/hidden-lines); none when they were. */
    const reserveOf = (view) => (view.reserve ? [t('drawing.hidden.reserve.' + view.reserve)] : view.crossings === false ? [t('drawing.hidden.crossings')] : []).concat(view.left || []);
    /** A hidden line on the paper (mm). */
    const HIDDEN = { width: 0.13, dash: [1.5, 1] };
    /** A sheet's drawing whose work rests (P-1966): called it draws at once, and viz/plan-sheet takes `work` in turns. @param {(ctx: any, toMm: any, h: any) => Generator<any, any, any>} work */
    const drawn = (work) => Object.assign((/** @type {any[]} */ ...all) => turns.whole(work(.../** @type {[any, any, any]} */ (all))), { work });
    /**
     * What is seen (an elevation, what lies below a plan's cut or beyond a section's): far to near, each element's face on the paper
     * and its edges in its style, `thin` the heaviest line it may have.
     */
    function* drawSeen(ctx, toMm, elements, style, thin = Infinity) {
      const layerOf = (s, what) => { ctx.layer = s.cls ? `${s.cls}-${what}` : what; };
      const face = (e) => {
        if (!e.tris || !e.tris.length) return;
        ctx.fillStyle = PAPER; ctx.beginPath();
        for (let i = 0; i + 5 < e.tris.length; i += 6) {
          const a = toMm([e.tris[i], e.tris[i + 1]]); const c = toMm([e.tris[i + 2], e.tris[i + 3]]); const d = toMm([e.tris[i + 4], e.tris[i + 5]]);
          ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath();
        }
        ctx.fill();
      };
      const lines = (e) => { const s = style(e.id); layerOf(s, 'SEEN'); stroke(ctx, s.dash.length ? parts.joined(e.edges) : e.edges, toMm, Math.min(thin, s.seen), s.color, s.dash); };
      if (!elements.some((e) => e.dark)) { for (const e of elements) { yield; face(e); lines(e); } return; }
      // What is hidden is taken away already (data/hidden-lines): the faces cover only what was drawn before, and every line comes after.
      for (const e of elements) { yield; face(e); }
      for (const e of elements) if (e.dark.length) { yield; const s = style(e.id); layerOf(s, 'HIDDEN'); stroke(ctx, parts.joined(e.dark), toMm, HIDDEN.width, s.color, HIDDEN.dash); }
      for (const e of elements) { yield; lines(e); }
    }
    /**
     * What is cut: each element's rings on the paper, hatched material by material (viz/model-hatch: the layers of its `stack`, else the
     * whole after its material), the lines between its layers, then its outline in its style, one path per style. A material's own
     * outline in the model goes for the element's when it is of that material alone; a mark (new, to be demolished) goes for every ink.
     * A CAD drawing takes each part's hatching as one object (`ctx.hatch`, with the material and the pattern in words), an area filled whole as close lines, and the lines between the
     * layers on a layer of their own. @param {(material: string) => any} [paint] viz/model-hatch paintOf for the drawing
     * @param {number} [scale] @param {string} [part] after the class in the layer's name: a section's cut is no outline in plan
     */
    function* drawCut(ctx, toMm, cuts, style, paint, scale, part = '') {
      const groups = new Map(); const hatched = new Map();
      const add = (map, key, make, segs) => { const g = map.get(key) || map.set(key, Object.assign({ segs: [] }, make)).get(key); for (const v of segs) g.segs.push(v); };
      const fill = (rings, color) => { ctx.beginPath(); for (const r of rings) { r.forEach((q, i) => { if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); } ctx.fillStyle = color; ctx.fill(); };
      const same = (p) => p;
      for (const c of cuts) {
        yield; const s = style(c.id);
        ctx.layer = 'HATCH';
        const rings = hatch.wound(ringsOf(c.segments));
        const ink = (color) => (s.mark ? s.color : color);
        let line = { width: s.cut, color: s.color };
        // What only asks for a hole lies over what is cut, its outline alone (G573).
        if (rings.length && !s.open && !c.told) {
          const got = hatch.partsOf(rings, s.paint ? null : c.stack || null, s.material || '', toMm, (m) => (s.paint !== undefined ? s.paint : m && paint ? paint(m) : null), scale);
          fill(rings.map((r) => r.map(toMm)), PAPER);
          for (const p of got.parts) {
            if (!p.paint) continue;
            if (ctx.hatch) {
              const sets = p.paint.lines.length ? p.paint.lines : p.paint.fill ? [Object.assign({ color: p.paint.fill }, CLOSE)] : [];
              for (const color of new Set(sets.map((x) => x.color))) ctx.hatch(sets.filter((x) => x.color === color).flatMap((x) => hatch.linesOver(p.rings, x)), ink(color), hatch.said(p.material, p.paint));
            } else {
              if (p.paint.fill) fill(p.rings, ink(p.paint.fill));
              for (const set of p.paint.lines) add(hatched, [set.width, ink(set.color)].join('|'), { width: set.width, color: ink(set.color) }, hatch.linesOver(p.rings, set));
            }
            if (!c.stack && p.paint.curve && !s.outline) line = { width: p.paint.curve.width || s.cut, color: ink(p.paint.curve.color) };
          }
          const layer = `${s.cls || 'CUT'}-LAYERS`;
          add(hatched, [hatch.LAYER_WIDTH, s.color, ctx.layered ? layer : ''].join('|'), { width: hatch.LAYER_WIDTH, color: s.color, layer }, got.between);
        }
        add(groups, [line.width, line.color, s.dash.join(','), ctx.layered ? s.cls : ''].join('|'), { width: line.width, color: line.color, dash: s.dash, layer: s.cls ? s.cls + part : 'CUT' }, c.segments);
      }
      for (const g of hatched.values()) { yield; ctx.layer = g.layer || 'HATCH'; stroke(ctx, g.segs, same, g.width, g.color); }
      for (const g of groups.values()) { yield; ctx.layer = g.layer; stroke(ctx, g.segs, toMm, g.width, g.color, g.dash); }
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
    /** The part of a chain within a crop: none when its side lies outside it. @param {{side: string, at: number[]}} chain @param {number[]} ext the whole's @param {number[]|null} box */
    function chainIn(chain, ext, box) {
      if (!box) return chain;
      const k = chain.side === '-y' || chain.side === '+y' ? 0 : 1; const line = ext[{ '-x': 0, '-y': 1, '+x': 2, '+y': 3 }[chain.side]];
      if (line < box[1 - k] - 1e-6 || line > box[3 - k] + 1e-6) return null;
      const at = chain.at.filter((v) => v >= box[k] - 1e-6 && v <= box[k + 2] + 1e-6);
      return at.length >= 2 ? { side: chain.side, at } : null;
    }
    /**
     * Where the measures stand along a chain on the paper: over the middle of their steps, and one wider than its step outside the marks at
     * its ends (P-2887), within the chain so that nothing passes through it, and a row further out where another stands there.
     * @param {number[][]} steps each step's ends along the chain (mm) @param {string[]} texts @param {number} k
     * @returns {Array<{shift: number, out: number}|null>} mm along from the step's middle and out from the line; null for one with room
     */
    function chainPlaces(steps, texts, k) {
      const [lo, hi] = [Math.min(...steps.flat()), Math.max(...steps.flat())]; const own = steps.map((_s, i) => roomFor.sizeOf(texts[i], k)[0]);
      const put = steps.flatMap((s, i) => (own[i] <= Math.abs(s[1] - s[0]) - 0.4 ? [[(s[0] + s[1] - own[i]) / 2, (s[0] + s[1] + own[i]) / 2, 0]] : []));
      return steps.map((s, i) => {
        const w = own[i]; const mid = (s[0] + s[1]) / 2; if (w <= Math.abs(s[1] - s[0]) - 0.4) return null;
        const at = hi - lo > w + 0.8 ? Math.min(hi - w / 2 - 0.4, Math.max(lo + w / 2 + 0.4, mid)) : mid; let row = 0;
        while (row < 2 && put.some((p) => p[2] === row && p[0] < at + w / 2 + 0.3 && p[1] > at - w / 2 - 0.3)) row++;
        put.push([at - w / 2, at + w / 2, row]); return { shift: at - mid, out: 1.5 + row * 2.8 * k };
      });
    }
    /** The lines of a chain on the paper: those from the building to it, the slashes at its ends and its own last. @param {any} chain @param {number[]} ext @param {number} off @param {number} f millimetres on the paper for a metre */
    function chainLines(chain, ext, off, f) {
      const flat = chain.side[1] === 'y'; const at = ext[{ '-x': 0, '-y': 1, '+x': 2, '+y': 3 }[chain.side]] * f * (flat ? -1 : 1); const out = chain.side === '-y' || chain.side === '+x' ? 1 : -1; const pt = (v, d) => (flat ? [v * f, at + out * d] : [at + out * d, -v * f]);
      return chain.at.flatMap((v) => [...pt(v, 1.5), ...pt(v, off + 1.2), ...pt(v - 0.9 / f, off - 0.9), ...pt(v + 0.9 / f, off + 0.9), ...pt(v - 0.9 / f, off + 0.9), ...pt(v + 0.9 / f, off - 0.9)]).concat(pt(chain.at[0], off), pt(chain.at[chain.at.length - 1], off));
    }
    /** Where a chain's measures are written, as a strip along it on both sides of its line, on the paper. @param {any} chain @param {number[]} ext @param {number} off @param {number} f @param {number} k */
    function chainBoxes(chain, ext, off, f, k) {
      const l = chainLines(chain, ext, off, f).slice(-4); const flat = chain.side[1] === 'y'; const wide = flat ? [0, 3.4 * k] : [3.4 * k, 0];
      return [[Math.min(l[0], l[2]) - wide[0], Math.min(l[1], l[3]) - wide[1], Math.max(l[0], l[2]) + wide[0], Math.max(l[1], l[3]) + wide[1]]];
    }
    /** How much further out the next chain stands for one whose short steps have their measures in rows (P-2967). @param {any} chain @param {number} f @param {number} k */
    function rowsRoom(chain, f, k) {
      if (!chain) return 0; const steps = chain.at.slice(1).map((v, i) => [chain.at[i] * f, v * f]); const texts = steps.map((_s, i) => mm(chain.at[i + 1] - chain.at[i])); const [lo, hi] = [steps[0][0], steps[steps.length - 1][1]];
      // Under the plan and on its right the overall measure is written towards the building, over its line as it is read.
      const inward = chain.side === '-y' || chain.side === '+x'; const half = roomFor.sizeOf(mm((hi - lo) / f), k)[0] / 2;
      return Math.max(0, ...chainPlaces(steps, texts, k).map((p, i) => { if (!p) return 0; const at = (steps[i][0] + steps[i][1]) / 2 + p.shift; const meets = inward && Math.abs(at - (lo + hi) / 2) < half + roomFor.sizeOf(texts[i], k)[0] / 2 + 0.5; return p.out + (2.9 + (meets ? 3.2 : 0)) * k - 4.5 * k; }));
    }
    /** A chain drawn outside its side, `off` mm out: each step measured, the way round that puts the measure outside. */
    function drawChain(ctx, toMm, chain, ext, off, h) {
      const pt = (v) => (chain.side === '-y' ? [v, ext[1]] : chain.side === '+y' ? [v, ext[3]] : chain.side === '-x' ? [ext[0], v] : [ext[2], v]);
      // Bottom and right run with the axis, top and left against it, so that the measure's normal points out.
      const back = chain.side === '+y' || chain.side === '-x';
      const along = chain.side[1] === 'y' ? 0 : 1; const ends = chain.at.map((v) => toMm(pt(v))[along]); const steps = chain.at.slice(1); const texts = steps.map((v, i) => mm(v - chain.at[i]));
      const places = chainPlaces(steps.map((_v, i) => [ends[i], ends[i + 1]]), texts, h.k || 1);
      for (let i = 0; i + 1 < chain.at.length; i++) {
        const a = pt(chain.at[i]); const b = pt(chain.at[i + 1]);
        measure(ctx, toMm(back ? b : a), toMm(back ? a : b), off, texts[i], h, places[i] && { out: places[i].out, shift: along ? [0, places[i].shift] : [places[i].shift, 0] });
      }
    }
    /** The storeys' heights as a chain on the left of a section or an elevation, from the lowest floor to the top. */
    function heightsOf(levels, ext) {
      const list = [...levels.map((l) => l.floor), ext[1], ext[3]].filter((v) => v >= ext[1] - 1e-6 && v <= ext[3] + 1e-6).sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 0.005);
      return list.length >= 2 ? { side: '-x', at: list } : null;
    }
    /** The box of a measure's text, which stands on its line. @returns {{at: number[], angle: number, size: number[]}} */
    const textBox = (x, y, angle, text, k, gap = 0.6) => { const size = roomFor.sizeOf(text, k); const up = gap + (gap < 0 ? -1 : 1) * size[1] / 2; return { at: [x + Math.sin(angle) * up, y - Math.cos(angle) * up], angle, size }; };
    /** A measure between two points on the paper (mm) with ticks, its text along it, `off` mm to the side of the measured line. `place` for one that its own step has no room for (chainPlaces), or a wall's (sheet-apart `measures`, with `box`). */
    function measure(ctx, p, q, off, text, h, place = null) {
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const nx = -(q[1] - p[1]) / len; const ny = (q[0] - p[0]) / len;
      const a = [p[0] + nx * off, p[1] + ny * off]; const b = [q[0] + nx * off, q[1] + ny * off];
      if (ctx.dimension) { const box = place && place.box && (place.shift[0] || place.shift[1] || place.gap < 0) ? roomFor.readable(Math.atan2(q[1] - p[1], q[0] - p[0])) : null; ctx.dimension(p, q, a, b, text, h.k || 1, box === null ? null : textBox((a[0] + b[0]) / 2 + place.shift[0], (a[1] + b[1]) / 2 + place.shift[1], box, text, h.k || 1, place.gap).at); return; }
      ctx.setLineDash([]); ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = '#000000'; ctx.fillStyle = '#000000';
      ctx.beginPath();
      // Extension lines from the building to the measure, and a slash at each end, as building drawings mark them.
      for (const [from, to] of [[p, a], [q, b]]) { ctx.moveTo(from[0] + nx * 1.5 * Math.sign(off), from[1] + ny * 1.5 * Math.sign(off)); ctx.lineTo(to[0] + nx * 1.2 * Math.sign(off), to[1] + ny * 1.2 * Math.sign(off)); }
      ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      const ux = (q[0] - p[0]) / len; const uy = (q[1] - p[1]) / len;
      for (const e of [a, b]) { ctx.moveTo(e[0] - (ux + nx) * 0.9, e[1] - (uy + ny) * 0.9); ctx.lineTo(e[0] + (ux + nx) * 0.9, e[1] + (uy + ny) * 0.9); }
      ctx.stroke();
      const angle = roomFor.readable(Math.atan2(q[1] - p[1], q[0] - p[0]));
      const at = [(a[0] + b[0]) / 2 + (place ? place.shift[0] : 0), (a[1] + b[1]) / 2 + (place ? place.shift[1] : 0)];
      // Outside is over the line as it is read, or under it.
      const gap = !place ? 0.6 : place.box ? place.gap : nx * Math.sin(angle) - ny * Math.cos(angle) >= 0 ? place.out : -place.out;
      ctx.save(); ctx.translate(at[0], at[1]); ctx.rotate(angle);
      ctx.font = h.font(h.SIZE.small); ctx.textAlign = 'center'; ctx.textBaseline = gap < 0 ? 'top' : 'bottom';
      if (h.texts) h.texts.push(textBox(at[0], at[1], angle, text, h.k || 1, gap));
      if (h.clear) { const size = roomFor.sizeOf(text, h.k || 1); roomFor.clear(ctx, [0, -gap - (gap < 0 ? -1 : 1) * size[1] / 2], size); }
      ctx.fillText(text, 0, -gap);
      ctx.restore();
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
    /** A measure along a bent wall: its line `off` mm to the side of the wall's away from `mid`, a slash at each end, its text at the middle. */
    function measureBent(ctx, pts, mid, off, text, h) {
      const way = (i) => { const a = pts[Math.max(0, i - 1)]; const b = pts[Math.min(pts.length - 1, i + 1)]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / len, (b[1] - a[1]) / len]; };
      const m = Math.floor(pts.length / 2); const um = way(m);
      const side = (pts[m][0] - mid[0]) * -um[1] + (pts[m][1] - mid[1]) * um[0] >= 0 ? off : -off;
      ctx.layer = 'DIMENSIONS';
      const line = pts.map((p, i) => { const u = way(i); return [p[0] - u[1] * side, p[1] + u[0] * side]; });
      ctx.setLineDash([]); ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = '#000000'; ctx.fillStyle = '#000000';
      ctx.beginPath(); line.forEach((p, i) => { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
      for (const i of [0, line.length - 1]) {
        const u = way(i); const n = [-u[1] * Math.sign(side), u[0] * Math.sign(side)]; const e = line[i];
        ctx.moveTo(pts[i][0] + n[0] * 1.5, pts[i][1] + n[1] * 1.5); ctx.lineTo(e[0] + n[0] * 1.2, e[1] + n[1] * 1.2);
        ctx.moveTo(e[0] - (u[0] + n[0]) * 0.9, e[1] - (u[1] + n[1]) * 0.9); ctx.lineTo(e[0] + (u[0] + n[0]) * 0.9, e[1] + (u[1] + n[1]) * 0.9);
      }
      ctx.stroke();
      const angle = roomFor.readable(Math.atan2(um[1], um[0]));
      ctx.save(); ctx.translate(line[m][0], line[m][1]); ctx.rotate(angle);
      ctx.font = h.font(h.SIZE.small); ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(text, 0, -0.6); if (h.texts) h.texts.push(textBox(line[m][0], line[m][1], angle, text, h.k || 1));
      ctx.restore(); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
    /** Where a section's line runs on a plan: its ends so many metres outside the extent, from its left as it is seen; null when it goes past it. @param {any} s @param {number[]} ext @param {number[]} [over] left, lower, right, upper */
    function markEnds(s, ext, over = [0.7, 0.7, 0.7, 0.7].map((v) => v * MARGIN)) {
      const { view, near } = s.view ? s : views.section(s);
      return views.lineIn(view, near, ext) && views.lineIn(view, near, [ext[0] - over[0], ext[1] - over[1], ext[2] + over[2], ext[3] + over[3]]);
    }
    /** A section's mark on the plan: a dash-dot line across, its letter at each end with its sheet's number (P-909) and an arrow the way it looks. */
    function sectionMark(ctx, toMm, s, ext, h, over, own = 0, places = null, others = []) {
      const ends = markEnds(s, ext, over);
      if (!ends) return; const K = Math.max(1, h.k || 1);
      ctx.layer = 'SECTIONS';
      const [a, b] = ends.map((e, i) => { const p = toMm(e); return places ? [p[0] + places[i].shift[0], p[1] + places[i].shift[1]] : p; });
      ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = '#000000'; ctx.fillStyle = '#000000';
      ctx.setLineDash([6, 1.2, 0.8, 1.2]);
      for (const [p, q] of roomFor.past(a, b, (h.texts || []).concat(others))) { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); }
      ctx.setLineDash([]);
      // A section looks to the left of its line: one along the model's X to +Y, up on the sheet.
      const { view } = s.view ? s : views.section(s); const look = [view.look[0] * K, (-view.look[1] || 0) * K];
      ctx.font = h.font(h.SIZE.head, true); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const [i, e] of [a, b].entries()) {
        ctx.beginPath(); ctx.moveTo(e[0], e[1]); ctx.lineTo(e[0] + look[0] * 4, e[1] + look[1] * 4); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(e[0] + look[0] * 5.2, e[1] + look[1] * 5.2); ctx.lineTo(e[0] + look[0] * 3.4 - look[1] * 1, e[1] + look[1] * 3.4 + look[0] * 1); ctx.lineTo(e[0] + look[0] * 3.4 + look[1] * 1, e[1] + look[1] * 3.4 - look[0] * 1); ctx.closePath(); ctx.fill();
        ctx.fillText(s.id, e[0] - look[0] * 3, e[1] - look[1] * 3);
        const on = places && places[[a, b].indexOf(e)].bare ? '' : sheetMarks.text(s.sheets, own);
        if (on && places && places[i].way) { const c = places[i].boxes[2].at; const o = toMm([0, 0]); ctx.save(); ctx.font = h.font(h.SIZE.small); ctx.fillText(on, c[0] + o[0], c[1] + o[1]); ctx.restore(); } else if (on) { ctx.save(); ctx.font = h.font(h.SIZE.small); if (Math.abs(look[0]) > 0.5 * K) ctx.textAlign = look[0] < 0 ? 'left' : 'right'; ctx.fillText(on, e[0] - look[0] * 5.5, e[1] - look[1] * 6.5); ctx.restore(); }
      }
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }

    /** The heights within a crop, else the whole's: a crop's own limits are no heights of the building. */
    function heightsIn(levels, whole, box) {
      const all = heightsOf(levels, whole);
      if (!all || !box) return all;
      const at = all.at.filter((v) => v >= box[1] - 1e-6 && v <= box[3] + 1e-6);
      return at.length >= 2 ? { side: '-x', at } : null;
    }
    /** The ground's line on the paper (mm), and the way the existing one is dashed when there is a new one. */
    const GROUND = { width: 0.7, old: 0.35, dash: [4, 1.2] };
    /** The extent with the ground beside and under the building in it. @param {number[]} ext @param {any} G groundOn's */
    function withGround(ext, G) {
      const zs = (G ? G.lines : []).flatMap((l) => [ext[0], ext[2]].map((u) => groundMod.levelAt(l.profile, u)).concat(l.profile.flatMap((p) => [p[0] > ext[0] && p[0] < ext[2] ? p[1] : null, p[2] > ext[0] && p[2] < ext[2] ? p[3] : null]))).filter((v) => v !== null);
      return zs.reduce((e, z) => [e[0], Math.min(e[1], z), e[2], Math.max(e[3], z)], ext);
    }
    /** The ground's levels at the building's corners, each line's own. @param {any} G @returns {Array<{kind: string, at: number[][]}>} */
    const cornersOf = (G) => (G ? G.lines : []).map((l) => ({ kind: l.kind, at: G.corners.map((u) => [u, groundMod.levelAt(l.profile, u, 0.5)]).filter((x) => x[1] !== null) }));
    /** What the title block says of the ground and the roof: a section with a line each, or none. A section across a road says the ground at the road's line, as no house stands there. @param {any} G @param {number|null} [u] where the line is */
    function groundLines(G, u = null) {
      if (!G) return [];
      const lines = u !== null ? G.lines.map((/** @type {any} */ l) => ({ kind: l.kind, z: groundMod.levelAt(l.profile, u) })).filter((/** @type {any} */ x) => x.z !== null).map((/** @type {any} */ x) => t('drawing.ground.line' + (x.kind ? '.' + x.kind : ''), { level: signed(x.z) })) : cornersOf(G).filter((c) => c.at.length).map((c) => { const z = c.at.map((x) => x[1]); return t('drawing.ground.' + (c.kind || 'one'), { level: signed(z[0]) + (signed(z[0]) === signed(z[z.length - 1]) ? '' : ` / ${signed(z[z.length - 1])}`) }); });
      if (G.missed) lines.push(t('drawing.ground.missed'));
      if (G.roof) lines.push(t('drawing.roof', { ridge: signed(G.roof.ridge), eaves: signed(G.roof.eaves), slope: G.roof.slopes.slice(0, 3).map((v) => i18n.formatNumber(v, { maximumFractionDigits: 1 }) + '°').join(', ') }));
      return lines.length ? [{ heading: t(!G.lines.length && !G.missed ? 'drawing.roof.heading' : u !== null && !G.roof ? 'drawing.ground.heading' : 'drawing.ground'), lines }] : [];
    }
    /**
     * Where the ground's levels and the roof's slopes stand on an upright drawing, clear of its lines (P-1141, viz/sheet-room), and how far out the storeys' names begin.
     * @param {any} G @param {number[]} ext @param {{scale: number, k: number, box: number[]|null, solid: number[], lines: number[]}} o solid what is drawn, lines with the storeys' levels @param {number} right where the drawing and the linked files drawn in full end (metres)
     */
    function wordsFor(G, ext, o, right) {
      const none = { ground: [], slopes: [], right, boxes: [] }; if (!G || o.box) return none;
      const f = 1000 / o.scale; const k = Math.max(1, o.k); const line = (l) => l.profile.flatMap((p) => p.slice(0, 4));
      const at = (side, i, far) => { const u = G.corners[side < 0 ? 0 : 1] + (side * far) / f; const z = groundMod.levelAt(G.lines[i].profile, u, 0.5); return z === null ? null : { u, z }; };
      const corners = (G.corners[1] - G.corners[0]) * f < 10 * k ? [] : [0, 1].map((c) => G.lines.map((l) => { const z = groundMod.levelAt(l.profile, G.corners[c], 0.5); return z === null ? null : { u: G.corners[c], z, text: signed(z) }; }));
      const ground = roomFor.groundSigns(corners, at, { scale: o.scale, k, lines: o.solid });
      const lines = o.lines.concat(roomFor.linesOf(G.lines.map(line), o.scale));
      const slopes = (G.roof ? G.roof.profiles : []).slice(0, 6).filter((s) => Math.hypot(s.line[2] - s.line[0], s.line[3] - s.line[1]) * f >= 12).map((s) => {
        const text = i18n.formatNumber(Math.round(s.slope * 10) / 10, { maximumFractionDigits: 1 }) + '°'; const size = roomFor.sizeOf(text, k); const [a, b, c, d] = s.line;
        return Object.assign({ text, size }, roomFor.along([a * f, -b * f], [c * f, -d * f], size, 0.8, lines));
      });
      return { ground, slopes, right, boxes: ground.concat(/** @type {any[]} */ (slopes)).map((x) => { const r = x.size[0] / 2; const v = x.angle ? r : x.size[1] / 2; return [x.at[0] / f, -x.at[1] / f, r, v, r, v]; }) };
    }
    /**
     * The ground's line, the new heavy and whole and the existing thinner and dashed beside it, with its level at the building's
     * corners, and the roof's ridge, eaves and slopes. @param {any} G @param {any[]} levels the storeys', whose words are not written over @param {any} W wordsFor's
     */
    function drawGround(ctx, toMm, G, ext, L, h, box, levels, W) {
      if (!G) return;
      const out = L.margin * 0.3; const lo = ext[0] - (box ? 0 : out); const hi = ext[2] + (box ? 0 : out);
      ctx.strokeStyle = '#000000'; ctx.fillStyle = '#000000'; ctx.layer = 'GROUND';
      for (const l of G.lines) {
        const old = l.kind === 'old' && G.lines.length > 1; const line = [];
        for (const p of l.profile) {
          const a = Math.max(p[0], lo); const b = Math.min(p[2], hi);
          if (b - a > 1e-6) line.push(a, groundMod.levelAt([p], a), b, groundMod.levelAt([p], b));
        }
        parts.clipTo(ctx, toMm, box, () => stroke(ctx, parts.joined(line), toMm, old ? GROUND.old : GROUND.width, '#000000', old ? GROUND.dash : []));
      }
      if (box) return;
      const words = (text, x, y, align, base) => { ctx.textAlign = align; ctx.textBaseline = base; ctx.fillText(text, x, y); };
      ctx.setLineDash([]); ctx.lineWidth = h.LINE_THIN; ctx.font = h.font(h.SIZE.small);
      const o = toMm([0, 0]);
      for (const x of W.ground) {
        const p = [o[0] + x.tip[0], o[1] + x.tip[1]]; const c = [o[0] + x.at[0], o[1] + x.at[1]]; const way = x.over ? -1 : 1;
        roomFor.clear(ctx, c, x.size);
        ctx.beginPath(); ctx.moveTo(p[0], p[1] + way * 0.4); ctx.lineTo(p[0] - 0.8, p[1] + way * 1.4); ctx.lineTo(p[0] + 0.8, p[1] + way * 1.4); ctx.closePath(); ctx.stroke();
        words(x.text, c[0], c[1], 'center', 'middle');
      }
      if (G.roof) {
        ctx.layer = 'LEVELS';
        const room = 3.4 * (h.k || 1);
        /** How far down the sheet the storey's level nearest z lies from it, when their words would meet; null else. */
        const near = (z) => levels.map((l) => toMm([0, l.floor])[1] - toMm([0, z])[1]).filter((d) => Math.abs(d) < room).sort((a, b) => Math.abs(a) - Math.abs(b))[0] ?? null;
        for (const [key, z] of [['ridge', G.roof.ridge], ['eaves', G.roof.eaves]]) {
          if (z < ext[1] || z > ext[3] + 1e-3) continue;
          const a = toMm([W.right + L.margin * 0.05, z]); const c = toMm([W.right + L.margin * 0.3, z]);
          ctx.setLineDash([3, 1.5]); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.stroke(); ctx.setLineDash([]);
          // A storey's words stand on its line: just over a level these stand above them, at it and just under it below their own line.
          const d = near(z); const under = d !== null && d < 0.1;
          words(`${t('drawing.roof.' + key)} ${signed(z)}`, c[0] + 1, c[1] + (under ? 0.4 : d === null ? -0.4 : d - 0.4 - room), 'left', under ? 'top' : 'bottom');
        }
        for (const s of W.slopes) {
          const c = [o[0] + s.at[0], o[1] + s.at[1]]; roomFor.clear(ctx, c, s.size, s.angle);
          ctx.save(); ctx.translate(c[0], c[1]); ctx.rotate(s.angle); words(s.text, 0, 0, 'center', 'middle'); ctx.restore();
        }
      }
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }

    /** How far outside the building the measures of an upright drawing stand (mm). @param {number} k */
    const OFF = (k) => 8 + 4.5 * Math.max(0, k - 1);
    /** The storeys' names and heights at `u`, on a white ground: a linked file drawn in grey may lie behind them. */
    function drawLevels(ctx, toMm, levels, u, h) {
      const k = Math.max(1, h.k || 1);
      for (const l of levels) { const c = toMm([u, l.floor]); const text = `${l.name} ${signed(l.floor)}`; const size = roomFor.sizeOf(text, k); roomFor.clear(ctx, [c[0] + 1 + size[0] / 2, c[1] - 0.3 - size[1] / 2], size); ctx.fillText(text, c[0] + 1, c[1] - 0.4); }
    }
    /** The details taken from a drawing with their part of it and their scale (P-408). @param {any[]|undefined} list @param {number[]} ext */
    const detailsOf = (list, ext, sheet) => (list || []).map((x) => { const b = parts.cropped(ext, x.crop); return b ? { id: x.detail, on: sheetMarks.text([x.sheetNo].filter(Boolean), sheet && sheet[0]), crop: b, scale: Number(x.scale) || (x.joint ? 0 : parts.layoutOf(b, x).scale) } : null; }).filter(Boolean);
    /** A drawing's kind in the title block, with the detail's name before it when it is one. */
    const detailName = (d, kind) => (d.detail ? `${t('drawing.detail', { name: d.detail })}, ${kind}` : kind);
    /**
     * A drawing's keynotes (P-842, viz/sheet-notes): its own texts as numbers, or its elements' words at places clear of `boxes` (metres and
     * the room around them in mm: [u, v, left, up, right, down]) and of the measures along the sides; null when it has none.
     * @param {any} d @param {Map<number, any>|undefined} keys what an element's keynote can say @param {Array<{id: any, segs: number[]}>} elements
     * @param {{ext: number[], box: number[]|null, scale: number, k: number, margin: number, boxes: number[][], levels?: any[], sides?: string[]}} o
     */
    function keynotesOf(d, keys, elements, o) {
      if (!d.keynotes) return null;
      if (d.keynotes === 'notes') return sheetNotes.marksOfNotes(d.notes, o);
      return sheetNotes.marksOf(elements, (id) => { const x = (keys || new Map()).get(id); return x && x[d.keynotes] ? { text: x[d.keynotes], element: x.guid || id } : null; }, { scale: o.scale, k: o.k, box: o.box, taken: takenOf(d, o) });
    }
    /** The labels of a drawing's elements (P-950, viz/sheet-tags), clear of what else is written and of its keynotes; null when it has none. @param {any} d @param {Map<number, any>|null|undefined} tags tagsOf's @param {any[]} elements @param {any} K keynotesOf's @param {any} o keynotesOf's */
    function labelledOf(d, tags, elements, K, o) {
      if (!tags) return null;
      const f = 1000 / o.scale; const r = (sheetNotes.RADIUS + 0.4) * Math.max(1, o.k);
      const placed = sheetTags.place(elements, (id) => tags.get(id) || null, { scale: o.scale, k: o.k, box: o.box, taken: takenOf(d, o).concat((K ? K.marks : []).map((m) => [m.at[0] * f - r, -m.at[1] * f - r, m.at[0] * f + r, -m.at[1] * f + r])) });
      return Object.assign(placed, { lacking: /** @type {any} */ (tags).lacking || [] });
    }
    /**
     * The labels of a plan with its road signs' codes among them (P-2226), as 3D and the plan in Rita write them. A sign's board is often over the cut and not
     * drawn: its label then points at where it stands. @param {any} d @param {Map<number, any>|null|undefined} tags @param {Array<{id: number, text: string, element: any, at: number[]}>} codes @param {any[]} elements @param {any} K @param {any} o labelledOf's
     */
    function codedOf(d, tags, codes, elements, K, o) {
      if (!codes.length) return labelledOf(d, tags, elements, K, o);
      const all = /** @type {any} */ (new Map(tags || [])); all.lacking = tags && /** @type {any} */ (tags).lacking; for (const x of codes) all.set(x.id, { lines: sheetTags.linesOf([x.text]), element: x.element });
      const drawn = new Set(elements.filter((e) => e.segs.length).map((e) => e.id)); const here = codes.filter((x) => !drawn.has(x.id)).map((x) => ({ id: x.id, segs: [x.at[0] - 0.02, x.at[1], x.at[0] + 0.02, x.at[1]], cut: false }));
      return labelledOf(d, all, elements.concat(here), K, o);
    }
    /** The road signs of the file that have a code (data/ifc-step's plan). @param {any} c contextOf's */
    const roadSigns = (c) => ((c.step && c.step.plot) || []).filter((/** @type {any} */ x) => x.kind === 'sign' && x.name);
    /** What is cut and what is seen, as a drawing's keynotes and labels take them. @param {any[]|undefined} cuts @param {any[]} [seen] @param {any[]} [shared] data/hidden-lines' */
    const markable = (cuts, seen = [], shared = []) => (cuts || []).map((c) => ({ id: c.id, segs: c.segments, cut: true })).concat(seen.concat(shared).map((e) => ({ id: e.id, segs: e.whole || e.edges, cut: false })));
    /** Where a drawing has something written, in millimetres on the paper. @param {any} d @param {any} o keynotesOf's @returns {number[][]} */
    function takenOf(d, o) {
      const f = 1000 / o.scale; const k = Math.max(1, o.k); const e = o.ext;
      const taken = o.boxes.map((b) => [b[0] * f - b[2], -b[1] * f - b[3], b[0] * f + b[4], -b[1] * f + b[5]]);
      for (const l of o.levels || []) taken.push([((o.right ?? e[2]) + o.margin * 0.3) * f, -l.floor * f - 4 * k, ((o.right ?? e[2]) + o.margin * 0.3) * f + 30 * k, -l.floor * f + 1]);
      // The measures along the sides, from the building to outside the last of them.
      const out = Math.max(8 + 9 * k, o.out || 0); const far = [e[0] * f - out, -e[3] * f - out, e[2] * f + out, -e[1] * f + out];
      for (const side of o.box ? [] : o.sides || []) taken.push(side === '-y' ? [far[0], -e[1] * f + 5, far[2], far[3]] : side === '+y' ? [far[0], far[1], far[2], -e[3] * f - 5] : side === '-x' ? [far[0], far[1], e[0] * f - 5, far[3]] : [e[2] * f + 5, far[1], far[2], far[3]]);
      // A text of the drawing's own, about as wide as it is written.
      for (const x of d.notes || []) taken.push([x.at[0] * f - 1, -x.at[1] * f - 2.5 * k, x.at[0] * f + 1.8 * k * x.text.length, -x.at[1] * f + 2.5 * k]);
      return taken.concat(sheetSigns.boxes(o.signs || [], o.scale, k));
    }
    /** A drawing's signs (P-951) with what each says, those in the part shown. @param {any} d @param {number[]|null} box @param {Array<number|null>|undefined} heights the model's under each on a plan @param {{scale: number, k: number, lines: () => number[]}} o the drawing's lines on the paper */
    const signsOf = (d, box, heights, o) => sheetSigns.resolve(d.signs, { upright: d.kind === 'section' || d.kind === 'elevation', heights, scale: o.scale, k: Math.max(1, o.k), lines: (d.signs || []).length ? o.lines() : undefined, inside: box ? (p) => parts.inside(box, p) : undefined });
    /** The lists a drawing asks for, as sections of the column (P-842). @param {any} d @param {any} K keynotesOf's @param {any} look viz/sheet-notes legendSection's */
    const listsOf = (d, K, look, T = null) => [T && T.left ? { heading: t('drawing.tags'), lines: [t('drawing.tags.left', { n: T.left })] } : null, K ? sheetNotes.keynoteSection(K.list) : null, d.legend ? sheetNotes.legendSection(Object.assign({ look: d.look, hidden: HIDDEN, crop: !!d.crop, keynotes: !!(K && K.list.length) }, look)) : null].filter(Boolean);
    /** What the lists have, for the tests. */
    const listFacts = (K, lists, T = null, signs = []) => Object.assign({}, signs.length ? { signs } : {}, T ? { tags: T.tags, tagsLeft: T.left, tagsLacking: T.lacking || [] } : {}, K ? { keynotes: K.list, marks: K.marks } : {}, lists.some((s) => s.legend) ? { legend: lists.find((s) => s.legend).items.map((x) => x.text) } : {});
    /** Some names in a row, each once, and how many more there are. @param {string[]} list */
    const named = (list) => { const all = [...new Set(list.filter(Boolean))]; return all.slice(0, 12).join(', ') + (all.length > 12 ? ` + ${all.length - 12}` : ''); };
    /** The drawing's own texts, or their numbers, and the keynotes; in CAD, which has no column, the texts themselves. */
    function drawOwn(ctx, toMm, d, K, h, T, places) {
      if (places.signs.length) sheetSigns.draw(ctx, toMm, places.signs, places.scale, h);
      if (T) sheetTags.draw(ctx, toMm, T.tags, h);
      const own = d.keynotes === 'notes';
      if (!own || ctx.layered) parts.drawNotes(ctx, toMm, d.notes, h);
      if (K && !(own && ctx.layered)) sheetNotes.drawMarks(ctx, toMm, K.marks, h);
    }
    /** The keynotes a drawing in IFC has as labels of their own; its own texts are there already. */
    const marksFor = (d, K) => (K && d.keynotes !== 'notes' ? K.marks : []);
    /** The grid of an upright picture, the room its tags take and the sheet's layout with it. @param {any[]|undefined} axes viz/sheet-grid uprightOf's @param {any} d @param {number[]} ext @param {number[]|null} box @param {number} k @param {{near?: number, far?: number}} [seen] @param {number[]|null} [spill] viz/sheet-links' @param {number} [names] namesWidth's @param {any} [V] viz/sheet-links' view */
    function uprightOf(axes, d, ext, box, k, seen = {}, spill = null, names = 0, V = null) {
      const at = (scale) => (axes && axes.length && d.grid !== false ? sheetGrid.uprightGrid(axes, { ext, scale, k, crop: !!box, off: 3, ...seen }) : null);
      const beside = V && V.boxes && V.boxes.length && !box; const moved = (scale) => ['-x', '-y'].map((side) => sheetLinks.offsetOf(V, ext, side, OFF(k), 4 * Math.max(1, k), scale)).map((v) => (v > OFF(k) + 0.01 ? v + 4 * Math.max(1, k) + 2 : 0));
      const room = at(100) || spill || beside ? (scale) => { const g = at(scale); const need = sheetLinks.wider(g ? g.need.slice() : [0, 0, 0, 0], spill, scale); if (beside) moved(scale).forEach((v, i) => { need[i] = Math.max(need[i], v); }); return spill && spill[2] > 0.001 && names ? [need[0], need[1], Math.max(need[2], (spill[2] * 1000) / scale + parts.marginOf(scale, !!box) * 300 / scale + names), need[3]] : need; } : null; const L = parts.layoutOf(ext, d, room);
      return { grid: at(L.scale), room, L };
    }
    /** What the sheet list needs of a drawing: where it ends, its paper and its scale, as the drawn sheet has them (P-1145). */
    const laidOut = (ext, room, drawing, L) => ({ ext, room, drawing, paper: L.paper, orientation: L.orientation, scale: L.scale, site: {} });
    /** The room the storeys' names take outside a linked file (mm). @param {any[]} levels @param {number} k */
    const namesWidth = (levels, k) => 2 + Math.max(0, ...levels.map((l) => roomFor.sizeOf(`${l.name} ${signed(l.floor)}`, Math.max(1, k))[0]));
    const hasGrid = (grid) => !!grid && grid.lines.length > 0;
    /** What a drawing has of the grid, for the tests. */
    const gridFacts = (grid) => (hasGrid(grid) ? { grid: { axes: grid.lines.length, lines: grid.lines, tags: grid.tags } } : {});
    /** The ground's kinds of lines, as the legend names them. */
    const groundKinds = (G) => (!G ? [] : G.lines.length > 1 ? G.lines.map((l) => l.kind || 'one') : G.lines.map(() => 'one'));
    /** The ink without a definition: what the sheets drew before styles (black), and no element marked. */
    const PLAIN = () => ({ material: '', cut: LINE_CUT, seen: LINE_VIEW, mark: '', color: '#000000', dash: [], hatch: null });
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
     * @param {{drawing?: any, details?: any[], paint?: (material: string, scale: number) => any, above?: any[], reach?: number, facts: {model: string, file: string, sha256: string, date: string}, north?: any, sections?: Array<{id: string, axis: 'x'|'y', at: number, sheets?: number[]}>, elevations?: Array<{side: string, name: string, sheets: number[]}>, sheet?: number[], step?: any,
     *   cuts?: Array<{id: number, segments: number[]}>, below?: any[], labels?: Map<number, string>|null, style?: (id: number) => any, shown?: (id: number) => boolean,
     *   cut?: number, depth?: number, phase?: string, phases?: string[]}} o
     *   sections and elevations what to mark, with the numbers of their sheets; sheet [n, of] the sheet's number in the set; step the same storey of data/ifc-step's plan, for
     *   the walls' lengths and the doors and windows; cuts each element's cut (else the storey's walls in black); below what is seen
     *   below the cut (data/model-elevations from 'top'); labels the doors' and windows' labels by id (else their tags); colours a room's colour by its id (viz/room-colours); style and
     *   shown an element's style and whether it is drawn; cut the cut's height, heights the model's under each spot height, depth how far below it is seen, phase the drawing's;
     *   keys what a keynote can say of each element (data/model-drawings keysOf), tags what each element's label says (tagsOf);
     *   linked what the sheet needs to know of the linked files drawn (viz/sheet-links of's view);
     *   drawing the drawing of the definition (its paper, scale, crop, texts, measures and kind; a ceiling's `below` is what lies
     *   above its cut, `reach` how far up), details the details taken from it, above what is dashed over the cut, paint how a
     *   material is drawn where it is cut (viz/model-hatch paintOf)
     */
    const planSheetOf = (storey, o) => turns.whole(planSheetWork(storey, o));
    /** The work of planSheetOf, resting where it takes time: what is drawn is the same however it rests (P-1917). @param {any} storey @param {any} o @returns {Generator<any, any, any>} */
    function* planSheetWork(storey, o) {
      const d = o.drawing || {}; const ceiling = d.kind === 'ceiling';
      const whole = boxOfSegments(storey.walls) || storey.box;
      const all = o.services && o.services.ext ? [0, 1, 2, 3].map((i) => (i < 2 ? Math.min : Math.max)(boxOfSegments(storey.walls) ? whole[i] : o.services.ext[i], o.services.ext[i])) : whole; // the installations count in what is shown, not in the building's measures
      const ext = parts.cropped(all, d.crop) || all;
      const box = d.crop ? ext : null; const within = (p) => !box || parts.inside(box, p);
      const k = parts.textScale(d.text); const big = Math.max(1, k);
      const style = o.services ? () => quiet : o.style || PLAIN;
      const shown = o.shown || (() => true);
      const measures = d.measures || 'walls'; const wanted = (what) => measures === what || measures === 'both';
      // What is to be sawn out of a wall on a demolition plan is measured as the hole it leaves (P-2582): in the chain along an outer side, else along its own wall.
      const sawn = o.phase === 'demolition' && !ceiling ? sheetHoles.sawn(o.step, (id) => shown(id) && style(id).mark === 'demolish').map((x) => ({ wall: x.wall, ends: x.ends.map((p) => worldOf(o.step.frame || { origin: [0, 0, 0], angle: 0 }, p)) })) : [];
      const inner = measures === 'none' || measures === 'outer' ? [] : sawn.filter((x) => !chainsOf([x], whole).length); const lines0 = ceiling || !(wanted('walls') || inner.length) ? [] : wallLinesOf(o.step, shown); const parted = sheetHoles.measured(lines0, inner);
      const walls = lines0.flatMap((w) => parted.get(w.id) || (wanted('walls') ? [w] : [])).filter((w) => within(w.a) && within(w.b));
      const S0 = o.services || null; const quiet = S0 ? { cls: 'BUILDING', cut: 0.25, seen: LINE_VIEW, mark: '', color: theme.tokens().drawing.linked, dash: [], material: '', hatch: null } : null;
      const fills = fillsOf(o.step).filter((f) => shown(f.id) && f.at.some(within)).map((f) => (o.labels ? Object.assign(f, { label: o.labels.get(f.id) || '' }) : f)).map((f) => (o.tags && o.tags.has(f.id) ? Object.assign({}, f, { label: '' }) : f)); // labelled as chosen (P-950), not twice
      // The outlets', switches', luminaires' and detectors' symbols (P-984), in a ceiling plan what is in the ceiling.
      const signs = devices.marksOf(o.step).map((m) => { const frame = o.step.frame || { origin: [0, 0, 0], angle: 0 }; const at = worldOf(frame, m.at); return Object.assign({}, m, { at, out: m.out ? worldOf({ origin: [0, 0], angle: frame.angle }, m.out) : null }); }).filter((m) => shown(m.id) && within(m.at) && !(ceiling && m.out) && !(S0 && !['all', 'power'].includes(d.services.show)));
      const open = sheetHoles.open(o.step, shown).map((ends) => ({ ends: ends.map((p) => worldOf(o.step.frame || { origin: [0, 0, 0], angle: 0 }, p)) })); // the holes that stand open too (P-2561)
      const chains = measures === 'none' || ceiling ? [] : chainsOf(fills.concat(/** @type {any} */ (open), /** @type {any} */ (sawn)), whole).map((c) => chainIn(c, whole, box)).filter(Boolean);
      const overall = measures !== 'none' && !box;
      const crossed = ceiling ? [] : (o.sections || []).filter((s) => markEnds(s, ext)); const marked2 = crossed.flatMap((s) => markEnds(s, ext));
      // How far out the measures are: the walls', the chains past the openings and the overall ones outside them; the grid's tags stand past those.
      const off = 8 + 4.5 * (big - 1); const out = chains.length ? off + 4.5 * big : off;
      // Beside a linked building a chain stands past it, and the overall measures on the other side of the house when that is free (P-1035).
      const offAt = (side, at) => sheetLinks.offsetOf(o.linked, whole, side, off, 4 * big, at); const outAt = (side, at) => sheetLinks.offsetOf(o.linked, whole, side, chains.some((c) => c.side === side) ? offAt(side, at) + 4.5 * big + rowsRoom(chains.find((c) => c.side === side), 1000 / at, big) : out, 4 * big, at);
      const overallAt = (at) => (!overall ? [] : [['-y', '+y'], ['-x', '+x']].map((pair) => { const far = pair.map((side) => outAt(side, at) - (chains.some((c) => c.side === side) ? off + 4.5 * big : out)); return pair[far[0] > 0.01 && far[1] < far[0] ? 1 : 0]; }));
      const past = (side, at) => (overallAt(at).includes(side) ? outAt(side, at) + 4 * big : chains.some((c) => c.side === side) ? offAt(side, at) + 4 * big + rowsRoom(chains.find((c) => c.side === side), 1000 / at, big) : walls.length ? 8 * big : 3);
      const axes = d.grid === false ? [] : sheetGrid.axesOf(o.step); const over = MARGIN * 0.7 - 1e-6; const marksAt = (k, lower) => marked2.filter((p) => (lower ? p[k] <= ext[k] - over : p[k] >= ext[k + 2] + over)).map((p) => p[1 - k]);
      const gridAt = (at) => (axes.length ? sheetGrid.planGrid(axes, { ext, scale: at, k, crop: !!box, off: { left: past('-x', at), bottom: past('-y', at), right: past('+x', at), top: past('+y', at) }, marks: { top: marksAt(1, false), bottom: marksAt(1, true), left: marksAt(0, true), right: marksAt(0, false) } }) : null);
      // The sections' marks stand outside the measures of the sides they cross, letters, numbers and all (P-2887).
      const SECTION_SIDES = ['-x', '-y', '+x', '+y']; const crossing = SECTION_SIDES.map((side, i) => marked2.some((p) => (i < 2 ? p[i] < ext[i] - 0.01 : p[i - 2] > ext[i] + 0.01)));
      let tight = false; const markHalf = (i) => (i % 2 ? 1.3 * big : Math.max(1.6, ...crossed.map((s) => roomFor.sizeOf(sheetMarks.text(s.sheets, o.sheet && o.sheet[0]), big)[0] / 2)));
      const crossedAt = (at) => SECTION_SIDES.map((side, i) => { const own = (0.7 * parts.marginOf(at, !!box) * 1000) / at; return crossing[i] && !tight ? Math.max(own, past(side, at) + markHalf(i) + 0.5) : own; });
      // Two sections near each other have their marks beside each other, or one of them a row further out (P-2967).
      const markPlaces = (at, more = {}) => sheetApart.ends(crossed.map((s) => { const f = 1000 / at; const { view } = s.view ? s : views.section(s); return { id: String(s.id), words: sheetMarks.text(s.sheets, o.sheet && o.sheet[0]), look: [view.look[0], -view.look[1] || 0], ends: markEnds(s, ext, crossedAt(at).map((v) => v / f)).map((p) => [p[0] * f, -p[1] * f]) }; }), { k: big, ...more });
      const rowsOut = (at) => { const out = [0, 0, 0, 0]; if (crossed.length > 1) markPlaces(at).forEach((x, i) => markEnds(crossed[i], ext).forEach((p, j) => SECTION_SIDES.forEach((_s, n) => { if (n < 2 ? p[n] < ext[n] - 0.01 : p[n - 2] > ext[n] + 0.01) out[n] = Math.max(out[n], x[j].out); }))); return out; };
      const crossedNeed = (at) => { const more = tight ? [] : rowsOut(at); return crossedAt(at).map((v, i) => (crossing[i] && !tight ? v + more[i] + markHalf(i) + 0.5 : 0)); };
      // The elevations' marks (P-909) stand outside the measures and the axes' tags of their sides, on a plan shown whole.
      const fronts = ceiling || box ? [] : o.elevations || []; const SIDE_AT = { '-x': 0, '-y': 1, '+x': 2, '+y': 3 };
      const outside = (side, g, at) => Math.max(past(side, at), g ? g.need[SIDE_AT[side]] : 0);
      const viewsAt = (at, g) => sheetMarks.placesOf(fronts, { ext, scale: at, margin: parts.marginOf(at, !!box), off: (side) => outside(side, g, at), taken: (side) => marksAt(side[1] === 'y' ? 1 : 0, side[0] === '-'), own: o.sheet && o.sheet[0], k, crossed: (side) => crossedNeed(at)[SIDE_AT[side]] });
      const spill = sheetLinks.spillOf(o.linked, ext, box);
      const neighbours = !!(o.linked && o.linked.boxes && o.linked.boxes.length);
      const room = axes.length || fronts.length || spill || neighbours || crossed.length ? (at) => { const g = gridAt(at); const need = g ? g.need.slice() : [0, 0, 0, 0]; if (neighbours) for (const side of ['-x', '-y', '+x', '+y']) need[SIDE_AT[side]] = Math.max(need[SIDE_AT[side]], past(side, at) + 2); crossedNeed(at).forEach((v, i) => { need[i] = Math.max(need[i], v); }); for (const x of viewsAt(at, g)) need[SIDE_AT[x.view.side]] = Math.max(need[SIDE_AT[x.view.side]], x.off + sheetMarks.TALL * big); return sheetLinks.wider(need, spill, at); } : null;
      let L = parts.layoutOf(ext, d, room);
      // The drawing's scale goes before the marks' room: where they would make it smaller, or leave the frame, they stand as near as the margin has them.
      if (crossed.length) { tight = true; const near = parts.layoutOf(ext, d, room); if (near.scale < L.scale || (near.fits && !L.fits)) {
          // The margin is air: where the frame holds the marks outside the measures at that scale, over the declaration, they stand there all the same (P-2967).
          tight = false; const wide = parts.layoutOf(ext, Object.assign({}, d, { scale: near.scale }), room); const need = room ? room(near.scale) : [0, 0, 0, 0]; const m = (parts.marginOf(near.scale, !!box) * 1000) / near.scale; const tall = ((ext[3] - ext[1]) * 1000) / near.scale + Math.max(m, need[1]) + Math.max(m, need[3]);
          if (!d.cell && wide.fits && tall <= parts.frameOf(wide.paper, wide.orientation).h - parts.FREE_BELOW) L = wide; else { tight = true; L = near; }
        } else tight = false; }
      if (o.measure) return laidOut(ext, room, d, L);
      const scale = L.scale; const grid = gridAt(scale);
      // A wall along the whole of a side is as long as the overall measure there, which stands once (P-2941).
      const lone = walls.filter((w) => w.pts || !overallAt(scale).some((side) => { const k = side[1] === 'y' ? 0 : 1; const line = whole[{ '-x': 0, '-y': 1, '+x': 2, '+y': 3 }[side]]; return [w.a, w.b].every((p) => Math.abs(p[1 - k] - line) < 0.8) && Math.abs(Math.min(w.a[k], w.b[k]) - whole[k]) < 0.005 && Math.abs(Math.max(w.a[k], w.b[k]) - whole[k + 2]) < 0.005; }));
      const middle = [(whole[0] + whole[2]) / 2, (whole[1] + whole[3]) / 2];
      const rooms = (storey.rooms || []).map((r) => ({ name: String(r.name || ''), area: Math.round(areaOf(r.tris) * 10) / 10, at: middleOf(r.tris), outline: r.outline, height: r.height, paint: o.colours ? o.colours(r.id) : null, tag: (o.tags && o.tags.get(r.id)) || null })).filter((r) => !box || !r.at || within(r.at));
      for (const r of rooms) r.lines = nameLines(r, 1000 / scale, k);
      const beyond = crowded(measuredAt(lone, middle, scale, big), scale, big);
      const insides = wanted('rooms') ? rooms.map((r) => parts.roomMeasures(r.outline || [], ringsOf, beyond).filter((m) => within(m.a) && within(m.b))) : []; yield; yield* clearing(rooms, signs, insides.flat(), scale, k, S0 ? sheetServices.clutter(S0.read, d.services, { ...S0, scale, k }) : { boxes: [], lines: (o.cuts || []).map((c) => c.segments).concat(ceiling ? [] : fills.flatMap((x) => x.lines.map(roomFor.chain))) });
      const details = detailsOf(o.details, whole, o.sheet);
      const paint = o.paint && !S0 ? (m) => o.paint(m, scale) : null;
      const total = rooms.reduce((s, r) => s + r.area, 0);
      const marked = (o.cuts || []).concat(o.below || []).some((c) => style(c.id).mark);
      const sections = [{ heading: t('drawing.rooms'), lines: rooms.length
        ? [...rooms.map((r) => t('drawing.room', { name: r.name || t('drawing.room.unnamed'), area: num(r.area) }) + (r.paint && d.colours !== 'name' ? ` (${r.paint.name})` : '')), t('drawing.rooms.total', { area: num(total), n: rooms.length })]
        : [t('drawing.rooms.none')], note: t('drawing.rooms.note') }];
      const unsure = ceiling ? [] : fills.filter((f) => f.unsure); if (unsure.length) sections.push({ heading: t('drawing.doors'), lines: [t('drawing.doors.unsure', { n: unsure.length, names: named(unsure.map((f) => f.label)) })] });
      const legend = o.colours && rooms.length ? roomColours.legendOf(rooms, d.colours) : null;
      if (legend) sections.unshift(legend);
      if (storey.truncated) sections.push({ heading: t('drawing.cut'), lines: [t('drawing.truncated')] });
      if (o.run) sections[sections.findIndex((s) => s.heading === t('drawing.rooms'))] = { heading: t('sheetrun.along'), lines: runLines(o.run, d.along) };
      const roomBoxes = rooms.filter((r) => r.at).map((r) => { const w = Math.max(8, 0.9 * Math.max(...r.lines.map((x) => x.length)) + 2) * k; return [r.at[0], r.at[1], w, (4 + (r.lines.length - 1) * NAME_LINE) * k, w, (4 + (r.tag ? r.tag.lines.length * sheetTags.LINE : 0)) * k]; });
      const lines = () => roomFor.linesOf((o.cuts || [{ segments: storey.walls }]).map((c) => c.segments).concat(fills.flatMap((f) => f.lines.map(roomFor.chain)), measuredAt(lone, middle, scale, big)), scale);
      const lined = o.interiors && o.interiors.length || d.signs || fills.some((f) => f.label) ? lines() : [];
      const left = new Set(); const beside = ceiling ? new Map() : tagPlaces(fills, middle, { scale, k, within, lines: () => lined.concat(roomFor.linesOf(insides.flat().map((m) => [...m.a, ...m.b]).concat((o.below || []).map((e) => e.edges)), scale), chains.flatMap((c) => chainLines(c, whole, offAt(c.side, scale), 1000 / scale))), taken: roomBoxes, chains: chains.flatMap((c) => chainBoxes(c, whole, offAt(c.side, scale), 1000 / scale, big)).concat(overallAt(scale).flatMap((side) => chainBoxes({ side, at: side[1] === 'y' ? [whole[0], whole[2]] : [whole[1], whole[3]] }, whole, outAt(side, scale), 1000 / scale, big))), left }); if (left.size) { fills.forEach((x, i) => { if (left.has(x.id)) fills[i] = Object.assign({}, x, { label: '' }); }); sections.push({ heading: t('drawing.marks'), lines: [t('drawing.marks.left', { n: left.size })] }); }
      const toMiddle = (f) => beside.get(f.id) || f.at[0];
      // The walls drawn from inside have their mark in the room (P-1007), clear of its name and the doors' tags.
      const f = 1000 / scale; const roomMarks = ceiling || !(o.interiors || []).length ? [] : sheetMarks.roomsOf(o.interiors.filter((w) => within(w.at)), rooms.filter((x) => x.at && x.outline).map((x) => { const b = roomBoxes.find((q) => q[0] === x.at[0] && q[1] === x.at[1]); return { at: x.at, name: b.slice(2), inside: (p) => interiors.within(x.outline, p[0], p[1]) }; }),
        { scale, k, own: o.sheet && o.sheet[0], lines: lined, taken: roomBoxes.map((b) => [b[0] * f - b[2], -b[1] * f - b[3], b[0] * f + b[4], -b[1] * f + b[5]]).concat(fills.filter((x) => x.label).map((x) => { const p = toMiddle(x); return roomFor.around([p[0] * f, -p[1] * f], roomFor.sizeOf(x.label, big)); })) });
      const boxesOfMarks = roomMarks.map((m) => [m.at[0], m.at[1], m.size[0] / 2, m.size[1] / 2, m.size[0] / 2, m.size[1] / 2]);
      const places = { ext, box, scale, k, margin: L.margin, signs: signsOf(d, box, o.heights, { scale, k, lines: () => lined }),
        boxes: roomBoxes.concat(boxesOfMarks, ceiling ? [] : fills.filter((f) => f.label).map((f) => { const w = (0.8 * f.label.length + 1) * k; const p = toMiddle(f); return [p[0], p[1], w, 1.6 * k, w, 1.6 * k]; })).concat(grid ? grid.boxes : []),
        sides: overallAt(scale).concat(chains.map((c) => c.side)), out: Math.max(0, ...['-x', '-y', '+x', '+y'].map((side) => past(side, scale))) };
      // The walls' own measures clear of the names, the tags and each other (P-2967), and what is written after them clear of them.
      const straight = lone.filter((w) => !w.pts); const onPaper = (p) => [p[0] * f, -p[1] * f]; const textsAt = (b) => sheetApart.boxed([b[0] * f - b[2], -b[1] * f - b[3], b[0] * f + b[4], -b[1] * f + b[5]]);
      const said = /** @type {any[]} */ ([]); const inside = insides.flat(); const wallAt = new Map(); yield; if (straight.length || inside.length) {
        // Outside the measures of a side stand its marks.
        const [e0, e1, e2, e3] = [ext[0] * f, -ext[3] * f, ext[2] * f, -ext[1] * f]; const far = [past('-x', scale), past('+y', scale), past('+x', scale), past('-y', scale)];
        const beyondAll = [[e0 - far[0] - 40, e1 - 80, e0 - far[0], e3 + 80], [e0 - 80, e1 - far[1] - 40, e2 + 80, e1 - far[1]], [e2 + far[2], e1 - 80, e2 + far[2] + 40, e3 + 80], [e0 - 80, e3 + far[3], e2 + 80, e3 + far[3] + 40]].map(sheetApart.boxed);
        const texts = places.boxes.map(textsAt).concat(beyondAll, sheetSigns.boxes(places.signs, scale, k).map(sheetApart.boxed), (d.notes || []).map((x) => sheetApart.boxed([x.at[0] * f - 1, -x.at[1] * f - 2.5 * k, x.at[0] * f + 1.8 * k * x.text.length, -x.at[1] * f + 2.5 * k])));
        const drawn0 = roomFor.linesOf((o.cuts || [{ segments: storey.walls }]).map((c) => c.segments).concat(fills.flatMap((x) => x.lines.map(roomFor.chain))), scale).concat(chains.flatMap((c) => chainLines(c, whole, offAt(c.side, scale), f)));
        const middle2 = onPaper(middle); const items = straight.map((w) => {
          const a = onPaper(w.a); const b = onPaper(w.b); const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const n = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len]; const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          const side = (mid[0] - middle2[0]) * n[0] + (mid[1] - middle2[1]) * n[1] >= 0 ? 1 : -1;
          // Not over a linked building beside the wall: then inside.
          const over = (sign) => neighbours && o.linked.boxes.some((x) => { const p = [(mid[0] + n[0] * sign * 6 * big) / f, -(mid[1] + n[1] * sign * 6 * big) / f]; const r = (2 * big) / f; return p[0] > x[0] - r && p[0] < x[2] + r && p[1] > x[1] - r && p[1] < x[3] + r; });
          const free = [side, -side].filter((s) => !over(s)); return { a, b, text: mm(w.length), sides: free.length ? free : [side] };
        });
        const all = inside.map((m) => ({ a: onPaper(m.a), b: onPaper(m.b), text: mm(m.length), sides: [1], off: 0 })).concat(/** @type {any} */ (items)); const whose = inside.concat(straight);
        (yield* sheetApart.measures(all, { off: 4.5 * big, k: big, texts, lines: drawn0 })).forEach((x, i) => { if (x.on > LEAST_ON) return; wallAt.set(whose[i], x); said.push(x.box); });
        if (wallAt.size < whose.length) sections.push({ heading: t('drawing.measures'), lines: [t('drawing.measures.left', { n: whose.length - wallAt.size })] });
      }
      places.boxes = places.boxes.concat(said.map((b) => { const [w, t2] = sheetApart.halves(b); return [b.at[0] / f, -b.at[1] / f, w, t2, w, t2]; }));
      yield; const S = S0 ? yield* sheetServices.laying(S0.read, d.services, { ...S0, box, scale, k, signs, walls: roomFor.linesOf((o.cuts || [{ segments: storey.walls }]).map((c) => c.segments), scale), ...edgeOf(L, d), taken: takenOf(d, places).concat(box ? [] : edgeOf(L, d).below) }) : null; if (S) { places.boxes = places.boxes.concat(sheetServices.boxesOf(S, scale)); sections.unshift(...sheetServices.sectionsOf(S, d.legend ? [] : signs.map((m) => m.symbol))); }
      yield; const K = keynotesOf(d, o.keys, (ceiling ? (o.below || []).map((e) => ({ id: e.id, segs: e.edges })) : []).concat((o.cuts || []).map((c) => ({ id: c.id, segs: c.segments }))), places);
      yield; const T = codedOf(d, o.tags, o.codes || [], markable(o.cuts, o.below), K, places);
      const inked = (list) => sheetLinks.inked(o.linked, list); sections.push(...sheetLinks.sectionsOf(o.linked));
      const lists = listsOf(d, K, { cuts: inked(o.cuts), cut: !o.cuts, seen: inked(o.below), above: inked(o.above), style, paint, doors: !ceiling && fills.some((f) => f.kind === 'door' && f.lines.length), sections: crossed.length > 0, details: details.length > 0, grid: hasGrid(grid), signs: signs.map((m) => m.symbol) }, T);
      sections.push(...lists);
      const what = d.along ? d.along.name : t('drawing.storey', { name: storey.name, floor: signed(storey.floor) }); const kind = d.along ? t('sheetrun.kind', d.along) : detailName(d, t(ceiling ? 'drawing.ceiling' : o.phase === 'demolition' || o.phase === 'after' ? 'drawing.plan.' + o.phase : 'drawing.plan'));
      const north = o.north || { rotation: 0, from: 'model' };
      const cut = typeof o.cut === 'number' ? o.cut : plansMod.CUT;
      const decl = [d.along && d.along.top !== null ? t('sheetrun.decl', { z: signed(d.along.top) }) : t(ceiling ? 'drawing.decl.ceiling' : 'drawing.decl.cut', { cut: num(cut, 2) }), !ceiling && typeof o.depth === 'number' ? t('drawing.decl.below', { depth: num(o.depth, 2) }) : null,
        o.above ? t('drawing.decl.above', { above: num(d.above, 2) }) : null, o.turned ? t('drawing.decl.turned', { angle: i18n.formatNumber(Math.abs(o.turned), { maximumFractionDigits: 1 }) }) : null, phaseLine(o.phase || '', marked, o.phases)].filter(Boolean).join(' ');
      return {
        rows: [], info: {}, title: String(o.facts.model || ''), paper: L.paper, orientation: L.orientation, scale, grid: false, ground: [],
        site: {
          focus: L.focus, sections, title: titleOf(kind, what, o.facts), north: Number(north.rotation) || 0,
          declaration: declarationOf(north, decl), page: pageOf(o.sheet), alt: altOf(kind, what, decl),
          draw: drawn(function* (ctx, toMm, h0) {
            // The texts written, which the sections' lines go past (G574).
            const h = Object.assign({}, parts.helpOf(h0, d.text), { texts: /** @type {any[]} */ ([]) });
            yield* parts.clipping(ctx, toMm, box || sheetLinks.windowOf(o.linked, ext), function* () {
              const below = (o.below || []).filter((e) => parts.meets(box, e.edges));
              // The colours lie on the floor: over the slab and its finish, under what stands on them.
              const floor = legend ? below.filter((e) => -e.depth <= storey.floor + 0.05) : below;
              yield* drawSeen(ctx, toMm, floor, style, LINE_VIEW);
              if (legend) { roomColours.fill(ctx, toMm, rooms, ringsOf); yield* drawSeen(ctx, toMm, below.filter((e) => !floor.includes(e)), style, LINE_VIEW); }
              ctx.layer = 'ROOMS';
              for (const r of rooms) strokeRoom(ctx, r.outline || [], toMm);
              ctx.layer = 'CUT';
              if (o.cuts) yield* drawCut(ctx, toMm, o.cuts.filter((e) => parts.meets(box, e.segments)), style, paint, scale); else stroke(ctx, storey.walls, toMm, LINE_CUT);
              // A CAD file has no swing the model does not say: another program, and Bygg delar, would read the guess as a fact (P-1023).
              if (!ceiling) for (const f of (o.doors || []).concat(fills).filter((x) => !(ctx.layered && x.unsure))) { const s0 = style(f.id); const s = f.unsure && !s0.dash.length ? Object.assign({}, s0, { dash: UNSURE }) : s0; ctx.layer = s.cls || 'OPENINGS'; for (const line of f.lines) if (ctx.layered && line.length > 4) strokeCurve(ctx, line, toMm, LINE_ROOM, s.color, s.dash); else stroke(ctx, line.slice(1).flatMap((p, i) => [line[i][0], line[i][1], p[0], p[1]]), toMm, LINE_ROOM, s.color, s.dash); }
              for (const m of signs) { const s = S && S.own.has(m.id) ? sheetServices.styleOf(S)(m.id) : style(m.id); ctx.layer = s.cls || 'DEVICES'; for (const line of devices.linesOf(m.symbol, m.at, m.out, SIGN * k * scale / 1000)) strokeCurve(ctx, line, toMm, LINE_SIGN, s.color); }
              yield; if (S) { yield* drawSeen(ctx, toMm, S0.seen.filter((e) => S.wide.has(e.id)), sheetServices.styleOf(S)); sheetServices.draw(ctx, toMm, S, scale); }
              // What lies over the cut, dashed, over what is seen below it (P-517).
              for (const e of o.above || []) { const s = style(e.id); ctx.layer = s.cls ? s.cls + '-ABOVE' : 'ABOVE'; stroke(ctx, parts.joined(e.edges), toMm, 0.18, s.color, [2, 1]); }
            }, !!box);
            yield; sheetGrid.drawGrid(ctx, toMm, grid, h);
            // Each wall's length along its axis, on the side away from the building's middle (outside for the outer walls).
            const mid = toMm(middle);
            for (const w of lone) {
              if (w.pts) { measureBent(ctx, w.pts.map(toMm), mid, 4.5 * Math.max(1, k), mm(w.length), h); continue; }
              const place = wallAt.get(w); if (place) measure(ctx, toMm(w.a), toMm(w.b), place.off, mm(w.length), h, place);
            }
            for (const m of inside) { const place = wallAt.get(m); if (place) measure(ctx, toMm(m.a), toMm(m.b), 0, mm(m.length), h, place); }
            ctx.layer = 'TAGS';
            ctx.fillStyle = '#000000'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = h.font(h.SIZE.small, true);
            // The tags inside, toward the building's middle, clear of the walls' measures outside.
            if (!ceiling) for (const f of fills) if (f.label) { const p = toMm(toMiddle(f)); ctx.fillText(f.label, p[0], p[1]); h.texts.push({ at: p, angle: 0, size: roomFor.sizeOf(f.label, big) }); }
            sheetMarks.drawRooms(ctx, toMm, roomMarks, k, h); sheetMarks.drawElevations(ctx, toMm, viewsAt(scale, grid), ext, k, h);
            parts.drawDetails(ctx, toMm, details, whole, h);
            // The chains past the openings, and the overall measures outside them.
            for (const c of chains) drawChain(ctx, toMm, c, whole, offAt(c.side, scale), h);
            if (overall) {
              for (const side of overallAt(scale)) drawChain(ctx, toMm, { side, at: side[1] === 'y' ? [whole[0], whole[2]] : [whole[1], whole[3]] }, whole, outAt(side, scale), h);
            }
            ctx.layer = 'ROOMS';
            ctx.fillStyle = '#000000'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            for (const r of rooms) {
              if (!r.at) continue;
              const c = toMm(r.at);
              ctx.font = h.font(h.SIZE.body, true); r.lines.forEach((/** @type {string} */ x, /** @type {number} */ i) => ctx.fillText(x, c[0], c[1] - (1.6 + (r.lines.length - 1 - i) * NAME_LINE) * k));
              ctx.font = h.font(h.SIZE.small); ctx.fillText(ceiling && r.height ? t('drawing.room.height', { height: num(r.height, 2) }) : t('drawing.area', { area: num(r.area) }), c[0], c[1] + 1.8 * k);
              if (r.tag) r.tag.lines.forEach((line, i) => ctx.fillText(line, c[0], c[1] + (1.8 + (i + 1) * sheetTags.LINE) * k));
              const b = roomBoxes.find((x) => x[0] === r.at[0] && x[1] === r.at[1]); h.texts.push({ at: [c[0], c[1] + (b[5] - b[3]) / 2], angle: 0, size: [2 * b[2], b[3] + b[5]] });
            }
            const sideLines = () => { const q = 1000 / scale; return chains.flatMap((c) => chainLines(c, whole, offAt(c.side, scale), q)).concat(overallAt(scale).flatMap((side) => chainLines({ side, at: side[1] === 'y' ? [whole[0], whole[2]] : [whole[1], whole[3]] }, whole, outAt(side, scale), q))); };
            // From the lines' ends to the frame, which the margin may go outside of.
            const roomOut = () => { const fr = parts.frameOf(L.paper, L.orientation); const m = (parts.marginOf(scale, !!box) * 1000) / scale; return [fr.w, fr.h].map((v, i) => Math.min(m, (v - ((ext[i + 2] - ext[i]) * 1000) / scale) / 2) - 0.7 * m - 0.5); };
            const zero = toMm([0, 0]); const moved = (b, s) => Object.assign({}, b, { at: [b.at[0] + s * zero[0], b.at[1] + s * zero[1]] }); const markAt = markPlaces(scale, tight ? { lines: sideLines(), room: roomOut(), texts: h.texts.map((b) => moved(b, -1)).concat(edgeOf(L, d).below.map(sheetApart.boxed)) } : {});
            crossed.forEach((s, i) => sectionMark(ctx, toMm, s, ext, h, crossedAt(scale).map((v) => (v * scale) / 1000), o.sheet && o.sheet[0], markAt[i], markAt.flatMap((x, j) => (j === i ? [] : x.flatMap((e) => e.boxes.map((b) => moved(b, 1)))))));
            if (S) sheetServices.write(ctx, toMm, S, h);
            if (o.run) D.require('viz/run-marks').draw(ctx, toMm, o.run, ext, h);
            drawOwn(ctx, toMm, d, K, h, T, places);
            ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
          }),
        },
        label: `${kind} ${d.along ? what : storey.name}`.trim(), ext, drawing: d, room, snaps: () => markable(o.cuts, o.below),
        // What the sheet shows, for the tests.
        facts: { scale, fits: L.fits, ...(o.run ? { run: o.run, north: Number(north.rotation) || 0 } : {}), tagsAt: fills.filter((f) => f.label).map((f) => ({ label: f.label, at: toMiddle(f) })), rooms: rooms.map((r) => ({ name: r.name, area: r.area })), width: ext[2] - ext[0], depth: ext[3] - ext[1],
          insides: insides.map((l) => l.map((m) => Math.round(m.length * 1000))), colours: legend ? legend.groups : [], above: (o.above || []).length, details: details.map((x) => ({ id: x.id, scale: x.scale })), marks: { sections: crossed.map((s) => [s.id, s.sheets || []]), elevations: fronts.map((v) => [v.side, v.sheets]), ...(roomMarks.length ? { rooms: roomMarks } : {}) }, layered: (o.cuts || []).filter((c) => c.stack).length,
          walls: walls.map((w) => Math.round(w.length * 1000)), fills: fills.map((f) => ({ label: f.label, kind: f.kind, operation: f.operation, leaves: f.leaves, unsure: f.unsure })), signs: signs.map((m) => m.symbol),
          roomsAt: rooms.map((r) => r.at), insidesAt: insides.map((l) => l.map((m) => [...m.a, ...m.b])), chains: chains.map((c) => ({ side: c.side, measures: c.at.slice(1).map((v, i) => Math.round((v - c.at[i]) * 1000)) })),
          measuredOn: overallAt(scale).map((side) => [side, Math.round(outAt(side, scale) * 10) / 10]), linkedDoors: (o.doors || []).length,
          cut: (o.cuts || []).length, below: (o.below || []).length, marked, ext, ...sheetLinks.factsOf(o.linked), ...gridFacts(grid), ...listFacts(K, lists, T, places.signs), ...(S ? { services: sheetServices.factsOf(S) } : {}) },
        // The drawing as IFC holds one (B-147): the labels where the sheet writes them, toward the building's middle.
        ifc: planIfcOf(storey, ext, scale, { cut, depth: ceiling ? o.reach || cut : typeof o.depth === 'number' ? o.depth : cut, frame: o.step ? o.step.frame : null, turned: o.turned, up: ceiling, notes: d.notes, signs: places.signs, grid, k, pad: box ? 0 : MARGIN, symbols: S ? sheetServices.symbolsOf(S, scale, signs.map((m) => ({ id: m.id, lines: devices.linesOf(m.symbol, m.at, m.out, (SIGN * k * scale) / 1000) }))) : [],
          marks: marksFor(d, K), tags: T ? T.tags.filter((x) => x.element) : [], labels: (ceiling ? [] : fills.filter((f) => f.label).map((f) => ({ element: f.guid || f.id, text: f.label, at: toMiddle(f) })))
            .concat(S ? sheetServices.labelsOf(S, scale) : []).concat(rooms.filter((r) => r.tag && r.at).map((r) => ({ element: r.tag.element, text: r.tag.lines.join(', '), at: [r.at[0], r.at[1] - ((1.8 + sheetTags.LINE) * k * scale) / 1000] }))) }),
      };
    }
    /**
     * The options of viz/plan-sheet.build for a section: what is cut upright (u, z), with the storeys' levels.
     * @param {{id: string, axis: 'x'|'y', at: number, segments: number[], storeys: Array<{name: string, floor: number}>, truncated?: boolean,
     *   cuts?: Array<{id: number, segments: number[]}>, beyond?: any[], chosen?: boolean, depth?: number, reach?: number}} section
     *   axis 'y' a cut at y = at seen towards +Y (u is x), 'x' a cut at x = at seen towards −X (u is y), or `view` and `near` of data/drawing-view; cuts each element's cut (else
     *   the segments in black), beyond what is seen beyond the cut, chosen whether the line was chosen (else through the middle), reach how far the model goes beyond the cut
     * @param {{facts: any, sheet?: number[], style?: (id: number) => any, phase?: string, phases?: string[], drawing?: any, details?: any[], paint?: (material: string, scale: number) => any}} o
     *   drawing, details and paint as planSheetOf's
     */
    function sectionSheetOf(section, o) {
      const segExt = boxOfSegments(section.segments) || [0, 0, 1, 1];
      const floors = section.storeys.map((s) => s.floor);
      const d = o.drawing || {};
      const G = section.ground || null;
      const whole = withGround([segExt[0], Math.min(segExt[1], ...floors), segExt[2], Math.max(segExt[3], ...floors)], G);
      const ext = parts.cropped(whole, d.crop) || whole; const box = d.crop ? ext : null;
      const k = parts.textScale(d.text); const { view, near: look } = section.view ? section : views.section(section);
      const spill = sheetLinks.spillOf(o.linked, ext, box);
      const { grid, room, L } = uprightOf(section.axes, d, ext, box, k, { near: look, far: typeof section.depth === 'number' ? look + section.depth : undefined }, spill, namesWidth(section.storeys, k), o.linked); if (o.measure) return laidOut(ext, room, d, L);
      const scale = L.scale;
      const style = o.style || PLAIN;
      const name = `${section.id}-${section.id}`; const inside = d.interior || null; const across = d.across ? D.require('viz/cross-marks').of(d, view, section.cuts || [], (id) => style(id).cls) : null;
      const head = detailName(d, across ? t('drawing.across', d.across) : inside ? t('drawing.interior', { name: inside.name }) : d.id ? drawingsMod.sectionName(d) : t('drawing.section', { name })); const what = across ? t('across.what', d.across) : inside ? inside.name : t(section.chosen ? 'drawing.section.chosen' : 'drawing.section.what', { name });
      const levels = section.storeys.map((s) => ({ name: s.name, floor: s.floor })).filter((l) => !box || (l.floor >= box[1] - 1e-6 && l.floor <= box[3] + 1e-6));
      const heights = section.cuts ? heightsIn(levels, whole, box) : null;
      const details = detailsOf(o.details, whole, o.sheet);
      const paint = o.paint ? (m) => o.paint(m, scale) : null;
      const marked = (section.cuts || []).concat(section.beyond || []).some((c) => style(c.id).mark);
      const sections = [{ heading: t('drawing.levels'), lines: levels.length ? levels.map((l) => t('drawing.level', { name: l.name, floor: signed(l.floor) })) : [t('drawing.levels.none')] }];
      if (across) sections.unshift({ heading: t('across.heading'), lines: D.require('viz/cross-marks').linesOf(across) });
      sections.push(...groundLines(G, across ? across.u : null));
      if (section.truncated) sections.push({ heading: t('drawing.cut'), lines: [t('drawing.truncated')] });
      const reserve = reserveOf(section); if (reserve.length) sections.push({ heading: t('drawing.view'), lines: reserve });
      const right = ext[2] + (spill ? spill[2] : 0); const offsetAt = (side) => sheetLinks.offsetOf(o.linked, ext, side, OFF(k), 4 * Math.max(1, k), scale);
      const solid = roomFor.linesOf((section.cuts || [{ segments: section.segments }]).map((e) => e.segments).concat((section.beyond || []).map((e) => e.edges)), scale); const lines = solid.concat(roomFor.linesOf(levels.map((l) => [ext[0] - L.margin * 0.6, l.floor, right + L.margin * 0.3, l.floor]), scale));
      const W = wordsFor(G, ext, { scale, k, box, solid, lines }, right);
      const places = { ext, box, scale, k, margin: L.margin, right, signs: signsOf(d, box, undefined, { scale, k, lines: () => lines }), boxes: (grid ? grid.boxes : []).concat(W.boxes), levels, sides: ['-y'].concat(heights ? ['-x'] : []), out: Math.max(offsetAt('-y'), heights ? offsetAt('-x') : 0) + 4 * Math.max(1, k) };
      const keyed = markable(section.cuts, section.beyond, section.shared); const K = keynotesOf(d, o.keys, keyed, places); const T = labelledOf(d, o.tags, keyed, K, places);
      sections.push(...sheetLinks.sectionsOf(o.linked));
      const lists = listsOf(d, K, { cuts: sheetLinks.inked(o.linked, section.cuts), cut: !section.cuts, seen: sheetLinks.inked(o.linked, section.beyond), style, paint, levels: levels.length > 0, details: details.length > 0, grid: hasGrid(grid), ground: groundKinds(G) }, T);
      sections.push(...lists);
      const cut = [cutWords(view, look, section),
        typeof section.depth === 'number' ? t('drawing.decl.beyond', { depth: num(section.depth, 2) }) : null, phaseLine(o.phase || '', marked, o.phases)].filter(Boolean).join(' ');
      return {
        rows: [], info: {}, title: String(o.facts.model || ''), paper: L.paper, orientation: L.orientation, scale, grid: false, ground: [],
        site: {
          focus: L.focus, sections, title: titleOf(inside ? detailName(d, t('drawing.interior.kind')) : head, what, o.facts), north: false,
          declaration: declarationOf(false, cut), page: pageOf(o.sheet), alt: altOf(head, what, cut),
          draw: drawn(function* (ctx, toMm, h0) {
            const h = parts.helpOf(h0, d.text);
            ctx.layer = 'LEVELS';
            ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = '#000000'; ctx.fillStyle = '#000000';
            ctx.setLineDash([3, 1.5]);
            // To the heights' own line and not past it, where a short height has its measure (P-2887).
            const left = heights ? Math.min(L.margin * 0.6, (offsetAt('-x') * scale) / 1000) : L.margin * 0.6;
            for (const l of levels) {
              const a = toMm([ext[0] - left, l.floor]); const b = toMm([W.right + L.margin * 0.3, l.floor]);
              ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
            }
            ctx.setLineDash([]);
            yield* parts.clipping(ctx, toMm, box || sheetLinks.windowOf(o.linked, ext), function* () {
              if (section.beyond) yield* drawSeen(ctx, toMm, section.beyond.filter((e) => parts.meets(box, linesOf(e))), style);
              ctx.layer = 'CUT';
              if (section.cuts) yield* drawCut(ctx, toMm, section.cuts.filter((e) => parts.meets(box, e.segments)), style, paint, scale, '-SECTION'); else stroke(ctx, section.segments, toMm, LINE_CUT);
            }, !!box);
            yield; sheetGrid.drawGrid(ctx, toMm, grid, h);
            ctx.layer = 'LEVELS';
            // Before the ground, whose levels stand on white where the measure's own lines pass.
            if (!box) measure(ctx, toMm([ext[0], ext[1]]), toMm([ext[2], ext[1]]), offsetAt('-y'), mm(ext[2] - ext[0]), h);
            drawGround(ctx, toMm, G, ext, L, h, box, levels, W);
            ctx.layer = 'LEVELS';
            ctx.fillStyle = '#000000'; ctx.font = h.font(h.SIZE.small); ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
            drawLevels(ctx, toMm, levels, W.right + L.margin * 0.3, h);
            ctx.textBaseline = 'alphabetic';
            const off = OFF(k);
            if (heights) drawChain(ctx, toMm, heights, ext, offsetAt('-x'), G ? Object.assign({ clear: true }, h) : h);
            // An interior elevation measures the wall and the room's height, not the strip of floor, ceiling and side walls around.
            if (inside) { drawChain(ctx, toMm, { side: '-y', at: d.line.map((p) => view.project([p[0], p[1], 0])[0]).sort((a, b) => a - b) }, ext, off, h); if (!heights) drawChain(ctx, toMm, { side: '-x', at: inside.height }, ext, off, h); }
            if (across) { D.require('viz/cross-marks').draw(ctx, toMm, across, ext, h); if (across.chain) drawChain(ctx, toMm, across.chain, ext, off, h); }
            parts.drawDetails(ctx, toMm, details, whole, h);
            drawOwn(ctx, toMm, d, K, h, T, places);
          }),
        },
        label: head, ext, drawing: d, room, snaps: () => markable(section.cuts, section.beyond),
        facts: { scale, fits: L.fits, details: details.map((x) => ({ id: x.id, scale: x.scale })), layered: (section.cuts || []).filter((c) => c.stack).length, levels: levels.length, width: ext[2] - ext[0], height: ext[3] - ext[1], at: section.at, cut: (section.cuts || []).length, ground: G, words: W, reserve: reserve.join(' '), beyond: (section.beyond || []).length, empty: !(section.cuts || []).length && !(section.beyond || []).length,
          across, heights: heights ? heights.at.slice(1).map((v, i) => Math.round((v - heights.at[i]) * 1000)) : [], marked, ...sheetLinks.factsOf(o.linked), ...gridFacts(grid), ...listFacts(K, lists, T, places.signs) },
        // The drawing as IFC holds one (B-147): beyond the cut its view depth, else to the model's far side (reach).
        ifc: sectionIfcOf(view, look, ext, scale, typeof section.depth === 'number' ? section.depth : (section.reach || ext[2] - ext[0]), { notes: d.notes, signs: places.signs, grid, marks: marksFor(d, K), tags: T ? T.tags.filter((x) => x.element) : [], k, pad: box ? 0 : MARGIN }),
      };
    }
    const pageOf = (sheet) => (Array.isArray(sheet) ? t('drawing.page', { n: sheet[0], of: sheet[1] }) : '');
    /** The line of an element's edges on an elevation (mm on the paper). */
    const LINE_VIEW = 0.25;
    /** How a section is cut, in words: at which X or Y and towards what, else through which points and which way it looks. @param {any} view @param {number} near @param {any} s */
    function cutWords(view, near, s) {
      if (view.square) { const along = view.look[0] ? 'x' : 'y'; return t('drawing.decl.section.' + along + (view.side === '+y' || view.side === '-x' ? '.back' : ''), { at: num(near * (view.look[0] + view.look[1]) || 0, 2) }); }
      const p = s.ends || [0, 5].map((u) => view.at3([u, 0], near)); const at = (q) => `(${num(q[0], 2)}; ${num(q[1], 2)})`;
      return t('drawing.decl.section.line', { from: at(p[0]), to: at(p[1]), bearing: num(views.bearingOf(view), 1) });
    }
    /** How each side is seen, for the declaration. */
    const TOWARDS = { '-y': '+Y', '+x': '−X', '+y': '−Y', '-x': '+X' };
    /**
     * An elevation's sheet: the elements far to near, each filled white and drawn with its edges, the storeys' levels and the overall
     * width. @param {{side: string, view?: any, compass: string, elements: any[], box: number[]|null, truncated: boolean, storeys: Array<{name: string, floor: number}>}} view
     * @param {{facts: any, sheet?: number[], style?: (id: number) => any, phase?: string, phases?: string[], bounds?: {min: number[], max: number[]}, drawing?: any, details?: any[]}} o bounds the model's box, for the drawing as IFC holds one; drawing and details as planSheetOf's
     */
    function elevationSheetOf(view, o) {
      const floors = view.storeys.map((s) => s.floor);
      const b = view.box || [0, 0, 1, 1];
      const d = o.drawing || {};
      const G = view.ground || null;
      const whole = withGround([b[0], Math.min(b[1], ...floors), b[2], Math.max(b[3], ...floors)], G);
      const ext = parts.cropped(whole, d.crop) || whole; const box = d.crop ? ext : null;
      const k = parts.textScale(d.text); const spill = sheetLinks.spillOf(o.linked, ext, box); const { grid, room, L } = uprightOf(view.axes, d, ext, box, k, {}, spill, namesWidth(view.storeys, k), o.linked); if (o.measure) return laidOut(ext, room, d, L);
      const scale = L.scale;
      const details = detailsOf(o.details, whole, o.sheet);
      const style = o.style || PLAIN;
      const name = t('drawing.elevation.' + view.compass);
      const levels = view.storeys.filter((l) => !box || (l.floor >= box[1] - 1e-6 && l.floor <= box[3] + 1e-6));
      const heights = o.style ? heightsIn(levels, whole, box) : null;
      const marked = view.elements.some((e) => style(e.id).mark);
      const sections = [{ heading: t('drawing.levels'), lines: levels.length ? levels.map((l) => t('drawing.level', { name: l.name, floor: signed(l.floor) })) : [t('drawing.levels.none')] }];
      sections.push(...groundLines(G));
      const reserve = reserveOf(view); if (view.truncated) reserve.unshift(t('drawing.view.truncated'));
      if (reserve.length) sections.push({ heading: t('drawing.view'), lines: reserve });
      const right = ext[2] + (spill ? spill[2] : 0); const offsetAt = (side) => sheetLinks.offsetOf(o.linked, ext, side, OFF(k), 4 * Math.max(1, k), scale);
      const solid = roomFor.linesOf(view.elements.map((e) => e.edges), scale); const lines = solid.concat(roomFor.linesOf(levels.map((l) => [right + L.margin * 0.05, l.floor, right + L.margin * 0.3, l.floor]), scale));
      const W = wordsFor(G, ext, { scale, k, box, solid, lines }, right);
      const places = { ext, box, scale, k, margin: L.margin, right, signs: signsOf(d, box, undefined, { scale, k, lines: () => lines }), boxes: (grid ? grid.boxes : []).concat(W.boxes), levels, sides: ['-y'].concat(heights ? ['-x'] : []), out: Math.max(offsetAt('-y'), heights ? offsetAt('-x') : 0) + 4 * Math.max(1, k) };
      const K = keynotesOf(d, o.keys, markable([], view.elements, view.shared), places); const T = labelledOf(d, o.tags, markable([], view.elements, view.shared), K, places);
      sections.push(...sheetLinks.sectionsOf(o.linked));
      const lists = listsOf(d, K, { grid: hasGrid(grid), seen: sheetLinks.inked(o.linked, view.elements), style, levels: levels.length > 0, details: details.length > 0, ground: groundKinds(G) }, T);
      sections.push(...lists);
      const decl = [view.view && !view.view.square ? t('drawing.decl.elevation.turned', { bearing: num(views.bearingOf(view.view), 1) }) : t('drawing.decl.elevation', { towards: TOWARDS[view.side] }), phaseLine(o.phase || '', marked, o.phases)].filter(Boolean).join(' ');
      return {
        rows: [], info: {}, title: String(o.facts.model || ''), paper: L.paper, orientation: L.orientation, scale, grid: false, ground: [],
        site: {
          focus: L.focus, sections, title: titleOf(detailName(d, name), name, o.facts), north: false,
          declaration: declarationOf(false, decl), page: pageOf(o.sheet), alt: altOf(detailName(d, name), name, decl),
          draw: drawn(function* (ctx, toMm, h0) {
            const h = parts.helpOf(h0, d.text);
            yield* parts.clipping(ctx, toMm, box || sheetLinks.windowOf(o.linked, ext), () => drawSeen(ctx, toMm, view.elements.filter((e) => parts.meets(box, linesOf(e))), style), !!box);
            yield; sheetGrid.drawGrid(ctx, toMm, grid, h);
            ctx.layer = 'LEVELS';
            // Before the ground, whose levels stand on white where the measure's own lines pass.
            if (!box) measure(ctx, toMm([ext[0], ext[1]]), toMm([ext[2], ext[1]]), offsetAt('-y'), mm(ext[2] - ext[0]), h);
            drawGround(ctx, toMm, G, ext, L, h, box, levels, W);
            ctx.layer = 'LEVELS';
            ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = '#000000'; ctx.fillStyle = '#000000';
            ctx.setLineDash([3, 1.5]);
            for (const l of levels) {
              const a = toMm([W.right + L.margin * 0.05, l.floor]); const c = toMm([W.right + L.margin * 0.3, l.floor]);
              ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.stroke();
            }
            ctx.setLineDash([]);
            ctx.font = h.font(h.SIZE.small); ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
            drawLevels(ctx, toMm, levels, W.right + L.margin * 0.3, h);
            ctx.textBaseline = 'alphabetic';
            if (heights) drawChain(ctx, toMm, heights, ext, offsetAt('-x'), G ? Object.assign({ clear: true }, h) : h);
            parts.drawDetails(ctx, toMm, details, whole, h);
            drawOwn(ctx, toMm, d, K, h, T, places);
          }),
        },
        label: detailName(d, name), ext, drawing: d, room, snaps: () => markable([], view.elements),
        facts: { scale, fits: L.fits, details: details.map((x) => ({ id: x.id, scale: x.scale })), side: view.side, compass: view.compass, elements: view.elements.length, levels: levels.length, ground: G, words: W, reserve: reserve.join(' '), width: ext[2] - ext[0], height: ext[3] - ext[1], marked, ...sheetLinks.factsOf(o.linked), ...gridFacts(grid), ...listFacts(K, lists, T, places.signs) },
        // The drawing as IFC holds one (B-147), when the model's box is known.
        ifc: o.bounds ? elevationIfcOf(view.view || view.side, ext, scale, o.bounds, { notes: d.notes, signs: places.signs, grid, marks: marksFor(d, K), tags: T ? T.tags.filter((x) => x.element) : [], k, pad: box ? 0 : MARGIN }) : null,
      };
    }

    const turn = () => new Promise((resolve) => setTimeout(resolve, 0));
    /** What every drawing of a model reads once: kept for the model's file and the IFC engine, so that a changed setting is quick. */
    let memo = null;
    /** @param {any} ds the model dataset */
    async function contextOf(ds) {
      const file = await model.original(ds.id);
      const sha = file ? await D.require('platform/digest').sha256Hex(file.bytes) : '';
      const key = [ds.id, sha, await ifc.engineKey()].join('|');
      if (memo && memo.key === key && file) return memo.c;
      const m = await modelPlans.modelOf(ds);
      // A drawing says a storey by its label, which has the building's name where two storeys have one name (P-1412); `given` is the file's.
      for (const s of m.storeys) { s.given = s.name; s.name = s.label; }
      if (!m.meshes || !m.meshes.byElement.size) throw new Error(t('drawing.err.none'));
      const rooms = await modelPlans.roomsOfModel(ds, m.names);
      const { north, project } = await modelPlans.northFor(ds);
      const toModel = plansMod.affineOf((p) => draw.toIfc(m.meshes.coordination, p));
      // The file's own plan for the walls' axes and the doors and windows; the drawings stand without it.
      const step = file ? await D.require('data/ifc-step').plan(file.bytes).catch((err) => { D.log('model-sheets', 'plan', err); return null; }) : null;
      // The layers' places and the materials' own styles (P-137, P-138); without them each cut is hatched by its first material.
      const own = file ? await D.require('data/ifc-step').drawing(file.bytes).catch((err) => { D.log('model-sheets', 'styles', err); return null; }) : null;
      const meta = await D.require('data/datasets').get(ds.id);
      const mf = (meta && meta.model) || {};
      const facts = { model: String(ds.name || ''), file: file ? file.name : '', sha256: sha, date: i18n.formatDate(), project: mf.project || '', building: mf.building || '' };
      const elements = await drawingsMod.elementsOf(ds.id); const all = /** @type {number[]} */ (Array.from(m.meshes.byElement.keys()));
      const asks = await drawingsMod.asksOf(ds.id); const built = asks.size ? all.filter((id) => !asks.has(id)) : all;
      const far = sheetFar.of(m.storeys, built, (id) => (elements.get(id) || {}).cls || '', (ids) => modelPlans.extentOf(m.meshes, ids));
      const focus = modelPlans.extentOf(m.meshes, null); const rest = far.rest || (built.length && built.length < all.length ? modelPlans.extentOf(m.meshes, built) : null);
      const c = { id: ds.id, m, rooms, wholes: await sheetWholes.read(ds.id), north, projected: !!project, views: new Map(), seen: new Map(), toModel, step, layers: (own && own.layers) || {}, styles: (own && own.styles) || [], cameras: (own && own.views) || [], stacks: new Map(), facts, all, far, farNames: far.ids.size ? await namesOf(ds.id, far.ids) : new Map(),
        // A storey at sea level with little but the grid (data/ifc-step's `away`) is no level of the building: it would make a section 50 m high.
        levels: m.storeys.filter((s) => typeof s.elevation === 'number' && !((step && step.storeys) || []).some((x) => (s.guid ? x.id === s.id : String(x.name).toLowerCase() === String(s.name).toLowerCase()) && (x.grids || []).some((g) => g.away)) && !far.storeys.includes(s)).map((s) => ({ name: s.name, floor: s.floor })),
        elements, asks, lines: await drawingsMod.alignmentsOf(ds.id), documents: await drawingsMod.documentsOf(ds.id), revisions: await drawingsMod.revisionsOf(ds.id), keys: await drawingsMod.keysOf(ds.id), phases: await drawingsMod.phasesOf(ds.id), property: await titleBlock.propertyOf(ds.id), grounds: (await drawingsMod.groundOf(ds.id)).filter((id) => m.meshes.byElement.has(id)), middle: null,
        box: rest ? { min: focus.min.map((v, k) => Math.max(v, rest.min[k])), max: focus.max.map((v, k) => Math.min(v, rest.max[k])) } : focus };
      memo = { key, c };
      return c;
    }
    /** Which of the storeys with geometry a drawing names; -1 for none. @param {any} c contextOf's @param {any} name */
    const storeyAt = (c, name) => { const low = (v) => String(v).trim().toLowerCase(); const at = c.m.storeys.findIndex((s) => low(s.name) === low(name)); return at < 0 ? c.m.storeys.findIndex((s) => low(s.given) === low(name)) : at; };
    /** A plan's storey; one of a run along a line (P-1956) shows the whole model and stands on the first when its own is not there. @param {any} c @param {any} d */
    const sheetStorey = (c, d) => { const i = storeyAt(c, d.storey); return i < 0 && d.along && c.m.storeys.length ? 0 : i; };
    /** The line, its stations and match lines on a plan of a run (P-1956); null for a line the model no longer has. @param {any} c @param {any} d */
    async function runOf(c, d) {
      const reading = D.require('data/road-reading'); const item = (await reading.linesOf(await reading.sourceOf(c.id))).find((x) => x.guid === d.along.line && x.line); return item ? D.require('data/sheet-run').marksOf(item, d, D.require('data/alignment')) : null;
    }
    /** A run's sheet in words: where its match lines are and with which sheets. @param {any} run @param {any} along */
    function runLines(run, along) { const say = (v) => D.require('data/alignment').stationText(Math.round(v * 100) / 100, (x) => i18n.formatNumber(x)); return [t('sheetrun.stretch', { from: num(along.from, 1), to: num(along.to, 1) })].concat(run.joints.map((x) => t('sheetrun.match', { station: say(x.station), n: x.to }))); }
    /** The names of some elements. @param {string} id the dataset's @param {Set<number>} ids @returns {Promise<Map<number, string>>} */
    async function namesOf(id, ids) {
      const { engine } = await D.require('data/datasets').ensureOpen(id);
      const got = await engine.exec("select id, namn from data where typ like '%Proxy' or typ = 'IfcAnnotation'").catch((err) => { D.log('model-sheets', 'names', err); return []; });
      return new Map((got[0] ? got[0].values : []).filter((r) => ids.has(Number(r[0]))).map((r) => [Number(r[0]), String(r[1] || '')]));
    }
    /** What a section or an elevation shows of the elements it takes, and the lines about what stands far from the building. @param {any} c contextOf's @param {(id: number) => boolean} take */
    function shownOf(c, take) {
      const got = sheetFar.without(c.all.filter(take), c.far.ids);
      return { ids: got.ids, left: sheetFar.linesOf(c.far.storeys, got.left, c.farNames, signed) };
    }
    /** The middle of everything the plans cut at 1.2 m, where a section goes when its line is not chosen. */
    async function middleOfModel(c) {
      if (c.middle) return c.middle;
      // The storeys share one pace: each is cut in less than a turn, and ten of them held the page for 138 ms (P-2648).
      let ext = null; const wait = bounds.rester();
      for (const st of c.m.storeys) {
        if (c.far.storeys.includes(st)) continue;
        await wait(); const got = await plansMod.sectionAsync(c.m.meshes, st.ids || c.all, st.floor + plansMod.CUT, c.toModel);
        const b = boxOfSegments(got.segments) || [st.box.min[0], st.box.min[1], st.box.max[0], st.box.max[1]];
        ext = ext ? [Math.min(ext[0], b[0]), Math.min(ext[1], b[1]), Math.max(ext[2], b[2]), Math.max(ext[3], b[3])] : b;
      }
      c.middle = ext ? [Math.round(((ext[0] + ext[2]) / 2) * 100) / 100, Math.round(((ext[1] + ext[3]) / 2) * 100) / 100] : [0, 0];
      return c.middle;
    }
    /**
     * An element's layers on a cut's plane (viz/model-hatch layersOf): laid over its body, as far as that reaches along the direction
     * they are stacked in, and `height`, how far along it a point of the plane lies. null for an element without layers.
     * @param {any} c contextOf's @param {number} id @param {(p: number[]) => number[]} at3 the plane's point in the model
     */
    function stackOf(c, id, at3) {
      const use = c.layers[id];
      if (!use) return null;
      const h = (p) => use.n[0] * (p[0] - use.o[0]) + use.n[1] * (p[1] - use.o[1]) + use.n[2] * (p[2] - use.o[2]);
      if (!c.stacks.has(id)) {
        const body = [Infinity, -Infinity]; const list = c.m.meshes.byElement.get(id) || [];
        for (let i = 0; i + 2 < list.length; i += 3) {
          const batch = c.m.meshes.batches[list[i]];
          if (!batch || batch.points) continue;
          for (let k = list[i + 1]; k < list[i + 1] + list[i + 2]; k++) { const v = batch.index[k] * 3; const at = h(c.toModel(batch.positions[v], batch.positions[v + 1], batch.positions[v + 2])); if (at < body[0]) body[0] = at; if (at > body[1]) body[1] = at; }
        }
        c.stacks.set(id, hatch.layersOf(use, Number.isFinite(body[0]) ? body : null));
      }
      const layers = c.stacks.get(id);
      return layers ? { layers, height: (p) => h(at3(p)) } : null;
    }
    /** Each element's cut at a height (or a turned plane), to the millimetre, with a turn for the main thread now and then. */
    async function cutsOf(meshes, ids, z, toModel, stack) {
      const cuts = []; let n = 0; let truncated = false; const pace = turns.pace();
      for (let k = 0; k < ids.length; k++) {
        if (pace.due()) await pace.rest();
        // Most of a large model stands clear of the cut, which its elements' boxes tell.
        if (!bounds.meets(meshes, ids[k], toModel, z)) continue;
        const got = plansMod.sectionOf(meshes, [ids[k]], z, toModel, true);
        if (got.segments.length) { cuts.push({ id: ids[k], segments: got.segments, stack: stack ? stack(ids[k]) : null }); n += got.segments.length / 4; }
        if (got.truncated) truncated = true;
        if (n > plansMod.MAX_SEGMENTS * 2) { truncated = true; break; }
      }
      return { cuts, truncated, segments: cuts.reduce((all, x) => { for (const v of x.segments) all.push(v); return all; }, []) };
    }
    /** The area within the lines of a cut. @param {number[]} segments */
    const cutArea = (segments) => Math.abs(hatch.wound(ringsOf(segments)).reduce((n, r) => n + hatch.areaOf(r), 0));
    /** The elements a drawing's rule takes (IDS's applicability through analysis/schedule), or null for all. */
    async function ruleOf(c, d) {
      if (!d.include) return null;
      return new Set((await schedule.run(c.id, { applicability: d.include, columns: [{ path: 'GlobalId' }] }, { provisions: true })).byId.keys());
    }
    /** Whether a drawing shows an element: its rule, its status and the phases of the work chosen (B3), when the model has any of them. */
    async function takes(c, d) {
      const keep = await ruleOf(c, d); const inPhases = d.phases ? drawingsMod.phaseIds(c.phases, d.phases) : null;
      const all = (/** @type {number} */ id) => (!keep || keep.has(id)) && (!inPhases || inPhases.has(id)) && shows(c.elements.get(id), d.phase || '');
      // A proposal for a hole is a question and a space kept free is empty, no parts of the building: dashed in a working drawing, and not at all in a permit's (G573, P-2450).
      return Object.assign((/** @type {number} */ id) => !c.asks.has(id) && all(id), { asked: d.permit ? [] : c.all.filter((/** @type {number} */ id) => c.asks.has(id) && all(id)) });
    }
    /** What is seen, with the outlines of the proposals for holes that are seen with it. @param {any} got seenOf's @param {number[]} asked @param {(ids: number[]) => Promise<any>} see @param {number[]} ids what `got` was seen of */
    async function askedOver(got, asked, see, ids) {
      if (!asked.length || !got.elements) return got;
      const dark = got.elements.some((/** @type {any} */ e) => e.dark); const own = new Set(asked);
      const more = (await see(ids.concat(asked))).elements.filter((/** @type {any} */ e) => own.has(e.id) && e.edges.length).map((/** @type {any} */ e) => Object.assign({}, e, { tris: [], dark: dark ? [] : undefined }));
      return more.length ? Object.assign({}, got, { elements: got.elements.concat(more) }) : got;
    }
    /** The doors' and windows' labels: the value of the chosen path (an attribute or a property), by id. */
    async function labelsOf(c, path) {
      const got = await schedule.run(c.id, { applicability: [{ entity: { name: { enumeration: OPENINGS } } }], columns: [{ path }] });
      const out = new Map();
      for (const [id, v] of got.byId) out.set(id, v[0] === null || v[0] === undefined ? '' : typeof v[0] === 'number' ? i18n.formatNumber(v[0]) : String(v[0]));
      return out;
    }
    /**
     * What the labels of a drawing's elements say (P-950, `tags`): the values of each class's paths, by id, with how IFC names the element; read anew each time. A linked
     * file drawn in full has its own values, and no name in the model's IFC (P-1464). @param {any} c contextOf's @param {any} d @param {Array<{id: string, slot: number}>} [files] viz/sheet-links' full @returns {Promise<Map<number, {lines: string[], element: any}>|null>}
     */
    async function tagsOf(c, d, files = []) {
      if (!d.tags) return null;
      const out = /** @type {any} */ (new Map()); const { valuesOf, lacks } = D.require('data/drawing-labels'); const all = d.tags.map(() => new Map());
      for (const f of [{ id: c.id, slot: 0 }, ...files]) {
        const keys = f.slot ? await drawingsMod.keysOf(f.id) : c.keys; const guid = (id) => (keys.get(id) || {}).guid;
        for (const [n, g] of d.tags.entries()) {
          const only = g.only ? new Set(g.only) : null; let values;
          // A mesh or a drawing among the linked files has no values to say.
          try { values = await valuesOf(f.id, g.cls, g.paths); } catch (err) { if (!f.slot) throw err; D.log('model-sheets', 'labels', err); break; }
          for (const [id, v] of values) { all[n].set(f.slot + id, v); const lines = only && !only.has(guid(id)) ? [] : sheetTags.linesOf(v); if (lines.length) out.set(f.slot + id, { lines, element: f.slot ? null : guid(id) || id }); }
        }
      }
      // A label that no element has a value for is said beside the drawing: a property written wrong looks the same as none.
      out.lacking = d.tags.flatMap((/** @type {any} */ g, /** @type {number} */ n) => lacks(g.cls, g.paths, all[n]));
      return out;
    }
    /** Whether something is written or set on a drawing by hand: free notes and signs. @param {any} d */
    const addedTo = (d) => !!((d.notes && d.notes.length) || (d.signs && d.signs.length));
    /** The model's installations (analysis/service-parts), read once and only when a drawing asks for them; without any, an empty network. @param {any} c contextOf's */
    const servicesOf = async (c) => (c.services = c.services || (await D.require('analysis/service-parts').read(c.id)) || { parts: new Map(), systems: [] });
    /** The sections of the definition with their lines, to mark on the plans. */
    async function marksOf(c, list) {
      const all = list.filter((d) => d.kind === 'section' && ((!d.interior && !d.across) || list.length === 1)); if (!all.length) return []; const plain = all.filter((d) => !d.detail); const own = plain.length ? plain : all;
      const mid = await middleOfModel(c); const turn = await turnOf(c, own);
      return sheetMarks.together(own, (d) => JSON.stringify([d.id, d.axis, d.at, d.flip, d.turn, d.line])).map(({ d, sheets }) => { const got = views.section(d, turn, mid); return { id: d.id, axis: d.axis, flip: d.flip, at: Math.round(views.atOf(d, got.near) * 1000) / 1000, view: got.view, near: got.near, sheets }; });
    }
    /** The walls drawn from inside a room (P-911) of a storey, to mark in the room on its plan: a place before each and the way it is looked at. @param {any[]} list @param {number} floor */
    const interiorMarks = (list, floor) => sheetMarks.together(list.filter((d) => d.interior && d.interior.height[0] <= floor + 0.5 && d.interior.height[1] >= floor + 0.5), (d) => JSON.stringify([d.line, d.flip])).map(({ d, sheets }) => {
      const { look } = views.section(d).view; const [a, b] = d.line; return { at: [0, 1].map((i) => (a[i] + b[i]) / 2 + look[i] * 0.05), look, sheets }; });
    /** How the building stands to the model's axes (data/drawing-view turnOf), read once and only when a drawing asks for it. @param {any} c contextOf's @param {any[]} list */
    async function turnOf(c, list) {
      if (!list.some((d) => d.turn === 'building')) return c.turn || 0;
      if (c.turn === undefined) {
        const near = c.all.filter((id) => !c.far.ids.has(id)); const walls = near.filter((id) => /wall/i.test((c.elements.get(id) || {}).cls || ''));
        c.turn = await views.turnOf(c.m.meshes, walls.length ? walls : near, c.toModel);
      }
      return c.turn;
    }
    /** The elevations of the definition by the side they show, to mark on the plans (P-909). */
    async function viewsOf(c, list) {
      const own = list.filter((d) => d.kind === 'elevation' && !d.detail); const turn = await turnOf(c, own);
      return sheetMarks.together(own, (d) => String(Math.round(views.elevation(d, turn).angle * 100))).map(({ d, sheets }) => { const view = views.elevation(d, turn); return { side: d.side, angle: view.angle, look: view.look, name: t('drawing.elevation.' + views.compassOf(view, c.north)), sheets }; });
    }
    /**
     * What is seen from a side with what is hidden taken away exactly (data/hidden-lines), kept for the same question again (a changed
     * text asks it); a model too large for that as data/model-elevations paints it, with `reserve` saying why.
     * @param {any} c contextOf's @param {number[]} ids @param {any} view data/drawing-view's @param {{near?: number, far?: number}} clip @param {any} d the drawing @param {(id: number) => any} style @param {AbortSignal} [signal]
     */
    async function seenOf(c, ids, view, clip, d, style, signal) {
      const { side } = view; const toModel = view.model(c.toModel); const key = [view.angle, clip.near, clip.far, d.hidden || '', ids.join()].join('|');
      const kept = c.seen.get(key); if (kept) return kept;
      let got = await hiddenLines.run(c.m.meshes, ids, side, toModel, Object.assign({ hidden: d.hidden === 'dashed', rank: (id) => rankOf(style(id)), marked: (id) => !!style(id).mark, signal }, clip));
      if (got.why) got = Object.assign(await elevations.elevationAsync(c.m.meshes, ids, side, toModel, Object.assign({ fine: true }, clip)), { reserve: got.why });
      if (c.seen.size > 11) c.seen.clear();
      c.seen.set(key, got);
      return got;
    }
    /**
     * The ground and the roof as a drawing seen from a side has them (viz/model-ground): the ground's lines at the depth given, else at
     * the front of the walls, the building's corners there, and the roof. Null for a model without either, or that is ground alone.
     * @param {any} c contextOf's @param {number[]} ids what the drawing shows, the ground too @param {any} view data/drawing-view's @param {number|null} depth
     */
    async function groundOn(c, ids, view, depth) {
      const { side } = view; const toModel = view.model(c.toModel);
      const terrain = new Set(c.grounds); const rest = ids.filter((id) => !terrain.has(id));
      if (!rest.length) return null;
      const cls = (id) => (c.elements.get(id) || {}).cls || '';
      const walls = rest.filter((id) => /wall/i.test(cls(id)));
      const of = walls.length ? walls : rest; const meshes = c.m.meshes;
      const grounds = ids.filter((id) => terrain.has(id)).map((id) => ({ id, status: (c.elements.get(id) || {}).status || '' }));
      // All of it at one pace, after the page's turn: several drawings after one another, whose surfaces are kept, held the page otherwise.
      await turns.next();
      const got = await turns.through((function* () {
        const front = (depth === null ? null : yield* groundMod.frontIn(meshes, of, side, toModel, depth)) || (yield* groundMod.frontIn(meshes, of, side, toModel)); if (!front) return null;
        const at = depth === null ? front.depth - groundMod.OUTSIDE : depth; const cut = yield* groundMod.linesIn(meshes, grounds, side, at, toModel);
        return { front, lines: cut, roof: yield* groundMod.roofIn(meshes, rest.map((id) => ({ id, cls: cls(id) })), side, toModel) };
      })());
      if (!got) return null; await turns.next(); const { front, lines, roof } = got;
      return grounds.length || roof ? { lines, corners: [front.box[0], front.box[2]], roof, missed: grounds.length > 0 && !lines.length } : null;
    }
    /** An elevation above the ground: what the ground hides of each element goes, and the view's box follows. @param {any} got seenOf's @param {any} G */
    function overGround(got, G) {
      if (!G || !G.lines.length) return got;
      const above = (e, k) => (e[k] ? { [k]: groundMod.above(e[k], G.lines[0].profile) } : {});
      const elements = got.elements.map((e) => Object.assign({}, e, above(e, 'edges'), above(e, 'dark'), above(e, 'whole'))).filter((e) => e.edges.length || (e.dark && e.dark.length));
      return Object.assign({}, got, { elements, shared: (got.shared || []).map((e) => Object.assign({}, e, above(e, 'whole'))).filter((e) => e.whole.length), box: boxOfSegments(elements.flatMap(linesOf)) || got.box });
    }
    /** An angle from -180 up to 180. */
    const signedAngle = (a) => (a > 180 ? a - 360 : a);
    /** A storey's frame (data/ifc-step) on a turned plan's axes. @param {any} frame @param {any} view data/drawing-view plan's */
    function frameIn(frame, view) { const f = frame || { origin: [0, 0, 0], angle: 0 }; return { origin: [...view.flat(f.origin), f.origin[2] || 0], angle: f.angle - (view.angle * Math.PI) / 180 }; }
    /** The marks of sections, elevations and rooms' walls on a plan's own axes. @param {any[]} list @param {any} turned data/drawing-view plan's @param {(p: number[]) => number[]} flat */
    const planned = (list, turned, flat) => (!turned.flat ? list : list.map((x) => Object.assign({}, x, x.view ? { view: views.viewOf(x.view.angle - turned.angle) } : {}, x.look ? { look: flat(x.look) } : {}, x.at && x.look ? { at: flat(x.at) } : {},
      x.side ? { side: views.sideOf(x.angle - turned.angle).side } : {})));
    /**
     * The model's height at each spot height `which` takes among a plan's signs, null at the others and where there is nothing; undefined when it takes none.
     * @param {any} c contextOf's @param {any} d @param {any[]} signs @param {(sign: any) => boolean} which @returns {Promise<Array<number|null>|undefined>}
     */
    async function heightsUnder(c, d, signs, which) {
      const i = d.kind === 'plan' || d.kind === 'ceiling' ? storeyAt(c, d.storey) : -1; const at = signs.map((x) => (x.kind === 'level' && which(x) ? x.points[0] : null)); if (i < 0 || !at.some(Boolean)) return undefined;
      const st = c.m.storeys[i]; const take = await takes(c, d); const turned = views.plan(d, await turnOf(c, [d])); const up = d.kind === 'ceiling';
      const ids = up ? c.all.filter((id) => take(id) && !(st.elsewhere && st.elsewhere(id))) : (st.ids || c.all).filter(take);
      return sheetSigns.topAt(c.m.meshes, ids, turned.flat ? turned.model(c.toModel) : c.toModel, at, st.floor + (typeof d.cut === 'number' ? d.cut : plansMod.CUT), up);
    }
    /**
     * A plan's signs read from the file, where a height that says what the model has at its place is the model's again and follows it (P-1451); one that says
     * something else, or stands over nothing, is still what was typed. @param {any} c contextOf's @param {any} d @param {any[]} signs @returns {Promise<any[]>}
     */
    async function tied(c, d, signs) {
      if (!signs.some((x) => x.kind === 'level' && x.text)) return signs;
      const key = JSON.stringify([d.kind, d.storey, d.cut, d.turn, d.phase, d.phases, d.include, signs]); c.tied = c.tied || new Map();
      if (!c.tied.has(key)) c.tied.set(key, (await heightsUnder(c, d, signs, (x) => !!x.text)) || []);
      const heights = c.tied.get(key);
      return signs.map((x, i) => { if (!x.text || !sheetSigns.saysHeight(x.text, heights[i])) return x; const { text: _text, ...rest } = x; return rest; });
    }
    /**
     * One drawing of the definition as the options of viz/plan-sheet.build; null for a plan of a storey the model does not have.
     * `signal` stops the calculation of the hidden lines. `remake(scale)` makes the same drawing as one of several on a sheet (viz/sheet-cells), without reading the model again.
     * `measure` gives only what the sheet list needs of it, its paper and scale, without what takes time to draw; a drawing with linked files is made in full all the same.
     * @param {any} c contextOf's @param {any} d the drawing @param {any[]} list all of them @param {number[]} sheet [n, of] @param {AbortSignal} [signal] @param {boolean} [measure]
     */
    async function sheetOf(c, d, list, sheet, signal, measure = false) {
      const phase = d.phase || '';
      const inPhases = d.phases ? drawingsMod.phaseIds(c.phases, d.phases) : null;
      const phases = inPhases ? c.phases.filter((p) => d.phases.includes(p.name)).map((p) => p.name) : [];
      const take = await takes(c, d);
      const inks = theme.tokens().drawing;
      // The linked files' parts (P-952) are cut and seen with the model's own, and first, so that the model lies over them.
      const links = await sheetLinks.of(c, d, list, (file) => takes(file, d)); const g = links ? links.context : c; const withLinks = (ids, from, to) => (links ? links.ids(from, to).concat(ids) : ids);
      const asks = (/** @type {number} */ id) => c.asks.has(id) || (!!links && links.asks.has(id)); const asked = links ? take.asked.concat(links.asked) : take.asked;
      const style = (id) => { const grey = links && links.grey(id); const usual = grey ? links.look : styleOf(g.elements.get(id), inks); const own = grey || !d.look ? usual : lookedAt(usual, d.look, inks.ink); return asks(id) ? Object.assign({}, own, { dash: HIDDEN.dash, material: '', hatch: null, open: true, paint: undefined }) : own; };
      const quick = measure === true && !links; const unseen = quick || (measure === 'texts' && !links);
      const doc = drawingsMod.documentOf(c.documents, c.revisions, d);
      const facts = Object.assign({}, c.facts, { doc, qr: d.qr && !quick ? await qrOf(c) : null, added: addedTo(d), name: drawingsMod.givenName(d) });
      const targets = { plan: 'PLAN_VIEW', ceiling: 'REFLECTED_PLAN_VIEW', section: 'SECTION_VIEW', elevation: 'ELEVATION_VIEW' };
      const paint = (material, scale) => hatch.paintOf(material, c.styles, { view: targets[d.kind], scale, ink: inks.ink, own: d.styles !== 'app' });
      // The details taken from this drawing: those of the same storey, line or side; a detail has none marked.
      const base = (x) => (x.kind === 'section' ? [x.kind, x.id, x.axis, x.at, x.flip, x.turn, x.line] : x.kind === 'elevation' ? [x.kind, x.side, x.turn] : [x.kind, storeyAt(c, x.storey), x.turn]).join('|');
      const again = (make) => Object.assign(make(d), { remake: (scale) => make(Object.assign({}, d, { cell: scale })) });
      const more = { details: d.detail ? [] : list.filter((x) => x.detail && base(x) === base(d)), paint, keys: c.keys, tags: quick ? null : await tagsOf(c, d, links ? links.full : []), measure: quick };
      const ownLines = (got) => (links ? links.own(got.cuts).filter((/** @type {any} */ x) => !asks(x.id)).reduce((all, x) => { for (const v of x.segments) all.push(v); return all; }, []) : got.segments);
      if (d.kind === 'plan' || d.kind === 'ceiling') {
        const ceiling = d.kind === 'ceiling';
        const i = sheetStorey(c, d);
        if (i < 0) return null;
        // Of two storeys with one name each has its own building's elements, rooms and floors.
        const st = c.m.storeys[i]; const near = st.elsewhere ? (id) => !st.elsewhere(id) : () => true; const all = c.all.filter((id) => take(id) && near(id));
        const cut = d.along && d.along.top !== null ? d.along.top - st.floor : typeof d.cut === 'number' ? d.cut : plansMod.CUT; const z = st.floor + cut;
        // A plan that is turned (P-1033) is drawn on its own axes: everything read for it is turned to them, so that its measures run along the house.
        const turned = views.plan(d, await turnOf(c, [d])); const flat = turned.flat || ((p) => p); const toPlan = turned.flat ? turned.model(c.toModel) : c.toModel; const toOwn = (list) => planned(list, turned, flat);
        // The installations are drawn by themselves (P-1616), up to the next floor, and the building without its hatchings.
        const services = !ceiling && d.services ? await servicesOf(c) : null; const part = (id) => !!services && services.parts.has(id);
        // One of a run along a line has all that stands within it, whatever storey or site it belongs to.
        const ids = (d.along ? c.all.filter((id) => { const b = modelPlans.extentOf(c.m.meshes, [id]); return parts.meets(d.crop, [0, 1, 2, 3].flatMap((k) => flat([k % 2 ? b.max[0] : b.min[0], k > 1 ? b.max[1] : b.min[1]]).slice(0, 2))); }) : st.ids || c.all).filter((id) => take(id) && !part(id));
        const run = d.along ? await runOf(c, d) : null;
        const got = await cutsOf(g.m.meshes, withLinks(ids, z, z), z, toPlan, quick || services ? undefined : (id) => stackOf(c, id, (p) => (turned.flat ? turned.at3([p[0], z], p[1]) : [p[0], p[1], z])));
        if (asked.length && !services) got.cuts.push(...(await cutsOf(g.m.meshes, take.asked.filter(near).concat(links ? links.asked : []), z, toPlan)).cuts);
        sheetWholes.mark(got.cuts, c.wholes, cutArea);
        const isCut = new Set(got.cuts.map((x) => x.id));
        // Up to the next floor above, or to the model's top: a ceiling's slab may belong to the storey over it.
        const next = c.m.storeys.filter((s) => !st.elsewhere || s.building === st.building).map((s) => s.floor).filter((v) => v > z).sort((a, b) => a - b)[0];
        const depth = typeof d.depth === 'number' ? d.depth : ceiling ? (next === undefined ? c.box.max[2] : next) - z : cut;
        const seen = async (side, among, near, far) => (far - near > 0 && !unseen ? (await elevations.elevationAsync(g.m.meshes, among, side, toPlan, { near, far, fine: true })).elements : []);
        const roof = next === undefined ? c.box.max[2] + MARGIN : next; const shownParts = services ? all.filter((id) => part(id) && (d.services.show === 'all' || services.parts.get(id).trade === d.services.show)) : [];
        const inside = roomsOn(c, st);
        const drawn = services ? { read: services, names: [st.name, st.given].map((x) => String(x || '').toLowerCase()), floor: st.floor, next: roof, flat: (p) => { const q = flat([p[0], p[1]]); return [q[0], q[1]]; }, take, seen: await seen('top', shownParts, -roof - 0.5, -(st.floor - 1.5)) } : null;
        const below = ceiling ? await seen('up', withLinks(all, z, z + depth), z, z + depth) : depth > 0 ? await seen('top', withLinks(ids, z - depth, z), -z, -(z - depth) + 0.01) : [];
        // Along a line the ground is drawn first, or its highest place would hide the road where it lies in a cutting, and all of it (P-2187).
        if (d.along && c.grounds.length) { const ground = new Set(c.grounds); const rank = (/** @type {any} */ e) => (ground.has(e.id) ? 1 : /^Ifc(Footing|Pile)$/i.test(String((c.elements.get(e.id) || {}).cls || '')) ? 0 : 2); below.sort((a, b) => rank(a) - rank(b)); }
        const above = !ceiling && d.above ? await seen('up', withLinks(all, z, z + d.above).filter((id) => !isCut.has(id) && !part(id)), z, z + d.above) : null;
        if (drawn) drawn.ext = reachedBy(g.m.meshes, shownParts.filter((id) => D.require('viz/sheet-services').shows(services.parts.get(id), drawn)), inside, flat);
        const rooms = quick || d.along ? [] : inside.map((r) => (turned.flat ? Object.assign({}, r, { tris: r.tris.flatMap((_v, i) => (i % 2 ? [] : flat([r.tris[i], r.tris[i + 1]]))) }) : r)).map((r) => ({ id: r.id, name: r.name || '', tris: r.tris, outline: plansMod.outlineOf(r.tris, true), height: r.z[1] - r.z[0] }));
        const list2 = (c.step && c.step.storeys) || [];
        const read = (st.guid && list2.find((x) => x.id === st.id)) || list2.find((x) => String(x.name).toLowerCase() === String(st.given).toLowerCase()) || (list2.length === c.m.storeys.length ? list2[i] : null); const step = read && turned.flat ? Object.assign({}, read, { frame: frameIn(read.frame, turned) }) : read;
        const corners = [0, 1, 2, 3].map((k) => flat([k % 2 ? st.box.max[0] : st.box.min[0], k > 1 ? st.box.max[1] : st.box.min[1]]));
        const storey = { name: st.name, guid: st.guid, floor: st.floor, box: [Math.min(...corners.map((p) => p[0])), Math.min(...corners.map((p) => p[1])), Math.max(...corners.map((p) => p[0])), Math.max(...corners.map((p) => p[1]))], walls: ownLines(got), truncated: got.truncated, rooms };
        const colours = !ceiling && d.colours && !quick ? await roomColours.of(c.id, d.colours) : null;
        const doors = links && !ceiling ? (await links.doors(z, fillsOf)).map((x) => Object.assign(x, { lines: x.lines.map((l) => l.map((p) => flat(p))) })) : [];
        const labels = d.labels && !quick ? await labelsOf(c, d.labels) : null; const marks = await marksOf(c, list); const fronts = await viewsOf(c, list);
        // A spot height is the model's own under it, as deep as the drawing sees.
        const heights = !quick && d.signs ? await heightsUnder(c, d, d.signs, (x) => !x.text) : undefined;
        // A road sign's code (P-2226), unless the drawing has labels of its own on the signs.
        const mine = new Set(ids); const codes = ceiling || quick || (d.tags || []).some((g) => /^IfcSign$/i.test(g.cls)) ? [] : roadSigns(c).filter((x) => mine.has(x.id)).map((x) => ({ id: x.id, text: x.name, element: (c.keys.get(x.id) || {}).guid || x.id, at: flat([x.world[0][0], x.world[0][1]]).slice(0, 2) }));
        const work = (drawing) => planSheetWork(storey, { ...more, run, codes, services: drawn, linked: links ? links.view([got.cuts, below, above || []]) : null, drawing, above, heights, doors, reach: depth, facts, north: turned.flat ? Object.assign({}, c.north, { rotation: (Number(c.north.rotation) || 0) + signedAngle(turned.angle) }) : c.north, turned: signedAngle(turned.angle), sections: toOwn(marks), elevations: toOwn(fronts), interiors: toOwn(interiorMarks(list, st.floor)), sheet, step, cuts: got.cuts, below, style, shown: take,
          labels, colours, cut, depth: d.depth, phase, phases });
        return Object.assign(await turns.through(work(d)), { remake: (scale) => turns.whole(work(Object.assign({}, d, { cell: scale }))) });
      }
      if (d.kind === 'section') {
        const [{ at, view, near }] = await marksOf(c, [d]);
        const shown = shownOf(c, take); const ground = d.interior || (quick && !c.grounds.length) ? null : await groundOn(c, shown.ids, view, near);
        const ids = withLinks(shown.ids.filter((id) => !(ground && c.grounds.includes(id))));
        // A line is no body, though an engine draws it as a thin band: it is not cut, or it would be measured as the road's surface (G761).
        const solid = ids.filter((id) => !c.lines.has(id));
        const got = await cutsOf(g.m.meshes, solid, near, (x, y, z) => view.project(c.toModel(x, y, z)), quick ? undefined : (id) => stackOf(c, id, (p) => view.at3(p, near)));
        sheetWholes.mark(got.cuts, c.wholes, cutArea);
        // What lies beyond the cut, seen the way the section looks: data/model-elevations' side with the cut as its near plane.
        if (asked.length) got.cuts.push(...(await cutsOf(g.m.meshes, asked, near, (x, y, z) => view.project(c.toModel(x, y, z)))).cuts);
        const see = (/** || (d.across && !d.depth) @type {number[]} */ list2) => seenOf(g, list2, view, { near, far: typeof d.depth === 'number' ? near + d.depth : undefined }, d, style, signal); const beyond = quick ? {} : await askedOver(await see(ids), asked, see, ids);
        return again((drawing) => sectionSheetOf({ id: d.id, axis: d.axis, flip: d.flip, at, view, near, ends: d.line ? (d.flip ? d.line.slice().reverse() : d.line) : null, ground, axes: sheetGrid.uprightOf(c.step, view.side, view.flat), segments: ownLines(got), truncated: got.truncated, storeys: c.levels, cuts: got.cuts, beyond: beyond.elements, shared: beyond.shared, reserve: beyond.reserve, crossings: beyond.crossings, left: shown.left, chosen: typeof d.at === 'number' || !!d.line, depth: d.depth,
          reach: views.reachOf(c.box, view.look)[1] - near + MARGIN },
          { ...more, linked: links ? links.view([got.cuts, beyond.elements]) : null, drawing, facts, sheet, style, phase, phases }));
      }
      const view = views.elevation(d, await turnOf(c, [d])); const shown = shownOf(c, take); const ground = quick && !c.grounds.length ? null : await groundOn(c, shown.ids, view, null);
      if (quick) {
        // The lines that are seen reach as far as the surfaces do, so that their box needs no hidden lines (P-1145).
        const project = (x, y, z) => view.project(c.toModel(x, y, z)); const mm = (v) => Math.round(v * 1000) / 1000;
        const ids = shown.ids.filter((id) => !(ground && c.grounds.includes(id))); const profile = ground && ground.lines.length ? ground.lines[0].profile : null;
        let box = await bounds.boxOf(c.m.meshes, ids, project, profile ? (edges) => groundMod.above(edges, profile) : undefined); if (!box && profile) box = await bounds.boxOf(c.m.meshes, ids, project);
        return elevationSheetOf({ side: d.side, view, compass: views.compassOf(view, c.north), storeys: c.levels, ground, axes: sheetGrid.uprightOf(c.step, view.side, view.flat), elements: [], box: box && box.map(mm) }, { ...more, drawing: d, facts, sheet, style });
      }
      const see = (/** @type {number[]} */ ids) => seenOf(g, ids, view, {}, d, style, signal); const theirs = withLinks(shown.ids.filter((id) => !(ground && c.grounds.includes(id))));
      let got = overGround(await askedOver(await see(theirs), asked, see, theirs), ground); if (links) got = Object.assign({}, got, { box: boxOfSegments(links.own(got.elements).filter((/** @type {any} */ x) => !asks(x.id)).flatMap(linesOf)) || got.box });
      return again((drawing) => elevationSheetOf(Object.assign({ side: d.side, view, compass: views.compassOf(view, c.north), storeys: c.levels, ground, left: shown.left, axes: sheetGrid.uprightOf(c.step, view.side, view.flat) }, got), { ...more, linked: links ? links.view([got.elements]) : null, drawing, facts, sheet, style, phase, phases, bounds: c.box }));
    }
    /** The modules of the QR code that opens the model, made once per model read. @param {any} c contextOf's */
    async function qrOf(c) {
      if (!c.qr) c.qr = await (await D.ensure(['dela'], () => D.require('ui/qr'))).matrix(D.require('data/deep-link').linkOf(await D.require('data/datasets').get(c.id)), { level: 'M' });
      return c.qr;
    }
    /** Where the model lies on the map: its system, its middle and its box's corners there; null without a map conversion the app knows. @param {any} c contextOf's */
    function mapPlaceOf(c) {
      const code = c.projected ? geo.crsCode(c.north.crs) : null;
      if (!code) return null;
      const at = (x, y) => georef.toMap(c.north, x, y); const { min, max } = c.box;
      return { crs: 'EPSG:' + code, at: at((min[0] + max[0]) / 2, (min[1] + max[1]) / 2), ring: [[min[0], min[1]], [max[0], min[1]], [max[0], max[1]], [min[0], max[1]]].map((p) => at(p[0], p[1])) };
    }
    /** Whether an overview map's picture is of this place in this scale. */
    const isOf = (picture, place, scale) => !!picture && !!place && picture.scale === scale && picture.crs === place.crs && Math.hypot(picture.at[0] - place.at[0], picture.at[1] - place.at[1]) < 1;
    /** A sheet, with the table of its document's revisions when it asks for one (P-842). */
    async function sheetWith(c, d, list, sheet, signal, measure) {
      const made = await composedOf(c, d, list, sheet, signal, measure);
      if (made && d.revisions && measure !== true) { const rows = drawingsMod.revisionRows(c.revisions, d.document, d.revisions.rows); made.site.sections.push(sheetNotes.revisionSection(rows)); made.facts.revisions = rows; }
      return made;
    }
    /**
     * How many sheets a drawing's texts go on to (P-1771), for the sheet list. Only one whose texts may need them is asked, and it is made without what
     * it shows beyond the cut unless its lists tell of that.
     */
    async function goesOn(c, d, list, sheet, signal, dressed) {
      const parts2 = drawingsMod.flat([d]).filter((x) => x.kind !== 'map' && x.kind !== 'view3d'); let lines = d.revisions ? drawingsMod.revisionRows(c.revisions, d.document, d.revisions.rows).length : 0;
      for (const x of parts2) {
        const st = x.kind === 'plan' || x.kind === 'ceiling' ? c.m.storeys[storeyAt(c, x.storey)] : null;
        lines += (st ? roomsOn(c, st).length * (x.colours ? 2 : 1) : c.levels.length) + (x.keynotes === 'notes' ? (x.notes || []).length : 0);
      }
      const deep = parts2.some((x) => x.legend || x.services || (x.keynotes && x.keynotes !== 'notes'));
      if (!deep && lines <= FEW_LINES) return 0;
      const o = await sheetWith(c, d, list, sheet, signal, deep || parts2.some((x) => x.kind !== 'plan' && x.kind !== 'ceiling') ? false : 'texts');
      return o ? D.require('viz/sheet-numbers').more(dressed(Object.assign(o, { sheet }))) : 0;
    }
    /** The rooms that stand on a storey's floor. */
    const roomsOn = (c, st) => c.rooms.filter((r) => r.z[0] <= st.floor + 0.5 && r.z[1] >= st.floor + 0.5 && (!st.elsewhere || !st.elsewhere(r.id)));
    /** So many lines of text have room beside a drawing on every paper. */
    const FEW_LINES = 12;
    /** A drawing with what shares its sheet (P-496), or the drawing alone; null when none of its drawings can be made. */
    async function composedOf(c, d, list, sheet, signal, measure) {
      if (!d.also) return sheetOf(c, d, list, sheet, signal, measure);
      const items = []; let main = null;
      for (const x of drawingsMod.onSheet(d)) {
        if (x.kind === 'map') { const place = mapPlaceOf(c); items.push({ map: { scale: x.scale, place, picture: isOf(x.picture, place, x.scale) ? x.picture : null } }); continue; }
        if (x.kind === 'view3d') {
          if (measure === true) { items.push({ view3d: x.from }); continue; }
          // The elements the sheet's own drawing takes, whatever it is cut by.
          const ids = c.all.filter(await takes(c, d));
          items.push({ view3d: x.from, picture: (w, h) => { const key = [x.from, w, h, ids.join()].join('|'); if (!c.views.has(key)) { if (c.views.size > 7) c.views.clear(); c.views.set(key, axo.picture(c.m.meshes, ids, c.toModel, axo.axesOf(x.from, Number(c.north.rotation) || 0), w, h)); } return c.views.get(key); } });
          continue;
        }
        const o = await sheetOf(c, x === d ? d : Object.assign({}, x, { document: d.document }), list, sheet, signal, measure);
        if (o) { items.push({ o: Object.assign(o, { paper: parts.layoutOf(o.ext, d).paper, orientation: parts.layoutOf(o.ext, d).orientation, of: x }) }); if (x === d) main = o; }
      }
      main = main || (items.find((i) => i.o) || {}).o;
      if (!main) return null;
      // The sheet list asks only how the drawings share the sheet, and at what scales.
      if (measure === true) { const { cells: laid } = cells.arrange(items, parts.frameOf(main.paper, main.orientation)); const own = laid.filter((x) => x.item.o); return { paper: main.paper, cells: own.map((x) => x.item.o), scales: [...new Set(own.map((x) => x.scale))], site: {} }; }
      const facts = Object.assign({}, c.facts, { doc: drawingsMod.documentOf(c.documents, c.revisions, d), qr: d.qr ? await qrOf(c) : null, added: items.some((x) => x.o && addedTo(x.o.of)) });
      const made = await cells.compose(items, main, (kind, what) => titleOf(kind, what, facts));
      // Each drawing as the definition has it, for the steps to IFC and for CAD.
      const of = items.filter((i) => i.o).map((i) => i.o.of); made.cells.forEach((o, i) => { o.of = of[i]; });
      return made;
    }
    /** A schedule of the definition (P-132) as the options of viz/plan-sheet.build, a sheet per part of its table. */
    async function scheduleOf(c, d) {
      const code = d.qr ? await qrOf(c) : null;
      const doc = drawingsMod.documentOf(c.documents, c.revisions, d);
      if (d.diagram) {
        // The installations as a flow or a riser diagram (P-1616).
        const storeys = c.m.storeys.map((s) => ({ name: String(s.given || s.name || ''), floor: s.floor }));
        return D.require('viz/diagram-sheet').sheetsOf(await servicesOf(c), d.diagram, { storeys, paper: d.paper, titleOf: (what) => titleOf(what, t('drawing.diagram.show.' + d.diagram.show), Object.assign({}, c.facts, { doc, qr: code })) });
      }
      if (d.profile) {
        // A line's longitudinal profile (P-1940); a line the model no longer has gives no sheet.
        const long = D.require('data/long-profile'); const pipes = d.profile.pipes ? (await D.require('analysis/buried-pipes').run(c.id, {})).pipes : null; const data = await long.of(c.id, d.profile.line, { pipes });
        return data ? D.require('viz/long-profile').sheetsOf(data, Object.assign({}, d.profile, { paper: d.paper, titleOf: (what) => titleOf(t('longprofile.title'), what, Object.assign({}, c.facts, { doc, qr: code })) })) : [];
      }
      if (d.tasks) {
        // A work schedule with its bars (P-1104); one the model no longer has gives no sheet.
        const file = await model.original(c.id); if (!file) return [];
        return D.ensure(['ai'], async () => {
          const plan = await D.require('data/model-schedule').load(file.bytes); const own = plan.schedules.find((s) => s.guid === d.tasks.id); if (!own) return [];
          const got = await D.require('viz/gantt-sheet').optionsOf(plan, own.id, { name: String(c.facts.model || ''), paper: d.paper, titleOf: (what) => titleOf(t('schedule4d.title'), what, Object.assign({}, c.facts, { doc, qr: code })) });
          return got ? got.sheets : [];
        });
      }
      return scheduleSheet.sheetsOf(c.id, d.schedule, (what) => titleOf(t('drawing.schedule'), what, Object.assign({}, c.facts, { doc, qr: code })), String(c.facts.model || ''));
    }
    /**
     * A model's drawings as the options of viz/plan-sheet.build, one sheet each (a long schedule several), after its definition (data/model-drawings; without
     * one a floor plan per storey, the sections A-A along X and B-B along Y through the middle, and the four elevations). Reads the
     * model through data/model-plans; nothing is sent.
     * @param {any} ds the model dataset @param {any} [definition] instead of the one kept with the model (a draft being edited)
     * @param {number|((d: any) => boolean)} [only] only this drawing of the definition, or those a test takes (its index there; none when it is a plan of a storey without geometry)
     * @param {{signal?: AbortSignal, measure?: boolean, permit?: boolean, onProgress?: (share: number) => void}} [options] signal stops it; permit leaves out what is no part of the building (the proposals for holes); measure gives only what the sheet list needs of each, with how many sheets more its texts take; onProgress is told the share that is done
     * @returns {Promise<{sheets: any[], whole: boolean, name: string, drawings: any[], styled: string[], gridded: boolean, turn: number}>} whole every drawing is here; turn how the building stands to the model's axes, styled the materials the model has a style of its own for, gridded whether it has a grid (IfcGrid)
     */
    async function sheetsOf(ds, definition, only, options = {}) {
      const c = await contextOf(ds);
      const saved = definition !== undefined ? definition : ((await D.require('data/datasets').get(ds.id)) || {}).drawings;
      const def = drawingsMod.normalise(saved, c.m.storeys.map((s) => s.name)); if (options.permit) for (const d of drawingsMod.flat(def.drawings)) d.permit = true;
      // An export on another paper or in another scale than the sheets' own (io/export-choice); the definition itself stays as it is.
      if (options.paper || options.scale) def.drawings = drawingsMod.normalise({ drawings: def.drawings.map((d) => Object.assign({}, d, options.paper ? { paper: options.paper } : {}, options.scale && drawingsMod.isDrawing(d) && d.kind !== 'schedule' ? { scale: options.scale } : {}, options.scale && d.also ? { also: d.also.map((x) => (drawingsMod.isDrawing(x) ? Object.assign({}, x, { scale: options.scale }) : x)) } : {})) }, c.m.storeys.map((s) => s.name)).drawings;
      // A plan of a storey without geometry is left out; the rest are numbered as they come.
      const kept = def.drawings.map((d) => d.kind === 'schedule' || drawingsMod.flat([d]).some((x) => (x.kind !== 'plan' && x.kind !== 'ceiling') || sheetStorey(c, x) >= 0));
      const numbers = new Map(); // of each drawing's sheet, for the marks (P-909)
      // The schedules first: how many sheets each takes gives the others their numbers.
      const tables = new Map();
      for (let i = 0; i < def.drawings.length; i++) if (def.drawings[i].kind === 'schedule') tables.set(i, await scheduleOf(c, def.drawings[i]));
      const count = kept.reduce((s, k, i) => s + (!k ? 0 : tables.has(i) ? tables.get(i).length : 1), 0);
      for (let i = 0, n = 0; i < def.drawings.length; i++) if (kept[i]) { numbers.set(def.drawings[i], n + 1); n += tables.has(i) ? tables.get(i).length : 1; }
      // Every drawing, also those that share a sheet, whose scale is the sheet's: the details and the sections are marked on all of them.
      const all = def.drawings.flatMap((d) => (d.also ? drawingsMod.flat([d]).map((x) => Object.assign({}, x, { joint: true, sheetNo: numbers.get(d) })) : [Object.assign({}, d, { sheetNo: numbers.get(d) })]));
      const sheets = []; let whole = true; const dressed = (o) => { if (o.site.title) o.site.title = titleBlock.into(o.site.title, def.block, c.property); return o; };
      for (let i = 0, n = 0; i < def.drawings.length; i++) {
        if (!kept[i]) continue;
        const table = tables.get(i);
        const first = n + 1; n += table ? table.length : 1;
        if (typeof only === 'number' ? i !== only : typeof only === 'function' && !only(def.drawings[i], i)) { whole = false; continue; }
        if (table) { table.forEach((o, k) => { o.site.page = pageOf([first + k, count]); sheets.push(Object.assign(o, { index: i, sheet: [first + k, count] })); if (options.measure) o.more = D.require('viz/sheet-numbers').more(dressed(o)); }); continue; }
        if (options.signal && options.signal.aborted) throw hiddenLines.stopped();
        const o = await sheetWith(c, def.drawings[i], all, [first, count], options.signal, options.measure);
        if (o && options.measure) o.more = await goesOn(c, def.drawings[i], all, [first, count], options.signal, dressed);
        if (options.onProgress) options.onProgress((i + 1) / def.drawings.length); if (options.measure) await turn();
        if (o) sheets.push(Object.assign(o, { index: i, sheet: [first, count] }));
      }
      if (!options.measure) sheets.forEach(dressed);
      const stands = await turnOf(c, [{ turn: 'building' }]); const found = [];
      for (const d of drawingsMod.flat(def.drawings)) if (d.ifc && d.kind !== 'schedule') { const { signs } = signsIn(c, d, stands); if (signs.length) found.push({ guid: d.ifc, signs: options.measure ? signs : await tied(c, d, signs) }); }
      const inModel = found.map((x) => Object.assign(x, { lacking: (have) => x.signs.filter((s) => !have.some((y) => sheetSigns.same(s, y))) }));
      return { sheets, whole, name: c.facts.model, drawings: def.drawings, styled: [...new Set(c.styles.map((x) => x.material))], gridded: ((c.step && c.step.storeys) || []).some((s) => (s.grids || []).length > 0), turn: stands, signsInModel: inModel };
    }
    /** The sheet list's columns, in order. */
    const LIST_COLUMNS = ['number', 'drawing', 'kind', 'scale', 'paper', 'document', 'docname', 'revision', 'status', 'date'];
    /**
     * The sheet list (arklista, G8): a row per sheet of the model's drawings, numbered as the sheets are, with its drawing's name,
     * kind, scale and paper, and its document's identification, name, revision, status and date (IfcDocumentInformation) when the
     * drawing has one. The scales are the sheets' own, found without drawing them. The sheets that a drawing's texts go on to come last, as they
     * are numbered (P-1771, viz/sheet-numbers).
     * @param {any} ds the model dataset @param {any} [definition] @param {{nameOf?: (d: any) => string, signal?: AbortSignal, onProgress?: (share: number) => void}} [options] nameOf a drawing's name; the others as sheetsOf's
     * @returns {Promise<{columns: Array<{name: string, type: string, label: string}>, rows: any[][]}>}
     */
    async function listOf(ds, definition, options = {}) {
      const got = await sheetsOf(ds, definition, undefined, { measure: true, signal: options.signal, onProgress: options.onProgress });
      const docs = await drawingsMod.documentsOf(ds.id); const revisions = await drawingsMod.revisionsOf(ds.id);
      const columns = LIST_COLUMNS.map((name) => ({ name, type: name === 'number' ? 'integer' : 'text', label: t('drawing.list.' + name) }));
      const rows = got.sheets.map((o, i) => {
        const d = got.drawings[o.index];
        const doc = drawingsMod.documentOf(docs, revisions, d);
        const status = doc && doc.status ? (DOC_STATUS.includes(doc.status) ? t('drawing.doc.status.' + doc.status.toLowerCase()) : doc.status) : '';
        const own = o.cells ? o.cells.map((x) => x.of) : [d];
        return [i + 1, own.map((x) => (options.nameOf ? options.nameOf(x) : `${x.kind} ${o.index + 1}`)).join(' + '), [...new Set(own.map((x) => t(x.diagram ? 'drawing.diagram.' + x.diagram.form : x.tasks ? 'schedule4d.title' : 'drawing.list.kind.' + x.kind)))].join(', '),
          o.cells ? o.scales.map((s) => `1:${s}`).join(', ') : o.site.scale === false ? '–' : `1:${o.scale}`, o.paper || 'A3',
          doc ? doc.identification : '', doc ? doc.name : '', doc ? doc.revision : '', status, doc ? doc.date : ''];
      });
      let next = got.sheets.length ? got.sheets[0].sheet[1] : 0;
      got.sheets.forEach((o, i) => { for (let k = 0; k < o.more; k++) rows.push([++next, t('drawing.list.goeson', { name: rows[i][1], n: rows[i][0] }), ...rows[i].slice(2)]); });
      return { columns, rows };
    }
    /**
     * Pictures of parts of a model seen from a corner, without the ground and what lies far from the building (P-1092, docgen/model-description).
     * @param {any} ds the model dataset @returns {Promise<(ids: number[]|null, w: number, h: number, from?: string) => Promise<ArrayBuffer|null>>} a PNG of the elements, all of them without ids; null when none has a surface
     */
    async function partViewsOf(ds) {
      const c = await contextOf(ds); const shown = sheetFar.without(c.all, c.far.ids).ids.filter((id) => !c.grounds.includes(id));
      return async (ids, w, h, from = 'sw') => {
        const of = ids && new Set(ids); return axo.png(c.m.meshes, of ? shown.filter((id) => of.has(id)) : shown, c.toModel, axo.axesOf(from, Number(c.north.rotation) || 0), w, h);
      };
    }
    /** Pictures of the views kept with a model in 3D (viz/kept-views). @param {any} ds the model dataset @param {any[]} views */
    async function keptViewsOf(ds, views) { return D.require('viz/kept-views').of(await contextOf(ds), views); }
    /** The most members a drawing names (the catalogue's max_ids); a rule that takes more leaves the drawing to show its volume. */
    const MOST_MEMBERS = 500;
    /**
     * How a material whose name the app hatches is drawn where it is cut, as set_material_style takes it in every view: the cut's
     * outline, and the hatching's lines at their angles and spacing (the pattern's tile across the diagonal), or solid.
     * @param {string} material @returns {any|null}
     */
    function materialStyleOf(material) {
      const known = hatch.hatchOfName(material);
      if (!known) return null;
      const ink = '#000000';
      return { tool: 'set_material_style', args: { material, curve: { colour: ink, width: LINE_CUT },
        hatching: known.solid ? null : known.angles.map((angle) => ({ angle, spacing: mmRound(known.gap / Math.SQRT2), colour: ink, width: hatch.HATCH_WIDTH })), fill: known.solid ? ink : null } };
    }
    /**
     * The signs a drawing has in the model (P-1403) and its definition lacks, each at a place where it has none of the kind, and how many the app has no
     * sign for. @param {any} c contextOf's @param {any} d a drawing of data/model-drawings @param {number} turn the building's @returns {{signs: any[], lost: number}}
     */
    function signsIn(c, d, turn) {
      const v = d.ifc ? c.cameras.find((x) => x.guid === d.ifc) : null; if (!v || (!(v.signs || []).length && !v.unread)) return { signs: [], lost: 0 };
      const got = sheetSigns.fromIfc(v.signs, views.planeOf(d, turn), d.kind === 'section' || d.kind === 'elevation');
      return { signs: got.signs.filter((x) => !(d.signs || []).some((y) => sheetSigns.same(x, y))), lost: got.lost + (v.unread || 0) };
    }
    /**
     * The model's drawings as steps for its change set (B-147: the definition stays the app's, the drawing as a document goes into
     * IFC through the core): create_drawing for a drawing the model lacks, update_drawing for one it has, found by the GlobalId the
     * definition remembers (`ifc`) or else by its name, each with its camera, view volume, scale, labels, signs and grid's axes as the sheet has them,
     * its rule's elements as members and its document as its sheet; then set_material_style for the model's materials the app
     * hatches. Drawings of the model the definition lacks are left, and so are those another program wrote (`kept` names them): the
     * core changes only drawings of the form it writes. The definition comes back with the GlobalIds found. `axesLeft` tells the axes that
     * could not go along: all of a drawing with more than MOST_AXES (`many`), or those without a tag (`nameless`).
     * @param {any} ds the model dataset @param {any} definition @param {{nameOf?: (d: any) => string, symbols?: boolean}} [options] a drawing's name
     * `symbols` whether the installations' symbols go along; else when the catalogue has their kind (P-1683)
     * @returns {Promise<{steps: Array<{tool: string, args: any}>, drawings: any[], kept: string[], axesLeft: Array<{name: string, why: 'many'|'nameless', n: number}>, signsGone: Array<{name: string, n: number}>, symbolsLeft: Array<{name: string, n: number}>}>} symbolsLeft: the installations' symbols a drawing has no room for; signsGone: the signs only the model has, which the step takes away (signsIn finds them)
     */
    async function ifcStepsOf(ds, definition, options = {}) {
      const c = await contextOf(ds);
      const got = await sheetsOf(ds, definition);
      const known = await drawingsMod.inModel(ds.id);
      const used = new Set(); const names = new Set();
      const steps = []; const kept = []; const axesLeft = []; const signsGone = []; const symbolsLeft = []; let symbolic = options.symbols; const others = new Set(c.cameras.filter((v) => v.other).map((v) => v.guid));
      // The drawings of a sheet with several one by one, on the same document.
      // A profile is no camera's view: the sheet is a document outside the model, which its line refers to (IfcDocumentReference).
      for (const d of got.drawings) if (d.profile && got.sheets.some((o) => got.drawings[o.index] === d)) { const name = String(options.nameOf ? options.nameOf(d) : drawingsMod.titleOf(d)).replace(/[\\/]/g, '-').trim().slice(0, 200); steps.push({ tool: 'set_document', args: { ids: [d.profile.line], name, identification: null, location: name + '.pdf', description: t('longprofile.document') } }); }
      for (const { o, d, on } of got.sheets.flatMap((s) => (s.cells ? s.cells.map((x) => ({ o: x, d: x.of, on: got.drawings[s.index] })) : [{ o: s, d: got.drawings[s.index], on: got.drawings[s.index] }]))) {
        if (!o.ifc) continue;
        let name = String(options.nameOf ? options.nameOf(d) : `${d.kind} ${got.drawings.indexOf(on) + 1}`).replace(/\//g, '-').trim().slice(0, 200);
        for (let k = 2; names.has(name.toLowerCase()); k++) name = `${name.replace(/ \(\d+\)$/, '')} (${k})`;
        names.add(name.toLowerCase());
        const keep = await ruleOf(c, d);
        const members = keep && keep.size <= MOST_MEMBERS ? Array.from(keep) : null;
        // The sheet in force, the newest of several, as it is: the core finds it by its revision.
        const named = on.document ? c.documents.filter((x) => x.identification === on.document && x.scope.toUpperCase() !== 'DRAWING') : [];
        const doc = drawingsMod.inForce(c.documents, c.revisions, on.document).find((x) => named.includes(x)) || named[0] || null;
        const status = doc && drawingsMod.DOCUMENT_STATUSES.includes(doc.status) ? doc.status : null;
        const sheet = doc ? { identification: doc.identification || doc.name, name: doc.name || doc.identification, revision: doc.revision || null, status } : null;
        const args = { name, target_view: o.ifc.target_view, target_scale: o.ifc.target_scale, camera: o.ifc.camera, volume: o.ifc.volume };
        if (o.ifc.storey) args.storey = o.ifc.storey;
        const hit = known.find((x) => !used.has(x.guid) && d.ifc && x.guid === d.ifc) || known.find((x) => !used.has(x.guid) && x.name.toLowerCase() === name.toLowerCase());
        if (hit && others.has(hit.guid)) { used.add(hit.guid); d.ifc = hit.guid; kept.push(hit.name || name); continue; }
        const annotations = (o.ifc.annotations || []).slice();
        if (o.ifc.symbols && symbolic === undefined) symbolic = await D.ensure(['ai'], () => D.require('ai/model-ops').ENUMS.drawing_annotations.includes('SYMBOL'));
        if (o.ifc.symbols && symbolic) { const room = Math.max(0, MOST_ANNOTATIONS - annotations.length); annotations.push(...o.ifc.symbols.slice(0, room)); if (o.ifc.symbols.length > room) symbolsLeft.push({ name, n: o.ifc.symbols.length - room }); }
        const axes = o.ifc.axes && o.ifc.axes.length <= MOST_AXES ? o.ifc.axes : [];
        if (o.ifc.axes && o.ifc.axes.length > MOST_AXES) axesLeft.push({ name, why: 'many', n: o.ifc.axes.length });
        else if (o.ifc.nameless) axesLeft.push({ name, why: 'nameless', n: o.ifc.nameless });
        if (hit) {
          used.add(hit.guid);
          d.ifc = hit.guid;
          const lacks = signsIn(c, d, got.turn); if (lacks.signs.length + lacks.lost) signsGone.push({ name, n: lacks.signs.length + lacks.lost });
          // In place: the members, labels, axes and signs replaced ([] removes them), the sheet moved when the drawing has one.
          steps.push({ tool: 'update_drawing', args: Object.assign({ id: hit.guid }, args, { members: members || [], labels: o.ifc.labels, axes, annotations }, sheet ? { sheet } : {}) });
        } else {
          if (members) args.members = members;
          if (o.ifc.labels.length) args.labels = o.ifc.labels;
          if (axes.length) args.axes = axes;
          if (annotations.length) args.annotations = annotations;
          if (sheet) args.sheet = sheet;
          steps.push({ tool: 'create_drawing', args });
        }
      }
      // A material the model already says how to draw keeps its own style (P-137).
      const styled = new Set(c.styles.map((x) => x.material));
      const materials = [...new Set(await drawingsMod.materialsOf(ds.id))].filter((m) => !styled.has(m));
      for (const m of materials) { const step = materialStyleOf(m); if (step) steps.push(step); }
      return { steps, drawings: got.drawings, kept, axesLeft, signsGone, symbolsLeft };
    }
    /**
     * The texts a drawing in IFC has at its elements as the definition's labels, whose values are read anew (P-1464, data/drawing-labels), and the others as the drawing's own texts.
     * @param {any} c contextOf's @param {any} d a drawing just read
     */
    async function labelled(c, d) {
      const v = c.cameras.find((x) => x.guid === d.ifc); if (!v || !v.labels || !v.labels.length) return;
      const who = (id) => (c.elements.has(id) ? { cls: c.elements.get(id).cls, guid: (c.keys.get(id) || {}).guid || '' } : null);
      const i = d.kind === 'plan' || d.kind === 'ceiling' ? storeyAt(c, d.storey) : -1; const take = await takes(c, d); const among = (i < 0 ? c.all : c.m.storeys[i].ids || c.all).filter(take);
      const { tags, rest } = await D.require('data/drawing-labels').fromFile(c.id, v.labels, who, (cls) => among.filter((id) => who(id) && /** @type {any} */ (who(id)).cls.toUpperCase() === cls));
      // The doors' and windows' usual labels stand there without being chosen, and so do the road signs' codes.
      const usual = new Map((d.kind === 'plan' ? (c.step && c.step.storeys) || [] : []).flatMap(fillsOf).map((f) => [f.id, f.label])); if (d.kind === 'plan') for (const x of roadSigns(c)) usual.set(x.id, x.name); const plain = (cls) => { const own = v.labels.filter((x) => x.of && (who(x.of) || { cls: '' }).cls.toUpperCase() === cls); return own.length > 0 && own.every((x) => usual.get(x.of) === x.text); };
      const chosen = tags.filter((x) => !plain(x.cls)); if (chosen.length) d.tags = chosen;
      const place = views.planeOf(d); const r = (p) => p.map((x) => Math.round(x * 1000) / 1000);
      const notes = rest.filter((x) => x.text && !(x.of && usual.get(x.of) === x.text)).map((x) => { const [u, w] = place(x.at); return Object.assign({ text: x.text.slice(0, drawingsMod.NOTE_LENGTH), at: r([u - (x.wide || 0) / 2, w]) }, x.to ? { to: r(place(x.to)) } : {}); });
      if (notes.length) d.notes = notes.slice(0, 200);
    }
    /** The drawings the model has and a definition lacks, as drawings of it (data/model-views). @param {any} ds @param {any[]} have */
    async function fromModel(ds, have) {
      const c = await contextOf(ds);
      const got = D.require('data/model-views').fromModel(c.cameras, have, { storeys: c.levels, box: c.box, classes: new Set(Array.from(c.elements.values(), (x) => x.cls)) });
      for (const d of got.drawings) { if (d.signs) d.signs = await tied(c, d, d.signs); await labelled(c, d); }
      return got;
    }
    /**
     * The model's rooms with their walls as drawings (P-911, data/interior-views), by storey and name.
     * @param {any} ds @returns {Promise<Array<{id: number, name: string, storey: string, box: number[], walls: Array<{name: string, length: number, drawing: any}>}>>}
     */
    async function interiorsOf(ds) {
      const c = await contextOf(ds); const storeys = c.m.storeys.slice().sort((a, b) => a.floor - b.floor); const out = [];
      for (const r of c.rooms) {
        const i = storeys.findIndex((s) => r.z[0] <= s.floor + 0.5 && r.z[1] >= s.floor + 0.5 && !(s.elsewhere && s.elsewhere(r.id))); const name = r.name || t('drawing.interior.unnamed', { id: r.id });
        const got = interiors.of({ outline: plansMod.outlineOf(r.tris, true), z: r.z }, c.north); if (!got.length) continue;
        const walls = got.map((w, k) => { const same = got.filter((x) => x.compass === w.compass); const wall = t('drawing.interior.wall.' + w.compass) + (same.length > 1 ? ` ${same.indexOf(w) + 1}` : '');
          const { height, ...drawing } = w.drawing; return { name: wall, compass: w.compass, length: w.length, at: k, drawing: Object.assign({ id: 'A', axis: 'y' }, drawing, { interior: { name: `${name}, ${wall}`, height } }) }; });
        const line = plansMod.outlineOf(r.tris, true); const [xs, ys] = [0, 1].map((j) => Array.from(line).filter((_v, k) => k % 2 === j));
        const box = [xs, ys].map((v) => v.reduce((x, y) => Math.min(x, y), Infinity)).concat([xs, ys].map((v) => v.reduce((x, y) => Math.max(x, y), -Infinity)));
        out.push({ id: r.id, name, storey: i < 0 ? '' : storeys[i].name, at: i, box, walls });
      }
      return out.sort((a, b) => a.at - b.at || a.name.localeCompare(b.name, undefined, { numeric: true }));
    }
    /** Where a model lies on the map, for its overview map (viz/overview-map). @param {any} ds @returns {Promise<{crs: string, at: number[], ring: number[][]}|null>} */
    const placeOf = async (ds) => mapPlaceOf(await contextOf(ds));
    /** What stands on a drawing cannot say itself: that it was not calculated exactly and why, that it is larger than its paper, that nothing is on it, and which labels no element has. @param {any} f its facts */
    const saidOf = (f) => [f.reserve || '', f.fits === false ? t('drawing.form.toobig') : '', f.empty ? t('drawing.empty') : '', ...(f.tagsLacking || [])].filter(Boolean).join(' ');
    /** Says it to `options.tell`. */
    function tellOf(sheets, options) {
      const said = sheets.flatMap((s) => s.cells || [s]).filter((o) => o.facts && saidOf(o.facts)).map((o) => `${o.label}: ${saidOf(o.facts)}`);
      if (said.length && options.tell) options.tell(said.join(' '));
    }
    /** The sheets built (viz/plan-sheet), the process guide's step marked. */
    async function builtOf(id, options = {}) {
      const ds = await D.require('data/datasets').get(id);
      if (!ds) throw new Error(t('drawing.err.none'));
      const got = await sheetsOf(ds, undefined, options.only, options); const { sheets, name } = got;
      if (!sheets.length) throw new Error(t('drawing.err.none'));
      tellOf(sheets, options);
      // The process guide's step (data/process-guide): the drawings are made.
      if (options.only === undefined && D.has('data/process-guide')) D.require('data/process-guide').mark(id, 'drawings', {}).catch((err) => D.log('process-guide', err));
      return { built: await sheetNumbers.build(got), name };
    }
    /** Each page's paper, as the sheets may be on several. */
    const sizesOf = (built) => built.flatMap((b) => b.pages.map(() => ({ width: b.width, height: b.height })));
    /**
     * A model's drawings as one PDF of A3 sheets (Exportera's format model-drawings). @param {string} id the model dataset
     * @param {{signal?: AbortSignal, tell?: (text: string) => void, only?: number, permit?: boolean}} [options] signal stops it, tell is given what the file cannot say itself, only the one drawing of the definition at that place
     * @returns {Promise<Blob>}
     */
    async function pdfOf(id, options) {
      const { built, name } = await builtOf(id, options);
      return planSheet.toPdf({ pages: built.flatMap((b) => b.pages), sizes: sizesOf(built), width: built[0].width, height: built[0].height }, { title: `${t('drawing.title')} ${name}`.trim() });
    }
    /**
     * Sheets as one SVG, one under the other, each sheet's own ids (its clip and its patterns) made its own so that they do not meet.
     * @param {Array<{pages: string[], width: number, height: number}>} built @returns {string}
     */
    function svgOfBuilt(built) {
      const pages = built.flatMap((b) => b.pages).map((p, i) => p.replace(/(id="|url\(#)ps(\d+)-/g, (_m, pre, n) => `${pre}ms${i + 1}-${n}-`));
      return planSheet.toSvg({ pages, sizes: sizesOf(built), width: built[0].width, height: built[0].height });
    }
    /** The sheets for the printer (ui/viz/print-sheets), each with its paper in millimetres and ids of its own. @param {string} id @param {any} [options] pdfOf's @returns {Promise<Array<{svg: string, width: number, height: number}>>} */
    async function pagesOf(id, options) {
      const { built } = await builtOf(id, options);
      return built.flatMap((b, i) => b.pages.map((p) => ({ svg: p.replace(/(id="|url\(#|href="#)ps(\d+)-/g, (_m, pre, n) => `${pre}print${i + 1}-${n}-`), width: b.width, height: b.height })));
    }
    /** A model's drawings as one SVG (Exportera's format model-drawings-svg). @param {string} id @param {any} [options] pdfOf's @returns {Promise<Blob>} */
    async function svgOf(id, options) {
      const { built } = await builtOf(id, options);
      return new Blob([svgOfBuilt(built)], { type: 'image/svg+xml' });
    }
    /**
     * A model's drawings as one DXF file for CAD programs (Exportera's format model-drawings-dxf): in natural size (P-455,
     * viz/model-dxf) in millimetres or metres, or as the sheets side by side in millimetres on the paper (G8, viz/svg-dxf).
     * @param {string} id @param {{units?: 'mm'|'m'|'sheet', signal?: AbortSignal, tell?: (text: string) => void}} [options] signal and tell as pdfOf's @returns {Promise<Blob>}
     */
    async function dxfOf(id, options = {}) {
      if (options.units !== 'sheet') {
        const ds = await D.require('data/datasets').get(id);
        if (!ds) throw new Error(t('drawing.err.none'));
        const { sheets, name } = await sheetsOf(ds, undefined, options.only, options);
        if (!sheets.length) throw new Error(t('drawing.err.none'));
        tellOf(sheets, options);
        return D.require('platform/turns').blob((await modelDxf.fromSheets(sheets, { units: options.units, name })).bytes, 'image/vnd.dxf');
      }
      const { built } = await builtOf(id, options);
      const got = await svgDxf.toDxf(built.flatMap((b) => b.pages));
      return D.require('platform/turns').blob(await D.require('platform/turns').bytes([got.text]), 'image/vnd.dxf');
    }

    return { SCALES, MARGIN, HATCHES, LIST_COLUMNS, areaOf, middleOf, scaleFor, wallLinesOf, fillsOf, ringsOf, chainsOf, clearNames, styleOf, rankOf, shows, planSheetOf, sectionSheetOf, elevationSheetOf, sheetsOf, interiorsOf, listOf, partViewsOf, keptViewsOf, placeOf, svgOfBuilt, pagesOf, pdfOf, svgOf, dxfOf,
      planIfcOf, sectionIfcOf, elevationIfcOf, materialStyleOf, ifcStepsOf, fromModel };
  });
})();

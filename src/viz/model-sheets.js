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
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-sheets', ['data/model-plans', 'data/photo-plans', 'data/model-elevations', 'data/model', 'viz/model-draw', 'viz/plan-sheet', 'ui/i18n'], (modelPlans, plansMod, elevations, model, draw, planSheet, i18n) => {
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
    /** The title block's rows: the kind of drawing, the model, what is drawn, the file and its SHA-256, the day. */
    function titleOf(kind, what, facts) {
      return [
        { text: kind.toLocaleUpperCase(i18n.locale()), size: 'status', bold: true, gap: 1 },
        { text: String(facts.model || ''), size: 'name', bold: true, gap: 1 },
        { text: what, gap: 1 },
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
        return { id: f.id, label, kind: door ? 'door' : 'window', operation: op, leaves: (LEAVES[op || ''] || []).length,
          lines: lines.map((l) => l.map((p) => worldOf(frame, p))), at: [worldOf(frame, toPlan(inside[0], inside[1])), worldOf(frame, toPlan(width / 2, -0.3))] };
      });
    }

    // ---- drawing on the sheet ------------------------------------------------------------------------------------------------
    function stroke(ctx, segs, toMm, width) {
      ctx.setLineDash([]); ctx.lineWidth = width; ctx.strokeStyle = '#000000'; ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i + 3 < segs.length; i += 4) { const a = toMm([segs[i], segs[i + 1]]); const b = toMm([segs[i + 2], segs[i + 3]]); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); }
      ctx.stroke();
      ctx.lineCap = 'butt';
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

    /**
     * The options of viz/plan-sheet.build for a storey's floor plan.
     * @param {{name: string, floor: number, box: number[], walls: number[], truncated?: boolean, rooms: Array<{name?: string, tris: number[], outline: number[]}>}} storey
     *   a storey of data/photo-plans.build
     * @param {{facts: {model: string, file: string, sha256: string, date: string}, north?: any, sections?: Array<{id: string, axis: 'x'|'y', at: number}>, sheet?: number[], step?: any}} o
     *   sections the sections to mark; sheet [n, of] the sheet's number in the set; step the same storey of data/ifc-step's plan, for
     *   the walls' lengths and the doors and windows
     */
    function planSheetOf(storey, o) {
      const ext = boxOfSegments(storey.walls) || storey.box;
      const scale = scaleFor(ext);
      const walls = wallLinesOf(o.step);
      const fills = fillsOf(o.step);
      const middle = [(ext[0] + ext[2]) / 2, (ext[1] + ext[3]) / 2];
      const rooms = (storey.rooms || []).map((r) => ({ name: String(r.name || ''), area: Math.round(areaOf(r.tris) * 10) / 10, at: middleOf(r.tris), outline: r.outline }));
      const total = rooms.reduce((s, r) => s + r.area, 0);
      const sections = [{ heading: t('drawing.rooms'), lines: rooms.length
        ? [...rooms.map((r) => t('drawing.room', { name: r.name || t('drawing.room.unnamed'), area: num(r.area) })), t('drawing.rooms.total', { area: num(total), n: rooms.length })]
        : [t('drawing.rooms.none')], note: t('drawing.rooms.note') }];
      if (storey.truncated) sections.push({ heading: t('drawing.cut'), lines: [t('drawing.truncated')] });
      const what = t('drawing.storey', { name: storey.name, floor: signed(storey.floor) });
      const north = o.north || { rotation: 0, from: 'model' };
      return {
        rows: [], info: {}, title: String(o.facts.model || ''), paper: 'A3', scale, grid: false, ground: [],
        site: {
          focus: focusOf(ext, scale), sections, title: titleOf(t('drawing.plan'), what, o.facts), north: Number(north.rotation) || 0,
          declaration: declarationOf(north, t('drawing.decl.cut', { cut: num(plansMod.CUT, 1) })), page: pageOf(o.sheet),
          draw: (ctx, toMm, h) => {
            for (const r of rooms) stroke(ctx, r.outline || [], toMm, LINE_ROOM);
            stroke(ctx, storey.walls, toMm, LINE_CUT);
            for (const f of fills) for (const line of f.lines) stroke(ctx, line.slice(1).flatMap((p, i) => [line[i][0], line[i][1], p[0], p[1]]), toMm, LINE_ROOM);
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
            measure(ctx, toMm([ext[0], ext[1]]), toMm([ext[2], ext[1]]), 8, mm(ext[2] - ext[0]), h);
            measure(ctx, toMm([ext[0], ext[3]]), toMm([ext[0], ext[1]]), 8, mm(ext[3] - ext[1]), h);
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
          walls: walls.map((w) => Math.round(w.length * 1000)), fills: fills.map((f) => ({ label: f.label, kind: f.kind, operation: f.operation, leaves: f.leaves })) },
      };
    }
    /**
     * The options of viz/plan-sheet.build for a section: what is cut upright (u, z), with the storeys' levels.
     * @param {{id: string, axis: 'x'|'y', at: number, segments: number[], storeys: Array<{name: string, floor: number}>, truncated?: boolean}} section
     *   axis 'y' a cut at y = at seen towards +Y (u is x), 'x' a cut at x = at seen towards −X (u is y)
     * @param {{facts: any, sheet?: number[]}} o
     */
    function sectionSheetOf(section, o) {
      const segExt = boxOfSegments(section.segments) || [0, 0, 1, 1];
      const floors = section.storeys.map((s) => s.floor);
      const ext = [segExt[0], Math.min(segExt[1], ...floors), segExt[2], Math.max(segExt[3], ...floors)];
      const scale = scaleFor(ext);
      const name = `${section.id}-${section.id}`;
      const levels = section.storeys.map((s) => ({ name: s.name, floor: s.floor }));
      const sections = [{ heading: t('drawing.levels'), lines: levels.length ? levels.map((l) => t('drawing.level', { name: l.name, floor: signed(l.floor) })) : [t('drawing.levels.none')] }];
      if (section.truncated) sections.push({ heading: t('drawing.cut'), lines: [t('drawing.truncated')] });
      const cut = t(section.axis === 'y' ? 'drawing.decl.section.y' : 'drawing.decl.section.x', { at: num(section.at, 2) });
      return {
        rows: [], info: {}, title: String(o.facts.model || ''), paper: 'A3', scale, grid: false, ground: [],
        site: {
          focus: focusOf(ext, scale), sections, title: titleOf(t('drawing.section', { name }), t('drawing.section.what', { name }), o.facts), north: false,
          declaration: declarationOf(false, cut), page: pageOf(o.sheet),
          draw: (ctx, toMm, h) => {
            ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = '#000000'; ctx.fillStyle = '#000000';
            ctx.setLineDash([3, 1.5]);
            for (const l of levels) {
              const a = toMm([ext[0] - MARGIN * 0.6, l.floor]); const b = toMm([ext[2] + MARGIN * 0.3, l.floor]);
              ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
            }
            ctx.setLineDash([]);
            stroke(ctx, section.segments, toMm, LINE_CUT);
            ctx.font = h.font(h.SIZE.small); ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
            for (const l of levels) { const b = toMm([ext[2] + MARGIN * 0.3, l.floor]); ctx.fillText(`${l.name} ${signed(l.floor)}`, b[0] + 1, b[1] - 0.4); }
            ctx.textBaseline = 'alphabetic';
            measure(ctx, toMm([ext[0], ext[1]]), toMm([ext[2], ext[1]]), 8, mm(ext[2] - ext[0]), h);
          },
        },
        facts: { scale, levels: levels.length, width: ext[2] - ext[0], height: ext[3] - ext[1] },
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
     * @param {{facts: any, sheet?: number[]}} o
     */
    function elevationSheetOf(view, o) {
      const floors = view.storeys.map((s) => s.floor);
      const b = view.box || [0, 0, 1, 1];
      const ext = [b[0], Math.min(b[1], ...floors), b[2], Math.max(b[3], ...floors)];
      const scale = scaleFor(ext);
      const name = t('drawing.elevation.' + view.compass);
      const levels = view.storeys;
      const sections = [{ heading: t('drawing.levels'), lines: levels.length ? levels.map((l) => t('drawing.level', { name: l.name, floor: signed(l.floor) })) : [t('drawing.levels.none')] }];
      if (view.truncated) sections.push({ heading: t('drawing.view'), lines: [t('drawing.view.truncated')] });
      return {
        rows: [], info: {}, title: String(o.facts.model || ''), paper: 'A3', scale, grid: false, ground: [],
        site: {
          focus: focusOf(ext, scale), sections, title: titleOf(name, name, o.facts), north: false,
          declaration: declarationOf(false, t('drawing.decl.elevation', { towards: TOWARDS[view.side] })), page: pageOf(o.sheet),
          draw: (ctx, toMm, h) => {
            ctx.setLineDash([]); ctx.strokeStyle = '#000000';
            for (const e of view.elements) {
              if (e.tris.length) {
                ctx.fillStyle = '#ffffff'; ctx.beginPath();
                for (let i = 0; i + 5 < e.tris.length; i += 6) {
                  const a = toMm([e.tris[i], e.tris[i + 1]]); const c = toMm([e.tris[i + 2], e.tris[i + 3]]); const d = toMm([e.tris[i + 4], e.tris[i + 5]]);
                  ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.closePath();
                }
                ctx.fill();
              }
              stroke(ctx, e.edges, toMm, LINE_VIEW);
            }
            ctx.lineWidth = h.LINE_THIN; ctx.fillStyle = '#000000';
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
          },
        },
        facts: { scale, side: view.side, compass: view.compass, elements: view.elements.length, width: ext[2] - ext[0], height: ext[3] - ext[1] },
      };
    }

    /**
     * A model's drawings: a floor plan per storey, then the sections A-A (along X through the middle, seen towards +Y) and B-B (along
     * Y, seen towards −X), then the elevations of the sides facing −Y, +X, +Y and −X, as the options of viz/plan-sheet.build. Reads the model through data/model-plans; nothing is sent.
     * @param {any} ds the model dataset @returns {Promise<{sheets: any[], name: string}>}
     */
    async function sheetsOf(ds) {
      const m = await modelPlans.modelOf(ds);
      if (!m.meshes || !m.meshes.byElement.size) throw new Error(t('drawing.err.none'));
      const rooms = await modelPlans.roomsOfModel(ds, m.names);
      const { north } = await modelPlans.northFor(ds);
      const toModel = plansMod.affineOf((p) => draw.toIfc(m.meshes.coordination, p));
      const plans = await plansMod.build({ storeys: m.storeys, meshes: m.meshes, rooms, north, toModel });
      const file = await model.original(ds.id);
      // The file's own plan for the walls' axes and the doors and windows; the drawings stand without it.
      const step = file ? await D.require('data/ifc-step').plan(file.bytes).catch((err) => { D.log('model-sheets', 'plan', err); return null; }) : null;
      const stepOf = (st, i) => {
        const list = (step && step.storeys) || [];
        return list.find((x) => String(x.name).toLowerCase() === String(st.name).toLowerCase()) || (list.length === plans.storeys.length ? list[i] : null);
      };
      const sha = file ? await D.require('platform/components').sha256Hex(file.bytes) : '';
      const facts = { model: String(ds.name || ''), file: file ? file.name : '', sha256: sha, date: new Date().toISOString().slice(0, 10) };
      // The sections through the middle of everything drawn on the plans.
      const all = Array.from(m.meshes.byElement.keys());
      const ext = plans.storeys.map((s) => boxOfSegments(s.walls) || s.box).reduce((a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]);
      const cuts = [{ id: 'A', axis: /** @type {'y'} */ ('y'), at: Math.round(((ext[1] + ext[3]) / 2) * 100) / 100 }, { id: 'B', axis: /** @type {'x'} */ ('x'), at: Math.round(((ext[0] + ext[2]) / 2) * 100) / 100 }];
      const levels = m.storeys.filter((s) => typeof s.elevation === 'number').map((s) => ({ name: s.name, floor: s.floor }));
      const sections = [];
      for (const c of cuts) {
        // The same cut as the plans', made upright: the cut's axis takes the place of the height.
        const turned = c.axis === 'y'
          ? (x, y, z) => { const p = toModel(x, y, z); return [p[0], p[2], p[1]]; }
          : (x, y, z) => { const p = toModel(x, y, z); return [p[1], p[2], p[0]]; };
        const got = await plansMod.sectionAsync(m.meshes, all, c.at, turned);
        sections.push(Object.assign({}, c, { segments: got.segments, truncated: got.truncated, storeys: levels }));
      }
      // The four elevations, each named by the way it faces with the model's north.
      const views = [];
      for (const side of Object.keys(elevations.SIDES)) {
        const got = await elevations.elevationAsync(m.meshes, all, side, toModel);
        views.push(Object.assign({ side, compass: elevations.compassOf(side, north), storeys: levels }, got));
      }
      const count = plans.storeys.length + sections.length + views.length;
      const sheets = [
        ...plans.storeys.map((st, i) => planSheetOf(st, { facts, north, sections: cuts, sheet: [i + 1, count], step: stepOf(st, i) })),
        ...sections.map((s, i) => sectionSheetOf(s, { facts, sheet: [plans.storeys.length + i + 1, count] })),
        ...views.map((v, i) => elevationSheetOf(v, { facts, sheet: [plans.storeys.length + sections.length + i + 1, count] })),
      ];
      return { sheets, name: facts.model };
    }
    /**
     * A model's drawings as one PDF of A3 sheets (Exportera's format model-drawings). @param {string} id the model dataset
     * @returns {Promise<Blob>}
     */
    async function pdfOf(id) {
      const ds = await D.require('data/datasets').get(id);
      if (!ds) throw new Error(t('drawing.err.none'));
      const { sheets, name } = await sheetsOf(ds);
      const built = sheets.map((o) => planSheet.build(o));
      // The process guide's step (data/process-guide): the drawings are made.
      if (D.has('data/process-guide')) D.require('data/process-guide').mark(id, 'drawings', {}).catch((err) => D.log('process-guide', err));
      return planSheet.toPdf({ pages: built.flatMap((b) => b.pages), width: built[0].width, height: built[0].height }, { title: `${t('drawing.title')} ${name}`.trim() });
    }

    return { SCALES, MARGIN, areaOf, middleOf, scaleFor, wallLinesOf, fillsOf, planSheetOf, sectionSheetOf, elevationSheetOf, sheetsOf, pdfOf };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a model's sheets (viz/model-sheets) have beside the building itself: the paper, the scale and the room around the drawing
 * (P-141), the area shown of it (P-517), the measures inside the rooms (P-140), the texts with or without a leader, the text's
 * height, and where a detail lies on the drawing it is taken from (P-408). A drawing's own coordinates are metres on its plane, u to
 * the right and v up: a plan's the model's x and y, a section's and an elevation's height v. Nothing here reads a file or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-sheet-parts', ['viz/plan-sheet', 'viz/model-hatch', 'ui/i18n'], (planSheet, hatch, i18n) => {
    /** The scales a drawing is made in when none is chosen, the largest that holds it first (1:50 or 1:100, a large house 1:200). */
    const SCALES = [50, 100, 200, 400, 500, 1000];
    /** The larger scales of a part of a drawing (a detail), before them. */
    const DETAIL_SCALES = [5, 10, 20];
    /** The papers a person may choose (viz/plan-sheet's); A3 when none is. */
    const PAPERS = ['A3', 'A2', 'A1'];
    /** Metres around the building on the sheet, for the measures and the section marks, and millimetres around a part of it. */
    const MARGIN = 2; const CROP_MARGIN = 14;
    /** Millimetres of the frame kept free below the drawing for the declaration, and at the sides. */
    const FREE_BELOW = 50; const FREE_SIDES = 20;
    /** The height of the body text's capitals (8 points of the plan map's typeface, whose capitals are 0.716 of the em) in mm. */
    const BODY_CAP = 8 * planSheet.PT * 0.716;
    const PAPER = '#ffffff'; const INK = '#000000';

    // ---- the paper and the scale ------------------------------------------------------------------------------------------------
    /** The sheet's frame for the drawing (mm), as viz/plan-sheet lays it out. */
    function frameOf(paper, orientation) {
      const P = planSheet.PAPERS[paper] || planSheet.PAPERS.A3;
      const [w, h] = orientation === 'portrait' ? [P.h, P.w] : [P.w, P.h];
      return { x: P.left, y: P.top, w: w - P.left - P.right - P.gap - P.column, h: h - P.top - P.bottom };
    }
    /** Metres around the drawing at a scale: MARGIN around a building, less at a scale larger than 1:50, CROP_MARGIN mm around a part. */
    const marginOf = (scale, cropped) => (cropped ? (CROP_MARGIN * scale) / 1000 : Math.min(MARGIN, (MARGIN * scale) / 50));
    /** An extent grown where what stands outside it takes more than the margin: `room` gives the millimetres at a scale, [left, lower, right, upper] (viz/sheet-grid). */
    function grown(ext, scale, cropped, room) {
      const over = room ? room(scale).map((v) => Math.max(0, (v * scale) / 1000 - marginOf(scale, cropped))) : [0, 0, 0, 0];
      return [ext[0] - over[0], ext[1] - over[1], ext[2] + over[2], ext[3] + over[3]];
    }
    /** Whether an extent with its margins fits the frame at a scale, `spare` with room for the declaration. */
    function fits(whole, scale, f, cropped, spare, room) {
      const m = marginOf(scale, cropped); const ext = grown(whole, scale, cropped, room);
      const w = ((Math.max(cropped ? 0.01 : 1, ext[2] - ext[0]) + 2 * m) * 1000) / scale; const h = ((Math.max(cropped ? 0.01 : 1, ext[3] - ext[1]) + 2 * m) * 1000) / scale;
      return spare ? w <= f.w - 2 * FREE_SIDES && h <= f.h - FREE_BELOW : w <= f.w + 1e-6 && h <= f.h + 1e-6;
    }
    /**
     * Where a drawing stands on its sheet: its paper, its scale (the one chosen, else the largest that holds it above the
     * declaration), the margin around it in metres, viz/plan-sheet's focus that centres it, and whether all that is drawn is within the frame; the margin is air, and may go.
     * One of several on a sheet (`cell`, the scale it got; viz/sheet-cells) has only its margin around it.
     * @param {number[]} ext [u0, v0, u1, v1] @param {{paper?: string, orientation?: string, scale?: number, crop?: any, cell?: number}} [o]
     * @param {((scale: number) => number[])|null} [room] the millimetres that stand outside the extent at a scale, as grown takes them
     */
    function layoutOf(ext, o = {}, room = null) {
      const paper = PAPERS.includes(String(o.paper)) ? String(o.paper) : 'A3';
      const orientation = o.orientation === 'portrait' ? 'portrait' : 'landscape';
      const f = frameOf(paper, orientation); const cropped = !!o.crop;
      if (o.cell) { const m = marginOf(o.cell, cropped); const e = grown(ext, o.cell, cropped, room); return { paper, orientation, scale: o.cell, margin: m, fits: true, focus: [e[0] - m, e[1] - m, e[2] + m, e[3] + m] }; }
      const list = cropped ? DETAIL_SCALES.concat(SCALES) : SCALES;
      const chosen = Number(o.scale) > 0 ? Number(o.scale) : 0;
      const scale = chosen || list.find((s) => fits(ext, s, f, cropped, true, room)) || SCALES[SCALES.length - 1];
      const margin = marginOf(scale, cropped);
      // Moved up above the declaration when there is room for that, else centred in the frame.
      const shift = fits(ext, scale, f, cropped, true, room) ? ((FREE_BELOW / 2) * scale) / 1000 : 0;
      const e = grown(ext, scale, cropped, room);
      const outside = room ? room(scale).map((v) => (v * scale) / 1000) : [0, 0, 0, 0]; const half = (/** @type {number} */ mm) => (mm * scale) / 2000 + 1e-6;
      const [u, v] = [(e[0] + e[2]) / 2, (e[1] + e[3]) / 2 - shift];
      const holds = u - (ext[0] - outside[0]) <= half(f.w) && ext[2] + outside[2] - u <= half(f.w) && v - (ext[1] - outside[1]) <= half(f.h) && ext[3] + outside[3] - v <= half(f.h);
      return { paper, orientation, scale, margin, fits: holds, focus: [e[0] - margin, e[1] - margin - shift, e[2] + margin, e[3] + margin - shift] };
    }

    // ---- the area shown (P-517) -------------------------------------------------------------------------------------------------
    /** The part of an extent that a crop shows, a side left open where the crop says null; null when nothing is left. */
    function cropped(ext, crop) {
      if (!Array.isArray(crop)) return ext;
      const b = [0, 1, 2, 3].map((i) => (typeof crop[i] === 'number' ? crop[i] : ext[i]));
      return b[2] - b[0] > 0.001 && b[3] - b[1] > 0.001 ? b : null;
    }
    const inside = (b, p) => p[0] >= b[0] - 1e-6 && p[0] <= b[2] + 1e-6 && p[1] >= b[1] - 1e-6 && p[1] <= b[3] + 1e-6;
    /** Whether flat segments come near a box, so that what lies outside a part of a drawing is not drawn at all. */
    function meets(b, segs) {
      if (!b) return true;
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
      for (let i = 0; i + 1 < segs.length; i += 2) { x0 = Math.min(x0, segs[i]); x1 = Math.max(x1, segs[i]); y0 = Math.min(y0, segs[i + 1]); y1 = Math.max(y1, segs[i + 1]); }
      return x0 <= b[2] && x1 >= b[0] && y0 <= b[3] && y1 >= b[1];
    }
    /**
     * Flat segments with those that lie on one line and meet or overlap made one, so that a dashed line keeps its dashes where two
     * faces share an edge. @param {number[]} segs metres, to the millimetre @returns {number[]}
     */
    function joined(segs) {
      const on = new Map();
      for (let i = 0; i + 3 < segs.length; i += 4) {
        const dx = segs[i + 2] - segs[i]; const dy = segs[i + 3] - segs[i + 1]; const len = Math.hypot(dx, dy);
        if (len < 1e-6) continue;
        const turn = dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0) ? -1 : 1; const u = [(turn * dx) / len, (turn * dy) / len];
        const off = u[0] * segs[i + 1] - u[1] * segs[i];
        const key = Math.round(Math.atan2(u[1], u[0]) * 1000) + '|' + Math.round(off * 500);
        const a = u[0] * segs[i] + u[1] * segs[i + 1]; const b = u[0] * segs[i + 2] + u[1] * segs[i + 3];
        const g = on.get(key) || on.set(key, { u, off, runs: [] }).get(key);
        g.runs.push([Math.min(a, b), Math.max(a, b)]);
      }
      const out = [];
      for (const { u, off, runs } of on.values()) {
        runs.sort((a, b) => a[0] - b[0]);
        const list = [];
        for (const r of runs) { const last = list[list.length - 1]; if (last && r[0] <= last[1] + 0.002) last[1] = Math.max(last[1], r[1]); else list.push(r.slice()); }
        for (const [a, b] of list) out.push(u[0] * a - u[1] * off, u[1] * a + u[0] * off, u[0] * b - u[1] * off, u[1] * b + u[0] * off);
      }
      return out;
    }
    /** Draws `fn` within the crop on the paper (a CAD context cuts the lines itself, `ctx.clipped`), with the crop's edge as a thin dash-dot line when `edge`. */
    const clipTo = (ctx, toMm, b, fn, edge) => D.require('platform/turns').whole(clipping(ctx, toMm, b, function* () { fn(); }, edge));
    /** The same with what is drawn as work that rests; a CAD context has it at once. @param {any} ctx @param {any} toMm @param {any} b @param {() => Generator<any, any, any>} work @param {boolean} [edge] @returns {Generator<any, any, any>} */
    function* clipping(ctx, toMm, b, work, edge) {
      if (!b) { yield* work(); return; }
      const a = toMm([b[0], b[3]]); const c = toMm([b[2], b[1]]);
      const n = (v) => Math.round(v * 1000) / 1000;
      if (ctx.clipped) ctx.clipped([a[0], a[1], c[0], c[1]], () => D.require('platform/turns').whole(work()));
      else {
        const id = ctx.uid('crop');
        ctx.raw(`<defs><clipPath id="${id}"><rect x="${n(a[0])}" y="${n(a[1])}" width="${n(c[0] - a[0])}" height="${n(c[1] - a[1])}"/></clipPath></defs><g clip-path="url(#${id})">`);
        yield* work();
        ctx.raw('</g>');
      }
      if (!edge) return;
      ctx.layer = 'CROP';
      ctx.lineWidth = 0.13; ctx.strokeStyle = INK; ctx.setLineDash([4, 1, 0.5, 1]); ctx.strokeRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); ctx.setLineDash([]);
    }

    // ---- the text's height (P-408) ----------------------------------------------------------------------------------------------
    /** How many times larger than usual the drawing's texts are for a chosen height of the capitals (mm). @param {number|undefined} height */
    const textScale = (height) => (Number(height) > 0 ? Number(height) / BODY_CAP : 1);
    /** viz/plan-sheet's help to what draws on the sheet, with the texts' sizes for a chosen height and `k` for what gives them room. */
    function helpOf(h, height) {
      const k = textScale(height);
      return Object.assign({}, h, { k, SIZE: Object.fromEntries(Object.entries(h.SIZE).map(([name, v]) => [name, v * k])) });
    }

    // ---- the measures inside the rooms (P-140) ----------------------------------------------------------------------------------
    /** Shares of a room's depth at which its measures are tried, near its sides first, where its name does not stand. */
    const PLACES = [0.2, 0.8, 0.3, 0.7, 0.12, 0.88, 0.4, 0.6, 0.5];
    /**
     * A room's inside measures: how wide and how deep it is clear between its sides, along its longest side and square to it, each
     * taken where the room is longest and as near a side as may be. Shorter than 0.3 m is not measured.
     * @param {number[]} outline its outline as flat segments (metres) @param {(segs: number[]) => number[][][]} ringsOf
     * @returns {Array<{a: number[], b: number[], length: number}>}
     */
    function roomMeasures(outline, ringsOf, busy = () => false) {
      const rings = hatch.wound(ringsOf(outline || []));
      if (!rings.length) return [];
      let long = null;
      for (const r of rings) for (let i = 0; i < r.length; i++) { const p = r[i]; const q = r[(i + 1) % r.length]; const len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (!long || len > long.len + 1e-6) long = { len, u: [(q[0] - p[0]) / len, (q[1] - p[1]) / len] }; }
      const out = [];
      for (const u of [long.u, [-long.u[1], long.u[0]]]) {
        const n = [-u[1], u[0]]; let lo = Infinity; let hi = -Infinity;
        for (const r of rings) for (const p of r) { const d = p[0] * n[0] + p[1] * n[1]; lo = Math.min(lo, d); hi = Math.max(hi, d); }
        // The longest where nothing else is measured beside it, else the longest.
        let best = null; let free = null; const better = (m, was) => (!was || m.length > was.length + 0.01 ? m : was);
        for (const s of PLACES) {
          const d = lo + s * (hi - lo); const p = [n[0] * d, n[1] * d];
          for (const [from, to] of hatch.along(rings, p, u)) { const m = { length: to - from, a: [p[0] + u[0] * from, p[1] + u[1] * from], b: [p[0] + u[0] * to, p[1] + u[1] * to] }; best = better(m, best); if (!busy(m)) free = better(m, free); }
        }
        if (free && free.length >= 0.3) best = free;
        if (best && best.length >= 0.3) out.push(best);
      }
      return out;
    }

    // ---- texts and leaders (P-408) ----------------------------------------------------------------------------------------------
    /**
     * The drawing's own texts: each from its place to the right, its middle at that height, on a strip of the paper; one that points
     * at something has a leader from its nearest end to an arrowhead there. @param {Array<{text: string, at: number[], to?: number[]}>} notes
     */
    function drawNotes(ctx, toMm, notes, h) {
      ctx.layer = 'NOTES';
      ctx.font = h.font(h.SIZE.body); ctx.setLineDash([]);
      const line = h.SIZE.body * planSheet.PT * 1.25;
      for (const note of notes || []) {
        const rows = String(note.text).split('\n'); const p = toMm(note.at);
        const w = Math.max(...rows.map((r) => ctx.measureText(r).width)); const tall = rows.length * line;
        if (note.to) {
          const q = toMm(note.to); const right = q[0] > p[0] + w / 2;
          const from = [right ? p[0] + w + 0.8 : p[0] - 0.8, p[1]];
          const len = Math.hypot(q[0] - from[0], q[1] - from[1]) || 1; const u = [(q[0] - from[0]) / len, (q[1] - from[1]) / len];
          const head = Math.min(2 * h.k, len / 2);
          ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = INK; ctx.fillStyle = INK;
          ctx.beginPath(); ctx.moveTo(from[0], from[1]); ctx.lineTo(q[0] - u[0] * head, q[1] - u[1] * head); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(q[0], q[1]); ctx.lineTo(q[0] - u[0] * head - u[1] * head * 0.2, q[1] - u[1] * head + u[0] * head * 0.2);
          ctx.lineTo(q[0] - u[0] * head + u[1] * head * 0.2, q[1] - u[1] * head - u[0] * head * 0.2); ctx.closePath(); ctx.fill();
        }
        ctx.fillStyle = PAPER; ctx.fillRect(p[0] - 0.4, p[1] - tall / 2, w + 0.8, tall);
        ctx.fillStyle = INK; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        rows.forEach((r, i) => ctx.fillText(r, p[0], p[1] - tall / 2 + (i + 0.5) * line));
      }
      ctx.textBaseline = 'alphabetic';
    }

    // ---- where the details are taken (P-408) ------------------------------------------------------------------------------------
    /** A dashed frame round each detail's part of the drawing, with its name, scale and sheet (P-909) over its corner. @param {Array<{id: string, crop: number[], scale: number, on?: string}>} details */
    function drawDetails(ctx, toMm, details, ext, h) {
      ctx.layer = 'DETAILS';
      for (const d of details || []) {
        const b = cropped(ext, d.crop);
        if (!b) continue;
        const a = toMm([b[0], b[3]]); const c = toMm([b[2], b[1]]);
        ctx.lineWidth = 0.35; ctx.strokeStyle = INK; ctx.setLineDash([3, 1.2]); ctx.strokeRect(a[0], a[1], c[0] - a[0], c[1] - a[1]); ctx.setLineDash([]);
        const text = `${i18n.t('drawing.detail', { name: d.id })}${d.scale ? ` 1:${d.scale}` : ''}${d.on ? `, ${d.on}` : ''}`;
        ctx.font = h.font(h.SIZE.body, true); ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
        const w = ctx.measureText(text).width; const tall = h.SIZE.body * planSheet.PT * 1.2;
        ctx.fillStyle = PAPER; ctx.fillRect(a[0], a[1] - tall - 0.4, w + 0.8, tall);
        ctx.fillStyle = INK; ctx.fillText(text, a[0] + 0.4, a[1] - 0.4);
      }
      ctx.textBaseline = 'alphabetic';
    }

    return { SCALES, DETAIL_SCALES, PAPERS, MARGIN, FREE_BELOW, FREE_SIDES, BODY_CAP, frameOf, marginOf, layoutOf, cropped, inside, meets, joined, clipTo, clipping, textScale, helpOf, roomMeasures, drawNotes, drawDetails };
  });
})();

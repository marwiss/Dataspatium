// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a drawing's marks say of the other sheets (P-909): the number of the sheet where a section, a detail or an elevation is drawn,
 * the elevations' marks on a plan, and in a room the mark of its walls drawn from inside (P-1007). A mark whose drawing is on the same sheet has no number.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sheet-marks', ['ui/i18n', 'viz/sheet-room'], (i18n, roomFor) => {
    /** Where along its side an elevation's mark may stand, as shares of it. */
    const PLACES = [0.25, 0.75, 0.38, 0.62, 0.12, 0.88];
    /** The millimetres an elevation's mark takes outside what stands on its side. */
    const TALL = 8;
    const INK = '#000000';

    /** Drawings that are marked alike as one, with the numbers of all their sheets but `own`. @param {any[]} list @param {(d: any) => string} key @returns {Array<{d: any, sheets: number[]}>} */
    function together(list, key) {
      const out = new Map();
      for (const d of list) {
        const k = key(d); if (!out.has(k)) out.set(k, { d, sheets: [] });
        const at = out.get(k); if (d.sheetNo && !at.sheets.includes(d.sheetNo)) at.sheets.push(d.sheetNo);
      }
      return Array.from(out.values());
    }
    /** "blad 3" or "blad 3, 7"; '' when all is on the sheet itself. @param {number[]} [sheets] @param {number} [own] */
    function text(sheets, own) {
      const others = (sheets || []).filter((n) => n !== own);
      return others.length ? i18n.t('drawing.mark.sheet', { n: others.join(', ') }) : '';
    }
    /** What a mark says. @param {{name: string, sheets: number[]}} v @param {number} [own] */
    const wordsOf = (v, own) => [v.name, text(v.sheets, own)].filter(Boolean).join(', ');
    /**
     * Where the elevations' marks stand: outside what stands on their sides, clear of the sections' letters along the side, or outside
     * those too on a side too short for both.
     * @param {Array<{side: string, look?: number[], name: string, sheets: number[]}>} views the side each stands on and the way it looks, slanting when the building stands askew
     * @param {{ext: number[], scale: number, margin: number, off: (side: string) => number, taken: (side: string) => number[], own?: number, k?: number, crossed?: (side: string) => number}} o
     *   crossed the millimetres the sections' marks reach on a side, ext the plan's extent and margin the metres around it, off the millimetres that measures and axes take on a side, taken where the sections cross
     * @returns {Array<{view: any, words: string, along: number, off: number}>} along in metres, off in millimetres
     */
    function placesOf(views, o) {
      const f = 1000 / o.scale; const k = Math.max(1, o.k || 1);
      const put = [];
      for (const v of views) {
        const flat = v.side === '-y' || v.side === '+y'; const [lo, hi] = flat ? [o.ext[0], o.ext[2]] : [o.ext[1], o.ext[3]]; const words = wordsOf(v, o.own);
        // Half the words, about 1.4 mm a letter, and the room that a section's letter and its sheet's number take beside its line.
        const need = 0.7 * words.length * k + 12; const taken = o.taken(v.side);
        const beside = put.filter((x) => x.view.side === v.side);
        const clear = (share) => Math.min(...taken.map((x) => Math.abs(lo + share * (hi - lo) - x) * f), Infinity);
        const apart = (share) => beside.every((x) => Math.abs(lo + share * (hi - lo) - x.along) * f >= 0.7 * (words.length + x.words.length) * k + 3);
        const free = PLACES.find((x) => clear(x) >= need && apart(x)); const at = free === undefined ? 0.5 : free;
        // The sections' marks stand at 0.7 of the margin, with what they say up to 12 mm further out.
        // Two of the same side (P-948, one of them turned) stand beside each other, or the next outside the last.
        const out = free === undefined ? Math.max(o.off(v.side), beside.length && taken.length === 0 ? 0 : Math.max(0.7 * o.margin * f + 12, o.crossed ? o.crossed(v.side) : 0), ...beside.map((x) => x.off + TALL * k)) : o.off(v.side);
        put.push({ view: v, words, along: lo + at * (hi - lo), off: out });
      }
      return put;
    }
    /**
     * The elevations' marks on a plan: an arrow towards the side that is seen, with the elevation's name and its sheet's number.
     * @param {any} ctx @param {(p: number[]) => number[]} toMm @param {ReturnType<typeof placesOf>} places @param {number[]} ext the plan's extent @param {number} k the texts' size
     * @param {any} h viz/plan-sheet's helpers
     */
    function drawElevations(ctx, toMm, places, ext, k, h) {
      ctx.layer = 'ELEVATIONS';
      for (const { view: v, words, along, off } of places) {
        const flat = v.side === '-y' || v.side === '+y';
        const p = toMm(flat ? [along, v.side === '-y' ? ext[1] : ext[3]] : [v.side === '-x' ? ext[0] : ext[2], along]);
        // Outwards on the sheet, whose y goes down.
        const n = v.side === '-y' ? [0, 1] : v.side === '+y' ? [0, -1] : v.side === '-x' ? [-1, 0] : [1, 0];
        const tip = [p[0] + n[0] * (off + 1.5), p[1] + n[1] * (off + 1.5)];
        const m = v.look ? [-v.look[0], v.look[1]] : n; const back = [tip[0] + n[0] * 2.4, tip[1] + n[1] * 2.4];
        ctx.fillStyle = INK; ctx.beginPath(); ctx.moveTo(tip[0], tip[1]); for (const w of [1.6, -1.6]) ctx.lineTo(tip[0] + m[0] * 2.4 - m[1] * w, tip[1] + m[1] * 2.4 + m[0] * w); ctx.closePath(); ctx.fill();
        ctx.save(); ctx.translate(back[0] + n[0] * 2 * Math.max(1, k), back[1] + n[1] * 2 * Math.max(1, k)); if (!flat) ctx.rotate(-Math.PI / 2);
        ctx.font = h.font(h.SIZE.small, true); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(words, 0, 0);
        ctx.restore();
      }
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
    /** The radius of a room's mark and how far its arrows reach (mm). */
    const RING = 1.7; const REACH = 3.6;
    /**
     * Where the rooms' marks stand: one in each room with walls drawn from inside, with an arrow towards each of them, under the room's name or where it is free.
     * @param {Array<{at: number[], look: number[], sheets: number[]}>} walls at a place in the room before the wall
     * @param {any[]} rooms viz/model-sheets', with at, inside(p) and the room its name takes (mm: left, up, right, down)
     * @param {{scale: number, k: number, own?: number, lines: number[], taken: number[][]}} o lines and taken on the paper (viz/sheet-room)
     * @returns {Array<{at: number[], looks: number[][], words: string, size: number[]}>} at in metres, size on the paper
     */
    function roomsOf(walls, rooms, o) {
      const out = []; const f = 1000 / o.scale; const k = Math.max(1, o.k); const taken = o.taken.slice();
      for (const r of rooms) {
        const own = walls.filter((w) => r.inside(w.at)); if (!own.length || !r.at) continue;
        const words = text([...new Set(own.flatMap((w) => w.sheets))].sort((a, b) => a - b), o.own); const wide = roomFor.sizeOf(words, k)[0];
        const size = [2 * REACH * k + (words ? wide : 0), 2 * REACH * k]; const c = [r.at[0] * f, -r.at[1] * f]; const [left, up, right, down] = r.name;
        const steps = [1, 5, 10, 16].flatMap((d) => [[0, down + d + size[1] / 2], [0, -up - d - size[1] / 2], [right + d + size[0] / 2, 0], [-left - d - size[0] / 2, 0]]);
        const places = steps.map((s) => [c[0] + s[0], c[1] + s[1]]).filter((p) => r.inside([p[0] / f, -p[1] / f]));
        const at = roomFor.first(places.length ? places : [[c[0], c[1] + down + size[1] / 2]], size, o.lines, taken); taken.push(roomFor.around(at, size));
        const looks = []; for (const w of own) if (!looks.some((v) => Math.hypot(v[0] - w.look[0], v[1] - w.look[1]) < 0.05)) looks.push(w.look);
        out.push({ at: [at[0] / f, -at[1] / f], looks, words, size });
      }
      return out;
    }
    /** @param {any} ctx @param {(p: number[]) => number[]} toMm @param {ReturnType<typeof roomsOf>} marks @param {number} k @param {any} h viz/plan-sheet's helpers */
    function drawRooms(ctx, toMm, marks, k, h) {
      ctx.layer = 'ELEVATIONS'; ctx.setLineDash([]); ctx.lineWidth = h.LINE_THIN; ctx.strokeStyle = INK; const s = Math.max(1, k);
      for (const m of marks) {
        const p = toMm(m.at); const c = [p[0] - m.size[0] / 2 + REACH * s, p[1]];
        ctx.beginPath(); for (let i = 0; i <= 24; i++) { const a = (i * Math.PI) / 12; const q = [c[0] + RING * s * Math.cos(a), c[1] + RING * s * Math.sin(a)]; if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); } ctx.closePath(); ctx.stroke();
        ctx.fillStyle = INK;
        for (const look of m.looks) { const n = [look[0], -look[1]]; const at = (a, b) => [c[0] + (n[0] * a - n[1] * b) * s, c[1] + (n[1] * a + n[0] * b) * s]; const [tip, l, r] = [at(REACH - 0.2, 0), at(RING, 1), at(RING, -1)]; ctx.beginPath(); ctx.moveTo(tip[0], tip[1]); ctx.lineTo(l[0], l[1]); ctx.lineTo(r[0], r[1]); ctx.closePath(); ctx.fill(); }
        if (m.words) { ctx.font = h.font(h.SIZE.small); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(m.words, c[0] + REACH * s + 0.3, c[1]); }
      }
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }
    return { TALL, together, roomsOf, drawRooms, text, placesOf, drawElevations };
  });
})();

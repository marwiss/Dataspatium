// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Placing a detailed plan's designations all or none (B-85, B-85.1), in screen pixels, for any map library. A detailed plan is
 * legally binding, so either every designation in view is shown or none: each block (data/plan-geometry labelBlocks) is tried
 * inside its area at the area's pole, then a little off the pole along the area; a block that does not fit is moved out a short way
 * with a leader line to its area, as on a paper plan map, where it covers no other block if there is room; some overlap between blocks is tolerated (`tol`, a share of the
 * smaller block), since A− under the map makes them smaller when they crowd (B-97). When any block finds no place within `maxDist` pixels, none is shown and the map says *Zooma in för att se
 * planens beteckningar*. A comprehensive plan's labels are not placed here (FU-3235: each is shown where it fits).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-labels', ['data/plan-geometry', 'viz/plan-symbols'], (pg, symbols) => {
    const DIRS = [45, 135, 315, 225, 90, 270, 0, 180].map((d) => (d * Math.PI) / 180);
    /** The share of the smaller of two labels that may lie under the other (B-97). */
    const TOL = 0.35;
    /** The shortest leader line, in CSS px from the area's pole to the box. */
    const LEADER_MIN = 14;

    /** Whether segment a–b crosses the open box. */
    function segmentHitsBox(ax, ay, bx, by, x0, y0, x1, y1) {
      if (Math.max(ax, bx) <= x0 || Math.min(ax, bx) >= x1 || Math.max(ay, by) <= y0 || Math.min(ay, by) >= y1) return false;
      let t0 = 0; let t1 = 1; const dx = bx - ax; const dy = by - ay;
      const clip = (p, q) => { if (p === 0) return q > 0; const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } return true; };
      if (!clip(-dx, ax - x0) || !clip(dx, x1 - ax) || !clip(-dy, ay - y0) || !clip(dy, y1 - ay)) return false;
      return t1 - t0 > 1e-6;
    }
    /** Whether a box lies inside a polygon (pixel rings): its centre inside, and no edge of the polygon through it. */
    function boxInside(b, rings) {
      if (!pg.inPolygon((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, rings)) return false;
      for (const r of rings) for (let i = 0; i < r.length - 1; i++) if (segmentHitsBox(r[i][0], r[i][1], r[i + 1][0], r[i + 1][1], b.x0, b.y0, b.x1, b.y1)) return false;
      return true;
    }
    /** Clip a pixel ring to the viewport (Sutherland–Hodgman); null when nothing is left. */
    function clipRing(ring, w, h) {
      let pts = ring.slice(0, -1);
      const edges = [[(p) => p[0] >= 0, (a, b) => { const t = (0 - a[0]) / (b[0] - a[0]); return [0, a[1] + t * (b[1] - a[1])]; }],
        [(p) => p[0] <= w, (a, b) => { const t = (w - a[0]) / (b[0] - a[0]); return [w, a[1] + t * (b[1] - a[1])]; }],
        [(p) => p[1] >= 0, (a, b) => { const t = (0 - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), 0]; }],
        [(p) => p[1] <= h, (a, b) => { const t = (h - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), h]; }]];
      for (const [inside, cut] of edges) {
        const out = [];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[(i + pts.length - 1) % pts.length]; const b = pts[i];
          if (inside(b)) { if (!inside(a)) out.push(cut(a, b)); out.push(b); } else if (inside(a)) out.push(cut(a, b));
        }
        pts = out;
        if (!pts.length) return null;
      }
      pts.push(pts[0]);
      return pts;
    }
    /**
     * Place every block, or none.
     * @param {Array<{id: string, block: any, px: number[][][], anchor: number[], area: number}>} cands blocks with their area's rings
     *   and pole in screen pixels
     * @param {{w: number, h: number}} view the map's size in CSS pixels
     * @param {{tol?: number, maxDist?: number, maxFill?: number, pad?: number, maxLeaderShare?: number, minArea?: number}} [opt] minArea: an
     *   area smaller than this on screen (px²) cannot be pointed at, so its designation cannot be read
     * @returns {{ok: boolean, reason?: string, placed: any[], inside: number, leaders: number}}
     */
    function place(cands, view, opt = {}) {
      // B-97: shown a step further out than before (tol 0.1, maxDist 60, maxFill 0.45, maxLeaderShare 0.5, minArea 36), overlapping
      // a little, since the user sizes them with A− and A+; a map zoomed far out still shows none. F163 b: a step further again
      // (from tol 0.3, maxDist 90, maxFill 0.7, maxLeaderShare 0.65, minArea 20).
      const tol = opt.tol ?? TOL; const maxDist = opt.maxDist ?? 110; const maxFill = opt.maxFill ?? 0.8; const pad = opt.pad ?? 1;
      const maxLeaderShare = opt.maxLeaderShare ?? 0.7; const minArea = opt.minArea ?? 16;
      const items = cands.map((c) => { const l = symbols.layout(c.block); return Object.assign({ w: l.w + 2 * pad, h: l.h + 2 * pad }, c); });
      // Blocks that together would cover more than maxFill of the map cannot all be read.
      const fill = items.reduce((s, c) => s + c.w * c.h, 0);
      if (fill > maxFill * view.w * view.h) return { ok: false, reason: 'dense', placed: [], inside: 0, leaders: 0 };
      if (items.some((c) => c.area < minArea)) return { ok: false, reason: 'small', placed: [], inside: 0, leaders: 0 };
      const CELL = 64; const grid = new Map(); const placed = [];
      const cells = (b, fn) => { for (let gx = Math.floor(b.x0 / CELL); gx <= Math.floor(b.x1 / CELL); gx++) for (let gy = Math.floor(b.y0 / CELL); gy <= Math.floor(b.y1 / CELL); gy++) fn(gx + ':' + gy); };
      // `t` is the overlap allowed; a block in a box on a leader line covers what lies under it, so nothing may lie under it (or it
      // under another) unless no clear place is found.
      const free = (b, t = tol, boxes = 0) => {
        if (b.x0 < 0 || b.y0 < 0 || b.x1 > view.w || b.y1 > view.h) return false;
        const area = (b.x1 - b.x0) * (b.y1 - b.y0);
        let ok = true; const seen = new Set();
        cells(b, (k) => {
          if (!ok) return;
          for (const q of grid.get(k) || []) {
            if (seen.has(q)) continue; seen.add(q);
            const ix = Math.min(b.x1, q.x1) - Math.max(b.x0, q.x0); const iy = Math.min(b.y1, q.y1) - Math.max(b.y0, q.y0);
            if (ix > 0 && iy > 0 && ix * iy > (q.leader ? boxes : t) * Math.min(area, (q.x1 - q.x0) * (q.y1 - q.y0))) { ok = false; return; }
          }
        });
        return ok;
      };
      /** Whether a leader line from a to b crosses a placed block. */
      const crosses = (a, b) => placed.some((q) => segmentHitsBox(a[0], a[1], b[0], b[1], q.x0, q.y0, q.x1, q.y1));
      const put = (c, b, leader) => { const r = Object.assign({ c, leader }, b); placed.push(r); cells(b, (k) => { if (!grid.has(k)) grid.set(k, []); grid.get(k).push(r); }); };
      const boxAt = (c, x, y) => ({ x0: x - c.w / 2, y0: y - c.h / 2, x1: x + c.w / 2, y1: y + c.h / 2 });
      // 1. Inside, at the pole, the larger areas first.
      items.sort((a, b) => b.area - a.area);
      const rest = [];
      for (const c of items) { const b = boxAt(c, c.anchor[0], c.anchor[1]); if (boxInside(b, c.px) && free(b)) put(c, b, null); else rest.push(c); }
      let inside = placed.length;
      // 2. A little off the pole but still inside (a narrow strip along its length), else moved out with a leader line, the smallest
      // first, at growing distances in eight directions.
      rest.sort((a, b) => a.area - b.area);
      for (const c of rest) {
        let done = false;
        for (const f of [0.5, 1, 1.5]) {
          if (done) break;
          for (const a of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
            const b = boxAt(c, c.anchor[0] + Math.cos(a) * c.w * f, c.anchor[1] + Math.sin(a) * c.h * f);
            if (boxInside(b, c.px) && free(b)) { put(c, b, null); inside++; done = true; break; }
          }
        }
        // Out of the area the block stands in a box (viz/plan-symbols drawBlock framed) with room around it, and its leader line is
        // long enough to be seen (LEADER_MIN), so that it is read as pointing at its area, not as lying in the one beneath it.
        const boxed = { w: c.w + 2 * symbols.FRAME_PAD, h: c.h + 2 * symbols.FRAME_PAD };
        // First a clear place: over no other block and with a line that crosses none, however far within maxDist; only then the
        // overlap allowed between blocks, and last also over another box.
        for (const [t, boxes, clear] of [[0, 0, true], [tol, 0, false], [tol, tol, false]]) {
          for (let r = LEADER_MIN; !done && r <= Math.max(maxDist, LEADER_MIN); r += 8) {
            for (const a of DIRS) {
              const ux = Math.cos(a); const uy = -Math.sin(a);
              // The box's nearest corner or side r from the pole, also on a diagonal, so that the leader line is at least r long.
              const sx = Math.abs(ux) < 1e-9 ? 0 : Math.sign(ux); const sy = Math.abs(uy) < 1e-9 ? 0 : Math.sign(uy);
              const b = boxAt(boxed, c.anchor[0] + ux * r + sx * boxed.w / 2, c.anchor[1] + uy * r + sy * boxed.h / 2);
              if (!free(b, t, boxes)) continue;
              const nx = Math.max(b.x0, Math.min(c.anchor[0], b.x1)); const ny = Math.max(b.y0, Math.min(c.anchor[1], b.y1));
              if (clear && crosses(c.anchor, [nx, ny])) continue;
              put(c, b, [[c.anchor[0], c.anchor[1]], [nx, ny]]);
              done = true; break;
            }
          }
          if (done) break;
        }
        if (!done) return { ok: false, reason: 'room', placed: [], inside, leaders: placed.length - inside };
      }
      // A map where most blocks hang on leader lines is not readable either (B-85.1's middle way); a single block may.
      const leaders = placed.length - inside;
      if (placed.length > 1 && leaders > maxLeaderShare * placed.length) return { ok: false, reason: 'leaders', placed: [], inside, leaders };
      return { ok: true, placed, inside, leaders };
    }
    /**
     * The candidates in view: blocks whose area meets the map, with rings in pixels (`toPx` maps a map coordinate to CSS pixels);
     * an area whose pole is out of view gets the pole of its visible part.
     * @param {any[]} blocks @param {(c: number[]) => number[]} toPx @param {{w: number, h: number}} view
     */
    function candidates(blocks, toPx, view) {
      const out = [];
      for (const b of blocks) {
        const px = b.rings.map((r) => r.map(toPx));
        let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
        for (const p of px[0]) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
        if (x1 < 0 || y1 < 0 || x0 > view.w || y0 > view.h) continue;
        let anchor = toPx(b.anchor);
        if (anchor[0] < 0 || anchor[1] < 0 || anchor[0] > view.w || anchor[1] > view.h) {
          const clipped = clipRing(px[0], view.w, view.h);
          if (!clipped || clipped.length < 4 || Math.abs(pg.ringArea(clipped)) < 4) continue;
          anchor = pg.pole([clipped], 1);
        }
        out.push({ id: b.id, ids: b.ids, block: b.block, px, anchor, area: Math.abs(pg.ringArea(px[0])) });
      }
      return out;
    }
    /**
     * The placing as the source of a function of the symbols (viz/plan-symbols standalone), for a page of its own: the same rule there as
     * here, every designation in view or none. @returns {string}
     */
    function standalone() {
      const own = (name, fn) => `const ${name} = ${fn.toString()};`;
      return `((symbols) => {
const pg = (() => {
${['inRing', 'inPolygon', 'ringArea', 'distance', 'pole'].map((n) => own(n, pg[n])).join('\n')}
return { inPolygon, ringArea, pole };
})();
const DIRS = ${JSON.stringify(DIRS)}; const TOL = ${TOL}; const LEADER_MIN = ${LEADER_MIN};
${[['segmentHitsBox', segmentHitsBox], ['boxInside', boxInside], ['clipRing', clipRing], ['place', place], ['candidates', candidates]].map(([n, fn]) => own(n, fn)).join('\n')}
return { place, candidates };
})`;
    }
    return { standalone, TOL, place, candidates, boxInside, clipRing, segmentHitsBox };
  });
})();

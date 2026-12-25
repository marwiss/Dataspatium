// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A grid's axes dragged with the mouse in plan (P-69): with Rutnät's Ändra ett rutnät in use, a press on an axis takes its grid when
 * none is taken, and the drag moves the axis: a straight one at right angles to itself, since a move along it changes nothing where
 * it crosses the others, and a circle with the pointer. The move is what the fields X and Y of its row hold, so that the two are one and
 * the same thing, and Verkställ makes the one edit_grid. The pointer is snapped as the tools snap; an axis brought back to within
 * a millimetre of where it was has not moved. A press let go where it was is a click, which Rutnät takes as before. Pure but for the
 * view asked: the tools (ui/bearbeta/model-tools) give the state and draw.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/grid-drag', [], () => {
    const mm = (v) => Math.round(v * 1000) / 1000 || 0;

    /**
     * The move of an axis dragged from one point to another, in the storey's plane.
     * @param {{pts: number[][], arc?: any, dx?: number, dy?: number}} row the axis @param {number[]} from where it was pressed
     * @param {number[]} to @param {number[]} [had] its move before the drag @returns {number[]} [dx, dy] in metres
     */
    function moveOf(row, from, to, had = [0, 0]) {
      let d = [to[0] - from[0], to[1] - from[1]];
      if (!row.arc) {
        const a = row.pts[0]; const b = row.pts[row.pts.length - 1];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l) { const n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; const k = d[0] * n[0] + d[1] * n[1]; d = [n[0] * k, n[1] * k]; }
      }
      return [mm(had[0] + d[0]), mm(had[1] + d[1])];
    }
    /** The distance from a point to an axis's lines where its move has taken them. @param {any} row @param {number[]} q */
    function distance(row, q) {
      const p = [q[0] - (row.dx || 0), q[1] - (row.dy || 0)];
      let best = Infinity;
      for (let i = 0; i + 1 < row.pts.length; i++) {
        const a = row.pts[i]; const b = row.pts[i + 1]; const vx = b[0] - a[0]; const vy = b[1] - a[1]; const l2 = vx * vx + vy * vy;
        const k = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / l2)) : 0;
        best = Math.min(best, Math.hypot(p[0] - a[0] - k * vx, p[1] - a[1] - k * vy));
      }
      return best;
    }
    /** The axis of a grid being changed nearest a point, within a reach; those of the model only, and none removed. @param {any[]} rows @param {number[]} q @param {number} reach */
    function rowAt(rows, q, reach) {
      let best = null; let least = reach;
      for (const row of rows) { if (row.added || row.remove) continue; const d = distance(row, q); if (d <= least) { least = d; best = row; } }
      return best;
    }

    /**
     * @param {{rows: () => any[]|null, take: (x: number, y: number) => void, free: (x: number, y: number) => {at: number[], reach: number}|null,
     *   point: (x: number, y: number, ev: any) => number[]|null, moved: () => void, done: () => void, click: (x: number, y: number, ev: any) => void}} o
     *   rows: the axes of the grid being changed; take: the grid at a point of the view taken; free: the point of the storey's plane
     *   unsnapped and how far from it an axis may be; point: the point snapped; moved: drawn again; done: the panel drawn again; click: a press let go where it was
     */
    function create(o) {
      /** @type {{row: any, from: number[], had: number[]}|null} */ let on = null; let taken = false;
      return {
        press(x, y) {
          const q = o.free(x, y);
          if (!q) return false;
          taken = !o.rows();
          if (taken) o.take(x, y);
          const rows = o.rows();
          const row = rows ? rowAt(rows, q.at, q.reach) : null;
          on = row ? { row, from: q.at, had: [row.dx || 0, row.dy || 0] } : null;
          return !!on;
        },
        dragging: () => !!on,
        move(x, y, ev) {
          const q = on ? o.point(x, y, ev) : null;
          if (!on || !q) return;
          const d = moveOf(on.row, on.from, q, on.had);
          on.row.dx = d[0]; on.row.dy = d[1];
          o.moved();
        },
        release(x, y, ev, moved) {
          if (!on) return;
          if (moved) this.move(x, y, ev);
          on = null;
          if (moved) o.done(); else if (!taken) o.click(x, y, ev);
        },
        /** Esc: the axis back where the drag took it. @returns {boolean} whether one was dragged */
        cancel() {
          if (!on) return false;
          on.row.dx = on.had[0]; on.row.dy = on.had[1]; on = null;
          o.moved(); o.done();
          return true;
        },
      };
    }
    return { create, moveOf, rowAt, distance };
  });
})();

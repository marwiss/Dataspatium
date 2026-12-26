// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What scale a drawing seems to be in, by what everybody knows the size of (P-2999): a photo has no scale of its own, and a page may not say
 * its. The arcs of the doors are about as wide as a door, and the distance most of the double lines have is a wall's. That gives a suggestion
 * the person accepts or not, a check of a scale from elsewhere ("the doors become 0.8 m wide") and a warning when a scale makes the
 * drawing something no building is. Nothing is ever changed by it.
 *
 * `dataspatiumDrawingScale` is a standalone function without outer references, run in a worker of its own (`factsOf`).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumDrawingScale() {
    'use strict';
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    /** The value most of the weight lies around, within a share of it, and how much that is of it all. @param {Array<[number, number]>} list value and weight */
    function common(list, near) {
      const all = list.slice().sort((a, b) => a[0] - b[0]); let best = null; let total = 0; let from = 0; let sum = 0; let n = 0;
      for (const x of all) total += x[1];
      for (let to = 0; to < all.length; to++) {
        sum += all[to][1]; n++; while (all[from][0] < all[to][0] * (1 - near)) { sum -= all[from][1]; n--; from++; }
        if (!best || sum > best.sum) best = { sum, n, from, to };
      }
      if (!best) return null; let mean = 0; for (let i = best.from; i <= best.to; i++) mean += all[i][0] * all[i][1];
      return { value: mean / best.sum, n: best.n, share: best.sum / total };
    }
    /**
     * @param {{arcs: number[][], lines: number[][]}} o in the drawing's own units: arcs as [centre x, y, radius, sweep, first x, y, last x, y, found by its leaf], lines as [x, y, x, y]
     * @returns {{doors: number, radius: number|null, wall: number|null, size: number[]}} size: how far the lines reach
     */
    function facts(o) {
      const box = [Infinity, Infinity, -Infinity, -Infinity]; const lines = o.lines.map((l) => ({ a: [l[0], l[1]], b: [l[2], l[3]], l: Math.hypot(l[2] - l[0], l[3] - l[1]) })).filter((x) => x.l > 0).sort((x, y) => y.l - x.l);
      for (const x of lines.slice(0, 400)) for (const p of [x.a, x.b]) { box[0] = Math.min(box[0], p[0]); box[1] = Math.min(box[1], p[1]); box[2] = Math.max(box[2], p[0]); box[3] = Math.max(box[3], p[1]); }
      const size = lines.length ? [box[2] - box[0], box[3] - box[1]] : [0, 0]; const long = Math.max(...size);
      // A door's arc is about a quarter of a circle and has its leaf drawn from the hinge to one end; the bow of a basin has none.
      const cell = Math.max(1e-9, long / 200); const ends = new Map(); const key = (p) => Math.floor(p[0] / cell) + ',' + Math.floor(p[1] / cell);
      lines.forEach((x, i) => { for (const p of [x.a, x.b]) { const k = key(p); if (ends.has(k)) ends.get(k).push(i); else ends.set(k, [i]); } });
      const near = (p, r) => { const out = new Set(); const n = Math.min(3, Math.ceil(r / cell)); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const k of ends.get(key([p[0] + i * cell, p[1] + j * cell])) || []) out.add(k); return out; };
      const leafed = (c, r, tips) => { const reach = 0.15 * r; for (const i of near(c, reach)) { const x = lines[i]; if (tips.some((t) => (dist(x.a, c) <= reach && dist(x.b, t) <= reach) || (dist(x.b, c) <= reach && dist(x.a, t) <= reach))) return true; } return false; };
      const quarter = o.arcs.filter((x) => x[2] > 0 && x[3] > 1.2 && x[3] < 1.95); const sure = quarter.filter((x) => x[8]);
      const doors = sure.length ? quarter.filter((x) => x[8] || sure.some((y) => Math.abs(x[2] / y[2] - 1) < 0.12)) : quarter.filter((x) => leafed([x[0], x[1]], x[2], [[x[4], x[5]], [x[6], x[7]]]));
      const width = common(doors.map((x) => /** @type {[number, number]} */ ([x[2], x[2]])), 0.2);
      // The distance between two lines along each other that the most length has: only between lines much longer than they lie apart.
      const pairs = /** @type {Array<[number, number]>} */ ([]); const some = lines.filter((x) => x.l > 0.02 * long).slice(0, 2500); const most = long / 25;
      for (let i = 0; i < some.length; i++) {
        const x = some[i]; const u = [(x.b[0] - x.a[0]) / x.l, (x.b[1] - x.a[1]) / x.l]; let best = null;
        for (let j = 0; j < some.length; j++) {
          if (j === i) continue; const y = some[j]; if (Math.abs(u[0] * (y.b[1] - y.a[1]) - u[1] * (y.b[0] - y.a[0])) > 0.03 * y.l) continue;
          const p = [y.a, y.b].map((q) => [(q[0] - x.a[0]) * u[0] + (q[1] - x.a[1]) * u[1], u[0] * (q[1] - x.a[1]) - u[1] * (q[0] - x.a[0])]);
          const t = Math.abs(p[0][1] + p[1][1]) / 2; if (t > most || t < 0.0005 * long) continue; const along = Math.min(x.l, Math.max(p[0][0], p[1][0])) - Math.max(0, Math.min(p[0][0], p[1][0]));
          if (along < 4 * t || (best && t >= best[0])) continue; best = [t, along];
        }
        if (best) pairs.push(/** @type {[number, number]} */ (best));
      }
      const wall = common(pairs, 0.25);
      return { doors: width ? width.n : 0, radius: width ? width.value : null, wall: wall && wall.n >= 4 && wall.share >= 0.25 ? wall.value : null, size };
    }
    return { facts };
  }

  D.define('data/drawing-scale', [], () => {
    /** What a door's leaf and an inner wall usually measure, in metres, and between what a building's are. */
    const DOOR = 0.85; const WALL = 0.1; const DOORS = [0.55, 1.35]; const WALLS = [0.04, 0.6];
    /** How large one storey of a building is at most, and at least when nothing else says. */
    const LARGE = 250; const SMALL = 2;
    /** As few doors as say something. */
    const FEW = 2;

    /** A drawing's items as `facts` takes them, the longest lines first in number. @param {any} drawing */
    function handed(drawing) {
      const arcs = []; const lines = []; const ends = (p) => [p[0][0], p[0][1], p[p.length - 1][0], p[p.length - 1][1]];
      for (const it of drawing.items || []) {
        if (it.kind === 'arc' && it.pts && it.pts.length > 1) arcs.push([it.c[0], it.c[1], it.r, it.sweep, ...ends(it.pts), it.swing ? 1 : 0]);
        else if (it.kind === 'path' && it.pts) { for (let i = 1; i < it.pts.length && lines.length < 200000; i++) lines.push([...it.pts[i - 1], ...it.pts[i]]); if (it.closed && it.pts.length > 2) lines.push([...it.pts[it.pts.length - 1], ...it.pts[0]]); }
      }
      return { arcs: arcs.slice(0, 20000), lines };
    }
    /** What a drawing says of its size, found in a worker. @param {any} drawing data/pdf-lines' or data/scan-lines' @returns {Promise<{doors: number, radius: number|null, wall: number|null, size: number[]}>} */
    function factsOf(drawing) {
      return new Promise((resolve, reject) => {
        const source = dataspatiumDrawingScale.toString() + '\nself.onmessage = function (ev) { try { self.postMessage({ ok: true, result: dataspatiumDrawingScale().facts(ev.data) }); } catch (err) { self.postMessage({ ok: false, error: String((err && err.message) || err) }); } };';
        const worker = D.workers.create({ namespace: 'drawing-scale', source, name: 'drawing-scale', net: 'none' }); const end = (fn, value) => { worker.terminate(); fn(value); };
        worker.onmessage = (ev) => { const m = ev.data; if (!m || m.ok === undefined) return; if (m.ok) end(resolve, m.result); else end(reject, new Error(m.error)); };
        worker.onerror = (ev) => end(reject, new Error(String((ev && ev.message) || 'worker')));
        worker.postMessage(handed(drawing));
      });
    }
    /**
     * The metres a unit of the drawing seems to be, and what says so: the doors where there are any, else the walls, which is a poorer guess.
     * @param {any} facts @returns {{factor: number, by: 'doors'|'walls', doors: number}|null}
     */
    function suggest(facts) {
      if (!facts) return null;
      if (facts.radius && facts.doors >= FEW) return { factor: DOOR / facts.radius, by: 'doors', doors: facts.doors };
      return facts.wall ? { factor: WALL / facts.wall, by: 'walls', doors: 0 } : null;
    }
    /**
     * What the drawing becomes in a scale: how wide its doors are, how thick its walls and how long it all is, and whether that is too large
     * or too small for a building. @param {any} facts @param {number} factor metres per unit
     * @returns {{door: number|null, wall: number|null, long: number, odd: 'large'|'small'|null}}
     */
    function seen(facts, factor) {
      const door = facts.radius && facts.doors >= FEW ? facts.radius * factor : null; const wall = facts.wall ? facts.wall * factor : null; const long = Math.max(...facts.size) * factor;
      const side = (v, range) => (v > range[1] ? 'large' : v < range[0] ? 'small' : null);
      return { door, wall, long, odd: door ? side(door, DOORS) : side(long, [SMALL, LARGE]) || (wall ? side(wall, WALLS) : null) };
    }
    return { factsOf, handed, suggest, seen, DOOR, kernel: dataspatiumDrawingScale };
  });
})();

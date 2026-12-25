// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The houses of one model (P-2769): its parts in groups that stand apart above the ground, so that each house can be measured by itself
 * (data/plan-check buildingOf) and held against the others. The parts are drawn from above on a grid; those that meet there belong together.
 * - What lies in the ground joins nothing: a garage or a plate under two houses leaves them two.
 * - A roof joins the houses only when it covers a good share of each (COVERS): two eaves that meet leave them two.
 * - A group is a house when it has a wall, is HIGH tall and WIDE wide; a fence, a post or a tree is none. What stands within a house's
 *   outer lines belongs to it.
 * Houses built against each other, or closer than the grid tells apart, are one. Where one house may be several it is told (`may`): when the ground
 * is not known and there are more of them a storey up ('below': a garage may join them), and when a finer grid has more of them, or cannot be had ('close').
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/house-parts', [], () => {
    /** The grid's cell in metres, at most CELLS of them; over COARSE the houses cannot be told apart. */
    const CELL = 0.25; const CELLS = 1e6; const COARSE = 1;
    /** The finer grid that tells whether houses counted as one stand close, and the coarsest it may be to tell it. */
    const FINE = 0.05; const FINE_CELLS = 4e6; const FINE_MOST = CELL / 2;
    /** A storey over the lowest wall's foot, where a garage under the houses is left behind. */
    const STOREY = 3.2;
    /** Metres over the ground up to which a part's top is still in the ground. */
    const PLATE = 0.3;
    const HIGH = 2; const WIDE = 2; const COVERS = 0.25;
    const WALL = /^IfcWall|^IfcCurtainWall/;

    /**
     * @param {Array<{tris: number[], roof: boolean, kind: string}>} parts data/plan-meter partsOf's, in the model's metres
     * @param {{ground?: number|null, turn?: (() => Promise<any>)|null}} [o] `ground` the ground's height in the model's heights, else the lowest wall's foot
     * @returns {Promise<{houses: any[][]|null, may: string[], apart: number}>} the parts of each house, from west to east; null when the model is too wide to tell its
     *   houses apart; `may` why one of them may be several; `apart` the metres under which two houses are one
     */
    async function split(parts, o = {}) {
      const got = await groups(parts, o); if (!got.houses || !got.houses.length) return { houses: got.houses, may: [], apart: 0 };
      const may = []; const more = (/** @type {any} */ x) => !!x.houses && x.houses.length > /** @type {any[]} */ (got.houses).length;
      if (!got.known && more(await groups(parts, Object.assign({}, o, { ground: got.ground + STOREY, sure: true })))) may.push('below');
      const fine = await groups(parts, Object.assign({}, o, { cell: FINE, cells: FINE_CELLS })); if (fine.cell > FINE_MOST || more(fine)) may.push('close');
      return { houses: got.houses, may, apart: Math.round(got.cell * 20) / 10 };
    }
    /**
     * @param {Array<{tris: number[], roof: boolean, kind: string}>} parts @param {{ground?: number|null, sure?: boolean, cell?: number, cells?: number, turn?: (() => Promise<any>)|null}} o
     * @returns {Promise<{houses: any[][]|null, known: boolean, ground: number, cell: number}>} `known`: the ground given was used
     */
    async function groups(parts, o) {
      let since = performance.now(); const breathe = async () => { if (o.turn && performance.now() - since > 16) { await o.turn(); since = performance.now(); } };
      const boxes = [];
      for (const p of parts) {
        await breathe(); const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        for (let i = 0; i + 2 < p.tris.length; i += 3) for (let a = 0; a < 3; a++) { const v = p.tris[i + a]; if (v < b[a]) b[a] = v; if (v > b[a + 3]) b[a + 3] = v; }
        boxes.push(b);
      }
      const walls = parts.map((p, i) => WALL.test(String(p.kind || '')) && boxes[i][3] >= boxes[i][0]); if (!walls.includes(true)) return { houses: [], known: false, ground: 0, cell: 0 };
      const foot = Math.min(...boxes.filter((_b, i) => walls[i]).map((b) => b[2]));
      const known = o.ground !== null && o.ground !== undefined && Number.isFinite(o.ground) && (!!o.sure || boxes.some((b, i) => walls[i] && b[5] > /** @type {number} */ (o.ground) + HIGH)); const ground = known ? /** @type {number} */ (o.ground) : foot;
      const stands = boxes.map((b) => b[3] >= b[0] && b[5] > ground + PLATE); const used = boxes.filter((_b, i) => stands[i]); if (!used.length) return { houses: [], known, ground, cell: 0 };
      const x0 = Math.min(...used.map((b) => b[0])); const y0 = Math.min(...used.map((b) => b[1])); const w = Math.max(...used.map((b) => b[3])) - x0; const d = Math.max(...used.map((b) => b[4])) - y0;
      const s = Math.max(o.cell || CELL, Math.sqrt(w * d / (o.cells || CELLS))); if (s > COARSE) return { houses: null, known, ground, cell: s };
      const nx = Math.floor(w / s) + 1; const ny = Math.floor(d / s) + 1;
      const up = parts.map((_p, i) => i); const root = (/** @type {number} */ i) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
      const own = new Int32Array(nx * ny).fill(-1);
      /** The cells a part covers from above: its triangles' edges, and their insides. @param {number[]} v @param {(k: number) => void} put */
      const cellsOf = async (v, put) => {
        const at = (/** @type {number} */ x, /** @type {number} */ y) => put(Math.min(ny - 1, Math.max(0, Math.floor((y - y0) / s))) * nx + Math.min(nx - 1, Math.max(0, Math.floor((x - x0) / s))));
        for (let t = 0; t + 8 < v.length; t += 9) {
          if (t % 900 === 0) await breathe();
          const c = [[v[t], v[t + 1]], [v[t + 3], v[t + 4]], [v[t + 6], v[t + 7]]];
          for (let e = 0; e < 3; e++) { const p = c[e]; const q = c[(e + 1) % 3]; const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / s * 2)); for (let k = 0; k <= n; k++) at(p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n); }
          const area = (c[1][0] - c[0][0]) * (c[2][1] - c[0][1]) - (c[1][1] - c[0][1]) * (c[2][0] - c[0][0]); if (Math.abs(area) < s * s) continue;
          const j1 = Math.floor((Math.max(c[0][1], c[1][1], c[2][1]) - y0) / s); const i1 = Math.floor((Math.max(c[0][0], c[1][0], c[2][0]) - x0) / s);
          for (let j = Math.floor((Math.min(c[0][1], c[1][1], c[2][1]) - y0) / s); j <= j1; j++) for (let i = Math.floor((Math.min(c[0][0], c[1][0], c[2][0]) - x0) / s); i <= i1; i++) {
            const x = x0 + (i + 0.5) * s; const y = y0 + (j + 0.5) * s; let plus = 0; let minus = 0;
            for (let e = 0; e < 3; e++) { const p = c[e]; const q = c[(e + 1) % 3]; const side = (q[0] - p[0]) * (y - p[1]) - (q[1] - p[1]) * (x - p[0]); if (side > 0) plus++; else if (side < 0) minus++; }
            if (!(plus && minus)) at(x, y);
          }
        }
      };
      for (let i = 0; i < parts.length; i++) if (stands[i] && !parts[i].roof) await cellsOf(parts[i].tris, (k) => { if (own[k] < 0) own[k] = i; else { const a = root(own[k]); const b = root(i); if (a !== b) up[b] = a; } });
      for (let j = 0; j < ny; j++) { await breathe(); for (let i = 0; i < nx; i++) {
        const k = j * nx + i; if (own[k] < 0) continue;
        for (const kk of [i + 1 < nx ? k + 1 : -1, j + 1 < ny ? k + nx : -1, i + 1 < nx && j + 1 < ny ? k + nx + 1 : -1, i > 0 && j + 1 < ny ? k + nx - 1 : -1]) if (kk >= 0 && own[kk] >= 0) { const a = root(own[k]); const b = root(own[kk]); if (a !== b) up[b] = a; }
      } }

      /** The groups that are houses. */
      const housesNow = () => {
        const all = /** @type {Map<number, {box: number[], wall: boolean}>} */ (new Map());
        parts.forEach((p, i) => { if (!stands[i] || p.roof) return; const r = root(i); const g = all.get(r) || { box: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], wall: false }; all.set(r, g); g.wall = g.wall || walls[i]; for (let a = 0; a < 3; a++) { g.box[a] = Math.min(g.box[a], boxes[i][a]); g.box[a + 3] = Math.max(g.box[a + 3], boxes[i][a + 3]); } });
        return Array.from(all, ([id, g]) => ({ id, box: g.box, wall: g.wall })).filter((g) => g.wall && g.box[5] - Math.max(ground, g.box[2]) >= HIGH && Math.min(g.box[3] - g.box[0], g.box[4] - g.box[1]) >= WIDE);
      };
      const shared = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.max(0, Math.min(a[3], b[3]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[4], b[4]) - Math.max(a[1], b[1]));
      const flat = (/** @type {number[]} */ b) => Math.max(1e-9, (b[3] - b[0]) * (b[4] - b[1]));
      const count = new Map(); for (let k = 0; k < own.length; k++) if (own[k] >= 0) { const r = root(own[k]); count.set(r, (count.get(r) || 0) + 1); }
      for (let i = 0; i < parts.length; i++) if (stands[i] && parts[i].roof) {
        const under = new Map(); const seen = new Set(); await cellsOf(parts[i].tris, (k) => { if (own[k] < 0 || seen.has(k)) return; seen.add(k); const r = root(own[k]); under.set(r, (under.get(r) || 0) + 1); });
        const covered = Array.from(under).filter(([r, n]) => n >= COVERS * count.get(r)).map(([r]) => r); for (const r of covered.slice(1)) { const a = root(covered[0]); const b = root(r); if (a !== b) { count.set(a, count.get(a) + count.get(b)); up[b] = a; } }
      }
      let list = housesNow().sort((a, b) => flat(b.box) - flat(a.box));
      // A courtyard's pavilion, or a wall that stands free indoors, lies within the house round it.
      const kept = /** @type {typeof list} */ ([]); for (const g of list) if (!kept.some((x) => shared(x.box, g.box) >= 0.99 * flat(g.box))) kept.push(g);
      list = kept.sort((a, b) => a.box[0] - b.box[0] || a.box[1] - b.box[1]); if (list.length < 2) return { houses: list.length ? [parts.slice()] : [], known, ground, cell: s };
      const out = list.map(() => /** @type {any[]} */ ([]));
      parts.forEach((p, i) => {
        if (!(boxes[i][3] >= boxes[i][0])) return;
        const own_ = stands[i] && !p.roof ? list.findIndex((g) => g.id === root(i)) : -1; let at = own_;
        if (at < 0) { let most = 0; list.forEach((g, q) => { const v = shared([boxes[i][0] - 0.01, boxes[i][1] - 0.01, 0, boxes[i][3] + 0.01, boxes[i][4] + 0.01, 0], g.box); if (v > most) { most = v; at = q; } });
          // What lies under several houses belongs to none of them.
          if (at >= 0 && !p.roof && list.filter((g) => shared(boxes[i], g.box) > COVERS * flat(g.box)).length > 1) at = -1; }
        if (at >= 0) out[at].push(p);
      });
      return { houses: out, known, ground, cell: s };
    }
    return { split };
  });
})();

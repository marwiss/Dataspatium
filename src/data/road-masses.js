// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a road takes to dig and to fill (P-82): the ground of the model's own terrains (data/ifc-step `terrains`) against the underside
 * of the road's body (data/road-body), in sections across the line, and the volumes between the sections by their mean area. Beside
 * the body the slope goes from its lower edge up to the ground where it is dug and down to it where it is filled. The volumes are
 * those in the ground, without topsoil, rock or what dug soil swells. Where the terrain does not reach, the section is not known and
 * the stretch beside it is left out and told, never guessed. The core forms the same ground (grade_terrain). Metres; the model is not changed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/road-masses', [], () => {
    /** The way between two samples across the line, how far a slope is followed, and the most sections. */
    const ACROSS = 0.25; const FAR = 50; /** The most sections of a line: 100 km at five metres (P-2171). */ const MOST = 20000;
    const breathe = () => new Promise((resolve) => setTimeout(resolve, 0));

    /**
     * The height of the terrains at a place, the highest where two lie over each other, null outside them.
     * @param {Array<{points: ArrayLike<number>, triangles: ArrayLike<number>}>} terrains @returns {(x: number, y: number) => number|null}
     */
    function groundOf(terrains) {
      const lists = terrains.map(({ points: p, triangles: tri }) => {
        let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
        for (let i = 0; i < p.length; i += 3) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
        const n = Math.max(1, Math.min(512, Math.ceil(Math.sqrt(tri.length / 6)))); const w = Math.max((x1 - x0) / n, 1e-6); const h = Math.max((y1 - y0) / n, 1e-6);
        const cells = /** @type {Map<number, number[]>} */ (new Map()); const at = (v, from, size) => Math.max(0, Math.min(n - 1, Math.floor((v - from) / size)));
        for (let k = 0; k < tri.length; k += 3) {
          const [a, b, c] = [tri[k] * 3, tri[k + 1] * 3, tri[k + 2] * 3];
          const [i0, i1] = [at(Math.min(p[a], p[b], p[c]), x0, w), at(Math.max(p[a], p[b], p[c]), x0, w)]; const [j0, j1] = [at(Math.min(p[a + 1], p[b + 1], p[c + 1]), y0, h), at(Math.max(p[a + 1], p[b + 1], p[c + 1]), y0, h)];
          for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const key = i * n + j; const had = cells.get(key); if (had) had.push(k); else cells.set(key, [k]); }
        }
        return (x, y) => {
          if (x < x0 || x > x1 || y < y0 || y > y1) return null;
          let top = /** @type {number|null} */ (null);
          for (const k of cells.get(at(x, x0, w) * n + at(y, y0, h)) || []) {
            const [a, b, c] = [tri[k] * 3, tri[k + 1] * 3, tri[k + 2] * 3];
            const area = (p[b] - p[a]) * (p[c + 1] - p[a + 1]) - (p[c] - p[a]) * (p[b + 1] - p[a + 1]);
            if (Math.abs(area) < 1e-12) continue;
            const u = ((p[b] - x) * (p[c + 1] - y) - (p[c] - x) * (p[b + 1] - y)) / area; const v = ((p[c] - x) * (p[a + 1] - y) - (p[a] - x) * (p[c + 1] - y)) / area; const q = 1 - u - v;
            if (u < -1e-9 || v < -1e-9 || q < -1e-9) continue;
            const z = u * p[a + 2] + v * p[b + 2] + q * p[c + 2];
            if (top === null || z > top) top = z;
          }
          return top;
        };
      });
      return (x, y) => lists.reduce((/** @type {number|null} */ best, f) => { const z = f(x, y); return z === null ? best : best === null || z > best ? z : best; }, null);
    }

    /** The body's underside, from right to left: the lowest layer's first points. @param {Array<{outline: number[][]}>} layers data/road-body's */
    const undersideOf = (layers) => { const last = layers[layers.length - 1].outline; return last.slice(0, last.length / 2).sort((a, b) => a[0] - b[0]); };

    /**
     * The areas to dig and to fill in one section. @param {(x: number) => number|null} ground the ground's height so far to the left of the line, over the line's height
     * @param {number[][]} under the underside, from right to left @param {number} side how far out the slope goes per metre
     * @returns {{cut: number, fill: number}|null} null where the ground is not known all across
     */
    function sectionOf(ground, under, side) {
      let cut = 0; let fill = 0;
      for (let i = 1; i < under.length; i++) {
        const [a, b] = [under[i - 1], under[i]]; const n = Math.max(1, Math.ceil((b[0] - a[0]) / ACROSS)); const step = (b[0] - a[0]) / n;
        for (let k = 0; k < n; k++) {
          const share = (k + 0.5) / n; const z = ground(a[0] + (b[0] - a[0]) * share);
          if (z === null) return null;
          const over = z - (a[1] + (b[1] - a[1]) * share);
          if (over > 0) cut += over * step; else fill -= over * step;
        }
      }
      for (const [edge, way] of /** @type {Array<[number[], number]>} */ ([[under[0], -1], [under[under.length - 1], 1]])) {
        const first = ground(edge[0]);
        if (first === null) return null;
        const up = first > edge[1];
        if (!(side > 0) || Math.abs(first - edge[1]) < 1e-9) continue;
        for (let d = ACROSS / 2; ; d += ACROSS) {
          if (d > FAR) return null;
          const z = ground(edge[0] + way * d);
          if (z === null) return null;
          const level = edge[1] + (up ? d : -d) / side;
          if (up ? z <= level : z >= level) break;
          if (up) cut += (z - level) * ACROSS; else fill += (level - z) * ACROSS;
        }
      }
      return { cut, fill };
    }

    /**
     * The volumes along a line. @param {any} line data/alignment's lineOf @param {(x: number, y: number) => number|null} ground
     * @param {{layers: Array<{outline: number[][]}>, side: number, left?: number, top?: number, step?: number, layersAt?: (d: number) => Array<{outline: number[][]}>|null}} o left, top: the body's place beside and over the line; layersAt: the layers at a distance, for a body that changes along it, null where it has none
     * @returns {Promise<{length: number, known: number, cut: number, fill: number, sections: Array<{distance: number, station: number, cut: number|null, fill: number|null, cutSum: number, fillSum: number}>}>} known: the metres measured
     */
    async function massesOf(line, ground, o) {
      const n = Math.max(1, Math.min(MOST, Math.ceil(line.length / (o.step || 5)))); const step = line.length / n;
      const sections = []; let cutSum = 0; let fillSum = 0; let known = 0; let before = /** @type {{cut: number, fill: number}|null} */ (null); let since = performance.now();
      for (let i = 0; i <= n; i++) {
        const p = line.at(Math.min(i * step, line.length));
        const side = p ? [-Math.sin(p.heading), Math.cos(p.heading)] : [0, 0];
        const body = o.layersAt ? o.layersAt(Math.min(i * step, line.length)) : o.layers;
        const got = p && p.z !== null && body && body.length ? sectionOf((x) => { const q = x + (o.left || 0); const z = ground(p.x + side[0] * q, p.y + side[1] * q); return z === null ? null : z - p.z - (o.top || 0); }, undersideOf(body), o.side) : null;
        if (got && before) { cutSum += (before.cut + got.cut) / 2 * step; fillSum += (before.fill + got.fill) / 2 * step; known += step; }
        sections.push({ distance: i * step, station: line.station(i * step), cut: got && got.cut, fill: got && got.fill, cutSum, fillSum }); before = got;
        if (performance.now() - since > 25) { await breathe(); since = performance.now(); }
      }
      return { length: line.length, known, cut: cutSum, fill: fillSum, sections };
    }

    /** The volumes of two roads along one line, one on each side of it. @param {any} a massesOf's @param {any} b @returns {any} */
    function sumOf(a, b) {
      const plus = (x, y) => (x === null || y === null ? null : x + y);
      return Object.assign({}, a, { known: Math.min(a.known, b.known), cut: a.cut + b.cut, fill: a.fill + b.fill, sections: a.sections.map((x, i) => { const y = b.sections[i]; return Object.assign({}, x, { cut: plus(x.cut, y.cut), fill: plus(x.fill, y.fill), cutSum: x.cutSum + y.cutSum, fillSum: x.fillSum + y.fillSum }); }) });
    }

    /** The columns of the table of the sections, by the keys of their names (model.edit.sweep.masses.col), and its rows. */
    const COLUMNS = ['station', 'distance', 'cut', 'fill', 'cutsum', 'fillsum', 'surplus'].map((key, i) => ({ key, type: i ? 'number' : 'text' }));
    /** @param {any} got massesOf's @param {(station: number) => string} write */
    const rowsOf = (got, write) => { const r = (v) => (v === null ? null : Math.round(v * 1000) / 1000); return got.sections.map((x) => [write(x.station), r(x.distance), r(x.cut), r(x.fill), r(x.cutSum), r(x.fillSum), r(x.cutSum - x.fillSum)]); };
    return { groundOf, sectionOf, undersideOf, massesOf, sumOf, rowsOf, COLUMNS };
  });
})();

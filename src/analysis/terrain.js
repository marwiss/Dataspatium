// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The terrain model (Lantmäteriet's markhöjdmodell, read by api/heights grid) as contour lines and as a picture: contours by
 * marching squares at an interval, the segments of each level joined into lines and given in WGS 84 with their height; and the
 * heights coloured from low to high with hill shading from the north-west, drawn in Web Mercator for the maps (data/raster
 * fromView). Pure functions over the grid; the picture needs a canvas. Nothing is fetched here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/terrain', ['data/geo', 'viz/theme'], (geo, theme) => {
    /** At most this many contour levels, whatever the interval asked for. */
    const MAX_LEVELS = 200;
    const key = (x, y) => Math.round(x * 1e6) + ',' + Math.round(y * 1e6);

    /** A nice interval for a height range: about ten levels, 1, 2 or 5 times a power of ten (at least 0.5 m). */
    function interval(min, max) {
      const span = Math.max(0.01, max - min);
      const raw = span / 10;
      const p = 10 ** Math.floor(Math.log10(raw));
      const n = raw / p < 1.5 ? 1 : raw / p < 3.5 ? 2 : raw / p < 7.5 ? 5 : 10;
      return Math.max(0.5, n * p);
    }
    /** The lowest and highest height of a grid (NaN is empty). @param {ArrayLike<number>} z */
    function range(z) {
      let min = Infinity; let max = -Infinity;
      for (let i = 0; i < z.length; i++) { const v = z[i]; if (Number.isFinite(v)) { if (v < min) min = v; if (v > max) max = v; } }
      return Number.isFinite(min) ? { min, max } : null;
    }

    /**
     * Contour lines of a grid: per level the lines in the grid's own coordinates (column, row; the centres of the cells), by
     * marching squares with the saddles split by the cell's mean, and the segments joined end to end.
     * @param {{z: ArrayLike<number>, nx: number, ny: number}} grid @param {number} step the interval in metres
     * @returns {Array<{level: number, lines: number[][][]}>}
     */
    function contours(grid, step) {
      const { z, nx, ny } = grid;
      const r = range(z);
      if (!r || !(step > 0)) return [];
      const first = Math.ceil(r.min / step) * step;
      const out = [];
      for (let level = first, n = 0; level <= r.max && n < MAX_LEVELS; level += step, n++) {
        const segs = [];
        const at = (i, j) => z[j * nx + i];
        const lerp = (a, b, va, vb) => a + (b - a) * ((level - va) / (vb - va));
        for (let j = 0; j + 1 < ny; j++) {
          for (let i = 0; i + 1 < nx; i++) {
            const a = at(i, j); const b = at(i + 1, j); const c = at(i + 1, j + 1); const d = at(i, j + 1);
            if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c) || !Number.isFinite(d)) continue;
            const code = (a >= level ? 8 : 0) | (b >= level ? 4 : 0) | (c >= level ? 2 : 0) | (d >= level ? 1 : 0);
            if (code === 0 || code === 15) continue;
            // The crossings on the four edges: top (a-b), right (b-c), bottom (d-c), left (a-d).
            const top = () => [lerp(i, i + 1, a, b), j]; const right = () => [i + 1, lerp(j, j + 1, b, c)];
            const bottom = () => [lerp(i, i + 1, d, c), j + 1]; const left = () => [i, lerp(j, j + 1, a, d)];
            const mid = (a + b + c + d) / 4;
            switch (code) {
              case 1: case 14: segs.push([left(), bottom()]); break;
              case 2: case 13: segs.push([bottom(), right()]); break;
              case 3: case 12: segs.push([left(), right()]); break;
              case 4: case 11: segs.push([top(), right()]); break;
              case 6: case 9: segs.push([top(), bottom()]); break;
              case 7: case 8: segs.push([left(), top()]); break;
              case 5: if (mid >= level) { segs.push([left(), top()], [bottom(), right()]); } else { segs.push([left(), bottom()], [top(), right()]); } break;
              case 10: if (mid >= level) { segs.push([top(), right()], [left(), bottom()]); } else { segs.push([left(), top()], [bottom(), right()]); } break;
              default: break;
            }
          }
        }
        const lines = join(segs);
        if (lines.length) out.push({ level: Math.round(level * 1000) / 1000, lines });
      }
      return out;
    }
    /** Segments joined end to end into lines (a closed ring ends where it began). @param {number[][][]} segs */
    function join(segs) {
      const ends = new Map();
      const add = (k, idx) => { const list = ends.get(k); if (list) list.push(idx); else ends.set(k, [idx]); };
      segs.forEach((s, idx) => { add(key(s[0][0], s[0][1]), idx); add(key(s[1][0], s[1][1]), idx); });
      const used = new Uint8Array(segs.length);
      const other = (k, not) => { const list = ends.get(k) || []; return list.find((x) => !used[x] && x !== not); };
      const lines = [];
      for (let s0 = 0; s0 < segs.length; s0++) {
        if (used[s0]) continue;
        used[s0] = 1;
        const line = [segs[s0][0], segs[s0][1]];
        // Forwards from the end, then backwards from the start.
        for (const forward of [true, false]) {
          for (;;) {
            const tip = forward ? line[line.length - 1] : line[0];
            const next = other(key(tip[0], tip[1]), -1);
            if (next === undefined) break;
            used[next] = 1;
            const s = segs[next];
            const p = key(s[0][0], s[0][1]) === key(tip[0], tip[1]) ? s[1] : s[0];
            if (forward) line.push(p); else line.unshift(p);
          }
        }
        lines.push(line);
      }
      return lines;
    }
    /**
     * The contours as features in WGS 84: a row per level and line with its height, for a map layer.
     * @param {{x0: number, y1: number, cell: number}} grid the west edge, the north edge and the cell size in SWEREF 99 TM
     * @param {Array<{level: number, lines: number[][][]}>} levels
     */
    function features(grid, levels) {
      const toLonLat = (p) => { const ll = geo.swerefToWgs84(grid.x0 + (p[0] + 0.5) * grid.cell, grid.y1 - (p[1] + 0.5) * grid.cell); return [Math.round(ll[0] * 1e7) / 1e7, Math.round(ll[1] * 1e7) / 1e7]; };
      const rows = [];
      for (const l of levels) for (const line of l.lines) if (line.length >= 2) rows.push({ hojd: l.level, geometry: { type: 'LineString', coordinates: line.map(toLonLat) } });
      return rows;
    }

    /** The colour of a height between the lowest and highest: the theme's sequential ramp. */
    function ramp(t) {
      const tk = theme.tokens();
      const hex = (s) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(s || '')); const v = m ? parseInt(m[1], 16) : 0x888888; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
      const a = hex(tk.sequential && tk.sequential[0]); const b = hex(tk.sequential && tk.sequential[1]);
      return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * t));
    }
    /**
     * The terrain as a picture in Web Mercator over the grid's extent: heights coloured low to high, shaded from the north-west,
     * empty cells transparent. @param {{z: ArrayLike<number>, nx: number, ny: number, x0: number, y1: number, cell: number}} grid
     * @param {{side?: number}} [options] the long side in pixels (at most 1024)
     * @returns {Promise<{blob: Blob, bounds: number[][], width: number, height: number, resolution: number}>}
     */
    async function picture(grid, options = {}) {
      const { z, nx, ny, x0, y1, cell } = grid;
      const r = range(z) || { min: 0, max: 1 };
      const x1 = x0 + nx * cell; const y0 = y1 - ny * cell;
      const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map((c) => geo.swerefToWgs84(c[0], c[1]));
      const w = Math.min(...corners.map((c) => c[0])); const e = Math.max(...corners.map((c) => c[0]));
      const s = Math.min(...corners.map((c) => c[1])); const n = Math.max(...corners.map((c) => c[1]));
      const R = 6378137; const merc = (lon, lat) => [R * lon * Math.PI / 180, R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))];
      const [X0, Y0] = merc(w, s); const [X1, Y1] = merc(e, n);
      const side = Math.min(1024, options.side || Math.max(nx, ny));
      const width = Math.max(1, Math.round((X1 - X0) >= (Y1 - Y0) ? side : side * (X1 - X0) / (Y1 - Y0)));
      const height = Math.max(1, Math.round((Y1 - Y0) > (X1 - X0) ? side : side * (Y1 - Y0) / (X1 - X0)));
      const sample = (i, j) => (i >= 0 && j >= 0 && i < nx && j < ny ? z[j * nx + i] : NaN);
      const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(width, height) : Object.assign(document.createElement('canvas'), { width, height });
      const g = /** @type {any} */ (canvas.getContext('2d'));
      const img = g.createImageData(width, height);
      for (let py = 0; py < height; py++) {
        const Y = Y1 - (py + 0.5) * (Y1 - Y0) / height;
        const lat = (2 * Math.atan(Math.exp(Y / R)) - Math.PI / 2) * 180 / Math.PI;
        for (let px = 0; px < width; px++) {
          const lon = (X0 + (px + 0.5) * (X1 - X0) / width) / R * 180 / Math.PI;
          const [ex, ny0] = geo.wgs84ToSweref(lon, lat);
          const fi = (ex - x0) / cell - 0.5; const fj = (y1 - ny0) / cell - 0.5;
          const i = Math.round(fi); const j = Math.round(fj);
          const v = sample(i, j);
          const o = (py * width + px) * 4;
          if (!Number.isFinite(v)) { img.data[o + 3] = 0; continue; }
          // Hill shading: the slope towards the light from the north-west, from the neighbours.
          const dzdx = ((Number.isFinite(sample(i + 1, j)) ? sample(i + 1, j) : v) - (Number.isFinite(sample(i - 1, j)) ? sample(i - 1, j) : v)) / (2 * cell);
          const dzdy = ((Number.isFinite(sample(i, j - 1)) ? sample(i, j - 1) : v) - (Number.isFinite(sample(i, j + 1)) ? sample(i, j + 1) : v)) / (2 * cell);
          const shade = Math.max(0, Math.min(1, 0.75 + 0.6 * (-dzdx * 0.7071 + dzdy * 0.7071) / Math.sqrt(1 + dzdx * dzdx + dzdy * dzdy)));
          const c = ramp((v - r.min) / Math.max(1e-9, r.max - r.min));
          img.data[o] = Math.round(c[0] * shade); img.data[o + 1] = Math.round(c[1] * shade); img.data[o + 2] = Math.round(c[2] * shade); img.data[o + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
      const blob = canvas.convertToBlob ? await canvas.convertToBlob({ type: 'image/png' }) : await new Promise((res) => canvas.toBlob(res, 'image/png'));
      return { blob, bounds: [[n, w], [s, e]], width, height, resolution: Math.round(cell * 100) / 100 };
    }
    return { MAX_LEVELS, interval, range, contours, join, features, picture };
  });
})();

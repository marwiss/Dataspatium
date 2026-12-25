// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A house with a weathered, painted surface drawn pixel by pixel from known cameras (P-153, P-154), in different light, with noise, a
 * lens that bends and printed markers, so that where every place of the one picture lies in the other is known.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const [W, H] = [800, 600]; const F = 620; const see = (c, p) => D.require('data/photo-solve').kernel.see(c, p);
  /** A camera 800 × 600 pixels large, or `o.size` times that; `o.k` bends the picture as a lens does. */
  function camera(at, to, roll = 0, o = {}) { const n = o.size || 1; const d = to.map((x, i) => x - at[i]); const l = Math.hypot(...d); const z = d.map((x) => x / l); const s = Math.hypot(z[0], z[1]); const x = [z[1] / s, -z[0] / s, 0]; const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]]; const c = Math.cos(roll); const q = Math.sin(roll); return { at, R: [x.map((v, i) => c * v + q * y[i]), y.map((v, i) => c * v - q * x[i]), z], f: F * n, k: o.k || 0, cx: W / 2 * n, cy: H / 2 * n }; }
  /** Numbers that look random at a place of a surface, always the same there. */
  const hash = (a, b, c) => { let n = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2147483647); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
  const soft = (u, v, c) => { const a = Math.floor(u); const b = Math.floor(v); const s = (t) => t * t * (3 - 2 * t); const p = s(u - a); const q = s(v - b); return (hash(a, b, c) * (1 - p) + hash(a + 1, b, c) * p) * (1 - q) + (hash(a, b + 1, c) * (1 - p) + hash(a + 1, b + 1, c) * p) * q; };
  /** The surfaces: a point, two directions and their lengths. The ground is grass, which looks much the same everywhere. */
  const PLANES = [[[0, 0, 0], [1, 0, 0], [0, 0, 1], 8, 2.7], [[8, 0, 0], [0, 1, 0], [0, 0, 1], 6, 2.7], [[-20, -20, 0], [1, 0, 0], [0, 1, 0], 60, 60]];
  function paint(n, u, v) {
    if (n === 2) return 80 + 50 * soft(u * 9, v * 9, 77);
    let c = 150 + 45 * soft(u * 1.7, v * 1.7, n) + 28 * soft(u * 7, v * 7, n + 10) + 14 * soft(u * 23, v * 23, n + 20) - 60;
    // Windows, a door and things on the wall, each of its own size and tone.
    for (let i = 0; i < 14; i++) { const x = hash(i, n, 1) * 7; const y = hash(i, n, 2) * 2.3; const w = 0.12 + hash(i, n, 3) * 0.8; const h = 0.1 + hash(i, n, 4) * 0.7; if (u > x && u < x + w && v > y && v < y + h) c = 30 + 200 * hash(i, n, 5) + 14 * soft(u * 23, v * 23, n + 20); } return c;
  }
  /** A smooth wall with the same window again and again, where one corner cannot be told from the next. */
  const windows = (u, v) => { const [x, y] = [u % 1, v % 0.9]; return x > 0.3 && x < 0.75 && y > 0.2 && y < 0.75 ? (x > 0.51 && x < 0.54 ? 235 : 60) : 190; };
  const flat = (cam, x, y) => { const [a, b] = [(x - cam.cx) / cam.f, (y - cam.cy) / cam.f]; let [u, v] = [a, b]; for (let i = 0; i < 12 && cam.k; i++) { const d = 1 + cam.k * (u * u + v * v); u = a / d; v = b / d; } return [u, v, 1]; };
  const hit = (cam, x, y) => { const r = flat(cam, x, y); const d = [0, 1, 2].map((j) => cam.R[0][j] * r[0] + cam.R[1][j] * r[1] + cam.R[2][j] * r[2]); let best = /** @type {any} */ (null); PLANES.forEach(([o, a, b, la, lb], n) => { const m = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; const k = d[0] * m[0] + d[1] * m[1] + d[2] * m[2]; const t = ((o[0] - cam.at[0]) * m[0] + (o[1] - cam.at[1]) * m[1] + (o[2] - cam.at[2]) * m[2]) / k; if (!(t > 0) || (best && t > best.t)) return; const p = cam.at.map((v, i) => v + d[i] * t); const q = p.map((v, i) => v - o[i]); const u = q[0] * a[0] + q[1] * a[1] + q[2] * a[2]; const v = q[0] * b[0] + q[1] * b[1] + q[2] * b[2]; if (u >= 0 && v >= 0 && u <= la && v <= lb) best = { t, p, n, u, v }; }); return best; };
  /** A marker's own place on a surface (its middle, its side in metres, turned by quarter turns), with its light margin. */
  function printed(m, u, v) { const s = m.side; let [x, y] = [(u - m.u) / s + 0.5, 0.5 - (v - m.v) / s]; if (x < -0.15 || y < -0.15 || x > 1.15 || y > 1.15) return null; for (let k = 0; k < (m.turn || 0); k++) [x, y] = [y, 1 - x]; if (x < 0 || y < 0 || x >= 1 || y >= 1) return 225; const [c, r] = [Math.floor(x * 8) - 1, Math.floor(y * 8) - 1]; if (c < 0 || r < 0 || c > 5 || r > 5) return 25; if (!m.bits) m.bits = D.require('data/photo-markers').bitsOf(m.id); return m.bits[r * 6 + (m.mirror ? 5 - c : c)] ? 225 : 25; }
  /** Where a marker's corners are, from its pattern's upper left and round with the clock. */
  const cornersOf = (m) => [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => { let [x, y] = [a, b]; for (let k = 0; k < (m.turn || 0); k++) [x, y] = [y, -x]; const [o, p, q] = PLANES[m.on]; return o.map((c, i) => c + p[i] * (m.u + x * m.side / 2) + q[i] * (m.v + y * m.side / 2)); });
  /**
   * What the camera sees, as grey values. `light` is contrast and level, `grain` where the noise begins; `o.noise` its strength, `o.markers` what hangs
   * on the surfaces, `o.shade` a shadow's edge: what is left of it is darker, `o.plain` the smooth walls with like windows, `o.blur` how many pixels the camera moved sideways.
   */
  function draw(cam, light, grain, o = {}) { const W = Math.round(cam.cx * 2); const H = Math.round(cam.cy * 2); const loud = o.noise === undefined ? 7 : o.noise; const smear = o.blur || 0; const g = new Uint8Array(W * H); let s = grain; const noise = () => { s = (s * 16807) % 2147483647; return s / 2147483647 - 0.5; }; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let c = 0; for (const [a, b] of [[0.125, 0.375], [0.375, 0.875], [0.625, 0.125], [0.875, 0.625]]) { const q = hit(cam, x + a + (smear ? smear * (b - 0.5 + (a - 0.5) / 2) : 0), y + b); let tone = null; if (q && o.markers) for (const m of o.markers) if (m.on === q.n) { tone = printed(m, q.u, q.v); if (tone !== null) break; } if (tone === null) tone = q ? (o.plain && q.n < 2 ? windows(q.u, q.v) : paint(q.n, q.u, q.v)) : 225; c += o.shade !== undefined && q && q.p[0] < o.shade ? tone * 0.45 : tone; } g[y * W + x] = Math.max(0, Math.min(255, c / 4 * light[0] + light[1] + loud * noise() + loud * noise())); } return { w: W, h: H, g, f: cam.f }; }
  /**
   * How far each second place is from where the first truly lies in the second picture. The places are pixels' middles. At the house's
   * edge a pixel beside the corner may show the ground far behind, so the nearest of the surfaces seen within two pixels counts.
   */
  const misses = (found, c, d) => found.map((m) => { let best = 99; for (const u of [0, -2, 2]) for (const v of [0, -2, 2]) { const q = hit(c, m.a[0] + 0.5 + u, m.a[1] + 0.5 + v); if (!q) continue; const x = see(d, q.p); if (x) best = Math.min(best, Math.hypot(x[0] - m.b[0] - 0.5 - u, x[1] - m.b[1] - 0.5 - v)); } return best; }).sort((a, b) => a - b);
  const CAMS = [camera([3, -11, 1.6], [4.5, 1, 1.4]), camera([8, -11, 1.8], [4.8, 1, 1.3], 0.03), camera([12.5, -9, 1.7], [5.5, 1, 1.4], -0.02)];
  D.define('tests/fixtures/photo-house', [], () => ({ W, H, F, CAMS, PLANES, camera, draw, hit, see, soft, misses, cornersOf }));
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A building (an IFC model) checked against a detailed plan (F169 d, PLAN 19): pure logic over the model's points and the plan's
 * rows. The model is placed by its georeference: IfcMapConversion (eastings, northings, the X axis's direction, the scale and the
 * orthogonal height, data/photo-camera.northOf) in a SWEREF 99 grid, else IfcSite's reference latitude, longitude and elevation with
 * the model's true north. Its building area (byggnadsarea, F170 b) follows SS 21054:2020 as far as the model allows: the elements'
 * triangles are drawn from above on a grid (the union of their projections, so a courtyard or the inside corner of an L is not
 * counted), a part counts where its underside is at most CANTILEVER (3 m) over the ground, an eave reaching at most EAVE (0.5 m) out
 * from the body does not count, and a part wholly under the ground counts only for a prickmark provision that says so. The 3 m and
 * 0.5 m are the municipalities' summaries of the standard (underlag/byggnadsarea.md), not its text; the card says so. The same area
 * decides prickmark (MÖD 2018-03-26, P 6928-17: a balcony breaks it only when it is building area). The height is the top of the
 * highest element, absolute (RH 2000 as the plan's heights) when the model gives its elevation, else above its own lowest point.
 *
 * The building area is sampled on its grid (at most SAMPLES points) and each point looked up in the plan's areas, in SWEREF 99 TM:
 * - placement: on kvartersmark, not on allmän plats or a water area, not on prickmark (marken får inte förses med byggnad), and
 *   inside the plan;
 * - height: the top over the ground at most each area's highest height (nockhöjd, totalhöjd, byggnadshöjd; viz/plan-3d.heightOf
 *   reads them), and at most an absolute height (+NN,N over the zero plane); the ground from the terrain the plan's 3D view read,
 *   else the model's own lowest point, said as an assumption;
 * - building area: the part of the footprint in an area with Största byggnadsarea at most its value in m², or its share in % of
 *   the area (the property is not in the plan: the area stands for it, said so).
 * Each finding has its status (ok, fail, unknown), the provision's rows and the numbers.
 *
 * Per storey and building part (F170 c): each part may name its storey (IfcBuildingStorey) and its kind (the IFC class), and the
 * building area is then also told per storey and per kind (the counted cells each one covers, so they overlap), and a finding on
 * an area says which storeys and kinds lie in it, with their m²; a height that fails names the storeys whose top is over the limit.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/plan-check', ['data/geo', 'data/plan-geometry', 'data/photo-camera', 'viz/plan-3d'], (geo, pg, camera, plan3d) => {
    /** At most this many points of the footprint are looked up. */
    const SAMPLES = 2500;
    /** A share of the footprint below this (1 %) is a touch on a border, not a finding. */
    const TOUCH = 0.01;
    /** Metres a height may be over its limit before it fails (rounding of a model and a plan). */
    const SLACK = 0.05;
    /** Metres over the ground up to which an overhanging part's underside makes it building area (municipal summaries of SS 21054). */
    const CANTILEVER = 3;
    /** Metres an eave may reach out from the building's body without being building area (municipal summaries of SS 21054). */
    const EAVE = 0.5;
    /** At most this many cells on the grid the building is drawn on from above, and the smallest cell in metres. */
    const CELLS = 1500000; const MIN_CELL = 0.05;
    const str = (v) => (v === null || v === undefined ? '' : String(v));
    const r2 = (v) => Math.round(v * 100) / 100;

    // ---- the model's place --------------------------------------------------------------------------------------------
    /**
     * Where a model lies, from its STEP text: a function from its own coordinates (metres, X and Y) to SWEREF 99 TM, and the
     * absolute height of its Z = 0 when the model says it. Null when the model has no georeference.
     * @param {string} text the IFC file (its start) @returns {{from: 'map'|'site', crs: string, toTM: (x: number, y: number) => number[], z0: number|null}|null}
     */
    function placementOf(text) {
      const north = camera.northOf(text);
      const r = (Number(north.rotation) || 0) * Math.PI / 180;
      const cos = Math.cos(r); const sin = Math.sin(r);
      if (north.from === 'map') {
        let code = geo.crsCode(north.crs);
        if (code && code >= 5845 && code <= 5857) code = code === 5845 ? 3006 : code - 5846 + 3007;
        if (code && geo.SWEREF_ZONES[code]) {
          const k = north.scale || 1;
          const toTM = (x, y) => {
            const e = (north.eastings || 0) + k * (cos * x - sin * y);
            const n = (north.northings || 0) + k * (sin * x + cos * y);
            if (code === 3006) return [e, n];
            const ll = geo.swerefToWgs84(e, n, code);
            return geo.wgs84ToSweref(ll[0], ll[1]);
          };
          return { from: 'map', crs: 'EPSG:' + code, toTM, z0: Number.isFinite(north.height) ? north.height : null };
        }
      }
      const m = /=\s*IFCSITE\s*\(([^;]*)\)\s*;/i.exec(String(text || ''));
      const site = m ? camera.siteOf(m[1]) : null;
      if (!site || site.lat === null || site.lon === null) return null;
      const toTM = (x, y) => {
        const e = cos * x - sin * y; const n = sin * x + cos * y;
        const lat = site.lat + n / 110574; const lon = site.lon + e / (111320 * Math.cos(site.lat * Math.PI / 180));
        return geo.wgs84ToSweref(lon, lat);
      };
      return { from: 'site', crs: 'EPSG:4326', toTM, z0: site.elevation };
    }

    // ---- the building -------------------------------------------------------------------------------------------------
    /** The convex hull of points [x, y] (Andrew's monotone chain), closed. @param {number[][]} pts */
    function hull(pts) {
      const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      if (p.length < 3) return [];
      const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lower = []; const upper = [];
      for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop(); lower.push(q); }
      for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop(); upper.push(q); }
      const ring = lower.slice(0, -1).concat(upper.slice(0, -1));
      return ring.length >= 3 ? ring.concat([ring[0]]) : [];
    }
    /**
     * The STEP ids of a model's roof: IfcRoof and its aggregated parts, IfcSlab with PredefinedType ROOF and IfcCovering ROOFING
     * (the occurrence's own type; a type object's is not read). @param {string} text the IFC file @returns {Set<number>}
     */
    function roofIdsOf(text) {
      const s = String(text || '');
      const ids = new Set(); const roofs = new Set();
      for (const m of s.matchAll(/#(\d+)\s*=\s*IFC(ROOF|SLAB|SLABSTANDARDCASE|SLABELEMENTEDCASE|COVERING)\s*\(([^;]*)\)\s*;/gi)) {
        const kind = m[2].toUpperCase();
        if (kind === 'ROOF') { roofs.add(Number(m[1])); ids.add(Number(m[1])); } else if (kind === 'COVERING' ? /,\s*\.ROOFING\.\s*$/i.test(m[3]) : /,\s*\.ROOF\.\s*$/i.test(m[3])) ids.add(Number(m[1]));
      }
      if (roofs.size) {
        for (const m of s.matchAll(/=\s*IFCRELAGGREGATES\s*\((?:[^,]*,){4}\s*#(\d+)\s*,\s*\(([^)]*)\)\s*\)\s*;/gi)) {
          if (roofs.has(Number(m[1]))) for (const r of m[2].split(',')) { const id = Number(r.trim().replace('#', '')); if (id) ids.add(id); }
        }
      }
      return ids;
    }
    /**
     * The building from its elements' triangles in its own coordinates: its building area (byggnadsarea) as cells on a grid seen
     * from above, sampled in SWEREF 99 TM, the area left out (eaves, parts over 3 m, parts under the ground), an outline for the maps
     * (the hull of the counted cells), its lowest and highest point, absolute where the placement gives the model's elevation.
     * The ground is the terrain under the building's middle when `groundAt` gives it and the model its elevation, else the model's
     * own lowest point. Drawn in slices: `turn` is awaited now and then so that the page is never blocked long.
     * @param {Array<{tris: ArrayLike<number>, roof?: boolean, storey?: string, kind?: string}>} parts each part's triangles as flat
     *   x, y, z (three corners each), and the storey and kind it belongs to
     * @param {{toTM: Function, z0: number|null}} place
     * @param {{groundAt?: ((e: number, n: number) => number|null)|null, turn?: (() => Promise<any>)|null}} [o]
     */
    async function buildingOf(parts, place, o = {}) {
      const turn = o.turn || null;
      let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity; let zMin = Infinity; let zMax = -Infinity;
      // The storeys and kinds the parts name, each with its lowest and highest point.
      const storeys = []; const kinds = []; const sIndex = new Map(); const kIndex = new Map();
      const groupOf = (list, index, name) => { if (!index.has(name)) { index.set(name, list.length); list.push({ name, base: Infinity, top: -Infinity }); } return index.get(name); };
      const partGroups = parts.map((p) => [groupOf(storeys, sIndex, str(p.storey)), groupOf(kinds, kIndex, str(p.kind))]);
      parts.forEach((p, pi) => {
        const v = p.tris; const st = storeys[partGroups[pi][0]];
        for (let i = 0; i + 2 < v.length; i += 3) {
          const x = v[i]; const y = v[i + 1]; const z = v[i + 2];
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < zMin) zMin = z; if (z > zMax) zMax = z;
          if (z < st.base) st.base = z; if (z > st.top) st.top = z;
        }
      });
      const z0 = place.z0 === null || place.z0 === undefined ? null : place.z0;
      const abs = (z) => (z0 === null ? null : r2(z0 + z));
      const empty = { ring: [], ringLonLat: [], area: 0, samples: [], under: [], excluded: { eave: 0, high: 0, under: 0 }, cell: 0, base: zMin, top: zMax, height: 0, baseAbs: null, topAbs: null, ground: { from: 'model', height: null }, storeys: [], kinds: [], coverOf: () => ({ storeys: [], kinds: [] }) };
      if (!(x1 >= x0) || !(y1 >= y0)) return empty;
      // The ground in the model's own heights.
      let gz = zMin; let ground = { from: 'model', height: null };
      if (o.groundAt && z0 !== null) {
        const c = place.toTM((x0 + x1) / 2, (y0 + y1) / 2);
        const g = o.groundAt(c[0], c[1]);
        if (Number.isFinite(g)) { gz = /** @type {number} */ (g) - z0; ground = { from: 'terrain', height: g }; }
      }
      // The grid: cells of s metres from the lowest corner, at most CELLS of them.
      const s = Math.max(MIN_CELL, Math.sqrt(((x1 - x0) * (y1 - y0)) / CELLS));
      const nx = Math.max(1, Math.ceil((x1 - x0) / s - 1e-9)); const ny = Math.max(1, Math.ceil((y1 - y0) / s - 1e-9));
      const n = nx * ny;
      const low = new Float32Array(n).fill(Infinity); const high = new Float32Array(n).fill(-Infinity); const roof = new Uint8Array(n);
      // One bit per cell for each storey and kind: the cells its parts cover from above.
      const bytes = Math.ceil(n / 8);
      const sBits = storeys.map(() => new Uint8Array(bytes)); const kBits = kinds.map(() => new Uint8Array(bytes));
      let done = 0;
      for (let pi = 0; pi < parts.length; pi++) {
        const p = parts[pi];
        const v = p.tris; const isRoof = !!p.roof;
        const sb = sBits[partGroups[pi][0]]; const kb = kBits[partGroups[pi][1]];
        for (let t = 0; t + 8 < v.length; t += 9) {
          const ax = v[t]; const ay = v[t + 1]; const az = v[t + 2]; const bx = v[t + 3]; const by = v[t + 4]; const bz = v[t + 5]; const cx = v[t + 6]; const cy = v[t + 7]; const cz = v[t + 8];
          const d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
          if (!(Math.abs(d) > 1e-12)) continue; // seen from above a wall's side is a line, drawn by its top and bottom
          const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / s - 0.5 - 1e-9)); const i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / s - 0.5 + 1e-9));
          const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - y0) / s - 0.5 - 1e-9)); const j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - y0) / s - 0.5 + 1e-9));
          for (let j = j0; j <= j1; j++) {
            const py = y0 + (j + 0.5) * s;
            for (let i = i0; i <= i1; i++) {
              const px = x0 + (i + 0.5) * s;
              const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / d; const w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / d; const w2 = 1 - w0 - w1;
              if (w0 < -1e-9 || w1 < -1e-9 || w2 < -1e-9) continue;
              const k = j * nx + i;
              sb[k >> 3] |= 1 << (k & 7); kb[k >> 3] |= 1 << (k & 7);
              if (isRoof) { roof[k] = 1; continue; }
              const z = w0 * az + w1 * bz + w2 * cz;
              if (z < low[k]) low[k] = z; if (z > high[k]) high[k] = z;
            }
          }
          if (turn && ++done % 20000 === 0) await turn();
        }
      }
      // Each cell: 1 counted, 2 over CANTILEVER, 3 under the ground, 4 roof only (an eave or a roof of its own), 5 an eave left out.
      const cls = new Uint8Array(n);
      for (let k = 0; k < n; k++) {
        if (low[k] !== Infinity) cls[k] = high[k] <= gz + SLACK ? 3 : low[k] - gz <= CANTILEVER + 1e-6 ? 1 : 2;
        else if (roof[k]) cls[k] = 4;
      }
      // How far each roof-only cell is from the counted body (a chamfer distance through roof cells), and each group of them
      // counted when it reaches further out than EAVE, or stands apart (a carport's roof, a canopy on posts).
      const dist = new Float32Array(n).fill(Infinity);
      for (let k = 0; k < n; k++) if (cls[k] === 1) dist[k] = 0;
      // A diagonal step costs as much as a straight one: an eave is measured square to the walls, so its corner is as far out as its sides.
      const diag = s;
      const relax = (k, kk, w) => { if (kk >= 0 && kk < n && dist[kk] + w < dist[k]) dist[k] = dist[kk] + w; };
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i; if (cls[k] !== 4) continue;
        if (i > 0) relax(k, k - 1, s); if (j > 0) { relax(k, k - nx, s); if (i > 0) relax(k, k - nx - 1, diag); if (i < nx - 1) relax(k, k - nx + 1, diag); }
      }
      for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
        const k = j * nx + i; if (cls[k] !== 4) continue;
        if (i < nx - 1) relax(k, k + 1, s); if (j < ny - 1) { relax(k, k + nx, s); if (i < nx - 1) relax(k, k + nx + 1, diag); if (i > 0) relax(k, k + nx - 1, diag); }
      }
      if (turn) await turn();
      const seen = new Uint8Array(n);
      for (let k = 0; k < n; k++) {
        if (cls[k] !== 4 || seen[k]) continue;
        const group = [k]; seen[k] = 1; let far = 0;
        for (let q = 0; q < group.length; q++) {
          const c = group[q]; if (dist[c] > far) far = dist[c];
          const i = c % nx;
          for (const kk of [i > 0 ? c - 1 : -1, i < nx - 1 ? c + 1 : -1, c - nx, c + nx]) if (kk >= 0 && kk < n && cls[kk] === 4 && !seen[kk]) { seen[kk] = 1; group.push(kk); }
        }
        const mark = far > EAVE + s / 2 ? 1 : 5;
        for (const c of group) cls[c] = mark;
      }
      // The counted cells: their area, samples in SWEREF 99 TM on a coarser grid, and the outline from each row's ends.
      const counts = [0, 0, 0, 0, 0, 0];
      for (let k = 0; k < n; k++) counts[cls[k]]++;
      const sampleCells = [];
      const sampleOf = (want, total) => {
        const g = Math.max(1, Math.ceil(Math.sqrt(total / SAMPLES)));
        const out = [];
        const take = (k) => { out.push(place.toTM(x0 + (k % nx + 0.5) * s, y0 + (Math.floor(k / nx) + 0.5) * s)); if (want === 1) sampleCells.push(k); };
        for (let j = Math.floor(g / 2); j < ny; j += g) for (let i = Math.floor(g / 2); i < nx; i += g) if (cls[j * nx + i] === want) take(j * nx + i);
        if (!out.length && total) for (let k = 0; k < n; k++) if (cls[k] === want) { take(k); break; }
        return out;
      };
      const has = (bits, k) => (bits[k >> 3] >> (k & 7)) & 1;
      // The building area each storey and kind covers.
      const sCount = storeys.map(() => 0); const kCount = kinds.map(() => 0);
      for (let k = 0; k < n; k++) {
        if (turn && k % 100000 === 99999) await turn();
        if (cls[k] !== 1) continue;
        for (let q = 0; q < sBits.length; q++) if (has(sBits[q], k)) sCount[q]++;
        for (let q = 0; q < kBits.length; q++) if (has(kBits[q], k)) kCount[q]++;
      }
      const corners = [];
      for (let j = 0; j < ny; j++) {
        let a = -1; let b = -1;
        for (let i = 0; i < nx; i++) if (cls[j * nx + i] === 1) { if (a < 0) a = i; b = i; }
        if (a < 0) continue;
        for (const [x, y] of [[a, j], [b + 1, j], [a, j + 1], [b + 1, j + 1]]) corners.push(place.toTM(x0 + x * s, y0 + y * s));
      }
      const ring = hull(corners);
      const cell = s * s;
      const samples = sampleOf(1, counts[1]);
      const storeyList = storeys.map((st, q) => ({ name: st.name, area: r2(sCount[q] * cell), base: r2(st.base), top: r2(st.top), topAbs: abs(st.top) })).sort((a, b) => a.base - b.base || a.name.localeCompare(b.name));
      const kindList = kinds.map((k, q) => ({ name: k.name, area: r2(kCount[q] * cell) })).filter((k) => k.area > 0).sort((a, b) => b.area - a.area || a.name.localeCompare(b.name));
      /** The storeys and kinds that cover the i-th sample. @param {number} i */
      const coverOf = (i) => {
        const k = sampleCells[i];
        if (k === undefined) return { storeys: [], kinds: [] };
        return { storeys: storeys.filter((st, q) => has(sBits[q], k)).map((st) => st.name), kinds: kinds.filter((x, q) => has(kBits[q], k)).map((x) => x.name) };
      };
      return {
        ring, ringLonLat: ring.map((p) => geo.swerefToWgs84(p[0], p[1])), area: r2(counts[1] * cell), cell: s,
        samples, under: sampleOf(3, counts[3]), storeys: storeyList, kinds: kindList, coverOf, excluded: { eave: r2(counts[5] * cell), high: r2(counts[2] * cell), under: r2(counts[3] * cell) },
        base: zMin, top: zMax, height: r2(zMax - zMin), baseAbs: abs(zMin), topAbs: abs(zMax), ground,
      };
    }

    // ---- the plan ------------------------------------------------------------------------------------------------------
    /** A row's polygons in SWEREF 99 TM with their box, or null for a row without an area. */
    function areaOf(row) {
      const g = geo.parseGeometry(row.geometri);
      if (!g || !/Polygon$/.test(g.type)) return null;
      const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((rings) => rings.map((ring) => ring.map((p) => geo.wgs84ToSweref(p[0], p[1]))));
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const rings of polys) for (const p of rings[0]) { box[0] = Math.min(box[0], p[0]); box[1] = Math.min(box[1], p[1]); box[2] = Math.max(box[2], p[0]); box[3] = Math.max(box[3], p[1]); }
      const area = polys.reduce((s, rings) => s + Math.abs(pg.ringArea(rings[0])) - rings.slice(1).reduce((h, ring) => h + Math.abs(pg.ringArea(ring)), 0), 0);
      return { row, polys, box, area };
    }
    const inArea = (a, x, y) => x >= a.box[0] && x <= a.box[2] && y >= a.box[1] && y <= a.box[3] && a.polys.some((rings) => pg.inRing(x, y, rings[0]) && !rings.slice(1).some((h) => pg.inRing(x, y, h)));
    /** Points on a grid inside a ring, at most about `max`. @param {number[][]} ring @param {number} max */
    function samplesIn(ring, max) {
      if (ring.length < 4) return [];
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      for (const p of ring) { box[0] = Math.min(box[0], p[0]); box[1] = Math.min(box[1], p[1]); box[2] = Math.max(box[2], p[0]); box[3] = Math.max(box[3], p[1]); }
      const step = Math.max(0.25, Math.sqrt(((box[2] - box[0]) * (box[3] - box[1])) / max));
      const out = [];
      for (let x = box[0] + step / 2; x < box[2]; x += step) for (let y = box[1] + step / 2; y < box[3]; y += step) if (pg.inRing(x, y, ring)) out.push([x, y]);
      return out;
    }
    /**
     * Whether a prickmark provision covers parts under the ground: only when its words say so ("Marken får inte förses med byggnad,
     * inte heller underjordisk"), not when they allow them ("… får endast förses med underjordiska byggnader"). @param {any} row
     */
    function undergroundCounts(row) {
      const text = [row.formulering, row.underkategori].map(str).join(' ').toLowerCase();
      if (!/underjordisk|under mark/.test(text)) return false;
      return !/endast\s+(?:förses\s+med\s+)?underjordisk|underjordisk[a-zåäö]*\s+(?:byggnad|byggnader|byggnadsdelar|garage|anläggningar)\s+(?:får|tillåts|medges)(?!\s+inte)/.test(text);
    }
    /** The value of Största byggnadsarea: {m2} or {percent}, or null. @param {any} row */
    function buildingAreaLimit(row) {
      const text = [row.formulering, row.kategori, row.underkategori].map(str).join(' ').toLowerCase();
      if (!/byggnadsarea/.test(text) || /minsta/.test(text)) return null;
      const unit = str(row.enhet).toLowerCase();
      const raw = str(row.varde).split(';')[0];
      const v = Number(raw.replace(',', '.'));
      if (raw && Number.isFinite(v) && v > 0) return /%|procent/.test(unit + ' ' + text) && !/m2|m²/.test(unit) ? { percent: v } : { m2: v };
      const pct = /(\d+(?:[.,]\d+)?)\s*(?:%|procent)/.exec(text);
      if (pct) return { percent: Number(pct[1].replace(',', '.')) };
      const m2 = /(\d+(?:[.,]\d+)?)\s*(?:m2|m²|kvadratmeter)/.exec(text);
      return m2 ? { m2: Number(m2[1].replace(',', '.')) } : null;
    }

    /**
     * The building checked against the plan's rows.
     * @param {any} building buildingOf @param {any[]} rows the plan's rows @param {{entryOf?: (row: any) => any, groundAt?: ((e: number, n: number) => number|null)|null}} [o]
     *   `groundAt` the terrain's absolute height at a point in SWEREF 99 TM (the plan's 3D view read it), else null
     * @returns {{findings: any[], samples: number, ground: {from: 'terrain'|'model', height: number|null}}}
     */
    function check(building, rows, o = {}) {
      const entryOf = o.entryOf || (() => null);
      // The uses on one geometry are one use area (a combination such as BD): counted once, with all its uses.
      const together = new Map();
      for (const g of pg.groupAreas(rows.filter((r) => r.objekttyp === 'anvandning'))) together.set(g.rows[0], g.rows);
      const areas = rows.filter((r) => (r.objekttyp === 'anvandning' && together.has(r)) || r.objekttyp === 'egenskap' || r.objekttyp === 'planomrade').map(areaOf).filter(Boolean)
        .map((a) => Object.assign(a, { rows: together.get(a.row) || [a.row] }));
      const uses = areas.filter((a) => a.row.objekttyp === 'anvandning');
      const props = areas.filter((a) => a.row.objekttyp === 'egenskap');
      const pts = building.samples || samplesIn(building.ring, SAMPLES);
      const n = pts.length || 1;
      const hits = new Map();
      // Per area, the samples each storey and kind has in it (F170 c).
      const coverOf = building.samples && building.coverOf ? building.coverOf : null;
      const by = new Map();
      const tally = (key, i) => {
        if (!coverOf) return;
        if (!by.has(key)) by.set(key, { storeys: new Map(), kinds: new Map() });
        const b = by.get(key); const c = coverOf(i);
        for (const s of c.storeys) b.storeys.set(s, (b.storeys.get(s) || 0) + 1);
        for (const k of c.kinds) b.kinds.set(k, (b.kinds.get(k) || 0) + 1);
      };
      const count = (a, i) => { hits.set(a, (hits.get(a) || 0) + 1); tally(a, i); };
      let outside = 0;
      pts.forEach(([x, y], i) => {
        let any = false;
        for (const a of uses) if (inArea(a, x, y)) { count(a, i); any = true; }
        for (const a of props) if (inArea(a, x, y)) count(a, i);
        if (!any) { outside++; tally('outside', i); }
      });
      const perSample = (building.area || 0) / n;
      /** The storeys and kinds in an area, with their m², largest first. */
      const byOf = (key) => {
        const b = by.get(key);
        if (!b) return null;
        const list = (m) => Array.from(m.entries()).map(([name, c]) => ({ name, m2: r2(c * perSample) })).sort((p, q) => q.m2 - p.m2 || p.name.localeCompare(q.name));
        return { storeys: list(b.storeys), kinds: list(b.kinds) };
      };
      const share = (a) => (hits.get(a) || 0) / n;
      const touched = (list) => list.filter((a) => share(a) >= TOUCH);
      const findings = [];
      const text = (r) => [pg.subscript(r.beteckning), str(r.formulering)].filter(Boolean).join(' ');
      // ---- placement
      if (outside / n >= TOUCH) findings.push({ check: 'outside', status: 'fail', rows: [], share: r2(outside / n), text: '', by: byOf('outside') });
      for (const a of touched(uses)) {
        // A combination with kvartersmark in it may be built on (the distribution is the property provisions' to say).
        const form = a.rows.some((r) => pg.formOf(r) === 'kvarter') ? 'kvarter' : pg.formOf(a.row);
        findings.push({ check: 'use', status: form === 'kvarter' ? 'ok' : 'fail', form, rows: a.rows, share: r2(share(a)), text: a.rows.map(text).join(', '), by: form === 'kvarter' ? null : byOf(a) });
      }
      // Prickmark: the building area on it (a balcony over 3 m is none, MÖD P 6928-17), and what lies under the ground only when
      // the provision says so.
      const under = building.under || [];
      for (const a of props) {
        if (pg.patternOf(a.row, entryOf(a.row)) !== 'prick') continue;
        const below = under.length && undergroundCounts(a.row) ? r2((under.filter(([x, y]) => inArea(a, x, y)).length / under.length) * building.excluded.under) : 0;
        if (share(a) >= TOUCH || (below > 0 && below >= TOUCH * Math.max(building.area, 1))) findings.push({ check: 'prick', status: 'fail', rows: [a.row], share: r2(share(a)), under: below, text: text(a.row), by: byOf(a) });
      }
      // ---- height: the ground under the building, from the terrain or the model's own lowest point.
      let groundAbs = null; let from = 'model';
      if (o.groundAt && building.ring.length) {
        const c = building.ring.slice(0, -1).reduce((s, p) => [s[0] + p[0], s[1] + p[1]], [0, 0]).map((v) => v / (building.ring.length - 1));
        const g = o.groundAt(c[0], c[1]);
        if (Number.isFinite(g)) { groundAbs = g; from = 'terrain'; }
      }
      const overGround = from === 'terrain' && building.topAbs !== null ? r2(building.topAbs - /** @type {number} */ (groundAbs)) : building.height;
      for (const a of touched(uses.concat(props))) {
        const h = plan3d.heightOf(a.row);
        // The storeys in the area whose top is over the limit, by how far each storey's top lies below the building's.
        const inIt = new Set(((byOf(a) || { storeys: [] }).storeys).map((s) => s.name));
        const over = (limit, valueOf) => (building.storeys || []).filter((s) => inIt.has(s.name)).map((s) => ({ name: s.name, value: valueOf(s) })).filter((s) => s.value !== null && s.value > limit + SLACK);
        if (h.height !== null) {
          const ok = overGround <= h.height + SLACK;
          findings.push({ check: 'height', status: ok ? 'ok' : 'fail', rows: [a.row], value: overGround, limit: h.height, ground: from, text: text(a.row), storeys: ok ? [] : over(h.height, (s) => r2(overGround - (building.top - s.top))) });
        }
        if (h.absolute !== null) {
          const status = building.topAbs === null ? 'unknown' : building.topAbs <= h.absolute + SLACK ? 'ok' : 'fail';
          findings.push({ check: 'absolute', status, rows: [a.row], value: building.topAbs, limit: h.absolute, text: text(a.row), storeys: status === 'fail' ? over(h.absolute, (s) => s.topAbs) : [] });
        }
      }
      // ---- building area in an area with Största byggnadsarea.
      for (const a of touched(props)) {
        const lim = buildingAreaLimit(a.row);
        if (!lim) continue;
        const built = r2(share(a) * building.area);
        const limit = lim.m2 !== undefined ? lim.m2 : r2((lim.percent / 100) * a.area);
        findings.push({ check: 'area', status: built <= limit + 0.5 ? 'ok' : 'fail', rows: [a.row], value: built, limit, percent: lim.percent === undefined ? null : lim.percent, text: text(a.row), by: byOf(a) });
      }
      return { findings, samples: pts.length, ground: { from, height: groundAbs } };
    }

    return { SAMPLES, CANTILEVER, EAVE, placementOf, hull, roofIdsOf, buildingOf, areaOf, samplesIn, buildingAreaLimit, undergroundCounts, check };
  });
})();

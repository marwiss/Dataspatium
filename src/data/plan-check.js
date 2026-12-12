// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A building (an IFC model) checked against a detailed plan (F169 d, PLAN 19): pure logic over the model's points and the plan's
 * rows. The model is placed by its georeference: IfcMapConversion (eastings, northings, the X axis's direction, the scale and the
 * orthogonal height, data/photo-camera.northOf) in a SWEREF 99 grid, else IfcSite's reference latitude, longitude and elevation with
 * the model's true north. Its building area (byggnadsarea, F170 b) follows SS 21054:2020 section 6 as far as the model allows: the
 * elements' triangles are drawn from above on a grid (the union of their projections, so a courtyard or the inside corner of an L is
 * not counted); a part counts where its underside is at most CANTILEVER (3 m) over the ground; an overhanging part or eave counts
 * when its lowest point is under CANTILEVER and it reaches more than EAVE (0.5 m) out from the body, or its lowest point is at most
 * HIGH_TOP (5 m) and it reaches more than HIGH_REACH (1.5 m) out (6.4.2); outdoor stairs, ramps and their railings (IfcStair, IfcRamp,
 * IfcRailing where nothing else stands), and parts whose top is lower than LOW_PART (0.6 m) over the ground and that no roof covers,
 * such as a light well or a low deck, do not count (6.3.1); and a part wholly under the ground counts only for a prickmark provision
 * that says so. Terraces on posts and canopies over an entrance are not told apart in IFC and count as other parts; the card says
 * what was left out. The same area decides prickmark (MÖD 2018-03-26, P 6928-17: a balcony breaks it only when it is building area). The height is the top of the
 * highest element, absolute (RH 2000 as the plan's heights) when the model gives its elevation, else above its own lowest point.
 *
 * The building area is sampled on its grid (at most SAMPLES points) and each point looked up in the plan's areas, in SWEREF 99 TM:
 * - placement: on kvartersmark, not on allmän plats or a water area, not on prickmark (marken får inte förses med byggnad), and
 *   inside the plan;
 * - height: the top over the ground at most each area's highest height (nockhöjd, totalhöjd, byggnadshöjd; viz/plan-3d.heightOf
 *   reads them), and at most an absolute height (+NN,N over the zero plane); the reference is the ground's mean level beside the
 *   building on the terrain the plan's 3D view read (its outline's points weighted by length, the corners' mean beside it), or
 *   allmän plats's level opposite it when the building stands within six metres of it (PBF 1 kap. 3 §: for byggnadshöjd, and
 *   for nockhöjd and totalhöjd only in a plan older than BFS 2020:5), else the model's own lowest point, each said;
 * - building area: the part of the footprint in an area with Största byggnadsarea at most its value in m², or its share in % of
 *   the area (the property is not in the plan: the area stands for it, said so).
 * Each finding has its status (ok, fail, unknown), the provision's rows and the numbers.
 *
 * The provisions with numbers (PLAN 28.1 P3): a height says what it measures, the roof's ridge (nockhöjd: the top of the roof's
 * parts, the building's top where no roof is told), the building's highest point (totalhöjd) or the building height (byggnadshöjd,
 * PBF 1:3: where the facade's plane meets a plane at 45° inwards that touches the roof, for each of the four facades, against the
 * one suggested; facadesOf and levelsOf, PLAN 30 a; without facades the highest point is its upper bound), and
 * whether it is the highest, the least or the exact height; the roof's pitch (takvinkel: the steepest and the flattest of its faces
 * that are not walls, in degrees) against Största and Minsta takvinkel; and the gross area (bruttoarea: the storeys' areas seen from
 * above, all of them or those above the ground, as the provision says) against Största and Minsta bruttoarea in m² or in % of the
 * area. A model whose parts name no storey has no gross area to tell, and a model without a roof no pitch: those are unknown.
 * The least distance to the property boundary (placering: "minst … meter från fastighetsgräns") is measured from the building
 * area's outline to the boundaries of the workspace's map layers (`o.parcels`, data/site-layers): a distance within the source's
 * accuracy is unknown, never a failure or a pass, and without boundaries the finding is unknown and says where to fetch them.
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
    /** Metres an eave may reach out from the building's body without being building area (SS 21054:2020 6.4.2). */
    const EAVE = 0.5;
    /** Metres over the ground up to which a part whose underside is over CANTILEVER still counts when it reaches more than HIGH_REACH out (6.4.2). */
    const HIGH_TOP = 5; const HIGH_REACH = 1.5;
    /** Metres over the ground under which a part's top leaves it out of the building area, unless a roof covers it (6.3.1). */
    const LOW_PART = 0.6;
    /** Outdoor stairs and ramps and their railings are no building area (6.3.1): such parts count only where other parts stand too. */
    const OUTDOOR = /^Ifc(Stair|StairFlight|Ramp|RampFlight|Railing)$/;
    /** At most this many cells on the grid the building is drawn on from above, and the smallest cell in metres. */
    const CELLS = 1500000; const MIN_CELL = 0.05;
    /** Metres over the ground under which a counted part's lowest point makes it the building's body, whose outline gives the facades. */
    const BODY = 2;
    /** Fittings on a roof that do not raise the building height (chimneys, ventilation, antennas; utredning rule 15). */
    const FITTINGS = /^Ifc(Chimney|CommunicationsAppliance|DuctSegment|DuctFitting|AirTerminal|FlowTerminal|Fan|UnitaryEquipment)$/;
    /** Metres within which the outer edges of a side's strips are one facade plane (small projections and recesses do not move it). */
    const FACADE_TOL = 0.3;
    /** The body's share of its enclosing rectangle under which it is compound (an L, an H, several bodies; rule 10). */
    const COMPOUND = 0.85;
    /** Metres from allmän plats under which its level is the reference (PBF 1 kap. 3 §), and how far out a facade looks for it. */
    const SIX = 6; const PROBE = 50;
    /** Metres between the points where the ground's mean level is read, and at most this many points. */
    const LEVEL_STEP = 1; const LEVEL_MAX = 400;
    /** Metres the mean level and the corners' level may differ before a person should look (as data/measure). */
    const LEVEL_SPREAD = 0.3;
    /** A roof face steeper than this (degrees) is an edge or a wall, not a slope of the roof. */
    const WALL_PITCH = 80;
    /** Degrees a pitch may be past its limit before it fails, and m² of faces a pitch needs to count (not a sliver). */
    const PITCH_SLACK = 0.5; const PITCH_AREA = 0.25;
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
     * The spaces the model calls external (IfcSpace with PredefinedType .EXTERNAL. in IFC4, InteriorOrExteriorSpace .EXTERNAL. in
     * IFC2X3: the tenth attribute in both): the open area's candidates (data/plan-meter.openAreaOf). @param {string} text @returns {Set<number>}
     */
    function externalSpacesOf(text) {
      const ids = new Set();
      for (const m of String(text || '').matchAll(/#(\d+)\s*=\s*IFCSPACE\s*\(([^;]*)\)\s*;/gi)) if (/,\s*\.EXTERNAL\.\s*,[^,]*$/i.test(m[2])) ids.add(Number(m[1]));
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
      // The roof's top and its faces' pitches (P3): the area of the faces by their slope, edges and walls left out.
      let roofMax = -Infinity; const slopes = new Map();
      parts.forEach((p, pi) => {
        const v = p.tris; const st = storeys[partGroups[pi][0]];
        for (let i = 0; i + 2 < v.length; i += 3) {
          const x = v[i]; const y = v[i + 1]; const z = v[i + 2];
          if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < zMin) zMin = z; if (z > zMax) zMax = z;
          if (z < st.base) st.base = z; if (z > st.top) st.top = z;
          if (p.roof && z > roofMax) roofMax = z;
        }
        if (p.roof) {
          for (let t = 0; t + 8 < v.length; t += 9) {
            const ux = v[t + 3] - v[t]; const uy = v[t + 4] - v[t + 1]; const uz = v[t + 5] - v[t + 2];
            const wx = v[t + 6] - v[t]; const wy = v[t + 7] - v[t + 1]; const wz = v[t + 8] - v[t + 2];
            const nx = uy * wz - uz * wy; const ny = uz * wx - ux * wz; const nz = ux * wy - uy * wx;
            const len = Math.hypot(nx, ny, nz);
            if (!(len > 1e-9)) continue;
            const deg = Math.atan2(Math.hypot(nx, ny), Math.abs(nz)) * 180 / Math.PI;
            if (deg >= WALL_PITCH) continue;
            const key = Math.round(deg * 2) / 2;
            slopes.set(key, (slopes.get(key) || 0) + len / 2);
          }
        }
      });
      // The steepest and the flattest pitch with at least PITCH_AREA of faces (both faces of a roof slab count, alike).
      const pitches = Array.from(slopes.entries()).filter(([, a]) => a >= PITCH_AREA).map(([d]) => d).sort((a, b) => a - b);
      const pitch = pitches.length ? { max: pitches[pitches.length - 1], min: pitches[0] } : null;
      const z0 = place.z0 === null || place.z0 === undefined ? null : place.z0;
      const abs = (z) => (z0 === null ? null : r2(z0 + z));
      const empty = { ring: [], ringLonLat: [], area: 0, samples: [], under: [], excluded: { eave: 0, high: 0, under: 0, low: 0, stairs: 0 }, cell: 0, base: zMin, top: zMax, height: 0, baseAbs: null, topAbs: null, roofTop: null, roofTopAbs: null, pitch: null, gross: null, ground: { from: 'model', height: null }, storeys: [], kinds: [], coverOf: () => ({ storeys: [], kinds: [] }), z0, facades: [], outline: [], compound: false };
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
      const roofLow = new Float32Array(n).fill(Infinity); const stair = new Uint8Array(n);
      // The top of the parts in each cell, fittings on the roof and outdoor stairs left out (the facades' heights).
      const topz = new Float32Array(n).fill(-Infinity);
      // One bit per cell for each storey and kind: the cells its parts cover from above.
      const bytes = Math.ceil(n / 8);
      const sBits = storeys.map(() => new Uint8Array(bytes)); const kBits = kinds.map(() => new Uint8Array(bytes));
      let done = 0;
      for (let pi = 0; pi < parts.length; pi++) {
        const p = parts[pi];
        const v = p.tris; const isRoof = !!p.roof; const isStair = !isRoof && OUTDOOR.test(str(p.kind)); const isFitting = FITTINGS.test(str(p.kind));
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
              const z = w0 * az + w1 * bz + w2 * cz;
              if (!isStair && !isFitting && z > topz[k]) topz[k] = z;
              if (isRoof) { roof[k] = 1; if (z < roofLow[k]) roofLow[k] = z; continue; }
              if (isStair) { stair[k] = 1; continue; }
              if (z < low[k]) low[k] = z; if (z > high[k]) high[k] = z;
            }
          }
          if (turn && ++done % 20000 === 0) await turn();
        }
      }
      // Each cell: 1 counted, 2 over CANTILEVER (counted below when it reaches far enough out), 3 under the ground, 4 roof only (an
      // eave or a roof of its own), 5 an eave left out, 6 a low part (top under LOW_PART, no roof over it), 7 an outdoor stair or ramp.
      const cls = new Uint8Array(n);
      for (let k = 0; k < n; k++) {
        if (low[k] !== Infinity) cls[k] = high[k] <= gz + SLACK ? 3 : high[k] - gz < LOW_PART - 1e-6 && !roof[k] ? 6 : low[k] - gz <= CANTILEVER + 1e-6 ? 1 : 2;
        else if (roof[k]) cls[k] = 4;
        else if (stair[k]) cls[k] = 7;
      }
      const reaches = (c) => c === 4 || c === 2;
      // How far each roof-only cell is from the counted body (a chamfer distance through roof cells), and each group of them
      // counted when it reaches further out than EAVE, or stands apart (a carport's roof, a canopy on posts).
      const dist = new Float32Array(n).fill(Infinity);
      for (let k = 0; k < n; k++) if (cls[k] === 1) dist[k] = 0;
      // A diagonal step costs as much as a straight one: an eave is measured square to the walls, so its corner is as far out as its sides.
      const diag = s;
      const relax = (k, kk, w) => { if (kk >= 0 && kk < n && dist[kk] + w < dist[k]) dist[k] = dist[kk] + w; };
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i; if (!reaches(cls[k])) continue;
        if (i > 0) relax(k, k - 1, s); if (j > 0) { relax(k, k - nx, s); if (i > 0) relax(k, k - nx - 1, diag); if (i < nx - 1) relax(k, k - nx + 1, diag); }
      }
      for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
        const k = j * nx + i; if (!reaches(cls[k])) continue;
        if (i < nx - 1) relax(k, k + 1, s); if (j < ny - 1) { relax(k, k + nx, s); if (i < nx - 1) relax(k, k + nx + 1, diag); if (i > 0) relax(k, k + nx - 1, diag); }
      }
      if (turn) await turn();
      // Each group of roof-only cells, and each group of parts over CANTILEVER, by its lowest point and how far it reaches (6.4.2).
      const seen = new Uint8Array(n);
      for (let k = 0; k < n; k++) {
        const kind = cls[k];
        if (!reaches(kind) || seen[k]) continue;
        const group = [k]; seen[k] = 1; let far = 0; let lowest = Infinity;
        for (let q = 0; q < group.length; q++) {
          const c = group[q]; if (dist[c] > far) far = dist[c];
          const z = kind === 4 ? roofLow[c] : low[c]; if (z < lowest) lowest = z;
          const i = c % nx;
          for (const kk of [i > 0 ? c - 1 : -1, i < nx - 1 ? c + 1 : -1, c - nx, c + nx]) if (kk >= 0 && kk < n && cls[kk] === kind && !seen[kk]) { seen[kk] = 1; group.push(kk); }
        }
        const over = lowest - gz;
        const keep = (over <= CANTILEVER + 1e-6 && far > EAVE + s / 2) || (over <= HIGH_TOP + 1e-6 && far > HIGH_REACH + s / 2);
        const mark = keep ? 1 : kind === 4 ? 5 : 2;
        for (const c of group) cls[c] = mark;
      }
      // The counted cells: their area, samples in SWEREF 99 TM on a coarser grid, and the outline from each row's ends.
      const counts = [0, 0, 0, 0, 0, 0, 0, 0];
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
      // The building area each storey and kind covers, and each storey's own area seen from above for the gross area (also over
      // CANTILEVER and under the ground, not eaves).
      const sCount = storeys.map(() => 0); const kCount = kinds.map(() => 0); const gCount = storeys.map(() => 0);
      for (let k = 0; k < n; k++) {
        if (turn && k % 100000 === 99999) await turn();
        const c = cls[k];
        if (!c || c > 3) continue;
        for (let q = 0; q < sBits.length; q++) if (has(sBits[q], k)) { gCount[q]++; if (c === 1) sCount[q]++; }
        if (c === 1) for (let q = 0; q < kBits.length; q++) if (has(kBits[q], k)) kCount[q]++;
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
      const fronts = await facadesOf({ cls, low, topz, nx, ny, s, x0, y0, gz, toTM: place.toTM, turn });
      const samples = sampleOf(1, counts[1]);
      const storeyList = storeys.map((st, q) => ({ name: st.name, area: r2(sCount[q] * cell), gross: r2(gCount[q] * cell), base: r2(st.base), top: r2(st.top), topAbs: abs(st.top) })).sort((a, b) => a.base - b.base || a.name.localeCompare(b.name));
      const kindList = kinds.map((k, q) => ({ name: k.name, area: r2(kCount[q] * cell) })).filter((k) => k.area > 0).sort((a, b) => b.area - a.area || a.name.localeCompare(b.name));
      /** The storeys and kinds that cover the i-th sample. @param {number} i */
      const coverOf = (i) => {
        const k = sampleCells[i];
        if (k === undefined) return { storeys: [], kinds: [] };
        return { storeys: storeys.filter((st, q) => has(sBits[q], k)).map((st) => st.name), kinds: kinds.filter((x, q) => has(kBits[q], k)).map((x) => x.name) };
      };
      return {
        ring, ringLonLat: ring.map((p) => geo.swerefToWgs84(p[0], p[1])), area: r2(counts[1] * cell), cell: s,
        samples, under: sampleOf(3, counts[3]), storeys: storeyList, kinds: kindList, coverOf, excluded: { eave: r2(counts[5] * cell), high: r2(counts[2] * cell), under: r2(counts[3] * cell), low: r2(counts[6] * cell), stairs: r2(counts[7] * cell) },
        base: zMin, top: zMax, height: r2(zMax - zMin), baseAbs: abs(zMin), topAbs: abs(zMax), ground,
        roofTop: roofMax > -Infinity ? r2(roofMax) : null, roofTopAbs: roofMax > -Infinity ? abs(roofMax) : null, pitch,
        gross: grossOf(storeyList, gz), z0,
        facades: fronts ? fronts.facades : [], outline: fronts ? fronts.outline : [], compound: fronts ? fronts.compound : false,
      };
    }

    /**
     * The building's facades (PBF 1 kap. 3 §, PLAN 30 a) from the grid it was drawn on. The body is the counted cells whose lowest
     * point is under BODY over the ground (a balcony or a bay that does not reach the ground is no wall), seen in the frame of its
     * smallest enclosing rectangle. Each of the rectangle's four sides has its facade plane where most of its wall lies: the
     * strips' outer edges, the most common within FACADE_TOL, so that small projections and recesses do not move it (BOL; P 642-22).
     * Its z(S) is where a plane at 45° inwards from it touches the building: the highest z − d over the parts' tops, d the distance
     * in from the plane, with the parts outside it (eaves, balconies) and the fittings on the roof left out. The body's outline
     * (each strip's two ends, simplified) is where the ground's mean level is read; a courtyard open to a side is filled.
     * @param {{cls: Uint8Array, low: Float32Array, topz: Float32Array, nx: number, ny: number, s: number, x0: number, y0: number, gz: number, toTM: Function, turn: Function|null}} g
     * @returns {Promise<{facades: Array<{side: string, bearing: number, length: number, from: number[], to: number[], out: number[], z: number}>, outline: number[][], compound: boolean}|null>}
     */
    async function facadesOf(g) {
      const { cls, low, topz, nx, ny, s, x0, y0, gz, toTM, turn } = g;
      const n = nx * ny;
      const body = (k) => cls[k] === 1 && low[k] - gz < BODY;
      const ends = []; let count = 0;
      for (let j = 0; j < ny; j++) {
        let a = -1; let b = -1;
        for (let i = 0; i < nx; i++) if (body(j * nx + i)) { count++; if (a < 0) a = i; b = i; }
        if (a >= 0) ends.push([x0 + a * s, y0 + j * s], [x0 + (b + 1) * s, y0 + j * s], [x0 + a * s, y0 + (j + 1) * s], [x0 + (b + 1) * s, y0 + (j + 1) * s]);
      }
      const h = hull(ends);
      if (h.length < 4) return null;
      // The smallest rectangle around the hull, along one of its edges.
      let best = null;
      for (let i = 0; i + 1 < h.length; i++) {
        const a = Math.atan2(h[i + 1][1] - h[i][1], h[i + 1][0] - h[i][0]);
        const c = Math.cos(a); const sn = Math.sin(a);
        let u0 = Infinity; let u1 = -Infinity; let v0 = Infinity; let v1 = -Infinity;
        for (const p of h) {
          const u = p[0] * c + p[1] * sn; const v = -p[0] * sn + p[1] * c;
          if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
        }
        const area = (u1 - u0) * (v1 - v0);
        if (!best || area < best.area - 1e-9) best = { c, sn, u0, u1, v0, v1, area };
      }
      const { c, sn, u0, v0 } = best;
      const nu = Math.max(1, Math.ceil((best.u1 - u0) / s)); const nv = Math.max(1, Math.ceil((best.v1 - v0) / s));
      // Per strip across each axis, the body's outer edges.
      const vHi = new Float64Array(nu).fill(-Infinity); const vLo = new Float64Array(nu).fill(Infinity);
      const uHi = new Float64Array(nv).fill(-Infinity); const uLo = new Float64Array(nv).fill(Infinity);
      const uvOf = (k) => { const x = x0 + (k % nx + 0.5) * s; const y = y0 + (Math.floor(k / nx) + 0.5) * s; return [x * c + y * sn, -x * sn + y * c]; };
      const bin = (w, w0, m) => Math.min(m - 1, Math.max(0, Math.floor((w - w0) / s)));
      for (let k = 0; k < n; k++) {
        if (!body(k)) continue;
        const [u, v] = uvOf(k);
        const iu = bin(u, u0, nu); const iv = bin(v, v0, nv);
        if (v > vHi[iu]) vHi[iu] = v; if (v < vLo[iu]) vLo[iu] = v; if (u > uHi[iv]) uHi[iv] = u; if (u < uLo[iv]) uLo[iv] = u;
      }
      if (turn) await turn();
      const xyOf = (u, v) => [u * c - v * sn, u * sn + v * c];
      // Each side: its strips' outer edges as w (outwards larger), the plane where the most of them lie, and its extent.
      const sides = [['v+', vHi, 1, u0], ['v-', vLo, -1, u0], ['u+', uHi, 1, v0], ['u-', uLo, -1, v0]].map(([side, pos, sign, base]) => {
        const list = [];
        for (let i = 0; i < pos.length; i++) if (Number.isFinite(pos[i])) list.push([sign * pos[i], i]);
        list.sort((p, q) => q[0] - p[0]);
        const w = Math.max(FACADE_TOL, 2 * s);
        let top = 0; let most = 0;
        for (let i = 0, j = 0; i < list.length; i++) {
          if (j < i) j = i;
          while (j < list.length && list[j][0] >= list[i][0] - w) j++;
          if (j - i > most) { most = j - i; top = i; }
        }
        const plane = list[top][0] + s / 2;
        let a = Infinity; let b = -Infinity;
        for (let i = top; i < top + most; i++) { if (list[i][1] < a) a = list[i][1]; if (list[i][1] > b) b = list[i][1]; }
        const along = (i) => base + i * s;
        const at = (t) => (side[0] === 'v' ? xyOf(t, sign * plane) : xyOf(sign * plane, t));
        return { side, sign, plane, length: most * s, from: at(along(a)), to: at(along(b + 1)), z: -Infinity };
      });
      // z(S): the highest top − d over the cells inside each plane.
      for (let k = 0; k < n; k++) {
        if (turn && k % 200000 === 199999) await turn();
        const z = topz[k];
        if (z === -Infinity) continue;
        const [u, v] = uvOf(k);
        for (const f of sides) {
          const d = f.plane - f.sign * (f.side[0] === 'v' ? v : u);
          if (d < 0) continue;
          const at = z - Math.max(0, d - s / 2);
          if (at > f.z) f.z = at;
        }
      }
      // The sides in SWEREF 99 TM: each one's ends, its outward direction and its bearing (grid north, clockwise).
      const facades = sides.filter((f) => f.z > -Infinity && f.length > 0).map((f) => {
        const a = toTM(f.from[0], f.from[1]); const b = toTM(f.to[0], f.to[1]);
        const mid = [(f.from[0] + f.to[0]) / 2, (f.from[1] + f.to[1]) / 2];
        const dir = f.side[0] === 'v' ? [-sn * f.sign, c * f.sign] : [c * f.sign, sn * f.sign];
        const m = toTM(mid[0], mid[1]); const o = toTM(mid[0] + dir[0], mid[1] + dir[1]);
        const len = Math.hypot(o[0] - m[0], o[1] - m[1]) || 1;
        const out = [(o[0] - m[0]) / len, (o[1] - m[1]) / len];
        const bearing = Math.round(((Math.atan2(out[0], out[1]) * 180 / Math.PI) + 360) % 360);
        return { side: f.side, bearing, length: r2(f.length), from: a, to: b, out, z: r2(f.z) };
      });
      // The outline: each strip's two ends along u, upper chain forwards and lower backwards, simplified.
      const upper = []; const lower = [];
      for (let i = 0; i < nu; i++) {
        if (!Number.isFinite(vHi[i])) continue;
        upper.push(xyOf(u0 + i * s, vHi[i] + s / 2), xyOf(u0 + (i + 1) * s, vHi[i] + s / 2));
        lower.push(xyOf(u0 + i * s, vLo[i] - s / 2), xyOf(u0 + (i + 1) * s, vLo[i] - s / 2));
      }
      const outline = simplifyRing(upper.concat(lower.reverse()), Math.max(FACADE_TOL, 2 * s)).map((p) => toTM(p[0], p[1]));
      return { facades, outline, compound: count * s * s < COMPOUND * best.area };
    }
    /** An open line simplified to within eps metres (Ramer–Douglas–Peucker). @param {number[][]} pts @param {number} eps */
    function simplifyLine(pts, eps) {
      if (pts.length < 3) return pts.slice();
      const a = pts[0]; const b = pts[pts.length - 1];
      let far = -1; let at = 0;
      for (let i = 1; i < pts.length - 1; i++) { const d = toSegment(pts[i], a, b); if (d > far) { far = d; at = i; } }
      if (far <= eps) return [a, b];
      return simplifyLine(pts.slice(0, at + 1), eps).slice(0, -1).concat(simplifyLine(pts.slice(at), eps));
    }
    /** A ring (open, its points in order) simplified to within eps metres, closed. @param {number[][]} pts @param {number} eps */
    function simplifyRing(pts, eps) {
      if (pts.length < 3) return [];
      let q = 0; let far = -1;
      for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > far) { far = d; q = i; } }
      const one = simplifyLine(pts.slice(0, q + 1), eps); const two = simplifyLine(pts.slice(q).concat([pts[0]]), eps);
      const ring = one.slice(0, -1).concat(two.slice(0, -1));
      return ring.length >= 3 ? ring.concat([ring[0]]) : [];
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
    /**
     * The gross area (bruttoarea) from the storeys seen from above: all of them, and those not wholly under the ground; null when
     * the parts name no storey (a model of one storey still names it). @param {Array<{name: string, gross: number, top: number}>} storeys
     * @param {number} gz the ground in the model's heights
     */
    function grossOf(storeys, gz) {
      const named = storeys.filter((st) => st.name);
      if (!named.length) return null;
      const sum = (list) => r2(list.reduce((a, st) => a + st.gross, 0));
      return { all: sum(named), above: sum(named.filter((st) => st.top > gz + SLACK)), storeys: named.length };
    }
    const lower = (row) => [row.formulering, row.kategori, row.underkategori].map(str).join(' ').toLowerCase();
    const numberIn = (v) => { const n = Number(String(v === null || v === undefined ? '' : v).trim().replace(/\s/g, '').replace(',', '.')); return String(v === null || v === undefined ? '' : v).trim() && Number.isFinite(n) ? n : null; };
    /**
     * A height provision with a number (P3): what it measures (nock: the ridge, total: the highest point, byggnad: the building
     * height, other), its bound (max, min, exact) and its value above the ground (`height`) or over the zero plane (`absolute`);
     * null for a provision of another kind or without a number. The highest height is read as viz/plan-3d reads it for the volumes.
     * @param {any} row @returns {{measure: string, bound: 'max'|'min'|'exact', height: number|null, absolute: number|null}|null}
     */
    function heightRuleOf(row) {
      const text = lower(row);
      if (!/höjd/.test(text) || /takvinkel|lutning|våning|fri höjd|frihöjd|markens höjd|marknivå|schakt|fyllning|rumshöjd|takfot|bjälklag/.test(text)) return null;
      const measure = /nockhöjd/.test(text) ? 'nock' : /totalhöjd/.test(text) ? 'total' : /byggnadshöjd/.test(text) ? 'byggnad' : 'other';
      const kind = str(row.vardetyp).toLowerCase();
      const bound = /lägsta|minsta/.test(text) || /min/.test(kind) ? 'min' : /exakt/.test(text) || /exakt/.test(kind) ? 'exact' : 'max';
      if (bound === 'max') { const h = plan3d.heightOf(row); return h.height === null && h.absolute === null ? null : { measure, bound, height: h.height, absolute: h.absolute }; }
      const values = str(row.varde).split(';').map(numberIn).filter((v) => v !== null);
      if (!values.length) { const m = text.match(/([+-]?\s?\d+(?:[.,]\d+)?)\s*(?:m\b|meter)/); if (m) values.push(numberIn(m[1])); }
      if (!values.length) return null;
      const v = bound === 'min' ? Math.min(...values) : values[0];
      const absolute = /nollplan|över havet|\+\s?\d/.test(text);
      return absolute ? { measure, bound, height: null, absolute: v } : v > 0 && v < 1000 ? { measure, bound, height: v, absolute: null } : null;
    }
    /** A pitch provision: {bound: max|min, degrees}, or null. @param {any} row */
    function pitchRuleOf(row) {
      const text = lower(row);
      if (!/takvinkel|taklutning/.test(text)) return null;
      const bound = /minsta|lägsta/.test(text) ? 'min' : /största|högsta/.test(text) ? 'max' : null;
      if (!bound) return null;
      let v = numberIn(str(row.varde).split(';')[0]);
      if (v === null) { const m = /(\d+(?:[.,]\d+)?)\s*(?:grader|°)/.exec(text); v = m ? numberIn(m[1]) : null; }
      return v !== null && v >= 0 && v <= 90 ? { bound, degrees: v } : null;
    }
    /** A gross area provision: {bound, m2|percent, above: only above the ground}, or null. @param {any} row */
    function grossRuleOf(row) {
      const text = lower(row);
      if (!/bruttoarea/.test(text)) return null;
      const bound = /minsta/.test(text) ? 'min' : 'max';
      const above = /ovan mark/.test(text);
      const unit = str(row.enhet).toLowerCase();
      const v = numberIn(str(row.varde).split(';')[0]);
      if (v !== null && v > 0) return /%|procent/.test(unit + ' ' + text) && !/m2|m²/.test(unit) ? { bound, percent: v, above } : { bound, m2: v, above };
      const pct = /(\d+(?:[.,]\d+)?)\s*(?:%|procent)/.exec(text);
      if (pct) return { bound, percent: numberIn(pct[1]), above };
      const m2 = /(\d+(?:[.,]\d+)?)\s*(?:m2|m²|kvadratmeter)/.exec(text);
      return m2 ? { bound, m2: numberIn(m2[1]), above } : null;
    }
    /**
     * A placement provision with a least distance to the property boundary ("Byggnad ska placeras minst 4,5 meter från
     * fastighetsgräns", "… får inte placeras närmare fastighetsgräns än 4 meter"): {least: metres}, or null. @param {any} row
     */
    function boundaryRuleOf(row) {
      const text = lower(row);
      if (!/fastighetsgräns|tomtgräns/.test(text) || !/minst|närmare/.test(text)) return null;
      let v = numberIn(str(row.varde).split(';')[0]);
      if (v === null) { const m = /(\d+(?:[.,]\d+)?)\s*(?:m\b|meter)/.exec(text); v = m ? numberIn(m[1]) : null; }
      return v !== null && v >= 0 && v < 1000 ? { least: v } : null;
    }
    /** The distance from a point to a segment. @param {number[]} p @param {number[]} q @param {number[]} r */
    function toSegment(p, q, r) {
      const dx = r[0] - q[0]; const dy = r[1] - q[1]; const l2 = dx * dx + dy * dy;
      const k = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - q[0]) * dx + (p[1] - q[1]) * dy) / l2)) : 0;
      return Math.hypot(p[0] - q[0] - k * dx, p[1] - q[1] - k * dy);
    }
    /** Whether two segments cross. */
    function crosses(a, b, c, d) {
      const side = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
      return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
    }
    /**
     * The least distance between two lines of points (closed rings or open lines), 0 where they cross, or null.
     * @param {number[][]} a @param {number[][]} b @returns {number|null}
     */
    function edgeDistance(a, b) {
      let best = Infinity;
      for (let i = 0; i + 1 < a.length; i++) for (let j = 0; j + 1 < b.length; j++) if (crosses(a[i], a[i + 1], b[j], b[j + 1])) return 0;
      for (const [x, y] of [[a, b], [b, a]]) for (const p of x) for (let i = 0; i + 1 < y.length; i++) best = Math.min(best, toSegment(p, y[i], y[i + 1]));
      return Number.isFinite(best) ? best : null;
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

    /** A date's day (yyyy-mm-dd) or ''. @param {any} v */
    const dayOf = (v) => (/^\d{4}-\d{2}-\d{2}/.test(str(v)) ? str(v).slice(0, 10) : '');
    /**
     * Which rules a plan's heights are measured by (utredning rules 1 and 16): ÄPBF 9 § when the plan was begun before
     * 2011-05-02 (or gained legal force before it), else PBF 1 kap. 3 § (the measuring is the same); and whether BFS 2020:5 holds
     * (begun from 2022-01-01), where nockhöjd and totalhöjd are measured from the ground's mean level without the six-metre rule.
     * @param {any} facts the plan's facts (datumPaborjat, datumLagakraft) @returns {{regime: 'apbf'|'pbf'|null, bfs2020: boolean|null}}
     */
    function regimeOf(facts) {
      const started = dayOf(facts && facts.datumPaborjat); const inForce = dayOf(facts && facts.datumLagakraft);
      const old = (started && started < '2011-05-02') || (inForce && inForce < '2011-05-02');
      return {
        regime: old ? 'apbf' : started ? 'pbf' : null,
        bfs2020: started ? started >= '2022-01-01' : inForce && inForce < '2022-01-01' ? false : null,
      };
    }
    /**
     * The ground's mean level beside a building (PBF 1 kap. 3 §; utredning rules 11–12): the mean of the terrain along its outline,
     * weighted by length, with the mean at its corners (the four-corner method) beside it, and the lowest and highest point.
     * @param {number[][]} ring closed, SWEREF 99 TM @param {(e: number, n: number) => number|null} groundAt
     * @returns {{mean: number|null, corners: number|null, min: number|null, max: number|null, n: number, missing: number}}
     */
    function levelAlong(ring, groundAt) {
      let per = 0;
      for (let i = 0; i + 1 < ring.length; i++) per += Math.hypot(ring[i + 1][0] - ring[i][0], ring[i + 1][1] - ring[i][1]);
      const step = Math.max(LEVEL_STEP, per / LEVEL_MAX);
      let sum = 0; let weight = 0; let min = Infinity; let max = -Infinity; let n = 0; let missing = 0;
      for (let i = 0; i + 1 < ring.length; i++) {
        const a = ring[i]; const b = ring[i + 1]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const m = Math.max(1, Math.ceil(len / step));
        for (let t = 0; t < m; t++) {
          const f = (t + 0.5) / m; const g = groundAt(a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1]));
          if (!Number.isFinite(g)) { missing++; continue; }
          sum += /** @type {number} */ (g) * len / m; weight += len / m; n++;
          if (g < min) min = g; if (g > max) max = g;
        }
      }
      const at = ring.slice(0, -1).map((p) => groundAt(p[0], p[1])).filter((g) => Number.isFinite(g));
      return { mean: weight ? r2(sum / weight) : null, corners: at.length ? r2(at.reduce((p, q) => p + q, 0) / at.length) : null, min: n ? r2(min) : null, max: n ? r2(max) : null, n, missing };
    }
    /**
     * The levels a height is measured from, and the facades it is measured against (PLAN 30 a): the ground's mean level beside the
     * building, how near the building stands to allmän plats and that place's mean level opposite it (the six-metre rule, PBF
     * 1 kap. 3 §: the level along the boundary where lines square to the facade reach it), each facade's distance to allmän plats,
     * and the facade suggested as the one the height is measured against: a long side facing allmän plats, else the nearer, else
     * the higher (utredning rule 8); always for a person to judge.
     * @param {any} building buildingOf @param {any[]} allman the plan's allmän plats areas @param {any} o check's options
     */
    function levelsOf(building, allman, o) {
      const inAllman = (x, y) => allman.some((a) => inArea(a, x, y));
      // Where a line out from a point meets allmän plats, within PROBE: its distance, and the point just inside it.
      const meet = (p, out) => {
        for (let d = 0.5; d <= PROBE; d += 0.5) {
          if (!inAllman(p[0] + out[0] * d, p[1] + out[1] * d)) continue;
          let lo = d - 0.5; let hi = d;
          for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2; if (inAllman(p[0] + out[0] * mid, p[1] + out[1] * mid)) hi = mid; else lo = mid; }
          return { d: hi, at: [p[0] + out[0] * (hi + 0.05), p[1] + out[1] * (hi + 0.05)] };
        }
        return null;
      };
      const along = (f, t) => [f.from[0] + t * (f.to[0] - f.from[0]), f.from[1] + t * (f.to[1] - f.from[1])];
      const facades = (building.facades || []).map((f) => {
        const hits = [0.25, 0.5, 0.75].map((t) => meet(along(f, t), f.out)).filter(Boolean);
        return Object.assign({}, f, { street: hits.length ? r2(Math.min(...hits.map((x) => x.d))) : null });
      });
      // The long sides, or all four when they are about as long (within 10 %).
      const longest = Math.max(0, ...facades.map((f) => f.length));
      const square = facades.every((f) => f.length >= 0.9 * longest);
      const candidates = facades.filter((f) => square || f.length >= 0.9 * longest);
      const facing = candidates.filter((f) => f.street !== null).sort((p, q) => p.street - q.street || q.length - p.length);
      const pick = facing.length ? facing[0] : candidates.slice().sort((p, q) => q.z - p.z || q.length - p.length)[0] || null;
      const why = !pick ? null : facing.length ? 'street' : 'high';
      // The ground's mean level beside the building, on its body's outline (else the building area's).
      const ring = building.outline && building.outline.length >= 4 ? building.outline : building.ring || [];
      const terrain = !!(o.groundAt && ring.length >= 4 && building.z0 !== null && building.z0 !== undefined);
      const level = terrain ? levelAlong(ring, /** @type {any} */ (o.groundAt)) : null;
      const from = level && level.mean !== null ? 'terrain' : 'model';
      // How near allmän plats the building's outer edge is, and that place's level opposite the nearest facades.
      let near = null;
      for (const a of allman) for (const rings of a.polys) { const d = edgeDistance(building.ring || [], rings[0]); if (d !== null && (near === null || d < near)) near = d; }
      if (near !== null) near = r2(near);
      let street = null;
      if (from === 'terrain' && near !== null && near < SIX) {
        const least = Math.min(...facades.filter((f) => f.street !== null).map((f) => f.street));
        const sum = [0, 0];
        for (const f of facades.filter((x) => x.street !== null && x.street <= least + 1)) {
          const len = Math.hypot(f.to[0] - f.from[0], f.to[1] - f.from[1]); const m = Math.max(2, Math.min(100, Math.ceil(len / LEVEL_STEP)));
          for (let t = 0; t < m; t++) {
            const hit = meet(along(f, (t + 0.5) / m), f.out);
            const g = hit ? /** @type {any} */ (o.groundAt)(hit.at[0], hit.at[1]) : null;
            if (Number.isFinite(g)) { sum[0] += g; sum[1]++; }
          }
        }
        if (sum[1]) street = r2(sum[0] / sum[1]);
      }
      const spread = level && level.mean !== null && level.corners !== null ? r2(Math.abs(level.mean - level.corners)) : null;
      return Object.assign({ from, level, spread, near, street, facades, facade: pick ? facades.indexOf(pick) : -1, why, compound: !!building.compound }, regimeOf(o.plan));
    }

    /**
     * The building checked against the plan's rows.
     * @param {any} building buildingOf @param {any[]} rows the plan's rows @param {{entryOf?: (row: any) => any, groundAt?: ((e: number, n: number) => number|null)|null, parcels?: {rings: number[][][], accuracy: number|null, sources: string[]}|null, regulation?: boolean, plan?: any}} [o]
     *   `parcels` the property boundaries near the building in SWEREF 99 TM, with the largest accuracy their sources give (null
     *   when one does not give it)
     *   `groundAt` the terrain's absolute height at a point in SWEREF 99 TM (the plan's 3D view read it), else null
     *   `regulation` the plan is area regulations: the building outside their areas is no finding, since they regulate only where
     *   they lie, and a use is the main feature of the use that the board weighs (unknown), never kvartersmark to pass or fail
     *   `plan` the plan's facts, whose dates say which rules its heights are measured by (regimeOf)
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
      if (!o.regulation && outside / n >= TOUCH) findings.push({ check: 'outside', status: 'fail', rows: [], share: r2(outside / n), text: '', by: byOf('outside') });
      for (const a of touched(uses)) {
        // A combination with kvartersmark in it may be built on (the distribution is the property provisions' to say).
        const form = a.rows.some((r) => pg.formOf(r) === 'kvarter') ? 'kvarter' : pg.formOf(a.row);
        if (o.regulation) { findings.push({ check: 'use', status: 'unknown', form, regulation: true, rows: a.rows, share: r2(share(a)), text: a.rows.map(text).join(', '), by: null }); continue; }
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
      // ---- height: from the ground's mean level beside the building (the terrain), or from allmän plats's level when the building
      // stands within six metres of it, else from the model's own lowest point; byggnadshöjd against the suggested facade.
      const allman = uses.filter((a) => a.rows.every((r) => pg.formOf(r) === 'allman'));
      const lv = levelsOf(building, allman, o);
      const from = lv.from;
      const groundAbs = from === 'terrain' ? /** @type {any} */ (lv.level).mean : null;
      // Within six metres of allmän plats: for byggnadshöjd always, for nockhöjd and totalhöjd only in a plan older than BFS 2020:5.
      const sixMetre = lv.near !== null && lv.near < SIX;
      const refOf = (measure) => {
        const applies = sixMetre && (measure === 'byggnad' || lv.bfs2020 === false);
        const street = applies && lv.street !== null;
        return { from: from === 'model' ? 'model' : street ? 'street' : 'mean', level: from === 'model' ? null : street ? lv.street : groundAbs, mean: groundAbs, corners: lv.level ? lv.level.corners : null,
          street: lv.street, near: lv.near, sixMetre, applies, bfs2020: lv.bfs2020 };
      };
      // A height in metres over the reference: absolute when the model gives its elevation and the terrain is read.
      const over = (zModel, ref) => (ref.level !== null && building.z0 !== null && building.z0 !== undefined ? r2(building.z0 + zModel - ref.level) : r2(zModel - building.base));
      // The uncertainty a height over its limit may lie within: how much the mean level and the corners' level differ (rule 22).
      const within = lv.spread !== null && lv.spread > SLACK ? lv.spread : 0;
      const assumeOf = (measure, ref) => [
        'regime.' + (lv.regime || 'unknown'),
        from === 'terrain' ? 'existing' : null,
        lv.spread !== null && lv.spread > LEVEL_SPREAD ? 'spread' : null,
        measure === 'byggnad' && lv.compound ? 'compound' : null,
        measure === 'byggnad' ? 'fittings' : null,
        measure !== 'byggnad' && ref.applies && from === 'terrain' ? 'six.old' : null,
        measure !== 'byggnad' && sixMetre && lv.bfs2020 === null && from === 'terrain' ? 'six.unknown' : null,
        'own',
      ].filter(Boolean);
      for (const a of touched(uses.concat(props))) {
        const rule = heightRuleOf(a.row);
        if (!rule) continue;
        const ref = refOf(rule.measure);
        const front = rule.measure === 'byggnad' && lv.facade >= 0 ? lv.facades[lv.facade] : null;
        const top = front ? front.z : building.top;
        const overGround = over(top, ref);
        // The storeys in the area whose top is over the limit, by how far each storey's top lies below the building's.
        const inIt = new Set(((byOf(a) || { storeys: [] }).storeys).map((s) => s.name));
        const overBy = (limit, valueOf) => (building.storeys || []).filter((s) => inIt.has(s.name)).map((s) => ({ name: s.name, value: valueOf(s) })).filter((s) => s.value !== null && s.value > limit + SLACK);
        // The ridge is the roof's top; without a roof the building's top stands for it (said).
        const ridge = rule.measure === 'nock' && building.roofTop !== null && building.roofTop !== undefined;
        const measured = ridge ? 'roof' : 'top';
        const drop = ridge ? building.top - building.roofTop : 0;
        // A height of no named kind (and byggnadshöjd without facades) is at most the highest point: over a highest limit it is
        // unknown, and under a least one it fails; it is never told as met when only the top is known. Past its limit by less than
        // the uncertainty a height is unknown too (rule 22).
        const upper = rule.measure === 'other' || (rule.measure === 'byggnad' && !front);
        const verdict = (value, limit, near) => {
          if (value === null) return 'unknown';
          const high = value > limit + SLACK; const low = value < limit - SLACK;
          const close = (high && value <= limit + SLACK + near) || (low && value >= limit - SLACK - near);
          if (rule.bound === 'max') return high ? (upper || close ? 'unknown' : 'fail') : 'ok';
          if (rule.bound === 'min') return low ? (close ? 'unknown' : 'fail') : upper ? 'unknown' : 'ok';
          return high || low ? ((upper && high) || close ? 'unknown' : 'fail') : upper ? 'unknown' : 'ok';
        };
        const base = { rows: [a.row], measure: rule.measure, bound: rule.bound, measured: rule.measure === 'nock' ? measured : rule.measure === 'byggnad' && front ? 'facade' : 'top', text: text(a.row) };
        if (rule.height !== null) {
          const value = r2(overGround - drop);
          const status = verdict(value, rule.height, within);
          const extra = { reference: ref, within: status === 'unknown' && !upper ? within : 0, assume: assumeOf(rule.measure, ref) };
          if (front) Object.assign(extra, { facade: lv.facade, why: lv.why, facades: lv.facades.map((f) => ({ bearing: f.bearing, length: f.length, street: f.street, value: over(f.z, ref) })) });
          findings.push(Object.assign({ check: 'height', status, value, limit: rule.height, ground: from, storeys: status === 'fail' && rule.bound !== 'min' && !front ? overBy(rule.height, (s) => r2(overGround - (building.top - s.top))) : [] }, base, extra));
        }
        if (rule.absolute !== null) {
          const top = ridge ? building.roofTopAbs : building.topAbs;
          const value = top === null || top === undefined ? null : top;
          const status = verdict(value, rule.absolute, 0);
          findings.push(Object.assign({ check: 'absolute', status, value, limit: rule.absolute, storeys: status === 'fail' && rule.bound !== 'min' ? overBy(rule.absolute, (s) => s.topAbs) : [] }, base));
        }
      }
      // ---- the roof's pitch.
      for (const a of touched(uses.concat(props))) {
        const rule = pitchRuleOf(a.row);
        if (!rule) continue;
        const p = building.pitch;
        const value = p ? (rule.bound === 'max' ? p.max : p.min) : null;
        const status = value === null ? 'unknown' : rule.bound === 'max' ? (value <= rule.degrees + PITCH_SLACK ? 'ok' : 'fail') : (value >= rule.degrees - PITCH_SLACK ? 'ok' : 'fail');
        findings.push({ check: 'pitch', status, rows: [a.row], bound: rule.bound, value, limit: rule.degrees, text: text(a.row) });
      }
      // ---- the least distance to the property boundary, within the source's accuracy unknown.
      for (const a of touched(props)) {
        const rule = boundaryRuleOf(a.row);
        if (!rule) continue;
        const parcels = o.parcels && o.parcels.rings.length ? o.parcels : null;
        let value = null;
        if (parcels && building.ring.length >= 4) {
          for (const ring of parcels.rings) { const d = edgeDistance(building.ring, ring); if (d !== null && (value === null || d < value)) value = d; }
          if (value !== null) value = r2(value);
        }
        const acc = parcels && parcels.accuracy !== null && parcels.accuracy !== undefined ? parcels.accuracy : 0;
        const status = value === null ? 'unknown' : value + acc < rule.least - SLACK ? 'fail' : value - acc >= rule.least - SLACK ? 'ok' : 'unknown';
        findings.push({ check: 'boundary', status, rows: [a.row], value, limit: rule.least, accuracy: parcels ? parcels.accuracy : null, sources: parcels ? parcels.sources : [], text: text(a.row) });
      }
      // ---- the gross area, its share of the building in the area.
      for (const a of touched(props)) {
        const rule = grossRuleOf(a.row);
        if (!rule) continue;
        const g = building.gross;
        const value = g ? r2(share(a) * (rule.above ? g.above : g.all)) : null;
        const limit = rule.m2 !== undefined ? rule.m2 : r2((rule.percent / 100) * a.area);
        const status = value === null ? 'unknown' : rule.bound === 'max' ? (value <= limit + 0.5 ? 'ok' : 'fail') : (value >= limit - 0.5 ? 'ok' : 'fail');
        findings.push({ check: 'gross', status, rows: [a.row], bound: rule.bound, above: rule.above, value, limit, percent: rule.percent === undefined ? null : rule.percent, text: text(a.row) });
      }
      // ---- building area in an area with Största byggnadsarea.
      for (const a of touched(props)) {
        const lim = buildingAreaLimit(a.row);
        if (!lim) continue;
        const built = r2(share(a) * building.area);
        const limit = lim.m2 !== undefined ? lim.m2 : r2((lim.percent / 100) * a.area);
        findings.push({ check: 'area', status: built <= limit + 0.5 ? 'ok' : 'fail', rows: [a.row], value: built, limit, percent: lim.percent === undefined ? null : lim.percent, text: text(a.row), by: byOf(a) });
      }
      return { findings, samples: pts.length, ground: { from, height: groundAbs }, levels: lv };
    }

    /**
     * Whether a plan is area regulations (områdesbestämmelser) by its type or name: they bind in what they regulate where no
     * detailed plan does (PBL 4 kap. 41–42 §§), and give the main features of the use, not kvartersmark. @param {any} facts the plan's
     */
    const isRegulation = (facts) => /omr[aå]desbest/i.test(`${str(facts && facts.typ)} ${str(facts && facts.namn)}`);

    return { SAMPLES, CANTILEVER, EAVE, HIGH_TOP, HIGH_REACH, LOW_PART, BODY, SIX, isRegulation, regimeOf, levelAlong, levelsOf, placementOf, hull, roofIdsOf, externalSpacesOf, buildingOf, areaOf, samplesIn, buildingAreaLimit, undergroundCounts, heightRuleOf, pitchRuleOf, grossRuleOf, grossOf, boundaryRuleOf, edgeDistance, check };
  });
})();

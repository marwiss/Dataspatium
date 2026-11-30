// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A building (an IFC model) checked against a detailed plan (F169 d, PLAN 19): pure logic over the model's points and the plan's
 * rows. The model is placed by its georeference: IfcMapConversion (eastings, northings, the X axis's direction, the scale and the
 * orthogonal height, data/photo-camera.northOf) in a SWEREF 99 grid, else IfcSite's reference latitude, longitude and elevation with
 * the model's true north. Its footprint is the convex hull of its elements' points seen from above (what stands on the ground and
 * what hangs over it; a building with courtyards or an L shape gets the hull, which errs towards a finding); its height the top of
 * its highest element, absolute (RH 2000 as the plan's heights) when the model gives its elevation, else above its own lowest point.
 *
 * The footprint is sampled on a grid (at most SAMPLES points) and each point looked up in the plan's areas, in SWEREF 99 TM:
 * - placement: on kvartersmark, not on allmän plats or a water area, not on prickmark (marken får inte förses med byggnad), and
 *   inside the plan;
 * - height: the top over the ground at most each area's highest height (nockhöjd, totalhöjd, byggnadshöjd; viz/plan-3d.heightOf
 *   reads them), and at most an absolute height (+NN,N over the zero plane); the ground from the terrain the plan's 3D view read,
 *   else the model's own lowest point, said as an assumption;
 * - building area: the part of the footprint in an area with Största byggnadsarea at most its value in m², or its share in % of
 *   the area (the property is not in the plan: the area stands for it, said so).
 * Each finding has its status (ok, fail, unknown), the provision's rows and the numbers.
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
     * The building from its points in its own coordinates [x, y, z]: its footprint in SWEREF 99 TM (and in degrees for the maps),
     * its area, its lowest and highest point, absolute where the placement gives the model's elevation.
     * @param {ArrayLike<number>} xyz flat x, y, z, … @param {{toTM: Function, z0: number|null}} place
     */
    function buildingOf(xyz, place) {
      const seen = new Set(); const pts = [];
      let zMin = Infinity; let zMax = -Infinity;
      for (let i = 0; i + 2 < xyz.length; i += 3) {
        const x = xyz[i]; const y = xyz[i + 1]; const z = xyz[i + 2];
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
        if (z < zMin) zMin = z; if (z > zMax) zMax = z;
        const k = Math.round(x * 20) + ',' + Math.round(y * 20);
        if (!seen.has(k)) { seen.add(k); pts.push(place.toTM(x, y)); }
      }
      const ring = hull(pts);
      const area = Math.abs(pg.ringArea(ring));
      const toLonLat = (p) => geo.swerefToWgs84(p[0], p[1]);
      return {
        ring, area: r2(area), ringLonLat: ring.map(toLonLat), base: zMin, top: zMax, height: r2(zMax - zMin),
        baseAbs: place.z0 === null || place.z0 === undefined ? null : r2(place.z0 + zMin), topAbs: place.z0 === null || place.z0 === undefined ? null : r2(place.z0 + zMax),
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
      const areas = rows.filter((r) => r.objekttyp === 'anvandning' || r.objekttyp === 'egenskap' || r.objekttyp === 'planomrade').map(areaOf).filter(Boolean);
      const uses = areas.filter((a) => a.row.objekttyp === 'anvandning');
      const props = areas.filter((a) => a.row.objekttyp === 'egenskap');
      const pts = samplesIn(building.ring, SAMPLES);
      const n = pts.length || 1;
      const hits = new Map();
      const count = (a) => hits.set(a, (hits.get(a) || 0) + 1);
      let outside = 0;
      for (const [x, y] of pts) {
        let any = false;
        for (const a of uses) if (inArea(a, x, y)) { count(a); any = true; }
        for (const a of props) if (inArea(a, x, y)) count(a);
        if (!any) outside++;
      }
      const share = (a) => (hits.get(a) || 0) / n;
      const touched = (list) => list.filter((a) => share(a) >= TOUCH);
      const findings = [];
      const text = (r) => [pg.subscript(r.beteckning), str(r.formulering)].filter(Boolean).join(' ');
      // ---- placement
      if (outside / n >= TOUCH) findings.push({ check: 'outside', status: 'fail', rows: [], share: r2(outside / n), text: '' });
      for (const a of touched(uses)) {
        const form = pg.formOf(a.row);
        findings.push({ check: 'use', status: form === 'kvarter' ? 'ok' : 'fail', form, rows: [a.row], share: r2(share(a)), text: text(a.row) });
      }
      for (const a of touched(props)) if (pg.patternOf(a.row, entryOf(a.row)) === 'prick') findings.push({ check: 'prick', status: 'fail', rows: [a.row], share: r2(share(a)), text: text(a.row) });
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
        if (h.height !== null) findings.push({ check: 'height', status: overGround <= h.height + SLACK ? 'ok' : 'fail', rows: [a.row], value: overGround, limit: h.height, ground: from, text: text(a.row) });
        if (h.absolute !== null) findings.push({ check: 'absolute', status: building.topAbs === null ? 'unknown' : building.topAbs <= h.absolute + SLACK ? 'ok' : 'fail', rows: [a.row], value: building.topAbs, limit: h.absolute, text: text(a.row) });
      }
      // ---- building area in an area with Största byggnadsarea.
      for (const a of touched(props)) {
        const lim = buildingAreaLimit(a.row);
        if (!lim) continue;
        const built = r2(share(a) * building.area);
        const limit = lim.m2 !== undefined ? lim.m2 : r2((lim.percent / 100) * a.area);
        findings.push({ check: 'area', status: built <= limit + 0.5 ? 'ok' : 'fail', rows: [a.row], value: built, limit, percent: lim.percent === undefined ? null : lim.percent, text: text(a.row) });
      }
      return { findings, samples: pts.length, ground: { from, height: groundAbs } };
    }

    return { SAMPLES, placementOf, hull, buildingOf, areaOf, samplesIn, buildingAreaLimit, check };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's place on the map (Placera på kartan, phase 3 c, B-106, the plan's E6): pure logic over the model's STEP text and the
 * person's numbers. IfcMapConversion carries the model's own coordinates (metres, the points the 3D view gives) to a projected
 * system: eastings and northings of the origin, the X axis turned `rotation` degrees counter-clockwise from grid east; its Scale is
 * the file's length unit in metres, never a fitted factor, so the model's metres are the map's metres. The inpassning (`fit`) finds
 * the rotation and the origin from points measured on the site, by least squares with the scale held at 1, and tells each point's
 * residual; the meridian convergence (`convergence`) says how far grid north is from true north at the origin; the checks
 * (`checks`) read the georeference the file has: its level (LoGeoRef 50 with a map conversion, 20 with the site's latitude and
 * longitude alone), one conversion per parent context with the same values (bSI rule GRF001), a Scale that is the unit's, and a
 * building near its origin (Praxi). Nothing is fetched or written here; the step is set_site.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/georef', ['data/geo', 'data/photo-camera'], (geo, camera) => {
    const DEG = Math.PI / 180;
    /** Metres from its origin past which a building is far from it (Praxi: the building near the origin). */
    const FAR = 1000;
    /** A Scale this close to the unit's, but not equal, looks like a grid scale factor (0.9996 in SWEREF 99 TM). */
    const GRID_FACTOR = 0.01;
    /** The projected systems the app converts (data/geo), not Web Mercator, which is no system to build in. */
    const SYSTEMS = geo.SYSTEMS.filter((x) => x.value !== '3857');
    /** An angle in (-180, 180]. */
    const wrap = (a) => { const x = ((((a + 180) % 360) + 360) % 360) - 180; return x === -180 ? 180 : x; };
    /** A bearing in [0, 360). */
    const bearing = (a) => ((a % 360) + 360) % 360;
    const finite = (...v) => v.every((x) => typeof x === 'number' && Number.isFinite(x));

    /**
     * A model point on the map. @param {{eastings: number, northings: number, rotation: number}} place @param {number} x @param {number} y
     * @returns {number[]} [eastings, northings]
     */
    function toMap(place, x, y) {
      const r = place.rotation * DEG;
      return [place.eastings + Math.cos(r) * x - Math.sin(r) * y, place.northings + Math.sin(r) * x + Math.cos(r) * y];
    }
    /** A map point in the model. @param {{eastings: number, northings: number, rotation: number}} place @param {number} e @param {number} n */
    function fromMap(place, e, n) {
      const r = place.rotation * DEG; const de = e - place.eastings; const dn = n - place.northings;
      return [Math.cos(r) * de + Math.sin(r) * dn, -Math.sin(r) * de + Math.cos(r) * dn];
    }
    /** The bearing of the model's +Y (project north) clockwise from grid north, for a rotation, and back. @param {number} rotation */
    const bearingOf = (rotation) => bearing(-rotation);
    /** @param {number} b a bearing of project north */
    const rotationOf = (b) => wrap(-b);

    /**
     * Inpassning: the rotation and the origin that carry the model's points onto points measured on the map, by least squares with
     * the scale held at 1, with the scale a similarity fit would give (far from 1 means a point is wrong or the units differ), each
     * pair's residual in metres and their root mean square. Null with fewer than two whole pairs or model points that coincide.
     * @param {Array<{x: number, y: number, e: number, n: number}>} pairs
     * @returns {{rotation: number, eastings: number, northings: number, scale: number, residuals: number[], rms: number}|null}
     */
    function fit(pairs) {
      const ps = (pairs || []).filter((p) => p && finite(p.x, p.y, p.e, p.n));
      if (ps.length < 2) return null;
      const k = ps.length;
      const mean = (key) => ps.reduce((s, p) => s + p[key], 0) / k;
      const mx = mean('x'); const my = mean('y'); const me = mean('e'); const mn = mean('n');
      let a = 0; let b = 0; let q = 0;
      for (const p of ps) {
        const x = p.x - mx; const y = p.y - my; const e = p.e - me; const n = p.n - mn;
        a += x * e + y * n; b += x * n - y * e; q += x * x + y * y;
      }
      if (q < 1e-6) return null;
      const r = Math.atan2(b, a); const cos = Math.cos(r); const sin = Math.sin(r);
      const eastings = me - (cos * mx - sin * my); const northings = mn - (sin * mx + cos * my);
      const residuals = ps.map((p) => Math.hypot(eastings + cos * p.x - sin * p.y - p.e, northings + sin * p.x + cos * p.y - p.n));
      const rms = Math.sqrt(residuals.reduce((s, d) => s + d * d, 0) / k);
      return { rotation: r / DEG, eastings, northings, scale: Math.hypot(a, b) / q, residuals, rms };
    }

    /**
     * The meridian convergence at a map point: the bearing of grid north from true north in degrees (positive east of the central
     * meridian), from the system's own conversion (data/geo); null for a system the app cannot convert.
     * @param {string} crs such as EPSG:3006 @param {number} e @param {number} n
     */
    function convergence(crs, e, n) {
      if (!finite(e, n)) return null;
      const p = geo.toWgs84({ type: 'Point', coordinates: [e, n] }, crs);
      const q = geo.toWgs84({ type: 'Point', coordinates: [e, n + 100] }, crs);
      if (!p || !q) return null;
      const [lon1, lat1] = p.coordinates; const [lon2, lat2] = q.coordinates;
      const dLon = (lon2 - lon1) * DEG; const f1 = lat1 * DEG; const f2 = lat2 * DEG;
      return wrap(Math.atan2(Math.sin(dLon) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dLon)) / DEG);
    }
    /** A map point in WGS 84 ([longitude, latitude]), or null. @param {string} crs @param {number} e @param {number} n */
    function lonLatOf(crs, e, n) {
      const p = finite(e, n) ? geo.toWgs84({ type: 'Point', coordinates: [e, n] }, crs) : null;
      return p ? p.coordinates.slice(0, 2) : null;
    }

    /** The arguments of each entity of a class in a STEP text. @param {string} s @param {string} cls */
    function entities(s, cls) {
      const out = []; const re = new RegExp('=\\s*' + cls + '\\s*\\(([^;]*)\\)\\s*;', 'gi');
      for (let m = re.exec(s); m; m = re.exec(s)) out.push(m[1].split(',').map((x) => x.trim()));
      return out;
    }
    /** The file's length unit in metres (an SI metre with its prefix), or null for another unit. @param {string} s */
    function unitOf(s) {
      const m = /IFCSIUNIT\s*\(\s*\*\s*,\s*\.LENGTHUNIT\.\s*,\s*(\$|\.[A-Z]+\.)\s*,\s*\.METRE\.\s*\)/i.exec(s);
      if (!m) return null;
      return { $: 1, '.MILLI.': 0.001, '.CENTI.': 0.01, '.DECI.': 0.1, '.KILO.': 1000 }[m[1].toUpperCase()] || null;
    }

    /**
     * The georeference a model has, and what is wrong with it. Each finding is {code, level: 'ok'|'warn', …values}:
     * - `map` (ok): a map conversion to a projected system, LoGeoRef 50, with its crs, eastings, northings, height and rotation;
     * - `site` (warn): the site's latitude and longitude alone, LoGeoRef 20; `none` (warn): no place at all;
     * - `contexts` (warn): not one conversion per parent representation context, or conversions with different values (GRF001);
     * - `scale.grid` (warn): a Scale near the unit's but not it, a grid scale factor, which IfcMapConversionScaled is for; `scale`
     *   (warn): another Scale than the file's unit in metres;
     * - `far` (warn): the building's middle more than FAR metres from its origin (`bounds` in the model's metres, from the 3D view).
     * @param {string} text the IFC file (its start) @param {{bounds?: {min: number[], max: number[]}|null}} [o]
     * @returns {{level: number, place: any, findings: any[]}}
     */
    function checks(text, o = {}) {
      const s = String(text || '');
      const findings = [];
      const north = camera.northOf(s);
      const conversions = entities(s, 'IFCMAPCONVERSION');
      const siteArgs = /=\s*IFCSITE\s*\(([^;]*)\)\s*;/i.exec(s);
      const site = siteArgs ? camera.siteOf(siteArgs[1]) : null;
      let level = 0; let place = null;
      if (conversions.length && north.from === 'map') {
        level = 50;
        place = { crs: north.crs, eastings: north.eastings, northings: north.northings, height: north.height, rotation: north.rotation, scale: north.scale };
        findings.push(Object.assign({ code: 'map', level: 'ok' }, place));
      } else if (site && site.lat !== null && site.lon !== null) {
        level = 20;
        findings.push({ code: 'site', level: 'warn', lat: site.lat, lon: site.lon });
      } else findings.push({ code: 'none', level: 'warn' });
      if (conversions.length) {
        const contexts = (s.match(/=\s*IFCGEOMETRICREPRESENTATIONCONTEXT\s*\(/gi) || []).length;
        const values = new Set(conversions.map((c) => c.slice(2, 8).join(',')));
        if (conversions.length !== contexts || values.size > 1) findings.push({ code: 'contexts', level: 'warn', n: conversions.length, contexts });
        const unit = unitOf(s); const k = Number(north.scale) || 1;
        if (unit !== null && Math.abs(k / unit - 1) > 1e-9) findings.push({ code: Math.abs(k / unit - 1) <= GRID_FACTOR ? 'scale.grid' : 'scale', level: 'warn', scale: k, unit });
      }
      const b = o.bounds;
      if (b && finite(b.min[0], b.min[1], b.max[0], b.max[1])) {
        const d = Math.hypot((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2);
        if (d > FAR) findings.push({ code: 'far', level: 'warn', distance: d });
      }
      return { level, place, findings };
    }

    return { FAR, GRID_FACTOR, SYSTEMS, toMap, fromMap, bearingOf, rotationOf, fit, convergence, lonLatOf, checks };
  });
})();

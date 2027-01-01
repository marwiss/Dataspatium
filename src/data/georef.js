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
 * building near its origin (Praxi). `diagnose` (B-201) says where a file's georeference sits and what deviates from the native IFC
 * form (the building square in its project, the IfcSite unturned at the origin, turn and place only in the map conversion), at once
 * from the file's text and with the codes and limits of the core's georeference_report, and which finding a step can put right.
 * Nothing is fetched or written here; the steps are set_site and normalize_georeference.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  /**
   * The reader of the entities a georeference is in, free of everything outside it, since a worker gets its source.
   * @param {(s: string) => string[]} argsOf a statement's arguments (data/photo-camera)
   */
  function dataspatiumGeorefReader(argsOf) {
    /** The entities a georeference is read from, found in one pass over the file: IfcProject, its contexts, the sites …, and IFC2X3's sets. */
    const ROOTS = /=\s*IFC(?:(?:PROJECT|SITE|BUILDING|UNITASSIGNMENT|GEOMETRICREPRESENTATIONCONTEXT|MAPCONVERSION(?:SCALED)?|RIGIDOPERATION|PROJECTEDCRS|WELLKNOWNTEXT|LINEARPLACEMENT)\s*\(|PROPERTYSET\s*\(\s*'[^']*'\s*,[^,]*,\s*'[eE][pP][sS]et_(?:MapConversion|ProjectedCRS)')/g;
    /** Which arguments of an entity name others the georeference needs. */
    const FOLLOW = { IFCSITE: [5], IFCBUILDING: [5], IFCLOCALPLACEMENT: [0, 1], IFCAXIS2PLACEMENT3D: [0, 1, 2], IFCAXIS2PLACEMENT2D: [0, 1], IFCGEOMETRICREPRESENTATIONCONTEXT: [4, 5],
      IFCMAPCONVERSION: [1], IFCMAPCONVERSIONSCALED: [1], IFCRIGIDOPERATION: [1], IFCPROJECTEDCRS: [6], IFCUNITASSIGNMENT: [0], IFCCONVERSIONBASEDUNIT: [3], IFCCONVERSIONBASEDUNITWITHOFFSET: [3],
      IFCMEASUREWITHUNIT: [1], IFCPROPERTYSET: [4] };
    /** The most buildings whose places are read. */
    const MOST_BUILDINGS = 50;
    /**
     * The entities of a file its georeference is in: `all` by STEP id ({id, cls, args}), and `head`, their statements alone in the
     * file's order, which `checks` and `placementOf` read as they read the file. Strings are respected; nothing of the file itself is
     * kept by the result. @param {string|string[]} text the file, or a large one in parts, each of whole statements
     * @returns {{schema: string, all: Map<string, {id: string, cls: string, args: string[]}>, head: string}}
     */
    function read(text) {
      const parts = Array.isArray(text) ? text : [String(text || '')];
      const schema = (/FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i.exec((parts[0] || '').slice(0, 65536)) || [])[1] || '';
      const all = new Map(); const kept = [];
      // How the file writes an id before its '=' (#12= or #12 =), so that each entity is found by a plain search.
      const gap = parts.reduce((/** @type {any} */ was, s) => was || /#\d+(\s*)=/.exec(s), null)?.[1] || '';
      /** The entity whose '=' is at `eq` in a part, kept with its statement; null when it is broken or kept already. */
      const take = (p, eq) => {
        const s = parts[p];
        let b = eq;
        while (b > 0 && /\s/.test(s[b - 1])) b--;
        let a = b;
        while (a > 0 && s[a - 1] >= '0' && s[a - 1] <= '9') a--;
        const id = s.slice(a, b);
        const open = s.indexOf('(', eq);
        if (!id || s[a - 1] !== '#' || open < 0 || all.has('#' + id)) return null;
        let depth = 0; let quoted = false; let end = -1;
        for (let i = open; i < s.length; i++) {
          const c = s.charCodeAt(i);
          if (c === 39) quoted = !quoted;
          else if (!quoted && c === 40) depth++;
          else if (!quoted && c === 41 && --depth === 0) { end = i; break; }
        }
        if (end < 0) return null;
        const cls = s.slice(eq + 1, open).trim().toUpperCase();
        const inner = s.slice(open + 1, end);
        const e = { id: '#' + id, cls, args: argsOf(inner), part: p };
        all.set(e.id, e);
        kept.push({ part: p, at: a, text: `#${id}=${cls}(${inner});` });
        return e;
      };
      /** Takes the entity a reference names: looked for first in the part it is named in, where it mostly is. */
      const takeRef = (ref, near) => {
        const order = [near].concat(parts.map((_s, p) => p).filter((p) => p !== near));
        for (const p of order) { const i = parts[p].indexOf(ref + gap + '='); if (i >= 0) return take(p, i + ref.length + gap.length); }
        const spaced = new RegExp(ref + '\\s*=');
        for (const p of order) { const m = spaced.exec(parts[p]); if (m) return take(p, m.index + m[0].length - 1); }
        return null;
      };
      /** @type {Array<[string, number]>} */ const waiting = [];
      const follow = (e) => { for (const k of (e && FOLLOW[e.cls]) || []) for (const ref of String(e.args[k] || '').match(/#\d+/g) || []) waiting.push([ref, e.part]); };
      let buildings = 0; let linear = false; const sets = []; let project = ''; let sites = 0;
      for (const [p, s] of parts.entries()) {
        ROOTS.lastIndex = 0;
        for (let m = ROOTS.exec(s); m; m = ROOTS.exec(s)) {
          if (/LINEARPLACEMENT/.test(m[0])) { if (linear) continue; linear = true; }
          if (/IFCBUILDING\s*\(/.test(m[0]) && ++buildings > MOST_BUILDINGS) continue;
          const e = take(p, m.index);
          if (!e) continue;
          if (e.cls === 'IFCPROJECT') project = project || e.id;
          if (e.cls === 'IFCSITE') sites++;
          if (e.cls === 'IFCPROPERTYSET') sets.push(e.id);
          follow(e);
        }
      }
      // Which of several sites are the project's own, and what IFC2X3's sets are on.
      if (sites > 1 && project) {
        const rel = /=\s*IFCRELAGGREGATES\s*\(/g;
        const own = new RegExp('^[^;]*,\\s*' + project + '\\s*,\\s*\\([^)]*\\)\\s*\\)');
        for (const [p, s] of parts.entries()) {
          rel.lastIndex = 0;
          for (let m = rel.exec(s); m; m = rel.exec(s)) if (own.test(s.slice(m.index, s.indexOf(';', m.index)))) take(p, m.index);
        }
      }
      for (const id of sets) for (const [p, s] of parts.entries()) {
        for (let i = s.indexOf(id + ')'); i >= 0; i = s.indexOf(id + ')', i + 1)) {
          const eq = s.indexOf('=', s.lastIndexOf(';', i) + 1);
          if (eq > 0 && eq < i && /^=\s*IFCRELDEFINESBYPROPERTIES\s*\(/i.test(s.slice(eq, eq + 60))) take(p, eq);
        }
      }
      for (let next = waiting.shift(); next; next = waiting.shift()) if (!all.has(next[0])) follow(takeRef(next[0], next[1]));
      const head = (schema ? [`FILE_SCHEMA(('${schema}'));`] : []).concat(kept.sort((x, y) => x.part - y.part || x.at - y.at).map((k) => k.text)).join('\n');
      return { schema: schema.toUpperCase(), all, head };
    }
    return read;
  }

  D.define('data/georef', ['data/geo', 'data/photo-camera'], (geo, camera) => {
    const DEG = Math.PI / 180;
    /** GRS 80's first eccentricity squared. */
    const E2 = 0.00669438002290;
    /** Metres from its origin past which a building is far from it (Praxi: the building near the origin). */
    const FAR = 1000;
    /** A Scale this close to the unit's, but not equal, looks like a grid scale factor (0.9996 in SWEREF 99 TM). */
    const GRID_FACTOR = 0.01;
    /** Degrees within which two turns agree, and metres within which a site is at the origin (the core's GEOREF_ANGLE and GEOREF_OFFSET). */
    const ANGLE = 0.01;
    /** Degrees within which a TrueNorth is true north (F662 a): wider, as a program may reckon the meridian convergence at another point of the site. */
    const TRUE_NORTH = 0.1;
    /** More than the meridian convergence is anywhere the systems are used: a TrueNorth farther from the map's north is no true north. */
    const MOST_CONVERGENCE = 15;
    const OFFSET = 0.001;
    /** The place programs write when nobody gave one (Revit's default project location, Boston), and how near it counts as it, in degrees. */
    const PRESET = { lat: 42.213, lon: -71.033, within: 0.001 };
    /** The projected systems the app converts (data/geo), not Web Mercator, which is no system to build in. */
    const SYSTEMS = geo.SYSTEMS.filter((x) => x.value !== '3857');
    /** Where the projected systems are used, [west, south, east, north] in degrees, but the zones of SWEREF 99, which `areaOf` reckons. */
    const SWEDEN = [10.5, 55, 24.5, 69.3];
    const AREAS = { 3006: SWEDEN, 3021: SWEDEN, 25832: [4, 47.2, 13.5, 64.5], 25833: [9, 47.2, 32, 71.5], 25834: [17, 54.5, 25, 71], 25835: [22, 59, 32, 71.5], 3067: [19, 59, 32, 70.5], 3057: [-25, 62.8, -13, 67], 5325: [-25, 62.8, -13, 67], 8088: [-25, 62.8, -13, 67],
      25829: [-8, 61.2, -6, 62.6], 5316: [-8, 61.2, -6, 62.6] };
    /** @param {string} value a system of SYSTEMS */
    function areaOf(value) {
      if (AREAS[value]) return AREAS[value];
      // An NTM zone is meant for its own degree of longitude, a building may stand a little outside; and only where Norway lies at it.
      if (value >= '5105' && value <= '5130') { const z = Number(value) - 5100; return [z - 0.5, z < 12 ? 57.8 : z < 15 ? 59 : z < 18 ? 66 : 68.3, z + 1.5, z < 8 ? 62.7 : z < 11 ? 65 : z < 14 ? 68 : 71.5]; }
      const z = geo.SWEREF_ZONES[value];
      return z ? [Math.max(SWEDEN[0], z.lon0 - 1.5), SWEDEN[1], Math.min(SWEDEN[2], z.lon0 + 1.5), SWEDEN[3]] : null;
    }
    /** Metres within which the site's latitude and longitude say the same place as coordinates in a system. */
    const NEAR = 2000;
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
      const f = (lat1 + lat2) / 2 * DEG;
      // On the ellipsoid (GRS 80), whose radius along the meridian is a little less than across it: a hundredth of a degree at Haparanda.
      const along = (1 - E2) / (1 - E2 * Math.sin(f) ** 2);
      return wrap(Math.atan2((lon2 - lon1) * Math.cos(f), (lat2 - lat1) * along) / DEG);
    }
    /** A bearing of a side measured in SWEREF 99 TM as one from true north, whole degrees: far from its meridian (Hesse, western Norway) the grid turns up to ten degrees. A side in a model without a place, in its own metres far south of the system, keeps its bearing. @param {number} bearing @param {number[]} [at] a point of the side */
    const fromTrueNorth = (bearing, at) => ((Math.round(bearing + ((at && at[1] > 1e6 && convergence('EPSG:3006', at[0], at[1])) || 0)) % 360) + 360) % 360;
    /** The convergence where a model stands (placementOf), 0 without a place or in a system the app cannot convert. @param {any} p */
    const convergenceOf = (p) => (p && p.crs && convergence(p.crs, p.eastings, p.northings)) || 0;
    /**
     * The turn TrueNorth has when a map conversion places the model (F662 a): true north, not the map's, which lies the meridian
     * convergence from it at the conversion's origin; degrees clockwise from the model's +Y, as `diagnose` reads TrueNorth. Null in a
     * system the app cannot convert, where nobody can say. @param {any} p placementOf's @returns {number|null}
     */
    function trueNorthOf(p) { const gamma = p && p.crs ? convergence(p.crs, p.eastings, p.northings) : null; return gamma === null ? null : wrap(p.rotation - gamma); }
    /** A map point in WGS 84 ([longitude, latitude]), or null. @param {string} crs @param {number} e @param {number} n */
    function lonLatOf(crs, e, n) {
      const p = finite(e, n) ? geo.toWgs84({ type: 'Point', coordinates: [e, n] }, crs) : null;
      return p ? p.coordinates.slice(0, 2) : null;
    }

    /**
     * The projected systems a pair of map coordinates can be in (P-567): each whose area of use holds the point they then are, with
     * its longitude and latitude; `near` when the place given agrees (within NEAR), that one first. Empty for coordinates of no system.
     * @param {number} e @param {number} n @param {{lat: number, lon: number}|null} [spot] the site's latitude and longitude
     * @returns {Array<{value: string, lon: number, lat: number, near: boolean}>}
     */
    function systemsAt(e, n, spot) {
      const out = [];
      for (const { value } of SYSTEMS) {
        const area = areaOf(value); const ll = area && Math.abs(n) > 100000 ? lonLatOf('EPSG:' + value, e, n) : null;
        if (!area || !ll || !finite(ll[0], ll[1]) || ll[0] < area[0] || ll[0] > area[2] || ll[1] < area[1] || ll[1] > area[3]) continue;
        const near = !!spot && Math.hypot((ll[0] - spot.lon) * Math.cos(spot.lat * DEG), ll[1] - spot.lat) * 111320 <= NEAR;
        out.push({ value, lon: ll[0], lat: ll[1], near });
      }
      return out.sort((a, b) => Number(b.near) - Number(a.near));
    }

    /** The arguments of each entity of a class in a STEP text. @param {string} s @param {string} cls */
    function entities(s, cls) {
      const out = []; const re = new RegExp('=\\s*' + cls + '\\s*\\(([^;\']*(?:\'[^\']*\'[^;\']*)*)\\)\\s*;', 'gi');
      for (let m = re.exec(s); m; m = re.exec(s)) out.push(m[1].split(',').map((x) => x.trim()));
      return out;
    }
    const PREFIX = { $: 1, '.MICRO.': 1e-6, '.MILLI.': 0.001, '.CENTI.': 0.01, '.DECI.': 0.1, '.DECA.': 10, '.HECTO.': 100, '.KILO.': 1000 };
    /**
     * A length unit in metres by its STEP id: an SI metre with its prefix, or a conversion based unit (a foot) of one; null for
     * anything else. @param {string} s @param {any} ref @returns {number|null}
     */
    function metresOf(s, ref) {
      const u = byRef(s, ref);
      if (!u) return null;
      if (u.cls === 'IFCSIUNIT') return /^\.LENGTHUNIT\.$/i.test(u.args[1]) && /^\.METRE\.$/i.test(u.args[3]) ? PREFIX[String(u.args[2]).toUpperCase()] || null : null;
      if (!/^IFCCONVERSIONBASEDUNIT/.test(u.cls) || !/^\.LENGTHUNIT\.$/i.test(u.args[1])) return null;
      const measure = byRef(s, u.args[3]);
      const value = measure ? /\(\s*([-+\d.E]+)\s*\)/i.exec(String(measure.args[0])) : null;
      const base = measure ? metresOf(s, measure.args[1]) : null;
      return value && base !== null && Number(value[1]) > 0 ? Number(value[1]) * base : null;
    }
    /** The file's length unit in metres: the one its IfcUnitAssignment names, else the first SI metre; null for another unit. @param {string} s */
    function unitOf(s) {
      const assigned = /=\s*IFCUNITASSIGNMENT\s*\(\s*\(([^)]*)\)\s*\)/i.exec(s);
      for (const ref of assigned ? assigned[1].split(',') : []) { const u = metresOf(s, ref); if (u !== null) return u; }
      const m = /IFCSIUNIT\s*\(\s*\*\s*,\s*\.LENGTHUNIT\.\s*,\s*(\$|\.[A-Z]+\.)\s*,\s*\.METRE\.\s*\)/i.exec(s);
      return m ? PREFIX[m[1].toUpperCase()] || null : null;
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
      const siteEntity = Array.from(read(s).all.values()).find((e) => e.cls === 'IFCSITE');
      const site = siteEntity ? camera.siteOf(siteEntity.args.join(',')) : null;
      let level = 0; let place = null;
      if (conversions.length && north.from === 'map') {
        level = 50;
        place = { crs: crsOf(s, conversions[0][1]).crs, eastings: north.eastings, northings: north.northings, height: north.height, rotation: north.rotation, scale: north.scale };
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

    /** An entity's class and arguments by its STEP id, or null. @param {string} s @param {any} ref such as #12 */
    function byRef(s, ref) {
      const id = /^#(\d+)$/.exec(String(ref || '').trim());
      const m = id ? new RegExp('#' + id[1] + '\\s*=\\s*([A-Z0-9_]+)\\s*\\(([^;\']*(?:\'[^\']*\'[^;\']*)*)\\)\\s*;', 'i').exec(s) : null;
      return m ? { cls: m[1].toUpperCase(), args: camera.argsOf(m[2]) } : null;
    }
    /** A STEP number, or the default for $ and the rest. @param {any} v @param {any} d */
    const num = (v, d) => { const x = Number(String(v === undefined ? '' : v).trim()); return v !== undefined && String(v).trim() !== '$' && String(v).trim() !== '' && Number.isFinite(x) ? x : d; };
    /** A STEP string without its quotes. @param {any} v */
    const str = (v) => (/^'.*'$/s.test(String(v || '').trim()) ? String(v).trim().slice(1, -1) : '');
    /**
     * The single values of a property set by its name (IFC2X3's ePSet_MapConversion and ePSet_ProjectedCRS), the measure's value
     * as written ('…' for a label), or null without the set. @param {string} s @param {string} name
     */
    function psetOf(s, name) {
      const re = /=\s*IFCPROPERTYSET\s*\(([^;']*(?:'[^']*'[^;']*)*)\)\s*;/gi;
      for (let m = re.exec(s); m; m = re.exec(s)) {
        const a = camera.argsOf(m[1]);
        if (str(a[2]).toLowerCase() !== name.toLowerCase()) continue;
        const out = {};
        for (const ref of String(a[4] || '').replace(/^\(|\)$/g, '').split(',')) {
          const p = byRef(s, ref);
          if (!p || p.cls !== 'IFCPROPERTYSINGLEVALUE') continue;
          const v = /^[A-Z0-9_]+\s*\((.*)\)$/is.exec(String(p.args[2] || '').trim());
          if (v) out[str(p.args[0]).toLowerCase()] = v[1].trim();
        }
        return out;
      }
      return null;
    }
    /**
     * The coordinate system of an operation's target: its Name where the app knows it, else the system IFC 4.3's IfcWellKnownText
     * gives for it (P-1044), as its EPSG code, else the Name as it stands. @param {string} s @param {any} ref the target's id
     * @returns {{crs: string, vertical: string, metres: number}} metres: its MapUnit, the metre when none is given
     */
    function crsOf(s, ref) {
      const target = byRef(s, ref); const projected = !!target && target.cls === 'IFCPROJECTEDCRS';
      if (!target || !/CRS$/.test(target.cls)) return { crs: '', vertical: '', metres: 1 };
      let crs = str(target.args[0]); let vertical = projected ? str(target.args[3]) : '';
      if (!geo.crsIdentity(crs).code) {
        const id = String(ref).trim();
        for (const m of s.matchAll(/=\s*IFCWELLKNOWNTEXT\s*\(\s*('(?:[^']|'')*')\s*,\s*(#\d+)\s*\)\s*;/gi)) {
          if (m[2] !== id) continue;
          const text = str(m[1]).replace(/''/g, "'").replace(/\\X\\[0-9A-F]{2}|\\N\\/gi, ' '); const is = geo.crsIdentity(text);
          if (is.code) { crs = 'EPSG:' + is.code; if (!vertical && is.height && is.code === is.plan) vertical = 'EPSG:' + is.height; } else if (!crs) crs = (/"([^"]*)"/.exec(text) || [])[1] || '';
        }
      }
      return { crs, vertical, metres: (projected && metresOf(s, target.args[6])) || 1 };
    }
    /**
     * Where an IfcRigidOperation puts the model's origin, as `placementOf` says it: moved, never turned or scaled. Null for a file
     * without one or with a map conversion, and for one in degrees (an IfcGeographicCRS). @param {string} text
     */
    function rigidOf(text) {
      const s = String(text || ''); const m = /=\s*IFCRIGIDOPERATION\s*\(([^;']*(?:'[^']*'[^;']*)*)\)\s*;/i.exec(s);
      if (!m || /=\s*IFCMAPCONVERSION(?:SCALED)?\s*\(/i.test(s)) return null;
      const a = camera.argsOf(m[1]); const length = (v) => { const x = /^IFC\w*LENGTHMEASURE\s*\(([^)]*)\)$/i.exec(String(v || '').trim()); return x ? num(x[1], null) : null; };
      const e = length(a[2]); const n = length(a[3]);
      if (e === null || n === null) return null;
      const { crs, vertical, metres } = crsOf(s, a[1]); const h = num(a[4], null);
      return { eastings: e * metres, northings: n * metres, height: (h || 0) * metres, z0: h === null ? null : h * metres, rotation: 0, scale: 1, scaleZ: 1, crs, vertical, source: 'rigid' };
    }
    /**
     * Where a model lies on the map, for federation (placing a linked model by both models' georeference, as BIMcollab Zoom's "use
     * georeferencing" and Bonsai do): IfcMapConversion or IfcMapConversionScaled when the file has one, else IFC2X3's property set
     * ePSet_MapConversion (with ePSet_ProjectedCRS's Name) on its site, else null. A map point is (eastings, northings, height) plus
     * the model's point in metres scaled by `scale` and turned `rotation` degrees counter-clockwise (atan2 of XAxisOrdinate and
     * XAxisAbscissa); `scale` is map units per metre of the model, the Scale over the file's length unit in metres (1 when the Scale
     * is the unit's; a missing Scale is taken to be the unit's), times FactorX (`scaleZ` FactorZ) when scaled. Eastings, northings and
     * height are metres: the CRS's MapUnit is reckoned in, and one that is not given is taken to be the metre, as exporters mean it. TrueNorth is never read: with a conversion it is for information only, and without one it places nothing.
     * @param {string} text the IFC file (its start, and its end for a property set)
     * @returns {{eastings: number, northings: number, height: number, rotation: number, scale: number, scaleZ: number, crs: string, vertical: string, source: 'map'|'pset', z0: number|null}|null} z0: the height, null when it is not given; vertical: the height system's name (VerticalDatum), '' when not given
     */
    function placementOf(text) {
      const s = String(text || '');
      const unit = unitOf(s) || 1;
      const conv = /=\s*(IFCMAPCONVERSION(?:SCALED)?)\s*\(([^;']*(?:'[^']*'[^;']*)*)\)\s*;/i.exec(s);
      /** @type {any} */ let v = null; let crs = ''; let vertical = ''; /** @type {'map'|'pset'} */ let source = 'map'; let mu = 1;
      if (conv) {
        const a = camera.argsOf(conv[2]);
        const target = crsOf(s, a[1]); crs = target.crs; vertical = target.vertical; mu = target.metres;
        const scaled = conv[1].toUpperCase() === 'IFCMAPCONVERSIONSCALED';
        v = { e: a[2], n: a[3], h: a[4], a: a[5], b: a[6], k: a[7], fx: scaled ? a[8] : '$', fz: scaled ? a[10] : '$' };
      } else {
        const p = psetOf(s, 'ePSet_MapConversion');
        if (!p || (p.eastings === undefined && p.northings === undefined)) return null;
        const c = psetOf(s, 'ePSet_ProjectedCRS');
        crs = c && c.name ? str(c.name) : '';
        vertical = c && c.verticaldatum ? str(c.verticaldatum) : '';
        source = 'pset';
        v = { e: p.eastings, n: p.northings, h: p.orthogonalheight, a: p.xaxisabscissa, b: p.xaxisordinate, k: p.scale, fx: '$', fz: '$' };
      }
      const ax = num(v.a, 1); const bx = num(v.b, 0);
      if (!(Math.hypot(ax, bx) > 0)) return null;
      const k = num(v.k, unit / mu) * mu / unit;
      if (!(k > 0)) return null;
      return { eastings: num(v.e, 0) * mu, northings: num(v.n, 0) * mu, height: num(v.h, 0) * mu, rotation: Math.atan2(bx, ax) / DEG, scale: k * num(v.fx, 1), scaleZ: k * num(v.fz, 1), crs, vertical, source, z0: num(v.h, null) === null ? null : num(v.h, 0) * mu };
    }

    // ---- the diagnosis (B-201) --------------------------------------------------------------------------------------------------
    const read = dataspatiumGeorefReader(camera.argsOf);
    /** The statements of a file its georeference is in, as a short text the other readers here take in the file's stead. @param {string|string[]} text the file, or its parts (`read`) */
    const headOf = (text) => read(text).head;
    /** `headOf` as source for a worker, an expression: a large file is read there (data/model-links). */
    const headSource = () => `((read) => (text) => read(text).head)((${dataspatiumGeorefReader})(${camera.argsOf}))`;

    /** A frame: the x, y and z axes and the origin. */
    const IDENTITY = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const normal = (v) => { const n = v ? Math.hypot(v[0], v[1], v[2]) : 0; return n > 1e-12 ? [v[0] / n, v[1] / n, v[2] / n] : null; };
    /** A direction turned and a point carried by a frame. */
    const turned = (f, v) => [0, 1, 2].map((k) => f[0][k] * v[0] + f[1][k] * v[1] + f[2][k] * v[2]);
    const composed = (f, g) => [turned(f, g[0]), turned(f, g[1]), turned(f, g[2]), turned(f, g[3]).map((v, k) => v + f[3][k])];
    /** The coordinates of an IfcCartesianPoint or IfcDirection, three of them; null for anything else. @param {any} e */
    function coordinates(e) {
      const m = e && /^\(([^)]*)\)$/.exec(String(e.args[0]).trim());
      const v = m ? m[1].split(',').map(Number) : [];
      return v.length >= 2 && v.every(Number.isFinite) ? [v[0], v[1], v[2] || 0] : null;
    }
    /** The frame of an IfcAxis2Placement3D or 2D; the identity for none. @param {(ref: any) => any} get @param {any} ref */
    function axesOf(get, ref) {
      const p = get(ref);
      if (!p || !/^IFCAXIS2PLACEMENT/.test(p.cls)) return IDENTITY;
      const flat = p.cls === 'IFCAXIS2PLACEMENT2D';
      const z = (!flat && normal(coordinates(get(p.args[1])))) || [0, 0, 1];
      const along = normal(coordinates(get(p.args[flat ? 1 : 2]))) || (Math.abs(z[0]) > 1 - 1e-9 ? [0, 1, 0] : [1, 0, 0]);
      const k = dot(along, z);
      const x = normal([along[0] - k * z[0], along[1] - k * z[1], along[2] - k * z[2]]) || [1, 0, 0];
      return [x, cross(z, x), z, coordinates(get(p.args[0])) || [0, 0, 0]];
    }
    /** The frame of an IfcLocalPlacement in the project; null for a placement along an alignment or on a grid. */
    function placedAt(get, ref, depth = 0) {
      const p = get(ref);
      if (!p) return IDENTITY;
      if (p.cls !== 'IFCLOCALPLACEMENT' || depth > 50) return null;
      const under = placedAt(get, p.args[0], depth + 1);
      return under ? composed(under, axesOf(get, p.args[1])) : null;
    }

    /**
     * Where a file's georeference sits and what deviates from the native IFC form: the building square in its project, the IfcSite's
     * placement the identity, the turn and the place only in IfcMapConversion with IfcProjectedCRS (IFC2X3's ePSet_MapConversion and
     * ePSet_ProjectedCRS), and a TrueNorth that says true north (F662 a, `trueNorthOf`); one that says the map's north, as the app and others
     * wrote it before, is `true_north_is_grid`, information with the step that mends it. The codes and limits are those of the core's georeference_report
     * (python/ifc-model-ops, 1.54.0), read here at once from the text; `scale.grid` is `checks`' own, and `latlon_preset` is a latitude and
     * longitude that a program wrote for want of one; `map_in_site` (P-567) is the site placed on map coordinates in a file without a
     * conversion, with the systems they can be in; `map_in_geometry` (P-639) is the same with the numbers in the elements' own places or
     * shapes, and `map_twice` a building whose own coordinates and conversion both hold them. One rule differs: a CRS without
     * a MapUnit is taken to be in metres, as `placementOf` and `checks` take it and as exporters mean it.
     *
     * Each finding is {code, level: 'error'|'warn'|'info', fix, …values}; `fix` is the step that puts it right: 'normalize'
     * (normalize_georeference without fields), 'mapsite' (normalize_georeference with the system the person chooses), 'place' (Placera på kartan, set_site) or null.
     * @param {string} text the IFC file, or its `headOf` @param {{bounds?: {min: number[], max: number[]}|null}} [o] bounds: the model's
     *   extent in its own metres, from the 3D view
     * @returns {{level: number, schema: string, unit: number|null, place: any, placement: any, site: {rotation: number, offset: number[], tilted: boolean}|null,
     *   trueNorth: {rotation: number, expected: number|null, difference: number|null, agrees: boolean|null}|null, movable: boolean, wcs: number[][]|null, findings: any[]}} level: LoGeoRef 0 to 50;
     *   place as `checks` gives it (Eastings, Northings and Scale as written) and placement as `placementOf` (metres); movable: whether
     *   normalize_georeference can take the site's placement; wcs: the context's WorldCoordinateSystem as `axesOf` reads it
     */
    function diagnose(text, o = {}) {
      const { schema, all, head } = read(text);
      const get = (ref) => all.get(String(ref === undefined || ref === null ? '' : ref).trim()) || null;
      const list = (cls) => Array.from(all.values()).filter((e) => e.cls === cls);
      const x3 = /^IFC2X/.test(schema);
      const unit = unitOf(head); const metres = unit || 1;
      const findings = [];
      const say = (code, level, fix, values) => { findings.push(Object.assign({ code, level, fix }, values || {})); };
      const levels = new Set([0]);

      const project = list('IFCPROJECT')[0];
      const held = new Set(list('IFCRELAGGREGATES').filter((r) => project && String(r.args[4]).trim() === project.id).flatMap((r) => String(r.args[5]).match(/#\d+/g) || []));
      const sites = list('IFCSITE'); const top = sites.find((x) => held.has(x.id)) || sites[0] || null;
      const given = (v) => v !== undefined && String(v).trim() !== '$' && String(v).trim() !== '';
      if (sites.some((x) => given(x.args[13])) || list('IFCBUILDING').some((x) => given(x.args[11]))) levels.add(10);
      const at = top ? placedAt(get, top.args[5]) : null;
      const site = at ? { rotation: Math.atan2(at[0][1], at[0][0]) / DEG, offset: at[3].map((v) => v * metres), tilted: Math.abs(at[2][2] - 1) > 1e-9 } : null;
      const latLon = !!top && given(top.args[9]) && given(top.args[10]);
      const spot = latLon ? camera.siteOf(top.args.join(',')) : null;
      const preset = !!spot && spot.lat !== null && spot.lon !== null && Math.abs(spot.lat - PRESET.lat) < PRESET.within && Math.abs(spot.lon - PRESET.lon) < PRESET.within;
      if (latLon) levels.add(20);
      const shift = site ? Math.hypot(...site.offset) : 0;
      if (site && (site.tilted || Math.abs(site.rotation) > ANGLE / 100 || shift > OFFSET)) levels.add(30);

      const contexts = list('IFCGEOMETRICREPRESENTATIONCONTEXT');
      const context = contexts.find((c) => !given(c.args[1]) || str(c.args[1]) === 'Model') || contexts[0] || null;
      const northOf = (c) => { const v = c ? coordinates(get(c.args[5])) : null; return v && Math.hypot(v[0], v[1]) > 0 ? Math.atan2(v[0], v[1]) / DEG : null; };
      for (const c of contexts) {
        if (axesOf(get, c.args[4]).some((v, i) => v.some((x, k) => Math.abs(x - IDENTITY[i][k]) > 1e-9))) { levels.add(40); say('wcs_not_identity', 'warn', null, { context: str(c.args[1]) || 'Model' }); }
        if (northOf(c) !== null) levels.add(40);
      }

      const conversions = list('IFCMAPCONVERSION');
      const others = list('IFCMAPCONVERSIONSCALED').concat(list('IFCRIGIDOPERATION'));
      const own = conversions.find((c) => context && String(c.args[0]).trim() === context.id) || conversions[0] || null;
      const placement = placementOf(head);
      const converted = x3 ? !!placement && placement.source === 'pset' : !!own && !others.length;
      const crossed = !x3 && !!own && !contexts.some((c) => c.id === String(own.args[0]).trim()) && contexts.length > 0;
      const local = !top || !given(top.args[5]) || (get(top.args[5]) && get(top.args[5]).cls === 'IFCLOCALPLACEMENT' && !given(get(top.args[5]).args[0]));
      const movable = !!site && !site.tilted && !!local && !list('IFCLINEARPLACEMENT').length && !others.length;
      const normalize = converted && movable && !crossed ? 'normalize' : null;
      if (others.length) say('other_operation', 'info', null, { name: others[0].cls === 'IFCRIGIDOPERATION' ? 'IfcRigidOperation' : 'IfcMapConversionScaled' });

      let place = null; let turn = 0;
      if (placement) {
        levels.add(50);
        turn = placement.rotation;
        const read50 = checks(head);
        if (own) {
          const have = new Set(conversions.map((c) => String(c.args[0]).trim()));
          const values = new Set(conversions.map((c) => [2, 3, 4, 5, 6, 7].map((k) => num(c.args[k], 0).toFixed(6)).join(',')));
          const n = contexts.filter((c) => have.has(c.id)).length;
          if (n < contexts.length || values.size > 1) say('contexts_differ', 'warn', normalize, { n, contexts: contexts.length });
        } else if (placement.source === 'pset') {
          const set = list('IFCPROPERTYSET').find((p) => /^epset_mapconversion$/i.test(str(p.args[2])));
          const rel = set && list('IFCRELDEFINESBYPROPERTIES').find((r) => String(r.args[5]).trim() === set.id);
          const holder = rel ? get((String(rel.args[4]).match(/#\d+/) || [])[0]) : null;
          if (holder && holder.cls === 'IFCSITE') say('psets_on_site', 'info', null);
        }
        const p = read50.place || (placement.source === 'pset' ? placement : null);
        place = { crs: placement.crs, eastings: p ? p.eastings : placement.eastings, northings: p ? p.northings : placement.northings, height: p ? p.height : placement.height, rotation: placement.rotation, scale: p ? p.scale : placement.scale };
        // The Scale: the file's length unit in the map's; more than a hundredth off is another unit, less looks like a grid scale factor.
        const scale = own ? num(own.args[7], 1) : placement.scale * metres;
        if (Math.abs(placement.scale - 1) > GRID_FACTOR) say('scale_unit', 'error', 'place', { scale, unit: scale / placement.scale });
        else if (Math.abs(placement.scale - 1) > 1e-9 && !others.length) say('scale.grid', 'warn', 'place', { scale, unit: scale / placement.scale });
        // How bSI wants the system named; `epsg` is what the name stands for, '' when the app does not know it.
        if (!/^EPSG:[0-9]+$/.test(placement.crs)) { const code = geo.crsIdentity(placement.crs).code; say('crs_name', 'info', null, { crs: placement.crs, epsg: code ? 'EPSG:' + code : '' }); }
      } else say('no_map_conversion', 'warn', 'place', { latLon });

      if (site) {
        if (site.tilted) say('site_tilted', 'error', null);
        if (Math.abs(site.rotation) > ANGLE) say('site_rotated', placement ? 'warn' : 'info', normalize, { rotation: site.rotation });
        if (shift > OFFSET) say('site_offset', placement ? 'warn' : 'info', normalize, { offset: site.offset, distance: shift });
        const systems = !placement && shift > OFFSET ? systemsAt(site.offset[0], site.offset[1], spot && !preset && spot.lat !== null && spot.lon !== null ? { lat: spot.lat, lon: spot.lon } : null) : [];
        if (systems.length) say('map_in_site', 'warn', movable && !conversions.length ? 'mapsite' : null, { eastings: site.offset[0], northings: site.offset[1], height: site.offset[2], systems });
        if (!latLon) say('no_latitude', 'info', null);
        else if (preset) say('latlon_preset', 'info', null, { lat: PRESET.lat, lon: PRESET.lon });
      }
      const north = northOf(context);
      /** @type {{rotation: number, expected: number|null, difference: number|null, agrees: boolean|null}|null} */ let trueNorth = null;
      if (north !== null) {
        const expected = trueNorthOf(placement);
        // From true north, or from the map's where the app cannot say true north; there a convergence's difference says nothing.
        const difference = placement ? wrap(north - (expected === null ? turn : expected)) : null;
        const agrees = difference === null ? null : expected === null ? (Math.abs(difference) <= MOST_CONVERGENCE ? null : false) : Math.abs(difference) <= TRUE_NORTH;
        trueNorth = { rotation: north, expected, difference, agrees };
        if (agrees === false) {
          const grid = expected !== null && Math.abs(wrap(north - turn)) <= ANGLE;
          // Twice the turn only when TrueNorth is another turn altogether, not a true north reckoned a little off.
          const twice = Math.abs(north) > ANGLE && Math.abs(turn) > ANGLE && Math.abs(Number(difference)) > 1;
          say(grid ? 'true_north_is_grid' : twice ? 'double_rotation' : 'true_north_disagrees', grid ? 'info' : twice ? 'error' : 'warn', normalize, { north, rotation: turn, expected: expected === null ? turn : expected });
        }
        else if (!placement && Math.abs(north) > ANGLE) {
          if (site && Math.abs(wrap(north - site.rotation)) <= ANGLE) say('true_north_repeats_site', 'warn', 'place', { north });
          else say('true_north_only', 'info', null, { north });
        }
      }
      const far = list('IFCBUILDING').map((b) => placedAt(get, b.args[5])).filter(Boolean).map((f) => Math.hypot(f[3][0], f[3][1]) * metres);
      const b = o.bounds;
      if (b && finite(b.min[0], b.min[1], b.max[0], b.max[1])) far.push(Math.hypot((b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2));
      const distance = far.length ? Math.max(...far) : 0;
      // Map coordinates in the elements themselves: the model's extent, or without one where its building is placed.
      const first = list('IFCBUILDING').map((x) => placedAt(get, x.args[5])).filter(Boolean)[0];
      const middle = b && finite(b.min[0], b.min[1], b.max[0], b.max[1]) ? [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2] : first ? [first[3][0] * metres, first[3][1] * metres] : null;
      if (distance > FAR) {
        // rebase_coordinates (P-639): the model's south-west corner in whole hundreds of metres becomes the origin.
        const corner = b && finite(b.min[0], b.min[1]) ? [b.min[0], b.min[1]] : first ? [first[3][0] * metres, first[3][1] * metres] : null;
        const point = corner ? corner.map((v) => Math.floor(v / 100) * 100).concat(0) : null;
        say('far_from_origin', 'warn', placement && movable && point && (point[0] || point[1]) ? 'rebase' : null, { distance, point });
      }
      if (middle && distance > FAR && !findings.some((f) => f.code === 'map_in_site')) {
        const systems = systemsAt(middle[0], middle[1], spot && !preset && spot.lat !== null && spot.lon !== null ? { lat: spot.lat, lon: spot.lon } : null);
        if (!placement) { if (systems.length) say('map_in_geometry', 'warn', movable && !conversions.length ? 'mapsite' : null, { eastings: middle[0], northings: middle[1], systems }); } else {
          const code = String(geo.crsIdentity(placement.crs).code || '');
          const inUse = (e, n) => systemsAt(e, n).some((x) => x.value === code);
          if (inUse(middle[0], middle[1]) && !inUse(...(/** @type {[number, number]} */ (toMap(placement, middle[0], middle[1]))))) {
            // What the conversion adds is what the coordinates have too, so it is what they are moved by; not when it turns or scales them.
            const plain = movable && Math.abs(placement.rotation) <= ANGLE && Math.abs(placement.scale - 1) < 1e-6;
            say('map_twice', 'error', plain ? 'rebase' : null, { distance, point: [placement.eastings, placement.northings, 0] });
          }
        }
      }
      return { level: Math.max(...levels), schema, unit, place, placement, site, trueNorth, movable, wcs: context ? axesOf(get, context.args[4]) : null, findings };
    }

    /**
     * Where north is for a view that turns with it (Kartnorr in 2D, P-17): `rotation` degrees counter-clockwise from grid east to the
     * model's X axis, from the map conversion ('map': grid north; an IfcRigidOperation turns nothing), else from TrueNorth when that is
     * all the file has ('true_north'); null when it says neither. `convergence`: how far that north lies from true north, the meridian
     * convergence at the conversion's origin (in a system the app cannot convert as TrueNorth says, else 0). @param {string} text the IFC file, or its `headOf`
     * @returns {{rotation: number, convergence: number, from: 'map'|'true_north'}|null}
     */
    function northOf(text) {
      const d = diagnose(text);
      if (d.placement) {
        const told = d.trueNorth && d.trueNorth.expected === null && d.trueNorth.agrees !== false ? -Number(d.trueNorth.difference) : 0;
        return { rotation: d.placement.rotation, convergence: convergenceOf(d.placement) || told, from: 'map' };
      }
      if (d.findings.some((f) => f.code === 'other_operation' && f.name === 'IfcRigidOperation')) return { rotation: 0, convergence: convergenceOf(rigidOf(text)), from: 'map' };
      return d.trueNorth ? { rotation: d.trueNorth.rotation, convergence: 0, from: 'true_north' } : null;
    }

    /**
     * Where a model's own points lie on the map, for a photo's position or a plan: `placementOf`, else `rigidOf`. A scale that is
     * another unit's (more than GRID_FACTOR off, `scale_unit` in `diagnose`) is taken as 1: no building is drawn a thousandth.
     * @param {string} text the file, or its `headOf`
     */
    function mapPlaceOf(text) {
      const p = placementOf(text) || rigidOf(text);
      return p && Math.abs(p.scale - 1) > GRID_FACTOR ? Object.assign({}, p, { scale: 1 }) : p;
    }

    /** A Scale's deviation from the unit's in millimetres per kilometre (parts per million). @param {{scale: number, unit: number}} f */
    const perKm = (f) => (f && Number(f.unit) ? (Number(f.scale) / Number(f.unit) - 1) * 1e6 : 0);
    /**
     * set_site's arguments for a place on the map, its latitude and longitude counted from it; null for a system that cannot be counted.
     * @param {string} crs such as EPSG:3006 @param {{eastings: number, northings: number, rotation: number}} at @param {number|null} [height] of the project's zero
     */
    function siteArgs(crs, at, height = null) {
      const ll = lonLatOf(crs, at.eastings, at.northings); if (!ll) return null;
      return { latitude: Math.round(ll[1] * 1e8) / 1e8, longitude: Math.round(ll[0] * 1e8) / 1e8, elevation: typeof height === 'number' && Number.isFinite(height) ? height : null, crs, eastings: at.eastings, northings: at.northings, rotation: at.rotation, site_name: null, vertical_datum: null };
    }

    /**
     * Where a model lies, from its STEP text: a function from its own coordinates (metres, X and Y) to SWEREF 99 TM, and the
     * absolute height of its Z = 0 when the model says it. Null when the model has no georeference.
     * @param {string} text the IFC file, or its statements about its place (headOf) @returns {{from: 'map'|'site', crs: string, toTM: (x: number, y: number) => number[], z0: number|null}|null}
     */
    function groundPlaceOf(text) {
      // A whole file is gone through once for the statements its place is in.
      if (String(text || '').length > 1e6) text = headOf(text);
      const map = mapPlaceOf(text); const north = map ? Object.assign({ from: 'map' }, map, { height: map.z0 }) : camera.northOf(text);
      const r = (Number(north.rotation) || 0) * Math.PI / 180;
      const cos = Math.cos(r); const sin = Math.sin(r);
      if (north.from === 'map') {
        // Metres of the map's height per metre of the model's: a scale so far from 1 that it is a mistake is left out, as in plan (mapPlaceOf).
        const kz = Math.abs((Number(north.scaleZ) || 1) - 1) > GRID_FACTOR ? 1 : Number(north.scaleZ) || 1;
        /** What the file says of its height system, for data/geo compareHeights. */ const heights = { crs: north.crs, vertical: north.vertical || '' };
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
          return { from: 'map', crs: 'EPSG:' + code, toTM, z0: Number.isFinite(north.height) ? north.height : null, kz, heights };
        }
        // Another projected system the app converts (a neighbour's UTM or TM zone): through WGS 84 (P-719).
        if (code && geo.knownCrs(code) && ![3857, 4258, 4326].includes(code)) {
          const k = north.scale || 1;
          const toTM = (x, y) => {
            const g = /** @type {any} */ (geo.toWgs84({ type: 'Point', coordinates: [(north.eastings || 0) + k * (cos * x - sin * y), (north.northings || 0) + k * (sin * x + cos * y)] }, 'EPSG:' + code));
            return g ? geo.wgs84ToSweref(g.coordinates[0], g.coordinates[1]) : [NaN, NaN];
          };
          return { from: 'map', crs: 'EPSG:' + code, toTM, z0: Number.isFinite(north.height) ? north.height : null, kz, heights };
        }
      }
      const m = /=\s*IFCSITE\s*\(([^;']*(?:'[^']*'[^;']*)*)\)\s*;/i.exec(String(text || ''));
      const site = m ? camera.siteOf(m[1]) : null;
      if (!site || site.lat === null || site.lon === null) return null;
      // The latitude and longitude lie towards true north, not towards the north of a map system the app cannot convert.
      const gamma = north.from === 'map' ? (/** @type {any} */ (northOf(text)) || {}).convergence || 0 : 0;
      const [c, s] = [Math.cos(r - gamma * Math.PI / 180), Math.sin(r - gamma * Math.PI / 180)];
      const toTM = (x, y) => {
        const e = c * x - s * y; const n = s * x + c * y;
        const lat = site.lat + n / 110574; const lon = site.lon + e / (111320 * Math.cos(site.lat * Math.PI / 180));
        return geo.wgs84ToSweref(lon, lat);
      };
      return { from: 'site', crs: 'EPSG:4326', toTM, z0: site.elevation };
    }
    return { perKm, FAR, GRID_FACTOR, ANGLE, TRUE_NORTH, OFFSET, SYSTEMS, toMap, fromMap, bearingOf, rotationOf, fit, convergence, convergenceOf, fromTrueNorth, trueNorthOf, lonLatOf, siteArgs, systemsAt, checks, crsOf, placementOf, rigidOf, mapPlaceOf, headOf, headSource, groundPlaceOf, diagnose, northOf };
  });
})();

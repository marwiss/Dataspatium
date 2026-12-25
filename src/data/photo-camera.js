// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A photo placed in a building model (PLAN 13, decision B-82: placed by hand): the camera of the photo as BCF has it, from where the
 * person put it on the storey's plan, the direction of the arrow, the tilt, the eye height and the field of view out of the photo's
 * EXIF. Pure logic, shared by the placement in Kontrollera (ui/kinds/photo-place) and later the field app. The model's own axes are
 * X east, Y north (the project's north) and Z up, in metres; a heading is in degrees clockwise from north, a tilt in degrees above
 * the horizon, and BCF's field of view is the vertical one (BCF 3.0 visinfo.xsd: "Vertical field of view, in degrees", 0–180).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/photo-camera', [], () => {
    const DEG = Math.PI / 180;
    /** The diagonal of the 36 × 24 mm frame that a 35 mm equivalent focal length refers to. */
    const FRAME_DIAGONAL = Math.hypot(36, 24);
    /** A phone's main camera, when the photo says nothing about its lens. */
    const DEFAULT_F35 = 26;
    /** The eye height above the floor, in metres. */
    const EYE = 1.6;
    /** Millimetres per unit of EXIF's FocalPlaneResolutionUnit (2 inch, the standard's default; 3 cm; 4 mm). */
    const UNIT_MM = { 2: 25.4, 3: 10, 4: 1 };
    /** The limits of the sliders: tilt in degrees up or down, field of view in degrees, eye height in metres (a photo from a roof or a drone too, and one from ground below the floor). */
    const LIMITS = { tilt: 60, fovMin: 10, fovMax: 120, eyeMin: -50, eyeMax: 500 };
    /** The size of one nudge: metres forward or to the side, degrees of heading, tilt and field of view, metres of eye height. */
    const STEPS = { forward: 0.1, side: 0.1, heading: 1, tilt: 1, fov: 1, eye: 0.05 };
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const wrap = (a) => ((a % 360) + 360) % 360;
    const round = (v, n = 4) => Math.round(v * 10 ** n) / 10 ** n;

    /**
     * The vertical field of view of a photo shown upright at width × height pixels, in degrees: from the 35 mm equivalent focal
     * length, else from the focal length and the sensor's size (its pixels per unit), else a phone's main camera.
     * @param {any} ex what data/exif.parse read, or null
     * @param {number} width @param {number} height
     * @returns {{fov: number, f35: number, from: 'f35'|'sensor'|'default'}}
     */
    function fovOf(ex, width, height) {
      const w = Number(width) > 0 ? Number(width) : 4; const h = Number(height) > 0 ? Number(height) : 3;
      const e = ex || {};
      let f35 = Number(e.focalLength35) > 0 ? Number(e.focalLength35) : 0;
      let from = f35 ? 'f35' : 'default';
      if (!f35 && Number(e.focalLength) > 0 && Number(e.focalPlaneX) > 0 && Number(e.focalPlaneY) > 0) {
        const mm = UNIT_MM[e.focalPlaneUnit] || UNIT_MM[2];
        const sensor = Math.hypot((Number(e.pixelWidth) || w) / Number(e.focalPlaneX), (Number(e.pixelHeight) || h) / Number(e.focalPlaneY)) * mm;
        if (sensor > 0) { f35 = Number(e.focalLength) * FRAME_DIAGONAL / sensor; from = 'sensor'; }
      }
      if (!f35) f35 = DEFAULT_F35;
      const fov = 2 * Math.atan((FRAME_DIAGONAL / 2 / f35) * (h / Math.hypot(w, h))) / DEG;
      return { fov: round(clamp(fov, LIMITS.fovMin, LIMITS.fovMax), 2), f35: round(f35, 1), from: /** @type {any} */ (from) };
    }

    /** The direction of a heading and a tilt, a unit vector in the model's axes. */
    function directionOf(heading, tilt = 0) {
      const a = heading * DEG; const b = tilt * DEG;
      return [Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b)];
    }
    /** The heading from one point to another on the plan, 0–360. */
    const headingOf = (dx, dy) => (dx || dy ? round(wrap(Math.atan2(dx, dy) / DEG), 2) : 0);
    /** The horizontal field of view of a vertical one at an aspect (width / height), in degrees. */
    const horizontalOf = (fov, aspect) => 2 * Math.atan(Math.tan((fov * DEG) / 2) * aspect) / DEG;

    /**
     * The BCF perspective camera of a placement in the model's own coordinates: at the point on the plan at eye height above the
     * floor, looking along the heading and tilt, the up vector at right angles to the direction (level, or leaning `roll` degrees to
     * the right in a camera solved from marks, data/photo-solve), the vertical field of view and the photo's aspect.
     * @param {{x: number, y: number, floor: number, eye?: number, heading: number, tilt?: number, roll?: number, fov: number, aspect: number}} p
     * @returns {{camera_view_point: any, camera_direction: any, camera_up_vector: any, field_of_view: number, aspect_ratio: number}}
     */
    function cameraOf(p) {
      const a = (Number(p.heading) || 0) * DEG; const b = (Number(p.tilt) || 0) * DEG;
      const dir = directionOf(Number(p.heading) || 0, Number(p.tilt) || 0);
      const r = (Number(p.roll) || 0) * DEG; const level = [-Math.sin(a) * Math.sin(b), -Math.cos(a) * Math.sin(b), Math.cos(b)]; const right = [Math.cos(a), -Math.sin(a), 0];
      const up = level.map((v, i) => v * Math.cos(r) + right[i] * Math.sin(r));
      const xyz = (v) => ({ x: round(v[0]), y: round(v[1]), z: round(v[2]) });
      const eye = Number.isFinite(Number(p.eye)) ? Number(p.eye) : EYE;
      return { camera_view_point: xyz([Number(p.x) || 0, Number(p.y) || 0, (Number(p.floor) || 0) + eye]), camera_direction: xyz(dir), camera_up_vector: xyz(up),
        field_of_view: round(clamp(Number(p.fov) || 60, LIMITS.fovMin, LIMITS.fovMax), 2), aspect_ratio: round(Number(p.aspect) > 0 ? Number(p.aspect) : 4 / 3) };
    }

    /**
     * A placement nudged one step: forward or back along the heading, to the right or left, the heading, the tilt, the field of view
     * or the eye height; `sign` is 1 or -1. Returns a new placement.
     * @param {any} p @param {'forward'|'side'|'heading'|'tilt'|'fov'|'eye'} what @param {number} sign
     */
    function nudged(p, what, sign) {
      const q = Object.assign({}, p);
      const s = sign < 0 ? -1 : 1;
      const a = (Number(p.heading) || 0) * DEG;
      if (what === 'forward') { q.x = round(p.x + Math.sin(a) * STEPS.forward * s); q.y = round(p.y + Math.cos(a) * STEPS.forward * s); }
      else if (what === 'side') { q.x = round(p.x + Math.cos(a) * STEPS.side * s); q.y = round(p.y - Math.sin(a) * STEPS.side * s); }
      else if (what === 'heading') q.heading = wrap(p.heading + STEPS.heading * s);
      else if (what === 'tilt') q.tilt = clamp(p.tilt + STEPS.tilt * s, -LIMITS.tilt, LIMITS.tilt);
      else if (what === 'fov') q.fov = clamp(p.fov + STEPS.fov * s, LIMITS.fovMin, LIMITS.fovMax);
      else if (what === 'eye') q.eye = round(clamp(p.eye + STEPS.eye * s, LIMITS.eyeMin, LIMITS.eyeMax), 2);
      return q;
    }

    /**
     * A point of a storey's plan picture (fractions 0–1 from its top left corner) in the model's coordinates, and back. The picture
     * is the orthographic view from above with north up: its centre, its height in metres and its size in pixels.
     * @param {{centre: number[], metresHigh: number, width: number, height: number}} plan
     */
    function toModel(plan, u, v) {
      const wide = plan.metresHigh * plan.width / plan.height;
      return [round(plan.centre[0] + (u - 0.5) * wide, 3), round(plan.centre[1] + (0.5 - v) * plan.metresHigh, 3)];
    }
    /** @param {{centre: number[], metresHigh: number, width: number, height: number}} plan @returns {number[]} fractions u, v */
    function toPlan(plan, x, y) {
      const wide = plan.metresHigh * plan.width / plan.height;
      return [(x - plan.centre[0]) / wide + 0.5, 0.5 - (y - plan.centre[1]) / plan.metresHigh];
    }

    /** Whether a point lies in a triangle given as x, y pairs at `i` of a flat list. */
    function inside(t, i, x, y) {
      const s = (ax, ay, bx, by) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
      const d1 = s(t[i], t[i + 1], t[i + 2], t[i + 3]); const d2 = s(t[i + 2], t[i + 3], t[i + 4], t[i + 5]); const d3 = s(t[i + 4], t[i + 5], t[i], t[i + 1]);
      return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
    }
    /** The room a point lies in, or null. @param {Array<{tris: number[]}>} rooms */
    function roomAt(rooms, x, y) {
      for (const r of rooms || []) for (let i = 0; i + 5 < r.tris.length; i += 6) if (inside(r.tris, i, x, y)) return r;
      return null;
    }
    /** The rooms of a storey: those whose shape spans the height half a metre above its floor. */
    const roomsOn = (rooms, floor) => (rooms || []).filter((r) => r.z[0] <= floor + 0.5 && r.z[1] >= floor + 0.5);
    /** Where to write a room's name: the middle of its triangles, weighted by their areas. @returns {number[]|null} */
    function middleOf(room) {
      let a = 0; let x = 0; let y = 0; const t = room.tris;
      for (let i = 0; i + 5 < t.length; i += 6) {
        const w = Math.abs((t[i + 2] - t[i]) * (t[i + 5] - t[i + 1]) - (t[i + 4] - t[i]) * (t[i + 3] - t[i + 1])) / 2;
        a += w; x += w * (t[i] + t[i + 2] + t[i + 4]) / 3; y += w * (t[i + 1] + t[i + 3] + t[i + 5]) / 3;
      }
      return a > 0 ? [x / a, y / a] : null;
    }

    /** The top-level arguments of a STEP entity's text (the `attribut` of the model's `_entities`). */
    function argsOf(text) {
      const out = []; let depth = 0; let quoted = false; let at = 0; const s = String(text || '');
      for (let i = 0; i < s.length; i++) {
        const c = s[i];
        if (c === "'") quoted = !quoted;
        else if (!quoted && c === '(') depth++;
        else if (!quoted && c === ')') depth--;
        else if (!quoted && depth === 0 && c === ',') { out.push(s.slice(at, i).trim()); at = i + 1; }
      }
      out.push(s.slice(at).trim());
      return out;
    }
    /** IFC's compound plane angle (degrees, minutes, seconds, millionths of a second) as degrees, or null. */
    function angleOf(arg) {
      const m = /^\(([^)]*)\)$/.exec(String(arg || '').trim());
      if (!m) return null;
      const v = m[1].split(',').map(Number);
      if (v.length < 3 || v.some((n) => !Number.isFinite(n))) return null;
      return v[0] + v[1] / 60 + v[2] / 3600 + (v[3] || 0) / 3.6e9;
    }
    /**
     * The site's place on earth from its STEP text (IfcSite: RefLatitude, RefLongitude and RefElevation), or null without one.
     * @param {string} text @returns {{lat: number|null, lon: number|null, elevation: number|null}|null}
     */
    function siteOf(text) {
      const a = argsOf(text);
      if (a.length < 12) return null;
      const elevation = Number(a[11]);
      const out = { lat: angleOf(a[9]), lon: angleOf(a[10]), elevation: a[11] !== '$' && Number.isFinite(elevation) ? elevation : null };
      return out.lat === null && out.elevation === null ? null : out;
    }
    /** The model's own north when nothing says otherwise: its +Y. */
    const MODEL_NORTH = { rotation: 0, from: 'model' };
    /**
     * The model's north from its STEP text (PLAN 13): IfcMapConversion's XAxisAbscissa and XAxisOrdinate when the file has one (they
     * take precedence over TrueNorth, as IFC 4.3 says, and python/dataspatium.py `_topo_north` reads them the same way), else the
     * model context's TrueNorth, else +Y. `rotation` is the angle in degrees from grid (or true) east to the model's X axis,
     * counter-clockwise; a bearing b is the model heading b + rotation. With a map conversion it also gives the CRS, the eastings and
     * northings of the model's origin and the scale, which place a GPS position in the model (pointOf).
     * @param {string} text the file, or its start @returns {{rotation: number, from: 'map'|'true_north'|'model', crs?: string, eastings?: number, northings?: number, scale?: number}}
     */
    function northOf(text) {
      const s = String(text || '');
      const entity = (re) => { const m = re.exec(s); return m ? argsOf(m[1]) : null; };
      const byId = (ref, type) => { const id = /^#(\d+)$/.exec(String(ref || '').trim()); return id ? entity(new RegExp('#' + id[1] + '\\s*=\\s*' + type + '\\s*\\(([^;\']*(?:\'[^\']*\'[^;\']*)*)\\)\\s*;', 'i')) : null; };
      const conversion = entity(/=\s*IFCMAPCONVERSION\s*\(([^;']*(?:'[^']*'[^;']*)*)\)\s*;/i);
      if (conversion) {
        const n = (i, d) => { const v = Number(conversion[i]); return conversion[i] !== '$' && conversion[i] !== undefined && Number.isFinite(v) ? v : d; };
        const a = n(5, 1); const b = n(6, 0);
        if (Math.hypot(a, b) > 0) {
          const crs = byId(conversion[1], 'IFCPROJECTEDCRS');
          const name = crs && crs[0] ? crs[0].replace(/^'|'$/g, '') : '';
          return { rotation: round(Math.atan2(b, a) / DEG, 6), from: 'map', crs: name, eastings: n(2, 0), northings: n(3, 0), height: n(4, null), scale: n(7, 1) || 1 };
        }
      }
      const contexts = [];
      const re = /=\s*IFCGEOMETRICREPRESENTATIONCONTEXT\s*\(([^;']*(?:'[^']*'[^;']*)*)\)\s*;/ig;
      for (let m = re.exec(s); m; m = re.exec(s)) contexts.push(argsOf(m[1]));
      const context = contexts.find((c) => /'model'/i.test(String(c[1]))) || contexts[0];
      const dir = context ? byId(context[5], 'IFCDIRECTION') : null;
      const ratios = dir ? /^\(([^)]*)\)$/.exec(String(dir[0]).trim()) : null;
      if (ratios) {
        const v = ratios[1].split(',').map(Number);
        if (v.length >= 2 && v.every(Number.isFinite) && Math.hypot(v[0], v[1]) > 0) return { rotation: round(Math.atan2(v[0], v[1]) / DEG, 6), from: 'true_north' };
      }
      return Object.assign({}, MODEL_NORTH);
    }
    /** How far a bearing from true north is turned in the model: a map conversion counts from grid north, which lies its `convergence` (data/georef northOf) from true north. */
    const turnOf = (north) => ((north && Number(north.rotation)) || 0) - ((north && Number(north.convergence)) || 0);
    /** A bearing (degrees clockwise from true north) as a heading in the model, and back. @param {any} [north] */
    const headingFromBearing = (bearing, north) => round(wrap(Number(bearing) + turnOf(north)), 2);
    const bearingFromHeading = (heading, north) => round(wrap(Number(heading) - turnOf(north)), 2);
    /**
     * A GPS position as a point of the model. With a map conversion and `project` (lat, lon → eastings and northings in its CRS) it
     * is the conversion turned back; otherwise metres east and north of the site's reference point, taken to be the model's origin,
     * turned by the model's north. Null without either.
     * @param {any} site @param {number} lat @param {number} lon @param {any} [north] northOf
     * @param {((lat: number, lon: number) => number[]|null)|null} [project]
     */
    function pointOf(site, lat, lon, north, project) {
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
      const r = ((north && Number(north.rotation)) || 0) * DEG;
      const turn = (e, n, k) => [round((Math.cos(r) * e + Math.sin(r) * n) / k, 2), round((-Math.sin(r) * e + Math.cos(r) * n) / k, 2)];
      const en = north && north.from === 'map' && project ? project(lat, lon) : null;
      if (en) return turn(en[0] - (north.eastings || 0), en[1] - (north.northings || 0), north.scale || 1);
      if (!site || site.lat === null || site.lon === null) return null;
      return turn((lon - site.lon) * 111320 * Math.cos(site.lat * DEG), (lat - site.lat) * 110574, 1);
    }
    /**
     * The storey a photo was taken on: from its GPS altitude above the site's elevation when both are known (the highest storey
     * at or below the floor under the eye), else the lowest.
     * @param {Array<{elevation: number|null}>} storeys in order of elevation @param {any} ex @param {any} site
     * @returns {{index: number, from: 'gps'|'lowest'}}
     */
    function storeyFor(storeys, ex, site) {
      const alt = ex && typeof ex.altitude === 'number' ? ex.altitude : null;
      if (alt !== null && site && typeof site.elevation === 'number' && storeys.length) {
        const floor = alt - site.elevation - EYE;
        let index = 0;
        storeys.forEach((s, i) => { if (typeof s.elevation === 'number' && s.elevation <= floor + 0.5) index = i; });
        return { index, from: 'gps' };
      }
      return { index: 0, from: 'lowest' };
    }

    return { fovOf, directionOf, headingOf, horizontalOf, cameraOf, nudged, toModel, toPlan, roomAt, roomsOn, middleOf, argsOf, siteOf, northOf, headingFromBearing, bearingFromHeading, pointOf, storeyFor, EYE, DEFAULT_F35, LIMITS, STEPS, MODEL_NORTH };
  });
})();

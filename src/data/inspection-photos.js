// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Many photos of an inspection, from a drone or a phone, as cameras in a model (P-231): where each was taken from its EXIF (position,
 * altitude, direction, lens) and, for a drone's, the camera's own direction, tilt and height above the take-off from the picture's XMP
 * (the attributes DJI and others write). `placeOf` gives a placement of data/photo-camera, or says what is missing, and `hitsOf` the
 * element each photo looks at. No DOM, no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/inspection-photos', ['data/photo-camera', 'data/magnetic'], (camera, magnetic) => {
    /** XMP stands near the start of a JPEG, before the picture itself. */
    const HEAD = 262144;
    /** The names in XMP, whatever the prefix. */
    const NAMES = { yaw: 'GimbalYawDegree', pitch: 'GimbalPitchDegree', body: 'FlightYawDegree', relative: 'RelativeAltitude' };
    /**
     * The camera's direction from a drone's XMP: `yaw` clockwise from north, `pitch` above the horizon (-90 straight down), `relative`
     * metres above the take-off; null for what the file lacks. @param {Uint8Array} bytes
     * @returns {{yaw: number|null, pitch: number|null, relative: number|null}}
     */
    function droneOf(bytes) {
      const text = new TextDecoder('latin1').decode(bytes.subarray(0, HEAD));
      const read = (name) => { const m = new RegExp(`[\\w-]+:${name}\\s*(?:=\\s*["']|>)\\s*([+-]?\\d+(?:\\.\\d+)?)`).exec(text); const v = m ? Number(m[1]) : NaN; return Number.isFinite(v) ? v : null; };
      const yaw = read(NAMES.yaw); const pitch = read(NAMES.pitch);
      return { yaw: yaw === null ? read(NAMES.body) : yaw, pitch: pitch === null ? null : Math.max(-90, Math.min(90, pitch)), relative: read(NAMES.relative) };
    }
    /**
     * How far true north lies clockwise from the map's north at a place, in degrees: a compass bearing follows the first, a model with a
     * map conversion the second. @param {((lat: number, lon: number) => number[]|null)|null} project @param {number} lat @param {number} lon
     */
    function convergence(project, lat, lon) {
      const a = project ? project(lat, lon) : null; const b = project ? project(lat + 0.001, lon) : null;
      return a && b ? Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI : 0;
    }
    /** No farther than this from the camera, and not what the camera's own place stands in when the GPS is a little off, in metres. */
    const REACH = 300; const NEAR = 0.2;
    /** Where the lines beside the middle go: this part of the way from the middle of the picture to its edge. */
    const BESIDE = 0.2;
    /** The directions a photo is tried along: its middle first, then a little to each side. @param {any} place @returns {number[][]} unit vectors in the model */
    function linesOf(place) {
      const c = camera.cameraOf(place); const d = [c.camera_direction.x, c.camera_direction.y, c.camera_direction.z]; const u = [c.camera_up_vector.x, c.camera_up_vector.y, c.camera_up_vector.z];
      const r = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
      const high = Math.tan(c.field_of_view * Math.PI / 360) * BESIDE; const wide = high * c.aspect_ratio;
      return [[0, 0], [wide, 0], [-wide, 0], [0, high], [0, -high]].map(([a, b]) => { const v = [0, 1, 2].map((k) => d[k] + a * r[k] + b * u[k]); const l = Math.hypot(v[0], v[1], v[2]); return v.map((x) => x / l); });
    }
    /** Where a line meets a box, or -1. */
    function boxed(o, d, min, max, far) {
      let from = 0; let to = far;
      for (let k = 0; k < 3; k++) {
        if (Math.abs(d[k]) < 1e-12) { if (o[k] < min[k] || o[k] > max[k]) return -1; continue; }
        const a = (min[k] - o[k]) / d[k]; const b = (max[k] - o[k]) / d[k];
        from = Math.max(from, Math.min(a, b)); to = Math.min(to, Math.max(a, b));
        if (from > to) return -1;
      }
      return from;
    }
    /** How far along a line a triangle is met, or Infinity (Möller and Trumbore). */
    function met(o, d, p, a, b, c) {
      const e = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]]; const f = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      const h = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]]; const det = e[0] * h[0] + e[1] * h[1] + e[2] * h[2];
      if (Math.abs(det) < 1e-14) return Infinity;
      const s = [o[0] - p[a], o[1] - p[a + 1], o[2] - p[a + 2]]; const u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det;
      if (u < 0 || u > 1) return Infinity;
      const q = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]]; const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det;
      if (v < 0 || u + v > 1) return Infinity;
      return (f[0] * q[0] + f[1] * q[1] + f[2] * q[2]) / det;
    }
    /**
     * The element each line meets first. @param {{batches: any[], byElement: Map<number, number[]>, stats: Map<number, any>}} meshes viz/model-draw meshesOf
     * @param {Array<{o: number[], d: number[]}>} lines from a point in a direction, both in the meshes' own axes @param {(id: number) => boolean} skip
     * @returns {Promise<Array<{id: number, t: number}|null>>}
     */
    async function firstOf(meshes, lines, skip) {
      const best = lines.map(() => /** @type {{id: number, t: number}|null} */ (null)); let since = performance.now();
      const reach = (i) => { const b = best[i]; return b ? b.t : REACH; };
      for (const [id, list] of meshes.byElement) {
        const box = meshes.stats.get(id);
        if (!box || skip(id)) continue;
        const on = [];
        for (let i = 0; i < lines.length; i++) if (boxed(lines[i].o, lines[i].d, box.min, box.max, reach(i)) >= 0) on.push(i);
        if (!on.length) continue;
        for (let r = 0; r + 2 < list.length; r += 3) {
          const batch = meshes.batches[list[r]];
          if (!batch || batch.points) continue;
          const pos = batch.positions; const index = batch.index; const end = list[r + 1] + list[r + 2];
          for (let k = list[r + 1]; k + 2 < end; k += 3) {
            for (const i of on) { const t = met(lines[i].o, lines[i].d, pos, index[k] * 3, index[k + 1] * 3, index[k + 2] * 3); if (t > NEAR && t < reach(i)) best[i] = { id, t }; }
            if ((k & 4095) < 3 && performance.now() - since > 25) { await new Promise((resolve) => setTimeout(resolve, 0)); since = performance.now(); }
          }
        }
      }
      return best;
    }
    /**
     * The element in the middle of each placed photo, else the nearest a little beside it, null where there is only sky. The camera's
     * place is the photo's own GPS, so the element is a proposal that the person can turn down.
     * @param {any} meshes @param {any[]} places from placeOf @param {(id: number) => boolean} skip
     * @param {{point: (p: number[]) => number[], direction: (d: number[]) => number[]}} into the model's coordinates to the meshes' own
     * @returns {Promise<Array<number|null>>} element ids
     */
    async function hitsOf(meshes, places, skip, into) {
      const lines = [];
      for (const p of places) { const o = into.point([p.x, p.y, (p.floor || 0) + p.eye]); for (const d of linesOf(p)) lines.push({ o, d: into.direction(d) }); }
      const got = await firstOf(meshes, lines, skip);
      return places.map((_p, i) => { const five = got.slice(i * 5, i * 5 + 5); const beside = five.filter(Boolean).sort((a, b) => /** @type {any} */ (a).t - /** @type {any} */ (b).t)[0]; const hit = five[0] || beside; return hit ? hit.id : null; });
    }
    const number = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    /**
     * A photo's place in the model. `height` says where the camera's height comes from: `gps` the altitude above the sea against the
     * model's own (its map conversion's height, else the site's), `takeoff` the height above the take-off, which stands at `ground` in
     * the model; a height that the person has written for the photo (`z`, in the model) goes before both. `magnetic` says what a direction from magnetic north is turned by (data/magnetic); a drone's own is from true north.
     * @param {{exif: any, drone?: any, width: number, height: number, z?: number|null}} photo
     * @param {{site: any, north: any, project: ((lat: number, lon: number) => number[]|null)|null}} model
     * @param {{height: 'gps'|'takeoff', ground?: number, magnetic?: {by?: 'model'|'own'|'none', own?: number}}} options
     * @returns {{place: {x: number, y: number, floor: number, eye: number, heading: number, tilt: number, fov: number, aspect: number}|null, why: ''|'position'|'model'|'direction'|'height', magnetic?: any}}
     */
    function placeOf(photo, model, options) {
      const ex = photo.exif || {}; const drone = photo.drone || {};
      const no = (why) => ({ place: null, why: /** @type {any} */ (why) });
      if (number(ex.lat) === null || number(ex.lon) === null || (ex.lat === 0 && ex.lon === 0)) return no('position');
      const at = camera.pointOf(model.site, ex.lat, ex.lon, model.north, model.project);
      if (!at) return no('model');
      const pitch = number(drone.pitch);
      const told = number(drone.yaw) !== null ? { bearing: drone.yaw, magnetic: null } : magnetic.trueBearing(ex, options.magnetic);
      let bearing = told.bearing;
      // Straight down there is no heading to lack: north is up in the picture.
      if (bearing === null && !(pitch !== null && pitch < -85)) return no('direction');
      // The convergence where the camera is, not at the model's origin (north.convergence): a drone can be far from it.
      if (bearing !== null && model.north && model.north.from === 'map') bearing += convergence(model.project, ex.lat, ex.lon);
      const scale = (model.north && Number(model.north.scale)) || 1;
      let z = null;
      if (number(photo.z) !== null) z = photo.z;
      else if (options.height === 'takeoff') { if (number(drone.relative) !== null) z = (Number(options.ground) || 0) + drone.relative; }
      else if (number(ex.altitude) !== null) {
        const zero = model.north && model.north.from === 'map' && number(model.north.height) !== null ? model.north.height : model.site ? number(model.site.elevation) : null;
        if (zero !== null) z = (ex.altitude - zero) / scale;
      }
      if (z === null) return no('height');
      const lens = camera.fovOf(ex, photo.width, photo.height);
      return { place: { x: at[0], y: at[1], floor: 0, eye: Math.round(z * 100) / 100, heading: camera.headingFromBearing(bearing === null ? 0 : bearing, model.north && { rotation: model.north.rotation }), tilt: pitch === null ? 0 : pitch, fov: lens.fov, aspect: photo.width / photo.height }, why: '', magnetic: told.magnetic };
    }
    return { droneOf, placeOf, convergence, hitsOf };
  });
})();

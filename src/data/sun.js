// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where the sun stands over a model at a moment (P-329): the sun's azimuth and height from the solar position formulas of NOAA's
 * Global Monitoring Laboratory (after Jean Meeus, Astronomical Algorithms; within a few hundredths of a degree for our time, with
 * the refraction of the air near the horizon), turned into the model's own axes by its place and north. The place comes from the
 * model's map conversion (IfcMapConversion with IfcProjectedCRS), else from the latitude and longitude of its IfcSite; north from the
 * map conversion with the meridian convergence of its system there, else from TrueNorth, else the model's Y axis. Nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/sun', ['data/georef', 'data/photo-camera'], (georef, camera) => {
    const RAD = Math.PI / 180;
    const sin = (d) => Math.sin(d * RAD); const cos = (d) => Math.cos(d * RAD); const tan = (d) => Math.tan(d * RAD);
    const turn = (d) => ((d % 360) + 360) % 360;

    /**
     * The sun at a moment and a place: its azimuth in degrees clockwise from true north and its height over the horizon in degrees.
     * @param {Date} when @param {number} lat @param {number} lon east of Greenwich @returns {{azimuth: number, altitude: number}}
     */
    function position(when, lat, lon) {
      const { azimuth, height: h } = bare(when, lat, lon);
      const lift = h > 85 ? 0 : h > 5 ? (58.1 / tan(h) - 0.07 / tan(h) ** 3 + 0.000086 / tan(h) ** 5) / 3600 : h > -0.575 ? (1735 + h * (-518.2 + h * (103.4 + h * (-12.79 + h * 0.711)))) / 3600 : -20.772 / tan(h) / 3600;
      return { azimuth, altitude: h + lift };
    }
    /** The same without the air's refraction: the height of the sun's centre. @param {Date} when @param {number} lat @param {number} lon */
    function bare(when, lat, lon) {
      const day = when.getTime() / 86400000 + 2440587.5; const c = (day - 2451545) / 36525;
      const l0 = turn(280.46646 + c * (36000.76983 + c * 0.0003032)); const m = 357.52911 + c * (35999.05029 - 0.0001537 * c);
      const e = 0.016708634 - c * (0.000042037 + 0.0000001267 * c);
      const centre = sin(m) * (1.914602 - c * (0.004817 + 0.000014 * c)) + sin(2 * m) * (0.019993 - 0.000101 * c) + sin(3 * m) * 0.000289;
      const node = 125.04 - 1934.136 * c; const lambda = l0 + centre - 0.00569 - 0.00478 * sin(node);
      const oblique = 23 + (26 + (21.448 - c * (46.815 + c * (0.00059 - c * 0.001813))) / 60) / 60 + 0.00256 * cos(node);
      const decl = Math.asin(sin(oblique) * sin(lambda)) / RAD;
      const y = tan(oblique / 2) ** 2;
      const equation = 4 / RAD * (y * sin(2 * l0) - 2 * e * sin(m) + 4 * e * y * sin(m) * cos(2 * l0) - 0.5 * y * y * sin(4 * l0) - 1.25 * e * e * sin(2 * m));
      const minutes = (when.getTime() / 60000) % 1440;
      const hour = turn((minutes + equation + 4 * lon) / 4 - 180);
      const h = Math.asin(Math.max(-1, Math.min(1, sin(lat) * sin(decl) + cos(lat) * cos(decl) * cos(hour)))) / RAD;
      const azimuth = turn(Math.atan2(sin(hour), cos(hour) * sin(lat) - tan(decl) * cos(lat)) / RAD + 180);
      return { azimuth, height: h };
    }
    /** The height of the sun's centre when its upper edge is at a level horizon, with the usual refraction there (34′) and half its breadth (16′). */
    const EDGE = -0.8333;
    /**
     * A day of the sun, from midnight to midnight in the computer's own time zone: when its upper edge comes over and goes under a level
     * horizon (null when it does not), whether it is up or down all day, when it stands highest, and its path every ten minutes with the
     * rise and the set among them (`up`: whether any of it is over the horizon). @param {Date} midnight @param {number} lat @param {number} lon
     * The next midnight is counted from the first: new Date(2, …) is 1902, and a year half written would give nineteen centuries of sun.
     */
    function dayOf(midnight, lat, lon) {
      const from = midnight.getTime(); const next = new Date(from); next.setDate(next.getDate() + 1); const to = next.getTime(); const STEP = 600000;
      const over = (/** @type {number} */ ms) => bare(new Date(ms), lat, lon).height - EDGE;
      /** @type {number[]} */ const at = []; for (let ms = from; ms < to; ms += STEP) at.push(ms); at.push(to);
      let rise = null; let set = null; let best = from;
      for (let i = 1; i < at.length; i++) {
        if (over(at[i]) > over(best)) best = at[i];
        const up = over(at[i]) > 0; if (up === over(at[i - 1]) > 0) continue;
        let a = at[i - 1]; let b = at[i]; while (b - a > 500) { const m = (a + b) / 2; if (over(m) > 0 === up) b = m; else a = m; }
        if (up) { if (!rise) rise = new Date(b); } else set = new Date(b);
      }
      let a = Math.max(from, best - STEP); let b = Math.min(to, best + STEP); while (b - a > 500) { const m = (b - a) / 3; if (over(a + m) < over(b - m)) a += m; else b -= m; }
      const noon = new Date((a + b) / 2); const always = rise || set ? null : over(best) > 0 ? 'up' : 'down';
      const path = at.map((ms) => new Date(ms)).concat([rise, set].filter((x) => x !== null)).sort((x, y) => x.getTime() - y.getTime()).map((when) => { return Object.assign({ when, up: when === rise || when === set || over(when.getTime()) > 0 }, position(when, lat, lon)); });
      return { rise, set, always, noon: { when: noon, altitude: position(noon, lat, lon).altitude }, path };
    }
    /**
     * The direction towards the sun in the model's own axes (Z up, length one). @param {{azimuth: number, altitude: number}} at
     * @param {{rotation: number, convergence: number}} north rotation: from grid or true east to the model's X axis, counter-clockwise;
     *   convergence: the bearing of grid north from true north @returns {number[]}
     */
    function towards(at, north) {
      const a = 90 - (at.azimuth - north.convergence) - north.rotation;
      return [cos(a) * cos(at.altitude), sin(a) * cos(at.altitude), sin(at.altitude)];
    }
    /**
     * A model's place and north for the sun. `from` says where the place was read ('map' or 'site'), `north` where north was ('map',
     * 'true_north' or 'model'), `preset` that the latitude and longitude look written by a program for want of any.
     * @param {string|null} text the file's statements (data/georef headOf) @param {any} placement data/georef placementOf's
     * @returns {{lat: number, lon: number, rotation: number, convergence: number, from: 'map'|'site', north: 'map'|'true_north'|'model', preset: boolean}|null}
     */
    function placeIn(text, placement) {
      const p = placement && placement.crs ? placement : text ? georef.rigidOf(text) : null;
      const at = p ? georef.lonLatOf(p.crs, p.eastings, p.northings) : null;
      if (at) return { lon: at[0], lat: at[1], rotation: p.rotation, convergence: georef.convergenceOf(p), from: 'map', north: 'map', preset: false };
      if (!text) return null;
      const m = /=\s*IFCSITE\s*\(([^;']*(?:'[^']*'[^;']*)*)\)\s*;/i.exec(text); const site = m ? camera.siteOf(m[1]) : null;
      if (!site || site.lat === null || site.lon === null) return null;
      const north = georef.northOf(text);
      return { lat: site.lat, lon: site.lon, rotation: north ? north.rotation : 0, convergence: north ? north.convergence : 0, from: 'site', north: north ? north.from : 'model', preset: georef.diagnose(text).findings.some((f) => f.code === 'latlon_preset') };
    }
    /** The same for a model dataset; null when it says nowhere. data/model-links needs the 3D view, which draws the sun's path, so it is asked for here. @param {string} id */
    async function placeOf(id) { const links = D.require('data/model-links'); return placeIn(await links.headOf(id), await links.placementOf(id)); }
    return { position, dayOf, towards, placeIn, placeOf };
  });
})();

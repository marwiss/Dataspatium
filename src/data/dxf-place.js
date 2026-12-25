// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The unit and the coordinate system of a DXF drawing, proposed from what the reader found (data/dxf `summary`) for the person to
 * confirm at the import (ui/datasets/dxf-place-form); the choice is kept in the dataset's facts as `place`, beside what the file says.
 * $INSUNITS is often missing or left at a program's default, so it holds only when the drawing agrees with it: a drawing whose
 * positions fit a Swedish system in another unit is in that unit, and so is one whose letters or size would be absurd in the file's.
 * SWEREF 99 TM and RT 90 2,5 gon V are known by the positions alone. The local zones of SWEREF 99 share the same false easting, so for
 * them the zone is left to the person (`zones`). `swapped` is a drawing with x to the north, as surveyors write positions.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/dxf-place', ['data/geo'], (geo) => {
    /** Metres per drawing unit, of the units to choose from and the others $INSUNITS gives. */
    const FACTORS = { m: 1, dm: 0.1, cm: 0.01, mm: 0.001, in: 0.0254, ft: 0.3048, km: 1000, mi: 1609.344, yd: 0.9144, mil: 0.0000254, 'µin': 2.54e-8 };
    /** The units to choose from, those an underlay can have (data/underlays). */
    const UNITS = ['m', 'dm', 'cm', 'mm', 'in', 'ft'];
    /** Where Sweden lies in its systems, [east from, east to], in metres; the northings are the same but for the odd kilometre. */
    const EAST = { 3006: [250000, 930000], zone: [40000, 249999], 3021: [1190000, 1910000] };
    const NORTH = [6100000, 7700000];
    /** The height of a drawing's letters and its size as they can be, in metres. */
    const LETTERS = [0.0015, 30];
    const SIZE = [0.3, 1000000];
    const within = (v, [a, b]) => v >= a && v <= b;

    /** The system a box in metres lies in, and whether x is its northing; null for none. @param {number[]} b */
    function systemOf(b) {
      for (const swapped of [false, true]) {
        const [e0, n0, e1, n1] = swapped ? [b[1], b[0], b[3], b[2]] : b;
        if (!within(n0, NORTH) || !within(n1, NORTH)) continue;
        const hit = Object.keys(EAST).find((k) => within(e0, EAST[k]) && within(e1, EAST[k]));
        if (hit) return { crs: hit === 'zone' ? '' : hit, zones: hit === 'zone', swapped };
      }
      return null;
    }

    /**
     * @param {{units?: string, bounds?: number[], core?: number[], textHeight?: number, crs?: string}} summary the reader's; `core` is where
     *   nine tenths of the objects lie, so that a stray one does not matter, and `crs` a system the file names itself
     * @returns {{units: string, unitsFrom: 'file'|'place'|'text'|'size', fileUnits: string, crs: string, zones: boolean, swapped: boolean}}
     */
    function propose(summary) {
      const s = summary || {}; const file = FACTORS[s.units || ''] ? String(s.units) : '';
      const boxes = [s.core, s.bounds].filter((b) => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite));
      const own = geo.crsCode(s.crs);
      let found = null; let units = '';
      for (const u of Array.from(new Set([file, 'm', 'mm', 'cm', 'dm'])).filter(Boolean)) {
        for (const b of boxes) { found = found || systemOf(b.map((v) => v * FACTORS[u])); }
        if (found) { units = u; break; }
      }
      const at = { fileUnits: file, crs: own ? String(own) : found ? found.crs : '', zones: !own && !!found && found.zones, swapped: !!found && found.swapped };
      if (found) return Object.assign({ units, unitsFrom: /** @type {any} */ (units === file ? 'file' : 'place') }, at);
      const b = boxes[boxes.length - 1] || [0, 0, 1, 1];
      const size = Math.max(b[2] - b[0], b[3] - b[1]); const letters = Number(s.textHeight) || 0;
      const fits = (u) => within(size * FACTORS[u], SIZE) && (!letters || within(letters * FACTORS[u], LETTERS));
      if (file && fits(file)) return Object.assign({ units: file, unitsFrom: /** @type {any} */ ('file') }, at);
      // Letters are 2–5 mm on paper at 1:20 to 1:1000: some tens in millimetres, less than one or a few in metres.
      if (letters >= 40) return Object.assign({ units: 'mm', unitsFrom: /** @type {any} */ ('text') }, at);
      if (letters > 0 && letters <= 3 && size < 100000 && fits('m')) return Object.assign({ units: 'm', unitsFrom: /** @type {any} */ ('text') }, at);
      return Object.assign({ units: size >= 5000 ? 'mm' : 'm', unitsFrom: /** @type {any} */ ('size') }, at);
    }

    /** A person's choice as it is kept; null for none. @param {any} place @returns {{units: string, crs: string, swapped: boolean}|null} */
    function normalize(place) {
      if (!place || !UNITS.includes(place.units)) return null;
      const code = geo.crsCode(place.crs);
      return { units: place.units, crs: code ? 'EPSG:' + code : '', swapped: !!place.swapped };
    }
    return { UNITS, FACTORS, propose, normalize };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where what is swept along a line is cut (Väg 15, core 1.112.0's split_along): the stations as a person writes them, the distances
 * along the line they are, and the stretch each element has, in the file and after the steps. A station and a distance are two
 * things: the station can leap, so the same one can lie at two places on a line, which is said and not guessed. Pure; metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/split-along', [], () => {
    const tidy = (/** @type {number} */ v) => Math.round(v * 1000) / 1000 + 0;
    /** The shortest stretch the core sweeps (m). */
    const LEAST = 0.01;
    /** The most cuts of one element, the core's max_ids. */
    const MOST = 500;

    /** A station: 1/250,5, 1+250.5 or metres. @param {string} word @returns {number|null} */
    function stationOf(word) {
      const m = /^([-−]?)(?:(\d+)[/+])?(\d+(?:[.,]\d+)?)$/.exec(word); if (!m) return null;
      const v = (m[2] ? Number(m[2]) * 1000 : 0) + Number(m[3].replace(',', '.')); return m[1] ? -v : v;
    }
    /** The stations of a text, parted by semicolons or spaces, and the words that are none. @param {string} text @returns {{stations: number[], odd: string[]}} */
    function read(text) {
      const out = { stations: /** @type {number[]} */ ([]), odd: /** @type {string[]} */ ([]) };
      for (const word of String(text || '').split(/[;\s]+/).filter(Boolean)) { const v = stationOf(word); if (v === null) out.odd.push(word); else out.stations.push(v); }
      return out;
    }
    /**
     * The distances from `a` to `b` along a line that have a station. @param {any} line data/alignment's @param {any[]} referents the line's, with their distance `at` or `distance`
     * @param {number} station @param {number} a @param {number} b @returns {number[]}
     */
    function distancesAt(line, referents, station, a, b) {
      const stops = [0].concat(referents.map((r) => Number(r.at === undefined || r.at === null ? r.distance : r.at))).filter((d) => d >= 0 && d < line.length).sort((x, y) => x - y).concat([line.length]);
      const out = /** @type {number[]} */ ([]);
      for (let i = 0; i + 1 < stops.length; i++) {
        const [from, to] = [stops[i], stops[i + 1]]; if (to - from < 1e-6) continue;
        const first = line.station(from); const way = line.station(from + (to - from) / 2) < first ? -1 : 1; const d = from + (station - first) * way;
        // A stretch's end has the station the next one begins with, unless it is the line's.
        if (d >= from - 1e-6 && (d < to - 1e-6 || (i + 2 === stops.length && d <= to + 1e-6)) && d > a + 1e-6 && d < b - 1e-6 && !out.some((x) => Math.abs(x - d) < 1e-6)) out.push(tidy(d));
      }
      return out;
    }
    /** The cuts at every even `step` of the distance between a and b, counted from the line's start. @param {number} step @param {number} a @param {number} b */
    function even(step, a, b) {
      const out = []; if (!(step > 0) || (b - a) / step > MOST + 1) return null;
      for (let k = Math.floor(a / step) + 1; k * step < b - LEAST; k++) if (k * step > a + LEAST) out.push(tidy(k * step));
      return out;
    }
    /**
     * What steps make of the stretches: those of what they sweep and cut, and the first part left of what the file has.
     * @param {any[]} ops @param {Map<string, {line: any, from: number, to: number|null}>} file the file's, by id
     * @returns {Map<string, {line: any, from: number, to: number|null}>} to null: to the line's end
     */
    function after(ops, file) {
      const out = new Map(file);
      for (const op of ops) {
        const along = op.tool === 'create_element' && op.shape && op.shape.alignment;
        // A shape that changes along the line begins and ends with its first and last section.
        const ends = (/** @type {any[]} */ rows) => ({ from: Number(rows[0].distance), to: Number(rows[rows.length - 1].distance) });
        if (along && op.ref) out.set(String(op.ref), Object.assign({ line: along.id }, along.sections ? ends(along.sections) : { from: Number(along.from) || 0, to: along.to === null || along.to === undefined ? null : Number(along.to) }));
        else if (op.tool === 'edit_sections') { const was = out.get(String(op.id)); if (was) out.set(String(op.id), Object.assign({}, was, ends(op.sections))); }
        else if (op.tool === 'create_pavement' && op.ref) { const one = op.ids.map((/** @type {any} */ x) => out.get(String(x))).find(Boolean); if (one) out.set(String(op.ref), one); }
        else if (op.tool === 'split_along') {
          const was = out.get(String(op.id)); if (!was) continue;
          const cuts = op.at.slice().sort((/** @type {number} */ x, /** @type {number} */ y) => x - y).filter((/** @type {number} */ d) => d > was.from && (was.to === null || d < was.to)); if (!cuts.length) continue;
          out.set(String(op.id), Object.assign({}, was, { to: cuts[0] }));
          cuts.forEach((/** @type {number} */ d, /** @type {number} */ i) => { if (op.refs && op.refs[i]) out.set(String(op.refs[i]), { line: was.line, from: d, to: i + 1 < cuts.length ? cuts[i + 1] : was.to }); });
        }
      }
      return out;
    }
    return { read, stationOf, distancesAt, even, after, LEAST, MOST };
  });
})();

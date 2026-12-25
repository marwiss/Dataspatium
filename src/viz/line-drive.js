// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The ride along a line (P-1946): where the eye stands and which way it looks at a distance along the line of an IfcAlignment
 * (data/alignment `lineOf`), and the clock that moves it at a steady speed. Pure of the page and the view: the caller draws.
 * Distances are along the line in plan, metres; `left` is plus to the left of the way the line runs, as in IFC (OffsetLateral).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/line-drive', [], () => {
    /** Half the stretch (m) that the direction is taken over: a corner in plan is turned through, not jumped. */
    const REACH = 0.25;
    /** The height of the line at a distance: its profile's, past the profile's ends the height there, 0 without any profile. @param {any} line @param {number} d */
    function heightAt(line, d) {
      const p = line.at(d);
      if (p && p.z !== null) return p.z;
      let best = /** @type {{z: number, off: number}|null} */ (null);
      for (const v of line.profile || []) for (const end of [v.from, v.from + v.length]) { const q = line.at(end); const off = Math.abs(end - d); if (q && q.z !== null && (!best || off < best.off)) best = { z: q.z, off }; }
      return best ? best.z : p ? p.flat : 0;
    }
    /**
     * The eye at a distance along the line, and the way it looks: along the line with its gradient, the other way when `back`.
     * @param {any} line data/alignment's lineOf @param {number} d @param {{eye?: number, left?: number, back?: boolean}} [how] eye: metres over the line
     * @returns {{d: number, station: number, eye: number[], look: number[]}|null} in the model's own coordinates, `look` a unit vector
     */
    function poseOf(line, d, how = {}) {
      const at = Math.max(0, Math.min(line.length, d)); const p = line.at(at);
      const from = Math.max(0, at - REACH); const to = Math.min(line.length, at + REACH); const a = line.at(from); const b = line.at(to);
      if (!p || !a || !b) return null;
      const run = Math.hypot(b.x - a.x, b.y - a.y); if (!run) return null;
      const [ux, uy, uz] = [(b.x - a.x) / run, (b.y - a.y) / run, (heightAt(line, to) - heightAt(line, from)) / run];
      const left = how.left || 0; const turn = (how.back ? -1 : 1) / Math.hypot(1, uz);
      return { d: at, station: p.station, eye: [p.x - uy * left, p.y + ux * left, heightAt(line, at) + (how.eye || 0)], look: [ux * turn, uy * turn, uz * turn] };
    }
    /**
     * The distances of a film of the whole ride: as many pictures a second as asked for, fewer than `most` in all. `faster` is how
     * many times faster than the speed the film then goes (1 when all of it fits).
     * @param {number} length @param {number} speed m/s @param {{back?: boolean, rate: number, most: number}} o @returns {{steps: number[], faster: number}}
     */
    function filmOf(length, speed, o) {
      const each = speed / o.rate; const n = Math.max(1, Math.min(o.most - 1, Math.ceil(length / each - 1e-9)));
      const steps = Array.from({ length: n + 1 }, (_, i) => (length * i) / n);
      return { steps: o.back ? steps.reverse() : steps, faster: Math.max(1, length / n / each) };
    }
    /** Whether the person has asked the system for less motion. */
    function calm() { try { return globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_e) { return false; } }
    /**
     * The ride itself: `play` moves it by the screen's clock until an end of the line, `pause`, or the person's wish for less motion;
     * `step(seconds)` moves it by speed times time and says whether there is more to go.
     * @param {{length: () => number, speed: () => number, back: () => boolean, onMove: (d: number) => void, onStop: () => void, calm?: () => boolean}} o speed in m/s
     */
    function create(o) {
      const still = o.calm || calm; let d = 0; let timer = 0; let last = 0;
      const start = () => (o.back() ? o.length() : 0); const end = () => (o.back() ? 0 : o.length());
      /** @param {number} to */
      function goTo(to) { d = Math.max(0, Math.min(o.length(), to)); o.onMove(d); }
      /** @param {number} seconds */
      function step(seconds) { goTo(d + (o.back() ? -1 : 1) * o.speed() * seconds); return d !== end(); }
      function pause() { if (!timer) return; cancelAnimationFrame(timer); timer = 0; o.onStop(); }
      const frame = (/** @type {number} */ now) => {
        if (still()) { pause(); return; }
        // A page that was out of sight goes on from where it was, without a leap.
        const more = step(Math.min(0.5, Math.max(0, now - last) / 1000)); last = now;
        if (!timer) return;
        if (more) timer = requestAnimationFrame(frame); else pause();
      };
      /** Off it goes; from the start when it stands at the end. False when the person wants less motion. */
      function play() {
        if (timer || !o.length()) return !!timer;
        if (still()) return false;
        if (d === end()) goTo(start());
        last = performance.now(); timer = requestAnimationFrame(frame);
        return true;
      }
      return { play, pause, goTo, step, start, end, at: () => d, playing: () => !!timer };
    }
    return { poseOf, heightAt, filmOf, calm, create };
  });
})();

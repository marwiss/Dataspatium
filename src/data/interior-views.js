// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A room's walls as interior elevations (P-911): each side of the room's outline (IfcSpace) seen from inside it, as a section of
 * data/model-drawings along a `line` in front of the wall, cropped to the wall and the room's height, with `interior` that says what
 * it shows. The line stands as far from the wall as the room is free there, so that nothing outside the room comes between, and the
 * depth reaches a little into the wall so that its doors and windows show. A bent wall, which the outline has in short straight pieces, is
 * seen square to its chord, one that turns more than an eighth of a turn in several drawings (P-1007). Pure; the outline is data/photo-plans' (segments).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/interior-views', ['data/drawing-view'], (views) => {
    /** The shortest side that gets a drawing, in metres: the sides of a niche or a reveal are no walls of their own. */
    const LEAST = 0.4;
    /** How far apart two pieces in the same direction may lie and still be one wall: across it, and along it. */
    const STEP = 0.3; const GAP = 1;
    /** How far from what stands behind the viewer the line lies, how far into the wall one sees, and how much of floor, ceiling and side walls shows around. */
    const CLEAR = 0.02; const INTO = 0.3; const PAD = 0.1;
    /** A corner that is not square leaves no room in front of the wall: the line then stands at least this far from it. */
    const FREE = 0.6;
    /** A bent wall's pieces: the most two of them turn between them, the fewest there are, and the most one drawing shows of the bend (degrees). */
    const TURN = 25; const PIECES = 3; const BEND = 45;
    const mm = (v) => Math.round(v * 1000) / 1000 || 0;

    /** Whether a point lies within an outline given as segments, not as the ring data/geo's inRing takes. */
    function within(outline, x, y) {
      let odd = false;
      for (let i = 0; i + 3 < outline.length; i += 4) {
        const [ax, ay, bx, by] = [outline[i], outline[i + 1], outline[i + 2], outline[i + 3]];
        if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
      }
      return odd;
    }
    /** How far an angle is from another, -180 up to 180. */
    const turned = (x, y) => ((x - y) % 360 + 540) % 360 - 180;
    /**
     * The bent walls among the pieces of an outline: pieces end to end that turn a little the same way each, none much longer than the next.
     * @param {any[]} pieces p, q, angle and len @returns {any[][]} the pieces of each bend in turn
     */
    function bendsOf(pieces) {
      const key = (p) => Math.round(p[0] * 100) + ',' + Math.round(p[1] * 100); const starts = new Map(pieces.map((x) => [key(x.p), x])); const next = new Map(); const has = new Set();
      for (const x of pieces) {
        const y = starts.get(key(x.q)); if (!y || y === x) continue; const by = turned(y.angle, x.angle);
        if (Math.abs(by) > 1 && Math.abs(by) <= TURN && Math.max(x.len, y.len) < 2.5 * Math.min(x.len, y.len)) { next.set(x, { y, by }); has.add(y); }
      }
      const out = []; const used = new Set();
      // The open bends from their beginnings, then what goes all the way round.
      for (const first of pieces.filter((x) => !has.has(x)).concat(pieces)) {
        if (used.has(first)) continue; let list = [first]; let sign = 0; used.add(first);
        for (let x = first, n = next.get(x); n && !used.has(n.y); x = n.y, n = next.get(x)) { if (sign && Math.sign(n.by) !== sign) { if (list.length >= PIECES) out.push(list); list = []; } sign = Math.sign(n.by); list.push(n.y); used.add(n.y); }
        if (list.length >= PIECES) out.push(list);
      }
      return out;
    }
    /** A bend's sides: each part of it that turns at most BEND, along its chord. @param {any[]} list bendsOf's */
    function chordsOf(list) {
      let all = 0; for (let i = 1; i < list.length; i++) all += Math.abs(turned(list[i].angle, list[i - 1].angle));
      const n = Math.max(1, Math.min(list.length, Math.ceil((all + all / (list.length - 1)) / BEND - 0.01))); const parts = [];
      for (let k = 0; k < n; k++) { const part = list.slice(Math.round((k * list.length) / n), Math.round(((k + 1) * list.length) / n)); if (part.length) parts.push(part); }
      return parts.map((part) => {
        const p = part[0].p; const { q } = part[part.length - 1]; const view = views.viewOf(Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI); const at = part.flatMap((x) => [x.p, x.q]).map((v) => view.project([v[0], v[1], 0]));
        return { view, from: Math.min(...at.map((v) => v[0])), to: Math.max(...at.map((v) => v[0])), depth: Math.min(...at.map((v) => v[2])), far: Math.max(...at.map((v) => v[2])) };
      });
    }
    /**
     * The room's sides, the pieces of one wall together, each with the way one looks at it from inside.
     * @param {number[]} outline segments x0, y0, x1, y1 @returns {Array<{view: any, from: number, to: number, depth: number}>} from and to along the view's right and depth the way it looks, in metres
     */
    function sidesOf(outline) {
      const pieces = [];
      for (let i = 0; i + 3 < outline.length; i += 4) {
        const a = [outline[i], outline[i + 1]]; const b = [outline[i + 2], outline[i + 3]]; const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (len < 0.002) continue;
        // The right of one who looks at the piece: with the room behind, which lies to the right of the piece's own way.
        const n = [(b[1] - a[1]) / len * 0.005, -(b[0] - a[0]) / len * 0.005]; const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const [p, q] = within(outline, m[0] + n[0], m[1] + n[1]) ? [a, b] : [b, a];
        pieces.push({ angle: Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI, p, q, len });
      }
      // The longest first, so that a wall has the direction of its longest piece.
      pieces.sort((x, y) => y.len - x.len);
      const bends = bendsOf(pieces); const bent = new Set(bends.flat()); const sides = [];
      for (const x of pieces) {
        if (bent.has(x)) continue; let side = null;
        for (const s of sides) {
          if (Math.abs(turned(s.view.angle, x.angle)) > 1) continue;
          const [from, , depth] = s.view.project([x.p[0], x.p[1], 0]); const to = s.view.project([x.q[0], x.q[1], 0])[0];
          if (Math.abs(depth - s.depth) <= STEP && from <= s.to + GAP && to >= s.from - GAP) { s.from = Math.min(s.from, from); s.to = Math.max(s.to, to); s.far = Math.max(s.far, depth); side = s; break; }
        }
        if (side) continue;
        const view = views.viewOf(x.angle); const [from, , depth] = view.project([x.p[0], x.p[1], 0]);
        sides.push({ view, from, to: view.project([x.q[0], x.q[1], 0])[0], depth, far: depth });
      }
      return sides.concat(bends.flatMap(chordsOf)).filter((s) => s.to - s.from >= LEAST);
    }
    /** How far the room is free in front of a side: the least distance to what faces it. */
    function freeOf(side, outline) {
      const { view, from, to, depth } = side; let least = Infinity; let most = 0;
      for (let k = 0; k < 40; k++) {
        const u = from + (to - from) * (k + 0.5) / 40; let first = Infinity;
        for (let i = 0; i + 3 < outline.length; i += 4) {
          const a = view.project([outline[i], outline[i + 1], 0]); const b = view.project([outline[i + 2], outline[i + 3], 0]);
          if ((a[0] > u) === (b[0] > u)) continue;
          const d = depth - (a[2] + (b[2] - a[2]) * (u - a[0]) / (b[0] - a[0]));
          if (d > STEP + 0.01 && d < first) first = d;
        }
        if (first < Infinity) { least = Math.min(least, first); most = Math.max(most, first); }
      }
      return least < Infinity ? Math.max(least, Math.min(most, FREE)) : FREE;
    }
    /**
     * The drawings of a room's walls, in turn round the compass from north, each side with `compass` the way its wall lies.
     * @param {{outline: number[], z: number[]}} room z the room's lowest and highest
     * @param {{rotation?: number}|null} [north] the model's
     * @returns {Array<{compass: 'n'|'e'|'s'|'w', length: number, drawing: {kind: 'section', line: number[][], depth: number, crop: number[], height: number[]}}>}
     */
    function of(room, north) {
      if (!room.outline || !room.outline.length || !(room.z[1] - room.z[0] > 0.1)) return [];
      const opposite = /** @type {any} */ ({ n: 's', s: 'n', e: 'w', w: 'e' });
      return sidesOf(room.outline).map((s) => {
        const free = freeOf(s, room.outline); const near = s.depth - Math.max(free - CLEAR, 0.05);
        const line = [s.from, s.to].map((u) => s.view.at3([u, 0], near).slice(0, 2).map(mm));
        // The crop along the line as it is kept, rounded: far from the model's origin a hair of an angle moves it.
        const view = views.section({ line }).view; const [u0, u1] = line.map((p) => view.project([p[0], p[1], 0])[0]); const height = room.z.map(mm);
        return { compass: opposite[views.compassOf(s.view, north)], length: s.to - s.from,
          drawing: { kind: /** @type {'section'} */ ('section'), line, depth: mm(s.far - near + INTO), crop: [u0 - PAD, height[0] - PAD, u1 + PAD, height[1] + PAD].map(mm), height } };
      }).sort((a, b) => 'nesw'.indexOf(a.compass) - 'nesw'.indexOf(b.compass) || b.length - a.length);
    }
    return { sidesOf, of, within, PAD, INTO };
  });
})();

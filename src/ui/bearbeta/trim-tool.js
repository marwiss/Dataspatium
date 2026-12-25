// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Bygg's List och sockel (P-430), one of ui/bearbeta/build-tools' tools: clicks along the foot of the walls, and the last point again,
 * Enter or Klar makes a skirting board or a moulding along them; the first point again closes it round the room. Each stretch is an
 * IfcCovering of its own (SKIRTINGBOARD or MOLDING), its footprint on the side chosen raised to its height. Two stretches meet mitred
 * at any angle. Two points on the same side of a curved wall follow its curve, and then the whole line is one IfcCovering swept along
 * it (create_element's shape.path), mitred at the corners by the core. The openings of the walls that reach the board's height, the
 * model's and the change set's, are left out, a piece on each side with a square end. A stretch that lies along no wall is made and said (G398).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/trim-tool', ['ui/base', 'ui/basic'], (base, basic) => {
    const { h, t, i18n } = base;
    const KINDS = ['SKIRTINGBOARD', 'MOLDING'];
    /** What each kind starts from when chosen (metres): its underside over the storey and its size. */
    const START = { SKIRTINGBOARD: { z: 0, width: 0.012, height: 0.07 }, MOLDING: { z: 2.36, width: 0.02, height: 0.04 } };
    /** A sharper corner than this, in degrees of turn, is not joined. */
    const SHARP = 150;
    const RAD = Math.PI / 180;
    /** How far to each side of a wall's axis an opening of the change set is taken to reach. */
    const THICK = 0.4;
    const tidy = (v) => Math.round(v * 1e6) / 1e6 + 0;
    const defaults = () => Object.assign({ kind: 'SKIRTINGBOARD', side: 'left', leave: true, name: '' }, START.SKIRTINGBOARD);

    /** How far into the wall from its foot an opening is looked for: just inside the face clicked, and behind a lining. */
    const INTO = [0.005, 0.02];
    /** The least length of a piece. */
    const LEAST = 0.005;
    /** How far a curved board's chords stray from the wall, and how near a point lies to a wall's curved side to be on it. */
    const SAG = 0.002; const ON = 0.02;
    /** The most points of a piece along a curve (the core's path_max_points). */
    const MOST = 100;

    /** Where a line from a the way u, l long, runs inside a ring: [from, to], or null when no more than `least`. @param {number[]} a @param {number[]} u @param {number} l @param {number[][]} ring @param {number} [least] */
    function within(a, u, l, ring, least = 0.02) {
      const at = ring.map((p) => { const v = [p[0] - a[0], p[1] - a[1]]; return [v[0] * u[0] + v[1] * u[1], v[1] * u[0] - v[0] * u[1]]; });
      const hits = [];
      for (const [i, p] of at.entries()) { const q = at[(i + 1) % at.length]; if ((p[1] > 0) !== (q[1] > 0)) hits.push(p[0] + (q[0] - p[0]) * p[1] / (p[1] - q[1])); }
      const from = Math.max(0, Math.min(...hits)); const to = Math.min(l, Math.max(...hits));
      return hits.length > 1 && to - from > least ? [from, to] : null;
    }

    /**
     * The pieces along the points, each the footprint of a board counter-clockwise from above and its length along the wall.
     * @param {number[][]} points @param {boolean} closed @param {{side: string, width: number}} o
     * @param {number[][][]} [openings] the openings to leave out, their rings in plan
     * @returns {Array<{ring: number[][], length: number}>|{error: string}} `error` a text's key
     */
    function pieces(points, closed, o, openings = []) {
      const n = closed ? points.length : points.length - 1; const way = o.side === 'left' ? 1 : -1;
      const lines = Array.from({ length: Math.max(0, n) }, (_x, i) => { const a = points[i]; const b = points[(i + 1) % points.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { a, l, u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }; });
      if (n < 1 || lines.some((x) => !(x.l > 0))) return { error: 'model.edit.trim.err.short' };
      /** How far the board's outer edge is cut back at the corner before a stretch, less than nothing where it goes on past it. */
      const cut = (/** @type {number} */ i) => {
        if (!closed && (i === 0 || i === n)) return 0;
        const p = lines[(i + n - 1) % n].u; const q = lines[i % n].u;
        const turn = Math.atan2(p[0] * q[1] - p[1] * q[0], p[0] * q[0] + p[1] * q[1]);
        return Math.abs(turn) > SHARP * RAD ? NaN : way * o.width * Math.tan(turn / 2);
      };
      const out = [];
      for (const [i, x] of lines.entries()) {
        const c = [cut(i), cut(i + 1)];
        if (c.some(Number.isNaN)) return { error: 'model.edit.trim.err.sharp' };
        if (x.l - c[0] - c[1] < LEAST) return { error: 'model.edit.trim.err.short' };
        const at = (/** @type {number} */ d, /** @type {number} */ off) => [tidy(x.a[0] + x.u[0] * d - x.u[1] * off * way), tidy(x.a[1] + x.u[1] * d + x.u[0] * off * way)];
        const gaps = openings.flatMap((ring) => INTO.map((d) => within(at(0, -d), x.u, x.l, ring))).filter(Boolean).sort((a, b) => a[0] - b[0]);
        let from = 0;
        for (const [a, b] of gaps.concat([[x.l, x.l]])) {
          // A piece that begins or ends at an opening is square there.
          const c0 = from === 0 ? c[0] : 0; const c1 = a === x.l ? c[1] : 0;
          if (a - from - Math.max(0, c0) - Math.max(0, c1) >= LEAST) {
            const ring = [at(from, 0), at(a, 0), at(a - c1, o.width), at(from + c0, o.width)];
            out.push({ ring: way > 0 ? ring : ring.reverse(), length: tidy(a - from) });
          }
          from = Math.max(from, b);
        }
      }
      return out.length ? out : { error: 'model.edit.trim.err.open' };
    }

    /** The circle through three points, {center, radius, from, sweep} (radians, the sweep signed); null when they lie on a line. @param {number[]} a @param {number[]} b @param {number[]} c */
    function circle(a, b, c) {
      const [bx, by, cx, cy] = [b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]]; const d = 2 * (bx * cy - by * cx);
      if (Math.abs(d) < 1e-9) return null;
      const [p, q] = [bx * bx + by * by, cx * cx + cy * cy]; const x = (cy * p - by * q) / d; const y = (bx * q - cx * p) / d;
      const center = [a[0] + x, a[1] + y]; const at = (v) => Math.atan2(v[1] - center[1], v[0] - center[0]); const full = 2 * Math.PI;
      const left = ((at(c) - at(a)) % full + full) % full;
      return { center, radius: Math.hypot(x, y), from: at(a), sweep: d > 0 ? left : left - full };
    }
    /** A curved wall of the steps as its circle, with half its thickness; null for a straight one. @param {any} op @param {any[]} types */
    function bowOf(op, types) {
      const got = op && op.tool === 'create_wall' && Array.isArray(op.through) && op.start && op.end ? circle(op.start, op.through, op.end) : null;
      const type = got && op.type ? types.find((x) => String(x.ref) === String(op.type)) || {} : {};
      return got ? Object.assign(got, { half: (Number(op.thickness || type.thickness) || 0.2) / 2 }) : null;
    }
    /**
     * The curved sides of the walls, as {center, radius, from, sweep} in the storey's plane: the plan's, by the outline of the wall's
     * body, and the steps' own. @param {any} plan @param {any[]} ops @param {string|null} storey @param {any[]} types
     */
    function facesOf(plan, ops, storey, types) {
      const out = [];
      for (const w of (plan && plan.axes) || []) {
        if (!/^IfcWall/i.test(w.type) || !w.arc || w.pts.length < 3) continue;
        const { center } = w.arc; const got = circle(w.pts[0], w.pts[Math.floor(w.pts.length / 2)], w.pts[w.pts.length - 1]);
        const rings = (((plan.outlines || []).find((o) => o.id === w.id) || {}).rings || []).flat();
        if (!got || !rings.length) continue;
        // An outline's points lie on its two curves; at a joined end one may lie between them.
        const far = rings.map((p) => Math.hypot(p[0] - center[0], p[1] - center[1]));
        for (const radius of [Math.min(...far), Math.max(...far)]) out.push({ center, radius, from: got.from, sweep: got.sweep });
      }
      for (const op of ops) {
        const w = (op && op.storey || null) === storey ? bowOf(op, types) : null;
        if (w) for (const radius of [w.radius - w.half, w.radius + w.half]) if (radius > 0) out.push({ center: w.center, radius, from: w.from, sweep: w.sweep });
      }
      return out;
    }
    /** The points between two on the same curved side, the way the wall goes; null when they lie on none. @param {number[]} a @param {number[]} b @param {any[]} faces @param {number} sag */
    function bend(a, b, faces, sag) {
      for (const w of faces) {
        const [d, e] = [a, b].map((p) => Math.hypot(p[0] - w.center[0], p[1] - w.center[1]));
        if (Math.abs(d - w.radius) > ON || Math.abs(e - w.radius) > ON) continue;
        const full = 2 * Math.PI; const way = w.sweep < 0 ? -1 : 1; const slack = 0.5 / w.radius;
        // How far along the wall each point is, a little past its ends too (a joined wall's side is longer than its axis).
        const [i, j] = [a, b].map((p) => { let k = ((way * (Math.atan2(p[1] - w.center[1], p[0] - w.center[0]) - w.from)) % full + full) % full; if (k > (Math.abs(w.sweep) + full) / 2) k -= full; return k; });
        if ([i, j].some((k) => k < -slack || k > Math.abs(w.sweep) + slack) || Math.abs(j - i) * w.radius < 0.05) continue;
        const step = 2 * Math.acos(Math.max(0.9, 1 - sag / w.radius)); const n = Math.min(Math.ceil(Math.abs(j - i) / step), Math.max(1, Math.floor(Math.abs(j - i) * w.radius / 0.03)));
        return Array.from({ length: n - 1 }, (_x, k) => { const v = w.from + way * (i + (j - i) * (k + 1) / n); return [w.center[0] + w.radius * Math.cos(v), w.center[1] + w.radius * Math.sin(v)]; });
      }
      return null;
    }
    /** The line through the corners with the curves of the walls' sides in it; null when no stretch lies along one. @param {number[][]} points @param {boolean} closed @param {any[]} faces */
    function route(points, closed, faces) {
      const pts = closed ? points.concat([points[0]]) : points;
      if (!faces.length || pts.length < 2) return null;
      for (let sag = SAG; ; sag *= 1.5) {
        let curved = false; const line = [pts[0]];
        for (const [i, b] of pts.slice(1).entries()) { const got = bend(pts[i], b, faces, sag); if (got) { curved = true; line.push(...got); } line.push(b); }
        if (!curved) return null;
        if (line.length <= MOST || sag > 0.05) return line;
      }
    }
    /** The corners with the curves of the walls' sides as true arcs, [x, y, tx, ty] where one begins (data/arc-outline); the first again last when closed. @param {number[][]} points @param {boolean} closed @param {any[]} faces */
    function bows(points, closed, faces) {
      const pts = closed ? points.concat([points[0]]) : points;
      return pts.map((p, i) => { const got = pts[i + 1] ? bend(p, pts[i + 1], faces, SAG) : null; const m = got && got[Math.floor(got.length / 2)]; return m ? [p[0], p[1], tidy(m[0]), tidy(m[1])] : p.slice(0, 2); });
    }
    /**
     * The paths of the boards along a line: their middle in plan, half the thickness out from the wall, broken at the openings.
     * @param {number[][]} line the same first and last point when closed @param {{side: string, width: number, both?: boolean}} o `both` looks for openings on
     *   both sides of the line @param {number[][][]} [openings]
     * @returns {number[][][]|{error: string}} `error` a text's key
     */
    function paths(line, o, openings = []) {
      const off = (o.side === 'left' ? 1 : -1) * o.width / 2; const n = line.length - 1;
      const closed = n > 2 && line[0][0] === line[n][0] && line[0][1] === line[n][1];
      const legs = Array.from({ length: n }, (_x, i) => { const a = line[i]; const b = line[i + 1]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return { a, l, u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] }; });
      if (legs.some((x) => !(x.l > 0))) return { error: 'model.edit.trim.err.short' };
      const corner = (/** @type {number} */ i) => {
        if (!off) return line[i];
        const p = legs[i > 0 ? i - 1 : closed ? n - 1 : 0].u; const q = legs[i < n ? i : closed ? 0 : n - 1].u;
        const turn = Math.atan2(p[0] * q[1] - p[1] * q[0], p[0] * q[0] + p[1] * q[1]);
        const k = off * Math.tan(turn / 2);
        return Math.abs(turn) > SHARP * RAD ? null : [line[i][0] - q[1] * off + q[0] * k, line[i][1] + q[0] * off + q[1] * k];
      };
      const at = line.map((_p, i) => corner(i));
      if (at.some((p) => !p)) return { error: 'model.edit.trim.err.sharp' };
      if (legs.some((x, i) => (at[i + 1][0] - at[i][0]) * x.u[0] + (at[i + 1][1] - at[i][1]) * x.u[1] < 0.01)) return { error: 'model.edit.trim.err.short' };
      /** The point off the wall at d along a leg. */
      const beside = (x, d) => [x.a[0] + x.u[0] * d - x.u[1] * off, x.a[1] + x.u[1] * d + x.u[0] * off];
      const out = []; let run = [at[0]]; const ways = o.both ? [1, -1] : [off > 0 ? 1 : -1];
      const stop = (p) => { run.push(p); out.push(run); run = []; };
      for (const [i, x] of legs.entries()) {
        const gaps = openings.flatMap((ring) => ways.flatMap((way) => INTO.map((d) => within([x.a[0] + x.u[1] * d * way, x.a[1] - x.u[0] * d * way], x.u, x.l, ring, 1e-6)))).filter(Boolean).sort((a, b) => a[0] - b[0]);
        let from = 0;
        for (const [a, b] of gaps) {
          if (run.length) stop(beside(x, a)); else if (a - from > 1e-6) { run = [beside(x, from)]; stop(beside(x, a)); }
          from = Math.max(from, b);
        }
        if (!run.length && from < x.l - 1e-6) run = [beside(x, from)];
        if (run.length) run.push(at[i + 1]);
      }
      if (run.length) {
        // Round a room the last piece goes on into the first one.
        if (closed && out.length && out[0][0] === at[0]) out[0] = run.concat(out[0].slice(1)); else out.push(run);
      }
      const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
      const kept = out.map((r) => r.filter((p, i) => i === 0 || i === r.length - 1 || (far(p, r[i - 1]) >= 0.01 && far(p, r[r.length - 1]) >= 0.01)).map((p) => p.map(tidy))).filter((r) => r.length > 1 && r.reduce((sum, p, i) => sum + (i ? far(p, r[i - 1]) : 0), 0) >= 0.01);
      return kept.length ? kept : { error: 'model.edit.trim.err.open' };
    }

    /** How far a stretch may lie from a wall's side and still be at it, and how much of it must have one beside it. */
    const AT = 0.03; const MOST_OF = 0.5;
    /**
     * The sides of what a board is put on, as the plan shows them: the walls and what is clad on them, and the walls the steps draw. Null
     * when neither the plan nor the steps hold any wall, so that nothing can be told. @param {any} plan @param {any[]} ops @param {string|null} storey @param {any[]} types @returns {number[][][]|null}
     */
    function sidesOf(plan, ops, storey, types) {
      const closed = (/** @type {number[][]} */ r) => r.map((p, i) => [p, r[(i + 1) % r.length]]).filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 1e-4);
      const wide = (/** @type {number[][]} */ r) => { let area = 0; let round = 0; for (const [a, b] of closed(r)) { area += (a[0] * b[1] - b[0] * a[1]) / 2; round += Math.hypot(b[0] - a[0], b[1] - a[1]); } return round ? 2 * Math.abs(area) / round : 0; };
      const out = ((plan && plan.outlines) || []).filter((/** @type {any} */ o) => !o.low && (/^Ifc(Wall|CurtainWall|Column)/i.test(o.type) || (/^IfcCovering/i.test(o.type) && (o.rings || []).every((/** @type {number[][]} */ r) => wide(r) < 0.15)))).flatMap((/** @type {any} */ o) => (o.rings || []).flatMap(closed));
      for (const op of ops) {
        if (!op || op.tool !== 'create_wall' || (op.storey || null) !== storey || op.through || !op.start || !op.end) continue;
        const type = op.type ? types.find((x) => String(x.ref) === String(op.type)) || {} : {}; const half = (Number(op.thickness || type.thickness) || 0.2) / 2; const l = Math.hypot(op.end[0] - op.start[0], op.end[1] - op.start[1]); if (!(l > 0)) continue;
        const n = [-(op.end[1] - op.start[1]) / l * half, (op.end[0] - op.start[0]) / l * half];
        out.push(...closed([[op.start[0] + n[0], op.start[1] + n[1]], [op.end[0] + n[0], op.end[1] + n[1]], [op.end[0] - n[0], op.end[1] - n[1]], [op.start[0] - n[0], op.start[1] - n[1]]]));
      }
      return out.length ? out : null;
    }
    /** How many of the stretches lie along no wall's side, straight or curved. @param {number[][]} points @param {boolean} closed @param {number[][][]|null} sides @param {any[]} [faces] @returns {number} */
    function loose(points, closed, sides, faces = []) {
      if (!sides) return 0;
      const pts = closed ? points.concat([points[0]]) : points;
      return pts.slice(1).filter((b, i) => {
        const a = pts[i]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(l > 0) || bend(a, b, faces, SAG)) return false;
        const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; const at = (/** @type {number[]} */ p) => [(p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], (p[1] - a[1]) * u[0] - (p[0] - a[0]) * u[1]];
        // The parts of the stretch with a side beside them, put together.
        const parts = sides.map(([p, q]) => [at(p), at(q)]).filter(([p, q]) => Math.abs(p[1] - q[1]) <= 0.02 * Math.abs(p[0] - q[0]) && Math.min(Math.abs(p[1]), Math.abs(q[1])) <= AT).map(([p, q]) => [Math.max(0, Math.min(p[0], q[0])), Math.min(l, Math.max(p[0], q[0]))]).filter(([p, q]) => q > p).sort((p, q) => p[0] - q[0]);
        let held = 0; let to = 0; for (const [p, q] of parts) { held += Math.max(0, q - Math.max(p, to)); to = Math.max(to, q); }
        return held < MOST_OF * l;
      }).length;
    }

    /**
     * The openings a board from z up to its height meets: those of the plan read, and those of the steps after it, on the plan's walls
     * and the steps' own. @param {any} plan the storey as data/ifc-step reads it @param {any[]} ops the steps, one an element
     * @param {{z: number, height: number}} o @param {string|null} storey @param {Array<any>} types the types, for an opening sized by its own
     * @returns {number[][][]} their rings in the storey's plane
     */
    function openingsOf(plan, ops, o, storey, types) {
      const meets = (low, high) => low < o.z + o.height - 0.001 && high > o.z + 0.001;
      const out = ((plan && plan.voids) || []).filter((v) => meets(v.low, v.high)).map((v) => v.ring);
      const walls = new Map();
      for (const w of (plan && plan.axes) || []) if (/^IfcWall/i.test(w.type) && !w.bent && w.pts.length === 2) for (const id of [w.id, w.guid]) if (id) walls.set(String(id), { a: w.pts[0], b: w.pts[1], base: 0 });
      const bows = new Map();
      for (const w of (plan && plan.axes) || []) {
        const got = /^IfcWall/i.test(w.type) && w.arc && w.pts.length > 2 ? circle(w.pts[0], w.pts[Math.floor(w.pts.length / 2)], w.pts[w.pts.length - 1]) : null;
        if (got) for (const id of [w.id, w.guid]) if (id) bows.set(String(id), Object.assign(got, { base: 0 }));
      }
      for (const op of ops) {
        const bow = op && op.ref && (op.storey || null) === storey ? bowOf(op, types) : null;
        if (bow) bows.set(String(op.ref), Object.assign(bow, { base: Number(op.base) || 0 }));
        if (op && op.tool === 'create_wall' && op.ref && op.start && op.end && !op.through && (op.storey || null) === storey) walls.set(String(op.ref), { a: op.start, b: op.end, base: Number(op.base) || 0 });
        const cut = op && op.tool === 'create_opening' && !op.depth ? String(op.wall_id) : null; const w = cut === null ? null : walls.get(cut) || bows.get(cut);
        if (!w) continue;
        const type = op.type ? types.find((x) => String(x.ref) === String(op.type)) || {} : {};
        const width = Number(op.width || op.diameter || type.width) || 0.9; const low = w.base + (Number(op.sill) || 0); const l = w.center ? w.radius * Math.abs(w.sweep) : Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
        if (!(l > 0) || !meets(low, low + (Number(op.height || op.diameter || type.height) || 2.1))) continue;
        const from = Number(op.offset) || 0;
        if (w.center) {
          // Along a curved wall the opening lies square across the tangent at its middle.
          const v = w.from + Math.sign(w.sweep) * (from + width / 2) / w.radius; const [c, n] = [Math.cos(v), Math.sin(v)];
          const put = (d, off) => [w.center[0] + c * (w.radius + off) - n * d, w.center[1] + n * (w.radius + off) + c * d];
          out.push([put(-width / 2, -THICK), put(width / 2, -THICK), put(width / 2, THICK), put(-width / 2, THICK)]); continue;
        }
        const u = [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l];
        const at = (d, off) => [w.a[0] + u[0] * d - u[1] * off, w.a[1] + u[1] * d + u[0] * off];
        out.push([at(from, -THICK), at(from + width, -THICK), at(from + width, THICK), at(from, THICK)]);
      }
      return out;
    }

    /**
     * The steps of a trim, or why there are none. @param {number[][]} points @param {boolean} closed @param {any} o the tool's choices
     * @param {string|null} storey @param {string} schema @param {number[][][]} [openings] @param {any[]} [faces] the walls' curved sides
     * @returns {{steps: Array<{tool: string, args: any}>}|{error: string}}
     */
    function stepsOf(points, closed, o, storey, schema, openings, faces = []) {
      const line = route(points, closed, faces); const list = line ? paths(line, o, openings) : pieces(points, closed, o, openings);
      if (!Array.isArray(list)) return list;
      const word = t('model.edit.trim.kind.' + o.kind); const old = /^IFC2X3/i.test(schema);
      const middle = tidy(o.z + o.height / 2);
      if (line) return { steps: list.map((/** @type {any} */ x) => ({ tool: 'create_element', args: { storey, ifc_class: 'IfcCovering', predefined_type: old ? 'USERDEFINED' : o.kind, object_type: old ? word : null, type: null, name: o.name.trim() || word, at: null, z: null, rotation: null,
        shape: { profile: 'rectangle', x: o.width, y: o.height, radius: null, outline: null, depth: null, along: null, path: x.map((p) => [p[0], p[1], middle]) }, stair: null, part_of: null, host: null } })) };
      return { steps: list.map((/** @type {any} */ x) => ({ tool: 'create_element', args: { storey, ifc_class: 'IfcCovering', predefined_type: old ? 'USERDEFINED' : o.kind, object_type: old ? word : null, type: null, name: o.name.trim() || word, at: null, z: tidy(o.z), rotation: 0,
        shape: { profile: 'polygon', x: null, y: null, radius: null, outline: x.ring, depth: o.height, along: 'z' }, stair: null, part_of: null, host: null } })) };
    }

    /**
     * @param {{s: any, addAll: (steps: any[]) => boolean, options: any, storey: () => any, keyOf: (x: any) => string, storeyArg: () => string|null, num: Function, textField: Function, render: () => void}} kit
     *   what the tool takes from model-tools
     */
    function create(kit) {
      const { s } = kit; const o = defaults(); let apart = 0; const note = /** @type {HTMLElement} */ (h('p', { class: 'dm-warn dm-xs', role: 'status', hidden: '' }));
      const fmt = (v) => i18n.formatNumber(v, { maximumFractionDigits: 2 });
      const same = (a, b) => !!a && a[0] === b[0] && a[1] === b[1];
      /** The walls' curved sides and the openings to leave out, with the steps the plan read does not have yet. */
      function walls() {
        const { planOf, pending, ops, types } = kit.options; const later = D.require('ai/many-steps').each((pending || ops || (() => []))()); const known = types ? types() : [];
        const read = planOf && kit.storey() ? planOf(kit.keyOf(kit.storey())) : null; const plan = read && kit.inPlane ? kit.inPlane(read) : read;
        return { faces: facesOf(plan, later, kit.storeyArg(), known), sides: sidesOf(plan, later, kit.storeyArg(), known), openings: o.leave ? openingsOf(plan, later, o, kit.storeyArg(), known) : [] };
      }
      /** The words on what lies along no wall, of the line being drawn or of the board just made; only their own element is changed, so that no field loses its place. @param {number} n @param {boolean} [now] */
      function tell(n, now = false) {
        const text = n ? t(now ? 'model.edit.trim.apart.now' : 'model.edit.trim.apart', { n }) : ''; if (note.textContent !== text) note.textContent = text;
        note.hidden = !n; if (n) note.setAttribute('data-trim-apart', String(n)); else note.removeAttribute('data-trim-apart');
      }
      /** A corner: the next, the last again, which ends the line, or the first again, which closes it. @param {number[]} q */
      function place(q) {
        if (!s.chain.length) apart = 0;
        if (same(s.chain[s.chain.length - 1], q)) { end(); return; }
        if (s.chain.length >= 3 && same(s.chain[0], q)) { end(true); return; }
        s.chain.push([q[0], q[1]]);
      }
      /** The stretches made of the corners; refused, it keeps them. */
      function end(closed = false) {
        if (s.chain.length < 2) return;
        const { faces, openings, sides } = walls(); const got = stepsOf(s.chain, closed, o, kit.storeyArg(), kit.options.schema ? kit.options.schema() : '', openings, faces);
        if ('error' in got) { s.error = t(got.error); return; }
        const off = loose(s.chain, closed, sides, faces); if (!kit.addAll(got.steps)) return;
        apart = off;
        s.drawn.push(...s.chain); s.chain = [];
      }
      /** The pieces it will be, each a line beside the points on the side it lies, and the length so far. */
      function sketch() {
        const pts = s.chain.concat(s.hover && s.chain.length && !same(s.chain[s.chain.length - 1], s.hover) ? [[s.hover[0], s.hover[1]]] : []);
        if (pts.length < 2) { tell(s.chain.length ? 0 : apart); return []; }
        // Drawn wider than it is, so that the side is seen; the line alone where it cannot be.
        const { faces, openings, sides } = walls(); const wide = { side: o.side, width: Math.max(o.width, 0.06) }; const line = route(pts, false, faces);
        const got = line ? paths(line, wide, openings) : pieces(pts, false, wide, openings); const along = line || pts;
        const far = along.slice(1).reduce((sum, b, i) => sum + Math.hypot(b[0] - along[i][0], b[1] - along[i][1]), 0);
        const lines = Array.isArray(got) ? got.map((/** @type {any} */ x) => ({ pts: line ? x : x.ring.concat([x.ring[0]]) })) : [{ pts: along }];
        // Said while it is drawn (P-2024): beside the pointer of the stretch on its way, in the panel of all of them.
        tell(loose(pts, false, sides, faces), true); const off = pts.length > s.chain.length && loose(pts.slice(-2), false, sides, faces);
        return [Object.assign(lines[0], { at: pts[pts.length - 1], label: `${fmt(far)} m` + (off ? ', ' + t('model.edit.trim.apart.short') : '') }), ...lines.slice(1)];
      }
      /** The points from one to the next along a curved wall's side; null where the line is straight. @param {number[]} a @param {number[]} b */
      const curve = (a, b) => route([a, b], false, walls().faces);
      const attr = (key, more) => Object.assign({ title: t(`model.edit.trim.${key}.tip`), 'data-model-tools-build': 'trim.' + key }, more || {});
      const num = (key, more, zero) => kit.num(t('model.edit.trim.' + key), o[key], attr(key, more), (v) => { o[key] = v; kit.render(); }, zero);
      const choose = (key, list, then) => basic.select(t('model.edit.trim.' + key), list.map((v) => ({ value: v, label: t(`model.edit.trim.${key}.${v}`) })), o[key], (v) => { o[key] = v; if (then) then(v); kit.render(); }, Object.assign({ inline: '' }, attr(key)));
      function leave() {
        const el = /** @type {any} */ (h('dm-switch', Object.assign({ label: t('model.edit.trim.leave') }, attr('leave'))));
        el.checked = o.leave; el.addEventListener('change', () => { o.leave = !!el.checked; kit.render(); });
        return el;
      }
      const fields = () => { if (!s.chain.length) tell(apart); return [choose('kind', KINDS, (v) => Object.assign(o, START[v])), choose('side', ['left', 'right']), num('width', { step: '0.001' }), num('height', { step: '0.005' }), num('z', { step: '0.1' }, 'signed'), leave(),
        kit.textField(t('model.edit.part.name'), o, 'name', { title: t('model.edit.part.name.tip'), 'data-model-tools-build': 'trim.name' }),
        note]; };
      const step = () => (s.chain.length >= 2 ? 'model.edit.trim.end' : s.chain.length ? 'model.edit.trim.next' : 'model.edit.trim.first');
      const choices = (/** @type {(key: string, value: any) => string} */ say) => [t('model.edit.trim.kind.' + o.kind), say('model.edit.trim.height', o.height), t('model.edit.trim.side.' + o.side)];
      return { state: o, place, end, sketch, curve, fields, step, choices, points: () => [], proposed: () => false, leave: () => {} };
    }
    return { KINDS, START, defaults, pieces, facesOf, route, bows, paths, openingsOf, sidesOf, loose, stepsOf, create };
  });
})();

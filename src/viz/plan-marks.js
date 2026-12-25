// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What makes a storey's plan read as a plan drawing (G13, G6), shared by the drawing sheets (viz/model-sheets) and the plan view (viz/ol-storey): a
 * door's leaf and its swing, a window's faces and pane, a wall cut where its openings are, and the openings a change set makes before the core has
 * made them. Points lie in the storey's plane, in metres; nothing is drawn here. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-marks', [], () => {
    /** The height over the storey the plan is cut at (data/plan-cut CUT). */
    const CUT = 1.2;
    /** The leaves of a door after its OperationType: hinge at 0 or 1 of the width, the share of the width, the sides it swings to. */
    const LEAVES = {
      SINGLE_SWING_LEFT: [{ hinge: 0, share: 1, sides: [1] }], SINGLE_SWING_RIGHT: [{ hinge: 1, share: 1, sides: [1] }],
      DOUBLE_SWING_LEFT: [{ hinge: 0, share: 1, sides: [1, -1] }], DOUBLE_SWING_RIGHT: [{ hinge: 1, share: 1, sides: [1, -1] }],
      DOUBLE_DOOR_SINGLE_SWING: [{ hinge: 0, share: 0.5, sides: [1] }, { hinge: 1, share: 0.5, sides: [1] }],
      DOUBLE_DOOR_DOUBLE_SWING: [{ hinge: 0, share: 0.5, sides: [1, -1] }, { hinge: 1, share: 0.5, sides: [1, -1] }],
    };
    const isDoor = (/** @type {any} */ type) => /door/i.test(String(type || ''));
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;
    /**
     * A door or a window as lines: a door's leaf from its hinge, open square to the opening, and its swing as an arc back to where it closes, on the
     * side it opens to (+y in the door's frame, IFC's and ifc-model-ops' convention: a *_LEFT door has its hinges at x = 0); a sliding door a line
     * along its opening. An OperationType the drawing does not know gives no lines.
     * @param {{type: string, width?: number|null, operation?: string|null, origin: number[], angle?: number}} f as data/ifc-step's `fills` @param {number[][][]|null} [rings] its outline
     * @returns {{door: boolean, width: number, depth: number, operation: string|null, leaves: number, lines: number[][][], inside: number[], toPlan: (x: number, y: number) => number[]}} `inside`: a place for its tag, clear of the leaves, in its own frame
     */
    function fillOf(f, rings) {
      const c = Math.cos(f.angle || 0); const s = Math.sin(f.angle || 0);
      const toPlan = (/** @type {number} */ x, /** @type {number} */ y) => [f.origin[0] + c * (x + from) - s * y, f.origin[1] + s * (x + from) + c * y];
      const local = (/** @type {number[]} */ p) => { const dx = p[0] - f.origin[0]; const dy = p[1] - f.origin[1]; return [c * dx + s * dy, -s * dx + c * dy]; };
      // The opening's width and the panel's face (the far side of the lining) from the outline, when the file has one.
      const ring = rings ? /** @type {number[][]} */ ([]).concat(...rings).map(local) : [];
      // One that does not say its width begins where its outline does (P-2561).
      const from = !(Number(f.width) > 0) && ring.length ? Math.min(...ring.map((p) => p[0])) : 0;
      const width = Number(f.width) > 0 ? Number(f.width) : ring.length ? Math.max(...ring.map((p) => p[0])) - Math.min(...ring.map((p) => p[0])) : 0;
      const depth = ring.length ? Math.max(0, Math.max(...ring.map((p) => p[1]))) : 0; const back = ring.length ? Math.min(0, Math.min(...ring.map((p) => p[1]))) : 0;
      const door = isDoor(f.type); const operation = f.operation ? String(f.operation) : null;
      const leaves = /** @type {any} */ (LEAVES)[operation || ''] || []; const lines = [];
      // The tag inside, clear of the leaves: inside the first leaf's swing when the door has one, else just past the opening.
      let inside = [width / 2, depth + 0.3];
      if (door && width > 0) {
        for (const leaf of leaves) {
          const len = width * leaf.share; const hx = leaf.hinge * width; const toward = leaf.hinge ? -1 : 1;
          if (lines.length === 0) inside = [hx + toward * 0.42 * len, depth + 0.42 * len];
          for (const side of leaf.sides) {
            const y0 = side > 0 ? depth : back;
            lines.push([toPlan(hx, y0), toPlan(hx, y0 + side * len)]);
            const arc = [];
            for (let i = 0; i <= 16; i++) { const tt = (i / 16) * (Math.PI / 2); arc.push(toPlan(hx + toward * len * Math.sin(tt), y0 + side * len * Math.cos(tt))); }
            lines.push(arc);
          }
        }
        if (operation && /SLIDING/.test(operation)) lines.push([toPlan(0, depth + 0.05), toPlan(width, depth + 0.05)]);
      }
      return { door, width, depth, operation, leaves: leaves.length, lines, inside, toPlan };
    }

    // ---- a wall and its openings ------------------------------------------------------------------------------
    /** The line a wall is measured along: its axis, or the longest side of its outline. @param {number[][]|null} axis @param {number[][]|null} ring @returns {{o: number[], u: number[]}|null} */
    function lineOf(axis, ring) {
      let [a, b] = axis && axis.length === 2 ? axis : [null, null];
      if (!a && ring) for (let i = 1, best = 0; i < ring.length; i++) { const l = Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]); if (l > best) { best = l; [a, b] = [ring[i - 1], ring[i]]; } }
      const l = a && b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
      return a && b && l > 0 ? { o: a, u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l] } : null;
    }
    const along = (/** @type {any} */ line, /** @type {number[]} */ p) => (p[0] - line.o[0]) * line.u[0] + (p[1] - line.o[1]) * line.u[1];
    const across = (/** @type {any} */ line, /** @type {number[]} */ p) => (p[1] - line.o[1]) * line.u[0] - (p[0] - line.o[0]) * line.u[1];
    const spread = (/** @type {number[]} */ v) => [Math.min(...v), Math.max(...v)];
    /** Whether the plan's cut goes through an opening. @param {{low: number, high: number}} v */
    const isCut = (v) => v.low < CUT && v.high > CUT;
    /** The part of a closed ring on one side of a place along the line. @param {number[][]} ring @param {any} line @param {number} at @param {number} sign 1 keeps what lies before it, −1 what lies after */
    function half(ring, line, at, sign) {
      const out = []; const s = ring.map((p) => (at - along(line, p)) * sign);
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length; const [p, q] = [ring[i], ring[j]];
        if (s[i] >= 0) out.push(p);
        if ((s[i] > 0 && s[j] < 0) || (s[i] < 0 && s[j] > 0)) { const k = s[i] / (s[i] - s[j]); out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); }
      }
      return out;
    }
    /**
     * A straight wall's outline cut at its openings: the pieces that stand between them, as closed rings.
     * @param {number[][]} ring @param {any} line lineOf's @param {number[][]} spans from and to of each opening along the line @returns {number[][][]}
     */
    function pieces(ring, line, spans) {
      const open = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring;
      const [low, high] = spread(open.map((p) => along(line, p))); const out = []; let from = low;
      const keep = (/** @type {number} */ a, /** @type {number} */ b) => {
        if (b - a < 1e-4) return;
        let part = open; if (a > low + 1e-6) part = half(part, line, a, -1); if (b < high - 1e-6) part = half(part, line, b, 1);
        if (part.length >= 3) out.push(part.concat([part[0]]));
      };
      for (const [a, b] of spans.slice().sort((x, y) => x[0] - y[0])) { if (b <= low || a >= high) continue; keep(from, a); from = Math.max(from, b); }
      keep(from, high);
      return out;
    }
    /**
     * A wall as the cut shows it.
     * @param {{pts: number[][], bent?: boolean, arc?: any}|null} axis @param {number[][]} ring @param {any[]} voids its openings, as data/ifc-step's `voids`
     * @returns {{rings: number[][][], holes: number[][][]}} the pieces; and, for a bent wall, which is not cut, the openings to draw over it
     */
    function wallOf(axis, ring, voids) {
      const cut = voids.filter(isCut); if (!cut.length) return { rings: [ring], holes: [] };
      const line = axis && (axis.bent || axis.arc || axis.pts.length > 2) ? null : lineOf(axis ? axis.pts : null, ring);
      if (!line) return { rings: [ring], holes: cut.map((v) => v.ring) };
      return { rings: pieces(ring, line, cut.map((v) => spread(v.ring.map((/** @type {number[]} */ p) => along(line, p))))), holes: [] };
    }
    /** A window between a wall's two faces: the faces and the pane between them. @param {any} line @param {number[]} span @param {number[]} faces @returns {number[][][]} */
    function windowOf(line, span, faces) {
      const at = (/** @type {number} */ s, /** @type {number} */ c) => [tidy(line.o[0] + line.u[0] * s - line.u[1] * c), tidy(line.o[1] + line.u[1] * s + line.u[0] * c)];
      return [faces[0], (faces[0] + faces[1]) / 2, faces[1]].map((c) => [at(span[0], c), at(span[1], c)]);
    }
    /**
     * The floor a door's leaves sweep, from its lines in the plan: each arc of about a quarter turn with the hinge it is drawn about (P-1676).
     * @param {number[][][]} lines @returns {Array<{ring: number[][], area: number}>}
     */
    function swingsOf(lines) {
      const out = [];
      for (const line of lines) {
        if (line.length < 5) continue;
        const [ax, ay] = line[0]; const [bx, by] = line[line.length >> 1]; const [cx, cy] = line[line.length - 1];
        const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)); if (Math.abs(d) < 1e-6) continue;
        const [a, b, c] = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
        const hinge = [(a * (by - cy) + b * (cy - ay) + c * (ay - by)) / d, (a * (cx - bx) + b * (ax - cx) + c * (bx - ax)) / d];
        const r = Math.hypot(ax - hinge[0], ay - hinge[1]); const chord = Math.hypot(cx - ax, cy - ay);
        if (r < 0.3 || r > 4 || chord < 0.75 * r || chord > 1.85 * r || line.some((p) => Math.abs(Math.hypot(p[0] - hinge[0], p[1] - hinge[1]) - r) > 0.05 * r)) continue;
        out.push({ ring: [hinge, ...line, hinge], area: r * r * Math.asin(Math.min(1, chord / (2 * r))) });
      }
      return out;
    }
    /** Whether a door's file does not say how it opens: it is drawn as one hung on its left, and marked as unsure. @param {any} f */
    const isUnsure = (f) => isDoor(f.type) && !(f.symbol && f.symbol.length) && (!f.operation || /^(NOTDEFINED|USERDEFINED)$/.test(f.operation));
    /** A door or a window as fillOf takes it, one that does not say how it opens as hung on its left. @param {any} f */
    const assumed = (f) => (isUnsure(f) ? Object.assign({}, f, { operation: 'SINGLE_SWING_LEFT' }) : f);
    /**
     * A door's or a window's lines in the plan: the file's own symbol, the window between the wall's faces, or the door's leaf and swing; `unsure` for a
     * door whose way of opening the file does not say, drawn as one hung on its left.
     * @param {any} f as data/ifc-step's `fills` @param {{rings?: number[][][]|null, axis?: any, ring?: number[][]|null, voids?: any[]}} on its outline, its wall's axis and outline and the wall's openings
     * @returns {{lines: number[][][], unsure: boolean}}
     */
    function symbolOf(f, on = {}) {
      if (f.symbol && f.symbol.length) return { lines: f.symbol, unsure: false };
      if (isDoor(f.type)) return { lines: fillOf(assumed(f), on.rings).lines, unsure: isUnsure(f) };
      const opening = (on.voids || []).find((v) => v.id === f.void); const line = lineOf(on.axis ? on.axis.pts : null, on.ring || null);
      if (opening && line && on.ring) return { lines: windowOf(line, spread(opening.ring.map((/** @type {number[]} */ p) => along(line, p))), spread(on.ring.map((p) => across(line, p)))), unsure: false };
      // Without its wall by its own outline: along its sides and between them.
      const rings = on.rings && on.rings.length ? on.rings : null; if (!rings) return { lines: [], unsure: false };
      const own = { o: f.origin, u: [Math.cos(f.angle || 0), Math.sin(f.angle || 0)] }; const all = rings.flat();
      return { lines: windowOf(own, spread(all.map((p) => along(own, p))), spread(all.map((p) => across(own, p)))), unsure: false };
    }

    // ---- the openings of a change set ---------------------------------------------------------------------------
    /** The size a type's name says, as in the trade: 9x21 in decimetres or 900 x 2100 in millimetres; null without one. @param {any} name */
    function sizeIn(name) { const m = /(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)/i.exec(String(name || '')); if (!m) return null; const v = [m[1], m[2]].map((x) => Number(x.replace(',', '.'))); return v.map((x) => x / (Math.max(...v) >= 100 ? 1000 : 10)); }
    /** The same way of opening with the hinges on the other side. @param {string} way */
    const otherHand = (way) => way.replace(/LEFT|RIGHT/g, (s) => (s === 'LEFT' ? 'RIGHT' : 'LEFT'));
    /**
     * An opening a step cuts in a wall, with its door or window, as the core will make it: flush with the wall's left face and opening toward it, or
     * turned round by `side` right; one of no type stands on the wall's axis. In a curved wall (`bow`, data/wall-follow) it lies on the tangent at its
     * middle, which `line` is then; `over`: its wall has been mirrored or it is flipped, so that a type that states its hand has given way to the one of the other; `turned`: it opens toward the other face than `side` says.
     * @param {any} op a create_opening step @param {{pts: number[][], low: number, high: number, bow?: any}} wall its line and how far it reaches to the right and the left of it
     * @param {Array<{ref: string, name?: string|null, width?: number|null, operation?: string|null}>} [types] the door and window types
     * @returns {{hole: number[][], line: any, span: number[], faces: number[], sill: number, high: number, lines: number[][][], cut: boolean, fill: string|null, unsure: boolean, ref: string|null, wall: any}|null}
     */
    function openingOf(op, wall, types = []) {
      let line = lineOf(wall.pts, null); const bow = wall.bow; if (!line && !bow) return null;
      const type = op.type ? types.find((x) => String(x.ref) === String(op.type)) : null; const size = type ? sizeIn(type.name) : null;
      const width = Number(op.width) || Number(type && type.width) || (size && size[0]) || (op.fill === 'window' ? 1.2 : 0.9); let from = Number(op.offset) || 0; let sides = [wall.low, wall.high];
      if (bow) {
        const sign = bow.turn < 0 ? -1 : 1; const r = bow.radius; const a = bow.from + sign * (from + width / 2) / r; const u = [-sign * Math.sin(a), sign * Math.cos(a)];
        const inner = sign > 0 ? r - wall.high : r + wall.low; if (width / 2 >= inner) return null;
        // Its sides reach the inner face where that has bent away.
        const back = r - Math.sqrt(inner * inner - width * width / 4); sides = sign > 0 ? [wall.low, back] : [-back, wall.high];
        line = { o: [bow.center[0] + r * Math.cos(a) - u[0] * width / 2, bow.center[1] + r * Math.sin(a) - u[1] * width / 2], u }; from = 0;
      }
      if (!line) return null; const { o, u } = line;
      const at = (/** @type {number} */ s, /** @type {number} */ c) => [tidy(o[0] + u[0] * s - u[1] * c), tidy(o[1] + u[1] * s + u[0] * c)];
      const right = op.side === 'right'; const faces = Number(op.depth) > 0 ? (right ? [wall.low, wall.low + Number(op.depth)] : [wall.high - Number(op.depth), wall.high]) : sides;
      const hole = [at(from, faces[0]), at(from + width, faces[0]), at(from + width, faces[1]), at(from, faces[1])];
      const sill = Number(op.sill) || 0; const high = sill + (Number(op.height) || (size && size[1]) || 2.1);
      const out = { hole, line, lines: /** @type {number[][][]} */ ([]), cut: sill < CUT && high > CUT, span: [from, from + width], faces, sill, high, fill: op.fill || null, unsure: false, ref: op.ref || null, wall: op.wall_id };
      // A copy of a door or a window of the file is drawn as that one lies on its wall (data/plan-moves cutOf).
      const like = op.like; const put = (/** @type {number[]} */ p) => at(from + p[0], p[1]);
      if (like && (like.symbol || op.fill === 'door')) {
        const got = symbolOf({ type: like.type, width: like.width || width, operation: like.operation, origin: put(like.at), angle: Math.atan2(u[1], u[0]) + like.angle, symbol: like.symbol ? like.symbol.map((/** @type {number[][]} */ l) => l.map(put)) : null });
        out.lines = got.lines; out.unsure = got.unsure;
      } else if (op.fill === 'window') out.lines = windowOf(line, [from, from + width], faces);
      else if (op.fill === 'door') {
        const turn = Math.atan2(u[1], u[0]); const said = type && type.operation && !/^NOTDEFINED$/i.test(type.operation) ? String(type.operation) : null;
        const back = right !== !!op.turned;
        const got = symbolOf({ type: 'IfcDoor', width, operation: said && op.over ? otherHand(said) : said || op.operation || null, origin: op.type ? (back ? at(from + width, wall.low) : at(from, wall.high)) : at(back ? from + width : from, 0), angle: back ? turn + Math.PI : turn });
        out.lines = got.lines; out.unsure = got.unsure;
      }
      return out;
    }
    /**
     * The lines from a dimension's points to the face they measure to: square to the dimension, to the side where every point meets a wall
     * within reach, the nearer of the two; an end is looked for just inside itself, so that it meets the wall it ends at. None when a point
     * meets nothing (G393). @param {number[][]} pts @param {number[][][]} rings the walls' and columns' @param {number} [reach]
     * @returns {number[][][]}
     */
    function witness(pts, rings, reach = 3) {
      const a = pts[0]; const b = pts[pts.length - 1]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(l > 0.05)) return [];
      const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; let best = /** @type {number[][][]|null} */ (null); let least = Infinity;
      for (const n of [[-u[1], u[0]], [u[1], -u[0]]]) {
        const got = pts.map((p, i) => {
          const k = i === 0 ? 0.01 : i === pts.length - 1 ? -0.01 : 0; const o = [p[0] + u[0] * k, p[1] + u[1] * k]; let near = Infinity;
          for (const r of rings) for (let j = 0; j < r.length; j++) {
            const c = r[j]; const d = r[(j + 1) % r.length]; const e = [d[0] - c[0], d[1] - c[1]]; const x = n[0] * e[1] - n[1] * e[0]; if (Math.abs(x) < 1e-9) continue;
            const w = [c[0] - o[0], c[1] - o[1]]; const t = (w[0] * e[1] - w[1] * e[0]) / x; const s = (w[0] * n[1] - w[1] * n[0]) / x; if (t >= -1e-6 && s >= -1e-6 && s <= 1 + 1e-6) near = Math.min(near, Math.max(0, t));
          }
          return near;
        });
        const sum = got.reduce((x, y) => x + y, 0); if (got.every((t) => t <= reach) && sum < least) { least = sum; best = pts.map((p, i) => [p, [tidy(p[0] + n[0] * got[i]), tidy(p[1] + n[1] * got[i])]]); }
      }
      return (best || []).filter(([p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.02);
    }
    /**
     * The sides of rings one by one, each from its left end, that is the lower one when it stands upright: a side two outlines share is then
     * dashed alike in both, and once (G411). @param {number[][][]} rings @returns {number[][][]}
     */
    function sidesOf(rings) {
      const out = new Map();
      for (const r of rings) for (let i = 0; i < r.length; i++) {
        const a = r[i].slice(0, 2); const b = r[(i + 1) % r.length].slice(0, 2); if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) continue;
        const side = b[0] - a[0] > 1e-4 || (Math.abs(b[0] - a[0]) <= 1e-4 && b[1] > a[1]) ? [a, b] : [b, a]; out.set(side.flat().map((v) => v.toFixed(3)).join(), side);
      }
      return [...out.values()];
    }
    return { sidesOf, witness, CUT, LEAVES, fillOf, assumed, isUnsure, symbolOf, swingsOf, lineOf, pieces, wallOf, windowOf, openingOf, isCut, isDoor };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The signs a person puts on a model's drawing (P-951; viz/model-sheets, `signs` of data/model-drawings): a revision's cloud with its
 * mark, a break line, the walking line's arrow, an arrow down a slope, a spot height, the measures of an angle, a radius and a diameter,
 * and a line of its own, drawn whole or dashed. Each has its points in metres on the drawing's plane. What a sign says is typed or
 * worked out: a height and a slope from the place itself on a section or an elevation, a height on a plan from the model under it
 * (`topAt`), an angle, a radius and a diameter from their points. Drawn as paths that the sheet, the PDF and the CAD file have alike.
 * In IFC each is an annotation of its drawing, written and read back (`annotationsOf`, `fromIfc`; P-1403); a plan's height that says what the
 * model has there is the model's again (`saysHeight`; P-1451). Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/sheet-signs', ['ui/i18n', 'viz/sheet-room'], (i18n, room) => {
    const INK = '#000000'; const PAPER = '#ffffff'; const RAD = Math.PI / 180;
    /** A character's width and a text's height as h.SIZE.small writes it, and a cloud's bow (mm). */
    const CHAR = 1.25; const TALL = 2.9; const BOW = 5;
    const r3 = (v) => Math.round(v * 1000) / 1000 || 0;
    const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const num = (v, least, most) => i18n.formatNumber(v, { minimumFractionDigits: least, maximumFractionDigits: most });
    const signed = (v) => { const x = Math.round(v * 100) / 100; return (x >= 0 ? '+' : '−') + num(Math.abs(x), 2, 2); };

    /** The circle through three points, or null when they lie on a line. @param {number[]} a @param {number[]} b @param {number[]} c @returns {{at: number[], r: number}|null} */
    function circleOf(a, b, c) {
      const [bx, by, cx, cy] = [b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1]]; const d = 2 * (bx * cy - by * cx); const long = Math.max(far(a, b), far(b, c), far(a, c));
      if (Math.abs(d) < 1e-6 * long * long || !long) return null;
      const u = (cy * (bx * bx + by * by) - by * (cx * cx + cy * cy)) / d; const v = (bx * (cx * cx + cy * cy) - cx * (bx * bx + by * by)) / d;
      return { at: [a[0] + u, a[1] + v], r: Math.hypot(u, v) };
    }
    /** The angle between a corner's two arms: where the first is, how far it turns to the other (degrees, within half a turn). @param {number[][]} p corner, first, second */
    function angleOf(p) {
      const from = Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]); let by = Math.atan2(p[2][1] - p[0][1], p[2][0] - p[0][0]) - from;
      if (by > Math.PI) by -= 2 * Math.PI; else if (by <= -Math.PI) by += 2 * Math.PI;
      return { from, by, degrees: Math.abs(by) / RAD };
    }
    /** A slope in words: as 1:n up to 10 degrees, as floors and ramps are told, else in degrees, as roofs are. @param {number} rise @param {number} run */
    function slopeWords(rise, run) {
      const degrees = Math.atan2(Math.abs(rise), Math.abs(run)) / RAD;
      if (degrees < 0.05) return '0°';
      return degrees < 10 ? `1:${num(Math.abs(run / rise), 0, Math.abs(run / rise) < 20 ? 1 : 0)}` : `${num(degrees, 0, 1)}°`;
    }

    /**
     * The signs with what each says, those that say nothing they ought to left as they are.
     * @param {any[]|undefined} signs the drawing's @param {{upright: boolean, heights?: Array<number|null>, inside?: (p: number[]) => boolean, scale?: number, k?: number, lines?: number[]}} o upright: v is a height; heights the model's under each sign on a plan;
     *   inside: whether a point is in the part shown; lines the drawing's on the paper (viz/sheet-room linesOf), for the words along a sign's line to stand clear of @returns {Array<{kind: string, points: number[][], said: string}>}
     */
    function resolve(signs, o) {
      return (signs || []).map((s, i) => {
        const p = s.points; let said = s.text || '';
        if (s.kind === 'cloud') said = s.revision || '';
        else if (!said && s.kind === 'level') { const z = o.upright ? p[0][1] : (o.heights || [])[i]; said = typeof z === 'number' ? signed(z) : ''; } else if (!said && s.kind === 'slope' && o.upright) said = slopeWords(p[1][1] - p[0][1], p[1][0] - p[0][0]);
        else if (s.kind === 'angle') said = said || `${num(angleOf(p).degrees, 0, 1)}°`; else if (s.kind === 'diameter') said = said || `Ø ${num(Math.round(far(p[0], p[1]) * 1000), 0, 0)}`; else if (s.kind === 'radius') { const c = circleOf(p[0], p[1], p[2]); said = said || (c ? `R ${num(Math.round(c.r * 1000), 0, 0)}` : ''); }
        // A slope is pointed out downwards whichever end was clicked first.
        const points = s.kind === 'slope' && o.upright && p[1][1] > p[0][1] ? [p[1], p[0]] : p;
        const out = Object.assign({}, s, { points, said }); const w = o.lines && o.scale ? wordsAt(out, o.scale, o.k || 1) : null;
        return w && w.line ? Object.assign(out, { at: room.along(w.line[0], w.line[1], w.size, 0.35 * (o.k || 1), o.lines).at }) : out;
      }).filter((s) => !o.inside || s.points.some(o.inside));
    }

    /** The bows round a rectangle on the paper, as one closed path. @param {number[]} b [x0, y0, x1, y1] (mm) @param {number} k @returns {number[][]} */
    function cloudPath(b, k) {
      const corners = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]]; const out = [];
      corners.forEach((p, i) => {
        const q = corners[(i + 1) % 4]; const len = far(p, q); if (len < 0.01) return;
        const n = Math.max(1, Math.round(len / (BOW * k))); const u = [(q[0] - p[0]) / len, (q[1] - p[1]) / len]; const step = len / n;
        // Clockwise on the paper, whose y goes down: outwards is to the left of the way.
        for (let j = 0; j < n; j++) for (let a = 0; a < 6; a++) { const w = (a * Math.PI) / 6; const along = j * step + (step / 2) * (1 - Math.cos(w)); const up = (step / 2) * 0.8 * Math.sin(w); out.push([p[0] + u[0] * along + u[1] * up, p[1] + u[1] * along - u[0] * up]); }
      });
      return out;
    }
    /** A break line's path: straight, with a zigzag in its middle. @param {number[]} a @param {number[]} b (mm) @param {number} k */
    function breakPath(a, b, k) {
      const len = far(a, b) || 1; const u = [(b[0] - a[0]) / len, (b[1] - a[1]) / len]; const s = Math.min(1.5 * k, len / 6); const m = mid(a, b); const at = (x, y) => [m[0] + u[0] * x - u[1] * y, m[1] + u[1] * x + u[0] * y];
      return [a, at(-2 * s, 0), at(-s, -2.2 * s), at(s, 2.2 * s), at(2 * s, 0), b];
    }
    /** The points of an arc in metres, `most` at the most. */
    const arcPoints = (c, r, from, by, most = 17) => { const n = Math.min(most - 1, Math.max(4, Math.ceil(Math.abs(by) / (7.5 * RAD)))); return Array.from({ length: n + 1 }, (_v, i) => [c[0] + r * Math.cos(from + (by * i) / n), c[1] + r * Math.sin(from + (by * i) / n)]); };
    /** The arc of an angle's measure: two thirds out on its shorter arm, at most 20 mm on the paper. */
    const angleRadius = (p, scale) => Math.min((Math.min(far(p[0], p[1]), far(p[0], p[2])) * 2) / 3, (20 * scale) / 1000);
    /** A radius's line, from the arc's middle point towards its centre, at most 25 mm on the paper; null when its points lie on a line. */
    function radiusLine(p, scale) { const c = circleOf(p[0], p[1], p[2]); if (!c) return null; const f = Math.min(1, (25 * scale) / 1000 / c.r); return [[p[1][0] + (c.at[0] - p[1][0]) * f, p[1][1] + (c.at[1] - p[1][1]) * f], p[1]]; }

    /** The longest straight part of a walking line that turns at a landing (P-1034), for its word. @param {number[][]} pts */
    const longest = (pts) => { let at = 0; for (let i = 1; i + 1 < pts.length; i++) if (far(pts[i], pts[i + 1]) > far(pts[at], pts[at + 1]) + 1e-6) at = i; return [pts[at], pts[at + 1]]; };

    /** Where a sign's words stand: their middle and size in millimetres from the drawing's origin, y down; null without words. @param {any} s resolve's @param {number} scale @param {number} k */
    function wordsAt(s, scale, k) {
      if (!s.said) return null;
      const f = 1000 / scale; const mm = (q) => [q[0] * f, -q[1] * f]; const w = (s.said.length * CHAR + 1) * k; const tall = TALL * k; const p = s.points.map(mm);
      if (s.kind === 'cloud') { const [x, y] = [Math.max(p[0][0], p[1][0]), Math.min(p[0][1], p[1][1])]; return { at: [x + 3.5 * k, y - 3.5 * k], size: [Math.max(8 * k, w), 7 * k] }; }
      if (s.kind === 'level') return { at: [p[0][0] + 2.6 * k + w / 2, p[0][1] - 4.6 * k], size: [w, tall] };
      if (s.kind === 'angle') { const g = angleOf(s.points); const r = angleRadius(s.points, scale) * f + 2.5 * k + w / 4; const a = g.from + g.by / 2; return { at: [p[0][0] + r * Math.cos(a), p[0][1] - r * Math.sin(a)], size: [w, tall] }; }
      const line = s.kind === 'radius' ? radiusLine(s.points, scale) : ['walk', 'line', 'hidden'].includes(s.kind) ? longest(s.points) : s.points; if (!line) return null;
      const [a, b] = [mm(line[0]), mm(line[1])]; const len = far(a, b) || 1; let n = [(b[1] - a[1]) / len, -(b[0] - a[0]) / len]; if (n[1] > 0) n = [-n[0], -n[1]];
      const m = mid(a, b); const off = 1.8 * k; return { at: s.at || [m[0] + n[0] * off, m[1] + n[1] * off], size: [w, tall], line: [a, b] };
    }
    /** The boxes the signs' words take on the paper, for the labels to stand clear of. @param {any[]} signs @param {number} scale @param {number} k @returns {number[][]} */
    const boxes = (signs, scale, k) => signs.map((s) => wordsAt(s, scale, k)).filter(Boolean).map((x) => { const half = x.line ? [Math.max(x.size[0], x.size[1]) / 2, Math.max(x.size[0], x.size[1]) / 2] : [x.size[0] / 2, x.size[1] / 2]; return [x.at[0] - half[0], x.at[1] - half[1], x.at[0] + half[0], x.at[1] + half[1]]; });

    /** @param {any} ctx @param {(p: number[]) => number[]} toMm @param {any[]} signs resolve's @param {number} scale @param {any} h viz/plan-sheet's helpers */
    function draw(ctx, toMm, signs, scale, h) {
      const k = Math.max(1, h.k || 1); const o = toMm([0, 0]);
      const path = (pts, closed = false) => { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); if (closed) ctx.closePath(); };
      const head = (to, from, size = 2.2 * k) => { const l = far(from, to) || 1; const u = [(to[0] - from[0]) / l, (to[1] - from[1]) / l]; path([to, [to[0] - u[0] * size - u[1] * size * 0.25, to[1] - u[1] * size + u[0] * size * 0.25], [to[0] - u[0] * size + u[1] * size * 0.25, to[1] - u[1] * size - u[0] * size * 0.25]], true); ctx.fill(); };
      for (const s of signs) {
        ctx.layer = s.kind === 'cloud' ? 'REVISIONS' : 'SIGNS'; ctx.setLineDash([]); ctx.strokeStyle = INK; ctx.fillStyle = INK; ctx.lineWidth = s.kind === 'cloud' ? 0.35 : h.LINE_THIN;
        const p = s.points.map(toMm); const w = wordsAt(s, scale, k); const at = w ? [o[0] + w.at[0], o[1] + w.at[1]] : null; let angle = 0;
        if (s.kind === 'cloud') {
          const b = [Math.min(p[0][0], p[1][0]), Math.min(p[0][1], p[1][1]), Math.max(p[0][0], p[1][0]), Math.max(p[0][1], p[1][1])]; path(cloudPath(b, k), true); ctx.stroke();
          if (at) { const r = 4 * k; const tri = [[at[0], at[1] - r], [at[0] + r, at[1] + r * 0.73], [at[0] - r, at[1] + r * 0.73]]; path(tri, true); ctx.fillStyle = PAPER; ctx.fill(); path(tri, true); ctx.stroke(); ctx.fillStyle = INK; }
        } else if (s.kind === 'break') { path(breakPath(p[0], p[1], k)); ctx.stroke(); } else if (s.kind === 'walk' || s.kind === 'slope') {
          path(p); ctx.stroke(); head(p[p.length - 1], p[p.length - 2]);
          if (s.kind === 'walk') { path(arcPoints(p[0], 0.8 * k, 0, 2 * Math.PI).slice(0, -1), true); ctx.fillStyle = PAPER; ctx.fill(); path(arcPoints(p[0], 0.8 * k, 0, 2 * Math.PI).slice(0, -1), true); ctx.stroke(); ctx.fillStyle = INK; }
        } else if (s.kind === 'level') {
          const [x, y] = p[0]; path([[x, y], [x - 1.6 * k, y - 2.8 * k], [x + 1.6 * k, y - 2.8 * k]], true); ctx.stroke(); path([[x + 1.6 * k, y - 2.8 * k], [x + 3 * k + (w ? w.size[0] : 0), y - 2.8 * k]]); ctx.stroke();
        } else if (s.kind === 'angle') {
          const g = angleOf(s.points); const arc = arcPoints(s.points[0], angleRadius(s.points, scale), g.from, g.by).map(toMm);
          path([p[1], p[0], p[2]]); ctx.stroke(); path(arc); ctx.stroke(); head(arc[0], arc[1], 1.6 * k); head(arc[arc.length - 1], arc[arc.length - 2], 1.6 * k);
        } else if (s.kind === 'diameter') { path(p); ctx.stroke(); head(p[0], p[1]); head(p[1], p[0]); } else if (s.kind === 'line') { path(p); ctx.stroke(); } else if (s.kind === 'hidden') { ctx.setLineDash([3, 1.5]); path(p); ctx.stroke(); ctx.setLineDash([]); } else if (s.kind === 'radius') { const line = radiusLine(s.points, scale); if (line) { const [a, b] = line.map(toMm); path([a, b]); ctx.stroke(); head(b, a); } }
        if (!at) continue;
        if (w.line) { angle = room.readable(Math.atan2(w.line[1][1] - w.line[0][1], w.line[1][0] - w.line[0][0])); }
        if (w.line || s.kind === 'level') room.clear(ctx, at, [w.size[0], w.size[1] - 0.4 * k], angle);
        ctx.save(); ctx.translate(at[0], at[1]); if (angle) ctx.rotate(angle); ctx.fillStyle = INK; ctx.font = h.font(h.SIZE.small, s.kind === 'cloud'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s.said, 0, 0); ctx.restore();
      }
      ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    }

    /** Each sign's ObjectType in IFC (create_drawing's annotations, core 1.78.0); a level's is SECTION_LEVEL on a drawing that stands. */
    const TYPES = { cloud: 'REVISION_CLOUD', break: 'BREAKLINE', walk: 'STAIR_ARROW', slope: 'FALL', level: 'PLAN_LEVEL', angle: 'ANGLE', radius: 'RADIUS', diameter: 'DIAMETER', line: 'LINEWORK', hidden: 'HIDDEN_LINE' };
    const KIND_OF = Object.assign({ SECTION_LEVEL: 'level' }, Object.fromEntries(Object.entries(TYPES).map(([kind, type]) => [type, kind])));
    /** How near two signs' points are the same place (metres), and the largest circle whose centre is written. */
    const SAME = 0.02; const LARGEST = 1e4;
    const boxOf = (p) => [0, 1].map((i) => Math.min(...p.map((q) => q[i]))).concat([0, 1].map((i) => Math.max(...p.map((q) => q[i]))));
    /** A sign's points as its annotation has them: a cloud's four corners, an angle's corner between its arms, a radius from the centre to its arc. */
    function lineOf(s, scale) {
      const p = s.points;
      if (s.kind === 'cloud') { const [x0, y0, x1, y1] = boxOf(p); return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; }
      if (s.kind === 'angle') return [p[1], p[0], p[2]];
      if (s.kind !== 'radius') return p;
      const c = circleOf(p[0], p[1], p[2]); return c ? [c.r <= LARGEST ? c.at : /** @type {number[][]} */ (radiusLine(p, scale))[0], p[1]] : p;
    }
    /**
     * The signs as the drawing's own annotations in IFC: the type, the line (or a height's place) and what the sign says with its place and size.
     * @param {any[]} signs resolve's @param {{upright: boolean, scale: number, k: number}} o @param {(text: string, scale: number, k: number) => number[]} extentOf @param {(p: number[]) => number[]} at3 @returns {any[]}
     */
    function annotationsOf(signs, o, extentOf, at3) {
      const out = [];
      for (const s of signs) {
        const points = lineOf(s, o.scale).map(at3).filter((p, i, all) => !i || p.join() !== all[i - 1].join()); if (points.length < 2 && s.kind !== 'level') continue;
        const x = /** @type {any} */ ({ type: s.kind === 'level' && o.upright ? 'SECTION_LEVEL' : TYPES[s.kind], points });
        if (s.kind === 'cloud') { if (points.length < 4) continue; x.closed = true; } else if ((s.kind === 'line' || s.kind === 'hidden') && points.length > 3 && points[0].join() === points[points.length - 1].join()) { points.pop(); x.closed = true; }
        const w = wordsAt(s, o.scale, o.k); if (w) Object.assign(x, { text: s.said, position: at3([(w.at[0] * o.scale) / 1000, (-w.at[1] * o.scale) / 1000]), extent: extentOf(s.said, o.scale, o.k) });
        out.push(x);
      }
      return out;
    }
    /** Whether a spot height's text is a height (metres), but for how it is written and its last hundredth. @param {any} text @param {number|null|undefined} z */
    function saysHeight(text, z) {
      const s = String(text || '').trim().replace(/[\u2212\u2013]/g, '-').replace(/\u00b1/g, '').replace(/[\s\u00a0\u202f]/g, '').replace(/m$/, ''); if (typeof z !== 'number' || !/^[+-]?\d+([.,]\d+)?$/.test(s)) return false;
      return Math.abs(Number(s.replace(',', '.')) - z) < 0.0101;
    }
    /** Whether a text is the value the sign's own points give, but for how it is written and the millimetres it lay rounded to. */
    function workedOut(sign, text, upright) {
      if (sign.kind === 'level') return upright && saysHeight(text, sign.points[0][1]);
      const [said] = resolve([sign], { upright }).map((x) => x.said); if (!said) return false; if (said === text) return true;
      const whole = sign.kind === 'radius' || sign.kind === 'diameter'; const letters = (x) => x.replace(/[\d\s.,\u00a0\u202f]/g, '').replace(/\u2212/g, '-'); const value = (x) => parseFloat(x.replace(whole ? /\D/g : /[^\d.,]/g, '').replace(',', '.'));
      return letters(said) === letters(text) && Math.abs(value(said) - value(text)) <= (whole ? 2 : 0.11);
    }
    /**
     * A drawing's annotations in the file (data/ifc-step viewsOf) as signs of the app, and how many it has no sign for: a cloud without a mark, an angle of
     * other than three points. @param {Array<{type: string, points: number[][], closed?: boolean, text?: string}>} list @param {(p: number[]) => number[]} plane a point of the model on the drawing's plane @param {boolean} upright
     * @returns {{signs: any[], lost: number}}
     */
    function fromIfc(list, plane, upright) {
      const signs = []; let lost = 0;
      for (const x of list || []) {
        const kind = KIND_OF[x.type]; const p = (x.closed && kind !== 'cloud' ? x.points.concat([x.points[0]]) : x.points).map(plane).filter((q, i, all) => !i || far(q, all[i - 1]) > 1e-4); const last = p[p.length - 1]; let points = null; const text = String(x.text || '').trim();
        if (kind === 'cloud') { const b = p.length ? boxOf(p) : [0, 0, 0, 0]; if (text && text.length <= 20 && b[2] > b[0] && b[3] > b[1]) points = [[b[0], b[1]], [b[2], b[3]]]; } else if (kind === 'level') points = p.slice(0, 1); else if (kind === 'angle') points = p.length === 3 ? [p[1], p[0], p[2]] : null; else if (p.length < 2) points = null;
        else if (kind === 'radius') { const c = p[p.length - 2]; const r = far(c, last); const a = Math.atan2(last[1] - c[1], last[0] - c[0]); const on = (by) => [c[0] + r * Math.cos(a + by), c[1] + r * Math.sin(a + by)]; points = [on(-Math.PI / 6), last, on(Math.PI / 6)]; } else if (kind === 'walk') points = p.length <= 20 ? p : null; else if (kind === 'line' || kind === 'hidden') points = p; else if (kind) points = [p[0], last];
        if (!points || !points.length) { lost++; continue; }
        const sign = /** @type {any} */ ({ kind, points }); if (kind === 'cloud') sign.revision = text; else if (text && kind !== 'break' && !workedOut(sign, text, upright)) sign.text = text.slice(0, 60);
        signs.push(sign);
      }
      return { signs, lost };
    }
    /** Whether two signs are one: the same kind at the same places, whatever they say. @param {any} a @param {any} b */
    function same(a, b) {
      if (a.kind !== b.kind) return false;
      const [p, q] = [lineOf(a, 100), lineOf(b, 100)]; if (p.length !== q.length) return false;
      const near = (l) => p.every((x, i) => far(x, l[i]) < SAME); return near(q) || (!['walk', 'radius', 'cloud'].includes(a.kind) && near(q.slice().reverse()));
    }

    /**
     * The height of the model where a plan's spot heights stand: the highest surface at or under `z`, or with `up` the lowest at or over it.
     * @param {any} meshes @param {number[]} ids @param {(x: number, y: number, z: number) => number[]} toModel @param {Array<number[]|null>} points @param {number} z @param {boolean} [up] @returns {Promise<Array<number|null>>}
     */
    async function topAt(meshes, ids, toModel, points, z, up = false) {
      const out = points.map(() => /** @type {number|null} */ (null)); if (!points.some(Boolean)) return out;
      let since = 0;
      for (const id of ids) {
        const list = meshes.byElement.get(id) || [];
        for (let i = 0; i + 2 < list.length; i += 3) {
          const batch = meshes.batches[list[i]]; if (!batch || batch.points) continue;
          for (let n = list[i + 1]; n + 2 < list[i + 1] + list[i + 2]; n += 3) {
            const [a, b, c] = [0, 1, 2].map((j) => { const v = batch.index[n + j] * 3; return toModel(batch.positions[v], batch.positions[v + 1], batch.positions[v + 2]); });
            const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]); if (Math.abs(area) < 1e-9) continue;
            points.forEach((p, m) => {
              if (!p) return; const s = ((b[0] - p[0]) * (c[1] - p[1]) - (c[0] - p[0]) * (b[1] - p[1])) / area; const t = ((c[0] - p[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (c[1] - p[1])) / area;
              if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) return; const at = s * a[2] + t * b[2] + (1 - s - t) * c[2]; const was = out[m];
              if (up ? at >= z - 1e-6 && (was === null || at < was) : at <= z + 1e-6 && (was === null || at > was)) out[m] = at;
            });
          }
          since += list[i + 2]; if (since > 100000) { since = 0; await new Promise((resolve) => setTimeout(resolve, 0)); }
        }
      }
      return out;
    }
    return { circleOf, angleOf, slopeWords, resolve, cloudPath, breakPath, boxes, draw, annotationsOf, fromIfc, same, topAt, saysHeight };
  });
})();

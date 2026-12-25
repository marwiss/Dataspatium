// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a type is drawn by before the core has set it out (P-2635): each part of it as a block, the outline seen from above and the
 * heights it lies between, in the type's own coordinates and metres. The parts come from the file (data/ifc-step `pieces`), or from the
 * steps of the change set that the type was made of. Pure; data/draft-moves draws with it and Placera typ shows it at the pointer.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/type-pieces', [], () => {
    /** @typedef {{ring: number[][], low: number, high: number, cls: string, name: string}} Block */
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;
    const num = (/** @type {any} */ v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
    /** The least that something is thick, so that it can be drawn (m). */ const THIN = 0.001;
    /** How far from its parts a type's origin may lie and still be the point one places it by: a share of its size, and metres. */
    const NEAR = { share: 0.25, least: 0.1 };

    /** The size a type's profile is drawn with when the step does not say it (m). */ const NOMINAL = 0.1;
    /**
     * The footprint in the storey's plane of a create_element step with a shape (Balk, Pelare and the AI's own): a lying element
     * (along x) as the band its width x covers from `at` along its rotation for its depth; a standing one as its profile at `at`,
     * turned: a rectangle, a circle, an I section, a polygon's own outline, another section by its x by y box, and a type's profile
     * as a small square. Null when the step gives no place. @param {any} op @returns {number[][]|null}
     */
    function partOutline(op) {
      const sh = op && op.shape;
      if (!sh || sh.alignment) return null; // what follows a line lies along it (ui/bearbeta/line-tools draftOf)
      if (sh.profile === 'polygon') return Array.isArray(sh.outline) && sh.outline.length >= 3 ? sh.outline.map((p) => [Number(p[0]), Number(p[1])]) : null;
      if (!Array.isArray(op.at) || op.at.length < 2) return null;
      const a = (Number(op.rotation) || 0) * Math.PI / 180; const c = Math.cos(a); const sn = Math.sin(a);
      const place = (u, v) => [tidy(op.at[0] + c * u - sn * v), tidy(op.at[1] + sn * u + c * v)];
      const round = /^circle/.test(sh.profile) && Number(sh.radius) > 0;
      const x = round ? 2 * Number(sh.radius) : Number(sh.x) > 0 ? Number(sh.x) : NOMINAL;
      if (sh.along === 'x') {
        const d = Number(sh.depth);
        return d > 0 ? [place(0, -x / 2), place(d, -x / 2), place(d, x / 2), place(0, x / 2)] : null;
      }
      if (round) { const r = x / 2; return Array.from({ length: 24 }, (_, i) => place(r * Math.cos(i * Math.PI / 12), r * Math.sin(i * Math.PI / 12))); }
      const hx = x / 2; const hy = (Number(sh.y) > 0 ? Number(sh.y) : x) / 2;
      const tw = Number(sh.wall) / 2; const tf = Number(sh.flange);
      if (sh.profile === 'i' && tw > 0 && tf > 0 && tw < hx && 2 * tf < 2 * hy) {
        return [[-hx, -hy], [hx, -hy], [hx, -hy + tf], [tw, -hy + tf], [tw, hy - tf], [hx, hy - tf], [hx, hy], [-hx, hy], [-hx, hy - tf], [-tw, hy - tf], [-tw, -hy + tf], [-hx, -hy + tf]].map((p) => place(p[0], p[1]));
      }
      return [place(-hx, -hy), place(hx, -hy), place(hx, hy), place(-hx, hy)];
    }
    /** The outline round points in plan, the corners alone, anticlockwise. @param {number[][]} pts @returns {number[][]} */
    function hull(pts) {
      const list = pts.map((p) => [tidy(p[0]), tidy(p[1])]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).filter((p, i, all) => !i || p[0] !== all[i - 1][0] || p[1] !== all[i - 1][1]);
      const half = (/** @type {number[][]} */ from) => { const out = /** @type {number[][]} */ ([]); for (const p of from) { for (;;) { const [a, b] = out.slice(-2); if (!b || (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-9) break; out.pop(); } out.push(p); } return out.slice(0, -1); };
      return list.length < 3 ? list : half(list).concat(half(list.slice().reverse()));
    }
    /** The blocks of the parts that the file gives; a part whose shape is not read is left out. @param {any[]} pieces data/ifc-step's @returns {Block[]} */
    function blocksOf(pieces) {
      return (pieces || []).filter((p) => p && p.box).map((p) => {
        const [x0, y0, z0, x1, y1, z1] = p.box; const m = p.at; const pts = [];
        for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [z0, z1]) pts.push([0, 1, 2].map((i) => m.o[i] + x * m.x[i] + y * m.y[i] + z * m.z[i]));
        const up = pts.map((q) => q[2]); const low = Math.min(...up);
        return { ring: hull(pts), low: tidy(low), high: tidy(Math.max(Math.max(...up), low + THIN)), cls: String(p.cls || ''), name: String(p.name || '') };
      }).filter((b) => b.ring.length >= 3);
    }
    /**
     * The blocks of a whole that steps make, and where its origin lies: at its first part's, with the storey's axes, as create_assembly has it.
     * @param {any[]} ops the create_element steps of its parts, in order
     * @returns {{blocks: Block[], at: number[], z: number}|null}
     */
    function wholeOf(ops) {
      const first = ops[0]; if (!first) return null;
      const at = first.shape && first.shape.profile !== 'polygon' && Array.isArray(first.at) ? first.at.slice(0, 2).map(Number) : [0, 0]; const z = num(first.z); const blocks = /** @type {Block[]} */ ([]);
      for (const op of ops) {
        const ring = partOutline(op); const depth = op.shape ? num(op.shape.depth) : 0; if (!ring || !(depth > 0)) continue;
        const flat = op.shape.along === 'x'; const thick = flat ? num(op.shape.y) || 2 * num(op.shape.radius) || num(op.shape.x) : depth; const low = num(op.z) - (flat ? thick / 2 : 0) - z;
        blocks.push({ ring: ring.map((p) => [tidy(p[0] - at[0]), tidy(p[1] - at[1])]), low: tidy(low), high: tidy(low + thick), cls: String(op.ifc_class || ''), name: String(op.name || '') });
      }
      return blocks.length ? { blocks, at, z } : null;
    }
    /** The box round blocks: [west, south, low, east, north, high], or null. @param {Block[]} blocks @returns {number[]|null} */
    function boxOf(blocks) {
      if (!blocks.length) return null; const pts = blocks.flatMap((b) => b.ring); const xs = pts.map((p) => p[0]); const ys = pts.map((p) => p[1]);
      return [Math.min(...xs), Math.min(...ys), Math.min(...blocks.map((b) => b.low)), Math.max(...xs), Math.max(...ys), Math.max(...blocks.map((b) => b.high))];
    }
    /**
     * The point of the type that goes to the place clicked: its origin, or the middle of its parts when the origin lies away from them,
     * as in a type made of a whole drawn far from its storey's own origin. @param {Block[]} blocks @returns {number[]}
     */
    function anchorOf(blocks) {
      const b = boxOf(blocks); if (!b) return [0, 0];
      const far = [0, 1].some((i) => { const reach = Math.max((b[i + 3] - b[i]) * NEAR.share, NEAR.least); return b[i] - reach > 0 || b[i + 3] + reach < 0; });
      return far ? [tidy((b[0] + b[3]) / 2), tidy((b[1] + b[4]) / 2)] : [0, 0];
    }
    /** Where create_element puts the origin so that the anchor comes to a point. @param {number[]} q @param {number[]} anchor @param {number} rotation degrees @returns {number[]} */
    function originFor(q, anchor, rotation) {
      const a = num(rotation) * Math.PI / 180; const [c, s] = [Math.cos(a), Math.sin(a)];
      return [tidy(q[0] - anchor[0] * c + anchor[1] * s), tidy(q[1] - anchor[0] * s - anchor[1] * c)];
    }
    /** The blocks where a step puts them, each as a step of its own that the drafts draw. @param {any} op create_element without a shape @param {Block[]} blocks @returns {any[]} */
    function stepsOf(op, blocks) {
      const a = num(op.rotation) * Math.PI / 180; const [c, s] = [Math.cos(a), Math.sin(a)]; const [x, y] = op.at || [0, 0]; const z = num(op.z);
      return blocks.map((b, i) => ({ tool: 'create_element', ref: `${op.ref}/${i + 1}`, storey: op.storey, ifc_class: b.cls || op.ifc_class, name: b.name || op.name, at: null, z: tidy(z + b.low), rotation: 0,
        shape: { profile: 'polygon', outline: b.ring.map((p) => [tidy(x + p[0] * c - p[1] * s), tidy(y + p[0] * s + p[1] * c)]), depth: tidy(b.high - b.low), along: 'z' } }));
    }
    return { partOutline, blocksOf, wholeOf, boxOf, anchorOf, originFor, stepsOf, hull };
  });
})();

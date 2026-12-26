// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the layers of a wall or a slab become when it is built up in parts (P-2643): a rule per layer, proposed from the material and the
 * layer's thickness and role for the person to change, and about how many objects that gives, told before anything is made. A rule names its
 * layer by the place in the layer set, since one material may lie in two of them. A frame's studs are counted as the core's create_wall_framing
 * sets them out. Pure; the parts themselves are the core's (layers_to_parts).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/layer-parts', ['data/demolition-materials'], (materials) => {
    /**
     * What a layer can become. frame: studs and plates, with insulation between them when the layer is of that; insulation, sheet, cladding,
     * membrane: a part of that kind; solid: a part of another kind, such as concrete, masonry or plaster; none: no part, as an air gap.
     */
    const KINDS = ['frame', 'insulation', 'sheet', 'cladding', 'membrane', 'solid', 'none'];
    /** From so many new objects the person is warned. */ const MANY = 5000;
    /** The core's own choices for a frame, in metres. */ const FRAME = { spacing: 0.6, thickness: 0.045, top_plates: 1 };
    /** An insulation at least this thick may have studs in it; a thinner one lies outside them. */ const FRAMED = 0.07; /** A single brickwork thinner than this is a facing, and what bears is behind it. */ const FACING = 0.15;
    /** A board is no thicker than this, and a membrane no thicker than that. */ const BOARD = 0.04; const FOIL = 0.003;
    const AIR = /\b(luft|air|ilma|loft)|luftsp|air ?gap|ilmarako/i; const SHEET = /skiv|board|sheet|plate\b|plywood|levy|plötu|plade/i;
    const LOAD = (/** @type {any} */ role) => /^loadbearing$/i.test(String(role || '').replace(/[^a-z]/gi, '')); const OUTER = (/** @type {any} */ role) => /^outerfinish$/i.test(String(role || '').replace(/[^a-z]/gi, ''));

    /**
     * @typedef {{name: string, thickness: number, category?: string|null, role?: string|null, air?: boolean}} Layer thickness in metres; category the material's; role the layer's own; air: IsVentilated
     * @typedef {{layer: number, as: string, spacing?: number, thickness?: number, top_plates?: number, direction?: number|null, fill?: boolean, taper?: boolean, material?: string|null, width?: number|null}} Rule layer: its place in the set, from 1; of a frame spacing, thickness and top_plates as create_wall_framing takes them, fill: insulation between the studs, material: the studs'; of a sheet its width, null for one over the whole layer
     */
    /** The material's kind, '' when it is not told; cellular plastic, which may be of two kinds, is insulation in a layer. @param {Layer} l */
    const is = (l) => { const got = materials.kindOf({ name: l.name, category: l.category, hasMaterial: !!l.name }); return got.list.includes('insulation') ? 'insulation' : got.kind; };
    const airy = (/** @type {Layer} */ l) => !!l.air || (AIR.test(l.name) && !is(l));
    /** Which layer holds the studs, -1 for none: the load-bearing one of timber, metal or insulation; else, where nothing of concrete or masonry bears (one thin leaf of brick is a facing), the thickest insulation. @param {Layer[]} layers */
    function framed(layers) {
      const kinds = layers.map(is); const leaves = layers.filter((l, i) => kinds[i] === 'brick' && l.thickness >= FRAMED).length;
      const heavy = (/** @type {number} */ i) => (kinds[i] === 'concrete' && layers[i].thickness >= FRAMED) || (kinds[i] === 'brick' && layers[i].thickness >= (leaves > 1 ? FRAMED : FACING));
      const bears = layers.findIndex((l) => LOAD(l.role)); if (bears >= 0) return ['wood', 'metal', 'insulation'].includes(kinds[bears]) && layers[bears].thickness >= FRAMED ? bears : -1;
      if (layers.some((l, i) => heavy(i) || (kinds[i] === 'wood' && l.thickness >= FRAMED))) return -1;
      let best = -1; layers.forEach((l, i) => { if (kinds[i] === 'insulation' && l.thickness >= FRAMED && (best < 0 || l.thickness > layers[best].thickness)) best = i; });
      return best;
    }
    /**
     * The layer that takes up the fall of a slab with a level underside, by its place from 1, as tapered insulation or a screed does: the thickest insulation, else the
     * thickest layer that may become a part; 0 for none. @param {Layer[]} layers
     */
    function taperOf(layers) {
      const able = layers.map((l, i) => ({ l, n: i + 1 })).filter((x) => x.l.thickness > FOIL && !airy(x.l)).sort((a, b) => b.l.thickness - a.l.thickness);
      return (able.find((x) => is(x.l) === 'insulation') || able[0] || { n: 0 }).n;
    }
    /** A rule per layer, in the set's order. @param {Layer[]} layers @returns {Rule[]} */
    function propose(layers) {
      const studs = framed(layers);
      return layers.map((l, i) => {
        const kind = is(l); const layer = i + 1;
        if (airy(l) || !(l.thickness > 0)) return { layer, as: 'none' };
        if (i === studs) return Object.assign({ layer, as: 'frame' }, FRAME, { fill: kind === 'insulation', material: null });
        if (kind === 'insulation') return { layer, as: 'insulation' };
        if (l.thickness <= FOIL && ['plastic', 'bitumen', 'metal', ''].includes(kind)) return { layer, as: 'membrane' };
        if (OUTER(l.role)) return { layer, as: 'cladding' };
        if (l.thickness <= BOARD && (kind === 'gypsum' || kind === 'wood' || kind === 'metal' || SHEET.test(l.name))) return { layer, as: 'sheet', width: null };
        return { layer, as: 'solid' };
      });
    }

    /**
     * How many studs, plates and lintels a frame gets, as the core sets them out in a straight wall: one stud at each end and at the spacing
     * between, and round an opening two on each side, a lintel, a sill under a window and short ones in step over and under.
     * @param {{length: number, openings?: Array<{from: number, width: number, sill: number}>}} wall metres along it @param {Rule} rule
     */
    function frameCount(wall, rule) {
      const s = rule.spacing || FRAME.spacing; const w = rule.thickness || FRAME.thickness; const near = 1e-9;
      const at = []; for (let x = s; x + w * 1.5 <= wall.length + near; x += s) at.push(x);
      let studs = at.length + 2; let plates = 1 + (rule.top_plates || 1); let lintels = 0;
      for (const o of wall.openings || []) {
        const a = o.from; const b = o.from + o.width; const window = o.sill > w;
        const gone = at.filter((x) => x > a - 2 * w - w / 2 + near && x < b + 2 * w + w / 2 - near).length;
        const short = at.filter((x) => x - w / 2 >= a - near && x + w / 2 <= b + near).length;
        studs += 4 - gone + short * (window ? 2 : 1); plates += 1; lintels += 1;
      }
      return { studs, plates, lintels, all: studs + plates + lintels };
    }
    const least = (/** @type {number[]} */ list) => list.reduce((a, b) => Math.min(a, b), Infinity); const most = (/** @type {number[]} */ list) => list.reduce((a, b) => Math.max(a, b), -Infinity);
    /**
     * How far a slab reaches along its joists and across them, and its holes the same: along `direction` (degrees), else across the shorter side
     * of the smallest rectangle round it, as the core's joist_way. @param {{ring: number[][], holes?: number[][][]}} slab @param {number|null} [direction]
     */
    function spanOf(slab, direction) {
      const along = (/** @type {number[][]} */ ring, /** @type {number} */ a) => { const v = ring.map((p) => p[0] * Math.cos(a) + p[1] * Math.sin(a)); const lo = least(v); return { lo, hi: most(v) }; };
      let angle = direction === null || direction === undefined ? NaN : direction * Math.PI / 180;
      if (Number.isNaN(angle)) {
        let best = Infinity; angle = 0;
        slab.ring.forEach((p, i) => { const q = slab.ring[(i + 1) % slab.ring.length]; const a = Math.atan2(q[1] - p[1], q[0] - p[0]); const u = along(slab.ring, a); const v = along(slab.ring, a + Math.PI / 2); const x = u.hi - u.lo; const y = v.hi - v.lo;
          if (x * y < best - 1e-6) { best = x * y; angle = x <= y ? a : a + Math.PI / 2; } });
      }
      const u = along(slab.ring, angle); const v = along(slab.ring, angle + Math.PI / 2);
      return { span: u.hi - u.lo, across: v.hi - v.lo, holes: (slab.holes || []).map((r) => { const y = along(r, angle + Math.PI / 2); return { from: y.lo - v.lo, to: y.hi - v.lo }; }) };
    }
    /**
     * About how many joists, edge members, trimmers and headers a frame in a slab gets, as the core's joist_layout lays them: one along each edge,
     * joists at the spacing, and round a hole a trimmer on each side with two headers between; a joist that a hole cuts becomes two.
     * @param {{ring: number[][], holes?: number[][][]}} slab @param {Rule} rule
     */
    function joistCount(slab, rule) {
      const s = rule.spacing || FRAME.spacing; const w = rule.thickness || FRAME.thickness; const near = 1e-9; const g = spanOf(slab, rule.direction);
      let all = slab.ring.length + 4 * g.holes.length;
      for (let y = s; y + w * 1.5 <= g.across + near; y += s) {
        if (g.holes.some((x) => (y > x.from - 1.5 * w + near && y < x.from + near) || (y > x.to - near && y < x.to + 1.5 * w - near))) continue; // a trimmer lies there
        all += 1 + g.holes.filter((x) => y > x.from && y < x.to).length;
      }
      return all;
    }
    /**
     * About how many objects the rules make of an element, a wall by its length or a slab by its outline.
     * @param {{length: number, openings?: Array<{from: number, width: number, sill: number}>, ring?: number[][]|null, holes?: number[][][]}} wall @param {Rule[]} rules
     * @returns {{all: number, by: Record<string, number>}} by: per kind; the insulation between studs is one object
     */
    function count(wall, rules) {
      /** @type {Record<string, number>} */ const by = {}; const add = (/** @type {string} */ k, /** @type {number} */ n) => { by[k] = (by[k] || 0) + n; };
      const flat = /** @type {any} */ (wall.ring ? wall : null); const turn = (rules.find((r) => r.as === 'frame' && typeof r.direction === 'number') || {}).direction; const run = flat ? spanOf(flat, turn).span : wall.length;
      for (const r of rules) {
        if (r.as === 'none') continue;
        if (r.as === 'frame') { add('frame', flat ? joistCount(flat, r) : frameCount(wall, r).all); if (r.fill) add('insulation', 1); continue; }
        add(r.as, (r.as === 'sheet' || r.as === 'cladding') && r.width ? Math.max(1, Math.ceil(run / r.width - 1e-6)) : 1);
      }
      return { all: Object.values(by).reduce((a, b) => a + b, 0), by };
    }
    /** The same of several elements together, with whether it is so many that the person is warned. @param {any[]} walls @param {Rule[]} rules */
    function total(walls, rules) {
      /** @type {Record<string, number>} */ const by = {}; let all = 0;
      for (const w of walls) { const c = count(w, rules); all += c.all; for (const k of Object.keys(c.by)) by[k] = (by[k] || 0) + c.by[k]; }
      return { all, by, many: all >= MANY };
    }
    /** About how many objects each step drawn in this window makes, by the step's walls and rules, for the strip where it is approved. @type {Map<string, number>} */
    const drawn = new Map(); const keyOf = (/** @type {any} */ op) => JSON.stringify([op.ids, (op.layers || []).map((/** @type {any} */ r) => [r.layer, r.as, r.width || null, r.spacing || null, r.direction === undefined ? null : r.direction])]);
    const remember = (/** @type {any} */ op, /** @type {number} */ n) => { drawn.set(keyOf(op), n); };
    /** The objects of the steps that build walls up, together; null when there is none, or one that was not drawn here. @param {any[]} ops @returns {number|null} */
    const remembered = (ops) => { const own = ops.filter((o) => o.tool === 'layers_to_parts').map((o) => drawn.get(keyOf(o))); return own.length && own.every((n) => n !== undefined) ? own.reduce((a, b) => /** @type {number} */ (a) + /** @type {number} */ (b), 0) || 0 : null; };
    return { KINDS, FRAME, MANY, propose, taperOf, frameCount, joistCount, spanOf, count, total, remember, remembered };
  });
})();

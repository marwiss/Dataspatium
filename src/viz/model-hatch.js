// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What is cut in a model's drawing (viz/model-sheets), material by material (P-137, P-138): the closed rings of an element's cut
 * wound so that a hole is a hole, cut into the bands of its layers (IfcMaterialLayerSetUsage, read by data/ifc-step's drawing), and
 * each band hatched as lines of its own on the paper, so that a CAD program gets the hatching too and not a picture of it. A layer
 * lies between two heights along the direction its set is stacked in; on the plane of a cut that height is linear, so the same
 * reading serves a wall in a plan, a wall and a floor in a section and a pitched roof. The hatching is the model's own when it says
 * how the material is drawn in the drawing's view and scale (IfcMaterialDefinitionRepresentation), else the app's by the material's
 * name. Pure geometry: nothing here reads a file or the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-hatch', [], () => {
    /**
     * The hatching of what is cut by its material's name (Swedish, English and a few other languages' words): its lines' angles and
     * the tile they repeat in on the paper (mm), or solid. Insulation comes first, since "stenull" is no stone and "träfiberisolering"
     * no wood.
     */
    const HATCHES = [
      { id: 'insulation', re: /isolering|insulation|mineralull|stenull|glasull|träull|wool|cellplast|dämm/i, angles: [45, 135], gap: 3.2 },
      { id: 'concrete', re: /betong|beton|concrete|cement/i, angles: [45, 135], gap: 1.6 },
      { id: 'masonry', re: /tegel|brick|block|murverk|masonry|sten|stone|ziegel|mauerwerk/i, angles: [45], gap: 1 },
      { id: 'wood', re: /trä|timber|wood|lumber|plywood|osb|\bgran\b|\bfuru\b|holz/i, angles: [135], gap: 2 },
      { id: 'steel', re: /stål|steel|metal|alumin|stahl/i, solid: true },
    ];
    /** The width of the app's own hatching lines and of the line between two layers (mm). */
    const HATCH_WIDTH = 0.09; const LAYER_WIDTH = 0.13;
    /** Two of a cut's lines nearer than this on the paper (mm) are drawn as one: a sheet of plasterboard at 1:200. */
    const NEAREST = 0.3;
    /** How far a layer set's thickness may differ from the body's (m) and still be laid over it. */
    const FITS = 0.005;

    /** The app's hatching of a material by its name, the first material it knows when the name lists several; null for none. */
    function hatchOfName(name) {
      for (const part of String(name || '').split(/,\s*/)) { const hit = HATCHES.find((x) => x.re.test(part)); if (hit) return hit; }
      return null;
    }
    /**
     * How a material is drawn where it is cut: `lines` the sets of parallel lines [{angle (degrees counter-clockwise from the
     * sheet's x), spacing (mm between the lines), width (mm), color}], `fill` a colour behind them, `curve` the cut's outline as
     * the model gives it ({color, width}), `own` whether it is the model's own style. null for a material without either.
     * @param {string} material @param {any[]} styles the model's styles (data/ifc-step's drawing) @param {{view: string, scale: number, ink: string, own?: boolean}} o
     *   the drawing's view (IfcGeometricProjectionEnum), its scale's denominator, its ink, and whether the model's own styles are used
     */
    function paintOf(material, styles, o) {
      if (o.own !== false) {
        // The most particular first: of this view and scale, of this view, of every view.
        const rank = (s) => (s.view ? (s.view !== o.view || (s.scale && Math.abs(s.scale - o.scale) > 0.5) ? -1 : s.scale ? 2 : 1) : 0);
        const hit = (styles || []).filter((s) => s.material === material && rank(s) >= 0).sort((a, b) => rank(b) - rank(a))[0];
        if (hit) {
          // A style of the model (ModelOrDraughting true) has its measures in the model, one of draughting on the paper.
          const k = hit.model ? 1 / o.scale : 1;
          return { own: true, fill: hit.fill || null, curve: hit.curve ? { color: hit.curve.color || o.ink, width: hit.curve.width ? hit.curve.width * k : null } : null,
            lines: hit.hatching.map((x) => ({ angle: x.angle, spacing: x.spacing * k, width: (x.width || HATCH_WIDTH) * (x.width ? k : 1), color: x.color || o.ink })) };
        }
      }
      const hatch = hatchOfName(material);
      if (!hatch) return null;
      return { own: false, curve: null, fill: hatch.solid ? o.ink : null, lines: hatch.solid ? [] : hatch.angles.map((angle) => ({ angle, spacing: hatch.gap / Math.SQRT2, width: HATCH_WIDTH, color: o.ink })) };
    }

    const areaOf = (ring) => { let s = 0; for (let i = 0; i < ring.length; i++) { const a = ring[i]; const b = ring[(i + 1) % ring.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
    /** Whether a point lies in a ring (even-odd). */
    function inRing(p, ring) {
      let inside = false;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]; const b = ring[j];
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
      }
      return inside;
    }
    /**
     * Rings wound by how deep they lie in one another, an outer counter-clockwise and a hole in it clockwise, so that a nonzero fill
     * leaves the hole open while two bodies that overlap are one. A ring counts as inside another only when every corner is.
     * @param {number[][][]} rings @returns {number[][][]}
     */
    function wound(rings) {
      return rings.map((ring, i) => {
        const depth = rings.length > 200 ? 0 : rings.reduce((n, other, j) => n + (i !== j && Math.abs(areaOf(other)) > Math.abs(areaOf(ring)) && ring.every((p) => inRing(p, other)) ? 1 : 0), 0);
        return (areaOf(ring) > 0) === (depth % 2 === 0) ? ring : ring.slice().reverse();
      });
    }
    /**
     * The part of rings where lo <= f(p) <= hi, f linear on the plane: each ring clipped by the two lines (Sutherland–Hodgman), which
     * keeps its winding, so that a nonzero fill of what comes out is the band. @param {number[][][]} rings @param {(p: number[]) => number} f
     */
    function band(rings, f, lo, hi) {
      const out = [];
      for (const ring of rings) {
        let poly = ring;
        for (const [lim, sign] of [[lo, 1], [hi, -1]]) {
          if (!Number.isFinite(lim)) continue;
          const next = [];
          for (let i = 0; i < poly.length; i++) {
            const a = poly[i]; const b = poly[(i + 1) % poly.length];
            const da = sign * (f(a) - lim); const db = sign * (f(b) - lim);
            if (da >= 0) next.push(a);
            if ((da >= 0) !== (db >= 0)) { const k = da / (da - db); next.push([a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])]); }
          }
          poly = next;
          if (poly.length < 3) break;
        }
        if (poly.length >= 3 && Math.abs(areaOf(poly)) > 1e-9) out.push(poly);
      }
      return out;
    }
    /**
     * Where the line through p along the unit vector u runs inside rings (nonzero winding): the pairs [from, to] along it, in order.
     * @param {number[][][]} rings @param {number[]} p @param {number[]} u @returns {number[][]}
     */
    function along(rings, p, u) {
      const hits = [];
      for (const ring of rings) {
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i]; const b = ring[(i + 1) % ring.length];
          const da = (a[0] - p[0]) * -u[1] + (a[1] - p[1]) * u[0]; const db = (b[0] - p[0]) * -u[1] + (b[1] - p[1]) * u[0];
          if ((da >= 0) === (db >= 0)) continue;
          const k = da / (da - db);
          hits.push([(a[0] + k * (b[0] - a[0]) - p[0]) * u[0] + (a[1] + k * (b[1] - a[1]) - p[1]) * u[1], da >= 0 ? 1 : -1]);
        }
      }
      hits.sort((x, y) => x[0] - y[0]);
      const out = []; let wind = 0; let from = 0;
      for (const [at, turn] of hits) {
        const was = wind; wind += turn;
        if (!was && wind) from = at; else if (was && !wind && at - from > 1e-9) { const last = out[out.length - 1]; if (last && from - last[1] < 1e-9) last[1] = at; else out.push([from, at]); }
      }
      return out;
    }
    /**
     * A set of parallel lines over rings on the paper (mm, y down), as flat segments: at `angle` degrees counter-clockwise from the
     * sheet's x and `spacing` apart, counted from the sheet's own corner, so that the hatching runs on from one element to the next.
     * @param {number[][][]} rings @param {{angle: number, spacing: number}} set @returns {number[]}
     */
    function linesOver(rings, set) {
      const a = (set.angle * Math.PI) / 180; const u = [Math.cos(a), -Math.sin(a)]; const n = [-u[1], u[0]];
      const step = Math.max(0.2, set.spacing);
      let lo = Infinity; let hi = -Infinity;
      for (const r of rings) for (const p of r) { const d = p[0] * n[0] + p[1] * n[1]; if (d < lo) lo = d; if (d > hi) hi = d; }
      const out = [];
      for (let i = Math.ceil(lo / step); i * step <= hi; i++) {
        const p = [n[0] * i * step, n[1] * i * step];
        for (const [from, to] of along(rings, p, u)) if (to - from > 0.05) out.push(p[0] + u[0] * from, p[1] + u[1] * from, p[0] + u[0] * to, p[1] + u[1] * to);
      }
      return out;
    }
    /**
     * An element's layers as heights along the direction they are stacked in: [{material, from, to}] from the lowest up, the outermost
     * open, so that a cut rounded to its millimetre leaves no sliver. The set is laid over the body when their thicknesses agree, as
     * its usage's offset places it otherwise; null when neither covers the body, since then nothing says where the layers lie.
     * @param {{offset: number, sense: number, layers: Array<{material: string, thickness: number}>}} use @param {number[]|null} body
     *   the body's lowest and highest point along the direction, from the usage's reference
     */
    function layersOf(use, body) {
      const total = use.layers.reduce((s, l) => s + l.thickness, 0);
      if (!(total > 0) || !body) return null;
      let at = use.offset;
      if (Math.abs(body[1] - body[0] - total) <= FITS) at = use.sense > 0 ? body[0] : body[1];
      else if (Math.min(at, at + use.sense * total) > body[0] + FITS || Math.max(at, at + use.sense * total) < body[1] - FITS) return null;
      const out = use.layers.map((l) => { const from = at; at += use.sense * l.thickness; return { material: l.material, from: Math.min(from, at), to: Math.max(from, at) }; });
      if (use.sense < 0) out.reverse();
      out[0].from = -Infinity; out[out.length - 1].to = Infinity;
      return out;
    }
    /**
     * What to draw of a cut element on the paper: `parts` its areas with their paint, `between` the lines between its layers as flat
     * segments. An element without layers is one part. @param {number[][][]} rings its rings (metres on the drawing's plane)
     * @param {{layers: Array<{material: string, from: number, to: number}>, height: (p: number[]) => number}|null} stack
     * @param {string} material the element's material when it has no layers @param {(p: number[]) => number[]} toMm @param {(material: string) => any} paint
     * @param {number} scale
     */
    function partsOf(rings, stack, material, toMm, paint, scale) {
      const mm = (list) => list.map((r) => r.map(toMm));
      if (!stack) return { parts: [{ material, rings: mm(rings), paint: paint(material) }], between: [] };
      const parts = []; const between = []; let last = -Infinity;
      const heights = [].concat(...rings.map((r) => r.map(stack.height)));
      const top = Math.max(...heights); const low = Math.min(...heights);
      for (const l of stack.layers) {
        const got = band(rings, stack.height, l.from, l.to);
        if (got.length) parts.push({ material: l.material, rings: mm(got), paint: paint(l.material) });
        // The line at the layer's upper side, unless it would run together with the one before it or with the outline.
        const far = (h) => (Math.abs(l.to - h) * 1000) / scale >= NEAREST;
        if (Number.isFinite(l.to) && far(last) && far(top) && far(low) && l.to > low && l.to < top) {
          const f = stack.height; const o = f([0, 0]); const g = [f([1, 0]) - o, f([0, 1]) - o]; const len2 = g[0] * g[0] + g[1] * g[1];
          if (len2 > 1e-12) {
            const len = Math.sqrt(len2); const p = [(g[0] * (l.to - o)) / len2, (g[1] * (l.to - o)) / len2]; const u = [-g[1] / len, g[0] / len];
            for (const [a, b] of along(rings, p, u)) { const s = toMm([p[0] + u[0] * a, p[1] + u[1] * a]); const e = toMm([p[0] + u[0] * b, p[1] + u[1] * b]); between.push(s[0], s[1], e[0], e[1]); }
            last = l.to;
          }
        }
      }
      return { parts, between };
    }
    /** A hatching in words: the material, and the angles of its lines or that it is filled. @param {string} material @param {any} paint paintOf's */
    const said = (material, paint) => `${material || ''} (${paint.lines.length ? Array.from(new Set(paint.lines.map((x) => Math.round(x.angle) + '°'))).join('/') : 'SOLID'})`.trim();
    return { said, HATCHES, HATCH_WIDTH, LAYER_WIDTH, hatchOfName, paintOf, areaOf, inRing, wound, band, along, linesOver, layersOf, partsOf };
  });
})();

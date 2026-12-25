// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a permit's elevations and sections say of the ground and the roof (P-136): the ground's line at the facade or in the cut, the
 * existing one and the new one, with its level at the building's corners, and the ridge, the eaves and the slope of the roof. The
 * ground is the model's terrain (IfcGeographicElement TERRAIN, or an IfcSite with a body); it is drawn as its line and not as its
 * surface, whose size would otherwise choose the drawing's scale and whose front would cover the building. An elevation shows the
 * building above the ground's line. The heights are the model's, from its zero: no building height as the law measures it.
 * The reading of the meshes is written as generators (frontIn, linesIn, roofIn) that rest where they yield (platform/turns): a long road's
 * ground has a hundred thousand triangles. Pure logic over the meshes; viz/model-sheets draws it. Nothing is sent.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-ground', ['data/model-elevations', 'data/photo-plans', 'platform/turns'], (elevations, plans, turns) => {
    /** The ground is read this far outside the walls (m), so that a terrain cut along them is met. */
    const OUTSIDE = 0.05;
    /** The classes that may be a roof's surface, and the slopes (degrees) that are one. */
    const ROOFS = /roof|slab|covering|plate/i; const STEEP = 80; const FLAT = 3;
    const round = (v) => Math.round(v * 1000) / 1000;

    /** Every triangle of an element in the model's coordinates. @param {any} meshes @param {number} id @param {(x: number, y: number, z: number) => number[]} toModel @param {(tri: number[][]) => void} each */
    function* triangles(meshes, id, toModel, each) {
      const list = meshes.byElement.get(id) || []; let n = 0;
      for (let i = 0; i + 2 < list.length; i += 3) {
        const batch = meshes.batches[list[i]];
        if (!batch || batch.points) continue;
        for (let k = list[i + 1]; k + 2 < list[i + 1] + list[i + 2]; k += 3) { if (++n % 500 === 0) yield; each([0, 1, 2].map((j) => { const v = batch.index[k + j] * 3; return toModel(batch.positions[v], batch.positions[v + 1], batch.positions[v + 2]); })); }
      }
    }

    /**
     * The upper side of what a cut gives as segments (u1, z1, u2, z2, …): pieces [u0, z0, u1, z1] from left to right, without overlaps;
     * where the ground is a closed body its underside and its sides go. @param {number[]} segments @returns {number[][]}
     */
    function profileOf(segments) {
      const segs = [];
      for (let i = 0; i + 3 < segments.length; i += 4) {
        const s = segments[i] <= segments[i + 2] ? segments.slice(i, i + 4) : [segments[i + 2], segments[i + 3], segments[i], segments[i + 1]];
        if (s[2] - s[0] > 1e-6) segs.push(s);
      }
      segs.sort((a, b) => a[0] - b[0]);
      const us = Array.from(new Set(segs.flatMap((s) => [s[0], s[2]]))).sort((a, b) => a - b);
      const at = (s, u) => s[1] + ((s[3] - s[1]) * (u - s[0])) / (s[2] - s[0]);
      const out = []; let open = []; let next = 0;
      for (let i = 0; i + 1 < us.length; i++) {
        const a = us[i]; const b = us[i + 1]; const mid = (a + b) / 2;
        while (next < segs.length && segs[next][0] <= a) open.push(segs[next++]);
        open = open.filter((s) => s[2] >= b);
        let top = null;
        for (const s of open) if (!top || at(s, mid) > at(top, mid)) top = s;
        if (top) out.push([a, round(at(top, a)), b, round(at(top, b))]);
      }
      return out;
    }
    /** The ground's height at a place along the drawing, the nearest within `reach` metres past its ends, or null. @param {number[][]} profile @param {number} u @param {number} [reach] */
    function levelAt(profile, u, reach = 0) {
      let near = null; let off = Infinity;
      for (const p of profile) {
        if (u >= p[0] && u <= p[2]) return p[1] + ((p[3] - p[1]) * (u - p[0])) / (p[2] - p[0]);
        const d = Math.min(Math.abs(u - p[0]), Math.abs(u - p[2]));
        if (d < off) { off = d; near = Math.abs(u - p[0]) < Math.abs(u - p[2]) ? p[1] : p[3]; }
      }
      return off <= reach ? near : null;
    }
    /** The parts of flat segments that lie above the ground; where there is no ground all of them. @param {number[]} segments @param {number[][]} profile @returns {number[]} */
    function above(segments, profile) {
      if (!profile.length) return segments;
      const cuts = profile.flatMap((p) => [p[0], p[2]]);
      const out = [];
      for (let i = 0; i + 3 < segments.length; i += 4) {
        const [u0, z0, u1, z1] = segments.slice(i, i + 4); const du = u1 - u0; const dz = z1 - z0;
        const ts = [0, 1];
        if (Math.abs(du) > 1e-9) for (const u of cuts) { const f = (u - u0) / du; if (f > 0 && f < 1) ts.push(f); }
        ts.sort((a, b) => a - b);
        const gap = (f) => { const g = levelAt(profile, u0 + f * du); return g === null ? null : z0 + f * dz - g; };
        let from = null; let to = 0;
        const flush = () => { if (from !== null && Math.hypot((to - from) * du, (to - from) * dz) > 0.002) out.push(round(u0 + from * du), round(z0 + from * dz), round(u0 + to * du), round(z0 + to * dz)); from = null; };
        const keep = (a, b) => { if (from === null || Math.abs(a - to) > 1e-9) { flush(); from = a; } to = b; };
        for (let k = 0; k + 1 < ts.length; k++) {
          const a = ts[k]; const b = ts[k + 1];
          if (b - a < 1e-9) continue;
          // Read a little inside the piece, where the ground is one straight line, and carry the difference to its ends.
          const m = (b - a) / 4; const ga = gap(a + m); const gb = gap(b - m);
          if (ga === null || gb === null) { keep(a, b); continue; }
          const g0 = ga - (gb - ga) / 2; const g1 = gb + (gb - ga) / 2;
          if (g0 >= -1e-3 && g1 >= -1e-3) { keep(a, b); continue; }
          if (g0 <= 1e-3 && g1 <= 1e-3) continue;
          const x = a + ((b - a) * g0) / (g0 - g1);
          if (g0 > 0) keep(a, x); else keep(x, b);
        }
        flush();
      }
      return out;
    }

    /** The corners of a triangle seen that lie at a depth or beyond it, with those where its edges pass it. @param {number[][]} tri @param {number} from */
    function beyond(tri, from) {
      if (from === -Infinity) return tri;
      const out = [];
      for (let i = 0; i < 3; i++) {
        const a = tri[i]; const b = tri[(i + 1) % 3];
        if (a[2] >= from) out.push(a);
        if ((a[2] < from) !== (b[2] < from)) { const s = (from - a[2]) / (b[2] - a[2]); out.push(a.map((v, k) => v + s * (b[k] - v))); }
      }
      return out;
    }
    /**
     * The box [u0, z0, u1, z1] of some elements as seen from a side and the depth of the nearest. @param {any} meshes @param {number[]} ids
     * @param {string} side one of data/model-elevations SIDES @param {(x: number, y: number, z: number) => number[]} toModel
     * @param {number} [from] only what lies at this depth and beyond it: what a section cuts and sees, not what stands before its cut
     */
    const frontOf = (meshes, ids, side, toModel, from = -Infinity) => turns.whole(frontIn(meshes, ids, side, toModel, from));
    function* frontIn(meshes, ids, side, toModel, from = -Infinity) {
      const view = elevations.SIDES[side].view; let depth = Infinity; const b = [Infinity, Infinity, -Infinity, -Infinity];
      for (const id of ids) { yield; yield* triangles(meshes, id, toModel, (tri) => { for (const q of beyond(tri.map((p) => view(p)), from)) { depth = Math.min(depth, q[2]); b[0] = Math.min(b[0], q[0]); b[1] = Math.min(b[1], q[1]); b[2] = Math.max(b[2], q[0]); b[3] = Math.max(b[3], q[1]); } }); }
      return Number.isFinite(depth) ? { box: b, depth } : null;
    }
    /**
     * The ground's lines on a drawing seen from a side: each status of the terrains given ('new', 'old' or '') with its profile at a
     * depth, those that the depth does not meet left out. @param {any} meshes @param {Array<{id: number, status: string}>} grounds
     * @param {string} side @param {number} depth @param {(x: number, y: number, z: number) => number[]} toModel
     * @returns {Array<{kind: 'new'|'old'|'', profile: number[][]}>}
     */
    const linesOf = (meshes, grounds, side, depth, toModel) => turns.whole(linesIn(meshes, grounds, side, depth, toModel));
    function* linesIn(meshes, grounds, side, depth, toModel) {
      const view = elevations.SIDES[side].view;
      const kindOf = (s) => (s === 'NEW' || s === 'TEMPORARY' ? 'new' : s === 'EXISTING' || s === 'DEMOLISH' ? 'old' : '');
      const by = new Map();
      for (const g of grounds) { const k = kindOf(g.status); by.set(k, (by.get(k) || []).concat([g.id])); }
      const out = /** @type {any[]} */ ([]);
      for (const kind of ['new', '', 'old']) if (by.has(kind)) { const cut = yield* plans.sectionIn(meshes, by.get(kind), depth, (x, y, z) => view(toModel(x, y, z)), true); const profile = profileOf(cut.segments); if (profile.length) out.push({ kind, profile }); }
      return out;
    }

    /**
     * The roof as seen from a side: its highest and lowest upper edge (m), its slopes (degrees, the largest first) and those seen in
     * profile, each as the line where it stands [u0, z0, u1, z1]. A stair's or a ramp's slab lies lower than the roof and is left out:
     * only the sloping surfaces that have nothing of the same kind over them count. Null without one.
     * @param {any} meshes @param {Array<{id: number, cls: string}>} elements @param {string} side @param {(x: number, y: number, z: number) => number[]} toModel
     */
    const roofOf = (meshes, elements, side, toModel) => turns.whole(roofIn(meshes, elements, side, toModel));
    function* roofIn(meshes, elements, side, toModel) {
      const { view, facing } = elevations.SIDES[side];
      const planes = new Map(); let walls = -Infinity;
      for (const e of elements) { yield; yield* triangles(meshes, e.id, toModel, (tri) => {
        if (/wall/i.test(e.cls)) for (const p of tri) if (p[2] > walls) walls = p[2];
        if (!ROOFS.test(e.cls)) return;
        const [a, b, c] = tri; const s = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const n = [s[1] * w[2] - s[2] * w[1], s[2] * w[0] - s[0] * w[2], s[0] * w[1] - s[1] * w[0]]; const len = Math.hypot(n[0], n[1], n[2]);
        if (!(len > 0)) return;
        // The meshes' faces may be turned either way: the plane is the same, and the upper of two parallel ones is the roof's own.
        const up = n[2] < 0 ? n.map((v) => -v / len) : n.map((v) => v / len);
        const slope = (Math.acos(Math.min(1, up[2])) * 180) / Math.PI;
        if (slope < FLAT || slope > STEEP) return;
        const off = up[0] * a[0] + up[1] * a[1] + up[2] * a[2];
        const key = [...up.map((v) => Math.round(v * 50)), Math.round(off * 20)].join(',');
        // A roof built up in parts has a face under each sheet, close below the uppermost: of parallel ones only that counts (P-2643).
        const sheets = planes.get(key) || planes.set(key, new Map()).get(key); const way = up.map((v) => Math.round(v * 1e4)).join(',');
        const over = sheets.get(way); if (over && off < over.off - 5e-4) return;
        const p = over && off <= over.off + 5e-4 ? over : { up, off, slope, area: 0, z: [Infinity, -Infinity], points: [] }; sheets.set(way, p);
        p.area += len / 2;
        for (const q of tri) { p.z[0] = Math.min(p.z[0], q[2]); p.z[1] = Math.max(p.z[1], q[2]); p.points.push(view(q)); }
      });
      const joined = (/** @type {any[]} */ list) => Object.assign({}, list[0], { area: list.reduce((n, p) => n + p.area, 0), z: [Math.min(...list.map((p) => p.z[0])), Math.max(...list.map((p) => p.z[1]))], points: list.flatMap((p) => p.points) }); }
      const all = Array.from(planes.values(), (sheets) => joined(Array.from(sheets.values()))).filter((p) => p.area >= 1).sort((a, b) => b.area - a.area);
      const upper = all.filter((p) => !all.some((q) => q !== p && q.up.every((v, i) => Math.abs(v - p.up[i]) < 0.03) && q.off > p.off + 0.01));
      if (!upper.length) return null;
      const ridge = Math.max(...upper.map((p) => p.z[1]));
      // A ramp under a flat roof is no roof, and one under a sloping roof ends in the lower half of what slopes.
      if (ridge < walls - 0.3) return null;
      const roof = upper.filter((p) => p.z[1] > ridge - Math.max(0.5, (ridge - Math.min(...upper.map((q) => q.z[0]))) / 2));
      const largest = roof[0].area;
      const profiles = roof.filter((p) => p.area >= largest / 10 && Math.abs(p.up[0] * facing[0] + p.up[1] * facing[1]) < 0.03).map((p) => {
        const lo = p.points.reduce((x, q) => (q[1] < x[1] ? q : x)); const hi = p.points.reduce((x, q) => (q[1] > x[1] ? q : x));
        return { slope: p.slope, line: [lo[0], lo[1], hi[0], hi[1]].map(round) };
      });
      const slopes = Array.from(new Set(roof.filter((p) => p.area >= largest / 10).map((p) => Math.round(p.slope * 10) / 10))).sort((a, b) => b - a);
      return { ridge: round(ridge), eaves: round(Math.min(...roof.filter((p) => p.area >= largest / 10).map((p) => p.z[0]))), slopes, profiles };
    }

    return { OUTSIDE, profileOf, levelAt, above, frontOf, linesOf, roofOf, frontIn, linesIn, roofIn };
  });
})();

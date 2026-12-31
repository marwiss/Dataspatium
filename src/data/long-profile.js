// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a longitudinal profile shows (P-1940): a line's height and the ground under it, what of the model crosses the line in plan with
 * its underside or top, the soil layers' surfaces and the boreholes near it (IfcGeotechnicalStratum), and pipes that go along it (P-2138).
 * The model is cut by the upright surface through the line, so what is shown is what is there and nothing is assumed. The heights are
 * `at(d).z` of data/alignment. Only reads. Distances along the line in plan; metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/long-profile', ['data/alignment', 'data/line-place', 'data/road-reading', 'data/ifc-step', 'data/datasets', 'data/model', 'platform/worker-parts'], (alignment, place, reading, ifcStep, datasets, model, workerParts) => {
    /** How far a curve may lie from its chord (m), the most places the ground is read at, how near each other undersides are one object's (m), and how wide a soil body is at most to be a borehole's (m). */
    const SAG = 0.01; const MOST_GROUND = 4000; const NEAR = 1; const ROD = 3;
    /** What lies this near the line's height is on the road and neither over nor under it (m). */
    const SKIN = 0.05;
    /** How far from the line pipes and boreholes are shown, to begin with (m). */
    const REACH = 10;
    /** What is no crossing object: what has no body of its own, and the road's own layers and earthworks. */
    const NOT_CROSSING = /^Ifc(Space|SpatialZone|Site|Annotation|Alignment\w*|Referent|Grid|VirtualElement|OpeningElement|VoidingFeature|Port|DistributionPort|Course|Pavement|Earthworks\w*|ReinforcedSoil|Borehole|Geomodel|Geoslice)$/;
    const STRATUM = /^Ifc(GeotechnicalStratum|SolidStratum|WaterStratum|VoidStratum)$/;

    /** Cuts bodies with the upright surface through a chain of points; runs in a worker. @param {{items: Array<{id: number, pos: ArrayLike<number>, ix: ArrayLike<number>}>, chain: number[][]}} input chain: [d, x, y] @returns {Array<{id: number, segs: number[]}>} segs: [d, z, d, z, …] */
    function profileCut(input) {
      var chain = input.chain; var cells = new Map(); var size = 1; var i; var n = chain.length - 1; var total = 0; var legs = [];
      for (i = 0; i < n; i++) { var a = chain[i]; var b = chain[i + 1]; var l = Math.hypot(b[1] - a[1], b[2] - a[2]); total += l; legs.push(l > 1e-9 ? { d: a[0], w: b[0] - a[0], x: a[1], y: a[2], l: l, tx: (b[1] - a[1]) / l, ty: (b[2] - a[2]) / l } : null); }
      size = Math.max(5, total / Math.max(1, n));
      var put = function (k, leg) { var steps = Math.ceil(leg.l / (size / 2)) + 1; for (var s = 0; s <= steps; s++) { var u = leg.l * s / steps; var cx = Math.floor((leg.x + leg.tx * u) / size); var cy = Math.floor((leg.y + leg.ty * u) / size); for (var p = -1; p <= 1; p++) for (var q = -1; q <= 1; q++) { var key = (cx + p) + ',' + (cy + q); var had = cells.get(key); if (!had) cells.set(key, new Set([k])); else had.add(k); } } };
      for (i = 0; i < n; i++) if (legs[i]) put(i, legs[i]);
      var all = []; for (i = 0; i < n; i++) if (legs[i]) all.push(i);
      return input.items.map(function (item) {
        var pos = item.pos; var ix = item.ix; var segs = [];
        for (var k = 0; k + 2 < ix.length; k += 3) {
          var v = [ix[k] * 3, ix[k + 1] * 3, ix[k + 2] * 3]; var xs = v.map(function (j) { return pos[j]; }); var ys = v.map(function (j) { return pos[j + 1]; }); var zs = v.map(function (j) { return pos[j + 2]; });
          var x0 = Math.floor(Math.min(xs[0], xs[1], xs[2]) / size); var x1 = Math.floor(Math.max(xs[0], xs[1], xs[2]) / size); var y0 = Math.floor(Math.min(ys[0], ys[1], ys[2]) / size); var y1 = Math.floor(Math.max(ys[0], ys[1], ys[2]) / size);
          var some = null;
          if ((x1 - x0 + 1) * (y1 - y0 + 1) > 400) some = all; else { for (var cx = x0; cx <= x1; cx++) for (var cy = y0; cy <= y1; cy++) { var had = cells.get(cx + ',' + cy); if (had) { some = some || new Set(); had.forEach(function (m) { some.add(m); }); } } }
          if (!some) continue;
          some.forEach(function (m) {
            var g = legs[m]; var s = [0, 1, 2].map(function (j) { return (ys[j] - g.y) * g.tx - (xs[j] - g.x) * g.ty; }); var hit = [];
            for (var e = 0; e < 3; e++) { var f = (e + 1) % 3; if (s[e] >= 0 === s[f] >= 0) continue; var w = s[e] / (s[e] - s[f]); hit.push([(xs[e] - g.x + (xs[f] - xs[e]) * w) * g.tx + (ys[e] - g.y + (ys[f] - ys[e]) * w) * g.ty, zs[e] + (zs[f] - zs[e]) * w]); }
            if (hit.length < 2) return; var a = hit[0]; var b = hit[1]; if (a[0] > b[0]) { a = hit[1]; b = hit[0]; }
            if (b[0] < 0 || a[0] > g.l || (a[0] === b[0] && a[1] === b[1])) return; var at = function (u) { return b[0] - a[0] > 1e-12 ? a[1] + (b[1] - a[1]) * (u - a[0]) / (b[0] - a[0]) : null; };
            var p = a[0] < 0 ? [0, at(0)] : a; var q = b[0] > g.l ? [g.l, at(g.l)] : b; segs.push(g.d + g.w * p[0] / g.l, p[1], g.d + g.w * q[0] / g.l, q[1]);
          });
        }
        return { id: item.id, segs: segs };
      }).filter(function (x) { return x.segs.length; });
    }

    /** A line's plan as points near enough each other that the chords follow it. @param {any} line @returns {number[][]} [d, x, y] */
    function chainOf(line) {
      const out = []; const put = (/** @type {number} */ d) => { if (out.length && d - out[out.length - 1][0] < 1e-6) return; const p = line.at(Math.min(d, line.length)); if (p) out.push([p.distance, p.x, p.y]); };
      for (const g of line.plan) { const k = Math.max(Math.abs(g.k0 || 0), Math.abs(g.k1 || 0)); const n = g.type === 'LINE' || !k ? 1 : Math.max(1, Math.ceil(g.length / Math.max(0.25, Math.sqrt(8 * SAG / k)))); for (let i = 0; i <= n; i++) put(g.from + g.length * i / n); }
      return out;
    }
    /** The heights at both ends and how a cut stands to the line: 'over', 'under' or 'through' it, and '' where the line has no height. @param {number[]} segs @param {(d: number) => number|null} zOf */
    function standOf(segs, zOf) {
      const x = { from: Infinity, to: -Infinity, low: Infinity, lowAt: 0, high: -Infinity, highAt: 0, how: '', free: /** @type {number|null} */ (null) }; let over = true; let under = true; let known = false; let free = Infinity;
      for (let i = 0; i < segs.length; i += 2) {
        const d = segs[i]; const z = segs[i + 1]; x.from = Math.min(x.from, d); x.to = Math.max(x.to, d); x.low = Math.min(x.low, z); x.high = Math.max(x.high, z);
        const own = zOf(d); if (own === null) continue; known = true; if (z <= own + SKIN) over = false; else free = Math.min(free, z - own); if (z >= own - SKIN) under = false;
      }
      // The middle of where it is lowest, and highest: a level underside is told of in its middle.
      const mid = (/** @type {(z: number) => boolean} */ is) => { let a = Infinity; let b = -Infinity; for (let i = 0; i < segs.length; i += 2) if (is(segs[i + 1])) { a = Math.min(a, segs[i]); b = Math.max(b, segs[i]); } return (a + b) / 2; }; x.lowAt = mid((z) => z <= x.low + 1e-3); x.highAt = mid((z) => z >= x.high - 1e-3);
      if (known) { x.how = over ? 'over' : under ? 'under' : 'through'; if (over) x.free = free; } return x;
    }
    /**
     * Those that stand together over or under the line as one, named by the one that says its height: a bridge's slab and not its beams' rest.
     * @param {any[]} list with from, to, low, high, how @returns {any[]} each {how, from, to, at, z, name, cls, free, n}
     */
    function togetherOf(list) {
      const out = [];
      for (const how of ['over', 'under']) {
        let g = /** @type {any} */ (null);
        for (const x of list.filter((y) => y.how === how).sort((a, b) => a.from - b.from)) {
          const z = how === 'over' ? x.low : x.high; const at = how === 'over' ? x.lowAt : x.highAt; const mine = { how, from: x.from, to: x.to, at, z, name: x.name, cls: x.cls, guid: x.guid, free: x.free, n: 1 };
          if (g && x.from <= g.to + NEAR) { g.n++; g.to = Math.max(g.to, x.to); if (x.free !== null && (g.free === null || x.free < g.free)) g.free = x.free; if (how === 'over' ? z < g.z : z > g.z) Object.assign(g, { z, at, name: x.name, cls: x.cls, guid: x.guid }); } else { g = mine; out.push(g); }
        }
      }
      return out.sort((a, b) => a.at - b.at);
    }
    /** Pipes that go along the line, by their own profiles, broken where they are farther from it than `reach`. @param {any} line @param {any[]} pipes analysis/buried-pipes' @param {number} reach @returns {Array<{name: string, guid: string, system: string, runs: number[][][]}>} runs of [d, crown, bottom] */
    function alongOf(line, pipes, reach) {
      const out = [];
      for (const p of pipes) {
        const runs = []; let run = /** @type {number[][]} */ ([]); const end = () => { if (run.length > 1 && Math.abs(run[run.length - 1][0] - run[0][0]) > 0.5) runs.push(run); run = []; };
        for (const r of p.profile || []) { const q = place.placeOf(line, [r[1], r[2], r[4]]); if (!q || Math.abs(q.offset) > reach) { end(); continue; } run.push([q.distance, r[4], 2 * r[5] - r[4]]); } end();
        if (runs.length) out.push({ name: p.namn || '', guid: p.guid, system: p.system || '', runs });
      }
      return out;
    }

    let kept = /** @type {{key: string, got: Promise<any>}|null} */ (null);
    /** What the model has along a line, read once for each file and line. @param {any} src @param {string} id @param {any} item */
    function cutsOf(src, id, item) {
      const key = src.key + '|' + item.guid; if (kept && kept.key === key) return kept.got;
      const mine = { key, got: read(src, id, item) }; kept = mine; mine.got.catch(() => { if (kept === mine) kept = null; }); return mine.got;
    }
    async function read(src, id, item) {
      const bytes = await src.bytes(); if (!bytes) throw new Error(D.t('longprofile.err.nofile')); const { engine } = await datasets.ensureOpen(id); const got = await engine.exec('select id, guid, typ, namn from data'); const rows = new Map();
      for (const r of got[0] ? got[0].values : []) if (!NOT_CROSSING.test(String(r[2]))) rows.set(Number(r[0]), { guid: String(r[1] || ''), cls: String(r[2] || ''), name: String(r[3] || '') });
      if (Array.from(rows.values()).some((r) => r.cls === 'IfcGeographicElement')) for (const x of (await ifcStep.terrains(bytes)).terrains) rows.delete(Number(x.id));
      const types = [...new Set(Array.from(rows.values(), (r) => r.cls.toUpperCase()))]; let bodies = /** @type {any[]} */ ([]);
      if (types.length) { const ifc = await D.ensure(['draw'], () => D.require('engines/ifc-said')); try { bodies = (await ifc.bodies(bytes, types)).filter((/** @type {any} */ b) => rows.has(b.id) && b.ix.length >= 3); } finally { ifc.release(); } }
      const rods = []; const items = [];
      for (const b of bodies) {
        const row = rows.get(b.id); if (!STRATUM.test(row.cls)) { items.push(b); continue; }
        const lo = [Infinity, Infinity, Infinity]; const hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < b.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], b.pos[i + k]); hi[k] = Math.max(hi[k], b.pos[i + k]); }
        if (hi[0] - lo[0] < ROD && hi[1] - lo[1] < ROD && hi[2] - lo[2] > 0.01) rods.push({ name: row.name, x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, top: hi[2], bottom: lo[2] }); else items.push(b);
      }
      const cut = items.length ? await workerParts.compute('long-profile', profileCut.toString(), 'profileCut', { items: items.map((b) => ({ id: b.id, pos: b.pos, ix: b.ix })), chain: chainOf(item.line) }) : [];
      return { cuts: cut.map((/** @type {any} */ x) => Object.assign({ id: x.id, segs: x.segs }, rows.get(x.id))), rods, ground: await reading.groundOf(src) };
    }
    /** The boreholes near the line, each with its layers from the top. @param {any} line @param {any[]} rods @param {number} reach */
    function holesOf(line, rods, reach) {
      const at = new Map();
      for (const r of rods) { const q = place.placeOf(line, [r.x, r.y, r.top]); if (!q || Math.abs(q.offset) > reach) continue; const key = `${Math.round(r.x * 20)},${Math.round(r.y * 20)}`; const h = at.get(key) || { d: q.distance, offset: q.offset, layers: [] }; h.layers.push({ name: r.name, top: r.top, bottom: r.bottom }); at.set(key, h); }
      const out = Array.from(at.values()); for (const h of out) h.layers.sort((/** @type {any} */ a, /** @type {any} */ b) => b.top - a.top); return out.sort((a, b) => a.d - b.d);
    }
    /** A line's data without a model: what data/alignment knows. @param {{name: string, guid: string, line: any}} item @param {((x: number, y: number) => number|null)|null} ground */
    function plainOf(item, ground) {
      const { line } = item; const zOf = (/** @type {number} */ d) => { const p = line.at(d); return p ? p.z : null; }; const groundAt = (/** @type {number} */ d) => { const p = ground ? line.at(d) : null; return p && ground ? ground(p.x, p.y) : null; };
      const step = Math.max(1, line.length / MOST_GROUND); const over = []; if (ground) for (let d = 0; ; d = Math.min(line.length, d + step)) { over.push([d, groundAt(d)]); if (d >= line.length) break; }
      return { name: item.name, guid: item.guid, length: line.length, zOf, groundAt, stationOf: line.station, vertical: line.profile, plan: line.plan, line, ground: over, crossings: /** @type {any[]} */ ([]), cuts: /** @type {any[]} */ ([]), layers: /** @type {any[]} */ ([]), holes: /** @type {any[]} */ ([]), pipes: /** @type {any[]} */ ([]) };
    }
    /**
     * What the profile of a line shows. @param {string} id the model @param {string} guid the line's GlobalId @param {{reach?: number, pipes?: any[]|null, ground?: ((x: number, y: number) => number|null)|null}} [o]
     *   reach: how far beside the line pipes and boreholes are taken; pipes: analysis/buried-pipes' to show along it @returns {Promise<ReturnType<typeof plainOf>|null>} null when the model has not the line
     */
    async function of(id, guid, o = {}) {
      const src = await reading.sourceOf(id); const item = (await reading.linesOf(src)).find((x) => x.guid === guid && x.line); if (!item) return null; const reach = o.reach === undefined ? REACH : o.reach;
      const got = await cutsOf(src, id, item); const out = plainOf(item, o.ground || got.ground); const cuts = got.cuts.filter((/** @type {any} */ x) => !STRATUM.test(x.cls));
      out.cuts = cuts.map((/** @type {any} */ x) => Object.assign({}, x, standOf(x.segs, out.zOf))); out.crossings = togetherOf(out.cuts); out.layers = got.cuts.filter((/** @type {any} */ x) => STRATUM.test(x.cls)).map((/** @type {any} */ x) => ({ name: x.name, segs: x.segs }));
      out.holes = holesOf(item.line, got.rods, reach); if (o.pipes) out.pipes = alongOf(item.line, o.pipes, reach); return out;
    }
    /** A pipe by itself as such a profile: the distance is along the pipe, and there is no line. @param {any} p one of analysis/buried-pipes' pipes */
    function ofPipe(p) {
      const r = p.profile; const at = (/** @type {number} */ d, /** @type {number} */ k) => { for (let i = 1; i < r.length; i++) if (d <= r[i][0] + 1e-9) { const [a, b] = [r[i - 1], r[i]]; if (a[k] === null || b[k] === null) return null; const w = b[0] - a[0]; return w > 0 ? a[k] + (b[k] - a[k]) * (d - a[0]) / w : a[k]; } return null; };
      return { name: p.namn || '', guid: p.guid, length: r.length ? r[r.length - 1][0] : 0, zOf: (/** @type {number} */ d) => at(d, 4), groundAt: (/** @type {number} */ d) => at(d, 3), stationOf: (/** @type {number} */ d) => d, vertical: [], plan: [], line: null, ground: r.map((/** @type {any[]} */ x) => [x[0], x[3]]), crossings: [], cuts: [], layers: [], holes: [], pipes: [{ name: p.namn || '', guid: p.guid, system: p.system || '', runs: [r.map((/** @type {any[]} */ x) => [x[0], x[4], 2 * x[5] - x[4]])] }] };
    }
    /** The model's lines with a length. @param {string} id @returns {Promise<Array<{guid: string, name: string, line: any}>>} */
    async function linesOf(id) { return (await reading.linesOf(await reading.sourceOf(id))).filter((x) => x.line && x.line.length > 0); }
    return { REACH, profileCut, chainOf, standOf, togetherOf, alongOf, holesOf, plainOf, of, ofPipe, linesOf };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A junction after its roads were given another course (P-2244). IFC does not say how it was drawn, so its measures are found in what is
 * there: the roads' own widths and crossfalls, each corner's radius by where its mouth ends along the main road or round the ring (P-2343), and a traffic island's
 * measures by its own outline and by where the road goes back to its width past it (P-2315). A roundabout's ring is read from what lies along its circle,
 * which is moved with it as the line it is (P-2329). The same
 * junction is then reckoned anew by the lines as they were, and only when it comes out as the file has it is it reckoned by the lines as
 * they are, for the same layers and kerbs in place (the core's edit_surface_layer). What is swept along the roads and stopped at
 * the junction ends where it does now. Pure functions; metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/junction-redraw', ['data/junction', 'data/junction-steps', 'data/alignment-draft'], (junction, writing, drafts) => {
    const NEAR = 0.005; const LEAST = 0.001;
    const tidy = (/** @type {number} */ v, n = 6) => Number(v.toFixed(n)) + 0;
    /** A measure read back as the one it was given as, when it is that near. */
    const round = (/** @type {number} */ v, /** @type {number} */ n, /** @type {number} */ near) => (Math.abs(tidy(v, n) - v) < near ? tidy(v, n) : tidy(v, 4));
    const flat = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    /** How much lower a layer lies than a surface it has the points of, null when it is another. @param {number[][]} points @param {number[][]} surface */
    function under(points, surface) { if (points.length !== surface.length) return null; const down = surface[0][2] - points[0][2]; return points.every((p, i) => flat(p, surface[i]) < NEAR && Math.abs(surface[i][2] - p[2] - down) < NEAR) ? down : null; }
    /** A road's width at a distance, null when its sides are not as wide, which the junction is not drawn for. @param {any} road */
    const widthOf = (road) => (road && Math.abs(road.left.w - road.right.w) < LEAST ? road.left.w * 2 : null);
    /**
     * The crossfalls a road may have been drawn with in the junction: by its line's events, the one it has where the lines meet, or as the road has it on each side along the way.
     * @param {(d: number) => any} road @param {any[]} events @param {number} at @returns {Array<{kind: 'events'|'level'|'road', fall: any}>}
     */
    function fallsOf(road, events, at) {
      const here = road(at); const even = Math.abs(here.left.fall - here.right.fall) < 1e-5; const side = (/** @type {any} */ r, /** @type {number} */ way) => (way < 0 ? r.right : r.left).fall;
      const said = junction.fallsOf(events, 0); const own = said && junction.fallsOf(events, side(here, said.sides.includes(1) ? -1 : 1));
      return [...(own ? [{ kind: /** @type {'events'} */ ('events'), fall: own.fall }] : []), { kind: 'level', fall: even ? here.left.fall : (/** @type {number} */ _d, /** @type {number} */ way) => side(here, way) }, { kind: 'road', fall: (/** @type {number} */ d, /** @type {number} */ way) => side(road(d), way) }];
    }
    /** The crossfall a road is to have, told the way it was. @param {'events'|'level'|'road'} kind @param {(d: number) => any} said @param {any[]} before @param {any[]} events @param {number} at */
    function fallNow(kind, said, before, events, at) { const all = fallsOf(said, events, at); return (/** @type {any} */ (all.find((x) => x.kind === (kind === 'events' || !junction.fallsOf(before, 0) ? 'events' : kind)) || all.find((x) => x.kind === (kind === 'events' ? 'level' : kind)))).fall; }

    /**
     * What a junction or a roundabout is drawn of. @param {any} main {line, at, width, fall} @param {any} side as main @param {any} ring {centre, inner, ring, fall, z} of a roundabout, null for a junction @param {any} island the traffic islands' measures
     * @param {any} [radius] @param {number[]} [outs] the ways the side road goes on
     */
    const givenOf = (main, side, ring, island, radius = 0, outs = [1, -1]) => (ring ? Object.assign({ lines: [main, side], radius, island }, ring) : { outs, island, main: main.line, side: side.line, at: { main: main.at, side: side.at }, mainWidth: main.width, sideWidth: side.width, mainFall: main.fall, sideFall: side.fall, radius });
    const drawn = (/** @type {any} */ given) => Object.assign(given.centre ? junction.roundaboutOf(given) : junction.junctionOf(given), { kind: given.centre ? 'roundabout' : 'junction' });
    /** The same, or null when it cannot be drawn so. @param {() => any} fn */
    const tried = (fn) => { try { return fn(); } catch (err) { if (err instanceof junction.Wrong) return null; throw err; } };
    /** Which way a road goes from the junction, by the line and the way along it. @param {any} arm @param {any[]} lines */
    const armKey = (arm, lines) => `${lines.findIndex((x) => x.line === arm.line)}:${arm.out}`;
    /** The radius of each corner, read from where the layers begin along the edge: [left, right] by the arm; null when a mouth has no layer there. @param {any[]} layers @param {any[]} sites data/junction's sitesOf @param {any[]} lines */
    function radiiOf(layers, sites, lines) {
      const out = new Map();
      for (const site of sites) {
        const round = site.angle !== undefined; let best = /** @type {number[]|null} */ (null);
        for (const l of layers) {
          const on = l.points.map((/** @type {number[]} */ p) => site.edge.near(p)).filter((/** @type {number[]} */ n) => Math.abs(n[1]) < NEAR).map((/** @type {number[]} */ n) => (round ? site.angle + Math.atan2(Math.sin(n[0] - site.angle), Math.cos(n[0] - site.angle)) : n[0])); if (on.length < 3) continue;
          const [lo, hi] = [Math.min(...on), Math.max(...on)]; if (round && !(lo < site.angle && hi > site.angle && hi - lo < Math.PI)) continue; if (!best || hi - lo > best[1] - best[0]) best = [lo, hi];
        }
        if (!best) return null; const [lo, hi] = best; const ends = round || site.way < 0 ? [hi, lo] : [lo, hi];
        const own = ends.map((m, k) => junction.radiusAt(site, k, m)); if (own.some((r) => r === null)) return null; out.set(armKey(site.arm, lines), own.map((r) => radiusSaid(/** @type {number} */ (r))));
      }
      return out;
    }
    /** A radius as it was given, when it is that near. @param {number} r */
    const radiusSaid = (r) => (Math.abs(tidy(r, 2) - r) < 0.004 ? tidy(r, 2) : tidy(r, 4));
    /** The radii by the mouth's number, for the mouths as they stand now. @param {Map<string, number[]>} radii @param {any[]} sites @param {any[]} lines */
    const cornersOf = (radii, sites, lines) => { const own = sites.map((x) => radii.get(armKey(x.arm, lines)) || [0, 0]); return (/** @type {number} */ i, /** @type {number} */ k) => own[i][k]; };

    /** What a mouth's traffic island is of: what fills it, and the stone on each side when it has any. @param {any} m @param {number} up @param {number} kerb @returns {Array<{surface: any, points: number[][], length: number|null}>} */
    const standsOf = (m, up, kerb) => { const got = junction.islandOf(m, up, kerb); const { points, triangles } = got.fill; return [{ surface: { points, triangles }, length: /** @type {number|null} */ (null) }].concat(got.kerbs).map((x) => Object.assign({ points: x.surface.points }, x)); };
    /** A mouth's surface so deep down, for layers whose sides go out `slope` metres for each metre down. @param {any} m @param {number} deep @param {number} slope @returns {{points: number[][], triangles: number[][]}|null} null when the junction is not drawn with such sides */
    const levelOf = (m, deep, slope) => (deep < 1e-4 ? m.surface : slope < 1e-3 ? junction.lowered(m.surface, deep) : m.below ? m.below(deep, slope) : null);
    /**
     * The measures the traffic islands may have been drawn by: `kerb` is the width of the stone round them. Where the road begins to go back to its own width is one of the rows across it, so there may be several to try.
     * @param {any[]} layers @param {any} side the line of a road that comes in @param {number} at where it meets the other @param {(p: number[]) => number} beyond how far beyond the edge that the road opens on a point lies @returns {any[]} [null] when there are no islands, none when they are of another shape
     */
    function islandsIn(layers, side, at, beyond) {
      const home = layers.map((l) => l.home).find((x) => x !== undefined); if (home === undefined) return [null]; const own = layers.filter((l) => l.home === home); const stone = (/** @type {any} */ l) => /KERB/i.test(l.cls); const fill = own.filter((l) => !stone(l)); if (fill.length !== 1 || ![1, 3].includes(own.length)) return [];
      const put = (/** @type {number[]} */ p) => { const n = drafts.nearest(side, p); return [n.at - at, n.left]; }; const all = own.flatMap((l) => l.points.map(put)); const out = Math.sign(all[0][0]); const us = all.map((p) => out * p[0]); const wide = (/** @type {number[][]} */ list) => Math.max(...list.map((p) => Math.abs(p[1]))); const tidied = (/** @type {number} */ v) => round(v, 2, 0.002);
      const r = tidied(2 * wide(all)) / 2; const [lo, hi] = [Math.min(...us), Math.max(...us)]; const p = junction.placeAt(side, at + out * (lo + r)); const gap = tidied(beyond([p.x, p.y]) - r); const kerb = own.length > 1 ? tidied(r - wide(fill[0].points.map(put))) : 0;
      const course = layers.find((l) => l.home === undefined && !stone(l) && l.triangles && out * put(l.points[l.points.length - 1])[0] > hi); if (!course) return []; const w = Math.max(...course.triangles[0]) - 1; if (w < 2 || course.points.length % w) return [];
      const rows = Array.from({ length: course.points.length / w }, (_v, i) => { const row = course.points.slice(i * w, (i + 1) * w).map(put); return { u: out * row[w >> 1][0], half: wide(row) }; }); const last = rows[rows.length - 1];
      return rows.filter((y, i) => y.u > hi - 0.012 && y.u < last.u - LEAST && rows.slice(i).every((z) => Math.abs(z.half - y.half - (last.half - y.half) * (z.u - y.u) / (last.u - y.u)) < NEAR)).map((y) => { const lane = tidied(y.half - r); return { width: 2 * r, length: tidied(hi - lo), gap, lane: Math.abs(lane - last.half) < NEAR ? null : lane, taper: tidied(last.u - y.u), kerb }; });
    }

    /**
     * What each layer of the file is in a junction drawn: a course under a mouth's surface or a kerb round one of its corners. @param {any[]} layers @param {any} got @param {number} [kerb] the width of the stone round the traffic islands
     * @returns {any[]} {layer, mouth, down, slope, under}, {layer, mouth, corner, width, up} or, of a traffic island, {layer, mouth, stands, kerb, up}; mouth -1 for what is neither; under: the depth and the slope of an underside whose sides are not plumb
     */
    const partsOf = (layers, got, kerb = 0) => layers.map((layer) => {
      /** How deep under the surface beside the mouth, going on out from the edge with its fall, a point lies, and how far its side has gone out there. */
      const placed = (/** @type {number[]} */ p, /** @type {any} */ m) => { const n = m.edge.near(p); const off = Math.max(0, n[1]); const fall = junction.fallOf(m.outwards, n[0], 0); const deep = m.edge.height(n[0]) - fall * off - p[2]; return { down: round(deep, 3, 0.0003), slope: off < LEAST ? 0 : round(off / (deep + fall * off), 2, 0.006) }; };
      for (let i = 0; i < got.mouths.length; i++) {
        const m = got.mouths[i];
        if (layer.home !== undefined) { const downs = m.island ? standsOf(m, 0, kerb).map((x) => under(layer.points, x.points)) : []; const stands = downs.findIndex((v) => v !== null && v < NEAR); if (stands < 0) continue; return { layer, mouth: i, stands, kerb, up: tidy(-Number(downs[stands]), 4) }; }
        const at = placed(layer.points[0], m); const level = at.down > -NEAR ? tried(() => levelOf(m, at.down, at.slope)) : null; const down = level ? under(layer.points, level.points) : null;
        if (down !== null && Math.abs(down) < NEAR) return Object.assign({ layer, mouth: i, under: layer.plumb === false ? placed(layer.under, m) : null }, at);
        for (const corner of [0, 1]) {
          const first = m.borders[corner][0]; const n = layer.points.length / 2; if (!Number.isInteger(n) || n < 2 || flat(layer.points[0], first) > NEAR) continue;
          const width = tidy(flat(layer.points[0], layer.points[n]), 4); const up = tidy(layer.points[0][2] - first[2], 4); const lift = under(layer.points, junction.kerbOf(m, corner, width, up).surface.points); if (lift !== null && Math.abs(lift) < NEAR) return { layer, mouth: i, corner, width, up };
        }
      }
      return { layer, mouth: -1 };
    });

    /**
     * A roundabout's ring as its circle and what lies along it say, null when they are of another kind. @param {any} circle the line, as lineAt's @param {number[]} centre where the roads meet
     * @returns {{centre: number[], inner: number, ring: number, fall: number, z: number, first: number}|null} first: the angle at which the circle begins
     */
    function ringOf(circle, centre) {
      const p = circle.was.at(0); const middle = circle.was.length / (2 * Math.PI); const turn = junction.placeAt(circle.was, circle.was.length / 2); const at = [p.x - Math.sin(p.heading) * middle, p.y + Math.cos(p.heading) * middle];
      if (flat(at, centre) > NEAR || Math.abs(flat([turn.x, turn.y], centre) - middle) > NEAR || p.z === null) return null; const road = circle.road(0); const width = widthOf(road); if (width === null || Math.abs(road.left.fall + road.right.fall) > 1e-5 || Math.abs(road.base) > LEAST) return null;
      const wide = round(width, 3, 0.0005); return { centre, ring: wide, inner: round(middle - wide / 2, 3, 0.0005), fall: round(road.right.fall, 5, 2e-6), z: tidy(p.z), first: p.heading - Math.PI / 2 };
    }
    /**
     * What lies along the circle and fills the island: a kerb between two mouths by the first of them, the filling by its radius and height. @param {any} read @param {any} got @param {any} circle @param {any} ring ringOf's
     * @returns {{between: any[], disc: any}|null} null for something else
     */
    function roundOf(read, got, circle, ring) {
      const between = []; const long = circle.was.length;
      const along = (/** @type {number} */ a) => junction.turn2(a - ring.first) * got.middle;
      for (const x of read.swept) {
        const own = circle.swept.find((/** @type {any} */ y) => String(y.id) === String(x.id)); if (!own) return null; const { sections } = own; const [from, to] = [sections[0].at, sections[sections.length - 1].at]; if (from < LEAST && long - to < 0.01) continue;
        const i = got.mouths.findIndex((/** @type {any} */ m, /** @type {number} */ k) => Math.abs(along(m.to) - from) < 0.02 && Math.abs(along(got.mouths[(k + 1) % got.mouths.length].from) - to) < 0.02); if (i < 0 || sections.some((/** @type {any} */ y) => y.points.some((/** @type {number[]} */ p, /** @type {number} */ k) => flat(p, sections[0].points[k]) > LEAST))) return null;
        between.push({ own, mouth: i, outline: sections[0].points.map((/** @type {number[]} */ p) => p.map((v, k) => tidy(v - own.off[k]))) });
      }
      const fills = read.layers.filter((/** @type {any} */ l) => l.centre); if (fills.length > 1) return null; if (!fills.length) return { between, disc: null }; const [layer] = fills; const radius = round(flat(layer.points[0], layer.points[1] || [0, 0]), 3, 0.0005); const up = tidy(layer.points[0][2] - ring.z, 4);
      const down = under(layer.points, junction.discOf(ring.centre, radius, ring.z + up, ring.first).points); return down !== null && Math.abs(down) < NEAR ? { between, disc: { layer, radius, up } } : null;
    }

    /**
     * The junction found in the file, with the measures it was drawn by. @param {{part?: any, marks: Array<{line: number, at: number}>, layers: any[], swept?: any[]}} read data/ifc-details' `crossing` @param {(id: number) => {was: any, road: (d: number) => any, before?: any[], swept?: any[]}|null} lineAt
     * @returns {{main: number, side: number, radius: number|number[][], radii: Map<string, number[]>, island: any, got: any, at: any, lines: any[], parts: any[], ring: any, circle: number, round: any}|{why: string}} radius: one for all the corners, or [left, right] for each mouth
     */
    function found(read, lineAt) {
      const layers = read.layers.filter((l) => !l.centre); if (read.marks.length !== 2 || !layers.length) return { why: 'junction' }; let why = 'junction'; const rounded = !!(read.part && read.part.round);
      const circles = Array.from(new Set((read.swept || []).map((x) => x.line))); const circle = rounded && circles.length === 1 ? lineAt(circles[0]) : null; if (rounded && !circle) return { why: 'junction.other' };
      for (const [a, b] of rounded ? [read.marks] : [read.marks, read.marks.slice().reverse()]) {
        const [x, y] = [lineAt(a.line), lineAt(b.line)]; if (!x || !y) continue; const p = x.was.at(Math.min(a.at, x.was.length)); const at = junction.crossing(x.was, y.was, [p.x, p.y]); if (!at || Math.abs(at.main - a.at) > 0.1) continue;
        const ring = circle ? ringOf(circle, at.at) : null; if (rounded && !ring) return { why: 'junction.other' };
        const lines = [{ line: x.was, at: at.main, width: 0, fall: /** @type {any} */ (0) }, { line: y.was, at: at.side, width: 0, fall: /** @type {any} */ (0) }]; const wide = [widthOf(x.road(at.main)), widthOf(y.road(at.side))]; if (!wide[0] || !wide[1]) { why = 'junction.uneven'; continue; } lines.forEach((l, i) => { l.width = /** @type {number} */ (wide[i]); });
        const falls = [fallsOf(x.road, x.before || [], at.main), fallsOf(y.road, y.before || [], at.side)];
        const beyond = (/** @type {number[]} */ q) => (ring ? flat(q, ring.centre) - ring.inner - ring.ring : Math.abs(drafts.nearest(x.was, q).left) - lines[0].width / 2);
        for (const island of (ring ? lines : lines.slice(1)).flatMap((l, i) => (i && layers.every((q) => q.home === undefined) ? [] : islandsIn(layers, l.line, l.at, beyond)))) {
          const sites = tried(() => junction.sitesOf(givenOf(lines[0], lines[1], ring, island))); const radii = sites && radiiOf(layers, sites, lines); if (!radii) continue; const radius = cornersOf(radii, sites, lines);
          // The plan of it does not hang on the crossfalls, so these are tried one after the other.
          for (const f of falls[0]) for (const g of falls[1]) {
            const own = [Object.assign({}, lines[0], { fall: f.fall }), Object.assign({}, lines[1], { fall: g.fall })]; const got = tried(() => drawn(givenOf(own[0], own[1], ring, island, radius))); if (!got) continue; const parts = partsOf(layers, got, island ? island.kerb : 0); if (parts.some((q) => q.mouth < 0)) { why = 'junction.other'; continue; }
            const held = ring ? roundOf(read, got, circle, ring) : null; if (ring && !held) return { why: 'junction.other' };
            const all = got.mouths.map((/** @type {any} */ _m, /** @type {number} */ i) => [radius(i, 0), radius(i, 1)]); const flatly = all.flat();
            return { main: a.line, side: b.line, radius: flatly.every((/** @type {number} */ r) => r === flatly[0]) ? flatly[0] : all, radii, island, got, at, lines: own.map((l, i) => Object.assign(l, { kind: (i ? g : f).kind })), parts, ring, circle: circles[0], round: held };
          }
        }
        if (layers.some((l) => l.home !== undefined)) why = 'junction.other';
      }
      return { why };
    }

    /**
     * The steps that draw a junction anew. @param {{part: {guid: string}, marks: Array<{line: number, at: number}>, layers: any[], swept?: any[]}} read @param {(id: number) => {ref: any, was: any, now: any, before?: any[], events?: any[], swept?: any[], road: (d: number) => any, said: (d: number) => any}|null} lineAt road: how the
     *   road was at a distance; said: how it is to be; before and events: the line's events then and now
     * @returns {{steps: any[], ends: Array<{line: number, from: number, to: number, was: {from: number, to: number}, side: number}>}|{why: string}} ends: the stretches of the lines the junction takes, for what is swept along them and stops there; side as data/junction-steps' stretchesOf
     */
    function redo(read, lineAt) {
      const old = found(read, lineAt); if ('why' in old) return old; const [x, y] = [lineAt(old.main), lineAt(old.side)]; if (!x || !y || !x.now || !y.now) return { why: 'junction' };
      const p = x.now.at(Math.min(old.at.main, x.now.length)); const at = junction.crossing(x.now, y.now, [p.x, p.y]); if (!at) return { why: 'junction.apart' }; const own = []; const outs = old.got.arms.filter((/** @type {any} */ q) => q.line === y.was).map((/** @type {any} */ q) => q.out);
      let got; let turned = (/** @type {any} */ _m) => /** @type {any} */ (null); let ring = /** @type {any} */ (null);
      try {
        for (const [q, d, l] of /** @type {Array<[any, number, any]>} */ ([[x, at.main, old.lines[0]], [y, at.side, old.lines[1]]])) { const width = widthOf(q.said(d)); if (!width) return { why: 'junction.uneven' }; own.push({ line: q.now, at: d, width, fall: fallNow(l.kind, q.said, q.before || [], q.events || [], d) }); }
        // A roundabout keeps its height over the roads that come in.
        const draft = old.ring ? Object.assign({}, old.ring, { centre: at.at, z: null }) : null; if (draft) ring = Object.assign(draft, { z: tidy(junction.roundSites(givenOf(own[0], own[1], draft, old.island)).mean + old.ring.z - old.got.mean, 3) });
        const sites = junction.sitesOf(givenOf(own[0], own[1], ring, old.island, 0, outs)); const keys = (/** @type {any[]} */ arms, /** @type {any[]} */ lines) => arms.map((q) => armKey(q, lines)); const now = keys(sites.map((q) => q.arm), own); const was = keys(old.got.arms, old.lines);
        if (now.length !== was.length || was.some((k) => !now.includes(k))) return { why: 'junction.arms' };
        got = drawn(givenOf(own[0], own[1], ring, old.island, cornersOf(old.radii, sites, own), outs)); const { mouths } = got; turned = (i) => mouths[now.indexOf(was[i])];
      } catch (err) { if (err instanceof junction.Wrong) return { why: 'junction.' + (err.key === 'few' ? 'arms' : err.key) }; throw err; }
      const steps = /** @type {any[]} */ ([]); const alike = (/** @type {number[][]} */ a, /** @type {number[][]} */ b) => a.length === b.length && a.every((q, i) => q.every((v, k) => Math.abs(v - b[i][k]) < LEAST));
      const lay = (/** @type {any} */ layer, /** @type {any} */ surface, /** @type {any} */ below, /** @type {number|null} */ length) => { if (!alike(surface.points, layer.points)) steps.push({ tool: 'edit_surface_layer', args: { id: layer.guid, surface: { points: surface.points, triangles: surface.triangles }, thickness: null, underside: below ? below.points : null, length: length === null ? null : tidy(length, 3) } }); };
      for (const part of old.parts) {
        const m = turned(part.mouth); const band = part.stands !== undefined ? standsOf(m, part.up, part.kerb)[part.stands] : part.corner === undefined ? null : junction.kerbOf(m, part.corner, part.width, part.up);
        lay(part.layer, band ? band.surface : levelOf(m, part.down, part.slope), part.under ? levelOf(m, part.under.down, part.under.slope) : null, band ? band.length : null);
      }
      if (ring) {
        // The circle begins in the middle of the mouth it began in, so that no kerb between two mouths goes over its start.
        const begins = old.got.mouths.findIndex((/** @type {any} */ m) => Math.abs(Math.sin((m.angle - old.ring.first) / 2)) < 1e-4); const first = begins < 0 ? old.ring.first + turned(0).angle - old.got.mouths[0].angle : turned(begins).angle; const line = /** @type {any} */ (lineAt(old.circle)); const here = line.was.at(0); const next = junction.circleOf(got, first);
        if (flat(next.start, [here.x, here.y]) > LEAST || Math.abs(next.start_height - here.z) > LEAST || Math.abs(Math.sin(next.direction * Math.PI / 180 - here.heading)) * got.middle > LEAST) steps.push({ tool: 'edit_alignment', args: Object.assign({ id: line.ref, name: null, description: null, horizontal: null, vertical: null, cant: null, rail_head_distance: null }, next) });
        const along = (/** @type {number} */ a) => tidy(junction.turn2(a - first) * got.middle, 3);
        for (const k of old.round.between) {
          const m = turned(k.mouth); const after = got.mouths[(got.mouths.indexOf(m) + 1) % got.mouths.length]; const [from, to] = [along(m.to), along(after.from)]; const { sections } = k.own; if (Math.abs(sections[0].at - from) < LEAST && Math.abs(sections[sections.length - 1].at - to) < LEAST) continue; if (to - from < 0.01) return { why: 'junction.room' };
          steps.push({ tool: 'edit_sections', args: { id: k.own.id, sections: [from, to].map((distance) => ({ distance, outline: k.outline })) } });
        }
        if (old.round.disc) { const { layer, radius, up } = old.round.disc; lay(layer, junction.discOf(got.centre, radius, got.z + up, first), null, null); }
      }
      const [d, e] = [at.main, at.side].map((v, i) => tidy(Math.max(0, Math.min([x, y][i].now.length, v)), 3)); const was = (/** @type {number} */ line) => /** @type {any} */ (read.marks.find((q) => q.line === line)).at;
      if (Math.abs(d - was(old.main)) > LEAST || Math.abs(e - was(old.side)) > LEAST) steps.push({ tool: 'mark_junction', args: { part: read.part.guid, lines: [{ alignment: x.ref, distance: d }, { alignment: y.ref, distance: e }] } });
      const taken = (/** @type {any} */ g, /** @type {any[]} */ lines) => writing.stretchesOf(g, { lines: lines.map((l, i) => Object.assign({ id: i ? old.side : old.main }, l)) }); const [before, after] = [taken(old.got, old.lines), taken(got, own)];
      return { steps, ends: after.map((/** @type {any} */ q, /** @type {number} */ i) => ({ line: q.x.id, from: tidy(q.from, 3), to: tidy(q.to, 3), was: { from: tidy(before[i].from, 3), to: tidy(before[i].to, 3) }, side: q.side })) };
    }
    /** What stands along a road's side and stops at a mouth, and how far off an end a swept part may be and still be at it. */
    const EDGE = /^IFC(KERB|RAILING|WALL)$/i; const AT = 0.02;
    /** How far from where the lines meet the roads are looked at for what is new, where they widen or lean otherwise (m). */ const FAR = [0, -10, 10, -25, 25, -50, 50];
    /** Why a junction stays, of redo's reasons and junctionOf's: those that say no more than that it does not fit are one. */
    const WHY = ['junction', 'junction.uneven', 'junction.other', 'junction.apart', 'junction.arms', 'junction.angle'];

    /**
     * Every junction along the lines, with the steps that draw it anew and are not taken already, and where what stops at it is to begin and end.
     * @param {any[]} reads data/ifc-details' `crossing`, one for each junction @param {(id: number) => {ref: any, was: any, now: any, before?: any[], events?: any[], turned: boolean, unsaid: boolean, road: (d: number) => any, said: (d: number) => any, swept: any[]}|null} lineAt
     * @param {any[]} ops the steps that wait
     * @returns {Array<{read: any, why: string, steps: any[], ends: Map<number, Map<string, {from?: number, to?: number}>>}>} why: the reason it stays, '' when it does not or nothing has moved; ends: by the line's id and the element's
     */
    function plans(reads, lineAt, ops) {
      const last = (/** @type {string} */ tool, /** @type {any[]} */ ids, /** @type {string} */ key) => ops.filter((op) => op.tool === tool && ids.map(String).includes(String(op[key]))).pop(); const gone = new Set(ops.filter((op) => op.tool === 'delete_elements').flatMap((op) => op.ids.map(String)));
      return reads.map((read) => {
        const out = { read, why: '', steps: /** @type {any[]} */ ([]), ends: /** @type {Map<number, Map<string, any>>} */ (new Map()) }; const no = (/** @type {string} */ why) => Object.assign(out, { why });
        const on = read.marks.map((/** @type {any} */ m) => { const x = lineAt(m.line); return x ? { x, road: x.road(m.at), said: x.said(m.at) } : null; }); if (!on.length || on.some((/** @type {any} */ y) => !y || !y.road || !y.said || y.x.unsaid)) return no('junction');
        const alike = (/** @type {any} */ a, /** @type {any} */ b) => ['left', 'right'].every((k) => Math.abs(a[k].w - b[k].w) < LEAST && Math.abs(a[k].fall - b[k].fall) < 1e-5); if (on.every((/** @type {any} */ y, /** @type {number} */ i) => !y.x.turned && FAR.every((d) => { const at = Math.max(0, read.marks[i].at + d); return alike(y.x.road(at), y.x.said(at)); }))) return out;
        if (read.others) return no('junction.other'); const got = redo(read, lineAt); if ('why' in got) return no(WHY.includes(got.why) ? got.why : 'junction.room');
        const ids = new Map(read.layers.map((/** @type {any} */ x) => [x.guid, x.id]));
        out.steps = got.steps.filter((s) => {
          if (s.tool === 'mark_junction') { const had = last(s.tool, [read.part.guid, read.part.id], 'part'); return !had || !s.args.lines.every((/** @type {any} */ x, /** @type {number} */ i) => had.lines[i] && String(had.lines[i].alignment) === String(x.alignment) && Math.abs(had.lines[i].distance - x.distance) < LEAST); }
          const own = [s.args.id, ids.get(s.args.id)]; if (own.some((id) => gone.has(String(id)))) return false; const had = last(s.tool, own, 'id');
          if (s.tool === 'edit_alignment') return !had || !had.start || had.start.some((/** @type {number} */ v, /** @type {number} */ i) => Math.abs(v - s.args.start[i]) > LEAST) || Math.abs(had.direction - s.args.direction) > 1e-4 || Math.abs(had.start_height - s.args.start_height) > LEAST;
          if (s.tool === 'edit_sections') return !had || [0, 1].some((i) => Math.abs(had.sections[i ? had.sections.length - 1 : 0].distance - s.args.sections[i].distance) > LEAST);
          const [a, b] = [had && had.surface ? had.surface.points : [], s.args.surface.points];
          return a.length !== b.length || !b.every((/** @type {number[]} */ p, /** @type {number} */ i) => p.every((v, k) => Math.abs(v - a[i][k]) < LEAST));
        });
        for (const e of got.ends) {
          const moved = { from: Math.abs(e.to - e.was.to) > LEAST, to: Math.abs(e.from - e.was.from) > LEAST }; const x = lineAt(e.line); if (!x) continue; const own = out.ends.get(e.line) || new Map(); out.ends.set(e.line, own);
          for (const y of x.swept) {
            const xs = y.sections[0].points.map((/** @type {number[]} */ p) => p[0]); if (e.side && !(EDGE.test(y.cls) && Math.sign(Math.min(...xs) + Math.max(...xs)) === e.side)) continue; const [from, to] = [y.sections[0].at, y.sections[y.sections.length - 1].at];
            // What ends where the junction began goes to where it begins now, and what began where it ended the same.
            if (moved.to && Math.abs(to - e.was.from) < AT) own.set(String(y.id), Object.assign({}, own.get(String(y.id)), { to: e.from })); if (moved.from && Math.abs(from - e.was.to) < AT) own.set(String(y.id), Object.assign({}, own.get(String(y.id)), { from: e.to }));
          }
        }
        return out;
      });
    }
    return { found, redo, partsOf, plans };
  });
})();

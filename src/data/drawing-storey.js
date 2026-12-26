// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a plan says of its storey besides the parts (P-2997): the openings in its floor, by the words in them (open below, opening in the
 * floor) and by a crossed rectangle; the levels written in its rooms, and with them the rooms whose floor lies higher or lower than the
 * storey's own; ramps; railings; and on a roof the terrace and the parapet round it. `read` takes the drawing's lines and texts with what
 * data/drawing-parts has found; `apply` puts what follows on the finds: a wall reaches down to the lowest floor beside it, a door stands on
 * the higher one, a short stair rises from one floor to the other. Nothing is filled in: what only one sign tells of says so in `why`.
 * Pure; metres in the storey's plane.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/drawing-storey', ['data/drawing-parts', 'data/feet-inches'], (parts, feet) => {
    /** Words for a floor that is not there, for one missing above, for what a crossed rectangle can be besides, and for ramps, railings and places in the open. */
    const DOWN = /öppet\s+ned|öppen\s+ned|(?:hål|öppning|håltagning|urtag)\s+i\s+(?:tak)?bjälklag|bjälklags(?:öppning|hål)|open\s+(?:to\s+)?below|floor\s+opening|opening\s+in\s+(?:floor|slab)|(?<!\p{L})void(?!\p{L})|luftraum|decken(?:öffnung|durchbruch)|(?:åpen|åpent|åbent|åben)\s+ned|dekkeåpning|dækhul|avoin\s+alas/iu;
    const UP = /öppet\s+upp|öppen\s+upp|open\s+(?:to\s+)?above|luftraum\s+(?:darüber|oben)|(?:åpent|åbent)\s+opp?|avoin\s+ylös/iu; const SHAFT = /schakt|shaft|schacht|sjakt|skakt|kuilu/iu; const LIFT = /(?<!\p{L})(?:hiss|elevator|lift|aufzug|heis|hissi)(?!\p{L})/iu;
    const RAMP = /(?<!\p{L})(?:ramp|rampe|ramppi)(?!\p{L})/iu; const SLOPE = /1\s?:\s?(\d{1,2}(?:[.,]\d)?)|(\d{1,2}(?:[.,]\d)?)\s?%/; const FALLS = /(?<!\p{L})(?:ned|down|ab|dn|alas)(?!\p{L})/iu;
    const RAIL = /räcke|railing|guard ?rail|balustrad|geländer|rekkverk|gelænder|kaide/iu; const TALL = /h\s*[=:]?\s*(\d{3,4})(?!\d)|h\s*[=:]?\s*(\d[.,]\d{1,2})\s*m?/i;
    const OUT = /terrass|terrace|balkong|balcony|altan|takträdgård|roof ?garden|dachterrasse|terrasse|loftsgang/iu; const CROWN = /krön|sarg|bröstning|parapet|attika|brystning|gesims/iu; const OTHER = /(?<!\p{L})(?:uk|u\.k\.|underkant|undertak|tak|nock|soffit|ceiling|decke)(?!\p{L})/iu;
    const LEVEL = /(?:^|[\s(:=])(±|[+]|[-−–](?=\s?\d))\s?(\d{1,3}(?:[.,]\d{2,3})|0(?:[.,]0+)?)(?=$|[\s)m])/;
    /** How near two heights are one, the most a floor within a storey lies from the storey's own, the least side and area of an opening, and the lines looked at at most. */
    const SAME = 0.02; const MOST_OFF = 2; const LEAST = 0.35; const AREA = 0.2; const MOST = 20000;
    const mm = (v) => Math.round(v * 1000) / 1000 + 0; const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]); const { inside } = parts;
    const areaOf = (r) => parts.areaOf(r); const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const boxOf = (r) => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of r) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } return b; };
    const centreOf = (r) => { const b = boxOf(r); return [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; };
    /** How far a point is from a line of points. */
    const off = (p, pts) => { let best = Infinity; for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]]; const l = dist(a, b) || 1; const k = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (l * l))); best = Math.min(best, Math.hypot(p[0] - a[0] - k * (b[0] - a[0]), p[1] - a[1] - k * (b[1] - a[1]))); } return best; };
    const left = (r) => { let a = 0; for (let i = 0; i < r.length; i++) { const [p, q] = [r[i], r[(i + 1) % r.length]]; a += p[0] * q[1] - q[0] * p[1]; } return a < 0 ? r.slice().reverse() : r; };
    const metres = (a, b) => Number(String(a !== undefined ? a : b).replace(',', '.')) / (a !== undefined ? 1000 : 1);

    /**
     * @param {any} source the drawing (data/underlay-drawing) @param {{origin: number[], factor: number, angle: number, swapped?: boolean}} place as data/drawing-parts `recognise` takes it
     * @param {any} finds what `recognise` found there @param {{level?: number|null, area?: number[]|null}} [o] level: the storey's own height; area: the part of the drawing read, in its own units
     */
    function read(source, place, finds, o = {}) {
      const [c, s] = [Math.cos(place.angle), Math.sin(place.angle)]; const to = (q) => { const p = place.swapped ? [q[1], q[0]] : q; return [place.origin[0] + place.factor * (c * p[0] - s * p[1]), place.origin[1] + place.factor * (s * p[0] + c * p[1])]; };
      const within = (p) => !o.area || (!(o.area.length > 4 && p[0] >= o.area[4] && p[0] <= o.area[6] && p[1] >= o.area[5] && p[1] <= o.area[7]) && p[0] >= o.area[0] && p[0] <= o.area[2] && p[1] >= o.area[1] && p[1] <= o.area[3]); const texts = []; const closed = []; const segs = [];
      for (const x of source.items) {
        if (x.kind === 'text') { if (x.text && x.text.length <= 200) { const p = to(x.c); if (within(x.c)) texts.push({ text: String(x.text).replace(/\s+/g, ' ').trim(), c: p, h: x.h * place.factor }); } continue; }
        if (x.kind !== 'path' || (x.curves && x.curves.length)) continue; if (!within(x.pts[0])) continue; const pts = x.pts.map(to);
        if (x.closed && pts.length >= 3 && pts.length <= 60 && areaOf(pts) >= AREA) closed.push(left(pts));
        const all = x.closed ? pts.concat([pts[0]]) : pts; for (let i = 0; i + 1 < all.length; i++) if (dist(all[i], all[i + 1]) >= 0.3 && segs.length < MOST * 5) segs.push([all[i], all[i + 1]]);
      }
      const rooms = finds.spaces; const roomAt = (p) => rooms.find((x) => inside(x.ring, p)) || null; const out = { marks: /** @type {any[]} */ ([]), voids: /** @type {any[]} */ ([]), above: /** @type {any[]} */ ([]), ramps: /** @type {any[]} */ ([]), rails: /** @type {any[]} */ ([]), crown: /** @type {number|null} */ (null), loose: /** @type {string[]} */ ([]), zero: 0, zeroSure: true };

      // ---- what has a cross: two lines of one length with one middle, whose ends are a rectangle's corners
      const crosses = []; const by = new Map(); const key = (p) => Math.round(p[0] / 0.05) + ',' + Math.round(p[1] / 0.05); const slanted = segs.filter((x) => dist(x[0], x[1]) >= LEAST * Math.SQRT2).slice(0, MOST);
      for (const x of slanted) { const m = mid(x[0], x[1]); for (const [i, j] of [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) for (const y of by.get((Math.round(m[0] / 0.05) + i) + ',' + (Math.round(m[1] / 0.05) + j)) || []) {
        const [a, b] = [dist(x[0], x[1]), dist(y[0], y[1])]; if (dist(m, mid(y[0], y[1])) > 0.02 || Math.abs(a - b) > 0.01 * a + 0.005) continue; const ring = left([x[0], y[0], x[1], y[1]]); const sides = ring.map((p, k) => dist(p, ring[(k + 1) % 4]));
        if (Math.min(...sides) < LEAST || areaOf(ring) < AREA || crosses.some((q) => dist(q[0], ring[0]) < 0.05 && Math.abs(areaOf(q) - areaOf(ring)) < 0.02)) continue; crosses.push(ring);
      } by.set(key(m), (by.get(key(m)) || []).concat([x])); }
      const parted = (r) => finds.columns.some((x) => inside(r, x.at)) || finds.openings.some((x) => x.at && inside(r, x.at));
      const near = (ring, re, by1 = 0.8) => texts.filter((x) => re.test(x.text) && (inside(ring, x.c) || off(x.c, ring.concat([ring[0]])) < by1)); const words = (list) => Array.from(new Set(list.map((x) => x.text))).join('; ').slice(0, 120);
      const put = (ring, signs, why, said) => { const has = out.voids.find((x) => Math.abs(x.area - areaOf(ring)) < 0.1 * x.area && dist(centreOf(x.ring), centreOf(ring)) < 0.2); if (has) { for (const y of signs) if (!has.signs.includes(y)) has.signs.push(y); if (has.signs.includes('words')) has.why = has.why.filter((w) => w !== 'crossonly'); has.said = has.said || said; return; } out.voids.push({ id: '', kind: 'hole', ring: ring.map((p) => [mm(p[0]), mm(p[1])]), area: areaOf(ring), signs, why, said, gap: 0, sure: false, exists: false }); };
      const told = new Set(); for (const ring of crosses.sort((a, b) => areaOf(a) - areaOf(b))) {
        const down = near(ring, DOWN); const shaft = near(ring, SHAFT); const lift = near(ring, LIFT, 0.3); if (!down.length && !shaft.length && (parted(ring) || near(ring, UP, 0.3).length)) continue;
        for (const x of down) told.add(x); put(ring, ['cross'].concat(down.length || shaft.length ? ['words'] : []), down.length || shaft.length ? [] : lift.length ? ['lift'] : ['crossonly'], words(down.concat(shaft, down.length || shaft.length ? [] : lift)));
      }
      // ---- the words without a cross: the smallest outline round them, drawn as one or of loose lines, else the whole room
      const wide = 0.9 * Math.max(0, ...rooms.map((x) => x.area)); let loops = /** @type {number[][][]|null} */ (null);
      for (const [re, list] of /** @type {Array<[RegExp, any[]]>} */ ([[DOWN, out.voids], [UP, out.above]])) for (const x of texts.filter((y) => re.test(y.text) && !told.has(y))) {
        const round = (all) => all.filter((r) => areaOf(r) >= AREA && inside(r, x.c)).sort((a, b) => areaOf(a) - areaOf(b))[0]; const room = roomAt(x.c); let ring = round(closed);
        if (!ring || (room && areaOf(ring) > Math.max(wide, room.area))) { if (!loops) { try { loops = segs.length > MOST ? [] : parts.areas(segs.filter((y) => dist(y[0], y[1]) >= 0.4), 0.05).inner.map((y) => y.ring); } catch (_err) { loops = []; } } ring = round(loops); }
        if (ring && room && areaOf(ring) > 0.97 * room.area) ring = undefined;
        if (!ring && !room) { out.loose.push(x.text); continue; }
        if (list === out.above) { list.push({ ring: ring || room.ring, said: x.text }); continue; }
        put(ring || room.ring, ['words'], ring ? [] : ['wholeroom'], x.text); if (!ring) out.voids[out.voids.length - 1].room = room.id;
      }

      // ---- the levels written in the plan
      for (const x of texts) { const inches = feet.mark(x.text); if (inches && !inches.signed) continue; const hit = inches ? null : LEVEL.exec(x.text); if (!hit && !inches) continue; const z = inches ? inches.z : (/[-−–]/.test(hit[1]) ? -1 : 1) * Number(hit[2].replace(',', '.')); if (CROWN.test(x.text)) { out.crown = z; continue; } if (OTHER.test(x.text)) continue; const room = roomAt(x.c); out.marks.push({ z, text: x.text, at: x.c, room: room ? room.id : null }); }
      const level = Number(o.level) || 0; if (out.marks.length) {
        // They count from the building's zero, from the storey's own floor, or from another zero: then what most rooms have is the storey's.
        const count = new Map(); for (const x of out.marks) { const k = x.z; const a = x.room ? rooms.find((y) => y.id === x.room).area : 0; count.set(k, (count.get(k) || 0) + 1 + a / 1e6); } const most = Array.from(count).sort((a, b) => b[1] - a[1])[0][0];
        if (!out.marks.some((x) => Math.abs(x.z - level) <= SAME)) { out.zero = out.marks.some((x) => x.z === 0) ? 0 : most; out.zeroSure = out.zero === 0; } else out.zero = level;
        for (const x of out.marks) x.dz = mm(x.z - out.zero);
      }

      // ---- ramps: an outline with the word in it
      for (const x of texts.filter((y) => RAMP.test(y.text))) {
        const ring = closed.filter((r) => inside(r, x.c) && r.length === 4 && areaOf(r) < 200).sort((a, b) => areaOf(a) - areaOf(b))[0]; if (!ring) { out.loose.push(x.text); continue; } if (out.ramps.some((y) => dist(centreOf(y.ring), centreOf(ring)) < 0.1)) continue;
        const [e, f] = [dist(ring[0], ring[1]), dist(ring[1], ring[2])]; let ends = e >= f ? [mid(ring[1], ring[2]), mid(ring[3], ring[0])] : [mid(ring[0], ring[1]), mid(ring[2], ring[3])]; const length = Math.max(e, f); const slope = SLOPE.exec(x.text) || SLOPE.exec(words(near(ring, SLOPE, 0.4))) || [];
        // The arrow: short lines that meet in one end of the walking line.
        const tips = ends.map((p) => segs.filter((y) => [y[0], y[1]].some((q) => dist(q, p) < 0.1) && dist(y[0], y[1]) < 0.6 && Math.abs(((y[1][0] - y[0][0]) * (ends[1][0] - ends[0][0]) + (y[1][1] - y[0][1]) * (ends[1][1] - ends[0][1])) / (dist(y[0], y[1]) * length)) > 0.4).length);
        let way = tips[1] >= 2 && tips[0] < 2 ? 1 : tips[0] >= 2 && tips[1] < 2 ? -1 : 0; const down = FALLS.test(x.text); if (way && down) way = -way; if (way < 0) ends = ends.reverse();
        out.ramps.push({ id: 'p' + (out.ramps.length + 1), kind: 'ramp', ring, line: ends, length: mm(length), width: mm(Math.min(e, f)), slope: slope[1] ? 1 / Number(slope[1].replace(',', '.')) : slope[2] ? Number(slope[2].replace(',', '.')) / 100 : null, said: x.text, way: !!way, why: [], sure: false, exists: false });
      }

      // ---- railings: the outline round an opening, else the nearest line
      for (const x of texts.filter((y) => RAIL.test(y.text))) {
        const tall = TALL.exec(x.text); const height = tall ? metres(tall[1], tall[2]) : null; const hole = out.voids.filter((v) => off(x.c, v.ring.concat([v.ring[0]])) < 1.2).sort((a, b) => b.area - a.area)[0]; let path = /** @type {number[][]|null} */ (null);
        if (hole) { const b = boxOf(hole.ring); const round = closed.concat([hole.ring]).filter((r) => { const q = boxOf(r); return [q[0] - b[0], q[1] - b[1]].every((v) => v <= 0.01 && v > -0.6) && [q[2] - b[2], q[3] - b[3]].every((v) => v >= -0.01 && v < 0.6); }).sort((a, b1) => areaOf(b1) - areaOf(a))[0]; path = round.concat([round[0]]); } else {
          const wall = (y) => finds.walls.some((w) => off(mid(y[0], y[1]), [w.start, w.end]) < w.t / 2 + 0.03); const y = segs.filter((q) => dist(q[0], q[1]) >= 1 && off(x.c, q) < 1 && !wall(q)).sort((a, b) => off(x.c, a) - off(x.c, b))[0]; if (y) path = y;
        }
        if (!path) { out.loose.push(x.text); continue; } const line = path.map((p) => [mm(p[0]), mm(p[1])]); if (out.rails.some((y) => dist(y.line[0], line[0]) < 0.05 && y.line.length === line.length)) continue;
        const l = line.slice(1).reduce((n, p, i) => n + dist(p, line[i]), 0); const why = [].concat(height === null ? ['railheight'] : [], hole ? [] : ['railline']); out.rails.push({ id: 'l' + (out.rails.length + 1), kind: 'railing', line, height: height === null ? 1.1 : height, length: mm(l), said: x.text, why, sure: !why.length, exists: false });
      }
      out.voids.sort((a, b) => b.area - a.area).forEach((x, i) => { x.id = 'v' + (i + 1); x.sure = !x.why.length; }); return out;
    }

    /**
     * What follows for the parts found: put on the finds. @param {any} finds @param {ReturnType<typeof read>} got
     * @param {{roof?: boolean, crown?: number|null, level?: number, heights?: number[]|null}} [o] roof: the storey is the roof; crown: how high its parapet reaches above it, by a section; heights: the levels the sections mark
     */
    function apply(finds, got, o = {}) {
      const add = (x, w) => { x.why = x.why || []; if (!x.why.includes(w)) x.why.push(w); x.sure = false; }; const rooms = finds.spaces; const level = new Map();
      for (const r of rooms) {
        const own = Array.from(new Set(got.marks.filter((x) => x.room === r.id).map((x) => x.dz))); if (OUT.test(r.name)) r.outdoor = true; const hole = got.voids.filter((v) => v.room === r.id)[0]; if (hole) { r.off = true; add(r, 'isvoid'); continue; }
        const holes = got.voids.filter((v) => v.sure && inside(r.ring, centreOf(v.ring))); if (holes.length) r.holes = mm(holes.reduce((n, v) => n + v.area, 0));
        if (own.length > 1 && Math.max(...own) - Math.min(...own) > SAME) { r.levels = own; add(r, 'levels'); continue; }
        if (!own.length) { if (got.marks.length) r.unlevelled = true; continue; } if (Math.abs(own[0]) > MOST_OFF) { add(r, 'levelfar'); continue; }
        if (Math.abs(own[0]) <= SAME) continue; r.level = own[0]; level.set(r.id, own[0]); r.levelSeen = o.heights ? o.heights.some((z) => Math.abs(z - (o.level || 0) - own[0]) <= SAME) : null; if (!got.zeroSure) add(r, 'zero'); if (r.levelSeen === false) add(r, 'levelunseen');
      }
      const at = (p) => { const r = rooms.find((x) => inside(x.ring, p)); return r ? { r, z: level.get(r.id) || 0 } : null; };
      const beside = (a, b, t, k) => { const l = dist(a, b) || 1; const n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; const p = [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])]; return [1, -1].map((d) => at([p[0] + d * n[0] * (t / 2 + 0.12), p[1] + d * n[1] * (t / 2 + 0.12)])); };
      const some = level.size > 0 || !!o.roof;
      for (const w of some ? finds.walls : []) {
        const seen = [0.08, 0.25, 0.42, 0.58, 0.75, 0.92].flatMap((k) => beside(w.start, w.end, w.t, k)).filter(Boolean); w.indoor = seen.some((x) => !x.r.outdoor); if (!seen.length || w.exists) continue; const low = Math.min(...seen.map((x) => x.z)); if (low) w.base = mm(low);
        if (o.roof && w.indoor && [0.08, 0.25, 0.42, 0.58, 0.75, 0.92].some((k) => { const two = beside(w.start, w.end, w.t, k).filter(Boolean); return two.length > 0 && two.every((x) => x.r.outdoor); })) add(w, 'partparapet');
        // On a roof a wall with no room under cover beside it is the parapet.
        if (o.roof && seen.every((x) => x.r.outdoor)) { w.parapet = true; const crown = got.crown !== null ? mm(got.crown - got.zero) : o.crown || null; if (crown && crown > 0.1 && crown < 3) w.height = crown; else add(w, 'parapet'); }
      }
      for (const x of level.size ? finds.openings : []) {
        if (x.exists || !x.pts) continue; const two = beside(x.pts[0], x.pts[1], x.t || 0.2, 0.5).filter(Boolean); if (!two.length) continue; const z = two.map((y) => y.z); const high = Math.max(...z); if (high) x.level = high;
        if (z.length > 1 && high - Math.min(...z) > SAME && x.kind !== 'window') { x.between = mm(high - Math.min(...z)); x.lower = Math.min(...z); }
      }
      for (const x of level.size ? finds.columns : []) { const y = x.at && at(x.at); if (y && y.z) x.base = y.z; }
      // A stair or a ramp from one floor to another of the same storey.
      const joined = new Set(); const reach = (p, q) => { const l = dist(p, q) || 1; const out1 = []; for (const d of [0.1, 0.4, 0.8]) { const y = at([p[0] + (p[0] - q[0]) / l * d, p[1] + (p[1] - q[1]) / l * d]); if (y) out1.push(y); } return out1[out1.length - 1] || null; };
      for (const x of finds.stairs.concat(got.ramps)) {
        const ends = x.line; if (!ends || x.exists) continue; const [a, b] = [reach(ends[0], ends[1]), reach(ends[ends.length - 1], ends[ends.length - 2])]; const rise = a && b ? mm(b.z - a.z) : 0;
        if (Math.abs(rise) > SAME) {
          for (const y of finds.openings) if (y.between && y.pts && ends.some((p) => off(p, y.pts) < 1)) joined.add(y.id);
          if (x.kind === 'ramp') { if (rise < 0) { x.line = ends.slice().reverse(); } x.rise = Math.abs(rise); x.z = Math.min(a.z, b.z); if (x.way && rise < 0) add(x, 'rampway'); if (x.slope && Math.abs(x.rise / x.length - x.slope) > 0.15 * x.slope) add(x, 'rampslope'); } else if (rise > 0 && rise / x.n <= 0.21 && rise / x.n >= 0.1) { x.rise = rise; x.z = a.z; x.why = x.why.filter((w) => !['few', 'riser', 'count'].includes(w)); x.off = !!x.unmade; x.sure = !x.why.length; } else if (rise < 0 && -rise / x.n <= 0.21 && -rise / x.n >= 0.1) { add(x, 'stairway'); x.turned = { rise: -rise, z: b.z }; }
        } else if (x.kind === 'ramp') { if (x.slope) { x.rise = mm(x.slope * x.length); x.z = 0; add(x, 'rampends'); } else { x.off = true; add(x, 'ramprise'); } if (!x.way) add(x, 'noway'); }
        x.sure = !x.why.length;
      }
      // What goes down from the storey's floor needs an opening in it.
      for (const x of finds.stairs.concat(got.ramps)) if (x.rise && !x.off) for (const ring of x.rings || [x.ring]) { const on = at(centreOf(ring)); if ((on ? on.z : 0) > x.z + SAME) got.voids.push({ id: 'v' + (got.voids.length + 1), kind: 'hole', ring: left(ring).map((p) => [mm(p[0]), mm(p[1])]), area: areaOf(ring), signs: [x.kind], why: x.sure ? [] : ['unsureway'], said: x.said || '', gap: 0, sure: x.sure, exists: false }); }
      for (const x of finds.openings) if (x.between && !joined.has(x.id)) add(x, 'leveldoor');
      finds.holes = finds.holes.concat(got.voids); finds.ramps = got.ramps; finds.rails = got.rails; return finds;
    }

    /** A stair a person has said something of (data/drawing-stairs' `chosen`) keeps the floors it goes between. @param {any} was @param {any} now @returns {any} now */
    function carry(was, now) {
      if (!was.rise && !was.turned) return now; const flipped = dist(was.line[0], now.line[0]) > 0.01; const own = was.rise ? { rise: was.rise, z: was.z } : null; const goes = flipped ? was.turned : own; now.turned = (flipped ? own : was.turned) || null; delete now.rise; delete now.z;
      if (goes) { Object.assign(now, goes); now.why = now.why.filter((/** @type {string} */ w) => !['few', 'riser', 'count', 'stairway'].includes(w)); now.off = !!now.unmade; now.sure = !now.why.length; } return now;
    }

    /**
     * The openings against the sections: a gap in the floor where one lies makes it sure, and a gap no opening explains is told of. @param {any[]} voids @param {any[]} seen data/drawing-set `gather`'s
     * @param {string} storey @param {any[]} axes the model's grid in the storey's plane @returns {Array<{from: any, storey: string, gap: number[], along: number[]}>} the gaps the plan has nothing for
     */
    function confirm(voids, seen, storey, axes) {
      const facing = D.require('data/drawing-heights').facing; const lost = []; const plain = (v) => String(v).trim().toLowerCase();
      for (const { read: page, from } of seen) {
        const floor = page.floors.find((x) => plain(x.storey) === plain(storey)); const look = floor && facing(page.grid, axes); if (!look) continue;
        for (const g of floor.gaps || []) {
          const [lo, hi] = [g[0] + look.at, g[1] + look.at]; const hit = voids.filter((v) => { const q = v.ring.map((p) => p[0] * look.r[0] + p[1] * look.r[1]); return Math.abs(Math.min(...q) - lo) < 0.15 && Math.abs(Math.max(...q) - hi) < 0.15; });
          for (const v of hit) { if (!v.signs.includes('section')) v.signs.push('section'); v.from = from; v.why = (v.why || []).filter((w) => w !== 'crossonly'); } if (!hit.length) lost.push({ from, storey, gap: g, along: [mm(lo), mm(hi)] });
        }
      }
      if (seen.some((x) => x.read.kind === 'section')) for (const v of voids) if (!v.signs.some((/** @type {string} */ y) => ['section', 'ramp', 'stair'].includes(y)) && v.signs.length < 2 && !v.why.includes('unsectioned')) v.why.push('unsectioned');
      for (const v of voids) v.sure = !v.why.length; return lost;
    }

    /**
     * A storey's floor in parts: its outline cut along the walls between rooms whose floors lie at different heights. @param {number[][]} ring the floor's outline @param {Array<{ring: number[][], level: number}>} rooms those that lie higher or lower @param {any[]} walls {start, end, t}
     * @returns {Array<{ring: number[][], level: number}>|null} null when the walls do not part them
     */
    function floors(ring, rooms, walls) {
      if (!rooms.length) return [{ ring, level: 0 }]; const edges = ring.map((p, i) => [p, ring[(i + 1) % ring.length]]); const cuts = [];
      const levelAt = (p) => { const r = rooms.find((x) => inside(x.ring, p)); return r ? r.level : inside(ring, p) ? 0 : null; };
      for (const w of walls) {
        const l = dist(w.start, w.end); if (l < 0.2) continue; const u = [(w.end[0] - w.start[0]) / l, (w.end[1] - w.start[1]) / l]; const on = [];
        for (let k = 0.05; k < l; k += 0.1) { const p = [w.start[0] + u[0] * k, w.start[1] + u[1] * k]; const [a, b] = [1, -1].map((d) => levelAt([p[0] - d * u[1] * (w.t / 2 + 0.12), p[1] + d * u[0] * (w.t / 2 + 0.12)])); on.push(a !== null && b !== null && Math.abs(a - b) > SAME); }
        const first = on.indexOf(true); if (first < 0) continue; const last = on.lastIndexOf(true); const [a, b] = [Math.max(0, first * 0.1 - 0.4), Math.min(l, last * 0.1 + 0.5)];
        cuts.push([[w.start[0] + u[0] * (first < 5 ? -0.6 : a), w.start[1] + u[1] * (first < 5 ? -0.6 : a)], [w.start[0] + u[0] * (last > on.length - 6 ? l + 0.6 : b), w.start[1] + u[1] * (last > on.length - 6 ? l + 0.6 : b)]]);
      }
      if (!cuts.length) return null; let faces; try { faces = parts.areas(edges.concat(cuts), 0.02).inner.map((x) => x.ring); } catch (_err) { return null; }
      const list = faces.filter((r) => areaOf(r) > 0.05).map((r) => { const c = rooms.map((x) => ({ x, p: x.at || centreOf(x.ring) })).filter((y) => inside(r, y.p)); return { ring: left(r.map((p) => [mm(p[0]), mm(p[1])])), level: c.length ? c[0].x.level : 0, mixed: new Set(c.map((y) => y.x.level)).size > 1 }; });
      if (list.some((x) => x.mixed) || rooms.some((x) => !list.some((y) => y.level === x.level && inside(y.ring, x.at || centreOf(x.ring)))) || Math.abs(list.reduce((n, x) => n + areaOf(x.ring), 0) - areaOf(ring)) > 0.01 * areaOf(ring)) return null; return list.map(({ ring: r, level }) => ({ ring: r, level }));
    }
    return { read, apply, confirm, carry, floors, OUT };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What is read of a road or a railway in a model (P-1935), one way for every card: its lines (IfcAlignment), where objects stand along
 * them, its parts with their design speed, and the ground.
 *
 * An object's line is the one the file relates it, or a whole it is part of, to (IfcRelPositions, from the alignment or from a station of its), else the nearest;
 * `by` says which. It is measured from its placement in the file where that lies in its shape (`at` is `origin`), else from the middle of the
 * shape (`middle`), since many files place everything in the model's origin. One longer than LONG along the line is a stretch: it has
 * the distances `from` and `to` and how far it reaches to the sides, and its place is the middle of them. Nothing is written.
 * Metres; distance, station and side measure as data/line-place has them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/road-reading', ['data/alignment', 'data/line-place', 'data/ifc-step', 'data/road-masses', 'data/datasets', 'data/model', 'viz/model-draw'], (alignment, place, ifcStep, masses, datasets, model, draw) => {
    /** From this length (m) a shape is measured by its corners, and from this length along the line it is a stretch. */
    const LONG = 5;
    /** The most corners measured of a shape; of one with more they are taken evenly. */
    const MOST = 6000;
    /** How far outside its shape's box an object's placement may lie and still tell where it stands (m). */
    const BESIDE = 0.5;
    /** Lets the page draw when the reading has held it for a while. */
    function rester() { let since = performance.now(); return async () => { if (performance.now() - since > 25) { await new Promise((r) => setTimeout(r, 0)); since = performance.now(); } }; }

    /** @typedef {{key: string, bytes: () => Promise<Uint8Array|null>}} Source a file held by data/ifc-step under its key */
    /** A model dataset's file as a source. @param {string} id @returns {Promise<Source>} */
    async function sourceOf(id) {
      const ds = await datasets.get(id);
      return { key: id + ':' + ((ds && ds.updatedAt) || '') + datasets.waits(id), bytes: async () => { const file = await model.original(id); return file ? (file.bytes instanceof Uint8Array ? file.bytes : new Uint8Array(file.bytes)) : null; } };
    }

    let kept = /** @type {{key: string, got: Promise<any[]>}|null} */ (null);
    /** The model's lines in the file's order, read once for each file: `line` (data/alignment) is null for one without a plan. @param {Source} src @returns {Promise<Array<{id: number, guid: string, name: string, a: any, line: any}>>} */
    function linesOf(src) {
      if (!kept || kept.key !== src.key) {
        const mine = { key: src.key, got: ifcStep.details('alignments', src.key, src.bytes).then((/** @type {any} */ x) => x.alignments.map((/** @type {any} */ a) => ({ id: a.id, guid: a.guid, name: a.name || '#' + a.id, a, line: alignment.lineOf(a) }))) };
        kept = mine; mine.got.catch(() => { if (kept === mine) kept = null; });
      }
      return kept.got;
    }

    /** The corners of an element's shape in the model's coordinates. @param {any} meshes @param {number} id @returns {number[][]} */
    function cornersOf(meshes, id) {
      const list = meshes.byElement.get(id) || []; const out = []; const seen = new Set(); let all = 0;
      for (let i = 0; i < list.length; i += 3) all += list[i + 2];
      const every = Math.max(1, Math.ceil(all / MOST)); let n = 0;
      for (let i = 0; i < list.length; i += 3) {
        const b = meshes.batches[list[i]]; if (!b || b.points || !b.index) continue;
        for (let k = list[i + 1]; k < list[i + 1] + list[i + 2]; k++) {
          if (n++ % every) continue;
          const v = b.index[k] * 3; const p = [b.positions[v], b.positions[v + 1], b.positions[v + 2]]; const key = p.join(); if (seen.has(key) || !p.every(Number.isFinite)) continue;
          seen.add(key); out.push(draw.toIfc(meshes.coordination, p));
        }
      }
      return out;
    }
    /** The line some points lie the nearest to on the whole; those beside its ends count as far away. @param {any[]} lines @param {number[][]} points */
    function nearestTo(lines, points) {
      if (points.length === 1) { const got = place.nearest(lines, points[0]); return got ? got.item : null; }
      const step = Math.max(1, Math.floor(points.length / 24)); const some = points.filter((_p, i) => i % step === 0); let best = null; let least = Infinity; let most = 0;
      for (const item of lines) {
        const at = item.line ? some.map((p) => place.placeOf(item.line, p)).filter(Boolean) : []; if (!at.length) continue;
        const away = at.reduce((sum, x) => sum + Math.abs(/** @type {any} */ (x).offset), 0) / at.length;
        // One that most of the object lies along goes before one it only begins at.
        if (at.length > most * 1.5 || (at.length * 1.5 >= most && away < least)) { best = item; least = away; most = Math.max(most, at.length); }
      }
      return best;
    }

    /**
     * Where one object stands. @param {any[]} lines linesOf's @param {number|undefined} related the alignment the file relates it to
     * @param {number[]|null} origin its placement @param {{min: number[], max: number[]}|null} box its shape's @param {() => number[][]} corners read for a long one only
     * @returns {any} {item, by, at, place, from?, to?, left?, right?}; `place` null: it stands beside the line's ends, or (no `item`) beside them all
     */
    function standing(lines, related, origin, box, corners) {
      const within = !!box && !!origin && [0, 1, 2].every((k) => origin[k] >= box.min[k] - BESIDE && origin[k] <= box.max[k] + BESIDE);
      const at = within || !box ? 'origin' : 'middle'; const point = at === 'origin' ? origin : /** @type {any} */ (box).min.map((/** @type {number} */ v, /** @type {number} */ k) => (v + /** @type {any} */ (box).max[k]) / 2);
      if (!point) return { item: null, by: '', at: '', place: null };
      const long = !!box && Math.hypot(box.max[0] - box.min[0], box.max[1] - box.min[1]) > LONG; const points = long ? corners() : [];
      const own = lines.find((x) => x.id === related && x.line) || null; const item = own || nearestTo(lines, points.length ? points : [point]); const by = own ? 'relation' : 'nearest';
      if (!item) return { item: null, by: '', at, place: null };
      if (points.length) {
        const got = points.map((p) => place.placeOf(item.line, p)).filter(Boolean); const range = (/** @type {(x: any) => number|null} */ of) => got.reduce((r, x) => { const v = of(x); return v === null ? r : [Math.min(r[0], v), Math.max(r[1], v)]; }, [Infinity, -Infinity]);
        const [from, to] = range((x) => x.distance);
        if (to - from > LONG) {
          const [right, left] = range((x) => x.offset); const [low, high] = range((x) => x.height); const distance = (from + to) / 2; const offset = (left + right) / 2; const station = item.line.station(distance);
          return { item, by, at: 'stretch', from, to, left, right, place: { distance, station, offset, side: Math.abs(offset) < place.SAME ? '' : offset > 0 ? 'left' : 'right', height: Number.isFinite(low) ? (low + high) / 2 : null, feet: [{ distance, station, offset }] } };
        }
      }
      return { item, by, at, place: place.placeOf(item.line, point) };
    }
    /**
     * The distance along the line that the file gives in place of the one measured on the shape (a sign's middle lies before its post, and a corner's foot a
     * little past a rail's end), when it is on the same line and within a metre: `set`. The feet stay as measured.
     * @param {any} x what `standing` says @param {number[]|undefined} at [id, line, distance] @param {number[]|undefined} run [id, line, from, to] @returns {any}
     */
    function asSet(x, at, run) {
      const same = (/** @type {number[]} */ y) => x.item && x.place && x.item.id === y[1]; const close = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 1;
      const moved = (/** @type {number} */ distance, more = {}) => ({ ...x, ...more, set: true, place: { ...x.place, distance, station: x.item.line.station(distance) } });
      if (x.at === 'stretch') return run && same(run) && close(x.from, run[2]) && close(x.to, run[3]) ? moved((run[2] + run[3]) / 2, { from: run[2], to: run[3] }) : x;
      return at && same(at) && close(x.place.distance, at[2]) ? moved(at[2]) : x;
    }
    /** Where objects stand along the model's lines, by their STEP ids: see `standing` and `asSet`. @param {Source} src @param {any} meshes viz/model-draw's of the same file @param {number[]} ids @returns {Promise<Map<number, any>>} */
    async function placesOf(src, meshes, ids) {
      const out = new Map(); const lines = await linesOf(src); if (!lines.some((x) => x.line)) return out;
      const got = await ifcStep.details('along', src.key, src.bytes, ids); const related = new Map(got.related); const origins = new Map(got.origins.map((/** @type {number[]} */ x) => [x[0], x.slice(1)])); const rest = rester(); const by = (/** @type {number[][]} */ list) => new Map(list.map((x) => [x[0], x])); const set = by(got.set); const swept = by(got.swept);
      for (const id of ids) { out.set(id, asSet(standing(lines, related.get(id), origins.get(id) || null, meshes.stats.has(id) ? draw.boundsOf(meshes, [id]) : null, () => cornersOf(meshes, id)), set.get(id), swept.get(id))); await rest(); }
      return out;
    }

    /**
     * The model's roads and railways and their parts (IfcRoad, IfcRailway, IfcRoadPart, IfcRailwayPart …), each with its kind, the whole
     * it is part of, the objects in it and its design speed in km/h, its own or the nearest whole's that has one (`speedFrom`, its id);
     * null too where the file does not say which unit the speed is in.
     * @param {Source} src @returns {Promise<Array<{id: number, guid: string, name: string, cls: string, kind: string, whole: number|null, elements: number[], speed: number|null, speedFrom: number|null}>>}
     */
    async function partsOf(src) {
      const { parts } = await ifcStep.details('roadparts', src.key, src.bytes); const byId = new Map(parts.map((/** @type {any} */ x) => [x.id, x]));
      return parts.map((/** @type {any} */ x) => { let at = x; for (let n = 0; at && at.design.DesignSpeed === null && n < 32; n++) at = byId.get(at.whole); return Object.assign({}, x, { speed: at && at.speed !== null ? at.speed * 3.6 : null, speedFrom: at ? at.id : null }); });
    }
    /** The height of the model's ground at a place (IfcGeographicElement TERRAIN), null for a model without any. @param {Source} src @returns {Promise<((x: number, y: number) => number|null)|null>} */
    async function groundOf(src) { const bytes = await src.bytes(); const { terrains } = bytes ? await ifcStep.terrains(bytes) : { terrains: [] }; return terrains.length ? masses.groundOf(terrains) : null; }
    return { sourceOf, linesOf, standing, placesOf, partsOf, groundOf, LONG };
  });
})();

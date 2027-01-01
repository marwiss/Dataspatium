// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How far a driver sees along a road's line and at a crossing (P-1945), against the road's own surface, the model's ground and its parts
 * (analysis/sight-core, in a worker), held against the sight that VGU asks for at the speed. The surface is the alignment's profile, level
 * across. The figures are read in VGU, TRVINFRA-00396 version 2.0: stopping sight for a car K236195 (figures 7.1.5.1.5-1 to -3, read off
 * within 1 m), for a bus K236198, heights K236188, overtaking K236208 and sight at a crossing K236480 (figure 8.1.1.9.1-2, within 2 m)
 * with its place K236481 and heights K236478. The object of overtaking sight is read in Krav Grundvärden VGU, TRV 2024:148 version 2.0,
 * table 3.2; its reaction time of 2 s (table 3.15) and braking friction (3.1.4) give the car's figures again within 1.2 m (P-2045). The answer has the form of model health; it only reads.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/line-sight', ['data/datasets', 'data/ifc-step', 'data/alignment', 'data/line-place', 'analysis/model-health', 'analysis/line-clearance', 'analysis/sight-core', 'platform/worker-parts'], (datasets, ifcStep, alignment, linePlace, health, clearance, core, workerParts) => {
    const SOURCE = 'TRVINFRA-00396 2.0, 7.1.5 (K236188–K236208)'; const SOURCE_OVERTAKE = 'TRVINFRA-00396 2.0, 7.1.5 (K236208), TRV 2024:148 2.0, 3.1.6'; const SOURCE_CROSSING = 'TRVINFRA-00396 2.0, 8.1.1.9 (K236478–K236482)';
    /** The road's gradient in the way of travel (%) of the columns below. */ const SLOPES = [-8, -6, -4, -2, 0, 2, 4, 6, 8];
    /** Stopping sight for a car (m) by speed: what a new or improved road is to have (figure 1). */
    const CAR = { 40: [38, 38, 37, 37, 36, 35, 35, 34, 34], 50: [54, 53, 52, 50, 49, 49, 48, 47, 46], 60: [73, 71, 69, 68, 66, 65, 63, 62, 61], 70: [96, 93, 90, 87, 85, 83, 81, 80, 78], 80: [123, 118, 114, 110, 107, 104, 101, 99, 97],
      90: [154, 148, 142, 137, 132, 129, 125, 121, 118], 100: [190, 182, 174, 168, 161, 156, 151, 146, 143], 110: [233, 222, 212, 203, 194, 187, 181, 175, 170], 120: [283, 268, 254, 242, 232, 223, 214, 207, 200] };
    /** What can be accepted for a rebuilt road, or one with few vehicles, after approval (figure 3); 110 and 120 are figure 1's. */
    const REBUILT = Object.assign({}, { 110: CAR[110], 120: CAR[120] }, { 60: [57, 55, 54, 53, 52, 51, 50, 50, 49], 70: [79, 77, 75, 73, 71, 70, 69, 67, 66], 80: [106, 102, 99, 96, 93, 91, 89, 87, 85], 90: [137, 132, 127, 123, 119, 115, 112, 109, 106], 100: [174, 167, 159, 153, 148, 143, 138, 134, 131] });
    /** The target value (figure 2): the curve of a speed is figure 1's for 10 km/h more. */
    const TARGET = { 40: CAR[50], 50: CAR[60], 60: CAR[70], 70: CAR[80], 80: CAR[90], 90: CAR[100], 100: CAR[110], 110: CAR[120], 120: [340, 321, 303, 287, 274, 262, 251, 242, 234] };
    const level = (/** @type {Record<number, number>} */ o) => Object.fromEntries(Object.entries(o).map(([v, m]) => [v, [m]]));
    /** What is asked for, by what is seen: the sight by speed (one figure, or one for each slope), the eye and the object over the road (m). `accepted`: what can do after approval. */
    const NEEDS = {
      car: { by: CAR, eye: 1.1 }, rebuilt: { by: REBUILT, eye: 1.1 }, target: { by: TARGET, eye: 1.1 },
      bus: { by: level({ 30: 40, 40: 60, 50: 85, 60: 120, 70: 155, 80: 200, 90: 245, 100: 245 }), eye: 2.05 },
      overtake: { by: level({ 80: 800, 100: 900 }), accepted: { 80: 450, 100: 550 }, eye: 1.1, object: 0.6 },
      crossing: { by: level({ 30: 45, 40: 85, 50: 110, 60: 138, 70: 167, 80: 197, 90: 228, 100: 260, 110: 295 }), accepted: { 30: 35, 40: 60, 50: 80, 60: 104, 70: 127, 80: 151, 90: 178, 100: 205, 110: 234 }, eye: 1.1, object: 0.6 },
    };
    /** The sight at a crossing when the eye stands more than 10 m from the road and there is no duty to stop (K236482). */
    const FAR = { 60: 165, 70: 193, 80: 226, 90: 260, 100: 295, 110: 330 };
    const KINDS = [...Object.keys(NEEDS), 'own']; const SPEEDS = [30, 40, 50, 60, 70, 80, 90, 100, 110, 120];
    /** The least distance of the eye from the road at a crossing (m): what is asked for, and the limit. */ const BACK = 5; const BACK_LEAST = 3;
    const CHECKS = [{ id: 'S01', severity: 'major' }, { id: 'S02', severity: 'major' }]; const CROSSING = [{ id: 'S03', severity: 'critical' }];
    const DEFAULTS = { line: '', other: '', kind: 'car', speed: 80, need: 100, eye: 1.1, object: 0.2, left: 3.5, right: 3.5, back: BACK, every: 10, ground: true, parts: true };
    const STEP = 1; const EXAMPLES = 20; const TOL = 0.05; /** The most eyes along a line: 100 km at ten metres, both ways (P-2171). */ const MOST = 20000;
    /** A side road that ends this near the other (m) meets it. */ const MEETS = 15;
    /** What hides no sight: the road's own layers and its earthworks, whose surface is the profile's, and what has no body or is not there to stay. */
    const NOT_SEEN = /^Ifc(Course|Pavement|Kerb|Rail|TrackElement|Earthworks\w*|ReinforcedSoil|Geo(slice|model|technical\w*|science\w*|graphicElement)|SurfaceFeature|Space|Spatial\w*|ExternalSpatial\w*|Opening\w*|VoidingFeature|ProjectionElement|VirtualElement|Annotation|Grid|Alignment\w*|Referent|Linear\w*|PositioningElement|Site|Building|BuildingStorey|Road\w*|Railway\w*|Bridge|BridgePart|Marine\w*|Facility\w*|Vehicle|Borehole|Project\w*|ElementAssembly)$/;

    /**
     * The heights that go with a choice, for the fields. For stopping sight 0.2 m at every speed: the low obstacle that K236188 (table 7.1.5.1.2-1,
     * note 12) gives under 100 km/h and for the check in daylight above. A car's low brake light, 0.35 m (note 8), is seen from farther away, so a
     * road that passes for 0.2 m passes for it too (P-2278). @param {string} kind @returns {{eye: number, object: number}|null}
     */
    function heightsOf(kind) { const n = NEEDS[kind]; return n ? { eye: n.eye, object: n.object || 0.2 } : null; }
    /** The sight asked for (m), null where VGU gives no figure. @param {any} o the choices @param {number} [slope] the road's gradient in the way of travel, in per cent */
    function needOf(o, slope = 0) {
      if (o.kind === 'own') return Number(o.need);
      if (o.kind === 'crossing' && o.back > 10 && FAR[o.speed]) return FAR[o.speed];
      const list = NEEDS[o.kind].by[o.speed]; if (!list) return null; if (list.length === 1) return list[0];
      const x = Math.max(SLOPES[0], Math.min(SLOPES[SLOPES.length - 1], slope)); const i = Math.min(SLOPES.length - 2, Math.floor((x - SLOPES[0]) / 2)); return list[i] + (list[i + 1] - list[i]) * (x - SLOPES[i]) / 2;
    }
    /** Where a requirement is read. @param {string} kind */
    const sourceOf = (kind) => (kind === 'crossing' ? SOURCE_CROSSING : kind === 'overtake' ? SOURCE_OVERTAKE : SOURCE);
    /** What can do after approval, null when nothing less can. @param {any} o */
    const acceptedOf = (o) => (NEEDS[o.kind] && NEEDS[o.kind].accepted && !(o.kind === 'crossing' && o.back > 10) && NEEDS[o.kind].accepted[o.speed]) || null;
    /** The choices within what they may be. @param {any} o */
    function within(o) {
      const v = Object.assign({}, DEFAULTS, o); const num = (/** @type {string} */ k, /** @type {number} */ lo, /** @type {number} */ hi) => { const x = Number(v[k]); v[k] = Number.isFinite(x) ? Math.max(lo, Math.min(hi, x)) : DEFAULTS[k]; };
      num('speed', 30, 120); num('need', 5, 2000); num('eye', 0.2, 5); num('object', 0, 5); num('left', 0, 60); num('right', 0, 60); num('back', BACK_LEAST, 100); num('every', 1, 100);
      return v;
    }
    /** The line's points as the core takes them, null where the profile does not reach. @param {any} line */
    function sampled(line) {
      const pts = line.points(STEP).filter((p) => p.z !== null); if (pts.length < 2) return null; const col = (/** @type {string} */ k) => Float64Array.from(pts.map((p) => p[k]));
      return { x: col('x'), y: col('y'), z: col('z'), d: col('distance') };
    }
    /** The profile's height at a distance. @param {any} s sampled @param {number} d */
    function heightAt(s, d) { let a = 0; let b = s.d.length - 1; if (d <= s.d[0]) return s.z[0]; if (d >= s.d[b]) return s.z[b]; while (b - a > 1) { const m = (a + b) >> 1; if (s.d[m] <= d) a = m; else b = m; } return s.z[a] + (s.z[b] - s.z[a]) * (d - s.d[a]) / ((s.d[b] - s.d[a]) || 1); }
    /** The gradient in the way of travel (%), the mean over the sight asked for on level road. @param {any} s @param {number} d @param {number} dir @param {number} over */
    function slopeAt(s, d, dir, over) { const end = Math.max(s.d[0], Math.min(s.d[s.d.length - 1], d + dir * over)); const run = Math.abs(end - d); return run > 0.5 ? (heightAt(s, end) - heightAt(s, d)) / run * 100 : 0; }

    /**
     * Where a side road meets a line: the distances along both, null when they do not meet. @param {any} main data/alignment's line @param {any} side
     * @returns {{d: number, side: number}|null}
     */
    function meeting(main, side) {
      const a = main.points(STEP); const b = side.points(STEP); let best = /** @type {any} */ (null);
      for (let j = 0; j + 1 < b.length && !best; j++) for (let i = 0; i + 1 < a.length; i++) {
        const [ux, uy, vx, vy] = [a[i + 1].x - a[i].x, a[i + 1].y - a[i].y, b[j + 1].x - b[j].x, b[j + 1].y - b[j].y]; const det = ux * vy - uy * vx; if (Math.abs(det) < 1e-12) continue;
        const [wx, wy] = [b[j].x - a[i].x, b[j].y - a[i].y]; const s = (wx * vy - wy * vx) / det; const t = (wx * uy - wy * ux) / det;
        if (s >= 0 && s <= 1 && t >= 0 && t <= 1) { best = { d: a[i].distance + (a[i + 1].distance - a[i].distance) * s, side: b[j].distance + (b[j + 1].distance - b[j].distance) * t }; break; }
      }
      if (best) return best;
      for (const p of [b[0], b[b.length - 1]]) { const place = linePlace.placeOf(main, [p.x, p.y, p.z || 0]); if (place && Math.abs(place.offset) <= MEETS && (!best || Math.abs(place.offset) < best.off)) best = { d: place.distance, side: p.distance, off: Math.abs(place.offset) }; }
      return best ? { d: best.d, side: best.side } : null;
    }
    /** How far apart the eyes stand: as chosen, wider only where a line would have more than MOST. @param {number} length @param {any} o the choices */
    const everyOf = (length, o) => Math.max(o.every, length / (MOST / 2));
    /** The eyes along a line, both ways, each in its own lane. @param {any} s sampled @param {any} o the choices @param {number} most */
    function looksAlong(s, o, most) {
      const from = s.d[0]; const to = s.d[s.d.length - 1]; const every = everyOf(to - from, o); const out = [];
      for (let i = 0; from + i * every <= to + 1e-9; i++) for (const dir of [1, -1]) out.push({ d: from + i * every, dir, off: dir > 0 ? -o.right / 2 : o.left / 2, most });
      return out;
    }
    /** The eyes at a crossing: the side road's on each side it comes from, looking both ways at those who come. @param {any} main @param {any} side @param {{d: number, side: number}} at @param {any} o @param {number} most */
    function looksAt(main, side, at, o, most) {
      const out = [];
      for (const way of [-1, 1]) {
        // The eye stands `back` outside the edge of the road that is crossed: found along the side road, which may meet it at an angle.
        let eye = null;
        for (let s = 0; s <= 200 && !eye; s += 0.25) { const p = side.at(at.side + way * s); if (at.side + way * s < 0 || at.side + way * s > side.length || !p) break; const place = linePlace.placeOf(main, [p.x, p.y, 0]); if (!place) continue; const edge = place.offset > 0 ? o.left : o.right; if (Math.abs(place.offset) >= edge + o.back) eye = Object.assign({ off: place.offset }, p); }
        if (!eye) continue;
        const here = main.at(at.d); const z = eye.z === null ? (here && here.z) : eye.z; if (z === null || z === undefined) continue;
        // Who comes from ahead drives the other way, to the left of the line, and who comes from behind to the right of it.
        for (const dir of [1, -1]) out.push({ at: [eye.x, eye.y, z + o.eye], across: here ? [here.x, here.y] : null, d: at.d, dir, off: dir > 0 ? o.left / 2 : -o.right / 2, most, from: eye.off > 0 ? 'left' : 'right' });
      }
      return out;
    }

    /**
     * The sight lines at a crossing as they are saved in the model (P-2150): on each side one line from where the target is last seen to the
     * left, by the eye, to where it is last seen to the right, and IFC's own set with the distances, the angles from the way over the road and
     * the eye's distance from its edge. Left and right are the driver's, who looks at the road. @param {any} r run's answer
     * @returns {Array<{from: string, line: any, properties: Record<string, number>}>} create_line's fields without texts, and Pset_AnnotationLineOfSight
     */
    function viewsOf(r) {
      const out = /** @type {any[]} */ ([]); const tidy = (/** @type {number} */ v, n = 3) => Number(v.toFixed(n)) + 0;
      for (const from of ['left', 'right']) {
        const [left, right] = (from === 'left' ? [1, -1] : [-1, 1]).map((dir) => r.seen.find((/** @type {any} */ x) => x.from === from && x.dir === dir && x.eye && x.at)); const { eye, across } = left || right || {}; if (!eye) continue;
        const ends = [left, right].map((x) => (x && x.sight > 0.05 ? x : null)); if (!ends[0] && !ends[1]) continue;
        const angle = (/** @type {any} */ x) => { const [a, b, c, d] = [across[0] - eye[0], across[1] - eye[1], x.at[0] - eye[0], x.at[1] - eye[1]]; return Math.abs(Math.atan2(a * d - b * c, a * c + b * d)) * 180 / Math.PI; };
        const properties = /** @type {Record<string, number>} */ ({ SetbackDistance: tidy(r.choices.back) });
        ends.forEach((x, i) => { if (!x) return; const side = i ? 'Right' : 'Left'; const a = across ? angle(x) : 0; if (a > 0.01) properties['VisibleAngle' + side] = tidy(a, 2); properties['RoadVisibleDistance' + side] = tidy(x.sight, 2); });
        out.push({ from, line: { points: [ends[0] && ends[0].at, eye, ends[1] && ends[1].at].filter(Boolean).map((p) => p.map((/** @type {number} */ v) => tidy(v))), element: r.line.id, object_type: 'LineOfSight' }, properties });
      }
      return out;
    }

    /**
     * Try the sight along a line, or at a crossing. @param {string} modelId @param {any} [choices] as DEFAULTS
     * @returns {Promise<any>} as analysis/model-health `run`, with `seen` (each eye: d, dir, sight, need, ended by), `line`, `lines`, `choices`, `noground` (the ground was to count, and the model has none), `untold` (eyes whose line ends before the sight asked for), `bodiless`
     */
    async function run(modelId, choices = {}) {
      const t0 = performance.now(); const o = within(choices); const ds = await datasets.get(modelId); const { bytes, lines } = await clearance.linesOf(modelId);
      if (!lines.length) throw new Error(D.t('sight.err.noline'));
      const chosen = lines.find((x) => x.key === o.line) || lines[0]; const line = sampled(chosen.line); if (!line) throw new Error(D.t('sight.err.noprofile', { name: chosen.name }));
      const base = needOf(o); const most = Math.max(50, Math.min(2000, (base || 300) * 1.5)); let looks; let other = null; let wider = 0;
      if (o.kind === 'crossing') {
        const rest = lines.filter((x) => x !== chosen); if (!rest.length) throw new Error(D.t('sight.err.oneline'));
        const met = rest.map((x) => ({ x, at: meeting(chosen.line, x.line) })).filter((m) => m.at); other = met.find((m) => m.x.key === o.other) || (o.other ? null : met[0]); if (!other) throw new Error(D.t('sight.err.nomeeting', { name: chosen.name }));
        looks = looksAt(chosen.line, other.x.line, /** @type {any} */ (other.at), o, most); if (!looks.length) throw new Error(D.t('sight.err.short', { name: other.x.name }));
      } else { looks = looksAlong(line, o, most); const every = everyOf(chosen.line.length, o); if (every > o.every + 1e-9) wider = every; }
      const rows = new Map(); const { engine } = await datasets.ensureOpen(modelId); const got = await engine.exec('select id, guid, typ, namn from data');
      for (const r of got[0] ? got[0].values : []) rows.set(Number(r[0]), { guid: String(r[1] || ''), typ: String(r[2] || ''), namn: String(r[3] || '') });
      const items = /** @type {any[]} */ ([]); const types = new Set(); let wanted = 0; for (const [, r] of rows) if (!NOT_SEEN.test(r.typ)) { types.add(r.typ.toUpperCase()); wanted++; }
      const none = items.length; if (o.ground && Array.from(rows.values()).some((r) => r.typ === 'IfcGeographicElement')) for (const x of (await ifcStep.terrains(bytes)).terrains) items.push({ id: Number(x.id), pos: Float64Array.from(x.points), ix: Uint32Array.from(x.triangles) });
      const noground = !!o.ground && items.length === none; let bodies = 0;
      if (o.parts && types.size) { const ifc = await D.ensure(['draw'], () => D.require('engines/ifc-said')); try { for (const b of await ifc.bodies(bytes, Array.from(types))) { const r = rows.get(b.id); if (!r || NOT_SEEN.test(r.typ) || b.ix.length < 3) continue; bodies++; items.push({ id: b.id, pos: b.pos, ix: b.ix }); } } finally { ifc.release(); } }
      const raw = await workerParts.compute('line-sight', core.source, 'dataspatiumSightCore', { items, line, looks, left: o.left, right: o.right, eye: o.eye, object: o.object });
      const seen = looks.map((w, i) => { const slope = o.kind === 'crossing' ? 0 : slopeAt(line, w.d, w.dir, base || 100); return Object.assign({ d: w.d, station: chosen.line.station(w.d), dir: w.dir, from: w.from || '', slope, need: needOf(o, slope) }, raw[i], w.at ? { eye: w.at, across: w.across } : null); });
      return resultOf(seen, { datasetId: modelId, name: ds ? ds.name : '', seconds: Math.round((performance.now() - t0) / 100) / 10, rows, choices: Object.assign({}, o, { line: chosen.key, other: other ? other.x.key : '' }), lines: lines.map((x) => ({ key: x.key, name: x.name })),
        line: { key: chosen.key, name: chosen.name, id: chosen.id, guid: chosen.guid, length: chosen.line.length, other: other ? other.x.name : '' }, bodiless: o.parts ? wanted - bodies : 0, looked: items.length, noground, wider });
    }
    const stateOf = (/** @type {any} */ x) => (x.need === null ? 'none' : x.sight >= x.need - TOL ? 'ok' : x.by === -2 ? 'end' : 'short');
    /** The seen eyes as the card shows them: the stretches where the sight is short are the findings. @param {any[]} seen @param {any} info */
    function resultOf(seen, info) {
      const crossing = info.choices.kind === 'crossing'; const list = crossing ? CROSSING : CHECKS; const rows = info.rows || new Map(); const line = info.line;
      const who = (/** @type {any} */ x) => { const r = x.by > 0 ? rows.get(x.by) : null; return r ? { id: x.by, guid: r.guid, typ: r.typ, namn: r.namn } : { id: line.id, guid: line.guid, typ: 'IfcAlignment', namn: line.name }; };
      const all = seen.map((x) => Object.assign({}, x, { state: stateOf(x), who: who(x) })); const checks = /** @type {any} */ ({}); const stretches = /** @type {any[]} */ ([]);
      for (const c of list) {
        const mine = all.filter((x) => crossing || (c.id === 'S01' ? x.dir > 0 : x.dir < 0)); const found = /** @type {any[]} */ ([]); let open = /** @type {any} */ (null);
        for (const x of mine) {
          if (x.state !== 'short') { open = null; continue; }
          if (open && !crossing) { open.to = x.station; if (x.need - x.sight > open.need - open.sight) Object.assign(open, { sight: x.sight, need: x.need, by: x.by, d: x.d, station: x.station, ...x.who }); continue; }
          open = { check: c.id, ...x.who, by: x.by, d: x.d, station: x.station, first: x.station, to: x.station, dir: x.dir, from: x.from, sight: x.sight, need: x.need }; found.push(open);
        }
        found.sort((a, b) => b.need - b.sight - (a.need - a.sight)); stretches.push(...found);
        checks[c.id] = { count: found.length, ids: Array.from(new Set(found.map((x) => x.id))), examples: found.slice(0, EXAMPLES), told: mine.some((x) => x.state === 'ok') };
      }
      const out = health.resultOf({ checks, parts: seen.length }, info, list);
      // Where no eye sees far enough because the line ends, or VGU gives no figure, nothing has passed.
      for (const c of out.checks) if (c.status === 'pass' && !checks[c.id].told) c.status = 'unread';
      return Object.assign(out, { seen: all, stretches, line, lines: info.lines || [], choices: info.choices, untold: all.filter((x) => x.state === 'end').length, none: all.length > 0 && all.every((x) => x.state === 'none'), accepted: acceptedOf(info.choices), looked: info.looked || 0, noground: !!info.noground, wider: info.wider || 0, bodiless: Math.max(0, info.bodiless || 0) });
    }
    const said = (/** @type {number} */ v, d = 0) => D.require('ui/i18n').formatNumber(v, { maximumFractionDigits: d });
    const stationOf = (/** @type {number} */ v) => alignment.stationText(Math.round(v), (x) => D.require('ui/i18n').formatNumber(x));
    /** What ended a sight, in words. @param {any} x */
    const endOf = (x) => (x.by === -1 ? D.t('sight.by.road') : x.by === -2 ? D.t('sight.by.end') : x.by > 0 ? (x.who || x).namn || (x.who || x).typ : '');
    /** A finding in words. @param {any} x */
    function detailOf(x) {
      const at = x.from ? D.t('sight.at.' + x.from + (x.dir > 0 ? '.ahead' : '.back')) : x.first === x.to ? D.t('sight.at.one', { station: stationOf(x.station) }) : D.t('sight.at.stretch', { from: stationOf(x.first), to: stationOf(x.to), station: stationOf(x.station) });
      return D.t('sight.found', { sight: said(x.sight), need: said(x.need), at, by: x.by > 0 ? D.t('sight.by.part', { name: endOf(x) }) : endOf(x) });
    }
    /** Every eye as a row. @param {any} r @returns {{columns: any[], rows: any[][]}} */
    function tableOf(r) {
      const col = (/** @type {string} */ key, type = 'number') => ({ name: D.t('sight.col.' + key), type }); const n = (/** @type {any} */ v, d = 1) => (v === null || v === undefined || !Number.isFinite(v) ? null : Number(v.toFixed(d)));
      return { columns: [col('state', 'text'), col('way', 'text'), col('station'), col('d'), col('sight'), col('need'), col('margin'), col('slope'), col('by', 'text'), col('guid', 'text')],
        rows: r.seen.map((x) => [D.t('sight.state.' + x.state), D.t(x.from ? 'sight.at.' + x.from + (x.dir > 0 ? '.ahead' : '.back') : x.dir > 0 ? 'sight.way.ahead' : 'sight.way.back'), n(x.station), n(x.d), n(x.sight), n(x.need, 0), x.need === null ? null : n(x.sight - x.need), r.choices.kind === 'crossing' ? null : n(x.slope, 2), endOf(x), x.by > 0 ? x.who.guid : ''] ) };
    }
    /** The findings as defects, one for each stretch, for ui/share/defect-send. @param {any} r @returns {any[]} */
    function defectsOf(r) {
      return r.stretches.map((x) => ({ key: `sight/${x.check}/${Math.round(x.d)}/${x.dir}${x.from}`, source: 'sight', code: x.check, severity: (CHECKS.concat(CROSSING).find((c) => c.id === x.check) || CHECKS[0]).severity, count: 1, title: `${D.t('sight.' + x.check)}: ${r.line.name}, ${stationOf(x.station)}`,
        why: D.t(`sight.${x.check}.why`), fix: D.t(`sight.${x.check}.fix`), where: `id = ${Number(x.id)}`, examples: [{ id: x.id, guid: x.guid, typ: x.typ, namn: x.namn, detail: detailOf(x) }], findings: [] }));
    }
    return { sourceOf, NEEDS, FAR, KINDS, SPEEDS, BACK, BACK_LEAST, CHECKS, DEFAULTS, offered: clearance.offered, heightsOf, needOf, acceptedOf, sampled, slopeAt, meeting, looksAlong, everyOf, looksAt, viewsOf, run, resultOf, detailOf, endOf, stationOf, tableOf, defectsOf };
  });
})();

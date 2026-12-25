// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A road drawn anew after its line (P-2203, P-2206): what a line's new course, widths and crossfalls ask of what lies along it, as the
 * steps that do it in place, so that every element keeps its GlobalId, and a list of what follows and what does not. The road as it is
 * is read from its own sections, not from a form's measures, so a line changed in an earlier session counts too. A layer's edge goes to
 * the new width with its thickness and the slope of its side, a kerb, a railing and a sign keep their distance to the edge or to the line,
 * whichever is nearer, and markings are painted where the surface has come to lie. What is swept or placed along a line follows its course
 * by itself (the core's edit_alignment); markings do not, and nor does a turnout's diverging track (data/turnout-redraw). A marking left behind by a
 * line that was changed in an earlier session is read by the line and the road it was painted on (`past`, data/marking-past). Pure functions;
 * metres, x to the left of the line and y up from its height.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/road-redraw', ['data/line-events', 'data/road-body-varying', 'data/road-marking', 'data/turnout-redraw'], (lineEvents, varying, marking, turnouts) => {
    /** The steepest slope that is a road's surface and not its side, the least change that counts, and how far off the surface a marking may lie. */
    const STEEP = 0.3; const LEAST = 0.001; const OFF = 0.05;
    const SIDES = ['LEFT', 'RIGHT'];
    const LAYER = /^IFC(COURSE|PAVEMENT|EARTHWORKS(CUT|FILL|ELEMENT)|REINFORCEDSOIL)$/i;
    const tidy = (/** @type {number} */ v, n = 6) => Number(v.toFixed(n)) + 0;
    const same = (/** @type {number[]} */ list) => list.every((v) => Math.abs(v - list[0]) < 1e-5);

    /** A swept element's corners across the line at a distance, straight between its sections. @param {any} x @param {number} d @returns {number[][]} */
    function outlineAt(x, d) {
      const all = x.sections; const i = all.findIndex((/** @type {any} */ y) => y.at >= d - 1e-9); if (i <= 0) return all[i < 0 ? all.length - 1 : 0].points;
      const [a, b] = [all[i - 1], all[i]]; const k = b.at - a.at > 1e-9 ? Math.min(1, (d - a.at) / (b.at - a.at)) : 1;
      return a.points.map((/** @type {number[]} */ p, /** @type {number} */ n) => p.map((v, j) => v + (b.points[n][j] - v) * k));
    }
    /** The surface an outline has over the line: its height there and the width and the fall outwards of each side; null when the line does not pass over it. @param {number[][]} points */
    function surfaceOf(points) {
      const n = points.length; let top = -Infinity;
      points.forEach((p, i) => { const q = points[(i + 1) % n]; if (Math.min(p[0], q[0]) > 1e-9 || Math.max(p[0], q[0]) < -1e-9) return; const y = Math.abs(q[0] - p[0]) < 1e-9 ? Math.max(p[1], q[1]) : p[1] + (q[1] - p[1]) * Math.min(1, Math.max(0, -p[0] / (q[0] - p[0]))); top = Math.max(top, y); });
      if (!Number.isFinite(top)) return null;
      const side = (/** @type {number} */ way) => {
        // Round the outline from where the line passes, as long as it goes outwards and is no side.
        for (const turn of [1, -1]) for (let i = 0; i < n; i++) {
          const a = points[i]; const b = points[(i + turn + n) % n]; if (a[0] * way > 1e-9 || b[0] * way <= 1e-9) continue; const y = a[1] + (b[1] - a[1]) * -a[0] / (b[0] - a[0]); if (Math.abs(y - top) > 1e-6) continue;
          let at = [0, top]; let k = (i + turn + n) % n;
          for (let step = 0; step < n; step++, k = (k + turn + n) % n) { const p = points[k]; const out = (p[0] - at[0]) * way; if (out <= 1e-9 || Math.abs(p[1] - at[1]) > STEEP * out) break; at = p; }
          if (at[0] * way > 1e-6) return { w: at[0] * way, fall: (top - at[1]) / (at[0] * way) };
        }
        return null;
      };
      const [left, right] = [side(1), side(-1)]; return left && right ? { base: top, left, right } : null;
    }
    /** What reads the road's surface at a distance, from its layers along the line; past their ends the nearest. @param {any[]} swept @returns {(d: number) => any} null where there is no road */
    function roadOf(swept) {
      const layers = swept.filter((x) => LAYER.test(x.cls)); const known = new Map();
      return (d) => {
        if (known.has(d)) return known.get(d); let best = /** @type {any} */ (null); let away = Infinity;
        for (const x of layers) {
          const [a, b] = [x.sections[0].at, x.sections[x.sections.length - 1].at]; const at = Math.min(b, Math.max(a, d)); const far = Math.abs(at - d); if (far > away + 1e-9) continue;
          const got = surfaceOf(outlineAt(x, at)); if (got && (far < away - 1e-9 || !best || got.base > best.base)) { best = got; away = far; }
        }
        known.set(d, best); return best;
      };
    }
    /** How far out the sides of a layer go for each metre down, to the left and to the right; null where that is not to be seen. @param {number[][]} points @returns {{left: number|null, right: number|null, thick: number}|null} */
    function slopesOf(points) {
      const got = surfaceOf(points); if (!got) return null; const n = points.length; let thick = 0;
      const [left, right] = [1, -1].map((way) => {
        const x = way > 0 ? got.left : got.right; const [ex, ey] = [x.w, got.base - x.fall * x.w]; const i = points.findIndex((p) => Math.abs(p[0] * way - ex) < 1e-5 && Math.abs(p[1] - ey) < 1e-5); if (i < 0) return null;
        for (const q of [points[(i + 1) % n], points[(i + n - 1) % n]]) { const down = ey - q[1]; const out = q[0] * way - ex; if (down < 1e-3 || (out < 0 && down <= STEEP * -out)) continue; thick = Math.max(thick, down); return Math.max(0, tidy(out / down, 3)); }
        return null;
      });
      return { left, right, thick };
    }
    /** The road's layers along a line as the steps leave them, in `followers`' form: those in the file, and those of the steps. @param {any[]} ops @param {string[]} names the line's @param {any[]} swept */
    function layersAlong(ops, names, swept) {
      const all = swept.filter((x) => LAYER.test(x.cls)).map((x) => ({ ids: [String(x.id), String(x.guid || '')], cls: x.cls, off: x.off, sections: x.sections })); const gone = new Set();
      for (const op of ops) {
        const a = op.tool === 'create_element' && op.shape ? op.shape.alignment : null;
        if (a && names.includes(String(a.id)) && LAYER.test(op.ifc_class) && (a.sections || op.shape.outline)) {
          const off = [Number(a.offset_lateral) || 0, Number(a.offset_vertical) || 0]; const put = (/** @type {number[][]} */ list) => list.map((p) => [p[0] + off[0], p[1] + off[1]]);
          all.push({ ids: [String(op.ref)], cls: op.ifc_class, off, sections: a.sections ? a.sections.map((/** @type {any} */ y) => ({ at: y.distance, points: put(y.outline) })) : [a.from || 0, a.to === null || a.to === undefined ? Infinity : a.to].map((at) => ({ at, points: put(op.shape.outline) })) });
        } else if (op.tool === 'edit_sections') { const x = all.find((y) => y.ids.includes(String(op.id))); if (x) x.sections = op.sections.map((/** @type {any} */ y) => ({ at: y.distance, points: y.outline.map((/** @type {number[]} */ p) => [p[0] + x.off[0], p[1] + x.off[1]]) })); } else if (op.tool === 'delete_elements') for (const id of op.ids) gone.add(String(id));
      }
      return all.filter((x) => !x.ids.some((id) => gone.has(id)));
    }
    /** The slopes of the sides of a road's layers at a distance, by its thickest layer there; null where it has none. @param {any[]} layers layersAlong's @param {number} d @returns {{left: number|null, right: number|null}|null} */
    function sidesAt(layers, d) {
      const got = layers.filter((x) => x.sections[0].at <= d + 1e-6 && x.sections[x.sections.length - 1].at >= d - 1e-6).map((x) => slopesOf(x.sections[1] && x.sections[1].at === Infinity ? x.sections[0].points : outlineAt(x, d))).filter((x) => x && (x.left !== null || x.right !== null));
      return got.length ? got.reduce((a, b) => (/** @type {any} */ (b).thick > /** @type {any} */ (a).thick ? b : a)) : null;
    }
    /** What the line's events say of each side at a distance, the road's own where they say nothing. @param {any[]} events @returns {(d: number, was: any) => any} */
    function saidOf(events) {
      const rows = SIDES.map((side) => ({ side, width: lineEvents.rowsOf(events, 'width', side), fall: lineEvents.rowsOf(events, 'superelevation', side) }));
      return (d, was) => {
        const [left, right] = rows.map((x) => { const old = x.side === 'LEFT' ? was.left : was.right; const up = x.fall.length ? lineEvents.at(x.fall, d) : 0; return { w: x.width.length ? lineEvents.at(x.width, d) : old.w, fall: x.fall.length ? (x.side === 'LEFT' ? -up : up) + 0 : old.fall }; });
        return { base: was.base, left, right };
      };
    }
    const sideOf = (/** @type {any} */ road, /** @type {number} */ x) => (x < 0 ? road.right : road.left);
    /** Where a layer's corner goes. @param {number[]} p @param {any} was @param {any} now @returns {number[]|null} null for a side as flat as the surface's own fall */
    function corner(p, was, now) {
      const ax = Math.abs(p[0]); const way = p[0] < 0 ? -1 : 1; const a = sideOf(was, p[0]); const b = sideOf(now, p[0]); const y = p[1] - was.base;
      if (ax < a.w - 1e-6) { const x = ax > a.w / 2 ? Math.max(0, ax + b.w - a.w) : Math.min(ax, b.w); return [way * x, y + a.fall * ax - b.fall * x + now.base]; }
      const down = -a.fall * a.w - y; if (down < 1e-9) return [way * (ax + b.w - a.w), y + a.fall * a.w - b.fall * b.w + now.base];
      // On the side: as deep under the surface and as steep as it was.
      const out = (ax - a.w) / down; const deep = down * (1 - a.fall * out); if (1 - b.fall * out < 0.05) return null;
      const under = deep / (1 - b.fall * out); return [way * (b.w + out * under), -b.fall * b.w - under + now.base];
    }
    /** How far what stands by the road moves, to the line's left and up. @param {number} left its middle @param {any} was @param {any} now @param {boolean} [byEdge] whether it keeps to the edge; unsaid by where it stands @returns {number[]} */
    function shiftOf(left, was, now, byEdge) {
      const ax = Math.abs(left); const way = left < 0 ? -1 : 1; const a = sideOf(was, left); const b = sideOf(now, left); const x = (byEdge === undefined ? ax > a.w / 2 : byEdge) ? Math.max(0, ax + b.w - a.w) : ax;
      return [way * (x - ax), a.fall * Math.min(ax, a.w) - b.fall * Math.min(x, b.w)];
    }

    /**
     * A swept element's sections by the road as it is to be. @param {any} x @param {any[]} events @param {(d: number) => any} road @param {(d: number, was: any) => any} said
     * @returns {{sections: Array<{distance: number, outline: number[][]}>|null, error: string, distance: number|null}} sections null when nothing changes
     */
    function sectionsOf(x, events, road, said) {
      const [from, to] = [x.sections[0].at, x.sections[x.sections.length - 1].at]; const { far, ends } = varying.marksOf(events, from, to, x.sections.map((/** @type {any} */ y) => y.at));
      const pair = (/** @type {number} */ d) => { const was = road(d); return { was, now: said(d === to ? ends : d, was) }; };
      const layer = LAYER.test(x.cls) && x.sections.some((/** @type {any} */ y) => { const xs = y.points.map((/** @type {number[]} */ p) => p[0]); const [low, high] = [Math.min(...xs), Math.max(...xs)]; const near = low > 0 ? low : high < 0 ? high : 0; return Math.abs(near) < sideOf(road(y.at), near).w - 1e-6; });
      const middle = (/** @type {number[][]} */ pts) => (Math.min(...pts.map((p) => p[0])) + Math.max(...pts.map((p) => p[0]))) / 2;
      // By the first section, so that a kerb is by the edge or by the line all along.
      const first = road(from); const at0 = middle(x.sections[0].points); const byEdge = Math.abs(at0) > sideOf(first, at0).w / 2;
      // A corner on the line in each edge that passes it, when the surface is to break there.
      const breaks = layer && far.some((d) => { const y = pair(d); return Math.abs(y.now.left.fall + y.now.right.fall) > 1e-6; }); const n = x.sections[0].points.length;
      const passes = (/** @type {number[][]} */ pts, /** @type {number} */ i) => pts[i][0] * pts[(i + 1) % n][0] < -1e-9; const split = breaks ? Array.from({ length: n }, (_v, i) => x.sections.some((/** @type {any} */ y) => passes(y.points, i))) : [];
      const old = (/** @type {number} */ d) => { const pts = outlineAt(x, d); return breaks ? pts.flatMap((p, i) => { if (!split[i]) return [p]; const q = pts[(i + 1) % n]; const k = passes(pts, i) ? p[0] / (p[0] - q[0]) : 0.5; return [p, p.map((v, j) => v + (q[j] - v) * k)]; }) : pts; };
      const holes = (x.sections[0].holes || []).map((/** @type {any} */ _h, /** @type {number} */ k) => ({ sections: x.sections.map((/** @type {any} */ y) => ({ at: y.at, points: y.holes[k] })) }));
      let most = 0;
      const got = varying.divided(far, (d) => {
        const { was, now } = pair(d); const pts = old(d); const [dx, dy] = layer ? [0, 0] : shiftOf(middle(pts), was, now, byEdge);
        const put = (/** @type {number[]} */ p) => (layer ? corner(p, was, now) : [p[0] + dx, p[1] + dy]); const rings = [pts].concat(holes.map((/** @type {any} */ y) => outlineAt(y, d))).map((r) => r.map(put)); if (rings.some((r) => r.some((p) => !p))) return [];
        const out = /** @type {number[][]} */ (rings[0]);
        pts.forEach((p, i) => { most = Math.max(most, Math.abs(p[0] - out[i][0]), Math.abs(p[1] - out[i][1])); }); return rings.map((outline) => ({ outline }));
      });
      if (got.error) return { sections: null, error: got.error, distance: got.distance };
      return { error: '', distance: null, sections: most < LEAST && !x.ended ? null : varying.thinned(got.out).map((y) => { const [outline, ...open] = y.body.map((/** @type {any} */ b) => b.outline.map((/** @type {number[]} */ p) => [tidy(p[0] - x.off[0]), tidy(p[1] - x.off[1])])); return Object.assign({ distance: tidy(y.d), outline }, open.length ? { holes: open } : {}); }) };
    }

    /**
     * A swept element that is to begin or end elsewhere, as where a junction it stops at has moved: cut where it is now longer, and led on past its old end as it is there,
     * what stands by the road at its distance to the edge. @param {any} x @param {{from?: number, to?: number}} end @param {(d: number) => any} road @returns {any} null when nothing is left of it
     */
    function ended(x, end, road) {
      const all = x.sections; const [a, b] = [all[0].at, all[all.length - 1].at]; const from = end.from === undefined ? a : end.from; const to = end.to === undefined ? b : end.to; if (to - from < 0.01) return null; const layer = LAYER.test(x.cls);
      const one = (/** @type {number} */ d) => {
        const e = Math.min(b, Math.max(a, d)); const own = outlineAt(x, e); const xs = own.map((p) => p[0]); const [dx, dy] = layer || e === d ? [0, 0] : shiftOf((Math.min(...xs) + Math.max(...xs)) / 2, road(e), road(d)); const put = (/** @type {number[][]} */ pts) => pts.map((p) => [p[0] + dx, p[1] + dy]);
        const holes = (all[0].holes || []).map((/** @type {any} */ _h, /** @type {number} */ k) => put(outlineAt({ sections: all.map((/** @type {any} */ y) => ({ at: y.at, points: y.holes[k] })) }, e))); return Object.assign({ at: d, points: put(own) }, holes.length ? { holes } : {});
      };
      return Object.assign({}, x, { ended: true, sections: [from].concat(all.map((/** @type {any} */ y) => y.at).filter((/** @type {number} */ d) => d > from + 1e-6 && d < to - 1e-6), to).map(one) });
    }

    /** The first distance at which a marking read by a line does not lie on the road's surface there, null when it all does. @param {number[][]} all its corners, [distance, left, up] @param {(d: number) => any} road */
    function offAt(all, road) {
      const height = (/** @type {number[]} */ p) => { const r = road(p[0]); const a = sideOf(r, p[1]); return r.base - a.fall * Math.min(Math.abs(p[1]), a.w); };
      const off = all.find((p) => Math.abs(p[2] - height(p)) > OFF || Math.abs(p[1]) > sideOf(road(p[0]), p[1]).w + OFF); return off ? off[0] : null;
    }
    /** Whether a marking lies on a road along a line. @param {number[][][]|null} faces @param {any} line data/alignment's @param {(d: number) => any} road */
    const liesOn = (faces, line, road) => !!faces && !!faces.length && !!road(0) && offAt(faces.flat().map(marking.placer(line)), road) === null;

    /**
     * A marking painted anew. @param {any} x with its faces in the project's coordinates @param {any} o plan's @param {(d: number) => any} road @param {(d: number, was: any) => any} said
     * @returns {{faces: number[][][]|null, length: number|null, error: string, distance: number|null}} faces null when nothing changes
     */
    function paintOf(x, o, road, said) {
      const no = (/** @type {string} */ error, /** @type {number|null} */ distance = null) => ({ faces: null, length: null, error, distance }); if (!x.faces || !x.faces.length) return no('shape');
      const past = o.past ? o.past.get(String(x.id)) : null; const was = past ? past.was : o.was; const then = past ? past.road : road;
      // One left behind is read by the road it was painted on, and goes to the road as it is to be here.
      const next = past ? (/** @type {number} */ d, /** @type {any} */ old) => { const here = road(d); return here ? said(d, here) : old; } : said;
      const read = marking.placer(was); const rows = x.faces.map((/** @type {number[][]} */ f) => f.map(read)); const all = rows.flat(); let shift; let widened = false;
      if (then(all[0][0])) {
        const off = offAt(all, then); if (off !== null) return no('off', off);
        const share = (/** @type {number[]} */ p) => Math.abs(p[1]) / sideOf(then(p[0]), p[1]).w; const byEdge = all.reduce((/** @type {number} */ s, /** @type {number[]} */ p) => s + share(p), 0) / all.length > 0.5;
        // What spans a part of the road, such as a stop line or a hatched area, is stretched with it; a line keeps its width.
        const wide = x.kind !== 'SYMBOLMARKING' && rows.some((/** @type {number[][]} */ f) => { const l = f.map((p) => p[1]); return Math.max(...l) - Math.min(...l) > 1; });
        shift = (/** @type {number[]} */ p) => {
          const old = then(p[0]); const now = next(Math.min(p[0], o.now.length - 1e-6), old); const a = sideOf(old, p[1]); const b = sideOf(now, p[1]); const ax = Math.abs(p[1]); const way = p[1] < 0 ? -1 : 1;
          const to = p[3] !== undefined ? p[1] + p[3] : wide ? way * ax * b.w / a.w : p[1] + shiftOf(p[1], old, now, byEdge)[0]; if (Math.abs(b.w - a.w) > LEAST) widened = true;
          const c = sideOf(now, to); return [p[0], to, p[2] + now.base - old.base + a.fall * Math.min(ax, a.w) - c.fall * Math.min(Math.abs(to), c.w)];
        };
      }
      const moved = x.faces.some((/** @type {number[][]} */ f, /** @type {number} */ i) => f.some((p, k) => { const r = rows[i][k]; if (r[0] > o.now.length) return true; const q = shift ? shift(r) : r; const g = marking.frame(o.now, q[0]); return Math.hypot(g.x - g.uy * q[1] - p[0], g.y + g.ux * q[1] - p[1], g.z + q[2] - p[2]) > LEAST; }));
      if (!moved) return no('');
      const got = marking.follow(x.faces, was, o.now, x.kind === 'SYMBOLMARKING', undefined, shift); if ('error' in got) return no(got.error, got.at === undefined ? null : got.at);
      return { faces: got.faces, length: widened && rows.some((/** @type {number[][]} */ f) => { const l = f.map((p) => p[1]); return Math.max(...l) - Math.min(...l) > 1; }) ? null : x.length, error: '', distance: null };
    }

    /** One step for a row of things that stand evenly along the line and move as much, one each for the others. @param {any[]} list @param {any} ref */
    function placeSteps(list, ref) {
      const groups = new Map(); for (const x of list) { const key = JSON.stringify([x.lateral, x.vertical, x.rotation, x.follow]); groups.set(key, (groups.get(key) || []).concat(x)); }
      const steps = /** @type {any[]} */ ([]);
      for (const all of groups.values()) {
        all.sort((/** @type {any} */ a, /** @type {any} */ b) => a.distance - b.distance);
        for (let i = 0; i < all.length;) {
          let n = 1; const gap = i + 1 < all.length ? all[i + 1].distance - all[i].distance : 0; if (gap > 0.01) while (i + n < all.length && n < 500 && Math.abs(all[i + n].distance - all[i].distance - n * gap) < 1e-4) n += 1;
          const x = all[i]; steps.push({ tool: 'place_along', args: { ids: all.slice(i, i + n).map((/** @type {any} */ y) => y.id), alignment: ref, distance: tidy(x.distance), station: null, spacing: n > 1 ? tidy(gap) : null, offset_lateral: x.lateral, offset_vertical: x.vertical, rotation: x.rotation || null, follow: x.follow } }); i += n;
        }
      }
      return steps;
    }

    /**
     * What the change asks for. @param {{ref: any, was: any, now: any, before: any[], events: any[], things: any, done?: Set<string>, cut?: Set<string>, gone?: Set<string>, id?: number, lineAt?: (id: number) => any, whole?: boolean, past?: Map<string, {was: any, road: (d: number) => any}>, ends?: Map<string, {from?: number, to?: number}>, set?: Map<string, {from: number, to: number}>, junctions?: Map<string, string>}} o was and now: data/alignment's line in the file and after the steps;
     *   before and events: its events then and now; things: data/ifc-details' `followers`; id: the line's in the file, lineAt: data/turnout-redraw's, and whole its; past: the markings left behind, by id, with the line and the road they lie on; done, cut, gone: what the steps have drawn anew since the change, cut and taken away;
     *   ends: where what stops at a junction is to begin or end now, by id, and set: where the steps have it already; junctions: why each mark's junction stays, '' for one that is drawn anew (data/junction-redraw's `plans`)
     * @returns {{steps: any[], follows: Array<{kind: string, name: string, id: any}>, stays: Array<{why: string, name: string, id: any, distance: number|null}>, error: string, distance: number|null}} error: unsaid, for an event that does not say how the road comes there
     */
    function plan(o) {
      const out = { steps: /** @type {any[]} */ ([]), follows: /** @type {any[]} */ ([]), stays: /** @type {any[]} */ ([]), error: '', distance: /** @type {number|null} */ (null) }; const t = o.things;
      for (const side of SIDES) { const x = lineEvents.unsaid(o.events, side); if (x) return Object.assign(out, { error: 'unsaid', distance: x.distance }); }
      const has = (/** @type {Set<string>|undefined} */ set, /** @type {any} */ x) => !!set && set.has(String(x.id)); const stay = (/** @type {any} */ x, /** @type {string} */ why, /** @type {number|null} */ distance = null) => { out.stays.push({ why, name: x.name, id: x.id === undefined ? null : x.id, distance }); };
      const here = (/** @type {any[]} */ list) => list.filter((x) => !has(o.gone, x));
      // The layer with the surface first: it tells the rest how the road was, so that what a change did not hold is not moved twice when nothing remembers it.
      const rank = (/** @type {any} */ x) => { const got = LAYER.test(x.cls) ? surfaceOf(x.sections[0].points) : null; return got ? got.base : -Infinity; }; const swept = here(t.swept).map((x) => ({ x, r: rank(x) })).sort((a, b) => (a.r === b.r ? 0 : b.r - a.r)).map((y) => y.x);
      const said = saidOf(o.events); let road = roadOf(swept);
      // Without a road to measure, as for a track, the line's own events before tell how it was.
      if (!road(0) && varying.has(o.before)) { const was = saidOf(o.before); const none = { base: 0, left: { w: 5, fall: 0 }, right: { w: 5, fall: 0 } }; road = (d) => was(d, none); }
      const known = !!road(0); const turned = lineChanged(o.was, o.now); const changed = new Set(); const away = /** @type {any[]} */ ([]);
      if (known) for (const x of swept) {
        const end = o.ends ? o.ends.get(String(x.id)) : undefined; const held = o.set ? o.set.get(String(x.id)) : undefined; const met = !end || (!!held && (end.from === undefined || Math.abs(end.from - held.from) < LEAST) && (end.to === undefined || Math.abs(end.to - held.to) < LEAST));
        if (has(o.done, x) && met) continue; const y = end ? ended(x, end, road) : x; if (!y) { stay(x, 'room'); continue; }
        const got = sectionsOf(y, o.events, road, said); if (got.error) { stay(x, got.error, got.distance); continue; } if (!got.sections) continue;
        if (has(o.cut, x)) { stay(x, 'cut'); continue; }
        changed.add(String(x.id)); out.steps.push({ tool: 'edit_sections', args: { id: x.id, sections: got.sections } }); out.follows.push({ kind: LAYER.test(x.cls) ? 'layer' : 'side', name: x.name, id: x.id });
      } else if (varying.has(o.events)) for (const x of swept) stay(x, 'apart');
      for (const p of here(t.pavements || [])) out.steps.push(...measures(p, swept, changed, o.events, road, said));
      const moved = [];
      if (known) for (const x of here(t.placed)) {
        if (has(o.done, x)) continue; const was = road(x.distance); const [dx, dy] = shiftOf(x.lateral, was, said(Math.min(x.distance, o.now.length - 1e-6), was)); if (Math.hypot(dx, dy) < LEAST) continue;
        moved.push(Object.assign({}, x, { lateral: tidy(x.lateral + dx), vertical: tidy(x.vertical + dy) })); out.follows.push({ kind: 'placed', name: x.name, id: x.id });
      }
      out.steps.push(...placeSteps(moved, o.ref));
      for (const x of here(t.features)) {
        if (has(o.done, x)) continue; const got = paintOf(x, o, road, said); if (got.error) { if (got.error !== 'shape' || turned || changed.size) stay(x, got.error, got.distance); continue; } if (!got.faces) continue;
        out.steps.push({ tool: 'edit_surface_feature', args: { id: x.id, faces: got.faces, length: got.length, name: null, description: null } }); out.follows.push({ kind: 'marking', name: x.name, id: x.id });
      }
      for (const x of here(t.turnouts || [])) {
        const got = o.lineAt ? turnouts.off(x, o.lineAt, o.id, o.whole) : { main: null, why: 'turnout' }; if (!got) continue;
        // The main track's own plan brings the diverging track along; that track's says only that it was moved away from it.
        if (got.main !== null && got.main !== o.id) { if (turned) stay(x, 'turnout', x.at); continue; }
        if (got.args) { out.steps.push(...[got.args, ...(got.more || [])].map((args) => ({ tool: 'edit_alignment', args }))); out.follows.push({ kind: 'turnout', name: x.name, id: x.id }); } else away.push([x, got.why, got.distance === undefined ? x.at : got.distance]);
      }
      // What only a person can draw anew is named when something has changed at all.
      if (turned || out.steps.length) { for (const x of here(t.left)) stay(x, x.why); for (const x of t.junctions) { const why = o.junctions ? o.junctions.get(String(x.id)) : undefined; if (why !== '') stay(x, why || 'junction', x.at); } for (const [x, why, at] of away) stay(x, why, at); }
      return out;
    }
    /** The width and the crossfall written on a pavement, said anew when they are other than they were and taken away where they change along it. @param {any} p @param {any[]} swept @param {Set<string>} changed @param {any[]} events @param {(d: number) => any} road @param {(d: number, was: any) => any} said */
    function measures(p, swept, changed, events, road, said) {
      const own = swept.filter((x) => p.courses.includes(x.id)); if (!own.length || !own.some((x) => changed.has(String(x.id)))) return [];
      const [from, to] = [own[0].sections[0].at, own[0].sections[own[0].sections.length - 1].at]; const { far, ends } = varying.marksOf(events, from, to, own[0].sections.map((/** @type {any} */ y) => y.at)); const all = far.map((d) => said(d === to ? ends : d, road(d)));
      const widths = all.map((x) => x.left.w + x.right.w); const falls = all.map((x) => (Math.abs(Math.abs(x.left.fall) - Math.abs(x.right.fall)) < 1e-5 ? Math.abs(x.left.fall) : NaN)); const ways = all.map((x) => Math.sign(tidy(x.left.fall, 5)) * 3 + Math.sign(tidy(x.right.fall, 5)));
      const now = { NominalWidth: same(widths) ? tidy(widths[0], 3) : null, StructuralSlope: falls.every(Number.isFinite) && same(falls) && same(ways) ? tidy(falls[0], 5) : null };
      const set = []; const drop = []; for (const [name, was] of [['NominalWidth', p.width], ['StructuralSlope', p.slope]]) { if (was === null || was === undefined) continue; const v = /** @type {any} */ (now)[name]; if (v === null) drop.push(name); else if (Math.abs(v - was) > 1e-4) set.push({ name, value: v }); }
      return /** @type {any[]} */ (set.length ? [{ tool: 'set_properties', args: { ids: [p.id], pset: 'Pset_PavementCommon', properties: set } }] : []).concat(drop.length ? [{ tool: 'remove_properties', args: { ids: [p.id], pset: 'Pset_PavementCommon', properties: drop, confirm: true } }] : []);
    }
    /** Whether a line lies otherwise than it did. @param {any} a @param {any} b */
    function lineChanged(a, b) { if (Math.abs(a.length - b.length) > LEAST) return true; for (let i = 0; i <= 200; i++) { const [p, q] = [a.at(a.length * i / 200), b.at(b.length * i / 200)]; if (Math.hypot(p.x - q.x, p.y - q.y, (p.z || 0) - (q.z || 0)) > LEAST) return true; } return false; }

    /** The ground a road with sections lies on, for grade_terrain's `sections`: the underside of its lowest layer, right to left. @param {Array<{sections: Array<{distance: number, outline: number[][]}>}>} layers @param {number} left @param {number} up */
    const groundOf = (layers, left, up) => layers[layers.length - 1].sections.map((y) => ({ distance: y.distance, outline: y.outline.slice(0, y.outline.length / 2).sort((a, b) => a[0] - b[0]).map((p) => [tidy(p[0] + left), tidy(p[1] + up)]) }));

    return { plan, liesOn, surfaceOf, slopesOf, layersAlong, sidesAt, outlineAt, sectionsOf, roadOf, saidOf, groundOf, lineChanged };
  });
})();

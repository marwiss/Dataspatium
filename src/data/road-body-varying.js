// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A road's body that follows its line's own widths and crossfalls (Väg 19, core 1.113.0): the sections of each layer for create_element's
 * shape.alignment.sections, reckoned from the events of the line (data/line-events). A side the line says no width or no crossfall for
 * has the form's. Every section has the same six corners, with one on the line, so that a layer is one body all along. Pure functions.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/road-body-varying', ['data/road-body', 'data/line-events'], (road, lineEvents) => {
    /** The core's most sections of one body, how near a change at one place its two sections lie, and how far a section may lie from the rule between two. */
    const MOST = 500; const NEAR = 0.02; const OFF = 0.0005;
    const SIDES = ['LEFT', 'RIGHT'];

    /** Whether a line has widths or crossfalls to follow. @param {any[]|null|undefined} events */
    const has = (events) => SIDES.some((side) => lineEvents.KINDS.some((kind) => lineEvents.rowsOf(events || [], kind, side).length > 0));

    /** The half widths and the falls outwards at a distance. @param {any[]} events @param {{width: number, fall: number, way: string}} o */
    function reader(events, o) {
      const slope = o.way === 'none' ? 0 : Math.max(0, o.fall || 0); const own = { LEFT: o.way === 'right' ? -slope : slope, RIGHT: o.way === 'left' ? -slope : slope };
      const rows = SIDES.map((side) => ({ side, width: lineEvents.rowsOf(events, 'width', side), fall: lineEvents.rowsOf(events, 'superelevation', side) }));
      return (/** @type {number} */ d) => rows.map((x) => {
        const up = x.fall.length ? lineEvents.at(x.fall, d) : 0;
        // The crossfall is positive where the road rises to the left, so outwards it falls to the right.
        return { w: x.width.length ? lineEvents.at(x.width, d) : o.width / 2, fall: x.fall.length ? (x.side === 'LEFT' ? -up : up) + 0 : own[x.side] };
      });
    }

    /**
     * @param {any[]} events the line's @param {{width: number, layers: Record<string, number>, fall: number, way: string, side: number, from: number, to: number}} o
     *   data/road-body's layersOf's, and the stretch of the line in metres
     * @returns {{layers: Array<{layer: string, sections: Array<{distance: number, outline: number[][]}>, volume: number}>, at: (d: number) => any[], steady: {width: number|null, slope: number|null}, error: string, distance: number|null}}
     *   volume: cubic metres on a straight line; steady: the width and the fall that hold all along the stretch, null for one that changes (P-2197); error: '' or unsaid | flat | many, and where
     */
    function layersOf(events, o) {
      const none = (/** @type {string} */ error, /** @type {number|null} */ distance) => ({ layers: [], at: () => [], steady: { width: null, slope: null }, error, distance });
      for (const side of SIDES) { const x = lineEvents.unsaid(events, side); if (x) return none('unsaid', x.distance); }
      const read = reader(events, o);
      const at = (/** @type {number} */ d) => { const [left, right] = read(d); return road.bodyOf({ left, right, crown: true, side: o.side, layers: o.layers }); };
      const { far, ends } = marksOf(events, o.from, o.to); const got = divided(far, (d) => at(d === o.to ? ends : d)); if (got.error) return none(got.error, got.distance);
      const out = got.out;
      const all = out.map((x) => read(x.d === o.to ? ends : x.d)); const same = (/** @type {number[]} */ list) => (list.every((v) => Math.abs(v - list[0]) < 1e-6) ? list[0] : null);
      // One slope says the crossfall where both sides fall as much, outwards or the same way.
      const falls = all.map(([l, r]) => (Math.abs(Math.abs(l.fall) - Math.abs(r.fall)) < 1e-6 ? Math.abs(l.fall) : NaN)); const turned = all.map(([l, r]) => Math.sign(l.fall) * 3 + Math.sign(r.fall));
      const steady = { width: same(all.map(([l, r]) => l.w + r.w)), slope: same(turned) === null ? null : same(falls) };
      const keep = thinned(out);
      return { at, steady, error: '', distance: null, layers: keep[0].body.map((/** @type {any} */ x, /** @type {number} */ k) => ({ layer: x.layer,
        sections: keep.map((y) => ({ distance: Math.round(y.d * 1e6) / 1e6, outline: y.body[k].outline })), volume: keep.reduce((sum, y, i) => (i ? sum + between(keep[i - 1].body[k].outline, y.body[k].outline) * (y.d - keep[i - 1].d) : 0), 0) })) };
    }
    /**
     * Where something begins, ends or changes at once between two distances: a change at one place has its two sections near each other.
     * @param {any[]} events @param {number} from @param {number} to @param {number[]} [more] other places that have a section @returns {{far: number[], ends: number}} ends: where the last section is read, before a change just there
     */
    function marksOf(events, from, to, more = []) {
      const marks = [from, to].concat(more); let ends = to;
      for (const side of SIDES) for (const kind of lineEvents.KINDS) {
        lineEvents.rowsOf(events, kind, side).forEach((x, i, all) => {
          marks.push(x.distance); if (i && x.transition !== 'LINEAR' && Math.abs(x.value - all[i - 1].value) > 1e-9) { marks.push(x.distance - NEAR); if (x.distance === to) ends = to - 1e-6; }
        });
      }
      const far = marks.filter((d) => d >= from && d <= to).sort((a, b) => a - b).filter((d, i, all) => d === from || d === to ? !i || d !== all[i - 1] : d - from >= 0.01 && to - d >= 0.01 && d - all[i - 1] >= 1e-6);
      // Two changes nearer each other than the core takes are one, the later.
      return { far: far.filter((d, i) => i === far.length - 1 || far[i + 1] - d >= 0.01 || d === from), ends };
    }
    /** Sections at the places given and as many between them as it takes. @param {number[]} far @param {(d: number) => any[]} at the bodies there, each with its outline; none for one that cannot be @returns {{out: Array<{d: number, body: any[]}>, error: string, distance: number|null}} */
    function divided(far, at) {
      const out = /** @type {Array<{d: number, body: any[]}>} */ ([]);
      for (const d of far) { const body = at(d); if (!body.length) return { out, error: 'flat', distance: d }; out.push({ d, body }); }
      /** How far the section midway lies from the middle of the two. @param {any} a @param {any} b @param {any[]} mid */
      const off = (a, b, mid) => Math.max(...mid.flatMap((x, k) => x.outline.map((/** @type {number[]} */ p, /** @type {number} */ i) => Math.max(...[0, 1].map((j) => Math.abs(p[j] - (a.body[k].outline[i][j] + b.body[k].outline[i][j]) / 2))))));
      for (let i = 0; i + 1 < out.length;) {
        const [a, b] = [out[i], out[i + 1]]; const d = (a.d + b.d) / 2; const mid = b.d - a.d > 2 * NEAR ? at(d) : null;
        if (mid && !mid.length) return { out, error: 'flat', distance: d };
        if (!mid || off(a, b, mid) <= OFF) { i += 1; continue; }
        out.splice(i + 1, 0, { d, body: mid });
        if (out.length > MOST) return { out, error: 'many', distance: null };
      }
      return { out, error: '', distance: null };
    }
    /** The sections without those on the way between their neighbours, such as at an event that says what already holds. @param {Array<{d: number, body: any[]}>} out */
    function thinned(out) {
      const said = out.filter((x, i) => { const [a, b] = [out[i - 1], out[i + 1]]; if (!a || !b) return true; const k = (x.d - a.d) / (b.d - a.d);
        return x.body.some((y, n) => y.outline.some((/** @type {number[]} */ p, /** @type {number} */ c) => [0, 1].some((j) => Math.abs(p[j] - (a.body[n].outline[c][j] + (b.body[n].outline[c][j] - a.body[n].outline[c][j]) * k)) > 1e-5))); });
      return said.length < out.length && straight(out, said) ? said : out;
    }
    /** Whether the sections kept still say every one that was taken away. @param {Array<{d: number, body: any[]}>} all @param {Array<{d: number, body: any[]}>} kept */
    function straight(all, kept) {
      return all.every((x) => { const i = kept.findIndex((y) => y.d >= x.d); if (i < 1) return true; const [a, b] = [kept[i - 1], kept[i]]; const k = (x.d - a.d) / (b.d - a.d);
        return x.body.every((y, n) => y.outline.every((/** @type {number[]} */ p, /** @type {number} */ c) => [0, 1].every((j) => Math.abs(p[j] - (a.body[n].outline[c][j] + (b.body[n].outline[c][j] - a.body[n].outline[c][j]) * k)) <= OFF))); });
    }
    /** The mean area of a body between two outlines, whose corners go straight from one to the other. @param {number[][]} a @param {number[][]} b */
    const between = (a, b) => (road.areaOf(a) + 4 * road.areaOf(a.map((p, i) => [(p[0] + b[i][0]) / 2, (p[1] + b[i][1]) / 2])) + road.areaOf(b)) / 6;
    return { has, layersOf, marksOf, divided, thinned, MOST };
  });
})();

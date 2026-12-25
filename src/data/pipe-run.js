// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A run of pipe, duct, cable carrier or cable along points as steps of the core (P-722, P-753): a straight segment (IfcPipeSegment,
 * IfcDuctSegment, IfcCableCarrierSegment, IfcCableSegment) for each stretch, a bend (IfcPipeFitting, IfcDuctFitting, IfcCableCarrierFitting BEND) where
 * two meet, a port at each end of every part with the way of the flow, the ports connected one after the other and, when the run goes
 * on from an open port, to that, and the parts in their system. In IFC2X3, whose elements have no such classes, they are
 * IfcFlowSegment and IfcFlowFitting.
 *
 * A stretch on a level is create_element's lying extrusion and a plumb one its standing. What slopes, and every bend, is its body
 * along a path, a bend with its radius (shape.bend, core 1.62.0), so it is round. A bend lies level, or in one vertical plane, so with
 * a fall the straight stretches take the fall and the bends none; a round profile may also turn sideways and in height at once. A run
 * in one piece (`whole`), as a bent pipe is, is one segment along all its points, whose bends have one radius and take the fall too. Pure: points and sizes in, steps out; metres in the storey's plane, z above the storey.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/pipe-run', [], () => {
    const KINDS = {
      pipe: { segment: 'IfcPipeSegment', fitting: 'IfcPipeFitting', port: 'PIPE' },
      duct: { segment: 'IfcDuctSegment', fitting: 'IfcDuctFitting', port: 'DUCT' },
      cable: { segment: 'IfcCableCarrierSegment', fitting: 'IfcCableCarrierFitting', port: 'CABLECARRIER' },
      wire: { segment: 'IfcCableSegment', fitting: 'IfcCableFitting', port: 'CABLE' },
    };
    /** The systems offered for each kind, by IfcDistributionSystemEnum. */
    const SYSTEMS = { pipe: ['DOMESTICCOLDWATER', 'DOMESTICHOTWATER', 'HEATING', 'CHILLEDWATER', 'SEWAGE', 'STORMWATER', 'DRAINAGE', 'WASTEWATER', 'RAINWATER', 'FIREPROTECTION', 'GAS', 'COMPRESSEDAIR'], duct: ['VENTILATION', 'EXHAUST', 'AIRCONDITIONING'],
      cable: ['ELECTRICAL', 'LIGHTING', 'DATA', 'COMMUNICATION', 'CONTROL', 'SECURITY', 'EARTHING'], wire: ['ELECTRICAL', 'LIGHTING', 'DATA', 'TELEPHONE', 'COMMUNICATION', 'CONTROL', 'SECURITY', 'EARTHING'] };
    /** What a cable carrier is, by its PredefinedType. */
    const CARRIERS = ['CABLETRAYSEGMENT', 'CABLELADDERSEGMENT', 'CABLETRUNKINGSEGMENT', 'CONDUITSEGMENT'];
    /** Which way it flows: the way it is drawn, the other, both, or not said. */
    const FLOWS = ['along', 'against', 'both', 'none'];
    /** A bend's points for the sketch: one for each part of its turn this large, degrees; no turn under a degree is a bend. */
    const STEP = 22.5; const LEAST = 1; const MOST = 150;
    /** The core's shortest stretch of a path, and the share of a straight stretch that a bend may take at each end. */
    const SHORT = 0.0102; const SHARE = 0.45;
    const EPS = 1e-6;
    const tidy = (v) => Math.round(v * 1e6) / 1e6 + 0;
    /** A bend's own points, finer than the rest: its corner lies as far from its ends as its radius says. */
    const fine = (v) => Math.round(v * 1e9) / 1e9 + 0;
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const along = (p, d, l) => [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l];
    const len = (v) => Math.hypot(v[0], v[1], v[2]);
    const unit = (v) => { const l = len(v); return [v[0] / l, v[1] / l, v[2] / l]; };
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const plumb = (d) => Math.hypot(d[0], d[1]) < EPS;
    const deg = (v) => v * 180 / Math.PI;
    /** An error with the key of its text: short (a stretch too short for its bends), sharp (a turn too sharp), twist (sideways and in height at once), turned (a section that would
     * have to turn on its way up). `at`: the point, counted from 0. */
    const fail = (key, at) => Object.assign(new Error(key), { key, at });

    /**
     * The straight stretches and the bends of a run.
     * @param {number[][]} points [x, y, z] @param {{across: number, upright: number, square?: boolean, round?: boolean, bend?: number, fall?: number, whole?: boolean}} o the outer
     *   size sideways and in height, the bends' radius as so many times the size (1.5), the fall of what is not plumb, metres per metre, less than
     *   nothing when it rises on its way (drawn from the outlet), and
     *   whether the run is one piece, whose bends then have the radius of the larger size
     * @returns {Array<{bend: boolean, pts: number[][], path?: number[][], radius?: number}>} in their order, each from where the last ends;
     *   `pts` its line, and for a bend, or a run in one piece with bends, `path` its corners and `radius` its bends'
     */
    function partsOf(points, o) {
      const pts = [];
      for (const p of points) if (!pts.length || len(sub(p, pts[pts.length - 1])) > SHORT) pts.push(p.slice(0, 3));
      // A point on a straight line is none.
      for (let i = 1; i < pts.length - 1;) {
        if (deg(Math.acos(Math.min(1, dot(unit(sub(pts[i], pts[i - 1])), unit(sub(pts[i + 1], pts[i])))))) < LEAST) pts.splice(i, 1); else i++;
      }
      if (pts.length < 2) throw fail('short', 0);
      const dirs = pts.slice(1).map((p, i) => unit(sub(p, pts[i])));
      const lengths = pts.slice(1).map((p, i) => len(sub(p, pts[i])));
      const bends = [];
      for (let i = 1; i < pts.length - 1; i++) {
        const d = dirs[i - 1]; const e = dirs[i];
        const turn = Math.acos(Math.max(-1, Math.min(1, dot(d, e))));
        if (deg(turn) > MOST) throw fail('sharp', i);
        const level = Math.abs(d[2]) < EPS && Math.abs(e[2]) < EPS;
        if (!o.round && !level && !plumb(d) && !plumb(e) && Math.abs(d[0] * e[1] - d[1] * e[0]) > EPS) throw fail('twist', i);
        const tan = Math.tan(turn / 2);
        const reach = o.whole ? (o.bend || 1.5) * Math.max(o.across, o.upright) * tan : Math.max((o.bend || 1.5) * (level ? o.across : o.upright) * tan, 1.2 * SHORT);
        if (reach > SHARE * Math.min(lengths[i - 1], lengths[i])) throw fail('short', i);
        const radius = reach / tan;
        let n = Math.max(1, Math.ceil(deg(turn) / STEP));
        while (n > 1 && radius * Math.tan(turn / 2 / n) < SHORT) n--;
        // The arc's tangents, from the end of one stretch to the start of the next.
        const from = along(pts[i], d, -reach); const inward = unit(sub(e, [d[0] * Math.cos(turn), d[1] * Math.cos(turn), d[2] * Math.cos(turn)]));
        const centre = along(from, inward, radius); const out = radius / Math.cos(turn / 2 / n);
        const arc = [from];
        for (let k = 0; k < n; k++) { const a = (2 * k + 1) * turn / 2 / n; arc.push(along(along(centre, inward, -out * Math.cos(a)), d, out * Math.sin(a))); }
        arc.push(along(pts[i], e, reach));
        bends.push({ arc, corner: pts[i], radius });
      }
      // Up or down between two ways that are not in line, a section that is not as wide as it is high would have to turn on the way.
      if (Math.abs(o.across - o.upright) > EPS || o.square) for (let i = 1; i < dirs.length - 1; i++) {
        const d = dirs[i - 1]; const e = dirs[i + 1];
        if (plumb(dirs[i]) && !plumb(d) && !plumb(e) && Math.abs(d[0] * e[1] - d[1] * e[0]) > EPS && (!o.square || Math.abs(d[0] * e[0] + d[1] * e[1]) > EPS)) throw fail('turned', i);
      }
      const fall = o.fall || 0; let lower = 0; const out = [];
      const down = (p, by = tidy) => [by(p[0]), by(p[1]), by(p[2] - lower)];
      if (o.whole) {
        const path = [down(pts[0])]; const line = [path[0]];
        for (let i = 1; i < pts.length; i++) {
          lower += fall * Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          path.push(down(pts[i]));
          if (bends[i - 1]) line.push(...bends[i - 1].arc.map((p) => down(p))); else line.push(path[i]);
        }
        return [{ bend: false, pts: line, path, radius: bends.length ? tidy(bends[0].radius) : 0 }];
      }
      const last = (i) => bends[i].arc[bends[i].arc.length - 1];
      for (let i = 0; i < dirs.length; i++) {
        const a = i ? last(i - 1) : pts[0]; const b = i < bends.length ? bends[i].arc[0] : pts[pts.length - 1];
        const start = down(a);
        lower += fall * Math.hypot(b[0] - a[0], b[1] - a[1]);
        out.push({ bend: false, pts: [start, down(b)] });
        if (i < bends.length) out.push({ bend: true, pts: bends[i].arc.map((p) => down(p)), path: [bends[i].arc[0], bends[i].corner, last(i)].map((p) => down(p, fine)), radius: fine(bends[i].radius) });
      }
      return out;
    }

    /**
     * The points of a run whose end lies `off` metres from what it goes to, with the plumb stretch nearest where the flow comes from that much
     * longer or shorter, and all beyond it moved along; null when none can take it. @param {number[][]} points @param {number} off @param {boolean} last the last such stretch, else the first
     * @returns {number[][]|null}
     */
    function takenUp(points, off, last) {
      const all = points.slice(1).map((p, i) => i).filter((i) => Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]) < EPS && Math.abs(points[i + 1][2] - points[i][2]) > SHORT);
      if (!all.length) return null; const at = last ? all[all.length - 1] : all[0]; const was = points[at + 1][2] - points[at][2];
      return (was + off) * Math.sign(was) > SHORT ? points.map((p, i) => (i > at ? [p[0], p[1], tidy(p[2] + off)] : p)) : null;
    }

    /**
     * A stack through storeys as steps: a segment on each storey, from its floor to the next one's, with ports connected one to the other, in
     * one system. @param {{parts: Array<{storey: string|null, at: number[], z: number, height: number}>, kind: string, profile: any, flow: string, schema?: string, type?: string|null, typed?: boolean, predefined?: string|null, system?: {name: string, type: string|null}|null, names: any}} o
     *   `parts` from the lowest up, in each storey's own plane; `flow`: along is up
     */
    function stackOf(o) {
      const kind = KINDS[o.kind]; const old = /^IFC2X3/i.test(o.schema || ''); const steps = /** @type {any[]} */ ([]); const made = /** @type {number[]} */ ([]); const ports = /** @type {number[]} */ ([]); const type = o.system && !old ? o.system.type : null;
      for (const p of o.parts) {
        const step = steps.length; made.push(step);
        steps.push({ tool: 'create_element', args: { storey: p.storey, ifc_class: old ? 'IfcFlowSegment' : kind.segment, predefined_type: old ? null : o.predefined || ({ cable: CARRIERS[0], wire: 'CABLESEGMENT' }[o.kind] || 'RIGIDSEGMENT'), type: o.type || null, name: o.names.segment, at: p.at.slice(0, 2).map(tidy), z: tidy(p.z), rotation: 0,
          shape: Object.assign({ x: null, y: null, radius: null, outline: null, wall: null, flange: null, fillet: null, section: null }, o.type && o.typed ? { profile: 'type' } : o.profile, { depth: tidy(p.height), along: 'z' }) } });
        for (const first of [true, false]) {
          ports.push(steps.length);
          steps.push({ tool: 'create_port', args: (/** @type {any[]} */ refs) => ({ element: refs[step], name: (o.flow === 'against' ? !first : first) ? o.names.in : o.names.out, flow_direction: ({ along: first ? 'SINK' : 'SOURCE', against: first ? 'SOURCE' : 'SINK', both: 'SOURCEANDSINK' })[o.flow] || null, predefined_type: old ? null : kind.port, system_type: type, object_type: null, at: [0, 0, first ? 0 : tidy(p.height)] }) });
        }
      }
      for (let i = 1; i < ports.length - 1; i += 2) steps.push({ tool: 'connect_ports', args: (/** @type {any[]} */ refs) => ({ port: refs[ports[i]], other: refs[ports[i + 1]], realizing_element: null, remove: null }) });
      if (o.system && o.system.name) steps.push({ tool: 'set_group', args: (/** @type {any[]} */ refs) => ({ ids: made.map((k) => refs[k]), kind: 'system', name: /** @type {any} */ (o.system).name, predefined_type: type, long_name: null, remove: null }) });
      return { steps, made, ends: [ports[0], ports[ports.length - 1]] };
    }

    /** The outer size of a profile sideways and in height. @param {any} p */
    const sizeOf = (p) => (/^circle/.test(p.profile) ? { across: 2 * p.radius, upright: 2 * p.radius, round: true } : { across: p.x, upright: p.y, square: Math.abs(p.x - p.y) < EPS });

    /**
     * The steps of a run.
     * @param {{points: number[][], kind: 'pipe'|'duct'|'cable'|'wire', profile: any, whole?: boolean, type?: string|null, typed?: boolean, predefined?: string, storey: string|null, bend?: number, fall?: number, flow?: string, schema?: string,
     *   system?: {name: string, type: string|null}|null, start?: any, end?: any, names: {segment: string, bend: string, in: string, out: string}}} o
     *   `profile`: {profile: circle|circle_hollow|rectangle|rectangle_hollow, radius|x, y, wall}; `start`, `end`: the open port the run goes on
     *   from or runs to, by its ref, GlobalId or id; `type` the segments' type, whose own profile they take when `typed`; `predefined` a
     *   cable carrier's kind; `whole` the run in one piece
     * @returns {{steps: Array<{tool: string, args: any}>, parts: any[], ends: Array<{step: number, at: number[]}>}} the steps, whose args may be a function
     *   of the refs the steps before gave; the parts; and the step and place of the run's first and last port
     */
    function stepsOf(o) {
      const kind = KINDS[o.kind]; const old = /^IFC2X3/i.test(o.schema || '');
      const parts = partsOf(o.points, Object.assign({ bend: o.bend, fall: o.fall, whole: o.whole }, sizeOf(o.profile)));
      const steps = []; const made = []; const ports = [];
      const put = (tool, args) => { steps.push({ tool, args }); return steps.length - 1; };
      const shape = (more) => Object.assign({ x: null, y: null, radius: null, outline: null, wall: null, flange: null, fillet: null, section: null }, o.profile, { depth: null, along: null }, more);
      const NONE = { profile: 'type', x: null, y: null, radius: null, wall: null };
      const flow = (first) => ({ along: first ? 'SINK' : 'SOURCE', against: first ? 'SOURCE' : 'SINK', both: 'SOURCEANDSINK' }[o.flow || 'none'] || null);
      const type = o.system && !old ? o.system.type : null;
      /** The way a plumb stretch's profile turns: as the nearest stretch beside it that is not plumb. */
      const turnAt = (i) => {
        for (let k = 1; k < parts.length; k++) for (const j of [i - k, i + k]) {
          const p = parts[j]; if (!p || p.bend) continue;
          const d = sub(p.pts[1], p.pts[0]);
          if (Math.hypot(d[0], d[1]) > EPS) return deg(Math.atan2(d[1], d[0])) + 90;
        }
        return 90;
      };
      for (const [i, part] of parts.entries()) {
        const a = part.pts[0]; const b = part.pts[part.pts.length - 1]; const d = sub(b, a); const run = Math.hypot(d[0], d[1]);
        const cls = old ? (part.bend ? 'IfcFlowFitting' : 'IfcFlowSegment') : part.bend ? kind.fitting : kind.segment;
        const predefined = old ? null : part.bend ? 'BEND' : o.predefined || ({ cable: CARRIERS[0], wire: 'CABLESEGMENT' }[/** @type {string} */ (o.kind)] || 'RIGIDSEGMENT');
        const own = !part.bend && o.type && o.typed ? NONE : {};
        const args = { storey: o.storey, ifc_class: cls, predefined_type: predefined, type: (!part.bend && o.type) || null, name: part.bend ? o.names.bend : o.names.segment, at: null, z: null, rotation: null, shape: /** @type {any} */ (null) };
        let at; let step;
        if (!part.path && Math.abs(d[2]) < EPS) {
          step = put('create_element', Object.assign(args, { at: a.slice(0, 2), z: a[2], rotation: tidy(deg(Math.atan2(d[1], d[0]))), shape: shape(Object.assign({ depth: tidy(run), along: 'x' }, own)) }));
          at = [[0, 0, 0], [tidy(run), 0, 0]];
        } else if (!part.path && run < EPS) {
          const up = d[2] > 0; const l = tidy(Math.abs(d[2]));
          step = put('create_element', Object.assign(args, { at: a.slice(0, 2), z: Math.min(a[2], b[2]), rotation: tidy(turnAt(i)), shape: shape(Object.assign({ depth: l, along: 'z' }, own)) }));
          at = up ? [[0, 0, 0], [0, 0, l]] : [[0, 0, l], [0, 0, 0]];
        } else {
          const path = part.path || part.pts;
          step = put('create_element', Object.assign(args, { shape: shape(Object.assign({ path }, part.radius ? { bend: part.radius } : {}, own)) }));
          // The core lays a path's own x along its first stretch that is not plumb.
          const first = path.slice(1).map((p, k) => sub(p, path[k])).find((v) => Math.hypot(v[0], v[1]) > EPS) || [1, 0, 0];
          const l = Math.hypot(first[0], first[1]); const c = first[0] / l; const s = first[1] / l;
          at = [[0, 0, 0], [tidy(d[0] * c + d[1] * s), tidy(d[1] * c - d[0] * s), tidy(d[2])]];
        }
        made.push(step);
        for (const first of [true, false]) {
          ports.push({ at: first ? a : b, step: put('create_port', (refs) => ({ element: refs[step], name: (o.flow === 'against' ? !first : first) ? o.names.in : o.names.out, flow_direction: flow(first), predefined_type: old ? null : kind.port,
            system_type: type, object_type: null, at: at[first ? 0 : 1] })) });
        }
      }
      const join = (port, other) => put('connect_ports', (refs) => ({ port: port(refs), other: other(refs), realizing_element: null, remove: null }));
      for (let i = 1; i < ports.length - 1; i += 2) join((refs) => refs[ports[i].step], (refs) => refs[ports[i + 1].step]);
      for (const [mine, theirs] of [[ports[0], o.start], [ports[ports.length - 1], o.end]]) if (theirs !== null && theirs !== undefined) join((refs) => refs[mine.step], () => theirs);
      if (o.system && o.system.name) put('set_group', (refs) => ({ ids: made.map((k) => refs[k]), kind: 'system', name: /** @type {any} */ (o.system).name, predefined_type: type, long_name: null, remove: null }));
      return { steps, parts, ends: [ports[0], ports[ports.length - 1]].map((p) => ({ step: p.step, at: p.at })) };
    }

    /**
     * The flow of a run that goes on from open ports: into the run where the port it starts from sends out, out of it where that takes
     * in; the choice made stands where they say nothing. Null when the two ends disagree. @param {string} chosen @param {string|null|undefined} start
     * @param {string|null|undefined} end the ports' FlowDirection @returns {string|null}
     */
    function flowFrom(chosen, start, end) {
      const said = [{ SOURCE: 'along', SINK: 'against', SOURCEANDSINK: 'both' }[start || ''], { SOURCE: 'against', SINK: 'along', SOURCEANDSINK: 'both' }[end || '']].filter(Boolean);
      return !said.length ? chosen : said.length === 2 && said[0] !== said[1] ? null : /** @type {string} */ (said[0]);
    }
    return { KINDS, SYSTEMS, CARRIERS, FLOWS, partsOf, stepsOf, takenUp, stackOf, flowFrom, sizeOf };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What create_run (core 1.148.0, its least turn in the limits since 1.149.0) makes of a run, told apart as the steps it stands for: a segment on each straight stretch, a bend where the
 * path turns, and the ports at its two ends, which have the step's refs in that order. For whoever reads a change set's steps one by one
 * and for a later step that names one of them (ai/many-steps). The bends' room is reckoned as the core does it. Pure; metres in the storey's plane.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/run-steps', ['ai/model-ops'], (modelOps) => {
    const TOOL = 'create_run';
    /** The least turn that is a bend, degrees, from the core's catalogue; at a smaller one the two segments meet as they are. */
    const LEAST = modelOps.LIMITS.min_bend_angle;
    const EPS = 1e-6;
    const PORTS = /** @type {Record<string, string>} */ ({ IfcPipeSegment: 'PIPE', IfcDuctSegment: 'DUCT', IfcCableCarrierSegment: 'CABLECARRIER', IfcCableSegment: 'CABLE' });
    const sub = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a.map((v, i) => v - b[i]);
    const dot = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (/** @type {number[]} */ a, /** @type {number[]} */ b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const unit = (/** @type {number[]} */ v) => { const l = Math.hypot(...v); return l < 1e-12 ? null : v.map((x) => x / l); };
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e9) / 1e9 + 0;
    const points = (/** @type {any} */ op) => (op.path || []).map((/** @type {number[]} */ p) => [p[0], p[1], p[2] || 0]);
    const ways = (/** @type {number[][]} */ pts) => pts.slice(1).map((p, i) => unit(sub(p, pts[i])) || [1, 0, 0]);
    const turnOf = (/** @type {number[]} */ d, /** @type {number[]} */ e) => Math.acos(Math.max(-1, Math.min(1, dot(d, e))));
    /** Whether the run bends at each point between its ends. @param {number[][]} dirs */
    const bendsOf = (dirs) => dirs.slice(1).map((e, i) => turnOf(dirs[i], e) * 180 / Math.PI >= LEAST);

    /** How many refs the step gives: its segments, its bends and its two end ports. @param {any} op */
    const count = (op) => { const dirs = ways(points(op)); return dirs.length + bendsOf(dirs).filter(Boolean).length + 2; };

    /** How much of its stretches each bend takes, metres. @param {any} op @param {number[][]} dirs @param {boolean[]} bends */
    function takesOf(op, dirs, bends) {
      const s = op.shape || {}; const round = s.radius > 0; const half = round ? [s.radius, s.radius] : [(s.x || 0) / 2, (s.y || 0) / 2];
      const level = dirs.find((d) => Math.hypot(d[0], d[1]) > EPS); const l = level ? Math.hypot(level[0], level[1]) : 1;
      let x = level ? [-level[1] / l, level[0] / l, 0] : [0, 1, 0];  // the section's, carried round the bends without twist
      return bends.map((turns, i) => {
        const d = dirs[i]; const e = dirs[i + 1]; const angle = turnOf(d, e); const y = cross(d, x); let take = 0;
        if (turns) {
          const inward = unit(e.map((v, k) => v - Math.cos(angle) * d[k])) || x;
          const reach = round ? half[0] : Math.abs(dot(x, inward)) * half[0] + Math.abs(dot(y, inward)) * half[1];
          take = (op.bend > 0 ? op.bend : Math.round(3 * reach * 1e6) / 1e6) * Math.tan(angle / 2);
        }
        const w = unit(cross(d, e)); const was = x;
        if (w) { const c = dot(d, e); const k = dot(cross(d, e), w); const wx = cross(w, was); x = was.map((v, j) => v * c + wx[j] * k + w[j] * dot(w, was) * (1 - c)); }
        return take;
      });
    }

    /**
     * The steps a create_run stands for, each with its own ref; `run` marks them as its, since what is drawn needs no more following.
     * @param {any} op @returns {any[]}
     */
    function stepsOf(op) {
      const pts = points(op); const refs = op.refs || []; if (pts.length < 2) return [];
      const dirs = ways(pts); const bends = bendsOf(dirs); const takes = [0, ...takesOf(op, dirs, bends), 0]; const n = dirs.length;
      const { path: _path, bend: _bend, bend_type: bendType, flow, system_type: system, from_port: from, to_port: to, refs: _refs, tool: _tool, shape, ...own } = op;
      const legs = dirs.map((d, i) => [pts[i].map((v, k) => tidy(v + d[k] * takes[i])), pts[i + 1].map((v, k) => tidy(v - d[k] * takes[i + 1]))]);
      const out = legs.map((path, i) => Object.assign({}, own, { tool: 'create_element', shape: Object.assign({}, shape, { path }), ref: refs[i] || null, run: TOOL }));
      let at = n;
      bends.forEach((turns, i) => { if (turns) out.push({ tool: 'create_fitting', kind: 'bend', segments: [refs[i], refs[i + 1]], name: op.name, type: bendType, ref: refs[at++] || null, app: op.app, run: TOOL }); });
      for (const first of [true, false]) {
        const leg = legs[first ? 0 : n - 1]; const d = sub(leg[1], leg[0]);
        out.push({ tool: 'create_port', element: refs[first ? 0 : n - 1], name: first ? 'Start' : 'End', flow_direction: ({ along: first ? 'SINK' : 'SOURCE', against: first ? 'SOURCE' : 'SINK', both: 'SOURCEANDSINK' })[String(flow)] || null,
          predefined_type: PORTS[op.ifc_class] || null, system_type: system || null, at: first ? [0, 0, 0] : [tidy(Math.hypot(d[0], d[1])), 0, tidy(d[2])], ref: refs[at++] || null, app: op.app, run: TOOL });
      }
      for (const [k, other] of [[2, from], [1, to]]) if (other !== null && other !== undefined) out.push({ tool: 'connect_ports', port: refs[refs.length - Number(k)], other, app: op.app, run: TOOL });
      return out;
    }
    return { TOOL, count, stepsOf };
  });
})();

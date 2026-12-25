// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The pipes, ducts and cable carriers that a new run may branch off from (P-1598): the file's own (analysis/network-flow `segments`)
 * and those that the change set makes, where its steps leave them, and the tees among them, whose free side makes a cross.
 *
 * What a step does to a segment is followed for a cut, for what is put in it and for a tee, a cross and a transition; one that is
 * changed in another way is `loose`: where it runs now is the core's to say. Pure; metres in the storey's plane, z over the storey.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/run-net', ['ai/many-steps', 'data/run-line'], (many, runLine) => {
    /**
     * @typedef {{id: string, ids: string[], kind: string, line: {length: number, stretches: Array<{a: number[], b: number[], from: number, to: number}>, side?: number[]}|null, across: number, upright: number, round: boolean,
     *   hollow: boolean, flow: ''|'along'|'against'|'both', system: string, named: string, storey: string|null, ends?: string[], loose?: boolean}} Segment
     *   `ends`: the ports at its two ends
     * @typedef {{id: string, segs: string[]}} Joint a fitting of three segments
     */
    const EPS = 1e-6; const RAD = Math.PI / 180;
    /** The ways a tee's branch may leave the run, as the most its cosine is (30 to 150 degrees), and how straight a line is one. */
    const SLANT = Math.cos(30 * RAD); const STRAIGHT = 0.9999;
    /** The core's least length of a segment. */
    const LEAST = 0.011;
    const PORTS = /** @type {Record<string, string>} */ ({ Pipe: 'PIPE', Duct: 'DUCT', CableCarrier: 'CABLECARRIER', Cable: 'CABLE' });
    /** The same by the kind of a type, which is what says it of an IfcFlowSegment in IFC2X3. */
    const TYPED = /** @type {Record<string, string>} */ ({ pipe_segment: 'PIPE', duct_segment: 'DUCT', cable_carrier_segment: 'CABLECARRIER', cable_segment: 'CABLE' });
    /** What flows into its main and not out of it. */
    const GATHERED = ['SEWAGE', 'STORMWATER', 'DRAINAGE', 'WASTEWATER', 'RAINWATER', 'EXHAUST'];
    const SPREAD = ['DOMESTICCOLDWATER', 'DOMESTICHOTWATER', 'VENTILATION', 'AIRCONDITIONING', 'GAS', 'FIREPROTECTION', 'COMPRESSEDAIR'];
    /** Steps that name an element and leave its form and place as they are. */
    const STILL = /^(set_|define_|assign$|connect_ports$|create_port$|edit_port$|nest_elements$|insulate|create_covering|add_to_assembly$|create_property|update_property)/;
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e6) / 1e6 + 0;
    const sub = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a.map((v, i) => v - b[i]);
    const on = (/** @type {number[]} */ a, /** @type {number[]} */ d, /** @type {number} */ l) => a.map((v, i) => v + d[i] * l);
    const dot = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const len = (/** @type {number[]} */ v) => Math.hypot(v[0], v[1], v[2]);
    const unit = (/** @type {number[]} */ v) => { const l = len(v) || 1; return v.map((x) => x / l); };
    /** The way a stretch runs. @param {{a: number[], b: number[]}} x */
    const wayOf = (x) => unit(sub(x.b, x.a));
    const cross = (/** @type {number[]} */ a, /** @type {number[]} */ b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    /** The profile's x across a stretch of a line, carried along it without twist from its first one, as the core does; null when that is not known. @param {any} line @param {number} n which stretch @returns {number[]|null} */
    function sideAt(line, n) {
      if (!line.side) return null; let x = line.side; let was = wayOf(line.stretches[0]);
      for (let i = 0; i <= n; i++) {
        const d = wayOf(line.stretches[i]); const turn = cross(was, d); const s = len(turn);
        if (s > 1e-9) { const w = turn.map((v) => v / s); const c = dot(was, d); const wx = cross(w, x); const k = dot(w, x) * (1 - c); x = x.map((/** @type {number} */ v, /** @type {number} */ j) => v * c + wx[j] * s + w[j] * k); }
        const off = dot(x, d); x = unit(x.map((/** @type {number} */ v, /** @type {number} */ j) => v - d[j] * off)); was = d;
      }
      return x;
    }
    /** The profile's x across the first stretch of a path that create_element draws: level and toward the left, for a plumb one as the next that is not. @param {number[][]} pts */
    function sideOfPath(pts) {
      for (let i = 1; i < pts.length; i++) { const d = sub(pts[i], pts[i - 1]); const l = Math.hypot(d[0], d[1]); if (l > EPS * len(d)) return [-d[1] / l + 0, d[0] / l + 0, 0]; }
      return [0, 1, 0];
    }
    /** The line through corners whose bends have a radius. @param {number[][]} pts @param {number} [bend] */
    function lineThrough(pts, bend = 0) {
      const ways = pts.slice(1).map((p, i) => unit(sub(p, pts[i]))); const turns = ways.slice(1).map((d, i) => Math.acos(Math.max(-1, Math.min(1, dot(d, ways[i])))));
      const take = (/** @type {number} */ i) => (i > 0 && i < pts.length - 1 ? bend * Math.tan(turns[i - 1] / 2) : 0); const stretches = []; let done = 0;
      for (let i = 0; i < ways.length; i++) {
        const a = on(pts[i], ways[i], take(i)); const b = on(pts[i + 1], ways[i], -take(i + 1)); const l = len(sub(b, a));
        stretches.push({ a, b, from: done, to: done + l }); done += l + (i < turns.length ? bend * turns[i] : 0);
      }
      return { length: done, stretches };
    }
    /** The part of a line from one length to another. @param {any} line @param {number} from @param {number} to */
    function part(line, from, to) {
      const kept = (/** @type {any} */ x) => x.to > from + EPS && x.from < to - EPS; const first = line.stretches.findIndex(kept); const side = first < 0 ? null : sideAt(line, first);
      const stretches = line.stretches.filter(kept).map((/** @type {any} */ x) => {
        const d = wayOf(x); const f = Math.max(from, x.from); const e = Math.min(to, x.to);
        return { a: on(x.a, d, f - x.from), b: on(x.a, d, e - x.from), from: f - from, to: e - from };
      });
      return Object.assign({ length: to - from, stretches }, side ? { side } : {});
    }
    /** The outer size of a shape's profile. @param {any} s */
    const sizeOf = (s) => (/^circle/.test(s.profile) ? { across: 2 * s.radius, upright: 2 * s.radius, round: true, hollow: s.profile === 'circle_hollow' } : { across: s.x, upright: s.y, round: false, hollow: s.profile === 'rectangle_hollow' });
    /** A create_element step's line, null for a body without one. @param {any} op */
    function lineOfStep(op) {
      const s = op.shape; if (!s) return null;
      if (Array.isArray(s.path)) { const pts = s.path.map((/** @type {number[]} */ p) => [p[0], p[1], p[2] || 0]); return Object.assign(lineThrough(pts, s.bend || 0), { side: sideOfPath(pts) }); }
      if (!Array.isArray(op.at) || !(s.depth > 0)) return null;
      const a = [op.at[0], op.at[1], Number(op.z) || 0]; const turn = (Number(op.rotation) || 0) * RAD;
      const [c, d] = [Math.cos(turn), Math.sin(turn)]; return Object.assign(lineThrough([a, s.along === 'x' ? [a[0] + c * s.depth, a[1] + d * s.depth, a[2]] : [a[0], a[1], a[2] + s.depth]]), { side: s.along === 'x' ? [-d, c, 0] : [c, d, 0] });
    }
    /** How much of the run a tee takes to each side of its branch, when no length is given (the core's rule). @param {any} run @param {any} branch @param {number} cos */
    function reachOf(run, branch, cos) {
      const sin = Math.sqrt(Math.max(0.01, 1 - cos * cos)); const hb = branch.across / 2; const least = hb / sin + (run.across / 2) * Math.abs(cos) / sin;
      return least + Math.max(0.02, hb / 2);
    }

    /**
     * The segments and the tees as the steps leave them. @param {Segment[]} segs the file's @param {Joint[]} joints @param {any[]} ops the change set's steps
     * @param {(ref: string) => any} [typeOf] a type chosen for a segment, {kind, sizes}: it takes the sizes' profile, and the kind says what an IfcFlowSegment is
     * @returns {{segs: Segment[], joints: Joint[], put: Map<string, {at: number[], along: number[], side: number[]|null}>}} put: where what is put in a segment lies, by its id: its middle, the segment's way there and the profile's x
     */
    function after(segs, joints, ops, typeOf = () => null) {
      const list = segs.map((x) => Object.assign({}, x)); let tees = joints.map((x) => Object.assign({}, x)); const of = new Map(); const long = new Map(); const put = new Map();
      for (const x of list) for (const id of x.ids) of.set(String(id), x);
      const at = (/** @type {any} */ id) => of.get(String(id)) || null;
      const cut = (/** @type {Segment} */ x, /** @type {number} */ where, /** @type {number} */ gap, /** @type {string} */ ref) => {
        if (!x.line) return; const whole = x.line;
        // A tee at the segment's far end hangs on the new part.
        tees = tees.map((j) => { const k = j.segs.findIndex((id) => x.ids.includes(id)); const other = k < 0 ? null : j.segs.map(at).find((y) => y && y !== x && y.line); if (!other) return j; const p = nearest(x, other); const [a, b] = endsOf(x); return len(sub(a, p)) <= len(sub(b, p)) ? j : { id: j.id, segs: j.segs.map((id, i) => (i === k ? ref : id)) }; });
        const new1 = Object.assign({}, x, { id: ref, ids: [ref], line: part(whole, where + gap / 2, whole.length) });
        if (x.ends) { new1.ends = ['', x.ends[1]]; x.ends = [x.ends[0], '']; }
        x.line = part(whole, 0, where - gap / 2); list.push(new1); of.set(ref, new1);
      };
      /** A segment's end nearest a point brought so far from it along its own way. */
      const back = (/** @type {Segment|null} */ x, /** @type {number[]} */ p, /** @type {number} */ far) => {
        if (!x || !x.line) return; const { a } = x.line.stretches[0]; const b = x.line.stretches[x.line.stretches.length - 1].b; const da = len(sub(a, p)); const db = len(sub(b, p));
        const from = da < db ? far - da : 0; const to = da < db ? x.line.length : x.line.length - (far - db);
        // Brought nearer, the line is longer than it was: only what it loses is followed, a little is as good as nothing.
        if (to - from > LEAST) x.line = part(x.line, Math.max(0, from), Math.min(x.line.length, to));
      };
      for (const op of many.each(ops)) {
        if (!op) continue;
        if (op.tool === 'create_element' && op.ref) {
          const cls = /^Ifc(Pipe|Duct|CableCarrier|Cable|Flow)Segment$/.exec(String(op.ifc_class)); const s = op.shape || {};
          if (!cls) { const l = s.along === 'x' && s.depth > 0 ? s.depth : s.along === 'z' && s.profile === 'rectangle' ? s.x : op.type ? long.get(String(op.type)) : 0; if (l) long.set(String(op.ref), l); continue; }
          const own = s.profile === 'type' ? (typeOf(String(op.type)) || {}).sizes : s; const line = lineOfStep(op); if (!own || !line || !/^(circle|rectangle)/.test(String(own.profile))) continue;
          const x = Object.assign({ id: String(op.ref), ids: [String(op.ref)], kind: PORTS[cls[1]] || (op.type && TYPED[(typeOf(String(op.type)) || {}).kind]) || '', line, flow: /** @type {any} */ (''), system: '', named: '', storey: op.storey || null }, sizeOf(own)); list.push(x); of.set(x.id, x);
        } else if (op.tool === 'define_type_from_element' && op.ref && long.has(String(op.id))) long.set(String(op.ref), long.get(String(op.id)));
        else if (op.tool === 'create_port' && at(op.element) && Array.isArray(op.at)) {
          const x = at(op.element); const first = Math.hypot(...op.at) < EPS;
          x.flow = { SINK: first ? 'along' : 'against', SOURCE: first ? 'against' : 'along', SOURCEANDSINK: 'both' }[String(op.flow_direction)] || x.flow; x.system = op.system_type || x.system; x.kind = x.kind || op.predefined_type || '';
          if (op.ref) { const ends = (x.ends || ['', '']).slice(); const k = first ? 0 : 1; ends[k] = ends[k] || String(op.ref); x.ends = ends; }
        } else if (op.tool === 'edit_port' && op.flow_direction) {
          // Along a run the others turn too; which of them is the core's to say.
          const x = list.find((y) => (y.ends || []).includes(String(op.port))); if (op.along) for (const y of list) y.flow = '';
          if (x) { const first = /** @type {string[]} */ (x.ends)[0] === String(op.port); x.flow = /** @type {any} */ ({ SINK: first ? 'along' : 'against', SOURCE: first ? 'against' : 'along', SOURCEANDSINK: 'both' })[String(op.flow_direction)] || ''; }
        } else if (op.tool === 'set_group' && op.kind === 'system' && !op.remove) for (const id of op.ids || []) { const x = at(id); if (x) { x.named = x.named && x.named !== op.name ? '' : op.name || ''; x.system = x.system || op.predefined_type || ''; } }
        else if (op.tool === 'split_segment' && at(op.id) && op.ref) cut(at(op.id), Number(op.at), Number(op.gap) || 0, String(op.ref));
        else if (op.tool === 'insert_in_segment' && at(op.id) && op.ref) {
          const { line } = at(op.id); const k = line ? line.stretches.findIndex((/** @type {any} */ y) => Number(op.at) >= y.from - EPS && Number(op.at) <= y.to + EPS) : -1;
          if (k >= 0) { const y = line.stretches[k]; const along = wayOf(y); put.set(String(op.element), { at: on(y.a, along, Number(op.at) - y.from), along, side: sideAt(line, k) }); }
          if (long.has(String(op.element))) cut(at(op.id), Number(op.at), long.get(String(op.element)), String(op.ref)); else { cut(at(op.id), Number(op.at), 0, String(op.ref)); at(op.id).loose = at(op.ref).loose = true; }
        } else if (op.tool === 'create_fitting' && Array.isArray(op.segments)) {
          const all = op.segments.map(at); const branches = op.kind === 'cross' ? 2 : 1;
          if (op.kind === 'cap' || op.run) continue; // a run's own bends (create_run): its segments end where they are drawn already
          if ((op.kind === 'tee' || op.kind === 'cross') && all.every((/** @type {any} */ x) => x && x.line) && all.length === branches + 2) {
            const [run] = all; const foot = footOf(all[0], all[1]);
            for (const b of all.slice(2)) {
              const d = outward(b, foot); const e = outward(run, foot); const cos = dot(d.way, e.way); const reach = op.length ? op.length / 2 : reachOf(run, b, cos);
              back(b, foot, run.across / 2 + Math.max(0.001, reach - b.across / 2)); if (b === all[2]) for (const x of all.slice(0, 2)) back(x, foot, reach);
            }
            if (op.kind === 'tee' && op.ref) tees.push({ id: String(op.ref), segs: op.segments.map(String) });
          } else if (op.kind === 'transition' && op.length > 0 && all[0] && all[1] && all[0].line && all[1].line) { const p = nearest(all[0], all[1]); back(all[1], p, op.length); } else for (const x of all) if (x) x.loose = true;
        } else if (op.tool === 'delete_elements') {
          const gone = new Set((op.ids || []).map(String));
          for (const id of gone) { const x = of.get(id); if (x) { list.splice(list.indexOf(x), 1); for (const k of x.ids) of.delete(String(k)); } }
          tees = tees.filter((x) => !gone.has(x.id));
        } else if (op.tool === 'set_run_fall' || (op.tool === 'resize_run' && op.extent && op.extent !== 'given')) for (const x of list) x.loose = true; // how far they reach is the core's to say
        else if (!STILL.test(op.tool)) for (const id of [op.id].concat(op.ids || [])) { const x = id === undefined || id === null ? null : at(id); if (x) x.loose = true; }
      }
      return { segs: list, joints: tees, put };
    }
    /** The end of a segment nearest a point and its way out there. @param {Segment} x @param {number[]} p */
    function outward(x, p) {
      const all = /** @type {any} */ (x.line).stretches; const first = all[0]; const last = all[all.length - 1];
      return len(sub(first.a, p)) <= len(sub(last.b, p)) ? { at: first.a, way: wayOf(first).map((v) => -v) } : { at: last.b, way: wayOf(last) };
    }
    const endsOf = (/** @type {Segment} */ x) => { const all = /** @type {any} */ (x.line).stretches; return [all[0].a, all[all.length - 1].b]; };
    /** The end of the first that lies nearest the second. @param {Segment} x @param {Segment} y */
    const nearest = (x, y) => endsOf(x).flatMap((p) => endsOf(y).map((q) => ({ p, far: len(sub(p, q)) }))).sort((a, b) => a.far - b.far)[0].p;
    /** Halfway between the nearest ends of a run's two parts. @param {Segment} x @param {Segment} y */
    const footOf = (x, y) => { const p = nearest(x, y); const q = nearest(y, x); return p.map((v, i) => (v + q[i]) / 2); };

    /**
     * A tee's run and branch, by which two of its segments lie in one line; null for another fitting of three. @param {Joint} joint @param {Segment[]} segs
     * @returns {{id: string, at: number[], run: Segment[], branch: Segment, free: number[]}|null} `at`: where the three meet; `free`: the way out opposite the branch
     */
    function teeOf(joint, segs) {
      const all = joint.segs.map((id) => segs.find((x) => x.ids.includes(id))); if (all.length !== 3 || !all.every((x) => x && x.line && !x.loose)) return null;
      const three = /** @type {Segment[]} */ (all);
      for (const [i, j, k] of [[0, 1, 2], [0, 2, 1], [1, 2, 0]]) {
        const mid = footOf(three[i], three[j]); const a = outward(three[i], mid); const b = outward(three[j], mid);
        if (dot(a.way, b.way) > -STRAIGHT) continue;
        const c = outward(three[k], mid); const cos = dot(a.way, c.way); if (Math.abs(cos) > SLANT + 1e-6) continue;
        // Where the branch's line meets the run's.
        const w = sub(c.at, a.at); const t = (dot(w, a.way) - cos * dot(w, c.way)) / (1 - cos * cos);
        return { id: joint.id, at: on(a.at, a.way, t).map(tidy), run: [three[i], three[j]], branch: three[k], free: c.way.map(tidy) };
      }
      return null;
    }

    /**
     * What a point of the plan lies on: a segment, nearest the height given. @param {Segment[]} segs @param {number[]} q @param {number} z @param {number} [reach] how far beside it still counts
     * @returns {{seg: Segment, at: number[], far: number, along: number[], side: number[]|null, beside: number}|null} the point on its line, how far along that is, the way it runs there and the profile's x
     */
    function under(segs, q, z, reach = 0.02) {
      let best = /** @type {any} */ (null);
      for (const seg of segs) for (const [n, x] of (seg.line ? seg.line.stretches : []).entries()) {
        const v = sub(x.b, x.a); const flat = v[0] * v[0] + v[1] * v[1]; const l = x.to - x.from; if (l < EPS) continue;
        const plumb = flat < 1e-4 * l * l; const low = Math.min(x.a[2], x.b[2]); const high = Math.max(x.a[2], x.b[2]);
        const t = plumb ? (Math.min(high, Math.max(low, z)) - x.a[2]) / v[2] : ((q[0] - x.a[0]) * v[0] + (q[1] - x.a[1]) * v[1]) / flat; if (t < 0 || t > 1) continue;
        const at = on(x.a, v, t); const beside = Math.hypot(at[0] - q[0], at[1] - q[1]); if (beside > Math.max(reach, seg.across / 2 + 0.005)) continue;
        const off = Math.abs(at[2] - z);
        if (!best || off < best.off - 0.001 || (off < best.off + 0.001 && beside < best.beside)) best = { seg, at: at.map(tidy), far: x.from + t * l, along: unit(v), side: sideAt(seg.line, n), beside, off };
      }
      return best;
    }

    /** What a segment of a system is to its branch: SOURCE when the branch takes from it, SINK when it gives to it, '' when nothing says. @param {string} system */
    const flowAt = (system) => (GATHERED.includes(system) ? 'SINK' : SPREAD.includes(system) ? 'SOURCE' : '');

    /**
     * The steps that join a run's own segment to what it begins or ends at. @param {any} to {seg, far} or {tee} @param {(refs: any[]) => any} mine the run's segment there
     * @param {{tee: string, cross: string}} names @param {number} n how many steps there are before these
     */
    function stepsTo(to, mine, names, n) {
      const fit = (/** @type {string} */ kind, /** @type {any} */ segments) => ({ tool: 'create_fitting', args: (/** @type {any[]} */ refs) => ({ kind, segments: segments(refs), radius: null, length: null, name: names[/** @type {'tee'|'cross'} */ (kind)], type: null, predefined_type: null }) });
      // The tee gives way to the cross: the person draws the second branch from it, and is asked about the deletion again before the steps are approved.
      if (to.tee) return [{ tool: 'delete_elements', args: { ids: [to.tee.id], confirm: true } }, fit('cross', (/** @type {any[]} */ refs) => [to.tee.run[0].id, to.tee.run[1].id, to.tee.branch.id, mine(refs)])];
      return [{ tool: 'split_segment', args: { id: to.seg.id, at: tidy(to.far), gap: null } }, fit('tee', (/** @type {any[]} */ refs) => [to.seg.id, refs[n], mine(refs)])];
    }
    /** The length of a transition between two sizes in one line. @param {any} a @param {any} b */
    const changeOf = (a, b) => tidy(Math.max(0.1, 4 * Math.max(Math.abs(a.across - b.across), Math.abs(a.upright - b.upright)) / 2));
    /** Whether two sections are one. @param {any} a @param {any} b */
    const alike = (a, b) => !!a.round === !!b.round && Math.abs(a.across - b.across) < 0.001 && Math.abs(a.upright - b.upright) < 0.001;
    return { SLANT, LEAST, after, teeOf, under, outward, flowAt, reachOf, stepsTo, changeOf, alike, lineThrough, lineOf: runLine.lineOf };
  });
})();

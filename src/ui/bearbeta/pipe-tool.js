// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Bygg's Rör, kanal och kabelstege (P-722, P-753), one of ui/bearbeta/build-tools' tools: clicks along the run in plan or 3D, and the last point again,
 * Enter or Klar makes it: straight segments, a bend where two meet, a port at each end connected to the next, and the system
 * (data/pipe-run gives the steps). They are one change, which Ångra steg takes back whole.
 *
 * Höjd over the storey is the run's middle. Changed between two clicks, the run goes straight up or down at the last point and on at
 * the new height. An open port of the model, or of a run made just before, is snapped to: a run begun there takes its kind, system,
 * height and flow from it and is connected; a run that comes to one ends there, connected.
 *
 * Fall (P-1599) is counted from the outlet, which keeps its height: the run rises from there against the flow, and where both its ends are
 * held, a plumb stretch takes up the difference. Stam genom våningar makes a stack at one click, a segment on each storey.
 *
 * Hitta väg (P-429, analysis/route) takes only the two ends and proposes up to three ways past the model's elements, drawn before
 * anything is made; the one accepted becomes the run, with the same steps.
 *
 * A click on a pipe, a duct or a cable carrier of the same kind branches off from it, and a run may end on one (P-1598, data/run-net): the
 * pipe is cut there and a tee put in, or a cross where a tee stands already and the run goes out opposite its branch. A run that goes on from
 * an open port with another size gets a transition, and with Lock i öppna ändar what is left open is closed.
 *
 * A cable branches off in a box put in the other cable (IfcJunctionBox, data/cable-joint) or in a joint of its own (IfcCableFitting), as
 * Förgrening says (P-1783). With Isolering a pipe or a duct is insulated as it is made, in the same Ångra (P-1770, ui/bearbeta/insulate-tool).
 *
 * Böjar says whether the bends are parts of their own or the run is one piece, bent; a type of the segments' class is chosen under Typ,
 * and one with a profile gives the size.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/pipe-tool', ['ui/base', 'ui/basic', 'data/pipe-run', 'analysis/route', 'data/port-uses', 'data/run-net', 'data/cable-joint', 'ai/model-ops', 'ai/many-steps'], (base, basic, run, route, portUses, runNet, cableJoint, catalogue, many) => {
    const { t, h, i18n } = base;
    /** A click this near an open port in plan, in metres, is on it; ends this near each other in height meet. */
    const ON = 0.005; const MEET = 0.001;
    const SECTIONS = ['round', 'square'];
    /** Whether the bends are fittings of their own, or the run one bent piece. */
    const BENDS = ['parts', 'whole'];
    /** The kind of type of each run's segments. */
    const TYPE_KIND = { pipe: 'pipe_segment', duct: 'duct_segment', cable: 'cable_carrier_segment', wire: 'cable_segment' };
    /** The profiles a type may give a run. */
    const RUN_PROFILES = ['circle', 'circle_hollow', 'rectangle', 'rectangle_hollow'];
    /** What Kabelstege makes until another is chosen under Utförande (G592). */ const LADDER = 'CABLELADDERSEGMENT';
    /** The way a run's port of a kind draws it. */
    const KIND_OF = Object.fromEntries(Object.entries(run.KINDS).map(([kind, x]) => [x.port, kind]));
    /** How the run is drawn, and what a way found may pass. */
    const WAYS = ['points', 'auto', 'riser']; const THROUGH = ['none', 'walls', 'all'];
    /** What a cable branches off in. */
    const JOINTS = ['box', 'fitting'];
    /** What falls by itself: a way found for it never rises, and may turn 45°. */
    const DRAINS = ['SEWAGE', 'STORMWATER', 'DRAINAGE', 'WASTEWATER', 'RAINWATER'];
    /** The choices that a run's open ends keep for the one who goes on from them. */
    const SIZES = ['pipeSize', 'pipeWall', 'section', 'diameter', 'width', 'height', 'ductWall', 'trayWidth', 'trayHeight', 'trayWall', 'conduitSize', 'conduitWall', 'wireSize', 'carrier', 'types', 'name'];
    /** Whether a way in plan goes along another, or is plumb. */
    const ALONG = 0.9998; const plumb = (/** @type {number[]} */ d) => Math.hypot(d[0], d[1]) < 0.01; const level = (/** @type {number[]} */ d) => Math.abs(d[2]) < 0.01;
    const tidy = (v) => Math.round(v * 1e6) / 1e6 + 0;
    const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const plus = (a, b) => a.map((v, i) => v + b[i]); const minus = (a, b) => a.map((v, i) => v - b[i]);
    const cap = (x) => x.charAt(0) + x.slice(1).toLowerCase();

    /**
     * @param {{s: any, addAll: (steps: any[]) => boolean, options: any, storeyArg: () => string|null, toStorey: (p: number[]) => number[], toModel: (p: number[]) => number[], num: Function,
     *   textField: Function, render: () => void}} kit `toStorey`: a point of the model as [x, y] in the storey's plane and z over the storey; `toModel` the other way
     */
    function create(kit) {
      const { s } = kit;
      const st = { kind: 'pipe', section: 'round', pipeSize: 0.05, pipeWall: 0.002, diameter: 0.2, width: 0.4, height: 0.2, ductWall: 0.001, trayWidth: 0.3, trayHeight: 0.06, trayWall: 0.0015, wireSize: 0.01, conduitSize: 0.02, conduitWall: 0.0015, carrier: LADDER, bends: 'parts', types: /** @type {Record<string, string>} */ ({}), z: 2.5, fall: 0, bend: 1.5, flow: 'along', name: '', type: '', way: 'points', through: 'none', clearance: 0.05, branch: true, joint: 'box', boxSize: 0.08, cap: false, insulate: 0, wool: '', low: '', high: '', foot: 0, top: 1 };
      /** Whether the person has chosen what to draw: a run then begins only at a port of that kind (G591); else it takes the port's. */ let picked = false;
      /** The ways proposed: to where, to which port, and the one shown, whose points are the chain. @type {any} */
      let prop = null;
      /** The runs made in the change set, as lines in the model's coordinates, for the next way to keep from. @type {any[]} */
      let runs = [];
      /** The run being drawn goes on from this port. @type {any} */
      let start = null;
      /** The ends of the runs made with the tool, open as long as their step is in the change set and nothing is connected to it. @type {any[]} */
      let made = [];
      /** The types of the segments' class, and the one chosen. */
      const own = (g) => Object.fromEntries(['profile', 'x', 'y', 'radius', 'wall'].filter((k) => g[k]).map((k) => [k, g[k]]));
      const typesOf = () => (kit.options.types ? kit.options.types() || [] : []).filter((x) => x && x.ref && x.kind === TYPE_KIND[st.kind]);
      const typed = () => typesOf().find((x) => x.ref === st.types[st.kind]) || null;
      /** The profile the type chosen gives, null when it has none. */
      const given = () => { const x = typed(); return x && x.sizes && RUN_PROFILES.includes(x.sizes.profile) ? x.sizes : null; };
      /** A cable carrier that is a tube: round, as a pipe is. */
      const conduit = () => st.kind === 'cable' && st.carrier === 'CONDUITSEGMENT';
      /** A run in one piece, as a cable always is. */
      const whole = () => st.bends === 'whole' || st.kind === 'wire';
      const round = () => { const g = given(); return g ? /^circle/.test(g.profile) : st.kind === 'pipe' || st.kind === 'wire' || conduit() || (st.kind === 'duct' && st.section === 'round'); };
      const sizes = () => (given() ? own(given()) : conduit() ? { profile: 'circle_hollow', radius: tidy(st.conduitSize / 2), wall: st.conduitWall } : st.kind === 'wire' ? { profile: 'circle', radius: tidy(st.wireSize / 2) } : st.kind === 'cable' ? { profile: 'rectangle_hollow', x: st.trayWidth, y: st.trayHeight, wall: st.trayWall } : st.kind === 'pipe' ? { profile: 'circle_hollow', radius: tidy(st.pipeSize / 2), wall: st.pipeWall } : round() ? { profile: 'circle_hollow', radius: tidy(st.diameter / 2), wall: st.ductWall }
        : { profile: 'rectangle_hollow', x: st.width, y: st.height, wall: st.ductWall });

      /** What the tool itself has put as size and name, so that a value the person has given is told from it. */
      const put = { pipeSize: st.pipeSize, name: '' };
      /** The ports of what the change set makes on the storey, read anew when its steps change. @type {{ops: any[], n: number, last: any, storey: any, list: any[]}|null} */
      let waits = null;
      function waiting(/** @type {any[]} */ ops) {
        const storey = kit.storeyArg(); const last = ops[ops.length - 1];
        if (!waits || waits.ops !== ops || waits.n !== ops.length || waits.last !== last || waits.storey !== storey) waits = { ops, n: ops.length, last, storey, list: portUses.waiting(ops, kit.options.pieceTypes ? kit.options.pieceTypes() : []).filter((p) => p.storey === storey) };
        return waits.list;
      }
      /** The open ports the run can go on from: the model's and the change set's, in the storey's plane. */
      function ports() {
        const ops = (kit.options.ops ? kit.options.ops() : null) || [];
        const taken = new Set(ops.filter((o) => o && o.tool === 'connect_ports' && !o.remove).flatMap((o) => [String(o.port), String(o.other)]));
        const refs = new Set(ops.map((o) => o && o.ref).filter(Boolean));
        const place = (list) => list.map((p) => { const at = kit.toStorey(p.at); return Object.assign({}, p, { at, dir: p.dir ? minus(kit.toStorey(plus(p.at, p.dir)), at) : null }); });
        made = made.filter((p) => refs.has(p.id)); runs = runs.filter((r) => refs.has(r.ref));
        const given = (s.given || []).filter((/** @type {any} */ p) => refs.has(p.id));
        return place(made.concat(given, ((kit.options.openPorts ? kit.options.openPorts() : null) || []).map((p) => ({ id: p.guid, at: p.at, dir: p.dir, flow: p.flow, system: p.system, kind: p.kind, named: p.named, measures: p.measures, toilet: isToilet(p) }))))
          .concat(waiting(ops).map((p) => Object.assign({ toilet: p.predefined === 'TOILETPAN' }, p))).filter((p) => !taken.has(String(p.id)));
      }
      /** A sanitary terminal with cold water and no hot: the file read says no kind of its type. @param {any} p */
      const isToilet = (p) => !!p.beside && /^IfcSanitaryTerminal$/i.test(p.owner.typ) && p.beside.includes('DOMESTICCOLDWATER') && !p.beside.includes('DOMESTICHOTWATER');
      /** The pipes to branch off from and the tees among them, read anew when the steps or the file change. @type {any} */
      let mains = null;
      function net() {
        const ops = (kit.options.ops ? kit.options.ops() : null) || []; const storey = kit.storeyArg(); const last = ops[ops.length - 1]; const file = (kit.options.runs ? kit.options.runs() : null) || null;
        if (!mains || mains.ops !== ops || mains.n !== ops.length || mains.last !== last || mains.storey !== storey || mains.file !== file) {
          const turned = (/** @type {number[]} */ v) => minus(kit.toStorey(v), kit.toStorey([0, 0, 0]));
          const here = (file ? file.segs : []).map((/** @type {any} */ x) => Object.assign({}, x, { line: { length: x.line.length, side: x.line.side ? turned(x.line.side) : undefined, stretches: x.line.stretches.map((/** @type {any} */ y) => Object.assign({}, y, { a: kit.toStorey(y.a), b: kit.toStorey(y.b) })) } }));
          const now = runNet.after(here, file ? file.joints : [], ops, (ref) => (kit.options.types ? kit.options.types() || [] : []).find((/** @type {any} */ y) => String(y.ref) === ref));
          const segs = now.segs.filter((x) => x.line && (x.storey === null || x.storey === storey));
          mains = { ops, n: ops.length, last, storey, file, segs, boxes: cableJoint.boxesIn(many.each(ops), now.put).filter((x) => x.storey === storey).concat(cableJoint.boxesLeft(((file && file.boxes) || []).map((/** @type {any} */ x) => Object.assign({}, x, { at: kit.toStorey(x.at), along: turned(x.along), frame: Object.assign({}, x.frame, { axes: x.frame.axes.map(turned) }) })), many.each(ops))), tees: now.joints.map((j) => runNet.teeOf(j, segs)).filter(Boolean) };
        }
        return mains;
      }
      const mine = () => { const z = run.sizeOf(sizes()); return { across: z.across, upright: z.upright, round: !!z.round }; };
      /** Whether a pipe can take a branch of the kind drawn. @param {any} seg */
      const kin = (seg) => (st.kind !== 'wire' || (seg.kind === 'CABLE' && (st.joint === 'fitting' || !!catalogue.OPERATIONS.insert_in_segment))) && (!seg.kind || seg.kind === run.KINDS[st.kind].port);
      /** Whether a run begins or ends in a box put in another cable. @param {any} p */
      const boxed = (p) => !!p && !!p.on && st.kind === 'wire' && (!!p.on.box || st.joint === 'box');
      /** The box's side there. @param {any} p */
      const frameOf = (p) => (p.on.box ? p.on.box.frame : cableJoint.frameOf(p.on.along, p.on.side, st.boxSize));
      /**
       * The pipe or the tee at a point of the plan that a run begins or ends at, as an open port is given, with `on` ({seg, far, along} or {tee});
       * `err` why it cannot be. Null when nothing lies there. @param {number[]} q
       */
      function branchAt(q) {
        if (!st.branch) return null;
        const { segs, tees } = net(); const going = s.chain.length > 0; const said = (/** @type {string} */ key, /** @type {any} */ v) => ({ err: t('model.edit.pipe.err.' + key, v) });
        const high = (/** @type {any} */ at, /** @type {any} */ seg) => { const off = Math.abs(at[2] - st.z); return !going || off <= MEET ? '' : off <= Math.max(0.02, seg.across / 2, st.fall > 0 ? 0.3 : 0) ? 'soft' : 'no'; };
        const give = (/** @type {any} */ on, /** @type {any} */ seg, /** @type {number[]} */ at, /** @type {any} */ dir) => {
          const h1 = high(at, seg); if (h1 === 'no') return null;
          return { id: 'on:' + (on.box || on.tee || seg).id, soft: h1 === 'soft', on, main: seg, at, dir, flow: runNet.flowAt(seg.system), system: seg.system, named: seg.named, kind: seg.kind };
        };
        const own = start && start.on ? start.id : ''; const range = 3;
        const box = st.kind === 'wire' ? net().boxes.filter((/** @type {any} */ x) => 'on:' + x.id !== own && cableJoint.spanOf(x.frame).slice(0, 2).every((/** @type {number} */ far, /** @type {number} */ k) => Math.abs(x.at[k] - q[k]) <= far) && Math.abs(x.at[2] - st.z) < range).sort((/** @type {any} */ a, /** @type {any} */ b) => Math.abs(a.at[2] - st.z) - Math.abs(b.at[2] - st.z))[0] : null;
        const hit = runNet.under(segs.filter((/** @type {any} */ x) => kin(x) && 'on:' + x.id !== own), q, st.z);
        // A cable that goes up past a box is meant when it is at the run's own height and the box is not.
        const cable = box && box.main ? box.main : box && segs.find((/** @type {any} */ x) => x.ids.includes(box.cable)); if (cable && !(hit && Math.abs(hit.at[2] - st.z) + cableJoint.spanOf(box.frame)[2] < Math.abs(box.at[2] - st.z))) return give({ box, along: box.along }, cable, box.at.map(tidy), null);
        // A cable's joint that is there already takes no more.
        const tee = st.kind === 'wire' ? null : tees.filter((/** @type {any} */ x) => kin(x.run[0]) && 'on:' + x.id !== own && Math.hypot(x.at[0] - q[0], x.at[1] - q[1]) <= runNet.reachOf(x.run[0], x.branch, 0) && Math.abs(x.at[2] - st.z) < range).sort((/** @type {any} */ a, /** @type {any} */ b) => Math.abs(a.at[2] - st.z) - Math.abs(b.at[2] - st.z))[0];
        if (tee) return give({ tee }, tee.run[0], tee.at, tee.free);
        if (!hit || Math.abs(hit.at[2] - st.z) >= range) return null;
        const got = give({ seg: hit.seg, far: hit.far, along: hit.along, side: hit.side }, hit.seg, hit.at, null); if (!got || got.err) return got;
        if (hit.seg.loose) return said('changed');
        if (st.kind === 'wire') {
          if (st.joint === 'box' && cableJoint.plumb(hit.along) && !hit.side) return said('box.plumb');
          const x = hit.seg.line.stretches.find((/** @type {any} */ y) => hit.far >= y.from && hit.far <= y.to); const half = (st.joint === 'box' ? st.boxSize / 2 : runNet.reachOf(hit.seg, mine(), 0)) + runNet.LEAST;
          return !x || hit.far - x.from < half || x.to - hit.far < half ? said('box.near') : got;
        }
        const reach = runNet.reachOf(hit.seg, { across: Math.min(hit.seg.across, mine().across) }, 0) + runNet.LEAST;
        return hit.far < reach || hit.seg.line.length - hit.far < reach ? said('near') : got;
      }
      /** What a run begins or ends at: an open port, or a pipe there that lies at the run's own height when the port does not (a riser's side). @param {number[]} q */
      function targetAt(q) {
        const port = portAt(q); if (!port || Math.abs(port.at[2] - st.z) <= MEET) return port || branchAt(q);
        const side = branchAt(q); return side && !side.err && Math.abs(side.at[2] - st.z) <= MEET ? side : port;
      }
      /** The way a run leaves the pipe it branches off from, or comes to it: null where the straight way there is slanted enough, else square from it. @param {any} p @param {number[]} q @param {boolean} [rise] it goes up or down first @param {boolean} [always] @returns {number[]|null} */
      function aimed(p, q, rise = false, always = false) {
        if (!p.on || p.on.tee) return p.dir;
        const d = p.on.along; const v = [q[0] - p.at[0], q[1] - p.at[1], 0]; const l = Math.hypot(v[0], v[1]); if (l < ON) return null;
        // Out of a plumb cable, or of a box that lies in the file, every way is as good.
        if (Math.abs(d[2]) > 0.5 || (p.on.box && p.on.box.main)) return rise || always ? [v[0] / l, v[1] / l, 0] : null;
        if (!always && (rise || Math.abs((v[0] * d[0] + v[1] * d[1]) / l) < runNet.SLANT - 0.01)) return null;
        const k = Math.hypot(d[0], d[1]); const side = d[0] * v[1] - d[1] * v[0] < 0 ? -1 : 1; return [-d[1] / k * side, d[0] / k * side, 0];
      }
      /** The pipe an open port ends, with the length of the transition to the size drawn; null when the two are of one size. @param {any} p */
      function change(p) {
        if (!p || p.on || !p.dir || st.kind === 'wire' || (p.fitted ? p.fitted === JSON.stringify(mine()) : p.measures && !p.measures.outer && !p.measures.box)) return null;
        const seg = net().segs.find((/** @type {any} */ x) => { const all = x.line.stretches; return !x.loose && (len(all[0].a, p.at) < 0.002 || len(all[all.length - 1].b, p.at) < 0.002); });
        return seg && !runNet.alike(seg, mine()) ? { seg, length: runNet.changeOf(seg, mine()) } : null;
      }
      /** How much of the run's first or last stretch what it begins or ends in takes. @param {any} p */
      const held = (p) => { if (!p) return 0; if (boxed(p)) return cableJoint.largest(frameOf(p)) * 0.75 + 0.02; if (p.on) return p.main.across / 2 + mine().across / 2 + 0.02; const x = change(p); return x ? x.length : 0; };
      /** What a run is coming to while its way is found. @type {any} */ let coming = null;
      const fits = (p) => !p.kind || p.kind === run.KINDS[st.kind].port;
      /** The open port at a point of the plan, the one nearest the run's height when several stand over each other. @param {number[]} q */
      function portAt(q) {
        return ports().filter((p) => Math.hypot(p.at[0] - q[0], p.at[1] - q[1]) <= ON && (s.chain.length || picked ? fits(p) : !p.kind || !!KIND_OF[p.kind]))
          .sort((a, b) => Math.abs(a.at[2] - st.z) - Math.abs(b.at[2] - st.z))[0] || null;
      }
      /** The points that the pointer snaps to besides the plan's own. @returns {number[][]} */
      const points = () => ports().filter((p) => (!s.chain.length && !picked) || fits(p)).map((p) => p.at.slice(0, 2));

      /** A run's error in words. @param {any} err */
      const words = (err) => (err && err.key ? t('model.edit.pipe.err.' + err.key, { n: (err.at || 0) + 1 }) : String((err && err.message) || err));
      const optionsOf = () => Object.assign({ bend: st.bend, fall: st.fall / 100, whole: whole() }, run.sizeOf(sizes()));
      /** The error of a run through points, '' when it can be made. @param {number[][]} pts */
      function wrong(pts) { try { run.partsOf(pts, optionsOf()); return ''; } catch (err) { return words(err); } }

      /** The least straight stretch before a bend, out of a port and into one. */
      const leg = () => { const size = run.sizeOf(sizes()); const wide = round() ? size.across : Math.max(size.across, size.upright); const more = Math.max(held(start), held(coming));
        return tidy(Math.max(0.1, (st.bend * wide) / 0.45 * 1.01, more ? more + st.bend * wide + 0.02 : 0)); };
      /** The size read at a port of the model, as the tool's own fields have it; a type of another size is let go. @param {any} m analysis/network-checks' measuresOf */
      function fit(m) {
        const box = m.box && !m.box.round && m.box.h ? m.box : null; const across = m.outer || (m.box && m.box.round ? m.box.w : 0) || (box ? 0 : m.nominal || m.inner || 0);
        if (!box && !across) return;
        const g = given(); if (g && !(box ? near(g.x, box.w) && near(g.y, box.h) : near(2 * g.radius, across))) st.types[st.kind] = '';
        const wall = m.outer && m.inner ? tidy((m.outer - m.inner) / 2) : box && box.slack ? tidy(box.slack / 2) : 0;
        if (st.kind === 'wire') { st.wireSize = across || st.wireSize; return; }
        if (st.kind === 'cable') { if (box) { st.trayWidth = box.w; st.trayHeight = box.h; if (conduit()) st.carrier = LADDER; if (wall) st.trayWall = wall; } else { st.carrier = 'CONDUITSEGMENT'; st.conduitSize = across; if (wall) st.conduitWall = wall; } return; }
        if (box && st.kind === 'duct') { st.section = 'square'; st.width = box.w; st.height = box.h; if (wall) st.ductWall = wall; return; }
        if (!across) return;
        if (st.kind === 'pipe') { put.pipeSize = st.pipeSize = across; if (wall) st.pipeWall = wall; } else { st.section = 'round'; st.diameter = across; if (wall) st.ductWall = wall; }
      }
      const near = (/** @type {number} */ a, /** @type {number} */ b) => Math.abs(a - b) < 0.001;
      /** What a run begun at an open port takes from it. @param {any} p */
      function take(p) {
        if (p.kind) st.kind = KIND_OF[p.kind];
        // A branch keeps the tool's size unless the pipe is smaller.
        if (p.on && (mine().across > p.main.across + 0.0005 || mine().upright > p.main.upright + 0.0005)) fit(p.main.round ? { outer: p.main.across } : { box: { w: p.main.across, h: p.main.upright } });
        if (p.sizes) Object.assign(st, p.sizes);
        else if (p.measures) fit(p.measures);
        const usual = p.sizes || (p.measures && (p.measures.outer || p.measures.box || p.measures.nominal)) || st.kind !== 'pipe' || p.on ? null : portUses.startSize(p.system, p.toilet);
        if (usual && st.pipeSize === put.pipeSize) put.pipeSize = st.pipeSize = usual;
        if (p.system) st.type = p.system;
        if (p.named) put.name = st.name = p.named;
        // Out of a port that looks up or down the run goes that way first, and then on at the height there.
        st.z = tidy(Math.round((p.at[2] + (p.dir && plumb(p.dir) ? Math.sign(p.dir[2]) * leg() : 0)) * 1e4) / 1e4);
        const flow = st.kind === 'cable' ? null : run.flowFrom(st.flow, p.flow, null);
        if (flow) st.flow = flow;
      }
      /** The point last clicked, and the run's point that it became. @type {any} */ let pressed = null;
      /** A point that lies all but in the way that the run must take from a tee, a pipe of another size or square out of a pipe is moved there: nobody clicks to the hundredth of a degree. @param {number[]} q */
      function straightened(q) {
        const p = start; if (!p || s.chain.length !== 1) return q;
        const d = p.on && !p.on.tee ? aimed(p, q, false, true) : p.on || change(p) ? p.dir : null; if (!d || !level(d)) return q;
        const v = [q[0] - p.at[0], q[1] - p.at[1]]; const k = v[0] * d[0] + v[1] * d[1]; return k > ON && k / Math.hypot(v[0], v[1]) > ALONG ? [tidy(p.at[0] + d[0] * k), tidy(p.at[1] + d[1] * k)] : q;
      }
      /** A point given: the run's next, or its end when it is the last again or an open port. @param {number[]} q */
      function place(q) {
        if (st.way === 'riser') { stack(q); return; }
        const last = s.chain[s.chain.length - 1]; const again = !!last && ((last[0] === q[0] && last[1] === q[1]) || (!!pressed && pressed.last === last && pressed.q[0] === q[0] && pressed.q[1] === q[1])); const port = again ? portAt(q) : targetAt(q);
        if (port && port.err) { s.error = port.err; return; }
        if (!last) {
          start = port;
          // A name taken from a port is that system's, not the next run's.
          if (st.name && st.name === put.name) st.name = '';
          put.name = '';
          if (port) { take(port); port.fitted = JSON.stringify(mine()); }
          s.chain.push(port && port.on ? port.at.slice() : [q[0], q[1], port ? port.at[2] : st.z]);
          return;
        }
        if (st.way === 'auto') { if (proposed() && last[0] === q[0] && last[1] === q[1]) accept(); else propose(q); return; }
        const same = again;
        const to = port && !(start && port.id === start.id) && !same ? port : null;
        const next = way(last, same ? null : q, to);
        if (!next.length) { end(); return; }
        const pts = s.chain.concat(next);
        const err = wrong(pts);
        if (err) { s.error = err; return; }
        const before = s.chain; s.chain = pts; pressed = { q: q.slice(0, 2), last: pts[pts.length - 1] };
        if (to) end(to, false, before);
      }
      /** The points from the last to a place or a port: the straight way of `legs`, or square turns round where that would have to turn back on itself. @param {number[]} last @param {number[]|null} q @param {any} to @returns {number[][]} */
      function way(last, q, to) {
        // A pipe a little higher or lower than the run is drawn is come to level, and `end` lifts the run to it.
        if (to && to.soft) to = Object.assign({}, to, { at: [to.at[0], to.at[1], st.z] });
        if (q && !to) q = straightened(q);
        coming = to;
        try { if (start && start.on && s.chain.length === 1 && (q || to)) start.dir = aimed(start, to ? to.at : /** @type {number[]} */ (q), Math.abs((to ? to.at[2] : st.z) - last[2]) > MEET); if (to && to.on) to.dir = aimed(to, last); return wayTo(last, q, to); } finally { coming = null; }
      }
      /** @param {number[]} last @param {number[]|null} q @param {any} to @returns {number[][]} */
      function wayTo(last, q, to) {
        const first = legs(last, q, to); const from = s.chain.length === 1 && start && start.dir ? start.dir : null; const into = to && to.dir ? to.dir : null;
        if (!q || (!from && !into)) return first;
        const all = (/** @type {number[][]} */ next) => s.chain.concat(next);
        const back = (/** @type {number[][]} */ pts) => pts.some((p, i) => { if (!i || i > pts.length - 2) return false; const [a, b] = [minus(p, pts[i - 1]), minus(pts[i + 1], p)]; const n = Math.hypot(...a) * Math.hypot(...b); return n > 1e-9 && (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / n < -0.2; });
        if (!back(all(first)) && !wrong(all(first))) return first;
        const goal = to ? to.at.slice() : [q[0], q[1], st.z]; const l = leg();
        const d = from && !plumb(from) ? from : into && !plumb(into) ? into : minus(goal, last); const far = Math.hypot(d[0], d[1]); if (far < ON) return first;
        const u = [d[0] / far, d[1] / far, 0]; const axes = [u, [-u[1], u[0], 0], [0, 0, 1]]; const add = (/** @type {number[]} */ p, /** @type {number[]} */ v, /** @type {number} */ k) => p.map((c, i) => tidy(c + v[i] * k));
        let best = first; let least = Infinity;
        for (const a of from ? [1, 2, 3] : [0]) for (const b of into ? [1, 2, 3] : [0]) for (const side of [[0, 0], [1, 2.1], [1, -2.1], [2, 2.1], [2, -2.1]]) {
          const out = from ? add(last, from, a * l) : last; const near1 = into ? add(goal, into, b * l) : goal; const turn = side[1] ? add(out, axes[side[0]], side[1] * l) : out;
          for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
            const next = [out, turn]; let p = turn;
            for (const k of order) { const v = axes[k]; const by = minus(near1, p); p = add(p, v, by[0] * v[0] + by[1] * v[1] + by[2] * v[2]); next.push(p); }
            next.push(near1, goal);
            const list = next.filter((x, i) => len(x, i ? next[i - 1] : last) > MEET); const pts = all(list);
            // Every bend counts as a metre, so that a longer way with fewer is chosen.
            const cost = pts.reduce((sum, x, i) => (i ? sum + len(x, pts[i - 1]) + 1 : 0), 0);
            if (cost < least && !back(pts) && !wrong(pts)) { best = list; least = cost; }
          }
        }
        return best;
      }
      /**
       * The points from the last to a place or a port: out of the port the run began at along its way before anything else, straight up or
       * down where the height is another, and into a port along its way. @param {number[]} last @param {number[]|null} q null: the same place
       * @param {any} to the port @returns {number[][]}
       */
      function legs(last, q, to) {
        const out = []; const l = leg(); let from = last; const into = to && to.dir ? to.dir : null; const above = into && plumb(into) ? Math.sign(into[2]) : 0;
        // Over or under a port that looks up or down, at the height the run has when that is far enough from it.
        const z = above ? ((last[2] - to.at[2]) * above >= l - MEET ? last[2] : tidy(to.at[2] + above * l)) : to ? to.at[2] : st.z;
        const rise = Math.abs(z - last[2]) > MEET; const goal = to ? to.at : q; const flat = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
        const along = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ d) => { const far = flat(a, b); return far > ON && ((b[0] - a[0]) * d[0] + (b[1] - a[1]) * d[1]) / far > ALONG; };
        const first = s.chain.length === 1 && start && start.dir && level(start.dir) ? start.dir : null;
        // As far along the port's way as the place lies, so that the turn is square; halfway between two ports that face each other, and past one that looks the same way.
        const ahead = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ d) => (b[0] - a[0]) * d[0] + (b[1] - a[1]) * d[1];
        const off = (/** @type {number[]} */ a, /** @type {number[]} */ d, /** @type {number} */ far, /** @type {number[]|null} */ b = null) => { const k = longer(far, b ? Math.abs((b[0] - a[0]) * d[1] - (b[1] - a[1]) * d[0]) : 0); return [tidy(a[0] + d[0] * k), tidy(a[1] + d[1] * k)]; };
        /** The stretch to a place `far` ahead and `side` beside: when that is too near for the bend, the turn goes back a little and is sharper than square, and needs more. */
        const longer = (/** @type {number} */ far, /** @type {number} */ side) => {
          let k = Math.max(l, far); if (side <= ON) return k;
          for (let i = 0; i < 6 && k > far + ON; i++) k = Math.max(k, l * Math.tan(Math.min(1.3, Math.PI / 4 + Math.atan2(k - far, side) / 2)));
          return k;
        };
        if (first && (rise || (goal && !along(last, goal, first)))) {
          const facing = into && level(into) ? into[0] * first[0] + into[1] * first[1] : 0; const far = goal ? ahead(last, goal, first) : 0;
          from = [...off(last, first, facing < -0.5 ? far / 2 : facing > 0.5 ? far + l : far, Math.abs(facing) > 0.5 || rise ? null : goal), last[2]]; out.push(from);
        }
        // Out of a port that looks up or down to one that lies the other way: out first, level over to it, and there up or down to its height.
        const out1 = s.chain.length === 1 && start && start.dir && plumb(start.dir) ? Math.sign(start.dir[2]) : 0;
        if (out1 && to && (z - last[2]) * out1 < l - MEET) {
          const least = tidy(last[2] + out1 * l); const h = (st.z - least) * out1 > 0 ? st.z : least;
          const near1 = into && level(into) ? off(goal, into, l) : goal.slice(0, 2);
          if (out1 === above) { const top = (h - z) * out1 > 0 ? h : z; return [[last[0], last[1], top], [goal[0], goal[1], top], goal.slice()]; }
          const turn = above ? [tidy((last[0] + goal[0]) / 2), tidy((last[1] + goal[1]) / 2)] : near1;
          return [[last[0], last[1], h], [...turn, h], [...turn, z], ...(above ? [[goal[0], goal[1], z]] : []), goal.slice()];
        }
        if (rise) { from = [from[0], from[1], z]; out.push(from); }
        if (!goal || (flat(from, goal) <= ON && !to)) return out;
        if (into && level(into) && !along(goal, from, into)) out.push([...off(goal, into, ahead(goal, from, into), from), z]);
        else if (above) out.push([goal[0], goal[1], rise ? z : last[2]]);
        out.push(to ? to.at.slice() : [goal[0], goal[1], rise ? z : last[2]]);
        return out;
      }
      /** The run made of its points; refused, it keeps them. @param {any} [to] the open port it ends at
       * @param {boolean} [kept] refused, its last point stays too (a way found)
       * @param {number[][]|null} [came] the points before the port was come to, which a refused run goes back to */
      function end(to = null, kept = false, came = null) {
        if (s.chain.length < 2) return;
        const back = () => { if (to && !kept && came) s.chain = came; };
        // What a pipe's system says of the way there is a guess, which gives way when the two ends disagree.
        const said = (/** @type {any} */ p) => (p && !p.on ? p.flow : null);
        const flow = st.kind === 'cable' ? 'none' : run.flowFrom(st.flow, start && start.flow, to && to.flow) || run.flowFrom(st.flow, said(start), said(to));
        if (!flow) { s.error = t('model.edit.pipe.err.flow'); back(); return; }
        if (to && start && to.system && start.system && to.system !== start.system) { s.error = t('model.edit.pipe.err.systems'); back(); return; }
        if (to && !start && to.system) st.type = to.system;
        // Two systems of one kind are two all the same: a supply and a return, two flats' water.
        const theirs = to && to.named; const own = st.name.trim();
        if (theirs && own && own !== theirs) { s.error = t('model.edit.pipe.err.named', { a: own, b: theirs }); back(); return; }
        // The points as they are now decide the ways out of what it begins and ends at (a point taken back, a way found).
        const plain = (/** @type {any} */ p) => (p && !p.on && !change(p) ? p.id : null);
        const type = st.type || null; const name = own || theirs || (type ? typeLabel(type) : '');
        let points = s.chain; const against = flow === 'against'; const rate = (against ? -1 : 1) * st.fall / 100;
        const o = { kind: st.kind, profile: sizes(), storey: kit.storeyArg(), bend: st.bend, fall: rate, flow, whole: whole(), type: typed() ? typed().ref : null, typed: !!given(), predefined: st.kind === 'cable' ? st.carrier : null, schema: kit.options.schema ? kit.options.schema() : '',
          system: name ? { name, type } : null, start: plain(start), end: plain(to),
          names: { segment: t(st.kind === 'cable' ? 'model.edit.pipe.carrier.' + st.carrier : 'model.edit.pipe.name.' + st.kind), bend: t('model.edit.pipe.name.bend'), in: t('model.edit.pipe.name.in'), out: t('model.edit.pipe.name.out') } };
        // A cable that branches off in a box begins at the box's side.
        const cut = (/** @type {any} */ p, /** @type {number[]} */ a, /** @type {number[]} */ b) => { const l = len(a, b); const { far } = cableJoint.exitFrom(frameOf(p), minus(b, a)); return far + 0.02 > l ? null : a.map((v, i) => tidy(v + (b[i] - v) * far / l)); };
        if (boxed(start) || boxed(to)) {
          const n = points.length; const [a, b] = [boxed(start) ? cut(start, points[0], points[1]) : points[0], boxed(to) ? cut(to, points[n - 1], points[n - 2]) : points[n - 1]];
          if (!a || !b) { s.error = t('model.edit.pipe.err.room'); back(); return; } points = [a, ...points.slice(1, -1), b];
        }
        let made1;
        try {
          made1 = run.stepsOf(/** @type {any} */ (Object.assign({ points }, o)));
          // The outlet lies where it was drawn, and the run rises from it: one drawn along its flow to an end that is free too.
          const goal = to ? to.at[2] : !start && !against ? points[points.length - 1][2] : null; const off = goal === null ? 0 : goal - made1.ends[1].at[2];
          if (Math.abs(off) > MEET) {
            // A plumb stretch takes up the difference, so that both ends lie where they were drawn; without one the whole run is lifted, unless its start is held.
            const met = run.takenUp(points, off, against) || (start ? null : points.map((p) => [p[0], p[1], tidy(p[2] + off)]));
            if (!met) { s.error = t('model.edit.pipe.err.height', { d: i18n.formatNumber(Math.abs(off), { maximumFractionDigits: 3 }) }); back(); return; }
            points = met;
            made1 = run.stepsOf(/** @type {any} */ (Object.assign({ points }, o)));
          }
        } catch (err) { s.error = words(err); back(); return; }
        const parts = made1.parts; const joined = joinsOf(made1, start, to); if (joined.err) { s.error = joined.err; back(); return; }
        const before = new Set(((kit.options.ops ? kit.options.ops() : null) || []).map((x) => x.ref));
        if (!kit.addAll(insulated(made1.steps.concat(joined.steps)))) { back(); return; }
        // The refs of the run's two outer ports: the change set's new steps, in the order given.
        const now = ((kit.options.ops ? kit.options.ops() : null) || []).filter((x) => x.ref && !before.has(x.ref) && x.tool === 'create_port');
        const order = made1.steps.map((x, i) => ({ x, i })).filter(({ x }) => x.tool === 'create_port').map(({ i }) => i);
        const look = Object.fromEntries(SIZES.map((k) => [k, k === 'types' ? Object.assign({}, st.types) : st[k]]));
        for (const [i, held] of [[0, start || st.cap], [1, to || st.cap]]) {
          const e = made1.ends[/** @type {number} */ (i)]; const op = now[order.indexOf(e.step)];
          if (op && !held) made.push({ id: op.ref, at: kit.toModel(e.at), dir: outward(parts, i === 0), flow: op.flow_direction || '', system: op.system_type || '', kind: run.KINDS[st.kind].port, sizes: look, named: name });
        }
        const lines = made1.parts.flatMap((p) => p.pts.slice(1).map((b, i) => [kit.toModel(p.pts[i]), kit.toModel(b)]));
        if (now.length) runs.push({ ref: now[0].ref, lines, r: Math.max(run.sizeOf(sizes()).across, run.sizeOf(sizes()).upright) / 2 });
        s.drawn.push(...s.chain.map((p) => p.slice(0, 2)));
        s.chain = []; start = null; prop = null;
      }
      /** Whether what is drawn can be insulated: a pipe or a duct, by a core that has it follow them. */
      const woolly = () => (st.kind === 'pipe' || st.kind === 'duct') && !!catalogue.OPERATIONS.set_clearance;
      /** The steps with those that insulate the run's parts and the fittings made for it, but no cap; a type of the same material and thickness is taken again. @param {any[]} steps */
      function insulated(steps) {
        if (!(st.insulate > 0) || !woolly()) return steps;
        const tool = D.require('ui/bearbeta/insulate-tool'); const parts = steps.flatMap((x, i) => { const a = typeof x.args === 'function' ? x.args([]) : x.args; return x.tool === 'create_element' || (x.tool === 'create_fitting' && a.kind !== 'cap') ? [i] : []; });
        const name = st.wool.trim() ? tool.named(st.wool.trim(), st.insulate) : ''; const own = name ? ((kit.options.ops ? kit.options.ops() : null) || []).find((/** @type {any} */ x) => x.tool === 'define_type' && x.kind === 'covering' && x.name === name) || (kit.options.types ? kit.options.types() || [] : []).find((/** @type {any} */ x) => x.kind === 'covering' && x.name === name) : null;
        const make = (/** @type {any[]} */ refs) => tool.stepFor(refs, { thickness: st.insulate, material: st.wool, type: own ? own.ref : null }); const n = steps.length;
        return steps.concat(make(parts).map((/** @type {any} */ x, /** @type {number} */ k) => ({ tool: x.tool, args: (/** @type {any[]} */ refs) => { const { args } = make(parts.map((i) => refs[i]))[k]; return typeof args === 'function' ? args(refs.slice(n)) : args; } })));
      }
      /**
       * The steps after a run's own that join it to the pipes it begins and ends at: a tee or a cross, a transition where the size changes, and
       * a cap where it is left open. @param {any} got data/pipe-run stepsOf's @param {any} from @param {any} to @returns {{steps: any[], err?: string}}
       */
      function joinsOf(got, from, to) {
        const steps = /** @type {any[]} */ ([]); const fail = (/** @type {string} */ key) => ({ steps: [], err: t('model.edit.pipe.err.' + key) }); const z = mine(); const { parts } = got;
        const names = { tee: t('model.edit.fitting.kind.tee'), cross: t('model.edit.fitting.kind.cross') };
        for (const [i, p] of /** @type {Array<[number, any]>} */ ([[0, from], [1, to]])) {
          const at = got.ends[i].step - (i ? 2 : 1); const own = (/** @type {any[]} */ refs) => refs[at]; const part = parts[i ? parts.length - 1 : 0]; const pts = part.pts;
          const [a, b] = i ? [pts[pts.length - 1], pts[pts.length - 2]] : [pts[0], pts[1]]; const long = len(a, b); const out = minus(b, a).map((v) => v / long); const other = parts.length === 1 && part.pts.length === 2 ? held(i ? from : to) : 0;
          if (p && !boxed(p) && held(p) + other + 0.011 > long) return fail('room');
          if (boxed(p)) {
            const frame = frameOf(p); const { at: exit } = cableJoint.exitFrom(frame, out); if (p.on.box && p.on.box.taken.some((/** @type {number[]} */ x) => len(x, exit) < 0.005)) return fail('box.taken');
            const port = got.ends[i].step; const flow = got.steps[port].args([]).flow_direction;
            steps.push(...cableJoint.stepsOf(Object.assign({ at: p.at }, p.on), { side: st.boxSize, frame, out, own: (/** @type {any[]} */ refs) => refs[port], flow, system: st.type || p.system, storey: kit.storeyArg(), name: t('model.edit.pipe.joint.box'), branch: t('model.edit.pipe.name.branch'), schema: kit.options.schema ? kit.options.schema() : '', types: kit.options.types ? kit.options.types() || [] : [] }, got.steps.length + steps.length));
            continue;
          }
          if (p && p.on) {
            const d = p.on.tee ? null : p.on.along; const m = p.main; const flat = !p.on.tee && level(d) && level(out) ? 'upright' : 'across';
            if (d ? Math.abs(d[0] * out[0] + d[1] * out[1] + d[2] * out[2]) > runNet.SLANT : p.dir[0] * out[0] + p.dir[1] * out[1] + p.dir[2] * out[2] < 0.99999) return fail(d ? 'slant' : 'opposite');
            if (z[flat] > m[flat] + 0.0005) return fail('wide');
            steps.push(...runNet.stepsTo(p.on, own, names, got.steps.length + steps.length));
          } else if (p) {
            const c = change(p); if (!c) continue;
            if (p.dir[0] * out[0] + p.dir[1] * out[1] + p.dir[2] * out[2] < 0.99999) return fail('turned.size');
            steps.push({ tool: 'create_fitting', args: (/** @type {any[]} */ refs) => ({ kind: 'transition', segments: [c.seg.id, own(refs)], radius: null, length: c.length, name: t('model.edit.fitting.kind.transition'), type: null, predefined_type: null }) });
          } else if (st.cap && st.kind !== 'wire') {
            // A plumb stretch is drawn from its lower end.
            const down = !part.path && plumb(out) && (i ? out[2] > 0 : out[2] < 0);
            steps.push({ tool: 'create_fitting', args: (/** @type {any[]} */ refs) => ({ kind: 'cap', segments: [own(refs)], radius: null, length: given() && !sizes().wall ? 0.003 : null, end: (i === 1) !== down ? 'end' : 'start', name: t('model.edit.fitting.kind.cap'), type: null, predefined_type: null }) });
          }
        }
        return { steps };
      }
      /** The way out of a run at its first or last port, in the model's coordinates. @param {any[]} parts @param {boolean} first */
      function outward(parts, first) {
        const p = parts[first ? 0 : parts.length - 1].pts.map(kit.toModel);
        const [a, b] = first ? [p[0], p[1]] : [p[p.length - 1], p[p.length - 2]]; const l = len(b, a);
        return minus(a, b).map((v) => v / l);
      }

      // ---- Stam genom våningar (P-1599) -----------------------------------------------------------------------------
      /** A storey's plane, and a point of the model in it. @param {any} x */
      const planeOf = (x) => (x.frame && Array.isArray(x.frame.origin) ? { o: x.frame.origin.map(Number), angle: Number(x.frame.angle) || 0 } : { o: [0, 0, x.elevation], angle: 0 });
      const inPlane = (/** @type {any} */ f, /** @type {number[]} */ p) => { const [x, y] = [p[0] - f.o[0], p[1] - f.o[1]]; const [c, k] = [Math.cos(f.angle), Math.sin(f.angle)]; return [c * x + k * y, c * y - k * x, p[2] - f.o[2]]; };
      /** The storeys from the lowest up, and those the stack goes through: from the one shown to the uppermost when none is chosen. */
      function reach() {
        const all = (kit.levels ? kit.levels() : []).slice().sort((/** @type {any} */ a, /** @type {any} */ b) => planeOf(a).o[2] - planeOf(b).o[2]); const here = Math.max(0, all.findIndex((/** @type {any} */ x) => x.key === kit.storeyArg()));
        const at = (/** @type {string} */ key, /** @type {number} */ other) => { const i = all.findIndex((/** @type {any} */ x) => x.key === key); return i < 0 ? other : i; }; const [a, b] = [at(st.low, here), at(st.high, all.length - 1)];
        return { all, from: Math.min(a, b), to: Math.max(a, b) };
      }
      /** The parts of a stack at a point of the plan, one on each storey. @param {number[]} q */
      function stretches(q) {
        const { all, from, to } = reach(); const at = kit.toModel([q[0], q[1], 0]); const through = all.slice(from, to + 1); if (!through.length) return [];
        const floors = through.map((/** @type {any} */ x) => planeOf(x).o[2]); const low = floors[0] + st.foot; const high = floors[floors.length - 1] + st.top;
        // Storeys at one level (two buildings, a mezzanine left out) give one part.
        return through.map((/** @type {any} */ x, /** @type {number} */ i) => { const a = i ? floors[i] : low; const b = i < floors.length - 1 ? floors[i + 1] : high; const p = inPlane(planeOf(x), [at[0], at[1], a]); return { storey: x.key, at: p, z: p[2], height: b - a, low: [at[0], at[1], a], high: [at[0], at[1], b] }; }).filter((/** @type {any} */ x) => x.height > 0.02);
      }
      /** A stack made at a click. @param {number[]} q */
      function stack(q) {
        const parts = stretches(q); if (!parts.length) { s.error = t('model.edit.pipe.err.riser'); return; }
        const type = st.type || null; const name = st.name.trim() || (type ? typeLabel(type) : ''); const flow = st.kind === 'cable' ? 'none' : st.flow === 'both' || st.flow === 'none' ? st.flow : DRAINS.includes(st.type) ? 'against' : 'along';
        const got = run.stackOf(/** @type {any} */ ({ parts, kind: st.kind, profile: sizes(), flow, schema: kit.options.schema ? kit.options.schema() : '', type: typed() ? typed().ref : null, typed: !!given(), predefined: st.kind === 'cable' ? st.carrier : null, system: name ? { name, type } : null,
          names: { segment: t(st.kind === 'cable' ? 'model.edit.pipe.carrier.' + st.carrier : 'model.edit.pipe.name.' + st.kind), in: t('model.edit.pipe.name.in'), out: t('model.edit.pipe.name.out') } }));
        const before = new Set(((kit.options.ops ? kit.options.ops() : null) || []).map((x) => x.ref));
        // Its two open ends with lids as a run's: a plumb part is drawn from its lower end, so the first is closed at its start (G490).
        const lids = !st.cap || st.kind === 'wire' ? [] : [[got.made[0], 'start'], [got.made[got.made.length - 1], 'end']].map(([at, end]) => ({ tool: 'create_fitting', args: (/** @type {any[]} */ refs) => ({ kind: 'cap', segments: [refs[at]], radius: null, length: given() && !sizes().wall ? 0.003 : null, end, name: t('model.edit.fitting.kind.cap'), type: null, predefined_type: null }) }));
        if (!kit.addAll(insulated(got.steps.concat(lids)))) return;
        const now = ((kit.options.ops ? kit.options.ops() : null) || []).filter((x) => x.ref && !before.has(x.ref) && x.tool === 'create_port'); const look = JSON.parse(JSON.stringify(st));
        for (const [op, at, up] of [[now[0], parts[0].low, -1], [now[now.length - 1], parts[parts.length - 1].high, 1]]) if (op && !lids.length) made.push({ id: op.ref, at, dir: [0, 0, up], flow: op.flow_direction || '', system: op.system_type || '', kind: run.KINDS[st.kind].port, sizes: Object.fromEntries(SIZES.map((k) => [k, look[k]])), named: name });
        s.drawn.push(q.slice(0, 2)); s.chain = [];
      }

      // ---- Hitta väg (P-429) ----------------------------------------------------------------------------------------
      /** Whether ways are shown; a point taken back (Backspace) lets go of them. */
      function proposed() {
        if (prop && prop.list && (prop.chain !== s.chain || prop.chain.length !== prop.count)) { s.chain = s.chain.slice(0, 1); prop = null; }
        return !!(prop && prop.list);
      }
      /** Lets go of what is searched for and what is shown but not accepted. */
      function leave() {
        if (!prop) return;
        if (prop.stop) prop.stop();
        prop = null; s.chain = [];
      }
      /** Shows one of the ways: its points become the chain. @param {number} i */
      function show(i) {
        prop.i = i; prop.chain = prop.list[i].pts.map((p) => p.slice()); prop.count = prop.chain.length; s.chain = prop.chain;
        kit.render();
      }
      function accept() { if (proposed()) end(prop.to, true); }
      /** Enter, Klar and the last point again: the way shown, or the points given. */
      function complete() { if (st.way !== 'auto') end(); else accept(); }
      /** Search for ways to a point, from the run's first. @param {number[]} q */
      async function propose(q) {
        if (prop && prop.stop) prop.stop();
        const from = s.chain[0]; s.chain = [from]; s.error = '';
        const port = targetAt(q); if (port && port.err) { s.error = port.err; prop = null; return; }
        const to = port && !(start && port.id === start.id) ? port : null;
        const goal = to ? to.at.slice() : [q[0], q[1], st.z];
        if (start && start.on) start.dir = aimed(start, goal, false, true); if (to && to.on) to.dir = aimed(to, from, false, true);
        const mine = /** @type {any} */ (prop = { q, to, busy: true });
        if (len(from, goal) < 0.05) { prop = null; return; }
        const fail = (key) => { if (prop === mine) { prop = null; s.error = t('model.edit.pipe.err.' + key); kit.render(); } };
        const drain = DRAINS.includes(st.type); const turned = drain && st.flow === 'against';
        if (drain && (turned ? goal[2] < from[2] - MEET : goal[2] > from[2] + MEET)) { fail('auto.up'); return; }
        kit.render();
        try {
          const size = run.sizeOf(sizes()); const wide = round() ? size.across : Math.max(size.across, size.upright);
          const outer = route.MARGINS[route.MARGINS.length - 1].map((m) => m + wide + st.clearance);
          const lo = [0, 1, 2].map((k) => Math.min(from[k], goal[k]) - outer[k < 2 ? 0 : 1]); const hi = [0, 1, 2].map((k) => Math.max(from[k], goal[k]) + outer[k < 2 ? 0 : 1]);
          const corners = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => kit.toModel([i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]));
          const box = [Math.min, Math.max].map((f) => [0, 1, 2].map((k) => f(...corners.map((c) => c[k]))));
          const things = kit.options.obstacles ? await kit.options.obstacles(box[0], box[1], kit.toStorey) : null;
          if (prop !== mine) return;
          if (!things) { fail('auto.noshapes'); return; }
          if (things.many) { fail('auto.many'); return; }
          ports();
          const bars = runs.flatMap((r) => r.lines.map(([a, b]) => ({ a: kit.toStorey(a), b: kit.toStorey(b), r: r.r })));
          const out = start && start.dir ? start.dir : null; const into = to && to.dir ? to.dir.map((v) => -v) : null;
          const back = (d) => (d ? d.map((v) => -v) : null);
          // Against the flow a drain is looked for from its lower end's other side, so that it falls the way it flows.
          const ends = turned ? { start: goal, end: from, startDir: back(into), endDir: back(out), freeStart: !!to, freeEnd: !!start } : { start: from.slice(), end: goal, startDir: out, endDir: into, freeStart: !!start, freeEnd: !!to };
          const job = route.search(Object.assign(ends, { tri: things.tri, kinds: things.kinds, bodies: things.bodies || null, bars, across: wide, upright: size.upright, clearance: st.clearance, leg: Math.max(0.1, (st.bend * wide) / 0.45 * 1.01), slant: drain, down: drain, fall: st.fall / 100 }), st.through);
          mine.stop = job.stop;
          const got = await job.done;
          if (prop !== mine) return;
          mine.busy = false; mine.stop = null;
          const list = got.ways.map((w) => Object.assign(w, { pts: (turned ? w.pts.slice().reverse() : w.pts).map((p) => p.map(tidy)) })).filter((w) => !wrong(w.pts));
          if (!list.length) { fail('auto.' + (got.why === 'start' || got.why === 'end' ? (turned ? { start: 'end', end: 'start' }[got.why] : got.why) : got.why || 'none')); return; }
          mine.list = list; show(0);
        } catch (err) { if (prop === mine) { prop = null; s.error = words(err); kit.render(); } }
      }
      /** A size or a choice changed: the ways shown are looked for anew. */
      const again = () => { if (prop && prop.q) void propose(prop.q); };
      /** A way in words: its length, bends and what it passes. @param {any} w */
      const told = (w) => [`${i18n.formatNumber(w.length, { maximumFractionDigits: 1 })} m`, t('model.edit.pipe.auto.bends', { n: w.bends }), w.passes ? t('model.edit.pipe.auto.passes', { n: w.passes }) : ''].filter(Boolean).join(' · ');

      /**
       * The run as it will be, at its height, with its length, and the open ports.
       * @returns {Array<{pts: number[][], at?: number[], label?: string, high?: boolean}>}
       */
      function sketch() {
        const out = ports().filter(fits).slice(0, 200).map((p) => ({ high: true, pts: [[-1, 0], [0, 1], [1, 0], [0, -1], [-1, 0]].map(([x, y]) => [p.at[0] + x * 0.08, p.at[1] + y * 0.08, p.at[2]]) }));
        if (proposed()) return /** @type {any[]} */ ([{ high: true, pts: s.chain, at: s.chain[s.chain.length - 1], label: told(prop.list[prop.i]) }]).concat(out);
        if (st.way === 'riser') {
          if (!s.hover) return out; const parts = stretches(s.hover); const { all, from, to } = reach(); const r = Math.max(0.05, mine().across / 2);
          return parts.length ? /** @type {any[]} */ ([{ high: true, pts: Array.from({ length: 17 }, (_x, i) => [s.hover[0] + r * Math.cos(i * Math.PI / 8), s.hover[1] + r * Math.sin(i * Math.PI / 8)]), at: s.hover, label: `${all[from].name} – ${all[to].name} · ${i18n.formatNumber(parts.reduce((/** @type {number} */ sum, /** @type {any} */ p) => sum + p.height, 0), { maximumFractionDigits: 2 })} m` }]).concat(out) : out;
        }
        const last = s.chain[s.chain.length - 1]; const near1 = s.hover && (!last || st.way !== 'auto') ? targetAt(s.hover) : null; const port = last && near1 && !near1.err ? near1 : null;
        // What a run would branch off from, marked before the click.
        if (near1 && near1.on) out.push(/** @type {any} */ ({ high: true, pts: [[-1, -1], [1, 1], [0, 0], [-1, 1], [1, -1]].map(([x, y]) => [near1.at[0] + x * 0.06, near1.at[1] + y * 0.06, near1.at[2]]), ...(last ? {} : { at: near1.at, label: t(st.kind === 'wire' ? 'model.edit.pipe.joint.' + (near1.on.box ? 'box' : st.joint) : 'model.edit.fitting.kind.' + (near1.on.tee ? 'cross' : 'tee')) }) }));
        const pts = s.chain.concat(!s.hover || !last ? [] : st.way === 'auto' ? [[last[0], last[1], st.z], [s.hover[0], s.hover[1], st.z]] : way(last, s.hover, port && !(start && port.id === start.id) ? port : null));
        if (pts.length < 2) return out;
        let far = 0;
        let flat = 0; for (let i = 1; i < pts.length; i++) { far += len(pts[i - 1], pts[i]); flat += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); }
        const falls = st.fall > 0 ? ' · ' + t('model.edit.pipe.fall.of', { d: i18n.formatNumber(flat * st.fall / 100, { maximumFractionDigits: 3 }) }) : '';
        const end1 = pts[pts.length - 1];
        return /** @type {any[]} */ ([{ high: true, pts, at: end1, label: `${i18n.formatNumber(far, { maximumFractionDigits: 2 })} m${falls}` }]).concat(out);
      }

      const typeLabel = (type) => (i18n.has('model.edit.pipe.system.' + type) ? t('model.edit.pipe.system.' + type) : cap(type));
      const attr = (key, more) => Object.assign({ title: t(`model.edit.pipe.${key}.tip`), 'data-model-tools-build': 'pipe.' + key }, more || {});
      const num = (key, more, zero) => kit.num(t(`model.edit.pipe.${key}`), st[key], attr(key, more), (v) => { st[key] = v; again(); kit.render(); }, zero);
      const choose = (key, list, label) => basic.select(t(`model.edit.pipe.${key}`), list.map((v) => ({ value: v, label: label(v) })), st[key], (v) => { st[key] = v; if (key === 'kind') { picked = true; st.type = ''; st.name = ''; } if (key === 'way') leave(); else again(); kit.render(); }, Object.assign({ inline: '' }, attr(key)));
      /** The options used most. @returns {Array<HTMLElement|null>} */
      function fields() {
        const pipe = st.kind === 'pipe'; const own = s.chain.length > 0;
        const cable = st.kind === 'cable'; const wire = st.kind === 'wire'; const g = given(); const kinds = typesOf();
        const kind = choose('kind', Object.keys(run.KINDS), (v) => t('model.edit.pipe.kind.' + v));
        if (own) kind.setAttribute('disabled', '');
        const types = run.SYSTEMS[st.kind].slice();
        if (st.type && !types.includes(st.type)) types.push(st.type);
        const auto = st.way === 'auto'; const riser = st.way === 'riser'; const { all, from, to } = reach();
        const storeyOf = (/** @type {'low'|'high'} */ key, /** @type {number} */ now) => basic.select(t('model.edit.pipe.' + key), all.map((/** @type {any} */ x) => ({ value: x.key, label: x.name })), all[now] ? all[now].key : '', (/** @type {string} */ v) => { st[key] = v; kit.render(); }, Object.assign({ inline: '' }, attr(key)));
        const drain = DRAINS.includes(st.type) && !riser;
        const which = proposed() ? basic.select(t('model.edit.pipe.auto.which'), prop.list.map((w, i) => ({ value: String(i), label: `${i + 1}: ${told(w)}` })), String(prop.i), (v) => show(Number(v)), { inline: '', title: t('model.edit.pipe.auto.which.tip'), 'data-model-tools-build': 'pipe.which' }) : null;
        const use = proposed() ? basic.button({ label: t('model.edit.pipe.auto.use'), icon: 'check', size: 'sm', title: t('model.edit.pipe.auto.use.tip'), 'data-model-tools-build': 'pipe.use', onClick: () => { accept(); kit.render(); } }) : null;
        return [choose('way', WAYS, (v) => t('model.edit.pipe.way.' + v)), which, use, auto ? choose('through', THROUGH, (v) => t('model.edit.pipe.through.' + v)) : null, auto ? num('clearance', { step: '0.01' }, true) : null, kind, cable ? choose('carrier', run.CARRIERS, (v) => t('model.edit.pipe.carrier.' + v)) : null,
          kinds.length ? basic.select(t('model.edit.type'), [{ value: '', label: t('model.edit.type.none') }].concat(kinds.map((x) => ({ value: x.ref, label: x.name || x.ref }))), typed() ? typed().ref : '', (v) => { st.types[st.kind] = v; again(); kit.render(); }, Object.assign({ inline: '' }, attr('typed'))) : null,
          // IFC2X3 has one class for every segment: only the type says that this is a cable, which a box needs (P-1895).
          wire && !typed() && /^IFC2X3/i.test(kit.options.schema ? kit.options.schema() : '') ? h('p', { class: 'dm-help dm-xs', 'data-model-tools-untyped': '', text: t('model.edit.pipe.untyped' + (kinds.length ? '' : '.none')) }) : null,
          g || cable || pipe || wire ? null : choose('section', SECTIONS, (v) => t('model.edit.pipe.section.' + v)), g ? null : wire ? num('wireSize', { step: '0.001' }) : conduit() ? num('conduitSize', { step: '0.001' }) : cable ? num('trayWidth') : pipe ? num('pipeSize', { step: '0.005' }) : round() ? num('diameter') : null, cable && !g && !conduit() ? num('trayHeight') : null,
          ...(round() || g || cable ? [] : [num('width'), num('height')]), ...(riser ? [storeyOf('low', from), num('foot', {}, 'signed'), storeyOf('high', to), num('top', {}, 'signed')] : [num('z', {}, 'signed')]), choose('type', [''].concat(types), (v) => (v ? typeLabel(v) : t('model.edit.pipe.type.none'))),
          kit.textField(t('model.edit.pipe.name'), st, 'name', attr('name')), wire || riser ? null : choose('bends', BENDS, (v) => t('model.edit.pipe.bends.' + v)), cable ? null : choose('flow', run.FLOWS, (v) => t('model.edit.pipe.flow.' + v)), drain ? num('fall', { step: '0.5' }, true) : null];
      }
      /** The options used seldom, under Fler alternativ. @returns {HTMLElement[]} */
      const yes = (/** @type {'branch'|'cap'} */ key) => { const el = /** @type {any} */ (h('dm-switch', Object.assign({ label: t('model.edit.pipe.' + key) }, attr(key)))); el.checked = st[key]; el.addEventListener('change', () => { st[key] = !!el.checked; kit.render(); }); return el; };
      const more = () => [...(DRAINS.includes(st.type) || st.way === 'riser' ? [] : [num('fall', { step: '0.5' }, true)]), num('bend', { step: '0.5' }), ...(st.kind === 'wire' ? [yes('branch'), ...(st.branch ? [choose('joint', JOINTS, (/** @type {string} */ v) => t('model.edit.pipe.joint.' + v)), ...(st.joint === 'box' ? [num('boxSize', { step: '0.01' })] : [])] : [])] : [yes('branch'), yes('cap')]), ...(woolly() ? [num('insulate', { step: '0.01' }, true), ...(st.insulate > 0 ? [kit.textField(t('model.edit.insulate.material'), st, 'wool', attr('wool'))] : [])] : [])].concat(given() || st.kind === 'wire' ? [] : [num({ pipe: 'pipeWall', duct: 'ductWall', cable: conduit() ? 'conduitWall' : 'trayWall' }[st.kind], { step: '0.0005', min: '0.0005' })]);
      /** The key of what to click next. */
      const step = () => (st.way === 'riser' ? 'model.edit.pipe.riser' : st.way === 'auto' && s.chain.length ? 'model.edit.pipe.auto.' + (proposed() ? 'accept' : prop && prop.busy ? 'busy' : 'next') : s.chain.length >= 2 ? 'model.edit.pipe.end' : s.chain.length ? 'model.edit.pipe.next' : 'model.edit.pipe.first');
      /** What shapes the run, for the line at the bottom of the view. @param {(key: string, value: any) => string} say */
      const choices = (say) => [t(st.kind === 'cable' ? 'model.edit.pipe.carrier.' + st.carrier : 'model.edit.pipe.kind.' + st.kind), typed() ? `${t('model.edit.type')} ${typed().name || typed().ref}` : conduit() ? say('model.edit.pipe.conduitSize', st.conduitSize) : st.kind === 'wire' ? say('model.edit.pipe.wireSize', st.wireSize) : st.kind === 'cable' ? `${i18n.formatNumber(st.trayWidth)} × ${i18n.formatNumber(st.trayHeight)} m` : st.kind === 'pipe' ? say('model.edit.pipe.pipeSize', st.pipeSize) : round() ? say('model.edit.pipe.diameter', st.diameter) : `${i18n.formatNumber(st.width)} × ${i18n.formatNumber(st.height)} m`,
        say('model.edit.pipe.z', st.z), st.type ? typeLabel(st.type) : ''].concat(st.insulate > 0 && woolly() ? [say('model.edit.pipe.insulate', st.insulate)] : []);
      return { state: st, typeKind: () => TYPE_KIND[st.kind], take: (/** @type {string} */ kind, /** @type {string} */ ref) => { const own = Object.keys(TYPE_KIND).find((k) => TYPE_KIND[k] === kind); if (own) st.types[own] = ref; }, place, end: complete, leave, proposed, points, ports, sketch, fields, more, step, choices };
    }
    return { JOINTS, create };
  });
})();

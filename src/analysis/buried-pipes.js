// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ledningar i mark (Väg 21): a model's pipes and cables (IfcPipeSegment, IfcCableSegment, IfcCableCarrierSegment, IfcFlowSegment) against the
 * ground, against each other and through their chambers (IfcDistributionChamberElement). The cover is counted from the crown to the
 * ground's triangles, the model's own or those of another model, and the least of it is found wherever along the pipe it is
 * (analysis/buried-core, in a worker). The clear distance is between the pipes' outsides, one that lies along the other apart from one
 * that crosses it; pipes that hang together are left out and counted. In a chamber it is the turn in plan from the pipe the water comes
 * in by to that it leaves by. Bends, tees and other fittings drawn as parts of their own are measured along their own middle line
 * (analysis/buried-fittings), as thick as what meets them. The app has no limits of its own: each check is made only with a figure the person gives, with its source.
 *
 * The answer has the form of model health. What could not be read or tried is in `unread`, and its checks are never said to have passed.
 * The fall is tried by network-checks N13; here it is only told, in the table. Nothing is written in the file.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/buried-pipes', ['data/datasets', 'data/model', 'data/ifc-step', 'data/run-line', 'data/alignment', 'data/line-place', 'analysis/network-checks', 'analysis/model-health', 'analysis/buried-core', 'analysis/buried-fittings', 'analysis/tin-checks', 'platform/worker-parts', 'platform/turns'],
    (datasets, model, ifcStep, runLine, alignment, linePlace, network, health, core, fittings, tin, workerParts, turns) => {
      const CHECKS = [{ id: 'L01', severity: 'major' }, { id: 'L02', severity: 'major' }, { id: 'L03', severity: 'major' }, { id: 'L04', severity: 'major' }, { id: 'L05', severity: 'minor' }];
      /** The figure each check needs: metres, and degrees in a chamber. */
      const LIMITS = /** @type {Record<string, string>} */ ({ L01: 'pipe', L02: 'cable', L03: 'along', L04: 'cross', L05: 'turn' });
      const EXAMPLES = 20;
      /** Two ends this near each other, besides the pipes' own size, are one joint; a pipe's end this far outside a chamber's box still goes into it. Metres. */
      const JOINT = 0.05; const BESIDE = 0.1;
      const RUN = /^IFC(PIPE|CABLE|CABLECARRIER|FLOW)SEGMENT$/; const FITTING = /^IFC(PIPE|CABLE|CABLECARRIER|FLOW)FITTING$/; const CHAMBER = 'IFCDISTRIBUTIONCHAMBERELEMENT';
      /** Whether a model has pipes or cables to look at. @param {any} ds */
      const offered = (ds) => !!(ds && ds.model && (ds.model.types || []).some((x) => x && RUN.test(String(x.name).toUpperCase()) && x.count > 0));
      const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

      /**
       * A pipe's middle line, its height to the crown and its reach. @param {any} run data/ifc-shape's runs of it
       * @returns {{pts: number[][], up: number, reach: number}|null} null when its line or its size cannot be read
       */
      function lineOf(run) {
        if (!run || !run.size || !(run.size.w > 0)) return null;
        const line = run.path ? null : runLine.lineOf(run); const pts = run.path || (line && line.stretches.flatMap((x) => [x.a, x.b]));
        if (!pts) return null;
        const { w, h, round } = run.size;
        if (round) return { pts, up: w / 2, reach: w / 2 };
        if (!(h > 0)) return null;
        // A box: as high as it stands where the file says how it is turned, else as high as its longer side; to its sides it reaches as its corners do.
        let up = Math.max(w, h) / 2;
        if (line && line.side && line.stretches.length === 1) { const s = Math.min(1, Math.abs(line.side[2])); up = (w * s + h * Math.sqrt(1 - s * s)) / 2; }
        return { pts, up, reach: Math.hypot(w, h) / 2 };
      }

      /** Whether a point is in a part's box, or just outside it. @param {any} box data/body-mouths' of the part @param {number[]} p */
      function within(box, p) {
        const f = box.placement; if (!f) return false;
        const d = p.map((v, k) => v - f.o[k]);
        return [f.x, f.y, f.z].every((a, k) => { const v = d[0] * a[0] + d[1] * a[1] + d[2] * a[2]; return v >= box.min[k] - BESIDE && v <= box.max[k] + BESIDE; });
      }
      /** A pipe's end in a chamber: the way out of it in plan, null for a pipe that stands there. @param {any} pipe @param {number} i which of its points @param {string} flow */
      function endOf(pipe, i, flow) {
        const a = pipe.pts[i]; const rest = i ? pipe.pts.slice(0, i).reverse() : pipe.pts.slice(1); const b = rest.find((p) => far(p, a) > 1e-6) || a;
        const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(d[0], d[1]);
        return { pipe, i, flow, way: l > 1e-6 && l >= Math.abs(d[2]) ? [d[0] / l, d[1] / l] : null };
      }

      /**
       * The pipes, what hangs together and the chambers, out of what network-checks reads.
       * @param {{net: any, places: Record<string, number[]>|null, runs: Map<number, any>|null, mouths: Map<number, any>|null, fits?: Map<number, any>|null}} got fits: the runs of the fittings
       * @returns {{pipes: any[], left: any[], joined: Array<[number, number]>, chambers: any[]}} pipes: also the fittings that are measured (`fitting`), after the pipes; left: those whose line or size cannot be read; a chamber has its
       *   `ends`: the pipe, the way out from the chamber, and the flow ('in', 'out', ''), `unknown`: how many more meet it whose end is not known, and `open`: whether a port of it leads nowhere
       */
      function partsOf(got) {
        const { net } = got; const places = got.places || {}; const way = network.waysOf(net); const pipes = []; const left = []; const byId = new Map(); const isRun = (n) => RUN.test(n.typ.toUpperCase());
        const systems = new Map(); for (const s of net.systems.values()) for (const n of s.members) if (s.name) systems.set(n, (systems.get(n) || []).concat(s.name));
        for (const n of net.nodes.values()) {
          if (!isRun(n)) continue;
          const kind = /CABLE/i.test(n.typ) || n.ports.some((p) => /CABLE/.test(p.kind)) ? 'cable' : 'pipe'; const run = got.runs ? got.runs.get(n.id) : null; const line = lineOf(run);
          const own = { id: n.id, guid: n.guid, typ: n.typ, namn: n.namn, kind, system: (systems.get(n) || []).join(', ') };
          if (line) { const x = Object.assign(own, line, { size: run.size }); pipes.push(x); byId.set(n.id, x); } else left.push(own);
        }
        // Parts between pipes that hang together are one joint, whatever they are.
        const root = new Map(); const find = (n) => { let r = n; while (root.has(r)) r = root.get(r); return r; };
        const touch = new Map(); const add = (n, id) => { const l = touch.get(n); if (l) l.add(id); else touch.set(n, new Set([id])); }; const joined = /** @type {Array<[number, number]>} */ ([]); const met = new Map();
        for (const [a, b] of net.links) {
          if (isRun(a) && isRun(b)) joined.push([a.id, b.id]);
          else if (isRun(a)) add(b, a.id);
          else if (isRun(b)) add(a, b.id);
          else { const x = find(a); const y = find(b); if (x !== y) root.set(x, y); }
        }
        const chambers = [];
        for (const n of net.nodes.values()) {
          if (isRun(n)) continue;
          // A part without ports is met by the pipes whose ends lie in it.
          const box = got.mouths ? got.mouths.get(n.id) : null; const ends = box ? pipes.flatMap((x) => [0, x.pts.length - 1].filter((i) => within(box, x.pts[i])).map((i) => endOf(x, i, ''))) : [];
          for (const e of ends) add(n, e.pipe.id);
          if (FITTING.test(n.typ.toUpperCase())) { met.set(n, ends.slice()); continue; }
          if (n.typ.toUpperCase() !== CHAMBER) continue;
          let unknown = 0; const put = (pipe, at, flow) => { const last = pipe.pts.length - 1; const i = far(pipe.pts[0], at) <= far(pipe.pts[last], at) ? 0 : last; if (!ends.some((e) => e.pipe === pipe && e.i === i)) ends.push(endOf(pipe, i, flow)); };
          for (const p of n.ports) for (const o of p.to) {
            if (!o.owner || !isRun(o.owner)) { if (o.owner) unknown++; continue; }
            const pipe = byId.get(o.owner.id); const at = places[o.guid] || places[p.guid] || places[n.guid];
            if (!pipe || !at) { unknown++; continue; }
            const [w, own] = [way.get(o), way.get(p)];
            // What the pipe's port gives out the chamber takes in.
            put(pipe, at, w === 'SOURCE' || own === 'SINK' ? 'in' : w === 'SINK' || own === 'SOURCE' ? 'out' : '');
          }
          // Joined without ports (IfcRelConnectsElements): the end nearest the chamber's place.
          for (const [a, b] of net.joins) { const o = a === n ? b : b === n ? a : null; if (!o || !isRun(o)) continue; const pipe = byId.get(o.id); const at = places[n.guid]; if (pipe && at) { if (!ends.some((e) => e.pipe === pipe)) put(pipe, at, ''); } else unknown++; }
          chambers.push({ id: n.id, guid: n.guid, typ: n.typ, namn: n.namn, ends, unknown, open: n.ports.some((p) => !p.to.length), blind: !n.ports.length && !box && !ends.length });
        }
        const { fits, unread } = fittingsOf(met, { net, places, byId, way: got.fits || new Map(), systems }); for (const x of fits) add(x.node, x.id); left.push(...unread); pipes.push(...fits.map(({ node: _node, ...x }) => x));
        const groups = new Map(); for (const [n, ids] of touch) { const r = find(n); const g = groups.get(r); if (g) for (const id of ids) g.add(id); else groups.set(r, new Set(ids)); }
        for (const g of groups.values()) { const ids = Array.from(g); for (let i = 0; i < ids.length; i++) for (let k = i + 1; k < ids.length; k++) joined.push([ids[i], ids[k]]); }
        return { pipes, left, joined, chambers };
      }

      /** The way out of a fitting into a pipe that begins at one of its ends. @param {any} pipe @param {number} i which of its points */
      function into(pipe, i) { const a = pipe.pts[i]; const rest = i ? pipe.pts.slice(0, i).reverse() : pipe.pts.slice(1); const b = rest.find((p) => far(p, a) > 1e-6); return b ? b.map((v, k) => (v - a[k]) / far(a, b)) : null; }
      /**
       * The bends, tees and other fittings with a line of their own. One between two others is known when one of them is, so they are gone
       * through until no more come out of it. @param {Map<any, any[]>} met each fitting with the pipes whose ends lie in it
       * @param {{net: any, places: Record<string, number[]>, byId: Map<number, any>, way: Map<number, any>, systems: Map<any, string[]>}} o way: the fittings' own shapes
       * @returns {{fits: any[], unread: any[]}}
       */
      function fittingsOf(met, o) {
        const known = new Map(); const fits = []; let wait = [];
        for (const [n, ends] of met) {
          let whole = true; const meets = ends.map((e) => ({ at: e.pipe.pts[e.i], way: into(e.pipe, e.i), pipe: e.pipe, port: '', to: '' })); const has = (pipe) => meets.some((x) => x.pipe === pipe);
          for (const p of n.ports) {
            const other = p.to.find((x) => x.owner) || null; const pipe = other ? o.byId.get(other.owner.id) || null : null; let at = o.places[p.guid] || (other && o.places[other.guid]) || null; if (pipe && has(pipe)) continue;
            const i = pipe && at ? (far(pipe.pts[0], at) <= far(pipe.pts[pipe.pts.length - 1], at) ? 0 : pipe.pts.length - 1) : -1;
            if (!at) whole = false; else meets.push({ at, way: pipe ? into(pipe, i) : null, pipe, port: p.guid, to: other ? other.guid : '' });
          }
          for (const [a, b] of o.net.joins) { const x = a === n ? b : b === n ? a : null; const pipe = x && o.byId.get(x.id); const at = o.places[n.guid]; if (pipe && at && !has(pipe)) { const i = far(pipe.pts[0], at) <= far(pipe.pts[pipe.pts.length - 1], at) ? 0 : pipe.pts.length - 1; meets.push({ at: pipe.pts[i], way: into(pipe, i), pipe, port: '', to: '' }); } }
          const kind = /CABLE/i.test(n.typ) || n.ports.some((p) => /CABLE/.test(p.kind)) || (!n.ports.length && meets.some((x) => x.pipe && x.pipe.kind === 'cable')) ? 'cable' : 'pipe';
          // One whose port lies nobody knows where is not measured in part.
          wait.push({ n, meets: whole ? meets : [], own: { id: n.id, guid: n.guid, typ: n.typ, namn: n.namn, kind, system: (o.systems.get(n) || []).join(', '), fitting: true } });
        }
        for (let more = true; more && wait.length;) {
          more = false; const later = [];
          for (const x of wait) {
            for (const m of x.meets) { const k = m.pipe ? null : known.get(m.to); if (k) { if (!m.way && k.way) m.way = k.way.map((v) => -v); m.like = k.size; } }
            const run = o.way.get(x.n.id); const drawn = lineOf(run); const ends = drawn ? [drawn.pts[0], drawn.pts[drawn.pts.length - 1]] : [];
            // Its own body's line, when that reaches what meets it.
            const own = drawn && x.meets.every((m) => ends.some((p) => far(p, m.at) <= drawn.reach + JOINT)); const got = own ? { lines: [drawn.pts], ways: x.meets.map((m) => m.way) } : fittings.through(x.meets);
            const sizes = x.meets.map((m) => (m.pipe ? { up: m.pipe.up, reach: m.pipe.reach, size: m.pipe.size } : m.like)).filter(Boolean); const size = own ? { up: drawn.up, reach: drawn.reach, size: run.size } : sizes.sort((a, b) => b.reach - a.reach)[0];
            if (!got || !size) { later.push(x); continue; }
            more = true; x.meets.forEach((m, i) => { if (m.port) known.set(m.port, { way: got.ways[i], size }); }); fits.push(Object.assign(x.own, { node: x.n, pts: got.lines[0], lines: got.lines }, size));
          }
          wait = later;
        }
        return { fits, unread: wait.map((x) => x.own) };
      }

      /**
       * The turns in a chamber, degrees in plan, 0 straight through. @param {any} chamber
       * @returns {{turns: Array<{a: any, b: any, turn: number}>, why: ''|'one'|'flow'|'way'|'open'}} why not all could be tried: 'flow' when the way of the water is not said,
       *   'way' when the way of a pipe is not known, 'open' when a pipe may be missing at an open port, 'one' for a chamber the water does not go through
       */
      function turnsOf(chamber) {
        const ends = chamber.ends.filter((e) => e.pipe.kind === 'pipe');
        if (chamber.blind || chamber.unknown) return { turns: [], why: 'way' };
        if (ends.length < 2) return { turns: [], why: chamber.open ? 'open' : 'one' };
        const ins = ends.filter((e) => e.flow === 'in'); const outs = ends.filter((e) => e.flow === 'out'); let pairs;
        // With two pipes the turn is the same whichever way the water goes.
        if (ends.length === 2 && ins.length < 2 && outs.length < 2) pairs = [ends];
        else if (ins.length + outs.length < ends.length || !ins.length || !outs.length) return { turns: [], why: 'flow' };
        else pairs = ins.flatMap((a) => outs.map((b) => [a, b]));
        const known = pairs.filter(([a, b]) => a.way && b.way);
        return { turns: known.map(([a, b]) => ({ a: a.pipe, b: b.pipe, turn: Math.acos(Math.max(-1, Math.min(1, -(a.way[0] * b.way[0] + a.way[1] * b.way[1])))) * 180 / Math.PI })), why: known.length < pairs.length ? 'way' : chamber.open ? 'open' : '' };
      }

      const names = (list) => list.slice(0, 5).map((x) => x.namn || '#' + x.id).join(', ') + (list.length > 5 ? ' …' : '');
      /**
       * The checks. @param {ReturnType<typeof partsOf>} parts @param {any} raw the core's answer
       * @param {{limits: Record<string, number>, source: string, grounds: number, groundsUnread?: number, heights?: boolean}} o heights: the ground's height system is not known to be the pipes' own; a limit is used only with its source; grounds: how many terrains there are
       * @returns {{checks: Record<string, any>, unread: Array<{why: string, check: string, n?: number, m?: number, names?: string}>}} unread: `n` how many, `names` the first of them, `m` metres
       */
      function check(parts, raw, o) {
        const checks = Object.fromEntries(CHECKS.map((c) => [c.id, { count: 0, ids: /** @type {number[]} */ ([]), found: /** @type {any[]} */ ([]), examples: /** @type {any[]} */ ([]) }])); const unread = /** @type {any[]} */ ([]); const of = new Map(parts.pipes.map((x) => [x.id, x]));
        const put = (id, n, more, ids = [n.id]) => { const c = checks[id]; c.count++; c.ids.push(...ids); c.found.push(Object.assign({ id: n.id, guid: n.guid, typ: n.typ, namn: n.namn }, more)); };
        const say = (id, why, list, more = {}) => { if (list.length) unread.push(Object.assign({ why, check: id, n: list.length, names: names(list) }, more)); };
        const limitOf = (id) => { const v = o.source ? Number(o.limits[LIMITS[id]]) : 0; if (!(v > 0)) { unread.push({ why: 'limit', check: id }); return 0; } return v; };
        const lies = (r) => r.length - r.steep > 1e-6; const lacks = (r) => r.length - r.steep - r.known;
        for (const [id, kind] of [['L01', 'pipe'], ['L02', 'cable']]) {
          const left = parts.left.filter((x) => x.kind === kind); const rows = raw.pipes.filter((r) => of.get(r.id).kind === kind); const named = (list) => list.map((r) => of.get(r.id));
          if (!rows.length && !left.length) { unread.push({ why: 'none.' + kind, check: id }); continue; }
          const least = limitOf(id); if (!least) continue;
          if (!o.grounds) { unread.push({ why: 'ground', check: id }); continue; }
          // The cover is off by as much as the two systems are apart, which nobody has said.
          if (o.heights) unread.push({ why: 'heights', check: id });
          if (o.groundsUnread) unread.push({ why: 'grounds', check: id, n: o.groundsUnread });
          for (const r of rows) if (r.least && !r.above && r.least.cover < least - 1e-6) put(id, of.get(r.id), { cover: r.least.cover, distance: r.least.distance, at: r.least.at, over: r.over, limit: least, source: o.source });
          checks[id].found.sort((a, b) => a.cover - b.cover);
          const lying = rows.filter(lies); const partly = lying.filter((r) => r.least && lacks(r) > 0.01);
          say(id, 'shape', left); say(id, 'above', named(rows.filter((r) => r.above))); say(id, 'steep', named(rows.filter((r) => !lies(r)))); say(id, 'outside', named(lying.filter((r) => !r.least)));
          say(id, 'part', named(partly), { m: partly.reduce((n, r) => n + lacks(r), 0) });
        }
        const inGround = raw.pipes.filter((r) => !r.above).length;
        for (const [id, cross] of /** @type {Array<[string, boolean]>} */ ([['L03', false], ['L04', true]])) {
          const least = parts.pipes.length + parts.left.length < 2 ? -1 : limitOf(id); if (!least) continue;
          if (least < 0 || inGround < 2) { unread.push({ why: 'pair', check: id }); continue; }
          for (const x of raw.pairs) if (x.cross === cross && x.d < least - 1e-6) put(id, of.get(x.a), { d: x.d, dz: x.dz, at: x.at, to: names([of.get(x.b)]), limit: least, source: o.source }, [x.a, x.b]);
          say(id, 'shape', parts.left); if (raw.unmeasured) unread.push({ why: 'many', check: id, n: raw.unmeasured });
        }
        const most = parts.chambers.length ? limitOf('L05') : 0;
        if (!parts.chambers.length) unread.push({ why: 'none.chamber', check: 'L05' });
        if (most) {
          const said = parts.chambers.map((x) => ({ x, got: turnsOf(x) }));
          for (const { x, got } of said) for (const p of got.turns) if (p.turn > most + 1e-6) put('L05', x, { turn: p.turn, a: names([p.a]), b: names([p.b]), limit: most, source: o.source });
          checks.L05.found.sort((a, b) => b.turn - a.turn);
          for (const why of ['flow', 'way', 'open']) say('L05', why, said.filter((s) => s.got.why === why).map((s) => s.x));
          if (said.every((s) => s.got.why === 'one')) unread.push({ why: 'through', check: 'L05' });
        }
        for (const c of Object.values(checks)) { c.ids = Array.from(new Set(c.ids)); c.examples = c.found.slice(0, EXAMPLES); }
        return { checks, unread };
      }

      /** The fall of a pipe between its ends, metre per metre; null for one that stands. @param {number[][]} pts */
      function fallOf(pts) { const a = pts[0]; const b = pts[pts.length - 1]; const flat = Math.hypot(a[0] - b[0], a[1] - b[1]); return flat > 1e-3 && flat >= Math.abs(a[2] - b[2]) ? Math.abs(a[2] - b[2]) / flat : null; }

      /**
       * Another model's terrains in this one's coordinates, by both models' map conversions as data/terrain-source does. @param {string} id @param {string} fromId @param {any[]} terrains
       * @returns {Promise<{terrains: any[], local: boolean}>} local: one of them has no map conversion, so the coordinates are taken to be the same; heights: how their height systems stand to each other when they are not the same (data/geo compareHeights), else null
       */
      async function carried(id, fromId, terrains) {
        const plan = D.require('data/plan-check'); const [place, from] = await Promise.all([plan.placeOf(id), plan.placeOf(fromId)]);
        return carry(terrains, from, place);
      }
      /**
       * Terrains moved from the model they are in to another by both models' map conversions; as they are (`local`) when one has none.
       * `level` is false when a conversion gives no height, so that the heights are taken for the same.
       * @param {any[]} terrains @param {any} from the place of the model they are in @param {any} place the place of the other (data/plan-check placementOf)
       */
      async function carry(terrains, from, place) {
        const map = D.require('data/terrain-source').mappingOf({ place: from }, place, D.require('data/plan-underlay'));
        if (map.local) return { terrains, local: true, level: true, heights: null };
        const pace = turns.pace(); const out = [];
        for (const x of terrains) {
          const points = new Float64Array(x.points.length);
          for (let i = 0; i < points.length; i += 3) {
            const q = map.toProject(x.points[i], x.points[i + 1]); points[i] = q[0]; points[i + 1] = q[1]; points[i + 2] = x.points[i + 2] * map.kz + map.dz;
            if (i % 1500 === 0 && pace.due()) await pace.rest();
          }
          out.push(Object.assign({}, x, { points }));
        }
        return { terrains: out, local: false, level: from.z0 !== null && place.z0 !== null, heights: map.heights };
      }

      /** The model's lines (IfcAlignment), to say where along them a place is. @param {string} id @param {any} ds @param {any} file @returns {Promise<Array<{name: string, line: any}>>} */
      async function linesOf(id, ds, file) {
        if (!(ds && ds.model && (ds.model.types || []).some((x) => x.name === 'IfcAlignment'))) return [];
        const got = await ifcStep.details('alignments', id + ':' + (ds.updatedAt || '') + datasets.waits(id), async () => new Uint8Array(file.bytes)).catch((err) => { D.log('buried-pipes', err); return null; });
        return ((got && got.alignments) || []).map((a) => ({ name: a.name || '', line: alignment.lineOf(a) })).filter((x) => x.line);
      }
      /** Where a place is along the nearest line. @param {Array<{name: string, line: any}>} lines @param {number[]} at @returns {{name: string, station: number, offset: number}|null} */
      function placeAlong(lines, at) { const got = linePlace.nearest(lines, at); return got ? { name: got.item.name, station: got.place.station, offset: got.place.offset } : null; }

      /**
       * Try a model's pipes. @param {string} id
       * @param {{limits?: Record<string, number>, source?: string, ground?: string}} [options] limits: metres, and degrees for `turn`; ground: another model whose terrains are the ground, '' for the model's own
       * @returns {Promise<any>} as analysis/model-health `run`, with `pipes` (the table's rows), `together` (near pairs left out since they hang together), `terrains` (how many), `ground` and `unread`
       */
      async function run(id, options = {}) {
        const t0 = performance.now(); const limits = Object.assign({}, options.limits); const source = String(options.source || '').trim(); const from = options.ground || id;
        const [got, original, other] = await Promise.all([network.read(id, true, true), model.original(id), from === id ? null : datasets.get(from)]); const ds = got.ds;
        const file = from === id ? original : await model.original(from);
        if (!original || !file) throw new Error(D.t('clash.err.nofile', { name: original ? (other && other.name) || from : (ds && ds.name) || id }));
        const parts = partsOf(Object.assign({ fits: await got.fittings(true) }, got)); const read = from !== id || tin.offered(ds) ? await ifcStep.grounds(new Uint8Array(file.bytes)) : { terrains: [], unread: 0 };
        const placed = from === id ? { terrains: read.terrains, local: false, level: true, heights: null } : await carried(id, from, read.terrains);
        const items = placed.terrains.map((x) => ({ points: Float64Array.from(x.points), triangles: Uint32Array.from(x.triangles) })).filter((x) => x.triangles.length); const grounds = items.length;
        const near = source ? Math.max(0, Number(limits.along) || 0, Number(limits.cross) || 0) : 0;
        const raw = await workerParts.compute('buried-pipes', core.source, core.name, { items, pipes: parts.pipes.map((x) => ({ id: x.id, pts: x.pts, lines: x.lines, up: x.up, reach: x.reach })), near, joined: parts.joined, joints: JOINT }, items.flatMap((x) => [x.points.buffer, x.triangles.buffer]));
        const said = check(parts, raw, { limits, source, grounds, groundsUnread: read.unread, heights: !!placed.heights }); const lines = await linesOf(id, ds, original);
        for (const c of Object.values(said.checks)) for (const x of c.examples) if (x.at) x.along = placeAlong(lines, x.at);
        const out = health.resultOf({ checks: said.checks, parts: parts.pipes.length + parts.left.length }, { datasetId: id, name: ds ? ds.name : '', seconds: Math.round((performance.now() - t0) / 100) / 10 }, CHECKS);
        const left = new Set(said.unread.map((u) => u.check)); for (const c of out.checks) if (c.status === 'pass' && left.has(c.id)) c.status = 'unread';
        const byId = new Map(raw.pipes.map((r) => [r.id, r]));
        const pipes = parts.pipes.map((x) => {
          const r = byId.get(x.id);
          return { id: x.id, guid: x.guid, typ: x.typ, namn: x.namn, system: x.system, w: x.size.w, h: x.size.h, length: r.length, fall: x.fitting ? null : fallOf(x.pts), least: r.least, most: r.most, over: r.over, known: r.known, steep: r.steep, along: r.least ? placeAlong(lines, r.least.at) : null, profile: r.profile };
        });
        return Object.assign(out, { limits, source, ground: from === id ? '' : from, groundName: other ? other.name : '', local: placed.local, level: placed.level, heights: placed.heights, terrains: grounds, together: near ? raw.together : 0, chambers: parts.chambers.length, fittings: parts.pipes.filter((x) => x.fitting).length, unread: said.unread, pipes });
      }

      const round = (v, d = 3) => (v === null || v === undefined || !Number.isFinite(v) ? null : Number(v.toFixed(d)));
      const col = (key, type = 'number') => ({ name: D.t('buried.col.' + key), type });
      /** Every pipe as a row. @param {any} r run's @returns {{columns: any[], rows: any[][]}} */
      function tableOf(r) {
        const lined = r.pipes.some((x) => x.along);
        return { columns: [col('name', 'text'), col('guid', 'text'), col('class', 'text'), col('system', 'text'), col('width'), col('height'), col('length'), col('fall'), col('least'), col('distance'), col('x'), col('y'), col('ground'), col('crown'), col('most'), col('over'), col('unknown'),
          ...(lined ? [col('line', 'text'), col('station', 'text'), col('offset')] : [])],
        rows: r.pipes.map((x) => {
          const l = x.least || { at: [] }; const a = x.along || {};
          return [x.namn, x.guid, x.typ, x.system, round(x.w * 1000, 1), round(x.h * 1000, 1), round(x.length), x.fall === null ? null : round(x.fall * 1000, 2), round(l.cover), round(l.distance), round(l.at[0]), round(l.at[1]), round(l.ground), round(l.at[2]), round(x.most), x.least ? round(x.over) : null,
            r.terrains ? round(Math.max(0, x.length - x.steep - x.known)) : null, ...(lined ? [a.name || null, x.along ? alignment.stationText(round(a.station) || 0) : null, round(a.offset)] : [])];
        }) };
      }
      /** The profile of each pipe: a row where the ground over it turns, with the ground, the crown, the bottom and the cover. @param {any} r run's @returns {{columns: any[], rows: any[][]}} */
      function profileOf(r) {
        return { columns: [col('name', 'text'), col('guid', 'text'), col('distance'), col('x'), col('y'), col('ground'), col('crown'), col('bottom'), col('cover')],
          rows: r.pipes.flatMap((x) => x.profile.map((p) => [x.namn, x.guid, round(p[0]), round(p[1]), round(p[2]), round(p[3]), round(p[4]), round(2 * p[5] - p[4]), p[3] === null ? null : round(p[3] - p[4])])) };
      }
      return { CHECKS, LIMITS, offered, lineOf, partsOf, turnsOf, check, carry, run, tableOf, profileOf };
    });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Where the flow goes in a model's installations (P-722): the network of analysis/network-checks with its ports' places in the file
 * (data/ifc-step placements), as arrows through each part from where the flow comes in to where it goes out, and the open ends.
 *
 * SOURCE is flow out of the part and SINK flow into it. A port that says nothing takes the way of what it is connected to, and a
 * part of two ports passes it on, so one pump's direction is seen through its whole pipe; an arrow found so is marked `found`.
 * Without Python and without geometry; the places are in metres in the model's own coordinates.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/network-flow', ['data/model', 'data/ifc-step', 'analysis/network-checks', 'data/datasets', 'data/run-line', 'analysis/schedule'], (model, ifcStep, network, datasets, runLine, schedule) => {
    /** A part of more arrows than this (a manifold, a distribution board) shows none of its own. */
    const MOST = 16;

    /**
     * The arrows and the open ends of a network. @param {any} net network-checks' networkOf @param {Record<string, number[]>} places by GlobalId, the place first
     * @returns {{arrows: Array<{id: number, from: number[], to: number[], system: string, found: boolean, both: boolean}>, open: Array<{guid: string, name: string, at: number[], dir: number[]|null, flow: string, kind: string, system: string, port: number, named: string, beside: string[], measures?: any, owner: {id: number, guid: string, typ: string, namn: string}}>, unplaced: number}}
     *   `flow` '' where nothing says it; `dir`: the way out of the part, null where nothing says it; `named`: the name of the one system the part is in; `beside`: the kinds of its other ports' systems; `unplaced`: how many ports of the parts have no place
     */
    function flowOf(net, places) {
      const way = network.waysOf(net);
      const at = (p) => { const x = places[p.guid]; return x ? x.slice(0, 3) : null; };
      /** The way out of a straight part at a port: away from its other port. */
      const outOf = (n, p, a) => {
        const b = n.through && n.ports.length === 2 && /SEGMENT$/i.test(n.typ) ? at(n.ports.find((o) => o !== p)) : null;
        const l = b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : 0;
        return l > 1e-6 && b ? a.map((v, i) => (v - b[i]) / l) : null;
      };
      /**
       * The way out by the port's own axis, which IFC lays along the flow, into the part for a SINK. A port turned as its part says nothing of
       * it, and one whose axis points into the part is not turned that way.
       */
      const facing = (n, p) => {
        const a = places[p.guid]; const b = places[n.guid]; if (!a || !b || a.length < 9 || b.length < 9) return null;
        if (a.slice(3).every((v, i) => Math.abs(v - b[i + 3]) < 1e-4)) return null;
        const out = a.slice(6, 9).map((v) => (p.flow === 'SINK' ? -v : v) + 0);
        return out[0] * (a[0] - b[0]) + out[1] * (a[1] - b[1]) + out[2] * (a[2] - b[2]) < -1e-3 ? null : out;
      };
      /** The name of the one system a part is in; of a part in several no port says which is its. */
      const names = new Map(); for (const s of net.systems.values()) for (const n of s.members) names.set(n, names.has(n) ? '' : s.name);
      const arrows = []; const open = []; let unplaced = 0;
      for (const n of net.nodes.values()) {
        const into = []; const out = [];
        for (const p of n.ports) {
          const where = at(p);
          if (!where) { unplaced++; continue; }
          const flow = way.get(p) || '';
          if (!p.to.length) open.push({ guid: p.guid, name: p.name, at: where, dir: outOf(n, p, where) || facing(n, p), flow, kind: p.kind, system: p.system, port: p.id, named: names.get(n) || '',
            beside: n.ports.filter((o) => o !== p).map((o) => o.system), owner: { id: n.id, guid: n.guid, typ: n.typ, namn: n.namn } });
          if (flow !== 'SOURCE' && flow) into.push([p, where, flow]);
          if (flow !== 'SINK' && flow) out.push([p, where, flow]);
        }
        if (into.length * out.length > MOST) continue;
        for (const [p, from, one] of into) for (const [q, to, two] of out) {
          const both = one === 'SOURCEANDSINK' && two === one;
          // Both ways between two ports is one line, not one for each way.
          if (p === q || (both && p.id > q.id)) continue;
          arrows.push({ id: n.id, from, to, system: p.system || q.system, found: !p.flow || !q.flow, both });
        }
      }
      return { arrows, open, unplaced };
    }

    /**
     * The size at each open port, by what the port says and its segment's profile (network-checks' measuresOf), for a run that goes on from
     * it. A size that cannot be read is left out. @param {string} datasetId @param {any[]} open @param {any} bytes
     */
    async function sized(datasetId, open, bytes) {
      if (!open.length) return;
      const ds = await datasets.get(datasetId); const key = datasetId + ':' + ((ds && ds.updatedAt) || '') + datasets.waits(datasetId); const own = async () => new Uint8Array(bytes);
      const read = (work) => work.then((x) => new Map(x)).catch((err) => { D.log('network-flow', err); return new Map(); });
      const runs = Array.from(new Set(open.filter((p) => /SEGMENT$/i.test(p.owner.typ)).map((p) => p.owner.id)));
      const bodies = runs.length ? await read(ifcStep.runShapes(key, own, runs)) : new Map(); const sizes = await read(ifcStep.portSizes(key, own, open.map((p) => p.port)));
      for (const p of open) p.measures = network.measuresOf(sizes.get(p.port), bodies.get(p.owner.id));
    }

    /**
     * The flow of a model dataset, null when it has no installations or its file is not kept. @param {string} datasetId
     * @returns {Promise<ReturnType<typeof flowOf>|null>}
     */
    async function read(datasetId) {
      const { elements, net } = await network.load(datasetId);
      if (!elements.length || !net.ports.size) return null;
      const file = await model.original(datasetId);
      if (!file) return null;
      const flow = flowOf(net, await ifcStep.placements(file.bytes));
      await sized(datasetId, flow.open, file.bytes);
      return flow;
    }
    /**
     * A network's straight segments with their lines and sizes, for a run that branches off from one, and its fittings of three segments
     * (data/run-net). @param {any} net network-checks' networkOf @param {Map<number, any>} runs by id, data/ifc-shape's runs @param {Record<string, number[]>} places @param {Set<number>} [boxes] fittings that are junction boxes, so no tees
     * @param {Map<number, string>} [said] what the type says a part is, by id, where its own class does not (typedAs)
     */
    function segmentsOf(net, runs, places, boxes = new Set(), said = new Map()) {
      const segs = []; const joints = []; const far = (/** @type {number[]} */ a, /** @type {number[]} */ b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); const way = network.waysOf(net);
      const named = new Map(); for (const s of net.systems.values()) for (const n of s.members) named.set(n, named.has(n) ? '' : s.name);
      for (const n of net.nodes.values()) {
        if (boxes.has(n.id)) continue;
        if (/FITTING$/i.test(n.typ)) {
          const beside = n.ports.length === 3 ? n.ports.map((/** @type {any} */ p) => (p.to.length === 1 ? p.to[0].owner : null)) : [];
          if (beside.length && beside.every((/** @type {any} */ o) => o && /SEGMENT$/i.test(o.typ))) joints.push({ id: n.guid, segs: beside.map((/** @type {any} */ o) => o.guid) });
          continue;
        }
        const run = /SEGMENT$/i.test(n.typ) ? runs.get(n.id) : null; const line = run && run.size ? runLine.lineOf(run) : null; if (!line) continue;
        const [a, b] = [line.stretches[0].a, line.stretches[line.stretches.length - 1].b]; let flow = ''; const ends = /** @type {string[]} */ (['', '']);
        for (const p of n.ports) { const at = places[p.guid]; const goes = way.get(p); if (!at) continue; const first = far(at, a) < far(at, b); if (Math.min(far(at, a), far(at, b)) < 0.002) ends[first ? 0 : 1] = p.guid; if (!goes) continue; flow = goes === 'SOURCEANDSINK' ? 'both' : (goes === 'SINK') === first ? 'along' : 'against'; }
        segs.push({ id: n.guid, ids: [n.guid, String(n.id)], kind: (n.ports[0] && n.ports[0].kind) || (/^IFC(PIPE|DUCT|CABLECARRIER|CABLE)SEGMENT$/i.exec(n.typ) || ['', ''])[1].toUpperCase() || said.get(n.id) || '', line, across: run.size.w, upright: run.size.h, round: !!run.size.round, hollow: !!run.wall, ends,
          flow, system: (n.ports.find((/** @type {any} */ p) => p.system) || { system: '' }).system, named: named.get(n) || '', storey: null });
      }
      return { segs, joints };
    }
    /**
     * The junction boxes in the file, for more cables from them (data/cable-joint, P-1839). @param {any} net @param {Array<[number, any]>} bodies data/ifc-shape's mouths, whose box is in the element's own axes @param {Record<string, number[]>} places
     * @param {Array<{id: number, pos: ArrayLike<number>, ix: ArrayLike<number>}>} [meshes] engines/ifc's bodies of them, for one that is not a box along its own axes (P-1854)
     */
    function boxesOf(net, bodies, places, meshes = []) {
      const named = new Map(); for (const s of net.systems.values()) for (const n of s.members) named.set(n, named.has(n) ? '' : s.name);
      return bodies.flatMap(([id, b]) => {
        const n = net.nodes.get(id); if (!n || !b || !b.placement || !b.min.every((/** @type {number} */ v, /** @type {number} */ i) => b.max[i] - v > 1e-4)) return [];
        const { o, x, y, z } = b.placement; const axes = [x, y, z]; const mid = b.min.map((/** @type {number} */ v, /** @type {number} */ i) => (v + b.max[i]) / 2);
        const taken = n.ports.map((/** @type {any} */ p) => places[p.guid]).filter(Boolean).map((/** @type {number[]} */ p) => axes.map((a) => a.reduce((/** @type {number} */ sum, /** @type {number} */ v, /** @type {number} */ k) => sum + v * (p[k] - o[k]), 0)));
        const main = { id: n.guid, ids: [n.guid, String(n.id)], across: 0, kind: 'CABLE', system: (n.ports.find((/** @type {any} */ p) => p.system) || { system: '' }).system, named: named.get(n) || '' };
        return [{ id: n.guid, ids: main.ids, storey: null, along: x, at: [0, 1, 2].map((k) => o[k] + x[k] * mid[0] + y[k] * mid[1] + z[k] * mid[2]), frame: Object.assign({ axes, min: b.min, max: b.max }, aslant(axes, o, b, meshes.find((m) => m.id === id))), taken, main }];
      });
    }
    /** The body in the element's own axes when it does not fill the box round it. @param {number[][]} axes @param {number[]} o @param {{min: number[], max: number[]}} box @param {{pos: ArrayLike<number>, ix: ArrayLike<number>}|undefined} mesh */
    function aslant(axes, o, box, mesh) {
      if (!mesh) return {}; const pos = /** @type {number[]} */ ([]); for (let i = 0; i + 2 < mesh.pos.length; i += 3) for (const a of axes) pos.push(a[0] * (mesh.pos[i] - o[0]) + a[1] * (mesh.pos[i + 1] - o[1]) + a[2] * (mesh.pos[i + 2] - o[2])); let six = 0;
      for (let i = 0; i + 2 < mesh.ix.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => pos.slice(3 * mesh.ix[i + k], 3 * mesh.ix[i + k] + 3)); six += a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
      return Math.abs(six) / 6 > 0.999 * box.min.reduce((v, x, k) => v * (box.max[k] - x), 1) ? {} : { mesh: { pos, ix: mesh.ix } };
    }
    /** What the types say their elements are, JUNCTIONBOX, PIPE, DUCT, CABLECARRIER or CABLE: IFC2X3, whose schema has no classes for the parts themselves, says it so (P-1854, P-1895). @param {string} datasetId @returns {Promise<Map<number, string>>} */
    async function typedAs(datasetId) {
      const { engine } = await datasets.ensureOpen(datasetId); const rows = async (/** @type {string} */ sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const types = new Map((await rows("select id, upper(typ) from _entities where upper(typ) in ('IFCJUNCTIONBOXTYPE', 'IFCPIPESEGMENTTYPE', 'IFCDUCTSEGMENTTYPE', 'IFCCABLECARRIERSEGMENTTYPE', 'IFCCABLESEGMENTTYPE')")).map((/** @type {any[]} */ r) => /** @type {[number, string]} */ ([Number(r[0]), String(r[1]).replace(/^IFC|(SEGMENT)?TYPE$/g, '')]))); if (!types.size) return new Map();
      const refs = (/** @type {any} */ x) => [x].flat().map((r) => (r && r.r !== undefined ? Number(r.r) : 0)).filter(Boolean);
      return new Map((await rows("select attribut from _entities where upper(typ) = 'IFCRELDEFINESBYTYPE'")).map((/** @type {any[]} */ r) => schedule.argsOf(String(r[0] || ''))).flatMap((/** @type {any[]} */ a) => { const kind = types.get(refs(a[5])[0]); return kind ? refs(a[4]).map((id) => /** @type {[number, string]} */ ([id, kind])) : []; }));
    }
    /** segmentsOf and boxesOf of a model dataset; none when its file is not kept. @param {string} datasetId */
    async function segments(datasetId) {
      const { net } = await network.load(datasetId); const file = await model.original(datasetId); const ids = Array.from(net.nodes.values()).filter((/** @type {any} */ n) => /SEGMENT$/i.test(n.typ)).map((/** @type {any} */ n) => n.id);
      const said = await typedAs(datasetId); const held = Array.from(net.nodes.values()).filter((/** @type {any} */ n) => /^IFCJUNCTIONBOX$/i.test(n.typ) || said.get(n.id) === 'JUNCTIONBOX'); const boxes = held.map((/** @type {any} */ n) => n.id); if (!file || !(ids.length || boxes.length)) return { segs: [], joints: [], boxes: [] };
      const meshes = () => D.require('engines/ifc-said').bodies(file.bytes, Array.from(new Set(held.map((/** @type {any} */ n) => String(n.typ).toUpperCase()))), { ids: boxes }).catch((/** @type {any} */ err) => { D.log('network-flow', err); return []; });
      const ds = await datasets.get(datasetId); const key = datasetId + ':' + ((ds && ds.updatedAt) || '') + datasets.waits(datasetId); const own = async () => file.bytes; const places = await ifcStep.placements(file.bytes);
      return Object.assign(segmentsOf(net, new Map(ids.length ? await ifcStep.runShapes(key, own, ids) : []), places, new Set(boxes), said), { boxes: boxes.length ? boxesOf(net, await ifcStep.mouths(key, own, boxes), places, await meshes()) : [] });
    }
    return { flowOf, read, segmentsOf, boxesOf, segments };
  });
})();

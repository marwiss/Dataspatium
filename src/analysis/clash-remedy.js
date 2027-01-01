// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Proposals of measures for one clash of analysis/clash (P-429), on the person's button: moves of the element that gives way, each with
 * its distance and the new clashes it would make among the files checked, and the hole a wall or a slab needs where something goes
 * through it. Reckoned in the IFC worker (analysis/clash-remedy-core) on the same bodies as the check. The one that gives way is the
 * one the sorting names (analysis/clash-triage), but never a wall or a slab when the other is something else. A move becomes a step
 * of a change set (transform_elements in the storey's plane) in the file that has the element, and the hole one in the file that has the
 * wall or the slab (create_opening, create_slab_opening); nothing is changed here.
 * The insulation of a pipe or a duct (analysis/clash-coverings) is one with it (P-1592): the two move together, the hole is made for
 * both, and the insulation is never moved alone nor given a hole.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/clash-remedy', ['data/model', 'data/datasets', 'engines/ifc-said', 'analysis/clash', 'analysis/clash-coverings', 'data/ifc-step', 'analysis/clash-wholes'], (model, datasets, ifc, clash, coverings, ifcStep, wholes) => {
    /** What stays and gets a hole: walls, slabs and roofs. */
    const HOST = /^Ifc(Wall|Slab|Roof|Plate|Covering|CurtainWall)/;
    /** What a hole is never made for: what fills or lines the host itself. */
    const NOT_THROUGH = /^Ifc(Wall|Slab|Roof|Plate|Covering|CurtainWall|Door|Window|Stair|Railing|Furni|SystemFurniture)/;
    /** The longest move proposed, in metres. */
    const MOST = 1;

    /** Which side gives way. @param {any} c a clash @param {'a'|'b'} moves the sorting's @returns {'a'|'b'} */
    function yields(c, moves) {
      const host = (k) => HOST.test((c[k].covers || c[k]).typ); const other = moves === 'a' ? 'b' : 'a';
      return host(moves) && !host(other) ? other : moves;
    }

    /**
     * The pipe or the duct an element is, or is the insulation of, with all its insulation. @param {any} el a clash's element
     * @returns {Promise<{el: any, with: any[]}>}
     */
    async function unitOf(el) {
      const covers = await coverings.read(el.datasetId); const own = covers.get(Number(el.id)); const id = own ? own.id : Number(el.id);
      const around = Array.from(covers).filter(([, host]) => host.id === id).map(([covering]) => covering);
      if (!own && !around.length) return { el, with: [] };
      const infos = await clash.infoOf(el.datasetId, [id].concat(around)); const at = (x) => Object.assign({ id: x, guid: '', typ: '', namn: '', vaning: '' }, infos.get(x) || {}, { datasetId: el.datasetId });
      return { el: own ? at(id) : el, with: around.map(at) };
    }

    /**
     * The names of what an installation's element is connected to by its ports, which a move of it alone leaves behind.
     * @param {any} el a clash's element @returns {Promise<string[]>}
     */
    async function joinedTo(el) {
      try {
        const { net } = await D.require('analysis/network-checks').load(el.datasetId); const own = net.nodes.get(Number(el.id)); const out = new Set();
        if (own) for (const [a, b] of net.links) if (a === own || b === own) out.add(a === own ? b : a);
        return Array.from(out, (n) => [n.typ, n.namn].filter(Boolean).join(' '));
      } catch (err) { D.log('clash-remedy', err); return []; }
    }
    /**
     * The proposals for a clash. @param {any} result analysis/clash's result, made here @param {any} c one of its clashes
     * @param {{moves: 'a'|'b', gap?: number}} o moves: the side the sorting lets give way; gap: the clearance wanted in metres
     * @returns {Promise<{side: 'a'|'b', mover: any, with: any[], gap: number, moves: any[], joined: string[], opening: any|null, host: any|null}>} the points and moves in the host's
     *   coordinates; mover: the element that gives way, with the insulation that follows it; host: the wall or the slab the hole is for; joined: what the mover is connected to
     */
    async function propose(result, c, o) {
      const files = [];
      const at = (x) => result.files.findIndex((f) => f.datasetId === x.datasetId);
      for (const f of result.files) {
        const original = await model.original(f.datasetId);
        if (!original) throw new Error(D.t('clash.err.nofile', { name: f.name }));
        files.push({ bytes: original.bytes instanceof Uint8Array ? original.bytes : new Uint8Array(original.bytes), ids: await clash.idsOf(f.datasetId, null), place: f.placed.matrix, reach: Object.fromEntries(await D.require('analysis/profile-insulation').read(f.datasetId)) });
      }
      const units = { a: await unitOf(await clash.solidOf(c.a)), b: await unitOf(await clash.solidOf(c.b)) }; const a = units.a.el; const b = units.b.el;
      const side = yields({ a, b }, o.moves); const mover = units[side]; const other = units[side === 'a' ? 'b' : 'a'];
      const gap = o.gap !== undefined && o.gap >= 0 ? o.gap : c.kind === 'clearance' ? Number(result.spec.clearance) || 0.05 : 0.05;
      const host = HOST.test(a.typ) && !NOT_THROUGH.test(b.typ) ? units.a : HOST.test(b.typ) && !NOT_THROUGH.test(a.typ) ? units.b : null;
      // A whole is one body with its parts (P-2637), also in a report from a server, which does not say them all.
      const trees = new Map(); for (const id of new Set([a.datasetId, b.datasetId])) trees.set(id, await wholes.read(id, await coverings.read(id)));
      const ref = (u) => ({ model: at(u.el), id: Number(u.el.id), with: u.with.map((x) => x.id).concat(wholes.partsOf(trees.get(u.el.datasetId), Number(u.el.id))) });
      let got;
      try {
        got = await ifc.remedy(files, { mover: ref(mover), other: ref(other), host: host ? ref(host) : null, through: host ? ref(host === units.a ? units.b : units.a) : null }, { gap, most: MOST, tolerance: Number(result.spec.tolerance) || 0.002 });
      } finally { ifc.release(); }
      const infos = await Promise.all(result.files.map((f, i) => clash.infoOf(f.datasetId, got.moves.flatMap((m) => m.hits.filter((h) => h.model === i).map((h) => h.id)))));
      return { side, mover: mover.el, with: mover.with, gap, host: host ? host.el : null, opening: got.opening, joined: got.moves.length ? await joinedTo(mover.el) : [], moves: got.moves.map((m) => Object.assign({}, m, { hits: m.hits.map((h) => Object.assign({ id: h.id, typ: '', namn: '' }, infos[h.model].get(h.id) || {}, { datasetId: result.files[h.model].datasetId })) })) };
    }

    /**
     * A move of the host's coordinates in the plane of an element's storey in its own file.
     * @param {number[]} move @param {number[]|null} matrix the file's place (column-major, Y up) @param {number} angle the storey's, in radians
     */
    function inStorey(move, matrix, angle) {
      let [x, y, z] = move;
      if (matrix) {
        // Back through the place's turn: its transpose over its scale squared, in the view's axes (x, z, −y).
        const m = matrix; const v = [x, z, -y]; const s = m[0] * m[0] + m[1] * m[1] + m[2] * m[2] || 1;
        const w = [0, 4, 8].map((k) => (m[k] * v[0] + m[k + 1] * v[1] + m[k + 2] * v[2]) / s);
        x = w[0]; y = -w[2]; z = w[1];
      }
      const a = -angle; const mm = (v) => Math.round(v * 1e4) / 1e4 + 0;
      return { dx: mm(x * Math.cos(a) - y * Math.sin(a)), dy: mm(x * Math.sin(a) + y * Math.cos(a)), dz: mm(z) };
    }
    /** A point of the host's coordinates in an element's own file. @param {number[]} p @param {number[]|null} matrix the file's place, as inStorey's */
    function inFile(p, matrix) {
      if (!matrix) return p.slice();
      const d = inStorey(p, matrix, 0); const o = inStorey([matrix[12], -matrix[14], matrix[13]], matrix, 0);
      return [d.dx - o.dx, d.dy - o.dy, d.dz - o.dz];
    }
    /** Each file asked of is held under a name of its own. */ let asked = 0;
    /**
     * The step that cuts the hole proposed in the wall or the slab that has it; none for a wall that is not straight, for one with neither an axis nor parts, a roof or another
     * host, which the person cuts by hand. @param {Uint8Array} bytes the host's file @param {number[]|null} matrix its place, as inStorey's
     * @param {any} el the host element @param {any} opening the proposal's
     * @returns {Promise<Array<{tool: string, args: any}>>}
     */
    async function holeIn(bytes, matrix, el, opening) {
      const plan = await ifcStep.plan(bytes); const has = (list) => (list || []).find((x) => Number(x.id) === Number(el.id));
      const storey = plan.storeys.find((s) => has(s.axes) || has(s.outlines)) || plan.storeys.find((s) => s.name === el.vaning);
      if (!storey) return [];
      const mm = (v) => Math.round(v * 1e3) / 1e3 + 0; const angle = -storey.frame.angle;
      const at = (p) => { const q = inFile(p, matrix); const x = q[0] - storey.frame.origin[0]; const y = q[1] - storey.frame.origin[1]; return [x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)]; };
      if (/^IfcSlab/.test(el.typ) && opening.flat) {
        const u = opening.across; const v = [-u[1], u[0], 0]; const c = opening.centre;
        const corner = (/** @type {number} */ a, /** @type {number} */ b) => at([0, 1, 2].map((k) => c[k] + u[k] * a * opening.width / 2 + v[k] * b * opening.height / 2)).map(mm);
        return [{ tool: 'create_slab_opening', args: { slab_id: el.guid || el.id, outline: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], depth: null, side: null, name: null } }];
      }
      const axis = has(storey.axes);
      if (!/^IfcWall/.test(el.typ) || opening.flat || (axis && (axis.bent || axis.pts.length !== 2))) return [];
      // The opening is placed in the wall's own frame, whose foot need not be the storey's level nor its origin the axis's start.
      const places = await ifcStep.placements(bytes); const foot = places[el.guid];
      if (!foot) return [];
      if (!axis) {
        // A wall whose body is its parts may lack an axis (P-2719): the core cuts through them all, along the wall's own x, when the hole lies along it.
        const o = inStorey(opening.across, matrix, 0);
        if (Math.abs(o.dx * foot[3] + o.dy * foot[4]) < 0.9999 * Math.hypot(o.dx, o.dy)) return [];
        const facts = await ifcStep.shape('hole:' + (++asked), async () => bytes, Number(el.id));
        if (!facts || facts.items.length || !facts.parts.length) return [];
      }
      const q = inFile(opening.centre, matrix); const along = (q[0] - foot[0]) * foot[3] + (q[1] - foot[1]) * foot[4];
      return [{ tool: 'create_opening', args: { wall_id: el.guid || el.id, offset: mm(along - opening.width / 2), sill: mm(q[2] - opening.height / 2 - foot[2]), width: opening.width, height: opening.height, fill: null, name: null } }];
    }
    /** holeIn for a clash's host. @param {any} result @param {any} el @param {any} opening */
    async function holeOf(result, el, opening) {
      const f = result.files.find((x) => x.datasetId === el.datasetId); const original = await model.original(el.datasetId);
      return original ? holeIn(original.bytes, f ? f.placed.matrix : null, el, opening) : [];
    }
    /** The change set's step for a move. @param {any} result @param {any} el the element moved @param {number[]} move @param {any[]} [along] its insulation, moved in the same step @param {boolean} [follow] what it is connected to goes along @returns {Promise<Array<{tool: string, args: any}>>} */
    async function stepsOf(result, el, move, along = [], follow = false) {
      const f = result.files.find((x) => x.datasetId === el.datasetId);
      const original = await model.original(el.datasetId);
      const plan = original ? await ifcStep.plan(original.bytes) : null;
      const storey = plan ? plan.storeys.find((s) => s.name === el.vaning) : null;
      return [{ tool: 'transform_elements', args: Object.assign({ ids: [el].concat(along).map((x) => x.guid || x.id) }, inStorey(move, f ? f.placed.matrix : null, storey && storey.frame ? storey.frame.angle : 0), follow ? { follow: true } : {}) }];
    }
    return { MOST, yields, propose, joinedTo, inStorey, inFile, holeIn, holeOf, stepsOf };
  });
})();

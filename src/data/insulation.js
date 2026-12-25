// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The insulation of pipes and ducts (P-1603): which parts of an installation a choice takes in, which of them are insulated already, and
 * the steps that insulate them. IFC's insulation is an element of its own, an IfcCovering INSULATION that is a part of the pipe
 * (IfcRelAggregates) or covers it, so that it is counted, coloured and checked for clashes; its thickness is its body's and its material's
 * and has no property. A layer of insulation in a pipe's own profile is another way of saying it, which is read but not made.
 *
 * And the box in front of a side of an element that is its service space (P-1604), IFC's representation 'Clearance'.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/insulation', ['data/datasets', 'analysis/network-checks', 'analysis/network-run', 'analysis/clash-coverings'], (datasets, network, runs, coverings) => {
    /** What is insulated: segments and fittings of pipes and ducts, IFC2X3's flow parts too. */
    const TAKES = /^Ifc(Pipe|Duct|Flow)(Segment|Fitting)$/i;
    /** How far from the part chosen: it alone, its run to the next branch, change of size or appliance, or its whole system. */
    const EXTENTS = ['part', 'run', 'system'];
    const rowsOf = (/** @type {any} */ res) => (res[0] ? res[0].values : []);
    const kindOf = (/** @type {any} */ text) => { const m = /\.([A-Z_0-9]+)\.\s*\)?\s*;?\s*$/i.exec(String(text || '')); return m && !/^NOTDEFINED$/i.test(m[1]) ? m[1].toUpperCase() : ''; };

    /**
     * The installations of a model as they are to be insulated. @param {string} datasetId
     * @returns {Promise<{net: any, kinds: Map<number, string>, own: Map<number, number[]>}>} kinds: the fittings' PredefinedType, their type's when they have none; own: the insulation of each part
     */
    async function read(datasetId) {
      const [{ net }, covers, { engine }] = [await network.load(datasetId), await coverings.read(datasetId), await datasets.ensureOpen(datasetId)];
      const said = new Map(rowsOf(await engine.exec("select id, attribut from _entities where upper(typ) like 'IFC%FITTING' or upper(typ) like 'IFC%FITTINGTYPE' or upper(typ) = 'IFCCOVERING'")).map((/** @type {any} */ r) => [Number(r[0]), kindOf(r[1])]));
      const kinds = new Map(Array.from(said).filter(([id, kind]) => kind && net.nodes.has(id)));
      for (const [text] of rowsOf(await engine.exec("select attribut from _entities where upper(typ) = 'IFCRELDEFINESBYTYPE'"))) {
        const m = /\(([#\d,\s]+)\)\s*,\s*#(\d+)\s*\)?\s*$/.exec(String(text || '')); const kind = m && said.get(Number(m[2]));
        if (m && kind) for (const x of m[1].match(/\d+/g) || []) if (net.nodes.has(Number(x)) && !kinds.has(Number(x))) kinds.set(Number(x), kind);
      }
      const own = new Map();
      for (const [covering, host] of covers) if (said.get(covering) === 'INSULATION') own.set(host.id, (own.get(host.id) || []).concat([covering]));
      return { net, kinds, own };
    }

    /**
     * The parts that a choice takes in, only those that can be insulated. @param {{net: any, kinds: Map<number, string>}} got read's @param {any[]} ids @param {string} extent one of EXTENTS @returns {number[]}
     */
    function partsOf(got, ids, extent) {
      const out = new Set(); const systems = Array.from(got.net.systems.values());
      for (const id of ids.map(Number)) {
        const node = got.net.nodes.get(id); if (!node) continue;
        const near = extent === 'run' ? runs.runOf(got.net, id, got.kinds) : [];
        const with_ = extent === 'system' ? systems.filter((/** @type {any} */ s) => s.members.has(node)).flatMap((/** @type {any} */ s) => Array.from(s.members, (/** @type {any} */ n) => n.id)) : near;
        for (const x of with_.length ? with_ : [id]) if (TAKES.test(got.net.nodes.get(x).typ)) out.add(x);
      }
      return Array.from(out);
    }

    /**
     * The steps that insulate parts. A part that has insulation gets the new thickness in its place, since the core makes no second one.
     * @param {any[]} refs ids of the model or refs of the change set @param {{thickness: number, material?: string, name?: string, type?: string|null, own?: Map<any, number[]>}} o thickness in metres; material: written as the only
     *   layer of a new type, which `named` words; type: a type to take instead; own: read's @param {(material: string, thickness: number) => string} named the new type's name
     * @returns {Array<{tool: string, args: any}>} as ui/bearbeta/model-tools addAll takes them
     */
    function stepsFor(refs, o, named) {
      const has = (/** @type {any} */ id) => (o.own && o.own.get(Number(id))) || []; const old = refs.flatMap(has); const bare = refs.filter((id) => !has(id).length);
      const material = String(o.material || '').trim(); const out = /** @type {any[]} */ ([]);
      if (bare.length) {
        const made = !o.type && !!material;
        if (made) out.push({ tool: 'define_type', args: { kind: 'covering', name: named(material, o.thickness), predefined_type: 'INSULATION', layers: [{ material, thickness: o.thickness, category: null, role: 'insulation' }] } });
        // A type has its thickness in its layer.
        const args = (/** @type {any} */ type) => ({ ids: bare, predefined_type: 'INSULATION', thickness: type ? null : o.thickness, type, name: String(o.name || '').trim() || null });
        out.push({ tool: 'create_coverings', args: made ? (/** @type {string[]} */ made_) => args(made_[0]) : args(o.type || null) });
      }
      if (old.length) out.push({ tool: 'update_coverings', args: { ids: old, thickness: o.thickness } });
      return out;
    }

    /** The box round a body in the element's own axes. @param {ArrayLike<number>} pos x, y, z per corner, in the model's @param {{o: number[], x: number[], y: number[], z: number[]}} place the element's @returns {{min: number[], max: number[]}} */
    function boxOf(pos, place) {
      const min = [Infinity, Infinity, Infinity]; const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i + 2 < pos.length; i += 3) inAxes([pos[i], pos[i + 1], pos[i + 2]], place).forEach((v, k) => { min[k] = Math.min(min[k], v); max[k] = Math.max(max[k], v); });
      return { min, max };
    }
    /** A point of the model in an element's own axes. @param {number[]} p @param {{o: number[], x: number[], y: number[], z: number[]}} place */
    const inAxes = (p, place) => [place.x, place.y, place.z].map((d) => d.reduce((sum, v, k) => sum + v * (p[k] - place.o[k]), 0));
    /** The side of a box a point is nearest: the axis and which way. @param {{min: number[], max: number[]}} box @param {number[]} p in the same axes @param {boolean} [plan] only the upright sides, for a point seen from above */
    function sideOf(box, p, plan) {
      let best = { axis: 0, way: 1, far: Infinity };
      for (let axis = 0; axis < (plan ? 2 : 3); axis++) for (const way of [-1, 1]) { const far = Math.abs(p[axis] - (way < 0 ? box.min[axis] : box.max[axis])); if (far < best.far) best = { axis, way, far }; }
      return best;
    }
    /**
     * The service space before a side: as wide as the side and so much wider at each edge, out from it. @param {{min: number[], max: number[]}} box @param {{axis: number, way: number}} side
     * @param {{out: number, more?: number, height?: number|null}} o metres; height: from the element's foot, the side's own when none @returns {{x: number, y: number, depth: number, at: number[]}} as set_clearance takes it, `at` the middle of its underside
     */
    function spaceAt(box, side, o) {
      const min = box.min.slice(); const max = box.max.slice(); const more = o.more || 0;
      for (let k = 0; k < 2; k++) if (k !== side.axis) { min[k] -= more; max[k] += more; }
      if (side.axis !== 2 && o.height) max[2] = min[2] + o.height;
      if (side.way > 0) { min[side.axis] = box.max[side.axis]; max[side.axis] = min[side.axis] + o.out; } else { max[side.axis] = box.min[side.axis]; min[side.axis] = max[side.axis] - o.out; }
      const tidy = (/** @type {number} */ v) => Math.round(v * 1e4) / 1e4 + 0;
      return { x: tidy(max[0] - min[0]), y: tidy(max[1] - min[1]), depth: tidy(max[2] - min[2]), at: [tidy((min[0] + max[0]) / 2), tidy((min[1] + max[1]) / 2), tidy(min[2])] };
    }
    return { TAKES, EXTENTS, read, partsOf, stepsFor, boxOf, inAxes, sideOf, spaceAt };
  });
})();

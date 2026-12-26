// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Objects made of objects in the clash check: one rule for every element with parts (P-2637, P-2643), the walls' of Dataregium's check too.
 * - An element belongs to the first of ITSELF over it in IfcRelAggregates (a wall, a slab, a roof, a door, a window, a stair ...), or else to the
 *   outermost whole. What is of ITSELF belongs to nothing: a door is no part of its wall, and a wall no part of a house's module.
 * - A slab that is a direct part of a roof, a stair or a ramp without a body is a part of it, and so is what the slab is made of: the roof is told once.
 *   Under a roof with a body, or under anything else, the slab is its own, and so it is where the slabs were asked for and the roof was not.
 * - A whole without a body has its parts' clashes with the same thing as one: the greatest depth, the least distance, and the parts hit with
 *   it. It keeps the GlobalId it had when it was one body, and an approval stands. A set of the parts alone keeps each part.
 * - A whole with a body keeps its own clash, and its parts' with the same thing are left out and counted. What only a part meets is the part's.
 * - A whole is no clash with a part of itself at any depth, nor with its own covering (IfcRelCoversBldgElements), whichever of them was hit.
 * - Two parts of one whole are never made one: what clashes in it is told on the parts, where both were asked for.
 *   What is made to lie together is left out and counted: parts near each other, and a bolt, a nail or a weld in what it joins (`belongs`), but for
 *   one drawn twice. A bar in its own concrete is a part against its whole, above.
 * - Clashes of kind `space` are told for themselves. The rule is each file's, since IfcRelAggregates is.
 * The insulation of a pipe is no part here (analysis/clash-coverings). Pure but for `read`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/clash-wholes', ['data/datasets', 'data/counted-once', 'data/model', 'data/ifc-step'], (datasets, once, model, ifcStep) => {
    const HOST = /^IFC(WALL|SLAB)(STANDARDCASE|ELEMENTEDCASE)?$/; const ITSELF = /^IFC((WALL|SLAB|DOOR|WINDOW)(STANDARDCASE|ELEMENTEDCASE)?|CURTAINWALL|ROOF|STAIR|RAMP)$/;
    /** What is made of slabs, and those slabs. */
    const OF_SLABS = /^IFC(ROOF|STAIR|RAMP)$/; const SLAB = /^IFCSLAB(STANDARDCASE|ELEMENTEDCASE)?$/;

    /** The representations that are no body (IfcShapeRepresentation's RepresentationIdentifier). */
    const NO_BODY = /^'(Axis|Box|FootPrint|Profile|Plan|Annotation|CoG|Clearance|Lighting|Reference|SurveyPoints)'$/i;

    /** @typedef {{up: Map<number, number>, kids: Map<number, number[]>, cls: Map<number, string>, body: Set<number>, covers: Map<number, Set<number>>}} Tree the wholes and parts of a model */
    /** @param {Array<{id: number, cls: string, parent: number|null, body: boolean}>} list data/counted-once's elements @param {{has: (id: number) => boolean}} [skip] parts that are none here @returns {Tree} */
    function treeOf(list, skip) {
      const tree = { up: new Map(), kids: new Map(), cls: new Map(), body: new Set(), covers: new Map() };
      for (const e of list) {
        tree.cls.set(e.id, e.cls.toUpperCase()); if (e.body) tree.body.add(e.id);
        if (e.parent !== null && !(skip && skip.has(e.id))) { tree.up.set(e.id, e.parent); const l = tree.kids.get(e.parent); if (l) l.push(e.id); else tree.kids.set(e.parent, [e.id]); }
      }
      return tree;
    }
    /** Takes the wholes that keep only a line, a box or a plan symbol out of `body`, by the records in the file. @param {string} datasetId @param {Tree} tree @param {(id: number) => boolean} [which] of these alone */
    async function bodied(datasetId, tree, which = () => true) {
      const { engine } = await datasets.ensureOpen(datasetId); const held = Array.from(tree.kids.keys()).filter((id) => tree.body.has(id) && which(id)); if (!held.length) return;
      const shapes = new Map(); for (let i = 0; i < held.length; i += 500) { const r = await engine.exec(`select id, attribut from _entities where id in (${held.slice(i, i + 500).join(',')})`); for (const [id, text] of r[0] ? r[0].values : []) shapes.set(Number(id), Number(once.argument(String(text), 6).slice(1))); }
      const original = await model.original(datasetId); if (!original) return; const bytes = original.bytes instanceof Uint8Array ? original.bytes : new Uint8Array(original.bytes);
      const records = async (/** @type {number[]} */ ids) => new Map((await ifcStep.entities(bytes, Array.from(new Set(ids)))).map((/** @type {any[]} */ x) => [Number(x[0]), String(x[2])]));
      const views = new Map(Array.from(await records(Array.from(shapes.values())), ([id, text]) => [id, (once.argument(text, 2).match(/\d+/g) || []).map(Number)])); const said = await records(Array.from(views.values()).flat());
      for (const [id, shape] of shapes) { const l = (views.get(shape) || []).filter((x) => said.has(x)); if (l.length && l.every((x) => NO_BODY.test(once.argument(said.get(x), 1)))) tree.body.delete(id); }
    }
    /** A model's wholes and parts. @param {string} datasetId @param {{has: (id: number) => boolean}} [skip] the insulation of the installations @param {{drawn?: boolean}} [options] drawn: the caller knows what was drawn and corrects `body` by it @returns {Promise<Tree>} */
    async function read(datasetId, skip, options = {}) {
      const { engine } = await datasets.ensureOpen(datasetId);
      const all = async (/** @type {string} */ sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      const tree = treeOf(await once.read(all, async () => new Map()), skip);
      // Whether a roof has a body says what its slabs are, before anything is drawn.
      await bodied(datasetId, tree, options.drawn ? (id) => ofSlabs(tree, id) && (tree.kids.get(id) || []).some((x) => SLAB.test(tree.cls.get(x) || '')) : undefined);
      for (const [text] of await all("select attribut from _entities where upper(typ) = 'IFCRELCOVERSBLDGELEMENTS'")) {
        const m = /#(\d+)\s*,\s*\(([#\d,\s]+)\)\s*$/.exec(String(text || '')); if (!m) continue;
        for (const x of m[2].match(/\d+/g) || []) { const l = tree.covers.get(Number(x)); if (l) l.add(Number(m[1])); else tree.covers.set(Number(x), new Set([Number(m[1])])); }
      }
      return tree;
    }
    /** The wholes and parts of a file that no dataset holds yet: a changed model. @param {Uint8Array} bytes @returns {Promise<Tree>} */
    async function fromBytes(bytes) { return treeOf((await ifcStep.wholes(bytes)).map((/** @type {any} */ e) => ({ id: e.id, cls: e.cls, parent: e.parent, body: !!e.views && (!e.views.length || !e.views.every((/** @type {string} */ v) => NO_BODY.test(`'${v}'`))) }))); }
    /** The wholes over an element, the nearest first. @param {Tree} tree @param {number} id */
    function over(tree, id) { const out = []; for (let x = tree.up.get(id); x !== undefined && x !== id && !out.includes(x); x = tree.up.get(x)) out.push(x); return out; }
    const ofSlabs = (/** @type {Tree} */ tree, /** @type {number} */ id) => OF_SLABS.test(tree.cls.get(id) || '');
    /** Whether an element is a slab that is a part of the roof, the stair or the ramp right over it. @param {Tree} tree @param {number} id */
    const slabOf = (tree, id) => { const up = tree.up.get(id); return up !== undefined && SLAB.test(tree.cls.get(id) || '') && ofSlabs(tree, up) && !tree.body.has(up); };
    const itself = (/** @type {Tree} */ tree, /** @type {number} */ id) => ITSELF.test(tree.cls.get(id) || '') && !slabOf(tree, id);
    /** The one slab that was hit of a roof, a stair or a ramp: what a hole is made in. @param {Tree} tree @param {number} id the whole @param {number[]} hits its parts hit @returns {number|null} null when it is no such whole, or several slabs or something else was hit */
    function slabHit(tree, id, hits) {
      if (!ofSlabs(tree, id) || !hits.length) return null;
      const found = new Set(hits.map((x) => [x].concat(over(tree, x)).find((y) => slabOf(tree, y) && tree.up.get(y) === id))); const [one] = Array.from(found);
      return found.size === 1 && one !== undefined ? one : null;
    }
    /** The wholes an element belongs to, the nearest first and the last the one it is told as. @param {Tree} tree @param {number} id @returns {number[]} */
    function wholesOf(tree, id) { if (itself(tree, id)) return []; const out = []; for (const x of over(tree, id)) { out.push(x); if (itself(tree, x)) break; } return out; }
    /** The whole an element belongs to, itself without one. @param {Tree} tree @param {number} id */
    const homeOf = (tree, id) => { const l = wholesOf(tree, id); return l.length ? l[l.length - 1] : id; };
    /** Everything a whole is made of, down to the last part, but not what is an element of its own in it. @param {Tree} tree @param {number} id @returns {number[]} */
    function partsOf(tree, id) { const out = new Set(); const walk = (/** @type {number} */ x) => { for (const k of tree.kids.get(x) || []) if (k !== id && !out.has(k) && !itself(tree, k)) { out.add(k); walk(k); } }; walk(id); return Array.from(out); }
    /** The wall or the slab an element is a part of, null without one. @param {Tree} tree @param {number} id @returns {number|null} */
    const hostOf = (tree, id) => { const x = over(tree, id).find((y) => HOST.test(tree.cls.get(y) || '')); return x === undefined ? null : x; };
    /** Several bodies as one. @param {Array<{pos: Float64Array, ix: Uint32Array}>} list @returns {{pos: Float64Array, ix: Uint32Array}} */
    function oneBody(list) {
      if (list.length === 1) return list[0];
      const pos = new Float64Array(list.reduce((n, x) => n + x.pos.length, 0)); const ix = new Uint32Array(list.reduce((n, x) => n + x.ix.length, 0)); let p = 0; let i = 0;
      for (const x of list) { pos.set(x.pos, p); for (let k = 0; k < x.ix.length; k++) ix[i + k] = x.ix[k] + p / 3; p += x.pos.length; i += x.ix.length; }
      return { pos, ix };
    }
    /** What an element is told as: the outermost whole it belongs to that has no body and is in the set, else itself. @param {Tree} tree @param {number} id @param {(id: number) => boolean} [within] @returns {number} */
    function toldAs(tree, id, within = () => true) { const l = wholesOf(tree, id).filter((x) => !tree.body.has(x) && within(x)); return l.length ? l[l.length - 1] : id; }
    /** What goes through what it joins. */
    const FASTENER = /^IFC(MECHANICAL)?FASTENER/;
    /** Whether two parts of one whole are made to lie so: near each other, or a fastener in what it joins. A bolt drawn twice is not. @param {Tree} tree @param {any} c */
    const belongs = (tree, c) => c.kind === 'clearance' || (!c.twin && [c.a, c.b].some((x) => FASTENER.test(tree.cls.get(x) || '')));
    /** Whether one is a covering of the other or of a whole it belongs to. @param {Tree} tree @param {number} a @param {number} b */
    const covering = (tree, a, b) => { const on = tree.covers.get(a); return !!on && (on.has(b) || over(tree, b).some((x) => on.has(x))); };

    /** The deepest, or the nearest, of clashes of the same two, with all the area. @param {any} into @param {any} c */
    function join(into, c) {
      const has = (/** @type {any} */ v) => v !== undefined && v !== null;
      if (has(c.depth) && (c.depth || 0) > (into.depth || 0)) { into.depth = c.depth; into.point = c.point; } else if (has(c.distance) && (!has(into.distance) || c.distance < into.distance)) into.point = c.point; else if (has(c.area) && (c.extent || 0) > (into.extent || 0)) into.point = c.point;
      if (has(c.distance)) into.distance = has(into.distance) ? Math.min(into.distance, c.distance) : c.distance;
      if (has(c.area)) into.area = (into.area || 0) + c.area; if (has(c.extent)) into.extent = Math.max(into.extent || 0, c.extent);
      if (into.kind === 'contained' && c.kind !== 'contained') into.kind = c.kind;
    }
    /** The two of a clash, whichever comes first. */
    const keyOf = (/** @type {number} */ am, /** @type {number} */ a, /** @type {number} */ bm, /** @type {number} */ b, /** @type {any} */ kind) => [am + ':' + a, bm + ':' + b].sort().join(' ') + (kind === 'space' ? ' space' : '');
    /** Whether two wholes are drawn twice: every part of both that has a body has its twin in the other. @param {any} c @param {any[]} twins @param {Tree[]} trees */
    function twice(c, twins, trees) {
      const all = (/** @type {number} */ m, /** @type {number} */ id) => partsOf(trees[m], id).filter((x) => trees[m].body.has(x)); const mine = all(c.am, c.a); const theirs = all(c.bm, c.b);
      const met = new Set(twins.flatMap((x) => [x.am + ':' + x.a, x.bm + ':' + x.b]));
      return mine.length > 0 && theirs.length > 0 && mine.every((x) => met.has(c.am + ':' + x)) && theirs.every((x) => met.has(c.bm + ':' + x));
    }
    /**
     * The core's clashes, or its touches, by the rule above. @template {{am: number, bm: number, a: number, b: number, kind?: string, twin?: boolean, depth?: number, distance?: number, area?: number, extent?: number}} C
     * @param {C[]} list @param {Tree[]} trees each file's @param {(file: number, side: 'a'|'b', id: number) => boolean} [within] whether the person asked for an element on a side @param {any[]} [also] more that is told: a touch of a part of what clashes is none
     * @returns {{list: Array<C & {ap?: number[], bp?: number[], leftOut?: number}>, own: number, inWhole: number, inner: number, folded: number}} the clashes, each with the parts hit (ap, bp) where parts were made one and `leftOut`, how many
     *   of its parts' were left out; own: with its own covering; inWhole: left out beside a whole with a body; inner: made to lie together within one whole; folded: how many more parts' were made one
     */
    function told(list, trees, within = () => true, also = []) {
      if (!trees.some((x) => x.up.size || x.covers.size)) return { list, own: 0, inWhole: 0, inner: 0, folded: 0 };
      const by = new Map(); const twins = new Map(); let own = 0; let inWhole = 0; let folded = 0; let inner = 0;
      for (const c of list) {
        const A = trees[c.am]; const B = trees[c.bm];
        if (c.am === c.bm) {
          if (over(A, c.a).includes(c.b) || over(A, c.b).includes(c.a)) { inWhole++; continue; }
          if (covering(A, c.a, c.b) || covering(A, c.b, c.a)) { own++; continue; }
          if (homeOf(A, c.a) === homeOf(A, c.b)) { 
            if (belongs(A, c)) { inner++; continue; }
            // A layer of a slab in the roof stands for the slab, where the slab was asked for and the layer was not.
            const as = (/** @type {'a'|'b'} */ k, /** @type {number} */ id) => (within(c.am, k, id) ? id : wholesOf(A, id).find((x) => slabOf(A, x) && !A.body.has(x) && within(c.am, k, x)));
            const [a, b] = [[as('a', c.a), as('b', c.b)], [as('b', c.a), as('a', c.b)]].find((x) => x[0] !== undefined && x[1] !== undefined && x[0] !== x[1]) || []; if (a === undefined || b === undefined) continue;
            const key = keyOf(c.am, a, c.bm, b, c.kind); const had = by.get(key); if (a === c.a && b === c.b && !had) { by.set(key, c); continue; }
            const one = had || Object.assign({}, c, { a, b, twin: false }); if (had) { if (a !== c.a || b !== c.b) folded++; join(had, c); } else by.set(key, one); const turned = one.a !== a;
            for (const [hit, whole, k] of /** @type {Array<[number, number, 'ap'|'bp']>} */ ([[c.a, a, turned ? 'bp' : 'ap'], [c.b, b, turned ? 'ap' : 'bp']])) if (hit !== whole) { one[k] = one[k] || []; if (!one[k].includes(hit)) one[k].push(hit); }
            continue;
          }
        }
        const a = toldAs(A, c.a, (id) => within(c.am, 'a', id)); const b = toldAs(B, c.b, (id) => within(c.bm, 'b', id)); const key = keyOf(c.am, a, c.bm, b, c.kind); let into = by.get(key);
        if (a === c.a && b === c.b) { if (into) join(into, c); else by.set(key, c); continue; }
        if (into) { folded++; join(into, c); } else { into = Object.assign({}, c, { a, b, ap: [], bp: [], twin: false }); by.set(key, into); }
        if (c.twin) { const l = twins.get(key); if (l) l.push(c); else twins.set(key, [c]); }
        const turned = into.am !== c.am || into.a !== a; into.ap = into.ap || []; into.bp = into.bp || [];
        for (const [hit, whole, to] of /** @type {Array<[number, number, number[]]>} */ ([[c.a, a, turned ? into.bp : into.ap], [c.b, b, turned ? into.ap : into.bp]])) if (hit !== whole && !to.includes(hit)) to.push(hit);
      }
      for (const [key, l] of twins) { const c = by.get(key); c.twin = twice(c, l, trees); }
      // Beside a whole with a body, or with a part that is told for a nearer whole, what its parts meet is said already.
      const said = new Set(also.map((c) => keyOf(c.am, c.a, c.bm, c.b, c.kind))); const had = new Set(said); for (const key of by.keys()) had.add(key);
      for (const [key, c] of Array.from(by)) {
        if (c.am === c.bm && homeOf(trees[c.am], c.a) === homeOf(trees[c.bm], c.b)) continue;
        const ups = wholesOf(trees[c.am], c.a).reverse().concat(c.a); const downs = wholesOf(trees[c.bm], c.b).reverse().concat(c.b); let to = null;
        search: for (const a of ups) for (const b of downs) { const x = keyOf(c.am, a, c.bm, b, c.kind); if (x === key ? said.has(x) : had.has(x)) { to = x; break search; } }
        if (to === null) continue;
        by.delete(key); inWhole++; const whole = by.get(to); if (whole) by.set(to, Object.assign({}, whole, { leftOut: (whole.leftOut || 0) + 1 }));
      }
      return { list: Array.from(by.values()), own, inWhole, inner, folded };
    }
    return { treeOf, read, fromBytes, over, wholesOf, homeOf, partsOf, hostOf, slabHit, oneBody, toldAs, told };
  });
})();

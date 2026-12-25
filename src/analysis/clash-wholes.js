// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Objects made of objects in the clash check (P-2637; the rule of data/counted-once for clashes): a pipe through a wall made of boards and
 * insulation is one clash with the wall and not one with each part.
 * - Within one whole nothing clashes: a leaf in its frame, a bolt in its plate, a wall and its own cladding. The same part drawn twice
 *   (`twin`) is still told.
 * - A part's clash is its whole's where the whole clashes with the same thing, or where the whole has no body of its own and is itself in
 *   the set. A wall or a slab stands for its parts and nothing over it, since the hole is made in it. An assembly (IfcElementAssembly) stands
 *   for its parts only when they are plates, fasteners and the like, a steel node: a beam in a truss is a beam to its designer.
 * - A set of boards only keeps each board, as nobody asked for the wall.
 * The insulation of a pipe is no part here (analysis/clash-coverings). Pure but for `read`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/clash-wholes', ['data/datasets', 'data/counted-once'], (datasets, once) => {
    const HOST = /^IFC(WALL|SLAB)(STANDARDCASE|ELEMENTEDCASE)?$/; const LOOSE = /^IFC(PLATE|PLATESTANDARDCASE|MECHANICALFASTENER|FASTENER|DISCRETEACCESSORY|BUILDINGELEMENTPART|VIBRATION\w+)$/;

    /** @typedef {{up: Map<number, number>, kids: Map<number, number[]>, cls: Map<number, string>, body: Set<number>}} Tree the wholes and parts of a model */
    /** @param {Array<{id: number, cls: string, parent: number|null, body: boolean}>} list data/counted-once's elements @param {{has: (id: number) => boolean}} [skip] parts that are none here @returns {Tree} */
    function treeOf(list, skip) {
      const tree = { up: new Map(), kids: new Map(), cls: new Map(), body: new Set() };
      for (const e of list) {
        tree.cls.set(e.id, e.cls.toUpperCase()); if (e.body) tree.body.add(e.id);
        if (e.parent !== null && !(skip && skip.has(e.id))) { tree.up.set(e.id, e.parent); const l = tree.kids.get(e.parent); if (l) l.push(e.id); else tree.kids.set(e.parent, [e.id]); }
      }
      return tree;
    }
    /** A model's wholes and parts. @param {string} datasetId @param {{has: (id: number) => boolean}} [skip] the insulation of the installations @returns {Promise<Tree>} */
    async function read(datasetId, skip) {
      const { engine } = await datasets.ensureOpen(datasetId);
      return treeOf(await once.read(async (sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; }, async () => new Map()), skip);
    }
    /** The wholes over an element, the nearest first. @param {Tree} tree @param {number} id */
    function over(tree, id) { const out = []; for (let x = tree.up.get(id); x !== undefined && x !== id && !out.includes(x); x = tree.up.get(x)) out.push(x); return out; }
    /** An element's outermost whole, itself without one. @param {Tree} tree @param {number} id */
    const outermost = (tree, id) => { const l = over(tree, id); return l.length ? l[l.length - 1] : id; };
    /** Everything a whole is made of, down to the last part. @param {Tree} tree @param {number} id @returns {number[]} */
    function partsOf(tree, id) { const out = new Set(); const walk = (/** @type {number} */ x) => { for (const k of tree.kids.get(x) || []) if (k !== id && !out.has(k)) { out.add(k); walk(k); } }; walk(id); return Array.from(out); }
    /** The wall or the slab an element is a part of, null without one. @param {Tree} tree @param {number} id @returns {number|null} */
    const hostOf = (tree, id) => { const x = over(tree, id).find((y) => HOST.test(tree.cls.get(y) || '')); return x === undefined ? null : x; };
    /** Several bodies as one. @param {Array<{pos: Float64Array, ix: Uint32Array}>} list @returns {{pos: Float64Array, ix: Uint32Array}} */
    function oneBody(list) {
      if (list.length === 1) return list[0];
      const pos = new Float64Array(list.reduce((n, x) => n + x.pos.length, 0)); const ix = new Uint32Array(list.reduce((n, x) => n + x.ix.length, 0)); let p = 0; let i = 0;
      for (const x of list) { pos.set(x.pos, p); for (let k = 0; k < x.ix.length; k++) ix[i + k] = x.ix[k] + p / 3; p += x.pos.length; i += x.ix.length; }
      return { pos, ix };
    }
    /** Whether a whole stands for its parts. @param {Tree} tree @param {number} id */
    const stands = (tree, id) => tree.cls.get(id) !== 'IFCELEMENTASSEMBLY' || (tree.kids.get(id) || []).every((k) => LOOSE.test(tree.cls.get(k) || ''));
    /** What an element is told as: the whole without a body that stands for it and is in the set, else itself. @param {Tree} tree @param {number} id @param {(id: number) => boolean} [within] whether an element is in the set @returns {number} */
    function toldAs(tree, id, within = () => true) {
      let out = id; let at = id;
      while (!HOST.test(tree.cls.get(at) || '')) {
        const up = tree.up.get(at); if (up === undefined || up === id || tree.body.has(up) || !stands(tree, up)) break;
        at = up; if (within(at)) out = at;
      }
      return out;
    }

    /** The deeper or the nearer of two clashes of the same two things. @param {any} x @param {any} y */
    const worse = (x, y) => ((y.depth || 0) - (x.depth || 0) || (x.distance || 0) - (y.distance || 0)) > 0 ? y : x;
    /**
     * The core's clashes with each whole told once. @template {{am: number, bm: number, a: number, b: number, kind?: string, twin?: boolean, depth?: number, distance?: number, area?: number}} C
     * @param {C[]} list @param {Tree[]} trees each file's @param {(file: number, side: 'a'|'b', id: number) => boolean} [within] whether an element is in a side's set; without it (a report from a server) a part is told as itself unless its whole is told too
     * @returns {{list: C[], inner: number, folded: number}} inner: left out, within one whole; folded: left out, told by the whole's or by another part's
     */
    function told(list, trees, within) {
      if (!trees.some((x) => x.up.size)) return { list, inner: 0, folded: 0 };
      const by = new Map(); let inner = 0; let folded = 0;
      const key = (/** @type {number} */ am, /** @type {number} */ a, /** @type {number} */ bm, /** @type {number} */ b, /** @type {any} */ c) => (c.kind === 'space' ? 'space ' + am + ':' + a + ' ' + bm + ':' + b : [am + ':' + a, bm + ':' + b].sort().join(' '));
      const put = (/** @type {string} */ k, /** @type {any} */ c) => { const was = by.get(k); if (was) folded++; by.set(k, was ? Object.assign({}, worse(was, c), { twin: !!was.twin && !!c.twin }) : c); };
      for (const c of list) {
        const A = trees[c.am]; const B = trees[c.bm];
        if (c.am === c.bm && outermost(A, c.a) === outermost(A, c.b) && (!c.twin || over(A, c.a).includes(c.b) || over(A, c.b).includes(c.a))) { inner++; continue; }
        const a = within ? toldAs(A, c.a, (id) => within(c.am, 'a', id)) : c.a; const b = within ? toldAs(B, c.b, (id) => within(c.bm, 'b', id)) : c.b;
        put(key(c.am, a, c.bm, b, c), a === c.a && b === c.b ? c : Object.assign({}, c, { a, b, twin: !!c.twin && a !== c.a && b !== c.b }));
      }
      // A part whose whole has a body and clashes with the same thing is told by the whole, the outermost of them.
      for (const [k, c] of Array.from(by)) {
        const ups = over(trees[c.am], c.a).reverse().concat(c.a); const downs = over(trees[c.bm], c.b).reverse().concat(c.b); let to = k;
        search: for (const a of ups) for (const b of downs) { const x = key(c.am, a, c.bm, b, c); if (by.has(x)) { to = x; break search; } }
        if (to === k) continue;
        const own = by.get(to); by.delete(k); folded++;
        if (worse(own, c) === c) by.set(to, Object.assign({}, c, own.am === c.am && (own.a === c.a || over(trees[c.am], c.a).includes(own.a)) ? { a: own.a, b: own.b } : { a: own.b, b: own.a }, { twin: !!own.twin }));
      }
      return { list: Array.from(by.values()), inner, folded };
    }
    return { treeOf, read, over, outermost, partsOf, hostOf, oneBody, toldAs, told };
  });
})();

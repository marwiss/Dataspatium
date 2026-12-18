// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's structures as trees, for the Struktur view (B-144), from what data/ifc-step `structures` reads from the IFC file: the
 * structures grouped by IFC's five kinds of relationships (decomposition, membership, network, definition, association) in a
 * fixed order, the tree of one structure, a search in it that keeps the matches' ancestors, and the elements under a branch (for
 * marking them in 3D and in the table). The functional structure (IEC 81346's function aspect in the elements' Tag) is listed under
 * decomposition, since IFC has no entity for it. A node can sit in many places (a material in several sets, an element in several
 * systems), so a tree node has its own key, the path of keys from its root. Pure: no worker, no DOM.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/model-structure', [], () => {
    /** The kinds and their structures, in the order the view lists them. */
    const KINDS = [
      { id: 'decomposition', structures: ['spatial', 'assemblies', 'nesting', 'openings', 'functions'] },
      { id: 'membership', structures: ['systems', 'zones', 'groups', 'assets', 'processes', 'costs', 'organisation', 'resources'] },
      { id: 'network', structures: ['connections', 'ports', 'boundaries'] },
      { id: 'definition', structures: ['types', 'psets', 'templates', 'libraries'] },
      { id: 'association', structures: ['classification', 'materials', 'documents', 'libraryReferences', 'approvals'] },
    ];
    /** The network's structures are a tree per element: what it meets, one level down (they are graphs, often with cycles). */
    const FLAT = new Set(['connections', 'ports', 'boundaries']);
    /** The most tree nodes made for one structure, so that a pathological file cannot hang the page. */
    const MAX_NODES = 500000;
    const collator = new Intl.Collator('sv', { numeric: true, sensitivity: 'base' });

    /** The label of a kind or a structure. @param {string} id */
    const label = (id) => D.t('model.structure.' + id);

    /**
     * The kinds and structures a model has, in the fixed order, with how many nodes (`count`) and rows of the elements table
     * (`elements`) each structure holds; kinds without any are left out.
     * @param {{present: {id: string, nodes: number, elements: number}[]}} result data/ifc-step `structures`
     * @returns {{id: string, label: string, structures: {id: string, label: string, count: number, elements: number}[]}[]}
     */
    function kindsOf(result) {
      const present = new Map(((result && result.present) || []).map((p) => [p.id, p]));
      return KINDS.map((k) => ({
        id: k.id, label: label('kind.' + k.id),
        structures: k.structures.filter((s) => present.has(s)).map((s) => ({ id: s, label: label(s), count: present.get(s).nodes, elements: present.get(s).elements })),
      })).filter((k) => k.structures.length);
    }

    /**
     * @typedef {{key: string, id: number|string, c: string, n: string, g?: string, p?: string, z?: number, x?: number, s?: number,
     *   ref?: number, note?: string, depth: number, children: TreeNode[], match?: boolean}} TreeNode
     * @typedef {{id: string, roots: TreeNode[], byKey: Map<string, TreeNode>, size: number}} StructureTree
     */

    /** Siblings: the spatial structure first, then storeys by elevation, then by name (Swedish, numbers as numbers) and class. */
    function compare(a, b) {
      if (!!a.s !== !!b.s) return a.s ? -1 : 1;
      const za = typeof a.z === 'number'; const zb = typeof b.z === 'number';
      if (za !== zb) return za ? -1 : 1;
      if (za && a.z !== b.z) return a.z - b.z;
      return collator.compare(a.n || a.c, b.n || b.c) || collator.compare(a.c, b.c) || collator.compare(String(a.id), String(b.id));
    }

    /**
     * The tree of one structure: its roots (the nodes nothing in it holds, and for a cycle its first node) with their children
     * sorted. A node is never under itself; the network's structures are one level deep.
     * @param {{nodes: Object<string, any>, structures: Object<string, any[][]>}} result data/ifc-step `structures`
     * @param {string} structureId
     * @returns {StructureTree}
     */
    function treeOf(result, structureId) {
      const edges = (result && result.structures && result.structures[structureId]) || [];
      const nodes = (result && result.nodes) || {};
      /** @type {Map<string, {id: any, note?: string}[]>} */
      const children = new Map(); const held = new Set(); const order = [];
      for (const [p, c, note] of edges) {
        const pk = String(p);
        if (!children.has(pk)) { children.set(pk, []); order.push(p); }
        children.get(pk).push(note ? { id: c, note } : { id: c });
        held.add(String(c));
      }
      const flat = FLAT.has(structureId);
      /** @type {Map<string, TreeNode>} */ const byKey = new Map();
      const made = new Set();
      let size = 0;
      /** @returns {TreeNode} */
      const make = (id, key, depth, note, above) => {
        const rec = nodes[id] || { c: '', n: '' };
        /** @type {TreeNode} */ const node = Object.assign({ key, id, depth, children: [] }, rec);
        if (note) node.note = note;
        byKey.set(key, node); made.add(String(id)); size++;
        if (flat && depth > 0) return node;
        const kids = children.get(String(id)) || [];
        if (kids.length) {
          const path = new Set(above); path.add(String(id));
          for (const k of kids) {
            if (path.has(String(k.id)) || size >= MAX_NODES) continue;
            node.children.push(make(k.id, key + '/' + k.id, depth + 1, k.note, path));
          }
          node.children.sort(compare);
        }
        return node;
      };
      const roots = [];
      for (const p of order) if (flat || !held.has(String(p))) roots.push(make(p, String(p), 0, null, new Set()));
      // A cycle has no root: its first node not yet in the tree becomes one.
      if (!flat) for (const p of order) if (!made.has(String(p)) && size < MAX_NODES) roots.push(make(p, String(p), 0, null, new Set()));
      roots.sort(compare);
      return { id: structureId, roots, byKey, size };
    }

    /**
     * The nodes whose name, class, GlobalId, PredefinedType or note holds the text (case left aside, Swedish letters kept apart),
     * with their ancestors: copies of the tree's nodes with only those children, `match` on the nodes found. An empty text gives
     * the whole tree. The copies keep their keys, so elementsUnder on the tree answers for them.
     * @param {StructureTree} tree @param {string} text
     * @returns {{roots: TreeNode[], matches: string[]}} matches: the keys found, in the tree's order
     */
    function search(tree, text) {
      const q = String(text || '').trim().toLocaleLowerCase('sv');
      if (!q) return { roots: tree.roots, matches: [] };
      const matches = [];
      const hit = (n) => [n.n, n.c, n.g, n.p, n.note].some((s) => typeof s === 'string' && s.toLocaleLowerCase('sv').includes(q));
      /** @param {TreeNode} node @returns {TreeNode|null} */
      const walk = (node) => {
        const match = hit(node);
        if (match) matches.push(node.key);
        const kids = node.children.map(walk).filter(Boolean);
        return match || kids.length ? Object.assign({}, node, { children: kids, match }) : null;
      };
      return { roots: tree.roots.map(walk).filter(Boolean), matches };
    }

    /**
     * The STEP ids of the rows of the elements table in a branch (the node itself and everything under it), each once, ascending.
     * @param {StructureTree} tree @param {string} key a tree node's key @returns {number[]}
     */
    function elementsUnder(tree, key) {
      const start = tree.byKey.get(String(key));
      if (!start) return [];
      const out = new Set(); const stack = [start];
      while (stack.length) {
        const n = stack.pop();
        if (n.x && typeof n.id === 'number') out.add(n.id);
        for (const c of n.children) stack.push(c);
      }
      return Array.from(out).sort((a, b) => a - b);
    }

    return { KINDS, kindsOf, treeOf, search, elementsUnder, label };
  });
})();

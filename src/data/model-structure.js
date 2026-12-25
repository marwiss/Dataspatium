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
  D.define('data/model-structure', ['data/run-line'], (runLine) => {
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
    /** The key of the row for the parts of installations in no system. */
    const OUTSIDE = 'none:systems';
    /** The most tree nodes made for one structure, so that a pathological file cannot hang the page. */
    const MAX_NODES = 500000;
    const collator = new Intl.Collator('sv', { numeric: true, sensitivity: 'base' });

    /** A PredefinedType in the app's words with IFC's value after, as Typbyggaren and the pipe tool have them; the value alone when it has none. @param {string} cls @param {string} value @returns {string} */
    function kindWords(cls, value) {
      const { has, t } = D.require('ui/i18n'); const own = ['model.edit.pipe.system.', 'model.structure.system.'].map((x) => x + value).find((x) => has(x)); const type = 'model.typemaker.predefined.' + value;
      // A bridge's girder is no beam: the words of a spatial class are its own.
      const spatial = 'model.structure.predefined.' + cls + '.' + value; if (value && has(spatial)) return t(spatial);
      return !value ? '' : SYSTEM.test(cls) ? (own ? `${t(own)} (${value})` : value) : has(type) ? t(type) : value;
    }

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
     *   ref?: number, l?: string, note?: string, depth: number, children: TreeNode[], match?: boolean}} TreeNode
     * @typedef {{id: string, roots: TreeNode[], byKey: Map<string, TreeNode>, size: number}} StructureTree
     */

    /** The classes that are systems, and a port, which is no part of its own. */
    const SYSTEM = /^Ifc(System|DistributionSystem|DistributionCircuit|BuildingSystem|BuiltSystem)$/; const PORT = /Port$/;
    /**
     * Which system each element is in, read in one place for the tree, the colours and the designations (P-1607): the one with the fewest
     * members of those it is in, else that of the whole it is a part of (IfcRelAggregates, IfcRelNests), as data/bip-places has it.
     * @param {any} read data/ifc-step `structures`, or data/federation's of several files
     * @returns {{members: Map<any, any[]>, of: Map<any, any>, parts: Map<any, any[]>}} members: the systems with the elements each names; of:
     *   an element's system; parts: what comes along with an element in its system, by the element
     */
    function systemsIn(read) {
      const nodes = (read && read.nodes) || {}; const S = (read && read.structures) || {}; const node = (/** @type {any} */ id) => nodes[id] || {}; const is = (/** @type {any} */ id) => SYSTEM.test(node(id).c || '');
      const members = new Map(((read && read.alone && read.alone.systems) || []).filter(is).map((/** @type {any} */ id) => [id, []]));
      for (const [p, c] of S.systems || []) for (const id of [p, c]) if (is(id) && !members.has(id)) members.set(id, []);
      for (const [p, c] of S.systems || []) if (is(p) && !is(c) && !PORT.test(node(c).c || '')) members.get(p).push(c);
      const of = new Map(); const name = (/** @type {any} */ id) => node(id).n || '';
      for (const id of Array.from(members.keys()).sort((a, b) => members.get(a).length - members.get(b).length || collator.compare(name(a), name(b)) || collator.compare(String(a), String(b)))) for (const el of members.get(id)) if (!of.has(el)) of.set(el, id);
      const whole = new Map(); for (const [p, c] of (S.assemblies || []).concat(S.nesting || [])) if (typeof p === 'number' && !whole.has(c) && !PORT.test(node(c).c || '')) whole.set(c, p);
      const held = new Map(); for (const [c, p] of whole) if (held.has(p)) held.get(p).push(c); else held.set(p, [c]);
      const parts = new Map(); const queue = Array.from(of.keys());
      for (let i = 0; i < queue.length; i++) for (const c of held.get(queue[i]) || []) if (!of.has(c)) { of.set(c, of.get(queue[i])); if (parts.has(queue[i])) parts.get(queue[i]).push(c); else parts.set(queue[i], [c]); queue.push(c); }
      return { members, of, parts };
    }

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
      // A whole in a system brings its parts, unless a part is in a system itself.
      if (structureId === 'systems') for (const [p, list] of systemsIn(result).parts) { children.set(String(p), (children.get(String(p)) || []).concat(list.map((id) => ({ id })))); for (const c of list) held.add(String(c)); }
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
      // The objects no relationship holds (an empty group, a type nothing uses) stand by themselves.
      for (const id of (result && result.alone && result.alone[structureId]) || []) if (!made.has(String(id)) && size < MAX_NODES) roots.push(make(id, String(id), 0, null, new Set()));
      roots.sort(compare);
      // Among the systems, last: the pipes, ducts, cables and devices that no system has (P-1607).
      if (structureId === 'systems' && size < MAX_NODES) {
        const outside = Object.keys(nodes).filter((id) => nodes[id].x && runLine.isFlow(nodes[id].c) && !made.has(id)).map(Number);
        if (outside.length) {
          /** @type {TreeNode} */ const root = { key: OUTSIDE, id: OUTSIDE, c: '', n: label('systems.outside'), depth: 0, children: [] }; byKey.set(OUTSIDE, root); size++;
          for (const id of outside) { if (size >= MAX_NODES) break; root.children.push(make(id, OUTSIDE + '/' + id, 1, undefined, new Set())); }
          root.children.sort(compare); roots.push(root);
        }
      }
      return { id: structureId, roots, byKey, size };
    }

    /**
     * The nodes whose name, long name, class, GlobalId, PredefinedType or note holds the text (case left aside, Swedish letters kept apart),
     * with their ancestors: copies of the tree's nodes with only those children, `match` on the nodes found. An empty text gives
     * the whole tree. The copies keep their keys, so elementsUnder on the tree answers for them.
     * @param {StructureTree} tree @param {string} text
     * @returns {{roots: TreeNode[], matches: string[]}} matches: the keys found, in the tree's order
     */
    function search(tree, text) {
      const q = String(text || '').trim().toLocaleLowerCase('sv');
      if (!q) return { roots: tree.roots, matches: [] };
      const matches = [];
      const hit = (n) => [n.n, n.l, n.c, n.g, n.p, n.p ? kindWords(n.c, n.p) : '', n.note].some((s) => typeof s === 'string' && s.toLocaleLowerCase('sv').includes(q));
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
     * `standing`: without what is only referenced under the node and stands elsewhere (IfcRelReferencedInSpatialStructure, P-1242).
     * @param {StructureTree} tree @param {string} key a tree node's key @param {boolean} [standing] @returns {number[]}
     */
    function elementsUnder(tree, key, standing = false) {
      const start = tree.byKey.get(String(key));
      if (!start) return [];
      const out = new Set(); const stack = [start];
      while (stack.length) {
        const n = stack.pop();
        if (n.x && typeof n.id === 'number') out.add(n.id);
        for (const c of n.children) if (!standing || c.note !== 'referenced') stack.push(c);
      }
      return Array.from(out).sort((a, b) => a - b);
    }

    /** The names of what an element is referenced in, from Struktur's reading (data/ifc-step structures). @param {any} read @param {number} id @returns {string[]} */
    function furtherNames(read, id) {
      const nodes = (read && read.nodes) || {};
      return (((read && read.structures) || {}).spatial || []).filter(([, c, note]) => note === 'referenced' && c === id).map(([p]) => { const n = nodes[p] || {}; return n.n || n.c || ''; }).filter(Boolean);
    }

    /**
     * The elements that are referenced in the storeys of a name, with the parts of a whole that is: what belongs there and stands on
     * another storey (P-1242), for the filter Våning; and the doors and windows that reach into it in a wall that does (`plan`, P-1308).
     * @param {any} read data/ifc-step structures @param {string} name @param {any} [plan] data/ifc-step's plan @returns {number[]}
     */
    function furtherOn(read, name, plan = null) {
      const nodes = (read && read.nodes) || {}; const spatial = ((read && read.structures) || {}).spatial || []; const under = new Map(); const out = new Set(); const stack = [];
      for (const [p, c, note] of spatial) {
        const n = nodes[p] || {};
        if (note === 'referenced') { if (n.c === 'IfcBuildingStorey' && n.n === name) stack.push(c); } else if (under.has(p)) under.get(p).push(c); else under.set(p, [c]);
      }
      for (const st of (plan && plan.storeys) || []) if (st.name === name) for (const x of st.furtherFills || []) stack.push(x.id);
      while (stack.length) { const id = stack.pop(); if (out.has(id)) continue; out.add(id); stack.push(...(under.get(id) || [])); }
      return Array.from(out).filter((id) => typeof id === 'number' && nodes[id] && nodes[id].x).sort((a, b) => a - b);
    }

    /** `furtherOn` for every storey of an IFC file that has any, by its name. @param {Uint8Array} bytes @returns {Promise<Map<string, number[]>>} */
    async function readFurther(bytes) {
      const step = D.require('data/ifc-step'); const read = await step.structures(bytes); const plan = await step.plan(bytes); const by = new Map();
      for (const st of (plan && plan.storeys) || []) if (st.name && !by.has(st.name)) { const ids = furtherOn(read, st.name, plan); if (ids.length) by.set(st.name, ids); }
      return by;
    }

    return { KINDS, OUTSIDE, systemsIn, kindWords, kindsOf, treeOf, search, elementsUnder, furtherNames, furtherOn, readFurther, label };
  });
})();

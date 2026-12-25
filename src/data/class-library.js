// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Libraries of classes (phase 3 b): the IFC models of the workspace whose files hold classification systems with their classes,
 * such as a classification file (IfcProjectLibrary with IfcClassification and a tree of IfcClassificationReference) or a model
 * already classified, the current one too. Ändra takes a class from one with its system's edition, publisher and address and, when
 * the person asks, the classes above it (set_classification's parents). The classes are read from the model's own file by
 * data/ifc-step's worker; nothing is fetched. For a building, Boverket's catalogue of purposes (api/purposes) is offered first, and it
 * is fetched, after the consent, only when the person chooses it (PLAN 25 step 9 L1). The person's own classification tables
 * (data/class-tables, P-112) are libraries too, after the current model and before the others.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/class-library', ['data/datasets', 'data/model', 'data/ifc-step', 'api/purposes', 'data/class-tables'], (datasets, model, step, purposes, tables) => {
    /** The id of Boverket's catalogue of purposes among the libraries. */
    const PURPOSES = 'boverket:andamal';
    /** The id of bSDD among the libraries: its classes are asked for as the person searches (ui/bearbeta/class-bsdd), never read whole. */
    const BSDD = 'bsdd';
    /** The most classes a search gives. */
    const MAX_MATCHES = 200;
    /** A library's classes per dataset, kept while its content is the same (datasets.version). */
    const cache = new Map();
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

    /**
     * The models that can be libraries: IFC models whose files have classes, the current one first, then by name; with `purposes`
     * (a building), Boverket's catalogue of purposes before them, whose classes are counted only when it has been fetched; with `bsdd`,
     * bSDD after them.
     * @param {string} [currentId] @param {{purposes?: boolean, bsdd?: boolean}} [options]
     * @returns {Promise<Array<{id: string, name: string, count: number, current: boolean, remote?: boolean, table?: boolean}>>}
     */
    async function libraries(currentId, options = {}) {
      const out = [];
      for (const r of await datasets.list()) {
        const types = r && r.model && r.model.format === 'ifc' && Array.isArray(r.model.types) ? r.model.types : [];
        const refs = types.find((x) => x && x.name === 'IfcClassificationReference');
        if (refs && refs.count > 0) out.push({ id: String(r.id), name: String(r.name || r.id), count: Number(refs.count), current: r.id === currentId });
      }
      for (const x of await tables.list()) out.push({ id: x.id, name: x.name, count: x.count, current: false, table: true });
      out.sort((a, b) => Number(b.current) - Number(a.current) || Number(!!b.table) - Number(!!a.table) || collator.compare(a.name, b.name));
      if (options.purposes) out.unshift({ id: PURPOSES, name: D.t('purposes.library'), count: 0, current: false, remote: true });
      if (options.bsdd) out.push({ id: BSDD, name: D.t('bsddclass.library'), count: 0, current: false, remote: true });
      return out;
    }

    /**
     * The tree of what the worker read: each system's classes from the top down, children after their parent in the order of their
     * codes (names without), with the depth and the path of the classes above (parents, from the top of the system down).
     * @param {{systems: any[], classes: any[]}} read
     * @returns {{systems: Array<{name: string, edition: string|null, source: string|null, uri: string|null}>, classes: Array<{id: string, code: string|null, name: string|null, uri: string|null, system: number, depth: number, parents: Array<{code: string|null, name: string|null, uri: string|null}>, description?: string}>}}
     */
    function treeOf(read) {
      const systems = (read.systems || []).map((x) => ({ name: String(x.name), edition: x.edition || null, source: x.source || null, uri: x.uri || null }));
      const systemAt = new Map((read.systems || []).map((x, i) => [x.id, i]));
      const below = new Map();
      for (const c of read.classes || []) {
        const key = c.parent === null || c.parent === undefined ? 's' + c.system : 'c' + c.parent;
        if (!below.has(key)) below.set(key, []);
        below.get(key).push(c);
      }
      const label = (c) => String(c.code || c.name || '');
      const classes = [];
      const walk = (key, system, path) => {
        const list = (below.get(key) || []).slice().sort((a, b) => collator.compare(label(a), label(b)));
        for (const c of list) {
          classes.push(Object.assign({ id: String(c.id), code: c.code || null, name: c.name || null, uri: c.uri || null, system, depth: path.length, parents: path }, c.description ? { description: String(c.description) } : {}));
          if (path.length < 64) walk('c' + c.id, system, path.concat([{ code: c.code || null, name: c.name || null, uri: c.uri || null }]));
        }
      };
      (read.systems || []).forEach((x) => walk('s' + x.id, systemAt.get(x.id), []));
      return { systems, classes };
    }

    /**
     * A library's systems and classes, read from the model's file (none without one).
     * @param {string} id @returns {Promise<ReturnType<typeof treeOf>>}
     */
    async function classesOf(id) {
      if (id === PURPOSES) return purposes.tree();
      const stamp = await datasets.version(id);
      const kept = cache.get(id);
      if (kept && kept.stamp === stamp) return kept.tree;
      const table = await tables.classesOf(id);
      const file = table ? null : await model.original(id);
      const tree = table ? treeOf(table) : file ? treeOf(await step.classes(file.bytes)) : { systems: [], classes: [] };
      cache.set(id, { stamp, tree });
      return tree;
    }

    /**
     * The classes that match a text, in the order of the tree: a code that begins with it or a name that holds it, case ignored;
     * all of them without one. At most MAX_MATCHES, with the number that matched.
     * @param {ReturnType<typeof treeOf>} tree @param {string} query
     * @returns {{matches: ReturnType<typeof treeOf>['classes'], total: number}}
     */
    function search(tree, query) {
      const q = String(query || '').trim().toLocaleLowerCase();
      const all = q ? tree.classes.filter((c) => (c.code && c.code.toLocaleLowerCase().startsWith(q)) || (c.name && c.name.toLocaleLowerCase().includes(q))) : tree.classes;
      return { matches: all.slice(0, MAX_MATCHES), total: all.length };
    }

    return { libraries, classesOf, search, treeOf, MAX_MATCHES, PURPOSES, BSDD };
  });
})();

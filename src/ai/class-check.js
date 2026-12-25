// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The AI's classes tried against the person's own classification tables before they become steps (P-113; data/class-tables). When the
 * system the AI names is one of the tables, the code must be in it: a code that is not, or that names another edition, is an answer
 * the AI can mend and no step. A code that is gets the table's name, address and system facts, and the classes above it from the
 * table, whatever the AI wrote. A system without a table is let through and said to be untried, which the change set shows. The
 * table's texts are the person's data: they go to the AI as data, and into the step as values, never as instructions. A refusal does
 * not quote what the AI sent (docs/en/sakerhet.md).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ai/class-check', ['data/class-tables', 'data/class-library'], (tables, library) => {
    /** The most classes a search answers, and the most near ones a refusal names. */
    const MAX = 50;
    const NEAR = 5;
    /** The tool the AI looks in the tables with, offered only when the workspace has one. */
    const SEARCH_TOOL = { name: 'search_classes', description: 'Find a class in the person\'s own classification tables, the only ones a code of their systems may be taken from: text is the beginning of a code or a part of a name, system the table\'s system (null for all). Answers each class\'s code and name, its definition when the table has one, its system and edition, and the codes above it. Without text it lists the tables. Never give set_classification a code of these systems that this tool did not answer.',
      parameters: { type: 'object', properties: { text: { type: ['string', 'null'] }, system: { type: ['string', 'null'] }, limit: { type: ['integer', 'null'] } } } };
    const same = (a, b) => String(a || '').trim().toLocaleLowerCase() === String(b || '').trim().toLocaleLowerCase();
    const squeeze = (v) => String(v || '').replace(/\s+/g, '').toLocaleLowerCase();
    const titled = (x) => [x.spec.system, x.spec.edition].filter(Boolean).join(' ');

    /** Whether the workspace has a table to search. @returns {Promise<boolean>} */
    async function offered() { return (await tables.list()).length > 0; }

    /** search_classes. @param {{text?: string|null, system?: string|null, limit?: number|null}} args @returns {Promise<any>} */
    async function search(args) {
      const a = args || {};
      const all = await tables.list();
      const text = String(a.text || '').trim();
      if (!text) return { tables: all.map((x) => ({ system: x.spec.system, edition: x.spec.edition || null, classes: x.count })) };
      const chosen = a.system ? all.filter((x) => same(x.spec.system, a.system)) : all;
      if (!chosen.length) return { error: `no table of that system; the tables are of ${all.map(titled).join(', ') || 'none'}` };
      const limit = Math.min(MAX, Math.max(1, Math.floor(Number(a.limit)) || 20));
      const classes = []; let count = 0;
      for (const x of chosen) {
        const found = library.search(await library.classesOf(x.id), text);
        count += found.total;
        for (const c of found.matches.slice(0, Math.max(0, limit - classes.length))) classes.push(Object.assign({ code: c.code, name: c.name, system: x.spec.system, edition: x.spec.edition || null, above: c.parents.map((p) => p.code || p.name) }, c.description ? { definition: c.description.slice(0, 300) } : {}));
      }
      return { classes, count, truncated: count > classes.length };
    }

    /** The classes nearest a code that is not there: those with the longest beginning in common, then those the name finds. */
    function near(tree, code, name) {
      let list = [];
      for (let n = code.length - 1; n > 0 && !list.length; n--) { const start = squeeze(code).slice(0, n); if (start) list = tree.classes.filter((c) => squeeze(c.code).startsWith(start)); }
      const named = name ? library.search(tree, name).matches : [];
      return Array.from(new Set(named.concat(list))).slice(0, NEAR).map((c) => `${c.code} ${c.name || ''}`.trim());
    }

    /**
     * A set_classification's arguments tried against the tables.
     * @param {any} args @returns {Promise<{args?: any, table?: string, note?: string, error?: string}>} table: the table's system and
     *   edition, '' when the system has none; note: what was written otherwise than the AI gave it
     */
    async function check(args) {
      const a = args && typeof args === 'object' ? args : {};
      const of = (await tables.list()).filter((x) => same(x.spec.system, a.system));
      if (!of.length) return { args: a, table: '' };
      const fits = a.edition ? of.filter((x) => same(x.spec.edition, a.edition)) : of;
      if (!fits.length) return { error: `the person's table of ${of[0].spec.system} is edition ${of.map((x) => x.spec.edition || '(none given)').join(', ')}, not the edition given` };
      if (fits.length > 1) return { error: `the person has tables of ${fits[0].spec.system} in the editions ${fits.map((x) => x.spec.edition || '(none given)').join(', ')}: say which in edition` };
      const x = fits[0]; const tree = await library.classesOf(x.id);
      const code = String(a.code === null || a.code === undefined ? '' : a.code).trim();
      const alike = (list) => (list.length === 1 ? list[0] : null);
      const c = code ? tree.classes.find((k) => k.code === code) || alike(tree.classes.filter((k) => squeeze(k.code) === squeeze(code))) : alike(tree.classes.filter((k) => same(k.name, a.name)));
      if (!c) {
        const close = near(tree, code, a.name);
        return { error: `${code ? 'the code' : 'a class of that name without a code'} is not in the person's table of ${titled(x)}${close.length ? `; near it are: ${close.join(' | ')}` : ''}; look with search_classes, and leave the element unclassified when no class fits` };
      }
      const sys = tree.systems[c.system];
      const asked = Array.isArray(a.parents) && a.parents.length > 0;
      const out = Object.assign({}, a, { system: sys.name, edition: sys.edition, source: sys.source, dictionary_uri: sys.uri, code: c.code, name: c.name || c.code, uri: c.uri, parents: asked && c.parents.length ? c.parents : null });
      return { args: out, table: titled(x), note: code && !same(a.name, c.name) ? `the table's name of ${c.code} is ${c.name}, which is what the step writes` : undefined };
    }
    return { SEARCH_TOOL, offered, search, check };
  });
})();

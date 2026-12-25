// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A model's classification tried against another edition of its system (P-465), with the person's own table of that edition
 * (data/class-tables): the app has no table and no text of one. Each class the model uses is found in the edition by its code and
 * its name, and what the person chooses becomes one change set that takes the old classes off the elements and types and puts the
 * new ones on. A class whose code now has another name is never moved by itself: a code may have been given to something else.
 *
 * - `systems(id)`: the model's classification systems with how many classes and elements each has;
 * - `compare(classes, tree)`: per class its state and the classes of the edition that are near it;
 * - `run(id, system, tableId)`: the two together; `steps(result, chosen)`: the change set's steps; `apply(id, steps, facts)`;
 * - `readFile(file)`: a file's columns, rows and spec, from the first sheet with a code and a name.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/class-edition', ['data/datasets', 'data/class-tables', 'data/class-library', 'analysis/schedule', 'ai/model-ops'], (datasets, tables, library, schedule, catalogue) => {
    /** The most classes of the edition proposed for one of the model's. */
    const NEAR = 6;
    const squeeze = (v) => String(v || '').replace(/\s+/g, '').toLocaleLowerCase();
    const words = (v) => String(v || '').replace(/\s+/g, ' ').trim().toLocaleLowerCase();
    const keyOf = (sys) => JSON.stringify([sys.name, sys.edition || '']);

    /** Per class (STEP id) the elements and types that carry it. @param {string} id @returns {Promise<Map<string, number[]>>} */
    async function carriers(id) {
      const { engine } = await datasets.ensureOpen(id);
      const got = await engine.exec("select attribut from _entities where upper(typ) = 'IFCRELASSOCIATESCLASSIFICATION'");
      const out = new Map();
      for (const [text] of got[0] ? got[0].values : []) {
        const a = schedule.argsOf(String(text || ''));
        if (!a[5] || a[5].r === undefined) continue;
        const key = String(a[5].r); const list = out.get(key) || [];
        for (const x of Array.isArray(a[4]) ? a[4] : []) if (x && x.r !== undefined && !list.includes(Number(x.r))) list.push(Number(x.r));
        out.set(key, list);
      }
      return out;
    }
    /** The model's classes that something carries, by system and edition; the same class written twice is one. */
    async function used(id) {
      const [tree, on] = await Promise.all([library.classesOf(id), carriers(id)]);
      const systems = new Map();
      for (const c of tree.classes) {
        const ids = on.get(c.id);
        if (!ids || !ids.length) continue;
        const sys = tree.systems[c.system]; const key = keyOf(sys);
        if (!systems.has(key)) systems.set(key, { key, name: sys.name, edition: sys.edition || '', source: sys.source || '', uri: sys.uri || '', classes: new Map() });
        const classes = systems.get(key).classes; const own = JSON.stringify([c.code || '', c.name || '']);
        const had = classes.get(own);
        if (had) had.ids = Array.from(new Set(had.ids.concat(ids))); else classes.set(own, { code: c.code || '', name: c.name || '', parents: c.parents.length > 0, ids });
      }
      return Array.from(systems.values(), (s) => Object.assign(s, { classes: Array.from(s.classes.values()) }));
    }
    /** @param {string} id @returns {Promise<Array<{key: string, name: string, edition: string, source: string, uri: string, classes: number, elements: number}>>} */
    async function systems(id) {
      return (await used(id)).map((s) => Object.assign({}, s, { classes: s.classes.length, elements: new Set(s.classes.flatMap((c) => c.ids)).size }));
    }

    /**
     * Each class in the edition: `ok` the same code and name, `name` the code with another name, `reused` the code with another name
     * while the class's own name stands at another code, `moved` the code gone and the name at one other code, `gone` neither.
     * `to` is the class it becomes without being asked (ok and moved), and `near` those to choose from, the likeliest first.
     * @param {Array<{code: string, name: string, ids: number[]}>} classes @param {any} tree data/class-library's tree of the edition
     */
    function compare(classes, tree) {
      const byCode = new Map(); const byName = new Map();
      for (const c of tree.classes) {
        const code = squeeze(c.code); if (code && !byCode.has(code)) byCode.set(code, c);
        const name = words(c.name); if (name) byName.set(name, (byName.get(name) || []).concat(c));
      }
      return classes.map((own) => {
        const at = own.code ? byCode.get(squeeze(own.code)) : null; const named = own.name ? byName.get(words(own.name)) || [] : [];
        let state = 'gone'; let to = null;
        if (at && (!own.name || words(at.name) === words(own.name) || words(own.name) === words(own.code))) { state = 'ok'; to = at; }
        else if (at) state = named.length ? 'reused' : 'name';
        else if (named.length === 1) { state = own.code ? 'moved' : 'ok'; to = named[0]; }
        const near = new Set([to, ...named, at].filter(Boolean));
        if (state !== 'ok') {
          // The words of the name, the most of them first, and then the codes that begin as the class's own.
          const said = words(own.name).split(' ').filter((w) => w.length > 3);
          if (said.length) tree.classes.map((c) => ({ c, n: said.filter((w) => words(c.name).includes(w)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, NEAR).forEach((x) => near.add(x.c));
          const code = squeeze(own.code);
          for (let n = code.length - 1; n > 0 && near.size < NEAR; n--) { const list = tree.classes.filter((c) => squeeze(c.code).startsWith(code.slice(0, n))); if (list.length) { list.slice(0, NEAR).forEach((c) => near.add(c)); break; } }
        }
        return Object.assign({}, own, { state, to, near: Array.from(near).slice(0, NEAR) });
      });
    }
    /**
     * A model's classes of one system tried against a table of the workspace.
     * @param {string} id the model @param {string} key the system, from `systems` @param {string} tableId
     * @returns {Promise<{system: any, edition: any, tree: any, classes: any[], counts: Record<string, number>, elements: number}>}
     */
    async function run(id, key, tableId) {
      const system = (await used(id)).find((s) => s.key === key);
      const tree = await library.classesOf(tableId);
      if (!system || !tree.classes.length) throw new Error(D.t(system ? 'classedition.err.table' : 'classedition.err.system'));
      const classes = compare(system.classes, tree); const counts = { ok: 0, name: 0, reused: 0, moved: 0, gone: 0 };
      for (const c of classes) counts[c.state]++;
      return { system: { name: system.name, edition: system.edition }, edition: tree.systems[0], tree, classes, counts, elements: new Set(classes.flatMap((c) => c.ids)).size };
    }
    /**
     * The steps that move the classes chosen to the edition. Every old class goes first: a code may in the edition be another class's,
     * and remove_classification takes a system's code whatever its edition.
     * @param {any} result from `run` @param {Array<any>} chosen per class of the result the edition's class, or null to leave it
     * @returns {Array<{tool: string, args: any}>}
     */
    function steps(result, chosen) {
      const max = catalogue.LIMITS.max_ids; const off = []; const on = []; const sys = result.edition;
      const parts = (ids) => { const out = []; for (let i = 0; i < ids.length; i += max) out.push(ids.slice(i, i + max)); return out; };
      result.classes.forEach((c, i) => {
        const to = chosen[i]; if (!to) return;
        for (const ids of parts(c.ids)) {
          off.push({ tool: 'remove_classification', args: { ids, system: result.system.name, code: c.code || null, name: c.code ? null : c.name } });
          on.push({ tool: 'set_classification', args: { ids, system: sys.name, edition: sys.edition, source: sys.source, dictionary_uri: sys.uri, code: to.code, name: to.name || to.code, uri: to.uri, parents: c.parents && to.parents.length ? to.parents : null } });
        }
      });
      return off.concat(on);
    }
    /** The steps written as one approved change set, undone as any step. @param {string} id @param {ReturnType<typeof steps>} list @param {any} result */
    async function apply(id, list, result) {
      const tools = D.require('ai/write-tools'); const cs = tools.create(id);
      for (const s of list) { const got = tools.call(cs, s.tool, s.args); if (got && got.error) throw new Error(String(got.error)); }
      await D.require('data/recipes').apply(id, 'ifc_changeset', { changes: JSON.stringify(tools.toModel(cs)), changeset_id: cs.id,
        provenance: JSON.stringify({ card: 'classedition', system: result.system.name, from: result.system.edition, to: result.edition.edition || '', at: new Date().toISOString() }) });
    }
    /**
     * A file of the edition, read as the panel Klasstabeller does. @param {File} file
     * @returns {Promise<{columns: string[], rows: string[][], spec: any, count: number, fileName: string}>}
     */
    async function readFile(file) {
      const names = await tables.sheets(file);
      for (const sheet of names.length ? names : [undefined]) {
        const got = await tables.read(file, { sheet }); const spec = tables.guess(got.columns, got.rows);
        const count = spec.code && spec.name ? tables.build(got.columns, got.rows, spec).classes.length : 0;
        if (count) return { columns: got.columns, rows: got.rows, spec, count, fileName: file.name };
      }
      throw new Error(D.t('classedition.err.file', { name: file.name }));
    }
    /** The comparison as a table's columns and rows. @param {any} result @param {any[]} chosen */
    function tableOf(result, chosen) {
      const t = D.t;
      return { columns: ['kod', 'namn', 'antal', 'laget', 'nykod', 'nyttnamn'].map((name) => ({ name, label: t('classedition.col.' + name), type: name === 'antal' ? 'integer' : 'text' })),
        rows: result.classes.map((c, i) => [c.code || null, c.name || null, c.ids.length, t('classedition.state.' + c.state), chosen[i] ? chosen[i].code : null, chosen[i] ? chosen[i].name : null]) };
    }
    return { systems, compare, run, steps, apply, readFile, tableOf };
  });
})();

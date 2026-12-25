// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The person's own issue templates and the receivers' lists (P-435), kept in this browser: a template has the shape of the built-in
 * ones (data/issue-check) with its name and headings in the person's own words; the lists read from a receiver's BCF file are kept per
 * project, by the GlobalId of the model's IfcProject, so that every model of the project has them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/issue-templates', ['platform/storage/idb', 'data/issue-check'], (idb, issueCheck) => {
    const KEY = 'issue-templates';
    const RECEIVER = 'issue-receiver:';
    const MAX = 50;
    /** The fields a template can ask for, as in the form. */
    const NEEDS = ['priority', 'assigned_to', 'responsible', 'due_date'];
    const line = (v, n) => String(v === null || v === undefined ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

    /**
     * A template as it is kept, or an error in words. The headings are one a line, without the colon the form puts after them.
     * @param {{id?: string, name: string, type?: string, priority?: string, needs?: string[], headings?: string|string[], elements?: boolean}} x
     */
    function make(x) {
      const name = line(x.name, 80);
      if (!name) throw new Error(D.t('issues.own.err.name'));
      const parts = Array.from(new Set((Array.isArray(x.headings) ? x.headings : String(x.headings || '').split('\n')).map((v) => line(v, 80).replace(/\s*:+$/, '')).filter(Boolean))).slice(0, 12);
      return { id: x.id && /^own:/.test(x.id) ? x.id : 'own:' + (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)),
        own: true, name, types: [line(x.type, 80)].filter(Boolean), priorities: [line(x.priority, 80)].filter(Boolean), needs: NEEDS.filter((n) => (x.needs || []).includes(n)), parts, elements: !!x.elements };
    }
    /** The person's own templates, by name. @returns {Promise<any[]>} */
    async function list() { return listOf(await idb.getSetting(KEY, [])); }
    /** @param {any} got @returns {any[]} */
    function listOf(got) {
      return (Array.isArray(got) ? got : []).filter((x) => x && x.id && x.name).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    }
    /** @param {any} x as `make` takes it; one with an id takes the place of the one before */
    async function save(x) {
      const made = make(x);
      let wrong = '';
      await idb.changeSetting(KEY, [], (was) => {
        const had = listOf(was); const rest = had.filter((y) => y.id !== made.id);
        wrong = had.some((y) => y.id !== made.id && y.name.toLowerCase() === made.name.toLowerCase()) ? D.t('issues.own.err.same', { name: made.name }) : rest.length >= MAX ? D.t('issues.own.err.many', { n: String(MAX) }) : '';
        return wrong ? undefined : rest.concat([made]);
      });
      if (wrong) throw new Error(wrong);
      return made;
    }
    /** @param {string} id */
    async function remove(id) { await idb.changeSetting(KEY, [], (was) => listOf(was).filter((x) => x.id !== id)); }

    /** The receiver's lists of a project. @param {string} project the IfcProject's GlobalId @returns {Promise<{name: string, ext: any}|null>} */
    async function receiverOf(project) {
      const r = project ? await idb.getSetting(RECEIVER + project, null) : null;
      return r && r.ext ? { name: String(r.name || ''), ext: r.ext } : null;
    }
    /** Keep them, only the lists the form reads, or let them go. @param {string} project @param {{name: string, ext: any}|null} r */
    async function keepReceiver(project, r) {
      if (!project) return;
      if (!r) { await idb.deleteSetting(RECEIVER + project); return; }
      const ext = Object.fromEntries(Object.values(issueCheck.LISTS).filter((k) => Array.isArray(r.ext[k])).map((k) => [k, r.ext[k].map(String)]));
      await idb.setSetting(RECEIVER + project, { name: r.name, ext });
    }
    return { NEEDS, make, list, save, remove, receiverOf, keepReceiver };
  });
})();

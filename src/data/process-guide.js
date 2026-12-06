// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The process guide (F192 a, PLAN 28.8): the processes a building model goes through (the building permit application, the
 * construction documents and the control plan) as checklists, not as modes of their own. Each step names the mode where it is done
 * and the card there, and has a mark: set by the app when the step's check or action has run (`mark` from the card, with whether it
 * passed) or by the person who ticks it. The marks are kept in this browser per dataset (IndexedDB), not in the model: the guide is a
 * help for the person, and the checks themselves are what say whether the model is ready.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/process-guide', ['platform/storage/idb'], (idb) => {
    /**
     * The processes and their steps in order: `mode` where the step is done, `card` its card there (data-card) when it has one.
     * @type {Array<{id: string, steps: Array<{id: string, mode: string, card?: string}>}>}
     */
    const PROCESSES = [
      { id: 'bygglov', steps: [
        { id: 'place', mode: 'bearbeta' },
        { id: 'plancheck', mode: 'kontrollera', card: 'plan-check' },
        { id: 'permit', mode: 'kontrollera', card: 'permit' },
        { id: 'rules', mode: 'kontrollera', card: 'rules' },
        { id: 'siteplan', mode: 'kontrollera', card: 'plan-check' },
        { id: 'drawings', mode: 'exportera' },
        { id: 'package', mode: 'kontrollera', card: 'permit' },
      ] },
      { id: 'bygghandling', steps: [
        { id: 'ids', mode: 'kontrollera', card: 'ids' },
        { id: 'clash', mode: 'kontrollera' },
        { id: 'rules', mode: 'kontrollera', card: 'rules' },
        { id: 'approval', mode: 'bearbeta' },
        { id: 'compare', mode: 'kontrollera' },
        { id: 'issue', mode: 'dela' },
      ] },
      { id: 'kontrollplan', steps: [
        { id: 'plan', mode: 'kontrollera', card: 'control-plan' },
        { id: 'publish', mode: 'dela' },
        { id: 'phone', mode: 'dela' },
        { id: 'asbuilt', mode: 'kontrollera', card: 'as-built' },
        { id: 'final', mode: 'kontrollera', card: 'control-plan' },
      ] },
      { id: 'lovgranskning', steps: [
        { id: 'receive', mode: 'kontrollera', card: 'permit-review' },
        { id: 'permit', mode: 'kontrollera', card: 'permit' },
        { id: 'plancheck', mode: 'kontrollera', card: 'plan-check' },
        { id: 'rules', mode: 'kontrollera', card: 'rules' },
        { id: 'changes', mode: 'kontrollera', card: 'permit-review' },
        { id: 'decision', mode: 'kontrollera', card: 'permit-review' },
      ] },
    ];
    const KEY = (id) => 'process.' + id;
    const listeners = new Set();

    /** The marks of a dataset: per step {at, ok (true, false or null when it only ran), by ('app' or 'person')}. @param {string} id */
    async function marks(id) {
      const v = await idb.getSetting(KEY(id), null);
      return v && typeof v === 'object' ? v : {};
    }
    /**
     * Mark a step done: by the app when its check or action has run (ok whether it passed), or by the person who ticks it. A mark
     * the person set is not overwritten by the app, except by a check that fails.
     * @param {string} id the dataset @param {string} step @param {{ok?: boolean|null, by?: 'app'|'person'}} [info]
     */
    async function mark(id, step, info = {}) {
      if (!id || !step) return;
      const all = await marks(id);
      const by = info.by === 'person' ? 'person' : 'app';
      const was = all[step];
      if (by === 'app' && was && was.by === 'person' && info.ok !== false) return;
      all[step] = { at: new Date().toISOString(), ok: info.ok === undefined ? null : info.ok, by };
      await idb.setSetting(KEY(id), all);
      for (const fn of listeners) { try { fn(id, step); } catch (err) { D.log('process-guide', err); } }
    }
    /** Take a step's mark away (the person unticks it). @param {string} id @param {string} step */
    async function unmark(id, step) {
      const all = await marks(id);
      if (!all[step]) return;
      delete all[step];
      await idb.setSetting(KEY(id), all);
      for (const fn of listeners) { try { fn(id, step); } catch (err) { D.log('process-guide', err); } }
    }
    /** A step's status from its mark: done, fail (its check ran and did not pass) or todo. */
    const statusOf = (m) => (!m ? 'todo' : m.ok === false ? 'fail' : 'done');
    /**
     * A process with its steps' marks and statuses, and how many are done. @param {string} id the dataset @param {string} process
     */
    async function progress(id, process) {
      const p = PROCESSES.find((x) => x.id === process) || PROCESSES[0];
      const all = await marks(id);
      const steps = p.steps.map((s) => ({ ...s, mark: all[s.id] || null, status: statusOf(all[s.id]) }));
      return { process: p.id, steps, done: steps.filter((s) => s.status === 'done').length };
    }
    /** Hear of marks as they change. @param {(id: string, step: string) => void} fn @returns {() => void} */
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

    return { PROCESSES, marks, mark, unmark, statusOf, progress, subscribe };
  });
})();

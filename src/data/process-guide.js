// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The process guide (F192 a, PLAN 28.8): the processes a building model goes through (the building permit application, the
 * construction documents and the control plan) as checklists, not as modes of their own. Each step names the mode where it is done
 * and the card or panel there, and has a mark: set by the app when the step's check or action has run (`mark` from the card, with whether it
 * passed) or by the person who ticks it. The marks are kept in this browser per dataset (IndexedDB), not in the model: the guide is a
 * help for the person, and the checks themselves are what say whether the model is ready.
 * Whether the model lies on the map is read out of its file, so that a model placed elsewhere is not left to do (G515).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/process-guide', ['platform/storage/idb'], (idb) => {
    /**
     * The processes and their steps in order: `mode` where the step is done, `card` its card there (data-card) when it has one, `opens` the
     * store's key that opens a panel there, `tab` the tab of Dela; `needs: 'received'` a step for a model that came as an application's package.
     * @type {Array<{id: string, steps: Array<{id: string, mode: string, card?: string, opens?: string, tab?: string, needs?: 'received'}>}>}
     */
    const PROCESSES = [
      { id: 'bygglov', steps: [
        { id: 'place', mode: 'bearbeta', opens: 'openModelPlace' },
        { id: 'plancheck', mode: 'kontrollera', card: 'plan-check' },
        { id: 'permit', mode: 'kontrollera', card: 'permit' },
        { id: 'rules', mode: 'kontrollera', card: 'rules' },
        { id: 'siteplan', mode: 'kontrollera', card: 'plan-check' },
        { id: 'drawings', mode: 'exportera' },
        { id: 'package', mode: 'kontrollera', card: 'permit' },
      ] },
      { id: 'bygghandling', steps: [
        { id: 'ids', mode: 'kontrollera', card: 'ids' },
        { id: 'clash', mode: 'kontrollera', card: 'clash' },
        { id: 'rules', mode: 'kontrollera', card: 'rules' },
        { id: 'approval', mode: 'bearbeta', opens: 'openModelApprovals' },
        { id: 'compare', mode: 'kontrollera', card: 'compare' },
        { id: 'issue', mode: 'dela', tab: 'cde' },
      ] },
      { id: 'kontrollplan', steps: [
        { id: 'plan', mode: 'kontrollera', card: 'control-plan' },
        { id: 'start', mode: 'kontrollera', card: 'control-plan' },
        { id: 'publish', mode: 'kontrollera', card: 'control-plan' },
        { id: 'phone', mode: 'kontrollera', card: 'control-plan' },
        { id: 'asbuilt', mode: 'kontrollera', card: 'as-built' },
        { id: 'final', mode: 'kontrollera', card: 'control-plan' },
      ] },
      { id: 'lovgranskning', steps: [
        { id: 'receive', mode: 'kontrollera', card: 'permit-review', needs: 'received' },
        { id: 'permit', mode: 'kontrollera', card: 'permit' },
        { id: 'plancheck', mode: 'kontrollera', card: 'plan-check' },
        { id: 'rules', mode: 'kontrollera', card: 'rules' },
        { id: 'changes', mode: 'kontrollera', card: 'permit-review', needs: 'received' },
        { id: 'decision', mode: 'kontrollera', card: 'permit-review', needs: 'received' },
      ] },
    ];
    const KEY = (id) => 'process.' + id;
    const listeners = new Set();
    /** Marks are written one after another: two set at once, as the package and its site plan are, would else each write over the other. */
    let writing = /** @type {Promise<any>} */ (Promise.resolve());
    const inTurn = (/** @type {() => Promise<void>} */ work) => { const mine = writing.then(work); writing = mine.catch(() => {}); return mine; };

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
    const mark = (id, step, info = {}) => (!id || !step ? Promise.resolve() : inTurn(() => write(id, step, info)));
    async function write(id, step, info) {
      const by = info.by === 'person' ? 'person' : 'app';
      const kept = await idb.changeSetting(KEY(id), {}, (all) => {
        const was = all && all[step];
        if (by === 'app' && was && was.by === 'person' && info.ok !== false) return undefined;
        return Object.assign({}, all, { [step]: { at: new Date().toISOString(), ok: info.ok === undefined ? null : info.ok, by } });
      });
      if (!kept) return;
      for (const fn of listeners) { try { fn(id, step); } catch (err) { D.log('process-guide', err); } }
    }
    /** Take a step's mark away (the person unticks it). @param {string} id @param {string} step */
    const unmark = (id, step) => inTurn(() => erase(id, step));
    async function erase(id, step) {
      const kept = await idb.changeSetting(KEY(id), {}, (was) => { if (!was || !was[step]) return undefined; const all = Object.assign({}, was); delete all[step]; return all; });
      if (!kept) return;
      for (const fn of listeners) { try { fn(id, step); } catch (err) { D.log('process-guide', err); } }
    }
    /** A step's status from its mark: done, fail (its check ran and did not pass) or todo. */
    const statusOf = (m) => (!m ? 'todo' : m.ok === false ? 'fail' : 'done');
    /** Whether the model's file says where it lies on the map (an IfcMapConversion with its system). @param {string} id */
    async function placed(id) {
      try { const p = await D.ensure(['draw'], () => D.require('data/model-links')).then((links) => links.placementOf(id)); return !!(p && p.crs); } catch (err) { D.log('process-guide', err); return false; }
    }
    /**
     * A process with its steps' marks and statuses, and how many are done; `read` says that the status is read out of the model.
     * @param {string} id the dataset @param {string} process @param {boolean} [lies] whether the model lies on the map (placed)
     */
    async function progress(id, process, lies = false) {
      const p = PROCESSES.find((x) => x.id === process) || PROCESSES[0];
      const all = await marks(id);
      const steps = p.steps.map((s) => (s.id === 'place' && lies ? { ...s, mark: null, status: 'done', read: true } : { ...s, mark: all[s.id] || null, status: statusOf(all[s.id]), read: false }));
      return { process: p.id, steps, done: steps.filter((s) => s.status === 'done').length };
    }
    /** Hear of marks as they change. @param {(id: string, step: string) => void} fn @returns {() => void} */
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }

    return { PROCESSES, marks, mark, unmark, placed, statusOf, progress, subscribe };
  });
})();

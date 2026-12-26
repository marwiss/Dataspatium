// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the app offers to say in a version's message about who made it (P-3046, B-426): the role the person has given in the app, and that
 * an AI's changes, each of which the person approved, are in it. IFC has no word for an AI and its owner history only holds the latest
 * change, so the file is left as it is. It is an offer: the person changes it or takes it away. A role is never guessed, and never a name.
 *
 * An AI's change counts when its command stands in the log of what an AI did (data/ai-log), the person said yes to it, and a step taken
 * while it ran still stands in the dataset's own log: one that was undone, or that went with the version before, does not.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/version-words', ['data/datasets', 'data/recipes', 'platform/storage/idb'], (datasets, recipes, idb) => {
    const ROLE = 'user.role';
    /** The role the person has given, or ''. @returns {Promise<string>} */
    async function role() { return String((await idb.getSetting(ROLE, '')) || ''); }
    /** @param {string} text */
    async function setRole(text) { await idb.setSetting(ROLE, String(text || '').replace(/\s+/g, ' ').trim().slice(0, 80)); }

    /** The log of what an AI did: read as it is kept while the group that writes it is not loaded. @returns {Promise<any[]>} */
    const entries = async () => (D.has('data/ai-log') ? (await D.require('data/ai-log').list()).entries : (await idb.listSettings('ailog:')).map((/** @type {any} */ r) => r.value));
    /** The commands that only fetch a file or copy a dataset: what they bring is no change of an AI's. */
    const FETCHES = /^(import_file|fetch_|cde_|copy_dataset$|refresh_dataset$)/;

    /**
     * Whether a dataset holds changes that an AI made and the person approved, later than `since` (when its version was fetched or sent).
     * @param {string} id @param {string} [since] an ISO time; '' for all of them @returns {Promise<boolean>}
     */
    async function byAi(id, since = '') {
      const all = await entries(); const known = new Map(all.map((e) => [e.id, e]));
      // A command that another started was approved with it; the person's own code and flows are logged too, but are theirs.
      const approved = (/** @type {any} */ e) => { for (let x = e, n = 0; x && n < 20; x = known.get(x.parent), n++) if (x.approved === true) return true; return false; };
      const mine = all.filter((e) => e.writes && !e.undone && (!e.own || (e.by && e.by.way === 'panel')) && !FETCHES.test(e.command) && approved(e));
      const has = (/** @type {any[]} */ list) => (list || []).some((x) => x.id === id);
      if (mine.some((e) => e.at > since && has(e.made))) return true;
      const spans = mine.filter((e) => (e.dataset && e.dataset.id === id && e.changed) || has(e.touched)).map((e) => [Date.parse(e.at), Date.parse(e.at) + (Number(e.ms) || 0) + 50]);
      if (!spans.length) return false;
      const steps = (await recipes.standing(id)).filter((/** @type {any} */ s) => s.action !== 'refresh' && String(s.ts) > since);
      return steps.some((/** @type {any} */ s) => { const at = Date.parse(s.ts); return spans.some(([from, to]) => at >= from && at <= to); });
    }

    /**
     * The line offered for the message of a dataset's next version, or ''. A fault never stops a sending.
     * @param {any} ds @param {string} [since] when the version it builds on was fetched or sent @returns {Promise<string>}
     */
    async function line(ds, since = '') {
      try {
        const [given, name, ai] = await Promise.all([role(), idb.getSetting('user.name', ''), byAi(ds.id, since || '')]);
        const person = String(name || '').trim().toLowerCase();
        return [given && !(person && given.toLowerCase().includes(person)) ? D.t('version.said.role', { role: given }) : '', ai ? D.t('version.said.ai') : ''].filter(Boolean).join(' ');
      } catch (err) { D.log('version-words', 'nothing is offered', err); return ''; }
    }
    return { role, setRole, byAi, line };
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the person has answered, for each server, about names and other personal data in what is saved there (P-2410, B-357): kept, or
 * replaced with codes. An answer belongs to one address (scheme, host and port): it never holds for another server, nor for the same source
 * when its address has been changed. It also holds only for the kinds of personal data that were there when it was given, so that a new
 * kind is asked about. It lies in the browser's database, and holds no personal data itself.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/server-privacy', ['platform/storage/idb'], (idb) => {
    const KEY = 'serverPrivacy';
    /** @typedef {{answer: 'keep'|'replace'|'own', kinds: Record<string, 'keep'|'replace'>, at: string}} Answer own: another answer for some kinds */
    /** The address an answer belongs to; '' for what is no address of a server. @param {any} url */
    function addressOf(url) { try { const u = new URL(String(url || '')); return /^https?:$/.test(u.protocol) ? u.origin : ''; } catch (_e) { return ''; } }
    /**
     * The server of a source, with what it is called: its name, and its host when the name does not say it. Null when there is none to keep an answer for.
     * @param {string|null|undefined} connectorId @returns {Promise<{address: string, label: string}|null>}
     */
    async function serverOf(connectorId) {
      const c = connectorId ? await D.require('api/connectors').get(connectorId).catch(() => null) : null;
      const address = c ? addressOf(c.baseUrl) : ''; if (!address) return null;
      const host = new URL(address).host; const name = String(c.name || '').trim();
      return { address, label: !name || name.includes(host) ? name || host : `${name} (${host})` };
    }
    /** @param {string} address @returns {Promise<Answer|null>} */
    async function get(address) {
      const all = await idb.getSetting(KEY, null); const a = all && Object.prototype.hasOwnProperty.call(all, address) ? all[address] : null;
      return a && ['keep', 'replace', 'own'].includes(a.answer) && a.kinds && typeof a.kinds === 'object' ? a : null;
    }
    /** The answer for the kinds there were now; what was answered of other kinds stays. @param {string} address @param {'keep'|'replace'|'own'} answer @param {Record<string, 'keep'|'replace'>} kinds */
    async function keep(address, answer, kinds) {
      if (!address) return;
      await idb.changeSetting(KEY, {}, (/** @type {any} */ was) => {
        const all = Object.assign({}, was); const before = (all[address] || {}).kinds || {};
        const now = Object.assign({}, before, kinds); const said = new Set(Object.values(now));
        // One answer for all of them only when it is so for each.
        all[address] = { answer: said.size === 1 ? Array.from(said)[0] : said.size ? 'own' : answer, kinds: now, at: new Date().toISOString() };
        return all;
      });
    }
    /** The same answer for every kind asked about so far. @param {string} address @param {'keep'|'replace'} answer */
    async function change(address, answer) { const a = await get(address); if (a) await keep(address, answer, Object.fromEntries(Object.keys(a.kinds).map((k) => [k, answer]))); }
    /** The question is asked again the next time. @param {string} address */
    async function forget(address) { await idb.changeSetting(KEY, {}, (/** @type {any} */ was) => { const all = Object.assign({}, was); delete all[address]; return Object.keys(all).length ? all : null; }); }
    /** The kinds of a list that the answer does not cover. @param {Answer|null} answer @param {string[]} kinds */
    const unanswered = (answer, kinds) => kinds.filter((k) => !answer || !Object.prototype.hasOwnProperty.call(answer.kinds, k));
    return { addressOf, serverOf, get, keep, change, forget, unanswered };
  });
})();

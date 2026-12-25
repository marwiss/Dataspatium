// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Notices from an OpenCDE server (P-355): a new version of the document that is open, and an answer in an issue the person made or
 * has been given. The person turns it on per server (Hantera's page Servrar); then the server is asked every other minute, only while
 * a dataset from it is open, the page is seen and the net is there, only with the consent for OpenCDE servers kept for good and while
 * signed in. Nothing here ever asks the person for anything, and start asks no server anything before a dataset is open. After a
 * failure the time between the questions doubles, up to half an hour.
 * When the net comes back, the copies changed without it are told of too (P-166), from what is stored here: no server is asked.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/server-watch', ['platform/storage/idb', 'platform/consent', 'api/connectors', 'data/datasets'], (idb, consent, connectors, datasets) => {
    const ON = 'serverwatch:';
    const NEWS = 'servernews';
    const EVERY = 120000;
    const LONGEST = 1800000;
    /** The notices kept, and the issues looked up per question, at most. */
    const MAX_NEWS = 50;
    const MAX_TOPICS = 20;
    /** @typedef {{id: string, kind: 'version'|'answer'|'changed', connectorId: string, datasetId?: string, name: string, version?: number, number?: string, projectId?: string, topicGuid?: string, author?: string, at: string}} News */
    const listeners = new Set();
    const notify = () => { for (const fn of Array.from(listeners)) { try { fn(); } catch (err) { console.error('[server-watch] listener failed', err); } } };

    async function isOn(connectorId) { return !!(await idb.getSetting(ON + connectorId, null)); }
    /** Turn the notices on (the person's own press, so the consent may be asked for) or off. @param {any} connector @param {boolean} on */
    async function setOn(connector, on) {
      if (on) {
        await consent.require('opencde', { host: consent.hostOf(connector.baseUrl) });
        await idb.setSetting(ON + connector.id, { since: new Date().toISOString() });
      } else {
        await idb.deleteSetting(ON + connector.id);
        await write((list) => list.filter((n) => n.connectorId !== connector.id));
      }
      failures = 0; plan(0); notify();
    }
    async function read() { const list = await idb.getSetting(NEWS, []); return /** @type {News[]} */ (Array.isArray(list) ? list : []); }
    async function write(change) { await idb.changeSetting(NEWS, [], (was) => change(Array.isArray(was) ? was : []).slice(-MAX_NEWS)); notify(); }
    /** The notices that still hold: a version is news until the copy builds on it. @returns {Promise<News[]>} */
    async function news() {
      const out = [];
      for (const n of await read()) {
        if (n.kind === 'version') {
          const d = n.datasetId ? await datasets.get(n.datasetId).catch(() => null) : null;
          const cde = d && d.source && d.source.cde;
          if (!cde || Number(cde.versionIndex) >= Number(n.version)) continue;
        }
        if (n.kind === 'changed') {
          const d = n.datasetId ? await datasets.get(n.datasetId).catch(() => null) : null;
          const cde = d && !d.trashed && d.source && d.source.cde;
          // Sent, or taken over by the server's version, since.
          if (!cde || String(cde.fetchedAt || '') > String(n.at)) continue;
        }
        out.push(n);
      }
      return out;
    }
    /** The person has seen a notice. @param {string} id */
    async function dismiss(id) { await write((list) => list.map((n) => (n.id === id ? Object.assign({}, n, { seen: true }) : n))); }
    /** The notices not put away. */
    async function pending() { return (await news()).filter((n) => !(/** @type {any} */ (n).seen)); }
    async function add(list) {
      if (!list.length) return;
      await write((had) => { const ids = new Set(had.map((n) => n.id)); return had.concat(list.filter((n) => !ids.has(n.id))); });
    }

    /**
     * Answers since the last look: comments by others in issues the person made or is assigned. @param {any} opencde @param {any} connector
     * @param {string} projectId @param {string} since @returns {Promise<{news: News[], since: string}>}
     */
    async function answers(opencde, connector, projectId, since) {
      const events = (await opencde.commentEvents(connector, projectId, { $filter: `date gt ${since}`, $top: 200 })) || [];
      const me = String((await opencde.currentUser(connector)).id || '').toLowerCase();
      const out = []; let last = since;
      const mine = new Map();
      for (const e of events.filter((x) => x && x.date).sort((a, b) => (Date.parse(a.date) - Date.parse(b.date)))) {
        if (Date.parse(e.date) > Date.parse(last)) last = String(e.date);
        if (!me || String(e.author || '').toLowerCase() === me || !(e.actions || []).some((a) => a && a.type === 'comment_created')) continue;
        const guid = String(e.topic_guid || '');
        if (!mine.has(guid)) {
          if (mine.size >= MAX_TOPICS) continue;
          const topic = await opencde.oneTopic(connector, projectId, guid).catch(() => null);
          mine.set(guid, topic && [topic.creation_author, topic.assigned_to].some((u) => String(u || '').toLowerCase() === me) ? topic : null);
        }
        const topic = mine.get(guid);
        if (topic) out.push({ id: 'c:' + String(e.comment_guid || guid + e.date), kind: /** @type {const} */ ('answer'), connectorId: connector.id, name: String(topic.title || ''), projectId, topicGuid: guid, author: String(e.author || ''), at: String(e.date) });
      }
      return { news: out, since: last };
    }
    /** Servers without the comments' events (BCF 2.1 servers may lack them): not asked again in this session. */
    const without = new Set();
    /**
     * One look at the server of a dataset. @param {any} d the open dataset
     * @returns {Promise<string>} what happened: asked, or why the server was left alone (none, off, away, consent, signin, hidden)
     */
    async function look(d) {
      const cde = d && d.source && d.source.cde;
      if (!cde || !cde.connectorId) return 'none';
      const rec = await idb.getSetting(ON + cde.connectorId, null);
      if (!rec) return 'off';
      if (document.hidden || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 'away';
      if ((await consent.state('opencde')) !== 'granted') return 'consent';
      const connector = await connectors.get(cde.connectorId);
      if (!connector || connectors.hiddenBy(d.source, connector)) return 'hidden';
      const { opencde, work } = await D.ensure(['cde'], () => ({ opencde: D.require('api/families/opencde'), work: D.require('data/work-copies') }));
      if (!opencde.signedIn(connector)) return 'signin';
      if (work.documentOf(d)) {
        const out = await work.check([d], { ask: false });
        if (out.errors.length) throw new Error(out.errors[0]);
        const s = await work.seen(d);
        if (s && s.latest > Number(cde.versionIndex)) await add([{ id: `v:${d.id}:${s.latest}`, kind: 'version', connectorId: connector.id, datasetId: d.id, name: d.name, version: s.latest, number: s.number, at: new Date().toISOString() }]);
      }
      const key = `${cde.connectorId}|${cde.projectId}`;
      if (cde.projectId && !without.has(key)) {
        try {
          const last = (rec.projects && rec.projects[cde.projectId]) || rec.since;
          const got = await answers(opencde, connector, String(cde.projectId), last);
          await add(got.news);
          // Turned off meanwhile: it stays off.
          await idb.changeSetting(ON + cde.connectorId, null, (now) => (now ? Object.assign({}, now, { projects: Object.assign({}, now.projects, { [cde.projectId]: got.since }) }) : undefined));
        } catch (err) { if (err && (err.status === 404 || err.status === 501)) without.add(key); else throw err; }
      }
      return 'asked';
    }

    /** The copies of servers' documents changed since a time, told of once per absence. @param {any[]} list the datasets @param {string} since */
    async function changedSince(list, since) {
      const mine = list.filter((d) => d && d.source && d.source.cde && d.source.cde.kind === 'document' && d.source.cde.documentId && String(d.updatedAt || '') > since);
      await add(mine.map((d) => ({ id: `b:${d.id}:${since}`, kind: /** @type {const} */ ('changed'), connectorId: String(d.source.cde.connectorId || ''), datasetId: d.id, name: d.name, at: new Date().toISOString() })));
      return mine.length;
    }

    let store = /** @type {any} */ (null); let timer = 0; let failures = 0; let running = false; let lastAt = 0; let lastId = '';
    const openOne = () => { const s = store && store.get(); return s ? (s.datasets || []).find((x) => x.id === s.selectedId) || null : null; };
    const wait = () => Math.min(LONGEST, EVERY * 2 ** Math.min(failures, 5));
    /** The next look, `ms` from now; none while no dataset from a server is open. @param {number} ms */
    function plan(ms) {
      clearTimeout(timer); timer = 0;
      const d = openOne();
      if (!d || !d.source || !d.source.cde || !d.source.cde.connectorId) return;
      timer = /** @type {any} */ (setTimeout(turn, ms));
    }
    async function turn() {
      timer = 0;
      const d = openOne();
      if (!d || running) return;
      running = true;
      try { if ((await look(d)) === 'asked') { failures = 0; lastAt = Date.now(); lastId = d.id; } } catch (err) { failures++; D.log('server-watch', err); } finally { running = false; }
      plan(wait());
    }
    /** Follow what is open in the shell. @param {any} shellStore @returns {() => void} to stop */
    function start(shellStore) {
      store = shellStore;
      // A dataset opened is looked at after a moment, so that going through the list asks nothing.
      const opened = () => { const d = openOne(); plan(failures ? wait() : d && d.id === lastId ? Math.max(3000, EVERY - (Date.now() - lastAt)) : 3000); };
      const seen = () => { if (!document.hidden) opened(); };
      let gone = typeof navigator !== 'undefined' && navigator.onLine === false ? new Date().toISOString() : '';
      const away = () => { if (!gone) gone = new Date().toISOString(); };
      const back = () => {
        failures = 0; plan(1000);
        const since = gone; gone = '';
        if (since && store) changedSince(store.get().datasets || [], since).catch((err) => D.log('server-watch', err));
      };
      const unsubscribe = store.subscribe((_state, changed) => { if (changed.includes('selectedId')) opened(); });
      document.addEventListener('visibilitychange', seen);
      globalThis.addEventListener('online', back); globalThis.addEventListener('offline', away);
      return () => {
        unsubscribe(); document.removeEventListener('visibilitychange', seen); globalThis.removeEventListener('online', back); globalThis.removeEventListener('offline', away);
        if (store === shellStore) { store = null; clearTimeout(timer); timer = 0; }
      };
    }

    return { EVERY, isOn, setOn, look, news, pending, dismiss, changedSince, start, planned: () => !!timer, subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } };
  });
})();

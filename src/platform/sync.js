// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Coordination between tabs of the same workspace: a BroadcastChannel carries change notifications
 * (datasets, charts, dashboards, notebooks, templates) so that other tabs reload their lists and drop
 * stale in-memory copies, and Web Locks serialise writes of the same dataset file. The same notification goes through
 * localStorage, whose `storage` event reaches the other tabs where the channel does not (P-638); a message that comes both ways is
 * heard once. All are optional: without them the app works as before: data/datasets looks at the stored version when the tab is taken up
 * again, and before each save, so that no tab writes over what another has saved without the person's choice (P-2337).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/sync', [], () => {
    const NAME = 'dataspatium-sync';
    const tabId = 'tab_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    const supported = typeof BroadcastChannel !== 'undefined';
    const listeners = new Set();
    let channel = null;
    let number = 0;
    /** The last messages heard, by tab and number. @type {string[]} */
    const heard = [];
    function hear(msg) {
      if (!msg || msg.tab === tabId) return;
      if (msg.n) {
        const key = msg.tab + ':' + msg.n;
        if (heard.includes(key)) return;
        heard.push(key);
        if (heard.length > 200) heard.splice(0, 100);
      }
      for (const fn of Array.from(listeners)) { try { fn(msg); } catch (err) { console.error(err); } }
    }
    let watching = false;

    function start() {
      if (!watching) {
        watching = true;
        globalThis.addEventListener('storage', (e) => { if (e.key === NAME && e.newValue) { try { hear(JSON.parse(e.newValue)); } catch (_err) { /* not ours */ } } });
      }
      if (channel || !supported) return channel;
      try {
        channel = new BroadcastChannel(NAME);
        channel.onmessage = (e) => hear(e.data);
      } catch (_err) { channel = null; }
      return channel;
    }

    /** Tell the other tabs about a change. Returns false when neither way is available. */
    function broadcast(kind, action, payload) {
      if (!channel) start();
      const msg = { tab: tabId, n: ++number, kind, action, payload: payload || {}, at: Date.now() };
      let told = false;
      if (channel) { try { channel.postMessage(msg); told = true; } catch (_err) { /* the other way */ } }
      // Written and taken away at once: the event carries it, and nothing of the workspace stays in localStorage.
      try { localStorage.setItem(NAME, JSON.stringify(msg)); localStorage.removeItem(NAME); told = true; } catch (_err) { /* no storage */ }
      return told;
    }

    /** Listen to changes from other tabs: fn({tab, kind, action, payload, at}). */
    function on(fn) { start(); listeners.add(fn); return () => listeners.delete(fn); }

    /** Run fn while holding a cross-tab lock (Web Locks); without the API fn runs directly. */
    async function withLock(name, fn) {
      const locks = navigator.locks;
      if (locks && typeof locks.request === 'function') return locks.request('dataspatium:' + name, fn);
      return fn();
    }

    return { start, broadcast, on, withLock, tabId, NAME, supported };
  });
})();

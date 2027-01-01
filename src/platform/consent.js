// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Internet access by consent. Every purpose that makes the app contact a server (API fetches, web addresses,
 * GitHub, components downloaded on demand, Python code, background maps, databases, Neo4j, STUN) has its own consent, asked
 * for the first time it is needed and remembered until changed under Hantera. The UI registers the asker; without
 * one (tests, tools) a request is allowed and logged, since nothing there happens without an explicit call.
 *
 * Where content chooses the host (F102 a, F103 a: Python code, plotly figures, also in received notebooks and recipes) the
 * answer is asked and remembered per host instead: the request says so with `perHost` (Python code always is), a yes for the
 * purpose never covers it, a refused purpose refuses it, and the hosts answered for good are listed per purpose (hosts()) and
 * can be removed (setHost(purpose, host, null)). Addresses the person types and the app's own map layers stay per purpose.
 *
 * A yes that is not remembered covers its own question, and in a map that is redrawn also the same host while that map is open
 * (B-314): the request names the open view (`openView`, the map's element), and the yes is kept with it in memory, never stored.
 * It also covers the same purpose and host for the rest of the errand it was given in, a sending, a sign-in or a fetch the person has
 * started (`during`, K41, J171), and ends with it; a no in an errand refuses the same purpose and host for the rest of it, unasked.
 * A source whose address came from a catalogue is asked per host, and names itself (`source`): in an errand its yes holds for its own
 * requests to that host and for no other content's (P-2170).
 *
 * Code that an AI has started is another matter than the person's own (`ai`, P-3206): its question says so and is asked per host, the
 * person's kept yes does not count for it but their no does, its answer is never kept, and without anybody who answers it is a no.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('platform/consent', ['platform/storage/idb'], (idb) => {
    const PURPOSES = ['api', 'url', 'github', 'components', 'python', 'basemaps', 'databases', 'neo4j', 'opencde', 'stun', 'ai', 'geocode'];
    /** Purposes whose every request is chosen by content, so always asked per host: Python code reaching the internet (F102 a). */
    const PER_HOST = new Set(['python']);
    const key = (purpose) => 'consent.' + purpose;
    const hostsKey = (purpose) => 'consent.hosts.' + purpose;
    /** @type {Map<string, 'granted'|'denied'|null>} */
    const cache = new Map();
    /** Per purpose, the hosts answered for good, loaded once: Map<host, 'granted'|'denied'>. */
    const hostCache = new Map();
    const listeners = new Set();
    /** @type {null|((purpose: string, info: any) => Promise<{allow: boolean, remember?: boolean}|null>)} */
    let asker = null;
    const notify = (purpose, value, host) => { for (const fn of Array.from(listeners)) { try { fn(purpose, value, host); } catch (err) { console.error('[consent] listener failed', err); } } };

    /**
     * A refusal. `reason` 'unattended' is a run nobody watches (a flow at start, `ask: false`) that met a consent not kept: its
     * text says how to allow it, since nobody refused anything.
     */
    class ConsentError extends Error {
      constructor(purpose, reason) {
        super(D.t(reason === 'unattended' ? 'consent.unattended' : 'consent.denied', { purpose: D.t('consent.purpose.' + purpose) }));
        this.name = 'ConsentError';
        this.purpose = purpose;
        this.reason = reason || 'denied';
      }
    }

    /** Developer switch: `localStorage dataspatium.consent = granted` allows everything (the test page sets it). */
    function override() { try { return localStorage.getItem('dataspatium.consent') === 'granted'; } catch (_e) { return false; } }

    /** 'granted', 'denied' or null (ask next time). */
    async function state(purpose) {
      if (override()) return 'granted';
      if (cache.has(purpose)) return cache.get(purpose);
      let v = null;
      try { v = await idb.getSetting(key(purpose), null); } catch (_e) { v = null; }
      cache.set(purpose, v === 'granted' || v === 'denied' ? v : null);
      return cache.get(purpose);
    }

    /**
     * The answer for a purpose as far as this page already knows it, without waiting: 'granted', 'denied' or null (not read yet,
     * or ask). For what must happen while a click still counts, such as opening a window; state() reads the kept answer.
     */
    function known(purpose) { return override() ? 'granted' : (cache.get(purpose) || null); }

    /** @param {string} purpose @param {'granted'|'denied'|null} value */
    async function set(purpose, value) {
      if (value !== 'granted') generation++;
      cache.set(purpose, value);
      if (value === null) await idb.deleteSetting(key(purpose)); else await idb.setSetting(key(purpose), value);
      notify(purpose, value);
    }

    async function all() {
      const out = {};
      for (const p of PURPOSES) out[p] = await state(p);
      return out;
    }

    /** Whether a request is asked per host: its purpose always is, or the content chose its host (`perHost`). */
    const perHost = (purpose, info) => PER_HOST.has(purpose) || !!(info && info.perHost);
    const hostName = (host) => String(host || '').trim().toLowerCase();

    /** The one-time yes of each open view (its element): the purposes and hosts, and the generation they were given in. @type {WeakMap<object, {at: number, hosts: Set<string>}>} */
    const views = new WeakMap();
    /** Grows when an answer is refused or forgotten: what the open views were allowed before that no longer counts. */
    let generation = 0;
    const viewKey = (purpose, info) => purpose + '\n' + hostName(info.host);
    /** Whether the open view that asks was allowed this purpose and host already. */
    function inView(purpose, info) { const v = info.openView && hostName(info.host) ? views.get(info.openView) : null; return !!v && v.at === generation && v.hosts.has(viewKey(purpose, info)); }
    function keepInView(purpose, info) {
      if (!info.openView || !hostName(info.host)) return;
      let v = views.get(info.openView);
      if (!v || v.at !== generation) { v = { at: generation, hosts: new Set() }; views.set(info.openView, v); }
      v.hosts.add(viewKey(purpose, info));
    }

    /** The errands under way, with the purposes and hosts allowed and refused in them; in memory only. @type {Set<{at: number, hosts: Set<string>, refused: Set<string>}>} */
    const errands = new Set();
    /**
     * An errand the person has started (a sending, a sign-in, a fetch): a yes that is not remembered holds for the same purpose and host
     * until it is over, so that its requests do not ask one by one, and so does a no. An errand begun within another takes over its yes
     * but not its no: a new press asks anew. The work begins at once, while the click still counts. Code from content (python,
     * `perHost` without a `source`) and runs nobody watches are not covered. @template T @param {() => T|Promise<T>} work @returns {Promise<T>}
     */
    async function during(work) {
      const errand = { at: generation, hosts: new Set(Array.from(errands).filter((e) => e.at === generation).flatMap((e) => Array.from(e.hosts))), refused: new Set() };
      errands.add(errand);
      try { return await work(); } finally { errands.delete(errand); }
    }
    /** What an errand keeps an answer by: the purpose and the host, and for a host that content chose also the source that asks; null when no errand covers it. */
    function errandKey(purpose, info) {
      if (!hostName(info.host)) return null;
      if (!perHost(purpose, info)) return viewKey(purpose, info);
      return PER_HOST.has(purpose) || !info.source ? null : viewKey(purpose, info) + '\n' + String(info.source);
    }
    const inErrand = (purpose, info) => { const id = errandKey(purpose, info); return !!id && Array.from(errands).some((e) => e.at === generation && e.hosts.has(id)); };
    /** Whether every errand under way has met a no for this purpose and host: with several, the one that has not may still ask. */
    const refusedInErrands = (purpose, info) => { const id = errandKey(purpose, info); return !!id && errands.size > 0 && Array.from(errands).every((e) => e.at === generation && e.refused.has(id)); };
    /** A refusal between two of an errand's requests ends what it was allowed; a new answer counts from there. @param {string} purpose @param {any} info @param {boolean} yes */
    function keepInErrands(purpose, info, yes) {
      const id = errandKey(purpose, info); if (!id) return;
      for (const e of errands) { if (e.at !== generation) { e.at = generation; e.hosts.clear(); e.refused.clear(); } (yes ? e.hosts : e.refused).add(id); (yes ? e.refused : e.hosts).delete(id); }
    }

    /** @returns {Promise<Map<string, 'granted'|'denied'>>} */
    async function hostMap(purpose) {
      if (hostCache.has(purpose)) return hostCache.get(purpose);
      let v = null;
      try { v = await idb.getSetting(hostsKey(purpose), null); } catch (_e) { v = null; }
      const map = new Map();
      if (v && typeof v === 'object') for (const h of Object.keys(v)) if (v[h] === 'granted' || v[h] === 'denied') map.set(h, v[h]);
      if (!hostCache.has(purpose)) hostCache.set(purpose, map);
      return hostCache.get(purpose);
    }

    /** The answer kept for one host under a purpose: 'granted', 'denied' or null (ask). */
    async function hostState(purpose, host) {
      if (override()) return 'granted';
      return (await hostMap(purpose)).get(hostName(host)) || null;
    }

    /** Keep (or with null forget) the answer for one host under a purpose. @param {string} purpose @param {string} host @param {'granted'|'denied'|null} value */
    async function setHost(purpose, host, value) {
      if (value !== 'granted') generation++;
      const map = await hostMap(purpose);
      const h = hostName(host);
      if (value === 'granted' || value === 'denied') map.set(h, value); else map.delete(h);
      const out = {};
      for (const [k, v] of map) out[k] = v;
      if (map.size) await idb.setSetting(hostsKey(purpose), out); else await idb.deleteSetting(hostsKey(purpose));
      notify(purpose, value, h);
    }

    /** The hosts answered for good under a purpose, sorted: [{host, state}]. */
    async function hosts(purpose) {
      return Array.from(await hostMap(purpose), ([host, value]) => ({ host, state: value })).sort((a, b) => a.host.localeCompare(b.host));
    }

    /** Per purpose, the end of the queue of questions: one question per purpose is open at a time. */
    const queues = new Map();
    /** The open question for a purpose and its detail (host and label): the same question asked again shares its answer. */
    const openQuestions = new Map();
    /** Per purpose, how many questions were queued, and through which of them a refusal reaches. */
    const queuedCount = new Map();
    const refusedThrough = new Map();

    /**
     * Ask about a purpose once its earlier questions are answered. `check()` reads the kept answer again first, so a remembered
     * answer settles the questions that waited for it, and `keep(value)` remembers one (for the purpose or for its hosts). A
     * one-time yes covers only its own question, so another host is asked again; a refusal of any kind (Deny, Escape, closing the
     * dialog) also refuses, unasked, the questions already waiting, since refusing fails closed and one no then ends a burst. A
     * question whose `wanted()` says no (its worker has ended) is refused without asking.
     * @param {string} purpose @param {any} info
     * @param {() => Promise<'granted'|'denied'|null>} check @param {(value: 'granted'|'denied') => Promise<void>} keep
     * @returns {Promise<boolean>} whether the question was allowed
     */
    function ask(purpose, info, check, keep) {
      const line = purpose + (info.ai ? ' ai' : ''); // an AI's code waits for its own questions, and its no is not the person's
      // A question about several hosts is the same question only for the same hosts, whatever its shortened text says.
      const id = line + '\n' + (info.perHost ? 'host' : '') + '\n' + (Array.isArray(info.hosts) ? info.hosts.join(' ') : info.host || '') + '\n' + (info.label || '');
      const same = openQuestions.get(id);
      if (same) return same;
      const seq = (queuedCount.get(line) || 0) + 1;
      queuedCount.set(line, seq);
      const answer = (queues.get(line) || Promise.resolve()).then(async () => {
        if (seq <= (refusedThrough.get(line) || 0)) return false;
        const v = await check();
        if (v === 'granted') return true;
        if (v === 'denied') return false;
        if (!asker) { D.log('consent', 'no asker registered; allowing', purpose, info.host || ''); return true; }
        if (typeof info.wanted === 'function' && !info.wanted()) return false;
        // The view that asks is the page's own matter: the question is told what it concerns, not the element with the whole map on it.
        const told = Object.assign({}, info); delete told.openView; delete told.source;
        const a = await asker(purpose, told);
        if (!a || !a.allow) {
          refusedThrough.set(line, queuedCount.get(line));
          if (a && a.remember) await keep('denied');
          return false;
        }
        if (a.remember !== false) await keep('granted');
        return true;
      });
      const settled = answer.then(() => {}, () => {});
      queues.set(line, settled);
      openQuestions.set(id, answer);
      settled.then(() => {
        if (openQuestions.get(id) === answer) openQuestions.delete(id);
        if (queues.get(line) === settled) queues.delete(line);
      });
      return answer;
    }

    /**
     * The hosts among `list` that may be reached now under a purpose asked per host. The hosts answered for good settle
     * themselves; the others are asked about in one question that names them (`info.hosts`, `info.host` as shown), and its
     * answer, when remembered, is kept for each of them. A refused purpose allows none. With `ask: false` nothing is asked and
     * only the hosts kept for good count; without an asker every host is allowed and logged. Never rejects.
     * @param {string} purpose @param {string[]} list
     * @param {{host?: string, label?: string, wanted?: () => boolean, ask?: boolean}} [info] `host`: the hosts as the question shows them
     * @returns {Promise<Set<string>>}
     */
    async function allowHosts(purpose, list, info = {}) {
      const wantedHosts = Array.from(new Set(list.map(hostName).filter(Boolean)));
      const out = new Set();
      if (!wantedHosts.length) return out;
      if (override()) { for (const h of wantedHosts) out.add(h); return out; }
      if ((await state(purpose)) === 'denied') return out;
      const map = await hostMap(purpose);
      const open = wantedHosts.filter((h) => !map.has(h));
      let yes = false;
      if (open.length && info.ask !== false) {
        if (!asker) { D.log('consent', 'no asker registered; allowing', purpose, open.join(', ')); yes = true; }
        else {
          // Asked in the purpose's queue: what is still open is worked out again once the questions before it are answered.
          let asked = open;
          yes = await ask(purpose, Object.assign({}, info, { perHost: true, hosts: open, host: info.host || open.join(', ') }), async () => {
            if ((await state(purpose)) === 'denied') return 'denied';
            asked = open.filter((h) => !map.has(h));
            return asked.length ? null : 'granted';
          }, async (value) => { for (const h of asked) await setHost(purpose, h, value); });
          if ((await state(purpose)) === 'denied') return out;
        }
      }
      for (const h of wantedHosts) if (map.get(h) === 'granted' || (yes && !map.has(h))) out.add(h);
      return out;
    }

    /**
     * An AI's code wants to reach a host: asked about each time, whatever the person has kept but a no. Nothing is kept: who asks remembers
     * the yes for as long as the code runs. @param {string} purpose @param {any} info @returns {Promise<true>}
     */
    async function requireAi(purpose, info) {
      if (override()) return true;
      const one = Object.assign({}, info, { ai: true, perHost: true, host: hostName(info.host) }); const no = (/** @type {string} */ reason) => new ConsentError(purpose, reason);
      const refused = async () => (await state(purpose)) === 'denied' || (await hostState(purpose, one.host)) === 'denied';
      if (!one.host || await refused()) throw no('denied');
      if (info.ask === false) throw no('unattended');
      if (!asker || !(await ask(purpose, one, async () => (await refused() ? 'denied' : null), async () => {})) || (typeof one.wanted === 'function' && !one.wanted())) throw no('denied');
      return true;
    }

    /**
     * Make sure a purpose is allowed; asks through the registered asker, one question per purpose at a time. Rejects with
     * ConsentError when the user has said no (now or earlier), or when the question is no longer wanted. With `ask: false`
     * (the marker a flow at start carries down to every fetch it makes) nothing is asked: only a consent already kept for good
     * lets it through, and otherwise it rejects with reason 'unattended'. A request asked per host (`perHost`, or a purpose such
     * as python) is settled by its host's answer instead, and a request without a host is then refused.
     * @param {string} purpose
     * @param {{host?: string, label?: string, size?: number, wanted?: () => boolean, ask?: boolean, perHost?: boolean, source?: string, openView?: object, ai?: boolean}} [info] shown
     *   in the question; `ai`: for code that an AI has started (requireAi); `wanted` is asked right before the question is shown; `openView` is the open map's element, where a one-time yes
     *   holds for the same host until it is closed, or another object that stands for what is open (the steering through the bridge,
     *   api/remote): the yes is found only by the requests that name the same object
     */
    async function require(purpose, info = {}) {
      if (info.ai) return requireAi(purpose, info);
      if (perHost(purpose, info)) {
        if (override()) return true;
        if (!hostName(info.host)) throw new ConsentError(purpose, 'denied');
        if ((await state(purpose)) === 'denied') throw new ConsentError(purpose, 'denied');
        const h = await hostState(purpose, info.host);
        if (h === 'granted') return true;
        if (h === 'denied') throw new ConsentError(purpose, 'denied');
        if (info.ask === false) throw new ConsentError(purpose, 'unattended');
        if (!asker) { D.log('consent', 'no asker registered; allowing', purpose, info.host || ''); return true; }
        const one = Object.assign({}, info, { perHost: true, host: hostName(info.host) });
        const covered = () => inView(purpose, one) || inErrand(purpose, one);
        if (covered()) return true;
        if (refusedInErrands(purpose, one)) throw new ConsentError(purpose, 'denied');
        const ok = await ask(purpose, one, async () => ((await state(purpose)) === 'denied' ? 'denied' : (await hostState(purpose, one.host)) || (covered() ? 'granted' : null)), (value) => setHost(purpose, one.host, value));
        if (!ok) {
          if (typeof one.wanted !== 'function' || one.wanted()) keepInErrands(purpose, one, false);
          throw new ConsentError(purpose, 'denied');
        }
        keepInView(purpose, one); keepInErrands(purpose, one, true);
        return true;
      }
      const v = await state(purpose);
      if (v === 'granted') return true;
      if (v === 'denied') throw new ConsentError(purpose, 'denied');
      if (info.ask === false) throw new ConsentError(purpose, 'unattended');
      if (!asker) { D.log('consent', 'no asker registered; allowing', purpose, info.host || ''); return true; }
      const covered = () => inView(purpose, info) || inErrand(purpose, info);
      if (covered()) return true;
      if (refusedInErrands(purpose, info)) throw new ConsentError(purpose, 'denied');
      if (!(await ask(purpose, info, async () => (await state(purpose)) || (covered() ? 'granted' : null), (value) => set(purpose, value)))) {
        // A question that was no longer wanted was never answered.
        if (typeof info.wanted !== 'function' || info.wanted()) keepInErrands(purpose, info, false);
        throw new ConsentError(purpose, 'denied');
      }
      keepInView(purpose, info); keepInErrands(purpose, info, true);
      return true;
    }

    /** The UI's question (a dialog); returns {allow, remember}. */
    function setAsker(fn) { asker = fn; }
    function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    const hostOf = (url) => { try { return new URL(url).host; } catch (_e) { return String(url || ''); } };

    /** Whether a host, with or without a port, is this very computer: only the loopback's own names and addresses, nothing on the local network. @param {any} host */
    const isOwn = (host) => /^(localhost|\[::1\]|127(\.\d{1,3}){3})(:\d{1,5})?$/.test(hostName(host));

    return { PURPOSES, PER_HOST, isOwn, state, known, set, all, require, during, allowHosts, hostState, setHost, hosts, setAsker, subscribe, hostOf, override, ConsentError };
  });
})();

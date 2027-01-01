// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Whose Python and R a piece of code runs in (P-3206, B-470): the person's own, or a session of its own for what an AI has started, by any way
 * in (the assistant, the bridge and the command line, a flow, a step of a recipe). What an AI's code leaves behind, its variables, a changed
 * helper, never meets the person's code. The app's own jobs for an AI, such as a change of a model, are the app's code and run as before.
 *
 * There is one such session at a time, in Python or in R. It starts with the AI's first code and is kept while the errand lasts: the assistant's
 * run or the flow (task), and for a program outside, which tells no end, until it has rested for REST. The person's Stop ends it at once,
 * with the code that runs in it. Code that cannot have it is told why, and never runs in the person's session instead.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ai-engines', [], () => {
    /** How long the session of a program outside is kept without being used, in ms. */ const limits = { rest: 5 * 60000 };
    /** What its bridge is called when an answer is held back for what it has read (data/ai-policy). */ const AI = 'ai';
    const MODULES = /** @type {Record<string, string>} */ ({ python: 'data/python-bridge', r: 'data/r-bridge' });
    const moduleOf = (/** @type {string} */ language) => D.ensure(['engines'], () => D.require(MODULES[language]));
    /** @type {{language: string, bridge: any}|null} */ let mine = null;
    /** The errands under way, and whether somebody outside them uses the session too. */ let tasks = 0; let outside = false;
    /** Whether the session goes as soon as nothing runs in it. */ let stale = false;
    let timer = /** @type {any} */ (0); let follows = false; const listeners = new Set();
    const tell = () => { const state = mine ? mine.bridge.state : 'idle'; for (const fn of Array.from(listeners)) { try { fn(mine ? mine.language : null, state); } catch (err) { console.error('[ai-engines]', err); } } };
    /** @param {(language: string|null, state: string) => void} fn hears of the AI's session and its state; null and idle when there is none */
    function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    const working = () => !!mine && ['starting', 'busy'].includes(mine.bridge.state);
    function rest() { clearTimeout(timer); if (mine && stale && !working()) { void end(); return; } if (mine && !tasks && !working()) timer = setTimeout(() => void end(), limits.rest); }
    /** Ends the AI's session, with what runs in it. */
    async function end() {
      clearTimeout(timer); const was = mine; mine = null; outside = false; stale = false; if (!was) return;
      tell(); await was.bridge.close();
    }
    /** What the session has read is closed to an AI by now: the next code gets a new one. */
    function renew() { stale = !!mine; rest(); }
    /**
     * The Python or R for code: the person's own, or the AI's when an AI has started it.
     * @param {string} language python or r @param {boolean} ai @returns {Promise<any>} a bridge (data/python-bridge, data/r-bridge)
     */
    async function of(language, ai) {
      const module = await moduleOf(language); if (!ai) return module.bridge;
      if (!follows && D.has('data/ai-log')) { follows = true; D.require('data/ai-log').onStop(() => void end()); }
      while (mine && mine.language !== language) { if (working()) throw new Error(D.t('code.ai.other', { language: mine.language === 'r' ? 'R' : 'Python' })); await end(); }
      if (!mine) {
        const own = mine = { language, bridge: new (module.PythonBridge || module.RBridge)() };
        Object.defineProperty(own.bridge, 'called', { value: AI }); own.bridge.on((/** @type {string} */ type) => { if (type === 'state' && mine === own) { tell(); rest(); } });
      }
      if (!tasks) outside = true;
      rest(); return mine.bridge;
    }
    /** An errand of an AI's begins; the function given ends it, and with the last one the session, unless somebody outside uses it. @returns {() => Promise<void>} */
    function task() {
      tasks++; let over = false;
      return async () => { if (over) return; over = true; tasks--; if (tasks) return; if (outside || working()) rest(); else await end(); };
    }
    return { AI, of, task, end, renew, on, limits, session: () => mine };
  });
})();

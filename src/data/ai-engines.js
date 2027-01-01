// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Whose Python and R a piece of code runs in (P-3206, B-470): the person's own, or a session of its own for what an AI has started, by any way
 * in (the assistant, the bridge and the command line, a flow, a step of a recipe). What an AI's code leaves behind, its variables, a changed
 * helper, never meets the person's code. The app's own jobs for an AI, such as a change of a model, are the app's code and run as before.
 *
 * There is one such session at a time, in Python or in R, and it is one AI's (`who`: the way in and its connection, data/commands): another gets a
 * new one, where nothing of the first is, and is told to wait while the first one's errand goes on. It starts with the AI's first code and is kept while the errand lasts: the assistant's
 * run or the flow (task), and for a program outside, which tells no end, until it has rested for REST. The person's Stop ends it at once,
 * with the code that runs in it. Code that cannot have it is told why, and never runs in the person's session instead: the other language's
 * code is not done, or there is no memory for it beside the person's own Python or R (data/model-size roomBeside). Where there is none the
 * person's goes first: the AI's ends when theirs starts.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/ai-engines', ['data/datasets', 'data/model-size'], (datasets, sizes) => {
    /** How long the session of a program outside is kept without being used, in ms. */ const limits = { rest: 5 * 60000 };
    /** What its bridge is called when an answer is held back for what it has read (data/ai-policy). */ const AI = 'ai';
    const MODULES = /** @type {Record<string, string>} */ ({ python: 'data/python-bridge', r: 'data/r-bridge' });
    const moduleOf = (/** @type {string} */ language) => D.ensure(['engines'], () => D.require(MODULES[language]));
    /** @type {{language: string, who: string, bridge: any, model: number, outside: boolean}|null} `who`: whose it is; `model`: the bytes of the largest model that its code opens; `outside`: code came to it outside an errand too */ let mine = null;
    /** Whose errands are under way, one for each. @type {string[]} */ const tasks = []; const held = () => !!mine && tasks.includes(mine.who);
    /** Whether the session goes as soon as nothing runs in it. */ let stale = false;
    let timer = /** @type {any} */ (0); let follows = false; const listeners = new Set();
    const tell = () => { const state = mine ? mine.bridge.state : 'idle'; for (const fn of Array.from(listeners)) { try { fn(mine ? mine.language : null, state); } catch (err) { console.error('[ai-engines]', err); } } };
    /** @param {(language: string|null, state: string) => void} fn hears of the AI's session and its state; null and idle when there is none */
    function on(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    const working = () => !!mine && ['starting', 'busy'].includes(mine.bridge.state);
    function rest() { clearTimeout(timer); if (mine && stale && !working()) { void end(); return; } if (mine && !held() && !working()) timer = setTimeout(() => void end(), limits.rest); }
    /** Ends the AI's session, with what runs in it. */
    async function end() {
      clearTimeout(timer); const was = mine; mine = null; stale = false; if (!was) return;
      tell(); await was.bridge.close();
    }
    /** What the session has read is closed to an AI by now: the next code gets a new one. */
    function renew() { stale = !!mine; rest(); }
    const bridgesOf = () => [['R', D.require(MODULES.r).bridge], ['Python', D.require(MODULES.python).bridge]];
    /** The person's Stop ends it, and so does their own Python or R that starts where there is no memory for both. */
    function follow() {
      if (follows) return; follows = true; if (D.has('data/ai-log')) D.require('data/ai-log').onStop(() => void end());
      for (const [, b] of bridgesOf()) b.on((/** @type {string} */ type, /** @type {any} */ x) => { if (type === 'state' && x.state === 'starting' && mine && !sizes.roomBeside(mine.model)) void end(); });
    }
    /** A model's dataset is this many times its IFC file (data/model-size). */ const FILE = 2.55;
    /** A Python whose questions about the internet say that the code is an AI's (platform/consent); R reaches none. */
    const engine = () => Object.assign(new (D.require('engines/python').PythonEngine)(), { forAi: true });
    /** The bytes of the largest model that Python code may open: of those it names, else of all there are; 0 for code without models. @param {any} bridge @param {string} code */
    async function modelIn(bridge, code) {
      if (!/ifc/i.test(code)) return 0; const list = (await datasets.list()).filter((/** @type {any} */ d) => d.kind === 'model'); const ids = bridge.resolveIds(bridge.referencedNames(code), list);
      return Math.max(0, ...list.filter((/** @type {any} */ d) => !ids.length || ids.includes(d.id)).map((/** @type {any} */ d) => (Number(d.byteSize) || 0) / FILE));
    }
    /** Code that there is no memory for beside the person's own Python or R is refused, with what frees it. @param {string} language @param {{code?: string, bytes?: number}} what @returns {Promise<number>} the bytes of its model */
    async function fits(language, what) {
      const model = language === 'python' ? Math.max(what.bytes || 0, await modelIn(D.require(MODULES.python).bridge, what.code || '')) : 0;
      const own = bridgesOf().filter(([, b]) => b.engine).map(([name]) => name);
      if (own.length && !sizes.roomBeside(model)) throw new Error(D.t('code.ai.memory', { engines: D.require('ui/i18n').listOf(own) }));
      return model;
    }
    /**
     * The Python or R for code: the person's own, or the AI's when an AI has started it.
     * @param {string} language python or r @param {boolean} ai @param {{code?: string, bytes?: number, who?: string}} [what] the code, the bytes of the model it is given, and which AI's it is @returns {Promise<any>} a bridge (data/python-bridge, data/r-bridge)
     */
    async function of(language, ai, what = {}) {
      const module = await moduleOf(language); if (!ai) return module.bridge;
      follow(); const model = await fits(language, what);
      const who = what.who || '';
      while (mine && (mine.language !== language || mine.who !== who)) { if (mine.who !== who && (held() || working())) throw new Error(D.t('code.ai.taken')); if (working()) throw new Error(D.t('code.ai.other', { language: mine.language === 'r' ? 'R' : 'Python' })); await end(); }
      if (!mine) {
        const own = mine = { language, who, model, outside: false, bridge: module.PythonBridge ? new module.PythonBridge({ createEngine: engine }) : new module.RBridge() };
        Object.defineProperty(own.bridge, 'called', { value: AI }); own.bridge.on((/** @type {string} */ type) => { if (type === 'state' && mine === own) { tell(); rest(); } });
      }
      if (!held()) mine.outside = true;
      mine.model = Math.max(mine.model, model); rest(); return mine.bridge;
    }
    /** An errand of an AI's begins; the function given ends it, and with its last one its session, unless code came to that outside them too. @param {string} [who] @returns {() => Promise<void>} */
    function task(who = '') {
      tasks.push(who); let over = false;
      return async () => { if (over) return; over = true; tasks.splice(tasks.indexOf(who), 1); if (!mine || mine.who !== who || held()) return; if (mine.outside || working()) rest(); else await end(); };
    }
    return { AI, of, task, end, renew, on, limits, session: () => mine };
  });
})();

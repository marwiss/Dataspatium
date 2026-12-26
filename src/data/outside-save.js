// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a command from outside did is saved before it is answered (P-3074): a program that is told "done" may close the browser at once,
 * and a dataset is otherwise written a second and a half after its last change. A large model's file takes longer than a program should
 * wait: then the answer says `saving`, and so does each later command's until it is written. What the browser would not save, or waits
 * for the person's choice between two saves, is told in `save_error`. The page's own work needs none of this: it asks before it is left.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/outside-save', ['data/datasets', 'ui/i18n', 'data/ai-policy'], (datasets, i18n, policy) => {
    /** How long an answer waits for the save, in milliseconds. */
    const WAIT = 5000;
    /** The save an earlier answer did not wait for. @type {Promise<void>|null} */
    let going = null;

    /** Writes what waits, and remembers that it does until it is done. */
    function begin() {
      const mine = datasets.flushSaves().catch((/** @type {any} */ err) => { D.log('commands', 'not saved', err); }).then(() => { if (going === mine) going = null; });
      going = mine;
      return mine;
    }
    /** What could not be saved, in words; '' when nothing. One that no AI outside this computer may read (data/ai-policy) is not named. */
    async function refusal() {
      const all = datasets.refusals(); if (!all.length) return '';
      const hidden = await policy.view().then((v) => (/** @type {string} */ id) => !!v && !!v.dataset(id), (/** @type {any} */ err) => { D.log('commands', 'the AI rules', err); return () => true; });
      return Array.from(new Set(all.map((/** @type {any} */ x) => (hidden(x.id) ? i18n.t('commands.save.hidden') : i18n.t(x.clash ? 'commands.save.clash' : 'commands.save.refused', { name: x.name, error: x.error }))))).join(' ');
    }
    /**
     * An answer that is ready to go out. @template {{ok: boolean, result?: any, error?: any}} T @param {T} out what the command gave
     * @param {{writes?: boolean, wait?: number, signal?: AbortSignal|null}} [options] writes: it may have changed something, also when it failed on the way
     * @returns {Promise<T>}
     */
    async function after(out, options = {}) {
      if (options.writes && (going || datasets.hasPendingSaves() || datasets.writing())) {
        const done = begin(); let timer = 0;
        const late = new Promise((r) => { timer = /** @type {any} */ (setTimeout(r, options.wait === undefined ? WAIT : options.wait)); if (options.signal) options.signal.addEventListener('abort', r, { once: true }); });
        await Promise.race([done, late]); clearTimeout(timer);
      }
      const say = going ? { saving: true } : {}; const error = await refusal(); if (error) Object.assign(say, { save_error: error });
      if (!Object.keys(say).length) return out;
      if (!out.ok) return error ? Object.assign({}, out, { error: `${out.error || ''} ${error}`.trim() }) : out;
      const r = out.result; return r && typeof r === 'object' && !Array.isArray(r) ? Object.assign({}, out, { result: Object.assign({}, r, say) }) : out;
    }
    return { WAIT, after };
  });
})();

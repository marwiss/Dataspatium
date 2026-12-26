// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Python for a command that only reads (P-3023): when it does not run, the person is asked in the app's own dialog whether it may start,
 * whoever wanted the read, and it starts after a yes. Nobody is asked by a run that nobody watches: that one starts it only with what is
 * there and the consents kept. What the person runs themselves starts it as their own press does. A no is a no, and the answer says how
 * it is started (start_python).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/python-ask', [], () => {
    const running = () => { if (!D.groups.loaded('engines')) return false; const { bridge } = D.require('data/python-bridge'); return !!bridge && (bridge.state === 'ready' || bridge.state === 'busy'); };
    /** The question that stands: reads at the same time share it. @type {Promise<boolean>|null} */ let asking = null;
    /**
     * @param {any} ctx the command's ({approve, trusted, unattended, signal}) @param {string} [what] what it is for, in words
     * @returns {Promise<boolean>} whether Python runs now
     */
    async function ready(ctx, what = '') {
      if (running()) return true;
      const c = ctx || {}; const { bridge } = await D.ensure(['engines'], () => D.require('data/python-bridge'));
      if (c.unattended) { await bridge.start({ ask: false }); return true; }
      if (!c.trusted && bridge.state !== 'starting') {
        if (!c.approve) return false;
        const mine = asking = asking || Promise.resolve(c.approve({ name: 'start_python', description: '' }, { reason: what || null })).then((yes) => yes === true);
        try { if (!(await mine)) return false; } finally { if (asking === mine) asking = null; }
        if (c.signal && c.signal.aborted) return false;
      }
      await bridge.start(); return true;
    }
    /** The same for a command that cannot do without it: an error that says how it is started. @param {any} ctx @param {string} [what] */
    async function need(ctx, what) { if (!(await ready(ctx, what))) throw Object.assign(new Error(D.t('commands.err.python.read')), { refused: !!(ctx && ctx.approve) }); }
    return { running, ready, need };
  });
})();

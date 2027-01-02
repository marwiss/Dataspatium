// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The commands for a delivery plan that is ticked off (P-3336, data/delivery-marks): its deliveries with what each is, and one marked as
 * received or missing. Approving is the person's (B-402), so no command does it or takes it away. The posts are in data/command-register.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/commands-deliveries', ['data/datasets'], (datasets) => {
    const t = (/** @type {string} */ k, /** @type {any} */ p) => D.t(k, p);
    const STATES = /** @type {Record<string, string>} */ ({ godkand: 'approved', mottagen: 'received', saknas: 'missing', '': 'open' }); const MARK = /** @type {Record<string, string>} */ ({ received: 'mottagen', missing: 'saknas' });
    /** @param {{define: (what: any) => any, dataset: (ref: string) => Promise<any>}} own */
    function add({ define, dataset }) {
      const marks = () => D.ensure(['recipes'], () => D.require('data/delivery-marks'));
      const told = (/** @type {any} */ x) => ({ number: x.nr, delivery: x.leverans, due: x.datum || null, state: STATES[x.state], received: x.marks.mottagen || null, approved: x.marks.godkand || null, missing: x.marks.saknas || null });
      async function found(/** @type {any} */ a) {
        const d = await dataset(a.dataset); const mod = await marks(); const one = (await mod.read(d.id)).find((/** @type {any} */ x) => x.nr === a.number); if (!one) throw new Error(t('commands.err.missing', { what: t('delivery.col'), ref: String(a.number) }));
        if (one.marks.godkand) throw new Error(t('delivery.err.approved', { name: one.leverans || String(one.nr) })); if (a.day && !mod.isDay(a.day)) throw new Error(t('delivery.err.day')); return { d, mod, one };
      }
      define({ name: 'list_deliveries', async run(/** @type {any} */ a) { const d = await dataset(a.dataset); return { dataset: d.name, deliveries: (await (await marks()).read(d.id)).map(told) }; } });
      define({
        name: 'change_delivery',
        async before(/** @type {any} */ a) { await found(a); },
        async run(/** @type {any} */ a, /** @type {any} */ ctx = {}) {
          const { d, mod, one } = await found(a); const options = { ai: !!ctx.ai }; const day = a.day || D.require('data/control-due').today();
          if (a.state === 'open') { for (const m of ['mottagen', 'saknas']) if (one.marks[m]) await mod.mark(d.id, one, m, '', options); } else await mod.mark(d.id, one, MARK[a.state], day, options);
          return Object.assign({ dataset: d.name }, told((await mod.read(d.id)).find((/** @type {any} */ x) => x.rowid === one.rowid)));
        },
      });
    }
    return { add };
  });
})();

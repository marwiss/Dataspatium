// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The step `climate_choice` (P-2911): which resource of the climate database a model's materials are counted with, as the command
 * change_climate_data sets them. The choices are kept with the model beside its content (analysis/climate-kept), where undoing another
 * step leaves them as they are; this step is in the history, and its inverse is the same step with what each material had before.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/climate-ops', ['data/operations'], (ops) => {
    const OP = 'climate_choice';
    const kept = () => D.ensure(['analysera'], () => D.require('analysis/climate-kept'));
    const picksOf = (/** @type {any} */ p) => { const v = typeof p.picks === 'string' ? JSON.parse(p.picks) : p.picks; if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(D.t('commands.err.climate.resources')); return /** @type {Record<string, string|null>} */ (v); };
    ops.define({
      // `beside`: the rows are not touched, so that it runs for a model whose rows are worked out from its layers too.
      id: OP, group: 'rows', manualPreview: true, internal: true, beside: true,
      params: [{ name: 'picks', type: 'lines', required: true }, { name: 'basis', type: 'text' }],
      async inverse(ctx, p) {
        const now = await (await kept()).choices(ctx.datasetId, p.basis || '');
        return { op: OP, params: { picks: JSON.stringify(Object.fromEntries(Object.keys(picksOf(p)).map((k) => [k, typeof now[k] === 'string' ? now[k] : null]))), basis: p.basis || '' } };
      },
      async apply(ctx, p) { await (await kept()).choose(ctx.datasetId, picksOf(p), p.basis || ''); return {}; },
      toSQL: () => ['-- ' + D.t('op.' + OP)],
      toR: () => '# ' + D.t('op.' + OP),
    });
    return { OP };
  });
})();

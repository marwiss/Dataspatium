// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The step `climate_choice` (P-2911): which resource of the climate database a model's materials are counted with, as the command
 * change_climate_data sets them. The choices are kept with the model beside its content (analysis/climate-kept), where undoing another
 * step leaves them as they are; this step is in the history, and its inverse is the same step with what each material had before.
 * `climate_data` is the same for the rest the person says for the climate tools: what an element counts as (`settled`), an EPD's A1–A3 of a
 * material (`epd`), its other modules and service life (`life`), the service life of a kind of element (`lives`) and figures for the whole
 * building by module (`building`). null takes away what is kept. The energy of the whole life is not among them: it may be a household's own.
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
    const DATA = 'climate_data'; const PARTS = ['settled', 'epd', 'life', 'lives', 'building'];
    const dataOf = (/** @type {any} */ p) => { const v = typeof p.changes === 'string' ? JSON.parse(p.changes) : p.changes; const has = (/** @type {any} */ x) => !!x && typeof x === 'object' && !Array.isArray(x); if (!has(v) || !Object.entries(v).every(([k, x]) => PARTS.includes(k) && has(x))) throw new Error(D.t('commands.err.climate.life.empty')); return /** @type {Record<string, Record<string, any>>} */ (v); };
    const tools = () => D.ensure(['analysera'], () => ({ kept: D.require('analysis/climate-kept'), life: D.require('analysis/climate-life'), service: D.require('analysis/service-life') }));
    ops.define({
      id: 'climate_data', group: 'rows', manualPreview: true, internal: true, beside: true,
      params: [{ name: 'changes', type: 'lines', required: true }, { name: 'basis', type: 'text' }],
      async inverse(ctx, p) {
        const id = ctx.datasetId; const asked = dataOf(p); const { kept, life, service } = await tools(); const was = await kept.of(id); const back = /** @type {Record<string, Record<string, any>>} */ ({});
        for (const [part, picks] of Object.entries(asked)) {
          const now = part === 'lives' ? await service.choice(id) : part === 'building' ? (await life.choice(id, p.basis || '')).own : was[/** @type {'epd'} */ (part)];
          back[part] = Object.fromEntries(Object.keys(picks).map((k) => {
            if (part === 'lives') return [k, now.lives[k] ? { life: now.lives[k], source: (now.sources || {})[k] || '' } : null];
            if (part === 'building') { const rows = now.filter((/** @type {any} */ o) => o.module === k); return [k, rows.length ? rows : null]; }
            return [k, now[k] === undefined ? null : now[k]];
          }));
        }
        return { op: DATA, params: { changes: JSON.stringify(back), basis: p.basis || '' } };
      },
      async apply(ctx, p) {
        const id = ctx.datasetId; const asked = dataOf(p); const { kept, life, service } = await tools();
        if (asked.settled) await kept.settle(id, asked.settled);
        for (const part of /** @type {Array<'epd'|'life'>} */ (['epd', 'life'])) for (const [k, v] of Object.entries(asked[part] || {})) await kept.set(id, part, k, v && part === 'life' ? life.cleanEntry(v) : v);
        if (asked.lives) {
          const c = await service.choice(id); const lives = Object.assign({}, c.lives); const sources = Object.assign({}, c.sources);
          for (const [k, v] of Object.entries(asked.lives)) { const y = v ? service.lifeOf(v.life) : null; if (y) { lives[k] = y; sources[k] = String(v.source || ''); } else { delete lives[k]; delete sources[k]; } }
          await service.keep(id, Object.assign({}, c, { lives, sources }));
        }
        if (asked.building) { const own = (await life.choice(id, p.basis || '')).own.filter((/** @type {any} */ o) => !(o.module in asked.building)); await life.keep(id, { own: own.concat(...Object.entries(asked.building).map(([module, rows]) => (rows || []).map((/** @type {any} */ o) => Object.assign({}, o, { module })))) }, p.basis || ''); }
        return {};
      },
      toSQL: () => ['-- ' + D.t('op.' + DATA)],
      toR: () => '# ' + D.t('op.' + DATA),
    });
    return { OP, DATA };
  });
})();

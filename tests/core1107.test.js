// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of core 1.107.0 (catalogue 1.92.0): what a building uses each year as a step (set_performance_history), and in words. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  test('core 1.107.0: what a building uses each year, checked and in words', async (assert) => {
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['ai'], () => resolve(null))).catch(reject); });
    const w = D.require('ai/write-tools'); const cs = w.create('core1107'); const { t } = D.require('ui/i18n');
    const step = (/** @type {any} */ args) => w.call(cs, 'set_performance_history', Object.assign({ name: 'Förbrukning' }, args));
    const heat = { kind: 'Heat', unit: 'kWh', origin: 'MEASURED', values: [{ year: 2025, value: 41200 }, { year: 2026, value: null }] };
    const out = step({ ids: [12], identification: null, description: null, life_cycle_phase: 'OPERATION', consumption: [heat, { kind: 'Water', unit: 'm3', origin: null, values: [{ year: 2026, value: 310 }] }], source: { name: 'Avläsning', identification: null, location: 'https://example.org/m/17', description: null } });
    assert.ok(out.ok, out.error || '');
    assert.deepEqual(cs.ops[0], { tool: 'set_performance_history', name: 'Förbrukning', ids: [12], life_cycle_phase: 'OPERATION', consumption: [heat, { kind: 'Water', unit: 'm3', values: [{ year: 2026, value: 310 }] }], source: { name: 'Avläsning', location: 'https://example.org/m/17' } });
    const said = w.describe(cs.ops[0]);
    const monthly = (/** @type {any[]} */ ...values) => step({ consumption: [{ kind: 'Heat', unit: 'kWh', values }] });
    assert.ok(monthly({ month: '2026-03', year: null, value: 12 }, { month: '2026-04', value: null }).ok); assert.deepEqual(cs.ops[cs.ops.length - 1].consumption[0].values, [{ month: '2026-03', value: 12 }, { month: '2026-04', value: null }]); assert.ok(w.describe(cs.ops[cs.ops.length - 1]).includes('2026-03: 12 kWh') && w.describe(cs.ops[cs.ops.length - 1]).includes(t('ai.change.consumed.off', { year: '2026-04' })));
    for (const [values, words] of /** @type {[any[], string][]} */ ([[[{ month: '2026-13', value: 1 }], 'month is a year and a month'], [[{ month: '2026-01', value: 1 }, { month: '2026-01', value: 2 }], 'each once'], [[{ month: '2026-01', value: 1 }, { year: 2026, value: 2 }], 'both years and months'], [[{ month: '2026-01', year: 2026, value: 1 }], 'not both'], [[{ value: 1 }], 'year is a year'], [[{ month: '2026-01' }], 'never left out']])) { const out = monthly(...values); assert.ok(!out.ok && JSON.stringify(out).includes(words), JSON.stringify(out)); }
    for (const part of ['Förbrukning', t('ai.change.consumed.heat'), t('ai.change.consumed.off', { year: 2026 }), '310 m³', t('ai.change.set_performance_history.source', { source: 'Avläsning' })]) assert.ok(said.includes(part), `${part}: ${said}`);
    for (const [args, words] of /** @type {[any, string][]} */ ([[{}, 'nothing to change'], [{ consumption: [{ kind: 'Gas', unit: 'm3', values: [{ year: 2026, value: 1 }] }] }, 'kind must be one of'], [{ consumption: [{ kind: 'constructor', unit: 'm3', values: [] }] }, 'kind must be one of'],
      [{ consumption: [Object.assign({}, heat, { unit: 'm3' })] }, 'unit must be kWh or GJ'], [{ consumption: [heat, heat] }, 'is there twice'], [{ consumption: [{ kind: 'Heat', unit: 'kWh', values: [{ year: 2026, value: -1 }] }] }, 'at least 0'],
      [{ source: { location: 'pärmen' } }, 'must be an address'], [{ source: { description: 'x' } }, 'source needs a name']])) {
      const error = String(step(args).error); assert.ok(error.includes(words), `${words}: ${error}`);
    }
    assert.equal(cs.ops.length, 2, 'nothing refused was added');
    return 'ok';
  }, 60000);
})();

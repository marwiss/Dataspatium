// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of core 1.180.0 (catalogue 1.146.0): the air flow measured at air terminals as a step (set_measured_air_flow), and in words. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  test('core 1.180.0: what was measured at air terminals, checked and in words', async (assert) => {
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['ai'], () => resolve(null))).catch(reject); });
    const w = D.require('ai/write-tools'); const cs = w.create('core1180'); const { t } = D.require('ui/i18n');
    const step = (/** @type {any} */ args) => w.call(cs, 'set_measured_air_flow', Object.assign({ unit: 'l/s' }, args));
    const day = '2027-01-02T10:30:00'; const source = { name: 'Injustering', identification: null, location: null, description: null };
    const out = step({ readings: [{ id: 12, time: day, value: 12.5 }, { id: 13, time: day, value: 0 }, { id: 12, time: '2026-01-02T10:30:00', value: null }], source, life_cycle_phase: 'OPERATION' });
    assert.ok(out.ok, out.error || '');
    assert.deepEqual(cs.ops[0], { tool: 'set_measured_air_flow', readings: [{ id: 12, time: day, value: 12.5 }, { id: 13, time: day, value: 0 }, { id: 12, time: '2026-01-02T10:30:00', value: null }], unit: 'l/s', source: { name: 'Injustering' }, life_cycle_phase: 'OPERATION' });
    const said = w.describe(cs.ops[0]);
    // The person who approves sees how many terminals, values and removals there are; a measured nought is a value.
    for (const part of [t('ai.change.set_measured_air_flow', { n: 2 }), '2027-01-02 10:30', 'l/s', '2026-01-02 10:30', t('ai.change.set_performance_history.source', { source: 'Injustering' })]) assert.ok(said.includes(part), `${part}: ${said}`);
    assert.ok(said.includes(t('ai.change.set_measured_air_flow.values', { n: 2, values: '' }).trim()), said); assert.ok(said.includes(t('ai.change.set_measured_air_flow.off', { n: 1, values: '' }).trim()), said);
    const guid = '1Kb0aVn4X7yOeWq2PzLmRt'; const [named] = w.withGuids(cs.ops, (/** @type {number} */ id) => (id === 12 ? guid : null));
    assert.deepEqual(named.readings.map((/** @type {any} */ r) => r.id), [guid, 13, guid], 'a proposal names the terminals by GlobalId');
    for (const [args, words] of /** @type {[any, string][]} */ ([[{}, 'readings lists 1 to'], [{ readings: [{ id: 12, time: day }] }, 'never left out'], [{ readings: [{ id: 12, time: day, value: -1 }] }, 'at least 0'],
      [{ readings: [{ id: 12, time: day, value: '12' }] }, 'at least 0'], [{ readings: [{ id: 12, time: '2027-02-30T10:30:00', value: 1 }] }, 'local time without a zone'], [{ readings: [{ id: 12, time: day + 'Z', value: 1 }] }, 'local time without a zone'],
      [{ readings: [{ id: 12, time: day, value: 1 }, { id: 12, time: day, value: 2 }] }, 'has two values'], [{ readings: [{ id: 12, time: day, value: 1 }], unit: 'm3/s' }, 'unit must be'], [{ readings: [{ id: 12, time: day, value: 1 }], source: { description: 'x' } }, 'source needs a name'],
      [{ readings: Array.from({ length: 2001 }, (_x, i) => ({ id: i + 1, time: day, value: 1 })) }, 'readings lists 1 to']])) {
      const error = String(step(args).error); assert.ok(error.includes(words), `${words}: ${error}`);
    }
    assert.equal(cs.ops.length, 1, 'nothing refused was added');
    return 'ok';
  }, 60000);
})();

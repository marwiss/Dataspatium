// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the status that the phases give (P-3337): data/phase-status, and Ge status in the panel Faser. Python is stubbed. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const g = (/** @type {string} */ c) => '1' + c.repeat(21); const [A, B, C, E, F, H] = 'abcefh'.split('').map(g);
  const phase = (/** @type {string} */ id, /** @type {string} */ type, /** @type {string[]} */ elements) => ({ id, name: id, predefined_type: type, schedule: 'S', start: null, finish: null, elements });
  const facts = () => ({ schedules: [{ id: 'S', name: 'Ombyggnad' }], phases: [phase('Rivning', 'DEMOLITION', [A, B, C, F]), phase('Nybyggnad', 'CONSTRUCTION', [E, F, H]), phase('Underhall', 'MAINTENANCE', [A])], elements: { [A]: { status: null }, [B]: { status: 'DEMOLISH' }, [C]: { status: 'EXISTING' }, [E]: { status: 'UNSET' }, [F]: { status: null } } });

  test('phase status: what is taken down is DEMOLISH and what is built NEW, and what the phases do not say is not guessed (P-3337)', async (assert) => {
    await D.ensure(['ai']); const phaseStatus = D.require('data/phase-status'); assert.deepEqual(['DEMOLITION', 'DISMANTLE', 'REMOVAL', 'DISPOSAL', 'CONSTRUCTION', 'INSTALLATION', 'RENOVATION', 'MOVE', 'NOTDEFINED', ''].map(phaseStatus.gives), ['DEMOLISH', 'DEMOLISH', 'DEMOLISH', 'DEMOLISH', 'NEW', 'NEW', '', '', '', '']);
    const all = phaseStatus.of(facts()); assert.deepEqual(Array.from(all), [['Rivning', { status: 'DEMOLISH', give: [A], other: [C], both: [F] }], ['Nybyggnad', { status: 'NEW', give: [E, H], other: [], both: [F] }]], 'one that says EXISTING is left, and one in both phases');
    const some = phaseStatus.of(facts(), { statused: new Set([A]), takes: (x) => x !== H }); assert.deepEqual([some.get('Rivning').give, some.get('Nybyggnad').give], [[], [E]], 'a step that waits, and a class without a Status'); assert.equal(phaseStatus.of(facts(), { phases: ['Nybyggnad'] }).get('Nybyggnad').both.length, 0, 'only the phases that count');
    return 'ok';
  });

  test('phase status: Ge status in Faser puts the steps in Ändringar, for the elements without a status (P-3337)', async (assert) => {
    await D.ensure(['ai']); const ifcOps = D.require('data/ifc-ops'); const writeTools = D.require('ai/write-tools'); const real = ifcOps.phasesOf; ifcOps.phasesOf = async () => facts(); const cs = writeTools.create('phases');
    const panel = D.require('ui/bearbeta/phases-panel').create({ datasetId: 'phases', picked: () => [], add: (/** @type {string} */ name, /** @type {any} */ args) => writeTools.call(cs, name, args), pending: () => cs.ops, classes: async () => new Map([A, B, C, E, F, H].map((x, i) => [x, { id: i + 1, takes: x !== H }])) });
    document.body.append(panel.el); const $ = (/** @type {string} */ sel) => /** @type {any} */ (panel.el.querySelector(sel));
    try {
      for (let i = 0; i < 200 && panel.state.loading; i++) await new Promise((r) => setTimeout(r, 20));
      const row = (/** @type {string} */ id) => $(`[data-model-phase="${id}"]`); const word = t('model.edit.props.status.DEMOLISH'); assert.deepEqual(['lacks', 'other', 'both'].map((k) => row('Rivning').querySelector(`[data-model-phase-${k}]`).textContent), [t('model.phases.status.lacks', { n: 1 }), t('model.phases.status.other', { n: 1, status: word }), t('model.phases.status.both', { n: 1 })]);
      assert.ok(row('Nybyggnad').querySelector('[data-model-phase-status]') && !row('Underhall').querySelector('[data-model-phase-status], [data-model-phase-lacks]'), 'upkeep gives no status');
      row('Rivning').querySelector('[data-model-phase-status] button').click(); assert.deepEqual(cs.ops.map((/** @type {any} */ o) => [o.tool, o.ids, o.status]), [['set_status', [A], 'DEMOLISH']]); assert.equal($('[data-model-phases-note]').textContent, t('model.phases.status.given', { n: 1, status: word }));
      assert.ok(!row('Rivning').querySelector('[data-model-phase-status]'), 'nothing more to give while the step waits'); assert.equal(panel.giveStatus('Rivning'), false);
      cs.ops.length = 0; panel.sync(); assert.ok(row('Rivning').querySelector('[data-model-phase-status]'), 'the step taken back, and the button is there again');
    } finally { ifcOps.phasesOf = real; panel.destroy(); }
    return 'ok';
  }, 30000);
})();

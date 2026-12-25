// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of core 1.106.0 (catalogue 1.91.0), what a building's logbook needs: a task that comes back, how long a document is valid, an event on a system, and the core's words about them. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => new Promise((resolve, reject) => { Promise.resolve(D.ensure(['ai'], () => resolve(null))).catch(reject); });

  test('core 1.106.0: a task that comes back, checked and in words', async (assert) => {
    await ready(); const w = D.require('ai/write-tools'); const cs = w.create('core1106'); const { t } = D.require('ui/i18n');
    const step = (/** @type {any} */ recurrence) => w.call(cs, 'set_task_time', { task: 'Besiktning', recurrence }); const last = () => cs.ops[cs.ops.length - 1];
    assert.ok(step({ type: 'YEARLY_BY_DAY_OF_MONTH', interval: 3, months: [5], days: [15], occurrences: null }).ok);
    assert.deepEqual(last(), { tool: 'set_task_time', task: 'Besiktning', recurrence: { type: 'YEARLY_BY_DAY_OF_MONTH', interval: 3, months: [5], days: [15] } });
    const month = new Intl.DateTimeFormat(D.require('ui/i18n').locale(), { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 4, 1)));
    assert.ok(w.describe(last()).includes(t('ai.change.task.again.year', { n: 3, days: '15', months: month })), w.describe(last()));
    assert.ok(step({ type: 'MONTHLY_BY_DAY_OF_MONTH', days: [20, 1, 1], occurrences: 6 }).ok);
    assert.deepEqual(last().recurrence, { type: 'MONTHLY_BY_DAY_OF_MONTH', occurrences: 6, days: [1, 20] });
    assert.ok(w.describe(last()).includes(t('ai.change.task.again.month', { n: 1, days: '1, 20' }) + t('ai.change.task.again.times', { n: 6 })), w.describe(last()));
    for (const [r, words] of /** @type {[any, string[]][]} */ ([[{ type: 'WEEKLY', interval: 2, weekdays: [1, 4] }, ['2', D.require('data/upkeep').everyText({ type: 'WEEKLY', interval: 1, weekdays: [4] }).split(' ').pop()]], [{ type: 'DAILY', interval: 10 }, ['10']], [{ type: 'MONTHLY_BY_POSITION', weekdays: [5], position: -1 }, [t('logbook.upkeep.place.last')]], [{ type: 'MONTHLY_BY_POSITION', weekdays: [5], position: -2 }, ['2']]])) {
      assert.ok(step(r).ok, JSON.stringify(r)); assert.deepEqual(last().recurrence, r); const said = w.describe(last()); assert.ok(words.every((x) => said.includes(x)) && !/ai\.change|undefined/.test(said), said);
    }
    assert.ok(step({ type: null, interval: null, months: null, days: null, occurrences: null }).ok); assert.deepEqual(last().recurrence, {}); assert.ok(w.describe(last()).includes(t('ai.change.task.again.none')));
    const n = cs.ops.length;
    for (const [r, words] of /** @type {[any, string][]} */ ([[{ type: 'HOURLY', days: [1] }, 'recurrence.type must be'], [{ type: 'WEEKLY', days: [1], weekdays: [1] }, 'recurrence.days goes with YEARLY_BY_DAY_OF_MONTH and MONTHLY_BY_DAY_OF_MONTH, not with WEEKLY'], [{ type: 'WEEKLY' }, 'recurrence.weekdays lists'], [{ type: 'WEEKLY', weekdays: [8] }, 'recurrence.weekdays lists'], [{ type: 'DAILY', weekdays: [1] }, 'weekdays goes with'],
      [{ type: 'MONTHLY_BY_POSITION', weekdays: [1] }, 'recurrence.position is which'], [{ type: 'MONTHLY_BY_POSITION', weekdays: [1, 2], position: 1 }, 'is one weekday'], [{ type: 'MONTHLY_BY_POSITION', weekdays: [1], position: 6 }, 'recurrence.position is which'], [{ type: 'YEARLY_BY_DAY_OF_MONTH', months: [2, 5], days: [30] }, 'month 2 has no day 30'], [{ type: 'YEARLY_BY_DAY_OF_MONTH', days: [1] }, 'recurrence.months lists'],
      [{ type: 'MONTHLY_BY_DAY_OF_MONTH', months: [1], days: [1] }, 'months goes with'], [{ type: 'MONTHLY_BY_DAY_OF_MONTH', days: [1], interval: 0 }, 'recurrence.interval is'], [{ every: 2 }, 'recurrence is {']])) {
      const said = step(r).error || ''; assert.ok(said.includes(words), `${words}: ${said}`);
    }
    assert.equal(cs.ops.length, n, 'nothing refused was added');
    assert.ok(w.call(cs, 'set_task_time', { task: 'Besiktning', recurrence: { type: 'YEARLY_BY_DAY_OF_MONTH', months: [2], days: [29] } }).ok, 'a leap day is a day');
    return 'ok';
  }, 60000);

  test('core 1.106.0: how long a document is valid and what it is for, and an event on a system', async (assert) => {
    await ready(); const w = D.require('ai/write-tools'); const cs = w.create('core1106b'); const { t } = D.require('ui/i18n');
    assert.ok(w.call(cs, 'set_document', { ids: [12], name: 'Intyg', identification: 'BES-1', valid_from: '2026-05-18', valid_until: '2029-05-18', purpose: 'Besiktning' }).ok);
    assert.deepEqual([cs.ops[0].valid_from, cs.ops[0].valid_until, cs.ops[0].purpose], ['2026-05-18', '2029-05-18', 'Besiktning']);
    const said = w.describe(cs.ops[0]); for (const k of ['valid_from', 'valid_until', 'purpose']) assert.ok(said.includes(t('ai.change.set_document.' + k, { value: cs.ops[0][k] })), `${k}: ${said}`);
    assert.ok(w.call(cs, 'set_document', { ids: [12], identification: 'BES-1', valid_until: '' }).ok); assert.equal(cs.ops[1].valid_until, '', 'an empty text takes the day off');
    assert.ok(String(w.call(cs, 'set_document', { ids: [12], name: 'Intyg', purpose: 'X' }).error).includes('identification is required'));
    assert.ok(String(w.call(cs, 'set_document', { ids: [12], identification: 'BES-1', valid_from: '2026-05-18', valid_until: '2025-01-01' }).error).includes('is before valid_from'));
    assert.ok(w.call(cs, 'create_group', { ids: [12], ifc_class: 'IfcSystem', name: 'LB01', predefined_type: null, parent: null }).ok, 'a system'); const ref = cs.ops[2].ref || 'new-1';
    const out = w.call(cs, 'assign_phase', { ids: [ref], phase: 'Besiktigad' }); assert.ok(out.ok, out.error || '');
    return 'ok';
  }, 60000);

  test('core 1.106.0: the core\'s words about the logbook, in the person\'s language', async (assert) => {
    await ready(); const words = D.require('ai/core-words'); const { t } = D.require('ui/i18n');
    assert.equal(words.noteOf("the schedule 'Loggbok' is the logbook and is not chosen for a step that names no schedule; name it in schedule when it is meant"), t('core.note.plan.logbook', { name: 'Loggbok' }));
    const lost = words.noteOf("the task 'Bytt fönster' (2O2Fr$t4X7Zf8NOew3FLOH) of the schedule 'Loggbok', which holds what was done, loses 2 of what it was done to; the status DEMOLISH keeps a part that is gone in the file");
    assert.equal(lost, t('core.note.task.lost', { name: 'Bytt fönster', guid: '2O2Fr$t4X7Zf8NOew3FLOH', schedule: 'Loggbok', n: '2' }));
    assert.equal(words.noteOf('the time comes back on day 31 of the month, which not every month has'), t('core.note.task.again.day', { day: '31' }));
    return 'ok';
  }, 60000);
})();

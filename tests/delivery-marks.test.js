// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a delivery plan that is ticked off (P-3336): the marks and their days (data/delivery-marks), the commands
 * (data/commands-deliveries), that no step for an AI approves or takes an approval away, and the card in Kontrollera. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets');
  const until = async (/** @type {() => any} */ fn, /** @type {string} */ label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 30000) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 40)); } return v; };
  /** A plan of three deliveries and an empty row. */
  async function plan(/** @type {string} */ name) {
    await D.ensure(['recipes', 'issues', 'flows']); const columns = D.require('data/delivery-plan').tableOf([]).columns; const at = (/** @type {Record<string, string>} */ x) => columns.map((/** @type {any} */ c) => x[c.name] || null);
    return datasets.create({ name, columns, rows: [at({ leverans: 'A-modell', datum: '2027-03-01', format: 'IFC4' }), at({}), at({ leverans: 'Ritningar', format: 'PDF/A' }), at({ leverans: 'K-modell', datum: '2027-04-01', format: 'IFC4' })] });
  }
  const short = (/** @type {any[]} */ list) => list.map((x) => [x.leverans, x.state, x.day]);

  test('deliveries: each is received, approved or missing with its day, as steps that undo takes back (P-3336)', async (assert) => {
    const d = await plan('Leveranser avprickade'); const marks = D.require('data/delivery-marks'); const recipes = D.require('data/recipes');
    try {
      assert.equal(JSON.stringify(marks.NEEDED), JSON.stringify(D.require('data/delivery-plan').NEEDED), 'the same plan in both modules');
      let list = await marks.read(d.id); assert.deepEqual(short(list), [['A-modell', '', ''], ['Ritningar', '', ''], ['K-modell', '', '']], 'nothing said and nothing concluded; the empty row is no delivery'); const columns = (await datasets.columns(d.id)).length;
      const put = async (/** @type {number} */ i, /** @type {string} */ mark, /** @type {string} */ day) => { await marks.mark(d.id, list[i], mark, day); list = await marks.read(d.id); return short(list)[i]; };
      assert.deepEqual(await put(0, 'mottagen', '2027-03-02'), ['A-modell', 'mottagen', '2027-03-02']); assert.equal((await datasets.columns(d.id)).length, columns + 3, 'the three days are columns of the table');
      assert.deepEqual(await put(0, 'godkand', '2027-03-05'), ['A-modell', 'godkand', '2027-03-05']); assert.equal(list[0].marks.mottagen, '2027-03-02', 'the day it came stays');
      assert.deepEqual(await put(2, 'saknas', '2027-04-02'), ['K-modell', 'saknas', '2027-04-02']); assert.deepEqual(await put(2, 'mottagen', '2027-04-09'), ['K-modell', 'mottagen', '2027-04-09'], 'it came late'); assert.deepEqual(await put(2, 'saknas', '2027-04-10'), ['K-modell', 'saknas', '2027-04-10'], 'missing after all');
      assert.equal(list[2].marks.mottagen, ''); assert.deepEqual(await put(2, 'saknas', ''), ['K-modell', '', ''], 'taken away'); assert.deepEqual(short(list)[1], ['Ritningar', '', ''], 'the others are left alone');
      await assert.throws(() => marks.mark(d.id, list[1], 'mottagen', '2027-02-30'), /./); await assert.throws(() => marks.mark(d.id, list[1], 'klar', '2027-02-01'), /./);
      const undone = await recipes.undo(d.id); assert.ok(undone); assert.deepEqual(short(await marks.read(d.id))[2], ['K-modell', 'saknas', '2027-04-10'], 'undo');
      const other = await datasets.create({ name: 'Ingen plan', columns: [{ name: 'a', type: 'text' }], rows: [['1']] }); try { await assert.throws(() => marks.read(other.id), /leverans, datum, format/); } finally { await datasets.remove(other.id); }
    } finally { await datasets.remove(d.id); }
    return 'ok';
  }, 60000);

  test('deliveries: an AI marks received and missing, and no way of its approves a delivery or takes an approval away (P-3336)', async (assert) => {
    const d = await plan('Leveranser för AI'); const marks = D.require('data/delivery-marks'); const commands = D.require('data/commands'); const ai = { ai: true, approve: async () => true }; const person = t('commands.err.person');
    const change = (/** @type {any} */ a, /** @type {any} */ ctx = ai) => commands.run('change_delivery', Object.assign({ dataset: d.id, number: 1, state: 'received', day: '2027-03-02' }, a), ctx); const now = async () => short(await marks.read(d.id));
    try {
      const got = await change({}); assert.ok(got.ok, got.error); assert.deepEqual([got.result.state, got.result.received, got.result.approved], ['received', '2027-03-02', null]);
      const today = await change({ number: 3, state: 'missing', day: null }); assert.ok(today.ok && /^\d{4}-\d\d-\d\d$/.test(today.result.missing), today.error); const open = await change({ number: 3, state: 'open', day: null }); assert.equal(open.result.state, 'open');
      assert.ok(!(await change({ state: 'approved' })).ok, 'no such state'); assert.ok(!(await change({ number: 9 })).ok); assert.ok(!(await change({ day: '2027-13-01' })).ok);
      // The person approves the first; from then on it is the person's.
      await marks.mark(d.id, (await marks.read(d.id))[0], 'godkand', '2027-03-05'); const stood = JSON.stringify(await now());
      const listed = await commands.run('list_deliveries', { dataset: d.id }, ai); assert.deepEqual(listed.result.deliveries.map((/** @type {any} */ x) => [x.number, x.state, x.approved]), [[1, 'approved', '2027-03-05'], [2, 'open', null], [3, 'open', null]]);
      for (const state of ['received', 'missing', 'open']) { const no = await change({ state }); assert.ok(!no.ok && /A-modell/.test(no.error), no.error); }
      const step = (/** @type {string} */ operation, /** @type {any} */ params) => commands.run('apply_operation', { dataset: d.id, operation, params: JSON.stringify(params) }, ai);
      for (const [op, params] of /** @type {Array<[string, any]>} */ ([['edit_cell', { rowid: 3, column: 'godkand', value: '2027-03-06' }], ['edit_cell', { rowid: 1, column: 'godkand', value: '' }], ['edit_cell', { rowid: 1, column: 'leverans', value: 'B-modell' }], ['delete_rows', { where: 'rowid = 1' }], ['drop_columns', { columns: ['godkand'] }]])) { const no = await step(op, params); assert.ok(!no.ok && no.error === person, `${op}: ${JSON.stringify(no)}`); assert.equal(JSON.stringify(await now()), stood, op); }
      const undo = await commands.run('undo', { dataset: d.id }, ai); assert.ok(!undo.ok && undo.error === person, JSON.stringify(undo)); assert.equal(JSON.stringify(await now()), stood, 'the approval is not undone for an AI');
      const fine = await step('edit_cell', { rowid: 3, column: 'format', value: 'PDF/A-3' }); assert.ok(fine.ok, 'the rest of the plan is as open as before: ' + fine.error); const back = await commands.run('undo', { dataset: d.id }, ai); assert.ok(back.ok, back.error);
      await assert.throws(() => marks.mark(d.id, { rowid: 3, leverans: 'Ritningar' }, 'godkand', '2027-03-06', { ai: true }), /./); assert.equal(JSON.stringify(await now()), stood);
    } finally { await datasets.remove(d.id); }
    return 'ok';
  }, 60000);

  test('deliveries: the card in Kontrollera marks them with a press and takes the mark away with another (P-3336)', async (assert) => {
    await D.ensure(['kontrollera']); const d = await plan('Leveransplan Kvarnen'); const logged = /** @type {string[]} */ ([]);
    const card = D.require('ui/kinds/delivery-card').create({ ui: { button: D.require('ui/basic').button }, shell: { log: (/** @type {string} */ x) => logged.push(x) } }, d); document.body.append(card.el); const $ = (/** @type {string} */ sel) => /** @type {any} */ (card.el.querySelector(sel));
    try {
      const row = (/** @type {number} */ n) => $(`[data-delivery="${n}"]`); await until(() => row(3), 'the deliveries'); assert.equal(card.el.querySelectorAll('[data-delivery]').length, 3);
      const day = $('[data-delivery-day]'); assert.ok(/^\d{4}-\d\d-\d\d$/.test(day.value), 'today to begin with'); day.value = '2027-03-02'; day.dispatchEvent(new Event('change'));
      const press = async (/** @type {number} */ n, /** @type {string} */ mark, /** @type {string} */ state) => { row(n).querySelector(`[data-delivery-mark="${mark}"] button`).click(); await until(() => row(n).getAttribute('data-delivery-state') === state, `${n} ${state}`); };
      await press(1, 'mottagen', 'mottagen'); await press(1, 'godkand', 'godkand'); await press(3, 'saknas', 'saknas'); assert.ok(row(1).textContent.includes(t('delivery.mark.godkand')) && row(1).textContent.includes('2027-03-02'), row(1).textContent);
      assert.ok($('[data-delivery-counts]').textContent.includes(t('delivery.open') + ': 1'), $('[data-delivery-counts]').textContent); assert.equal(row(1).querySelector('[data-delivery-mark="godkand"] button').getAttribute('aria-pressed'), 'true');
      await press(1, 'godkand', 'mottagen'); await press(3, 'saknas', ''); assert.equal(logged.length, 0, logged.join());
      const input = $('[data-delivery-day]'); input.value = ''; input.dispatchEvent(new Event('change')); row(2).querySelector('[data-delivery-mark="mottagen"] button').click(); await until(() => $('.dm-error'), 'a day is asked for'); assert.equal(row(2).getAttribute('data-delivery-state'), '');
    } finally { card.el.remove(); await datasets.remove(d.id); }
    return 'ok';
  }, 60000);
})();

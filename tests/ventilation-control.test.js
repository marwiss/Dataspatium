// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The mandatory ventilation control (OVK, P-381): who needs one, how often and by when (BFS 2011:16 as worded by BFS 2025:6), and the
 * card in Kontrollera that keeps the answers with the model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ovk = D.require('data/ventilation-control');
  const t = D.t;

  test('ventilation control: who needs one, how often and with which certificate (2, 3 and 6 §§)', (assert) => {
    const of = (building, system) => { const r = ovk.judge({ building, system }); return r && [r.needed, r.years, r.certificate, r.why].filter(Boolean).join(' '); };
    assert.equal(of('small', 'S'), 'no small'); assert.equal(of('small', 'F'), 'no small');
    assert.equal(of('small', 'FX'), 'first N first'); assert.equal(of('small', 'FTX'), 'first N first', 'certificate N is enough for a small house whatever the system');
    assert.equal(of('care', 'S'), 'yes 3 N care', 'every third year whatever the system'); assert.equal(of('care', 'FTX'), 'yes 3 K care');
    assert.equal(of('other', 'FT'), 'yes 3 K fans'); assert.equal(of('other', 'FTX'), 'yes 3 K fans');
    for (const s of ['S', 'F', 'FX']) assert.equal(of('other', s), 'yes 6 N exhaust');
    for (const b of ['farm', 'industry', 'defence']) assert.equal(of(b, ''), 'no ' + b, 'exempt before the system is told');
    assert.equal(ovk.judge({ building: 'other', system: '' }), null, 'nothing is said before the system is chosen');
    assert.equal(ovk.judge({ building: '', system: 'S' }), null);
    return 'ok';
  });

  test('ventilation control: the next day is counted from the last, or from the day a late one was due', (assert) => {
    const next = (last, due, today = '2026-12-23') => { const r = ovk.judge({ building: 'other', system: 'FTX', last, due }, today); return [r.next, r.from, r.overdue].join(' '); };
    assert.equal(next('', ''), '  false', 'no day without a last control');
    assert.equal(next('2024-05-10', ''), '2027-05-10 last false');
    assert.equal(next('2024-05-10', '2024-11-01'), '2027-05-10 last false', 'made early: from the day it was made');
    assert.equal(next('2024-05-10', '2023-11-01'), '2026-11-01 due true', 'made late: from the day it was due');
    assert.equal(next('2023-12-23', ''), '2026-12-23 last false', 'the last day is still in time');
    assert.equal(next('2023-12-22', ''), '2026-12-22 last true');
    assert.equal(next('2024-02-29', ''), '2027-02-28 last false', 'never longer than the interval');
    assert.equal(next('2024-02-31', ''), '  false', 'a day that does not exist is no day');
    return 'ok';
  });

  test('ventilation control: the card answers as the person chooses, and the answers stay with the model', async (assert) => {
    const waitFor = async (fn, what) => { const end = Date.now() + 8000; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + what); await new Promise((r) => setTimeout(r, 20)); } };
    const datasets = D.require('data/datasets');
    const model = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Kontorshuset');
    const cards = D.require('ui/kinds/ventilation-card');
    const ctx = { shell: { log: (m) => { throw new Error(m); } } };
    let el = cards.card(ctx, model);
    try {
      document.body.appendChild(el);
      const field = (key) => /** @type {any} */ (el.querySelector(`[data-ovk-field="${key}"]`));
      const choose = (key, value) => { field(key).value = value; field(key).dispatchEvent(new Event('change')); };
      assert.ok(el.querySelector('[data-ovk-waiting]') && field('last').hidden && field('due').hidden, 'two questions first');
      await ovk.read(model.id);
      choose('building', 'other'); choose('system', 'F');
      assert.equal(el.querySelector('[data-ovk-answer]').getAttribute('data-ovk-years'), '6');
      assert.ok(!field('last').hidden && field('due').hidden, 'then the last control');
      choose('last', '2025-03-01');
      assert.equal(el.querySelector('[data-ovk-next]').getAttribute('data-ovk-next'), '2031-03-01');
      assert.ok(!field('due').hidden && el.textContent.includes(t('ovk.certificate.N')));
      await el.kept;
      const before = (await datasets.get(model.id)).updatedAt;
      assert.deepEqual(await ovk.read(model.id), { building: 'other', system: 'F', last: '2025-03-01', due: '' }, 'kept with the model');
      assert.equal((await datasets.get(model.id)).updatedAt, before, 'without counting as a change of it');
      el.remove(); el = cards.card(ctx, model); document.body.appendChild(el);
      await waitFor(() => el.querySelector('[data-ovk-next="2031-03-01"]'), 'read again by a new card');
      choose('building', 'small');
      assert.equal(el.querySelector('[data-ovk-answer]').getAttribute('data-ovk-answer'), 'no');
      assert.ok(field('last').hidden, 'no days where no control recurs');
      // Kept before the model goes: Firefox is slower to write than the test is to remove.
      await el.kept;
      assert.equal((await ovk.read(model.id)).building, 'small');
    } finally { el.remove(); await datasets.remove(model.id); }
    return 'ok';
  }, 30000);
})();

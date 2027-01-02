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

  test('ventilation control: today is the person\'s own day, as in the rest of the app', (assert) => {
    const due = D.require('data/control-due'); const real = due.today; const facts = { building: 'other', system: 'FTX', last: '1998-06-15' };
    try { due.today = () => '2001-06-15'; assert.equal(ovk.judge(facts).overdue, false, 'its last day'); due.today = () => '2001-06-16'; assert.equal(ovk.judge(facts).overdue, true); } finally { due.today = real; }
    return 'ok';
  });

  test('ventilation control: the day counted stands among the logbooks\' days in the top bar, once also when the logbook has an OVK, and only where the card is shown', async (assert) => {
    const due = D.require('data/log-due'); const country = D.require('data/country'); const shows = country.shows; const day = '2001-06-15';
    const model = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Kontorshuset'); const id = model.id;
    const keep = (last, building = 'other') => ovk.keep(id, { building, system: 'FTX', last, due: '' });
    try {
      const before = await due.pending(day); const now = async () => { const n = await due.pending(day); return [n.overdue - before.overdue, n.near - before.near, n.first === id ? n.part : '']; };
      await keep('1998-06-20'); assert.deepEqual(await now(), [0, 1, 'ovk'], 'five days left');
      await keep('1998-06-01'); assert.deepEqual(await now(), [1, 0, 'ovk'], 'past');
      await due.keep(id, 'upkeep-ovk', ['2001-06-10']); assert.deepEqual(await now(), [1, 0, 'ovk'], 'one control, one day: the earlier, here the card\'s');
      await due.keep(id, 'upkeep-ovk', ['2001-05-01', '2001-06-30']); assert.deepEqual(await now(), [1, 1, 'upkeep'], 'the logbook\'s are earlier, and its second system has its own');
      country.shows = (entry) => entry !== 'card:ventilation' && shows(entry); await due.keep(id, 'upkeep-ovk', []); assert.deepEqual(await now(), [0, 0, ''], 'no day of a card that is not shown'); country.shows = shows;
      await keep('1998-06-01', 'small'); assert.deepEqual(await now(), [0, 0, ''], 'a small house has no control that comes back');
      await keep('2000-06-01'); assert.deepEqual(await now(), [0, 0, ''], 'far off');
    } finally { country.shows = shows; await D.require('platform/storage/idb').deleteSetting(due.PREFIX + id); await D.require('data/datasets').remove(id); }
    return 'ok';
  }, 60000);

  test('ventilation control: a click on the day in the top bar opens the card in Kontrollera', async (assert) => {
    const model = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Kontorshuset'); const due = D.require('data/log-due');
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:100vw; height:100vh; z-index:9000; background:white;'; document.body.append(root);
    const wait = async (fn, label) => { for (let i = 0; i < 1000; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 30)); } throw new Error('timeout waiting for ' + label); };
    try {
      await ovk.keep(model.id, { building: 'other', system: 'FTX', last: '1980-01-01', due: '' }); // Earlier than any other day in this browser.
      const shell = await D.require('app').start(root); const row = /** @type {any} */ (await wait(() => { const x = root.querySelector('.dm-tb-logdue'); return x && !(/** @type {any} */ (x).hidden) ? x : null; }, 'the notice')); assert.ok(/1/.test(row.textContent), row.textContent); row.click();
      await wait(() => root.querySelector('[data-card="ventilation"] [data-ovk-next="1983-01-01"]'), 'the card with its day'); assert.deepEqual([shell.store.get().selectedId, shell.store.get().mode], [model.id, 'kontrollera']);
      // The card is in sight, in a narrow window too, where the inspector starts folded away.
      const card = /** @type {HTMLElement} */ (root.querySelector('[data-card="ventilation"]')); await wait(() => { const r = card.getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.left < innerWidth && r.top < innerHeight && card.checkVisibility({ visibilityProperty: true }); }, 'the card in sight');
      const side = /** @type {any} */ (root.querySelector('[data-right]')).getAttribute('data-right'); await new Promise((r) => setTimeout(r, 500)); assert.equal(side, matchMedia('(max-width: 1099px)').matches ? 'sheet' : 'open', 'the inspector comes forward'); assert.ok(/** @type {any} */ (root.querySelector('[data-right]')).getAttribute('data-right') === side, 'the inspector stays open: ' + side);
    } finally { for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close(); root.remove(); await D.require('platform/storage/idb').deleteSetting(due.PREFIX + model.id); await D.require('data/datasets').remove(model.id).catch(() => null); }
    return 'ok';
  }, 90000);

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

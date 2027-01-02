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

  test('ventilation control: a later day the municipality has decided goes before the day counted, until the next control is made (4 §)', (assert) => {
    const next = (last, later, today = '2026-12-31') => { const r = ovk.judge({ building: 'other', system: 'FTX', last, later }, today); return [r.next, r.from, r.overdue].join(' '); };
    assert.equal(next('2023-12-31', '2027-01-01'), '2027-01-01 later false', 'over the turn of the year');
    assert.equal(next('2023-12-31', '2027-01-01', '2027-01-01'), '2027-01-01 later false', 'its last day'); assert.equal(next('2023-12-31', '2027-01-01', '2027-01-02'), '2027-01-01 later true');
    assert.equal(next('2023-12-31', '2026-12-31'), '2026-12-31 last false', 'the day itself is no later day'); assert.equal(next('2026-11-30', '2027-01-01'), '2029-11-30 last false', 'the decision was about the one before');
    assert.equal(next('2023-02-28', '2026-02-29'), '2026-02-28 last true', 'a day that does not exist is no day'); assert.equal(next('', '2027-01-01'), '  false', 'nothing without a last control');
    return 'ok';
  });

  const G = (n) => '0Ovk' + String(n).padStart(18, '0');
  /** Two ventilation systems, one with a system in it and a heat recovery unit, beside one for water. */
  const SYSTEMS = [`#90001=IFCDISTRIBUTIONSYSTEM('${G(1)}',$,'LB02',$,$,$,.VENTILATION.);`, `#90002=IFCDISTRIBUTIONSYSTEM('${G(2)}',$,'LB02 tilluft',$,$,$,.VENTILATION.);`, `#90003=IFCDISTRIBUTIONSYSTEM('${G(3)}',$,'FF01',$,$,$,.EXHAUST.);`, `#90004=IFCDISTRIBUTIONSYSTEM('${G(4)}',$,'KV1',$,$,$,.DOMESTICCOLDWATER.);`,
    `#90005=IFCAIRTOAIRHEATRECOVERY('${G(5)}',$,'VVX',$,$,$,$,$,.ROTARYWHEEL.);`, `#90006=IFCRELASSIGNSTOGROUP('${G(6)}',$,$,$,(#90002),$,#90001);`, `#90007=IFCRELASSIGNSTOGROUP('${G(7)}',$,$,$,(#90005),$,#90002);`];
  const withSystems = (lines = SYSTEMS) => { const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }).replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => lines.join('\n') + '\nENDSEC;' + gap + 'END-ISO'); return D.require('io/import').run(new File([text], 'system.ifc'), { format: 'model' }, null, 'Kontorshuset'); };

  test('ventilation control: the systems that move air are told apart, one in another goes with it, and a round ends', (assert) => {
    const group = (id, kind, members, cls = 'IFCDISTRIBUTIONSYSTEM') => ({ id, guid: 'g' + id, cls, name: 'S' + id, kind, members });
    const of = (groups, wholes = /** @type {any[]} */ ([])) => ovk.systemsOf({ groups, wholes: new Map(wholes) }).map((x) => [x.name, x.parts.join()].join(' '));
    assert.deepEqual(of([group(10, 'VENTILATION', [1, 2, 11]), group(11, 'EXHAUST', [3]), group(2, 'AIRCONDITIONING', [4]), group(13, 'HEATING', [5]), group(14, '', [6], 'IFCSYSTEM')]), ['S10 1,4,3'], 'one with a system in it, and that one\'s parts');
    assert.deepEqual(of([group(10, 'VENTILATION', [1]), group(9, 'EXHAUST', [2])]), ['S9 2', 'S10 1'], 'two beside each other, by name as people count'); assert.deepEqual(of([group(10, 'VENTILATION', [1]), group(11, 'VENTILATION', [2], 'IFCDISTRIBUTIONCIRCUIT')], [[11, 10]]), ['S10 1,2'], 'a circuit that is part of a system');
    assert.deepEqual(of([group(10, 'VENTILATION', [11]), group(11, 'VENTILATION', [10, 1])]).length, 1, 'two in each other are one'); assert.deepEqual(of([]), []);
    return 'ok';
  });

  test('ventilation control: each system has its own answers and its own day, and what was said of the building before counts until then', async (assert) => {
    const model = await withSystems(); const cards = D.require('ui/kinds/ventilation-card'); const due = D.require('data/log-due'); const idb = D.require('platform/storage/idb'); const country = D.require('data/country'); const shows = country.shows; const ctx = { shell: { log: (m) => { throw new Error(m); } } }; let el = /** @type {any} */ (null);
    const days = async () => ((await idb.getSetting(due.PREFIX + model.id, null)) || { parts: {} }).parts.ovk || [];
    try {
      assert.deepEqual((await ovk.systems(model.id)).map((x) => [x.guid, x.name, x.parts.length]), [[G(3), 'FF01', 0], [G(1), 'LB02', 1]]);
      // As kept before a model could have several.
      await D.require('data/datasets').updateMeta(model.id, { ventilationControl: { building: 'other', system: 'FTX', last: '2025-12-31', due: '' } }, { quiet: true });
      el = cards.card(ctx, model); document.body.append(el); await el.ready; const row = (guid) => el.querySelector(`[data-ovk-system="${guid}"]`); const field = (guid, key) => row(guid).querySelector(`[data-ovk-field="${key}"]`);
      const choose = (guid, key, value) => { const x = field(guid, key); x.value = value; x.dispatchEvent(new Event('change')); }; const next = (guid) => (row(guid).querySelector('[data-ovk-next]') || { getAttribute: () => '' }).getAttribute('data-ovk-next');
      assert.equal(el.querySelectorAll('[data-ovk-system]').length, 2); assert.deepEqual([next(G(1)), next(G(3))], ['2028-12-31', '2028-12-31']); assert.deepEqual(await days(), ['2028-12-31', '2028-12-31']);
      assert.ok(row(G(1)).querySelector('[data-ovk-hint="1"]') && !row(G(3)).querySelector('[data-ovk-hint]'), 'the heat recovery unit is told of on its own system'); assert.equal(field(G(1), 'system').value, 'FTX', 'and chooses nothing that was not chosen');
      choose(G(3), 'system', 'F'); choose(G(3), 'last', '2024-02-29'); assert.deepEqual([next(G(1)), next(G(3))], ['2028-12-31', '2030-02-28']); choose(G(1), 'later', '2029-01-01'); assert.equal(next(G(1)), '2029-01-01'); assert.ok(row(G(1)).textContent.includes(t('ovk.next.later', { date: '2029-01-01' })));
      await el.kept; assert.deepEqual(await days(), ['2029-01-01', '2030-02-28'], 'a day for each in the top bar'); const kept = await ovk.read(model.id); assert.deepEqual([kept.system, kept.last, kept.systems[G(3)].system, kept.systems[G(1)].later], ['FTX', '2025-12-31', 'F', '2029-01-01'], 'the building\'s own answers stay');
      choose(G(3), 'system', ''); assert.ok(row(G(3)).querySelector('[data-ovk-waiting]'), 'one controlled with another is left without a choice'); await el.kept; assert.deepEqual(await days(), ['2029-01-01']);
      el.remove(); el = cards.card(ctx, model); document.body.append(el); await el.ready; assert.deepEqual([next(G(1)), field(G(3), 'system').value], ['2029-01-01', ''], 'read again'); assert.ok(el.querySelector('[data-ovk-examples]').textContent.includes(t('ovk.examples.other')));
      // The command says the same, of every system and of one by its name.
      country.shows = (/** @type {string} */ x) => x === 'card:ventilation' || shows(x); const ask = async (args = {}) => { const r = await D.require('data/commands').run('check.ventilation', Object.assign({ dataset: model.id }, args)); assert.ok(r.ok, r.error); return r.result; };
      const all = await ask(); assert.deepEqual(all.checks.map((c) => [c.id, c.status === 'unread']), [[G(3), true], [G(1), false]]); assert.ok(all.notes.some((x) => x.startsWith('LB02: ') && x.includes('2029-01-01')), all.notes.join(' | '));
      const one = await ask({ named: 'ff01', system: 'F', last: '2001-01-01', later: '2008-01-01' }); assert.deepEqual([one.checks.length, one.status], [1, 'findings']); assert.ok(one.notes.join(' ').includes('2008-01-01')); const none = await D.require('data/commands').run('check.ventilation', { dataset: model.id, named: 'LB99' }); assert.ok(!none.ok && /LB99/.test(none.error), none.error);
    } finally { country.shows = shows; if (el) el.remove(); await idb.deleteSetting(due.PREFIX + model.id); await D.require('data/datasets').remove(model.id); }
    return 'ok';
  }, 60000);

  test('ventilation control: the first one is suggested to the control plan of a model with ventilation, until the plan has it, and never where none is needed (P-3349)', async (assert) => {
    const waitFor = async (fn, what) => { const end = Date.now() + 30000; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + what); await new Promise((r) => setTimeout(r, 30)); } };
    const model = await withSystems(); const bare = await withSystems(["#90001=IFCDISTRIBUTIONSYSTEM('" + G(1) + "',$,'KV1',$,$,$,.DOMESTICCOLDWATER.);"]); const plan = D.require('data/control-plan'); const country = D.require('data/country'); const is = country.is;
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.append(root);
    try {
      country.is = (/** @type {string} */ x) => x === 'SE' || is(x);
      assert.deepEqual([await ovk.ventilated(model.id), await ovk.ventilated(bare.id)], [true, false]); assert.equal(await ovk.planPoint(bare.id, []), null, 'water is no ventilation');
      const point = await ovk.planPoint(model.id, []); assert.deepEqual([point.role, point.method, point.documentation, point.requirement], ['ventilation', 'inspection', 'protocol', t('ovk.plan.requirement')]);
      assert.equal(await ovk.planPoint(model.id, [{ kind: 'point', title: 'OVK i trapphuset' }]), null); assert.ok(await ovk.planPoint(model.id, [{ kind: 'notice', title: 'OVK-protokollet lämnas' }]), 'a notice is no control');
      await ovk.keep(model.id, { building: 'small', system: 'F' }); assert.equal(await ovk.planPoint(model.id, []), null, 'a small house with an exhaust fan needs none'); await ovk.keep(model.id, { building: 'small', system: 'FTX' }); assert.ok(await ovk.planPoint(model.id, []), 'with heat recovery the first one is needed'); await ovk.keep(model.id, {});
      const check = async () => (await D.require('data/commands').run('check.control_plan', { dataset: model.id })).result.notes; assert.ok((await check()).includes(t('ovk.plan.suggest', { title: point.title })), 'the command tells it too');
      const shell = await D.require('app').start(root); shell.store.set({ selectedId: model.id }); shell.activate('kontrollera'); await D.require('tests/open-check').open(root, 'control-plan');
      const row = await waitFor(() => root.querySelector('[data-card="control-plan"] [data-control-ovk]'), 'the suggestion'); assert.ok(row.textContent.includes(point.title) && !(await plan.list(model.id)).length, 'nothing is added by itself');
      /** @type {any} */ (row.querySelector('[data-control-ovk-add] button')).click(); const dlg = await waitFor(() => document.querySelector('dialog[open]'), 'the dialog'); const field = (key) => /** @type {any} */ (dlg.querySelector(`[data-control-field="${key}"]`));
      assert.deepEqual([field('title').value, field('role').value], [point.title, 'ventilation']); field('who').value = 'Luftkontroll AB'; /** @type {any} */ (Array.from(dlg.querySelectorAll('dm-button')).pop()).querySelector('button').click();
      await waitFor(() => root.querySelector('[data-card="control-plan"] [data-control-point]') && !root.querySelector('[data-control-ovk]'), 'the point in the plan and no suggestion').catch(async (e) => { throw new Error(e.message + ' CARD ' + (root.querySelector('[data-card="control-plan"]') || {}).textContent + ' DIALOGS ' + Array.from(document.querySelectorAll('dialog[open]')).map((x) => x.textContent).join(' ## ') + ' LIST ' + JSON.stringify(await plan.list(model.id)).slice(0, 600) + ' SEL ' + shell.store.get().selectedId + ' ' + model.id); }); const made = (await plan.list(model.id))[0];
      assert.deepEqual([made.title, made.who, made.role, made.stage, made.status, made.properties], [point.title, 'Luftkontroll AB', 'ventilation', t('ovk.plan.stage'), 'open', [3]]); assert.ok(!(await check()).some((x) => x.includes(point.title)));
    } finally { country.is = is; for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close(); root.remove(); for (const x of [model, bare]) await D.require('data/datasets').remove(x.id).catch(() => null); }
    return 'ok';
  }, 90000);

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
      await due.keep(id, 'ovk', ['2001-06-01', '2001-06-20']); await due.keep(id, 'upkeep-ovk', ['2001-06-05']); assert.deepEqual(await now(), [1, 1, 'ovk'], 'two systems on the card and one of them in the logbook too'); await due.keep(id, 'upkeep-ovk', []);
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
      document.body.appendChild(el); await el.ready;
      const field = (key) => /** @type {any} */ (el.querySelector(`[data-ovk-field="${key}"]`));
      const choose = (key, value) => { field(key).value = value; field(key).dispatchEvent(new Event('change')); };
      assert.ok(el.querySelector('[data-ovk-waiting]') && field('last').hidden && field('due').hidden, 'two questions first');
      choose('building', 'other'); choose('system', 'F');
      assert.equal(el.querySelector('[data-ovk-answer]').getAttribute('data-ovk-years'), '6');
      assert.ok(!field('last').hidden && field('due').hidden, 'then the last control');
      choose('last', '2025-03-01');
      assert.equal(el.querySelector('[data-ovk-next]').getAttribute('data-ovk-next'), '2031-03-01');
      assert.ok(!field('due').hidden && el.textContent.includes(t('ovk.certificate.N')));
      await el.kept;
      const before = (await datasets.get(model.id)).updatedAt;
      assert.deepEqual(await ovk.read(model.id), { building: 'other', system: 'F', last: '2025-03-01', due: '', later: '', systems: {} }, 'kept with the model');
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

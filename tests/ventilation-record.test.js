// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A ventilation control entered in one step and read again (P-3351): the days counted from what the logbook has, over the turn of the year and for a leap day, a control made again after
 * defects that moves nothing, the steps the write tools take, the card that reads its days in the model, and the form in the card, in System and in the upkeep.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const load = () => D.ensure(['ai', 'analysera', 'import', 'share', 'kontrollera']); const ovk = () => D.require('data/ventilation-control');
  const g = (n) => '0Rec' + String(n).padStart(18, '0');
  const event = (id, name, day, more = {}) => Object.assign({ id, guid: 'e' + id, ident: '', name, about: '', kind: 'INSPECTION', day, from: '', due: '', done: true, plan: '', parent: '', status: 'COMPLETED', elements: [], documents: [], codes: [], actors: [], amounts: [], skills: [], approval: null }, more);
  const on = (...ids) => ({ elements: ids.map((id) => ({ id, guid: 'x' + id, cls: 'IfcDistributionSystem', name: '' })) });
  const READ = (more = {}) => Object.assign({ old: false, schema: 'IFC4', diary: { id: 1, guid: g(1), name: 'Loggbok' }, plans: {}, names: [], events: [], groups: [], wholes: new Map(), requests: [], orders: [], papers: [] }, more);
  const wait = async (fn, what) => { const end = Date.now() + 20000; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + what); await new Promise((r) => setTimeout(r, 20)); } };

  /** LB01 and FF01, with an OVK of LB01 in the diary, its certificate, and a new control after it. */
  const LINES = [`#90001=IFCDISTRIBUTIONSYSTEM('${g(1)}',$,'LB01',$,$,$,.VENTILATION.);`, `#90002=IFCDISTRIBUTIONSYSTEM('${g(2)}',$,'FF01',$,$,$,.EXHAUST.);`, `#90010=IFCWORKSCHEDULE('${g(10)}',$,'Loggbok',$,$,'LOGBOOK','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.ACTUAL.);`,
    `#90011=IFCTASK('${g(11)}',$,'OVK',$,'INSPECTION',$,$,'COMPLETED',$,.F.,$,#90012,.USERDEFINED.);`, "#90012=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2025-12-31T00:00:00',$,1.);", `#90013=IFCTASK('${g(13)}',$,'Ombesiktning efter OVK',$,'INSPECTION',$,$,'COMPLETED',$,.F.,$,#90014,.USERDEFINED.);`, "#90014=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2026-03-01T00:00:00',$,1.);",
    `#90015=IFCRELASSIGNSTOCONTROL('${g(15)}',$,$,$,(#90011,#90013),$,#90010);`, `#90016=IFCRELASSIGNSTOPROCESS('${g(16)}',$,$,$,(#90001),$,#90011,$);`, `#90017=IFCRELASSIGNSTOPROCESS('${g(17)}',$,$,$,(#90001),$,#90013,$);`,
    `#90018=IFCDOCUMENTINFORMATION('OVK 1','OVK-intyg',$,$,$,$,$,$,$,$,$,$,$,$,'2028-06-30',$,$);`, `#90019=IFCRELASSOCIATESDOCUMENT('${g(19)}',$,$,$,(#90011),#90018);`];
  const house = (lines = LINES) => { const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }).replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => lines.join('\n') + '\nENDSEC;' + gap + 'END-ISO'); return D.require('io/import').run(new File([text], 'ovk.ifc'), { format: 'model' }, null, 'Kvarnen'); };

  test('OVK record: the next day is counted from what the logbook has, one control from the one before, and from what was said on the card when that is later', async (assert) => {
    await load(); const next = (made, more = {}) => { const r = ovk().judge(Object.assign({ building: 'other', system: 'FTX', made: made.map((x) => (Array.isArray(x) ? { day: x[0], until: x[1] } : { day: x, until: '' })) }, more), '2026-12-31'); return [r.next, r.from, r.made, r.overdue].join(' '); };
    assert.equal(next(['2024-02-29']), '2027-02-28 last true false', 'a leap day'); assert.equal(next(['2023-12-30']), '2026-12-30 last true true', 'late the day after'); assert.equal(next(['2023-12-31']), '2026-12-31 last true false', 'and not on its last day');
    assert.equal(next(['2025-12-31', '2022-12-31']), '2028-12-31 last true false', 'in time, in whatever order'); assert.equal(next(['2022-06-01', '2025-09-01']), '2028-06-01 due true false', 'made too late: counted from the day it was due');
    assert.equal(next(['2022-06-01', '2025-09-01'], { later: '2025-10-01' }), '2028-09-01 last true false', 'but in time for the day the municipality gave it'); assert.equal(next(['2016-01-01', '2019-06-01', '2022-01-01'], { later: '2022-02-01' }), '2025-01-01 last true true', 'which is about one control');
    assert.equal(next(['2025-09-01'], { last: '2022-06-01' }), '2028-06-01 due true false', 'after one said on the card'); assert.equal(next(['2022-06-01'], { last: '2025-05-01' }), '2028-05-01 last false false', 'the one on the card is the later'); assert.equal(next(['2025-05-01'], { last: '2025-05-01', due: '2025-01-31' }), '2028-01-31 due true false', 'the same one');
    assert.equal(next([['2025-12-31', '2028-06-30']]), '2028-06-30 certificate true false', 'the certificate names an earlier day'); assert.equal(next([['2025-12-31', '2029-12-31']]), '2028-12-31 last true false', 'a later one does not count'); assert.equal(ovk().judge({ building: 'other', system: 'FTX', made: [{ day: '2025-12-31', until: '2029-12-31' }] }).until, '2029-12-31', 'but is told of');
    assert.equal(next([['2025-12-31', '2028-06-30']], { later: '2029-01-01' }), '2029-01-01 later true false'); assert.equal(ovk().judge({ building: 'small', system: 'FTX', made: [{ day: '2025-12-31', until: '' }] }).next, '', 'a small house has no control that comes back');
    return 'ok';
  });

  test('OVK record: a new control after defects, an order\'s work and other upkeep are no OVK, and one of the building is of every system', async (assert) => {
    await load(); const systems = [{ guid: 'a', parts: [5], groups: [10, 11] }, { guid: 'b', parts: [6], groups: [12] }]; const made = (events, more = {}) => Object.fromEntries(Array.from(ovk().madeOf(READ(Object.assign({ events }, more)), systems)).map(([k, v]) => [k, v.map((x) => x.day).join()]));
    assert.deepEqual(made([event(1, 'OVK', '2025-01-01', on(10)), event(2, 'Ventilationskontroll', '2025-02-01', on(6)), event(3, 'OVK', '2022-01-01', on(99)), event(4, 'OVK, delsystem', '2024-12-31', on(11))]), { a: '2025-01-01,2022-01-01,2024-12-31', b: '2025-02-01,2022-01-01' });
    for (const name of ['ovk.record.name.again'].map((k) => t(k)).concat('OVK, ny kontroll efter brister', 'OVK, new control after defects', 'OVK, erneute Kontrolle nach Mängeln', 'Ombesiktning OVK', 'Efterkontroll av OVK')) assert.deepEqual(made([event(1, name, '2025-01-01', on(10))]), { a: '', b: '' }, name);
    for (const kind of ['regular', 'first']) assert.ok(ovk().isOvk(t('ovk.record.name.' + kind)) && !ovk().isAgain(t('ovk.record.name.' + kind)), kind);
    assert.deepEqual(made([event(1, 'Städat inför OVK', '2025-01-01', Object.assign({ kind: 'MAINTENANCE' }, on(10)))]), { a: '', b: '' }); const plan = event(7, 'OVK', '', Object.assign({ done: false, plan: 'MAINTENANCE', repeat: {} }, on(10)));
    assert.deepEqual(made([plan, event(8, 'Gjord', '2025-03-01', Object.assign({ plan: 'MAINTENANCE', parent: 'e7', kind: 'MAINTENANCE' }, on(10))), event(9, 'OVK-brist rättad', '2025-04-01', Object.assign({ plan: 'MAINTENANCE' }, on(10)))], { orders: [{ tasks: [{ guid: 'e9' }] }] }), { a: '2025-03-01', b: '' });
    // The upkeep counts the one in the diary too, and no new control after it.
    const up = D.require('data/upkeep'); const repeat = { type: 'YEARLY_BY_DAY_OF_MONTH', interval: 3, months: [12], days: [31], occurrences: null }; const due = (...done) => { const r = up.rowsOf(READ({ events: [Object.assign(event(7, 'OVK', ''), { done: false, plan: 'MAINTENANCE', start: '2026-12-31', due: '2026-12-31', repeat }, on(10)), ...done] }), '2026-12-31')[0]; return [r.due, r.last].join(' '); };
    assert.equal(due(), '2026-12-31 '); assert.equal(due(event(8, 'OVK', '2026-10-01', on(10))), '2029-10-01 2026-10-01', 'entered in the diary alone'); assert.equal(due(event(8, 'OVK', '2026-10-01', on(12))), '2026-12-31 ', 'of another system'); assert.equal(due(event(8, 'OVK', '2023-12-31', on(10))), '2026-12-31 ', 'the one before the plan');
    assert.equal(due(event(8, 'OVK', '2026-10-01', Object.assign({ plan: 'MAINTENANCE', parent: 'e7' }, on(10))), event(9, t('ovk.record.name.again'), '2026-11-15', Object.assign({ plan: 'MAINTENANCE', parent: 'e7' }, on(10)))), '2029-10-01 2026-10-01');
    return 'ok';
  });

  test('OVK record: what is filled in becomes steps the write tools take, in the diary or under the upkeep, with a report for each remark and no word of an approval by the app', async (assert) => {
    await load(); const record = D.require('data/ventilation-record'); const w = D.require('ai/write-tools'); const through = (steps) => { const cs = w.create('x'); for (const s of steps) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); } return steps; };
    const v = (more = {}) => Object.assign({ kind: 'regular', day: '2026-12-31', result: 'remarks', until: '2029-12-31', remarks: ['Smutsigt filter', ' ', 'Lågt flöde i kök'], organisation: 'Luftkontroll AB' }, more); const at = { guid: g(5), name: 'LB01' }; const files = { protocol: { name: 'p.pdf', sum: 'ab'.repeat(32) }, certificate: { name: 'i.pdf', sum: 'cd'.repeat(32) } };
    const steps = through(record.stepsOf(READ(), [], v(), at, files)); assert.deepEqual(steps.map((s) => s.tool), ['create_task', 'set_task_time', 'set_entity_attributes', 'assign_phase', 'set_document', 'set_document', 'assign_actor', 'set_approval', 'create_action_request', 'create_action_request']);
    assert.deepEqual([steps[0].args.schedule, steps[0].args.name, steps[1].args.actual_finish, steps[3].args.ids], [g(1), t('ovk.record.name.regular') + ': LB01', '2026-12-31', [g(5)]]); assert.deepEqual(steps.filter((s) => s.tool === 'set_document').map((s) => [s.args.name, s.args.purpose, s.args.valid_until || '']), [['p.pdf', t('ovk.record.paper.protocol'), ''], ['i.pdf', t('ovk.record.paper.certificate'), '2029-12-31']]);
    assert.equal(steps[7].args.status, t('ovk.record.result.remarks')); const asked = steps.filter((s) => s.tool === 'create_action_request').map((s) => s.args); assert.deepEqual(asked.map((x) => [x.name, x.ids]), [['Smutsigt filter', [g(5)]], ['Lågt flöde i kök', [g(5)]]]); assert.notEqual(asked[0].identification, asked[1].identification);
    const row = { guid: g(7), name: 'OVK' }; assert.equal(through(record.stepsOf(READ(), [], v(), Object.assign({ row }, at)))[0].args.parent, g(7)); const first = through(record.stepsOf(READ({ diary: null }), [], v({ kind: 'first', result: '', remarks: [], organisation: '', until: '' }), { guid: g(5) })); assert.deepEqual(first.map((s) => s.tool), ['create_work_schedule', 'create_task', 'set_task_time', 'set_entity_attributes', 'assign_phase'], 'nothing that was not filled in');
    const alone = through(record.stepsOf(READ(), [], v({ remarks: [] }), at)).filter((s) => s.tool === 'set_document'); assert.deepEqual([alone.length, alone[0].args.valid_until], [1, '2029-12-31'], 'the certificate\'s day without its file');
    for (const [more, key] of /** @type {any[]} */ ([[{ day: '2026-02-29' }, 'logbook.event.err.day'], [{ until: '2029-02-29' }, 'logbook.event.err.day'], [{ until: '2026-12-31' }, 'ovk.record.err.until']])) { let said = ''; try { record.stepsOf(READ(), [], v(more), at); } catch (err) { said = /** @type {Error} */ (err).message; } assert.equal(said, t(key), JSON.stringify(more)); }
    return 'ok';
  });

  test('OVK record: the card reads the last and the next day in the model, hides its own, and the top bar and the calendar have the same day once', async (assert) => {
    await load(); const country = D.require('data/country'); const shows = country.shows; const idb = D.require('platform/storage/idb'); const due = D.require('data/log-due'); const model = await house(); let el = /** @type {any} */ (null); const ctx = { shell: { log: (m) => { throw new Error(m); } } };
    try {
      country.shows = (/** @type {string} */ x) => x === 'card:ventilation' || shows(x); await ovk().keep(model.id, { building: 'other', system: 'FTX', last: '2020-01-01', due: '' }); const days = async () => ((await idb.getSetting(due.PREFIX + model.id, null)) || { parts: {} }).parts.ovk; assert.deepEqual(await days(), ['2023-01-01']);
      el = D.require('ui/kinds/ventilation-card').card(ctx, model); document.body.append(el); await el.ready; const row = (n) => el.querySelector(`[data-ovk-system="${g(n)}"]`); const field = (n, key) => row(n).querySelector(`[data-ovk-field="${key}"]`);
      assert.deepEqual([1, 2].map((n) => row(n).querySelector('[data-ovk-next]').getAttribute('data-ovk-next')), ['2028-06-30', '2023-01-01']); assert.ok(field(1, 'last').hidden && field(1, 'due').hidden && !field(1, 'later').hidden && !field(2, 'last').hidden); assert.ok(row(1).querySelector('[data-ovk-made="2025-12-31"]').textContent.includes(t('ovk.made.post'))); assert.deepEqual(await days(), ['2023-01-01', '2028-06-30'], 'the day that was late is so no more');
      // The logbook's own sections keep the same, and the certificate is no day beside it.
      const log = await D.require('data/log-events').load((await D.require('data/model').original(model.id)).bytes); await due.keep(model.id, 'ovk', []); await ovk().follow(model.id, log); assert.deepEqual(await days(), ['2023-01-01', '2028-06-30']); assert.ok(ovk().isPaper(log)(log.papers[0]));
      assert.deepEqual((await D.require('analysis/logbook-calendar').gather(model.id, log)).ovk.map((x) => [x.name, x.day]), [['FF01', '2023-01-01'], ['LB01', '2028-06-30']]); assert.equal((await D.require('analysis/logbook-calendar').gather(model.id, log)).papers.length, 0);
      const r = await D.require('data/commands').run('check.ventilation', { dataset: model.id }); assert.ok(r.ok, r.error); assert.ok(JSON.stringify(r.result).includes(t('ovk.made', { day: '2025-12-31' })));
      const papers = await D.require('analysis/logbook-documents').gather(model.id, log); assert.deepEqual(papers.papers.map((p) => p.kinds), [['ovk']]); assert.ok(!papers.lacks.some((x) => x.kind === 'inspection'), 'no lift, and no protocol of one');
    } finally { country.shows = shows; if (el) el.remove(); await idb.deleteSetting(due.PREFIX + model.id); await D.require('data/datasets').remove(model.id).catch(() => null); }
    return 'ok';
  }, 90000);

  test('OVK record: one form in the card, in System and in the upkeep, its remarks reviewed, and no file left when it is refused', async (assert) => {
    await load(); const country = D.require('data/country'); const shows = country.shows; const openIn = D.require('data/open-in'); const open = openIn.open; const files = D.require('data/log-files'); const pick = D.require('platform/files').pick; const issue = D.require('ui/share/issue-review'); const review = issue.issue; const model = await house(); const ctx = { shell: { log: (m) => { throw new Error(m); } }, store: {} }; const given = /** @type {any[]} */ ([]); const els = /** @type {any[]} */ ([]); let asked = 0;
    const q = (el, sel) => el.querySelector(sel); const fill = (el, key, value) => { const x = q(el, `[data-op-field="${key}"]`); x.value = value; x.dispatchEvent(new Event('change')); };
    try {
      country.shows = (/** @type {string} */ x) => x === 'card:ventilation' || shows(x); openIn.open = (_c, id, more) => { given.push([id, more]); }; await ovk().keep(model.id, { building: 'other', system: 'FTX', last: '', due: '' });
      issue.issue = async (/** @type {any} */ _c, /** @type {any} */ x) => { asked++; return asked === 1 ? null : { texts: Object.fromEntries(Object.entries(x.texts).map(([k, v]) => [k, String(v).replace('Anna', 'N')])) }; };
      const card = D.require('ui/kinds/ventilation-card').card(ctx, model); els.push(card); document.body.append(card); await card.ready; const row = q(card, `[data-ovk-system="${g(2)}"]`); q(row, '[data-ovk-enter] button').click(); await wait(() => q(row, '[data-ovk-record]'), 'the form in the card');
      D.require('platform/files').pick = async () => [new File(['ett intyg'], 'intyg.pdf', { type: 'application/pdf' })]; q(row, '[data-ovk-record-certificate] button').click(); await wait(() => q(row, '[data-ovk-record-certificate]').textContent.includes('intyg.pdf'), 'the certificate'); fill(row, 'day', '2026-12-31'); fill(row, 'until', '2032-12-31'); fill(row, 'remarks', 'Anna klagar på drag');
      q(row, '[data-op-go] button').click(); await wait(() => asked === 1, 'the review'); await new Promise((r) => setTimeout(r, 200)); assert.deepEqual([given.length, (await files.list(model.id)).length], [0, 0], 'stopped at the review: nothing is made');
      q(row, '[data-op-go] button').click(); await wait(() => given.length, 'the steps'); const [id, more] = given[0]; assert.deepEqual([id, more.openModelAi.mode], [model.id, 'change']); const steps = more.openModelAi.steps; assert.equal(steps.find((s) => s.tool === 'create_action_request').args.name, 'N klagar på drag'); assert.equal(steps.find((s) => s.tool === 'assign_phase').args.ids[0], g(2)); assert.equal((await files.list(model.id)).length, 1); await wait(() => !q(row, '[data-ovk-record]'), 'the form away');
      for (const f of await files.list(model.id)) await files.remove(model.id, f.sum);
      const read = await D.require('data/log-events').load((await D.require('data/model').original(model.id)).bytes); let refuse = 'Nej'; const added = /** @type {any[]} */ ([]); const own = { datasetId: () => model.id, ops: () => [], ctx, name: () => 'x', addAll: async (/** @type {any[]} */ x) => { added.push(x); return { refused: refuse ? { error: refuse } : null }; } };
      const systems = D.require('ui/bearbeta/log-systems').create(own); els.push(systems.el); document.body.append(systems.el); await systems.show(read); systems.state.system = g(1); systems.render(); q(systems.el, '[data-log-systems-ovk] button').click(); await wait(() => q(systems.el, '[data-ovk-record]'), 'the form in System');
      q(systems.el, '[data-ovk-record-protocol] button').click(); await wait(() => q(systems.el, '[data-ovk-record-protocol]').textContent.includes('intyg.pdf'), 'the protocol'); q(systems.el, '[data-op-go] button').click(); await wait(() => q(systems.el, '[data-op-error]').textContent.includes('Nej'), 'the refusal'); assert.equal((await files.list(model.id)).length, 0, 'refused: no file left');
      refuse = ''; q(systems.el, '[data-op-go] button').click(); await wait(() => !q(systems.el, '[data-ovk-record]'), 'the form away'); assert.equal(added[1][0].args.schedule, g(10)); systems.destroy();
    } finally { country.shows = shows; openIn.open = open; issue.issue = review; D.require('platform/files').pick = pick; for (const x of els) x.remove(); await D.require('platform/storage/idb').deleteSetting(D.require('data/log-due').PREFIX + model.id); await D.require('data/datasets').remove(model.id).catch(() => null); }
    return 'ok';
  }, 90000);
})();

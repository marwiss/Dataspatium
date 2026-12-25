// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building's systems in its logbook (P-2009): a part in two systems, a system in a system, an event on one of forty parts told from one on the system itself,
 * a model without systems, the section in Bearbeta, and with Python an event on a system made by the core and read back.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const g = (n) => '0Sys' + String(n).padStart(18, '0');
  const load = () => D.ensure(['ai', 'analysera', 'import', 'export', 'draw']);
  const NONE = () => ({ schema: 'IFC4', old: false, diary: null, plans: {}, names: [], goal: null, papers: /** @type {any[]} */ ([]), groups: /** @type {any[]} */ ([]), events: /** @type {any[]} */ ([]) });
  const event = (n, more) => Object.assign({ id: n, guid: g(n), ident: '', name: 'Filterbyte', about: '', kind: 'MAINTENANCE', day: '2026-05-01', from: '', due: '', done: true, plan: '', parent: '', status: 'COMPLETED', elements: [], documents: [], codes: [], actors: [], amounts: [], approval: null }, more);
  const on = (...ids) => ids.map((id) => ({ id, guid: g(id), cls: 'IFCFLOWTERMINAL', name: '' })); const parts = Array.from({ length: 40 }, (_x, i) => i + 1);
  const group = (id, name, members, more = {}) => Object.assign({ id, guid: g(id), cls: 'IFCDISTRIBUTIONSYSTEM', name, kind: '', members }, more);
  const wallsOf = (text) => [...text.matchAll(/^#(\d+)\s*=\s*IFCWALL(?:STANDARDCASE)?\(/gm)].map((m) => Number(m[1]));
  async function house(lines = (/** @type {number[]} */ _w) => /** @type {string[]} */ ([])) {
    const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }); const walls = wallsOf(plain); const text = plain.replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => lines(walls).join('\n') + '\nENDSEC;' + gap + 'END-ISO');
    return { id: (await D.require('io/import').run(new File([text], 'system.ifc'), { format: 'model' }, null, 'Systemhus')).id, walls, bytes: new TextEncoder().encode(text) };
  }
  /** Ventilation with a part system, and a second system with one of the same parts; an event on a part, and one on the ventilation itself. @param {number[]} w */
  const SYSTEMS = (w) => [`#90001=IFCDISTRIBUTIONSYSTEM('${g(1)}',$,'Ventilation',$,$,$,.VENTILATION.);`, `#90002=IFCDISTRIBUTIONSYSTEM('${g(2)}',$,'Tilluft',$,$,$,.NOTDEFINED.);`, `#90003=IFCSYSTEM('${g(3)}',$,'El',$,$);`,
    `#90004=IFCRELASSIGNSTOGROUP('${g(4)}',$,$,$,(#${w[0]},#90002),$,#90001);`, `#90005=IFCRELASSIGNSTOGROUP('${g(5)}',$,$,$,(#${w[1]},#${w[2]}),$,#90002);`, `#90006=IFCRELASSIGNSTOGROUP('${g(6)}',$,$,$,(#${w[2]}),$,#90003);`,
    `#90010=IFCWORKSCHEDULE('${g(10)}',$,'Loggbok',$,$,'LOGBOOK','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.ACTUAL.);`, `#90011=IFCTASK('${g(11)}',$,'Filterbyte',$,$,$,$,'COMPLETED',$,.F.,$,#90013,.MAINTENANCE.);`, `#90012=IFCTASK('${g(12)}',$,'Injustering',$,$,$,$,'COMPLETED',$,.F.,$,#90014,.MAINTENANCE.);`,
    "#90013=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2026-05-01T00:00:00',$,1.);", "#90014=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2026-06-01T00:00:00',$,1.);", `#90015=IFCRELASSIGNSTOCONTROL('${g(15)}',$,$,$,(#90011,#90012),$,#90010);`,
    `#90016=IFCRELASSIGNSTOPROCESS('${g(16)}',$,$,$,(#${w[2]}),$,#90011,$);`, `#90017=IFCRELASSIGNSTOPROCESS('${g(17)}',$,$,$,(#90001),$,#90012,$);`];

  test('systems: a part may be in two of them, one in another gives its parts too, and an event on one of forty is told from one on the whole', async (assert) => {
    await load(); const s = D.require('analysis/system-log');
    const read = Object.assign(NONE(), { groups: [group(100, 'Ventilation', [101, ...parts.slice(0, 30)], { kind: 'VENTILATION' }), group(101, 'Tilluft', parts.slice(20)), group(102, 'El', [40], { cls: 'IFCSYSTEM' }), group(103, 'Lager', [1], { cls: 'IFCINVENTORY' }), group(104, 'Runda', [104, 105]), group(105, 'Runda 2', [104])],
      events: [event(1, { elements: on(40) }), event(2, { name: 'Injustering', elements: [{ id: 100, guid: g(100), cls: 'IFCDISTRIBUTIONSYSTEM', name: 'Ventilation' }] }), event(3, { name: 'Målning', elements: on(77) }), event(4, { plan: 'MAINTENANCE', done: false, due: '2027-01-01', name: 'Service', elements: on(40) })],
      papers: [{ name: 'DU', identification: '', location: 'https://example.org/du', sum: '', day: '', until: '', purpose: '', count: 1, on: [101] }, { name: 'Annat', identification: '', location: '', sum: '', day: '', until: '', purpose: '', count: 1, on: [77] }] });
    const all = s.systemsOf(read); assert.deepEqual(all.map((x) => [x.name, x.inside, x.parts.length]), [['El', '', 1], ['Runda', 'Runda 2', 0], ['Runda 2', 'Runda', 0], ['Tilluft', 'Ventilation', 20], ['Ventilation', '', 40]], 'each part once, a stock is no system, and a round ends');
    const by = (name) => all.find((x) => x.name === name); const brief = (name) => { const log = s.logOf(read, by(name), '2026-12-24'); return [log.events.map((x) => [x.event.name, x.whole, x.on]), log.upkeep.map((x) => x.name), log.papers.map((x) => x.name)]; };
    assert.deepEqual(brief('Ventilation'), [[['Filterbyte', false, 1], ['Injustering', true, 0]], ['Service'], ['DU']]); assert.deepEqual(brief('El'), [[['Filterbyte', false, 1]], ['Service'], []], 'the part both systems have'); assert.deepEqual(brief('Tilluft'), [[['Filterbyte', false, 1]], ['Service'], ['DU']], 'what was done to the whole ventilation is not said of the part system');
    const log = s.logOf(read, by('Ventilation')); assert.deepEqual(log.events.map((x) => s.onText(x, by('Ventilation'))), [t('logbook.systems.on.parts', { n: 1, of: 40 }), t('logbook.systems.on.whole')]);
    const x = s.gather('', read); const table = s.tables(x)[0]; assert.ok(D.require('ui/i18n').has('logbook.table.' + table.id)); assert.ok(table.rows.every((r) => r.length === table.columns.length)); assert.deepEqual(x.rows.map((r) => [r.guid, r.events, r.last, r.due]).pop(), [g(100), 2, '2026-05-01', '2027-01-01']); assert.equal(s.text(x)[0].rows.length, 5);
    const built = Object.assign(NONE(), { groups: [group(105, 'Stomme', [1], { cls: 'IFCBUILDINGSYSTEM', kind: 'LOADBEARING' }), group(106, 'Eget', [2], { kind: 'VACUUM' })] }); assert.deepEqual(s.systemsOf(built).map((x) => x.kind), ['VACUUM', t('model.structure.system.LOADBEARING')], 'in the app\'s words where it has any');
    const none = s.gather('', NONE()); assert.deepEqual([none.rows, s.tables(none), s.text(none), s.missing(none)], [[], [], [], []]);
    return 'ok';
  }, 60000);

  test('systems in Rita: the system chosen shows what was done to it and to its parts, marks them, and takes an event on the whole', async (assert) => {
    await load(); const h = await house(SYSTEMS); const given = /** @type {any[][]} */ ([]); let marked = /** @type {number[]} */ ([]); let chosen = /** @type {any} */ (null);
    const view = D.require('ui/bearbeta/log-systems').create({ datasetId: () => h.id, ops: () => [], mark: (ids) => { marked = ids; }, choose: (_e, ids) => { chosen = ids; }, addAll: async (steps) => { given.push(steps); return { refused: null }; } }); document.body.append(view.el); const q = (sel) => /** @type {any} */ (view.el.querySelector(sel));
    try {
      await view.show(NONE()); assert.ok(q('[data-log-systems-empty]') && !q('dm-button')); const read = await D.require('data/log-events').load(h.bytes); await view.show(read); assert.deepEqual(view.state.systems.map((x) => [x.name, x.parts.length]), [['El', 1], ['Tilluft', 2], ['Ventilation', 3]]);
      view.state.system = g(1); view.render(); assert.deepEqual(Array.from(view.el.querySelectorAll('[data-log-systems-event]')).map((x) => x.getAttribute('data-log-systems-event')), ['whole', 'parts'], 'the latest first'); assert.equal(q('[data-log-systems-parts]').getAttribute('data-log-systems-parts'), '3');
      q('[data-log-systems-mark] button').click(); assert.deepEqual(marked.slice().sort((a, b) => a - b), h.walls.slice(0, 3)); q('[data-log-systems-event="parts"] button').click(); assert.deepEqual(chosen, [h.walls[2]]);
      q('[data-log-systems-add] button').click(); Object.assign(view.form().state.values, { name: 'Rensning', day: '2026-07-01', organisation: 'Luft AB' }); assert.equal(await view.form().go(), true, view.form() && view.form().state.error); assert.deepEqual([given[0].find((x) => x.tool === 'assign_phase').args.ids, given[0].find((x) => x.tool === 'assign_actor').args.organization, given[0][0].args.schedule], [[g(1)], 'Luft AB', g(10)]);
      assert.equal(Array.from(view.el.querySelectorAll('dm-button')).filter((x) => !(x.getAttribute('title') || x.querySelector('button[data-tip]'))).length, 0, 'every button has a tip');
    } finally { view.destroy(); view.el.remove(); await D.require('data/datasets').remove(h.id).catch(() => null); }
    return 'ok';
  }, 120000);

  test('systems: the core enters an event on a system without errors, and it is read back as one on the whole', async (assert) => {
    await load(); await D.ensure(['engines']); const catalog = D.require('engines/python/catalog');
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const s = D.require('analysis/system-log'); const events = D.require('data/log-events'); const w = D.require('ai/write-tools'); const h = await house(SYSTEMS);
    try {
      await D.require('data/python-bridge').bridge.start(); const read = await events.load(h.bytes); const cs = w.create(h.id);
      for (const x of D.require('data/log-steps').all(read, [], [{ name: 'Rensning', kind: 'MAINTENANCE', day: '2026-07-01', elements: [g(1)] }])) { const out = w.call(cs, x.tool, x.args); assert.ok(out.ok, x.tool + ': ' + JSON.stringify(out)); }
      const res = await D.require('data/ifc-ops').previewChangeset(h.id, w.toWheel(cs)); assert.deepEqual((res.report.findings || []).filter((f) => f.level === 'error'), []); const back = await events.load(res.bytes); const own = s.systemsOf(back).find((x) => x.guid === g(1));
      assert.deepEqual(s.logOf(back, own).events.map((x) => [x.event.name, x.whole, x.on]), [['Rensning', true, 0], ['Injustering', true, 0], ['Filterbyte', false, 1]]); assert.equal(events.done(back)[0].elements[0].name, 'Ventilation');
    } finally { await D.require('data/datasets').remove(h.id).catch(() => null); }
    return 'ok';
  }, 240000);
})();

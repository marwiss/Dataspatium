// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of schedules from planning programs (P-690: io/schedule-files, data/schedule-import) and of the rules that give tasks their
 * elements (P-691: data/schedule-rules), over small files made here after the published schemas, and of both in Tidplan.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const load = () => D.ensure(['ai']);
  const sorted = (o) => Object.fromEntries(Object.entries(o).sort());
  const el = (name, v) => `<${name}>${v}</${name}>`;
  const task = (o, ...more) => `<Task>${Object.entries(o).map(([k, v]) => el(k, v)).join('')}${more.join('')}</Task>`;
  const after = (uid, type, lag, format = 7) => `<PredecessorLink>${el('PredecessorUID', uid)}${el('Type', type)}${el('CrossProject', 0)}${el('LinkLag', lag)}${el('LagFormat', format)}</PredecessorLink>`;
  const mspdi = (tasks, head = '') => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Project xmlns="http://schemas.microsoft.com/project">${el('SaveVersion', 14)}${el('Name', 'bygget.xml')}${el('Title', 'Bygget')}${el('MinutesPerDay', 480)}${el('MinutesPerWeek', 2400)}${head}<Tasks>${tasks.join('')}</Tasks></Project>`;
  const PLAN = () => [task({ UID: 0, ID: 0, Name: 'Bygget', OutlineLevel: 0, Summary: 1 }), task({ UID: 1, ID: 1, Name: 'Stomme &amp; tak', IsNull: 0, WBS: '1', OutlineLevel: 1, Start: '2027-03-01T08:00:00', Finish: '2027-03-19T17:00:00', Milestone: 0, Summary: 1 }),
    task({ UID: 5, ID: 2, Name: 'Resa stomme', WBS: '1.1', OutlineLevel: 2, Start: '2027-03-01T08:00:00', Finish: '2027-03-12T17:00:00', Milestone: 0, Summary: 0, PercentComplete: 50, ActualStart: '2027-03-02T08:00:00' }, `<Baseline>${el('Number', 0)}${el('Start', '2020-01-01T08:00:00')}</Baseline>`),
    task({ UID: 7, ID: 3, Name: 'Lägga tak', WBS: '1.2', OutlineLevel: 2, Start: '2027-03-15T08:00:00', Finish: '2027-03-20T00:00:00', Milestone: 0, Summary: 0 }, after(5, 1, 0)),
    task({ UID: 3, ID: 4, IsNull: 1 }),
    task({ UID: 9, ID: 5, Name: 'Tätt hus', WBS: '2', OutlineLevel: 1, Start: '2027-03-29T08:00:00', Finish: '2027-03-29T08:00:00', Milestone: 1, Summary: 0 }, after(7, 1, 24000), after(5, 3, 14400, 8), after(99, 1, 0))];
  const refuses = async (assert, fn, key, params) => { let said = ''; try { await fn(); } catch (err) { said = String(/** @type {any} */ (err).message); } assert.equal(said, t('schedulefile.err.' + key, params)); };
  /** A model with a schedule as data/model-schedule reads it, from tasks {id, code, name, start, finish, done, parent, after, milestone, elements}. */
  function modelOf(list, name = 'Bygget') {
    const plan = D.require('data/model-schedule'); const tasks = new Map();
    for (const x of list) {
      tasks.set(x.id, { id: x.id, guid: 'g' + x.id, name: x.name, identification: x.code || '', type: '', status: '', milestone: !!x.milestone, critical: false, completion: x.done === undefined ? null : x.done, timeId: null, times: {}, start: plan.dayOf(x.start), finish: plan.dayOf(x.finish || x.start),
        actualStart: plan.dayOf(x.actualStart), actualFinish: null, parent: x.parent || null, children: [], schedule: 1, after: x.after || [], elements: x.elements || [] });
    }
    for (const k of tasks.values()) if (k.parent) tasks.get(k.parent).children.push(k.id);
    return { schema: 'IFC4', schedules: [{ id: 1, guid: 's', name, identification: '', type: '', roots: [...tasks.values()].filter((k) => !k.parent).map((k) => k.id) }], tasks, parts: new Map([[50, [51]]]), names: {} };
  }

  test('schedule files: Microsoft Project XML is read with its levels, days, links and lags, and what is read otherwise is counted', async (assert) => {
    await load();
    const got = await D.require('io/schedule-files').readXml(mspdi(PLAN()), 'fil');
    assert.equal(got.format, 'mspdi');
    const p = got.projects[0];
    assert.equal(p.name, 'Bygget');
    assert.deepEqual(p.tasks.map((k) => [k.uid, k.code, k.name, k.parent, k.start, k.finish, k.milestone, k.summary]), [['1', '1', 'Stomme & tak', null, '2027-03-01', '2027-03-19', false, true], ['5', '1.1', 'Resa stomme', 0, '2027-03-01', '2027-03-12', false, false],
      ['7', '1.2', 'Lägga tak', 0, '2027-03-15', '2027-03-19', false, false], ['9', '2', 'Tätt hus', null, '2027-03-29', '2027-03-29', true, false]], 'the project itself and the empty row are no tasks, and a finish at midnight is the day before');
    assert.deepEqual([p.tasks[1].done, p.tasks[1].actualStart], [0.5, '2027-03-02']);
    assert.deepEqual(p.tasks[3].after, [{ from: 2, type: 'FINISH_START', lag: 7 }, { from: 1, type: 'START_START', lag: 1 }], 'five working days are a week, an elapsed day is a day');
    assert.deepEqual(p.notes, { outside: 1 });
    const odd = await D.require('io/schedule-files').readXml(mspdi([task({ UID: 1, Name: 'A', OutlineLevel: 1 }, after(2, 1, 0)), task({ UID: 2, Name: 'B', OutlineLevel: 1 }, after(1, 1, 500, 19), after(2, 1, 0)), task({ UID: 3, OutlineLevel: 3, ExternalTask: 1 }), task({ UID: 4, OutlineLevel: 2 }, after(2, 1, 0))]));
    assert.deepEqual(sorted(odd.projects[0].notes), { circle: 1, external: 1, inside: 2, percent: 1, unnamed: 1 }, 'a circle, a link to itself and to its own whole, a lag in percent');
    return 'ok';
  });

  test('schedule files: Primavera P6 XML is read with its WBS, activities, calendars and relationships, without its baselines', async (assert) => {
    await load();
    const activity = (o) => `<Activity>${Object.entries(o).map(([k, v]) => el(k, v)).join('')}</Activity>`;
    const wbs = (id, over, code, name) => `<WBS>${el('Code', code)}${el('Name', name)}${el('ObjectId', id)}${over ? el('ParentObjectId', over) : '<ParentObjectId xsi:nil="true"/>'}</WBS>`;
    const link = (a, b, type, lag) => `<Relationship>${el('Lag', lag)}${el('PredecessorActivityObjectId', a)}${el('SuccessorActivityObjectId', b)}${el('Type', type)}</Relationship>`;
    const text = `<?xml version="1.0"?><APIBusinessObjects xmlns="http://xmlns.oracle.com/Primavera/P6/V8.3/API/BusinessObjects" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><Calendar>${el('HoursPerDay', 10)}${el('HoursPerWeek', 40)}${el('ObjectId', 77)}</Calendar>
      <Project>${el('Id', 'P1')}${el('Name', 'Skolan')}${el('ObjectId', 1)}${wbs(10, '', 'S', 'Stomme')}${wbs(11, 10, 'T', 'Tak')}
      ${activity({ Id: 'A10', Name: 'Pelare', ObjectId: 100, WBSObjectId: 10, Type: 'Task Dependent', Status: 'Completed', PlannedStartDate: '2027-01-04T07:00:00', PlannedFinishDate: '2027-01-08T16:00:00', PercentComplete: 1 })}
      ${activity({ Id: 'A20', Name: 'Takstolar', ObjectId: 101, WBSObjectId: 11, CalendarObjectId: 77, Type: 'Task Dependent', Status: 'In Progress', StartDate: '2027-01-11T07:00:00', FinishDate: '2027-01-14T16:00:00', PlannedStartDate: '2026-01-01T07:00:00', PercentComplete: 0.25 })}
      ${activity({ Id: 'M1', Name: 'Klart', ObjectId: 102, Type: 'Finish Milestone', Status: 'Not Started', PlannedFinishDate: '2027-01-15T16:00:00' })}
      ${link(100, 101, 'Start to Start', 20)}${link(101, 102, 'Finish to Finish', 0)}${link(101, 999, 'Finish to Start', 0)}
      <BaselineProject>${el('ObjectId', 2)}${activity({ Id: 'A10', Name: 'Gammal', ObjectId: 900 })}</BaselineProject></Project></APIBusinessObjects>`;
    const got = await D.require('io/schedule-files').readXml(text);
    assert.deepEqual([got.format, got.projects.length, got.projects[0].id, got.projects[0].name], ['p6', 1, 'P1', 'Skolan']);
    const p = got.projects[0]; const by = Object.fromEntries(p.tasks.map((k) => [k.uid, k]));
    assert.deepEqual(p.tasks.map((k) => k.uid).sort(), ['A10', 'A20', 'M1', 'S', 'S.T'], 'a WBS by its code after its parents\'');
    assert.deepEqual([p.tasks[/** @type {number} */ (by.A20.parent)].uid, by.A20.start, by.A20.finish, by.A20.done, by.A10.done], ['S.T', '2027-01-11', '2027-01-14', 0.25, 1]);
    assert.deepEqual([by.M1.milestone, by.M1.start, by.M1.parent], [true, '2027-01-15', null]);
    assert.deepEqual(by.A20.after.map((a) => [p.tasks[a.from].uid, a.type, a.lag]), [['A10', 'START_START', 4]], 'two ten-hour days of a four-day week are three and a half days, rounded');
    assert.deepEqual(sorted(p.notes), { outside: 1, rounded: 1 });
    return 'ok';
  });

  test('schedule files: a file that is not to be trusted is refused: a document type declaration, depth, size, count, another root and closed formats', async (assert) => {
    await load();
    const files = D.require('io/schedule-files');
    await refuses(assert, () => files.readXml('<?xml version="1.0"?><!DOCTYPE Project [<!ENTITY x SYSTEM "file:///c:/secret">]>' + mspdi([task({ UID: 1, Name: '&x;' })]).replace(/<\?.*?\?>/, '')), 'doctype');
    await refuses(assert, () => files.readXml(mspdi(['<a>'.repeat(files.LIMITS.depth) + '</a>'.repeat(files.LIMITS.depth)])), 'depth', { n: files.LIMITS.depth });
    await refuses(assert, () => files.readXml(mspdi(Array.from({ length: files.LIMITS.tasks + 1 }, (_x, i) => task({ UID: i + 1 })))), 'tasks', { n: files.LIMITS.tasks });
    await refuses(assert, () => files.readXml('<html><Project/></html>'), 'format');
    await refuses(assert, () => files.readXml('<Project xmlns="urn:other"><Tasks/></Project>'), 'format');
    await refuses(assert, () => files.readXml(mspdi([])), 'empty');
    await refuses(assert, () => files.readXml(mspdi(['</Tasks><Tasks>']).replace('</Tasks></Project>', '</Wrong></Project>')), 'xml');
    await refuses(assert, () => files.read(/** @type {any} */ ({ name: 'plan.mpp', size: 1 })), 'closed');
    await refuses(assert, () => files.read(/** @type {any} */ ({ name: 'plan.xml', size: files.LIMITS.bytes + 1 })), 'size', { n: 50 });
    const long = await files.readXml(mspdi([task({ UID: 1, Name: 'x'.repeat(5000) }), task({ UID: 2, Name: '&lt;img src=x onerror=alert(1)&gt;\u0007 b' })]));
    assert.equal(long.projects[0].tasks[0].name.length, files.LIMITS.text);
    assert.equal(long.projects[0].tasks[1].name, '<img src=x onerror=alert(1)> b', 'a text, which the views draw as text');
    return 'ok';
  });

  test('schedule files: a table is read by its columns\' names, with levels, days, lengths and what a task follows', async (assert) => {
    await load();
    const files = D.require('io/schedule-files');
    const [p] = files.readTable(['Nivå', 'Beteckning', 'Namn', 'Typ', 'Start', 'Slut', 'Dagar', 'Färdigt', 'Efter', 'Element'], [[1, 'A', 'Stomme', null, null, null, null, null, null, 0], [2, 'A1', 'Riv', 'DEMOLITION', '2027-01-05', '2027-01-09', 5, 1, null, 2],
      [2, 'A2', 'Bygg', 'CONSTRUCTION', '12.1.2027', null, 5, '0,25', 'A1', 1], [1, 'M', 'Klart', null, new Date(2027, 0, 19), null, 0, null, 'A2FF+2d; A1; X9', 0], [1, '', 'Lös', null, '1/2/2027', null, null, null, null, 0]], 'tabell');
    assert.deepEqual(p.tasks.map((k) => [k.uid, k.name, k.type, k.parent, k.start, k.finish, k.done, k.milestone]), [['A', 'Stomme', '', null, '', '', null, false], ['A1', 'Riv', 'DEMOLITION', 0, '2027-01-05', '2027-01-09', 1, false], ['A2', 'Bygg', 'CONSTRUCTION', 0, '2027-01-12', '2027-01-16', 0.25, false],
      ['M', 'Klart', '', null, '2027-01-19', '', null, true], ['', 'Lös', '', null, '', '', null, false]]);
    assert.deepEqual(p.tasks[3].after, [{ from: 2, type: 'FINISH_FINISH', lag: 2 }, { from: 1, type: 'FINISH_START', lag: 0 }]);
    assert.deepEqual(sorted(p.notes), { dates: 1, outside: 1 }, 'a day with slashes may be read two ways');
    const [q] = files.readTable(['ID', 'Unique ID', 'Task Name', 'Start', 'Predecessors', '% Complete'], [[1, 40, 'A', '2027-01-05', null, '50 %'], [2, 41, 'B', '2027-01-06', '1SS+1 day', '100%']], 'en');
    assert.deepEqual(q.tasks.map((k) => [k.uid, k.done, k.after]), [['40', 0.5, []], ['41', 1, [{ from: 0, type: 'START_START', lag: 1 }]]], 'the row\'s number is what the predecessors name');
    await refuses(assert, async () => files.readTable(['a', 'b'], [[1, 2]], 'x'), 'columns');
    const csv = await files.read(new File(['Id;Namn;Start;Slut\nA1;Grund;2027-05-03;2027-05-07\n'], 'plan.csv'));
    assert.deepEqual([csv.format, csv.projects[0].name, csv.projects[0].tasks[0].finish], ['table', 'plan', '2027-05-07']);
    return 'ok';
  });

  test('schedule files: a German table is read with its days, lengths and links as German programs write them (P-2732)', async (assert) => {
    await load();
    const [p] = D.require('io/schedule-files').readTable(['Nr.', 'Eindeutige Nr.', 'Vorgangsname', 'Dauer', 'Anfang', 'Ende', 'Vorgänger', '% Abgeschlossen', 'Meilenstein'], [[1, 40, 'Rohbau', '5 Tage', 'Mo 01.03.27', 'Fr 05.03.27', null, '50 %', 'Nein'],
      [2, 41, 'Dach', '3 Tage?', 'Mo 08.03.2027', '', '1EA+2 Tage', '0%', 'Nein'], [3, 42, 'Übergabe', '0 Tage', '10.03.2027', '', '2EE', '0%', 'Ja']], 'Plan');
    assert.deepEqual(p.tasks.map((k) => [k.uid, k.name, k.start, k.finish, k.done, k.milestone, k.after]), [['40', 'Rohbau', '2027-03-01', '2027-03-05', 0.5, false, []], ['41', 'Dach', '2027-03-08', '2027-03-10', 0, false, [{ from: 0, type: 'FINISH_START', lag: 2 }]],
      ['42', 'Übergabe', '2027-03-10', '', 0, true, [{ from: 1, type: 'FINISH_FINISH', lag: 0 }]]]);
    assert.deepEqual(sorted(p.notes), {});
    return 'ok';
  });

  test('schedule import: a new schedule becomes steps in an order any part of which can be taken, and the write tools take them', async (assert) => {
    await load();
    const files = D.require('io/schedule-files'); const importer = D.require('data/schedule-import'); const w = D.require('ai/write-tools');
    const p = (await files.readXml(mspdi(PLAN()))).projects[0]; const model = modelOf([], 'Annan'); model.schedules = [];
    assert.equal(importer.targetOf(model, p), null);
    const d = importer.diff(p, model, { target: null, by: 'uid', room: 200 });
    assert.deepEqual(d.steps.map((x) => x.tool), ['create_work_schedule', 'create_task', 'create_task', 'set_task_time', 'create_task', 'create_task', 'link_tasks', 'link_tasks']);
    assert.deepEqual([d.made, d.changed, d.links, d.same, d.gone.length, d.total], [4, 0, 3, 0, 0, 8]);
    assert.deepEqual([d.steps[1].args.schedule, d.steps[2].args.parent, d.steps[2].args.identification, d.steps[4].args.after, d.steps[1].args.start], ['new-1', 'new-2', '5', ['new-3'], null], 'a summary spans its parts and gets no days');
    assert.deepEqual(d.steps[6].args, { from: 'new-4', to: 'new-5', type: 'FINISH_START', lag: 7 });
    const cs = w.create('x');
    for (const s of d.steps) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); }
    assert.equal(importer.diff(p, model, { target: null, by: 'uid', room: 3 }).steps.length, 3);
    // A link to a task further down waits until both are there.
    const back = (await files.readXml(mspdi([task({ UID: 1, Name: 'A', OutlineLevel: 1 }, after(2, 1, 0)), task({ UID: 2, Name: 'B', OutlineLevel: 1 })]))).projects[0];
    assert.deepEqual(importer.diff(back, model, { target: null, by: 'uid', room: 9 }).steps.map((x) => [x.tool, x.args.from || null]), [['create_work_schedule', null], ['create_task', null], ['create_task', null], ['link_tasks', 'new-3']]);
    return 'ok';
  });

  test('schedule import: the same schedule read again changes only what differs, by the tasks\' identifications, and removes nothing', async (assert) => {
    await load();
    const files = D.require('io/schedule-files'); const importer = D.require('data/schedule-import');
    const p = (await files.readXml(mspdi(PLAN()))).projects[0];
    const rows = (x = {}) => [{ id: 11, code: '1', name: 'Stomme & tak', start: '2027-03-01', finish: '2027-03-19' }, Object.assign({ id: 12, code: '5', name: 'Resa stomme', start: '2027-03-01', finish: '2027-03-12', done: 0.5, actualStart: '2027-03-02', parent: 11, elements: [50] }, x), { id: 13, code: '7', name: 'Lägga tak', start: '2027-03-15', finish: '2027-03-19', parent: 11, after: [{ id: 12, type: 'FINISH_START', lag: '' }] },
      { id: 14, code: '9', name: 'Tätt hus', start: '2027-03-29', milestone: true, after: [{ id: 13, type: '', lag: 'P7D' }, { id: 12, type: 'START_START', lag: 'P1D' }] }];
    const same = importer.diff(p, modelOf(rows()), { target: 1, by: 'uid', room: 200 });
    assert.deepEqual([same.total, same.same, same.gone.length, same.moved], [0, 4, 0, 0], JSON.stringify(same.steps));
    assert.equal(importer.targetOf(modelOf([]), p), 1, 'the schedule of the same name');
    const model = modelOf(rows({ name: 'Stomresning', start: '2027-02-22', done: 0.25, parent: null, after: [{ id: 14, type: 'FINISH_START', lag: '' }] }).concat([{ id: 15, code: '77', name: 'Städning', start: '2027-04-01' }]));
    const d = importer.diff(p, model, { target: 1, by: 'uid', room: 200 });
    assert.deepEqual(d.steps, [{ tool: 'link_tasks', args: { from: 14, to: 12, remove: true } }, { tool: 'set_entity_attributes', args: { id: 12, attributes: { Name: 'Resa stomme' } } }, { tool: 'set_task_time', args: { task: 12, start: '2027-03-01', finish: '2027-03-12', completion: 0.5 } }, { tool: 'move_task', args: { task: 12, before: 13 } }]);
    assert.deepEqual([d.changed, d.unlinked, d.moved, d.gone.map((k) => k.id)], [1, 1, 1, [15]], 'the task the file lacks is told, not removed');
    // Known by their WBS when that is what the model's tasks are named by.
    const coded = modelOf([{ id: 21, code: '1.1', name: 'Resa stomme', start: '2027-03-01', finish: '2027-03-12' }]);
    assert.deepEqual([importer.byOf(p, coded, 1), importer.byOf(p, modelOf(rows()), 1)], ['code', 'uid']);
    assert.deepEqual(['P2D', '-P1W', 'PT12H', '', '172800.', 'x'].map(files.lagDays), [2, -7, 0.5, 0, 2, null]);
    return 'ok';
  });

  test('schedule import: a schedule read anew with other levels moves its tasks, and an order that a move would put against a whole goes and comes', async (assert) => {
    await load(); const importer = D.require('data/schedule-import');
    /** @param {Array<[number, number, any?]>} list uid, level, and [uid, type, lag] of what it follows */
    const leveled = (list) => ({ id: '', name: 'Bygget', tasks: list.map(([uid, level, from], i) => {
      let parent = null; for (let j = i - 1; j >= 0 && parent === null; j--) if (list[j][1] < level) parent = j;
      return { uid: String(uid), code: '', name: 'T' + uid, type: '', parent, start: '', finish: '', actualStart: '', actualFinish: '', done: null, milestone: false, summary: i < list.length - 1 && list[i + 1][1] > level, after: from ? [{ from: list.findIndex((x) => x[0] === from[0]), type: from[1], lag: from[2] }] : [] };
    }) });
    const flat = (x = {}, n = 4) => Array.from({ length: n }, (_, i) => Object.assign({ id: 11 + i, code: String(i + 1), name: 'T' + (i + 1) }, x[i + 1] || {}));
    const read = (list, m) => { const got = importer.diff(leveled(list), modelOf(m), { target: 1, by: 'uid', room: 200 }); return { steps: got.steps.map((x) => [x.tool.replace('_task', '').replace('_tasks', ''), x.args]), moved: got.moved, same: got.same, changed: got.changed, unlinked: got.unlinked }; };
    assert.deepEqual(read([[1, 1], [2, 2], [3, 2], [4, 1]], flat()), { steps: [['move', { task: 13, parent: 11 }], ['move', { task: 12, before: 13 }]], moved: 2, same: 2, changed: 0, unlinked: 0 });
    assert.deepEqual(read([[1, 1], [2, 1], [3, 1], [4, 1]], flat({ 2: { parent: 11 }, 3: { parent: 12 } })).steps, [], 'a file without levels leaves them');
    assert.deepEqual(read([[1, 1], [2, 1], [4, 1], [3, 2]], flat({ 2: { parent: 11 } })).steps, [['move', { task: 12, before: 14 }], ['move', { task: 13, parent: 14 }]]);
    // 1 comes before 3 in the file, and 3 is a part of 1 in the model: the order waits for the move.
    const out = read([[1, 1], [4, 2], [3, 1, [1, 'START_START', 2]], [2, 1]], flat({ 3: { parent: 11 } }));
    assert.deepEqual(out.steps[out.steps.length - 1], ['links', { from: 11, to: 13, type: 'START_START', lag: 2 }]); assert.equal(out.steps.filter(([tool]) => tool === 'links').length, 1, JSON.stringify(out.steps));
    // 5 is only the model's, has an order against 1 and is a part of 2, which goes under 1: the order goes before the move, for good.
    const gone = read([[1, 1], [2, 2], [3, 1], [4, 1]], flat({ 5: { parent: 12, after: [{ id: 11, type: 'START_START', lag: '' }] } }, 5));
    assert.deepEqual(gone.steps, [['links', { from: 11, to: 15, remove: true }], ['move', { task: 12, parent: 11 }]]); assert.equal(gone.unlinked, 1);
    // A new task goes to its place among the model's, and is told as new only.
    const fresh = read([[1, 1], [9, 1], [2, 1], [3, 2], [4, 1]], flat());
    assert.deepEqual([fresh.steps.map(([tool]) => tool), fresh.steps[1][1], fresh.moved], [['create', 'move', 'move'], { task: 'new-1', before: 12 }, 1], JSON.stringify(fresh.steps));
    // The write tools take them all.
    const w = D.require('ai/write-tools'); const cs = w.create('x');
    for (const s of importer.diff(leveled([[1, 1], [9, 1], [2, 1], [3, 2], [4, 1, [9, 'FINISH_START', 0]]]), modelOf(flat()), { target: 1, by: 'uid', room: 200 }).steps) { const got = w.call(cs, s.tool, s.args); assert.ok(got.ok, s.tool + ': ' + JSON.stringify(got)); }
    return 'ok';
  });

  test('schedule files: a schedule written as Microsoft Project XML is read back the same, with every text escaped', async (assert) => {
    await load();
    const files = D.require('io/schedule-files'); const importer = D.require('data/schedule-import'); const plan = D.require('data/model-schedule');
    const model = modelOf([{ id: 11, code: 'S', name: 'Stomme <b> & "tak"', start: '2027-03-06', finish: '2027-03-21' }, { id: 12, code: '41', name: 'Resa', start: '2027-03-06', finish: '2027-03-14', done: 0.5, parent: 11 }, { id: 13, code: 'T2', name: 'Tak', start: '2027-03-15', finish: '2027-03-21', parent: 11, after: [{ id: 12, type: 'FINISH_START', lag: 'P2D' }] },
      { id: 14, code: 'M', name: 'Klart', start: '2027-03-22', milestone: true, after: [{ id: 13, type: 'FINISH_FINISH', lag: '-P1D' }] }]);
    const text = files.writeMsProject({ name: 'Bygget', rows: plan.rowsOf(model, 1), textOf: plan.textOf });
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    assert.equal(doc.getElementsByTagName('parsererror').length, 0);
    assert.equal(doc.documentElement.namespaceURI, 'http://schemas.microsoft.com/project');
    const tasks = Array.from(doc.getElementsByTagName('Task')); const of = (x, name) => { const got = Array.from(x.children).find((c) => c.localName === name); return got ? got.textContent : null; };
    assert.deepEqual(tasks.map((x) => [of(x, 'UID'), of(x, 'WBS'), of(x, 'OutlineNumber'), of(x, 'Duration')]), [['1', 'S', '1', 'PT128H0M0S'], ['41', '41', '1.1', 'PT72H0M0S'], ['2', 'T2', '1.2', 'PT56H0M0S'], ['3', 'M', '2', 'PT0H0M0S']], 'a whole number is the task\'s own UID');
    // The order of a Task's parts is the schema's (xsd:sequence).
    const ORDER = ['UID', 'ID', 'Name', 'Type', 'IsNull', 'WBS', 'OutlineNumber', 'OutlineLevel', 'Start', 'Finish', 'Duration', 'DurationFormat', 'Milestone', 'Summary', 'PercentComplete', 'ActualStart', 'ActualFinish', 'ConstraintType', 'ConstraintDate', 'PredecessorLink'];
    for (const x of tasks) { const at = Array.from(x.children).map((c) => ORDER.indexOf(c.localName)); assert.ok(at.every((v, i) => v >= 0 && (i === 0 || v >= at[i - 1])), at.join(' ')); }
    const back = (await files.readXml(text)).projects[0];
    const by = importer.byOf(back, model, 1);
    const d = importer.diff(back, model, { target: importer.targetOf(model, back), by, room: 200 });
    assert.deepEqual([by, d.total, d.same, back.notes], ['code', 0, 4, {}], JSON.stringify(d.steps));
    // Tasks without an Identification, which the file numbers, are found by their names (P-1538).
    const bare = modelOf([{ id: 21, name: 'Grund', start: '2027-02-01', finish: '2027-02-28' }, { id: 22, name: 'Stomme', start: '2027-03-01', finish: '2027-03-20', after: [{ id: 21, type: 'FINISH_START', lag: '' }] }]);
    const again = (await files.readXml(files.writeMsProject({ name: 'Bygget', rows: plan.rowsOf(bare, 1), textOf: plan.textOf }).replaceAll('2027-03-20', '2027-03-31'))).projects[0];
    const later = importer.diff(again, bare, { target: 1, by: importer.byOf(again, bare, 1), room: 200 });
    assert.deepEqual([later.made, later.gone.length, later.steps.map((x) => [x.tool, x.args.task, x.args.finish])], [0, 0, [['set_task_time', 22, '2027-03-31']]], JSON.stringify(later.steps));
    return 'ok';
  });

  test('schedule rules: elements by storey, class, type and property, or by the task\'s code, with what each rule takes and what is left', async (assert) => {
    await load();
    const rules = D.require('data/schedule-rules');
    const e = (id, typ, vaning, o) => Object.assign({ id, typ, vaning, typnamn: '', objekttyp: '', tagg: '', namn: '', klassificering: '' }, o);
    const elements = [e(50, 'IfcWall', 'Plan 1', { typnamn: 'YV1' }), e(51, 'IfcBuildingElementPart', 'Plan 1'), e(52, 'IfcWall', 'Plan 1', { typnamn: 'IV1' }), e(53, 'IfcWall', 'Plan 2', { tagg: 'a2' }), e(54, 'IfcSlab', 'Plan 2', { tagg: 'A1' }), e(55, 'IfcSpace', 'Plan 2'), e(56, 'IfcBuildingElementProxy', 'Plan 2')];
    const data = { elements, props: new Map([['Pset_WallCommon.LoadBearing', new Map([[50, ['true']], [52, ['false']], [53, ['True']]])], ['Kod', new Map([[52, ['A2']]])]]) };
    const model = modelOf([{ id: 1, code: 'A', name: 'Hus', start: '2027-01-01' }, { id: 2, code: 'A1', name: 'Yttre', start: '2027-01-01', parent: 1, elements: [50] }, { id: 3, code: 'A2', name: 'Inre', start: '2027-01-02', parent: 1 }, { id: 4, code: 'M', name: 'Klart', start: '2027-01-03', milestone: true }]);
    const tasks = [...model.tasks.values()]; const took = (r) => [...rules.take(rules.ruleOf(r), data, tasks)];
    assert.deepEqual(took({ task: 'g2', storey: 'Plan 1', cls: 'IfcWall' }), [[2, [50, 52]]]);
    assert.deepEqual(took({ task: 'g2', type: 'yv1' }), [[2, [50]]]);
    assert.deepEqual(took({ task: 'g2', prop: 'Pset_WallCommon.LoadBearing', value: 'TRUE' }), [[2, [50, 53]]]);
    assert.deepEqual([took({ by: 'tagg' }), took({ by: 'prop', prop: 'Kod' }), took({ by: 'tagg', cls: 'IfcSlab' })], [[[3, [53]], [2, [54]]], [[3, [52]]], [[2, [54]]]]);
    assert.deepEqual([took({ task: 'g2' }), took({ cls: 'IfcWall' }), took({ task: 'borta', cls: 'IfcWall' })], [[], [], []], 'a rule without a condition takes nothing, not everything');
    const got = rules.preview(rules.rulesOf([{ task: 'g2', cls: 'IfcWall' }, { by: 'tagg' }, { task: 'g3' }]), data, tasks);
    assert.deepEqual(got.rules.map((x) => [x.taken, x.linked, x.fresh, x.shared, x.lacks]), [[3, 1, 2, 0, ''], [2, 0, 2, 1, ''], [0, 0, 0, 0, 'what']]);
    assert.deepEqual([[...got.give], got.count], [[[2, [52, 53, 54]], [3, [53]]], 4]);
    assert.deepEqual(rules.steps(got.give, 1), { steps: [{ tool: 'assign_phase', args: { ids: [52, 53, 54], phase: 2 } }], total: 2 });
    assert.equal(rules.steps(new Map([[2, Array.from({ length: 501 }, (_x, i) => i + 1)]]), 9).steps.length, 2, 'at most 500 in a step');
    const left = rules.lists(model, 1, elements);
    assert.deepEqual([left.elements.map((x) => x.id), left.tasks.map((k) => k.id)], [[52, 53, 54, 56], [3]], 'a part goes with its whole, a room is no work, and a summary and a milestone need no elements');
    assert.deepEqual(rules.rulesOf([{ task: 'g', by: 'x', onerror: 1 }, null]).map((r) => [r.task, r.by, Object.keys(r).length]), [['g', '', 7], ['', '', 7]]);
    return 'ok';
  });

  test('schedule files in Bearbeta: a schedule read into Ändringar, rules kept with the model, and elements linked by them', async (assert) => {
    const datasets = D.require('data/datasets'); const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } };
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2, name: 'plan.ifc' });
      const extra = ["#9001=IFCWORKSCHEDULE('0Plan4e000000000000001',$,'Bygget',$,$,$,'2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.PLANNED.);", "#9010=IFCTASK('0Plan4e000000000000010',$,'Resa stomme',$,$,'5',$,$,$,.F.,$,#9021,.CONSTRUCTION.);",
        "#9021=IFCTASKTIME($,$,$,.ELAPSEDTIME.,'P5D','2026-01-05T07:00:00','2026-01-09T16:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);", "#9031=IFCRELASSIGNSTOCONTROL('0Plan4e000000000000031',$,$,$,(#9010),$,#9001);"];
      const ds = await D.require('io/import').run(new File([plain.replace(/ENDSEC;\s*END-ISO-10303-21;/, () => extra.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;')], 'plan.ifc'), { format: 'model' }, null, 'Tidhus');
      made.push(ds.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'in the store');
      shell.store.set({ selectedId: ds.id }); shell.activate('rita');
      await waitFor(() => root.querySelector('[data-model-frame] .dm-model-host canvas'), 60000, 'the model drawn');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel));
      q('[data-model-schedule4d-toggle]').click();
      await waitFor(() => q('[data-gantt="1"]'), 60000, 'the chart');
      const bare = (sel) => Array.from(root.querySelectorAll(sel + ' dm-button')).filter((b) => !(b.getAttribute('title') || b.querySelector('button[data-tip]'))).length;
      // The rules: one rule gives the task both storeys' walls, and what is left is told.
      D.require('tests/open-check').schedule(root, 'schedule4d.rules');
      await waitFor(() => q('[data-rule-add]'), 30000, 'the rules');
      assert.equal(q('[data-schedule-left="tasks"]').getAttribute('data-count'), '1');
      const before = Number(q('[data-schedule-left="elements"]').getAttribute('data-count'));
      assert.ok(before >= 4, String(before));
      q('[data-rule-add]').click();
      const field = async (key, value) => { const x = await waitFor(() => q(`[data-schedule-rule="0"] [data-rule-field="${key}"]`), 5000, key); x.value = value; x.dispatchEvent(new Event('change')); };
      await field('task', 'task:0Plan4e000000000000010');
      await waitFor(() => q('[data-rule-takes="0"]'), 5000, 'nothing without a condition');
      const cls = (await waitFor(() => q('[data-schedule-rule="0"] [data-rule-field="cls"]'), 5000, 'class')).options.find((x) => /^IfcWall/.test(x.value)).value;
      await field('cls', cls);
      const takes = await waitFor(() => { const x = q('[data-rule-takes]'); return x && Number(x.getAttribute('data-rule-takes')) >= 2 ? x : null; }, 5000, 'the walls taken');
      assert.equal(takes.getAttribute('data-rule-fresh'), takes.getAttribute('data-rule-takes'));
      assert.equal(bare('[data-schedule-rules]'), 0, 'every button has its tip');
      await waitFor(async () => ((await datasets.ensureOpen(ds.id)).meta.scheduleRules || []).some((r) => r.cls === cls), 5000, 'the rule kept with the model');
      q('[data-rule-mark]').click();
      await waitFor(() => { const x = q('.dm-right [data-model-picked]'); return x && x.getAttribute('data-model-picked') === takes.getAttribute('data-rule-takes'); }, 8000, 'the walls marked');
      q('[data-rules-apply]').click();
      await waitFor(() => root.querySelectorAll('[data-ai-changes] li').length === 1, 20000, 'one step in Ändringar');
      // A schedule waits while steps for one stand there; the difference is told all the same.
      D.require('tests/open-check').schedule(root, 'schedule4d.read');
      const view = await waitFor(() => { const strip = q('[data-schedule-file]'); return strip; }, 5000, 'Läs in tidplan');
      assert.ok(!q('[data-schedule-rules]'), 'one form at a time');
      const pick = D.require('platform/files').pick;
      D.require('platform/files').pick = async () => [new File([mspdi(PLAN())], 'bygget.xml', { type: 'text/xml' })];
      try { view.querySelector('[data-schedule-file-pick]').click(); await waitFor(() => q('[data-schedule-file-diff]'), 10000, 'the difference'); } finally { D.require('platform/files').pick = pick; }
      assert.equal(q('[data-schedule-file-target]').value, '9001', 'the schedule of the same name');
      assert.equal(bare('[data-schedule-file]'), 0, 'every button has its tip');
      q('[data-schedule-file-add]').click();
      await waitFor(() => !q('[data-schedule-file-error]').hidden, 5000, 'the steps waiting are told');
      assert.equal(root.querySelectorAll('[data-ai-changes] li').length, 1);
    } finally {
      root.remove(); D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 240000);
})();

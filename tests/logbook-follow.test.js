// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The logbook that goes on in a new model (P-2006): what is new, gone, of another type or under another GlobalId, another building, events carried over once
 * and only once, what a file from anyone may hold, the section in Bearbeta with the files, a handover whose review starts from the beginning, and with Python two
 * transfers made by the core and read back.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const g = (n) => '0Fol' + String(n).padStart(18, '0'); const SUM = 'ab'.repeat(32);
  const load = () => D.ensure(['ai', 'analysera', 'import', 'export', 'draw', 'share', 'docgen', 'issues'].filter((x) => !D.groups || D.groups.has(x)));
  const errorOf = (fn) => { try { fn(); } catch (err) { return /** @type {Error} */ (err).message; } return ''; };
  const READ = (events = /** @type {any[]} */ ([])) => ({ schema: 'IFC4', old: false, diary: { guid: g(900), name: 'Loggbok' }, plans: {}, names: ['Loggbok'], goal: null, events });
  const part = (n, type = 'Dörr 9', more = {}) => Object.assign({ id: n, guid: g(n), cls: 'IfcDoor', name: 'D' + n, type, storey: 'Plan 1' }, more);
  const PLACES = [{ guid: g(800), cls: 'IFCBUILDING', name: 'Huset' }, { guid: g(801), cls: 'IFCBUILDINGSTOREY', name: 'Plan 1' }, { guid: g(802), cls: 'IFCBUILDINGSTOREY', name: 'Plan 2' }];
  const on = (...ids) => ids.map((n) => ({ id: n, guid: g(n), cls: 'IFCDOOR', name: 'D' + n }));
  const event = (n, more = {}) => Object.assign({ id: n, guid: g(n), ident: '', name: 'Service', about: '', kind: 'MAINTENANCE', day: '2025-05-01', from: '', due: '', done: true, plan: '', parent: '', status: 'COMPLETED', elements: [], documents: [], codes: [], actors: [], amounts: [], approval: null }, more);

  test('follow: what is new, gone and of another type is proposed once, a new GlobalId is followed, and another building gives nothing', async (assert) => {
    await load(); const f = D.require('data/logbook-follow'); const was = [part(1), part(2), part(3), part(4), part(5), part(6, 'Dörr 9', { storey: 'Plan 2' })];
    const now = { parts: [part(1), part(2, 'Dörr 10'), part(30, 'Dörr 9', { name: 'D3' }), part(7), part(8)], places: PLACES, moves: { [g(3)]: g(30) } };
    const got = f.proposals(was, now, READ()); assert.equal(got.shared, 3, 'the renamed one is the same door'); assert.deepEqual(got.list.map((p) => [p.kind, p.type, p.before, p.parts.map((x) => x.id)]), [['INSTALLATION', 'Dörr 9', '', [7, 8]], ['REMOVAL', 'Dörr 9', '', [4, 5, 6]], ['RENOVATION', 'Dörr 10', 'Dörr 9', [2]]]);
    assert.equal(errorOf(() => f.eventsOf(got.list[0], '', now)), t('logbook.follow.err.day'), 'the day is the person\'s to give'); assert.deepEqual(f.eventsOf(got.list[0], '2026-06-01', now)[0].elements, [g(7), g(8)]);
    const [gone] = f.eventsOf(got.list[1], '2026-06-01', now); assert.deepEqual([gone.kind, gone.elements, gone.about], ['REMOVAL', [g(801), g(802)], `D4 (${g(4)}), D5 (${g(5)}), D6 (${g(6)})`], 'on the storeys they stood on, by name and GlobalId');
    const many = f.eventsOf({ kind: 'REMOVAL', cls: 'IfcDoor', type: 'X', before: '', parts: Array.from({ length: 900 }, (_x, i) => part(1000 + i, 'X', { storey: 'Källare' })) }, '2026-06-01', now); assert.ok(many.length > 1 && many.every((e) => e.about.length <= 9000 && e.elements[0] === g(800)) && many.map((e) => e.about).join(', ').split(', ').length === 900, 'none is lost, and an unknown storey is the building');
    // What the diary says already, and what waits among the changes, is not proposed again.
    const told = READ([event(50, { kind: 'INSTALLATION', elements: on(7) }), event(51, { kind: 'REMOVAL', about: gone.about })]); assert.deepEqual(f.proposals(was, now, told).list.map((p) => [p.kind, p.parts.map((x) => x.id)]), [['INSTALLATION', [8]], ['RENOVATION', [2]]]);
    assert.deepEqual(f.proposals(was, now, told, [{ tool: 'assign_phase', ids: [g(8), g(2)], phase: 'new-1' }]).list, []); assert.deepEqual(f.proposals(was, { parts: [part(70), part(71)], places: PLACES }, READ()), { shared: 0, list: [] });
    return 'ok';
  }, 60000);

  test('follow: events are carried over once with what they were done to, what is gone is told by name, and nobody is named', async (assert) => {
    await load(); const f = D.require('data/logbook-follow'); const w = D.require('ai/write-tools'); const was = [part(1), part(2, 'Dörr 9', { storey: 'Plan 2' }), part(3)]; const now = { parts: [part(1), part(30)], places: PLACES, moves: { [g(3)]: g(30) } };
    const paper = (more) => Object.assign({ name: '', identification: '', location: '', sum: '', day: '', until: '', purpose: '' }, more);
    const events = [event(10, { day: '2026-01-02', from: '2026-01-01', elements: on(1, 2, 3), about: 'Smort', documents: [paper({ name: 'p.pdf', identification: 'sha256:' + SUM, sum: SUM }), paper({ name: 'Avtal', location: 'parm/a.pdf', until: '2027-01-01', purpose: 'Garanti' })], actors: [{ name: 'Lås AB', role: 'CONTRACTOR', person: false }, { name: 'Montören AB', role: 'Montör', person: false }, { name: '', role: '', person: true }],
      amounts: [{ name: 'Olja', code: '1', value: 2, unit: 'kg' }, { name: 'Säck', code: '', value: 3, unit: 'bag' }, { name: 'Okänt', code: '', value: null, unit: '' }], codes: [{ system: 'Eget', code: 'A1', name: '', uri: '' }], approval: { name: 'Service 2026-01-02', status: 'Godkänd', day: '2026-01-03' } }),
    event(11, { ident: 'SUSPECTED', kind: 'INSPECTION', day: '2025-01-02', elements: [{ id: 800, guid: 'x', cls: 'IFCBUILDING', name: 'Gamla huset' }] }), event(12, { kind: 'LOGBOOKENTRY', elements: on(2) }), event(13, { day: '' }), event(14, { done: false })];
    const got = f.carry(events, was, now, READ()); assert.deepEqual([got.list.map((x) => x.key), got.had, got.undated], [[g(11), g(10)], 0, 1], 'the earliest first, and the day an element that is gone was entered is left out');
    const e = got.list[1].events; assert.deepEqual([e.identification, got.list[0].events.identification, got.list[0].events.elements, e.elements], [g(10), 'SUSPECTED ' + g(10 + 1), [g(800)], [g(1), g(30), g(802)]]); assert.ok(e.about.startsWith('Smort. Säck 3 bag. ') && e.about.includes(`D2 (${g(2)})`), e.about);
    assert.deepEqual([e.actors, e.amounts, e.documents[1].identification, e.documents[1].location], [[{ name: 'Lås AB', role: 'CONTRACTOR' }, { name: 'Montören AB', userRole: 'Montör' }], [{ name: 'Olja', code: '1', value: 2, unit: 'kg' }], 'parm/a.pdf', '']);
    const { steps, n } = f.fitting(READ(), [], got.list.map((x) => x.events), 200); const cs = w.create('x'); for (const s of steps) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); } assert.equal(n, 2); assert.deepEqual(steps.filter((s) => s.tool === 'set_document').map((s) => [s.args.identification, s.args.valid_until, s.args.purpose]), [['sha256:' + SUM, undefined, undefined], ['parm/a.pdf', '2027-01-01', 'Garanti']]);
    assert.equal(f.fitting(READ(), [], got.list.map((x) => x.events), steps.length - 1).n, 1, 'no event is cut in two');
    // The same again, from the steps that wait, from the new model and from the one after it.
    assert.deepEqual([f.carry(events, was, now, READ(), cs.ops).had, f.carry(events, was, now, READ([event(60, { ident: g(10) }), event(61, { ident: 'SUSPECTED ' + g(11) })])).had, f.carry([event(60, { ident: g(10) })], was, now, READ([event(10)])).had], [2, 2, 1]);
    assert.deepEqual(f.carry([event(20, { ident: g(5) }), event(21, { ident: g(5) })], was, now, READ()).list.map((x) => x.events.identification), [`${g(5)} ${g(20)}`, `${g(5)} ${g(21)}`], 'two of the same point are two events');
    const long = D.require('data/log-steps').all(READ(), [], [{ name: 'x', day: '2026-01-01', about: 'å'.repeat(300) }]); assert.deepEqual([long[0].args.description, long[2].args.attributes.Description.length], [null, 300], 'a long description is written whole');
    const from = f.eventsFrom([null, { guid: 'x' }, { guid: g(1), name: 7, about: 'a\nb', kind: 'move', day: '2026-02-30', elements: [{ guid: g(2) }, { guid: '<b>' }], documents: [{ name: 'a', sum: '../x' }], actors: 'x', amounts: [{ value: '1' }], approval: 3 }]);
    assert.deepEqual([from.length, from[0].name, from[0].about, from[0].kind, from[0].day, from[0].elements.length, from[0].documents[0].sum, from[0].actors, from[0].amounts[0].value, from[0].approval], [1, '', 'a b', 'MOVE', '', 1, '', [], null, null]); assert.deepEqual(f.eventsFrom('x'), []);
    return 'ok';
  }, 60000);

  test('follow: what was done of a plan is entered under the same task in the new plan, by its GlobalId or a name that only one has, else in the diary (P-2178)', async (assert) => {
    await load(); const f = D.require('data/logbook-follow'); const w = D.require('ai/write-tools'); const now = { parts: [part(1)], places: PLACES }; const plan = (n, more = {}) => event(n, Object.assign({ plan: 'MAINTENANCE', done: false, day: '' }, more)); const read = Object.assign(READ([plan(70, { name: 'Smörj lås' }), plan(71, { name: 'Rensa brunn' }), plan(72, { name: 'Rensa brunn' }), plan(73, { name: 'Ny fog', ident: g(43) }), plan(44, { name: 'Måla' })]), { plans: { MAINTENANCE: { id: 9, guid: g(901), name: 'Skötsel' } } });
    const did = (n, name, more = {}) => event(n, Object.assign({ plan: 'MAINTENANCE', parent: g(n + 30), name, elements: on(1) }, more)); const events = [did(20, 'smörj lås'), did(21, 'Rensa brunn'), did(22, 'Fogning', { parent: g(43) }), did(23, 'Okänt'), did(24, 'Smörj lås', { kind: 'INSPECTION' }), event(25, { name: 'Smörj lås', elements: on(1) }), did(44, 'Måla', { parent: '' })];
    const got = f.carry(events, [part(1)], now, read); assert.deepEqual(got.list.map((x) => [x.key, x.events.parent || '', x.task]).sort(), [[g(20), g(70), 'Smörj lås'], [g(21), '', ''], [g(22), g(73), 'Ny fog'], [g(23), '', ''], [g(24), '', ''], [g(25), '', ''], [g(44), g(44), 'Måla']], 'two of the name, another kind and the diary\'s own are left to the diary'); assert.equal(got.had, 0, 'a task that is only planned has not been done');
    const { steps } = f.fitting(read, [], got.list.map((x) => x.events), 200); const cs = w.create('x'); for (const s of steps) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); } assert.deepEqual(steps.filter((s) => s.tool === 'create_task').map((s) => s.args.parent || '').sort(), ['', '', '', '', g(44), g(70), g(73)].sort());
    assert.equal(f.carry(events, [part(1)], now, Object.assign({}, read, { events: read.events.concat(event(90, { plan: 'MAINTENANCE', parent: g(70), ident: g(20) })) })).had, 1, 'once'); const [file] = f.eventsFrom([{ guid: g(20), plan: 'maintenance', parent: g(40), day: '2026-01-01' }]); assert.deepEqual([file.plan, file.parent, f.eventsFrom([{ guid: g(20), parent: '<b>' }])[0].parent], ['MAINTENANCE', g(40), '']);
    return 'ok';
  }, 60000);

  const wallsOf = (text) => [...text.matchAll(/^#(\d+)\s*=\s*IFCWALL(?:STANDARDCASE)?\('([^']+)'/gm)].map((m) => ({ id: Number(m[1]), guid: m[2] }));
  /** A diary with an event on two walls, with a file. @param {number[]} w */
  const DIARY = (w) => [`#9701=IFCWORKSCHEDULE('${g(1)}',$,'Loggbok',$,$,'LOGBOOK','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.ACTUAL.);`, `#9711=IFCTASK('${g(11)}',$,'Putsning','Hela fasaden',$,$,$,'COMPLETED',$,.F.,$,#9721,.MAINTENANCE.);`, "#9721=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2025-05-12T00:00:00',$,1.);",
    `#9731=IFCRELASSIGNSTOCONTROL('${g(31)}',$,$,$,(#9711),$,#9701);`, `#9735=IFCRELASSIGNSTOPROCESS('${g(35)}',$,$,$,(#${w[0]},#${w[1]}),$,#9711,$);`, `#9761=IFCDOCUMENTINFORMATION('sha256:SUMMAN','Intyg',$,$,$,$,$,$,$,$,$,$,$,$,$,$,$);`, `#9763=IFCRELASSOCIATESDOCUMENT('${g(63)}',$,$,$,(#9711),#9761);`];
  /** The house before, with its diary and a file, and after: its second wall under another GlobalId that nothing follows. */
  async function houses(persons = false) {
    const files = D.require('data/log-files'); const plain = D.require('tests/fixtures/ifc').ifcText({ walls: 2, persons }); const walls = wallsOf(plain); const bytes = new TextEncoder().encode('ett intyg'); const sum = await D.require('platform/digest').sha256Hex(bytes);
    const before = plain.replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => DIARY(walls.map((x) => x.id)).join('\n').replace('SUMMAN', sum) + '\nENDSEC;' + gap + 'END-ISO'); const after = plain.replace(`'${walls[1].guid}'`, `'${g(77)}'`);
    const run = async (text, name) => (await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name)).id; const old = await run(before, 'Förra'); const now = await run(after, 'Nya'); await files.put(old, { name: 'intyg.txt', type: 'text/plain', bytes });
    return { old, now, sum, walls, after: new TextEncoder().encode(after) };
  }

  test('follow in Rita: the earlier model chosen, its event with its file and a difference with its day become steps, and what waits is not offered again', async (assert) => {
    await load(); const files = D.require('data/log-files'); const h = await houses(); const ops = /** @type {any[]} */ ([]); let refuse = 'Nej';
    const view = D.require('ui/bearbeta/log-follow').create({ datasetId: () => h.now, ops: () => ops, addAll: async (steps) => { if (refuse) return { refused: { error: refuse } }; for (const s of steps) ops.push(Object.assign({ tool: s.tool }, s.args)); return { refused: null }; } }); document.body.append(view.el); const q = (sel) => /** @type {any} */ (view.el.querySelector(sel));
    try {
      await view.show(await D.require('data/log-events').load(h.after)); assert.ok(q('[data-log-follow-model]') && !q('[data-log-follow-go]')); await view.fromModel(h.old); assert.equal(view.state.error, ''); assert.equal(q('[data-log-follow-shared]').getAttribute('data-log-follow-shared'), '5');
      assert.deepEqual([view.state.events.size, view.state.rows.size, view.el.querySelectorAll('[data-log-follow-event]').length, Array.from(view.el.querySelectorAll('[data-log-follow-change]')).map((x) => x.getAttribute('data-log-follow-change'))], [0, 0, 1, ['INSTALLATION', 'REMOVAL']], 'nothing is chosen beforehand'); assert.equal(await view.go(), false); assert.equal(q('[data-log-follow-error]').textContent, t('logbook.follow.err.none'));
      q('[data-log-follow-event] input').click(); assert.equal(await view.go(), false); assert.ok(q('[data-log-follow-error]').textContent.includes('Nej')); assert.equal((await files.list(h.now)).length, 0, 'a refused one leaves no file'); refuse = '';
      const day = q('[data-log-follow-change="REMOVAL"] [data-log-follow-day]'); day.value = '2026-06-01'; day.dispatchEvent(new Event('change')); assert.equal(q('[data-log-follow-change="REMOVAL"] input[type="checkbox"]').checked, true); q('[data-log-follow-go] button').click(); await new Promise((r) => { const wait = () => (view.state.busy ? setTimeout(wait, 20) : r(null)); setTimeout(wait, 20); }); assert.equal(view.state.error, ''); assert.deepEqual((await files.list(h.now)).map((f) => f.sum), [h.sum]);
      const tasks = ops.filter((op) => op.tool === 'create_task'); assert.deepEqual(tasks.map((op) => [op.predefined_type, op.identification || '']), [['MAINTENANCE', g(11)], ['REMOVAL', '']]); assert.ok(tasks.every((op) => String(op.description).includes(h.walls[1].guid)), 'the wall that is gone by its GlobalId');
      assert.deepEqual([view.el.querySelectorAll('[data-log-follow-event]').length, Array.from(view.el.querySelectorAll('[data-log-follow-change]')).map((x) => x.getAttribute('data-log-follow-change'))], [0, ['INSTALLATION']]); assert.equal(Array.from(view.el.querySelectorAll('dm-button')).filter((x) => !(x.getAttribute('title') || x.querySelector('button[data-tip]'))).length, 0, 'every button has a tip');
      // From the data file of the same logbook: the same events, known by their GlobalIds.
      const logbook = D.require('analysis/logbook'); const L = logbook.build(await logbook.gather(h.old), { name: 'Förra', date: '2026-06-01' }); const data = JSON.stringify(logbook.dataOf(L)); ops.length = 0; await view.fromFile(new File([data], 'loggboken.json')); assert.equal(view.state.error, ''); assert.deepEqual([view.state.found.changes.shared, view.state.found.carried.list.map((x) => x.key)], [5, [g(11)]]);
      const inside = await D.require('ui/bearbeta/log-follow').inside(new Uint8Array(await (await D.require('platform/storage/zip').createZip({ 'Payload documents/intyg.txt': 'ett intyg', 'a.json': '{}' })).arrayBuffer()), new Set([h.sum])); assert.deepEqual(Array.from(inside.values()).map((x) => x.name), ['intyg.txt']);
      await view.fromFile(new File(['{}'], 'x.json')); assert.equal(q('[data-log-follow-error]').textContent, t('logbook.earlier.not')); await view.show(Object.assign(READ(), { old: true })); assert.ok(q('[data-log-follow-old]') && !q('[data-log-follow-file]'));
    } finally { view.destroy(); view.el.remove(); for (const id of [h.old, h.now]) await D.require('data/datasets').remove(id).catch(() => null); }
    return 'ok';
  }, 180000);

  test('handover: the document, the data and the container are chosen, the review forgets what was chosen before, and no name goes along', async (assert) => {
    await load(); const memory = D.require('data/review-memory'); const h = await houses(true); const seen = /** @type {any[]} */ ([]); const real = D.require('ui/share/review').review;
    const ds = await D.require('data/datasets').get(h.old); const ctx = { ui: { button: D.require('ui/basic').button, toast: { show() {} }, dialog: { open: async (/** @type {any} */ o) => { if (o.title !== t('logbook.title')) { const x = o.body.querySelector('[data-review-ifc="persons"]'); seen.push(x ? x.value : '', !!o.body.querySelector('[data-review-memory]')); return seen.length < 5 ? 'back' : false; } document.body.append(o.body); try {
      const box = (sel) => /** @type {any} */ (o.body.querySelector(sel)); for (let i = 0; i < 400 && !box('[data-logbook-missing]'); i++) await new Promise((done) => setTimeout(done, 50)); const sw = box('[data-logbook-handover]'); if (seen.length) { assert.ok(sw.checked && box('[data-logbook-model]').checked, 'back from the review, the box is as it was (D4)'); seen.push('back'); return true; } sw.checked = true; sw.dispatchEvent(new CustomEvent('change'));
      seen.push(Array.from(o.body.querySelectorAll('[data-logbook-format]')).filter((/** @type {any} */ x) => x.checked).map((x) => x.getAttribute('data-logbook-format')), box('[data-logbook-model]').checked); return true; } finally { o.body.remove(); } } } },
      shell: { log() {}, activate: async () => null }, store: { get: () => ({ datasets: [ds], trash: [] }), set() {} }, services: { exporter: D.require('io/export'), files: { safeName: (n, x) => `${n}.${x}`, download() {} } } };
    try {
      await memory.keep(h.old, { kind: 'logbook' }, { at: '2026-01-01', version: '', salt: 'aa', choices: { 'ifc:persons': { choice: 'keep', version: '' } }, known: {}, standIns: {}, codes: {} });
      assert.equal(await D.require('ui/share/logbook').create(ctx, ds), null); assert.deepEqual(seen, [['docx', 'json', 'icdd'], true, 'hash', false, 'back', 'hash', false], 'the choice remembered is not used'); assert.equal(D.require('ui/share/review').review, real);
      const entry = await memory.find(h.old, { kind: 'logbook' }); assert.equal(entry.choices['ifc:persons'].choice, 'keep', 'and is left as it was for the next ordinary one');
    } finally { await memory.forget(h.old, { kind: 'logbook' }).catch(() => null); for (const id of [h.old, h.now]) await D.require('data/datasets').remove(id).catch(() => null); }
    return 'ok';
  }, 180000);

  test('follow: the core writes the events in the new model and in the one after it, once each', async (assert) => {
    await load(); await D.ensure(['engines']); const catalog = D.require('engines/python/catalog');
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const f = D.require('data/logbook-follow'); const events = D.require('data/log-events'); const w = D.require('ai/write-tools'); const h = await houses(); let next = '';
    try {
      await D.require('data/python-bridge').bridge.start(); const file = await D.require('data/model').original(h.old); const was = await f.gather(h.old); const now = await f.gather(h.now); const read = await events.load(h.after); const had = await events.load(file.bytes); const carried = f.carry(events.done(had), was.parts, now, read); const changes = f.proposals(was.parts, now, read);
      const list = carried.list.map((x) => x.events).concat(changes.list.flatMap((p) => f.eventsOf(p, '2026-06-01', now))); const { steps, n } = f.fitting(read, [], list, 200); assert.equal(n, 3); const cs = w.create(h.now); for (const s of steps) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); }
      const res = await D.require('data/ifc-ops').previewChangeset(h.now, w.toWheel(cs)); assert.deepEqual((res.report.findings || []).filter((x) => x.level === 'error'), []); const back = await events.load(res.bytes); const done = events.done(back);
      assert.deepEqual(done.map((e) => [e.kind, e.day, e.ident]).sort(), [['INSTALLATION', '2026-06-01', ''], ['MAINTENANCE', '2025-05-12', g(11)], ['REMOVAL', '2026-06-01', '']]); const old = done.find((e) => e.ident); assert.ok(old.about.startsWith('Hela fasaden') && old.about.includes(h.walls[1].guid) && old.about.length > 60, old.about); assert.deepEqual([old.elements[0].guid, old.documents[0].sum], [h.walls[0].guid, h.sum]);
      next = (await D.require('io/import').run(new File([res.bytes], 'tredje.ifc'), { format: 'model' }, null, 'Tredje')).id; const third = await f.gather(next); assert.deepEqual([f.carry(events.done(had), was.parts, third, back).list.length, f.carry(done, now.parts, third, back).list.length, f.proposals(was.parts, third, back).list], [0, 0, []], 'nothing twice');
      assert.equal(f.carry(done, now.parts, now, read).list.find((x) => x.event.ident).key, g(11), 'the GlobalId it had first goes with it');
    } finally { for (const id of [h.old, h.now, next].filter(Boolean)) await D.require('data/datasets').remove(id).catch(() => null); }
    return 'ok';
  }, 300000);
})();

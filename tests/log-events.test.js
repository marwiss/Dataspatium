// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The building's diary in the model (P-2001): data/log-events' reading of hand-written files in IFC4, IFC 4.3 and IFC2X3, data/log-steps' steps checked
 * by the write tools and, with Python, made by the core and read back, the files beside the model (data/log-files) in the review before sharing,
 * the strip in Bearbeta, and Faser and Tidplan without the diary.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const fixture = D.require('tests/strip-fixture');
  const g = (n) => '0Log' + String(n).padStart(18, '0');
  const G = (n) => `'${g(n)}'`;
  const SUM = 'ab'.repeat(32);
  const file = (list, schema) => new TextEncoder().encode(['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('t.ifc','2026-12-24T00:00:00',(''),(''),'','','');", `FILE_SCHEMA(('${schema}'));`, 'ENDSEC;', 'DATA;'].concat(list, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n'));
  /** A diary with an inspection and a repair, a waste plan with gypsum done under its task, and a building schedule. @param {number} wall @param {string} [inspection] the inspection's ObjectType and PredefinedType */
  const LOG = (wall, inspection = "'INSPECTION',$,$,'COMPLETED',$,.F.,$,#9721,.USERDEFINED.") => [
    `#9701=IFCWORKSCHEDULE(${G(1)},$,'Journal',$,$,'LOGBOOK','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.ACTUAL.);`,
    `#9702=IFCWORKSCHEDULE(${G(2)},$,'Rivningsavfall',$,$,'WASTE','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.PLANNED.);`,
    `#9703=IFCWORKSCHEDULE(${G(3)},$,'Loggbok',$,$,'T1','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.ACTUAL.);`,
    `#9711=IFCTASK(${G(11)},$,'<b>Bes\\X\\F6k</b>','Tak & fasad',${inspection});`,
    `#9712=IFCTASK(${G(12)},$,'Lagning',$,$,$,$,'COMPLETED',$,.F.,$,#9722,.MAINTENANCE.);`, `#9713=IFCTASK(${G(13)},$,'Utan dag',$,'DAMAGE',$,$,$,$,.F.,$,#9723,.USERDEFINED.);`,
    `#9714=IFCTASK(${G(14)},$,'Gips',$,$,$,$,$,$,.F.,$,#9724,.DISPOSAL.);`, `#9715=IFCTASK(${G(15)},$,'Gips h\\X\\E4mtad',$,$,$,$,'COMPLETED',$,.F.,$,#9725,.DISPOSAL.);`,
    `#9716=IFCTASK(${G(16)},$,'Stomme i annan tidplan',$,$,$,$,'COMPLETED',$,.F.,$,#9721,.CONSTRUCTION.);`,
    "#9721=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2026-05-10T00:00:00','2026-05-12T23:59:59',$,1.);", "#9722=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2026-06-01T23:59:59',$,1.);",
    "#9723=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2026-02-31T00:00:00',$,$);", "#9724=IFCTASKTIME($,$,$,$,$,'2026-07-01T00:00:00','2026-07-02T00:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);", "#9725=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2026-07-03T00:00:00',$,1.);",
    `#9731=IFCRELASSIGNSTOCONTROL(${G(31)},$,$,$,(#9711,#9712,#9713),$,#9701);`, `#9732=IFCRELASSIGNSTOCONTROL(${G(32)},$,$,$,(#9714),$,#9702);`, `#9733=IFCRELASSIGNSTOCONTROL(${G(33)},$,$,$,(#9716),$,#9703);`,
    `#9734=IFCRELNESTS(${G(34)},$,$,$,#9714,(#9715));`, `#9735=IFCRELASSIGNSTOPROCESS(${G(35)},$,$,$,(#${wall}),$,#9711,$);`, `#9736=IFCRELASSIGNSTOPROCESS(${G(36)},$,$,$,(#9741,#9742,#9743,#${wall}),$,#9715,$);`,
    `#9741=IFCCONSTRUCTIONMATERIALRESOURCE(${G(41)},$,'Gips',$,$,'17 08 02',$,$,$,#9744,$);`, `#9742=IFCCONSTRUCTIONMATERIALRESOURCE(${G(42)},$,'Virke',$,$,$,$,$,$,#9745,$);`, `#9743=IFCCONSTRUCTIONMATERIALRESOURCE(${G(43)},$,'Asfalt',$,$,$,$,$,$,#9746,$);`,
    "#9744=IFCQUANTITYWEIGHT('BaseQuantity',$,#9747,0.87,$);", "#9745=IFCQUANTITYVOLUME('BaseQuantity',$,#9748,1200.,$);", "#9746=IFCQUANTITYWEIGHT('BaseQuantity',$,#9749,3.,$);",
    '#9747=IFCSIUNIT(*,.MASSUNIT.,.MEGA.,.GRAM.);', '#9748=IFCSIUNIT(*,.VOLUMEUNIT.,.DECI.,.CUBIC_METRE.);', "#9749=IFCCONVERSIONBASEDUNIT(#9750,.MASSUNIT.,'pound',#9751);", '#9750=IFCDIMENSIONALEXPONENTS(0,1,0,0,0,0,0);', '#9751=IFCMEASUREWITHUNIT(IFCMASSMEASURE(0.454),#9747);',
    `#9761=IFCDOCUMENTINFORMATION('sha256:${SUM}','V\\X\\E5gsedel',$,$,$,$,$,$,#9774,$,'2026-07-03T00:00:00',$,$,$,'2031-07-03',$,$);`, "#9762=IFCDOCUMENTREFERENCE('https://example.org/p1','P1','Protokoll',$,$);",
    `#9763=IFCRELASSOCIATESDOCUMENT(${G(63)},$,$,$,(#9715),#9761);`, `#9764=IFCRELASSOCIATESDOCUMENT(${G(64)},$,$,$,(#9711),#9762);`,
    "#9771=IFCORGANIZATION($,'Mottagare AB',$,$,$);", `#9772=IFCACTOR(${G(72)},$,'M',$,$,#9771);`, "#9773=IFCACTORROLE(.USERDEFINED.,'Avfallsmottagare',$);", "#9774=IFCPERSON($,'Persson','Pella',$,$,$,$,$);", `#9775=IFCACTOR(${G(75)},$,'Pella Persson',$,$,#9774);`,
    `#9776=IFCRELASSIGNSTOACTOR(${G(76)},$,$,$,(#9715),$,#9772,#9773);`, `#9777=IFCRELASSIGNSTOACTOR(${G(77)},$,$,$,(#9711),$,#9775,$);`,
    "#9781=IFCCLASSIFICATION($,$,$,'Avfallskoder',$,$,$);", "#9782=IFCCLASSIFICATIONREFERENCE($,'17','Bygg',#9781,$,$);", "#9783=IFCCLASSIFICATIONREFERENCE($,'17 08 02','Gips',#9782,$,$);", `#9784=IFCRELASSOCIATESCLASSIFICATION(${G(84)},$,$,$,(#9715),#9783);`,
    "#9791=IFCAPPROVAL($,'OVK',$,'2026-05-13T00:00:00','Approved',$,$,$,$);", `#9792=IFCRELASSOCIATESAPPROVAL(${G(92)},$,$,$,(#9711),#9791);`];
  const WALL = `#1=IFCWALL(${G(100)},$,'V1',$,$,$,$,$,$);`;

  test('log events: the diary and what was done of the plans, known by identification and type, with days, elements, documents, codes, quantities and approval', async (assert) => {
    await D.ensure(['bearbeta']); const log = D.require('data/log-events');
    for (const [schema, inspection] of [['IFC4', undefined], ['IFC4X3_ADD2', "$,$,$,'COMPLETED',$,.F.,$,#9721,.INSPECTION."]]) {
      const got = await log.load(file([WALL].concat(LOG(1, /** @type {any} */ (inspection))), /** @type {string} */ (schema)));
      assert.deepEqual([got.schema, got.old, got.diary, got.plans.WASTE.guid, got.names], [schema, false, { id: 9701, guid: g(1), name: 'Journal' }, g(2), ['Journal', 'Rivningsavfall', 'Loggbok']]);
      assert.deepEqual(got.events.map((e) => [e.name, e.kind, e.from, e.day, e.due, e.done, e.plan]), [['Gips hämtad', 'DISPOSAL', '', '2026-07-03', '', true, 'WASTE'], ['Lagning', 'MAINTENANCE', '', '2026-06-01', '', true, ''],
        ['<b>Besök</b>', 'INSPECTION', '2026-05-10', '2026-05-12', '', true, ''], ['Gips', 'DISPOSAL', '', '', '2026-07-02', false, 'WASTE'], ['Utan dag', 'DAMAGE', '', '', '', true, '']], schema + ': the latest first, a day that does not exist is none, and another schedule\'s tasks are left');
      const [gips, , visit] = got.events;
      assert.deepEqual([gips.parent, visit.about, visit.elements], [g(14), 'Tak & fasad', [{ id: 1, guid: g(100), cls: 'IFCWALL', name: 'V1' }]]);
      assert.deepEqual(gips.amounts, [{ name: 'Gips', code: '17 08 02', value: 870, unit: 'kg' }, { name: 'Virke', code: '', value: 1.2, unit: 'm³' }, { name: 'Asfalt', code: '', value: 3, unit: 'pound' }], 'in the measure\'s own unit, or as it is written');
      assert.deepEqual(gips.elements.map((x) => x.id), [1], 'a material used is no element');
      assert.deepEqual(gips.documents, [{ name: 'Vågsedel', identification: 'sha256:' + SUM, location: '', sum: SUM, day: '2026-07-03', until: '2031-07-03', purpose: '' }]);
      assert.deepEqual([visit.documents[0].location, visit.documents[0].sum, visit.approval], ['https://example.org/p1', '', { name: 'OVK', status: 'Approved', day: '2026-05-13' }]);
      assert.deepEqual([gips.actors, gips.codes], [[{ name: 'Mottagare AB', role: 'Avfallsmottagare', person: false }], [{ code: '17 08 02', name: 'Gips', system: 'Avfallskoder', uri: '' }]]);
      assert.deepEqual(visit.actors, [{ name: '', role: '', person: true }], 'a person has no name here');
      assert.ok(!/Pella|Persson/.test(JSON.stringify(got)), 'nor anywhere else');
      assert.deepEqual([log.of(got, g(100)).length, log.of(got, 1).length, log.of(got, '').length, log.done(got).length], [2, 2, 0, 4]);
    }
    const old = await log.load(file([`#5=IFCWORKSCHEDULE(${G(5)},$,'Loggbok',$,$,'LOGBOOK',#6,$,$,$,$,#6,$,.ACTUAL.,$);`, `#7=IFCTASK(${G(7)},$,'Lagning',$,$,'1','COMPLETED',$,.F.,$);`, `#8=IFCRELASSIGNSTOCONTROL(${G(8)},$,$,$,(#7),$,#5);`], 'IFC2X3'));
    assert.deepEqual([old.old, old.events.map((e) => [e.name, e.day])], [true, [['Lagning', '']]]);
    assert.deepEqual([log.roleOf({ identification: ' logbook ', predefined_type: 'ACTUAL' }), log.roleOf({ identification: 'LOGBOOK', type: 'PLANNED' }), log.roleOf({ name: 'Loggbok', type: 'ACTUAL' }), log.roleOf({ identification: 'WASTE', type: 'PLANNED' })], ['LOGBOOK', '', '', 'WASTE']);
    assert.deepEqual([log.kindText('INSPECTION'), log.kindText('DAMAGE'), log.kindText('OWN'), log.kindText('')], [t('model.phase.type.INSPECTION'), t('logbook.event.kind.DAMAGE'), 'OWN', t('logbook.event.kind.none')]);
    return 'ok';
  }, 60000);

  const EVENT = { name: 'Besiktning', about: 'Utan anmärkning', kind: 'INSPECTION', day: '2026-05-12', from: '2026-05-10', documents: [{ name: 'Protokoll', sum: SUM, day: '2026-05-13' }, { name: 'Ritning', identification: 'R1', location: 'https://example.org/r1' }],
    actors: [{ name: 'Besiktning AB', userRole: 'Besiktningsorgan' }], codes: [{ system: 'Avfallskoder', code: '17 08 02', name: 'Gips' }], amounts: [{ name: 'Gips', code: '17 08 02', value: 870, unit: 'kg' }], approval: { status: 'Approved' } };

  test('log steps: an event becomes the core\'s own steps, with the diary first when there is none, and the write tools take them', async (assert) => {
    await D.ensure(['ai']); const steps = D.require('data/log-steps'); const w = D.require('ai/write-tools');
    const none = { schema: 'IFC4', old: false, diary: null, plans: {}, names: [t('logbook.diary')], events: [] };
    const many = Array.from({ length: 501 }, (_x, i) => i + 1);
    const list = steps.all(none, [], [Object.assign({ elements: many }, EVENT), { name: 'Service', kind: 'MAINTENANCE', day: '2026-06-01', elements: [5, 5] }]);
    assert.deepEqual(list[0], { tool: 'create_work_schedule', args: { name: t('logbook.diary') + ' 2', identification: 'LOGBOOK', predefined_type: 'ACTUAL' } }, 'under a name the model does not have');
    assert.deepEqual(list.map((s) => s.tool).slice(1, 6), ['create_task', 'set_task_time', 'set_entity_attributes', 'assign_phase', 'assign_phase']);
    assert.deepEqual(list[3].args, { id: 'new-2', attributes: { Status: 'COMPLETED', PredefinedType: { enum: 'USERDEFINED' }, ObjectType: 'INSPECTION' } }, 'IFC4 has no type of the kind');
    assert.deepEqual([list[1].args.predefined_type, steps.event(Object.assign({ schema: 'IFC4X3_ADD2', schedule: 'x' }, EVENT))[0].args.predefined_type], [null, 'INSPECTION']);
    const second = list.slice(-4); assert.deepEqual([second[0].args.schedule, second[1].args.task, second[3].args], ['new-1', 'new-4', { ids: [5], phase: 'new-4' }], 'after the diary, the first event and its quantity');
    const cs = w.create('log'); const put = (all) => { for (const s of all) { const out = w.call(cs, s.tool, w.rebase(s.args, 0)); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); } };
    put(list); assert.equal(cs.refs, 4, 'the refs are counted as the core does');
    // The diary waits in Ändringar: the next event names it, and is counted from its own first step.
    const later = steps.all(none, cs.ops, [{ name: 'Målning', day: '2026-06-02' }]); assert.deepEqual([later[0].tool, later[0].args.schedule, later[1].args.task], ['create_task', t('logbook.diary') + ' 2', 'new-1']);
    const has = Object.assign({}, none, { diary: { id: 1, guid: g(1), name: 'Journal' } });
    assert.equal(steps.all(has, [], [{ name: 'Målning', day: '2026-06-02' }])[0].args.schedule, g(1));
    const under = steps.all(none, [], [{ name: 'Gips hämtad', kind: 'DISPOSAL', day: '2026-07-03', parent: g(14) }]); assert.deepEqual([under[0].tool, under[0].args.parent, 'schedule' in under[0].args], ['create_task', g(14), false], 'done of a plan, under its task');
    const why = (o, read = has) => { try { steps.all(read, [], [Object.assign({ name: 'X', day: '2026-06-02' }, o)]); return ''; } catch (err) { return /** @type {Error} */ (err).message; } };
    assert.deepEqual([why({ name: ' ' }), why({ day: '2026-02-31' }), why({ day: '' }), why({ from: '2026-06-03' }), why({}, Object.assign({}, has, { old: true }))], ['name', 'day', 'day', 'order', 'old'].map((k) => t('logbook.event.err.' + k)));
    return 'ok';
  }, 60000);

  test('log steps: the core makes the event of the steps without errors, and it is read back as it was given', async (assert) => {
    await D.ensure(['ai', 'import', 'engines']); const catalog = D.require('engines/python/catalog');
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const steps = D.require('data/log-steps'); const log = D.require('data/log-events'); const w = D.require('ai/write-tools'); const ifcOps = D.require('data/ifc-ops'); const model = D.require('data/model'); const datasets = D.require('data/datasets'); const bridge = D.require('data/python-bridge').bridge;
    const meta = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Loggprov');
    try {
      await bridge.start();
      const wall = (await model.rowsOf(meta.id, "select guid from data where lower(typ) like 'ifcwall%' limit 1"))[0].guid;
      const read = await log.load((await model.original(meta.id)).bytes); assert.ok(!read.diary, 'none yet');
      const cs = w.create(meta.id);
      for (const s of steps.all(read, [], [Object.assign({ elements: [wall] }, EVENT)])) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); }
      const res = await ifcOps.previewChangeset(meta.id, w.toWheel(cs));
      assert.deepEqual((res.report.findings || []).filter((f) => f.level === 'error'), []);
      const got = await log.load(res.bytes); const e = got.events[0];
      assert.deepEqual([got.diary && got.diary.name, got.events.length, e.name, e.about, e.kind, e.from, e.day, e.status], [t('logbook.diary'), 1, 'Besiktning', 'Utan anmärkning', 'INSPECTION', '2026-05-10', '2026-05-12', 'COMPLETED']);
      assert.deepEqual([e.elements.map((x) => x.guid), e.amounts, e.codes.map((x) => [x.system, x.code]), e.actors, e.approval], [[wall], [{ name: 'Gips', code: '17 08 02', value: 870, unit: 'kg' }], [['Avfallskoder', '17 08 02']], [{ name: 'Besiktning AB', role: 'Besiktningsorgan', person: false }], { name: 'Besiktning 2026-05-12', status: 'Approved', day: '2026-05-12' }]);
      assert.deepEqual(e.documents.map((x) => [x.name, x.sum, x.location, x.day]).sort(), [['Protokoll', SUM, '', '2026-05-13'], ['Ritning', '', 'https://example.org/r1', '']]);
    } finally { await datasets.remove(meta.id).catch(() => null); }
    return 'ok';
  }, 240000);

  test('log files: a photo of the diary is kept without where it was taken, stays through an undo, and the review before sharing names it and can leave it out', async (assert) => {
    await D.ensure(['import', 'bearbeta', 'dela']); const files = D.require('data/log-files'); const share = D.require('data/share-scan'); const datasets = D.require('data/datasets'); const exif = D.require('data/exif'); const made = [];
    try {
      const c = document.createElement('canvas'); c.width = c.height = 8; c.getContext('2d').fillRect(0, 0, 8, 8);
      const photo = exif.insertApp1(new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg'))).arrayBuffer()), exif.buildApp1({ lat: 59.5, lon: 17.5 }));
      const meta = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Bilagor'); made.push(meta.id);
      const part = async () => (await share.inspect(meta.id)).parts.find((p) => p.id === 'logbookfiles');
      assert.deepEqual([await files.list(meta.id), await files.get(meta.id, SUM), await part()], [[], null, undefined]);
      const one = await files.put(meta.id, { name: 'tak.jpg', type: 'image/jpeg', bytes: photo });
      const kept = await files.get(meta.id, one.sum); assert.ok(kept && kept.bytes.length < photo.length && !(exif.parse(kept.bytes) || {}).lat, 'no position');
      assert.equal(one.sum, await D.require('platform/digest').sha256Hex(kept.bytes), 'the sum is of the file kept');
      await files.put(meta.id, { name: 'samma.jpg', bytes: photo }); assert.deepEqual((await files.list(meta.id)).map((f) => f.name), ['tak.jpg'], 'the same file once');
      const p = await part(); assert.deepEqual([p.count, p.names, p.choices, p.start], [1, ['tak.jpg'], ['keep', 'remove'], 'keep']);
      await files.put(meta.id, { name: 'pella.persson@example.org.pdf', type: 'application/pdf', bytes: new Uint8Array([37, 80, 68, 70]) });
      const q = await part(); assert.deepEqual([q.count, q.names[0], q.start], [2, 'pella.persson@example.org.pdf', 'remove']);
      assert.ok(share.changes({ logbookfiles: true }));
      const copy = async (tr) => { const x = await datasets.importBytes(await share.copy(meta.id, tr), { name: 'Kopia' }, { quiet: true }); made.push(x.id); return (await files.list(x.id)).length; };
      assert.deepEqual([await copy({ logbookfiles: true }), await copy({})], [0, 2], 'left out, or along');
      const before = await (await datasets.ensureOpen(meta.id)).engine.export(); await files.remove(meta.id, (await files.list(meta.id))[0].sum);
      await datasets.replaceBytes(meta.id, before, { action: 'restore', description: 'x' }); assert.equal((await files.list(meta.id)).length, 1, 'those there are now');
      let said = ''; try { await files.put(meta.id, { name: 'stor.bin', bytes: /** @type {any} */ ({ byteLength: files.MOST + 1 }) }); } catch (err) { said = /** @type {Error} */ (err).message; }
      assert.equal(said, t('logbook.files.err.large', { name: 'stor.bin', n: 50 }));
    } finally { for (const id of made) await datasets.remove(id).catch(() => null); }
    return 'ok';
  }, 60000);

  test('logbook parts: each has its say, and one that fails is said and takes no other with it', async (assert) => {
    await D.ensure(['analysera']); const parts = D.require('analysis/logbook-parts'); const own = (id, gather) => ({ id, gather, tables: (x) => [x], text: () => [id], missing: () => [] });
    const list = [own('a', (m, e) => [m, e.events.length]), own('b', () => { throw new Error('trasig'); }), own('c', async () => 3)]; const got = await parts.gather('m', { events: [1] }, list);
    assert.deepEqual(got, [{ id: 'a', x: ['m', 1], error: '' }, { id: 'b', x: null, error: 'trasig' }, { id: 'c', x: 3, error: '' }]);
    assert.deepEqual([parts.say(got, 'tables', list), parts.say(got, 'text', list), parts.say(got, 'missing', list), parts.data(got, list), parts.say(undefined, 'text', list)], [[['m', 1], 3], ['a', 'c'], [{ code: 'part', n: 1, examples: ['trasig'] }], { a: ['m', 1], c: 3 }, []]);
    return 'ok';
  });

  test('logbook: the strip in Bearbeta lists what has been done, a row marks its elements, and Tidplan and Faser are without the diary', async (assert) => {
    await fixture.open('logbook', async ({ root, q, id, bare }) => {
      assert.equal(q('[data-model-logbook-toggle]').getAttribute('pressed'), 'true');
      assert.deepEqual(Array.from(root.querySelectorAll('[data-logbook-event]')).map((x) => x.getAttribute('data-logbook-event')), [g(15), g(12), g(11), g(13)]);
      assert.equal(root.querySelectorAll('[data-logbook-events] thead th').length, 5, 'the heads of the columns');
      const own = root.querySelector('[data-logbook-events]').parentElement; own.style.width = '200px'; assert.ok(own.scrollWidth > own.clientWidth && getComputedStyle(own).overflowX === 'auto', 'the table scrolls by itself, not the whole logbook'); own.style.width = '';
      const row = q(`[data-logbook-event="${g(11)}"]`); assert.ok(row.textContent.includes('<b>Besök</b>') && !row.querySelector('b') && row.textContent.includes('2026-05-10 – 2026-05-12') && row.textContent.includes('Protokoll'), row.textContent);
      assert.equal(bare('[data-logbook]'), 0, 'every button has its tip');
      row.querySelector('button').click(); assert.equal(row.getAttribute('aria-current'), 'true');
      await fixture.waitFor(() => q('.dm-right [data-record-card="9711"]'), 60000, 'the event in the inspector');
      const phases = await D.require('data/model-drawings').phasesOf(id); assert.ok(phases.some((p) => p.name === 'Stomme') && !phases.some((p) => /Lagning|Gips|Besök|Utan dag/.test(p.name)), JSON.stringify(phases.map((p) => p.name)));
      q('[data-model-schedule4d-toggle]').click(); await fixture.waitFor(() => q('[data-gantt]'), 60000, 'Tidplan in its place'); assert.ok(!q('[data-logbook]'));
      assert.equal(q('[data-schedule4d-choose]').value, '9001', 'the first that is not the diary');
    }, { more: (walls) => LOG(walls[0]), ready: '[data-logbook-events="4"]' });
    return 'ok';
  }, 120000);

  test('faser: beside a diary the schedule a phase goes in is always named, and what the diary holds is no phase', async (assert) => {
    await D.ensure(['ai']); const panel = D.require('ui/bearbeta/phases-panel'); const w = D.require('ai/write-tools'); const ifcOps = D.require('data/ifc-ops'); const was = ifcOps.phasesOf;
    const diary = { id: g(1), name: 'Journal', identification: 'LOGBOOK', predefined_type: 'ACTUAL' }; const own = { id: g(2), name: 'Ombyggnad', identification: null, predefined_type: 'PLANNED' };
    const phase = (n, schedule) => ({ id: g(n), name: 'P' + n, predefined_type: 'CONSTRUCTION', schedule: schedule.id, elements: [] });
    try {
      const seen = [];
      for (const schedules of [[], [own], [diary], [diary, own], [diary, own, { id: g(3), name: 'Tak' }]]) {
        ifcOps.phasesOf = async () => ({ schedules, phases: schedules.map((x, i) => phase(20 + i, x)), elements: {} });
        const cs = w.create('faser'); const p = panel.create({ datasetId: 'faser', picked: () => [], add: (name, args) => w.call(cs, name, args), pending: () => cs.ops });
        await fixture.waitFor(() => !p.state.loading, 5000, 'the panel');
        for (const name of ['Etapp 1', 'Etapp 2']) { p.state.form.name = name; assert.equal(await p.make(), true, p.state.error); }
        seen.push([cs.ops.map((op) => op.schedule), p.el.querySelectorAll('[data-model-phase-pending="false"]').length]); p.destroy();
      }
      const made = t('model.phases.title'); assert.deepEqual(seen, [[[made, null], 0], [[null, null], 1], [[made, made], 0], [['Ombyggnad', 'Ombyggnad'], 1], [[null, null], 2]]);
    } finally { ifcOps.phasesOf = was; }
    return 'ok';
  }, 60000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Whether a model is ready for the building's logbook (P-2008): a right and a wrong case of every check, what there is nothing to try on never said to have
 * passed, the card in Kontrollera, and the app's IDS files for the logbook and the demolition, by country, against the schema's names and on a right and a wrong
 * model, with Python by IfcOpenShell's own check too.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const g = (n) => '0Red' + String(n).padStart(18, '0');
  const event = (n, more) => Object.assign({ id: n, guid: g(n), ident: '', name: 'Asbest', about: '', kind: 'DISPOSAL', day: '', from: '', due: '', done: false, plan: 'WASTE', parent: '', status: '', elements: [], documents: [], codes: [], actors: [], amounts: [], approval: null }, more);
  const NONE = () => ({ schema: 'IFC4', old: false, diary: null, plans: {}, names: [], goal: null, events: /** @type {any[]} */ ([]) });
  const load = () => D.ensure(['draw', 'kontrollera', 'analysera', 'import']);
  const FILES = { 'Dataspatium_Loggbok.ids': [5, [0, 1, 2, 3]], 'FI-Dataspatium_Loggbok.ids': [6, [0, 1, 2, 3, 5]], 'FI-Dataspatium_Rivningsmaterial.ids': [4, [0, 1, 2, 3]], 'SE-Dataspatium_Avfallshantering.ids': [12, [0, 2, 8, 10, 11]] };

  /** A few facts as a file: one that has all the IDS files ask for, or one that lacks them. @param {boolean} good */
  function facts(good) {
    const when = "'2026-01-01T00:00:00'"; const set = (n, name, on, props) => [`#${n}=IFCPROPERTYSET('${g(n)}',$,'${name}',$,(${props}));`, `#${n + 1}=IFCRELDEFINESBYPROPERTIES('${g(n + 1)}',$,$,$,(${on}),#${n});`];
    const lines = [`#1=IFCPROJECT('${g(1)}',$,'P',$,$,$,$,$,#2);`, '#2=IFCUNITASSIGNMENT((#3,#4));', '#3=IFCSIUNIT(*,.MASSUNIT.,.KILO.,.GRAM.);', '#4=IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.);', `#5=IFCBUILDING('${g(5)}',$,'Hus',$,$,$,$,$,.ELEMENT.,$,$,$);`, `#6=IFCWALL('${g(6)}',$,'W',$,$,$,$,$,$);`,
      "#7=IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('DEMOLISH')),$);", ...set(8, 'Pset_WallCommon', '#6', '#7'), `#10=IFCTASK('${g(10)}',$,${good ? "'Rivning','Allt'" : '$,$'},$,$,$,'COMPLETED',$,.F.,$,${good ? '#13' : '$'},${good ? '.DISPOSAL.' : '.NOTDEFINED.'});`,
      `#11=IFCTASK('${g(11)}',$,'Trapp','Allt',$,$,$,$,$,.F.,$,$,.DISPOSAL.);`, `#12=IFCCONSTRUCTIONMATERIALRESOURCE('${g(12)}',$,'Betong',$,$,'17 01 01',$,$,$,${good ? '#22' : '$'},$);`, `#15=IFCACTOR('${g(15)}',$,$,$,$,#16);`, "#16=IFCORGANIZATION($,'Bolaget',$,$,$);",
      `#17=IFCDOCUMENTINFORMATION('P1','Protokoll',$,$,$,$,$,$,$,$,${good ? when : '$'},$,$,$,$,$,$);`];
    return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION((''),'2;1');", "FILE_NAME('t.ifc','2026-12-24T00:00:00',(''),(''),'','','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', ...lines, ...(good ? [`#13=IFCTASKTIMERECURRING($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,${when},$,$,#14);`,
      '#14=IFCRECURRENCEPATTERN(.YEARLY_BY_DAY_OF_MONTH.,$,$,$,$,$,$,$);', `#18=IFCWORKSCHEDULE('${g(18)}',$,'Loggbok',$,$,'LOGBOOK',${when},$,$,$,$,${when},$,.ACTUAL.);`, "#19=IFCPROPERTYSINGLEVALUE('BuildingID',$,IFCIDENTIFIER('1'),$);", "#20=IFCPROPERTYSINGLEVALUE('YearOfConstruction',$,IFCLABEL('1950'),$);",
      ...set(23, 'Pset_BuildingCommon', '#5', '#19,#20'), "#21=IFCQUANTITYVOLUME('NetVolume',$,$,2.,$);", "#22=IFCQUANTITYWEIGHT('NetWeight',$,$,4800.,$);", `#25=IFCELEMENTQUANTITY('${g(25)}',$,'Qto_WallBaseQuantities',$,$,(#21,#22));`, `#26=IFCRELDEFINESBYPROPERTIES('${g(26)}',$,$,$,(#6),#25);`,
      "#27=IFCMATERIAL('Betong',$,'concrete');", `#28=IFCRELASSOCIATESMATERIAL('${g(28)}',$,$,$,(#6),#27);`, "#29=IFCCLASSIFICATION($,$,$,'Avfallsf\\X2\\00F6\\X0\\rordningen bilaga 3',$,$,$);", "#30=IFCCLASSIFICATIONREFERENCE($,'17 01 01','Betong',#29,$,$);",
      `#31=IFCRELASSOCIATESCLASSIFICATION('${g(31)}',$,$,$,(#10,#11),#30);`] : []), 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
  }

  test('logbook check: a right and a wrong case of every check, and what there is nothing to try on is not said to have passed', async (assert) => {
    await load(); const c = D.require('analysis/logbook-check'); const { SYSTEMS, ROLES } = D.require('data/waste-log'); const cls = (kind, code) => ({ code, name: code, system: SYSTEMS[kind].system, uri: '' });
    const status = (raw) => Object.fromEntries(c.resultOf(raw).checks.map((x) => [x.id, x.status])); const wall = (id) => ({ id, guid: g(id), cls: 'IFCWALL', name: 'V' + id }); const gone = (id) => ({ id, typ: 'IfcWall', namn: 'V' + id, guid: g(id) });
    const empty = c.compute(NONE(), [], '2026-12-24'); const none = status(empty); assert.equal(none.L01, 'fail'); assert.ok(Object.keys(none).filter((k) => k !== 'L01').every((k) => none[k] === 'unread'), JSON.stringify(none)); assert.equal(empty.unread.flatMap((u) => u.checks).length, c.CHECKS.filter((x) => !x.scope).length - 1);
    for (const u of empty.unread) assert.ok(D.require('ui/i18n').has('logcheck.unread.' + u.why), u.why); for (const x of c.CHECKS) for (const w of ['', '.why', '.fix']) assert.ok(D.require('ui/i18n').has('logcheck.' + x.id + w), x.id + w);
    const plan = event(1, { codes: [cls('code', '17 06 05')], amounts: [{ name: 'x', code: '', value: 100, unit: 'kg' }], elements: [wall(5)], due: '2026-05-01' });
    const right = Object.assign(NONE(), { diary: { id: 9, guid: g(9), name: 'L' }, goal: { name: 'Mål', share: 0.7 }, events: [plan,
      event(2, { parent: g(1), done: true, day: '2026-05-02', amounts: [{ name: 'x', code: '', value: 90, unit: 'kg' }], documents: [{ name: 'Sedel' }], actors: [{ name: 'Åkeri AB', role: ROLES.transporter, person: false }, { name: 'Deponin AB', role: ROLES.receiver, person: false }] }),
      event(3, { plan: '', name: 'Trä', done: true, day: '2026-05-03', elements: [wall(6)], codes: [cls('code', '17 02 01'), cls('outcome', 'recycling')], amounts: [{ name: 'x', code: '', value: 50, unit: 'kg' }], documents: [{ name: 'S' }], actors: [{ name: 'Sågen AB', role: ROLES.receiver, person: false }] })] });
    const ok = c.compute(right, [gone(5), gone(6)], '2026-12-24'); const passed = status(ok); assert.deepEqual([Object.entries(passed).filter(([, v]) => v !== 'pass').map(([k, v]) => k + ' ' + v), ok.unread, ok.loads, ok.share], [[], [], 2, 1], 'a plan with a load is carried out');
    const bad = Object.assign(NONE(), { goal: { name: 'Mål', share: 0.7 }, events: [plan, event(2, { parent: g(1), done: true }), event(3, { name: 'Trä', codes: [cls('code', '17 02 01')], due: '2026-05-01', elements: [wall(6)] }), event(4, { name: 'Okänt', plan: '', done: true, day: '2026-05-01', amounts: [{ name: 'x', code: '', value: 5, unit: 'kg' }], codes: [cls('outcome', 'landfill')] })] });
    const wrong = c.compute(bad, [gone(5), gone(7)], '2026-12-24'); const n = Object.fromEntries(Object.entries(wrong.checks).map(([k, v]) => [k, v.count])); assert.deepEqual(n, { L01: 1, L02: 1, L03: 1, L04: 1, W01: 1, W02: 1, W03: 2, W04: 2, W05: 1, W06: 1, W07: 1, W08: 1 });
    assert.deepEqual([wrong.checks.W01.ids, wrong.checks.W02.ids, wrong.checks.L04.ids, wrong.checks.L02.ids], [[7], [5], [6], []], 'a load has its plan\'s elements'); assert.equal(status(wrong).W07, 'info'); assert.equal(status(wrong).W08, 'fail', 'all was weighed and its end is said');
    const early = c.compute(bad, [], '2026-04-01'); assert.equal(early.checks.L04.count, 0, 'the day has not come'); assert.equal(status(early).W01, 'unread');
    const unsure = c.compute(Object.assign(NONE(), { goal: bad.goal, events: [event(1, { plan: '', done: true, day: '2026-05-01', codes: [cls('code', '17 02 01')], amounts: [{ name: 'x', code: '', value: 5, unit: 'kg' }] })] }), [], '2026-12-24'); assert.equal(status(unsure).W08, 'info', 'what is not known may still be recovered');
    assert.deepEqual([c.offered({ model: { schema: 'IFC2X3' } }), c.offered({ model: { schema: 'IFC4X3_ADD2' } }), c.offered({})], [false, true, false]);
    return 'ok';
  }, 60000);

  test('logbook check: in Finland the competence that upkeep asks for and who carried out the work are looked for, elsewhere not', async (assert) => {
    await load(); const c = D.require('analysis/logbook-check'); const wall = [{ id: 5, guid: g(5), cls: 'IFCWALL', name: 'V' }]; const org = [{ name: 'Elfirman AB', role: '', person: false }]; const has = D.require('ui/i18n').has;
    const care = (n, more) => event(n, Object.assign({ plan: 'MAINTENANCE', kind: 'MAINTENANCE', due: '2027-05-01', start: '2027-05-01', elements: wall }, more)); const status = (raw) => Object.fromEntries(c.resultOf(raw).checks.map((x) => [x.id, x.status + ' ' + x.count]));
    const read = Object.assign(NONE(), { events: [care(1, { skills: ['Elinstallatör'] }), care(2, {}), care(3, { parent: g(1), done: true, day: '2026-05-01', actors: org }), care(4, { plan: '', done: true, day: '2026-05-02' }), care(5, { plan: '', done: true, day: '2026-05-02', kind: 'DAMAGE' }), care(6, { plan: '', done: true, day: '2026-05-03', actors: [{ name: '', role: '', person: true }] })] });
    const fi = c.compute(read, [], '2026-12-24', 'FI'); assert.deepEqual([status(fi).L05, status(fi).L06], ['info 1', 'fail 1'], 'a damage is nobody\'s work, and a person counts without being named'); assert.deepEqual([fi.checks.L05.examples[0].guid, fi.checks.L06.examples[0].guid], [g(2), g(4)]);
    assert.ok(!('L05' in status(c.compute(read, [], '2026-12-24')))); const none = c.compute(NONE(), [], '2026-12-24', 'FI'); assert.deepEqual([status(none).L05, status(none).L06], ['unread 0', 'unread 0']); for (const u of none.unread) assert.ok(has('logcheck.unread.' + u.why), u.why);
    return 'ok';
  }, 60000);

  test('logbook check: the card in Kontrollera says what is missing in its two parts, with the elements to mark, and changes nothing', async (assert) => {
    await load(); const { waitFor } = D.require('tests/strip-fixture'); const datasets = D.require('data/datasets'); const text = D.require('tests/fixtures/ifc').ifcText({ walls: 3 }); const walls = [...text.matchAll(/^#(\d+)\s*=\s*IFCWALL(?:STANDARDCASE)?\(/gm)].map((m) => Number(m[1]));
    const lines = ["#90001=IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('DEMOLISH')),$);", `#90002=IFCPROPERTYSET('${g(2)}',$,'Pset_WallCommon',$,(#90001));`, `#90003=IFCRELDEFINESBYPROPERTIES('${g(3)}',$,$,$,(#${walls[0]},#${walls[1]}),#90002);`,
      `#90004=IFCWORKSCHEDULE('${g(4)}',$,'Avfallsplan',$,$,'WASTE','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.PLANNED.);`, `#90005=IFCTASK('${g(5)}',$,'Tegel',$,$,$,$,$,$,.F.,$,$,.DISPOSAL.);`, `#90006=IFCRELASSIGNSTOCONTROL('${g(6)}',$,$,$,(#90005),$,#90004);`, `#90007=IFCRELASSIGNSTOPROCESS('${g(7)}',$,$,$,(#${walls[0]}),$,#90005,$);`,
      "#90008=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2026-05-02T00:00:00',$,1.);", `#90009=IFCTASK('${g(9)}',$,'Tegel, lass 1',$,$,$,$,'COMPLETED',$,.F.,$,#90008,.DISPOSAL.);`, `#90010=IFCRELNESTS('${g(10)}',$,$,$,#90005,(#90009));`];
    const file = new File([text.replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => lines.join('\n') + '\nENDSEC;' + gap + 'END-ISO')], 'redo.ifc'); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root); let id = '';
    try {
      id = (await D.require('io/import').run(file, { format: 'model' }, null, 'Redohus')).id; const before = (await datasets.get(id)).updatedAt; history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the dataset'); shell.store.set({ selectedId: id }); shell.activate('kontrollera');
      const card = await D.require('tests/open-check').open(root, 'logcheck'); const run = card.querySelector('[data-logcheck-run]'); (run.querySelector('button') || run).click(); await waitFor(() => card.querySelector('[data-logcheck-counts], [data-logcheck-error]'), 30000, 'the result'); assert.ok(!card.querySelector('[data-logcheck-error]'), card.textContent);
      assert.deepEqual(Array.from(card.querySelectorAll('[data-logcheck-part], [data-logcheck-check]')).map((x) => x.getAttribute('data-logcheck-part') || x.getAttribute('data-logcheck-check') + ' ' + x.getAttribute('data-logcheck-count')), ['log', 'L01 1', 'waste', 'W01 1', 'W02 1', 'W03 1', 'W04 1', 'W06 1'], card.textContent);
      assert.ok(card.querySelector(`[data-logcheck-check="W01"] [data-logcheck-example="${walls[1]}"]`) && card.querySelector('[data-logcheck-mark="W01"]') && !card.querySelector('[data-logcheck-mark="L01"]'), 'the wall without an event, to be marked');
      assert.equal(card.querySelector('[data-logcheck-unread]').getAttribute('data-logcheck-unread'), 'due,goal'); assert.ok(!/logcheck\.|undefined|NaN/.test(card.textContent), card.textContent); assert.ok(card.textContent.includes(t('logcheck.part.waste'))); assert.equal((await datasets.get(id)).updatedAt, before, 'the model is as it was');
    } finally { root.remove(); if (id) await datasets.remove(id).catch(() => null); }
    return 'ok';
  }, 120000);

  test('logbook IDS: the files are listed by country, use the schema\'s own names, and tell a model that has the facts from one that lacks them', async (assert) => {
    await load(); const presets = D.require('analysis/ids-presets'); const country = D.require('data/country'); const was = country.choice();
    try {
      const listed = async (code) => { await country.set(code); return (await presets.list()).map((x) => x.file).filter((f) => FILES[f]); };
      assert.deepEqual(await listed('SE'), ['Dataspatium_Loggbok.ids', 'SE-Dataspatium_Avfallshantering.ids']); assert.deepEqual(await listed('FI'), ['Dataspatium_Loggbok.ids', 'FI-Dataspatium_Loggbok.ids', 'FI-Dataspatium_Rivningsmaterial.ids']); assert.deepEqual(await listed('NO'), ['Dataspatium_Loggbok.ids']);
    } finally { await country.set(was); }
    const enc = new TextEncoder();
    for (const [file, [many, lacks]] of /** @type {Array<[string, any]>} */ (Object.entries(FILES))) {
      const ids = await presets.load('presets/ids/' + file); const lint = await D.require('data/ids-lint').lint(ids.text); assert.equal(lint.specifications, many, file);
      assert.deepEqual(lint.findings.filter((f) => f.severity === 'error' || !['IDS-L03', 'IDS-L09'].includes(f.rule)).map((f) => `${f.rule} ${f.spec}: ${f.message}`), [], file + ': only that a filter leaves out, and types of a later version or of one\'s own');
      const failed = async (good) => (await D.require('data/ids-check').run(enc.encode(facts(good)), ids.text)).summary.specs.map((x, i) => (x.status ? -1 : i)).filter((i) => i >= 0);
      assert.deepEqual([await failed(true), await failed(false)], [[], lacks], file); assert.ok(!/godkänd enligt|approved/i.test(ids.title), ids.title);
    }
    const fi = await presets.load('presets/ids/FI-Dataspatium_Rivningsmaterial.ids'); assert.equal(fi.title, 'Utredning om rivningsmaterial och byggavfall (Finland): uppgifter enligt förordning 1089/2024');
    return 'ok';
  }, 120000);

  test('logbook IDS: IfcOpenShell\'s own check reads the files and gives the same verdicts', async (assert) => {
    await load(); await D.ensure(['engines']); const catalog = D.require('engines/python/catalog');
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { bridge } = D.require('data/python-bridge'); await bridge.start(); const presets = D.require('analysis/ids-presets'); const made = [];
    try {
      for (const good of [true, false]) {
        const ds = await D.require('io/import').run(new File([facts(good)], 'fakta.ifc'), { format: 'model' }, null, 'Fakta'); made.push(ds.id);
        for (const [file, [many, lacks]] of /** @type {Array<[string, any]>} */ (Object.entries(FILES))) {
          const ids = await presets.load('presets/ids/' + file); await bridge.writeFile('/data/ids/' + ids.name, ids.bytes.slice()); const got = await bridge.ifcTool(ds.id, 'ids', { ids: '/data/ids/' + ids.name });
          assert.equal(got.summary.specifications, many, file); assert.equal(got.summary.checks_fail > 0, !good && lacks.length > 0, file + ' ' + good + ': ' + JSON.stringify(got.summary).slice(0, 600));
        }
      }
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => null); }
    return 'ok';
  }, 400000);
})();

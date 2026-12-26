// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Germany's guide values for workplaces on a whole IFC file with German names of rooms (P-2846): an office of one storey, whose rooms are named by
 * number with their use in LongName, are measured and held against ASR A1.2 and A1.8; and the ways out of it against ASR A2.3 (P-2845), at
 * most 35 m in a straight line and half as much more along the walk. The file is made here; nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets');
  const country = D.require('data/country'); const choice = D.require('data/ruleset-choice');
  /** A name as the file has it: what is not ASCII in \X2\. @param {string} s */
  const step = (s) => s.replace(/[^\x20-\x7e]/g, (c) => '\\X2\\' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '\\X0\\');
  /** Rooms along a corridor: number, use, from x, to x, depth and height, metres. @type {Array<[string, string, number, number, number, number]>} */
  const ROOMS = [['0.01', 'Büro', 0, 3.5, 2, 2.6], ['0.02', 'Großraumbüro', 4, 16, 6, 2.6], ['0.03', 'Werkstatt', 17, 33, 8, 3.1], ['0.04', 'Teeküche', 38, 40, 3, 2.3], ['0.05', 'Besprechung', 41, 46, 4, 2.4], ['0.06', 'WC Herren', 47, 49, 3, 2.3], ['0.07', 'Lager', 50, 54, 4, 2.4]];
  /** The office as IFC4. The corridor is 2 m wide and 54 m long, with the door out at its west end. @param {{wide?: number, people?: Record<string, number>}} [options] another width of the corridor, and the people of the rooms by their numbers @returns {string} */
  function office(options = {}) {
    const wide = options.wide || 2; const y = wide + 0.2;
    const lines = /** @type {string[]} */ ([]); let g = 1; const guid = () => ('0Buero' + String(g++).padStart(16, '0')).slice(0, 22); const r = (/** @type {number} */ v) => { const s = String(Number(v.toFixed(6))); return s.includes('.') ? s : s + '.'; };
    const add = (/** @type {string} */ s) => { lines.push(`#${lines.length + 1}=${s};`); return '#' + lines.length; }; const point = (/** @type {number[]} */ p) => add(`IFCCARTESIANPOINT((${p.map(r).join(',')}))`);
    const o = point([0, 0, 0]); const z = add('IFCDIRECTION((0.,0.,1.))'); const x = add('IFCDIRECTION((1.,0.,0.))'); const at0 = add(`IFCAXIS2PLACEMENT3D(${o},${z},${x})`); const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${at0},$)`);
    const project = add(`IFCPROJECT('${guid()}',$,'B\\X2\\00FC\\X0\\rohaus',$,$,$,$,(${ctx}),${add(`IFCUNITASSIGNMENT((${add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')},${add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)')}))`)})`);
    const building = add(`IFCBUILDING('${guid()}',$,'Haus A',$,$,$,$,$,.ELEMENT.,$,$,$)`); const storey = add(`IFCBUILDINGSTOREY('${guid()}',$,'Erdgeschoss',$,$,$,$,$,.ELEMENT.,0.)`);
    add(`IFCRELAGGREGATES('${guid()}',$,$,$,${project},(${building}))`); add(`IFCRELAGGREGATES('${guid()}',$,$,$,${building},(${storey}))`);
    const box = (/** @type {string} */ cls, /** @type {string} */ name, /** @type {string} */ long, /** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {string} */ rest) => {
      const at = add(`IFCLOCALPLACEMENT($,${add(`IFCAXIS2PLACEMENT3D(${point([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, a[2]])},${z},${x})`)})`); const profile = add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${add(`IFCAXIS2PLACEMENT2D(${point([0, 0])},$)`)},${r(b[0] - a[0])},${r(b[1] - a[1])})`);
      const solid = add(`IFCEXTRUDEDAREASOLID(${profile},${at0},${z},${r(b[2] - a[2])})`); const shape = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${ctx},'Body','SweptSolid',(${solid}))`)}))`);
      return add(`${cls}('${guid()}',$,'${step(name)}',$,$,${at},${shape},${long ? `'${step(long)}'` : '$'},${rest})`);
    };
    const spaces = [box('IFCSPACE', '0.00', 'Flur', [0, 0, 0], [54, wide, 2.5], '.ELEMENT.,.INTERNAL.,$')]; const doors = [];
    for (const [no, use, from, to, deep, high] of ROOMS) { spaces.push(box('IFCSPACE', no, use, [from, y, 0], [to, y + deep, high], '.ELEMENT.,.INTERNAL.,$')); doors.push(box('IFCDOOR', 'T' + no, '', [from + 0.5, y - 0.15, 0], [from + 1.51, y - 0.05, 2.13], '2.13,1.01,.DOOR.,$,$')); }
    const out = box('IFCDOOR', 'Eingang', '', [-0.15, wide / 2 - 0.5, 0], [-0.05, wide / 2 + 0.51, 2.13], '2.13,1.01,.DOOR.,$,$');
    const said = add(`IFCPROPERTYSET('${guid()}',$,'Pset_DoorCommon',$,(${add("IFCPROPERTYSINGLEVALUE('FireExit',$,IFCBOOLEAN(.T.),$)")}))`); add(`IFCRELDEFINESBYPROPERTIES('${guid()}',$,$,$,(${out}),${said})`);
    for (const [no, n] of Object.entries(options.people || {})) { const set = add(`IFCPROPERTYSET('${guid()}',$,'Pset_SpaceOccupancyRequirements',$,(${add(`IFCPROPERTYSINGLEVALUE('OccupancyNumber',$,IFCCOUNTMEASURE(${n}),$)`)}))`); add(`IFCRELDEFINESBYPROPERTIES('${guid()}',$,$,$,(${spaces[1 + ROOMS.findIndex((x) => x[0] === no)]}),${set})`); }
    add(`IFCRELAGGREGATES('${guid()}',$,$,$,${storey},(${spaces.join(',')}))`); add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guid()}',$,$,$,(${doors.concat(out).join(',')}),${storey})`);
    return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');", "FILE_NAME('buero.ifc','2026-12-26T12:00:00',(''),(''),'Prov','Prov','');", "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;'].concat(lines, ['ENDSEC;', 'END-ISO-10303-21;']).join('\n');
  }

  test('german office: the guide values for workplaces and for the ways out, on a whole file with German names (P-2845, P-2846)', async (assert) => {
    await D.ensure(['kontrollera', 'analysera', 'draw']); const lib = D.require('data/rule-library'); const a = D.require('analysis/building-analysis'); const { WORK } = D.require('analysis/building-model').ROOMS;
    const was = [country.choice(), country.stateChoice(), choice.all()]; let id = '';
    try {
      await country.set('DE'); await country.setState('HE'); assert.deepEqual(a.occupancies(), ['DE35'], 'the workplaces\' own only when they are chosen'); await choice.choose('work', 'de-work-asr'); assert.deepEqual(a.occupancies(), ['DE35', 'DE-ASR']);
      for (const x of ['Büro 2', 'Großraumbüro', 'Büroräume', 'Werkstätten', 'Werkhalle', 'Labor 1', 'Chemielabor', 'Empfang', 'Besprechung']) assert.ok(WORK.test(x), x + ': a workroom');
      for (const x of ['Flur', 'Teeküche', 'WC Herren', 'Lager', 'Treppenhaus', 'Empfangshalle', 'Wohnen', 'Laborant']) assert.ok(!WORK.test(x), x + ': none');
      const ds = await D.require('io/import').run(new File([office()], 'buero.ifc'), { format: 'model' }, null, 'Bürohaus'); id = ds.id;
      const measures = await lib.measure(id); assert.equal(measures.workrooms.length, 4, 'the office, the open office, the workshop and the meeting room: ' + JSON.stringify(measures.workrooms));
      const got = lib.evaluate(measures); const at = (/** @type {string} */ rule) => { const r = got.find((/** @type {any} */ x) => x.rule.id === rule); return [r.status, r.items.filter((/** @type {any} */ x) => x.status !== 'ok').map((/** @type {any} */ x) => String(x.label).replace(/^.*?(0\.0\d).*$/, '$1')).sort()]; };
      assert.deepEqual([at('de-work-area'), at('de-work-height'), at('de-work-height-50'), at('de-work-height-100')], [['warn', ['0.01']], ['warn', ['0.05']], ['warn', ['0.02']], ['ok', []]], JSON.stringify(got.filter((/** @type {any} */ r) => r.rule.subject === 'work').map((/** @type {any} */ r) => [r.rule.id, r.status, r.items])));
      assert.deepEqual([at('de-work-door-width')[0], at('de-work-door-height')[0], at('de-work-passage-height')[0]], ['ok', 'warn', 'ok'], 'a door of 2.13 m overall may be lower inside its frame: for a person to judge');
      // The ways: straight within 35 m, past it, and between them.
      const commands = D.require('data/commands'); const ways = await commands.run('run_analysis', { dataset: id, analysis: 'building', arguments: { kind: 'escape', occupancy: 'DE-ASR' } }, { approve: async () => true }); assert.ok(ways.ok, ways.error); const text = JSON.stringify(ways.result);
      const v = Object.assign({}, a.DEFAULTS, { occupancy: 'DE-ASR', use: 'work' }); const run = await a.run(id, 'escape', v); assert.equal(run.limit, 35); const table = a.tableOf(run, t); const place = table.columns.findIndex((/** @type {any} */ c) => c.name === 'bedomning'); const by = Object.fromEntries(table.rows.map((/** @type {any[]} */ r) => [r[1], r[place]]));
      const word = (/** @type {string} */ k) => t('banalys.escape.' + k); assert.deepEqual(by, { '0.00': word('guide'), '0.01': word('within'), '0.02': word('within'), '0.03': word('judge'), '0.04': word('guide'), '0.05': word('guide'), '0.06': word('guide'), '0.07': word('guide') }, JSON.stringify(run.rooms.map((/** @type {any} */ r) => [r.name, r.distance])));
      const note = a.noteOf(run, t, D.require('ui/i18n').formatNumber); assert.ok(note.includes(t('banalys.escape.limit.de.work', { limit: '35' })) && note.includes('A2.3') && !note.includes('HBO'), note); assert.ok(text.includes('A2.3') && text.includes(word('guide')), text.slice(0, 600));
      const home = await a.run(id, 'escape', Object.assign({}, v, { occupancy: 'DE35' })); assert.ok(a.noteOf(home, t, String).includes('HBO') && !a.noteOf(home, t, String).includes('ASR'), 'the state\'s own class keeps its own act');
      const way = choice.figures('work').values.way; const said = (/** @type {any} */ r) => a.wayVerdict(Object.assign({ level: 0, way: [] }, r), 35, 'DE-ASR', way, 1);
      assert.deepEqual([said({ distance: 35 }), said({ distance: 60 }), said({ distance: 80 }), said({ distance: 80, level: 3 }), said({ distance: 40, way: [{ pts: [[0, 0], [36, 0]] }] })], ['within', 'judge', 'guide', 'judge', 'guide'], 'past a stair the exit may be nearer');
    } finally {
      if (id) await datasets.remove(id, { permanent: true }).catch(() => {}); await country.set('DE'); await country.setState(null); if (was[1]) await country.setState(was[1]); await country.set(was[0]); await choice.restore(was[2]);
    }
    return 'ok';
  }, 120000);

  test('german office: the ways\' width by the people who go them, ASR A2.3 table 1 (P-2902)', async (assert) => {
    await D.ensure(['kontrollera', 'analysera', 'draw']); const a = D.require('analysis/building-analysis'); const was = [country.choice(), country.stateChoice(), choice.all()]; const made = /** @type {string[]} */ ([]);
    try {
      await country.set('DE'); await country.setState('HE'); await choice.choose('work', 'de-work-asr'); const f = choice.figures('work').values;
      assert.deepEqual([5, 6, 50, 51, 200, 250, 400, 401].map((n) => [a.widthFor(n, true, f), a.widthFor(n, false, f)].map((x) => x === null ? null : Math.round(x * 1000) / 1000)), [[0.8, 0.9], [0.9, 1], [0.9, 1.2], [1, 1.2], [1.05, 1.2], [1.35, 1.5], [2.25, 2.4], [null, null]], 'between the rows only over 200 people');
      const v = Object.assign({}, a.DEFAULTS, { occupancy: 'DE-ASR' }); const word = (/** @type {string} */ k) => t('banalys.wide.' + k);
      const read = async (/** @type {any} */ o) => {
        const ds = await D.require('io/import').run(new File([office(o)], 'buero.ifc'), { format: 'model' }, null, 'Bürohaus ' + made.length); made.push(ds.id); const run = await a.run(ds.id, 'escape', v); const table = a.tableOf(run, t); const at = (/** @type {string} */ n) => table.columns.findIndex((/** @type {any} */ c) => c.name === n);
        return { run, by: Object.fromEntries(table.rows.map((/** @type {any[]} */ r) => [r[1], ['smalast', 'genom', 'bredd_m', 'minst_m', 'bredd'].map((n) => r[at(n)])])), people: table.rows.map((/** @type {any[]} */ r) => r[at('personer')]), note: a.noteOf(run, t, D.require('ui/i18n').formatNumber) };
      };
      // 57 people through a corridor a metre wide, which asks for 1.20, and out through a door 1.01 m wide with its frame, which asks for 1.00.
      const full = await read({ wide: 1, people: { '0.01': 2, '0.02': 30, '0.03': 15, '0.05': 10 } }); const seen = JSON.stringify(full.by);
      for (const no of ['0.00', '0.01', '0.03', '0.07']) { const [name, through, width, least, said] = full.by[no]; assert.deepEqual([name, through, least, said], ['0.00 Flur', 57, 1.2, word('narrow')], no + ': ' + seen); assert.ok(Math.abs(width - 1) < 0.11, seen); }
      assert.deepEqual(full.people, [null, 2, 30, 15, null, 10, null, null]); assert.ok(full.note.includes(word('note')), full.note);
      // The same people in a corridor two metres wide: only the door out is left, for a person to judge.
      const wide = await read({ people: { '0.01': 2, '0.02': 30, '0.03': 15, '0.05': 10 } }); assert.deepEqual(wide.by['0.03'], ['Eingang', 57, 1.01, 1, word('judge')], JSON.stringify(wide.by));
      // A few people: wide enough. Without the number of the workshop's people the answer stays open, and it is told.
      const few = await read({ people: { '0.01': 1, '0.02': 1, '0.03': 1, '0.05': 1 } }); assert.equal(few.by['0.03'][4], word('within'), JSON.stringify(few.by));
      const open = await read({ people: { '0.01': 1 } }); assert.equal(open.by['0.03'][4], word('judge'), JSON.stringify(open.by)); assert.ok(open.note.includes(t('banalys.wide.silent', { n: '3' })), open.note);
      const none = await read({}); assert.equal(none.by['0.03'][4], word('nopeople'), JSON.stringify(none.by));
      // The state's own class has no widths by people, and no columns for them.
      const home = a.tableOf(await a.run(made[0], 'escape', Object.assign({}, v, { occupancy: 'DE35' })), t); assert.ok(!home.columns.some((/** @type {any} */ c) => c.name === 'bredd'));
      const got = await D.require('data/commands').run('run_analysis', { dataset: made[0], analysis: 'building', arguments: { kind: 'escape', occupancy: 'DE-ASR' } }, { approve: async () => true }); assert.ok(got.ok && JSON.stringify(got.result).includes(word('narrow')), got.error || JSON.stringify(got.result).slice(0, 500));
    } finally {
      for (const id of made) await datasets.remove(id, { permanent: true }).catch(() => {}); await country.set('DE'); await country.setState(null); if (was[1]) await country.setState(was[1]); await country.set(was[0]); await choice.restore(was[2]);
    }
    return 'ok';
  }, 120000);
})();

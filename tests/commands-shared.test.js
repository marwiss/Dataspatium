// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the commands the app and the server share (P-2765): what an IDS check answers for a specification that passes, fails,
 * tried nothing or is for another version, that what cannot be tried is an error, the schema check and the clashes. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands');
  const datasets = D.require('data/datasets');
  const t = D.require('ui/i18n').t;
  commands.setStrict(true); // every answer is compared with the register
  /** @type {string[]} */ const made = [];
  const file = async (name, text, format) => { const d = await D.require('io/import').run(new File([text], name), { format }, null, name); made.push(d.id); return d; };
  const entity = (name) => `<entity><name><simpleValue>${name}</simpleValue></name></entity>`;
  const named = (name) => `<attribute><name><simpleValue>${name}</simpleValue></name></attribute>`;
  const spec = (name, [min, max], cls, need = '', version = 'IFC4') => `<specification name="${name}" ifcVersion="${version}"><applicability minOccurs="${min}" maxOccurs="${max}">${entity(cls)}</applicability>${need && `<requirements>${need}</requirements>`}</specification>`;
  const ids = (...specs) => `<?xml version="1.0" encoding="UTF-8"?><ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema"><info><title>Leverans</title></info><specifications>${specs.join('')}</specifications></ids>`;
  const REQUIRED = [1, 'unbounded']; const OPTIONAL = [0, 'unbounded']; const PROHIBITED = [0, 0];
  let model = null;
  const theModel = async () => model || (model = await file('delatprov.ifc', D.require('tests/ids-fixture').IFC, 'ifc'));

  test('commands-shared: check_ids tells each specification first and then what fails, and what tried nothing never passes', async (assert) => {
    const m = await theModel();
    const source = await file('delatkrav.ids', ids(spec('Named walls', REQUIRED, 'IFCWALL', named('Name')), spec('Windows, if any', OPTIONAL, 'IFCWINDOW', named('Name')), spec('Another version', REQUIRED, 'IFCWALL', named('Name'), 'IFC2X3'),
      spec('A window', REQUIRED, 'IFCWINDOW', named('Name')), spec('No windows', PROHIBITED, 'IFCWINDOW'), spec('No doors', PROHIBITED, 'IFCDOOR'), spec('Tagged walls', REQUIRED, 'IFCWALL', named('GlobalId'))), 'ids');
    const got = await commands.run('check_ids', { dataset: m.id, ids: source.id, limit: null });
    assert.ok(got.ok, got.error); const r = got.result;
    assert.deepEqual([r.title, r.status, r.specifications, r.failed, r.not_applicable, r.truncated], ['Leverans', 'fail', 7, 3, 2, false]);
    const first = r.results.slice(0, 7); const rest = r.results.slice(7);
    assert.deepEqual(first.map((x) => [x.specification, x.status, x.reason]), [['Named walls', 'fail', null], ['Windows, if any', 'not_applicable', null], ['Another version', 'not_applicable', 'for IFC2X3, and the model is IFC4'],
      ['A window', 'fail', 'required, but nothing in the file is this: IFC Class: IFCWINDOW'], ['No windows', 'pass', null], ['No doors', 'fail', 'prohibited: IFC Class: IFCDOOR'], ['Tagged walls', 'pass', null]]);
    assert.ok(first.every((x) => x.requirement === null && x.guid === null && x.ifc_class === null));
    assert.deepEqual(rest.map((x) => [x.specification, x.requirement, x.status, x.ifc_class, x.reason]), [['Named walls', 'Name', 'fail', 'IfcWall', 'The attribute has no value'], ['No doors', null, 'fail', 'IfcDoor', 'prohibited']]);
    assert.ok(rest.every((x) => /^[0-9A-Za-z_$]{22}$/.test(x.guid)), JSON.stringify(rest));
    const cut = await commands.run('check_ids', { dataset: m.id, ids: source.name, limit: 8 });
    assert.ok(cut.ok && cut.result.truncated, cut.error); assert.deepEqual(cut.result.results, r.results.slice(0, 8), 'the limit counts every row');
    const none = await file('delatinget.ids', ids(spec('Windows, if any', OPTIONAL, 'IFCWINDOW', named('Name'))), 'ids');
    const untried = await commands.run('check_ids', { dataset: m.id, ids: none.id, limit: null });
    assert.ok(untried.ok && untried.result.status === 'not_applicable', JSON.stringify(untried));
    const fine = await file('delatbra.ids', ids(spec('Windows, if any', OPTIONAL, 'IFCWINDOW', named('Name')), spec('Walls', REQUIRED, 'IFCWALL', named('GlobalId'))), 'ids');
    assert.equal((await commands.run('check_ids', { dataset: m.id, ids: fine.id, limit: null })).result.status, 'pass');
  });

  test('commands-shared: check_ids answers with an error for what it cannot try, and for a dataset that is no IDS', async (assert) => {
    const m = await theModel(); const { idsAnswer } = D.require('data/commands-shared');
    const say = { label: () => 'x', why: () => 'y' }; const one = { name: 'A', versions: ['IFC4'], min: 1, max: 'unbounded', applicability: [], requirements: [] };
    assert.throws(() => idsAnswer({ ids: { title: '', specs: [one, one] }, results: [{ version: true, applicable: 1, status: true, results: [] }, { python: '\\p{IsX}' }], schema: 'IFC4' }, 9, say), /IsX/);
    const wrong = await commands.run('check_ids', { dataset: m.id, ids: m.id, limit: null });
    assert.ok(!wrong.ok && wrong.error === t('commands.err.ids', { name: m.name }), JSON.stringify(wrong));
    const table = await datasets.create({ name: 'Ingen modell', columns: [{ name: 'a', type: 'text' }], rows: [['b']] }); made.push(table.id);
    for (const [name, args] of /** @type {any[]} */ ([['check_ids', { dataset: table.id, ids: table.id, limit: null }], ['check_schema', { dataset: table.id, express_rules: null, limit: null }]])) assert.ok(!(await commands.run(name, args)).ok, name);
  });

  test('commands-shared: check_schema tells the errors with their element, counts them all and leaves out what is over the limit', async (assert) => {
    const { IFC } = D.require('tests/ids-fixture'); const m = await file('delatfel.ifc', IFC.replace(/(=IFCWALL\()'[^']{22}'/g, "$1'for kort'"), 'ifc');
    const got = await commands.run('check_schema', { dataset: m.id, express_rules: null, limit: null });
    assert.ok(got.ok, got.error); const wall = got.result.findings.find((f) => f.ifc_class === 'IfcWall');
    assert.ok(got.result.errors >= 1 && wall && wall.level === 'error' && wall.category === 'schema' && Number.isInteger(wall.id) && wall.message, JSON.stringify(got.result).slice(0, 600));
    const cut = await commands.run('check_schema', { dataset: m.id, express_rules: true, limit: 1 });
    assert.ok(cut.ok && cut.result.findings.length === 1 && cut.result.truncated && cut.result.errors >= got.result.errors, JSON.stringify(cut).slice(0, 400));
  });

  test('commands-shared: find_clashes answers what the clash check found, with 2 mm and 50 mm when nothing is said', async (assert) => {
    const m = await theModel(); const clash = await D.ensure(['kontrollera'], () => D.require('analysis/clash')); const kept = clash.run; /** @type {any[]} */ const asked = [];
    const side = (typ, namn) => ({ guid: '0123456789012345678901', typ, namn, vaning: '' });
    const pair = (depth) => ({ a: side('IfcWall', 'Vägg'), b: side('IfcDuctSegment', ''), kind: 'intersection', depth, distance: null, point: [1, 2, 3] });
    clash.run = async (s) => { asked.push(s); return { clashes: [pair(0.2), pair(0.1)], setA: 3, setB: 1, missing: 2, parted: 1 }; };
    try {
      const args = { a: { dataset: m.name, types: ['IfcWall'] }, b: { dataset: m.id, types: null }, mode: 'intersection', tolerance: null, clearance: null, limit: 1 };
      const got = await commands.run('find_clashes', args);
      assert.ok(got.ok, got.error);
      assert.deepEqual(got.result, { count: 2, set_a: 3, set_b: 1, untried: 3, truncated: true, clashes: [{ a: { guid: '0123456789012345678901', ifc_class: 'IfcWall', name: 'Vägg' }, b: { guid: '0123456789012345678901', ifc_class: 'IfcDuctSegment', name: null }, kind: 'intersection', depth: 0.2, distance: null, point: [1, 2, 3] }] });
      assert.deepEqual([asked[0].a, asked[0].b, asked[0].tolerance, asked[0].clearance], [{ datasetId: m.id, types: ['IfcWall'] }, { datasetId: m.id, types: null }, undefined, undefined], 'the check\'s own defaults');
      assert.ok((await commands.run('find_clashes', Object.assign({}, args, { tolerance: 0 }))).ok && asked[1].tolerance === 0, 'nought is a tolerance');
    } finally { clash.run = kept; }
    // Placed in the building, and nothing drawn. (What has no place either is no element to the app, and is not counted.)
    const text = D.require('tests/ids-fixture').IFC.replace(/(=IFC(?:WALL|DOOR)\('[^']*',\$,'[^']*',\$,(?:\$|'[^']*')),\$,/g, '$1,#900,').replace(/ENDSEC;\s*END-ISO/, '#900=IFCLOCALPLACEMENT($,#901);\n#901=IFCAXIS2PLACEMENT3D(#902,$,$);\n#902=IFCCARTESIANPOINT((0.,0.,0.));\nENDSEC;\nEND-ISO');
    const placed = await file('delatplats.ifc', text, 'ifc');
    const real = await commands.run('find_clashes', { a: { dataset: placed.id, types: ['IfcWall'] }, b: { dataset: placed.id, types: ['IfcDoor'] }, mode: 'clearance', tolerance: null, clearance: null, limit: null });
    assert.ok(real.ok, real.error); assert.deepEqual([real.result.count, real.result.untried], [0, 4], 'three walls and a door that nothing is drawn for are not said to be free of clashes');
  });

  test('commands-shared: find_clashes gives the groups and leaves the elements that the server gives and leaves (presets/shared-clash-cases.json)', async (assert) => {
    const shared = JSON.parse(await D.assets.loadText('presets/shared-clash-cases.json')); await D.ensure(['kontrollera']);
    const own = D.require('data/commands-shared'); const sides = D.require('analysis/clash-sides'); const clash = D.require('analysis/clash'); const post = commands.get('find_clashes');
    const side = (e) => ({ datasetId: e.model, id: e.id, guid: e.guid || '', typ: e.ifc_class, namn: e.name || '', vaning: '' });
    const hit = (c, k) => { const l = (c.parts || []).filter((p) => p.side === k).map((p) => ({ typ: p.ifc_class, namn: p.name || '' })); return l.length ? { hitParts: l } : {}; };
    for (const c of shared.cases) {
      const got = own.clashAnswer({ clashes: c.clashes.map((x) => Object.assign({}, x, { a: Object.assign(side(x.a), hit(x, 'a')), b: Object.assign(side(x.b), hit(x, 'b')) })), setA: c.set_a, setB: c.set_b, missing: c.untried, parted: 0, truncated: c.cut }, c.arguments, c.models);
      assert.deepEqual(got, c.answer, c.name); assert.deepEqual(commands.check(post.returns, got), [], c.name);
    }
    const m = await file('krockprov.ifc', shared.ifc.join('\n'), 'ifc'); const { engine } = await datasets.ensureOpen(m.id); const kept = clash.run; /** @type {any} */ let asked = null;
    clash.run = async (s) => { asked = s; return { clashes: [], setA: 0, setB: 0 }; };
    try {
      for (const w of shared.where) {
        const of = w.schema ? await file('krockprov-' + w.schema + '.ifc', shared.ifc.join('\n').replace("(('IFC4'))", `(('${w.schema}'))`), 'ifc') : m;
        const got = await commands.run('find_clashes', { a: { dataset: of.name, types: w.types, where: w.where }, b: { dataset: m.id, types: null }, mode: 'intersection' });
        if (w.error) { assert.ok(!got.ok && got.error.length <= 300 && w.error.every((x) => got.error.includes(x)), `${w.name}: ${got.ok || got.error}`); continue; }
        assert.ok(got.ok, `${w.name}: ${got.error}`); assert.equal(asked.only.b, null);
        const left = await sides.keep(m.id, await clash.idsOf(m.id, asked.a.types), asked.only.a);
        const guids = left.length ? (await engine.exec(`select guid from data where id in (${left.join(', ')}) order by guid`))[0].values.map((r) => r[0]) : [];
        assert.deepEqual(guids, w.guids.slice().sort(), w.name);
      }
    } finally { clash.run = kept; }
    const shapes = await file('krockformer.ifc', shared.shapes.ifc.join('\n'), 'ifc');
    for (const c of shared.shapes.cases) {
      const got = await commands.run('find_clashes', { a: Object.assign({ dataset: shapes.id }, c.a), b: Object.assign({ dataset: shapes.id }, c.b), mode: 'intersection' }); assert.ok(got.ok, `${c.name}: ${got.error}`); const r = got.result;
      assert.deepEqual([r.count, r.set_a, r.set_b, r.untried, r.empty, !!r.note], [c.answer.count, c.answer.set_a, c.answer.set_b, c.answer.untried, c.answer.empty, !!c.answer.empty], c.name);
    }
    // The parts a whole was hit in are in the check's own result, which the command's answer is made of.
    const helheter = await file('krockhelheter.ifc', shared.wholes.ifc.join('\n'), 'ifc'); let last = /** @type {any} */ (null); clash.run = async (/** @type {any[]} */ ...args) => { last = await kept(...args); return last; };
    try {
      for (const c of shared.wholes.cases) {
        const got = await commands.run('find_clashes', { a: Object.assign({ dataset: helheter.id }, c.a), b: Object.assign({ dataset: helheter.id }, c.b), mode: 'intersection' }); assert.ok(got.ok, `${c.name}: ${got.error}`); const r = got.result;
        const list = (/** @type {any[]} */ x) => x.map((y) => y.pair.slice().sort().join(' ') + ': ' + y.parts.slice().sort().join(' ')).sort();
        assert.deepEqual([r.count, r.set_a, r.set_b, r.untried], [c.answer.count, c.answer.set_a, c.answer.set_b, c.answer.untried], c.name);
        assert.deepEqual(list(last.clashes.map((/** @type {any} */ x) => ({ pair: [x.a.guid, x.b.guid], parts: (x.a.hits || []).concat(x.b.hits || []) }))), list(c.clashes), c.name);
      }
    } finally { clash.run = kept; }
    const none = await commands.run('find_clashes', { a: { dataset: m.id, types: ['IfcDoor'], where: { property: { set: 'Pset_DoorCommon', name: 'FireRating', value: 'EI60' } } }, b: { dataset: m.id, types: ['IfcDuctSegment'] }, mode: 'intersection', group_by: 'element' });
    assert.ok(none.ok, none.error); assert.deepEqual([none.result.count, none.result.set_a, none.result.clashes, none.result.groups], [0, 0, [], []], 'a side where nothing is left is no error');
    assert.deepEqual(none.result.empty, ['a', 'b']); assert.ok(/^Nothing was tried/.test(none.result.note) && /IfcDoor to try under the conditions/.test(none.result.note), 'and says that nothing was tried: ' + none.result.note);
    const wrong = await commands.run('find_clashes', { a: { dataset: m.id, types: ['IfcVägg'] }, b: { dataset: m.id }, mode: 'intersection' }); assert.ok(!wrong.ok && wrong.error === D.t('commands.err.class', { at: 'a.types', name: 'IfcVägg', schema: 'IFC4' }), wrong.error);
    const many = Array.from({ length: 25 }, (_x, i) => `System ${i} ` + 'x'.repeat(i < 10 ? 20 : 0)); const said = own.unknownName('a.where.system "T"', 'Huset', many);
    assert.ok(said.length <= 300 && said.includes('System 0 ') && /25|1[5-9]|2\d/.test(said), said); assert.ok(own.unknownName('a.where.system "' + 'y'.repeat(400) + '"', 'Huset', many).length <= 300);
    const real = await commands.run('find_clashes', { a: { dataset: m.id, types: ['IfcDuctSegment'], where: { storey: 'Plan 2' } }, b: { dataset: m.id, types: ['IfcDoor'], where: { property: { set: 'Pset_DoorCommon', name: 'FireRating', missing: true } } }, mode: 'clearance', group_by: 'element' });
    assert.ok(real.ok, real.error); assert.deepEqual([real.result.untried, real.result.groups, real.result.group_count, real.result.groups_truncated], [3, [], 0, false], 'two ducts and a door are asked for, and none is drawn');
    return `${shared.cases.length} cases, ${shared.where.length} conditions`;
  });

  test('commands-shared: find_clashes takes a class with its subclasses, as every wall is an IfcElement (P-3086)', async (assert) => {
    const lint = await D.ensure(['kontrollera'], () => D.require('data/ids-lint')); const under = /** @type {string[]} */ (await lint.under('IFC4', 'ifcwall'));
    assert.deepEqual(under.slice().sort(), ['IFCWALL', 'IFCWALLELEMENTEDCASE', 'IFCWALLSTANDARDCASE']); assert.deepEqual([await lint.under('IFC4', 'IfcVägg'), await lint.under('', 'IfcWall')], [[], null]);
    const m = await file('underklasser.ifc', D.require('tests/fixtures/ifc').ifcText({ walls: 2 }), 'ifc');
    const find = async (/** @type {string[]|null} */ a, /** @type {string[]|null} */ b) => { const got = await commands.run('find_clashes', { a: { dataset: m.id, types: a }, b: { dataset: m.id, types: b }, mode: 'clearance', clearance: 0.5 }); assert.ok(got.ok, got.error); return got.result; };
    const all = await find(null, null); const above = await find(['IfcElement'], ['IfcElement']); const wall = await find(['IfcWall'], ['IfcElement']);
    assert.ok(above.set_a > 1 && above.set_a === above.set_b && above.set_a <= all.set_a && wall.set_a > 0 && wall.set_a <= above.set_a && wall.set_b === above.set_b, JSON.stringify([all.set_a, above.set_a, above.set_b, wall.set_a, wall.set_b]));
    assert.ok(!above.empty && !above.note && !wall.empty, 'something was tried'); const none = await find(['IfcPile'], ['IfcElement']);
    assert.deepEqual([none.count, none.set_a, none.empty], [0, 0, ['a']]); assert.ok(/no IfcPile/.test(none.note), none.note);
    return above.set_a + ' elements';
  });

  test('commands-shared: cleanup', async () => { for (const id of made) await datasets.remove(id).catch(() => {}); return `${made.length} datasets`; });
})();

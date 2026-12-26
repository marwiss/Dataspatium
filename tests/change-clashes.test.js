// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a change of a model puts in the way of something (analysis/change-clashes; P-3029, P-3040): the clash engine on a small file with the
 * elements to try made up, and with ?python=1 the commands check_model_changes and change_model on a house of their own, together with the
 * schedule's moved days (P-3049, P-3084) and what read_element says of documents and logbook entries (P-3050). No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const commands = D.require('data/commands');
  const created = /** @type {string[]} */ ([]);
  const yes = { approve: async () => true };

  test('change-clashes: a duct through a beam and a wall before a door are told; what belongs together, what a building is made of and what was there are not', async (assert) => {
    await D.ensure(['draw']); const m = D.require('tests/fixtures/small-ifc').start({ name: 'i-vagen.ifc' }); const ids = /** @type {Record<string, number>} */ ({});
    const part = (key, cls, kind, at, size) => (ids[key] = m.add(`${cls}('${m.G()}',$,'${key}',$,$,#${m.place(...at)},#${m.box(...size)},$,.${kind}.)`));
    part('Kanal', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [0, 0, 2], [4, 0.2, 0.2]); part('Balk', 'IFCBEAM', 'BEAM', [0, 0, 2.1], [0.2, 4, 0.3]); part('Isolering', 'IFCCOVERING', 'INSULATION', [0, 0, 2], [4, 0.3, 0.3]);
    part('Langvagg', 'IFCWALL', 'SOLIDWALL', [10, 0, 0], [6, 0.2, 2.7]); part('Kortvagg', 'IFCWALL', 'SOLIDWALL', [10.4, 1.05, 0], [0.1, 2, 2.7]); part('Fjarran', 'IFCWALL', 'SOLIDWALL', [40, 0, 0], [1, 0.2, 2.7]);
    // The door as a thing of its own; its free space reaches from x 9.525 to 10.425, so that the short wall goes 75 mm in over it.
    ids.Dorr = m.add(`IFCDOOR('${m.G()}',$,'Dorr',$,$,#${m.place(9.975, 0, 0)},#${m.box(0.9, 0.05, 2.1)},$,2.1,0.9,.DOOR.,.SINGLE_SWING_LEFT.,$)`);
    m.contain(m.storeys[0], Object.values(ids)); const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'I vägen'); created.push(ds.id);
    const bytes = new Uint8Array((await D.require('data/model').original(ds.id)).bytes); const way = D.require('analysis/change-clashes');
    const [x0, x1] = [9.525, 10.425]; const box = [0, 2.1].flatMap((z) => [x0, -0.7, z, x1, -0.7, z, x1, 0.7, z, x0, 0.7, z]);
    const near = { made: [ids.Kanal, ids.Kortvagg], moved: [], tried: [ids.Kanal, ids.Kortvagg], joined: [[ids.Kanal, ids.Isolering]], openings: [{ id: ids.Dorr, box, others: [ids.Kortvagg, ids.Fjarran] }] };
    const got = await way.of(ds.id, bytes, { near }); const said = JSON.stringify(got);
    assert.deepEqual(got.clashes.list.map((x) => [x.kind, x.a.name, x.b.name].join(' ')), ['opening Dorr Kortvagg', got.clashes.list[1].a.name === 'Balk' ? 'clash Balk Kanal' : 'clash Kanal Balk'], said);
    assert.ok(Math.abs(got.clashes.list[0].depth - 0.075) < 0.006, said); assert.ok(got.clashes.list[1].depth > 0.05 && /^\S{22}$/.test(got.clashes.list[1].a.guid || '') && got.clashes.list[1].a.ifc_class.startsWith('Ifc'), said);
    assert.deepEqual([got.clashes.count, got.clashes.left_out, got.clashes.tried, got.clashes.untried], [2, 1, 2, null], said); assert.ok(got.said.length === 2 && got.said.every((x) => !/changes\.near|\{/.test(x)) && got.said[0].includes('Kortvagg (IfcWall)'), said);
    // The duct was moved, and went through the beam in the model as it was too: the change did not make that.
    const moved = await way.of(ds.id, bytes, { near: { made: [], moved: [ids.Kanal], tried: [ids.Kanal], joined: near.joined, openings: [] } }); assert.deepEqual([moved.clashes.count, moved.said], [0, []], JSON.stringify(moved));
    assert.equal(await way.of(ds.id, bytes, { near: { made: [], moved: [], tried: [], joined: [], openings: [] } }), null); assert.equal((await way.of(ds.id, bytes, { near: { error: 'fel' } })).clashes.untried, 'failed', 'said, not kept quiet');
    const large = await way.of(ds.id, /** @type {any} */ ({ length: 41e6 }), { near }); assert.deepEqual([large.clashes.untried, large.said], ['large', [t('changes.near.large')]]);
    return said.slice(0, 500);
  }, 120000);

  test('change-clashes: a duct through a roof of two slabs is one clash with the roof, with the slabs as its parts, as find_clashes tells it', async (assert) => {
    await D.ensure(['draw']); const m = D.require('tests/fixtures/small-ifc').start({ name: 'takplattor.ifc' }); const guid = /** @type {Record<string, string>} */ ({});
    const put = (cls, name, at, size, tail = ',$,.NOTDEFINED.') => m.add(`${cls}('${(guid[name] = m.G())}',$,'${name}',$,$,#${m.place(...at)},${size ? '#' + m.box(...size) : '$'}${tail})`);
    const roof = put('IFCROOF', 'Tak', [0, 0, 0], null); const slabs = [put('IFCSLAB', 'Platta 1', [-1.1, 0, 3], [2, 2, 0.2]), put('IFCSLAB', 'Platta 2', [1.1, 0, 3], [2, 2, 0.2])]; m.aggregate(roof, slabs);
    const duct = put('IFCDUCTSEGMENT', 'Kanal', [0, 0, 3.05], [4, 0.1, 0.1]); const wall = put('IFCWALL', 'Vagg', [1.1, 0, 0], [2, 0.2, 3.1]); m.contain(m.storeys[0], [roof, duct, wall]);
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Takplattor'); created.push(ds.id); const bytes = new Uint8Array((await D.require('data/model').original(ds.id)).bytes); const way = D.require('analysis/change-clashes'); const near = (more) => ({ near: Object.assign({ made: [], moved: [], tried: [], joined: [], openings: [] }, more) });
    const got = await way.of(ds.id, bytes, near({ made: [duct], tried: [duct], joined: [[duct, wall]] })); const said = JSON.stringify(got); assert.deepEqual([got.clashes.count, got.said.length, got.clashes.left_out], [1, 1, 0], said);
    const [one] = got.clashes.list; const k = one.a.name === 'Tak' ? 'a' : 'b'; assert.deepEqual([one[k].guid, one[k].ifc_class, one[k === 'a' ? 'b' : 'a'].name, one.parts.map((x) => [x.side, x.guid, x.ifc_class, x.name].join(' ')).sort()], [guid.Tak, 'IfcRoof', 'Kanal', ['Platta 1', 'Platta 2'].map((x) => [k, guid[x], 'IfcSlab', x].join(' '))], said); assert.ok(got.said[0].includes('Tak (IfcRoof)'), said);
    const after = await commands.run('find_clashes', { a: { dataset: ds.id, types: null }, b: { dataset: ds.id, types: ['IfcDuctSegment'] }, mode: 'intersection' }); assert.ok(after.ok, after.error); const pairOf = (x) => [x.a.guid, x.b.guid].sort().join(' '); assert.ok(after.result.clashes.map(pairOf).includes(pairOf(one)), JSON.stringify(after.result.clashes));
    for (const name of ['check_model_changes', 'change_model']) { const { properties } = commands.get(name).returns; const off = commands.check((name === 'change_model' ? properties : properties.preview.properties).clashes, got.clashes); assert.deepEqual(off, [], name + ' says so in the register'); }
    // The wall under the roof is what a building is made of; and a duct that was moved, and lay in both slabs before, is not the change's.
    const built = await way.of(ds.id, bytes, near({ made: [wall], tried: [wall], joined: [[duct, wall]] })); assert.deepEqual([built.clashes.count, built.clashes.left_out], [0, 1], JSON.stringify(built)); const moved = await way.of(ds.id, bytes, near({ moved: [duct], tried: [duct], joined: [[duct, wall]] })); assert.equal(moved.clashes.count, 0, JSON.stringify(moved));
    return said.slice(0, 400);
  }, 120000);

  test("change-clashes: a wall before a door and a duct through a beam are said by the commands, a schedule's moved days too, and an element read has its documents and entries (?python=1)", async (assert) => {
    let real = false; try { real = new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { /* no address */ }
    await D.ensure(['bearbeta', 'engines', 'recipes', 'model-new', 'draw'], () => true); if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const heard = /** @type {string[]} */ ([]); const log = D.log; D.log = (/** @type {any[]} */ ...x) => { if (x[0] === 'change-clashes') heard.push(x.slice(1).map((y) => String((y && y.stack) || y)).join(' ')); return log.apply(D, x); }; try {
    const run = async (name, args) => { const r = await commands.run(name, args, yes); assert.ok(r.ok, name + ': ' + r.error); return r.result; };
    await D.require('data/python-bridge').bridge.start(); const m = await run('create_dataset', { kind: 'model', name: 'Dörrhuset', values: { storey: 'Plan 1', elevation: 0 } }); created.push(m.id);
    const steps = (list) => JSON.stringify(list); const change = async (list) => { const r = await run('change_model', { dataset: m.id, steps: steps(list), note: null }); assert.ok(r.done, JSON.stringify(r).slice(0, 900)); return r; };
    const rect = { profile: 'rectangle', depth: 6, along: 'x', x: 0.2, y: 0.3 };
    const wall = (name, start, end, thickness) => ({ tool: 'create_wall', name, start, end, thickness, height: 2.7, storey: 'Plan 1' });
    const first = await change([wall('Lång', [0, 0], [6, 0], 0.2), wall('Gavel', [0, 0], [0, 4], 0.2), { tool: 'create_opening', wall_id: 'new-1', offset: 2, sill: 0, width: 0.9, height: 2.1, fill: 'door' }, { tool: 'create_element', ifc_class: 'IfcBeam', predefined_type: 'BEAM', name: 'Hallbalk', at: [0, 2], z: 2.3, rotation: 0, shape: rect }]);
    assert.ok(first.clashes && first.clashes.count === 0 && first.clashes.untried === null, 'walls that meet, and a door in its wall: ' + JSON.stringify([first.clashes, heard]));
    const short = [wall('Kort', [2.875, 0.05], [2.875, 3], 0.1)];
    const tried = await run('check_model_changes', { dataset: m.id, steps: steps(short), preview: true }); const seen = JSON.stringify([tried.preview.clashes, tried.preview.notes]);
    const [hit] = tried.preview.clashes.list.filter((x) => x.kind === 'opening'); assert.ok(hit && hit.a.ifc_class === 'IfcDoor' && hit.b.name === 'Kort' && Math.abs(hit.depth - 0.075) < 0.006, seen); assert.ok(tried.preview.notes.some((x) => x.includes('Kort') && x.includes('75')), seen);
    const duct = await change([{ tool: 'create_run', ifc_class: 'IfcDuctSegment', path: [[1, 1, 2.4], [1, 4, 2.4], [4, 4, 2.4]], shape: { profile: 'rectangle', x: 0.2, y: 0.2 }, name: 'Kanal' }]); const told = JSON.stringify([duct.clashes, duct.notes]);
    assert.ok(duct.clashes.list.length === 1 && duct.clashes.list[0].kind === 'clash' && [duct.clashes.list[0].a.name, duct.clashes.list[0].b.name].includes('Hallbalk'), told); assert.ok(duct.notes.some((x) => x.includes('Hallbalk')), told);
    // A name alone puts nothing in the way: no new hit, though the duct is still there.
    const long = first.created.find((x) => x.name === 'Lång').guid; const named = await change([{ tool: 'set_entity_attributes', id: long, attributes: { Name: 'Långvägg' } }]); assert.equal(named.clashes, null, JSON.stringify(named.clashes));
    // The schedule: the days it was given stay while its tasks lie between them, and a task outside moves them, which is said (P-3049, P-3084).
    const diary = await change([{ tool: 'create_work_schedule', name: 'Loggbok', start: '2026-03-01', finish: '2026-03-31' }]); const schedule = diary.created.find((x) => x.ifc_class === 'IfcWorkSchedule').guid;
    const days = async () => (/IFCWORKSCHEDULE\([^;]*;/i.exec(new TextDecoder().decode((await D.require('data/model').original(m.id)).bytes)) || [''])[0].match(/'\d{4}-\d\d-\d\d/g).slice(-2).map((x) => x.slice(1));
    const task1 = (name, day) => [{ tool: 'create_task', schedule, name, start: day, finish: day }]; const about = (r) => r.notes.filter((x) => x.includes('Loggbok')); const words = D.require('ai/core-words');
    const post = await change(task1('Besiktning', '2026-03-08')); assert.deepEqual([await days(), about(post)], [['2026-03-01', '2026-03-31'], []], 'the given days stay, and nothing is said');
    const early = await change(task1('Förbesiktning', '2026-02-20')); assert.deepEqual([await days(), about(early).length], [['2026-02-20', '2026-03-31'], 1], JSON.stringify(early.notes)); assert.ok(['2026-02-20', '2026-03-01'].every((x) => about(early)[0].includes(x)), about(early)[0]);
    const late = await change(task1('Efterkontroll', '2026-04-02')); assert.deepEqual([await days(), about(late).length], [['2026-02-20', '2026-04-02'], 1], JSON.stringify(late.notes)); assert.ok(['2026-04-02', '2026-03-31'].every((x) => about(late)[0].includes(x)), about(late)[0]);
    for (const r of [early, late]) assert.ok(!words.noteOf(about(r)[0]).startsWith('the work schedule'), 'the panel says it in its own words');
    const later = await change(task1('Slutsyn', '2026-04-10')); assert.deepEqual([await days(), about(later)], [['2026-02-20', '2026-04-10'], []], 'told once');
    // The door's own certificate and entry, tied to it in the file.
    const text = new TextDecoder().decode((await D.require('data/model').original(m.id)).bytes); const at = (cls, name) => Number((new RegExp(`^#(\\d+)\\s*=\\s*${cls}\\([^;]*?'${name}'`, 'im').exec(text) || [])[1]); const task = at('IFCTASK', 'Besiktning'); const door = Number((/^#(\d+)\s*=\s*IFCDOOR\(/im.exec(text) || [])[1]); assert.ok(task && door, `${task} ${door}`);
    const more = [`#990001=IFCDOCUMENTINFORMATION('SC-1','Typgodkännande',$,$,$,$,$,$,$,$,$,$,$,$,'2030-01-01',$,$);`.replace('ä', '\\X2\\00E4\\X0\\'), `#990002=IFCRELASSOCIATESDOCUMENT('1aaaaaaaaaaaaaaaaaaaa1',$,$,$,(#${door}),#990001);`, `#990003=IFCRELASSIGNSTOPROCESS('1aaaaaaaaaaaaaaaaaaaa2',$,$,$,(#${door}),$,#${task},$);`];
    const own = await D.require('io/import').run(new File([text.replace(/ENDSEC;\s*END-ISO-10303-21;/, () => more.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;')], 'dorrhus.ifc'), { format: 'model' }, null, 'Dörrhuset med intyg'); created.push(own.id);
    const read = await run('read_element', { dataset: own.id, id: door }); assert.deepEqual([read.documents.count, read.documents.documents[0].name, read.documents.documents[0].identification, read.documents.documents[0].valid_until], [1, 'Typgodkännande', 'SC-1', '2030-01-01'], JSON.stringify(read.documents));
    assert.deepEqual([read.tasks.count, read.tasks.tasks[0].name, read.tasks.tasks[0].schedule, read.tasks.tasks[0].start.slice(0, 10)], [1, 'Besiktning', 'Loggbok', '2026-03-08'], JSON.stringify(read.tasks)); assert.equal(read.task, undefined);
    const entry = await run('read_element', { dataset: own.id, id: task }); assert.deepEqual([entry.task.schedule, entry.task.finish.slice(0, 10), entry.task.elements.count, entry.task.elements.elements[0].id], ['Loggbok', '2026-03-08', 1, door], JSON.stringify(entry.task));
    return `${seen}\n${told}`.slice(0, 900);
    } finally { D.log = log; }
  }, 900000);

  test('change-clashes: change_model with a duct through a roof of two slabs tells one clash with the roof and its parts, as find_clashes does afterwards (?python=1)', async (assert) => {
    let real = false; try { real = new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { /* no address */ }
    await D.ensure(['bearbeta', 'engines', 'recipes', 'model-new', 'draw'], () => true); if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const run = async (name, args) => { const r = await commands.run(name, args, yes); assert.ok(r.ok, name + ': ' + r.error); return r.result; }; await D.require('data/python-bridge').bridge.start();
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'taket.ifc' }); const guid = /** @type {Record<string, string>} */ ({});
    const put = (cls, name, at, size) => m.add(`${cls}('${(guid[name] = m.G())}',$,'${name}',$,$,#${m.place(...at)},${size ? '#' + m.box(...size) : '$'},$,.NOTDEFINED.)`);
    const roof = put('IFCROOF', 'Tak', [0, 0, 0], null); m.aggregate(roof, [put('IFCSLAB', 'Platta 1', [-1.1, 0, 3], [2, 2, 0.2]), put('IFCSLAB', 'Platta 2', [1.1, 0, 3], [2, 2, 0.2])]); m.contain(m.storeys[0], [roof]);
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Taket'); created.push(ds.id);
    const steps = JSON.stringify([{ tool: 'create_run', ifc_class: 'IfcDuctSegment', path: [[-2.5, 0, 3.1], [2.5, 0, 3.1]], shape: { profile: 'rectangle', x: 0.1, y: 0.1 }, storey: 'Plan 1', name: 'Kanal' }]);
    const check = (/** @type {any} */ clashes, /** @type {string[]} */ notes, /** @type {string} */ what) => {
      const said = what + ': ' + JSON.stringify([clashes, notes]); assert.ok(clashes && clashes.count === 1 && clashes.untried === null, said); const [one] = clashes.list; const k = one.a.ifc_class === 'IfcRoof' ? 'a' : 'b'; const other = one[k === 'a' ? 'b' : 'a'];
      assert.deepEqual([one.kind, one[k].guid, one[k].name, other.ifc_class, one.parts.map((x) => [x.side, x.guid, x.ifc_class, x.name].join(' ')).sort()], ['clash', guid.Tak, 'Tak', 'IfcDuctSegment', ['Platta 1', 'Platta 2'].map((x) => [k, guid[x], 'IfcSlab', x].join(' '))], said);
      assert.ok(notes.some((x) => x.includes('Tak (IfcRoof)')), said); return other.guid;
    };
    const tried = await run('check_model_changes', { dataset: ds.id, steps, preview: true }); check(tried.preview.clashes, tried.preview.notes, 'preview');
    const done = await run('change_model', { dataset: ds.id, steps, note: null }); assert.ok(done.done, JSON.stringify(done).slice(0, 900)); const duct = check(done.clashes, done.notes, 'change');
    const after = await run('find_clashes', { a: { dataset: ds.id, types: null }, b: { dataset: ds.id, types: ['IfcDuctSegment'] }, mode: 'intersection' }); assert.deepEqual(after.clashes.map((x) => [x.a.guid, x.b.guid].sort()), [[guid.Tak, duct].sort()], JSON.stringify(after.clashes));
    return JSON.stringify(done.clashes).slice(0, 700);
  }, 900000);

  test('change-clashes: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => null);
    assert.ok(true); return 'ok';
  });
})();

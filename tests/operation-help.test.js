// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the help of the operations (data/operation-help): what holds now without the catalogue's versions, a part for each kind of building
 * element with nothing left out (P-3026), and the logbook and reuse found by the words a person has for them, with an example that works
 * (P-3052). With ?python=1 the example is run on a house, and a schedule's given days are held against its tasks (P-3049). Made-up data.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n'); const datasets = D.require('data/datasets'); const commands = D.require('data/commands'); const help = D.require('data/operation-help');
  const groups = () => D.ensure(['flows', 'import', 'engines', 'recipes', 'model-new', 'ai', 'ai-tools']);
  const ask = async (/** @type {any} */ assert, /** @type {string} */ name, /** @type {any} */ args) => { const r = await commands.run(name, args); assert.ok(r.ok, name + ': ' + r.error); return r.result; };
  const VERSION = /catalogue \d|since \d+\.\d+\.\d+/i;

  test('operation help: a version is taken out of a sentence and what it says stays', async (assert) => {
    for (const [text, now] of [
      ['Lays it. Since catalogue 1.53.0 too storey may be a facility.', 'Lays it. storey may be a facility.'], ['Lays it. Since catalogue 1.49.0 a flight is a part.', 'Lays it. A flight is a part.'], ['SLIDING or, since catalogue 1.58.0, NOTDEFINED when it is not known', 'SLIDING or NOTDEFINED when it is not known'],
      ['slant leans the wall (catalogue 1.48.0): degrees', 'slant leans the wall: degrees'], ['with a mitre (since catalogue 1.107.0; it was left as drawn before), and', 'with a mitre, and'], ['copied (since catalogue 1.58.0; before, it listed each).', 'copied.'], ['is moved (0 upright; catalogue 1.48.0), and', 'is moved (0 upright), and'],
      ['are removed too since 1.49.0.', 'are removed too.'], ['only with path (since catalogue 1.85.0 in IFC4)', 'only with path (in IFC4)'], ['written by Bonsai 0.8.1.', 'written by Bonsai 0.8.1.'], ['the catalogue of the library', 'the catalogue of the library'],
    ]) assert.equal(help.now(text, ['storey']), now, text);
    return 'ok';
  });

  test('operation help: no answer names a version, nothing else of the catalogue is lost, and the catalogue is as it was (P-3026)', async (assert) => {
    await groups(); const tools = D.require('ai/write-tools').TOOLS; const words = (/** @type {string} */ s) => (s.toLowerCase().match(/[\p{L}\p{N}_.]*[\p{L}\p{N}_]/gu) || []); let long = 0;
    const list = (await ask(assert, 'list_operations', { group: 'model', text: null })).operations; assert.ok(!VERSION.test(JSON.stringify(list)), 'the list');
    for (const tool of tools) {
      const before = tool.description; const now = help.now(before); assert.ok(!VERSION.test(now), tool.name); const odd = (now.match(/.{0,12}(?: [,.;)]|,,|\( |\(\)).{0,6}/g) || []).filter((/** @type {string} */ x) => !before.includes(x)); assert.deepEqual(odd, [], tool.name + ' has lost a word');
      const told = help.told(tool.name, before, help.namesIn(tool.parameters)); const all = help.sentences(help.now(before, help.namesIn(tool.parameters))); const kept = [told.common].concat(told.parts.map((/** @type {any} */ p) => p.text));
      if (told.parts.length) { long++; for (const s of all) assert.ok(kept.some((x) => x.includes(s)), tool.name + ' has lost: ' + s); assert.ok(told.common.length < before.length / 2 + 200, `${tool.name}: ${told.common.length} of ${before.length}`); }
      // Only the words that say when it came are gone.
      const left = words(now); const gone = words(before).length - left.length; const versions = (before.match(/\d+\.\d+\.\d+/g) || []).length; assert.ok(gone <= versions * 12, `${tool.name}: ${gone} words for ${versions} versions`);
      assert.equal(tool.description, before);
    }
    assert.equal(long, Object.keys(help.PARTED).length); return 'ok';
  }, 60000);

  test('operation help: a long operation names its parts, each described by its address with the arguments that are its own (P-3026)', async (assert) => {
    await groups(); const whole = await ask(assert, 'describe_operation', { operation: 'model.create_element' }); assert.ok(whole.parts.includes('model.create_element.stair') && !/riser_height and tread_length in metres/.test(whole.help) && whole.parameters.properties.curtain, whole.parts.join());
    const stair = await ask(assert, 'describe_operation', { operation: 'model.create_element.stair' }); const p = stair.parameters.properties;
    assert.ok(stair.address === 'model.create_element.stair' && /riser_height and tread_length in metres/.test(stair.help) && p.stair && p.storey && !p.curtain && !p.railing && !p.ramp && !stair.parts, Object.keys(p).join()); assert.ok(stair.parameters.required.every((/** @type {string} */ k) => p[k]), 'what must be there is told');
    assert.ok(!VERSION.test(JSON.stringify([whole, stair])));
    for (const [part, says] of [['railing', 'how its rails end there'], ['ramp', 'IfcRampFlight'], ['alignment', 'a ballast bed'], ['curtain_wall', 'bay_width']]) assert.ok((await ask(assert, 'describe_operation', { operation: 'model.create_element.' + part })).help.includes(says), part);
    const none = await commands.run('describe_operation', { operation: 'model.create_element.moon' }); assert.ok(!none.ok && none.error.includes('stair') && none.error.includes('moon'), none.error);
    const bare = await commands.run('describe_operation', { operation: 'model.create_wall.stair' }); assert.ok(!bare.ok, 'an operation without parts has none');
    const row = (await ask(assert, 'list_operations', { group: 'model', text: null })).operations.find((/** @type {any} */ o) => o.id === 'edit_element'); assert.ok(row.parts.includes('model.edit_element.roof'), JSON.stringify(row));
    const calls = D.require('data/code-commands').session({ language: 'python' }); try {
      const said = await calls.ask('?help', JSON.stringify({ name: 'model.create_element' })); assert.ok(said.ok && said.result.includes(t('code.help.parts', { list: whole.parts.join(', ') })) && !VERSION.test(said.result), said.error); const one = await calls.ask('?help', JSON.stringify({ name: 'model.create_element.stair' })); assert.ok(one.ok && one.result.includes('riser_height') && one.result.length < said.result.length, one.error);
    } finally { await calls.end(); }
    return `${whole.help.length} and ${stair.help.length} characters`;
  }, 60000);

  test('operation help: the logbook and reuse are found by the words for them in three languages, with an example that is whole (P-3052)', async (assert) => {
    await groups(); const writeTools = D.require('ai/write-tools');
    for (const [id, first, texts] of [['logbook', 'model.create_work_schedule', ['logbook', 'log book', 'loggbok', 'byggnadens loggbok', 'Dagbok', 'diary', 'Logbuch', 'Gebäudelogbuch', 'Bautagebuch']], ['reuse', 'model.create_group', ['reuse', 're-use', 'reused doors', 'återbruk', 'återbrukade dörrar', 'återanvända', 'Wiederverwendung', 'wiederverwenden']]]) {
      for (const text of /** @type {string[]} */ (texts)) for (const group of [null, 'model']) {
        const r = await ask(assert, 'list_operations', { group, text }); assert.equal(r.operations[0].address, first, text); assert.ok(r.example && r.example.command === 'change_model' && r.example.about === t('commands.how.' + id) && !r.partly, text);
      }
    }
    for (const how of help.HOW) {
      const all = (await ask(assert, 'list_operations', { group: null, text: how.words[0] })).operations.map((/** @type {any} */ o) => o.address); assert.deepEqual(all.slice(0, how.operations.length), how.operations, 'all of them are there');
      const cs = writeTools.create('how-' + how.id); for (const { tool, ...args } of how.steps) { const said = writeTools.call(cs, tool, JSON.parse(JSON.stringify(args).replace(/"GlobalId"/g, '"0Litet0000000000000048"'))); assert.ok(!said.error, tool + ': ' + said.error); }
    }
    const wall = await ask(assert, 'list_operations', { group: 'model', text: 'wall' }); assert.ok(!wall.example && wall.operations[0].address.includes('wall')); assert.ok(!(await ask(assert, 'list_operations', { group: 'table', text: 'loggbok' })).example, 'a group without them');
    return 'ok';
  }, 60000);

  test('operation help: the examples work on a house, and a schedule keeps the days it was given or says that they moved (?python=1)', async (assert) => {
    let real = false; try { real = new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { /* no address */ }
    await groups(); if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them)';
    const run = async (/** @type {string} */ name, /** @type {any} */ args) => { const r = await commands.run(name, args, { approve: async () => true }); assert.ok(r.ok, name + ': ' + r.error); return r.result; };
    await D.require('data/python-bridge').bridge.start(); const m = await run('create_dataset', { kind: 'model', name: 'Exempelhuset', values: { storey: 'Plan 1', elevation: 0 } });
    try {
      const change = async (/** @type {any[]} */ steps) => { const r = await run('change_model', { dataset: m.id, steps: JSON.stringify(steps), note: null }); assert.ok(r.done, JSON.stringify(r).slice(0, 900)); return r; };
      const made = await change([{ tool: 'create_wall', name: 'Vägg', start: [0, 0], end: [6, 0], thickness: 0.2, height: 2.7, storey: 'Plan 1' }]); const wall = made.created.find((/** @type {any} */ x) => x.name === 'Vägg').guid;
      const text = async () => new TextDecoder().decode((await D.require('data/model').original(m.id)).bytes);
      for (const how of help.HOW) await change(JSON.parse(JSON.stringify((await run('list_operations', { group: 'model', text: how.words[0] })).example.steps).replace(/"GlobalId"/g, JSON.stringify(wall))));
      const read = await D.require('data/log-events').load((await D.require('data/model').original(m.id)).bytes); const [event] = read.events; assert.ok(read.diary && read.events.length === 1 && event.done && event.day === '2026-12-01' && event.elements.length === 1, JSON.stringify([read.diary, read.events]).slice(0, 700));
      const { rows } = await D.require('analysis/reuse').gather(m.id, read); assert.deepEqual(rows.map((/** @type {any} */ r) => [r.name, r.stock, r.condition, r.day]), [['Vägg', 'Reuse', 'Good', '2026-12-01']]);
      // The days a schedule was given, and what is said when a task's new days go outside them (P-3049).
      const plan = (await change([{ tool: 'create_work_schedule', name: 'Tidplan', predefined_type: 'PLANNED', start: '2027-03-01', finish: '2027-06-30' }])).created.find((/** @type {any} */ x) => x.ifc_class === 'IfcWorkSchedule').guid;
      const days = async () => ((/IFCWORKSCHEDULE\([^;]*'Tidplan'[^;]*;/i.exec(await text()) || [''])[0].match(/'\d{4}-\d\d-\d\d/g) || []).slice(-2).map((x) => x.slice(1)); const about = (/** @type {any} */ r) => r.notes.filter((/** @type {string} */ x) => x.includes('Tidplan'));
      const task = await change([{ tool: 'create_task', schedule: plan, name: 'Stomme', start: '2027-04-01', finish: '2027-05-15' }]); assert.deepEqual([await days(), about(task)], [['2027-03-01', '2027-06-30'], []]); const id = task.created.find((/** @type {any} */ x) => x.ifc_class === 'IfcTask').guid;
      const inside = await change([{ tool: 'set_task_time', task: id, start: '2027-03-10', finish: '2027-06-20' }]); assert.deepEqual([await days(), about(inside)], [['2027-03-01', '2027-06-30'], []], 'moved inside them');
      const outside = await change([{ tool: 'set_task_time', task: id, start: '2027-02-15', finish: '2027-07-09' }]); const said = about(outside); assert.deepEqual(await days(), ['2027-02-15', '2027-07-09']); assert.ok(said.length === 2 && ['2027-02-15', '2027-03-01', '2027-07-09', '2027-06-30'].every((x) => said.join(' ').includes(x)), JSON.stringify(outside.notes));
      return said.join(' | ');
    } finally { await datasets.remove(m.id); }
  }, 240000);
})();

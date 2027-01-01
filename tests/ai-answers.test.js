// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what the answers to an AI say by themselves: a read asks the person whether Python may start and how it is started after a no
 * (P-3023), a deleted door takes its hole along unless the step says that it stays, and the answer says which (P-3024, P-3253), and a change says which rooms it
 * leaves without a way in or reached only through another room (P-3025). Python never starts here: its start is an answer of the test's.
 * Made-up data, nothing on the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets');
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) { for (const until = performance.now() + ms; ;) { const v = await fn(); if (v) return v; if (performance.now() > until) throw new Error('waited for ' + what); await new Promise((r) => setTimeout(r, 40)); } }
  const take = async (/** @type {string} */ text, /** @type {string} */ name) => D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name);

  test('ai answers: a read asks the person whether Python may start, starts it after a yes, and says how it is started after a no (P-3023)', async (assert) => {
    await D.ensure(['flows', 'engines', 'recipes', 'model-new', 'ai']); const commands = D.require('data/commands'); const ifcOps = D.require('data/ifc-ops'); const { bridge } = D.require('data/python-bridge');
    const m = await datasets.create({ name: 'Startprovets hus', columns: [{ name: 'id', type: 'integer' }], rows: [[1]], kind: 'model' });
    const kept = { read: ifcOps.coreRead, topology: ifcOps.topologyOf, state: bridge.state }; const starts = /** @type {any[]} */ ([]); const asked = /** @type {any[]} */ ([]); let yes = false;
    const approve = async (/** @type {any} */ cmd, /** @type {any} */ args) => { asked.push([cmd.name, String((args && args.reason) || '')]); await new Promise((r) => setTimeout(r, 20)); return yes; };
    const ai = { ai: true, by: { way: 'bridge', name: 'Provprogrammet', version: '1' }, approve }; const idle = () => { bridge.state = 'idle'; asked.length = starts.length = 0; };
    try {
      bridge.start = async (/** @type {any} */ o) => { starts.push(o || {}); bridge.state = 'ready'; }; ifcOps.coreRead = async () => ({ count: 0, classes: {}, elements: [], more: 0 }); ifcOps.topologyOf = async () => [{ storey: 'Plan 1' }];
      idle(); const no = await commands.run('find_elements', { dataset: m.id }, ai);
      assert.deepEqual([no.ok, no.refused, no.error, starts.length], [false, true, t('commands.err.python.read'), 0]); assert.ok(/start_python/.test(no.error), no.error);
      assert.ok(asked.length === 1 && asked[0][0] === 'start_python' && asked[0][1].includes(m.name), JSON.stringify(asked));
      yes = true; idle(); const both = await Promise.all([commands.run('find_elements', { dataset: m.id }, ai), commands.run('find_elements', { dataset: m.id }, ai)]);
      assert.ok(both.every((x) => x.ok), JSON.stringify(both)); assert.equal(asked.length, 1, 'two reads at once ask once'); assert.ok((await commands.run('find_elements', { dataset: m.id }, ai)).ok && asked.length === 1, 'a Python that runs is not asked about');
      idle(); const topo = await commands.run('query_model', { dataset: m.id, tool: 'get_topology', arguments: null }, ai); assert.ok(topo.ok && topo.result.storeys.length === 1 && asked.length === 1, JSON.stringify(topo));
      idle(); const alone = await commands.run('find_elements', { dataset: m.id }, { ai: true }); assert.ok(!alone.ok && alone.error === t('commands.err.python.read') && !starts.length, 'nobody to ask');
      idle(); assert.ok((await commands.run('find_elements', { dataset: m.id }, { trusted: true, unattended: true })).ok); assert.deepEqual([starts, asked.length], [[{ ask: false }], 0], 'a run nobody watches asks for nothing');
      idle(); assert.ok((await commands.run('find_elements', { dataset: m.id }, { trusted: true })).ok); assert.equal(asked.length, 0, 'the person\'s own run is their yes');
      idle(); const begun = await commands.run('start_python', { reason: 'Prov' }, ai); assert.ok(begun.ok && begun.result.running === true && starts.length === 1 && asked.length === 1, JSON.stringify(begun));
      idle(); assert.ok((await commands.run('start_python', { reason: null }, { ai: true })).refused && !starts.length, 'never without the person');
      const answer = D.require('ui/approve').approve({ name: 'start_python' }, { reason: 'Hitta byggdelar' }, { source: 'bridge' });
      const box = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('dialog[open] [data-assistant-approve="start_python"]'), 10000, 'the question')); const said = box.textContent || '';
      assert.ok(said.includes(t('commands.do.start_python')) && said.includes('Hitta byggdelar') && said.includes(t('approve.python.hint')) && !said.includes(t('assistant.approve.hint')), said);
      /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (box.closest('dialog')).querySelectorAll('.dm-dialog-actions dm-button button')[0]).click(); assert.equal(await answer, false);
    } finally { delete bridge.start; bridge.state = kept.state; ifcOps.coreRead = kept.read; ifcOps.topologyOf = kept.topology; await datasets.remove(m.id); }
    return 'ok';
  }, 60000);

  test('ai answers: a deleted door takes the hole in the wall along unless the step says that it stays, and the answer says which (P-3024, P-3253)', async (assert) => {
    await D.ensure(['flows', 'import', 'ai']); const commands = D.require('data/commands'); const s = D.require('tests/fixtures/small-ifc').start({ name: 'halet.ifc' }); const guid = /** @type {Record<string, string>} */ ({}); const ids = /** @type {Record<string, number>} */ ({});
    const put = (/** @type {string} */ cls, /** @type {string} */ name, /** @type {string} */ rest, /** @type {number} */ x, /** @type {number} */ dx, /** @type {string} */ key = name) => { guid[key] = s.G(); ids[key] = s.add(`${cls}('${guid[key]}',$,'${name}',$,$,#${s.place(x)},#${s.box(dx, 0.2, 2)},$,${rest})`); return ids[key]; };
    const wall = put('IFCWALL', 'Vagg soder', '.SOLIDWALL.', 0, 8);
    for (const [name, x] of /** @type {Array<[string, number]>} */ ([['Dorr A', -2], ['Dorr B', 2]])) {
      const o = put('IFCOPENINGELEMENT', name, '.OPENING.', x, 1, 'hal ' + name); const d = put('IFCDOOR', name, '2.,1.,.DOOR.,$,$', x, 1); s.add(`IFCRELVOIDSELEMENT('${s.G()}',$,$,$,#${wall},#${o})`); s.add(`IFCRELFILLSELEMENT('${s.G()}',$,$,$,#${o},#${d})`);
    }
    // A hole of its own, in which no door or window stands.
    const open = put('IFCOPENINGELEMENT', 'Genomgang', '.OPENING.', 0, 0.5); s.add(`IFCRELVOIDSELEMENT('${s.G()}',$,$,$,#${wall},#${open})`);
    s.contain(s.storeys[0], [wall, ids['Dorr A'], ids['Dorr B']]); const model = await D.require('io/import').run(s.file(), { format: 'model' }, null, 'Hus med hål');
    const tried = async (/** @type {any[]} */ steps) => { const r = await commands.run('check_model_changes', { dataset: model.id, steps: JSON.stringify(steps), preview: false }, { ai: true }); assert.ok(r.ok && !r.result.wrong, JSON.stringify(r)); return r.result.steps; };
    const del = (/** @type {any[]} */ ...list) => ({ tool: 'delete_elements', ids: list, confirm: true }); const keep = (/** @type {any[]} */ ...list) => Object.assign(del(...list), { opening: 'keep' });
    const stepWriter = D.require('ai/step-writer'); const writeTools = D.require('ai/write-tools'); const holes = D.require('data/open-holes'); const gone = (/** @type {any} */ x) => (x.openings_deleted || []).map((/** @type {any} */ o) => o.id);
    try {
      // Every way in: the command (which the command line, MCP and dm_run run), the AI's own step, a step it mends, and Python's change set.
      const [first] = await tried([del(guid['Dorr A'])]);
      assert.deepEqual([gone(first), first.next, first.holes], [[guid['hal Dorr A']], undefined, undefined]); assert.ok(/the hole goes too/.test(first.note) && first.note.includes('Vagg soder') && first.description.includes(guid['hal Dorr A']), JSON.stringify(first));
      const cs = writeTools.create(model.id); const said = await stepWriter.call(cs, 'delete_elements', { ids: [guid['Dorr A']], confirm: true }); assert.deepEqual([gone(said), cs.ops[0].ids], [[guid['hal Dorr A']], [guid['Dorr A'], guid['hal Dorr A']]]);
      const mended = await stepWriter.call(cs, 'revise_step', { step: 1, tool: null, arguments: JSON.stringify({ ids: [guid['Dorr B']], confirm: true, opening: 'keep' }), remove: null });
      assert.deepEqual([gone(mended), cs.ops[0].ids, mended.holes.length, Object.keys(writeTools.toModel(cs)[0])], [[], [guid['Dorr B']], 1, ['tool', 'ids', 'confirm']], 'kept, and the core is not told of it');
      const code = await holes.wide(model.id, [{ tool: 'delete_elements', args: { ids: [guid['Dorr A']], confirm: true } }, { tool: 'delete_elements', args: { ids: [guid['Dorr B']], confirm: true, opening: 'keep' } }]);
      assert.deepEqual([code.steps.map((/** @type {any} */ x) => x.args.ids.length), code.words], [[2, 1], [t('holes.gone', { n: 1, names: 'Vagg soder' }), t('holes.stay', { n: 1, names: 'Vagg soder' })]]);
      const apart = await tried([del(guid['Dorr A']), del(guid['Dorr B'])]); assert.deepEqual(apart.map(gone), [[guid['hal Dorr A']], [guid['hal Dorr B']]]);
      assert.ok((await tried([del(guid['Vagg soder'])])).concat(await tried([del(guid['Genomgang'])]), await tried([del(guid['Dorr A'], guid['Dorr B'])])).every((/** @type {any} */ x) => !gone(x).includes(guid.Genomgang)), 'a hole of its own is never taken');
      const wrong = await commands.run('check_model_changes', { dataset: model.id, steps: JSON.stringify([Object.assign(del(guid['Dorr A']), { opening: 'open' })]), preview: false }, { ai: true }); assert.ok(wrong.result.wrong === 1, JSON.stringify(wrong));
      const told = (await commands.explain('change_model', { dataset: model.id, steps: JSON.stringify([del(guid['Dorr A'])]) })).steps[0]; assert.equal(told.note, t('holes.gone', { n: 1, names: 'Vagg soder' }), 'and the person reads it before the yes');
      const [one] = await tried([keep(guid['Dorr A'])]);
      assert.deepEqual(one.next, { tool: 'delete_elements', args: { ids: [guid['hal Dorr A']], confirm: true } }); assert.ok(one.note.includes(guid['hal Dorr A']) && one.note.includes('Vagg soder') && /the hole stays/.test(one.note), one.note);
      const [two] = await tried([keep(ids['Dorr A'], ids['Dorr B'])]); assert.equal(two.holes.length, 2, 'also by their ids');
      // A door drawn and deleted in the same change: nothing names its hole, and the answer says that it stays.
      const draw = { tool: 'create_opening', wall_id: guid['Vagg soder'], fill: 'door', width: 0.9, height: 2, offset: 3.2, sill: 0 };
      const same = (await tried([draw, del('new-1')]))[1]; assert.ok(/the hole drawn with new-1 .*stays/.test(same.note) && !same.next && !same.openings_deleted, JSON.stringify(same));
      assert.equal((await commands.explain('change_model', { dataset: model.id, steps: JSON.stringify([draw, del('new-1')]) })).steps[1].note, t('holes.drawn', { n: 1 }), 'and the person reads it before the yes');
      assert.ok(!(await tried([draw, del('new-1', guid['Vagg soder'])]))[1].note, 'the wall goes, and the hole with it');
      // The wall by its number in one step and by its GlobalId in another (P-3278).
      const byNumber = Object.assign({}, draw, { wall_id: ids['Vagg soder'] });
      for (const steps of [[byNumber, del('new-1', guid['Vagg soder'])], [draw, del('new-1', ids['Vagg soder'])], [byNumber, del('new-1'), del(guid['Vagg soder'])]]) assert.ok((await tried(steps)).every((/** @type {any} */ x) => !x.note || !/stays/.test(x.note)), 'the wall goes: ' + JSON.stringify(steps));
      assert.ok(/stays in the wall/.test((await tried([byNumber, del('new-1', ids['Dorr A'])]))[1].note), 'and stays with a wall that stays');
      // Ändringar in the AI panel says the same at its steps as the approval (P-3277).
      const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: model.id, mode: 'change', preview: () => {} }); document.body.appendChild(panel.el);
      try {
        const steps = [draw, del('new-1'), del(guid['Dorr A']), keep(guid['Dorr B'])]; const notes = (await commands.explain('change_model', { dataset: model.id, steps: JSON.stringify(steps) })).steps.map((/** @type {any} */ x) => x.note || '');
        assert.deepEqual(notes, ['', t('holes.drawn', { n: 1 }), t('holes.gone', { n: 1, names: 'Vagg soder' }), t('holes.stay', { n: 1, names: 'Vagg soder' })], 'the approval');
        for (const { tool, ...args } of steps) { const got = await stepWriter.call(panel.state.changeset, tool, args); assert.ok(got.ok, JSON.stringify(got)); } panel.render();
        const lines = () => Array.from(panel.el.querySelectorAll('[data-ai-changes] > li'), (li) => { const x = /** @type {any} */ (li.querySelector('[data-ai-step-holes]')); return x && !x.hidden ? x.textContent : ''; });
        await waitFor(() => lines().filter(Boolean).length === 3, 10000, 'what the list says of the holes: ' + JSON.stringify(lines())); assert.deepEqual(lines(), notes, 'the list says it in the same words');
      } finally { panel.destroy(); panel.el.remove(); }
      for (const steps of [[del(guid['Dorr A'], guid['hal Dorr A'])], [del(guid['Dorr A']), one.next && del(...one.next.args.ids)], [del(guid['Dorr A'], guid['Vagg soder'])], [del(guid['Vagg soder'])]]) assert.ok((await tried(steps)).every((/** @type {any} */ x) => !x.holes), 'nothing is left: ' + JSON.stringify(steps));
      const left = (await commands.explain('change_model', { dataset: model.id, steps: JSON.stringify([keep(guid['Dorr A'])]) })).steps[0]; assert.equal(left.note, t('holes.stay', { n: 1, names: 'Vagg soder' }), 'also of one that stays');
      const answer = D.require('ui/approve').approve({ name: 'change_model' }, { dataset: model.id, steps: JSON.stringify([keep(guid['Dorr A'])]) }, { source: 'bridge' });
      const line = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('dialog[open] [data-approve-note]'), 10000, 'the note')); assert.equal(line.textContent, left.note);
      /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (line.closest('dialog')).querySelectorAll('.dm-dialog-actions dm-button button')[0]).click(); await answer;
    } finally { await datasets.remove(model.id); }
    return 'ok';
  }, 60000);

  test('ai answers: a saved step that deletes a door gives the core what it was saved with and the same file, taken back, done again and built anew, and only a new step takes the hole along, with its id in the step, also from a saved flow (P-3253)', async (assert) => {
    await D.ensure(['flows', 'import', 'recipes', 'ai']); const commands = D.require('data/commands'); const recipes = D.require('data/recipes'); const models = D.require('data/model'); const { bridge } = D.require('data/python-bridge');
    const s = D.require('tests/fixtures/small-ifc').start({ name: 'sparat.ifc' }); const guid = /** @type {Record<string, string>} */ ({});
    const put = (/** @type {string} */ cls, /** @type {string} */ name, /** @type {string} */ rest, /** @type {number} */ dx) => { guid[name] = s.G(); return s.add(`${cls}('${guid[name]}',$,'${name}',$,$,#${s.place(0)},#${s.box(dx, 0.2, 2)},$,${rest})`); };
    const wall = put('IFCWALL', 'Vagg', '.SOLIDWALL.', 8); const hole = put('IFCOPENINGELEMENT', 'Hal', '.OPENING.', 1); const door = put('IFCDOOR', 'Dorr', '2.,1.,.DOOR.,$,$', 1);
    s.add(`IFCRELVOIDSELEMENT('${s.G()}',$,$,$,#${wall},#${hole})`); s.add(`IFCRELFILLSELEMENT('${s.G()}',$,$,$,#${hole},#${door})`); s.contain(s.storeys[0], [wall, door]);
    const base = await s.file().text(); const made = /** @type {any[]} */ ([]); const given = /** @type {any[]} */ ([]);
    const open = async (/** @type {string} */ name) => { const d = await take(base, name); made.push(d.id); return d; }; const textOf = async (/** @type {string} */ id) => new TextDecoder().decode((await models.original(id)).bytes);
    // The core's part, as far as it matters here: the elements named go, and nothing else.
    const real = { run: bridge.runIfcChangeset, state: bridge.state };
    bridge.runIfcChangeset = async (/** @type {any[]} */ changes, /** @type {any} */ file) => {
      given.push(JSON.parse(JSON.stringify(changes))); const ids = changes.flatMap((c) => c.ids); const text = new TextDecoder().decode(file.ifc).split('\n').filter((line) => !ids.some((/** @type {string} */ x) => line.includes(`'${x}'`))).join('\n');
      return { bytes: new TextEncoder().encode(text), info: { elements: 2, entities: 1, file: 'sparat.ifc', operations: changes.length, created: [], changed: [], deleted: ids.map((/** @type {string} */ x) => ({ id: 1, guid: x })), findings: [], errors: 0 }, log: [], sums: { was: '', now: '' } };
    };
    const old = { changes: JSON.stringify([{ tool: 'delete_elements', ids: [guid.Dorr], confirm: true }]), provenance: JSON.stringify({ source: 'bridge', note: '', at: '2026-12-01T10:00:00.000Z' }), changeset_id: '0f8fad5b-d9cb-469f-a165-70867728950e' };
    try {
      // As it was approved and saved before the hole went along: the step names the door alone.
      const first = await open('Sparat'); const before = await textOf(first.id); await recipes.apply(first.id, 'ifc_changeset', old); const after = await textOf(first.id);
      assert.ok(!after.includes(guid.Dorr) && after.includes(guid.Hal), 'the hole is there'); await datasets.saveNow(first.id);
      const kept = await recipes.steps(first.id); assert.deepEqual(kept.map((/** @type {any} */ x) => [x.op, x.params.changes]), [['ifc_changeset', old.changes]]);
      await recipes.undo(first.id); assert.equal(await textOf(first.id), before); await recipes.redo(first.id); assert.equal(await textOf(first.id), after); assert.equal(given.length, 1, 'taken back and done again without the core');
      await datasets.saveNow(first.id); datasets.close(first.id); assert.deepEqual([await textOf(first.id), (await recipes.steps(first.id))[0].params.changes, given.length], [after, old.changes, 1], 'opened again: nothing is run');
      for (const steps of [kept, JSON.parse(recipes.exportJson(kept, 'Sparat')).steps]) { const d = await open('Byggt om'); assert.ok((await recipes.replay(d.id, steps)).every((/** @type {any} */ x) => x.ok)); assert.equal(await textOf(d.id), after, 'the same file'); assert.equal((await recipes.steps(d.id))[0].params.changes, old.changes, 'and the same step'); }
      assert.deepEqual(given, Array(3).fill(JSON.parse(old.changes)));
      // A step made now takes the hole along, and it is the step that says so: built anew it needs nothing more.
      bridge.state = 'ready'; const next = await open('Nytt'); await datasets.saveNow(next.id); const saved = (await datasets.get(next.id)).updatedAt; const done = await commands.run('change_model', { dataset: next.id, steps: old.changes, note: null }, { trusted: true }); assert.ok(done.ok && done.result.done, JSON.stringify(done));
      assert.ok((await datasets.get(next.id)).updatedAt > saved, 'saved before the answer, so that the next command reads the file as it is now');
      const now = await recipes.steps(next.id); assert.deepEqual(JSON.parse(now[0].params.changes)[0].ids, [guid.Dorr, guid.Hal]); const whole = await textOf(next.id); assert.ok(!whole.includes(guid.Hal));
      const anew = await open('Nytt om'); assert.ok((await recipes.replay(anew.id, now)).every((/** @type {any} */ x) => x.ok)); assert.equal(await textOf(anew.id), whole);
      // The other ways that make a new step: a flow saved before the change, and the operation itself by the command; keep holds there too.
      const flows = D.require('data/flows'); const ids = async (/** @type {string} */ id) => JSON.parse((await recipes.steps(id))[0].params.changes)[0];
      const command = (/** @type {string} */ name, /** @type {any} */ args) => ({ type: 'command', params: { command: name, args } }); const flowed = await open('Ur flöde'); const operated = await open('Ur flödets åtgärd'); const staying = await open('Hålet kvar');
      const op = { operation: 'ifc_changeset', params: JSON.stringify(old) }; const asked = JSON.stringify(Object.assign({}, old, { changes: JSON.stringify([Object.assign(JSON.parse(old.changes)[0], { opening: 'keep' })]) }));
      const ran = await flows.run({ id: 'x-dorren', name: 'Dörren bort', steps: [command('change_model', { dataset: flowed.id, steps: old.changes, note: null }), command('apply_operation', Object.assign({ dataset: operated.id }, op)), command('apply_operation', { dataset: staying.id, operation: 'ifc_changeset', params: asked })] });
      assert.ok(ran.ok, JSON.stringify(ran.steps)); assert.deepEqual([(await ids(flowed.id)).ids, (await ids(operated.id)).ids, await ids(staying.id)], [[guid.Dorr, guid.Hal], [guid.Dorr, guid.Hal], JSON.parse(old.changes)[0]], 'and the core is not told of keep');
      assert.deepEqual([await textOf(flowed.id), await textOf(operated.id), await textOf(staying.id)], [whole, whole, after]);
      const seen = await open('Före ja'); const about = (await commands.explain('create_flow', { name: 'Dörren', steps: JSON.stringify([command('apply_operation', Object.assign({ dataset: seen.id }, op))]) })).steps[0]; assert.equal(about.note, t('holes.gone', { n: 1, names: 'Vagg' }), 'and the person reads it before the yes');
    } finally { bridge.runIfcChangeset = real.run; bridge.state = real.state; for (const id of made) await datasets.remove(id); }
    return 'ok';
  }, 90000);

  test('ai answers with Python: the core deletes the hole with its door by a new step and by a saved flow, leaves it by a step saved before and where the step says keep, and the note of a door drawn and deleted in one change is true (P-3253)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['engines', 'flows', 'import', 'recipes', 'ai', 'model-new']); await D.require('data/python-bridge').bridge.start(); const commands = D.require('data/commands'); const recipes = D.require('data/recipes'); const made = /** @type {string[]} */ ([]);
    const open = async (/** @type {string} */ text, /** @type {string} */ name) => { const d = await take(text, name); made.push(d.id); return d.id; }; const textOf = async (/** @type {string} */ id) => new TextDecoder().decode((await D.require('data/model').original(id)).bytes);
    const has = async (/** @type {string} */ id) => { const x = await textOf(id); return ['IFCDOOR', 'IFCOPENINGELEMENT', 'IFCRELVOIDSELEMENT', 'IFCWALL'].map((c) => (x.match(new RegExp('=\\s*' + c + '\\(', 'g')) || []).length); };
    const change = async (/** @type {string} */ id, /** @type {any[]} */ steps) => { const r = await commands.run('change_model', { dataset: id, steps: JSON.stringify(steps), note: null }, { trusted: true }); assert.ok(r.ok && r.result.done, JSON.stringify(r).slice(0, 900)); return r.result; };
    // The time the file was written is all that may differ.
    const plain = (/** @type {string} */ x) => x.replace(/FILE_NAME\([\s\S]*?\);/, '');
    try {
      const first = await open(D.require('tests/fixtures/core182').house, 'Med dörr'); const guidOf = async (/** @type {string} */ where) => String((await (await datasets.ensureOpen(first)).engine.exec('select guid from data where ' + where))[0].values[0][0]); const wall = await guidOf("typ = 'IfcWall' and namn = 'Syd'");
      const draw = { tool: 'create_opening', wall_id: wall, fill: 'door', width: 0.9, height: 2.1, offset: 3, sill: 0, name: 'Ytterdörr' };
      await change(first, [draw]); assert.deepEqual(await has(first), [1, 1, 1, 4]); const door = await guidOf("typ = 'IfcDoor'"); const base = await textOf(first);
      const del = { tool: 'delete_elements', ids: [door], confirm: true };
      // Saved before the hole went along: applied, taken back, done again and built anew.
      const old = await open(base, 'Sparat'); await recipes.apply(old, 'ifc_changeset', { changes: JSON.stringify([del]), changeset_id: '0f8fad5b-d9cb-469f-a165-70867728950e' }); const after = await textOf(old); assert.deepEqual(await has(old), [0, 1, 1, 4], 'the hole is there');
      await recipes.undo(old); assert.equal(await textOf(old), base); await recipes.redo(old); assert.equal(await textOf(old), after);
      const again = await open(base, 'Byggt om'); assert.ok((await recipes.replay(again, await recipes.steps(old))).every((/** @type {any} */ x) => x.ok)); assert.equal(plain(await textOf(again)), plain(after), 'the same file');
      // A new step, by the command and by a flow saved before; and one that says keep.
      const next = await open(base, 'Nytt'); const said = await change(next, [del]); assert.deepEqual(await has(next), [0, 0, 0, 4]); assert.ok(/the hole goes too/.test(said.steps[0].note), JSON.stringify(said.steps));
      const flowed = await open(base, 'Ur flöde'); const ran = await D.require('data/flows').run({ id: 'x-dorren-py', name: 'Dörren bort', steps: [{ type: 'command', params: { command: 'change_model', args: { dataset: flowed, steps: JSON.stringify([del]), note: null } } }] }); assert.ok(ran.ok, JSON.stringify(ran.steps)); assert.deepEqual(await has(flowed), [0, 0, 0, 4]);
      const kept = await open(base, 'Hålet kvar'); await change(kept, [Object.assign({}, del, { opening: 'keep' })]); assert.deepEqual(await has(kept), [0, 1, 1, 4]);
      const both = await open(D.require('tests/fixtures/core182').house, 'Ritad och borttagen'); const note = (await change(both, [draw, Object.assign({}, del, { ids: ['new-1'] })])).steps[1].note; assert.ok(/the hole drawn with new-1 .*stays/.test(note), note); assert.deepEqual(await has(both), [0, 1, 1, 4], 'as the note says');
    } finally { for (const id of made) await datasets.remove(id); }
    return 'ok';
  }, 600000);

  test('ai answers: rooms that a change leaves without a way in, cut off or reached only through another are told, and what was so before is not (P-3025)', async (assert) => {
    await D.ensure(['flows', 'import', 'engines', 'ai']); const reach = D.require('analysis/room-reach'); const { house } = D.require('tests/house-fixture'); const commands = D.require('data/commands'); const ifcOps = D.require('data/ifc-ops'); const { bridge } = D.require('data/python-bridge');
    const room = (/** @type {string} */ name, /** @type {string} */ way, /** @type {string[]} */ through = [], passage = false) => [name, { guid: name, name, storey: 'Plan 1', passage, way, through }]; const of = (/** @type {number} */ entrances, /** @type {any[]} */ ...rooms) => ({ entrances, rooms: new Map(rooms) });
    const told = (/** @type {any} */ a, /** @type {any} */ b) => reach.compare(a, b).map((/** @type {any} */ w) => [w.kind, w.rooms.map((/** @type {any} */ r) => r.name).join(), w.by && w.by.name]);
    const flat = of(1, room('Hall', 'ok', [], true), room('Sovrum 1', 'ok', ['Hall']), room('Sovrum 2', 'ok', ['Hall']));
    assert.deepEqual(told(flat, flat), []);
    assert.deepEqual(told(flat, of(1, room('Hall', 'ok', [], true), room('Kladkammare', 'ok', ['Hall']), room('Sovrum 1', 'ok', ['Hall', 'Kladkammare']), room('Sovrum 2', 'shut'))), [['shut', 'Sovrum 2', null], ['through', 'Sovrum 1', 'Kladkammare']], 'the one shut in, and the one behind the closet');
    assert.deepEqual(told(flat, of(0, room('Hall', 'ok', [], true), room('Sovrum 1', 'ok'), room('Sovrum 2', 'ok'))), [['entrance', '', null]]); assert.deepEqual(told(of(0, room('Sovrum 1', 'ok')), of(1, room('Sovrum 1', 'cut'))), [], 'no door out before: nothing is known');
    assert.ok(/Sovrum 1.*Kladkammare/.test(reach.words({ kind: 'through', rooms: [{ name: 'Sovrum 1' }], by: { name: 'Kladkammare' } })));
    const whole = house(); const model = await take(whole.text, 'Vägarnas hus'); const bytes = (/** @type {any} */ o) => new TextEncoder().encode(house(o).text); const kept = { preview: ifcOps.previewChangeset, state: bridge.state }; const door = [{ tool: 'delete_elements', ids: [whole.ids['Dorr 2']], confirm: true }];
    try {
      const shut = await reach.told(model.id, bytes({ upperDoor: false }), door); assert.deepEqual(shut.map((/** @type {any} */ w) => [w.kind, w.rooms.map((/** @type {any} */ r) => r.name)]), [['shut', ['Rum 2']]], JSON.stringify(shut));
      const cut = await reach.told(model.id, bytes({ stair: false }), door); assert.deepEqual(cut.map((/** @type {any} */ w) => [w.kind, w.rooms.map((/** @type {any} */ r) => r.name).sort()]), [['cut', ['Hall 2', 'Rum 2']]], JSON.stringify(cut));
      assert.deepEqual([await reach.told(model.id, bytes({}), door), await reach.told(model.id, bytes({ upperDoor: false }), [{ tool: 'set_status' }])], [[], []], 'nothing changed, and a step that touches no way');
      ifcOps.previewChangeset = async () => ({ bytes: bytes({ upperDoor: false }), report: { errors: 0, findings: [], created: [], changed: [], deleted: [] }, log: [] }); bridge.state = 'ready';
      const args = { dataset: model.id, steps: JSON.stringify(door) }; const tried = await commands.run('check_model_changes', Object.assign({ preview: true }, args), { ai: true }); assert.ok(tried.ok && tried.result.preview.warnings.length === 1 && tried.result.preview.warnings[0].text.includes('Rum 2'), JSON.stringify(tried));
      const asking = commands.run('change_model', Object.assign({ note: null }, args), { ai: true, by: { way: 'bridge', name: 'Provprogrammet', version: '1' }, approve: (/** @type {any} */ c, /** @type {any} */ a) => D.require('ui/approve').approve(c, a, { source: 'bridge' }) });
      const line = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('dialog[open] [data-approve-warnings] li'), 20000, 'the warning in the question')); assert.ok((line.textContent || '').includes('Rum 2'), line.textContent || '');
      const buttons = Array.from(/** @type {HTMLElement} */ (line.closest('dialog')).querySelectorAll('.dm-dialog-actions dm-button button')); /** @type {HTMLElement} */ (buttons.find((b) => (b.textContent || '').trim() === t('common.cancel'))).click(); assert.ok((await asking).refused);
    } finally { ifcOps.previewChangeset = kept.preview; bridge.state = kept.state; await datasets.remove(model.id); }
    return 'ok';
  }, 120000);
})();

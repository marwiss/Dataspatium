// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of core 1.129.0 (catalogue 1.111.0): a piece of wall in an opening (fill_wall_opening) as a step, checked and in words; annotations made many at a
 * time; with Python the whole conversion of a window that is moved, read back out of the file (P-2546), and an organisation as actor in a model that
 * has a person alone as one (P-2539). Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });

  test('core 1.129.0: a piece of wall in an opening as a step, checked, named and in words, and annotations many at a time', async (assert) => {
    await ready(['ai', 'bearbeta']); const w = D.require('ai/write-tools'); const cs = w.create('core1129'); const { t } = D.require('ui/i18n');
    const step = (/** @type {any} */ args) => w.call(cs, 'fill_wall_opening', Object.assign({ id: 12, status: 'NEW', type: null, load_bearing: null, name: null }, args));
    assert.ok(step({}).ok); assert.deepEqual(w.toWheel(cs)[0], { tool: 'fill_wall_opening', id: 12, status: 'NEW', type: null, load_bearing: null, name: null });
    assert.ok(step({ status: 'demolish', load_bearing: false, name: 'Bit 1' }).ok); assert.deepEqual([cs.ops[1].status, cs.ops[1].load_bearing], ['DEMOLISH', false]);
    assert.deepEqual(w.toModel(cs).map((/** @type {any} */ op) => op.name), [t('model.name.piece.NEW'), 'Bit 1'], 'one without a name gets the app\'s');
    assert.equal(w.describe(cs.ops[0]), t('ai.change.fill_wall_opening.NEW', { ref: 'new-1', name: t('model.name.piece.NEW'), id: '12' }));
    assert.equal(w.describe(cs.ops[1]), t('ai.change.fill_wall_opening.DEMOLISH', { ref: 'new-2', name: 'Bit 1', id: '12' }) + t('ai.change.bearing.false'));
    for (const [args, words] of /** @type {[any, string][]} */ ([[{ id: null }, 'id is required'], [{ status: 'EXISTING' }, 'status must be NEW'], [{ status: null }, 'status must be NEW'], [{ load_bearing: 'ja' }, 'load_bearing must be']])) assert.ok(String(step(args).error).includes(words), words);
    assert.ok(w.call(cs, 'edit_element', { id: 'new-1', width: 1.2 }).ok, 'the piece takes the opening\'s measures'); assert.ok(w.call(cs, 'edit_element', { id: 'new-1', thickness: 0.2 }).error, 'and not a wall\'s');
    const n = cs.ops.length; const many = w.call(cs, 'create_elements', { operation: 'create_annotation', common: { kind: 'survey' }, items: [{ name: 'A', points: [[0, 0, 1]] }, { name: 'B', points: [[1, 0, 1]] }] }); assert.ok(many.ok, many.error || '');
    assert.deepEqual([cs.ops.length, cs.ops[n].refs.length], [n + 1, 2]); assert.ok(w.describe(cs.ops[n]).includes(t('ai.change.many.create_annotation')), w.describe(cs.ops[n]));
  });

  test('core 1.129.0 with Python: a window moved in a wall that stands leaves the old one and both pieces, and an organisation is actor beside a person (P-2546, P-2539)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'bearbeta']); const w = D.require('ai/write-tools'); const io = D.require('data/ifc-ops'); const fills = D.require('data/opening-fills'); const made = /** @type {string[]} */ ([]);
    const { t } = D.require('ui/i18n'); const words = D.require('ai/core-words');
    const load = async (/** @type {any} */ bytes) => { const id = (await D.require('io/import').run(new File([bytes], 'hal.ifc'), { format: 'model' }, null, 'Hal')).id; made.push(id); return id; };
    const apply = async (/** @type {string} */ ds, /** @type {any} */ cs) => { const out = await io.previewChangeset(ds, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); return out; };
    const steps = (/** @type {any} */ cs, /** @type {any[]} */ list) => {
      const refs = /** @type {any[]} */ ([]); let last = /** @type {any[]} */ ([]);
      for (const x of list) {
        const r = w.call(cs, x.tool, typeof x.args === 'function' ? x.args(refs, last) : x.args, { by: 'hand' }); assert.ok(r.ok, x.tool + ': ' + JSON.stringify(r)); const op = cs.ops[cs.ops.length - 1];
        refs.push(op.ref || null); last = op.refs || (op.ref ? [op.ref] : []);
      }
    };
    try {
      const first = w.create('hal1'); const house = await load(D.require('tests/fixtures/core182').house);
      steps(first, [{ tool: 'create_wall', args: { name: 'Prov', start: [40, 0], end: [46, 0], height: 3, thickness: 0.3, status: 'EXISTING', load_bearing: true } },
        { tool: 'create_opening', args: (/** @type {any[]} */ refs) => ({ wall_id: refs[0], offset: 1, width: 1, height: 1, sill: 1, fill: 'window', name: 'Provfonster' }) }]);
      const ds = await load((await apply(house, first)).bytes); const rows = await D.require('data/model').rowsOf(ds, "select id, namn from data where namn in ('Prov', 'Provfonster')"); const idOf = (/** @type {string} */ name) => Number(rows.find((/** @type {any} */ r) => r.namn === name).id);
      const facts = await fills.read(ds); const window_ = idOf('Provfonster'); assert.equal(facts.fills.get(window_).wall, idOf('Prov'));
      const holes = D.require('ui/bearbeta/rebuild-holes').create({ facts: () => facts, ops: () => [], status: () => 'NEW', schema: () => 'IFC4', has: w.has, typeOf: (/** @type {any} */ id) => (id === window_ ? 'IfcWindow' : 'IfcWall') });
      const plan = holes.stepsFor('transform_elements', { ids: [window_], dx: 2.5, dy: 0, dz: 0 }); assert.equal(plan.say, 'moved');
      // As Rita lays them: the copy is new, which is said right after it.
      const list = plan.steps.slice(); let copy = ''; list.splice(1, 0, { tool: 'set_status', args: (/** @type {any[]} */ _r, /** @type {any[]} */ copies) => { copy = copies[0]; return { ids: copies.slice(), status: 'NEW' }; } });
      const old = list[2].args; list[2] = { tool: 'set_status', args: (/** @type {any[]} */ r) => old(r, [copy]) };
      const second = w.create('hal2'); steps(second, list); assert.deepEqual(second.ops.map((/** @type {any} */ op) => op.tool), ['copy_elements', 'set_status', 'set_status', 'fill_wall_opening', 'fill_wall_opening'], 'the copy is made before the old hole is closed');
      const out = await apply(ds, second); const after = await fills.read(await load(out.bytes)); const windows = Array.from(after.fills).filter(([, f]) => (after.pieces.get(f.opening) || []).length);
      assert.deepEqual(windows.map(([id, f]) => [after.words.get(id), after.words.get(f.opening), after.pieces.get(f.opening).map((/** @type {any} */ p) => p.status)]).sort(), [['DEMOLISH', 'DEMOLISH', ['NEW']], ['NEW', 'NEW', ['DEMOLISH']]], 'the window, its hole and the piece in it, at both places');
      const names = (await D.require('data/model').rowsOf(made[made.length - 1], "select namn from data where typ like 'IfcWall%'")).map((/** @type {any} */ r) => r.namn); assert.ok(names.includes(t('model.name.piece.NEW')) && names.includes(t('model.name.piece.DEMOLISH')), 'the pieces have the app\'s names: ' + names.join());
      const said = (out.report.notes || []).filter((/** @type {string} */ x) => /its status|no status/.test(x)); assert.deepEqual([said.length, said.filter((/** @type {string} */ x) => /had no status and got/.test(x)).length], [2, 2], 'each hole got the status that goes with its piece: ' + said.join(' | '));
      assert.ok(said.every((/** @type {string} */ x) => words.noteOf(x) !== x), 'in the app\'s words');
      const wall = idOf('Prov'); const person = w.create('akt1'); steps(person, [{ tool: 'assign_actor', args: { ids: [wall], organization: null, role: 'USERDEFINED', user_role: 'Skapad av', person: { given_name: 'Test', family_name: 'Testsson' } } }]);
      const next = await load((await apply(ds, person)).bytes); const firm = w.create('akt2'); const again = Number((await D.require('data/model').rowsOf(next, "select id from data where namn = 'Prov'"))[0].id);
      steps(firm, [{ tool: 'assign_actor', args: { ids: [again], organization: 'Exempel AB', role: 'CONTRACTOR' } }]); const both = new TextDecoder().decode((await apply(next, firm)).bytes);
      assert.equal((both.match(/=IFCACTOR\(/g) || []).length, 2, 'both are actors'); assert.ok(/IFCORGANIZATION\([^;]*'Exempel AB'/.test(both));
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 400000);
})();

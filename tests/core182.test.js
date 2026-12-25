// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the app takes from the core 1.82.0 (P-1566): a recipe keeps what its change sets named, and one from before that is mended from
 * the model it was made in; a pipe moved takes along what it is connected to; walls whose axes lie in Plan/Axis and a file with a map
 * conversion for each context are read as any other. Python is stubbed, but for the last two tests (?python=1).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const encode = (/** @type {string} */ s) => new TextEncoder().encode(s);
  const old = () => D.require('tests/fixtures/core182');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const made = /** @type {string[]} */ ([]);
  const load = async (/** @type {string} */ text, /** @type {string} */ name) => { const ds = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds; };
  const clean = async () => { for (const id of made.splice(0)) await D.require('data/datasets').remove(id).catch(() => {}); };
  const textOf = async (/** @type {string} */ id) => new TextDecoder().decode((await D.require('data/model').original(id)).bytes);
  const python = async () => { if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return false; await ready(['engines', 'ai', 'model-new', 'draw', 'bearbeta']); const { bridge } = D.require('data/python-bridge'); await bridge.start(); return true; };

  test('core 1.82: a replay gives the core what each step named, from the recipe or, once for them all, from the model an old recipe was made in (P-1566)', async (assert) => {
    await ready(['ai', 'model-new']); const recipes = D.require('data/recipes'); const { bridge } = D.require('data/python-bridge'); const real = [bridge.runIfcChangeset, bridge.runIfcNamed]; const { steps, base } = old();
    const given = /** @type {any[]} */ ([]); const asked = /** @type {any[]} */ ([]); let keeps = false; const file = encode(base);
    bridge.runIfcChangeset = async (/** @type {any[]} */ changes, /** @type {any} */ _b, /** @type {any} */ o) => { given.push(o.written); const n = given.length; return { bytes: file.slice(), info: Object.assign({ elements: 0, entities: 1, file: 'a.ifc', operations: changes.length, created: [], changed: [], deleted: [], findings: [], errors: 0, top: 40 + n }, keeps ? { written: { core: '1.82.0', named: [{ n }] } } : {}), log: [] }; };
    bridge.runIfcNamed = async (/** @type {any} */ _b, /** @type {any[][]} */ sets) => { asked.push(sets.map((x) => x.length)); return sets.map((_x, i) => [{ from: 'model', i }]); };
    try {
      const source = await load(base, 'Gammalt recept'); for (const s of steps) await recipes.apply(source.id, s.op, s.params);
      const kept = await recipes.steps(source.id); assert.deepEqual([given, kept.map((/** @type {any} */ s) => [s.from, s.params.written])], [[null, null], [[source.id, undefined], [source.id, undefined]]], 'the first time nothing is told, and an older core gave nothing to keep');
      keeps = true; given.length = 0; const again = await load(base, 'Upprepat'); assert.ok((await recipes.replay(again.id, kept)).every((/** @type {any} */ x) => x.ok));
      assert.deepEqual([asked, given], [[[5, 3]], [{ core: null, named: [{ from: 'model', i: 0 }] }, { core: null, named: [{ from: 'model', i: 1 }], kept: 41 }]], 'read once; the second step knows where the first began');
      // The new log holds the steps' own word, which the next replay uses without asking any model.
      const now = await recipes.steps(again.id); assert.deepEqual(now.map((/** @type {any} */ s) => JSON.parse(s.params.written)), [{ core: '1.82.0', named: [{ n: 1 }] }, { core: '1.82.0', named: [{ n: 2 }] }]);
      given.length = 0; const third = await load(base, 'Upprepat igen'); assert.ok((await recipes.replay(third.id, now)).every((/** @type {any} */ x) => x.ok));
      assert.deepEqual([asked.length, given], [1, [{ core: '1.82.0', named: [{ n: 1 }] }, { core: '1.82.0', named: [{ n: 2 }], kept: 41 }]]);
      // A recipe from a file has no model to look in: the core is told so, and says itself what it cannot find.
      given.length = 0; const fourth = await load(base, 'Ur fil'); await recipes.replay(fourth.id, JSON.parse(recipes.exportJson(kept, 'x')).steps);
      assert.deepEqual([asked.length, given.map((x) => [x.core, x.named])], [1, [[null, null], [null, null]]]);
    } finally { [bridge.runIfcChangeset, bridge.runIfcNamed] = real; await clean(); }
    return 'ok';
  }, 60000);

  test('core 1.82: a pipe, a duct or a cable moved asks the core to take along what it is connected to, a wall goes as before, and the choice of one alone holds for both (P-1566)', async (assert) => {
    await ready(['bearbeta', 'ai']); const moves = D.require('ui/bearbeta/wall-moves'); const cls = /** @type {any} */ ({ 1: 'IfcPipeSegment', 2: 'IfcDuctFitting', 3: 'IfcFurniture' }); const got = /** @type {any[]} */ ([]);
    const kit = { add: (/** @type {string} */ tool, /** @type {any} */ args) => { got.push([tool, args]); return true; }, addAll: (/** @type {any[]} */ list) => { for (const x of list) got.push([x.tool, x.args]); return true; }, say() {}, render() {}, ops: () => [], plans: () => [], typeOf: (/** @type {any} */ id) => cls[id] || '' };
    const taken = () => got.splice(0).map(([tool, a]) => [tool, a.ids, a.dx, a.dy, a.follow || false]); const mover = moves.create(kit);
    try {
      moves.reset(); assert.ok(mover.move([1], [0.5, 0])); assert.deepEqual(taken(), [['transform_elements', [1], 0.5, 0, true]]);
      mover.move([1, 2, 3], [0, 1]); assert.deepEqual(taken(), [['transform_elements', [1, 2], 0, 1, true], ['transform_elements', [3], 0, 1, false]], 'what has no ports goes by itself');
      const step = { tool: 'transform_elements', args: { ids: [1], dx: 0, dy: 0, dz: 0.2 } }; const alone = (/** @type {any[]} */ list) => list.map((x) => !!x.args.follow);
      assert.deepEqual([alone(moves.along([step], 'IfcPipeSegment')), alone(moves.along([step], 'IfcWall')), alone(moves.along([step, step], 'IfcPipeSegment'))], [[true], [false], [false, false]], 'by handle and number: only what moves without changing its form');
      const pick = mover.field(); document.body.appendChild(pick); const el = /** @type {any} */ (pick.matches('[data-model-tools-follow]') ? pick : pick.querySelector('[data-model-tools-follow]')); el.value = 'one'; el.dispatchEvent(new Event('change')); pick.remove();
      mover.move([1], [0.5, 0]); assert.deepEqual([taken(), alone(moves.along([step], 'IfcPipeSegment'))], [[['transform_elements', [1], 0.5, 0, false]], [false]]);
    } finally { moves.reset(); }
    return 'ok';
  }, 30000);

  test('core 1.82: after Förhandsvisa the person reads which pipes went along, which got longer and which stayed (P-1566)', async (assert) => {
    await ready(['bearbeta', 'ai', 'model-new']); const { t } = D.require('ui/i18n'); const { bridge } = D.require('data/python-bridge'); const real = bridge.runIfcChangeset; const { house } = old(); const ds = await load(house, 'Rör som följer med');
    const pipe = (/** @type {number} */ n) => `IfcPipeSegment #${n} 'Rör ${n}'`; const notes = [`${pipe(501)} went along, connected to what moved`, `${pipe(502)} became longer or shorter to stay connected to what moved`, `${pipe(503)} stayed and no longer meets what moved, though they are connected; move with follow true to take the connected ends along`];
    bridge.runIfcChangeset = async (/** @type {any[]} */ changes) => ({ bytes: encode(house), info: { elements: 4, entities: 1, file: 'a.ifc', operations: changes.length, created: [], changed: [], deleted: [], findings: [], errors: 0, notes }, log: [] });
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: ds.id, preview: () => {} }); document.body.appendChild(panel.el);
    try {
      panel.setMode('change'); assert.deepEqual(panel.addSteps([{ tool: 'transform_elements', args: { ids: [53], dx: 0.5, dy: 0, dz: 0, follow: true } }]), { added: 1, refused: null }); await panel.preview();
      const said = Array.from(panel.el.querySelectorAll('[data-ai-notes] li')).map((x) => /** @type {any} */ (x).textContent); assert.equal(said.length, 3, panel.el.textContent);
      ['along', 'length', 'apart'].forEach((key, i) => { const [before, after] = t('core.note.flow.' + key, { elements: '|' }).split('|'); assert.ok(said[i].includes(before.trim()) && said[i].includes(after.trim()) && said[i].includes(`Rör ${501 + i}`), said[i]); });
      assert.ok(panel.el.querySelector('[data-ai-changes]').textContent.includes(t('ai.change.follow').trim()), 'the step says that what is connected follows');
    } finally { bridge.runIfcChangeset = real; panel.destroy(); panel.el.remove(); await clean(); }
    return 'ok';
  }, 60000);

  test('core 1.82: walls whose axes lie in Plan/Axis are read in 2D, by the tools for walls and by both engines (P-1566)', async (assert) => {
    await ready(['bearbeta', 'ai']); const { house } = old(); assert.ok(/IFCGEOMETRICREPRESENTATIONSUBCONTEXT\('Axis','Plan'/.test(house) && (house.match(/IFCMAPCONVERSION\(/g) || []).length === 2, 'the core\'s own form');
    const plan = (await D.require('data/ifc-step').plan(encode(house))).storeys[0]; const tidy = (/** @type {number[][]} */ pts) => pts.map((p) => p.map((v) => Math.round(v * 1e6) / 1e6 + 0));
    const byName = new Map(plan.axes.map((/** @type {any} */ a) => [a.name, a])); const at = (/** @type {string} */ n) => /** @type {any} */ (byName.get(n));
    assert.deepEqual(['Syd', 'Ost', 'Norr', 'Vast'].map((n) => tidy(at(n).pts)), [[[0, 0], [8, 0]], [[8, 0], [8, 6]], [[8, 6], [0, 6]], [[0, 6], [0, 0]]]);
    assert.equal(plan.outlines.filter((/** @type {any} */ o) => o.type === 'IfcWall' && o.rings.length).length, 4, 'a ring of each');
    const { wallsOf, follow } = D.require('data/wall-follow'); const steps = follow(wallsOf(plan), [at('Ost').id], [1, 0]).steps;
    assert.deepEqual(steps.map((/** @type {any} */ s) => [s.tool, s.args.id || s.args.ids[0], s.args.start || s.args.end || null]), [['transform_elements', at('Ost').id, null], ['edit_element', at('Syd').id, [9, 0]], ['edit_element', at('Norr').id, [9, 6]]], 'the corners follow');
    const engine = D.require('engines/ifc');
    for (const name of ['ifclite', 'web-ifc']) { const out = await engine.meshes(encode(house), { engine: name }); assert.equal(out.elements, 4, name + ' draws the walls and nothing of their axes'); }
    engine.terminate();
    return 'ok';
  }, 60000);

  test('core 1.82: a second map conversion that says the same is no fault, and true north is read past both (P-1566)', async (assert) => {
    const g = D.require('data/georef'); const { house } = old(); const d = g.diagnose(house);
    assert.deepEqual([d.findings.map((/** @type {any} */ f) => f.code), d.place.crs, d.place.eastings, d.place.northings, d.trueNorth.agrees], [[], 'EPSG:3006', 674032, 6580822, true]);
    assert.ok(Math.abs(d.trueNorth.expected - 27.368) < 0.001 && Math.abs(d.trueNorth.difference) < 0.001, JSON.stringify(d.trueNorth));
    const grid = g.diagnose(house.replace(/0\.4597049655923278,0\.8880717001513767/g, '0.5,0.866025403784439')); assert.deepEqual(grid.findings.map((/** @type {any} */ f) => [f.code, f.level, f.fix]), [['true_north_is_grid', 'info', 'normalize']]);
    const apart = g.diagnose(house.replace(/(#78=IFCMAPCONVERSION\(#76,#50,)674032\./, '$1674132.')); assert.ok(apart.findings.some((/** @type {any} */ f) => f.code === 'contexts_differ'), JSON.stringify(apart.findings));
    return 'ok';
  });

  test('core 1.82 with Python: a recipe saved with the core 1.76 opens and gives the same house, its new log holds by itself, and without the old model it stops with the reason (P-1566)', async (assert) => {
    if (!(await python())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const recipes = D.require('data/recipes'); const { steps, base, result } = old(); const count = (/** @type {string} */ text, /** @type {string} */ cls) => (text.match(new RegExp(`=\\s*${cls}\\(`, 'g')) || []).length;
    const house = (/** @type {string} */ text) => [count(text, 'IFCWALL'), count(text, 'IFCROOF'), count(text, 'IFCWINDOW'), count(text, 'IFCOPENINGELEMENT'), text.includes("'Norra'"), text.includes("'Norr'")];
    try {
      const source = await load(result, 'Huset av 1.76'); const kept = steps.map((/** @type {any} */ s) => Object.assign({ from: source.id }, s));
      const first = await load(base, 'Upprepat nu'); const ran = await recipes.replay(first.id, kept); assert.deepEqual(ran.map((/** @type {any} */ x) => [x.ok, x.error]), [[true, undefined], [true, undefined]]);
      const text = await textOf(first.id); assert.deepEqual([house(text), house(text)], [house(result), [4, 1, 1, 1, true, false]]);
      const now = await recipes.steps(first.id); const { version } = D.require('data/python-bridge').CORE; assert.ok(now.every((/** @type {any} */ s) => { const w = JSON.parse(s.params.written); return Array.isArray(w.named) && w.core === version; }), JSON.stringify(now.map((/** @type {any} */ s) => s.params.written)).slice(0, 300));
      const second = await load(base, 'Upprepat igen'); assert.ok((await recipes.replay(second.id, now)).every((/** @type {any} */ x) => x.ok)); assert.deepEqual(house(await textOf(second.id)), house(result));
      const third = await load(base, 'Utan den gamla modellen'); const lost = await recipes.replay(third.id, steps); assert.deepEqual(lost.map((/** @type {any} */ x) => x.ok), [true, false], 'the second step names what the new core numbers otherwise'); assert.ok(lost[1].error && lost[1].error.length > 20 && !/undefined|Traceback/.test(lost[1].error), lost[1].error);
    } finally { await clean(); }
    return 'ok';
  }, 300000);

  test('core 1.82 with Python: a pipe moved sideways takes its bend along and makes the next stretch longer, and left alone it says what it no longer meets (P-1566)', async (assert) => {
    if (!(await python())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const ops = D.require('data/ifc-ops'); const w = D.require('ai/write-tools'); const run = D.require('data/pipe-run'); const words = D.require('ai/core-words');
    try {
      const ds = await load(old().house, 'Rör i huset'); const cs = w.create('ror'); const list = run.stepsOf({ points: [[1, 1, 2], [5, 1, 2], [5, 4, 2]], kind: 'pipe', profile: { profile: 'circle', radius: 0.05 }, system: { name: 'KV1', type: 'DOMESTICCOLDWATER' }, storey: 'Plan 1', schema: 'IFC4', flow: 'along', names: { segment: 'R', bend: 'B', in: 'I', out: 'U' } }).steps; const refs = /** @type {any[]} */ ([]);
      for (const s of list) { const r = w.call(cs, s.tool, typeof s.args === 'function' ? s.args(refs) : s.args); assert.ok(r.ok, s.tool + ' ' + JSON.stringify(r)); refs.push(r.ref || null); }
      await D.require('data/recipes').apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id });
      const rows = await D.require('data/model').rowsOf(ds.id, "select id, typ from data where typ in ('IfcPipeSegment', 'IfcPipeFitting') order by id"); const pipes = rows.filter((/** @type {any} */ r) => r.typ === 'IfcPipeSegment').map((/** @type {any} */ r) => Number(r.id)); assert.deepEqual([pipes.length, rows.length], [2, 3]);
      const notesOf = async (/** @type {boolean} */ follow) => { const out = await ops.previewChangeset(ds.id, [{ tool: 'transform_elements', ids: [pipes[1]], dx: 1, dy: 0, dz: 0, follow }], { changesetId: 'flytt-' + follow }); assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings)); return out.report.notes.map((/** @type {string} */ n) => words.noteOf(n)); };
      const { t } = D.require('ui/i18n'); const says = (/** @type {string[]} */ notes, /** @type {string} */ key) => { const [a, b] = t('core.note.flow.' + key, { elements: '|' }).split('|'); return notes.some((n) => n.includes(a.trim()) && n.includes(b.trim())); };
      const along = await notesOf(true); assert.deepEqual(['along', 'length', 'apart'].map((k) => says(along, k)), [true, true, false], JSON.stringify(along)); const alone = await notesOf(false); assert.deepEqual(['along', 'length', 'apart'].map((k) => says(alone, k)), [false, false, true], JSON.stringify(alone));
    } finally { await clean(); }
    return 'ok';
  }, 300000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of core 1.112.0 (catalogue 1.97.0, Väg 15): what is swept along a line cut into stretches (split_along) as a step and in words,
 * the stations as they are written, the stretch each element has in the file, Dela vid sektion, and a pavement cut by the core.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = () => D.ensure(['ai', 'bearbeta', 'step'], () => null);
  const LINE = { name: 'Väg 1', description: null, start: [0, 0], direction: 0, horizontal: [{ type: 'line', length: 60, start_radius: null, end_radius: null }], start_height: 0, vertical: [{ type: 'gradient', length: null, start_gradient: 0.01, end_gradient: null }], cant: null, rail_head_distance: null, start_station: 1000 };
  const KERB = { storey: 'Plan 1', ifc_class: 'IfcKerb', predefined_type: null, type: null, name: 'Kantsten', at: null, z: null, rotation: null, stair: null, part_of: null, host: null, shape: { profile: 'rectangle', x: 0.12, y: 0.3, radius: null, outline: null, depth: null, along: null, alignment: { id: 'new-1', from: 10, to: 50, offset_lateral: 3, offset_vertical: null, follow: 'profile' } } };

  test('core 1.112.0: a cut along a line as a step, a ref for each part after the first, checked and in words', async (assert) => {
    await ready(); const w = D.require('ai/write-tools'); const cs = w.create('core1112'); const { t } = D.require('ui/i18n');
    assert.ok(w.call(cs, 'create_alignment', LINE).ok); assert.ok(w.call(cs, 'create_element', KERB).ok);
    const out = w.call(cs, 'split_along', { id: 'new-2', at: [40, 20] }); assert.ok(out.ok, out.error || ''); assert.deepEqual([cs.ops[2].at, cs.ops[2].refs, cs.ops[2].ref], [[20, 40], ['new-3', 'new-4'], undefined]);
    const said = w.describe(cs.ops[2]); for (const part of ['new-3, new-4', 'new-2', '20; 40', '3']) assert.ok(said.includes(part), `${part}: ${said}`); assert.ok(!/ai\.change|undefined|\{/.test(said), said);
    assert.ok(w.call(cs, 'split_along', { id: 'new-3', at: [30] }).ok, 'a part is cut again'); assert.ok(w.call(cs, 'split_along', { id: 12, at: [30] }).ok); assert.deepEqual(w.toWheel(cs).slice(-1), [{ tool: 'split_along', id: 12, at: [30] }]);
    for (const [args, words] of /** @type {[any, string][]} */ ([[{ id: null, at: [20] }, 'id is required'], [{ id: 12, at: [] }, 'at is a list'], [{ id: 12, at: [0] }, 'at is a list'], [{ id: 12, at: [20, 20] }, '0.01 m apart'], [{ id: 'new-2', at: [55] }, 'lies outside new-2']])) {
      const error = String(w.call(cs, 'split_along', args).error); assert.ok(error.includes(words), `${words}: ${error}`);
    }
    const num = (/** @type {number} */ v) => D.require('ui/i18n').formatNumber(v); const { wordsOf, noteOf } = D.require('ai/core-words'); const e = "IfcKerb #7 'Kantsten'";
    assert.equal(wordsOf(`opening #9 'Brunn' in ${e} reaches across the cut at 75.2 m: it lies from 74.50 to 75.50 m along the line; cut beside it`), t('core.err.along.opening', { id: '9', element: e, at: num(75.2), from: num(74.5), to: num(75.5) }));
    assert.equal(wordsOf(`the cut at 50 m lies in or next to the corner of the line at 50.0 m, where ${e} is mitred; cut it further from the corner`), t('core.err.along.corner', { at: '50', corner: '50.0' }));
    assert.equal(wordsOf(`at must leave at least 0.01 m of ${e} on each side of every cut: it lies from 10 to 90 m along the line`), t('core.err.along.outside', { least: num(0.01), element: e, from: '10', to: '90' }));
    assert.equal(noteOf(`1 marking on ${e} reaches across a cut and goes whole with the part its middle lies on, since a symbol is not cut in two`), t('core.note.along.markings', { n: '1', element: e, why: t('core.part.mark.symbol') }));
    // Core 1.131.0 divides the markings where the element is divided, and says why where it does not (P-2614).
    for (const [why, key] of [['the shape is not flat faces alone, which can be cut', 'shape'], ['the faces have colours of their own', 'colours'], ['the quantities are shared or measured by another method', 'quantities'], ['the faces cannot be cut square to the line there', 'square']]) assert.equal(noteOf(`2 markings on ${e} reach across a cut and go whole with the part their middle lies on, since ${why}`), t('core.note.along.markings', { n: '2', element: e, why: t('core.part.mark.' + key) }));
    for (const [n, note, key] of [['1', 'marking on E is divided at the cuts, so that each part keeps what lies on it', 'divided'], ['3', 'markings on E are divided at the cuts, so that each part keeps what lies on it', 'divided'], ['1', 'face of markings on E lay across a cut and is cut there, so a dash there is shorter on each side', 'faces'], ['4', 'faces of markings on E lay across a cut and are cut there, so a dash there is shorter on each side', 'faces']]) assert.equal(noteOf(`${n} ${note.replace('E', e)}`), t('core.note.along.' + key, { n, element: e }));
    const line = "IfcSurfaceFeature #9 'Mittlinje'"; assert.equal(noteOf(`how much of the Length of ${line} lies in each part cannot be told, so it is taken away; give it with edit_surface_feature`), t('core.note.along.length', { element: line }));
    return 'ok';
  }, 60000);

  test('core 1.112.0: stations as they are written, one that is found twice, even stretches, and what steps make of the stretches', async (assert) => {
    await ready(); const S = D.require('data/split-along'); const alignment = D.require('data/alignment');
    assert.deepEqual(S.read('1/250,5; 1+300 400  x'), { stations: [1250.5, 1300, 400], odd: ['x'] });
    const referents = [{ at: 0, station: 0, falling: false }, { at: 60, station: 50, falling: false }];
    const line = alignment.lineOf({ horizontal: [{ x: 0, y: 0, direction: 0, k0: 0, k1: 0, length: 100, centre: null, type: 'LINE' }], vertical: [], cant: [], gauge: null, frame: null, referents });
    assert.deepEqual([S.distancesAt(line, referents, 55, 0, 100), S.distancesAt(line, referents, 20, 0, 100), S.distancesAt(line, referents, 80, 0, 100), S.distancesAt(line, referents, 20, 30, 100), S.distancesAt(line, referents, 200, 0, 100)], [[55, 65], [20], [90], [], []], 'the station leaps back 10 m at 60 m');
    assert.deepEqual([S.even(25, 10, 100), S.even(25, 0, 50), S.even(0, 0, 50), S.even(0.01, 0, 100)], [[25, 50, 75], [25], null, null]);
    const runs = S.after([{ tool: 'split_along', id: 7, at: [30, 60], refs: ['new-1', 'new-2'] }, { tool: 'split_along', id: 'new-2', at: [80], refs: ['new-3'] }], new Map([['7', { line: 5, from: 10, to: 90 }]]));
    assert.deepEqual(Array.from(runs, ([id, r]) => [id, r.from, r.to]), [['7', 10, 30], ['new-1', 30, 60], ['new-2', 60, 80], ['new-3', 80, 90]]);
    return 'ok';
  }, 60000);

  test('core 1.112.0: the file tells the stretch each course lies along, and the pavement of them', async (assert) => {
    await ready(); const { text } = D.require('tests/fixtures/pavement-fixture'); const bytes = async () => new TextEncoder().encode(text);
    const got = await D.require('data/ifc-step').details('along', 'core1112:' + text.length, bytes, [113, 141, 185, 14]);
    assert.deepEqual(got.swept.map((/** @type {number[]} */ x) => x.map((v) => Math.round(v * 1000) / 1000)), [[113, 30, 0, 100], [141, 30, 0, 100], [185, 30, 0, 100]], 'and nothing for the site');
    return 'ok';
  }, 60000);

  test('core 1.112.0: Dela vid sektion cuts what is marked on its own line, at stations or in even stretches, and says why it cannot', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const w = D.require('ai/write-tools'); const cs = w.create('splitalong'); assert.ok(!w.call(cs, 'create_alignment', LINE).error); assert.ok(!w.call(cs, 'create_alignment', Object.assign({}, LINE, { name: 'Väg 2', start: [0, 1] })).error);
    assert.ok(!w.call(cs, 'create_element', KERB).error); assert.ok(!w.call(cs, 'create_element', Object.assign({}, KERB, { name: 'Andra', shape: Object.assign({}, KERB.shape, { alignment: Object.assign({}, KERB.shape.alignment, { from: 30, to: 60 }) }) })).error);
    let marked = /** @type {any[]} */ ([]); const s = /** @type {any} */ ({ tool: 'splitalong', chain: [], drawn: [], hover: null, error: '', grid: 0 }); const none = () => document.createElement('span');
    const options = /** @type {any} */ ({ schema: () => 'IFC4X3_ADD2', ops: () => cs.ops, marked: () => marked });
    const add = (/** @type {string} */ name, /** @type {any} */ args) => { const out = w.call(cs, name, args); if (out.error) s.error = out.error; return !out.error; }; const addAll = (/** @type {any[]} */ list) => list.every((x) => add(x.tool, x.args));
    const kit = { s, options, add, addAll, storeyArg: () => null, render() {}, toModel: (/** @type {number[]} */ p) => p, fromModel: (/** @type {number[]} */ p) => p, num: none, optionalNumber: none, textField: none };
    const { splitalong: tool, state } = D.require('ui/bearbeta/line-tools').create(kit); const o = state.splitalong; const go = () => { s.error = ''; tool.end(); return s.error; }; const said = () => tool.fields().map((/** @type {any} */ x) => x.textContent || '').join(' ');
    assert.equal(go(), t('model.edit.splitalong.nomarked')); marked = [9]; assert.equal(go(), t('model.edit.splitalong.noline')); marked = ['new-3']; assert.ok(said().includes('Väg 1') && said().includes('1/010') && said().includes('1/050'), said());
    for (const [text, key, more] of /** @type {[string, string, any][]} */ ([['', 'empty', {}], ['hej', 'odd', { text: 'hej' }], ['1/005', 'outside', { station: '1/005', from: '1/010', to: '1/050' }]])) { o.at = text; assert.equal(go(), t('model.edit.splitalong.wrong.' + key, more)); }
    // Two clicks beside the line, nearer to Väg 2, add stations of the line the kerb follows; one beyond it adds none.
    o.at = ''; s.error = ''; tool.place([20, 2]); tool.place([35.5, 2]); assert.deepEqual([s.error, o.at], ['', `1/020; 1/035${D.require('ui/i18n').formatNumber(0.5).slice(1)}`]); tool.place([55, 0]); assert.equal(s.error, t('model.edit.splitalong.beside'));
    s.hover = [15, 1]; assert.equal(tool.sketch().length, 1 + 2 + 1, 'the stretch, a line across at each cut, and where the pointer is'); assert.equal(go(), ''); assert.deepEqual([cs.ops[4].tool, cs.ops[4].id, cs.ops[4].at, cs.ops[4].refs, o.at], ['split_along', 'new-3', [20, 35.5], ['new-5', 'new-6'], '']);
    // Both kerbs in even stretches: the first has 10 to 20 m left, so no cut of it, and the second is cut at 40 m.
    marked = ['new-3', 'new-4']; Object.assign(o, { by: 'even', step: 20 }); assert.equal(go(), ''); assert.deepEqual(cs.ops.slice(5).map((/** @type {any} */ x) => [x.id, x.at]), [['new-4', [40]]]);
    o.step = 500; assert.equal(go(), t('model.edit.splitalong.wrong.short', { from: '1/010', to: '1/040' })); o.step = 0; assert.equal(go(), t('model.edit.splitalong.wrong.step'));
    return 'ok';
  }, 60000);

  test('core 1.112.0 with Python: a pavement cut at two stations is three with their courses, of the same volume, and one again when undone', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['engines', 'ai', 'model-new', 'draw', 'bearbeta', 'import'], () => null); await D.require('data/python-bridge').bridge.start(); const { text } = D.require('tests/fixtures/pavement-fixture'); const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const w = D.require('ai/write-tools');
    const ds = await D.require('io/import').run(new File([text], 'vag.ifc'), { format: 'model' }, null, 'Väg att dela');
    const read = async () => {
      const { engine } = await datasets.ensureOpen(ds.id); const q = async (/** @type {string} */ sql) => { const r = await engine.exec(sql); return r[0] ? r[0].values : []; };
      return { pavements: await q("select guid from data where typ = 'IfcPavement' order by id"), courses: (await q("select id from data where typ = 'IfcCourse'")).length, volume: Number((await q("select sum(varde) from _quantities where namn = 'GrossVolume' and id in (select id from data where typ = 'IfcCourse')"))[0][0]) };
    };
    try {
      const was = await read(); const cs = w.create('dela'); assert.ok(w.call(cs, 'split_along', { id: 185, at: [30, 70] }).ok);
      await recipes.apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id });
      const now = await read(); assert.deepEqual([now.pavements.length, now.courses, now.pavements.some((/** @type {any[]} */ x) => x[0] === was.pavements[0][0])], [3, 9, true]); assert.ok(Math.abs(now.volume - was.volume) < 1e-3, `${now.volume} ${was.volume}`);
      await recipes.undo(ds.id); const back = await read(); assert.deepEqual([back.pavements, back.courses], [was.pavements, 3]);
    } finally { await datasets.remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 300000);
})();

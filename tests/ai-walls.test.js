// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the wall tools of the course's first phase (K1, PLAN.md item 15 b): ai/write-tools checks and describes split_wall and
 * merge_walls (catalogue 1.22.0), the split being a create with a ref, and align_walls, extend_walls and create_footings (1.23.0),
 * the footings with a ref per wall; with the real Pyodide (`?python=1` or cached components) the wheel splits a wall of an IFC4
 * model in millimetres in two at a distance from its start, the opening after the split following the new part, and merges the two
 * back into the first, which keeps its GlobalId, its openings and the whole length; and it extends two walls, one of them aligned
 * with the other first, to the slab of the storey above and puts strip footings under them, all in millimetres. Own test data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const writeTools = D.require('ai/write-tools');
  const i18n = D.require('ui/i18n');
  const catalog = D.require('engines/python/catalog');
  const { bridge } = D.require('data/python-bridge');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const ifcOps = D.require('data/ifc-ops');
  const fixtures = D.require('tests/fixtures/ifc');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const SKIPPED = 'skipped: Python components not cached (open the page with ?python=1 to fetch them, about 13 MB more for IfcOpenShell)';
  const textOf = (res) => (typeof res.bytes === 'string' ? res.bytes : res.bytes ? new TextDecoder().decode(res.bytes) : '');
  const WALL = { storey: 'Plan 3', start: [0, 0], end: [12, 0], thickness: 0.2, height: 2.7, name: 'Syd' };
  const OPENING = { wall_id: 'new-1', offset: 2, width: 1, height: 2.1, sill: 0, fill: 'door', name: 'D1', type: null, side: null };
  /** On Plan 3: the wall new-1 from (0, 0) to (12, 0), a door new-2 at 2–3 m and a window new-3 at 8–9.2 m. */
  function base(cs) {
    const steps = [['create_storeys_and_grid', { storeys: [{ name: 'Plan 3', elevation: 6 }], grid: null }], ['create_wall', WALL],
      ['create_opening', OPENING], ['create_opening', Object.assign({}, OPENING, { offset: 8, width: 1.2, height: 1.2, sill: 0.9, fill: 'window', name: 'F1' })]];
    return steps.every(([name, args]) => writeTools.call(cs, name, args).ok);
  }

  test('ai walls: split_wall is a create with a ref, needs a wall and a distance that leaves a wall before the split, and merge_walls takes two different walls (catalogue 1.22.0)', async (assert) => {
    const cs = writeTools.create('walls-check');
    assert.ok(base(cs), 'the wall and its openings');
    const split = writeTools.call(cs, 'split_wall', { id: 'new-1', at: 5 });
    assert.ok(split.ok && split.ref === 'new-4', JSON.stringify(split));
    assert.equal(JSON.stringify(cs.ops[4]), JSON.stringify({ tool: 'split_wall', id: 'new-1', at: 5, ref: 'new-4' }), 'the step as the wheel gets it');
    const refused = (name, args) => { const r = writeTools.call(cs, name, args); return r.ok ? '' : String(r.error); };
    assert.ok(refused('split_wall', { at: 5 }).includes('id is required'), 'without a wall');
    assert.ok(refused('split_wall', { id: 'new-1' }).length > 0, 'without at');
    assert.ok(refused('split_wall', { id: 'new-1', at: 0.005 }).includes('at least'), 'too close to the start');
    assert.ok(refused('split_wall', { id: 'new-1', at: -1 }).length > 0, 'a negative distance');
    assert.ok(refused('split_wall', { id: 'new-9', at: 5 }).length > 0, 'a ref not made yet');
    const merge = writeTools.call(cs, 'merge_walls', { ids: ['new-1', 'new-4'] });
    assert.ok(merge.ok && !merge.ref, 'a change without a ref: ' + JSON.stringify(merge));
    assert.equal(JSON.stringify(cs.ops[5]), JSON.stringify({ tool: 'merge_walls', ids: ['new-1', 'new-4'] }));
    assert.ok(refused('merge_walls', { ids: ['new-1'] }).includes('two walls'), 'one wall');
    assert.ok(refused('merge_walls', { ids: ['new-1', 'new-4', 12] }).includes('two walls'), 'three walls');
    assert.ok(refused('merge_walls', { ids: ['new-1', 'new-1'] }).includes('different'), 'the same wall twice');
    assert.equal(cs.ops.length, 6, 'nothing refused was added');
    return 'ok';
  });

  test('ai walls: align_walls takes a side and a wall to outside ids, extend_walls a slab, and create_footings a width and a depth with a ref per wall (catalogue 1.23.0)', async (assert) => {
    const cs = writeTools.create('walls-align');
    assert.ok(base(cs), 'the wall and its openings');
    const refused = (name, args) => { const r = writeTools.call(cs, name, args); return r.ok ? '' : String(r.error); };
    assert.ok(writeTools.call(cs, 'align_walls', { ids: [12, 'new-1'], to: 30, side: 'Left' }).ok);
    assert.equal(JSON.stringify(cs.ops[4]), JSON.stringify({ tool: 'align_walls', ids: [12, 'new-1'], to: 30, side: 'left' }));
    assert.ok(refused('align_walls', { ids: [12], to: 30, side: 'outside' }).includes('side must be'), 'an unknown side');
    assert.ok(refused('align_walls', { ids: [12], to: null, side: 'centre' }).includes('to is required'), 'without to');
    assert.ok(refused('align_walls', { ids: [12, 30], to: 30, side: 'centre' }).includes('must not hold'), 'to among ids');
    assert.ok(writeTools.call(cs, 'extend_walls', { ids: ['new-1'], to: '2O2Fr$t4X7Zf8NOew3FLOS' }).ok);
    assert.ok(refused('extend_walls', { ids: ['new-1'] }).includes('to is required'), 'without a slab');
    const footings = writeTools.call(cs, 'create_footings', { ids: ['new-1', 12], width: 0.6, depth: 0.4, name: 'Grund' });
    assert.ok(footings.ok && JSON.stringify(footings.refs) === JSON.stringify(['new-4', 'new-5']) && !footings.ref, 'a ref per wall: ' + JSON.stringify(footings));
    assert.equal(JSON.stringify(cs.ops[6]), JSON.stringify({ tool: 'create_footings', ids: ['new-1', 12], width: 0.6, depth: 0.4, name: 'Grund', refs: ['new-4', 'new-5'] }));
    assert.ok(refused('create_footings', { ids: ['new-1'], width: 0.6, depth: null, name: null }).length > 0, 'without a depth');
    assert.ok(refused('create_footings', { ids: ['new-1'], width: -1, depth: 0.4, name: null }).length > 0, 'a negative width');
    assert.ok(refused('create_footings', { ids: ['new-1', 'new-1'], width: 0.6, depth: 0.4, name: null }).includes('twice'), 'a wall twice');
    assert.ok(writeTools.call(cs, 'split_wall', { id: 'new-5', at: 1 }).ok, 'the footings\' refs are refs of the change set');
    assert.equal(cs.ops.length, 8, 'nothing refused was added');
    return 'ok';
  });

  test('ai walls: the step list describes the split and the merge in Swedish and English, every placeholder filled', async (assert) => {
    const cs = writeTools.create('walls-languages');
    assert.ok(base(cs) && writeTools.call(cs, 'split_wall', { id: 'new-1', at: 5 }).ok && writeTools.call(cs, 'merge_walls', { ids: ['new-1', 'new-4'] }).ok);
    for (const side of ['left', 'centre', 'right']) assert.ok(writeTools.call(cs, 'align_walls', { ids: [12], to: 'new-1', side }).ok);
    assert.ok(writeTools.call(cs, 'extend_walls', { ids: ['new-1', 12], to: 40 }).ok && writeTools.call(cs, 'create_footings', { ids: ['new-1', 12], width: 0.6, depth: 0.4, name: null }).ok);
    const before = i18n.language();
    const seen = [];
    try {
      for (const code of ['sv', 'en']) {
        assert.equal(await i18n.loadLanguage(code), true, 'dictionary loaded: ' + code);
        assert.ok(i18n.setLanguage(code, { persist: false }), 'switched to ' + code);
        const [split, merge] = [writeTools.describe(cs.ops[4]), writeTools.describe(cs.ops[5])];
        for (const line of [split, merge]) assert.ok(line && !/\{\w+\}/.test(line) && !/ai\.change\./.test(line), code + ': ' + line);
        assert.ok(split.includes('new-1') && split.includes('5') && split.includes('new-4'), code + ': ' + split);
        assert.ok(merge.includes('new-1') && merge.includes('new-4') && merge.indexOf('new-4') < merge.indexOf('new-1'), code + ': the merged wall first, then the one that stays: ' + merge);
        const later = cs.ops.slice(6).map((op) => writeTools.describe(op));
        for (const line of later) assert.ok(line && !/\{\w+\}/.test(line) && !/ai\.change\./.test(line) && !/  /.test(line), code + ': ' + line);
        assert.equal(new Set(later.slice(0, 3)).size, 3, code + ': the three sides differ: ' + later.slice(0, 3).join(' | '));
        assert.ok(later[3].includes('new-1, 12') && later[3].includes('40'), code + ': ' + later[3]);
        assert.ok(later[4].startsWith('new-5, new-6 ') && later[4].includes('0.6') && later[4].includes('0.4'), code + ': ' + later[4]);
        seen.push(split);
      }
      assert.ok(seen[0] !== seen[1], 'Swedish and English differ: ' + seen.join(' | '));
    } finally { i18n.setLanguage(before, { persist: false }); }
    return 'ok';
  });

  test('ai walls: Python splits a wall in an IFC4 model in millimetres, the window after the split following the new part, and merges the parts back into the first wall with its GlobalId and both openings (core 1.26.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Väggprov');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const walls = (text) => (text.match(/=IFCWALL\(/g) || []).length;
    const lengths = (text) => Array.from(text.matchAll(/IFCQUANTITYLENGTH\('Length',[^,]*,[^,]*,([-\d.E+]+)/g)).map((m) => Number(m[1]));
    const has = (text, mm) => lengths(text).some((v) => Math.abs(v - mm) < 1);
    /** The STEP id of the wall the opening named name voids, read from the file. */
    function hostOf(text, name) {
      const fill = text.match(new RegExp('#(\\d+)=IFC(?:DOOR|WINDOW)\\([^,]*,[^,]*,\'' + name + '\''));
      const filled = fill && text.match(new RegExp('IFCRELFILLSELEMENT\\([^;]*,#(\\d+),#' + fill[1] + '\\)'));
      const voids = filled && text.match(new RegExp('IFCRELVOIDSELEMENT\\([^;]*,#(\\d+),#' + filled[1] + '\\)'));
      return voids ? Number(voids[1]) : null;
    }

    const cs = writeTools.create(meta.id);
    assert.ok(base(cs) && writeTools.call(cs, 'split_wall', { id: 'new-1', at: 5 }).ok);
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    const text = textOf(res);
    const made = res.report.created || [];
    const first = made.find((e) => e.ref === 'new-1');
    const second = made.find((e) => e.ref === 'new-4');
    assert.ok(first && second && second.ifc_class === first.ifc_class && second.guid !== first.guid, 'the new part is a wall of its own: ' + JSON.stringify(made));
    const before = walls(fixtures.ifcText({ walls: 2 }));
    assert.equal(walls(text), before + 2, 'the wall and its new part');
    assert.ok(has(text, 5000) && has(text, 7000), 'the parts are 5 and 7 m long in millimetres: ' + lengths(text).join(', '));
    assert.equal(hostOf(text, 'D1'), first.id, 'the door before the split stays in the wall');
    assert.equal(hostOf(text, 'F1'), second.id, 'the window after the split follows the new part');

    const cs2 = writeTools.create(meta.id);
    assert.ok(base(cs2) && writeTools.call(cs2, 'split_wall', { id: 'new-1', at: 5 }).ok && writeTools.call(cs2, 'merge_walls', { ids: ['new-1', 'new-4'] }).ok);
    const res2 = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs2));
    assert.equal(res2.report.errors, 0, 'no errors: ' + JSON.stringify(res2.report.findings));
    const text2 = textOf(res2);
    const kept = (res2.report.created || []).find((e) => e.ref === 'new-1');
    assert.equal(walls(text2), before + 1, 'one wall again');
    assert.ok(kept && text2.includes("'" + kept.guid + "'"), 'the first wall keeps its GlobalId');
    assert.ok(has(text2, 12000) && !has(text2, 7000), 'the merged wall is 12 m long: ' + lengths(text2).join(', '));
    assert.equal(hostOf(text2, 'D1'), kept.id, 'the door is in the merged wall');
    assert.equal(hostOf(text2, 'F1'), kept.id, 'the window is back in the merged wall');
    return 'ok';
  }, 900000);

  test('ai walls: Python aligns a wall with another, extends both to the slab of the storey above and puts strip footings under them, in an IFC4 model in millimetres (core 1.27.0)', async (assert) => {
    if (!wantReal() && !(await catalog.cachedRuntime())) return SKIPPED;
    const meta = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Väggprov 2');
    created.push(meta.id);
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const quantities = (text, name) => Array.from(text.matchAll(new RegExp("IFCQUANTITYLENGTH\\('" + name + "',[^,]*,[^,]*,([-\\d.E+]+)", 'g'))).map((m) => Number(m[1]));
    const cs = writeTools.create(meta.id);
    const outline = [[-1, -1], [21, -1], [21, 5], [-1, 5]];
    const steps = [['create_storeys_and_grid', { storeys: [{ name: 'Plan 3', elevation: 6 }, { name: 'Plan 4', elevation: 9 }], grid: null }],
      ['create_wall', WALL], ['create_wall', Object.assign({}, WALL, { start: [14, 3], end: [20, 3], thickness: 0.3, name: 'Nord' })],
      ['create_slab', { storey: 'Plan 4', outline, thickness: 0.25, name: 'Bjälklag' }],
      ['align_walls', { ids: ['new-2'], to: 'new-1', side: 'right' }], ['extend_walls', { ids: ['new-1', 'new-2'], to: 'new-3' }],
      ['create_footings', { ids: ['new-1', 'new-2'], width: 0.6, depth: 0.4, name: 'Grund' }]];
    for (const [name, args] of steps) assert.ok(writeTools.call(cs, name, args).ok, name);
    const res = await ifcOps.previewChangeset(meta.id, writeTools.toWheel(cs));
    assert.equal(res.report.errors, 0, 'no errors: ' + JSON.stringify(res.report.findings));
    const text = textOf(res);
    const made = res.report.created || [];
    const ids = (ref) => (made.find((e) => e.ref === ref) || {}).id;
    const connects = Array.from(text.matchAll(/IFCRELCONNECTSELEMENTS\([^;]*,#(\d+),#(\d+)\);/g)).map((m) => m[1] + '>' + m[2]).filter((x) => x.endsWith('>' + ids('new-3')));
    assert.equal(connects.sort().join(' '), [ids('new-1') + '>' + ids('new-3'), ids('new-2') + '>' + ids('new-3')].sort().join(' '), 'each wall connected to the slab');
    const heights = quantities(text, 'Height');
    assert.ok(heights.filter((v) => Math.abs(v - 2750) < 1).length >= 2 && !heights.some((v) => Math.abs(v - 2700) < 1), 'both walls 2.75 m high, up to the slab, in millimetres: ' + heights.join(', '));
    const footings = made.filter((e) => e.ifc_class === 'IfcFooting');
    assert.equal(footings.map((e) => e.ref + ' ' + e.name).join(', '), 'new-4 Grund, new-5 Grund');
    assert.equal((text.match(/=IFCFOOTING\([^;]*\.STRIP_FOOTING\.\);/g) || []).length, 2, 'two strip footings');
    const lengths = quantities(text, 'Length');
    assert.ok([12000, 6000].every((mm) => lengths.some((v) => Math.abs(v - mm) < 1)), 'the footings as long as their walls, in millimetres: ' + lengths.join(', '));
    return 'ok';
  }, 900000);

  test('ai walls: cleanup', async () => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    return 'ok';
  });
})();

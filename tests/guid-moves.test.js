// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of data/guid-moves: the GlobalIds elements had before an approved change set, followed by a comparison with an earlier version
 * and by the schedule's rules, only where the former one is not there itself.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const g = (n) => '0Moved' + String(n).padStart(16, '0');
  /** An engine with a table of elements [id, guid, typ, namn] and no properties. */
  const engineOf = (rows) => ({ exec: async (sql) => (/sqlite_master/.test(sql) ? [{ values: [[0]] }] : [{ columns: ['id', 'guid', 'typ', 'namn'], values: rows }]) });

  test('guid moves: what a change set renamed is followed, on through later ones, and what has gone is not', async (assert) => {
    await D.ensure(['bearbeta', 'ai']);
    const { merged } = D.require('data/guid-moves');
    const first = merged(null, [{ id: 1, guid_was: g(1), ifc_class: 'IfcWall', guid: g(11) }, { id: 2, guid_was: g(2), ifc_class: 'IfcDoor', guid: g(12) }, { id: 3, guid_was: g(3), ifc_class: 'IfcRelNests', guid: g(13) }, { id: 4, guid_was: g(4), ifc_class: 'IfcSlab', guid: null }]);
    assert.deepEqual(first, { [g(1)]: g(11), [g(2)]: g(12) });
    assert.deepEqual(merged(first, [{ id: 1, guid_was: g(11), ifc_class: 'IfcWall', guid: g(21) }, { id: 2, guid_was: g(12), ifc_class: 'IfcDoor', guid: null }]), { [g(1)]: g(21), [g(11)]: g(21) }, 'the first name leads to the last');
    assert.deepEqual(merged({ [g(1)]: g(11) }, [{ id: 1, guid_was: g(11), ifc_class: 'IfcWall', guid: g(1) }]), { [g(11)]: g(1) }, 'given back');
    assert.deepEqual([merged(first, undefined), merged(undefined, 'x')], [first, {}]);
    return 'ok';
  }, 60000);

  test('guid moves: the server\'s answer pairs what it calls removed and added when the GlobalId alone is new', async (assert) => {
    await D.ensure(['bearbeta', 'ai']);
    const here = engineOf([[1, g(11), 'IfcWall', 'A'], [2, g(2), 'IfcWall', 'B'], [3, g(3), 'IfcWall', 'C']]);
    const row = (n, name) => ({ guid: g(n), type: 'IfcWall', name, storey: 'Plan 1' });
    const json = { by: 'guid', same: 1, removed: [row(11, 'A'), row(3, 'C')], added: [row(1, 'A gammal'), row(5, 'E')], changed: [Object.assign(row(2, 'B'), { attributes: [{ path: 'Tag', old: 'x', new: 'y' }] })] };
    const diff = D.require('data/model-diff');
    const got = await diff.fromServer(here, json, 'v1', {}, { [g(1)]: g(11) });
    assert.deepEqual([got.onlyHere.map((e) => e.guid), got.onlyThere.map((e) => e.guid)], [[g(3)], [g(5)]]);
    assert.deepEqual(got.changed.map((e) => [e.id, e.guid, e.guidThere || null, e.fields.map((x) => x.name)]), [[1, g(11), g(1), ['namn']], [2, g(2), null, ['Tag']]]);
    assert.deepEqual(got.counts, { here: 4, there: 4, onlyHere: 1, onlyThere: 1, changed: 2 });
    const alone = await diff.fromServer(here, Object.assign({}, json, { added: [row(1, 'A'), row(5, 'E')] }), 'v1', {}, { [g(1)]: g(11) });
    assert.deepEqual([alone.counts, alone.changed.map((e) => e.id), alone.renamed.map((e) => e.guidThere)], [{ here: 4, there: 4, onlyHere: 1, onlyThere: 1, changed: 1 }, [2], [g(1)]], 'a new GlobalId alone is no change (P-2202)');
    assert.equal(diff.within(alone, new Set([2])).renamed.length, 0);
    const plain = await diff.fromServer(here, json, 'v1', {});
    assert.deepEqual([plain.counts.onlyHere, plain.counts.onlyThere, plain.counts.changed], [2, 2, 1], 'without moves as the server says');
    return 'ok';
  }, 60000);

  test('guid moves: an earlier version is compared element by element, and a schedule rule finds its task, across the new GlobalIds', async (assert) => {
    await D.ensure(['bearbeta', 'ai']);
    const moves = { [g(1)]: g(11), [g(2)]: g(3) };
    const here = engineOf([[1, g(11), 'IfcWall', 'A'], [2, g(2), 'IfcWall', 'B'], [3, g(3), 'IfcWall', 'C']]); const there = engineOf([[1, g(1), 'IfcWall', 'A'], [2, g(2), 'IfcWall', 'B'], [3, g(3), 'IfcWall', 'C']]);
    const diff = D.require('data/model-diff');
    const got = await diff.compare(here, there, { moves });
    assert.deepEqual([got.counts.onlyHere, got.counts.onlyThere, got.counts.changed, got.changed], [0, 0, 0, []], 'neither new, gone nor changed (P-2202); one that is there itself is itself');
    const named = await diff.compare(engineOf([[1, g(11), 'IfcWall', 'A2'], [2, g(2), 'IfcWall', 'B'], [3, g(3), 'IfcWall', 'C']]), there, { moves });
    assert.deepEqual(named.changed.map((x) => [x.id, x.idThere, x.fields.map((f) => f.name)]), [[1, 1, ['namn']]], 'what else changed is told');
    assert.deepEqual([(await diff.compare(here, there)).counts.onlyHere], [1], 'without them it is another element');
    const rules = D.require('data/schedule-rules'); const tasks = [{ id: 5, guid: g(11) }, { id: 6, guid: g(2) }];
    assert.deepEqual([rules.taskOf({ task: g(1) }, tasks, { moves }), rules.taskOf({ task: g(2) }, tasks, { moves }), rules.taskOf({ task: g(9) }, tasks, { moves }), rules.taskOf({ task: g(1) }, tasks, null)].map((k) => (k ? k.id : null)), [5, 6, null, null]);
    return 'ok';
  }, 60000);
})();

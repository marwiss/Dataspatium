// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** What the app takes from the core 1.103.0: how a door opens, on the door itself (P-2048). The last test runs the core (?python=1). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const DOOR = '0Door67890123456789012';

  test('core 1.103: the way a door opens goes on the step and is said in words, and only a door has one (P-2048)', async (assert) => {
    await ready(['ai']); const w = D.require('ai/write-tools'); const cs = w.create('core1103'); const last = () => cs.ops[cs.ops.length - 1];
    const words = t('ai.change.opens', { operation: t('model.typemaker.operation.SINGLE_SWING_LEFT').toLowerCase() });
    assert.ok(w.call(cs, 'create_wall', { storey: 'Plan 1', start: [0, 0], end: [6, 0], thickness: 0.2, height: 2.7 }).ok);
    const put = (/** @type {any} */ more) => w.call(cs, 'create_opening', Object.assign({ wall_id: 'new-1', offset: 1, width: 1, height: 2.1, sill: 0, fill: 'door' }, more));
    assert.ok(put({ operation: 'single_swing_left', side: 'right' }).ok); assert.deepEqual([last().operation, last().side], ['SINGLE_SWING_LEFT', 'right']); assert.ok(w.describe(last()).includes(words), w.describe(last()));
    assert.ok(put({ offset: 3, operation: null }).ok); assert.ok(!('operation' in last()) && !('side' in last()));
    assert.ok(/fill door/.test(put({ offset: 4, fill: 'window', operation: 'SINGLE_SWING_LEFT' }).error)); assert.ok(/IfcDoorTypeOperationEnum/.test(put({ offset: 4, operation: 'left; x' }).error));
    assert.ok(w.call(cs, 'swap_fill', { id: DOOR, operation: 'SINGLE_SWING_LEFT' }).ok); assert.deepEqual(last(), Object.assign({ tool: 'swap_fill', id: DOOR, operation: 'SINGLE_SWING_LEFT' }, last().ref ? { ref: last().ref } : {})); assert.ok(w.describe(last()).includes(words), w.describe(last()));
    assert.ok(/window/.test(w.call(cs, 'swap_fill', { id: DOOR, fill: 'window', operation: 'SINGLE_SWING_LEFT' }).error));
    // Another way to open is neither another type nor another kind.
    const receipt = D.require('data/type-receipt'); assert.equal(receipt.has([{ tool: 'swap_fill', id: DOOR, operation: 'SINGLE_SWING_LEFT' }]), false); assert.equal(receipt.has([{ tool: 'swap_fill', id: DOOR, fill: 'window' }]), true); return 'ok';
  });

  test('core 1.103 with Python: a door drawn with its way to open gets a plan symbol, which follows another way, and what cannot be is refused (P-2048)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai']); const { bridge } = D.require('data/python-bridge'); await bridge.start(); await bridge.ensurePackages(['ifcopenshell', 'shapely', 'numpy']);
    const script = `import json, dataspatium as d, ifc_model_ops as m
def new(schema):
    x = m.new_model(schema)
    x = x[0] if isinstance(x, tuple) else x
    d._ChangeSet(x).apply([{"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}], "grid": None}, {"tool": "create_wall", "storey": "Plan 1", "start": [0, 0], "end": [6, 0], "thickness": 0.2, "height": 2.7}])
    return x
door = lambda x: {"tool": "create_opening", "wall_id": x.by_type("IfcWall")[0].GlobalId, "offset": 2, "width": 1, "height": 2.1, "sill": 0, "fill": "door", "name": "D", "operation": "SINGLE_SWING_LEFT"}
top = lambda e: max((p for r in e.Representation.Representations if r.RepresentationIdentifier == "Annotation" for i in r.Items for c in i.Elements for p in m._cs_curve_points(c)), key=lambda p: p[1])
def said(x, op):
    try:
        d._ChangeSet(x).apply([op])
        return ""
    except Exception as err:
        return str(err)
x, out = new("IFC4X3_ADD2"), {}
d._ChangeSet(x).apply([door(x)])
e = x.by_type("IfcDoor")[0]
d._ChangeSet(x).apply([{"tool": "create_plan_symbols", "ids": [e.GlobalId]}])
out["first"] = [e.OperationType, top(e)[0] < 0.5]
step = {"tool": "swap_fill", "id": e.GlobalId, "operation": "SINGLE_SWING_RIGHT"}
d._ChangeSet(x).apply([step])
e = x.by_type("IfcDoor")[0]
out["then"] = [e.OperationType, top(e)[0] > 0.5]
out["errors"] = [said(x, step)]
print("SAID" + json.dumps(out))`;
    const res = await bridge.run(script); const line = res.entries.map((/** @type {any} */ e) => e.text || '').join('\n').split('\n').find((/** @type {string} */ x) => x.startsWith('SAID')); assert.ok(line, JSON.stringify(res.entries).slice(-1500));
    const out = JSON.parse(String(line).slice(4)); assert.deepEqual([out.first, out.then], [['SINGLE_SWING_LEFT', true], ['SINGLE_SWING_RIGHT', true]]);
    // The refusals in the person's own words; a new model here is never IFC2X3, whose refusal the core's own tests hold.
    const said = out.errors.concat(['step 1 (create_opening): a door has no OperationType of its own in IFC2X3, only its type has; make a door type with define_type (operation SINGLE_SWING_LEFT) and give it as type']).map((/** @type {string} */ x) => D.require('ai/core-words').refusalOf(x)); assert.ok(said[1].includes(t('core.err.opens.schema')), JSON.stringify([out.errors, said])); assert.ok(said[0].includes(t('core.err.opens.already', { element: '' }).trim()), JSON.stringify([out.errors, said])); return 'ok';
  }, 420000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** The core 1.162.0 in the app (P-3031): a footing lies under the slab on ground that its wall stands on and goes as far as the wall's body; what the core notes of it in the app's words, and the step with the browser's own IfcOpenShell (?python=1). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const SCRIPT = `
import json, dataspatium as d, ifc_model_ops as m
def made(**more):
    x = m.new_model()
    model = x[0] if isinstance(x, tuple) else x
    cs = d._ChangeSet(model)
    ring = [[0, 0], [10, 0], [10, 8], [0, 8]]
    cs.apply([{"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}], "grid": None}]
             + [{"tool": "create_wall", "storey": "Plan 1", "start": ring[i], "end": ring[(i + 1) % 4], "thickness": 0.3, "height": 2.7, "name": "Y%d" % i} for i in range(4)]
             + [{"tool": "join_walls", "ids": ["new-%d" % (i + 1), "new-%d" % ((i + 1) % 4 + 1)], "join": "mitre"} for i in range(4)]
             + [{"tool": "create_slab", "storey": "Plan 1", "outline": [[-0.15, -0.15], [10.15, -0.15], [10.15, 8.15], [-0.15, 8.15]], "thickness": 0.2, "top": 0, "name": "Platta"},
                dict({"tool": "create_footings", "ids": ["new-1", "new-3"], "width": 0.6, "depth": 0.3, "name": "Sula"}, **more)])
    solid = model.by_type("IfcFooting")[0].Representation.Representations[0].Items[0]
    unit = cs.scale
    return {"top": round((solid.Position.Location.Coordinates[2] + solid.Depth) * unit, 4), "length": round(solid.SweptArea.XDim * unit, 4), "notes": cs.notes}
print("SAID" + json.dumps([made(), made(below=0), made(below=0.3)]))`;

  test('core 1.162: where a footing lies about a slab is told in the app\'s words (P-3031)', async (assert) => {
    await ready(['ai']); const { t } = D.require('ui/i18n'); const { noteOf } = D.require('ai/core-words');
    const as = (/** @type {string} */ note, /** @type {string} */ key) => { const said = noteOf(note); const [head] = t(key, { walls: '|', slab: '|', depth: '|' }).split('|'); assert.ok(said !== note && said.startsWith(head) && /Y0/.test(said) && /Platta/.test(said) && /0[.,]2 m/.test(said), said); };
    as("the footings of #1 'Y0', #3 'Y2' lie under slab #5 'Platta', with the top 0.2 m under the walls' base: the walls stand on it", 'core.note.footing.under');
    as("the footing of #1 'Y0' lies in slab #5 'Platta': below 0.2, or null, lays the top at the slab's underside", 'core.note.footing.within');
  });

  test('core 1.162: the AI\'s step keeps a below of 0 and leaves none to the core (P-3031)', async (assert) => {
    await ready(['ai']); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('ingen modell'); const step = (/** @type {any} */ more) => writeTools.call(cs, 'create_footings', Object.assign({ ids: [1], width: 0.6, depth: 0.3, name: null }, more));
    for (const [more, want] of /** @type {Array<[any, any]>} */ ([[{}, undefined], [{ below: null }, undefined], [{ below: 0 }, 0], [{ below: 0.2 }, 0.2]])) { const out = step(more); assert.ok(out.ok, JSON.stringify(out)); assert.equal(cs.ops[cs.ops.length - 1].below, want, JSON.stringify(more)); }
  });

  test('core 1.162 with Python: a footing goes under the slab on ground and out to the corners, and 0 keeps it at the wall (P-3031)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai']); const { bridge } = D.require('data/python-bridge'); await bridge.start(); await bridge.ensurePackages(['ifcopenshell', 'ifc5d', 'shapely', 'numpy']);
    const res = await bridge.run(SCRIPT); const line = res.entries.map((/** @type {any} */ e) => e.text || '').join('\n').split('\n').find((/** @type {string} */ x) => x.startsWith('SAID')); assert.ok(line, JSON.stringify(res.entries).slice(0, 2000));
    const [none, zero, deep] = JSON.parse(String(line).slice(4));
    assert.deepEqual([none.top, none.length, zero.top, deep.top], [-0.2, 10.3, 0, -0.3]);
    const { noteOf } = D.require('ai/core-words'); for (const [r, n] of /** @type {Array<[any, number]>} */ ([[none, 1], [zero, 1], [deep, 0]])) { const said = r.notes.filter((/** @type {string} */ x) => /footing/.test(x)); assert.equal(said.length, n, JSON.stringify(r.notes)); for (const x of said) assert.ok(noteOf(x) !== x && /Platta/.test(noteOf(x)), x); }
    return none.notes.map(noteOf).join(' ');
  }, 600000);
})();

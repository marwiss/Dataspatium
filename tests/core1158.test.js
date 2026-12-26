// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** The core 1.158.0 in the app: a room's own height can be changed (1.157.0) and the walls connected to a roof follow it; what it notes and refuses in the app's words, the field in Ändra, and both with the browser's own IfcOpenShell (?python=1). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const SCRIPT = `
import json, dataspatium as d, ifc_model_ops as m
x = m.new_model()
model = x[0] if isinstance(x, tuple) else x
cs = d._ChangeSet(model)
ring = [[0, 0], [6, 0], [6, 4], [0, 4]]
cs.apply([{"tool": "create_storeys_and_grid", "storeys": [{"name": "Plan 1", "elevation": 0}, {"name": "Plan 2", "elevation": 3}], "grid": None}]
         + [{"tool": "create_wall", "storey": "Plan 1", "start": ring[i], "end": ring[(i + 1) % 4], "thickness": 0.2, "height": 2.7, "name": "V%d" % i} for i in range(4)]
         + [{"tool": "create_roof", "storey": "Plan 1", "shape": "gable", "outline": ring, "pitch": 27, "overhang": 0.4, "thickness": 0.2, "ridge": "x", "base": 2.6, "name": "Tak"},
            {"tool": "extend_walls", "ids": ["new-1", "new-2", "new-3", "new-4"], "to": "new-5"},
            {"tool": "create_spaces", "storey": "Plan 1", "rooms": [{"at": [2, 2], "name": "Rum"}], "height": 2.5}])
walls = [cs.refs["new-%d" % i] for i in range(1, 5)]
roof, room = cs.refs["new-5"], model.by_type("IfcSpace")[0]
kept = [e.GlobalId for e in walls + [roof, room]]
high = lambda: max(d._ChangeSet(model).parameters(w)["height"] for w in walls)
def run(*steps):
    c = d._ChangeSet(model)
    c.apply(list(steps))
    return c.notes
out = {"before": high()}
out["roof"] = run({"tool": "edit_element", "id": roof.GlobalId, "pitch": 35})
out["after"] = high()
out["slab"] = run({"tool": "create_slab", "storey": "Plan 1", "outline": ring, "thickness": 0.2, "top": 2.55, "name": "Vindsbjalklag"})
out["room"] = run({"tool": "edit_element", "id": room.GlobalId, "height": 2.35})
out["height"] = d._ChangeSet(model).parameters(room)["height"]
out["kept"] = kept == [e.GlobalId for e in walls + [roof, room]]
print("SAID" + json.dumps(out))`;

  test('core 1.158: a room that reaches into a slab and walls that follow their roof are told of in the app\'s words', async (assert) => {
    await ready(['ai']); const { t } = D.require('ui/i18n'); const { wordsOf, noteOf } = D.require('ai/core-words'); const step = 'with {"tool": "extend_walls", "ids": ["a"], "to": "b"}';
    const notes = /** @type {Array<[string, string, any]>} */ ([
      ["covering #9 'Tak' keeps the old height of space #2 'Rum': update_coverings fits it to the new one", 'core.note.room.cover.low', { elements: "#9 'Tak'", room: "#2 'Rum'" }],
      ["coverings #9 'A', #10 'B' keep the old height of space #2 'Rum': update_coverings with under_slab true fits them to the new one", 'core.note.room.cover.high', { elements: "#9 'A', #10 'B'", room: "#2 'Rum'" }],
      ["walls #1 'V', #3 'W' follow roof #8 'Tak', which changed", 'core.note.roof.follow', { walls: "#1 'V', #3 'W'", roof: "#8 'Tak'" }],
      ["wall #1 'V' follows roof #8 'Tak', which changed; update_coverings fits the coverings on #1 'V'", 'core.note.roof.follow.dressed', { walls: "#1 'V'", roof: "#8 'Tak'", dressed: "#1 'V'" }],
      [`wall #1 'V' keeps the shape it had under roof #8 'Tak' before it changed: the roof moved without it. Fit it ${step}`, 'core.note.roof.moved', { walls: "#1 'V'", roof: "#8 'Tak'" }],
      ["NetWallArea of space #2 'Rum' is as it was before its new height; compute_quantities measures it anew", 'core.note.room.netwall', { room: "#2 'Rum'" }],
    ]);
    for (const [text, key, p] of notes) assert.equal(noteOf(text), t(key, p), text);
    const why = "opening #5 'F' in wall #1 would reach above the underside of roof #8; lower it first with edit_element (height, sill), or ask the person what to do with it";
    const kept = noteOf(`wall #1 'V' keeps the shape it had under roof #8 'Tak' before it changed: ${why}. Fit it ${step}`); assert.ok(kept.includes(wordsOf(why)) && !/extend_walls|edit_element/.test(kept), kept);
    const into = noteOf("spaces #2 'Rum', #3 'Hall' reach 0.15 m into slab #7 'Bjälklag': give them height 2.55 with edit_element"); assert.ok(/#2 'Rum', #3 'Hall'/.test(into) && !/edit_element|spaces/.test(into), into);
    for (const [end, key] of [['it has no body', 'none'], ['its body is not one outline extruded straight up', 'form'], ['it shares its body with another', 'shared']]) assert.equal(wordsOf(`IfcSpace #2 'Rum' keeps its height: ${end}. edit_element can still change its name`), t('core.err.room.height.' + key, { room: "IfcSpace #2 'Rum'" }));
  });

  test('core 1.158: Ändra has the height of a room, which becomes one step', async (assert) => {
    await ready(['bearbeta', 'ai']); const ifcOps = D.require('data/ifc-ops'); const real = ifcOps.editInfoOf; /** @type {any[]} */ const steps = [];
    ifcOps.editInfoOf = async (/** @type {any} */ _d, /** @type {any} */ id) => ({ parameters: { id, kind: 'space', name: 'Rum', height: 2.7 }, types: [], templates: [] });
    try {
      const ed = D.require('ui/bearbeta/element-edit').create({ datasetId: 'x', element: { id: 7, typ: 'IfcSpace', namn: 'Rum' }, ops: () => [], add: async (/** @type {string} */ tool, /** @type {any} */ args) => { steps.push([tool, args]); return { ref: null }; } });
      while (ed.state.loading) await new Promise((r) => setTimeout(r, 20));
      const field = /** @type {any} */ (ed.el.querySelector('[data-element-edit-field="height"]')); assert.ok(field, 'the field'); assert.equal(Number(String(field.value).replace(',', '.')), 2.7);
      field.value = '2,55'; field.dispatchEvent(new Event('input')); assert.equal(await ed.apply(), 1, ed.state.error); assert.deepEqual(steps, [['edit_element', { id: 7, height: 2.55 }]]); ed.destroy();
    } finally { ifcOps.editInfoOf = real; }
  }, 30000);

  test('core 1.158 with Python: the walls follow the roof, and the room gets the height that ends under the slab', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai']); const { bridge } = D.require('data/python-bridge'); await bridge.start(); await bridge.ensurePackages(['ifcopenshell', 'ifc5d', 'shapely', 'numpy']);
    const res = await bridge.run(SCRIPT); const line = res.entries.map((/** @type {any} */ e) => e.text || '').join('\n').split('\n').find((/** @type {string} */ x) => x.startsWith('SAID')); assert.ok(line, JSON.stringify(res.entries).slice(0, 2000));
    const out = JSON.parse(String(line).slice(4)); const { noteOf } = D.require('ai/core-words'); const said = (/** @type {string[]} */ list, /** @type {RegExp} */ re) => list.find((x) => re.test(x));
    const roof = said(out.roof, /follow roof/); assert.ok(roof && noteOf(roof) !== roof, JSON.stringify(out.roof)); assert.ok(out.after > out.before + 0.2, `${out.before} to ${out.after}`);
    const slab = said(out.slab, /into slab/); assert.ok(slab && /height 2\.35 /.test(slab) && noteOf(slab) !== slab, JSON.stringify(out.slab));
    assert.ok(!said(out.room, /into slab/), JSON.stringify(out.room)); assert.equal(out.height, 2.35); assert.ok(out.kept, 'every GlobalId is kept'); return 'ok';
  }, 600000);
})();

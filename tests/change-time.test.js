// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of how long a change set is expected to take (P-1845; data/change-time), of a large model's preview that its approval takes over
 * (data/ifc-ops), and of long work done in turns (P-1847; platform/turns). No network; the core itself only with Python running.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const fixtures = D.require('tests/fixtures/ifc');
  const datasets = D.require('data/datasets');
  const model = D.require('data/model');
  const { bridge } = D.require('data/python-bridge');
  const load = (/** @type {string} */ name) => D.require('io/import').run(fixtures.ifcFile({ walls: 3 }), { format: 'model' }, null, name);
  const ID = 'ab'.repeat(16);
  const STEPS = [{ tool: 'set_name', id: 1, name: 'Vägg A' }];

  test('change time P-1845: the time follows the file and the elements, a short one is not told, and this computer\'s own pace is learnt', async (assert) => {
    const time = D.require('data/change-time'); const idb = D.require('platform/storage/idb'); const had = await idb.getSetting('changetime.pace').catch(() => null);
    assert.equal(time.itemsOf([{ ids: [1, 2, 3] }, { items: [{}, {}] }, { id: 7 }]), 6); assert.ok(time.plain(96e6, 5000) > time.plain(18e6, 5000) && time.plain(18e6, 5000) > time.plain(18e6, 10));
    assert.deepEqual([time.words(5), time.words(44), time.words(200)], ['', t('changes.time.seconds', { n: '50' }), t('changes.time.minutes', { n: '4' })]);
    const files = D.require('data/dataset-files'); const list = files.list;
    try {
      files.list = async () => [{ size: 50e6 }]; await idb.setSetting('changetime.pace', null); const first = await time.expect('x', STEPS); assert.ok(Math.abs(first - time.plain(50e6, 1)) < 1e-6);
      await time.learn(50e6, STEPS, { read: first, steps: first }); assert.ok(Math.abs((await time.expect('x', STEPS)) / first - 2) < 0.01, 'twice as slow a computer');
      await time.learn(1e5, STEPS, { read: 900 }); assert.ok(Math.abs((await time.expect('x', STEPS)) / first - 2) < 0.01, 'a small file says nothing of the pace');
    } finally { files.list = list; await idb.setSetting('changetime.pace', had); }
    return 'ok';
  });

  test('change time P-1845: the approval of a large model takes the preview\'s own result, and only for the same file and steps', async (assert) => {
    const meta = await load('Förhandsvisad'); const ops = D.require('data/ifc-ops'); const recipes = D.require('data/recipes'); const real = bridge.runIfcChangeset; const before = new TextDecoder().decode((await model.original(meta.id)).bytes); let runs = 0; let ran = false;
    const bytes = () => new TextEncoder().encode(before.replace("'Vägg 1.1'", "'Vägg A'"));
    try {
      bridge.runIfcChangeset = async (/** @type {any[]} */ changes) => { runs++; return { bytes: bytes(), info: { elements: 9, entities: 1, file: 'testhus.ifc', operations: changes.length, created: [], changed: [], deleted: [], findings: [], errors: 0, express: { ran } }, log: [] }; };
      const args = { changes: JSON.stringify(STEPS), changeset_id: ID }; const look = (/** @type {any[]} */ steps) => ops.previewChangeset(meta.id, steps, { changesetId: ID });
      assert.equal((await look(STEPS)).kept, true); await recipes.apply(meta.id, 'ifc_changeset', args); assert.equal(runs, 1, 'the approval did no second run'); assert.ok(new TextDecoder().decode((await model.original(meta.id)).bytes).includes("'Vägg A'"));
      await look(STEPS); await recipes.apply(meta.id, 'ifc_changeset', { changes: JSON.stringify([{ tool: 'set_name', id: 1, name: 'Vägg B' }]), changeset_id: ID }); assert.equal(runs, 3, 'other steps are run');
      await look(STEPS); ops.forgetPreview(); await recipes.apply(meta.id, 'ifc_changeset', args); assert.equal(runs, 5, 'a preview let go is run again');
      ran = true; assert.equal((await look(STEPS)).kept, false, 'a small model\'s rules are tried at the approval'); await recipes.apply(meta.id, 'ifc_changeset', args); assert.equal(runs, 7);
    } finally { bridge.runIfcChangeset = real; ops.forgetPreview(); await datasets.remove(meta.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('change time P-1845: the core\'s clock tells where the time went, and what the steps can not have altered is not tried again', async (assert) => {
    const real = new URLSearchParams(location.search).get('python') === '1'; if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const meta = await load('Klockan'); const ops = D.require('data/ifc-ops');
    try {
      const { engine } = await datasets.ensureOpen(meta.id); const wall = Number((await engine.exec("select id from data where typ = 'IfcWall' order by id limit 1"))[0].values[0][0]); const wt = D.require('ai/write-tools'); const cs = wt.create(meta.id);
      const out = wt.call(cs, 'set_properties', { ids: [wall], pset: 'Pset_WallCommon', properties: [{ name: 'FireRating', value: 'EI 60' }] }); assert.ok(!out.error, JSON.stringify(out));
      const { report } = await ops.previewChangeset(meta.id, wt.toWheel(cs)); assert.deepEqual(['read', 'steps', 'write', 'schema', 'reread', 'losses', 'relations', 'rules', 'proposal'].filter((x) => typeof report.times[x] !== 'number'), []); assert.equal(report.errors, 0, JSON.stringify(report.findings));
    } finally { await datasets.remove(meta.id).catch(() => {}); }
    return 'ok';
  }, 300000);

  test('change time P-1918: the panel tells the time before the preview of a large model and before its approval, and nothing of a small one', async (assert) => {
    const aiPanel = await D.ensure(['ai', 'bearbeta'], () => D.require('ui/bearbeta/ai-panel')); const files = D.require('data/dataset-files'); const time = D.require('data/change-time'); const ops = D.require('data/ifc-ops'); const idb = D.require('platform/storage/idb');
    const had = await idb.getSetting('changetime.pace').catch(() => null); await idb.setSetting('changetime.pace', null); const meta = await load('Raden'); const list = files.list; const preview = ops.previewChangeset; let size = 0; let kept = true;
    files.list = async (/** @type {any[]} */ ...all) => (await list.apply(files, /** @type {any} */ (all))).map((/** @type {any} */ f) => (size ? Object.assign({}, f, { size }) : f)); ops.previewChangeset = async () => ({ bytes: new Uint8Array(4), report: { created: [], changed: [], deleted: [], findings: [], errors: 0 }, kept });
    const card = aiPanel.create({ shell: { log: () => {} } }, { datasetId: meta.id, mode: 'change', preview: () => {}, changesApart: true }); document.body.appendChild(card.changesEl);
    const row = () => /** @type {any} */ (card.changesEl.querySelector('[data-changes-time]')); const told = async (/** @type {(r: any) => boolean} */ is) => { for (let i = 0; i < 100 && !(row() && is(row())); i++) await new Promise((r) => setTimeout(r, 30)); return row(); };
    try {
      assert.equal(row(), null, 'no steps, no time'); const wall = Number((await (await datasets.ensureOpen(meta.id)).engine.exec("select id from data where typ = 'IfcWall' order by id limit 1"))[0].values[0][0]);
      const step = () => card.add('set_properties', { ids: [wall], pset: 'Pset_WallCommon', properties: [{ name: 'FireRating', value: 'EI 60' }] });
      step(); await new Promise((r) => setTimeout(r, 300)); assert.ok(row() && row().hidden && !row().textContent, 'a small model is quick'); await card.reject();
      size = 96e6; step(); const expected = await time.expect(meta.id, card.state.changeset.ops); assert.ok(expected > 60, `${expected} s`); const before = await told((r) => !r.hidden);
      assert.equal(before.textContent, t('changes.time.preview', { time: time.words(expected) })); assert.equal(Number(before.getAttribute('data-changes-time')), Math.round(expected)); assert.ok(before.getClientRects().length, 'seen');
      await card.preview(); assert.equal((await told((r) => !r.hidden && r.textContent === t('changes.time.kept'))).textContent, t('changes.time.kept'), 'the approval takes over what the preview made');
      kept = false; await card.preview(); assert.equal((await told((r) => !r.hidden && r.textContent !== t('changes.time.kept'))).textContent, t('changes.time.approve', { time: time.words(expected) }));
    } finally { files.list = list; ops.previewChangeset = preview; card.changesEl.remove(); card.destroy(); await idb.setSetting('changetime.pace', had); await datasets.remove(meta.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('change time P-1872: the schema\'s check of what the steps can have altered gives the same answer as that of the whole model, also when a class, a relation or a GlobalId goes wrong', async (assert) => {
    const real = new URLSearchParams(location.search).get('python') === '1'; if (!real && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const text = fixtures.ifcText({ walls: 4 }); const guids = [...text.matchAll(/=IFCWALL\('([^']+)'/g)].map((m) => m[1]);
    const res = await bridge.run(`text, guids = json.loads(${JSON.stringify(JSON.stringify([text, guids]))})
import json, os, tempfile, dataspatium as d
def key(model, f):
    return d._ifc_fault_key(model.by_id(f["id"]) if f["id"] else None, f["attribute"], f["message"])
def faults(c, some=None):
    return sorted((key(c.m, f) for f in c.findings(limit=10 ** 9, ids=some)[0] if f["level"] == "error"), key=str)
def tried(name, data, change):
    tmp = tempfile.mkdtemp()
    m = d._ifc_open_bytes(tmp + "/a.ifc", data)
    cs = d._ChangeSet(m, changeset_id="ab" * 16)
    if callable(change):
        change(m)
    else:
        cs.apply(change)
    m.write(tmp + "/b.ifc")
    kept, classes = {}, {}
    with open(tmp + "/b.ifc", "rb") as fh:
        for sid, cls, body in d._ifc_text_instances(fh.read()):
            kept[sid], classes[sid] = body, cls.upper()
    base = d._ifc_open_bytes(tmp + "/c.ifc", data)
    ids = d._ifc_text_changed(data, kept, classes)
    part, whole, had = faults(cs, ids), faults(cs), faults(d._ChangeSet(base))
    new = [f for f in whole if f not in had]
    # The answer the change set gives, the base tried only where the candidate fails (P-1996).
    asked = []
    class Asked(d._ChangeSet):
        def findings(self, limit=50, ids=None):
            asked.append(ids)
            return super().findings(limit, ids)
    real, d._ChangeSet = d._ChangeSet, Asked
    try:
        told, errors, old = d._ifc_schema_new(base, m, *cs.findings(limit=10 ** 9, ids=ids))
    finally:
        d._ChangeSet = real
    said = sorted((key(m, f) for f in told if f["level"] == "error"), key=str)
    same = all(f in part for f in new) and all(f in whole for f in part) and (bool(had) or part == whole)
    return [name, same and said == new and errors == len(new) and old["errors"] == len(part) - len(new), len(new), len(ids), len(kept), [str(f) for f in new][:4], old["errors"], [len(x) for x in asked]]
def misplaced(m):
    e = m.by_type("IfcWall")[0]
    held = [(x, i, [y.id() for y in x[i]] if isinstance(x[i], tuple) else x[i].id()) for x, i in m.get_inverse(e, allow_duplicate=True, with_attribute_indices=True)]
    sid = e.id()
    m.remove(e)
    m.create_entity("IfcLocalPlacement", id=sid, RelativePlacement=m.by_type("IfcAxis2Placement3D")[0])
    for x, i, ids in held:
        try:
            x[i] = [m.by_id(y) for y in ids] if isinstance(ids, list) else m.by_id(ids)
        except Exception:
            pass
def emptied(m):
    m.by_type("IfcRelContainedInSpatialStructure")[0].RelatedElements = []
def twin(m):
    a, b = m.by_type("IfcWall")[:2]
    b.GlobalId = a.GlobalId
own = text.replace(guids[1], guids[0]).encode()
data = text.encode()
first = d._ifc_open_bytes(tempfile.mkdtemp() + "/w.ifc", data)
walls = [w.id() for w in first.by_type("IfcWall")]
said = [
    tried("properties", data, [{"tool": "set_properties", "ids": [walls[0]], "pset": "Pset_WallCommon", "properties": {"FireRating": "EI 60"}}]),
    tried("class", data, [{"tool": "change_class", "ids": [walls[0]], "ifc_class": "IfcBuildingElementProxy", "detach": True}]),
    tried("gone", data, [{"tool": "delete_elements", "confirm": True, "ids": [walls[1]]}]),
    tried("misplaced", data, misplaced), tried("emptied", data, emptied), tried("twin", data, twin),
    tried("own fault", own, [{"tool": "set_attributes", "items": [{"id": walls[0], "name": "Ny"}]}]), tried("own fault, one more", own, emptied)]
print("SAID " + json.dumps(said))`.replace(/^/, 'import json\n'));
    const said = res.entries.filter((/** @type {any} */ e) => e.kind !== 'input').map((/** @type {any} */ e) => e.text || '').join('\n'); const m = /SAID (.*)/.exec(said); assert.ok(m, said.slice(-1500)); const rows = JSON.parse(m[1]);
    assert.deepEqual(rows.filter((/** @type {any[]} */ r) => !r[1]), [], 'the part and the whole say the same'); assert.ok(rows.slice(0, 3).every((/** @type {any[]} */ r) => r[3] < r[4] / 2), 'and the part is a part: ' + JSON.stringify(rows));
    const errors = Object.fromEntries(rows.map((/** @type {any[]} */ r) => [r[0], r[2]])); assert.deepEqual([errors.properties, errors.class, errors.gone, errors['own fault']], [0, 0, 0, 0], 'the file\'s own fault is not a new one when the wall it names gets another name: ' + JSON.stringify(rows));
    assert.ok(errors.misplaced > 0 && errors.emptied > 0 && errors.twin > 0 && errors['own fault, one more'] > 0, JSON.stringify(rows)); return JSON.stringify(rows);
  }, 300000);

  test('turns P-1847: work with rests gives the same in turns as at once, and lets the page in', async (assert) => {
    const turns = D.require('platform/turns'); const busy = (/** @type {number} */ ms) => { const from = performance.now(); while (performance.now() - from < ms); }; let seen = 0; let on = true;
    const work = function* () { let n = 0; for (let i = 0; i < 12; i++) { yield; busy(6); n += i; } return n; };
    (async () => { while (on) { await turns.next(); seen++; } })(); const got = await turns.through(work()); on = false; assert.deepEqual([got, turns.whole(work())], [66, 66]); const large = new Uint8Array(9e6).map((_x, i) => i % 251); assert.deepEqual([(await turns.copy(large)).length, (await turns.copy(large)).every((x, i) => x === large[i])], [9e6, true]); assert.ok(seen >= 3, `${seen} turns`);
    return 'ok';
  });
})();

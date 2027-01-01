// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** What the app takes from the core 1.99.0 (P-1876): quantities of a shape along an alignment that are the shape's own, and an old volume found in Kontrollera. With ?python=1. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  /** The road's wearing course, whose volume by hand is 25.831 cubic metres, and the quantity that an earlier core wrote for it. */
  const COURSE = 129; const HAND = 25.831;

  test('core 1.99 with Python: an old volume along an alignment is found, and computing the quantities mends it, near the origin and at map coordinates (P-1876)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new']); const w = D.require('ai/write-tools'); const io = D.require('data/ifc-ops'); const bridge = D.require('data/python-bridge').bridge; const made = /** @type {string[]} */ ([]);
    const road = D.require('tests/fixtures/road-fixture'); const plain = road.text(1);
    const load = async (/** @type {any} */ bytes) => { const id = (await D.require('io/import').run(new File([bytes], 'vag.ifc'), { format: 'model' }, null, 'Vag')).id; made.push(id); return id; };
    const found = async (/** @type {string} */ id) => { const out = await bridge.ifcTool(id, 'validate', {}); assert.ok(!out.rows.some((/** @type {any[]} */ r) => /Volume$/.test(String(r[4]))), 'none among the schema findings (P-1901)'); return (out.summary && out.summary.volumes) || []; };
    try {
      for (const [file, old] of /** @type {Array<[string, number]>} */ ([[plain, 25.076], [road.far(plain, 672345.678, 6580123.456), 151306]])) {
        const stated = file.replace('\nENDSEC;\nEND-ISO', `\n#9001=IFCQUANTITYVOLUME('GrossVolume',$,$,${old},$);\n#9002=IFCELEMENTQUANTITY('0YvctVUKr0kugbFTf53O9L',$,'Qto_CourseBaseQuantities',$,$,(#9001));\n#9003=IFCRELDEFINESBYPROPERTIES('1YvctVUKr0kugbFTf53O9L',$,$,$,(#${COURSE}),#9002);\nENDSEC;\nEND-ISO`);
        assert.ok(stated !== file); const ds = await load(stated); const rows = await found(ds);
        assert.deepEqual(rows.map((/** @type {any} */ r) => [r.typ, r.id, r.mangd, r.enhet]), [['IfcCourse', COURSE, 'Qto_CourseBaseQuantities.GrossVolume', 'm³']], JSON.stringify(rows));
        assert.ok(Math.abs(rows[0].anges - old) < 0.001 && Math.abs(rows[0].formen - HAND) < 0.002 * HAND, JSON.stringify(rows[0]));
        const cs = w.create('core199'); const said = w.call(cs, 'compute_quantities', { ids: [COURSE] }, { by: 'hand' }); assert.ok(said.ok, JSON.stringify(said));
        const out = await io.previewChangeset(ds, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings));
        const now = [...new TextDecoder().decode(out.bytes).matchAll(/IFCQUANTITYVOLUME\('GrossVolume',[^,]*,[^,]*,([\d.E+-]+)/g)].map((m) => Number(m[1]));
        assert.ok(now.length === 1 && Math.abs(now[0] - HAND) < 0.002 * HAND, JSON.stringify(now)); assert.deepEqual(await found(await load(out.bytes)), []);
      }
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 420000);

  test('core 1.99 with Python: a volume larger than the shape can hold is told as wrong, and another program\'s is not (P-1894)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new']); const bridge = D.require('data/python-bridge').bridge; const road = D.require('tests/fixtures/road-fixture'); const plain = road.text(1); const got = [];
    // What IfcOpenShell 0.9.0.post1 measured on a computer, where the road stands near the origin and at map coordinates.
    for (const [name, file, old] of /** @type {Array<[string, string, number]>} */ ([['near', plain, 25.076140231869545], ['far', road.far(plain, 672345.678, 6580123.456), 136239.45572916672]])) {
      const res = await bridge.run(`import json, ifcopenshell, ifcopenshell.guid, dataspatium
def told(*stated):
    m = ifcopenshell.file.from_string(json.loads(${JSON.stringify(JSON.stringify(file))}))
    e = m.by_id(${COURSE})
    for k, (value, method) in enumerate(stated):
        q = m.create_entity("IfcQuantityVolume", Name="GrossVolume", VolumeValue=value)
        s = m.create_entity("IfcElementQuantity", GlobalId=ifcopenshell.guid.new(), Name="Qto_%d" % k, MethodOfMeasurement=method, Quantities=[q])
        m.create_entity("IfcRelDefinesByProperties", GlobalId=ifcopenshell.guid.new(), RelatedObjects=[e], RelatingPropertyDefinition=s)
    return [[v["mangd"], v["omojlig"], v["raknas"], v["formen"]] for v in dataspatium.dm_ifc_validate(m).attrs["volumes"]]
right = told((1.0, None))[0][3]
# The app's own measure takes nothing away, and the browser's kernel leaves nothing to take (P-1902).
import ifcopenshell.geom, ifc_model_ops as core
m = ifcopenshell.file.from_string(json.loads(${JSON.stringify(JSON.stringify(file))}))
g = ifcopenshell.geom.create_shape(ifcopenshell.geom.settings(), m.by_id(${COURSE})).geometry
own = [dataspatium.dm_ifc_geometry(m, elements=[m.by_id(${COURSE})])["volym_m3"].tolist(), len(g.faces) // 3 - len(core._kernel_mesh(g, core._solids_along(m))[1])]
print("OWN " + json.dumps(own))
print("SAID " + json.dumps([right, told((${old}, "BaseQuantities"), (right, None), (right * 1.002, None), (right * 1.02, None), (right * 1.02, "MMB"))]))`);
      const said = res.entries.filter((/** @type {any} */ e) => e.kind !== 'input').map((/** @type {any} */ e) => e.text || '').join('\n'); const m = /SAID (.*)/.exec(said); assert.ok(m, said.slice(0, 900)); const [right, rows] = JSON.parse(m[1]);
      assert.ok(Math.abs(right - HAND) < 0.002 * HAND, `${name}: ${right}`); const own = JSON.parse(/OWN (.*)/.exec(said)[1]); assert.ok(own[0].length === 1 && Math.abs(own[0][0] - HAND) < 0.002 * HAND && own[1] === 0, `${name}, the app's own measure: ${JSON.stringify(own)}`);
      assert.deepEqual(rows.map((/** @type {any[]} */ r) => r.slice(0, 3)), [['Qto_0.GrossVolume', name === 'far', true], ['Qto_3.GrossVolume', false, true], ['Qto_4.GrossVolume', false, false]], `${name}: wrong only when no shape of that size has it, and the right ones silent: ${JSON.stringify(rows)}`); got.push(`${name} ${right}`);
    }
    return got.join(', ');
  }, 420000);

  test('core 1.99 with Python: Mät om in Volymer längs linjer, pressed in the app, from the validation to the approved quantity (P-1931)', async (assert) => {
    if (new URLSearchParams(location.search).get('python') !== '1' && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new']); const road = D.require('tests/fixtures/road-fixture'); const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t; const formatted = D.require('ui/i18n').formatNumber;
    const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)); const waitFor = async (/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) => { for (const until = performance.now() + ms; ;) { const got = await fn(); if (got) return got; if (performance.now() > until) throw new Error('timeout waiting for ' + what); await wait(50); } };
    const old = 151306; const file = road.far(road.text(1), 672345.678, 6580123.456).replace('\nENDSEC;\nEND-ISO', `\n#9001=IFCQUANTITYVOLUME('GrossVolume',$,$,${old},$);\n#9002=IFCELEMENTQUANTITY('0YvctVUKr0kugbFTf53O9L',$,'Qto_CourseBaseQuantities',$,$,(#9001));\n#9003=IFCRELDEFINESBYPROPERTIES('1YvctVUKr0kugbFTf53O9L',$,$,$,(#${COURSE}),#9002);\nENDSEC;\nEND-ISO`);
    const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root); let id = ''; let shell = /** @type {any} */ (null);
    const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); const press = (/** @type {any} */ x) => (x.querySelector('button') || x).click(); const error = () => { const e = q('.dm-right [data-changes-error], .dm-right [data-ai-error]'); if (e) throw new Error(String(e.textContent)); };
    try {
      history.replaceState(null, '', location.pathname + location.search); shell = await D.require('app').start(root); id = (await D.require('io/import').run(new File([file], 'vag.ifc'), { format: 'model' }, null, 'Väg att mäta om')).id;
      await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 10000, 'the dataset');
      const check = async () => { shell.store.set({ selectedId: id, openModelTool: { datasetId: id, tool: 'validate' } }); shell.activate('kontrollera'); const engine = await waitFor(() => q('[data-ifc-validator]'), 20000, 'the engine choice'); if (engine.value !== 'ifcopenshell') { engine.value = 'ifcopenshell'; engine.dispatchEvent(new Event('change')); } };
      await check(); const over = await waitFor(() => q('[data-model-volumes-part="over"]'), 240000, 'the volume that is wrong'); assert.ok(over.textContent.includes(formatted(old)) && over.textContent.includes(t('model.volumes.over', { n: 1 })), over.textContent);
      const quantity = async () => { const { engine } = await datasets.ensureOpen(id); const r = await engine.exec(`select varde from _quantities where namn = 'GrossVolume' and id = ${COURSE}`); return r[0] ? r[0].values.map((/** @type {any[]} */ x) => Number(x[0])) : []; }; assert.deepEqual(await quantity(), [old]);
      press(over.querySelector('[data-model-volumes-measure="over"]')); await waitFor(() => root.querySelectorAll('.dm-right [data-ai-changes] li').length === 1, 60000, 'the step in Ändringar'); assert.deepEqual(await quantity(), [old], 'nothing changed before the approval');
      const mode = shell.store.get().mode; press(await waitFor(() => { error(); const x = q('.dm-right [data-ai-preview]'); return x && !x.disabled && x; }, 60000, 'Förhandsvisa')); const yes = await waitFor(() => { error(); const x = q('.dm-right [data-ai-approve]'); return x && x.querySelector('button') && !x.querySelector('button').disabled && x; }, 240000, 'the preview');
      const report = String((q('.dm-right [data-ai-report]') || {}).textContent); press(yes); await waitFor(() => { error(); const ok = /** @type {any} */ (document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="primary"] button')); if (ok) ok.click(); return !q('.dm-right [data-ai-changes] li'); }, 240000, 'the approval');
      const now = await quantity(); assert.ok(now.length === 1 && Math.abs(now[0] - HAND) < 0.002 * HAND, 'the shape\'s own volume: ' + JSON.stringify(now));
      await check(); await waitFor(() => { const x = q('[data-model-result="validate"]'); return x && !q('[data-ifc-tool-progress]') && !q('[data-model-volumes]'); }, 240000, 'the validation without the volume');
      const kept = await waitFor(async () => { const r = (await D.require('data/ifc-validation').results(id)).schema; return r && !r.stale && r; }, 20000, 'the result kept'); return `${mode}; ${report.slice(0, 200)}; ${JSON.stringify(now)}; ${kept.findings} findings`;
    } finally { for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close(); if (id) await datasets.remove(id).catch(() => {}); root.remove(); history.replaceState(null, '', location.pathname + location.search); }
  }, 600000);
})();

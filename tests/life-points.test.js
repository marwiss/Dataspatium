// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Ways through the app over a building's life that were tried one by one (P-2421, P-2485), each from what the person has to what comes out: a question with its day
 * for an answer into a BCF file, a document per room, a walk up a ramp, blocks counted in a drawing, consumption measured and simulated for the same year, a check by
 * distance kept with its name, two layouts in one frame, a drawing of what will stand after a window has gone, and with Python an assembly out of another file, a
 * building copied and the status words of other programs. Made-up data only, and no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets'); const writeTools = D.require('ai/write-tools');
  const G = (n) => '0Liv' + String(n).padStart(18, '0');
  const until = async (fn, label, ms = 30000) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); } };
  const load = (text, name) => D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name);
  const adding = (text, lines) => text.replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => lines.join('\n') + '\nENDSEC;' + gap + 'END-ISO');
  const idsOf = (text, cls) => Array.from(text.matchAll(new RegExp('^#(\\d+)\\s*=\\s*' + cls + '\\(', 'gm')), (m) => Number(m[1]));
  /** The lines that give an element a property. */
  const said = (at, id, set, name, value, one = false) => [one ? `#${at}=IFCPROPERTYSINGLEVALUE('${name}',$,IFCLABEL('${value}'),$);` : `#${at}=IFCPROPERTYENUMERATEDVALUE('${name}',$,(IFCLABEL('${value}')),$);`,
    `#${at + 1}=IFCPROPERTYSET('${G(at + 1)}',$,'${set}',$,(#${at}));`, `#${at + 2}=IFCRELDEFINESBYPROPERTIES('${G(at + 2)}',$,$,$,(#${id}),#${at + 1});`];
  const house = (o) => D.require('tests/house-fixture').house(o); const drawn = () => D.require('tests/fixtures/drawing-house').ifcText({});
  const python = async () => new URLSearchParams(location.search).get('python') === '1' || !!(await (await D.ensure(['engines'], () => D.require('engines/python/catalog'))).cachedRuntime());
  const SKIPPED = 'skipped: Python components not cached (open the page with ?python=1)';

  test('life points: a question keeps its day for an answer and who is to answer in the BCF file', async (assert) => {
    const bcf = D.require('data/bcf-xml'); const panels = await D.ensure(['cde'], () => D.require('ui/bearbeta/model-issues')); const kept = await load(house({}).text, 'Frågehuset');
    const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    try {
      const door = Number((await (await datasets.ensureOpen(kept.id)).engine.exec("select id from data where namn = 'Entre'"))[0].values[0][0]); const basic = D.require('ui/basic');
      const ctx = { ui: { button: basic.button, toast: { show() {} }, dialog: D.require('ui/overlays').dialog }, shell: { log() {} }, services: { files: { download() {}, safeName: (n, e) => `${n}.${e}` } } };
      const panel = panels.create(ctx, kept, { select() {}, marked: () => [door], view: () => ({ position: [10, 10, 10], target: [0, 0, 0], up: [0, 1, 0], fov: 50, aspect: 1.5 }), png: () => PNG, bounds: () => null, pictures: async (list) => list.map(() => PNG) });
      const saving = panel.fileTopics({ title: 'Ska entrén ha automatik?', description: 'Fråga: ...', fields: { topic_type: 'Request', due_date: '2027-02-15', assigned_to: 'arkitekten@example.org' } });
      // Who is to answer leaves as a number unless the person says Behåll, as every name in a BCF file.
      const asked = /** @type {any} */ (await until(() => document.querySelector('dialog[open] [data-review-issue-people]'), 'the review of the file')); assert.equal(asked.value, 'hash'); asked.value = 'keep'; asked.dispatchEvent(new Event('change', { bubbles: true }));
      /** @type {any} */ (asked.closest('dialog').querySelector('dm-button[variant="primary"] button')).click(); const file = await saving; assert.ok(file, panel.state.error);
      const [topic] = (await bcf.read(new Uint8Array(await file.arrayBuffer()))).topics; assert.deepEqual([topic.topic_type, String(topic.due_date).slice(0, 10), topic.assigned_to], ['Request', '2027-02-15', 'arkitekten@example.org']);
    } finally { await datasets.remove(kept.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('life points: the list of rooms gives a document per room', async (assert) => {
    const kept = await load(drawn(), 'Rumshuset'); let list = '';
    try {
      const schedule = await D.ensure(['model'], () => D.require('analysis/schedule')); const ql = await D.ensure(['draw'], () => D.require('analysis/quantity-list')); list = (await ql.create(kept.id, schedule.template('rooms'), 'Rumsförteckning', schedule.TOOL)).id;
      const generate = await D.ensure(['docgen'], () => D.require('docgen/generate')); const doc = await D.require('docgen/documents').get('builtin-grupp'); const zip = D.require('platform/storage/zip');
      const out = await generate.batch(doc, list, { groupColumn: 'namn', format: 'html' }); const files = await zip.readZip(out.blob); const of = (word) => { const name = Object.keys(files).find((n) => n.includes(word)); return name ? new TextDecoder().decode(files[name]) : ''; };
      assert.deepEqual([out.count, out.errors.length], [2, 0], JSON.stringify(out.errors)); assert.ok(of('Kök').includes('Kök') && !of('Kök').includes('Sovrum') && of('Sovrum').includes('Sovrum'), out.files.join());
    } finally { for (const id of [list, kept.id].filter(Boolean)) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 90000);

  test('life points: a walk between the storeys goes up a ramp as up a stair', async (assert) => {
    await D.ensure(['draw']); const ways = D.require('analysis/ways'); const plain = house({ rail: false }).text; const kept = [];
    const ramp = plain.replace(/=IFCSTAIRFLIGHT\((.*),\$,1,1,\$,\$,\.STRAIGHT\.\);/g, '=IFCRAMPFLIGHT($1,$,.STRAIGHT.);').replace(/=IFCSTAIR\((.*)\.STRAIGHT_RUN_STAIR\.\);/, '=IFCRAMP($1.STRAIGHT_RUN_RAMP.);'); assert.ok(idsOf(ramp, 'IFCRAMPFLIGHT').length === 16 && idsOf(ramp, 'IFCRAMP').length === 1);
    const lift = house({ rail: false, stair: false, furniture: [['Hiss', 0, [1, 1, 0], [3, 2, 5.6], 'ELEVATOR', 'IFCTRANSPORTELEMENT']] }).text; const a = { at: [1.5, 0.5], z: 0 }; const b = { at: [7, 4], z: 3 };
    try {
      const go = async (text, name) => { const m = await load(text, name); kept.push(m.id); return ways.between(m.id, a, b); }; const stair = await go(plain, 'Trappa'); const up = await go(ramp, 'Ramp'); const by = await go(lift, 'Hiss');
      assert.deepEqual([up.why, up.level, up.legs.length, Math.abs(up.length - stair.length) < 0.05], ['', 3, 2, true], JSON.stringify([up.why, up.length, stair.length])); return `by the lift: ${by.why || by.length}`;
    } finally { ways.forget(); for (const id of kept) await datasets.remove(id).catch(() => {}); }
  }, 180000);

  test('life points: the blocks of a drawing are counted by grouping its table', async (assert) => {
    const kept = []; const block = (name) => [0, 'BLOCK', 8, '0', 2, name, 70, 0, 10, 0, 20, 0, 0, 'LINE', 8, '0', 10, 0, 20, 0, 11, 1, 21, 0, 0, 'ENDBLK', 8, '0']; const put = (name, x) => [0, 'INSERT', 8, 'El', 2, name, 10, x, 20, 0];
    const text = [0, 'SECTION', 2, 'BLOCKS', ...block('Uttag'), ...block('Armatur'), 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', ...put('Uttag', 1), ...put('Armatur', 2), ...put('Uttag', 3), ...put('Uttag', 4), 0, 'LINE', 8, 'El', 10, 0, 20, 0, 11, 9, 21, 0, 0, 'ENDSEC', 0, 'EOF'].join('\n') + '\n';
    try {
      const m = await D.require('io/import').run(new File([text], 'el.dxf'), { format: 'model' }, null, 'Elritning'); kept.push(m.id); const derive = await D.ensure(['bearbeta'], () => D.require('data/derive'));
      const out = await derive.aggregate(m.id, { groupBy: ['typ', 'text'], aggregations: [{ fn: 'count', as: 'antal' }], name: 'Block' }); kept.push(out.id); const rows = (await datasets.allRows(out.id)).filter((r) => r[0] === 'INSERT'); assert.deepEqual(rows.map((r) => [r[1], Number(r[2])]), [['Armatur', 1], ['Uttag', 3]]);
    } finally { for (const id of kept) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('life points: what was simulated never takes the place of what was measured the same year, and each says which it is', async (assert) => {
    await D.ensure(['ai', 'analysera']); const c = D.require('data/consumption'); const words = D.require('analysis/logbook-consumption'); const on = { id: G(50), guid: G(50), name: 'Huset' }; const v = { kind: 'Heat', unit: 'kWh', rows: '2025 9000', source: 'Energiberäkningen', link: '' };
    const series = (origin, kind = 'Heat') => ({ kind, unit: 'kWh', origin, finer: false, values: [{ year: 2025, value: 11000 }], months: [] }); const history = (n, name, ...list) => ({ id: n, guid: G(n), name, on: [{ id: 50, guid: G(50), cls: 'IFCBUILDING', name: 'Huset' }], series: list, sources: [{ name: 'Fjärrvärmebolaget', identification: '', location: '' }] });
    const step = (list, more) => c.steps({ old: false }, /** @type {any} */ (list), on, Object.assign({}, v, more))[0].args; const measured = history(1, 'Mätt', series('MEASURED'));
    const beside = step([measured], { origin: 'SIMULATED' }); assert.ok(beside.name !== 'Mätt' && beside.name.includes(t('logbook.consumption.origin.SIMULATED').toLowerCase()) && beside.ids[0] === G(50) && beside.source.name === 'Energiberäkningen', JSON.stringify(beside));
    assert.deepEqual([step([measured], { origin: 'MEASURED' }).name, step([measured], { origin: '' }).name, step([history(1, 'Osagd', series(''))], { origin: 'SIMULATED' }).name], ['Mätt', 'Mätt', 'Osagd'], 'the same origin, or one not said, goes on in the series there is');
    const both = [measured, history(2, 'Beräknad', series('SIMULATED', 'Electricity'))]; assert.deepEqual([step(both, { origin: 'SIMULATED' }).name, step(both, { origin: 'SIMULATED', kind: 'Electricity' }).name], ['Beräknad', 'Beräknad'], 'a history of what was simulated takes the next kind too');
    await assert.throws(() => step([measured], { origin: 'SIMULATED', source: '' }), /./); const rows = words.rowsOf([measured, history(2, 'Beräknad', series('SIMULATED'))]); const text = words.text({ rows, months: [], finer: [] })[0].rows.map((r) => r[1]);
    assert.deepEqual(text, ['MEASURED', 'SIMULATED'].map((o) => `${t('logbook.consumption.kind.Heat')}, ${t('logbook.consumption.origin.' + o).toLowerCase()}`)); return 'ok';
  });

  test('life points: a check by a clear distance is kept with its name, and chosen again it finds the same', async (assert) => {
    const text = house({ furniture: [['Skåp', 0, [4.25, 1, 0], [4.8, 2, 2], 'SHELF']] }).text; const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.append(root); let kept = null;
    const q = (sel) => /** @type {any} */ (root.querySelector(sel)); const set = (sel, v) => { q(sel).value = v; q(sel).dispatchEvent(new Event('change')); }; const press = (x) => (x.querySelector('button') || x).click();
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); kept = await load(text, 'Avståndshuset'); await until(() => shell.store.get().datasets.some((d) => d.id === kept.id), 'the dataset');
      shell.store.set({ selectedId: kept.id, openModelTool: { datasetId: kept.id, tool: 'clash' } }); shell.activate('kontrollera'); await until(() => q('[data-clash-mode]') && q('[data-clash-b]'), 'the tool');
      set('[data-clash-mode]', 'clearance'); await until(() => q('[data-clash-mode]').value === 'clearance' && q('dm-input[type="number"]'), 'Fritt avstånd'); const amount = () => Array.from(root.querySelectorAll('dm-input')).map((x) => /** @type {any} */ (x)).find((x) => x.label === t('clash.clearance') || x.getAttribute('label') === t('clash.clearance'));
      await until(amount, 'the distance'); amount().value = '100'; amount().dispatchEvent(new Event('change')); set('[data-clash-a]', 'IfcFurniture'); await until(() => q('[data-clash-a]').value === 'IfcFurniture', 'A'); set('[data-clash-b]', 'IfcWall'); await until(() => q('[data-clash-b]').value === 'IfcWall', 'B');
      press(q('[data-clash-test-save]')); const name = /** @type {any} */ (await until(() => document.querySelector('dialog[open] dm-input'), 'the name')); name.value = 'Skåp 100 mm från vägg'; press(name.closest('dialog').querySelector('dm-button[variant="primary"]')); await until(() => q('[data-clash-test]') && q('[data-clash-test]').value === 'Skåp 100 mm från vägg', 'the check kept');
      set('[data-clash-mode]', 'intersection'); await until(() => q('[data-clash-mode]').value === 'intersection', 'another kind'); set('[data-clash-test]', ''); await new Promise((r) => setTimeout(r, 300)); set('[data-clash-test]', 'Skåp 100 mm från vägg');
      await until(() => q('[data-clash-mode]').value === 'clearance' && amount() && String(amount().value) === '100' && q('[data-clash-a]').value === 'IfcFurniture', 'the check chosen again'); press(q('[data-clash-run]')); const result = await until(() => q('[data-clash-result]'), 'the result', 60000);
      assert.ok(/^1 /.test(result.textContent.trim()), 'the shelf 50 mm from the wall, and only that: ' + result.textContent.slice(0, 600));
    } finally { for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close(); root.remove(); if (kept) await datasets.remove(kept.id).catch(() => {}); }
    return 'ok';
  }, 150000);

  test('life points: two layouts in the same frame are compared, and the frame is never hidden', async (assert) => {
    const text = house({ furniture: [['Ny vägg A', 0, [2, 2.4, 0], [4, 2.5, 2.6], 'PARTITIONING', 'IFCWALL'], ['Ny vägg B', 0, [5, 0, 0], [5.1, 5, 2.6], 'PARTITIONING', 'IFCWALL'], ['Ny vägg C', 0, [6.5, 0, 0], [6.6, 5, 2.6], 'PARTITIONING', 'IFCWALL']] }); const kept = await load(text.text, 'Planlösningar');
    try {
      const designs = await D.ensure(['bearbeta'], () => D.require('data/design-options')); const guids = (...names) => designs.guidsOf(kept.id, names.map((n) => text.ids[n])); const a = await guids('Ny vägg A', 'Dorr 1'); const b = await guids('Ny vägg B', 'Ny vägg C', 'Dorr 1');
      const [q] = await designs.write(kept.id, [{ name: 'Planlösning', shown: 'Två rum', alternatives: [{ name: 'Två rum', guids: a }, { name: 'Tre rum', guids: b }] }]); const hidden = designs.hiddenOf([q]); assert.deepEqual(hidden.sort(), (await guids('Ny vägg B', 'Ny vägg C')).sort(), 'a door both have stands, and so does the frame');
      const rows = designs.compare(q.alternatives, await designs.elementsOf(kept.id, a.concat(b)), []); const n = (type) => rows.filter((r) => r.type === type).map((r) => r.values.map((v) => v.count))[0]; assert.deepEqual([n('IfcWall'), n('IfcDoor')], [[1, 2], [1, 1]], JSON.stringify(rows));
    } finally { await datasets.remove(kept.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('life points: the drawing of what will stand has neither what is demolished nor what is temporary (P-2485)', async (assert) => {
    const text = drawn(); const [pane] = idsOf(text, 'IFCWINDOW'); const parting = idsOf(text, 'IFCWALL')[4]; const kept = await load(adding(text, [...said(90001, pane, 'Pset_WindowCommon', 'Status', 'DEMOLISH'), ...said(90011, parting, 'Pset_WallCommon', 'Status', 'TEMPORARY')]), 'Skedeshuset');
    try {
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const plan = (phase) => ({ kind: 'plan', storey: 'Plan 1', cut: 1.2, phase }); const [all, before, after] = (await sheets.sheetsOf(await datasets.get(kept.id), { drawings: [plan(''), plan('demolition'), plan('new')] })).sheets.map((x) => x.facts);
      assert.deepEqual([before.cut, after.cut], [all.cut - 1, all.cut - 2], 'the temporary wall in neither, the window only before: ' + JSON.stringify([all, before, after]).slice(0, 600));
    } finally { await datasets.remove(kept.id).catch(() => {}); }
    return 'ok';
  }, 90000);

  test('life points: an assembly comes whole out of another file, twice, and a building is copied with it (needs Python)', async (assert) => {
    if (!(await python())) return SKIPPED;
    const made = house({ furniture: [['Tvättställ', 0, [0.5, 3, 0], [1, 3.5, 0.9], 'USERDEFINED'], ['Spegelskåp', 0, [0.5, 3.4, 1.2], [1, 3.5, 1.9], 'SHELF']] }); const parts = [made.ids['Tvättställ'], made.ids['Spegelskåp']];
    // The two are parts of the assembly, and no longer in the storey by themselves.
    const loose = made.text.replace(/(IFCRELCONTAINEDINSPATIALSTRUCTURE\([^(]*\()([^)]*)\)/g, (_m, head, list) => head + list.split(',').filter((x) => !parts.includes(Number(x.slice(1)))).join(',') + ')'); const storey = idsOf(loose, 'IFCBUILDINGSTOREY')[0];
    const source = await load(adding(loose, [`#90004=IFCCARTESIANPOINT((0.,0.,0.));`, `#90005=IFCAXIS2PLACEMENT3D(#90004,$,$);`, `#90006=IFCLOCALPLACEMENT($,#90005);`, `#90001=IFCELEMENTASSEMBLY('${G(1)}',$,'Badrumsenhet',$,$,#90006,$,$,.FACTORY.,.NOTDEFINED.);`, `#90002=IFCRELAGGREGATES('${G(2)}',$,$,$,#90001,(${parts.map((x) => '#' + x).join(',')}));`, `#90003=IFCRELCONTAINEDINSPATIALSTRUCTURE('${G(3)}',$,$,$,(#90001),#${storey});`]), 'Biblioteket');
    const target = await load(house({}).text, 'Målhuset');
    try {
      await D.require('data/python-bridge').bridge.start(); const cs = writeTools.create(target.id); const call = (tool, args) => { const out = writeTools.call(cs, tool, args); assert.ok(out.ok, tool + ': ' + JSON.stringify(out)); };
      for (const at of [[1, 1], [5, 1]]) call('append_element', { library: source.id, element: G(1), storey: 'Plan 1', at, z: null, rotation: null, name: null }); call('copy_building', { id: 'Hus', name: 'Hus 2', at: [40, 0], elevation: null, rotation: 90, mirror: null });
      const res = await D.require('data/ifc-ops').previewChangeset(target.id, writeTools.toWheel(cs)); // The house's own steps carry the counts that IFC4 no longer uses, and so does their copy.
      assert.deepEqual((res.report.findings || []).filter((f) => f.level === 'error' && !(f.rule === 'IFC102' && f.ifc_class === 'IfcStairFlight')), []); const text = new TextDecoder().decode(res.bytes); const n = (cls) => idsOf(text, cls).length;
      assert.deepEqual([n('IFCELEMENTASSEMBLY'), n('IFCFURNITURE'), n('IFCBUILDING'), n('IFCBUILDINGSTOREY'), n('IFCSPACE')], [4, 8, 2, 4, 8], 'two units of two parts, and the building with them and its rooms again');
    } finally { for (const id of [source.id, target.id]) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 600000);

  test('life points: the status words of Archicad and in Swedish get their place in IFC (needs Python)', async (assert) => {
    if (!(await python())) return SKIPPED;
    const text = drawn(); const walls = idsOf(text, 'IFCWALL'); const rows = [['AC_Pset_RenovationAndPhasing', 'Renovation Status', 'To be Demolished'], ['AC_Pset_RenovationAndPhasing', 'Renovation Status', 'Existing'], ['Egna', 'Status', 'Ska rivas'], ['Egna', 'Status', 'Vet ej'], ['Phasing', 'Phase Created', 'New Construction']];
    const kept = await load(adding(text, rows.flatMap(([set, name, value], i) => said(90001 + i * 10, walls[i], set, name, value, true))), 'Statusord');
    try {
      await D.require('data/python-bridge').bridge.start(); const r = await D.require('data/ifc-ops').nativeReportOf(kept.id); assert.deepEqual([r.status.count, r.status.unplaced, r.status.examples.map((x) => x.native).sort()], [3, 1, ['DEMOLISH', 'DEMOLISH', 'EXISTING'].map((x) => 'Pset_WallCommon.Status = ' + x)], JSON.stringify(r.status));
    } finally { await datasets.remove(kept.id).catch(() => {}); }
    return 'ok';
  }, 600000);
})();

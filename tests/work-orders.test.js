// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Whole pieces of work done by the commands alone, as an AI over the bridge does them (P-2920's queue): it knows only what list_operations,
 * describe_operation and the descriptions say, takes each name and id from an earlier answer, and every change waits for the person's yes.
 * What such a run was stopped by, or had to guess, was mended in the commands; these hold them to it. Made-up data; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); commands.setStrict(true); const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t;
  /** @type {string[]} */ const charts = []; /** @type {string[]} */ const papers = []; /** @type {string[]} */ const asked = []; /** @type {Set<string>} */ let before = new Set();
  /** The AI's own way in: a yes for every change, and the answer or the error as it reads them. @param {string} name @param {any} [args] */
  const ai = (name, args = {}) => commands.run(name, args, { ai: true, approve: async (/** @type {any} */ cmd) => { asked.push(cmd.name); return true; } });
  /** The answer of a command that must go. @param {string} name @param {any} [args] */
  const ok = async (name, args = {}) => { const r = await ai(name, args); if (!r.ok) throw new Error(`${name}: ${r.error}`); return r.result; };
  const base64 = (/** @type {ArrayBuffer} */ bytes) => { let s = ''; const u = new Uint8Array(bytes); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };

  test('work-orders: an old plan becomes a digital one: the sheet in its place, the boundary, the uses and a provision, the facts, the check and the files', async (assert) => {
    before = new Set((await datasets.list()).map((/** @type {any} */ d) => d.id)); asked.length = 0;
    const drawn = D.require('tests/fixtures/plan-sheet'); const P = 'Uppdrag stadsplan';
    const sheet = (await ok('import_file', { name: 'uppdrag-1965.png', content_base64: base64(await (await drawn.file()).arrayBuffer()) })).datasets[0];
    const plan = await ok('create_dataset', { kind: 'detailed_plan', name: P, values: { municipality_code: '1880', crs: 'EPSG:3006', designation: 'S-1965-01', purpose: 'Bostäder' } });
    // The sheet in its place by the four corners of the area.
    const corners = [[0, 0], [200, 0], [200, 150], [0, 150]].map(([e, n]) => { const p = drawn.at(e, n); return { x: p[0] / drawn.WIDTH, y: p[1] / drawn.HEIGHT, easting: drawn.E + e, northing: drawn.N + n }; });
    const placed = await ok('create_placed_scan', { plan: plan.id, sheet: sheet.id, points: corners, scale: 1000 });
    assert.ok(placed.placed && placed.mean_error < 0.01 && placed.scale === null && placed.uncertain.includes(t('commands.scan.nodpi')), JSON.stringify(placed));
    const seen = await ok('render_map', { dataset: placed.raster }); assert.ok(seen.bounds[0] < drawn.E && seen.bounds[2] > drawn.E + 200 && seen.crs === 'EPSG:3006', JSON.stringify(seen));
    const found = await ok('find_scan_areas', { plan: plan.id }); assert.ok(found.count >= 3 && found.next, 'what is found waits for the person');
    // Without a boundary there is nothing to deliver, and the error says which command draws one.
    const early = await ai('export_dataset', { dataset: plan.id, format: 'plan-detaljplan' }); assert.ok(!early.ok && early.error.includes('add_provision') && early.error.includes('planomrade'), early.error);
    const how = await ok('describe_operation', { operation: 'plan.add_provision' }); assert.deepEqual(how.parameters.required, ['kind'], 'what has to be there is said');
    const search = async (/** @type {string} */ text, /** @type {string} */ kind, /** @type {any} */ form) => (await ok('query_plan', { dataset: plan.id, tool: 'search_catalogue', arguments: { text, kind, form } })).provisions;
    const homes = (await search('Bostäder', 'anvandning', 'Kvartersmark')).find((/** @type {any} */ p) => p.provision === 'Bostäder'); const street = (await search('Gata', 'anvandning', 'Allmän plats')).find((/** @type {any} */ p) => p.provision === 'Gata');
    const storeys = (await search('Högsta antal våningar', 'egenskap', 'Kvartersmark'))[0]; assert.deepEqual([homes.designation, street.designation, storeys.variables], ['B', 'GATA', ['antal', 'orsak']]);
    const area = (/** @type {number} */ w, /** @type {number} */ s, /** @type {number} */ e, /** @type {number} */ n) => 'POLYGON((' + [[w, s], [e, s], [e, n], [w, n], [w, s]].map(([x, y]) => `${drawn.E + x} ${drawn.N + y}`).join(', ') + '))';
    const half = [{ tool: 'add_provision', kind: 'egenskap', catalogue_id: storeys.catalogue_id, geometry_wkt: area(0, 0, 120, 150) }];
    const warned = await ok('check_plan_changes', { dataset: plan.id, steps: half }); assert.ok(/antal, orsak.*\{name, value\}/.test(warned.steps[0].made.warning), JSON.stringify(warned.steps[0]));
    const steps = [{ tool: 'add_provision', kind: 'planomrade', geometry_wkt: area(0, 0, 200, 150) }, { tool: 'add_provision', kind: 'anvandning', catalogue_id: homes.catalogue_id, geometry_wkt: area(0, 0, 120, 150) },
      { tool: 'add_provision', kind: 'anvandning', catalogue_id: street.catalogue_id, geometry_wkt: area(120, 0, 200, 150) }, Object.assign({ values: [{ name: 'antal', value: '2' }, { name: 'orsak', value: 'eftersom planen anger våningar' }] }, half[0]),
      { tool: 'set_plan_facts', facts: [{ fact: 'plan_type', value: 'stadsplan' }, { fact: 'adoption_date', value: '1965-03-01' }, { fact: 'legal_force_date', value: '1965-06-10' }, { fact: 'status', value: 'laga kraft' }, { fact: 'status_date', value: '1965-06-10' }] }];
    const tried = await ok('check_plan_changes', { dataset: plan.id, steps }); assert.deepEqual([tried.wrong, tried.preview.errors, tried.preview.plan_area_ha, tried.preview.use_area_ha, tried.steps[3].made.designation, tried.steps[3].made.uses.length], [0, [], 3, 3, 'II', 1], JSON.stringify(tried));
    assert.equal((await ok('query_plan', { dataset: plan.id, tool: 'list_provisions', arguments: null })).count, 0, 'a trial changes nothing');
    assert.ok((await ok('change_plan', { dataset: plan.id, steps, note: 'Digitaliserad ur kartan från 1965' })).done);
    const list = await ok('query_plan', { dataset: plan.id, tool: 'list_provisions', arguments: null }); assert.deepEqual(list.areas.map((/** @type {any} */ x) => x.designation), ['S-1965-01', 'B', 'GATA', 'II']);
    const check = await ok('run_check', { dataset: plan.id, check: 'check.plan' }); const codes = new Set(check.rows.map((/** @type {any[]} */ r) => r[0])); assert.ok(!codes.has('plan.noboundary') && codes.has('plan.outside.unasked') && codes.has('plan.review.left'), Array.from(codes).join(', '));
    const over = await ok('render_map', { dataset: plan.id, background: placed.raster }); assert.ok(over.file, 'the plan over its sheet');
    assert.equal((await ok('create_version', { dataset: plan.id, label: 'Digitaliserad' })).version.label, 'Digitaliserad');
    const files = []; for (const format of ['plan-detaljplan', 'plan-sheet']) files.push(...(await ok('export_dataset', { dataset: plan.id, format })).files); const kept = (await ok('list_files')).files.map((/** @type {any} */ f) => f.name);
    assert.ok(files.length === 2 && files.every((f) => kept.includes(f)), files.join(', '));
    assert.ok(['create_dataset', 'create_placed_scan', 'change_plan', 'create_version'].every((x) => asked.includes(x)), 'each change waited for a yes: ' + asked.join(', ')); return files.join(', ');
  }, 200000);

  test('work-orders: a model is checked, what is found becomes issues that point at the elements, and they go out as BCF once the person has reviewed them', async (assert) => {
    asked.length = 0;
    const house = (await ok('import_file', { name: 'uppdrag-hus.ifc', text: D.require('tests/fixtures/service-house').text().text })).datasets[0].id;
    const able = (await ok('list_checks', { dataset: house })).checks.map((/** @type {any} */ c) => c.address); assert.ok(['check.health', 'check.design', 'check.rooms'].every((x) => able.includes(x)), able.join(', '));
    // Each row says which element it is, also beyond the examples, and each finding why it matters and what mends it.
    const health = await ok('run_check', { dataset: house, check: 'check.health', limit: 200 }); const col = (/** @type {any} */ r, /** @type {string} */ k) => r.columns.indexOf(k); const typeless = health.rows.filter((/** @type {any[]} */ r) => r[0] === 'H07');
    assert.ok(typeless.length > 20 && typeless.every((/** @type {any[]} */ r) => r[col(health, 'class')] && r[col(health, 'guid')]), JSON.stringify(typeless.filter((/** @type {any[]} */ r) => !r[col(health, 'guid')]).slice(0, 3)));
    const place = health.checks.find((/** @type {any} */ c) => c.id === 'H02'); assert.ok(place.why.length > 20 && place.fix.length > 20 && !health.checks.some((/** @type {any} */ c) => c.status === 'pass' && c.why), JSON.stringify(place));
    const design = await ok('run_check', { dataset: house, check: 'check.design' }); const shut = design.rows.find((/** @type {any[]} */ r) => r[0] === 'D01'); assert.ok(shut && shut[col(design, 'guid')], JSON.stringify(design.rows)); assert.ok(design.untried.length, 'what was not tried is told');
    const clash = await ok('find_clashes', { a: { dataset: house, types: ['IfcPipeSegment'], where: { system: 'VS1' } }, b: { dataset: house, types: ['IfcSlab'] }, mode: 'intersection', group_by: 'element' }); assert.deepEqual([clash.count, clash.group_count, clash.groups[0].element.name], [1, 1, 'Stam'], JSON.stringify(clash));
    const first = await ok('create_issue', { title: 'Stammen går genom taket utan hål', description: `${clash.clashes[0].depth.toFixed(2)} m djup`, type: 'Clash', priority: 'High', model: house, elements: [clash.clashes[0].a.guid, clash.clashes[0].b.guid] });
    const D01 = design.checks.find((/** @type {any} */ c) => c.id === 'D01'); const second = await ok('create_issue', { dataset: first.dataset.id, title: `${D01.title}: ${shut[col(design, 'name')]}`, description: D01.why || null, model: house, elements: [shut[col(design, 'guid')]] });
    assert.deepEqual([second.dataset.id, second.dataset.issues, second.issue.elements], [first.dataset.id, 2, [shut[col(design, 'guid')]]]);
    await ok('change_issue', { dataset: first.dataset.id, issue: first.issue.guid, assigned_to: 'VVS-projektören', comment: 'Rita ett hål i taket' });
    const seen = await ok('render_view', { dataset: house, ids: first.issue.elements }); assert.equal(seen.marked, 2, JSON.stringify(seen));
    // The file has people in it, so it waits for the person's review; the AI's own yes is not enough.
    const overlays = D.require('ui/overlays'); const open = overlays.dialog.open; let reviews = 0; /** @type {any} */ let out = null; let no = null;
    try { overlays.dialog.open = async () => { reviews++; return false; }; no = await ai('export_dataset', { dataset: first.dataset.id, format: 'bcf' }); overlays.dialog.open = async () => { reviews++; return true; }; out = await ok('export_dataset', { dataset: first.dataset.id, format: 'bcf' }); } finally { overlays.dialog.open = open; }
    assert.ok(!no.ok && no.error && reviews === 2, 'the review came both times'); assert.ok(out.files.length === 1 && /\.bcf/i.test(out.files[0]), JSON.stringify(out));
    const back = (await ok('import_file', { name: out.files[0], content_base64: base64(await commands.take(out.files[0]).blob.arrayBuffer()) })).datasets[0].id; const issues = (await ok('list_issues', { dataset: back })).issues;
    assert.deepEqual(issues.map((/** @type {any} */ i) => [i.title, i.elements.length]).sort(), [[first.issue.title, 2], [second.issue.title, 1]].sort(), JSON.stringify(issues)); return `${health.total} + ${design.total} findings, ${clash.count} clash, ${issues.length} issues`;
  }, 200000);

  test('work-orders: two alternatives are held against each other by quantities, climate and cost, with a chart and a report', async (assert) => {
    asked.length = 0; const idb = D.require('platform/storage/idb'); const small = D.require('tests/fixtures/small-ifc'); const DB = 'klimat:databas'; const had = await idb.getSetting(DB, null);
    /** Four outer walls and a slab, with a cost schedule that covers the walls. */
    const house = (/** @type {string} */ name, /** @type {string} */ material, /** @type {number} */ thick, /** @type {number} */ price) => {
      const s = small.start({ name: name + '.ifc' }); const walls = [0, 1, 2, 3].map((i) => s.add(`IFCWALL('${s.G()}',$,'Yttervägg ${i + 1}',$,$,#${s.place(i * 10)},#${s.box(8, thick, 3)},$,.SOLIDWALL.)`)); s.quantities(walls, 'Qto_WallBaseQuantities', { NetVolume: ['VOLUME', 24 * thick], NetSideArea: ['AREA', 24] });
      const slab = s.add(`IFCSLAB('${s.G()}',$,'Platta',$,$,#${s.place(50)},#${s.box(8, 8, 0.2)},$,.BASESLAB.)`); s.quantities([slab], 'Qto_SlabBaseQuantities', { NetVolume: ['VOLUME', 12.8], NetArea: ['AREA', 64] }); s.properties(walls, 'Pset_WallCommon', { IsExternal: 'IFCBOOLEAN(.T.)' }); s.contain(s.storeys[0], walls.concat(slab));
      for (const [ids, m] of /** @type {Array<[number[], string]>} */ ([[walls, material], [[slab], 'Betong']])) s.add(`IFCRELASSOCIATESMATERIAL('${s.G()}',$,$,$,(${ids.map((x) => '#' + x)}),#${s.add(`IFCMATERIAL('${m}',$,$)`)})`);
      const plan = s.add(`IFCCOSTSCHEDULE('${s.G()}',$,'Kalkyl',$,$,$,.ESTIMATE.,$,$,$)`); const item = s.add(`IFCCOSTITEM('${s.G()}',$,'Ytterväggar',$,$,'1',$,(#${s.add(`IFCCOSTVALUE($,$,IFCMONETARYMEASURE(${price}.),$,$,$,$,$,$,$)`)}),(#${s.add("IFCQUANTITYAREA('NetSideArea',$,$,96.,$)")}))`);
      s.add(`IFCRELASSIGNSTOCONTROL('${s.G()}',$,$,$,(#${item}),$,#${plan})`); s.add(`IFCRELASSIGNSTOCONTROL('${s.G()}',$,$,$,(${walls.map((x) => '#' + x)}),$,#${item})`); return s.text();
    };
    const resource = (/** @type {string} */ id, /** @type {string} */ name, /** @type {any} */ density, /** @type {number} */ a, unit = 'kg') => ({ id, name, nameEn: name, synonyms: '', unit, density, areal: null, waste: 1, category: 'Prov', group: '6', a1a3: { typical: a, conservative: a }, a4: 0, a5: 0, transport: [] });
    try {
      await idb.deleteSetting(DB);
      const A = (await ok('import_file', { name: 'Alternativ A.ifc', text: house('A', 'Betong', 0.2, 2000) })).datasets[0]; const B = (await ok('import_file', { name: 'Alternativ B.ifc', text: house('B', 'Stomme 17', 0.3, 1500) })).datasets[0]; const both = [A, B];
      const wrong = await ai('list_quantities', { dataset: A.id, category: 'väggar' }); assert.ok(!wrong.ok && wrong.error.includes('byggdel'), 'the categories there are: ' + wrong.error);
      const diff = await ok('list_quantities', { dataset: B.id, groups: ['material'], category: 'byggdel', against: A.id }); assert.deepEqual(diff.differences, { added: 1, gone: 0, changed: 1 });
      // Without the database the person is told what to do; with it, what lacks a figure is chosen among its resources.
      const none = await ai('compute_climate', { dataset: A.id }); assert.ok(!none.ok && none.error.includes(t('model.tool.climate')), none.error);
      await idb.setSetting(DB, { version: '0.1', published: '2026-01-01', fetchedAt: '2026-12-01T00:00:00Z', energy: [], resources: [resource('1', 'Betong, prov', 2400, 0.1), resource('2', 'Konstruktionsvirke, prov', 500, 0.05), resource('3', 'Dörr, prov', null, 9, 'st')] });
      assert.deepEqual((await ok('compute_climate', { dataset: B.id })).lacking.map((/** @type {any} */ x) => [x.material, x.reason]), [['Stomme 17', 'no_resource']]);
      const wood = (await ok('list_climate_materials', { dataset: B.id, lacking: true, text: 'virke' })).resources[0]; const door = await ai('change_climate_data', { dataset: B.id, resources: { 'Stomme 17': '3' } }); assert.ok(!door.ok && / st /.test(door.error) && door.error.includes('volume'), door.error);
      await ok('change_climate_data', { dataset: B.id, resources: { 'Stomme 17': wood.id } });
      const climate = []; const costs = []; for (const d of both) { climate.push(await ok('compute_climate', { dataset: d.id })); costs.push(await ok('list_costs', { dataset: d.id })); }
      assert.deepEqual([climate.map((c) => c.complete), climate.map((c) => Math.round(c.total_kg))], [[true, true], [7680, 3792]], JSON.stringify(climate.map((c) => c.total_kg)));
      assert.deepEqual(costs.map((c) => [c.schedules[0].total, c.items[0].price, c.items[0].quantity, c.items[0].elements, c.elements.without_item]), [[192000, 2000, 96, 4, [{ ifc_class: 'IfcSlab', type_name: null, elements: 1 }]], [144000, 1500, 96, 4, [{ ifc_class: 'IfcSlab', type_name: null, elements: 1 }]]], JSON.stringify(costs[0]));
      const missing = await ai('list_costs', { dataset: A.id, schedule: 'Budget' }); assert.ok(!missing.ok && missing.error.includes('Kalkyl'), missing.error);
      // The take-offs in one table know which alternative each row is of.
      const lists = []; for (const [i, d] of both.entries()) lists.push((await ok('create_quantity_list', { dataset: d.id, groups: ['material'], category: 'byggdel', name: 'AB'[i] + ' mängder' })).id);
      const all = await ok('create_combined_table', { datasets: lists, name: 'Mängder A och B', source_column: 'alternativ' }); assert.deepEqual((await ok('read_rows', { dataset: all.id, columns: ['alternativ', 'material', 'volym_m3'] })).rows.map((/** @type {any[]} */ r) => [r[0], r[1], Math.round(r[2] * 10) / 10]), [['A mängder', 'Betong', 32], ['B mängder', 'Betong', 12.8], ['B mängder', 'Stomme 17', 28.8]]);
      const sums = (await ok('import_file', { name: 'jamforelse.csv', text: 'alternativ,klimat_kg,kostnad\n' + both.map((d, i) => `${d.name},${climate[i].total_kg},${costs[i].schedules[0].total}`).join('\n') + '\n' })).datasets[0].id;
      const bad = await ai('create_chart', { dataset: sums, name: 'Klimat', type: 'bar', x: 'alternativet', y: 'klimat_kg' }); assert.ok(!bad.ok && bad.error.includes('alternativ, klimat_kg, kostnad'), bad.error);
      const chart = await ok('create_chart', { dataset: sums, name: 'Klimat per alternativ', type: 'bar', x: 'alternativ', y: 'klimat_kg' }); charts.push(chart.id); const twin = await ok('create_chart', { dataset: sums, name: 'Klimat per alternativ', type: 'bar', x: 'alternativ', y: 'kostnad' }); charts.push(twin.id); assert.equal(twin.name, 'Klimat per alternativ (2)', 'two charts are never asked for by one name');
      const picture = await ok('render_chart', { chart: chart.name, format: 'png' }); assert.ok(picture.files.length === 1, JSON.stringify(Object.keys(picture)));
      // A template that cannot be read is refused when it is written; one with tags that say nothing is made, and the places are told.
      const open = await ai('create_document', { name: 'Fel', body: '# x\n\n{{#rader}}{{alternativ}}' }); assert.ok(!open.ok && open.error.includes('rader'), open.error);
      const loose = await ok('create_document', { name: 'Fel', body: '# x\n\n{{tabell}}\n\n{{diagram:Klimat}}\n\n{{#tabell}}kolumner: alternativ, pris{{/tabell}}' }); papers.push(loose.id); const told = await ok('generate_document', { document: loose.id, dataset: sums, format: 'md' }); const said = told.problems.join(' '); assert.ok(['{{tabell}}', '{{diagram:Klimat}}', 'pris'].every((x) => said.includes(x)), said);
      const report = await ok('create_document', { name: 'Två alternativ', body: `# Två alternativ\n\n{{antal_rader}} alternativ, ur {{datamangd}}. ${climate[0].source.text}\n\n{{#tabell}}{{/tabell}}\n\n{{diagram "${chart.name}" | bredd: 500}}\n\n{{diagram "${twin.name}" | bredd: 500}}\n\n{{#rader}}\n- {{alternativ}}: {{klimat_kg}} kg\n{{/rader}}\n\nPlattan ingår inte i kostnaden.` }); papers.push(report.id);
      const files = []; for (const format of ['docx', 'pdf', 'html']) { const out = await ok('generate_document', { document: report.name, dataset: sums, format }); assert.ok(!out.problems, JSON.stringify(out.problems)); files.push(...out.files); }
      const page = await commands.take(files[2]).blob.text(); assert.ok((page.match(/<img /g) || []).length === 2 && page.includes('Alternativ B') && !page.includes('{{'), page.slice(0, 600));
      assert.ok(['create_dataset', 'import_file', 'change_climate_data', 'create_chart', 'create_document'].filter((x) => x !== 'create_dataset').every((x) => asked.includes(x)), 'each change waited for a yes: ' + asked.join(', ')); return files.join(', ');
    } finally { if (had) await idb.setSetting(DB, had); else await idb.deleteSetting(DB); for (const id of charts.splice(0)) await D.require('viz/charts').remove(id); for (const id of papers.splice(0)) await D.require('docgen/documents').remove(id); }
  }, 200000);

  test('work-orders: a second alternative is made of the first, with its own estimate, and the costs are read back', async (assert) => {
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['engines', 'recipes', 'model-new', 'bearbeta']); await D.require('data/python-bridge').bridge.start();
    const first = (await ok('import_file', { name: 'Kalkylhus.ifc', text: D.require('tests/fixtures/plan-house').house })).datasets[0]; const other = await ok('copy_dataset', { dataset: first.id, name: 'Kalkylhus, alternativ 2' });
    const none = await ok('list_costs', { dataset: other.id }); assert.deepEqual([none.schedules, none.items, none.currency], [[], [], null]); const walls = none.elements.without_item.filter((/** @type {any} */ g) => g.ifc_class.startsWith('IfcWall')).reduce((/** @type {number} */ n, /** @type {any} */ g) => n + g.elements, 0); assert.ok(walls > 0, JSON.stringify(none.elements));
    const guids = (await ok('run_sql', { dataset: other.id, sql: "select guid from data where typ like 'IfcWall%'" })).rows.map((/** @type {any[]} */ r) => r[0]); assert.equal(guids.length, walls);
    const steps = [{ tool: 'create_cost_schedule', name: 'Kalkyl', predefined_type: 'ESTIMATE', currency: 'SEK' }, { tool: 'create_cost_item', schedule: 'new-1', name: 'Väggar', values: [{ amount: 1200, unit_basis: { value: 1, unit: 'm2' } }], quantities: [{ name: 'Area', value: 30, unit: 'm2' }] }, { tool: 'create_cost_item', schedule: 'new-1', name: 'Etablering', values: null, quantities: null }, { tool: 'assign_cost', item: 'new-2', ids: guids }];
    const tried = await ok('check_model_changes', { dataset: other.id, steps, preview: true }); assert.equal(tried.wrong, 0, JSON.stringify(tried)); assert.ok((await ok('change_model', { dataset: other.id, steps, note: 'Kalkyl för alternativ 2' })).done);
    const got = await ok('list_costs', { dataset: other.id, schedule: 'Kalkyl' }); assert.deepEqual([got.currency, got.schedules[0].total, got.items.map((/** @type {any} */ k) => [k.name, k.total, k.elements])], ['SEK', 36000, [['Väggar', 36000, walls], ['Etablering', null, 0]]], JSON.stringify(got)); assert.ok(!got.elements.without_item.some((/** @type {any} */ g) => g.ifc_class.startsWith('IfcWall')));
    assert.equal((await ok('list_costs', { dataset: first.id })).schedules.length, 0, 'the first is as it was'); const beside = await ok('compare_model_groups', { a: first.id, b: other.id }); assert.deepEqual([beside.costs.counts.added, beside.costs.added.map((/** @type {any} */ x) => x.name).sort()], [3, ['Etablering', 'Kalkyl', 'Väggar']]); return `${walls} walls`;
  }, 900000);

  test('work-orders: a set of drawings: the views, the sheets, the measures, the title block, and the files that go out', async (assert) => {
    asked.length = 0;
    const id = (await ok('import_file', { name: 'uppdrag-ritningar.ifc', text: D.require('tests/fixtures/drawing-house').ifcText() })).datasets[0].id; const first = await ok('list_sheets', { dataset: id }); assert.equal(first.defined, false); const usual = first.sheets.length;
    // The settings say how each is written, with values that can be sent back as they stand.
    const settings = Object.fromEntries((await ok('list_sheet_settings', {})).settings.map((/** @type {any} */ x) => [x.setting, x])); const facets = JSON.parse(settings.include.value); assert.ok(facets[0].entity.name && settings.measures.value.includes('"both"') && settings.schedule.value.includes('"doors"'), settings.schedule.value);
    const share = { paper: 'A3', scale: 100, measures: 'both' }; const plan = { dataset: id, of: 'storeys', settings: share, name: 'A-40-1-{nnn} {storey}' }; const tried = await ok('check_sheets', plan); assert.equal(tried.sheets, first.storeys.length);
    const plans = await ok('create_sheets', plan); assert.deepEqual([plans.sheets, plans.total], [tried.sheets, usual + tried.sheets]); const mine = plans.list.map((/** @type {any} */ x) => x.sheet);
    // The letters A and B are taken by the usual sections.
    const add = async (/** @type {any} */ more) => { const got = await ok('add_sheet', { dataset: id, settings: more }); mine.push(got.sheet); return got; };
    const cut = await add({ kind: 'section', line: [[4, -1], [4, 9]], scale: 100 }); assert.equal(cut.settings.id, 'C', cut.title); await add({ kind: 'elevation', side: '+x', scale: 100 });
    const doors = await add({ kind: 'schedule', schedule: 'doors' }); assert.ok(doors.settings.schedule.columns.length > 2, doors.title); const own = await add({ kind: 'schedule', schedule: { name: 'Väggar', applicability: [{ entity: { name: 'IFCWALL' } }], columns: [{ path: 'Name' }] } });
    for (const [more, word] of /** @type {Array<[any, string]>} */ ([[{ kind: 'schedule', schedule: 'dörrar' }, '"doors"'], [{ kind: 'schedule', schedule: { name: 'Allt', applicability: 'IfcDoor', columns: [{ path: 'Name' }] } }, 'entity'], [{ kind: 'plan', storey: first.storeys[0], cut: 40 }, '0.1 to 20'], [{ kind: 'plan', storey: 'Vinden' }, first.storeys[0]]])) { const no = await ai('add_sheet', { dataset: id, settings: more }); assert.ok(!no.ok && no.error.includes(word), JSON.stringify([more, no.error])); }
    const note = await ok('update_sheet', { dataset: id, sheet: mine[0], settings: { notes: [{ text: 'Ny dörr', at: [1, 2], to: [2.5, 0.3] }], legend: true } }); assert.equal(note.settings.measures, 'both', 'the others stay');
    await ok('update_title_block', { dataset: id, property: 'Exempelby 1:2', drawn: 'Uppdragsprovet' });
    // Every sheet is looked at: a word when it cannot be right, none when it is.
    for (const sheet of mine) { const seen = await ok('render_sheet', { dataset: id, sheet, format: 'svg' }); assert.equal(seen.note, null, `${seen.title}: ${seen.note}`); if (sheet === mine[0]) { const page = await commands.take(seen.file).blob.text(); assert.deepEqual(['Ny dörr', 'Exempelby 1:2', first.storeys[0], 'Uppdragsprovet'].filter((x) => !page.includes(x)), [], 'the note and the title block'); } }
    const far = await ok('add_sheet', { dataset: id, settings: { kind: 'section', line: [[100, -1], [100, 9]], depth: 1, scale: 100 } }); assert.equal((await ok('render_sheet', { dataset: id, sheet: far.sheet, format: 'svg' })).note, `${far.title}: ${t('drawing.empty')}`);
    await ok('update_sheet', { dataset: id, sheet: far.sheet, settings: { line: [[4, -1], [4, 9]], scale: 10 } }); assert.ok((await ok('render_sheet', { dataset: id, sheet: far.sheet, format: 'svg' })).note.includes(t('drawing.form.toobig'))); await ok('delete_sheet', { dataset: id, sheet: far.sheet });
    const pdf = (await ok('export_dataset', { dataset: id, format: 'model-drawings', sheets: mine })).files; const pages = ((await commands.take(pdf[0]).blob.text()).match(/\/Type \/Page\b/g) || []).length; assert.ok(pages >= mine.length, `${pages} pages of ${mine.length} sheets`);
    const dxf = (await ok('export_dataset', { dataset: id, format: 'model-drawings-dxf', sheets: mine.slice(0, 1) })).files; assert.ok((await commands.take(dxf[0]).blob.text()).includes('ENTITIES')); assert.ok(own.title.includes('Väggar') && ['create_sheets', 'add_sheet', 'update_sheet', 'update_title_block', 'delete_sheet'].every((x) => asked.includes(x)), 'each change waited for a yes: ' + asked.join(', ')); return `${mine.length} sheets, ${pages} pages`;
  }, 200000);

  test('work-orders: what a sheet and a chart show can be read: labels no element has are told of, the scale bar says its own lengths, and few names lie down', async (assert) => {
    const { t } = D.require('ui/i18n'); const id = (await ok('import_file', { name: 'Ritningshus 2.ifc', text: D.require('tests/fixtures/drawing-house').ifcText() })).datasets[0].id;
    const made = await ok('add_sheet', { dataset: id, settings: { kind: 'plan', storey: 'Plan 1', scale: 50, measures: 'both', notes: [{ text: 'Ny dörr', at: [1, 2] }], tags: [{ cls: 'IFCWALL', paths: ['Name', 'Pset_WallCommon.Finnsinte'] }, { cls: 'IFCCHIMNEY', paths: ['Name'] }] } });
    const lacks = [t('drawing.tags.novalue', { cls: 'IfcWall', path: 'Pset_WallCommon.Finnsinte' }), t('drawing.tags.noclass', { cls: 'IfcChimney' })].join(' ');
    assert.equal(made.note, lacks); const seen = await ok('render_sheet', { dataset: id, sheet: made.sheet, format: 'svg' });
    assert.ok(seen.note.endsWith(lacks) && !seen.note.includes(t('drawing.form.toobig')), 'what is within the frame fits it: ' + seen.note);
    const page = await commands.take(seen.file).blob.text(); const n = (/** @type {number} */ v) => D.require('ui/i18n').formatNumber(v);
    assert.ok([0.5, 1, 1.5, 2, 2.5].every((v) => page.includes(`>${n(v)}<`)), 'the scale bar at 1:50'); assert.ok(!page.includes(t('drawing.law').slice(-25)), 'a sheet with a note does not say that nothing is added');
    assert.equal((await ok('update_sheet', { dataset: id, sheet: made.sheet, settings: { tags: [{ cls: 'IFCWALL', paths: ['Name'] }] } })).note, null);
    const { barOf } = D.require('viz/plan-sheet'); assert.deepEqual([10, 20, 50, 100, 200, 400, 1000].map((s) => { const b = barOf(s); return [b.total, b.parts]; }), [[0.5, 5], [1, 5], [2.5, 5], [5, 5], [10, 5], [20, 4], [50, 5]]);
    const builder = D.require('viz/vega-builder'); const columns = [{ name: 'a', type: 'text' }, { name: 'v', type: 'number' }]; const angle = (/** @type {string[]} */ names, more = {}) => (builder.toSpec(Object.assign(builder.defaultState('bar', columns), more), columns, { values: names.map((a) => ({ a, v: 1 })), width: 400 }).encoding.x.axis || {}).labelAngle;
    assert.equal(angle(['Alternativ A', 'Alternativ B']), 0); assert.equal(angle(Array.from({ length: 30 }, (_x, i) => 'Material ' + i)), undefined); assert.equal(angle(['A', 'B'], { labelAngle: -45 }), -45);
    return `${made.title}`;
  });

  test('work-orders: a plan drawing is read into walls, doors, windows, a stair and rooms, as a DXF and as a PDF, and nothing is changed', async (assert) => {
    const F = D.require('tests/fixtures/plan-drawing'); const dxf = (await ok('import_file', { name: 'uppdrag-plan.dxf', text: F.dxf() })).datasets[0]; const pdf = (await ok('import_file', { name: 'uppdrag-plan-a3.pdf', content_base64: btoa(F.pdf()) })).datasets[0];
    const m = await ok('create_dataset', { kind: 'model', name: 'Uppdrag ritat hus', values: { schema: 'IFC4X3', project: 'Provhuset', building: 'Huset', storey: 'Plan 1', elevation: 0 } });
    const count = (/** @type {any} */ r) => Object.fromEntries(r.counts.map((/** @type {any} */ c) => [c.kind, [c.found, c.uncertain]]));
    assert.equal((await ok('add_underlay', { dataset: m.id, drawing: dxf.id, storey: 'Plan 1' })).units, 'mm'); const paper = await ok('add_underlay', { dataset: m.id, drawing: pdf.id, storey: 'Plan 1' }); assert.deepEqual([paper.scale, paper.scale_sure, paper.paper.name], [50, true, 'A3'], JSON.stringify(paper));
    const one = await ok('read_drawing_parts', { dataset: m.id, underlay: 1, wall_height: 2.7 }); assert.deepEqual([count(one), one.uncertain, one.notes], [{ wall: [5, 0], door: [2, 0], window: [4, 0], stair: [1, 0], space: [2, 0] }, 0, []], JSON.stringify(one.counts));
    assert.deepEqual((await ok('check_model_changes', { dataset: m.id, steps: one.steps })).wrong, 0);
    // The page has no layers: the pens are named, the one nothing says what it is is told of, the stair is told by its risers alone and is therefore no sure find, and a wrong name is answered with those there are.
    const two = await ok('read_drawing_parts', { dataset: m.id, underlay: 2, wall_height: 2.7 }); assert.ok(two.notes.some((/** @type {string} */ x) => /0[.,]12 mm/.test(x)), two.notes.join(' | ')); assert.deepEqual(count(two).stair, [1, 1], JSON.stringify(two.finds.filter((/** @type {any} */ x) => x.kind === 'stair')));
    const pen = two.layers.find((/** @type {any} */ x) => /0[.,]12 mm/.test(x.name)).name; const no = await ai('read_drawing_parts', { dataset: m.id, underlay: 2, roles: { Trappan: 'stair' } }); assert.ok(!no.ok && no.error.includes(`${pen}; `), no.error);
    const three = await ok('read_drawing_parts', { dataset: m.id, underlay: 2, wall_height: 2.7, roles: { [pen]: 'stair' } }); assert.deepEqual([count(three).wall[0], count(three).door[0], count(three).window[0], count(three).stair[0], count(three).space[0], three.exact_mm], [5, 2, 4, 1, 2, 1], JSON.stringify(three.counts));
    assert.equal((await ok('check_model_changes', { dataset: m.id, steps: three.steps })).wrong, 0); return JSON.stringify(three.counts.map((/** @type {any} */ c) => [c.kind, c.found, c.uncertain]));
  }, 200000);

  test('work-orders: the model of a drawing: built after a yes, held against the drawing, the misses mended, and a plan and a section drawn', async (assert) => {
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['engines', 'recipes', 'model-new', 'bearbeta', 'kontrollera']); await D.require('data/python-bridge').bridge.start(); asked.length = 0;
    const dxf = (await ok('import_file', { name: 'uppdrag-plan-2.dxf', text: D.require('tests/fixtures/plan-drawing').dxf() })).datasets[0]; const m = await ok('create_dataset', { kind: 'model', name: 'Uppdrag byggt hus', values: { schema: 'IFC4X3', project: 'Provhuset', building: 'Huset', storey: 'Plan 1', elevation: 0 } });
    await ok('add_underlay', { dataset: m.id, drawing: dxf.id, storey: 'Plan 1' }); const found = await ok('read_drawing_parts', { dataset: m.id, wall_height: 2.7 });
    // Two faults on the way: the last window is left out, and the door of the inner wall stands 200 mm off.
    const steps = JSON.parse(JSON.stringify(typeof found.steps === 'string' ? JSON.parse(found.steps) : found.steps)); const holes = steps.find((/** @type {any} */ s) => JSON.stringify(s).includes('create_opening')); const items = (holes.arguments || holes).items; items.pop(); items.find((/** @type {any} */ x) => x.wall_id === 'new-5').offset += 0.2;
    const tried = await ok('check_model_changes', { dataset: m.id, steps, preview: true }); assert.equal(tried.wrong, 0, JSON.stringify(tried)); const built = await ok('change_model', { dataset: m.id, steps, note: 'Efter ritningen' }); assert.ok(built.done, JSON.stringify(built));
    const against = async () => { const r = await ok('run_check', { check: 'check.drawing', dataset: m.id, arguments: { storey: 'Plan 1' }, limit: 100 }); return { r, rows: r.rows.map((/** @type {any[]} */ x) => Object.fromEntries(r.columns.map((/** @type {string} */ c, /** @type {number} */ i) => [c, x[i]]))) }; };
    const first = await against(); assert.equal(first.rows.length, 2, JSON.stringify(first.rows));
    // What the model has is not found again, so the reading gives the one that is missing.
    const rest = await ok('read_drawing_parts', { dataset: m.id }); const door = first.rows.find((/** @type {any} */ x) => x.guid); const wall = built.created.filter((/** @type {any} */ x) => /IfcWall/i.test(JSON.stringify(x)))[4];
    const mend = (typeof rest.steps === 'string' ? JSON.parse(rest.steps) : rest.steps).concat([{ tool: 'move_opening', id: door.guid, wall_id: wall.guid, offset: 1.05 }]); const see = await ok('check_model_changes', { dataset: m.id, steps: mend, preview: true }); assert.equal(see.wrong, 0, JSON.stringify([mend, see]));
    assert.ok((await ok('change_model', { dataset: m.id, steps: mend, note: 'Rättat mot ritningen' })).done); const last = await against(); assert.equal(last.rows.length, 0, JSON.stringify(last.rows));
    const plan = await ok('create_sheets', { dataset: m.id, of: 'storeys', settings: { paper: 'A3', scale: 50, measures: 'both' }, name: 'A-40-1-{nnn} {storey}' }); const cut = await ok('add_sheet', { dataset: m.id, settings: { kind: 'section', line: [[5.2, -1], [5.2, 9]], scale: 50, paper: 'A3' } });
    for (const sheet of plan.list.map((/** @type {any} */ x) => x.sheet).concat(cut.sheet)) { const seen = await ok('render_sheet', { dataset: m.id, sheet, format: 'svg' }); assert.equal(seen.note, null, `${seen.title}: ${seen.note}`); }
    assert.ok(['add_underlay', 'change_model', 'create_sheets', 'add_sheet'].every((x) => asked.includes(x)), asked.join(', '));
    return `${built.created.length} made, ${first.rows.length} misses mended`;
  }, 900000);

  test('work-orders: a detailed plan out of open layers: the buildings within it, the uses and heights of a volume study, a map with labels and legend, and a report', async (assert) => {
    asked.length = 0; const geo = D.require('data/geo'); const E = 674000; const N = 6580000;
    const box = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) => [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(([a, b]) => geo.swerefToWgs84(E + a, N + b))];
    const layer = async (/** @type {string} */ name, /** @type {any[][]} */ list) => (await ok('import_file', { name: name + '.geojson', text: JSON.stringify({ type: 'FeatureCollection', features: list.map(([properties, coordinates]) => ({ type: 'Feature', properties, geometry: { type: 'Polygon', coordinates } })) }) })).datasets[0];
    const houses = await layer('uppdrag-byggnader', [[{ namn: 'Skolan', andamal: 'Samhällsfunktion', hojd: 9.5 }, box(20, 60, 40, 15)], [{ namn: 'Hus A', andamal: 'Bostad', hojd: 7.2 }, box(80, 60, 12, 10)], [{ namn: 'Hus B', andamal: 'Bostad', hojd: 14 }, box(110, 60, 14, 30)], [{ namn: 'Lada', andamal: 'Ekonomibyggnad', hojd: null }, box(260, 60, 20, 10)]]);
    const area = await layer('uppdrag-planomrade', [[{ namn: 'Planområde' }, box(0, 0, 200, 120)]]);
    const inside = await ok('create_dataset', { kind: 'analysis', name: 'Uppdrag byggnader i planområdet', values: { dataset: houses.id, analysis: 'analysis.overlay', arguments: { other: area.id } } }); assert.equal((await ok('read_rows', { dataset: inside.id })).rows.length, 3, 'the barn lies outside');
    const measured = await ok('run_analysis', { analysis: 'analysis.measure', dataset: houses.id }); assert.ok(!JSON.stringify(measured).includes('"area_km2":0,'), 'a small area is not nothing');
    const plan = await ok('create_dataset', { kind: 'detailed_plan', name: 'Uppdrag provplan', values: { municipality_code: '1880', crs: 'EPSG:3006', designation: 'P-2026-01', purpose: 'Bostäder' } });
    const homes = (await ok('query_plan', { dataset: plan.id, tool: 'search_catalogue', arguments: { text: 'Bostäder', kind: 'anvandning', form: 'Kvartersmark' } })).provisions.find((/** @type {any} */ p) => p.provision === 'Bostäder');
    const steps = [{ tool: 'add_provision', kind: 'planomrade', copy_from: `${area.name}#1` }, { tool: 'add_provision', kind: 'anvandning', catalogue_id: homes.catalogue_id, copy_from: `${area.id}#1` }];
    const lost = await ok('check_plan_changes', { dataset: plan.id, steps: ['finns-inte#1', `${area.name}#7`].map((copy_from) => ({ tool: 'add_provision', kind: 'planomrade', copy_from })) }); assert.ok(lost.wrong === 2 && lost.steps[0].error.includes('finns-inte') && lost.steps[1].error.includes(t('commands.err.copy.row', { name: area.name, n: '7' })), JSON.stringify(lost));
    const tried = await ok('check_plan_changes', { dataset: plan.id, steps }); assert.deepEqual([tried.wrong, tried.preview.plan_area_ha], [0, 2.4], JSON.stringify(tried)); assert.ok((await ok('change_plan', { dataset: plan.id, steps })).done);
    // The volume: a model with its place on the map, and the heights it needs as provisions.
    const text = D.require('tests/fixtures/ifc').ifcText({ walls: 3 }).replace('ENDSEC;\nEND-ISO-10303-21;', `#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,${E + 150}.,${N + 20}.,12.,1.,0.,1.);\nENDSEC;\nEND-ISO-10303-21;`);
    const volume = (await ok('import_file', { name: 'uppdrag-volym.ifc', text })).datasets[0]; const got = await ok('generate_plan_steps', { dataset: volume.id, plan: plan.id }); assert.ok(got.provisions.length >= 2, JSON.stringify(got).slice(0, 900));
    assert.equal((await ok('check_plan_changes', { dataset: plan.id, steps: got.steps })).wrong, 0); assert.ok((await ok('change_plan', { dataset: plan.id, steps: got.steps, note: 'Efter volymstudien' })).done);
    const areas = (await ok('query_plan', { dataset: plan.id, tool: 'list_provisions', arguments: null })).areas; assert.equal(areas.length, 2 + got.provisions.length, JSON.stringify(areas)); const check = await ok('run_check', { dataset: plan.id, check: 'check.plan' }); assert.ok(!check.rows.some((/** @type {any[]} */ r) => r[0] === 'plan.noboundary' || r[0] === 'plan.nouse'), JSON.stringify(check.rows));
    const map = await ok('create_map', { dataset: houses.id, name: 'Uppdrag höjder' }); charts.push(map.id); await ok('add_map_layer', { chart: map.id, dataset: area.id });
    await ok('change_map', { chart: map.id, legend: true, order: [houses.name, area.name], layers: [{ layer: houses.name, color_by: 'hojd', mode: 'graduated', classes: 3, label: 'namn' }] });
    const drawn = await ok('render_chart', { chart: map.id, format: 'svg' }); const svg = await commands.take(drawn.files[0]).blob.text(); assert.deepEqual(['Skolan', 'Hus A', 'Hus B', 'Lada', `${houses.name}: hojd`, t('map.legend.novalue')].filter((x) => !svg.includes(x)), [], 'the names, the heading and what has no height');
    const doc = await ok('create_document', { name: 'Uppdrag planrapport', body: '# {{datamangd}}\n\n{{antal_rader}} byggnader.\n\n{{#tabell}}{{/tabell}}\n\n{{diagram "Uppdrag höjder"}}' }); papers.push(doc.id); const html = await commands.take((await ok('generate_document', { document: doc.id, dataset: houses.id, format: 'html' })).files[0]).blob.text();
    assert.ok(html.includes('Skolan') && !html.includes('"coordinates"') && /<svg|<img/.test(html), 'the table without the coordinates, and the map'); await ok('generate_document', { document: doc.id, dataset: houses.id, format: 'pdf' });
    const files = []; for (const [dataset, format] of [[houses.id, 'gpkg'], [houses.id, 'xlsx'], [plan.id, 'plan-detaljplan'], [plan.id, 'plan-sheet']]) files.push(...(await ok('export_dataset', { dataset, format })).files); assert.equal(files.length, 4, files.join(', '));
    assert.ok(['change_plan', 'create_map', 'change_map', 'create_document'].every((x) => asked.includes(x)), asked.join(', ')); return got.provisions.map((/** @type {any} */ x) => `${x.wording} ${x.value}`).join('; ').slice(0, 300);
  }, 200000);

  test('work-orders: three models coordinated: clashes in groups, an issue for each, the next version held against the first, and the issues it concerns followed up', async (assert) => {
    asked.length = 0; const small = D.require('tests/fixtures/small-ifc');
    /** A model of boxes: {class, name, at, size}. @param {string} tag @param {string} name @param {any[][]} parts */
    const model = (tag, name, parts) => { const b = small.start({ name: name + '.ifc' }); const made = parts.map(([cls, n, at, size]) => b.add(`${cls}('${b.G()}',$,'${n}',$,$,#${b.place(...at)},#${b.box(...size)},$,.NOTDEFINED.)`)); b.contain(b.storeys[0], made); return b.text().replace(/0Litet/g, '0Lit' + tag + '0').replace(/'Litet'/, `'${name}'`); };
    const ducts = (/** @type {number} */ z) => [['IFCDUCTSEGMENT', 'Tilluft 1', [3, 1.5, z], [6, 0.3, 0.3]], ['IFCPIPESEGMENT', 'Värmerör', [3, 2.5, 1], [6, 0.05, 0.05]]];
    const read = async (/** @type {string} */ tag, /** @type {string} */ name, /** @type {any[][]} */ parts) => (await ok('import_file', { name: name + '.ifc', text: model(tag, name, parts) })).datasets[0].id;
    const a = await read('A', 'Uppdrag A', [['IFCWALL', 'Innervägg', [3, 0, 0], [6, 0.12, 2.7]], ['IFCSLAB', 'Bjälklag', [3, 0, -0.2], [6, 6, 0.2]]]); const k = await read('K', 'Uppdrag K', [['IFCBEAM', 'Balk 1', [2, 0, 2.3], [0.2, 6, 0.3]], ['IFCBEAM', 'Balk 2', [4, 0, 2.3], [0.2, 6, 0.3]], ['IFCCOLUMN', 'Pelare 1', [2, 2.5, 0], [0.2, 0.2, 2.3]]]); const v = await read('V', 'Uppdrag V', ducts(2.3));
    const joint = await ok('create_coordination_model', { dataset: a, name: 'Uppdrag samordning', files: [k, v], responsible: [{ dataset: k, responsible: 'Konstruktören' }, { dataset: v, responsible: 'VVS' }] }); assert.deepEqual(joint.files.map((/** @type {any} */ f) => [f.responsible, f.state]), [[null, 'same'], ['Konstruktören', 'same'], ['VVS', 'same']]);
    assert.equal((await ok('run_check', { check: 'check.federated', dataset: a, arguments: { against: [k, v] } })).total, 0);
    const clash = (/** @type {string} */ id) => ok('find_clashes', { a: { dataset: id }, b: { dataset: k }, mode: 'intersection', group_by: 'element' }); const first = await clash(v); assert.deepEqual(first.groups.map((/** @type {any} */ g) => [g.element.name, g.count]), [['Tilluft 1', 2], ['Värmerör', 1]]);
    /** @type {any} */ let set = null; for (const g of first.groups) { const made = await ok('create_issue', { dataset: set, name: 'Uppdrag kollisioner', title: `${g.element.name} krockar med stommen`, type: 'Clash', assigned_to: 'VVS', model: v, elements: [g.element.guid] }); set = made.dataset.id; }
    const next = await read('V', 'Uppdrag V rev B', ducts(1.8)); const again = await clash(next); assert.deepEqual(again.groups.map((/** @type {any} */ g) => g.element.name), ['Värmerör']);
    if (/[?&]python=1/.test(location.search) || (await D.require('engines/python/catalog').cachedRuntime())) {
      await D.ensure(['engines', 'recipes', 'model-new', 'bearbeta']); await D.require('data/python-bridge').bridge.start(); const diff = await ok('compare_versions', { a: v, b: next });
      assert.deepEqual([diff.changed.filter((/** @type {any} */ x) => x.type !== 'IfcProject').map((/** @type {any} */ x) => x.guid), diff.added.length, diff.removed.length], [[first.groups[0].element.guid], 0, 0], JSON.stringify(diff).slice(0, 2000));
    }
    // What the new version changed leads to its issues: the moved duct's is done, the pipe still clashes.
    const moved = first.groups[0].element.guid; const about = await ok('list_issues', { dataset: set, elements: [moved] }); assert.deepEqual(about.issues.map((/** @type {any} */ i) => i.title), ['Tilluft 1 krockar med stommen']); assert.ok(!again.clashes.some((/** @type {any} */ c) => c.a.guid === moved));
    const no = await ai('change_issue', { dataset: set, issue: about.issues[0].guid, status: 'Approved' }); assert.ok(!no.ok && no.error, 'an approval is the person\'s own');
    await ok('change_issue', { dataset: set, issue: about.issues[0].guid, status: 'Closed', comment: 'Kanalen är sänkt i rev B' }); assert.deepEqual((await ok('list_issues', { dataset: set, status: 'Open' })).issues.map((/** @type {any} */ i) => i.title), ['Värmerör krockar med stommen']);
    assert.ok((await ok('create_coordination_model', { dataset: a, name: 'Uppdrag samordning rev B', files: [k, next], responsible: null })).files.length === 3 && (await ok('list_coordination_models', {})).models.length >= 2);
    assert.ok(['create_coordination_model', 'create_issue', 'change_issue'].every((x) => asked.includes(x)), asked.join(', ')); return `${first.count} clashes, then ${again.count}`;
  }, 900000);

  test('work-orders: a caretaker\'s tables out of a model: rooms and doors joined with a table of their own, a plan of upkeep, and the logbook that goes to the owner', async (assert) => {
    asked.length = 0; const model = (await ok('import_file', { name: 'uppdrag-forvaltning.ifc', text: D.require('tests/fixtures/drawing-house').ifcText() })).datasets[0];
    const from = async (/** @type {string} */ name, /** @type {string} */ analysis, /** @type {any} */ args) => ok('create_dataset', { kind: 'analysis', name, values: { dataset: model.id, analysis, arguments: args } });
    // The schedule ends with a sum, which is no room: a dataset of it is without.
    const listed = await ok('run_analysis', { analysis: 'analysis.schedule', dataset: model.id, arguments: { template: 'rooms' } }); assert.equal(listed.rows[listed.rows.length - 1][0], t('schedule.total'));
    const rooms = await from('Uppdrag rum', 'analysis.schedule', { template: 'rooms' }); assert.equal(rooms.rows, 2); assert.equal((await from('Uppdrag dörrar', 'analysis.schedule', { template: 'doors' })).rows, 1);
    const cleaning = (await ok('import_file', { name: 'uppdrag-stad.csv', text: 'rum;golv;gånger per vecka;minuter\n1;klinker;5;12\n2;parkett;2;8\n' })).datasets[0]; const care = (await ok('import_file', { name: 'uppdrag-skotsel.csv', text: 'klass;åtgärd;intervall år;kostnad\nIfcDoor;Justera och smörj;1;150\nIfcWindow;Måla;8;2400\nIfcWall;Tvätta fasad;12;300\n' })).datasets[0];
    const both = await ok('create_joined_table', { left: rooms.id, right: cleaning.id, keys: [{ left: 'nr', right: 'rum' }], name: 'Uppdrag rum med städning' }); assert.deepEqual([both.rows, both.unmatched], [2, 0]);
    assert.deepEqual((await ok('run_sql', { dataset: both.id, sql: 'select sum("gånger per vecka" * minuter) as minuter from data' })).rows, [[76]]);
    const life = await from('Uppdrag livslängder', 'analysis.service_life', { start: 2027, years: 30 }); const kept = await ok('create_joined_table', { left: life.id, right: care.id, keys: [{ left: 'klass', right: 'klass' }], type: 'inner', name: 'Uppdrag underhåll' });
    const plan = await ok('create_dataset', { kind: 'sql', name: 'Uppdrag underhållsplan', values: { dataset: kept.id, sql: 'select klass, "åtgärd", antal, 2027 + "intervall år" as nasta, antal * kostnad as summa from data order by nasta' } });
    assert.deepEqual((await ok('read_rows', { dataset: plan.id })).rows, [['IfcDoor', 'Justera och smörj', 1, 2028, 150], ['IfcWindow', 'Måla', 1, 2035, 2400], ['IfcWall', 'Tvätta fasad', 5, 2039, 1500]]); await ok('export_dataset', { dataset: plan.id, format: 'xlsx' });
    // The logbook of a house with a diary holds names and free texts, so it is made when the person has gone through it, and not before.
    const diary = (await ok('import_file', { name: 'uppdrag-loggbok.ifc', text: await D.require('tests/fixtures/logbook-record-fixture').text() })).datasets[0]; const no = await ai('export_logbook', { dataset: diary.id, with_datasets: [plan.id] }); assert.equal(no.error, t('commands.logbook.box'));
    const lacking = await ok('run_check', { dataset: model.id, check: 'check.logcheck' }); assert.equal(lacking.rows[0][0], 'L01');
    const overlays = D.require('ui/overlays'); const open = overlays.dialog.open; let reviews = 0; /** @type {any} */ let refused = null; /** @type {any} */ let book = null; const args = { dataset: diary.id, formats: ['pdf', 'json'] };
    try { overlays.dialog.open = async () => { reviews++; return false; }; refused = await ai('export_logbook', args); assert.ok(!(await ok('list_files')).files.some((/** @type {any} */ f) => /uppdrag loggbok/i.test(f.name)), 'nothing is made'); book = await ok('export_logbook', Object.assign({}, args, { dataset: model.id })); } finally { overlays.dialog.open = open; }
    assert.ok(!refused.ok && refused.refused && reviews === 1, JSON.stringify([refused, reviews])); assert.ok(book.files.length === 2 && book.products > 0 && book.missing.length > 5 && book.waiting_steps === 0, JSON.stringify(book));
    assert.ok((await commands.take(book.files.find((/** @type {string} */ f) => /json$/.test(f))).blob.text()).length > 1000, 'a model with nobody in it needs no review');
    assert.ok(['create_dataset', 'create_joined_table', 'export_logbook'].every((x) => asked.includes(x)), asked.join(', '));
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return book.files.join(', ');
    await D.ensure(['engines', 'recipes', 'model-new', 'bearbeta']); await D.require('data/python-bridge').bridge.start();
    // In a container the model goes along, its people taken out by the app's Python, and the plan of upkeep beside it.
    /** @type {any} */ let boxed = null; try { overlays.dialog.open = async () => true; boxed = await ok('export_logbook', { dataset: diary.id, formats: ['json', 'icdd'], with_datasets: [plan.id] }); } finally { overlays.dialog.open = open; }
    const inside = Object.keys(await D.require('platform/storage/zip').readZip(new Uint8Array(await commands.take(boxed.files.find((/** @type {string} */ f) => /icdd$/.test(f))).blob.arrayBuffer()))); assert.ok(['.ifc', 'Uppdrag'].every((x) => inside.some((f) => f.includes(x))), inside.join(', ')); assert.ok(!(await commands.take(boxed.files.find((/** @type {string} */ f) => /json$/.test(f))).blob.text()).includes('Testare'), 'without the people of the file');
    const doors = (await ok('run_sql', { dataset: model.id, sql: "select guid from data where typ = 'IfcDoor'" })).rows.map((/** @type {any[]} */ r) => r[0]);
    const steps = [{ tool: 'set_properties', ids: doors, pset: 'Pset_ServiceLife', properties: [{ name: 'ServiceLifeDuration', value: { set_point: 'P25Y' } }] }]; const tried = await ok('check_model_changes', { dataset: model.id, steps, preview: true }); assert.equal(tried.wrong, 0, JSON.stringify(tried)); assert.ok((await ok('change_model', { dataset: model.id, steps, note: 'Livslängd efter förvaltarens tabell' })).done);
    const again = await ok('run_analysis', { analysis: 'analysis.service_life', dataset: model.id, arguments: { start: 2027, years: 30 } }); const at = (/** @type {string} */ k) => again.columns.indexOf(k); const row = again.rows.find((/** @type {any[]} */ r) => r[at('klass')] === 'IfcDoor'); assert.deepEqual([row[at('ar')], row[at('livslangd')]], [2052, 25], JSON.stringify(again)); return book.files.join(', ');
  }, 900000);

  test('work-orders: cleaned up', async () => { for (const id of charts.splice(0)) await D.require('viz/charts').remove(id); for (const id of papers.splice(0)) await D.require('docgen/documents').remove(id); for (const d of await datasets.list()) if (!before.has(d.id)) await datasets.remove(d.id); return 'ok'; });
})();

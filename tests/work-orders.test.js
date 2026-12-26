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
  /** @type {string[]} */ const asked = []; /** @type {Set<string>} */ let before = new Set();
  /** The AI's own way in: a yes for every change, and the answer or the error as it reads them. @param {string} name @param {any} [args] */
  const ai = (name, args = {}) => commands.run(name, args, { ai: true, approve: async (/** @type {any} */ cmd) => { asked.push(cmd.name); return true; } });
  const base64 = (/** @type {ArrayBuffer} */ bytes) => { let s = ''; const u = new Uint8Array(bytes); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };

  test('work-orders: an old plan becomes a digital one: the sheet in its place, the boundary, the uses and a provision, the facts, the check and the files', async (assert) => {
    before = new Set((await datasets.list()).map((/** @type {any} */ d) => d.id)); asked.length = 0;
    const ok = async (/** @type {string} */ name, /** @type {any} */ args) => { const r = await ai(name, args); assert.ok(r.ok, `${name}: ${r.error}`); return r.result; };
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
    asked.length = 0; const ok = async (/** @type {string} */ name, /** @type {any} */ args) => { const r = await ai(name, args); assert.ok(r.ok, `${name}: ${r.error}`); return r.result; };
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

  test('work-orders: cleaned up', async () => { for (const d of await datasets.list()) if (!before.has(d.id)) await datasets.remove(d.id); return 'ok'; });
})();

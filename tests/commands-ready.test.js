// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the commands that make something ready of a dataset: a model's dashboard (P-2892), the height along lines (P-2893), two
 * inspections compared (P-2894) and the files a search result points at, each host asked for by itself (P-2895); and that undo takes back
 * what is kept beside a model: sheets, underlays, the schedule's rules and design alternatives (P-2897). Everything is made up. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t; const BASE = 'dataspatium-asset://tests/ready';
  commands.setStrict(true); const yes = { approve: async () => true };
  const run = async (assert, name, args) => { const got = await commands.run(name, args, yes); assert.ok(got.ok, name + ': ' + got.error); return got.result; };
  const refused = async (assert, name, args, text) => { const bad = await commands.run(name, args, yes); assert.ok(!bad.ok && bad.error === text, JSON.stringify([bad, text])); };
  const there = async () => new Set((await datasets.list('all')).map((d) => d.id));
  const clean = async (before) => { await datasets.flushSaves(); for (const d of await datasets.list('all')) if (!before.has(d.id)) await datasets.remove(d.id).catch(() => {}); };
  const house = (name) => D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls: 3, name: name + '.ifc' })], name + '.ifc'), { format: 'model' }, null, name);

  test('commands-ready: a model\'s dashboard is made, and made again without doubling anything', async (assert) => {
    const before = await there(); let id = null;
    try {
      const d = await house('Översiktshuset'); const made = await run(assert, 'create_model_dashboard', { dataset: 'Översiktshuset' }); id = made.dashboard;
      assert.ok(!made.renewed && made.charts >= 2 && made.without_figures.includes('findings') && (await datasets.get(made.figures)).source.from === d.id, JSON.stringify(made));
      const again = await run(assert, 'create_model_dashboard', { dataset: d.id }); assert.deepEqual([again.dashboard, again.renewed, again.charts, again.figures], [id, true, made.charts, made.figures]);
      return made.charts + ' charts';
    } finally { if (id) { const boards = D.require('viz/dashboards'); for (const it of ((await boards.get(id)) || { items: [] }).items) await D.require('viz/charts').remove(it.chartId); await boards.remove(id); } await clean(before); }
  }, 60000);

  test('commands-ready: the height along lines becomes a dataset and a chart, and what cannot be is said', async (assert) => {
    const before = await there(); await D.ensure(['bearbeta'], () => null); const heights = D.require('api/heights'); const real = heights.profile; let chart = null; const asked = [];
    try {
      const d = await datasets.create({ name: 'Profillinjer', columns: ['namn', 'geometri'].map((name) => ({ name, type: 'text' })), rows: [['A', 'LINESTRING (674005 6580035, 674035 6580035)'], ['B', 'LINESTRING (674005 6580015, 674035 6580015)']] });
      heights.profile = async (lines, o) => { asked.push([lines.length, o.step]); return lines.map((_l, i) => ({ points: [0, 5].map((k) => ({ distance: k, height: i ? null : 10 + k, x: 674005 + k, y: 6580035 })) })); };
      const got = await run(assert, 'create_height_profile', { dataset: 'Profillinjer', column: null, label: 'namn', rows: 2, step: 5 }); chart = got.chart;
      assert.deepEqual([asked, got.lines, got.points, got.with_height, got.name], [[[2, 5]], 2, 4, 2, t('profile.name', { name: 'Profillinjer' })]); assert.equal((await D.require('viz/charts').get(chart)).datasetId, got.id);
      heights.profile = async (lines) => lines.map(() => ({ points: [{ distance: 0, height: null, x: 1, y: 1 }] })); await refused(assert, 'create_height_profile', { dataset: d.id, column: 'geometri', label: null, rows: null, step: null }, t('profile.none'));
      await refused(assert, 'create_height_profile', { dataset: d.id, column: 'namn', label: null, rows: null, step: null }, t('commands.err.among', { what: 'namn', name: 'Profillinjer', list: 'geometri' })); return 'ok';
    } finally { heights.profile = real; if (chart) await D.require('viz/charts').remove(chart); await clean(before); }
  }, 60000);

  test('commands-ready: two inspections are compared element by element, and kept as a table of findings', async (assert) => {
    const before = await there(); await D.ensure(['kontrollera'], () => null); const findings = D.require('docgen/findings');
    try {
      const d = await house('Besiktningshuset'); const { engine } = await datasets.ensureOpen(d.id); const [w1, w2] = (await engine.exec("select guid from data where typ like 'IfcWall%' order by id limit 2"))[0].values.map((r) => String(r[0]));
      const cols = findings.columns(); const table = (name, day, rows) => datasets.create({ name, columns: cols, rows: rows.map((r) => cols.map((c) => (c.name in r ? r[c.name] : c.name === 'datum' ? day : null))), source: { kind: 'derived', tool: 'inspection', from: d.id } });
      const one = await table('Inspektion 2024', '2024-05-01', [{ titel: 'Spricka', skick: 'fair', element_guid: w1, ifc_klass: 'IfcWall' }]);
      const two = await table('Inspektion 2026', '2026-05-01', [{ titel: 'Större spricka', skick: 'poor', element_guid: w1, ifc_klass: 'IfcWall' }, { titel: 'Fukt', skick: 'fair', element_guid: w2, ifc_klass: 'IfcWall' }]);
      assert.ok(findings.isInspection(one), 'a table of findings');
      const got = await run(assert, 'compare_inspections', { dataset: 'Inspektion 2026', other: 'Inspektion 2024', change: null, limit: null });
      assert.deepEqual([got.earlier.id, got.later.date, got.counts.worse, got.counts.new, got.elements.map((e) => [e.change, e.guid])], [one.id, '2026-05-01', 1, 1, [['worse', w1], ['new', w2]]]); assert.deepEqual([got.elements[0].earlier.condition, got.elements[0].later.condition, got.elements[1].earlier], ['fair', 'poor', null]);
      const few = await run(assert, 'compare_inspections', { dataset: two.id, other: one.id, change: 'new', limit: 1 }); assert.deepEqual([few.elements.length, few.more], [1, 0]);
      const kept = await run(assert, 'create_inspection_comparison', { dataset: one.id, other: two.id }); assert.ok(kept.rows === 2 && findings.isComparison(await datasets.get(kept.id)), JSON.stringify(kept));
      await refused(assert, 'compare_inspections', { dataset: one.id, other: one.id, change: null, limit: null }, t('commands.inspections.same')); await refused(assert, 'compare_inspections', { dataset: one.id, other: d.id, change: null, limit: null }, t('inspcompare.err.table')); return 'ok';
    } finally { await clean(before); }
  }, 60000);

  test('commands-ready: the files a search result points at are listed and fetched, and a host only the rows name is asked for by itself', async (assert) => {
    const before = await there(); const connectors = await D.ensure(['api'], () => D.require('api/connectors')); const http = D.require('api/http'); const real = http.request; const sent = []; let connector = null;
    try {
      connector = await connectors.save({ format: 'dataspatium-api/1', id: 'test-linked', name: 'Filkällan', baseUrl: BASE, auth: { type: 'none' }, endpoints: [{ id: 'sok', name: 'Sök', method: 'GET', path: '/sok', params: [], response: { format: 'json' } }], files: { column: 'fil', hosts: ['egen.invalid'] } });
      const place = JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { namn: 'Parken' }, geometry: { type: 'Point', coordinates: [18, 59.3] } }] });
      http.request = async (req) => { sent.push([new URL(req.url).host, !!req.perHost]); if (/saknas/.test(req.url)) throw new Error('nej'); return { ok: true, status: 200, headers: new Headers(), url: req.url, text: '', buffer: new TextEncoder().encode(place).buffer, contentType: 'application/geo+json' }; };
      const urls = ['https://egen.invalid/a.geojson', 'https://annan.invalid/b.geojson', 'https://annan.invalid/saknas.geojson', 'https://annan.invalid/rapport.pdf', 'javascript:alert(1)'];
      const d = await datasets.create({ name: 'Sökträffar', columns: [{ name: 'fil', type: 'text' }], rows: urls.map((u) => [u]), source: { kind: 'api', connectorId: connector.id, endpointId: 'sok' } });
      const list = await run(assert, 'list_linked_files', { dataset: 'Sökträffar' }); assert.deepEqual(list.files.map((f) => [f.name, f.readable]), [['a.geojson', true], ['b.geojson', true], ['saknas.geojson', true], ['rapport.pdf', false]]); assert.equal(sent.length, 0, 'a list fetches nothing');
      const got = await run(assert, 'fetch_linked_files', { dataset: d.id, files: ['a.geojson', urls[1], 'saknas.geojson'] }); assert.ok(got.datasets.length === 2 && got.errors.length === 1 && got.errors[0].startsWith('saknas.geojson'), JSON.stringify(got));
      assert.deepEqual(sent, [['egen.invalid', false], ['annan.invalid', true], ['annan.invalid', true]], 'the source\'s own host, and the others each by itself'); assert.equal((await datasets.get(got.datasets[1].id)).source.url, urls[1]);
      await refused(assert, 'fetch_linked_files', { dataset: d.id, files: ['rapport.pdf'] }, t('commands.linked.unread', { name: 'rapport.pdf' }));
      const own = await datasets.create({ name: 'Utan filer', columns: [{ name: 'fil', type: 'text' }], rows: [[urls[0]]] }); await refused(assert, 'list_linked_files', { dataset: own.id }, t('commands.linked.none', { name: 'Utan filer' }));
      assert.equal((await commands.run('fetch_linked_files', { dataset: d.id, files: ['a.geojson'] }, Object.assign({ unattended: true }, yes))).ok, false, 'never when nobody watches'); return 'ok';
    } finally { http.request = real; if (connector) await connectors.remove(connector.id).catch(() => {}); await clean(before); }
  }, 60000);

  test('commands-ready: undo takes back what is kept beside a model, in its order, and does it again (P-2897)', async (assert) => {
    const before = await there();
    try {
      const d = await house('Ångrahuset'); const { engine } = await datasets.ensureOpen(d.id); const [w1, w2] = (await engine.exec("select guid from data where typ like 'IfcWall%' order by id limit 2"))[0].values.map((r) => String(r[0])); const recipes = D.require('data/recipes');
      const undo = async () => (await run(assert, 'undo', { dataset: d.id })).undone; const sheets = async () => (await run(assert, 'list_sheets', { dataset: d.id })).sheets.length; const questions = async () => (await run(assert, 'list_design_questions', { dataset: d.id, question: null })).questions.map((q) => q.question);
      const first = await sheets(); await run(assert, 'add_sheet', { dataset: d.id, settings: JSON.stringify({ kind: 'elevation' }), before: null }); assert.equal(await sheets(), first + 1);
      await run(assert, 'create_design_question', { dataset: d.id, question: 'Läget', alternatives: [{ name: 'A', elements: [w1] }, { name: 'B', elements: [w2] }], shown: null });
      await run(assert, 'update_design_question', { dataset: d.id, question: 'Läget', name: 'Väggens läge', alternatives: null, shown: 'A' });
      // What is refused, and what changes nothing, leaves nothing to undo.
      const n = recipes.undoMarks(d.id).length; assert.equal(n, 3); assert.equal((await commands.run('delete_design_question', { dataset: d.id, question: 'Finns inte' }, yes)).ok, false); assert.equal(recipes.undoMarks(d.id).length, n);
      assert.ok((await undo()).length > 3); assert.deepEqual(await questions(), ['Läget']); await undo(); assert.deepEqual(await questions(), []); assert.equal(await sheets(), first + 1, 'the sheet stands still'); await undo(); assert.equal(await sheets(), first);
      await refused(assert, 'undo', { dataset: d.id }, t('recipe.err.nothing.undo')); await recipes.redo(d.id); await recipes.redo(d.id); assert.deepEqual([await sheets(), await questions()], [first + 1, ['Läget']], 'and again');
      // The rules of a schedule and the underlays by the same way.
      const rules = await D.ensure(['ai'], () => D.require('data/schedule-rules')); const under = D.require('data/underlays'); const item = { dataset: d.id, kind: 'dxf', storey: 'Plan 1', origin: [0, 0], scale: 1, rotation: 0, opacity: 0.6 };
      const kept = await rules.ofDataset(d.id); await recipes.beside(d.id, 'scheduleRules', 'Regler', () => rules.save(d.id, [rules.ruleOf({ by: 'tagg' })])); assert.equal((await rules.ofDataset(d.id)).length, 1); await undo(); assert.deepEqual(await rules.ofDataset(d.id), kept);
      await recipes.beside(d.id, 'underlays', 'Underlag', () => under.change(d.id, (list) => list.concat([item]))); assert.equal((await under.read(d.id)).length, 1); assert.equal(await undo(), 'Underlag'); assert.equal((await under.read(d.id)).length, 0);
      // A step of the content after it is undone first, and what lay under it can still be undone when the page has been read in again.
      await datasets.save(d.id); await new Promise((r) => setTimeout(r, 300)); const keep = await D.require('data/undo-keep').read(d.id); assert.ok(keep.undo.length === 2 && keep.undo.every((x) => x.meta && !x.file), JSON.stringify(keep.undo.map((x) => Object.keys(x)))); return n + ' steps';
    } finally { await clean(before); }
  }, 60000);
})();

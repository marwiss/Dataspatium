// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the commands of decision F42 b: charts, maps and documents made from scratch, and the CDE calls against a stubbed
 * OpenCDE family (a saved source, signed in or not; the server's answers replaced), and the modelling operations for programs on the
 * computer (PLAN AE) with the model tools, the preview and the recipe step stubbed. Own test data only; nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands');
  commands.setStrict(true); // every answer is compared with the register
  const datasets = D.require('data/datasets');
  const charts = D.require('viz/charts');
  const documents = D.require('docgen/documents');
  const connectors = D.require('api/connectors');
  const opencde = D.require('api/families/opencde');
  const t = D.require('ui/i18n').t;
  const created = []; const chartIds = []; const docIds = [];
  const trusted = { trusted: true };
  const yes = async () => true;

  test('commands: a chart, a map with a second layer and a document template are made from scratch, and a document becomes a file', async (assert) => {
    const meta = await datasets.create({ name: 'Kommandoprov diagram', columns: [{ name: 'kommun', type: 'text' }, { name: 'antal', type: 'integer' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }], rows: [['Ale', 10, 12.1, 57.9], ['Borås', 20, 12.9, 57.7]] });
    created.push(meta.id);
    const bar = await commands.run('create_chart', { dataset: meta.id, name: 'Antal per kommun', type: 'bar', x: 'kommun', y: 'antal', color: null, aggregate: 'sum' }, trusted);
    assert.ok(bar.ok, bar.error);
    chartIds.push(bar.result.id);
    const saved = await charts.get(bar.result.id);
    assert.ok(saved && saved.kind === 'vega' && saved.vega.type === 'bar' && saved.vega.state.x.field === 'kommun' && saved.vega.state.y.field === 'antal' && saved.vega.state.y.aggregate === 'sum', JSON.stringify(saved && saved.vega));
    const counted = await commands.run('create_chart', { dataset: meta.id, name: 'Rader per kommun', type: 'histogram', x: 'antal', y: null, color: null, aggregate: null }, trusted);
    assert.ok(counted.ok && (await charts.get(counted.result.id)).vega.state.y.aggregate === 'count', 'y null counts');
    chartIds.push(counted.result.id);
    const wrong = await commands.run('create_chart', { dataset: meta.id, name: 'x', type: 'radar', x: 'kommun', y: null, color: null, aggregate: null }, trusted);
    assert.ok(!wrong.ok && /radar|bar/.test(wrong.error), 'an unknown type is refused: ' + wrong.error);
    const noCol = await commands.run('create_chart', { dataset: meta.id, name: 'x', type: 'bar', x: 'saknas', y: null, color: null, aggregate: null }, trusted);
    assert.ok(!noCol.ok && noCol.error.startsWith(t('commands.err.column', { name: 'saknas' })) && noCol.error.length > t('commands.err.column', { name: 'saknas' }).length + 10);
    const map = await commands.run('create_map', { dataset: meta.id, name: 'Kommunerna', basemap: 'osm' }, trusted);
    assert.ok(map.ok, map.error);
    chartIds.push(map.result.id);
    const mapChart = await charts.get(map.result.id);
    assert.ok(mapChart.kind === 'map' && mapChart.map.layers.length === 1 && mapChart.map.layers[0].datasetId === meta.id && mapChart.map.basemap === 'osm', JSON.stringify(mapChart.map && mapChart.map.layers));
    const more = await commands.run('add_map_layer', { chart: 'Kommunerna', dataset: meta.id }, trusted);
    assert.ok(more.ok && more.result.layers === 2, JSON.stringify(more));
    const notMap = await commands.run('add_map_layer', { chart: bar.result.id, dataset: meta.id }, trusted);
    assert.ok(!notMap.ok && notMap.error === t('commands.err.map.chart', { name: 'Antal per kommun' }));
    const plain = await datasets.create({ name: 'Kommandoprov utan platser', columns: [{ name: 'a', type: 'text' }], rows: [['x']] });
    created.push(plain.id);
    const noPlaces = await commands.run('create_map', { dataset: plain.id, name: 'x', basemap: null }, trusted);
    assert.ok(!noPlaces.ok && noPlaces.error === t('commands.err.map.places', { name: plain.name }));
    const doc = await commands.run('create_document', { name: 'Kommandoprov mall', body: '# {{datamangd}}\n\nDatamängden har {{antal_rader}} rader och {{antal_kolumner}} kolumner.\n' }, trusted);
    assert.ok(doc.ok, doc.error);
    docIds.push(doc.result.id);
    assert.ok((await documents.list()).some((d) => d.id === doc.result.id && d.name === 'Kommandoprov mall'));
    const made = await commands.run('generate_document', { document: 'Kommandoprov mall', dataset: meta.id, format: 'html' }, trusted);
    assert.ok(made.ok, made.error);
    const name = made.result.files[0];
    assert.ok(/\.html$/.test(name), name);
    const file = commands.take(name);
    const html = await file.blob.text();
    assert.ok(/Kommandoprov diagram/.test(html) && /2 rader/.test(html), 'the rendered document holds the dataset\'s facts: ' + html.slice(0, 300));
    return 'ok';
  });

  test('commands: the CDE calls list the sources, refuse one that is not signed in, and go to the server through the family when it is', async (assert) => {
    const before = (await commands.run('cde_list_sources', {})).result.sources.length;
    // A source as the registry would list it, beside the real ones; the family's calls are replaced on the module.
    const connector = { id: 'cde-cmd-test', name: 'Kommandoserver', baseUrl: 'https://cde.example.test/', family: { type: 'opencde' }, endpoints: [], auth: { type: 'none' } };
    const realList = connectors.list;
    connectors.list = async (...args) => (await realList.apply(connectors, args)).concat([connector]);
    const stubbed = {};
    const stub = (name, fn) => { stubbed[name] = opencde[name]; opencde[name] = fn; };
    try {
      const listed = await commands.run('cde_list_sources', {});
      assert.ok(listed.ok && listed.result.sources.length === before + 1 && listed.result.sources.some((s) => s.id === 'cde-cmd-test' && s.host === 'cde.example.test' && s.signed_in === false), JSON.stringify(listed.result));
      const out = await commands.run('cde_list_projects', { source: 'Kommandoserver' });
      assert.ok(!out.ok && out.error === t('commands.err.cde.signin', { name: 'Kommandoserver' }), 'not signed in: ' + out.error);
      stub('signedIn', (c) => c.id === 'cde-cmd-test');
      stub('projects', async () => [{ project_id: 'p1', name: 'Bygglov' }, { project_id: 'p2', name: 'Rivning' }]);
      const topics = [{ guid: 'g1', server_assigned_id: 'ISSUE-0001', title: 'Spricka i vägg', topic_type: 'Issue', topic_status: 'Open', priority: 'High', labels: ['a', 'b'] }];
      stub('allTopics', async (_c, projectId) => (projectId === 'p1' ? topics : []));
      // fetchTopics calls the family's own allTopics inside the module, so it is replaced as a whole.
      stub('fetchTopics', async (_c, projectId) => ({ columns: ['server_assigned_id', 'guid', 'title', 'topic_status', 'labels'], rows: (projectId === 'p1' ? topics : []).map((x) => [x.server_assigned_id, x.guid, x.title, x.topic_status, x.labels.join(', ')]) }));
      const calls = [];
      stub('createTopic', async (_c, projectId, body) => { calls.push(['topic', projectId, body]); return Object.assign({ guid: 'g2', server_assigned_id: 'ISSUE-0002' }, body); });
      stub('createComment', async (_c, projectId, guid, body) => { calls.push(['comment', projectId, guid, body]); return { guid: 'c1' }; });
      stub('filesList', async () => [{ filename: 'hus.ifc', documentId: 'd1', versionIndex: 2, date: '2026-11-11', model: true, reference: 'r1' }]);
      stub('importFile', async (_c, project, entry) => { calls.push(['import', project.project_id, entry.filename]); return { id: 'ds-x', name: 'hus', kind: 'model' }; });
      const projects = await commands.run('cde_list_projects', { source: 'cde-cmd-test' });
      assert.deepEqual(projects.result.projects, [{ id: 'p1', name: 'Bygglov' }, { id: 'p2', name: 'Rivning' }]);
      const table = await commands.run('cde_list_topics', { source: 'Kommandoserver', project: 'Bygglov' });
      assert.ok(table.ok && table.result.columns.includes('title') && table.result.rows.length === 1 && table.result.rows[0][table.result.columns.indexOf('labels')] === 'a, b', JSON.stringify(table.result));
      const made = await commands.run('cde_create_topic', { source: 'Kommandoserver', project: 'p1', title: 'Fukt i källaren', description: 'Mätt 80 %', status: 'Open', priority: null, type: null }, trusted);
      assert.ok(made.ok && made.result.guid === 'g2' && made.result.number === 'ISSUE-0002', JSON.stringify(made));
      assert.deepEqual(calls[0], ['topic', 'p1', { title: 'Fukt i källaren', description: 'Mätt 80 %', topic_status: 'Open' }]);
      const comment = await commands.run('cde_add_comment', { source: 'Kommandoserver', project: 'Bygglov', topic: 'Spricka i vägg', comment: 'Åtgärdat' }, trusted);
      assert.ok(comment.ok && comment.result.guid === 'c1' && calls[1][2] === 'g1' && calls[1][3].comment === 'Åtgärdat', JSON.stringify(comment));
      const needs = await commands.run('cde_create_topic', { source: 'Kommandoserver', project: 'p1', title: 'x', description: null, status: null, priority: null, type: null });
      assert.ok(!needs.ok && needs.refused, 'a writing command needs approval');
      const files = await commands.run('cde_list_files', { source: 'Kommandoserver', project: 'Rivning' });
      assert.ok(files.ok && files.result.files[0].name === 'hus.ifc' && files.result.files[0].model === true && files.result.files[0].version === 2);
      const fetched = await commands.run('cde_fetch_file', { source: 'Kommandoserver', project: 'Bygglov', file: 'hus.ifc' }, trusted);
      assert.deepEqual([fetched.result.server_version, fetched.result.other_copies], [2, []]); assert.ok(fetched.ok && fetched.result.id === 'ds-x' && calls[2][0] === 'import' && calls[2][1] === 'p1', JSON.stringify(fetched));
      stub('fetchComments', async (_c, projectId, list) => ({ columns: ['topic_guid', 'topic', 'guid', 'date', 'author', 'comment', 'viewpoint_guid'], rows: [[list[0].guid, list[0].title, 'c9', '2026-12-01T10:00:00Z', 'Granskaren', 'Se väggen', 'v1']] }));
      stub('fetchComponents', async (_c, projectId, list) => ({ columns: ['topic', 'topic_guid', 'viewpoint_guid', 'role', 'ifc_guid', 'color'], rows: [[list[0].title, list[0].guid, 'v1', 'selection', '0Vagg', null], [list[0].title, list[0].guid, 'v1', 'coloring', '0Dorr', 'FF0000']] }));
      const whole = await commands.run('cde_read_topic', { source: 'Kommandoserver', project: 'Bygglov', topic: 'spricka i vägg' });
      assert.ok(whole.ok && whole.result.topic.guid === 'g1' && whole.result.comments[0].comment === 'Se väggen' && whole.result.viewpoints === 1 && !whole.result.truncated, JSON.stringify(whole));
      assert.deepEqual(whole.result.elements.map((x) => [x.guid, x.role, x.color]), [['0Vagg', 'selection', null], ['0Dorr', 'coloring', 'FF0000']]);
      const missing = await commands.run('cde_fetch_file', { source: 'Kommandoserver', project: 'Bygglov', file: 'finns-inte.ifc' }, trusted);
      assert.ok(!missing.ok && missing.error === t('commands.err.missing', { what: t('commands.what.file'), ref: 'finns-inte.ifc' }));
      const noProject = await commands.run('cde_list_topics', { source: 'Kommandoserver', project: 'Okänt' });
      assert.ok(!noProject.ok && /Okänt/.test(noProject.error));
    } finally {
      for (const [name, fn] of Object.entries(stubbed)) opencde[name] = fn;
      connectors.list = realList;
    }
    return 'ok';
  });

  test('commands: what a command writes to a CDE goes through the review of personal data, whoever asks for it', async (assert) => {
    const overlays = D.require('ui/overlays'); const flows = D.require('data/flows');
    const connector = { id: 'cde-review-test', name: 'Granskningsserver', baseUrl: 'https://cde.example.test/', family: { type: 'opencde' }, endpoints: [], auth: { type: 'none' } };
    const kept = { list: connectors.list, open: overlays.dialog.open }; const stubbed = {}; const calls = [];
    const stub = (name, fn) => { stubbed[name] = opencde[name]; opencde[name] = fn; };
    connectors.list = async (...args) => (await kept.list.apply(connectors, args)).concat([connector]);
    let shown = 0; let answer = async (/** @type {any} */ _body) => true;
    overlays.dialog.open = async (o) => { if (!o.body.matches('[data-review-issue]')) throw new Error('another dialog'); shown++; return answer(o.body); };
    try {
      stub('signedIn', (c) => c.id === connector.id);
      stub('projects', async () => { calls.push('projects'); return [{ project_id: 'p1', name: 'Bygglov' }]; });
      stub('allTopics', async () => [{ guid: 'g1', title: 'Spricka' }]);
      stub('createTopic', async (_c, _p, body) => { calls.push(body); return Object.assign({ guid: 'g2' }, body); });
      stub('createComment', async (_c, _p, _g, body) => { calls.push(body); return { guid: 'c1' }; });
      const sent = () => calls.filter((x) => x !== 'projects');
      const at = { source: connector.name, project: 'p1' };
      const topic = Object.assign({ title: 'Fukt', description: 'Ring 070-123 45 67', status: 'Open', priority: null, type: null }, at);
      const comment = Object.assign({ topic: 'g1', comment: 'Skriv till nagon@example.test' }, at);
      // The bridge, MCP and the assistant: approved, then reviewed; masked unless the person keeps it, and the answer says so.
      let out = await commands.run('cde_create_topic', topic, { approve: yes });
      assert.ok(out.ok && shown === 1, JSON.stringify(out));
      assert.ok(sent()[0].title === 'Fukt' && sent()[0].topic_status === 'Open' && sent()[0].description.includes('[***]') && !sent()[0].description.includes('070'), JSON.stringify(sent()[0]));
      assert.deepEqual(out.result.changed_in_review, ['description']);
      answer = async (body) => { const sel = body.querySelector('[data-review-issue-texts]'); sel.value = 'keep'; sel.dispatchEvent(new Event('change')); return true; };
      out = await commands.run('cde_add_comment', comment, { approve: yes });
      assert.ok(out.ok && sent()[1].comment === comment.comment && !out.result.changed_in_review, JSON.stringify(out));
      // Cancelled in the review, or stopped by the program while it is open: nothing is sent.
      answer = async () => false;
      out = await commands.run('cde_add_comment', comment, { approve: yes });
      assert.ok(!out.ok && out.refused && out.error === t('commands.err.review'), JSON.stringify(out));
      const stop = new AbortController(); answer = async () => { stop.abort(); return true; };
      out = await commands.run('cde_add_comment', comment, { approve: yes, signal: stop.signal });
      assert.ok(!out.ok && out.error === t('commands.err.cancelled'), JSON.stringify(out));
      assert.equal(sent().length, 2);
      // A flow run by hand, whose steps are not approved one by one, is reviewed too; one that nobody watches is refused before the net.
      answer = async () => true; shown = 0;
      const flow = Object.assign(flows.blank('Granskas'), { id: 'flow_review_test', steps: [{ type: 'command', params: { command: 'cde_add_comment', args: comment } }] });
      const ran = await flows.run(flow, {});
      assert.ok(ran.ok && shown === 1 && sent()[2].comment.includes('[***]'), JSON.stringify(ran));
      const before = calls.length; shown = 0;
      for (const [name, args] of [['cde_create_topic', topic], ['cde_add_comment', comment]]) {
        out = await commands.run(name, args, { trusted: true, unattended: true });
        assert.ok(!out.ok && out.error === t('commands.err.attended', { name }), JSON.stringify(out));
      }
      assert.deepEqual([calls.length, shown], [before, 0]);
      // Nothing personal: no question.
      out = await commands.run('cde_add_comment', Object.assign({}, comment, { comment: 'Åtgärdat' }), { approve: yes });
      assert.ok(out.ok && shown === 0);
      // Every command that sends is marked, and one that is not attended cannot be defined.
      assert.deepEqual(commands.list({ all: true }).map((c) => c.name).filter((n) => commands.get(n).sends), ['fetch_file', 'cde_create_topic', 'cde_add_comment', 'cde_send_library']);
      let refused = ''; try { commands.define({ name: 'send_test', writes: true, sends: true, description: '', parameters: {}, run: async () => null }); } catch (err) { refused = err.message; }
      assert.ok(/attended/.test(refused) && !commands.get('send_test'), 'a command that sends must be attended');
    } finally {
      for (const [name, fn] of Object.entries(stubbed)) opencde[name] = fn;
      connectors.list = kept.list; overlays.dialog.open = kept.open;
    }
  });

  test('commands: the modelling operations for programs on the computer: the catalogue, local reads, steps checked without change, and a change applied as an undoable change set after approval and a clean preview (PLAN AE)', async (assert) => {
    const recipes = D.require('data/recipes');
    const ifcOps = D.require('data/ifc-ops');
    const modelTools = D.require('ai/model-tools');
    const reads = commands.list({ writes: false }).map((c) => c.name);
    for (const n of ['list_operations', 'describe_operation', 'query_model', 'check_model_changes']) assert.ok(reads.includes(n), n + ' reads');
    assert.ok(commands.list({ writes: true }).some((c) => c.name === 'change_model'), 'change_model writes');
    // The catalogue under its old name, which keeps its answer: the operations without the panel's manage_changeset, and only the read tools that stay in the app.
    const cat = await commands.run('model_operations', { name: null });
    assert.ok(cat.ok, cat.error);
    const opNames = cat.result.operations.map((x) => x.name);
    const queryNames = cat.result.queries.map((x) => x.name);
    assert.ok(opNames.includes('create_wall') && opNames.includes('edit_element') && !opNames.includes('manage_changeset'), opNames.join(', '));
    assert.ok(queryNames.includes('query_elements') && queryNames.includes('get_model_overview'), queryNames.join(', '));
    for (const n of ['read_section', 'search_bsdd', 'server_query', 'list_type_libraries', 'render_view', 'plan_or_section']) assert.ok(!queryNames.includes(n), n + ' reaches a service and is left out');
    assert.equal(cat.result.form, 'dataspatium-tools/1');
    const wall = await commands.run('model_operations', { name: 'create_wall' });
    assert.ok(wall.ok && wall.result.kind === 'operation' && wall.result.parameters && wall.result.parameters.properties.start, JSON.stringify(wall.result || wall.error).slice(0, 200));
    const nope = await commands.run('model_operations', { name: 'read_section' });
    assert.ok(!nope.ok && nope.error === t('commands.err.model.tool', { name: 'read_section' }) + ' ' + t('commands.err.own', { name: 'read_section' }), nope.error);

    const model = await datasets.create({ name: 'Kommandoprov modell', columns: [{ name: 'id', type: 'integer' }, { name: 'typ', type: 'text' }], rows: [[1, 'IfcWall']], kind: 'model' });
    created.push(model.id);
    const table = await datasets.create({ name: 'Kommandoprov ingen modell', columns: [{ name: 'a', type: 'text' }], rows: [['x']] });
    created.push(table.id);
    const STEPS = JSON.stringify([
      { tool: 'create_wall', arguments: { storey: 'Plan 1', start: [0, 0], end: [6, 0], thickness: 0.2, height: 2.7, name: 'Vägg S' } },
      { tool: 'set_properties', arguments: { ids: ['new-1'], pset: 'Pset_WallCommon', properties: [{ name: 'FireRating', value: 'EI 60' }] } },
    ]);
    // Checking: each step in words with its ref, nothing applied; a wrong step and wrong JSON are told; a table is no model.
    const checked = await commands.run('check_model_changes', { dataset: model.id, steps: STEPS, preview: null });
    assert.ok(checked.ok && checked.result.wrong === 0 && checked.result.steps.length === 2 && checked.result.steps[0].ref === 'new-1' && checked.result.steps[0].description, JSON.stringify(checked.result || checked.error).slice(0, 300));
    assert.ok(!checked.result.steps[1].error, JSON.stringify(checked.result.steps[1]));
    const bad = await commands.run('check_model_changes', { dataset: model.id, steps: JSON.stringify([{ tool: 'create_wall', arguments: { storey: null, start: [0, 0], end: [0, 0], thickness: 0.2, height: 3, name: null } }, { tool: 'manage_changeset', arguments: { action: 'clear' } }, { tool: 'fly', arguments: {} }]), preview: null });
    assert.ok(bad.ok && bad.result.wrong === 3 && bad.result.steps.every((s) => s.error), JSON.stringify(bad.result).slice(0, 300));
    const json = await commands.run('check_model_changes', { dataset: model.id, steps: '{"tool": "create_wall"}', preview: null });
    assert.ok(!json.ok && json.error === t('commands.err.steps'), json.error);
    // A storey the model does not have is told, with those it has; one an earlier step makes, a ref and building/storey are not.
    const storeyed = await datasets.create({ name: 'Kommandoprov våningar', columns: ['id', 'kategori', 'vaning'].map((name) => ({ name, type: name === 'id' ? 'integer' : 'text' })), rows: [[1, 'byggdel', 'Plan 1'], [2, 'byggdel', 'Plan 2']], kind: 'model' });
    created.push(storeyed.id);
    const wallIn = (storey) => ({ tool: 'create_wall', arguments: { storey, start: [0, 0], end: [6, 0], thickness: 0.2, height: 2.7, name: null } });
    const madeStep = { tool: 'create_storeys_and_grid', arguments: { storeys: [{ name: 'Vind', elevation: 5.4 }], grid: null } };
    const triedIn = await commands.run('check_model_changes', { dataset: storeyed.id, steps: JSON.stringify([wallIn('Plan 7'), wallIn('Vind'), wallIn('plan 1'), wallIn('Hus A/Plan 2'), wallIn(null), madeStep, wallIn('Vind')]), preview: null });
    assert.deepEqual(triedIn.result && triedIn.result.steps.map((s) => !!s.error), [true, true, false, false, false, false, false], JSON.stringify(triedIn.result || triedIn.error).slice(0, 700));
    assert.ok(/Plan 7.*Plan 1, Plan 2/.test(triedIn.result.steps[0].error), triedIn.result.steps[0].error);
    const notModel = await commands.run('check_model_changes', { dataset: table.id, steps: STEPS, preview: null });
    assert.ok(!notModel.ok && notModel.error === t('commands.err.model', { name: table.name }), notModel.error);
    // A preview that nobody can be asked about never starts Python: the read says so (Python is not running in this test).
    const idle = !D.groups.loaded('engines') || !['ready', 'busy'].includes(D.require('data/python-bridge').bridge.state);
    if (idle) {
      const pre = await commands.run('check_model_changes', { dataset: model.id, steps: STEPS, preview: true });
      assert.ok(pre.ok && pre.result.preview && pre.result.preview.error === t('commands.err.python.read'), JSON.stringify(pre.result || pre.error).slice(0, 300));
    }

    // Reading: only the local read tools, through the model tools.
    const realCall = modelTools.call;
    const realPreview = ifcOps.previewChangeset;
    const realApply = recipes.apply;
    const seen = [];
    try {
      modelTools.call = async (id, name, args) => { seen.push([id, name, args]); return { storeys: [{ name: 'Plan 1', elements: 1 }] }; };
      const q = await commands.run('query_model', { dataset: model.name, tool: 'list_storeys', arguments: null });
      assert.ok(q.ok && q.result.storeys[0].name === 'Plan 1' && seen.length === 1 && seen[0][0] === model.id && seen[0][1] === 'list_storeys', JSON.stringify(q));
      const far = await commands.run('query_model', { dataset: model.id, tool: 'search_bsdd', arguments: '{"text": "door"}' });
      assert.ok(!far.ok && seen.length === 1, 'a read tool that asks a service is refused: ' + far.error);
      modelTools.call = async () => ({ error: 'the topology needs the app\'s Python' });
      const err = await commands.run('query_model', { dataset: model.id, tool: 'get_topology', arguments: '{"storey": null}' });
      assert.ok(!err.ok && /Python/.test(err.error), err.error);

      // Changing: approval first; a wrong step or a preview with errors applies nothing; a clean preview applies one step.
      const applied = [];
      const previews = [];
      let errors = 1;
      ifcOps.previewChangeset = async (id, changes, options) => { previews.push([id, JSON.parse(changes), options]); return { report: { errors, findings: errors ? [{ level: 'error', message: 'IfcWall without a storey', ifc_class: 'IfcWall', id: null }] : [] } }; };
      recipes.apply = async (id, op, params) => { applied.push([id, op, params]); return { report: { errors: 0, created: [{ ref: 'new-1', guid: '2X9hOa4kz8Mv0Z5ZbVq6aB', ifc_class: 'IfcWall', name: 'Vägg S' }], changed: [], deleted: [], findings: [] } }; };
      const args = { dataset: model.id, steps: STEPS, note: 'Söderväggen' };
      const refused = await commands.run('change_model', args, { approve: async () => false });
      assert.ok(!refused.ok && previews.length === 0 && applied.length === 0, 'not approved, nothing tried: ' + refused.error);
      const unattended = await commands.run('change_model', args, { trusted: true, unattended: true });
      assert.ok(!unattended.ok && previews.length === 0, 'a flow at start never changes a model: ' + unattended.error);
      const wrongStep = await commands.run('change_model', Object.assign({}, args, { steps: JSON.stringify([{ tool: 'fly', arguments: {} }]) }), { approve: yes });
      assert.ok(wrongStep.ok && wrongStep.result.done === false && wrongStep.result.wrong === 1 && previews.length === 0, JSON.stringify(wrongStep.result));
      let asked = null;
      const failed = await commands.run('change_model', args, { approve: async (cmd, a) => { asked = [cmd.name, a]; return true; } });
      assert.ok(asked && asked[0] === 'change_model' && asked[1].steps === STEPS, 'the person sees the steps');
      assert.ok(failed.ok && failed.result.done === false && failed.result.preview.errors === 1 && /storey/.test(failed.result.preview.findings[0].message) && applied.length === 0, JSON.stringify(failed.result).slice(0, 300));
      errors = 0;
      const done = await commands.run('change_model', args, { approve: yes });
      assert.ok(done.ok && done.result.done === true && done.result.created[0].guid === '2X9hOa4kz8Mv0Z5ZbVq6aB' && done.result.created[0].ref === 'new-1', JSON.stringify(done.result || done.error).slice(0, 300));
      assert.equal(applied.length, 1);
      const [id, op, params] = applied[0];
      assert.ok(id === model.id && op === 'ifc_changeset', op);
      const ops = JSON.parse(params.changes);
      assert.ok(ops.length === 2 && ops[0].tool === 'create_wall' && ops[0].ref === undefined && ops[1].tool === 'set_properties', params.changes.slice(0, 200));
      assert.ok(/^[0-9a-f]{32}$/.test(params.changeset_id) && params.changeset_id === done.result.changeset_id && previews[previews.length - 1][2].changesetId === params.changeset_id, 'the preview and the step derive the same GlobalIds');
      const prov = JSON.parse(params.provenance);
      assert.ok(prov.source === 'bridge' && prov.note === 'Söderväggen', params.provenance);
    } finally {
      modelTools.call = realCall;
      ifcOps.previewChangeset = realPreview;
      recipes.apply = realApply;
    }
    return 'ok';
  });

  test('commands2: cleanup', async (assert) => {
    for (const id of chartIds) await charts.remove(id).catch(() => {});
    for (const id of docIds) await documents.remove(id).catch(() => {});
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
  });
})();

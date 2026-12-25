// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Kontrollera med AI (decision F44 a): record_finding checks each call and resolves the photo and the element, a check writes
 * only Pset_Condition, the agent in check mode records findings and sets the condition through set_properties while create_wall is
 * refused, the panel in the mode Kontrollera lists the findings and saves them as a table and as a BCF 3.0 file read back with bcf-xml and
 * checked against the schema (a picture of the model as the snapshot, the photo as a document without its EXIF), and Skapa ärenden på
 * servern creates one topic per finding with a viewpoint of the element, the photo as a document or a viewpoint of its own, the chosen
 * fields and the model file, on a virtual Dataregium.
 * Mocked provider, no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('ai.lastProvider');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const providers = D.require('ai/providers');
  const agent = D.require('ai/agent');
  const writeTools = D.require('ai/write-tools');
  const checkTools = D.require('ai/check-tools');
  const bcfXml = D.require('data/bcf-xml');
  const http = D.require('api/http');
  const opencde = D.require('api/families/opencde');
  const families = D.require('api/families/databases');
  const connectors = D.require('api/connectors');
  const platformFiles = D.require('platform/files');
  const BASE = 'dataspatium-asset://tests/ai-check';
  const CDE = 'dataspatium-asset://tests/ai-check-cde';
  const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
  const json = (data, status = 200) => ({ kind: 'text', data: JSON.stringify(data), status });
  const world = { calls: 0, script: [], bodies: [] };
  /** One assistant turn with several tool calls. */
  const uses = (...calls) => ({ id: 'm' + world.calls, content: calls.map(([name, input], i) => ({ type: 'tool_use', id: `tu${world.calls}-${i}`, name, input })), stop_reason: 'tool_use', usage: { input_tokens: 80, output_tokens: 30 } });
  const words = (text) => ({ id: 'm' + world.calls, content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 80, output_tokens: 30 } });
  const PIXEL = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
  const SOUTH = { name: 'sydfasad.jpg', label: 'south', mediaType: 'image/jpeg', data: PIXEL, where: { lat: 59.3293, lon: 18.0686, alt: 25 }, when: '2026-05-03T10:15:00' };
  const CORNER = { name: 'hörn.jpg', label: 'photo', mediaType: 'image/jpeg', data: PIXEL };
  /** The requests the virtual servers were sent, with their bodies; the virtual handlers themselves only see addresses. */
  const sent = [];
  const cde = { topics: 0, failTopic: 0, failView: false, rights: false, documents: 0 };
  let realRequest = null; let ds = null; let anthropic = null; let connector = null; let walls = []; const made = [];
  D.net.virtual('tests/ai-check/', async (url) => {
    if (!String(url).endsWith('/v1/messages')) return json({ error: { message: 'no such path' } }, 404);
    const next = world.script[world.calls] || words('Klart.');
    world.calls++;
    return json(typeof next === 'function' ? next() : next);
  });
  /** A virtual Dataregium with a project p-1 whose extensions name the priorities and the topic types; a topic can be made to fail. */
  D.net.virtual('tests/ai-check-cde/', (url) => {
    const path = (url.startsWith(CDE) ? url.slice(CDE.length) : new URL(url).pathname).split('?')[0];
    if (path === '/.well-known/dataregium') return Promise.resolve(json({ server: { name: 'Dataregium', version: '3.0.0' }, apis: { foundation: '1.0', bcf: '3.0', documents: '1.0' }, extensions: {} }));
    if (path === '/foundation/versions') return Promise.resolve(json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] }));
    if (path === '/foundation/1.0/auth') return Promise.resolve(json({ oauth2_auth_url: CDE + '/foundation/oauth2/auth', oauth2_token_url: CDE + '/foundation/oauth2/token' }));
    if (path === '/foundation/oauth2/token') return Promise.resolve(json({ access_token: 'tok', refresh_token: 'r', expires_in: 3600 }));
    if (path === '/foundation/1.0/current-user') return Promise.resolve(json({ id: 'granskare', name: 'Granskare' }));
    // The rights to add documents and to tie a topic to its file come and go with cde.rights.
    if (path === '/bcf/3.0/projects/p-1/extensions') return Promise.resolve(json(Object.assign({ topic_type: ['Issue', 'Request', 'Inspection'], topic_status: ['Open', 'Closed'], priority: ['Low', 'Medium', 'High', 'Critical'], users: ['granskare', 'projektor'], topic_label: ['Arkitekt'], stage: ['Design'] }, cde.rights ? { project_actions: ['createTopic', 'createDocument'], topic_actions: ['createViewpoint', 'updateDocumentReferences', 'updateFiles'] } : {})));
    if (path === '/bcf/3.0/projects/p-1/files_information') return Promise.resolve(json([{ display_information: [{ field_display_name: 'Source', field_value: 'Documents API' }], file: { filename: 'kontrollhus.ifc', reference: CDE + '/documents/1.0/documents/doc-1/versions/1/download' } }]));
    if (path === '/bcf/3.0/projects/p-1/documents') { cde.documents++; return Promise.resolve(json({ guid: 'doc-' + cde.documents, filename: 'photo' }, 201)); }
    const ref = /^\/bcf\/3\.0\/projects\/p-1\/topics\/(t-\d+)\/document_references$/.exec(path);
    if (ref) return Promise.resolve(json({ guid: 'ref-' + ref[1] }, 201));
    const filesOf = /^\/bcf\/3\.0\/projects\/p-1\/topics\/(t-\d+)\/files$/.exec(path);
    if (filesOf) return Promise.resolve(json([]));
    if (path === '/bcf/3.0/projects/p-1/topics') {
      cde.topics++;
      if (cde.topics === cde.failTopic) return Promise.resolve(json({ message: 'priority is not one of the project\'s values' }, 400));
      return Promise.resolve(json({ guid: 't-' + cde.topics, title: 'x' }, 201));
    }
    const vp = /^\/bcf\/3\.0\/projects\/p-1\/topics\/(t-\d+)\/viewpoints$/.exec(path);
    if (vp && cde.failView) return Promise.resolve(json({ message: 'busy' }, 503));
    if (vp) return Promise.resolve(json({ guid: 'vp-' + vp[1] }, 201));
    return Promise.resolve(json({ message: 'Not Found' }, 404));
  });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const bodiesTo = (suffix, method = 'POST') => sent.filter((r) => r.url.startsWith(CDE) && r.url.split('?')[0].endsWith(suffix) && r.method === method).map((r) => JSON.parse(r.body));
  const sentTo = (suffix) => sent.filter((r) => r.url.startsWith(CDE) && r.url.split('?')[0].endsWith(suffix));
  const condition = (id, value, text) => ['set_properties', { ids: [id], pset: 'Pset_Condition', properties: [{ name: 'AssessmentDate', value: checkTools.today() }, { name: 'AssessmentCondition', value }, { name: 'AssessmentDescription', value: text }] }];
  const crack = () => ({ photo: 1, element_id: walls[0].id, title: 'Spricka i putsen', description: 'En spricka från sockeln upp mot fönstret.', condition: 'poor', priority: 'high', action: 'Laga putsen före vintern' });
  const damp = (photo) => ({ photo, element_id: walls[1].guid, title: 'Fuktfläck', description: 'Mörk fläck vid hörnet.', condition: 'fair', priority: 'medium', action: null });

  test('ai check: record_finding checks each call and resolves the photo and the element, and a check writes only Pset_Condition', async (assert) => {
    realRequest = http.request;
    http.request = (req) => { const u = String(req.url); if ((u.startsWith(BASE) || u.startsWith(CDE)) && req.body !== undefined) sent.push({ url: u, method: String(req.method || 'GET'), body: String(req.body), headers: req.headers || {} }); return realRequest(req); };
    ds = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Kontrollhus');
    const engine = (await datasets.ensureOpen(ds.id)).engine;
    const r = await engine.exec("select id, guid, typ, namn from data where namn in ('Vägg 1.1', 'Vägg 1.2') order by namn");
    walls = r[0].values.map(([id, guid, typ, namn]) => ({ id: Number(id), guid: String(guid), typ: String(typ), name: String(namn) }));
    assert.equal(walls.length, 2, 'two walls in the fixture');
    const c = checkTools.create(ds.id);
    assert.deepEqual(await checkTools.call(c, crack(), { photos: [SOUTH] }), { recorded: 1 });
    const f = c.findings[0];
    assert.ok(f.elementId === walls[0].id && f.elementGuid === walls[0].guid && f.elementClass === walls[0].typ && f.elementName === 'Vägg 1.1', JSON.stringify({ id: f.elementId, guid: f.elementGuid, cls: f.elementClass }));
    assert.ok(f.photoName === 'sydfasad.jpg' && f.date === '2026-05-03' && f.lat === 59.3293 && f.lon === 18.0686 && f.picture && f.picture.data === PIXEL, JSON.stringify({ photo: f.photoName, date: f.date, lat: f.lat }));
    assert.deepEqual(await checkTools.call(c, damp(null), { photos: [SOUTH] }), { recorded: 2 }, 'by guid, without a photo');
    assert.ok(c.findings[1].elementId === walls[1].id && c.findings[1].photoName === null && c.findings[1].date === checkTools.today());
    const errors = [
      [Object.assign(crack(), { condition: 'bad' }), 'condition'], [Object.assign(crack(), { priority: 'soon' }), 'priority'], [Object.assign(crack(), { title: ' ' }), 'title'],
      [Object.assign(crack(), { photo: 2 }), 'photo'], [Object.assign(crack(), { element_id: 999999 }), 'no element'], [Object.assign(crack(), { element_id: 'inte-en-guid' }), 'no element'],
    ];
    for (const [args, why] of errors) { const got = await checkTools.call(c, args, { photos: [SOUTH] }); assert.ok(got.error && got.error.includes(why), why + ': ' + JSON.stringify(got)); }
    const alone = await checkTools.call(c, crack(), {});
    assert.ok(alone.error && alone.error.includes('no picture'), 'a photo number without pictures: ' + alone.error);
    assert.equal(c.findings.length, 2, 'refused calls record nothing');
    assert.ok(checkTools.describe(f).includes('Spricka i putsen') && checkTools.describe(f).includes(t('ai.check.condition.poor')) && checkTools.describe(f).includes('sydfasad.jpg'), checkTools.describe(f));
    // The only write of a check.
    const cs = writeTools.create(ds.id);
    assert.ok(checkTools.write(cs, 'create_wall', { storey: null, start: [0, 0], end: [4, 0] }).error.includes('not offered'));
    assert.ok(checkTools.write(cs, 'set_properties', { ids: [walls[0].id], pset: 'Pset_WallCommon', properties: [{ name: 'IsExternal', value: true }] }).error.includes('Pset_Condition'));
    assert.ok(checkTools.write(cs, 'set_properties', { ids: [walls[0].id], pset: 'Pset_Condition', properties: [{ name: 'Colour', value: 'red' }] }).error.includes('AssessmentCondition'));
    assert.ok(checkTools.write(cs, 'set_properties', { ids: [walls[0].id], pset: 'pset_condition', properties: [{ name: 'assessmentcondition', value: 'poor' }] }).ok);
    assert.deepEqual(cs.ops, [{ tool: 'set_properties', ids: [walls[0].id], pset: 'Pset_Condition', properties: { AssessmentCondition: 'poor' }, app: { by: 'ai' } }], 'the names as IFC has them');
    const schema = checkTools.TOOLS[0];
    assert.ok(schema.name === 'record_finding' && ['photo', 'element_id', 'title', 'description', 'condition', 'priority', 'action'].every((k) => k in schema.parameters.properties), 'the schema');
    assert.deepEqual(schema.parameters.properties.condition.enum, ['good', 'fair', 'poor', 'critical']);
    assert.deepEqual(schema.parameters.properties.priority.enum, ['low', 'medium', 'high', 'urgent']);
    return 'ok';
  }, 20000);

  test('ai check: in check mode the agent records the findings and sets Pset_Condition through set_properties, and create_wall is refused', async (assert) => {
    anthropic = await providers.save({ id: 'ai-check-anthropic', kind: 'anthropic', name: 'Mock check', baseUrl: BASE + '/a/', model: 'claude-test' });
    providers.setKey(anthropic.id, 'sk-test-check');
    await providers.setPolicy('ask');
    world.calls = 0; world.script = [
      () => uses(['get_model_overview', {}]),
      () => uses(['query_elements', { ifc_class: walls[0].typ, storey: null, name_contains: null, property_set: null, property_name: null, property_value: null, missing_property: null, limit: null }]),
      () => uses(['record_finding', crack()], ['record_finding', damp(2)], condition(walls[0].id, 'poor', 'Spricka i putsen'), condition(walls[1].id, 'fair', 'Fuktfläck'),
        ['create_wall', { storey: null, start: [0, 0], end: [4, 0], thickness: 0.2, height: 3, name: 'Ny vägg' }]),
      () => words('Två fynd. Hög prioritet: spricka i putsen. Medel: fuktfläck.'),
    ];
    sent.length = 0;
    const cs = writeTools.create(ds.id);
    const findings = checkTools.create(ds.id);
    const images = [Object.assign({ caption: 'Bild 1: Fasad mot söder, sydfasad.jpg' }, SOUTH), Object.assign({ caption: 'Bild 2: Foto, hörn.jpg' }, CORNER)];
    const out = await agent.ask({ provider: anthropic, datasetId: ds.id, question: 'Kontrollera fasaderna mot fotona', changeset: cs, check: true, findings, images });
    assert.equal(out.stopped, 'answered');
    assert.ok(out.findings === findings && findings.findings.length === 2, 'two findings in the panel\'s list');
    assert.ok(findings.findings[0].photoName === 'sydfasad.jpg' && findings.findings[1].photoName === 'hörn.jpg' && findings.findings[1].elementId === walls[1].id, 'photos and elements resolved');
    assert.deepEqual(cs.ops.map((op) => [op.tool, op.pset, op.properties.AssessmentCondition]), [['set_properties', 'Pset_Condition', 'poor'], ['set_properties', 'Pset_Condition', 'fair']]);
    const refused = out.steps.find((s) => s.name === 'create_wall');
    assert.ok(refused && refused.error && refused.error.includes('not offered'), 'create_wall refused: ' + (refused && refused.error));
    assert.ok(/Hög prioritet/.test(out.answer), out.answer);
    const bodies = sent.filter((x) => x.url.startsWith(BASE)).map((x) => JSON.parse(x.body));
    const first = bodies[0];
    assert.ok(first.system.includes('record_finding') && first.system.includes('Pset_Condition') && first.system.endsWith(`Today is ${checkTools.today()}.`), 'the check\'s system text with today');
    const names = first.tools.map((x) => x.name);
    assert.ok(['record_finding', 'set_properties', 'preview_changeset', 'get_element', 'query_elements'].every((n) => names.includes(n)), names.join(', '));
    assert.ok(['create_wall', 'create_slab', 'create_opening', 'delete_elements', 'set_site', 'assign', 'transform_elements', 'manage_changeset', 'create_storeys_and_grid'].every((n) => !names.includes(n)), 'no other write tools: ' + names.join(', '));
    const tool = first.tools.find((x) => x.name === 'record_finding');
    assert.ok(tool.input_schema.required.length === 7 && tool.input_schema.additionalProperties === false && tool.input_schema.properties.condition.enum.length === 4, 'the strict schema');
    assert.equal(first.max_tokens, 4000);
    const content = first.messages[0].content;
    assert.ok(Array.isArray(content) && content.length === 5 && content[1].text === 'Bild 1: Fasad mot söder, sydfasad.jpg' && content[2].type === 'image' && content[3].text === 'Bild 2: Foto, hörn.jpg', 'the captions before the pictures');
    const results = bodies[3].messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])).filter((b) => b.type === 'tool_result');
    assert.ok(results.some((b) => String(b.content) === '[data from the model] {"recorded":1}') && results.some((b) => String(b.content) === '[data from the model] {"recorded":2}'), 'the numbers went back as data');
    // The budget of a check: 24 turns.
    world.calls = 0; world.script = Array.from({ length: 30 }, () => () => uses(['list_storeys', {}]));
    const long = await agent.ask({ provider: anthropic, datasetId: ds.id, question: 'Kontrollera', changeset: writeTools.create(ds.id), check: true });
    assert.ok(long.stopped === 'budget' && world.calls === 24 && long.findings && long.findings.findings.length === 0, `stopped ${long.stopped} after ${world.calls} turns`);
    return 'ok';
  }, 30000);

  test('ai check: the panel in the mode Kontrollera lists the findings, saves them as a table and exports them as BCF', async (assert) => {
    const bounds = (ids) => (ids.includes(walls[0].id) ? { min: [0, 0, 0], max: [4, 0.2, 2.5] } : null);
    // The model view's pictures: a canvas larger than BCF allows, so that the limit shows.
    const shots = [];
    const pictures = async (list) => { shots.push(...list); const c = document.createElement('canvas'); c.width = 1600; c.height = 1000; c.getContext('2d').fillRect(0, 0, 10, 10); return list.map(() => c.toDataURL('image/png')); };
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, { datasetId: ds.id, mode: 'check', preview: () => {}, bounds, pictures });
    document.body.appendChild(panel.el);
    const realDownload = platformFiles.download;
    const downloads = [];
    try {
      // The providers first, then the panel drawn with them (under load the second comes a moment later).
      await waitFor(() => panel.state.providers.length && panel.el.querySelector('[data-ai-mode]'), 3000, 'the providers');
      assert.equal(panel.state.mode, 'check');
      assert.equal(/** @type {any} */ (panel.el.querySelector('[data-ai-mode]')).value, 'check');
      assert.ok(panel.el.textContent.includes(t('ai.title.check')), 'the title');
      assert.equal(panel.el.querySelector('[data-ai-ask]').getAttribute('label'), t('ai.check.run'));
      assert.ok(panel.el.querySelector('[data-ai-attach]') && panel.el.querySelector('[data-ai-label]'), 'the attach row with labels, as in the build mode');
      assert.equal(panel.el.querySelector('[data-ai-check]').getAttribute('data-ai-check'), '0', 'the empty list');
      assert.ok(!panel.el.querySelector('[data-ai-check-server]'), 'no server button for a model from a file');
      panel.attach([SOUTH, CORNER]);
      assert.equal(panel.el.querySelector('[data-ai-attachments]').getAttribute('data-ai-attachments'), '2');
      panel.state.providerId = anthropic.id;
      world.calls = 0; world.script = [
        () => uses(['record_finding', crack()], ['record_finding', damp(2)], condition(walls[0].id, 'poor', 'Spricka i putsen')),
        () => words('Två fynd.'),
      ];
      sent.length = 0;
      await panel.ask('Kontrollera fasaderna');
      assert.equal(panel.state.error, '', 'no error');
      const rows = panel.el.querySelectorAll('[data-ai-check-finding]');
      assert.equal(rows.length, 2, 'one row per finding');
      const row = rows[0];
      assert.ok(row.getAttribute('data-ai-check-condition') === 'poor' && row.getAttribute('data-ai-check-priority') === 'high', 'the codes');
      const text = row.textContent;
      assert.ok(text.includes('Spricka i putsen') && text.includes(t('ai.check.badge.condition', { condition: t('ai.check.condition.poor') })) && text.includes(t('ai.check.badge.priority', { priority: t('ai.check.priority.high') })), text);
      assert.ok(text.includes('sydfasad.jpg') && text.includes('Vägg 1.1') && text.includes(t('ai.check.action', { action: 'Laga putsen före vintern' })), text);
      assert.equal(row.querySelectorAll('dm-badge').length, 2, 'condition and priority as badges');
      assert.ok(panel.el.querySelector('[data-ai-changeset]') && panel.state.changeset.ops.length === 1 && panel.el.querySelector('[data-ai-preview]'), 'the condition previewed and approved as in Ändra');
      const content = JSON.parse(sent.find((x) => x.url.startsWith(BASE)).body).messages[0].content;
      assert.ok(content[1].text.includes(t('ai.build.label.south')) && content[1].text.includes('59.32930, 18.06860') && content[2].type === 'image', content[1].text);
      // Spara fynden som tabell.
      const meta = await panel.check.save();
      assert.ok(meta && meta.name === t('ai.check.table.name', { name: 'Kontrollhus' }), meta && meta.name);
      made.push(meta.id);
      assert.deepEqual((await datasets.columns(meta.id)).map((c) => c.name), ['foto', 'element_id', 'element_guid', 'titel', 'beskrivning', 'skick', 'prioritet', 'atgard', 'datum', 'lat', 'lon', 'ifc_klass', 'element_namn', 'vaning', 'byggdel']);
      const saved = await datasets.query(meta.id);
      assert.deepEqual(saved[0], ['sydfasad.jpg', walls[0].id, walls[0].guid, 'Spricka i putsen', 'En spricka från sockeln upp mot fönstret.', 'poor', 'high', 'Laga putsen före vintern', '2026-05-03', 59.3293, 18.0686, walls[0].typ, 'Vägg 1.1', 'Plan 1', 2]);
      assert.deepEqual(saved[1], ['hörn.jpg', walls[1].id, walls[1].guid, 'Fuktfläck', 'Mörk fläck vid hörnet.', 'fair', 'medium', null, checkTools.today(), null, null, walls[1].typ, 'Vägg 1.2', 'Plan 1', 2], 'the class, storey and building part: load-bearing walls are the frame');
      const skick = (await datasets.columns(meta.id)).find((c) => c.name === 'skick');
      assert.ok(skick.valueLabels && skick.valueLabels.labels.some(([code, label]) => code === 'poor' && label === t('ai.check.condition.poor')), 'the words as value labels');
      assert.ok(panel.el.querySelector('[data-ai-check-saved]'), 'the line about the table');
      // Exportera som BCF.
      platformFiles.download = (blob, name) => { downloads.push({ blob, name }); };
      const blob = await panel.check.exportBcf();
      assert.ok(blob && downloads.length === 1 && /\.bcfzip$/.test(downloads[0].name), JSON.stringify(downloads.map((d) => d.name)));
      const read = await bcfXml.read(new Uint8Array(await downloads[0].blob.arrayBuffer()));
      assert.equal(read.version, '3.0');
      assert.equal(read.topics.length, 2, 'one topic per finding');
      const topic = read.topics.find((x) => x.title === 'Spricka i putsen');
      const other = read.topics.find((x) => x.title === 'Fuktfläck');
      assert.ok(topic && other && topic.priority === 'High' && other.priority === 'Medium' && topic.topic_type === 'Inspection', JSON.stringify(read.topics.map((x) => [x.title, x.priority, x.topic_type])));
      assert.ok(topic.description.includes('En spricka från sockeln') && topic.description.includes(t('ai.check.badge.condition', { condition: t('ai.check.condition.poor') })) && topic.description.includes(walls[0].guid), topic.description);
      const selected = (guid) => read.components.filter((x) => x.topic_guid === guid && x.role === 'selection').map((x) => x.ifc_guid);
      assert.deepEqual(selected(topic.guid), [walls[0].guid]); assert.deepEqual(selected(other.guid), [walls[1].guid]);
      // The snapshot is a picture of the model from the viewpoint's camera with the element coloured; the photo is a document.
      const snaps = read.snapshots.filter((x) => x.topic_guid === topic.guid);
      const size = snaps[0] && bcfXml.imageSize(snaps[0].bytes);
      assert.ok(snaps.length === 1 && snaps[0].type === 'image/png' && size && size.width === 1500 && size.height === 938, 'a picture of the model within 1500 px: ' + JSON.stringify(size));
      assert.equal(read.snapshots.length, 2, 'both findings have an element');
      assert.ok(shots.length === 2 && shots[0].viewpoint.perspective_camera && shots[0].colors[0].ids[0] === walls[0].id && shots[1].colors[0].ids[0] === walls[1].id, 'the model view drew each element coloured from its camera');
      const photoRef = topic.document_references.find((r) => r.document_guid);
      const photoDoc = photoRef && read.documents.find((d) => d.guid === photoRef.document_guid);
      assert.ok(photoDoc && photoDoc.filename === 'sydfasad.jpg' && photoDoc.bytes[0] === 0xff && photoDoc.bytes[1] === 0xd8 && photoRef.description === t('ai.check.photo.document', { name: 'sydfasad.jpg' }), 'the photo as a document of the topic');
      assert.deepEqual(read.documents.map((d) => d.filename), ['sydfasad.jpg', 'hörn.jpg'], 'one photo per finding');
      const colored = read.components.filter((x) => x.topic_guid === topic.guid && x.role === 'coloring');
      assert.ok(colored.length === 1 && colored[0].ifc_guid === walls[0].guid && /^[0-9A-F]{6}$/.test(colored[0].color), 'the element coloured: ' + JSON.stringify(colored));
      assert.ok(topic.header_files.length === 1 && topic.header_files[0].filename === 'testhus.ifc' && bcfXml.isIfcGuid(topic.header_files[0].ifc_project) && topic.header_files[0].date === '2026-11-04T12:00:00', 'the model file in the header: ' + JSON.stringify(topic.header_files));
      assert.equal(topic.creation_author, bcfXml.authorOf(null, await D.require('data/comments').author()), 'the name entered for comments, or the tool');
      assert.ok(topic.topic_status === 'Open' && read.extensions.topic_type.includes('Inspection'), 'a status, and extensions.xml');
      const invalid = await D.require('tests/bcf-schema-check').checkBlob(downloads[0].blob);
      if (invalid) assert.deepEqual(invalid, [], 'valid BCF 3.0');
      const vp = read.viewpoints.find((x) => x.topic_guid === topic.guid);
      const p = vp && vp.perspective_camera && vp.perspective_camera.camera_view_point;
      assert.ok(p && p.x > 2 && p.y < 0.1 && p.z > 1.25, 'the camera frames the wall from the south-east above: ' + JSON.stringify(p));
      // A picture that kept its EXIF (one the browser could not shrink) leaves without its position.
      const exif = D.require('data/exif');
      const tagged = exif.insertApp1(Uint8Array.from(atob(PIXEL), (ch) => ch.charCodeAt(0)), exif.buildApp1({ lat: 59.3293, lon: 18.0686, dateTimeOriginal: '2026-05-03T10:15:00' }));
      assert.ok(Number.isFinite(exif.parse(tagged).lat), 'the photo carries a position');
      const view = panel.check.viewOf({ picture: { mediaType: 'image/jpeg', data: btoa(String.fromCharCode(...tagged)) }, elementGuid: null, elementId: null });
      let lat = null;
      try { const m = exif.parse(view.photo.bytes); lat = m && m.lat; } catch (_e) { lat = null; }
      assert.ok(!Number.isFinite(lat) && btoa(String.fromCharCode(...view.photo.bytes)) === PIXEL && !view.viewpoint, 'the photo without its EXIF, and no viewpoint without an element');
    } finally { platformFiles.download = realDownload; panel.destroy(); panel.el.remove(); }
    return 'ok';
  }, 30000);

  test('ai check: the answer, the findings and the mode wait for the model\'s next panel until they are cleared (G561)', async (assert) => {
    const make = (/** @type {any} */ o) => D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, Object.assign({ datasetId: ds.id, keepTalk: true }, o)); const talk = D.require('ui/bearbeta/ai-talk'); talk.drop(ds.id);
    const seen = (/** @type {any} */ p) => [p.state.mode, p.state.answer, p.state.findings.findings.length, p.state.exchanges.length, p.state.history.length];
    let p = make({ mode: 'check' }); document.body.appendChild(p.el);
    try {
      await waitFor(() => p.state.providers.length, 3000, 'the providers'); p.state.providerId = anthropic.id; p.attach([SOUTH]);
      world.calls = 0; world.script = [() => uses(['record_finding', crack()]), () => words('Ett fynd.')]; await p.ask('Kontrollera fasaden'); assert.equal(p.state.error, '');
      const was = seen(p); assert.deepEqual(was, ['check', 'Ett fynd.', 1, 1, 2]);
      p.destroy(); p.el.remove(); p = make({ mode: 'ask' }); document.body.appendChild(p.el); assert.deepEqual(seen(p), was, 'back in the model');
      await waitFor(() => p.el.querySelector('[data-ai-check-finding]') && p.el.querySelector('[data-ai-answer]'), 3000, 'the finding and the answer in the panel');
      // One opened to change something keeps its own mode, and the findings are still there.
      p.destroy(); p.el.remove(); p = make({ mode: 'change' }); document.body.appendChild(p.el); assert.deepEqual(seen(p), ['change'].concat(/** @type {any[]} */ (was.slice(1))));
      assert.equal(talk.lay('another-model', {}, true), false, 'another model has none of it');
      const clear = /** @type {any} */ (await waitFor(() => p.el.querySelector('[data-ai-clear]'), 3000, 'Rensa samtalet')); clear.querySelector('button').click();
      const dialog = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant="danger"]'), 3000, 'the question about the findings')); (dialog.querySelector('button') || dialog).click();
      await waitFor(() => !p.state.findings.findings.length, 3000, 'cleared'); assert.deepEqual(seen(p), ['change', '', 0, 0, 0]);
      p.destroy(); p.el.remove(); p = make({ mode: 'ask' }); assert.deepEqual(seen(p), ['ask', '', 0, 0, 0], 'cleared for the next panel too');
    } finally { p.destroy(); p.el.remove(); talk.drop(ds.id); }
    return 'ok';
  }, 30000);

  test('ai check: Skapa ärenden på servern makes one topic per finding with a viewpoint of the element, the photo as a document or a viewpoint of its own, the chosen fields and the model file, and sends a failed one again', async (assert) => {
    connector = (await families.createConnector('opencde', { baseUrl: CDE, clientId: 'dataspatium', clientSecret: '' })).connector;
    const meta = await datasets.get(ds.id);
    await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source || { kind: 'file' }, { cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: 'p-1', projectName: 'Testprojekt', documentId: 'doc-1', versionIndex: 1 } }) });
    const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, { datasetId: ds.id, mode: 'check', preview: () => {} });
    document.body.appendChild(panel.el);
    try {
      await waitFor(() => panel.state.providers.length, 3000, 'the providers');
      assert.ok(!panel.el.querySelector('[data-ai-check-server]'), 'not signed in: no button');
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${new URL(url).searchParams.get('redirect_uri')}?code=abc&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      await panel.load();
      // The findings as the AI records them in a check.
      await checkTools.call(panel.state.findings, crack(), { photos: [SOUTH] });
      await checkTools.call(panel.state.findings, Object.assign(damp(null), { priority: 'urgent' }), { photos: [SOUTH] });
      panel.attach([]);
      const button = /** @type {any} */ (panel.el.querySelector('[data-ai-check-server]'));
      assert.ok(button && !button.disabled, 'signed in: Skapa ärenden på servern');
      // First press: the person may not add documents or tie topics to files, and the second topic fails.
      sent.length = 0; cde.topics = 0; cde.failTopic = 2; cde.rights = false; cde.documents = 0;
      const first = await panel.check.createIssues({ confirmed: true });
      assert.ok(first && first.made === 1 && first.failed.length === 1 && first.failed[0].n === 2, JSON.stringify(first));
      assert.ok(panel.el.querySelector('[data-ai-check-failed]') && /Fuktfläck/.test(panel.el.querySelector('[data-ai-check-failed]').textContent), 'the failed finding reported');
      const topics = bodiesTo('/projects/p-1/topics');
      assert.equal(topics.length, 2, 'two topics tried');
      assert.ok(topics[0].title === 'Spricka i putsen' && topics[0].priority === 'High' && topics[0].topic_type === 'Inspection' && topics[0].description.includes('En spricka från sockeln'), JSON.stringify(topics[0]).slice(0, 300));
      assert.ok(!topics[0].description.includes('59.329'), 'the photo\'s position stays out unless kept: ' + topics[0].description);
      assert.ok(!('topic_status' in topics[0]) && !('assigned_to' in topics[0]), 'nothing chosen: the server\'s defaults');
      const vps = bodiesTo('/topics/t-1/viewpoints');
      assert.equal(vps.length, 2, 'a viewpoint of the element, and one of the photo');
      assert.ok(!vps[0].snapshot && vps[0].perspective_camera && vps[0].components.selection[0].ifc_guid === walls[0].guid && vps[0].components.coloring[0].components[0].ifc_guid === walls[0].guid, 'the element selected and coloured, with a camera');
      assert.ok(vps[1].snapshot && vps[1].snapshot.snapshot_type === 'jpg' && vps[1].snapshot.snapshot_data === PIXEL && !vps[1].perspective_camera && !vps[1].components, 'without the right to add documents, the photo is a viewpoint of its own');
      assert.ok(!sentTo('/projects/p-1/documents').length && !sentTo('/topics/t-1/files').length, 'no document and no file without the rights');
      // Second press: with the rights, the fields the person chose, and a third finding with a photo.
      await checkTools.call(panel.state.findings, Object.assign(crack(), { title: 'Rost på räcket' }), { photos: [SOUTH] });
      cde.failTopic = 0; cde.rights = true;
      const fields = { topic_status: 'Closed', assigned_to: 'projektor', labels: ['Arkitekt', 'Okänd part'], stage: 'Design', due_date: '2026-12-01T00:00:00Z' };
      const second = await panel.check.createIssues({ confirmed: true, fields });
      assert.ok(second && second.made === 2 && !second.failed.length, JSON.stringify(second));
      const again = bodiesTo('/projects/p-1/topics');
      assert.ok(again.length === 4 && again[2].title === 'Fuktfläck' && again[2].priority === 'Critical' && again[3].title === 'Rost på räcket', 'urgent as the project\'s Critical');
      assert.ok(again[2].topic_status === 'Closed' && again[2].assigned_to === 'projektor' && again[2].stage === 'Design' && again[2].due_date === '2026-12-01T00:00:00Z', 'the chosen status, assignee, stage and due date: ' + JSON.stringify(again[2]).slice(0, 300));
      assert.deepEqual(again[2].labels, ['Arkitekt'], 'the responsible party as a label, only from the project\'s list');
      const vp2 = bodiesTo('/topics/t-3/viewpoints');
      assert.ok(vp2.length === 1 && !vp2[0].snapshot && vp2[0].components.selection[0].ifc_guid === walls[1].guid && vp2[0].perspective_camera, 'no photo: the element alone');
      assert.equal(bodiesTo('/topics/t-4/viewpoints').length, 1, 'the photo is no viewpoint now');
      const upload = sentTo('/projects/p-1/documents');
      assert.ok(upload.length === 1 && /filename="sydfasad\.jpg"/.test(upload[0].headers['Content-Disposition']) && upload[0].headers['Content-Type'] === 'image/jpeg', 'the photo as a project document');
      assert.deepEqual(bodiesTo('/topics/t-4/document_references'), [{ document_guid: 'doc-1', description: t('ai.check.photo.document', { name: 'sydfasad.jpg' }) }], 'and a document reference on the topic');
      const facts = (await datasets.get(ds.id)).model;
      const want = [{ ifc_project: facts.projectGuid, reference: CDE + '/documents/1.0/documents/doc-1/versions/1/download', filename: 'kontrollhus.ifc' }];
      assert.deepEqual(bodiesTo('/topics/t-3/files', 'PUT'), [want], 'the topic tied to the model\'s entry in files_information, with the IfcProject');
      assert.deepEqual(bodiesTo('/topics/t-4/files', 'PUT'), [want]);
      assert.equal(panel.el.querySelectorAll('[data-ai-check-issued]').length, 3, 'every row says so');
      assert.equal(panel.el.querySelector('[data-ai-check-sent]').getAttribute('data-ai-check-sent'), '3');
      assert.equal(await panel.check.createIssues({ confirmed: true }), null, 'nothing left to send');
      // The viewpoint does not arrive: the rest is kept in the browser, for Ärenden too, and goes on with the same topic (P-1928).
      const drafts = D.require('api/issue-drafts'); const waiting = async () => (await drafts.list()).filter((d) => d.connectorId === connector.id);
      await checkTools.call(panel.state.findings, Object.assign(crack(), { title: 'Lös list' }), { photos: [SOUTH] }); const before = cde.topics; cde.failView = true;
      const broken = await panel.check.createIssues({ confirmed: true }); cde.failView = false;
      assert.ok(broken.made === 0 && broken.failed.length === 1 && cde.topics === before + 1, JSON.stringify(broken));
      const kept = await waiting(); assert.ok(kept.length === 1 && kept[0].body.title === 'Lös list' && kept[0].topic.guid === 't-' + cde.topics && kept[0].viewpoints.length === 1, 'the draft with its topic and its view');
      const rest = await panel.check.createIssues({ confirmed: true }); assert.ok(rest.made === 1 && !rest.failed.length && cde.topics === before + 1, 'no topic more: ' + JSON.stringify(rest));
      assert.ok(bodiesTo(`/topics/t-${cde.topics}/viewpoints`).every((v, _i, all) => v.guid && v.guid === all[0].guid) && !(await waiting()).length, 'the same viewpoint, and nothing waits');
    } finally {
      panel.destroy(); panel.el.remove();
      await datasets.updateMeta(ds.id, { source: meta.source || { kind: 'file' } });
    }
    return 'ok';
  }, 30000);

  test('ai check: cleanup', async (assert) => {
    for (const id of made) await datasets.remove(id).catch(() => {});
    if (ds) await datasets.remove(ds.id).catch(() => {});
    if (anthropic) await providers.remove(anthropic.id).catch(() => {});
    if (connector) { await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id).catch(() => {}); }
    if (realRequest) http.request = realRequest;
    D.net.unvirtual('tests/ai-check/'); D.net.unvirtual('tests/ai-check-cde/');
    assert.ok(true);
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a type library put on the server (P-532, ui/share/library-send): where it can go, a new library and the next version,
 * the project's own file made its library, the review first, one POST a click, and the button in Typer. A virtual server; no network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const SRV = 'dataspatium-asset://tests/library-send-srv';
  const PROJECT = 'aa1d2e3f-1111-4222-8333-444455556666';
  const DOCS = '/documents/1.0';
  /** A library of one wall type; `author` in its header is what the review finds. */
  const library = (author) => ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');", `FILE_NAME('typer.ifc','2026-12-05T12:00:00',('${author}'),(''),'','','');`,
    "FILE_SCHEMA(('IFC4'));", 'ENDSEC;', 'DATA;', "#1=IFCPROJECT('4O2Fr$t4X7Zf8NOew3FLOI',$,'Typer',$,$,$,$,$,#9);", "#2=IFCPROJECTLIBRARY('4O2Fr$t4X7Zf8NOew3FLOJ',$,'Egna typer',$,$,$,$,$,$);",
    "#3=IFCRELDECLARES('4O2Fr$t4X7Zf8NOew3FLOK',$,$,$,#1,(#2));", "#4=IFCWALLTYPE('1TypbibliotekVaggTyp09',$,'YV-09',$,$,$,$,$,$,.SOLIDWALL.);", "#7=IFCRELDECLARES('4O2Fr$t4X7Zf8NOew3FLOL',$,$,$,#2,(#4));",
    '#8=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#9=IFCUNITASSIGNMENT((#8));', 'ENDSEC;', 'END-ISO-10303-21;'].join('\n') + '\n';
  const json = (data, status = 200) => ({ kind: 'text', data: JSON.stringify(data), status });
  const posts = []; let refuse = 0;
  D.net.virtual('tests/library-send-srv/', async (url, init) => {
    const rest = url.slice(SRV.length); const path = rest.split('?')[0]; const method = String((init && init.method) || 'GET').toUpperCase();
    if (path === '/.well-known/dataregium') return json({ server: { name: 'Dataregium', version: '0.6.0' }, apis: { foundation: '1.0', documents: '1.0' }, scopes: ['documents'], limits: {}, links: {},
      extensions: { containers: { enabled: true, parts: ['list', 'type_libraries', 'organisations'], type_libraries_url: DOCS + '/projects/{project_id}/type-libraries', my_type_libraries_url: DOCS + '/my/type-libraries',
        organisation_type_libraries_url: DOCS + '/organisations/{organisation_id}/type-libraries', asset_type_libraries_url: 'https://elsewhere.invalid/{asset_id}', project_organisation_url: DOCS + '/projects/{project_id}/organisation' } } });
    if (path === '/foundation/versions') return json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] });
    if (path === '/foundation/1.0/auth') return json({ oauth2_auth_url: SRV + '/a', oauth2_token_url: SRV + '/t', oauth2_pkce_required: true });
    if (path === '/t') return json({ access_token: 'lib-tok', refresh_token: 'lib-r', expires_in: 3600, token_type: 'bearer' });
    if (method === 'POST') {
      const body = init.body instanceof Blob ? new Uint8Array(await init.body.arrayBuffer()) : init.body;
      const headers = {}; new Headers(init.headers || {}).forEach((v, k) => { headers[k] = v; });
      posts.push({ path: rest, disposition: headers['content-disposition'] || '', text: typeof body === 'string' ? body : new TextDecoder().decode(body) });
      return refuse ? json({ message: 'no' }, refuse) : json({ id: 'lib-new', name: 'x', version: 1 }, 201);
    }
    if (path === DOCS + `/projects/${PROJECT}/organisation`) return json({ organisation: { organisation_id: 'org-1', name: 'Kommunen' }, asset: { asset_id: 'as-1', name: 'Skolan' } });
    if (path === DOCS + '/my/type-libraries') return json({ items: [{ id: 'lib-1', name: 'Mina typer', version: 3 }] });
    if (path.endsWith('/type-libraries')) return json({ items: [] });
    return json({ message: 'Not Found' }, 404);
  });
  const made = []; let connector = null; let opened = [];
  /** @type {(o: any) => any} */ let answer = () => true;
  const ctx = { ui: { dialog: { open: async (o) => { opened.push(o.title); return answer(o); } }, toast() {} }, shell: { log() {} }, store: { get: () => ({ datasets: [] }) }, services: { exporter: D.require('io/export') } };
  const pick = (body, attr, value) => { document.body.appendChild(body); const el = body.querySelector(`[${attr}]`); const sel = el.querySelector('select') || el; sel.value = value; sel.dispatchEvent(new Event('change', { bubbles: true })); body.remove(); };
  let model = ''; let clean = ''; let named = '';

  test('a type library on the server: where it can go, a new one, the next version, and the server\'s refusals in words', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['families', 'ai', 'share'], () => resolve(null)).catch(reject));
    const opencde = D.require('api/families/opencde'); const libraries = D.require('api/families/opencde-libraries');
    connector = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: SRV, clientId: 'dm-test-library-send', clientSecret: '' })).connector;
    await opencde.login(connector, { popup: (url) => { const u = new URL(url); return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=c&state=${u.searchParams.get('state')}`); }, redirectUri: 'http://127.0.0.1:8080/oauth-callback.html' });
    const homes = await libraries.homes(connector, PROJECT);
    assert.deepEqual(homes.map((x) => [x.level, x.name]), [['user', ''], ['organisation', 'Kommunen']], 'the asset\'s address on another host is not taken');
    assert.deepEqual(await libraries.kept(connector, homes[0]), [{ id: 'lib-1', name: 'Mina typer', version: 3 }]);
    await libraries.upload(connector, homes[1], { name: 'Väggar & tak', fileName: 'väggar.ifc', bytes: new TextEncoder().encode('ISO') });
    assert.equal(posts[0].path, DOCS + '/organisations/org-1/type-libraries?name=' + encodeURIComponent('Väggar & tak'));
    assert.ok(/\.ifc/.test(posts[0].disposition) && posts[0].text === 'ISO', JSON.stringify(posts[0]));
    await libraries.upload(connector, homes[0], { name: 'x', fileName: 'x.ifc', bytes: new Uint8Array([65]), library: 'lib-1' });
    assert.equal(posts[1].path, DOCS + '/my/type-libraries/lib-1/versions');
    for (const [status, key] of /** @type {Array<[number, string]>} */ ([[403, 'role'], [413, 'size'], [409, 'there']])) {
      refuse = status; const before = posts.length;
      const said = await libraries.upload(connector, homes[0], { name: 'x', fileName: 'x.ifc', bytes: new Uint8Array([65]) }).then(() => '', (e) => e.message);
      assert.equal(said, t('library.send.err.' + key)); assert.equal(posts.length, before + 1, 'once, never by itself again');
    }
    refuse = 0;
  }, 30000);

  test('a type library on the server: the review first, Cancel sends nothing, and the project\'s own file is made its library', async (assert) => {
    const sending = D.require('ui/share/library-send');
    const read = async (text, name) => { const ds = await importer.run(new File([text], 'typer.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, name); made.push(ds.id); return ds.id; };
    model = await read(library(''), 'Huset'); clean = await read(library(''), 'Egna typer'); named = await read(library('Testare Testsson'), 'Typer med namn');
    posts.length = 0; opened = [];
    const error = await sending.send(ctx, clean, model).then(() => '', (e) => e.message);
    assert.equal(error, t('model.types.server.none'), 'a model of the workspace has no server');
    await datasets.updateMeta(model, { source: Object.assign({}, (await datasets.get(model)).source || {}, { cde: { connectorId: connector.id, projectId: PROJECT, documentId: 'doc-hus' } }) });
    answer = () => false;
    assert.equal(await sending.send(ctx, clean, model), null); assert.equal(posts.length, 0, 'Cancel in the choice');
    answer = (o) => o.title === t('library.send.title'); opened = [];
    assert.equal(await sending.send(ctx, named, model), null);
    assert.deepEqual([opened, posts.length], [[t('library.send.title'), t('review.title')], 0], 'the name in the file\'s header is shown, and Cancel there sends nothing');
    // Back from the review the choice is as it was (D4).
    let turn = 0; const was = []; opened = [];
    answer = (o) => { if (o.title !== t('library.send.title')) return turn === 1 ? 'back' : false; const as = o.body.querySelector('[data-library-send-as]'); was.push(as.value); if (!turn++) pick(o.body, 'data-library-send-as', 'lib-1'); return true; };
    assert.equal(await sending.send(ctx, named, model), null); assert.deepEqual([was, opened.length, posts.length], [['', 'lib-1'], 4, 0]);
    answer = (o) => { if (o.title === t('library.send.title')) pick(o.body, 'data-library-send-as', 'lib-1'); return true; };
    const said = await sending.send(ctx, clean, model);
    assert.ok(said && said.includes('Mina typer'), String(said));
    assert.ok(posts.length === 1 && posts[0].path.endsWith('/lib-1/versions') && posts[0].text.startsWith('ISO-10303-21') && posts[0].text.includes('YV-09'), 'the file as the next version: ' + JSON.stringify(posts.map((x) => x.path)));
    // The library is a container of the same project: nothing is uploaded.
    await datasets.updateMeta(clean, { source: { cde: { connectorId: connector.id, projectId: PROJECT, documentId: 'doc-typer' } } });
    answer = () => true; posts.length = 0;
    assert.equal(await sending.send(ctx, clean, model), t('library.send.done.project', { name: 'Egna typer' }));
    assert.ok(posts.length === 1 && posts[0].path === DOCS + `/projects/${PROJECT}/type-libraries`, JSON.stringify(posts));
    assert.deepEqual(JSON.parse(posts[0].text), { document_id: 'doc-typer', level: 'project' });
  }, 60000);

  test('a type library on the server: the button in Typer, for a library of the workspace and a model from a server', async (assert) => {
    const shared = [];
    const panel = D.require('ui/bearbeta/type-library-panel').create({ datasetId: () => model, marked: () => [], add: () => true, onShare: async (id) => { shared.push(id); return 'Klart'; } });
    document.body.appendChild(panel.el);
    try {
      for (let i = 0; i < 200 && !panel.el.querySelector('[data-type-library-share]'); i++) await new Promise((r) => setTimeout(r, 20));
      const button = /** @type {HTMLElement} */ (panel.el.querySelector('[data-type-library-share]'));
      assert.ok(button, 'the button is there');
      button.click();
      for (let i = 0; i < 100 && !panel.el.querySelector('[data-type-library-shared]'); i++) await new Promise((r) => setTimeout(r, 20));
      assert.deepEqual(shared, [panel.state.lib]);
      assert.equal(panel.el.querySelector('[data-type-library-shared]').textContent, 'Klart');
    } finally { panel.gallery.destroy(); panel.el.remove(); }
  }, 30000);

  test('a type library on the server: cleanup', async (assert) => {
    for (const id of made) await datasets.remove(id).catch(() => {});
    if (connector) { await D.require('api/families/opencde').logout(connector).catch(() => {}); await D.require('api/connectors').remove(connector.id).catch(() => {}); }
    D.net.unvirtual('tests/library-send-srv/');
    assert.ok(true);
  });
})();

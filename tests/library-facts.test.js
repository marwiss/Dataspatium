// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what a library's file says of itself (P-3059): read without Python in three schemas, said twice, the step and the form Uppgifter om
 * biblioteket, a type's origin and two libraries with one name, and the command cde_send_library against a virtual server. With `?python=1`
 * the core writes and reads the same facts, the people are taken out in the same step, and a type taken gets the file's version and licence.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const overlays = D.require('ui/overlays');
  const typeLibrary = D.require('data/type-library');
  const WALL = '1TypbibliotekVaggTyp21';
  /** @param {() => any} fn @param {number} ms @param {string} label */
  async function waitFor(fn, ms, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 20)); } }
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  const guid = (/** @type {number} */ n) => '3O2Fr$t4X7Zf8NOew3FL' + String(n).padStart(2, '0');
  const SAID = { name: 'Exempeltyper', version: '3', date: '2026-12-01', publisher: 'Exempelbolaget', location: 'https://example.org/typer.ifc', license: { id: 'CC-BY-4.0', name: 'CC BY 4.0', location: 'https://creativecommons.org/licenses/by/4.0/' } };
  /** A library of one wall type that says SAID of itself; `more` rows come last, and `plain` says nothing. @param {string} schema @param {{more?: string[], plain?: boolean, version?: string, author?: string}} [o] */
  const file = (schema, o = {}) => {
    const old = schema === 'IFC2X3'; const own = old ? 1 : 2; const v = o.version || SAID.version; const l = SAID.license;
    const said = o.plain ? [] : old
      ? ['#20=IFCCALENDARDATE(1,12,2026);', `#21=IFCLIBRARYREFERENCE('${SAID.location}',$,$);`, `#22=IFCLIBRARYINFORMATION('${SAID.name}','${v}',#30,#20,(#21));`, `#24=IFCDOCUMENTREFERENCE('${l.location}',$,$);`, `#25=IFCDOCUMENTINFORMATION('${l.id}','${l.name}',$,(#24),'License',$,$,$,$,$,$,$,$,$,$,$,$);`]
      : [`#22=IFCLIBRARYINFORMATION('${SAID.name}','${v}',#30,'${SAID.date}T00:00:00','${SAID.location}',$);`, `#25=IFCDOCUMENTINFORMATION('${l.id}','${l.name}',$,'${l.location}','License',$,$,$,$,$,$,$,$,$,$,$,$);`];
    return ['ISO-10303-21;', 'HEADER;', "FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');", `FILE_NAME('typer.ifc','2026-12-05T12:00:00',('${o.author || ''}'),(''),'','','');`, `FILE_SCHEMA(('${schema === 'IFC4X3' ? 'IFC4X3_ADD2' : schema}'));`, 'ENDSEC;', 'DATA;',
      `#1=IFCPROJECT('${guid(1)}',#33,'${SAID.name}',$,$,$,$,(#12),#9);`, ...(old ? [] : [`#2=IFCPROJECTLIBRARY('${guid(2)}',#33,'${SAID.name}',$,$,$,$,$,$);`, `#3=IFCRELDECLARES('${guid(3)}',#33,$,$,#1,(#2));`, `#7=IFCRELDECLARES('${guid(7)}',#33,$,$,#2,(#4));`]),
      `#4=IFCWALLTYPE('${WALL}',#33,'YV-21',$,$,$,$,$,$,.${old ? 'STANDARD' : 'SOLIDWALL'}.);`, '#8=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);', '#9=IFCUNITASSIGNMENT((#8));',
      '#10=IFCCARTESIANPOINT((0.,0.,0.));', '#11=IFCAXIS2PLACEMENT3D(#10,$,$);', "#12=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#11,$);",
      '#30=IFCORGANIZATION($,\'Exempelbolaget\',$,$,$);', `#31=IFCPERSON($,'${o.author || 'x'}',$,$,$,$,$,$);`, '#32=IFCPERSONANDORGANIZATION(#31,#30,$);', "#34=IFCAPPLICATION(#30,'1','Provprogram','prov');", '#33=IFCOWNERHISTORY(#32,#34,$,.NOCHANGE.,$,$,$,1764547200);',
      ...said, ...(o.plain ? [] : [`#23=IFCRELASSOCIATESLIBRARY('${guid(23)}',#33,$,$,(#${own}),#22);`, `#26=IFCRELASSOCIATESDOCUMENT('${guid(26)}',#33,$,$,(#${own}),#25);`]), ...(o.more || []), 'ENDSEC;', 'END-ISO-10303-21;'].join('\n') + '\n';
  };
  const made = /** @type {string[]} */ ([]);
  const read = async (/** @type {string} */ text, /** @type {string} */ name) => { const ds = await importer.run(new File([text], 'typer.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, name); made.push(ds.id); return ds.id; };
  const rowsOf = async (/** @type {string} */ text) => (await D.require('data/ifc-step').types(new TextEncoder().encode(text))).libraries;
  /** Answers the dialogs in turn, and gives back the real one. @param {(o: any) => any} answer @param {() => Promise<any>} fn */
  const answering = async (answer, fn) => { const real = overlays.dialog.open; overlays.dialog.open = async (/** @type {any} */ o) => { document.body.appendChild(o.body); try { return await answer(o); } finally { o.body.remove(); } }; try { return await fn(); } finally { overlays.dialog.open = real; } };
  const type = (/** @type {any} */ body, /** @type {string} */ key, /** @type {string} */ value) => { const el = body.querySelector(`[data-library-facts-field="${key}"]`); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); };
  const pick = (/** @type {any} */ body, /** @type {string} */ attr, /** @type {string} */ value) => { const el = body.querySelector(`[${attr}]`); const sel = el.querySelector('select') || el; sel.value = value; sel.dispatchEvent(new Event('change', { bubbles: true })); };
  const ready = () => new Promise((resolve, reject) => D.ensure(['ai', 'families', 'share', 'bearbeta'], () => resolve(null)).catch(reject));

  test('library facts: what the file says is read in three schemas, and nothing is made up', async (assert) => {
    await ready();
    for (const schema of ['IFC4', 'IFC4X3', 'IFC2X3']) {
      const [row, ...rest] = await rowsOf(file(schema)); assert.equal(rest.length, 0);
      const { name, version, date, publisher, location: at, license } = row;
      assert.deepEqual({ name, version, date, publisher, location: at, license }, SAID, schema);
      assert.deepEqual([row.ifc_class, row.missing, row.publisher_is_person, row.information, row.licenses], [schema === 'IFC2X3' ? 'IfcProject' : 'IfcProjectLibrary', [], false, undefined, undefined], schema);
      const [none] = await rowsOf(file(schema, { plain: true }));
      assert.deepEqual([none.version, none.license, none.missing.filter((/** @type {string} */ k) => k !== 'name')], [null, null, ['version', 'date', 'publisher', 'license']], schema);
    }
    // Another name in IfcLibraryInformation is shown beside the library's own; another Purpose is no licence.
    const [other] = await rowsOf(file('IFC4').replace(`IFCLIBRARYINFORMATION('${SAID.name}'`, "IFCLIBRARYINFORMATION('Annat namn'").replace("'License'", "'Licence'"));
    assert.deepEqual([other.name, other.version, other.information.map((/** @type {any} */ x) => x.name), other.license, other.missing], [SAID.name, '3', ['Annat namn'], null, ['license']]);
    const twice = file('IFC4', { more: ["#40=IFCLIBRARYINFORMATION('Annan','7',$,$,$,$);", `#41=IFCRELASSOCIATESLIBRARY('${guid(41)}',$,$,$,(#2),#40);`] }); const [two] = await rowsOf(twice);
    assert.deepEqual([two.version, two.information.map((/** @type {any} */ x) => x.version), two.missing], [null, ['3', '7'], []], 'said twice: both are listed and none is chosen');
    // What a type says of where it came from is not what the library says of itself.
    const [mine] = await rowsOf(file('IFC4').replace('(#2),#22)', '(#4),#22)')); assert.equal(mine.version, null);
  }, 60000);

  test('library facts: the step is checked as the core checks it and said in words, and so are the core\'s refusals', async (assert) => {
    await ready();
    const tools = D.require('ai/write-tools'); const id = await read(file('IFC4', { plain: true }), 'Tomma typer'); const cs = tools.create(id);
    const refused = (/** @type {any} */ args) => String((tools.call(cs, 'set_library_information', args) || {}).error || '');
    for (const at of ['http://example.org', 'https://me@example.org/a', 'https://me:exempel@example.org', 'example.org', 'javascript:alert(1)', 'https://']) assert.ok(/https:\/\//.test(refused({ location: at })), at);
    assert.ok(refused({ date: '2026-02-30' }) && refused({ name: '' }) && refused({ license: { id: 'CC BY', name: 'x' } }) && refused({ license: { id: 'MIT' } }) && refused({}));
    assert.equal(refused(SAID), ''); const op = tools.toModel(cs).find((/** @type {any} */ x) => x.tool === 'set_library_information');
    assert.deepEqual(Object.fromEntries(Object.keys(SAID).map((k) => [k, op[k]])), SAID);
    const words = D.require('ai/core-words');
    for (const [text, key, args] of /** @type {Array<[string, string, any]>} */ ([
      ["the library says more than once what it is (IfcLibraryInformation), and which one to change cannot be known: #4 'A' (1), #5 'B'", 'several', { list: "#4 'A' (1), #5 'B'" }],
      ["the library has several licenses (IfcDocumentInformation), and which one to change cannot be known: #4 'A' (MIT)", 'licenses', { list: "#4 'A' (MIT)" }],
      ["the file has 2 project libraries; say which in project_library: x 'A', y 'B'", 'which', { n: '2' }], ['license location is 300 characters, and IFC2X3 has room for 255', 'long', { n: '300', max: '255' }],
      ['location must be a web address that begins with https://, without a user name or password in it, or null', 'address', {}]])) assert.equal(words.refusalOf(new Error(text)), t('core.err.library.' + key, args), key);
    // What IFC2X3 has no place for is told to the person, by the core's notes in the app's words.
    assert.equal(words.noteOf('IFC2X3 has no place for a library\'s description, so it is left out'), t('core.note.library.description'));
    assert.equal(words.noteOf("IFC2X3 has no place for the terms of library 'Typer' (IfcLibraryInformation.Description), so they are left out: CC BY 4.0"), t('core.note.typelib.terms', { library: 'Typer', text: 'CC BY 4.0' }));
  }, 60000);

  test('library facts: the form asks for what is wrong, sends what was changed alone, and is closed for a file that says two things', async (assert) => {
    await ready();
    const facts = D.require('ui/bearbeta/library-facts'); const [row] = await rowsOf(file('IFC4'));
    let got = await answering((o) => { const go = o.actions.find((/** @type {any} */ x) => x.check); assert.equal(o.body.querySelector('[data-library-facts-nolicense]'), null); type(o.body, 'location', 'http://example.org'); assert.equal(go.check(), false, 'http'); type(o.body, 'location', SAID.location); type(o.body, 'version', '4'); assert.equal(go.check(), true); return true; },
      () => facts.ask({ name: 'x', rows: [row], schema: 'IFC4', people: [] }));
    assert.deepEqual([got, facts.stepsOf(got)], [{ args: { version: '4' }, clean: false }, [['set_library_information', { version: '4' }]]]);
    got = await answering((o) => { pick(o.body, 'data-library-facts-license', ''); assert.ok(o.body.querySelector('[data-library-facts-nolicense]'), 'no licence is said'); return true; }, () => facts.ask({ name: 'x', rows: [row], schema: 'IFC4', people: ['Testare'] }));
    assert.deepEqual(facts.stepsOf(got).map((/** @type {any} */ x) => x[0]), ['tidy_owner_history', 'set_library_information'], 'the people go first'); assert.deepEqual(got.args, { license: {} });
    assert.equal(await answering(() => false, () => facts.ask({ name: 'x', rows: [row], schema: 'IFC4', people: [] })), null);
    const [two] = await rowsOf(file('IFC4', { more: ["#40=IFCLIBRARYINFORMATION('Annan','7',$,$,$,$);", `#41=IFCRELASSOCIATESLIBRARY('${guid(41)}',$,$,$,(#2),#40);`] }));
    await answering((o) => { assert.ok(o.body.querySelector('[data-library-facts-several]')); type(o.body, 'version', '9'); assert.equal(o.actions.find((/** @type {any} */ x) => x.check).check(), false); return false; }, () => facts.ask({ name: SAID.name, rows: [two], schema: 'IFC4', people: [] }));
  }, 60000);

  test('library facts: of two libraries with one name that hold the type the person says which, and the file\'s own version counts', async (assert) => {
    await ready();
    const first = await read(file('IFC4', { version: '2' }), SAID.name); const second = await read(file('IFC4', { version: '4' }), SAID.name);
    // A library that took the type at version 1.
    const taken = await read(file('IFC4', { version: '1', more: [`#40=IFCLIBRARYREFERENCE($,'${WALL}','YV-21',$,$,#22);`, `#41=IFCRELASSOCIATESLIBRARY('${guid(41)}',$,$,$,(#4),#40);`] }), 'Husets typer');
    const rows = await typeLibrary.stale(taken); assert.equal(rows.length, 1);
    assert.deepEqual([rows[0].was, [rows[0], ...rows[0].others].map((/** @type {any} */ x) => [x.library, x.now]).sort()], ['1', [[first, '2'], [second, '4']].sort()]);
    const [given] = await typeLibrary.forChanges([{ tool: 'update_type', library: second, type: WALL }]);
    assert.deepEqual([given.version, given.date, given.uri, given.terms], [null, null, null, null], 'the core takes them from the file');
    const steps = /** @type {any[]} */ ([]); const panel = D.require('ui/bearbeta/type-library-panel').create({ datasetId: () => taken, marked: () => [], ask: async () => true, add: (/** @type {string} */ tool, /** @type {any} */ args) => { steps.push([tool, args.library]); return true; } });
    document.body.appendChild(panel.el);
    try {
      await waitFor(() => panel.el.querySelector('[data-type-library-stale-update]'), 10000, 'the button');
      await answering((o) => { pick(o.body, 'data-type-library-which-lib', second); return true; }, async () => { /** @type {HTMLElement} */ (panel.el.querySelector('[data-type-library-stale-update]')).click(); await waitFor(() => steps.length, 10000, 'the step'); });
      assert.deepEqual(steps, [['update_type', second]]);
    } finally { panel.gallery.destroy(); panel.el.remove(); }
  }, 60000);

  test('library facts: cde_send_library asks first, sends the file byte for byte and says what it does not say of itself', async (assert) => {
    await ready();
    const SRV = 'dataspatium-asset://tests/library-facts-srv'; const DOCS = '/documents/1.0'; const PROJECT = 'aa1d2e3f-1111-4222-8333-444455556677';
    const json = (/** @type {any} */ data, status = 200) => ({ kind: 'text', data: JSON.stringify(data), status }); const posts = /** @type {any[]} */ ([]);
    D.net.virtual('tests/library-facts-srv/', async (/** @type {string} */ url, /** @type {any} */ init) => {
      const rest = url.slice(SRV.length); const path = rest.split('?')[0];
      if (path === '/.well-known/dataregium') return json({ server: { name: 'Dataregium', version: '0.6.0' }, apis: { foundation: '1.0', documents: '1.0' }, scopes: ['documents'], limits: {}, links: {}, extensions: { containers: { enabled: true, parts: ['list', 'type_libraries'], type_libraries_url: DOCS + '/projects/{project_id}/type-libraries', my_type_libraries_url: DOCS + '/my/type-libraries' } } });
      if (path === '/foundation/versions') return json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] });
      if (path === '/foundation/1.0/auth') return json({ oauth2_auth_url: SRV + '/a', oauth2_token_url: SRV + '/t', oauth2_pkce_required: true });
      if (path === '/t') return json({ access_token: 'test-facts-tok', refresh_token: 'test-facts-refresh', expires_in: 3600, token_type: 'bearer' });
      if (String((init && init.method) || 'GET').toUpperCase() === 'POST') { posts.push({ path: rest, bytes: new Uint8Array(await new Response(init.body).arrayBuffer()) }); return json({ id: 'lib-new', name: 'x', version: 4 }, 201); }
      return path === DOCS + '/my/type-libraries' ? json({ items: [{ id: 'lib-1', name: 'Mina typer', version: 3 }] }) : json({ message: 'Not Found' }, 404);
    });
    const opencde = D.require('api/families/opencde'); const commands = D.require('data/commands'); const realProjects = opencde.projects; let connector = /** @type {any} */ (null);
    try {
      connector = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: SRV, clientId: 'dm-test-library-facts', clientSecret: '' })).connector;
      await opencde.login(connector, { popup: (/** @type {string} */ url) => { const u = new URL(url); return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=c&state=${u.searchParams.get('state')}`); }, redirectUri: 'http://127.0.0.1:8080/oauth-callback.html' });
      opencde.projects = async () => [{ project_id: PROJECT, name: 'Provet' }];
      const text = file('IFC4').replace(/#26=[^\n]*\n/, '').replace("'x',$", '$,$'); const id = await read(text, 'Att skicka');
      const args = { library: id, source: connector.id, project: 'Provet', level: 'user', next_version_of: 'mina typer', name: null };
      const yes = { approve: async () => true };
      await answering(() => true, async () => {
        let out = await commands.run('cde_send_library', args); assert.ok(!out.ok && out.refused && !posts.length, 'approved first');
        out = await commands.run('cde_send_library', Object.assign({}, args, { level: 'asset' }), yes); assert.ok(!out.ok && !posts.length, 'no such level here');
        out = await commands.run('cde_send_library', Object.assign({}, args, { next_version_of: 'Ingen' }), yes); assert.ok(!out.ok && !posts.length, 'no such library there');
        out = await commands.run('cde_send_library', args, yes);
        assert.deepEqual(out.ok && out.result, { level: 'user', library: 'lib-new', name: 'Mina typer', version: 4, same_file: true, missing: ['license'] }, JSON.stringify(out));
      });
      assert.ok(posts.length === 1 && posts[0].path.startsWith(DOCS + '/my/type-libraries/lib-1/versions'), JSON.stringify(posts.map((x) => x.path)));
      assert.equal(new TextDecoder().decode(posts[0].bytes), text, 'byte for byte');
    } finally {
      opencde.projects = realProjects; if (connector) { await opencde.logout(connector).catch(() => {}); await D.require('api/connectors').remove(connector.id).catch(() => {}); } D.net.unvirtual('tests/library-facts-srv/');
    }
  }, 60000);

  test('library facts: the core writes what the form says, reads what the app reads, takes the people out, and a type taken says where it came from', async (assert) => {
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(); await new Promise((resolve, reject) => D.ensure(['recipes', 'engines'], () => resolve(null)).catch(reject));
    const facts = D.require('ui/bearbeta/library-facts'); const commands = D.require('data/commands'); const { bridge } = D.require('data/python-bridge');
    await bridge.start(); await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    for (const schema of ['IFC4', 'IFC2X3']) {
      const id = await read(file(schema, { plain: true, author: 'Testare Testsson' }), 'Bibliotek ' + schema);
      const said = await answering((o) => { assert.ok(o.body.querySelector('[data-library-facts-clean]'), 'the people are found'); for (const k of ['name', 'version', 'date', 'publisher', 'location']) type(o.body, k, /** @type {any} */ (SAID)[k]); pick(o.body, 'data-library-facts-license', 'CC-BY-4.0'); return true; }, () => facts.edit(id));
      assert.equal(said, t('library.facts.done', { name: 'Bibliotek ' + schema }));
      const rows = await typeLibrary.factsOf(id); const row = rows[0];
      assert.deepEqual([rows.length, row.name, row.version, row.date, row.publisher, row.location, row.license && row.license.id, row.missing], [1, SAID.name, SAID.version, SAID.date, SAID.publisher, SAID.location, 'CC-BY-4.0', []], schema);
      const out = await commands.run('read_library_information', { dataset: id }, { approve: async () => true });
      assert.deepEqual(out.ok && out.result.libraries, rows, schema + ': the core reads the same: ' + JSON.stringify(out).slice(0, 600));
      assert.ok(!new TextDecoder().decode(await typeLibrary.fileOf(id)).includes('Testsson'), schema + ': the person is gone');
      const house = await read(file(schema, { plain: true }).replace(WALL, '1TypbibliotekVaggTyp22'), 'Huset ' + schema); const tools = D.require('ai/write-tools'); const cs = tools.create(house);
      await typeLibrary.typesOf(id); const r = tools.call(cs, 'append_type', { library: id, type: WALL }); assert.ok(!r.error, String(r.error));
      await D.require('data/recipes').apply(house, 'ifc_changeset', { changes: JSON.stringify(tools.toModel(cs)), provenance: JSON.stringify({ card: 'library-facts', at: '2026-12-26T10:00:00Z' }), changeset_id: cs.id });
      const wall = (await typeLibrary.typesOf(house)).find((/** @type {any} */ x) => x.guid === WALL); const text = new TextDecoder().decode(await typeLibrary.fileOf(house));
      assert.ok(wall && wall.origin && wall.origin.version === SAID.version, schema + ': ' + JSON.stringify(wall && wall.origin)); assert.deepEqual([text.includes(SAID.location), text.includes('CC BY 4.0')], [true, schema !== 'IFC2X3'], schema + ': the address follows, and the licence where the schema has a place for it');
    }
    return 'ok';
  }, 900000);

  test('library facts: cleanup', async (assert) => { for (const id of made) await datasets.remove(id).catch(() => {}); assert.ok(true); });
})();

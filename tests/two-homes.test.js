// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a model with two homes (P-2109): its own copy on the server of the person's own computer, saved without the server's page
 * and without an approval, and the shared document that takes proposals. No server is asked: the calls are answered here.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const secrets = D.require('api/secrets');
  const SHARED = { format: 'dataspatium-api/1', id: 'opencde-shared-test', name: 'Gemensam', baseUrl: 'https://cde.example.org', family: { type: 'opencde', bcfVersion: '3.0' }, auth: { type: 'oauth2_pkce' } };
  const OWN = { format: 'dataspatium-api/1', id: 'opencde-own-test', name: 'Egen', baseUrl: 'http://127.0.0.1:8791', family: { type: 'opencde', bcfVersion: '3.0' }, auth: { type: 'oauth2_pkce' } };
  const shared = { connectorId: SHARED.id, connectorName: SHARED.name, host: 'cde.example.org', projectId: 'p-1', projectName: 'Huset', kind: 'document', documentId: 'doc-s', versionIndex: 4, reference: '/documents/1.0/documents/doc-s/versions/4/download', fetchedAt: '2026-12-24T08:00:00.000Z' };
  const own = { connectorId: OWN.id, connectorName: OWN.name, host: '127.0.0.1:8791', projectId: 'p-9', projectName: 'Mitt', kind: 'document', documentId: 'doc-o', versionIndex: 1, reference: '/documents/1.0/documents/doc-o/versions/1/download', fetchedAt: '2026-12-24T09:00:00.000Z' };

  test('two homes: a shared model sent to the own computer\'s server keeps the shared document beside it, and a version brought back takes both back (P-2109)', async (assert) => {
    await D.ensure(['cde']); const homes = D.require('data/two-homes');
    const src = homes.keep({ kind: 'file', cde: shared }, own); assert.equal(src.cde, own); assert.equal(src.other, shared); assert.equal(src.kind, 'file');
    assert.equal(homes.keep(src, Object.assign({}, own, { documentId: 'doc-o2' })).other, shared, 'sent anew to the own server'); assert.equal(homes.keep({ cde: own }, shared).other, own, 'and from the own server to the shared one');
    const third = Object.assign({}, shared, { connectorId: 'x', host: 'other.example.org' }); assert.ok(!('other' in homes.keep({ cde: shared }, third)), 'two servers on the net: the last one counts, as before'); assert.ok(!('other' in homes.keep({ kind: 'file' }, own)));
    const ds = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Två hem');
    try {
      const meta = await datasets.get(ds.id); await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source, { cde: own, other: shared }) });
      const v = await datasets.snapshot(ds.id, 'före'); const later = (/** @type {any} */ x) => Object.assign({}, x, { versionIndex: x.versionIndex + 3 });
      const now = await homes.change(ds.id); assert.equal(now.source.cde.documentId, 'doc-s'); assert.equal(now.source.other.documentId, 'doc-o'); assert.equal(now.source.cde.fetchedAt, shared.fetchedAt, 'the steps since the shared version was fetched are still the person\'s own');
      await datasets.updateMeta(ds.id, { source: Object.assign({}, now.source, { cde: later(shared), other: later(own) }) }); await datasets.restoreVersion(ds.id, v.n);
      const back = await datasets.get(ds.id); const both = [back.source.cde, back.source.other]; const at = (/** @type {string} */ id) => both.find((x) => x.documentId === id);
      assert.deepEqual([at('doc-s').versionIndex, at('doc-o').versionIndex], [4, 1]); assert.equal(at('doc-s').reference, shared.reference);
      await datasets.updateMeta(ds.id, { source: { kind: 'file', cde: shared } }); assert.equal(await homes.change(ds.id), null, 'one home: nothing to change');
    } finally { await datasets.remove(ds.id); }
  });

  test('two homes: a version goes straight to the own computer\'s server, and one press changes to the shared one, where a proposal is offered as before (P-2109)', async (assert) => {
    await D.ensure(['cde', 'dela']); const opencde = D.require('api/families/opencde'); const basic = D.require('ui/basic'); const overlays = D.require('ui/overlays'); const real = Object.assign({}, opencde);
    const ds = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Egen kopia'); const sent = /** @type {any[]} */ ([]); let panel = /** @type {any} */ (null);
    try {
      const meta = await datasets.get(ds.id); await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source, { cde: own, other: shared }) }); let current = await datasets.get(ds.id);
      for (const c of [SHARED, OWN]) secrets.set(c.id, { token: 'made-up-token', expiresAt: String(Date.now() + 3600000) });
      Object.assign(opencde, { capabilities: async () => ({ present: true, server: { name: 'Dataregium' }, tier: null, apis: {}, scopes: [], extensions: {}, limits: {}, links: {} }), containersOf: async () => ({ parts: ['versions', 'create'] }), messageMax: async () => 200, takesChanges: async (/** @type {any} */ c) => c.id === SHARED.id, takesFiles: async () => false, mergesUploads: async () => true, projects: async (/** @type {any} */ c) => [c.id === OWN.id ? { project_id: 'p-9', name: 'Mitt' } : { project_id: 'p-1', name: 'Huset' }],
        newerVersion: async () => ({ newer: false, version: null }), uploadDocument: async () => { throw new Error('the server\'s page was opened'); },
        containerVersion: async (/** @type {any} */ c, /** @type {string} */ project, /** @type {string} */ documentId, /** @type {File} */ file, /** @type {any} */ o) => { sent.push({ to: c.id, project, documentId, size: file.size, base: o.baseVersionIndex, message: o.message }); return { document_id: documentId, version_index: 2, version_number: '2', title: file.name }; } });
      const ctx = { ui: { button: basic.button, toast: overlays.toast, dialog: { open: async () => true } }, shell: { log() {} }, services: { exporter: D.require('io/export'), files: D.require('platform/files') }, store: { get: () => ({ datasets: [] }), set() {} } };
      panel = D.require('ui/share/cde-send').create(ctx, { dataset: () => current }); document.body.appendChild(panel.el); const s = panel.state; s.connectors = [SHARED, OWN]; s.connector = OWN; s.projects = [{ project_id: 'p-9', name: 'Mitt' }]; s.projectId = 'p-9'; s.homeFor = ds.id; panel.render();
      assert.ok(panel.el.textContent.includes(t('cde.send.how.own.hint')) && !panel.el.textContent.includes(t('cde.send.how.documents.hint')), 'the server\'s page is not promised');
      s.message = 'Flyttade en vägg'; await panel.send({ asVersionOf: 'doc-o' }); assert.equal(s.error, ''); assert.equal(sent.length, 1, s.done); assert.deepEqual([sent[0].to, sent[0].project, sent[0].documentId, sent[0].base, sent[0].message], [OWN.id, 'p-9', 'doc-o', 1, 'Flyttade en vägg']); assert.ok(sent[0].size > 100);
      current = await datasets.get(ds.id); assert.equal(current.source.cde.versionIndex, 2); assert.equal(current.source.other.documentId, 'doc-s', 'the shared document stands beside'); panel.render();
      const box = panel.el.querySelector('[data-cde-homes]'); assert.ok(box && box.textContent.includes(t('cde.homes.note', { here: 'Egen', version: '2', there: 'Gemensam', other: '4' })), box && box.textContent);
      // Hämta det senaste: the shared document is joined into the model in use, and nothing is sent (P-2123).
      const view = D.require('ui/datasets/work-copies'); const join = view.joinHere; const joined = /** @type {any[]} */ ([]); const passed = async (/** @type {() => any} */ fn) => { const t1 = performance.now(); while (!fn() && performance.now() - t1 < 5000) await new Promise((r) => setTimeout(r, 30)); };
      try {
        view.joinHere = async (/** @type {any} */ _ctx, /** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ document) => { joined.push([id, name, document]); if (joined.length > 1) throw new Error('nätet är nere'); return { state: 'joined' }; };
        const latest = () => { const b = panel.el.querySelector('[data-cde-home-latest]'); (b.querySelector('button') || b).click(); };
        latest(); await passed(() => joined.length === 1 && !s.busy); assert.deepEqual(joined, [[ds.id, 'Egen kopia', 'doc-s']]); assert.equal(s.error, ''); assert.equal(s.connector.id, OWN.id, 'the own server is still in use');
        latest(); await passed(() => s.error); assert.ok(s.error.includes('nätet är nere') && !s.busy, 'told when it does not go: ' + s.error); s.error = ''; panel.render();
      } finally { view.joinHere = join; }
      const off = datasets.subscribe(async () => { current = (await datasets.get(ds.id)) || current; }); const press = panel.el.querySelector('[data-cde-home-change]'); (press.querySelector('button') || press).click();
      const t0 = performance.now(); while (!(s.connector.id === SHARED.id && !s.busy && s.takesChanges) && performance.now() - t0 < 5000) await new Promise((r) => setTimeout(r, 30)); off();
      assert.equal(s.connector.id, SHARED.id); assert.equal(s.error, ''); assert.equal(s.takesChanges, true, 'proposals are the shared server\'s'); current = await datasets.get(ds.id); assert.equal(current.source.cde.documentId, 'doc-s'); assert.equal(current.source.cde.versionIndex, 4); assert.equal(sent.length, 1, 'nothing is sent by the change');
      panel.render(); assert.ok(panel.el.querySelector('[data-cde-homes]').textContent.includes(t('cde.homes.change', { name: 'Egen' })) || panel.el.querySelector('[data-cde-home-change]').getAttribute('label') === t('cde.homes.change', { name: 'Egen' }));
    } finally { Object.assign(opencde, real); for (const c of [SHARED, OWN]) await secrets.forget(c.id); if (panel) panel.el.remove(); await datasets.remove(ds.id); }
  });

  /** The own server answered here: one project, containers kept in memory, and the sending written down. @param {any} opencde @param {any} W */
  const answer = (opencde, W) => Object.assign(opencde, { capabilities: async () => ({ present: true, server: { name: 'Dataregium' }, tier: null, apis: {}, scopes: [], extensions: {}, limits: {}, links: {} }), containersOf: async () => ({ parts: ['versions', 'create', 'update'] }), messageMax: async () => 200, mergesUploads: async () => true,
    projects: async () => [{ project_id: 'p-9', name: 'Mitt' }], container: async (/** @type {any} */ c, /** @type {string} */ project, /** @type {string} */ documentId) => { W.asked.push(c.id); if (!W.docs[documentId]) throw Object.assign(new Error('Not Found'), { status: 404 }); return { data: W.docs[documentId], etag: 'e1' }; },
    updateContainer: async (/** @type {any} */ c, /** @type {string} */ project, /** @type {string} */ documentId, /** @type {any} */ changes) => { assertOwn(c); Object.assign(W.docs[documentId], changes); return { data: W.docs[documentId] }; }, newerVersion: async () => ({ newer: false, version: null }), uploadDocument: async () => { throw new Error('the server\'s page was opened'); },
    createContainer: async (/** @type {any} */ c, /** @type {string} */ project, /** @type {any} */ body, /** @type {File} */ file) => { W.sent.push({ to: c.id, project, title: body.title, message: body.message, size: file.size }); W.docs['doc-new'] = { document_id: 'doc-new', description: '' }; return { container: { document_id: 'doc-new' }, version: { document_id: 'doc-new', version_index: 1 } }; },
    containerVersion: async (/** @type {any} */ c, /** @type {string} */ project, /** @type {string} */ documentId, /** @type {File} */ file, /** @type {any} */ o) => { W.sent.push({ to: c.id, project, documentId, base: o.baseVersionIndex, message: o.message, size: file.size }); return { document_id: documentId, version_index: o.baseVersionIndex + 1, version_number: String(o.baseVersionIndex + 1), title: file.name }; } });
  const assertOwn = (/** @type {any} */ c) => { if (c.id !== OWN.id) throw new Error('written on another server than the own'); };

  test('two homes: one item of the menu Data saves on the own server, the first time as a new document and then as versions, and the document there says which shared one it belongs to (P-2301, P-2300)', async (assert) => {
    await D.ensure(['cde', 'dela']); const opencde = D.require('api/families/opencde'); const connectors = D.require('api/connectors'); const basic = D.require('ui/basic'); const overlays = D.require('ui/overlays'); const real = Object.assign({}, opencde); const link = D.require('data/home-link');
    const ds = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Spara eget'); const W = { sent: /** @type {any[]} */ ([]), docs: /** @type {any} */ ({}), asked: /** @type {string[]} */ ([]) }; let say = 'Första'; let yes = true; const dialogs = /** @type {string[]} */ ([]);
    const ctx = { ui: { button: basic.button, toast: overlays.toast, dialog: { confirm: async () => false, open: async (/** @type {any} */ o) => { const at = o.body.getAttribute && o.body.getAttribute('data-server-dialog'); if (!at) return true; dialogs.push(at); const box = o.body.querySelector('[data-server-message]'); box.value = say; assert.ok(!o.body.querySelector('[data-server-what]'), 'only the words are asked for'); assert.equal(o.actions.filter((/** @type {any} */ a) => a.primary).length, 1); return yes; } } },
      shell: { log() {}, activate() {} }, services: { exporter: D.require('io/export'), files: D.require('platform/files') }, store: { get: () => ({ datasets: [] }), set() {} } };
    const press = async (/** @type {any} */ b) => { (b.querySelector('button') || b).click(); }; const host = document.createElement('div'); document.body.appendChild(host);
    const until = async (/** @type {() => any} */ fn, /** @type {string} */ label) => { const t0 = performance.now(); while (!(await fn())) { if (performance.now() - t0 > 20000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } };
    try {
      for (const c of [SHARED, OWN]) { await connectors.save(c); secrets.set(c.id, { token: 'made-up-token', expiresAt: String(Date.now() + 3600000) }); } answer(opencde, W);
      const meta = await datasets.get(ds.id); await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source, { cde: shared }) });
      const save = D.require('ui/bearbeta/own-save'); assert.equal(save.latestButton(ctx, await datasets.get(ds.id)), null, 'one home: nothing to bring in');
      const b = save.button(ctx, await datasets.get(ds.id)); host.appendChild(b); await new Promise((r) => setTimeout(r, 100)); assert.equal(W.asked.length + W.sent.length, 0, 'no server is asked before the press');
      await press(b); await until(async () => (await datasets.get(ds.id)).source.other && W.docs['doc-new'] && W.docs['doc-new'].description, 'the first version');
      assert.deepEqual([W.sent[0].to, W.sent[0].project, W.sent[0].message, dialogs[0]], [OWN.id, 'p-9', 'Första', 'own']); assert.ok(W.sent[0].size > 100);
      let now = await datasets.get(ds.id); assert.deepEqual([now.source.cde.documentId, now.source.cde.versionIndex, now.source.other.documentId], ['doc-new', 1, 'doc-s']);
      assert.deepEqual(link.parse(W.docs['doc-new'].description), { origin: 'https://cde.example.org', documentId: 'doc-s', versionIndex: 4, projectId: 'p-1', at: 1 });
      const text = new TextDecoder().decode((await D.require('data/model').original(ds.id)).bytes); assert.ok(!text.includes('cde.example.org') && !text.includes('doc-s'), 'the IFC file says nothing of the servers');

      // The shared document in use: the own copy gets the version and comes into use; a no leaves it all as it was.
      W.docs['doc-new'].description = 'Mina egna ord\n' + W.docs['doc-new'].description; await D.require('data/two-homes').change(ds.id); say = 'Andra'; yes = false; assert.equal(await save.save(ctx, ds.id), false); assert.equal((await datasets.get(ds.id)).source.cde.documentId, 'doc-s'); assert.equal(W.sent.length, 1);
      yes = true; assert.equal(await save.save(ctx, ds.id), true); assert.deepEqual([W.sent[1].documentId, W.sent[1].base, W.sent[1].message], ['doc-new', 1, 'Andra']); now = await datasets.get(ds.id); assert.deepEqual([now.source.cde.documentId, now.source.cde.versionIndex, now.source.other.documentId], ['doc-new', 2, 'doc-s']);
      const said = W.docs['doc-new'].description.split('\n'); assert.equal(said.length, 2, said.join('|')); assert.equal(said[0], 'Mina egna ord'); assert.equal(link.parse(said[1]).at, 2);
      const latest = save.latestButton(ctx, now); assert.ok(latest && latest.getAttribute('data-menu-id') === 'shared-latest');
      const view = D.require('ui/datasets/work-copies'); const join = view.joinHere; const joined = /** @type {any[]} */ ([]); host.appendChild(latest);
      try {
        view.joinHere = async (/** @type {any} */ _ctx, /** @type {string} */ id, /** @type {string} */ name, /** @type {string} */ document) => { joined.push([id, name, document]); return { state: 'joined' }; };
        await press(latest); await until(() => joined.length === 1, 'the shared document\'s latest'); assert.deepEqual(joined[0], [ds.id, 'Spara eget', 'doc-s']); assert.equal(W.sent.length, 2, 'nothing is sent by it');
      } finally { view.joinHere = join; }
    } finally { Object.assign(opencde, real); host.remove(); for (const c of [SHARED, OWN]) { await secrets.forget(c.id); await connectors.remove(c.id); } await datasets.remove(ds.id); }
  });

  test('two homes: fetched from the own server on another computer the model has its shared document again, only for the version it is true of and only from a server near by (P-2300)', async (assert) => {
    await D.ensure(['cde', 'dela']); const opencde = D.require('api/families/opencde'); const connectors = D.require('api/connectors'); const real = Object.assign({}, opencde); const link = D.require('data/home-link'); const homes = D.require('data/two-homes');
    const row = link.line('https://cde.example.org', shared, 3); const W = { sent: [], asked: /** @type {string[]} */ ([]), docs: { 'doc-o': { description: 'Ord\n' + row } } };
    assert.equal(link.parse('https://cde.example.org/documents/1.0/documents/x/versions/2/details'), null, 'an address the person wrote is no link'); assert.equal(link.parse('Gemensam modell: javascript:alert(1)//documents/1.0/documents/x/versions/2/details (version 1 här)'), null);
    assert.deepEqual([link.isNear(OWN), link.isNear({ baseUrl: 'https://burken.local' }), link.isNear({ baseUrl: 'https://192.168.1.20:8000' }), link.isNear(SHARED)], [true, true, true, false]);
    const made = /** @type {string[]} */ ([]); const fetched = async (/** @type {number} */ n) => { const ds = await importer.run(fixtures.ifcFile({ walls: 1 }), { format: 'model' }, null, 'Hämtad ' + n); made.push(ds.id); await opencde.linkDocument(OWN, { project_id: 'p-9', name: 'Mitt' }, { filename: 'a.ifc', reference: '/documents/1.0/documents/doc-o/versions/' + n + '/download', documentId: 'doc-o', versionIndex: n }, ds.id); return (await datasets.get(ds.id)).source; };
    try {
      await connectors.save(OWN); answer(opencde, W);
      assert.ok(!(await fetched(3)).other, 'the shared server is no source here: told, and nothing kept'); await connectors.save(SHARED); assert.ok(!(await fetched(2)).other, 'an older version builds on another shared one');
      const src = await fetched(3); assert.deepEqual([src.cde.documentId, src.cde.own, src.other.connectorId, src.other.documentId, src.other.versionIndex, src.other.projectId, src.other.carried], ['doc-o', true, SHARED.id, 'doc-s', 4, 'p-1', true]); assert.ok(W.asked.every((id) => id === OWN.id), 'the shared server is asked nothing');
      const next = homes.keep(src, { connectorId: OWN.id, documentId: 'doc-o', kind: 'document', host: 'burken.local', versionIndex: 4 }); assert.ok(next.cde.own && next.other.documentId === 'doc-s', 'the own copy stays the own one after a version');
    } finally { Object.assign(opencde, real); for (const c of [SHARED, OWN]) await connectors.remove(c.id); for (const id of made) await datasets.remove(id); }
  });

  test('two homes: a version that clashes on the own computer\'s server is settled by a side each and goes straight in on the latest, once (P-2109)', async (assert) => {
    await D.ensure(['cde', 'dela', 'recipes']); const opencde = D.require('api/families/opencde'); const basic = D.require('ui/basic'); const overlays = D.require('ui/overlays'); const real = Object.assign({}, opencde); const corpus = D.require('tests/fixtures/ifcmerge'); const ifcMerge = D.require('data/ifc-merge');
    const c = corpus.cases['05-same-attribute-conflict']; const enc = new TextEncoder(); const bytes = (/** @type {string} */ key) => enc.encode(corpus.files[key]); const files = /** @type {Record<number, Uint8Array>} */ ({ 1: bytes(c.baseFile), 2: bytes(c.theirsFile) }); const bases = /** @type {number[]} */ ([]); let latest = 2;
    const ds = await importer.run(new File([corpus.files[c.baseFile]], 'model.ifc', { type: 'application/x-step' }), { format: 'model' }, null, 'Egen krock'); let panel = /** @type {any} */ (null);
    const consent = D.require('platform/consent'); const wasState = consent.state; consent.state = async () => 'unknown';
    try {
      D.require('data/ifc-ops').hold(ds.id, bytes(c.oursFile), 'model.ifc', {}); await D.require('data/recipes').apply(ds.id, 'ifc_stored', { version: 0, renumbered: 0 }, {});
      const meta = await datasets.get(ds.id); await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source, { cde: own }) }); let current = await datasets.get(ds.id); secrets.set(OWN.id, { token: 'made-up-token', expiresAt: String(Date.now() + 3600000) });
      const found = ifcMerge.details((await ifcMerge.merge(files[1], bytes(c.oursFile), files[2])).conflicts, { versionIndex: 2 }); assert.equal(found.length, 1);
      Object.assign(opencde, { capabilities: async () => ({ present: true, server: { name: 'Dataregium' }, tier: null, apis: {}, scopes: [], extensions: {}, limits: {}, links: {} }), containersOf: async () => ({ parts: ['versions', 'create'] }), messageMax: async () => 200, takesChanges: async () => false, takesFiles: async () => false, mergesUploads: async () => true, projects: async () => [{ project_id: 'p-9', name: 'Mitt' }],
        newerVersion: async (/** @type {any} */ _c, /** @type {any} */ d) => ({ newer: d.source.cde.versionIndex < latest, version: { document_id: 'doc-o', version_index: latest, version_number: String(latest) } }), baseFile: async (/** @type {any} */ _c, /** @type {any} */ v) => files[v.versionIndex], seedStepIds: async () => false, uploadDocument: async () => { throw new Error('the server\'s page was opened'); },
        containerVersion: async (/** @type {any} */ _c, /** @type {string} */ _p, /** @type {string} */ documentId, /** @type {File} */ file, /** @type {any} */ o) => {
          bases.push(o.baseVersionIndex); if (o.baseVersionIndex !== latest) throw Object.assign(new Error('version conflict'), { status: 412, code: 'version_conflict', conflicts: found.map((/** @type {any} */ x) => x.key), conflictDetails: found, merge: { latestVersionIndex: latest } });
          files[++latest] = new Uint8Array(await file.arrayBuffer()); return { document_id: documentId, version_index: latest, version_number: String(latest), title: file.name, checking: { size: file.size } };
        } });
      const ctx = { ui: { button: basic.button, toast: overlays.toast, dialog: { open: async () => true } }, shell: { log() {} }, services: { exporter: D.require('io/export'), files: D.require('platform/files') }, store: { get: () => ({ datasets: [] }), set() {} } };
      panel = D.require('ui/share/cde-send').create(ctx, { dataset: () => current }); document.body.appendChild(panel.el); const s = panel.state; s.connectors = [OWN]; s.connector = OWN; s.projects = [{ project_id: 'p-9', name: 'Mitt' }]; s.projectId = 'p-9'; s.homeFor = ds.id; panel.render();
      await panel.send({ asVersionOf: 'doc-o' }); assert.deepEqual(bases, [1]); const box = panel.el.querySelector('[data-cde-conflicts]'); assert.ok(box, s.error);
      const pick = box.querySelector('[data-cde-merge-pick]'); pick.value = 'ours'; pick.dispatchEvent(new Event('change', { bubbles: true })); const go = panel.el.querySelector('[data-cde-merge-apply]'); (go.querySelector('button') || go).click();
      const t0 = performance.now(); while (!(!s.busy && (s.done || s.error)) && performance.now() - t0 < 30000) await new Promise((r) => setTimeout(r, 30));
      assert.equal(s.error, ''); assert.ok(s.done, 'said when it is done: ' + panel.el.textContent.slice(0, 400)); assert.deepEqual(bases, [1, 2], 'the version with the choices builds on the latest'); assert.equal(panel.el.querySelector('[data-cde-conflicts]'), null, 'no clash is left');
      const text = new TextDecoder().decode(files[3]); assert.ok(text.includes("'Wall 3 north'") && !text.includes("'Wall 3 south'"), 'the side chosen went up'); current = await datasets.get(ds.id); assert.equal(current.source.cde.versionIndex, 3);
      // The yes was given for one time: the word that the server goes through the file has a button to ask with (P-2714).
      let state = 'pending'; opencde.versionMetadata = async () => [{ name: 'ifc_validation_status', value: [state], data_type: 'string' }]; opencde.validationReport = async () => null;
      const line = () => panel.el.querySelector('[data-cde-checking]'); const button = () => panel.el.querySelector('[data-cde-checking-ask]'); const until = async (/** @type {() => any} */ f) => { for (let i = 0; i < 300 && !f(); i++) await new Promise((r) => setTimeout(r, 20)); assert.ok(f(), String(line() && line().textContent)); };
      assert.equal(line().textContent, t('validation.follow.waits')); (button().querySelector('button') || button()).click(); await until(() => line().textContent === t('validation.follow.still') && button());
      state = 'passed'; (button().querySelector('button') || button()).click(); await until(() => line().getAttribute('data-cde-checking') === 'passed' && !button());
    } finally { consent.state = wasState; Object.assign(opencde, real); await secrets.forget(OWN.id); if (panel) panel.el.remove(); await datasets.remove(ds.id); }
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a source or a project that is changed while something of the one before is still being read (P-2239): the older answer
 * comes last and writes neither its rows, its fault nor its busy mark over the ones chosen now. No server: the answers are held
 * back by hand and let go in the order that failed.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test, assert } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, label, timeoutMs = 8000) {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(20); }
  }
  /** Long enough for what is let go to have written, if it would. */
  const settled = () => wait(120);
  /** An answer that waits: `asked` holds once it has been asked for. */
  function gate() {
    let go = /** @type {any} */ (null); let stop = /** @type {any} */ (null); let ask = /** @type {any} */ (null);
    const answer = new Promise((resolve, reject) => { go = resolve; stop = reject; }); const asked = new Promise((r) => { ask = r; });
    return { asked, go, stop, take: () => { ask(); return answer; } };
  }
  /** Puts other functions in a module while `fn` runs. @param {Array<[any, Record<string, any>]>} swaps @param {() => Promise<any>} fn */
  async function withStubs(swaps, fn) {
    const kept = swaps.map(([mod, own]) => /** @type {[any, any]} */ ([mod, Object.fromEntries(Object.keys(own).map((k) => [k, mod[k]]))]));
    for (const [mod, own] of swaps) Object.assign(mod, own);
    try { return await fn(); } finally { for (const [mod, own] of kept) Object.assign(mod, own); }
  }
  const server = (id) => ({ id, name: 'Servern ' + id, baseUrl: 'dataspatium-asset://tests/switch/' + id, family: { type: 'opencde', bcfVersions: ['3.0'] } });
  const topic = (guid, title) => ({ guid, title, topic_status: 'Open', creation_date: '2026-01-02T03:04:05Z' });
  const choose = (sel, value) => { sel.value = value; sel.dispatchEvent(new Event('change')); };
  const pick = (el, label) => Array.from(el.querySelectorAll('dm-select')).find((x) => x.getAttribute('aria-label') === label || x.getAttribute('label') === label);

  test('source switch: a BCF file still being read writes nothing over the server chosen meanwhile, and no project over the next (P-2239)', async () => {
    const datasets = D.require('data/datasets'); const bcfXml = D.require('data/bcf-xml'); const basic = D.require('ui/basic'); const overlays = D.require('ui/overlays');
    const panels = await D.ensure(['cde', 'import'], () => D.require('ui/bearbeta/model-issues'));
    const opencde = D.require('api/families/opencde'); const connectors = D.require('api/connectors'); const files = D.require('data/dataset-files');
    const model = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Växelhuset');
    const bytes = await bcfXml.write([{ topic: Object.assign(topic('11111111-1111-4111-8111-111111111112', 'Ur filen'), { topic_type: 'Issue', creation_author: 'granskare' }), comments: [], viewpoints: [] }]);
    const file = await D.require('io/import').run(new File([bytes], 'vaxel.bcfzip'), {}, null, 'Växelfilen');
    const toasts = [];
    const ctx = { ui: { button: basic.button, toast: { show: (text) => toasts.push(text) }, dialog: overlays.dialog }, shell: { log() {} }, services: { files: { download() {}, safeName: (n, e) => `${n}.${e}` } } };
    const fileRead = gate(); const readFile = files.read; const topicsOfA = gate(); const commentsOfA = gate(); const signingIn = gate(); let signed = true; let loginOf = '';
    const ext = { project_actions: ['createTopic'], topic_actions: ['update', 'createComment'], comment_actions: [], topic_status: ['Open'] };
    const panel = panels.create(ctx, model, { select() {} });
    document.body.appendChild(panel.el);
    const s = panel.state; const source = () => pick(panel.el, t('issues.source'));
    try {
      await withStubs([[connectors, { list: async () => [server('ett'), server('tva')] }],
        [files, { read: async (id, ...rest) => { if (id === file.id) await fileRead.take(); return readFile(id, ...rest); } }],
        [opencde, { signedIn: (c) => c.id === 'ett' || signed, projects: async () => [{ project_id: 'a', name: 'A' }, { project_id: 'b', name: 'B' }], extensions: async () => ext,
          allTopics: async (c, p) => (p === 'a' && s.topics === null && topicsOfA.on ? topicsOfA.take() : [topic(p + '1', 'Ärende i ' + p)]), fetchComponents: async () => opencde.tables.components([]),
          comments: async (c, p) => (p === 'a' ? commentsOfA.take() : []), viewpoints: async () => [], redirectUri: () => 'http://127.0.0.1/cb', login: (c) => { loginOf = c.id; return signingIn.take(); } }]], async () => {
        const started = panel.start();
        await waitFor(() => source(), 'the choice of source');
        choose(source(), 'bcf:' + file.id); await fileRead.asked;
        // The server while the file is being read: its issues and what the person may do there stay when the file answers.
        choose(source(), 'ett');
        await waitFor(() => panel.el.querySelector('[data-issue-new]'), 'the new button');
        fileRead.go(); await started; await settled();
        assert.ok(s.rights && s.projects && panel.el.querySelector('[data-issue-new]'), 'the server\'s rights stand, and Nytt ärende with them');
        assert.deepEqual(s.topics.map((x) => x.title), ['Ärende i a'], 'its own issues, not the file\'s');
        assert.equal(s.busy, '');
        // An issue's comments that come after another project was chosen are not shown there.
        const reading = panel.choose(s.topics[0]); await commentsOfA.asked;
        choose(pick(panel.el, t('opencde.project')), 'b'); await waitFor(() => s.topics, 'the issues of B');
        commentsOfA.go([{ guid: 'k', topic_guid: 'a1', comment: 'I A' }]); await reading;
        assert.equal(s.comments.length, 0); assert.equal(s.selected, null);
        // A project whose reading fails after the next one was chosen: neither its fault nor its busy mark is seen.
        topicsOfA.on = true; choose(pick(panel.el, t('opencde.project')), 'a'); await topicsOfA.asked;
        choose(pick(panel.el, t('opencde.project')), 'b'); await waitFor(() => s.topics && !s.busy, 'the issues of B again');
        topicsOfA.stop(new Error('A svarar inte')); await settled();
        assert.equal(s.error, ''); assert.equal(s.projectId, 'b'); assert.deepEqual(s.topics.map((x) => x.title), ['Ärende i b']);
        // A sign-in to one server that is over after another was chosen reads nothing there.
        signed = false; choose(source(), 'tva');
        (await waitFor(() => Array.from(panel.el.querySelectorAll('dm-button')).find((b) => b.textContent.trim() === t('opencde.signin')), 'the sign-in')).click();
        await signingIn.asked; assert.equal(loginOf, 'tva'); assert.equal(s.busy, 'login');
        choose(source(), 'ett'); await waitFor(() => s.topics && !s.busy, 'the first server');
        const shown = s.topics; signingIn.stop(new Error('Fönstret stängdes')); await settled();
        assert.equal(s.error, ''); assert.equal(s.topics, shown); assert.ok(toasts.includes('Fönstret stängdes'), 'told as a message');
      });
    } finally {
      fileRead.go(); panel.destroy(); panel.el.remove();
      for (const d of (await datasets.list()).filter((x) => x.id === model.id || x.id === file.id || (x.source && x.source.fileName === 'vaxel.bcfzip'))) await datasets.remove(d.id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('source switch: Dela shows the projects of the server chosen last, and neither can be changed while something is sent (P-2239)', async () => {
    const basic = D.require('ui/basic'); const overlays = D.require('ui/overlays');
    const cdeSend = await D.ensure(['cde', 'share'], () => D.require('ui/share/cde-send'));
    const opencde = D.require('api/families/opencde'); const connectors = D.require('api/connectors'); const first = gate();
    const host = document.createElement('div'); document.body.appendChild(host);
    const ctx = { ui: { button: basic.button, toast: { show() {} }, dialog: overlays.dialog }, shell: { log() {}, activate() {} }, services: {}, store: { get: () => ({ datasets: [] }), set() {}, subscribe: () => () => {} } };
    try {
      await withStubs([[connectors, { list: async () => [server('ett'), server('tva')] }],
        [opencde, { signedIn: () => true, hasBcf: () => true, hasDocuments: () => true, messageMax: async (c) => (c.id === 'ett' ? 100 : 200), takesChanges: async () => false, takesFiles: async () => false,
          projects: async (c) => (c.id === 'ett' ? first.take() : [{ project_id: 'b', name: 'B' }]) }]], async () => {
        await cdeSend.load(); const panel = cdeSend.create(ctx, { dataset: () => null });
        host.appendChild(panel.el); const s = panel.state;
        const started = panel.start(); await first.asked; assert.equal(s.busy, 'projects');
        choose(pick(panel.el, t('issues.source')), 'tva'); await waitFor(() => s.projects && !s.busy, 'the projects of the second');
        first.go([{ project_id: 'a', name: 'A' }]); await started; await settled();
        assert.deepEqual(s.projects.map((p) => p.project_id), ['b']); assert.equal(s.projectId, 'b'); assert.equal(s.messageMax, 200);
        s.busy = 'send'; panel.render();
        assert.ok(pick(panel.el, t('issues.source')).hasAttribute('disabled') && pick(panel.el, t('opencde.project')).hasAttribute('disabled'), 'the sending goes on with them');
        s.busy = ''; panel.render(); assert.ok(!pick(panel.el, t('issues.source')).hasAttribute('disabled'));
      });
    } finally { host.remove(); }
    return 'ok';
  }, 30000);

  test('source switch: in Inhämta the files, the members, the geodata and the dictionaries of a project stay with it (P-2239)', async () => {
    await D.ensure(['cde', 'sources']);
    const opencde = D.require('api/families/opencde'); const manage = D.require('api/families/opencde-manage'); const cdeGeo = D.require('api/families/opencde-geo'); const idb = D.require('platform/storage/idb');
    const connector = server('tre');
    // The project's files, with the rights.
    const filesOfA = gate(); const rightsOfA = gate();
    await withStubs([[opencde, { signedIn: () => true, rights: async (c, p) => (p === 'a' ? rightsOfA.take() : { project: ['createTopic'], topic: [], comment: [] }), filesList: async (c, p) => (p === 'a' ? filesOfA.take() : []), canGeometry: async () => false }]], async () => {
      const view = D.require('ui/api/opencde-view').create({ connector, ctx: {}, log() {}, onDataset() {}, onConnector() {} }); const s = view.state;
      s.projects = [{ project_id: 'a', name: 'A' }, { project_id: 'b', name: 'B' }]; s.projectId = 'a';
      const reading = view.loadFiles(); await filesOfA.asked;
      choose(pick(view.el, t('opencde.project')), 'b'); await waitFor(() => s.rights, 'the rights in B');
      assert.equal(s.busy, '', 'B does not wait for A');
      filesOfA.go([{ filename: 'a.ifc', reference: 'r', documentId: 'd', versionIndex: 1 }]); await reading;
      assert.equal(s.files, null, 'A\'s files are not B\'s'); assert.equal(s.busy, '');
      choose(pick(view.el, t('opencde.project')), 'a'); await rightsOfA.asked; choose(pick(view.el, t('opencde.project')), 'b'); await waitFor(() => s.rights, 'the rights in B again');
      rightsOfA.go({ project: [], topic: [], comment: [] }); await settled();
      assert.deepEqual(s.rights.project, ['createTopic']);
    });
    // The members, whom Ta bort would take out of the wrong project.
    const membersOfA = gate();
    await withStubs([[manage, { members: async (c, ext, p) => (p === 'a' ? membersOfA.take() : { items: [{ user_id: 'u2', username: 'bo', role: 'manager' }] }) }]], async () => {
      const panel = D.require('ui/api/manage-panel').create({ connector, log() {} }); const s = panel.state;
      Object.assign(s, { ext: { scope: 'project' }, projects: [{ project_id: 'a' }, { project_id: 'b' }] });
      const reading = panel.select('a'); await membersOfA.asked; await panel.select('b');
      membersOfA.go({ items: [{ user_id: 'u1', username: 'anna', role: 'manager' }] }); await reading;
      assert.deepEqual(s.members.map((m) => m.user_id), ['u2']); assert.equal(s.busy, '');
    });
    // The geodata.
    const layersOfA = gate();
    await withStubs([[cdeGeo, { listFiles: async (c, p) => (p === 'a' ? layersOfA.take() : [{ file_id: 'fb', name: 'b.gpkg' }]) }]], async () => {
      const panel = D.require('ui/api/cde-geo-panel').create({ connector, ctx: {}, log() {} }); const s = panel.state;
      panel.update({ listed: true, projectId: 'a', projectName: 'A' });
      const reading = panel.loadFiles(); await layersOfA.asked; panel.update({ projectId: 'b', projectName: 'B' }); await panel.loadFiles();
      layersOfA.stop(new Error('A svarar inte')); await reading;
      assert.deepEqual(s.files.map((f) => f.file_id), ['fb']); assert.equal(s.error, ''); assert.equal(s.busy, '');
    });
    // The dictionaries, which were written over the next project's.
    const keptOfA = gate(); const own = idb.getSetting; const key = (p) => `profile:${connector.id}:${p}`; const uri = 'https://example.org/';
    try {
      await idb.setSetting(key('b'), { dictionaries: [{ uri: uri + 'b', name: 'B' }] });
      await withStubs([[idb, { getSetting: async (k, ...rest) => (k === key('a') ? keptOfA.take() : own(k, ...rest)) }]], async () => {
        const card = D.require('ui/api/profile-card').create({ connector, log() {} });
        card.update({ projectId: 'a', files: [] }); await keptOfA.asked; card.update({ projectId: 'b', files: [] });
        const added = card.addDictionary({ uri: uri + 'c', name: 'C' }); keptOfA.go({ dictionaries: [{ uri: uri + 'a', name: 'A' }] }); await added; await settled();
        assert.deepEqual(card.state.dictionaries.map((d) => d.name), ['B', 'C']);
      });
      assert.deepEqual((await idb.getSetting(key('b'), {})).dictionaries.map((d) => d.name), ['B', 'C'], 'what is kept for B');
    } finally { await idb.deleteSetting(key('b')).catch(() => {}); }
    return 'ok';
  }, 30000);

  /** The app in a root of its own while `fn` runs, and what it made taken away. @param {(shell: any, root: HTMLElement, made: string[]) => Promise<any>} fn */
  async function withApp(fn) {
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root);
    const made = /** @type {string[]} */ ([]);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      return await fn(await D.require('app').start(root), root, made);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove(); history.replaceState(null, '', location.pathname + location.search);
      for (const id of made) await D.require('data/datasets').remove(id).catch(() => {});
    }
  }
  const inStore = (shell, ...ids) => waitFor(() => ids.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 'the datasets');

  test('source switch: in Inhämta the preview of a choice made before writes nothing over the newer one\'s (P-2247)', async () => {
    const importer = D.require('io/import');
    await withApp(async (shell, root) => {
      shell.activate('inhamta');
      const zone = await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 'the drop zone');
      zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [new File(['a;b,c\n1;2,3\n4;5,6\n'], 'vaxel.csv')] } }));
      const heads = () => Array.from(root.querySelectorAll('.dm-center .dm-table-preview .dm-th-label')).map((x) => x.textContent).join('|');
      const delimiter = () => pick(root, t('import.delimiter'));
      await waitFor(() => delimiter() && heads(), 'the first preview', 20000);
      const real = importer.preview; const byComma = gate(); const failing = gate(); let done = 0;
      await withStubs([[importer, { preview: async (file, o) => { try { if (o.delimiter === ',') await byComma.take(); if (o.delimiter === '|') await failing.take(); return await real(file, o); } finally { done++; } } }]], async () => {
        choose(delimiter(), ','); await byComma.asked;
        choose(delimiter(), ';'); await waitFor(() => heads() === 'a|b,c' && done === 1, 'the preview by semicolon');
        byComma.go(); await waitFor(() => done === 2, 'the older answer'); await settled();
        assert.equal(heads(), 'a|b,c', 'the older preview is not shown'); assert.equal(delimiter().value, ';');
        // Nor its fault.
        choose(delimiter(), '|'); await failing.asked;
        choose(delimiter(), ';'); await waitFor(() => done === 3, 'the preview again'); await settled();
        failing.stop(new Error('Den äldre läsningen föll')); await waitFor(() => done === 4, 'the older fault'); await settled();
        assert.ok(!root.querySelector('.dm-center').textContent.includes('Den äldre läsningen föll'), 'the older fault is not told'); assert.equal(heads(), 'a|b,c');
      });
    });
    return 'ok';
  }, 60000);

  test('source switch: in Kontrollera the findings and the achieved needs stay with the dataset and the model they are of (P-2247)', async () => {
    const plan = D.require('data/plan'); const files = D.require('data/dataset-files');
    await D.ensure(['kontrollera']); const kindChecks = D.require('data/kind-checks'); const loin = D.require('data/loin');
    await withApp(async (shell, root, made) => {
      const planOf = async (name) => { const m = await files.createDataset({ name, kind: 'plan', columns: plan.DP_COLUMNS, rows: [plan.DP_COLUMNS.map((c) => (c.name === 'ordning' ? 0 : c.name === 'objektid' ? 'dp' : c.name === 'objekttyp' ? 'planomrade' : null))], meta: { plan: { slag: 'detaljplan', namn: name, crs: 'EPSG:3006' } } }); made.push(m.id); return m.id; };
      const a = await planOf('Plan A'); const b = await planOf('Plan B'); await inStore(shell, a, b);
      const ofA = gate(); const shown = () => root.querySelector('.dm-center [data-kontrollera-kind]');
      const finding = (id) => [{ id: 'structure', title: 'kindcheck.none', findings: [{ key: 'kindcheck.none', status: 'info', params: {}, objects: [{ label: id }], count: 1 }] }];
      await withStubs([[kindChecks, { run: async (ds) => { if (ds.id === a) await ofA.take(); return finding(ds.id === a ? 'fynd-a' : 'fynd-b'); } }]], async () => {
        shell.store.set({ selectedId: a }); shell.activate('kontrollera'); await ofA.asked;
        shell.store.set({ selectedId: b }); await waitFor(shown, 'the findings of B', 20000);
        const was = shown(); ofA.go(); await settled(); assert.equal(shown(), was, 'B\'s findings stand');
        /** @type {any} */ (was.querySelector('[data-kindcheck-finding]')).click();
        const said = await waitFor(() => root.querySelector('.dm-right [data-kindcheck-chosen]'), 'the finding'); assert.ok(said.textContent.includes('fynd-b') && !said.textContent.includes('fynd-a'), said.textContent);
      });
      // Informationsbehov: the model chosen last is the one shown, and the one saved.
      const importer = D.require('io/import'); const { ifcFile } = D.require('tests/fixtures/ifc');
      const IDS = '<?xml version="1.0" encoding="UTF-8"?><ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema"><ids:info><ids:title>Behov</ids:title></ids:info><ids:specifications><ids:specification name="Väggar" ifcVersion="IFC4"><ids:applicability minOccurs="1" maxOccurs="unbounded"><ids:entity><ids:name><ids:simpleValue>IFCWALL</ids:simpleValue></ids:name></ids:entity></ids:applicability><ids:requirements><ids:attribute cardinality="required"><ids:name><ids:simpleValue>Name</ids:simpleValue></ids:name></ids:attribute></ids:requirements></ids:specification></ids:specifications></ids:ids>';
      const ids = await importer.run(new File([IDS], 'vaxelbehov.ids'), { format: 'ids' }, null, 'Växelbehovet'); made.push(ids.id);
      const one = await importer.run(ifcFile({ walls: 1 }), { format: 'model' }, null, 'Modell ett'); made.push(one.id); const two = await importer.run(ifcFile({ walls: 2 }), { format: 'model' }, null, 'Modell två'); made.push(two.id);
      await inStore(shell, ids.id, one.id, two.id);
      const ofOne = gate(); const result = (pass, fail) => ({ at: '2026-12-24T04:00:00.000Z', file: 'vaxelbehov.ids', specs: 1, checks: 1, pass, fail, specifications: [{ name: 'Väggar', pass, fail, na: 0 }] });
      await withStubs([[loin, { idsResultOf: async (id) => { if (id === one.id) { await ofOne.take(); return result(0, 7); } return id === two.id ? result(2, 0) : null; } }]], async () => {
        shell.store.set({ selectedId: two.id }); shell.store.set({ selectedId: ids.id }); const card = await waitFor(() => root.querySelector('[data-card="loin"]'), 'the card', 20000);
        const model = () => root.querySelector('[data-kontrollera-ids-model]'); const state = () => { const x = card.querySelector('[data-loin-spec]'); return x && x.getAttribute('data-loin-state'); };
        assert.equal(model().value, two.id, 'the model shown last is the one chosen from the start'); choose(model(), one.id); await ofOne.asked;
        choose(model(), two.id); await waitFor(() => state() === 'met', 'the second model\'s');
        ofOne.go(); await settled(); assert.equal(state(), 'met', 'the first model\'s check is not shown as the second\'s'); assert.equal(model().value, two.id);
      });
    });
    return 'ok';
  }, 120000);

  test('source switch: the control plan\'s server and project cannot be changed while it is sent, and can afterwards (P-2247)', async () => {
    await D.ensure(['cde', 'kontrollera']); const opencde = D.require('api/families/opencde'); const connectors = D.require('api/connectors'); const kpl = D.require('api/families/kpl'); const plan = D.require('data/control-plan');
    await withApp(async (shell, root, made) => {
      const model = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Kontrollhuset'); made.push(model.id);
      await plan.add(model.id, { title: 'Fukt', requirement: 'Krav' }); await inStore(shell, model.id);
      const projects = gate();
      await withStubs([[connectors, { list: async () => [server('ett'), server('tva')] }], [kpl, { extension: async () => null }],
        [opencde, { signedIn: () => true, projects: async () => projects.take() }]], async () => {
        shell.store.set({ selectedId: model.id }); shell.activate('kontrollera'); await D.require('tests/open-check').open(root, 'control-plan');
        // The card is made again when the model's record changes: always the one shown.
        const card = () => root.querySelector('[data-card="control-plan"]'); const source = () => card() && pick(card(), t('issues.source')); const project = () => card() && pick(card(), t('opencde.project'));
        const send = () => { const x = card() && /** @type {any} */ (card().querySelector('[data-control-send] button')); return x && !x.disabled ? x : null; }; const locked = (el) => el.hasAttribute('disabled');
        await waitFor(() => source() && send(), 'the servers', 20000); assert.ok(!locked(source()), 'free before');
        send().click(); await projects.asked; await waitFor(() => source() && locked(source()), 'locked while the projects are read');
        projects.go([{ project_id: 'a', name: 'A' }, { project_id: 'b', name: 'B' }]);
        const reviewed = () => waitFor(() => { const d = document.querySelector('dialog[open]'); return d && d.querySelector('[data-review-controlplan]') ? d : null; }, 'the review', 20000);
        const cancel = async () => {
          /** @type {any} */ (Array.from((await reviewed()).querySelectorAll('dm-button')).find((x) => x.textContent.trim() === t('common.cancel'))).querySelector('button').click();
          await waitFor(() => project() && !locked(project()) && !locked(source()), 'free afterwards');
        };
        await reviewed(); assert.ok(locked(source()), 'what is reviewed goes to the server it is reviewed for'); await cancel(); assert.ok(card().textContent.includes(t('controlplan.send.cancelled')));
        // The projects are known now, and the project is held the same way.
        (await waitFor(send, 'the button again')).click(); await reviewed(); assert.ok(locked(source()) && locked(project()), 'and to the project'); await cancel();
        choose(project(), 'b'); await settled(); assert.equal(project().value, 'b');
        choose(source(), 'tva'); await settled(); assert.ok(source().value === 'tva' && !project(), 'another server has projects of its own');
      });
    });
    return 'ok';
  }, 90000);
})();

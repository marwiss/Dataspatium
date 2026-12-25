// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a saved view hides (P-2550, data/view-visibility): which elements are the exceptions, found again by GlobalId in the file's
 * later versions, the design alternatives shown, a view kept, shown and copied as a link in Bearbeta, one saved before the elements
 * were kept, one whose elements are gone, and the way through BCF 3.0 and 2.1 to an issue's view.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  async function waitFor(fn, timeoutMs = 8000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 40)); }
  }
  /** Three walls beside each other; with `whole` the second is the only part of an assembly without a shape of its own. */
  function walls(name, whole = false) {
    const f = D.require('tests/fixtures/small-ifc').start({ name });
    const guids = [0, 6, 12].map((x) => { const guid = f.G(); return { guid, id: f.add(`IFCWALL('${guid}',$,'V${x}',$,$,#${f.place(x)},#${f.box(4, 0.3, 2.6)},$,$)`) }; });
    const unit = whole ? f.G() : ''; const top = whole ? [f.add(`IFCELEMENTASSEMBLY('${unit}',$,'Enhet',$,$,#${f.place(6)},$,$,.FACTORY.,.NOTDEFINED.)`)] : [];
    if (whole) f.add(`IFCRELAGGREGATES('${f.G()}',$,$,$,#${top[0]},(#${guids[1].id}))`);
    f.contain(f.storeys[0], whole ? [guids[0].id, top[0], guids[2].id] : guids.map((x) => x.id));
    return { file: f.file(), walls: guids, unit };
  }
  const xyz = (x, y, z) => ({ x, y, z });
  const CAMERA = { camera_view_point: xyz(5, -20, 3), camera_direction: xyz(0, 1, 0), camera_up_vector: xyz(0, 0, 1), field_of_view: 60, aspect_ratio: 1.5 };

  test('view visibility: the hidden are the exceptions, but the shown when they stand alone, and a filter goes by the shorter list (P-2550)', async (assert) => {
    await D.ensure(['bearbeta']); const v = D.require('data/view-visibility'); const designs = D.require('data/design-options'); const link = D.require('data/view-link');
    assert.deepEqual(v.exceptionsOf([1, 2, 3], [1, 2, 3], 'alone'), { others: true, ids: [] }, 'nothing hidden');
    assert.deepEqual(v.exceptionsOf([1, 2, 3], [2], ''), { others: true, ids: [1, 3] }); assert.deepEqual(v.exceptionsOf([1, 2, 3], [2, 3], 'alone'), { others: false, ids: [2, 3] });
    assert.deepEqual([v.exceptionsOf([1, 2, 3], [2], 'filter'), v.exceptionsOf([1, 2, 3], [1, 2], 'filter')], [{ others: false, ids: [2] }, { others: true, ids: [3] }]);
    assert.deepEqual([v.narrows(null), v.narrows({ default_visibility: true }), v.narrows({ default_visibility: false, exceptions: [] }), v.narrows({ exceptions: [{ ifc_guid: 'a' }] })], [false, false, false, true]);
    const q = [{ name: 'Trappa', shown: 'A', alternatives: [{ name: 'A', guids: [] }, { name: 'B', guids: [] }] }, { name: 'Fasad', shown: null, alternatives: [{ name: 'Tegel', guids: [] }] }];
    const got = designs.chosen(q, [{ question: 'Trappa', shown: 'B' }, { question: 'Fasad', shown: 'Puts' }, { question: 'Tak', shown: 'Plåt' }, { question: 'Dörr', shown: null }]);
    assert.deepEqual([got.questions.map((x) => x.shown), got.missing, got.changed], [['B', null], ['Fasad: Puts', 'Tak: Plåt'], true]); assert.equal(q[0].shown, 'A', 'the questions given are left');
    assert.equal(designs.chosen(q, [{ question: 'Trappa', shown: 'A' }]).changed, false);
    const G = '1MergeCorpusGuid000008'; assert.deepEqual(link.ofKept({ visibility: { default_visibility: false, exceptions: [{ ifc_guid: G }] } }), { only: [G], away: [], many: false });
    assert.deepEqual(link.ofKept({}), { only: [], away: [], many: false }, 'a view from before'); assert.equal(link.ofKept({ visibility: { default_visibility: true, exceptions: Array.from({ length: 61 }, () => ({ ifc_guid: G })) } }).many, true);
    return 'ok';
  });

  test('view visibility: a view kept in Bearbeta shows what it showed, with its design alternative, and says what is gone (P-2550)', async (assert) => {
    const datasets = D.require('data/datasets'); const files = D.require('platform/files'); const copy = files.copyText; let copied = ''; files.copyText = async (text) => { copied = await text; };
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); let id = null;
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await D.ensure(['bearbeta']);
      const made = walls('vyer.ifc'); id = (await D.require('io/import').run(made.file, { format: 'model' }, null, 'Vyhus')).id; const [a, b, c] = made.walls;
      const designs = D.require('data/design-options'); await designs.write(id, [{ name: 'Vägg', shown: 'A', alternatives: [{ name: 'A', guids: [b.guid] }, { name: 'B', guids: [c.guid] }] }]);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 5000, 'the dataset'); shell.store.set({ selectedId: id }); shell.activate('bearbeta');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel)); const press = (sel) => { const el = q(sel); if (!el) throw new Error('no ' + sel); (el.querySelector('button') || el).click(); };
      const hd = () => { const el = q('.dm-model-host:not(.dm-model-plan)'); return el && el._dmModel; }; await waitFor(() => q('.dm-model-host dm-viewcube') && hd(), 60000, 'the 3D view');
      const shows = async (want, label) => { const key = want.map((x) => x.id).sort((x, y) => x - y).join(); await waitFor(() => hd() && hd().shownIds().map(Number).sort((x, y) => x - y).join() === key, 15000, `${label}; shown ${hd() && hd().shownIds()} of ${key}`); };
      const kept = async () => (await datasets.ensureOpen(id)).meta.savedViews || []; const guids = (v) => v.visibility.exceptions.map((x) => x.ifc_guid).sort();
      const save = async (name) => { const field = q('.dm-right [data-model-views-name] input'); field.value = name; field.dispatchEvent(new Event('input', { bubbles: true })); press('.dm-right [data-model-views-add]'); await waitFor(() => q(`.dm-right [data-model-saved-view="${name}"]`), 10000, name); return (await kept()).find((v) => v.name === name); };
      const show = (name) => press(`.dm-right [data-model-saved-view="${name}"]`);
      await shows([a, b], 'alternative B hidden');
      press('[data-model-views-toggle]'); await waitFor(() => q('.dm-right [data-model-views-add]'), 8000, 'Sparade vyer');

      // One wall alone, and one hidden by the view beside what the alternative hides.
      hd().select([a.id], { fit: false }); press('[data-model-isolate]'); await shows([a], 'one alone'); const alone = await save('Ensam');
      assert.deepEqual([alone.visibility.default_visibility, guids(alone), alone.alternatives], [false, [a.guid], [{ question: 'Vägg', shown: 'A' }]]);
      press('[data-model-isolate]'); await shows([a, b], 'the others again'); const open = await save('Med A'); assert.deepEqual([open.visibility.default_visibility, guids(open)], [true, [c.guid]]);
      const file = await D.require('data/model').original(id); assert.ok(!/Med A|visibility/.test(new TextDecoder().decode(file.bytes)), 'nothing of it in the IFC file');

      // Another alternative and everything; each view back as it was, and the alternatives are still free to change.
      press('[data-model-designs-bar-all]'); await shows([a, b, c], 'every alternative'); show('Med A'); await shows([a, b], 'alternative A with the view');
      assert.equal((await designs.read(id))[0].shown, 'A'); assert.ok(!q('[data-model-away]'), 'what the alternative hides is the alternative\'s, not hidden twice');
      press('[data-model-designs-bar-all]'); await shows([a, b, c], 'and free again'); show('Ensam'); await shows([a], 'alone again'); assert.ok(q('[data-model-isolate]').hasAttribute('active'), 'its button says so'); show('Med A'); await shows([a, b], 'the isolation let go');

      // The link of a view hides the same.
      press('.dm-right [data-model-saved-view-link="Med A"]'); await waitFor(() => copied, 8000, 'the link'); const linked = D.require('data/deep-link').partsOf(D.require('data/deep-link').parse(copied).object).view; assert.deepEqual([linked.only, linked.away], [[], [c.guid]]);

      // From before, one of an element that the file has under another GlobalId, and ones whose elements and alternative are gone.
      const gone = '3GoneSinceThisView0000'; const was = '3WasCalledThisBefore00'; const { visibility: _v, alternatives: _a, ...before } = open; const handle = await datasets.ensureOpen(id);
      await handle.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['guidMoves', JSON.stringify({ [was]: b.guid })]); handle.meta.guidMoves = { [was]: b.guid };
      const hides = (name, on, list, alternatives) => Object.assign({}, before, { name, visibility: { default_visibility: on, exceptions: list.map((g) => ({ ifc_guid: g })) }, alternatives });
      await datasets.updateMeta(id, { savedViews: [alone, open, Object.assign({}, before, { name: 'Gammal' }), hides('Bytt', true, [was], [{ question: 'Vägg', shown: null }]), hides('Borta', true, [a.guid, gone], [{ question: 'Vägg', shown: 'C' }]), hides('Tom', false, [gone], [])] }, { quiet: true });
      press('[data-model-views-toggle]'); await waitFor(() => !q('.dm-right [data-model-views-add]'), 8000, 'closed'); press('[data-model-views-toggle]'); await waitFor(() => q('.dm-right [data-model-saved-view="Tom"]'), 8000, 'the views read anew');
      show('Ensam'); await shows([a], 'alone'); hd().setSection([{ location: [0, 0, 1], direction: [0, 0, 1] }]); show('Gammal'); await waitFor(() => !hd().section().length, 8000, 'its camera and section'); await shows([a], 'a view from before leaves what is hidden');
      show('Bytt'); await shows([a, c], 'followed to its new GlobalId'); assert.ok(!q('[data-model-views-gone]'), 'nothing is missing'); assert.equal(q('[data-model-away]').getAttribute('data-model-away'), '1', 'the view says one is hidden');
      show('Borta'); await shows([b, c], 'what is left is hidden'); const told = await waitFor(() => q('[data-model-views-gone]'), 8000, 'what is gone'); assert.equal(told.textContent, `${t('model.views.gone', { n: 1 })} ${t('model.views.gone.alternative', { names: 'Vägg: C' })}`); assert.ok(!/model\.views|\{/.test(told.textContent), told.textContent);
      show('Tom'); await waitFor(() => q('[data-model-views-gone]') && q('[data-model-views-gone]').textContent === t('model.views.gone.all'), 8000, 'nothing of it is left'); await shows([a, b, c], 'so everything shows');
      return 'ok';
    } finally { files.copyText = copy; history.replaceState(null, '', location.pathname + location.search); root.remove(); if (id) await datasets.remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 180000);

  test('view visibility: it goes out in BCF 3.0 and comes back from 3.0 and 2.1, and an issue\'s view shows it (P-2550)', async (assert) => {
    const datasets = D.require('data/datasets'); const bcfXml = D.require('data/bcf-xml'); const basic = D.require('ui/basic'); const zip = D.require('platform/storage/zip'); const panels = await D.ensure(['cde', 'import'], () => D.require('ui/bearbeta/model-issues'));
    const made = walls('arenden.ifc'); const model = await D.require('io/import').run(made.file, { format: 'model' }, null, 'Dolda ärenden'); const [a, b, c] = made.walls; const ids = [model.id];
    const topic = '51111111-1111-4111-8111-111111111111'; const view = '52222222-2222-4222-8222-222222222222'; const visibility = { default_visibility: true, exceptions: [{ ifc_guid: b.guid }, { ifc_guid: c.guid }] };
    const names = (vis) => [vis.default_visibility, vis.exceptions.map((x) => x.ifc_guid)]; const want = [true, [b.guid, c.guid]];
    const ctx = { ui: { button: basic.button, toast: { show() {} }, dialog: D.require('ui/overlays').dialog }, shell: { log() {} }, services: { files: { download() {}, safeName: (n, e) => `${n}.${e}` } } };
    const seen = /** @type {any[]} */ ([]); let panel = panels.create(ctx, model, { select() {}, marked: () => [a.id], camera: () => true, seen: async () => visibility, visibility: (v) => seen.push(v), view: () => ({ position: [10, 10, 10], target: [0, 0, 0], up: [0, 1, 0], fov: 50, aspect: 1.5 }) });
    try {
      // Out: an issue made of the marked in a view that hides something.
      const out = await panel.fileTopics({ title: 'Fri vägg' }); assert.ok(out, panel.state.error); const bytes = new Uint8Array(await out.arrayBuffer()); const read = await bcfXml.read(bytes);
      assert.equal(read.version, '3.0'); assert.deepEqual(names(read.viewpoints[0].components.visibility), want, 'in the file'); assert.deepEqual(read.viewpoints[0].components.selection.map((x) => x.ifc_guid), [a.guid]);
      const checker = D.require('tests/bcf-schema-check'); const schemas = await checker.schemas(); if (schemas) assert.deepEqual(checker.checkArchive(schemas, await zip.readZip(bytes), '3.0'), [], 'valid BCF 3.0');
      // In: the same visibility in a file of 3.0 and in one of 2.1, whose issue shows it; an issue without any says nothing.
      const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<VisualizationInfo Guid="${view}"><Components><ViewSetupHints SpacesVisible="false" SpaceBoundariesVisible="false" OpeningsVisible="false"/><Visibility DefaultVisibility="false"><Exceptions><Component IfcGuid="${a.guid}"/></Exceptions></Visibility></Components><PerspectiveCamera><CameraViewPoint><X>5</X><Y>-20</Y><Z>3</Z></CameraViewPoint><CameraDirection><X>0</X><Y>1</Y><Z>0</Z></CameraDirection><CameraUpVector><X>0</X><Y>0</Y><Z>1</Z></CameraUpVector><FieldOfView>60</FieldOfView></PerspectiveCamera></VisualizationInfo>`;
      const old = await zip.createZip(D.require('tests/fixtures/bcf').bytesOf({ 'bcf.version': '<?xml version="1.0"?><Version VersionId="2.1"><DetailedVersion>2.1</DetailedVersion></Version>', [`${topic}/markup.bcf`]: `<?xml version="1.0"?><Markup><Topic Guid="${topic}" TopicType="Issue" TopicStatus="Open"><Title>Fri vägg</Title><CreationDate>2026-10-02T08:00:00Z</CreationDate><CreationAuthor>granskare</CreationAuthor></Topic><Viewpoints Guid="${view}"><Viewpoint>viewpoint.bcfv</Viewpoint></Viewpoints></Markup>`, [`${topic}/viewpoint.bcfv`]: xml }));
      const plain = '53333333-3333-4333-8333-333333333333'; const issue = (guid, vp, components) => ({ topic: { guid, title: guid === topic ? 'Fri vägg' : 'Utan', topic_status: 'Open', topic_type: 'Issue', creation_date: '2026-01-02T03:04:05Z', creation_author: 'granskare' }, comments: [], viewpoints: [{ viewpoint: { guid: vp, perspective_camera: CAMERA, components } }] });
      const now = await bcfXml.write([issue(topic, view, { selection: [{ ifc_guid: a.guid }], visibility }), issue(plain, '54444444-4444-4444-8444-444444444444', { selection: [{ ifc_guid: a.guid }] })]);
      panel.destroy();
      for (const [file, version, expected] of /** @type {any[]} */ ([[now, '3.0', want], [old, '2.1', [false, [a.guid]]]])) {
        const taken = await D.require('io/import').run(new File([file], `dolt-${version}.bcfzip`), {}, null, 'Dolt ' + version); ids.push(taken.id); seen.length = 0;
        panel = panels.create(ctx, model, { select() {}, camera: () => true, visibility: (v) => seen.push(v) }); document.body.appendChild(panel.el);
        await panel.start(); if (!(panel.state.connector && panel.state.connector.file && panel.state.connector.file.id === taken.id)) { panel.state.connector = panel.state.connectors.find((x) => x.file && x.file.id === taken.id); await panel.load(); }
        await panel.choose(panel.state.topics.find((x) => x.guid === topic)); await waitFor(() => seen.length === 1, 8000, 'its visibility'); assert.deepEqual(names(seen[0]), expected, version);
        // Written on as 3.0 it is still there.
        const back = await bcfXml.read(await (await bcfXml.write([{ topic: panel.state.topics.find((x) => x.guid === topic), comments: [], viewpoints: panel.state.viewpoints.map((viewpoint) => ({ viewpoint })) }])).arrayBuffer()); assert.deepEqual(names(back.viewpoints[0].components.visibility), expected, version + ' written on');
        if (version === '3.0') { await panel.choose(panel.state.topics.find((x) => x.guid === plain)); await waitFor(() => seen.length === 2, 8000, 'the other issue'); assert.ok(!D.require('data/view-visibility').narrows(seen[1]), 'which hides nothing'); }
        panel.destroy(); panel.el.remove();
      }
      return 'ok';
    } finally { panel.destroy(); panel.el.remove(); for (const d of (await datasets.list()).filter((x) => ids.includes(x.id) || (x.source && /^dolt-/.test(x.source.fileName || '')))) await datasets.remove(d.id).catch(() => {}); }
  }, 120000);

  test('view visibility: in Bearbeta an issue hides and shows in the 3D view, the next issue lifts it, and what the person hid stays (P-2550)', async (assert) => {
    const datasets = D.require('data/datasets'); const bcfXml = D.require('data/bcf-xml'); const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); const ids = /** @type {string[]} */ ([]);
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await D.ensure(['bearbeta', 'cde', 'import']);
      const made = walls('fynd.ifc', true); const model = await D.require('io/import').run(made.file, { format: 'model' }, null, 'Fyndhus'); ids.push(model.id); const [a, b, c] = made.walls;
      const guid = (n) => `6${n}111111-1111-4111-8111-111111111111`; const issue = (n, title, visibility) => ({ topic: { guid: guid(n), title, topic_status: 'Open', topic_type: 'Issue', creation_date: '2026-01-02T03:04:05Z', creation_author: 'granskare' }, comments: [], viewpoints: [{ viewpoint: { guid: guid(n + 4), perspective_camera: CAMERA, components: { selection: [{ ifc_guid: a.guid }], visibility } } }] });
      const bytes = await bcfXml.write([issue(1, 'Dold', { default_visibility: true, exceptions: [{ ifc_guid: made.unit }] }), issue(2, 'Ensam', { default_visibility: false, exceptions: [{ ifc_guid: a.guid }] }), issue(3, 'Allt', { default_visibility: true })]);
      const file = await D.require('io/import').run(new File([bytes], 'fynd.bcfzip'), {}, null, 'Fynd'); ids.push(file.id);
      await waitFor(() => ids.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 8000, 'both'); shell.store.set({ selectedId: model.id, openModelIssues: { datasetId: model.id } }); shell.activate('bearbeta');
      const q = (sel) => /** @type {any} */ (root.querySelector(sel)); const hd = () => { const el = q('.dm-model-host:not(.dm-model-plan)'); return el && el._dmModel; }; await waitFor(() => q('.dm-model-host dm-viewcube') && hd(), 60000, 'the 3D view');
      const shows = (want, label) => waitFor(() => hd().shownIds().map(Number).sort((x, y) => x - y).join() === want.map((x) => x.id).join(), 15000, label);
      const row = (n) => waitFor(() => q(`[data-issue="${guid(n)}"]`), 30000, 'issue ' + n); const open = async (n) => { const el = await row(n); (el.matches('button') ? el : el.querySelector('button') || el).click(); };
      await open(1); await shows([a, c], 'the whole named, its part hidden'); await open(2); await shows([a], 'one alone'); await open(3); await shows([a, b, c], 'lifted');
      hd().select([c.id], { fit: false }); (q('[data-model-isolate]').querySelector('button') || q('[data-model-isolate]')).click(); await shows([c], 'the person\'s own'); await open(1); await shows([a, c], 'an issue that says what shows'); await open(3); await shows([a, b, c], 'lifted');
      hd().select([c.id], { fit: false }); (q('[data-model-isolate]').querySelector('button') || q('[data-model-isolate]')).click(); await shows([c], 'the person\'s own again'); await open(3); await new Promise((r) => setTimeout(r, 800)); await shows([c], 'an issue that says nothing leaves it');
      return 'ok';
    } finally { history.replaceState(null, '', location.pathname + location.search); root.remove(); for (const id of ids.reverse()) await datasets.remove(id).catch(() => {}); for (const d of (await datasets.list()).filter((x) => x.source && x.source.fileName === 'fynd.bcfzip')) await datasets.remove(d.id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 180000);

  /** Opens a model in Bearbeta with Sparade vyer open, and gives what the tests below press and ask. @param {HTMLElement} root @param {string} id @param {number} [links] */
  async function opened(root, id, links = 0) {
    const datasets = D.require('data/datasets'); const shell = await D.require('app').start(root); await D.ensure(['bearbeta', 'draw']);
    await waitFor(() => shell.store.get().datasets.some((d) => d.id === id), 8000, 'the dataset'); shell.store.set({ selectedId: id }); shell.activate('bearbeta');
    const q = (sel) => /** @type {any} */ (root.querySelector(sel)); const button = (el) => el.querySelector('button') || el; const press = (sel) => { const el = q(sel); if (!el) throw new Error('no ' + sel); button(el).click(); };
    const hd = () => { const el = q('.dm-model-host:not(.dm-model-plan)'); return el && el._dmModel; }; await waitFor(() => q('.dm-model-host dm-viewcube') && hd(), 60000, 'the 3D view');
    if (links) await waitFor(() => q('.dm-model-host:not(.dm-model-plan) canvas').getAttribute('data-model-links') === String(links), 60000, 'the linked model');
    const shows = async (want, label) => { const key = want.map(Number).sort((x, y) => x - y).join(); await waitFor(() => hd() && hd().shownIds().map(Number).sort((x, y) => x - y).join() === key, 15000, `${label}; shown ${hd() && hd().shownIds()} of ${key}`); };
    const ghosts = (n, label) => waitFor(() => Number(q('.dm-model-host:not(.dm-model-plan) canvas').getAttribute('data-model-ghosts') || 0) === n, 8000, label);
    press('[data-model-views-toggle]'); await waitFor(() => q('.dm-right [data-model-views-add]'), 8000, 'Sparade vyer');
    const save = async (name) => {
      const field = q('.dm-right [data-model-views-name] input'); field.value = name; field.dispatchEvent(new Event('input', { bubbles: true })); press('.dm-right [data-model-views-add]'); await waitFor(() => q(`.dm-right [data-model-saved-view="${name}"]`), 10000, name);
      const v = (await datasets.ensureOpen(id)).meta.savedViews.find((x) => x.name === name); return [v.visibility.default_visibility, v.visibility.exceptions.map((x) => x.ifc_guid).sort(), !!v.seeThrough];
    };
    return { shell, q, press, hd, shows, ghosts, save, show: (name) => press(`.dm-right [data-model-saved-view="${name}"]`) };
  }
  const stage = () => { history.replaceState(null, '', location.pathname + location.search); const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); return root; };

  test('view visibility: a view saved with a filter, with layers turned off and with the rest see-through comes back as it was (P-2550)', async (assert) => {
    const root = stage(); let id = null;
    try {
      const f = D.require('tests/fixtures/small-ifc').start({ name: 'lager.ifc' }); const shape = [];
      const [a, b, c] = ['IFCWALL', 'IFCWALL', 'IFCCOLUMN'].map((type, i) => { const guid = f.G(); const box = f.box(type === 'IFCWALL' ? 4 : 0.4, 0.3, 2.6); shape.push(box - 1); return { guid, id: f.add(`${type}('${guid}',$,'D${i}',$,$,#${f.place(i * 6)},#${box},$,$)`) }; });
      f.contain(f.storeys[0], [a.id, b.id, c.id]); f.add(`IFCPRESENTATIONLAYERASSIGNMENT('Yttre',$,(#${shape[0]}),$)`); f.add(`IFCPRESENTATIONLAYERASSIGNMENT('Inre',$,(#${shape[1]},#${shape[2]}),$)`);
      id = (await D.require('io/import').run(f.file(), { format: 'model' }, null, 'Lagerhus')).id;
      const { q, press, hd, shows, ghosts, save, show } = await opened(root, id); const all = [a.id, b.id, c.id];
      const type = () => /** @type {any} */ (root.querySelector(`.dm-right dm-select[aria-label="${t('model.filter.type')}"]`)); const filter = (v) => { const el = type(); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      const layer = (name) => q(`.dm-right [data-model-layer="${name}"]`); const turn = (name, on) => { const el = layer(name); el.checked = on; el.dispatchEvent(new Event('change', { bubbles: true })); };
      await shows(all, 'everything');

      // A filter: what it left out is the exceptions, or what it left when that is fewer. Shown again the fields are empty, since the view says it.
      filter('IfcWall'); await shows([a.id, b.id], 'the walls'); assert.deepEqual(await save('Väggar'), [true, [c.guid], false]);
      filter('IfcColumn'); await shows([c.id], 'the column'); assert.deepEqual(await save('Pelare'), [false, [c.guid], false]);
      show('Väggar'); await shows([a.id, b.id], 'the walls again'); assert.deepEqual([type().value, !!q('[data-model-filter-clear]'), q('[data-model-away]').getAttribute('data-model-away')], ['', false, '1']);
      filter('IfcColumn'); await waitFor(() => !hd().shownIds().map(Number).includes(a.id), 8000, 'a filter after the view'); press('[data-model-filter-clear]'); await shows(all, 'Rensa shows everything');
      show('Pelare'); await shows([c.id], 'the column again'); press('[data-model-isolate]'); await shows(all, 'and let go');

      // Layers turned off: the elements are kept, and the switches are on again since the view hides them itself.
      await waitFor(() => { q('.dm-right [data-model-inspector-section="view"]').open = true; return layer('Inre'); }, 20000, 'the layers'); turn('Inre', false); await shows([a.id], 'one layer'); assert.deepEqual(await save('Utan inre'), [true, [b.guid, c.guid].sort(), false]);
      turn('Inre', true); await shows(all, 'on again'); show('Utan inre'); await shows([a.id], 'without the layer'); assert.equal(layer('Inre').checked, true);
      turn('Yttre', false); await shows([], 'the other layer too'); show('Väggar'); await shows([a.id, b.id], 'another view lets the layer show'); assert.equal(layer('Yttre').checked, true, 'and its switch says so');
      show('Utan inre'); await shows([a.id], 'and back'); press('[data-model-away-show]'); await shows(all, 'Visa alla');

      // See-through: the rest is faint, and the view after it, which hides, has nothing faint.
      const pressed = () => q('[data-model-ghost] button').getAttribute('aria-pressed') === 'true';
      hd().select([b.id], { fit: false }); press('[data-model-isolate]'); await shows([b.id], 'one'); press('[data-model-ghost]'); await ghosts(2, 'the rest see-through'); assert.deepEqual(await save('Tonad'), [false, [b.guid], true]);
      show('Utan inre'); await shows([a.id], 'hidden, not faint'); await ghosts(0, 'nothing faint'); assert.equal(pressed(), false);
      show('Tonad'); await shows([b.id], 'one again'); await ghosts(2, 'the rest see-through again'); assert.equal(pressed(), true);
      press('[data-model-isolate]'); await shows(all, 'let go'); await ghosts(0, 'nothing faint when everything shows');
      filter('IfcColumn'); await shows([c.id], 'a filter with the rest see-through'); await ghosts(2, 'faint'); assert.deepEqual(await save('Tonat filter'), [false, [c.guid], true]);
      show('Väggar'); await ghosts(0, 'none'); show('Tonat filter'); await shows([c.id], 'the filter\'s again'); await ghosts(2, 'faint again');
      return 'ok';
    } finally { history.replaceState(null, '', location.pathname + location.search); root.remove(); if (id) await D.require('data/datasets').remove(id).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 180000);

  test('view visibility: a view keeps what is hidden and shown alone in a linked model too, and says what is gone with the link (P-2550)', async (assert) => {
    const root = stage(); const ids = /** @type {string[]} */ ([]); const fed = D.require('data/federation');
    try {
      const made = walls('vard.ifc'); const [a, b, c] = made.walls; const model = await D.require('io/import').run(made.file, { format: 'model' }, null, 'Värdhus'); ids.push(model.id);
      const f = D.require('tests/fixtures/small-ifc').start({ name: 'lank.ifc' }); const parts = ['1LinkedPart0000000001', '1LinkedPart0000000002'].map((g, i) => { const guid = g + '0'; return { guid, own: f.add(`IFCCOLUMN('${guid}',$,'L${i}',$,$,#${f.place(3 + i * 6, 4)},#${f.box(0.4, 0.4, 3)},$,$)`) }; });
      f.contain(f.storeys[0], parts.map((x) => x.own)); const other = await D.require('io/import').run(f.file(), { format: 'model' }, null, 'Länkhus'); ids.push(other.id);
      await D.ensure(['draw'], () => D.require('data/model-links').write(model.id, [other.id]));
      const { q, press, hd, shows, save, show, shell } = await opened(root, model.id, 1); const [d, e] = parts.map((x) => ({ guid: x.guid, id: fed.idOf(1, x.own) })); const all = [a, b, c, d, e].map((x) => x.id);
      await shows(all, 'both files');
      // Dölj from the menu of a right click on the element, one of the linked model's as well as its own.
      const hide = async (id, x, y) => {
        const canvas = q('.dm-model-host:not(.dm-model-plan) .dm-model-canvas'); canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {}; const r = canvas.getBoundingClientRect(); const at = await waitFor(() => { return [1.2, 2.5, 2.9, 0.4].map((z) => hd().screenOf([x, y, z])).find((p) => { const met = hd().elementsAt(p[0], p[1]); return met.length && Number(met[0].id) === Number(id); }); }, 8000, 'the element ' + id);
        const send = (type) => canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 7, isPrimary: true, pointerType: 'mouse', button: 2, buttons: type === 'pointerup' ? 0 : 2, clientX: r.left + at[0], clientY: r.top + at[1] })); send('pointerdown'); send('pointerup');
        const item = await waitFor(() => document.querySelector('.dm-menu [data-menu-item="hide"]'), 15000, 'Dölj'); /** @type {any} */ (item).click();
      };

      await hide(b.id, 6, 0); await shows([a.id, c.id, d.id, e.id], 'its own hidden'); await hide(e.id, 9, 4); await shows([a.id, c.id, d.id], 'one hidden in each'); assert.deepEqual(await save('Dolda'), [true, [b.guid, e.guid].sort(), false]);
      press('[data-model-away-show]'); await shows(all, 'back'); show('Dolda'); await shows([a.id, c.id, d.id], 'one hidden in each again');
      hd().select([d.id], { fit: false }); press('[data-model-isolate]'); await shows([d.id], 'one of the linked alone'); assert.deepEqual(await save('Länkad ensam'), [false, [d.guid], false]);
      show('Dolda'); await shows([a.id, c.id, d.id], 'hidden'); show('Länkad ensam'); await shows([d.id], 'alone again'); assert.ok(!q('[data-model-views-gone]'));

      // Without the link its elements are gone, and the view says so.
      shell.activate('hantera'); await D.require('data/model-links').write(model.id, []); shell.activate('bearbeta'); await waitFor(() => hd() && q('.dm-model-host:not(.dm-model-plan) canvas') && !Number(q('.dm-model-host:not(.dm-model-plan) canvas').getAttribute('data-model-links') || 0), 60000, 'without the link');
      if (!q('.dm-right [data-model-views-add]')) press('[data-model-views-toggle]'); await waitFor(() => q('.dm-right [data-model-saved-view="Dolda"]'), 10000, 'the views');
      show('Dolda'); await shows([a.id, c.id], 'its own hidden'); await waitFor(() => q('[data-model-views-gone]') && q('[data-model-views-gone]').textContent === t('model.views.gone', { n: 1 }), 8000, 'the linked one is gone');
      return 'ok';
    } finally { history.replaceState(null, '', location.pathname + location.search); root.remove(); for (const x of ids) await D.require('data/datasets').remove(x).catch(() => {}); D.require('viz/model-draw').clearCache(); }
  }, 180000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the sample models (decisions F580, F581 a, F582 a; presets/presets.js sampleModels, ui/import/sample-models,
 * tools/build_sample_models.py): the shipped models import as model datasets with their storeys and elements, name no person and
 * carry their credit in the description; the models fetched on request have a pinned https address, SHA-256, licence and credit,
 * and BIM4LCA's say share-alike; a fetch asks consent for 'components', keeps the checked file, and a wrong SHA-256 or a refusal
 * keeps nothing (the network stubbed through D.net.virtual; nothing leaves the page); AC20-FZK-Haus draws in 3D and in plan, and its
 * structure and schedules are read; and Inhämta shows Exempelmodeller, reached from Exempeldata.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const presets = D.require('presets');
  const datasets = D.require('data/datasets');
  const components = D.require('platform/components');
  const consent = D.require('platform/consent');
  const samples = () => D.require('ui/import/sample-models');
  const t = D.require('ui/i18n').t;
  const log = (what, data) => console.log('DATASPATIUM-LOG: sample-models ' + what + ' ' + JSON.stringify(data));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const post = (id) => { const p = presets.sampleModels.find((x) => x.id === id); if (!p) throw new Error('no sample model ' + id); return p; };
  const SHIPPED = ['ac20-fzk-haus', 'simple-scene-building-structural', 'simple-scene-building-hvac', 'simple-scene-infra-road', 'simple-scene-infra-bridge'];
  const REMOTE = 18;
  const made = [];
  const imported = {};
  /** The shipped model's dataset, imported once for this file. @returns {Promise<any>} */
  function importOnce(id) {
    if (!imported[id]) imported[id] = samples().importModel(post(id)).then((meta) => { made.push(meta.id); return meta; });
    return imported[id];
  }
  async function withoutOverride(fn) {
    const saved = localStorage.getItem('dataspatium.consent');
    localStorage.removeItem('dataspatium.consent');
    try { return await fn(); } finally { if (saved !== null) localStorage.setItem('dataspatium.consent', saved); }
  }

  test('sample models: the catalogue ships five models and pins the others to a commit, a SHA-256, a licence and a credit', async (assert) => {
    const list = presets.sampleModels;
    assert.deepEqual(list.filter((p) => !p.remote).map((p) => p.id), SHIPPED);
    assert.equal(list.filter((p) => p.remote).length, REMOTE, 'six parts of Simple-Scene, Old Faithful, Chesapeake, Gymzaal, IfcOpenHouse, two of KIT and six of BIM4LCA');
    assert.equal(new Set(list.map((p) => p.id)).size, list.length, 'unique ids');
    for (const p of list) {
      const s = p.source;
      assert.ok(/^IFC4(X3_ADD2)?$/.test(p.schema), 'IFC4 or later: ' + p.id);
      assert.ok(p.size > 0 && p.format === 'model', 'size and format: ' + p.id);
      assert.ok(s && s.kind === 'preset' && s.publisher && s.license && /^https:\/\//.test(s.url) && /^https:\/\//.test(s.licenseUrl), 'source and licence: ' + p.id);
      assert.ok(t(p.nameKey) !== p.nameKey && t(p.descriptionKey) !== p.descriptionKey && t(s.attributionKey) !== s.attributionKey, 'texts: ' + p.id);
      const credit = samples().creditOf(p);
      assert.ok(credit.includes(s.license) && credit.includes(s.licenseUrl) && credit.includes(t(s.attributionKey)), 'the credit names the licence: ' + p.id);
      if (p.remote) {
        assert.ok(/^https:\/\/(raw|media)\.githubusercontent\.com\/.*\/[0-9a-f]{40}\//.test(p.remote.url), 'a pinned commit on GitHub: ' + p.remote.url);
        assert.ok(/^[0-9a-f]{64}$/.test(p.remote.sha256), 'SHA-256: ' + p.id);
        const spec = samples().specOf(p);
        assert.equal(spec.purpose, 'components');
        assert.deepEqual(spec.urls, [p.remote.url]);
        assert.equal(spec.sha256, p.remote.sha256);
      } else {
        assert.ok(D.assets.info(p.asset), 'the asset is wrapped: ' + p.asset);
      }
    }
    // Synthetic models say so; BIM4LCA's say share-alike; KIT's credit is the one their terms ask for.
    assert.ok(/National Park Service/.test(t('samples.oldfaithful.description')) && /National Park Service/.test(t('samples.oldfaithful.attribution')), 'Old Faithful is not the agency\'s');
    const lca = list.filter((p) => p.id.startsWith('bim4lca-'));
    assert.equal(lca.length, 6);
    assert.ok(lca.every((p) => p.source.license === 'CC BY-SA 4.0' && p.source.shareAlike && p.source.licenseUrl === 'https://creativecommons.org/licenses/by-sa/4.0/'), 'BIM4LCA under CC BY-SA 4.0');
    assert.ok(/© 2024 by Nordic Innovation/.test(t('samples.bim4lca.attribution')) && /CC BY-SA 4\.0/.test(t('samples.bim4lca.attribution')), 'BIM4LCA\'s credit and share-alike');
    for (const id of ['ac20-fzk-haus', 'kit-institute-var-2', 'kit-smiley-west']) assert.ok(t(post(id).source.attributionKey).includes('Institute for Automation and Applied Informatics (IAI) / Karlsruhe Institute of Technology (KIT)'), 'KIT\'s credit: ' + id);
    return list.length + ' models';
  });

  test('sample models: the shipped models import as models with their storeys and elements, name no person and carry their credit', async (assert) => {
    const step = D.require('data/ifc-step');
    const model = D.require('data/model');
    const got = {};
    for (const id of SHIPPED) {
      const meta = await importOnce(id);
      const ds = await datasets.get(meta.id);
      const p = post(id);
      assert.equal(ds.kind, 'model', id);
      assert.equal(ds.model.schema, p.schema, 'schema: ' + id);
      assert.ok(ds.source.preset === id && ds.source.license === p.source.license, 'origin and licence: ' + id);
      assert.ok(ds.description.includes(t(p.descriptionKey)) && ds.description.includes(t(p.source.attributionKey)) && ds.description.includes(p.source.licenseUrl), 'the credit in the description: ' + id);
      const original = await model.original(meta.id);
      const personal = await step.personal(original.bytes);
      const named = personal.persons.filter((x) => !x.neutral && !/Nicht definiert/.test(String(x.label || '')));
      assert.deepEqual(named, [], 'no person named: ' + id + ' ' + JSON.stringify(personal.persons));
      const head = new TextDecoder().decode(original.bytes.slice(0, 600));
      if (id.startsWith('simple-scene-')) assert.ok(head.includes("'Comment [Changed by Dataspatium"), 'the change stated in the header: ' + id);
      got[id] = { elements: ds.model.elements, storeys: (ds.model.storeys || []).map((x) => x.name) };
    }
    log('shipped', got);
    assert.deepEqual(got['ac20-fzk-haus'].storeys, ['Erdgeschoss', 'Dachgeschoss'], 'FZK-Haus has two storeys');
    const counts = Object.fromEntries(SHIPPED.map((id) => [id, got[id].elements]));
    assert.deepEqual(counts, { 'ac20-fzk-haus': 82, 'simple-scene-building-structural': 17, 'simple-scene-building-hvac': 6, 'simple-scene-infra-road': 55, 'simple-scene-infra-bridge': 50 }, 'the elements of each');
    assert.deepEqual(got['simple-scene-building-structural'].storeys, ['00 groundfloor'], 'the structure\'s storey');
    return JSON.stringify(got);
  }, 180000);

  test('sample models: AC20-FZK-Haus draws in 3D and in plan, and its structure and schedules are read', async (assert) => {
    const meta = await importOnce('ac20-fzk-haus');
    const bytes = (await D.require('data/model').original(meta.id)).bytes;
    const out = await D.require('engines/ifc').meshes(bytes, {});
    const triangles = out.batches.reduce((n, b) => n + b.index.length / 3, 0);
    assert.ok(out.elements >= 50 && triangles > 1000, '3D: ' + out.elements + ' elements, ' + triangles + ' triangles');
    // The drawings: a plan per storey with its rooms, two sections and four elevations.
    const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
    const got = await sheets.sheetsOf(await datasets.get(meta.id));
    assert.equal(got.sheets.length, 8, 'two storeys, two sections and four elevations');
    const rooms = got.sheets[0].facts.rooms;
    assert.ok(rooms.length >= 3 && rooms.every((r) => r.area > 0), 'the ground floor\'s rooms with their areas: ' + JSON.stringify(rooms));
    // Struktur: the storeys from the lowest, the types and the materials.
    const ms = D.require('data/model-structure');
    const r = await D.require('data/ifc-step').structures(bytes);
    const names = [];
    (function walk(nodes) { for (const n of nodes) { if (n.c === 'IfcBuildingStorey') names.push(n.n); walk(n.children || []); } })(ms.treeOf(r, 'spatial').roots);
    assert.deepEqual(names, ['Erdgeschoss', 'Dachgeschoss'], 'the storeys in Struktur');
    assert.ok(ms.treeOf(r, 'types').roots.length >= 5, 'types in Struktur: ' + ms.treeOf(r, 'types').roots.length);
    assert.ok(ms.treeOf(r, 'materials').roots.length >= 3, 'materials in Struktur: ' + ms.treeOf(r, 'materials').roots.length);
    // Förteckning: the doors, and the walls grouped.
    const schedule = await D.ensure(['model'], () => D.require('analysis/schedule'));
    const doors = await schedule.run(meta.id, schedule.template('doors'));
    assert.equal(doors.rows.length, 5, 'five doors: ' + JSON.stringify(doors.rows));
    const walls = await schedule.run(meta.id, schedule.template('walls'));
    assert.ok(walls.rows.length > 0, 'the walls: ' + walls.rows.length);
    log('fzk', { elements: out.elements, triangles, rooms: rooms.length, doors: doors.rows.length, walls: walls.rows.length });
    return `${triangles} triangles, ${doors.rows.length} doors`;
  }, 180000);

  test('sample models: both pages of examples are short rows, those of the app first, and what one is, its source and licence unfold (I6)', async (assert) => {
    const ctx = { ui: { icon: () => document.createElement('span') }, store: { get: () => ({ datasets: [] }), set() {} }, shell: { log() {}, activate() {} } }; const said = /** @type {any} */ ({}); const host = document.createElement('div'); document.body.appendChild(host);
    const words = (/** @type {string} */ x) => (x.match(/\S+/g) || []).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
    try {
      for (const [page, view] of /** @type {Array<[string, any]>} */ ([['samples', samples().view(ctx)], ['examples', D.require('ui/import/source-forms').examplesView(ctx)]])) for (const [width, height] of [[900, 900], [342, 700]]) {
        const el = document.createElement('div'); el.className = 'dm-stack'; el.style.cssText = `position:absolute; left:0; top:0; width:${width}px;`; host.replaceChildren(el); view.render(el); await wait(60);
        said[page + ' ' + width] = { windows: Math.round(el.offsetHeight / height * 10) / 10, words: words(el.innerText), wide: el.scrollWidth - width };
      }
      log('pages', said);
      const phone = innerWidth < 760 ? 2.7 : 3.3; // The rows of a phone's window are lower: a phone's column in a wider one has the wider one's air.
      assert.ok(said['samples 900'].windows <= 1.7 && said['samples 342'].windows <= phone && said['examples 900'].windows <= 1 && said['examples 342'].windows <= 1.2, 'the heights: ' + JSON.stringify(said));
      assert.ok(said['samples 900'].words <= 330 && Object.values(said).every((/** @type {any} */ x) => x.wide <= 0), 'the words, and nothing wider than the page: ' + JSON.stringify(said));
      const el = document.createElement('div'); host.replaceChildren(el); const view = samples().view(ctx); view.render(el); const rows = Array.from(el.querySelectorAll('[data-sample-model]')); const row = /** @type {HTMLElement} */ (rows[0]);
      assert.deepEqual(rows.slice(0, SHIPPED.length).map((x) => x.getAttribute('data-sample-model')), SHIPPED, 'those of the app first'); const sees = (/** @type {string} */ x) => row.innerText.includes(x); const p = post(SHIPPED[0]);
      assert.ok(sees(p.schema) && sees(t('samples.included')) && row.querySelector('[data-sample-import] button').checkVisibility(), 'the facts and Importera in the row: ' + row.innerText); assert.ok(!sees(t(p.descriptionKey)) && !sees(p.source.publisher), 'the rest is folded'); assert.ok(!/\((?:[^()]*, )?IFC4/.test(rows.map((x) => x.querySelector('strong').textContent).join(' ')), 'the schema is said once in a row');
      /** @type {HTMLElement} */ (row.querySelector('summary')).click(); await wait(60); assert.ok(sees(t(p.descriptionKey)) && sees(p.source.license) && sees(t(p.source.attributionKey)), 'and unfolds: ' + row.innerText);
      view.render(el); assert.ok(/** @type {any} */ (el.querySelector('[data-sample-model] details')).open, 'and stays so when the page is drawn again');
      return JSON.stringify(said);
    } finally { host.remove(); }
  });

  test('sample models: a fetch asks consent for components, checks the SHA-256 and keeps the file; a wrong sum or a refusal keeps nothing', async (assert) => {
    // The "network": the shipped ventilation file served under a virtual name, so that nothing leaves the page.
    const text = await D.assets.loadText(post('simple-scene-building-hvac').asset);
    const body = new TextEncoder().encode(text);
    const sha = await components.sha256Hex(body.buffer.slice(0));
    D.net.virtual('test-sample-models/', async () => ({ kind: 'binary', data: body.buffer.slice(0) }));
    const fetched = [];
    const fetchStub = (url, init) => { fetched.push(url); return fetch(D.net.assetUrl('test-sample-models/' + encodeURIComponent(String(url).split('/').pop())), init); };
    const base = post('bim4lca-ele-housing-timber');
    const good = Object.assign({}, base, { id: 'test-sample-good', remote: Object.assign({}, base.remote, { sha256: sha }) });
    const bad = Object.assign({}, base, { id: 'test-sample-bad', remote: Object.assign({}, base.remote, { sha256: '0'.repeat(64) }) });
    const saved = await D.require('tests/harness').consentKept('components');
    const asked = [];
    try {
      return await withoutOverride(async () => {
        await consent.set('components', null);
        for (const p of [good, bad]) await components.remove(samples().specOf(p).id);
        // Refused: nothing fetched, nothing kept.
        consent.setAsker(async (purpose, info) => { asked.push([purpose, info.host]); return { allow: false, remember: false }; });
        let err = null;
        try { await samples().importModel(good, { fetch: fetchStub }); } catch (e) { err = e; }
        assert.ok(err && err.name === 'ConsentError', 'refused: ' + (err && err.message));
        assert.equal(fetched.length, 0, 'nothing fetched without consent');
        // Allowed once: fetched, checked, kept and imported with its origin.
        consent.setAsker(async (purpose, info) => { asked.push([purpose, info.host]); return { allow: true, remember: false }; });
        const meta = await samples().importModel(good, { fetch: fetchStub });
        made.push(meta.id);
        assert.deepEqual(asked.map((a) => a[0]), ['components', 'components'], 'asked for components each time');
        assert.equal(asked[1][1], 'raw.githubusercontent.com', 'the host named');
        assert.deepEqual(fetched, [base.remote.url], 'the pinned address');
        const ds = await datasets.get(meta.id);
        assert.equal(ds.kind, 'model');
        assert.ok(ds.source.preset === good.id && ds.source.sha256 === sha && ds.source.file === base.remote.url && ds.source.license === 'CC BY-SA 4.0' && ds.source.shareAlike === true, 'origin, address, sum and licence kept: ' + JSON.stringify(ds.source));
        assert.ok(ds.description.includes(t('samples.bim4lca.attribution')) && ds.description.includes('https://creativecommons.org/licenses/by-sa/4.0/'), 'the credit and the licence in the description');
        assert.ok(await components.cached(samples().specOf(good).id), 'kept in IndexedDB');
        // Again: from the cache, nothing asked or fetched.
        const again = await samples().importModel(good, { fetch: fetchStub });
        made.push(again.id);
        assert.equal(fetched.length, 1, 'the second import uses the kept file');
        assert.equal(asked.length, 2, 'and asks nothing');
        // A wrong SHA-256: refused, nothing kept, no dataset.
        const before = (await datasets.list()).length;
        err = null;
        try { await samples().importModel(bad, { fetch: fetchStub }); } catch (e) { err = e; }
        assert.ok(err && err.integrity === true, 'a wrong sum is refused: ' + (err && err.message));
        assert.equal(await components.cached(samples().specOf(bad).id), null, 'nothing kept');
        assert.equal((await datasets.list()).length, before, 'no dataset');
        return 'ok';
      });
    } finally {
      consent.setAsker(null);
      await consent.set('components', saved);
      D.net.unvirtual('test-sample-models/');
      for (const p of [good, bad]) await components.remove(samples().specOf(p).id).catch(() => {});
    }
  }, 60000);

  test('sample models: Inhämta shows Exempelmodeller with source, licence and credit, and Exempeldata links to it', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await shell.activate('inhamta');
      shell.store.set({ pendingImportSource: 'examples' });
      const center = root.querySelector('.dm-center');
      const link = await waitFor(() => center.querySelector('[data-open-sample-models]'), 8000, 'the link in Exempeldata');
      /** @type {HTMLElement} */ (link.querySelector('button')).click();
      await waitFor(() => center.querySelectorAll('[data-sample-model]').length === presets.sampleModels.length, 8000, 'the cards');
      assert.equal(root.querySelector('.dm-left [data-source="samplemodels"]').getAttribute('aria-current'), 'true', 'the source is marked');
      assert.equal(center.querySelectorAll('[data-sample-models="bundled"] [data-sample-import]').length, SHIPPED.length);
      assert.equal(center.querySelectorAll('[data-sample-models="remote"] [data-sample-fetch]').length, REMOTE);
      const card = center.querySelector('[data-sample-model="chesapeake-bay-bridge-tunnel"]');
      assert.ok(card.textContent.includes('MIT') && card.textContent.includes(t('samples.chesapeake.attribution')), 'licence and credit on the card');
      assert.equal(card.querySelector('[data-sample-license]').getAttribute('href'), post('chesapeake-bay-bridge-tunnel').source.licenseUrl);
      assert.ok(card.textContent.includes(t('samples.from', { host: 'media.githubusercontent.com' })), 'where it is fetched from');
      const lca = center.querySelector('[data-sample-model="bim4lca-ark-housing-timber"]');
      assert.ok(lca.textContent.includes('CC BY-SA 4.0') && lca.textContent.includes(t('samples.bim4lca.attribution')), 'BIM4LCA\'s licence and share-alike on the card');
      return 'ok';
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }, 40000);

  test('sample models: cleanup', async () => {
    for (const id of made.splice(0)) await datasets.remove(id, { quiet: true }).catch(() => {});
    return 'ok';
  });
})();

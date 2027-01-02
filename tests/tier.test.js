// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the tiers (platform/tier, ui/settings/tier; F48 b c, F52 a): the tier in effect is the smallest of the choice (tier 2
 * when none is made), the deployment's ceiling and, for what needs a server, the server's announced tier; the config file as
 * shipped sets nothing; entry points of each tier come and go with it; a deep link to a hidden function says so and raises the
 * tier; going down keeps every dataset; a GeoTIFF is read in every tier, and below BIM och GIS its raster is its table of files.
 * No test reaches the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('tier.servers');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const tier = D.require('platform/tier');
  const datasets = D.require('data/datasets');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(40); }
  }
  /** The app in a hidden root at the address `hash`, as the other mode tests start it. @param {string} [hash] @param {number} [width] */
  async function startShell(hash, width) {
    const root = document.createElement('div');
    root.style.cssText = `position:absolute; left:-10000px; width:${width || 1400}px; height:900px;`;
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search + (hash || ''));
    const shell = await D.require('app').start(root);
    return { root, shell };
  }
  const stop = (root) => { history.replaceState(null, '', location.pathname + location.search); root.remove(); };
  /** Each test starts from no choice and no deployment settings. */
  async function reset() { tier.useConfig(undefined); await tier.set(null); }
  /** And leaves the tier the suite runs in (tests/start.js): Experimentell. */
  async function restore() { tier.useConfig(undefined); await tier.set(3); }

  test('tier: the tier in effect is the default 2, the choice, capped by the deployment and by the server', async (assert) => {
    await reset();
    try {
      assert.equal(tier.DEFAULT, 2, 'BIM och GIS with no choice made (F52 a)');
      assert.equal(tier.choice(), null);
      assert.equal(tier.current(), 2);
      assert.equal(tier.compute({}), 2);
      assert.equal(tier.compute({ chosen: 3 }), 3);
      assert.equal(tier.compute({ chosen: 3, ceiling: 'bim-gis' }), 2, 'the ceiling caps the choice');
      assert.equal(tier.compute({ chosen: null, ceiling: 'documents' }), 1, 'and the default');
      assert.equal(tier.compute({ chosen: 3, server: 'documents' }), 1, 'the server caps what needs it');
      assert.equal(tier.compute({ chosen: 2, server: null }), 2, 'a server that announces nothing caps nothing');
      assert.deepEqual(tier.TIERS.map((x) => x.key), ['documents', 'bim-gis', 'experimental']);
      assert.equal(tier.level('BIM-GIS'), 2); assert.equal(tier.level(3), 3); assert.equal(tier.level('4'), null); assert.equal(tier.level('läge'), null);
      assert.equal(await tier.set('experimental'), 3);
      assert.equal(tier.current(), 3);
      assert.equal(await D.require('platform/storage/idb').getSetting('ui.tier', null), 3, 'the choice is kept in IndexedDB');
      await tier.set(null);
      assert.equal(tier.current(), 2, 'back to the default');
      // A ceiling refuses a higher choice and caps one made before it.
      await tier.set(3);
      tier.useConfig({ tier: 'documents' });
      assert.equal(tier.current(), 1, 'capped');
      assert.equal(tier.ceiling(), 1);
      let refused = '';
      try { await tier.set(2); } catch (err) { refused = String(err.message); }
      assert.ok(refused.includes(t('tier.documents')), 'a choice above the ceiling is refused in words: ' + refused);
      tier.useConfig(undefined);
      assert.equal(tier.current(), 3, 'the choice holds again without the ceiling');
      // The server's tier, by the connector's id or its address.
      tier.noteServer({ id: 'tier-test-cde', baseUrl: 'https://cde.tier.test/' }, 'documents');
      assert.equal(tier.serverTier('tier-test-cde'), 1);
      assert.equal(tier.serverTier('https://CDE.tier.test'), 1);
      assert.ok(!tier.shows('cde.bcf', { server: 'tier-test-cde' }), 'BCF needs tier 2 of the server');
      assert.ok(tier.shows('cde.bcf'), 'without a server named, the app\'s own tier');
      assert.ok(tier.shows('kind:model', { server: 'tier-test-cde' }), 'what needs no server is not capped by it');
      const why = tier.why('cde.bcf', { server: 'tier-test-cde' });
      assert.equal(why.cap, 'server'); assert.ok(!why.canRaise);
      tier.noteServer({ id: 'tier-test-cde', baseUrl: 'https://cde.tier.test' }, undefined);
      assert.ok(tier.shows('cde.bcf', { server: 'tier-test-cde' }), 'nothing announced caps nothing');
      return 'ok';
    } finally { await restore(); }
  });

  test('tier: the deployment config is checked, the shipped file sets nothing, and it may preset the language', async (assert) => {
    const bad = tier.readConfig({ tier: 'läge', language: 'xx', server: { baseUrl: 'ftp://x' } });
    assert.deepEqual(bad, { ceiling: null, language: null, server: null }, 'what does not check out is left out');
    const good = tier.readConfig({ tier: 'bim-gis', language: 'en', server: { baseUrl: ' https://cde.example.org/ ', name: 'Vår server' } });
    assert.deepEqual(good, { ceiling: 2, language: 'en', server: { baseUrl: 'https://cde.example.org', name: 'Vår server' } });
    assert.deepEqual(tier.readConfig(undefined), { ceiling: null, language: null, server: null }, 'no file, no settings');
    // The file next to index.html, as the release ships it: loading it defines nothing.
    const before = /** @type {any} */ (globalThis).DATASPATIUM_CONFIG;
    await D.assets.loadScript('../dataspatium.config.js');
    assert.equal(/** @type {any} */ (globalThis).DATASPATIUM_CONFIG, before, 'the shipped dataspatium.config.js sets nothing');
    // The language the deployment sets comes after a choice and a ?lang= link, and before the browser's.
    assert.deepEqual(D.boot.chosenLanguages({ search: '', stored: null, preset: 'en', prefs: ['sv-SE'] }), ['en']);
    assert.deepEqual(D.boot.chosenLanguages({ search: '', stored: 'sv', preset: 'en', prefs: ['sv-SE'] }), ['sv']);
    assert.deepEqual(D.boot.chosenLanguages({ search: '?lang=de', stored: null, preset: 'en', prefs: ['sv-SE'] }), ['de', 'en-missing']);
    assert.deepEqual(D.boot.chosenLanguages({ search: '', stored: null, preset: 'xx', prefs: ['sv-SE'] }), ['languages', 'sv'], 'an unknown preset is ignored');
    return 'ok';
  });

  test('tier: the deployment\'s server becomes a source once, without contacting it or replacing a source on the same host', async (assert) => {
    const opencde = D.require('api/families/opencde');
    const connectors = D.require('api/connectors');
    const idb = D.require('platform/storage/idb');
    const consent = D.require('platform/consent');
    const asked = [];
    consent.setAsker(async (purpose) => { asked.push(purpose); return { allow: false }; });
    const netBefore = D.net.log().length;
    let made = null; let own = null; let beside = null;
    try {
      await idb.deleteSetting('deploy.server');
      made = await opencde.addDeployed({ baseUrl: 'https://dataregium.tier.test', name: 'Vår Dataregium' });
      assert.ok(made && opencde.isOpenCde(made), 'an OpenCDE source');
      assert.equal(made.name, 'Vår Dataregium');
      assert.ok((await connectors.list()).some((c) => c.id === made.id), 'among the sources');
      assert.equal(await opencde.addDeployed({ baseUrl: 'https://dataregium.tier.test/' }), null, 'not added twice');
      await connectors.remove(made.id);
      assert.equal(await opencde.addDeployed({ baseUrl: 'https://dataregium.tier.test' }), null, 'one the user removed stays removed');
      // The user's own source at the same host and path, under another address, is kept as it is.
      own = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: 'https://same.tier.test/dataregium', name: 'Min egen' }, { discover: false })).connector;
      await idb.deleteSetting('deploy.server');
      assert.equal(await opencde.addDeployed({ baseUrl: 'http://same.tier.test/dataregium', name: 'Deras' }), null, 'not added over it');
      assert.equal((await connectors.get(own.id)).name, 'Min egen', 'and the user\'s source is not replaced');
      // A server under another path on the same host is another server, so it becomes a source of its own beside the user's (LD-127).
      await idb.deleteSetting('deploy.server');
      beside = await opencde.addDeployed({ baseUrl: 'https://same.tier.test/annan', name: 'Annan' });
      assert.ok(beside && beside.id !== own.id, 'a source of its own');
      assert.equal((await connectors.get(own.id)).name, 'Min egen', 'and the user\'s source is still there');
      assert.equal(D.net.log().length, netBefore, 'no request');
      assert.deepEqual(asked, [], 'no consent asked');
      return 'ok';
    } finally {
      consent.setAsker(null);
      if (made) await connectors.remove(made.id).catch(() => {});
      if (own) await connectors.remove(own.id).catch(() => {});
      if (beside) await connectors.remove(beside.id).catch(() => {});
      await idb.deleteSetting('deploy.server');
    }
  });

  test('tier: the entry points of each tier come and go with it', async (assert) => {
    await reset();
    const { root, shell } = await startShell();
    const dialogs = D.require('ui/dialogs');
    const kinds = D.require('data/kinds');
    const tools = D.require('ai/model-tools');
    const has = (sel) => !!root.querySelector(sel);
    const ops = (kind) => dialogs.shownGroups(kind).flatMap((g) => g.ops);
    try {
      // Tier 2, the default.
      shell.activate('inhamta');
      await waitFor(() => has('[data-source="file"]'), 3000, 'the source list');
      const newIds = () => D.require('ui/datasets/new-dataset').shownItems().map((i) => i.id);
      assert.ok(has('[data-source="geodata"]') && !has('[data-source="boundaries"]') && newIds().includes('newmodel') && newIds().includes('newlayer'), 'geodata services, a new model and a new map layer in BIM och GIS');
      assert.ok(has('[data-new-form="newmodel"]'), 'and the way to a new model in Inhämta');
      assert.ok(root.querySelector('.dm-tb-assistant').hidden, 'the assistant is Experimentell');
      assert.ok(!shell.builtinCommands().some((c) => c.id === 'assistant'), 'nor in the palette');
      assert.ok(ops('table').includes('geo_height') && ops('model').includes('ifc_python'), 'the heights and the model actions');
      assert.equal(kinds.ownView({ kind: 'model' }), 'model');
      assert.ok(!tools.offered().some((x) => x.name === 'server_query'), 'server_query is Experimentell');
      assert.ok(tier.shows('map.basemap') && tier.shows('view:map') && tier.shows('geo:buffer'));
      // Tier 1: the same entry points are gone, the rest stays.
      await tier.set('documents');
      await waitFor(() => !has('[data-source="geodata"]'), 3000, 'Inhämta redrawn');
      assert.ok(has('[data-source="boundaries"]') && !has('[data-source="owngeodata"]') && !has('[data-source="geoportal"]'), 'the boundaries, which every tier has, have a row of their own where the page Geodata is hidden');
      assert.ok(!newIds().includes('newmodel') && !newIds().includes('newlayer'), 'no new model and no new map layer');
      assert.deepEqual(Array.from(root.querySelectorAll('.dm-left [data-new-form]')).map((e) => e.getAttribute('data-new-form')), newIds(), 'Inhämta shows the way only to the forms of the tier');
      assert.ok(newIds().includes('newdetailplan') && newIds().includes('newtable'), 'a new detailed plan and a new table stay in Dokument');
      assert.ok(has('[data-source="opencde"]') && has('[data-source="database"]'), 'OpenCDE and the databases stay in Dokument');
      const catalogue = D.require('api/connectors');
      const all = await catalogue.list();
      assert.ok(!all.filter((c) => tier.showsConnector(c)).some((c) => c.id === 'naturvardsregistret' || (c.family && c.family.type === 'geodata')), 'the geodata presets are left out');
      assert.ok(all.filter((c) => tier.showsConnector(c)).some((c) => c.id === 'kolada'), 'the statistics stay');
      assert.ok(!ops('table').includes('geo_height') && ops('table').includes('geo_area'), 'the heights go, the table\'s geo calculations stay');
      assert.ok(!dialogs.shownGroups('model').some((g) => g.id === 'model'), 'no model actions');
      assert.equal(kinds.ownView({ kind: 'model' }), null, 'a model shows as a table');
      assert.equal(kinds.ownView({ kind: 'plan' }), 'plan', 'the plan map stays in Dokument');
      assert.equal(kinds.ownTab({ kind: 'model' }), 'stats');
      assert.ok(!tier.shows('map.basemap') && !tier.shows('geo:buffer') && tier.shows('tab:geo') && tier.shows('geo:points'), 'no service maps and no geo tools, but the geo tab counts places per area (DS-10)');
      assert.ok(!tier.shows('chart:model') && !tier.shows('chart:profile') && !tier.shows('chart:map') && tier.shows('chart:graph') && tier.shows('chart:vega'), 'the graph and the chart builder (its Vega maps too) stay; the map view, the 3D model and the height profile go');
      // Tier 3: the assistant and the server's graph queries.
      await tier.set('experimental');
      await waitFor(() => !root.querySelector('.dm-tb-assistant').hidden, 3000, 'the assistant shown');
      assert.ok(shell.builtinCommands().some((c) => c.id === 'assistant'), 'and in the palette');
      assert.ok(tools.offered().some((x) => x.name === 'server_query'), 'server_query offered');
      assert.ok(has('[data-source="geodata"]'), 'tier 2 is there too');
      return 'ok';
    } finally { stop(root); await restore(); }
  }, 30000);

  test('tier: the settings card chooses the tier, marks the default and shows the ceiling', async (assert) => {
    await reset();
    const { root, shell } = await startShell();
    try {
      shell.openSettings(); const set = () => document.querySelector('dialog[open] [data-page="settings"]');
      const card = await waitFor(() => set()?.querySelector('[data-settings="tier"]'), 5000, 'the card Nivå');
      assert.equal(card.getAttribute('data-tier-current'), 'bim-gis');
      const items = Array.from(card.querySelectorAll('[role="radio"]'));
      assert.deepEqual(items.map((b) => b.getAttribute('data-tier')), ['documents', 'bim-gis', 'experimental']);
      assert.equal(card.querySelector('[aria-checked="true"]').getAttribute('data-tier'), 'bim-gis');
      assert.ok(card.querySelector('[data-tier="bim-gis"]').textContent.includes(t('tier.default')), 'the default is marked');
      assert.ok(items.every((b) => b.getAttribute('title')), 'each choice has a tip');
      assert.ok(card.textContent.includes(t('tier.documents.desc')), 'each tier is explained');
      // The row says what holds, and is folded until it is asked for (P-3217).
      const summary = /** @type {HTMLElement} */ (card.querySelector('summary')); assert.ok(summary.textContent.includes(t('tier.title')) && summary.textContent.includes(t('tier.bim-gis')) && !(/** @type {any} */ (card).open), 'one row: ' + summary.textContent); summary.click();
      const documentsButton = /** @type {HTMLElement} */ (card.querySelector('[data-tier="documents"]'));
      documentsButton.focus();
      documentsButton.click();
      await waitFor(() => tier.current() === 1, 3000, 'the tier chosen');
      const again = await waitFor(() => set()?.querySelector('[data-settings="tier"][data-tier-current="documents"]'), 5000, 'the card redrawn');
      await waitFor(() => document.activeElement && document.activeElement.getAttribute('data-tier') === 'documents' && again.contains(document.activeElement), 5000, 'the focus back on the chosen tier');
      assert.ok(!again.querySelector('[data-tier="bim-gis"]').textContent.includes(t('tier.default')), 'a choice is made now');
      // A ceiling: the tiers above it cannot be chosen, and the card says why.
      tier.useConfig({ tier: 'bim-gis' });
      shell.applyTier();
      const capped = await waitFor(() => { const c = set()?.querySelector('[data-settings="tier"]'); return c && c.querySelector('[data-tier-capped="deployment"]') ? c : null; }, 5000, 'the capped card');
      assert.ok(/** @type {HTMLButtonElement} */ (capped.querySelector('[data-tier="experimental"]')).disabled, 'Experimentell cannot be chosen');
      assert.ok(!(/** @type {HTMLButtonElement} */ (capped.querySelector('[data-tier="bim-gis"]')).disabled));
      // With no choice and a ceiling of Dokument, the default is the tier that then holds.
      await tier.set(null);
      tier.useConfig({ tier: 'documents' });
      shell.applyTier();
      const low = await waitFor(() => { const c = set()?.querySelector('[data-settings="tier"][data-tier-current="documents"]'); return c && c.querySelector('[data-tier="documents"]').textContent.includes(t('tier.default')) ? c : null; }, 5000, 'the card under the ceiling');
      assert.ok(low.querySelector('[data-tier="documents"]').textContent.includes(t('tier.default')) && !low.querySelector('[data-tier="bim-gis"]').textContent.includes(t('tier.default')), 'the default marked where it holds');
      return 'ok';
    } finally { await shell.closeSettings(); stop(root); await restore(); }
  }, 30000);

  test('tier: the modes of the tier chosen are there from the start, and the palette goes to a setting', async (assert) => {
    await reset();
    // Every mode is for everyone now (F663): Rita is held back here, as a mode of a higher tier would be.
    const held = tier.FEATURES['mode.rita']; const from = held.tier; held.tier = 3;
    const idb = D.require('platform/storage/idb');
    let started = null;
    try {
      // As after a reload: the choice is stored, and nothing has read it when the shell is built.
      await idb.setSetting('ui.tier', 3);
      assert.equal(tier.current(), 2, 'not read yet');
      started = await startShell('#/hantera');
      const { root, shell } = started;
      assert.ok(root.querySelector('.dm-mode-btn[data-mode="rita"]'), 'Rita is among the modes');
      const cmds = await shell.palette.collect();
      await cmds.find((c) => c.id === 'setting:network').run();
      const card = await waitFor(() => document.querySelector('dialog[open] [data-settings="network"]'), 5000, 'the card Internetåtkomst');
      await waitFor(() => document.activeElement === card, 5000, 'the focus on the card');
      const a = card.getBoundingClientRect(); const b = card.closest('.dm-dialog-body').getBoundingClientRect(); await shell.closeSettings();
      assert.ok(a.top >= b.top - 2 && a.top < b.bottom, 'the card is in view');
      return 'ok';
    } finally { held.tier = from; if (started) stop(started.root); await restore(); }
  }, 30000);

  test('tier: a tier change draws the mode again and keeps the address, and a shell no longer on the page does nothing', async (assert) => {
    await reset();
    let table = null; let started = null;
    try {
      table = await datasets.create({ name: 'Nivå adress', columns: [{ name: 'a', type: 'integer' }], rows: [[1]] });
      const meta = await datasets.get(table.id);
      started = await startShell('#/hantera/' + encodeURIComponent(meta.shortName || meta.id));
      const { root, shell } = started;
      await waitFor(() => shell.store.get().selectedId === table.id, 5000, 'the route opened');
      const address = location.hash;
      assert.ok(address.startsWith('#/hantera/'), 'the address names the dataset: ' + address);
      let drawn = 0;
      const real = shell.activate;
      shell.activate = function (id, options) { drawn++; return real.call(this, id, options); };
      try {
        await tier.set('documents');
        assert.equal(drawn, 1, 'the mode is drawn again');
        assert.equal(location.hash, address, 'and the address keeps its object');
        root.remove();
        await tier.set('bim-gis');
        assert.equal(drawn, 1, 'a shell whose root left the page is not drawn');
        document.body.appendChild(root);
      } finally { shell.activate = real; }
      return 'ok';
    } finally {
      if (started) stop(started.root);
      if (table) await datasets.remove(table.id);
      await restore();
    }
  }, 30000);

  test('tier: a deep link to a hidden function says so and raises the tier, and going down keeps every dataset', async (assert) => {
    await reset();
    const fixtures = D.require('tests/fixtures/ifc');
    const importer = D.require('io/import');
    let model = null; let table = null; let started = null;
    try {
      model = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Nivå modell');
      table = await datasets.create({ name: 'Nivå tabell', columns: [{ name: 'a', type: 'integer' }], rows: [[1], [2]] });
      const meta = await datasets.get(model.id);
      await tier.set('documents');
      started = await startShell('#/kontrollera/' + encodeURIComponent(meta.shortName || meta.id));
      const { root, shell } = started;
      const notice = await waitFor(() => root.querySelector('.dm-center [data-tier-hidden="kind.model"]'), 8000, 'the notice');
      assert.ok(notice.textContent.includes(t('tier.bim-gis')) && notice.textContent.includes(t('tier.documents')), 'it names the tier it needs and the one in effect');
      assert.equal(notice.tagName, 'DM-EMPTY-STATE', 'Kontrollera\'s empty state');
      const hint = root.querySelector('.dm-right [data-pane-hint]');
      assert.ok(hint && hint.textContent === t('kontrollera.tier.right') && (hint.getAttribute('title') || hint.getAttribute('data-tip')) === t('tier.hint'), 'and the inspector says what the tier does, in its tip (B-151)');
      assert.ok(!root.querySelector('.dm-center [data-kontrollera-model]'), 'the model\'s cards are hidden');
      const ids = (await datasets.list()).map((d) => d.id);
      assert.ok(ids.includes(model.id) && ids.includes(table.id), 'both datasets are kept in Dokument');
      // Bearbeta shows the model as a table, with the same notice.
      shell.activate('bearbeta');
      await waitFor(() => root.querySelector('.dm-center [data-tier-hidden="kind.model"]') && root.querySelector('.dm-center dm-table'), 8000, 'the table with the notice');
      // Raising from the notice shows the model's own view again.
      shell.activate('kontrollera');
      const raise = await waitFor(() => root.querySelector('.dm-center [data-tier-raise="bim-gis"]'), 5000, 'the raise button');
      /** @type {HTMLElement} */ (raise.querySelector('button') || raise).click();
      await waitFor(() => tier.current() === 2, 3000, 'raised');
      await waitFor(() => root.querySelector('.dm-center [data-kontrollera-model]'), 8000, 'the model\'s cards');
      assert.ok(!root.querySelector('.dm-center [data-tier-hidden]'), 'the notice is gone');
      // A deployment that caps the tier offers no raise, and says why.
      await tier.set('documents');
      tier.useConfig({ tier: 'documents' });
      shell.applyTier();
      const capped = await waitFor(() => root.querySelector('.dm-center [data-tier-hidden="kind.model"]'), 5000, 'the capped notice');
      assert.ok(capped.querySelector('[data-tier-capped="deployment"]') && !capped.querySelector('[data-tier-raise]'), 'no raise under the ceiling');
      return 'ok';
    } finally {
      if (started) stop(started.root);
      for (const m of [model, table]) if (m) await datasets.remove(m.id);
      await restore();
    }
  }, 60000);

  test('tier: unreadable config values warn in the console, and a write that fails changes nothing', async (assert) => {
    const warned = [];
    const realWarn = console.warn;
    console.warn = (...args) => { warned.push(args.map(String).join(' ')); };
    try { tier.readConfig({ tier: 'dokument', language: 'xx', server: { baseUrl: 'ftp://x' } }); } finally { console.warn = realWarn; }
    assert.equal(warned.length, 3, 'the tier, the language and the server: ' + warned.join(' | '));
    assert.ok(warned[0].includes('dokument') && warned[1].includes('xx'), 'each names what it skipped');
    assert.equal(tier.readConfig({ tier: 'dokument' }).ceiling, null, 'a mistyped tier is no ceiling');
    await reset();
    const idb = D.require('platform/storage/idb');
    const realSet = idb.setSetting;
    idb.setSetting = () => Promise.reject(new Error('the storage is full'));
    let failed = false;
    try { await tier.set('documents'); } catch (_e) { failed = true; } finally { idb.setSetting = realSet; }
    try {
      assert.ok(failed, 'the choice is refused');
      assert.equal(tier.current(), 2, 'and the tier is as before');
      assert.equal(tier.choice(), null);
      return 'ok';
    } finally { await restore(); }
  });

  test('tier: a server\'s capabilities need the OpenCDE consent, and its tier is remembered', async (assert) => {
    const opencde = D.require('api/families/opencde');
    const consent = D.require('platform/consent');
    const idb = D.require('platform/storage/idb');
    const http = D.require('api/http');
    const BASE = 'dataspatium-asset://tests/tier-cde';
    let hits = 0;
    D.net.virtual('tests/tier-cde/', (url) => {
      hits++;
      return Promise.resolve(new URL(url).pathname.endsWith('/.well-known/dataregium') ? { kind: 'text', data: JSON.stringify({ server: { name: 'Nivåservern' }, tier: 'documents', extensions: {} }) } : { kind: 'text', data: '{}', status: 404 });
    });
    const a = { id: 'tier-cde-a', name: 'Nivå A', baseUrl: BASE, family: { type: 'opencde' }, auth: { type: 'none' }, endpoints: [], requestId: false };
    const b = Object.assign({}, a, { id: 'tier-cde-b', name: 'Nivå B' });
    const key = 'dataspatium.consent';
    const override = localStorage.getItem(key);
    const prior = { opencde: await D.require('tests/harness').consentKept('opencde'), api: await D.require('tests/harness').consentKept('api') };
    const remembered = async (id) => { for (let i = 0; i < 50; i++) { const saved = await idb.getSetting('tier.servers', null); if (saved && saved[id] === 1) return true; await wait(20); } return false; };
    const realRequest = http.request;
    try {
      // With OpenCDE denied, even with open APIs allowed, the server is not asked.
      localStorage.removeItem(key);
      await consent.set('opencde', 'denied'); await consent.set('api', 'granted');
      let refused = null;
      try { await opencde.capabilities(a, { force: true }); } catch (err) { refused = err; }
      assert.ok(refused && refused.name === 'ConsentError' && refused.purpose === 'opencde', 'refused by the OpenCDE consent: ' + (refused && refused.message));
      assert.equal(hits, 0, 'no request');
      if (override !== null) localStorage.setItem(key, override);
      // The server answers: its tier caps what needs it, by the source's id and its address, and is kept in IndexedDB.
      await opencde.capabilities(a, { force: true });
      assert.ok(hits > 0, 'asked once allowed');
      assert.equal(tier.serverTier('tier-cde-a'), 1);
      assert.equal(tier.serverTier(BASE), 1);
      assert.ok(await remembered('tier-cde-a'), 'remembered');
      // Another source on the same server is noted from the cache, without another request.
      const asked = hits;
      await opencde.capabilities(b);
      assert.equal(hits, asked, 'from the cache');
      assert.equal(tier.serverTier('tier-cde-b'), 1, 'the second source by its own id');
      // A server that cannot be reached leaves what it announced before.
      http.request = () => Promise.reject(Object.assign(new Error('unreachable'), { kind: 'network' }));
      await opencde.capabilities(a, { force: true });
      http.request = realRequest;
      assert.equal(tier.serverTier('tier-cde-a'), 1, 'kept after a failed request');
      // After a reload, what was remembered caps again.
      const saved = await idb.getSetting('tier.servers', {});
      await idb.setSetting('tier.servers', Object.assign({}, saved, { 'tier-cde-reload': 1 }));
      await tier.load();
      assert.equal(tier.serverTier('tier-cde-reload'), 1, 'read back at start');
      assert.ok(!tier.shows('cde.teams', { server: 'tier-cde-reload' }) && !tier.shows('cde.bcf', { server: 'tier-cde-reload' }) && tier.shows('kind:model', { server: 'tier-cde-reload' }), 'the server caps its own features only');
      // An unknown value caps nothing and is said in the console.
      const warned = [];
      const realWarn = console.warn;
      console.warn = (...args) => { warned.push(args.map(String).join(' ')); };
      try { tier.noteServer({ id: 'tier-cde-odd' }, 'gold'); } finally { console.warn = realWarn; }
      assert.ok(warned.some((w) => w.includes('gold')) && tier.serverTier('tier-cde-odd') === null, 'an unknown tier is no cap');
      return 'ok';
    } finally {
      http.request = realRequest;
      if (override !== null) localStorage.setItem(key, override);
      await consent.set('opencde', prior.opencde); await consent.set('api', prior.api);
      for (const c of [a, b, { id: 'tier-cde-reload' }]) tier.noteServer(c, undefined);
      D.net.unvirtual('tests/tier-cde/');
    }
  });

  test('tier: commands, operations, recipes and fetching again refuse what the tier hides, in words that name it', async (assert) => {
    await reset();
    const commands = D.require('data/commands');
    const recipes = D.require('data/recipes');
    const runner = D.require('api/runner');
    const connectors = D.require('api/connectors');
    let table = null;
    try {
      table = await datasets.create({ name: 'Nivå kommandon', columns: [{ name: 'namn', type: 'text' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }], rows: [[' a ', 18.06, 59.33]] });
      await tier.set('documents');
      const names = commands.list().map((c) => c.name);
      assert.ok(!names.includes('create_map') && !names.includes('add_map_layer') && !names.includes('cde_list_topics') && !names.includes('cde_create_topic'), 'the maps and the BCF topics go: ' + names.join(', '));
      assert.ok(names.includes('create_chart') && names.includes('generate_document') && names.includes('cde_list_files') && names.includes('cde_fetch_file'), 'the charts, documents and the CDE\'s files stay');
      assert.ok(commands.list({ all: true }).some((c) => c.name === 'create_map'), 'every command on request');
      assert.ok(!commands.tools().some((x) => x.name === 'cde_create_topic'), 'and the assistant is not offered them');
      const map = await commands.run('create_map', { dataset: table.id, name: 'Karta', basemap: null }, { trusted: true });
      assert.ok(!map.ok && map.tier === 'bim-gis' && map.error.includes(t('tier.bim-gis')) && map.error.includes(t('tier.documents')), 'refused in words that name the tiers: ' + map.error);
      let approvals = 0;
      const topic = await commands.run('cde_create_topic', { source: 'x', project: 'y', title: 'z', description: null, status: null, priority: null, type: null }, { approve: async () => { approvals++; return true; } });
      assert.ok(!topic.ok && !topic.refused && approvals === 0, 'refused before anyone is asked to approve it');
      const listed = await commands.run('list_operations', { group: null });
      const ops = listed.result.operations.map((o) => o.id);
      assert.ok(!ops.includes('geo_height') && !ops.includes('ifc_python') && !ops.includes('ifc_changeset') && !ops.includes('ifc_party') && ops.includes('trim'), 'list_operations holds what the tier shows');
      const described = await commands.run('describe_operation', { operation: 'geo_height' });
      assert.ok(!described.ok && described.error.includes(t('tier.bim-gis')), described.error);
      let refused = null;
      try { await recipes.apply(table.id, 'geo_height', {}); } catch (err) { refused = err; }
      assert.ok(refused && refused.name === 'TierError' && refused.tierFeature === 'op:geo_height', 'recipes refuse the heights: ' + (refused && refused.message));
      await recipes.apply(table.id, 'trim', { columns: ['namn'] });
      assert.ok(recipes.canUndo(table.id), 'what Dokument holds runs');
      await recipes.undo(table.id);
      // Fetching again: a geodata service is never contacted, a CDE's topics need BCF and its administration's lists stay.
      assert.ok(await connectors.get('naturvardsregistret'), 'the preset is in the catalogue');
      const before = D.net.log().length;
      let refetch = null;
      try { await runner.refetch({ kind: 'api', connectorId: 'naturvardsregistret', endpointId: 'x', params: {} }); } catch (err) { refetch = err; }
      assert.ok(refetch && refetch.name === 'TierError', 'refused: ' + (refetch && refetch.message));
      assert.equal(D.net.log().length, before, 'no request');
      assert.deepEqual(runner.hiddenBy({ kind: 'api', family: 'opencde', connectorId: 'cde-x', opencde: { kind: 'topics', projectId: 'p' } }), { entry: 'cde.bcf', options: { server: 'cde-x' } });
      assert.equal(runner.hiddenBy({ kind: 'api', family: 'opencde', connectorId: 'cde-x', opencde: { kind: 'admin', admin: 'users' } }), null, 'the administration\'s lists stay in Dokument');
      await tier.set('bim-gis');
      assert.ok(commands.list().some((c) => c.name === 'create_map') && commands.list().some((c) => c.name === 'cde_list_topics'), 'BIM och GIS lists them again');
      assert.equal(runner.hiddenBy({ kind: 'api', connectorId: 'naturvardsregistret' }), null);
      assert.ok(runner.hiddenBy({ kind: 'api', family: 'opencde', connectorId: 'cde-x', opencde: { kind: 'admin', admin: 'graph' } }), 'the administration\'s graph query is Experimentell');
      return 'ok';
    } finally {
      if (table) await datasets.remove(table.id);
      await restore();
    }
  }, 30000);

  test('tier: exports, templates, the IFC graph and the groups loaded ahead follow the tier', async (assert) => {
    await reset();
    const exporter = D.require('io/export');
    const documents = D.require('docgen/documents');
    const graphSource = D.require('api/graph-source');
    const importer = D.require('io/import');
    try {
      const ifc = { kind: 'model', model: { format: 'ifc' } };
      const kindFormats = () => exporter.formatsFor(ifc).filter((f) => f.kind).map((f) => f.id);
      assert.ok(kindFormats().includes('model-glb') && kindFormats().includes('model-properties'), 'BIM och GIS exports the model\'s own formats');
      assert.ok((await documents.list()).some((d) => d.id === 'builtin-besiktning'), 'and lists the reports of findings');
      // The IFC graph is Experimentell: a model's way to it is refused in the notice's words.
      let graph = null;
      try { await graphSource.open({}, { source: { cde: { connectorId: 'cde-x', host: 'cde.tier.test' } } }); } catch (err) { graph = err; }
      assert.ok(graph && graph.name === 'TierError' && graph.message.includes(t('tier.experimental')), 'the IFC graph needs Experimentell: ' + (graph && graph.message));
      // The installed app loads every group up to the ceiling ahead, so that raising the tier works offline.
      assert.ok(tier.groupAllowed('assistant') && !tier.groupShown('assistant'), 'the assistant\'s group is loaded ahead in BIM och GIS');
      tier.useConfig({ tier: 'bim-gis' });
      assert.ok(!tier.groupAllowed('assistant') && tier.groupAllowed('ai'), 'but not above the ceiling');
      tier.useConfig(undefined);
      await tier.set('documents');
      assert.deepEqual(kindFormats(), ['model-original'], 'Dokument exports a model\'s original file and its table');
      assert.ok(!(await documents.list()).some((d) => d.findings), 'no reports of findings in Dokument');
      assert.ok(await documents.get('builtin-besiktning'), 'one a flow names is still found');
      assert.ok(!tier.shows('cde.teams') && !tier.shows('geo:buffer') && tier.shows('geo:points'), 'no teams, and of the geo tools only places per area');
      // A BCF file is read by the BCF client only: refused before it is read.
      let bcf = null;
      try { await importer.preview(new File(['PK'], 'arenden.bcfzip'), {}); } catch (err) { bcf = err; }
      assert.ok(bcf && bcf.name === 'TierError' && bcf.tierFeature === 'import:bcf', 'a BCF file needs BIM och GIS: ' + (bcf && bcf.message));
      return 'ok';
    } finally { await restore(); }
  });

  test('tier: below BIM och GIS a GeoTIFF is still read, its raster is a table without a map, and its original still exports', async (assert) => {
    await reset();
    const importer = D.require('io/import');
    const exporter = D.require('io/export');
    const kinds = D.require('data/kinds');
    const dsFiles = D.require('data/dataset-files');
    const shareScan = D.require('data/share-scan');
    const geo = D.require('data/geo');
    // A GeoTIFF in SWEREF 99 TM near Stockholm, as the person would choose it (tests/fixtures/geotiff).
    const file = D.require('tests/fixtures/geotiff').file({ width: 48, height: 32, geo: { res: 1, east: 674000, north: 6580256, epsg: 3006 }, copyright: 'Prov AB' }, 'niva-raster.tif');
    const sameBytes = (a, b) => a.byteLength === b.byteLength && a.every((v, i) => v === b[i]);
    const kindFormats = (ds) => exporter.formatsFor(ds).filter((f) => f.kind).map((f) => f.id);
    let meta = null; let copy = null;
    try {
      await tier.set('documents');
      // Read in Dokument, as an IFC file is: no entry point hides the raster importer, which previews the file and imports it whole.
      assert.ok(tier.shows('import:raster'), 'a GeoTIFF file needs no tier of its own');
      const p = await importer.preview(file);
      assert.ok(p.importer === 'raster' && p.kind === 'raster' && p.dataRows.length === 1, 'the raster importer: ' + p.importer);
      meta = await importer.run(file, { format: 'raster' }, null, 'Nivå raster');
      const ds = await datasets.get(meta.id);
      assert.ok(ds.kind === 'raster' && ds.raster && ds.raster.files.length === 1 && ds.raster.files[0].placed, 'a raster with its facts: ' + ds.kind);
      assert.deepEqual((await dsFiles.list(meta.id)).map((f) => f.kind).sort(), ['original', 'preview', 'thumb'], 'and its files');
      // Its table without a map: no view of its own, Analysera's statistics, and the facts Hantera shows.
      assert.ok(!kinds.shown(ds), 'the kind\'s own views are hidden');
      assert.equal(kinds.ownView(ds), null, 'Bearbeta shows the table of files');
      assert.equal(kinds.ownTab(ds), 'stats', 'Analysera opens in Statistik');
      assert.equal(await D.require('data/facets').startTab(meta.id), 'stats', 'and stays there, though SQL is a tab of Dokument');
      assert.ok(kinds.facts(ds).some((x) => x.label === t('raster.field.crs') && x.value === geo.crsText('EPSG:3006')), 'the facts stay');
      // Exportera: the original file beside the table's formats, not the image on the map.
      const formats = exporter.formatsFor(ds);
      assert.deepEqual(kindFormats(ds), ['raster-original'], 'the original only');
      assert.ok(formats.some((f) => f.id === 'csv' && !f.unavailable), 'beside the table\'s formats');
      const original = await exporter.exportDataset(meta.id, 'raster-original');
      assert.ok(original.filename === 'niva-raster.tif' && sameBytes(new Uint8Array(await original.blob.arrayBuffer()), new Uint8Array(await file.arrayBuffer())), 'the original byte for byte: ' + original.filename);
      // Dela carries it unchanged: a copy is a raster with its facts and files.
      copy = await datasets.importBytes(await shareScan.copy(meta.id, {}), { name: 'Nivå raster kopia' }, { quiet: true });
      const c = await datasets.get(copy.id);
      assert.ok(c.kind === 'raster' && c.raster && c.raster.files[0].kept === 'original', 'the copy is the raster: ' + c.kind);
      assert.deepEqual((await dsFiles.list(copy.id)).map((f) => f.kind).sort(), ['original', 'preview', 'thumb'], 'with its files');
      // BIM och GIS shows its map and the image on it at once.
      await tier.set('bim-gis');
      assert.ok(kinds.shown(ds), 'the kind\'s own views are back');
      assert.equal(kinds.ownView(ds), 'map', 'its own map');
      assert.equal(kinds.ownTab(ds), 'sql', 'and Analysera\'s SQL');
      assert.equal(await D.require('data/facets').startTab(meta.id), 'sql', 'which the mode opens');
      assert.deepEqual(kindFormats(ds), ['raster-original', 'raster-image'], 'the image on the map is offered');
      return 'ok';
    } finally {
      for (const m of [meta, copy]) if (m) await datasets.remove(m.id).catch(() => {});
      await restore();
    }
  }, 60000);

  test('tier: below BIM och GIS Bearbeta shows a raster as its table with the notice and Kontrollera checks it, raising the tier opens its map at once, and going down keeps it', async (assert) => {
    await reset();
    const fx = D.require('tests/fixtures/geotiff');
    let meta = null; let started = null;
    try {
      // A raster placed near Stockholm, made without the importer; the map has no background map, so nothing is fetched.
      meta = await fx.rasterDataset({ name: 'Nivå rasterkarta', files: [{ name: 'niva-karta.tif', bounds: [[59.335, 18.05], [59.325, 18.07]] }], attribution: 'Prov' });
      const short = (await datasets.get(meta.id)).shortName || meta.id;
      await tier.set('documents');
      started = await startShell('#/bearbeta/' + encodeURIComponent(short));
      const { root, shell } = started;
      // Bearbeta: the table of files with the notice, and no map nor a way to one.
      await waitFor(() => root.querySelector('.dm-center [data-tier-hidden="kind.raster"]') && root.querySelector('.dm-center dm-table'), 8000, 'the table with the notice');
      const notice = root.querySelector('.dm-center [data-tier-hidden="kind.raster"]');
      assert.ok(notice.textContent.includes(t('tier.bim-gis')) && notice.textContent.includes(t('tier.documents')), 'it names the tier it needs and the one in effect');
      assert.ok(!root.querySelector('.dm-center .dm-map-view'), 'no map in Dokument');
      const labels = Array.from(root.querySelectorAll('.dm-center .dm-view-head dm-button, .dm-toolrow dm-button')).map((b) => b.getAttribute('label'));
      assert.ok(!labels.includes(t('bearbeta.view.map')) && !root.querySelector('.dm-center [data-view-tabs]'), 'and no button nor tab to it: ' + labels.join(' | '));
      // Kontrollera checks its table of files, a function of Dokument, with no notice.
      shell.activate('kontrollera');
      const summary = await waitFor(() => root.querySelector('.dm-center [data-kontrollera-summary]'), 8000, 'the check of the table');
      assert.equal(summary.getAttribute('data-kontrollera-rows'), '1', 'one file');
      assert.ok(!root.querySelector('.dm-center [data-tier-hidden]'), 'nothing hidden there');
      // Raising from Bearbeta's notice shows the raster's own map, with its picture and its facts, at once.
      shell.activate('bearbeta');
      const raise = await waitFor(() => root.querySelector('.dm-center [data-tier-raise="bim-gis"]'), 8000, 'the raise button');
      /** @type {HTMLElement} */ (raise.querySelector('button') || raise).click();
      await waitFor(() => tier.current() === 2, 3000, 'raised');
      await waitFor(() => root.querySelector('.dm-center .dm-map-view.dm-ol:not([data-map-rasters="0"])'), 8000, 'the raster\'s map');
      await waitFor(() => root.querySelector('.dm-right [data-raster-facts]'), 5000, 'its facts beside the map');
      assert.ok(!root.querySelector('.dm-center [data-tier-hidden]'), 'the notice is gone');
      // Going down again gives the table back, and keeps the raster as it was.
      await tier.set('documents');
      await waitFor(() => root.querySelector('.dm-center [data-tier-hidden="kind.raster"]') && root.querySelector('.dm-center dm-table') && !root.querySelector('.dm-center .dm-map-view'), 8000, 'the table again');
      const kept = await datasets.get(meta.id);
      assert.ok(kept && kept.kind === 'raster' && kept.raster && kept.raster.files[0].name === 'niva-karta.tif', 'the raster is kept with its facts');
      return 'ok';
    } finally {
      if (started) stop(started.root);
      if (meta) await datasets.remove(meta.id).catch(() => {});
      await restore();
    }
  }, 60000);

  test('tier: a saved chart of a hidden type opens as the notice, and nothing draws or publishes it', async (assert) => {
    await reset();
    const charts = D.require('viz/charts');
    const leaflet = D.require('viz/leaflet');
    const render = D.require('viz/render');
    const dashboards = D.require('viz/dashboards');
    let table = null; let chart = null; let started = null;
    try {
      table = await datasets.create({ name: 'Nivå platser', columns: [{ name: 'namn', type: 'text' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }], rows: [['a', 18.06, 59.33]] });
      const record = charts.create('map', table, 'Nivå karta');
      record.map = leaflet.defaultMap(await datasets.columns(table.id), table);
      chart = await charts.save(record);
      await tier.set('documents');
      let drawn = null;
      try { await render.toBlob(chart, 'png'); } catch (err) { drawn = err; }
      assert.ok(drawn && drawn.name === 'TierError', 'the map view is not drawn in Dokument: ' + (drawn && drawn.message));
      const html = await (await dashboards.toHtml({ name: 'Nivå tavla', description: '' }, { resolved: [{ chart }] })).text();
      assert.ok(html.includes('Nivå tavla') && !html.includes('Nivå karta'), 'and left out of published HTML');
      started = await startShell('#/visualisera/' + encodeURIComponent(chart.id));
      const { root } = started;
      const notice = await waitFor(() => root.querySelector('.dm-center [data-tier-hidden="map.view"]'), 8000, 'the notice');
      assert.ok(notice.textContent.includes(t('tier.bim-gis')), 'it names the tier');
      assert.ok(!root.querySelector('.dm-center [data-map-basemap]'), 'the map panel is not built');
      /** @type {HTMLElement} */ (root.querySelector('.dm-center [data-tier-raise="bim-gis"]')).click();
      await waitFor(() => tier.current() === 2 && !root.querySelector('.dm-center [data-tier-hidden]'), 8000, 'the chart opened');
      return 'ok';
    } finally {
      if (started) stop(started.root);
      if (chart) await charts.remove(chart.id).catch(() => {});
      if (table) await datasets.remove(table.id);
      await restore();
    }
  }, 60000);

  test('tier: Inhämta says why it reads no BCF file or QGIS project below BIM och GIS, the geo tab counts places, and the assistant closes', async (assert) => {
    await tier.set('experimental');
    let started = null;
    try {
      started = await startShell();
      const { root, shell } = started;
      await shell.openAssistant();
      assert.ok(D.require('ui/assistant').current(), 'the assistant is open in Experimentell');
      await tier.set('documents');
      assert.equal(D.require('ui/assistant').current(), null, 'and closes in Dokument');
      // The Geo tab offers counting places per area only.
      const geo = D.require('ui/analysis/geo-panel').create(shell.ctx);
      assert.deepEqual(geo.center().body[0].tabs.map((x) => x.id), ['points'], 'Punkter i områden');
      geo.destroy();
      shell.activate('inhamta');
      const drop = (file) => /** @type {HTMLElement} */ (root.querySelector('.dm-center dm-dropzone')).dispatchEvent(new CustomEvent('dm-files', { detail: { files: [file] } }));
      await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 5000, 'the drop zone');
      drop(new File(['<qgis projectname="Nivå"></qgis>'], 'projekt.qgs'));
      const qgis = await waitFor(() => root.querySelector('.dm-center [data-tier-hidden="map.view"]'), 5000, 'the notice for the QGIS project');
      assert.ok(qgis.querySelector('[data-tier-raise="bim-gis"]'), 'with the way to raise the tier');
      drop(new File(['PK'], 'arenden.bcfzip'));
      await waitFor(() => root.querySelector('.dm-center [data-tier-hidden="cde.bcf"]'), 5000, 'the notice for the BCF file');
      /** @type {HTMLElement} */ (root.querySelector('.dm-center [data-tier-raise="bim-gis"]')).click();
      await waitFor(() => tier.current() === 2 && !root.querySelector('.dm-center [data-tier-hidden]'), 5000, 'the notice gone in BIM och GIS');
      return 'ok';
    } finally { if (started) stop(started.root); await restore(); }
  }, 60000);

  test('tier: a plan\'s own map is drawn in Dokument, on the sheet and in a template, and a saved map chart is not', async (assert) => {
    await reset();
    const exporter = D.require('io/export');
    const template = D.require('docgen/template');
    const charts = D.require('viz/charts');
    const leaflet = D.require('viz/leaflet');
    const area = JSON.stringify({ type: 'Polygon', coordinates: [[[15, 60], [15.1, 60], [15.1, 60.1], [15, 60.1], [15, 60]]] });
    const columns = ['objektid', 'objekttyp', 'beteckning', 'formulering', 'farg', 'geometri'].map((name) => ({ name, type: 'text' }));
    let plan = null; let chart = null;
    try {
      plan = await datasets.create({ name: 'Nivå detaljplan', kind: 'plan', columns, rows: [['o1', 'anvandning', 'B', 'Bostäder', 'brun', area], ['o2', 'egenskap', 'e1', 'Största byggnadsarea är 200 m2', null, area]] });
      const record = charts.create('map', plan, 'Nivå plankarta');
      record.map = leaflet.defaultMap(await datasets.columns(plan.id), plan);
      chart = await charts.save(record);
      await tier.set('documents');
      assert.ok(exporter.formatsFor(await datasets.get(plan.id)).some((f) => f.id === 'plan-sheet'), 'Dokument offers the plan map');
      const sheet = (await exporter.exportDataset(plan.id, 'plan-sheet')).blob;
      assert.equal(await sheet.slice(0, 4).text(), '%PDF', 'the plan map as PDF in Dokument');
      const picture = async (body) => (await template.renderTemplate(body, { _filters: [] })).images[0];
      const own = await picture('{{plan "Nivå detaljplan"}}');
      assert.ok(own.png && own.png.byteLength > 1000, 'the word plan draws the plan: ' + (own.error || ''));
      const map = await picture('{{karta "Nivå detaljplan" | bredd: 400}}');
      assert.ok(map.png && map.png.byteLength > 1000, 'and karta: ' + (map.error || ''));
      const saved = await picture('{{diagram "Nivå plankarta"}}');
      assert.ok(saved.error && saved.error.includes(t('tier.bim-gis')), 'a saved map chart belongs to the map view: ' + saved.error);
      return 'ok';
    } finally {
      if (chart) await charts.remove(chart.id).catch(() => {});
      if (plan) await datasets.remove(plan.id);
      await restore();
    }
  }, 30000);

  test('tier: raising the tier from Inhämta\'s notice for a BCF file leaves no refusal on the page', async (assert) => {
    await reset();
    let started = null;
    try {
      await tier.set('documents');
      started = await startShell();
      const { root, shell } = started;
      shell.activate('inhamta');
      const zone = await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 5000, 'the drop zone');
      zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [new File(['PK'], 'arenden.bcfzip')] } }));
      await waitFor(() => root.querySelector('.dm-center [data-tier-hidden="cde.bcf"]'), 5000, 'the notice for the BCF file');
      const error = () => root.querySelector('.dm-center .dm-error');
      assert.ok(!error(), 'the notice in place of an error');
      /** @type {HTMLElement} */ (root.querySelector('.dm-center [data-tier-raise="bim-gis"]')).click();
      await waitFor(() => tier.current() === 2 && !root.querySelector('.dm-center [data-tier-hidden]'), 5000, 'the notice gone in BIM och GIS');
      assert.ok(!error(), 'and the refusal with it: ' + (error() ? error().textContent : ''));
      assert.ok(root.querySelector('.dm-center dm-dropzone'), 'the file can be chosen again');
      return 'ok';
    } finally { if (started) stop(started.root); await restore(); }
  }, 60000);

  test('tier: a server with the Documents API alone gives and takes documents in Dokument without the BCF API, past a BCF file', async (assert) => {
    await reset();
    const opencde = D.require('api/families/opencde');
    const connectors = D.require('api/connectors');
    const cdeSend = D.require('ui/share/cde-send');
    const BASE = 'dataspatium-asset://tests/tier-docs';
    const REDIRECT = 'http://127.0.0.1:8080/oauth-callback.html';
    const paths = [];
    const json = (data) => Promise.resolve({ kind: 'text', data: JSON.stringify(data) });
    const version = (id, title, name) => ({ links: { document_version_download: { url: `${BASE}/documents/1.0/documents/${id}/versions/1/download` } }, version_number: '1', version_index: 1, title, file_description: { name, size_in_bytes: 12 }, document_id: id });
    const files = { d1: 'kod,antal\nA,1\n', d2: 'PK', d3: 'kod,antal\nB,2\n' };
    const session = BASE + '/documents/1.0/upload-sessions/s2';
    // As a Dataregium with the Documents API alone answers: no BCF version in the Foundation API, and no /bcf/ path at all.
    D.net.virtual('tests/tier-docs/', (url) => {
      const path = url.slice(BASE.length).split('?')[0];
      paths.push(path);
      const download = /^\/documents\/1\.0\/documents\/(d\d)\/versions\/1\/download$/.exec(path);
      if (download) return Promise.resolve({ kind: 'text', data: files[download[1]] });
      switch (path) {
        case '/foundation/versions': return json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'documents', version_id: '1.0' }] });
        case '/foundation/1.0/auth': return json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token', oauth2_pkce_required: true });
        case '/foundation/oauth2/token': return json({ access_token: 'tier-docs-token', expires_in: 3600 });
        case '/foundation/1.0/current-user': return json({ id: 'reader', name: 'Läsaren' });
        case '/documents/1.0/select-documents': return json({ select_documents_url: BASE + '/documents/1.0/select-ui/t1', expires_in: 600 });
        case '/documents/1.0/selection-sessions/s1/documents': return json({ documents: [version('d1', 'Nivå dokument A', 'a.csv'), version('d2', 'Nivå ärenden', 'arenden.bcfzip'), version('d3', 'Nivå dokument B', 'b.csv')] });
        case '/documents/1.0/upload-documents': return json({ upload_ui_url: BASE + '/documents/1.0/upload-ui/t2', max_size_in_bytes: 1000000 });
        case '/documents/1.0/upload-sessions/s2/instructions': return json({ documents_to_upload: [{ session_file_id: 'f1', upload_file_parts: [{ url: session + '/part', http_method: 'PUT', content_range_start: 0, content_range_end: 999999 }], upload_completion: { url: session + '/complete' } }] });
        case '/documents/1.0/upload-sessions/s2/part': return Promise.resolve({ kind: 'text', data: '' });
        case '/documents/1.0/upload-sessions/s2/complete': return json({ title: 'Nivå skickad', version_number: '1', version_index: 1, document_id: 'd9' });
        default: return Promise.resolve({ kind: 'text', data: '{"message":"Not Found"}', status: 404 });
      }
    });
    const realRedirect = opencde.redirectUri; const realSelect = opencde.selectDocuments;
    const made = []; const logs = [];
    let connector = null; let ui = null; let panel = null; let table = null;
    try {
      await tier.set('documents');
      connector = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: BASE, clientId: 'tier-docs', clientSecret: '' })).connector;
      assert.ok(!opencde.hasBcf(connector) && opencde.hasDocuments(connector), 'discovery finds the Documents API alone');
      await opencde.login(connector, { popup: (url) => Promise.resolve(`${REDIRECT}?code=c1&state=${new URL(url).searchParams.get('state')}`), redirectUri: REDIRECT });
      // Inhämta: Hämta dokument without a project of the BCF API.
      ui = D.require('ui/api/opencde-view').create({ connector, ctx: {}, log: (m, k) => logs.push([k, m]), onDataset: (m) => made.push(m.id) });
      document.body.appendChild(ui.el);
      ui.start();
      await waitFor(() => ui.state.projects && !ui.state.busy && ui.el.querySelector('[data-opencde-documents]'), 5000, 'the button Hämta dokument');
      assert.deepEqual(ui.state.projects, [], 'no projects to list');
      assert.ok(!ui.el.querySelector('[data-opencde-files]') && !ui.el.querySelector('[data-opencde-bcf]'), 'no files card and no BCF version');
      // The chosen documents come; the BCF file among them is skipped in the tier's words, and the one after it still comes.
      opencde.redirectUri = () => REDIRECT;
      opencde.selectDocuments = (c, options) => realSelect(c, Object.assign({ redirectUri: REDIRECT, popup: () => Promise.resolve(`${REDIRECT}?selected_documents_url=${encodeURIComponent(BASE + '/documents/1.0/selection-sessions/s1/documents')}`) }, options || {}));
      await ui.fetchDocuments();
      assert.equal(made.length, 2, 'two of the three documents are read: ' + JSON.stringify(logs.slice(-3)));
      assert.ok(logs.some(([k, m]) => k === 'warn' && m.startsWith('Nivå ärenden: ') && m.includes(t('tier.bim-gis'))), 'the BCF file is skipped in the tier\'s words');
      assert.ok(logs.some(([, m]) => m === t('opencde.documents.imported', { n: '2' })), 'and the rest are counted');
      // Dela: the file goes up through the Documents API, whose page asks for the project.
      table = await datasets.create({ name: 'Nivå att skicka', columns: [{ name: 'kod', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['A', 1]] });
      const ctx = { store: { get: () => ({ datasets: [] }), set() {} }, shell: { log: (m, k) => logs.push([k, m]) }, services: { exporter: D.require('io/export') }, ui: Object.assign({ h: D.require('ui/base').h, t, button: D.require('ui/basic').button }, D.require('ui/overlays')) };
      panel = cdeSend.create(ctx, { dataset: () => table });
      document.body.appendChild(panel.el);
      // This server alone among the sources, whatever other tests have left.
      const realList = connectors.list;
      connectors.list = async () => [connector];
      try { await panel.start(); } finally { connectors.list = realList; }
      const select = (label) => /** @type {any} */ (Array.from(panel.el.querySelectorAll('dm-select')).find((x) => x.getAttribute('label') === t(label)));
      assert.ok(panel.state.connector.id === connector.id && Array.isArray(panel.state.projects) && !panel.state.projects.length, 'signed in, with no projects to list');
      assert.ok(!select('opencde.project'), 'no project to choose');
      assert.deepEqual(select('cde.send.how').options.map((o) => o.value), ['documents'], 'and no BCF document');
      cdeSend.setPopup(() => Promise.resolve(`${REDIRECT}?upload_documents_url=${encodeURIComponent(session + '/instructions')}`), REDIRECT);
      await panel.send();
      assert.equal(panel.state.done, t('cde.send.done.document', { name: 'Nivå skickad', version: '1' }), 'sent without a project: ' + panel.state.error);
      assert.deepEqual(paths.filter((p) => p.startsWith('/bcf/')), [], 'the BCF API is never asked');
      return 'ok';
    } finally {
      cdeSend.setPopup(null);
      opencde.redirectUri = realRedirect; opencde.selectDocuments = realSelect;
      if (panel) { panel.destroy(); panel.el.remove(); }
      if (ui) { ui.destroy(); ui.el.remove(); }
      await datasets.flushSaves().catch(() => {});
      for (const id of made.concat(table ? [table.id] : [])) await datasets.remove(id).catch(() => {});
      if (connector) { await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id).catch(() => {}); }
      D.net.unvirtual('tests/tier-docs/');
      await restore();
    }
  }, 60000);

  test('tier: a server that answers its capabilities with an error keeps the tier it announced; one without the document caps nothing', async (assert) => {
    const opencde = D.require('api/families/opencde');
    const idb = D.require('platform/storage/idb');
    const BASE = 'dataspatium-asset://tests/tier-caps';
    const status = { dataregium: 200 };
    D.net.virtual('tests/tier-caps/', (url) => {
      const which = url.endsWith('/.well-known/dataregium') ? 'dataregium' : '';
      const code = status[which] || 404;
      return Promise.resolve(code === 200 ? { kind: 'text', data: JSON.stringify({ server: { name: 'Nivåservern' }, tier: 'documents', extensions: {} }) } : { kind: 'text', data: '{"detail":"no"}', status: code });
    });
    const c = { id: 'tier-caps-a', name: 'Nivå C', baseUrl: BASE, family: { type: 'opencde' }, auth: { type: 'none' }, endpoints: [], requestId: false };
    const remembered = async () => { for (let i = 0; i < 50; i++) { const saved = await idb.getSetting('tier.servers', null); if (saved && saved[c.id] === 1) return true; await wait(20); } return false; };
    await reset();
    try {
      await opencde.capabilities(c, { force: true });
      assert.equal(tier.serverTier(c.id), 1, 'the server announces Dokument');
      assert.ok(await remembered(), 'and it is remembered');
      // A rate limit, a server restarting behind its proxy, a refusal: nothing definite about the server's tier.
      for (const dataregium of [429, 503, 502, 403]) {
        status.dataregium = dataregium;
        await opencde.capabilities(c, { force: true });
        assert.equal(tier.serverTier(c.id), 1, `kept after ${dataregium}`);
        await opencde.capabilities(c);
        assert.equal(tier.serverTier(c.id), 1, `and from the cache after ${dataregium}`);
      }
      assert.ok(await remembered(), 'still remembered');
      assert.ok(!tier.shows('cde.bcf', { server: c.id }), 'so BCF stays capped for the server');
      status.dataregium = 404;
      await opencde.capabilities(c, { force: true });
      assert.equal(tier.serverTier(c.id), null, 'a server without the document caps nothing');
      return 'ok';
    } finally {
      tier.noteServer(c, undefined);
      D.net.unvirtual('tests/tier-caps/');
      await restore();
    }
  });

  test('tier: Kontrollera offers the reports of findings from BIM och GIS only', async (assert) => {
    await reset();
    let table = null; let started = null;
    try {
      table = await datasets.create({ name: 'Nivå fynd', columns: [{ name: 'element', type: 'text' }, { name: 'skick', type: 'text' }, { name: 'prioritet', type: 'text' }], rows: [['Vägg', 'brist', 'hog']] });
      await tier.set('documents');
      started = await startShell();
      const { root, shell } = started;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === table.id), 3000, 'the table in the store');
      shell.store.set({ selectedId: table.id });
      shell.activate('kontrollera');
      await waitFor(() => root.querySelector('.dm-center [data-kontrollera-summary]'), 8000, 'the table checked');
      assert.ok(!root.querySelector('.dm-center [data-kontrollera-report]'), 'no card for the reports in Dokument');
      await tier.set('bim-gis');
      await waitFor(() => root.querySelector('.dm-center [data-kontrollera-report]'), 8000, 'the card in BIM och GIS');
      return 'ok';
    } finally {
      if (started) stop(started.root);
      if (table) await datasets.remove(table.id);
      await restore();
    }
  }, 60000);

  test('tier: the AI panel sends a model\'s material to its server only where the server offers BCF', async (assert) => {
    await reset();
    const secrets = D.require('api/secrets');
    const connectors = D.require('api/connectors');
    let model = null; let connector = null; const panels = [];
    try {
      connector = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: 'https://ai.tier.test', name: 'Nivå AI-server' }, { discover: false })).connector;
      secrets.set(connector.id, { token: 'tier-ai-token', expiresAt: String(Date.now() + 3600000) });
      model = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Nivå AI-modell');
      const source = Object.assign({}, (await datasets.get(model.id)).source, { cde: { connectorId: connector.id, host: 'ai.tier.test', projectId: 'p1', projectName: 'Nivåprojektet', documentId: 'd1', versionIndex: 1 } });
      await datasets.updateMeta(model.id, { source });
      const material = async () => {
        const panel = D.require('ui/bearbeta/ai-panel').create({ shell: { log() {} } }, { datasetId: model.id, mode: 'build' });
        panels.push(panel);
        await panel.load();
        return panel.state.material;
      };
      assert.ok(await material(), 'the material may go to a server that announces no tier');
      tier.noteServer(connector, 'documents');
      assert.equal(await material(), null, 'and not to one that announces Dokument, which has no BCF');
      return 'ok';
    } finally {
      for (const panel of panels) panel.destroy();
      if (connector) { tier.noteServer(connector, undefined); secrets.set(connector.id, {}); await connectors.remove(connector.id).catch(() => {}); }
      if (model) await datasets.remove(model.id);
      await restore();
    }
  }, 60000);

  test('tier: in Dokument a Söka hit and a comment on a place open its row, not the hidden map view', async (assert) => {
    await reset();
    const block = D.require('ui/kinds/comment-block');
    const press = (scope, label) => {
      const b = Array.from(scope.querySelectorAll('dm-button')).find((x) => x.getAttribute('label') === label || x.textContent.trim() === label);
      if (!b) throw new Error('no button: ' + label);
      /** @type {HTMLElement} */ (b.querySelector('button')).click();
    };
    let place = null; let started = null;
    try {
      place = await datasets.create({ name: 'Nivå platser i Dokument', columns: [{ name: 'namn', type: 'text' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }], rows: [['Blåsippa', 18.06, 59.33], ['Kabbleka', 17.64, 59.86]] });
      await tier.set('documents');
      // A comment on a place goes back to its row while the map view is hidden, and to the map once it is shown.
      let set = null; let mode = '';
      const ctx = { store: { set: (v) => { set = v; } }, shell: { activate: (m) => { mode = m; } } };
      block.openTarget(ctx, place, block.placeTarget(place, 2, 'Kabbleka'));
      assert.deepEqual(set, { selectedId: place.id, openRow: { datasetId: place.id, rowid: 2 } }, 'the row in Dokument');
      assert.equal(mode, 'bearbeta');
      await tier.set('bim-gis');
      block.openTarget(ctx, place, block.placeTarget(place, 2, 'Kabbleka'));
      assert.deepEqual(set, { selectedId: place.id, openMapRow: { datasetId: place.id, rowid: 2 } }, 'the place on the map in BIM och GIS');
      await tier.set('documents');
      // Söka: the hit's button opens the row in the table, and nothing is left waiting for the map view.
      started = await startShell();
      const { root, shell } = started;
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === place.id), 3000, 'the table in the store');
      shell.store.set({ selectedId: place.id, selectedIds: [] });
      shell.activate('soka');
      const input = /** @type {any} */ (await waitFor(() => root.querySelector('dm-input[data-course="search"]'), 5000, 'the search field'));
      input.value = 'Kabbleka';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      press(root, t('soka.run'));
      const row = await waitFor(() => root.querySelector(`.dm-search-result[data-dataset="${place.id}"] dm-table .dm-tr`), 8000, 'the hit');
      /** @type {HTMLElement} */ (row).click();
      const labels = () => Array.from(root.querySelectorAll('.dm-right dm-button')).map((x) => x.getAttribute('label') || x.textContent.trim());
      await waitFor(() => labels().includes(t('soka.open.row')), 3000, 'the button Visa raden');
      assert.ok(!labels().includes(t('soka.open.map')), 'no button to the map view: ' + labels().join(' | '));
      press(root.querySelector('.dm-right'), t('soka.open.row'));
      await waitFor(() => shell.store.get().mode === 'bearbeta' && !shell.store.get().openRow, 8000, 'the row in Bearbeta');
      assert.ok(!shell.store.get().openMapRow, 'and nothing left for the map view');
      return 'ok';
    } finally {
      if (started) stop(started.root);
      if (place) await datasets.remove(place.id);
      await restore();
    }
  }, 60000);

  test('tier: what a server caps is said with the app\'s own tier and the tier the server announced', async (assert) => {
    await reset();
    const tierUi = D.require('ui/settings/tier');
    const name = (n) => t('tier.' + tier.keyOf(n));
    const docs = { id: 'tier-words-docs' }; const bim = { id: 'tier-words-bim' };
    try {
      tier.noteServer(docs, 'documents');
      tier.noteServer(bim, 'bim-gis');
      // The default BIM och GIS and a server that offers Dokument: the server caps BCF, and the app still shows BIM och GIS.
      const w = tier.why('cde.bcf', { server: docs.id });
      assert.deepEqual([w.current, w.server, w.cap, w.canRaise], [2, 1, 'server', false], 'the app\'s tier and the server\'s');
      const bcf = t('tier.hidden', { feature: t('tier.feature.cde.bcf'), tier: name(2), current: name(2) }) + ' ' + t('tier.capped.server', { tier: name(1) });
      assert.equal(tier.hiddenText('cde.bcf', { server: docs.id }), bcf);
      let refused = null;
      try { tier.guard('cmd:cde_list_topics', { server: docs.id }); } catch (err) { refused = err; }
      assert.ok(refused && refused.message === bcf, 'a command for the server says the same: ' + (refused && refused.message));
      const notice = tierUi.notice({}, 'cde.bcf', { server: docs.id });
      assert.ok(notice.textContent.includes(t('tier.hidden', { feature: t('tier.feature.cde.bcf'), tier: name(2), current: name(2) })), 'the notice names the app\'s tier');
      assert.equal(notice.querySelector('[data-tier-capped="server"]').textContent, t('tier.capped.server', { tier: name(1) }), 'and the server\'s');
      assert.ok(!notice.querySelector('[data-tier-raise]'), 'with no raise');
      // Dokument chosen and a server that offers BIM och GIS: the server caps its IFC graph, and is named with its own tier.
      await tier.set('documents');
      const graph = t('tier.hidden', { feature: t('tier.feature.cde.ifc-graph'), tier: name(3), current: name(1) }) + ' ' + t('tier.capped.server', { tier: name(2) });
      assert.equal(tier.hiddenText('cde.ifc-graph', { server: bim.id }), graph);
      return 'ok';
    } finally {
      tier.noteServer(docs, undefined); tier.noteServer(bim, undefined);
      await restore();
    }
  });

  test('tier: a report of findings is refused below BIM och GIS wherever it is generated from, and made from it', async (assert) => {
    await reset();
    const generate = D.require('docgen/generate');
    let table = null;
    try {
      table = await datasets.create({ name: 'Nivå fynd', columns: [{ name: 'skick', type: 'text' }, { name: 'prioritet', type: 'integer' }], rows: [['dåligt', 1]] });
      const doc = { name: 'Fynd', body: '# Fynd', findings: true };
      await tier.set('documents');
      let refused = null;
      try { await generate.generate(doc, table.id, 'md'); } catch (err) { refused = err; }
      assert.ok(refused && refused.name === 'TierError' && refused.tierFeature === 'kind:model', 'refused in Dokument: ' + (refused && refused.message));
      assert.ok((await generate.generate({ name: 'Vanlig', body: '# Vanlig' }, table.id, 'md')).blob, 'an ordinary template still works');
      await tier.set('bim-gis');
      assert.ok((await generate.generate(doc, table.id, 'md')).blob, 'and the report is made in BIM och GIS');
      return 'ok';
    } finally {
      if (table) await datasets.remove(table.id);
      await restore();
    }
  }, 30000);

  test('tier: the bridge\'s approval of a writing command needs no group of a higher tier', async (assert) => {
    await reset();
    const remote = D.require('api/remote');
    const realSetAsker = remote.setAsker; const realEnsure = D.ensure;
    let asker = null; let started = null;
    remote.setAsker = (fn) => { asker = fn; return realSetAsker(fn); };
    try {
      started = await startShell();
      assert.ok(asker && asker.approve, 'the shell answers for the bridge');
      assert.ok(D.groups.start().includes('src/ui/approve.js'), 'the approval is in the start list');
      // As an installed app offline under a lower ceiling, which never loaded the assistant's group nor the AI's.
      D.ensure = (names, then) => (names.includes('assistant') || names.includes('ai') ? Promise.reject(new Error('the group is not cached')) : realEnsure(names, then));
      const answer = asker.approve({ name: 'apply_operation' }, { operation: 'trim', columns: ['a'] }, { source: 'bridge' });
      const shown = await waitFor(() => document.querySelector('dialog[open] [data-assistant-approve="apply_operation"]'), 5000, 'the approval');
      assert.ok(shown.textContent.includes(t('remote.approve.text', { name: 'apply_operation' })), 'in the bridge\'s words');
      /** @type {HTMLElement} */ (shown.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button button')[0]).click();
      assert.equal(await answer, false, 'and Avbryt says no');
      return 'ok';
    } finally {
      D.ensure = realEnsure; remote.setAsker = realSetAsker;
      if (started) stop(started.root);
      await restore();
    }
  }, 30000);
})();

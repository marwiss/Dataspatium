// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the groups of scripts (src/boot.js GROUPS, PLAN 4 step 2): a group loads once, in order, after the groups it needs,
 * and one that fails is tried again; a mode of a group activates only after its group has run, and a mode asked for meanwhile
 * wins; a deep link waits for the group; the start list leaves the groups out, and the test page loads them all. The test page
 * has every group of the app loaded, so the loading itself is tried with the tests' own groups (tests/fixtures/groups/).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  /** What the fixture scripts note when they run, in order, and the mode they define (it counts its activations). */
  const support = {
    /** @type {string[]} */ log: [],
    /** @param {string} id */
    fakeMode: (id) => ({
      createMode(ctx) {
        const mode = { id, activations: 0, activate(slots) { mode.activations += 1; slots.center.append(ctx.ui.h('p', { 'data-fake-mode': id, text: id })); }, deactivate() {} };
        return mode;
      },
    }),
  };
  D.define('tests/groups/support', () => support);
  const FIX = 'tests/fixtures/groups/';
  /** A group of the tests' own, added once (the page keeps its groups). @param {string} name @param {string[]} files @param {string[]} [needs] */
  function group(name, files, needs) {
    if (!D.groups.list().some((g) => g.name === name)) D.groups.add({ name, needs, scripts: files.map((f) => FIX + f) });
    return name;
  }
  /** The app in a hidden root, at the address `hash`. @param {string} [hash] */
  async function startShell(hash) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search + (hash || ''));
    const shell = await D.require('app').start(root);
    return { root, shell };
  }
  const stop = (root) => { history.replaceState(null, '', location.pathname + location.search); root.remove(); };

  test('groups: a group loads once, in order, after the groups it needs, and ensure runs at once when it is loaded', async (assert) => {
    const a = group('tests-a', ['a1.js', 'a2.js']);
    const b = group('tests-b', ['b.js'], ['tests-a']);
    const ran = () => support.log.filter((x) => /^(a1|a2|b)$/.test(x));
    assert.ok(!D.groups.loaded(a) && !D.groups.loaded(b) && !D.has('tests/groups/a1'), 'not loaded before');
    const first = D.loadGroup(b);
    assert.ok(D.loadGroup(b) === first, 'the same promise while it loads');
    const both = D.ensure([a, b]);
    assert.ok(!D.groups.loaded(b), 'still on its way');
    await Promise.all([first, both]);
    assert.deepEqual(ran(), ['a1', 'a2', 'b'], 'the group it needs first, each script in its order');
    assert.ok(D.groups.loaded(a) && D.groups.loaded(b), 'both loaded');
    assert.equal(D.require('tests/groups/b').after, 'a2', 'the modules resolve across the groups');
    await D.loadGroup(b);
    await D.ensure(a);
    assert.deepEqual(ran(), ['a1', 'a2', 'b'], 'nothing runs twice');
    assert.equal(document.querySelectorAll('script[src$="' + FIX + 'a1.js"]').length, 1, 'one script element per file');
    let now = false;
    const value = D.ensure([b], () => { now = true; return 7; });
    assert.ok(now, 'then runs in the same task for a loaded group');
    assert.equal(await value, 7, 'and its result comes back');
    await assert.throws(() => D.loadGroup('tests-no-such-group'), /Unknown group/);
    return 'ok';
  });

  test('groups: whenLoaded runs once the group has loaded, before what awaits it, and at once for a group loaded already', async (assert) => {
    const c = group('tests-c', ['c.js']);
    const order = [];
    D.groups.whenLoaded(c, () => order.push('hook:' + D.has('tests/groups/c')));
    assert.deepEqual(order, [], 'not before the group');
    await D.ensure([c], () => order.push('then'));
    assert.deepEqual(order, ['hook:true', 'then'], 'the hook first, with the group\'s modules there');
    D.groups.whenLoaded(c, () => order.push('again'));
    assert.deepEqual(order, ['hook:true', 'then', 'again'], 'at once, in the same task, once loaded');
    assert.ok(D.groups.has(c) && D.groups.has('help') && !D.groups.has('tests-no-such-group'), 'has: the groups of this page');
    return 'ok';
  });

  test('groups: prefetch loads groups one at a time on idle time, skips those loaded and stops when cancelled', async (assert) => {
    const d = group('tests-d', ['d.js']);
    const e = group('tests-e', ['no-such-ahead.js']);
    const ahead = D.groups.prefetch([group('tests-a', ['a1.js', 'a2.js']), e, d, 'tests-no-such-group']);
    assert.ok(!D.groups.loaded(d), 'nothing in the same task');
    await ahead.done;
    assert.ok(D.groups.loaded(d) && !D.groups.loaded(e), 'the group loaded; the one that failed is left, and the unknown one skipped');
    assert.deepEqual(support.log.filter((x) => x === 'd'), ['d'], 'once');
    const stopped = D.groups.prefetch([group('tests-f', ['no-such-later.js'])]);
    stopped.cancel();
    await stopped.done;
    assert.ok(!D.groups.loaded('tests-f') && !document.querySelector('script[src$="no-such-later.js"]'), 'cancelled before it began');
    return 'ok';
  });

  test('groups: ?inflight= sets the scripts on their way at once, a whole number from 1 to 32, else sixteen (F80 a)', (assert) => {
    const of = D.boot.inFlightOf;
    assert.equal(of('?inflight=8'), 8);
    for (const search of ['', '?inflight=0', '?inflight=x']) assert.equal(of(search), 16, 'sixteen for ' + JSON.stringify(search));
    for (const [search, n] of [['?inflight=1', 1], ['?inflight=32', 32], ['?inflight=33', 16], ['?inflight=2.5', 16], ['?inflight=-4', 16], ['?lang=sv&inflight=12&profil=start', 12]]) assert.equal(of(search), n, search);
    assert.equal(D.boot.inFlight, of(location.search), 'the loader of this page uses it');
    return D.boot.inFlight + ' at a time';
  });

  test('groups: a group whose file does not load fails with its path and is tried again on the next call', async (assert) => {
    const name = group('tests-missing', ['no-such-file.js']);
    /** @type {any} */ let err = null;
    try { await D.loadGroup(name); } catch (e) { err = e; }
    assert.ok(err && err.path === FIX + 'no-such-file.js', 'the path of the file: ' + (err && err.message));
    assert.ok(!D.groups.loaded(name), 'not loaded');
    assert.equal(document.querySelectorAll('script[src$="no-such-file.js"]').length, 0, 'the failed element is gone');
    err = null;
    try { await D.ensure([name]); } catch (e) { err = e; }
    assert.ok(err && err.path === FIX + 'no-such-file.js', 'tried again, and fails again');
    return 'ok';
  });

  test('groups: a mode of a group activates only after its group has run, and the mode asked for meanwhile wins', async (assert) => {
    const { root, shell } = await startShell();
    try {
      shell.registerLazyMode('tests-lazy', group('tests-lazy', ['mode-lazy.js']), 'tests/groups/mode-lazy');
      assert.ok(!shell.modes.has('tests-lazy'), 'not created before its group');
      const shown = shell.activate('tests-lazy');
      assert.ok(root.querySelector('.dm-center [data-mode-loading="tests-lazy"]'), 'the workspace says that the mode loads');
      assert.ok(!shell.modes.has('tests-lazy') && shell.store.get().mode !== 'tests-lazy', 'not active while its group loads');
      await shown;
      const mode = shell.modes.get('tests-lazy');
      assert.ok(mode && mode.activations === 1, 'created and activated once, after its group');
      assert.equal(shell.store.get().mode, 'tests-lazy');
      assert.equal(location.hash, '#/tests-lazy');
      assert.ok(root.querySelector('.dm-center [data-fake-mode="tests-lazy"]') && !root.querySelector('[data-mode-loading]'), 'drawn in place of the loading state');
      // Loaded once, the mode opens in the same task, like the modes of the start.
      shell.activate('hantera');
      shell.activate('tests-lazy');
      assert.equal(mode.activations, 2, 'at once the second time');
      // Asked for and left before its group has run: the mode asked for last stays.
      shell.registerLazyMode('tests-late', group('tests-late', ['mode-late.js']), 'tests/groups/mode-late');
      const late = shell.activate('tests-late');
      shell.activate('hantera');
      await late;
      assert.equal(shell.store.get().mode, 'hantera', 'Hantera, asked for last');
      const lateMode = shell.modes.get('tests-late');
      assert.ok(lateMode && lateMode.activations === 0, 'the late mode is created but not opened');
      assert.ok(!root.querySelector('[data-mode-loading]'), 'no loading state left');
      return 'ok';
    } finally { stop(root); }
  });

  test('groups: a deep link to a mode of a group opens it with its object, and openRoute waits for the group', async (assert) => {
    /** @type {any} */ let meta = null;
    /** @type {HTMLElement|null} */ let root = null;
    try {
      meta = await datasets.create({ name: 'Grupper länk', columns: [{ name: 'a', type: 'integer' }], rows: [[1]] });
      const link = '#/kontrollera/' + encodeURIComponent(meta.shortName);
      const started = await startShell(link);
      root = started.root;
      const shell = started.shell;
      await waitFor(() => shell.store.get().selectedId === meta.id, 5000, 'the dataset of the link');
      assert.equal(shell.store.get().mode, 'kontrollera', 'the mode of the link');
      assert.equal(location.hash, link, 'the link stays in the address');
      // A mode whose group has not run: the route loads the group and creates the mode before it chooses the object.
      shell.registerLazyMode('tests-route', group('tests-route', ['mode-route.js']), 'tests/groups/mode-route');
      shell.store.set({ selectedId: null });
      assert.ok(!shell.modes.has('tests-route'), 'not created yet');
      await shell.openRoute({ mode: 'tests-route', object: meta.shortName });
      assert.ok(D.groups.loaded('tests-route') && shell.modes.has('tests-route'), 'the group loaded and the mode created');
      assert.equal(shell.store.get().selectedId, meta.id, 'the object chosen');
      assert.equal(location.hash, '#/tests-route/' + encodeURIComponent(meta.shortName), 'the address of the route');
      return 'ok';
    } finally {
      if (meta) await datasets.remove(meta.id);
      if (root) stop(root);
    }
  });

  test('groups: the start list leaves the groups out, the seven modes are groups of their own, and the test page loads every group', (assert) => {
    const start = D.groups.start();
    const groups = D.groups.list().filter((g) => !g.name.startsWith('tests-'));
    const lazy = groups.flatMap((g) => g.scripts);
    assert.ok(groups.length >= 7 && lazy.length > 0, 'the app has groups');
    for (const p of lazy) assert.ok(!start.includes(p), p + ' is not loaded at start');
    assert.equal(new Set(lazy).size, lazy.length, 'each file in one group');
    for (const p of ['src/platform/registry.js', 'src/ui/i18n/i18n.js', 'src/ui/shell/shell.js', 'src/ui/modes/inhamta.js', 'src/ui/modes/hantera.js', 'src/app.js']) assert.ok(start.includes(p), p + ' at start');
    const lazyModes = D.require('app').LAZY_MODES;
    for (const id of lazyModes) {
      const g = groups.find((x) => x.name === (D.require('app').MODE_GROUP[id] || id)); // Analysera's own holds the model's tools (A7)
      assert.ok(g && g.scripts.includes('src/ui/modes/' + id + '.js'), id + ' has a group of its own');
    }
    assert.deepEqual(['inhamta', 'hantera', 'rita'].concat(lazyModes).sort(), D.require('ui/shell').MODES.slice().sort(), 'every mode in the start or a group, Rita in Bearbeta\'s');
    groups.forEach((g, i) => { for (const n of g.needs) assert.ok(groups.slice(0, i).some((x) => x.name === n), g.name + ' needs ' + n + ', an earlier group'); });
    assert.ok(D.groups.everything, 'the test page loads every group at start');
    for (const g of groups) assert.ok(D.groups.loaded(g.name), g.name + ' is loaded');
    for (const name of ['ui/modes/analysera', 'ui/bearbeta/ai-panel', 'ui/assistant', 'ui/api/api-view', 'mobile/app']) assert.ok(D.has(name), name + ' is there');
    return start.length + ' scripts at start, ' + lazy.length + ' in ' + groups.length + ' groups';
  });

  test('groups: Visualisera, Analysera and Kontrollera come without Bearbeta (P-3171)', (assert) => {
    const list = D.groups.list(); const all = (name, seen = new Set()) => { if (!seen.has(name)) { seen.add(name); for (const n of list.find((g) => g.name === name).needs) all(n, seen); } return seen; };
    for (const mode of ['visualisera', 'analysera', 'kontrollera']) assert.ok(!all(mode).has('bearbeta'), mode + ' brings ' + Array.from(all(mode)).join(', '));
    const opens = all(D.require('app').MODE_GROUP.analysera); for (const name of ['draw', 'comparing', 'docgen', 'model-new', 'analysera']) assert.ok(!opens.has(name), 'Analysera opens without ' + name + ' (A7)');
    return ['visualisera', 'analysera-mode', 'analysera', 'kontrollera', 'bearbeta'].map((mode) => mode + ' ' + Array.from(all(mode)).flatMap((n) => list.find((g) => g.name === n).scripts).length + ' files').join(', ');
  });

  test('groups: the families of the sources are the group families, and the start list has none of them (PLAN 4 step 5)', (assert) => {
    const start = D.groups.start();
    const families = D.groups.list().find((g) => g.name === 'families');
    assert.deepEqual(families && families.needs, ['import', 'issues', 'recipes', 'api'], 'the group families needs the importers (its parsers read JSON and CSV), the issues, the recipes it replays and the sign-in');
    for (const p of start) assert.ok(!p.startsWith('src/api/families/'), p + ': no family at start');
    for (const p of ['src/api/runner.js', 'src/api/parsers.js', 'src/api/pagination.js']) {
      assert.ok(!start.includes(p), p + ' is not loaded at start');
      assert.ok(families.scripts.includes(p), p + ' is in the group families');
    }
    const cde = D.groups.list().find((g) => g.name === 'cde');
    assert.deepEqual(cde && cde.needs, ['families'], 'the OpenCDE family is a group after them (P-440)');
    for (const p of ['src/api/families/opencde.js', 'src/io/importers/bcf.js', 'src/data/model-server.js', 'src/ui/bearbeta/model-issues.js']) assert.ok(cde.scripts.includes(p) && !start.includes(p), p + ' is in the group cde');
    assert.ok(start.includes('src/api/connectors.js'), 'api/connectors stays at start');
    for (const p of ['src/api/http.js', 'src/api/auth.js', 'src/api/graph-source.js']) assert.ok(!start.includes(p) && (D.groups.list().find((g) => g.name === 'api') || { scripts: [] }).scripts.includes(p), p + ' in the group api');
    const needs = (name) => (D.groups.list().find((g) => g.name === name) || { needs: [] }).needs;
    assert.ok(needs('ai-tools').includes('cde') && needs('sources').includes('cde'), 'the tools of the AI and the views of the sources need it');
    return families.scripts.length + ' scripts in families, ' + cde.scripts.length + ' in cde';
  });

  test('groups: what the start used to load before the person used it is in groups now (F138 a), and the modes that need it load it', (assert) => {
    const start = D.groups.start();
    const group = (name) => D.groups.list().find((g) => g.name === name) || { needs: [], scripts: [] };
    const closure = (name, seen = new Set()) => { if (seen.has(name)) return seen; seen.add(name); for (const n of group(name).needs) closure(n, seen); return seen; };
    const moved = { help: ['src/ui/help/help-panel.js', 'src/platform/updates.js'], issues: ['src/data/bcf-xml.js', 'src/data/issues.js', 'src/data/ifc-validation.js'],
      cards: ['src/ui/kinds/insight-cards.js', 'src/ui/kinds/dataset-picture.js', 'src/data/provenance.js'], 'model-new': ['src/ai/write-tools.js', 'src/data/ifc-start.js', 'src/data/ifc-new.js'], ocr: ['src/data/ocr.js', 'src/engines/ocr/ocr-engine.js'],
      draw: ['src/viz/render.js', 'src/viz/model-draw.js', 'src/viz/vega-builder.js', 'src/viz/dashboards.js', 'src/analysis/clash.js'], docgen: ['src/docgen/generate.js'], notebooks: ['src/analysis/notebooks.js'],
      flows: ['src/data/flows.js', 'src/data/commands.js', 'src/ui/flows/flows-view.js'], export: ['src/io/export-kinds.js', 'src/docgen/quality.js'],
      model: ['src/data/model.js', 'src/data/ifc-step-client.js', 'src/data/dxf-client.js'], step: ['src/data/ifc-step.js', 'src/data/ifc-shape.js', 'src/data/ifc-surfaces.js'], dxf: ['src/data/dxf.js', 'src/data/dxf-more.js', 'src/data/dxf-file.js'], merge: ['src/data/ifc-merge.js'], recipes: ['src/data/recipes.js', 'src/data/operations.js', 'src/data/rules.js'],
      field: ['src/data/field-collect.js', 'src/ui/field/mobile-source.js'], maps: ['src/viz/leaflet.js', 'src/data/facets.js', 'src/data/protected-columns.js'], graph: ['src/data/graph.js'], share: ['src/data/share-scan.js', 'src/ui/share/review.js'], library: ['src/data/library.js'] };
    for (const [name, files] of Object.entries(moved)) for (const p of files) assert.ok(group(name).scripts.includes(p) && !start.includes(p), p + ' in the group ' + name + ', not at start');
    for (const name of ['cards', 'model-new', 'ocr', 'issues', 'draw', 'docgen', 'recipes', 'model', 'field']) assert.ok(closure('bearbeta').has(name), 'Bearbeta loads ' + name);
    for (const name of ['cards', 'import', 'recipes', 'draw', 'bearbeta', 'kontrollera', 'dela']) for (const w of ['step', 'dxf', 'merge', 'cde']) assert.ok(!closure(name).has(w), name + ' opens without the group ' + w + ' (P-440)');
    assert.ok(['src/api/remote.js', 'src/data/datasets.js', 'src/io/export.js'].every((p) => start.includes(p)), 'Styrning utifrån, the datasets and the export stay at start');
    for (const n of ['bearbeta', 'visualisera', 'engines', 'documents', 'chart-file', 'draw', 'docgen']) assert.ok(!closure('exportera').has(n), 'Exportera opens without the group ' + n + ' (P-3158)');
    assert.ok(closure('recipes').has('maps'), 'the recipes load the guard of protected columns with them');
    assert.ok(closure('flows').has('draw') && closure('flows').has('docgen') && closure('assistant').has('flows'), 'the flows draw and write documents; the assistant runs commands');
    assert.ok(closure('families').has('issues') && closure('dela').has('issues'), 'the CDE\'s families and Dela load the issues');
    return start.length + ' scripts at start';
  });

  test('groups: the model view finds the modelling tools\' module in its own group, before the group ai has loaded', (assert) => {
    const group = (name) => D.groups.list().find((g) => g.name === name) || { needs: [], scripts: [] };
    const closure = (name, seen = new Set()) => { if (seen.has(name)) return seen; seen.add(name); for (const n of group(name).needs) closure(n, seen); return seen; };
    const owner = (p) => (D.groups.list().find((g) => g.scripts.includes(p)) || { name: '' }).name;
    const view = owner('src/ui/bearbeta/model-view.js');
    // The model view reads the tools' storey keys (Vy) and their commands (Ctrl+K) as it draws; a model opened before the group ai
    // loaded ahead drew nothing ("Unknown module: ui/bearbeta/model-tools").
    for (const p of ['src/ui/bearbeta/model-tools.js', 'src/data/terrain-source.js']) assert.ok(closure(view).has(owner(p)), p + ' loads with ' + view + ' (in ' + owner(p) + ')');
    return view;
  });

  test('groups: the importers are the groups plan and import, and io/import stays at start with the same functions (PLAN 4 step 6)', (assert) => {
    const start = D.groups.start();
    const group = (name) => D.groups.list().find((g) => g.name === name) || { needs: [], scripts: [] };
    for (const p of start) assert.ok(!p.startsWith('src/io/importers/'), p + ': no importer at start');
    for (const p of ['src/io/sniff.js', 'src/io/datapackage.js', 'src/io/file-sense.js', 'src/io/import-pipeline.js', 'src/api/jsonstat.js', 'src/api/sdmx.js', 'src/data/plan-delivery.js', 'src/data/plan-new.js']) assert.ok(!start.includes(p), p + ' is not loaded at start');
    assert.ok(group('import').scripts.includes('src/io/import-pipeline.js') && group('import').scripts.includes('src/io/importers/csv.js'), 'the pipeline and the importers in import');
    assert.ok(group('plan').scripts.includes('src/data/plan-delivery.js') && group('plan').scripts.includes('src/io/importers/sqlite.js'), 'a plan delivery with the GeoPackage reader in plan');
    assert.deepEqual(group('plan').needs, ['maps'], 'plan needs the maps (its map)');
    assert.deepEqual(group('import').needs, ['plan', 'model', 'maps', 'graph'], 'import needs plan, the model readers, the maps and the graphs');
    assert.ok(group('bearbeta').needs.includes('plan') && group('raster').needs.includes('import'), 'Bearbeta needs plan, the rasters the image importer');
    // io/import stays at start; data/plan with its links is the group plan, and its edits are the group recipes (F138 a).
    assert.ok(start.includes('src/io/import.js'), 'io/import stays at start');
    for (const [p, name] of [['src/data/plan.js', 'plan'], ['src/data/plan-links.js', 'plan'], ['src/data/plan-edit.js', 'recipes'], ['src/data/plan-new.js', 'recipes']]) assert.ok(group(name).scripts.includes(p) && !start.includes(p), p + ' in the group ' + name);
    const importer = D.require('io/import');
    for (const name of ['ready', 'loadAhead', 'recognise', 'preview', 'parse', 'run', 'runText', 'runFiles', 'runPreset', 'previewText', 'sortFiles', 'runSorted', 'importerFor', 'collectionFor', 'recognisedAs', 'baseName', 'folderOf', 'materialize']) assert.equal(typeof importer[name], 'function', 'io/import.' + name);
    assert.equal(importer.baseName('min_fil-2024.csv'), 'min fil 2024', 'baseName at once');
    assert.equal(importer.folderOf([{ webkitRelativePath: 'mapp/a.csv' }]), 'mapp', 'folderOf at once');
    return group('plan').scripts.length + ' scripts in plan, ' + group('import').scripts.length + ' in import';
  });
})();

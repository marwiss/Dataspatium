// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the tool row through every change of view (P-2028, P-2029, P-2030, P-2035, P-2065), looked at in every turn and frame (fixtures/row-watch):
 * the row before, none, or the whole row that comes, for charts in Visualisera, a DXF drawing, a plan in 3D, pictures, an IDS file, an
 * IFC5 model, a model with STEP-kod or Graf open, and after a drawing that failed; the tools of a view that is closed answer nothing;
 * and the graph in WebGL never shows a rectangle. Own test data; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const { watcher } = D.require('tests/row-watch');
  const text = (/** @type {string} */ name) => ({ name, type: 'text' });
  const square = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ d) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });

  /** What each kind of dataset is made of. @type {Record<string, (name: string) => Promise<any>>} */
  const MAKE = {
    table: (name) => datasets.create({ name, columns: [text('namn'), { name: 'antal', type: 'integer' }], rows: [['a', 1], ['b', 2]] }),
    map: (name) => datasets.create({ name, columns: [text('namn'), text('geometry')], rows: [['Ruta', square(17, 59, 0.5)]] }),
    model: (name) => D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, name),
    dxf: (name) => D.require('io/import').run(D.require('tests/fixtures/ifc').dxfFile(), { format: 'model' }, null, name),
    graph: (name) => D.require('data/graph').createGraphDataset({ name, graph: { directed: true, nodes: ['a', 'b'].map((id) => ({ id, label: 'X', name: id })), edges: [{ id: 'e', source: 'a', target: 'b', type: 'R' }] }, source: { kind: 'test' } }),
    plan: (name) => {
      const plan = D.require('data/plan');
      const rows = [{ objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP 1', formulering: 'Kvarnen', geometri: square(15.2, 59.28, 0.004) }, { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', geometri: square(15.201, 59.281, 0.002) }];
      return D.require('data/dataset-files').createDataset({ name, kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows(rows, plan.DP_COLUMNS), meta: { plan: { slag: 'detaljplan', beteckning: 'DP 1', namn: name, crs: 'EPSG:3006' } } });
    },
    layers: (name) => D.require('data/dataset-files').createDataset({ name, kind: 'layers', columns: ['lager', 'fil', 'objektid', 'geometrityp', 'geometri', 'egenskaper'].map(text).concat([{ name: 'ordning', type: 'integer' }]), rows: [['byggnader', 'karta.gpkg', '1', 'Polygon', square(15.2, 59.27, 0.002), '{}', 0]],
      meta: { layers: { filer: ['karta.gpkg'], lager: [{ namn: 'byggnader', titel: 'Byggnader', fil: 'karta.gpkg', geometrityp: '', antal: 1, crs: 'EPSG:3006' }], tomma: [] } } }),
    images: (name) => datasets.create({ name, kind: 'images', columns: ['fil', 'typ', 'storlek', 'bredd', 'hojd', 'datum', 'kamera', 'lat', 'lon', 'altitud', 'beskrivning'].map((x) => ({ name: x, type: ['storlek', 'bredd', 'hojd', 'lat', 'lon', 'altitud'].includes(x) ? 'number' : 'text' })),
      rows: [['tak.jpg', 'image/jpeg', 30, 4, 3, '', '', 63.8, 20.2, null, '']] }),
    ids: (name) => datasets.create({ name, kind: 'ids', columns: ['nr', 'namn', 'kardinalitet', 'tillampning', 'krav'].map((x) => ({ name: x, type: x === 'nr' ? 'integer' : 'text' })), rows: [[1, 'Krav 1', 'required', 'IFCWALL', 'Name']] }),
    ifcx: async (name) => {
      const doc = { header: { id: 'hus', ifcxVersion: 'ifcx_alpha', dataVersion: '1', author: 'Arkitekten', timestamp: '2026-12-20T08:00:00Z' }, imports: [], schemas: {}, data: [
        { path: 'projekt', children: { Vagg: 'vagg' }, attributes: { 'bsi::ifc::class': { code: 'IfcProject' }, 'bsi::ifc::prop::Name': 'Huset' } }, { path: 'vagg', attributes: { 'bsi::ifc::class': { code: 'IfcWall' }, 'bsi::ifc::prop::Name': 'Vägg' } }] };
      const layered = await D.ensure(['import'], () => D.require('io/importers/ifcx-layers'));
      return D.require('io/import').run(layered.join([new File([JSON.stringify(doc)], 'hus.ifcx')]), { format: 'ifcx' }, null, name);
    },
  };

  /**
   * The app in Bearbeta with one dataset of each kind asked for, removed afterwards.
   * @param {any} assert @param {string[]} kinds a kind, or a kind and a number (model2) for another of it @param {(app: any) => Promise<any>} fn
   */
  async function withRow(assert, kinds, fn) {
    const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`;
    document.body.appendChild(root);
    const made = /** @type {string[]} */ ([]);
    try {
      history.replaceState(null, '', location.pathname + location.search + '#/bearbeta');
      const shell = await D.require('app').start(root); await D.ensure(['bearbeta']);
      const { waitFor } = D.require('tests/pointer').hands(root, assert); /** @type {Record<string, any>} */ const ds = {};
      for (const key of kinds) { ds[key] = await MAKE[key.replace(/\d+$/, '')]('Raden ' + key); made.push(ds[key].id); }
      for (const id of made) await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'the dataset listed');
      const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); const watched = watcher(root); const wrong = /** @type {string[]} */ ([]); let looks = 0;
      const titled = (/** @type {string} */ name) => { const el = q('.dm-center .dm-view-title .dm-truncate'); return el && el.textContent === name && q('.dm-toolrow:not([data-held]) dm-view-bar'); };
      const page = (/** @type {string} */ key) => waitFor(() => titled('Raden ' + key) && !q('.dm-toolrow [waiting]'), 60000, 'the page of ' + key);
      /** The one before, then none, then the one that comes: each at most once and in that order. @param {string} what @param {() => Promise<any>} go */
      const step = async (what, go) => {
        const got = await watched([], go); looks += got.seen.length; const order = [got.before, '', got.now]; let at = 0;
        const ok = !!got.now && got.seen.every((/** @type {string} */ x) => { while (at < 3 && order[at] !== x) at++; return at < 3; });
        if (!ok) { wrong.push(`${what}: ${got.seen.join('  =>  ')}`); console.log('DATASPATIUM-LOG: half a row, ' + wrong[wrong.length - 1]); }
        return got;
      };
      const open = (/** @type {string} */ key) => shell.store.set({ selectedId: ds[key].id });
      const tab = (/** @type {string} */ id) => q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id } }));
      await fn({ root, shell, waitFor, ds, q, page, step, open, tab, titled });
      assert.deepEqual(wrong, [], 'never half a row: ' + wrong.join('\n'));
      return looks + ' looks of the row';
    } finally {
      for (const id of made) await datasets.remove(id).catch(() => {});
      root.remove();
      history.replaceState(null, '', location.pathname + location.search);
    }
  }

  test('tool row: a DXF drawing, pictures, an IDS file, an IFC5 model and a plan in 3D take the row whole (P-2030)', async (assert) => withRow(assert, ['table', 'model', 'dxf', 'images', 'ids', 'ifcx', 'plan'], async ({ page, step, open, tab, waitFor, q }) => {
    open('table'); await page('table');
    for (const key of ['dxf', 'model', 'dxf', 'images', 'ids', 'ifcx', 'model', 'ifcx', 'dxf', 'ids', 'images', 'plan']) await step(key, async () => { open(key); await page(key); });
    await step('the plan in 3D', async () => { tab('plan:3d'); await waitFor(() => q('.dm-toolrow [data-view-tool="rotate"]') && q('.dm-center canvas'), 60000, 'the plan in 3D'); await page('plan'); });
    await step('from the plan in 3D', async () => { open('table'); await page('table'); });
    await step('back to the plan', async () => { open('plan'); await page('plan'); });
  }), 240000);

  test('tool row: another model with STEP-kod or Graf open, and another kind from there (P-2030)', async (assert) => withRow(assert, ['table', 'model', 'model2'], async ({ page, step, open, tab }) => {
    open('model'); await page('model');
    for (const part of ['model:step', 'model:graph', 'model:3d']) {
      await step(part, async () => { tab(part); await page('model'); });
      await step(part + ', another model', async () => { open('model2'); await page('model2'); });
      await step(part + ', a table', async () => { open('table'); await page('table'); });
      await step(part + ', the model again', async () => { open('model'); await page('model'); });
    }
  }), 240000);

  test('tool row: a storey in plan never stands empty while the page is made anew after a change of the model (P-2035)', async (assert) => withRow(assert, ['model'], async ({ ds, page, open, tab, waitFor, q }) => {
    open('model'); await page('model'); tab('model:2d'); const map = () => q('.dm-model-plan .dm-model-plan-map'); await waitFor(map, 60000, 'the storey'); await new Promise((go) => setTimeout(go, 500));
    const first = q('[data-model-plan]'); const empty = /** @type {string[]} */ ([]); let on = true; let looks = 0;
    const look = () => { looks++; const el = q('[data-model-plan]'); if (!el || !el.getClientRects().length || !(el.querySelector('.dm-model-plan-map') || el.querySelector('.dm-model-still'))) empty.push(`look ${looks}: ${el ? el.outerHTML.slice(0, 160) : 'no storey'}`); };
    const turn = () => { if (on) { look(); setTimeout(turn, 0); } }; const seen = new MutationObserver(look); seen.observe(q('.dm-center'), { childList: true, subtree: true }); turn();
    await datasets.updateMeta(ds.model.id, { description: 'Ändrad' });
    await waitFor(() => q('[data-model-plan]') !== first && map(), 60000, 'the storey drawn anew'); await new Promise((go) => setTimeout(go, 300)); on = false; seen.disconnect();
    assert.deepEqual(empty.slice(0, 3), [], 'its picture, or the storey itself, in each of ' + looks + ' looks');
  }), 120000);

  test('tool row: from chart to chart in Visualisera (P-2030)', async (assert) => {
    const charts = D.require('viz/charts'); const saved = /** @type {any[]} */ ([]);
    try {
      return await withRow(assert, ['table', 'map', 'model', 'dxf', 'graph', 'plan'], async ({ shell, ds, step, waitFor, titled, q }) => {
        for (const [kind, key] of [['vega', 'table'], ['map', 'map'], ['model', 'model'], ['model', 'dxf'], ['graph', 'graph'], ['map', 'plan']]) saved.push(await charts.save(charts.create(kind, ds[key], 'Diagram ' + key)));
        await shell.activate('visualisera');
        const show = async (/** @type {number} */ i) => { shell.store.set({ openChartId: saved[i].id }); await waitFor(() => titled(saved[i].name) && !q('.dm-toolrow [waiting]'), 60000, saved[i].name); };
        await show(0); for (const i of [1, 2, 3, 4, 5, 0, 2, 4, 1, 3, 5]) await step(saved[i].name, () => show(i));
      });
    } finally { for (const c of saved) await charts.remove(c.id).catch(() => {}); }
  }, 240000);

  test('tool row: a drawing that failed leaves the navigation turned off, and the next view has its whole row (P-2030)', async (assert) => withRow(assert, ['table', 'model', 'map', 'graph'], async ({ page, step, open, titled, waitFor, q }) => {
    open('table'); await page('table');
    for (const [key, id, fn] of [['model', 'viz/model-draw', 'render'], ['map', 'viz/ol-map', 'create'], ['graph', 'viz/graph-draw', 'render']]) {
      await D.ensure(['bearbeta']); const mod = D.require(id); const real = mod[fn]; let failed = false;
      mod[fn] = async () => { failed = true; throw new Error('Provets ritning misslyckades'); };
      try {
        const got = await step(key + ' that fails', async () => { open(key); await waitFor(() => failed && titled('Raden ' + key), 60000, 'the failed drawing'); });
        assert.ok(/(^| \| )zoomIn( \| |$)/.test(got.now), key + ': the navigation has its place: ' + got.now);
        assert.ok(q('.dm-toolrow [data-view-tool="zoomIn"]').hasAttribute('waiting') && q('.dm-toolrow [data-view-tool="zoomIn"] button').getAttribute('aria-disabled') === 'true', key + ': turned off');
      } finally { mod[fn] = real; }
      await step('a table after ' + key, async () => { open('table'); await page('table'); });
      await step(key + ' drawn after all', async () => { open(key); await page(key); });
    }
  }), 240000);

  test('tool row: the tools of a view that is closed answer nothing while the next one is read (P-2028)', async (assert) => withRow(assert, ['table', 'map', 'plan'], async ({ page, step, open, waitFor, q, root }) => {
    const menus = () => Array.from(document.querySelectorAll('[role="menu"]')).filter((el) => el.getClientRects().length).length; const dialogs = () => document.querySelectorAll('dialog[open]').length;
    const versions = () => q('.dm-toolrow [data-table-tool="versions"] button'); const data = () => q('.dm-toolrow [data-view-menu="data"] button');
    open('table'); await page('table'); await waitFor(() => { versions().focus(); return document.activeElement === versions(); }, 3000, 'the focus on the button'); const old = versions();
    await step('from the table', async () => {
      open('map'); assert.ok(q('.dm-toolrow').hasAttribute('data-held') && versions() === old, 'the old row stands, held'); assert.equal(document.activeElement, old, 'the focus where it was');
      old.click(); for (const key of ['Enter', ' ']) assert.ok(!old.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })), 'the key does nothing');
      await page('map');
    });
    assert.equal(dialogs(), 0, 'no dialog from the table that is gone'); assert.ok(!q('.dm-toolrow').hasAttribute('data-held'), 'the new row answers');
    data().click(); await waitFor(() => menus() === 1, 3000, 'the menu Data of the map'); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await waitFor(() => !menus(), 3000, 'the menu closed');
    await step('from the map', async () => { open('plan'); data().click(); assert.equal(menus(), 0, 'no menu of the map that is gone'); assert.equal(q('.dm-toolrow dm-view-bar').run('zoomIn'), false, 'nor its navigation'); await page('plan'); });
    open('table'); await page('table'); versions().click(); const dialog = /** @type {any} */ (await waitFor(() => document.querySelector('dialog[open]'), 5000, 'Versioner opens again')); dialog.close();
    assert.ok(root.isConnected);
  }), 120000);

  test('tool row: Datakvalitet, Regler, Versioner and Recept have their words where the row has room, and are symbols where it is narrow (B2)', async (assert) => withRow(assert, ['table'], async ({ page, open, waitFor, q, root }) => {
    open('table'); await page('table'); const names = ['profile', 'rules', 'versions', 'recipe']; const tool = (/** @type {string} */ id) => q(`.dm-toolrow [data-table-tool="${id}"]`);
    root.style.width = '1400px'; await waitFor(() => names.every((id) => tool(id) && !tool(id).hidden && !tool(id).hasAttribute('icon-only')), 5000, 'the four with their words');
    for (const id of names) assert.ok(tool(id).querySelector('.dm-btn-label').getClientRects().length, id + ': its word is seen');
    // The row itself is made narrow: on a wide page the panels keep the app wider than that. With buttons for a finger it is as wide as a phone.
    const bar = q('.dm-toolrow dm-view-bar'); bar.style.maxWidth = matchMedia('(max-width: 1099px), (any-pointer: coarse)').matches ? '390px' : '330px'; await waitFor(() => names.every((id) => tool(id).hidden || tool(id).hasAttribute('icon-only')), 5000, 'symbols on a narrow row'); // the words go one by one, from the end
    assert.ok(bar.scrollWidth <= bar.clientWidth + 1, 'and the row is never wider than its place');
  }), 60000);

  test('tool row: in Hantera nothing is removed, and no button of the page before answers, until the page of the dataset chosen stands (P-2035)', async (assert) => withRow(assert, ['table', 'table2', 'map'], async ({ shell, ds, step, open, waitFor, q, root }) => {
    const batch = D.require('ui/batch-actions'); const kept = () => ['table', 'table2', 'map'].filter((k) => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds[k].id)).join();
    const page = (/** @type {string} */ key) => waitFor(() => q(`.dm-center:not([data-held]) [data-dataset-page="${ds[key].id}"] .dm-card`) && q('.dm-toolrow:not([data-held]) [data-dataset-tool="delete"]'), 20000, 'the page of ' + key);
    const remove = () => q('.dm-toolrow [data-dataset-tool="delete"] button'); const all = 'table,table2,map'; const real = batch.removeUnits; const asked = /** @type {string[]} */ ([]);
    batch.removeUnits = (/** @type {any} */ c, /** @type {any} */ units) => { asked.push(units.ids.join()); return real(c, units); };
    const pressed = (/** @type {Element} */ el) => { for (const type of ['pointerdown', 'pointerup']) el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, button: 0 })); /** @type {HTMLElement} */ (el).click(); };
    const row = (/** @type {string} */ key) => q(`.dm-left [data-id="${ds[key].id}"]`);
    try {
      open('table'); await shell.activate('hantera'); await page('table'); await waitFor(() => row('table2'), 5000, 'the tree');
      // With the pointer, and with Enter on the button that has the focus: the page before stands, and its Ta bort does nothing.
      remove().focus();
      await step('Hantera, the next dataset', async () => {
        open('table2'); assert.ok(q(`[data-dataset-page="${ds.table.id}"]`) && q('.dm-center').hasAttribute('data-held'), 'the page before stands, held');
        pressed(remove()); assert.ok(!remove().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })), 'Enter does nothing');
        pressed(q('.dm-center [data-dataset-open] button')); assert.equal(shell.store.get().mode, 'hantera', 'nor the page\'s own button to its view');
        assert.equal(q('.dm-right').querySelector('.dm-pane-body').getAttribute('data-item'), ds.table2.id, 'the inspector is the new one\'s at once'); assert.ok(!q('.dm-right [data-held]'), 'and answers');
        await page('table2');
      });
      assert.equal(kept(), all, 'nothing removed'); assert.deepEqual(asked, [], 'nor asked for');
      // Delete in the tree, on the row just chosen.
      const main = () => { const el = row('map'); return el.matches('[role="treeitem"], button') ? el : el.querySelector('[role="treeitem"], button') || el; };
      const press = () => main().dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
      main().focus(); open('map'); press(); await page('map'); await new Promise((go) => setTimeout(go, 200));
      assert.equal(kept(), all, 'Delete before the page stands removes nothing'); assert.deepEqual(asked, []);
      main().focus(); press(); await waitFor(() => kept() === 'table,table2', 5000, 'Delete takes the dataset whose page stands'); assert.deepEqual(asked, [ds.map.id]);
      // And the button takes the dataset chosen, once its page is there.
      open('table2'); await page('table2'); pressed(remove()); await waitFor(() => kept() === 'table', 5000, 'Ta bort takes the one shown'); assert.deepEqual(asked, [ds.map.id, ds.table2.id]);
      assert.ok(root.isConnected);
    } finally { batch.removeUnits = real; }
  }), 120000);

  test('tool row: the buttons of the page, the inspector and the row in Rita answer nothing while the next one is read (P-2035)', async (assert) => withRow(assert, ['model', 'model2', 'plan'], async ({ shell, page, step, open, waitFor, q }) => {
    const menus = () => Array.from(document.querySelectorAll('[role="menu"]')).filter((el) => el.getClientRects().length).length; const build = () => q('.dm-toolrow [data-model-tools-group="build"] button');
    const heard = /** @type {string[]} */ ([]); const listen = (/** @type {Element} */ el, /** @type {string} */ name) => { for (const type of ['click', 'pointerdown']) el.addEventListener(type, () => heard.push(name + ' ' + type)); };
    const pressed = (/** @type {Element} */ el) => { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, button: 0 })); /** @type {HTMLElement} */ (el).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); };
    open('model'); await shell.activate('rita'); await page('model'); await waitFor(() => q('.dm-model-host canvas'), 60000, 'the model');
    for (const next of ['model2', 'plan', 'model']) {
      const canvas = q('.dm-center canvas'); const side = q('.dm-right .dm-pane-body > *'); listen(canvas, 'the view'); listen(side, 'the inspector');
      await step('Rita, ' + next, async () => {
        open(next); assert.ok(q('.dm-center').hasAttribute('data-held') && q('.dm-right .dm-pane-body').hasAttribute('data-held') && q('.dm-toolrow').hasAttribute('data-held'), next + ': all three held');
        pressed(canvas); pressed(side); const tool = build() || q('.dm-toolrow dm-menu-button button'); pressed(tool); assert.equal(menus(), 0, 'no menu'); await page(next);
      });
      await waitFor(() => !q('.dm-right .dm-pane-body').hasAttribute('data-held'), 10000, 'the inspector of ' + next);
    }
    assert.deepEqual(heard, [], 'no press reached the view or the inspector before');
    build().click(); await waitFor(() => menus() === 1, 5000, 'Bygg answers again'); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  }), 180000);

  test('tool row: the parts of the view in the object panel answer nothing while the next one is read, and the datasets all the time (P-2065)', async (assert) => withRow(assert, ['model', 'model2', 'map', 'map2', 'plan', 'plan2', 'layers', 'layers2', 'table'], async ({ shell, ds, page, open, waitFor, q, root }) => {
    const parts = () => /** @type {any[]} */ (Array.from(root.querySelectorAll('.dm-left [data-view-part]'))); const heard = /** @type {string[]} */ ([]); const types = ['pointerdown', 'click', 'keydown', 'change', 'dragstart'];
    /** What is pressed, chosen and dragged in the view's parts, each with its own listener that would hear it. @param {string} name @param {string} [within] */
    const work = (name, within = 'summary, button, select, input, dm-select, [data-part="main"]') => { for (const part of parts()) for (const el of [part, ...part.querySelectorAll(within)]) {
      const hear = (/** @type {Event} */ e) => { heard.push(`${name}: ${e.type}`); e.preventDefault(); e.stopPropagation(); }; for (const type of types) el.addEventListener(type, hear);
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, button: 0 })); el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.dispatchEvent(new Event('dragstart', { bubbles: true, cancelable: true }));
      for (const type of types) el.removeEventListener(type, hear);
    } };
    const free = async (/** @type {string} */ key) => { await page(key); await waitFor(() => !q('.dm-center').hasAttribute('data-held') && parts().length === 1, 10000, 'the part of ' + key); };
    open('model'); await free('model'); const structure = parts()[0]; assert.equal(structure.getAttribute('data-pane-section'), 'structure', 'Struktur is the view\'s');
    structure.reveal(); /* a narrow window has the panel as a sheet, and reads no structures behind it */ if (structure.getClientRects().length) await waitFor(() => structure.querySelector('[data-model-structure-choose]'), 30000, 'the structures read');
    // A press on the part that answers is heard, so what is not heard below was held.
    work('open', 'summary'); assert.deepEqual([...new Set(heard)].sort(), types.map((x) => 'open: ' + x).sort(), 'they answer while the view stands'); heard.length = 0;
    for (const next of ['model2', 'map', 'map2', 'plan', 'plan2', 'layers', 'layers2', 'plan', 'model', 'table']) {
      open(next); assert.ok(q('.dm-center').hasAttribute('data-held') && parts().length === 1, next + ': the part before stands, held'); work(next);
      assert.deepEqual(heard, [], 'nothing in it answers');
      if (next === 'table') { await page(next); await waitFor(() => !parts().length, 10000, 'a table has no part there'); } else await free(next);
      if (/^(map|plan|layers)/.test(next)) assert.ok(parts()[0].querySelector('dm-select'), next + ': its background map to choose');
    }
    // The datasets themselves answer at once: another one is chosen while the first is still read.
    open('model'); await free('model'); open('model2'); assert.ok(q('.dm-center').hasAttribute('data-held'));
    const row = q(`.dm-left [data-id="${ds.map.id}"]`); const main = row.querySelector('[data-part="main"]') || row;
    main.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, button: 0 })); main.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, pointerId: 1, button: 0 })); main.click();
    await waitFor(() => shell.store.get().selectedId === ds.map.id, 5000, 'the dataset pressed in the tree'); await free('map'); assert.ok(q('.dm-left [data-map-basemap-section]'), 'with the map\'s own part');
    // With nothing chosen the part goes with its view.
    shell.store.set({ selectedId: null }); await waitFor(() => !parts().length, 10000, 'no part of a view that is closed');
  }), 240000);

  test('tool row: the chart before in Visualisera is neither removed nor saved while the next one is read (P-2035)', async (assert) => {
    const charts = D.require('viz/charts'); const saved = /** @type {any[]} */ ([]);
    try {
      return await withRow(assert, ['table', 'graph'], async ({ shell, ds, step, waitFor, titled, q }) => {
        for (const [kind, key] of [['vega', 'table'], ['graph', 'graph']]) saved.push(await charts.save(charts.create(kind, ds[key], 'Diagram ' + key)));
        await shell.activate('visualisera'); const dialogs = () => document.querySelectorAll('dialog[open]').length;
        const ready = (/** @type {number} */ i) => waitFor(() => titled(saved[i].name) && !q('.dm-toolrow [waiting]'), 60000, saved[i].name);
        const stamp = async () => JSON.stringify((await charts.list()).map((/** @type {any} */ c) => [c.id, c.updatedAt]).sort());
        shell.store.set({ openChartId: saved[0].id }); await ready(0); const before = await stamp();
        for (const i of [1, 0]) await step('Visualisera, ' + saved[i].name, async () => {
          const gone = q('.dm-toolrow [data-chart-tool="delete"] button'); const save = q('.dm-center [data-chart-save] button'); shell.store.set({ openChartId: saved[i].id });
          gone.click(); save.click(); assert.equal(dialogs(), 0, 'no question'); await ready(i);
        });
        assert.equal(dialogs(), 0); assert.equal(await stamp(), before, 'the charts as they were');
        // A chart that is not there leaves the one shown, which answers again.
        shell.store.set({ openChartId: 'finns-inte' }); await waitFor(() => !q('.dm-toolrow').hasAttribute('data-held') && !q('.dm-center').hasAttribute('data-held'), 5000, 'let go'); assert.ok(titled(saved[0].name));
      });
    } finally { for (const c of saved) await charts.remove(c.id).catch(() => {}); }
  }, 120000);

  /** A promise and what lets it go. */
  const gate = () => { let open = () => {}; const shut = new Promise((done) => { open = () => done(null); }); return { shut, open }; };
  /** Rita's first page stands and answers, now and a while after: its Fler alternativ opens. */
  async function answers(/** @type {any} */ { waitFor, q }, /** @type {any} */ assert, /** @type {string} */ when) {
    await waitFor(() => q('.dm-center [data-draw-start]'), 20000, 'the first page of Rita'); await new Promise((go) => setTimeout(go, 400));
    assert.ok(!q('.dm-center').hasAttribute('data-held') && !q('.dm-right [data-held]') && !q('.dm-right').hasAttribute('data-held'), when + ': the page is not held');
    const more = q('[data-draw-start-more]'); const was = more.open; more.querySelector('summary').click(); assert.equal(more.open, !was, when + ': a press answers');
  }

  test('tool row: a chart still read when the person has left Visualisera holds nothing in Rita (P-2882)', async (assert) => {
    const charts = D.require('viz/charts'); const list = charts.list; const get = charts.get; let saved = null;
    try {
      return await withRow(assert, ['table', 'model'], async (app) => {
        const { shell, ds, waitFor } = app; saved = await charts.save(charts.create('vega', ds.table, 'Diagram')); await shell.activate('visualisera'); await waitFor(() => app.q('.dm-gallery-card'), 20000, 'the gallery');
        for (const [ask, name, when] of /** @type {any[]} */ ([[{ openChartId: saved.id }, 'get', 'a chart'], [{ openModelDrawings: { datasetId: ds.model.id } }, 'list', 'the drawings of a model']])) {
          await shell.activate('visualisera'); await new Promise((go) => setTimeout(go, 300)); const real = name === 'list' ? list : get; const g = gate(); let asked = false;
          charts[name] = async (/** @type {any[]} */ ...a) => { asked = true; await g.shut; return real(...a); };
          shell.store.set(ask); await waitFor(() => asked, 5000, 'the chart asked for'); charts[name] = real;
          shell.store.set({ selectedId: ds.table.id }); await shell.activate('rita'); await answers(app, assert, when + ', still read');
          g.open(); await answers(app, assert, when + ', read'); assert.ok(!document.querySelector('dialog[open]'), when + ': nothing is asked in Rita');
          await shell.activate('visualisera'); await waitFor(() => app.q('.dm-center .dm-view-title') && !app.q('.dm-gallery-card') && !app.q('.dm-center').hasAttribute('data-held'), 20000, when + ', opened on the way back');
        }
      });
    } finally { charts.list = list; charts.get = get; if (saved) await charts.remove(/** @type {any} */ (saved).id).catch(() => {}); }
  }, 120000);

  test('tool row: a building begun in Rita and left at once leaves a first page that answers (P-2882)', async (assert) => withRow(assert, ['table'], async (app) => {
    const { shell, ds, waitFor, q } = app; await D.ensure(['model-new']).catch(() => null); const recipes = D.require('data/recipes'); const recall = recipes.recall; const before = new Set(shell.store.get().datasets.map((/** @type {any} */ d) => d.id)); const g = gate();
    try {
      shell.store.set({ selectedId: ds.table.id }); await shell.activate('rita'); await answers(app, assert, 'at first');
      recipes.recall = async (/** @type {any} */ id) => { if (!before.has(id)) await g.shut; return recall(id); };
      q('[data-draw-start-way="house"]').click(); await waitFor(() => !before.has(shell.store.get().selectedId) && !q('.dm-center [data-draw-start]'), 30000, 'the building chosen, and its view read');
      shell.store.set({ selectedId: ds.table.id }); await answers(app, assert, 'back before the view came'); g.open(); await answers(app, assert, 'when the view was read');
    } finally { recipes.recall = recall; g.open(); for (const d of shell.store.get().datasets) if (!before.has(d.id)) await datasets.remove(d.id).catch(() => {}); }
  }), 120000);

  test('tool row: a view that does not come gives way to what happened, with a way to try again (P-2882)', async (assert) => withRow(assert, ['table', 'table2', 'map'], async ({ ds, open, page, waitFor, q, shell }) => {
    const recipes = D.require('data/recipes'); const recall = recipes.recall; const columns = datasets.columns; const free = () => !q('.dm-center').hasAttribute('data-held') && !q('.dm-toolrow').hasAttribute('data-held');
    const again = async (/** @type {string} */ key) => {
      await waitFor(() => q('.dm-center [data-view-failed]'), 20000, 'what happened'); assert.ok(free() && /Provfel/.test(q('[data-view-failed]').textContent), 'said, and nothing held');
      recipes.recall = recall; datasets.columns = columns; q('[data-view-failed] dm-button button').click(); await page(key);
    };
    try {
      open('table'); await page('table');
      recipes.recall = async () => { throw new Error('Provfel'); }; open('map'); await again('map');
      open('table'); await page('table'); datasets.columns = async () => { throw new Error('Provfel'); }; open('table2'); await again('table2');
      assert.equal(shell.store.get().selectedId, ds.table2.id);
    } finally { recipes.recall = recall; datasets.columns = columns; }
  }), 120000);

  test('tool row: the graph in WebGL never shows the rectangle, which it has not got (P-2029)', async (assert) => withRow(assert, ['table', 'graph'], async ({ page, step, open, waitFor, q, root }) => {
    open('table'); await page('table'); open('graph'); await page('graph'); assert.ok(q('.dm-toolrow [data-view-tool="selectBox"]'), 'Cytoscape has it');
    const shown = /** @type {boolean[]} */ ([]);
    await step('the whole graph', async () => {
      const mode = /** @type {any} */ (root.querySelector('.dm-right [data-graph-mode]')); mode.value = 'whole'; mode.dispatchEvent(new Event('change'));
      assert.ok(q('.dm-toolrow [data-view-tool="zoomIn"]').hasAttribute('waiting'), 'being drawn'); shown.push(!!q('.dm-toolrow [data-view-tool="selectBox"]'));
      await page('graph'); shown.push(!!q('.dm-toolrow [data-view-tool="selectBox"]'));
    });
    assert.deepEqual(shown, [false, false], 'gone at once, and not only when the graph is drawn');
  }), 120000);
})();

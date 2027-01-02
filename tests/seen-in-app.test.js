// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Defects found when the app was walked through by hand and mended since, tried through the app's own buttons (P-1915, P-2027, P-2074):
 * what Hantera answers, names that are alike, a small graph, the inspector of a model and its panel Typer. No network calls.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t, i18n } = D.require('ui/base');
  const datasets = D.require('data/datasets');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(fn, ms, what) {
    const end = Date.now() + ms;
    for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await wait(40); }
  }
  const press = (el) => (el.querySelector('button') || el).click();
  const choose = (el, value) => { el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
  const toasts = () => Array.from(document.querySelectorAll('.dm-toast')).map((e) => e.textContent).join(' | ');

  /** The app on the page with what `make` gives, taken away afterwards. @param {() => Promise<any[]>} make @param {(app: any) => Promise<any>} fn */
  async function withApp(make, fn, height = 900) {
    const made = await make(); const root = document.createElement('div');
    root.style.cssText = `position:fixed; left:0; top:0; width:1400px; height:${height}px; z-index:9000; background:white;`;
    document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search);
    try {
      const shell = await D.require('app').start(root);
      const listed = (id) => until(() => shell.store.get().datasets.some((d) => d.id === id), 8000, 'the dataset listed');
      for (const m of made) await listed(m.id);
      return await fn({ shell, root, made, listed, q: (sel) => /** @type {any} */ (root.querySelector(sel)), all: (sel) => /** @type {any[]} */ (Array.from(root.querySelectorAll(sel))) });
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove(); for (const m of made) await datasets.remove(m.id).catch(() => {});
    }
  }
  const table = (name, more = {}) => datasets.create(Object.assign({ name, columns: [{ name: 'namn', type: 'text' }], rows: [['a']] }, more));
  const model = async (file, name) => D.require('io/import').run(file, { format: 'model' }, null, name);

  test('seen in the app: the answer about lasting storage is said, yes and no (J83)', async (assert) => withApp(async () => [await table('Lagringsprov')], async ({ shell, q }) => {
    const idb = shell.ctx.services.idb; const real = { persisted: idb.persisted, requestPersist: idb.requestPersist }; let answer = false;
    idb.persisted = async () => false; idb.requestPersist = async () => answer;
    try {
      shell.store.set({ selectedId: '__workspace' }); shell.activate('hantera');
      assert.ok(idb, 'the storage');
      for (const [is, key] of /** @type {Array<[boolean, string]>} */ ([[false, 'datasets.persist.no'], [true, 'datasets.persist.yes']])) {
        answer = is; press(await until(() => q('[data-workspace-tool="persist"]'), 10000, 'the button'));
        await until(() => toasts().includes(t(key)), 5000, key); await wait(150);
      }
    } finally { Object.assign(idb, real); }
    return 'ok';
  }), 60000);

  test('seen in the app: a new folder is seen though the list was filtered (J84)', async (assert) => withApp(async () => [await table('Filterorter'), await table('Annat')], async ({ shell, q, made }) => {
    shell.store.set({ selectedIds: [], selectedId: made[0].id }); shell.activate('hantera');
    const filter = await until(() => q('.dm-left .dm-list-filter'), 10000, 'the filter');
    filter.value = 'Filterorter'; filter.control.dispatchEvent(new Event('input', { bubbles: true }));
    await until(() => !q('.dm-left').textContent.includes('Annat'), 5000, 'filtered');
    press(q('.dm-left [data-tool="newfolder"]'));
    const edit = await until(() => q('.dm-left dm-input.dm-tree-edit'), 5000, 'the name of the folder');
    edit.value = 'Mapp under filter'; edit.control.dispatchEvent(new Event('input', { bubbles: true })); edit.control.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await until(() => q('.dm-left').textContent.includes('Mapp under filter'), 5000, 'the folder in the tree');
    assert.ok(q('.dm-left').textContent.includes('Annat'), 'and everything again');
    D.require('ui/dataset-list').folders.removeUnder('Mapp under filter'); return 'ok';
  }), 60000);

  test('seen in the app: two models of one name are told apart when they are opened together, and a map of two layers names both (J87, J88)', async (assert) => {
    const small = D.require('tests/fixtures/small-ifc');
    const one = () => { const m = small.start({ name: 'hus2x3.ifc' }); m.contain(m.storeys[0], [m.add(`IFCWALL('${m.G()}',$,'V',$,$,#${m.place()},#${m.box(4, 0.2, 2.6)},$,$)`)]); return m.file(); };
    const places = (name, lat) => datasets.create({ name, columns: [{ name: 'namn', type: 'text' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }], rows: [['P', 17.1, lat], ['Q', 17.2, lat + 0.1]] });
    const charts = D.require('viz/charts'); const before = new Set((await charts.list()).map((c) => c.id));
    try { return await withApp(async () => [await model(one(), 'hus2x3'), await model(one(), 'hus2x3'), await places('Parker prov', 60), await places('Skolor prov', 61)], async ({ shell, q, made }) => {
      const batch = D.require('ui/batch-actions'); const now = (i) => shell.store.get().datasets.find((d) => d.id === made[i].id);
      shell.activate('hantera'); const asked = batch.openTogether(shell.ctx, [made[0].id, made[1].id]);
      const host = await until(() => /** @type {any} */ (document.querySelector('dialog[open] [data-together-host]')), 10000, 'the choice of host');
      const labels = host.options.map((o) => o.label); assert.equal(new Set(labels).size, 2, 'told apart: ' + labels.join(' | '));
      assert.deepEqual(labels.slice().sort(), [0, 1].map((i) => `hus2x3 · ${now(i).shortName}`).sort());
      press(/** @type {any} */ (document.querySelector('dialog[open] .dm-dialog-actions dm-button'))); assert.equal(await asked, null, 'cancelled');
      // The two tables with places on one map, from the choices Hantera gives for them.
      const both = batch.open(shell.ctx, [made[2].id, made[3].id]);
      press(await until(() => Array.from(document.querySelectorAll('.dm-menu [data-menu-item]')).find((b) => (b.textContent || '').trim() === t('datasets.batch.map')), 10000, 'Visa på samma karta')); await both;
      const said = await until(() => Array.from(document.querySelectorAll('.dm-right dm-kv')).map((e) => e.textContent).find((x) => x.includes('Parker prov')), 30000, 'the map\'s datasets');
      assert.ok(said.includes('Skolor prov'), said);
      return labels.join(' | ');
    });
    // The map is a chart of either of the two tables, and stays when they go.
    } finally { for (const c of await charts.list()) if (!before.has(c.id)) await charts.remove(c.id); }
  }, 120000);

  test('seen in the app: a graph of three nodes is not blown up to fill the view (J90)', async (assert) => withApp(async () => [await D.require('data/graph').createGraphDataset({ name: 'Tre noder', graph: { directed: true, nodes: ['a', 'b', 'c'].map((id) => ({ id, label: 'X', name: id })), edges: [{ id: 'e', source: 'a', target: 'b', type: 'R' }] }, source: { kind: 'manual' } })], async ({ shell, q, made }) => {
    shell.store.set({ selectedId: made[0].id }); shell.activate('bearbeta');
    const cy = await until(() => ((q('.dm-graph-view') || {})._cyreg || {}).cy, 30000, 'the graph'); const button = () => q('.dm-toolrow [data-view-tool="fit"]:not([waiting])');
    await until(() => button() && !q('.dm-right dm-progress'), 20000, 'laid out'); assert.ok(cy.zoom() <= 1.6 + 1e-6, 'when it opens: ' + cy.zoom());
    const now = ((q('.dm-graph-view') || {})._cyreg || {}).cy; now.zoom(6); press(button()); await wait(400);
    assert.ok(now.zoom() <= 1.6 + 1e-6, 'after Visa allt: ' + now.zoom()); return String(now.zoom());
  }), 60000);

  // Labels that differ fold into groups, and the folding lays the drawing out once more.
  test('seen in the app: a graph of three nodes with a label each is not blown up when it opens (J90)', async (assert) => withApp(async () => [await D.require('data/graph').createGraphDataset({ name: 'Tre etiketter', graph: { directed: true, nodes: ['Alfa', 'Beta', 'Gamma'].map((id) => ({ id, label: id, name: id })), edges: [{ id: 'e', source: 'Alfa', target: 'Beta', type: 'R' }] }, source: { kind: 'manual' } })], async ({ shell, q, made }) => {
    shell.store.set({ selectedId: made[0].id }); shell.activate('bearbeta');
    const cy = await until(() => ((q('.dm-graph-view') || {})._cyreg || {}).cy, 30000, 'the graph'); await until(() => cy.nodes().length === 3 && !q('.dm-right dm-progress'), 20000, 'folded'); await wait(600);
    assert.ok(cy.zoom() <= 1.6 + 1e-6, 'when it opens: ' + cy.zoom()); return String(cy.zoom());
  }), 60000);

  test('seen in the app: the most common values have their thousands set apart, a picture collection no empty card, and a name such as 2x3 keeps its x (J91, J92, J93)', async (assert) => withApp(async () => [
    await datasets.create({ name: 'Folkmängd', columns: [{ name: 'antal', type: 'number' }], rows: [[132000], [132000], [7]] }),
    await datasets.create({ name: 'hus2x3', kind: 'images', columns: ['fil', 'typ'].map((name) => ({ name, type: 'text' })), rows: [['tak.jpg', 'image/jpeg']] })], async ({ shell, q, all, made }) => {
    shell.store.set({ selectedId: made[0].id }); shell.activate('bearbeta');
    // The column's own heading: that of the rows stands there before it.
    const own = await until(() => all('.dm-center dm-table th, .dm-center dm-table [role="columnheader"]').find((x) => x.textContent.includes('antal')), 15000, 'the table');
    if (!q('.dm-right .dm-top-values')) { (own.querySelector('button') || own).click(); }
    const top = await until(() => q('.dm-right .dm-top-values'), 10000, 'Vanligaste värden');
    assert.ok(top.textContent.includes(i18n.formatNumber(132000)) && !top.textContent.includes('132000'), top.textContent);
    shell.store.set({ selectedId: made[1].id }); shell.activate('hantera');
    const page = await until(() => q(`.dm-center > [data-dataset-page="${made[1].id}"]`), 10000, 'the page'); await wait(800);
    const cards = Array.from((q(`.dm-center > [data-dataset-page="${made[1].id}"]`) || page).querySelectorAll('.dm-card, .dm-ds-picture')).filter((e) => e.getClientRects().length && !e.textContent.trim() && !e.querySelector('img, svg, canvas, input, dm-input'));
    assert.deepEqual(cards.map((e) => e.outerHTML.slice(0, 200)), [], 'no card without anything in it');
    assert.ok(/"calt"\s*(0|off)/.test(getComputedStyle(document.body).fontFeatureSettings), getComputedStyle(document.body).fontFeatureSettings);
    // The name is as wide as its letters: no other letter is put in for the x.
    const width = (text, off) => { const s = document.createElement('span'); s.style.cssText = 'position:absolute; white-space:pre; font-size:100px;' + (off ? 'font-variant-ligatures:none; font-feature-settings:"calt" 0, "cv05", "ss01";' : ''); s.textContent = text; q('.dm-center').appendChild(s); const w = s.getBoundingClientRect().width; s.remove(); return w; };
    await document.fonts.ready; assert.equal(Math.round(width('2x3', false)), Math.round(width('2x3', true)), 'the x as it is'); return 'ok';
  }), 90000);

  test('seen in the app: what is not new in a repository is one line with the names (K42)', async (assert) => withApp(async () => [await table('Prov')], async ({ shell }) => {
    await D.ensure(['dela']); const merge = D.require('ui/share/github-merge'); const collab = D.require('data/collab'); const real = collab.plan;
    const row = (id, status) => ({ id, local: 'Datamängd ' + id, status, newComments: 0, steps: { mine: 0, theirs: status === 'same' ? 0 : 2 } });
    collab.plan = async () => [row('a', 'same'), row('b', 'same'), row('c', 'same'), row('d', 'theirs')];
    try {
      const asked = merge.ask(shell.ctx, { manifest: { datasets: [] }, existing: [] }, 'Hämta från GitHub');
      const dlg = await until(() => /** @type {any} */ (document.querySelector('dialog[open]')), 5000, 'the dialog');
      assert.equal(dlg.querySelectorAll('[data-collab-same="3"]').length, 1, 'one line for three'); assert.deepEqual(Array.from(dlg.querySelectorAll('[data-collab]'), (e) => e.getAttribute('data-collab')), ['theirs']);
      assert.equal(dlg.textContent.split(t('collab.status.same')).length - 1, 0, 'not once for each');
      const buttons = Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button')); assert.ok(buttons.some((b) => b.textContent.trim() === t('collab.take')), 'the button says what it does');
      press(buttons[0]); assert.equal(await asked, null);
    } finally { collab.plan = real; }
    return 'ok';
  }), 60000);

  test('seen in the app: a server one is signed in to no longer asks for a sign-in, on its page and in the list (K44)', async (assert) => {
    await D.ensure(['sources']); await D.ensure(['api']); const secrets = D.require('api/secrets'); let server = /** @type {any} */ (null); const host = document.createElement('div'); document.body.appendChild(host); let view = /** @type {any} */ (null);
    try {
      server = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: 'https://cde.invalid', clientId: 'app', clientSecret: '' })).connector;
      view = D.require('ui/api/api-view').create({ shell: { log() {}, store: null }, store: { get: () => ({ datasets: [] }) } }, server, {}); host.appendChild(view.el); view.start();
      const badge = () => /** @type {any} */ (host.querySelector('[data-api-key]')); assert.ok(badge() && !badge().hidden, 'asked for first');
      secrets.set(server.id, { token: 'tok' }); assert.ok(!badge() || badge().hidden, 'and not when signed in'); await secrets.forget(server.id); assert.ok(badge() && !badge().hidden, 'again when signed out');
    } finally { if (view) view.destroy(); host.remove(); if (server) await D.require('api/connectors').remove(server.id); }
    return 'ok';
  }, 60000);

  /** Two walls, the first with a type, a second type, and a frame of two columns. */
  function house(types = ['YV-1', 'YV-2']) {
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'sett.ifc' });
    const walls = [0, 1].map((i) => m.add(`IFCWALL('${m.G()}',$,'Vägg ${i + 1}',$,$,#${m.place(0, i * 4)},#${m.box(4, 0.2, 2.6)},$,$)`));
    const columns = [0, 1].map((i) => m.add(`IFCCOLUMN('${m.G()}',$,'Pelare ${i + 1}',$,$,#${m.place(8 + i * 3, 0)},#${m.box(0.3, 0.3, 2.6)},$,$)`));
    const frame = m.add(`IFCELEMENTASSEMBLY('${m.G()}',$,'Ramen',$,$,#${m.place(8, 0)},$,$,.FACTORY.,.RIGID_FRAME.)`);
    m.contain(m.storeys[0], walls.concat([frame])); m.aggregate(frame, columns);
    const guids = types.map(() => m.G()); const made = types.map((name, i) => m.add(`IFCWALLTYPE('${guids[i]}',$,'${name}',$,$,$,$,$,$,.SOLIDWALL.)`));
    m.add(`IFCRELDEFINESBYTYPE('${m.G()}',$,$,$,(#${walls[0]}),#${made[0]})`);
    return { m, walls, columns, frame, guids };
  }
  const drawn = (q) => until(() => { const b = q('.dm-model-host:not(.dm-model-plan)'); return b && b._dmModel && b.querySelector('canvas') ? b._dmModel : null; }, 60000, 'the 3D view');

  test('seen in the app: Byt typ says that a wall has the type already, and Typer is read again when the model has changed (G310, G305)', async (assert) => {
    const x = house();
    return withApp(async () => [await model(x.m.file(), 'Typprov')], async ({ shell, q, made }) => {
      const id = made[0].id; shell.store.set({ selectedId: id, openElement: { datasetId: id, id: x.walls[0] } }); shell.activate('rita'); await drawn(q);
      press(await until(() => q('[data-model-tools-types-toggle]'), 30000, 'the button Typer'));
      const target = await until(() => q('.dm-right [data-type-library-target]'), 60000, 'Typer with the choice of type');
      const names = () => q('.dm-right [data-type-library-target]').options.map((o) => o.label).join(' | '); assert.ok(/YV-1/.test(names()) && /YV-2/.test(names()), names());
      const steps = () => (q('[data-ai-changes]') ? q('[data-ai-changes]').children.length : 0);
      const change = async (guid) => { choose(q('.dm-right [data-type-library-target]'), guid); await until(() => { const b = q('.dm-right [data-type-library-change]'); return b && !b.disabled ? b : null; }, 8000, 'Byt typ på markerade').then(press); };
      assert.ok(target); await change(x.guids[0]); await until(() => q('.dm-right [data-type-library-error]'), 8000, 'said'); assert.equal(q('.dm-right [data-type-library-error]').textContent, t('model.types.change.has', { n: 1 })); assert.equal(steps(), 0, 'and no step');
      await change(x.guids[1]); await until(() => steps() === 1, 10000, 'the other type is a step');
      // The model as an approval writes it, with another name on the second type.
      D.require('data/ifc-ops').hold(id, new TextEncoder().encode(x.m.text().replace("'YV-2'", "'YV-9'")), 'sett.ifc'); await D.require('data/recipes').apply(id, 'ifc_edited', {});
      await until(() => q('.dm-right [data-type-library-target]') && /YV-9/.test(names()), 30000, 'the new name in Typer'); assert.ok(!/YV-2/.test(names()), names()); return 'ok';
    });
  }, 180000);

  test('seen in the app: a tool\'s section is brought into sight when the inspector is scrolled down (G318)', async (assert) => {
    const x = house();
    return withApp(async () => [await model(x.m.file(), 'Rullprov')], async ({ shell, root, q, all, made }) => {
      const id = made[0].id; shell.store.set({ selectedId: id, openElement: { datasetId: id, id: x.walls[0] } }); shell.activate('rita'); await drawn(q);
      const hands = D.require('tests/pointer').hands(root, assert); const right = () => q('.dm-right');
      await until(() => all('.dm-right [data-model-inspector-section]').length > 3, 20000, 'the inspector'); for (const s of all('.dm-right [data-model-inspector-section]')) s.open = true; await wait(500);
      if (innerWidth < 1100) { // The inspector is a sheet here, so the tool's options stand over the bar instead of in it.
        await hands.use('wall', '[data-model-tools-dock]:not([hidden])'); const d = q('[data-model-tools-dock]').getBoundingClientRect(); assert.ok(d.height > 20 && d.top >= 0 && d.bottom <= innerHeight, `over the bar: ${d.top}-${d.bottom}`); return 'the options over the bar';
      }
      const scroller = () => { let el = q('.dm-right [data-model-inspector-section]'); while (el && el !== root && !(el.scrollHeight > el.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement; return el; };
      const box = scroller(); assert.ok(box && box !== root, 'the inspector scrolls: ' + all('.dm-right [data-model-inspector-section]').map((s) => `${s.getAttribute('data-model-inspector-section')} ${s.offsetHeight}${s.open ? '' : ' closed'}`).join(', ')); box.scrollTop = box.scrollHeight; await wait(100); assert.ok(box.scrollTop > 100, 'scrolled: ' + box.scrollTop);
      await hands.use('wall', '.dm-right [data-model-tools-panel]'); await wait(400);
      const field = q('.dm-right [data-model-tools-panel]'); assert.ok(field, 'the tool\'s section is in the inspector');
      const f = field.getBoundingClientRect(); const r = right().getBoundingClientRect(); assert.ok(f.bottom > r.top && f.top < r.bottom, `in sight: ${f.top}-${f.bottom} in ${r.top}-${r.bottom}`); return 'ok';
    }, 620);
  }, 120000);

  test('seen in the app: Ta ut names the element, and its message stands clear of the line at the foot (G324)', async (assert) => {
    const x = house();
    return withApp(async () => [await model(x.m.file(), 'Helhetsprov')], async ({ shell, q, made }) => {
      await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['ai'], resolve)).catch(reject); });
      const id = made[0].id; shell.store.set({ selectedId: id, openElement: { datasetId: id, id: x.columns[0] } }); shell.activate('rita'); await drawn(q);
      press(await until(() => q('.dm-right [data-whole-link] '), 30000, 'Helhet')); await until(() => q('.dm-right [data-whole-action="enter"]'), 10000, 'the frame chosen'); press(q('.dm-right [data-whole-action="enter"]'));
      const bar = await until(() => { const b = q('[data-whole-bar]'); return b && !b.hidden && b.getClientRects().length ? b : null; }, 15000, 'inside the frame');
      shell.store.set({ openElement: { datasetId: id, id: x.columns[0] } });
      const more = await until(() => { const b = q('.dm-right [data-whole-more]'); return b && b.items().some((/** @type {any} */ i) => i.id === 'out') && q('.dm-right [data-whole-link]') ? b : null; }, 15000, 'the column\'s Helhet');
      more.items().find((/** @type {any} */ i) => i.id === 'out').onSelect();
      const toast = await until(() => Array.from(document.querySelectorAll('.dm-toast')).find((e) => /Pelare 1/.test(e.textContent || '')), 15000, 'the message with the name; said: ' + toasts());
      assert.ok(!new RegExp(`\\b${x.columns[0]}\\b`).test(toast.textContent || ''), 'no number of the file: ' + toast.textContent); await wait(500);
      if (!bar.hidden && bar.getClientRects().length) { const a = toast.getBoundingClientRect(); const b = bar.getBoundingClientRect(); const over = a.left < b.right && a.right > b.left && a.top < b.bottom - 1 && a.bottom > b.top + 1; assert.ok(!over, `clear of the line: ${JSON.stringify([a, b])}`); }
      return toast.textContent;
    });
  }, 120000);

  test('seen in the app: the values under Mängder are shown rounded, and whole in the tip (G313)', async (assert) => {
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['ai'], resolve)).catch(reject); });
    const ops = D.require('data/ifc-ops'); const real = ops.editInfoOf; const x = house(); const meta = await model(x.m.file(), 'Mängdprov');
    const property = (name, value, unit) => ({ name, value, unit, simple: true, geometric: true });
    ops.editInfoOf = async () => ({ parameters: { id: x.walls[0], kind: 'wall', name: 'V' }, types: [], storeys: [], storey: null, material: null, classes: [], systems: [], typed: null, templates: [], qtoTemplates: [], computedQto: null,
      sets: [{ name: 'Qto_WallBaseQuantities', qto: true, on: 'element', shared: 1, method: 'BaseQuantities', base: true, properties: [property('Height', 2.973205081, 'm'), property('NetVolume', 6.240834691, 'm³'), property('Width', 0.012345678, 'm')] }] });
    let form = /** @type {any} */ (null);
    try {
      form = D.require('ui/bearbeta/element-edit').create({ datasetId: meta.id, element: { id: x.walls[0], typ: 'IfcWall', namn: 'V' }, add: () => {}, onDone: () => {} }); document.body.appendChild(form.el);
      await until(() => !form.state.loading && form.el.querySelector('[data-element-edit-set-prop="Height"]'), 20000, 'Mängder');
      const row = (name) => form.el.querySelector(`[data-element-edit-set-prop="${name}"]`); const n = (v) => i18n.formatNumber(v, { maximumFractionDigits: 9 });
      for (const [name, shown, unit] of /** @type {Array<[string, number, string]>} */ ([['Height', 2.973, 'm'], ['NetVolume', 6.241, 'm³'], ['Width', 0.0123, 'm']])) assert.ok(row(name).textContent.includes(n(shown) + ' ' + unit), `${name}: ${row(name).textContent}`);
      assert.ok(row('Height').querySelector('[data-tip]') && Array.from(row('Height').querySelectorAll('[data-tip]')).some((/** @type {any} */ e) => /2[.,]9732/.test(e.getAttribute('data-tip'))), 'whole in the tip');
    } finally { ops.editInfoOf = real; if (form) { form.destroy(); form.el.remove(); } await datasets.remove(meta.id); }
    return 'ok';
  }, 60000);

  test('seen in the app: the core\'s areas after a division have the person\'s own decimal sign, both of them (G481)', async (assert) => {
    await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['ai'], resolve)).catch(reject); });
    const i18nReal = i18n.formatNumber(48.11); const text = D.require('ai/core-words').noteOf("slab 'B1' was split: it keeps 48.11 m² and the new slab 'B2' has 31.89 m²");
    assert.ok(text && text.includes(i18nReal) && text.includes(i18n.formatNumber(31.89)), text); if (!i18nReal.includes('.')) assert.ok(!/\d\.\d/.test(text), text); return text;
  });

  test('seen in the app: Enter in the dialog Byt namn saves the name, and a name left empty is said', async (assert) => withApp(async () => [await table('Namnprov ett')], async ({ shell, q, made }) => {
    shell.store.set({ selectedId: made[0].id }); await shell.activate('hantera');
    press(await until(() => q('[data-dataset-tool="rename"]'), 8000, 'Byt namn'));
    const field = await until(() => document.querySelector('dialog[open] dm-input input'), 5000, 'the dialog'); const enter = () => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const type = (v) => { field.value = v; field.dispatchEvent(new Event('input', { bubbles: true })); };
    type(''); enter(); await wait(150); assert.ok(document.querySelector('dialog[open]'), 'still open without a name');
    type('Namnprov två'); enter(); await until(() => !document.querySelector('dialog[open]'), 5000, 'the dialog closed');
    return until(async () => ((await datasets.list()).find((d) => d.id === made[0].id) || {}).name === 'Namnprov två', 5000, 'the new name');
  }), 40000);

  test('seen in the app: a note beside a tool\'s step and its error has a row of its own, and the line stays low', async (assert) => {
    const line = document.createElement('div'); line.style.cssText = 'position:fixed; left:0; top:0; width:760px;'; const hint = document.createElement('div'); hint.className = 'dm-model-hint'; line.append(hint); document.body.append(line);
    const say = (/** @type {string} */ cls, /** @type {string} */ text) => { const el = document.createElement('span'); el.className = cls; el.textContent = text; hint.append(el); return el; };
    try {
      say('dm-model-hint-tool', 'Vägmarkering'); say('dm-model-hint-step', 'Klicka på väglinjen där markeringen börjar.'); const note = say('dm-help', 'Ett av de markerade elementen kan inte bära en markering och räknas inte med.');
      say('dm-error', 'Markera först det som markeringen ska ligga på, till exempel vägens slitlager.');
      assert.ok(hint.getBoundingClientRect().height < 90, 'height ' + hint.getBoundingClientRect().height); assert.ok(note.getBoundingClientRect().width > 200, 'the note is read: ' + note.getBoundingClientRect().width);
      return hint.getBoundingClientRect().height;
    } finally { line.remove(); }
  });

  test('seen in the app: a web address refused in Inhämta has the way to allow the internet beside the error, and asks again there', async (assert) => {
    const consent = D.require('platform/consent'); const before = await D.require('tests/harness').consentKept('url'); let asked = 0;
    // The test page's own yes to everything (tests/setup.js) lies above the kept answers.
    const KEY = 'dataspatium.consent'; const all = localStorage.getItem(KEY); localStorage.removeItem(KEY);
    try {
      await consent.set('url', 'denied');
      return await withApp(async () => [], async ({ shell, q }) => {
        consent.setAsker(async () => { asked += 1; return { allow: false, remember: false }; });
        await shell.activate('inhamta'); location.hash = '#/inhamta/url';
        const field = await until(() => { const x = q('dm-input[type="url"] input'); return x && x === document.activeElement ? x : null; }, 8000, 'the address asked for'); field.value = 'https://prov.invalid/tal.csv'; field.dispatchEvent(new Event('input', { bubbles: true })); field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        const way = await until(() => q('[data-consent-way="url"]'), 8000, 'the way on'); assert.equal(asked, 0, 'the kept answer holds'); press(way);
        await until(() => asked === 1, 5000, 'asked anew'); await until(() => q('[data-consent-way="url"]'), 5000, 'the way on again'); return 'ok';
      });
    } finally { consent.setAsker(null); await consent.set('url', before); if (all !== null) localStorage.setItem(KEY, all); }
  }, 40000);
})();

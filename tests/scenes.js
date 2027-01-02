// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The scenes of the app's pictures (tests/scenes.html, tools/take_pictures.py; the commit message word [bilder] runs them on GitHub).
 * A scene is a name and either
 *   - `run`, an async function that builds made-up data with the tests' fixtures, drives the interface with the helpers `s` and calls
 *     `s.shot(label)` at each state worth a picture, or
 *   - `take`, a test of the suite that already drives the interface there: `[file, part of the test's name]`, with `at`, the points
 *     where a picture is taken: `[label, text]` just before the line of the test that has the text, or `[label]` alone at the test's
 *     end, before it cleans up; a third item is code run in the test before the picture, a fourth what to
 *     bring into view there instead of `show`. The test ends at its last picture. `first`
 *     names tests of the file that must have run before it.
 * `show` is a selector to bring into view, with the inspector opened in the narrow window when it stands there. A picture waits for the
 * driver, which takes it in both sizes and themes and measures it (`audit`). Only made-up data, and nothing from the net.
 */
(function () {
  'use strict';
  const D = /** @type {any} */ (globalThis).Dataspatium;
  D.define('tests/scenes', ['tests/harness'], (harness) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const q = (sel) => /** @type {any} */ (document.querySelector(sel));
    const all = (sel) => /** @type {any[]} */ (Array.from(document.querySelectorAll(sel)));
    /** @type {{scene: string, picture: any, step: string, errors: string[], done: boolean}} */
    const state = { scene: '', picture: null, step: '', errors: [], done: false };
    let go = () => {};
    /** The inspector as it stood in the wide window when the picture was asked for: narrow, the app itself makes it a sheet. @type {string|null} */ let wideRight = null;
    /** The button whose menu was open when the picture was asked for. @type {HTMLElement|null} */ let menuOf = null;
    /** Thrown in a test taken as a scene after its last picture, so that it cleans up and ends there. */
    const ENOUGH = { message: 'the last picture is taken' };
    const say = (err) => String((err && err.message) || err).slice(0, 600);

    async function until(fn, label = 'something', ms = 30000) {
      const t0 = performance.now(); state.step = label;
      for (;;) {
        let v = null; try { v = await fn(); } catch (_e) { v = null; }
        if (v) return v;
        if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label);
        await wait(60);
      }
    }
    /**
     * A test's app stands in a box of a fixed size, sometimes beside the window, a card alone on the page: the first fills the window,
     * the second gets a margin. The reminder of a backup never made is no part of a view.
     */
    function fill() {
      const reminder = D.require('ui/i18n').t('backup.due.never'); for (const el of all('.dm-toast')) if (el.textContent.includes(reminder)) el.remove();
      for (const el of /** @type {HTMLElement[]} */ (Array.from(document.body.children))) {
        if (el.matches('script, dialog, #app:empty, .dm-toasts, .dm-tooltip')) continue;
        if (el.querySelector(':scope > .dm-shell')) { if (el.id !== 'app') Object.assign(el.style, { position: 'fixed', left: '0', top: '0', width: '100vw', height: '100vh' }); } else if (el.offsetWidth > 50 && el.getBoundingClientRect().right <= 0) Object.assign(el.style, { left: '0', maxWidth: '100vw', background: 'var(--dm-bg)' }); else if (!el.closest('#app') && getComputedStyle(el).position === 'static' && !q('.dm-shell')) { el.style.margin = '16px'; el.style.maxWidth = '720px'; }
      }
    }
    /** Hands a state to the driver and waits until its pictures are taken. @param {string} label @param {{show?: string, before?: () => any, after?: () => any}} [o] after: when it has been brought into view */
    async function shot(label, o = {}) {
      fill(); await wait(500); const shell = q('.dm-shell'); menuOf = q(':is([aria-haspopup="menu"], [aria-haspopup="dialog"])[aria-expanded="true"]'); wideRight = shell && innerWidth >= 1100 ? (shell.getAttribute('data-right') === 'closed' ? 'closed' : 'open') : null;
      await new Promise((resolve) => { go = () => { go = () => {}; state.picture = null; resolve(null); }; state.picture = Object.assign({ label }, { o }); });
    }
    /** Called by the driver after each change of size and theme. @param {string} theme */
    async function ready(theme) {
      const o = state.picture ? state.picture.o : {};
      D.require('ui/theme').set(theme);
      await wait(700);
      try {
        // A menu closes when the window is given another size, as it should: the one in the picture is opened again (P-3188). A panel under its button stays open, and is let be.
        if (menuOf && menuOf.isConnected && menuOf.getAttribute('aria-expanded') !== 'true') { menuOf.click(); await wait(300); }
        if (o.before) await o.before();
        const at = o.show ? q(o.show) : null; const inside = !!at && !!at.closest('.dm-right'); const shell = q('.dm-shell');
        // Narrow, the inspector is a sheet over the view: open only when what is shown stands in it.
        if (shell && innerWidth < 1100) { shell.setAttribute('data-right', inside ? 'sheet' : 'closed'); await wait(400); } else if (shell) {
          if (wideRight !== null || inside) shell.setAttribute('data-right', inside ? 'open' : /** @type {string} */ (wideRight)); await wait(200);
        }
        if (at) {
          for (let d = at.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
          at.scrollIntoView({ block: 'start' });
          // What the app cuts off is not scrolled by a person: the browser does it to bring the place to the top.
          for (let e = at.parentElement; e; e = e.parentElement) if (e.scrollTop && /hidden|clip/.test(getComputedStyle(e).overflowY)) e.scrollTop = 0;
          if (o.after) await o.after();
        }
      } catch (err) { state.errors.push('before the picture: ' + say(err)); }
      await document.fonts.ready; await wait(300);
    }
    function press(x) { const el = typeof x === 'string' ? q(x) : x; if (!el) throw new Error('no ' + x); (el.querySelector('button') || el).click(); }
    async function set(sel, value) {
      const el = await until(() => q(sel), sel, 10000); if (typeof value === 'boolean') el.checked = value; else el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); await wait(300);
    }

    // ---- what a scene's own function gets ----
    const s = {
      D, q, all, wait, until, press, set, shot,
      /** A page the app has made, opened by the driver as a file of its own. @param {string} label @param {string} html @param {string} check what must hold there, as an expression
       * @param {{files?: Record<string, Uint8Array>, hash?: string}} [folder] a website of several files, put beside each other as when it is unpacked, and where in it to open */
      page: (label, html, check, folder = {}) => new Promise((resolve) => { go = () => { go = () => {}; state.picture = null; resolve(null); }; const b64 = (b) => { let x = ''; for (let i = 0; i < b.length; i += 30000) x += String.fromCharCode(...b.subarray(i, i + 30000)); return btoa(x); }; state.picture = { label, page: { html, check, hash: folder.hash || '', files: Object.fromEntries(Object.entries(folder.files || {}).map(([k, v]) => [k, b64(v)])) } }; }),
      /** The app in the whole window. */
      async app() { if (!D.shell || !q('#app > .dm-shell')) { await D.require('app').start(q('#app')); await wait(400); } return D.shell; },
      button(re, root = 'body') { const b = all(root + ' dm-button').find((x) => re.test(x.textContent.trim()) && x.getBoundingClientRect().width); if (!b) throw new Error('no button ' + re); press(b); },
      async listed(id) { await until(() => D.shell.store.get().datasets.some((d) => d.id === id), 'the dataset in the list'); },
      async model(text, name) { await s.app(); const ds = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); await s.listed(ds.id); return ds; },
      async file(name, text, title) { await s.app(); const ds = await D.require('io/import').run(new File([text], name), {}, null, title); await s.listed(ds.id); return ds; },
      house: () => s.model(D.require('tests/house-fixture').house().text, 'Kvarnen A-modell'),
      drawn: (o = {}) => s.model(D.require('tests/fixtures/drawing-house').ifcText(o), 'Kvarnen A-modell'),
      async table() {
        const rows = [['Rum', 'Våning', 'Area m²', 'Antal personer', 'Inflyttning', 'Anmärkning']]; const names = ['Kök', 'Vardagsrum', 'Sovrum', 'Hall', 'Badrum', 'Kontor', 'Förråd', 'Mötesrum'];
        for (let i = 0; i < 64; i++) rows.push([names[i % 8] + ' ' + (101 + i), 'Plan ' + (1 + Math.floor(i / 16)), String(6 + (i * 7) % 31) + ',5', String(i % 9), '2026-0' + (1 + i % 9) + '-15', i % 5 ? '' : 'Väntar på besked om golvvärme och ny innervägg']);
        return s.file('rum.csv', rows.map((r) => r.join(';')).join('\n'), 'Rumsförteckning Kvarnen');
      },
      async plan() {
        await s.app(); const plan = await D.ensure(['plan'], () => D.require('data/plan'));
        const box = (x, y, w, h) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]] });
        const rows = [
          { objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP 1', geometri: box(15.2, 59.27, 0.02, 0.02) },
          { objektid: 'b', objekttyp: 'anvandning', beteckning: 'B', formulering: 'Bostäder', anvandningsform: 'Kvartersmark', farg: 'gul', geometri: box(15.2, 59.27, 0.01, 0.02) },
          { objektid: 'g', objekttyp: 'anvandning', beteckning: 'GATA', formulering: 'Gata', anvandningsform: 'Allmän plats', geometri: box(15.21, 59.27, 0.01, 0.02) },
          { objektid: 'h1', objekttyp: 'egenskap', beteckning: 'h1', formulering: 'Högsta nockhöjd är 12 meter', kategori: 'Höjd på byggnadsverk', underkategori: 'Högsta höjd på byggnadsverk', varde: '12', vardetyp: 'max', enhet: 'meter', geometri: box(15.202, 59.2715, 0.003, 0.003) },
          { objektid: 'p', objekttyp: 'egenskap', formulering: 'Marken får inte förses med byggnad', kategori: 'Begränsning av markens bebyggande', geometri: box(15.2005, 59.287, 0.002, 0.002) },
        ];
        const ds = await D.require('data/datasets').create({ name: 'Detaljplan för Kvarnen', kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows(rows.map((r, i) => Object.assign({}, r, { ordning: i })), plan.DP_COLUMNS) });
        const hd = await D.require('data/datasets').ensureOpen(ds.id); hd.meta.plan = Object.assign({}, hd.meta.plan, { slag: 'detaljplan', beteckning: 'DP 1', namn: 'Detaljplan för Kvarnen', crs: 'EPSG:3006', status: 'samråd' });
        await hd.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['plan', JSON.stringify(hd.meta.plan)]); await D.require('data/datasets').save(ds.id);
        D.shell.store.set({ datasets: await D.require('data/datasets').list('all') }); return ds;
      },
      /** A mode, with a dataset chosen; `check` is one of a model's checks in Kontrollera (tests/open-check). */
      async mode(id, ds, check) { if (ds) D.shell.store.set({ selectedId: ds.id }); await D.shell.activate(id); await wait(1800); if (check) { await until(() => D.require('tests/open-check').step(document, check), 'the check ' + check); await wait(300); } },
      /** The model in Bearbeta, with `ids` marked when given. */
      async open(ds, ids) {
        if (ids) D.shell.store.set({ openElement: { datasetId: ds.id, id: ids[0], ids } }); else D.shell.store.set({ selectedId: ds.id });
        await D.shell.activate('hantera'); await wait(200); await D.shell.activate('bearbeta'); await until(() => q('[data-model-frame] .dm-model-host canvas'), 'the model drawn', 60000); await wait(1500);
      },
      /** The model in Rita, where it is changed, with `ids` marked when given. */
      async draw(ds, ids) {
        await s.open(ds, ids); if (ids) D.shell.store.set({ openElement: { datasetId: ds.id, id: ids[0], ids } });
        await D.shell.activate('rita'); await until(() => D.shell.store.get().mode === 'rita' && q('[data-model-frame] .dm-model-host canvas'), 'the model in Rita', 60000); await wait(1500);
      },
      /** An entry of a menu over the model: build, modify or measure. */
      async menu(group, id) {
        const m = await until(() => q(`[data-model-tools-group="${group}"]`), 'the menu ' + group); const items = m.items().flatMap((x) => [x].concat(x.items || [])); const it = items.find((x) => x.id === id);
        if (!it || !it.onSelect) throw new Error('no entry ' + id + ' among ' + items.map((x) => x.id).join(' ')); it.onSelect(); await wait(500);
      },
      /** Förteckning in Analysera with one of the app's lists, of a model a test has made. @param {string} id @param {string} template */
      async schedule(id, template) {
        await s.app(); D.shell.store.set({ datasets: await D.require('data/datasets').list('all') }); D.shell.store.set({ selectedId: id, openModelTool: { datasetId: id, tool: 'schedule' } }); if (D.shell.store.get().mode !== 'analysera') await D.shell.activate('analysera');
        await until(() => { const x = q('[data-schedule-definition]'); return q('[data-model-result="schedule"]') && x && x.cm; }, 'the schedule', 60000); await set('[data-schedule-template]', template); await wait(1500);
      },
      /** The tool Luftflöde, or another of the installations', in Analysera on a model a test has made. @param {string} id @param {string} [tool] @param {string} [ready] what is there when it is drawn */
      async air(id, tool = 'air', ready = '[data-air-counts]') {
        await s.app(); D.shell.store.set({ datasets: await D.require('data/datasets').list('all') }); D.shell.store.set({ selectedId: id, openModelTool: { datasetId: id, tool } }); if (D.shell.store.get().mode !== 'analysera') await D.shell.activate('analysera');
        await until(() => q(ready), 'the installation\'s tool', 60000); await wait(500);
      },
      /** A check in Kontrollera run on a model a test has made: the clashes, or the network's card. @param {string} id @param {'clash'|'network'} which */
      async check(id, which) {
        await s.app(); D.shell.store.set({ datasets: await D.require('data/datasets').list('all') });
        if (which === 'network') await s.mode('kontrollera', { id }, 'network'); else { D.shell.store.set({ selectedId: id, openModelTool: { datasetId: id, tool: 'clash' } }); await D.shell.activate('kontrollera'); }
        await until(() => q(`[data-${which}-run]`), 'the button'); press(`[data-${which}-run]`); await until(() => q(which === 'clash' ? '[data-clash-result]' : '[data-network-counts]'), 'the result', 60000); await wait(500);
      },
      /** In a test with a server's layers: a model of its own in the app, five metres from the layer's edge, with the first of them under its storey. */
      async servedLayer() {
        const [E, N] = D.require('data/geo').wgs84ToSweref(17.0001, 59.05).map((v) => Math.round(v * 1000) / 1000); await s.open(await s.drawn({ style: true, map: [E, N] })); await storey();
        const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; view.map.getView().setResolution(view.map.getView().getResolution() * 2);
        const add = await until(() => { const x = q('[data-model-plan-layer-add]'); return x && x.options.some((o) => o.label.startsWith('Plan')) && x; }, 'the server\'s layers'); await set('[data-model-plan-layer-add]', add.options.find((o) => o.label.startsWith('Plan')).value);
        await until(() => q('[data-model-plan-layer-version]'), 'the layer\'s versions'); await wait(500);
      },
      ids: (text, cls) => Array.from(text.matchAll(new RegExp('^#(\\d+)\\s*=\\s*' + cls + '\\w*\\(', 'gm')), (m) => Number(m[1])),
    };
    const MODES = ['inhamta', 'hantera', 'soka', 'rita', 'bearbeta', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela'];
    const modes = (name, make) => ({ name, async run() { await s.app(); const ds = make ? await make() : null; for (const m of MODES) { try { await s.mode(m, ds); } catch (err) { state.errors.push(m + ': ' + say(err)); } await shot(m); } } });
    /** The tools' forms, each chosen in its menu. */
    const tools = (name, group, ids) => ({ name, async run() { await s.draw(await s.drawn({ style: true })); for (const id of ids) { try { await s.menu(group, id); await shot(id, { show: '.dm-right [data-model-tools-build], .dm-right [data-any-class]' }); } catch (err) { state.errors.push(id + ': ' + say(err)); } } } });

    /** In a test that has made a PDF (`blob`): its first page drawn, by the app's own reader. */
    const PDF_PAGE = "{ const reader = await D.ensure(['pdf'], () => D.require('engines/pdf')); const page = document.createElement('canvas'); document.body.appendChild(page); await reader.render(await reader.open(new Uint8Array(await blob.arrayBuffer())), 1, page, { width: Math.min(innerWidth, 740) }); }";

    /** In a test of a server's containers: the dialog asked for is there. @param {string} kind */
    const serverDialog = (kind) => `await waitFor(() => document.querySelector('dialog[open] [data-server-dialog="${kind}"]'), 8000, 'the dialog'); await wait(300);`;

    /** @type {any[]} */
    const SCENES = [
      modes('lagen-tomma'), modes('lagen-modell', () => s.house()), modes('lagen-tabell', () => s.table()), modes('lagen-plan', () => s.plan()),
      // The inspector of a plan, a map and map layers, with nothing chosen and with what was clicked on the map (P-3194).
      { name: 'lista-hoger', async run() {
        const click = async (/** @type {string} */ sel, /** @type {number[]} */ at) => {
          const el = q('.dm-center ' + sel); const map = el._dmMap || el._dmPlan.map; const ol = await D.require('viz/ol').ensure();
          await D.require('tests/ol-helpers').clickAt({ handle: { map, toMap: (/** @type {number[]} */ p) => ol.proj.fromLonLat(p, map.getView().getProjection()) } }, at); await wait(800);
        };
        const both = async (/** @type {string} */ name, /** @type {any} */ ds, /** @type {string} */ sel, /** @type {number[]} */ at, /** @type {string} */ chosen) => {
          await s.mode('bearbeta', ds); await until(() => { const el = q('.dm-center ' + sel); const map = el && (el._dmMap || (el._dmPlan && el._dmPlan.map)); return map && map.getSize() && q('.dm-right [data-ai-section]'); }, name); await wait(1500);
          await shot(name + '-inget-valt'); await click(sel, at); await until(() => q('.dm-right ' + chosen), 'what was clicked'); await shot(name + '-valt');
        };
        const box = (x, y, d) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });
        await both('detaljplan', await s.plan(), '.dm-plan-view', [15.205, 59.283], '[data-plan-selected]');
        const map = await D.require('data/datasets').create({ name: 'Lekplatser i Kvarnen', columns: ['namn', 'skick', 'geometri'].map((name) => ({ name, type: 'text' })), rows: [['Parken', 'gott', box(15.2, 59.27, 0.01)], ['Torget', 'slitet', box(15.22, 59.27, 0.01)]] });
        await s.listed(map.id); await both('karta', map, '.dm-map-view', [15.205, 59.275], '[data-pane-section="selected"]');
        const facts = JSON.stringify({ byggar: 1962, material: 'tegel', vaningar: 2 }); const columns = ['lager', 'fil', 'objektid', 'geometrityp', 'geometri', 'egenskaper', 'ordning'].map((name) => ({ name, type: name === 'ordning' ? 'integer' : 'text' }));
        const layers = await D.require('data/dataset-files').createDataset({ name: 'Byggnader i Kvarnen', kind: 'layers', columns, rows: [['hus', 'hus.gpkg', '1', 'POLYGON', box(15.2, 59.27, 0.01), facts, 0], ['hus', 'hus.gpkg', '2', 'POLYGON', box(15.22, 59.27, 0.01), facts, 1]],
          meta: { layers: { filer: ['hus.gpkg'], lager: [{ namn: 'hus', fil: 'hus.gpkg', geometrityp: 'POLYGON', antal: 2, crs: 'EPSG:3006' }] } } });
        await s.listed(layers.id); await both('kartlager', layers, '.dm-layers-view', [15.205, 59.275], '[data-pane-section="selected"]');
      } },
      // The inspector of a table and of a document, with nothing chosen and with a column and a paragraph (P-3257).
      { name: 'slag-hoger', async run() {
        const table = await s.table(); await s.mode('bearbeta', table); await until(() => all('.dm-center dm-table .dm-th').length > 3, 'the table'); await shot('tabell-inget-valt');
        all('.dm-center dm-table .dm-th').find((x) => x.textContent.includes('Area')).click(); await until(() => q('.dm-right [data-pane-section="quick"]'), 'the column'); await shot('tabell-valt');
        const texts = ['Planens syfte är att pröva bostäder vid ån.', 'Ny bebyggelse ska anpassas till kvarnen och dess gårdsmiljö.', 'Dagvatten ska tas om hand inom kvarteret.', 'Gatan ska ha gångbana på båda sidor.'];
        const doc = await D.require('data/datasets').create({ name: 'Handlingar för Kvarnen', kind: 'document', columns: [['dokument', 'text'], ['sida', 'integer'], ['stycke', 'integer'], ['typ', 'text'], ['text', 'text']].map(([name, type]) => ({ name, type })),
          rows: [...texts.map((x, i) => ['planbeskrivning.pdf', 1, i + 1, 'text', x]), ['protokoll.txt', 1, 1, 'text', 'Mötet öppnades klockan nio.']] });
        await s.listed(doc.id); await s.mode('bearbeta', doc); await until(() => all('.dm-center .dm-document-text p').length > 2, 'the document'); await shot('dokument-inget-valt');
        all('.dm-center .dm-document-text p')[1].click(); await until(() => q('.dm-right [data-pane-section="paragraph"]'), 'the paragraph'); await shot('dokument-valt');
      } },
      // The tasks measured by tests/task-cost.js, pictured before every step as a person meets it.
      ...['summa', 'dorr', 'hus', 'excel', 'tillbaka', 'diagram', 'mangd', 'krock', 'version', 'ritning', 'satt', 'vagg', 'ratta', 'medel', 'medel1', 'koppla', 'karta', 'tomt', 'sok', 'visa', 'klimat', 'arende'].map((id) => ({ name: 'matt-' + id, async run() { const cost = D.require('tests/task-cost'); let n = 0; await cost.measure(cost.TASKS.find((/** @type {any} */ x) => x.id === id), { before: (/** @type {string} */ label) => shot(`${++n}-${label.toLowerCase().replace(/[åä]/g, 'a').replace(/ö/g, 'o').replace(/[^a-z0-9]+/g, '-')}`) }); } })),
      // A detailed plan as a website: what holds at a place, what changed, and the dialogs that make it.
      { name: 'dpwebb-sida', async run() {
        await D.ensure(['planweb', 'bearbeta'], () => null); const kit = D.require('tests/fixtures/plan-web-plan'); const web = D.require('docgen/plan-web'); const was = await web.gather((await kit.make('Kvarnen samråd')).id);
        const model = await web.gather((await kit.make('Kvarnen', { later: true, facts: { syfte: 'Syftet är att pröva bostäder vid ån.' } })).id); await D.require('docgen/plan-web-detail').describe(model, { name: 'Planbeskrivning.docx', bytes: await D.require('tests/fixtures/word-file').dp() });
        const w = D.require('tests/fixtures/word-file'); const old = await D.require('docgen/word-html').read(await w.docx([w.h(1, 'Planens syfte'), w.p('Syftet är att pröva kontor och bostäder.'), w.h(1, 'Planeringsförutsättningar'), w.h(2, 'Buller'), w.p('Vägen hörs lite.'), w.h(1, 'Kostnader'), w.p('Kommunen betalar gatan.')].join('')));
        model.other = { rows: was.rows, crs: was.crs, label: 'Samråd 2026', doc: old }; const made = await web.build(model, { heading: 'Detaljplan för Kvarnen', publisher: 'Testköpings kommun', stage: 'granskning', from: '2026-01-01', till: '2099-01-01', comments: 'https://e.example.se/svar' }, {});
        const drawn = "!!document.querySelector('.planlager canvas') && document.querySelector('#kartyta').dmMap.getLayers().getArray().some((l) => l.getSource().getFeatures && l.getSource().getFeatures().some((f) => f.get('look')))";
        const up = "!!document.querySelector('#valt:not([hidden])') && " + drawn;
        await s.page('plats', kit.whole(made, "location.hash = '#plats/59.271,15.2008'"), up); await s.page('hela', kit.whole(made), drawn);
        await s.page('andringar', kit.whole(made, "document.querySelector('[data-andring=alla]').click(); document.getElementById('andringar').scrollIntoView()"), drawn); await s.page('lista', kit.whole(made, "document.getElementById('omraden').scrollIntoView(); document.querySelector('.omraden details').open = true"), drawn);
        await s.page('text', kit.whole(made, "const e = Array.from(document.querySelectorAll('#andringar details')); e.forEach((x) => { x.open = true; }); e[0].scrollIntoView()"), drawn);
      } },
      // A comprehensive plan's website with the land uses' letters: in the areas, and beside the small ones.
      { name: 'opwebb-bokstaver', async run() {
        await D.ensure(['planweb', 'bearbeta'], () => null); const kit = D.require('tests/fixtures/plan-web-plan'); const web = D.require('docgen/plan-web'); const plan = D.require('data/plan'); const uses = Object.keys(plan.OP_USE_COLORS).slice(0, 12);
        const box = (x, y, w, d) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + w, y], [x + w, y + d], [x, y + d], [x, y]]] }); const cap = (u) => u[0].toUpperCase() + u.slice(1);
        const rows = uses.flatMap((u, i) => [[0.018, 0.008], [0.0016, 0.0008], [0.0002, 0.0001]].map(([w, d], k) => ({ objektid: `${k}-${i}`, tema: 'markochvattenanvandning', innehallstyp: cap(u), namn: cap(u) + ' ' + (k + 1), geometrityp: 'Polygon', geometri: box(15.2 + (i % 4) * 0.02 + k * 0.004, 59.3 - Math.floor(i / 4) * 0.01 - (k ? 0.03 + k * 0.002 : 0), w, d) })));
        const ds = await D.require('data/dataset-files').createDataset({ name: 'Översiktsplan för Provby', kind: 'plan', columns: plan.OP_COLUMNS, rows: rows.map((o, ordning) => plan.OP_COLUMNS.map((c) => { const v = Object.assign({ ordning }, o)[c.name]; return v === undefined ? null : v; })), meta: { plan: { slag: 'oversiktsplan', namn: 'Översiktsplan för Provby', crs: 'EPSG:3006' } } });
        const made = await web.build(await web.gather(ds.id), { heading: 'Översiktsplan för Provby', publisher: 'Provby kommun', stage: 'arbete', letters: true }, {}); const up = "document.querySelector('#kartyta').dmMap.getLayers().getArray().some((l) => l.getSource().getFeatures && l.getSource().getFeatures().some((f) => f.get('code')))";
        await s.page('hela', kit.whole(made), up); await s.page('papper', new TextDecoder().decode(made.entries['index.html']), up + " && !!document.querySelector('#valt:not([hidden])')", { files: made.entries, hash: '#omrade/0-0' });
      } },
      // A comprehensive plan's website read and searched, on a made background, and as a phone shows it (P-1729–P-1738).
      { name: 'opwebb-lasa', widths: [390], async run() {
        await D.ensure(['planweb', 'bearbeta'], () => null); const kit = D.require('tests/fixtures/plan-web-plan'); const made = await kit.reading({ chapters: { 'Mark och vatten': ['markochvattenanvandning'], Hänsyn: ['riksintressen', 'klimatrelateradrisk'] } }); const lettered = await kit.reading({ letters: true }); const up = "!!document.querySelector('.planlager canvas')";
        const show = (label, js, check, hash = '', of = made) => s.page(label, new TextDecoder().decode(of.entries['index.html']), up + check, { files: kit.site(of, js), hash });
        await show('start', '', ''); await show('avsnitt', '', " && !!document.querySelector('article.vald')", '#avsnitt/op_kajen');
        await show('namn', "setTimeout(() => document.querySelector('article.vald .omradeslank').click(), 900)", " && document.querySelector('#kartsvar').textContent !== ''", '#avsnitt/op_kajen');
        await show('sok', "const f = document.querySelector('#sokord'); f.value = 'lindar'; f.dispatchEvent(new Event('input')); setTimeout(() => { document.querySelectorAll('#traffar a')[1].click(); }, 600)", " && !!document.querySelector('mark.traff')");
        await show('innehall', "const f = document.querySelector('#sokord'); f.value = 'hamn'; f.dispatchEvent(new Event('input')); addEventListener('resize', () => setTimeout(() => document.querySelector('#oppnainnehall').click(), 100))", " && !!document.querySelector('#traffar li')");
        await show('flera', "setTimeout(() => { for (const b of document.querySelectorAll('[data-lager]')) if (!b.checked) b.click(); const m = document.querySelector('#kartyta').dmMap; m.renderSync(); const c = ol.proj.fromLonLat([15.208, 59.277]); m.dispatchEvent({ type: 'singleclick', pixel: m.getPixelFromCoordinate(c), coordinate: c }); m.dispatchEvent({ type: 'pointermove', pixel: m.getPixelFromCoordinate(ol.proj.fromLonLat([15.24, 59.276])), dragging: false }); }, 900)", " && !!document.querySelector('.traffad')", '', lettered);
        await show('omrade', "setTimeout(() => document.querySelector('.ol-viewport').dispatchEvent(new WheelEvent('wheel', { deltaY: 5, bubbles: true })), 900)", " && !!document.querySelector('#valt:not([hidden])')", '#omrade/a-2');
        await show('amnen', "setTimeout(() => { const g = document.querySelector('#grans'); for (let i = 0; i < 4; i++) g.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' })); for (let i = 0; i < 2; i++) document.querySelector('[data-storlek=\"1\"]').click(); document.querySelector('[data-lager]').click(); }, 1500)", " && !document.querySelector('#amnenigen').hidden", '#avsnitt/op_kultur');
      } },
      // What is taken out of the plan's Word files before they go along, and one that stays behind (P-1704).
      { name: 'opwebb-dialog', async run() {
        await s.app(); await D.ensure(['planweb'], () => null); const kit = D.require('tests/fixtures/word-file'); const clean = D.require('docgen/word-clean').clean; const dialog = D.require('ui/share/plan-web'); const plan = { slag: 'oversiktsplan', namn: 'Översiktsplan för Provby', kommun: 'Provby', status: 'Samråd' };
        const files = [{ name: 'Planbeskrivning.docx', found: 1, got: await clean(await kit.marked()) }, { name: 'Bilaga.docx', found: 0, got: await clean(await kit.dp()) }, { name: 'Utredning.docx', found: 0, got: await clean(await kit.marked((p) => { p['word/vbaProject.bin'] = 'x'; })) }];
        void dialog.ask({ ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast, dialog: D.require('ui/overlays').dialog }, services: {} }, { id: 'x', name: plan.namn, plan }, { settings: dialog.start({}, plan), address: '', report: { bare: 0, skipped: 0, pictures: 0, unlinked: 0, areas: 3, missing: [] }, found: 0, masked: false, names: true, files });
        await until(() => q('[data-planweb-files]'), 'the dialog'); for (let el = q('[data-planweb-files]').parentElement; el; el = el.parentElement) if ('open' in el && !el.open && !/dialog/i.test(el.localName)) el.open = true; await shot('filerna', { show: '[data-planweb-files]' });
      } },
      // The Word files on their way to outsiders, as cleaned copies and as they are (P-1708).
      { name: 'granska-word', async run() {
        await s.app(); const kit = D.require('tests/fixtures/word-file'); await D.ensure(['share', 'import'], () => null); const ds = await D.require('io/import').runFiles([new File([await kit.marked()], 'Planbeskrivning.docx'), new File([await kit.marked((p) => { p['word/vbaProject.bin'] = 'x'; })], 'Utredning.docx'), new File([await kit.odt()], 'Bullerutredning.odt'), new File([kit.notedPdf()], 'Karta.pdf')], { format: 'documents' }, 'Handlingar till Kvarnen');
        void D.require('ui/share/review').review({ ui: { dialog: D.require('ui/overlays').dialog }, store: { get: () => ({ datasets: [{ id: ds.id, name: ds.name }], trash: [] }) } }, [ds.id], { to: { kind: 'menu' } }); await until(() => q('[data-review-words]'), 'the review'); await shot('rensade', { show: '[data-review-words]' });
        const sel = q('[data-review-words] dm-select'); sel.value = 'asis'; sel.dispatchEvent(new Event('change')); await shot('som-de-ar', { show: '[data-review-words]' });
      } },
      // All the plans in one map: far off with the names, near, a place that two plans cover, and the choice of plans.
      { name: 'dpwebb-alla', async run() {
        await D.ensure(['planweb', 'bearbeta'], () => null); const kit = D.require('tests/fixtures/plan-web-plan'); const detail = D.require('docgen/plan-web-detail'); const facts = (id, namn) => ({ objektid: id, namn, syfte: 'Syftet är att pröva bostäder.' }); const list = [];
        for (const [name, o] of /** @type {any[]} */ ([['Kvarnen', { status: 'Laga kraft', facts: facts('dp-1', 'Detaljplan för Kvarnen') }], ['Ån', { status: 'Samråd', shift: [0.003, 0], prefix: 'x-', facts: facts('x-dp-1', 'Förslag till detaljplan för Ån') }], ['Hamnen', { status: 'Antagen', shift: [0.022, 0.009], prefix: 'y-', facts: facts('y-dp-1', 'Detaljplan för Hamnen, etapp 2') }]])) list.push({ model: await detail.gather((await kit.make(name, o)).id), site: name === 'Kvarnen' ? 'https://e.example.se/kvarnen/' : '' });
        const made = await D.require('docgen/plan-web').build(D.require('docgen/plan-web-many').join(list, { kommun: 'Testköping' }), { publisher: 'Testköpings kommun', stage: 'sammanstallning', day: '2026-12-23' }); const up = "!!document.querySelector('.planlager canvas')";
        await s.page('hela', kit.whole(made), up); await s.page('langt-ifran', kit.whole(made, "document.querySelector('.teckenforklaring').open = true"), up); await s.page('plats', kit.whole(made, "location.hash = '#plats/59.271,15.2035'"), "document.querySelectorAll('#valt li').length > 4"); await s.page('planens-sida', kit.beside(made, 'planer/kvarnen.html'), "!!document.querySelector('.omraden')"); await s.page('lista', kit.whole(made, "location.hash = '#plan/y-dp-1'"), "!!document.querySelector('#valt:not([hidden])')");
        await s.app(); const all = await D.require('data/datasets').list(); const m = D.require('ui/share/plan-web-many'); void m.pick({ ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast, dialog: D.require('ui/overlays').dialog } }, m.candidates(all)); await until(() => q('[data-planmany]'), 'the dialog'); await shot('val');
      } },
      { name: 'dpwebb3d-sida', async run() {
        // The plan's heights in 3D with a house tried against them, on a made ground that rises to the east, from file:// as its own files.
        await D.ensure(['planweb3d', 'bearbeta'], () => null); const kit = D.require('tests/fixtures/plan-web-plan'); const web = D.require('docgen/plan-web'); const room = D.require('docgen/plan-web-3d'); const settings = { heading: 'Detaljplan för Kvarnen', publisher: 'Testköpings kommun', stage: 'granskning', from: '2026-01-01', till: '2099-01-01' };
        const model = await web.gather((await kit.make('Kvarnen', { more: kit.heights(), facts: { syfte: 'Syftet är att pröva bostäder vid ån.' } })).id); await room.gather(model, { groundAt: (lon) => 40 + (lon - kit.X) * 1200 });
        const ds = await s.model(kit.houseText(43.5), 'Huset'); await room.building(model, ds.id, []); const made = await web.build(model, settings, {}); const files = { files: made.entries }; const html = new TextDecoder().decode(made.entries['index.html']);
        const up = (more) => `(() => { const b = document.getElementById('rum-oppna'); if (!b) return false; if (!window.dmRum) { if (!b.disabled) b.click(); return false; } ${more} return !!document.querySelector('#rumyta canvas'); })()`; const see = (id) => `(window.onresize = () => document.getElementById('${id}').scrollIntoView({ block: 'start' }))();`;
        await s.page('kropparna', html, up(see('tredim')), files); await s.page('vald', html, up(`if (!dmRum.viewer.marked.length) document.querySelector('[data-rum-mark]').click(); ${see('rum')}`), files); await s.page('provningen', html, up(see('provning')), files);
        const flat = await web.gather((await kit.make('Kvarnen utan mark', { more: kit.heights() })).id); await room.gather(flat, {}); const bare = await web.build(flat, settings, {}); await s.page('utan-mark', new TextDecoder().decode(bare.entries['index.html']), up(see('tredim')), { files: bare.entries });
      } },
      { name: 'dpwebb-dialog', async run() {
        await s.app(); const kit = D.require('tests/fixtures/plan-web-plan'); const was = await kit.make('Kvarnen samråd'); const ds = await kit.make('Detaljplan för Kvarnen', { later: true }); const summary = await D.require('data/datasets').get(ds.id);
        const paper = await D.ensure(['planweb'], () => D.require('ui/share/plan-web-papers')); const house = await D.require('data/datasets').get((await s.model(kit.houseText(43.5), 'Huset')).id); void paper.ask({ ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast, dialog: D.require('ui/overlays').dialog }, services: {}, store: { get: () => ({ datasets: [was, summary, house] }) } }, summary, { stage: 'granskning', papers: { building: house.id, states: { grundkarta: 'none', program: 'url' } } });
        await until(() => q('[data-planpapers]'), 'the dialog'); await shot('handlingar');
      } },
      // The requirements the app does not try, or tries only in part, for a comprehensive plan and for a detailed one.
      { name: 'natspec-krav', async run() {
        await s.app(); await D.ensure(['ngp', 'bearbeta'], () => null); const plan = D.require('data/plan'); const datasets = D.require('data/datasets'); const ctx = { ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast, dialog: D.require('ui/overlays').dialog }, shell: { log() {} }, store: { get: () => ({ datasets: [], trash: [] }) }, services: { datasets, files: {} } };
        const row = { objektid: 'u-1', tema: 'markochvattenanvandning', innehallstyp: 'Bostäder', namn: 'Bostäder vid ån', ordning: 0, geometri: JSON.stringify({ type: 'Polygon', coordinates: [[[15.2, 59.27], [15.21, 59.27], [15.21, 59.275], [15.2, 59.275], [15.2, 59.27]]] }) };
        const op = await D.require('data/dataset-files').createDataset({ name: 'Översiktsplan för Provby', kind: 'plan', columns: plan.OP_COLUMNS, rows: [plan.OP_COLUMNS.map((c) => (row[c.name] === undefined ? null : row[c.name]))], meta: { plan: { slag: 'oversiktsplan', objektid: '11111111-2222-4333-8444-555555555555', namn: 'Översiktsplan för Provby', kommun: 'Testköping', kommunkod: '1880', crs: 'EPSG:3006' } } }); const dp = await D.require('tests/fixtures/plan-web-plan').make('Detaljplan för Kvarnen', { status: 'Laga kraft', facts: { objektid: '11111111-2222-4333-8444-666666666666' } });
        for (const [name, id] of [['oversiktsplan', op.id], ['detaljplan', dp.id]]) { void D.require('ui/share/ngp-dialog').open(ctx, await datasets.get(id)); await until(() => q('[data-ngpsend-untried]'), 'the requirements'); q('[data-ngpsend-untried]').open = true; await shot(name, { show: '[data-ngpsend-untried]' }); if (name === 'detaljplan') await shot('detaljplan-delvis', { show: '[data-ngpsend-partly]' }); press('.dm-dialog-actions dm-button'); await until(() => !q('[data-ngpsend]'), 'closed'); }
      } },
      // Rita with nothing to draw in, the empty paper, and a wall begun on it (P-2391).
      { name: 'borja-rita', widths: [390], async run() {
        await s.app(); D.shell.store.set({ selectedId: null }); await s.mode('rita'); await until(() => q('[data-draw-start]'), 'the question'); await shot('fragan');
        q('[data-draw-start-more]').open = true; await wait(200); await shot('fler-alternativ', { show: '[data-draw-start-more]' });
        await s.mode('rita', await s.table()); await until(() => q('[data-rita-none]'), 'with a table'); await shot('en-tabell');
        q('[data-draw-start-way="paper"]').click(); await until(() => q('[data-model-plan-begin]') && q('[data-storey-paper] canvas'), 'the paper', 60000); await wait(1500); await shot('tomt-papper');
        press('[data-model-plan-begin="wall"]'); const el = q('[data-storey-paper]'); const v = el._dmStorey; await until(() => v.tool(), 'Vägg'); await wait(600);
        for (const p of [[-2, 1], [2, 1], [2, -2]]) { const px = v.pixelOf(p); v.tool().click(px[0], px[1], {}); await wait(100); }
        await wait(800); await shot('vaggar');
      } },
      // The question about personal data the first time something is saved on a server, and the answer where the servers are listed (P-2410).
      { name: 'fraga-server', widths: [390], async run() {
        await s.app(); await D.ensure(['share', 'cde'], () => null); const connectors = D.require('api/connectors'); const privacy = D.require('data/server-privacy');
        await connectors.save({ format: 'dataspatium-api/1', id: 'scen-server', name: 'Provservern', baseUrl: 'http://127.0.0.1:8080', auth: { type: 'none' }, endpoints: [], family: { type: 'opencde' } });
        const ds = await D.require('data/datasets').create({ name: 'Medlemmar', columns: ['Namn', 'Epost', 'Ort'].map((name) => ({ name, type: 'text' })), rows: [['Anna Lind', 'anna@exempel.se', 'Byn'], ['Erik Berg', 'erik@exempel.se', 'Staden']] }); await s.listed(ds.id);
        const ctx = { store: D.shell.store, shell: D.shell, ui: { dialog: D.require('ui/overlays').dialog } }; const ask = () => D.require('ui/share/review').review(ctx, [ds.id], { server: 'scen-server' });
        void ask(); await until(() => q('[data-review-server]'), 'the question'); q('dialog[open] .dm-dialog-actions dm-button[variant="primary"] button').click(); await wait(200); await shot('forsta-gangen');
        const sel = q('[data-review-server-choice]'); sel.value = 'keep'; sel.dispatchEvent(new Event('change')); await wait(200); await shot('behall'); q('dialog[open] .dm-dialog-actions dm-button[variant="primary"] button').click(); await until(() => privacy.get('http://127.0.0.1:8080'), 'the answer');
        void ask(); await until(() => q('.dm-toast'), 'what the answer did'); await wait(300); await shot('nasta-gang');
        await s.mode('hantera'); D.shell.store.set({ selectedId: '__servers' }); await until(() => q('[data-server-answer-choice]'), 'the answer in Servrar'); await shot('servrar', { show: '[data-server-answer]' });
      } },
      { name: 'rita', async run() {
        const ds = await s.house(); await s.open(ds); await shot('knappen-i-bearbeta', { show: '[data-model-draw]' }); press('[data-model-draw]');
        await until(() => D.shell.store.get().mode === 'rita' && q('[data-model-frame] .dm-model-host canvas'), 'the model in Rita', 60000); await wait(2500); await shot('byggnaden-i-3d');
        await storey(); await shot('vaningen-i-2d'); await s.mode('rita', await s.table()); await shot('en-tabell');
        // A plan (P-1065): from Bearbeta, with an area begun, in 3D, and the area gone on with.
        const plan = await s.plan(); await s.mode('bearbeta', plan); await until(() => q('[data-plan-draw-mode]'), 'the button in the plan\'s head'); await shot('planen-i-bearbeta', { show: '[data-plan-draw-mode]' });
        press('[data-plan-draw-mode]'); await until(() => q('[data-plan-edit-bar]') && q('.dm-plan-view[data-plan-layers-drawn]'), 'the plan in Rita', 30000); await wait(1500); await shot('planen');
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'plan:3d' } })); await wait(3000); await shot('planen-i-3d');
        // A map layer of one's own (P-1066), with its button in Bearbeta and open for drawing in Rita.
        const layer = await D.require('data/layer-new').create({ name: 'Stigar vid ån', geometry: 'line' }); for (const line of [[[15.2, 59.28], [15.204, 59.282], [15.21, 59.281]], [[15.203, 59.284], [15.204, 59.282]]]) await D.require('data/layer-new').addFeature(layer.id, { type: 'LineString', coordinates: line });
        await s.mode('bearbeta', layer); await until(() => q('[data-layer-draw-mode]'), 'the button in the layer\'s head'); await wait(1500); await shot('kartlagret-i-bearbeta', { show: '[data-layer-draw-mode]' });
        press('[data-layer-draw-mode]'); await until(() => D.shell.store.get().mode === 'rita' && q('.dm-map-view canvas'), 'the layer in Rita', 30000); await wait(1500); await shot('kartlagret');
      } },
      // The law of the case's day: Regler med paragraf in December and in January, and a new office with large premises (P-366, P-368).
      { name: 'januariregler', async run() {
        const ds = await s.house(); const store = D.shell.store; await D.require('data/country').set('SE'); await D.ensure(['analysera', 'kontrollera', 'issues']);
        const dates = D.require('data/rule-dates'); const number = D.require('analysis/energy-number');
        for (const [day, law] of [['2026-12-30', 'sfs2025-974'], ['2027-01-04', 'sfs2026-746']]) {
          await dates.setDay(ds.id, day); await D.shell.activate('hantera'); store.set({ selectedId: ds.id, openCheck: { datasetId: ds.id, check: 'rules' } }); await D.shell.activate('kontrollera');
          await until(() => q(`[data-rules-works="${law}"]`), 'the law of ' + day, 60000); await shot('regler-' + day, { show: '[data-card="rules"]' });
        }
        const ops = D.require('data/ifc-ops'); const real = ops.ruleMeasuresOf; // the wheel's part, without Python
        ops.ruleMeasuresOf = async () => ({ doors: [], stairs: [], ramps: [], lifts: [], buildings: [{ guid: 'B1', label: '#12 IfcBuilding Hus', rise: 5.6, storeys: 3, lifts: 0, above: 3, below: 0, footprint: 150 }] });
        q('[data-rules-run]').click(); await until(() => q('[data-rules-rule]'), 'the rules tried', 120000);
        {
          await shot('regler-hiss-fraga', { show: '[data-rules-rule="level-lift"]' });
          for (const [key, v] of [['work', 'altered'], ['homes', 'only']]) { const x = q(`[data-rules-lift="${key}"]`); x.value = v; x.dispatchEvent(new Event('change')); }
          await shot('regler-hiss-svar', { show: '[data-rules-rule="level-lift"]' });
        }
        ops.ruleMeasuresOf = real;
        const choice = D.require('data/ruleset-choice'); await choice.choose('fire', 'se-fire-bbr'); await D.shell.activate('hantera'); store.set({ selectedId: ds.id, openCheck: { datasetId: ds.id, check: 'rules' } }); await D.shell.activate('kontrollera');
        await until(() => q('[data-rule-other]'), 'the older fire rules', 60000); await shot('regler-aldre-brand', { show: '[data-rule-other]' }); await choice.restore({});
        // The site plan of a proposal, with a roof drawn as a storey of its own.
        const part = (z0, z1, storey, kind) => { const c = [[10, 10, z0], [22, 10, z0], [22, 18, z0], [10, 18, z0], [10, 10, z1], [22, 10, z1], [22, 18, z1], [10, 18, z1]]; return { storey, kind, tris: [[0, 1, 2], [0, 2, 3], [4, 6, 5], [4, 7, 6], [0, 5, 1], [0, 4, 5], [1, 6, 2], [1, 5, 6], [2, 7, 3], [2, 6, 7], [3, 4, 0], [3, 7, 4]].flatMap((f) => f.flatMap((i) => c[i])) }; };
        const building = await D.require('data/plan-check').buildingOf([part(0, 2.8, 'Plan 1', 'IfcWall'), part(2.8, 3, 'Vind', 'IfcSlab'), { storey: 'Vind', kind: 'IfcRoof', roof: true, tris: [10, 10, 4, 22, 10, 4, 22, 14, 6.3, 10, 10, 4, 22, 14, 6.3, 10, 14, 6.3, 10, 18, 4, 10, 14, 6.3, 22, 14, 6.3, 10, 18, 4, 22, 14, 6.3, 22, 18, 4] }, part(6.3, 6.5, 'Tak', 'IfcSlab')], { toTM: (/** @type {number} */ x, /** @type {number} */ y) => [500000 + x, 6700000 + y], z0: 10 });
        const sheet = D.require('viz/plan-sheet').build(D.require('data/site-plan').sheetOf({ building, parcels: null, ground: [], plan: 'Kvarnen detaljplan', planStatus: 'Samråd', planState: 'forslag', facts: { model: ds.name, file: 'kvarnen.ifc', sha256: 'ab12cd34ef56ab78', property: 'Provby 1:1', date: '2026-12-23' } }));
        const img = document.body.appendChild(/** @type {any} */ (document.createElement('img'))); img.alt = ''; Object.assign(img.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', objectFit: 'contain', background: 'white', zIndex: '9999' }); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sheet.pages[0]); await img.decode(); await shot('situationsplan'); img.remove();
        await number.keep(ds.id, Object.assign(await number.kept(ds.id), { category: 'office', atemp: '1800', municipality: 'Stockholm' }));
        await s.mode('analysera', ds); store.set({ openModelTool: { datasetId: ds.id, tool: 'energy' } }); await D.shell.activate('analysera');
        const by = await until(() => q('[data-energy-by]'), 'Visa', 60000); by.value = 'number'; by.dispatchEvent(new Event('change'));
        await until(() => document.body.textContent.includes('1 500 m²') || document.body.textContent.includes('1,500 m²'), 'the premises', 60000); await shot('energi-lokaler');
        await dates.setDay(ds.id, ''); await D.require('data/country').set(null);
      } },
      // Germany (P-2732, P-2737): the plot's card before and after the parcels, a Bebauungsplan on the map and in its table, and the Wohnfläche. Everything made up.
      { name: 'tyskland', widths: [400], async run() {
        await s.app(); const country = D.require('data/country'); await country.set('DE'); await country.setState('HE'); const E = 475050; const N = 5524050;
        const poly = (/** @type {number[]} */ ...[x, y, w, h]) => `<gml:Polygon srsName="EPSG:25832"><gml:exterior><gml:LinearRing><gml:posList>${[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(([a, b]) => `${E + a} ${N + b}`).join(' ')}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon>`;
        const v = (/** @type {string} */ name, /** @type {any} */ value) => `<xplan:${name}>${value}</xplan:${name}>`; let n = 0; const x = (/** @type {string} */ name, /** @type {string} */ inner) => `<gml:featureMember><xplan:${name} gml:id="o${++n}">${inner}</xplan:${name}></gml:featureMember>`; const at = (/** @type {number[]} */ ...a) => v('rechtscharakter', 1000) + v('position', poly(...a));
        const plan = `<?xml version="1.0" encoding="UTF-8"?><xplan:XPlanAuszug xmlns:xplan="http://www.xplanung.de/xplangml/6/0" xmlns:gml="http://www.opengis.net/gml/3.2" gml:id="a">${x('BP_Plan', v('name', 'Am Probeweg') + v('nummer', '12') + v('raeumlicherGeltungsbereich', poly(-60, -50, 150, 120)))}`
          + x('BP_BaugebietsTeilFlaeche', at(-60, -20, 90, 90) + v('flaechenschluss', 'true') + v('GFZ', '0.8') + v('GRZ', '0.4') + v('Z', 2) + v('besondereArtDerBaulNutzung', 1200) + v('bauweise', 1000)) + x('BP_BaugebietsTeilFlaeche', at(30, -20, 60, 40) + v('flaechenschluss', 'true') + v('GRZ', '0.6') + v('Z', 3) + v('besondereArtDerBaulNutzung', 1500))
          + x('BP_UeberbaubareGrundstuecksFlaeche', at(-25, -5, 50, 25)) + x('BP_StrassenVerkehrsFlaeche', at(-60, -30, 150, 10) + v('flaechenschluss', 'true')) + x('BP_GruenFlaeche', at(30, 20, 60, 50) + v('flaechenschluss', 'true') + v('zweckbestimmung', 1000)) + '</xplan:XPlanAuszug>';
        const text = D.require('tests/house-fixture').house({ windows: true }).text; const ctx = (/#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(text) || [])[1];
        const house = await s.model(text.replace('ENDSEC;\nEND-ISO', `#90001=IFCPROJECTEDCRS('EPSG:25832',$,'ETRS89','DHHN2016','UTM','32N',$);\n#90002=IFCMAPCONVERSION(#${ctx},#90001,${E}.,${N}.,110.,1.,0.,1.);\nENDSEC;\nEND-ISO`), 'Haus am Probeweg'); const bp = await s.file('probeweg.gml', plan, null);
        const member = (/** @type {string} */ inner) => `<?xml version="1.0"?><wfs:FeatureCollection xmlns:wfs="http://www.opengis.net/wfs/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns="http://repository.gdi-de.org/schemas/adv/produkt/alkis-vereinfacht/2.0"><wfs:member>${inner}</wfs:member></wfs:FeatureCollection>`; const parcels = D.require('api/de-parcels'); const consent = D.require('platform/consent');
        D.net.virtual('tests/alkis3', (/** @type {string} */ url) => Promise.resolve({ kind: 'text', data: /Nutzung/.test(url) ? member(`<Nutzung gml:id="N"><geometrie>${poly(-20, -30, 80, 10)}</geometrie><nutzart>Straßenverkehr</nutzart></Nutzung>`) : member(`<Flurstueck gml:id="F"><gemarkung>Musterstadt</gemarkung><flur>4</flur><flstnrzae>13</flstnrzae><geometrie>${poly(-20, -20, 29.5, 50)}</geometrie><flaeche>1475</flaeche></Flurstueck>`) }));
        try {
          await s.mode('kontrollera', house, 'germany-check'); await until(() => q('[data-germany-fetch]'), 'the card'); await shot('kortet', { show: '[data-card="germany-check"]' });
          consent.setAsker(async () => 'once'); parcels.setAddress('dataspatium-asset://tests/alkis3'); press('[data-germany-fetch]'); await until(() => q('[data-germany-finding="use"]') || q('[data-germany-error]'), 'the answer', 60000);
          await shot('svaret', { show: '[data-germany-finding="use"]' }); await shot('avstanden', { show: '[data-germany-finding="distance"]' });
        } finally { parcels.setAddress(''); consent.setAsker(null); }
        await s.mode('bearbeta', bp); await wait(1500); await shot('planen');
        const names = ['Wohnzimmer', 'Abstellraum']; let r = 0; const flat = await s.model(D.require('tests/fixtures/drawing-house').ifcText({}).replace(/(=IFCSPACE\([^;]*,)'[^']*'(,\.ELEMENT\.)/g, (_a, a, b) => `${a}'${names[r++]}'${b}`), 'Wohnung');
        D.shell.store.set({ selectedId: flat.id, openModelTool: { datasetId: flat.id, tool: 'areas' } }); await D.shell.activate('analysera'); await until(() => q('[data-areas-by] option[value="living"]'), 'the choice'); await set('[data-areas-by]', 'living'); await until(() => /WoFlV/.test((q('[data-model-result="areas"]') || document.head).parentElement.textContent), 'the table', 60000);
        await shot('wohnflache', { show: '[data-areas-by]' }); await country.setState(null); await country.set(null);
      } },
      // Three houses in one model, two of them so close that they are counted as one (P-2769).
      // The approval of the commands for plans, map layers and drawings, of many steps and of code (P-2795).
      { name: 'godkannandet', async run() {
        await s.app(); D.require('data/commands'); const approve = D.require('ui/approve').approve; const data = D.require('data/datasets'); const planNew = D.require('data/plan-new');
        const take = async (label, name, args, options, show) => { const said = approve({ name }, args, options); await until(() => q(`dialog[open] [data-assistant-approve="${name}"]`), 'the approval'); await shot(label, show ? { show } : {}); q('dialog[open] .dm-dialog-actions dm-button button').click(); await said; };
        const wkt = (e, n, w, h) => `POLYGON ((${e} ${n}, ${e + w} ${n}, ${e + w} ${n + h}, ${e} ${n + h}, ${e} ${n}))`;
        const plan = await planNew.create({ name: 'Översiktsplan Kvarnen', kommunkod: '1880', description: 'Bostäder.' });
        await take('plan', 'change_plan', { dataset: plan.id, steps: [{ tool: 'add_area', theme: 'markochvattenanvandning', content_type: null, name: 'Norra ängen', precision: null, geometry_wkt: wkt(512000, 6571000, 800, 800), copy_from: null }, { tool: 'add_section', heading: 'Bostäder', text: 'Här byggs bostäder i två till tre våningar, med en park i mitten och en skola i söder.', type: null, after: null, areas: ['new-1'] }] });
        const geo = D.require('data/geo'); const at = (e) => JSON.stringify(geo.toWgs84(geo.wktToGeoJson(wkt(e, 6571000, 50, 50)), 'EPSG:3006'));
        const lay = await data.create({ name: 'Lekplatser', columns: [{ name: 'namn', type: 'text' }, { name: 'antal', type: 'integer' }, { name: 'geometri', type: 'text' }], rows: [['Parken', 3, at(512000)], ['Torget', 5, at(512500)]] });
        await take('lager', 'change_layer', { dataset: lay.id, steps: [{ tool: 'set_values', id: '1', values: [{ field: 'antal', value: 4 }] }, { tool: 'add_feature', geometry_wkt: wkt(513000, 6571000, 40, 40), values: [{ field: 'namn', value: 'Skolgården' }] }, { tool: 'delete_feature', id: '99', confirm: true }] }, { source: 'bridge' });
        const dxf = ['0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', 'VÄGG', '10', '0', '20', '0', '11', '4', '21', '0', '0', 'TEXT', '8', '0', '10', '1', '20', '1', '40', '0.25', '1', 'Rum', '0', 'ENDSEC', '0', 'EOF'].join('\r\n') + '\r\n';
        const drawing = await D.ensure(['import'], () => D.require('io/import').run(new File([dxf], 'plan.dxf'), { format: 'model' }, null, 'Planritning'));
        await take('ritning', 'change_drawing', { dataset: drawing.id, steps: [{ tool: 'move_objects', ids: [1], dx: 10, dy: 0 }, { tool: 'set_text', ids: [2], text: 'Kök' }, { tool: 'add_circle', center: [5, 5], radius: 1, layer: 'Pelare' }] });
        await take('manga-steg', 'change_drawing', { dataset: drawing.id, steps: Array.from({ length: 500 }, (_x, i) => ({ tool: 'add_line', from: [i, 0], to: [i, 4], layer: 'VÄGG' })) });
        await take('kod', 'run_python', { code: Array.from({ length: 40 }, (_x, i) => `print("rad ${i + 1}")`).join('\n') }, {}, '[data-approve-code]');
      } },
      // The way in for an AI chat on the computer (P-2834): the switch and its button, how to start, the question, the text to paste.
      { name: 'p2861-bild-till-ai', async run() {
        await s.app(); await D.ensure(['flows', 'plan', 'raster']); const datasets = D.require('data/datasets'); const commands = D.require('data/commands'); const ask = D.require('ui/picture-ask').ask;
        const ring = (w, so, e, n) => JSON.stringify({ type: 'Polygon', coordinates: [[[w, so], [e, so], [e, n], [w, n], [w, so]]] });
        const plan = await datasets.create({ name: 'Provplanen', kind: 'plan', columns: ['objektid', 'objekttyp', 'beteckning', 'formulering', 'farg', 'geometri'].map((n) => ({ name: n, type: 'text' })), rows: [['o1', 'anvandning', 'B', 'Bostäder', 'brun', ring(15, 60, 15.002, 60.002)], ['o2', 'anvandning', 'GATA', 'Gata', 'gra', ring(15.002, 60, 15.0026, 60.002)], ['o3', 'anvandning', 'PARK', 'Park', 'gron', ring(15.0026, 60, 15.004, 60.002)]] });
        const by = { way: 'bridge', name: 'Claude Code', version: '2.1' }; const run = (args, o = {}) => commands.run('render_map', Object.assign({ dataset: plan.id, bounds: null, background: null }, args), { ai: true, by, pictures: Object.assign({ view: {}, session: 'a1', to: 'Claude Code', ask }, o) });
        const answer = (last) => { const b = Array.from(document.querySelectorAll('dialog[open] .dm-dialog-actions dm-button button')); (last ? b.pop() : b[0]).click(); };
        const first = run({}); await until(() => q('[data-picture-ask] img'), 'the question'); await wait(300); await shot('fragan'); answer(true); await first;
        const canvas = document.createElement('canvas'); canvas.width = 600; canvas.height = 400; const g = canvas.getContext('2d'); g.fillStyle = '#7a9a62'; g.fillRect(0, 0, 600, 400); g.fillStyle = '#b8a58c'; g.fillRect(180, 90, 160, 120);
        const blob = await new Promise((r) => { canvas.toBlob(r, 'image/jpeg', 0.9); }); const photo = await D.require('data/raster').fromView({ blob, type: 'image/jpeg', bounds: [[60.0025, 14.999], [59.9995, 15.005]], width: 600, height: 400, grid: 3857, resolution: 0.5, items: [], years: [2025], attribution: 'Prov' }, { name: 'Flygbilden', preset: await D.require('viz/orthophotos').get('ortho-se') });
        const second = run({ background: photo.id }); await until(() => q('[data-picture-ask=photo] img'), 'the photo'); await wait(300); await shot('foto'); answer(false); await second;
      } },
      // A wall an AI program asks for (P-2917): the question beside the model with the wall drawn, the marks after the yes, the log's row. Python's answer is laid ready.
      { name: 'ai-vagg', async run() {
        const m = D.require('tests/fixtures/small-ifc').start({ name: 'Kvarnen.ifc' }); const wall = (n, x, w, d) => m.add(`IFCWALL('${m.G()}',$,'${n}',$,$,#${m.place(x)},#${m.box(w, d, 2.5)},$,$)`);
        m.contain(m.storeys[0], [wall('Vägg A', 0, 6, 0.2), wall('Vägg B', 0, 0.2, 5), wall('Vägg C', 6, 0.2, 5)]); await s.app(); await D.ensure(['flows', 'ai', 'engines', 'draw', 'bearbeta'], () => null); const ds = await s.model(await m.file().text(), 'Kvarnen A-modell');
        const made = wall('Ny vägg', 3, 0.1, 5); m.contain(m.storeys[0], [made]); const candidate = new Uint8Array(await m.file().arrayBuffer()); const { bridge } = D.require('data/python-bridge'); const keep = [bridge.runIfcChangeset, bridge.state];
        bridge.runIfcChangeset = async (changes) => ({ bytes: candidate.slice(), info: { elements: 4, entities: 1, file: 'Kvarnen.ifc', operations: changes.length, created: [{ id: made, ifc_class: 'IfcWall', name: 'Ny vägg' }], changed: [], deleted: [], findings: [], errors: 0 }, log: [] });
        try {
          bridge.state = 'ready'; await s.open(ds); const step = { tool: 'create_wall', storey: null, start: [3, 0], end: [3, 5], thickness: 0.1, height: 2.5, type: null, load_bearing: null, status: null, name: 'Ny vägg', base: null, partition: false };
          const going = D.require('data/commands').run('change_model', { dataset: ds.id, steps: [step], note: null }, { ai: true, by: { way: 'bridge', name: 'Claude Code', version: '2.1' }, approve: (c, a) => D.require('ui/approve').approve(c, a, { source: 'bridge', client: { name: 'Claude Code', version: '2.1' } }) });
          await until(() => q('dialog[open][data-beside]'), 'the question beside the model', 60000); await wait(1500); await shot('fragan'); q('dialog[open] .dm-dialog-actions dm-button[variant="primary"] button').click();
          const out = await going; if (!out.ok) throw new Error(out.error); await until(() => D.require('data/ai-marks').of(ds.id), 'the marks'); await wait(2500); await shot('markerad'); q('[data-ai-open]').click(); await until(() => q('[data-ai-entry="change_model"]'), 'the log'); await wait(500); await shot('loggen');
        } finally { [bridge.runIfcChangeset, bridge.state] = keep; }
      } },
      // Three walls drawn one after another: before the checks are done, and with the second at fault (B-437).
      { name: 'kontroll-ko', widths: [390], async run() {
        const m = D.require('tests/fixtures/small-ifc').start({ name: 'Kvarnen.ifc' }); const wall = (n, x, y, w, d) => m.add(`IFCWALL('${m.G()}',$,'${n}',$,$,#${m.place(x, y)},#${m.box(w, d, 2.5)},$,$)`);
        m.contain(m.storeys[0], [wall('Vägg A', 0, 0, 9, 0.2), wall('Vägg B', 0, 0, 0.2, 5), wall('Vägg C', 8.8, 0, 0.2, 5)]); await s.app(); await D.ensure(['flows', 'ai', 'engines', 'draw', 'bearbeta'], () => null); const ds = await s.model(await m.file().text(), 'Kvarnen A-modell');
        const names = ['Vägg D', 'Vägg E', 'Vägg F']; const made = names.map((n, i) => wall(n, 2 + i * 2.2, 0, 0.1, 5)); m.contain(m.storeys[0], made); const candidate = new Uint8Array(await m.file().arrayBuffer()); const { bridge } = D.require('data/python-bridge'); const keep = [bridge.runIfcChangeset, bridge.state]; let checked = () => {};
        bridge.runIfcChangeset = async (changes, _file, o) => {
          const bad = changes.some((c) => c.name === 'Vägg E'); const created = changes.map((c) => ({ id: made[names.indexOf(c.name)], ifc_class: 'IfcWall', name: c.name })); const info = { elements: 6, entities: 1, file: 'Kvarnen.ifc', operations: changes.length, created, changed: [], deleted: [], steps: created.map((c, i) => ({ step: i + 1, tool: 'create_wall', made: [], resources: [], more: 0, instances: 0, created: [c.id], changed: [], deleted: [] })) };
          const whole = Object.assign({}, info, { findings: bad ? [{ level: 'error', message: 'Väggen har ingen höjd', ifc_class: 'IfcWall', id: made[1] }] : [], errors: bad ? 1 : 0 });
          return o && o.first ? { bytes: candidate.slice(), info: Object.assign({ begun: 'x' }, info), log: [], rest: async () => { await new Promise((r) => { checked = () => r(0); }); return whole; } } : { bytes: candidate.slice(), info: whole, log: [] };
        };
        try {
          bridge.state = 'ready'; await s.draw(ds); const step = (name, i) => ({ tool: 'create_wall', args: { storey: null, start: [2 + i * 2.2, 0], end: [2 + i * 2.2, 5], thickness: 0.1, height: 2.5, type: null, load_bearing: null, status: null, name, base: null, partition: false } });
          D.shell.store.set({ openModelAi: { datasetId: ds.id, mode: 'change', steps: names.map(step) } }); await until(() => q('[data-ai-preview]'), 'the steps'); press('[data-ai-preview]'); await until(() => q('[data-model-waits-said="checking"]'), 'drawn and not checked', 60000); await wait(1500); await shot('fore-kontrollen');
          checked(); await until(() => q('[data-model-waits-drop]') && q('[data-step-check="failed"]'), 'the step at fault', 30000); await wait(800); await shot('underkand');
          q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } })); await until(() => q('[data-plan-faults="1"]'), 'the mark in the plan', 30000); await wait(800); await shot('underkand-2d');
        } finally { checked(); [bridge.runIfcChangeset, bridge.state] = keep; }
      } },
      { name: 'ai-chatten', async run() {
        await s.app(); const bridge = D.require('api/bridge'); const store = D.shell.store; const json = (o) => ({ ok: true, status: 200, json: async () => o }); let polls = 0;
        bridge.setTransport(async (url) => { const at = new URL(url).pathname; if (at === '/pair') return json({ token: 'prov' }); if (at === '/chat') return json({ url: 'http://127.0.0.1:8765/mcp', key: 'prov' }); if (at === '/commands/next') { polls++; await wait(400); return json({ clients: polls > 2 ? ['Claude Code'] : [] }); } return json({ name: 'Brygga', version: '2.15.0', platform: 'windows', kinds: ['access'], commands: true }); });
        try {
          store.set({ selectedId: '__workspace' }); await D.shell.activate('hantera'); await until(() => q('[data-chat-open]'), 'the button'); await shot('reglaget', { show: '[data-chat-open]' });
          press('[data-chat-open]'); await until(() => q('[data-chat-link]'), 'the dialog'); await shot('borja'); q('dialog[open] .dm-dialog-actions dm-button button').click(); await wait(300);
          const chat = D.require('ui/settings/chat'); const done = chat.fromLink(D.shell.ctx, 'bryggan?port=8765&kod=provprovprovprovprov'); await until(() => q('dialog[open]'), 'the question'); await shot('fragan');
          Array.from(document.querySelectorAll('dialog[open] .dm-dialog-actions dm-button button')).pop().click(); await until(() => q('[data-chat-text]'), 'the text'); await until(() => /Claude Code/.test(q('[data-chat-clients]').textContent), 'the program'); await shot('texten');
          q('dialog[open] .dm-dialog-actions dm-button button').click(); await done;
        } finally { await D.require('api/remote').setOn(false); await bridge.disconnect().catch(() => {}); bridge.setTransport(null); }
      } },
      { name: 'tyska-hus', async run() {
        await s.app(); const country = D.require('data/country'); await country.set('DE'); await country.setState('HE'); const text = D.require('tests/house-fixture').house({ windows: true }).text; const lines = text.split('\n').filter((/** @type {string} */ l) => Number((/^#(\d+)=/.exec(l) || [])[1]) >= 14).join('\n');
        const copy = (/** @type {number} */ k, /** @type {number} */ x) => `#${k * 10000 - 3}=IFCCARTESIANPOINT((${x},0.,0.));\n#${k * 10000 - 2}=IFCAXIS2PLACEMENT3D(#${k * 10000 - 3},#2,#3);\n#${k * 10000 - 1}=IFCLOCALPLACEMENT($,#${k * 10000 - 2});\n` + lines.replace(/#(\d+)/g, (_all, id) => '#' + (Number(id) >= 14 ? Number(id) + k * 10000 : id)).replace(/'0House/g, `'${k}House`).replace(/IFCLOCALPLACEMENT\(\$,/g, `IFCLOCALPLACEMENT(#${k * 10000 - 1},`);
        const ds = await s.model(text.replace('ENDSEC;\nEND-ISO', copy(2, 10.4) + '\n' + copy(3, 19.1) + '\nENDSEC;\nEND-ISO'), 'Drei Häuser');
        await s.mode('kontrollera', ds, 'germany-check'); await until(() => q('[data-germany-run]'), 'the card'); press('[data-germany-run]'); await until(() => q('[data-germany-houses]') || q('[data-germany-error]'), 'the answer', 60000);
        await shot('husen', { show: '[data-germany-houses]' }); await shot('avstanden', { show: '[data-germany-finding="distance"]' }); await shot('emellan', { show: '[data-germany-finding="between"]' }); await country.setState(null); await country.set(null);
      } },
      // The rule sets the workspace uses (P-1502): the card, a choice with own figures, a country without rules, and a result that says what it rests on.
      { name: 'regelverk', async run() {
        const ds = await s.house(); const store = D.shell.store; const country = D.require('data/country'); const choice = D.require('data/ruleset-choice');
        const at = async () => { await D.shell.activate('kontrollera'); D.shell.openSetting('rulesets'); await until(() => q('[data-settings="rulesets"][data-open]'), 'the card'); };
        const open = (x) => { q(`[data-rulesets-subject="${x}"]`).open = true; };
        await country.set('SE'); await choice.restore({}); await at(); open('energy'); await shot('kortet', { show: '[data-settings="rulesets"]' });
        await choice.choose('energy', 'se-energy-bbr29'); await choice.setOwn('energy', { 'um.multi': 0.35 }, 'Beställarens krav 2026-11-02'); await at(); open('energy'); await shot('eget-val', { show: '[data-rulesets-subject="energy"]' });
        q('[data-rulesets-more]').open = true; open('classification'); open('guard'); await shot('fler-omraden', { show: '[data-rulesets-more]' });
        await s.mode('analysera', ds); store.set({ openModelTool: { datasetId: ds.id, tool: 'energy' } }); await D.shell.activate('analysera'); await until(() => q('[data-energy-rules]'), 'the tool'); await wait(3000); await shot('energi');
        await choice.restore({}); await country.set('IS'); await at(); open('fire'); await shot('island', { show: '[data-settings="rulesets"]' }); await country.set(null);
      } },
      // Norway by its own rules, and without any in the app for the climate and the waste, the Faroes without rules, and a check made before the rules were changed (P-1503).
      { name: 'regelverk-land', async run() {
        const ds = await s.model(D.require('tests/house-fixture').house({ windows: true, envelope: true }).text, 'Kvarnen A-modell'); const store = D.shell.store; const country = D.require('data/country'); const choice = D.require('data/ruleset-choice'); const validation = D.require('data/ifc-validation');
        // Written figures for the energy frames of Norway and Finland and for Denmark's windows, before the tool reads them (P-1640, P-1630, P-1641).
        const number = await D.ensure(['draw'], () => D.require('analysis/energy-number')); const told = await number.kept(ds.id);
        await number.keep(ds.id, Object.assign(told, { gw: '0,45', heated: '91', bridges: '18', joints: { foundation: { psi: '0,3', length: '40' }, window: { psi: '0,05', length: '60' } }, partCase: { DK: 'extended', FO: 'extended', GL: 'framed' }, oldFacade: '20', supply: { NO: { kind: 'other', area: '1200', fossil: 'no', share: '55', low: 'yes', central: 'yes' } }, frames: { NO: { parts: [{ kind: 'small', area: '160', need: '16000' }, { kind: 'nursing', area: '400', need: '86000' }], yes: { risk: true } }, FI: { parts: [{ kind: 'house', area: '140', energy: { el: '12000', bio: '4000' }, clean: { fuel: '3400' } }], yes: {}, factors: { el: '0,03', bio: '0,02' } }, GL: { parts: [{ kind: 'homes', area: '240', built: '120', need: '34000' }, { kind: 'othernorth', area: '600', built: '', need: '80000', air: { flow: '900', hours: '45' } }], yes: {} }, DK: { parts: [{ kind: 'homes', area: '600' }, { kind: 'other', area: '400' }], energy: { heat: '38000' }, yes: {} }, FO: { parts: [{ kind: 'homes', area: '91' }], energy: { el: '3400' }, yes: {} } },
          transmission: { DK: { area: '91', built: '45', inside: '20', outside: '−10', under: '8', bridges: '4', leak: '0,8' }, FO: { area: '91', storeys: '2', inside: '20', under: '8', bridges: '4', leak: '1,6' } }, measures: { NO: { kind: 'small', area: '91', back: '78', sfp: '1,4', leak: '0,6', bridge: '0,05' } },
          loss: { FI: { space: 'warm', on: 'ground', floors: '91', storeys: '2', q50: '1,0', flow: '36', back: '72', structural: 'house', sfp: '1,4', heating: true } }, summer: { FI: { kind: '1', floors: '91', g: '0,35', shade: true } }, change: { FI: { back: '60', generation: '92', distribution: '88', before: { wall: '0,4', roof: '0,15' }, openings: true, e: { kind: 'house', area: '140', before: '190', after: '118' } } } }));
        const tool = async (id, sel) => { await s.mode('kontrollera', ds); store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: id } }); await D.shell.activate('analysera'); await until(() => q(sel), id, 60000); await wait(2000); await shot(id); };
        await choice.restore({}); await country.set('NO');
        await tool('energy', '[data-model-result="energy"]'); await tool('climate', '[data-climate-result]'); await tool('inventory', '[data-inventory-result]'); await tool('building', '[data-model-result="building"]');
        for (const [code, view, name] of [['NO', 'frame', 'energiram-norge'], ['FI', 'frame', 'e-tal-finland'], ['DK', 'windows', 'fonster-danmark'], ['DK', 'frame', 'energiram-danmark'], ['GL', 'frame', 'energiram-gronland'], ['FI', 'loss', 'varmeforlust-finland'], ['FI', 'change', 'andrad-byggnad-finland'], ['FI', 'frame', 'utslapp-finland'], ['NO', 'measures', 'energiatgarder-norge'], ['NO', 'supply', 'energiforsorjning-norge'], ['DK', 'parts', 'u-varden-danmark'], ['GL', 'parts', 'u-varden-gronland'], ['IS', 'parts', 'u-varden-island'], ['FO', 'parts', 'u-varden-faroarna'], ['DK', 'transmission', 'transmission-danmark'], ['FO', 'transmission', 'transmission-faroarna'], ['FO', 'frame', 'energiram-faroarna'], ['FI', 'summer', 'sommar-finland']]) {
          await country.set(code); if (view === 'change' || view === 'summer') await choice.choose('energy', 'fi-energy-868-2026'); await s.mode('kontrollera', ds); store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'energy' } }); await D.shell.activate('analysera'); const by = await until(() => { const el = q('[data-energy-by]'); return el && el.querySelector(`option[value="${view}"]`) && el; }, view, 60000); by.value = view; by.dispatchEvent(new Event('change')); await wait(2500); await shot(name);
        }
        await number.keep(ds.id, undefined); await choice.choose('energy', null);
        // A glazed facade: glass, an insulated panel that holds 0.60 and one that does not, and a glazed roof (P-1827).
        { await D.shell.activate('hantera'); const m = D.require('tests/fixtures/small-ifc').start({ name: 'glasfasad.ifc' }); const plate = (x, y, z, dx, dy, dz) => m.add(`IFCPLATE('${m.G()}',$,'${dz < 1 ? 'Takruta' : 'Panel'}',$,$,#${m.place(x, y, z)},#${m.box(dx, dy, dz)},$,.CURTAIN_PANEL.)`); const wall = (name) => m.add(`IFCCURTAINWALL('${m.G()}',$,'${name}',$,$,#${m.place()},$,$,.NOTDEFINED.)`);
          const front = wall('Glasfasad'); const top = wall('Glastak'); const panes = [1, 3, 5, 7].map((x) => plate(x, 0, 0, 1.9, 0.03, 2.6)); const roof = plate(4, 2, 2.6, 7.9, 3.9, 0.03); m.aggregate(front, panes); m.aggregate(top, [roof]); m.contain(m.storeys[0], [front, top]);
          const made = (ids, name) => m.add(`IFCRELASSOCIATESMATERIAL('${m.G()}',$,$,$,${m.list(ids)},#${m.add(`IFCMATERIAL('${name}',$,$)`)})`); made([panes[0], panes[2], roof], 'Isolerglas'); made([panes[1], panes[3]], 'Aluminiumkassett'); const u = (v) => ({ ThermalTransmittance: `IFCTHERMALTRANSMITTANCEMEASURE(${v})` });
          m.properties([front, top], 'Pset_CurtainWallCommon', { IsExternal: 'IFCBOOLEAN(.T.)', ...u('0.9') }); m.properties([panes[1]], 'Pset_PlateCommon', u('0.5')); m.properties([panes[3]], 'Pset_PlateCommon', u('0.7'));
          for (const [w, a] of [[front, '20.8'], [top, '31.2']]) m.add(`IFCRELDEFINESBYPROPERTIES('${m.G()}',$,$,$,(#${w}),#${m.add(`IFCELEMENTQUANTITY('${m.G()}',$,'Qto_CurtainWallQuantities',$,$,(#${m.add(`IFCQUANTITYAREA('NetSideArea',$,$,${a},$)`)}))`)})`);
          const glass = await s.model(m.text(), 'Kvarnen glasfasad'); await number.keep(glass.id, Object.assign(await number.kept(glass.id), { gw: '0,45', gwWall: '0,45', gwRoof: '0,3', bridges: '4', heated: '160', partCase: { DK: 'extended' } })); await country.set('DK');
          for (const [view, name] of [['windows', 'glasfasad-danmark'], ['parts', 'glasfasad-u-varden-danmark']]) { await s.mode('kontrollera', glass); store.set({ selectedId: glass.id, openModelTool: { datasetId: glass.id, tool: 'energy' } }); await D.shell.activate('analysera'); const by = await until(() => { const el = q('[data-energy-by]'); return el && el.querySelector(`option[value="${view}"]`) && el; }, view, 60000); by.value = view; by.dispatchEvent(new Event('change')); await wait(2500); await shot(name); }
        }
        await country.set('NO');
        await D.ensure(['kontrollera']); const ops = D.require('data/ifc-ops'); const real = ops.ruleMeasuresOf; // the wheel's part, without Python
        ops.ruleMeasuresOf = async () => ({ doors: [{ guid: 'D1', label: '#41 IfcDoor Entrédörr', width: 1, height: 2.1 }, { guid: 'D2', label: '#42 IfcDoor Förrådsdörr', width: 0.7, height: 2 }], buildings: [{ guid: 'B1', label: '#12 IfcBuilding Hus', rise: 2.8, storeys: 2, lifts: 0, above: 2, below: 0, footprint: 150 }], stairs: [{ guid: 'S1', label: '#61 IfcStair', headroom: 2.05, riser_height: 0.18, handrails: 1 }], ramps: [], lifts: [] });
        await D.shell.activate('hantera'); store.set({ selectedId: ds.id, openCheck: { datasetId: ds.id, check: 'rules' } }); await D.shell.activate('kontrollera'); (await until(() => document.querySelector('[data-card="rules"] [data-rules-run]'), 'the rules card', 30000)).click();
        (await until(() => document.querySelector('[data-rules-show="no-door-width"]'), 'the rules of TEK17', 60000)).click(); await until(() => document.querySelector('[data-rules-section="no-door-width"]'), 'its words'); await shot('regler-norge', { show: '[data-rules-rule="no-door-width"]' });
        document.querySelector('[data-rules-points]').click(); await until(() => document.querySelector('[data-rules-points-made]'), 'the points', 30000); await D.shell.activate('hantera'); store.set({ selectedId: ds.id, openCheck: { datasetId: ds.id, check: 'control-plan' } }); await D.shell.activate('kontrollera'); await until(() => document.querySelector('[data-card="control-plan"] [data-control-list]'), 'the plan', 30000); await wait(600); await shot('punkter-norge', { show: '[data-card="control-plan"]' });
        await country.set('FO'); await D.shell.activate('hantera'); store.set({ selectedId: ds.id, openCheck: { datasetId: ds.id, check: 'rules' } }); await D.shell.activate('kontrollera'); (await until(() => document.querySelector('[data-card="rules"] [data-rules-run]') && !document.querySelector('[data-rules-rule="no-door-width"]') && document.querySelector('[data-card="rules"] [data-rules-run]'), 'the Faroese card', 30000)).click();
        await until(() => document.querySelector('[data-rules-rule="fo-door-width"]'), 'the rules of BK17', 60000); await shot('regler-faroarna', { show: '[data-rules-rule="fo-door-width"]' });
        await country.set('GL'); await D.shell.activate('hantera'); store.set({ selectedId: ds.id, openCheck: { datasetId: ds.id, check: 'rules' } }); await D.shell.activate('kontrollera'); (await until(() => document.querySelector('[data-rules-coming]') && document.querySelector('[data-card="rules"] [data-rules-run]'), 'the card of Greenland', 30000)).click();
        await until(() => document.querySelector('[data-rules-rule="gl-door-width"]'), 'the rules of BR06', 60000); await shot('regler-gronland', { show: '[data-card="rules"]' }); D.shell.openSetting('rulesets'); (await until(() => document.querySelector('[data-rulesets-subject="access"]'), 'the card of the rules', 30000)).open = true; await wait(600); await shot('valt-gronland', { show: '[data-rulesets-subject="access"]' }); await D.shell.closeSettings(); await country.set('FO');
        store.set({ selectedId: ds.id, openCheck: { datasetId: ds.id, check: 'floor-area-fo' } }); await D.shell.activate('hantera'); store.set({ selectedId: ds.id, openCheck: { datasetId: ds.id, check: 'floor-area-fo' } }); await D.shell.activate('kontrollera');
        const plot = await until(() => document.querySelector('[data-floor-code="FO"] [data-floor-field="plot"]'), 'the Faroese building right', 60000); await wait(400); plot.value = '400'; plot.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('[data-floor-code="FO"] [data-floor-run]').click(); await until(() => document.querySelector('[data-floor-right]'), 'the heights', 60000); await shot('byggratt-faroarna', { show: '[data-floor-code="FO"]' });
        await country.set('GL'); await D.shell.activate('hantera'); store.set({ selectedId: ds.id, openCheck: { datasetId: ds.id, check: 'floor-area-gl' } }); await D.shell.activate('kontrollera'); (await until(() => document.querySelector('[data-floor-code="GL"] [data-floor-run]'), 'the area of BR06', 60000)).click(); await until(() => document.querySelector('[data-floor-code="GL"] [data-floor-right]'), 'its height', 60000); await shot('etageareal-gronland', { show: '[data-floor-code="GL"]' });
        await country.set('SE'); await choice.chooseTogether('bbr'); await choice.choose('access', null); await D.shell.activate('hantera'); store.set({ selectedId: ds.id, openCheck: { datasetId: ds.id, check: 'rules' } }); await D.shell.activate('kontrollera'); (await until(() => document.querySelector('[data-card="rules"] [data-rules-ids]') && document.querySelector('[data-card="rules"] [data-rules-run]'), 'the Swedish card', 30000)).click();
        await until(() => document.querySelector('[data-rules-rule="bbr-door-height"]'), 'the rules of BBR', 60000); await shot('regler-bbr', { show: '[data-rules-rule="bbr-door-height"]' }); const cls = document.querySelector('[data-fireclass-field="occupancy"]'); cls.value = '2B'; cls.dispatchEvent(new Event('change')); await wait(300); await shot('klass-bbr', { show: '[data-fireclass]' }); ops.ruleMeasuresOf = real;
        D.shell.openSetting('rulesets'); const more = await until(() => document.querySelector('[data-rulesets-more]'), 'the subjects', 30000); more.open = true; const fire = await until(() => document.querySelector('[data-rulesets-subject="fire"]'), 'the card of the rules', 30000); fire.open = true; await wait(600); await shot('valt-bbr', { show: '[data-rulesets-apart]' }); await D.shell.closeSettings(); await choice.restore({});
        await country.set('SE'); await validation.record(ds.id, 'design', { checks: [] }); await choice.setOwn('guard', { guard: 1.1 }, 'Kommunens program'); await D.shell.activate('hantera'); store.set({ selectedId: ds.id, openCheck: { datasetId: ds.id, check: 'design' } }); await D.shell.activate('kontrollera');
        await until(() => document.querySelector('[data-check-rules-old]'), 'the check with other rules', 30000); await shot('andra-regler', { show: '[data-check-rules-old]' }); await choice.restore({}); await country.set(null);
      } },
      // The parts of P-1067 and P-1296: layers from a GeoPackage with an empty one, a form the tier hides, and a new layer opened in Rita.
      { name: 'rita-fran', async run() {
        await s.app(); const store = D.shell.store; const tier = D.require('platform/tier'); const pt = (x, y) => ({ type: 'Point', coordinates: [x, y] });
        const bytes = await D.require('io/export-kinds').writeGeoPackage({ srs: 3006, features: [
          { table: 'brunnar', geometryType: 'POINT', columns: [{ name: 'djup', type: 'number' }], rows: [{ fid: 1, geometry: pt(15.2, 59.28), values: [4.5] }, { fid: 2, geometry: pt(15.204, 59.282), values: [6] }] },
          { table: 'staket', geometryType: 'LINESTRING', columns: [{ name: 'material' }], rows: [] }] });
        const layers = await D.require('data/plan-delivery').importLayers(new File([bytes], 'tomten.gpkg', { type: 'application/geopackage+sqlite3' }), {}, 'Tomten'); await D.shell.reloadDatasets();
        await s.mode('rita', layers); await until(() => q('.dm-right [data-layers-into]'), 'the layers in Rita', 30000);
        const into = q('.dm-right [data-layers-into]'); into.value = into.options.find((o) => o.label.startsWith('staket')).value; into.dispatchEvent(new Event('change', { bubbles: true })); await wait(1500); await shot('lager-i-geopackage', { show: '.dm-right [data-layers-into]' });
        const ds = await s.house(); const rita = tier.FEATURES['mode.rita']; const from = rita.tier; rita.tier = 1; await tier.set(1); await s.mode('rita', ds); await wait(800); await shot('dold-av-nivan'); rita.tier = from; await tier.set(3);
        await D.shell.activate('hantera'); store.set({ selectedId: D.require('ui/datasets/new-dataset').pageOf('newlayer') }); await until(() => q('[data-newlayer-form]'), 'the form of a new layer');
        await set('[data-newlayer="name"]', 'Stigar vid ån'); press('[data-newlayer-create]'); await until(() => q('[data-newlayer-done]'), 'the layer made'); await shot('nytt-kartlager', { show: '[data-newlayer-done]' });
        press('[data-newlayer-draw]'); await until(() => store.get().mode === 'rita' && q('.dm-map-view canvas'), 'the new layer in Rita', 30000); await wait(1500); await shot('nytt-kartlager-i-rita');
      } },
      { name: 'husmatt-hus', async run() {
        const litet = D.require('tests/fixtures/small-ifc').start(); await s.draw(await s.model(litet.text(), 'Kvarnen B-modell')).catch(() => {}); await storey(); const form = '.dm-right [data-model-tools-build]';
        await s.menu('build', 'house'); await shot('formular', { show: form }); await set('[data-model-tools-build="house.storeys"]', '2'); await hover([2, 1]); await shot('vid-pekaren'); await clicks([[2, 1]]); await wait(800); await shot('lagt', { show: '[data-changes-panel]' });
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:3d' } })); await wait(1500); await shot('i-3d');
        press('[data-model-tools-undo]'); await wait(300); q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } })); await wait(1200);
        await set('[data-model-tools-build="house.shape"]', 'l'); await set('[data-model-tools-build="house.wingWidth"]', '9.5'); await shot('vinkel-for-kort', { show: '[data-model-tools-build="house.shape"]' });
        await set('[data-model-tools-build="house.wingWidth"]', '6'); await clicks([[2, 1]]); await wait(800); await shot('vinkel'); await shot('fler-alternativ', { show: '[data-model-tools-build="house.type.ground"]' });
      } },
      { name: 'husmatt-matt', async run() {
        await s.draw(await s.drawn({ style: true, arc: true })); await storey(); press('[data-model-tool="walldims"]'); await wait(500); await shot('verktyget', { show: '.dm-right [data-model-tools-build]' });
        await clicks([[4, 0.17]]); await wait(500); await shot('en-vagg'); await clicks([[9.83, 4]]); await wait(500); await shot('tva-vaggar'); await clicks([[13 + 3 * Math.cos(Math.PI / 4), 3 * Math.sin(Math.PI / 4)]]); await wait(500); await shot('bojd-vagg');
      } },
      // What the usability trial changed (P-2383 to P-2394), as a person meets it.
      { name: 'vanligt-smalt', widths: [390], async run() { await s.app(); await s.mode('inhamta'); await shot('inhamta-tom'); const ds = await s.table(); await s.mode('inhamta', ds); await shot('inhamta'); } },
      // P-3280: what the 3D view says when an engine cannot read the model, when the memory is out, and when the other one failed too.
      { name: 'motorn-kan-inte', widths: [390], async run() {
        const ds = await s.house(); const engine = await D.ensure(['draw'], () => D.require('engines/ifc')); const real = engine.meshes; let raw = 'RuntimeError: unreachable'; const box = () => q('[data-model-failed]');
        try {
          engine.meshes = async () => { throw new Error(raw); }; D.require('viz/model-draw').clearCache(); D.shell.store.set({ selectedId: ds.id }); await D.shell.activate('bearbeta'); await until(box, 'what is said', 60000); await wait(400); await shot('kan-inte'); raw = 'out of memory'; const again = async (sel) => { const was = box(); box().querySelector(sel + ' button').click(); await until(() => box() && box() !== was, 'it once more', 60000); await wait(400); };
          await again('[data-model-again]'); await shot('minnet'); await again('[data-model-other-engine]'); await shot('ingen-av-dem');
        } finally { engine.meshes = real; }
      } },
      // B-433: Inhämta's sources and Hantera's pages as they are met, on a phone too, with the side panel open and shut.
      { name: 'gang-inhamta', widths: [390], async run() {
        await s.app(); const sheet = async () => { const b = D.shell.panelToggles.left.querySelector('button'); if (innerWidth < 760 && D.shell.el.getAttribute('data-left') === 'closed') { b.click(); await wait(300); } };
        await s.mode('inhamta'); await shot('kallorna', { before: sheet });
        for (const id of ['paste', 'url', 'opencde', 'mobile', 'database', 'bridge', 'neo4j', 'catalog', 'apifile', 'geodata', 'owngeodata', 'geoportal', 'boundaries', 'examples', 'samplemodels', 'guides']) { D.shell.store.set({ pendingImportSource: id }); await wait(900); await shot(id); }
      } },
      // Exportera's form and what it costs to read (E3, E4): a table in Excel, a wide one as PDF, rows without a place in KML, a model's table, a document.
      { name: 'exportera-formular', widths: [390], async run() {
        try { localStorage.removeItem('dataspatium.export.formats'); } catch { /* none is kept */ } const cost = D.require('tests/task-cost'); const ds = await s.table(); const model = await s.house(); const names = Array.from({ length: 20 }, (_x, i) => 'Kolumn ' + (i + 1));
        const wide = await s.file('bred.csv', names.join(';') + '\n' + names.map((_x, i) => i + 1).join(';') + '\n', 'Bred tabell'); const places = await s.file('platser.csv', 'namn;lat;lon\nUmeå;63,82;20,26\nUtan plats;;\nLund;55,7;13,19\n', 'Platser');
        const sel = () => all('.dm-center dm-select').find((x) => x.options.some((o) => ['csv', 'docx'].includes(o.value))); const format = async (id) => { const f = await until(() => { const x = sel(); return x && x.options.some((o) => o.value === id) ? x : null; }, id, 30000); f.value = id; f.dispatchEvent(new Event('change', { bubbles: true })); await wait(1500); };
        const said = (what) => { const card = sel().closest('.dm-card'); const box = q('.dm-center'); const lines = Array.from(card.querySelectorAll('p')).filter((p) => p.getClientRects().length); console.error(`E4 | ${what} | ${innerWidth} | format ${sel().value} | windows ${(box.scrollHeight / box.clientHeight).toFixed(2)} | lines ${lines.length} | words ${cost.wordsIn(lines.map((p) => p.innerText).join(' ')).length} | ${lines.map((p) => p.innerText).join(' / ')}`); };
        await s.mode('exportera', ds); await shot('tabell', { before: async () => said('tabell') }); await s.mode('exportera', wide); await format('pdf'); await shot('pdf', { before: async () => said('20 kolumner som PDF') }); await s.mode('exportera', places); await format('kml'); await shot('kml', { before: async () => said('platser som KML') });
        await s.mode('exportera', model); await format('csv'); await shot('modellens-tabell', { before: async () => said('modellens tabell') }); D.shell.store.set({ selectedId: ds.id }); all('.dm-center dm-tabs [role="tab"]')[2].click(); await until(() => q('.dm-doc-preview table, .dm-doc-preview h1'), 'the preview', 60000); await wait(800);
        await shot('dokument', { before: async () => console.error(`E3 | dokument | ${innerWidth} | format ${sel().value}`) });
      } },
      // The storey in plan through a narrow window and back (P-3309): its middle before, in each width and after.
      { name: 'planen-i-nytt-fonster', widths: [390], async run() {
        const ds = await s.house(); await s.mode('rita', ds); await until(() => q('[data-model-tools-storey]'), 'the storeys', 60000); q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
        const plan = () => { const x = q('[data-model-plan] .dm-model-plan-map'); return x && x.getClientRects().length ? x._dmStorey : null; }; await until(plan, 'the storey', 60000); await wait(1500); const v = plan().map.getView(); v.setResolution(v.getResolution() / 1.7); await wait(900);
        const said = (what) => { const p = plan(); const w = p && p.map.getView(); console.error(`P-3309 | ${what} | ${innerWidth} | ${p ? `middle ${JSON.stringify(w.getCenter().map((x) => Number(x.toFixed(3))))} resolution ${w.getResolution().toFixed(4)} size ${JSON.stringify(p.map.getSize())}` : 'no plan'}`); };
        said('before'); await shot('fonstret', { before: async () => { await wait(500); said('the pictures'); } }); await wait(900); said('after'); await shot('efter', { before: async () => { await wait(500); said('the pictures again'); } }); await wait(900); said('last');
      } },
      // Exportera as it is met: the formats of each kind, the saved charts and the templates.
      { name: 'gang-exportera', widths: [390], async run() {
        const ds = await s.table(); const model = await s.house(); await s.mode('exportera', ds); await wait(1500); await shot('tabell'); const format = async (id) => { const f = all('.dm-center dm-select').find((x) => x.options.some((o) => o.value === id)); f.value = id; f.dispatchEvent(new Event('change', { bubbles: true })); await wait(900); };
        await format('csv'); await shot('csv'); await s.mode('exportera', model); await wait(1800); await shot('modell'); await format('model-stl'); await wait(1500); await shot('modell-stl'); const tab = async (n) => { all('.dm-center dm-tabs [role="tab"]')[n].click(); await wait(1500); };
        await tab(1); await shot('diagram-tom'); D.shell.store.set({ selectedId: ds.id }); await tab(2); await until(() => q('.dm-doc-preview table, .dm-doc-preview h1'), 'the preview', 60000); await wait(800); await shot('dokument'); await shot('dokument-knappar', { show: '.dm-doc-actions' });
        const edit = q('[data-doc-edit] button'); if (edit) { edit.click(); await wait(600); await shot('dokument-mallen'); q('[data-doc-edit] button').click(); await wait(200); }
      } },
      // What Statistik opens on for a table with and without dates, and Mängder for a model, until somebody has chosen (A2).
      { name: 'a2-oppnar', widths: [390], async run() {
        const dated = await s.table(); const plain = await s.file('plain.csv', 'Rum;Area\nKök;12\nHall;6\nBad;5\nSovrum;14', 'Rum utan datum'); const model = await s.house(); const drawn = (x) => x && x.getClientRects().length; const wordsIn = D.require('tests/task-cost').wordsIn; let took = 0;
        const said = (what) => { const on = all('.dm-center [role="tab"][aria-selected="true"]').filter(drawn).map((x) => x.textContent.trim()); const pick = all('.dm-center [data-tool-pick]').map((x) => x.active); const box = q('.dm-center'); console.error(`A2 | ${what} | ${innerWidth} | open on ${on.concat(pick).join(' > ')} | answer after ${took} ms | words ${wordsIn(box.innerText).length} | windows ${(box.scrollHeight / box.clientHeight).toFixed(2)}`); };
        for (const [name, ds, ready] of [['datumtabell', dated, '.dm-stats-result'], ['tabell', plain, '.dm-stats-result'], ['modell', model, '.dm-center [data-model-result]:not([hidden])']]) { const at = performance.now(); D.shell.store.set({ selectedId: ds.id }); await D.shell.activate('analysera'); await until(() => q(ready), name, 60000); took = Math.round(performance.now() - at); await wait(2500); await shot(name, { before: async () => { await wait(200); said(name); } }); }
      } },
      // The templates offered for a table of rooms and for a model (E2): the names to read, and those that fit.
      { name: 'e2-mallar', widths: [390], async run() {
        const ds = await s.table(); const model = await s.house(); const sel = () => q('.dm-doc-head dm-select'); const wordsIn = D.require('tests/task-cost').wordsIn;
        const said = (what) => { const o = Array.from(sel().querySelectorAll('option'), (x) => ({ label: x.textContent, group: x.parentElement.label || '' })); const groups = Array.from(new Set(o.map((x) => x.group || ''))); console.error(`E2 | ${what} | ${innerWidth} | templates ${o.length} | ${groups.map((g) => `"${g}": ${o.filter((x) => (x.group || '') === g).length}`).join(', ')} | words ${wordsIn(o.map((x) => x.label).join(' ')).length} | ${o.map((x) => x.label).join(' / ')}`); };
        const open = async () => { const box = sel().querySelector('select'); box.size = Math.min(22, box.querySelectorAll('option, optgroup').length); box.style.height = 'auto'; await wait(200); };
        await s.mode('exportera', ds); all('.dm-center dm-tabs [role="tab"]')[2].click(); await until(() => q('.dm-doc-preview table, .dm-doc-preview h1'), 'the preview', 60000); await wait(900); said('a table'); await shot('tabell');
        await open(); await shot('tabell-listan'); D.shell.store.set({ selectedId: model.id }); await wait(2500); said('a model'); await open(); await shot('modell-listan');
        D.shell.store.set({ selectedId: ds.id }); await wait(1500); await set('.dm-doc-head dm-select', 'builtin-materialpass'); await wait(1200); await shot('materialpass');
      } },
      // Kontrollera with a table (K6): the words, the height and the presses to the rows, with the questions and without them.
      { name: 'k6-fragor', widths: [390, 768, 1400], async run() {
        await s.app(); const data = D.require('data/datasets'); const ds = await data.create({ name: 'Rum', columns: [{ name: 'rum', type: 'text' }, { name: 'plan', type: 'text' }, { name: 'area', type: 'decimal' }], rows: [['Kök', 'Plan 1', 12.5], ['Hall', 'plan 1', 6], ['Kök', 'Plan 1', 12.5], ['Sovrum', '', 11], ['Bad', 'Plan 2', null], ['Klädkammare', 'Plan 2', 4]] });
        D.shell.store.set({ datasets: await data.list('all') }); await s.mode('kontrollera', ds); await until(() => q('.dm-center [data-kontrollera-rules] .dm-tr'), 'the columns', 20000); await wait(600);
        const c = q('.dm-center'); const own = q('[data-kontrollera-summary]'); console.error(`K6 | ${innerWidth} | words ${c.innerText.split(/\s+/).filter(Boolean).length} | card ${Math.round(own.getBoundingClientRect().height)} px | columns from ${Math.round(q('.dm-center [data-kontrollera-rules]').getBoundingClientRect().top)} px | windows ${(c.scrollHeight / Math.max(1, c.clientHeight)).toFixed(2)}`); await shot('tabell');
        if (q('[data-kontrollera-ask="empty"]')) { press('[data-kontrollera-ask="empty"]'); await until(() => q('.dm-center dm-table .dm-tr') && D.shell.store.get().mode === 'bearbeta', 'the rows'); await wait(900); console.error(`K6 | ${innerWidth} | one press, rows ${all('.dm-center dm-table .dm-tr').length}`); await shot('raderna'); }
      } },
      // A column's finding in Kontrollera before and after it is made a rule of (K2): the presses, the words and the scrolling.
      { name: 'k2-regel', widths: [390], async run() {
        const ds = await s.table(); await s.mode('kontrollera', ds); await until(() => q('.dm-center [data-kontrollera-rules] .dm-tr'), 'the columns', 20000); const rows = all('.dm-center [data-kontrollera-rules] .dm-tr'); const row = rows.find((r) => Number(r.querySelectorAll('[role="gridcell"]')[2].textContent) > 0) || rows[0]; row.click(); await wait(600);
        const said = (what) => { const r = q('.dm-right'); console.error(`K2 | ${what} | ${innerWidth} | words ${r.innerText.split(/\s+/).filter(Boolean).length} | windows ${(r.scrollHeight / Math.max(1, r.clientHeight)).toFixed(2)} | ${q('[data-kontrollera-own]').textContent.trim().slice(0, 120)}`); }; D.shell.showInspector && D.shell.showInspector(); await wait(500); said('before'); await shot('fyndet');
        if (q('[data-kontrollera-require]')) { press('[data-kontrollera-require]'); await wait(1500); said('after'); await shot('regeln'); }
      } },
      // A cell's menu in Bearbeta, and the table narrowed to its value (B3).
      { name: 'b3-cell', widths: [390], async run() {
        const ds = await s.table(); await s.mode('bearbeta', ds); const table = await until(() => { const x = q('.dm-center dm-table'); return x && x.rows && x.rows.size ? x : null; }, 'the table'); const cell = table.querySelectorAll('.dm-tr')[2].querySelectorAll('[role="gridcell"]')[1]; const r = cell.getBoundingClientRect();
        cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 })); await wait(300); const m = q('.dm-menu'); console.error(`B3 | menu | ${innerWidth} | ${m.innerText.replace(/\s+/g, ' ').trim()} | words ${m.innerText.split(/\s+/).filter(Boolean).length}`); await shot('menyn');
        const only = q('[data-menu-item="cell-only"]'); if (only) { only.click(); await wait(1200); await shot('bara'); }
      } },
      // The columns in Statistik and Regex (A4).
      // A form of Statistik without the question of a language, and the code with it (A6).
      { name: 'a6-sprak', widths: [390], async run() {
        const ds = await s.table(); await s.mode('analysera', ds); await D.require('tests/open-check').analysis(q('#app'), 'stats', 'regression'); await wait(1500); console.error(`A6 | formuläret | ${innerWidth} | words ${q('.dm-center').innerText.split(/\s+/).filter(Boolean).length}`); await shot('formularet');
        const fold = q('.dm-center [data-stats-code]'); if (fold) { fold.open = true; await wait(600); fold.scrollIntoView({ block: 'center' }); await wait(300); await shot('koden'); }
      } },
      { name: 'a4-rubriker', widths: [390], async run() {
        const ds = await s.table(); await s.mode('analysera', ds); await wait(2500); console.error(`A4 | statistik | ${innerWidth} | ${all('.dm-columns-pick dm-switch').map((x) => x.getAttribute('label')).join(', ')}`); await shot('statistik');
        await D.require('tests/open-check').analysis(q('#app'), 'regex'); await wait(1500); const el = all('.dm-center dm-select').find((x) => x.getAttribute('label') === D.t('regex.column')); console.error(`A4 | regex | ${innerWidth} | ${el ? el.options.map((o) => o.label).join(', ') : '-'}`); await shot('regex');
      } },
      // A cell with yes or no, opened (B6).
      { name: 'b6-ja-nej', widths: [390], async run() {
        await s.app(); const data = D.require('data/datasets'); const ds = await data.create({ name: 'Rum med status', columns: [{ name: 'rum', type: 'text', label: 'Rum' }, { name: 'klart', type: 'boolean', label: 'Klart' }], rows: [['Kök', 1], ['Hall', 0], ['Bad', 1]] }); D.shell.store.set({ datasets: await data.list('all') }); await s.mode('bearbeta', ds); await until(() => q('.dm-center dm-table .dm-tr'), 'the table');
        q('.dm-center dm-table .dm-tr').querySelectorAll('[role="gridcell"]')[1].dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await wait(400); const el = q('.dm-cell-editor'); console.error(`B6 | the cell opened | ${innerWidth} | ${el.tagName} ${el.selectedOptions ? el.selectedOptions[0].textContent : el.value}`); await shot('rutan');
      } },
      // A rule by the column's heading, in Regler and in Kontrollera (K5).
      { name: 'k5-regler', widths: [390], async run() {
        const ds = await s.table(); const data = D.require('data/datasets'); const cols = await data.columns(ds.id); await D.require('data/rules').add(ds.id, { type: 'range', column: cols[2].name, max: '20' }); await D.require('data/rules').add(ds.id, { type: 'notnull', column: cols[5].name });
        await s.mode('kontrollera', ds); await until(() => q('[data-kontrollera-own]'), 'the rules', 20000); console.error(`K5 | kontrollera | ${innerWidth} | ${q('[data-kontrollera-own]').innerText.replace(/\s+/g, ' ').trim()}`); await shot('kontrollera');
        press('[data-kontrollera-own-open]'); await until(() => q('dialog[open] .dm-columns-table'), 'Regler'); await wait(500); console.error(`K5 | regler | ${innerWidth} | ${all('dialog[open] .dm-columns-table strong').map((x) => x.textContent).join(', ')}`); await shot('regler');
      } },
      // The formats of a model that does not stand on the map and has no control plan (E6): what the list says, and what a press gives.
      { name: 'e6-kraver', widths: [390], async run() {
        const model = await s.drawn({ style: true }); await s.mode('exportera', model); await wait(2500); const sel = () => all('.dm-center dm-select').find((x) => x.options.some((o) => o.value === 'model-cityjson'));
        for (const id of ['model-cityjson', 'model-byggnad', 'model-control-plan']) {
          const el = sel(); el.value = id; el.dispatchEvent(new Event('change', { bubbles: true })); await wait(1200); const run = q('.dm-center [data-export-run]'); const off = run.disabled || run.querySelector('button').disabled; if (!off) { press(run); await wait(6000); }
          const line = q('[data-export-lacks]'); console.error(`E6 | ${id} | ${innerWidth} | in the list "${sel().options.find((o) => o.value === id).label}" | Exportera ${off ? 'off' : 'pressed'} | errors ${all('.dm-toast').map((x) => x.textContent.trim()).join(' / ') || '-'} | the way ${line ? line.textContent.trim() : '-'} | windows ${(q('.dm-center').scrollHeight / q('.dm-center').clientHeight).toFixed(2)}`);
          await shot(id.slice(6)); for (const x of all('.dm-toast button')) x.click(); await wait(300);
        }
      } },
      // A model with a latitude and no height: what Exportera says, and the form its button opens (E6).
      { name: 'e6-hojd', widths: [390], async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({ style: true }).replace('.ELEMENT.,$,$,$,$,$)', '.ELEMENT.,(59,20,0),(18,4,0),$,$,$)'); const model = await s.model(text, 'Kvarnen A-modell'); await s.mode('exportera', model); await wait(2500);
        const el = all('.dm-center dm-select').find((x) => x.options.some((o) => o.value === 'model-cityjson')); el.value = 'model-cityjson'; el.dispatchEvent(new Event('change', { bubbles: true })); await wait(1200); console.error(`E6 | height | ${innerWidth} | ${el.options.find((o) => o.value === 'model-cityjson').label} | ${q('[data-export-lacks]') ? q('[data-export-lacks]').textContent.trim() : '-'}`); await shot('exportera');
        press('[data-export-lacks] dm-button'); await until(() => q('[data-place-map-field="height"]'), 'the form', 60000); await wait(2500); await shot('hojden');
      } },
      // The side panels closed by the person, at the next start (N1).
      { name: 'n1-paneler', widths: [768], async run() {
        const idb = D.require('platform/storage/idb'); await s.app(); const ds = await s.table(); await s.mode('bearbeta', ds); await shot('oppna'); for (const k of ['left', 'right']) await idb.setSetting(`ui.panel.${k}.closed`, true);
        await D.require('app').start(q('#app')); await wait(600); await s.mode('bearbeta', ds); await shot('nasta-start'); for (const k of ['left', 'right']) await idb.deleteSetting(`ui.panel.${k}.closed`);
      } },
      // Exportera with the inspector closed while it has nothing of its own (N2).
      { name: 'n2-exportera', widths: [768], async run() {
        const ds = await s.table(); await s.mode('exportera', ds); await wait(500); await shot('data'); q('[data-panel-toggle="right"] button').click(); await wait(300); await shot('oppnad');
      } },
      // Databas in Inhämta: a kind the browser reaches itself, one through the bridge, and Neo4j (I4).
      { name: 'i4-databas', widths: [768, 390], async run() {
        await s.app(); await s.mode('inhamta'); const kind = async (v, name) => { const x = q('.dm-center [data-database-type]'); x.value = v; x.dispatchEvent(new Event('change')); await wait(600); await shot(name); };
        D.shell.store.set({ pendingImportSource: 'database' }); await until(() => q('.dm-center [data-database-type]'), 'the page'); await wait(600); await shot('sidan'); await kind('bridge:mysql', 'mysql'); await kind('neo4j', 'neo4j');
      } },
      // Inhämta's ways in to a file, a pasted text and a link, and OpenCDE: how much there is to read, to fill in and to scroll (I1, I2).
      { name: 'matt-inhamta', widths: [390], async run() {
        await s.app(); const seen = (e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && (!e.checkVisibility || e.checkVisibility());
        const windows = (sel) => { const box = q(sel); let got = 1; for (const e of [box, ...box.querySelectorAll('*')]) if (e.clientHeight > innerHeight * 0.3 && /auto|scroll/.test(getComputedStyle(e).overflowY)) got = Math.max(got, e.scrollHeight / e.clientHeight); return got.toFixed(2); };
        const said = (what) => { const box = q('.dm-center'); console.error(`T1 | inhamta ${what} | ${innerWidth} | windows ${windows('.dm-center')} | left ${seen(q('.dm-left')) ? windows('.dm-left') : '-'} | words ${box.innerText.split(/\s+/).filter(Boolean).length} | fields ${Array.from(box.querySelectorAll('input, select, textarea')).filter(seen).length}`); };
        await s.mode('inhamta'); await shot('tom', { before: async () => { await wait(200); said('tom'); } });
        const ds = await s.table(); await s.mode('inhamta', ds);
        for (const id of ['file', 'paste', 'url', 'opencde']) { D.shell.store.set({ pendingImportSource: id }); await wait(1200); await shot(id, { before: async () => { await wait(200); said(id); } }); }
      } },
      // Inhämta's list with the row of a source opened by a link, far down; on a phone the list is opened afterwards (I3).
      { name: 'i3-raden', widths: [768, 390], async run() {
        await s.app(); await s.mode('inhamta'); const mode = D.shell.modes.get('inhamta');
        // Opened anew in every width: the picture's window is given its size after the scene has been built.
        await shot('oppnad', { before: async () => { mode.openSource('file'); await wait(300); mode.openSource('examples'); await until(() => q('.dm-center [data-examples]'), 'Exempeldata'); D.shell.showPanel('left'); await wait(600); } });
      } },
      // The themes as one choice in Inställningar (T2), and Söka with its help in the field's tip and where nothing is found (S7).
      { name: 't2-utseende', widths: [768, 390], async run() {
        await s.app(); await D.shell.openSetting('look'); await until(() => q('[data-settings-theme]'), 'the themes'); await wait(600); await shot('valet', { show: '[data-settings="look"]' });
      } },
      { name: 's7-soka', widths: [768, 390], async run() {
        const ds = await s.table(); await s.mode('soka', ds); const ask = async (/** @type {string} */ words) => { const f = await until(() => q('.dm-center [data-course="search"]'), 'the field'); f.value = words; f.dispatchEvent(new Event('input')); q('.dm-center dm-button[variant="primary"] button').click(); await wait(1500); };
        await wait(600); await shot('tom'); await ask('kök'); await shot('traffar'); await ask('finnsinte'); await until(() => q('[data-soka-nohits]'), 'nothing found'); await shot('inget');
      } },
      // One coloured button at a time (X6): a comment in Hantera, a model in Bearbeta beside Fråga AI, and a new chart with code.
      { name: 'x6-fargad', widths: [768, 390], async run() {
        const ds = await s.table(); await s.mode('hantera', ds); D.shell.store.set({ datasetTab: 'comments' }); D.shell.redrawMode(); await wait(1200); await shot('kommentar');
        await s.mode('visualisera', ds); q('.dm-left [data-course="new-chart"] button').click(); (await until(() => q('dialog .dm-op-tile[data-kind="python"]'), 'the kinds')).click(); await until(() => q('[data-chart-frame="python"]'), 'the chart'); await wait(800); await shot('kod');
        await D.ensure(['ai'], () => D.require('ai/providers').save({ id: 'x6', kind: 'openai', name: 'Modell på datorn', baseUrl: 'http://localhost:11434/v1/', model: 'qwen' }));
        const house = await s.model(D.require('tests/fixtures/drawing-house').ifcText({}), 'Huset'); await s.mode('bearbeta', house); await until(() => q('[data-model-draw]') && q('.dm-model-host dm-viewcube'), 'the model', 60000); await wait(1500);
        if (!q('[data-ai-ask]')) q('.dm-right summary[data-model-ai-toggle]').click(); await until(() => q('[data-ai-ask]'), 'the button that asks'); await wait(500); await shot('modell', { show: '[data-ai-section]' });
      } },
      // Analysera: how many rows of tabs stand over the first field, and how far down it is (A1).
      { name: 'matt-analysera', widths: [390], async run() {
        const table = await s.table(); const model = await s.house(); const seen = (e) => e.getClientRects().length && (!e.checkVisibility || e.checkVisibility());
        const said = (what) => { const rows = all('.dm-center [role="tablist"]').filter(seen); const first = all('.dm-center :is(input, select, textarea, .CodeMirror)').filter(seen).find((e) => !e.closest('[role="tablist"]')); const box = q('.dm-center'); let of = 1; for (const e of [box, ...box.querySelectorAll('*')]) if (e.clientHeight > innerHeight * 0.3 && /auto|scroll/.test(getComputedStyle(e).overflowY)) of = Math.max(of, e.scrollHeight / e.clientHeight);
          console.error(`T1 | analysera ${what} | ${innerWidth} | rows of tabs ${rows.length} | tabs ${all('.dm-center [role="tab"]').filter(seen).length} | first field at ${first ? Math.round((100 * first.getBoundingClientRect().top) / innerHeight) + ' %' : '-'} | windows ${of.toFixed(2)} | left ${(() => { const b = q('.dm-left .dm-pane-body') || q('.dm-left'); return seen(b) ? (Math.max(b.scrollHeight, ...Array.from(b.querySelectorAll('*'), (e) => (/auto|scroll/.test(getComputedStyle(e).overflowY) ? e.scrollHeight : 0))) / b.clientHeight).toFixed(2) : '-'; })()} | tools in sight ${all('.dm-left [data-tool]').filter((e) => seen(e) && e.getBoundingClientRect().bottom <= innerHeight).length}`); };
        for (const [name, ds] of [['tabell', table], ['modell', model]]) { await s.mode('analysera', ds); await wait(2500); await shot(name, { before: async () => { await wait(300); said(name); } }); }
      } },
      // Where the two buttons under the formats lead (E6).
      { name: 'e6-vagen', widths: [390], async run() {
        const model = await s.drawn({ style: true }); for (const [id, mode] of [['model-control-plan', 'kontrollera'], ['model-cityjson', 'rita']]) {
          await s.mode('exportera', model); await until(() => all('.dm-center dm-select').some((x) => x.options.some((o) => o.value === id && o.label.includes(': '))), 'what it needs', 20000); const el = all('.dm-center dm-select').find((x) => x.options.some((o) => o.value === id)); el.value = id; el.dispatchEvent(new Event('change', { bubbles: true })); await wait(500); press('[data-export-lacks] dm-button'); await until(() => D.shell.store.get().mode === mode, mode, 60000); await wait(5000); await shot(mode);
        }
      } },
      // Enheter: how far the page is scrolled and whether the blue button is in sight, before a device is connected, with the code shown and with all opened (D3).
      { name: 'enheter-i-dela', widths: [390], async run() {
        const ds = await s.table(); const model = await s.house(); await s.mode('dela', ds); D.shell.store.set({ selectedIds: [ds.id, model.id] }); D.shell.store.set({ delaTab: 'devices', selectedId: null }); D.shell.store.set({ selectedId: ds.id }); await until(() => q('.dm-center .dm-devices-identity'), 'the panel', 20000); await wait(600);
        const said = (what) => { const box = q('.dm-center'); let of = q('.dm-center .dm-devices-identity').closest('.dm-card'); while (of && of !== document.body && !(of.scrollHeight > of.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(of).overflowY))) of = of.parentElement; of = of && of !== document.body ? of : box;
          const low = (label) => { const b = all('.dm-center button').find((x) => x.textContent.trim() === label && x.getClientRects().length); return b ? Math.round((100 * b.getBoundingClientRect().bottom) / innerHeight) + ' %' : '-'; };
          console.error(`T1 | enheter ${what} | ${innerWidth} | windows ${(of.scrollHeight / of.clientHeight).toFixed(2)} | Visa QR-kod ends at ${low('Visa QR-kod')} | Skicka ends at ${low('Skicka')}`); };
        await shot('borjan', { before: async () => { await wait(200); said('borjan'); } });
        const folds = all('.dm-center dm-collapsible > details > summary'); for (const x of folds) x.click(); if (folds.length) { await wait(300); await shot('allt-oppet', { before: async () => { await wait(200); said('allt oppet'); } }); for (const x of all('.dm-center dm-collapsible > details > summary')) x.click(); }
      } },
      // GitHub in Dela, before and after the repository and the key are there (D5).
      { name: 'd5-github', widths: [768, 390], async run() {
        const ds = await s.table(); const secrets = D.require('api/secrets'); await s.mode('dela', ds); D.shell.store.set({ delaTab: 'github' }); D.shell.redrawMode(); await until(() => q('[data-github-line]'), 'the card'); await wait(600); await shot('utan');
        await D.shell.ctx.services.workspace.setGithubConfig({ repo: 'konto/repo', branch: 'main', path: '' }); secrets.set('workspace.github', { token: 'x' }); D.shell.redrawMode(); await wait(1000); await shot('med');
      } },
      // Dela as it is met: every tab with a table chosen, what a model adds, and the package's dialog.
      // Dela's ways in: how many there are to choose among, their words, and where what was chosen begins (X5).
      { name: 'dela-fragan', widths: [768, 390], async run() {
        const ds = await s.table(); await s.mode('dela', ds); const cost = D.require('tests/task-cost'); await until(() => q('[data-share-who]'), 'the question'); await wait(900);
        const said = (what) => async () => { await wait(300); const who = q('[data-share-who]'); const tabs = q('.dm-center > dm-tabs'); const seen = (sel) => all(sel).filter((x) => x.getClientRects().length); const first = seen('.dm-center .dm-card').find((x) => x !== who); const box = q('.dm-center');
          console.error(`T1 | dela ${what} | ${innerWidth} | ways in ${seen('[data-share-who] button, .dm-center > dm-tabs [role="tab"]').length} | words ${cost.wordsIn(who.innerText + ' ' + (tabs ? tabs.innerText : '')).length} | what was chosen begins ${first ? Math.round((100 * (first.getBoundingClientRect().top - box.getBoundingClientRect().top)) / box.clientHeight) : '-'} % down | windows ${(box.scrollHeight / box.clientHeight).toFixed(2)}`); };
        await shot('paket', { before: said('paket') }); D.shell.store.set({ delaTab: 'github', selectedId: null }); D.shell.store.set({ selectedId: ds.id }); await wait(1200); await shot('github', { before: said('github') });
        const more = q('[data-share-more] button'); if (more) await shot('fler', { before: async () => { await wait(200); more.click(); await wait(300); } });
      } },
      { name: 'gang-dela', widths: [390], async run() {
        const ds = await s.table(); const model = await s.house(); const tabTo = async (id) => { D.shell.store.set({ delaTab: id, selectedId: null }); D.shell.store.set({ selectedId: ds.id }); await wait(1500); };
        await s.mode('dela', ds); await wait(800); await shot('paket'); for (const id of ['github', 'devices', 'share', 'publish', 'cde', 'issues', 'receive']) { D.shell.store.set({ delaTab: id, selectedId: null }); D.shell.store.set({ selectedId: ds.id }); await wait(800); await shot(id); }
        await tabTo('publish'); D.shell.store.set({ selectedId: model.id }); await wait(1500); await shot('publicera-modell'); await tabTo('paket'); q('.dm-center [data-bundle-whole] button').click(); await until(() => q('dialog[open]'), 'the package'); await wait(800); await shot('paketdialog'); q('dialog[open] .dm-dialog-close').click();
      } },
      // Dela, Publicera, with what the page costs to look through: rows, buttons, words and windows, with two datasets and with twelve.
      { name: 'publicera-vald', widths: [390], async run() {
        const ds = await s.table(); const model = await s.house(); const cost = D.require('tests/task-cost');
        const said = (what) => { const card = q('.dm-center .dm-card:has(dm-button[data-text-key="dela.publish.html"])'); const box = q('.dm-center'); let up = card; while (up && up !== document.body && !(up.scrollHeight > up.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(up).overflowY))) up = up.parentElement; const of = up && up !== document.body ? up : box;
          console.error(`T1 | publicera ${what} | ${innerWidth} | windows ${(of.scrollHeight / of.clientHeight).toFixed(2)} | rows ${Array.from(card.querySelectorAll('.dm-row')).filter((x) => x.getClientRects().length).length} | buttons ${Array.from(card.querySelectorAll('dm-button')).filter((x) => x.getClientRects().length).length} | words ${cost.wordsIn(card.innerText).length}`); };
        const at = async (d) => { D.shell.store.set({ delaTab: 'publish', selectedId: null }); D.shell.store.set({ selectedId: d.id }); await until(() => q('.dm-center .dm-card dm-button[data-text-key="dela.publish.html"]'), 'the pages'); await wait(1500); };
        await s.mode('dela', ds); await at(ds); await shot('tabell', { before: async () => said('tabell, 2 datamängder') }); await at(model); await shot('modell', { before: async () => said('modell, 2 datamängder') });
        for (let i = 1; i <= 10; i++) await s.file(`lista${i}.csv`, 'a;b\n1;2\n', 'Lista ' + i); await at(ds); await shot('tolv', { before: async () => said('tabell, 12 datamängder') });
        if (q('[data-publish-many]')) { q('[data-publish-many] summary').click(); await shot('hela', { show: '[data-publish-many]', before: async () => said('hela arbetsytan utfälld') }); }
      } },
      // The handbook's search, with what its hits cost to look through: windows, height and words; also the last hit, with all of them.
      // The handbook's contents: what of the dialog the text has, and the list in windows of its own (J1).
      { name: 'hjalp-innehall', widths: [768, 390], async run() {
        const ds = await s.table(); await s.mode('hantera', ds); await D.ensure(['help']); const p = await D.shell.showHelp(); await p.show('lagen', 'hantera'); await wait(900); const at = (sel) => p.el.querySelector(sel); const row = at('[data-help-where]');
        const said = (what) => async () => { await wait(300); const nav = at('.dm-help-nav'); const text = at('.dm-help-content'); console.error(`T1 | hjalpen ${what} | ${innerWidth} | text ${Math.round((100 * text.clientHeight) / innerHeight)} % of the window | contents ${nav.clientHeight ? (nav.scrollHeight / nav.clientHeight).toFixed(1) + ' windows of ' + nav.clientHeight + ' px' : 'away'} | row ${row && row.getClientRects().length ? row.textContent : '-'}`); };
        await shot('text', { before: said('the text') }); if (row) { row.click(); await shot('innehall', { before: said('the contents') }); }
      } },
      // The handbook's foot, and the version's menu (J3).
      { name: 'j3-foten', widths: [768, 390], async run() {
        const ds = await s.table(); await s.mode('hantera', ds); await D.ensure(['help']); const p = await D.shell.showHelp(); await p.show('anvandarguide'); await wait(900); await shot('foten');
        await shot('versionen', { before: async () => { if (!document.querySelector('[role="menuitem"]')) p.el.querySelector('[data-help-version] button').click(); await wait(400); } });
      } },
      { name: 'hjalp-traffar', widths: [390], async run() {
        const ds = await s.table(); await s.mode('hantera', ds); await D.ensure(['help']); const cost = D.require('tests/task-cost'); const p = await D.shell.showHelp(); const box = p.el.querySelector('.dm-help-content');
        const said = (what) => console.error(`J2 | ${what} | ${innerWidth} | windows ${(box.scrollHeight / box.clientHeight).toFixed(2)} | height ${box.scrollHeight} of ${box.clientHeight} px | hits ${box.querySelectorAll('.dm-help-hit').length} | words ${cost.wordsIn(box.innerText).length}`);
        p.search('spara'); await until(() => box.querySelector('.dm-help-hit'), 'the hits'); await wait(1500); await shot('spara', { before: async () => said('spara') });
        p.search('vägg'); await wait(800); await shot('vagg', { before: async () => said('vägg') });
        const more = box.querySelector('[data-help-all] button'); if (more) { more.click(); await wait(400); await shot('alla', { before: async () => said('vägg, alla') }); }
      } },
      // Inhämta, geodata: what the ready-made services, a word, the national catalogue, an address and the boundaries cost to look through, and the rows of the group in the left column. A list that scrolls by itself is counted as the height of what it holds.
      { name: 'geodata-sok', widths: [390], async run() {
        const ds = await s.table(); await s.mode('hantera', ds); await D.ensure(['sources']); const cost = D.require('tests/task-cost'); const box = q('.dm-center'); const left = q('.dm-left');
        const said = (what) => { const own = Array.from(box.querySelectorAll('.dm-fill')).filter((x) => x.getClientRects().length); const high = own.reduce((n, x) => n - x.clientHeight + x.scrollHeight, box.scrollHeight); const rows = D.shell.modes.get('inhamta').sourceTree.rows().map((r) => r.id); const at = rows.indexOf('group:geodata');
          console.error(`I5 | ${what} | ${innerWidth} | windows ${(high / box.clientHeight).toFixed(2)} | height ${high} of ${box.clientHeight} px | words ${cost.wordsIn(box.innerText).length} | services ${Array.from(box.querySelectorAll('.dm-geodata-ready-item')).filter((x) => x.getClientRects().length && !x.closest('details:not([open])')).length} | rows in Geodatakällor ${rows.indexOf('group:added') - at - 1} | left column ${left.scrollHeight} of ${left.clientHeight} px`); };
        const to = async (id) => { D.shell.store.set({ pendingImportSource: id }); if (D.shell.store.get().mode !== 'inhamta') await D.shell.activate('inhamta'); await wait(1200); };
        const write = async (text) => { const field = box.querySelector('dm-input'); field.value = text; field.dispatchEvent(new Event('input', { bubbles: true })); await wait(400); };
        await to('geodata'); await until(() => box.querySelector('.dm-geodata-ready-item'), 'the services'); await shot('listan', { before: async () => said('listan') });
        for (const [word, name] of [['vägar', 'vagar'], ['kommun', 'kommun']]) { await write(word); await shot(name, { before: async () => said(word) }); }
        await write(''); await to('geoportal'); await shot('portalen', { before: async () => said('Geodataportalen') });
        await to('owngeodata'); await shot('egen', { before: async () => said('egen adress') }); await to('boundaries'); await shot('granser', { before: async () => said('gränser') });
        if (box.querySelector('[data-geodata-page]')) { await to('geodata'); await write('https://karta.exempel.se/geoserver/ows?service=WFS'); await shot('adress', { before: async () => said('inklistrad adress') }); }
      } },
      { name: 'geodata-portalen', take: ['geoportal', 'in Inhämta under'], at: [['traffar', 'const list = () =>']], show: '.dm-center [data-geodata-search]' },
      // Söka, Fråga with two conditions: where its button is without scrolling, and what is seen when the answer comes.
      // S5: a question of what a value is not, with two rows that have none.
      { name: 'fraga-inte', widths: [390], async run() {
        await s.app(); const ds = await s.file('vaggar.csv', 'vägg;material;tjocklek\nY1;Betong;200\nY2;;150\nI1;Trä;95\nI2;Betong;120\nI3;;70\n', 'Väggförteckning'); await s.mode('soka', ds); q('.dm-center dm-tabs').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'fraga' } })); await wait(900); const qt = D.shell.modes.get('soka').queryTab; const cols = qt.state.metas.get(ds.id).columns;
        await qt.setSpec({ from: { datasetId: ds.id }, joins: [], columns: cols.map((c) => ({ source: 0, column: c.name })), where: { op: 'and', items: [{ source: 0, column: cols[1].name, cmp: '!=', value: 'Betong' }] }, orderBy: [], limit: 1000 }); await qt.run(); await until(() => q('[data-fraga-empties]'), 'how many have none', 20000);
        await shot('svar', { before: async () => { q('[data-fraga-empties]').scrollIntoView({ block: 'center' }); } });
      } },
      { name: 'fraga-kor', widths: [390], async run() {
        const ds = await s.table(); await s.mode('soka', ds); q('.dm-center dm-tabs').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'fraga' } })); await wait(900); const qt = D.shell.modes.get('soka').queryTab; const cols = qt.state.metas.get(ds.id).columns;
        await qt.setSpec({ from: { datasetId: ds.id }, joins: [], columns: cols.slice(0, 3).map((c) => ({ source: 0, column: c.name })), where: { op: 'and', items: [{ source: 0, column: cols[2].name, cmp: '>', value: '20' }, { source: 0, column: cols[1].name, cmp: '=', value: 'Plan 1' }] }, orderBy: [], limit: 1000 });
        const box = q('.dm-center'); const button = () => q('.dm-center dm-button[data-text-key="fraga.run"][variant="primary"]'); const head = () => qt.el.lastElementChild.querySelector('h3');
        const said = (what) => { const b = box.getBoundingClientRect(); const r = button().getBoundingClientRect(); const x = head() && head().getBoundingClientRect(); console.error(`T1 | fraga ${what} | ${innerWidth} | windows ${(box.scrollHeight / box.clientHeight).toFixed(2)} | the button ${Math.max(0, Math.round(r.bottom - b.bottom))} px under the edge, ${Math.max(0, (r.bottom - b.bottom) / box.clientHeight).toFixed(2)} windows | row ${Math.round(button().parentElement.getBoundingClientRect().height)} px | the answer's heading ${x ? (x.top >= b.top && x.bottom <= b.bottom ? 'in sight' : 'out of sight') : 'none'}`); };
        await shot('byggd', { before: async () => { box.scrollTop = 0; await wait(200); said('byggd'); } });
        await shot('svar', { before: async () => { box.scrollTop = 0; await qt.run(); await wait(600); said('svar'); } });
      } },
      // Visualisera with no chart saved: what an empty gallery offers, and how long until it stands there.
      { name: 'forslag-direkt', widths: [390], async run() {
        const ds = await s.table(); const model = await s.house(); const cost = D.require('tests/task-cost'); await D.shell.activate('hantera'); await wait(500);
        const said = (what) => { const b = q('.dm-center [data-viz-gallery] .dm-view-body') || q('.dm-center'); console.error(`T1 | forslag ${what} | ${innerWidth} | windows ${(b.scrollHeight / b.clientHeight).toFixed(2)} | suggestions ${b.querySelectorAll('.dm-suggest').length} | words ${cost.wordsIn(b.innerText).length}`); };
        const t0 = performance.now(); D.shell.store.set({ selectedId: ds.id }); await D.shell.activate('visualisera'); const open = performance.now() - t0; await wait(0); const all4 = () => { const x = all('.dm-center .dm-suggest'); return x.length && x.every((e) => e.querySelector('.dm-suggest-picture > *')); }; let done = 0; for (let i = 0; i < 100 && !done; i++) { if (all4()) done = performance.now() - t0; else await wait(50); }
        console.error(`T1 | forslag tid | open ${Math.round(open)} ms | the pictures ${done ? Math.round(done) + ' ms' : 'never here'}`);
        await wait(1500); await shot('tabell', { before: async () => said('tabell') }); await s.mode('visualisera', model); await wait(4000); await shot('modell', { before: async () => said('modell') });
        q('[data-course="new-chart"]').click(); await until(() => q('dialog[open] .dm-op-tile'), 'the kinds'); await wait(3500); await shot('rutan', { before: async () => { const b = q('dialog[open] .dm-dialog-body') || q('dialog[open]'); console.error(`T1 | forslag rutan | ${innerWidth} | windows ${(b.scrollHeight / b.clientHeight).toFixed(2)} | words ${cost.wordsIn(b.innerText).length} | ${all('dialog[open] .dm-op-tile strong').map((e) => e.textContent).join(', ')}`); } });
      } },
      // The ways to a model's drawings, and what stands with them (X2).
      { name: 'ritningar-ingang', widths: [390], async run() {
        const ds = await s.house(); const cost = D.require('tests/task-cost'); const said = (what) => { const head = q('.dm-center .dm-view-head'); const hr = head.getBoundingClientRect(); const seen = Array.from(head.querySelectorAll('button')).filter((e) => { const r = e.getBoundingClientRect(); const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.width && x && e.contains(x); }); console.error(`T1 | ritningar ${what} | ${innerWidth} | head ${Math.round(hr.height)} px | presses in it ${seen.map((e) => (e.getAttribute('aria-label') || e.innerText).trim()).join(', ')} | words ${cost.wordsIn(q('.dm-center').innerText).length}`); };
        for (const mode of ['bearbeta', 'rita']) { await s.mode(mode, ds); await until(() => q('.dm-center [data-view-tabs]') && !q('.dm-model-loading'), 'the model', 60000); await wait(2500); await shot(mode + '-3d', { before: async () => said(mode + ' 3d') }); }
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } })); await until(() => q('[data-model-plan] .dm-model-plan-map'), 'the plan', 60000); await wait(1500); await shot('rita-2d', { before: async () => said('rita 2d') });
        D.shell.store.set({ openModelDrawings: { datasetId: ds.id } }); await D.shell.activate('visualisera'); await until(() => q('[data-drawing-preview][src]'), 'a drawing', 90000); await wait(3000); await shot('ritningen', { before: async () => said('ritningen') });
        q('[data-chart-tool="export"] button').click(); await until(() => q('dialog[open]'), 'the export'); await wait(500); await shot('exportera');
      } },
      // The menu Data of a model, and the formats of Exportera (X3).
      { name: 'data-och-format', widths: [390], async run() {
        const ds = await s.house(); const cost = D.require('tests/task-cost');
        for (const mode of ['bearbeta', 'rita']) { await s.mode(mode, ds); await until(() => q('.dm-center [data-view-tabs]') && !q('.dm-model-loading'), 'the model', 60000); await wait(2500); await shot(mode + '-data', { before: async () => {
          const b = /** @type {any} */ (document.querySelector('[data-model-group="data"]')); const opened = () => /** @type {any} */ (Array.from(document.querySelectorAll('.dm-menu')).find((x) => x.getClientRects().length)); if (!opened()) b.querySelector('button').click(); await wait(400); const m = opened(); const items = Array.from(m ? m.querySelectorAll('[role^="menuitem"]') : []); const r = m ? m.getBoundingClientRect() : { height: 0 };
          console.error(`T1 | data ${mode} | ${innerWidth} | choices ${items.length} | headings ${b.items().filter((x) => x.separator && x.label).length} | menu ${Math.round(r.height)} px, scrolls ${m ? (m.scrollHeight / m.clientHeight).toFixed(2) : 0} | ${b.items().map((x) => (x.separator ? '— ' : '') + x.label).join('; ')}`); } }); const menus = D.require('ui/menu'); if (menus.current()) menus.current().close(false); await wait(300); }
        const table = await s.table(); for (const [what, of] of /** @type {any[]} */ ([['modell', ds], ['tabell', table]])) { await s.mode('exportera', of); await until(() => q('.dm-center dm-select'), 'the form', 30000); await wait(1500); await shot('exportera-' + what, { before: async () => { const c = q('.dm-center'); const f = Array.from(c.querySelectorAll('dm-select')).find((x) => /** @type {any} */ (x).options.length > 8);
          console.error(`T1 | exportera ${what} | ${innerWidth} | formats in the list ${/** @type {any} */ (f).options.length}, seen ${/** @type {any} */ (f).offsetParent ? 'yes' : 'no'} | buttons ${Array.from(c.querySelectorAll('[data-format]')).map((x) => /** @type {any} */ (x).innerText.trim()).join(', ') || 'none'} | words ${cost.wordsIn(c.innerText).length} | windows ${(c.scrollHeight / c.clientHeight).toFixed(2)}`); } }); }
      } },
      // A unit written for every column of a table, as it is done: in Hantera where the cells are written in (H2), else in Bearbeta's form for a column.
      { name: 'kolumnuppgifter', widths: [390], async run() {
        const ds = await s.table(); const units = ['st', 'nr', 'm²', 'st', 'dag', 'text']; let presses = 0; const press = (x) => { presses++; (x.querySelector('button') || x).click(); }; const key = (x, k) => x.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
        D.shell.store.set({ datasetTab: 'columns' }); await s.mode('hantera', ds); const grid = await until(() => { const x = q('[data-dataset-page] dm-table'); return x && x.querySelector('.dm-tr') ? x : null; }, 'the columns'); await wait(500); const at = Math.max(...Array.from(grid.querySelectorAll('.dm-th')).filter((x) => x.getBoundingClientRect().right <= grid.getBoundingClientRect().right + 1).map((x) => grid.columns.findIndex((c) => (c.label || c.key) === x.textContent.trim())));
        const seen = grid.columns.slice(0, at + 1).map((c) => c.label).join(', '); const wide = Math.round(grid.querySelector('.dm-table-head').getBoundingClientRect().width); await shot('kolumner'); const t0 = performance.now(); const names = (await D.require('data/datasets').columns(ds.id)).map((c) => c.name);
        const unit = grid.columns.findIndex((c) => c.key === 'unit'); const first = grid.querySelector('.dm-tr').querySelectorAll('.dm-td:not(.dm-rownum)')[unit]; let way = 'Hantera';
        if (first.hasAttribute('data-writes')) { press(first); for (let i = 0; i < names.length; i++) { const field = await until(() => q('[data-dataset-page] .dm-cell-editor'), 'the field'); field.value = units[i]; if (i === 1) await shot('skriver', { before: async () => {} }); key(field, 'Enter'); await wait(60); } }
        else { way = 'Bearbeta'; presses++; await s.mode('bearbeta', ds); for (let i = 0; i < names.length; i++) { const table = await until(() => { const x = q('.dm-center dm-table'); return x && x.querySelector('.dm-tr') ? x : null; }, 'the rows'); const th = table.querySelectorAll('.dm-th:not(.dm-rownum)')[i]; press(th.querySelector('.dm-th-pick') || th); const act = await until(() => all('.dm-right .dm-list-item').find((x) => x.textContent.trim() === D.t('op.set_label')), 'the action'); await wait(200); press(act); const field = await until(() => all('dialog[open] dm-input').find((x) => (x.getAttribute('label') || '').startsWith('Enhet')), 'the unit'); field.value = units[i]; field.dispatchEvent(new Event('input', { bubbles: true })); if (i === 1) await shot('skriver', { before: async () => {} }); press(q('dialog[open] dm-button[variant="primary"]')); await until(() => !q('dialog[open]'), 'the dialog gone'); await wait(300); } }
        await until(async () => (await D.require('data/datasets').columns(ds.id)).every((c, i) => c.unit === units[i]), 'the units kept', 20000);
        console.error(`T1 | kolumner | ${innerWidth} | in ${way} | presses for ${names.length} units ${presses} | ${Math.round(performance.now() - t0)} ms by the scene | seen without scrolling: ${seen} | table ${wide} of ${Math.round(grid.getBoundingClientRect().width || 0)} px`);
      } },
      // A column's figures read and the rows sorted, by the heading: what is pressed, and whether the rows keep their order.
      { name: 'kolumnrubrik', widths: [390], async run() {
        const ds = await s.table(); await s.mode('bearbeta', ds); const table = await until(() => { const x = q('.dm-center dm-table'); return x && x.querySelector('.dm-tr') ? x : null; }, 'the rows');
        const rows = () => Array.from(table.querySelectorAll('.dm-tr')).sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top)).map((x) => x.textContent.replace(/^\d+/, '')).join('|'); const head = () => Array.from(table.querySelectorAll('.dm-th')).find((x) => x.textContent.trim().startsWith('Area'));
        table.showColumn(table.columns.find((c) => (c.label || c.key).startsWith('Area')).key); await wait(300); await shot('fore-tryck'); const before = rows(); const press = async () => { const th = head(); (th.querySelector('.dm-th-pick') || th).click(); await wait(900); };
        await press(); const kept = rows() === before; const sheet = Math.round(innerWidth); await shot('statistik', { before: async () => {} }); let back = 0; while (rows() !== before && back < 4) { await press(); back++; }
        const arrow = head().querySelector('.dm-th-sort'); const r = arrow && arrow.getBoundingClientRect(); const w = head().getBoundingClientRect();
        console.error(`T1 | rubrik | ${sheet} | the rows keep their order ${kept ? 'yes' : 'no'} | presses to get it back ${back} | heading ${Math.round(w.width)} x ${Math.round(w.height)} px | arrow ${r ? Math.round(r.width) + ' x ' + Math.round(r.height) + ' px' : 'none'} | table ${Math.round(table.querySelector('.dm-table-head').getBoundingClientRect().width)} px wide | stops for the keyboard ${table.querySelectorAll('.dm-table-head button').length}`);
      } },
      // The form of a model's drawing (V5): what stands in front, how many words and how many windows, and with Fler alternativ open.
      { name: 'ritningsval', widths: [768, 390], async run() {
        const ds = await s.drawn({ style: true }); const cost = D.require('tests/task-cost'); await sheets(ds); await wait(1500); const form = () => q('[data-drawing-form]'); const body = () => { let x = form(); while (x.parentElement && !/auto|scroll/.test(getComputedStyle(x).overflowY)) x = x.parentElement; return x; };
        const said = (what) => { const b = body(); const shown = Array.from(form().querySelectorAll('dm-select, dm-input, dm-switch')).filter((x) => x.getClientRects().length && !(x.closest('details:not([open])'))); console.error(`T1 | ritningsval ${what} | ${innerWidth} | words ${cost.wordsIn(b.innerText).length}, in the form ${cost.wordsIn(form().innerText).length} | windows ${(b.scrollHeight / b.clientHeight).toFixed(2)}, the form ${Math.round(form().getBoundingClientRect().height)} px | fields ${shown.map((x) => x.getAttribute('label')).join(', ')} | sections ${Array.from(form().querySelectorAll('summary')).filter((x) => x.getClientRects().length).map((x) => x.textContent.trim()).join(', ')} | buttons ${Array.from(form().querySelectorAll('button')).filter((x) => x.getClientRects().length && !x.closest('dm-select')).map((x) => x.textContent.trim() || x.getAttribute('aria-label')).join(', ')}`); };
        const list = (await D.require('data/model-drawings').read(ds.id)).drawings; for (const [kind, what] of [['plan', 'plan'], ['section', 'sektion']]) { const e = q('[data-drawing-pick]'); e.value = String(list.findIndex((d) => d.kind === kind)); e.dispatchEvent(new Event('change', { bubbles: true })); await drawnSheet(); await wait(1200); await shot(what, { show: '[data-drawing-pick]', before: async () => { await wait(500); said(what); } }); }
        if (q('[data-drawing-more]')) { await shot('fler', { show: '[data-drawing-more]', before: async () => { q('[data-drawing-more]').open = true; await wait(300); said('fler alternativ'); } }); }
      } },
      // Whether Fler alternativ stays open (P-3310): first with only the window's size changed, then with the theme changed too.
      { name: 'vikning', widths: [768, 390], async run() {
        const ds = await s.drawn({ style: true }); await sheets(ds); await wait(1500); const theme = D.require('ui/theme'); const set = theme.set; const more = () => q('[data-drawing-more]'); let was = more();
        const said = (what) => async () => { await wait(1500); console.error(`T1 | vikning ${what} | ${innerWidth} | ${theme.effective()} | open ${more().open ? 'yes' : 'no'} | the same form ${more() === was ? 'yes' : 'no'}`); was = more(); was.open = true; await wait(100); };
        was.open = true; await wait(200); theme.set = () => {}; try { await shot('storlek', { before: said('size') }); } finally { theme.set = set; } await shot('tema', { before: said('theme') });
      } },
      // Regex without a pattern and with one that 58 of 64 rooms match (A8): what is seen, how far it is scrolled, and how many presses show a value that does not match.
      // K4: an IDS file's page with two models, the second of them shown last: its length in windows, its controls, and what is folded.
      { name: 'ids-sidan', widths: [768, 390], async run() {
        await s.app(); const first = await s.house(); const other = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Hus B'); void first;
        const file = await s.file('krav.ids', '<?xml version="1.0"?><ids xmlns="http://standards.buildingsmart.org/IDS"><info><title>Krav</title></info><specifications><specification name="Väggar har namn" ifcVersion="IFC4"><applicability minOccurs="0" maxOccurs="unbounded"><entity><name><simpleValue>IFCWALL</simpleValue></name></entity></applicability><requirements><attribute cardinality="required"><name><simpleValue>Name</simpleValue></name></attribute></requirements></specification></specifications></ids>', 'Kraven');
        await s.mode('kontrollera', other); await wait(900); await s.mode('kontrollera', file); await until(() => q('[data-kontrollera-ids-run]') && q('[data-ids-lint]') && q('[data-loin-spec]'), 'the page', 30000); await wait(600);
        const said = (what) => async () => { await wait(400); const page = q('.dm-center'); const shown = all('.dm-center dm-button, .dm-center dm-select').filter((x) => x.getClientRects().length && !x.closest('details:not([open]) > :not(summary)')); const box = (() => { let x = q('[data-kontrollera-ids-run]'); while (x && !/auto|scroll/.test(getComputedStyle(x).overflowY)) x = x.parentElement; return x || page; })();
          console.error(`T1 | ids-sidan ${what} ${innerWidth} | windows ${(box.scrollHeight / box.clientHeight).toFixed(2)} (${box.scrollHeight}/${box.clientHeight}) | buttons ${shown.filter((x) => x.localName === 'dm-button').length} selects ${shown.filter((x) => x.localName === 'dm-select').length} | words ${D.require('tests/task-cost').wordsIn(page.innerText).length || D.require('tests/task-cost').wordsIn(page.innerText)} | model ${q('[data-kontrollera-ids-model]').value === other.id ? 'the last shown' : 'another'}`); };
        await shot('hopfallt', { before: said('hopfallt') }); await shot('fler', { before: async () => { q('[data-kontrollera-ids-more]').open = true; await said('fler')(); q('[data-kontrollera-ids-more]').scrollIntoView({ block: 'start' }); } });
      } },
      // C2: the form of a new AI as it opens, for Ollama, with its options open, and after a key that is refused.
      { name: 'ai-ny', widths: [768, 390], async run() {
        await s.app(); const p = D.require('ai/providers'); const real = p.testKey; p.testKey = async () => ({ ok: false, message: D.t('ai.test.401', { host: 'api.anthropic.com', status: '401', detail: '' }).trim() }); void D.require('ui/bearbeta/ai-providers').edit(null); const dlg = await until(() => { const k = q('dialog[open] [data-ai-form-key]'); return k && k.closest('dialog'); }, 'the form'); await wait(500);
        const said = (what) => async () => { await wait(300); const shown = Array.from(dlg.querySelectorAll('button, select, input, summary, textarea')).filter((x) => x.getClientRects().length && !x.closest('details:not([open]) > :not(summary)')); const body = dlg.querySelector('.dm-dialog-body');
          console.error(`T1 | ai-ny ${what} ${innerWidth} | controls ${shown.length} | words ${D.require('tests/task-cost').wordsIn(dlg.innerText).length} | height ${Math.round(dlg.getBoundingClientRect().height)} of ${innerHeight} | windows ${((dlg.getBoundingClientRect().height - body.clientHeight + body.scrollHeight) / innerHeight).toFixed(2)}`); };
        try {
          await shot('oppnas', { before: said('oppnas') }); const service = dlg.querySelector('dm-select'); const to = (v) => { service.value = v; service.dispatchEvent(new Event('change')); }; to('ollama'); await shot('ollama', { before: said('ollama') }); to('anthropic'); const key = dlg.querySelector('[data-ai-form-key]'); key.value = 'sk-prov'; key.dispatchEvent(new Event('input')); dlg.querySelector('.dm-dialog-actions dm-button[variant="primary"] button').click(); await until(() => dlg.querySelector('[data-ai-form-status="error"]'), 'the refusal'); await shot('fel-nyckel', { before: said('fel-nyckel') }); to(''); await shot('egen', { before: said('egen') });
        } finally { p.testKey = real; dlg.close(); }
      } },
      { name: 'regex-exempel', widths: [768, 390], async run() {
        const ds = await s.table(); await s.mode('analysera', ds); await D.require('tests/open-check').analysis(document, 'regex'); const box = await until(() => q('.dm-regex-preview'), 'the values'); await until(() => q('.dm-regex-preview tbody tr'), 'the values', 20000); await wait(600);
        const said = (what) => async () => { await wait(400); const b = q('.dm-regex-preview'); const page = (() => { let x = b.parentElement; while (x && !/auto|scroll/.test(getComputedStyle(x).overflowY)) x = x.parentElement; return x || document.body; })(); const first = b.querySelector('tbody tr').getBoundingClientRect(); const fields = Array.from(q('.dm-center').querySelectorAll('dm-select, dm-input, dm-switch')).filter((x) => x.getClientRects().length && !x.closest('details:not([open])'));
          console.error(`T1 | regex ${what} | ${innerWidth} | the list ${(b.scrollHeight / b.clientHeight).toFixed(2)} of its box | the page ${(page.scrollHeight / page.clientHeight).toFixed(2)} windows | first value at ${Math.round(first.top)} of ${innerHeight} px | last at ${Math.round(Array.from(b.querySelectorAll('tbody tr')).pop().getBoundingClientRect().bottom)} | rows ${b.querySelectorAll('tbody tr').length} | fields ${fields.length}: ${fields.map((x) => x.getAttribute('label')).join(', ')}`); };
        void box; await shot('utan-monster', { before: said('utan') }); const field = all('.dm-center dm-input').find((x) => x.getAttribute('label') === D.t('regex.pattern')); field.value = '[1-9]$'; field.dispatchEvent(new Event('input', { bubbles: true })); await until(() => q('.dm-regex-preview mark'), 'the matches', 20000); await wait(600); await shot('med-monster', { before: said('med') });
      } },
      // Statistik on a table of forty columns with figures (A5): what the choice of columns takes, and how far it is to the button Kör.
      { name: 'fyrtio-kolumner', widths: [768, 390], async run() {
        await s.app(); const names = Array.from({ length: 40 }, (_x, i) => `Mått ${i + 1}`); const ds = await D.require('data/datasets').create({ name: 'Mätserie Kvarnen', columns: names.map((name) => ({ name, type: 'number' })), rows: Array.from({ length: 20 }, (_x, r) => names.map((_n, c) => (r + 1) * (c + 2) / 4)) });
        await s.mode('analysera', ds); await until(() => q('.dm-columns-pick'), 'the columns', 30000); await wait(800); const cost = D.require('tests/task-cost');
        const said = (what) => async () => { await wait(300); const c = q('.dm-center'); const b = q('.dm-columns-pick'); const seen = b.getClientRects().length > 0; const run = q('.dm-stats-result').getBoundingClientRect(); const own = b.closest('.dm-stack-sm:not([data-stats-pick])').getBoundingClientRect();
          console.error(`T1 | kolumnval ${what} | ${innerWidth} | switches ${all('.dm-columns-pick dm-switch').filter((x) => x.getClientRects().length).length} | the list ${seen ? (b.scrollHeight / b.clientHeight).toFixed(2) + ' of its box' : 'closed'} | the choice ${Math.round(own.height)} px | the answer at ${Math.round(run.top)} of ${innerHeight} | words ${cost.wordsIn(c.innerText).length}`); };
        await shot('valet', { before: said('som det möts') }); const b = q('[data-stats-change] button'); if (b) { b.click(); await wait(300); await shot('listan', { before: said('listan öppen') }); }
      } },
      // Beskrivande (A3): how long it is to the answer and what is pressed for it, then the same answer from R, which was the way before; one column drawn; and the code.
      { name: 'beskrivande-direkt', widths: [768, 390], async run() {
        const ds = await s.table(); const at = performance.now(); await s.mode('analysera', ds); await until(() => q('.dm-stats-say'), 'the answer', 30000); const own = Math.round(performance.now() - at); const top = () => Math.round(q('.dm-stats-say').getBoundingClientRect().top); const buttons = () => all('.dm-center :is(dm-button, dm-select)').filter((x) => x.getClientRects().length).length;
        await wait(600); await shot('svaret', { before: async () => { await wait(200); console.error(`T1 | beskrivande in the app | ${innerWidth} | ${own} ms from Analysera, 0 presses | the answer at ${top()} of ${innerHeight} px | buttons and choices ${buttons()}`); } });
        const pick = all('.dm-columns-pick dm-switch').filter((x) => x.checked); for (const x of pick.slice(1)) { x.checked = false; x.dispatchEvent(new Event('change', { bubbles: true })); } await until(() => q('.dm-stats-result img'), 'the picture', 30000); await wait(500); await shot('en-kolumn');
        q('[data-stats-code] summary').click(); await wait(500); await shot('koden', { show: '[data-stats-code]' });
        const stats = D.require('analysis/stats'); const columns = (await D.require('data/datasets').columns(ds.id)).filter((c) => /integer|number/.test(c.type)).map((c) => c.name); const cost = []; for (let i = 0; i < 2; i++) { const t0 = performance.now(); await stats.run('describe', { columns }, ds); cost.push(Math.round(performance.now() - t0)); } console.error(`T1 | beskrivande in R | first ${cost[0]} ms, then ${cost[1]} ms, and 1 press`);
      } },
      // A dashboard of six charts: the buttons on its cards, what can be reached, and how long it is.
      { name: 'sex-diagram', widths: [390], async run() {
        const ds = await s.table(); const { charts, suggest, dashboards } = await D.ensure(['visualisera'], () => ({ charts: D.require('viz/charts'), suggest: D.require('viz/suggest'), dashboards: D.require('viz/dashboards') })); const fits = (await suggest.forDataset(ds)).filter((x) => x.chart.kind === 'vega'); const dash = dashboards.create('Rummen');
        for (let i = 0; i < 6; i++) { const saved = await charts.save(Object.assign({}, fits[i % fits.length].chart, { name: 'Diagram ' + (i + 1) })); dash.items.push({ chartId: saved.id, span: 1 }); } const kept = await dashboards.save(dash); D.shell.store.set({ openDashboardId: kept.id, selectedId: ds.id }); await D.shell.activate('visualisera'); await until(() => all('[data-dashboard] .dm-chart-preview canvas').length === 6, 'six charts', 60000); await wait(1500);
        const said = () => { const b = q('[data-dashboard] .dm-view-body') || q('.dm-center'); const own = all('.dm-dashboard-grid article button'); const covered = own.filter((e) => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !(x && (e.contains(x) || (x.closest && x.closest('dm-button, dm-menu-button') === e.closest('dm-button, dm-menu-button') && e.closest('dm-button, dm-menu-button')))); }).length; b.scrollTop = 0; b.scrollLeft = 0; const chart = q('.dm-dashboard-grid .dm-chart-preview').getBoundingClientRect();
          console.error(`T1 | sex diagram | ${innerWidth} | windows ${(b.scrollHeight / b.clientHeight).toFixed(2)} | sideways ${(b.scrollWidth / b.clientWidth).toFixed(2)} | buttons on the cards ${own.filter((e) => !e.closest('.dm-link') && !e.matches('.dm-link')).length} | not to be reached ${covered} | a chart ${Math.round(chart.width)} px wide`); };
        await shot('dashboard', { before: async () => { await wait(1200); said(); } });
        if (q('[data-dash-item]')) await shot('menyn', { before: async () => { q('[data-dash-item] button').click(); await wait(400); } });
      } },
      // The review before sharing (G2): what is read before the choices, with two finds and with ten.
      { name: 'granska-fore', widths: [768, 390], async run() {
        await s.app(); const datasets = D.require('data/datasets'); await D.ensure(['share']); const top = () => Array.from(document.querySelectorAll('dialog[open]')).pop();
        const few = await datasets.create({ name: 'Boende', columns: [{ name: 'namn', type: 'text' }, { name: 'e-post', type: 'text' }, { name: 'rum', type: 'integer' }], rows: [['Anna Provsson', 'anna@exempel.invalid', 1], ['Bo Provman', 'bo@exempel.invalid', 2]] });
        const cols = Array.from({ length: 10 }, (_x, i) => `E-post till bostad ${i + 1}`); const many = await datasets.create({ name: 'Kontakter', columns: cols.map((name) => ({ name, type: 'text' })), rows: [1, 2].map((r) => cols.map((_n, i) => `boende${r}.${i}@exempel.invalid`)) }); D.shell.store.set({ datasets: await datasets.list('all') });
        const said = (what) => async () => { await wait(300); const x = top(); const b = x.querySelector('.dm-dialog-body') || x; const shown = (e) => e.getClientRects().length > 0 && !e.closest('details:not([open]) > :not(summary)');
          console.error(`T1 | granskning ${what} | ${innerWidth} | words ${D.require('tests/task-cost').wordsIn(x.innerText).length} | choices ${Array.from(x.querySelectorAll('select')).filter(shown).length} | the dialog ${Math.round(x.getBoundingClientRect().height)} of ${innerHeight} | windows ${(b.scrollHeight / b.clientHeight).toFixed(2)} | first choice at ${Math.round(x.querySelector('select').getBoundingClientRect().top - x.getBoundingClientRect().top)} px`); };
        const review = D.require('ui/share/review'); void review.review(D.shell.ctx, [few.id], { to: { kind: 'bundle' } }); await until(() => top() && top().querySelector('select'), 'the review', 30000); await shot('tva-fynd', { before: said('two finds') });
        const fold = top().querySelector('[data-review-how]'); if (fold) { fold.open = true; await shot('sa-fungerar', { before: said('opened') }); } for (const e of top().querySelectorAll('dm-select')) { /** @type {any} */ (e).value = 'keep'; e.dispatchEvent(new Event('change')); } if (fold) { fold.open = false; await shot('allt-behalls', { before: said('all kept') }); } top().close(); await wait(200);
        void review.review(D.shell.ctx, [many.id], { to: { kind: 'bundle' } }); await until(() => top() && top().querySelectorAll('select').length > 9, 'the review of ten', 30000); await shot('tio-fynd', { before: said('ten finds') }); top().close();
      } },
      // Back from the review to the box before it (D4): what the box has when it comes again, and how the three buttons stand.
      { name: 'tillbaka-granskning', widths: [768, 390], async run() {
        await s.app(); const datasets = D.require('data/datasets'); await D.ensure(['share']); const t = D.t; const top = () => Array.from(document.querySelectorAll('dialog[open]')).pop();
        for (const name of ['Boende norr', 'Boende söder', 'Boende öster']) await datasets.create({ name, columns: [{ name: 'namn', type: 'text' }, { name: 'e-post', type: 'text' }], rows: [['Anna Provsson', 'anna@exempel.invalid'], ['Bo Provman', 'bo@exempel.invalid']] }); D.shell.store.set({ datasets: await datasets.list() });
        const titled = (key) => until(() => top() && top().querySelector('h2').textContent === t(key) && top(), key, 30000); const button = (label) => Array.from(top().querySelectorAll('.dm-dialog-actions button')).find((x) => x.textContent.trim() === label);
        const said = (what) => async () => { await wait(300); const on = Array.from(top().querySelectorAll('dm-switch')); const rows = new Set(Array.from(top().querySelectorAll('.dm-dialog-actions button')).map((x) => Math.round(x.getBoundingClientRect().top))).size; console.error(`T1 | tillbaka ${what} | ${innerWidth} | switches on ${on.filter((x) => /** @type {any} */ (x).checked).length} of ${on.length} | buttons ${top().querySelectorAll('.dm-dialog-actions button').length} in ${rows} rows`); };
        void D.require('ui/share/bundle').shareBundle(D.shell.ctx); await titled('bundle.title'); for (const x of top().querySelectorAll('dm-switch')) if (/söder|öster/.test(x.getAttribute('label'))) { /** @type {any} */ (x).checked = false; x.dispatchEvent(new Event('change')); } top().querySelector(`dm-input[label="${t('bundle.name')}"]`).value = 'Till grannen';
        await shot('rutan', { before: said('the box') }); button(t('bundle.create')).click(); await titled('review.title'); await shot('granskningen', { before: said('the review') });
        button(t('common.back')).click(); await titled('bundle.title'); await shot('rutan-igen', { before: said('the box again') }); top().close();
      } },
      // One description, in one place (H1): the dataset's page and the portal's tab, with the inspector as it stands at the width.
      { name: 'beskrivningen', widths: [768, 390], async run() {
        const ds = await s.table(); await s.mode('hantera', ds); const t = D.t; const kit = D.require('tests/task-cost');
        const said = (what) => async () => { await wait(500); const c = q('.dm-center .dm-view-body'); const seen = (sel) => all(sel).filter((e) => e.getClientRects().length && !e.closest('details:not([open]) > :not(summary), [closed] .dm-collapsible-body'));
          const about = seen('.dm-center :is(dt, .dm-label), .dm-right :is(dt, .dm-label)').map((e) => e.textContent.trim()); const times = (key) => about.filter((x) => x === t(key)).length;
          console.error(`T1 | beskrivning ${what} | ${innerWidth} | ${t('common.description')} ${times('common.description')} | ${t('common.size')} ${times('common.size')} | ${t('datasets.tags')} ${times('datasets.tags')} | fields ${seen('.dm-center :is(input, select, textarea), .dm-right :is(input, select, textarea)').length} | windows ${(c.scrollHeight / c.clientHeight).toFixed(2)} | words ${kit.wordsIn(c.innerText).length} + ${kit.wordsIn((q('.dm-right') || {}).innerText || '').length}`); };
        await until(() => q('.dm-center dm-kv'), 'the card'); await shot('oversikt', { before: said('the page') });
        const edit = q('[data-about-edit="description"]'); if (edit) { edit.click(); await wait(200); await shot('oversikt-skriv', { before: said('written') }); document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(200); }
        all('.dm-center dm-tabs [role="tab"]').find((x) => x.textContent.trim() === t('dcat.tab')).click(); await until(() => all('.dm-center dm-input').some((x) => x.getAttribute('label') === t('dcat.publisher')), 'the form'); await shot('portalen', { before: said('the portal') });
        const own = q('[data-dcat-own]'); if (own) { own.checked = true; own.dispatchEvent(new Event('change')); await shot('portalen-egen', { before: said('a text of its own') }); }
        const house = await s.house(); await s.mode('hantera', house); const first = await until(() => all('.dm-center dm-tabs [role="tab"]').find((x) => x.textContent.trim() === t('datasets.overview')), 'the tabs'); first.click(); await until(() => q('[data-model-fold="facts"]'), 'the model'); await shot('modellen', { before: said('a model') });
      } },
      // A wall drawn and ended with Esc, and Vägg chosen in the menu once more: whether the next click draws (R5).
      { name: 'verktyget-igen', widths: [390], async run() {
        await s.draw(await s.house()); await storey(); const held = () => { const v = q('[data-model-plan] .dm-model-plan-map')._dmStorey; return !!(v && v.tool && v.tool()); };
        await s.menu('build', 'wall'); await wait(900); const first = held(); await s.menu('build', 'wall'); await wait(900); await shot('igen', { before: async () => { await wait(200); console.error(`T1 | vagg igen | ${innerWidth} | in hand after the first choice ${first}, after the second ${held()}`); } });
      } },
      { name: 'gang-rita', widths: [390], async run() {
        await s.app(); await s.mode('rita'); await shot('fragan'); const ds = await s.house(); const wall = Number((await D.require('data/model').rowsOf(ds.id, "select id from data where typ like 'IfcWall%' order by id"))[0].id); await s.draw(ds); await storey(); await shot('planen');
        const items = (name) => D.shell.el.querySelector(`[data-model-tools-group="${name}"]`).items().flatMap((x) => [x].concat(x.items || [])); const taken = async (name) => { items('build').find((x) => x.id === name).onSelect(); await wait(700); };
        const menu = (label) => async () => { const b = Array.from(D.shell.el.querySelectorAll('.dm-toolrow button')).find((x) => x.getClientRects().length && (x.textContent.trim() || x.getAttribute('aria-label') || '').startsWith(label)); if (b) { b.click(); await wait(400); } }; const shut = () => { for (const x of document.querySelectorAll('.dm-menu')) x.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); };
        for (const [id, label] of [['meny-lagg-till', 'Lägg till'], ['meny-andra', 'Ändra'], ['meny-visa', 'Visa'], ['meny-data', 'Data']]) { await shot(id, { before: menu(label) }); shut(); }
        for (const name of ['wall', 'door', 'roof', 'stair', 'space']) { await taken(name); await shot('verktyg-' + name); }
        await s.draw(ds, [wall]); await storey(); await shot('vagg-vald');
      } },
      // A tool's fields on a phone: how much of the window the plan has and how far the fields are scrolled, folded to a row and opened (R3).
      { name: 'falten-pa-telefon', widths: [390], async run() {
        await s.draw(await s.house()); await storey();
        const said = (what) => { const dock = q('[data-model-tools-dock]:not([hidden])'); const plan = q('.dm-model-plan:not([hidden])'); const tall = (e) => (e ? Math.round((100 * e.getBoundingClientRect().height) / innerHeight) : 0);
          console.error(`T1 | falten ${what} | ${innerWidth} | plan ${tall(plan)} % | fields ${tall(dock)} % | windows ${dock ? (dock.scrollHeight / dock.clientHeight).toFixed(2) : '-'}`); };
        for (const name of ['wall', 'roof', 'stair', 'door']) {
          await s.menu('build', name); await wait(700); await shot(name, { before: async () => { await wait(200); said(name); } });
          // The window is made narrow for each picture, so the row is opened then.
          await shot(name + '-oppen', { before: async () => { await wait(200); const fold = q('[data-model-tools-fold]'); if (fold && !fold.open) { fold.querySelector('summary').click(); await wait(300); } said(name + '-oppen'); } });
        }
      } },
      // A chart proposed, changed, left and opened again: what it takes to keep it, and what is asked on the way (V3).
      { name: 'diagram-sparas', widths: [768, 390], async run() {
        const ds = await s.table(); await s.mode('visualisera', ds); const t = D.t; const { charts } = await D.ensure(['visualisera'], () => ({ charts: D.require('viz/charts') }));
        const left = (sel) => D.shell.el.querySelector('.dm-left ' + sel); const settled = async () => { await until(() => q('.dm-chart-preview canvas, .dm-chart-preview svg'), 'the chart'); await wait(1800); };
        const asked = () => { const d = document.querySelector('dialog[open]'); const text = d ? d.textContent.replace(/\s+/g, ' ').trim() : ''; return { d, words: text ? text.split(' ').length : 0 }; };
        const said = (what) => async () => { await wait(300); const head = q('.dm-view-head'); console.error(`T1 | diagram ${what} | ${innerWidth} | in the list ${(await charts.list()).length} | question ${asked().words} words | head ${head ? Math.round(head.getBoundingClientRect().height) : 0} px: ${head ? Array.from(head.querySelectorAll('dm-button, [data-chart-saved]')).filter((e) => e.getClientRects().length).map((e) => e.getAttribute('label') || e.textContent).join(', ') : '-'}`); };
        const propose = async () => { left('[data-course="new-chart"] button').click(); (await until(() => document.querySelector('dialog[open] .dm-suggest'), 'the proposals')).click(); await settled(); };
        await propose(); await shot('forslag', { before: said('proposed') });
        const name = q('[data-chart-name]') || D.shell.el.querySelector('[data-chart-name]'); name.value = 'Rum per våning'; name.dispatchEvent(new Event('input', { bubbles: true })); await wait(1800); await shot('andrat', { before: said('changed') });
        left('[data-viz-gallery]').click(); await wait(900); await shot('lamnat', { before: said('left after a change') }); const { d } = asked(); if (d) { d.querySelector('dm-button[variant="primary"] button').click(); await wait(700); }
        await propose(); left('[data-viz-gallery]').click(); await wait(900); await shot('bara-tittat', { before: said('left only looked at') });
      } },
      // The storey's button in the row, and Ny våning in Lägg till (R4).
      { name: 'r4-vaning', widths: [390], async run() {
        const ds = await s.house(); await s.draw(ds); q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } })); await until(() => { const m = q('[data-model-tools-storey]'); return m && m.getAttribute('short'); }, 'a plan', 30000); await wait(1500);
        const m = q('[data-model-tools-storey]'); console.error(`R4 | ${innerWidth} | the button says "${m.hasAttribute('icon-only') ? '' : m.labelEl.textContent}", ${Math.round(m.getBoundingClientRect().width)} px, row ${q('.dm-toolrow dm-view-bar').scrollWidth} of ${q('.dm-toolrow dm-view-bar').clientWidth}`); await shot('raden');
        press('[data-model-tools-group="build"]'); await until(() => q('[data-menu-item="storey"]'), 'Ny våning'); q('[data-menu-item="storey"]').scrollIntoView({ block: 'center' }); await wait(300); console.error(`R4 | ${innerWidth} | in Lägg till ${all('[data-menu-item]').length}`); await shot('lagg-till');
      } },
      // The rows below Hantera's tree for one who has fetched nothing (H4).
      { name: 'h4-rader', widths: [390], async run() {
        const ds = await s.table(); await s.mode('hantera', ds); await wait(800); if (innerWidth < 760) { D.shell.showPanel('left'); await wait(400); } const list = all('.dm-left .dm-list-item').filter((x) => x.getClientRects().length && !x.closest('details:not([open])')); const left = q('.dm-left'); console.error(`H4 | ${innerWidth} | rows ${list.length + all('.dm-left [data-more-pages]').length}, words ${left.innerText.split(/\s+/).filter(Boolean).length}`); await shot('rader');
      } },
      // Six saved charts in the gallery, and how high they are (V6).
      { name: 'v6-galleri', widths: [390], async run() {
        const ds = await s.table(); const { charts, suggest } = await D.ensure(['visualisera'], () => ({ charts: D.require('viz/charts'), suggest: D.require('viz/suggest') })); for (const c of await charts.list()) await charts.remove(c.id); const found = await suggest.forDataset(ds); for (let i = 0; i < 6; i++) { const c = charts.create('vega', ds, 'Diagram ' + (i + 1)); c.vega = found[i % found.length].chart.vega || c.vega; await charts.save(c); }
        await s.mode('visualisera', ds); await until(() => all('.dm-center .dm-gallery-card img').length === 6, 'the pictures', 30000); await wait(500); const body = q('.dm-center .dm-view-body'); console.error(`V6 | ${innerWidth} | card ${Math.round(q('.dm-gallery-card').getBoundingClientRect().height)} px, columns ${getComputedStyle(q('.dm-center .dm-gallery')).gridTemplateColumns.split(' ').length}, buttons ${all('.dm-gallery-card:first-child button').length}, screens ${(body.scrollHeight / body.clientHeight).toFixed(2)}, right ${D.shell.el.getAttribute('data-right')}`); await shot('sex');
      } },
      // Nytt diagram and the types of a table (V4).
      { name: 'v4-typer', widths: [390], async run() {
        const ds = await s.table(); await s.mode('visualisera', ds); q('[data-course="new-chart"]').click(); await until(() => q('dialog[open] .dm-op-tile'), 'the kinds'); await wait(3500); const at = all('dialog[open] *').concat(q('dialog[open]')).filter((x) => x.scrollHeight > x.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(x).overflowY))[0]; console.error(`V4 | ${innerWidth} | kinds ${all('dialog[open] .dm-op-tile').length}, windows ${at ? (at.scrollHeight / at.clientHeight).toFixed(2) : 1}`);
        q('dialog[open] .dm-op-tile[data-kind="vega"]').click(); await until(() => q('.dm-center .dm-chart-preview canvas'), 'a chart'); const f = () => document.querySelector('.dm-viz-controls [data-viz-field="type"]'); console.error(`V4 | ${innerWidth} | types ${f() ? f().options.map((o) => o.label).join(', ') : '-'}`); if (f()) { f().value = 'd3:lollipop'; f().dispatchEvent(new Event('change', { bubbles: true })); await until(() => q('[data-chart-frame="d3"] svg'), 'the ranking'); await wait(1000); } await shot('rangordning');
      } },
      // The list of chart types with their symbols, open.
      { name: 'typ-symboler', async run() {
        const ds = await s.table(); await s.mode('visualisera', ds); q('[data-course="new-chart"]').click(); await until(() => q('dialog[open] .dm-op-tile[data-kind="vega"]'), 'the kinds'); q('dialog[open] .dm-op-tile[data-kind="vega"]').click(); await until(() => q('.dm-center .dm-chart-preview canvas'), 'a chart'); await wait(500);
        q('.dm-viz-controls .dm-select-face').click(); await until(() => q('.dm-menu'), 'the list'); await shot('lista');
      } },
      { name: 'gang-visualisera', widths: [390], async run() {
        const ds = await s.table(); const model = await s.house(); await s.mode('visualisera', ds); await shot('tomt'); const inspect = async () => { const b = D.shell.panelToggles.right.querySelector('button'); if (innerWidth < 760 && D.shell.el.getAttribute('data-right') === 'closed') { b.click(); await wait(300); } };
        const shut = () => { for (const x of /** @type {any[]} */ (Array.from(document.querySelectorAll('dialog[open]')))) x.close(); }; q('[data-course="new-chart"]').click(); await until(() => q('dialog[open] .dm-op-tile'), 'the kinds'); await wait(3500); await shot('nytt-diagram'); shut();
        const { charts, suggest } = await D.ensure(['visualisera'], () => ({ charts: D.require('viz/charts'), suggest: D.require('viz/suggest') })); const [first, second] = await suggest.forDataset(ds); const saved = []; for (const x of [first, second].filter(Boolean)) saved.push(await charts.save(x.chart));
        const open = async (/** @type {string} */ id) => { D.shell.store.set({ openChartId: id }); await D.shell.activate('visualisera'); await wait(2500); }; await open(saved[0].id); await shot('diagram'); await shot('installningar', { before: inspect });
        q('[data-viz-gallery]').click(); await wait(2500); await shot('galleri'); await s.mode('visualisera', model); await wait(800); q('[data-course="new-chart"]').click(); await until(() => q('dialog[open] .dm-op-tile'), 'the kinds of a model'); await wait(4500); await shot('nytt-av-modell'); shut();
        D.shell.store.set({ openModelDrawings: { datasetId: model.id } }); await until(() => q('.dm-center img, .dm-center .dm-model-preview svg'), 'a drawing', 60000); await wait(3000); await shot('ritning'); await shot('ritningens-val', { before: inspect });
        const dashboards = D.require('viz/dashboards'); const dash = dashboards.create('Rummen'); dash.items = saved.map((x) => ({ chartId: x.id, span: 1 })); const kept = await dashboards.save(dash); D.shell.store.set({ openDashboardId: kept.id, selectedId: ds.id }); await D.shell.activate('hantera'); await D.shell.activate('visualisera'); const leave = await until(() => q('[data-dashboard]') || q('dialog[open] dm-button[variant="primary"]'), 'the dashboard'); if (leave.localName === 'dm-button') press('dialog[open] dm-button[variant="primary"]'); await until(() => q('[data-dashboard]'), 'the dashboard'); await wait(2500); await shot('dashboard');
      } },
      { name: 'gang-hantera', widths: [390], async run() {
        const ds = await s.table(); const model = await s.house(); const sheet = async () => { const b = D.shell.panelToggles.left.querySelector('button'); if (innerWidth < 760 && D.shell.el.getAttribute('data-left') === 'closed') { b.click(); await wait(300); } };
        await s.mode('hantera', ds); await shot('tabell'); await shot('tradet', { before: sheet }); for (const [id, tab] of [['kolumner', 'columns'], ['harkomst', 'provenance'], ['kommentarer', 'comments'], ['portal', 'describe'], ['historik', 'log']]) { D.shell.store.set({ datasetTab: tab, selectedId: ds.id }); await wait(200); D.shell.store.set({ selectedId: null }); D.shell.store.set({ datasetTab: tab, selectedId: ds.id }); await wait(900); await shot(id); }
        D.shell.store.set({ datasetTab: 'overview', selectedId: model.id }); await wait(2000); await shot('modell'); D.shell.store.set({ selectedIds: [ds.id, model.id] }); await wait(500); await shot('markerade', { before: sheet });
        for (const id of ['workspace', 'flows', 'library', 'saved', 'servers']) { D.shell.store.set({ selectedIds: [], selectedId: '__' + id }); await wait(1500); await shot(id); }
      } },
      // B-433: Söka as it is met, with hits, a filter and the record, a place, a question and its answer, the lists, and an element of a model.
      { name: 'gang-soka', widths: [390], async run() {
        const ds = await s.table(); const model = await s.house(); await s.file('besiktning.txt', 'Kontroll av kök 104.\n\nTaket läcker vid skorstenen.', 'Besiktning'); const seek = async (word) => { await set('.dm-center dm-input', word); press('.dm-center .dm-card dm-button[variant="primary"]'); await until(() => q('.dm-search-result'), 'the hits'); await wait(900); }; const tab = async (id) => { q('.dm-center dm-tabs').dispatchEvent(new CustomEvent('dm-change', { detail: { id } })); await wait(700); };
        await s.mode('soka', ds); await shot('tom'); await seek('kök'); await shot('traffar'); q('.dm-search-result .dm-chip').click(); await wait(1200); await shot('filter'); q('.dm-search-result .dm-tr').click(); await wait(400); await shot('posten');
        const place = q('.dm-center details'); place.open = true; await wait(200); await shot('plats'); place.open = false; press('.dm-search-result dm-button[data-tip], .dm-search-result dm-button'); await wait(400); if (q('dialog[open]')) { await shot('spara-lista'); const save = all('dialog[open] dm-button').pop(); press(save); await wait(500); }
        await tab('fraga'); await shot('fraga'); const qt = D.shell.modes.get('soka').queryTab; await qt.setSpec({ from: { datasetId: ds.id }, joins: [], columns: qt.state.metas.get(ds.id).columns.slice(0, 3).map((c) => ({ source: 0, column: c.name })), where: { op: 'and', items: [{ source: 0, column: qt.state.metas.get(ds.id).columns[2].name, cmp: '>', value: '20' }] }, orderBy: [], limit: 1000 }); await shot('fraga-byggd'); await qt.run(); await wait(500); await shot('fraga-svar');
        await qt.saveAsList('Rum över 20 m²'); await tab('sok'); await set('.dm-center dm-input', ''); await wait(600); await shot('listor'); D.shell.store.set({ selectedId: model.id }); await wait(300); await seek('IfcWall'); q('.dm-search-result .dm-tr').click(); await wait(400); await shot('modell');
      } },
      // The saved lists as they are met in Söka (S1): none, three and twelve of them, and one run; words, windows and how far down the first Kör stands.
      { name: 'soka-listor', widths: [390], async run() {
        const ds = await s.table(); const model = await s.house(); const lists = D.require('data/lists'); const cost = D.require('tests/task-cost'); const made = []; const first = () => q('.dm-center [data-list] dm-button');
        const said = (what) => { const box = q('.dm-center'); const b = first(); console.error(`S1 | ${what} | ${innerWidth} | tabs ${q('.dm-center dm-tabs').tabs.length} | windows ${(box.scrollHeight / box.clientHeight).toFixed(2)} | words ${cost.wordsIn(box.innerText).length} | lists ${all('.dm-center [data-list]').length} | first Kör ends at ${b ? Math.round((100 * b.getBoundingClientRect().bottom) / innerHeight) + ' %' : '-'}`); };
        const save = async (n, o) => { made.push(await lists.save(Object.assign({ name: 'Lista ' + n, datasetId: ds.id, text: 'kök' }, o))); await wait(30); };
        const there = async () => { if (q('.dm-center dm-tabs').tabs.some((x) => x.id === 'listor')) { q('.dm-center dm-tabs').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'listor' } })); await wait(700); } };
        await s.mode('soka', ds); await wait(700); await shot('utan', { before: async () => said('no lists') });
        await save(1, { name: 'Väggar utan brandklass', datasetId: model.id, text: 'IfcWall', hits: 12 }); await save(2, { name: 'Kök', hits: 2 }); await save(3, { name: 'Rum på plan 1', text: '"plan 1"', hits: 5 }); await wait(600); await shot('tre', { before: async () => said('three lists, as met') });
        await there(); if (q('.dm-center dm-tabs').active === 'listor') await shot('tre-i-fliken', { before: async () => said('three lists, in their tab') });
        for (let i = 4; i <= 12; i++) await save(i, { hits: i }); await wait(600); await shot('tolv', { before: async () => said('twelve lists') });
        await save(13, { name: 'Lista 12', datasetId: model.id, text: 'IfcDoor' }); await wait(600); await shot('samma-namn', { before: async () => said('two of the same name') });
        press(first()); await until(() => q('.dm-search-result'), 'the hits'); await wait(900); await shot('kord', { before: async () => said('one run') }); for (const x of made) await lists.remove(x.id);
      } },
      // A box with a text written in it, closed with its cross and with Escape (G3).
      { name: 'rutan-med-text', widths: [390], async run() {
        const ds = await s.table(); await s.mode('hantera', ds); void D.ensure(['help'], () => D.require('ui/help/feedback').open()); await until(() => q('dialog[open] textarea'), 'the form', 20000); await wait(500);
        const write = (word) => { const f = q('dialog[open] textarea'); f.focus(); f.value = word; f.dispatchEvent(new Event('input', { bubbles: true })); }; const said = (what) => console.error(`G3 | ${what} | ${all('dialog[open]').map((x) => x.querySelector('h2').textContent).join(' over ') || 'no box'} | ${q('dialog[open] textarea') ? 'the text is there: ' + q('dialog[open] textarea').value.length : 'the text is gone'}`);
        write('Listan hoppar när jag ändrar bredden på fönstret, och raden jag hade valt syns inte längre.'); await shot('skriven'); q('dialog[open] .dm-dialog-close button').click(); await wait(400); said('the cross pressed'); await shot('krysset');
      } },
      // The menu Åtgärder for the datasets checked in Hantera (H3).
      { name: 'h3-markerade', widths: [768, 390], async run() {
        const ds = await s.table(); const model = await s.house(); await s.mode('hantera', ds); D.shell.store.set({ selectedIds: [ds.id, model.id] }); await wait(500);
        await shot('menyn', { before: async () => { if (D.shell.el.getAttribute('data-left') === 'closed') { D.shell.panelToggles.left.querySelector('button').click(); await wait(400); } if (!q('.dm-menu')) q('.dm-left [data-course="batch"] button').click(); await until(() => q('.dm-menu [data-menu-item="organize"]'), 'the menu'); await wait(200); } });
      } },
      // The table's filter, read as Söka reads it, and the tool row without a button of its own for it (B5).
      { name: 'b5-filtret', widths: [768, 390], async run() {
        const ds = await s.table(); await s.mode('bearbeta', ds); await until(() => q('.dm-center dm-table .dm-tr'), 'the rows'); await set('[data-table-search]', 'kök "plan 2"'); await wait(900); await shot('tabellen');
        await shot('faltet', { show: '.dm-right [data-table-search]' });
      } },
      // An error with the inspector open as a sheet beside the object panel (P-3357).
      { name: 'p3357-felet', widths: [768, 1024], async run() {
        const ds = await s.table(); await s.mode('bearbeta', ds); await until(() => q('.dm-center dm-table .dm-tr'), 'the rows'); await wait(400);
        D.require('ui/overlays').toast.show('Värdet stor går inte att tolka som number.', { kind: 'error' }); D.require('ui/overlays').toast.show('Värdet 31/12 2026 går inte att tolka som date.', { kind: 'error' });
        await shot('stangd'); await shot('flaket', { show: '.dm-right [data-table-search]' });
      } },
      // The table's tool row with words on the four about the data (B2).
      { name: 'b2-orden', widths: [768, 390], async run() { const ds = await s.table(); await s.mode('bearbeta', ds); await until(() => q('.dm-center dm-table .dm-tr'), 'the rows'); await wait(600); await shot('tabellen'); } },
      // B-433: Bearbeta's table as it is met, a column, the filter, the actions, an action's own dialog, and the four dialogs of the tool row.
      { name: 'gang-bearbeta', widths: [390], async run() {
        const ds = await s.table(); const shut = async () => { for (const d of all('dialog[open]').reverse()) d.close(); await wait(300); }; const right = async () => { const b = D.shell.panelToggles.right.querySelector('button'); if (innerWidth < 1100 && D.shell.el.getAttribute('data-right') === 'closed') { b.click(); await wait(300); } };
        await s.mode('bearbeta', ds); await until(() => q('.dm-center dm-table .dm-tr'), 'the rows'); await shot('tabell'); all('.dm-center .dm-th').find((x) => /Area/.test(x.textContent)).click(); await wait(900); await shot('kolumn', { before: right }); await set('[data-table-search]', '"plan 2"'); await wait(900); await shot('filtrerad', { before: right });
        press('[data-course="actions"]'); await until(() => q('dialog[open] [data-op]'), 'the actions'); await shot('atgarder'); const find = q('dialog[open] [data-op-find]'); find.value = 'datum'; find.dispatchEvent(new Event('input')); await wait(300); await shot('atgarder-sokt'); q('dialog[open] [data-op]:not([hidden])').click(); await wait(900); await shot('en-atgard'); await shut();
        for (const tool of ['profile', 'rules', 'versions', 'recipe']) { press(`[data-table-tool="${tool}"]`); await wait(1200); await shot(tool); await shut(); }
      } },
      // B-433: Kontrollera as it is met with a table, a chosen column, an IDS file, and a model with its questions, its list, a card and the versions.
      { name: 'gang-kontrollera', widths: [390], async run() {
        const ds = await s.table(); const model = await s.house(); const right = async () => { const b = D.shell.panelToggles.right.querySelector('button'); if (innerWidth < 1100 && D.shell.el.getAttribute('data-right') === 'closed') { b.click(); await wait(300); } };
        await s.mode('kontrollera', ds); await until(() => q('[data-kontrollera-rules] .dm-tr'), 'the findings'); await shot('tabell'); q('[data-kontrollera-rules] .dm-tr').click(); await wait(300); await shot('kolumn', { before: right });
        await s.mode('kontrollera', model); await until(() => q('[data-check-asks]'), 'the questions'); await wait(900); await shot('modell'); q('[data-checks-every] summary').click(); await wait(500); await shot('alla'); press('[data-check-ask="file"]'); await until(() => q('[data-check-asked="file"][data-check-answer="ok"], [data-check-asked="file"][data-check-answer="warn"]'), 'the answer', 60000); await wait(900); await shot('svar', { before: right });
        D.shell.closeSheets(); D.require('tests/open-check').row(document, 'compare').querySelector('[data-check-open]').click(); await wait(900); await shot('jamfor'); const file = await s.file('krav.ids', '<?xml version="1.0"?><ids xmlns="http://standards.buildingsmart.org/IDS"><info><title>Krav</title></info><specifications><specification name="Väggar har namn" ifcVersion="IFC4"><applicability minOccurs="0" maxOccurs="unbounded"><entity><name><simpleValue>IFCWALL</simpleValue></name></entity></applicability><requirements><attribute cardinality="required"><name><simpleValue>Name</simpleValue></name></attribute></requirements></specification></specifications></ids>', 'Kraven'); await s.mode('kontrollera', file); await wait(900); await shot('ids');
      } },
      // B-433: Analysera as it is met with a table, a test's form, SQL with an answer, Regex, a notebook, a model's tools, a notebook that has been run, what Statistik answers, and a table with many columns.
      { name: 'gang-analysera', widths: [390], async run() {
        const ds = await s.table(); const model = await s.house(); await s.mode('analysera', ds); await until(() => q('.dm-stats-result'), 'the form'); await wait(900); await shot('statistik'); await D.require('tests/open-check').analysis(document, 'stats', 'test'); await wait(500); await shot('test');
        const go = async (id, tool) => { await D.require('tests/open-check').analysis(document, id, tool); await wait(900); }; await go('sql'); const ed = await until(() => { const x = q('.dm-center dm-code'); return x && x.cm ? x : null; }, 'the editor'); ed.value = 'select * from data limit 20'; press('.dm-center .dm-page-head dm-button'); await wait(1200); await shot('sql'); await go('regex'); await shot('regex'); await go('notebook'); await shot('anteckningsbok');
        // The tab one stood in is kept when another dataset is chosen: the model's own is pressed.
        await s.mode('analysera', model); await go('model'); await until(() => q('.dm-center .dm-tool-result'), 'the tools of the model'); await wait(2500); await shot('modell');
        // Beskrivande comes by itself (A3).
        const run = async () => { await until(() => q('.dm-stats-result .dm-stats-table, .dm-stats-result .dm-error'), 'the description', 30000); if (q('.dm-stats-result .dm-error')) throw new Error(q('.dm-stats-result .dm-error').textContent); await wait(900); };
        await s.mode('analysera', ds); await go('stats', 'describe'); await until(() => q('.dm-columns-pick'), 'the columns to describe'); await run(); await shot('beskrivande-svar');
        const books = D.require('analysis/notebooks'); const book = await books.save(await books.runAll(books.create('Rumsrapport', ds)));
        D.shell.store.set({ openNotebookId: book.id }); await s.mode('hantera'); await s.mode('analysera', ds); await until(() => q('.dm-nb-cell'), 'the notebook'); await wait(900); await shot('anteckningsbok-ifylld');
        const cols = Array.from({ length: 40 }, (_x, i) => 'Mätvärde ' + (i + 1)); const wide = await s.file('matvarden.csv', [cols].concat(Array.from({ length: 30 }, (_x, r) => cols.map((_y, c) => String(20 + (r * 7 + c * 3) % 50)))).map((r) => r.join(';')).join('\n'), 'Mätvärden, 40 kolumner');
        await s.mode('analysera', wide); await go('stats', 'describe'); await until(() => all('.dm-columns-pick dm-switch').length === 40, 'forty columns to choose from'); await shot('manga-kolumner'); await run(); await shot('manga-kolumner-svar');
      } },
      // The area summary with the building area, and the two IDS files for reuse and for upkeep in the list of templates (P-225, P-223).
      { name: 'areor-ids', widths: [1400, 390], async run() {
        const country = D.require('data/country'); await country.set('SE'); const ds = await s.house(); await D.ensure(['analysera', 'kontrollera', 'draw']);
        try {
          D.shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'areas' } }); await D.shell.activate('analysera'); await until(() => q('[data-areas-by] option[value="summary"]'), 'the choice', 60000); await set('[data-areas-by]', 'summary');
          await until(() => /SS 21054/.test((q('[data-model-result="areas"]') || document.head).parentElement.textContent), 'the summary', 60000); await wait(600); await shot('areor', { show: '[data-areas-by]' });
          D.shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'ids' } }); await D.shell.activate('kontrollera'); const pick = await until(() => q('[data-ifc-ids-preset]'), 'the templates', 60000);
          // A list that is open is the system's own and is not in the picture: it stands open in the page instead.
          const size = pick.options.length; pick.size = size; pick.style.height = 'auto'; pick.style.backgroundImage = 'none'; await wait(300); await shot('mallarna', { show: '[data-ifc-ids-preset]' }); pick.removeAttribute('size'); pick.style.height = ''; pick.style.backgroundImage = '';
          for (const file of ['Aterbruk', 'Forvaltning']) { await set('[data-ifc-ids-preset]', `presets/ids/Dataspatium_${file}.ids`); await until(() => q('[data-model-result="ids"]'), 'the answer', 60000); await wait(1500); await shot(file.toLowerCase(), { show: '[data-ifc-ids-preset]' }); }
        } finally { await country.set(null); }
      } },
      { name: 'ids-simba', widths: [390], async run() {
        const ds = await s.house(); await D.require('data/country').set('NO'); await D.ensure(['analysera']);
        try { D.shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'ids' } }); await D.shell.activate('analysera'); await until(() => q('[data-ifc-ids-elsewhere]'), 'the way to SIMBA', 60000); await shot('lanken', { show: '[data-ifc-ids-elsewhere]' }); } finally { await D.require('data/country').set(null); }
      } },
      { name: 'gang-ram', widths: [390], async run() {
        const ds = await s.table(); const shell = D.shell; await s.mode('hantera', ds); await D.ensure(['ai', 'ai-tools', 'flows', 'share', 'help']); const top = () => Array.from(document.querySelectorAll('dialog[open]')).pop();
        const people = await D.require('data/datasets').create({ name: 'Boende', columns: [{ name: 'namn', type: 'text' }, { name: 'e-post', type: 'text' }, { name: 'rum', type: 'integer' }], rows: [['Anna Provsson', 'anna@exempel.invalid', 1], ['Bo Provman', 'bo@exempel.invalid', 2]] });
        const part = async (name, go) => { void go(); await until(top, name, 30000); await wait(900); await shot(name); const x = top() && top().querySelector('.dm-dialog-close button, button.dm-dialog-close'); if (x) x.click(); else if (top()) top().close(); await wait(200); };
        await shot('toppraden'); await shot('aktivitet', { before: () => shell.activityPop.open() }); shell.activityPop.close(false); shell.toast('Kunde inte läsa filen: den är tom.', { kind: 'error' }); shell.toast('Datamängden är borttagen.', { kind: 'ok', action: { label: 'Ångra', onClick() {} } }); await wait(200); await shot('kvitton');
        const toasts = () => document.querySelectorAll('.dm-toast').forEach((x) => x.remove()); toasts(); // the pictures took their time
        shell.toast('Kunde inte läsa filen: den är tom.', { kind: 'error' }); const undo = shell.toast('Datamängden är borttagen.', { kind: 'ok', action: { label: 'Ångra', onClick() {} } }) || Array.from(document.querySelectorAll('.dm-toast')).pop(); undo.dispatchEvent(new Event('pointerenter')); await wait(12000); await shot('kvitton-pekaren-12-s'); undo.dispatchEvent(new Event('pointerleave')); await wait(11000); await shot('kvitton-23-s'); toasts();
        await part('sprak', () => shell.chooseLanguage()); await part('samtycke', () => shell.askConsent('basemaps', { host: 'tile.openstreetmap.org', label: 'Prov' }));
        await part('granskning', () => D.require('ui/share/review').review(shell.ctx, [people.id], { to: { kind: 'bundle' } })); await part('godkann', () => D.require('ui/approve').approve({ name: 'apply_operation' }, { dataset: people.id, operation: 'rename_column', params: JSON.stringify({ column: 'rum', name: 'rumsnummer' }) }));
        await part('bekrafta', () => D.require('ui/overlays').dialog.confirm(D.t('ailog.clear.text'), { title: D.t('ailog.clear'), okLabel: D.t('ailog.clear'), danger: true })); await part('hjalp', () => shell.showHelp()); await part('hjalp-sok', async () => { const p = await shell.showHelp(); p.search('spara'); });
        await part('forslag', () => D.require('ui/help/feedback').open()); await part('ai-tjanster', () => D.require('ui/bearbeta/ai-providers').manage(shell.ctx)); await part('ai-ny', () => D.require('ui/bearbeta/ai-providers').edit(null)); shell.toggle('drawer'); await wait(300); await shot('loggen'); await shell.logTab('ai'); await wait(300); await shot('loggen-ai'); await shell.logTab('events'); shell.toggle('drawer');
        const without = D.require('ui/assistant').open(shell.ctx); await wait(900); await shot('assistent-utan'); without.panel.close(); const providers = D.require('ai/providers'); const p = await providers.save({ id: 'ai-prov-bild', kind: 'openai', name: 'På datorn', baseUrl: 'http://localhost:11434/v1', model: 'llama3.2' });
        try { const a = D.require('ui/assistant').open(shell.ctx); await wait(900); await shot('assistent-med'); a.panel.close(); } finally { await providers.remove(p.id); }
        await s.mode('exportera', ds); await shot('exportera'); shell.openSetting('network'); await wait(1500); await shot('natet');
      } },
      { name: 'vanligt-forsta', widths: [768, 390], async run() {
        await s.app(); await s.mode('inhamta'); await until(() => q('[data-first]'), 'the first page'); await shot('sidan'); q('[data-import-formats]').closest('details').open = true; await wait(200); await shot('formaten', { show: '[data-import-formats]' });
        q('[data-first-way="course"]').click(); await wait(600); await shot('visa-mig-hur'); D.shell.course.close();
        q('[data-first-way="house"]').click(); await until(() => q('[data-model-tool="house"]:is([pressed="true"], [data-near-out])'), 'Hus ur mått', 60000); await wait(1500); await shot('rita-ett-hus');
      } },
      { name: 'vanligt-land', widths: [768, 390], async run() {
        const ds = await s.house(); const country = D.require('data/country'); await country.set('SE');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true, cancelable: true })); const field = await until(() => q('dialog[open] input'), 'the search'); field.value = 'normer'; field.dispatchEvent(new Event('input', { bubbles: true })); await wait(500); await shot('normer'); q('dialog[open]').close();
        // Opened at each width by itself: a window made narrower afterwards keeps its scroll, not the card.
        await shot('kortet', { before: async () => { D.shell.openSetting('country'); await until(() => q('[data-settings="country"]'), 'the card'); await wait(1300); } });
        await country.set('NO'); await s.mode('kontrollera', ds); await until(() => q('[data-country-change]'), 'the notice'); await shot('kontrollera', { show: '[data-country-change]' }); await country.set(null);
      } },
      { name: 'vanligt-remsan', widths: [768, 390], async run() {
        const ds = await s.house(); await s.draw(ds); const id = Number((await D.require('data/model').rowsOf(ds.id, "select id from data where typ like 'IfcWall%' order by id"))[0].id);
        D.shell.store.set({ openModelAi: { datasetId: ds.id, mode: 'change', steps: [{ tool: 'transform_elements', args: { ids: [id], dx: 0.5, dy: 0, dz: 0 } }] } }); await until(() => { const x = q('[data-model-waits]'); return x && !x.hidden; }, 'the strip', 60000); await wait(800); await shot('remsan');
      } },
      { name: 'ritningsset', take: ['rita-start', 'a set of drawings gives the storeys their levels'], show: '[data-plan-parts-sum]', at: [['sidor', "/* the pages' dialog */", '', '[data-page-storeys]'], ['fynd', '/* the finds */', '/** @type {any} */ (document.querySelector("[data-plan-parts-kind=set]")).open = true; /** @type {any} */ (document.querySelector("[data-plan-parts-kind=window]")).open = true;', '[data-plan-parts-kind="set"]'], ['bygg-delar', "/* the parts' dialog */", '', '[data-plan-parts-heights-from]']] },
      { name: 'vanligt-import', widths: [768, 390], take: ['import-ways', 'a table comes in with one press'], at: [['forhandsvisning', "'one thing to press');"], ['vad-vill-du-gora', "assert.deepEqual(ways(p), ['look', 'sum', 'chart', 'join'])"]] },
      // P-2500: a window to be demolished that fills its opening, on the facade of the demolition plan.
      { name: 'p2500-fasad', async run() {
        const F = D.require('tests/fixtures/drawing-house').ifcText({}); const at = 90001; const win = /#(\d+)=IFCWINDOW\(/.exec(F)[1]; const end = F.lastIndexOf('ENDSEC;');
        const rows = [`#${at}=IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('DEMOLISH')),$);`, `#${at + 1}=IFCPROPERTYSET('0Skede${String(at + 1).padStart(16, '0')}',$,'Pset_WindowCommon',$,(#${at}));`, `#${at + 2}=IFCRELDEFINESBYPROPERTIES('0Skede${String(at + 2).padStart(16, '0')}',$,$,$,(#${win}),#${at + 1});`];
        const ds = await s.model(F.slice(0, end) + rows.join('\n') + '\n' + F.slice(end), 'Kvarnen A-modell'); await D.require('data/model-drawings').write(ds.id, { drawings: [{ kind: 'elevation', side: '-y', phase: 'demolition' }] }); await onPaper(ds, [['rivning', 0]]);
      } },
      // P-2502: the hint line of Mät at every width, with one stretch and with a chain.
      { name: 'p2502-mat', async run() {
        const ds = await s.drawn(); await s.draw(ds); await storey(); press('[data-model-tool="measure"]'); await wait(500); await clicks([[1.013, 1.027], [4.021, 1.027]]); await wait(300); await shot('en-stracka'); await clicks([[4.021, 3.044]]); await wait(300); await shot('kedja');
      } },
      { name: 'vanligt-matt', widths: [768, 390], async run() {
        const ds = await s.house(); const rows = D.require('data/model').rowsOf; const of = async (cls) => Number((await rows(ds.id, `select id from data where typ like '${cls}%' order by id`))[0].id);
        await s.open(ds, [await of('IfcWall')]); await until(() => { const x = q('[data-model-said]'); return x && !x.hidden && x.textContent; }, 'the measures', 60000); await shot('i-vyn'); await shot('i-inspektoren', { show: '.dm-right [data-model-measures]' });
        await s.draw(ds); press('[data-model-tool="measure"]'); await wait(500);
        // Taken up anew at each width: its panel is short where the window is small.
        await shot('mat', { show: '.dm-right [data-model-tools-measure-short], .dm-right [data-model-tools-measure-table]', before: async () => { press('[data-model-tool="measure"]'); await wait(300); press('[data-model-tool="measure"]'); await wait(500); } });
      } },
      { name: 'vanligt-egen-typ', take: ['element-measures', 'another thickness on a typed wall asks'], at: [['fragan', "assert.equal(await ed.apply(), 0); assert.equal(ed.state.error, t('element.edit.thickness.choose'))", "document.body.appendChild(ed.el); Object.assign(ed.el.style, { position: 'fixed', inset: '0 auto 0 0', width: '360px', padding: '16px', overflow: 'auto', background: 'var(--dm-bg)', zIndex: '9000' });", '[data-element-edit-thickness-ask]']] },
      { name: 'vanligt-dela', widths: [768, 390], async run() {
        const ds = await s.table(); await s.mode('dela', ds); await until(() => q('[data-share-who]'), 'the question'); await shot('vem');
        await s.mode('exportera', ds); await shot('exportera');
      } },
      { name: 'vanligt-kontroll', widths: [768, 390], async run() {
        const ds = await s.house(); await s.mode('kontrollera', ds); await until(() => q('[data-check-asked="rules"]'), 'the questions'); await shot('fragorna');
        press('[data-check-ask="file"]'); await until(() => q('[data-check-asked="file"]').getAttribute('data-check-answer'), 'the answer', 60000); await shot('filen', { show: '.dm-right [data-card="health"]' });
        // The rules need Python, which is not fetched here: the question answered from a result kept.
        await D.require('data/ifc-validation').record(ds.id, 'rules', { state: 'warn', count: 1, met: 5, of: 6 }); await until(() => q('[data-check-asked="rules"]').getAttribute('data-check-answer'), 'the kept answer');
        await shot('svaren', { show: '[data-check-asks]' });
      } },
      { name: 'vanligt-reglerna', take: ['rule-library', 'stairs against BFS 2024:9'], at: [['svaret', "const summary = Array.from(el.querySelectorAll('[data-rules-summary] dm-badge'))", "Object.assign(el.style, { position: 'fixed', inset: '0 auto 0 0', width: '360px', overflow: 'auto', background: 'var(--dm-bg)', zIndex: '9000' });"]] },
      { name: 'vanligt-topprad', widths: [768], async run() { const ds = await s.house(); for (const m of ['kontrollera', 'visualisera', 'inhamta']) { await s.mode(m, ds); await shot(m); } } },
      { name: 'vanligt-tjocklek', take: ['model-tools', 'Ändra in the inspector: name, measures, type, stat'], at: [['faltet', 'assert.equal(await typed.apply(), 0)', "document.body.appendChild(typed.el); Object.assign(typed.el.style, { position: 'fixed', inset: '0 auto 0 0', width: '360px', padding: '16px', overflow: 'auto', background: 'var(--dm-bg)', zIndex: '9000' });", '[data-element-edit-field="thickness"]']] },
      { name: 'vanligt-tabell', async run() {
        const ds = await s.file('kontakter.csv', 'Namn;E-post;Ort;Kronor\nEva Ek;eva@exempel.se;Kvarnby;1200\nOlle Alm;;Kvarnby;900\nEva Ek;eva@exempel.se;Kvarnby;1200\nNils Bo;;Storby;1450\nAda Lind;ada@exempel.se;Storby;1100\nEva E;eva@exempel.se;Storby;2300', 'Kontakter');
        await s.mode('bearbeta', ds); const table = await until(() => { const x = q('.dm-center dm-table'); return x && x.rows && x.rows.size ? x : null; }, 'the table');
        table.querySelectorAll('.dm-tr')[1].querySelector('.dm-td').click(); await wait(300); await shot('rad-markerad');
        const cell = table.querySelectorAll('.dm-tr')[1].querySelector('.dm-td'); const r = cell.getBoundingClientRect(); cell.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.left + 5, clientY: r.top + 5 })); await wait(300); await shot('radens-meny');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(200);
        const columns = await D.require('data/datasets').columns(ds.id); const open = (opId, preset) => { D.require('ui/op-dialog').open({ datasetId: ds.id, kind: 'table', opId, preset, columns }); };
        open('remove_duplicates', { columns: [columns[1].name], leaveBlank: true }); await until(() => q('dialog[open] [data-op-gone]'), 'the rows that go'); await shot('dubbletter'); q('dialog[open]').close(); await wait(300);
        D.require('ui/dialogs').palette({ datasetId: ds.id, kind: 'table', columns }); const field = await until(() => q('dialog[open] [data-op-find]'), 'the search'); await shot('atgarder');
        field.value = 'summera'; field.dispatchEvent(new Event('input', { bubbles: true })); await wait(300); await shot('atgarder-summera'); q('dialog[open]').close();
      } },
      { name: 'vanligt-statistik', async run() {
        await s.app(); D.shell.store.set({ selectedId: null }); await s.mode('analysera'); await shot('inget-valt'); const ds = await s.table(); await s.mode('analysera', ds); await until(() => q('[data-stats-code]'), 'the form'); await shot('formularet');
        await until(() => q('.dm-stats-say'), 'the answer', 30000); await wait(800); await shot('svaret');
      } },
      { name: 'lagesraden', widths: [1280, 390], async run() { const ds = await s.house(); for (const m of ['inhamta', 'analysera', 'dela']) { await s.mode(m, ds); await shot(m); } } },
      { name: 'sma-snittlada', async run() {
        const ds = await s.house(); await s.open(ds); press('[data-model-section]'); await wait(600); await shot('panelen', { show: '.dm-right [data-model-section-part]' });
        await set('.dm-right [data-model-section-round]', 'storey'); const item = await until(() => q('.dm-right [data-model-section-item]'), 'the storeys', 10000); await set('.dm-right [data-model-section-item]', Array.from(item.options).filter((x) => x.value).pop().value); await wait(800); await shot('en-vaning', { show: '.dm-right [data-model-section-look]' });
        press('.dm-right [data-model-section-look="front"]'); await wait(800); await shot('framifran', { show: '.dm-right [data-model-section-look]' });
      } },
      { name: 'snittlada-vriden', async run() {
        const ds = await s.drawn({ style: true, turn: 30 }); const wall = Number((await D.require('data/model').rowsOf(ds.id, "select id from data where typ like 'IfcWall%' order by id"))[0].id); await s.open(ds, [wall]); press('[data-model-section]'); await until(() => q('.dm-right [data-model-section-follow]'), 'the panel');
        press('.dm-right [data-model-section-follow]'); await wait(700); await set('.dm-right [data-model-section-round]', 'storey'); const item = await until(() => q('.dm-right [data-model-section-item]'), 'the storeys', 10000); await set('.dm-right [data-model-section-item]', Array.from(item.options).filter((x) => x.value).pop().value); await wait(900); await shot('en-vaning', { show: '.dm-right [data-model-section-follow]' });
        press('.dm-right [data-model-section-look="top"]'); await wait(900); await shot('ovan', { show: '.dm-right [data-model-section-look]' });
      } },
      { name: 'sma-sol', async run() {
        await s.open(await s.drawn({ style: true, map: D.require('data/geo').wgs84ToSweref(17.0001, 59.05).map(Math.round) })); press('[data-model-scene-toggle]'); (await until(() => { const x = q('[data-model-sun-switch] input'); return x && !x.disabled && x; }, 'the place read', 20000)).click(); await wait(400);
        await set('[data-model-sun-day] input', '2026-05-06'); await set('[data-model-sun-time] input', '900'); q('[data-model-sun-path] input').click(); await wait(900); await shot('solens-bana', { show: '.dm-right [data-model-sun-from]' });
        press('[data-model-sun-from]'); await wait(900); await shot('fran-solen', { show: '.dm-right [data-model-sun-from]' });
      } },
      { name: 'sma-bjalklag', async run() {
        const ds = await s.drawn({ style: true }); const ids = (await D.require('data/model').rowsOf(ds.id, "select id from data where namn in ('V1', 'V2', 'V3', 'V4')")).map((x) => Number(x.id)); await s.draw(ds, ids); await storey(); await s.menu('build', 'slab'); await shot('verktyget', { show: '.dm-right [data-model-edge-round="slab"]' });
        press('[data-model-edge-round="slab"]'); await wait(700); await shot('lagt', { show: '.dm-right [data-model-edge-round="slab"]' });
      } },
      { name: 'sma-nock', async run() {
        await s.draw(await s.drawn({ style: true })); await storey(); await s.menu('build', 'roof'); await set('[data-model-tools-roof="by"]', 'ridge'); await set('[data-model-tools-roof="top"]', '6.5'); await wait(300); await shot('nockhojd', { show: '.dm-right [data-model-tools-roof="top"]' });
      } },
      { name: 'sma-tak', async run() {
        const ds = await s.drawn({ style: true }); const ids = (await D.require('data/model').rowsOf(ds.id, "select id from data where namn in ('V1', 'V2', 'V3', 'V4')")).map((x) => Number(x.id)); await s.draw(ds, ids); await storey(); await s.menu('build', 'roof');
        press('[data-model-edge-round="roof"]'); await wait(700); await shot('lagt', { show: '.dm-right [data-model-edge-round="roof"]' });
      } },
      { name: 'sma-dela', async run() {
        await s.draw(await s.drawn({ style: true })); await storey(); await s.menu('modify', 'split'); await clicks([[2.5, 6.5]]); await clicks([[6, 1]]); await hover([6, 7]); await wait(400); await shot('linjen', { show: '.dm-right [data-model-tools-hint]' });
        await clicks([[6, 7]]); await wait(800); await shot('steget', { show: '[data-changes-panel]' });
        // The other part gets a drain of its own (P-1179): the switches, and the hint after the line's second point.
        await clicks([[2.5, 6.5]]); const drain = await until(() => q('[data-model-tools-split-drain]'), 'Ny brunn'); drain.checked = true; drain.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); await clicks([[3, 1]]); await clicks([[3, 7]]); await wait(400); await shot('brunnen', { show: '.dm-right [data-model-tools-split-drain]' });
      } },
      { name: 'sma-dorrtyp', async run() {
        await s.draw(await s.drawn({ style: true })); s.button(/^(Ny typ|New type|Neuer Typ)/, '.dm-right'); await until(() => q('[data-type-maker]'), 'Ny typ'); await set('[data-type-maker-kind]', 'door');
        await set('[data-type-maker-fill="height"]', '2.4'); await set('[data-type-maker-fill="transom_offset"]', '2.05'); await set('[data-type-maker-fill="casing_thickness"]', '0.07'); await wait(300); await shot('overljus', { show: '.dm-right [data-type-maker-fill="casing_depth"]' });
      } },
      { name: 'sma-framifran', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); const st = (await D.require('data/ifc-step').plan(new TextEncoder().encode(text))).storeys[0]; const front = D.require('ui/bearbeta/wall-front');
        const id = st.outlines.find((x) => x.name === 'V1').id; await s.open(await s.drawn({ style: true })); front.open(front.read(st, { id, name: 'V1', start: [0, 0], end: [10, 0], height: 2.6, base: 0 })); await until(() => q('dialog[open] [data-wall-front-form] svg'), 'the wall face-on'); await wait(300); await shot('vagg');
        press('dialog[open] [data-wall-front="add.window"]'); await set('dialog[open] [data-wall-front-cell="left.2"]', '6.5'); await wait(300); await shot('krock'); press('dialog[open] [data-wall-front="flip"]'); await wait(300); await shot('andra-sidan');
      } },
      { name: 'sma-balk', async run() {
        await s.draw(await s.drawn({ style: true })); await storey(); await s.menu('build', 'beam'); await set('[data-model-tools-beam="z"]', '2.7'); await set('[data-model-tools-beam="level"]', 'top'); await wait(300); await shot('overkant', { show: '.dm-right [data-model-tools-beam="level"]' });
      } },
      { name: 'p983-byggnadslinje', async run() {
        await s.draw(await s.drawn({ style: true })); await storey(); const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; view.map.getView().setResolution(view.map.getView().getResolution() * 3); await wait(500);
        await s.menu('build', 'propertyline'); await clicks([[-6, -7], [17, -7], [19, 13], [4, 16], [-6, 13], [-6, -7]]); await set('[data-model-tools-plot-kind]', 'setback'); await set('[data-setback-way]', 'distance');
        await until(() => q('[data-setback-all]'), 'the distances'); await set('[data-setback-all]', '4.5'); await set('[data-setback-side="1"]', '7.5'); await until(() => q('[data-setback-said="area"]'), 'the line'); await shot('avstand', { show: '[data-model-tools-plot-kind]' });
        press('[data-setback-make]'); await wait(500); await set('[data-model-tools-plot-kind]', 'easement'); await set('[data-easement-width]', '3'); await clicks([[-4, -5.5], [12, -5.5]]); await hover([15.5, 4]); await wait(400); await shot('servitut', { show: '[data-model-tools-plot-kind]' });
      } },
      // Core 1.81.0 (P-1356, P-1433, P-1354, P-1353): working days from the start, a file that moves the tasks, a line round two areas, an easement drawn anew and a sloping beam.
      { name: 'k181-tidplan', async run() {
        const week = ["#9601=IFCWORKCALENDAR('0Scen18100000000000001',$,'Vardagar',$,$,$,(#9602),$,.FIRSTSHIFT.);", "#9602=IFCWORKTIME('Vecka',$,$,#9603,$,$);", '#9603=IFCRECURRENCEPATTERN(.WEEKLY.,$,(1,2,3,4,5),$,$,$,$,$);', "#9604=IFCRELASSIGNSTOCONTROL('0Scen18100000000000002',$,$,$,(#9001),$,#9601);"];
        await s.draw(await s.model(adding(planned(), week), 'Kvarnen med tidplan')); press('[data-model-schedule4d-toggle]'); await until(() => q('[data-gantt]'), 'the chart', 60000);
        press('[data-schedule4d-add]'); await until(() => { const x = q('[data-op-form="task"] [data-op-field="worktime"]'); return x && x.checked; }, 'Arbetsdagar on'); await wait(300); await shot('ny-uppgift', { show: '[data-op-form="task"]' });
        D.require('tests/open-check').schedule(document, 'schedule4d.read'); await until(() => q('[data-schedule-file-pick]'), 'Läs in tidplan'); const files = D.require('platform/files'); const keep = files.pick;
        const rows = ['Nivå;Beteckning;Namn;Start;Slut;Dagar;Efter', '1;1;Etablering av arbetsplatsen;2026-11-02;2026-11-13;;', '1;2;Schaktning och grundläggning med platta på mark;2026-11-09;2026-11-27;;1', '1;7;Stomme;;;;', '2;3;Bärande ytterväggar;2026-11-30;2026-12-18;;2', '2;4;Innerväggar;2026-12-14;2027-01-01;;3', '2;5;Dörrar och fönster;2026-12-28;2027-01-15;;4', '1;6;Slutbesiktning;2027-01-21;;0;5'];
        files.pick = async () => [new File([rows.join('\n')], 'Huvudtidplan.csv')]; try { press('[data-schedule-file-pick]'); await until(() => q('[data-schedule-file-diff]'), 'the difference'); } finally { files.pick = keep; } await wait(400); await shot('flyttade', { show: '[data-schedule-file]' });
        press('[data-schedule-file-add]'); await until(() => all('[data-ai-changes] li').length > 0, 'the steps'); await wait(500); await shot('stegen', { show: '.dm-right [data-ai-changes]' });
      } },
      { name: 'k181-linjer', async run() {
        await s.draw(await s.drawn({ style: true })); await storey(); const el = q('[data-model-plan] .dm-model-plan-map'); const view = el._dmStorey; view.map.getView().setCenter([13.5, 3]); view.map.getView().setResolution(Math.max(48 / el.clientWidth, 30 / el.clientHeight)); view.map.renderSync(); await wait(500);
        await s.menu('build', 'propertyline'); await clicks([[-6, -7], [17, -7], [17, 9], [21, 9], [21, -7], [33, -7], [33, 13], [21, 13], [21, 12], [17, 12], [17, 13], [-6, 13], [-6, -7]]);
        await set('[data-model-tools-plot-kind]', 'setback'); await set('[data-setback-way]', 'distance'); await until(() => q('[data-setback-all]'), 'the distances'); await set('[data-setback-all]', '4.5'); await until(() => q('[data-setback-said="area"]'), 'the line'); await wait(300); await shot('tva-ytor', { show: '[data-model-tools-plot-kind]' });
        press('[data-setback-make]'); await wait(500); await set('[data-model-tools-plot-kind]', 'easement'); await set('[data-easement-width]', '3'); await clicks([[-4, -5.5], [14, -5.5]]); view.tool().key({ key: 'Enter', preventDefault() {} }); await wait(400);
        const list = await until(() => { const x = q('[data-plot-again]'); return x && x.options.length > 1 && x; }, 'the easement to draw anew'); await set('[data-plot-again]', list.options[list.options.length - 1].value); await clicks([[23, -5.5]]); await hover([23, 6]); await wait(400); await shot('rita-om-servitut', { show: '[data-plot-again]' });
      } },
      // The beam's lines are as core 1.81.0 wrote them for create_element along [0, 0, 2.6]–[10, 0, 4.6] with line bottom.
      { name: 'k181-balk', async run() {
        const base = D.require('tests/fixtures/drawing-house').ifcText({ style: true }).replace(/(#260=IFCRELCONTAINEDINSPATIALSTRUCTURE\([^(]*\()/, '$1#99300,'); const G = (n) => `'0Scen181${String(n).padStart(14, '0')}'`;
        const text = adding(base, [`#99300=IFCBEAM(${G(30)},$,'Balk lutande',$,$,#99325,#99320,$,.NOTDEFINED.);`, '#99306=IFCCARTESIANPOINT((0.,0.));', '#99307=IFCAXIS2PLACEMENT2D(#99306,$);', '#99308=IFCRECTANGLEPROFILEDEF(.AREA.,$,#99307,0.2,0.4);', '#99309=IFCCARTESIANPOINT((-0.039223227,0.,0.196116135));', '#99310=IFCDIRECTION((0.980580675691,0.,0.196116135138));', '#99311=IFCDIRECTION((0.,1.,0.));',
          '#99312=IFCAXIS2PLACEMENT3D(#99309,#99310,#99311);', '#99313=IFCDIRECTION((0.,0.,1.));', '#99314=IFCEXTRUDEDAREASOLID(#99308,#99312,#99313,10.198039027);', "#99315=IFCSHAPEREPRESENTATION(#18,'Body','SweptSolid',(#99314));", '#99316=IFCCARTESIANPOINT((0.,0.,0.));', '#99317=IFCCARTESIANPOINT((10.,0.,2.));', '#99318=IFCPOLYLINE((#99316,#99317));', "#99319=IFCSHAPEREPRESENTATION(#19,'Axis','Curve3D',(#99318));",
          '#99320=IFCPRODUCTDEFINITIONSHAPE($,$,(#99315,#99319));', '#99321=IFCCARTESIANPOINT((0.,0.,2.6));', '#99322=IFCDIRECTION((0.,0.,1.));', '#99323=IFCDIRECTION((1.,0.,0.));', '#99324=IFCAXIS2PLACEMENT3D(#99321,#99322,#99323);', '#99325=IFCLOCALPLACEMENT(#31,#99324);']);
        await s.draw(await s.model(text, 'Kvarnen med lutande balk'), [99300]); await wait(800); await shot('i-3d');
        await storey(); await s.menu('build', 'beam'); await set('[data-model-tools-beam="z"]', '2.6'); await set('[data-model-tools-beam="level"]', 'bottom'); await set('[data-model-tools-beam="rise"]', '2'); await clicks([[0, -2], [10, -2]]); await wait(500); await shot('underkant-steget', { show: '.dm-right [data-model-tools-beam="level"]' });
      } },
      // P-1566, what the core 1.82.0 brings: roofs over an L, a pipe that takes along what it is connected to and what it tells afterwards, and true north.
      { name: 'k182-tak', async run() {
        await s.draw(await s.model(D.require('tests/fixtures/plan-house').start, 'Stugan')); await storey(); const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; const ell = [[0, 0], [10, 0], [10, 5], [5, 5], [5, 9], [0, 9], [0, 0]];
        view.map.getView().setCenter([5, 4.5]); view.map.getView().setResolution(Math.max(0.014, 14 / q('[data-model-plan]').clientWidth)); view.map.renderSync(); const to = async (/** @type {string} */ id) => { q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:' + id } })); await wait(1500); };
        await s.menu('build', 'wall'); await clicks(ell); await s.menu('build', 'wall'); await s.menu('build', 'roof'); await clicks(ell); await wait(500); await shot('sadeltak-plan', { show: '[data-model-tools-roof="shape"]' }); await to('3d'); await shot('sadeltak-3d');
        await to('2d'); await until(() => q('[data-model-plan] .dm-model-plan-map') && q('[data-model-tools-roof="shape"]'), 'the plan again'); press('[data-model-tools-undo]'); await wait(300); await set('[data-model-tools-roof="shape"]', 'gambrel'); await clicks(ell); await wait(500); await to('3d'); await shot('brutet-tak-3d');
      } },
      { name: 'k182-ror', async run() {
        const base = D.require('tests/fixtures/drawing-house').ifcText({ style: true }).replace(/(#260=IFCRELCONTAINEDINSPATIALSTRUCTURE\([^(]*\()/, '$1#99400,');
        const text = adding(base, ["#99400=IFCPIPESEGMENT('0Scen18200000000000001',$,'KV1',$,$,#99414,#99412,$,.RIGIDSEGMENT.);", '#99401=IFCCARTESIANPOINT((0.,0.));', '#99402=IFCAXIS2PLACEMENT2D(#99401,$);', '#99403=IFCCIRCLEPROFILEDEF(.AREA.,$,#99402,0.06);', '#99404=IFCCARTESIANPOINT((0.,0.,0.));', '#99405=IFCDIRECTION((1.,0.,0.));', '#99406=IFCDIRECTION((0.,1.,0.));',
          '#99407=IFCAXIS2PLACEMENT3D(#99404,#99405,#99406);', '#99408=IFCDIRECTION((0.,0.,1.));', '#99409=IFCEXTRUDEDAREASOLID(#99403,#99407,#99408,6.);', "#99410=IFCSHAPEREPRESENTATION(#18,'Body','SweptSolid',(#99409));", '#99411=IFCCARTESIANPOINT((2.,-1.5,2.4));', '#99412=IFCPRODUCTDEFINITIONSHAPE($,$,(#99410));', '#99413=IFCAXIS2PLACEMENT3D(#99411,$,$);', '#99414=IFCLOCALPLACEMENT(#31,#99413);']);
        await s.draw(await s.model(text, 'Kvarnen med rör'), [99400]); await until(() => q('[data-model-wall-follow]'), 'the button beside the pipe'); await wait(500); await shot('valt-3d', { show: '[data-model-wall-follow]' });
        await storey(); await s.menu('modify', 'move'); await clicks([[5, -1.5], [5, -1.5], [5, -2.5]]); await wait(500); await shot('flyttat', { show: '.dm-right [data-ai-changes]' });
      } },
      { name: 'k182-ror-sagt', take: ['core182', 'core 1.82: after F'], at: [['anteckningarna', "const said = Array.from(panel.el", "Object.assign(panel.el.style, { position: 'fixed', inset: '0 auto 0 0', width: '420px', padding: '16px', overflow: 'auto', background: 'var(--dm-bg)', zIndex: '9000' });", '[data-ai-notes]']] },
      { name: 'k182-norr', async run() {
        const text = D.require('tests/fixtures/core182').house.replace(/0\.4597049655923278,0\.8880717001513767/g, '0.5,0.866025403784439'); await s.draw(await s.model(text, 'Huset med kartans norr'));
        await until(() => q('[data-georef-normalize]'), 'Skriv sant norr'); await wait(300); await shot('kartans-norr', { show: '[data-georef-normalize]' }); press('[data-georef-normalize]'); await until(() => q('[data-ai-changes] li'), 'the step'); await wait(400); await shot('steget', { show: '.dm-right [data-ai-changes]' });
      } },
      // The core 1.84.0: curved sides of a slab and a flat roof, walls like the marked one, a straight wall bent and a handrail's measures in the inspector.
      { name: 'k184-bagar', async run() {
        await s.draw(await s.drawn({ style: true })); await storey(); const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; view.map.getView().setCenter([14, 4]); view.map.renderSync(); await wait(400);
        await s.menu('build', 'slab'); await clicks([[13, 0], [18, 0]]); await set('[data-model-tools-sides]', 'arc'); await clicks([[18, 5]]); await hover([20.5, 2.5]); await wait(300); await shot('sidan-foljer', { show: '[data-model-tools-sides]' });
        await clicks([[20.5, 2.5]]); await set('[data-model-tools-sides]', 'straight'); await clicks([[13, 5], [13, 0]]); await wait(600); await shot('bjalklaget', { show: '.dm-right [data-ai-changes]' });
      } },
      // A tool's fields under the plan while its hint is long: what the text covers is scrolled clear of it, and the plan keeps its height.
      { name: 'ritkort', widths: [390], async run() {
        const ds = await s.drawn({ style: true }); const ids = (await D.require('data/model').rowsOf(ds.id, "select id from data where namn = 'V1'")).map((x) => Number(x.id)); await s.draw(ds, ids); await storey();
        await s.menu('build', 'slab'); await storey('Tak'); const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; view.map.getView().setCenter([14, 4]); view.map.renderSync(); await wait(400);
        await clicks([[13, 0], [18, 0], [18, 5], [13, 5]]); await wait(300); if (!q('[data-model-tools-dropped]')) state.errors.push('ritkort: nothing is said of the element let go'); await shot('langt', { show: '[data-model-tools-heading]' });
      } },
      { name: 'k184-falt', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); const id = Number(s.ids(text, 'IFCWALL')[0] || s.ids(text, 'IFCWALLSTANDARDCASE')[0]); await D.ensure(['ai']); const ops = D.require('data/ifc-ops'); const keep = ops.editInfoOf; let given = /** @type {any} */ (null);
        ops.editInfoOf = async () => ({ parameters: given, types: [], templates: [] });
        try {
          given = { kind: 'wall', name: 'V1', start: [0, 0], end: [10, 0], thickness: 0.35, height: 2.6, base: 0, slant: 0 }; const ds = await s.model(text, 'Kvarnen'); await s.draw(ds, [id]); press(await until(() => q('.dm-right [data-model-edit-element]'), 'Ändra')); await until(() => q('[data-element-edit-measure="arc"]'), 'the rise of the arc', 90000); await wait(400); await shot('vagg-pilhojd', { show: '[data-element-edit-measure="arc"]' });
          press('.dm-right [data-model-edit-element]'); await wait(300); given = { kind: 'handrail', name: 'Ledstång', base: 0, railing: { path: [[0, 0], [4, 0]], height: 0.9, rail: 0.04, spacing: 1, wall: { side: 'left', distance: 0.05, start: 'wall', end: 'floor', rise: 0 } } };
          press('.dm-right [data-model-edit-element]'); await until(() => q('[data-element-edit-measure="rail.height"]'), 'the handrail', 90000); await wait(400); await shot('ledstang', { show: '[data-element-edit-measure="rail.height"]' });
          given = { kind: 'wall', name: 'V1', start: [0, 0], end: [10, 0], thickness: 0.35, height: 2.6, base: 0, slant: 0 }; press('.dm-right [data-model-edit-element]'); await storey(); await s.menu('build', 'wall'); if (q('[data-model-tools-like]')) { press('[data-model-tools-like]'); await wait(800); } await clicks([[12, 0], [16, 0]]); await wait(300); await shot('som-den-markerade', { show: '[data-model-tools-like]' });
        } finally { ops.editInfoOf = keep; }
      } },
      // P-1607: the systems in Struktur, the colours by system, what changes a system and the card with the installations' names.
      { name: 'm11-system', async run() {
        await s.open(await s.model(D.require('tests/fixtures/systems').text().replace(/(IFCSLAB\([^\n]*'Tak',\$,\$,#\d+,)#\d+/, '$1$$'), 'Huset med system utan tak')); await wait(500); await set('[data-model-color]', 'system'); await until(() => q('[data-model-color-legend="system"] li'), 'the legend'); await wait(500); await shot('farg', { show: '[data-model-color-legend]' });
        const fold = q('[data-model-structure]').closest('dm-collapsible'); if (!q('[data-model-structure-choose]')) (fold.querySelector('summary') || fold).click(); await until(() => q('[data-model-structure-choose]'), 'the structures'); await set('[data-model-structure-choose]', 'systems'); await wait(500); await shot('trad', { show: '[data-model-structure-tree]' });
      } },
      { name: 'm11-kort', take: ['system-names', 'system names: the card'], at: [['installationer', "press('[data-designations-tag-write]')", "Object.assign(card.style, { position: 'fixed', inset: '0 auto 0 0', width: '520px', overflow: 'auto', background: 'var(--dm-bg)', zIndex: '9000' });", '[data-designations-installations]']] },
      { name: 'm11-andra', take: ['system-names', 'system names: Ändra'], at: [['namn', "form.destroy()", "document.body.appendChild(form.el); Object.assign(form.el.style, { position: 'fixed', inset: '0 auto 0 0', width: '360px', padding: '16px', background: 'var(--dm-bg)', zIndex: '9000' });", '[data-structure-change="named"]']] },
      // P-1459, P-1460, P-1462: what moves in the schedule before it is approved, a rounded corner with what goes with it, and a handrail with two kinds of ends.
      { name: 'f660-tidplan', async run() {
        await s.draw(await s.model(planned(), 'Kvarnen med tidplan')); press('[data-model-schedule4d-toggle]'); await until(() => q('[data-gantt]'), 'the chart', 60000); const finish = '[data-schedule4d-task-day="finish"]';
        press('[data-gantt-pick="9230"]'); await set(finish, '2027-01-08'); await until(() => q('[data-schedule-moves-task]'), 'what moves'); await wait(400); await shot('senare', { show: '[data-schedule-moves]' });
        press('[data-gantt-pick="9240"]'); await set(finish, '2027-01-11'); await until(() => q('[data-schedule-moves-earlier]'), 'what could be earlier'); await wait(400); await shot('kan-tidigare', { show: '[data-schedule-moves]' });
        const sw = q('[data-schedule-moves-earlier]'); sw.checked = true; sw.dispatchEvent(new Event('change')); await until(() => q('[data-schedule-moves-task][data-earlier]'), 'what moves earlier'); await wait(400); await shot('tidigare', { show: '[data-schedule-moves]' });
        press('[data-schedule4d-change]'); await until(() => all('[data-ai-changes] li').length > 0, 'the steps'); await wait(800); await shot('stegen', { show: '.dm-right [data-ai-changes]' });
      } },
      // What the core reads of the walls and the slab is given here, so that Python is not needed for the pictures.
      { name: 'f660-horn', async run() {
        await s.draw(await s.drawn({ style: true })); await D.ensure(['ai']); const ops = D.require('data/ifc-ops'); const keep = ops.editInfoOf;
        const wall = { parameters: { kind: 'wall', height: 2.6, thickness: 0.35, base: 0, name: 'V1' }, material: { kind: 'layers', layers: [['Tegel', 0.12], ['Mineralull', 0.15], ['Betong', 0.08]], from_type: false } }; const slab = { parameters: { kind: 'slab', outline: [[0, 0], [10, 0], [10, 8], [0, 8]] }, material: null };
        const slabs = new Set(s.ids(D.require('tests/fixtures/drawing-house').ifcText({ style: true }), 'IFCSLAB')); ops.editInfoOf = async (_ds, id) => (slabs.has(Number(id)) ? slab : wall);
        try {
          await storey(); await s.menu('modify', 'join'); await set('[data-model-tools-form="join.kind"]', 'round'); await set('[data-model-tools-form="join.radius"]', '2.5'); await clicks([[4.5, 0.1], [9.9, 4]]);
          await until(() => { const x = q('[data-model-tools-error]'); return x && x.textContent.trim(); }, 'the opening said'); await wait(300); await shot('oppning-i-hornet', { show: '[data-model-tools-form="join.kind"]' });
          if (q('[data-model-tools-form="join.radius"]')) await set('[data-model-tools-form="join.radius"]', '1.5'); await clicks([[9.9, 4]]);
          await until(() => q('[data-model-round-also="slab"]'), 'the offer'); await wait(500); await shot('erbjudandet', { show: '[data-model-tools-form="join.kind"]' });
          press('[data-model-round-also="slab"]'); await until(() => !q('[data-model-round-also="slab"]'), 'the slab'); await wait(500); await shot('med-bjalklaget', { show: '.dm-right [data-ai-changes]' });
        } finally { ops.editInfoOf = keep; }
      } },
      { name: 'f660-ledstang', async run() {
        await s.draw(await s.drawn({ style: true })); await storey(); await s.menu('build', 'railing'); await set('[data-model-tools-railing="wall.at"]', 'wall'); await set('[data-model-tools-railing="wall.ends"]', 'floor'); await set('[data-model-tools-railing="wall.last"]', 'wall');
        await clicks([[1, 7.65], [5.5, 7.65]]); await hover([5.5, 7.65]); await wait(300); await shot('andarna', { show: '[data-model-tools-railing="wall.ends"]' });
      } },
      // P-697: the tools of the core
      tools('p697-bygg', 'build', ['wall', 'slab', 'roof', 'slabhole', 'terrain', 'cutterrain', 'ground', 'portal', 'pipe', 'grossarea', 'volumeparts', 'anyclass']),
      tools('p697-andra', 'modify', ['join', 'clip', 'reseat', 'turn', 'refit', 'repair', 'array']),
      { name: 'p697-form', async run() {
        const F = D.require('tests/shape-fixture').text; const ds = await s.model(F, 'Formhuset');
        for (const [label, id] of [['vagg', 50], ['fonster', 126], ['bjalklag', 149], ['pelare', 174]]) { await s.open(ds, [id]); const part = await until(() => q('[data-model-inspector-section="shape"] summary'), 'Form', 20000); if (!part.parentElement.open) part.click(); await until(() => q('[data-shape-section][data-shape-ready]'), 'the form of ' + label, 20000); await shot(String(label), { show: '[data-shape-section]' }); }
      } },
      { name: 'p697-typ', take: ['type-maker', 'type maker: Redigera typ changes a footing'], at: [['redigera', "f.q('[data-type-maker-save]').click();"]] },
      { name: 'p697-struktur', take: ['ol-storey', 'Struktur: Ny … on a row offers'], at: [['snabbmeny', 'item.click();'], ['formular', "set('name', 'plan 1');"]] },
      { name: 'p697-georef', take: ['georef-site', 'georef in Bearbeta: the coordinate system chosen'], at: [['langt-bort', "const el = select(); el.value = '3011'"], ['steg']], show: '[data-georef-align], [data-georef-waiting]' },
      { name: 'p697-georef-kort', take: ['georef-diagnose', 'georef in Kontrollera'] },
      // P-708: the site model
      { name: 'p153-foton', take: ['photo-model', 'corners clicked in pictures'], at: [['tom', 'await panel.take(await Promise.all'], ['klickad', 'panel.board[0].focus();'], ['forslag', "press($('[data-photo-model-offer-yes]'))"], ['losd', 'const part = (kind'], ['delar', "press($('[data-photo-model-add]'))", '', '[data-photo-model-step="parts"]'], ['plats', "press($('[data-photo-model-add]'))", '', '[data-photo-model-step="place"]'], ['jamfor', '', '', '.dm-photo-compare']] },
      { name: 'p154-markorer', take: ['photo-model', 'printed markers and corners'], at: [['hittade', "assert.equal(panel.state.data.points.length, 0, 'nothing taken in by itself')"], ['granskas', "assert.equal(panel.el.querySelectorAll('[data-photo-model-crop]')", '', '[data-photo-model-offers]'], ['tagna', "press($('[data-photo-model-solve-do]')); await waitFor(() => !panel.state.busy"], ['losd', "press($('[data-photo-model-tracks]'))", '', '[data-photo-model-solve]'], ['horn', "const n = panel.state.offers.list.length;"], ['horn-granskas', "press($('[data-photo-model-offer-no]')); assert.equal(panel.state.offers.list.length, n - 1)", '', '[data-photo-model-offers]']] },
      { name: 'p708-ortofoto', take: ['site-sources', 'terrain photo'], at: [['pa-terrangen', "const [box, o] = asked[1]"]] },
      { name: 'p708-platsmodell', take: ['site-parts', "the layers\\' datasets are chosen in the form"], at: [['vald', 'const none = D.require']] },
      { name: 'p708-ny-modell', take: ['orthophoto', 'orthophoto: the site step of a new building'] },
      // P-710: time, cost, film, broken references, a new project
      { name: 'p710-tidplan', take: ['model-schedule', 'schedule in Bearbeta'], at: [['uppgift', "q('[data-schedule4d-change]').click();"], ['spela-in', "choice('by', '7')"], ['ny-uppgift', "q('[data-op-form=\"task\"] [data-op-go]').click();"]] },
      { name: 'p710-kostnad-over-tid', async run() {
        const ds = await s.model(planned(), 'Kvarnen med tidplan'); await s.draw(ds); press('[data-model-schedule4d-toggle]'); await until(() => q('[data-gantt]'), 'the chart', 60000); await wait(600); await shot('tidplan');
        press('[data-schedule4d-follow]'); await wait(600); await shot('planerat-mot-verkligt'); D.require('tests/open-check').schedule(document, 'cashflow'); await until(() => q('[data-cashflow-chart][data-drawn] canvas'), 'the charts'); await wait(600); await shot('kostnad-over-tid');
      } },
      { name: 'tidkostnad-kostnader', async run() {
        await s.draw(await s.model(planned(), 'Kvarnen med kalkyl')); press('[data-model-costs5d-toggle]'); await until(() => q('[data-costs5d-rows]'), 'the items', 60000); press('[data-uncosted-open]'); await until(() => q('[data-uncosted]'), 'the elements without a cost', 60000); await wait(400); await shot('saknar-kostnad');
        press('[data-uncosted-mark]'); await until(() => q('.dm-right [data-sum-volym]'), 'the sum', 60000); await wait(600); await shot('summa', { show: '.dm-right [data-model-marked-sum]' }); press('[data-cost-file-open]'); await until(() => q('[data-cost-file-pick]'), 'Läs in kalkyl');
        const files = D.require('platform/files'); const keep = files.pick; files.pick = async () => [new File(['Nr;Benämning;Mängd;Enhet;À-pris\n1;Etablering av arbetsplatsen;;;92000\n2;Schaktning och grundläggning med platta på mark;;;412500\n3;Bärande ytterväggar;;;655000\n6;Målning av fasad;186;m2;245\n6.1;Ställning;4;st;3800\n'], 'Kalkyl.csv')];
        try { press('[data-cost-file-pick]'); await until(() => q('[data-cost-file-diff]'), 'the difference'); } finally { files.pick = keep; } await wait(400); await shot('las-in-kalkyl'); await shot('skillnaderna', { show: '[data-cost-file]' });
      } },
      { name: 'tidkostnad-tidplan', async run() {
        await s.draw(await s.model(planned(), 'Kvarnen med tidplan')); press('[data-model-schedule4d-toggle]'); await until(() => q('[data-gantt]'), 'the chart', 60000); D.require('tests/open-check').schedule(document, 'schedulepath'); await until(() => q('[data-schedule-path-critical]'), 'the path', 60000); await wait(400); await shot('kritiska-vagen'); await shot('kritiska-vagen-diagram', { show: '[data-gantt]' });
        D.require('tests/open-check').schedule(document, 'schedulepath'); press('[data-gantt-pick="9230"]'); await until(() => q('[data-schedule4d-along]'), 'the task'); await set('[data-schedule4d-task-day="finish"]', '2026-12-31'); press('[data-schedule4d-change]'); await wait(1200); await shot('flyttas-efter', { show: '.dm-right [data-ai-changes]' });
      } },
      { name: 'tidkostnad-grundplan', async run() {
        const f = D.require('tests/strip-fixture'); const base = D.require('tests/fixtures/drawing-house').ifcText({});
        await s.draw(await s.model(adding(base, f.PLAN.concat(f.KEPT)), 'Huset med grundplan')); press('[data-model-schedule4d-toggle]'); await until(() => q('[data-gantt]'), 'the chart', 60000); D.require('tests/open-check').schedule(document, 'baseline'); await until(() => q('[data-baseline-diff]'), 'the difference', 60000); await wait(400); await shot('jamfors'); await shot('jamfors-diagram', { show: '[data-gantt]' });
        D.require('tests/open-check').schedule(document, 'ganttsheet'); await until(() => q('[data-gantt-sheet-preview]'), 'the sheet', 60000); await wait(600); await shot('skriv-ut', { show: '[data-gantt-sheet]' });
      } },
      { name: 'p990-nyckeltal', async run() {
        const f = D.require('tests/strip-fixture'); const base = D.require('tests/fixtures/drawing-house').ifcText({}); const wall = Number(/^#(\d+)\s*=\s*IFCWALL/m.exec(base)[1]);
        await s.open(await s.model(adding(base, f.COSTS(wall)), 'Huset med nyckeltal')); const sec = await until(() => q('[data-model-inspector-section="figures"]'), 'Nyckeltal'); /** @type {any} */ (sec).reveal(); await until(() => q('[data-live-figure]'), 'the figures', 60000);
        press('[data-live-choose]'); q('[data-live-pick="volume"]').click(); await until(() => !q('[data-live-figure="volume"]'), 'one less'); q('[data-live-pick="cost"]').click(); await until(() => q('[data-live-figure="cost"]'), 'the cost', 60000); await wait(400); await shot('valda', { show: '[data-live-figures]' });
        const heavy = q('[data-model-inspector-section="heavy"]'); /** @type {any} */ (heavy).reveal(); await until(() => q('[data-heavy-row]'), 'the heaviest'); await wait(300); await shot('tyngsta', { show: '[data-heavy]' });
      } },
      { name: 'p1009-form-i-2d', async run() {
        const F = D.require('tests/shape-fixture'); const ds = await s.model(F.text, 'Formhuset'); await s.draw(ds, [F.IDS.footing]); await storey();
        press(await until(() => q('[data-model-own-tool="shape"]'), 'Redigera form', 20000)); await until(() => q('[data-model-shape-done]'), 'the corners', 20000); await wait(400);
        // The theme of each picture draws the plan anew, which leaves Redigera form.
        await shot('horn', { before: async () => { if (!q('[data-model-shape-done]')) { press(await until(() => q('[data-model-own-tool="shape"]'), 'Redigera form', 20000)); await until(() => q('[data-model-shape-done]'), 'the corners', 20000); await wait(400); } } });
      } },
      { name: 'p999-varianter', async run() {
        const f = D.require('tests/strip-fixture'); const base = D.require('tests/fixtures/drawing-house').ifcText({}); const wall = Number(/^#(\d+)\s*=\s*IFCWALL/m.exec(base)[1]);
        await s.draw(await s.model(adding(base, f.COSTS(wall)), 'Huset med varianter')); await storey(); await s.menu('build', 'house'); await clicks([[20, 1]]); await wait(800);
        await until(() => q('[data-variants-open]'), 'Jämför varianter'); press('[data-variants-open]'); await set('[data-variants-values]', '8; 12; 14'); await shot('formular', { show: '[data-variants]' }); press('[data-variants-compare]'); await until(() => q('[data-variants-table]'), 'the columns', 60000); await wait(400); await shot('jamforda', { show: '[data-variants-table]' });
        press('[data-variants-choose="12"]'); await wait(800); await shot('vald', { show: '[data-changes-panel]' });
      } },
      { name: 'p1108-besked', take: ['near-notes', 'near notes: the lines under the steps bring a slab'], at: [['bjalklag-och-rum', "press('[data-near-note=\"slab\"] [data-near-fix]')", "host.style.width = '320px';"]] },
      { name: 'p823-belastning', async run() {
        const g = (n) => "'0Scen8e" + String(n).padStart(15, '0') + "'"; const used = (id, tasks, k) => tasks.map((x, i) => `#${k + i}=IFCRELASSIGNSTOPROCESS(${g(k + i)},$,$,$,(#${id}),$,#${x},$);`);
        const text = adding(planned(), [`#9700=IFCLABORRESOURCE(${g(1)},$,'Snickare',$,$,$,$,#9701,$,$,.CARPENTRY.);`, "#9701=IFCRESOURCETIME($,$,$,'PT900H',2.,$,$,$,$,$,$,$,$,$,$,$,$,$);", ...used(9700, [9220, 9230, 9240], 9710),
          `#9702=IFCLABORRESOURCE(${g(2)},$,'Betongarbetare',$,$,$,$,#9703,$,$,.CONCRETE.);`, '#9703=IFCRESOURCETIME($,$,$,$,3.,$,$,$,$,$,$,$,$,$,$,$,$,$);', ...used(9702, [9210], 9720),
          `#9704=IFCCONSTRUCTIONEQUIPMENTRESOURCE(${g(3)},$,'Tornkran med 45 m utligg',$,$,$,$,$,$,$,.LIFTING.);`, ...used(9704, [9210, 9220], 9730)]);
        await s.draw(await s.model(text, 'Kvarnen med tidplan')); press('[data-model-schedule4d-toggle]'); await until(() => q('[data-gantt]'), 'the chart', 60000); D.require('tests/open-check').schedule(document, 'resload');
        await until(() => q('[data-resload-chart][data-drawn] canvas'), 'the load', 60000); await wait(600); await shot('snickare'); await shot('diagrammet', { show: '[data-resload-chart]' });
        press(all('[data-resload-row] button').find((x) => x.textContent.includes('Tornkran'))); await until(() => q('[data-resload-chart][data-drawn] canvas'), 'the crane', 60000); await wait(600); await shot('kran-utan-antal', { show: '[data-resload-chart]' });
      } },
      { name: 'p848-native', take: ['ifc-native', 'the card Native IFC in Kontrollera'], show: '[data-card="native"]', at: [['kortet', "(card.querySelector('[data-native-run] button')"], ['svaret', 'const counts = Array.from('], ['egna-uppsattningar', 'const write = card', '', '[data-native-check="own_sets"]'], ['manniskor', 'const discard = card', '', '[data-native-check="people"]']] },
      { name: 'p822-kontroller-fore-efter', take: ['check-changes', 'Jämför kontrollerna lists the new'], at: [['fore', 'const got = await view.run();', "Object.assign(host.style, { width: '320px' });"], ['jamforelsen', 'const button = '], ['godkand', 'bytes = after.slice(); draw();']] },
      { name: 'p912-medan-jag-ritar', take: ['check-changes', 'the choice runs the design checks alone'], at: [['av', 'await view.setAuto(true);', "Object.assign(host.style, { width: '320px' });"], ['fynden', '// A step more: the preview goes'], ['forra', 'const own = await D.require'], ['for-stor', 'bytes = null; steps = false;']] },
      { name: 'p835-passa-in', take: ['cloud-checks', 'the card compares a LAS file'], at: [['kortet', '// Passa in asks before', '', '[data-card="cloud"]'], ['fragan', "const bs = d.querySelectorAll('.dm-dialog-actions dm-button')"], ['efter', "await D.require('tests/card-table')", '', '[data-card="cloud"]']] },
      { name: 'p710-brutna', take: ['dangling', "dangling: the server\\'s answer becomes the error"], at: [['lista', "el.querySelector('[data-dangling-go=\"1\"] button')"], ['stepkod', "strip.querySelector('[data-step-broken-close] button')"]] },
      { name: 'p710-nytt-projekt', take: ['new-model', 'new model: the form under'], at: [['formular', "form.querySelector('[data-newmodel-create]')"], ['skapad']] },
      // P-724: DXF and sheets
      { name: 'p724-dxf', take: ['dxf-in', 'dxf in: Inh'] },
      { name: 'p724-blad', take: ['sheet-cells', 'sheet cells P-496: the form'], at: [['tom', "find('also-view3d').click()"], ['karta', "fetchIt.click()"], ['fardigt', "find('also-remove').click()"]] },
      { name: 'p842-listor', take: ['sheet-notes', 'sheet notes: the form'], at: [['blad', "assert.ok(host.querySelector('[data-drawing-section=\"lists\"]').open", 'await new Promise((r) => setTimeout(r, 5000));', '[data-drawing-preview]'], ['formular', "find('revision-remove').click()", '', '[data-drawing-section="lists"]']] },
      { name: 'p877-revideringar', take: ['sheet-notes', 'sheet notes P-877: the form'], at: [['skriv', "button.click(); await waitFor(() => asked.length === 2", '', '[data-drawing-section="lists"]'], ['oskrivet', "assert.ok(button.disabled && find('revisions-why')", '', '[data-drawing-section="lists"]']] },
      { name: 'p844-historik', take: ['element-history', 'element history: saved versions'], at: [['vagg', 'guid = first.slabGuid; ui.sync();']] },
      { name: 'p845-nuddar', take: ['clash', 'clash: the tool in Kontrollera runs'], first: ['clash: through web-ifc in the worker'], at: [['lista', "listed.value = 'clashes'"]], show: '[data-clash-list]' },
      { name: 'p724-underlag', take: ['plan-underlay-files', 'underlays: Underlag in Bearbeta'], at: [['kalibrerad']] },
      { name: 'p724-ritning', take: ['model-sheets', "model sheets K7: Visualisera shows a drawing"] },
      { name: 'p724-dxf-text', async run() { const ds = await s.file('ritning.dxf', lettered(), 'Planritning med texter'); await s.mode('bearbeta', ds); await until(() => q('[data-model-layers]'), 'the drawing'); await shot('ritning'); await shot('lager', { show: '[data-model-layers]' }); } },
      { name: 'p818-rumsfarger', take: ['model-sheets', 'model sheets P-818'], at: [['form', "const drawn = await (await form.blob('svg'))"], ['blad', "const pdf = await sheets.pdfOf", '', '[data-drawing-preview]']] },
      // P-727: IFCX
      { name: 'p727-ifcx', take: ['ifcx', 'ifcx: Inh'], at: [['uppgifterna', 'const kept = await files.list', "const S = D.require('tests/scenes').s; await S.app(); D.shell.store.set({ datasets: await datasets.list('all') }); await S.mode('hantera', meta);"], ['modellen', 'const kept = await files.list', 'await S.open(meta);']] },
      { name: 'p809-ifc5', take: ['ifcx-save', 'ifcx save P-809: from Analysera'], at: [['fore', "q('[data-ifc5-run]').click();", '', '[data-ifc5-save]'], ['kortet', "assert.ok(card.querySelector('[data-ifc5-lost]').offsetHeight", '', '[data-card="ifc5-saved"]']] },
      // P-729: measures, the climate item, the building formats
      { name: 'p729-ortofoto-matt', take: ['orthophoto', 'orthophoto: the base-layer'] },
      { name: 'p729-mat', take: ['map', 'map view: Bearbeta draws its map in OpenLayers'], at: [['matt', 'const kept = view.measurer.kept();']] },
      { name: 'p729-klimatpost', async run() { const F = D.require('tests/fixtures/drawing-house').ifcText({}); const ds = await s.model(F, 'Kvarnen A-modell'); await s.open(ds, [s.ids(F, 'IFCWALL')[0]]); await until(() => q('[data-impact-section]'), 'the climate item'); await shot('vagg', { show: '[data-impact-section]' }); await s.mode('exportera', ds); await shot('exportera'); } },
      // P-730: class tables, a row or a grid
      { name: 'p730-klasstabeller', take: ['class-tables', 'class tables: the panel saves'], at: [['last', "await panel.save();"], ['klassad']] },
      { name: 'p730-rad-eller-rutnat', take: ['pattern', 'pattern: the panel reads a row'], at: [['rad', 'assert.equal(await a.apply(), 4);', 'document.body.appendChild(a.el);']] },
      { name: 'p730-klassfiler', async run() { const F = D.require('tests/fixtures/drawing-house').ifcText({}); const ds = await s.model(F, 'Kvarnen A-modell'); await s.open(ds, [s.ids(F, 'IFCWALL')[0]]); s.button(/Klasstabeller|Classification tables|Klassifikationstabellen/, '.dm-right'); await until(() => q('[data-class-sources]'), 'the sources'); await shot('var-finns', { show: '[data-class-sources] summary' }); } },
      // P-731
      { name: 'p731-kostnader', take: ['model-costs', 'costs in Bearbeta'], at: [['post', "q('[data-costs5d-change]').click();"], ['element', "q('[data-model-schedule4d-toggle]').click();"]] },
      { name: 'p731-arbetstider', take: ['planning-forms', 'work calendars: Arbetstider makes'], at: [['kalender', "f.state.target = '2';"]] },
      // P-736: areas, energy, the control plan's days
      { name: 'p860-klimat', take: ['climate', 'climate: the declaration as it is handed in'], first: ['climate: setup'], at: [['epd-dialog', "set(dialog.querySelector('[data-epd=\"indicator\"]')"], ['material', "press(at('[data-climate-epd=\"m:gips\"]'))"], ['transport', "set(way.querySelector('[data-transport-leg=\"1\"] [data-transport=\"km\"]'), '');"], ['transport-i-listan', "await view('site');"], ['area-energi', "await view('form');"], ['formular', "await view('declaration');"], ['formular-tal', "await view('declaration');", '', '[data-climate-form-figures]'], ['underlag', "press(at('[data-climate-report]'))"], ['jamforelse', "press(at('[data-climate-report]'))", '', '[data-climate-against-card]'], ['byggherre', "press(at('[data-climate-report]'))", '', '[data-climate-builder-card]'], ['per-kategori', '} finally {']] },
      { name: 'p2544-xml', take: ['climate-xml', 'climate XML: the tool takes the area'], at: [['ytorna', "set(at('[data-climate-view]'), 'declaration'); press(await wait(() => at('[data-climate-result=\"declaration\"]') && at('[data-climate-xml-save]'), 'the button'));", '', '[data-climate-use-area]'], ['saknas', "const action = ("], ['uppraknat', "t.equal(both.getAttribute('data-climate-xml-uplift')", '', '[data-climate-xml-uplift]']] },
      { name: 'p2547-material', take: ['material-flow', 'material flow: read from a model with Status'], at: [['stegen', "set(await wait(() => at('[data-flow-measure]')"]] },
      { name: 'p2551-tvivel', take: ['climate-doubt', 'climate doubt: read from a model'], at: [['fragan', "/** @type {any} */ (field).value = 'Dubbel"], ['svaret', "const scan = D.require('data/share-scan')", '', '[data-climate-doubt]']] },
      { name: 'p2490-varden', take: ['climate-kept', 'climate values: the materials say where'], at: [['tidigare', "const button = at('[data-climate-earlier-adopt]')", "card.scrollIntoView();"], ['kallan', '} finally { root.remove(); }', "at('[data-climate-from]').scrollIntoView({ block: 'center' });"]] },
      { name: 'p2483-status', take: ['element-standing', 'Climate: the panel and the report say'], at: [['raknas-inte', "card.open = true; const show", "card.open = true; card.scrollIntoView();"]] },
      { name: 'p2524-ombyggnad', take: ['element-standing', 'Status: a house rebuilt'], at: [['stangd', "card.open = true; const line", "card.scrollIntoView();"], ['oppen', "const press = (el) =>", "line.scrollIntoView({ block: 'center' });"]] },
      { name: 'p2571-nya', take: ['element-standing', 'Status: a house rebuilt'], at: [['knappen', "const press = (el) =>", "line.scrollIntoView({ block: 'center' });"], ['inget-valt', "const okay = () => press("], ['en-typ-vald', "okay(); const panel = await"], ['andringen', "const accept = await wait("]] },
      { name: 'p2570-publicera', take: ['climate-kept', 'climate values: the material passport, the logbook'], at: [['kortet', "await adopt(root, page, 'Publicera')", "(await wait(() => root.querySelector('[data-climate-earlier]'), 'the card')).scrollIntoView({ block: 'center' });"]] },
      { name: 'p2533-tidigare-val', take: ['climate-kept', 'climate values: the material passport, the logbook'], at: [['materialpass', "await adopt(panel.el, pass,", "await wait(() => panel.el.querySelector('[data-climate-earlier-settled]'), 'the card'); panel.el.style.cssText = 'position:fixed; inset:0; z-index:9000; padding:16px; overflow:auto; background:var(--dm-bg);';"], ['dagbok', "await adopt(view.el, diary,", "view.el.style.cssText = 'position:fixed; inset:0; z-index:9000; padding:16px; overflow:auto; background:var(--dm-bg);';"]] },
      // An environmental product declaration out of its ZIP: what it says, and laid on a type of a model (P-2444).
      { name: 'epd-fil', async run() {
        const f = D.require('tests/fixtures/epd-files'); await s.drawn({ style: true }); await s.mode('inhamta'); const zip = await f.zip({ 'processes/skiva.xml': f.xml({ name: 'Påhittad gipsskiva 12,5 mm', valid: '2024' }), 'flows/skiva.xml': f.flow({ material: [['layer thickness', 'm', 0.0125]] }) }, 'epd-skiva.zip');
        (await until(() => q('.dm-center dm-dropzone'), 'the drop zone')).dispatchEvent(new CustomEvent('dm-files', { detail: { files: [zip] }, bubbles: true })); await until(() => q('[data-import-epd]'), 'the declaration'); await wait(500); await shot('inhamta');
        Array.from(document.querySelectorAll('.dm-center dm-button')).find((b) => b.textContent.trim() === D.t('common.import')).querySelector('button').click(); await until(() => q('[data-epd-open]'), 'imported'); await shot('klar'); press('[data-epd-open]');
        const on = await until(() => q('[data-epd-lay="on"]'), 'the types', 60000); await shot('dialogen'); const first = on.options.find((o) => o.value); await set('[data-epd-lay="on"]', first.value); await wait(300); await shot('vald', { show: '[data-epd-result]' });
        for (const k of ['density', 'thickness', 'piece']) if (q(`[data-epd-lay="${k}"]`)) await set(`[data-epd-lay="${k}"]`, k === 'thickness' ? '0,0125' : '720'); press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => q('.dm-right [data-ai-changes]'), 'the steps', 60000); await wait(800); await shot('andringar', { show: '.dm-right [data-ai-changes]' });
      } },
      { name: 'icdd-fil', take: ['icdd-file', 'through Inhämta'], at: [['dokument', "await P.choose(`.dm-center dm-select[label="], ['lankar', "await P.press(P.named(t('common.import')), 'Importera'); await P.until('.dm-center .dm-success', 'the table made'"]] },
      { name: 'p1091-livscykel', take: ['climate-life', 'climate life: the view in the climate tool'], at: [['fran-borjan', "// The model's own declaration of the roof."], ['epd-i-modellen', "// The gypsum boards' values out of an EPD.", "at('[data-life-model]').closest('.dm-card').scrollIntoView();"], ['vardena', "set(entry('indicator'), 'GWP-GHG'); save();"], ['material', "press(await there('[data-life-energy-add]'));", "at('[data-life-count]').scrollIntoView();"], ['gransvarde', "await pick('[data-life-limit-area]', '60');", "at('[data-life-limit]').scrollIntoView();"], ['blandad', "assert.deepEqual(at('[data-life-format]').options", "at('[data-life-limit]').scrollIntoView();"], ['klart', "const files = shell.ctx.services.files;", "at('[data-life-table]').scrollIntoView();"], ['energi-och-hel-byggnad', "press(at('[data-life-service]'));", "at('[data-life-own-add]').scrollIntoView({ block: 'end' });"]] },
      { name: 'p875-ytskikt', take: ['climate', 'climate: the surface layers of a model file'], first: ['climate: setup'], at: [['att-avgora', "set(wall.querySelector("]] },
      { name: 'p736-areor', take: ['areas', 'areas: rooms with their floor'], at: [['vaningar', "pick.value = 'rooms'"], ['rum', '} finally { root.remove(); }'], ['som-tabell', '} finally { root.remove(); }', "Array.from(root.querySelectorAll('.dm-center dm-button')).find((b) => b.textContent.trim() === t('text.create.dataset')).querySelector('button').click(); (await waitFor(() => document.querySelector('dialog[open] .dm-dialog-actions dm-button[variant=\"primary\"] button'), 5000, 'the name')).click(); const kept = await waitFor(() => shell.store.get().datasets.find((d) => d.id !== ds.id), 10000, 'the table'); shell.store.set({ selectedId: kept.id }); await shell.activate('bearbeta'); await wait(1500);"]] },
      { name: 'p736-areor-uppmatt', take: ['area-measure', "measured areas: a model\\'s storeys"] },
      { name: 'p736-energital', take: ['energy-number', 'energy number: the municipalities'] },
      { name: 'p736-forfallodagar', take: ['control-due', 'control plan days: a row follows'], at: [['dialog', "Array.from(dialog.querySelectorAll('dm-button')).find"], ['avisering', 'const moved = await plan.followSchedule']] },
      // P-738: the ventilation control, a plan's stages, Norway, the basis, a comprehensive plan
      { name: 'p738-ovk', take: ['ventilation-control', 'ventilation control: the card answers'] },
      // The rows of an old plan's legend: one that the catalogue knows, and last one that it does not (P-1694).
      { name: 'plan-teckenforklaring', async run() {
        await s.app(); await D.ensure(['recipes', 'plan', 'bearbeta'], () => null); await D.require('io/import').runFiles([new File(['Bestämmelser'], 'bestammelser.md', { type: 'text/markdown' })], { format: 'documents' }, 'Bestämmelser'); await wait(1500); const plan = await D.require('data/plan-new').createDetailed({ name: 'Plan med kartblad', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumAntagande: '1966-06-01', datumLagakraft: '1966-06-01' }); const at = { dataset: plan.id, kind: 'text' };
        await D.require('data/plan-work').write(plan.id, () => ({ found: [{ key: 'read', areas: [{ id: 'r1', original: 'Bostadsändamål', mark: 'Bs', where: '', at, conf: 88 }, { id: 'r2', original: 'Drakstallar', mark: 'Zx', where: '', at, conf: 80, unknown: true }] }] }));
        await s.listed(plan.id); await s.mode('bearbeta', plan); await until(() => { if (q('[data-planread-one]')) return true; const closed = q('[data-plandig-step="provisions"] .dm-list-item[aria-expanded="false"]'); if (closed) closed.click(); return false; }, 'the readings', 30000); await until(() => q('[data-planread-edit]'), 'the first', 20000); await shot('kand', { show: '[data-planread-count]' });
        press('[data-planread-prev]'); await until(() => q('[data-planread-unknown]') && q('[data-planread-edit]'), 'the unknown one', 20000); await shot('okand', { show: '[data-planread-count]' });
      } },
      { name: 'p738-skeden', take: ['plan-stages', 'plan stages: the section shows'], at: [['tyska', '// The section in German.'], ['svenska', '// The section in Swedish.']] },
      { name: 'p738-norge', take: ['country', 'country: the card in Hantera'], at: [['land', "const notice = await waitFor(() => root.querySelector('.dm-center [data-country-notice"], ['norska-kortet', "// Internationellt", '', '[data-card="norway-check"]'], ['internationellt']] },
      { name: 'p738-provningsgrund', take: ['plan-check', 'plan basis: the view offers to fetch'] },
      { name: 'p738-plankontroll', take: ['plan-check', 'plan check: an IFC model with a map'], at: [['resultat', "root.querySelector('[data-planproposal-create] button')", '', '[data-card="plan-check"]'], ['pa-kartan', "root.querySelector('[data-plancheck-3d] button')).click", '', '[data-card="plan-check"]'], ['i-3d', "root.querySelector('[data-plan-3d-hearing] button')"]] },
      { name: 'p738-plankontroller', take: ['kind-checks', "kind checks: Kontrollera shows a plan\\'s checks"], at: [['kort', 'obj.click();']] },
      // P-324: a made-up comprehensive plan and a made-up detailed plan with names, letters and a colour chosen.
      { name: 'planstil', async run() {
        await s.app(); await D.ensure(['plan', 'bearbeta']); const plan = D.require('data/plan');
        const box = (c, r, k = 1) => JSON.stringify({ type: 'Polygon', coordinates: [[[0, 0], [k, 0], [k, k], [0, k], [0, 0]].map(([x, y]) => [15.2 + (c + x) * 0.006, 59.28 - (r + 1 - y) * 0.003])] });
        const make = async (name, slag, columns, rows) => { const ds = await D.require('data/dataset-files').createDataset({ name, kind: 'plan', columns, rows: rows.map((o, ordning) => columns.map((c) => { const v = Object.assign({ ordning }, o)[c.name]; return v === undefined ? null : v; })), meta: { plan: { slag, namn: name, crs: 'EPSG:3006' } } }); D.shell.store.set({ datasets: await D.require('data/datasets').list('all') }); return ds; };
        const uses = Object.keys(plan.OP_USE_COLORS).filter((u) => u !== 'fiske'); const cap = (u) => u[0].toUpperCase() + u.slice(1);
        const op = await make('Översiktsplan för Provby', 'oversiktsplan', plan.OP_COLUMNS, uses.map((u, i) => ({ objektid: 'u' + i, tema: 'markochvattenanvandning', innehallstyp: cap(u), namn: cap(u), geometri: box(i % 6, Math.floor(i / 6)) }))
          .concat(uses.slice(0, 6).map((u, i) => ({ objektid: 'n' + i, tema: 'markochvattenanvandning', innehallstyp: cap(u), anvandningsstatus: 'Ny', namn: cap(u), geometri: box(i, 4) })), [{ objektid: 'r', tema: 'riksintressen', innehallstyp: 'Kulturmiljövård', namn: 'Provby', geometri: box(1.5, 1.5, 1.5) }]));
        const dp = await make('Detaljplan för Provby', 'detaljplan', plan.DP_COLUMNS, Array.from('BCDEGHJKLMNOPRSTUVWYZ').concat(['GATA', 'PARK', 'TORG']).map((b, i) => ({ objektid: 'd' + i, objekttyp: 'anvandning', beteckning: b, formulering: b, geometri: box(i % 6, Math.floor(i / 6)) })));
        // P-1572 and P-1573: names on more lines, letters for greyscale, the municipality's own colour and its dialog.
        const tick = (sel) => { const x = /** @type {any} */ (q(sel)); x.checked = true; x.dispatchEvent(new Event('change', { bubbles: true })); };
        const view = async (ds) => { await s.mode('hantera'); await wait(500); await s.mode('bearbeta', ds); await until(() => q('.dm-plan-view[data-plan-layers-drawn]'), 'the map'); await wait(1500); };
        await view(dp); await shot('detalj'); await view(op); await shot('oversikt', { show: '[data-op-legend]' });
        tick('[data-plan-codes-toggle]'); await wait(800); await shot('bokstaver', { show: '[data-op-legend]' });
        await D.require('data/plan-edit').setColour(op.id, ['u0', 'n0'], '#ffd37f'); await view(op); press('[data-op-colour]'); await until(() => q('dialog[open] [data-op-colour-dialog]'), 'the colour'); await wait(300); await shot('fargval');
      } },
      { name: 'p738-oversiktsplan', async run() {
        await s.app(); const plan = await D.ensure(['plan'], () => D.require('data/plan')); const box = (x, y, w, d) => JSON.stringify({ type: 'Polygon', coordinates: [[[x, y], [x + w, y], [x + w, y + d], [x, y + d], [x, y]]] });
        const rows = [['pg', 'plangeometri', 'Plangeometri', '', box(15.2, 59.27, 0.02, 0.02)], ['u', 'markochvattenanvandning', 'Bostadsbebyggelse', 'Kvarnbacken', box(15.202, 59.272, 0.008, 0.008)], ['o', 'omrade', '', 'Utan kategori', box(15.212, 59.282, 0.003, 0.003)], ['r', 'riksintressen', 'Naturvård', 'Ådalen', box(15.216, 59.286, 0.01, 0.01)]].map(([objektid, tema, innehallstyp, namn, geometri], ordning) => ({ objektid, tema, innehallstyp, namn, geometri, ordning }));
        const ds = await D.require('data/dataset-files').createDataset({ name: 'Översiktsplan för Kvarnen', kind: 'plan', columns: plan.OP_COLUMNS, rows: rows.map((o) => plan.OP_COLUMNS.map((c) => (o[c.name] === undefined ? null : o[c.name]))), meta: { plan: { slag: 'oversiktsplan', namn: 'Översiktsplan för Kvarnen', crs: 'EPSG:3006' } } });
        D.shell.store.set({ datasets: await D.require('data/datasets').list('all') }); await s.mode('kontrollera', ds); await wait(1500); await shot('kontrollera');
      } },
      // P-740: parts of a volume, the map's AI, the checks after an import, building analysis, the quality report, the requirement matrix
      { name: 'p740-kartans-ai', take: ['map-ai', 'map ai: the panel in the map view'], at: [['forslag', 'await view.ai.panel.undo();']] },
      { name: 'p991-livslangd', async run() {
        const ds = await s.house(); D.shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'service' } }); await D.shell.activate('analysera');
        const rows = await until(() => { const x = all('[data-service-row] [data-service-life]'); return x.length > 1 ? x : null; }, 'the kinds', 60000); [40, 25].forEach((v, i) => { rows[i].value = String(v); rows[i].dispatchEvent(new Event('change', { bubbles: true })); }); await wait(500); await shot('byten');
      } },
      { name: 'p961-vaningsfiler', async run() {
        const ds = await s.house(); await s.mode('exportera', ds); const sel = await until(() => all('.dm-center dm-select').find((x) => x.options.some((o) => o.value === 'model-storeys')), 'the formats'); sel.value = 'model-storeys'; sel.dispatchEvent(new Event('change', { bubbles: true }));
        await until(() => q('[data-storey-file]'), 'the files', 60000); await wait(300); await shot('listan');
      } },
      { name: 'p740-byggnadsanalys', async run() { const ds = await s.house(); D.shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'building' } }); await D.shell.activate('analysera'); await wait(6000); await shot('analysera'); } },
      { name: 'p740-loin', take: ['loin', 'loin: the need of an IDS file'] },
      { name: 'p2657-loin-krav', take: ['loin-krav', 'loin card: a requirement'], at: [['formularet', "assert.ok(!has(q('[data-loin-need-field=\"beteckning\"]'), 'D1'), 'not the door\\'s');"], ['kraven', "'the text beside it')).textContent, 'Väggen är delad i skikt');"], ['forteckningen', "[], 'every control has its tip');", "q('[data-loin-part=\"register\"] summary').click(); q('[data-loin-part=\"new\"] summary').click(); q('[data-loin-part=\"register\"]').scrollIntoView();"]] },
      { name: 'p2663-granska', take: ['loin-review', 'from Kontrollera to the object'], at: [['kortet', "press(q('[data-loin-need-look]'));", '', '[data-loin-need-far]'], ['vad-fattas', "const aspect = (/** @type {string} */ a)", '', '[data-object-needs]'], ['fragan', "say('[data-loin-review-answer]', 'yes');"], ['svaret', "assert.deepEqual(Array.from(needs.querySelectorAll('dm-button, dm-select'))", '', '[data-object-needs]']] },
      { name: 'p2662-ids', take: ['loin-ids', 'the origin chosen in the form'], at: [['ursprunget', "part.querySelector('summary').click();", '', '[data-loin-need-rows]'], ['ids', "const pick = q('[data-loin-ids-need]');", '', '[data-loin-part="ids"]']] },
      { name: 'p740-versionskontroller', take: ['version-checks', 'version checks: the card'] },
      { name: 'p1231-kontrollista', async run() {
        const ds = await s.house(); await s.mode('kontrollera', ds, 'health'); q('[data-checks-every]').reveal(); for (const id of ['health', 'design', 'rooms']) D.require('tests/open-check').row(document, id).querySelector('[data-part="box"]').click();
        press('[data-checks-run]'); await until(() => q('[data-checks-done]'), 'the checks chosen', 120000); await wait(800); await shot('listan'); await shot('kortet', { show: '.dm-right [data-card="health"]' });
        const plan = D.require('data/control-plan'); for (const [title, who] of [['Schaktbotten', 'EE'], ['Armering före gjutning', ''], ['Fuktsäkerhet i yttervägg', '']]) await plan.add(ds.id, { title, who, role: who ? 'contractor' : '', properties: [1], requirement: who ? 'Geoteknisk handling' : '', method: 'visual', documentation: 'self', stage: 'Grund', due: '2027-02-01' });
        await s.mode('hantera', ds); await s.mode('kontrollera', ds, 'control-plan'); await until(() => q('[data-control-point]'), 'the points'); const box = all('[data-control-mark]'); box[1].click(); await wait(200); all('[data-control-mark]')[2].click(); await wait(300);
        await shot('kontrollpunkter', { show: '[data-control-list]' }); press('[data-control-several]'); await until(() => q('dialog[open] [data-control-field="who"]'), 'Ändra valda'); await wait(300); await shot('andra-valda');
      } },
      { name: 'p740-kvalitet', async run() { await s.mode('kontrollera', await s.house(), 'model-quality'); await until(() => q('[data-card="model-quality"]'), 'the quality report'); await wait(1000); await shot('kort', { show: '[data-card="model-quality"]' }); } },
      { name: 'p740-icdd', async run() { await s.house(); await s.mode('dela', await s.table()); press(await until(() => q('[data-icdd-open]'), 'ICDD')); await until(() => q('[data-icdd]'), 'the dialog'); await shot('dialog'); } },
      { name: 'p740-las', async run() {
        await s.app(); const o = await D.ensure(['families'], () => D.require('api/families/opencde')); await D.ensure(['share']);
        Object.assign(o, { containersOf: async () => ({ parts: ['lock'] }), container: async () => ({ data: {} }), lockOf: () => ({ mine: false, heldBy: 'Konstruktör', until: '2027-01-08T16:00:00Z', note: 'Uppdaterar stommen efter samordningsmötet' }) });
        void D.require('ui/share/upload-lock').ask(D.shell.ctx.ui, {}, 'p', 'd', 'Kvarnen A-modell.ifc'); await until(() => q('[data-upload-lock]'), 'the question'); await shot('fraga');
      } },
      { name: 'p740-geodatalager', take: ['cde-geo', 'ui: the CDE source shows'], first: ['cde geo: the capabilities offer geo', 'cde geo: a server of the geodata module alone'], at: [['lager', 'open.click();'], ['jamfor', "card.querySelector('[data-cdegeo-compare-run]')"], ['projekt', "p2.querySelector('[data-cdegeo-list]'), 5000"]] },
      // P-744: the 3D view
      { name: 'p744-3d-bilden', take: ['model-looks', 'looks: the panel'], at: [['konturer', "shell.activate('hantera'); await wait(100)"]] },
      { name: 'p744-snitt', take: ['model-section', 'section: in Bearbeta'], at: [['handtag', "const panel = await waitFor(() => root.querySelector('.dm-right [data-model-views]')"], ['vyer', "// The views are the person's"]] },
      { name: 'p744-ga', take: ['model-walk', 'walk: Bearbeta'], at: [['gar', "items().find((x) => x.id === 'nav-fly')"], ['flyger', "items().find((x) => x.id === 'nav-orbit')"]] },
      { name: 'p744-sol', take: ['model-sun', 'sun: Bearbeta'], at: [['sol', 'await open(nowhere.id);'], ['utan-plats']] },
      { name: 'p744-vaningar-isar', take: ['model-explode', 'explode: Bearbeta'] },
      { name: 'p1110-krav-till-ids', take: ['requirement-sheet', 'requirement sheet: rows are approved'], at: [['kortet', "(open.querySelector('button')).click();", '', '[data-card="requirement-sheet"]'], ['dialogen', '// One guess is approved'], ['rattar', "press('[data-reqsheet-done]');", "at('[data-reqsheet-editor]').scrollIntoView({ block: 'center' });"], ['ids-vyn', 'const rest = (await datasets.list(']] },
      { name: 'p1097-punktfarg', take: ['cloud-color', 'cloud color: the choice'], at: [['hojd', 'const legend = field(', '', '[data-cloud-color]'], ['intensitet', "await choose('one');", '', '[data-cloud-color]'], ['klass', "await choose('own'); assert", '', '[data-cloud-color]']] },
      { name: 'p744-punktmoln', take: ['model-links', 'linked models: a point cloud'], at: [['moln', 'sw.click();']] },
      { name: 'p744-flode', take: ['pipe-run', 'ui: Fl'], at: [['flode', "choose('open');"], ['oppna', "choose('hidden');"]] },
      // The faults of the walk through the app (K25, K26, K27, K36, K46)
      { name: 'gang-gamla-fel', take: ['ai-change', 'the panel previews the candidate in 3D'], first: ['in change mode the agent fills'], at: [['andringar', "'the change can be approved'", "document.querySelectorAll('.dm-toast').forEach((x) => x.remove());", '[data-ai-findings-before]']] },
      { name: 'gang-passa-in', take: ['photo-fit', 'photo fit: points in one plane'], at: [['varningar', 'tool.state.pairs = pairsOf(TRUE, CORNERS)', "document.body.append(tool.panel); Object.assign(tool.panel.style, { position: 'fixed', inset: '0 auto auto 0', width: '360px', padding: '16px', background: 'var(--dm-bg)', zIndex: '9000' });"]] },
      { name: 'gang-foto-utan-hojd', take: ['photo-place', 'inspection photos: a drone'], at: [['utan', "field().value = '1.6'", '', '[data-inspection-photo="telefon.jpg"]'], ['skriven', '} finally { box.destroy()', '', '[data-inspection-photo="telefon.jpg"]']] },
      { name: 'gang-samma-namn', take: ['tree', 'dataset list: datasets of the same name'] },
      { name: 'gang-logg-assistent', async run() {
        const ds = await s.table(); await s.mode('hantera', ds); await D.shell.openAssistant(); D.shell.toggle('drawer'); await shot('oppna');
      } },
      // The small findings of the building model's round (G387–G389, G393–G396, G402, G406, G411), and what is close to them (G383, G386)
      { name: 'smafynd-rum', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({}); const walls = s.ids(text, 'IFCWALL'); await s.draw(await s.model(text, 'Kvarnen A-modell'), [walls[1]]); await storey();
        await until(() => q('[data-gap-mark]:not([hidden])'), 'the measures in plan'); await shot('ostvagg'); await s.draw({ id: D.shell.store.get().selectedId }, [walls[0]]); await storey(); await until(() => q('[data-gap-mark]:not([hidden])'), 'the measures in plan'); await shot('sydvagg');
        await s.draw({ id: D.shell.store.get().selectedId }, [walls[3]]); await storey(); await until(() => q('[data-gap-mark]:not([hidden])'), 'the measures in plan'); await shot('vastvagg');
      } },
      { name: 'smafynd-tas-bort', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({}); await s.draw(await s.model(text, 'Kvarnen A-modell'), [s.ids(text, 'IFCWALL')[0]]); await storey();
        press(await until(() => q('[data-model-own-tool="delete"]'), 'Ta bort')); await wait(800); if (q('dialog[open]')) { await shot('fraga'); press('dialog[open] .dm-dialog-actions dm-button[variant="danger"]'); } await until(() => q('.dm-right [data-ai-changes] li'), 'the step'); await wait(500); await shot('vaggen');
      } },
      { name: 'smafynd-trapplopp', async run() {
        const hus = hipped(); await s.draw(await s.model(hus.text, 'Stugan'), [hus.flight]); await storey(); await shot('markerat'); press(await until(() => q('[data-model-own-tool="delete"]'), 'Ta bort')); await until(() => q('dialog[open] [data-delete-whole]'), 'the question'); await shot('fraga');
        press('dialog[open] .dm-dialog-actions dm-button[variant="danger"]'); await until(() => q('.dm-right [data-ai-changes] li'), 'the step'); await wait(500); await shot('hela-trappan');
      } },
      { name: 'smafynd-tak-i-plan', async run() { await s.draw(await s.model(hipped().text, 'Stugan')); await storey(); q('[data-model-plan] .dm-model-plan-map')._dmStorey.fit(undefined, true); await wait(400); await shot('valmtak-med-kupa'); } },
      { name: 'smafynd-matt', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({ dimension: true }); const ds = await s.model(text, 'Kvarnen A-modell'); await s.draw(ds); await storey(); await shot('modellens-matt');
        await s.draw(ds, s.ids(text, 'IFCWALL').slice(0, 4)); await storey(); press('[data-model-tool="walldims"]'); const own = '[data-model-tools-build="walldims.'; await set(own + 'reach"]', 'side'); await shot('val', { show: own + 'reach"]' });
        press(await until(() => q(own + 'marked"]'), 'the marked walls')); await wait(600); await shot('hela-sidan');
      } },
      { name: 'smafynd-andra', async run() {
        const plain = D.require('tests/fixtures/drawing-house').ifcText({}); const wall = s.ids(plain, 'IFCWALL')[0]; const f = D.require('tests/fixtures/bsdd-service');
        const text = adding(plain, ["#97001=IFCPROPERTYSINGLEVALUE('IsExternal',$,IFCBOOLEAN(.T.),$);", "#97002=IFCPROPERTYSET('0Matt00000000000000001',$,'Pset_WallCommon',$,(#97001));", `#97003=IFCRELDEFINESBYPROPERTIES('0Matt00000000000000002',$,$,$,(#${wall}),#97002);`,
          "#97004=IFCQUANTITYAREA('GrossFootprintArea',$,$,3.5,$);", "#97005=IFCELEMENTQUANTITY('0Matt00000000000000003',$,'Qto_WallBaseQuantities',$,$,(#97004));", `#97006=IFCRELDEFINESBYPROPERTIES('0Matt00000000000000004',$,$,$,(#${wall}),#97005);`]); const ops = await D.ensure(['ai'], () => D.require('data/ifc-ops')); const real = ops.editInfoOf;
        ops.editInfoOf = async (_ds, id) => Object.assign(JSON.parse(JSON.stringify(f.INFO)), { parameters: { id: Number(id), kind: 'wall', name: 'V1', thickness: 0.35, height: 2.6, type: null } });
        try {
          await s.draw(await s.model(text, 'Kvarnen A-modell'), [wall]); press(await until(() => q('.dm-right [data-model-edit-element]'), 'Ändra')); await until(() => q('[data-element-edit-buttons]') && q('[data-element-edit-field="name"]'), 'the form'); await wait(1500);
          await shot('formularet'); await shot('knapparna', { show: '.dm-right [data-element-edit-field="name"]' });
        } finally { ops.editInfoOf = real; }
        const m = q('[data-model-similar]'); if (m) { await until(() => m.items.length > 4, 'the values', 10000); await shot('valj-lika', { show: '[data-model-similar]', before: async () => { if (!q('.dm-menu')) { press('[data-model-similar]'); await wait(300); } } }); } else throw new Error('no Välj lika');
      } },
      { name: 'smafynd-ny-vaning', async run() {
        await s.draw(await s.drawn()); await storey(); q('[data-model-tools-storey]').items().find((x) => x.id === 'new').onSelect(); const name = '[data-model-tools-storey-name]'; await until(() => q(name), 'the form'); await shot('forslag', { show: name });
        await set(name, 'Plan 1'); press('[data-model-tools-storey-add]'); await until(() => q(name).error, 'the error'); await shot('finns-redan', { show: name });
      } },
      { name: 'smafynd-varianter', take: ['step-variants', 'under the steps in'], at: [['steget', "const words = q('[data-ai-changes] li').textContent", '', '[data-variants]']] },
      // P-745: the views of the night
      { name: 'p745-moln-mot-modell', take: ['cloud-checks', 'cloud checks: the card'] },
      { name: 'p745-jamfor-ritningar', take: ['drawing-diff', 'drawing diff: the card'] },
      { name: 'p745-klassutgava', take: ['class-edition', 'class edition: the card'], at: [['last', "at('[data-class-edition-use]').click();"], ['andras', "at('[data-class-edition-write]').click();"]] },
      { name: 'p745-ditt-arbete', take: ['work-copies', 'work copies: the cards'] },
      { name: 'p745-eget-fonster', take: ['table-window', 'table window: the loosened'], at: [['lossad', "own.click();"]] },
      { name: 'p745-platser', take: ['places', 'places: the tree shows'] },
      { name: 'p745-sqlite-plats', async run() {
        class MemFile {
          constructor(name) { this.kind = 'file'; this.name = name; this.bytes = new Uint8Array(0); }
          async getFile() { return new File([this.bytes], this.name, { lastModified: 1000 }); }
          async createWritable() { let next = this.bytes; return { write: async (d) => { next = d.slice(); }, abort: async () => {}, close: async () => { this.bytes = next; } }; }
          async isSameEntry(other) { return other === this; }
          async queryPermission() { return 'granted'; }
          async requestPermission() { return 'granted'; }
        }
        const ds = await s.table(); const places = D.require('platform/storage/places'); await places.load(); const place = await places.addFileHandle(new MemFile('Inventeringar.sqlite')); await D.require('data/datasets').moveToPlace(ds.id, place.id);
        D.shell.store.set({ datasets: await D.require('data/datasets').list('all') }); await s.mode('hantera', ds); await shot('hantera');
      } },
      { name: 'p745-planblad', take: ['plan-sheet', 'plan sheet: Exportera chooses'] },
      { name: 'p745-dwg', take: ['dwg-convert', 'dwg convert: Inh'], at: [['kort', 'back.click();'], ['ritningen']] },
      { name: 'p745-alternativ', take: ['design-options', 'design alternatives in Bearbeta'], at: [['jamforelse', "const plan = await waitFor(() => { const m = q('[data-model-plan]"]] },
      { name: 'p745-prova-plats', take: ['site-trial', 'site trial: a model'], at: [['svar', "card.state.e = 'x';"]] },
      { name: 'p745-plan-ihop', take: ['plan-merge', 'plan merge: the nearest version'] },
      { name: 'p2723-klasser', take: ['class-suspects', 'the card lists what the core suspects'], show: '[data-card="suspects"]', at: [['kortet', "press('[data-suspects-run]')"], ['svaret', "const suspects = D.require('analysis/class-suspects'); const r"]] },
      { name: 'p2831-ritning', take: ['drawing-check', 'the card in Kontrollera lists'], show: '[data-card="drawing"]', at: [['kortet', "press('[data-drawing-run]')"], ['svaret', "openIn.open = (...a)"], ['platserna']] },
      { name: 'p2832-bladkrockar', take: ['sheet-clashes', 'the sheets of a house'], at: [['bladet', "made.dispose();", '', '[data-drawing-preview]'], ['listan', "made.dispose();", '', '[data-drawing-clashes-list]'], ['kortet', "assert.ok(!card.state.error", '', '[data-card="sheet-clashes"]']] },
      { name: 'p2833-utseende', take: ['drawing-look', 'the sheet is drawn'], at: [['avsnittet', "const all = root.querySelector('[data-drawing-look-all]');", '', '[data-drawing-section="look"]'], ['bladet', "form.dispose();", 'await new Promise((r) => setTimeout(r, 4000));', '[data-drawing-preview]'], ['linjer', "const reset = await run(", "const f2 = D.require('ui/viz/drawing-form').create(ds.id, { index: 0 }, {}); root.replaceChildren(f2.side, f2.preview); await new Promise((r) => setTimeout(r, 5000));", '[data-drawing-preview]']] },
      { name: 'p745-importkontroll', take: ['import-checks', 'import checks P-300: the card'] },
      // P-814: 3D and a storey beside each other; in the narrow window the one worked in shows alone.
      { name: 'p814-bredvid', async run() {
        const F = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); const ds = await s.model(F, 'Kvarnen A-modell'); await s.draw(ds, [s.ids(F, 'IFCWALL')[0]]);
        const tabs = () => q('[data-view-tabs]'); tabs().dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:both' } }));
        const plan = () => { const x = q('[data-model-plan] .dm-model-plan-map'); return x && x._dmStorey; }; await until(plan, 'the plan'); await wait(1000); await shot('vald-i-3d');
        await until(() => innerWidth >= 1100 && plan(), 'both again'); q('[data-model-plan]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 }));
        await s.menu('build', 'wall'); const tool = await until(() => plan().tool(), 'the tool on the plan'); const on = { target: q('[data-model-plan] .dm-model-plan-map') }; tool.click(...plan().pixelOf([1, 1.5]), on); tool.click(...plan().pixelOf([4, 1.5]), on); await wait(1000); await shot('vagg-i-planen');
      } },
      // A grid that the file has at sea level, 47 m under the house, with tags close to each other; and a roof of thin layers from afar.
      { name: 'rutnat-under-huset', async run() {
        const ds = await s.model(D.require('tests/fixtures/drawing-house').ifcText({ gridAt: -47 }), 'Kvarnen med rutnät'); await s.open(ds);
        const canvas = q('.dm-model-host:not(.dm-model-plan) canvas.dm-model-canvas'); await until(() => canvas.getAttribute('data-model-grids') === '8', 'the grid'); await shot('3d');
        const sw = q('[data-model-grid-switch]'); const part = sw.closest('dm-collapsible'); if (part) part.open = true; await shot('reglage', { show: '[data-model-grid-switch]' });
        const menu = q('[data-model-tools-storey]'); menu.items().find((x) => x.id === 'Plan 1').onSelect(); q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
        await until(() => { const x = q('[data-model-plan] .dm-model-plan-map'); return x && x._dmStorey && x._dmStorey.name === 'Plan 1'; }, 'the storey'); await wait(1000); await shot('plan');
        // Nearer, the ends of the axes outside the view: each tag stands where its line leaves it (P-869).
        const plan = q('[data-model-plan] .dm-model-plan-map')._dmStorey; plan.map.getView().setCenter([5, 4]); plan.map.getView().setResolution(plan.map.getView().getResolution() / 2.2); await wait(1000); await shot('plan-nara');
      } },
      // The grid on the drawings (P-870), axes 20 cm apart among them, and the ways to the drawings (P-868).
      { name: 'p870-rutnat', async run() {
        const base = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); const [, place] = /IFCBUILDINGSTOREY\('[^']*',\$,'Plan 1',\$,\$,(#\d+)/.exec(base); const at = (n, x, y) => `#${n}=IFCCARTESIANPOINT((${x.toFixed(1)},${y.toFixed(1)}));`;
        const axis = (n, tag, a, b) => [at(n + 2, ...a), at(n + 3, ...b), `#${n + 1}=IFCPOLYLINE((#${n + 2},#${n + 3}));`, `#${n}=IFCGRIDAXIS('${tag}',#${n + 1},.T.);`];
        const across = [['A', 0], ['B', 5], ['Bdu', 5.2], ['Bprsh1', 5.4], ['C', 7.5], ['Cdu', 7.7], ['D', 10]].map(([tag, x], i) => [9010 + 10 * i, tag, x]); const along = [['1', 0.2], ['2', 4], ['2b', 4.2], ['3', 7.8]].map(([tag, y], i) => [9210 + 10 * i, tag, y]);
        const lines = [...across.flatMap(([n, tag, x]) => axis(n, tag, [x, -2], [x, 10])), ...along.flatMap(([n, tag, y]) => axis(n, tag, [-2, y], [12, y])), `#9001=IFCGRID('0Scen87000000000000001',$,'Rutnät',$,$,${place},$,(${across.map(([n]) => '#' + n)}),(${along.map(([n]) => '#' + n)}),$,$);`, `#9002=IFCRELCONTAINEDINSPATIALSTRUCTURE('0Scen87000000000000002',$,$,$,(#9001),#${s.ids(base, 'IFCBUILDINGSTOREY')[0]});`];
        const ds = await s.model(adding(base, lines), 'Kvarnen A-modell'); D.shell.store.set({ selectedId: ds.id }); await s.mode('visualisera'); await until(() => q('[data-viz-drawings]'), 'Ritningar in the gallery'); await shot('start');
        await sheets(ds); q('[data-drawing-more]').open = true; await shot('installning', { show: '[data-drawing-grid]' }); await drawnSheet(); await shot('plan', { show: '[data-drawing-preview]' });
        const list = (await D.require('data/model-drawings').read(ds.id)).drawings; const pick = async (kind, label) => { const e = q('[data-drawing-pick]'); e.value = String(list.findIndex((d) => d.kind === kind)); e.dispatchEvent(new Event('change', { bubbles: true })); await drawnSheet(); await shot(label, { show: '[data-drawing-preview]' }); };
        await pick('section', 'sektion'); await pick('elevation', 'fasad');
        await s.open(ds); await D.shell.activate('rita'); await storey(); await until(() => q('.dm-view-tabs-wrap [data-model-drawings-head]'), 'Ritningar in the head'); await shot('vag-fran-2d');
        // P-887: the elevation of the house whose grid and cube stand 47 m under it, named and left out.
        const deep = await s.model(D.require('tests/fixtures/drawing-house').ifcText({ gridAt: -47 }), 'Kvarnen med riktkub'); await sheets(deep); const beside = q('[data-drawing-size="beside"]'); if (beside) { press(beside); await drawnSheet(); }
        const own = (await D.require('data/model-drawings').read(deep.id)).drawings.findIndex((d) => d.kind === 'elevation'); const choice = q('[data-drawing-pick]'); choice.value = String(own); choice.dispatchEvent(new Event('change', { bubbles: true })); await drawnSheet(); await shot('fasad-utan-riktkub', { show: '[data-drawing-preview]' });
      } },
      // P-862: a cube at sea level far below the house, which fills the view all the same; 2D starts on Plan 1, not on that storey.
      { name: 'startvaning', async run() {
        const ds = await s.model(D.require('tests/fixtures/drawing-house').ifcText({ gridAt: -47 }), 'Kvarnen med höjdvåning'); await s.open(ds); await shot('3d');
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
        await until(() => { const x = q('[data-model-plan] .dm-model-plan-map'); return x && x._dmStorey; }, 'the storey'); await wait(1000); await shot('plan');
      } },
      // The night of 2026-12-22: an import as part of a model, Ny struktur, steps refused, finishes and fittings, a spiral, an outline
      { name: 'p897-ny-datamangd', async run() {
        const host = await s.house(); await s.mode('inhamta'); await until(() => q('[data-new-form="newmodel"]'), 'Ny byggnadsmodell'); await shot('inhamta'); await shot('inhamta-sist', { show: '[data-new-form="newtable"]' });
        await s.mode('hantera', host); await until(() => q('[data-new-dataset]'), 'Ny datamängd'); await shot('hantera');
      } },
      { name: 'natt-inhamta-del', async run() {
        const host = await s.house(); await s.mode('inhamta'); const zone = await until(() => q('dm-dropzone'), 'the drop zone');
        zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [new File([D.require('tests/fixtures/drawing-house').ifcText({})], 'Kvarnen K-modell.ifc')] }, bubbles: true }));
        await until(() => q('[data-intake-part]'), 'Används som'); await set('[data-intake-part]', host.id); await shot('steg', { show: '[data-model-intake]' });
        // Neither the repairs nor IFC4: both are Python's.
        for (const key of ['repair', 'upgrade']) { const sw = q(`[data-intake="${key}"]`); if (sw && sw.checked) { sw.checked = false; sw.dispatchEvent(new Event('change', { bubbles: true })); await wait(200); } }
        const go = D.require('ui/i18n').t('common.import'); press(all('dm-button').find((b) => b.textContent.trim() === go)); await until(() => q('[data-intake-result], [data-intake-open]'), 'the result'); await shot('klart');
      } },
      { name: 'natt-ny-struktur', async run() {
        await s.draw(await s.house()); const side = await until(() => q('.dm-left [data-model-structure]'), 'the structure');
        if (!side.getBoundingClientRect().height) { let up = side; while (up && !up.querySelector('.dm-collapsible-head, summary')) up = up.parentElement; press(up.querySelector('.dm-collapsible-head, summary')); }
        const start = await until(() => q('[data-structure-start]'), 'Ny struktur'); await shot('meny', { before: async () => { if (!q('.dm-menu')) press(start); await wait(200); } });
        const menu = q('.dm-menu'); if (menu) press(start); const plan = start.items().find((x) => x.id === 'structure-new-kind-plan'); plan.onSelect(); await until(() => q('[data-op-form]'), 'the form'); await shot('formular', { show: '[data-op-form]' });
        press('[data-op-form] [data-op-go]'); await until(() => q('[data-op-error]') && q('[data-op-error]').textContent, 'what is missing'); await shot('namn-saknas', { show: '[data-op-form]' });
      } },
      { name: 'natt-stepkod', take: ['step-view', 'step view: Ändra attribut opens a box'], at: [['ruta', "box.field().value = '-1';"], ['fel-varde', "box.field().value = 'x';"]] },
      { name: 'natt-list-och-inredning', async run() {
        await s.draw(await s.drawn({ style: true })); const form = '.dm-right [data-model-tools-build], .dm-right [data-model-tools-panel]'; await storey();
        await s.menu('build', 'trim'); await shot('list', { show: form }); await clicks([[0.6, 0.6], [5, 0.6], [5, 3]]); await shot('list-ritad', { show: form });
        await s.menu('build', 'fitout'); await shot('kok', { show: form }); await clicks([[1, 0.6], [5, 0.6]]); await shot('kok-stallt', { show: form });
        await set('[data-model-tools-build="fitout.what"]', 'toilet'); await shot('badrum', { show: form });
      } },
      // P-1597: a toilet with its ports, a drain begun at one, and the choices of the tools.
      { name: 'mep-portar', async run() {
        await s.draw(await s.drawn()); const form = '.dm-right [data-model-tools-build], .dm-right [data-model-tools-panel]'; await storey();
        await s.menu('build', 'fitout'); await set('[data-model-tools-build="fitout.what"]', 'bathroom'); await shot('formular', { show: form }); await clicks([[9.65, 7.65], [6.1, 7.65]]); await wait(500);
        await s.menu('build', 'pipe'); await wait(300); await shot('portar'); const bar = q('[data-model-tools-build="pipe.kind"]'); if (!bar) throw new Error('no pipe tool');
        await clicks([[7.99, 7.32]]); await hover([7.99, 5]); await shot('avlopp', { show: form }); await clicks([[7.99, 5], [7.99, 5]]); await shot('ritat');
        await set('[data-model-tools-build="pipe.kind"]', 'wire'); await shot('kabel', { show: form });
      } },
      // P-1598: a branch drawn from a pipe, the cross opposite it, and the choices of Rördelar.
      { name: 'mep-delar', async run() {
        await s.draw(await s.drawn()); const form = '.dm-right [data-model-tools-build], .dm-right [data-model-tools-form], .dm-right [data-model-tools-panel]'; await storey();
        await s.menu('build', 'pipe'); await wait(300); await set('[data-model-tools-build="pipe.pipeSize"]', '0.11'); await clicks([[1, 5], [9, 5], [9, 5]]); await set('[data-model-tools-build="pipe.pipeSize"]', '0.05');
        await hover([4, 5]); await shot('avgrening'); await clicks([[4, 5]]); await hover([4, 7]); await shot('gren'); await clicks([[4, 7], [4, 7]]); await hover([4, 5]); await shot('kors'); await clicks([[4, 5], [4, 3], [4, 3]]); await shot('ritat', { show: form });
        await s.menu('build', 'fitting'); await set('[data-model-tools-form="fitting.kind"]', 'insert'); await shot('satt-in', { show: form });
      } },
      // P-1833: the menu of a right click on a wall and on empty ground, in 3D and in the plan.
      { name: 'hogerklick', async run() {
        await s.draw(await s.drawn());
        /** Right click on the drawing at a part of its width and height. */
        const right = async (sel, fx, fy) => { const el = await until(() => q(sel), sel); const r = el.getBoundingClientRect(); const x = r.left + r.width * fx; const y = r.top + r.height * fy; const on = document.elementFromPoint(x, y) || el; for (const type of ['pointerdown', 'pointerup']) on.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 7, isPrimary: true, pointerType: 'mouse', button: 2, buttons: type === 'pointerup' ? 0 : 2, clientX: x, clientY: y })); await wait(400); };
        /** The panels are put as the picture has them first: a menu closes when the window or what lies under it changes. */
        const open = (sel, fx, fy) => ({ before: async () => { const m = D.require('ui/menu').current(); if (m) m.close(false); if (innerWidth < 1100) q('.dm-shell').setAttribute('data-right', 'closed'); await wait(900); await right(sel, fx, fy); } });
        await shot('3d-element', open('.dm-model-canvas', 0.5, 0.5)); await shot('3d-tom', open('.dm-model-canvas', 0.04, 0.9));
        await storey(); await shot('plan-tom', open('.dm-model-plan-map', 0.05, 0.92));
        const plan = '.dm-model-plan-map'; const at = () => { const map = q(plan)._dmStorey.map; const size = map.getSize(); for (let i = 1; i < 60; i++) { const px = [size[0] * i / 60, size[1] / 2]; if (map.hasFeatureAtPixel(px)) return i / 60; } return 0.5; };
        await shot('plan-element', { before: async () => { await open(plan, at() + 0.005, 0.5).before(); } });
      } },
      { name: 'mep-rorfall', async run() {
        await s.draw(await s.drawn()); const form = '.dm-right [data-model-tools-build], .dm-right [data-model-tools-form], .dm-right [data-model-tools-panel]'; await storey();
        await s.menu('build', 'pipe'); await set('[data-model-tools-build="pipe.way"]', 'riser'); await set('[data-model-tools-build="pipe.type"]', 'SEWAGE'); await set('[data-model-tools-build="pipe.pipeSize"]', '0.11'); await clicks([[2, 5]]); await shot('stam', { show: form });
        await set('[data-model-tools-build="pipe.way"]', 'points'); await set('[data-model-tools-build="pipe.fall"]', '2'); await clicks([[9, 5]]); await hover([5, 5]); await shot('fall', { show: form });
        await s.menu('build', 'fitting'); await set('[data-model-tools-form="fitting.kind"]', 'fall'); await shot('fall-form', { show: form }); await set('[data-model-tools-form="fitting.kind"]', 'resize'); await shot('matt-form', { show: form });
      } },
      { name: 'ritkvar2-badrum', async run() {
        await s.draw(await s.drawn()); const form = '.dm-right [data-model-tools-build], .dm-right [data-model-tools-panel]'; await storey();
        await s.menu('build', 'fitout'); await set('[data-model-tools-build="fitout.what"]', 'bathroom');
        await clicks([[9.65, 7.65]]); await hover([6.1, 7.65]); await shot('cirkel'); await clicks([[6.1, 7.65]]); await shot('stallt'); await shot('formular', { show: form });
      } },
      { name: 'ritkvar2-kok', async run() {
        await s.draw(await s.drawn()); const form = '.dm-right [data-model-tools-build], .dm-right [data-model-tools-panel]'; await storey(); await s.menu('build', 'fitout');
        await set('[data-model-tools-build="fitout.form"]', 'corner'); await shot('formular', { show: form }); await clicks([[5.95, 7.65]]); await hover([0.35, 7.65]); await shot('horn'); await clicks([[0.35, 7.65]]); await shot('horn-stallt');
        press('[data-model-tools-undo]'); await wait(300); await set('[data-model-tools-build="fitout.form"]', 'island'); await clicks([[5.95, 7.65]]); await hover([0.35, 7.65]); await shot('ko');
      } },
      { name: 'ordning', async run() {
        // The tools' order (P-943): Bygg open, then a wall, a room, a slab and several marked, in 3D and in plan, and Fler alternativ open.
        const text = D.require('tests/fixtures/drawing-house').ifcText({}); const ds = await s.model(text, 'Kvarnen A-modell'); const [walls, rooms, slabs] = ['IFCWALL', 'IFCSPACE', 'IFCSLAB'].map((c) => s.ids(text, c));
        const menu = (sel) => async () => { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await wait(400); press(sel); await wait(300); };
        const shut = async () => { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await wait(400); };
        for (const [label, ids] of /** @type {Array<[string, number[]]>} */ ([['inget', []], ['vagg', walls.slice(-1)], ['rum', rooms.slice(0, 1)], ['bjalklag', slabs.slice(0, 1)], ['flera', walls.slice(0, 3)]])) {
          if (!ids.length && label !== 'inget') { state.errors.push('none to mark: ' + label); continue; }
          await s.draw(ds, ids.length ? ids : undefined);
          for (const where of ['3d', '2d']) {
            if (where === '2d') await storey();
            if (ids.length) await until(() => q('[data-model-tools-own]'), 'the tools of ' + label + ' in ' + where, 20000);
            await shot(`${label}-${where}`, { before: shut });
            if (label === 'inget') await shot('bygg-' + where, { before: menu('[data-model-tools-group="build"]') });
            else if (where === '2d') await shot(label + '-fler', { before: menu('[data-view-bar-more]') });
            await shut();
          }
        }
        await s.draw(ds, slabs.slice(0, 1)); await storey();
        // A change of theme draws the plan anew, which ends Redigera form: gone into for each picture.
        await shot('form-2d', { before: async () => { if (q('[data-model-way-out]')) return; press(await until(() => q('[data-model-way="shape"]'), 'Redigera form')); await until(() => q('[data-model-way-out]'), 'Klar', 20000); await wait(300); } });
      } },
      // bSDD in Ändra (P-926, P-927, P-928): the class search and the properties form of one wall, the dictionaries, and the marked.
      { name: 'bsdd', async run() {
        const f = D.require('tests/fixtures/bsdd-service'); const text = D.require('tests/fixtures/drawing-house').ifcText({}); const walls = s.ids(text, 'IFCWALL'); const ds = await s.model(text, 'Kvarnen A-modell');
        const ops = await D.ensure(['ai'], () => D.require('data/ifc-ops')); const real = ops.editInfoOf; const api = D.require('api/bsdd'); api.setBase(f.BASE);
        ops.editInfoOf = async (_ds, id) => Object.assign(JSON.parse(JSON.stringify(f.INFO)), { parameters: { id: Number(id), kind: 'wall', name: 'Innervägg', thickness: 0.2, height: 2.7, type: null } });
        await D.require('data/bsdd-class').choose(ds.id, [{ uri: f.HUS, name: 'Hus' }, { uri: f.NOR, name: 'Nor' }]);
        const cls = '.dm-right [data-bsdd-class]'; const props = '.dm-right [data-bsdd-props]'; const tick = (sel) => { const el = q(sel); el.checked = true; el.dispatchEvent(new Event('change', { bubbles: true })); };
        try {
          await s.draw(ds, [walls[0]]); press(await until(() => q('.dm-right [data-model-edit-element]'), 'Ändra')); await set('[data-element-edit-class-lib]', 'bsdd'); await until(() => q(cls), 'the class part'); await shot('fore', { show: cls });
          await set('[data-bsdd-dictionary]', f.HUS); press('[data-bsdd-search]'); await until(() => q('[data-bsdd-hit]'), 'the classes'); await shot('klasser', { show: cls });
          press(`[data-bsdd-hit="${f.WALL}"]`); await until(() => q('[data-bsdd-pick]'), 'the class'); press('[data-bsdd-relate]'); await until(() => q('[data-bsdd-corresponding]'), 'the corresponding class'); await shot('klassen', { show: '.dm-right [data-bsdd-pick]' });
          press(cls + ' [data-bsdd-dictionaries]'); await until(() => q('[data-bsdd-row]'), 'the dictionaries'); await shot('ordbocker'); press(all('dialog .dm-dialog-actions dm-button')[0]); await wait(400);
          press('[data-bsdd-props-of]'); await until(() => q('[data-bsdd-prop-row="FireRating"]'), 'the properties'); tick('[data-bsdd-prop-row="FireRating"] [data-bsdd-prop]'); tick('[data-bsdd-prop-row="StudDistance"] [data-bsdd-prop]'); await wait(300);
          await shot('egenskaper', { show: props }); await shot('egenskaper-kvar', { show: '.dm-right [data-bsdd-left]' });
          await s.draw(ds, [walls[0], walls[1]]); press(await until(() => q('[data-model-batch-open]'), 'Ändra de markerade', 20000)); const part = await until(() => q('[data-model-batch-bsdd]'), 'the part of the marked'); part.open = true; await wait(500);
          await set('[data-model-batch-bsdd] [data-bsdd-dictionary]', f.HUS); press('[data-model-batch-bsdd] [data-bsdd-search]'); await until(() => q('[data-model-batch-bsdd] [data-bsdd-hit]'), 'the classes'); await shot('de-markerade', { show: '.dm-right [data-model-batch-bsdd]' });
          f.state.status = 429; api.setBase(f.BASE); await set('[data-model-batch-bsdd] [data-bsdd-query]', 'x'); press('[data-model-batch-bsdd] [data-bsdd-search]'); await until(() => q('[data-model-batch-bsdd] [data-bsdd-error]'), 'too many questions'); await shot('for-ofta', { show: '.dm-right [data-model-batch-bsdd]' });
        } finally { f.state.status = 200; api.setBase(null); ops.editInfoOf = real; }
      } },
      { name: 'rumdelas-dela', async run() {
        await s.draw(await s.drawn()); await storey(); await s.menu('build', 'wall'); await clicks([[0.35, 4], [6, 4]]); press('[data-model-tools-finish]'); await until(() => q('[data-room-offer="split"]'), 'Dela rummet'); await shot('fraga', { show: '.dm-right [data-ai-changes]' });
        press('[data-room-offer-take]'); await wait(600); await shot('steget', { show: '.dm-right [data-ai-changes]' });
      } },
      { name: 'rumdelas-sla-ihop', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({}); const inner = s.ids(text, 'IFCWALL').slice(-1)[0]; await s.draw(await s.model(text, 'Kvarnen A-modell'), [inner]); await storey();
        press(await until(() => q('[data-model-own-tool="delete"]'), 'Ta bort')); await until(() => q('[data-room-offer="join"]'), 'Slå ihop rummen'); await shot('fraga', { show: '.dm-right [data-ai-changes]' });
        press('[data-room-offer-take]'); await wait(600); await shot('steget', { show: '.dm-right [data-ai-changes]' });
      } },
      { name: 'mattvy-vagg', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({}); const inner = s.ids(text, 'IFCWALL').slice(-1)[0]; await s.open(await s.model(text, 'Kvarnen A-modell'), [inner]);
        await until(() => q('[data-gap-mark]:not([hidden])'), 'the measures in 3D'); await shot('3d');
        await storey(); await until(() => q('[data-gap-mark]:not([hidden])'), 'the measures in plan'); await shot('plan'); press('[data-gap-mark]:not([hidden])'); await shot('skriv', { before: async () => { if (!q('[data-gap-form]')) press('[data-gap-mark]:not([hidden])'); } });
      } },
      { name: 'mattvy-fonster', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({}); await s.open(await s.model(text, 'Kvarnen A-modell'), [s.ids(text, 'IFCWINDOW')[0]]);
        await until(() => q('[data-gap-mark]:not([hidden])'), 'the measures in 3D'); await shot('3d'); await storey(); await until(() => q('[data-gap-mark]:not([hidden])'), 'the measures in plan'); await shot('plan');
        press('[data-gap-mark="start"]'); const field = await until(() => q('[data-gap-field]'), 'the field'); field.value = '4'; field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); await wait(600); await shot('flyttat', { show: '.dm-right [data-ai-changes]' });
      } },
      { name: 'ritkvar2-kopiera', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({}); await s.draw(await s.model(text, 'Kvarnen A-modell'), [s.ids(text, 'IFCLIGHTFIXTURE')[0]]); await storey();
        await s.menu('modify', 'copy'); const tick = await until(() => q('[data-model-tools-copy-storey]'), 'Till våningar'); tick.checked = true; tick.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); await shot('vaningar', { show: '[data-model-tools-copy-storeys]' });
        await s.menu('build', 'beam'); await set('[data-model-tools-beam="rise"]', '0.8'); await clicks([[1, 2], [5, 2]]); await shot('lutande-balk', { show: '[data-model-tools-beam="rise"]' });
      } },
      { name: 'ritkvar2-fonster', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({}); await s.draw(await s.model(text, 'Kvarnen A-modell'), [s.ids(text, 'IFCDOOR')[0]]); await storey();
        await s.menu('modify', 'turn'); const swap = await until(() => q('[data-model-tools-form="turn.swap"]'), 'Gör om till fönster'); await shot('formular', { show: '[data-model-tools-form="turn.swap"]' });
        press(swap); await wait(500); await shot('steget', { show: '[data-model-tools-form="turn.swap"]' });
      } },
      { name: 'ritkvar2-blad', async run() {
        const ds = await s.model(D.require('tests/fixtures/drawing-house').ifcText({ gable: true }), 'Kvarnen A-modell'); const list = (await D.require('data/model-drawings').read(ds.id)).drawings;
        const mod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); const paper = document.createElement('div');
        Object.assign(paper.style, { position: 'fixed', inset: '0', zIndex: '999', background: 'white' }); const img = document.createElement('img'); Object.assign(img.style, { width: '100%', height: '100%', objectFit: 'contain' }); paper.append(img); document.body.append(paper);
        for (const [label, want] of [['fasad-gavel', (d) => d.kind === 'elevation' && d.side === '+x'], ['fasad-langsida', (d) => d.kind === 'elevation' && d.side === '-y'], ['sektion-tvars', (d) => d.kind === 'section' && d.axis === 'x'], ['sektion-langs', (d) => d.kind === 'section' && d.axis === 'y']]) {
          const index = list.findIndex(/** @type {any} */ (want)); if (index < 0) { state.errors.push('no drawing ' + label); continue; }
          const drawn = mod.create(ds.id, { index }, {}); const url = URL.createObjectURL(await drawn.blob('svg')); img.src = url; await img.decode(); await shot(label); drawn.dispose(); URL.revokeObjectURL(url);
        }
        paper.remove();
      } },
      { name: 'p948-snett-hus', async run() {
        const ds = await s.model(D.require('tests/fixtures/drawing-house').ifcText({ gable: true, turn: 20 }), 'Kvarnen på sned'); const store = D.require('data/model-drawings'); const plan = { kind: 'plan', storey: 'Plan 1' };
        await store.write(ds.id, { drawings: [plan, { kind: 'section', id: 'A', axis: 'x', turn: 'building' }, { kind: 'section', id: 'B', axis: 'y', line: [[-1, 1], [8, 9]], flip: true }, { kind: 'elevation', side: '-y', turn: 'building' }, { kind: 'elevation', side: '-y' }] });
        await onPaper(ds, [['plan', 0], ['sektion-a', 1], ['sektion-snett', 2], ['fasad-langs-huset', 3], ['fasad-langs-axeln', 4]]);
        D.shell.store.set({ selectedId: ds.id }); await sheets(ds); await shot('formular'); const pick = q('[data-drawing-pick]'); pick.value = '2'; pick.dispatchEvent(new Event('change', { bubbles: true })); await wait(3000); await shot('formular-sektion', { show: '[data-drawing-axis]' });
      } },
      // P-2967: the sheets of a small house and of a larger storey, with two sections near each other.
      // The climate tool on a phone and wide, and Placera på kartan in the inspector (P-2990, P-2991).
      { name: 'p2990-klimat', widths: [1400, 390], async run() {
        const ds = await s.house(); await D.require('data/country').set('SE'); await D.ensure(['analysera']); D.shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'climate' } }); await D.shell.activate('analysera');
        await until(() => q('[data-climate-result="summary"]'), 'the summary', 60000); await wait(800); await shot('per-kategori'); await set('[data-climate-view]', 'materials'); await until(() => q('[data-climate-result="materials"]'), 'the materials', 30000); await shot('material'); await shot('inspektoren', { show: '[data-climate-about]' });
      } },
      { name: 'p2991-placera', widths: [1400, 390], async run() {
        const ds = await s.house(); await D.require('data/country').set('SE'); await D.ensure(['bearbeta']); const { h } = D.require('ui/base');
        const panel = D.require('ui/bearbeta/place-map').create({ datasetId: ds.id, text: async () => D.require('tests/house-fixture').house().text, bounds: () => ({ min: [0, 0, 0], max: [12, 8, 6] }), add: () => ({ ok: true }), onDone: () => {} });
        document.body.appendChild(h('div', { style: 'position: fixed; inset: 0 auto 0 0; width: 320px; overflow: auto; z-index: 50; background: var(--dm-surface); padding: var(--dm-s-3);' }, panel.el));
        await until(() => panel.el.querySelector('[data-place-map-view] .ol-viewport'), 'the map'); await wait(500); await shot('panelen');
      } },
      { name: 'p2967-litet-hus', async run() {
        const ds = await s.model(D.require('tests/fixtures/drawing-house').ifcText({ gable: true }), 'Kvarnen A-modell'); const plan = { kind: 'plan', storey: 'Plan 1', measures: 'both' };
        await D.require('data/model-drawings').write(ds.id, { drawings: [{ ...plan, name: 'A-40-1-101 Plan 1' }, { ...plan, scale: 50, measures: 'walls' }, { kind: 'section', id: 'A', axis: 'x', at: 4 }, { kind: 'section', id: 'B', axis: 'x', at: 4.5, flip: true }, { kind: 'section', id: 'C', axis: 'y', at: 3 }, { kind: 'section', id: 'D', axis: 'y', at: 3.5 }, { kind: 'elevation', side: '-y' }] });
        await onPaper(ds, [['plan', 0], ['plan-50', 1], ['sektion-a', 2], ['sektion-c', 4], ['fasad', 6]]);
      } },
      { name: 'p2967-storre-hus', async run() {
        const ds = await s.model(D.require('tests/fixtures/flats-storey').text(), 'Lägenheterna'); const plan = { kind: 'plan', storey: 'Plan 1' };
        await D.require('data/model-drawings').write(ds.id, { drawings: [{ ...plan, measures: 'both', paper: 'A1' }, { ...plan, measures: 'walls' }, { ...plan, measures: 'rooms', crop: [0, 0, 12.2, 14] }, { kind: 'section', id: 'A', axis: 'x', at: 8 }, { kind: 'section', id: 'B', axis: 'x', at: 8.6 }, { kind: 'section', id: 'C', axis: 'y', at: 5 }, { kind: 'elevation', side: '-y' }] });
        await onPaper(ds, [['plan-a1', 0], ['plan-a3', 1], ['del', 2], ['sektion', 3], ['fasad', 6]]);
        const house = await s.model(new TextDecoder('latin1').decode(await D.assets.load('presets/exempeldata/ac20-fzk-haus.ifc')), 'FZK-Haus'); const own = await D.require('data/model-drawings').read(house.id); const at = (kind) => own.drawings.findIndex((d) => d.kind === kind);
        await onPaper(house, [['fzk-plan', at('plan')], ['fzk-sektion', at('section')], ['fzk-fasad', at('elevation')]]);
      } },
      { name: 'p950-etiketter', async run() {
        const ds = await s.model(D.require('tests/fixtures/drawing-house').ifcText({ gable: true }), 'Kvarnen A-modell'); const tags = [{ cls: 'IFCWALL', paths: ['Name', 'material.Name'] }, { cls: 'IFCWINDOW', paths: ['Tag', 'OverallWidth'] }, { cls: 'IFCDOOR', paths: ['Tag'] }, { cls: 'IFCROOF', paths: ['Name'] }, { cls: 'IFCSPACE', paths: ['Name'] }];
        await D.require('data/model-drawings').write(ds.id, { drawings: [{ kind: 'plan', storey: 'Plan 1', tags }, { kind: 'section', id: 'A', axis: 'y', at: 3.1, tags }, { kind: 'elevation', side: '-y', tags }] });
        await onPaper(ds, [['plan', 0], ['sektion', 1], ['fasad', 2]]); await sheets(ds); const part = await until(() => q('[data-drawing-section="tags"]'), 'Etiketter'); part.open = true; await until(() => q('[data-drawing-tags-class]'), 'the classes'); await shot('formular', { show: '[data-drawing-section="tags"]' });
      } },
      { name: 'p1088-nyckelnoter', async run() {
        const ds = await s.model(typed(), 'Kvarnen A-modell');
        await D.require('data/model-drawings').write(ds.id, { drawings: [{ kind: 'elevation', side: '-y', keynotes: 'type' }, { kind: 'elevation', side: '-y', keynotes: 'material' }] }); await onPaper(ds, [['fasad-typer', 0], ['fasad-material', 1]]);
      } },
      { name: 'p1092-modellbeskrivning', async run() {
        const old = await s.model(D.require('tests/fixtures/drawing-house').ifcText({ gable: true }), 'Kvarnen A-modell, bygglov'); const ds = await s.model(D.require('tests/fixtures/drawing-house').ifcText({ gable: true }).replace("'Balk'", "'Takbalk'"), 'Kvarnen A-modell');
        await s.mode('kontrollera', ds, 'model-description'); await until(() => q('[data-description-against]'), 'the versions'); await shot('kort', { show: '[data-card="model-description"]' });
        await onPage('builtin-modellbeskrivning', ds, { against: { datasetId: old.id, label: 'Kvarnen A-modell, bygglov' } }, ['modellen', 'indelning', 'ritningar', 'vyer', 'revideringar']);
      } },
      { name: 'p1095-kravdokument', async run() {
        const v = (x) => `<ids:simpleValue>${x}</ids:simpleValue>`; const spec = (name, cls, set, prop) => `<ids:specification name="${name}" ifcVersion="IFC4"><ids:applicability minOccurs="1"><ids:entity><ids:name>${v(cls)}</ids:name></ids:entity></ids:applicability><ids:requirements><ids:property cardinality="required"><ids:propertySet>${v(set)}</ids:propertySet><ids:baseName>${v(prop)}</ids:baseName></ids:property></ids:requirements></ids:specification>`;
        await s.file('brand.ids', `<?xml version="1.0"?><ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS"><ids:info><ids:title>Brandkrav</ids:title><ids:version>2</ids:version><ids:date>2026-12-01</ids:date><ids:purpose>Brandskydd</ids:purpose><ids:milestone>Bygghandling</ids:milestone></ids:info><ids:specifications>${spec('Väggar', 'IFCWALL', 'Pset_WallCommon', 'FireRating')}${spec('Dörrar', 'IFCDOOR', 'Pset_DoorCommon', 'FireRating')}</ids:specifications></ids:ids>`, 'Brandkrav');
        const plan = D.require('data/delivery-plan'); const rows = [['A-modell', 'Väggar, dörrar och fönster', 'Bygghandling', '2027-03-01', 'IFC4', 'Eva Exempel, Arkitekt AB', 'Beställare', 'brand.ids', ''], ['Ritningar', 'Planer, sektioner och fasader', 'Bygghandling', '2027-03-15', 'PDF/A', 'Arkitekt', 'Beställare', '', 'Granskas av beställaren'], ['K-modell', 'Stommen', 'Bygghandling', null, 'IFC4', 'Konstruktör', 'Beställare', '', '']];
        const ds = await D.require('data/datasets').create({ name: 'Leveransplan Kvarnen', columns: plan.tableOf([]).columns, rows }); await s.listed(ds.id);
        await s.mode('kontrollera', ds); await until(() => q('[data-requirements-gap]'), 'the gaps'); await shot('kort', { show: '[data-card="requirements-doc"]' });
        press(q('[data-requirements-make]')); await until(() => q('[data-review-document]'), 'the review'); await shot('granskning'); press(q('dialog[open] .dm-dialog-actions dm-button')); await until(() => !q('dialog[open]'), 'the review closed'); await onPage('builtin-kravdokument', ds, {}, ['leveranser', 'krav']);
      } },
      { name: 'leveranser', async run() { await s.app();
        const plan = D.require('data/delivery-plan'); const rows = [['A-modell', 'Väggar, dörrar och fönster', 'Bygghandling', '2027-03-01', 'IFC4', 'Arkitekt', 'Beställare', '', ''], ['Ritningar', 'Planer, sektioner och fasader', 'Bygghandling', '2027-03-15', 'PDF/A', 'Arkitekt', 'Beställare', '', ''], ['K-modell', 'Stommen', 'Bygghandling', '2027-03-20', 'IFC4', 'Konstruktör', 'Beställare', '', ''], ['Driftinstruktioner', 'Ventilation och värme', 'Relationshandling', null, 'PDF/A', 'Installatör', 'Beställare', '', '']];
        const ds = await D.require('data/datasets').create({ name: 'Leveransplan Kvarnen', columns: plan.tableOf([]).columns, rows }); await s.listed(ds.id); await s.mode('kontrollera', ds); await until(() => q('[data-delivery="4"]'), 'the deliveries'); await shot('fore', { show: '[data-card="deliveries"]' });
        for (const [n, mark] of [[1, 'mottagen'], [1, 'godkand'], [2, 'mottagen'], [3, 'saknas']]) { press(q(`[data-delivery="${n}"] [data-delivery-mark="${mark}"]`)); await until(() => q(`[data-delivery="${n}"][data-delivery-state="${mark}"]`), mark); await wait(300); }
        await shot('efter', { show: '[data-card="deliveries"]' });
      } },
      { name: 'p2443-materialpass', async run() {
        const ds = await s.model(D.require('tests/fixtures/logbook').passportText(), 'Kvarnen A-modell'); D.shell.store.set({ selectedId: ds.id, pendingDocument: { templateId: 'builtin-materialpass', datasetId: ds.id, at: Date.now() } }); await s.mode('exportera');
        await until(() => q('.dm-doc-preview table'), 'the preview'); await shot('exportera'); await shot('format', { show: '.dm-doc-actions' });
        await onPage('builtin-materialpass', ds, {}, ['byggnaden', 'tyngsta', 'okant', 'saknas', 'produkter', 'material', 'farliga', 'klassning', 'status', 'byggdelar', 'sa-gjort']);
        // The PDF as it is printed, on upright pages.
        const { blob } = await D.require('docgen/generate').generate(await D.require('docgen/documents').get('builtin-materialpass'), ds.id, 'pdf'); const reader = await D.ensure(['pdf'], () => D.require('engines/pdf')); const pdf = await reader.open(new Uint8Array(await blob.arrayBuffer()));
        for (let i = 1; i <= Math.min(4, pdf.numPages || 1); i++) { const page = document.createElement('canvas'); Object.assign(page.style, { position: 'fixed', top: '0', left: '0', zIndex: '999' }); document.body.append(page); await reader.render(pdf, i, page, { width: Math.min(innerWidth, 740) }); await shot('pdf-' + i); page.remove(); }
      } },
      // P-2485: a window that goes and a temporary wall, on the plan as it is, before and after, and on the facade after.
      { name: 'p2485-det-som-blir', async run() {
        const F = D.require('tests/fixtures/drawing-house').ifcText({}); const say = (at, id, set, value) => [`#${at}=IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('${value}')),$);`, `#${at + 1}=IFCPROPERTYSET('0Skede${String(at + 1).padStart(16, '0')}',$,'${set}',$,(#${at}));`, `#${at + 2}=IFCRELDEFINESBYPROPERTIES('0Skede${String(at + 2).padStart(16, '0')}',$,$,$,(#${id}),#${at + 1});`];
        const ds = await s.model(adding(F, [...say(90001, s.ids(F, 'IFCWINDOW')[0], 'Pset_WindowCommon', 'DEMOLISH'), ...say(90011, s.ids(F, 'IFCWALL')[4], 'Pset_WallCommon', 'TEMPORARY')]), 'Kvarnen A-modell'); const plan = (phase) => ({ kind: 'plan', storey: 'Plan 1', cut: 1.2, phase });
        await D.require('data/model-drawings').write(ds.id, { drawings: [plan(''), plan('demolition'), plan('new'), { kind: 'elevation', side: '-y', phase: 'new' }, { kind: 'elevation', side: '-y', phase: 'demolition' }] }); await onPaper(ds, [['allt', 0], ['rivning', 1], ['det-som-blir', 2], ['fasad-blir', 3], ['fasad-rivning', 4]]);
      } },
      // A document per group: the template met with its first group, and the charts' button with the same name (E5).
      { name: 'e5-grupp', widths: [768, 390], async run() {
        const ds = await s.table(); D.shell.store.set({ selectedId: ds.id, pendingDocument: { templateId: 'builtin-grupp', datasetId: ds.id, at: Date.now() } }); await s.mode('exportera'); await until(() => q('.dm-doc-preview [data-doc-example]'), 'the example'); await wait(400); await shot('mallen');
      } },
      // P-2421: ways over a building's life that are tried one by one.
      { name: 'p2421-dokument-per-rum', async run() {
        const ds = await s.drawn(); const schedule = await D.ensure(['model'], () => D.require('analysis/schedule')); const list = await (await D.ensure(['draw'], () => D.require('analysis/quantity-list'))).create(ds.id, schedule.template('rooms'), 'Rumsförteckning Kvarnen', schedule.TOOL); await s.listed(list.id);
        D.shell.store.set({ selectedId: list.id, pendingDocument: { templateId: 'builtin-grupp', datasetId: list.id, at: Date.now() } }); await s.mode('exportera'); await until(() => q('.dm-doc-preview table, .dm-doc-preview h1'), 'the preview'); await shot('mallen');
        s.button(new RegExp('^' + D.t('doc.batch')), '.dm-center'); await until(() => q('dialog[open] dm-select'), 'the dialog'); await wait(400); await shot('per-rum');
      } },
      { name: 'p2421-pdf-matt', async run() {
        const JsPdf = await D.require('viz/export').ensurePdfLibs(); const doc = new JsPdf({ orientation: 'landscape', unit: 'mm', format: 'a4' }); doc.setLineWidth(0.7); doc.rect(60, 50, 100, 80); doc.line(120, 50, 120, 130); doc.setFontSize(12); doc.text('PLAN 1', 60, 40); doc.text('SKALA 1:100', 60, 145);
        const ds = await s.drawn(); const docs = await D.require('io/import').runFiles([new File([doc.output('arraybuffer')], 'plan-1.pdf', { type: 'application/pdf' })], { format: 'documents' }, 'Planritning PDF'); await s.listed(docs.id); await s.draw(ds); await storey();
        const line = await until(() => q('[data-model-plan-underlays]') && q('[data-model-plan-underlays]')._dmUnderlays && q('[data-model-plan-underlays]'), 'Underlag'); const ctl = line._dmUnderlays; await ctl.ready; if (!ctl.state.open) press(line.querySelector('[data-plan-underlays-toggle]'));
        const add = await until(() => line.querySelector('[data-plan-underlays-add]'), 'Lägg till underlag'); const it = await until(() => add.options.find((x) => x.value === docs.id + '|pdf'), 'the PDF offered'); add.value = it.value; add.dispatchEvent(new Event('change')); const view = () => q('[data-model-plan] .dm-model-plan-map')._dmStorey;
        await until(() => view().drawingsShown().length === 1 && !ctl.state.loading.size, 'the page under the storey'); await wait(1500); await shot('underlag', { show: '[data-model-plan-underlays]' });
        // The page's own wall, 100 mm on the paper, is 10 m at 1:100.
        const tr = D.require('data/underlays').transformOf(ctl.state.items[0]); const at = (x, y) => tr.to([x * 72 / 25.4, (210 - y) * 72 / 25.4]).slice(0, 2); press('[data-model-tool="measure"]'); await wait(500); await clicks([at(60, 50), at(160, 50)]); await wait(500); await shot('matt');
      } },
      { name: 'p2421-rakna-block', async run() {
        const block = (name) => [0, 'BLOCK', 8, '0', 2, name, 70, 0, 10, 0, 20, 0, 0, 'LINE', 8, '0', 10, 0, 20, 0, 11, 1, 21, 1, 0, 'ENDBLK', 8, '0']; const put = (name, x) => [0, 'INSERT', 8, 'El', 2, name, 10, x, 20, 0]; const names = ['Uttag', 'Armatur', 'Uttag', 'Strömställare', 'Uttag', 'Armatur'];
        const ds = await s.file('el.dxf', [0, 'SECTION', 2, 'BLOCKS', ...['Uttag', 'Armatur', 'Strömställare'].flatMap(block), 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', ...names.flatMap((n, i) => put(n, i * 2)), 0, 'ENDSEC', 0, 'EOF'].join('\n') + '\n', 'Elritning'); await s.mode('bearbeta', ds); await shot('ritningen');
        const out = await (await D.ensure(['bearbeta'], () => D.require('data/derive'))).aggregate(ds.id, { groupBy: ['text'], aggregations: [{ fn: 'count', as: 'antal' }], name: 'Antal per block' }); await s.listed(out.id); await s.mode('bearbeta', out); await shot('antal');
      } },
      { name: 'p2421-ovk', async run() {
        const ds = await s.house(); await D.require('data/ventilation-control').keep(ds.id, { building: 'other', system: 'FTX', last: '2023-03-01', due: '' }).catch((err) => state.errors.push(say(err))); await s.mode('kontrollera', ds, 'ventilation'); await wait(500); await shot('kortet', { show: '[data-card="ventilation"]' });
        const n = q('.dm-tb-notices'); if (n && !n.hidden) { n.click(); await wait(400); } await shot('toppraden');
        await s.mode('hantera'); if (n.getAttribute('aria-expanded') !== 'true') n.click(); await until(() => !q('.dm-tb-logdue').hidden, 'the day in the top bar'); q('.dm-tb-logdue').click(); await until(() => q('[data-card="ventilation"] [data-ovk-next]'), 'the card opened from the top bar'); await wait(800); if (q('.dm-shell').getAttribute('data-right') === 'closed') state.errors.push('the inspector stays folded away'); await shot('efter-klicket', { show: '[data-card="ventilation"]' });
      } },
      { name: 'ovk2-system', async run() {
        const g = (n) => '0Ovk' + String(n).padStart(18, '0'); const ds = await s.model(adding(D.require('tests/fixtures/ifc').ifcText({ walls: 2 }), [`#90001=IFCDISTRIBUTIONSYSTEM('${g(1)}',$,'LB01 Lägenheter',$,$,$,.VENTILATION.);`, `#90002=IFCDISTRIBUTIONSYSTEM('${g(2)}',$,'LB02 Butik',$,$,$,.VENTILATION.);`, `#90003=IFCDISTRIBUTIONSYSTEM('${g(3)}',$,'FF01 Garage',$,$,$,.EXHAUST.);`,
          `#90005=IFCAIRTOAIRHEATRECOVERY('${g(5)}',$,'VVX',$,$,$,$,$,.ROTARYWHEEL.);`, `#90006=IFCRELASSIGNSTOGROUP('${g(6)}',$,$,$,(#90005),$,#90001);`]), 'Kvarnen');
        await D.require('data/ventilation-control').keep(ds.id, { building: 'other', system: 'FTX', last: '2024-12-31', due: '', systems: { [g(2)]: { system: 'FTX', last: '2023-03-01' }, [g(3)]: { system: 'F', last: '2022-11-15', later: '2029-06-30' } } }); await s.mode('kontrollera', ds, 'ventilation'); await until(() => q('[data-ovk-system]'), 'the systems'); await wait(500); await shot('systemen', { show: '[data-card="ventilation"]' });
        for (const x of Array.from(document.querySelectorAll('[data-card="ventilation"] details'))) /** @type {any} */ (x).open = !x.hasAttribute('data-ovk-system') || x.getAttribute('data-ovk-system') === g(3); await wait(400); await shot('exempel', { show: '[data-ovk-examples]' }); await shot('senare-dag', { show: `[data-ovk-system="${g(3)}"]` });
      } },
      { name: 'ovk2-kontrollplan', async run() {
        const g = (n) => '0Ovk' + String(n).padStart(18, '0'); const ds = await s.model(adding(D.require('tests/fixtures/ifc').ifcText({ walls: 2 }), [`#90001=IFCDISTRIBUTIONSYSTEM('${g(1)}',$,'LB01',$,$,$,.VENTILATION.);`]), 'Kvarnen');
        await s.mode('kontrollera', ds, 'control-plan'); await until(() => q('[data-control-ovk]'), 'the suggestion'); await wait(500); await shot('forslaget', { show: '[data-control-ovk]' }); q('[data-control-ovk-add] button').click(); await until(() => q('dialog[open]'), 'the point'); await wait(400); await shot('punkten');
      } },
      { name: 'ovk2-besiktning', async run() {
        const g = (n) => '0Ovk' + String(n).padStart(18, '0'); const ds = await s.model(adding(D.require('tests/fixtures/ifc').ifcText({ walls: 2 }), [`#90001=IFCDISTRIBUTIONSYSTEM('${g(1)}',$,'LB01',$,$,$,.VENTILATION.);`, `#90010=IFCWORKSCHEDULE('${g(10)}',$,'Loggbok',$,$,'LOGBOOK','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.ACTUAL.);`,
          `#90011=IFCTASK('${g(11)}',$,'OVK, återkommande: LB01',$,'INSPECTION',$,$,'COMPLETED',$,.F.,$,#90012,.USERDEFINED.);`, "#90012=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2026-10-12T00:00:00',$,1.);", `#90015=IFCRELASSIGNSTOCONTROL('${g(15)}',$,$,$,(#90011),$,#90010);`, `#90016=IFCRELASSIGNSTOPROCESS('${g(16)}',$,$,$,(#90001),$,#90011,$);`]), 'Kvarnen');
        await D.require('data/ventilation-control').keep(ds.id, { building: 'other', system: 'FTX', last: '2023-03-01', due: '' }); await s.mode('kontrollera', ds, 'ventilation'); await until(() => q('[data-ovk-made]'), 'the control of the logbook'); await wait(500); await shot('ur-loggboken', { show: '[data-card="ventilation"]' });
        q('[data-ovk-enter] button').click(); await until(() => q('[data-ovk-record]'), 'the form', 60000); const fill = (key, v) => { const x = q(`[data-ovk-record] [data-op-field="${key}"]`); x.value = v; x.dispatchEvent(new Event('change')); }; fill('remarks', 'Smutsigt filter i aggregatet\nLågt flöde i köket'); fill('organisation', 'Luftkontroll AB'); await wait(400); await shot('formularet', { show: '[data-ovk-record]' });
        q('[data-ovk-record] [data-op-go] button').click(); await until(() => q('[data-ai-changes] li') && !q('[data-ovk-record]'), 'the steps', 60000); await wait(1500); await shot('andringar');
        press('[data-model-logbook-toggle]'); await until(() => q('[data-log-systems-ovk] button') && !q('[data-logbook] dm-progress'), 'System', 60000); q('[data-log-systems-ovk] button').click(); await wait(500); await shot('i-system', { show: '[data-log-systems] [data-ovk-record]' });
      } },
      { name: 'ovk3-underlag', async run() {
        const made = D.require('tests/fixtures/ventilated-rooms').make({ papers: ['Driftkort LB01', 'Orienteringsplan', 'OVK-protokoll 2023'] }); const ds = await s.model(await made.file.text(), 'Kvarnen'); await D.require('data/ventilation-control').keep(ds.id, { building: 'other', system: 'FTX', last: '2024-12-31', due: '' });
        await s.mode('kontrollera', ds, 'ventilation'); await until(() => { const x = q('[data-ovk-basis]'); return x && !x.hidden; }, 'the card', 60000); q('[data-ovk-basis] summary').click(); await until(() => q('[data-ovk-paper]'), 'the list', 60000); await wait(400); await shot('listan', { show: '[data-ovk-basis]' });
        const basis = D.require('viz/ventilation-basis'); const got = await basis.gather(ds.id, true); const { all: sheets } = await basis.sheetsOf(ds.id, got); const box = document.createElement('div'); box.style.cssText = 'position:fixed; inset:0; z-index:9999; background:#fff; overflow:hidden'; document.body.append(box);
        try { for (const [name, o] of [['blad-tabeller', sheets[0]], ['blad-schema', sheets[1]], ['blad-plan', sheets[2]]]) { box.innerHTML = D.require('viz/plan-sheet').build(o).pages[0]; const svg = box.querySelector('svg'); svg.removeAttribute('width'); svg.removeAttribute('height'); svg.style.cssText = 'width:100%; height:100%'; await wait(300); await shot(name); } } finally { box.remove(); }
      } },
      { name: 'ovk3-rumsluft', async run() {
        const ds = await s.model(await D.require('tests/fixtures/ventilated-rooms').make({ silent: true }).file.text(), 'Kvarnen'); D.shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'building' } }); await D.shell.activate('analysera'); await until(() => q('[data-building-kind]'), 'Byggnadsanalys', 60000);
        await set('[data-building-kind]', 'air'); await wait(4000); await shot('tabellen', { show: '[data-model-result="building"]' }); q('[data-model-how]').open = true; await wait(200); await shot('sa-raknat', { show: '[data-model-how]' }); q('[data-model-how]').open = false; for (const kind of ['daylight', 'escape']) { await set('[data-building-kind]', kind); await wait(4000); await shot(kind, { show: '[data-model-result="building"]' }); } await set('[data-building-kind]', 'air'); await wait(3000); const wide = Array.from(all('[data-model-result="building"] *')).filter((x) => x.clientWidth > 200 && x.scrollWidth > x.clientWidth + 40); wide.forEach((x) => { x.scrollLeft = x.scrollWidth; }); await wait(600); await shot('kolumnerna', { before: async () => { wide.forEach((x) => { x.scrollLeft = x.scrollWidth; }); await wait(400); } });
      } },
      { name: 'ovk3-lista', async run() {
        const g = (n) => '0Ovl' + String(n).padStart(18, '0'); const year = new Date().getFullYear(); const keep = D.require('data/ventilation-control').keep; const system = (n, name) => `#${90000 + n}=IFCDISTRIBUTIONSYSTEM('${g(n)}',$,'${name}',$,$,$,.VENTILATION.);`; const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2 });
        const a = await s.model(adding(text, [system(1, 'LB01'), system(2, 'LB02')]), 'Kvarnen'); const b = await s.model(adding(text, [system(3, 'FF01')]), 'Smedjan'); await s.model(adding(text, [system(4, 'LB01')]), 'Skolan'); const said = (kind, last) => ({ system: kind, last, due: '', later: '' });
        await keep(a.id, Object.assign({ building: 'other' }, said('FTX', ''), { systems: { [g(1)]: said('FTX', `${year - 1}-12-31`), [g(2)]: said('FTX', `${year - 4}-06-01`) } })); await keep(b.id, Object.assign({ building: 'other' }, said('F', `${year - 2}-02-28`)));
        await s.mode('soka', a); await until(() => q('[data-soka-ovk-go] button'), 'the list'); await shot('fore', { show: '[data-soka-ovk]' }); q('[data-soka-ovk-go] button').click(); await until(() => q('[data-soka-ovk-rows]'), 'the rows', 60000); await wait(300); await shot('raderna', { show: '[data-soka-ovk]' });
        const ds = await s.file('hus.csv', ['Fastighet;Ventilation;Senaste OVK;Byggnadsslag', 'Kvarnen 1;FTX;2021-12-31;Flerbostadshus', 'Kvarnen 1;FTX;2025-03-14;Flerbostadshus', 'Skolan 2;FT;2024-02-29;Skola', 'Smedjan 3;F;2018-05-02;Kontor', 'Villan 4;FTX;2020-01-01;Småhus', 'Ladan 5;okänd;;Ekonomibyggnad'].join('\n'), 'Byggnader'); await s.mode('bearbeta', ds);
        const datasets = D.require('data/datasets'); void D.require('ui/dialogs').run({ datasetId: ds.id, kind: 'table', columns: await datasets.columns(ds.id) }, 'ovk_next'); await until(() => q('dialog[open]'), 'the action'); await wait(800); await shot('atgarden'); q('dialog[open]').close(); await wait(300);
        const cols = (await datasets.columns(ds.id)).map((c) => c.name); await D.require('data/recipes').apply(ds.id, 'ovk_next', { building: cols[0], system: cols[1], last: cols[2], kinds: cols[3], kind: 'other', name: 'nasta_ovk' }); await wait(1500); await shot('tabellen');
      } },
      // What the list of all models' controls costs with twenty models, small ones and some of a few megabytes, the first time and again.
      { name: 'ovk3-tid', widths: [1400], async run() {
        const g = (n) => '0Ovt' + String(n).padStart(18, '0'); const keep = D.require('data/ventilation-control').keep; const fixture = D.require('tests/fixtures/ifc'); let n = 0;
        for (const [label, walls, many] of [['small', 2, 20], ['larger', 4000, 20]]) {
          const made = []; let bytes = 0; for (let i = 0; i < many; i++) { n += 2; const text = adding(fixture.ifcText({ walls }), [`#900001=IFCDISTRIBUTIONSYSTEM('${g(n)}',$,'LB01',$,$,$,.VENTILATION.);`, `#900002=IFCDISTRIBUTIONSYSTEM('${g(n + 1)}',$,'LB02',$,$,$,.VENTILATION.);`]); bytes += text.length; const ds = await s.model(text, `Hus ${label} ${i + 1}`); made.push(ds); await keep(ds.id, { building: 'other', system: 'FTX', last: `20${10 + i}-01-01`, due: '' }); }
          const list = await D.ensure(['draw', 'analysera', 'kontrollera'], () => D.require('data/ventilation-list')); for (const turn of ['first', 'again']) { let longest = 0; let was = performance.now(); const beat = setInterval(() => { const now = performance.now(); longest = Math.max(longest, now - was - 10); was = now; }, 10); const from = performance.now(); const got = await list.list(); clearInterval(beat); console.error(`OVK-TID | ${label} | ${turn} | ${many} models of ${(bytes / many / 1e6).toFixed(2)} MB | ${got.rows.length} rows | ${Math.round(performance.now() - from)} ms | longest stop ${Math.round(longest)} ms`); }
          if (label === 'small') { await s.mode('soka', made[0]); await until(() => q('[data-soka-ovk-go] button'), 'the list'); q('[data-soka-ovk-go] button').click(); await until(() => q('[data-soka-ovk-rows]'), 'the rows', 120000); await shot('tjugo', { show: '[data-soka-ovk]' }); for (const x of made) await D.require('data/datasets').remove(x.id); }
        }
      } },
      { name: 'ovk2-kalender', async run() {
        const g = (n) => '0Ovk' + String(n).padStart(18, '0'); const year = new Date().getFullYear() + 1; const row = (n, name, day) => [`#${n}=IFCTASK('${g(n)}',$,'${name}',$,$,$,$,$,$,.F.,$,#${n + 1},.MAINTENANCE.);`, `#${n + 1}=IFCTASKTIME($,$,$,$,$,'${day}T00:00:00','${day}T00:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$);`];
        const ds = await s.model(adding(D.require('tests/fixtures/ifc').ifcText({ walls: 2 }), [`#90001=IFCWORKSCHEDULE('${g(1)}',$,'Skötsel',$,$,'MAINTENANCE','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.PLANNED.);`, ...row(90002, 'Rensa takbrunnar', `${year}-05-01`), ...row(90004, 'Byt filter', `${year}-09-15`), `#90010=IFCRELASSIGNSTOCONTROL('${g(10)}',$,$,$,(#90002,#90004),$,#90001);`]), 'Kvarnen');
        await D.require('data/ventilation-control').keep(ds.id, { building: 'other', system: 'FTX', last: `${year - 2}-12-31`, due: '' }); await s.draw(ds); press('[data-model-logbook-toggle]'); await until(() => q('[data-log-upkeep-calendar] button') && !q('[data-logbook] dm-progress'), 'the upkeep', 60000); await wait(400); await shot('knappen', { show: '[data-log-upkeep-calendar]' });
        const files = D.require('platform/files'); const download = files.download; files.download = () => {}; try { q('[data-log-upkeep-calendar] button').click(); await until(() => q('[data-log-upkeep-said]'), 'the file'); await wait(300); await shot('sparad', { show: '[data-log-upkeep-said]' }); } finally { files.download = download; }
      } },
      { name: 'p2421-forbrukning', async run() {
        const text = D.require('tests/fixtures/ifc').ifcText({ walls: 2 }); const building = /^#(\d+)\s*=\s*IFCBUILDING\(/m.exec(text)[1]; const g = (n) => '0Tva' + String(n).padStart(18, '0');
        const series = (at, name, origin, rows) => [`#${at}=IFCPERFORMANCEHISTORY('${g(at)}',$,'${name}',$,$,$,'OPERATION',$);`, `#${at + 1}=IFCRELASSIGNSTOCONTROL('${g(at + 1)}',$,$,$,(#${building}),$,#${at});`, `#${at + 2}=IFCRELDEFINESBYPROPERTIES('${g(at + 2)}',$,$,$,(#${at}),#${at + 3});`, `#${at + 3}=IFCPROPERTYSET('${g(at + 3)}',$,'Pset_UtilityConsumptionPHistory',$,(#${at + 4}));`,
          `#${at + 4}=IFCPROPERTYREFERENCEVALUE('Heat',$,$,#${at + 5});`, `#${at + 5}=IFCIRREGULARTIMESERIES('Heat',$,'2023-12-31T23:59:59','2025-12-31T23:59:59',.DISCRETE.,.${origin}.,$,#${at + 6},(${rows.map((_x, i) => '#' + (at + 10 + i)).join()}));`, `#${at + 6}=IFCSIUNIT(*,.ENERGYUNIT.,.GIGA.,.JOULE.);`, ...rows.map((v, i) => `#${at + 10 + i}=IFCIRREGULARTIMESERIESVALUE('${2023 + i}-12-31T23:59:59',(IFCENERGYMEASURE(${v}.)));`)];
        const ds = await s.model(adding(text, [...series(93000, 'Forbrukning Huset', 'MEASURED', [44, 41, 43]), ...series(94000, 'Forbrukning (simulerat) Huset', 'SIMULATED', [36, 36, 36])]), 'Kvarnen'); await s.draw(ds); press('[data-model-logbook-toggle]'); await until(() => q('[data-logbook-section="consumption"]') && !q('[data-logbook] dm-progress'), 'the logbook', 60000);
        await until(() => all('[data-log-consumption-chart][data-drawn]').length >= 2, 'the charts'); await shot('tva-ursprung', { show: '[data-logbook-section="consumption"]' }); await until(() => q('[data-log-difference-year]'), 'the difference'); await shot('skillnaden', { show: '[data-log-difference]' }); press('[data-log-consumption-add]'); await wait(400); await shot('for-in', { show: '[data-op-form="log-consumption"]' });
      } },
      { name: 'energiskillnad', take: ['energy-difference', 'energy difference: the logbook shows it'], show: '[data-log-difference]', at: [['tabell', "const commands = D.require('data/commands')", "Object.assign(view.el.style, { padding: '16px' }); $('[data-log-difference] details').open = true;"]] },
      { name: 'p2421-status-utan-server', async run() {
        const ds = await s.house(); await s.mode('kontrollera', ds, 'site-checklist'); await shot('kortet', { show: '[data-card="site-checklist"]' }); press('[data-site-tophone]'); await until(() => q('dialog[open] [data-site-leaves]'), 'the dialog'); await wait(600); await shot('till-telefonen');
      } },
      { name: 'p2549-telefonen', widths: [390], take: ['faults', 'code on the phone'], at: [['formularet', "// The label's link"], ['rummet', "press(t('common.save')); await waitFor(() => Array"], ['felet', "press(t('common.save')); await waitFor(() => app.field.rows.length"], ['granskningen', "assert.ok(d.querySelector('[data-review-issue-people]')"]] },
      { name: 'p2549-loggboken', widths: [1280, 390], take: ['faults', 'the logbook takes in'], at: [['raderna', "press('[data-log-fault-take]')"], ['bestall', 'Object.assign(form.state.values, { organisation'], ['klart', 'close.state.values.point0 = true'], ['nytt', "fresh.state.values.words = "]] },
      { name: 'p2548-anmarkning', widths: [390], take: ['plan-remarks', 'from a press on the plan'], at: [['planen', '// Two fingers apart make it larger'], ['anmarkningen', '// Moved to the basin'], ['efter', '// No in the review'], ['granskningen', "assert.ok(d.querySelector('[data-review-issue-texts]')"]] },
      { name: 'p2421-leverans', async run() {
        const v = (x) => `<ids:simpleValue>${x}</ids:simpleValue>`; const ds = await s.model(D.require('tests/fixtures/logbook').ifcText(), 'Kvarnen A-modell');
        const ids = await s.file('krav.ids', `<?xml version="1.0"?><ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS"><ids:info><ids:title>Brandkrav</ids:title><ids:date>2026-12-01</ids:date><ids:milestone>Bygghandling</ids:milestone></ids:info><ids:specifications><ids:specification name="Väggar" ifcVersion="IFC4"><ids:applicability minOccurs="1"><ids:entity><ids:name>${v('IFCWALL')}</ids:name></ids:entity></ids:applicability><ids:requirements><ids:property cardinality="required"><ids:propertySet>${v('Pset_WallCommon')}</ids:propertySet><ids:baseName>${v('FireRating')}</ids:baseName></ids:property></ids:requirements></ids:specification></ids:specifications></ids:ids>`, 'Brandkrav');
        await s.mode('kontrollera', ids); const save = await until(() => q('[data-delivery-plan-save]'), 'Leveransplan', 60000); await shot('krav', { show: '[data-delivery-plan-save]' }); const had = new Set((await D.require('data/datasets').list()).map((x) => x.id)); press(save); const plan = await until(async () => (await D.require('data/datasets').list()).find((x) => !had.has(x.id)), 'the plan'); await s.listed(plan.id); await s.mode('bearbeta', plan); await shot('leveransplan');
        await s.draw(ds); press('[data-model-logbook-toggle]'); await until(() => q('[data-logbook-section="papers"]') && !q('[data-logbook] dm-progress'), 'the logbook', 60000); await wait(800); await shot('vantade', { show: '[data-logbook-section="papers"]' }); await s.mode('kontrollera', ds, 'logcheck'); press(await until(() => q('[data-logcheck-run]'), 'Redo för loggboken')); await wait(3000); await shot('redo', { show: '[data-card="logcheck"]' });
      } },
      { name: 'p3340-lagenhet', async run() {
        const house = D.require('tests/fixtures/flat-house').start; const made = D.require('tests/fixtures/flat-fetched'); await s.model(house, 'Typlägenheter'); const ds = await s.model(house, 'Kvarnen A-modell'); await s.draw(ds); await storey('Plan 2'); await s.menu('build', 'flatin');
        await until(() => q('[data-model-tools-build="flatin.zone"]'), 'the flats of the file'); await wait(1000); await shot('valet', { show: '[data-model-tools-build="flatin.zone"]' });
        await hover([9, 0.5]); await wait(600); await shot('konturen', { show: '[data-model-tools-build="flatin.zone"]' }); press('[data-model-tools-build="flatin.same"]'); await until(() => q('[data-ai-preview]'), 'the step'); await wait(900); await shot('lagd', { show: '[data-ai-preview]' });
        // The same as the core wrote it, and what it said of the file when that had changed (tests/fixtures/flat-fetched).
        const ops = D.require('data/ifc-ops'); const real = ops.coreRead; ops.coreRead = async () => made.answer; try {
          const done = await s.model(made.fetched(), 'Kvarnen A-modell, Plan 2 klar'); await s.draw(done, [2497]); await storey('Plan 2'); await wait(1200); await shot('klar'); D.shell.store.set({ openElement: { datasetId: done.id, id: 2497, ids: [2497] } }); press(await until(() => q('[data-flat-origin-read]'), 'the button')); await until(() => q('[data-flat-origin-state="changed"]'), 'changed'); await wait(600); await shot('andrad', { show: '[data-flat-origin]' });
        } finally { ops.coreRead = real; }
      } },
      { name: 'p2421-element-fran-fil', async run() {
        const made = D.require('tests/house-fixture').house({ furniture: [['Tvättställ', 0, [0.5, 3, 0], [1, 3.5, 0.9], 'USERDEFINED'], ['Spegelskåp', 0, [0.5, 3.4, 1.2], [1, 3.5, 1.9], 'SHELF']] }); const parts = [made.ids['Tvättställ'], made.ids['Spegelskåp']]; const first = s.ids(made.text, 'IFCBUILDINGSTOREY')[0];
        const loose = made.text.replace(/(IFCRELCONTAINEDINSPATIALSTRUCTURE\([^(]*\()([^)]*)\)/g, (_m, head, list) => head + list.split(',').filter((x) => !parts.includes(Number(x.slice(1)))).join(',') + ')'); const g = (n) => '0Enhet' + String(n).padStart(16, '0');
        await s.model(adding(loose, [`#90004=IFCCARTESIANPOINT((0.,0.,0.));`, `#90005=IFCAXIS2PLACEMENT3D(#90004,$,$);`, `#90006=IFCLOCALPLACEMENT($,#90005);`, `#90001=IFCELEMENTASSEMBLY('${g(1)}',$,'Badrumsenhet',$,$,#90006,$,$,.FACTORY.,.NOTDEFINED.);`, `#90002=IFCRELAGGREGATES('${g(2)}',$,$,$,#90001,(${parts.map((x) => '#' + x).join(',')}));`, `#90003=IFCRELCONTAINEDINSPATIALSTRUCTURE('${g(3)}',$,$,$,(#90001),#${first});`]), 'Biblioteket'); const ds = await s.house(); await s.draw(ds); await storey(); await s.menu('build', 'copyin');
        const find = await until(() => q('[data-model-tools-build="copyin.find"]'), 'Sök'); find.value = 'Badrum'; find.dispatchEvent(new Event('input')); find.dispatchEvent(new Event('change')); await until(() => { const x = q('[data-model-tools-build="copyin.element"]'); return x && x.options.length === 1 && /Badrumsenhet/.test(x.options[0].label); }, 'the unit'); await clicks([[1, 1], [6, 1]]); await wait(1200); await shot('enheten', { show: '[data-model-tools-build="copyin.element"]' });
        await s.menu('build', 'copybuilding'); const name = await until(() => q('[data-model-tools-copy-name]'), 'the name'); name.value = 'Hus 2'; name.dispatchEvent(new Event('input')); name.dispatchEvent(new Event('change')); await wait(300); await shot('kopiera-byggnad', { show: '[data-model-tools-copy-name]' });
      } },
      { name: 'p2421-planlosningar', async run() {
        const made = D.require('tests/house-fixture').house({ furniture: [['Ny vägg A', 0, [4.2, 2.4, 0], [8, 2.5, 2.6], 'PARTITIONING', 'IFCWALL'], ['Ny vägg B', 0, [5.5, 0, 0], [5.6, 5, 2.6], 'PARTITIONING', 'IFCWALL'], ['Ny vägg C', 0, [6.8, 0, 0], [6.9, 5, 2.6], 'PARTITIONING', 'IFCWALL']] }); const ds = await s.model(made.text, 'Kvarnen A-modell'); const guid = async (...n) => (await D.ensure(['bearbeta'], () => D.require('data/design-options'))).guidsOf(ds.id, n.map((x) => made.ids[x]));
        const list = [{ name: 'Två rum', guids: await guid('Ny vägg A') }, { name: 'Tre rum', guids: await guid('Ny vägg B', 'Ny vägg C') }]; await D.require('data/design-options').write(ds.id, [{ name: 'Planlösning', shown: 'Två rum', alternatives: list }]); await s.draw(ds); await storey(); press('[data-model-designs-toggle]'); await until(() => q('[data-model-designs-question]'), 'the alternatives'); await wait(1500);
        press('[data-model-designs-compare]'); await wait(800); await shot('tva-rum', { show: '[data-model-designs-question]' }); const pick = q('[data-model-designs-question] dm-select'); pick.value = 'Tre rum'; pick.dispatchEvent(new Event('change', { bubbles: true })); await wait(2000); await shot('tre-rum', { show: '[data-model-designs-question]' });
      } },
      { name: 'p2421-fritt-avstand', take: ['life-points', 'life points: a check by a clear distance'], at: [['sparad', "set('[data-clash-mode]', 'intersection')", "root.style.left = '0'; root.style.width = '100%'; root.style.zIndex = '900';"], ['resultat', 'assert.ok(/^1 /.test(result']] },
      { name: 'p951-tecken', async run() {
        const ds = await s.model(D.require('tests/fixtures/drawing-house').ifcText({ gable: true, arc: true }), 'Kvarnen A-modell');
        const signs = [{ kind: 'cloud', points: [[1.2, -0.4], [3.8, 0.8]], revision: 'B' }, { kind: 'break', points: [[7.2, 1], [7.2, 7]] }, { kind: 'walk', points: [[1.5, 4.6], [4.5, 4.6]], text: 'UPP' }, { kind: 'slope', points: [[1.5, 5.6], [4.5, 5.6]], text: '1:50' }, { kind: 'level', points: [[2, 6.6]] }, { kind: 'angle', points: [[9.65, 7.65], [9.65, 4], [6.1, 7.65]] }, { kind: 'radius', points: [[16, 0], [15.1213, 2.1213], [13, 3]] }];
        const upright = [{ kind: 'level', points: [[2, 2.6]] }, { kind: 'slope', points: [[2, 3.9], [4, 4.9]] }, { kind: 'cloud', points: [[7, 0.2], [9, 2.2]], revision: 'A' }];
        const revisions = { rows: [{ revision: 'A', date: '2026-11-02', text: 'Dörr flyttad' }, { revision: 'B', date: '2026-12-01', text: 'Fönster bytt' }] };
        await D.require('data/model-drawings').write(ds.id, { drawings: [{ kind: 'plan', storey: 'Plan 1', signs, revisions }, { kind: 'section', id: 'A', axis: 'y', at: 3.1, signs: upright, revisions }, { kind: 'elevation', side: '-y', signs: upright, revisions }] });
        await onPaper(ds, [['plan', 0], ['sektion', 1], ['fasad', 2]]); await sheets(ds); const part = await until(() => q('[data-drawing-section="signs"]'), 'Tecken'); part.open = true; await shot('formular', { show: '[data-drawing-section="signs"]' });
      } },
      { name: 'p952-lankade-modeller', async run() {
        const ds = await s.model(D.require('tests/fixtures/drawing-house').ifcText({ gable: true }), 'Kvarnen A-modell'); const f = D.require('tests/fixtures/small-ifc').start({ name: 'stomme.ifc' }); const parts = [];
        for (const [x, y] of [[2, 2.5], [2, 5.5], [5, 2.5], [5, 5.5], [8, 2.5], [8, 5.5]]) parts.push(f.add(`IFCCOLUMN('${f.G()}',$,'Pelare',$,$,#${f.place(x, y)},#${f.box(0.3, 0.3, 2.6)},$,.COLUMN.)`));
        parts.push(f.add(`IFCBUILDINGELEMENTPROXY('${f.G()}',$,'Bod',$,$,#${f.place(13.5, 4)},#${f.box(3, 3, 2.5)},$,$)`)); f.contain(f.storeys[0], parts);
        const frame = await s.model(f.text(), 'Kvarnen K-modell'); await D.require('data/model-links').write(ds.id, [frame.id]); const kinds = [{ kind: 'plan', storey: 'Plan 1' }, { kind: 'section', id: 'A', axis: 'y', at: 5.5 }, { kind: 'elevation', side: '-y' }]; const how = (v) => kinds.map((d) => ({ ...d, linked: { [frame.id]: v } }));
        await D.require('data/model-drawings').write(ds.id, { drawings: how('grey').concat(how('full')) });
        await onPaper(ds, [['plan-gra', 0], ['sektion-gra', 1], ['fasad-gra', 2], ['plan', 3], ['sektion', 4], ['fasad', 5]]); D.shell.store.set({ selectedId: ds.id }); await sheets(ds); const part = await until(() => q('[data-drawing-section="linked"]'), 'Länkade modeller'); part.open = true; await shot('formular', { show: '[data-drawing-section="linked"]' });
      } },
      { name: 'natt-spiraltrappa', async run() {
        await s.draw(await s.drawn({ style: true })); await storey(); await s.menu('build', 'stair'); await set('[data-model-tools-stair="turn"]', 'spiralleft'); await shot('formular', { show: '[data-model-tools-stair="turn"]' });
        await clicks([[2.5, 2.5], [3.6, 2.5]]); await shot('placerad', { show: '[data-model-tools-stair="turn"]' });
      } },
      { name: 'trappa-i-plan', async run() {
        const stair = stepped(); const ds = await s.model(stair.text, 'Kvarnen med trappa'); await s.draw(ds); await storey(); await wait(800); await shot('plan');
      } },
      // Shells of flat and curved faces, a ramp's arrows, a building line beside an arc, and a board drawn away from the wall (P-2024).
      { name: 'p2024-trappor', async run() {
        const made = D.require('tests/fixtures/stair-breps').house(); await s.draw(await s.model(made.text, 'Trappor av skal')); await storey(); await wait(800); await shot('plan');
        const to = async (/** @type {number[]} */ c, /** @type {number} */ wide) => { const view = (await until(() => q('[data-model-plan] .dm-model-plan-map')._dmStorey, 'the plan again')).map; view.getView().setCenter(c); view.getView().setResolution(wide / q('[data-model-plan]').clientWidth); view.renderSync(); await wait(400); };
        await to([4.6, 5.8], 8); await shot('spiral'); await to([6, 1.8], 11); await shot('ramp');
      } },
      { name: 'p2024-byggnadslinje', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({}); const ctx = /(#\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT\(/.exec(text)[1];
        const plot = ["#97001=IFCCARTESIANPOINTLIST2D(((-6.,-7.),(17.,-7.),(22.,3.),(17.,13.),(-6.,13.)))", "#97002=IFCINDEXEDPOLYCURVE(#97001,(IFCLINEINDEX((1,2)),IFCARCINDEX((2,3,4)),IFCLINEINDEX((4,5,1))),.F.)", `#97003=IFCSHAPEREPRESENTATION(${ctx},'Annotation','Curve2D',(#97002))`, '#97004=IFCPRODUCTDEFINITIONSHAPE($,$,(#97003))',
          '#97005=IFCCARTESIANPOINT((0.,0.,0.))', '#97006=IFCAXIS2PLACEMENT3D(#97005,$,$)', '#97007=IFCLOCALPLACEMENT($,#97006)', "#97008=IFCANNOTATION('0Tomten000000000000001',$,'Kvarnen 1:1',$,'PROPERTYLINE',#97007,#97004)"].map((x) => x + ';');
        await s.draw(await s.model(adding(text, plot), 'Kvarnen vid bågen')); await storey(); const look = () => { const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; view.map.getView().setCenter([8, 3]); view.map.getView().setResolution(34 / q('[data-model-plan]').clientWidth); view.map.renderSync(); }; look(); await wait(500);
        await s.menu('build', 'propertyline'); await set('[data-model-tools-plot-kind]', 'setback'); await set('[data-setback-way]', 'distance'); await until(() => q('[data-setback-all]'), 'the distances'); await set('[data-setback-all]', '4.5');
        await until(() => q('[data-setback-said="area"]'), 'the line'); look(); await wait(300); await shot('avstand', { show: '[data-model-tools-plot-kind]' }); press('[data-setback-make]'); await wait(600); look(); await shot('gjord', { show: '[data-model-tools-plot-kind]' });
      } },
      { name: 'p2024-list-utan-vagg', async run() {
        await s.draw(await s.drawn({ style: true })); await storey(); const form = '.dm-right [data-model-tools-build], .dm-right [data-model-tools-panel]'; await s.menu('build', 'trim'); await clicks([[1, 3.2]]); await hover([4.5, 3.2]); await wait(300); await shot('ritas', { show: form });
        await clicks([[4.5, 3.2], [4.5, 3.2]]); await wait(500); await shot('ritad', { show: form });
      } },
      { name: 'natt-kontur', async run() {
        await s.draw(await s.drawn({ style: true })); await s.menu('build', 'anyclass'); const sel = await until(() => all('[data-any-class] dm-select').find((x) => x.options.some((o) => o.value === 'outline')), 'Kontur among the forms');
        sel.value = 'outline'; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(400); await shot('valfri-klass', { show: '[data-any-class]' });
      } },
      { name: 'guigang-klass', async run() {
        await s.draw(await s.drawn({ style: true })); await s.menu('build', 'anyclass'); await until(() => q('[data-any-class-make]'), 'the panel'); const show = { show: '[data-any-class]' };
        const look = (/** @type {string} */ word) => { const f = q('[data-any-class-search]'); f.value = word; f.dispatchEvent(new Event('input')); }; const press = (/** @type {string} */ sel) => { const b = q(sel); (b.querySelector('button') || b).click(); };
        press('[data-any-class-make]'); await wait(300); await shot('ingen-klass-vald', show); look('zebra'); await wait(300); await shot('ingen-traff', show); look('möbel'); await wait(300); await shot('traff', show);
        const pick = q('[data-any-class-field="cls"]'); pick.value = 'IfcFurniture'; pick.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); await shot('klass-vald', show); await s.menu('build', 'wall'); await wait(400); await shot('annat-verktyg');
      } },
      { name: 'guigang-lager', async run() {
        await s.app(); const ds = await D.require('data/datasets').create({ name: 'Brunnar', columns: [{ name: 'namn', type: 'text' }, { name: 'geometry_type', type: 'text' }, { name: 'geometry', type: 'text' }], rows: [[674000, 6580000], [674080, 6580040], [674030, 6580110]].map((c, i) => ['Brunn ' + (i + 1), 'Point', JSON.stringify({ type: 'Point', coordinates: c })]), source: { kind: 'file', format: 'shapefile', fileName: 'brunnar.zip' } });
        D.shell.store.set({ datasets: await D.require('data/datasets').list('all') }); await s.mode('bearbeta', ds); await until(() => q('[data-layer-draw-mode]'), 'the button Rita'); await wait(1500); await shot('bearbeta');
        await s.mode('rita', ds); const sel = await until(() => q('[data-layer-crs]'), 'the question'); await wait(1500); await shot('fragar-system', { show: '[data-layer-crs-ask]' });
        sel.value = '3006'; sel.dispatchEvent(new Event('change', { bubbles: true })); await until(() => q('dm-view-bar [data-layer-draw]'), 'the tool'); await wait(1500); await shot('system-valt', { show: '[data-layer-crs-ask]' }); press(q('dm-view-bar [data-layer-draw]')); press(await until(() => q('[data-measure-exact-toggle]'), 'Exakt inmatning')); await wait(800); await shot('exakt', { show: '[data-measure-exact]' });
      } },
      { name: 'natt-lager', take: ['ifc-details', 'ui: the model view shows an alignment'], at: [['lager', `toggle(q('[data-model-layer="A-GOLV"]'), false);`]], show: '[data-model-layers-ifc]' },
      { name: 'natt-ytfarger', async run() { await s.open(await s.model(D.require('tests/surface-fixture').ifc({}), 'Ytor med bilder och färger')); await shot('ytor'); await shot('bilder', { show: '[data-model-pictures]' }); } },
      { name: 'natt-bagvagg', async run() {
        const drawing = await s.file('bage.dxf', bowed(), 'Bågvägg med dörr och fönster'); const ds = await s.model(D.require('tests/fixtures/ifc').ifcText({ walls: 1 }), 'Rundhuset'); await s.draw(ds);
        await storey();
        const line = await until(() => { const x = q('[data-model-plan-underlays]'); return x && x._dmUnderlays && x; }, 'Underlag'); await line._dmUnderlays.ready; if (!line._dmUnderlays.state.open) press('[data-plan-underlays-toggle]');
        await set('[data-plan-underlays-add]', drawing.id + '|dxf'); press(await until(() => q('[data-plan-underlay-parts]'), 'Bygg delar'));
        const box = await until(() => q('[data-plan-parts-dialog]'), 'the dialog'); await shot('fraga'); press(Array.from(box.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button')).pop());
        await until(() => q('[data-plan-parts-sum]'), 'the finds'); await wait(500); await shot('fynd');
      } },
      // A scanned sheet with three drawings, a little askew: what the dialog proposes before and after its titles are read, and one taken (P-3062, P-3133).
      { name: 'skannat-blad', async run() {
        const K = 2; const [W, H] = [841 * K, 594 * K]; const turn = 1.2 * Math.PI / 180; const c = document.createElement('canvas'); c.width = W; c.height = H; const g = /** @type {any} */ (c.getContext('2d')); const words = /** @type {any[]} */ ([]);
        g.fillStyle = '#ecece6'; g.fillRect(0, 0, W, H); g.translate(W / 2, H / 2); g.rotate(turn); g.translate(-W / 2, -H / 2); g.strokeStyle = g.fillStyle = '#32323c'; g.lineWidth = 3;
        const box = (x, y, w, h) => g.strokeRect(x * K, y * K, w * K, h * K);
        const text = (said, x, y, high) => { g.font = `${high * K * 1.4}px sans-serif`; g.fillText(said, x * K, y * K); const wide = g.measureText(said).width; const [u, v] = [x * K + wide / 2 - W / 2, (y - high / 2) * K - H / 2]; const at = [W / 2 + u * Math.cos(turn) - v * Math.sin(turn), H / 2 - (u * Math.sin(turn) + v * Math.cos(turn))]; const tall = high * K + wide * Math.sin(turn); words.push({ kind: 'text', text: said, h: high * K, c: at, box: [at[0] - wide / 2, at[1] - tall / 2, at[0] + wide / 2, at[1] + tall / 2] }); };
        const plan = (x, y, title) => { box(x, y, 260, 170); box(x + 3, y + 3, 254, 164); box(x + 100, y + 3, 2, 164); text(title, x + 60, y + 184, 5); }; plan(50, 40, 'PLAN 1 1:100'); plan(350, 40, 'PLAN 2 1:100');
        box(50, 320, 260, 130); box(53, 323, 254, 124); box(53, 383, 254, 3); text('SEKTION A-A 1:100', 105, 464, 5); box(20, 10, 811, 574); box(651, 524, 180, 60); box(651, 544, 180, 20); text('Projekt', 656, 538, 3); text('Ritad av', 656, 558, 3); text('Datum', 656, 578, 3); text('Skala', 750, 578, 3);
        const blob = await new Promise((r) => c.toBlob(r, 'image/png')); await s.app(); const sheet = await D.require('io/import').runFiles([new File([/** @type {any} */ (blob)], 'blad.png', { type: 'image/png' })], { format: 'images' }, 'Skannat ritningsblad'); await s.draw(await s.model(D.require('tests/fixtures/ifc').ifcText({ walls: 1 }), 'Skannhuset')); await storey();
        const line = await until(() => { const x = q('[data-model-plan-underlays]'); return x && x._dmUnderlays && x; }, 'Underlag'); const ctl = line._dmUnderlays; await ctl.ready; if (!ctl.state.open) press('[data-plan-underlays-toggle]'); await set('[data-plan-underlays-add]', sheet.id + '|image'); const item = await until(() => ctl.state.items[0], 'the sheet'); item.scale = 100 * 96 / 25.4 / K;
        const dialog = () => q('[data-plan-parts-dialog]'); const last = (x) => press(Array.from(x.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button')).pop()); const show = { show: '[data-plan-parts-drawing-text]' }; const scans = D.require('data/scan-lines'); const own = scans.texts;
        press(await until(() => q('[data-plan-underlay-parts]'), 'Bygg delar')); await until(dialog, 'the dialog', 60000); await wait(500); await shot('utan-titlar', show);
        const reader = D.require('engines/ocr'); try { reader.setEngine(async () => ({ text: '', confidence: 90, words: [] })); scans.texts = async () => words; const before = dialog(); press('[data-plan-parts-texts]'); const read = await until(() => q('[data-ocr-state]') && all('dialog[open] dm-button').find((b) => b.label === D.t('ocr.read')), 'the reading'); press(read); await until(() => dialog() && dialog() !== before && dialog(), 'the dialog again', 60000); } finally { scans.texts = own; reader.setEngine(null); }
        await wait(500); await shot('forslag', show); const which = q('[data-plan-parts-drawing]'); q('[data-plan-parts-map-drawing="' + (which.options.findIndex((o) => o.label.startsWith('PLAN 1')) - 1) + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true })); await wait(300); await shot('vald', show);
        last(dialog()); await until(() => q('[data-plan-parts-sum]'), 'the finds', 60000); await wait(500); await shot('fynd');
      } },
      // A photographed plan under a storey: what its scale makes of it, one known length, and four corners (P-2999, P-3002).
      { name: 'p2999-skala', widths: [390], async run() {
        const { line, now, at } = await photographed({ ruler: true }); const { PX } = D.require('tests/photo-plan-fixture'); await shot('underlag', { show: '[data-model-plan-underlays]' });
        press(await until(() => line.querySelector('[data-plan-underlay-parts]'), 'Bygg delar')); const box = await until(() => q('[data-plan-parts-dialog]'), 'the dialog'); await until(() => box.querySelector('[data-plan-scale-note]'), 'what the scale makes of the doors'); await shot('fraga');
        press(box.closest('dialog').querySelector('.dm-dialog-actions dm-button')); await until(() => !q('[data-plan-parts-dialog]'), 'the dialog closed');
        // A house two metres long has no walls.
        await until(() => now(), 'Underlag'); await now().ready; const item = now().state.items[0]; if (!q('[data-plan-underlay-field="scale"]')) press('[data-plan-underlay-place]'); await until(() => q('[data-plan-underlay-field="scale"]'), 'Skala'); await set('[data-plan-underlay-field="scale"]', String(item.scale * PX / 8 / D.require('data/underlays').transformOf(item).factor)); await wait(800); press(await until(() => q('[data-plan-underlay-parts]'), 'Bygg delar')); const small = await until(() => q('[data-plan-parts-dialog]'), 'the dialog'); await until(() => { const x = small.querySelector('[data-plan-scale-note]'); return x && x.getAttribute('data-plan-scale-note') !== 'ok'; }, 'that the doors are too narrow');
        press(Array.from(small.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button')).pop()); await until(() => q('[data-model-plan] [data-plan-scale-note]'), 'Inga delar hittades'); await shot('inga-delar', { show: '[data-plan-parts]' });
        press('[data-model-plan] [data-plan-scale-calibrate]'); await until(() => q('[data-plan-underlay-cal-measure]'), 'Kalibrera'); await wait(500); await shot('kalibrera', { show: '[data-plan-underlay-cal-measure]' });
        await clicks([at(2, 2.4), at(16, 2.4)]); await set('[data-plan-underlay-cal-length]', '14'); await shot('en-langd', { show: '[data-plan-underlay-cal-measure]' });
        press('[data-plan-underlay-cal-apply]'); await until(() => q('[data-model-plan] [data-plan-scale-note]'), 'what the doors say'); await shot('efterat', { show: '[data-model-plan-underlays]' });
        // Ten centimetres of the ruler, with the wrong scale of the drawing.
        press('[data-plan-underlay-calibrate]'); await set('[data-plan-underlay-cal-of]', 'paper'); await clicks([at(3, 1.7), at(13, 1.7)]); await set('[data-plan-underlay-cal-length]', '10'); await set('[data-plan-underlay-cal-paper]', '200'); await shot('pa-papperet', { show: '[data-plan-underlay-cal-measure]' });
        press('[data-plan-underlay-cal-apply]'); await until(() => { const x = q('[data-model-plan] [data-plan-scale-note]'); return x && x.getAttribute('data-plan-scale-note') !== 'ok'; }, 'that the doors are too wide'); await shot('for-stort', { show: '[data-model-plan-underlays]' });
        if (now().state.items.length !== 1) throw new Error('one underlay');
      } },
      { name: 'p2999-rata', widths: [390], async run() {
        const corners = D.require('tests/photo-plan-fixture').askew(0.28, 0.2, 0.06); const { line, ctl } = await photographed({ corners });
        press(line.querySelector('[data-plan-underlay-straight]')); await until(() => q('[data-plan-underlay-straight-panel]'), 'Räta upp'); await wait(500); await shot('rata-upp', { show: '[data-plan-underlay-straight-panel]' });
        const item = ctl.state.items[0]; const underlays = D.require('data/underlays'); const { size } = await underlays.sourceOf(item);
        await clicks(corners.map((p) => underlays.transformOf(item).to([p[0] * size[0], (1 - p[1]) * size[1]]))); await shot('fyra-horn', { show: '[data-plan-underlay-straight-panel]' });
        press('[data-plan-underlay-straight-apply]'); await until(() => item.corners && !ctl.state.loading.size, 'the photo made straight'); await wait(800); await shot('rakt', { show: '[data-model-plan-underlays]' });
      } },
      { name: 'p2869-trappor', async run() {
        const line = (x1, y1, x2, y2) => [0, 'LINE', 8, 'A-STAIR', 10, x1, 20, y1, 11, x2, 21, y2]; const risers = (n, x, y0, y1) => Array.from({ length: n }, (_v, i) => line(x + 270 * i, y0, x + 270 * i, y1)); const way = [[0, 4600], [2390, 4600], [2390, 3500], [0, 3500]];
        const ents = [...risers(8, 0, 3000, 4000), ...risers(8, 0, 4100, 5100), line(2890, 3000, 2890, 5100), ...way.slice(1).map((p, i) => line(...way[i], ...p)), line(0, 3500, 150, 3570), line(0, 3500, 150, 3430), ...risers(9, 0, 0, 1000), line(0, 0, 2160, 0), line(0, 1000, 2160, 1000)];
        const drawing = await s.file('trappor.dxf', [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', ...ents.flat(), 0, 'ENDSEC', 0, 'EOF'].join('\n') + '\n', 'Trappor i plan 1'); await s.draw(await s.model(D.require('tests/fixtures/ifc').ifcText({ walls: 1 }), 'Trapphuset')); await storey();
        const under = await until(() => { const x = q('[data-model-plan-underlays]'); return x && x._dmUnderlays && x; }, 'Underlag'); await under._dmUnderlays.ready; if (!under._dmUnderlays.state.open) press('[data-plan-underlays-toggle]');
        await set('[data-plan-underlays-add]', drawing.id + '|dxf'); press(await until(() => q('[data-plan-underlay-parts]'), 'Bygg delar'));
        const box = await until(() => q('[data-plan-parts-dialog]'), 'the dialog'); await shot('fraga'); press(Array.from(box.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button')).pop());
        const group = await until(() => q('[data-plan-parts-kind="stair"]'), 'the stairs'); group.querySelector('.dm-collapsible-head').click(); await wait(500); await shot('fynd', { show: '[data-plan-parts-kind="stair"] li:last-child' });
      } },
      { name: 'p2903-trappor', async run() {
        const line = (x1, y1, x2, y2) => [0, 'LINE', 8, 'A-STAIR', 10, x1, 20, y1, 11, x2, 21, y2]; const risers = (n, x, y0, y1) => Array.from({ length: n }, (_v, i) => line(x + 270 * i, y0, x + 270 * i, y1));
        const on = (r, a) => [6500 + r * Math.cos(a * Math.PI / 180), 1500 + r * Math.sin(a * Math.PI / 180)]; const tread = (y) => line(810, y, 1810, y);
        const ents = [...risers(4, 0, 0, 1000), line(810, 1000, 1387, 0), line(810, 1000, 1810, 423), ...[1000, 1270, 1540, 1810].map(tread), line(810, 1810, 1810, 2387), line(810, 1810, 1387, 2810), ...risers(4, 0, 1810, 2810), line(0, 500, 1310, 500), line(1310, 500, 1310, 2310), line(1310, 2310, 0, 2310), line(0, 2310, 150, 2380), line(0, 2310, 150, 2240),
          ...Array.from({ length: 15 }, (_v, i) => line(...on(100, 22 * i), ...on(1000, 22 * i))), [0, 'CIRCLE', 8, 'A-STAIR', 10, 6500, 20, 1500, 40, 100], [0, 'ARC', 8, 'A-STAIR', 10, 6500, 20, 1500, 40, 600, 50, 10, 51, 300], ...[0.3, -0.5].map((d) => { const p = on(600, 300); const a = 210 * Math.PI / 180 + d; return line(...p, p[0] + 150 * Math.cos(a), p[1] + 150 * Math.sin(a)); })];
        const drawing = await s.file('trappor.dxf', [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES', ...ents.flat(), 0, 'ENDSEC', 0, 'EOF'].join('\n') + '\n', 'Trappor i plan 1'); await s.draw(await s.model(D.require('tests/fixtures/ifc').ifcText({ walls: 1 }), 'Trapphuset')); await storey();
        const under = await until(() => { const x = q('[data-model-plan-underlays]'); return x && x._dmUnderlays && x; }, 'Underlag'); await under._dmUnderlays.ready; if (!under._dmUnderlays.state.open) press('[data-plan-underlays-toggle]');
        await set('[data-plan-underlays-add]', drawing.id + '|dxf'); press(await until(() => q('[data-plan-underlay-parts]'), 'Bygg delar'));
        const box = await until(() => q('[data-plan-parts-dialog]'), 'the dialog'); await shot('fraga'); press(Array.from(box.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button')).pop());
        const group = await until(() => q('[data-plan-parts-kind="stair"]'), 'the stairs'); group.querySelector('.dm-collapsible-head').click(); await wait(500); await shot('fynd', { show: '[data-plan-parts-kind="stair"] li:last-child' });
      } },
      { name: 'natt-ansvar', async run() { await s.draw(await s.house()); press(await until(() => q('[data-model-party-parts]'), 'Ansvar per fackområde')); await until(() => q('[data-party-parts]'), 'the dialog'); await shot('dialog'); } },
      { name: 'natt-exportera', async run() {
        const ds = await s.house(); await s.mode('exportera', ds);
        for (const [label, format] of [['ifczip', 'model-ifczip'], ['usdz', 'model-usdz']]) { const sel = await until(() => all('.dm-center dm-select').find((x) => x.options.some((o) => o.value === format)), format); sel.value = format; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(800); await shot(label); }
      } },
      { name: 'natt-planpdf', take: ['plan-sheet', 'plan sheet: the PDF has a structure'], at: [['blad', "assert.deepEqual(await D.require('viz/pdfa').inspect(text", PDF_PAGE]] },
      { name: 'natt-dina-regler', async run() {
        const ds = await s.table(); await D.require('data/rules').add(ds.id, { type: 'range', column: 'Antal personer', min: 3 }); await D.require('data/rules').add(ds.id, { type: 'notnull', column: 'Rum' });
        await s.mode('kontrollera', ds); await until(() => q('[data-kontrollera-own-broken="1"]'), 'the rules tried'); await shot('kort', { show: '[data-kontrollera-own]' });
        press('[data-kontrollera-own-open]'); const type = await until(() => all('dialog[open] dm-select').find((x) => x.options.some((o) => o.value === 'inset')), 'the rules');
        type.value = 'range'; type.dispatchEvent(new Event('change', { bubbles: true })); await wait(300);
        s.button(new RegExp('^' + D.require('ui/i18n').t('rules.add')), 'dialog[open]'); await until(() => q('dialog[open] dm-input[error]'), 'the field marked'); await shot('dialog', { show: 'dialog[open] dm-input[error]' });
      } },
      { name: 'natt-tabelldialoger', take: ['table-dialogs', 'dialogs: join, group and append stay open'], at: [['gruppera', "open.derived.length === 0, 'what was chosen"], ['lagg-ihop', "startsWith('Två ('"], ['koppla', "'the reason is in the dialog'", "await until(problem, 'what is wrong');"]] },
      { name: 'natt-planfakta', async run() {
        const ds = await s.plan(); await s.mode('kontrollera', ds);
        const row = '[data-kindcheck-finding="kindcheck.plan.time.missing"]'; (await until(() => q(row), 'the warning')).click(); await wait(400); await shot('varning', { show: row }); await shot('vagen-dit', { show: '[data-kindcheck-chosen]' });
        press('[data-kindcheck-mend="facts"]'); await until(() => q('dialog[open] [data-plan-facts]'), 'the plan\'s facts'); await wait(500); await shot('dialog');
        await set('dialog[open] [data-plan-fact="status"]', 'granskning'); await set('dialog[open] [data-plan-fact="datumLagakraft"]', '2026-02-30');
        press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => q('dialog[open] [data-plan-fact][error]'), 'the fields marked'); await shot('markta', { show: 'dialog[open] [data-plan-fact][error]' });
      } },
      { name: 'planexport-uppgifter', async run() {
        const ds = await s.plan(); await D.require('data/plan-edit').setFacts(ds.id, { status: 'laga kraft', handlingar: [{ roll: 'plankarta', namn: 'Plankartan', lank: 'https://example.org/plankarta.pdf' }], kvalitet: { korrigeradeGranser: 'false', kontrolleratPlaneringsunderlag: 'true' }, lagesbestamning: { metod: 'skannad', kartskala: '1000', dag: '2026-12-01' } });
        await s.mode('kontrollera', ds); const row = '[data-kindcheck-finding="kindcheck.plan.facts.missing"]'; (await until(() => q(row), 'what is missing')).click(); await wait(400); await shot('saknas', { show: row });
        press('[data-kindcheck-mend="facts"]'); await until(() => q('dialog[open] [data-plan-facts]'), 'the plan\'s facts'); await wait(500); await shot('dialog');
        for (const key of ['papers', 'quality', 'position']) { all('dialog[open] [data-plan-facts-more]').forEach((d) => { d.open = d.getAttribute('data-plan-facts-more') === key; }); await wait(300); await shot(key, { show: `dialog[open] [data-plan-facts-more="${key}"] dm-input` }); }
      } },
      { name: 'planrita-karta', async run() {
        const sheet = D.require('tests/fixtures/plan-sheet'); const io = D.require('io/import'); await s.app(); await D.ensure(['recipes', 'bearbeta', 'raster']);
        const pics = await io.runFiles([await sheet.file()], { format: 'images' }, 'Stadsplanekartan'); const base = await io.run(sheet.base(), {}, null, 'Fastigheter'); await s.listed(pics.id); await s.listed(base.id);
        const ds = await D.require('data/plan-new').createDetailed({ name: 'Stadsplan för kvarteret Provet', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumAntagande: '1965-05-01', datumLagakraft: '1965-06-10' }); await s.listed(ds.id);
        const pairs = sheet.pairs([[0, 0], [200, 0], [200, 150], [0, 150], [120, 75]]); pairs.forEach((p, i) => { p.e += [0.3, -0.2, 0.1, -0.2, 6][i]; p.n += [-0.2, 0.3, 0.2, -0.1, 1][i]; });
        const file = (await D.require('data/underlays').filesOf(await D.require('data/datasets').get(pics.id), 'image'))[0].name; const work = D.require('data/plan-work');
        const old = (id, kind, mark, original) => ({ id, kind, mark, original });
        await work.write(ds.id, { scans: [{ dataset: pics.id, kind: 'image', file, width: sheet.WIDTH, height: sheet.HEIGHT, crs: 3006, transform: 'helmert', scale: 1000, dpi: Math.round(sheet.DPI * 10) / 10, pairs, sigma: 1.6 }],
          provisions: [old('a', 'anvandning', 'B', 'Med B betecknat område får användas endast för bostadsändamål.'), old('b', 'egenskap', '', 'Med punktprickning betecknad mark får icke bebyggas.')] });
        await s.mode('bearbeta', ds); await until(() => q('.dm-plan-view[data-plan-layers-drawn]'), 'the map'); press(await until(() => q(`.dm-left [data-overlay-toggle="${base.id}"]`), 'the eye'));
        const step = async (id) => { const row = await until(() => q(`[data-plandig-step="${id}"] > .dm-list-item`), 'the step ' + id); if (row.getAttribute('aria-expanded') !== 'true') row.click(); await wait(300); };
        await step('sheet'); await shot('stegen', { show: '[data-plan-digitise]' }); press(await until(() => q('[data-plandig-sheet-open]'), 'the sheet\'s button'));
        await until(() => all('[data-plan-scan-point]').length === 5 && q('[data-plan-scan-sheet]')._dmSheet, 'the points'); await wait(900); await shot('punkter', { show: '[data-plan-scan-suspect]' });
        press('[data-plan-scan-add]'); await wait(300); await shot('peka'); press('[data-plan-scan-stop]'); await wait(200);
        const use = q('[data-plan-scan-use="4"]'); use.checked = false; use.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); press('[data-plan-scan-place]');
        await until(async () => { const n = await work.read(ds.id); return n.scans[0].raster && !q('[data-plan-scan-place]').hasAttribute('loading'); }, 'the sheet placed', 60000); press('[data-plan-scan-close]'); await until(() => !q('[data-plan-scan-sheet]') && q('.dm-plan-view[data-plan-layers-drawn]'), 'the map alone'); await wait(900); await shot('placerad');
        await step('provisions'); await shot('bestammelser', { show: '[data-plandig-provision]' }); press('[data-plandig-provision="a"] [data-plandig-p-edit]'); await until(() => q('[data-plandig-proposal]'), 'the proposals'); await wait(300); await shot('forslag');
        press('dialog[open] .dm-dialog-actions dm-button'); await wait(300); press('[data-plandig-provision="b"] [data-plandig-p-edit]'); await until(() => q('[data-plandig-dialog]'), 'the dialog'); const choice = q('[data-plandig="choice"]'); choice.value = 'older'; choice.dispatchEvent(new Event('change', { bubbles: true })); await until(() => q('[data-plandig-result]'), 'the interpretation provisions'); await shot('tolkning', { show: '[data-plandig="reason"]' });
      } },
      { name: 'plandigi-ytor', async run() {
        const sheet = D.require('tests/fixtures/plan-sheet'); const io = D.require('io/import'); await s.app(); await D.ensure(['recipes', 'bearbeta', 'raster', 'plan']); const scan = D.require('data/plan-scan');
        const pics = await io.runFiles([await sheet.file()], { format: 'images' }, 'Stadsplanekartan'); await s.listed(pics.id); const ds = await D.require('data/plan-new').createDetailed({ name: 'Stadsplan för kvarteret Provet', kommunkod: '1880', kind: 'older', typ: 'stadsplan', datumLagakraft: '1965-06-10' }); await s.listed(ds.id);
        const item = { dataset: pics.id, kind: 'image', file: (await D.require('data/underlays').filesOf(await D.require('data/datasets').get(pics.id), 'image'))[0].name }; const got = await scan.sheet(item); const pairs = sheet.pairs([[0, 0], [200, 0], [200, 150], [0, 150]]);
        const kept = await scan.keep(ds.id, Object.assign({}, item, { pairs, transform: 'helmert', scale: 1000, dpi: sheet.DPI }), got.canvas, scan.fit(pairs), 3006); await s.listed(kept.raster.id);
        const homes = (await D.require('data/plan-catalog').search('Bostäder', { typ: 'anvandning', current: true, limit: 50 })).find((e) => e.formulering === 'Bostäder'); await D.require('data/plan-work').write(ds.id, { provisions: [{ id: 'b', kind: 'anvandning', mark: 'B', original: 'Med B betecknat område får användas endast för bostadsändamål.', choice: 'current', entry: homes.uuid }] });
        await s.mode('bearbeta', ds); await until(() => q('.dm-plan-view[data-plan-layers-drawn]'), 'the map'); press(await until(() => q(`.dm-left [data-overlay-toggle="${kept.raster.id}"]`), 'the eye'));
        const row = await until(() => q('[data-plandig-step="find"] > .dm-list-item'), 'the step'); if (row.getAttribute('aria-expanded') !== 'true') row.click(); await wait(400); await shot('innan', { show: '[data-plan-proposals]' });
        press(await until(() => q('[data-planfind-run]'), 'the button')); await until(() => q('[data-planfind-one]'), 'the proposals', 60000); await wait(700); await shot('plangrans', { show: '[data-planfind-one]' });
        press('[data-planfind-approve]'); await until(() => q('[data-planfind-one="a1"]'), 'the next', 30000); await wait(900); const as = q('[data-planfind-as]'); as.value = 'b'; as.dispatchEvent(new Event('change', { bubbles: true })); await wait(400); await shot('yta', { show: '[data-planfind-one]' });
        press('[data-planfind-point]'); await wait(300); await shot('peka', { show: '[data-planfind-one]' });
        press('[data-plandig-step="review"] > .dm-list-item'); await until(() => q('[data-planreview-piece="done"]'), 'the piece of the original', 20000); await wait(500); await shot('granska', { show: '[data-planreview-one]' });
        press('[data-planreview-ok]'); await until(() => q('[data-planreview-type="provision"]'), 'the provision', 20000); await wait(500); await shot('granska-bestammelse', { show: '[data-planreview-one]' }); press('[data-planreview-point]'); await until(() => q('[data-planreview-page]') && q('[data-planreview-page]').width > 500, 'the page', 20000); await wait(300); await shot('granska-plats');
      } },
      { name: 'plandigi-lista', async run() {
        await s.app(); await D.ensure(['recipes', 'bearbeta', 'raster', 'plan']); const work = D.require('data/plan-work'); const sheet = D.require('tests/fixtures/plan-sheet'); const make = D.require('data/plan-new'); const plans = [];
        for (const [i, [namn, dag]] of [['Stadsplan för kvarteret Provet', '1950-01-10'], ['Stadsplan för kvarteret Lönnen', '1966-06-10'], ['Byggnadsplan för Norra Provby', '1974-03-01']].entries()) { const m = await make.createDetailed({ name: namn, beteckning: `P${i + 1}`, kommunkod: '1880', kind: 'older', typ: i < 2 ? 'stadsplan' : 'byggnadsplan', datumLagakraft: dag }); await s.listed(m.id); plans.push(m); }
        for (const i of [0, 1]) await D.require('data/plan-edit').addProvision(plans[i].id, { objekttyp: 'planomrade', geometry: { type: 'Polygon', coordinates: [sheet.ring(i * 80, 0, i * 80 + 100, 100).map(([e, n]) => sheet.lonLat(e, n))] } }); await work.write(plans[0].id, { reviewer: 'Granskaren', steps: { read: true }, provisions: [{ id: 'a', original: 'Med B betecknat område får användas endast för bostadsändamål.' }] });
        const table = await D.require('io/import').run(new File(['aktbet;popularnam;kategori;datum\nP11/1951;Kvarteret Eken;Stadsplan;1951-02-03\nP12/1962;Kvarteret Alen;Byggnadsplan;1962-04-05\nP13/1999;Kvarteret Asken;Detaljplan;1999-06-07\n'], 'planer.csv', { type: 'text/csv' }), { format: 'csv' }, null, 'Gällande planer'); await s.listed(table.id);
        await s.mode('bearbeta', await D.require('data/datasets').get(plans[0].id)); press(await until(() => q('[data-plandig-all]'), 'the button')); await until(() => q('[data-planlist-near]') && !q('[data-plan-queue] dm-progress'), 'the list', 30000); await wait(300); await shot('lista');
        press('[data-planlist-from]'); await until(() => q('[data-planlist-table]'), 'the tables'); const pick = q('[data-planlist-table]'); pick.value = table.id; pick.dispatchEvent(new Event('change', { bubbles: true })); await until(() => q('[data-planlist-row]'), 'the rows'); await wait(300); await shot('tabell', { show: '[data-planlist-make]' });
      } },
      { name: 'opdigi-snedstreck', async run() {
        const map = D.require('tests/fixtures/colour-map'); await s.app(); await D.ensure(['recipes', 'bearbeta', 'raster', 'plan']); const op = D.require('data/op-digitise'); const has = D.require('data/datasets');
        const pic = await map.raster('Översiktsplanekarta 1985', true); await s.listed(pic.id); const ds = await D.require('data/plan-new').create({ name: 'Översiktsplan 1985', kommunkod: '1880', boundary: false }); await s.listed(ds.id);
        const place = op.placeOf({ width: map.WIDTH, height: map.HEIGHT, bounds: map.BOUNDS }); const box = ([w, n, e, z]) => ({ type: 'Polygon', coordinates: [[[w, n], [w, z], [e, z], [e, n], [w, n]].map(place.toGround)] });
        await D.require('data/plan-edit').addArea(ds.id, { tema: 'plangeometri', innehallstyp: 'Plangeometri', geometry: box([20, 20, 890, 600]) }); const [m] = op.maps([await has.get(pic.id)], null); const got = await op.pick(m, place.toGround(map.HATCH.at));
        await op.keepLegend(ds.id, m, [{ id: 'housing', colour: map.COLOURS.housing, at: place.toGround(map.LEGEND.housing), heading: 'Bostäder', tema: 'markochvattenanvandning', typ: 'Bostadsbebyggelse' }, { id: 'res', colour: got.colour, hatch: got.hatch, at: place.toGround(map.HATCH.at), heading: 'Utredningsområde', tema: 'markochvattenanvandning', typ: 'Verksamheter' }]);
        const step = async (id) => { const row = await until(() => q(`[data-opdigi-step="${id}"] > .dm-list-item`), 'the step ' + id, 20000); if (row.getAttribute('aria-expanded') !== 'true') row.click(); await wait(400); };
        await s.mode('bearbeta', ds); await until(() => q('.dm-plan-view[data-plan-layers-drawn]'), 'the map'); press(await until(() => q(`.dm-left [data-overlay-toggle="${pic.id}"]`), 'the eye')); await wait(900);
        await step('legend'); await shot('teckenforklaring', { show: '[data-opdigi-step="legend"]' });
        await step('find'); press('[data-opdigi-run]'); await until(() => q('[data-opdigi-one]'), 'the areas', 60000); await wait(700); await shot('forslag', { show: '[data-opdigi-one]' });
      } },
      { name: 'opdigi-steg', async run() {
        const map = D.require('tests/fixtures/colour-map'); await s.app(); await D.ensure(['recipes', 'bearbeta', 'raster', 'plan']); const op = D.require('data/op-digitise'); const edit = D.require('data/plan-edit');
        const pic = await map.raster('Översiktsplanekarta 1992'); await s.listed(pic.id); const ds = await D.require('data/plan-new').create({ name: 'Översiktsplan 1992', kommunkod: '1880', boundary: false }); await s.listed(ds.id);
        const place = op.placeOf({ width: map.WIDTH, height: map.HEIGHT, bounds: map.BOUNDS }); const box = ([w, n, e, z]) => ({ type: 'Polygon', coordinates: [[[w, n], [w, z], [e, z], [e, n], [w, n]].map(place.toGround)] });
        await edit.setFacts(ds.id, { digitaltUrsprung: false, status: 'Antagen', datumPlanhandelse: '1992-05-04' }); await edit.addArea(ds.id, { tema: 'plangeometri', innehallstyp: 'Plangeometri', geometry: box([40, 40, 760, 440]) });
        const step = async (id) => { const row = await until(() => q(`[data-opdigi-step="${id}"] > .dm-list-item`), 'the step ' + id, 20000); if (row.getAttribute('aria-expanded') !== 'true') row.click(); await wait(400); };
        await s.mode('bearbeta', ds); await until(() => q('.dm-plan-view[data-plan-layers-drawn]'), 'the map'); press(await until(() => q(`.dm-left [data-overlay-toggle="${pic.id}"]`), 'the eye')); await wait(900);
        await step('papers'); await shot('uppgifter', { show: '[data-op-digitise]' });
        await step('sheet'); const which = q('[data-opdigi="map"]'); which.value = which.options.find((o) => o.value).value; which.dispatchEvent(new Event('change', { bubbles: true })); await step('legend'); await shot('teckenforklaring-tom', { show: '[data-opdigi-step="legend"]' });
        const pointed = D.require('tests/ol-helpers');
        press('[data-opdigi-point]'); await until(() => q('[data-planfind-hint]'), 'the hint'); await wait(600); await pointed.clickAt({ get handle() { return /** @type {any} */ (q('.dm-plan-view'))._dmPlan; } }, place.toGround(map.LEGEND.housing)); await until(() => q('[data-opdigi-dialog]'), 'the dialog', 20000);
        const what = q('[data-opdigi="what"]'); q('[data-opdigi="heading"]').value = 'Bostäder, befintliga'; what.value = 'markochvattenanvandning'; what.dispatchEvent(new Event('change', { bubbles: true })); await until(() => (q('[data-opdigi="type"]').options || []).length > 3, 'the types'); q('[data-opdigi="type"]').value = 'Bostadsbebyggelse'; await wait(300); await shot('fargen');
        q('dialog[open]').close(); const [m] = op.maps([await D.require('data/datasets').get(pic.id)], null); const says = { forest: ['Skog', 'Skogsbruk'], housing: ['Bostäder, befintliga', 'Bostadsbebyggelse'], work: ['Arbetsområde', 'Verksamheter'] };
        await op.keepLegend(ds.id, m, Object.keys(map.COLOURS).map((id) => ({ id, colour: map.COLOURS[id], at: place.toGround(map.LEGEND[id]), heading: says[id] ? says[id][0] : 'Sjö', skip: !says[id], tema: 'markochvattenanvandning', typ: says[id] ? says[id][1] : '' })));
        await s.mode('hantera'); await s.mode('bearbeta', ds); await until(() => q('.dm-plan-view[data-plan-layers-drawn]'), 'the map again'); await step('legend'); await shot('teckenforklaring', { show: '[data-opdigi-step="legend"]' });
        await step('find'); press('[data-opdigi-run]'); await until(() => q('[data-opdigi-one]'), 'the areas', 60000); await wait(700); await shot('forslag', { show: '[data-opdigi-one]' });
        press('[data-opdigi-approve]'); await until(() => /1 godk|1 appr|1 freig/.test((q('[data-opdigi-count]') || { textContent: '' }).textContent), 'approved', 30000); await wait(900); await shot('nasta', { show: '[data-opdigi-one]' });
        const doc = await D.require('io/import').runFiles([new File([['# Bostäder, befintliga', 'Husen byggdes på 1960-talet och kompletteras i lucktomterna.', '# Skog', 'Skogen brukas och är öppen för friluftsliv.', '# Arbetsområde', 'Verkstäder och lager med plats för fler.', '# Trafik', 'Vägen byggs om.'].join('\n\n')], 'op-1992.md')], { format: 'documents' }, 'Planens text'); await s.listed(doc.id);
        await op.keepFrame(ds.id, m, [[20, 480], [880, 20]].map(place.toGround)); await op.keepUncertainty(ds.id, m, 25); const text = D.require('data/op-text'); await s.mode('hantera'); await s.mode('bearbeta', ds); await until(() => q('.dm-plan-view[data-plan-layers-drawn]'), 'the map once more');
        await step('legend'); await shot('kartbilden', { show: '[data-opdigi-frame]' }); await step('text'); press(await until(() => q('[data-opdigi-text-read]'), 'the text')); await until(() => q('[data-opdigi-sections]'), 'the sections'); await wait(300); await shot('avsnitt'); q('dialog[open]').close();
        await text.take(ds.id, 'op-1992.md', (await text.read(doc.id))[0].sections, 'Beskrivning'); await s.mode('hantera'); await s.mode('bearbeta', ds); await until(() => q('.dm-plan-view[data-plan-layers-drawn]'), 'the map with the text'); await step('links'); await until(() => q('[data-opdigi-link]'), 'the link', 20000); await wait(500); await shot('koppling', { show: '[data-opdigi-link]' });
        await step('describe'); press('[data-opdigi-describe-write]'); await until(() => q('[data-opdigi="how"]'), 'the description'); await wait(300); await shot('beskrivning'); q('dialog[open]').close(); await step('review'); await until(() => q('[data-opdigi-review]'), 'the review'); await wait(500); await shot('granskning', { show: '[data-opdigi-review]' });
        await step('result'); await shot('tva-resultat', { show: '[data-opdigi-step="result"]' });
      } },
      { name: 'opdigi-fakta', async run() {
        await s.app(); await D.ensure(['recipes', 'bearbeta', 'plan']); const edit = D.require('data/plan-edit'); const box = (x, y, w, d) => ({ type: 'Polygon', coordinates: [[[x, y], [x, y + d], [x + w, y + d], [x + w, y], [x, y]]] });
        const ds = await D.require('data/plan-new').create({ name: 'Översiktsplan för Kvarnen', kommunkod: '1880', boundary: false }); await s.listed(ds.id);
        await edit.setFacts(ds.id, { status: 'Klar för granskning', datumPlanhandelse: '2026-12-01', underlag: [{ typ: 'Miljökonsekvensbeskrivning', dokument: [{ namn: 'MKB', lank: 'https://kommun.example/mkb.pdf', tidsstampel: '2026-10-01' }] }] });
        await edit.addArea(ds.id, { tema: 'plangeometri', innehallstyp: 'Plangeometri', geometry: box(15.2, 59.27, 0.02, 0.02) }); await edit.addArea(ds.id, { tema: 'markochvattenanvandning', innehallstyp: 'Bostadsbebyggelse', namn: 'Kvarnbacken', geometry: box(15.202, 59.272, 0.008, 0.008) }); const ri = await edit.addArea(ds.id, { tema: 'riksintressen', innehallstyp: 'Naturvård', namn: 'Ådalen', geometry: box(15.212, 59.28, 0.006, 0.006) });
        await s.mode('bearbeta', ds); await until(() => q('.dm-plan-view[data-plan-layers-drawn]'), 'the map'); press(await until(() => q('.dm-right [data-plan-facts-edit]'), 'the facts')); await until(() => q('dialog[open] [data-plan-facts]'), 'the dialog'); await wait(500); await shot('dialogen');
        press('dialog[open] [data-plan-underlag-add]'); await wait(300); await shot('underlag', { show: 'dialog[open] [data-plan-underlag-add]' }); q('dialog[open] [data-plan-facts-more]').open = true; await wait(300); await shot('fler', { show: 'dialog[open] [data-plan-fact="beslutandeOrgnr"]' }); q('dialog[open]').close();
        press('[data-plan-draw-mode]'); await until(() => q('[data-plan-edit-bar]') && q('.dm-plan-view[data-plan-layers-drawn]'), 'the plan in Rita', 30000); await wait(900); const row = (await D.require('data/datasets').allRows(ds.id)).length; if (row !== 3) throw new Error('rows: ' + row);
        const view = /** @type {any} */ (q('.dm-plan-view'))._dmPlan; await D.require('tests/ol-helpers').clickAt({ el: q('.dm-plan-view'), handle: view }, [15.215, 59.283]); await until(() => q(`[data-plan-area-edit="${ri}"]`), 'the area'); all('[data-plan-area-edit] details').forEach((d) => { d.open = true; }); await wait(400); await shot('ytans-falt', { show: '[data-plan-area-ri-link]' });
        await s.mode('kontrollera', ds); await until(() => q('[data-kontrollera-kind]'), 'the checks', 30000); await wait(1200); await shot('kontrollera', { show: '[data-card="kind-rules"]' });
      } },
      { name: 'natt-dxf-farger', async run() {
        const line = (c, y) => [0, 'LINE', 8, 'Linjer', 62, c, 10, 0, 20, y, 11, 40, 21, y, 0, 'TEXT', 8, 'Texter', 62, c, 10, 42, 20, y, 40, 1.5, 1, 'Färg ' + c];
        const text = [0, 'SECTION', 2, 'ENTITIES', [1, 2, 3, 4, 5, 6, 7, 8, 18, 178, 250, 254].map((c, i) => line(c, i * 3)), 0, 'ENDSEC', 0, 'EOF'].flat(Infinity).join('\r\n') + '\r\n';
        await s.app(); const ds = await D.require('io/import').run(new File([text], 'farger.dxf'), { format: 'model' }, null, 'Färgprov'); await s.listed(ds.id);
        await s.mode('bearbeta', ds); await until(() => q('.dm-dxf-svg'), 'the drawing'); await shot('ritning'); await s.mode('hantera', ds); await shot('miniatyr');
      } },
      { name: 'natt-forteckning', async run() {
        const ds = await s.model(furnished(), 'Kvarnen A-modell'); D.shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'schedule' } }); await D.shell.activate('analysera');
        const editor = await until(() => { const x = q('[data-schedule-definition]'); return q('[data-model-result="schedule"]') && x && x.cm && x; }, 'the schedule', 60000); await shot('dorrar');
        editor.value = JSON.stringify({ name: 'Golvsocklar', applicability: [{ entity: { name: 'IFCCOVERING', predefinedType: 'SKIRTINGBOARD' } }], columns: [['namn', 'Namn', 'Name'], ['vaning', 'Våning', 'storey.Name'], ['rum', 'Rum', 'room.Name']].map(([Identifier, Name, path]) => ({ Identifier, Name, path })), sortBy: ['namn'] }, null, 2);
        press('[data-schedule-run]'); await until(() => q('[data-model-result="schedule"]').textContent.includes('Sockellist 1'), 'the boards'); await shot('golvsocklar');
      } },
      { name: 'natt-mobelkontroll', async run() {
        const ds = await s.model(furnished(), 'Kvarnen A-modell'); await s.mode('kontrollera', ds, 'furniture'); press(await until(() => q('[data-furniture-run]'), 'Möbelkontroll')); await until(() => q('[data-furniture-counts]'), 'the answer', 60000); await shot('svar', { show: '[data-card="furniture"]' });
        const row = q('[data-furniture-check]'); if (row) { press(row.querySelector('summary, .dm-collapsible-head') || row); await wait(300); await shot('fynd', { show: '[data-furniture-check]' }); }
      } },
      { name: 'loggbok', async run() {
        const ds = await s.model(D.require('tests/fixtures/logbook').ifcText(), 'Kvarnen A-modell'); const plan = D.require('data/control-plan');
        const point = await plan.add(ds.id, { title: 'Tätskikt i badrum', requirement: 'Tätskiktet är obrutet vid golvbrunn', who: 'Kontrollansvarig' }); await plan.addVerification(ds.id, point.guid, { result: 'pass', who: 'Kontrollansvarig', date: '2026-12-20' });
        D.require('platform/files').download = () => {}; await s.mode('dela', ds); await shot('dela', { show: '[data-logbook-open]' }); press(await until(() => q('[data-logbook-open]'), 'Byggnadens loggbok'));
        await until(() => q('dialog[open] [data-logbook-missing]'), 'what is missing', 60000); await shot('dialog'); await shot('innehall', { show: 'dialog[open] [data-logbook-model]' });
        // Last year's logbook, with one product less and a wall that has gone since.
        const book = D.require('analysis/logbook'); const old = book.dataOf(book.build(await book.gather(ds.id), { name: 'Kvarnen', date: '2025-12-01' })); old.products = old.products.slice(1); old.elements = old.elements.slice(1).concat(Object.assign({}, old.elements[0], { guid: '0Borta' }));
        const give = new DataTransfer(); give.items.add(new File([JSON.stringify(old)], 'loggbok.json')); const picker = q('dialog[open] [data-logbook-earlier-file]'); picker.files = give.files; picker.dispatchEvent(new Event('change')); await until(() => q('dialog[open] [data-logbook-earlier]'), 'the earlier logbook'); await shot('tidigare', { show: 'dialog[open] [data-logbook-earlier]' });
        const next = () => { const all = Array.from(document.querySelectorAll('dialog[open] .dm-dialog-actions dm-button')); press(all[all.length - 1]); };
        for (let i = 0; i < 5 && !q('dialog[open] [data-logbook-made]'); i++) { const was = q('dialog[open]'); for (const x of Array.from(document.querySelectorAll('dialog[open] [data-review-ifc]'))) { /** @type {any} */ (x).value = 'keep'; x.dispatchEvent(new Event('change')); } next(); await until(() => q('dialog[open] [data-logbook-made]') || (q('dialog[open]') && q('dialog[open]') !== was), 'the next step', 60000); if (!q('dialog[open] [data-logbook-made]')) await shot('granskning-' + (i + 1)); }
        await shot('klar');
        const logbook = D.require('analysis/logbook'); const report = D.require('docgen/logbook-report'); const L = logbook.build(await logbook.gather(ds.id), { name: 'Kvarnen', date: '2026-12-23', points: await plan.list(ds.id) });
        press('dialog[open] .dm-dialog-actions dm-button'); const frame = /** @type {HTMLIFrameElement} */ (document.createElement('iframe')); Object.assign(frame.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', zIndex: '9999', background: '#fff', border: '0' }); frame.srcdoc = await (await report.toBlob(L, 'html')).text(); document.body.append(frame); await wait(800); await shot('dokument');
        /** @type {any} */ (frame.contentWindow).scrollTo(0, 900); await shot('dokument-ner');
      } },
      { name: 'natt-kontrollplan', async run() {
        const ds = await s.house(); await s.mode('kontrollera', ds, 'control-plan'); await until(() => q('[data-control-facts-edit]'), 'Kontrollplan');
        await D.require('data/control-plan').add(ds.id, { title: 'Tätskikt i badrum', requirement: 'Tätskiktet är obrutet vid golvbrunn och rörgenomföringar', who: 'Kontrollansvarig', stage: 'Före plattsättning', method: 'visual', documentation: 'photo', due: '2026-12-01', properties: [3] });
        await s.mode('hantera', ds); await s.mode('kontrollera', ds, 'control-plan'); await until(() => q('[data-control-edit]'), 'the point'); await shot('kort', { show: '[data-control-point]' });
        press('[data-control-edit]'); await until(() => q('dialog[open] [data-control-dialog]'), 'Ändra'); await shot('andra'); press('dialog[open] .dm-dialog-actions dm-button'); await until(() => !q('dialog[open]'), 'the dialog closed');
        press('[data-control-facts-edit]'); await until(() => q('dialog[open] [data-control-people]'), 'the plan\'s facts'); await shot('uppgifter');
      } },
      // The later half of the night: lines and what follows them, lists of the domains, the AI's script, a send that stops, letters of the committee,
      // faces of a linked file, map layers on the ground, a measure that cannot be read, and inspections with their photos.
      { name: 'natt2-linje', async run() {
        await s.draw(await s.model(D.require('tests/fixtures/drawing-house').ifcText({}).replace("(('IFC4'))", "(('IFC4X3_ADD2'))"), 'Kvarnen med väg')); await storey(); const form = '.dm-right [data-model-tools-build]';
        const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; view.map.getView().setCenter([8, 6]); view.map.getView().setResolution(view.map.getView().getResolution() * 3.5); view.map.renderSync(); await wait(300);
        await s.menu('build', 'alignment'); await set('[data-model-tools-build="alignment.radius"]', '12'); await clicks([[-14, -5], [14, -5]]); await hover([26, 12]); await shot('ritas', { show: form });
        await clicks([[26, 12], [26, 12]]); await until(() => q('dialog[open] [data-line-form]'), 'the line\'s dialog'); await shot('dialog');
        press('[data-line-start="profile"]'); await wait(300); await set('[data-line-cell="profile.height.1"]', '1'); await shot('profil', { show: '[data-line-part="profile"]' });
        press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => !q('dialog[open]'), 'the line saved'); await wait(500);
        await s.menu('build', 'sweep'); await clicks([[-10, -5]]); await hover([16, -4]); await shot('ral-svepas', { show: form }); await clicks([[16, -4]]); await wait(500); await shot('ral-svept', { show: form });
        await set('[data-model-tools-build="sweep.kind"]', 'noise'); await clicks([[-10, -5]]); await hover([16, -4]); await shot('bullerskarm-svepas', { show: form }); await clicks([[16, -4]]); await wait(500); await shot('bullerskarm-svept', { show: form });
      } },
      // A corner without a radius in a line drawn by clicking (P-1761): the space bar, the angle at the pointer and the field.
      { name: 'linje-horn', async run() {
        await s.draw(await s.model(D.require('tests/fixtures/drawing-house').ifcText({}).replace("(('IFC4'))", "(('IFC4X3_ADD2'))"), 'Kvarnen med gångväg')); await storey(); const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; view.map.getView().setCenter([8, 6]); view.map.getView().setResolution(view.map.getView().getResolution() * 3.5); view.map.renderSync(); await wait(300);
        await s.menu('build', 'alignment'); await set('[data-model-tools-build="alignment.radius"]', '6'); await clicks([[-14, -5], [14, -5]]); await hover([20, 12]); await set('[data-model-tools-build="alignment.meet"]', 'corner'); await hover([20, 12]); await shot('ritas', { show: '.dm-right [data-model-tools-build]' });
        await clicks([[20, 12]]); await set('[data-model-tools-build="alignment.meet"]', 'curve'); await clicks([[34, 12], [34, 12]]); await until(() => q('dialog[open] [data-line-form]'), 'the line\'s dialog'); await shot('dialog');
        press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => !q('dialog[open]'), 'the line saved'); await wait(500); await shot('ritad');
      } },
      // Lines out of a LandXML file and back into one (P-1090): the dialog, the line in the plan, and what a model's file will hold.
      { name: 'landxml-hamta', async run() {
        const road = D.require('tests/fixtures/landxml-road'); const more = '<Alignment name="Cykelväg" length="20" staStart="0"><CoordGeom><Line><Start>6580000 674000</Start><End>6580000 674010</End></Line><Line><Start>6580000 674010</Start><End>6580010 674010</End></Line></CoordGeom></Alignment>';
        await s.draw(await s.model(D.require('tests/fixtures/drawing-house').ifcText({ map: [674000, 6580000] }).replace("(('IFC4'))", "(('IFC4X3_ADD2'))"), 'Kvarnen med väg')); await storey(); await s.menu('build', 'alignment');
        const input = await until(() => q('[data-landxml-input]'), 'Hämta ur LandXML'); await shot('knappen', { show: '.dm-right [data-model-tools-build="alignment.landxml"]' }); const data = new DataTransfer(); data.items.add(new File([road.text({ more })], 'vag.xml')); input.files = data.files; input.dispatchEvent(new Event('change', { bubbles: true }));
        await until(() => q('dialog[open] [data-landxml-line]'), 'the lines of the file'); await shot('dialog'); press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => !q('dialog[open]'), 'the lines taken'); await wait(500);
        const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey.map; view.getView().setCenter([240, 150]); view.getView().setResolution(0.8); view.renderSync(); await wait(300); await shot('linjen', { show: '.dm-right [data-ai-changes]' });
      } },
      { name: 'landxml-exportera', async run() {
        const text = D.require('tests/fixtures/road-fixture').text(0).replace(/ENDSEC;\s*END-ISO/, "#9001=IFCPROJECTEDCRS('EPSG:3006','SWEREF 99 TM','SWEREF99','RH 2000',$,$,$);\n#9002=IFCMAPCONVERSION(#11,#9001,674000.,6580000.,40.,0.8,0.6,1.);\n$&");
        const ds = await s.model(text, 'Infarten'); await s.mode('exportera', ds); const sel = await until(() => all('.dm-center dm-select').find((x) => x.options.some((o) => o.value === 'model-landxml')), 'the formats'); sel.value = 'model-landxml'; sel.dispatchEvent(new Event('change', { bubbles: true }));
        await until(() => q('[data-landxml-list] [data-landxml-line]'), 'the lines', 60000); await wait(300); await shot('listan', { show: '[data-landxml-list]' });
      } },
      { name: 'natt2-sockel-langs-bage', async run() {
        const form = '.dm-right [data-model-tools-build], .dm-right [data-model-tools-panel]'; await s.draw(await s.drawn({ style: true, arc: true })); await storey();
        const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; view.map.getView().setCenter([14.5, 1.5]); view.map.getView().setResolution(view.map.getView().getResolution() * 0.5); view.map.renderSync(); await wait(300);
        await s.menu('build', 'trim'); await clicks([[15.95, 0]]); await hover([13, 2.95]); await shot('ritas', { show: form }); await clicks([[13, 2.95], [13, 2.95]]); await wait(500); await shot('ritad', { show: form });
      } },
      // A road in layers and the ground formed after it, before and after Godkänn; the core's file is made beforehand, so no Python runs.
      { name: 'terrang-vag', async run() {
        const road = D.require('tests/fixtures/road-fixture'); const form = '[data-model-tools-build="sweep.kind"]'; const { bridge } = await D.ensure(['engines'], () => D.require('data/python-bridge'));
        await s.draw(await s.model(road.text(0), 'Infarten till Kvarnen')); await shot('marken'); await storey();
        await s.menu('build', 'sweep'); await set(form, 'road'); await until(() => q('[data-model-tools-build="sweep.grade"]'), 'Forma terrängen'); await shot('valen', { show: form });
        press('[data-model-tools-build="sweep.masses"]'); await until(() => q('[data-model-tools-build="sweep.masses.sum"]'), 'the masses', 60000); await shot('schakt', { show: '[data-model-tools-build="sweep.volumes"]' });
        press('[data-model-tools-build="sweep.whole"]'); await wait(800); press('[data-model-tools-build="sweep.grade"]'); await until(() => q('[data-ai-preview]') && !q('[data-ai-preview]').disabled, 'the steps'); await wait(800); await shot('stegen', { show: '[data-ai-preview]' });
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:3d' } })); await wait(1200); await shot('stegen-3d');
        const real = bridge.runIfcChangeset; const was = bridge.state; bridge.state = 'ready';
        bridge.runIfcChangeset = async (changes) => ({ bytes: new TextEncoder().encode(road.text(2)), info: { elements: 5, entities: 60, file: 'vagen.ifc', operations: changes.length, created: s.ids(road.text(1), 'IFCCOURSE').map((id) => ({ id, ifc_class: 'IfcCourse' })), changed: [{ id: 30, ifc_class: 'IfcGeographicElement' }], deleted: [], findings: [], errors: 0 }, log: [] });
        try {
          press('[data-ai-preview]'); await until(() => q('[data-ai-approve]') && !q('[data-ai-approve]').disabled, 'the preview', 60000); await wait(1500); await shot('forhandsvisning-3d');
          press('[data-ai-approve]'); await wait(800); if (q('dialog[open] dm-button[variant="danger"]')) press('dialog[open] dm-button[variant="danger"]');
          await until(() => !q('[data-ai-approve]') && q('[data-model-frame] .dm-model-host canvas') && !q('.dm-model-still, .dm-model-loading'), 'the new version', 60000); await wait(1500); await shot('godkand-3d');
        } finally { bridge.runIfcChangeset = real; bridge.state = was; }
        await storey(); await shot('godkand-2d');
      } },
      // A small house drawn through the interface, before and after its approval, as a plan drawing (G6, G13, G17, G27, G29).
      { name: 'planvy-hus', async run() {
        const house = D.require('tests/fixtures/plan-house'); const { bridge } = await D.ensure(['engines'], () => D.require('data/python-bridge'));
        await s.draw(await s.model(house.start, 'Stugan')); await storey(); const view = () => q('[data-model-plan] .dm-model-plan-map')._dmStorey;
        const near = async () => { view().map.getView().setCenter([4.5, 3]); view().map.getView().setResolution(Math.max(0.014, 11 / q('[data-model-plan]').clientWidth)); view().map.renderSync(); await wait(300); };
        await near(); await shot('tom'); await s.menu('build', 'wall'); await clicks([[0, 0], [8, 0], [8, 6], [0, 6], [0, 0], [3, 0], [3, 6]]); await shot('vaggar'); await s.menu('build', 'wall');
        await s.menu('build', 'door'); await clicks([[1.5, 0], [3, 2.5]]); await s.menu('build', 'window'); await clicks([[5.6, 0]]); await s.menu('build', 'window'); await near(); await shot('dorrar-fonster');
        await s.menu('modify', 'move'); await clicks([[8, 3], [8, 3], [9, 3]]); await wait(400); await near(); await shot('vagg-flyttad', { show: '[data-model-tools-follow]' }); await s.menu('modify', 'move');
        await s.menu('build', 'space'); await clicks([[1.5, 4], [6, 4]]); await s.menu('build', 'space');
        await s.menu('build', 'roof'); await clicks([[-0.1, -0.1], [9.1, -0.1], [9.1, 6.1], [-0.1, 6.1], [-0.1, -0.1]]); await until(() => q('[data-model-tools-gables]'), 'the gable walls offered'); await near(); await shot('tak-gavlar', { show: '[data-model-tools-gables]' });
        press('[data-model-tools-gables]'); await wait(500); await near(); await shot('fore-2d');
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:3d' } })); await wait(1200); await shot('fore-3d');
        const real = bridge.runIfcChangeset; const was = bridge.state; bridge.state = 'ready';
        bridge.runIfcChangeset = async (changes) => ({ bytes: new TextEncoder().encode(house.house), info: { elements: 12, entities: 900, file: 'stugan.ifc', operations: changes.length, created: ['IFCWALL', 'IFCDOOR', 'IFCWINDOW', 'IFCSPACE', 'IFCROOF', 'IFCSLAB'].flatMap((c) => s.ids(house.house, c).map((id) => ({ id, ifc_class: c }))), changed: [], deleted: [], notes: [] }, findings: [], errors: 0 });
        try {
          press('[data-ai-preview]'); await until(() => q('[data-ai-approve]') && !q('[data-ai-approve]').disabled, 'the preview', 60000); await wait(1500);
          press('[data-ai-approve]'); await wait(800); if (q('dialog[open] dm-button[variant="danger"]')) press('dialog[open] dm-button[variant="danger"]');
          await until(() => !q('[data-ai-approve]') && q('[data-model-frame] .dm-model-host canvas') && !q('.dm-model-still, .dm-model-loading'), 'the new version', 60000); await wait(1500); await shot('godkand-3d');
        } finally { bridge.runIfcChangeset = real; bridge.state = was; }
        await storey(); await near(); await shot('godkand-2d');
      } },
      // The pictures of the README (docs/images/readme-*): a federated scene in 3D and beside its plan, a made-up detailed plan, and a map of Sweden's counties, in three languages.
      ...['sv', 'en', 'de'].map((lang) => ({ name: 'readme-' + lang, async run() {
        const i18n = D.require('ui/i18n'); await i18n.loadLanguage(lang); i18n.setLanguage(lang); const say = (...words) => words[['sv', 'en', 'de'].indexOf(lang)];
        // buildingSMART's Simple-Scene as one federated model (presets.js sampleSets). Six of its parts do not ship with the app: tests/scene-parts.js, made for the pictures and not in main, has them.
        await s.app(); await D.assets.loadScript((globalThis.DATASPATIUM_BASE || '') + 'tests/scene-parts.js').catch(() => {}); const parts = /** @type {any} */ (globalThis).SCENE_PARTS || {}; const importer = D.require('io/import');
        const set = D.require('presets').sampleSets.find((/** @type {any} */ x) => x.id === 'simple-scene-all'); const scene = /** @type {any[]} */ ([]);
        for (const id of [set.host, ...set.links]) {
          const post = D.require('presets').sampleModels.find((/** @type {any} */ x) => x.id === id); const part = post.remote ? parts[post.remote.fileName.replace('.ifc', '')] : null; if (post.remote && !part) { state.errors.push('no ' + id); continue; }
          const bytes = part ? Uint8Array.from(atob(part), (c) => c.charCodeAt(0)) : await D.assets.load(post.asset); scene.push(await importer.run(new File([bytes], id + '.ifc'), { format: 'model' }, null, i18n.t(post.nameKey).replace(/ \(IFC4X3\)$/, '')));
        }
        await (await D.ensure(['draw'], () => D.require('data/model-links'))).write(scene[0].id, scene.slice(1).map((d) => d.id)); await s.listed(scene[0].id); await s.draw(scene[0]);
        await until(() => !q('.dm-model-still, .dm-model-loading'), 'the linked models drawn', 90000); await wait(6000);
        // The model fills its picture: the inspector closed, and nearer in steps to choose among.
        const pane = async () => { q('[data-panel-toggle="right"]').click(); await wait(900); }; const near = async (n) => { for (let i = 0; i < n; i++) { q('.dm-toolrow dm-view-bar').actions.zoomIn(); await wait(250); } await wait(900); };
        await pane(); await shot('scen'); await near(2); await shot('scen-nara'); await near(1); await shot('scen-narmare');
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:both' } })); await until(() => { const x = q('[data-model-plan] .dm-model-plan-map'); return x && x._dmStorey; }, 'the plan beside', 60000); await wait(4000); await shot('bredvid');
        const plan = await D.ensure(['plan'], () => D.require('data/plan')); const datasets = D.require('data/datasets');
        // Metres from the corner of the quarter, as longitude and latitude.
        const area = (...at) => JSON.stringify({ type: 'Polygon', coordinates: [[...at, at[0]].map(([x, y]) => [Number((15.2 + x / 56900).toFixed(7)), Number((59.27 + y / 111400).toFixed(7))])] });
        const use = (id, mark, words, geometry, form = 'Kvartersmark') => ({ objektid: id, objekttyp: 'anvandning', beteckning: mark, formulering: words, anvandningsform: form, geometri: geometry });
        const rule = (id, mark, words, geometry, more = {}) => Object.assign({ objektid: id, objekttyp: 'egenskap', beteckning: mark, formulering: words, geometri: geometry }, more);
        const height = { kategori: 'Höjd på byggnadsverk', underkategori: 'Högsta höjd på byggnadsverk', vardetyp: 'max', enhet: 'meter' }; const bare = { kategori: 'Begränsning av markens bebyggande' };
        const rows = [{ objektid: 'dp', objekttyp: 'planomrade', beteckning: 'DP 1', geometri: area([0, 0], [250, 0], [262, 60], [255, 170], [120, 186], [0, 170]) },
          use('b1', 'B', 'Bostäder', area([0, 0], [110, 0], [110, 72], [0, 72])), use('b2', 'B', 'Bostäder', area([0, 86], [110, 86], [110, 184.7], [0, 170])), use('s', 'S', 'Skola', area([124, 86], [260.1, 86], [255, 170], [124, 185.5])),
          use('g', 'GATA', 'Gata', area([110, 0], [124, 0], [124, 72], [261.3, 72], [260.1, 86], [124, 86], [124, 185.5], [120, 186], [110, 184.7], [110, 86], [0, 86], [0, 72], [110, 72]), 'Allmän plats'), use('n', 'PARK', 'Park', area([124, 0], [250, 0], [262, 60], [261.3, 72], [124, 72]), 'Allmän plats'),
          rule('h1', 'h1', 'Högsta nockhöjd är 9 meter', area([6, 6], [104, 6], [104, 66], [6, 66]), Object.assign({ varde: '9' }, height)), rule('h2', 'h1', 'Högsta nockhöjd är 12 meter', area([6, 92], [104, 92], [104, 176], [6, 164]), Object.assign({ varde: '12' }, height)), rule('h3', 'h1', 'Högsta nockhöjd är 14 meter', area([132, 94], [250, 94], [247, 162], [132, 176]), Object.assign({ varde: '14' }, height)),
          rule('p1', '', 'Marken får inte förses med byggnad', area([0, 0], [110, 0], [110, 6], [0, 6]), bare), rule('p2', '', 'Marken får inte förses med byggnad', area([0, 86], [110, 86], [110, 92], [0, 92]), bare)];
        const made = await datasets.create({ name: say('Detaljplan för Kvarnen', 'Detailed plan for Kvarnen', 'Bebauungsplan Kvarnen'), kind: 'plan', columns: plan.DP_COLUMNS, rows: plan.toRows(rows.map((r, i) => Object.assign({}, r, { ordning: i })), plan.DP_COLUMNS) });
        const held = await datasets.ensureOpen(made.id); held.meta.plan = Object.assign({}, held.meta.plan, { slag: 'detaljplan', beteckning: 'DP 1', namn: made.name, crs: 'EPSG:3006', status: say('samråd', 'consultation', 'Beteiligung') }); await held.engine.run('insert or replace into _meta (key, value) values (?, ?)', ['plan', JSON.stringify(held.meta.plan)]); await datasets.save(made.id);
        D.shell.store.set({ datasets: await datasets.list('all') }); await s.mode('bearbeta', made); await until(() => q('.dm-center .ol-viewport canvas'), 'the plan drawn', 30000); await wait(1500); document.querySelectorAll('.dm-toast').forEach((el) => el.remove()); await shot('plan'); await pane();
        // Population per county, summed from the bundled table of the municipalities (SCB, CC0), on the bundled boundaries.
        const people = new Map(); for (const line of (await D.assets.loadText('presets/exempeldata/befolkning-kommuner-2024.csv')).trim().split(/\r?\n/).slice(1)) { const c = line.split(';'); people.set(c[2], (people.get(c[2]) || 0) + Number(c[5])); }
        const counties = JSON.parse(await D.assets.loadText('presets/geo/lan.geojson')).features; const name = say('Folkmängd per län 2024', 'Population per county 2024', 'Bevölkerung je Provinz 2024');
        const map = await datasets.create({ name, columns: [{ name: say('lan', 'county', 'provinz'), type: 'text', label: say('Län', 'County', 'Provinz (län)') }, { name: say('folkmangd', 'population', 'bevoelkerung'), type: 'integer', label: say('Folkmängd', 'Population', 'Bevölkerung') }, { name: 'geometry', type: 'text', label: 'geometry' }], rows: counties.map((f) => [f.properties.lan, people.get(f.properties.lanskod) || null, JSON.stringify(f.geometry)]) });
        D.shell.store.set({ datasets: await datasets.list('all'), selectedId: map.id }); const { charts, builder } = await D.ensure(['visualisera'], () => ({ charts: D.require('viz/charts'), builder: D.require('viz/vega-builder') }));
        const chart = charts.create('vega', map, name); chart.vega.type = 'map'; chart.vega.state = builder.defaultState('map', await datasets.columns(map.id)); const saved = await charts.save(chart); D.shell.store.set({ openChartId: saved.id }); await D.shell.activate('visualisera');
        await until(() => q('.dm-center svg path, .dm-center canvas'), 'the map', 60000); await wait(2500); await shot('karta');
      } })),
      // Väggar som rektangel på två klick, med måtten skrivna, och dörr, fönster och tak i 3D före Förhandsvisa (P-979, P-980).
      { name: 'planvy-rektangel', async run() {
        await s.draw(await s.model(D.require('tests/fixtures/plan-house').start, 'Stugan')); await storey(); const view = () => q('[data-model-plan] .dm-model-plan-map')._dmStorey;
        view().map.getView().setCenter([4, 3]); view().map.getView().setResolution(Math.max(0.014, 11 / q('[data-model-plan]').clientWidth)); view().map.renderSync();
        await s.menu('build', 'wall'); await set('[data-model-tools-bend]', 'rectangle'); await clicks([[0, 0]]); await hover([5, 4]); await shot('rektangel', { show: '[data-model-tools-bend]' });
        const key = (k) => view().tool().key(new KeyboardEvent('keydown', { key: k })); for (const k of ['8', 'Tab', '6']) key(k); await wait(200); await shot('skrivna-matt'); key('Enter'); await wait(300); await s.menu('build', 'wall');
        await s.menu('build', 'door'); await clicks([[1.5, 0]]); await s.menu('build', 'window'); await clicks([[5, 0], [8, 3]]); await s.menu('build', 'window');
        await s.menu('build', 'roof'); await clicks([[-0.1, -0.1], [8.1, -0.1], [8.1, 6.1], [-0.1, 6.1], [-0.1, -0.1]]); await until(() => q('[data-model-tools-gables]'), 'the gable walls offered'); await s.menu('build', 'roof');
        const three = async () => { q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:3d' } })); await wait(1500); }; await three(); await shot('tak-3d');
        const menu = () => q('[data-model-tools-storey]').items(); menu().find((x) => x.id === 'Plan 2').onSelect(); await wait(300); q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } }));
        await until(() => q('[data-model-plan] .dm-model-plan-map') && view(), 'the storey over'); await wait(600); await until(() => menu().find((x) => x.id === 'pale-below'), 'the pale storey offered').then((x) => x.onSelect()); await wait(300); await shot('vaning-under-blekt');
      } },
      // P-1888: what stands beside the storey in the plan, the panels of Klass och egenskaper, and steps on two walls alike.
      { name: 'gangfel', async run() {
        const f = D.require('tests/fixtures/small-ifc').start(); const wall = (x, y) => f.add(`IFCWALL('${f.G()}',$,'Innerv\\X\\E4gg',$,$,#${f.place(x, y)},#${f.box(4, 0.2, 2.6)},$,$)`); const walls = [wall(3, 1), wall(3, 5)]; f.contain(f.storeys[0], walls);
        f.contain(f.site, [f.add(`IFCBUILDINGELEMENTPROXY('${f.G()}',$,'Grannhuset',$,$,#${f.place(13, 3)},#${f.box(6, 8, 5)},$,$)`)]);
        await s.draw(await s.model(f.text(), 'Kvarnen')); await storey(); q('[data-model-plan] .dm-model-plan-map')._dmStorey.fit(undefined, true); await wait(400); await shot('grannhuset');
        for (const key of ['maker', 'types', 'classtables', 'templates']) { press(await until(() => q(`[data-model-tools-${key}-toggle]`), key)); await wait(1000); await shot(key, { show: '[data-model-tools-library]' }); }
        press('[data-model-tools-templates-toggle]'); await s.menu('modify', 'move'); await clicks([[3, 1], [3, 1], [3, 1.5]]); await wait(400); await clicks([[3, 5], [3, 5], [3, 4.5]]); await wait(1200); await shot('lika-vaggar', { show: '.dm-right [data-ai-changes]' });
      } },
      { name: 'planvy-modell', async run() { await s.open(await s.drawn({ style: true })); await storey(); await shot('exempelhus'); await s.open(await s.house()); await storey(); await shot('kvarnen'); } },
      { name: 'terrang-profil-vid-dorr', async run() {
        const build = '[data-model-tools-build="sweep.leave"]'; await s.draw(await s.model(D.require('tests/fixtures/drawing-house').ifcText({ style: true }).replace("(('IFC4'))", "(('IFC4X3_ADD2'))"), 'Kvarnen A-modell')); await storey();
        const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; view.map.getView().setCenter([3, 1.5]); view.map.getView().setResolution(view.map.getView().getResolution() * 0.5); view.map.renderSync(); await wait(300);
        const form = D.require('ui/bearbeta/profile-form'); const real = form.open; form.open = async () => ({ outline: [[0, 0], [0.02, 0], [0.02, 0.05], [0, 0.07]], holes: [] });
        try {
          await s.menu('build', 'sweep'); await set('[data-model-tools-build="sweep.kind"]', 'own'); await set('[data-model-tools-build="sweep.way"]', 'points'); press('[data-model-tools-build="sweep.profile"]'); await until(() => q(build), 'the choice'); await wait(300);
          await clicks([[0.35, 0.35]]); await hover([5.5, 0.35]); await shot('ritas', { show: build }); await clicks([[5.5, 0.35], [5.5, 0.35]]); await wait(500); await shot('ritad', { show: build });
          await s.draw(await s.model(D.require('tests/fixtures/drawing-house').ifcText({ style: true, arc: true }).replace("(('IFC4'))", "(('IFC4X3_ADD2'))"), 'Kvarnen med rund vägg')); await storey();
          const bent = q('[data-model-plan] .dm-model-plan-map')._dmStorey; bent.map.getView().setCenter([14.5, 1.5]); bent.map.getView().setResolution(bent.map.getView().getResolution() * 0.5); bent.map.renderSync(); await wait(300);
          await s.menu('build', 'sweep'); await set('[data-model-tools-build="sweep.kind"]', 'own'); await set('[data-model-tools-build="sweep.way"]', 'points'); press('[data-model-tools-build="sweep.profile"]'); await until(() => q(build), 'the choice'); await wait(300);
          await clicks([[15.95, 0]]); await hover([13, 2.95]); await shot('bojd-ritas', { show: build }); await clicks([[13, 2.95], [13, 2.95]]); await wait(500); await shot('bojd-ritad', { show: build });
        } finally { form.open = real; }
      } },
      { name: 'natt2-hor-till', async run() {
        const road = "#90001=IFCCARTESIANPOINT((14.,2.,0.));\n#90002=IFCAXIS2PLACEMENT3D(#90001,$,$);\n#90003=IFCLOCALPLACEMENT($,#90002);\n#90004=IFCROAD('0Hortill00000000000001',$,'V\\X\\E4g 226',$,$,#90003,$,$,.ELEMENT.,$);\n#90005=IFCBRIDGE('0Hortill00000000000002',$,'Bron \\X\\F6ver \\X\\E5n',$,$,#90003,$,$,.ELEMENT.,$);\n";
        await s.draw(await s.model(D.require('tests/fixtures/drawing-house').ifcText({}).replace("(('IFC4'))", "(('IFC4X3_ADD2'))").replace(/ENDSEC;(\s*)END-ISO/, (_m, a) => road + 'ENDSEC;' + a + 'END-ISO'), 'Kvarnen vid vägen')); await storey();
        const form = '[data-model-tools-home]'; await s.menu('build', 'column'); await until(() => q(form), 'Hör till'); await shot('vaningen', { show: form }); await set(form, '0Hortill00000000000001'); await clicks([[8, 6]]); await shot('vagen', { show: form });
      } },
      { name: 'natt2-punktlager', async run() {
        const [E, N] = [674000, 6580000]; const ds = await s.drawn({ style: true, map: [E, N] }); const geo = D.require('data/geo'); const at = (x, y) => JSON.stringify({ type: 'Point', coordinates: geo.swerefToWgs84(E + x, N + y) });
        const trees = await D.require('data/dataset-files').createDataset({ name: 'Träd och brunnar', columns: [{ name: 'namn', type: 'text' }, { name: 'lagesosakerhet', type: 'real' }, { name: 'geometri', type: 'text' }], rows: [['Ek', 0.5, at(-3, 2)], ['Lönn', 0.5, at(-2, 9)], ['Björk', 1, at(12, 9)], ['Brunn', 0.1, at(5, -3)], ['Fixpunkt', 0.02, at(12, -2)]] });
        await s.listed(trees.id).catch(async () => D.shell.store.set({ datasets: await D.require('data/datasets').list('all') })); await s.open(ds); await storey(); const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; view.map.getView().setResolution(view.map.getView().getResolution() * 2); await set('[data-model-plan-layer-add]', trees.id);
        await until(() => q(`[data-model-plan-layer="${trees.id}"]`), 'the layer under the storey'); await wait(500); await shot('under-planen');
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:3d' } })); await wait(800); press('[data-model-site-toggle]'); await until(() => q('[data-model-frame] .dm-model-host canvas').getAttribute('data-model-site-lines') > 0, 'the points on the ground'); await wait(800); await shot('pa-marken');
      } },
      { name: 'natt2-tabellhop', take: ['table-merge', 'the dialogs ask for the key'], at: [['nyckel', "pick.value = 'nr';", 'await DATASPATIUM_SCENES.s.app();'], ['krockar', "side.value = 'theirs';"], ['valt', 'const apply = await waitFor']] },
      { name: 'natt2-armering', take: ['schedule', 'schedule: bars by diameter'], at: [['armering', 'const areas = await', "await DATASPATIUM_SCENES.s.schedule(m.id, 'bars');", '[data-model-result="schedule"]'], ['ror', "assert.equal((await s.run(m.id, s.template('ducts')", "await DATASPATIUM_SCENES.s.schedule(m.id, 'pipes');", '[data-model-result="schedule"]'], ['kanaler', '', "await DATASPATIUM_SCENES.s.schedule(m.id, 'ducts');", '[data-model-result="schedule"]']] },
      { name: 'mep-ror', take: ['schedule', 'size is read from the material'], at: [['storlekar', '', "await DATASPATIUM_SCENES.s.schedule(ds.id, 'pipes');", '[data-model-result="schedule"]']] },
      { name: 'mep-mangder', take: ['schedule', 'the installations as a take-off'], at: [['mangdlista', 'const order = await', "await DATASPATIUM_SCENES.s.schedule(ds.id, 'installations');", '[data-model-result="schedule"]'], ['kapplan', 'const ducts = await', "await DATASPATIUM_SCENES.s.schedule(ds.id, 'pipecut');", '[data-model-result="schedule"]']] },
      { name: 'mep-luft', take: ['air-flow', 'air flow: added up'], at: [['kanaler', "near(assert, duct('K1').velocity", 'await DATASPATIUM_SCENES.s.air(id);', '[data-air]']] },
      { name: 'mep-luft-saknas', take: ['air-flow', 'air flow: what cannot be counted'], at: [['skal', 'const a1 = r.units', 'await DATASPATIUM_SCENES.s.air(id);', '[data-air]'], ['don', 'const steps = air.stepsOf(r); assert', "const box = document.querySelector('[data-air-without]'); box.open = true; box.scrollIntoView();"]] },
      { name: 'mep-tryckfall', take: ['pressure-drop', 'pressure drop: the worst way for air'], at: [['vagar', '// Without the loss factor of the branch', "await p.keep(id, 'air', given(p, { velocity: 3, sizeSource: 'provet', losses: LOSSES })); await DATASPATIUM_SCENES.s.air(id, 'pressure', '[data-pdrop-total]');", '[data-pdrop-total]'],
        ['dimensioner', '// Without the loss factor of the branch', "const box = document.querySelector('[data-pdrop-sizing]'); box.scrollIntoView();"], ['saknas', 'const bare = p.count', "await p.keep(id, 'air', given(p, { losses: some })); D.shell.store.set({ openModelTool: { datasetId: id, tool: 'summary' } }); await wait(800); await DATASPATIUM_SCENES.s.air(id, 'pressure', '[data-pdrop-unsure]');", '[data-pdrop-total]']] },
      { name: 'mep-ljud', take: ['duct-sound', 'duct sound: the tool Ljud'], at: [['saknas', 'const ds = await D.require', "await DATASPATIUM_SCENES.s.air(id, 'sound', '[data-dsound-counts]');", '[data-dsound]'], ['raknat', "q('[data-dsound-save]').click()", "D.shell.store.set({ openModelTool: { datasetId: id, tool: 'summary' } }); await DATASPATIUM_SCENES.s.wait(800); await DATASPATIUM_SCENES.s.air(id, 'sound', '[data-dsound-counts]'); for (const x of document.querySelectorAll('[data-dsound-each], [data-dsound-room]')) x.details.open = true; await DATASPATIUM_SCENES.s.wait(300);", '[data-dsound]']] },
      { name: 'mep-el', take: ['electrical-load', 'electrical load: the tool in Analysera'], at: [['saknas', 'const ds = await D.require', "await DATASPATIUM_SCENES.s.air(id, 'electric', '[data-elload-counts]');", '[data-elload]'], ['raknat', "q('[data-elload-make]').click()", "Object.assign(host.style, { position: 'fixed', left: '-10000px' }); await e.keep(id, given(e, { limit: 0.6, outlet: 100 })); D.shell.store.set({ openModelTool: { datasetId: id, tool: 'summary' } }); await DATASPATIUM_SCENES.s.wait(800); await DATASPATIUM_SCENES.s.air(id, 'electric', '[data-elload-counts]');", '[data-elload]']] },
      { name: 'mep-krockar', take: ['clash', 'clash: insulation does not clash'], at: [['isolering', '', "await DATASPATIUM_SCENES.s.check(ds.id, 'clash');", '[data-clash-result]']] },
      { name: 'mep-skal', take: ['insulation-clash', 'drawn round the pipe in 3D'], at: [['isolering', "assert.equal(own.label ||"]] },
      { name: 'mep-ge-portar', take: ['port-tool', 'a washbasin and a pipe in a file'], show: '[data-model-tools-form="fitting.port.which"]', at: [['portar', 'await press(3);']] },
      { name: 'mep-friplats', take: ['insulation-clash', 'own distance and its source are typed'], at: [['avstand', "q('[data-clash-distances]').scrollIntoView();", "q('[data-clash-distances]').open = true; q('[data-clash-distances]').scrollIntoView();"], ['fynd', "q('[data-clash-distance-reset]').click()", "q('[data-clash-distances]').open = false; q('[data-clash-table]').dispatchEvent(new CustomEvent('dm-row', { detail: { index: 0 } })); await DATASPATIUM_SCENES.s.wait(500); q('[data-clash-table]').scrollIntoView({ block: 'center' });"]] },
      { name: 'mep-atgard', take: ['clash-remedy', 'insulation moves with its pipe'], at: [['forslag', "assert.ok(box.querySelector('[data-clash-remedy-with"]] },
      { name: 'mep-fall', take: ['network-checks', 'the least fall and its source are typed'], show: '[data-network-counts]', at: [['utan', "type('[data-network-source]', 'projektets krav')", "q('[data-network-options]').open = true;"], ['med', "const mod = D.require('analysis/network-checks'); await waitFor", "q('[data-network-check=\"N13\"]').open = true;"]] },
      { name: 'mep-nat', take: ['network-checks', 'network: a pipe whose length was changed'], at: [['portar', '', "await DATASPATIUM_SCENES.s.check(ds.id, 'network');", '[data-network-counts]']] },
      { name: 'mep-laga', take: ['network-checks', 'the mends in the card, some taken away'], show: '[data-network-mends]', at: [['forslag', '// The last port goes'], ['oprovat', 'const handed = /** @type', "const box = q('[data-network-untried]'); box.open = true; box.scrollIntoView();"], ['bortvald', "press('[data-network-mends-take]')", "q('[data-network-mends-kind=\"join\"]').open = true;"]] },
      { name: 'natt2-marklager', take: ['schedule', 'schedule: boreholes and'], at: [['lager', "const out = await s.run(m.id, Object.assign(s.template('strata')", "await DATASPATIUM_SCENES.s.schedule(m.id, 'strata');", '[data-model-result="schedule"]']] },
      { name: 'natt2-ai-skript', async run() {
        await s.open(await s.house()); const { approve } = D.require('ui/bearbeta/script-approval');
        const code = 'ytter = [e for e in elements if e["ifc_class"] == "IfcWall"]\nfor i, vägg in enumerate(ytter):\n    step("set_attributes", id=vägg["id"], name=f"Yttervägg {i + 1}")\nprint(len(ytter), "väggar har fått namn")';
        void approve({ purpose: 'Ge ytterväggarna namn i nummerordning', code }); await until(() => q('dialog[open] [data-ai-script]'), 'the question'); await shot('kort'); press('dialog[open] .dm-dialog-actions dm-button'); await until(() => !q('dialog[open]'), 'the answer');
        void approve({ purpose: 'Lägg ut pelare i ett rutnät', code: Array.from({ length: 60 }, (_x, i) => `step("create_column", x=${(i % 10) * 6}, y=${Math.floor(i / 10) * 6}, storey="Plan 1")  # pelare ${i + 1}`).join('\n') });
        await until(() => q('dialog[open] [data-ai-script]'), 'the long script'); press(all('dialog[open] .dm-dialog-actions dm-button').pop()); await wait(300); await shot('olast');
      } },
      { name: 'natt2-versionsvakt', async run() {
        await s.open(await s.house()); await D.ensure(['cde', 'dela']); const opencde = D.require('api/families/opencde'); const guard = D.require('ui/share/version-guard'); const ui = { dialog: D.require('ui/overlays').dialog };
        const real = opencde.capabilities; const server = (yes) => { opencde.capabilities = async () => ({ present: yes }); };
        try {
          server(true); void guard.ask(ui, { id: 'prov' }, { kind: 'merge', name: 'Kvarnen A-modell.ifc', base: 2, latest: 3, detail: 'filen är ofullständig' }); await until(() => q('dialog[open] [data-version-guard="choice"]'), 'the choice'); await shot('val');
          press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => !q('dialog[open]'), 'stopped');
          server(false); void guard.ask(ui, { id: 'prov' }, { kind: 'newer', name: 'Kvarnen A-modell.ifc', base: 2, latest: 3 }); await until(() => q('dialog[open] [data-version-guard="stop"]'), 'the stop'); await shot('stopp');
        } finally { opencde.capabilities = real; }
      } },
      { name: 'natt2-forelaggande', async run() {
        const ds = await s.house(); await D.require('data/datasets').updateMeta(ds.id, { source: { permit: { format: 'dataspatium-permit-package/1', kind: 'permit', ok: false, ready: true, model: 'Kvarnen', received: '2026-12-01T08:00:00Z', files: [{ path: 'Situationsplan.pdf', ok: false, missing: true }], extra: [], missing: [{ part: 'drawings', why: 'Modellen har ingen geometri att rita.' }] } } });
        D.shell.store.set({ datasets: await D.require('data/datasets').list('all') }); await s.mode('kontrollera', ds, 'permit-review'); const card = '[data-card="permit-review"]';
        await set(card + ' [data-permit-review-outcome]', 'komplettering'); await set(card + ' [data-permit-review-note]', 'Måttsatt situationsplan'); await shot('kort', { show: card });
        press(await until(() => q('[data-permit-review-request]'), 'the draft')); await until(() => q('dialog[open] [data-completion-dialog]'), 'the dialog'); await shot('dialog');
        press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => !q('[data-completion-error]').hidden, 'what is missing'); await shot('sista-dag-saknas', { show: '[data-completion-error]' });
      } },
      { name: 'natt2-namnden', async run() {
        const ds = await s.house(); await D.ensure(['kontrollera', 'docgen']); const plan = D.require('data/control-plan');
        await plan.setInfo(ds.id, { project: { property: 'Kvarnen 1', caseNumber: 'BN 2026-9', action: 'Nybyggnad', applied: '2026-11-15' }, organisation: [{ role: 'client', name: 'Byggherren AB' }] }); await plan.setRisk(ds.id, { 1: { critical: true } });
        await plan.add(ds.id, { title: 'Armering i platta', properties: [1], requirement: 'BFS 2024:6', method: 'measure', who: 'E. Entreprenör', role: 'contractor', stage: 'Före gjutning', documentation: 'measure' });
        await plan.add(ds.id, { title: 'Tätskikt i badrum', properties: [], who: 'E. Entreprenör' }); await plan.add(ds.id, { kind: 'visit', title: 'Besök när stommen är rest', stage: 'Stomme' });
        const data = D.require('docgen/control-plan-doc').toJson(await D.require('data/datasets').get(ds.id), await plan.list(ds.id), await plan.info(ds.id));
        const got = await D.require('io/import').run(new File([JSON.stringify(data)], 'Kvarnen.kontrollplan.json', { type: 'application/json' }), { format: 'kontrollplan' }, null, 'Kontrollplan för Kvarnen'); await s.listed(got.id);
        await s.mode('kontrollera', got); await until(() => q('[data-committee-check]'), 'the committee\'s review'); await shot('kort', { show: '[data-card="committee"]' });
      } },
      { name: 'natt2-lankad-fils-ytor', async run() {
        const host = await s.drawn({ style: true }); const link = await s.model(D.require('tests/surface-fixture').ifc({}), 'Ytor med bilder och färger'); await D.ensure(['draw'], () => D.require('data/model-links').write(host.id, [link.id]));
        await s.draw(host); await until(() => { const c = q('[data-model-frame] .dm-model-host canvas'); return c && c.getAttribute('data-model-links') === '1'; }, 'the model with its link', 60000);
        const section = await until(() => q('.dm-left dm-collapsible[data-pane-section="structure"]'), 'Struktur'); if (!section.details.open) press(section.querySelector('summary'));
        const row = () => all('[data-model-structure-tree] [role="treeitem"]').find((b) => /Brep/.test(b.textContent)); await until(() => q('[data-model-structure-search]'), 'the search', 30000); await wait(1000); await set('[data-model-structure-search]', 'Brep'); (await until(row, 'the element')).click();
        const ops = D.require('data/ifc-ops'); const real = ops.editInfoOf;
        // What the file's element is made of is Python's to say.
        ops.editInfoOf = async (_ds, id) => ({ parameters: { id, name: 'Brep', type: null }, types: [], templates: [], faces: { faces: 6, styles: [{ colour: '#ff0000', transparency: 0, faces: [2] }] } });
        try { press(await until(() => q('.dm-right [data-model-edit-element]'), 'Ändra')); await until(() => q('[data-face-colours]'), 'the faces'); await wait(500); await shot('formular', { show: '[data-face-colours]' }); press('[data-face-act="all"]'); await wait(600); await shot('valda', { show: '[data-face-colours]' }); } finally { ops.editInfoOf = real; }
      } },
      // P-1512: the internet refused for a map layer, with the way on beside the list.
      { name: 'smafel2-internet', take: ['plan-check', 'Planen på platsen in the model'], show: '[data-model-site-note]', at: [['nekat', "const way = noted('[data-consent-way"]] },
      { name: 'natt2-kartlager-3d', take: ['plan-check', 'Planen på platsen in the model'], at: [['valj', "// A map layer on that ground"], ['lager', "5000, 'the layer named'"]], show: '[data-model-site-note]' },
      { name: 'natt2-matt-med-fel', async run() {
        await s.draw(await s.drawn({ style: true })); await s.menu('build', 'wall'); const field = '[data-model-tools-thickness]'; await until(() => q(field), 'the thickness');
        await set(field, '120 mm + 45 mm'); await shot('summa', { show: field }); await set(field, 'tolv'); await until(() => q(field).error || q(field).getAttribute('error'), 'the error'); await shot('fel-matt', { show: field });
      } },
      { name: 'natt2-inspektionsfoton', take: ['photo-place', 'inspection photos: a drone'], at: [['foton', "const north = /** @type {any} */ (box.el.querySelector('[data-inspection-north]'))", 'await DATASPATIUM_SCENES.s.app(); void D.require(\'ui/overlays\').dialog.open({ title: D.t(\'inspection.title\'), size: \'lg\', body: box.el, actions: [{ label: D.t(\'common.close\'), value: true }] });'], ['anteckningar', "assert.equal(box.unsaved(), 1, 'notes that nothing keeps yet')", '', '[data-inspection-photo="vagg.jpg"]']] },
      { name: 'natt2-jamfor-inspektioner', async run() {
        const house = await s.house(); await D.ensure(['kontrollera', 'docgen']); const findings = D.require('docgen/findings'); const e = await D.require('data/datasets').ensureOpen(house.id); const walls = (await e.engine.exec("select id, guid, typ, namn, vaning from data where typ = 'IfcWall' order by id limit 5"))[0].values;
        /** A made-up photo of a wall with a crack so long. */
        const photo = async (long) => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = /** @type {any} */ (c.getContext('2d')); g.fillStyle = '#c8b9a6'; g.fillRect(0, 0, 800, 600); g.strokeStyle = '#8f8272'; for (let y = 60; y < 600; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(800, y); g.stroke(); } g.strokeStyle = '#3a2e26'; g.lineWidth = 5; g.beginPath(); g.moveTo(120, 90); for (let i = 1; i <= long; i++) g.lineTo(120 + i * 60, 90 + i * 40 + (i % 2) * 24); g.stroke(); const b = /** @type {any} */ (await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9))); return new Uint8Array(await b.arrayBuffer()); };
        const inspect = async (date, list) => {
          const found = list.map(([i, condition, title, name]) => ({ photoName: name || null, elementId: Number(walls[i][0]), elementGuid: walls[i][1], elementClass: walls[i][2], elementName: walls[i][3], storey: walls[i][4], title, description: null, condition, priority: condition === 'good' ? null : 'high', action: condition === 'good' ? null : 'Laga ' + title.toLowerCase(), date, lat: null, lon: null }));
          const files = []; for (const [, condition, , name] of list) if (name) files.push({ name, kind: 'original', type: 'image/jpeg', bytes: await photo(condition === 'poor' ? 9 : 4) });
          const made = await findings.save({ name: 'Inspektion ' + date, description: '', modelId: house.id, tool: 'inspection', found, files }); await s.listed(made.id); return made;
        };
        const was = await inspect('2024-05-02', [[0, 'fair', 'Spricka i putsen', 'spricka-2024.jpg'], [1, 'poor', 'Fukt vid sockeln', 'fukt-2024.jpg'], [2, 'fair', 'Flagnad färg']]); const now = await inspect('2026-05-02', [[0, 'poor', 'Större spricka i putsen', 'spricka-2026.jpg'], [1, 'good', 'Torrt vid sockeln', 'fukt-2026.jpg'], [2, 'fair', 'Flagnad färg'], [3, 'critical', 'Hål i väggen']]);
        D.shell.store.set({ datasets: await D.require('data/datasets').list('all') }); await s.mode('kontrollera', now); await until(() => q('[data-kontrollera-compare]'), 'Jämför'); await shot('kortet', { show: '[data-kontrollera-compare]' }); press('[data-kontrollera-compare]');
        await until(() => q('dialog[open] [data-inspection-other]'), 'the other inspections'); await set('dialog[open] [data-inspection-other]', was.id); await until(() => q('dialog[open] [data-inspection-change="worse"] img[src^="blob:"]'), 'the photos'); await wait(500); await shot('jamforelse'); await shot('forbattrad', { show: '[data-inspection-change="better"]' });
      } },
      // The last hours before Christmas Eve: a road's own plan, corners as chosen, map layers clicked and in versions, a person's own rules, marks for what
      // nobody has verified, a label's mark typed and the time to decide.
      { name: 'natt3-vagens-plan', take: ['ol-storey', 'a road has a plan of its own in Bearbeta'], at: [['huset', 'menu().find((x) => x.id === roadGuid).onSelect();'], ['ritad', 'menu().find((x) => x.id === partGuid).onSelect();', '', '.dm-right [data-model-tools-build]'], ['vagdelen', "return 'ok';"]] },
      { name: 'natt3-hornet-i-vagg', async run() {
        await s.draw(await s.drawn({ style: true })); await storey(); const form = '[data-model-tools-corner]'; await s.menu('build', 'wall'); await until(() => q(form), 'Hörn'); await shot('valet', { show: form });
        await set(form, 'new'); await clicks([[1, 1.2], [4.2, 1.2]]); await hover([4.2, 4]); await shot('ritas', { show: form }); await clicks([[4.2, 4], [4.2, 4]]); await wait(500); await shot('ritat', { show: form });
      } },
      { name: 'natt3-gar-igenom', async run() {
        await s.draw(await s.drawn({ style: true })); await storey(); const kind = '[data-model-tools-form="join.kind"]'; await s.menu('modify', 'join'); await until(() => q(kind), 'Hörn och fogar');
        await set(kind, 'butt'); await shot('valet', { show: kind }); await set('[data-model-tools-form="join.through"]', 'second'); await clicks([[5, 0.15]]); await wait(300); await shot('forsta', { show: kind }); await clicks([[0.15, 5]]); await wait(500); await shot('ihop', { show: kind });
      } },
      { name: 'natt3-lagerobjekt', take: ['plan-check', 'map layers under the storey: chosen in the line'], at: [['fastigheten', 'assert.equal(view.underlaid().marked, 1);', '', '[data-model-inspector-section="layer-item"]']] },
      { name: 'natt3-lagerversion', take: ['cde-geo', 'a layer the server keeps in two versions'], first: ['cde geo: the capabilities offer geo', 'cde geo: the model view offers'], at: [['senaste', 'spy.requests.length = 0;', 'await DATASPATIUM_SCENES.s.servedLayer();', '[data-model-plan-layer-version]'],
        ['aldre', 'spy.requests.length = 0;', "await DATASPATIUM_SCENES.s.set('[data-model-plan-layer-version]', '1'); await DATASPATIUM_SCENES.s.wait(2500);", '[data-model-plan-layer-version]']] },
      { name: 'natt3-mobelregler', async run() {
        const own = await D.ensure(['draw'], () => D.require('analysis/furniture-rules')); const before = await own.read();
        try {
          await own.write(null); const ds = await s.model(furnished(), 'Kvarnen A-modell'); await s.mode('kontrollera', ds, 'furniture'); press(await until(() => q('[data-furniture-rule-add]'), 'Ny regel')); await set('[data-furniture-rule-what]', 'soffa'); await set('[data-furniture-rule-front]', '1.5');
          press('[data-furniture-rule-add]'); await wait(300); await shot('regler', { show: '[data-furniture-rules]' }); press('[data-furniture-run]'); await until(() => q('[data-furniture-counts]'), 'the answer', 60000); await shot('svar', { show: '[data-furniture-run]' });
        } finally { await own.write(before); }
      } },
      { name: 'natt3-overifierade', async run() {
        const { text } = D.require('tests/house-fixture').house(); const ids = s.ids(text, 'IFCWALL'); const approvals = await D.ensure(['bearbeta'], () => D.require('data/model-approvals')); const real = approvals.read;
        const one = (id, name, status, date, list) => ({ id, name, identifier: '', description: '', status, level: '', date, ids: list, elements: list });
        // What a file's approvals are is Python's to say.
        approvals.read = async () => ({ schema: 'IFC4', areas: [], approvals: [one(900001, 'Tolkat ur plan.pdf', 'Ej verifierat', '2026-12-01', ids.slice(0, 4)), one(900002, 'Etapp 1', 'Frisläppt', '2026-12-02', ids.slice(3, 5))] });
        try {
          await s.open(await s.house(), ids.slice(0, 2)); press('[data-model-approvals-toggle]'); await until(() => q('[data-model-unverified]'), 'Godkännanden'); await shot('listan', { show: '[data-model-approvals]' });
          press('[data-model-verified-make]'); await wait(600); await shot('verifierade', { show: '[data-model-unverified]' });
        } finally { approvals.read = real; }
      } },
      { name: 'natt3-skanna', async run() {
        await s.open(await s.house()); const qr = await D.ensure(['dela', 'kontrollera', 'bearbeta'], () => D.require('ui/share/element-qr')); void qr.scan(D.shell);
        await until(() => q('dialog[open] [data-qr-typed]'), 'the field'); await shot('dialog'); press('[data-qr-typed-open]'); await wait(300); await shot('inget-skrivet');
      } },
      { name: 'natt3-tid-for-beslutet', async run() {
        const ds = await s.house(); await D.require('data/datasets').updateMeta(ds.id, { source: { permit: { format: 'dataspatium-permit-package/1', kind: 'permit', ok: true, ready: true, model: 'Kvarnen', received: '2026-12-01T08:00:00Z', files: [], extra: [] } } });
        D.shell.store.set({ datasets: await D.require('data/datasets').list('all') }); await s.mode('kontrollera', ds, 'permit-review'); const part = '[data-permit-time-section]'; await until(() => q(part), 'Tid för beslutet'); await shot('fran-ansokan', { show: part });
        q(part + ' details').open = true; await set('[data-permit-time="order"]', '2026-12-22'); await set('[data-permit-time="completed"]', '2027-01-20'); await set('[data-permit-time="extended"]', '2027-02-10'); await shot('dagarna', { show: part }); await set('[data-permit-review-outcome]', 'avvisning'); await shot('avvisning', { show: '[data-permit-review-outcome]' });
      } },
      // What no scene showed yet: the inspector's long names and messages, linked models in 2D, the graph, the schema's rules, a server's containers, drawings.
      { name: 'p608-lankade-i-2d', take: ['plan-linked', 'linked and north in Bearbeta'], at: [['lankad', "const sw = /** @type {any} */ (await waitFor(() => root.querySelector('dm-switch[data-model-file"], ['vald', '// Norr uppåt in Visa', 'view().fit([...view().drawnIds(), ...view().linkedDrawn()]);', '.dm-right [data-model-linked-element]']] },
      { name: 'p608-visa', async run() {
        await s.open(await s.drawn({ style: true })); await storey();
        await shot('meny', { before: async () => { if (!q('.dm-menu')) press('[data-model-group="view"]'); await wait(300); } });
      } },
      { name: 'p608-stor-lankade', async run() {
        const text = D.require('tests/fixtures/wall-grid').ifcText; const ds = await s.model(text({ walls: 3000, storeys: 3 }), 'Kvarnen A-modell'); const parts = [];
        for (const [i, name] of ['Kvarnen K-modell', 'Kvarnen V-modell'].entries()) parts.push((await s.model(text({ walls: 1500, storeys: 3, dy: i + 1, code: 'QR'[i] }), name)).id);
        await D.require('data/model-links').write(ds.id, parts); await s.open(ds); await until(() => q('dm-switch[data-model-file="2"]'), 'Filer'); await storey();
        await until(() => q('[data-model-plan] .dm-model-plan-map')._dmStorey.linkedDrawn().size === 1000, 'the linked walls'); await shot('plan');
        await shot('filer', { show: '[data-model-files]' });
        await shot('visa', { before: async () => { if (!q('.dm-menu')) press('[data-model-group="view"]'); await wait(300); } });
      } },
      { name: 'p614-inspektor', widths: [1000], async run() {
        const base = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); const walls = s.ids(base, 'IFCWALL');
        const ds = await s.model(adding(base, ["#9001=IFCQUANTITYAREA('GrossFootPrintArea',$,$,3.5,$);", "#9002=IFCQUANTITYAREA('NetSideAreaWithoutOpenings',$,$,22.4,$);", "#9003=IFCQUANTITYVOLUME('GrossVolume',$,$,9.1,$);",
          "#9004=IFCELEMENTQUANTITY('0Scen61400000000000001',$,'Qto_WallBaseQuantities',$,$,(#9001,#9002,#9003));", `#9005=IFCRELDEFINESBYPROPERTIES('0Scen61400000000000002',$,$,$,(#${walls[0]}),#9004);`]), 'Kvarnen A-modell');
        await s.draw(ds, [walls[0]]); await until(() => q('.dm-right [data-model-kind="quantities"]'), 'the quantities'); await shot('mangder', { show: '.dm-right [data-model-kind="quantities"]' });
        const { toast } = D.require('ui/overlays'); const note = () => { for (const el of all('.dm-toast')) el.remove(); toast.show('Listan Ytterväggar i Kvarnen är sparad i Söka, med fem väggar från Plan 1.', { kind: 'ok', action: { label: 'Visa', onClick() {} } }); };
        await storey(); await s.menu('build', 'wall'); await shot('meddelande', { before: note }); await shot('meddelande-over-inspektoren', { show: '.dm-right [data-model-tools-build]', before: note });
        await s.draw(ds, walls); await shot('flera', { show: '.dm-right [data-model-similar], .dm-right [data-model-class]' });
      } },
      { name: 'p621-system', take: ['record-card', 'record card in Bearbeta'], at: [['system', "name.value = 'Bärande stomme';", '', '.dm-right [data-record-card]'], ['borttaget', '', '', '.dm-right [data-ai-changes]']] },
      { name: 'p621-rutnat', async run() {
        const base = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); const [, place] = /IFCBUILDINGSTOREY\('[^']*',\$,'Plan 1',\$,\$,(#\d+)/.exec(base); const at = (n, x, y) => `#${n}=IFCCARTESIANPOINT((${x.toFixed(1)},${y.toFixed(1)}));`;
        const axis = (n, tag, a, b) => [at(n + 2, ...a), at(n + 3, ...b), `#${n + 1}=IFCPOLYLINE((#${n + 2},#${n + 3}));`, `#${n}=IFCGRIDAXIS('${tag}',#${n + 1},.T.);`];
        const grid = [axis(9010, 'A', [0.5, -2], [0.5, 10]), axis(9020, 'B', [5, -2], [5, 10]), axis(9030, 'C', [9.5, -2], [9.5, 10]), axis(9040, '1', [-2, 0.5], [12, 0.5]), axis(9050, '2', [-2, 7.5], [12, 7.5])].flat();
        await s.draw(await s.model(adding(base, [...grid, `#9001=IFCGRID('0Scen62100000000000001',$,'Rutnät',$,$,${place},$,(#9010,#9020,#9030),(#9040,#9050),$,$);`, `#9002=IFCRELCONTAINEDINSPATIALSTRUCTURE('0Scen62100000000000002',$,$,$,(#9001),#${s.ids(base, 'IFCBUILDINGSTOREY')[0]});`]), 'Kvarnen A-modell'));
        await storey(); await s.menu('build', 'grid'); await set('[data-model-tools-grid-way]', 'edit'); await shot('valj');
        const view = await until(() => { const v = q('[data-model-plan] .dm-model-plan-map')._dmStorey; return v && v.tool() && v; }, 'the plan with its tool'); const tool = view.tool(); const [x, y] = view.pixelOf([5, 9]); const [x2] = view.pixelOf([6, 9]);
        tool.press(x, y); tool.move(x2, y, {}); await wait(200); await shot('dras', { show: '.dm-right [data-model-tools-grid-editing]' });
      } },
      { name: 'p621-graf', async run() {
        await s.open(await s.drawn({ style: true })); q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:graph' } })); await until(() => q('[data-model-graph-mode]') && q('[data-model-graph-canvas] canvas'), 'the graph', 60000); await wait(1500); await shot('oversikt');
        q('[data-model-graph-mode]').items().find((x) => x.id === 'model-graph-mode-structure').onSelect(); const menu = await until(() => q('[data-model-graph-ifc]'), 'the menu of structures');
        const layers = await until(() => menu.items().find((x) => x.id === 'model-graph-ifc-material-layers' && Number(x.hint) > 0), 'the material layers'); layers.onSelect(); await wait(2500); await shot('materialskikt');
        const canvas = q('[data-model-graph-canvas]'); canvas.focus(); for (const key of ['ArrowRight', 'ArrowDown', 'Enter']) { canvas.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); await wait(400); }
        await until(() => { const card = q('[data-model-graph-card]'); return card && !card.hidden; }, 'the card of a node'); await shot('kort');
      } },
      { name: 'p621-schemaregler', async run() {
        const base = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); const wall = s.ids(base, 'IFCWALL')[0]; await s.open(await s.model(base, 'Kvarnen A-modell'), [wall]);
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:step' } })); const cm = await until(() => { const x = q('[data-step-view] dm-code'); return x && x.cm && x.cm.state.keyMaps.some((k) => k.F2) && x.cm; }, 'STEP-kod');
        const line = await until(() => { for (let i = 0; i < cm.lineCount(); i++) if (cm.getLine(i).startsWith(`#${wall}=`)) return { i }; return null; }, 'the wall\'s line'); cm.setCursor({ line: line.i, ch: cm.getLine(line.i).lastIndexOf(',') + 2 });
        cm.state.keyMaps.find((k) => k.F2).F2(cm); const rules = await until(() => q('[data-step-edit-rules]'), 'the rules of the attribute'); await shot('attribut', { show: '[data-step-edit]' });
        if (!rules.details.open) rules.querySelector('summary').click(); await wait(500); await shot('regler', { show: '[data-step-edit-rules]' });
      } },
      { name: 'p621-containrar', take: ['server-revisions', 'server revisions: the containers are shown by state'], at: [['per-status', "choose('classification');", `await k.shell.activate('hantera');
        const unfold = async (sel) => { const b = await waitFor(() => k.root.querySelector(sel + ' [data-part="toggle"]'), 8000, sel); if (b.getAttribute('aria-expanded') !== 'true') b.click(); await wait(300); };
        for (const id of ['s:' + k.pl.id, k.projectRow]) await unfold('.dm-left [data-key="' + CSS.escape(id) + '"]'); await waitFor(() => k.root.querySelector('.dm-left [data-server-group]'), 8000, 'the groups');
        for (const g of Array.from(k.root.querySelectorAll('.dm-left [data-server-group]'), (x) => x.getAttribute('data-server-group'))) await unfold('.dm-left [data-server-group="' + CSS.escape(g) + '"]');`]] },
      { name: 'cdekvar-vantan', take: ['model-server', 'while it makes it the dialog says so'], at: [['geometrin', "assert.ok(box.textContent.includes(t('large.waiting'"]] },
      { name: 'cdekvar-krockar', take: ['ifc-validation', 'the server checks for clashes like the app'], first: ['validation: metadata and report from the server'], at: [['resultatet', "const asked = world.bodies.find((x) => /\\/ifc-clash$/.test(x.url)); assert.ok(!('with"]] },
      { name: 'cdekvar-kontroll', take: ['ifc-validation', 'files untried is told as not tried'], first: ['validation: metadata and report from the server'], at: [['ids', "const kept = (await validation.results(model.id)).server; assert.equal(kept.idsUntried, 1)"], ['flera', "const said3 = D.require"]], show: '[data-card="validation"]' },
      { name: 'serverfynd3-vantan', take: ['server-revisions', 'a move waits while the server checks'], at: [['vantar', "assert.ok(note.textContent.includes(t('cde.check.waiting.ids'"]] },
      { name: 'serverfynd3-container', take: ['server-revisions', 'are buttons at one press on a container'], at: [['valen', "assert.ok(ids(body)[0] === 'server-share'"], ['ett-tryck-i-tradet', "assert.equal(ids(there)[0], 'server-publish')"], ['sokt', "for (const [word, id] of expected)"], ['valj-dokument', "row.click(); const at ="]] },
      { name: 'serverfynd3-filerna', take: ['server-revisions', 'show each document'], at: [['titlar', "assert.ok(ui.el.querySelector('[data-opencde-file]').textContent.includes('plan.pdf')", "ui.el.style.cssText = 'position:fixed; inset:0; z-index:99; overflow:auto; padding:16px; background:var(--dm-bg);';", '[data-opencde-files]']] },
      { name: 'serverfynd3-krock', take: ['ai-proposals', 'the card lists a document'], at: [['krocken', "assert.ok(list2 && list2.getAttribute", '', '[data-proposal-clash]']] },
      { name: 'serverfynd3-egen-dator', take: ['consent', 'this very computer is told'], at: [['fragan', "const out = { title: dlg.querySelector('h2')"]] },
      { name: 'p621-container', take: ['server-revisions', 'server revisions: a container is created and changed'], at: [['ny', "await answer('create', t(", serverDialog('create')], ['uppgifter', "await answer('edit', t('common.save'), (body) => {", serverDialog('edit')], ['dela', "await answer('move', t('cde.container.move.go.shared'), (body) => {", serverDialog('move')], ['fel-vid-faltet', "await refused('edit', t('common.save'), 'classification'"]] },
      { name: 'p621-avvisa', take: ['server-revisions', 'server revisions: a revision is refused with a reason'], at: [['dialog', "await answer('reject', t(", serverDialog('reject')], ['utan-skal', 'assert.equal(sent(/\\/x1\\/transitions$/).length, 0']] },
      { name: 'p621-publicera', take: ['server-revisions', 'is published in one call after a trial'], at: [['provad', "await answer('model-publish', t(", serverDialog('model-publish')], ['stoppad', 'assert.deepEqual(posts()[2]'], ['skalet-nekat', "(body) => { field(body, '[data-server-reason]').value = ''; }"]] },
      { name: 'p621-grupper', take: ['manage', "manage: a project\\'s teams are listed"], at: [['medlem-saknas', "const errorAt = (what)", '', '[data-manage-team-members]'], ['grupp', "assert.ok(await panel.removeTeam('t1'", '', '[data-manage-teams]']] },
      { name: 'p621-dxf', take: ['dxf-edit', 'dxf-edit: in Bearbeta the inspector changes'], at: [['text', "const input = /** @type {any} */ (await waitFor(() => right().querySelector('[data-dxf-text]')", "await waitFor(() => right().querySelector('[data-dxf-text]'), 5000, 'the field');", '.dm-right [data-dxf-text]'], ['flera', "const dx = /** @type {any} */", '', '.dm-right [data-dxf-several]'], ['rita', 'const to = place(2.5, 4);', '', '.dm-right [data-dxf-draw-hint]']] },
      { name: 'p621-dxf-kartlager', take: ['dxf-convert', 'dxf-convert: Exportera asks for the unit'], first: ['dxf-convert: a table with geometry becomes DXF'], at: [['dialog', "const make = /** @type {any} */"], ['exportera', '', '', '.dm-center [data-dxf-units]']] },
      { name: 'ritafynd-graf', take: ['model-graph2', 'model graph: the whole graph gives way'], at: [['kortet', 'cy.pan({ x: 5, y: 5 });']], show: '[data-model-graph-card]' },
      { name: 'ritafynd-arende', take: ['issues-file', 'issues file: a BCF file taken in shows'], at: [['ur-fil', "assert.equal(seen.length, 1, 'the view');"]], show: '[data-issue-detail]' },
      { name: 'ritafynd-axel', take: ['model-head', 'model head: a mesh is offered nothing'], at: [['y', "up.value = 'z';", '', '[data-model-mesh-up]'], ['z', "assert.equal((await D.require('data/datasets').ensureOpen(meta.id)).meta.model.up, 'z');", '', '[data-model-mesh-up]']] },
      { name: 'p727-ny-modell-av-natet', async run() {
        const box = (n, name, stuff, [x, y, z], [w, h, d]) => [`o ${name}`, `usemtl ${stuff}`, ...[[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]].map(([a, b, c]) => `v ${x + a * w} ${y + b * h} ${z + c * d}`), ...['1 4 3 2', '5 6 7 8', '1 2 6 5', '2 3 7 6', '3 4 8 7', '4 1 5 8'].map((f) => 'f ' + f.split(' ').map((i) => Number(i) + n * 8).join(' '))];
        const ds = await s.file('trahus.obj', [box(0, 'Bottenplatta', 'Betong', [0, -0.3, 0], [8, 0.3, 6]), box(1, 'Yttervägg söder', 'Trä', [0, 0, 5.8], [8, 2.6, 0.2]), box(2, 'Yttervägg norr', 'Trä', [0, 0, 0], [8, 2.6, 0.2]), box(3, 'Ytterdörr', 'Ek', [3.5, 0, 6], [1, 2.1, 0.06]), box(4, 'Skorsten', 'Tegel', [6, 2.6, 2], [0.6, 1.6, 0.6]), box(5, 'Del 17', 'Standard', [1, 0, 1], [0.4, 0.4, 0.4])].flat().join('\n'), 'Trähuset');
        await s.mode('rita', ds); await until(() => q('[data-model-frame] .dm-model-host canvas'), 'the mesh drawn', 60000); await wait(1500); await shot('natet'); press(await until(() => q('[data-mesh-ifc]'), 'Ny IFC-modell av nätet')); await until(() => q('[data-meshifc-group]'), 'its parts'); await shot('dialog');
      } },
      { name: 'p614-rektangel', widths: [1000], async run() {
        const base = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); const ds = await s.model(base, 'Kvarnen A-modell'); await s.open(ds);
        press('[data-view-tool="selectBox"]'); const canvas = await until(() => q('.dm-model-canvas[data-model-box-mode]'), 'the rectangle on'); canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {};
        const box = canvas.getBoundingClientRect(); const ev = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: box.left + x, clientY: box.top + y, pointerId: 1, button: 0, isPrimary: true }));
        ev('pointerdown', 2, 2); ev('pointermove', box.width - 2, box.height - 2); ev('pointerup', box.width - 2, box.height - 2); await until(() => q('[data-model-stack-from="box"]'), 'what the rectangle met'); await wait(500); await shot('markerade', { show: '.dm-right [data-model-stack]' });
        // The model drawn anew after a save, as an approval leaves it: the same are marked.
        await D.require('data/datasets').save(ds.id); await wait(4000); await shot('efter-sparandet', { show: '.dm-right [data-model-stack]' });
      } },
      { name: 'p621-typ-och-aktor', async run() {
        const base = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); const walls = s.ids(base, 'IFCWALL');
        await s.draw(await s.model(adding(base, ["#9001=IFCWALLTYPE('0Scen62100000000000011',$,'Yttervägg 350',$,$,$,$,$,$,.STANDARD.);", "#9002=IFCORGANIZATION($,'Byggherren AB',$,$,$);", "#9003=IFCACTOR('0Scen62100000000000012',$,'Byggherre',$,$,#9002);",
          "#9004=IFCGROUP('0Scen62100000000000013',$,'Etapp 1',$,$);", `#9005=IFCRELASSIGNSTOGROUP('0Scen62100000000000014',$,$,$,(#${walls[0]},#${walls[1]}),$,#9004);`, "#9006=IFCCLASSIFICATION($,$,$,'Egen indelning',$,$,$);", "#9007=IFCCLASSIFICATIONREFERENCE($,'E1','Etapper',#9006,$,$);", "#9008=IFCRELASSOCIATESCLASSIFICATION('0Scen62100000000000015',$,$,$,(#9004),#9007);"]), 'Kvarnen A-modell'));
        const section = await until(() => q('.dm-left dm-collapsible[data-pane-section="structure"]'), 'Struktur'); if (!section.details.open) section.querySelector('summary').click();
        for (const [label, structure, words, shows] of [['typ', 'types', /Yttervägg 350/, ''], ['aktor', 'organisation', /Byggherre/, ''], ['borttagning-nekad', 'groups', /Etapp 1/, ' [data-record-remove-why]']]) {
          await until(() => { const c = q('[data-model-structure-choose]'); return c && (c.options || []).some((o) => o.value === structure); }, 'the structure ' + structure); await set('[data-model-structure-choose]', structure);
          (await until(() => all('[data-model-structure-tree] [role="treeitem"]').find((x) => words.test(x.textContent || '')), label)).click(); await until(() => { const c = q('.dm-right [data-record-card]'); return c && words.test(Array.from(c.querySelectorAll('dm-input'), (x) => x.value).join(' ')) && (!shows || c.querySelector(shows)); }, 'the card'); await shot(label, { show: '.dm-right [data-record-card]' + shows });
        }
      } },
      { name: 'p729-byggnadsformaten', async run() {
        const base = D.require('tests/fixtures/drawing-house').ifcText({ style: true, map: [674000, 6580000] }); const ds = await s.model(base, 'Kvarnen A-modell'); await s.mode('exportera', ds); D.require('platform/files').download = () => {};
        for (const [label, format] of [['cityjson', 'model-cityjson'], ['byggnad', 'model-byggnad']]) {
          const sel = await until(() => all('.dm-center dm-select').find((x) => x.options.some((o) => o.value === format)), format); sel.value = format; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(500); await shot(label);
          for (const el of all('.dm-toast')) el.remove(); press('[data-course="export"]'); await until(() => q('.dm-toast'), 'the answer', 60000); await shot(label + '-svaret');
        }
      } },
      // What the ninth and tenth rounds brought: Väg och spår, corners by number, the analysis model, resources, photos, the model apart, a server's template and choices.
      { name: 'natt4-vagkropp', async run() {
        await s.draw(await s.model(D.require('tests/fixtures/drawing-house').ifcText({}).replace("(('IFC4'))", "(('IFC4X3_ADD2'))"), 'Kvarnen med väg')); await storey(); const kind = '[data-model-tools-build="sweep.kind"]';
        const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; view.map.getView().setCenter([8, 6]); view.map.getView().setResolution(view.map.getView().getResolution() * 3.5); view.map.renderSync(); await wait(300);
        await s.menu('build', 'alignment'); await set('[data-model-tools-build="alignment.radius"]', '12'); await clicks([[-14, -5], [14, -5], [26, 12], [26, 12]]); await until(() => q('dialog[open] [data-line-form]'), 'the line\'s dialog');
        press('[data-line-start="profile"]'); await wait(300); await set('[data-line-cell="profile.height.1"]', '1'); press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => !q('dialog[open]'), 'the line saved'); await wait(500);
        await s.menu('build', 'sweep'); await set(kind, 'road'); await clicks([[-10, -5]]); await hover([16, -4]); await shot('svepas', { show: '.dm-right ' + kind }); await clicks([[16, -4]]); await wait(500); await shot('svept', { show: '.dm-right [data-ai-changes]' });
        await set(kind, 'own'); press('[data-model-tools-build="sweep.profile"]'); const pad = await until(() => q('dialog[open] [data-profile-form] svg'), 'the profile\'s drawing'); await shot('egen-profil-tom');
        const corner = async (x, y) => { const box = pad.getBoundingClientRect(); pad.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: box.left + x / 400 * box.width, clientY: box.top + y / 400 * box.height })); await wait(80); };
        for (const [x, y] of [[200, 200], [140, 200], [140, 100], [200, 60]]) await corner(x, y); await shot('egen-profil');
        await set('dialog[open] [data-profile-cell="1.2"]', '12'); press('dialog[open] [data-profile="hole.add"]'); await wait(300); await set('dialog[open] [data-profile="start"]', 'round'); await wait(300); await shot('egen-profil-hal-fel'); for (const [c, v] of [['0.0', '30'], ['0.1', '25'], ['0.2', '2.9'], ['1.0', '20'], ['1.1', '35'], ['1.2', '2.9'], ['2.0', '10'], ['2.1', '25'], ['2.2', '2.9'], ['3.0', '20'], ['3.1', '15'], ['3.2', '2.9']]) await set(`dialog[open] [data-profile-cell="${c}"]`, v); await shot('egen-profil-hal');
        press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => !q('dialog[open]'), 'the profile kept'); await clicks([[-10, -5]]); await hover([16, -4]); await shot('egen-svepas', { show: '.dm-right ' + kind });
      } },
      // A T of two roads (Väg 30): the tool, the dialog for a junction and for a roundabout, the steps, and the core's file made beforehand after Godkänn (P-2222).
      { name: 'korsning', async run() {
        const fixture = D.require('tests/fixtures/junction-fixture'); const [base, drawn] = [await fixture.text(0), await fixture.text(1)]; const { bridge } = await D.ensure(['engines'], () => D.require('data/python-bridge')); const field = (/** @type {string} */ key) => `dialog[open] [data-junction-field="${key}"]`;
        const shown = () => { const x = q('[data-model-plan] .dm-model-plan-map'); return x && x._dmStorey; };
        const road = async () => { q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } })); await until(shown, 'a plan'); const item = await until(() => { const m = q('[data-model-tools-storey]'); return m && m.items().find((/** @type {any} */ x) => x.icon === 'route' && x.label === 'Väg'); }, 'the road among the plans'); item.onSelect(); await until(() => shown() && shown().name === item.id, 'the road\'s plan'); await wait(800); };
        await s.draw(await s.model(base, 'Storgatan och Lillgatan')); await wait(800); await shot('vagarna-3d'); await road(); const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; view.map.getView().setCenter([60, 12]); view.map.getView().setResolution(0.12); view.map.renderSync(); await wait(500);
        await s.menu('build', 'junction'); await until(() => q('[data-model-tools-build="junction.go"]'), 'Korsning'); await hover([60, 30]); await shot('verktyget', { show: '.dm-right [data-model-tools-build="junction.go"]' });
        const told = (/** @type {string} */ what) => until(() => { const f = q('dialog[open] [data-junction-facts]'); return f && f.querySelector(what) && f.querySelector('[data-junction-cuts]'); }, 'what the dialog says', 60000);
        await clicks([[60, 30]]); await told('[data-junction-angle]'); await shot('dialogen'); for (const x of all('dialog[open] [data-junction-group]')) x.open = true; await wait(300); await shot('dialogen-lager', { show: field('margin') }); await shot('dialogen-besked', { show: 'dialog[open] [data-junction-not]' });
        await set(field('radius'), '4'); await wait(300); await told('[data-junction-angle]'); await shot('liten-radie', { show: 'dialog[open] [data-junction-sketch]' }); await set(field('radius'), '80'); await until(() => q('dialog[open] [data-junction-error]') && !q('dialog[open] [data-junction-error]').hidden, 'the refusal'); await shot('for-stor-radie', { show: 'dialog[open] [data-junction-error]' });
        await set(field('radius'), '12'); await set(field('speed'), '80'); await set(field('split'), true); await until(() => q(field('corner.2')), 'the corners'); await set(field('corner.2'), '6'); await told('[data-junction-approach]'); await shot('egna-horn', { show: field('corner.2') }); await shot('egna-horn-bilden', { show: 'dialog[open] [data-junction-sketch]' }); await shot('egna-horn-besked', { show: 'dialog[open] [data-junction-sides]' }); await set(field('split'), false);
        await set(field('radius'), '12'); await set(field('kind'), 'roundabout'); await told('[data-junction-arms]'); await shot('cirkulation'); await shot('cirkulation-besked', { show: 'dialog[open] [data-junction-sketch]' }); await set(field('vehicle'), 'Lps'); await told('[data-junction-outer]'); await shot('cirkulation-ytterradie', { show: 'dialog[open] [data-junction-outer]' });
        await set(field('kind'), 'junction'); await told('[data-junction-angle]'); press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => !q('dialog[open]') && q('[data-ai-preview]') && !q('[data-ai-preview]').disabled, 'the steps'); await wait(800); await shot('stegen', { show: '[data-ai-preview]' });
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:3d' } })); await wait(1200); await shot('stegen-3d'); const real = bridge.runIfcChangeset; const was = bridge.state; bridge.state = 'ready';
        const had = new Set(s.ids(base, 'IFCCOURSE').concat(s.ids(base, 'IFCKERB'))); const made = ['IfcCourse', 'IfcKerb', 'IfcRoadPart'].flatMap((cls) => s.ids(drawn, cls.toUpperCase()).filter((id) => !had.has(id)).map((id) => ({ id, ifc_class: cls })));
        bridge.runIfcChangeset = async (/** @type {any[]} */ changes) => ({ bytes: new TextEncoder().encode(drawn), info: { elements: 5, entities: 60, file: 'korsning.ifc', operations: changes.length, created: made, changed: [], deleted: [], findings: [], errors: 0 }, log: [] });
        try {
          press('[data-ai-preview]'); await until(() => q('[data-ai-approve]') && !q('[data-ai-approve]').disabled, 'the preview', 60000); await wait(1500); await shot('forhandsvisning-3d'); press('[data-ai-approve]'); await wait(800); if (q('dialog[open] dm-button[variant="danger"]')) press('dialog[open] dm-button[variant="danger"]');
          await until(() => !q('[data-ai-approve]') && q('[data-model-frame] .dm-model-host canvas') && !q('.dm-model-still, .dm-model-loading'), 'the new version', 60000); await wait(1500); await shot('godkand-3d');
        } finally { bridge.runIfcChangeset = real; bridge.state = was; }
        await road(); const after = q('[data-model-plan] .dm-model-plan-map')._dmStorey; after.map.getView().setCenter([60, 8]); after.map.getView().setResolution(0.06); after.map.renderSync(); await wait(800); await shot('godkand-2d');
      } },
      // The road's crossfall out of its line's events, refused while they do not say how it changes, the slope read from its layers, and traffic islands (P-2220).
      { name: 'korsning-skevning', async run() {
        const fixture = D.require('tests/fixtures/junction-fixture'); const base = await fixture.text(0); const field = (/** @type {string} */ key) => `dialog[open] [data-junction-field="${key}"]`; const told = (/** @type {string} */ what) => until(() => { const f = q('dialog[open] [data-junction-facts]'); return f && f.querySelector(what) && f.querySelector('[data-junction-cuts]'); }, 'what the dialog says: ' + what, 60000);
        const ask = async (/** @type {string} */ text, /** @type {string} */ name) => { await s.draw(await s.model(text, name)); await wait(600); await s.menu('build', 'junction'); const go = '[data-model-tools-build="junction.go"]'; await until(() => q(go) && !q(go).disabled, 'Korsning'); press(go); await until(() => q(field('mainwidth')), 'the dialog'); };
        await ask(fixture.banked(base, false), 'Storgatan utan övergång'); await until(() => q('dialog[open] [data-junction-error]') && !q('dialog[open] [data-junction-error]').hidden, 'the refusal'); await shot('fel-om-overgangen'); await shot('fel-om-overgangen-raden', { show: 'dialog[open] [data-junction-error]' }); press('dialog[open] .dm-dialog-actions dm-button:not([variant="primary"])'); await until(() => !q('dialog[open]'), 'the dialog closed');
        await ask(fixture.banked(base, true), 'Storgatan med skevning'); await told('[data-junction-crossfall]'); await shot('reglaget', { show: field('events') }); await shot('tvarfall-besked', { show: 'dialog[open] [data-junction-crossfall]' }); await shot('vilplan', { show: 'dialog[open] [data-junction-rest]' }); for (const x of all('dialog[open] [data-junction-group]')) x.open = true; await wait(300); await shot('last-lutning', { show: field('layerside') });
        await set(field('islands'), true); await wait(300); await told('[data-junction-refuges]'); await shot('trafiko', { show: field('islandwidth') }); await shot('trafiko-bilden', { show: 'dialog[open] [data-junction-sketch]' }); await shot('trafiko-besked', { show: 'dialog[open] [data-junction-refuges]' }); await shot('trafiko-ingar-inte', { show: 'dialog[open] [data-junction-not]' }); await set(field('vehicle'), 'Lps'); await wait(300); await told('[data-junction-traffic]'); await shot('trafiko-for-stort-fordon', { show: 'dialog[open] [data-junction-traffic]' });
        await set(field('vehicle'), 'P'); await set(field('kind'), 'roundabout'); await wait(300); await told('[data-junction-arms]'); await shot('cirkulation-trafikoar', { show: 'dialog[open] [data-junction-sketch]' }); await shot('cirkulation-vilplan', { show: 'dialog[open] [data-junction-rest]' }); await set(field('kind'), 'junction'); await told('[data-junction-angle]'); press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => !q('dialog[open]') && q('[data-ai-preview]') && !q('[data-ai-preview]').disabled, 'the steps'); await wait(800); await shot('stegen', { show: '[data-ai-preview]' });
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } })); await wait(1200); await shot('stegen-2d');
      } },
      // A turnout on a straight line: its tracks and its rows of sleepers in the plan before the preview.
      { name: 'vaxel', async run() {
        const base = await D.require('tests/fixtures/junction-fixture').text(0); const shown = () => { const x = q('[data-model-plan] .dm-model-plan-map'); return x && x._dmStorey; }; await s.draw(await s.model(base, 'Spåret')); await wait(600);
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } })); await until(shown, 'a plan'); const item = await until(() => { const m = q('[data-model-tools-storey]'); return m && m.items().find((/** @type {any} */ x) => x.icon === 'route' && x.label === 'Väg'); }, 'the road among the plans'); item.onSelect(); await until(() => shown() && shown().name === item.id, 'the road\'s plan'); await wait(800);
        const map = shown().map; map.getView().setCenter([28, 0]); map.getView().setResolution(0.08); map.renderSync(); await wait(400); await s.menu('build', 'turnout'); const at = '[data-model-tools-build="turnout.model"]'; await until(() => q(at), 'Växel'); await shot('verktyget', { show: '.dm-right ' + at });
        await clicks([[8, 0]]); await hover([20, 3]); await shot('ritas', { show: '.dm-right ' + at }); await clicks([[20, 3]]); await wait(800); await shot('lagd', { show: '.dm-right [data-ai-changes]' }); await hover([20, 12]); const near = shown().map; near.getView().setCenter([30, 1]); near.getView().setResolution(0.03); near.renderSync(); await wait(500); await shot('slipersraderna');
      } },
      // A scissors crossover between two parallel tracks (P-2208): the tool, its sketch, its rails and sleepers in the plan and in 3D.
      { name: 'kryssvaxel', async run() {
        await s.draw(await s.model(D.require('tests/fixtures/drawing-house').ifcText({}).replace("(('IFC4'))", "(('IFC4X3_ADD2'))"), 'Kvarnen vid spåret')); await storey(); const look = async (/** @type {number[]} */ at, /** @type {number} */ size) => { const { map } = q('[data-model-plan] .dm-model-plan-map')._dmStorey; map.getView().setCenter(at); map.getView().setResolution(size); map.renderSync(); await wait(500); }; await look([3, -14], 0.1);
        await s.menu('build', 'alignment'); for (const y of [-20, -15.5]) { await clicks([[-31, y], [37, y], [37, y]]); await until(() => q('dialog[open] [data-line-form]'), 'the line\'s dialog'); press('[data-line-start="profile"]'); await wait(300); press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => !q('dialog[open]'), 'the line saved'); await wait(500); }
        const at = '[data-model-tools-build="turnout.model"]'; await s.menu('build', 'turnout'); await until(() => q(at), 'Växel'); await set(at, 'KRYSSVX-60E-208-1:9'); await wait(300); await shot('verktyget', { show: '.dm-right ' + at }); await clicks([[-29, -20]]); await hover([-15, -17]); await shot('ritas', { show: '.dm-right [data-model-tools-build="turnout.check"]' }); await clicks([[-15, -17]]); await wait(800); await hover([3, -5]); await shot('lagd', { show: '.dm-right [data-ai-changes]' }); await look([2.8, -17.75], 0.025); await shot('sparkorsningen');
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:3d' } })); await until(() => q('[data-model-frame] .dm-model-host canvas') && !q('.dm-model-still, .dm-model-loading'), 'in 3D', 60000); await wait(2000); await shot('i-3d');
      } },
      // A slip crossing where two tracks cross at 1:9 (P-2342, P-2415): the tool, its sketch, the curves and rails in the plan and in 3D.
      { name: 'korsningsvaxel', async run() {
        await s.draw(await s.model(D.require('tests/fixtures/drawing-house').ifcText({}).replace("(('IFC4'))", "(('IFC4X3_ADD2'))"), 'Kvarnen vid spåret')); await storey(); const look = async (/** @type {number[]} */ at, /** @type {number} */ size) => { const { map } = q('[data-model-plan] .dm-model-plan-map')._dmStorey; map.getView().setCenter(at); map.getView().setResolution(size); map.renderSync(); await wait(500); }; await look([3, -14], 0.1);
        await s.menu('build', 'alignment'); for (const [y, way] of [[-17, 0], [-17 - 34 / 9, Math.atan(1 / 9) * 180 / Math.PI]]) {
          await clicks([[-31, -19], [37, -19], [37, -19]]); await until(() => q('dialog[open] [data-line-form]'), 'the line\'s dialog'); for (const [key, v] of /** @type {any[]} */ ([['x', -31], ['y', y], ['direction', way]])) await set(`dialog[open] [data-line-field="${key}"]`, String(Math.round(v * 1e6) / 1e6).replace('.', ','));
          press('[data-line-start="profile"]'); await wait(300); press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => !q('dialog[open]'), 'the line saved'); await wait(500);
        }
        const at = '[data-model-tools-build="turnout.model"]'; await s.menu('build', 'turnout'); await until(() => q(at), 'Växel'); await set(at, 'DKV-S54-190-1:9'); await wait(300); await shot('verktyget', { show: '.dm-right ' + at }); await hover([3, -17]); await shot('ritas'); await clicks([[3, -17]]); await wait(800); await hover([3, -5]); await shot('lagd', { show: '.dm-right [data-ai-changes]' }); await look([3, -17], 0.04); await shot('i-plan');
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:3d' } })); await until(() => q('[data-model-frame] .dm-model-host canvas') && !q('.dm-model-still, .dm-model-loading'), 'in 3D', 60000); await wait(2000); await shot('i-3d');
      } },
      // A space kept free over a road, see-through so that the road is seen, and hidden with the view's menu (G757, P-2415).
      { name: 'fritt-utrymme', async run() {
        const f = D.require('tests/fixtures/small-ifc').start({ name: 'fritt.ifc' }); const road = f.add(`IFCCOURSE('${f.G()}',$,'Slitlager',$,$,#${f.place(0, 0, 0)},#${f.box(40, 6, 0.2)},$,.PAVEMENT.)`); const car = f.add(`IFCVIRTUALELEMENT('${f.G()}',$,'Körspår Lbn',$,$,#${f.place(0, 0, 0.2)},#${f.box(30, 4, 2.6)},$,.CLEARANCE.)`); const sign = f.add(`IFCWALL('${f.G()}',$,'Mur',$,$,#${f.place(5, 0, 0.2)},#${f.box(1, 1, 1.2)},$,$)`); f.contain(f.storeys[0], [road, car, sign]);
        const ds = await s.model(f.text().replace("(('IFC4'))", "(('IFC4X3_ADD2'))"), 'Infarten med körspår'); await s.draw(ds, [car]); await shot('valt'); const host = q('[data-model-frame] .dm-model-host:not(.dm-model-plan)'); host.focus(); host.dispatchEvent(new KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true, cancelable: true })); const item = await until(() => document.querySelector('[data-menu-item="hide"]'), 'the menu'); await shot('menyn'); /** @type {any} */ (item).click(); await until(() => q('[data-model-away]'), 'hidden'); await wait(500); await shot('dolt'); press('[data-model-away-show]'); await wait(500); await shot('igen');
      } },
      // More steps than the panel holds: the buttons stand at the foot, and the steps go in under them (P-2341).
      { name: 'andringslistan', widths: [390], async run() {
        await s.draw(await s.drawn({ style: true })); await storey(); await s.menu('build', 'wall'); for (let i = 0; i < 14; i++) { await clicks([[0.4 + i * 0.35, 5], [0.4 + i * 0.35, 7.5]]); const done = q('[data-model-tools-finish]'); if (done && !done.disabled) press(done); await wait(150); }
        (await until(() => q('.dm-right [data-ai-steps-run] details'), 'the steps')).open = true; await until(() => all('.dm-right [data-changes-step-drop]').length >= 12, 'each step'); await shot('vid-foten', { show: '.dm-right [data-changes-step-drop="4"]' });
        // The one half under the buttons: as a person may leave it.
        const half = () => { const bar = q('.dm-right [data-ai-change-buttons]'); const box = bar.closest('.dm-pane-body'); const x = q('.dm-right [data-changes-step-drop="9"]').getBoundingClientRect(); box.scrollTop += x.top + x.height / 2 - bar.getBoundingClientRect().top; };
        await shot('halvt-under', { show: '.dm-right [data-changes-step-drop="4"]', after: half });
      } },
      // A culvert along a line in its three forms, and sleepers under a track with rails (P-2270).
      ...['trumma', 'slipers'].map((name) => ({ name, async run() {
        await s.draw(await s.model(D.require('tests/fixtures/drawing-house').ifcText({}).replace("(('IFC4'))", "(('IFC4X3_ADD2'))"), name === 'trumma' ? 'Kvarnen med trumma' : 'Kvarnen med spår')); await storey(); const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; view.map.getView().setCenter([8, 6]); view.map.getView().setResolution(view.map.getView().getResolution() * 3.5); view.map.renderSync(); await wait(300);
        await s.menu('build', 'alignment'); await set('[data-model-tools-build="alignment.radius"]', '12'); await clicks([[-14, -5], [14, -5], [26, 12], [26, 12]]); await until(() => q('dialog[open] [data-line-form]'), 'the line\'s dialog'); press('[data-line-start="profile"]'); await wait(300); await set('[data-line-cell="profile.height.1"]', '1'); press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => !q('dialog[open]'), 'the line saved'); await wait(500);
        const to3d = async (/** @type {string} */ label) => { q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:3d' } })); await until(() => q('[data-model-frame] .dm-model-host canvas') && !q('.dm-model-still, .dm-model-loading'), 'in 3D', 60000); await wait(2000); await shot(label); };
        if (name === 'trumma') {
          const at = (/** @type {string} */ key) => `[data-model-tools-build="sweep.${key}"]`; await s.menu('build', 'sweep'); await set(at('kind'), 'culvert'); await wait(300); await shot('rund', { show: '.dm-right ' + at('form') }); await clicks([[-10, -5]]); await hover([-2, -5]); await shot('ritas', { show: '.dm-right ' + at('top') }); await clicks([[-2, -5]]); await wait(500);
          await set(at('form'), 'box'); await wait(300); await shot('lada', { show: '.dm-right ' + at('height') }); await clicks([[2, -5], [8, -5]]); await wait(500); await set(at('form'), 'vault'); await set(at('endwidth'), '2.4'); await wait(300); await shot('valv', { show: '.dm-right ' + at('endwidth') }); await clicks([[14, -4], [24, 6]]); await wait(500); await shot('stegen', { show: '.dm-right [data-ai-changes]' }); await to3d('i-3d');
        } else {
          const at = (/** @type {string} */ key) => `[data-model-tools-build="sleepers.${key}"]`; await s.menu('build', 'sweep'); press('[data-model-tools-build="sweep.whole"]'); await wait(500); await s.menu('build', 'sleepers'); await wait(300); await shot('verktyget', { show: '.dm-right ' + at('spacing') }); await clicks([[-10, -5]]); await hover([22, 4]); await shot('ritas', { show: '.dm-right ' + at('whole') });
          await set(at('over'), 'rail'); await set(at('material'), 'wood'); await wait(300); await shot('over-ralen', { show: '.dm-right ' + at('over') }); await clicks([[22, 4]]); await wait(600); await shot('lagda', { show: '.dm-right [data-ai-changes]' }); await to3d('i-3d');
        }
      } })),
      { name: 'natt4-numrerade-horn', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({ style: true, meet: true }); await s.draw(await s.model(text, 'Kvarnen A-modell'), s.ids(text, 'IFCWALL')); await storey(); const kind = '[data-model-tools-form="join.kind"]';
        await s.menu('modify', 'join'); await set(kind, 'butt'); await until(() => q('[data-model-tools-corner-of="0"]'), 'the corners'); await shot('hornen', { show: '.dm-right ' + kind });
        await set('[data-model-tools-corner-of="0"]', 'second'); await set('[data-model-tools-corner-of="1"]', 'none'); press('[data-model-tools-form="join.go"]'); await wait(600); await shot('fogade', { show: '.dm-right [data-ai-changes]' });
      } },
      { name: 'natt4-analysmodell', async run() {
        const part = '[data-model-inspector-section="analysis"]'; await s.draw(await s.model(D.require('tests/fixtures/analysis-models').IFC4.text, 'Portalram')); (await until(() => q(part), 'the section')).reveal(); await until(() => q(part + ' [data-analysis-item]'), 'the analysis model', 60000);
        await shot('inspektoren', { show: part }); await shot('i-3d'); press(part + ' [data-analysis-add="load"]'); await until(() => q('[data-analysis-form="load"]'), 'a load'); await shot('ny-last', { show: '[data-analysis-form="load"]' });
      } },
      { name: 'natt4-analysmodell-ritas', async run() {
        const what = '[data-model-tools-build="analysis.what"]'; await s.draw(await s.drawn({ style: true })); await storey(); await s.menu('build', 'analysis'); await until(() => q(what), 'the form', 60000); await shot('valj', { show: '.dm-right ' + what });
        await clicks([[1, 1]]); await wait(600); await clicks([[4, 1]]); await wait(600); await hover([4, 4]); await shot('ritas', { show: '.dm-right ' + what }); await shot('andringar', { show: '.dm-right [data-ai-changes]' });
        await set(what, 'node'); await clicks([[1, 1]]); await wait(600); const part = '.dm-right [data-model-inspector-section="analysis"]'; const field = (key) => part + ` [data-op-field="${key}"]`;
        (await until(() => q(part), 'the section')).reveal(); press(await until(() => q(part + ' [data-analysis-add="group"]'), 'the load groups')); await set(field('name'), 'Nyttig last'); press(part + ' [data-op-go]'); await wait(800);
        press(await until(() => q(part + ' [data-analysis-add="load"]'), 'the loads')); const on = await until(() => q(field('on')), 'what it lies on'); await set(field('on'), on.options[on.options.length - 1].value); await set(field('force'), '0 0 -5'); press(part + ' [data-op-go]'); await wait(800);
        await shot('stod-och-last', { show: part }); await shot('i-planen');
      } },
      { name: 'natt4-resurser-och-mal', async run() {
        const form = (list) => `[data-resource-form="${list}"]`; const field = (list, key) => `${form(list)} [data-resource-field="${key}"]`; const ds = await s.model(planned(), 'Kvarnen med tidplan'); await s.draw(ds);
        press('[data-model-schedule4d-toggle]'); await until(() => q('[data-gantt]'), 'the chart', 60000); press('[data-gantt-pick="9220"]'); await wait(600);
        D.require('tests/open-check').schedule(document, 'resource'); await until(() => q(field('resources', 'name')), 'Resurser', 60000); await shot('resurser', { show: form('resources') });
        await set(field('resources', 'name'), 'Montörer'); await set(field('resources', 'work'), '40'); await set(field('resources', 'usage'), '3'); await shot('resurs-ifylld', { show: form('resources') }); press(form('resources') + ' [data-resource-go]'); await wait(1000); await shot('resurs-lagd', { show: '.dm-right [data-ai-changes]' });
        D.require('tests/open-check').schedule(document, 'objective'); await until(() => q(field('objectives', 'name')), 'Mål och krav', 60000); await set(field('objectives', 'name'), 'Tyst sovrum'); if (!q('[data-resource-metric]')) { press('[data-resource-metric-add]'); await wait(300); }
        await shot('mal', { show: form('objectives') });
      } },
      { name: 'natt4-foto-passas-in', take: ['photo-fit', 'photo fit: in Kontrollera corners clicked'], at: [['forsta', 'for (const c of chosen) {', '', '.dm-center [data-photo-fit-step]'], ['passad', 'const c = view.state.cam;', '', '.dm-center [data-photo-fit-step]']] },
      { name: 'natt4-isar-och-tre-hall', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); const ids = s.ids(text, 'IFCWALL'); await s.open(await s.model(text, 'Kvarnen A-modell'), ids);
        press('[data-model-scene-toggle]'); await until(() => q('.dm-right [data-model-spread] input'), '3D-bilden'); await set('[data-model-spread] input', '1'); await wait(1500); await shot('isar', { show: '.dm-right [data-model-spread]' });
        await set('[data-model-spread] input', '0'); await wait(800); const sw = q('[data-model-sides]'); sw.checked = true; sw.dispatchEvent(new Event('change', { bubbles: true })); await until(() => all('[data-model-side-drawn]').length === 3, 'the small views'); await wait(500); await shot('tre-hall');
      } },
      { name: 'natt4-mall-for-behallare', take: ['server-revisions', 'gets the Swedish template from its manager'], at: [['valj', "await answer('template', t('cde.template.go'), (body) => { assert.ok", serverDialog('template')], ['nekad', 'w.manager = true;']] },
      { name: 'natt5-krav-fore-publicering', take: ['server-revisions', 'a whole information model is published container by container'], at: [['ouppfyllda', "await answer('model-publish', t('cde.model.publish.go', { n: 2 })", serverDialog('model-publish')]] },
      { name: 'natt5-identifierarens-delar', take: ['server-send', 'a dataset dropped on a folder becomes a container there'], at: [['tom', "await answer('create', t('cde.container.new.send'), (body) => {", serverDialog('create')], ['saknas', "assert.ok(!seen.some((r) => r.method === 'POST' && /\\/containers$/.test(r.url)), 'nothing went');"]] },
      // OpenCDE servers whose answers cannot be used (P-925): the addresses typed, and what to ask the vendor for.
      { name: 'p925-olasligt-svar', take: ['opencde-answers', 'an answer the browser may not read is told'], at: [['kortet', "type(card, 'authUrl', LOGIN + '/authorize'); type(card, 'tokenUrl'", '', '[data-cde-addresses]'], ['fel-adress', "assert.equal(connector.auth.authUrl, undefined, 'nothing taken');", '', '[data-cde-addresses] .dm-error']] },
      { name: 'p925-trasig-json', take: ['opencde-answers', 'broken JSON is never repaired'], at: [['kortet', "assert.ok(!card.querySelector('[data-cde-address=", '', '[data-cde-addresses]']] },
      { name: 'p925-leverantoren', take: ['opencde-answers', 'the form says what to ask the vendor for'], at: [['listan', 'const text = box().textContent;', '', '[data-cde-vendor]']] },
      { name: 'natt5-inget-team', take: ['cde-team', 'a new document without a team in a project with teams'], at: [['sant', 'assert.ok(told.includes(word)', '', '[data-cde-done]']] },
      { name: 'p847-agarhistorik', take: ['ifc-merge', 'an owner history decided by itself is listed'], first: ['ifc merge in Dela: a proposal on a base'], at: [['raden', 'assert.equal(snippet().base.version_index, 3);', '', '[data-cde-merge-resolved]']] },
      { name: 'containrar-kodlistor', take: ['server-revisions', 'a manager writes the project'], at: [['fel-i-koderna', "assert.ok(errorOf(part('[data-lists-types]'))", '', '[data-server-dialog="lists"]'], ['klar', "w.manager = true;", "document.querySelector('dialog[open] [data-lists-part=\"part.identifier\"]').open = false; for (const p of document.querySelectorAll('dialog[open] [data-lists-part]')) if (p.dataset.listsPart !== 'part.identifier') p.open = true;", '[data-server-dialog="lists"]'],
        ['flytt', "await answer('move', t('common.cancel'), (body) => { const note", serverDialog('move')]] },
      { name: 'natt4-krockar', take: ['ifc-merge', 'Skicka som version on a base'], first: ['ifc merge in Dela: a proposal on a base'], at: [['val-per-rad', "const c5 = corpus.cases['05-same", '', '[data-cde-merge="conflicts"]'],
        ['serverns-krockar', 'const report = await waitFor(', "await waitFor(() => panel.el.querySelector('[data-cde-conflicts] [data-cde-merge-choices]'), 5000, 'the choices');", '[data-cde-conflicts]'], ['skalen', 'assert.ok(!/something_new', '', '[data-cde-conflicts]']] },
      // The pictures asked for in the reports of the builders (P-632, P-650, P-653, P-657, P-660, P-668, P-684, P-688).
      { name: 'p650-ritningar', async run() {
        await sheets(await s.drawn({ style: true, arc: true, dimension: true })); await drawnSheet(); await shot('plan', { show: '[data-drawing-preview]' }); await set('[data-drawing-measures]', 'both'); await set('[data-drawing-above]', '1.2'); await drawnSheet(); await shot('matt-och-ovanfor', { show: '[data-drawing-preview]' }); await shot('formularet', { show: '.dm-right [data-drawing-measures]' });
        const pick = q('[data-drawing-pick]'); for (const [label, words] of [['sektion', /sektion/i], ['fasad', /fasad/i]]) { const o = pick.options.find((x) => words.test(x.label)); if (!o) throw new Error('no ' + label + ' among ' + pick.options.map((x) => x.label).join(', ')); await set('[data-drawing-pick]', o.value); await drawnSheet(); await shot(String(label), { show: '[data-drawing-preview]' }); }
        await set('[data-drawing-pick]', '0'); await drawnSheet(); await set('[data-drawing-note]', 'Ny balk'); press('[data-drawing-leader-add]'); await wait(300); at([2, 5]); await wait(300); at([3, 3]); await until(() => q('[data-drawing-note-row="0"]'), 'the text'); await drawnSheet(); await shot('ledartext', { show: '.dm-right [data-drawing-note-row]' });
        press('[data-drawing-detail]'); await wait(300); at([0, 0]); await wait(300); at([2, 1]); await until(() => /1:(5|10|20)\b/.test(q('[data-drawing-about]').textContent), 'the detail', 60000); await drawnSheet(); await shot('detalj', { show: '[data-drawing-preview]' });
        await set('[data-drawing-pick]', '0'); await drawnSheet(); await set('[data-drawing-kind]', 'ceiling'); await drawnSheet(); await shot('takplan', { show: '[data-drawing-preview]' });
      } },
      { name: 'p650-valt-matt', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({ style: true, dimension: true }); const [, dim] = /#(\d+)=IFCANNOTATION\([^\n]*'DIMENSION'/.exec(text) || []; const ds = await s.model(text, 'Kvarnen A-modell');
        await s.open(ds, [Number(dim)]); await shot('i-3d', { show: '.dm-right [data-model-class]' }); await storey(); await shot('i-planen');
      } },
      { name: 'p653-dxf-blad', take: ['dxf-in', 'Inhämta proposes the unit and the system'], at: [['forslag', "const select = field('crs')"], ['modellen', "choose('1');"], ['bladet', "assert.deepEqual(state(), [true, false], 'the layout alone')"]] },
      { name: 'p657-krockar', take: ['clash-federation', 'the tool in Kontrollera checks the linked models'], at: [['filerna', "press($('[data-clash-run]'));", "shell.store.set({ datasets: shell.store.get().datasets.map((d) => ({ 'Fed A': 'Exempel Arkitekter AB', 'Fed K': 'Exempel Konstruktion AB' })[d.name] ? Object.assign({}, d, { model: Object.assign({}, d.model, { parties: [{ organization: d.name === 'Fed A' ? 'Exempel Arkitekter AB' : 'Exempel Konstruktion AB' }] }) }) : d) });", '[data-clash-files]'], ['ansvarig', "// The groups: the wall has both clashes", "choose('[data-clash-by]', 'party'); await new Promise((r) => setTimeout(r, 300));", '[data-clash-result]'], ['godkannare', "assert.ok($('[data-clash-group-by]')", "choose('[data-clash-by]', 'discipline'); await new Promise((r) => setTimeout(r, 300));", '[data-clash-group-status]'], ['godkanda', '// The next run knows them.', '', '[data-clash-result]']] },
      { name: 'p89-brister', async run() {
        const file = D.require('tests/programs-fixture').file; const card = '.dm-right [data-card="defects"]'; const listed = () => until(() => q(card + ' [data-defects-counts]'), 'Brister', 90000);
        const ds = await s.model(file('revit').text, 'Hus ur Revit'); await s.mode('kontrollera', ds); press(await until(() => q(card + ' [data-defects-run]'), 'Samla bristerna')); await listed(); await wait(500); await shot('rattningar', { show: card });
        q(card + ' [data-defect="import/I02"]').open = true; await wait(300); await shot('forslag', { show: card + ' [data-defect="import/I02"]' });
        // Native IFC's report as Python gives it.
        const ops = await D.ensure(['model-new', 'engines', 'recipes'], () => D.require('data/ifc-ops')); const real = ops.nativeReportOf;
        ops.nativeReportOf = async () => ({ people: { count: 2, personal: 1, examples: [{ id: 5, guid: null, ifc_class: 'IfcPerson', name: null, found: 'IfcPerson: FamilyName' }] }, material: { count: 1, examples: [] }, georef: { count: 1, examples: [] },
          steps: [{ tool: 'assign', args: { ids: [1], storey: null, material: 'Betong' } }] });
        try { press(card + ' [data-defects-native]'); await until(() => q(card + ' [data-defect="native/people"]'), 'native IFC'); await wait(400); await shot('native', { show: card }); } finally { ops.nativeReportOf = real; }
        await D.require('data/datasets').updateMeta(ds.id, { source: { owner: 'other' } }); D.shell.store.set({ datasets: await D.require('data/datasets').list('all') }); await s.mode('hantera', ds); await s.mode('kontrollera', ds);
        press(await until(() => q(card + ' [data-defects-run]'), 'Samla bristerna')); await until(() => q(card + ' [data-defects-other]'), 'someone else\'s', 90000); await wait(400); await shot('annans', { show: card });
      } },
      { name: 'helhet-hallen', async run() {
        const { text, ids } = D.require('tests/fixtures/framed-hall').hall(); const ds = await s.model(text, 'Ramhallen'); await s.open(ds, [ids.c1]); const section = '.dm-right [data-whole-section]';
        await until(() => q(section), 'Helhet', 60000); await shot('del', { show: section });
        press(await until(() => q(section + ' [data-whole-action="enter"]'), 'Gå in')); await until(() => q('[data-whole-bar]:not([hidden])'), 'inside'); await wait(1200); await shot('inne-3d', { show: section });
        press(await until(() => q(section + ' [data-whole-action="enter"]'), 'the frame')); await wait(800); await storey(); await wait(800); await shot('inne-2d');
        press('[data-whole-done]'); await wait(600); await s.draw(ds, [ids.frame1]); const more = await until(() => q(section + ' [data-whole-more]'), 'Ändra helheten', 60000);
        await shot('ram-meny', { show: section, before: async () => { if (!q('.dm-menu')) press(q('.dm-right [data-whole-more]')); await wait(200); } }); if (q('.dm-menu')) press(more);
        q('.dm-right [data-whole-more]').items().find((x) => x.id === 'move').onSelect(); await wait(800); await shot('flytta');
      } },
      { name: 'fler-vaningar', async run() {
        const { text, ids } = D.require('tests/fixtures/through-house').house(); const ds = await s.model(text, 'Genomhuset'); await s.draw(ds, [ids.tall]); const ops = await D.ensure(['ai', 'model-new'], () => D.require('data/ifc-ops')); const real = ops.editInfoOf;
        const label = D.require('ui/i18n').t('model.structure.further.label'); await until(() => all('.dm-right *').some((x) => !x.children.length && x.textContent.trim() === label), 'the further storey', 30000); await shot('inspektor');
        // The storeys an element may belong to are Python's to say.
        const at = (id, guid, name) => ({ id, guid, ifc_class: 'IfcBuildingStorey', name, building: 'Hus' });
        ops.editInfoOf = async (_ds, id) => ({ parameters: { id, name: 'Genomgående pelare', type: null }, types: [], templates: [], further: { container: at(ids.plan1, 'a', 'Plan 1'), structures: [at(ids.plan2, 'b', 'Plan 2')], offered: [at(ids.plan3, 'c', 'Plan 3')] } });
        try { press(await until(() => q('.dm-right [data-model-edit-element]'), 'Ändra')); await until(() => q('[data-element-edit-further]'), 'Hör även till'); await wait(400); await shot('andra', { show: '[data-element-edit-further]' }); } finally { ops.editInfoOf = real; }
        await s.draw(ds, [ids.shaft]); await storey(); const m = await until(() => q('[data-model-tools-storey]'), 'the storeys'); m.items().find((x) => x.id === 'Plan 2').onSelect(); await until(() => { const x = q('[data-model-plan] .dm-model-plan-map'); return x && x._dmStorey && x._dmStorey.name === 'Plan 2'; }, 'Plan 2 in plan'); await wait(1000); await shot('ovre-planen');
        // What Välj innehållet asks when some of it stands on another storey (P-1242).
        const side = q('.dm-left dm-collapsible[data-pane-section="structure"]'); if (q('.dm-shell').getAttribute('data-left') === 'closed') press('[data-panel-toggle="left"]'); if (!side.details.open) side.querySelector('summary').click();
        const row = await until(() => all('[data-model-structure-tree] [role="treeitem"]').find((x) => /Plan 2/.test(x.textContent)), 'Struktur', 30000); row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true })); await until(() => q('dialog[open]'), 'the question'); await shot('valj-innehallet');
      } },
      { name: 'helhet-verktyget', async run() {
        const { text, ids } = D.require('tests/fixtures/framed-hall').hall(); await s.draw(await s.model(text, 'Ramhallen'), [ids.c1, ids.b1]); await storey(); await s.menu('modify', 'assembly'); await wait(600);
        await shot('delar', { show: '.dm-right [data-model-tools-build]' });
      } },
      { name: 'byggwebb-dialog', async run() {
        const told = /** @type {string[]} */ ([]); const toast = D.require('ui/overlays').toast; const show = toast.show; toast.show = (m, o) => { told.push(String(m)); return show.call(toast, m, o); };
        const ds = await s.house(); D.require('platform/files').download = () => {}; D.shell.store.set({ delaTab: 'publish' }); await s.mode('dela', ds); await until(() => q('[data-publish-as]'), 'the choice'); await D.require('tests/person').publishAs(document, 'byggweb'); await shot('dela', { show: '[data-byggweb-open]' }); press(await until(() => q('[data-byggweb-open]'), 'the row'));
        const next = () => { const list = all('dialog[open] .dm-dialog-actions dm-button'); press(list[list.length - 1]); }; await until(() => q('dialog[open]'), 'a dialog', 60000); await wait(500); if (!q('dialog[open] [data-byggweb]')) next(); await until(() => q('dialog[open] [data-byggweb]'), 'the choices', 60000).catch((err) => { throw new Error(err.message + '; told: ' + told.join(' | ')); }); await shot('utsidan');
        const scope = q('[data-byggweb-field="scope"]'); scope.value = 'whole'; scope.dispatchEvent(new Event('change')); q('[data-byggweb-field="ifcFile"]').checked = true; await wait(200); await shot('hela', { show: '[data-byggweb-part="facts"]' }); next(); await until(() => !q('dialog[open]') && told.length || q('dialog[open] [data-byggweb-over]'), 'the file or what to look over', 60000); if (q('dialog[open] [data-byggweb-over]')) { await shot('se-over'); next(); await until(() => told.length, 'the file made', 60000); } await wait(500); await shot('klar');
      } },
      { name: 'byggwebb-sidor', async run() {
        // The website unpacked in a folder and opened from file://, under its own Content-Security-Policy.
        const file = D.require('tests/house-fixture').house({ furniture: [['Köksbord', 0, [5, 3, 0], [6.4, 4, 0.75], 'TABLE'], ['Säng', 1, [5, 3, 3], [7, 4.6, 3.5], 'BED']] }); const ds = await s.model(file.text, 'Kvarnen A-modell'); await D.ensure(['byggwebb'], () => null); const web = D.require('docgen/building-web'); const m = await web.gather(ds.id);
        const make = async (o, m2 = m) => { const site = await web.build(await web.choose(m2, Object.assign(web.defaults(m2), { heading: 'Kvarnens nya hus', publisher: 'Arkitektkontoret', contact: 'info@example.invalid', stage: 'permit', day: '2026-12-23', lang: 'sv' }, o)), m2, { address: 'https://hus.example/bygglov/' }); const html = new TextDecoder().decode(site.entries['index.html']); const guid = (name) => (Object.entries(site.links.del).find(([, n]) => n === name) || ['?'])[0]; return { html, files: site.entries, guid }; };
        const drawn = "!!document.querySelector('#kartyta canvas') && document.getElementById('laddar').hidden"; const other = await s.model(D.require('tests/fixtures/drawing-house').ifcText({ gable: true }), 'Huset med tak'); const n = await web.gather(other.id); const outside = await make({}, n); await s.page('utsidan', outside.html, drawn, outside);
        const permit = await make({ scope: 'permit', rooms: true }, n); await s.page('vald-del', permit.html, drawn + " && document.querySelector('#valt h2').textContent === 'V5'", Object.assign({ hash: '#del/' + encodeURIComponent(permit.guid('V5')) }, permit));
        await s.page('ritning', permit.html, drawn + " && document.getElementById('ritning/plan-plan-1').open && !!document.querySelector('.vald .snitt, .vald text') || (document.getElementById('ritning/plan-plan-1').querySelectorAll('.snitt')[1].dispatchEvent(new MouseEvent('click', { bubbles: true })), document.getElementById('ritning/plan-plan-1').scrollIntoView(), false)", Object.assign({ hash: '#ritning/plan-plan-1' }, permit));
        const whole = await make({ scope: 'whole' }); const cut = "(() => { if (dmPage.viewer.cut) return true; const w = document.getElementById('snittval'); if (!dmPage || !document.querySelector('#kartyta canvas')) return false; document.getElementById('snitt').open = true; w.value = '2'; w.dispatchEvent(new Event('change')); return false; })()"; await s.page('snitt', whole.html, cut, whole);
        await s.page('qr', permit.html, "(() => { if (document.querySelector('#qrkod svg')) return true; const b = document.querySelector('#valt [data-qr=\"del\"]'); if (b) b.click(); return false; })()", Object.assign({ hash: '#del/' + encodeURIComponent(permit.guid('V1')) }, permit));
      } },
      { name: 'publicerat-sidor', async run() {
        // The pages as files of their own from file:// (tools/take_pictures.py): their scripts run, a script and a handler smuggled in do not.
        await s.app(); const datasets = D.require('data/datasets'); const { pageFor } = D.require('docgen/viewers'); const bad = '<script>window.dmBad=1</script><img src="x:" onerror="window.dmBad=2" alt="">';
        const places = await datasets.create({ name: 'Platser', columns: [{ name: 'namn', type: 'text' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }], rows: [['Björk', 20.26, 63.83], ['Ek', 20.4, 63.9]] });
        const filter = "(() => { const f = document.querySelector('.dm-v-filter'); f.value = 'björk'; f.dispatchEvent(new Event('input')); return [...document.querySelectorAll('.dm-v-table tbody tr')].filter((r) => r.style.display !== 'none').length === 1 && !window.dmBad; })()";
        const page = await (await pageFor(places.id)).text(); await s.page('karta', page.replace('</body>', bad + '</body>'), filter + " && !!document.querySelector('.dm-map canvas')");
        const charts = D.require('viz/charts'); const chart = charts.create('map', places, 'Karta med bakgrund'); chart.map = Object.assign(D.require('viz/leaflet').defaultMap(await datasets.columns(places.id), places), { basemap: 'osm' });
        await s.page('bakgrund', await (await D.require('viz/dashboards').toHtml({ name: 'Bakgrundskarta' }, { resolved: [{ chart }] })).text(), "!!document.querySelector('.dm-map canvas')");
        await s.page('dokument', D.require('docgen/builders').toHtml(D.require('docgen/markdown').parse('# Rapport\n\nEn text med **fet** stil.\n\n| Rum | m² |\n|---|---:|\n| Kök | 12 |\n'), { title: 'Rapport' }).replace('</body>', bad + '</body>'), "document.querySelector('td').textContent === 'Kök' && getComputedStyle(document.querySelector('th')).fontWeight === '600' && !window.dmBad");
      } },
      { name: 'p874-vaning-och-typ', async run() {
        const card = '.dm-right [data-card="defects"]'; const ds = await s.model(D.require('tests/fixtures/stray-house').house().text, 'Hus med lösa element'); await s.mode('kontrollera', ds);
        press(await until(() => q(card + ' [data-defects-run]'), 'Samla bristerna')); await until(() => q(card + ' [data-defect="health/H04"]'), 'Brister', 90000);
        for (const id of ['H04', 'H07']) { q(`${card} [data-defect="health/${id}"]`).open = true; await wait(300); await shot(id.toLowerCase(), { show: `${card} [data-defect="health/${id}"]` }); }
        press(card + ' [data-defect="health/H04"] [data-defect-mend]'); await until(() => D.shell.store.get().mode === 'rita', 'Rita'); await wait(4000); await shot('andringar');
      } },
      { name: 'p657-brister', async run() {
        const made = D.require('tests/house-fixture').house({ rail: false, app: 'Autodesk Revit 25.2.0.38 (SWE)' }); await s.mode('kontrollera', await s.model(made.text, 'Huset utan räcke'));
        press(await until(() => q('.dm-right [data-defects-run]'), 'Brister')); await until(() => q('[data-defect]'), 'the defects', 90000); await wait(500); await shot('kortet', { show: '[data-card="defects"]' });
        press('[data-defects-send]'); await until(() => q('dialog[open] [data-defects-send-dialog]'), 'the dialog'); await shot('skicka'); q('dialog[open]').close(); await wait(300);
        await until(() => D.require('tests/open-check').step(document, 'design'), 'Designkontroller'); press('[data-design-run]'); await until(() => q('[data-design-check]'), 'Designkontroller', 60000); await wait(400); await shot('designkontroller', { show: '[data-card="design"]' });
      } },
      { name: 'p2474-kreditering', async run() {
        await s.app(); const ds = await D.require('data/datasets').create({ name: 'Byggnader', columns: [{ name: 'objekt', type: 'text' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }], rows: [['Kvarnen', 18.06, 59.33], ['Ladan', 18.07, 59.34], ['Smedjan', 18.09, 59.335]], source: { kind: 'api', connectorName: 'Lantmäteriet', license: 'CC BY 4.0', attribution: 'Byggnader © Lantmäteriet' } });
        await s.mode('exportera', ds); await until(() => q('.dm-center [data-export-credit]'), 'the credit'); await shot('exportera', { show: '.dm-center [data-export-credit]' });
        const leaflet = await D.ensure(['visualisera', 'maps'], () => D.require('viz/leaflet')); const chart = D.require('viz/charts').create('map', ds, 'Karta'); chart.map = leaflet.defaultMap(await D.require('data/datasets').columns(ds.id), ds);
        const img = document.createElement('img'); img.style.cssText = 'position:fixed;left:0;top:0;z-index:9999;max-width:100vw'; img.src = URL.createObjectURL(await leaflet.toBlob(chart, 'png', { width: Math.min(900, innerWidth), height: 560 })); document.body.append(img); await img.decode(); await shot('kartbilden'); img.remove();
      } },
      { name: 'p2487-diagram', async run() {
        await s.app(); const ds = await D.require('data/datasets').create({ name: 'Byggnader', columns: [{ name: 'objekt', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Kvarnen', 18], ['Ladan', 7], ['Smedjan', 12]], source: { kind: 'api', connectorName: 'Lantmäteriet', license: 'CC BY 4.0', attribution: 'Byggnader © Lantmäteriet' } });
        const render = await D.ensure(['visualisera'], () => D.require('viz/render')); const charts = D.require('viz/charts'); const vega = charts.create('vega', ds, 'Antal'); vega.vega.state = D.require('viz/vega-builder').defaultState('bar', await D.require('data/datasets').columns(ds.id));
        const d3 = charts.create('d3', ds, 'Rang'); d3.d3 = { template: 'lollipop', params: { category: 'objekt', value: 'antal', aggregate: 'sum', top: 10, order: 'desc', format: ',.0f' } };
        for (const [label, chart, as] of [['stapel-png', vega, 'png'], ['stapel-svg', vega, 'svg'], ['rang-svg', d3, 'svg']]) {
          const img = document.createElement('img'); img.style.cssText = 'position:fixed;left:0;top:0;z-index:9999;max-width:100vw;outline:1px solid'; img.src = URL.createObjectURL(await render.toBlob(chart, as, { width: Math.min(700, innerWidth - 20) })); document.body.append(img); await img.decode(); await shot(label); img.remove();
        }
      } },
      { name: 'p2536-kallrad', async run() {
        await s.app(); const datasets = D.require('data/datasets'); const source = { kind: 'api', license: 'CC BY 4.0', attribution: 'Byggnader © Lantmäteriet' }; const ds = await datasets.create({ name: 'Byggnader', columns: [{ name: 'objekt', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Kvarnen', 18], ['Ladan', 7], ['Smedjan', 12]], source });
        const net = await D.require('data/graph').createGraphDataset({ name: 'Nät', graph: { directed: true, nodes: ['Mora', 'Orsa', 'Älvdalen'].map((name, i) => ({ id: 'n' + i, label: 'Ort', name })), edges: [{ id: 'e1', source: 'n0', target: 'n1', type: 'VÄG' }, { id: 'e2', source: 'n1', target: 'n2', type: 'VÄG' }] } }); await datasets.updateMeta(net.id, { source });
        const render = await D.ensure(['visualisera'], () => D.require('viz/render')); const charts = D.require('viz/charts'); const r = charts.create('r', ds, 'Antal i R'); r.r = { code: 'library(ggplot2)\nprint(ggplot(df, aes(objekt, antal)) + geom_col() + labs(title = "Antal i R", x = NULL))' }; const graph = charts.create('graph', await datasets.get(net.id), 'Nätbild'); graph.graph = D.require('viz/graph-draw').defaultDef(await datasets.get(net.id)); const o = { width: Math.min(700, innerWidth - 20), height: 420 };
        for (const [label, chart, as] of [['r-png', r, 'png'], ['r-svg', r, 'svg'], ['graf', graph, 'png']]) { const img = document.createElement('img'); img.style.cssText = 'position:fixed;left:0;top:0;z-index:9999;max-width:100vw;outline:1px solid'; img.src = URL.createObjectURL(await render.toBlob(chart, as, o)); document.body.append(img); await img.decode(); await shot(label); img.remove(); }
        const pdf = D.require('engines/pdf'); for (const [label, options] of [['r-pdf', o], ['r-pdf-utan', Object.assign({ credit: false }, o)]]) { const canvas = document.createElement('canvas'); canvas.style.cssText = 'position:fixed;left:0;top:0;z-index:9999;outline:1px solid;background:white'; document.body.append(canvas); await pdf.render(await pdf.open(new Uint8Array(await (await render.toBlob(r, 'pdf', options)).arrayBuffer())), 1, canvas, { width: o.width }); await shot(label); canvas.remove(); }
      } },
      { name: 'p2452-omfattning', async run() {
        const ds = await s.table(); await s.mode('bearbeta', ds); const field = await until(() => q('.dm-right [data-table-search]'), 'the filter'); field.value = 'kök'; field.dispatchEvent(new Event('input', { bubbles: true }));
        const table = await until(() => { const x = q('.dm-center dm-table'); return x && x.rowCount === 8 && x; }, 'filtered'); Array.from(table.querySelectorAll('.dm-th')).find((x) => /Area/.test(x.textContent)).click();
        await until(() => q('.dm-right [data-actions-whole]'), 'the column'); await wait(500); await shot('kolumnen', { show: '.dm-right [data-actions-whole]' });
        const t = D.require('ui/i18n').t; const dialog = async (label, sel) => { all('dm-button').find((x) => x.getAttribute('label') === t(label)).querySelector('button').click(); await until(() => q('dialog[open] ' + sel), label); await shot(label.split('.').pop()); q('dialog[open]').close(); await wait(400); };
        await dialog('bearbeta.actions', '[data-actions-whole]'); await dialog('bearbeta.rules', '[data-whole]');
        const cmd = (await D.shell.palette.collect()).find((c) => c.id === 'op:replace_text'); const going = D.shell.palette.run(cmd); await until(() => q('dialog[open] [data-whole]'), 'the action'); await shot('fran-kommandosok'); q('dialog[open]').close(); await going;
      } },
      { name: 'p915-kommandosok', async run() {
        await s.app(); const type = async (text, label) => { await D.shell.palette.open(); await wait(1500); const box = q('dialog.dm-palette .dm-palette-input'); box.value = text; box.dispatchEvent(new Event('input')); await wait(300); await shot(label); D.shell.palette.close(); };
        D.shell.store.set({ selectedId: null }); await type('vägg', 'utan-modell'); await type('exportera', 'utan-datamangd');
        await s.open(await s.drawn({ style: true })); await type('välj lika', 'i-vyn');
      } },
      { name: 'p918-fynd-i-vyn', async run() {
        const made = D.require('tests/house-fixture').house({ rail: false }); await s.mode('kontrollera', await s.model(made.text, 'Huset med fynd'));
        const card = '.dm-right [data-card="defects"]'; press(await until(() => q(card + ' [data-defects-run]'), 'Brister')); const show = await until(() => q(card + ' [data-defects-marks]'), 'Visa i 3D', 90000); await shot('brister', { show: card });
        press(show); await until(() => q('.dm-finding-mark:not([hidden])'), 'the marks', 90000); await wait(1200); await shot('marken');
        q('.dm-finding-mark[data-severity="major"]:not([hidden])').click(); await until(() => q('[data-finding-chosen]'), 'the findings'); await wait(800); await shot('valt', { show: '[data-finding-chosen]' });
      } },
      { name: 'p908-godkann', async run() {
        const made = D.require('tests/house-fixture').house({ rail: false, app: 'Autodesk Revit 25.2.0.38 (SWE)' }); await s.mode('kontrollera', await s.model(made.text, 'Huset utan räcke'));
        const card = '.dm-right [data-card="defects"]'; const edge = card + ' [data-defect="design/D06"]'; press(await until(() => q(card + ' [data-defects-run]'), 'Brister')); await until(() => q(edge), 'the edges', 90000); q(edge).open = true; await wait(400); await shot('fynden', { show: edge });
        press(edge + ' [data-finding-approve]'); const why = await until(() => q('dialog[open] [data-approve-why]'), 'the question'); press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await wait(200); await shot('utan-skal');
        why.value = 'Räcket kommer i nästa skede'; why.error = ''; q('dialog[open] [data-approve-who]').value = 'Exempel Granskare'; q('dialog[open] [data-approve-who]').error = ''; await shot('fragan'); press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]');
        const show = await until(() => q(card + ' [data-defects-show]'), 'Visa'); await wait(400); await shot('oppna', { show: card }); show.value = 'approved'; show.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); await shot('godkanda', { show: card });
      } },
      { name: 'p657-avhuggen', async run() {
        const { text } = D.require('tests/house-fixture').house({}); const cut = text.slice(0, text.lastIndexOf('ENDSEC;')); await s.app(); await s.mode('inhamta');
        (await until(() => q('.dm-center dm-dropzone'), 'the drop zone')).dispatchEvent(new CustomEvent('dm-files', { detail: { files: [new File([cut], 'Avhuggen modell.ifc')] }, bubbles: true })); await until(() => q('[data-model-intake]'), 'the choices'); await shot('inhamta');
        await s.mode('kontrollera', await s.model(cut, 'Avhuggen modell'), 'health'); press(await until(() => q('[data-health-run]'), 'Modellhälsa')); await until(() => q('[data-health-check="H16"]'), 'H16', 60000); await shot('modellhalsa', { show: '[data-card="health"]' });
      } },
      { name: 'p657-forluster', take: ['ai-change', 'the panel previews the candidate in 3D'], first: ['in change mode the agent fills'], at: [['rapporten', 'const answer = async (variant) => {', '', '[data-ai-losses]'], ['fragan', 'const said = dlg.textContent;']] },
      { name: 'p657-krock-i-forslaget', take: ['ai-change', 'a previewed change set goes to Dataregium'], first: ['in change mode the agent fills'], at: [['nycklarna', "assert.ok(!panel.el.querySelector('[data-ai-approved-server]'), 'not approved');\n        } else {", '', '[data-ai-approve-conflicts]'], ['valen', "assert.ok(row.textContent.startsWith(t('ifcvalue.FireRating'))", '', '[data-ai-conflicts]']] },
      { name: 'p660-fasad-ramp-kupa', async run() {
        const way = '.dm-right [data-model-tools-build]'; await s.draw(await s.drawn({ style: true })); await storey(); const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; view.map.getView().setCenter([6.5, 1.5]); view.map.getView().setResolution(view.map.getView().getResolution() * 2.3); view.map.renderSync(); await wait(300); await s.menu('build', 'curtain_wall'); await clicks([[0, -1.5]]); await hover([7, -1.5]); await shot('fasad-ritas', { show: way }); await clicks([[7, -1.5]]);
        await s.menu('build', 'ramp'); await clicks([[8, -2]]); await hover([14, -2]); await shot('ramp-ritas', { show: way }); await clicks([[14, -2]]);
        await s.menu('build', 'roof'); await clicks([[0, 0], [10, 0], [10, 8], [0, 8], [0, 0]]); await wait(600); await s.menu('build', 'dormer'); await clicks([[5, 2]]); await wait(600); await shot('kupa', { show: way }); await shot('andringar', { show: '.dm-right [data-ai-changes]' });
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:3d' } })); await wait(2500); await shot('i-3d');
      } },
      { name: 'p660-ny-typ', async run() {
        await s.draw(await s.drawn({ style: true })); s.button(/^(Ny typ|New type|Neuer Typ)/, '.dm-right'); await until(() => q('[data-type-maker]'), 'Ny typ'); const box = '.dm-right [data-type-maker]';
        for (const [kind, label] of [['door', 'dorr'], ['window', 'fonster'], ['curtain_wall', 'glasfasad'], ['wall', 'vagg']]) {
          await set('[data-type-maker-kind]', kind); if (kind === 'wall') { const el = q('[data-type-maker-layer-material="0"]'); const data = new DataTransfer(); data.setData('text/plain', 'Puts\t20\nBetong\t200\nMineralull\t150\nGips\t13'); const ev = new Event('paste', { bubbles: true, cancelable: true }); Object.defineProperty(ev, 'clipboardData', { value: data }); (el.querySelector('input') || el).dispatchEvent(ev); await wait(500); }
          await shot(String(label), { show: box });
        }
      } },
      { name: 'p668-menyer', async run() {
        await s.draw(await s.drawn({ style: true })); for (const [label, group] of [['bygg', 'build'], ['andra', 'modify']]) { await shot(String(label), { before: async () => { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await wait(400); press(`[data-model-tools-group="${group}"]`); await wait(300); } }); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); document.body.click(); await wait(300); }
      } },
      { name: 'p668-andringar', take: ['change-steps', 'Ändringar marks each step by hand'], at: [['steg', "at('[data-changes-back]').click();", '', '[data-ai-changes]'], ['skicka-tillbaka', 'await panel.sendBack();', '', '[data-changes-back-form]']] },
      { name: 'p668-forslag', take: ['ai-proposals', "the card lists a document\\'s change proposals"], at: [['lista', "// Who made each step, as the server gives it"], ['stegen', 'trialSteps = Array.from('], ['nekad', '// What was read is what is approved']] },
      { name: 'p668-lovgranskning', take: ['permit-review', 'the card shows the checks, compares'], at: [['fore', 'against.value = first.id;'], ['efter', 'const kept = (await datasets.get(second.id))']] },
      { name: 'p668-ifc2x3', async run() {
        const text = D.require('tests/house-fixture').house({}).text.replace(/FILE_SCHEMA\(\('[^']*'\)\)/, "FILE_SCHEMA(('IFC2X3'))"); await s.mode('kontrollera', await s.model(text, 'Huset i IFC2X3'), 'health'); press(await until(() => q('[data-health-run]'), 'Modellhälsa')); await until(() => q('[data-health-check]'), 'the checks', 60000); await shot('modellhalsa', { show: '[data-card="health"]' });
      } },
      { name: 'p668-exportera-urval', async run() {
        const base = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); const ds = await s.model(base, 'Kvarnen A-modell'); D.require('data/selection').set({ datasetId: ds.id, rowids: [1, 2, 3] }); await s.mode('exportera', ds);
        for (const [label, format] of [['ifc', 'model-original'], ['glb', 'model-glb']]) { const sel = await until(() => all('.dm-center dm-select').find((x) => x.options.some((o) => o.value === format)), format); sel.value = format; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(500); await shot(String(label)); }
      } },
      { name: 'p632-mangder', async run() {
        const m = await s.model(D.require('tests/fixtures/ifc').ifcText({ walls: 4, spaces: true, doors: 60 }).replace(/('Qto_WallBaseQuantities',\$,\$,\(#\d+),#\d+,#\d+\)/, '$1)'), 'Provhuset'); const schedule = await D.ensure(['model', 'draw'], () => D.require('analysis/schedule')); const lists = D.require('analysis/quantity-list');
        const def = schedule.normalise(Object.assign(schedule.template('doors'), { name: 'Dörrar med JA och NEJ', yesNo: true, dash: true })); const list = await lists.create(m.id, { groups: ['typ'], category: 'byggdel', source: 'mixed' }, 'Mängder Provhuset'); await s.listed(list.id);
        await D.require('data/model-drawings').write(m.id, { drawings: [{ kind: 'schedule', schedule: def }, { kind: 'plan', storey: 'Plan 1' }] }); D.shell.store.set({ selectedId: m.id, openModelTool: { datasetId: m.id, tool: 'quantities' } }); await D.shell.activate('analysera');
        await set('[data-model-source]', 'mixed'); await wait(2500); q('[data-model-covers]').open = true; await shot('mangder'); await s.mode('hantera'); await s.schedule(m.id, 'doors'); await shot('forteckning');
        await s.mode('hantera', list); const covers = await until(() => q('[data-qlist-covers]'), 'the list\'s card'); covers.open = true; await shot('listan', { show: '[data-qlist-covers]' }); await sheets(m); await shot('pa-bladet');
      } },
      { name: 'p632-bygg-delar', take: ['drawing-parts', 'Bygg delar on an underlay asks'], at: [['dialogen', 'const measure = (k) =>', "Object.assign(holdLine.style, { position: 'fixed', left: 0, top: '560px', bottom: 0, width: '740px', overflow: 'auto', background: 'var(--dm-bg)' }); el.style.width = '740px'; el.style.height = '560px';"], ['fynden', '// Left out by a click in the plan'], ['utan-vagg', "const sw = /** @type {any} */ (kind('wall')"]] },
      { name: 'p632-krav-id', take: ['ids', 'Bearbeta shows the specifications, and Kontrollera'], at: [['kraven', "/** @type {any} */ (root.querySelector('[data-ids-check]')).click();"], ['fore', 'sel.value = model.id;'], ['resultat', "assert.equal(calls.length, 0, 'nothing ran in Python');"]] },
      { name: 'p632-raster-i-planen', async run() {
        const ds = await s.plan(); const photo = await D.require('tests/fixtures/geotiff').rasterDataset({ name: 'Flygfoto', files: [{ name: 'foto.tif', bounds: [[59.296, 15.19], [59.264, 15.23]], color: '#7d8f69' }], attribution: 'Provfoto', license: { name: 'CC0' } }); await s.listed(photo.id);
        await D.ensure(['bearbeta'], () => D.require('ui/viz/map-overlays').remember(ds.id, [photo.id])); await s.mode('bearbeta', ds); await until(() => q('.dm-center .ol-viewport canvas'), 'the plan', 60000); await wait(2500); await shot('eget-rutnat');
      } },
      { name: 'p632-plats-export', take: ['places', 'the tree shows the place with its own'], at: [['tradet', "assert.ok(root.querySelector('[data-place-add]')"], ['exportera', '', "shell.activate('exportera'); await new Promise((r) => setTimeout(r, 1200));"]] },
      { name: 'p684-importval', take: ['model-intake', 'Inhämta offers the choices with both on'], at: [['valen', 'const owner = ', '', '[data-model-intake]'], ['nagon-annans', 'const back = ', '', '[data-model-intake]'], ['resultat', 'const made = await waitFor', '', '[data-intake-result]']] },
      { name: 'p684-samordning', take: ['coordination', 'Samordningsmodell in Bearbeta'], at: [['ny', "who.value = 'Konstruktören'", '', '.dm-right [data-coordination]'], ['sparad', "assert.ok(!panel().querySelector('[data-coordination-error]')", '', '.dm-right [data-coordination]']] },
      { name: 'p684-ansvarig-och-flera-filer', async run() {
        const base = D.require('tests/fixtures/drawing-house').ifcText({}); const refs = (c) => s.ids(base, c).map((x) => '#' + x); const guid = (n) => `'0Scen68400000000000${String(n).padStart(3, '0')}'`;
        const answered = (list) => adding(base, list.flatMap(([name, els], i) => [`#${9100 + i * 10}=IFCORGANIZATION($,'${name}',$,$,$);`, `#${9101 + i * 10}=IFCACTOR(${guid(i * 2 + 1)},$,'${name}',$,$,#${9100 + i * 10});`, `#${9102 + i * 10}=IFCRELASSIGNSTOACTOR(${guid(i * 2 + 2)},$,$,$,(${els.join(',')}),$,#${9101 + i * 10},$);`]));
        const a = await s.model(answered([['Exempel Arkitekter AB', refs('IFCPROJECT')], ['Exempel Glas och Fasad i Norr AB', refs('IFCWINDOW').concat(refs('IFCDOOR'))]]), 'Kvarnen A-modell'); const k = await s.model(answered([['Exempel Konstruktion AB', refs('IFCPROJECT')]]).replace(/IFCPROJECT\('./, "IFCPROJECT('1"), 'Kvarnen K-modell');
        await D.ensure(['draw'], () => D.require('data/model-links').write(a.id, [k.id])); await s.draw(a); const by = await until(() => all('[data-model-color]').find((x) => (x.options || []).some((o) => o.value === 'party')), 'the colours'); by.value = 'party'; by.dispatchEvent(new Event('change', { bubbles: true })); await wait(1500); await shot('ansvarig', { show: '.dm-right [data-model-color]' });
        const ops = await D.ensure(['ai'], () => D.require('data/ifc-ops')); ops.templatesOf = async (_id, ids) => ids.map(() => [{ name: 'Pset_WallCommon', properties: [{ name: 'Status', kind: 'enum', values: ['NEW', 'DEMOLISH'] }, { name: 'FireRating', kind: 'text' }, { name: 'LoadBearing', kind: 'boolean' }] }]);
        const walls = s.ids(base, 'IFCWALL'); await s.draw(a, [walls[0], walls[1], 100000000 + walls[2]]); press(await until(() => q('[data-model-batch-open]'), 'Ändra de markerade', 20000)); await until(() => q('[data-model-batch]'), 'the form'); await wait(1000); await shot('andra-de-markerade', { show: '.dm-right [data-model-batch]' });
        const status = await until(() => all('[data-model-batch] dm-select').find((x) => (x.options || []).some((o) => o.value === 'DEMOLISH')), 'Status'); status.value = 'DEMOLISH'; status.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); press('[data-model-batch-apply]'); await until(() => q('[data-changes-together]'), 'the files together', 20000); await wait(500); await shot('flera-filer', { show: '.dm-right [data-changes-together]' });
      } },
      { name: 'p688-redigera-form', async run() {
        const ds = await s.model(D.require('tests/shape-fixture').text, 'Formhuset');
        const held = async (id) => { await s.draw(ds, [id]); const part = await until(() => q('[data-model-inspector-section="shape"] summary'), 'Form', 20000); if (!part.parentElement.open) part.click(); const toggle = await until(() => q('[data-shape-handles-toggle]'), 'Redigera form', 20000); if (toggle.getAttribute('pressed') !== 'true') press(toggle); await until(() => all('[data-shape-handle]').some((x) => !x.hidden), 'the handles', 20000); await wait(500); };
        for (const [label, id] of [['vagg', 50], ['bjalklag', 149], ['glasfasad', 255]]) { await held(id); await shot(String(label)); }
        // A wall seen from afar, whose handles are moved apart (P-846).
        await held(50);
        const canvas = await until(() => q('[data-shape-handles]').parentElement.querySelector('canvas'), 'the view'); const r = canvas.getBoundingClientRect();
        for (let i = 0; i < 8; i++) { canvas.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); await wait(60); }
        await wait(800); await shot('langt-ifran');
        await s.draw(ds, [654]); await until(() => q('[data-model-own-tool]'), 'the dimension\'s tools', 20000); await shot('matt', { show: '.dm-right [data-model-class]' }); press('[data-model-own-tool="move"]'); await wait(500); await shot('matt-flyttas');
      } },
      // The straight sides of a volume, dragged one at a time (P-2447).
      { name: 'dra-sida', async run() {
        const v = D.require('tests/fixtures/volume-fixture').make(); const ds = await s.model(v.text, 'Volymskissen'); await s.draw(ds, [v.L]); const part = await until(() => q('[data-model-inspector-section="shape"] summary'), 'Form', 20000); if (!part.parentElement.open) part.click(); const toggle = await until(() => q('[data-shape-handles-toggle]'), 'Redigera form', 20000); if (toggle.getAttribute('pressed') !== 'true') press(toggle);
        const side = await until(() => all('[data-shape-handle="side:1"]').find((x) => !x.hidden), 'the side', 20000); await wait(500); await shot('handtagen'); const r = side.getBoundingClientRect(); const x = r.left + r.width / 2; const y = r.top + r.height / 2; const to = (type, on, dx) => on.dispatchEvent(new PointerEvent(type, { pointerId: 7, isPrimary: true, button: 0, clientX: x + dx, clientY: y, bubbles: true, cancelable: true, composed: true }));
        to('pointerdown', side, 0); to('pointermove', window, 30); to('pointermove', window, 70); await wait(300); await shot('dras'); to('pointerup', window, 70); await until(() => q('.dm-right [data-ai-changes]'), 'the change', 20000); await wait(2500); await shot('slappt'); await shot('andringen', { show: '.dm-right [data-ai-changes]' });
      } },
      { name: 'kontroller-rum', async run() {
        const m = D.require('tests/fixtures/small-ifc').start({ name: 'Kvarnen A-modell.ifc' });
        const ids = [['101', 'Sovrum 1', 12, 10], ['102', 'Sovrum 2', 10, 10.04], ['103', 'Kök', 10, 10.8], ['104', 'Klädkammare', null, 2], ['105', 'Hall', 14, null]].map(([nr, name, planned, net]) => {
          const id = m.add(`IFCSPACE('${m.G()}',$,'${nr}',$,$,#${m.place()},#${m.box(3, 4, 2.5)},'${String(name).replace('ö', '\\X\\F6').replace('ä', '\\X\\E4')}',.ELEMENT.,.SPACE.,$)`);
          if (net) m.quantities([id], 'Qto_SpaceBaseQuantities', { NetFloorArea: ['AREA', net] });
          if (planned) m.properties([id], 'Pset_SpaceCommon', { NetPlannedArea: `IFCAREAMEASURE(${Number(planned).toFixed(2)})` }); return id;
        });
        m.aggregate(m.storeys[0], ids); await s.mode('kontrollera', await s.model(await m.file().text(), 'Kvarnen A-modell'), 'rooms');
        const card = '[data-card="rooms"] '; press(await until(() => q(card + '[data-rooms-run]'), 'Rum')); await until(() => q(card + '[data-rooms-check="R07"]'), 'R07', 60000); await shot('utan-minsta-area', { show: card });
        q(card + '[data-rooms-options]').open = true; await set(card + '[data-rooms-least]', '10.5'); await set(card + '[data-rooms-only]', 'sovrum'); press(card + '[data-rooms-run]');
        await until(() => q(card + '[data-rooms-check="R08"]'), 'R08', 60000); await shot('val', { show: card }); await opened(card + '[data-rooms-check="R07"]', 'r07'); await opened(card + '[data-rooms-check="R08"]', 'r08');
      } },
      { name: 'kontroller-design', async run() {
        const { text } = D.require('tests/house-fixture').house({ swing: 'SINGLE_SWING_LEFT', furniture: [['Pelare', 0, [4, 3.55, 0], [4.1, 3.6, 2.6], 'COLUMN', 'IFCCOLUMN'], ['Mark', 0, [-10, -10, -1], [20, 20, 0.2], 'TERRAIN', 'IFCGEOGRAPHICELEMENT'],
          ['Balk', 1, [3.95, 2, 5.8], [8.1, 2.2, 6], 'BEAM', 'IFCBEAM']] });
        await s.mode('kontrollera', await s.model(text, 'Kvarnen A-modell'), 'design');
        const card = '[data-card="design"] '; press(await until(() => q(card + '[data-design-run]'), 'Designkontroller')); await until(() => q(card + '[data-design-unread]'), 'the answer', 60000); await shot('utan-egna-tal', { show: card });
        q(card + '[data-design-options]').open = true; for (const [k, v] of [['front', '0.8'], ['buried', '0.05'], ['hang', '0.05'], ['toward', '0.05'], ['bearing', '0.15']]) await set(card + `[data-design-${k}]`, v);
        press(card + '[data-design-run]'); await until(() => q(card + '[data-design-check="D09"]'), 'D09', 60000); await shot('val', { show: card });
        for (const id of ['D07', 'D08', 'D09']) await opened(card + `[data-design-check="${id}"]`, id.toLowerCase());
      } },
      // P-799 to P-803: an IFC5 model as the graph of its layers, what is inherited, the layer panel and 3D
      { name: 'p799-lager', take: ['ifcx-shapes', 'ifcx shapes: the panel turns'], at: [['oversikt', "const against = root.querySelector"], ['vem-sager-vad', "const kvOf = () =>", '', '[data-ifcx-words]'], ['lager', "assert.equal(key('eye-1').getAttribute('pressed'), 'true');", '', '[data-ifcx-graph-layers]'], ['av', "inner('up-1').focus()", '', '[data-ifcx-graph-layers]']] },
      { name: 'p799-3d', take: ['ifcx-shapes', 'ifcx shapes: in Bearbeta they'], at: [['former', "const search ="], ['vald', "go('graph:graph');"]] },
      { name: 'p799-arvt', take: ['ifcx-graph', 'ifcx graph: Inh'], at: [['arvt-fran', "click(root.querySelector('.dm-right [data-ifcx-inherited-open", '', '[data-ifcx-inherited]']] },
      { name: 'p805-andra', take: ['ifcx-edit', 'ifcx edit: the tools in'], at: [['varde', "field('value').value = 'EI90';"], ['flytta', "const search ="]] },
      { name: 'p806-historik', take: ['ifcx-history', 'ifcx history: the versions in'], at: [['lista', "const dialog = () =>", '', '[data-ifcx-history]'], ['jamfor', "act('ifcx').click();"]] },
      { name: 'p840-server', take: ['ifcx-server', 'ifcx server: the section in the inspector'], at: [['sektion', "press('send');", '', '[data-ifcx-unsent]'], ['granskning', "go(t('review.continue'));"]] },
      { name: 'p808-krock', take: ['ifcx-merge', 'ifcx merge: a change saved'], at: [['val', "const fire = choices()"], ['kvar', "press(t('common.cancel'));"]] },
      // P-913, P-914, P-916, P-909: the ways on the plan, the colours of a property and the marks of the other sheets
      { name: 'vagar-utgang', take: ['ways', 'ways: Gångvägar in the model view'], show: '[data-model-ways]', at: [['uppe', "$('[data-ways-storey=\"Plan 1\"] button').click()"], ['nere', "const limit = $('[data-ways-limit]')"], ['grans', "const mode = $('[data-ways-mode]')"], ['mellan', "const width = $('[data-ways-width]')"], ['trangt']] },
      { name: 'vagar-hiss', take: ['ways-lift', 'lift: Gångvägar says when the way goes'], show: '[data-model-ways]', at: [['med', "const may = $('[data-ways-lift]')"], ['utan']] },
      { name: 'faser-status', take: ['phase-status', 'phase status: Ge status in Faser'], at: [['fore', "const row = (", "Object.assign(panel.el.style, { width: '320px', margin: '16px' });"], ['efter', "cs.ops.length = 0; panel.sync()"]] },
      { name: 'status-utan-server', take: ['site-status', 'site status: the marked elements go'], at: [['dialogen', "words.value = 'Levererad"], ['telefonen', "select.value = 'Monterad'"], ['kortet', "assert.ok(!card.el.querySelector('[data-site-status-send]')"]] },
      { name: 'matlista-don', take: ['air-flow-list', 'air flow list: the terminals go'], at: [['dialogen', "press(Array.from("], ['telefonens-lista', "row.click();"], ['telefonen', "app.back(); assert.ok((await item(bath))"], ['kortet', "assert.ok(judged.textContent.includes('Beskrivningen"]] },
      { name: 'vagar-egenskap', take: ['model-head', 'model head: only the name and the tabs'], show: '[data-model-color-legend]', at: [['lista', "const one = props.options.find"], ['farger', "assert.equal(color.value, 'property', 'the choice stands')"]] },
      { name: 'vagar-ritning', take: ['model-sheets', 'model sheets: an IFC model gives a plan per storey'], at: [['blad', "assert.equal(head, '%PDF-', 'a PDF')", PDF_PAGE.replace('740', '1360')]] },
      // P-964, P-937, P-942: walls to fit again, a room to divide and the severities of the findings in the view (a graph's edges: the scene of the graph)
      { name: 'vaggtak-passa', take: ['wall-fits', "the line under the steps and the chosen roof"], at: [['tak', "draw(); assert.ok((host", "Object.assign(host.style, { width: '320px', padding: '16px' });"], ['raden', "press('[data-near-fix]'); assert"]] },
      { name: 'vaggtak-foljer', take: ['left-behind', 'the lines under the steps lay'], at: [['raderna', "press('roof'); press('roof');", "Object.assign(host.style, { width: '320px', padding: '16px' });"]] },
      // P-1237: the tool's fields over the foot of the 3D view in a narrow window; covered: the picture where the check of what hides the view is tried too (P-3080).
      { name: 'vaggtak-verktyg-3d', widths: [390], covered: 'vagg', async run() { await s.draw(await s.house()); await wait(1500); await shot('innan'); await s.menu('build', 'wall'); await wait(800); await shot('vagg'); } },
      // M9: the provisions for void: the list with one that no longer fits, the answers of a BCF file, and one proposed from a clash
      { name: 'halforslag-kortet', async run() {
        const make = D.require('tests/fixtures/void-house').make; const ds = await s.model(make({ answer: 'Godkänt', note: 'Under balken', duct: { wide: 0.4 } }).text, 'Kvarnen V-modell'); await s.mode('kontrollera', ds, 'void-provisions'); await shot('innan', { show: '[data-card="void-provisions"]' });
        press('[data-voidprov-run]'); await until(() => q('[data-voidprov]'), 'the provisions', 60000); await wait(500); await shot('listan', { show: '[data-voidprov-summary]' }); await shot('passar-inte', { show: '[data-voidprov-outdated]' });
        const second = all('[data-voidprov]')[1]; const head = second.querySelector('summary, [aria-expanded]'); if (head) head.click(); await wait(400); await shot('vantar', { show: '[data-voidprov-status="asked"]' });
        const v = D.require('analysis/void-provisions'); const r = await v.run(ds.id); const issue = await v.issueOf(Object.assign({}, r.provisions[1], { answer: { kind: 'refused', status: '', date: '', note: 'Bärande bjälklag' } }), { t: D.t });
        const input = q('[data-voidprov-input]'); const dt = new DataTransfer(); dt.items.add(new File([await v.bcfFile([issue], { t: D.t })], 'svar.bcfzip')); input.files = dt.files; input.dispatchEvent(new Event('change')); await until(() => q('[data-voidprov-answers]'), 'the answers', 20000); await shot('svar', { show: '[data-voidprov-answers]' });
        all('[data-voidprov]')[1].querySelector('[data-voidprov-do="approved"]').click(); await until(() => q('.dm-right [data-ai-changes] li'), 'the answer in Ändringar', 60000); await wait(1200); await shot('andringar', { show: '.dm-right [data-ai-changes]' });
      } },
      // P-1661, P-1662, P-1663: a duct that was moved after the approval, a round hole, and the ways to and from the project
      { name: 'halforslag-flyttat', async run() {
        const make = D.require('tests/fixtures/void-house').make; const ds = await s.model(make({ answer: 'Godkänt', duct: { x: 2.5 } }).text, 'Kvarnen V-modell'); await D.require('data/datasets').updateMeta(ds.id, { source: { kind: 'file', cde: { connectorId: 'c1', host: 'cde.exempel.se', projectId: 'p-1', projectName: 'Kvarnen' } } });
        const tier = D.require('platform/tier'); const real = tier.shows; tier.shows = (key, o) => key === 'cde.bcf' || real(key, o);
        try {
          await s.mode('kontrollera', ds, 'void-provisions'); press(await until(() => q('[data-voidprov-run]'), 'the card')); await until(() => q('[data-voidprov-apart]'), 'the one that was left', 60000); await wait(500); await shot('ledningen', { show: '[data-voidprov-apart]' });
          const form = q('[data-voidprov-form]'); form.value = 'round'; form.dispatchEvent(new Event('change')); await wait(300); await shot('runt', { show: '[data-voidprov-do="follow"]' });
          press(q('[data-voidprov-do="follow"]')); await until(() => q('.dm-right [data-ai-changes] li'), 'the move in Ändringar', 60000); await wait(1200); await shot('andringar', { show: '.dm-right [data-ai-changes]' });
        } finally { tier.shows = real; }
      } },
      { name: 'halforslag-krock', async run() {
        const ds = await s.model(D.require('tests/fixtures/void-house').make({ provisions: false }).text, 'Kvarnen V-modell'); D.shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'clash' } }); await D.shell.activate('kontrollera');
        press(await until(() => q('[data-clash-run]'), 'the clash tool', 60000)); await until(() => q('[data-clash-table]'), 'the clashes', 60000); await wait(500); q('[data-clash-table]').dispatchEvent(new CustomEvent('dm-row', { detail: { index: 0 } }));
        const button = await until(() => q('[data-voidprov-propose]'), 'Föreslå hål'); await shot('knappen', { show: '[data-voidprov-propose]' }); press(button); await until(() => q('.dm-right [data-ai-changes] li'), 'the step in Ändringar', 60000); await wait(1500); await shot('andringar', { show: '.dm-right [data-ai-changes]' });
      } },
      { name: 'vaggtak-dubblett', async run() {
        // The house with one of its walls drawn twice, a centimetre apart, as a file joined from two often has it (P-1238).
        const { text, ids } = D.require('tests/house-fixture').house({}); const wall = text.split('\n').find((l) => l.startsWith(`#${ids['Vagg O1']}=`)).trim(); const rel = text.split('\n').find((l) => l.includes('IFCRELCONTAINEDINSPATIALSTRUCTURE') && l.includes(`#${ids['Vagg O1']},`)).trim();
        const more = [wall.replace(/^#\d+=/, '#990001=').replace(/'0House\d+'/, "'0House0000000000000991'").replace("'Vagg O1'", "'Vagg O1 kopia'"), rel.replace(/^#\d+=/, '#990002=').replace(/'0House\d+'/, "'0House0000000000000992'").replace(/\(#[\d,#]+\)/, '(#990001)')].join('\n') + '\n';
        const at = text.lastIndexOf('ENDSEC;'); await s.app(); const ds = await s.model(text.slice(0, at) + more + text.slice(at), 'Kvarnen A-modell');
        D.shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'clash' } }); await D.shell.activate('kontrollera');
        press(await until(() => q('[data-clash-run]'), 'the clash tool', 60000)); await until(() => q('[data-clash-result]'), 'the result', 60000);
        await until(() => q('[data-clash-table]') && q('[data-clash-table]').textContent.includes(D.t('clash.kind.twin')), 'Trolig dubblett in the list', 20000); await shot('listan', { show: '[data-clash-result]' });
      } },
      { name: 'vaggtak-rum', take: ['room-parts', 'a room chosen is divided'], at: [['dela', "assert.equal(/** @type {any} */ (host.querySelector('p'))", "Object.assign(host.style, { width: '320px', padding: '16px' });"]] },
      { name: 'vaggtak-fynd', take: ['finding-marks', 'a severity left out, a clash with both'], at: [['marken', "const count = panel.state.places.list.length;", "Object.assign(side.style, { position: 'fixed', left: '920px', top: '0', width: '320px' });"], ['lankad', "const off = "]] },
      // P-953, P-917, P-920, P-911: the clash check's sides, the walls after an import, what a file of shapes leaves out and a room's walls
      { name: 'krocksidor-villkor', take: ['clash', 'clash: the sides chosen by system, storey and property'], show: '[data-clash-only]', at: [['valda', "q('[data-clash-test-save]').click(); const dialog"], ['sparad', "set('[data-clash-only-system=\"a\"]', ''); await waitFor"]] },
      { name: 'krocksidor-vaggar', take: ['import-checks', 'import checks P-300: the card'], show: '[data-import-walls]' },
      { name: 'krocksidor-export', async run() {
        const ds = await s.model(D.require('tests/fixtures/drawing-house').ifcText({ style: true, dimension: true }), 'Kvarnen A-modell'); await s.mode('exportera', ds); D.require('platform/files').download = () => {};
        const pick = await until(() => all('.dm-center dm-select').find((x) => x.options.some((o) => o.value === 'model-obj')), 'the formats'); pick.value = 'model-obj'; pick.dispatchEvent(new Event('change', { bubbles: true }));
        await until(() => q('[data-shape-losses] [data-lost]'), 'what is left out'); await shot('fore', { show: '[data-shape-losses]' });
      } },
      { name: 'krocksidor-rum', async run() {
        const ds = await s.model(D.require('tests/fixtures/drawing-house').ifcText({ style: true }), 'Kvarnen A-modell'); const sheetMod = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const forms = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-rooms'));
        const rooms = await sheetMod.interiorsOf(ds); const kitchen = rooms[0].walls.map((w) => w.drawing);
        await D.require('data/model-drawings').write(ds.id, { drawings: [{ kind: 'plan', storey: 'Plan 1' }, ...forms.sheetsOf(kitchen), kitchen[2]] });
        await onPaper(ds, [['kokets-vaggar', 1], ['sodra-vaggen', 2]]); D.shell.store.set({ selectedId: ds.id }); await sheets(ds);
        press('[data-drawing-rooms]'); await until(() => q('dialog[open] [data-drawing-room-wall]'), 'the walls'); await shot('val');
      } },
      // P-1340: the drawings and the model description of the track ritning5 (P-954, P-1007, P-1033–P-1035, P-1141–P-1144, P-1343)
      { name: 'ritning5-planer', async run() {
        const ds = await s.model(D.require('tests/fixtures/drawing-house').ifcText({}), 'Kvarnen A-modell'); const sheetMod = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const forms = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-rooms')); const store = D.require('data/model-drawings');
        const canvas = document.createElement('canvas'); canvas.width = 600; canvas.height = 150; const g = canvas.getContext('2d'); g.fillStyle = '#1d5c4a'; g.fillRect(0, 0, 150, 150); g.beginPath(); g.moveTo(25, 110); g.lineTo(75, 35); g.lineTo(125, 110); g.lineWidth = 14; g.strokeStyle = 'white'; g.stroke(); g.font = '600 76px sans-serif'; g.fillText('Ritkontoret', 175, 102);
        await store.write(ds.id, { drawings: [{ kind: 'plan', storey: 'Plan 1', measures: 'both' }, ...forms.sheetsOf((await sheetMod.interiorsOf(ds))[0].walls.map((w) => w.drawing))], block: { logo: { href: canvas.toDataURL('image/png'), w: 600, h: 150 }, property: 'Provby 1:1', drawn: 'Rita Ritare', responsible: 'Anna Ansvarig' } }); await onPaper(ds, [['rumsmarke-och-namnruta', 0]]);
        const askew = await s.model(D.require('tests/fixtures/drawing-house').ifcText({ turn: 20 }), 'Kvarnen, sned'); await store.write(askew.id, { drawings: [{ kind: 'plan', storey: 'Plan 1', turn: 'building', measures: 'both' }, { kind: 'plan', storey: 'Plan 1', measures: 'both' }] }); await onPaper(askew, [['vriden-plan', 0], ['ovriden-plan', 1]]);
        const stair = stepped(); const steps = await s.model(stair.text, 'Kvarnen med trappa'); await store.write(steps.id, { drawings: [{ kind: 'plan', storey: 'Plan 1', signs: [{ kind: 'walk', points: stair.walk, text: 'UPP' }] }] }); await onPaper(steps, [['ganglinje', 0]]);
      } },
      { name: 'ritning5-sektioner', async run() {
        const ds = await s.model(typed(), 'Kvarnen A-modell'); await D.require('data/model-drawings').write(ds.id, { drawings: [{ kind: 'section', id: 'A', axis: 'x', keynotes: 'material' }, { kind: 'section', id: 'B', axis: 'y', at: 3.1, flip: true, keynotes: 'type' }] }); await onPaper(ds, [['mark-och-taklutning', 0], ['nyckelnoter-bortom', 1]]);
      } },
      { name: 'ritning5-lankad-granne', async run() {
        const ds = await s.drawn({ gable: true }); const f = D.require('tests/fixtures/small-ifc').start({ name: 'granne.ifc' }); f.contain(f.storeys[0], [f.add(`IFCBUILDINGELEMENTPROXY('${f.G()}',$,'Grannhuset',$,$,#${f.place(13.5, 4)},#${f.box(3, 3, 2.5)},$,$)`)]);
        const shed = await s.model(f.text(), 'Grannen'); await D.require('data/model-links').write(ds.id, [shed.id]); const how = (v) => ({ kind: 'plan', storey: 'Plan 1', measures: 'both', linked: { [shed.id]: v } }); await D.require('data/model-drawings').write(ds.id, { drawings: [how('grey'), how('full')] }); await onPaper(ds, [['gra', 0], ['hel', 1]]);
      } },
      { name: 'ritning5-modellbeskrivning', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({}); const lamp = /=IFCLIGHTFIXTURE\('[^']{22}',\$,'Lampa 2',\$,\$,(#\d+),(#\d+)/.exec(text); const site = /(#\d+)=IFCSITE\(/.exec(text)[1]; const beam = /(#\d+)=IFCBEAM\(/.exec(text)[1];
        const ds = await s.model(adding(text, ["#99001=IFCBUILDING('0TvaHus000000000000001',$,'Gårdshuset',$,$,$,$,$,.ELEMENT.,$,$,$);", "#99002=IFCBUILDINGSTOREY('0TvaHus000000000000002',$,'Plan 1',$,$,$,$,$,.ELEMENT.,0.4);", `#99003=IFCRELAGGREGATES('0TvaHus000000000000003',$,$,$,${site},(#99001));`, "#99004=IFCRELAGGREGATES('0TvaHus000000000000004',$,$,$,#99001,(#99002));",
          `#99005=IFCLIGHTFIXTURE('0TvaHus000000000000005',$,'Lampa 3',$,$,${lamp[1]},${lamp[2]},'L3',.NOTDEFINED.);`, "#99006=IFCRELCONTAINEDINSPATIALSTRUCTURE('0TvaHus000000000000006',$,$,$,(#99005),#99002);", "#99007=IFCPROPERTYSINGLEVALUE('Ärendenummer',$,IFCIDENTIFIER('2026-0042'),$);", "#99008=IFCPROPERTYSET('0TvaHus000000000000008',$,'Projekt',$,(#99007));", `#99009=IFCRELDEFINESBYPROPERTIES('0TvaHus000000000000009',$,$,$,(${beam},#99005),#99008);`]), 'Kvarnen A-modell');
        const f = D.require('tests/fixtures/small-ifc').start({ name: 'bod.ifc' }); f.contain(f.storeys[0], [f.add(`IFCBUILDINGELEMENTPROXY('${f.G()}',$,'Bod',$,$,#${f.place(13.5, 4)},#${f.box(3, 3, 2.5)},$,$)`)]); const shed = await s.model(f.text(), 'Boden'); await D.require('data/model-links').write(ds.id, [shed.id]);
        const at = (x, y, z) => ({ x, y, z }); const viewpoint = { perspective_camera: { camera_view_point: at(6, -18, 12), camera_direction: at(0, 0.8, -0.45), camera_up_vector: at(0, 0.45, 0.8), field_of_view: 50 } }; const cut = { ...viewpoint, clipping_planes: [{ location: at(0, 0, 1.5), direction: at(0, 0, 1) }] };
        const views = [['Grå med snitt', cut, ''], ['Per klass i snitt', cut, 'class'], ['Per fil', viewpoint, 'file']].map(([name, vp, colorBy]) => ({ name, viewpoint: vp, colorBy, hidden: [], savedAt: '2026-12-20T10:00:00.000Z' })); await D.require('data/datasets').updateMeta(ds.id, { savedViews: views }, { quiet: true });
        await onPage('builtin-modellbeskrivning', ds, {}, [['Modellens indelning och delarnas status', 'delar'], ['Ärenden', 'arenden'], ['Vyer över delarna', 'vyer'], ['Grå med snitt', 'sparad-gra'], ['Per klass i snitt', 'sparad-klass'], ['Per fil', 'sparad-fil']]);
      } },
      // P-1450: the signs of a drawing in the file, fetched with a button and told of when a write would take them away
      { name: 'ritning5-tecken', take: ['model-views', 'the signs only the model has are fetched'], at: [['knappen', "press(find('write')); await waitFor(() => handed.length === 1", "Object.assign(host.style, { position: 'fixed', left: '0', top: '0', width: '640px', maxHeight: '100vh', overflow: 'auto', zIndex: '130', background: 'var(--dm-surface)' }); find('section=\"signs\"').scrollIntoView();"], ['meddelandet', "press(await waitFor(() => !host.querySelector('[data-drawing-write][loading]') && find('sign-fetch')"], ['hamtade', "const rows = Array.from(host"]] },
      // P-1463, P-1464, P-1487: a section turned to a wall, a label on the chosen elements, and the schedule's head in menus
      { name: 'ritning5-vinkel', take: ['drawing-view', 'an angle typed and a wall clicked'], at: [['vinkeln', "press(find('wall'));", "Object.assign(host.style, { width: '900px', display: 'grid', gridTemplateColumns: '1fr 1fr' });"], ['valj-vagg', "const none = t("], ['efter-vaggen', "assert.ok(Math.abs(kept.turn"]] },
      { name: 'ritning5-etiketter', take: ['sheet-tags', 'only the elements clicked'], at: [['vald', "press(find('tags-all'))", "Object.assign(host.style, { width: '900px', display: 'grid', gridTemplateColumns: '1fr 1fr' });"]] },
      // P-1616: the plans of the installations and their form
      { name: 'ritning6-vvs', take: ['sheet-services', 'the plan has the lines, the symbols'], at: [0, 1, 2, 5].map((i) => [['dubbel', 'ror', 'luft', '', '', 'el'][i], 'const dxf = await', `{ document.querySelectorAll('[data-scene-sheet]').forEach((x) => x.remove()); const img = document.body.appendChild(h('img', { 'data-scene-sheet': '', alt: 'x', style: { position: 'fixed', inset: '0', width: '100vw', height: '100vh', objectFit: 'contain', background: 'white', zIndex: '9999' } })); img.src = URL.createObjectURL(new Blob([planSheet.build(got[${i}]).pages[0]], { type: 'image/svg+xml' })); await img.decode(); }`]) },
      { name: 'ritning6-scheman', take: ['service-diagram', 'the stacks through the storeys'], at: [0, 1].map((i) => [['stamschema', 'flodesschema'][i], 'const rows = (await', `{ document.querySelectorAll('[data-scene-sheet]').forEach((x) => x.remove()); const img = document.body.appendChild(h('img', { 'data-scene-sheet': '', alt: 'x', style: { position: 'fixed', inset: '0', width: '100vw', height: '100vh', objectFit: 'contain', background: 'white', zIndex: '9999' } })); img.src = URL.createObjectURL(new Blob([planSheet.build(got[${i}]).pages[0]], { type: 'image/svg+xml' })); await img.decode(); }`]) },
      { name: 'ritning7-kanaler', take: ['sheet-services', 'the sheet has room for all'], at: [['plan', 'const { ext, services, scale }', `{ const img = document.body.appendChild(h('img', { 'data-scene-sheet': '', alt: 'x', style: { position: 'fixed', inset: '0', width: '100vw', height: '100vh', objectFit: 'contain', background: 'white', zIndex: '9999' } })); document.querySelectorAll('[data-scene-sheet]').forEach((x) => { if (x !== img) x.remove(); }); img.src = URL.createObjectURL(new Blob([D.require('viz/plan-sheet').build(sheet).pages[0]], { type: 'image/svg+xml' })); await img.decode(); }`]] },
      { name: 'ritning7-lika', take: ['service-diagram', 'equal branches one after another'], at: [['flode', 'const [riser] = await', `{ const img = document.body.appendChild(h('img', { 'data-scene-sheet': '', alt: 'x', style: { position: 'fixed', inset: '0', width: '100vw', height: '100vh', objectFit: 'contain', background: 'white', zIndex: '9999' } })); document.querySelectorAll('[data-scene-sheet]').forEach((x) => { if (x !== img) x.remove(); }); img.src = URL.createObjectURL(new Blob([D.require('viz/plan-sheet').build(flow).pages[0]], { type: 'image/svg+xml' })); await img.decode(); }`], ['stam', 'const apart = made', `{ const img = document.body.appendChild(h('img', { 'data-scene-sheet': '', alt: 'x', style: { position: 'fixed', inset: '0', width: '100vw', height: '100vh', objectFit: 'contain', background: 'white', zIndex: '9999' } })); document.querySelectorAll('[data-scene-sheet]').forEach((x) => { if (x !== img) x.remove(); }); img.src = URL.createObjectURL(new Blob([D.require('viz/plan-sheet').build(riser).pages[0]], { type: 'image/svg+xml' })); await img.decode(); }`]] },
      { name: 'ritning6-stammar', take: ['service-diagram', 'what lies in one storey stands where'], at: [0, 1].map((i) => [['forsta', 'andra'][i], "return 'ok'", `{ document.querySelectorAll('[data-scene-sheet]').forEach((x) => x.remove()); const img = document.body.appendChild(h('img', { 'data-scene-sheet': '', alt: 'x', style: { position: 'fixed', inset: '0', width: '100vw', height: '100vh', objectFit: 'contain', background: 'white', zIndex: '9999' } })); img.src = URL.createObjectURL(new Blob([built[${i}].pages[0]], { type: 'image/svg+xml' })); await img.decode(); }`]) },
      { name: 'ritning6-schemaform', take: ['service-diagram', 'form adds a diagram, whose'], at: [['form', "set(find('schedule'), 'diagram:flow')", "Object.assign(host.style, { width: '900px', display: 'grid', gridTemplateColumns: '1fr 1fr' });"]] },
      { name: 'ritning6-vvsform', take: ['sheet-services', 'the form turns them on'], at: [['form', "turn(find('services'), false)", "Object.assign(host.style, { width: '900px', display: 'grid', gridTemplateColumns: '1fr 1fr' }); find('section=\"services\"').scrollIntoView();"]] },
      // P-864: the copy for Bonsai, and what does not come along
      { name: 'ritning5-bonsai', async run() {
        const ds = await s.house(); await D.require('data/model-drawings').write(ds.id, { drawings: [{ kind: 'plan', storey: 'Plan 1' }, { kind: 'schedule' }] }); await s.mode('exportera', ds);
        const sel = await until(() => all('.dm-center dm-select').find((x) => x.options.some((o) => o.value === 'model-drawings-bonsai')), 'the formats'); sel.value = 'model-drawings-bonsai'; sel.dispatchEvent(new Event('change', { bubbles: true }));
        await until(() => q('[data-bonsai-note]'), 'the note'); await wait(800); await shot('valet');
      } },
      // P-3182: what a model with steps that wait says where it leaves the app, and where it is counted
      { name: 'vantar', async run() {
        const ds = await s.house(); const drafts = await D.ensure(['model'], () => D.require('data/model-drafts')); const own = drafts.count; drafts.count = async (/** @type {string} */ id) => (id === ds.id ? 2 : 0);
        try { for (const id of ['exportera', 'dela', 'hantera', 'analysera', 'kontrollera']) { await s.mode(id, ds); await until(() => q('.dm-center [data-unapproved-note="2"]:not([hidden])'), 'the line in ' + id); await wait(600); await shot(id); } } finally { drafts.count = own; }
      } },
      // P-1515: the copies after the model views, before they are made and with what was told of one
      { name: 'modellvy', async run() {
        const ds = await s.drawn(); await s.mode('exportera', ds); const { bridge } = await D.ensure(['engines'], () => D.require('data/python-bridge')); const own = bridge.runIfcView;
        const sel = () => all('.dm-center dm-select').find((x) => x.options.some((o) => o.value === 'model-view-reference')); await until(sel, 'the formats'); await wait(500); await shot('vanlig');
        for (const [label, id] of [['utkastet', 'model-view-transfer'], ['reference-view', 'model-view-reference']]) { sel().value = id; sel().dispatchEvent(new Event('change', { bubbles: true })); await until(() => q(`[data-view-note="${id}"]`), 'the note'); await wait(400); await shot(label); }
        bridge.runIfcView = async (bytes) => ({ bytes, log: [], info: { view: 'ReferenceView', header: 'ReferenceView_V1.2', why: null, changed: [{ kind: 'cut', n: 1 }, { kind: 'layers', n: 3 }, { kind: 'opening shape', n: 2 }, { kind: 'profile', n: 15 }, { kind: 'quantities', n: 10 }], removed: [{ kind: 'representation Axis', n: 5 }], left: [], unchecked: [] } });
        try { press('[data-course="export"]'); await until(() => { const el = q('[data-export-said]'); return el && !el.hidden; }, 'what was told'); await wait(600); await shot('besked'); } finally { bridge.runIfcView = own; }
      } },
      { name: 'ritning5-tidplanens-menyer', async run() {
        await s.draw(await s.model(planned(), 'Kvarnen med tidplan')); press('[data-model-schedule4d-toggle]'); await until(() => q('[data-gantt]'), 'the chart', 60000); await wait(400); await shot('huvudet');
        for (const m of ['plan', 'review', 'file']) { press(`[data-schedule4d-menu="${m}"]`); await until(() => q('.dm-menu'), 'the menu'); await shot('meny-' + m); const m4 = D.require('ui/menu').current(); if (m4) m4.close(false); await wait(300); }
      } },
      // P-1109, P-1096, P-1052: Trafikverkets brolista, the standard's sets in an IDS file, and the base map before a detailed plan
      // What was built 2026-12-22 to 12-23 and only tried by tests (P-1014, P-1338, P-1358, P-1391, P-1434, P-1445).
      { name: 'syn-soltimmar', async run() {
        const at = D.require('data/geo').wgs84ToSweref(17.0001, 59.05).map(Math.round); await s.app();
        for (const [ds, label] of [[await s.drawn({ map: at }), 'soltimmar'], [await s.house(), 'utan-plats']]) {
          D.shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'building' } }); await D.shell.activate('analysera'); await until(() => q('[data-building-kind]'), 'Byggnadsanalys', 60000);
          await set('[data-building-kind]', 'sun'); await until(() => q('[data-building-sunday]'), 'the day'); await wait(4000); await shot(label);
        }
      } },
      // P-1614: the cooling need per room, as it opens, with its fields filled, hour by hour, and as steps in Ändringar
      { name: 'p1614-kylbehov', async run() {
        const ds = await s.model(D.require('tests/fixtures/cooling-rooms').make('IFC4').text, 'Huset med solrum'); D.shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'building' } }); await D.shell.activate('analysera'); await until(() => q('[data-building-kind]'), 'Byggnadsanalys', 60000);
        await set('[data-building-kind]', 'cooling'); await until(() => q('[data-building-write]'), 'the need', 60000); await wait(800); await shot('tomma-falt');
        const fill = async (more, list) => { if (more) { await until(() => q(`[data-building-more="${more}"]`), more); q(`[data-building-more="${more}"]`).open = true; } for (const [key, value] of Object.entries(list)) { await until(() => q(`[data-building-${key.toLowerCase()}]`), key); await set(`[data-building-${key.toLowerCase()}]`, value); } };
        await fill('', { coolDay: '2026-06-21', coolOut: '27', coolTurbid: '3', coolWeather: 'Provort' }); await fill('loads', { coolPerson: '70', coolEquip: '10', coolGains: 'Exempel' }); await shot('varmen-i-rummen', { show: '[data-building-more="loads"]' });
        await fill('glass', { coolAir: '0.35' }); await shot('glas-och-luft', { show: '[data-building-more="glass"]' }); await fill('skin', { coolAbsorb: '0' }); await until(() => !q('[data-building-write]').hasAttribute('disabled'), 'whole rooms', 60000); await wait(800); await shot('per-rum', { show: '[data-building-write]' }); await fill('mass', { coolMass: '50', coolMassFrom: 'Exempel' }); await wait(1500); await shot('stommen', { show: '[data-building-more="mass"]' }); await fill('skin', { coolAbsorb: '0.6', coolFilm: '20', coolSkinFrom: 'Exempel' }); await wait(1500); await shot('sol-pa-vaggar', { show: '[data-building-more="skin"]' });
        await set('[data-building-coolby]', 'hours'); await wait(1500); await shot('per-timme', { show: '[data-building-write]' }); press('[data-building-write]'); await until(() => q('.dm-right [data-ai-changes] li'), 'the steps in Ändringar', 60000); await wait(500); await shot('i-andringar', { show: '.dm-right [data-ai-changes]' });
      } },
      // P-1718: a window without a shape that no room bounds, and the tools that rest on a sunshade in the model
      { name: 'p1718-solskydd', async run() {
        const ds = await s.model(D.require('tests/fixtures/cooling-rooms').make('IFC4', { astray: true }).text, 'Huset med solskydd'); D.shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'building' } }); await D.shell.activate('analysera'); await until(() => q('[data-building-kind]'), 'Byggnadsanalys', 60000);
        for (const [kind, label] of [['cooling', 'okant-fonster'], ['sun', 'soltimmar'], ['daylight', 'dagsljus']]) { await set('[data-building-kind]', kind); await wait(6000); await shot(label); }
      } },
      // P-2445: the film between saved views, on its way, in the plan and while it is recorded
      { name: 'p2445-vyfilm', async run() {
        const ds = await s.drawn({ gable: true }); const v = (x, y, z) => ({ x, y, z }); const seen = (at, dir, fov) => ({ perspective_camera: { camera_view_point: at, camera_direction: dir, camera_up_vector: v(0, 0, 1), field_of_view: fov } });
        const views = [['Från gatan', seen(v(-6, -16, 9), v(0.55, 0.75, -0.35), 50)], ['Planlösningen', { orthogonal_camera: { camera_view_point: v(6, 3.5, 30), camera_direction: v(0, 0, -1), camera_up_vector: v(0, 1, 0), view_to_world_scale: 16 }, clipping_planes: [{ location: v(0, 0, 1.5), direction: v(0, 0, 1) }] }], ['Från trädgården', seen(v(18, 20, 7), v(-0.6, -0.75, -0.28), 60)]];
        await D.require('data/datasets').updateMeta(ds.id, { savedViews: views.map(([name, viewpoint]) => ({ name, viewpoint, colorBy: '', hidden: [], savedAt: '2026-12-25T10:00:00.000Z' })) }, { quiet: true });
        await s.draw(ds); press('[data-model-views-toggle]'); await until(() => q('[data-model-views-film]'), 'the button'); await wait(600); await shot('sparade-vyer', { show: '[data-model-views-film]' });
        press('[data-model-views-film]'); await until(() => q('[data-viewfilm-row]'), 'the strip', 60000); await wait(600); await shot('remsan');
        const at = async (x) => { const el = q('[data-viewfilm-slider]'); el.value = String(x); el.dispatchEvent(new Event('input', { bubbles: true })); await wait(1200); };
        for (const [x, label] of [[0, 'gatan'], [3, 'vag-1'], [4, 'vag-2'], [5, 'vag-3'], [5.9, 'strax-fore-planen'], [6, 'planen'], [10, 'vag-4'], [12, 'tradgarden']]) { await at(x); await shot(label); }
        press('[data-viewfilm-film]'); await until(() => q('[data-film-record]'), 'the film form', 60000); await wait(400); await shot('spela-in');
      } },
      // P-2550: a view that hides elements and shows a design alternative, and one whose elements are gone
      { name: 'p2550-vy-dolt', async run() {
        const ds = await s.drawn({ gable: true }); const v = (x, y, z) => ({ x, y, z }); const viewpoint = { perspective_camera: { camera_view_point: v(-6, -16, 9), camera_direction: v(0.55, 0.75, -0.35), camera_up_vector: v(0, 0, 1), field_of_view: 50 } };
        const guids = async (like) => (await (await D.require('data/datasets').ensureOpen(ds.id)).engine.exec(`select guid from data where typ like '${like}' order by id`))[0].values.map((r) => String(r[0])); const [walls, roofs] = [await guids('IfcWall%'), await guids('IfcRoof%').catch(() => guids('IfcSlab%'))];
        await D.ensure(['bearbeta']); await D.require('data/design-options').write(ds.id, [{ name: 'Gavel', shown: null, alternatives: [{ name: 'Med vägg', guids: [walls[0]] }, { name: 'Öppen', guids: [walls[1]] }] }]);
        const kept = (name, on, list, shown) => ({ name, viewpoint, colorBy: '', hidden: [], savedAt: '2026-12-25T10:00:00.000Z', visibility: { default_visibility: on, exceptions: list.map((g) => ({ ifc_guid: g })) }, alternatives: [{ question: 'Gavel', shown }] });
        await D.require('data/datasets').updateMeta(ds.id, { savedViews: [kept('Utan tak', true, roofs, 'Med vägg'), kept('Bara väggarna', false, walls, null), kept('Äldre modell', true, roofs.concat(['3GoneSinceThisView0000']), 'Glasad')] }, { quiet: true });
        await s.draw(ds); press('[data-model-views-toggle]'); await until(() => q('[data-model-saved-view="Utan tak"]'), 'the views'); await wait(600);
        for (const [name, label] of [['Utan tak', 'utan-tak'], ['Bara väggarna', 'bara-vaggarna'], ['Äldre modell', 'nagot-borta']]) { press(`[data-model-saved-view="${name}"]`); await wait(1500); await shot(label, { show: '[data-model-views-add]' }); }
      } },
      // P-2545: the status chosen for what is drawn; P-2546: a hole bricked up and one taken out, on a plan of each phase.
      { name: 'p2545-status', async run() {
        const ds = await s.model(D.require('tests/fixtures/plan-house').house, 'Stugan'); await s.open(ds); await D.shell.activate('rita'); await storey(); await wait(800);
        const menu = await until(() => q('[data-model-tools-drawstatus]'), 'Status in the bar', 60000); await shot('ingen-vald'); const btn = /** @type {any} */ (menu); D.require('ui/menu').open({ items: btn.items(), anchor: btn.offsetWidth ? btn : q('dm-view-bar'), label: 'Status' }); await wait(500); await shot('menyn');
        btn.items().find((/** @type {any} */ x) => x.id === 'EXISTING').onSelect(); document.body.click(); await wait(300); await s.menu('build', 'wall'); await until(() => q('[data-model-tools-drawn-as]'), 'the prompt says it', 20000); await wait(600); await shot('vagg-befintlig');
      } },
      { name: 'p2546-skeden', async run() {
        const ds = await s.model(await D.require('tests/fixtures/filled-openings').make().file.text(), 'Ombyggnad'); const plan = (phase) => ({ kind: 'plan', storey: 'Plan 1', cut: 1.5, phase });
        await D.require('data/model-drawings').write(ds.id, { drawings: [plan(''), plan('demolition'), plan('after'), plan('new'), { kind: 'elevation', side: '-y', phase: 'demolition' }, { kind: 'elevation', side: '-y', phase: 'new' }] });
        await onPaper(ds, [['allt', 0], ['rivning', 1], ['efter-rivning', 2], ['det-som-blir', 3], ['fasad-rivning', 4], ['fasad-blir', 5]]);
      } },
      // P-2465, P-2470: the handles of a small slab seen from far away, and many alike steps folded together in Ändringar
      { name: 'p2465-pektytor', async run() {
        const fixture = D.require('tests/shape-fixture'); const ds = await s.model(new TextDecoder().decode(fixture.bytes()), 'Formhuset'); await s.draw(ds, [fixture.IDS.slab]);
        const part = await until(() => q('[data-model-inspector-section="shape"] summary'), 'Form', 20000); if (!part.parentElement.open) part.click(); const toggle = await until(() => q('[data-shape-handles-toggle]'), 'Redigera form', 20000); if (toggle.getAttribute('pressed') !== 'true') press(toggle);
        await until(() => q('[data-shape-handle]'), 'the handles', 20000); const hd = q('.dm-model-host')._dmModel; hd.standardView('top'); hd.setProjection('orthographic', { height: 80 }); await wait(1200);
        const style = document.createElement('style'); style.textContent = '.dm-model-handle { outline: 1px solid red !important; }'; document.head.append(style); await shot('handtag-med-tryckytor'); style.remove(); await shot('handtag');
        D.shell.store.set({ selectedId: ds.id, openModelAi: { datasetId: ds.id, mode: 'change', steps: Array.from({ length: 14 }, (_x, i) => ({ tool: 'transform_elements', args: { ids: [fixture.IDS.column], dx: 0.1 * (i + 1), dy: 0, dz: 0 } })) } }); await D.shell.activate('rita');
        await until(() => q('.dm-right [data-ai-steps-run]'), 'the steps folded', 60000); await wait(500); await shot('steg', { show: '.dm-right [data-ai-steps-run]' });
      } },
      { name: 'syn-livslangd', take: ['service-life', 'service life: the tool in Analysera reads'], at: [['kalla-saknas', "set('[data-service-source]', 'Provk", "set('[data-service-life]', '20', /** @type {any} */ (row));"], ['med-kalla', 'const type = Number((/^#']] },
      { name: 'syn-varianter', async run() {
        const house = D.require('tests/fixtures/plan-house').house; const plan = await s.model(house, 'Stugan'); const step = async (ds, label, steps) => {
          await s.open(ds); await storey(); await wait(800); await shot(label + '-fore'); D.shell.store.set({ selectedId: ds.id, openModelAi: { datasetId: ds.id, mode: 'change', steps } }); await D.shell.activate('rita');
          await until(() => q('.dm-right [data-ai-changes] li'), 'the step in Ändringar', 60000); await storey(); await wait(1200); await shot(label); await shot(label + '-steget', { show: '.dm-right [data-ai-changes]' });
        };
        await step(plan, 'dorr', [{ tool: 'transform_elements', args: { ids: [511], dx: 0, dy: 0.8, dz: 0 } }]);
        await step(await s.model(house, 'Stugan med taket'), 'tak', [{ tool: 'edit_element', args: { id: 763, outline: [[0, 0], [12, 0], [12, 7], [0, 7]] } }]);
        const stair = D.require('tests/house-fixture').house(); await step(await s.model(stair.text, 'Huset med trappan'), 'trappa', [{ tool: 'mirror_elements', args: { ids: [stair.ids.Trappa], start: [2, 1.5], end: [2, 5] } }]);
        const text = D.require('tests/fixtures/drawing-house').ifcText({ gridAt: -2 }); await step(await s.model(text, 'Huset med rutnätet'), 'axel', [{ tool: 'edit_grid', args: { grid: Number(/#(\d+)=IFCGRID\(/.exec(text)[1]), changes: [{ tag: 'B', move: [-1.5, 0] }, { tag: '2', rename: '3' }] } }]);
      } },
      { name: 'syn-dorrtyp-oanvand', async run() {
        const base = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); const body = /(#\d+)=IFCGEOMETRICREPRESENTATIONSUBCONTEXT\('Body'/.exec(base)[1];
        const text = adding(base, ['#9001=IFCCARTESIANPOINT((0.,0.,0.));', '#9002=IFCAXIS2PLACEMENT3D(#9001,$,$);', '#9003=IFCDIRECTION((0.,0.,1.));', '#9004=IFCCARTESIANPOINT((0.6,0.05));', '#9005=IFCAXIS2PLACEMENT2D(#9004,$);', '#9006=IFCRECTANGLEPROFILEDEF(.AREA.,$,#9005,1.2,0.1);', '#9007=IFCEXTRUDEDAREASOLID(#9006,#9002,#9003,2.1);', `#9008=IFCSHAPEREPRESENTATION(${body},'Body','SweptSolid',(#9007));`, '#9009=IFCREPRESENTATIONMAP(#9002,#9008);',
          "#9010=IFCDOORTYPE('0Scen14340000000000001',$,'Pardörr 12x21',$,$,$,(#9009),$,$,.DOOR.,.DOUBLE_DOOR_SINGLE_SWING.,$,$);", "#9011=IFCDOORTYPE('0Scen14340000000000002',$,'Dörr utan form',$,$,$,$,$,$,.DOOR.,.SINGLE_SWING_LEFT.,$,$);", "#9012=IFCWALLTYPE('0Scen14340000000000003',$,'Yttervägg 350',$,$,$,$,$,$,.STANDARD.);"]);
        await s.draw(await s.model(text, 'Kvarnen A-modell')); await storey(); await s.menu('build', 'door'); const pick = await until(() => { const x = q('.dm-right [data-model-tools-type]'); return x && x.options.length > 1 && x; }, 'the types', 20000);
        for (const [label, name] of [['ritad', /Pard/], ['utan-form', /utan form/]]) { await set('.dm-right [data-model-tools-type]', pick.options.find((x) => name.test(x.label)).value); await until(() => q('[data-model-tools-bare]'), 'the size asked for'); await shot(String(label), { show: '.dm-right [data-model-tools-build]' }); }
        // A name the file has already, told as it is written in Ny typ (P-1321).
        s.button(/^(Ny typ|New type|Neuer Typ)/, '.dm-right'); await until(() => q('[data-type-maker]'), 'Ny typ'); await set('[data-type-maker-kind]', 'wall'); await set('[data-type-maker-name]', 'yttervägg 350'); await until(() => q('[data-type-maker-name]').getAttribute('error'), 'the name told'); await shot('namnet-finns', { show: '.dm-right [data-type-maker]' });
      } },
      { name: 'syn-kalkyl', async run() {
        const f = D.require('tests/strip-fixture'); const base = D.require('tests/fixtures/drawing-house').ifcText({}); await s.draw(await s.model(adding(base, f.COSTS(s.ids(base, 'IFCWALL')[0])), 'Kvarnen med kalkyl')); press('[data-model-costs5d-toggle]'); await until(() => q('[data-costs5d-pick]'), 'the items', 60000);
        press('[data-costs5d-pick="9512"]'); await until(() => q('[data-costs5d-edit]'), 'the item'); press('[data-costs5d-edit]'); await until(() => q('[data-op-field="parent"]'), 'Ligger under'); await wait(300); await shot('ligger-under', { show: '[data-op-field="parent"]' }); press('[data-cost-file-open]'); await until(() => q('[data-cost-file-pick]'), 'Läs in kalkyl');
        const files = D.require('platform/files'); const keep = files.pick; files.pick = async () => [new File(['Nivå;Kod;Benämning;Mängd;Enhet;À-pris\n1;1.1;Yttervägg;10;m2;1100\n2;1.2;Städ;3;st;500\n1;1.3;Målning;20;m2;180\n'], 'Kalkyl.csv')];
        try { press('[data-cost-file-pick]'); await until(() => q('[data-cost-file-diff]'), 'the difference'); } finally { files.pick = keep; } await wait(400); await shot('flyttad', { show: '[data-cost-file]' });
      } },
      { name: 'syn-krav-matris', async run() {
        await s.file('matris.csv', 'Nr;Byggdel;Brandklass;U-värde (W/m²K);Bredd [mm];Bärande;Anmärkning\n1;Ytterväggar;EI 60;≤ 0,18;;Ja;se ritning\n2;Dörrar;x;;minst 900;-;\n3;Fönster;nej;1,2;;;\n4;Badrum;;;;;', 'Kravmatris Kvarnen'); const ds = D.shell.store.get().datasets.find((d) => /Kravmatris/.test(d.name)); await s.mode('kontrollera', ds);
        press(await until(() => q('[data-card="requirement-sheet"]:not([hidden]) [data-reqsheet-open]'), 'the card', 20000)); await until(() => q('dialog[open] [data-reqsheet-row]'), 'the rows'); await wait(300); await shot('matris');
        press('dialog[open] [data-reqsheet-fix="2-5"]'); await set('dialog[open] [data-reqsheet-where]', 'Name'); await set('dialog[open] [data-reqsheet-where-text]', 'Entré'); await shot('galler', { show: 'dialog[open] [data-reqsheet-where]' });
      } },
      { name: 'syn-granskning', async run() {
        const plan = D.require('data/delivery-plan'); await s.app(); const rows = [['A-modell', 'Väggar, dörrar och fönster', 'Bygghandling', '2027-03-01', 'IFC4', 'Eva Exempel, Arkitekt AB', 'Nordbo Lindholm', '', 'Frågor till eva@example.org'], ['K-modell', 'Stommen', 'Bygghandling', '2027-03-01', 'IFC4', 'Konstruktör', 'Beställare', '', '']];
        const ds = await D.require('data/datasets').create({ name: 'Leveransplan Kvarnen', columns: plan.tableOf([]).columns, rows }); await s.listed(ds.id); await s.mode('kontrollera', ds); press(await until(() => q('[data-requirements-make]'), 'Kravdokument')); await until(() => q('[data-review-document-unsure]'), 'the names that may be either', 30000); await wait(300); await shot('osakra-namn');
      } },
      // New in 0.8.1: the seals of penetrations, a number that may be a tax number, the edges without a guard, and another theme while a plan is measured.
      { name: 'n081-brandtatning', widths: [390], async run() {
        const ds = await s.model(D.require('tests/fixtures/fire-house').make().text, 'Brandhuset'); await s.mode('kontrollera', ds, 'fire-penetrations'); await shot('fore', { show: '[data-card="fire-penetrations"]' });
        press('[data-fire-penetrations-run]'); await until(() => q('[data-fire-penetrations-check]'), 'the penetrations', 90000); await wait(500); await shot('kortet', { show: '[data-card="fire-penetrations"]' });
        q('[data-fire-penetrations-check="B01"]').open = true; await shot('otatade', { show: '[data-fire-penetrations-check="B01"]' }); await shot('ej-provat', { show: '[data-firepen-unread]' });
      } },
      { name: 'n081-gissning', widths: [390], async run() {
        const ds = await s.file('bescheide.csv', 'Vorgang;Text\n1;Bescheid 198/815/08152\n2;Frage an eva@example.org\n3;Fenster im Erdgeschoss', 'Bescheide'); await D.ensure(['share'], () => null); const review = D.require('ui/share/review');
        void review.issue(null, { texts: { title: 'Bescheid 198/815/08152', comment: 'Frage an eva@example.org' }, server: 'Dataregium', project: 'Kvarnen' }); await until(() => q('[data-review-issue]'), 'the review of an issue'); await shot('arende'); q('dialog[open]').close(); await wait(300);
        void review.review({ ui: { dialog: D.require('ui/overlays').dialog }, store: { get: () => ({ datasets: [{ id: ds.id, name: ds.name }], trash: [] }) } }, [ds.id], { to: { kind: 'menu' } }); await until(() => q('dialog[open]'), 'the review of a dataset'); await wait(1500); await shot('datamangd');
      } },
      { name: 'n081-kant-utan-racke', widths: [390], async run() {
        await s.mode('kontrollera', await s.model(D.require('tests/house-fixture').house({ rail: false }).text, 'Huset utan räcke'), 'design'); press('[data-design-run]'); const found = await until(() => q('[data-design-check="D06"]'), 'Kant utan räcke', 90000); found.open = true; await wait(400); await shot('fynden', { show: '[data-design-check="D06"]' });
      } },
      { name: 'n081-tema', async run() {
        const { line, now, at } = await photographed({}); press(line.querySelector('[data-plan-underlay-calibrate]')); await until(() => q('[data-plan-underlay-cal-measure]'), 'Kalibrera'); await wait(500); await clicks([at(2, 2.4)]);
        const theme = D.require('ui/theme'); theme.set('light'); await wait(700); const plan = q('[data-model-plan] .dm-model-plan-map')._dmStorey; const point = JSON.stringify(now().state.cal.own); theme.set('dark'); await wait(900);
        if (q('[data-model-plan] .dm-model-plan-map')._dmStorey !== plan || JSON.stringify(now().state.cal.own) !== point || !q('[data-plan-underlay-cal-measure]')) throw new Error('the measuring is lost with the theme'); await shot('matningen', { show: '[data-plan-underlay-cal-measure]' });
        await until(() => q('[data-plan-underlay-cal-cancel]'), 'Avbryt'); press('[data-plan-underlay-cal-cancel]'); await wait(400); press(await until(() => q('[data-plan-underlay-straight]'), 'Räta upp')); await until(() => q('[data-plan-underlay-straight-panel]'), 'the four corners'); await wait(500); await shot('hornen', { show: '[data-plan-underlay-straight-panel]' });
      } },
      { name: 'syn-ids-standard', async run() {
        const { bridge } = await D.ensure(['engines'], () => D.require('data/python-bridge')); const real = bridge.runIfcTemplateTable; const status = { types: ['IFCLABEL'], values: ['NEW', 'EXISTING', 'DEMOLISH', 'TEMPORARY'] }; const v = (x) => `<ids:simpleValue>${x}</ids:simpleValue>`;
        const prop = (name, value) => `<ids:property dataType="IFCLABEL" cardinality="required"><ids:propertySet>${v('Pset_WallCommon')}</ids:propertySet><ids:baseName>${v(name)}</ids:baseName>${value ? `<ids:value>${v(value)}</ids:value>` : ''}</ids:property>`;
        const spec = (name, inner) => `<ids:specification name="${name}" ifcVersion="IFC4"><ids:applicability minOccurs="1"><ids:entity><ids:name>${v('IFCWALL')}</ids:name></ids:entity></ids:applicability><ids:requirements>${inner}</ids:requirements></ids:specification>`;
        bridge.runIfcTemplateTable = async () => ({ Pset_WallCommon: { Status: status, FireRating: ['IFCLABEL'] } });
        try {
          const ds = await s.file('status.ids', `<?xml version="1.0"?><ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS"><ids:info><ids:title>Väggar som rivs</ids:title></ids:info><ids:specifications>${spec('Väggar som rivs', prop('Status', 'RIVS'))}${spec('Brandklass', prop('FireRatings'))}</ids:specifications></ids:ids>`, 'Krav på väggar');
          await s.mode('kontrollera', ds); press(await until(() => q('[data-ids-lint-standard-run]'), 'the button', 30000)); await until(() => q('[data-ids-lint-standard="tried"]'), 'tried'); await wait(400); await shot('varden', { show: '[data-ids-lint]' });
        } finally { bridge.runIfcTemplateTable = real; }
      } },
      { name: 'syn-ordbocker', take: ['bsdd-class', 'a dictionary goes into every file'], at: [['valen', 'const use = Array.from(document.querySelectorAll('], ['pa-vag-in', 'assert.deepEqual(added.map(']] },
      { name: 'syn-fraga', async run() {
        const a = await s.file('rum.csv', 'rum;vaning;area\nKök;Plan 1;14\nSovrum;Plan 2;12\nHall;Plan 1;8\nBadrum;Plan 2;6\n', 'Rumsförteckning'); const b = await s.file('vaningar.csv', 'vaning;etapp\nPlan 1;Etapp 1\nPlan 2;Etapp 2\n', 'Våningar'); await s.mode('soka', a);
        (await until(() => all('.dm-center dm-tabs [role="tab"]').find((x) => x.textContent.trim() === D.t('soka.tabs.fraga')), 'the tab')).click(); const tab = await until(() => { const m = D.shell.modes.get('soka'); return m.queryTab && m.queryTab.state.spec && m.queryTab.state.metas.size && m.queryTab; }, 'Fråga'); await wait(500); await shot('fran-borjan');
        await tab.setSpec({ from: { datasetId: a.id }, joins: [{ datasetId: b.id, type: 'inner', on: [{ left: 'vaning', right: 'vaning' }] }], columns: [{ source: 1, column: 'etapp' }, { source: 0, column: 'area', agg: 'sum', alias: 'summa' }], where: { op: 'and', items: [{ source: 0, column: 'area', cmp: '>=', value: '7' }, { source: 0, column: 'rum', cmp: 'contains', value: 'k' }] }, orderBy: [{ alias: 'summa', dir: 'desc' }], limit: 50 });
        await wait(600); await shot('ifylld'); await shot('villkor', { show: '.dm-center .dm-fraga-card' }); await tab.run(); await wait(600); await shot('svar', { show: '.dm-center .dm-fraga-sql' });
      } },
      { name: 'syn-logga-in-igen', take: ['opencde7', 'a dangerous action the server wants a fresh sign-in for'], first: ['opencde VII: the admin scope is asked for at sign-in'], at: [['fragan', "button(asked, t('admin.again.go')).click()", "Object.assign(ui.el.style, { position: 'fixed', inset: '0', padding: '16px', overflow: 'auto', background: 'var(--dm-bg)', zIndex: '9000' });", '[data-admin-again]']] },
      { name: 'syn-status', async run() {
        const base = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); const w = s.ids(base, 'IFCWALL'); const set2 = (k, value, list) => [`#${k}=IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('${value}')),$);`, `#${k + 1}=IFCPROPERTYSET('0Scen1338${k}000000001',$,'Pset_WallCommon',$,(#${k}));`, `#${k + 2}=IFCRELDEFINESBYPROPERTIES('0Scen1338${k}000000002',$,$,$,(${list.map((x) => '#' + x)}),#${k + 1});`];
        await s.open(await s.model(adding(base, set2(9001, 'NEW', w.slice(3)).concat(set2(9011, 'EXISTING', w.slice(1, 3)), set2(9021, 'DEMOLISH', w.slice(0, 1)))), 'Kvarnen, ombyggnad')); await until(() => q('[data-model-status-filter]'), 'the statuses', 20000); await shot('rutorna', { show: '[data-model-status-filter]' });
        q('[data-model-status-shown="DEMOLISH"]').click(); await wait(1000); await shot('rivs-dolt', { show: '[data-model-status-filter]' });
      } },
      { name: 'syn-internet', take: ['ifc-native', 'the card Native IFC in Kontrollera reads'], at: [['nekat', 'let asked = 0; bridge.runIfcNativeReport', '', '[data-card="native"]']] },
      { name: 'syn-arbetsdagar', async run() {
        await s.draw(await s.model(planned(), 'Kvarnen med tidplan')); press('[data-model-schedule4d-toggle]'); await until(() => q('[data-gantt]'), 'the chart', 60000); press('[data-gantt-pick="9230"]'); await until(() => q('[data-schedule4d-work]'), 'the task'); await wait(500); await shot('uppgiften', { show: '[data-schedule4d-work]' });
        press('[data-schedule4d-link]'); await until(() => q('[data-op-form="link"]'), 'the order'); await wait(300); await shot('ordningen', { show: '[data-op-form="link"]' });
      } },
      { name: 'syn-sula', async run() {
        const base = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); await s.draw(await s.model(base, 'Kvarnen A-modell')); await storey(); await s.menu('build', 'footing'); await until(() => q('[data-model-tools-footing="below"]'), 'the depth'); await set('[data-model-tools-footing="below"]', '0.6'); await shot('djup', { show: '.dm-right [data-model-tools-build]' });
      } },
      { name: 'syn-balk', async run() {
        const base = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); const id = s.ids(base, 'IFCBEAM')[0]; const ops = await D.ensure(['ai', 'model-new'], () => D.require('data/ifc-ops')); const real = ops.editInfoOf;
        ops.editInfoOf = async () => ({ parameters: { id, name: 'Balk', kind: 'shape', ifc_class: 'IfcBeam', along: 'x', base: 2.45, shape: { profile: 'rectangle', x: 0.2, y: 0.3, depth: 5.65, section: null, line: 'middle' }, outline: null, type: null }, types: [], templates: [] });
        try { await s.draw(await s.model(base, 'Kvarnen A-modell'), [id]); press(await until(() => q('.dm-right [data-model-edit-element]'), 'Ändra')); await until(() => q('[data-element-edit-measure="line"]'), 'the line'); await wait(300); await shot('andra', { show: '.dm-right [data-element-edit-measure]' }); } finally { ops.editInfoOf = real; }
      } },
      { name: 'syn-enheter', take: ['federation', 'merging by the map: the dialog says where'], at: [['dialogen', 'first.click(2);'], ['fragan', 'assert.deepEqual(units, [false, t(', "void confirm(units[1], { title: t('model.federation.merge'), okLabel: t('model.federation.merge.units.run') }); await waitFor(() => document.querySelector('dialog[open] .dm-dialog-actions'), 5000, 'the question');"]] },
      { name: 'krav-brolista', take: ['bridge-list', 'the card reads the objects'], show: '[data-card="bridge-list"]', at: [['grupp', "await p.press('[data-bridgelist-move]')"], ['tabell', "const grid = q('[data-bridgelist-table]')"], ['ids', "await p.press('[data-bridgelist-save]')"], ['skrivet', "await p.write('[data-bridgelist-group]', 'Pset_Bro')"]] },
      // A model's own copy on this computer's server beside the shared one (P-2110, P-2109, P-2301, P-2302). No server is asked: its answers are made up.
      { name: 'egen-anslut', async run() {
        await s.app(); D.shell.store.set({ pendingImportSource: 'opencde' }); await D.shell.activate('inhamta'); const card = await until(() => q('[data-local-server]'), 'the card'); await wait(500); await shot('kortet', { show: '[data-local-server]' });
        const local = await D.ensure(['cde'], () => D.require('api/families/opencde-local')); const real = local.connect; const text = D.require('ui/i18n').t('opencde.local.err.silent.web', { host: '127.0.0.1:8000', origin: 'https://client.opencdeserver.org' });
        local.connect = async () => { throw new Error(text); };
        try { const b = card.querySelector('[data-local-connect]'); (b.querySelector('button') || b).click(); await until(() => q('[data-local-server] [role="alert"]'), 'what is missing'); await wait(300); await shot('inget-svar', { show: '[data-local-server]' }); } finally { local.connect = real; }
      } },
      { name: 'egen-kopia', async run() {
        const ds = await s.drawn({ style: true }); await D.ensure(['cde', 'dela']); const opencde = D.require('api/families/opencde'); const connectors = D.require('api/connectors'); const secrets = D.require('api/secrets'); const datasets = D.require('data/datasets');
        const SHARED = { format: 'dataspatium-api/1', id: 'opencde-bild-gemensam', name: 'Gemensamma servern', baseUrl: 'https://cde.example.org', family: { type: 'opencde', bcfVersion: '3.0' }, auth: { type: 'oauth2_pkce' } }; const OWN = Object.assign({}, SHARED, { id: 'opencde-bild-egen', name: 'Dataregium på den här datorn', baseUrl: 'http://127.0.0.1:8000' });
        const home = (c, host, documentId, versionIndex) => ({ connectorId: c.id, connectorName: c.name, host, projectId: 'p-' + documentId, projectName: 'Kvarnen', kind: 'document', documentId, versionIndex, reference: '/documents/1.0/documents/' + documentId + '/versions/' + versionIndex + '/download', fetchedAt: '2026-01-02T03:04:05Z' });
        for (const c of [SHARED, OWN]) { await connectors.save(c); secrets.set(c.id, { token: 'made-up-token', expiresAt: String(Date.now() + 3600000) }); } const real = Object.assign({}, opencde);
        Object.assign(opencde, { capabilities: async () => ({ present: true, server: { name: 'Dataregium' }, tier: null, apis: {}, scopes: [], extensions: {}, limits: {}, links: {} }), containersOf: async () => ({ parts: ['versions', 'create'] }), container: async () => ({ data: { description: '' }, etag: 'e1' }), messageMax: async () => 200, takesChanges: async (c) => c.id === SHARED.id, takesFiles: async () => false, mergesUploads: async () => true,
          newerVersion: async () => ({ newer: false, version: null }), projects: async (c) => [{ project_id: c.id === OWN.id ? 'p-egen' : 'p-gem', name: 'Kvarnen' }], extensions: async () => ({}), checkSteps: async () => null });
        try {
          const meta = await datasets.get(ds.id); await datasets.updateMeta(ds.id, { source: Object.assign({}, meta.source, { cde: home(OWN, '127.0.0.1:8000', 'egen', 12), other: home(SHARED, 'cde.example.org', 'gem', 4) }) }); D.shell.store.set({ datasets: await datasets.list('all'), delaTab: 'cde' });
          await s.mode('dela', ds); await until(() => q('[data-cde-homes]'), 'the two servers'); await wait(800); await shot('dela-egen', { show: '[data-cde-homes]' });
          const b = q('[data-cde-home-change]'); (b.querySelector('button') || b).click(); await until(() => q('[data-cde-homes="' + SHARED.id + '"]'), 'the shared one in use'); await wait(1200); await shot('dela-gemensam', { show: '[data-cde-homes]' });
          await s.draw(await datasets.get(ds.id)); await shot('rita-meny', { before: async () => { if (!q('.dm-menu')) press('[data-model-group="data"]'); await wait(300); } }); D.shell.store.set({}); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(300);
          D.require('ui/bearbeta/own-save').save({ ui: D.shell.ui || { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast, dialog: D.require('ui/overlays').dialog }, store: D.shell.store, shell: D.shell, services: { exporter: D.require('io/export'), files: D.require('platform/files') } }, ds.id);
          await until(() => q('dialog[open] [data-server-message]'), 'the words'); await wait(400); await shot('rita-spara'); q('dialog[open]').close();
        } finally { Object.assign(opencde, real); }
      } },
      { name: 'dela-bip', take: ['bip-places', 'Exportera tells what is missing'], show: '.dm-center', at: [['saknas', "await p.press('[data-bip-move]')"], ['flyttat', "const options = note.options(ds)"]] },
      { name: 'm11-bvd', take: ['bip-places', 'building product declaration is given'], at: [['formulär', "assert.equal(await form.make(), true, error());", "Object.assign(form.el.style, { position: 'fixed', inset: '0 auto 0 0', width: '360px', padding: '16px', background: 'var(--dm-bg)', zIndex: '9000' });", '[data-structure-change=\"declare\"]']] },
      { name: 'krav-ids', take: ['ids', 'the card tries the standard'], show: '[data-ids-lint]', at: [['fore', "assert.equal(calls.length, 0, 'nothing is read by itself')"], ['fynd', "assert.equal(host.querySelectorAll("]] },
      { name: 'krav-grundkarta', take: ['base-map', 'the card in Kontrollera'], show: '[data-card="base-map"]', at: [['fynd', "assert.equal(q('[data-basemap-attr"], ['viktiga', "await waitFor(async () => { const x"]] },
      { name: 'krav-grundkarta-ritning', take: ['base-map', 'a DXF drawing is checked as it is'], show: '[data-card="base-map"]', at: [['ritning', "files.download = ("], ['arenden', "go(pick); await waitFor("]] },
      // Another computer has written the same file in a shared folder (P-2347).
      { name: 'delad-mapp', take: ['shared-folder', 'the shell says which computer came before'], at: [['datamangd', "press(dialog.closest('dialog').querySelector('[data-clash-choice"], ['portabel-mapp', "sel.value = 'mine'; press(body"]] },
      // Upprepa lägenhet (P-2446): the rooms clicked, the copy at the pointer and laid, the other storey, and what alike flats have unlike.
      { name: 'upprepa-lagenhet', async run() {
        const f = (key) => `[data-model-tools-build="flat.${key}"]`; const view = () => q('[data-model-plan] .dm-model-plan-map')._dmStorey; const near = async () => { view().map.getView().setCenter([8, 4]); view().map.getView().setResolution(Math.max(0.016, 19 / q('[data-model-plan]').clientWidth)); view().map.renderSync(); await wait(300); };
        await s.draw(await s.model(D.require('tests/fixtures/flat-house').start, 'Huset med en lägenhet')); await storey(); await s.menu('build', 'flat'); await until(() => q(f('from')), 'the rooms read', 30000); await near(); await clicks([[2, 3], [6, 1], [6.5, 5]]); await wait(300); await shot('rummen', { show: '.dm-right ' + f('from') });
        press(f('picking')); await until(() => q(f('mirror')), 'where'); await set(f('corner'), 'se'); const on = q(f('mirror')); on.checked = true; on.dispatchEvent(new Event('change', { bubbles: true })); await hover([8, 0]); await wait(300); await shot('vid-pekaren', { show: '.dm-right ' + f('mirror') });
        await clicks([[8, 0]]); await wait(6000); await near(); await shot('lagd', { show: '.dm-right [data-flat-line="said.0"]' }); await shot('andringar', { show: '.dm-right [data-ai-changes]' }); await shot('fler-alternativ', { show: '.dm-right ' + f('type') });
        await set(f('where'), 'same'); await wait(300); await shot('andra-vaningar', { show: '.dm-right ' + f('lay') }); const up = q('[data-flat-storey="Plan 2"]'); up.checked = true; up.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); press(f('lay')); await wait(5000); await shot('lagd-over', { show: '.dm-right [data-flat-line="said.0"]' }); await storey('Plan 2'); await wait(1500); await near(); await shot('vaningen-over');
        // Turned a quarter, at the pointer beside the house.
        await storey('Plan 1'); await set(f('where'), 'point'); const no = q(f('mirror')); no.checked = false; no.dispatchEvent(new Event('change', { bubbles: true })); await set(f('angle'), '90'); view().map.getView().setCenter([14, 4]); view().map.getView().setResolution(Math.max(0.016, 34 / q('[data-model-plan]').clientWidth)); view().map.renderSync(); await wait(300); await hover([26, 0]); await wait(300); await shot('vriden', { show: '.dm-right ' + f('angle') }); await clicks([[26, 0]]); await wait(5000); await shot('vriden-lagd', { show: '.dm-right [data-flat-line="said.0"], .dm-right [data-model-tools-error]' });
      } },
      { name: 'upprepa-lika', async run() {
        const text = D.require('tests/fixtures/flat-house').laid(); const id = Number(/#(\d+)=IFCELEMENTASSEMBLY\('[^']*',[^,]*,'Lgh A 1'/.exec(text)[1]); const ds = await s.model(text, 'Huset med två lägenheter'); await s.draw(ds, [id]);
        await until(() => q('.dm-right [data-whole-unlike]'), 'the hint', 60000); await wait(800); await shot('helhet', { show: '.dm-right [data-whole-unlike]' }); press('.dm-right [data-whole-unlike-show]'); await until(() => q('dialog[open] [data-alike]'), 'the dialog', 20000); await wait(300); await shot('dialogen');
        q('dialog[open] [data-alike] details').open = true; await wait(200); await shot('delarna');
      } },
      // What stands along a road and how it is made (P-2190): a model made by the core, so that no Python runs.
      { name: 'rest1-vagutrustning', async run() {
        const ds = await s.model(D.require('tests/fixtures/road-furniture-fixture').text(), 'Infarten med utrustning'); await s.draw(ds); await shot('i-3d'); await storey(); const on = await road(ds, 45, 95); await shot('i-plan'); await road(ds, 20, 45); await wait(500);
        await s.menu('build', 'roadsign'); await set('[data-model-tools-build="roadsign.code"]', 'B1'); await hover(on(30, 4.5)); await shot('marke-vid-pekaren', { show: '[data-model-tools-build="roadsign.what"]' }); await clicks([on(30, 4.5)]); await wait(500); await shot('marke-utlagt', { show: '[data-model-tools-build="roadsign.what"]' });
        await set('[data-model-tools-build="roadsign.what"]', 'light'); await set('[data-model-tools-build="roadsign.spacing"]', '10'); await clicks([on(5, 5)]); await hover(on(36, 5)); await shot('belysning-i-rad', { show: '[data-model-tools-build="roadsign.what"]' }); await clicks([on(35, 5)]);
        await s.menu('build', 'sweep'); await set('[data-model-tools-build="sweep.kind"]', 'guardrail'); await set('[data-model-tools-build="sweep.spacing"]', '2'); await shot('vagracke', { show: '[data-model-tools-build="sweep.kind"]' }); await clicks([on(3, 0), on(38, 0)]); await wait(800); await shot('vagracke-utlagt', { show: '[data-model-tools-build="sweep.kind"]' });
        await s.schedule(ds.id, 'roadequipment'); await shot('forteckningen');
      } },
      { name: 'rest1-dela-vid-sektion', async run() {
        const ds = await s.model(D.require('tests/fixtures/road-fixture').text(1), 'Infarten'); await s.draw(ds, [129]); await storey(); const on = await road(ds, 40, 90); await s.menu('build', 'splitalong'); await until(() => q('[data-model-tools-build="splitalong.at"]') && !q('[data-model-tools-build="splitalong.go"]').disabled, 'the element read');
        await clicks([on(20, 0), on(55, 0)]); await hover(on(35, 2)); await shot('sektionerna', { show: '[data-model-tools-build="splitalong.by"]' }); await set('[data-model-tools-build="splitalong.by"]', 'even'); await set('[data-model-tools-build="splitalong.step"]', '20'); await shot('jamna-delar', { show: '[data-model-tools-build="splitalong.by"]' });
      } },
      // Road markings by the rules, a symbol, a closed area, arrows in a row, and a surface with a hole (P-2204, P-2223).
      { name: 'rest1-vagmarkering', async run() {
        const text = D.require('tests/fixtures/road-fixture').text(1); const way = '[data-model-tools-build="roadmark.way"]'; const m = (key) => `[data-model-tools-build="roadmark.${key}"]`; const ds = await s.model(text, 'Infarten'); await s.draw(ds, [129]); await storey(); const on = await road(ds, 22, 46);
        await s.menu('build', 'roadmark'); await until(() => !/reading/.test(q(way).closest('.dm-right').innerHTML.match(/roadmark\.reading/) || ''), 'the surface'); await wait(1500); await set(m('road'), 'rural'); await clicks([on(4, 0)]); await hover(on(30, 0)); await shot('linje-enligt-reglerna', { show: way }); await clicks([on(30, 0)]);
        await set(m('painted'), 'warning'); await shot('varningslinje', { show: way }); await set(way, 'symbol'); await set(m('symbol'), 'turn5'); await hover(on(20, -1.5)); await shot('symbol-vid-pekaren', { show: way }); await clicks([on(20, -1.5)]); await wait(500); await shot('symbol-utlagd', { show: way });
        await set(m('count'), '3'); await road(ds, 40, 90); await hover(on(70, -1.5)); await shot('pilar-i-rad', { show: way }); await clicks([on(70, -1.5)]); await road(ds, 32, 30); await set(way, 'hatched'); await clicks([on(26, -2), on(38, -2), on(38, -0.4)]); await hover(on(30, -0.4)); await shot('sparromrade-ritas', { show: way }); await clicks([on(30, -0.4), on(26, -2)]); await wait(500); await shot('sparromrade-klart', { show: way });
      } },
      { name: 'rest1-markering-hal', async run() {
        const text = D.require('tests/fixtures/road-fixture').text(1); const body = /(#\d+)=IFCGEOMETRICREPRESENTATIONSUBCONTEXT\('Body'/.exec(text)[1]; const ds0 = [16, -5.5, 0];
        const lines = [`#99001=IFCCARTESIANPOINT((${ds0.map((v) => v.toFixed(2)).join()}));`, '#99002=IFCAXIS2PLACEMENT3D(#99001,$,$);', '#99003=IFCLOCALPLACEMENT($,#99002);', '#99004=IFCRECTANGLEPROFILEDEF(.AREA.,$,$,0.8,0.8);', '#99005=IFCDIRECTION((0.,0.,1.));', '#99006=IFCEXTRUDEDAREASOLID(#99004,$,#99005,60.);', `#99007=IFCSHAPEREPRESENTATION(${body},'Body','SweptSolid',(#99006));`, '#99008=IFCPRODUCTDEFINITIONSHAPE($,$,(#99007));', "#99009=IFCOPENINGELEMENT('0Scen21900000000000001',$,'Brunn',$,$,#99003,#99008,$,.OPENING.);", "#99010=IFCRELVOIDSELEMENT('0Scen21900000000000002',$,$,$,#129,#99009);"];
        const ds = await s.model(text.replace(/ENDSEC;\s*END-ISO/, lines.join('\n') + '\n$&'), 'Infarten med brunn'); await s.draw(ds, [129]); await storey(); const on = await road(ds, 22, 46); await s.menu('build', 'roadmark'); await until(() => /hål|opening|Öffnung/.test(q('.dm-right').textContent), 'the note of the hole').catch((err) => state.errors.push(say(err)));
        await set('[data-model-tools-build="roadmark.left"]', '-1.5'); await clicks([on(10, 0)]); await hover(on(30, 0)); await shot('halet', { show: '[data-model-tools-build="roadmark.holes"]' });
      } },
      // The building's logbook in Rita, where it is as wide as it is for the one who uses it (P-2185, P-2176).
      { name: 'rest2-loggboken', async run() {
        const sec = (id) => `[data-logbook-section="${id}"]`; await s.app(); const earlier = await s.model(logHouse(true), 'Kvarnen 2025'); const ds = await s.model(logHouse(false), 'Kvarnen'); await D.require('analysis/energy-number').keep(ds.id, { category: 'house', atemp: '100', table: 1, energy: { el: '5000' }, typical: true });
        await s.draw(ds); press('[data-model-logbook-toggle]'); await until(() => q(sec('upkeep')) && !q('[data-logbook] dm-progress'), 'the logbook', 60000); await wait(1500); await shot('skotsel', { show: sec('upkeep') }); press('[data-log-upkeep-move]'); await wait(400); await shot('skotsel-flytta', { show: '[data-op-form="log-upkeep-move"]' });
        await until(() => all('[data-log-consumption-chart][data-drawn]').length >= 2, 'the charts', 20000).catch((err) => state.errors.push(say(err))); await shot('forbrukning', { show: sec('consumption') }); await shot('forbrukning-manad', { show: '[data-log-consumption-chart="Heat"]' }); await shot('aterbruk', { show: sec('reuse') }); press('[data-log-reuse-take]'); await wait(400); await shot('ta-ut-ur-lagret', { show: sec('reuse') + ' [data-op-form]' });
        const count = await until(() => q('[data-log-values-count]') || all(sec('values') + ' dm-button')[0], 'Beräkna'); press(count); await until(() => q('[data-log-values-row]'), 'the values', 90000); await shot('beraknade-varden', { show: sec('values') });
        const pick = await until(() => { const x = q(sec('follow') + ' [data-log-follow-model]'); return x && (x.options ? x : x.querySelector('dm-select, select')); }, 'the earlier models'); const it = Array.from(pick.options).find((o) => o.value === earlier.id); if (!it) throw new Error('the earlier model is not offered: ' + pick.outerHTML.slice(0, 300)); pick.value = it.value; pick.dispatchEvent(new Event('change', { bubbles: true }));
        await until(() => q('[data-log-follow-event], [data-log-follow-change]'), 'what is found', 60000); await shot('fortsatt', { show: sec('follow') });
      } },
      { name: 'rest2-overlamning', async run() {
        const ds = await s.model(logHouse(false), 'Kvarnen'); await s.mode('dela', ds); press(await until(() => q('[data-logbook-open]'), 'Loggbok')); await until(() => q('dialog[open] [data-logbook-missing]'), 'the dialog', 60000); await wait(800); await shot('valen', { show: '[data-logbook-consumption]' });
        const sw = q('[data-logbook-handover]'); sw.checked = true; sw.dispatchEvent(new CustomEvent('change')); await wait(1500); await shot('overlamning', { show: '[data-logbook-handover]' }); press(all('dialog[open] .dm-dialog-actions dm-button').pop());
        await until(() => q('dialog[open] [data-review-ifc="consumption"]'), 'the review', 60000); await wait(500); await shot('granskningen', { show: '[data-review-ifc="consumption"]' });
      } },
      { name: 'rest2-rivningsmaterial', async run() {
        await D.require('data/country').set('FI'); const ds = await s.model(logHouse(false), 'Kvarnen'); await s.mode('kontrollera', ds, 'logcheck'); await wait(500); if (!q('[data-logcheck-kinds]')) press(await until(() => q('[data-logcheck-run]'), 'Kontrollera')); await until(() => q('[data-logcheck-kinds]'), 'the table', 60000); await wait(400); await shot('kortet', { show: '[data-card="logcheck"]' }); await shot('tabellen', { show: '[data-logcheck-kinds]' });
      } },
      { name: 'rest2-jamfor-planer', take: ['model-compare', 'what a group, a task or a cost item leads to'], at: [['planer', "const task = r.plans.schedules.changed.find((e) => e.namn === 'Stomme')", "panel.el.style.width = '340px';", '[data-compare-schedules-changed]'], ['jamfors-inte', "const scope = Array.from(panel.el.querySelectorAll", '', '[data-compare-scope="plans"]']] },
      // The climate among the logbook's values, by made-up figures and of a model of four hundred walls (P-2177), and a junction's layers under another surface before the preview (P-2292).
      { name: 'rest5-klimatet', async run() {
        await s.app(); const res = (id, name, density, a) => ({ id, name, nameEn: name, synonyms: '', unit: 'kg', density, areal: null, waste: 1.05, category: 'Prov', group: '1', a1a3: { typical: a, conservative: a }, a4: 0.01, a5: 0.01, transport: [] });
        await D.ensure(['analysera'], () => D.require('api/klimatdatabas').store({ version: '09.09.000', published: '2026-01-01', fetchedAt: '2026-12-01T00:00:00Z', resources: [res('1', 'Betong, prov', 2400, 0.1), res('2', 'Mineralull, prov', 20, 1.2)], energy: [] }));
        const ds = await s.model(D.require('tests/fixtures/ifc').ifcText({ walls: 200, groups: true }), 'Kvarnen med många väggar'); await s.draw(ds); press('[data-model-logbook-toggle]'); const sec = '[data-logbook-section="values"]'; press(await until(() => q('[data-log-values-count]') || all(sec + ' dm-button')[0], 'Beräkna', 60000)); await until(() => q('[data-log-values-row]'), 'the values', 90000); if (!q('[data-log-values-row="climate.total"]')) state.errors.push('no climate among the values'); await shot('vardena', { show: sec });
      } },
      { name: 'rest5-ny-yta', async run() {
        const text = await D.require('tests/fixtures/junction-fixture').text(1); await s.draw(await s.model(text, 'Korsningen som den är')); await shot('fore'); const ds = await s.model(text.replace(/ENDSEC;(\s*END-ISO)/, '/* another file */\nENDSEC;$1'), 'Korsningen'); await D.ensure(['bearbeta', 'ai'], () => null); const step = D.require('data/ifc-step'); const bytes = async () => new TextEncoder().encode(text); const { alignments } = await step.details('alignments', 'ny-yta:' + text.length, bytes); const things = await step.details('followers', 'ny-yta:' + text.length, bytes, alignments[0].id); const { layers } = await step.details('crossing', 'ny-yta:' + text.length, bytes, things.junctions[0].id);
        const wt = D.require('ai/write-tools'); const cs = wt.create(ds.id); const deep = [0.05, 0.15, 0.4]; for (const x of layers) { const down = x.cls === 'IfcCourse' ? deep.shift() : 0; const out = wt.call(cs, 'edit_surface_layer', { id: x.guid, surface: { points: x.points.map((p) => [p[0], p[1], p[2] + 1.5]), triangles: x.triangles }, thickness: null, underside: down ? x.points.map((p) => [p[0], p[1], p[2] + 1.5 - down]) : null, length: null }); if (!out.ok) throw new Error(String(out.error)); }
        const drafts = D.require('data/model-drafts'); drafts.keeper(ds.id).keep(cs, 'change'); await drafts.open(ds.id); await s.draw(ds); await until(() => q('.dm-model-host canvas[data-model-draft]'), 'the sketch', 30000); await wait(3000); await shot('skissen');
      } },
      // Clashes made with other fields than those chosen, and files that no run looked at (P-2211).
      { name: 'rest3-krockar-andra-val', take: ['clash-federation', 'the tool in Kontrollera checks the linked models'], at: [['andra-falt', "const last = $('[data-clash-compared]');", "$('[data-clash-within]').checked = true; $('[data-clash-within]').dispatchEvent(new Event('change'));", '[data-clash-other]'], ['inte-jamforda', '// Marked in Bearbeta by federated id', '', '[data-clash-compared]'], ['laget-i-listan', '// Marked in Bearbeta by federated id', '', '[data-clash-table]']] },
      { name: 'rest3-sla-ihop', take: ['federation', 'merging by the map: the dialog says where'], at: [['valen', 'first.click(2);'], ['enhet-saknas', 'const area = t('], ['foljer-inte-med', "assert.ok(/V1/.test(loss.textContent)"], ['karta-saknas', 'second.click(1);']] },
      // A house whose walls lie under the ground while its roof stands over it, by the Norwegian rules and by a plan (P-2187).
      { name: 'rest3-under-marken', async run() {
        const meter = await D.ensure(['kontrollera'], () => D.require('data/plan-meter')); const real = meter.groundsOf; const country = D.require('data/country'); const tops = (base) => Math.max(...base.parts.filter((p) => !p.roof && /Wall|Slab|Floor/i.test(String(p.kind))).map((p) => { let z = -Infinity; for (let i = 2; i < p.tris.length; i += 3) z = Math.max(z, p.tris[i]); return z; }));
        meter.groundsOf = (base) => { const z = tops(base) + 0.05 + (Number(base.place.z0) || 0); return { groundAt: () => z, finished: true }; };
        try {
          const [E, N] = D.require('data/geo').wgs84ToSweref(15.2035, 59.274); await s.plan(); const ds = await s.drawn({ style: true, map: [Math.round(E), Math.round(N)] }); await s.mode('kontrollera', ds, 'plan-check'); press(await until(() => q('[data-plancheck-run]'), 'Kontrollera')); await until(() => q('[data-plancheck-result]'), 'the result', 60000);
          if (!q('[data-plancheck-finding="sunk"]')) state.errors.push('no finding of a sunken house'); if (/går igenom prövningarna/.test(q('[data-plancheck-result]').textContent)) state.errors.push('a sunken house is said to pass'); await shot('mot-planen', { show: '[data-plancheck-result]' }); await country.set('NO'); await s.mode('hantera'); await s.mode('kontrollera', ds, 'norway-check'); press(await until(() => q('[data-norway-run]'), 'Mål')); await until(() => q('[data-norway-measures]'), 'the measures', 60000); if (!q('[data-norway-sunk]')) state.errors.push('no note of a sunken house'); await shot('norska-kortet', { show: '[data-norway-measures]' });
        } finally { meter.groundsOf = real; }
      } },
      // A national interest from a viewing service round the building; the map is made up (P-714).
      { name: 'riksintresse-bild', widths: [390], async run() {
        const interests = D.require('api/national-interests'); const at = 'dataspatium-asset://tests/scenes/wms'; const c = document.createElement('canvas'); c.width = c.height = 1000; const g = /** @type {any} */ (c.getContext('2d')); g.fillStyle = '#fff'; g.fillRect(0, 0, 1000, 1000);
        g.beginPath(); g.moveTo(0, 180); g.lineTo(420, 90); g.lineTo(760, 380); g.lineTo(690, 820); g.lineTo(240, 1000); g.lineTo(0, 1000); g.closePath(); g.save(); g.clip(); g.strokeStyle = '#e60000'; g.lineWidth = 3; for (let i = -1000; i < 1000; i += 18) { g.beginPath(); g.moveTo(i, 1000); g.lineTo(i + 1000, 0); g.stroke(); } g.restore(); g.strokeStyle = '#e60000'; g.lineWidth = 5; g.stroke();
        const png = Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), (x) => x.charCodeAt(0));
        const caps = '<WMS_Capabilities xmlns="http://www.opengis.net/wms"><Capability><Layer><Title>Riksintressen</Title><Layer><Name>78</Name><Title>Riksantikvarieämbetet - Kulturmiljövård 6 §</Title></Layer></Layer></Capability></WMS_Capabilities>';
        D.net.virtual('tests/scenes/wms', (u) => Promise.resolve(/GetMap/.test(u) ? { kind: 'binary', data: png.buffer.slice(0) } : { kind: 'text', data: caps })); interests.setView(at);
        try {
          const [E, N] = D.require('data/geo').wgs84ToSweref(15.2035, 59.274); await s.plan(); const ds = await s.drawn({ style: true, map: [Math.round(E), Math.round(N)] }); await s.mode('kontrollera', ds, 'plan-check'); press(await until(() => q('[data-plancheck-run]'), 'Kontrollera'));
          await until(() => q('[data-site-fetch="view"]'), 'the button', 60000); await shot('innan', { show: '[data-site-fetch="view"]' }); const b = q('[data-site-fetch="view"]'); press(b.querySelector('button') || b); await until(() => q('[data-site-view] svg'), 'the picture'); await shot('bilden', { show: '[data-site-view]' });
        } finally { interests.setView(null); D.net.unvirtual('tests/scenes/wms'); }
      } },
      // A wall cut by a roof with its handle for the height, boreholes with their shear strength (P-2233), and the climate's rows of materials (P-2241, P-2246).
      { name: 'rest4-takskuren-vagg', async run() {
        const ds = await s.model(D.require('tests/fixtures/plan-house').house, 'Huset med tak'); await s.draw(ds, [88]); const part = await until(() => q('[data-model-inspector-section="shape"] summary'), 'Form', 20000); if (!part.parentElement.open) part.click();
        const toggle = await until(() => q('[data-shape-handles-toggle]'), 'Redigera form', 20000); if (toggle.getAttribute('pressed') !== 'true') press(toggle); await until(() => q('[data-shape-handle="top"]') && !q('[data-shape-handle="top"]').hidden, 'the handle of the height', 20000); await wait(500); await shot('hojdhandtaget'); await shot('matten', { show: '[data-model-inspector-section="shape"]' });
      } },
      { name: 'rest4-borrhal', async run() {
        const names = ['Hål', 'X', 'Y', 'Marknivå', 'Från', 'Till', 'Jordart', 'Grundvatten', 'Friktionsvinkel', 'Skjuvhållfasthet (kPa)']; const holes = /** @type {any[]} */ ([['BH1', 2, 1, 12, [0.5, 3, 5, 6]], ['BH2', 9, 1, 11, [0.4, 2, 5.5, 7]], ['BH3', 2, 7, 13, [1, 4, 6, 8]]]); const soils = ['Fyllning', 'Lera', 'Sand', 'Grus'];
        const rows = holes.flatMap(([name, x, y, z, ends]) => soils.map((soil, i) => [name, x, y, i ? null : z, i ? ends[i - 1] : 0, ends[i], soil, i ? null : 1.5, soil === 'Sand' ? 32 : null, soil === 'Lera' ? 25.5 : null]));
        const model = await s.model(D.require('tests/fixtures/drawing-house').ifcText({}).replace("(('IFC4'))", "(('IFC4X3_ADD2'))"), 'Kvarnen med borrhål'); const table = await D.require('data/datasets').create({ name: 'Borrhål Kvarnen', columns: names.map((name) => ({ name, type: ['Hål', 'Jordart'].includes(name) ? 'text' : 'number' })), rows }); D.shell.store.set({ datasets: await D.require('data/datasets').list('all') });
        await s.draw(model); await s.menu('build', 'boreholes'); await set('[data-borehole-table]', table.id); await until(() => q('[data-borehole-found]') && q('[data-borehole-column="cohesion"]').value, 'the columns found'); await shot('dialogen'); await shot('skjuvhallfasthet', { show: '[data-borehole-column="cohesion"]' }); await shot('svaret', { show: '[data-borehole-answer]' });
      } },
      { name: 'rest4-resten-ar', take: ['climate-br18', 'the rest of a layer has its own'], at: [['utan-lambda', "await pick(field, '0,04')", 'await pick(field, ""); await new Promise((r) => { setTimeout(r, 800); });', '[data-climate-lambda]'], ['med-lambda', 'const own = at(', '', '[data-climate-lambda]'], ['restens-transport', "const dialog = await f.waitFor(() => document.querySelector('dialog[open]')", 'own.click(); await new Promise((r) => { setTimeout(r, 500); });']] },
      { name: 'rest4-betongklass', take: ['climate-br18', 'the strength class of the elements'], at: [['raderna', "const select = `${row('m:betong')}", '', '[data-climate-grade]']] },
      // The road drawn anew after its line: the offer once the line is changed, the list, the edges in 3D and in the plan, and the steps (P-2243).
      { name: 'rest4-rita-om-efter-linjen', async run() {
        const go = '[data-model-tools-build="lineredraw.go"]'; const ds = await s.model(D.require('tests/fixtures/changed-road-fixture').text, 'Vägen som har breddats'); await s.draw(ds); await s.menu('build', 'lineredraw'); await until(() => q(go), 'the list'); await wait(500); await shot('listan', { show: '.dm-right [data-model-tools-build="lineredraw.of"], .dm-right ' + go }); await shot('kanterna-3d'); await storey(); const on = await road(ds, 35, 80); await hover(on(35, 8)); await shot('kanterna-2d'); q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:3d' } })); await wait(500);
        await s.menu('build', 'alignment'); press(await until(() => q('[data-model-tools-build="alignment.edit"]'), 'Ändra linjen')); await until(() => q('dialog[open] [data-line-form]'), 'the line\'s dialog'); await wait(300); if (q('[data-line-cell="profile.height.1"]')) await set('[data-line-cell="profile.height.1"]', '12'); else state.errors.push('no height to change');
        press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => !q('dialog[open]'), 'the line saved'); await until(() => q('[data-model-tools-build="lineredraw.hint"]'), 'the offer'); await wait(500); await shot('erbjudandet', { show: '[data-model-tools-build="lineredraw.hint"]' });
        press(go); await wait(800); await shot('stegen', { show: '.dm-right [data-ai-changes]' });
      } },
      // Rita om efter linjen (P-2279): the markings an earlier version left behind, more than one change holds, and a track with a turnout.
      { name: 'rest4-kvarlamnade-markeringar', async run() {
        const pick = '[data-model-tools-build="lineredraw.look"]'; const said = '[data-model-tools-build="lineredraw.look.said"]'; const { text } = D.require('tests/fixtures/changed-road-fixture'); const ds = await s.model(text, 'Vägen som har flyttats');
        const moved = [['100.,50.', '100.,54.'], ['151.96152422706632,80.', '151.96152422706632,84.'], ['196.62802534812008,119.46085335459783', '196.62802534812008,123.46085335459783']].reduce((x, [a, b]) => x.replace(`IFCCARTESIANPOINT((${a}));`, `IFCCARTESIANPOINT((${b}));`), text);
        await D.ensure(['recipes', 'import'], () => null); await D.require('data/ifc-edit').adopt(ds.id, new TextEncoder().encode(moved), { app: 'freecad', description: 'Linjen flyttad' });
        await s.draw(ds); await s.menu('build', 'lineredraw'); await until(() => q(pick), 'Sök kvarlämnade markeringar'); await wait(500); await shot('fore', { show: '.dm-right ' + pick }); press(pick); await until(() => q(said) && !q(said + ' dm-progress') && !q(pick), 'the answer', 60000); await wait(500); await shot('funna', { show: said }); await shot('listan', { show: '[data-model-tools-build="lineredraw.follows"]' });
      } },
      { name: 'rest4-i-omgangar', async run() {
        const go = '[data-model-tools-build="lineredraw.go"]'; const { LIMITS } = await D.ensure(['ai'], () => D.require('ai/model-ops')); LIMITS.max_steps = 6;
        await s.draw(await s.model(D.require('tests/fixtures/changed-road-fixture').text, 'Vägen som har breddats')); await s.menu('build', 'lineredraw'); await until(() => q('[data-model-tools-build="lineredraw.rounds"]'), 'that it goes in rounds'); await wait(500); await shot('forsta', { show: '[data-model-tools-build="lineredraw.rounds"]' });
        press(go); await wait(800); await shot('fullt', { show: '[data-model-tools-build="lineredraw.follows"]' });
      } },
      { name: 'rest4-vaxeln-foljer', async run() {
        await s.draw(await s.model(await D.require('tests/fixtures/turnout-fixture').text(), 'Spåret med växel')); await s.menu('build', 'alignment'); press(await until(() => q('[data-model-tools-build="alignment.edit"]'), 'Ändra linjen')); await until(() => q('dialog[open] [data-line-form]'), 'the line\'s dialog'); await wait(500); await shot('linjen');
        await set('[data-line-cell="profile.height.0"]', '8').catch((err) => state.errors.push(say(err) + ' among ' + all('dialog[open] [data-line-cell], dialog[open] [data-line-field]').slice(0, 24).map((/** @type {any} */ x) => x.getAttribute('data-line-cell') || x.getAttribute('data-line-field')).join(' ')));
        press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => !q('dialog[open]'), 'the line saved'); await s.menu('build', 'lineredraw'); await wait(1500); await shot('listan', { show: '.dm-right [data-model-tools-build^="lineredraw."]' });
      } },
      // The mass diagram under the masses, kept as a chart from the model's own view (P-2171).
      { name: 'rest4-massdiagram', async run() {
        await s.draw(await s.model(D.require('tests/fixtures/road-fixture').text(0), 'Infarten till Kvarnen')); await storey(); await s.menu('build', 'sweep'); await set('[data-model-tools-build="sweep.kind"]', 'road'); press(await until(() => q('[data-model-tools-build="sweep.masses"]'), 'Räkna schakt och fyll')); await until(() => q('[data-model-tools-build="sweep.haul.save"]'), 'the diagram', 60000); await shot('diagrammet', { show: '[data-model-tools-build="sweep.haul"]' });
        press('[data-model-tools-build="sweep.haul.save"]'); await until(() => all('.dm-toast button').length, 'that it is kept'); const there = all('.dm-toast button').find((/** @type {any} */ b) => b.textContent.trim() === D.require('ui/i18n').t('map.open.visualisera')); await shot('sparat'); there.click(); await until(() => D.shell.store.get().mode === 'visualisera', 'Visualisera'); await wait(3000); await shot('i-visualisera');
      } },
      // The top bar at work (P-1410): what runs, what waits, the languages, the assistant with a provider, and every step of the course.
      { name: 'toppraden-arbete', async run() {
        await s.app(); const shell = D.shell; const notes = { ...shell.notices }; shell.setEngine('r', 'busy'); shell.setEngine('python', 'starting'); shell.showLoading([{ name: 'webr/R.wasm', size: 16 * 1024 * 1024 }]); await shot('arbetar'); shell.activityBtn.click(); await wait(300); await shot('aktiviteten'); shell.activityBtn.click(); shell.showLoading([]);
        const say = D.require('ui/i18n').t; for (const [k, el, n, words] of [['comments', shell.commentsEl, 3, say('shell.comments.new', { n: 3 })], ['watches', shell.watchEl, 12, say('shell.watch.new', { n: 12 })], ['remote', shell.remoteEl, 1, '']]) { shell.setNotice(k, n); el.hidden = false; if (words) el.lastChild.textContent = words; } await wait(200); shell.noticeBtn.click(); await wait(300); await shot('aviseringarna'); shell.noticeBtn.click(); for (const el of [shell.commentsEl, shell.watchEl, shell.remoteEl]) el.hidden = true; for (const [k, n] of Object.entries(notes)) shell.setNotice(k, n);
        void shell.chooseLanguage(); await until(() => q('dialog[open]'), 'the languages'); await shot('spraken'); q('dialog[open]').close();
      } },
      { name: 'toppraden-assistenten', take: ['assistant', 'the floating panel sends a task'], first: ['assistant: reads, runs an approved command'], at: [['godkann', "assert.ok(/rename_column/.test(approval.textContent)"], ['fragan', "assert.equal(q.querySelector('b'), null"], ['svaret', "const before = (await flows.list()).length;"]] },
      { name: 'toppraden-kursen', async run() {
        await s.app(); const { course } = D.shell; const mod = D.require('ui/course');
        for (const [i, x] of mod.STEPS.entries()) {
          course.open(i); await wait(600); await shot(`${String(i + 1).padStart(2, '0')}-${x.id}`); if (x.action !== 'doit' || x.id === 'r') { if (x.mode) await s.mode(x.mode); continue; }
          await course.perform(x.id).catch((/** @type {any} */ err) => state.errors.push(x.id + ': ' + say(err))); await wait(1500); await shot(`${String(i + 1).padStart(2, '0')}-${x.id}-gjort`);
        }
        course.close();
      } },
      // Dela: the next version first, the steps not approved, and the server's window left open (P-2477).
      { name: 'dela-ny-version', take: ['opencde3', 'Dela sends a dataset through the Documents API'], first: ['opencde III: the app registers itself'], at: [['tabell', "const message = /** @type {any} */", '', '[data-cde-send-version]'],
        ['steg-kvar', "const message = /** @type {any} */", "const drafts = await D.ensure(['model'], () => D.require('data/model-drafts')); drafts.count = async () => 2; const house = await D.require('io/import').run(new File([D.require('tests/house-fixture').house().text], 'kvarnen.ifc'), { format: 'model' }, null, 'Kvarnen A-modell'); created.push(house.id); await datasets.updateMeta(house.id, { source: { kind: 'file', fileName: 'kvarnen.ifc', cde: { connectorId: connector.id, host: 'test', projectId: PROJECT, projectName: 'Bygglovet', kind: 'document', documentId: 'doc-old', versionIndex: 3, reference: BASE + '/x' } } }); await waitFor(() => shell.store.get().datasets.some((d) => d.id === house.id), 5000, 'the model'); shell.store.set({ selectedId: house.id }); await waitFor(() => root.querySelector('[data-unapproved-note]:not([hidden])'), 20000, 'the note');", '[data-unapproved-note]']] },
      { name: 'inhamta-serverns-fonster', take: ['opencde', 'the view answers while the server'], first: ['opencde: PKCE helpers', 'opencde: sign in with a popup'], at: [['oppet', "const second = ui.fetchDocuments();", "Object.assign(ui.el.style, { position: 'fixed', inset: '0', padding: '16px', overflow: 'auto', background: 'var(--dm-bg)', zIndex: '9000' });", '[data-opencde-picking]']] },
      // A design vehicle along a road, those whose source lacks a measure, and the same choice in Korsning (P-2255).
      { name: 'rest4-typfordon', async run() {
        const ds = await s.model(D.require('tests/fixtures/road-fixture').text(1), 'Infarten'); await s.draw(ds); await storey(); const on = await road(ds, 40, 90); await s.menu('build', 'swept'); await clicks([on(10, 0), on(40, 0), on(70, 0), on(70, 0)]); const pick = 'dialog[open] [data-swept-field="standard"]'; await until(() => q(pick), 'Körspår');
        for (const [code, name] of [['Lbn', 'lbn'], ['Ldrift', 'ldrift'], ['Lspec', 'lspec-saknar-matt']]) { await set(pick, code); await wait(1500); await shot(name); await shot(name + '-besked', { show: 'dialog[open] [data-swept-vehicle], dialog[open] [data-vehicle-missing]' }); }
      } },
      { name: 'rest4-korsning-typfordon', async run() {
        const base = await D.require('tests/fixtures/junction-fixture').text(0); await s.draw(await s.model(base, 'Storgatan och Lillgatan')); q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } })); const shown = () => { const x = q('[data-model-plan] .dm-model-plan-map'); return x && x._dmStorey; }; await until(shown, 'a plan');
        const item = await until(() => { const m = q('[data-model-tools-storey]'); return m && m.items().find((/** @type {any} */ x) => x.icon === 'route' && x.label === 'Väg'); }, 'the road among the plans'); item.onSelect(); await until(() => shown() && shown().name === item.id, 'the road\'s plan'); await wait(800);
        const view = shown().map; view.getView().setCenter([60, 12]); view.getView().setResolution(0.12); view.renderSync(); await wait(500); await s.menu('build', 'junction'); await until(() => q('[data-model-tools-build="junction.go"]'), 'Korsning'); await clicks([[60, 30]]); const pick = 'dialog[open] [data-junction-field="vehicle"]'; await until(() => q(pick), 'the dialog'); await wait(1000);
        await set(pick, 'Lbn'); await wait(2000); await shot('lbn', { show: 'dialog[open] [data-junction-sketch]' }); await shot('lbn-valet', { show: pick }); await set(pick, 'Lspec'); await wait(1500); await shot('lspec', { show: 'dialog[open] [data-junction-facts]' });
      } },
      // A junction drawn anew in place when the road through it is moved (P-2277): the list, the steps and what they make.
      { name: 'rest5-korsningen-flyttas', async run() {
        const go = '[data-model-tools-build="lineredraw.go"]'; const ds = await s.model(await D.require('tests/fixtures/junction-fixture').text(1), 'Storgatan flyttas'); await s.draw(ds); await shot('innan');
        await s.menu('build', 'alignment'); const pick = '[data-model-tools-build="alignment.change"]'; if (q(pick)) await set(pick, '2TUGhetub8_hu6Pa6$dND4'); press(await until(() => q('[data-model-tools-build="alignment.edit"]'), 'Ändra linjen')); await until(() => q('dialog[open] [data-line-field="y"]'), 'the line\'s dialog'); await wait(300); await set('dialog[open] [data-line-field="y"]', '1'); await set('dialog[open] [data-line-field="direction"]', '2');
        press('dialog[open] .dm-dialog-actions dm-button[variant="primary"]'); await until(() => !q('dialog[open]'), 'the line saved'); await until(() => q(go), 'the offer', 20000); await wait(500); await shot('listan', { show: go }); press(go); await wait(1000); await shot('stegen', { show: '.dm-right [data-ai-changes]' });
      } },
      // The drawings along a line (P-2187): cross sections, the long profile and a series of sheets, their dialogs and their paper.
      { name: 'rest3-vagritningar', async run() {
        const ds = await s.model(D.require('tests/fixtures/road-furniture-fixture').text(), 'Infarten med utrustning'); const store = D.require('data/model-drawings'); const reading = await D.ensure(['bearbeta', 'road', 'visualisera'], () => D.require('data/road-reading')); const [item] = await reading.linesOf(await reading.sourceOf(ds.id)); const cross = D.require('data/cross-sections');
        await store.write(ds.id, { drawings: [cross.at(item, 20), { kind: 'schedule', profile: { line: item.guid, name: item.name } }] }); await sheets(ds);
        await shot('tvarsektion'); press('[data-drawing-across]'); await until(() => q('dialog[open] [data-across-picture]') && q('[data-across-picture]').getAttribute('src'), 'the picture', 30000); await wait(600); await shot('tvarsektioner', { show: '[data-across]' }); q('dialog[open]').close();
        press('[data-drawing-run]'); await until(() => q('dialog[open] [data-sheet-run]'), 'the series', 30000); await wait(600); await shot('bladserie', { show: '[data-sheet-run]' }); const f = q('[data-run-field="scale"]'); f.value = '200'; f.dispatchEvent(new Event('change', { bubbles: true })); await wait(300); press('dialog[open] dm-button[variant="primary"]'); const list = await until(async () => { const l = (await store.read(ds.id)).drawings; return l.length > 3 && l; }, 'the sheets', 30000);
        await wait(1500); await drawnSheet(); await shot('vridet-planblad'); await onPaper(ds, [['tvarsektionen', 0], ['planblad', 1], ['planblad-i-kurvan', 2], ['profilbladet', list.length - 1]].map(([label, i]) => [label, i]));
      } },
      { name: 'rest3-visa-i-profil', take: ['long-profile', 'the pipes are shown along the line'], at: [['i-linjen', "const select = find('[data-profile-of]');", '', '[data-profile-view]'], ['ledningen', "pick.value = 'l0'", '', '[data-profile-view]']] },
      { name: 'rest3-landxml', async run() {
        const text = D.require('tests/fixtures/varying-road-fixture').text.replace(/ENDSEC;\s*END-ISO/, "#990001=IFCPROJECTEDCRS('EPSG:3006','SWEREF 99 TM','SWEREF99','RH 2000',$,$,$);\n$&"); const ds = await s.model(text, 'Väg med skevning'); await s.mode('exportera', ds); const sel = await until(() => all('.dm-center dm-select').find((x) => x.options.some((o) => o.value === 'model-landxml')), 'the formats'); sel.value = 'model-landxml'; sel.dispatchEvent(new Event('change', { bubbles: true }));
        for (const key of ['edges', 'sections']) { const b = await until(() => q(`[data-landxml-out="${key}"]`), key, 60000); if (!b.checked) { b.checked = true; b.dispatchEvent(new Event('change')); } await until(() => q(`[data-landxml-${key}]`), 'the ' + key, 60000); } await wait(300); await shot('bada-reglagen', { show: '[data-landxml-list]' });
      } },
      // The usability trial's four (F692 a): the help and the text size in the top bar, the question about the internet, a chart's light picture, and the empty map.
      { name: 'hjalp-karta-toppraden', async run() {
        await s.app(); const theme = D.require('ui/theme'); await s.mode('inhamta'); await shot('vanlig');
        const big = async (v) => { theme.setTextSize(v); D.shell.fitTopbar(); await wait(400); };
        try { await big('largest'); await shot('storst'); D.shell.openSetting('look'); await until(() => q('[data-settings-text]'), 'the row'); await wait(400); await shot('valet'); await D.shell.closeSettings(); } finally { theme.setTextSize('normal'); }
        D.shell.showHelp(); const f = await until(() => q('.dm-help-panel dm-input'), 'the search'); f.value = 'diagram'; f.dispatchEvent(new Event('input', { bubbles: true })); await wait(900); await shot('hjalpen-soker');
      } },
      // The modes' names under their icons on a tablet, a tablet on its side and a phone (P-2401), the last mode chosen, and at the largest text.
      { name: 'lagesnamn', widths: [1024, 390], async run() {
        await s.app(); const theme = D.require('ui/theme'); await s.mode('hantera'); await shot('hantera'); await s.mode('kontrollera'); await shot('kontrollera'); await s.mode('dela'); D.shell.fitTopbar(); await shot('dela');
        try { theme.setTextSize('largest'); D.shell.fitTopbar(); await wait(400); await shot('storst'); } finally { theme.setTextSize('normal'); }
      } },
      // Where a search looks (B-439): the functions, a hit in every dataset, those ticked, and the same choice in Söka.
      { name: 'sokruta', widths: [1400, 390], async run() {
        await s.app(); const table = await s.table(); await s.house(); const idb = D.require('platform/storage/idb'); for (const k of ['palette:where', 'search:datasets', 'palette:recent']) await idb.deleteSetting(k);
        await s.mode('hantera', table); await D.shell.palette.open(); const write = async (/** @type {string} */ v) => { const f = await until(() => q('.dm-palette-input'), 'the field'); f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); await wait(1500); };
        await wait(2500); await shot('oppnad'); await write('pdf'); await shot('pdf'); await write('gurka'); await shot('inget-i-funktionerna');
        press('dialog.dm-palette [data-scope="all"]'); await write('a'); await write('an'); await shot('alla'); press('dialog.dm-palette [data-scope="some"]'); await write('an'); await shot('kryssade');
        D.shell.palette.close(); await s.mode('soka', table); await wait(600); press('.dm-center [data-scope="some"]'); await wait(400); await shot('laget-soka');
      } },
      // The largest text (P-2403): the active mode's name under its icon in every mode, and what the modes hold.
      { name: 'syn-textstorlek', async run() {
        const ds = await s.drawn(); const theme = D.require('ui/theme');
        const big = async (v) => { theme.setTextSize(v); D.shell.fitTopbar(); await wait(400); };
        try { await big('largest'); for (const m of ['hantera', 'soka', 'rita', 'bearbeta', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela']) { await s.mode(m, ds); await wait(1200); await shot(m); } await big('large'); await s.mode('kontrollera', ds); await shot('storre-kontrollera'); } finally { theme.setTextSize('normal'); }
      } },
      // The question when code that an AI has started wants to reach the internet (P-3206).
      { name: 'ai-kod-internet', widths: [1400, 390], async run() {
        await s.app(); const done = D.require('ui/consent-dialog').ask({ log() {} }, 'python', { host: 'data.example.org', label: 'https://data.example.org/tabell.csv', perHost: true, ai: true });
        const body = await until(() => q('dialog[open] [data-consent-question]'), 'the question'); await shot('fragan'); body.closest('dialog').dispatchEvent(new Event('cancel', { cancelable: true })); await done;
      } },
      { name: 'hjalp-karta-internet', async run() {
        await s.app(); const ask = D.require('ui/consent-dialog').ask;
        for (const [label, purpose, info] of [['komponent', 'components', { host: 'cdn.jsdelivr.net', label: 'Python (Pyodide)', size: 20e6 }], ['ort', 'api', { host: 'geodata.scb.se', sends: 'place' }]]) {
          const done = ask({ log() {} }, purpose, info); const body = await until(() => q('dialog[open] [data-consent-question]'), 'the question'); await shot(label);
          body.querySelector('[data-consent-details] summary').click(); await wait(200); await shot(label + '-detaljer'); body.closest('dialog').dispatchEvent(new Event('cancel', { cancelable: true })); await done; await wait(300);
        }
      } },
      { name: 'hjalp-karta-export', take: ['chart-paper', 'the export dialog offers light first'], at: [['morkt-tema', "look(dlg);"]] },
      { name: 'hjalp-karta-diagram', async run() {
        const ds = await s.table(); await D.ensure(['visualisera']); const charts = D.require('viz/charts'); const chart = charts.create('vega', ds, 'Rum per våning'); chart.vega.state = D.require('viz/vega-builder').defaultState('bar', await D.require('data/datasets').columns(ds.id)); const saved = await charts.save(chart); D.shell.store.set({ selectedId: ds.id, openChartId: saved.id }); await s.mode('visualisera'); await until(() => q('[data-chart-tool="export"]'), 'the row'); await wait(800); await shot('verktygsraden');
      } },
      { name: 'hjalp-karta-tom-karta', async run() {
        await s.app(); location.hash = '#/inhamta/newsite'; await until(() => q('[data-map-start-show]'), 'Visa karta', 20000); await wait(600); await shot('knappen-och-sokningen', { show: '[data-site-from-map]' });
      } },
      // The steps in Ändringar run on the model's own server, and a version checked again there (P-2108).
      { name: 'p2108-kor-pa-servern', widths: [390], take: ['server-run', 'the steps are offered, asked about'], at: [['erbjudande', 'let going = p.r.start(false); let dlg = await', "Object.assign(p.q('[data-server-run-part]').parentElement.style, { position: 'fixed', inset: '0 auto 0 0', width: '360px', maxWidth: '100%', padding: '16px', overflow: 'auto', background: 'var(--dm-bg)', zIndex: '9000' });"], ['fragan', "assert.ok(['Kvarnen', net.connector.name]", ""], ['granskningen', 'a no there sends nothing', ""], ['i-kon', "srv.hold = ''; await going;", ""], ['provresultat', '// Other steps than those tried', ""], ['andrat-sedan', "going = p.r.start(true); dlg = await dialogOpen('the words')", "p.set({ sum: 'b' }); p.render();"]] },
      { name: 'p2108-nej', widths: [390], take: ['server-run', 'a server that says no'], at: [['servern-sager-nej', 'srv.offered = false; await net.opencde', "Object.assign(p.q('[data-server-run-part]').parentElement.style, { position: 'fixed', inset: '0 auto 0 0', width: '360px', maxWidth: '100%', padding: '16px', overflow: 'auto', background: 'var(--dm-bg)', zIndex: '9000' });"], ['for-stor-aven-dar', 'srv.may = fresh().may; p.set({ held', ""]] },
      { name: 'p2108-kontrollera', widths: [390], take: ['server-run', 'a version is checked again'], at: [['kortet', "press('[data-server-run-check-start]'); await waitFor", "Object.assign(card.style, { position: 'fixed', inset: '0 auto auto 0', width: '420px', maxWidth: '100%', overflow: 'auto', background: 'var(--dm-bg)', zIndex: '90' });"], ['kortets-svar', 'const cde = { connectorId: net.connector.id', ""], ['dialogen-klar', "assert.ok(dlg.textContent.includes('Fel <b>ett</b>')", ""]] },
      // The materials of a model by the Danish values, read from made books (P-2215).
      { name: 'rest3-danska-varden', take: ['climate-br18', 'chosen in the climate tool under Danish rules'], at: [['inlasta', "// The model's insulation, first a row", '', '[data-climate-db]'], ['materialen', "await pick('[data-climate-view]', 'life')", '', '[data-climate-material-row]'], ['livscykeln', 'const shown = at(', '', '[data-climate-result="life"]']] },
      // The building's logbook with something in every part (P-2137, P-2145, P-2156), out of a file that has it all.
      { name: 'syn-logg-avfall', async run() {
        const sec = '[data-logbook-section="waste"]'; const ds = await s.model(await D.require('tests/fixtures/logbook-record-fixture').text(), 'Kvarnen'); await s.draw(ds); press('[data-model-logbook-toggle]'); await until(() => q(sec + ' [data-log-waste-row]') && !q('[data-logbook] dm-progress'), 'the waste', 60000); await wait(1500); await shot('planen', { show: sec }); await shot('summorna', { show: '[data-log-waste-sums]' });
        press('[data-log-waste-done]'); await wait(300); await set('[data-op-form="log-waste-done"] [data-op-field="kg"]', '-3'); press(Array.from(q('[data-op-form="log-waste-done"]').querySelectorAll('dm-button')).pop()); await wait(300); await shot('lass', { show: '[data-op-form="log-waste-done"]' }); await set('[data-op-form="log-waste-done"] [data-op-field="kg"]', '640'); { const many = q('[data-op-form="log-waste-done"] [data-op-field="treatment"]').options.map((/** @type {any} */ o) => o.value).find((/** @type {string} */ x) => ((D.require('data/waste-codes').treatment(x) || {}).outcomes || []).length > 1); if (!many) state.errors.push('no treatment with a choice'); await set('[data-op-form="log-waste-done"] [data-op-field="treatment"]', many); } await shot('lass-behandlat', { show: '[data-op-form="log-waste-done"]' }); press('[data-log-waste-done]'); await wait(300);
        press('[data-log-waste-goal]'); await wait(300); await shot('malet', { show: '[data-op-form="log-waste-goal"]' });
        const bare = await s.model(logHouse(false), 'Kvarnen utan plan'); await s.draw(bare); if (!q('[data-logbook-section]')) press('[data-model-logbook-toggle]'); await until(() => q(sec + ' [data-log-waste-none]') && !q('[data-logbook] dm-progress'), 'no plan yet', 60000); await wait(800); await shot('utan-plan', { show: sec }); press('[data-log-waste-plan]'); await until(() => q('[data-log-waste-waiting], [data-log-waste-error]'), 'the plan among the changes', 60000); await wait(600); await shot('planeras', { show: sec });
      } },
      { name: 'syn-logg-redo', async run() {
        const ds = await s.model(await D.require('tests/fixtures/logbook-record-fixture').text(), 'Kvarnen'); await s.mode('kontrollera', ds, 'logcheck'); await wait(500); if (!q('[data-logcheck-counts]')) press(await until(() => q('[data-logcheck-run]'), 'Kontrollera')); await until(() => q('[data-logcheck-counts]'), 'the result', 60000); await wait(400); await shot('kortet', { show: '[data-card="logcheck"]' });
        const parts = all('[data-logcheck-part]'); for (const [i, el] of parts.entries()) { for (const x of all('[data-card="logcheck"] dm-collapsible')) x.open = true; await wait(200); el.setAttribute('data-scene-part', String(i)); await shot('del-' + (i + 1), { show: `[data-scene-part="${i}"]` }); } if (q('[data-logcheck-unread]')) await shot('inget-att-prova', { show: '[data-logcheck-unread]' });
      } },
      { name: 'syn-logg-skotsel', async run() {
        const sec = (id) => `[data-logbook-section="${id}"]`; const ds = await s.model(await D.require('tests/fixtures/logbook-record-fixture').text(), 'Kvarnen'); await s.draw(ds); press('[data-model-logbook-toggle]'); await until(() => q(sec('upkeep') + ' [data-log-upkeep-row]') && q('[data-log-papers-rows]') && !q('[data-logbook] dm-progress'), 'the logbook', 60000); await wait(1500);
        if (!q('[data-log-upkeep-state="overdue"]')) state.errors.push('nothing is late'); await shot('skotsel', { show: sec('upkeep') }); press('[data-log-upkeep-done]'); await wait(400); await shot('skotsel-utford', { show: '[data-op-form="log-upkeep-done"]' }); press('[data-log-upkeep-done]'); await wait(300); press('[data-log-upkeep-plan]'); await wait(400); await shot('skotsel-planera', { show: '[data-op-form="log-upkeep-plan"]' }); press('[data-log-upkeep-plan]'); await wait(300);
        await shot('handlingar', { show: sec('papers') }); await shot('handlingar-vantas', { show: '[data-log-papers-lacks]' }); press('[data-log-papers-add-kind]'); await wait(400); await shot('handling-laggs-till', { show: '[data-op-form="log-papers"]' }); press('[data-log-papers-add]'); await wait(300);
        await until(() => !q('.dm-tb-notices').hidden && !q('.dm-tb-logdue').hidden, 'the notice'); await shot('aviseringen', { before: async () => { if (q('.dm-tb-notices').getAttribute('aria-expanded') !== 'true') q('.dm-tb-notices').click(); await wait(300); } }); q('.dm-tb-logdue').click(); await wait(1200); await shot('efter-klicket');
      } },
      { name: 'syn-logg-delar', async run() {
        const sec = (id) => `[data-logbook-section="${id}"]`; const ds = await s.model(await D.require('tests/fixtures/logbook-record-fixture').text(), 'Kvarnen'); await s.draw(ds); press('[data-model-logbook-toggle]'); await until(() => q('[data-log-systems-pick]') && q('[data-log-reuse-row]') && !q('[data-logbook] dm-progress'), 'the logbook', 60000); await wait(1500);
        await shot('overst', { show: '[data-logbook]' }); await shot('system', { show: sec('systems') }); const pick = q('[data-log-systems-pick]'); const other = pick.options.find((/** @type {any} */ o) => o.value !== pick.value); if (other) { pick.value = other.value; pick.dispatchEvent(new Event('change', { bubbles: true })); await wait(400); await shot('system-annat', { show: sec('systems') }); } else state.errors.push('no other system to choose'); press('[data-log-systems-add]'); await wait(400); await shot('system-handelse', { show: '[data-op-form="log-systems"]' });
        await shot('aterbruk', { show: sec('reuse') }); press('[data-log-reuse-take]'); await wait(400); await shot('aterbruk-tas-ut', { show: sec('reuse') + ' [data-op-form]' });
        await until(() => all('[data-log-consumption-chart][data-drawn]').length >= 2, 'the charts'); await shot('forbrukning', { show: sec('consumption') }); await shot('forbrukning-manad', { show: '[data-log-consumption-chart="Heat"]' }); press('[data-log-consumption-add]'); await wait(400); await shot('forbrukning-fors-in', { show: '[data-op-form="log-consumption"]' });
      } },
      // The road's checks (P-2149): free height, sight with its band in 3D, the built road section by section, and a vehicle's swept path past what stands beside the road.
      // Objekt in Rita (P-2638): a door by itself with its parts, its lock, the door in plan with the rest faint, and a wall type with its layers.
      { name: 'objekt', take: ['object-view', 'a door by itself, into its lock'], at: [['dorren', "// Into the lock from the tree", 'await new Promise((r) => setTimeout(r, 1200));'], ['anvands-i', "// Into the lock from the tree", '', '[data-object-used]'], ['laset', "canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape'", 'await new Promise((r) => setTimeout(r, 1200));'], ['i-plan-tonad', "assert.ok(!map.hasAttribute('data-plan-alone'))", 'await new Promise((r) => setTimeout(r, 1200));'], ['i-plan-ensam', "press('[data-object-flat=\"false\"]')", 'await new Promise((r) => setTimeout(r, 1200));'], ['vaggtypen', "assert.ok(q('.dm-left [data-object-layer=\"0\"]')", 'await new Promise((r) => setTimeout(r, 1200));']] },
      // Types made of parts (P-2635): a table by itself with Gör till typ, the tool, the sign's type with its parts, Placera typ, and what it sets out.
      { name: 'gor-till-typ', take: ['type-parts', 'Gör till typ on a whole'], at: [['bordet', "      press(make);", 'await new Promise((r) => setTimeout(r, 1200));'], ['knappen', "      press(make);", '', '[data-object-used]'], ['steget', "// From a type in the tree", 'await new Promise((r) => setTimeout(r, 800));'], ['skyltens-typ', "      press(place);", 'await new Promise((r) => setTimeout(r, 1500));'],
        ['typens-knapp', "      press(place);", '', '[data-object-used]'], ['placera', "await waitFor(() => { const v = view(); return v && v.tool(); }", 'await new Promise((r) => setTimeout(r, 1200));'], ['falten', "await waitFor(() => { const v = view(); return v && v.tool(); }", '', '[data-model-tools-build="placetype.type"]'], ['placerat', "if (await python()) {", 'await new Promise((r) => setTimeout(r, 2500));']] },
      // Uppdatera typen (P-2636): what follows and what is kept, told before it is a step.
      { name: 'typ-ur-bibliotek', take: ['type-library', 'type library P-2640: an update'], first: ['the models with types are the libraries'], at: [['fragan', "go().click(); assert.equal(await answer, true)", 'await new Promise((r) => setTimeout(r, 500));']] },
      { name: 'typen-foljer', take: ['type-parts', 'Uppdatera typen tells what follows'], at: [['fragan', "go().querySelector('button').click(); assert.equal(await answer, true)", 'await new Promise((r) => setTimeout(r, 500));'], ['nekat', "assert.ok(go().querySelector('button').disabled)", 'await new Promise((r) => setTimeout(r, 500));']] },
      { name: 'nollpunkt', take: ['object-origin', 'the section for a turned sign'], at: [['skylten', "assert.equal(say('axes'), t('object.origin.proposed'", 'await new Promise((r) => setTimeout(r, 900));'], ['knappen', "assert.equal(say('axes'), t('object.origin.proposed'", '', '[data-object-origin]']] },
      { name: 'ny-typ', take: ['type-begun', 'Ny typ, Ändra klass'], at: [['fragan', '/*begun*/', 'await new Promise((r) => setTimeout(r, 400));'], ['formen', '/*given*/', 'await new Promise((r) => setTimeout(r, 400));'], ['hornet', '/*corner*/', 'await new Promise((r) => setTimeout(r, 400));'], ['avsnittet', '/*corner*/', '', '[data-object-origin]'], ['flytten', '/*moved*/', 'await new Promise((r) => setTimeout(r, 400));']] },
      // Rita form (P-2639): an outline on the floor's plane, the body it became with a second one on its front, and the refusal.
      { name: 'rita-form-urtag', take: ['type-solids', 'recesses are cut out from a face'], at: [['vriden-och-urtag', '/*carved*/', 'f.node.style.cssText = "position:fixed; left:0; top:0; width:min(900px, 100vw); height:100vh; z-index:9999; background:white; overflow:auto; padding:16px;"; await new Promise((r) => setTimeout(r, 400));']] },
      { name: 'rita-form-kanter', take: ['type-solids', 'are rounded or bevelled'], at: [['kanter', '/*edged*/', 'f.node.style.cssText = "position:fixed; left:0; top:0; width:min(900px, 100vw); height:100vh; z-index:9999; background:white; overflow:auto; padding:16px;"; await new Promise((r) => setTimeout(r, 400));']] },
      { name: 'rita-form', take: ['type-solids', 'Rita form on a type'], at: [['konturen', '/*drawn*/', 'await new Promise((r) => setTimeout(r, 400));'], ['kropparna', '/*body*/', 'await new Promise((r) => setTimeout(r, 400));'], ['typen', '/*formed*/', 'await new Promise((r) => setTimeout(r, 600));']] },
      { name: 'syn-fri-hojd', take: ['line-clearance', 'the card finds a file'], at: [['kortet', "await D.require('tests/card-table')", '', '[data-card="clearance"]'], ['fynden', "await D.require('tests/card-table')", "for (const x of card.querySelectorAll('dm-collapsible')) x.open = true;", '[data-clearance-counts]']] },
      { name: 'syn-sikt', take: ['line-sight', 'the card finds a file'], at: [['kortet', "await D.require('tests/card-table')", '', '[data-card="sight"]'], ['fynden', "await D.require('tests/card-table')", "for (const x of document.querySelectorAll('[data-sight-check]')) x.open = true;", '[data-sight-counts]'], ['diagrammen', "await D.require('tests/card-table')", '', '[data-sight-diagram]'], ['bandet-3d', "const away = legend.querySelector(", "await new Promise((r) => setTimeout(r, 1500));"]] },
      // The gap under a door's leaf (P-3041): on the door's type in Ändra, as it is read and when the file does not tell it, and in Ny typ. Python is stubbed.
      { name: 'springa-under-bladet', async run() {
        const text = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); const door = s.ids(text, 'IFCDOOR')[0]; const ds = await s.model(text, 'Kvarnen A-modell'); const ops = await D.ensure(['ai'], () => D.require('data/ifc-ops')); const real = ops.editInfoOf; let gap = /** @type {number|null} */ (0.02);
        ops.editInfoOf = async () => ({ parameters: { id: door, kind: 'opening', name: 'D1', width: 0.9, height: 2.1, sill: 0, offset: 1 }, types: [], templates: [], storeys: [], storey: null, material: null, classes: [], systems: [], typed: { id: 501, name: 'Innerdörr 9x21', ifc_class: 'IfcDoorType' }, fill: { kind: 'door', operation: 'SINGLE_SWING_LEFT', width: 0.9, height: 2.1, lining_depth: 0.1, lining_thickness: 0.05, frame_depth: 0.04, threshold_depth: 0.1, threshold_thickness: 0.025, casing_depth: 0.02, casing_thickness: 0.07, transom_offset: null, transom_thickness: null, leaf_gap: gap, occurrences: 4 } });
        const field = '.dm-right [data-element-edit-fill="leaf_gap"]';
        try {
          await s.draw(ds, [door]); press(await until(() => q('.dm-right [data-model-edit-element]'), 'Ändra')); await until(() => q(field), 'the field'); if (q(field).value !== '0,02') state.errors.push('the field says ' + q(field).value); await shot('last', { show: '.dm-right [data-element-edit-fill="lining_depth"]' });
          await set(field, '0,2'); press('[data-element-edit-buttons] dm-button'); await wait(500); await shot('for-stor', { show: field });
          gap = null; await s.draw(ds, [door]); press(await until(() => q('.dm-right [data-model-edit-element]'), 'Ändra')); await until(() => q('.dm-right [data-element-edit-fill-gap]'), 'the line of what is not read'); await shot('ej-last', { show: field });
        } finally { ops.editInfoOf = real; }
        await s.draw(ds); s.button(/^(Ny typ|New type|Neuer Typ)/, '.dm-right'); await until(() => q('[data-type-maker]'), 'Ny typ'); await set('[data-type-maker-kind]', 'door'); await set('[data-type-maker-fill="leaf_gap"]', '0,02'); await shot('ny-typ', { show: '.dm-right [data-type-maker-fill="threshold_thickness"]' });
      } },
      // Anpassa rummet till väggarna (P-3106): after a join in Jämför versioner two rooms have walls from both sides. The join and the core are stubbed; tests/room-fit has the real core.
      { name: 'rummet-till-vaggarna', async run() {
        const server = D.require('tests/fixtures/version-server'); const base = 'dataspatium-asset://bilder-rum'; const world = server.create({ [base]: 'anna' }, { settles: true }); await s.app();
        const { opencde, families, work, ops, recipes } = await D.ensure(['cde', 'bearbeta', 'ai', 'recipes'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases'), work: D.require('data/work-copies'), ops: D.require('data/ifc-ops'), recipes: D.require('data/recipes') }));
        const { connector } = await families.createConnector('opencde', { baseUrl: base, clientId: 'dataspatium', clientSecret: '' }); await opencde.login(connector, { popup: world.signIn, redirectUri: server.REDIRECT });
        const text = D.require('tests/fixtures/drawing-house').ifcText({ style: true }); world.store(server.bytes(text), 'anna', 'Huset.', null, null); world.store(server.bytes(text), 'bo', 'Ytterväggen flyttad.', 1, null);
        const ds = await s.model(text, 'Kvarnen A-modell'); const datasets = D.require('data/datasets'); await datasets.updateMeta(ds.id, { source: Object.assign({}, (await datasets.get(ds.id)).source, { cde: { connectorId: connector.id, connectorName: 'Dataregium', host: 'tests', projectId: server.PROJECT, projectName: 'Kvarnen', kind: 'document', documentId: server.DOC, versionIndex: 1 } }) });
        const real = { join: work.join, preview: ops.previewChangeset, forget: ops.forgetPreview, apply: recipes.apply, marks: recipes.undoMarks }; const mark = { label: 'join' }; let open = false; const row = (/** @type {number} */ i) => q(`[data-compare-fits] [data-room-fit]:nth-child(${i})`); const yes = () => all('dialog[open] .dm-dialog-actions dm-button').pop();
        work.join = async () => ({ state: 'joined', from: 1, to: 2, conflicts: [], drafts: 0, picks: {}, saved: '', table: false, note: '', rooms: null, mark, outlines: [{ guid: 'rum101', name: '101 Kontor', walls: ['Yttervägg norr', 'Yttervägg öster'] }, { guid: 'rum102', name: '102 Kök', walls: ['Innervägg mot hallen'] }] });
        ops.previewChangeset = async () => { if (open) throw new Error("<IfcSpace #12 '102 Kök'> keeps its outline: the walls round it do not close a room; wall ends stand open at (12, 0), (12, 8). Close the walls, or draw a room separation line (create_separation_line), first"); return { report: { notes: ["space 101 'Kontor' was fitted to the walls round it: 92.04 m² where it had 76.44 m², 15.60 m² more", 'FLOORING of space 101 keeps the old outline: update_coverings with the space fits it to it'] } }; };
        ops.forgetPreview = () => {}; recipes.apply = async () => {}; recipes.undoMarks = () => [mark];
        try {
          const wall = { key: 'w1.Name', kind: 'attribute', section: 'data', index: 2, ref: null, guid: 'w1', entity: 'IfcWall', step_id: 1, elements: [{ guid: 'w1', type: 'IfcWall', name: 'V1' }], attribute: 'Name', op: 'set', base: 'V1', ours: 'Yttervägg norr', theirs: 'Yttervägg N' };
          D.shell.store.set({ selectedId: ds.id }); await D.shell.activate('hantera'); await wait(300); D.require('data/open-in').open({ store: D.shell.store, shell: D.shell }, ds.id, { openModelCompare: { datasetId: ds.id, conflict: { join: true, latest: 2, clashes: [wall], picks: { '*': 'ours' } } } });
          press(await until(() => { const b = q('[data-compare-clash-apply]'); return b && !b.disabled && b; }, 'Slå ihop med mina val', 60000)); await until(() => row(2), 'the rooms'); await wait(4500); await shot('vantar', { show: '[data-compare-fits]' });
          press(row(1).querySelector('[data-room-fit-do]')); await until(yes, 'the question'); await shot('fragan'); press(yes()); await until(() => row(1).getAttribute('data-room-fit') === 'done', 'done'); await shot('anpassat', { show: '[data-compare-fits]' });
          open = true; press(row(2).querySelector('[data-room-fit-do]')); await until(() => row(2).querySelector('[data-room-fit-why]'), 'refused'); await shot('nekat', { show: '[data-compare-fits]' });
        } finally { work.join = real.join; Object.assign(ops, { previewChangeset: real.preview, forgetPreview: real.forget }); Object.assign(recipes, { apply: real.apply, undoMarks: real.marks }); world.stop(); }
      } },
      // The history of a document on the server with its branches, in Jämför versioner (P-3094, P-3060).
      { name: 'historik-servern', widths: [390], async run() {
        const server = D.require('tests/fixtures/version-server'); const base = 'dataspatium-asset://bilder-historik'; const world = server.create({ [base]: 'anna' }, { settles: true });
        await s.app(); const { opencde, families } = await D.ensure(['cde', 'bearbeta'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
        const { connector } = await families.createConnector('opencde', { baseUrl: base, clientId: 'dataspatium', clientSecret: '' }); await opencde.login(connector, { popup: world.signIn, redirectUri: server.REDIRECT });
        const text = D.require('tests/fixtures/ifc').ifcText({ walls: 3 }); const b = server.bytes(text); const v = world.store; const id = (n) => String(n).padStart(40, 'a');
        const clash = (n, built, met, who, words, until) => { const e = { commit: id(n), parents: [world.versions[built - 1].commit], kind: 'conflict', merged_with_version_index: met, expires_at: until, author: who, date: new Date(Date.UTC(2026, 11, 1, 8, met, 30)).toISOString(), subject: `Versionshuset: upload on version ${built} that did not merge with version ${met}`, message: words }; world.history.unshift(e); return e; };
        v(b, 'anna', 'Huset med stomme och ytterväggar.', null, null); v(b, 'anna', 'Fönstren mot söder är större.', 1, null);
        v(b, 'bo', 'Bärlinjen flyttad till axel B.\n\nPelarna på plan 1 följer med.', 1, 2, undefined, id(1)); v(b, 'cia', 'Stammar för vatten och avlopp.', 1, 3, undefined, id(2));
        const e = clash(3, 3, 4, 'anna', 'Badrummet bytte plats.', '2099-01-15T12:00:00Z'); v(b, 'anna', 'Badrummet bytte plats.\n\nVal i krocken: väggen mot hallen som i den här modellen, dörren som på servern.', 4, 4, e);
        v(b, 'dan', '', 5, null); clash(4, 5, 6, 'bo', 'Balken under trappan.', '2099-01-15T12:00:00Z');
        const ds = await s.model(text, 'Versionshuset'); const datasets = D.require('data/datasets');
        await datasets.updateMeta(ds.id, { source: Object.assign({}, (await datasets.get(ds.id)).source, { cde: { connectorId: connector.id, connectorName: 'Dataregium', host: 'tests', projectId: server.PROJECT, projectName: 'Versionshuset', kind: 'document', documentId: server.DOC, versionIndex: 6 } }) });
        await s.open(ds); press(await until(() => q('[data-model-compare-toggle]'), 'Jämför versioner')); press(await until(() => q('[data-compare-server-versions]'), 'the versions'));
        await until(() => all('[data-compare-history-item]').length > 5, 'the history'); await shot('historiken', { show: '[data-compare-history-list]' });
        press(all('[data-compare-history-kind="version"] [data-compare-history-item]')[0]); await until(() => q('[data-compare-counts]'), 'compared'); await shot('vald', { show: '[data-compare-history-list]' });
      } },
      { name: 'syn-som-byggt', take: ['line-deviation', 'the card finds the stretch of a LAS file'], at: [['kortet', "await D.require('tests/card-table')", '', '[data-card="linedev"]'], ['fynden', "await D.require('tests/card-table')", "for (const x of document.querySelectorAll('[data-linedev-check]')) x.open = true;", '[data-linedev-counts]'], ['langs', "await D.require('tests/card-table')", '', '[data-linedev-diagram]'], ['sektionen', "await D.require('tests/card-table')", '', '[data-linedev-section]'], ['bandet-3d']] },
      { name: 'syn-korspar', async run() {
        const ds = await s.model(D.require('tests/fixtures/road-furniture-fixture').text(), 'Infarten med utrustning'); await s.draw(ds); await storey(); const on = await road(ds, 40, 90); await s.menu('build', 'swept'); await clicks([on(10, 0), on(40, 0)]); await hover(on(70, 0)); await shot('ritas', { show: '.dm-right [data-model-tools-build]' }); await clicks([on(70, 0), on(70, 0)]); const f = (/** @type {string} */ k) => `dialog[open] [data-swept-field="${k}"]`; await until(() => q(f('standard')), 'Körspår'); await wait(500); await shot('fragan');
        await set(f('standard'), 'Lbn'); await until(() => q('dialog[open] [data-swept-area]'), 'the path', 60000); await wait(1500); await shot('sparet'); await shot('bilden', { show: 'dialog[open] [data-swept-area]' }); press('dialog[open] [data-swept-try]'); await until(() => q('dialog[open] [data-swept-hits]'), 'what is in the way', 60000); await shot('i-vagen', { show: 'dialog[open] [data-swept-hits]' }); await set(f('width'), '9'); await wait(2500); press('dialog[open] [data-swept-try]'); await until(() => q('dialog[open] [data-swept-hits]'), 'what is in the way of the wide load', 60000); await shot('bred-last', { show: 'dialog[open] [data-swept-hits]' });
      } },
      // The pipes in the ground and their two tables, and a line out of measured points (P-2153).
      { name: 'syn-ledningar', take: ['buried-pipes', 'pipes, cable and chamber in the card'], at: [['kortet', "await D.require('tests/card-table')", '', '[data-card="buried"]'], ['svaret', "await D.require('tests/card-table')", '', '[data-buried-summary]'], ['fynden', "await D.require('tests/card-table')", "for (const x of document.querySelectorAll('[data-buried-check]')) x.open = true;", '[data-buried-check]'],
        ['tabellen', "const again = await waitFor(async () => {", "await new Promise((r) => setTimeout(r, 300)); shell.store.set({ selectedId: made[made.length - 2] }); shell.activate('bearbeta'); await new Promise((r) => setTimeout(r, 2500));"], ['profilernas-tabell', "const again = await waitFor(async () => {", "shell.store.set({ selectedId: made[made.length - 1] }); await new Promise((r) => setTimeout(r, 2500));"]] },
      { name: 'syn-linje-ur-punkter', async run() {
        const L = (/** @type {number} */ length) => ({ type: 'line', length }); const A = (/** @type {number} */ length, /** @type {number} */ r) => ({ type: 'arc', length, start_radius: r }); const C = (/** @type {number} */ length, /** @type {number} */ a, /** @type {number} */ b) => Object.assign({ type: 'clothoid', length }, a ? { start_radius: a } : {}, b ? { end_radius: b } : {});
        await D.ensure(['bearbeta', 'draw', 'lines', 'ai'], () => null); const line = D.require('data/alignment-draft').lineOf({ start: [-40, -30], direction: 10, horizontal: [L(150), C(60, 0, 400), A(200, 400), C(60, 400, 0), L(120), C(80, 0, -250), A(150, -250), C(80, -250, 0), L(200)] });
        let v = 7; const next = () => { v = (v * 16807) % 2147483647; return v / 2147483647; }; const rows = []; for (let d = 0; d <= line.length; d += 10) { const p = line.at(d); const off = 0.01 * Math.sqrt(-2 * Math.log(next())) * Math.cos(2 * Math.PI * next()) + (rows.length === 40 ? 0.6 : 0); rows.push(['P' + (rows.length + 1), p.x - off * Math.sin(p.heading), p.y + off * Math.cos(p.heading)]); }
        const ds = await s.model(D.require('tests/fixtures/drawing-house').ifcText({}).replace("(('IFC4'))", "(('IFC4X3_ADD2'))"), 'Kvarnen med väg'); const table = await D.require('data/datasets').create({ name: 'Inmätt vägmitt', columns: [{ name: 'Punkt', type: 'text' }, { name: 'X', type: 'number' }, { name: 'Y', type: 'number' }], rows }); D.shell.store.set({ datasets: await D.require('data/datasets').list('all') });
        await s.draw(ds); await storey(); await s.menu('build', 'alignment'); press('[data-model-tools-build="alignment.points"]'); await until(() => q('dialog[open] [data-linefit-column="x"]'), 'the dialog'); if (q('[data-linefit-table]').value !== table.id) { await set('[data-linefit-table]', table.id); await wait(500); } await shot('punkterna'); press('[data-linefit-run]'); await until(() => q('[data-linefit-elements]'), 'the proposal', 90000); await wait(500);
        await shot('forslaget', { show: '[data-linefit-answer]' }); await shot('elementen', { show: '[data-linefit-elements]' }); q('[data-linefit-worst]').open = true; await shot('avvikelserna', { show: '[data-linefit-sketch]' }); press('[data-linefit-next]'); await until(() => q('dialog[open] [data-line-form]'), 'the line\'s dialog'); await wait(800); await shot('linjens-dialog'); if (q('[data-line-points]')) await shot('linjens-punkter', { show: '[data-line-points]' });
      } },
      // The diamond and the slip crossing as solids in 3D (P-2415), out of a file that the core has written.
      { name: 'syn-vaxlar-3d', async run() {
        const text = await D.require('tests/fixtures/crossing-turnouts-fixture').text(); const ds = await s.model(text, 'Växlarna'); await s.draw(ds); await wait(1500); await shot('bada'); const view = q('.dm-model-host')._dmModel; const rails = (/** @type {string} */ name) => Array.from(text.matchAll(new RegExp(`^#(\\d+)=IFC(?:RAIL|TRACKELEMENT)\\('[^']*',[^,]*,'V\\\\X2\\\\00E4\\\\X0\\\\xel ${name}`, 'gm')), (m) => Number(m[1]));
        for (const [n, name] of [['1', 'kryssvaxel'], ['2', 'korsningsvaxel']]) { const ids = rails(n); if (!ids.length) { state.errors.push('no rails of Växel ' + n); continue; } view.fit(ids, [0.25, 0.55, -0.6]); await wait(800); await shot(name); const at = ids.filter((id) => new RegExp(`^#${id}=.*\\.(?:FROG|CHECKRAIL)\\.`, 'm').test(text)); view.fit(at.length ? at.slice(0, 6) : ids.slice(0, 6), [0.1, 0.8, -0.4]); await wait(800); await shot(name + '-nara'); view.standardView('top'); view.fit(ids, [0, 1, 0.0001]); await wait(800); await shot(name + '-uppifran'); }
        await s.menu('build', 'lineredraw').catch((err) => state.errors.push(say(err))); await wait(2500); await shot('rita-om', { show: '.dm-right [data-model-tools-build]' });
      } },
    ];

    /** A finding of a check opened and pictured. @param {string} sel @param {string} label */
    async function opened(sel, label) { const row = await until(() => q(sel), sel, 10000); const box = row.matches('dm-collapsible, details') ? row : row.querySelector('dm-collapsible, details'); if (box) box.open = true; await wait(300); await shot(label, { show: sel }); }
    /** The preview of a drawing in Visualisera is ready, and as it was set last. */
    async function drawnSheet() { await wait(1500); await until(() => { const i = q('[data-drawing-preview]'); return i && i.getAttribute('src') && i.complete && i.naturalWidth && /1:\d|\d (rader|rows|Zeilen)/.test(q('[data-drawing-about]').textContent); }, 'the drawing', 60000); await wait(1200); }
    /** Ritningar in Visualisera, of a model. @param {any} ds */
    /** A model's drawings over the whole window, one at a time. @param {any} ds @param {any[]} list [label, index] */
    async function onPaper(ds, list) {
      const mod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); const paper = document.createElement('div'); const img = document.createElement('img');
      Object.assign(paper.style, { position: 'fixed', inset: '0', zIndex: '999', background: 'white' }); Object.assign(img.style, { width: '100%', height: '100%', objectFit: 'contain' }); paper.append(img); document.body.append(paper);
      for (const [label, index] of list) { const drawn = mod.create(ds.id, { index }, {}); const url = URL.createObjectURL(await drawn.blob('svg')); img.src = url; await img.decode(); await shot(label); drawn.dispose(); URL.revokeObjectURL(url); }
      paper.remove();
    }
    /** A document of a built-in template on a page, a picture from each of its first headings of the second level, or from the headings [text, label] names. */
    async function onPage(template, ds, options, labels) {
      const generate = await D.ensure(['docgen'], () => D.require('docgen/generate')); const { el } = await generate.preview(await D.require('docgen/documents').get(template), ds.id, options); const page = document.createElement('div');
      page.className = 'dm-doc-preview'; Object.assign(page.style, { position: 'fixed', inset: '0', zIndex: '999', overflow: 'auto', maxHeight: 'none' }); page.append(el); document.body.append(page); const heads = Array.from(page.querySelectorAll('h2'));
      if (Array.isArray(labels[0])) heads.splice(0, heads.length, ...labels.map(([text]) => { const el = Array.from(page.querySelectorAll('h2, h3')).find((x) => x.textContent.trim() === text); if (!el) throw new Error('no heading ' + text); return el; }));
      labels = labels.map((l) => (Array.isArray(l) ? l[1] : l)); for (let i = 0; i < Math.min(labels.length, heads.length); i++) { heads[i].setAttribute('data-page-at', String(i)); await shot(labels[i], { show: `[data-page-at="${i}"]` }); }
      page.remove();
    }
    async function sheets(ds) { D.shell.store.set({ selectedId: ds.id, openModelDrawings: { datasetId: ds.id } }); await D.shell.activate('visualisera'); await drawnSheet(); }
    /** A click in the drawing shown, a plan of the drawing house on A3, at a place in metres. @param {number[]} p */
    function at(p) {
      const P = D.require('viz/plan-sheet').PAPERS.A3; const img = q('[data-drawing-preview]'); const scale = Number(/1:(\d+)/.exec(q('[data-drawing-about]').textContent)?.[1] || 100); const r = img.getBoundingClientRect();
      const x = P.left + (P.w - P.left - P.right - P.gap - P.column) / 2 + (p[0] - 5) * 1000 / scale; const y = P.top + (P.h - P.top - P.bottom) / 2 - (p[1] - 1.5) * 1000 / scale;
      img.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + x / P.w * r.width, clientY: r.top + y / P.h * r.height }));
    }
    /** The house with skirting boards round the lower right room, open at its door, and furniture that stands in its way. */
    function furnished() {
      const boards = [[[4.2, 0], [4.22, 2.5]], [[4.2, 3.5], [4.22, 5]], [[4.22, 4.98], [8, 5]], [[7.98, 0], [8, 4.98]], [[4.22, 0], [7.98, 0.02]]].map(([a, b], i) => ['Sockellist ' + (i + 1), 0, a.concat(0), b.concat(0.07), 'SKIRTINGBOARD', 'IFCCOVERING']);
      return D.require('tests/house-fixture').house({ furniture: boards.concat([['Toalett', 0, [4.25, 0.05, 0], [4.9, 0.41, 0.42], 'TOILETPAN', 'IFCSANITARYTERMINAL'], ['Bord', 0, [4.95, 0.1, 0], [6.4, 0.9, 0.74], 'TABLE'], ['Soffa', 0, [4.4, 2.4, 0], [5.3, 4.4, 0.8], 'SOFA']]) }).text;
    }
    /** An IFC text with more records. @param {string} text @param {string[]} lines */
    function adding(text, lines) { return text.replace(/ENDSEC;\s*END-ISO-10303-21;/, () => lines.map((x) => x.replace(/[^\x20-\x7e]/g, (c) => '\\X\\' + c.charCodeAt(0).toString(16).toUpperCase())).join('\n') + '\nENDSEC;\nEND-ISO-10303-21;'); }
    /** The house with a saddle roof, whose window and door have types. */
    function typed() {
      const plain = D.require('tests/fixtures/drawing-house').ifcText({ gable: true }); const idOf = (cls) => new RegExp('(#\\d+)=' + cls + '\\(').exec(plain)[1];
      const types = `#99010=IFCWINDOWTYPE('0Wtype0000000000000001',$,'Fast 12x12',$,$,$,$,$,$,.WINDOW.,.SINGLE_PANEL.,$,$);\n#99011=IFCRELDEFINESBYTYPE('0Wtype0000000000000002',$,$,$,(${idOf('IFCWINDOW')}),#99010);\n#99012=IFCDOORTYPE('0Wtype0000000000000003',$,'Ytterd\\X2\\00F6\\X0\\rr 9x21',$,$,$,$,$,$,.DOOR.,.SINGLE_SWING_LEFT.,$,$);\n#99013=IFCRELDEFINESBYTYPE('0Wtype0000000000000004',$,$,$,(${idOf('IFCDOOR')}),#99012);`;
      return plain.replace(/ENDSEC;(\s*)END-ISO/, (_m, a) => types + '\nENDSEC;' + a + 'END-ISO');
    }
    /** The house with a low stair of two flights and a landing in its smaller room, and the line a person walks in it. @returns {{text: string, walk: number[][]}} */
    function stepped() {
      const text = D.require('tests/fixtures/drawing-house').ifcText({}); const idOf = (re) => re.exec(text)[1]; const body = idOf(/(#\d+)=IFCGEOMETRICREPRESENTATIONSUBCONTEXT\('Body'/); const storey = idOf(/(#\d+)=IFCBUILDINGSTOREY\([^;]*'Plan 1'/);
      const lines = ["#98001=IFCDIRECTION((0.,0.,1.));"]; const solids = []; const flights = []; let id = 98002; const n = (v) => v.toFixed(3); const add = (x) => { lines.push(`#${id}=${x};`); return '#' + id++; };
      const box = (x, y, w, d, h) => solids.push(add(`IFCEXTRUDEDAREASOLID(${add(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${add(`IFCAXIS2PLACEMENT2D(${add(`IFCCARTESIANPOINT((${n(x + w / 2)},${n(y + d / 2)}))`)},$)`)},${n(w)},${n(d)})`)},${add(`IFCAXIS2PLACEMENT3D(${add('IFCCARTESIANPOINT((0.,0.,0.))')},$,$)`)},#98001,${n(h)})`));
      const done = (cls, name, kind) => flights.push(add(`${cls}('0Trappa${String(flights.length).padStart(15, '0')}',$,'${name}',$,$,${add(`IFCLOCALPLACEMENT($,${add(`IFCAXIS2PLACEMENT3D(${add('IFCCARTESIANPOINT((0.,0.,0.))')},$,$)`)})`)},${add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${body},'Body','SweptSolid',(${solids.splice(0).join(',')}))`)}))`)},$,${kind})`));
      for (let i = 0; i < 7; i++) box(7, 1 + i * 0.28, 1, 0.28, 0.07 * (i + 1)); done('IFCSTAIRFLIGHT', 'Undre loppet', '7,7,0.07,0.28,.STRAIGHT.'); box(7, 2.96, 2.1, 1.1, 0.56); done('IFCSLAB', 'Vilplan', '.LANDING.');
      for (let i = 0; i < 7; i++) box(8.1, 2.68 - i * 0.28, 1, 0.28, 0.07 * (i + 9)); done('IFCSTAIRFLIGHT', 'Övre loppet', '7,7,0.07,0.28,.STRAIGHT.'); add(`IFCRELCONTAINEDINSPATIALSTRUCTURE('0Trappa000000000000099',$,$,$,(${flights.join(',')}),${storey})`);
      return { text: adding(text, lines), walk: [[7.5, 1.1], [7.5, 3.5], [8.6, 3.5], [8.6, 1.1]] };
    }
    /** A small house with a hip roof of four faces, a dormer's walls over the storey's cut, and a stair of one flight. @returns {{text: string, flight: number}} */
    function hipped() {
      const f = D.require('tests/fixtures/small-ifc').start({ name: 'stugan.ifc' }); const el = (cls, name, at, size, more) => f.add(`${cls}('${f.G()}',$,'${name}',$,$,#${f.place(...at)},#${f.box(...size, false)},${more})`); const n = (v) => (Math.round(v * 1e6) / 1e6).toFixed(6);
      const walls = [[[4, 0.15, 0], [8, 0.3, 2.6]], [[7.85, 3, 0], [0.3, 5.4, 2.6]], [[4, 5.85, 0], [8, 0.3, 2.6]], [[0.15, 3, 0], [0.3, 5.4, 2.6]], [[4, 1, 3.2], [1.8, 0.1, 1.2]], [[3.15, 1.7, 3.4], [0.1, 1.3, 1]], [[4.85, 1.7, 3.4], [0.1, 1.3, 1]]].map(([at, size], i) => el('IFCWALL', i < 4 ? 'V' + (i + 1) : 'Takkupa, vägg'.replace('ä', '\\X\\E4'), at, size, '$,$'));
      const ctx = /#(\d+)=IFCGEOMETRICREPRESENTATIONCONTEXT/.exec(f.text())[1]; const cos = Math.cos(Math.PI / 6); const sin = 0.5; const pt = (...v) => f.add(`IFCCARTESIANPOINT((${v.map(n).join(',')}))`); const dir = (...v) => f.add(`IFCDIRECTION((${v.map(n).join(',')}))`); const up = dir(0, sin, cos);
      // Each face is drawn from its eaves' corner, along the eaves and up the slope, and stands as thick straight up.
      const faces = [[[-0.4, -0.4], [1, 0], 8.8], [[8.4, -0.4], [0, 1], 6.8], [[8.4, 6.4], [-1, 0], 8.8], [[-0.4, 6.4], [0, -1], 6.8]].map(([p, d, long], i) => {
        const ring = (long > 7 ? [[0, 0], [long, 0], [long - 3.4, 3.4], [3.4, 3.4]] : [[0, 0], [long, 0], [3.4, 3.4]]).map(([x, y]) => pt(x, y / cos)); const inn = [-d[1], d[0]];
        const solid = f.add(`IFCEXTRUDEDAREASOLID(#${f.add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,#${f.add(`IFCPOLYLINE(${f.list(ring.concat([ring[0]]))})`)})`)},#${f.add(`IFCAXIS2PLACEMENT3D(#${pt(p[0], p[1], 2.4)},#${dir(-inn[0] * sin, -inn[1] * sin, cos)},#${dir(d[0], d[1], 0)})`)},#${up},0.23)`);
        return f.add(`IFCSLAB('${f.G()}',$,'Tak ${i + 1}',$,$,#${f.place()},#${f.add(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${f.add(`IFCSHAPEREPRESENTATION(#${ctx},'Body','SweptSolid',(#${solid}))`)}))`)},$,.ROOF.)`);
      });
      const roof = f.add(`IFCROOF('${f.G()}',$,'Tak',$,$,#${f.place()},$,$,.HIP_ROOF.)`); f.aggregate(roof, faces); const stair = f.add(`IFCSTAIR('${f.G()}',$,'Trappa',$,$,#${f.place()},$,$,.STRAIGHT_RUN_STAIR.)`); const flight = el('IFCSTAIRFLIGHT', 'Trapplopp', [6.5, 3, 0], [1, 3, 1.2], '$,10,9,0.17,0.3,.STRAIGHT.'); f.aggregate(stair, [flight]);
      f.contain(f.storeys[0], walls.concat([roof, stair])); return { text: f.text(), flight };
    }
    /** A house whose file holds what the building's logbook tells of: upkeep by the week and what competence it asks for, a stock, consumption by the year and by the month, and once `earlier` with a wall more. @param {boolean} earlier */
    function logHouse(earlier) {
      const text = D.require('tests/fixtures/ifc').ifcText({ walls: earlier ? 3 : 2, groups: true }); const g = (n) => '0Log' + String(n).padStart(18, '0'); const w = s.ids(text, 'IFCWALL'); const building = /^#(\d+)\s*=\s*IFCBUILDING\(/m.exec(text)[1];
      const month = (i) => `2025-${String(i + 1).padStart(2, '0')}-${new Date(2025, i + 1, 0).getDate()}T23:59:59`; const heat = [18, 16, 14, 9, 5, 3, 2, 2, 4, 8, 13, 17]; const seq = (from, n) => Array.from({ length: n }, (_x, i) => '#' + (from + i)).join();
      const series = (at, kind, name, span, rows) => [`#${at}=IFCPERFORMANCEHISTORY('${g(at)}',$,'${name}',$,$,$,'OPERATION',$);`, `#${at + 1}=IFCRELASSIGNSTOCONTROL('${g(at + 1)}',$,$,$,(#${building}),$,#${at});`, `#${at + 2}=IFCRELDEFINESBYPROPERTIES('${g(at + 2)}',$,$,$,(#${at}),#${at + 3});`, `#${at + 3}=IFCPROPERTYSET('${g(at + 3)}',$,'Pset_UtilityConsumptionPHistory',$,(#${at + 4}));`,
        `#${at + 4}=IFCPROPERTYREFERENCEVALUE('${kind}',$,$,#${at + 5});`, `#${at + 5}=IFCIRREGULARTIMESERIES('${kind}',$,${span},.DISCRETE.,.MEASURED.,$,#${at + 6},(${seq(at + 10, rows.length)}));`, `#${at + 6}=IFCSIUNIT(*,.ENERGYUNIT.,.GIGA.,.JOULE.);`, ...rows.map(([when, v], i) => `#${at + 10 + i}=IFCIRREGULARTIMESERIESVALUE('${when}',(IFCENERGYMEASURE(${v.toFixed(1)})));`)];
      const task = (at, name, time, more = []) => [`#${at}=IFCTASK('${g(at)}',$,'${name}',$,$,$,$,$,$,.F.,$,#${at + 1},.MAINTENANCE.);`, `#${at + 1}=IFCTASKTIMERECURRING($,$,$,$,$,'${time}T00:00:00','${time}T23:59:59',$,$,$,$,$,$,$,$,$,$,$,$,$,#${at + 2});`, ...more];
      const labour = (at, on, name) => [`#${at}=IFCLABORRESOURCE('${g(at)}',$,'${name}',$,$,$,$,$,$,$,.NOTDEFINED.);`, `#${at + 1}=IFCRELASSIGNSTOPROCESS('${g(at + 1)}',$,$,$,(#${at}),$,#${on},$);`];
      const lines = [`#91001=IFCWORKSCHEDULE('${g(91001)}',$,'Skötselplan',$,$,'MAINTENANCE','2026-01-01T00:00:00',$,$,$,$,'2026-01-01T00:00:00',$,.PLANNED.);`, `#91002=IFCRELASSIGNSTOCONTROL('${g(91002)}',$,$,$,(#91010,#91020),$,#91001);`,
        ...task(91010, 'Prova brandlarmet', '2026-12-07', ['#91012=IFCRECURRENCEPATTERN(.WEEKLY.,$,(1),$,$,2,$,$);']), ...task(91020, 'Rensa takbrunnar och hängrännor', '2027-05-03', ['#91022=IFCRECURRENCEPATTERN(.YEARLY_BY_DAY_OF_MONTH.,(3),$,(5),$,1,$,$);']), ...labour(91030, 91010, 'Behörig brandlarmstekniker'), ...labour(91040, 91020, 'Takläggare med fallskyddsutbildning'),
        `#92001=IFCMECHANICALFASTENER('${g(92001)}',$,'Skruv',$,$,$,$,$,8.,120.,.SCREW.);`, `#92002=IFCRELCONNECTSWITHREALIZINGELEMENTS('${g(92002)}',$,$,$,$,#${w[0]},#${w[1]},(#92001),$);`, `#92005=IFCINVENTORY('${g(92005)}',$,'Lager A',$,$,.ASSETINVENTORY.,$,$,$,$,$);`, `#92006=IFCRELASSIGNSTOGROUP('${g(92006)}',$,$,$,(#${w[0]},#${w[3]}),$,#92005);`,
        "#92007=IFCPROPERTYENUMERATEDVALUE('Status',$,(IFCLABEL('DEMOLISH')),$);", `#92008=IFCPROPERTYSET('${g(92008)}',$,'Pset_ElementCommon',$,(#92007));`, `#92009=IFCRELDEFINESBYPROPERTIES('${g(92009)}',$,$,$,(#${w[1]}),#92008);`,
        ...series(93000, 'Electricity', 'Elen', "'2021-12-31T23:59:59','2025-12-31T23:59:59'", [2021, 2022, 2023, 2025].map((y, i) => [y + '-12-31T23:59:59', [40, 42.5, 38, 36][i]])), ...series(94000, 'Heat', 'Fjärrvärmen', "'2025-01-01T00:00:00','2025-12-31T23:59:59'", heat.map((v, i) => [month(i), v])),
        ...(earlier ? [`#95001=IFCWORKSCHEDULE('${g(95001)}',$,'Loggbok',$,$,'LOGBOOK','2025-01-01T00:00:00',$,$,$,$,'2025-01-01T00:00:00',$,.ACTUAL.);`, `#95002=IFCTASK('${g(95002)}',$,'Målade om fasaden mot gården',$,$,$,$,'COMPLETED',$,.F.,$,#95003,.MAINTENANCE.);`, "#95003=IFCTASKTIME($,$,$,$,$,$,$,$,$,$,$,$,$,$,$,$,'2025-06-14T00:00:00','2025-06-14T00:00:00',$,$);", `#95004=IFCRELASSIGNSTOCONTROL('${g(95004)}',$,$,$,(#95002),$,#95001);`] : [])];
      return text.replace(/ENDSEC;(\s*)END-ISO/, (_m, gap) => lines.map((x) => x.replace(/[^ -~]+/g, (m) => '\\X2\\' + Array.from(m, (c) => c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')).join('') + '\\X0\\')).join('\n') + '\nENDSEC;' + gap + 'END-ISO');
    }
    /** A road model's storey seen over a stretch of its line; returns where a place `left` metres to the left of the line is in the plan. @param {any} ds @param {number} at the distance in the middle @param {number} wide how many metres are seen */
    async function road(ds, at, wide) {
      const reading = await D.ensure(['road'], () => D.require('data/road-reading')); const [item] = await reading.linesOf(await reading.sourceOf(ds.id)); const on = (d, left) => { const p = item.line.at(d); return [p.x - Math.sin(p.heading) * left, p.y + Math.cos(p.heading) * left]; };
      const el = q('[data-model-plan] .dm-model-plan-map'); const view = el._dmStorey.map.getView(); view.setCenter(on(at, 0)); view.setResolution(wide / Math.max(300, el.clientWidth)); el._dmStorey.map.renderSync(); await wait(400); return on;
    }
    /** The lowest storey drawn in 2D: its places are clicked, and a drawing is laid under it. */
    async function storey(name = 'Plan 1') {
      (await until(() => { const m = q('[data-model-tools-storey]'); return m && m.items().find((x) => x.id === name); }, 'the storey')).onSelect(); await wait(300);
      q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } })); await until(() => { const x = q('[data-model-plan] .dm-model-plan-map'); return x && x._dmStorey; }, 'the plan'); await wait(500);
    }
    /** The invented photo of a plan (tests/fixtures/photo-plan) laid under the drawing house's storey, as it comes: at 1:100. `at` is where metres on the sheet lie in the plan. @param {any} o */
    async function photographed(o) {
      const { photo, file, PX } = D.require('tests/photo-plan-fixture'); const ds = await s.drawn(); const pictures = await D.require('io/import').runFiles([await file(photo(o))], { format: 'images' }, 'Fotad plan'); await s.listed(pictures.id); await s.draw(ds); await storey();
      const line = await until(() => { const x = q('[data-model-plan-underlays]'); return x && x._dmUnderlays && x; }, 'Underlag'); const ctl = line._dmUnderlays; await ctl.ready; if (!ctl.state.open) press(line.querySelector('[data-plan-underlays-toggle]'));
      const offered = await until(() => { const add = line.querySelector('[data-plan-underlays-add]'); return add && add.options.find((x) => String(x.value).startsWith(pictures.id + '|')); }, 'the photo offered'); await set('[data-plan-underlays-add]', offered.value);
      await until(() => ctl.state.items.length === 1 && !ctl.state.loading.size, 'the photo under the storey'); await wait(1200);
      /** The line shown now: another theme or width makes the plan anew. */ const now = () => q('[data-model-plan-underlays]')._dmUnderlays;
      return { line, ctl, now, at: (x, y) => D.require('data/underlays').transformOf(now().state.items[0]).to([x / PX, y / PX]).slice(0, 2) };
    }
    /** Clicks in the storey's plan, in metres, as the tool takes them; the last place is also where the pointer rests. @param {number[][]} points */
    async function clicks(points) {
      const el = await until(() => { const x = q('[data-model-plan] .dm-model-plan-map'); return x && x._dmStorey && x._dmStorey.tool() && x; }, 'the plan with a tool'); const view = el._dmStorey;
      for (const p of points) { const [x, y] = view.pixelOf(p); if (view.tool().move) view.tool().move(x, y); view.tool().click(x, y); await wait(200); }
    }
    /** The pointer rests at a place in the storey's plan, so that what is being drawn follows it. @param {number[]} p */
    async function hover(p) { const view = q('[data-model-plan] .dm-model-plan-map')._dmStorey; const [x, y] = view.pixelOf(p); view.tool().move(x, y); await wait(200); }
    /** A curved wall 0.2 m thick with a radius of 5 m, a window of arcs and a door that opens inwards, in metres. */
    function bowed() {
      const r = 5; const deg = (m) => m / r * 180 / Math.PI; const at = (m, d) => [(r + d) * Math.cos(m / r), (r + d) * Math.sin(m / r)];
      const arc = (on, x, y, radius, a, b) => [0, 'ARC', 8, on, 10, x, 20, y, 30, 0, 40, radius, 50, a, 51, b]; const line = (on, a, b) => [0, 'LINE', 8, on, 10, a[0], 20, a[1], 30, 0, 11, b[0], 21, b[1], 31, 0];
      const wall = [[0, 2], [3.2, 4], [4.9, 8]].flatMap(([a, b]) => [arc('VÄGG', 0, 0, r + 0.1, deg(a), deg(b)), arc('VÄGG', 0, 0, r - 0.1, deg(a), deg(b)), line('VÄGG', at(a, -0.1), at(a, 0.1)), line('VÄGG', at(b, -0.1), at(b, 0.1))]);
      const hinge = at(4, -0.1); const shut = at(4.9, -0.1); const width = Math.hypot(shut[0] - hinge[0], shut[1] - hinge[1]); const turn = Math.atan2(shut[1] - hinge[1], shut[0] - hinge[0]) * 180 / Math.PI;
      return [[0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 6, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES'], wall, arc('FÖNSTER', 0, 0, r + 0.02, deg(2), deg(3.2)), arc('FÖNSTER', 0, 0, r - 0.02, deg(2), deg(3.2)), arc('DÖRR', hinge[0], hinge[1], width, turn, turn + 90), [0, 'ENDSEC', 0, 'EOF']].flat(3).join('\n');
    }

    /** The drawing house with a schedule, days that were kept or not, and a cost for each task. */
    function planned() {
      const base = D.require('tests/fixtures/drawing-house').ifcText({}); const w = s.ids(base, 'IFCWALL'); const day = (n) => new Date(Date.UTC(2026, 10, 2) + n * 864e5).toISOString().slice(0, 10) + 'T07:00:00';
      const g = (n) => "'0Scen4e" + String(n).padStart(15, '0') + "'"; const E = (x) => x.replace(/[^\x20-\x7e]/g, (c) => '\\X\\' + c.charCodeAt(0).toString(16).toUpperCase());
      const T = [['Etablering av arbetsplatsen', 0, 11, 0, 12, 1], ['Schaktning och grundläggning med platta på mark', 7, 25, 9, 32, 1], ['Bärande ytterväggar', 28, 46, 33, null, 0.6], ['Innerväggar', 42, 60, null, null, null], ['Dörrar och fönster', 56, 74, null, null, null], ['Slutbesiktning', 80, 80, null, null, null]];
      const x = [`#9001=IFCWORKSCHEDULE(${g(1)},$,'Huvudtidplan',$,$,$,'${day(0)}',$,$,$,$,'${day(0)}',$,.PLANNED.);`, `#9101=IFCCOSTSCHEDULE(${g(41)},$,'Kalkyl',$,$,$,.ESTIMATE.,$,$,$);`]; const tasks = []; const costs = [];
      T.forEach(([name, a, b, from, to, done], i) => {
        const k = 9200 + i * 10; const at = (v) => (v === null ? '$' : `'${day(v)}'`); tasks.push('#' + k);
        x.push(E(`#${k}=IFCTASK(${g(k)},$,'${name}',$,$,'${i + 1}',$,$,$,${a === b ? '.T.' : '.F.'},$,#${k + 1},.CONSTRUCTION.);`), `#${k + 1}=IFCTASKTIME($,$,$,.WORKTIME.,$,${at(a)},${at(b)},$,$,$,$,$,$,${i === 2 ? '.T.' : '$'},$,$,${at(from)},${at(to)},$,$,${done === null ? '$' : done === 1 ? '1.' : done});`);
        if (i < 5) { costs.push('#' + (k + 3)); const e = w[i % w.length]; x.push(`#${k + 2}=IFCRELASSIGNSTOPROCESS(${g(k + 2)},$,$,$,(#${e}),$,#${k},$);`, E(`#${k + 3}=IFCCOSTITEM(${g(k + 3)},$,'${name}',$,$,'${i + 1}',$,(#${k + 4}),$);`), `#${k + 4}=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(${[85000, 412500, 638000, 214000, 189900][i]}.),$,$,$,$,$,$,$);`, `#${k + 5}=IFCRELASSIGNSTOCONTROL(${g(k + 5)},$,$,$,(#${e}),$,#${k + 3});`); }
        if (i) x.push(`#${k + 6}=IFCRELSEQUENCE(${g(k + 6)},$,$,$,#${k - 10},#${k},$,.FINISH_START.,$);`);
      });
      x.push(`#9190=IFCRELASSIGNSTOCONTROL(${g(90)},$,$,$,(${tasks}),$,#9001);`, `#9191=IFCRELASSIGNSTOCONTROL(${g(91)},$,$,$,(${costs}),$,#9101);`);
      return base.replace(/ENDSEC;\s*END-ISO-10303-21;/, () => x.join('\n') + '\nENDSEC;\nEND-ISO-10303-21;');
    }

    /** A room drawn in DXF: its walls, texts of several lines, a leader and a layer that is off. */
    function lettered() {
      const layer = (name, color) => [0, 'LAYER', 2, name, 70, 0, 62, color, 6, 'CONTINUOUS']; const line = (on, x0, y0, x1, y1) => [0, 'LINE', 8, on, 10, x0, 20, y0, 30, 0, 11, x1, 21, y1, 31, 0];
      const box = (on, x, y, w, d) => [line(on, x, y, x + w, y), line(on, x + w, y, x + w, y + d), line(on, x + w, y + d, x, y + d), line(on, x, y + d, x, y)];
      const text = (x, y, height, at, words) => [0, 'MTEXT', 8, 'Text', 10, x, 20, y, 30, 0, 40, height, 71, at, 1, words]; const section = (name, ...rest) => [0, 'SECTION', 2, name, rest, 0, 'ENDSEC'];
      return [section('HEADER', 9, '$ACADVER', 1, 'AC1021', 9, '$INSUNITS', 70, 6),
        section('TABLES', [0, 'TABLE', 2, 'LAYER', 70, 4, layer('Väggar', 7), layer('Text', 3), layer('Möbler', 5), layer('Släckt', -1), 0, 'ENDTAB'], [0, 'TABLE', 2, 'DIMSTYLE', 70, 1, [0, 'DIMSTYLE', 105, '20', 2, 'S', 70, 0, 40, 1, 41, 0.3], 0, 'ENDTAB']),
        section('ENTITIES', box('Väggar', 0, 0, 12, 8), box('Väggar', 0.3, 0.3, 11.4, 7.4), line('Väggar', 7, 0.3, 7, 7.7), box('Möbler', 1, 1, 2, 1), box('Släckt', 8, 1, 1, 1),
          text(3.6, 4.6, 0.35, 5, 'Kök\\PRum 101\\P24,5 m²'), text(9.3, 4.6, 0.35, 5, 'Sovrum\\PRum 102'), [0, 'LEADER', 8, 'Text', 3, 'S', 71, 1, 10, 7, 20, 6, 30, 0, 10, 8.5, 20, 7, 30, 0], text(8.7, 7.2, 0.25, 1, 'Ny innervägg\\Pmed ljudklass B')), 0, 'EOF'].flat(9).join('\n');
    }

    // ---- a test as a scene ----
    /**
     * The source of a test file with a stop for each picture in the test chosen. @param {string} source @param {any} scene
     * @returns {string}
     */
    function cut(source, scene) {
      const starts = Array.from(source.matchAll(/^ {2}test\(/gm), (m) => m.index); const part = scene.take[1];
      const i = starts.findIndex((at) => source.slice(at, source.indexOf('\n', at)).includes(part));
      if (i < 0) throw new Error(`no test "${part}" in ${scene.take[0]}.test.js`);
      const from = starts[i]; const to = i + 1 < starts.length ? starts[i + 1] : source.length; let body = source.slice(from, to);
      (scene.at || [['klar']]).forEach(([label, text, code], n) => {
        const stop = `${code || ''} await globalThis.DATASPATIUM_SCENE_STOP(${n}, ${JSON.stringify(label)});\n`; let at;
        if (text) { at = body.indexOf(text); if (at < 0) throw new Error(`no line with "${text}" in the test`); } else {
          const ends = Array.from(body.matchAll(/^ {4,8}\} finally/gm), (m) => m.index); at = ends.length ? ends[ends.length - 1] : body.lastIndexOf("return 'ok'");
          // The answer just before the cleaning up is given after the picture.
          const answer = /\n[ \t]*return 'ok';\s*$/.exec(body.slice(0, at)); if (ends.length && answer) at = answer.index + 1;
          if (at < 0) at = body.lastIndexOf('});');
        }
        const line = body.lastIndexOf('\n', at) + 1; body = body.slice(0, line) + stop + body.slice(line);
      });
      return (source.slice(0, from) + body + source.slice(to)).replace(/D\.require\('tests\/harness'\)/g, 'globalThis.DATASPATIUM_SCENE_HARNESS');
    }

    /** Runs a scene; the driver follows `state`. @param {string} name @param {string} [source] of the test file that `take` names */
    async function run(name, source) {
      const scene = SCENES.find((x) => x.name === name); state.scene = name; state.done = false;
      try {
        if (!scene) throw new Error('no scene ' + name);
        D.require('ui/components');
        await D.require('platform/tier').set(3);
        if (scene.run) await scene.run(); else {
          /** @type {Array<[string, Function]>} */ const tests = [];
          const G = /** @type {any} */ (globalThis);
          G.DATASPATIUM_SCENE_HARNESS = Object.assign({}, harness, { test: (n, fn) => tests.push([n, fn]) });
          G.DATASPATIUM_SCENE_STOP = async (n, label) => { await shot(label, { show: ((scene.at || [])[n] || [])[3] || scene.show }); if (n === (scene.at || [0]).length - 1) throw ENOUGH; };
          (0, eval)(cut(String(source), scene)); // eslint-disable-line no-eval -- the test file of this repository, as the test page loads it
          const plain = scene.take[1].replace(/\\'/g, "'");
          for (const part of (scene.first || []).concat(plain)) { const t = tests.find(([n]) => n.includes(part)); if (!t) throw new Error('no test ' + part); state.step = part; await t[1](harness.assert); }
        }
      } catch (err) { if (err !== ENOUGH) { state.errors.push(say(err)); await shot('fel'); } }
      state.done = true;
    }

    // ---- what is measured in a picture ----
    return {
      s, list: () => SCENES.map((x) => ({ name: x.name, widths: x.widths || [], covered: x.covered || null, finger: !!x.finger, file: x.take ? x.take[0] + '.test.js' : null })), SCENES, cut, run, ready, audit: () => D.require('tests/screen-audit').audit(),
      page: () => state.picture && state.picture.page,
      state: () => ({ scene: state.scene, picture: state.picture && state.picture.label, page: !!(state.picture && state.picture.page), step: state.step, errors: state.errors, done: state.done }), next: () => go(),
    };
  });
  D.require('tests/census-scenes');
  /** @type {any} */ (globalThis).DATASPATIUM_SCENES = D.require('tests/scenes');
})();

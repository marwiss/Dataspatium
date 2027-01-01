// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through Exportera: every format of a table, a model, a plan, a map layer, a graph, pictures and issues, chosen in the list
 * and downloaded with the button, the choices that are to stay when another is changed, the saved charts and the dashboards, and the templates
 * of Dokument. Own test data; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); D.require('tests/harness').restores('dataspatium.document.template', 'dataspatium.export.formats');
  const { t } = D.require('ui/base');
  const { walk, take, waitFor, wait } = D.require('tests/gang');
  const w = walk(test, 'exportera'); const { step, end } = w; const charts = /** @type {string[]} */ ([]); const docs = /** @type {string[]} */ ([]);
  /** Formats that start R or Python, or ask for them: tried in the runs that have them. */
  const ENGINES = new Set(['parquet', 'sav', 'dta', 'rds', 'model-glb-elements', 'model-obj', 'model-drawings-bonsai', 'model-bip', 'model-trafikverket', 'model-ifcxml', 'model-ifcjson', 'model-view-reference', 'model-view-transfer']);
  /** Taken in and seen in the list. @param {any} g */
  async function has(g, /** @type {string|Uint8Array} */ bytes, /** @type {string} */ file, /** @type {string} */ title, /** @type {any} */ options = {}) { const d = await take(bytes, file, options, title); w.at.made.push(d.id); await waitFor(() => g.shell.store.get().datasets.some((/** @type {any} */ x) => x.id === d.id), 10000, title); return d; }
  const formats = (/** @type {any} */ g) => { const s = Array.from(g.root.querySelectorAll('.dm-center dm-select')).find((/** @type {any} */ x) => x.getAttribute('label') === t('export.format')); return s ? s.options : []; };
  const pick = async (/** @type {any} */ g, /** @type {string} */ id) => { for (const x of /** @type {any} */ (document.querySelectorAll('[data-format-more]'))) x.open = true; const s = await waitFor(() => g.seen('.dm-center dm-select').find((/** @type {any} */ x) => x.getAttribute('label') === t('export.format')), 15000, 'the list of formats'); await g.choose(t('export.format'), s.options.find((/** @type {any} */ o) => o.value === id).label); await wait(150); };
  const go = (/** @type {any} */ g) => g.press(t('export.run'), { inside: '.dm-center' });
  const messages = (/** @type {any} */ g) => g.seen('.dm-toast').map((/** @type {any} */ x) => x.textContent.replace(/\s+/g, ' ').trim());
  const tab = async (/** @type {any} */ g, /** @type {string} */ name) => { await g.press(name, { inside: '.dm-center' }); await wait(500); };
  /** Every format of a dataset that can be chosen, each downloaded; what came and what was said. @param {any} g @param {any} ds */
  async function every(g, ds) {
    await g.show(ds, 'exportera'); await waitFor(() => formats(g).length, 30000, 'the formats'); await wait(1200); const list = formats(g); const wrong = [];
    g.say(`${list.length} formats: ${list.map((/** @type {any} */ o) => `${o.value}${o.disabled ? ' (off: ' + o.label + ')' : ''}`).join(', ')}`);
    for (const o of list) {
      if (o.disabled || ENGINES.has(o.value) || /: (kräver|finns bara)/.test(o.label)) continue; for (const x of g.seen('.dm-toast button')) if (/Stäng|Close/.test(x.getAttribute('aria-label') || '')) x.click();
      await pick(g, o.value); const n = g.saved.length; const t0 = performance.now(); await go(g); let bad = '';
      try { await waitFor(() => g.saved.length > n || g.top() || (bad = messages(g).find((/** @type {string} */ m) => /gick fel|kunde inte|kräver|saknar|finns inte/i.test(m)) || ''), 60000, 'a file'); } catch (_e) { bad = 'NOTHING in 60 s'; }
      if (g.top()) { g.say(`${o.value} asks: ${g.read()}`); g.top().close(); await wait(200); continue; }
      const f = g.saved.length > n ? g.saved[g.saved.length - 1] : null; const ms = Math.round(performance.now() - t0); g.say(`${o.value}: ${f ? `${f.name}, ${f.blob.size} bytes` : 'NO FILE ' + bad} in ${ms} ms; notes: ${g.read('.dm-center p')}`);
      if (!f || !f.blob.size) wrong.push(`${o.value}: ${bad}`);
    }
    return wrong;
  }

  step('Utan datamängder valda, och de tre flikarna', async (assert, g) => {
    await g.mode('exportera'); await wait(800); g.shell.store.set({ selectedId: null }); await wait(300); g.say('nothing chosen: ' + g.read() + ' || ' + g.names('.dm-center').join(' | '));
    for (const x of ['charts', 'documents', 'data']) { await tab(g, t('doc.tab.' + x)); await wait(900); g.say(`${x}: ${g.read().slice(0, 700)} || right: ${g.read('.dm-right').slice(0, 300)}`); } assert.ok(true); return 'ok';
  });
  const ODD = 'Rum nr;Area m²;Byggår;Anmärkning;=summa\n001;12,5;1985;"Rad ett\nRad två; med ""citat""";-5\n002;;1990;=1+1;ja\n003;1234567,25;;Å|Ä|Ö <b>&;nej\n';
  step('En tabell: alla format, och filerna lästa igen', async (assert, g) => {
    const ds = await has(g, ODD, 'rum.csv', 'Rum: våning 2/3'); const wrong = await every(g, ds); const datasets = D.require('data/datasets'); const was = await datasets.allRows(ds.id); const cols = (await datasets.columns(ds.id)).map((/** @type {any} */ c) => c.name);
    for (const id of ['csv', 'xlsx', 'ods', 'json', 'xml', 'sqlite', 'datapackage']) {
      const f = g.saved.find((/** @type {any} */ x) => x.name.endsWith({ datapackage: '.zip' }[id] || '.' + id)); if (!f) { wrong.push(id + ': no file to read'); continue; }
      try { const back = await D.require('io/import').run(new File([f.blob], f.name), {}, null, 'Åter ' + id); w.at.made.push(back.id); const rows = await datasets.allRows(back.id); const names = (await datasets.columns(back.id)).map((/** @type {any} */ c) => c.name); const same = JSON.stringify(rows) === JSON.stringify(was) && JSON.stringify(names) === JSON.stringify(cols); g.say(`${id} read again: ${same ? 'the same' : `DIFFERENT ${JSON.stringify(names)} ${JSON.stringify(rows)}`}`); } catch (err) { wrong.push(`${id} read again: ${/** @type {any} */ (err).message}`); }
    }
    g.say('it was: ' + JSON.stringify(cols) + ' ' + JSON.stringify(was)); assert.deepEqual(wrong, []); return 'ok';
  }, 400000);
  const chosen = (/** @type {any} */ g, /** @type {string} */ label) => { const s = Array.from(g.root.querySelectorAll('.dm-center dm-select')).find((/** @type {any} */ x) => x.getAttribute('label') === label); return s ? s.value : ''; };
  step('Formatet man valde sist står kvar för varje slag av data (E3)', async (assert, g) => {
    localStorage.removeItem('dataspatium.export.formats'); const a = await has(g, 'a;b\n1;2\n', 'a.csv', 'Första'); const b = await has(g, 'a;b\n3;4\n', 'b.csv', 'Andra'); const m = await has(g, D.require('tests/fixtures/drawing-house').ifcText({}), 'hus.ifc', 'Huset');
    const at = async (/** @type {any} */ d) => { await g.show(d, 'exportera'); await waitFor(() => formats(g).length, 30000, 'the formats'); await wait(900); return chosen(g, t('export.format')); };
    assert.equal(await at(a), 'xlsx', 'the first time'); await pick(g, 'csv'); const n = g.saved.length; await go(g); await g.file(n);
    assert.equal(await at(m), 'model-original', 'a model has its own'); await pick(g, 'model-properties'); const k = g.saved.length; await go(g); await g.file(k, 60000);
    assert.equal(await at(b), 'csv', 'another table'); assert.equal(await at(m), 'model-properties', 'the model again');
    // A mode made anew reads what the browser keeps; a format that is not there gives the kind's own.
    const used = D.require('ui/share/format-used'); assert.equal(used.get('table'), 'csv'); used.set('table', 'nothing-such'); assert.equal(await at(a), 'xlsx', 'a format that is no more'); localStorage.setItem(used.KEY, 'not json'); assert.equal(used.get('table'), ''); localStorage.removeItem(used.KEY); return 'ok';
  }, 200000);
  step('Det filen förlorar står först och före trycket (E4)', async (assert, g) => {
    localStorage.removeItem('dataspatium.export.formats'); const names = Array.from({ length: 20 }, (_x, i) => 'k' + (i + 1)); const wide = await has(g, names.join(';') + '\n' + names.map((_x, i) => i).join(';') + '\n', 'bred.csv', 'Bred');
    await g.show(wide, 'exportera'); await waitFor(() => formats(g).length, 30000, 'the formats'); await wait(900); assert.ok(!g.seen('[data-export-losses]').length, 'an Excel file has it all'); assert.ok(!/GeoJSON/.test(g.read('.dm-center p')), 'nothing about maps');
    await pick(g, 'pdf'); const words = t('export.pdf.columns', { n: 14, all: '20' }); const line = await waitFor(() => g.seen('[data-export-left]')[0], 20000, 'what the PDF leaves out'); assert.equal(line.textContent.trim(), words); assert.ok(line.querySelector('svg'), 'with its mark');
    const personal = g.seen('[data-export-personal]')[0]; const run = g.seen('.dm-center [data-export-run]')[0]; const before = (/** @type {any} */ x, /** @type {any} */ y) => !!(x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING); assert.ok(before(line, personal) && before(personal, run), 'the loss, the personal data, the button');
    const n = g.saved.length; await go(g); await g.file(n, 60000); await wait(300); assert.equal(g.seen('[data-export-said]').length, 0, 'not said again under the button');
    const places = await has(g, 'namn;lat;lon\nUmeå;63,82;20,26\nUtan;;\nLund;55,7;13,19\n', 'platser.csv', 'Platser'); await g.show(places, 'exportera'); await waitFor(() => formats(g).some((/** @type {any} */ o) => o.value === 'kml'), 30000, 'the map formats'); await pick(g, 'kml');
    const left = await waitFor(() => g.seen('[data-export-left]')[0], 20000, 'what the KML leaves out'); assert.equal(left.textContent.trim(), t('export.note.places', { n: 1 })); await pick(g, 'geojson'); await wait(600); assert.equal(g.seen('[data-export-left]').length, 0, 'GeoJSON has every row');
    const io = D.require('io/export'); assert.equal(await io.withoutPlace(places.id, null), 1); const rows = (await (await D.require('data/datasets').ensureOpen(places.id)).engine.exec('select rowid, namn from data order by rowid'))[0].values; assert.equal(await io.withoutPlace(places.id, [Number(rows[0][0])]), 0, 'of the part only'); return 'ok';
  }, 200000);
  step('En tabell med bara rubriker', async (assert, g) => { const ds = await has(g, 'a;b\n', 'tom.csv', 'Tom'); assert.equal(ds.rowCount, 0); assert.deepEqual(await every(g, ds), []); return 'ok'; }, 200000);
  step('En modell: alla format utan R och Python', async (assert, g) => { const ds = await has(g, D.require('tests/fixtures/drawing-house').ifcText({}), 'hus.ifc', 'Kvarnen'); // The house stands on no map and has no control plan: these three say so in the list, before the press (E6).
    const needs = { 'model-cityjson': 'placed', 'model-byggnad': 'placed', 'model-control-plan': 'planned' }; const says = (/** @type {string} */ id) => (formats(g).find((/** @type {any} */ o) => o.value === id) || { label: '' }).label;
    await g.show(ds, 'exportera'); await waitFor(() => says('model-cityjson').endsWith(': ' + t('export.needs.placed')), 30000, 'what the model lacks'); for (const [id, need] of Object.entries(needs)) assert.ok(says(id).endsWith(': ' + t('export.needs.' + need)), id + ' says what it needs: ' + says(id));
    assert.deepEqual(await every(g, ds), [], 'every format that can be pressed gives a file'); return 'ok';
  }, 900000);
  step('En detaljplan: alla format', async (assert, g) => {
    await D.ensure(['recipes', 'bearbeta', 'raster', 'plan', 'export', 'import']); const sheet = D.require('tests/fixtures/plan-sheet'); const poly = (/** @type {number[]} */ ...b) => ({ type: 'Polygon', coordinates: [sheet.ring(.../** @type {[number, number, number, number]} */ (b)).map((/** @type {number[]} */ [e, n]) => sheet.lonLat(e, n))] });
    const edit = D.require('data/plan-edit'); const ds = await D.require('data/plan-new').createDetailed({ name: 'Kvarteret Gången', kommunkod: '1880', beteckning: 'DP 2026:9', syfte: 'Bostäder' }); w.at.made.push(ds.id);
    await edit.addProvision(ds.id, { objekttyp: 'planomrade', geometry: poly(0, 0, 200, 150) }); await edit.addProvision(ds.id, { objekttyp: 'anvandning', geometry: poly(0, 0, 60, 150), entry: (await D.require('data/plan-catalog').common('anvandning'))[0] }); assert.deepEqual(await every(g, ds), []); return 'ok';
  }, 600000);
  step('Ett kartlager, en graf och bilder: alla format', async (assert, g) => {
    const f = (/** @type {any} */ geometry, /** @type {string} */ namn) => ({ type: 'Feature', properties: { namn, area: 1200 }, geometry }); const ring = [[20.26, 63.825], [20.262, 63.825], [20.262, 63.826], [20.26, 63.825]];
    const layer = await has(g, JSON.stringify({ type: 'FeatureCollection', features: [f({ type: 'Polygon', coordinates: [ring] }, 'Knappen'), f({ type: 'LineString', coordinates: ring.slice(0, 2) }, 'Stigen'), f(null, 'Utan plats')] }), 'kvarter.geojson', 'Kvarter');
    const graph = await has(g, JSON.stringify({ directed: false, multigraph: false, nodes: [{ id: 'a', namn: '=Norr' }, { id: 'b', namn: 'Syd' }], links: [{ source: 'a', target: 'b', langd: 2 }] }), 'linjer.json', 'Linjer');
    const c = document.createElement('canvas'); c.width = 160; c.height = 120; /** @type {any} */ (c.getContext('2d')).fillRect(0, 0, 80, 60); const png = new Uint8Array(await (/** @type {Blob} */ (await new Promise((resolve) => c.toBlob(resolve, 'image/png')))).arrayBuffer()); const pictures = await has(g, png, 'huset.png', 'Bilder');
    const wrong = []; for (const d of [layer, graph, pictures]) wrong.push(...await every(g, d)); assert.deepEqual(wrong, []); return 'ok';
  }, 600000);

  step('Namnet man skrev står kvar när formatet byts', async (assert, g) => {
    const ds = await has(g, 'ort;antal\nLund;1\nUmeå;2\n', 'n.csv', 'Orter'); await g.show(ds, 'exportera'); await pick(g, 'xlsx'); await g.write(t('export.filename'), 'Till Anna.xlsx'); await pick(g, 'csv'); const n = g.saved.length; await go(g); assert.equal((await g.file(n)).name, 'Till Anna.csv');
    await g.write(t('export.filename'), ''); await pick(g, 'json'); const m = g.saved.length; await go(g); assert.equal((await g.file(m)).name, 'Orter.json', 'no name typed: the dataset\'s'); return 'ok';
  });
  step('Hela datamängden står kvar när formatet byts', async (assert, g) => {
    const ds = await has(g, 'ort;antal\nLund;1\nUmeå;2\nBoden;3\n', 'o.csv', 'Tre orter'); D.require('data/selection').set({ datasetId: ds.id, rowids: [1], label: 'ett' });
    try {
      await g.show(ds, 'exportera'); await pick(g, 'csv'); await g.choose(t('export.scope'), t('export.scope.all')); await pick(g, 'json'); const n = g.saved.length; await go(g); assert.equal(JSON.parse(await (await g.file(n)).blob.text()).length, 3, 'all the rows, as was chosen');
    } finally { D.require('data/selection').clear(); } return 'ok';
  });
  step('Formatet byts medan filen görs: filen är den som begärdes', async (assert, g) => {
    const ds = await has(g, 'ort;telefon\nLund;070-1234567\nUmeå;070-7654321\n', 'f.csv', 'Telefoner'); await g.show(ds, 'exportera'); await pick(g, 'csv'); const note = D.require('ui/share/personal-note'); const real = note.transform; let open = () => {}; const held = new Promise((resolve) => { open = () => resolve(null); });
    note.transform = async () => { await held; return null; }; const n = g.saved.length; try { await go(g); await pick(g, 'json'); open(); const f = await g.file(n); assert.ok(/\.csv$/.test(f.name), f.name); assert.ok(/^\ufeff?ort;telefon/.test(await f.blob.text()), 'CSV in the file named CSV: ' + (await f.blob.text()).slice(0, 60)); } finally { note.transform = real; } return 'ok';
  });
  step('Avbryt finns kvar när man har tittat på ett annat format medan ritningarna görs', async (assert, g) => {
    const ds = await has(g, D.require('tests/fixtures/ifc').ifcText({ walls: 2 }), 'a.ifc', 'Huset A'); await g.show(ds, 'exportera'); await waitFor(() => formats(g).length, 30000, 'the formats'); await wait(800); await pick(g, 'model-drawings'); const exporter = D.require('io/export'); const real = exporter.exportDataset; let made = 0;
    exporter.exportDataset = (/** @type {any} */ _id, /** @type {any} */ _f, /** @type {any} */ o) => { made++; return new Promise((_ok, no) => o.signal.addEventListener('abort', () => no(Object.assign(new Error('Avbrutet'), { name: 'AbortError' })))); };
    const stop = () => { const b = g.seen('[data-export-cancel]')[0]; return b && !b.hidden ? b : null; };
    try { await go(g); await waitFor(() => made === 1 && stop(), 10000, 'Avbryt'); await pick(g, 'model-original'); assert.ok(!stop(), 'not with the other format'); await pick(g, 'model-drawings'); assert.ok(stop(), 'Avbryt is there again'); assert.equal(g.seen('[data-course="export"]')[0].loading, true, 'and the button waits'); await g.press(t('common.cancel'), { inside: '.dm-center' }); await waitFor(() => !stop() && !g.seen('[data-course="export"]')[0].loading, 5000, 'let go'); assert.equal(made, 1); } finally { exporter.exportDataset = real; } return 'ok';
  });

  const chart = async (/** @type {any} */ ds, /** @type {string} */ name) => { const [store, builder] = await D.ensure(['draw'], () => [D.require('viz/charts'), D.require('viz/vega-builder')]); const c = store.create('vega', ds, name); c.vega.state = builder.defaultState('bar', await D.require('data/datasets').columns(ds.id)); const saved = await store.save(c); charts.push(saved.id); return saved; };
  step('Diagram: fyra format, alla i en presentation, en per grupp', async (assert, g) => {
    const ds = await has(g, 'ort;antal\nLund;1\nUmeå;2\n', 'd.csv', 'Antal per ort'); await chart(ds, 'Orterna'); await g.show(ds, 'exportera'); await tab(g, t('doc.tab.charts')); await g.says('Orterna', '.dm-center'); g.say('the tab: ' + g.read() + ' || right: ' + g.read('.dm-right')); assert.ok(!/R-diagram exporteras från/.test(g.read('.dm-right') + D.t('export.charts.help')), 'no word of R charts elsewhere, as they are exported here');
    for (const f of ['PNG', 'SVG', 'PDF', t('viz.export.pptx')]) { await g.press(t('viz.export'), { inside: '.dm-center' }); await waitFor(() => g.top(), 15000, 'the dialog'); await g.choose(t('viz.export.format'), f); const n = g.saved.length; await g.press(t('common.download'), { inside: 'dialog[open]' }); const got = await g.file(n, 60000); g.say(`${f}: ${got.name}, ${got.blob.size}`); }
    const n = g.saved.length; await g.press(t('viz.export.pptx.all')); g.say('all: ' + (await g.file(n, 60000)).name); await g.press(t('viz.batch'), { inside: '.dm-center' }); await waitFor(() => g.top(), 15000, 'the dialog'); g.say('batch: ' + g.read()); const m = g.saved.length; await g.press(t('viz.batch.run'), { inside: 'dialog[open]' }); g.say('batch: ' + (await g.file(m, 60000)).name + '; ' + g.read('.dm-toast')); return 'ok';
  }, 300000);
  step('Diagram: en tabell med bara tal säger vad som fattas i batch', async (assert, g) => {
    const ds = await has(g, 'a;b\n1,5;2,5\n3,5;4,5\n', 'tal.csv', 'Bara tal'); await chart(ds, 'Talen'); await g.show(ds, 'exportera'); await tab(g, t('doc.tab.charts')); const row = () => g.seen('.dm-center .dm-list-item').find((/** @type {any} */ x) => x.textContent.includes('Talen')); await waitFor(row, 10000, 'the chart'); await g.reach(() => Array.from(row().querySelectorAll('button')).pop()); await waitFor(() => g.top(), 15000, 'the dialog'); await g.press(t('viz.batch.run'), { inside: 'dialog[open]' });
    await wait(400); g.say('said: ' + g.read('.dm-toast')); assert.ok(g.read('.dm-toast').includes(t('viz.batch.column')), 'the column is named: ' + g.read('.dm-toast')); g.top()?.close(); await tab(g, t('doc.tab.documents')); await waitFor(() => g.names('.dm-center').includes(t('doc.batch')), 20000, 'Dokument'); const before = messages(g).length; await g.press(t('doc.batch')); await waitFor(() => g.top(), 15000, 'the dialog'); await g.press(t('viz.batch.run'), { inside: 'dialog[open]' }); await wait(500);
    assert.ok(g.top() || messages(g).length > before, 'something is said when no column can group'); assert.ok(g.read('.dm-toast').includes(t('viz.batch.column'))); return 'ok';
  }, 200000);
  step('Diagram: datamängden borttagen', async (assert, g) => {
    const ds = await has(g, 'ort;antal\nLund;1\n', 'b.csv', 'Tas bort'); await chart(ds, 'Föräldralöst'); await D.require('data/datasets').remove(ds.id); await g.mode('exportera'); await tab(g, t('doc.tab.charts')); const row = () => g.seen('.dm-center .dm-list-item').find((/** @type {any} */ x) => x.textContent.includes('Föräldralöst')); await waitFor(row, 10000, 'the chart'); await g.reach(() => row().querySelector('button')); await waitFor(() => g.top(), 15000, 'the dialog'); await g.press(t('common.download'), { inside: 'dialog[open]' }); await wait(2500); g.say('without its data: ' + g.read('.dm-toast') + ' files ' + g.saved.length); assert.ok(true); return 'ok';
  });
  step('Dashboards: HTML och PowerPoint', async (assert, g) => {
    const dash = await D.ensure(['draw'], () => D.require('viz/dashboards')); const made = await dash.save(Object.assign(dash.create('Läget'), { items: charts.slice(0, 1).map((id) => ({ chartId: id, span: 1 })) }));
    try { await g.mode('exportera'); await tab(g, t('doc.tab.charts')); await g.says('Läget', '.dm-center'); for (const x of ['dash.export.html', 'dash.export.pptx']) { const n = g.saved.length; await g.press(t(x), { inside: '.dm-center' }); const f = await g.file(n, 60000); g.say(`${x}: ${f.name}, ${f.blob.size}`); } } finally { await dash.remove(made.id); } assert.ok(true); return 'ok';
  }, 200000);

  /** Dokument with a table and the template text. */
  const dokument = async (/** @type {any} */ g, /** @type {any} */ ds, /** @type {string|RegExp} */ template) => { await g.show(ds, 'exportera'); await tab(g, t('doc.tab.documents')); await waitFor(() => g.names('.dm-center').includes(t('doc.create')), 30000, 'Dokument'); await g.choose(t('doc.template'), template); await wait(300); if (g.top()) { await g.press(t('doc.discard.ok'), { inside: 'dialog[open]' }); await wait(300); } await wait(1200); };
  /** The template's text beside the document. */ const mall = async (/** @type {any} */ g) => { if (!g.seen('.dm-doc-editor').length) { await g.press(t('doc.edit')); await wait(300); } };
  const make = async (/** @type {any} */ g, /** @type {string} */ format) => { await g.choose(t('doc.format'), new RegExp('^' + format)); const n = g.saved.length; await g.press(t('doc.create')); await waitFor(() => g.saved.length > n || g.top(), 60000, 'the document; ' + g.read('.dm-toast')); return g.saved.length > n ? g.saved[g.saved.length - 1] : null; };
  step('Dokument: de inbyggda mallarna och de fem formaten', async (assert, g) => {
    localStorage.removeItem('dataspatium.export.formats'); const ds = await has(g, ODD, 'dok.csv', 'Rummen'); await dokument(g, ds, /^Rapport om/); assert.equal(chosen(g, t('doc.format')), 'docx', 'Word the first time'); for (const f of ['HTML', 'Word', 'PDF', 'Markdown', 'LaTeX']) { const got = await make(g, f); g.say(`${f}: ${got ? got.name + ', ' + got.blob.size : 'asks ' + g.read()}`); assert.ok(got && got.blob.size > 200, f); }
    assert.equal(D.require('ui/share/format-used').get('from-template'), 'tex', 'the latest is remembered');
    const list = (await g.field(t('doc.template'))).options.map((/** @type {any} */ o) => o.label); g.say('templates: ' + list.join(' | ')); for (const x of list.slice(1)) { await dokument(g, ds, x); g.say(`${x}: ${g.read('.dm-doc-preview').slice(0, 260)}`); } return `${list.length} templates`;
  }, 400000);
  step('Dokument: ett utkast finns kvar när man har varit i ett annat läge', async (assert, g) => {
    const ds = await has(g, 'ort;antal\nLund;1\n', 'u.csv', 'Utkast'); await dokument(g, ds, /^Rapport om/); await mall(g); await g.write(t('doc.body'), '# Mitt brev\n\nSkrivet för hand.\n'); await wait(300); await g.mode('hantera'); await wait(500); await g.mode('exportera'); await tab(g, t('doc.tab.documents')); await waitFor(() => g.names('.dm-center').includes(t('doc.create')), 30000, 'Dokument'); await wait(600);
    const f = await g.field(t('doc.body')); assert.ok(String(f.value).includes('Skrivet för hand'), 'the text is still there: ' + String(f.value).slice(0, 80)); return 'ok';
  });
  step('Dokument: en tagg som inte finns och en filterrad som inte går att läsa sägs', async (assert, g) => {
    const ds = await has(g, 'ort;Area m²\nLund;1\nUmeå;20\n', 't.csv', 'Taggar'); await dokument(g, ds, /^Rapport om/); await mall(g); await g.write(t('doc.body'), '# {{datamangd}}\n\nAntal: {{antal}}.\n'); await wait(900); assert.ok(await make(g, 'HTML')); await wait(300); assert.ok(g.read('.dm-toast').includes('{{antal}}'), 'the empty place is told of: ' + g.read('.dm-toast'));
    const made = async (/** @type {string} */ body) => { await g.write(t('doc.body'), body); await wait(900); return (await (await make(g, 'HTML')).blob.text()).replace(/^[\s\S]*<main/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); };
    const some = await made('# T\n\n{{#tabell}}filter: Area m² > 10{{/tabell}}\n'); assert.ok(some.includes('Umeå') && !some.includes('Lund'), 'a column with a space filters: ' + some); const wrong = await made('# T\n\n{{#tabell}}filter: Yta > 10{{/tabell}}\n'); assert.ok(!wrong.includes('Lund') && wrong.includes('Yta'), 'a filter that cannot be used gives no table of everything: ' + wrong);
    const few = await made('# T\n\n{{#tabell}}filter: Area m² mer än 10{{/tabell}}\n'); assert.ok(!few.includes('Lund'), 'nor one that cannot be read: ' + few); await wait(300); const said = messages(g).filter((/** @type {string} */ x) => x.includes('filtret')); assert.equal(said.length, 1, 'only the last document is told of, so that Skapa dokument stays free: ' + said.join(' // ')); return 'ok';
  });
  step('Dokument: ett lodstreck och en radbrytning i ett värde håller tabellens kolumner', async (assert, g) => {
    const ds = await has(g, 'ort;antal\n"Lund | Malmö\nHelsingborg";7\n', 'l.csv', 'Lodstreck'); await dokument(g, ds, /^Rapport om/); await mall(g); await g.write(t('doc.body'), '# T\n\n| Ort | Antal |\n| --- | --- |\n{{#rader}}\n| {{ort}} | {{antal}} |\n{{/rader}}\n'); await wait(900); const html = await (await make(g, 'HTML')).blob.text(); const cells = Array.from(new DOMParser().parseFromString(html, 'text/html').querySelectorAll('tbody td'), (x) => /** @type {any} */ (x.textContent)); assert.deepEqual(cells, ['Lund | Malmö Helsingborg', '7']); return 'ok';
  });
  step('Dokument: mallarna som passar står först, och de andra säger vad de kräver men går att välja (E2)', async (assert, g) => {
    const ds = await has(g, 'rum;area\nKök;12\nHall;6\n', 'e2.csv', 'Rummen'); const sel = () => g.seen('.dm-doc-head dm-select')[0]; const under = (/** @type {string} */ name) => Array.from(sel().querySelectorAll('optgroup')).filter((/** @type {any} */ x) => x.label === name).flatMap((/** @type {any} */ x) => Array.from(x.children, (/** @type {any} */ o) => ({ value: o.value, label: o.textContent, disabled: o.disabled }))); const other = t('doc.group.other');
    await dokument(g, ds, /^Rapport/); await waitFor(() => under(other).length, 15000, 'the two headings'); assert.deepEqual(under(t('doc.group.fits', { name: 'Rummen' })).filter((/** @type {any} */ o) => o.value.startsWith('builtin-')).map((/** @type {any} */ o) => o.value), ['builtin-rapport', 'builtin-kodbok', 'builtin-grupp'], 'what a table fills');
    assert.ok(under(other).length >= 10 && under(other).every((/** @type {any} */ o) => !o.disabled && o.label.includes(': ')), JSON.stringify(under(other))); assert.equal(under(other).find((/** @type {any} */ o) => o.value === 'builtin-materialpass').label, `${t('doc.builtin.materialpass.name')}: ${t('doc.needs.model')}`); assert.deepEqual(Array.from(sel().querySelectorAll('optgroup'), (/** @type {any} */ x) => x.label), [t('doc.group.fits', { name: 'Rummen' }), other]);
    sel().value = 'builtin-materialpass'; sel().dispatchEvent(new Event('change', { bubbles: true })); await waitFor(() => g.read('.dm-doc-preview').includes(t('passport.err.model')), 15000, 'chosen all the same, with the reason'); assert.equal(sel().value, 'builtin-materialpass');
    const house = await has(g, D.require('tests/fixtures/ifc').ifcText({ walls: 2 }), 'e2.ifc', 'Huset P'); g.shell.store.set({ selectedId: house.id }); await waitFor(() => under(t('doc.group.fits', { name: 'Huset P' })).some((/** @type {any} */ o) => o.value === 'builtin-materialpass'), 15000, 'a model fills it');
    assert.equal(sel().value, 'builtin-materialpass', 'still the one chosen'); assert.ok(under(other).some((/** @type {any} */ o) => o.label.endsWith(t('doc.needs.plan'))), 'it has no control plan'); return 'ok';
  }, 120000);
  step('Modellens format som kräver en plats eller en kontrollplan säger det i listan, med vägen dit (E6)', async (assert, g) => {
    const text = D.require('tests/fixtures/drawing-house'); const ds = await has(g, text.ifcText({}), 'e6.ifc', 'Huset utan plats'); await g.show(ds, 'exportera'); await tab(g, t('doc.tab.data')); const of = (/** @type {string} */ id) => formats(g).find((/** @type {any} */ o) => o.value === id); const line = () => g.seen('[data-export-lacks]')[0]; const run = () => g.seen('[data-export-run] button')[0];
    await waitFor(() => (of('model-cityjson') || { label: '' }).label.endsWith(': ' + t('export.needs.placed')), 30000, 'what CityJSON needs'); assert.ok(of('model-byggnad').label.endsWith(': ' + t('export.needs.placed')) && of('model-control-plan').label.endsWith(': ' + t('export.needs.planned')), 'the other two'); assert.ok(!line() && !run().disabled, 'nothing under the format it opens on');
    await pick(g, 'model-control-plan'); await waitFor(() => line() && line().textContent.includes(t('export.lacks.planned')), 5000, 'the line'); assert.ok(run().disabled, 'nothing to press that fails'); await g.press(t('export.lacks.planned.go'), { inside: '.dm-center' }); await waitFor(() => g.shell.store.get().mode === 'kontrollera', 15000, 'Kontrollera'); await waitFor(() => g.read('.dm-center').includes(t('controlplan.title')), 15000, 'the card');
    await D.require('data/control-plan').add(ds.id, { title: 'Tätskikt', requirement: 'Enligt BBR', kind: 'check' }); await wait(500); await g.mode('exportera'); await waitFor(() => of('model-control-plan') && of('model-control-plan').label === t('export.format.model-control-plan'), 15000, 'it has a plan now'); await pick(g, 'model-control-plan'); assert.ok(!line() && !run().disabled);
    await pick(g, 'model-cityjson'); await waitFor(() => line(), 5000, 'the line'); assert.ok(line().textContent.includes(t('export.lacks.placed')) && run().disabled); await g.press(t('place.button'), { inside: '.dm-center' }); await waitFor(() => g.shell.store.get().mode === 'rita', 30000, 'Rita');
    const placed = await has(g, text.ifcText({ map: [674000, 6580000] }), 'e6b.ifc', 'Huset med plats'); await g.show(placed, 'exportera'); await waitFor(() => of('model-cityjson') && of('model-control-plan').label.endsWith(t('export.needs.planned')), 30000, 'the facts'); assert.equal(of('model-cityjson').label, t('export.format.model-cityjson'), 'on the map'); return 'ok';
  }, 200000);
  step('En modell med en plats men utan höjd säger det före trycket, och Ange höjden leder till formuläret (E6)', async (assert, g) => {
    const text = D.require('tests/fixtures/drawing-house'); const of = (/** @type {string} */ id) => formats(g).find((/** @type {any} */ o) => o.value === id) || { label: '' }; const line = () => g.seen('[data-export-lacks]')[0]; const run = () => g.seen('[data-export-run] button')[0];
    const bare = text.ifcText({ map: [674000, 6580000] }).replace(/(IFCMAPCONVERSION\([^)]*),0\.,\$,\$,\$\)/, (/** @type {string} */ _m, /** @type {string} */ a) => a + ',$,$,$,$)'); const site = text.ifcText({}).replace('.ELEMENT.,$,$,$,$,$)', '.ELEMENT.,(59,20,0),(18,4,0),$,$,$)'); assert.ok(/IFCMAPCONVERSION\([^)]*,\$,\$,\$,\$\)/.test(bare) && site.includes('(59,20,0)'), 'the two files');
    for (const [name, file] of [['Huset utan höjd', bare], ['Huset på latitud', site]]) {
      const ds = await has(g, file, name + '.ifc', name); await g.show(ds, 'exportera'); await tab(g, t('doc.tab.data')); await waitFor(() => of('model-control-plan').label.includes(': '), 30000, 'the facts');
      assert.ok(of('model-cityjson').label.includes(': ') && of('model-byggnad').label.includes(': '), name + ' is said to lack something: ' + of('model-cityjson').label); assert.ok(of('model-cityjson').label.endsWith(': ' + t('export.needs.raised')), of('model-cityjson').label);
      await pick(g, 'model-cityjson'); await waitFor(() => line() && line().textContent.includes(t('export.lacks.raised')), 5000, 'the line'); assert.ok(run().disabled, 'nothing to press that fails'); await g.press(t('export.lacks.raised.go'), { inside: '.dm-center' });
      const height = await waitFor(() => g.seen('[data-place-map-field="height"]')[0], 60000, 'the form with the height'); assert.equal(g.shell.store.get().mode, 'rita'); await waitFor(() => g.seen('[data-place-map-field="eastings"]')[0].value, 30000, 'the place it has'); assert.equal(String(g.seen('[data-place-map-field="height"]')[0].value), '', 'no height is made up: ' + height.value);
    }
    return 'ok';
  }, 240000);
  step('Dokument: en egen kopia av en kontrollplan är kvar en kontrollplan, också som fil', async (assert, g) => {
    const documents = await D.ensure(['documents'], () => D.require('docgen/documents')); const ds = await has(g, D.require('tests/fixtures/ifc').ifcText({ walls: 2 }), 'kp.ifc', 'Huset K'); const name = t('doc.builtin.kp.kalmar.name'); await dokument(g, ds, new RegExp('^' + name.replace(/[()]/g, '\\$&'))); g.say('the built-in: ' + g.read('.dm-doc-preview').slice(0, 500));
    const was = g.read('.dm-doc-preview'); const n = (await documents.list()).length; await mall(g); await g.press(t('doc.save.copy')); await waitFor(async () => (await documents.list()).length > n, 10000, 'the copy'); const mine = (await documents.list()).filter((/** @type {any} */ x) => !x.builtin).pop(); docs.push(mine.id); await wait(1500); g.say('the copy: ' + g.read('.dm-doc-preview').slice(0, 500)); assert.equal(g.read('.dm-doc-preview'), was, 'the copy says what the built-in says');
    const file = await documents.importJson(documents.exportJson(mine)); docs.push(file.id); assert.equal(file.controlplan, true, 'and from a file'); return 'ok';
  }, 200000);
  step('Dokument: ja och nej i en grupps namn', async (assert, g) => {
    const ds = await has(g, 'ort;klar\nLund;ja\nUmeå;nej\n', 'j.csv', 'Klara'); const types = (await D.require('data/datasets').columns(ds.id)).map((/** @type {any} */ c) => c.type); g.say('types ' + types.join()); await dokument(g, ds, /^Sammanställning per/); await g.choose(t('doc.format'), /^HTML/); await g.press(t('doc.batch')); await waitFor(() => g.top(), 15000, 'the dialog'); await g.choose(t('viz.batch.column'), /^klar/); const n = g.saved.length; await g.press(t('viz.batch.run'), { inside: 'dialog[open]' }); const zip = await D.require('platform/storage/zip').readZip((await g.file(n, 60000)).blob); g.say('files: ' + Object.keys(zip).join(', '));
    const page = Object.keys(zip).find((x) => x.endsWith('.html')); const words = page ? new TextDecoder().decode(zip[page]) : ''; assert.ok(/Rader för (Ja|Nej)/.test(words) && !words.includes('{{'), 'the caption of the table names the group: ' + (/Rader för[^<]*/.exec(words) || [''])[0]);
    if (types[1] === 'boolean') assert.ok(Object.keys(zip).some((x) => x.includes(t('common.yes'))), Object.keys(zip).join(', ')); return Object.keys(zip).join(', ');
  }, 120000);
  test('gang exportera: charts and templates taken away', async () => { const store = await D.ensure(['draw', 'documents'], () => [D.require('viz/charts'), D.require('docgen/documents')]); for (const id of charts) await store[0].remove(id).catch(() => {}); for (const id of docs) await store[1].remove(id).catch(() => {}); return 'ok'; });
  end();
})();

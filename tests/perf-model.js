// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The heavy steps of a large model, measured on demand (tests/perf.html?part=model, ?walls= for another size): each step's time and
 * the browser's long tasks on the page while it runs (over 50 ms, which CLAUDE.md does not allow; Edge and Chrome only). What runs
 * in a worker shows as time without long tasks. Served over localhost, as the workflow does, each step also names the scripts that
 * held the page (the browser tells no names from file://). A step that fails is written and the rest go on. Nothing is enforced. On GitHub: a commit whose message has [perf-model], pushed to
 * prov/<branch>, runs it (.github/workflows/tests.yml), and then once more with ?trace=1, where tools/trace_layout.mjs follows the
 * steps of TRACED and says what held the page in each.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const model = D.require('data/model');
  const importer = D.require('io/import');
  const WALLS = Math.max(100, Number(new URLSearchParams(location.search).get('walls')) || 20000);
  const STOREYS = 10;
  const TRACE = new URLSearchParams(location.search).has('trace');
  const TRACED = ['model-ifcx-layers', 'öppna i Bearbeta', 'peka ut en vägg', 'fäll ut Struktur', 'peka ut en vägg med Struktur utfälld', 'en ändrad fil blir modellen', 'ångra',
    'öppna med fyra länkade', 'visa 2D med fyra länkade', 'byt till Plan 2 med fyra länkade', 'dölj en länkad fil', 'visa den igen'];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let id = '';
  const lines = [];
  /** @type {number[]} */ const long = [];
  const can = typeof PerformanceObserver === 'function' && (PerformanceObserver.supportedEntryTypes || []).includes('longtask');
  if (can) new PerformanceObserver((list) => { for (const e of list.getEntries()) long.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] });

  /** @type {Array<{ms: number, at: string}>} */ const held = [];
  if (typeof PerformanceObserver === 'function' && (PerformanceObserver.supportedEntryTypes || []).includes('long-animation-frame')) {
    new PerformanceObserver((list) => {
      for (const e of /** @type {any[]} */ (list.getEntries())) {
        // A frame that no script explains: how long before it was drawn, its callbacks, and its style, layout and painting.
        const scripts = (e.scripts || []).reduce((n, x) => n + x.duration, 0); if (e.duration >= 50 && scripts < e.duration / 2) held.push({ ms: Math.round(e.duration), at: `frame without a script: ${Math.round(scripts)} ms in scripts, ${Math.round((e.renderStart || e.startTime + e.duration) - e.startTime)} before drawing, ${e.renderStart ? Math.round((e.styleAndLayoutStart || e.renderStart) - e.renderStart) : 0} in callbacks, ${e.styleAndLayoutStart ? Math.round(e.startTime + e.duration - e.styleAndLayoutStart) : 0} in style, layout and painting` });
        for (const x of e.scripts || []) {
          const ms = Math.round(x.duration);
          if (ms >= 30) held.push({ ms, at: `${String(x.sourceURL || '').split('/').slice(-2).join('/')}:${x.sourceCharPosition} ${x.sourceFunctionName || ''} (${x.invoker || x.invokerType}${x.forcedStyleAndLayoutDuration > 10 ? ', layout ' + Math.round(x.forcedStyleAndLayoutDuration) : ''})` });
        }
      }
    }).observe({ type: 'long-animation-frame' });
  }
  /** @type {string[]} */ const failed = [];

  /** Tells the tracer that a step starts or stops, and waits until it has answered (two minutes at most). */
  async function traced(word, label) {
    if (!TRACE || !(TRACED.includes(label) || /^webben, .*(öppna|fäll ut|rita om|dölja|välja en del)/.test(label))) return;
    const count = () => Number(/** @type {any} */ (globalThis).dmTraced) || 0; const was = count(); const until = Date.now() + 120000;
    console.log(`DATASPATIUM-TRACE: ${word} ${label}`);
    while (count() === was && Date.now() < until) await wait(50);
  }
  /** The steps that are only timed: not in the run with the trace. */
  const timed = TRACE ? () => {} : test;

  /** One step: its time, and the long tasks from its start until the page has been quiet for a while. */
  async function step(label, work) {
    await wait(300);
    await traced('start', label);
    long.length = 0; held.length = 0;
    const t0 = performance.now();
    let out;
    try { out = await work(); } catch (err) { failed.push(`${label}: ${String((err && err.message) || err)}`); }
    const ms = Math.round(performance.now() - t0);
    await wait(300);
    await traced('stop', label);
    const sum = long.reduce((a, b) => a + b, 0);
    const top = long.slice().sort((a, b) => b - a).slice(0, 5).join(', ');
    lines.push(`${label} ${ms} ms, långa uppgifter: ${!can ? 'mäts inte här' : long.length ? `${long.length} (${sum} ms, längst ${top} ms)` : 'inga'}`);
    for (const x of held.slice().sort((a, b) => b.ms - a.ms).slice(0, 6)) console.log(`DATASPATIUM-LOG: perf: ${label}: ${x.ms} ms ${x.at}`);
    return out;
  }
  const allDone = (assert) => assert.equal(failed.splice(0).join(' | '), '', 'every step went through');
  const told = () => lines.splice(0).join('; ');

  const text = (o = {}) => D.require('tests/fixtures/wall-grid').ifcText(Object.assign({ walls: WALLS, storeys: STOREYS }, o));

  const IDS = '<ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema"><info><title>Prestanda</title></info><specifications><specification name="Brand" ifcVersion="IFC4"><applicability minOccurs="0" maxOccurs="unbounded"><entity><name><simpleValue>IFCWALL</simpleValue></name></entity></applicability><requirements><property dataType="IFCLABEL" cardinality="required"><propertySet><simpleValue>Pset_WallCommon</simpleValue></propertySet><baseName><simpleValue>FireRating</simpleValue></baseName><value><simpleValue>EI 60</simpleValue></value></property></requirements></specification></specifications></ids>';

  test(`perf: läsa in en modell med ${WALLS} väggar`, async (assert) => {
    const file = new File([text()], 'stor.ifc', { type: 'application/octet-stream' });
    await step('förhandsvisa', () => importer.preview(file, { format: 'model' }));
    const meta = await step('läsa in', () => importer.run(file, { format: 'model' }, null, 'Prestanda modell'));
    id = meta.id;
    await step('spara', () => datasets.flushSaves());
    assert.ok(await datasets.count(id) >= WALLS, 'the walls are there');
    return Math.round(file.size / 1e6) + ' MB; ' + told();
  }, 900000);

  timed('perf: modellens tunga steg', async (assert) => {
    const draw = D.require('viz/model-draw');
    const meshes = await step('geometrin', () => draw.meshesOf(id));
    assert.ok(meshes.elements >= WALLS, 'the elements drawn: ' + meshes.elements);
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute; left:0; top:0; width:1000px; height:700px;';
    document.body.appendChild(host);
    try { await step('rita 3D', async () => { const hd = await draw.render(host, { datasetId: id, meshes }, { width: 1000, height: 700, pixelRatio: 1 }); await wait(500); hd.destroy(); }); } finally { host.remove(); }
    const bytes = (await step('originalfilen', () => model.original(id))).bytes;
    await step('modellens hälsa', () => D.require('analysis/model-health').run(id));
    await step('mängder ur filen', () => D.require('analysis/model').fromFile(id, {}));
    await step('mängder ur geometrin', () => D.require('analysis/model').fromGeometry(id, {}));
    await step('sammanfattningen', () => D.require('data/ifc-step').summary(bytes.slice(0)));
    await step('rummens fakta', () => D.require('data/ifc-step').graphAsk('rooms', 'perf', () => bytes.slice(0), {}));
    await step('krockar', () => D.require('analysis/clash').run({ mode: 'intersection', a: { datasetId: id }, b: { datasetId: id } }));
    allDone(assert);
    return told();
  }, 900000);

  timed('perf: mängder med öppningar (P-1542)', async (assert) => {
    // Every fifth wall has an opening and its net volume in the file: the list measures the geometry to compare them, and once more for the gross volume.
    const file = new File([text({ openings: 5, code: 'H' })], 'oppningar.ifc'); const own = await importer.run(file, { format: 'model' }, null, 'Prestanda öppningar'); const quantities = D.require('analysis/element-quantities'); const groups = { groups: ['typ'] };
    try {
      await step('med öppningar: ur filen, utan geometri', () => D.require('analysis/model').fromFile(own.id, groups));
      const got = await step('med öppningar: blandad, första gången', () => quantities.takeoff(own.id, groups)); await step('med öppningar: blandad, en gång till', () => quantities.takeoff(own.id, groups));
      await step('med öppningar: blandad, ett snitt till', () => quantities.takeoff(own.id, { groups: ['vaning'] }));
      const plain = await step('utan jämförelse och brutto', () => quantities.takeoff(own.id, Object.assign({ plain: true }, groups)));
      if (got) { const at = (r, n) => r.rows.reduce((sum, x) => sum + (x[r.columns.findIndex((c) => c.name === n)] || 0), 0); lines.push(`${WALLS / 5} öppningar, netto ${at(got, 'volym_m3').toFixed(1)} m³, brutto ${at(got, 'volym_brutto_m3').toFixed(1)} m³`); assert.ok(Math.abs(at(got, 'volym_brutto_m3') - at(got, 'volym_m3') - 0.24 * (WALLS / 5)) < 1, 'the openings are the difference: ' + lines[lines.length - 1]); assert.deepEqual(got.gross.differs, []); assert.ok(plain && Math.abs(at(plain, 'volym_m3') - at(got, 'volym_m3')) < 0.1); }
    } finally { await datasets.remove(own.id); }
    allDone(assert); return told();
  }, 900000);

  test('perf: byggnaden på webben (P-1526)', async (assert) => {
    await D.ensure(['byggwebb'], () => null); const web = D.require('docgen/building-web'); const m = await step('webben: läsa modellen', () => web.gather(id));
    const page = async (label, own, settings) => {
      const c = await step(`webben, ${label}: välja`, () => web.choose(own, Object.assign(web.defaults(own), settings))); if (!c) return; const site = await step(`webben, ${label}: göra`, () => web.build(c, own)); if (!site) return;
      lines.push(`webben, ${label}: ${c.parts.length} delar, ${(site.blob.size / 1e6).toFixed(1)} MB som ZIP, ${(Object.values(site.entries).reduce((n, x) => n + x.byteLength, 0) / 1e6).toFixed(1)} MB uppackad (${['index.html', 'modell.js'].map((k) => `${k} ${(site.entries[k].byteLength / 1e6).toFixed(1)}`).join(', ')}), inte ritat: ${site.left.length}`);
      const dec = (k) => new TextDecoder().decode(site.entries[k]); const frame = document.createElement('iframe'); frame.style.cssText = 'position:absolute; left:0; top:0; width:1000px; height:700px;';
      try {
        // Made ready before the step, since it is the test's own work and not the page's. From an address and not as srcdoc, so that the browser reads it as it reads a file: a piece at a time.
        const html = dec('index.html').replace(/<meta http-equiv[^>]*>/, '').replace(/<script defer[^>]*><\/script>/g, '').replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${dec('stil.css')}</style>`); const from = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
        await step(`webben, ${label}: öppna sidan`, async () => {
          frame.src = from; const loaded = new Promise((done) => { frame.onload = done; }); document.body.appendChild(frame); await loaded; URL.revokeObjectURL(from);
          const doc = /** @type {Document} */ (frame.contentDocument); for (const name of ['three.js', 'qr.js', 'modell.js', 'sida.js']) { const url = URL.createObjectURL(new Blob([site.entries[name]], { type: 'text/javascript' })); await new Promise((done, bad) => { const x = doc.createElement('script'); x.onload = done; x.onerror = bad; x.src = url; doc.head.appendChild(x); }); URL.revokeObjectURL(url); }
          await /** @type {any} */ (frame.contentWindow).dmPage.ready;
        });
        const own = /** @type {any} */ (frame.contentWindow).dmPage; if (!own) return; const box = /** @type {any} */ (frame.contentDocument).querySelector('[data-slag]');
        const plan = /** @type {any} */ (frame.contentDocument).querySelector('.ritning'); if (plan) await step(`webben, ${label}: fäll ut en ritning`, async () => { plan.open = true; await wait(200); plan.open = false; });
        // What a redrawing takes with nothing changed: the floor of every step below on this machine.
        await step(`webben, ${label}: rita om`, async () => { own.viewer.render(); await wait(100); own.viewer.render(); });
        await step(`webben, ${label}: dölja ett slag`, async () => { box.checked = false; box.dispatchEvent(new Event('change')); await wait(100); box.checked = true; box.dispatchEvent(new Event('change')); });
        await step(`webben, ${label}: välja en del`, () => own.go('#del/' + encodeURIComponent(c.parts[Math.floor(c.parts.length / 2)].id)));
        lines.push(`webben, ${label}: bilden ${own.viewer.pace.aside ? 'ritas bredvid' : 'ritas direkt'}, ${own.viewer.pace.ms === null ? '?' : Math.round(own.viewer.pace.ms)} ms`); if (TRACE) return;
        const search = /** @type {any} */ (frame.contentDocument).getElementById('sokord'); await step(`webben, ${label}: söka`, async () => { search.value = '1'; search.dispatchEvent(new Event('input')); await wait(400); });
      } finally { frame.remove(); }
    };
    // Fifty houses, as an ordinary project, and then the large model.
    const houses = await importer.run(new File([D.require('tests/house-fixture').row(50)], 'rad.ifc'), { format: 'model' }, null, 'Prestanda hus'); const row = await web.gather(houses.id);
    // An almost empty page first, with the same letters: what the browser itself takes for the first page it opens (P-1755).
    const bare = document.createElement('iframe'); bare.style.cssText = 'position:absolute; left:0; top:0; width:1000px; height:700px;'; await step('webben, en nästan tom sida: öppna', async () => { bare.srcdoc = '<!doctype html><style>body{font:16px system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}</style><h1>Huset</h1><p><strong>Utkast</strong> 0123456789 <button>+</button> <button>−</button></p>'; await new Promise((done) => { bare.onload = done; document.body.appendChild(bare); }); return /** @type {any} */ (bare.contentDocument).body.offsetHeight; }); bare.remove();
    await page('50 hus, utsidan', row, { scope: 'outside' }); if (!TRACE) { await page('50 hus, allt', row, { scope: 'whole', rooms: true }); }
    if (m) { if (!TRACE) await page(`${WALLS} väggar, utsidan`, m, { scope: 'outside' }); await page(`${WALLS} väggar, allt`, m, { scope: 'whole' }); }
    await datasets.remove(houses.id); allDone(assert); return told();
  }, 1800000);

  timed('perf: kontrollerna', async (assert) => {
    const bytes = (await model.original(id)).bytes;
    await D.ensure(['kontrollera', 'analysera']);
    await step('IDS', () => D.require('data/ids-check').run(bytes.slice(), IDS));
    await step('schemat (IFClite)', () => D.require('data/ifc-step').validate(bytes.slice()));
    await step('rumskontrollen', () => D.require('analysis/room-checks').run(id));
    await step('nätens kontroll', () => D.require('analysis/network-checks').run(id));
    await step('byggreglerna', () => D.require('analysis/design-checks').run(id));
    await step('jämför med en annan version', () => D.require('data/model-diff').diff(id, { datasetId: id }));
    allDone(assert);
    return told();
  }, 900000);

  test('perf: exporten', async (assert) => {
    const { exportDataset } = D.require('io/export');
    for (const format of ['csv', 'json', 'xlsx', 'model-properties', 'model-quantities-xlsx', 'model-glb', 'model-ifcx-layers'].filter((f) => !TRACE || TRACED.includes(f))) await step(format, () => exportDataset(id, format, {}));
    allDone(assert);
    return told();
  }, 900000);

  test('perf: modellen i Bearbeta', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:0; top:0; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      const shell = await D.require('app').start(root);
      await wait(1000);
      const until = Date.now() + 300000;
      const shown = async (sel) => { for (;;) { const el = root.querySelector(sel); if (el) return el; if (Date.now() > until) throw new Error('not shown: ' + sel); await wait(20); } };
      await step('Hantera med modellen vald', async () => { shell.activate('hantera'); shell.store.set({ selectedId: id }); await wait(1500); });
      await step('öppna i Bearbeta', async () => { shell.activate('bearbeta'); await shown('.dm-model-canvas, .dm-model-host canvas'); await wait(3000); });
      const box = /** @type {any} */ (root.querySelector('.dm-model-host'));
      const hd = box && box._dmModel;
      assert.ok(hd, 'the view');
      const ids = Array.from(hd.meshes.byElement.keys());
      const canvas = hd.renderer.domElement; canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {};
      await step('peka ut en vägg', async () => {
        const r = canvas.getBoundingClientRect();
        for (const type of ['pointerdown', 'pointerup']) canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 1, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
        await wait(1500);
      });
      // Folded, Struktur has read and drawn nothing (P-440); unfolded, it draws the rows in view.
      assert.equal(root.querySelectorAll('.dm-model-structure-tree').length, 0, 'nothing drawn in the folded Struktur');
      const fold = /** @type {any} */ (root.querySelector('.dm-left dm-collapsible[data-pane-section="structure"]'));
      await step('fäll ut Struktur', async () => { fold.querySelector('summary').click(); await shown('.dm-model-structure-tree [data-tree-row]'); await wait(1000); });
      await step('peka ut en vägg med Struktur utfälld', async () => { hd.select([]); const e = canvas.getBoundingClientRect(); for (const [x, y] of [[0.5, 0.5], [0.45, 0.55]]) { for (const type of ['pointerdown', 'pointerup']) canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, isPrimary: true, pointerId: 1, button: 0, clientX: e.left + e.width * x, clientY: e.top + e.height * y })); await wait(700); } });
      const tree = /** @type {HTMLElement|null} */ (root.querySelector('.dm-model-structure-tree .dm-tree'));
      const over = []; for (let el = tree && tree.parentElement; el && el !== root; el = el.parentElement) if (/auto|scroll/.test(getComputedStyle(el).overflowY)) over.push(`${el.className.split(' ')[0]} ${el.clientHeight}/${el.scrollHeight}`);
      const drawnRows = tree ? tree.children.length : 0;
      lines.push(`strukturträdet: ${drawnRows} rader ritade, ${tree ? tree.offsetHeight : 0} px högt i ${over.join(', ')}`);
      assert.ok(drawnRows > 0 && drawnRows < 120, 'only the rows in view are drawn: ' + drawnRows);
      fold.querySelector('summary').click(); await wait(300);
      await step('markera alla', async () => { hd.select(ids); await wait(500); hd.select([]); await wait(300); });
      await step('visa hälften', async () => { hd.setVisible(ids.slice(0, ids.length / 2)); await wait(500); hd.setVisible(null); await wait(300); });
      // The section box turned with the house (P-1461) reads the elements' own points: the whole model, and what is chosen.
      const draw = D.require('viz/model-draw');
      await step('vriden snittlåda: husets riktning', () => D.require('data/drawing-view').turnOf(hd.meshes, ids, draw.toModel(hd.meshes.coordination)));
      await step('vriden snittlåda: hela modellen', () => { hd.boundsIfc(null, false, 30); });
      // The same box along the axes before and after, so that what the first cut costs the graphics is told apart from the turning.
      const straight = async () => { hd.setSection(draw.boxPlanes(hd.boundsIfc(ids.slice(0, ids.length / 2), true))); await wait(300); hd.setSection([]); await wait(200); };
      await step('rak snittlåda, första gången', straight);
      // Its measures alone, and then the drawing alone: a frame without a section costs what the last long task of each step tells.
      let turned = /** @type {any} */ (null);
      await step('vriden snittlåda: måtten på hälften av delarna', () => { turned = hd.boundsIfc(ids.slice(0, ids.length / 2), true, 30); });
      await step('vriden snittlåda: hälften av delarna', async () => { hd.setSection(draw.boxPlanes(Object.assign(turned, { turn: 30 }))); await wait(300); hd.setSection([]); await wait(200); });
      await step('rak snittlåda, igen', straight);
      await step('färga alla i fem färger', async () => { hd.setColors([0, 1, 2, 3, 4].map((n) => ({ color: ['#aa3333', '#33aa33', '#3333aa', '#aaaa33', '#33aaaa'][n], ids: ids.filter((_, i) => i % 5 === n) }))); await wait(500); hd.setColors([]); await wait(300); });
      const own = await model.original(id);
      const text = new TextDecoder('latin1').decode(own.bytes).replace("'Vagg 1-1'", "'Ny vagg'");
      const next = Uint8Array.from(text, (c) => c.charCodeAt(0));
      await step('kontrollera en ändrad fil', () => D.require('data/ifc-edit').check(id, next));
      await step('en ändrad fil blir modellen', async () => { await D.require('data/ifc-edit').adopt(id, next, { app: 'bonsai' }); await wait(4000); });
      await step('ångra', async () => { await D.require('data/recipes').undo(id); await wait(4000); });
      await step('slå ihop två versioner', () => D.require('data/ifc-edit').mergeWith(id, own.bytes, next));
      allDone(assert);
      return told();
    } finally { root.remove(); }
  }, 600000);

  // P-893: four linked models, with the steps traced; the same as measured before (run 51261831016).
  test('perf: länkade modeller i 2D', async (assert) => {
    const root = document.createElement('div'); const linked = /** @type {string[]} */ ([]); const EACH = Math.ceil(WALLS / 4 / STOREYS);
    root.style.cssText = 'position:absolute; left:0; top:0; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      for (const [i, code] of ['Q', 'R', 'S', 'T'].entries()) linked.push((await importer.run(new File([text({ walls: EACH * STOREYS, dy: i + 1, code })], `del${i}.ifc`), { format: 'model' }, null, `Prestanda del ${i + 1}`)).id);
      await D.ensure(['draw'], () => D.require('data/model-links').write(id, linked));
      const shell = await D.require('app').start(root); await wait(1000);
      const until = async (fn, what) => { const end = Date.now() + 120000; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('not shown: ' + what); await wait(20); } };
      const view = () => { const m = /** @type {any} */ (root.querySelector('[data-model-plan] .dm-model-plan-map')); return m && m._dmStorey; };
      const all = EACH * linked.length; const stands = (name) => until(() => { const v = view(); return v && v.name === name && v.linkedDrawn().size === all; }, name + ' with the linked models');
      const to = (name) => /** @type {any} */ (root.querySelector('[data-model-tools-storey]')).items().find((x) => x.id === name).onSelect();
      await step('öppna med fyra länkade', async () => { shell.store.set({ selectedId: id }); shell.activate('bearbeta'); await until(() => root.querySelector('dm-switch[data-model-file="4"]'), 'Filer'); await wait(2000); });
      await step('visa 2D med fyra länkade', async () => { /** @type {any} */ (root.querySelector('[data-view-tabs]')).dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } })); await stands('Plan 1'); });
      for (const name of ['Plan 2', 'Plan 3', 'Plan 4']) await step(`byt till ${name} med fyra länkade`, async () => { to(name); await stands(name); });
      await step('byt tillbaka till Plan 2', async () => { to('Plan 2'); await stands('Plan 2'); });
      const file = (on) => { const sw = /** @type {any} */ (root.querySelector('dm-switch[data-model-file="1"]')); sw.checked = on; sw.dispatchEvent(new Event('change')); };
      await step('dölj en länkad fil', async () => { file(false); await until(() => view().linkedDrawn().size === all - EACH, 'hidden'); });
      await step('visa den igen', async () => { file(true); await until(() => view().linkedDrawn().size === all, 'shown'); });
      allDone(assert);
      return told();
    } finally {
      root.remove(); await D.require('data/model-links').write(id, []).catch(() => {});
      for (const x of linked) await datasets.remove(x).catch(() => {});
    }
  }, 900000);

  // P-608: a storey in 2D with a linked model of the same size, the same storey beside it, and from storey to storey.
  timed('perf: 2D med en länkad modell', async (assert) => {
    const root = document.createElement('div'); let link = '';
    root.style.cssText = 'position:absolute; left:0; top:0; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      link = (await importer.run(new File([text()], 'lankad.ifc', { type: 'application/octet-stream' }), { format: 'model' }, null, 'Prestanda länkad')).id;
      await D.ensure(['draw'], () => D.require('data/model-links').write(id, [link]));
      const shell = await D.require('app').start(root); const until = Date.now() + 400000;
      const got = async (fn, what) => { for (;;) { const v = fn(); if (v) return v; if (Date.now() > until) throw new Error('not shown: ' + what); await wait(20); } };
      const plan = () => { const el = /** @type {any} */ (root.querySelector('[data-model-plan] .dm-model-plan-map')); return el && el._dmStorey; };
      const linked = () => { const v = plan(); return v ? v.linkedDrawn().size : 0; };
      await step('öppna i Bearbeta med en länkad modell', async () => { shell.store.set({ selectedId: id }); shell.activate('bearbeta'); await got(() => root.querySelector('.dm-model-host canvas'), 'the model'); await wait(3000); });
      await step('2D första gången', async () => { /** @type {any} */ (await got(() => root.querySelector('[data-view-tabs]'), 'the views')).dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } })); await got(plan, 'the plan'); await got(linked, 'the linked model in the plan'); await wait(500); });
      for (const name of ['Plan 2', 'Plan 3', 'Plan 2']) {
        await step('byt till ' + name, async () => { const menu = /** @type {any} */ (await got(() => root.querySelector('[data-model-tools-storey]'), 'the storeys')); menu.items().find((x) => x.id === name || x.label === name).onSelect(); await got(() => plan() && plan().name === name && linked(), name + ' with the linked model'); await wait(500); });
      }
      allDone(assert);
      return told();
    } finally { root.remove(); if (link) await datasets.remove(link).catch(() => {}); }
  }, 900000);

  // P-1145: the description of the model: the first preview in Exportera, the next as the person types, and the file.
  timed('perf: modellbeskrivningen', async (assert) => {
    await D.ensure(['kontrollera']); const generate = await D.ensure(['docgen'], () => D.require('docgen/generate')); const doc = await D.require('docgen/documents').get('builtin-modellbeskrivning');
    const { engine } = await datasets.ensureOpen(id); const elements = (await engine.exec("select id, vaning from data where kategori = 'byggdel'"))[0].values.map((r) => ({ id: Number(r[0]), storey: String(r[1] || '') }));
    await step('modellens delar', async () => D.require('docgen/model-parts').read(engine, (await datasets.get(id)).model, elements));
    // What the first one is made of: the model read for its drawings, the pictures and the list of the drawings.
    /** @type {Array<[number, number]>} */ const marks = []; const began = performance.now(); await step('förhandsvisa modellbeskrivningen', () => generate.preview(doc, id, { maxRows: 200, onProgress: (share) => marks.push([share, Math.round(performance.now() - began)]) }));
    const list = marks.findIndex((m, i) => i > 1 && m[0] - marks[i - 1][0] < marks[1][0] - marks[0][0] - 1e-9); if (marks.length > 2 && list > 0) lines.push(`varav modellen ${marks[0][1]} ms, bilderna ${marks[list - 1][1] - marks[0][1]} ms, listan ${marks[marks.length - 1][1] - marks[list - 1][1]} ms`);
    await step('förhandsvisa den igen', () => generate.preview(doc, id, { maxRows: 200 }));
    // P-1343: three kept views, grey, cut and coloured by class: what they add to the first preview.
    const at = (x, y, z) => ({ x, y, z }); const viewpoint = { perspective_camera: { camera_view_point: at(-60, -80, 70), camera_direction: at(0.6, 0.65, -0.46), camera_up_vector: at(0.3, 0.34, 0.89), field_of_view: 45 } }; const cut = Object.assign({ clipping_planes: [{ location: at(0, 0, 13.4), direction: at(0, 0, 1) }] }, viewpoint);
    const sheets = D.require('viz/model-sheets'); const meta = await datasets.get(id); const views = [{ name: 'Grå', viewpoint }, { name: 'Snitt', viewpoint: cut }, { name: 'Per klass', viewpoint: cut, colorBy: 'class' }];
    const kept = await step('läs de sparade vyerna', () => sheets.keptViewsOf(meta, views)); if (kept) for (const v of views) await step('sparad vy ' + v.name, () => kept(v, 1280, 800));
    for (const format of ['docx', 'pdf']) await step('gör den som ' + format, () => generate.generate(doc, id, format));
    allDone(assert);
    return told();
  }, 900000);

  test('perf: städa', async (assert) => { if (id) await datasets.remove(id); assert.ok(true); return 'ok'; }, 120000);
})();

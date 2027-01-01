// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How fast the app answers and what it holds in memory (tests/perf-app.html, P-3146), in the app as it starts for a person: only the start
 * list, and the groups when they are used. With ?step=modes&mode=<id>: that mode the first time and three times more, with a small table
 * chosen, and the groups of scripts it brought. With ?step=memory: the empty app, a map, a large table and IFC models of three sizes opened,
 * looked at in 3D, 2D and as a table, searched, left and removed, with what the page holds at each point, and laps through the ten modes.
 * With &parts=map,table,models only those, with &again=2 each of them twice, and with &stop=1 the page waits at each point until
 * tools/heap_held.py has looked at the heap.
 * With ?step=house: the benchmarks' house of 26 MB (Kvarteret) opened, changed for the first time and again, approved, and left alone for a
 * minute (P-3241, tools/bench.py); Python is then allowed from its pinned addresses, and only that. It calls nothing newer than 0.8.3, so that an
 * older commit can be measured beside this one; tests/perf-direct.js, where it is, tells what each part of a change costs.
 * With ?step=memory&laps=0 the laps are left out.
 * A view counts as drawn at its last change before QUIET_MS without one. Nothing of the figures is enforced: only a step that fails or
 * never ends makes the page red. All data is made here, and nothing is fetched: the consent is asked for and always refused,
 * but for Python's components in the step house. A step without an answer in five minutes has failed.
 * On GitHub: a commit on prov/<branch> whose message has [perf-app] (tools/measure-app.ps1).
 */
(function () {
  'use strict';
  const params = new URLSearchParams(location.search);
  const STEP = params.get('step') || 'memory'; const MODE = params.get('mode') || 'bearbeta';
  const SIZES = (params.get('walls') || '1000,20000,100000').split(',').map(Number); const ROWS = Number(params.get('rows')) || 300000; const AREAS = Number(params.get('areas')) || 20000;
  const PARTS = (params.get('parts') || 'laps,map,table,models,words').split(','); const AGAIN = Number(params.get('again')) || 1; const STOP = params.has('stop'); const TRACE = params.has('trace');
  const QUIET_MS = 400; const LIMIT_MS = 180000; const STEP_MS = 300000;
  const MODES = ['inhamta', 'hantera', 'soka', 'rita', 'bearbeta', 'kontrollera', 'analysera', 'visualisera', 'exportera', 'dela'];
  // The start may ask nothing, and what asks later is refused, so that no map or source goes to the network.
  try { localStorage.removeItem('dataspatium.consent'); } catch (_e) { /* no storage */ }
  const log = (/** @type {string} */ s) => console.log('DATASPATIUM-LOG: perf: ' + s.replace(/\s*\n\s*/g, ' / '));
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  let failed = 0; let passed = 0;
  /** @type {Array<[number, number]>} */ const long = [];
  const can = typeof PerformanceObserver === 'function' && (PerformanceObserver.supportedEntryTypes || []).includes('longtask');
  if (can) new PerformanceObserver((list) => { for (const e of list.getEntries()) long.push([e.startTime, Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] });
  /** When the views last changed: the top bar tells of the net and the saving, and is no part of them. */
  let changed = 0;
  const watch = new MutationObserver((list) => {
    for (const m of list) { const el = m.target instanceof Element ? m.target : m.target.parentElement; if (el && !el.closest('.dm-topbar, .dm-toasts')) { changed = performance.now(); return; } }
  });
  // The workers that live: this script runs before the app's, which makes its own from the browser's.
  /** @type {Set<Worker>} */ const alive = new Set(); const Own = globalThis.Worker;
  globalThis.Worker = class extends Own {
    /** @param {string|URL} url @param {WorkerOptions} [options] */
    constructor(url, options) { super(url, options); alive.add(this); }
    terminate() { alive.delete(this); super.terminate(); }
  };

  document.addEventListener('dataspatium:boot-error', (ev) => { log('starten: FEL ' + /** @type {any} */ (ev).detail); console.log('DATASPATIUM-TESTS: pass=0 fail=1'); });
  document.addEventListener('dataspatium:ready', async () => {
    const D = /** @type {any} */ (globalThis).Dataspatium;
    watch.observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
    try { await run(D); } catch (err) { failed++; log(`${STEP}: FEL ${String((err && err.stack) || err).slice(0, 700)}`); }
    await wait(300); console.log(`DATASPATIUM-TESTS: pass=${passed} fail=${failed}`);
  });

  /** @param {any} D */
  async function run(D) {
    // The app's start puts its own question in this one's place, and nobody is here to answer it: ours is set before the start and again after.
    const answer = async (/** @type {string} */ purpose) => { const allow = STEP === 'house' && purpose === 'components'; log(`samtycke ${purpose}: ${allow ? 'ja' : 'nej'}`); return { allow, remember: false }; };
    D.require('platform/consent').setAsker(answer);
    const root = /** @type {HTMLElement} */ (document.getElementById('app')); const datasets = D.require('data/datasets'); const importer = D.require('io/import');
    const shell = await D.require('app').start(root); await shell.prefetch.done; D.require('platform/consent').setAsker(answer);
    const el = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel));
    const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { const end = performance.now() + LIMIT_MS; for (;;) { const v = fn(); if (v) return v; if (performance.now() > end) throw new Error('not shown: ' + what); await wait(10); } };
    const quiet = async (/** @type {number} */ from) => { const end = performance.now() + 30000; changed = Math.max(changed, from); while (performance.now() - changed < QUIET_MS && performance.now() < end) await wait(20); return changed; };
    const groups = () => D.groups.list().map((/** @type {any} */ g) => g.name).filter((/** @type {string} */ n) => D.groups.loaded(n));

    /** What the last step took, in ms, and the longest task of all steps since it was set to 0. */ let took = 0; let worst = 0;
    /** With &trace=1 tools/trace_layout.mjs follows each step, and the page waits for its answer. @param {string} word @param {string} label */
    async function traced(word, label) {
      if (!TRACE) return; const count = () => Number(/** @type {any} */ (globalThis).dmTraced) || 0; const was = count(); const end = Date.now() + 240000;
      console.log(`DATASPATIUM-TRACE: ${word} ${label}`); while (count() === was && Date.now() < end) await wait(50);
    }
    /** A step: the time until what it is to show stands there, until the last change, and the long tasks. @param {string} label @param {() => any} act @param {(() => any)} [shown] */
    async function step(label, act, shown) {
      await wait(200); await traced('start', label); long.length = 0; const from = performance.now();
      try {
        const out = await Promise.race([act(), wait(STEP_MS).then(() => { throw new Error(`no answer within ${STEP_MS / 1000} s`); })]); if (shown) await until(shown, label); const there = performance.now(); const last = await quiet(from); await wait(150);
        const own = long.filter((x) => x[0] >= from - 5).map((x) => x[1]);
        took = there - from; worst = Math.max(worst, ...own);
        log(`${label}: ${Math.round(there - from)} ms, stilla efter ${Math.round(Math.max(last, there) - from)} ms, långa uppgifter ${!can ? 'mäts inte här' : own.length ? `${own.length} (${own.reduce((a, b) => a + b, 0)} ms, längst ${Math.max(...own)} ms)` : 'inga'}`);
        await traced('stop', label); passed++; return out;
      } catch (err) { await traced('stop', label); failed++; log(`${label}: FEL ${String((err && err.message) || err)}`); return null; }
    }
    const go = (/** @type {string} */ id) => async () => { await shell.activate(id); };
    const inMode = (/** @type {string} */ id) => () => shell.active && shell.active.id === id;

    if (STEP === 'modes') {
      const rows = Array.from({ length: 1000 }, (_x, i) => ['Ort ' + i, i, (i * 7919) % 1000 / 10]);
      const meta = await datasets.create({ name: 'Orter', columns: [{ name: 'ort', type: 'text', label: 'ort' }, { name: 'n', type: 'integer', label: 'n' }, { name: 'v', type: 'number', label: 'v' }], rows, source: { kind: 'perf' } });
      await datasets.flushSaves(); shell.store.set({ selectedId: meta.id });
      const home = MODE === 'hantera' ? 'inhamta' : 'hantera'; await shell.activate(home); await quiet(performance.now()); await wait(500);
      const had = new Set(groups()); log(`läget ${MODE}: grupper före: ${Array.from(had).join(',') || 'inga'}`);
      for (const word of ['första gången', 'andra gången', 'tredje gången', 'fjärde gången']) {
        await step(`läget ${MODE}, ${word}`, go(MODE), inMode(MODE));
        if (word === 'första gången') log(`läget ${MODE}: grupper som kom: ${groups().filter((/** @type {string} */ n) => !had.has(n)).join(',') || 'inga'}`);
        await shell.activate(home); await quiet(performance.now());
      }
      await datasets.remove(meta.id); return;
    }

    // The points of memory. The browser's own account needs an isolated page (http) and is given by Chromium alone; tools/measure-app.ps1
    // adds what the browser's processes hold at the time written.
    const mb = (/** @type {number} */ n) => Math.round(n / 1e6);
    async function point(/** @type {string} */ label) {
      await wait(3000); let said = ''; let page = 0; const measure = /** @type {any} */ (performance).measureUserAgentSpecificMemory;
      if (globalThis.crossOriginIsolated && measure) {
        try {
          const r = /** @type {any} */ (await Promise.race([measure.call(performance), wait(90000)])); if (!r) said = ', webbläsaren svarade inte';
          else {
            const sum = (/** @type {(b: any) => boolean} */ f) => mb(r.breakdown.filter(f).reduce((/** @type {number} */ n, /** @type {any} */ b) => n + b.bytes, 0)); const worker = (/** @type {any} */ b) => b.attribution.some((/** @type {any} */ a) => /Worker/.test(a.scope));
            page = r.breakdown.filter((/** @type {any} */ b) => !worker(b)).reduce((/** @type {number} */ n, /** @type {any} */ b) => n + b.bytes, 0);
            said = `, webbläsarens egen räkning ${mb(r.bytes)} MB (sidan ${sum((b) => !worker(b))}, arbetare ${sum(worker)})`;
          }
        } catch (err) { said = ', FEL ' + err; }
      }
      await wait(2500); const heap = /** @type {any} */ (performance).memory;
      log(`minnespunkt ${label} UTC ${new Date().toISOString().slice(11, 19)}: sidans heap ${heap ? mb(heap.usedJSHeapSize) : '?'} MB${said}, element ${document.getElementsByTagName('*').length}, arbetare ${alive.size}, öppna datamängder ${(shell.store.get().datasets || []).filter((/** @type {any} */ d) => datasets.isOpen(d.id)).length}`);
      if (STOP) { /** @type {any} */ (globalThis).perfStop = label; log('STOPP ' + label); while (/** @type {any} */ (globalThis).perfStop) await wait(50); }
      await wait(1500); return page;
    }
    // What is left is let go of once it has rested (data/left-open), here after seconds instead of a minute.
    if (D.has('data/left-open')) D.require('data/left-open').limits.rest = 2000;
    const leave = async () => { shell.store.set({ selectedId: null }); await shell.activate('hantera'); await quiet(performance.now()); };
    const drop = async (/** @type {string} */ id) => { await datasets.remove(id); await quiet(performance.now()); };
    const tab = (/** @type {string} */ id) => () => { el('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id } })); };
    const cells = () => el('.dm-center dm-table .dm-tr .dm-td');
    const laps = async (/** @type {string} */ name) => { if (params.get('laps') === '0') return; for (let n = 1; n <= 3; n++) { for (const id of MODES) { await shell.activate(id); await until(inMode(id), id); await quiet(performance.now()); } await point(`${name}, efter varv ${n} genom tio lägen`); } };

    if (STEP === 'house') {
      for (const file of ['harness.js', 'fixtures/small-ifc.js']) await D.assets.loadScript(file); D.define('tests/perf-step', [], () => ({ step, log, lost: [] })); await D.assets.loadScript('perf-work.js');
      let bytes = /** @type {Uint8Array|null} */ (new TextEncoder().encode(D.require('tests/perf-block').blockText(10))); const sum = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))).map((b) => b.toString(16).padStart(2, '0')).join('');
      log(`huset: ${bytes.length} byte, SHA-256 ${sum}`); if (sum !== 'ed46021305024ee4cb0559ee2951e58df11cc6fd7015f7e0f48e354628e6123f') { failed++; log('huset: FEL inte samma hus som de andra mätningarna har'); }
      let file = /** @type {File|null} */ (new File([bytes], 'kvarteret.ifc')); bytes = null; const drawn = () => { const box = el('.dm-model-host'); return box && box._dmModel; };
      const meta = await step('huset: läs in', () => importer.run(file, { format: 'model' }, null, 'Kvarteret')); file = null; if (!meta) return; let ms = took;
      await step('huset: öppna i 3D', async () => { shell.store.set({ selectedId: meta.id }); await shell.activate('bearbeta'); }, drawn); log(`huset: från fil till ritad ${Math.round(ms + took)} ms`); await point('huset, öppet');
      await shell.activate('hantera'); await quiet(performance.now()); await D.ensure(['model', 'draw', 'engines']); const { bridge } = D.require('data/python-bridge'); const ops = D.require('data/ifc-ops'); const draw = D.require('viz/model-draw'); const recipes = D.require('data/recipes');
      const walls = (await D.require('data/model').rowsOf(meta.id, "select id from data where typ = 'IfcWall' order by id")).map((/** @type {any} */ x) => Number(x.id)); let at = walls.length >> 1; let n = 0;
      if (!await step('huset: Python startar', async () => { await bridge.start(); await bridge.ensurePackages(['ifcopenshell']); return true; })) return;
      /**
       * One wall made lower: the answer, the candidate's geometry and, when approved, the approval, the saving and the model's geometry. Both geometries are asked for as the view does it
       * (`quick`): the picture that stands there goes on with what the change reached, so that one is there before the change, which is not timed. A commit without `quick` counts the whole model.
       * @param {string} word @param {boolean} [approve]
       */
      const change = async (word, approve) => {
        const changes = [{ tool: 'edit_element', id: walls[at++], height: 2.5 }]; const changesetId = `bank-${n++}`; let sum1 = 0; let sum2 = 0; await draw.meshesOf(meta.id, { quick: true });
        const how = (/** @type {string} */ what, /** @type {any} */ m) => log(`huset: ${word}: ${what}: ${m && m.joints ? 'lagt på det gamla' : 'hela modellen räknad'}`);
        const got = await step(`huset: ${word}: svaret`, () => ops.previewChangeset(meta.id, changes, { changesetId, near: true })); if (!got) return; if (got.report.errors) { failed++; log(`huset: ${word}: FEL ${got.report.errors} fel i förslaget`); } sum1 += took;
        const seen = await step(`huset: ${word}: förslagets geometri`, () => draw.meshesOf(meta.id, { bytes: got.bytes, quick: true })); if (!seen) return; sum1 += took; how('förslaget', seen); log(`huset: ${word}: syns efter ${Math.round(sum1)} ms`); if (bridge.opened) await bridge.opened; if (!approve) return;
        const was = failed; await step(`huset: ${word}: godkänn`, () => recipes.apply(meta.id, 'ifc_changeset', { changes: JSON.stringify(changes), changeset_id: changesetId })); sum2 += took; await step(`huset: ${word}: spara`, () => (datasets.saveNow ? datasets.saveNow(meta.id) : datasets.flushSaves())); sum2 += took;
        const after = await step(`huset: ${word}: modellens geometri`, () => draw.meshesOf(meta.id, { quick: true })); sum2 += took; how('modellen', after); if (failed === was) log(`huset: ${word}: godkänd efter ${Math.round(sum1 + sum2)} ms, från Godkänn ${Math.round(sum2)} ms`); if (bridge.opened) await bridge.opened;
      };
      await change('första ändringen'); for (let k = 0; k < 3; k++) await change('nästa ändring'); await change('första godkännandet', true); await change('nästa godkännande', true);
      await step('huset: tillbaka till 3D', () => shell.activate('bearbeta'), drawn); await point('huset, ändrat'); log(can ? `huset: längsta uppgiften ${worst} ms` : 'huset: långa uppgifter mäts inte här');
      await quiet(performance.now()); log(`huset: vilan börjar UTC ${new Date().toISOString().slice(11, 19)}`); await wait(60000); log(`huset: vilan slutar UTC ${new Date().toISOString().slice(11, 19)}`); return;
    }

    const empty = Number(await point('tom app')); if (PARTS.includes('laps')) await laps('tom app'); await leave();

    for (let n = 0; n < AGAIN && PARTS.includes('map'); n++) { // A map of areas.
      const at = (/** @type {number} */ i) => [15 + (i % 200) * 0.002, 60 + Math.floor(i / 200) * 0.001];
      const features = Array.from({ length: AREAS }, (_x, i) => { const [x, y] = at(i); return { type: 'Feature', properties: { namn: 'Yta ' + i, n: i % 7 }, geometry: { type: 'Polygon', coordinates: [[[x, y], [x + 0.0015, y], [x + 0.0015, y + 0.0008], [x, y + 0.0008], [x, y]]] } }; });
      const file = new File([JSON.stringify({ type: 'FeatureCollection', features })], 'ytor.geojson', { type: 'application/geo+json' }); const name = `karta med ${AREAS} ytor`;
      const meta = await step(`${name}: läs in ${(file.size / 1e6).toFixed(1)} MB`, () => importer.run(file, {}, null, 'Ytor'));
      if (meta) {
        await step(`${name}: öppna i Bearbeta`, async () => { shell.store.set({ selectedId: meta.id }); await shell.activate('bearbeta'); }, () => el('.dm-center .leaflet-container, .dm-center .ol-viewport'));
        await point(`${name}, öppen`); await leave(); await point(`${name}, lämnad`); await drop(meta.id); await point(`${name}, borttagen`);
      }
    }

    for (let n = 0; n < AGAIN && PARTS.includes('table'); n++) { // A large table.
      const parts = ['kommun;kod;ar;' + Array.from({ length: 17 }, (_x, i) => 'v' + (i + 1)).join(';') + '\n'];
      for (let i = 0; i < ROWS; i += 10000) { let s = ''; for (let k = i; k < Math.min(ROWS, i + 10000); k++) s += `Kommun ${k % 290};${100 + (k % 290)};${2000 + (k % 25)};` + Array.from({ length: 17 }, (_x, c) => (k * 7919 + c * 104729) % 100000).join(';') + '\n'; parts.push(s); }
      const file = new File(parts, 'tabell.csv', { type: 'text/csv' }); const name = `tabell med ${ROWS} rader`;
      const meta = await step(`${name}: läs in ${(file.size / 1e6).toFixed(1)} MB`, () => importer.run(file, {}, null, 'Stor tabell'));
      if (meta) {
        await step(`${name}: öppna i Bearbeta`, async () => { shell.store.set({ selectedId: meta.id }); await shell.activate('bearbeta'); }, cells);
        await step(`${name}: sök i tabellen`, () => { const f = el('[data-table-search]'); f.value = 'Kommun 77'; f.dispatchEvent(new Event('input', { bubbles: true })); }, () => { const r = el('.dm-center dm-table .dm-tr'); return r && /Kommun 77/.test(r.textContent); });
        await point(`${name}, öppen`); await leave(); await point(`${name}, lämnad`); await drop(meta.id); await point(`${name}, borttagen`);
      }
    }

    await D.assets.loadScript('fixtures/wall-grid.js'); const grid = D.require('tests/fixtures/wall-grid');
    /** What the page held when the first model of a size was removed: another opened and removed leaves no more (P-3177). @type {Map<number, number>} */ const gone = new Map(); const MORE = 40e6;
    /** What the page may hold over the empty app when a removed model was the last thing shown: its 3D view alone was 126 MB of 100 000 walls. */ const LEFT = 140e6;
    for (const walls of PARTS.includes('models') ? SIZES.flatMap((n) => Array(AGAIN).fill(n)) : []) {
      const name = `modell med ${walls} väggar`; let file = /** @type {File|null} */ (new File([grid.ifcText({ walls, storeys: 10 })], 'vaggar.ifc'));
      const meta = await step(`${name}: läs in ${(/** @type {File} */ (file).size / 1e6).toFixed(1)} MB`, () => importer.run(file, { format: 'model' }, null, 'Väggar')); file = null; if (!meta) continue;
      const drawn = () => { const box = el('.dm-model-host'); return box && box._dmModel; };
      await step(`${name}: öppna i Bearbeta (3D)`, async () => { shell.store.set({ selectedId: meta.id }); await shell.activate('bearbeta'); }, drawn);
      await point(`${name}, öppen i 3D`);
      await step(`${name}: visa 2D`, tab('model:2d'), () => { const m = el('[data-model-plan] .dm-model-plan-map'); return m && m._dmStorey; });
      await step(`${name}: visa tabellen`, tab('table'), cells);
      await step(`${name}: sök i tabellen`, () => { const f = el('[data-table-search]'); f.value = 'Vagg 10-77'; f.dispatchEvent(new Event('input', { bubbles: true })); }, () => { const r = el('.dm-center dm-table .dm-tr'); return r && /Vagg 10-77/.test(r.textContent); });
      await step(`${name}: tillbaka till 3D`, tab('model:3d'), drawn);
      if (PARTS.includes('laps') && walls === SIZES[Math.min(1, SIZES.length - 1)]) await laps(name);
      await leave(); await point(`${name}, lämnad`); await drop(meta.id); const now = Number(await point(`${name}, borttagen`)); const was = gone.get(walls);
      if (now && was && now - was > MORE) { failed++; log(`${name}, borttagen: FEL sidan håller ${mb(now - was)} MB mer än efter den förra`); } if (now && !was) gone.set(walls, now);
      if (now && empty && now - empty > LEFT) { failed++; log(`${name}, borttagen: FEL sidan håller ${mb(now - empty)} MB mer än den tomma appen`); }
    }
    // What a second dictionary holds, read when a text is missing in the language in use.
    if (PARTS.includes('words')) await D.require('ui/i18n').loadLanguage('en'); await point('efter ännu en ordbok');
  }
})();

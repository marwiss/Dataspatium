// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * How large a model the browser holds (P-1094), and what the checks while drawing cost beside large linked models (P-1858): with
 * tests/perf.html?part=large&mb=<n> a facility model of that size (tests/fixtures/facility) is made, read, drawn, checked and changed
 * with Python, with ?part=large&change=<n> it is only read and changed with Python, whatever the app's own limit is (P-2040): previewed,
 * approved, undone and changed in its form, and with ?part=large&read=<n> read by the jobs that take the whole model and
 * changed by a Python step. With &do=checks the model tools are measured on it, an IDS file through ifctester first, and with &do=schema
 * the check against the schema (P-2142). With &do=jobs or &do=rest the changes that ask for more are measured (many steps, a large removal, a library, an
 * IDS file; a table, the clean-up before sharing), with &file=dense or &file=text a file of short instances or of long texts (P-2087), and with ?part=large&linked=<n> a small road is drawn beside three linked ones of that size. With ?part=large&mb=<n>&do=open a model of walls is read and then opened, without Python in the page: its shapes, its 3D view, its
 * plans and its health, each with when it was, so that the most the browser held in it can be told, and with sums of what was read (P-3274). Each step says when it
 * begins, so that a page that dies tells where. Nothing is enforced but that no step is lost without a word. On GitHub: a commit whose
 * message has [perf-large], pushed to prov/<branch>, opens the page once for each size (.github/workflows/tests.yml).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const params = new URLSearchParams(location.search); const MB = Number(params.get('mb')) || 0; const LINKED = Number(params.get('linked')) || 0; const CHANGE = Number(params.get('change')) || 0; const READ = Number(params.get('read')) || 0; const JOBS = params.get('do') || ''; const FILE = params.get('file') || '';
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)); const log = (/** @type {string} */ s) => console.log('DATASPATIUM-LOG: perf: ' + s.replace(/\s*\n\s*/g, ' / '));
  const clock = () => new Date().toISOString().slice(11, 23); const /** @type {number[]} */ long = [];
  if ((PerformanceObserver.supportedEntryTypes || []).includes('longtask')) new PerformanceObserver((list) => { for (const e of list.getEntries()) long.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] });
  const /** @type {string[]} */ lost = [];
  // What held the page: the long tasks' times, and the browser's own profile of the step (tools/profiled_server.py), by function.
  const /** @type {Array<[number, number]>} */ held = []; const Profiler = /** @type {any} */ (globalThis).Profiler;
  if ((PerformanceObserver.supportedEntryTypes || []).includes('longtask')) new PerformanceObserver((list) => { for (const e of list.getEntries()) held.push([e.startTime, e.startTime + e.duration]); }).observe({ entryTypes: ['longtask'] });
  const profile = () => { try { return Profiler ? new Profiler({ sampleInterval: 10, maxBufferSize: 200000 }) : null; } catch (err) { log(`ingen profil: ${err}`); return null; } };
  /** The longest tasks, each with the functions it was in: where it was itself, and on the way there. @param {any} t the profiler's trace @param {number} start the step's */
  function holders(t, start) {
    const nameOf = (/** @type {any} */ f) => { const x = t.frames[f]; return `${x.name || '(namnlös)'}${x.resourceId === undefined ? '' : ` ${String(t.resources[x.resourceId]).split('/').pop()}:${x.line}:${x.column}`}`; };
    return held.slice().sort((a, b) => (b[1] - b[0]) - (a[1] - a[0])).slice(0, 5).map(([from, to]) => {
      const own = new Map(); const all = new Map(); let n = 0;
      for (const x of t.samples) {
        if (x.timestamp < from || x.timestamp > to) continue; n++; if (x.stackId === undefined) { own.set('(utan skript)', (own.get('(utan skript)') || 0) + 1); continue; }
        const seen = new Set(); let first = true; for (let id = x.stackId; id !== undefined; id = t.stacks[id].parentId) { const f = nameOf(t.stacks[id].frameId); if (first) { own.set(f, (own.get(f) || 0) + 1); first = false; } if (!seen.has(f)) { seen.add(f); all.set(f, (all.get(f) || 0) + 1); } }
      }
      const top = (/** @type {Map<string, number>} */ m) => Array.from(m).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([f, k]) => `${f} ${k}`).join(', ');
      return `${Math.round(to - from)} ms efter ${Math.round(from - start)} ms, ${n} prov: i ${top(own)} | genom ${top(all)}`;
    });
  }
  /** With &trace=1 tools/trace_layout.mjs follows these steps and says what held the page; of the linked models only the opening is measured then. */
  const TRACED = /: (öppna i|läs ur webbläsarens lagring$|geometrin$|modellens hälsa$)/;
  const TRACE = params.has('trace');
  async function traced(/** @type {string} */ word, /** @type {string} */ label) {
    if (!TRACE || !TRACED.test(label)) return;
    const count = () => Number(/** @type {any} */ (globalThis).dmTraced) || 0; const was = count(); const until = Date.now() + 240000;
    console.log(`DATASPATIUM-TRACE: ${word} ${label}`); while (count() === was && Date.now() < until) await wait(50);
  }
  /** A step, with its time and the page's long tasks; one that says nothing for `most` seconds is lost. @param {string} label @param {() => Promise<any>} work @param {number} [most] */
  async function step(label, work, most = 420) {
    await wait(300); log(`${label}: börjar`); const since = clock(); await traced('start', label); long.length = 0; held.length = 0; const watch = profile(); const from = performance.now(); let out = null; let said = '';
    const late = {}; let timer = /** @type {any} */ (0);
    try { out = await Promise.race([work(), new Promise((r) => { timer = setTimeout(() => r(late), most * 1000); })]); } catch (err) { said = `FEL ${String((err && err.message) || err).slice(-700)}`; }
    clearTimeout(timer); const until = clock(); if (out === late) { out = null; said = 'INGET SVAR'; lost.push(label); }
    const ms = Math.round(performance.now() - from); await wait(200); await traced('stop', label); const heap = /** @type {any} */ (performance).memory;
    log(`${label} ${ms} ms${said ? ': ' + said : ''}, långa uppgifter: ${long.length ? `${long.length} (längst ${long.slice().sort((a, b) => b - a).slice(0, 3).join(', ')} ms)` : 'inga'}, sidans heap ${heap ? Math.round(heap.usedJSHeapSize / 1e6) : '?'} MB`);
    const trace = watch ? await watch.stop() : null; if (trace && held.length) for (const x of holders(trace, from)) log(`${label}: sidan hölls ${x}`);
    if (JOBS === 'open') log(`minnestid ${label} UTC ${since} ${until}`);
    return said ? null : out;
  }
  // The same steps for tests/perf-work.js.
  D.define('tests/perf-step', [], () => ({ step, log, lost }));
  const card = () => { const gl = document.createElement('canvas').getContext('webgl2'); const x = gl && gl.getExtension('WEBGL_debug_renderer_info'); return x && gl ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : 'okänt'; };
  const IDS = '<?xml version="1.0" encoding="UTF-8"?>\n<ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://standards.buildingsmart.org/IDS http://standards.buildingsmart.org/IDS/1.0/ids.xsd"><info><title>Prov</title></info><specifications><specification name="Kantstenar har uppgift" ifcVersion="IFC4X3_ADD2" identifier="S1"><applicability minOccurs="1" maxOccurs="unbounded"><entity><name><simpleValue>IFCKERB</simpleValue></name></entity></applicability><requirements><property cardinality="required"><propertySet><simpleValue>SE-PROV-1_Data1</simpleValue></propertySet><baseName><simpleValue>Uppgift2</simpleValue></baseName></property></requirements></specification></specifications></ids>';
  /** An IDS file that asks every part of the road for three things it has and one it has not. */
  const WIDE = IDS.replace(/<specification .*<\/specification>/, ['COURSE', 'KERB', 'SIGN', 'RAILING'].map((x) => { const spec = (/<specification .*<\/specification>/.exec(IDS) || [''])[0].replace('IFCKERB', 'IFC' + x).replace('Kantstenar har uppgift', x); const need = (/<property .*<\/property>/.exec(spec) || [''])[0];
    return spec.replace(need, need + need.replace('Data1', 'Data2') + need.replace('Data1', 'Data3') + need.replace('Uppgift2', 'Saknas')); }).join(''));
  const facility = () => D.require('tests/fixtures/facility'); const importer = D.require('io/import'); const datasets = D.require('data/datasets');
  const change = (/** @type {number} */ id) => [{ tool: 'set_attributes', items: [{ id, description: 'Prov' }] }];
  const firstOf = async (/** @type {string} */ id) => Number((await (await datasets.ensureOpen(id)).engine.exec("select id from data where typ = 'IfcKerb' order by id limit 1"))[0].values[0][0]);

  if (MB && JOBS === 'open') test(`perf large: open ${MB} MB`, async (assert) => {
    await D.assets.loadScript('fixtures/wall-grid.js'); const of = `öppna ${MB} MB`; log(`${of}: minne enligt webbläsaren ${/** @type {any} */ (navigator).deviceMemory} GB, kärnor ${navigator.hardwareConcurrency}`);
    // About 745 bytes to a wall.
    const file = new File([D.require('tests/fixtures/wall-grid').ifcText({ walls: Math.round(MB * 1342 / 50) * 50 })], `vaggar-${MB}.ifc`); const model = D.require('data/model'); const draw = D.require('viz/model-draw'); const step9 = D.require('data/ifc-step');
    const meta = await step(`${of}: läs in`, () => importer.run(file, { format: 'model' }, null, `Väggar ${MB}`), 900); assert.ok(meta, 'the model is read');
    const sumOf = (/** @type {any} */ v) => D.require('platform/digest').sha256Hex(new TextEncoder().encode(JSON.stringify(v)));
    try {
      await step(`${of}: spara`, () => datasets.flushSaves()); await datasets.close(meta.id); step9.stop(); await wait(8000);
      const own = (await model.original(meta.id)).bytes; log(`${of}: ${(own.length / 1e6).toFixed(0)} MB`);
      const heads = await step(`${of}: läget på kartan`, () => D.require('data/model-links').headOf(meta.id)); log(`${of}: läget ${await sumOf(heads)}`);
      const meshes = await step(`${of}: geometrin`, () => draw.meshesOf(meta.id), 900); assert.ok(meshes, 'the shapes'); log(`${of}: ${meshes.elements} former, ${meshes.workers || 1} arbetare`);
      const host = document.createElement('div'); host.style.cssText = 'position:absolute; left:0; top:0; width:1000px; height:700px;'; document.body.appendChild(host);
      const hd = await step(`${of}: rita 3D`, () => draw.render(host, { datasetId: meta.id, meshes }, { width: 1000, height: 700, pixelRatio: 1 }));
      const plan = await step(`${of}: planerna`, () => step9.plan(own)); if (plan) { const sums = []; for (const st of plan.storeys) sums.push(await sumOf(st)); log(`${of}: planerna ${await sumOf(sums)}`); }
      const places = await step(`${of}: platserna`, () => step9.placements(own)); log(`${of}: platserna ${await sumOf(places)}`);
      const sums = await step(`${of}: tabellerna`, () => step9.tableSums(own)); log(`${of}: tabellerna ${await sumOf(sums)}`);
      await step(`${of}: modellens hälsa`, async () => { const r = await D.require('analysis/model-health').run(meta.id); return r || true; });
      if (hd) hd.destroy(); host.remove();
    } finally { await datasets.remove(meta.id).catch(() => {}); }
    assert.deepEqual(lost, [], 'every step ended with an answer'); return 'measured';
  }, 2400000, { serial: true });

  if (MB && JOBS !== 'open') test(`perf large: ${MB} MB`, async (assert) => {
    log(`${MB} MB: minne enligt webbläsaren ${/** @type {any} */ (navigator).deviceMemory} GB, kärnor ${navigator.hardwareConcurrency}, grafik ${card()}`);
    const road = await step(`${MB} MB: kärnan gör en väg`, () => facility().road()); assert.ok(road, 'the core made the road');
    const { parts, roads } = facility().many(road, MB); const file = new File(parts, `anlaggning-${MB}.ifc`); log(`${MB} MB: ${roads} vägar, ${roads * 1000} byggdelar, ${(file.size / 1e6).toFixed(0)} MB`);
    await step(`${MB} MB: förhandsvisa`, () => importer.preview(file, { format: 'model' }));
    const meta = await step(`${MB} MB: läs in`, () => importer.run(file, { format: 'model' }, null, `Anläggning ${MB}`), 900);
    if (meta) {
      try {
        await step(`${MB} MB: spara`, () => datasets.flushSaves());
        const kept = await step(`${MB} MB: läs ur webbläsarens lagring`, async () => { await datasets.close(meta.id); return (await datasets.ensureOpen(meta.id)).meta; }); if (kept) assert.equal(kept.rowCount, meta.rowCount, 'the same after it is opened again');
        const own = await step(`${MB} MB: filens byte`, () => D.require('data/model').original(meta.id)); if (own) assert.equal(own.bytes.length, file.size, 'the whole file is kept');
        const base = await step(`${MB} MB: databasen som fil`, async () => (await (await datasets.ensureOpen(meta.id)).engine.export()).byteLength); if (base) log(`${MB} MB: databasen ${(base / 1e6).toFixed(0)} MB`);
        const draw = D.require('viz/model-draw'); const meshes = await step(`${MB} MB: geometrin`, () => draw.meshesOf(meta.id), 900);
        if (meshes) {
          log(`${MB} MB: ritade ${meshes.elements}`); const host = document.createElement('div'); host.style.cssText = 'position:absolute; left:0; top:0; width:1000px; height:700px;'; document.body.appendChild(host);
          await step(`${MB} MB: rita 3D`, async () => { const hd = await draw.render(host, { datasetId: meta.id, meshes }, { width: 1000, height: 700, pixelRatio: 1 }); await wait(500); hd.destroy(); return true; }); host.remove();
        }
        await step(`${MB} MB: modellens hälsa`, async () => D.require('analysis/model-health').run(meta.id));
        const id = await firstOf(meta.id); const seen = await step(`${MB} MB: Python förhandsvisar en liten ändring`, () => D.require('data/ifc-ops').previewChangeset(meta.id, change(id)), 1200);
        if (seen) log(`${MB} MB: Python därav ${JSON.stringify(seen.report.times)}, fel ${seen.report.errors}`);
      } finally { await datasets.remove(meta.id).catch(() => {}); }
    }
    assert.deepEqual(lost, [], 'every step ended with an answer'); return 'measured';
  }, 5400000, { serial: true });

  if (CHANGE || READ) test(`perf large: Python with ${CHANGE || READ} MB`, async (assert) => {
    const of = `${CHANGE ? 'ändra' : 'läs'} ${CHANGE || READ} MB`; const sizes = D.require('data/model-size'); const limit = sizes.LIMITS.change; sizes.LIMITS.change = Infinity; let id = '';
    const bridge = (await D.ensure(['engines'], () => D.require('data/python-bridge'))).bridge; const model = D.require('data/model'); const recipes = D.require('data/recipes'); const ops = D.require('data/ifc-ops');
    // What Python's memory has grown to: it never shrinks, and 4096 MB is the most it can be.
    const grown = async () => { const r = await bridge.run('import pyodide_js\nfor name, n in (("HEAP8", 1), ("HEAPU8", 1), ("HEAPF64", 8), ("HEAP32", 4)):\n    try:\n        print(round(getattr(pyodide_js._module, name).length * n / 1e6))\n        break\n    except Exception:\n        pass'); log(`${of}: Pythons minne ${r.entries.filter((/** @type {any} */ e) => e.kind === 'stdout').map((/** @type {any} */ e) => e.text).join(' ').trim() || '?'} MB`); };
    const sum = async () => D.require('platform/digest').sha256Hex((await model.original(id)).bytes);
    try {
      const road = await step(`${of}: kärnan gör en väg`, () => facility().road()); assert.ok(road, 'the core made the road'); await grown();
      const { parts, roads } = facility().many(FILE === 'dense' ? facility().dense(road) : FILE === 'text' ? facility().texts(road) : road, CHANGE || READ); const file = new File(parts, `anlaggning-${CHANGE || READ}.ifc`); log(`${of}: ${roads} vägar, ${(file.size / 1e6).toFixed(0)} MB`);
      const meta = await step(`${of}: läs in`, () => importer.run(file, { format: 'model' }, null, `Anläggning ${CHANGE || READ}`), 900); assert.ok(meta, 'the model is read'); id = meta.id;
      const kerb = await firstOf(id); const before = await sum(); const own = (await datasets.get(id)).model;
      if (READ) {
        const failed = /** @type {string[]} */ ([]);
        const jobs = /** @type {Array<[string, () => Promise<any>]>} */ ([['grunduppgifter', () => ops.basicsOf(id)], ['topologi', () => ops.topologyOf(id)], ['regelmått', () => ops.ruleMeasuresOf(id)], ['skeden', () => ops.phasesOf(id)], ['klasser', () => ops.classReportOf(id)],
          ['native IFC', () => ops.nativeReportOf(id)], ['parametrar', () => ops.parametersOf(id, [kerb])], ['kopiera', () => ops.copyOf(id, [kerb])], ['redigera', () => ops.editInfoOf(id, kerb)], ['mallar', () => ops.templatesOf(id, [kerb])],
          ['Pythonsteg', () => recipes.apply(id, 'ifc_python', { code: `def step(model):\n    model.by_id(${kerb}).Description = "Prov"\n    return model` })]]);
        for (const [name, work] of jobs) { if (await step(`${of}: ${name}`, async () => { await work(); return true; }, 900) === null) failed.push(name); await grown(); }
        assert.deepEqual(failed, [], 'every job answered'); return 'measured';
      }
      if (JOBS) {
        // One after another in the same Python, as a person works; one that fails is tried again alone, in a Python started anew.
        const failed = /** @type {string[]} */ ([]); const rows = await model.rowsOf(id, "select id, guid from data where typ = 'IfcKerb' order by id"); const signs = await model.rowsOf(id, "select id from data where typ = 'IfcSign' order by id limit 300"); const part = String((await model.rowsOf(id, "select guid from data where typ = 'IfcRoadPart' order by id limit 1"))[0].guid);
        const seen = async (/** @type {any[]} */ steps, /** @type {any} */ options) => { try { const r = (await ops.previewChangeset(id, steps, options)).report; log(`${of}: ${steps.length} steg, nya ${r.created.length}, ändrade ${r.changed.length}, borttagna ${r.deleted.length}, fel ${r.errors}, därav ${JSON.stringify(r.times)}${r.ids ? ', IDS ' + JSON.stringify(r.ids).slice(0, 300) : ''}`); assert.ok(!r.ids || (!r.ids.error && r.ids.passed === 1), 'the IDS file is tried: ' + JSON.stringify(r.ids)); assert.equal(r.errors, 0, 'no errors: ' + JSON.stringify(r.findings).slice(0, 400)); return true; } finally { ops.forgetPreview(); } };
        const TYPE = '1provbibliotekstyp0001'; const lib = CHANGE > 300 ? 40 : 100; const cut = (/** @type {number} */ from, /** @type {number} */ size) => seen([0, 1, 2].map((n) => ({ tool: 'delete_elements', ids: rows.slice(from + n * size, from + (n + 1) * size).map((/** @type {any} */ x) => x.id), confirm: true })), {});
        /** A model tool of Analysera, with what it said. @param {string} name @param {any} [params] @param {string} [xml] */
        const tool = async (name, params = {}, xml = '') => {
          if (xml) { params.ids = '/data/ids/' + params.ids; await bridge.writeFile(params.ids, new TextEncoder().encode(xml)); }
          const out = await bridge.ifcTool(id, name, params); log(`${of}: ${name}: ${out.total} rader${out.summary && out.summary.checks ? `, ${out.summary.checks} prov, ${out.summary.checks_fail} underkända` : ''}`); return out.rows.length === out.total;
        };
        const jobs = /** @type {Record<string, Array<[string, () => Promise<any>]>>} */ ({
          jobs: [['ändring i många steg', () => seen([...signs.map((/** @type {any} */ x, /** @type {number} */ i) => ({ tool: 'set_attributes', items: [{ id: x.id, description: `Prov ${i}` }] })), { tool: 'set_properties', ids: rows.slice(0, 300).map((/** @type {any} */ x) => x.id), pset: 'SE-PROV-1_Data1', properties: { Uppgift2: 'Ny' } },
            { tool: 'create_elements', operation: 'create_element', common: { storey: part, ifc_class: 'IfcKerb', z: 0, rotation: 0 }, items: Array.from({ length: 200 }, (_x, i) => ({ name: `Ny ${i}`, at: [i * 5, 9], shape: { profile: 'rectangle', x: 5, y: 0.15, depth: 0.3, along: 'z' } })) }], {})],
          ['liten borttagning', () => cut(1800, 50)], ['stor borttagning', () => cut(300, 500)],
          [`ändring med ett bibliotek på ${lib} MB`, async () => {
            const { parts: pieces } = facility().many(road, lib, 5000); const end = /** @type {Blob} */ (pieces.pop()); const head = await pieces[0].text(); const history = (/^#(\d+)=IFCOWNERHISTORY/m.exec(head) || [])[1]; pieces.push(new Blob([`#99999999=IFCWALLTYPE('${TYPE}',${history ? '#' + history : '$'},'YV-1',$,$,$,$,$,$,.SOLIDWALL.);\n`]), end);
            const m = await importer.run(new File(pieces, 'bibliotek.ifc'), { format: 'model' }, null, 'Biblioteket'); try { const x = (await model.rowsOf(m.id, "select guid from data where typ = 'IfcSign' limit 1"))[0].guid; return await seen([{ tool: 'append_type', library: m.id, type: TYPE }, { tool: 'append_element', library: m.id, element: x, storey: part, at: [3, 12] }], {}); } finally { await datasets.remove(m.id); }
          }],
          ['ändring mot en IDS-fil', () => seen(change(kerb), { ids: { name: 'prov.ids', text: IDS } })]],
          checks: [['IDS-kontroll', () => tool('ids', { ids: 'smal.ids' }, IDS)], ['IDS-kontroll av alla byggdelar', () => tool('ids', { ids: 'bred.ids' }, WIDE)], ['strukturen', () => tool('structure')], ['alla byggdelar', () => tool('elements')],
            ['egenskaper', () => tool('psets', { ifc_class: 'IfcKerb', qtos: true })], ['urval', () => tool('select', { query: 'IfcKerb, SE-PROV-1_Data1.Uppgift2 != NULL' })], ['mått på formen', () => tool('geometry', { ifc_class: 'IfcSign' })], ['IDS-kontroll en gång till', () => tool('ids', { ids: 'bred.ids' }, WIDE)]],
          schema: [['kontroll mot schemat', () => tool('validate')]],
          rest: [['tabell till modellen', async () => { const table = await datasets.create({ name: 'Provtabell', columns: ['guid', 'beskrivning', 'SE-PROV-1_Egen.Uppgift'].map((name) => ({ name, type: 'text' })), rows: rows.slice(0, 5000).map((/** @type {any} */ x, /** @type {number} */ i) => [x.guid, `Rad ${i}`, `Värde ${i}`]) }); try { const r = await recipes.apply(id, 'ifc_apply_table', { table: table.id, key: 'guid' }); await recipes.undo(id); return r; } finally { await datasets.remove(table.id); } }],
          ['rensning inför delning', async () => { const scan = await D.ensure(['dela'], () => D.require('data/share-scan')); const out = await scan.copy(id, { ifc: { persons: 'hash', organizations: 'hash', owner: 'remove', header: 'remove', actors: 'remove', text: 'remove', matches: ['Värde 100'] } }); log(`${of}: kopian ${(out.byteLength / 1e6).toFixed(0)} MB`); return true; }]],
        });
        for (const [name, work] of jobs[JOBS]) {
          let ok = await step(`${of}: ${name}`, work, JOBS === 'schema' ? 2600 : 1200); await grown().catch(() => log(`${of}: Python svarar inte`));
          if (!ok && JOBS === 'schema') failed.push(name); else if (!ok) { await bridge.restart(); ok = await step(`${of}: ${name}, ensam i ny Python`, work, 1200); await grown().catch(() => log(`${of}: Python svarar inte`)); failed.push(name + (ok ? ' (bara i rad)' : '')); if (!ok) await bridge.restart(); }
        }
        assert.deepEqual(failed, [], 'every job answered'); return 'measured';
      }
      const told = (/** @type {any} */ seen) => log(`${of}: därav ${JSON.stringify(seen.times)}, fel ${seen.errors}, förluster ${JSON.stringify(seen.losses)}`);
      const seen = await step(`${of}: förhandsvisa en liten ändring`, () => ops.previewChangeset(id, change(kerb)), 1500); assert.ok(seen, 'the preview'); told(seen.report);
      // The models are open now (P-2312): another change of the same file, and then the approval. Asking for the memory lets them go.
      const again = await step(`${of}: förhandsvisa en annan ändring efter den`, () => ops.previewChangeset(id, [{ tool: 'set_attributes', items: [{ id: kerb, description: 'Annat' }] }]), 1500); assert.ok(again, 'the preview after it'); told(again.report); log(`${of}: öppna modeller ${JSON.stringify(again.report.kept)}`);
      const done = await step(`${of}: godkänn den`, () => recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify(change(kerb)) }), 1500); await grown(); assert.ok(done, 'the approval');
      const word = async () => (await model.rowsOf(id, `select beskrivning from data where id = ${kerb}`))[0].beskrivning; assert.equal(await word(), 'Prov', 'the table has it');
      assert.ok((await datasets.log(id)).some((/** @type {any} */ e) => JSON.stringify(e).includes('ifc_changeset')), 'the log has it'); assert.ok(recipes.canUndo(id), 'it can be undone');
      assert.ok(await step(`${of}: ångra`, async () => { await recipes.undo(id); return true; }, 600), 'the undo'); assert.ok(await word() !== 'Prov', 'undone in the table'); assert.equal(await sum(), before, 'the file is as it was, to the byte');
      // A change that makes and removes: a new kerb, and another taken away.
      const other = Number((await model.rowsOf(id, `select id from data where typ = 'IfcKerb' and id > ${kerb} order by id limit 1`))[0].id); const part = String((await model.rowsOf(id, "select guid from data where typ = 'IfcRoadPart' order by id limit 1"))[0].guid);
      const more = await step(`${of}: förhandsvisa en ny och en borttagen kantsten`, () => ops.previewChangeset(id, [{ tool: 'create_element', storey: part, ifc_class: 'IfcKerb', name: 'Ny', z: 0, rotation: 0, at: [2, 9], shape: { profile: 'rectangle', x: 5, y: 0.15, depth: 0.3, along: 'z' } }, { tool: 'delete_elements', ids: [other], confirm: true }]), 1500);
      await grown(); assert.ok(more, 'the second preview'); told(more.report); const made = more.report.created.map((/** @type {any} */ x) => x.id); log(`${of}: högsta id ${own.maxId}, nya ${made.join()}`); assert.ok(made.length && made.every((/** @type {number} */ n) => n > own.maxId), 'the new element has an id above all before it');
      ops.forgetPreview();
    } finally { sizes.LIMITS.change = limit; if (id) await datasets.remove(id).catch(() => {}); }
    assert.deepEqual(lost, [], 'every step ended with an answer'); return 'measured';
  }, 5400000, { serial: true });

  if (LINKED) test(`perf large: linked models of ${LINKED} MB`, async (assert) => {
    const made = /** @type {string[]} */ ([]); const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:0; top:0; width:1400px; height:900px;'; document.body.appendChild(root);
    const until = async (/** @type {() => any} */ fn, /** @type {string} */ what, ms = 400000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('not shown: ' + what); await wait(20); } };
    try {
      const road = await step('länkade: kärnan gör en väg', () => facility().road()); assert.ok(road, 'the core made the road');
      const own = await importer.run(new File([road], 'vag.ifc'), { format: 'model' }, null, 'Vägen'); made.push(own.id); const hosts = [['vägen', own.id]]; const links = [];
      // Two real models of buildings, when tools/fetch_service_models.py has brought them.
      for (const name of ['duplex', 'housing']) { const res = await fetch(`../.tmp/service-models/${name}.ifc`).catch(() => null); if (!res || !res.ok) { log(`länkade: ${name} finns inte`); continue; } const blob = await res.blob(); const m = await step(`länkade: läs in ${name}`, () => importer.run(new File([blob], name + '.ifc'), { format: 'model' }, null, name)); made.push(m.id); hosts.push([name, m.id]); }
      for (let i = 0; i < 3; i++) { const { parts, roads } = facility().many(road, LINKED, 1000 * (i + 1)); const m = await step(`länkade: läs in ${i + 1}, ${roads} vägar`, () => importer.run(new File(parts, `lank${i + 1}.ifc`), { format: 'model' }, null, `Länk ${i + 1}`)); made.push(m.id); links.push(m.id); }
      await D.ensure(['draw'], () => D.require('data/model-links')); await D.ensure(['kontrollera', 'ai', 'bearbeta']);
      // The checks while drawing, as the panel runs them after each preview made with Python.
      const changes = D.require('data/check-changes'); const ops = D.require('data/ifc-ops'); const anyOf = async (/** @type {string} */ x) => Number((await (await datasets.ensureOpen(x)).engine.exec("select id from data where kategori = 'byggdel' order by id limit 1"))[0].values[0][0]);
      for (const [name, x] of TRACE ? [] : hosts) {
        const seen = await step(`länkade: ${name}: Python förhandsvisar`, async () => ops.previewChangeset(x, change(await anyOf(x)))); if (!seen) continue; log(`länkade: ${name}: ${(seen.bytes.length / 1e6).toFixed(1)} MB, Python därav ${JSON.stringify(seen.report.times)}`);
        for (const n of [1, 2]) { const got = await step(`länkade: ${name}: designkontrollerna medan jag ritar, gång ${n}`, () => changes.compare(x, seen.bytes, ['design'])); if (got) log(`länkade: ${name}: nya ${got.came}, borta ${got.gone}, kvar ${got.stays}, fel ${got.checks.map((/** @type {any} */ c) => c.error).join()}`); }
        ops.forgetPreview();
      }
      // In the app, a real building with the others linked: opened, the findings of all of them as marks, a preview with Python and the check by itself.
      const [, main] = hosts[1] || hosts[0]; const beside = links.concat(hosts.slice(2).map((h) => h[1])); await D.require('data/model-links').write(main, beside);
      const shell = await D.require('app').start(root); const at = (/** @type {string} */ q) => /** @type {any} */ (root.querySelector(q));
      await step('länkade: öppna i Bearbeta', async () => { shell.store.set({ selectedId: main }); shell.activate('bearbeta'); await until(() => at(`dm-switch[data-model-file="${beside.length}"]`), 'the files'); await until(() => at('.dm-model-host canvas'), 'the model'); await wait(3000); return true; }, 500);
      if (TRACE) return 'followed';
      await step('länkade: Fynd i vyn för den egna modellen', async () => { shell.store.set({ openModelFindings: { datasetId: main } }); shell.activate('hantera'); await wait(300); shell.activate('bearbeta'); await until(() => at('[data-finding-count]'), 'the findings'); log(`länkade: fynd ${at('[data-finding-count]').getAttribute('data-finding-count')}`); return true; }, 500);
      await step('länkade: Fynd i vyn med de länkade', async () => { const sw = at('dm-switch[data-finding-linked]'); sw.checked = true; sw.dispatchEvent(new Event('change')); await wait(100); await until(() => at('[data-finding-count]'), 'the findings of all'); log(`länkade: fynd med länkade ${at('[data-finding-count]').getAttribute('data-finding-count')}`); return true; }, 900);
      const idb = D.require('platform/storage/idb'); await idb.setSetting('checks.while-drawing', true); const card = D.require('ui/bearbeta/ai-panel').create({ shell: { log: (/** @type {string} */ m) => log('loggen: ' + m) } }, { datasetId: main, mode: 'change', preview: () => {}, changesApart: true }); document.body.appendChild(card.changesEl);
      try {
        card.add('set_attributes', { items: [{ id: await anyOf(main), description: 'Prov' }] }); await step('länkade: panelens förhandsvisning', async () => { await card.preview(); return true; });
        await step('länkade: kontrollen av sig själv i panelen', async () => { const el = card.changesEl; const done = () => el.querySelector('[data-check-auto-off]') || (el.querySelector('[data-check-changes*=","]') && !el.querySelector('[data-check-before]')); await until(done, 'the check by itself', 60000); const off = el.querySelector('[data-check-auto-off]'); log(`länkade: panelen säger ${off ? off.textContent : el.querySelector('[data-check-changes]').getAttribute('data-check-changes')}`); return true; });
      } finally { await idb.setSetting('checks.while-drawing', false); card.changesEl.remove(); card.destroy(); }
    } finally { root.remove(); for (const x of made) await datasets.remove(x).catch(() => {}); }
    assert.deepEqual(lost, [], 'every step ended with an answer'); return 'measured';
  }, 5400000, { serial: true });
})();

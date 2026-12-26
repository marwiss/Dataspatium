// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Jämför versioner with a large real model (P-1843; data/model-diff, engines/ifc `shapes`), measured on demand: tests/perf.html?part=compare
 * over localhost, after tools/fetch_service_models.py. Two other versions are made of the model here: one where some elements have another
 * shape and some have moved, and one where every shape is written anew besides, as another program's export is, so that every element's
 * triangles have to be compared. Both are compared with IFClite and with web-ifc, and what changed is known. On GitHub: a commit whose
 * message has [perf-compare].
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const FOLDER = '../.tmp/service-models/'; const EACH = 50;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const log = (s) => console.log('DATASPATIUM-LOG: perf: ' + s);
  const /** @type {number[]} */ long = [];
  if (typeof PerformanceObserver === 'function' && (PerformanceObserver.supportedEntryTypes || []).includes('longtask')) new PerformanceObserver((list) => { for (const e of list.getEntries()) long.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] });

  // The scripts that held the page, by name (over localhost, Edge only), as in tests/perf-model.js.
  const /** @type {Array<{ms: number, at: string}>} */ held = [];
  if (typeof PerformanceObserver === 'function' && (PerformanceObserver.supportedEntryTypes || []).includes('long-animation-frame')) {
    new PerformanceObserver((list) => {
      for (const e of /** @type {any[]} */ (list.getEntries())) {
        const scripts = (e.scripts || []).reduce((n, x) => n + x.duration, 0); if (e.duration >= 50 && scripts < e.duration / 2) held.push({ ms: Math.round(e.duration), at: `frame without a script: ${Math.round(scripts)} ms in scripts` });
        for (const x of e.scripts || []) if (x.duration >= 30) held.push({ ms: Math.round(x.duration), at: `${String(x.sourceURL || '').split('/').slice(-2).join('/')}:${x.sourceCharPosition} ${x.sourceFunctionName || ''} (${x.invoker || x.invokerType})` });
      }
    }).observe({ type: 'long-animation-frame' });
  }
  /** With ?trace=1 only the large model is opened, and tools/trace_layout.mjs follows each step and says what held the page. */
  const TRACE = new URLSearchParams(location.search).has('trace');
  async function traced(word, label) {
    if (!TRACE || !/: (välj i Hantera|öppna i Rita|visa 2D)$/.test(label)) return;
    const count = () => Number(/** @type {any} */ (globalThis).dmTraced) || 0; const was = count(); const until = Date.now() + 120000;
    console.log(`DATASPATIUM-TRACE: ${word} ${label}`); while (count() === was && Date.now() < until) await wait(50);
  }
  async function step(label, work) {
    await wait(300); await traced('start', label); long.length = 0; held.length = 0; const t0 = performance.now(); const out = await work(); const ms = Math.round(performance.now() - t0); await wait(200); await traced('stop', label);
    log(`${label} ${ms} ms, långa uppgifter: ${long.length ? `${long.length} (längst ${long.slice().sort((a, b) => b - a).slice(0, 3).join(', ')} ms)` : 'inga'}`);
    for (const x of held.slice().sort((a, b) => b.ms - a.ms).slice(0, 6)) log(`${label}: ${x.ms} ms ${x.at}`);
    return out;
  }

  /**
   * The model with EACH elements given a box instead of their shape and EACH others moved. @param {string} text @param {boolean} anew every shape written anew too
   * @returns {{text: string, shaped: number[], moved: number[]}} the STEP ids, the same in both versions
   */
  function changed(text, anew) {
    const field = "(?:'(?:[^']|'')*'|[^',]*)"; const line = new RegExp(`^(#(\\d+)\\s*=\\s*IFC(?:FLOWSEGMENT|DUCTSEGMENT|PIPESEGMENT|FLOWTERMINAL|AIRTERMINAL)\\((?:${field},){5})(#\\d+),(#\\d+)`, 'gm');
    const all = Array.from(text.matchAll(line)); const body = (/^#\d+\s*=\s*IFCSHAPEREPRESENTATION\((#\d+),'Body'/m.exec(text) || [])[1];
    const far = Math.max(1, Math.floor(all.length / (2 * EACH))); const some = all.filter((_m, i) => i % far === 0).slice(0, 2 * EACH);
    let id = Math.max(...Array.from(text.matchAll(/^#(\d+)\s*=/gm), (m) => Number(m[1])).reduce((a, n) => [Math.max(a[0], n)], [0])); const more = []; const add = (x) => { more.push(`#${++id}=${x};`); return '#' + id; };
    const box = add(`IFCEXTRUDEDAREASOLID(${add('IFCRECTANGLEPROFILEDEF(.AREA.,$,$,1234.,567.)')},$,${add('IFCDIRECTION((0.,0.,1.))')},891.)`);
    const shaped = []; const moved = []; const swap = new Map();
    some.forEach((m, i) => {
      if (i % 2) { moved.push(Number(m[2])); swap.set(m[0], `${m[1]}${add(`IFCLOCALPLACEMENT(${m[3]},${add(`IFCAXIS2PLACEMENT3D(${add('IFCCARTESIANPOINT((500.,0.,0.))')},$,$)`)})`)},${m[4]}`); return; }
      shaped.push(Number(m[2])); swap.set(m[0], `${m[1]}${m[3]},${add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${body},'Body','SweptSolid',(${box}))`)}))`)}`);
    });
    let out = text.replace(line, (m) => swap.get(m) || m);
    if (anew) out = out.replace(/IFCPRODUCTDEFINITIONSHAPE\(\$,/g, "IFCPRODUCTDEFINITIONSHAPE('Form',");
    const end = out.lastIndexOf('ENDSEC;'); return { text: out.slice(0, end) + more.join('\n') + '\n' + out.slice(end), shaped, moved };
  }

  /** The model with a work schedule of so many tasks, each with an element, and as many cost items, as the file's schema writes them; every tenth ends another day in the later version. @param {string} text @param {number} tasks @param {boolean} later */
  function planned(text, tasks, later) {
    const on = Array.from(text.matchAll(/^#(\d+)\s*=\s*IFC(?:FLOWSEGMENT|DUCTSEGMENT|PIPESEGMENT|FLOWTERMINAL|AIRTERMINAL)\(/gm), (m) => m[1]); const end = text.lastIndexOf('ENDSEC;'); const out = [];
    let id = 900000000; const add = (x) => { out.push(`#${++id}=${x};`); return '#' + id; }; const gid = (k, n) => `'1${k}${String(n).padStart(20, '0')}'`;
    // IFC2X3 gives a task its days in an IfcScheduleTimeControl, by dates that are records.
    if (/FILE_SCHEMA\s*\(\s*\(\s*'IFC2X/.test(text.slice(0, 5000))) {
      const days = [2, 6, 9].map((d) => add(`IFCCALENDARDATE(${d},3,2026)`)); const plan = add(`IFCWORKSCHEDULE(${gid('S', 0)},$,'Tidplan',$,$,'P1',${days[0]},$,$,$,$,${days[0]},$,.PLANNED.,$)`); const cost = add(`IFCCOSTSCHEDULE(${gid('K', 0)},$,'Kalkyl',$,$,$,$,$,$,$,$,'K1',.BUDGET.)`); const items = []; let last = '';
      for (let i = 1; i <= tasks; i++) {
        const task = add(`IFCTASK(${gid('T', i)},$,'Uppgift ${i}',$,$,'${i}',$,$,.F.,$)`); const time = add(`IFCSCHEDULETIMECONTROL(${gid('C', i)},$,$,$,$,$,$,$,${days[0]},$,$,$,${days[later && i % 10 === 0 ? 2 : 1]},432000.,$,$,$,$,.F.,$,$,$,$)`);
        add(`IFCRELASSIGNSTASKS(${gid('R', i)},$,$,$,(${task}),$,${plan},${time})`); add(`IFCRELASSIGNSTOPROCESS(${gid('P', i)},$,$,$,(#${on[i % on.length]}),$,${task},$)`); if (last) add(`IFCRELSEQUENCE(${gid('Q', i)},$,$,$,${last},${task},0.,.FINISH_START.)`); last = task; items.push(add(`IFCCOSTITEM(${gid('I', i)},$,'Post ${i}',$,$)`));
      }
      add(`IFCRELASSIGNSTOCONTROL(${gid('R', 0)},$,$,$,(${items.join(',')}),$,${cost})`); return new TextEncoder().encode(text.slice(0, end) + out.join('\n') + '\n' + text.slice(end));
    }
    const plan = add(`IFCWORKSCHEDULE(${gid('S', 0)},$,'Tidplan',$,$,$,'2026-01-01T00:00:00',$,$,$,$,'2026-03-01T00:00:00',$,.PLANNED.)`); const cost = add(`IFCCOSTSCHEDULE(${gid('K', 0)},$,'Kalkyl',$,$,$,.BUDGET.,$,$,$)`); const all = []; const items = [];
    for (let i = 1; i <= tasks; i++) {
      const time = add(`IFCTASKTIME($,$,$,$,'P5D','2026-03-02T00:00:00','2026-03-${later && i % 10 === 0 ? '09' : '06'}T00:00:00',$,$,$,$,$,$,$,$,$,$,$,$,$)`); const task = add(`IFCTASK(${gid('T', i)},$,'Uppgift ${i}',$,$,'${i}',$,$,$,.F.,$,${time},.CONSTRUCTION.)`); all.push(task);
      add(`IFCRELASSIGNSTOPROCESS(${gid('P', i)},$,$,$,(#${on[i % on.length]}),$,${task},$)`); if (i > 1) add(`IFCRELSEQUENCE(${gid('Q', i)},$,$,$,${all[i - 2]},${task},$,.FINISH_START.,$)`);
      items.push(add(`IFCCOSTITEM(${gid('I', i)},$,'Post ${i}',$,$,'${i}',$,(${add(`IFCCOSTVALUE($,$,IFCMONETARYMEASURE(${100 + i}.),$,$,$,$,$,$,$)`)}),(${add("IFCQUANTITYAREA('NetArea',$,$,10.,$)")}))`));
    }
    add(`IFCRELASSIGNSTOCONTROL(${gid('R', 1)},$,$,$,(${all.join(',')}),$,${plan})`); add(`IFCRELASSIGNSTOCONTROL(${gid('R', 2)},$,$,$,(${items.join(',')}),$,${cost})`);
    return new TextEncoder().encode(text.slice(0, end) + out.join('\n') + '\n' + text.slice(end));
  }

  /** The model opened in Rita, in 3D and then in 2D. @param {string} id */
  async function opened(id) {
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:0; top:0; width:1400px; height:900px;'; document.body.appendChild(root);
    try {
      const shell = await D.require('app').start(root); await wait(1000); const until = Date.now() + 300000;
      const shown = async (fn, what) => { for (;;) { const el = fn(); if (el) return el; if (Date.now() > until) throw new Error('not shown: ' + what); await wait(20); } };
      shell.activate('hantera'); await wait(500);
      await step('housing: välj i Hantera', async () => { shell.store.set({ selectedId: id }); await shown(() => root.querySelector(`[data-dataset-page="${id}"] .dm-card`), 'the page'); await wait(500); });
      await step('housing: öppna i Rita', async () => { shell.store.set({ selectedId: id }); shell.activate('rita'); await shown(() => root.querySelector('.dm-model-host canvas'), 'the model'); await wait(3000); });
      await step('housing: visa 2D', async () => { root.querySelector('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:2d' } })); await shown(() => { const el = /** @type {any} */ (root.querySelector('[data-model-plan] .dm-model-plan-map')); return el && el._dmStorey; }, 'the plan'); await wait(3000); });
    } finally { root.remove(); }
  }

  /** The core's comparison and the app's own, timed with Python on, and whether they pair alike. @param {string} say @param {string} was @param {string} now @param {string[]} wrong */
  async function withCore(say, was, now, wrong) {
    // The core reads and describes every element of a file written anew: 20 minutes for the housing in the browser (2026-12-26).
    if (/^housing.*skrivet/.test(say)) { log(`${say}: compare_versions mäts inte`); return; }
    const modelDiff = D.require('data/model-diff'); await D.ensure(['engines', 'ai'], () => null); const { bridge } = D.require('data/python-bridge');
    if (bridge.state !== 'ready') await step(`${say}: starta Python med IfcOpenShell`, () => D.require('data/ifc-ops').coreRead('suspect_classes', [was], {}));
    const said = await step(`${say}: compare_versions`, () => D.require('data/ifc-ops').coreRead('compare_versions', [was, now], {}));
    log(`${say}: compare_versions: säkra ${said.replaced_count || said.replaced.length}, osäkra ${said.replaced_unsure_count || (said.replaced_unsure || []).length}, ej ritade ${said.undrawn || 0}, läste ${said.read}`);
    const own = await step(`${say}: jämför med Python igång`, () => modelDiff.diff(now, { datasetId: was }, { full: true }));
    log(`${say}: appens ${JSON.stringify(own.anew)}`);
    const a = new Map(own.renewed.map((e) => [e.guid, `${e.guidThere} ${e.sure} ${e.why}`])); const b = new Map([['replaced', true], ['replaced_unsure', false]].flatMap(([key, sure]) => (said[String(key)] || []).map((x) => [x.new, `${x.old} ${sure} ${x.why}`])));
    const apart = Array.from(new Set([...a.keys(), ...b.keys()])).filter((g) => a.get(g) !== b.get(g));
    log(`${say}: olika i ${apart.length} par${apart.length ? ': ' + apart.slice(0, 5).map((g) => `${g} appen ${a.get(g)}, kärnan ${b.get(g)}`).join('; ') : ''}`);
    // The core draws at most 1000 of each version, so only where it drew all of them must the two be alike.
    if (apart.length && !said.undrawn) wrong.push(`${say}: the core and the app pair ${apart.length} otherwise`);
  }

  const real = (name, file) => test('perf compare: ' + name, async (assert) => {
    const res = /^http/.test(location.protocol) ? await fetch(FOLDER + file) : null; if (!res || !res.ok) return 'skipped: run tools/fetch_service_models.py and open the page over localhost';
    const datasets = D.require('data/datasets'); const modelDiff = D.require('data/model-diff'); const importer = D.require('io/import'); const text = await res.text(); const wrong = [];
    const ifc = await D.ensure(['draw'], () => D.require('engines/ifc')); const before = await ifc.engine(); const run = (f, as) => importer.run(f, { format: 'model' }, null, as);
    // Made before the step is timed: a person's file lies on the disk, and writing one of 96 MB out of a text is this page's own work.
    const fileOf = (t) => new File([t], name + '.ifc'); const first = fileOf(text);
    const was = await step(`${name}: läs in`, () => run(first, name));
    try {
      await step(`${name}: läs originalet`, () => D.require('data/model').original(was.id));
      if (name === 'housing' && !TRACE) {
        const blob = await step('housing: exportera originalet', async () => (await D.require('io/export').exportDataset(was.id, 'model-original')).blob);
        const { bridge } = await D.ensure(['engines'], () => D.require('data/r-bridge')); await bridge.start(); const bytes = new Uint8Array(await blob.arrayBuffer());
        await step('housing: skriv filen till R', () => bridge.writeFile('/tmp/large.ifc', bytes));
        const back = await step('housing: läs filen ur R', () => bridge.readFile('/tmp/large.ifc')); assert.equal(back.length, bytes.length); await bridge.removeFile('/tmp/large.ifc');
      }
      for (const anew of TRACE ? [] : [false, true]) {
        const say = `${name}, ${anew ? 'allt skrivet på nytt' : 'bara ändringarna'}`; const made = changed(text, anew); assert.ok(made.shaped.length >= 20 && made.moved.length >= 20, `${made.shaped.length} and ${made.moved.length}`);
        // The places and the marks of both files, for the products that a changed record leads to and for every one of them (P-2310).
        const step2 = await D.ensure(['step'], () => D.require('data/ifc-step')); const bits = [new TextEncoder().encode(made.text), new TextEncoder().encode(text)]; const parts = await step(`${say}: lägen och former, de berörda`, () => step2.shapesOfTwo(bits[0], bits[1])); const every = await step(`${say}: lägen och former, alla`, () => step2.shapesOfTwo(bits[0], bits[1], true));
        const other = (/** @type {any} */ x, /** @type {string} */ key) => Object.keys(x.here[key]).filter((g) => x.there[key][g] !== undefined && JSON.stringify(x.here[key][g]) !== JSON.stringify(x.there[key][g])).sort();
        log(`${say}: läste ${parts.whole ? 'alla' : Object.keys(parts.here.places).length} av ${Object.keys(every.here.places).length}`); for (const key of ['places', 'marks']) if (JSON.stringify(other(parts, key)) !== JSON.stringify(other(every, key))) wrong.push(`${say}: the ${key} of a part differ from those of every product`);
        const next = fileOf(made.text); const now = await step(`${say}: läs in den nya`, () => run(next, name + ' ny'));
        try {
          for (const engine of ['ifclite', 'web-ifc']) {
            await ifc.setEngine(engine); const d = await step(`${say}: jämför med ${engine}`, () => modelDiff.diff(now.id, { datasetId: was.id })).catch((err) => { wrong.push(`${say}, ${engine}: ${String((err && err.stack) || err).slice(0, 400)}`); return null; }); if (!d) continue;
            const row = (list, ids) => { const got = new Set(list.map(Number)); const want = new Set(ids); return { rätt: ids.filter((x) => got.has(x)).length, saknas: ids.filter((x) => !got.has(x)).length, över: Array.from(got).filter((x) => !want.has(x)).length }; };
            const form = row(d.ids.shape, made.shaped); const place = row(d.ids.moved, made.moved);
            log(`${say}: ${engine}: element ${d.counts.here}, prövade ${d.shapes && d.shapes.looked}, form ${JSON.stringify(form)}, flyttade ${JSON.stringify(place)}, utan svar ${d.shapes && d.shapes.unsure}, ändrade ${d.counts.changed}`);
            if (!d.shapes || form.över || place.saknas || place.över) wrong.push(`${say}, ${engine}: ${JSON.stringify([form, place])}`);
            if (d.shapes && form.saknas > d.shapes.unsure) wrong.push(`${say}, ${engine}: ${form.saknas} new shapes neither found nor said to be without an answer`);
            if (!anew && d.shapes && d.shapes.unsure) wrong.push(`${say}, ${engine}: ${d.shapes.unsure} without an answer`);
          }
        } finally { await datasets.remove(now.id).catch(() => {}); }
      }
      // What the comparison takes for the groups, the schedules and the costs alone, without and with many of them (P-2098).
      if (!TRACE) {
        const plan = D.require('data/plan-diff'); const group = D.require('data/group-diff');
        // Each file read through once, as the comparison does it, and by the groups and the plans for themselves, as before P-2184.
        const twice = async (/** @type {Uint8Array} */ f) => ({ groups: await group.groupsOf(f), plans: await plan.plansOf(f) });
        const both = (a, b, how = plan.allOf) => async () => { const x = await how(a); const y = await how(b); return { groups: group.compare(x.groups, y.groups), plans: Object.fromEntries(plan.KINDS.map((k) => [k, group.compare(x.plans[k], y.plans[k], { strict: true })])) }; };
        const bare = new TextEncoder().encode(text); const none = await step(`${name}: grupper, tidplaner och kalkyler`, both(bare, bare)); assert.equal(none.groups.changed.length, 0);
        const many = [planned(text, 5000, true), planned(text, 5000, false)]; await step(`${name}: 5000 uppgifter och poster, läst två gånger`, both(many[0], many[1], twice)); await step(`${name}: 5000 uppgifter och poster, läst en gång`, both(many[0], many[1])); many.length = 0;
        for (const n of [500, 5000]) { const d = await step(`${name}: grupper, tidplaner och kalkyler, ${n} uppgifter och ${n} poster`, both(planned(text, n, true), planned(text, n, false))); assert.deepEqual([d.plans.schedules.here, d.plans.schedules.changed.length, d.plans.costs.here, d.plans.costs.changed.length], [n + 1, n / 10, n + 1, 0]); }
      }
      // A delivery where every fifth element got another GlobalId (P-1938): each has to find its own again.
      // Written by the same program, and by another one that writes every shape anew, so that each has to be measured.
      for (const other of TRACE ? [] : [false, true]) {
        const say = `${name}, nya id${other ? ' och allt skrivet på nytt' : ''}`; let seen = 0; let given = 0; const renewed = text.replace(/^(#\d+\s*=\s*IFC(?:FLOWSEGMENT|DUCTSEGMENT|PIPESEGMENT|FLOWTERMINAL|AIRTERMINAL|FLOWFITTING|DUCTFITTING|PIPEFITTING)\(')([^']{22})'/gm, (m, head) => (seen++ % 5 ? m : `${head}1Ny${String(given++).padStart(19, '0')}'`));
        const next = fileOf(other ? renewed.replace(/IFCPRODUCTDEFINITIONSHAPE\(\$,/g, "IFCPRODUCTDEFINITIONSHAPE('Form',") : renewed); const now = await step(`${say}: läs in den nya`, () => run(next, name + ' nya id'));
        try {
          for (const engine of ['ifclite', 'web-ifc']) {
            await ifc.setEngine(engine); let first = 0; let last = 0; let told = 0; const at = performance.now();
            const d = await step(`${say}: jämför med ${engine}`, () => modelDiff.diff(now.id, { datasetId: was.id }, { onProgress: (p) => { if (p.phase !== 'measures') return; told++; last = performance.now() - at; if (!first) first = last; } }));
            log(`${say}: ${engine}: ${given} av ${seen} fick nya id, parade säkert ${d.anew.sure}, osäkert ${d.anew.unsure}, ej mätta ${d.anew.unmeasured}, bara här ${d.counts.onlyHere}, bara där ${d.counts.onlyThere}; mätningen sade till ${told} gånger under ${Math.round(last - first)} ms`);
            const right = d.renewed.filter((e) => e.id === e.idThere).length; log(`${say}: ${engine}: av ${d.renewed.length} i listan har ${right} parats med sig själv`);
            if (d.renewed.some((e) => e.sure && e.id !== e.idThere)) wrong.push(`${name}, ${engine}: ${d.renewed.filter((e) => e.sure && e.id !== e.idThere).length} surely paired with another`);
          }
          if (other) {
            const stop = new AbortController(); let from = 0; const end = await step(`${say}: avbryt under mätningen`, () => modelDiff.diff(now.id, { datasetId: was.id }, { signal: stop.signal, onProgress: (p) => { if (p.phase === 'measures' && !from) { from = performance.now(); stop.abort(); } } }).catch((err) => err));
            log(`${say}: avbruten ${Math.round(performance.now() - from)} ms efter trycket`); if (!from || !end || end.name !== 'AbortError') wrong.push(`${name}: the comparison was not stopped`);
          }
          // The same with Python on (P-2921): the command beside the comparison, which stays as fast.
          if (new URLSearchParams(location.search).get('python') === '1') await withCore(say, was.id, now.id, wrong);
        } finally { await datasets.remove(now.id).catch(() => {}); }
      }
      // Those with another shape or another place have new ids too: the core draws what is left of their classes.
      if (!TRACE && new URLSearchParams(location.search).get('python') === '1') for (const anew of [false, true]) {
        const say = `${name}, ändrade med nya id${anew ? ' och allt skrivet på nytt' : ''}`; const made = changed(text, anew); const hit = new Set(made.shaped.concat(made.moved)); let given = 0;
        const next = fileOf(made.text.replace(/^(#(\d+)\s*=\s*IFC[A-Z]+\(')([^']{22})'/gm, (m, head, id) => (hit.has(Number(id)) ? `${head}1Ny${String(given++).padStart(19, '0')}'` : m)));
        const now = await step(`${say}: läs in den nya`, () => run(next, name + ' ändrad'));
        try { log(`${say}: ${given} fick nya id`); await withCore(say, was.id, now.id, wrong); } finally { await datasets.remove(now.id).catch(() => {}); }
      }
      if (name === 'housing') await opened(was.id);
    } finally { await ifc.setEngine(before); await datasets.remove(was.id).catch(() => {}); }
    assert.deepEqual(wrong, []);
    return 'measured';
  }, 1800000, { serial: true });

  if (!TRACE) real('duplex', 'duplex.ifc');
  real('housing', 'housing.ifc');
})();

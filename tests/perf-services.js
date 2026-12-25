// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The installation drawings and schemes with real models and a large one (P-1684; viz/sheet-services, viz/diagram-sheet), measured on
 * demand: tests/perf.html?part=services over localhost, after tools/fetch_service_models.py has fetched the two real ones; the large one is made
 * here (?storeys= and ?branches= for another size). Each step tells its time, the browser's long tasks and what the sheet says of itself, and each
 * sheet goes to the console as a picture when ?pictures=1. On GitHub: a commit whose message has [perf-services]. Nothing is enforced but that
 * the sheets are made and that no words lie over each other.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const params = new URLSearchParams(location.search);
  const STOREYS = Math.max(1, Number(params.get('storeys')) || 10); const BRANCHES = Math.max(2, Number(params.get('branches')) || 60);
  const FOLDER = '../.tmp/service-models/';
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)); const log = (s) => console.log('DATASPATIUM-LOG: perf: ' + s);
  const /** @type {number[]} */ long = [];
  if (typeof PerformanceObserver === 'function' && (PerformanceObserver.supportedEntryTypes || []).includes('longtask')) new PerformanceObserver((list) => { for (const e of list.getEntries()) long.push(Math.round(e.duration)); }).observe({ entryTypes: ['longtask'] });

  /** With ?trace=1 only the plans and the file's sum are made, and tools/trace_layout.mjs follows each step and says what held the page. */
  const TRACE = params.has('trace');
  async function traced(word, label) {
    if (!TRACE || !/: (plan|SHA|läs in)/.test(label) || /PDF$/.test(label)) return;
    const count = () => Number(/** @type {any} */ (globalThis).dmTraced) || 0; const was = count(); const until = Date.now() + 120000;
    console.log(`DATASPATIUM-TRACE: ${word} ${label}`); while (count() === was && Date.now() < until) await wait(50);
  }
  async function step(label, work) {
    await wait(300); await traced('start', label); long.length = 0; const t0 = performance.now(); const out = await work(); const ms = Math.round(performance.now() - t0); await wait(200); await traced('stop', label);
    log(`${label} ${ms} ms, långa uppgifter: ${long.length ? `${long.length} (${long.reduce((a, b) => a + b, 0)} ms, längst ${long.slice().sort((a, b) => b - a).slice(0, 3).join(', ')} ms)` : 'inga'}`);
    return out;
  }

  /** A large house of installations: on each storey supply air with a terminal at each branch and heating with a radiator, from a fan and a boiler by stacks through the storeys. */
  function large() {
    const parts = []; const joins = []; const storeys = Array.from({ length: STOREYS }, (_x, i) => 'Plan ' + (i + 1)); const add = (...x) => { parts.push(x); return x[0]; };
    const net = (/** @type {any} */ o) => {
      const { sys, seg, fit, end, y0, z0, main, side, nominal } = o; const port = (p, way) => p.concat(way, nominal ? [nominal] : []);
      let from = add(sys + '-start', ...o.start, [port([1, y0, z0], 'SOURCE')], sys, storeys[0]); let out = 0; let z = z0;
      for (let i = 0; i < STOREYS; i++) {
        const S = storeys[i]; const id = (k) => `${sys}-${i + 1}-${k}`; const up = i + 1 < STOREYS;
        const first = add(id('knut'), ...fit, main, [port([1, y0, z], 'SINK'), port([1.2, y0, z], 'SOURCE')].concat(up ? [port([1, y0, z + 0.2], 'SOURCE')] : []), sys, S); joins.push([from, out, first, 0]); let last = first; let lastOut = 1; let x = 1.2;
        for (let b = 0; b < BRANCHES; b++) {
          const a = add(id('m' + b), ...seg, main, [port([x, y0, z], 'SINK'), port([x + 1.8, y0, z], 'SOURCE')], sys, S); joins.push([last, lastOut, a, 0]); x += 1.8; const way = b % 2 ? -1 : 1;
          const t = add(id('t' + b), ...fit, main, [port([x, y0, z], 'SINK'), port([x + 0.2, y0, z], 'SOURCE'), port([x + 0.1, y0 + 0.2 * way, z], 'SOURCE')], sys, S); joins.push([a, 1, t, 0]);
          const s = add(id('s' + b), ...seg, side, [port([x + 0.1, y0 + 0.2 * way, z], 'SINK'), port([x + 0.1, y0 + 2.4 * way, z], 'SOURCE')], sys, S); joins.push([t, 2, s, 0]);
          const e = add(id('d' + b), ...end, 0.3, [port([x + 0.1, y0 + 2.4 * way, z], 'SINK')], sys, S); joins.push([s, 1, e, 0]); last = t; lastOut = 1; x += 0.2;
        }
        if (up) { from = add(id('stam'), ...seg, main, [port([1, y0, z + 0.2], 'SINK'), port([1, y0, z + 3], 'SOURCE')], sys, S); joins.push([first, 2, from, 0]); out = 1; z += 3; }
      }
    };
    net({ sys: 'LB01-T', seg: ['IFCDUCTSEGMENT', 'RIGIDSEGMENT'], fit: ['IFCDUCTFITTING', 'JUNCTION'], end: ['IFCAIRTERMINAL', 'DIFFUSER'], start: ['IFCFAN', 'CENTRIFUGALRADIAL', 0.6], y0: 4, z0: 2.4, main: [0.4], side: [0.125] });
    net({ sys: 'VS1', seg: ['IFCPIPESEGMENT', 'RIGIDSEGMENT'], fit: ['IFCPIPEFITTING', 'JUNCTION'], end: ['IFCSPACEHEATER', 'RADIATOR'], start: ['IFCBOILER', 'WATER', 0.6], y0: 12, z0: 0.3, main: [0.035], side: [0.018], nominal: 0.032 });
    return { text: D.require('tests/fixtures/service-house').made(storeys, parts, joins, { 'LB01-T': 'VENTILATION', VS1: 'HEATING' }).text, n: parts.length };
  }

  /** How many of a plan's words lie over another, as boxes along their own ways. @param {any[]} labels */
  function over(labels) {
    const boxes = labels.map((x) => { const c = Math.abs(Math.cos(x.angle)); const s = Math.abs(Math.sin(x.angle)); const w = (x.size[0] * c + x.size[1] * s) / 2; const v = (x.size[0] * s + x.size[1] * c) / 2; return [x.at[0] - w, x.at[1] - v, x.at[0] + w, x.at[1] + v]; }); let n = 0;
    boxes.forEach((a, i) => { for (let j = i + 1; j < boxes.length; j++) { const b = boxes[j]; if (a[0] < b[2] - 0.05 && a[2] > b[0] + 0.05 && a[1] < b[3] - 0.05 && a[3] > b[1] + 0.05) n++; } }); return n;
  }
  /** A page as a picture in the console, in parts, for tools that read the log. */
  async function picture(name, svg) {
    if (params.get('pictures') !== '1') return; const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    try {
      const img = new Image(); img.src = url; await img.decode(); const k = 2000 / Math.max(img.naturalWidth, img.naturalHeight); const canvas = document.createElement('canvas'); canvas.width = Math.round(img.naturalWidth * k); canvas.height = Math.round(img.naturalHeight * k);
      const c = /** @type {any} */ (canvas.getContext('2d')); c.fillStyle = 'white'; c.fillRect(0, 0, canvas.width, canvas.height); c.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', 0.8).split(',')[1]; const N = 6000; const n = Math.ceil(data.length / N); for (let i = 0; i < n; i++) console.log(`DATASPATIUM-LOG: picture ${name} ${i + 1}/${n} ${data.slice(i * N, (i + 1) * N)}`);
    } catch (err) { log(`${name}: no picture: ${err && err.message}`); } finally { URL.revokeObjectURL(url); }
  }

  /**
   * What the mends by place find in a file whose parts have no ports, and the diagram as it would be with all of them made (P-1756): the ports and
   * the connections are put in the network as read, not in the file. @param {any} assert @param {string} name @param {string} id @param {string[]} storeyNames
   */
  async function mended(assert, name, id, storeyNames) {
    const [network, mends] = await D.ensure(['kontrollera', 'draw'], () => [D.require('analysis/network-checks'), D.require('analysis/network-mends')]); const datasets = D.require('data/datasets');
    const found = await step(`${name}: förslag efter läge`, () => mends.run(id)); const n = (kind) => found.proposals.filter((p) => p.kind === kind).length; const all = new Set(found.proposals);
    const laid = await step(`${name}: förslagen som steg`, async () => mends.stepsOf(found, all)); log(`${name}: portar ${n('port')}, kopplingar ${n('join')}, steg ${laid.steps.length}, kvar till nästa omgång ${laid.left}, sagt ${JSON.stringify(found.unsure.map((x) => [x.why, x.n]))}`); assert.ok(n('join') > 100, 'connections are found');
    const got = await network.read(id, true, true); const twin = mends.propose(got.net, Object.assign({ schema: '' }, got)); const places = Object.assign({}, got.places || {}); let k = 0;
    for (const p of twin.proposals) if (p.kind === 'port') { p.port.guid = 'ny-' + ++k; places[p.port.guid] = p.port.at; got.net.ports.set(p.port.guid, p.port); p.port.owner.ports.push(p.port); }
    for (const p of twin.proposals) if (p.kind === 'join') { p.a.to.push(p.b); p.b.to.push(p.a); }
    const { engine } = await datasets.ensureOpen(id); const at = new Map((await engine.exec('select id, vaning from data where vaning is not null'))[0].values.map((r) => [Number(r[0]), String(r[1])]));
    const read = D.require('analysis/service-parts').partsOf(Object.assign({}, got, { places }), new Map(), at); const low = new Map(); for (const p of read.parts.values()) if (p.at && storeyNames.includes(p.storey)) low.set(p.storey, Math.min(low.has(p.storey) ? low.get(p.storey) : Infinity, p.at[2]));
    const storeys = Array.from(low, ([storey, floor]) => ({ name: storey, floor })); const planSheet = D.require('viz/plan-sheet');
    for (const [label, form] of [['stamschema efter förslagen', 'riser'], ['flödesschema efter förslagen', 'flow']]) {
      const sheets = await step(`${name}: ${label}`, () => D.require('viz/diagram-sheet').sheetsOf(read, { form, show: 'all' }, { storeys, titleOf: (what) => [{ text: what }] })); const f = sheets[0].facts.diagram;
      log(`${name}: ${label}: ark ${sheets.length}, bitar ${f.pieces}, slingor ${f.loops}, sagt ${JSON.stringify(f.said).slice(0, 700)}`); await picture(`${name}-${label}`.replace(/[^\wåäö-]+/g, '-'), planSheet.build(sheets[0]).pages[0]);
    }
  }

  /**
   * The whole way with Python: every proposal approved, the steps written in the file by the core, the file read again, what is left of the
   * proposals counted, and the riser and the flow diagram drawn from the file itself.
   * @param {any} assert @param {string} name @param {string} id @param {(label: string, drawing: any) => Promise<any>} draw
   */
  async function written(assert, name, id, draw) {
    if (params.get('python') !== '1') return; await D.ensure(['engines', 'ai', 'kontrollera', 'draw', 'bearbeta'], () => null); const mends = D.require('analysis/network-mends'); const network = D.require('analysis/network-checks'); const wt = D.require('ai/write-tools');
    await step(`${name}: starta Python`, () => D.require('data/python-bridge').bridge.start()); const steps = [];
    // One word about one element, which tells what the size of the file costs alone (data/change-time).
    { const ops = D.require('data/ifc-ops'); const { engine } = await D.require('data/datasets').ensureOpen(id); const one = Number((await engine.exec("select id from data where kategori = 'byggdel' order by id limit 1"))[0].values[0][0]); const cs = wt.create(id);
      const out = wt.call(cs, 'set_attributes', { items: [{ id: one, description: 'Prov' }] }, { by: 'hand' }); if (out.error) throw new Error(out.error);
      const seen = await step(`${name}: en liten ändring`, () => ops.previewChangeset(id, wt.toModel(cs), { changesetId: cs.id })); log(`${name}: en liten ändring: därav ${JSON.stringify(seen.report.times)}, fel ${seen.report.errors}`); ops.forgetPreview(); }
    for (let round = 1; round <= 5; round++) {
      const found = await mends.run(id); const { steps: laid, left } = mends.stepsOf(found, new Set(found.proposals)); steps.push(laid.length); const kinds = {}; for (const p of found.proposals) kinds[p.kind] = (kinds[p.kind] || 0) + 1;
      log(`${name}: omgång ${round}: förslag ${JSON.stringify(kinds)}, steg ${laid.length}, kvar till nästa omgång ${left}`); if (!laid.length) break;
      const cs = wt.create(id); for (const s of laid) { const out = wt.call(cs, s.tool, s.args, { by: 'hand' }); if (out.error) throw new Error(`${s.tool}: ${out.error}`); }
      // Previewed as a person does, and then approved: a large model's approval takes over what the preview made (P-1845).
      const ops = D.require('data/ifc-ops'); const list = wt.toModel(cs); const time = D.require('data/change-time'); const items = time.itemsOf(list); const [file] = await D.require('data/dataset-files').list(id, 'original'); const said = await time.expect(id, list); const from = performance.now();
      const seen = await step(`${name}: omgång ${round}: kärnan förhandsvisar ${laid.length} steg`, () => ops.previewChangeset(id, list, { changesetId: cs.id }));
      log(`${name}: omgång ${round}: ${(file.size / 1e6).toFixed(1)} MB, ${items} delar, väntat ${Math.round(said)} s (utan inlärning ${Math.round(time.plain(file.size, items))}), tog ${Math.round((performance.now() - from) / 1000)} s, därav ${JSON.stringify(seen.report.times)}, fel ${seen.report.errors}, behålls ${seen.kept}`);
      await step(`${name}: omgång ${round}: godkänn`, () => D.require('data/recipes').apply(id, 'ifc_changeset', { changes: JSON.stringify(list), changeset_id: cs.id }));
    }
    const got = await step(`${name}: läs nätet ur den skrivna filen`, () => network.read(id, true, true)); const ports = Array.from(got.net.ports.values()); const joined = ports.filter((p) => p.to.length).length;
    log(`${name}: skrivet: portar ${ports.length}, kopplade ${joined}, omgångar ${steps.length}`); assert.ok(joined > 100, 'the ports are connected in the file'); assert.equal(steps[steps.length - 1], 0, 'nothing is left to propose');
    for (const [label, form] of [['stamschema ur filen', 'riser'], ['flödesschema ur filen', 'flow']]) await draw(label, { kind: 'schedule', diagram: { form, show: 'all' } });
  }

  /** The steps for a model. @param {any} assert @param {string} name @param {string} text @param {{storey?: string, systems?: string[], mend?: boolean}} o */
  async function steps(assert, name, text, o = {}) {
    const datasets = D.require('data/datasets'); const file0 = new File([text], name + '.ifc'); // made from a text here, which holds the page; a chosen file is read as it is asked for
    const made = await step(`${name}: läs in`, () => D.require('io/import').run(file0, { format: 'model' }, null, name)); const failed = [];
    try {
      const sheets = await D.ensure(['kontrollera', 'draw'], () => D.require('viz/model-sheets')); const planSheet = D.require('viz/plan-sheet'); const { engine } = await datasets.ensureOpen(made.id);
      const rows = (await engine.exec("select coalesce(vaning, ''), count(*) from data where kategori = 'byggdel' group by 1 order by 2 desc"))[0].values; log(`${name}: våningar ${JSON.stringify(rows)}`);
      const read = await step(`${name}: läs nätet`, () => D.require('analysis/service-parts').read(made.id)); const parts = Array.from(read.parts.values()); const count = (f) => parts.filter(f).length;
      log(`${name}: delar ${parts.length}, med linje ${count((p) => p.line.length)}, med mått ${count((p) => p.size)}, med system ${count((p) => p.system)}, kopplade ${count((p) => p.ports.some((x) => x.to.length))}, system ${read.systems.length}`);
      const storey = o.storey || String(rows[0][0]); const say = ['system', 'size', 'height']; const plan = (services) => ({ kind: 'plan', storey, measures: 'none', services });
      const list = /** @type {any[]} */ ([['plan utan installationer', { kind: 'plan', storey, measures: 'none' }], ['plan, allt, dubbla linjer', plan({ show: 'all', lines: 'double', say, flow: true })], ['plan, rör, enkla linjer', plan({ show: 'pipe', lines: 'single', say, flow: true })], ['plan, luft', plan({ show: 'air', lines: 'double', say: ['system', 'size'], flow: true })],
        ['stamschema', { kind: 'schedule', diagram: { form: 'riser', show: 'all' } }], ['flödesschema', { kind: 'schedule', diagram: { form: 'flow', show: 'all' } }], ['flödesschema, rör', { kind: 'schedule', diagram: { form: 'flow', show: 'pipe' } }]]);
      const draw = async (/** @type {string} */ label, /** @type {any} */ drawing) => {
        try {
          const got = (await step(`${name}: ${label}`, async () => sheets.sheetsOf(await datasets.get(made.id), { drawings: [drawing] }))).sheets; assert.ok(got.length, label); const f = got[0].facts; const S = f.services; const G = f.diagram;
          if (S) { const n = over(S.labels); log(`${name}: ${label}: delar ${S.parts}, breda ${S.wide}, linjer ${S.lines}, ord ${S.labels.length}, över varandra ${n}, utan plats ${S.left.length}, utan mått ${S.noSize}, pilar ${S.arrows}, stigare ${S.risers.length}, system ${S.systems.length}, symboler ${S.symbols.length}`); if (n) failed.push(`${label}: ${n} ord över andra`); }
          if (G) log(`${name}: ${label}: ark ${got.length}, delar ${G.pieces}, sagt ${JSON.stringify(G.said).slice(0, 900)}`);
          log(`${name}: ${label}: spalten ${JSON.stringify(got[0].site.sections.map((x) => [x.heading, (x.lines || []).slice(0, 4)])).slice(0, 1500)}`);
          const turns = D.require('platform/turns'); const pace = turns.pace; const pieces = /** @type {number[][]} */ ([]);
          // How long each piece between two rests took, and which it was (P-1997).
          turns.pace = (most) => { const p = pace(most); let from = performance.now(); return { due: () => { const now = performance.now(); pieces.push([Math.round(now - from), pieces.length]); from = now; return p.due(); }, rest: async () => { await p.rest(); from = performance.now(); } }; };
          const built = await step(`${name}: ${label}, arket`, () => planSheet.buildAsync(got[0])).finally(() => { turns.pace = pace; }); log(`${name}: ${label}, arket: längsta stycken av ${pieces.length} [ms, nummer] ${JSON.stringify(pieces.sort((a, b) => b[0] - a[0]).slice(0, 5))}`);
           await step(`${name}: ${label}, PDF`, () => planSheet.toPdf(built)); await picture(`${name}-${label}`.replace(/[^\wåäö-]+/g, '-'), built.pages[0]);
        } catch (err) { failed.push(`${label}: ${String((err && (err.stack || err.message)) || err).slice(0, 500)}`); }
      };
      // What the sum of the model's file costs the page (P-1916): by its own WebCrypto, and as the app has it.
      const file = await step(`${name}: filens byte`, () => D.require('data/model').original(made.id)); const megabytes = (file.bytes.length / 1e6).toFixed(1);
      await step(`${name}: SHA-256 på sidan, ${megabytes} MB`, () => crypto.subtle.digest('SHA-256', file.bytes)); await step(`${name}: SHA-256 vid sidan om, ${megabytes} MB`, () => D.require('platform/digest').sha256Hex(file.bytes));
      for (const [label, drawing] of list) if (!TRACE || drawing.kind === 'plan') await draw(label, drawing);
      if (o.mend && !TRACE) await mended(assert, name, made.id, rows.map((r) => String(r[0]))).catch((err) => failed.push(`förslagen: ${String((err && err.stack) || err).slice(0, 500)}`));
      if (o.mend && !TRACE) await written(assert, name, made.id, draw).catch((err) => failed.push(`hela vägen: ${String((err && (err.stack || err.message)) || err).slice(0, 900)}`));
    } finally { await datasets.remove(made.id).catch(() => {}); }
    assert.deepEqual(failed, []);
    return 'measured';
  }
  const real = (name, file, o) => test('perf services: ' + name, async (assert) => {
    const res = /^http/.test(location.protocol) ? await fetch(FOLDER + file) : null; if (!res || !res.ok) return 'skipped: run tools/fetch_service_models.py and open the page over localhost';
    return steps(assert, name, await res.text(), o);
  }, 1500000, { serial: true });

  real('duplex', 'duplex.ifc', { storey: 'Level 1', mend: true });
  real('housing', 'housing.ifc', { storey: '02_Kerros', mend: true });
  if (!TRACE) test('perf services: large', async (assert) => { const { text, n } = large(); log(`large: ${n} delar, ${(text.length / 1e6).toFixed(1)} MB`); return steps(assert, 'large', text, { storey: 'Plan 2' }); }, 1500000, { serial: true });
})();

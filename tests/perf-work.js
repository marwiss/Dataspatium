// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What takes the whole of a large model, measured on demand. With tests/perf.html?part=large&work=<n>: the material passport and its IDS file
 * (P-2457), the material flow and what looks wrong among the climate figures (P-2555), and a picture of the 3D view for a film (P-2481), with a
 * real house of 80 MB (tools/fetch_service_models.py --house) and a facility model of n MB, and a guardrail of 1 km on both sides (P-2228).
 * With &compare=<n>: two versions of a facility model of that size, and walls of the same size in a later schema (P-2088, P-2143). With &upgrade=<n> only the later
 * schema, from IFC4 and from IFC2X3, with what Python's memory has grown to (P-2684). The steps are
 * told as in tests/perf-large.js. With &house=<storeys>: one step of a change set tried in a house of that many storeys, 175 walls in each with
 * doors, windows, rooms and property sets (P-2940), and the candidate drawn in 3D. On GitHub: a commit whose message has [perf-large=work-100,compare-350]; with [firefox] in Firefox too.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const { step, log, lost } = D.require('tests/perf-step');
  const params = new URLSearchParams(location.search); const WORK = Number(params.get('work')) || 0; const COMPARE = Number(params.get('compare')) || 0; const UPGRADE = Number(params.get('upgrade')) || 0; const HOUSE = Number(params.get('house')) || 0; const BLOCK = Number(params.get('block')) || 0;
  const importer = D.require('io/import'); const datasets = D.require('data/datasets'); const facility = () => D.require('tests/fixtures/facility');
  const turns = () => D.require('platform/turns');
  const python = async () => { const { bridge } = await D.ensure(['engines'], () => D.require('data/python-bridge')); await bridge.start(); return bridge; };
  const ended = (/** @type {any} */ assert, /** @type {string[]} */ failed) => { assert.deepEqual([lost, failed], [[], []], 'every step ended with an answer'); return 'measured'; };

  /** Invented figures, near what such materials have: only the time and the warnings are looked at. */
  const DB = { version: 'prov', published: '2026-01-01', fetchedAt: '2026-12-01T00:00:00Z', energy: [], resources: [['Betong', 'Concrete', 2400, 0.12], ['Gips', 'Gypsum', 800, 0.25], ['Trä', 'Timber', 450, 0.06], ['Stål', 'Steel', 7850, 1.5], ['Mineralull', 'Mineral wool', 40, 1.2], ['Glas', 'Glass', 2500, 1.4]]
    .map(([name, nameEn, density, v], i) => ({ id: String(i + 1), name, nameEn, synonyms: '', unit: 'kg', density, areal: null, waste: 1, category: name, group: '6', a1a3: { typical: v, conservative: v }, a4: 0.01, a5: 0.01, transport: [] })) };

  /** The jobs on one model. @param {string} name @param {string} id @param {string[]} failed */
  async function jobs(name, id, failed) {
    const must = async (/** @type {string} */ label, /** @type {() => Promise<any>} */ work) => { const out = await step(`${name}: ${label}`, work, 900); if (out === null) failed.push(`${name}: ${label}`); return out; };
    const passport = await D.ensure(['analysera'], () => D.require('analysis/material-passport'));
    const raw = await must('materialpasset, läsningen', () => passport.gather(id)); if (!raw) return;
    const P = await must('materialpasset, sammanställningen', async () => passport.build(raw)); if (P) log(`${name}: ${raw.elements.length} byggdelar, ${raw.rows.length} rader, ${P.materials.length} material, saknas ${JSON.stringify(Object.fromEntries(P.missing.map((/** @type {any} */ m) => [m.id, m.n])))}`);
    const generate = await D.ensure(['docgen'], () => D.require('docgen/generate')); const doc = await D.require('docgen/documents').get('builtin-materialpass');
    for (const format of ['docx', 'pdf', 'xlsx']) { const out = await must(`materialpasset som ${format}`, () => generate.generate(doc, id, format)); if (out) log(`${name}: ${format} ${(out.blob.size / 1e6).toFixed(1)} MB`); }

    const flows = D.require('analysis/material-flow'); const inventory = D.require('analysis/inventory'); const data = await must('inventeringen, läsningen', () => inventory.gather(id));
    const built = data && await must('inventeringen, sammanställningen', async () => turns().through(inventory.buildSteps(data, { settled: await D.require('analysis/climate').settled(id) })));
    if (built) { const f = await must('materialflödet', async () => flows.build(built.elements, built.rows, 'mass')); if (f) log(`${name}: flödet ${f.materials.length} material, utan status ${f.unknown.length}, utan mängd ${f.unquantified.length}`); }

    const climate = D.require('analysis/climate'); const doubt = D.require('analysis/climate-doubt'); const all = await must('klimatet, läsningen', () => climate.gather(id));
    if (all) {
      const settled = await climate.settled(id); const decided = await must('klimatet, byggdelarna', () => turns().through(climate.decideSteps(all, { settled })));
      const facts = await must('klimatkontrollen, uppgifterna', () => doubt.factsOf(id, all));
      if (decided && facts) for (const db of [null, DB]) {
        const word = db ? 'med påhittade siffror' : 'utan databas'; const rows = await must(`klimatet, siffrorna ${word}`, () => turns().through(climate.computeSteps(decided.posts, { db, choices: {}, value: 'conservative', specific: null, transport: null }))); if (!rows) continue;
        const now = db ? doubt.digest(rows, { area: 2000, value: 'conservative', groups: climate.DECLARED }) : null;
        const found = await must(`klimatkontrollen ${word}`, () => turns().through(doubt.findSteps(rows, facts, { db, value: 'conservative', choices: {}, counts: (/** @type {any} */ r) => climate.DECLARED.includes(r.category), now, others: [] }))); if (!found) continue;
        const kinds = /** @type {Record<string, number>} */ ({}); for (const f of found) kinds[f.kind] = (kinds[f.kind] || 0) + 1;
        log(`${name}: ${rows.length} rader, ${rows.filter((/** @type {any} */ r) => r.gwp).length} med siffra, ${found.length} varningar ${JSON.stringify(kinds)}`); for (const f of found.slice(0, 60)) log(`${name}: varning ${f.kind} (${f.n}): ${f.text}`);
      }
    }

    const draw = D.require('viz/model-draw');
    // The engines alone, and with what the app lays on their triangles.
    const ifc = D.require('engines/ifc'); const source = await D.require('data/model').original(id); const had = await ifc.engine();
    for (const engine of ['ifclite', 'web-ifc']) { const m = await must(`bara motorn ${engine}`, () => ifc.meshes(source.bytes, { engine })); if (m) log(`${name}: ${engine} ${m.batches.reduce((/** @type {number} */ sum, /** @type {any} */ b) => sum + b.index.length / 3, 0)} trianglar, ${m.workers || 1} arbetare`); ifc.terminate(); }
    const meshes = await must('geometrin', () => draw.meshesOf(id));
    if (meshes) {
      const host = document.createElement('div'); host.style.cssText = 'position:absolute; left:0; top:0; width:1280px; height:720px;'; document.body.appendChild(host);
      try {
        const can = document.createElement('canvas').getContext('webgl2'); // GitHub's Firefox has none, and that is told and no failure
        const view = await (can ? must : (/** @type {string} */ label, /** @type {() => Promise<any>} */ work) => step(`${name}: ${label}`, work, 900))('rita 3D', () => draw.render(host, { datasetId: id, meshes }, { width: 1280, height: 720, pixelRatio: 1 }));
        if (view) {
          try {
            const times = /** @type {number[]} */ ([]); await must('tio bilder till en film', async () => { for (let i = 0; i < 10; i++) { const t0 = performance.now(); view.still(); times.push(Math.round(performance.now() - t0)); await new Promise((r) => setTimeout(r, 20)); } return true; }); log(`${name}: bilderna ${times.join(', ')} ms`);
            const film = D.require('viz/film'); if (film.typeOf()) { const made = await must('en film på 3 s', () => film.make(Array.from({ length: 60 }, (_x, i) => i), () => ({ image: view.still(), text: 'prov' }), { as: 'film', ms: 50 })); if (made) log(`${name}: filmen är ${made.seconds.toFixed(2)} s`); }
          } finally { view.destroy(); }
        }
      } finally { host.remove(); draw.clearCache(); }
    }

    // After the rest: the slowest, and what it has not ended with goes on beside the next.
    try { await ifc.setEngine('web-ifc'); draw.clearCache(); await must('geometrin med web-ifc', () => draw.meshesOf(id)); } finally { await ifc.setEngine(had); draw.clearCache(); }

    // Last, since it starts Python.
    const bridge = await python(); const file = 'Dataspatium_Materialpass.ids'; const ids = await D.require('analysis/ids-presets').load('presets/ids/' + file); await bridge.writeFile('/data/ids/' + file, new TextEncoder().encode(ids.text));
    const out = await must('IDS-filen för materialpasset med ifctester', () => bridge.ifcTool(id, 'ids', { ids: '/data/ids/' + file })); if (out) log(`${name}: ifctester ${JSON.stringify(out.summary).slice(0, 1500)}`);
    const mine = await must('samma IDS-fil med appens egen kontroll', async () => D.require('data/ids-check').run((await D.require('data/model').original(id)).bytes, ids.text)); if (mine) log(`${name}: egen kontroll ${JSON.stringify(mine.summary).slice(0, 1500)}`);
  }

  if (WORK) test('perf work: a real house', async (assert) => {
    const res = /^http/.test(location.protocol) ? await fetch('../.tmp/service-models/house.ifc') : null; if (!res || !res.ok) return 'skipped: run tools/fetch_service_models.py --house and open the page over localhost';
    const failed = /** @type {string[]} */ ([]); await D.ensure(['model', 'draw', 'import', 'analysera', 'visualisera', 'documents', 'exportera', 'kontrollera']);
    const file = new File([await res.blob()], 'huset.ifc'); const meta = await step('huset: läs in', () => importer.run(file, { format: 'model' }, null, 'Huset'), 900); assert.ok(meta, 'the house is read');
    try { await jobs('huset', meta.id, failed); } finally { await datasets.remove(meta.id).catch(() => {}); } return ended(assert, failed);
  }, 3600000, { serial: true });

  if (WORK) test(`perf work: a facility of ${WORK} MB`, async (assert) => {
    const failed = /** @type {string[]} */ ([]); await D.ensure(['model', 'draw', 'import', 'analysera', 'visualisera', 'documents', 'exportera', 'kontrollera']); await python(); const road = await facility().road(); const { parts, roads } = facility().many(road, WORK); log(`anläggningen: ${roads} vägar, ${roads * 1000} byggdelar`);
    const meta = await step('anläggningen: läs in', () => importer.run(new File(parts, 'anlaggning.ifc'), { format: 'model' }, null, 'Anläggningen'), 900); assert.ok(meta, 'the model is read');
    try { await jobs('anläggningen', meta.id, failed); } finally { await datasets.remove(meta.id).catch(() => {}); } return ended(assert, failed);
  }, 3600000, { serial: true });

  if (WORK) test('perf work: a guardrail of 1 km on both sides (P-2228)', async (assert) => {
    await D.ensure(['engines', 'ai', 'model-new', 'draw', 'bearbeta', 'import', 'road']); await python(); const w = D.require('ai/write-tools'); const E = D.require('data/road-equipment'); const failed = /** @type {string[]} */ ([]);
    const ds = await importer.run(new File([D.require('tests/fixtures/pavement-fixture').text], 'vag.ifc'), { format: 'model' }, null, 'Vägen');
    try {
      const cs = w.create('racke'); const call = (/** @type {string} */ tool, /** @type {any} */ args) => { const out = w.call(cs, tool, args); assert.ok(!out.error, `${tool}: ${out.error}`); return cs.ops[cs.ops.length - 1]; };
      const home = call('create_spatial', { ifc_class: 'IfcRoad', parent: null, name: 'Vägen', long_name: null, description: null, predefined_type: null, object_type: null, usage_type: null, at: null, elevation: null, rotation: null }).ref;
      const line = call('create_alignment', { name: 'Lång', description: null, start: [0, 0], direction: 0, horizontal: [{ type: 'line', length: 1000, start_radius: null, end_radius: null }], start_height: 10, vertical: [{ type: 'gradient', length: null, start_gradient: 0, end_gradient: null }], cant: null, rail_head_distance: null, start_station: 0 }).ref;
      const all = /** @type {any[]} */ ([]); let last = /** @type {any[]} */ ([]);
      const steps = E.guardrail({ type: null, sides: [4, -4].map((side) => ({ side, wholes: E.wholesOf(0, 1000, 4) })), spacing: 4, across: 0.1, long: 0.05, half: 0.04, top: 0.75, deep: 1, line, storey: home, at: [0, 0], names: { post: 'Räckesstolpe', type: 'Stolpen', whole: 'Vägräcke' },
        material: (/** @type {(refs: any[]) => any[]} */ ids) => [{ tool: 'assign', args: (/** @type {any[]} */ refs) => ({ ids: ids(refs), storey: null, material: 'Stål', category: 'steel' }) }],
        rail: (/** @type {number} */ from, /** @type {number} */ to, /** @type {number} */ side) => ({ storey: home, ifc_class: 'IfcRailing', predefined_type: 'GUARDRAIL', object_type: null, type: null, name: 'Räcke', at: null, z: null, rotation: null, stair: null, part_of: null, host: null,
          shape: { profile: 'polygon', x: null, y: null, radius: null, outline: [[-0.04, -0.31], [0.04, -0.31], [0.04, 0], [-0.04, 0]], depth: null, along: null, alignment: { id: line, from, to, offset_lateral: side, offset_vertical: 0.75, follow: 'profile' } } }) });
      for (const x of steps) { const op = call(x.tool, typeof x.args === 'function' ? x.args(all, last) : x.args); all.push(op.ref); last = op.refs || []; }
      const ops = D.require('data/ifc-ops'); const wheel = w.toWheel(cs); const seen = await step('räcket: förhandsvisa', () => ops.previewChangeset(ds.id, wheel)); if (!seen) failed.push('räcket: förhandsvisa'); else log(`räcket: ${wheel.length} steg, nya ${seen.report.created.length}, fel ${seen.report.errors} ${JSON.stringify(seen.report.findings).slice(0, 300)}, därav ${JSON.stringify(seen.report.times)}`);
      const done = await step('räcket: godkänn', () => D.require('data/recipes').apply(ds.id, 'ifc_changeset', { changes: JSON.stringify(wheel), changeset_id: cs.id })); if (done === null) failed.push('räcket: godkänn');
      const posts = (await (await datasets.ensureOpen(ds.id)).engine.exec("select count(*) from data where typ = 'IfcMember'"))[0].values[0][0]; assert.equal(Number(posts), 502, 'the posts of both sides');
      if (!await step('räcket: geometrin', () => D.require('viz/model-draw').meshesOf(ds.id))) failed.push('räcket: geometrin');
    } finally { await datasets.remove(ds.id).catch(() => {}); D.require('viz/model-draw').clearCache(); } return ended(assert, failed);
  }, 1800000, { serial: true });

  /** The house, made by the core in the page's own Python: 13 by 6 rooms on each storey. */
  const HOUSE_CODE = (/** @type {number} */ storeys) => `
import ifcopenshell, shapely
from ifc_model_ops import ChangeSet
m = ifcopenshell.open("/data/hus/in.ifc")
def ap(ops):
    cs = ChangeSet(m); cs.apply(ops); return cs
names = ["V%d" % (s + 1) for s in range(${storeys})]
ap([{"tool": "create_storeys_and_grid", "storeys": [{"name": n, "elevation": 3.0 * i} for i, n in enumerate(names)], "grid": None}])
for n in names:
    ops = [{"tool": "create_wall", "storey": n, "start": a, "end": b, "thickness": 0.3 if e else 0.12, "height": 2.7, "name": "%s-%d" % (n, k + 1)} for k, (a, b, e) in enumerate(
        [([4.0 * i, 5.0 * j], [4.0 * i + 4, 5.0 * j], j in (0, 6)) for j in range(7) for i in range(13)] + [([4.0 * i, 5.0 * j], [4.0 * i, 5.0 * j + 5], i in (0, 13)) for i in range(14) for j in range(6)])]
    cs = ap(ops); w = [cs.refs["new-%d" % (k + 1)].id() for k in range(len(ops))]
    ap([{"tool": "create_opening", "wall_id": i, "fill": "window" if o["thickness"] > 0.2 else "door", "offset": 1.0, "width": 1.2 if o["thickness"] > 0.2 else 0.9, "height": 1.2 if o["thickness"] > 0.2 else 2.1, "sill": 0.9 if o["thickness"] > 0.2 else 0.0, "name": "F" if o["thickness"] > 0.2 else "D"} for i, o in zip(w, ops)])
    ap([{"tool": "create_spaces", "storey": n, "rooms": [{"at": [4.0 * i + 2, 5.0 * j + 2.5], "name": "Rum", "number": "%s-%d-%d" % (n, i, j)} for i in range(13) for j in range(6)], "height": 2.7}])
    ap([{"tool": "set_properties", "ids": [i], "pset": "Pset_WallCommon", "properties": {"IsExternal": True, "FireRating": "EI 60", "AcousticRating": "R 52", "LoadBearing": False}} for i in w])
m.write("/data/hus/ut.ifc")
print(len(m.by_type("IfcWall")))
`;
  /** The other house, of `storeys` storeys with 10 by 8 rooms and 40 sets of properties on each wall: 1780 walls and 26 MB for ten, as tests/climate-quiet.test.js makes it with ?quiet=large. @param {number} storeys */
  function blockText(storeys) {
    const nx = 10; const ny = 8; const sets = 40; const s = D.require('tests/fixtures/small-ifc').start({ name: 'Kvarteret.ifc', storeys: Array.from({ length: storeys }, (_x, i) => 'Plan ' + (i + 1)) }); const along = s.add('IFCDIRECTION((0.,1.,0.))'); const up = s.add('IFCDIRECTION((0.,0.,1.))');
    s.storeys.forEach((/** @type {number} */ storey, /** @type {number} */ n) => {
      const items = /** @type {number[]} */ ([]); const z = n * 3;
      const wall = (/** @type {number} */ x, /** @type {number} */ y, /** @type {boolean} */ turned) => { const at = turned ? s.add(`IFCLOCALPLACEMENT($,#${s.add(`IFCAXIS2PLACEMENT3D(#${s.add(`IFCCARTESIANPOINT((${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)}))`)},#${up},#${along})`)})`) : s.place(x, y, z);
        const id = s.add(`IFCWALL('${s.G()}',$,'V ${n + 1}-${items.length + 1}',$,$,#${at},#${s.box(4, 0.2, 2.8, true)},$,$)`); items.push(id); for (let k = 0; k < sets; k++) s.properties([id], 'Prov_' + k, { Rad: `IFCLABEL('${'x'.repeat(60)} ${id}')`, Tal: `IFCREAL(${k}.5)` }); };
      for (let y = 0; y <= ny; y++) for (let x = 0; x < nx; x++) wall(x * 4 + 2, y * 4, false); for (let x = 0; x <= nx; x++) for (let y = 0; y < ny; y++) wall(x * 4, y * 4 + 2, true);
      items.push(s.add(`IFCSLAB('${s.G()}',$,'Tak ${n + 1}',$,$,#${s.place(nx * 2, ny * 2, z + 2.8)},#${s.box(nx * 4 + 0.2, ny * 4 + 0.2, 0.2)},$,.FLOOR.)`)); s.contain(storey, items);
    });
    return s.text();
  }
  D.define('tests/perf-block', [], () => ({ blockText }));
  if (HOUSE || BLOCK) test(`perf house: one step in a house of ${HOUSE || BLOCK} storeys (P-2940)`, async (assert) => {
    const failed = /** @type {string[]} */ ([]); const of = BLOCK ? `huset kvarteret med ${BLOCK} våningar` : `huset med ${HOUSE} våningar`; await D.ensure(['model', 'draw', 'import', 'model-new']); const bridge = await python(); const ops = D.require('data/ifc-ops'); const draw = D.require('viz/model-draw'); const made = /** @type {string[]} */ ([]);
    try {
      let bytes = new Uint8Array(0); if (BLOCK) { bytes = new TextEncoder().encode(blockText(BLOCK)); await bridge.ensurePackages(['ifcopenshell']); } else {
      const { dataset } = await D.require('data/ifc-new').create({ name: 'Hus', storey: 'Plan 0', schema: 'IFC4' }); made.push(dataset.id);
      await bridge.writeFile('/data/hus/in.ifc', (await D.require('data/model').original(dataset.id)).bytes.slice());
      const ran = await step(`${of}: kärnan gör det`, () => bridge.run(HOUSE_CODE(HOUSE)), 2400); const wrong = ran && ran.entries.filter((/** @type {any} */ e) => /error/i.test(e.kind)).map((/** @type {any} */ e) => e.text).join(' '); assert.ok(ran && !wrong, 'the house is made: ' + wrong);
      bytes = new Uint8Array(await bridge.readFile('/data/hus/ut.ifc')); }
      const meta = await step(`${of}: läs in ${(bytes.length / 1e6).toFixed(1)} MB`, () => importer.run(new File([bytes], 'hus.ifc'), { format: 'model' }, null, 'Huset'), 900); assert.ok(meta, 'the house is read'); made.push(meta.id);
      const walls = (await D.require('data/model').rowsOf(meta.id, "select id from data where typ like 'IfcWall%' order by id")).map((/** @type {any} */ x) => Number(x.id)); const w = walls.slice(walls.length >> 1); assert.equal(walls.length, BLOCK ? 178 * BLOCK : 175 * HOUSE, 'the walls');
      const wall = { tool: 'create_wall', storey: BLOCK ? 'Plan 1' : 'V1', start: [70, 0], end: [75, 0], thickness: 0.2, height: 2.7, name: 'Ny' };
      const jobs = /** @type {Array<[string, any[]]>} */ ([['beskrivning', [{ tool: 'set_attributes', items: [{ id: w[0], description: 'Prov' }] }]], ['ny vägg', [wall]], ['ny höjd', [{ tool: 'edit_element', id: w[1], height: 2.5 }]],
        ['vägg och dörr', [wall, { tool: 'create_opening', wall_id: 'new-1', offset: 1, width: 0.9, height: 2.1, sill: 0, fill: 'door', name: 'D' }]], ['ta bort en vägg', [{ tool: 'delete_elements', ids: [w[2]], confirm: true }]], ['beskrivning igen', [{ tool: 'set_attributes', items: [{ id: w[3], description: 'Prov' }] }]]]);
      for (const [name, changes] of jobs) {
        const got = await step(`${of}: ${name}`, () => ops.previewChangeset(meta.id, changes, { changesetId: 'prov' }), 900); if (!got) { failed.push(name); continue; }
        log(`${of}: ${name}: fel ${got.report.errors}, därav ${JSON.stringify(got.report.times)}, öppna ${JSON.stringify(got.report.kept)}`);
        // What is read again behind the page before the person's next step.
        const from = performance.now(); if (await bridge.opened) log(`${of}: ${name}: modellen läst igen i bakgrunden på ${Math.round(performance.now() - from)} ms`);
        if (name === 'ny vägg' && !await step(`${of}: geometrin av ${name}`, () => draw.meshesOf(meta.id, { bytes: got.bytes }), 900)) failed.push('geometrin');
      }
    } finally { ops.forgetPreview(); for (const id of made) await datasets.remove(id).catch(() => {}); draw.clearCache(); } return ended(assert, failed);
  }, 5400000, { serial: true });

  if (UPGRADE) test(`perf upgrade: ${UPGRADE} MB to a later schema (P-2684)`, async (assert) => {
    const failed = /** @type {string[]} */ ([]); await D.ensure(['model', 'import']); const bridge = await python(); const grid = D.require('tests/fixtures/wall-grid'); const each = grid.ifcText({ walls: 10000, storeys: 10 }).length / 10000; const text = grid.ifcText({ walls: Math.round((UPGRADE * 1e6) / each), storeys: 10 });
    const old = text.replace("FILE_SCHEMA(('IFC4'))", "FILE_SCHEMA(('IFC2X3'))").replace(/(=IFCWALL\(.*),\$\);/g, '$1);'); const count = (/** @type {string} */ s) => { let n = 0; for (let at = s.indexOf('\n#'); at >= 0; at = s.indexOf('\n#', at + 1)) n++; return n; };
    const grown = async () => { const r = await bridge.run('import pyodide_js\nfor name, n in (("HEAP8", 1), ("HEAPU8", 1), ("HEAPF64", 8), ("HEAP32", 4)):\n    try:\n        print(round(getattr(pyodide_js._module, name).length * n / 1e6))\n        break\n    except Exception:\n        pass'); return r.entries.filter((/** @type {any} */ e) => e.kind === 'stdout').map((/** @type {any} */ e) => e.text).join(' ').trim() || '?'; };
    log(`uppgradera: Pythons minne före ${await grown()} MB`);
    for (const [from, to, words] of [['IFC4', 'IFC4X3_ADD2', text], ['IFC2X3', 'IFC4', old]]) {
      const bytes = new TextEncoder().encode(words); const label = `uppgradera ${from} till ${to}, ${(bytes.length / 1e6).toFixed(1)} MB, ${count(words)} poster`;
      const up = await step(label, () => bridge.runIfcUpgrade(bytes, 'vaggar.ifc', to), 1500); if (up) log(`${label}: Pythons minne ${await grown()} MB, ${up.info.instances} poster, ${JSON.stringify(up.info.mapped)}`); else { failed.push(label); break; }
    }
    return ended(assert, failed);
  }, 3600000, { serial: true });

  if (COMPARE) test(`perf compare: two versions of ${COMPARE} MB, and a later schema (P-2088, P-2143)`, async (assert) => {
    const failed = /** @type {string[]} */ ([]); const of = `jämför ${COMPARE} MB`; await D.ensure(['model', 'draw', 'import']); const bridge = await python(); const road = await facility().road(); const made = /** @type {string[]} */ ([]);
    // In every road one sign has another name in the later version, and one shape another depth.
    const later = road.replace("'Skylt 3'", "'Skylt 3 ny'").replace(/^(#\d+\s*=\s*IFCEXTRUDEDAREASOLID\([^)]*),3\.?\d*\)/m, '$1,2.5)'); assert.ok(later !== road && later.includes('Skylt 3 ny'), 'another version');
    const memory = /** @type {any} */ (performance).memory; log(`${of}: gräns för sidans heap ${memory ? Math.round(memory.jsHeapSizeLimit / 1e6) : '?'} MB`);
    try {
      let roads = 0;
      for (const [word, text] of [['första', road], ['andra', later]]) { const got = facility().many(text, COMPARE); roads = got.roads; const m = await step(`${of}: läs in den ${word}`, () => importer.run(new File(got.parts, `${word}.ifc`), { format: 'model' }, null, `Version ${word}`), 900); assert.ok(m, 'read'); made.push(m.id); await datasets.flushSaves(); }
      const modelDiff = D.require('data/model-diff'); const got = await step(`${of}: jämför versionerna`, () => modelDiff.diff(made[0], { datasetId: made[1] }), 1800);
      if (got) { log(`${of}: ${roads} vägar, ändrade ${got.changed.length}, bara här ${got.onlyHere.length}, bara där ${got.onlyThere.length}`); assert.ok(got.changed.length > 0, 'what changed is found'); } else failed.push('jämför');
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    // Walls of the same size, an IFC4 file, made IFC4X3: the table is not made, only the file.
    const grid = D.require('tests/fixtures/wall-grid'); const each = grid.ifcText({ walls: 1000, storeys: 10 }).length / 1000; const walls = Math.round((Math.min(COMPARE, 300) * 1e6) / each); const text = grid.ifcText({ walls, storeys: 10 }); const bytes = new TextEncoder().encode(text);
    const up = await step(`${of}: uppgradera ${(bytes.length / 1e6).toFixed(0)} MB, ${walls} väggar`, () => bridge.runIfcUpgrade(bytes, 'vaggar.ifc', 'IFC4X3_ADD2'), 1800); if (up) log(`${of}: uppgraderad till ${(up.bytes.length / 1e6).toFixed(0)} MB ${JSON.stringify(up.info).slice(0, 400)}`); else failed.push('uppgradera');
    return ended(assert, failed);
  }, 5400000, { serial: true });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the installations on a plan (P-1616; analysis/service-parts, viz/sheet-services, viz/service-symbols, `services` of
 * data/model-drawings, ui/viz/drawing-services): what is read of the network, the lines, symbols and words, the same in PDF, DXF and
 * IFC, and the form that turns them on.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const h = D.require('ui/base').h;
  const SAY = { show: 'all', lines: 'double', say: ['system', 'size'], flow: true };
  const PLAN = { kind: 'plan', storey: 'Plan 1', measures: 'none' };
  const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } return v; };
  async function withHouse(name, fn) {
    const datasets = D.require('data/datasets'); const { text, ids } = D.require('tests/fixtures/service-house').text();
    const house = await D.require('io/import').run(new File([text], 'installationer.ifc'), { format: 'model' }, null, name);
    try { const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); return await fn({ house, ids, sheets, ds: await datasets.get(house.id) }); } finally { await datasets.remove(house.id).catch(() => {}); }
  }
  /** The boxes of words on the paper overlap nowhere. */
  const apart = (assert, labels) => { const boxes = labels.map((x) => { const c = Math.abs(Math.cos(x.angle)); const s = Math.abs(Math.sin(x.angle)); const w = (x.size[0] * c + x.size[1] * s) / 2; const v = (x.size[0] * s + x.size[1] * c) / 2; return [x.at[0] - w, x.at[1] - v, x.at[0] + w, x.at[1] + v]; }); boxes.forEach((a, i) => boxes.forEach((b, j) => assert.ok(i >= j || a[0] >= b[2] - 0.05 || a[2] <= b[0] + 0.05 || a[1] >= b[3] - 0.05 || a[3] <= b[1] + 0.05, 'apart: ' + labels[i].text + ' and ' + labels[j].text))); };

  test('sheet services P-1616: a part has its symbol, a line goes through a valve, lengths in line are one, and a storey has what passes it', async (assert) => {
    const [symbols, services] = await D.ensure(['kontrollera'], () => [D.require('viz/service-symbols'), D.require('viz/sheet-services')]);
    assert.deepEqual([['IFCVALVE', 'ISOLATING', ''], ['IFCDAMPER', 'FIREDAMPER', ''], ['IFCAIRTERMINAL', 'DIFFUSER', 'SINK'], ['IFCAIRTERMINAL', 'GRILLE', 'SOURCE']].map((a) => symbols.symbolOf(...a)), ['valve', 'firedamper', 'supply', 'extract']);
    assert.ok(symbols.NAMES.every((n) => D.require('ui/i18n').t(symbols.wordOf(n)) !== symbols.wordOf(n)), 'every symbol has a name');
    assert.deepEqual(services.through([[0, 0], [2, 0], [1, 1]]), [[[0, 0], [2, 0]], [[1, 1], [1, 0]]]);
    const one = services.joined([{ a: [0, 0], b: [2, 0] }, { a: [5, 0], b: [2.2, 0] }, { a: [0, 1], b: [2, 1] }]); assert.deepEqual(one.map((x) => [x.a, x.b, x.of.length]), [[[0, 0], [5, 0], 2], [[0, 1], [2, 1], 1]]);
    const run = (z0, z1, storey) => ({ line: [[[0, 0, z0], [z0 === z1 ? 3 : 0, 0, z1]]], ports: [], storey }); const on = (p) => services.shows(p, { names: ['plan 2'], floor: 3, next: 6 });
    assert.deepEqual([run(0, 9, 'Plan 1'), run(0, 2.8, 'Plan 1'), run(4, 4, 'Plan 2'), run(4, 4, 'Plan 1'), run(4, 4, null), run(1, 1, null)].map(on), [true, false, true, false, true, false]);
  });

  test('sheet services P-1616: the definition keeps what is chosen, only for a plan, and it goes along with a template', (assert) => {
    const m = D.require('data/model-drawings'); const read = (d) => m.normalise({ drawings: [d] }, ['Plan 1']).drawings[0];
    assert.deepEqual(read({ ...PLAN, services: { show: 'pipe', lines: 'x', say: ['height', 'size', 'y'], flow: false } }).services, { show: 'pipe', lines: 'double', say: ['size', 'height'], flow: false });
    assert.ok(!read({ ...PLAN }).services && !read({ kind: 'section', id: 'A', axis: 'y', services: SAY }).services);
    const templates = D.require('data/drawing-templates'); const other = { kind: 'plan', storey: 'Plan 2' }; templates.apply(templates.from({ ...PLAN, services: SAY }, ['content']), other); assert.deepEqual(other.services, SAY);
  });

  test('sheet services P-1616: the plan has the lines, the symbols and the words of the network, in PDF, DXF and IFC', async (assert) => {
    await withHouse('Installationshuset', async ({ house, ds, sheets }) => {
      const list = [{ ...PLAN, services: SAY }, { ...PLAN, services: { ...SAY, show: 'pipe', lines: 'single', say: ['system', 'size', 'height'] } }, { ...PLAN, services: { ...SAY, show: 'air', say: ['size'], flow: false } }, { ...PLAN, crop: [0, 0, 6, 3], services: SAY }, PLAN, { ...PLAN, services: { ...SAY, show: 'power' } }];
      const got = (await sheets.sheetsOf(ds, { drawings: list })).sheets; const facts = got.map((s) => s.facts.services); const words = (f) => [...new Set(f.labels.map((x) => x.text))].sort();
      const all = facts[0]; assert.deepEqual(words(all), ['AC1', 'G1', 'G1 Ø12', 'KV1', 'Kanalisation 300×60', 'LB01-F 400×200', 'LB01-T Ø160', 'LB01-T Ø315', 'VS1 DN20'], 'the size of each stretch: ' + JSON.stringify(all));
      assert.deepEqual([all.systems, all.symbols.slice().sort(), all.risers, all.noSize, all.left.length], [['G1', 'Kanalisation', 'KV1', 'LB01-F', 'LB01-T', 'VS1'], ['board', 'extract', 'firedamper', 'supply', 'valve'], ['up'], 1, 0]); assert.ok(all.arrows >= 4 && all.wide >= 5 && all.lines >= 3, JSON.stringify(all)); facts.slice(0, 3).forEach((f) => { apart(assert, f.labels); assert.deepEqual(f.crossed, [], 'no word over a wall (P-2693)'); });
      assert.deepEqual([facts[1].systems, facts[1].wide], [['KV1', 'VS1'], 0]); assert.ok(words(facts[1]).some((x) => /^KV1 .*\+0[.,]30$/.test(x)), words(facts[1]).join());
      assert.deepEqual([facts[2].systems, words(facts[2]), facts[2].arrows], [['LB01-F', 'LB01-T'], ['400×200', 'Ø160', 'Ø315'], 0]); assert.ok(!words(facts[3]).some((x) => /LB01-F|VS1/.test(x)) && words(facts[3]).includes('LB01-T Ø315'), 'only what the crop has: ' + words(facts[3]).join());
      assert.ok(facts[4] === undefined, 'nothing of it on a usual plan');
      // The circuit at each outlet, the cable, and a line to the outlet that no cable is drawn to.
      const power = facts[5]; assert.deepEqual([power.systems, words(power), power.labels.filter((x) => x.text === 'G1').length, power.symbols], [['G1', 'Kanalisation'], ['AC1', 'G1', 'G1 Ø12', 'Kanalisation 300×60'], 2, ['board']]); assert.ok(got[5].facts.signs.filter((x) => x === 'outlet').length === 2 && power.lines >= 2, JSON.stringify(power)); apart(assert, power.labels);
      const planSheet = D.require('viz/plan-sheet'); const built = planSheet.build(got[0]); assert.deepEqual(['>LB01-T Ø315<', `>${got[0].facts.rooms[0].name}<`, '>VS1 (', `>${D.require('ui/i18n').t('drawing.services.symbol.firedamper')}<`].filter((x) => !built.pages[0].includes(x)), [], 'on the sheet with its key'); assert.ok(await planSheet.toPdf(built));
      const words2 = ['outlet', 'light'].map((x) => `>${D.require('ui/i18n').t('devices.symbol.' + x)}<`); const named = (sheet) => words2.map((x) => planSheet.build(sheet).pages[0].split(x).length - 1);
      assert.deepEqual([named(got[0]), named(got[5]), named(got[1])], [[1, 1], [1, 1], [0, 0]], 'the outlets and luminaires on the drawing are in the key too');
      const own = (await sheets.sheetsOf(ds, { drawings: [{ ...PLAN, services: SAY, legend: true }] })).sheets; assert.deepEqual(named(own[0]), [1, 1], 'once, with a legend of its own');
      const dxf = await D.require('viz/model-dxf').fromSheets(got.slice(0, 1), { units: 'm' }); assert.ok(['BUILDING', 'SYSTEM-LB01-T', 'SYSTEM-VS1', 'SYSTEM-TEXT'].every((x) => dxf.layers.includes(x)) && new TextDecoder('windows-1252').decode(dxf.bytes).includes('LB01-T Ø160'), 'in CAD: ' + dxf.layers.join());
      const { steps } = await sheets.ifcStepsOf(ds, { drawings: list.slice(0, 1) }); const args = steps.find((x) => x.tool === 'create_drawing').args; assert.ok(args.labels.some((l) => l.text === 'LB01-F 400×200' && l.element.length === 22), JSON.stringify(args.labels));
      const tools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const out = tools.call(tools.create(house.id), 'create_drawing', args); assert.ok(out.ok, JSON.stringify(out));
    });
    return 'ok';
  }, 240000);

  test('sheet services P-1683: a symbol is lines on its element, its areas hatched, and an annotation of its own in IFC', async (assert) => {
    const [symbols, services] = await D.ensure(['kontrollera'], () => [D.require('viz/service-symbols'), D.require('viz/sheet-services')]); const S = { own: new Map([[1, { id: 1, guid: 'V' }], [2, { id: 2, guid: 'P' }], [3, { id: 3, guid: 'O' }]]), marks: [{ id: 1, name: 'check', at: [2, 3], size: 4, angle: 0 }], risers: [{ p: { id: 2, guid: 'P' }, kind: 'up', at: [5, 5], size: 3 }], arrows: [{ of: { id: 2, guid: 'P' }, c: [10, -20], angle: 0, size: 2 }] };
    const got = services.symbolsOf(S, 100, [{ id: 3, lines: [[[0, 0], [1, 0]]] }, { id: 9, lines: [[[0, 0], [1, 0]]] }]); assert.deepEqual(got.map((x) => [x.element, x.lines.length]), [['V', 3], ['P', 2], ['O', 1], ['P', 2]], 'only what the drawing has of the installations');
    const near = (p, q) => assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-9, p + ' for ' + q); near(got[0].lines[0][1], [2, 3]); near(got[0].lines[1][0], [2.2, 3 - 0.12]); near(got[3].lines[0][0], [1.1, 2]);
    assert.ok(got[0].lines[2].length >= 8 && got[0].lines[2].every((p) => p[0] >= 1.8 - 1e-9 && p[0] <= 2 && Math.abs(p[1] - 3) <= 0.12), 'the filled half is hatched within itself');
    assert.ok(symbols.NAMES.every((n) => { const l = symbols.linesOf(n, [0, 0], 4, 0.3); return l.length && l.length <= 20 && l.flat().length <= 500 && l.flat().flat().every(Number.isFinite); }), 'every symbol fits in one annotation');
    await withHouse('Symbolhuset', async ({ house, ds, sheets }) => {
      const def = { drawings: [{ ...PLAN, services: SAY }] }; const step = async (o) => (await sheets.ifcStepsOf(ds, def, o)).steps.find((x) => x.tool === 'create_drawing').args; const facts = (await sheets.sheetsOf(ds, def)).sheets[0].facts.services;
      const { annotations } = await step({ symbols: true }); assert.ok(annotations.length >= facts.symbols.length + facts.risers.length + facts.arrows && annotations.every((x) => x.type === 'SYMBOL' && x.element.length === 22 && x.lines.every((l) => l.length > 1 && l.every((p) => p.length === 3))), JSON.stringify(annotations).slice(0, 400));
      assert.ok(!('annotations' in await step({ symbols: false })), 'none without a kind for them');
      const ops = await D.ensure(['ai'], () => D.require('ai/model-ops')); const kinds = ops.ENUMS.drawing_annotations; const had = kinds.includes('SYMBOL'); if (!had) kinds.push('SYMBOL');
      try { const tools = D.require('ai/write-tools'); const cs = tools.create(house.id); const out = tools.call(cs, 'create_drawing', await step({})); assert.ok(out.ok, JSON.stringify(out)); assert.deepEqual(cs.ops[0].annotations[0], annotations[0]); } finally { if (!had) kinds.splice(kinds.indexOf('SYMBOL'), 1); }
    });
    return 'ok';
  }, 240000);

  test('sheet services P-1616: a round duct has its long sides from above, and a room is named clear of the pipes and symbols', async (assert) => {
    // A cylinder of 24 sides along x, 2 m long and 0.2 m through, its middle at y 1.
    const N = 24; const positions = []; for (const x of [0, 2]) for (let i = 0; i < N; i++) { const a = (i / N) * 2 * Math.PI; positions.push(x, 1 + 0.1 * Math.cos(a), 3 + 0.1 * Math.sin(a)); }
    const index = []; for (let i = 0; i < N; i++) { const j = (i + 1) % N; index.push(i, N + i, N + j, i, N + j, j); }
    const { elements } = await D.require('data/model-elevations').elevationAsync({ batches: [{ positions, index }], byElement: new Map([[7, [0, 0, index.length]]]) }, [7], 'top', (x, y, z) => [x, y, z], { fine: true });
    const long = []; const e = elements[0].edges; for (let i = 0; i < e.length; i += 4) if (Math.abs(e[i + 2] - e[i]) > 1.9) long.push(e[i + 1]); assert.deepEqual(long.sort(), [0.9, 1.1]);
    const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const outline = [[0, 0, 6, 0], [6, 0, 6, 5], [6, 5, 0, 5], [0, 5, 0, 0]].flat(); const rooms = [{ name: '1 Kök', at: [3, 2.5], outline }];
    sheets.clearNames(rooms, [], [], 100, 1, { lines: [[0, 2, 6, 2]], boxes: [[27, -28, 33, -22]] }); const [x, y] = rooms[0].at; assert.ok(Math.abs(y - 2) >= 0.35 && (Math.abs(x - 3) > 0.6 || Math.abs(y - 2.5) > 0.6) && Math.hypot(x - 3, y - 2.5) < 2, JSON.stringify(rooms[0].at));
    return 'ok';
  });

  test('sheet services P-1917: a large body seen from above and a plan\'s words are made in turns, and are the same as at once', async (assert) => {
    await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
    // A wavy floor of 80 000 triangles in one element, which was read without a rest before.
    const N = 200; const positions = []; for (let y = 0; y <= N; y++) for (let x = 0; x <= N; x++) positions.push(x * 0.1, y * 0.1, (x + y) % 7 ? 0 : 0.02);
    const index = []; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * (N + 1) + x; index.push(i, i + 1, i + N + 2, i, i + N + 2, i + N + 1); }
    const elevations = D.require('data/model-elevations'); const turns = D.require('platform/turns'); const make = () => elevations.elevationAsync({ batches: [{ positions, index }], byElement: new Map([[7, [0, 0, index.length]]]) }, [7], 'top', (x, y, z) => [x, y, z], { fine: true });
    const real = turns.pace; let rests = 0; const paced = (/** @type {boolean} */ always) => { turns.pace = () => ({ due: () => always, rest: async () => { rests++; if (rests % 50 === 0) await turns.next(); } }); };
    let rested; let once; try { paced(true); rested = await make(); assert.ok(rests > 200, `${rests} places to rest`); paced(false); once = await make(); } finally { turns.pace = real; }
    assert.equal(once.triangles, 80000); assert.ok(once.elements[0].edges.length > 100); assert.deepEqual(rested, once);
    // Where the words of a plan's installations stand: one step at a time, and at once.
    const services = D.require('viz/sheet-services'); const line = (/** @type {number} */ id, /** @type {number} */ y) => ({ id, guid: 'g' + id, cls: 'IfcPipeSegment', trade: 'pipe', role: 'run', name: '', system: 'VS1', size: 'DN 20', width: 0.02, storey: 'Plan 1', at: [3, y, 1], line: [[[0, y, 1], [6, y, 1]]], ports: [] });
    const read = { parts: new Map([1, 2, 3, 4].map((i) => [i, line(i, i)])), systems: [{ name: 'VS1', kind: 'HEATING', trade: 'pipe' }] }; const o = () => ({ names: ['plan 1'], floor: 0, next: 3, flat: (/** @type {number[]} */ p) => p, box: null, scale: 100, k: 1, taken: [], seen: [] });
    const work = services.laying(read, SAY, o()); let steps = 0; let x = work.next(); while (!x.done) { steps++; x = work.next(); } assert.ok(steps >= 8, `${steps} steps`);
    const whole = services.layout(read, SAY, o()); assert.ok(whole.labels.length > 0); assert.deepEqual(services.factsOf(x.value), services.factsOf(whole));
    return 'ok';
  });

  test('sheet services P-1684: a part of IFC2X3\'s general classes is of its type\'s trade, and rooms on one place are named apart', async (assert) => {
    const parts = await D.ensure(['kontrollera'], () => D.require('analysis/service-parts')); const nodes = [[1, 'IFCFLOWSEGMENT'], [2, 'IFCFLOWSEGMENT'], [3, 'IFCFLOWTERMINAL'], [4, 'IFCFLOWTERMINAL']].map(([id, typ]) => ({ id, guid: 'g' + id, typ, namn: 'D' + id, ports: [], kinds: new Set() }));
    const got = parts.partsOf({ net: { nodes: new Map(nodes.map((x) => [x.id, x])), ports: new Map(), systems: new Map() }, places: null, runs: null, sizes: null }, new Map(), new Map(), new Map([[1, 'IfcPipeSegment'], [2, 'IfcDuctSegment'], [3, 'IfcAirTerminal']]));
    assert.deepEqual(Array.from(got.parts.values(), (p) => [p.cls, p.trade, p.role]), [['IfcPipeSegment', 'pipe', 'run'], ['IfcDuctSegment', 'air', 'run'], ['IfcAirTerminal', 'air', 'part'], ['IFCFLOWTERMINAL', '', 'part']]);
    const services = D.require('viz/sheet-services'); const read = { parts: got.parts, systems: got.systems }; for (const p of got.parts.values()) p.storey = 'Plan 1'; const o = { names: ['plan 1'], floor: 0, next: 3, flat: (p) => p, box: null, scale: 100, k: 1, taken: [], seen: [] };
    const air = services.layout(read, { ...SAY, show: 'air' }, o); assert.deepEqual([air.own.size, air.noTrade, services.layout(read, SAY, o).noTrade], [2, 1, 0]); assert.ok(services.sectionsOf(air)[0].lines.includes(D.require('ui/i18n').t('drawing.services.notrade', { n: 1 })));
    const sheets = D.require('viz/model-sheets'); const outline = [[0, 0, 6, 0], [6, 0, 6, 5], [6, 5, 0, 5], [0, 5, 0, 0]].flat(); const rooms = ['A101 Foyer', 'A101-M Foyer MEP Space'].map((name) => ({ name, at: [3, 2.5], outline })); sheets.clearNames(rooms, [], [], 100, 1);
    assert.deepEqual(rooms[0].at, [3, 2.5]); assert.ok(Math.abs(rooms[1].at[1] - 2.5) >= 0.7, JSON.stringify(rooms[1].at));
    return 'ok';
  });

  test('sheet services P-1684: the sheet has room for all of the installations, keeps the words in its frame and names a row of equal branches once', async (assert) => {
    const datasets = D.require('data/datasets'); const fix = D.require('tests/fixtures/service-house'); const f = D.require('tests/fixtures/small-ifc').start({ name: 'gles.ifc' }); f.contain(f.storeys[0], [f.add(`IFCWALL('${f.G()}',$,'Vägg',$,$,#${f.place(0, 0)},#${f.box(2, 0.2, 2.5)},$,$)`)]);
    const PARTS = [['H', 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [0.315], [[0, 1, 2.5, 'SINK'], [24, 1, 2.5, 'SOURCE']], 'LB01-T']].concat(Array.from({ length: 10 }, (_v, i) => ['G' + i, 'IFCDUCTSEGMENT', 'RIGIDSEGMENT', [0.125], [[2 + i * 2, 1.2, 2.5, 'SINK'], [2 + i * 2, 2, 2.5, 'SOURCE']], 'LB01-T']));
    const { text } = fix.written(f.text(), PARTS, [], { 'LB01-T': 'VENTILATION' }); const house = await D.require('io/import').run(new File([text], 'gles.ifc'), { format: 'model' }, null, 'Glesa kanaler');
    try {
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const ds = await datasets.get(house.id); const drawings = [{ ...PLAN, services: { ...SAY, say: ['system', 'size', 'height'] } }]; const [sheet] = (await sheets.sheetsOf(ds, { drawings })).sheets;
      const { ext, services, scale } = sheet.facts; assert.ok(ext[0] <= 0 && ext[2] >= 24 && ext[3] >= 2, 'all of the duct is shown: ' + JSON.stringify(ext));
      const F = D.require('viz/model-sheet-parts').frameOf(sheet.paper, sheet.orientation); const focus = sheet.site.focus; const middle = [((focus[0] + focus[2]) / 2) * 1000 / scale, (-(focus[1] + focus[3]) / 2) * 1000 / scale];
      for (const x of services.labels) assert.ok(x.angle || (Math.abs(x.at[0] - middle[0]) + x.size[0] / 2 <= F.w / 2 && Math.abs(x.at[1] - middle[1]) + x.size[1] / 2 <= F.h / 2), 'in the frame: ' + JSON.stringify(x));
      const small = services.labels.filter((x) => x.text.includes('Ø125')); assert.ok(small.length >= 1 && small.length <= 6, 'ten equal branches are named a few times: ' + small.length); assert.ok(sheet.site.sections[0].lines.includes(D.require('ui/i18n').t('drawing.services.alike')), sheet.site.sections[0].lines.join()); assert.equal(services.left.length, 0);
      assert.equal(String((await sheets.listOf(ds, { drawings })).rows[0]).includes('1:' + scale), true, 'the list of drawings has the scale of the sheet');
    } finally { await datasets.remove(house.id).catch(() => {}); }
    return 'ok';
  }, 240000);

  test('sheet services P-1616: a model without installations says so on the sheet', async (assert) => {
    const datasets = D.require('data/datasets'); const f = D.require('tests/fixtures/small-ifc').start({ name: 'tomt.ifc' }); f.contain(f.storeys[0], [f.add(`IFCWALL('${f.G()}',$,'Vägg',$,$,#${f.place(0, 0)},#${f.box(5, 3, 2.5)},$,$)`)]);
    const house = await D.require('io/import').run(new File([f.text()], 'tomt.ifc'), { format: 'model' }, null, 'Utan installationer');
    try {
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); const [sheet] = (await sheets.sheetsOf(await datasets.get(house.id), { drawings: [{ ...PLAN, services: SAY }] })).sheets;
      assert.equal(sheet.facts.services.parts, 0); assert.ok(sheet.site.sections[0].lines.includes(D.require('ui/i18n').t('drawing.services.none')), JSON.stringify(sheet.site.sections[0].lines));
    } finally { await datasets.remove(house.id).catch(() => {}); }
  }, 240000);

  test('sheet services P-1616: the form turns them on without the walls\' measures, chooses and turns them off again', async (assert) => {
    await withHouse('Installationsformuläret', async ({ house }) => {
      const store = D.require('data/model-drawings'); const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); await store.write(house.id, { drawings: [{ kind: 'plan', storey: 'Plan 1' }] });
      const host = h('div', { style: { position: 'fixed', left: '0', top: '0', width: '600px', maxHeight: '100vh', overflow: 'auto', zIndex: '130', background: 'var(--dm-surface)' } }); const form = formMod.create(house.id, { index: 0 }, {}); host.append(form.preview, form.side); document.body.append(host);
      const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`)); const kept = async () => (await store.read(house.id)).drawings[0]; const turn = (el, on) => { el.checked = on; el.dispatchEvent(new Event('change', { bubbles: true })); }; const about = () => find('about').textContent;
      try {
        await waitFor(() => find('section="services"'), 'the section'); find('section="services"').open = true; assert.ok(!find('services-show'), 'no choices until it is on');
        turn(find('services'), true); const on = await waitFor(async () => { const d = await kept(); return d.services && d; }, 'kept'); assert.deepEqual([on.services, on.measures], [SAY, 'none']); assert.ok(find('section="services"').open, 'the section stays open');
        const lines = await waitFor(() => find('services-lines'), 'the choices'); lines.value = 'single'; lines.dispatchEvent(new Event('change', { bubbles: true })); turn(await waitFor(() => find('services-say="height"'), 'the heights'), true);
        await waitFor(async () => { const s = (await kept()).services; return s.lines === 'single' && s.say.join() === 'system,size,height'; }, 'the choices kept'); await waitFor(() => /1:\d/.test(about()) && find('preview').complete && find('preview').naturalWidth, 'the sheet');
        turn(find('services'), false); await waitFor(async () => { const d = await kept(); return !d.services && !d.measures; }, 'as before');
      } finally { form.dispose(); host.remove(); }
    });
    return 'ok';
  }, 240000);
})();

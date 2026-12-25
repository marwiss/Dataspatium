// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the riser and the flow diagram of a model's installations (P-1616; analysis/service-diagram, viz/diagram-sheet, `diagram` of
 * data/model-drawings): what is read out of the network, what does not hang together, the sheets, and the form.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const h = D.require('ui/base').h;
  const waitFor = async (fn, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 60000) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } return v; };
  async function withTower(name, fn) {
    const datasets = D.require('data/datasets'); const { text } = D.require('tests/fixtures/service-house').tower();
    const house = await D.require('io/import').run(new File([text], 'stammar.ifc'), { format: 'model' }, null, name);
    try { const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets')); return await fn({ house, sheets, ds: await datasets.get(house.id) }); } finally { await datasets.remove(house.id).catch(() => {}); }
  }
  /** Parts of a network made by hand: [name, class, role, size, line or place], and which are connected, out of the first into the second. */
  function made(list, joins, system = 'S') {
    const parts = new Map(list.map(([name, cls, role, size, at], i) => [i + 1, { id: i + 1, guid: '', cls, name, trade: 'pipe', role, system, size, line: role === 'run' ? [at] : [], at: role === 'run' ? null : at, ports: [], width: 0.02, form: '', storey: '' }])); const by = new Map(Array.from(parts.values(), (p) => [p.name, p]));
    for (const [a, b, at] of joins) { by.get(a).ports.push({ at, to: b ? [by.get(b).id] : [], flow: 'SOURCE' }); if (b) by.get(b).ports.push({ at, to: [by.get(a).id], flow: 'SINK' }); }
    return { parts, systems: [{ name: system, kind: 'HEATING', n: parts.size }] };
  }

  test('service diagram P-1616: a tree from what drives it, a loop cut once, and a tree too large for its sheet goes on under a letter', async (assert) => {
    const [diagram, sheet] = await D.ensure(['kontrollera'], async () => { await D.require('viz/plan-font').load(); return [D.require('analysis/service-diagram'), D.require('viz/diagram-sheet')]; });
    const ring = made([['Pump', 'IfcPump', 'part', '', [0, 0, 0]], ['A', 'IfcPipeSegment', 'run', 'DN20', [[0, 0, 0], [3, 0, 0]]], ['T', 'IfcPipeFitting', 'fitting', '', [3, 0, 0]], ['B', 'IfcPipeSegment', 'run', 'DN15', [[3, 0, 0], [6, 0, 0]]], ['R', 'IfcSpaceHeater', 'part', '', [6, 0, 0]], ['C', 'IfcPipeSegment', 'run', 'DN20', [[3, 0, 0], [0, 0, 0]]]],
      [['Pump', 'A', [0, 0, 0]], ['A', 'T', [3, 0, 0]], ['T', 'B', [3, 0, 0]], ['B', 'R', [6, 0, 0]], ['T', 'C', [3, 0, 0]], ['C', 'Pump', [0, 0, 0]]]);
    const got = diagram.treeOf(ring.parts, diagram.piecesOf(ring.parts)[0]); assert.equal(got.root.part.name, 'Pump'); assert.equal(got.loops, 1, 'the ring is cut once');
    const list = [['P', 'IfcBoiler', 'part', '', [0, 0, 0]]]; const joins = []; let last = 'P';
    for (let i = 0; i < 40; i++) { const x = i * 2; list.push([`M${i}`, 'IfcPipeSegment', 'run', 'DN32', [[x, 0, 0], [x + 2, 0, 0]]], [`T${i}`, 'IfcPipeFitting', 'fitting', '', [x + 2, 0, 0]], [`S${i}`, 'IfcPipeSegment', 'run', 'DN15', [[x + 2, 0, 0], [x + 2, 2, 0]]], [`Radiator ${String.fromCharCode(65 + (i % 26))}${i}`, 'IfcSpaceHeater', 'part', '', [x + 2, 2, 0]]); joins.push([last, `M${i}`, [x, 0, 0]], [`M${i}`, `T${i}`, [x + 2, 0, 0]], [`T${i}`, `S${i}`, [x + 2, 0, 0]], [`S${i}`, list[list.length - 1][0], [x + 2, 2, 0]]); last = `T${i}`; }
    const large = made(list, joins); let n = 0; const trees = sheet.parted(diagram.treeOf(large.parts, diagram.piecesOf(large.parts)[0]).root, 280, 24, () => String(++n)); const every = (r) => [r].concat(...r.kids.map(every));
    assert.ok(trees.length > 2 && trees.every((x) => x.rows <= 24 && every(x.root).every((k) => k.end <= 280)), JSON.stringify(trees.map((x) => x.rows))); assert.equal(trees.flatMap((x) => every(x.root)).filter((x) => /^Radiator/.test(x.name)).length, 40, 'each radiator once');
    assert.equal(trees.flatMap((x) => every(x.root)).filter((x) => x.kind === 'more').length, trees.length - 1, 'each part that goes on is told where it was cut');
  });

  test('service diagram P-1684: equal branches one after another are one with their number, and parts named apart are counted by their kind', async (assert) => {
    const [diagram, sheet] = await D.ensure(['kontrollera'], async () => { await D.require('viz/plan-font').load(); return [D.require('analysis/service-diagram'), D.require('viz/diagram-sheet')]; }); const { t } = D.require('ui/i18n');
    const list = [['P', 'IfcFan', 'part', '', [0, 0, 0]]]; const joins = []; let last = 'P';
    for (let i = 0; i < 60; i++) { const x = i * 2; list.push([`M${i}`, 'IfcDuctSegment', 'run', i < 30 ? 'Ø400' : 'Ø315', [[x, 0, 0], [x + 2, 0, 0]]], [`T${i}`, 'IfcDuctFitting', 'fitting', '', [x + 2, 0, 0]], [`S${i}`, 'IfcDuctSegment', 'run', 'Ø125', [[x + 2, 0, 0], [x + 2, 2, 0]]], [`Don-d${i}`, 'IfcAirTerminal', 'part', 'Ø125', [x + 2, 2, 0]]); joins.push([last, `M${i}`, [x, 0, 0]], [`M${i}`, `T${i}`, [x + 2, 0, 0]], [`T${i}`, `S${i}`, [x + 2, 0, 0]], [`S${i}`, `Don-d${i}`, [x + 2, 2, 0]]); last = `T${i}`; }
    const long = made(list, joins, 'LB01-T'); const tree = diagram.fold(diagram.treeOf(long.parts, diagram.piecesOf(long.parts)[0]).root); const every = (r) => [r].concat(...r.kids.map(every)); const ends = every(tree).filter((x) => x.kind === 'part' && x !== tree);
    assert.equal(ends.reduce((s, x) => s + x.n, 0), 60, 'each terminal counted once'); assert.ok(ends.length <= 3, JSON.stringify(ends.map((x) => x.n))); assert.deepEqual(every(tree).flatMap((x) => (x.line ? x.line.sizes : [])).filter((x) => x !== 'Ø125').filter((x, i, l) => x !== l[i - 1]), ['Ø400', 'Ø315'], 'the sizes along the line');
    const titleOf = (/** @type {string} */ x) => [x]; const o = { storeys: [{ name: 'Plan 1', floor: -1 }], titleOf }; const [flow, ...rest] = await sheet.sheetsOf(long, { form: 'flow', show: 'all' }, o); assert.ok(rest.length < 2 && flow.facts.diagram.said.length, JSON.stringify(flow.facts.diagram.said));
    const [riser] = await sheet.sheetsOf(long, { form: 'riser', show: 'all' }, o); assert.ok(riser.facts.diagram.stops[0][0][3].some((x) => x === `60 × ${t('drawing.services.symbol.supply')} Ø125`), JSON.stringify(riser.facts.diagram.stops));
    const apart = made([['A', 'IfcPump', 'part', '', [0, 0, 0]], ['B', 'IfcPump', 'part', '', [1, 0, 0]]], []); const [none] = await sheet.sheetsOf(apart, { form: 'flow', show: 'all' }, o); assert.deepEqual([none.site.sections[0].lines, none.site.sections.some((x) => x.lines.includes(t('drawing.diagram.whole')))], [[t('drawing.diagram.loose')], false]);
  });

  /** A house of three storeys: thirty stacks on one main, and four hundred valves that hang together with nothing. */
  function crowd() {
    const list = [['P', 'IfcPump', 'part', 'DN50', [0, 0, 0.5]]]; const joins = []; let last = 'P';
    for (let i = 0; i < 30; i++) { const x = i * 4; list.push([`M${i}`, 'IfcPipeSegment', 'run', 'DN50', [[x, 0, 0.5], [x + 4, 0, 0.5]]], [`T${i}`, 'IfcPipeFitting', 'fitting', '', [x + 4, 0, 0.5]], [`R${i}`, 'IfcPipeSegment', 'run', 'DN20', [[x + 4, 0, 0.5], [x + 4, 0, 6.5]]], [`Radiator-${i}`, 'IfcSpaceHeater', 'part', 'DN15', [x + 4, 0, 6.5]]); joins.push([last, `M${i}`, [x, 0, 0.5]], [`M${i}`, `T${i}`, [x + 4, 0, 0.5]], [`T${i}`, `R${i}`, [x + 4, 0, 0.5]], [`R${i}`, `Radiator-${i}`, [x + 4, 0, 6.5]]); last = `T${i}`; }
    for (let i = 0; i < 400; i++) { const z = [0.5, 3.5, 3.5, 6.5][i % 4]; list.push([`A${i}`, 'IfcPipeSegment', 'run', 'DN15', [[i, 9, z], [i + 0.5, 9, z]]], [`Kran${i}`, 'IfcValve', 'part', 'DN15', [i + 0.5, 9, z]]); joins.push([`A${i}`, `Kran${i}`, [i + 0.5, 9, z]]); }
    return made(list, joins, 'VS1');
  }
  test('service diagram P-1816: what lies in one storey stands where there is room, over nothing else, so that a large model takes few sheets', async (assert) => {
    const [diagram, sheet, planSheet] = await D.ensure(['kontrollera'], async () => { await D.require('viz/plan-font').load(); return [D.require('analysis/service-diagram'), D.require('viz/diagram-sheet'), D.require('viz/plan-sheet')]; }); const storeys = [0, 3, 6].map((floor, i) => ({ name: `Plan ${i + 1}`, floor })); const read = crowd();
    const sheets = await sheet.sheetsOf(read, { form: 'riser', show: 'all' }, { storeys, titleOf: (/** @type {string} */ x) => [x] }); assert.ok(sheets.length <= 9, `${sheets.length} sheets, 39 before`); const { stops } = sheets[0].facts.diagram; assert.deepEqual([stops.length, stops.flat().filter((s) => s[3].some((/** @type {string} */ x) => /^Kran/.test(x))).length], [401, 400], 'every piece is there');
    const frame = planSheet.frameOf('A3'); const got = sheet.riserPages(diagram.piecesOf(read.parts).map((p) => diagram.stacksOf(read.parts, p, storeys)), 3, frame, 8); assert.equal(got.pages, sheets.length); assert.ok(!got.over && got.tall.reduce((s, v) => s + v, 0) * got.k <= frame.h, JSON.stringify(got.tall));
    // Each stop's words and line: the sheet, the storey, from and to across, from and to down.
    const boxes = got.pieces.flat().map((s) => { const c = got.cols[s.col]; const e = got.cols[s.last]; return { page: c.page, last: e.page, band: s.band, u: c.x, v: e.x + (s.words.length ? e.width : 0), top: s.y - 2, bottom: s.y + Math.max(0, s.words.length - 1) * 4.4 + 1 }; }).filter((b) => b.page === b.last);
    let hits = 0; boxes.forEach((a, i) => { for (let j = i + 1; j < boxes.length; j++) { const b = boxes[j]; if (a.page === b.page && a.band === b.band && a.u < b.v - 1e-6 && b.u < a.v - 1e-6 && a.top < b.bottom && b.top < a.bottom) hits++; } }); assert.deepEqual([boxes.length > 420, hits], [true, 0], 'none over another'); assert.ok(boxes.every((b) => b.bottom <= got.tall[b.band] + 1e-6), 'each in its storey');
    const built = sheets.map((s) => planSheet.build(s)); assert.ok(built[0].pages[0].includes('>Kran') && built[0].pages[0].includes('>Radiator'), 'the first has both');
    return 'ok';
  });

  test('service diagram P-1848: parts without a system are divided by what hangs together, each group with a name and a line of its own, and an apparatus parts what goes from what comes back', async (assert) => {
    const [diagram, sheet, planSheet] = await D.ensure(['kontrollera'], async () => { await D.require('viz/plan-font').load(); return [D.require('analysis/service-diagram'), D.require('viz/diagram-sheet'), D.require('viz/plan-sheet')]; }); const { t } = D.require('ui/i18n'); const storeys = [0, 3].map((floor, i) => ({ name: `Plan ${i + 1}`, floor }));
    const list = [['Panna', 'IfcBoiler', 'part', '', [0, 0, 1]], ['Fram', 'IfcPipeSegment', 'run', 'DN20', [[0, 0, 1], [5, 0, 1]]], ['Ventil', 'IfcValve', 'part', '', [5, 0, 1]], ['Fram2', 'IfcPipeSegment', 'run', 'DN20', [[5, 0, 1], [9, 0, 1]]], ['Radiator', 'IfcSpaceHeater', 'part', '', [9, 0, 1]], ['Retur', 'IfcPipeSegment', 'run', 'DN20', [[9, 0, 1], [0, 1, 1]]], ['K1', 'IfcPipeSegment', 'run', 'DN15', [[0, 9, 1], [4, 9, 1]]], ['Kran', 'IfcValve', 'part', '', [4, 9, 1]], ['N1', 'IfcPipeSegment', 'run', 'DN15', [[0, 5, 1], [4, 5, 1]]], ['N2', 'IfcPipeSegment', 'run', 'DN15', [[4, 5, 1], [8, 5, 1]]]];
    const read = made(list, [['Panna', 'Fram', [0, 0, 1]], ['Fram', 'Ventil', [5, 0, 1]], ['Ventil', 'Fram2', [5, 0, 1]], ['Fram2', 'Radiator', [9, 0, 1]], ['Radiator', 'Retur', [9, 0, 1]], ['Retur', 'Panna', [0, 1, 1]], ['K1', 'Kran', [4, 9, 1]], ['N1', 'N2', [4, 5, 1]]], ''); read.parts.get(9).system = 'KV1'; read.systems.push({ name: 'KV1', kind: '', n: 1 });
    const { parts, groups } = diagram.dividedOf(read.parts, (trade, n) => `${trade} ${n}`); const of = (name) => Array.from(parts.values()).find((p) => p.name === name).system;
    assert.deepEqual(['Panna', 'Fram', 'Ventil', 'Fram2', 'Radiator', 'Retur', 'K1', 'Kran', 'N1', 'N2'].map(of), ['pipe 1', 'pipe 1', 'pipe 1', 'pipe 1', 'pipe 1', 'pipe 3', 'pipe 2', 'pipe 2', 'KV1', ''], 'what hangs on a named system stays without'); assert.deepEqual(groups.map((g) => g.n), [5, 2, 1]); assert.equal(read.parts.get(1).system, '', 'the parts given are as they were');
    const o = { storeys, titleOf: (/** @type {string} */ x) => [x] }; for (const form of ['riser', 'flow']) {
      const [s] = await sheet.sheetsOf(read, { form, show: 'all' }, o); const f = s.facts.diagram; const name = t('drawing.diagram.group.pipe'); assert.deepEqual(f.groups, [[name + ' 1', 5], [name + ' 2', 2], [name + ' 3', 1]]);
      assert.ok(f.said.includes(t('drawing.diagram.nosystem', { n: 9 })) && f.said.includes(t('drawing.diagram.grouped', { n: 3 })), JSON.stringify(f.said)); assert.ok(s.site.sections[0].items.filter((x) => x.key.startsWith('system|' + name)).length === 3, 'each in the column');
      // So small a diagram leaves the sheet empty and is drawn larger, with its words, and still inside the frame (G509).
      const frame = planSheet.frameOf('A3'); const svg = planSheet.build(s).pages[0]; assert.ok(f.size > 1.2 && f.size <= 2, form + ': ' + f.size); assert.ok(svg.includes('>Panna') && !/NaN/.test(svg), form); assert.ok(frame.w > 0);
    }
  });

  test('service diagram P-1848: a line in the slab stays in one storey though each of its parts is said to be in another', async (assert) => {
    const diagram = await D.ensure(['kontrollera'], () => D.require('analysis/service-diagram')); const storeys = [0, 3].map((floor, i) => ({ name: `Plan ${i + 1}`, floor })); const list = [['Flakt', 'IfcFan', 'part', '', [0, 0, 2]]]; const joins = []; let last = 'Flakt'; let z = 2;
    for (let i = 0; i < 20; i++) { const at = i % 2 ? 3.02 : 2.95; list.push([`D${i}`, 'IfcDuctSegment', 'run', 'Ø125', [[i, 0, at], [i + 1, 0, at]]]); joins.push([last, `D${i}`, [i, 0, z]]); last = `D${i}`; z = at; }
    const read = made(list, joins); for (const p of read.parts.values()) p.storey = `Plan ${1 + (p.id % 2)}`; read.parts.get(1).storey = 'Plan 1';
    const { stops } = diagram.stacksOf(read.parts, diagram.piecesOf(read.parts)[0], storeys); assert.deepEqual(stops.map((s) => s.band), [0], 'one stop with the fan');
  });

  test('service diagram P-1616: the definition keeps the diagram, its trade and its system, and its name says them', (assert) => {
    const m = D.require('data/model-drawings'); const { t } = D.require('ui/i18n'); const read = (d) => m.normalise({ drawings: [d] }, []).drawings[0];
    const d = read({ kind: 'schedule', diagram: { form: 'riser', show: 'x', system: ' VS1 ' }, paper: 'A2' }); assert.deepEqual(d, { kind: 'schedule', diagram: { form: 'riser', show: 'all', system: 'VS1' }, paper: 'A2' });
    assert.equal(m.titleOf(d), t('drawing.diagram.riser') + ' VS1'); assert.ok(read({ kind: 'schedule', diagram: { form: 'x' } }).schedule, 'a schedule when it is none');
  });

  test('service diagram P-1616: the stacks through the storeys and the flow from what drives it, with what does not hang together', async (assert) => {
    await withTower('Stamhuset', async ({ ds, sheets }) => {
      const { t } = D.require('ui/i18n'); const list = [{ kind: 'schedule', diagram: { form: 'riser', show: 'all' } }, { kind: 'schedule', diagram: { form: 'flow', show: 'all' } }, { kind: 'schedule', diagram: { form: 'riser', show: 'air' } }, { kind: 'schedule', diagram: { form: 'flow', show: 'all', system: 'KV1' }, paper: 'A2' }, { kind: 'schedule', diagram: { form: 'riser', show: 'power' } }];
      const got = (await sheets.sheetsOf(ds, { drawings: list })).sheets; assert.equal(got.length, 5); const of = got.map((s) => s.facts.diagram);
      assert.deepEqual(of[0].stops, [[['Plan 1', 1, null, ['Panna DN32', 'Radiator DN15']], ['Plan 2', 1, [0, 'VS1', 'DN25', 1], ['2 × Radiator DN15']], ['Plan 3', 1, [1, 'VS1', 'DN20', 1], ['Radiator DN20']]], [['Plan 3', 3, null, ['Flakt Ø250']], ['Plan 1', 3, [0, 'LB01-T', 'Ø250', 1], ['Tilluftsdon Ø250']]], [['Plan 1', 4, null, [t('drawing.diagram.open')]], ['Plan 3', 4, [0, 'KV1', 'DN22', 1], ['Tvattstall DN22']]]]);
      assert.deepEqual([of[0].said.includes(t('drawing.diagram.apart', { name: 'LB01-T', n: 2 })), of[0].said.some((x) => /K1, D3|D3, K1/.test(x)), of[3].said.length], [true, true, 1], JSON.stringify(of[0].said));
      const flow = of[1].nodes.filter((n) => n[0] === 'part').map((n) => n[1]).sort(); assert.deepEqual(flow, ['2 × Radiator', 'Flakt', 'Panna', 'Radiator', 'Radiator', 'Tilluftsdon', 'Tvattstall']); assert.ok(of[1].nodes.every((n) => !n[2] || n[2][2] === 1), 'all from what drives it');
      assert.deepEqual([of[2].pieces, of[3].pieces, got[3].paper, of[4].pieces], [1, 1, 'A2', 0]); assert.deepEqual([got[4].site.sections.length, got[4].site.sections[0].lines], [1, [t('drawing.diagram.none')]], 'no electricity');
      const planSheet = D.require('viz/plan-sheet'); const built = planSheet.build(got[0]); assert.ok(['>VS1 DN25<', '>2 × Radiator DN15<', '>Plan 3<', '>+3,00<'].every((x) => built.pages[0].includes(x) || (x === '>+3,00<' && built.pages[0].includes('>+3.00<'))), 'on the sheet'); assert.ok(await planSheet.toPdf(built)); const flows = planSheet.build(got[1]); assert.ok(flows.pages[0].includes('>Tilluftsdon<'));
      const rows = (await sheets.listOf(ds, { drawings: list })).rows; assert.equal(rows[0][2], t('drawing.diagram.riser')); assert.equal((await sheets.ifcStepsOf(ds, { drawings: list })).steps.filter((x) => x.tool === 'create_drawing').length, 0, 'a diagram is no view of the model in IFC');
    });
    return 'ok';
  }, 240000);

  test('service diagram P-1616: the plan\'s form adds a diagram, whose system is chosen among the model\'s, and it can be another table again', async (assert) => {
    await withTower('Stamformuläret', async ({ house }) => {
      const store = D.require('data/model-drawings'); const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form')); await store.write(house.id, { drawings: [{ kind: 'plan', storey: 'Plan 1' }] });
      const host = h('div', { style: { position: 'fixed', left: '0', top: '0', width: '600px', maxHeight: '100vh', overflow: 'auto', zIndex: '130', background: 'var(--dm-surface)' } }); const form = formMod.create(house.id, { index: 0 }, {}); host.append(form.preview, form.side); document.body.append(host);
      const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`)); const last = async () => { const l = (await store.read(house.id)).drawings; return l[l.length - 1]; }; const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
      try {
        await waitFor(() => find('section="services"'), 'the section'); find('section="services"').open = true; const add = find('diagram-add="riser"'); (add.querySelector('button') || add).click();
        const system = await waitFor(() => { const e = find('diagram-system'); return e && e.options.length === 4 && e; }, 'the systems'); assert.deepEqual(system.options.map((o) => o.value), ['', 'KV1', 'LB01-T', 'VS1']);
        set(system, 'VS1'); await waitFor(async () => { const d = (await last()).diagram; return d && d.form === 'riser' && d.system === 'VS1'; }, 'kept');
        await waitFor(() => find('preview').complete && find('preview').naturalWidth && !find('about').textContent.includes(D.require('ui/i18n').t('drawing.form.busy')), 'the sheet'); assert.ok(!/rad(er)?\b|row/.test(find('about').textContent), find('about').textContent);
        set(find('schedule'), 'diagram:flow'); await waitFor(async () => { const d = (await last()).diagram; return d && d.form === 'flow' && d.system === 'VS1'; }, 'the other diagram');
        set(find('schedule'), 'template:doors'); const back = await waitFor(async () => { const d = await last(); return d.schedule && d; }, 'a schedule'); assert.ok(!back.diagram);
      } finally { form.dispose(); host.remove(); }
    });
    return 'ok';
  }, 240000);
})();

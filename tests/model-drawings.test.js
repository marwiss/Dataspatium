// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what a model's drawings show and how large (P-136; viz/model-sheets, viz/model-hatch, viz/model-sheet-parts), on the house
 * of tests/fixtures/drawing-house whose measures are known: the layers of a wall and a floor (P-138), the model's own styles of its
 * materials (P-137), the measures inside the rooms (P-140), the paper and the scale (P-141), texts, leaders, their height and the
 * details (P-408), the part shown and what lies over the cut (P-517), the reflected ceiling plan (P-139), and the drawings and
 * dimensions kept in the model (P-562, P-477), and all of it in CAD (P-455). Every measure is read off the sheet's own SVG in millimetres on the paper.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const h = D.require('ui/base').h;
  const PLAN = { kind: 'plan', storey: 'Plan 1' };
  const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol;

  /** The house of the fixture as a model dataset, removed after `fn`. */
  async function withHouse(options, name, fn) {
    const datasets = D.require('data/datasets');
    const file = D.require('tests/fixtures/drawing-house').ifcFile(options);
    const house = await D.require('io/import').run(file, { format: 'model' }, null, name);
    try {
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
      const of = async (...list) => (await sheets.sheetsOf(await datasets.get(house.id), { drawings: list })).sheets;
      return await fn({ house, sheets, of, svg: (o) => D.require('viz/plan-sheet').build(o).pages[0] });
    } finally { await datasets.remove(house.id).catch(() => {}); }
  }
  /** The straight lines of a sheet drawn at a width (mm), and in an ink when given, as [x1, y1, x2, y2]. */
  function lines(svg, width, ink) {
    const out = [];
    for (const m of svg.matchAll(/<path d="([^"]*)"([^>]*)>/g)) {
      const w = /stroke-width="([\d.]+)"/.exec(m[2]); const c = /stroke="([^"]+)"/.exec(m[2]);
      if (!w || Number(w[1]) !== width || (ink && (!c || c[1] !== ink))) continue;
      let at = null;
      for (const p of m[1].matchAll(/([ML])\s*(-?[\d.]+)[ ,](-?[\d.]+)/g)) { const q = [Number(p[2]), Number(p[3])]; if (p[1] === 'L' && at) out.push([at[0], at[1], q[0], q[1]]); at = q; }
    }
    return out;
  }
  const level = (list, least) => list.filter((l) => near(l[1], l[3], 0.005) && Math.abs(l[2] - l[0]) >= least);
  const upright = (list, least) => list.filter((l) => near(l[0], l[2], 0.005) && Math.abs(l[3] - l[1]) >= least);
  const distinct = (values) => values.slice().sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 0.02);
  /** The sheet's words without its spaces (numbers are grouped with no-break ones). */
  const words = (svg) => svg.replace(/<[^>]+>/g, '|').replace(/[\s\u00a0\u202f]|&#160;|&#8239;|&#x202f;|&#xa0;|&nbsp;/gi, '');

  test('model drawings P-138: a material\'s hatching has its spacing on the paper, a band is a layer\'s part of a wall and a hole stays open', async (assert) => {
    const hatch = await D.ensure(['kontrollera'], () => D.require('viz/model-hatch'));
    assert.deepEqual(['Mineralull i betongvägg', 'Betong C30/37', 'Tegel', 'Träreglar', 'Stål S355', 'Gips'].map((m) => (hatch.hatchOfName(m) || { id: '-' }).id), ['insulation', 'concrete', 'masonry', 'wood', 'steel', '-']);
    const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    // A wall of 4 m, 0.3 m thick, in layers of 100 and 200 mm: 3000 of the 4000 mm² at 1:20 lies in the second.
    const bands = hatch.band([box(0, 0, 4, 0.3)], (p) => p[1], 0.1, Infinity);
    assert.ok(bands.length === 1 && near(hatch.areaOf(bands[0]), 0.8, 1e-9), 'the band\'s area: ' + JSON.stringify(bands));
    const set = hatch.linesOver([box(0, 0, 100, 10)], { angle: 0, spacing: 2 });
    assert.equal(set.length / 4, 5, 'lines 2 mm apart over 10 mm: ' + set.length / 4);
    const slant = hatch.linesOver([box(0, 0, 100, 10)], { angle: 45, spacing: 2 });
    const across = []; for (let i = 0; i < slant.length; i += 4) across.push((slant[i] + slant[i + 1]) / Math.SQRT2);
    const steps = distinct(across); assert.ok(steps.slice(1).every((v, i) => near(v - steps[i], 2, 0.001)), 'square to themselves 2 mm apart, rising to the right: ' + steps.slice(0, 3).join(', '));
    const holed = hatch.wound([box(0, 0, 10, 10), box(4, 4, 6, 6)]);
    assert.deepEqual(hatch.along(holed, [0, 5], [1, 0]), [[0, 4], [6, 10]], 'open in the hole');
    const use = { offset: 0, sense: 1, layers: [{ material: 'A', thickness: 0.1 }, { material: 'B', thickness: 0.2 }] };
    assert.deepEqual(hatch.layersOf(use, [-0.15, 0.15]).map((l) => l.material + ':' + Math.round(l.to * 1000)), ['A:-50', 'B:Infinity'], 'laid over a body placed about its middle');
    assert.deepEqual(hatch.layersOf(Object.assign({}, use, { sense: -1 }), [-0.3, 0]).map((l) => l.material), ['B', 'A'], 'the other way');
    assert.equal(hatch.layersOf(use, [0, 1]), null, 'a set that does not cover the body says nothing of where its layers lie');
  });

  test('model drawings P-138, P-137: a wall is drawn layer by layer in plan and section, in the model\'s own style where it has one', async (assert) => {
    await withHouse({}, 'Lagerhuset', async ({ of, svg }) => {
      const [plan, section, small] = await of({ ...PLAN, paper: 'A2', scale: 50, measures: 'none' }, { kind: 'section', id: 'A', axis: 'y', at: 4, paper: 'A2', scale: 50 }, { ...PLAN, scale: 200, measures: 'none' });
      assert.equal(plan.facts.layered, 5, 'the four outer walls and the inner one: ' + JSON.stringify(plan.facts));
      const s = svg(plan);
      // The south wall: its outer side the lowest heavy line, the lines between its layers 120 and 270 mm in, 2.4 and 5.4 mm at 1:50.
      const south = Math.max(...level(lines(s, 0.5), 20).map((l) => l[1]));
      const between = distinct(level(lines(s, 0.13), 20).map((l) => south - l[1])).filter((v) => v > 0.1 && v < 6.9);
      assert.ok(between.some((v) => near(v, 2.4)) && between.some((v) => near(v, 5.4)), 'between brick, wool and concrete: ' + between.join(', '));
      // Gypsum board of 13 mm is 0.26 mm at 1:50, too thin to draw apart; at 1:20 both boards show.
      const [close] = await of({ ...PLAN, crop: [5.8, 2, 6.3, 2.5], scale: 5, measures: 'none' });
      const wall = distinct(upright(lines(svg(close), 0.13), 20).map((l) => l[0]));
      assert.ok(wall.some((v, i) => i && near(v - wall[i - 1], 14)), 'the studs of 70 mm between the boards, 14 mm at 1:5: ' + wall.join(', '));
      assert.ok(lines(s, 0.09).length > 300, 'hatched with lines: ' + lines(s, 0.09).length);
      const cut = svg(section); const top = Math.min(...level(lines(cut, 0.5), 30).map((l) => l[1]));
      // The floor from z = -0.3: 200 mm of insulation, 100 mm of concrete; the roof's top at 2.8 m.
      const floor = distinct(level(lines(cut, 0.13), 30).map((l) => l[1] - top));
      assert.ok(floor.some((v) => near(v, 58)), 'the floor\'s layers part 2.9 m under the roof\'s top, 58 mm at 1:50: ' + floor.join(', '));
      assert.ok(small.facts.layered === 5 && level(lines(svg(small), 0.13), 20).length >= 0, 'drawn at 1:200 too');
      assert.ok(!/<pattern/.test(s + cut), 'no patterns: the hatching is lines, also in a DXF');
    });
    await withHouse({ style: true }, 'Stilhuset', async ({ house, sheets, of, svg }) => {
      const red = '#ff0000';
      // The north wall's 80 mm of concrete along one metre, 16 × 200 mm at 1:5.
      const [plan, section, other, app] = await of({ ...PLAN, crop: [2, 7.5, 3, 8.1], scale: 5, measures: 'none' }, { kind: 'section', id: 'A', axis: 'y', at: 4, paper: 'A2', scale: 50 },
        { kind: 'section', id: 'A', axis: 'y', at: 4, scale: 100 }, { ...PLAN, paper: 'A2', scale: 50, measures: 'none', styles: 'app' });
      const hatching = lines(svg(plan), 0.2, red); const ys = distinct(level(hatching, 150).map((l) => l[1]));
      assert.ok(ys.length >= 7 && ys.length <= 9 && ys.slice(1).every((v, i) => near(v - ys[i], 2, 0.005)), 'the concrete with the model\'s red lines 2 mm apart: ' + ys.join(', '));
      const blue = svg(section);
      assert.ok(/fill="#0000ff"/.test(blue) && !lines(blue, 0.2, red).length, 'a section at 1:50 in the style the model has for it');
      const wide = svg(other); assert.ok(!/fill="#0000ff"/.test(wide) && lines(wide, 0.2, red).length > 10, 'at 1:100 in the style for every view');
      assert.ok(lines(wide, 0.7, red).length > 3, 'the roof of concrete alone with the outline of its style');
      assert.ok(!svg(app).includes(red) && lines(svg(app), 0.09).length > 300, 'the app\'s own when that is chosen');
      const { steps } = await sheets.ifcStepsOf(await D.require('data/datasets').get(house.id), { drawings: [PLAN] });
      const styled = steps.filter((x) => x.tool === 'set_material_style').map((x) => x.args.material);
      assert.ok(styled.includes('Tegel') && !styled.includes('Betong'), 'writing the drawings into the model leaves the model\'s own style: ' + styled.join(', '));
    });
  }, 240000);

  test('model drawings P-140, P-141: the rooms\' inside measures, and the paper and scale chosen', async (assert) => {
    await withHouse({}, 'Måtthuset', async ({ of, svg }) => {
      const [rooms, walls, none, high, tight, largest] = await of({ ...PLAN, measures: 'rooms', paper: 'A2', scale: 50 }, { ...PLAN }, { ...PLAN, measures: 'none' }, { ...PLAN, paper: 'A1', orientation: 'portrait' }, { ...PLAN, scale: 20 }, { ...PLAN, paper: 'A1', scale: 20 });
      assert.deepEqual(rooms.facts.insides.map((l) => l.slice().sort((a, b) => a - b)), [[5650, 7300], [3554, 7300]], 'from wall to wall in millimetres');
      assert.deepEqual(rooms.facts.walls, [], 'without the walls\' lengths');
      // The inner wall's own measure stands in the bedroom: the room's is on its other side, and the name clear of the lamp (P-1413).
      const [both] = await of({ ...PLAN, measures: 'both' }); const bed = both.facts.rooms.findIndex((r) => /Sovrum/.test(r.name)); const up = both.facts.insidesAt[bed].find((m) => near(m[0], m[2]));
      assert.ok(up[0] > 8, 'the room\'s measure away from the wall\'s: ' + up); assert.ok(Math.abs(both.facts.roomsAt[bed][0] - 8.3) > 0.9 || Math.abs(both.facts.roomsAt[bed][1] - 4.3) > 0.5, 'the name clear of the lamp: ' + both.facts.roomsAt[bed]);
      const s = svg(rooms); const said = words(s);
      for (const n of ['5650', '3554', '7300']) assert.ok(said.includes('|' + n + '|'), 'the sheet says ' + n);
      // The measure's own line: 5650 mm at 1:50 is 113 mm on the paper, 3554 is 71.08.
      assert.ok(level(lines(s, 0.18), 100).some((l) => near(Math.abs(l[2] - l[0]), 113)) && level(lines(s, 0.18), 50).some((l) => near(Math.abs(l[2] - l[0]), 71.08)), 'as long as they say: ' + level(lines(s, 0.18), 50).map((l) => Math.abs(l[2] - l[0])).join(', '));
      assert.ok(walls.facts.scale === 100 && walls.facts.walls.includes(10000) && !walls.facts.insides.length, 'the usual sheet as before: ' + JSON.stringify(walls.facts));
      assert.ok(!words(svg(none)).includes('|10000|') && words(svg(walls)).includes('|10000|'), 'no measures when none are wanted');
      const build = D.require('viz/plan-sheet').build; const a1 = build(high);
      assert.deepEqual([a1.width, a1.height], [594, 841], 'A1 upright');
      assert.ok(high.facts.fits && high.facts.scale === 50, 'the largest scale that holds the house: 1:' + high.facts.scale);
      assert.ok(tight.facts.scale === 20 && !tight.facts.fits, 'a chosen scale is kept, and said not to fit');
      assert.ok(largest.facts.scale === 20 && largest.facts.fits, 'on A1 it does: ' + JSON.stringify(largest.facts));
      const outer = level(lines(svg(largest), 0.5), 40); assert.ok(near(Math.max(...outer.map((l) => Math.max(l[0], l[2]))) - Math.min(...outer.map((l) => Math.min(l[0], l[2]))), 500), '10 m at 1:20 is 500 mm');
    });
  }, 240000);

  test('model drawings P-141: a PDF and an SVG of drawings on different papers have each page in its own size', async (assert) => {
    const datasets = D.require('data/datasets');
    await withHouse({}, 'Pappershuset', async ({ house }) => {
      await D.require('data/model-drawings').write(house.id, { drawings: [{ ...PLAN }, { ...PLAN, paper: 'A2', orientation: 'portrait' }] });
      const exporter = D.require('io/export'); const meta = await datasets.get(house.id);
      const svg = await (await exporter.exportDataset(meta.id, 'model-drawings-svg')).blob.text();
      assert.ok(/^<svg[^>]* viewBox="0 0 420 901"/.test(svg), 'A3 (420 × 297) over A2 upright (420 × 594) with 10 mm between: ' + svg.slice(0, 160));
      const { blob } = await exporter.exportDataset(meta.id, 'model-drawings');
      const pages = Array.from((await blob.text()).matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)).map((m) => [Math.round((Number(m[1]) * 25.4) / 72), Math.round((Number(m[2]) * 25.4) / 72)]);
      assert.deepEqual(pages, [[420, 297], [420, 594]], 'in millimetres');
    });
  }, 240000);

  test('model drawings P-408: free texts and leaders at their places, a chosen height of the texts, and a detail at a larger scale marked where it is taken', async (assert) => {
    await withHouse({}, 'Detaljhuset', async ({ house, sheets, of, svg }) => {
      const notes = [{ text: 'Ny balk', at: [2, 3], to: [4, 5] }, { text: 'Fri text', at: [7, 6] }];
      const corner = { ...PLAN, crop: [0, 0, 1.5, 1], detail: 'D1' };
      const [plan, large, detail] = await of({ ...PLAN, paper: 'A2', scale: 50, notes }, { ...PLAN, paper: 'A2', scale: 50, notes, text: 5 }, corner);
      const text = (s, what) => { const m = new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)"[^>]*font-size="([\\d.]+)"[^>]*>${what}<`).exec(s); return m ? m.slice(1, 4).map(Number) : null; };
      const s = svg(plan); const a = text(s, 'Ny balk'); const b = text(s, 'Fri text');
      assert.ok(a && b && near(b[0] - a[0], 100) && near(a[1] - b[1], 60), 'five metres right and three up are 100 and 60 mm at 1:50: ' + JSON.stringify([a, b]));
      // The arrowhead's point 2 m right and 2 m up of the text's place: 40 mm each way.
      const heads = Array.from(s.matchAll(/<path d="M([\d.]+) ([\d.]+)L/g)).map((m) => [Number(m[1]) - a[0], Number(m[2]) - a[1]]);
      assert.ok(heads.some((p) => near(p[0], 40, 0.05) && near(p[1], -40, 1.5)), 'the leader\'s arrow points at the beam');
      // The capitals of the typeface are 0.716 of its size: 2 mm as usual, 5 mm as chosen.
      const big = text(svg(large), 'Ny balk');
      assert.ok(near(a[2] * 0.716, 2.02, 0.03) && near(big[2] * 0.716, 5, 0.03), 'the heights: ' + [a[2], big[2]].join(', '));
      assert.ok(detail.facts.scale === 10 && near(detail.facts.width, 1.5, 1e-9) && near(detail.facts.depth, 1, 1e-9), 'a part of 1.5 × 1 m at 1:10: ' + JSON.stringify(detail.facts));
      assert.deepEqual(plan.facts.details, [{ id: 'D1', scale: 10 }], 'marked on the plan it is taken from');
      const mark = `${t('drawing.detail', { name: 'D1' })} 1:10`.replace(/\s/g, '');
      assert.ok(words(s).includes(mark) && !words(svg(detail)).includes(mark), 'with its name and scale, and not on itself');
      assert.ok(words(svg(detail)).toLowerCase().includes(t('drawing.detail', { name: 'D1' }).replace(/\s/g, '').toLowerCase()), 'the detail\'s own title');
      // Into IFC as the drawing's labels, a detail's volume the part it shows; the write tools take them.
      const { steps } = await sheets.ifcStepsOf(await D.require('data/datasets').get(house.id), { drawings: [{ ...PLAN, notes }, corner] });
      const [whole, part] = steps.filter((x) => x.tool === 'create_drawing').map((x) => x.args);
      assert.deepEqual(whole.labels.filter((l) => !l.element).map((l) => l.text), ['Ny balk', 'Fri text']);
      assert.deepEqual(whole.labels.filter((l) => !l.element).map((l) => (l.leader || []).length), [2, 0], 'the one that points at something has its leader (P-651)');
      assert.ok(part.volume.width === 1.5 && part.volume.height === 1 && part.target_scale === 10, JSON.stringify(part.volume));
      const writeTools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const cs = writeTools.create(house.id);
      for (const step of steps) { const out = writeTools.call(cs, step.tool, step.args); assert.ok(out.ok, step.tool + ': ' + JSON.stringify(out)); }
    });
  }, 240000);

  test('model drawings P-517: a part of a drawing, its lower and upper limit, what lies over the cut dashed, and a DXF cut where the sheet is', async (assert) => {
    await withHouse({}, 'Utsnittshuset', async ({ of, svg }) => {
      const [plain, over, high, part, wall] = await of({ ...PLAN }, { ...PLAN, above: 1.2 }, { ...PLAN, above: 2 }, { ...PLAN, crop: [null, null, 6, null], scale: 50, paper: 'A2' }, { kind: 'section', id: 'A', axis: 'y', at: 4, crop: [null, 0, 3, 1.5] });
      assert.equal(plain.facts.above, 0);
      assert.equal(over.facts.above, 1, 'the beam from 2.3 m up, not the lamps or the roof from 2.5 m: ' + JSON.stringify(over.facts.above));
      assert.equal(high.facts.above, 4, 'the beam, the lamps and the roof up to 3.2 m');
      const dashed = (s) => (s.match(/stroke-width="0.18"[^>]*stroke-dasharray="2[ ,]1"/g) || []).length;
      assert.ok(!dashed(svg(plain)) && dashed(svg(over)) === 1 && words(svg(over)).replace(/\|/g, '').includes(t('drawing.decl.above', { above: '1,20' }).replace(/\s/g, '')), 'dashed, and said in the declaration');
      assert.deepEqual([part.facts.width, part.facts.depth, part.facts.rooms.map((r) => r.name).join()], [6, 8, part.facts.rooms[0].name], 'to x = 6 m, the side without a limit as it is, with the room whose name lies there');
      assert.ok(near(wall.facts.height, 1.5, 1e-9) && near(wall.facts.width, 3.6, 1e-9) && wall.facts.levels === 1, 'the section between 0 and 1.5 m: ' + JSON.stringify(wall.facts));
      const dxf = D.require('viz/svg-dxf'); const [detail] = await of({ ...PLAN, crop: [0, 0, 1.5, 1], detail: 'D1' });
      const text = (await dxf.toDxf([svg(detail)])).text; const xs = Array.from(text.matchAll(/\r\nVERTEX\r\n8\r\n\w+\r\n10\r\n(-?[\d.]+)\r\n20\r\n(-?[\d.]+)/g)).map((m) => [Number(m[1]), Number(m[2])]);
      assert.ok(xs.length > 100 && xs.every(([x, y]) => x >= -0.01 && x <= 420.01 && y >= -0.01 && y <= 297.01), 'nothing of the house outside the detail\'s sheet, whose 10 m would reach a metre: ' + Math.max(...xs.map((p) => p[0])));
      assert.deepEqual(dxf.clipped({ points: [[-5, 1, 0], [20, 1, 0], [20, 3, 0], [5, 3, 0]], closed: false }, [0, 0, 10, 10]).map((p) => p.points.map((q) => q.slice(0, 2))), [[[0, 1], [10, 1]], [[10, 3], [5, 3]]]);
    });
  }, 240000);

  /** A DXF file's objects: [{type, layer, ltype, block, text, p, q}] of its ENTITIES, and the lines of each block by its name. */
  function cad(bytes) {
    const rows = new TextDecoder('windows-1252').decode(bytes).split('\r\n'); const blocks = new Map(); const objects = [];
    let section = ''; let block = null; let o = null;
    for (let i = 0; i + 1 < rows.length; i += 2) {
      const c = Number(rows[i]); const v = rows[i + 1];
      if (c === 0) {
        o = { type: v, layer: '', ltype: '', block: '', text: '', p: [0, 0], q: [0, 0] };
        if (v === 'ENDBLK') block = null; else if (section === 'ENTITIES') objects.push(o); else if (block) block.push(o);
      } else if (o && o.type === 'SECTION' && c === 2) section = v;
      else if (o && o.type === 'BLOCK' && c === 2) { block = []; blocks.set(v, block); }
      else if (o) { if (c === 8) o.layer = v; if (c === 6) o.ltype = v; if (c === 2) o.block = v; if (c === 1) o.text = v; if (c === 10) o.p[0] = Number(v); if (c === 20) o.p[1] = Number(v); if (c === 11) o.q[0] = Number(v); if (c === 21) o.q[1] = Number(v); }
    }
    return { objects, blocks, on: (layer, type) => objects.filter((x) => x.layer === layer && (!type || x.type === type)) };
  }

  test('model drawings P-455: in CAD a layered wall is hatched layer by layer, a detail is cut at its edge, a ceiling plan and a schedule follow, each kind of line on its layer', async (assert) => {
    await withHouse({}, 'Cadhuset', async ({ of }) => {
      const writer = D.require('viz/model-dxf');
      const [plan, detail] = await of({ ...PLAN, scale: 50, paper: 'A2', above: 1.2, notes: [{ text: 'Tegel', at: [3, -1], to: [3, 0.05] }] }, { ...PLAN, scale: 5, crop: [2, 0, 3, 0.5], detail: 'D1', measures: 'none' });
      const whole = cad((await writer.fromSheets([plan], { name: 'Cadhuset' })).bytes);
      // Between brick, wool and concrete in the south wall, 120 and 270 mm in, in the model's own coordinates.
      const layered = whole.objects.map((x) => x.layer).find((x) => /WALL-LAYERS$/i.test(x)); assert.ok(layered, 'a layer for the lines between a wall\'s layers');
      const wall = layered.slice(0, -'-LAYERS'.length);
      const level = distinct(whole.on(layered, 'LINE').filter((x) => near(x.p[1], x.q[1], 0.5) && Math.abs(x.p[0] - x.q[0]) > 900).map((x) => x.p[1]));
      assert.ok(level.some((v) => near(v, 120, 1)) && level.some((v) => near(v, 270, 1)), 'the lines between the layers: ' + level.join(', '));
      assert.ok(whole.on(wall, 'LINE').some((x) => near(x.p[1], 0, 1) && near(x.q[1], 0, 1)), 'the outline on the wall\'s own layer');
      // The brick is hatched by itself: an object whose lines all lie within 0 and 120 mm.
      const hatches = whole.on('HATCH', 'INSERT').map((x) => whole.blocks.get(x.block)); const inside = (list, lo, hi) => list.length > 5 && list.every((l) => [l.p[1], l.q[1]].every((y) => y >= lo - 1 && y <= hi + 1));
      assert.ok(hatches.some((l) => inside(l, 0, 120)) && hatches.some((l) => inside(l, 120, 270)) && hatches.some((l) => inside(l, 270, 350)), 'one object of hatching per layer of the wall');
      assert.ok(whole.objects.some((x) => /-ABOVE$/.test(x.layer) && x.type === 'LINE' && /^DASHED/.test(x.ltype)), 'what lies over the cut, dashed on a layer of its own');
      assert.ok(whole.on('NOTES', 'TEXT').some((x) => x.text === 'Tegel') && whole.on('NOTES', 'SOLID').length === 1, 'the text and its leader');
      assert.ok(whole.on('DETAILS', 'POLYLINE').length === 1 && whole.on('DETAILS', 'TEXT').some((x) => x.text.includes('D1')), 'where the detail is taken');
      assert.ok(whole.on('DIMENSIONS', 'DIMENSION').length > 4 && whole.on('ROOMS', 'TEXT').length >= 2 && whole.on('SECTIONS').length === 0, 'the measures and the rooms');
      const part = cad((await writer.fromSheets([detail])).bytes); const lines_ = part.objects.filter((x) => x.type === 'LINE');
      const drawn = lines_.concat(...part.on('HATCH', 'INSERT').map((x) => part.blocks.get(x.block)));
      assert.ok(lines_.length > 2 && part.on('HATCH', 'INSERT').length === 3 && drawn.every((l) => [l.p, l.q].every(([x, y]) => x >= 1999 && x <= 3001 && y >= -1 && y <= 501)), 'nothing outside the detail: ' + drawn.length);
      assert.ok(part.on('CROP', 'POLYLINE').length === 1 && part.on('TITLES', 'TEXT').some((x) => x.text.includes('D1')), 'its edge and its name');
      const [ceiling] = await of({ kind: 'ceiling', storey: 'Plan 1', paper: 'A2', scale: 50 });
      const table = { label: 'Dörrar', scale: 1000, site: { scale: false, focus: [0, 0, 100, 50], draw: (ctx, _to, o) => { ctx.layer = 'SCHEDULES'; ctx.font = o.font(8); ctx.beginPath(); ctx.moveTo(o.frame.x, 4); ctx.lineTo(o.frame.x + o.frame.w, 4); ctx.stroke(); ctx.fillText('D1', 4, 10); } } };
      const got = await writer.fromSheets([table, ceiling]); const up = cad(got.bytes);
      // The first lamp, 3–3.6 m along X and 2–2.6 m along Y, not mirrored.
      const lamp = up.objects.filter((x) => /-SEEN$/.test(x.layer) && x.type === 'LINE' && [x.p, x.q].every(([a, b]) => a >= 2999 && a <= 3601 && b >= 1999 && b <= 2601));
      assert.ok(lamp.length >= 4 && got.drawings[0].label === ceiling.label && ceiling.label.includes(t('drawing.ceiling')), 'the ceiling first, in the model\'s coordinates: ' + lamp.length);
      const rule = up.on('SCHEDULES', 'LINE'); assert.ok(rule.length === 1 && near(rule[0].q[0] - rule[0].p[0], 5000, 1) && up.on('SCHEDULES', 'TEXT').length === 1, 'a schedule of 100 mm on the paper, 5 m in the drawings\' 1:50');
    });
  }, 240000);

  test('model drawings P-139: a reflected ceiling plan shows what lies above its cut, as it lies in the plan, with the rooms\' heights', async (assert) => {
    await withHouse({}, 'Takhuset', async ({ house, sheets, of, svg }) => {
      const [ceiling, low] = await of({ kind: 'ceiling', storey: 'Plan 1', paper: 'A2', scale: 50 }, { kind: 'ceiling', storey: 'Plan 1', depth: 1.2 });
      assert.ok(ceiling.facts.cut === 7 && ceiling.facts.below >= 4, 'the walls, the door and the window cut, the beam, the lamps and the roof\'s underside above: ' + JSON.stringify(ceiling.facts));
      assert.ok(low.facts.below < ceiling.facts.below, 'seen only as far up as chosen: ' + low.facts.below);
      const s = svg(ceiling); const said = words(s);
      assert.ok(said.includes('2,60') && said.includes(t('drawing.ceiling').replace(/\s/g, '').toLocaleUpperCase(D.require('ui/i18n').locale())), 'the height of the rooms and the kind');
      // The first lamp 3–3.6 m along X and 2–2.6 m along Y, not mirrored: 60 mm from the outer wall's left side at 1:50 and 12 mm square.
      const left = Math.min(...upright(lines(s, 0.5), 20).map((l) => l[0])); const bottom = Math.max(...level(lines(s, 0.5), 20).map((l) => l[1]));
      const lamp = upright(lines(s, 0.13), 11).concat(upright(lines(s, 0.18), 11), upright(lines(s, 0.25), 11)).filter((l) => near(Math.abs(l[3] - l[1]), 12, 0.03));
      assert.ok(lamp.some((l) => near(l[0] - left, 60, 0.05) && near(bottom - Math.max(l[1], l[3]), 40, 0.05)), 'where the lamp is: ' + JSON.stringify(lamp.slice(0, 4)) + ' from ' + left + ', ' + bottom);
      const { steps } = await sheets.ifcStepsOf(await D.require('data/datasets').get(house.id), { drawings: [{ kind: 'ceiling', storey: 'Plan 1' }] });
      const step = steps.find((x) => x.tool === 'create_drawing').args;
      assert.ok(step.target_view === 'REFLECTED_PLAN_VIEW' && step.camera.axis.join() === '0,0,1' && near(step.volume.far, 1.6, 1e-9), 'the camera looks up: ' + JSON.stringify(step));
      const writeTools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const cs = writeTools.create(house.id);
      const out = writeTools.call(cs, 'create_drawing', step); assert.ok(out.ok, JSON.stringify(out));
    });
  }, 240000);

  test('model drawings P-538: a bent wall runs along its arc in the plan, however its axis is written, and is measured once by the arc\'s length', async (assert) => {
    const { ifcText } = D.require('tests/fixtures/drawing-house');
    const own = ifcText({ arc: true }); const id = /#(\d+)=IFCTRIMMEDCURVE\((#\d+)/.exec(own); const s = 3 * Math.SQRT1_2;
    const as = (...lines2) => own.replace(/#\d+=IFCTRIMMEDCURVE[^\n]*/, `#${id[1]}=` + lines2.join('\n'));
    const wall = async (text) => (await D.require('data/ifc-step').plan(new TextEncoder().encode(text))).storeys[0].axes.find((a) => a.name === 'V6');
    const quarter = Math.PI * 1.5;
    const trimmed = await wall(own);
    assert.ok(trimmed && trimmed.bent && trimmed.fixed && near(trimmed.length, quarter, 1e-5), 'a trimmed circle, a quarter of 3 m: ' + JSON.stringify(trimmed && trimmed.length));
    assert.ok(near(trimmed.pts[0][0], 16, 1e-6) && near(trimmed.pts[trimmed.pts.length - 1][1], 3, 1e-6) && trimmed.pts.every((p) => near(Math.hypot(p[0] - 13, p[1]), 3, 1e-5)), 'every point on the circle about (13, 0)');
    assert.deepEqual([trimmed.arc.center, trimmed.arc.radius], [[13, 0], 3], 'the circle itself, for the points it snaps to');
    const indexed = await wall(as('IFCINDEXEDPOLYCURVE(#9001,(IFCLINEINDEX((1,2)),IFCARCINDEX((2,3,4))),.F.);', `#9001=IFCCARTESIANPOINTLIST2D(((3.,-1.),(3.,0.),(${s},${s}),(0.,3.)));`));
    assert.ok(indexed.bent && indexed.pts.length > 10 && near(indexed.length, 1 + quarter, 1e-5) && !indexed.arc, 'a straight metre and an arc of three points: ' + indexed.length);
    const turned = await wall(as('IFCINDEXEDPOLYCURVE(#9001,(IFCARCINDEX((3,2,1))),.F.);', `#9001=IFCCARTESIANPOINTLIST2D(((3.,0.),(${s},${s}),(0.,3.)));`));
    assert.ok(near(turned.pts[0][0], 13, 1e-6) && near(turned.length, quarter, 1e-5), 'the arc the other way round');
    const composite = await wall(as('IFCCOMPOSITECURVE((#9002,#9003),.F.);', '#9002=IFCCOMPOSITECURVESEGMENT(.CONTINUOUS.,.F.,#9004);', '#9003=IFCCOMPOSITECURVESEGMENT(.CONTINUOUS.,.T.,#9005);',
      `#9004=IFCTRIMMEDCURVE(${id[2]},(IFCPARAMETERVALUE(0.)),(IFCPARAMETERVALUE(1.5707963267949)),.T.,.PARAMETER.);`, '#9005=IFCPOLYLINE((#9006,#9007));', '#9006=IFCCARTESIANPOINT((3.,0.));', '#9007=IFCCARTESIANPOINT((3.,-2.));'));
    assert.ok(near(composite.length, 2 + quarter, 1e-5) && near(composite.pts[composite.pts.length - 1][1], -2, 1e-6), 'an arc run backwards and a straight piece after it');
    assert.ok(!(await wall(as('IFCPOLYLINE((#9006,#9007));', '#9006=IFCCARTESIANPOINT((3.,0.));', '#9007=IFCCARTESIANPOINT((0.,3.));'))).bent, 'a straight one is not bent');
    await withHouse({ arc: true }, 'Båghuset', async ({ of, svg }) => {
      const [plan] = await of({ ...PLAN, paper: 'A1', scale: 50 });
      assert.ok(plan.facts.walls.filter((v) => v === 4712).length === 1 && plan.facts.walls.length === 6, 'one length of 4712 mm along the arc, not one a chord: ' + plan.facts.walls.join(', '));
      assert.ok(words(svg(plan)).includes('|4712|'), 'on the sheet');
    });
  }, 240000);

  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } return v; };
  /** A model's drawing form in the page, with what it hands to Bearbeta. */
  async function withForm(house, fn) {
    const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form'));
    const handed = []; const state = { index: 0 }; const host = h('div', { style: { position: 'fixed', left: '0', top: '0', width: '600px', zIndex: '9999' } });
    const form = formMod.create(house.id, state, { ctx: { store: { set: (x) => handed.push(x) }, shell: { activate: (mode) => handed.push(mode) } } });
    host.append(form.preview, form.side); document.body.append(host);
    const img = /** @type {HTMLImageElement} */ (host.querySelector('[data-drawing-preview]')); const about = host.querySelector('[data-drawing-about]');
    const find = (name) => /** @type {any} */ (host.querySelector(`[data-drawing-${name}]`));
    const settled = async (label) => { await waitFor(() => img.getAttribute('src') && img.complete && img.naturalWidth && about.textContent.includes('1:'), 60000, label); };
    const read = async () => (await D.require('data/model-drawings').read(house.id)).drawings;
    /** A click on a place of the drawing (metres), on an A3 sheet at 1:scale whose view is centred at `centre`. */
    const click = (p, centre, scale) => {
      const P = D.require('viz/plan-sheet').PAPERS.A3; const w = P.w - P.left - P.right - P.gap - P.column; const tall = P.h - P.top - P.bottom;
      const x = P.left + w / 2 + ((p[0] - centre[0]) * 1000) / scale; const y = P.top + tall / 2 - ((p[1] - centre[1]) * 1000) / scale; const r = img.getBoundingClientRect();
      img.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + (x / P.w) * r.width, clientY: r.top + (y / P.h) * r.height }));
    };
    try { return await fn({ host, form, formMod, img, about, find, settled, read, click, handed, state }); } finally { form.dispose(); host.remove(); }
  }

  test('model drawings P-141, P-408, P-517, P-139: the form chooses paper, scale and measures, makes a detail of two clicks, places a text with its leader and turns a plan into a ceiling plan', async (assert) => {
    await withHouse({ style: true }, 'Formulärhuset', async ({ house }) => {
      await withForm(house, async ({ about, find, settled, read, click, state, formMod, img }) => {
        await settled('the first sheet');
        const scale = Number(/1:(\d+)/.exec(about.textContent)[1]);
        assert.ok(scale === 100 && about.textContent.includes('A3'), about.textContent);
        // The view's middle: the house's (5, 4) moved up by half of the 50 mm kept for the declaration, and aside by the room that the
        // elevations' marks take outside the measures, more below and to the left (P-909), as the sheet itself is laid out.
        const sheet = (await (await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'))).sheetsOf(house, undefined, 0)).sheets[0].site.focus;
        const centre = [(sheet[0] + sheet[2]) / 2, (sheet[1] + sheet[3]) / 2];
        assert.ok(near(centre[0], 5, 0.4) && near(centre[1], 4 - 2.5, 0.4), 'the house in the middle of the space above the declaration: ' + centre);
        const set = async (name, value, key, want) => { const el = find(name); el.value = value; el.dispatchEvent(new Event('change')); await waitFor(async () => JSON.stringify((await read())[state.index][key]) === JSON.stringify(want), 30000, name + ' kept'); };
        // A detail of the south wall's corner: two clicks, Esc undoing a first try.
        find('detail').click(); assert.equal(about.textContent, t('drawing.form.pick.corner1'));
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); assert.ok(!img.classList.contains('dm-picking'), 'Esc');
        find('detail').click(); click([0, 0], centre, scale); assert.equal(about.textContent, t('drawing.form.pick.corner2')); click([2, 1], centre, scale);
        const list = await waitFor(async () => { const l = await read(); return l.length === 9 ? l : null; }, 30000, 'the detail');
        assert.ok(state.index === 1 && list[1].detail === 'D1' && list[1].kind === 'plan' && list[1].crop.every((v, i) => near(v, [0, 0, 2, 1][i], 0.08)), 'where it was clicked, to a pixel of the picture (7 cm at 1:100): ' + JSON.stringify(list[1]));
        assert.equal(formMod.titleOf(list[1]), `${t('drawing.detail', { name: 'D1' })}, ${t('drawing.plan')} Plan 1`);
        await waitFor(() => /1:10\b/.test(about.textContent), 60000, 'the detail at 1:10');
        // Back to the plan: a text with a leader from (3, 3) to the beam at (2, 5).
        const pick = find('pick'); pick.value = '0'; pick.dispatchEvent(new Event('change'));
        await waitFor(() => /1:100\b/.test(about.textContent), 60000, 'the plan again');
        find('leader-add').click(); assert.equal(about.textContent, t('drawing.form.notes.empty'), 'a text first');
        find('note').value = 'Ny balk'; find('leader-add').click(); click([2, 5], centre, scale); click([3, 3], centre, scale);
        const note = await waitFor(async () => { const n = (await read())[0].notes; return n && n[0]; }, 30000, 'the text');
        assert.ok(note.text === 'Ny balk' && near(note.at[0], 3, 0.15) && near(note.at[1], 3, 0.15) && near(note.to[1], 5, 0.15), JSON.stringify(note));
        assert.ok(document.querySelector('[data-drawing-note-row="0"]').textContent.includes('Ny balk'), 'listed');
        await set('measures', 'both', 'measures', 'both'); await set('above', '1.2', 'above', 1.2);
        await set('paper', 'A2', 'paper', 'A2'); await set('scale', '50', 'scale', 50); await set('text', '3.5', 'text', 3.5);
        await waitFor(() => about.textContent.includes('A2') && about.textContent.includes('1:50'), 60000, 'A2 at 1:50');
        assert.ok(!about.textContent.includes(t('drawing.form.toobig')));
        await set('paper', 'A3', 'paper', undefined); await set('scale', '20', 'scale', 20);
        await waitFor(() => about.textContent.includes(t('drawing.form.toobig')), 60000, 'too large said');
        assert.ok(find('styles') && (find('styles').getAttribute('title') || find('styles').getAttribute('data-tip')).includes('Betong'), 'the model\'s own hatching offered, with its material');
        await set('styles', 'app', 'styles', 'app');
        document.querySelector('[data-drawing-note-remove]').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        await waitFor(async () => !(await read())[0].notes, 30000, 'the text removed');
        await set('kind', 'ceiling', 'kind', 'ceiling');
        const ceiling = (await read())[0];
        assert.ok(ceiling.storey === 'Plan 1' && ceiling.measures === 'both' && !ceiling.above, 'its storey and measures kept: ' + JSON.stringify(ceiling));
        assert.ok(!find('labels') && find('cut') && !find('above'), 'a ceiling plan\'s settings');
      });
      const { asKind } = D.require('ui/viz/drawing-parts');
      assert.deepEqual(asKind({ kind: 'plan', storey: 'Plan 1', crop: [0, 0, 1, 1], detail: 'D1', paper: 'A2' }, 'section', ['Plan 1'], [{ kind: 'section', id: 'A' }]), { kind: 'section', paper: 'A2', id: 'B', axis: 'y', turn: 'building' }, 'what lies on the plan\'s plane is left');
    });
  }, 300000);

  test('model drawings P-562: a drawing in the model is listed and removed by a step of its change set', async (assert) => {
    await withHouse({ drawing: true }, 'Borttagningshuset', async ({ house }) => {
      await withForm(house, async ({ host, handed }) => {
        const row = await waitFor(() => host.querySelector('[data-drawing-in-model]'), 60000, 'the model\'s drawing');
        assert.ok(row.textContent.includes('Gammal plan'), row.textContent);
        /** @type {any} */ (row.querySelector('[data-drawing-model-remove]')).click();
        const guid = row.getAttribute('data-drawing-in-model');
        assert.deepEqual(handed[0].openModelAi.steps, [{ tool: 'remove_drawing', args: { id: guid, confirm: true } }]);
        assert.ok(handed[0].openModelAi.datasetId === house.id && handed[1] === 'rita', 'to the model\'s change set in Rita');
        const writeTools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const cs = writeTools.create(house.id);
        const out = writeTools.call(cs, 'remove_drawing', handed[0].openModelAi.steps[0].args); assert.ok(out.ok, JSON.stringify(out));
      });
    });
  }, 180000);

  test('model drawings P-477: a dimension put in the model has its own tools: its name and Ta bort, each a step of the change set', async (assert) => {
    const tools = await D.ensure(['bearbeta'], () => D.require('ui/bearbeta/model-tools'));
    assert.deepEqual(tools.ownTools({ type: 'IfcAnnotation' }), ['delete'], 'it is neither copied nor turned');
    await withHouse({ dimension: true }, 'Måttsatt hus', async ({ house }) => {
      const bytes = (await D.require('data/model').original(house.id)).bytes;
      const [dim] = (await D.require('data/ifc-step').plan(bytes)).storeys.find((x) => x.name === 'Plan 1').dimensions;
      assert.deepEqual([dim.name, dim.pts], ['Bredd', [[0, -1], [10, -1]]], 'its name and place');
      const writeTools = await D.ensure(['ai'], () => D.require('ai/write-tools')); const cs = writeTools.create(house.id);
      for (const [name, args] of /** @type {Array<[string, any]>} */ ([['edit_element', { id: dim.id, name: 'Husets bredd' }], ['delete_elements', { ids: [dim.id], confirm: true }]])) { const out = writeTools.call(cs, name, args); assert.ok(out.ok, name + ': ' + JSON.stringify(out)); }
    });
  }, 180000);
})();

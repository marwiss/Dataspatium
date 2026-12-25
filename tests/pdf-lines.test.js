// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the lines of a PDF page (P-429, data/pdf-lines, data/underlay-drawing), on pages written here: a flat in 1:100 with its
 * walls in one pen, its door and its measures in others, filled walls, layers and masks; broken lists of operators; the scale a page
 * says; and Bygg delar on a PDF underlay, whose parts are marked as not verified by an approval.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const loaded = () => new Promise((resolve, reject) => D.ensure(['bearbeta'], resolve).catch(reject));
  /** Points of paper per millimetre of the building in 1:100, and where the building begins on the page, an A3 lying down. */
  const PT = 72 / 25.4 / 100; const OFF = 100; const [W, H] = [1190.55, 841.89];
  const u = (v) => Math.round((v * PT + OFF) * 1000) / 1000;

  // ---- what a page draws: [operator, ...numbers], written as a content stream or as pdf.js' list
  const line = (x1, y1, x2, y2) => [['m', u(x1), u(y1)], ['l', u(x2), u(y2)], ['S']];
  const ring = (pts) => [['m', u(pts[0][0]), u(pts[0][1])]].concat(pts.slice(1).map((p) => ['l', u(p[0]), u(p[1])]), [['h']]);
  const box = (x, y, w, h) => ring([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
  const pen = (mm, c = 0) => [['w', Math.round(mm * 72 / 25.4 * 1000) / 1000], ['RG', c, c, c]];
  /** A quarter of a circle from the x direction to the y direction, as a CAD program's one curve. */
  const quarter = (x, y, r) => { const k = 0.5522847498 * r; return [['m', u(x + r), u(y)], ['c', u(x + r), u(y + k), u(x + k), u(y + r), u(x), u(y + r)], ['S']]; };
  const word = (x, y, s) => [['text', u(x), u(y), 8, s]];
  /** A flat 8 × 5 m with walls 200 thick, one of 100 across it, a door 900 wide in the south wall, a measure line and its scale. */
  const FLAT = [
    pen(0.5), line(0, 0, 2000, 0), line(2900, 0, 8000, 0), line(8000, 0, 8000, 5000), line(8000, 5000, 0, 5000), line(0, 5000, 0, 0),
    line(200, 200, 2000, 200), line(2900, 200, 5000, 200), line(5100, 200, 7800, 200), line(7800, 200, 7800, 4800), line(7800, 4800, 5100, 4800), line(5000, 4800, 200, 4800), line(200, 4800, 200, 200),
    line(5000, 200, 5000, 4800), line(5100, 200, 5100, 4800), line(2000, 0, 2000, 200), line(2900, 0, 2900, 200),
    pen(0.25), line(2000, 200, 2000, 1100), quarter(2000, 200, 900),
    pen(0.18, 0.5), line(0, -800, 8000, -800), line(0, -900, 0, -700), line(8000, -900, 8000, -700),
    word(1500, 2500, 'Rum 101'), word(9000, -1500, 'SKALA 1:100 (A3) 1:50 (A1)'),
  ].flat();

  const OPS = { setDash: 6, save: 10, restore: 11, transform: 12, setLineWidth: 2, moveTo: 13, lineTo: 14, curveTo: 15, curveTo2: 16, curveTo3: 17, closePath: 18, rectangle: 19, stroke: 20, fill: 22, fillStroke: 24, endPath: 28, clip: 29, setStrokeRGBColor: 58, setFillRGBColor: 59, beginMarkedContentProps: 70, endMarkedContent: 71, paintFormXObjectBegin: 74, paintFormXObjectEnd: 75, beginGroup: 76, endGroup: 77, paintImageXObject: 85, constructPath: 91 };
  /** A page as pdf.js gives it, of commands. */
  function pageOf(cmds, size = [W, H]) {
    const fnArray = []; const argsArray = []; const items = []; let path = [[], []]; const put = (fn, args) => { fnArray.push(OPS[fn]); argsArray.push(args); };
    const part = { m: 'moveTo', l: 'lineTo', c: 'curveTo', h: 'closePath', re: 'rectangle' }; const rest = { w: 'setLineWidth', q: 'save', Q: 'restore', cm: 'transform', S: 'stroke', f: 'fill', B: 'fillStroke', n: 'endPath', W: 'clip' };
    const flush = () => { if (path[0].length) { put('constructPath', path.concat([[0, 0, 0, 0]])); path = [[], []]; } };
    for (const [op, ...v] of cmds) {
      if (part[op]) { path[0].push(OPS[part[op]]); path[1].push(...v); continue; }
      flush();
      if (op === 'RG') put('setStrokeRGBColor', new Uint8ClampedArray(v.map((x) => x * 255))); else if (op === 'rg') put('setFillRGBColor', new Uint8ClampedArray(v.map((x) => x * 255)));
      else if (op === 'text') items.push({ str: v[3], transform: [v[2], 0, 0, v[2], v[0], v[1]], width: v[3].length * v[2] * 0.5, height: v[2] });
      else if (op === 'raw') put(v[0], v[1]); else put(rest[op], v);
    }
    flush();
    return { getViewport: () => ({ width: size[0], height: size[1], transform: [1, 0, 0, -1, 0, size[1]] }), getOperatorList: async () => ({ fnArray, argsArray }), getTextContent: async () => ({ items }) };
  }
  const read = (page, config = null) => D.require('data/pdf-lines').read(page, config, { ops: OPS, pen: (mm, c) => `Penna ${mm} ${c}`, fill: (c) => 'Fyllning ' + c, arcs: (l) => l + ', bågar', text: 'Texter', known: (n) => D.require('data/drawing-parts').guess(n, false) });
  const PLACE = { origin: [-OFF / PT / 1000, -OFF / PT / 1000], factor: 0.0254 / 72 * 100, angle: 0 };
  const findIn = (drawing) => { const parts = D.require('data/drawing-parts'); const layers = Object.fromEntries(parts.summarise(drawing, PLACE.factor).layers.map((x) => [x.name, x.guess])); return { layers, finds: parts.recognise(drawing, { place: PLACE, layers }) }; };
  const said = (f) => JSON.stringify({ walls: f.walls.map((w) => [w.start, w.end, w.t, w.why]), openings: f.openings.map((o) => [o.kind, o.width, o.operation, o.at, o.why]), left: f.left });
  function isFlat(assert, f) {
    const near = (x, y) => Math.abs(x - y) <= 0.01; const text = said(f);
    assert.equal(f.walls.length, 5, text);
    const wall = (a, b, t) => f.walls.some((w) => Math.abs(w.t - t) <= 0.002 && [[w.start, w.end], [w.end, w.start]].some(([p, q]) => near(p[0], a[0]) && near(p[1], a[1]) && near(q[0], b[0]) && near(q[1], b[1])));
    assert.ok(wall([0.1, 0.1], [7.9, 0.1], 0.2) && wall([7.9, 0.1], [7.9, 4.9], 0.2) && wall([0.1, 4.9], [7.9, 4.9], 0.2) && wall([0.1, 0.1], [0.1, 4.9], 0.2) && wall([5.05, 0.1], [5.05, 4.9], 0.1), text);
    const doors = f.openings.filter((x) => x.kind === 'door');
    assert.equal(doors.length, 1, text); assert.ok(near(doors[0].at[0], 2.45) && Math.abs(doors[0].width - 0.9) <= 0.01 && doors[0].operation === 'SINGLE_SWING_LEFT', text);
  }

  test('pdf lines P-429: a page drawn by a CAD program gives its walls and its door, each pen a layer and the swing one arc', async (assert) => {
    await loaded();
    const drawing = await read(pageOf(FLAT)); const { layers, finds } = findIn(drawing);
    assert.deepEqual(layers, { 'Penna 0.18 #808080': '', 'Penna 0.25 #000000': '', 'Penna 0.25 #000000, bågar': 'door', 'Penna 0.5 #000000': 'wall', Texter: 'label' }, JSON.stringify(layers));
    const arc = drawing.items.find((x) => x.kind === 'arc'); assert.ok(arc && Math.abs(arc.r - 900 * PT) < 0.02 && Math.abs(arc.sweep - Math.PI / 2) < 0.01, JSON.stringify(arc));
    isFlat(assert, finds); assert.ok(!drawing.scanned && !drawing.cut);
    // One pen for all of it, and the swing as short pieces, each a line of its own, as some programs write it.
    const flat = FLAT.filter((x) => x[0] !== 'w' && x[0] !== 'RG' && x[0] !== 'c'); const bits = Array.from({ length: 12 }, (_x, i) => { const at = (k) => [2000 + 900 * Math.cos(k * Math.PI / 24), 200 + 900 * Math.sin(k * Math.PI / 24)]; return line(...at(i), ...at(i + 1)); }).flat();
    const one = findIn(await read(pageOf(flat.concat(bits))));
    isFlat(assert, one.finds);
    return 'ok';
  });

  test('pdf lines P-1439: a door drawn dashed on the page, as the app draws one it guesses the swing of, keeps its place but no swing', async (assert) => {
    await loaded(); const at = FLAT.findIndex((x) => x[0] === 'c'); const from = FLAT.slice(0, at).map((x) => x[0]).lastIndexOf('w'); const dash = (v) => ['raw', 'setDash', [v, 0]];
    const openings = async (cmds) => findIn(await read(pageOf(cmds))).finds.openings.filter((x) => x.kind === 'door').map((x) => [Math.round(x.width * 100) / 100, x.operation, x.sure, x.why]);
    assert.deepEqual(await openings(FLAT.slice(0, from).concat([dash([2.8, 2])], FLAT.slice(from, at + 2), [dash([])], FLAT.slice(at + 2))), [[0.9, null, false, ['guessed']]]);
    // The swing alone dashed, its leaf whole.
    assert.deepEqual(await openings(FLAT.slice(0, at - 1).concat([dash([2.8, 2])], FLAT.slice(at - 1, at + 2), [dash([])], FLAT.slice(at + 2))), [[0.9, 'SINGLE_SWING_LEFT', true, []]]);
    return 'ok';
  });

  test('pdf lines P-429: filled walls, thin filled strips, layers, clips, masks and turned forms', async (assert) => {
    await loaded();
    const grey = [['rg', 0.5, 0.5, 0.5]]; const hole = ring([[200, 200], [200, 4800], [7800, 4800], [7800, 200]]);
    const filled = findIn(await read(pageOf([grey, box(0, 0, 8000, 5000), hole, [['f']], box(3000, 200, 100, 4600), [['f']]].flat())));
    assert.equal(filled.layers['Fyllning #808080'], 'wall'); assert.equal(filled.finds.walls.length, 5, said(filled.finds));
    const oc = (id, cmds) => [['raw', 'beginMarkedContentProps', ['OC', { type: 'OCG', id }]]].concat(cmds, [['raw', 'endMarkedContent', []]]);
    const names = { a: 'A-WALL', b: 'Gömt' }; const config = { getGroup: (id) => (names[id] ? { name: names[id] } : null), isVisible: (g) => g.id !== 'b' };
    const page = pageOf([
      [['q'], ['cm', 0, 1, -1, 0, 300, 0]], line(0, 0, 1000, 0), [['Q']],
      oc('a', line(0, 1000, 3000, 1000)), oc('b', line(0, 2000, 3000, 2000)), oc('zz', line(0, 3000, 3000, 3000)),
      [['raw', 'beginGroup', [{ smask: {} }]]], line(0, 4000, 3000, 4000), [['raw', 'endGroup', []]],
      [['q'], ['re', u(0), u(5500), 1000 * PT, 1000 * PT], ['W'], ['n']], line(-1000, 6000, 3000, 6000), line(5000, 6000, 6000, 6000), [['Q']],
      [['rg', 0, 0, 0]], [['re', u(0), u(7000), 3000 * PT, 0.7], ['f']], [['rg', 1, 1, 1], ['re', 10, 10, 90, 90], ['f']],
    ].flat());
    const got = await read(page, config); const ends = got.items.map((x) => [x.layer, x.kind].concat(x.pts.flat().map((v) => Math.round(v))));
    const at = (x) => Math.round(u(x));
    assert.deepEqual(ends, [
      ['Penna 0.35 #000000', 'path', 200, 100, 200, Math.round(u(1000))], ['A-WALL', 'path', at(0), at(1000), at(3000), at(1000)], ['Penna 0.35 #000000', 'path', at(0), at(3000), at(3000), at(3000)],
      ['Penna 0.35 #000000', 'path', at(0), at(6000), at(1000), at(6000)], ['Penna 0.25 #000000', 'path', at(0), Math.round(u(7000) + 0.35), at(3000), Math.round(u(7000) + 0.35)],
    ], JSON.stringify(ends));
    const photo = await read(pageOf([['cm', W, 0, 0, H, 0, 0], ['raw', 'paintImageXObject', ['img', 100, 100]]])); assert.ok(photo.scanned, 'a page that is a picture');
    return 'ok';
  });

  test('pdf lines P-429: broken and hostile pages are read as far as they go, in turns, and never hang', async (assert) => {
    await loaded();
    const mad = pageOf([['Q'], ['Q'], ['l', 5, 5], ['S'], ['m', NaN, 3], ['l', Infinity, 4], ['l', 1e300, 4], ['S'], ['cm', NaN, 0, 0, 1, 0, 0], ['h'], ['S'], ['raw', 'endMarkedContent', []], ['raw', 'endGroup', []], ['raw', 'constructPath', [null, null]], ['raw', 'constructPath', [[13, 14, 15], [1]]], ['raw', 'setLineWidth', ['x']], ['raw', 'beginMarkedContentProps', ['OC', null]], ['S'], ...line(0, 0, 1000, 0)]);
    const got = await read(mad, { getGroup: () => { throw new Error('x'); }, isVisible: () => false });
    assert.equal(got.items.length, 1, JSON.stringify(got.items));
    // Saved without end, and a path of many points that is drawn in one go.
    const many = [['m', 0, 0]]; for (let i = 0; i < 200000; i++) many.push(['l', (i * 37) % 1000, (i * 91) % 800]);
    const began = Date.now(); let turns = 0;
    const big = await D.require('data/pdf-lines').read(pageOf(Array.from({ length: 20000 }, () => ['q']).concat(many, [['S']], Array.from({ length: 30000 }, (_x, i) => line(i % 9000, i % 7000, i % 9000 + 50, i % 7000)).flat())), null, { ops: OPS, pen: () => 'P', fill: () => 'F', arcs: (l) => l, text: 'T', known: () => '', wait: async () => { turns++; } });
    assert.ok(big.items.length > 1000 && turns > 0 && Date.now() - began < 20000, JSON.stringify([big.items.length, turns, Date.now() - began]));
    assert.equal(await D.require('data/pdf-lines').read(pageOf(many.concat([['S']]), [10, 10]), null, { ops: OPS, pen: () => 'P', fill: () => 'F', arcs: (l) => l, text: 'T', known: () => '', wait: async () => {}, alive: () => true }).then((x) => typeof x.items.length), 'number');
    return 'ok';
  }, 60000);

  test('pdf lines P-429: the scale a page says, for the paper it is on', async (assert) => {
    await loaded();
    const scaleOf = D.require('data/pdf-lines').scaleOf; const A1 = [2384, 1684]; const A3 = [1191, 842];
    assert.equal(scaleOf(['SKALA 1:100 (A3) 1:50 (A1)'], A3).own, 100); assert.equal(scaleOf(['SKALA 1:100 (A3) 1:50 (A1)'], A1).own, 50);
    assert.equal(scaleOf(['SKALA', 'A1 1:50', 'A3 1:100'], A3).own, 100, 'the paper before the scale'); assert.equal(scaleOf(['Skala 1:50 (A1)'], A3).own, 100, 'an A1 printed on an A3');
    assert.equal(scaleOf(['Scale 1:200', 'fall 1:50'], A3).own, 200); assert.equal(scaleOf(['SKALA 1:1 000'], A3).own, 1000);
    const none = scaleOf(['fall 1:50', 'detalj 1:10'], A3); assert.deepEqual([none.own, none.said], [null, [10, 50]], 'what is not called a scale is only offered');
    assert.equal(scaleOf(['Skala 1:50', 'Skala 1:100'], A3).own, null, 'two scales'); assert.deepEqual(scaleOf([], A3), { own: null, said: [], named: [] });
    return 'ok';
  });

  test('pdf lines P-429: the parts kept are marked as not verified in as many steps as they need, within the room there is', async (assert) => {
    await loaded();
    const parts = D.require('data/drawing-parts'); const tools = D.require('ai/write-tools');
    const { finds } = findIn(await read(pageOf(FLAT)));
    const base = { keep: () => true, storey: 'Plan 1', room: 200, types: { 'door:90:SINGLE_SWING_LEFT': 'new' }, gridName: 'Rutnät', spaceName: 'Rum', typeName: () => 'Dörr 9', wallHeight: 2.7, doorHeight: 2.1, windowHeight: 1.2, sill: 0.9, slabThickness: 0.2, spaceHeight: null };
    const mark = { name: 'Tolkat ur A', status: 'Ej verifierat', description: 'x', date: '2026-12-23' };
    const got = parts.steps(finds, Object.assign({ mark }, base));
    assert.deepEqual(got.steps.map((x) => x.tool), ['create_elements', 'define_type', 'create_opening', 'set_approval']);
    const approval = got.steps[3].args; assert.deepEqual(approval.ids, ['new-1', 'new-2', 'new-3', 'new-4', 'new-5', 'new-7'], 'the walls and the door, not the door\'s type');
    const cs = tools.create('delar'); for (const x of got.steps) { const out = tools.call(cs, x.tool, x.args); assert.ok(!out.error, x.tool + ': ' + out.error); }
    assert.ok(!parts.steps(finds, base).steps.some((x) => x.tool === 'set_approval'));
    // 700 walls: two steps of walls and two of marks.
    const walls = Array.from({ length: 700 }, (_x, i) => ({ id: 'w' + i, kind: 'wall', start: [0, i], end: [5, i], t: 0.2, why: [] })); const many = Object.assign({}, finds, { walls, openings: [] });
    const four = parts.steps(many, Object.assign({ mark }, base)); assert.deepEqual([four.steps.length, four.steps.filter((x) => x.tool === 'set_approval').map((x) => x.args.ids.length)], [4, [500, 200]]);
    const three = parts.steps(many, Object.assign({ mark }, base, { room: 3 })); assert.deepEqual([three.steps.length <= 3, three.rest > 0, three.taken.size === three.steps.filter((x) => x.tool === 'set_approval').reduce((n, x) => n + x.args.ids.length, 0)], [true, true, true]);
    return 'ok';
  });

  test('pdf lines P-429: a window in a pen of its own is proposed', async (assert) => {
    await loaded();
    const { finds } = findIn(await read(pageOf([pen(0.5), line(0, 0, 2000, 0), line(3500, 0, 8000, 0), line(0, 200, 2000, 200), line(3500, 200, 8000, 200), line(2000, 0, 2000, 200), line(3500, 0, 3500, 200),
      pen(0.13), line(2000, 0, 3500, 0), line(2000, 70, 3500, 70), line(2000, 130, 3500, 130), line(2000, 200, 3500, 200)].flat())));
    assert.deepEqual(finds.openings.map((x) => [x.kind, Math.round(x.width * 100)]), [['window', 150]], said(finds)); assert.equal(finds.walls.length, 1, said(finds));
    return 'ok';
  });

  // ---- a whole PDF file and the panel
  /** A PDF of one page, written by hand. */
  function pdfOf(cmds, size) {
    const body = cmds.map(([op, ...v]) => (op === 'text' ? `BT /F1 ${v[2]} Tf ${v[0]} ${v[1]} Td (${v[3].replace(/([()\\])/g, '\\$1')}) Tj ET` : v.join(' ') + ' ' + op)).join('\n');
    const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${size[0]} ${size[1]}] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>`, `<< /Length ${body.length} >>\nstream\n${body}\nendstream`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
    let out = '%PDF-1.4\n'; const at = objs.map((x, i) => { const p = out.length; out += `${i + 1} 0 obj\n${x}\nendobj\n`; return p; }); const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return new File([out], 'plan.pdf', { type: 'application/pdf' });
  }
  test('pdf lines P-429: Bygg delar on a PDF page asks with its own scale, finds the parts and puts them in Ändringar as not verified', async (assert) => {
    await loaded();
    await D.require('viz/ol').ensure();
    const datasets = D.require('data/datasets'); const importer = D.require('io/import'); const tools = D.require('ai/write-tools'); const made = [];
    const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error(`timeout waiting for ${label}; on the screen: ${String(holdLine.textContent).replace(/\s+/g, ' ').slice(0, 500)}`); await new Promise((r) => setTimeout(r, 40)); } };
    const press = (el) => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })); };
    const el = document.createElement('div'); el.style.cssText = 'width:600px;height:400px'; const holdLine = document.createElement('div'); document.body.append(el, holdLine);
    let view = null; let ctl = null;
    try {
      const docs = await importer.runFiles([pdfOf(FLAT, [W, H])], { format: 'documents' }, 'Skannade planer'); made.push(docs);
      const holder = await datasets.create({ name: 'Modellen', columns: [{ name: 'a', type: 'text' }], rows: [['x']] }); made.push(holder);
      const PLAN = { name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 }, outlines: [], axes: [] };
      const cs = tools.create('delar'); let handed = [];
      const host = { storeys: () => ['Plan 1'], planOf: () => PLAN, load: async () => {}, types: () => [], ops: () => cs.ops, add: (steps) => { handed = steps; for (const x of steps) { const got = tools.call(cs, x.tool, x.args); if (got.error) return { added: 0, refused: { step: 1, tool: x.tool, error: got.error } }; } return { added: steps.length, refused: null }; } };
      view = await D.require('viz/ol-storey').create(el, PLAN); D.require('ui/bearbeta/drawing-parts').forget();
      const all = await datasets.list();
      ctl = D.require('ui/bearbeta/plan-underlays').create({ ui: { toast: { show: () => {} } } }, { view, datasetId: holder.id, storey: 'Plan 1', el: holdLine, datasets: () => all, parts: host });
      await ctl.ready;
      if (!ctl.state.open) press(holdLine.querySelector('[data-plan-underlays-toggle]'));
      const item = await ctl.add({ id: docs.id, kind: 'pdf' }); item.origin = PLACE.origin.slice();
      press(holdLine.querySelector('[data-plan-underlay-parts]'));
      const dialog = () => /** @type {any} */ (document.querySelector('[data-plan-parts-dialog]'));
      const failed = () => { // Every field has an empty place for an error of its own; the panel's is a paragraph.
        const x = holdLine.querySelector('p.dm-error'); if (x) throw new Error('on the screen: ' + x.textContent); return false; };
      await waitFor(() => dialog() || failed(), 30000, 'the dialog');
      assert.equal(dialog().querySelector('[data-plan-parts-mark]').checked, true, 'marked unless the person says otherwise');
      const scale = dialog().querySelector('[data-plan-parts-scale]'); assert.equal(scale.value, '100', 'the page is an A3'); assert.ok(scale.options.some((x) => x.value === '50'), 'and the other scale it names can be chosen');
      const roles = Array.from(dialog().querySelectorAll('[data-plan-parts-role]')).map((x) => x.value).filter(Boolean).sort(); assert.deepEqual(roles, ['door', 'label', 'wall']);
      press(Array.from(dialog().closest('dialog').querySelectorAll('.dm-dialog-actions dm-button')).pop());
      await waitFor(() => holdLine.querySelector('[data-plan-parts-sum]') || failed(), 20000, 'the finds');
      isFlat(assert, ctl.state.parts.panel.state.finds);
      press(holdLine.querySelector('[data-plan-parts-do="add"]'));
      assert.equal(handed.map((x) => x.tool).join(), 'create_elements,define_type,create_opening,set_approval');
      assert.deepEqual([handed[3].args.status, /plan|Skannade/.test(handed[3].args.name), /1:100/.test(handed[3].args.description), /^\d{4}-\d\d-\d\d$/.test(handed[3].args.date)], [D.t('model.plan.parts.mark.status'), true, true, true], JSON.stringify(handed[3].args));
      // Found afterwards where approvals are: the steps laid over a model's own.
      const listed = D.require('data/model-approvals').withSteps([], cs.ops); assert.deepEqual([listed.length, listed[0].status, listed[0].pending], [1, D.t('model.plan.parts.mark.status'), true]);
    } finally {
      document.querySelectorAll('dialog[open]').forEach((x) => x.remove());
      if (ctl) ctl.destroy(); if (view) view.destroy(); el.remove(); holdLine.remove(); D.require('data/underlays').forget();
      for (const x of made) await datasets.remove(x.id).catch(() => {});
    }
    return 'ok';
  }, 120000);

  test('pdf lines P-429: a picture underlay is read from its pixels, in the preview\'s own coordinates', async (assert) => {
    await loaded();
    const importer = D.require('io/import'); const c = document.createElement('canvas'); c.width = 2000; c.height = 1200; const g = /** @type {any} */ (c.getContext('2d'));
    g.fillStyle = '#fff'; g.fillRect(0, 0, 2000, 1200); g.lineWidth = 4; g.strokeRect(200, 200, 1600, 800); g.strokeRect(230, 230, 1540, 740);
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
    const ds = await importer.runFiles([new File([blob], 'skiss.png', { type: 'image/png' })], { format: 'images' }, 'Skannad skiss');
    try {
      const item = D.require('data/underlays').normalize({ dataset: ds.id, kind: 'image', storey: 'Plan 1', scale: 100 });
      const got = await D.require('data/underlay-drawing').read(item); const size = (await D.require('data/underlays').sourceOf(item)).size; const k = size[0] / 2000;
      assert.deepEqual([got.from, got.scale.own], ['scan', null]);
      const xs = got.source.items.flatMap((x) => x.pts.map((p) => p[0] / k)); const ys = got.source.items.flatMap((x) => x.pts.map((p) => p[1] / k));
      assert.ok(Math.abs(Math.min(...xs) - 200) < 5 && Math.abs(Math.max(...xs) - 1800) < 5 && Math.abs(Math.min(...ys) - 200) < 5 && Math.abs(Math.max(...ys) - 1000) < 5, JSON.stringify([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]));
      const all = D.require('data/drawing-parts').recognise(got.source, { place: { origin: [0, 0], factor: 0.01 / k / 1.5, angle: 0 }, layers: Object.fromEntries(got.source.items.map((x) => [x.layer, 'wall'])) });
      assert.equal(all.walls.length, 4, said(all));
    } finally { D.require('data/underlays').forget(); await D.require('data/datasets').remove(ds.id).catch(() => {}); }
    return 'ok';
  }, 60000);
})();

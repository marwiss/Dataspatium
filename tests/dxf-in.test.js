// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for what a DXF drawing brings into the app beyond its lines (data/dxf-more, data/dxf-place, data/dxf-model): the text of older
 * files by their code page, the unit and the coordinate system proposed and confirmed at the import, leaders, multilines, faces and
 * meshes, what cannot be read told, the layouts apart from the model, binary files, and a new building model with the drawing as its
 * underlay. Constructed files only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const dxf = D.require('data/dxf');
  const model = D.require('data/model');
  const imports = D.require('io/import');
  const datasets = D.require('data/datasets');
  const t = D.require('ui/i18n').t;
  const created = [];
  const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
  const col = (name) => model.DXF_COLUMNS.findIndex((c) => c.name === name);
  const typesOf = (out) => out.rows.map((r) => r[col('typ')]);
  const rowOf = (out, typ) => out.rows.find((r) => r[col('typ')] === typ);
  const domOf = (svg) => new DOMParser().parseFromString(svg, 'image/svg+xml');

  /** Pairs as a file has them. @param {...any} list */
  const lines = (...list) => list.flat(Infinity).join('\r\n') + '\r\n';
  const section = (name, ...list) => [0, 'SECTION', 2, name, list, 0, 'ENDSEC'];
  const line = (layer, x1, y1, x2, y2, extra = []) => [0, 'LINE', 8, layer, extra, 10, x1, 20, y1, 30, 0, 11, x2, 21, y2, 31, 0];
  const header = (vars) => section('HEADER', Object.entries(vars).map(([k, v]) => [9, '$' + k, v]));
  const drawing = (vars, entities, more = []) => lines(header(vars), more, section('ENTITIES', entities), 0, 'EOF');
  /** Text as bytes of a code page where each character is one byte (`table` for those above 127). */
  const bytesIn = (text, table) => Uint8Array.from(Array.from(text), (ch) => (ch.charCodeAt(0) < 128 ? ch.charCodeAt(0) : table[ch]));
  const CP1252 = { å: 0xe5, ä: 0xe4, ö: 0xf6, Å: 0xc5, Ä: 0xc4, Ö: 0xd6 };
  const CP850 = { å: 0x86, ä: 0x84, ö: 0x94, Å: 0x8f, Ä: 0x8e, Ö: 0x99 };
  const fileOf = (content, name = 'ritning.dxf') => new File([content], name, { type: 'application/octet-stream' });
  const run = async (content, name, options = {}) => { const m = await imports.run(fileOf(content), Object.assign({ format: 'model' }, options), null, name); created.push(m.id); return m; };
  const text = (value, layer = 'Väggar') => [0, 'TEXT', 8, layer, 10, 0, 20, 0, 40, 1, 1, value];

  // ---- P-600 the encoding -------------------------------------------------------------------------------------------------
  test('dxf in: an older file is read by the code page its header names, å, ä and ö in layers and texts, in the preview, the dataset and the underlay', async (assert) => {
    const make = (page) => drawing({ ACADVER: [1, 'AC1015'], DWGCODEPAGE: [3, page] }, [line('Väggar', 0, 0, 10, 0), text('Kök, Öl, ÅÄ')]);
    for (const [page, table] of [['ANSI_1252', CP1252], ['dos850', CP850]]) {
      const out = await dxf.read(bytesIn(make(page), table));
      assert.deepEqual([out.summary.layers.map((l) => l.name), rowOf(out, 'TEXT')[col('text')]], [['Väggar'], 'Kök, Öl, ÅÄ'], page);
    }
    const bytes = bytesIn(make('ANSI_1252'), CP1252);
    const p = await imports.preview(fileOf(bytes), { format: 'model' });
    assert.deepEqual(p.model.layers.map((l) => l.name), ['Väggar']);
    const m = await run(bytes, 'Äldre ritning');
    assert.deepEqual(m.model.layers.map((l) => l.name), ['Väggar']);
    assert.deepEqual(Array.from((await model.original(m.id)).bytes), Array.from(bytes), 'the original is kept as it came');
    const src = await D.ensure(['bearbeta'], () => D.require('data/underlays').sourceOf({ dataset: m.id, kind: 'dxf' }));
    assert.equal(src.lines.length, 1, 'and lies under a storey');
    return 'ok';
  }, 60000);

  test('dxf in: UTF-8 is told by the bytes whatever the version says, a file without a code page is Windows-1252, and \\U+XXXX and \\M+ are their characters', async (assert) => {
    const enc = new TextEncoder();
    const name = async (bytes) => { const out = await dxf.read(bytes); return out.summary.layers[0].name; };
    assert.equal(await name(enc.encode(drawing({ ACADVER: [1, 'AC1015'], DWGCODEPAGE: [3, 'ANSI_1252'] }, line('Väggar', 0, 0, 1, 0)))), 'Väggar', 'an old version written as UTF-8');
    assert.equal(await name(enc.encode(drawing({ ACADVER: [1, 'AC1032'], DWGCODEPAGE: [3, 'ANSI_1252'] }, line('Väggar', 0, 0, 1, 0)))), 'Väggar');
    assert.equal(await name(bytesIn(lines(section('ENTITIES', line('Väggar', 0, 0, 1, 0)), 0, 'EOF'), CP1252)), 'Väggar', 'no header');
    const damaged = enc.encode(drawing({ ACADVER: [1, 'AC1032'], DWGCODEPAGE: [3, 'ANSI_1252'] }, [line('Väggar', 0, 0, 1, 0), text('åäöåäö'), text('X?')]));
    damaged[damaged.lastIndexOf(63)] = 0xff;
    assert.equal(await name(damaged), 'Väggar', 'one broken byte does not turn the rest');
    assert.equal(await name(enc.encode(drawing({ ACADVER: [1, 'AC1015'] }, line('V\\U+00E4ggar', 0, 0, 1, 0)))), 'Väggar');
    assert.equal(await name(enc.encode(drawing({ ACADVER: [1, 'AC1015'] }, line('\\M+18ABF', 0, 0, 1, 0)))), '漢');
    const hostile = await dxf.read(enc.encode(drawing({}, [line('A\\U+000AB', 0, 0, 1, 0)])));
    assert.deepEqual([hostile.rows.length, hostile.summary.layers[0].name], [1, 'A\\U+000AB'], 'a control sign stays as written, so that the pairs hold');
    return 'ok';
  }, 60000);

  // ---- P-602 objects the reader passed over -------------------------------------------------------------------------------
  const vertex = (x, y, flags, extra = []) => [0, 'VERTEX', 8, 'M', 10, x, 20, y, 30, 0, 70, flags, extra];
  const LEADER = [0, 'LEADER', 8, 'Text', 71, 1, 72, 0, 76, 3, 10, 0, 20, 0, 30, 0, 10, 3, 20, 4, 30, 0, 10, 5, 20, 4, 30, 0];
  const MLINE = [0, 'MLINE', 8, 'A', 2, 'STANDARD', 40, 1, 70, 0, 71, 0, 72, 2, 73, 2, 10, 0, 20, 0, 30, 0,
    11, 0, 21, 0, 31, 0, 12, 1, 22, 0, 32, 0, 13, 0, 23, 1, 33, 0, 74, 2, 41, 0.5, 41, 0, 75, 0, 74, 2, 41, -0.5, 41, 0, 75, 0,
    11, 10, 21, 0, 31, 0, 12, 1, 22, 0, 32, 0, 13, 0, 23, 1, 33, 0, 74, 2, 41, 0.5, 41, 0, 75, 0, 74, 2, 41, -0.5, 41, 0, 75, 0];
  const OBJECTS = [
    line('A', 0, 0, 1, 0), LEADER,
    [0, 'MULTILEADER', 8, 'Text', 300, 'CONTEXT_DATA{', 40, 1, 10, 9, 20, 9, 30, 0, 41, 2.5, 290, 1, 304, 'Se \\P detalj', 12, 9, 22, 10, 32, 0, 42, 0, 302, 'LEADER{', 290, 1, 10, 8, 20, 9, 30, 0, 11, 1, 21, 0, 31, 0, 40, 1, 304, 'LEADER_LINE{', 10, 0, 20, 9, 30, 0, 91, 0, 305, '}', 303, '}', 301, '}'],
    MLINE,
    [0, '3DFACE', 8, 'M', 10, 0, 20, 0, 30, 0, 11, 4, 21, 0, 31, 0, 12, 4, 22, 3, 32, 0, 13, 0, 23, 3, 33, 0],
    [0, '3DFACE', 8, 'M', 10, 0, 20, 0, 30, 0, 11, 4, 21, 0, 31, 0, 12, 4, 22, 3, 32, 0, 13, 4, 23, 3, 33, 0, 70, 0],
    // A mesh of 2 × 3 points and a polyface of two faces sharing an edge.
    [0, 'POLYLINE', 8, 'M', 66, 1, 10, 0, 20, 0, 30, 0, 70, 16, 71, 2, 72, 3], [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]].map((p) => vertex(p[0], p[1], 64)), [0, 'SEQEND', 8, 'M'],
    [0, 'POLYLINE', 8, 'M', 66, 1, 10, 0, 20, 0, 30, 0, 70, 64, 71, 4, 72, 2], [[0, 0], [1, 0], [1, 1], [0, 1]].map((p) => vertex(p[0], p[1], 192)),
    vertex(0, 0, 128, [71, 1, 72, 2, 73, 3]), vertex(0, 0, 128, [71, 1, 72, 3, 73, 4]), [0, 'SEQEND', 8, 'M'],
    [0, 'MESH', 8, 'M', 71, 2, 72, 0, 91, 0, 92, 4, 10, 0, 20, 0, 30, 0, 10, 2, 20, 0, 30, 0, 10, 2, 20, 2, 30, 0, 10, 0, 20, 2, 30, 0, 93, 5, 90, 4, 90, 0, 90, 1, 90, 2, 90, 3, 94, 0, 95, 0],
    [0, 'TRACE', 8, 'A', 10, 0, 20, 0, 30, 0, 11, 2, 21, 0, 31, 0, 12, 0, 22, 1, 32, 0, 13, 2, 23, 1, 33, 0],
    [0, 'INSERT', 8, 'A', 66, 1, 2, 'RUM', 10, 5, 20, 5, 30, 0], [0, 'ATTRIB', 8, 'Text', 10, 5, 20, 5, 30, 0, 40, 1, 1, 'Rum 101 <b>', 2, 'NR', 70, 0], [0, 'ATTRIB', 8, 'Text', 10, 5, 20, 5, 30, 0, 40, 1, 1, 'dold', 2, 'X', 70, 1], [0, 'SEQEND', 8, 'A'],
    [0, '3DSOLID', 8, 'A', 70, 1, 1, 'noll'], [0, '3DSOLID', 8, 'A', 70, 1, 1, 'ett'], [0, 'WIPEOUT', 8, 'A', 10, 0, 20, 0],
    [0, 'LWPOLYLINE', 8, 'B', 90, 2, 70, 0, 10, 0, 20, 0, 10, 0, 20, 7],
  ];

  test('dxf in: leaders, multilines, faces, meshes and an insert\'s own texts are read, numbered after the objects read before, and what cannot be read is counted', async (assert) => {
    const out = await dxf.read(drawing({ ACADVER: [1, 'AC1032'] }, OBJECTS));
    const old = ['LINE', '3DFACE', '3DFACE', 'POLYLINE', 'POLYLINE', 'INSERT', 'LWPOLYLINE'];
    assert.deepEqual(typesOf(out).slice(0, old.length), old, 'the numbers of the objects read before stay');
    assert.deepEqual(typesOf(out).slice(old.length), ['LEADER', 'MULTILEADER', 'MLINE', 'MESH', 'TRACE', 'ATTRIB', 'ATTRIB']);
    assert.equal(out.extra, 7);
    assert.deepEqual(out.rows.map((r) => r[0]), out.rows.map((_r, i) => i + 1));
    const len = (typ, i = 0) => out.rows.filter((r) => r[col('typ')] === typ)[i][col('langd')];
    assert.equal(len('LEADER'), 7, '5 to the bend and 2 on');
    assert.equal(len('MULTILEADER'), 9, 'the line to its landing and the landing');
    assert.equal(rowOf(out, 'MULTILEADER')[col('text')], 'Se \n detalj');
    assert.equal(len('MLINE'), 20, 'two lines of 10');
    assert.equal(out.rows[1][col('area')], 12, 'the fourth corner of a face is read');
    assert.equal(out.rows[2][col('area')], 6, 'and a triangle is one');
    assert.equal(len('POLYLINE', 0), 7, 'a mesh is its rows (2 × 2) and its columns (3 × 1)');
    assert.ok(near(len('POLYLINE', 1), 4 + Math.SQRT2, 1e-5), 'a polyface is its edges, a shared one once: ' + len('POLYLINE', 1));
    assert.equal(len('MESH'), 8);
    assert.equal(rowOf(out, 'TRACE')[col('area')], 2);
    assert.deepEqual(out.summary.unread, [{ name: '3DSOLID', count: 2 }, { name: 'WIPEOUT', count: 1 }]);
    const doc = domOf(out.svg);
    assert.equal(doc.querySelector('parsererror'), null);
    assert.ok(!/NaN/.test(out.svg));
    const texts = Array.from(doc.querySelectorAll('text')).map((x) => x.textContent);
    assert.ok(texts.includes('Rum 101 <b>') && !texts.includes('dold') && texts.includes('Se '), texts.join('|'));
    return 'ok';
  }, 60000);

  test('dxf in: the same objects inside a block are drawn with it, and counts a file states wrongly are held to what it has', async (assert) => {
    const block = [0, 'BLOCK', 8, '0', 2, 'B', 70, 0, 10, 0, 20, 0, 30, 0, LEADER, MLINE, 0, '3DSOLID', 8, '0', 70, 1, 0, 'ENDBLK', 8, '0'];
    const out = await dxf.read(drawing({}, [[0, 'INSERT', 8, 'A', 2, 'B', 10, 100, 20, 0, 41, 2, 42, 2]], section('BLOCKS', block)));
    assert.equal(out.rows[0][col('langd')], 54, 'the leader (7) and the multiline (20), twice as large');
    assert.deepEqual(out.summary.unread, [{ name: '3DSOLID', count: 1 }]);
    const t0 = performance.now();
    const bad = await dxf.read(drawing({}, [line('A', 0, 0, 1, 0), [0, 'MESH', 8, 'M', 92, 2000000000, 10, 0, 20, 0, 93, 2000000000, 90, 2000000000, 90, 5, 94, 0],
      [0, 'MLINE', 8, 'A', 72, 2000000000, 73, 2000000000, 10, 0, 20, 0], [0, 'POLYLINE', 8, 'M', 66, 1, 70, 16, 71, 32767, 72, 32767], vertex(0, 0, 64), [0, 'SEQEND', 8, 'M']]));
    assert.equal(bad.rows.length, 4);
    assert.ok(performance.now() - t0 < 5000, 'without looping');
    return 'ok';
  }, 60000);

  // ---- P-603 layouts ------------------------------------------------------------------------------------------------------
  const paper = [67, 1, 410, 'A1 Plan'];
  const PAPER = drawing({ ACADVER: [1, 'AC1032'], INSUNITS: [70, 4] },
    [line('Väggar', 1000, 1000, 11000, 1000), line('Ram', 0, 0, 841, 0, paper), [0, 'TEXT', 8, 'Ram', paper, 10, 700, 20, 10, 40, 5, 1, 'Ritning <1>'], [0, 'VIEWPORT', 8, 'Ram', paper, 10, 0, 20, 0, 40, 9, 41, 9, 69, 1], [0, 'VIEWPORT', 8, 'Ram', paper, 10, 400, 20, 300, 40, 600, 41, 400, 69, 2]],
    [section('TABLES', 0, 'TABLE', 2, 'BLOCK_RECORD', 5, 1, 70, 3, 0, 'BLOCK_RECORD', 5, '1F', 2, '*Model_Space', 0, 'BLOCK_RECORD', 5, '1B', 2, '*Paper_Space', 0, 'BLOCK_RECORD', 5, '1C', 2, '*Paper_Space0', 0, 'ENDTAB'),
      section('BLOCKS', [['*Model_Space', []], ['*Paper_Space', []], ['*Paper_Space0', line('Ram', 0, 0, 420, 0)]].map(([n, list]) => [0, 'BLOCK', 8, '0', 2, n, 70, 0, 10, 0, 20, 0, 30, 0, list, 0, 'ENDBLK', 8, '0'])),
      section('OBJECTS', [['Model', '1F', 0], ['A1 Plan', '1B', 1], ['A3 <Detalj>', '1C', 2], ['Tom', '2F', 3]].map(([n, h, i]) => [0, 'LAYOUT', 5, 'A' + i, 330, 'D', 100, 'AcDbPlotSettings', 1, 'Skrivare', 100, 'AcDbLayout', 1, n, 70, 1, 71, i, 330, h]))]);

  test('dxf in: the layouts are kept apart from the model: their own drawings, named, outside the model\'s extent and its underlay', async (assert) => {
    const out = await dxf.read(PAPER);
    assert.deepEqual(out.summary.layouts, [{ name: 'A1 Plan', count: 3 }, { name: 'A3 <Detalj>', count: 1 }], 'the layouts with something on them, in the file\'s order');
    assert.deepEqual(out.rows.map((r) => [r[1], r[model.DXF_COLUMNS.length]]), [['LINE', null], ['LINE', 'A1 Plan'], ['TEXT', 'A1 Plan'], ['VIEWPORT', 'A1 Plan'], ['LINE', 'A3 <Detalj>']]);
    assert.deepEqual(out.summary.bounds, [1000, 1000, 11000, 1000], 'the model\'s own extent');
    assert.deepEqual(out.summary.layers.map((l) => [l.name, l.count]), [['Ram', 4], ['Väggar', 1]]);
    const clean = domOf(model.cleanDrawing(out.svg));
    const sheets = Array.from(clean.querySelectorAll('[data-layout]'));
    assert.deepEqual(sheets.map((g) => [g.getAttribute('data-layout'), g.getAttribute('display'), g.querySelectorAll('[data-id]').length]), [['A1 Plan', 'none', 3], ['A3 <Detalj>', 'none', 1]]);
    assert.ok(/^[-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+$/.test(String(sheets[0].getAttribute('data-box'))), 'each with its own extent');
    assert.equal((await dxf.lines(PAPER)).lines.length, 1, 'the underlay is the model');
    const m = await run(PAPER, 'Med layouter');
    assert.equal((await datasets.columns(m.id)).some((c) => c.name === 'layout'), true, 'the table tells the layout');
    const plain = await run(drawing({}, line('A', 0, 0, 1, 0)), 'Utan layouter');
    assert.deepEqual((await datasets.columns(plain.id)).map((c) => c.name), model.DXF_COLUMNS.map((c) => c.name), 'and a drawing without any is as before');
    const only = await dxf.read(drawing({}, line('Ram', 0, 0, 5, 0, [67, 1])));
    assert.deepEqual([only.summary.layouts, only.summary.bounds, domOf(only.svg).querySelectorAll('[data-layout]').length], [undefined, [0, 0, 5, 0], 0], 'a drawing with nothing but one sheet shows it');
    return 'ok';
  }, 60000);

  // ---- P-601 binary files -------------------------------------------------------------------------------------------------
  /** The pairs of an ASCII file as a binary one: R13 and later with codes of two bytes, or older with one. */
  function binary(ascii, old = false) {
    const parts = ascii.split('\r\n'); const out = Array.from('AutoCAD Binary DXF\r\n\x1a\0', (c) => c.charCodeAt(0));
    const add = (size, put) => { const b = new ArrayBuffer(size); put(new DataView(b)); out.push(...new Uint8Array(b)); };
    for (let i = 0; i + 1 < parts.length; i += 2) {
      const code = Number(parts[i]); const v = parts[i + 1];
      if (!old) add(2, (d) => d.setInt16(0, code, true)); else if (code > 254) { out.push(255); add(2, (d) => d.setInt16(0, code, true)); } else out.push(code);
      if ((code >= 10 && code < 60) || (code >= 110 && code < 150) || (code >= 210 && code < 240)) add(8, (d) => d.setFloat64(0, Number(v), true));
      else if ((code >= 60 && code < 80) || (code >= 170 && code < 180) || (code >= 270 && code < 290) || (code >= 370 && code < 390) || (code >= 1060 && code < 1071)) add(2, (d) => d.setInt16(0, Number(v), true));
      else if ((code >= 90 && code < 100) || (code >= 420 && code < 430) || code === 1071) add(4, (d) => d.setInt32(0, Number(v), true));
      else if (code >= 290 && code < 300) out.push(Number(v));
      else out.push(...bytesIn(v, CP1252), 0);
    }
    return new Uint8Array(out);
  }
  test('dxf in: a binary DXF, of today\'s form and the older one, is read as its text form, and one cut short is refused or read as far as it goes', async (assert) => {
    const ascii = drawing({ ACADVER: [1, 'AC1015'], DWGCODEPAGE: [3, 'ANSI_1252'], INSUNITS: [70, 6] },
      [line('Väggar', 0, 0, 10.5, 0), text('Kök'), MLINE, [0, 'CIRCLE', 8, 'A', 10, 1, 20, 1, 40, 2, 420, 16711680, 290, 1, 1071, 70000]]);
    const want = await dxf.read(ascii);
    for (const old of [false, true]) {
      const out = await dxf.read(binary(ascii, old));
      assert.deepEqual([out.rows, out.summary.units, out.summary.layers.map((l) => l.name)], [want.rows, 'm', ['A', 'Väggar']], old ? 'before R13' : 'R13 and later');
    }
    const bytes = binary(ascii);
    const p = await imports.preview(new File([bytes], 'ritning'), {});
    assert.deepEqual([p.importer, p.model.format], ['model', 'dxf'], 'known by its first bytes');
    const m = await run(bytes, 'Binär');
    assert.equal(m.rowCount, 4);
    assert.equal((await dxf.read(bytes.slice(0, bytes.length - 60))).rows.length > 0, true, 'read as far as it goes');
    let message = '';
    try { await dxf.read(bytes.slice(0, 60)); } catch (err) { message = err.message; }
    assert.equal(message, t('model.err.notdxf'));
    return 'ok';
  }, 60000);

  // ---- P-604 the unit and the coordinate system ---------------------------------------------------------------------------
  test('dxf in: the unit and the coordinate system are proposed from the positions, the texts and the size, swapped axes too', async (assert) => {
    const place = D.require('data/dxf-place');
    const guess = (o) => { const g = place.propose(Object.assign({ units: '', bounds: [0, 0, 1, 1] }, o)); return [g.units, g.unitsFrom, g.crs, g.zones, g.swapped]; };
    assert.deepEqual(guess({ bounds: [674000, 6580000, 674200, 6580100] }), ['m', 'place', '3006', false, false], 'SWEREF 99 TM');
    assert.deepEqual(guess({ units: 'mm', bounds: [674000, 6580000, 674200, 6580100] }), ['m', 'place', '3006', false, false], 'the file\'s unit is wrong');
    assert.deepEqual(guess({ units: 'mm', bounds: [674000e3, 6580000e3, 674200e3, 6580100e3] }), ['mm', 'file', '3006', false, false], 'and here it is right');
    assert.deepEqual(guess({ bounds: [6580000, 674000, 6580100, 674200] }), ['m', 'place', '3006', false, true], 'x to the north');
    assert.deepEqual(guess({ units: 'm', bounds: [153000, 6580000, 153200, 6580100] }), ['m', 'file', '', true, false], 'a local zone of SWEREF 99, which the person says');
    assert.deepEqual(guess({ units: 'm', bounds: [6580000, 153000, 6580100, 153200] }), ['m', 'file', '', true, true]);
    assert.deepEqual(guess({ units: 'm', bounds: [1628000, 6580000, 1628200, 6580100] }), ['m', 'file', '3021', false, false], 'RT 90 2,5 gon V');
    assert.deepEqual(guess({ units: 'm', bounds: [0, 0, 674200, 6580100], core: [674000, 6580000, 674200, 6580100] }), ['m', 'file', '3006', false, false], 'a stray object at the origin does not matter');
    assert.deepEqual(guess({ bounds: [0, 0, 20000, 12000] }), ['mm', 'size', '', false, false]);
    assert.deepEqual(guess({ bounds: [0, 0, 20, 12] }), ['m', 'size', '', false, false]);
    assert.deepEqual(guess({ bounds: [0, 0, 2000, 1200], textHeight: 125 }), ['mm', 'text', '', false, false]);
    assert.deepEqual(guess({ units: 'm', bounds: [0, 0, 20000, 12000], textHeight: 250 }), ['mm', 'text', '', false, false], 'letters 250 m high');
    assert.deepEqual(guess({ units: 'ft', bounds: [0, 0, 60, 40], textHeight: 0.8 }), ['ft', 'file', '', false, false]);
    assert.deepEqual(guess({ units: 'mm', bounds: [0, 0, 20000, 12000], crs: 'EPSG:3009' }), ['mm', 'file', '3009', false, false], 'a system the file names');
    return 'ok';
  });

  test('dxf in: the import shows the proposal to confirm or change, keeps it with the drawing, and the underlay follows it', async (assert) => {
    const swapped = drawing({ INSUNITS: [70, 4] }, [line('A', 6580000, 674000, 6580010, 674000), line('A', 6580000, 674000, 6580000, 674020)]);
    const p = await imports.preview(fileOf(swapped), { format: 'model' });
    assert.deepEqual([p.place.units, p.place.fileUnits, p.place.crs, p.place.swapped], ['m', 'mm', '3006', true]);
    const m = await run(swapped, 'Omkastad', { place: { units: 'm', crs: '3006', swapped: true } });
    assert.deepEqual(m.model.place, { units: 'm', crs: 'EPSG:3006', swapped: true });
    assert.equal(m.model.units, 'mm', 'what the file says is kept beside it');
    const got = await D.ensure(['bearbeta'], async () => {
      const u = D.require('data/underlays');
      const src = await u.sourceOf({ dataset: m.id, kind: 'dxf' });
      const item = u.normalize({ dataset: m.id, kind: 'dxf', storey: 'Plan 1', origin: [-674000, -6580000], units: src.units, swapped: src.swapped });
      return [src.units, src.swapped, u.geometryOf(item, src).lines, u.transformOf(item).from([20, 0]), u.twoPoint([6580000, 674000], [6580010, 674000], [0, 0], [0, 10], 'm', true)];
    });
    assert.deepEqual(got.slice(0, 2), ['m', true]);
    assert.deepEqual(got[2], [[[0, 0], [0, 10]], [[0, 0], [20, 0]]], 'x to the north lies to the north');
    assert.deepEqual(got[3], [6580000, 674020]);
    assert.deepEqual([got[4].scale, got[4].rotation, got[4].origin], [1, 0, [-674000, -6580000]], 'and so does a calibration');
    const labels = D.require('data/kinds').facts(m).map((f) => f.value);
    assert.ok(labels.includes('m') && labels.some((v) => /SWEREF 99 TM/.test(v)), labels.join(' | '));
    const plain = await run(swapped, 'Som förr');
    assert.equal(plain.model.place, undefined, 'an import nobody confirmed says nothing');
    return 'ok';
  }, 60000);

  // ---- P-605 a new building model -----------------------------------------------------------------------------------------
  test('dxf in: a drawing becomes a new building model with a storey, its place on the map and the drawing under the storey, in one step', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    await D.ensure(['bearbeta', 'engines'], () => null);
    const bridge = D.require('data/python-bridge').bridge;
    const recipes = D.require('data/recipes');
    const start = await D.ensure(['model-new'], () => D.require('data/ifc-start'));
    const real = [start.write, bridge.runIfcChangeset]; const calls = [];
    const ifc = () => new TextEncoder().encode(fixtures.ifcText());
    start.write = (schema, names) => { calls.push(['new', schema, names]); return { bytes: ifc(), entities: 1, storeys: 1 }; };
    bridge.runIfcChangeset = async (changes) => { calls.push(['changeset', changes]); return { bytes: ifc(), info: {} }; };
    try {
      const make = D.require('data/dxf-model');
      const m = await run(drawing({}, [line('A', 674003, 6580007, 674013, 6580007), line('A', 674003, 6580007, 674003, 6580020)]), 'Hus A', { place: { units: 'm', crs: '3006', swapped: false } });
      const res = await make.create(m.id);
      created.push(res.dataset.id);
      assert.equal(calls[0][2].project, 'Hus A');
      const site = calls[1][1][0];
      assert.deepEqual([site.tool, site.crs, site.eastings, site.northings, site.rotation], ['set_site', 'EPSG:3006', 674000, 6580000, 0]);
      assert.ok(near(site.latitude, 59.33, 0.05) && near(site.longitude, 18.06, 0.05), [site.latitude, site.longitude].join(' '));
      const u = D.require('data/underlays');
      const [item] = await u.read(res.dataset.id);
      assert.equal(item.storey, res.storey);
      assert.deepEqual(u.geometryOf(item, await u.sourceOf(item)).lines[0], [[3, 7], [13, 7]], 'near the model\'s origin');
      // A drawing near its own origin and without a system keeps its coordinates and gives no place.
      calls.length = 0;
      const near0 = await run(drawing({ INSUNITS: [70, 4] }, line('A', 1000, 0, 5000, 0)), 'Hus B');
      const res2 = await make.create(near0.id);
      created.push(res2.dataset.id);
      assert.deepEqual(calls.map((c) => c[0]), ['new']);
      const [item2] = await u.read(res2.dataset.id);
      assert.deepEqual([item2.origin, item2.units], [[0, 0], 'mm']);
      assert.ok(recipes);
    } finally { [start.write, bridge.runIfcChangeset] = real; }
    return 'ok';
  }, 90000);

  test('dxf in: as a map layer the drawing lies by the unit, the system and the axes confirmed at its import, without its layouts', async (assert) => {
    const geoOf = D.require('data/dxf-geo');
    const m = await run(drawing({ INSUNITS: [70, 1] }, [line('A', 6580000, 674000, 6580010, 674000), line('Ram', 0, 0, 841, 0, paper)]), 'Norr åt höger', { place: { units: 'm', crs: '3006', swapped: true } });
    assert.deepEqual(geoOf.guess(m.model), { unit: 'm', crs: '3006' });
    const made = await geoOf.toPlaces(m.id, { unit: 'm', crs: '3006' }); created.push(made.id);
    const rows = await datasets.allRows(made.id);
    assert.equal(rows.length, 1);
    const g = JSON.parse(rows[0].find((v) => typeof v === 'string' && v.startsWith('{')));
    assert.deepEqual(g.coordinates, [[674000, 6580000], [674000, 6580010]]);
    return 'ok';
  }, 30000);

  // ---- In the app ---------------------------------------------------------------------------------------------------------
  test('dxf in: Inhämta proposes the unit and the system to confirm and tells what is not read, and the drawing\'s view shows its sheets one at a time', async (assert) => {
    const waitFor = async (fn, ms, label) => { const end = performance.now() + ms; for (;;) { const v = fn(); if (v) return v; if (performance.now() > end) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 25)); } };
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    const maker = D.require('data/dxf-model'); const real = maker.create; const made = [];
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      shell.activate('inhamta');
      const zone = await waitFor(() => root.querySelector('.dm-center dm-dropzone'), 5000, 'the drop zone');
      const file = fileOf(drawing({ INSUNITS: [70, 4] }, [line('Väggar', 674000, 6580000, 674010, 6580000), line('Väggar', 674000, 6580000, 674000, 6580020), line('Ram', 0, 0, 841, 0, paper), [0, '3DSOLID', 8, 'A']]), 'Tomten.dxf');
      zone.dispatchEvent(new CustomEvent('dm-files', { detail: { files: [file] }, bubbles: true }));
      const form = await waitFor(() => root.querySelector('[data-dxf-place]'), 10000, 'the proposal');
      const early = await D.require('io/importers/model').preview(file); assert.ok(/data-origin="/.test(early.drawing) && !/6580/.test(early.drawing.replace(/data-origin="[^"]*"/, '')), 'drawn near zero, where a browser keeps its circles and texts (G458)');
      const field = (name) => /** @type {any} */ (form.querySelector(`[data-dxf-${name}]`));
      assert.deepEqual([field('units').value, field('crs').value], ['m', '3006']);
      // The drawing is seen whole above its heading, a tall one too, in colours that read on the surface (J77).
      const shown = await waitFor(() => { const x = /** @type {HTMLImageElement} */ (root.querySelector('[data-import-drawing] img')); return x && x.complete && x.naturalWidth ? x : null; }, 5000, 'the drawing before the import');
      const tall = shown.getBoundingClientRect().height; assert.ok(tall > 20 && tall <= 337, 'its height: ' + tall);
      assert.ok(field('units').textContent.includes(t('dxf.units.file.says', { unit: t('model.plan.underlays.unit.mm') })), 'the file\'s own unit is told');
      assert.ok(field('layouts').textContent.includes('Layout1') && field('unread').textContent.includes('3DSOLID (1)') && field('unread').textContent.includes(t('dxf.unread.acis')));
      const select = field('crs').querySelector('select'); select.value = '3011'; select.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => field('crs').value === '3011' && !field('crs').textContent.includes(t('dxf.crs.found')), 2000, 'the choice kept');
      // The model itself is made in the test above; here only that the switch asks for it.
      maker.create = async (id) => { made.push(id); throw new Error('prov'); };
      const as = root.querySelector('[data-dxf-as-model]'); /** @type {HTMLElement} */ (as.querySelector('button, input')).click();
      const go = Array.from(root.querySelectorAll('dm-button')).find((b) => b.getAttribute('variant') === 'primary' && b.closest('.dm-center'));
      /** @type {HTMLElement} */ (go.querySelector('button')).click();
      await waitFor(() => made.length, 15000, 'imported, and the model asked for');
      created.push(made[0]);
      const meta = await datasets.get(made[0]);
      assert.deepEqual(meta.model.place, { units: 'm', crs: 'EPSG:3011', swapped: false });
      // A model made of a drawing opens where it is drawn on (P-2884).
      maker.create = async (id) => ({ dataset: await datasets.get(id), storey: 'Plan 1', crs: null }); await shell.activate('hantera');
      assert.equal(await D.require('ui/bearbeta/drawing-model').make({ ui: D.require('ui/overlays'), shell, store: shell.store }, meta.id), meta.id); assert.equal(shell.store.get().mode, 'rita', 'opened in Rita');
      shell.store.set({ selectedId: meta.id });
      shell.activate('rita');
      const svg = await waitFor(() => root.querySelector('.dm-dxf-svg'), 10000, 'the drawing');
      const sheet = await waitFor(() => root.querySelector('[data-dxf-sheet]'), 3000, 'the sheets');
      assert.ok(root.querySelector('[data-dxf-model]'), 'Ny modell av ritningen');
      const paperGroup = svg.querySelector('[data-layout="Layout1"]'); const wall = svg.querySelector('[data-layer="Väggar"]');
      const home = svg.getAttribute('viewBox'); const state = () => [getComputedStyle(paperGroup).display !== 'none', getComputedStyle(wall).visibility !== 'hidden'];
      assert.deepEqual(state(), [false, true], 'the model first');
      const choose = (v) => { const e = sheet.querySelector('select'); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); };
      choose('1');
      assert.deepEqual(state(), [true, false], 'the layout alone');
      assert.ok(svg.getAttribute('viewBox') !== home, 'with its own extent');
      choose('');
      assert.deepEqual([state(), svg.getAttribute('viewBox')], [[false, true], home]);
      // Gör till kartlager: what stands in the way is said at the system, with the dialog open (G459), and the layer is shown on the map in Bearbeta (G460).
      const press = (el) => (el.querySelector('button') || el).click(); const dialog = () => document.querySelector('dialog[open] [data-dxf-geo-crs]'); const before = new Set(shell.store.get().datasets.map((d) => d.id));
      press(await waitFor(() => root.querySelector('[data-dxf-geo]'), 5000, 'Gör till kartlager')); const system = /** @type {any} */ (await waitFor(dialog, 10000, 'the dialog'));
      const pickCrs = (v) => { const e = system.querySelector('select'); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); };
      const make = () => press(Array.from(document.querySelectorAll('dialog[open] dm-button')).find((b) => b.getAttribute('variant') === 'primary'));
      pickCrs(''); make(); assert.equal(system.error, t('dxf.geo.err.crs')); pickCrs('3006'); assert.equal(system.error, ''); const unit = /** @type {any} */ (document.querySelector('dialog[open] [data-dxf-geo-unit]')); const pickUnit = (v) => { const e = unit.querySelector('select'); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); };
      pickUnit('km'); make(); assert.ok(dialog() === system && system.error.includes(t('dxf.geo.err.outside', { crs: '|' }).split('|')[1]), 'still open: ' + system.error);
      pickUnit('m'); assert.equal(system.error, ''); make(); const layer = await waitFor(() => shell.store.get().datasets.find((d) => !before.has(d.id)), 15000, 'the layer'); created.push(layer.id);
      await waitFor(() => shell.store.get().mode === 'bearbeta' && shell.store.get().selectedId === layer.id && root.querySelector('.dm-center .dm-map-view'), 15000, 'on the map in Bearbeta'); assert.ok(!root.querySelector('[data-rita-none]'));
      shell.store.set({ selectedId: meta.id }); shell.activate('rita'); await waitFor(() => root.querySelector('.dm-dxf-svg'), 10000, 'the drawing again');
      // To look at it in Bearbeta: the model is made where it is drawn (P-1068).
      shell.activate('bearbeta'); await waitFor(() => { const now = root.querySelector('.dm-dxf-svg'); return now && now !== svg && root.querySelector('[data-model-draw]'); }, 10000, 'the drawing to look at'); assert.ok(!root.querySelector('[data-dxf-model]'), 'a model of the drawing is made in Rita (P-1068)');
      return 'ok';
    } finally { maker.create = real; root.remove(); }
  }, 90000);

  test('dxf in: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => null);
    assert.ok(true);
    return 'ok';
  });
})();

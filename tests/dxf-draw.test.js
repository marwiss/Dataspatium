// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for DXF objects drawn as CAD draws them (data/dxf, data/dxf-more): objects in a plane seen from behind, texts that read
 * backwards, lines without an end, multilines with parts cut out, and what an insert asks for; and for drawings in binary form and in
 * the code pages of MS-DOS that are changed (data/dxf-file). Constructed files only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const dxf = D.require('data/dxf');
  const dxfFile = D.require('data/dxf-file');
  const more = D.require('data/dxf-more');
  const model = D.require('data/model');
  const t = D.require('ui/i18n').t;
  const col = (name) => model.DXF_COLUMNS.findIndex((c) => c.name === name);
  const file = (...list) => list.flat(Infinity).join('\r\n') + '\r\n';
  const section = (name, ...list) => [0, 'SECTION', 2, name, list, 0, 'ENDSEC'];
  const drawing = (entities, blocks = []) => file(blocks.length ? section('BLOCKS', blocks) : [], section('ENTITIES', entities), 0, 'EOF');
  const BACK = [210, 0, 220, 0, 230, -1];
  const near = (a, b, eps = 0.01) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= eps);
  /** An object's points as they are drawn, y up. */
  const drawn = (out, id) => { const g = new DOMParser().parseFromString(out.svg, 'image/svg+xml').querySelector(`[data-id="${id}"]`); return { g, points: Array.from(g ? g.querySelectorAll('path') : []).map((p) => (String(p.getAttribute('d')).match(/-?\d+(?:\.\d+)?/g) || []).map((v, i) => (i % 2 ? -Number(v) || 0 : Number(v)))) }; };

  test('dxf draw: objects in a mirrored plane lie where CAD draws them, in the table, the drawing, the underlay and in blocks', async (assert) => {
    const block = [0, 'BLOCK', 8, '0', 2, 'B', 70, 0, 10, 0, 20, 0, 30, 0, 0, 'LINE', 8, '0', 10, 1, 20, 0, 11, 2, 21, 0, 0, 'ENDBLK', 8, '0'];
    const source = drawing([
      [0, 'LWPOLYLINE', 8, 'A', 90, 3, 70, 1, 38, 5, 10, 1, 20, 0, 10, 3, 20, 0, 10, 3, 20, 1, BACK],
      [0, 'CIRCLE', 8, 'A', 10, 5, 20, 5, 30, 0, 40, 1, BACK],
      [0, 'ARC', 8, 'A', 10, 1, 20, 0, 40, 1, 50, 0, 51, 90, BACK],
      [0, 'SOLID', 8, 'A', 10, 0, 20, 0, 11, 1, 21, 0, 12, 0, 22, 1, 13, 1, 23, 1, BACK],
      [0, 'POLYLINE', 8, 'A', 66, 1, 70, 0, 30, 0, BACK], [0, 'VERTEX', 8, 'A', 10, 1, 20, 1], [0, 'VERTEX', 8, 'A', 10, 2, 20, 1], [0, 'SEQEND'],
      [0, 'INSERT', 8, 'A', 2, 'B', 10, 10, 20, 5, BACK],
      [0, 'HATCH', 8, 'A', 10, 0, 20, 0, 30, 0, BACK, 2, 'SOLID', 70, 1, 71, 0, 91, 1, 92, 3, 72, 0, 73, 1, 93, 3, 10, 0, 20, 0, 10, 4, 20, 0, 10, 4, 20, 2, 97, 0, 75, 0, 76, 1, 98, 0],
      // A quarter of an ellipse from its long axis, turned the other way round.
      [0, 'ELLIPSE', 8, 'A', 10, 0, 20, 0, 30, 0, 11, 2, 21, 0, 31, 0, BACK, 40, 0.5, 41, 0, 42, Math.PI / 2],
      // A line's points are the drawing's own whatever its direction says; so is a polyline in space.
      [0, 'LINE', 8, 'A', 10, 1, 20, 0, 11, 2, 21, 0, BACK],
      // A plane standing on the drawing: its x lies along the drawing's, its y goes up out of it.
      [0, 'LWPOLYLINE', 8, 'A', 90, 2, 70, 0, 38, -3, 10, 1, 20, 7, 10, 4, 20, 9, 210, 0, 220, -1, 230, 0],
    ], [block]);
    const out = await dxf.read(source);
    const at = (id) => [out.rows[id - 1][col('x')], out.rows[id - 1][col('y')]];
    assert.deepEqual([at(1), at(2), at(6)], [[-1, 0], [-5, 5], [-10, 5]]);
    assert.ok(near(drawn(out, 1).points[0], [-1, 0, -3, 0, -3, 1]), 'a polyline');
    const arc = drawn(out, 3).points[0];
    assert.ok(near(arc.slice(0, 2), [-2, 0]) && near(arc.slice(-2), [-1, 1]), 'an arc turns the other way: ' + arc.slice(0, 2) + ' to ' + arc.slice(-2));
    assert.ok(near(drawn(out, 4).points[0], [0, 0, -1, 0, -1, 1, 0, 1]), 'a filled face');
    assert.ok(near(drawn(out, 5).points[0], [-1, 1, -2, 1]), 'an old polyline');
    assert.ok(near(drawn(out, 6).points[0], [-11, 5, -12, 5]), 'a mirrored block');
    assert.ok(near(drawn(out, 7).points[0], [0, 0, -4, 0, -4, 2]), 'a hatch');
    const oval = drawn(out, 8).points[0];
    assert.ok(near(oval.slice(0, 2), [0, -1]) && near(oval.slice(-2), [2, 0]), 'an ellipse: ' + oval.slice(0, 2) + ' to ' + oval.slice(-2));
    assert.ok(near(drawn(out, 9).points[0], [1, 0, 2, 0]), 'a line');
    assert.ok(near(drawn(out, 10).points[0], [1, 3, 4, 3]), 'a standing plane seen from its edge');
    const lines = (await dxf.lines(source)).lines;
    assert.ok(near(lines[0], [-1, 0, -3, 0, -3, 1, -1, 0]), 'and the underlay');
    return 'ok';
  }, 60000);

  test('dxf draw: texts in mirrored blocks and planes read as CAD shows them, a text turned by its direction is turned, and the columns AutoCAD adds do not move it', async (assert) => {
    const text = (...rest) => [0, 'TEXT', 8, 'T', 10, 1, 20, 2, 40, 1, 1, 'Hej', rest];
    // An underlay in a plan has the texts too (P-2884): a line each, placed, turned and scaled with the drawing.
    const under = await dxf.lines(drawing([text(), text(50, 90), [0, 'MTEXT', 8, 'T', 10, 3, 20, 4, 30, 0, 40, 1, 71, 2, 1, 'Kök\\P12 m2']]));
    assert.deepEqual(under.texts.map((x) => [x.text, x.at.map((v) => Math.round(v * 10) / 10), x.size, Math.round(x.turn), x.share]), [['Hej', [1, 2], 1, 0, 0], ['Hej', [1, 2], 1, 90, 0], ['Kök', [3, 3.3], 1, 0, 0.5], ['12 m2', [3, 2.1], 1, 0, 0.5]]);
    const laid = await D.ensure(['bearbeta'], () => { const u = D.require('data/underlays'); return u.geometryOf(u.normalize({ dataset: 'x', kind: 'dxf', storey: 'Plan 1', origin: [10, 20], units: 'mm', rotation: 90 }), { kind: 'dxf', lines: [], texts: under.texts }).texts; });
    assert.ok(near(laid[0].at, [9.998, 20.001], 1e-6) && Math.abs(laid[0].size - 0.001) < 1e-9 && Math.round(laid[0].turn) === 90 && Math.abs(Math.round(laid[1].turn)) === 180, JSON.stringify(laid));
    const block = [0, 'BLOCK', 8, '0', 2, 'B', 70, 0, 10, 0, 20, 0, 30, 0, [0, 'TEXT', 8, '0', 10, 1, 20, 0, 40, 1, 1, 'dörr'],
      [0, 'ATTDEF', 8, '0', 10, 1, 20, 0, 40, 1, 1, 'fråga', 2, 'NR', 3, '', 70, 0], [0, 'ATTDEF', 8, '0', 10, 1, 20, 0, 40, 1, 1, 'fast', 2, 'NR', 3, '', 70, 2], 0, 'ENDBLK', 8, '0'];
    const out = await dxf.read(drawing([text(), text(BACK), text(71, 2, BACK), text(71, 6), [0, 'INSERT', 8, 'T', 2, 'B', 10, 10, 20, 0, 41, -1],
      [0, 'MTEXT', 8, 'T', 10, 3, 20, 4, 30, 0, 40, 1, 71, 1, 1, 'Kol', 11, 0, 21, 1, 31, 0, 101, 'Embedded Object', 70, 1, 10, 1, 20, 0, 30, 0, 11, 3, 21, 4, 31, 0],
      [0, 'ATTDEF', 8, 'T', 10, 1, 20, 0, 40, 1, 1, 'fråga', 2, 'NR', 3, '', 70, 0],
      [0, 'INSERT', 8, 'T', 66, 1, 2, 'B', 10, 0, 20, 0], [0, 'ATTRIB', 8, 'T', 10, 3, 20, 3, 30, 0, 40, 1, 1, 'Rum 1', 2, 'NR', 70, 0, BACK], [0, 'SEQEND']], [block]));
    const texts = (id) => Array.from(drawn(out, id).g.querySelectorAll('text')); const turn = (id) => texts(id).map((x) => x.getAttribute('transform'));
    assert.deepEqual(turn(1), [null], 'a plain text as before');
    assert.deepEqual(turn(2), ['matrix(-1 0 0 1 -1 -2)'], 'seen from behind it reads backwards');
    assert.deepEqual(turn(3), ['matrix(1 0 0 1 -1 -2)'], 'and written backwards it reads right again');
    assert.ok(/^rotate\(-180 /.test(String(turn(4)[0])), 'backwards and upside down is half a turn: ' + turn(4));
    assert.deepEqual([texts(5).map((x) => x.textContent), turn(5)[0]], [['dörr', 'fast'], 'matrix(-1 0 0 1 9 0)'], 'a mirrored block, with its constant and without its question');
    assert.deepEqual([out.rows[5][col('x')], out.rows[5][col('y')], turn(6)], [3, 4, ['rotate(-90 3 -4)']]);
    assert.deepEqual(texts(7).map((x) => x.textContent), ['NR'], 'a question in the drawing itself shows its name');
    assert.deepEqual([out.rows[8][col('typ')], out.rows[8][col('text')], out.rows[8][col('x')], turn(9)], ['ATTRIB', 'Rum 1', -3, ['matrix(-1 0 0 1 -3 -3)']]);
    const kept = (svg) => (String(model.cleanDrawing(svg)).match(/matrix\(/g) || []).length;
    assert.equal(kept(out.svg), 5, 'the view keeps how they are turned');
    assert.equal(kept(out.svg.replace('matrix(-1 0 0 1 -1 -2)', 'matrix(1 0 0 1 url(x) 0)')), 4, 'when it is numbers and nothing else');
    return 'ok';
  }, 60000);

  test('dxf draw: an MTEXT hangs on its place by its attachment point, a leader has its arrowhead, and what lies on a frozen layer in a block does not show', async (assert) => {
    const mtext = (ap, ...rest) => [0, 'MTEXT', 8, 'T', 10, 0, 20, 0, 30, 0, 40, 10, ap ? [71, ap] : [], rest, 1, 'Ett\\Pnio'];
    const layer = (name, flags, color) => [0, 'LAYER', 2, name, 70, flags, 62, color, 6, 'CONTINUOUS'];
    const line = (name, y) => [0, 'LINE', 8, name, 10, 0, 20, y, 11, 3, 21, y];
    const leader = (style, ...rest) => [0, 'LEADER', 8, 'T', 3, style, 71, 1, rest, 10, 0, 20, 0, 30, 0, 10, 30, 20, 0, 30, 0, 10, 40, 20, 5, 30, 0];
    const tables = section('TABLES', [0, 'TABLE', 2, 'LAYER', 70, 4, layer('T', 0, 7), layer('F', 1, 7), layer('N', 2, 7), layer('OFF', 0, -7), 0, 'ENDTAB'],
      [0, 'TABLE', 2, 'DIMSTYLE', 70, 2, [0, 'DIMSTYLE', 105, '20', 2, 'S', 70, 0, 40, 2, 41, 3], [0, 'DIMSTYLE', 105, '21', 2, 'NOLL', 70, 0, 41, 3, 341, 'A1'], 0, 'ENDTAB'],
      [0, 'TABLE', 2, 'BLOCK_RECORD', 70, 1, [0, 'BLOCK_RECORD', 5, 'A1', 2, '_None'], 0, 'ENDTAB']);
    const blocks = section('BLOCKS', [0, 'BLOCK', 8, '0', 2, 'B', 70, 0, 10, 0, 20, 0, 30, 0, line('T', 0), line('F', 1), line('N', 2), line('OFF', 3), line('0', 4), 0, 'ENDBLK', 8, '0']);
    const file2 = file(tables, blocks, section('ENTITIES', mtext(1), mtext(5), mtext(9), mtext(0), mtext(3, BACK), leader('S'), leader('NOLL'), leader('S', 71, 0), leader('okänd'),
      [0, 'LEADER', 8, 'T', 3, 'S', 71, 1, 10, 0, 20, 0, 10, 5, 20, 0], [0, 'INSERT', 8, 'T', 2, 'B', 10, 0, 20, 0], line('F', 9)), 0, 'EOF');
    const out = await dxf.read(file2);
    const texts = (id) => Array.from(drawn(out, id).g.querySelectorAll('text')).map((x) => [Number(x.getAttribute('y')), x.getAttribute('text-anchor')]);
    assert.deepEqual([texts(1), texts(2), texts(3), texts(4)], [[[7, null], [19, null]], [[-2.5, 'middle'], [9.5, 'middle']], [[-12, 'end'], [0, 'end']], [[7, null], [19, null]]], 'from the top, about the middle, and up from the bottom');
    assert.deepEqual(texts(5).map((x) => x[1]), ['end', 'end'], 'also seen from behind');
    assert.equal((String(model.cleanDrawing(out.svg)).match(/text-anchor="/g) || []).length, 6);
    // The leaders stand after the objects the library reads itself.
    const leaders = out.rows.filter((r) => r[col('typ')] === 'LEADER');
    const heads = leaders.map((r) => Array.from(drawn(out, r[0]).g.querySelectorAll('path[fill-rule]')).map((p) => (String(p.getAttribute('d')).match(/-?\d+(?:\.\d+)?/g) || []).map(Number)));
    assert.deepEqual(heads.map((l) => l.length), [1, 0, 0, 1, 0], 'one of the style, none by the style, none by the leader, one by its length, none on a short piece');
    assert.ok(near(heads[0][0], [0, 0, 6, -1, 6, 1]), 'the size of the style times its scale: ' + heads[0][0]);
    assert.ok(leaders.slice(0, 4).every((r) => r[col('langd')] === leaders[1][col('langd')] && r[col('area')] === null), 'and it measures nothing');
    const insert = out.rows.find((r) => r[col('typ')] === 'INSERT');
    assert.equal(insert[col('langd')], 9, 'the three lines that show');
    assert.deepEqual(Array.from(drawn(out, insert[0]).g.querySelectorAll('g[data-layer]')).map((g) => [g.getAttribute('data-layer'), g.getAttribute('display')]), [['F', 'none'], ['OFF', 'none']]);
    assert.equal(out.summary.layers.find((l) => l.name === 'F').visible, false);
    const under = (await dxf.lines(file2)).lines.filter((l) => l.length === 4 && l[2] === 3);
    assert.deepEqual(under.map((l) => l[1]), [0, 2, 4], 'an underlay has only what shows');
    return 'ok';
  }, 60000);

  test('dxf draw: construction lines go across the drawing without widening it, also from a block, and are neither parts nor places', async (assert) => {
    const line = [0, 'LINE', 8, 'A', 10, 0, 20, 0, 11, 10, 21, 10];
    const block = [0, 'BLOCK', 8, '0', 2, 'B', 70, 0, 10, 0, 20, 0, 30, 0, 0, 'XLINE', 8, '0', 10, 0, 20, 0, 30, 0, 11, 1, 21, 0, 31, 0, 0, 'ENDBLK', 8, '0'];
    const source = drawing([line, [0, 'XLINE', 8, 'H', 10, 5, 20, 5, 30, 0, 11, 1, 21, 0, 31, 0], [0, 'RAY', 8, 'H', 10, 5, 20, 5, 30, 0, 11, 0, 21, 1, 31, 0], [0, 'RAY', 8, 'H', 10, 900, 20, 5, 11, 1, 21, 0],
      [0, 'XLINE', 8, 'H', 10, 5, 20, 5, 11, 0, 21, 0], [0, 'XLINE', 8, 'H'], [0, 'INSERT', 8, 'A', 2, 'B', 10, 0, 20, 2, 50, 90]], [block]);
    const out = await dxf.read(source);
    assert.deepEqual(out.rows.map((r) => r[1]), ['LINE', 'INSERT', 'XLINE', 'RAY', 'RAY', 'XLINE', 'XLINE'], 'after the objects read before');
    assert.deepEqual([out.summary.bounds, out.summary.unread], [[0, 0, 10, 10], []]);
    assert.ok(near(drawn(out, 3).points[0], [-0.2, 5, 10.2, 5]), 'both ways to the edge: ' + drawn(out, 3).points[0]);
    assert.ok(near(drawn(out, 4).points[0], [5, 5, 5, 10.2]), 'a ray one way');
    assert.deepEqual(drawn(out, 5).points, [], 'one that never meets the drawing');
    assert.ok(near(drawn(out, 2).points[0], [0, -0.2, 0, 10.2]), 'in a block, turned with it');
    assert.ok(!/data-endless|NaN/.test(out.svg));
    assert.equal(out.rows[2][col('langd')], null, 'it has no length');
    const alone = await dxf.read(drawing([[0, 'XLINE', 8, 'H', 10, 500, 20, 5, 11, 0, 21, 1]]));
    assert.ok(alone.summary.bounds[0] < 500 && alone.summary.bounds[2] > 500 && drawn(alone, 1).points.length === 1, 'alone in a drawing it is seen');
    assert.equal((await dxf.lines(source)).lines.length, 4, 'an underlay has the line and the three that cross it');
    return 'ok';
  }, 60000);

  test('dxf draw: a multiline with openings is drawn in pieces, closed ones too', async (assert) => {
    const vertex = (x, y, dx, dy, mx, my, cuts) => [11, x, 21, y, 31, 0, 12, dx, 22, dy, 32, 0, 13, mx, 23, my, 33, 0, [0.5, -0.5].map((off) => [74, 1 + cuts.length, 41, off, cuts.map((c) => [41, c]), 75, 0])];
    const out = await dxf.read(drawing([[0, 'MLINE', 8, 'V', 2, 'STANDARD', 40, 1, 70, 0, 71, 1, 72, 2, 73, 2, 10, 0, 20, 0, 30, 0, vertex(0, 0, 1, 0, 0, 1, [0, 3, 4]), vertex(10, 0, 1, 0, 0, 1, [0])]]));
    assert.deepEqual(drawn(out, 1).points, [[0, 0.5, 3, 0.5], [4, 0.5, 10, 0.5], [0, -0.5, 3, -0.5], [4, -0.5, 10, -0.5]]);
    assert.equal(out.rows[0][col('langd')], 18);
    return 'ok';
  }, 60000);

  // ---- P-654 binary files and code pages changed ---------------------------------------------------------------------------
  /** The pairs of a text form as a binary file; a character is a byte. */
  function binary(ascii, old = false) {
    const parts = ascii.split('\r\n'); const out = Array.from('AutoCAD Binary DXF\r\n\x1a\0', (c) => c.charCodeAt(0));
    const add = (size, put) => { const b = new ArrayBuffer(size); put(new DataView(b)); out.push(...new Uint8Array(b)); };
    for (let i = 0; i + 1 < parts.length; i += 2) {
      const code = Number(parts[i]); const v = parts[i + 1]; const form = more.formOf(code);
      if (!old) add(2, (d) => d.setInt16(0, code, true)); else if (code > 254) { out.push(255); add(2, (d) => d.setInt16(0, code, true)); } else out.push(code);
      if (form === 'double') add(8, (d) => d.setFloat64(0, Number(v), true)); else if (form === 'int16') add(2, (d) => d.setInt16(0, Number(v), true)); else if (form === 'int32') add(4, (d) => d.setInt32(0, Number(v), true));
      else if (form === 'chunk') { out.push(v.length / 2); for (let k = 0; k < v.length; k += 2) out.push(parseInt(v.slice(k, k + 2), 16)); } else out.push(...Array.from(v, (c) => c.charCodeAt(0)), 0);
    }
    return new Uint8Array(out);
  }
  const DOS = { å: '\x86', ä: '\x84', ö: '\x94', Å: '\x8f', Ä: '\x8e', Ö: '\x99' };
  const old = (page) => file(section('HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$DWGCODEPAGE', 3, page), section('TABLES', 0, 'TABLE', 2, 'LAYER', 70, 1, 0, 'LAYER', 2, 'Väggar', 70, 0, 62, 3, 6, 'CONTINUOUS', 0, 'ENDTAB'),
    section('ENTITIES', 0, 'LINE', 8, '0', 10, 0.1, 20, 0, 11, 1, 21, 0, 0, 'TEXT', 8, 'Väggar', 10, 1, 20, 2, 40, 1, 1, 'Kök'), 0, 'EOF').replace(/[åäöÅÄÖ]/g, (c) => DOS[c]);
  const latin = (b) => { let s = ''; for (const v of b) s += String.fromCharCode(v); return s; };
  const bytesOf = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));

  test('dxf draw: a binary drawing is changed and stays binary, with every value nobody touched byte for byte', async (assert) => {
    const obj = (kind, handle, sub, ...rest) => [0, kind, 5, handle, 330, '1F', 100, 'AcDbEntity', 8, '0', 100, sub, rest];
    const ascii = file(section('HEADER', 9, '$ACADVER', 1, 'AC1015', 9, '$DWGCODEPAGE', 3, 'ANSI_1252', 9, '$HANDSEED', 5, '100'),
      section('TABLES', 0, 'TABLE', 2, 'LAYER', 5, '2', 70, 1, 0, 'LAYER', 5, '10', 2, '0', 70, 0, 62, 7, 6, 'Continuous', 0, 'ENDTAB'),
      section('ENTITIES', obj('LINE', '30', 'AcDbLine', 10, 0.1, 20, 0, 11, 4, 21, 1 / 3, 1001, 'APP', 1071, 70000, 1004, 'DEADBEEF'), obj('ACAD_PROXY_ENTITY', '31', 'AcDbProxyEntity', 90, 498, 310, 'CAFE'), obj('TEXT', '32', 'AcDbText', 10, 1, 20, 1, 40, 0.25, 1, 'Kök'), obj('CIRCLE', '33', 'AcDbCircle', 10, -5, 20, 5, 40, 1)), 0, 'EOF');
    const bytes = binary(ascii);
    assert.equal(latin((await dxfFile.edit(bytes, [])).bytes), latin(bytes), 'no change, the same bytes');
    const ops = [{ op: 'move', ids: [1], dx: 10, dy: 0 }, { op: 'copy', ids: [3], dx: 1, dy: 1 }, { op: 'layer', ids: [3], layer: 'Väggar' }, { op: 'text', ids: [2], text: 'Öl' }, { op: 'add', type: 'POLYLINE', closed: true, points: [[0, 0], [2, 0], [2, 1]] }];
    const got = await dxfFile.edit(bytes, ops); const same = await dxfFile.edit(bytesOf(ascii), ops);
    assert.ok(more.isBinary(got.bytes));
    assert.deepEqual([got.from, got.kept], [same.from, 1]);
    const [a, b] = [await dxf.read(got.bytes), await dxf.read(same.bytes)];
    assert.deepEqual([a.rows, a.svg], [b.rows, b.svg], 'the same drawing as when the text form is changed');
    assert.deepEqual(a.rows.map((r) => [r[1], r[2], r[6]]), [['LINE', '0', null], ['TEXT', '0', 'Öl'], ['CIRCLE', 'Väggar', null], ['CIRCLE', '0', null], ['LWPOLYLINE', '0', null]]);
    assert.ok(latin(got.bytes).includes('\xde\xad\xbe\xef') && latin(got.bytes).includes('\x36\x01\x02\xca\xfe'), 'what the reader does not know follows');
    const gone = await dxfFile.edit(got.bytes, [{ op: 'delete', ids: [2, 4, 5] }]);
    assert.deepEqual((await dxf.read(gone.bytes)).rows.map((r) => r[1]), ['LINE', 'CIRCLE']);
    // One cut short anywhere, or with a code nobody knows, is refused in no time.
    for (const cut of [bytes.slice(0, 24), bytes.slice(0, bytes.length - 3), bytes.slice(0, 300), Uint8Array.from([...bytes.slice(0, 22), 0xff, 0x7f, 1, 2, 3, 4, 5, 6])]) {
      let message = '';
      try { await dxfFile.edit(cut, []); } catch (err) { message = err.message; }
      assert.equal(message, t('dxf.err.binary'));
    }
    return 'ok';
  }, 60000);

  test('dxf draw: å, ä and ö in layers and texts hold when a drawing in a code page of MS-DOS is changed, in text form and binary', async (assert) => {
    for (const page of ['dos850', 'dos437', 'DOS865']) {
      for (const bytes of [bytesOf(old(page)), binary(old(page), true)]) {
        const got = await dxfFile.edit(bytes, [{ op: 'layer', ids: [1], layer: 'väggar' }, { op: 'layer', ids: [2], layer: 'Dörrar' }, { op: 'text', ids: [2], text: 'Öl € å' }]);
        const read = await dxf.read(got.bytes);
        assert.deepEqual(read.rows.map((r) => [r[col('lager')], r[col('farg')], r[col('text')]]), [['Väggar', '#00ff00', null], ['Dörrar', '#ffffff', 'Öl € å']], page + ': the layer there is, and a new one');
        const s = latin(got.bytes);
        assert.ok(s.includes('D\x94rrar') && s.includes('\x99l \\U+20AC \x86'), 'written in the page\'s own letters');
        assert.equal((s.match(/V\x84ggar/g) || []).length, 2, 'the layer\'s name as it was, in its record and on the line');
      }
    }
    return 'ok';
  }, 90000);
})();

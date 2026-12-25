// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * DXF drawings changed and saved (P-453, P-454, decision F631 a): what the reader does not know follows byte for byte (data/dxf-file), the
 * operations on objects of every kind, a dataset's new version with undo (data/dxf-ops), a drawing from an untrusted source, code
 * pages, and the inspector's forms with *Rita* in Bearbeta (ui/bearbeta/dxf-edit). Own test data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const dxf = D.require('data/dxf');
  const dxfFile = D.require('data/dxf-file');
  const model = D.require('data/model');
  const imports = D.require('io/import');
  const datasets = D.require('data/datasets');
  const t = D.require('ui/i18n').t;
  const created = [];
  const col = (name) => model.DXF_COLUMNS.findIndex((c) => c.name === name);
  const encode = (s) => new TextEncoder().encode(s);
  const text = (b) => new TextDecoder().decode(b);
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
  const file = (...rows) => rows.flat(9).map(String).join('\r\n') + '\r\n';
  const change = (id, ops, words) => D.ensure(['recipes'], () => D.require('data/dxf-ops').change(id, ops, words));
  const refusal = async (fn) => { try { await fn(); } catch (err) { return err.message; } return ''; };
  async function waitFor(fn, ms = 5000, label = 'condition') { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 50)); } }

  /** A drawing of AutoCAD 2000's form: handles, owners, a dimension with its block, and objects the reader does not know. */
  function drawing(version = 'AC1015') {
    const obj = (kind, handle, sub, ...rest) => ['  0', kind, '  5', handle, '330', '1F', '100', 'AcDbEntity', '  8', '0', '100', sub, ...rest];
    return file('999', 'a comment  with blanks ', '  0', 'SECTION', '  2', 'HEADER', '  9', '$ACADVER', '  1', version, '  9', '$HANDSEED', '  5', '100', '  9', '$INSUNITS', ' 70', '     6', '  0', 'ENDSEC',
      ['  0', 'SECTION', '  2', 'TABLES', '  0', 'TABLE', '  2', 'LAYER', '  5', '2', '330', '0', '100', 'AcDbSymbolTable', ' 70', '1',
        '  0', 'LAYER', '  5', '10', '102', '{ACAD_XDICTIONARY', '360', '99', '102', '}', '330', '2', '100', 'AcDbSymbolTableRecord', '100', 'AcDbLayerTableRecord', '  2', '0', ' 70', '0', ' 62', '7', '  6', 'Continuous', '  0', 'ENDTAB',
        '  0', 'TABLE', '  2', 'BLOCK_RECORD', '  5', '1', ' 70', '1', '  0', 'BLOCK_RECORD', '  5', '1F', '  2', '*Model_Space', '  0', 'ENDTAB', '  0', 'ENDSEC'],
      ['  0', 'SECTION', '  2', 'BLOCKS', '  0', 'BLOCK', '  5', '20', '  8', '0', '  2', '*D1', ' 70', '1', ' 10', '0', ' 20', '0', '  3', '*D1',
        obj('LINE', '21', 'AcDbLine', ' 10', '0', ' 20', '-1', ' 11', '4', ' 21', '-1'), '  0', 'ENDBLK', '  5', '22', '  0', 'ENDSEC'],
      ['  0', 'SECTION', '  2', 'ENTITIES',
        obj('LINE', '30', 'AcDbLine', ' 10', '0.0', ' 20', '0.0', ' 30', '0.0', ' 11', '4.000', ' 21', '0.0', ' 31', '0.0', '1001', 'SOMEAPP', '1010', '1.5', '1020', '2.5', '1030', '0'),
        obj('LEADER', '31', 'AcDbLeader', '  3', 'STANDARD', ' 76', '2', ' 10', '1', ' 20', '1', ' 10', '2', ' 20', '2'),
        obj('ACAD_PROXY_ENTITY', '32', 'AcDbProxyEntity', ' 90', '498', '310', 'DEADBEEF'),
        obj('LWPOLYLINE', '33', 'AcDbPolyline', ' 90', '3', ' 70', '1', ' 10', '0', ' 20', '0', ' 91', '1', ' 10', '2', ' 20', '0', ' 42', '1.0', ' 91', '2', ' 10', '2', ' 20', '2', ' 91', '3'),
        obj('DIMENSION', '34', 'AcDbDimension', '  2', '*D1', ' 10', '4', ' 20', '-1', ' 11', '2', ' 21', '-1', ' 70', '0', '  1', '', ' 13', '0', ' 23', '0', ' 14', '4', ' 24', '0'),
        obj('TEXT', '35', 'AcDbText', ' 10', '1', ' 20', '1', ' 40', '0.25', '  1', 'K\\U+00F6k', '100', 'AcDbText'),
        obj('MTEXT', '36', 'AcDbMText', ' 10', '3', ' 20', '3', ' 40', '0.2', ' 71', '1', '  1', '{\\fArial;Rad 1}\\PRad \\{2\\}', ' 11', '1', ' 21', '0'),
        obj('HATCH', '37', 'AcDbHatch', ' 10', '0', ' 20', '0', ' 30', '0', '  2', 'SOLID', ' 70', '1', ' 71', '1', ' 91', '1', ' 92', '1', ' 93', '3', ' 72', '1', ' 10', '0', ' 20', '0', ' 11', '1', ' 21', '0', ' 72', '1', ' 10', '1', ' 20', '0', ' 11', '1', ' 21', '1', ' 72', '1', ' 10', '1', ' 20', '1', ' 11', '0', ' 21', '0', ' 97', '1', '330', '33', ' 75', '0', ' 76', '1', ' 98', '1', ' 10', '0.5', ' 20', '0.2'),
        obj('CIRCLE', '38', 'AcDbCircle', ' 10', '-5', ' 20', '5', ' 40', '1', '210', '0', '220', '0', '230', '-1'),
        '  0', 'ENDSEC'],
      ['  0', 'SECTION', '  2', 'OBJECTS', '  0', 'DICTIONARY', '  5', 'C', '  3', 'ACAD_GROUP', '350', 'D', '  0', 'ENDSEC', '  0', 'EOF']);
  }

  test('dxf-edit: a drawing saved without a change is the same file, and what the reader does not know follows each change byte for byte', async (assert) => {
    const bytes = encode(drawing());
    assert.ok(same((await dxfFile.edit(bytes, [])).bytes, bytes), 'no change, the same bytes');
    const kinds = dxfFile.kindsOf(bytes);
    assert.deepEqual(kinds.rows, ['LINE', 'LWPOLYLINE', 'DIMENSION', 'TEXT', 'MTEXT', 'HATCH', 'CIRCLE']);
    assert.deepEqual(kinds.other, { LEADER: 1, ACAD_PROXY_ENTITY: 1 });
    const read = await dxf.read(dxfFile.decode(bytes));
    assert.deepEqual(read.rows.map((r) => r[1]), kinds.rows.concat(['LEADER']), 'the reader and the editor see the same objects, and the reader the leader after them');
    assert.deepEqual(read.summary.unread.map((x) => x.name), ['ACAD_PROXY_ENTITY'], 'and the reader names what it does not know');
    // A line moved: its two points are the only lines of the file that differ.
    const moved = await dxfFile.edit(bytes, [{ op: 'move', ids: [1], dx: 10, dy: -2.5 }]);
    const a = text(bytes).split('\r\n'); const b = text(moved.bytes).split('\r\n');
    assert.equal(a.length, b.length);
    assert.deepEqual(a.map((v, i) => [v, b[i]]).filter((x) => x[0] !== x[1]), [['0.0', '10'], ['0.0', '-2.5'], ['4.000', '14'], ['0.0', '-2.5']], 'another program\'s own data, the heights and every other line are as they were');
    // A line removed: the file without its lines.
    const start = a.indexOf('LINE', a.indexOf('ENTITIES')) - 1; const end = a.indexOf('LEADER') - 1;
    assert.equal(text((await dxfFile.edit(bytes, [{ op: 'delete', ids: [1] }])).bytes), a.slice(0, start).concat(a.slice(end)).join('\r\n'));
    return 'ok';
  });

  test('dxf-edit: every kind is moved as it is drawn, there and back; copies get their own ids; layers and texts are written as the file\'s version has them', async (assert) => {
    const bytes = encode(drawing());
    const all = [1, 2, 3, 4, 5, 6, 7];
    const before = await dxf.read(dxfFile.decode(bytes));
    assert.ok(before.rows[1][col('langd')] > 4 + Math.PI, 'a polyline whose points are numbered (91) has all its points: ' + before.rows[1][col('langd')]);
    const there = await dxfFile.edit(bytes, [{ op: 'move', ids: all, dx: 100, dy: 50 }]);
    const after = await dxf.read(dxfFile.decode(there.bytes));
    const sizes = (r) => r.rows.map((x) => [x[col('langd')], x[col('area')], x[col('text')]]);
    assert.deepEqual(sizes(after), sizes(before), 'the same sizes and texts');
    assert.deepEqual([before.rows[6][col('x')], after.rows[6][col('x')]], [5, 105], 'a mirrored circle lies and moves as it is drawn, the other way in its own plane');
    assert.ok(text(there.bytes).includes('\r\n 10\r\n-105\r\n'), 'as the file writes it');
    assert.ok(text(there.bytes).includes('\r\n 10\r\n100\r\n 20\r\n49\r\n 11\r\n104\r\n 21\r\n49\r\n'), 'the dimension\'s picture moved with it');
    const back = await dxfFile.edit(there.bytes, [{ op: 'move', ids: all, dx: -100, dy: -50 }]);
    assert.equal((await dxf.read(dxfFile.decode(back.bytes))).svg, before.svg, 'and back again');
    const got = await dxfFile.edit(bytes, [{ op: 'copy', ids: [1, 6], dx: 0, dy: 10 }, { op: 'layer', ids: [1], layer: 'Väggar/nya' }, { op: 'text', ids: [4], text: 'Ändrad\ntext' }, { op: 'text', ids: [5], text: 'Å {x} \\ y\n' + 'ö'.repeat(300) }]);
    assert.deepEqual(got.from, [1, 2, 3, 4, 5, 6, 7, 0, 0]); assert.equal(got.kept, 2);
    const s = text(got.bytes);
    assert.ok(/^[\x00-\x7f]*$/.test(s), 'before AutoCAD 2007 the file is plain ASCII');
    assert.ok(s.includes('\r\nV\\U+00E4ggar_nya\r\n'), 'a sign that no layer may have is left out of its name');
    assert.ok(s.includes('\r\n  9\r\n$HANDSEED\r\n  5\r\n104\r\n'), 'the next free id is raised past the layer and the two copies');
    assert.equal((s.match(/\r\nLAYER\r\n {2}5\r\n/g) || []).length, 3, 'the table, the first layer and the new one');
    assert.equal((s.match(/ACAD_XDICTIONARY/g) || []).length, 1, 'the new layer without the first one\'s own dictionary');
    const again = await dxf.read(s);
    assert.equal(again.rows[0][col('lager')], 'Väggar_nya'); assert.equal(again.rows[3][col('text')], 'Ändrad text');
    assert.equal(again.rows[4][col('text')], 'Å {x} \\ y\n' + 'ö'.repeat(300), 'a long text in several groups, its signs as they are');
    const utf = text((await dxfFile.edit(encode(drawing('AC1027')), [{ op: 'text', ids: [4], text: 'Kök å' }])).bytes);
    assert.ok(utf.includes('\r\nKök å\r\n'), 'from AutoCAD 2007 text is UTF-8');
    for (const [ops, key] of [[[{ op: 'copy', ids: [3], dx: 1, dy: 0 }], 'dimension'], [[{ op: 'text', ids: [1], text: 'x' }], 'kind'], [[{ op: 'move', ids: [99], dx: 1, dy: 1 }], 'object'], [[{ op: 'move', ids: [1], dx: 'x', dy: 1 }], 'number'], [[{ op: 'layer', ids: [1], layer: ' ' }], 'layer']]) {
      assert.equal(await refusal(() => dxfFile.edit(bytes, ops)), t('dxf.err.' + key));
    }
    return 'ok';
  });

  test('dxf-edit: new objects are read back, in a drawing with ids and in one of release 12 without', async (assert) => {
    const ops = [{ op: 'add', type: 'LINE', points: [[0, 0], [3, 4]], layer: 'Nytt' }, { op: 'add', type: 'POLYLINE', closed: true, points: [[0, 0], [2, 0], [2, 1]] }, { op: 'add', type: 'CIRCLE', points: [[1, 1]], radius: 2 }, { op: 'add', type: 'TEXT', points: [[1, 2]], height: 0.5, text: 'Ny % å' }];
    for (const [name, source, poly] of [['2000', drawing(), 'LWPOLYLINE'], ['12', D.require('tests/fixtures/ifc').dxfText(), 'POLYLINE']]) {
      const got = await dxfFile.edit(encode(source), ops);
      const read = await dxf.read(dxfFile.decode(got.bytes)); const rows = read.rows.slice(0, read.rows.length - read.extra).slice(-4);
      assert.deepEqual(rows.map((r) => r[1]), ['LINE', poly, 'CIRCLE', 'TEXT'], name);
      assert.equal(rows[0][col('langd')], 5); assert.equal(rows[0][col('lager')], 'Nytt'); assert.equal(rows[1][col('area')], 1); assert.equal(rows[3][col('text')], 'Ny % å');
    }
    return 'ok';
  });

  test('dxf-edit: a hostile or broken drawing is read or refused in bounded time: counts, blocks in blocks, a polyline without an end, binary', async (assert) => {
    const start = performance.now();
    const line = ['0', 'LINE', '8', '0', '10', '0', '20', '0', '11', '1', '21', '0'];
    const huge = '999999999999';
    let out = await dxf.read(file('0', 'SECTION', '2', 'ENTITIES', ['0', 'LWPOLYLINE', '8', '0', '90', huge, '70', '0', '10', '0', '20', '0', '10', '1', '20', '0'], ['0', 'LWPOLYLINE', '8', '0', '90', '0'],
      ['0', 'HATCH', '8', '0', '70', '1', '91', huge, '92', '3', '72', '0', '73', '1', '93', huge, '10', '0', '20', '0'], ['0', 'HATCH', '8', '0', '91', huge, '92', '1', '93', huge, '72', '4', '94', '3', '95', huge, '96', huge],
      ['0', 'SPLINE', '8', '0', '71', '99999999', '73', huge, '40', '0', '10', '0', '20', '0', '10', '1', '20', '1'], ['0', 'POLYLINE', '8', '0', '66', '1', '70', '0', '0', 'VERTEX', '8', '0', '10', '0', '20', '0'], line, '0', 'ENDSEC', '0', 'EOF'));
    assert.equal(out.rows.length, 7, 'every object of its own, whatever its counts say');
    // Eight insertions of the block below in each of twelve: 8^11 lines, had they all been drawn.
    const block = (i) => ['0', 'BLOCK', '2', 'B' + i, '10', '0', '20', '0', i ? Array.from({ length: 8 }, () => ['0', 'INSERT', '8', '0', '2', 'B' + (i - 1), '10', '1', '20', '0']) : line, '0', 'ENDBLK'];
    out = await dxf.read(file('0', 'SECTION', '2', 'BLOCKS', Array.from({ length: 12 }, (_x, i) => block(i)), '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', '0', 'INSERT', '8', '0', '2', 'B11', '10', '0', '20', '0', '0', 'ENDSEC', '0', 'EOF'));
    assert.ok(out.summary.cut, 'what the blocks multiply to is cut'); assert.equal(out.rows.length, 1);
    const sly = 'x\r\n  0\r\nLINE\r\n  8\r\n0';
    const kept = await dxfFile.edit(encode(drawing()), [{ op: 'text', ids: [4, 5], text: sly }, { op: 'layer', ids: [1], layer: sly }]);
    assert.equal(dxfFile.kindsOf(kept.bytes).rows.length, 7, 'a text or a layer name adds no object to the file');
    assert.equal(await refusal(() => dxfFile.edit(encode('AutoCAD Binary DXF\r\n\u001a\u0000xx'), [])), t('dxf.err.binary'));
    assert.equal(await refusal(() => dxfFile.edit(encode('not a drawing'), [])), t('dxf.err.notdxf'));
    assert.ok(performance.now() - start < 60000, 'in bounded time');
    dxf.stop();
    return 'ok';
  }, 90000);

  test('dxf-edit: a drawing in a code page is read with its letters, and a change leaves its bytes', async (assert) => {
    const source = file('0', 'SECTION', '2', 'HEADER', '9', '$ACADVER', '1', 'AC1009', '9', '$DWGCODEPAGE', '3', 'ANSI_1252', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', '0', 'TEXT', '8', 'Väggar', '10', '1', '20', '2', '40', '1', '1', 'Kök å', '0', 'ENDSEC', '0', 'EOF');
    const bytes = Uint8Array.from(source, (c) => c.charCodeAt(0));
    const meta = await imports.run(new File([bytes], 'kodsida.dxf'), { format: 'model' }, null, 'Kodsida');
    created.push(meta.id);
    const row = async () => (await (await datasets.ensureOpen(meta.id)).engine.exec('select lager, text, x from data'))[0].values[0];
    assert.deepEqual(await row(), ['Väggar', 'Kök å', 1]);
    await change(meta.id, [{ op: 'move', ids: [1], dx: 1, dy: 0 }]);
    assert.deepEqual(await row(), ['Väggar', 'Kök å', 2]);
    assert.equal((await model.original(meta.id)).bytes.filter((b) => b > 127).length, 3, 'its letters are still one byte each');
    return 'ok';
  });

  test('dxf-edit: a change is a new version of the dataset, with the added columns, the comments and an undo; a step never runs on another drawing', async (assert) => {
    const meta = await imports.run(new File([drawing()], 'andras.dxf'), { format: 'model' }, null, 'Ändras');
    created.push(meta.id);
    const comments = D.require('data/comments');
    await change(meta.id, [{ op: 'move', ids: [1], dx: 0, dy: 0 }]);
    const recipes = D.require('data/recipes');
    const rows = async (sql) => { const r = await (await datasets.ensureOpen(meta.id)).engine.exec(sql); return r[0] ? r[0].values : []; };
    await recipes.apply(meta.id, 'duplicate_column', { column: 'text', name: 'anteckning' });
    const noteOf = async (id) => (await rows(`select anteckning from data where id = ${id}`))[0][0];
    assert.equal(await noteOf(4), 'Kök');
    await comments.add(meta.id, { text: 'Se texten', target: { key: 'element:4', label: 'TEXT 4' } });
    await comments.add(meta.id, { text: 'Se pilen', target: { key: 'element:8', label: 'LEADER 8' } });
    const before = (await model.original(meta.id)).bytes;
    const got = await change(meta.id, [{ op: 'delete', ids: [1] }, { op: 'text', ids: [4], text: 'Hall' }], 'Tog bort en linje');
    assert.equal(got.objects, 6); assert.equal(got.kept, 2, 'the leader and the proxy follow');
    assert.deepEqual((await rows('select id, typ from data order by id')).map((r) => r[1]), ['LWPOLYLINE', 'DIMENSION', 'TEXT', 'MTEXT', 'HATCH', 'CIRCLE', 'LEADER']);
    assert.equal(await noteOf(3), 'Kök', 'the added column follows its object to its new number');
    assert.equal((await comments.list(meta.id))[0].target.key, 'element:3', 'and so does the comment');
    assert.equal((await comments.list(meta.id))[1].target.key, 'element:7', 'also of one that only the reader numbers');
    assert.ok(text((await model.original(meta.id)).bytes).includes('ACAD_PROXY_ENTITY'));
    assert.equal((await datasets.ensureOpen(meta.id)).meta.model.entities, 7);
    assert.ok((await datasets.log(meta.id)).some((e) => e.details && e.details.description === 'Tog bort en linje'), 'in the history');
    await recipes.undo(meta.id);
    assert.ok(same((await model.original(meta.id)).bytes, before), 'undone, the file is the one it was');
    assert.equal((await comments.list(meta.id))[0].target.key, 'element:4');
    const other = await imports.run(D.require('tests/fixtures/ifc').dxfFile(), { format: 'model' }, null, 'En annan');
    created.push(other.id);
    assert.equal(await refusal(() => recipes.apply(other.id, 'dxf_edit', { changes: '[{"op":"delete","ids":[1]}]', objects: 6 })), t('op.err.dxf_edit.other'));
    return 'ok';
  }, 30000);

  test('dxf-edit: in Bearbeta the inspector changes what is marked, and Rita draws with clicks in the drawing', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const meta = await imports.run(D.require('tests/fixtures/ifc').dxfFile(), { format: 'model' }, null, 'Ritas om');
      created.push(meta.id);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'the drawing in the store');
      shell.store.set({ selectedId: meta.id });
      shell.activate('rita');
      const svg = () => root.querySelector('.dm-dxf-svg');
      await waitFor(svg, 15000, 'the drawing');
      const right = () => root.querySelector('.dm-right');
      const press = (el, x, y, extra = {}) => { const o = Object.assign({ bubbles: true, clientX: x, clientY: y, pointerId: 1, button: 0 }, extra); el.dispatchEvent(new PointerEvent('pointerdown', o)); el.dispatchEvent(new PointerEvent('pointerup', o)); };
      /** A place in the drawing, on the screen. */
      const place = (x, y) => { const p = new DOMPoint(x, -y).matrixTransform(svg().getScreenCTM()); return [p.x, p.y]; };
      const clickObject = (id, extra) => press(svg().querySelector(`[data-id="${id}"] path, [data-id="${id}"] text`), 0, 0, extra);
      const button = async (sel) => { const el = await waitFor(() => { const b = root.querySelector(sel); return b && !b.hasAttribute('disabled') ? b : null; }, 8000, sel); /** @type {HTMLElement} */ (el.querySelector('button') || el).click(); };
      clickObject(6);
      const input = /** @type {any} */ (await waitFor(() => right().querySelector('[data-dxf-text]'), 5000, 'the text\'s field'));
      assert.equal(input.value, 'Kök & <hall>');
      input.value = 'Hall'; input.control.dispatchEvent(new Event('change', { bubbles: true }));
      await waitFor(() => svg() && svg().textContent.includes('Hall') && !svg().textContent.includes('Kök'), 10000, 'the new text drawn');
      // Two marked with Shift, moved together.
      clickObject(1); clickObject(2, { shiftKey: true });
      await waitFor(() => right().querySelector('[data-dxf-several]'), 5000, 'two marked');
      const dx = /** @type {any} */ (right().querySelector('[data-dxf-dx]')); dx.value = '2,5'; dx.control.dispatchEvent(new Event('input', { bubbles: true }));
      await button('[data-dxf-move]');
      await waitFor(async () => (await model.element(meta.id, 1)).x === 2.5, 10000, 'the lines moved');
      assert.equal((await model.element(meta.id, 2)).x, 12.5); assert.equal((await model.element(meta.id, 3)).x, 1, 'the others where they were');
      await waitFor(() => svg() && svg().querySelector('[data-id="1"] path').getAttribute('d').startsWith('M2.5 '), 10000, 'the moved lines drawn');
      // Rita: a line from the end of an object, where the first click snaps, to a free place.
      await button('[data-dxf-draw="LINE"]');
      await waitFor(() => right().querySelector('[data-dxf-draw-hint]'), 5000, 'what to point at');
      const near = place(2.52, 0.02); press(svg().querySelector('[data-id="1"] path'), near[0], near[1]);
      await waitFor(() => svg().querySelector('.dm-dxf-draft'), 5000, 'the line being drawn');
      const to = place(2.5, 4); press(svg(), to[0], to[1]);
      const drawn = await waitFor(() => model.element(meta.id, 8), 10000, 'the line drawn');
      assert.equal(drawn.typ, 'LINE'); assert.equal(drawn.x, 2.5, 'snapped to the end'); assert.equal(drawn.y, 0);
      assert.ok(Math.abs(drawn.langd - 4) < 0.05, 'as long as pointed: ' + drawn.langd);
      return 'ok';
    } finally { root.remove(); dxf.stop(); }
  }, 60000);

  test('dxf-edit: the test datasets are removed', async (assert) => { for (const id of created) await datasets.remove(id).catch(() => {}); assert.ok(true); return 'ok'; });
})();

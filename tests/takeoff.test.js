// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the quantity lists' and schedules' later parts (P-129): quantities measured on the geometry where the file has none, marked
 * and never written to the model (analysis/element-quantities), what a list covers (analysis/quantity-coverage), calculated columns
 * (analysis/formula), the material take-off per layer, JA/NEJ and dashes by choice, and the OpenDocument spreadsheet.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (k, p) => D.t(k, p);
  const near = (a, b, tol = 1e-3) => typeof a === 'number' && Math.abs(a - b) <= tol * Math.max(1, Math.abs(b));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const schedule = () => D.ensure(['model'], () => D.require('analysis/schedule'));
  const lists = () => D.ensure(['draw'], () => D.require('analysis/quantity-list'));
  /** The test house with the first wall's area and volume taken out of its quantity set; its slab has no set at all. */
  async function house(name, options = { spaces: true }, change = (s) => s) {
    const fixtures = D.require('tests/fixtures/ifc');
    const text = change(fixtures.ifcText(options).replace(/('Qto_WallBaseQuantities',\$,\$,\(#\d+),#\d+,#\d+\)/, '$1)'));
    return D.require('io/import').run(new File([text], 'hus.ifc'), { format: 'model' }, null, name);
  }
  const at = (out, name) => out.columns.findIndex((c) => c.name === name);

  test('formula: reads columns, numbers and functions, and says where it cannot be read', async (assert) => {
    await schedule();
    const f = D.require('analysis/formula');
    const run = (s, values = {}) => f.parse(s, (x) => x in values).run(new Map(Object.entries(values)));
    assert.equal(run('2 + 3 * (4 - 1) / 2'), 6.5);
    assert.equal(run('-a * 2 - -1', { a: 3 }), -5);
    assert.equal(run('round(a / 3, 2)', { a: 2 }), 0.67);
    assert.equal(run('max(a, b, 1) - min(a, b) + abs(-2) + sqrt(9)', { a: 5, b: 2 }), 8);
    assert.equal(run('a / b', { a: 1, b: 0 }), null, 'divided by zero');
    assert.equal(run('a + 1', { a: null }), null, 'a value missing');
    assert.equal(run('a + 1', { a: 'x' }), null, 'no number');
    assert.deepEqual(f.parse('a * a + b', () => true).refs, ['a', 'b']);
    for (const bad of ['', '1 +', '(1', '1,5 * 2', 'a b', 'okand', 'constructor(1)', 'round()', '1; 2', 'a.b', '='.repeat(3), '('.repeat(200) + '1' + ')'.repeat(200)]) {
      await assert.throws(() => f.parse(bad, (x) => x === 'a' || x === 'b'), undefined, bad.slice(0, 20));
    }
  });

  test('take-off: the file\'s quantities first and the geometry\'s where the file has none, marked, and nothing written to the model', async (assert) => {
    const datasets = D.require('data/datasets');
    const ql = await lists(); const s = await schedule();
    const made = [];
    try {
      const m = await house('Mängder ur geometrin');
      made.push(m.id);
      const before = (await datasets.query(m.id, { limit: 1 })).length;
      const model = D.require('data/model');
      const sum = async () => (await model.rowsOf(m.id, 'select count(*) as n, sum(varde) as v from _quantities'))[0];
      const quantities = await sum();
      const file = await ql.compute(m.id, { groups: ['typ'], category: 'byggdel', source: 'file' });
      const row = (out, typ) => out.rows.find((r) => r[0] === typ);
      assert.equal(row(file, 'IfcWall')[at(file, 'area_m2')], 30, 'three of the four walls have an area in the file');
      assert.equal(at(file, 'beraknade'), -1);
      const mixed = await ql.compute(m.id, { groups: ['typ'], category: 'byggdel', source: 'mixed' });
      const wall = row(mixed, 'IfcWall'); const slab = row(mixed, 'IfcSlab'); const door = row(mixed, 'IfcDoor');
      assert.ok(wall[at(mixed, 'langd_m')] === 16 && near(wall[at(mixed, 'area_m2')], 40) && near(wall[at(mixed, 'volym_m3')], 8), JSON.stringify(wall));
      assert.equal(wall[at(mixed, 'beraknade')], 1, 'one wall measured');
      assert.ok(near(slab[at(mixed, 'area_m2')], 18) && near(slab[at(mixed, 'volym_m3')], 5.4) && slab[at(mixed, 'langd_m')] === null && slab[at(mixed, 'beraknade')] === 1, JSON.stringify(slab));
      assert.ok(door[at(mixed, 'area_m2')] === null && door[at(mixed, 'beraknade')] === 0, 'a door is not measured: ' + JSON.stringify(door));
      const rooms = await ql.compute(m.id, { groups: ['typ'], category: 'rum', source: 'mixed' });
      assert.ok(near(row(rooms, 'IfcSpace')[at(rooms, 'area_m2')], 24) && row(rooms, 'IfcSpace')[at(rooms, 'beraknade')] === 2, 'rooms of 4 × 3 m seen from above: ' + JSON.stringify(rooms.rows));
      // What the list covers.
      const c = mixed.coverage; const words = D.require('analysis/quantity-coverage').lines(c).join('\n');
      assert.deepEqual([c.elements, c.total, c.calculated, c.without, c.parts], [6, 8, 2, 1, 0], JSON.stringify(c));
      assert.ok(words.includes('IfcWall 4') && words.includes('IfcSpace 2') && words.includes(t('coverage.scope')) && words.includes(t('coverage.calculated', { n: 2 })), words);
      assert.equal(file.coverage.without, 2, 'the slab and the door');
      // A schedule asks for it with `geometry`, and names the columns measured.
      const def = Object.assign(s.compact(s.template('walls')), { groupBy: [], totals: {}, grandTotal: false, sortBy: ['volym'] });
      def.columns.unshift({ Identifier: 'namn', Name: 'Namn', path: 'Name' });
      const plain = await s.run(m.id, def);
      assert.deepEqual([plain.rows.filter((r) => r[at(plain, 'area')] === null).length, plain.without, at(plain, s.MEASURED)], [1, 1, -1]);
      const filled = await s.run(m.id, Object.assign({}, def, { geometry: true }));
      const one = filled.rows.filter((r) => r[at(filled, s.MEASURED)]);
      assert.ok(one.length === 1 && one[0][0] === 'Vägg 1.1' && near(one[0][at(filled, 'area')], 10) && near(one[0][at(filled, 'volym')], 2), JSON.stringify(filled.rows));
      assert.equal(one[0][at(filled, s.MEASURED)], `${t('schedule.col.area')}, ${t('schedule.col.volume')}`);
      assert.deepEqual([filled.calculated, filled.without], [1, 0]);
      const grouped = await s.run(m.id, Object.assign(s.compact(s.template('walls')), { geometry: true }));
      assert.deepEqual(grouped.columns.map((x) => x.name), ['typ', 'langd', 'area', 'volym', 'antal', s.MEASURED]);
      assert.ok(near(grouped.rows[0][at(grouped, 'area')], 40) && grouped.rows[0][at(grouped, s.MEASURED)] && grouped.rows[0][at(grouped, 'antal')] === 4 && grouped.rows[1][at(grouped, 'antal')] === 4, JSON.stringify(grouped.rows));
      const area = await s.run(m.id, Object.assign(s.compact(s.template('rooms')), { geometry: true }));
      assert.ok(near(area.rows[2][3], 24), 'the rooms\' floors: ' + JSON.stringify(area.rows));
      assert.deepEqual(await sum(), quantities, 'the model\'s quantities are as they were');
      assert.equal((await datasets.query(m.id, { limit: 1 })).length, before);
      // Saved, the list keeps what it covers and writes it on a second sheet; it is counted again with the same source.
      const list = await ql.create(m.id, { groups: ['typ'], category: 'byggdel', source: 'mixed' }, 'Blandad lista');
      made.push(list.id);
      const ds = await datasets.get(list.id);
      assert.ok(ds.source.settings.source === 'mixed' && ds.source.coverage.elements === 6, JSON.stringify(ds.source));
      await ql.recount(list.id);
      assert.equal((await datasets.get(list.id)).source.coverage.calculated, 2);
      const card = (await D.ensure(['cards'], () => D.require('ui/kinds/quantity-card'))).card({ ui: { button: D.require('ui/basic').button } }, ds);
      assert.ok(card.querySelector('[data-qlist-covers]').textContent.includes('IfcWall 4') && card.textContent.includes(t('model.source.mixed')), card.textContent);
      await D.assets.loadVendorScript('vendor/sheetjs/xlsx.full.min.js');
      const XLSX = /** @type {any} */ (globalThis).XLSX;
      for (const format of ['xlsx', 'ods']) {
        const book = XLSX.read(new Uint8Array(await (await D.require('io/export').exportDataset(list.id, format)).blob.arrayBuffer()), { type: 'array' });
        assert.deepEqual(book.SheetNames, ['Data', t('coverage.title')], format);
        assert.ok(XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[1]], { header: 1 }).flat().join('\n') === D.require('analysis/quantity-coverage').lines(ds.source.coverage).join('\n'), format + ': the coverage');
      }
    } finally { for (const id of made.reverse()) await datasets.remove(id).catch(() => {}); }
  }, 120000);

  test('coverage: parts of an element in the list, and what stands or is to be demolished', async (assert) => {
    const datasets = D.require('data/datasets');
    const ql = await lists();
    const m = await house('Omfattning', { groups: true }, (s) => s.replace("IFCLABEL('EXISTING')", "IFCLABEL('DEMOLISH')")
      .replace(/(#\d+)=IFCWALL\([^\n]*'Yttervägg',(#\d+,#\d+),[^\n]*\n/, (line, id, placed) => line + `#99999=IFCRELAGGREGATES('0Dataspatium9999999999',$,$,$,${id},(#99998));\n#99998=IFCPLATE('0Dataspatium9999999998',$,'Del',$,$,${placed},'P9',$);\n`));
    try {
      const { coverage } = await ql.compute(m.id, { groups: ['typ'], category: 'byggdel', source: 'file' });
      assert.deepEqual([coverage.parts, coverage.demolish, coverage.existing], [1, 1, 1], JSON.stringify(coverage));
      const words = D.require('analysis/quantity-coverage').lines(coverage);
      assert.ok(words.includes(t('coverage.parts', { n: 1 })) && words.includes(t('coverage.demolish', { n: 1 })), words.join('\n'));
    } finally { await datasets.remove(m.id); }
  }, 60000);

  test('coverage: a wall that stands twice in the same place is warned of, one elsewhere is not', async (assert) => {
    const datasets = D.require('data/datasets');
    const ql = await lists();
    const cover = D.require('analysis/quantity-coverage');
    const plain = await house('Utan dubbletter');
    const m = await house('Dubbletter', {}, (s) => s.replace(/#\d+=IFCWALL\('([^']+)'([^\n]*)\n/, (line, _guid, rest) => line + `#99997=IFCWALL('0Dataspatium9999999997'${rest}\n`));
    try {
      const one = await ql.compute(plain.id, { groups: ['typ'], category: 'byggdel', source: 'file' });
      assert.equal(one.coverage.doubles, 0);
      assert.equal(cover.warning(one.coverage), '', 'no warning');
      const { coverage } = await ql.compute(m.id, { groups: ['typ'], category: 'byggdel', source: 'file' });
      assert.equal(coverage.doubles, 1, JSON.stringify(coverage));
      assert.equal(cover.warning(coverage), t('coverage.doubles', { n: 1 }));
      assert.ok(cover.lines(coverage).includes(t('coverage.doubles', { n: 1 })), 'among the lines too');
    } finally { await datasets.remove(m.id); await datasets.remove(plain.id); }
  }, 60000);

  test('schedule: calculated columns, material quantities per layer, JA/NEJ and dashes', async (assert) => {
    const datasets = D.require('data/datasets');
    const s = await schedule();
    const m = await house('Skikt', { doors: 1 });
    try {
      const area = await s.run(m.id, { applicability: [{ entity: { name: 'IFCDOOR' } }], columns: [
        { Identifier: 'nr', Name: 'Nr', path: 'Tag' }, { Identifier: 'b', Name: 'B', Unit: 'mm', path: 'OverallWidth' }, { Identifier: 'h', Name: 'H', Unit: 'mm', path: 'OverallHeight' },
        { Identifier: 'yta', Name: 'Yta', Decimals: 2, Formula: 'b * h / 1000000' }] });
      assert.deepEqual(area.rows, [['D1', 900, 2100, 1.89], ['D21', 1000, 2100, 2.1]], JSON.stringify(area.rows));
      await assert.throws(() => s.normalise({ columns: [{ Identifier: 'a', Name: 'A', Formula: 'b * 2' }, { Identifier: 'b', Name: 'B', path: 'OverallWidth' }] }), undefined, 'a column that comes later');
      const def = s.template('materials');
      assert.deepEqual(s.normalise(def), def, 'checking again changes nothing');
      assert.deepEqual(s.normalise(s.compact(def)), def, 'the short form is the same schedule');
      const out = await s.run(m.id, def);
      const names = out.columns.map((x) => x.name).filter((x) => x !== s.MEASURED && x !== 'antal'); const rows = out.rows.map((r) => names.slice(0, 5).concat('antal').map((x) => r[at(out, x)]));
      assert.deepEqual(rows, [['Betong', 150, 40, 6, 6.6, 4], ['Betong', null, 18, 5.4, 5.94, 1], ['Mineralull', 50, 40, 2, 2.2, 4], [t('schedule.total'), null, 98, 13.4, 14.74, 5]], JSON.stringify(out.rows));
      assert.deepEqual([out.elements, out.calculated], [5, 2], 'the elements once each, the wall and the slab without quantities measured');
      // An element's own quantity beside its layers is summed once.
      const once = await s.run(m.id, { applicability: [{ entity: { name: 'IFCWALL' } }], geometry: true, grandTotal: true, totals: { hel: 'sum', skikt: 'sum' }, columns: [
        { Identifier: 'material', Name: 'Material', path: 'layer.Material' }, { Identifier: 'hel', Name: 'Hel', path: 'Qto_WallBaseQuantities.NetVolume' }, { Identifier: 'skikt', Name: 'Skikt', path: 'layer.Volume' }] });
      const total = once.rows[once.rows.length - 1];
      assert.ok(once.rows.length === 9 && near(total[1], 8) && near(total[2], 8), JSON.stringify(once.rows));
      // JA, NEJ and dashes by choice only.
      const facts = { applicability: [{ entity: { name: 'IFCWALL' } }], columns: [{ Identifier: 'namn', Name: 'Namn', path: 'Name' }, { Identifier: 'b', Name: 'Bärande', path: 'Pset_WallCommon.LoadBearing' },
        { Identifier: 'x', Name: 'Saknas', path: 'Pset_WallCommon.FinnsInte' }, { Identifier: 'yta', Name: 'Yta', path: 'Qto_WallBaseQuantities.NetSideArea' }] };
      assert.deepEqual((await s.run(m.id, facts)).rows[0], ['Vägg 1.1', 'true', null, null]);
      const said = await s.run(m.id, Object.assign({ yesNo: true, dash: true }, facts));
      assert.deepEqual(said.rows[0], ['Vägg 1.1', t('schedule.yes'), '-', null], 'a column of numbers stays one');
      assert.equal(said.columns[3].type, 'number');
      assert.deepEqual(s.textsOf(said.definition, said.columns, said.rows)[0], ['Vägg 1.1', t('schedule.yes'), '-', '-'], 'on paper the number has its dash too');
    } finally { await datasets.remove(m.id); }
  }, 60000);

  test('schedule P-816: what each room has on its floor, walls and ceiling, and what to buy with the waste typed', async (assert) => {
    const datasets = D.require('data/datasets'); const s = await schedule(); const part = (k) => t('schedule.part.' + k);
    /** Coverings in the two rooms: a floor by its type, a wall finish, a ceiling as IFC2X3 relates it, and a facade's cladding in no room. */
    const cover = (text) => {
      const rooms = [...text.matchAll(/#(\d+)=\s*IFCSPACE/g)].map((m) => m[1]); const storey = /#(\d+)=\s*IFCBUILDINGSTOREY/.exec(text)[1];
      const place = '#' + /#(\d+)=\s*IFCLOCALPLACEMENT/.exec(text)[1];  // the reader takes elements that are placed
      let id = 900000; const out = []; const add = (x) => { out.push(`#${++id}=${x};`); return '#' + id; }; let g = 1; const G = () => `'${('0Rumsbeskr' + String(g++).padStart(12, '0')).slice(0, 22)}'`;
      const one = (kind, area) => { const c = add(`IFCCOVERING(${G()},$,'Yta',$,$,${place},$,$,${kind})`); add(`IFCRELDEFINESBYPROPERTIES(${G()},$,$,$,(${c}),${add(`IFCELEMENTQUANTITY(${G()},$,'Qto_CoveringBaseQuantities',$,$,(${add(`IFCQUANTITYAREA('NetArea',$,$,${area},$)`)}))`)})`); return c; };
      const inside = (what, list) => add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${G()},$,$,$,(${list.join(',')}),#${what})`);
      const floors = [one('$', '12.'), one('$', '8.')]; const wall = one('.CLADDING.', '30.'); const ceiling = one('.CEILING.', '12.5'); const facade = one('.CLADDING.', '99.');
      add(`IFCRELDEFINESBYTYPE(${G()},$,$,$,(${floors.join(',')}),${add(`IFCCOVERINGTYPE(${G()},$,'Ekparkett',$,$,$,$,$,$,.FLOORING.)`)})`);
      inside(rooms[0], [floors[0], wall]); inside(rooms[1], [floors[1]]); inside(storey, [ceiling, facade]); add(`IFCRELCOVERSSPACES(${G()},$,$,$,#${rooms[0]},(${ceiling}))`);
      return text.replace(/ENDSEC;\s*END-ISO/, out.join('\n') + '\nENDSEC;\nEND-ISO');
    };
    const ds = await house('Rumsbeskrivningen', { spaces: true }, cover);
    try {
      const waste = { FLOORING: 10, CLADDING: 5, CEILING: 0 };
      const def = Object.assign(s.compact(s.template('finishes')), { waste });
      const out = await s.run(ds.id, def); const paper = s.paperOf(out.definition, out.columns, out.rows);
      assert.deepEqual(out.columns.map((c) => c.name), ['radslag', 'vaning', 'nr', 'rum', 'del', 'typ', 'material', 'area', 'spill', 'kop', 'ur_geometrin'], 'no count of the rows');
      assert.deepEqual(out.rows.map((r) => [r[2], r[4], r[5], r[7], r[8], r[9]]), [['101', null, null, null, null, null], ['101', part('FLOORING'), 'Ekparkett', 12, 10, 13.2], ['101', part('CEILING'), null, 12.5, 0, 12.5], ['101', part('CLADDING'), null, 30, 5, 31.5],
        ['201', null, null, null, null, null], ['201', part('FLOORING'), 'Ekparkett', 8, 10, 8.8]], JSON.stringify(out.rows));
      assert.deepEqual([paper.rows[0][0], paper.rows[4][0], paper.levels], ['Plan 1 101 Kök', 'Plan 2 201 Sovrum', [0, 1, 1, 1, 0, 1]], 'the storey, the number and the name in one heading');
      const buy = await s.run(ds.id, Object.assign(s.compact(s.template('finishbuy')), { waste })); const sheet = s.paperOf(buy.definition, buy.columns, buy.rows);
      const floor = buy.rows.findIndex((r) => r[0] === t('schedule.row.subtotal') && r.includes(part('FLOORING')));
      assert.deepEqual([at(buy, 'area'), at(buy, 'kop'), at(buy, 'antal')].map((i) => buy.rows[floor][i]), [20, 22, 2], JSON.stringify(buy.rows));
      assert.ok(sheet.rows.some((r) => r.includes(t('schedule.subtotal.of', { name: part('FLOORING') + ' Ekparkett' }))) && !buy.rows.some((r) => r.includes(99)), JSON.stringify(sheet.rows));
      assert.ok(Object.values(s.template('finishes').waste).every((v) => v === 0), 'no waste until it is typed');
      // The rooms the description says nothing of are named above it.
      assert.deepEqual(out.bare, [], 'both rooms have a covering');
      const ceilings = Object.assign({}, def, { applicability: [{ entity: { name: 'IFCCOVERING', predefinedType: 'CEILING' } }] });
      const lists = D.require('analysis/quantity-list'); const coverage = D.require('analysis/quantity-coverage');
      const part1 = await lists.compute(ds.id, ceilings, s.TOOL); assert.deepEqual(part1.bare, ['201 Sovrum']);
      assert.ok([coverage.warning(part1.coverage), coverage.lines(part1.coverage).join(' ')].every((x) => x.includes(t('coverage.bare', { n: '1', rooms: '201 Sovrum' }))), JSON.stringify(part1.coverage));
      // Sorted, in the table and with a step, the rows stay under their headings.
      const made = await lists.create(ds.id, def, 'Rumsbeskrivning', s.TOOL);
      try {
        const areas = (rows) => rows.map((r) => [r[2], r[7]]); const sorted = [['101', null], ['101', 30], ['101', 12.5], ['101', 12], ['201', null], ['201', 8]];
        assert.deepEqual(areas(await datasets.query(made.id, { orderBy: 'area', dir: 'desc', limit: 50 })), sorted, 'the table sorted');
        assert.deepEqual(areas(await datasets.query(made.id, { orderBy: 'area', dir: 'desc', limit: 2, offset: 1 })), sorted.slice(1, 3), 'a page of it');
        assert.deepEqual(areas(await datasets.query(made.id, { orderBy: 'area', dir: 'asc', where: { sql: '"nr" = ?', params: ['101'] } })), [['101', null], ['101', 12], ['101', 12.5], ['101', 30]], 'filtered');
        const recipes = await D.ensure(['bearbeta'], () => D.require('data/recipes')); await recipes.apply(made.id, 'sort_rows', { column: 'area', direction: 'desc' });
        assert.deepEqual(areas(await datasets.allRows(made.id)), sorted, 'the step');
        assert.ok(/_dm_block/.test(await recipes.toSQL(made.id)) && /cumsum\(/.test(await recipes.toR(made.id)), 'and its SQL and R');
        const pdf = await (await s.pdfOf(made.id)).text(); assert.deepEqual([(pdf.match(/\/ColSpan \d+/g) || []).length, pdf.includes('<pdfuaid:part>')], [2, true], 'the PDF, its two headings over the table (judged by veraPDF with [pdfa])');
      } finally { await datasets.remove(made.id); }
      let said = ''; try { s.normalise(Object.assign({}, def, { waste: { FLOORING: -1 } })); } catch (err) { said = err.message; }
      assert.equal(said, t('schedule.err.waste'));
    } finally { await datasets.remove(ds.id); }
  }, 60000);

  test('schedule as a spreadsheet: its elements and columns out in ODS and back by GlobalId', async (assert) => {
    const datasets = D.require('data/datasets');
    await schedule();
    const sheet = D.require('data/model-sheet');
    const m = await house('Förteckning ut');
    try {
      const def = { name: 'Väggar', applicability: [{ entity: { name: 'IFCWALL' } }], yesNo: true, dash: true, geometry: true, groupBy: ['vaning'], totals: { yta: 'sum' }, grandTotal: true, sortBy: ['-namn'], columns: [
        { Identifier: 'namn', Name: 'Namn', path: 'Name' }, { Identifier: 'klass', Name: 'Klass', path: 'class' }, { Identifier: 'vaning', Name: 'Våning', path: 'storey.Name' },
        { Identifier: 'b', Name: 'Bärande', path: 'Pset_WallCommon.LoadBearing' }, { Identifier: 'kod', Name: 'Kod', path: 'SE-TEST_Egna.Kod' }, { Identifier: 'yta', Name: 'Yta', Unit: 'm²', path: 'Qto_WallBaseQuantities.NetSideArea' },
        { Identifier: 'dubbel', Name: 'Dubbel', Formula: 'yta * 2' }, { Identifier: 'skikt', Name: 'Skikt', path: 'layer.Material' }] };
      const table = await sheet.rowsOfSchedule(m.id, def);
      assert.deepEqual(table.columns, ['guid', 'namn', 'typ', 'vaning', 'Pset_WallCommon.LoadBearing', 'SE-TEST_Egna.Kod', '[Yta (m²)]', '[Dubbel]'], table.columns.join(', '));
      assert.deepEqual(table.rows.map((r) => r[1]), ['Vägg 2.2', 'Vägg 2.1', 'Vägg 1.2', 'Vägg 1.1'], 'an element a row, in the schedule\'s order');
      const last = table.rows[3];
      assert.ok(last[2] === 'IfcWall' && last[3] === 'Plan 1' && last[4] === t('schedule.yes') && last[5] === '-' && near(last[6], 10) && near(last[7], 20), JSON.stringify(last));
      const excel = await D.ensure(['import'], () => D.require('io/importers/excel'));
      const blob = await D.require('io/export').tableBlob(table.columns.map((name) => ({ name })), table.rows, 'ods');
      const back = await excel.parse(new File([blob], 'vaggar.ods'), { header: true });
      const same = await sheet.stepsFrom(m.id, back);
      assert.deepEqual([same.steps.length, same.unchanged, same.ignored], [0, 4, []], 'as it came out: ' + JSON.stringify(same));
      back.rows[3][4] = t('schedule.no'); back.rows[3][5] = 'K1'; back.rows[2][1] = 'Vägg A';
      const diff = await sheet.stepsFrom(m.id, back);
      assert.deepEqual(diff.steps.map((x) => x.tool), ['set_attributes', 'set_properties', 'set_properties'], JSON.stringify(diff.steps));
      const props = diff.steps.slice(1).map((x) => x.args.pset + ':' + JSON.stringify(x.args.properties)).sort();
      assert.deepEqual(props, ['Pset_WallCommon:[{"name":"LoadBearing","value":false}]', 'SE-TEST_Egna:[{"name":"Kod","value":"K1"}]']);
    } finally { await datasets.remove(m.id); }
  }, 60000);

  test('schedule on sheets: the table laid out over several, in the definition, the sheet list and the PDF, and chosen in the form', async (assert) => {
    const datasets = D.require('data/datasets');
    const s = await schedule();
    const sheets = await D.ensure(['draw'], () => D.require('viz/model-sheets'));
    const table = D.require('viz/schedule-sheet'); const planSheet = D.require('viz/plan-sheet');
    // A column as wide as its own word keeps the word whole, whatever the sum of widths is rounded to (L44).
    const wide = D.require('viz/plan-font').widthOf('Rum', 8, true); assert.deepEqual(table.wrap('Rum', 8, wide - 1e-9, true), ['Rum']);
    // The layout: every row once, in order, the words within their columns and the total last.
    const frame = planSheet.frameOf('A3');
    const long = 'Ytterdörr med karm i ek och ett ovanligt långt namn som måste brytas på flera rader i sin kolumn på bladet';
    const rows = Array.from({ length: 130 }, (_x, i) => [String(i + 1), i % 7 ? 'D1' : long, 'x'.repeat(i === 3 ? 200 : 5)]).concat([['Summa', '', '9']]);
    const laid = table.layout({ heads: ['Nr', 'Typ', 'Kod'], rows, numeric: [false, false, false], total: true }, frame);
    assert.ok(laid.pages.length > 1 && laid.count === 130, laid.pages.length + ' sheets');
    assert.equal(laid.pages.reduce((n, p) => n + p.rows.length, 0), 131);
    assert.ok(laid.pages.every((p, i) => p.from === (i ? laid.pages[i - 1].to + 1 : 1)) && laid.pages[laid.pages.length - 1].to === 130, JSON.stringify(laid.pages.map((p) => [p.from, p.to])));
    assert.ok(laid.widths.reduce((a, b) => a + b, 0) <= frame.w && laid.pages.every((p) => p.rows.reduce((h, r) => h + r.h, laid.head.h) <= frame.h - 8 + 1e-6), 'within the frame');
    assert.ok(laid.pages.every((p) => p.rows.every((r) => r.cells.every((c, i) => c.every((line) => table.widthOf(line, laid.size, r.bold) <= laid.widths[i])))), 'every line within its column');
    assert.ok(laid.pages[0].rows[0].cells[1].length > 1 && laid.pages[laid.pages.length - 1].rows.slice(-1)[0].bold);
    const m = await house('Förteckning på blad', { doors: 60, spaces: true });
    const host = document.createElement('div');
    host.style.cssText = 'position:absolute; left:-10000px; width:900px;';
    document.body.appendChild(host);
    let form = null;
    try {
      const drawings = D.require('data/model-drawings');
      const walls = Object.assign(s.template('walls'), { dash: true });
      const def = drawings.normalise({ drawings: [{ kind: 'schedule', schedule: Object.assign(s.template('doors'), { sortBy: ['nr'] }) }, { kind: 'plan', storey: 'Plan 1' }, { kind: 'schedule', schedule: walls, phase: 'new' }] });
      assert.ok(!def.drawings[2].phase && def.drawings[2].schedule.dash, 'a schedule keeps its definition only');
      await drawings.write(m.id, def);
      const got = await sheets.sheetsOf(m);
      const first = got.sheets.filter((o) => o.index === 0);
      assert.deepEqual([got.sheets[0].facts.rows, first.length === got.sheets[0].facts.pages, got.sheets.length], [61, true, first.length + 2], JSON.stringify(got.sheets.map((o) => o.facts && o.facts.rows)));
      assert.deepEqual(got.sheets.map((o) => o.site.page), got.sheets.map((_o, i) => t('drawing.page', { n: i + 1, of: got.sheets.length })), 'the sheets numbered through');
      assert.ok(first.length > 1, 'more than one sheet');
      const svg = planSheet.build(got.sheets[0]).pages[0];
      for (const word of ['D21', 'EI60', t('schedule.template.doors'), t('drawing.schedule').toLocaleUpperCase('sv')]) assert.ok(svg.includes(word), word);
      assert.ok(!svg.includes(t('plan.sheet.scale', { scale: 'X', paper: 'A3' }).split('X')[0] + '1'), 'no scale on a table');
      const list = await sheets.listOf(m);
      assert.deepEqual([list.rows[0][2], list.rows[0][3]], [t('drawing.list.kind.schedule'), '–']);
      assert.ok((await sheets.ifcStepsOf(m, def)).steps.filter((x) => x.tool === 'create_drawing').length === 1, 'only the plan is a drawing in IFC');
      const pdf = await sheets.pdfOf(m.id); const said = new TextDecoder('latin1').decode(new Uint8Array(await pdf.arrayBuffer()));
      assert.ok(pdf.size > 3000 && said.includes('<pdfuaid:part>1<') && (said.match(/\/S \/Table\n/g) || []).length === got.sheets.length - 1 && (said.match(/\/S \/Figure\n/g) || []).length === 1, 'the schedules as tables, the plan as a figure');
      const cad = await (await sheets.dxfOf(m.id)).text();
      assert.ok(/\r\nTEXT\r\n8\r\nSCHEDULES\r\n/.test(cad) && cad.includes('EI60') && !/NaN|Infinity/.test(cad), 'the schedules follow in the DXF, on a layer of their own');
      // In Visualisera's form: a schedule added after the plan, then another of the app's chosen.
      const formMod = await D.ensure(['visualisera'], () => D.require('ui/viz/drawing-form'));
      form = formMod.create(m.id, { index: 1 }, {});
      host.append(form.side, form.preview);
      /** @type {any} */ (await waitFor(() => host.querySelector('[data-drawing-add-schedule]'), 8000, 'the form')).click();
      const select = /** @type {any} */ (await waitFor(() => host.querySelector('[data-drawing-schedule]'), 5000, 'the choice of schedule'));
      assert.ok(!host.querySelector('[data-drawing-phase]') && !host.querySelector('[data-drawing-rule]'), 'no phase and no rule');
      assert.equal(select.value, 'template:doors');
      select.value = 'template:rooms'; select.dispatchEvent(new Event('change'));
      await waitFor(async () => { const d = (await drawings.read(m.id)).drawings[2]; return d.kind === 'schedule' && d.schedule.name === t('schedule.template.rooms'); }, 10000, 'the choice kept');
      const about = t('drawing.form.sheet.schedule', { paper: 'A3', n: first.length + 2, of: first.length + 3, rows: '2' });
      await waitFor(() => host.querySelector('[data-drawing-about]').textContent === about && host.querySelector('[data-drawing-preview]').src.startsWith('blob:'), 10000, 'the preview');
      assert.ok((await (await form.blob('svg')).text()).includes('201'), 'the rooms\' numbers');
    } finally { if (form) form.dispose(); host.remove(); await datasets.remove(m.id); }
  }, 120000);

  test('spreadsheets: a text that looks like a formula stays a text, and an ODS file\'s formula gives its value', async (assert) => {
    const datasets = D.require('data/datasets');
    const texts = ['=1+1', '+46 8 123', '@SUM(A1)', '-5 grader', '=HYPERLINK("http://example.invalid";"x")', 'of:=[.A1]'];
    const ds = await datasets.create({ name: 'Formellika texter', columns: [{ name: '=rubrik', type: 'text' }], rows: texts.map((x) => [x]) });
    try {
      await D.assets.loadVendorScript('vendor/sheetjs/xlsx.full.min.js');
      const XLSX = /** @type {any} */ (globalThis).XLSX;
      const excel = await D.ensure(['import'], () => D.require('io/importers/excel'));
      for (const format of ['xlsx', 'ods']) {
        const blob = (await D.require('io/export').exportDataset(ds.id, format)).blob;
        const cells = Object.entries(XLSX.read(new Uint8Array(await blob.arrayBuffer()), { type: 'array', cellFormula: true }).Sheets.Data).filter(([k]) => !k.startsWith('!')).map(([, c]) => c);
        assert.equal(cells.length, texts.length + 1, format);
        assert.ok(cells.every((c) => c.t === 's' && !c.f), format + ': ' + JSON.stringify(cells));
        const back = await excel.parse(new File([blob], 'x.' + format), { header: true });
        // The apostrophe that keeps a spreadsheet from running the text may stand before it.
        assert.deepEqual(back.rows.map((r) => String(r[0]).replace(/^'/, '')), texts, format);
      }
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, { '!ref': 'A1:A2', A1: { t: 's', v: 'summa' }, A2: { t: 'n', v: 7, f: '3+4' } }, 'Data');
      const read = await excel.parse(new File([XLSX.write(wb, { bookType: 'ods', type: 'array' })], 'formel.ods'), { header: true });
      assert.deepEqual([read.columns, Number(read.rows[0][0])], [['summa'], 7], 'the value, not the formula');
    } finally { await datasets.remove(ds.id); }
  }, 60000);
})();

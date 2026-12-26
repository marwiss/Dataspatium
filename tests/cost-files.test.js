// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a calculation read from a spreadsheet (P-955): io/cost-files, data/cost-import, and Läs in kalkyl in Kostnader.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixture = D.require('tests/strip-fixture');
  const ROWS = [['Kalkyl hus'], [], ['Kod', 'Benämning', 'Mängd', 'Enh.', 'À-pris (kr)', 'Summa'], ['1', 'Stomme', null, null, null, '36 000'], ['1.1', 'Vägg', '24,5', 'm2', '1 200,00', '29 400'], ['1.2', 'Dörr', 3, 'st', 2200, 6600], ['1.3', 'Städ', '1', 'omg', '500', ''], ['', 'Summa', '', '', '', '36000']];
  const options = (form, more) => Object.assign({ target: null, name: 'K', currency: 'SEK', prices: false, room: 200, words: { quantity: 'Mängd', category: 'Pris' }, fits: form.fits, unitOf: form.unitOf }, more || {});

  test('cost files: the heading is found, numbers and units as they are written, and rows of sums left out', async (assert) => {
    const files = await D.ensure(['ai'], () => D.require('io/cost-files')); const got = files.readRows(ROWS, 'kalkyl');
    assert.deepEqual(got.items.map((x) => [x.code, x.name, x.parent, x.quantity, x.unit, x.rate, x.total]), [['1', 'Stomme', null, null, '', null, 36000], ['1.1', 'Vägg', 0, 24.5, 'm2', 1200, 29400], ['1.2', 'Dörr', 0, 3, 'pcs', 2200, 6600], ['1.3', 'Städ', 0, 1, null, 500, null]]);
    assert.equal(got.sums, 1);
    assert.deepEqual(['1 234,50', '1.234,50', '1,234.50', '1234.5', '95 kr', 'SEK 7', '-3', 'x', ''].map(files.numberOf), [1234.5, 1234.5, 1234.5, 1234.5, 95, 7, -3, null, null]);
    assert.deepEqual([got.unread, files.readRows([['Namn', 'Mängd', 'Pris'], ['Vägg', 'abc', 10], ['Dörr', '–', 10], ['Tak', 2, 10]], 'k').unread], [[], [2]], 'a quantity that is no number is told (P-1538)');
    assert.equal(files.readRows([['a', 'b'], [1, 2]], 'x'), null, 'no calculation');
    const csv = await files.read(new File(['Post;Antal;Enhet;Pris\nVägg;2;m²;10,5\n'], 'k.csv')); assert.deepEqual([csv.name, csv.items[0].name, csv.items[0].quantity, csv.items[0].unit, csv.items[0].rate], ['k', 'Vägg', 2, 'm2', 10.5]);
    await assert.throws(() => files.read(new File(['a;b\n1;2\n'], 'n.csv')));
    return 'ok';
  }, 60000);

  test('cost files: a German bill is read by its headings, units and sums, and a point divides thousands where decimals have a comma (P-2732)', async (assert) => {
    const files = await D.ensure(['ai'], () => D.require('io/cost-files'));
    const got = files.readRows([['LV Haus'], ['Pos.-Nr.', 'Kurztext', 'Menge', 'ME', 'EP in EUR', 'GP (EUR)'], ['1', 'Rohbau', '', '', '', ''], ['1.1', 'Wand', '1.250', 'qm', '1.234,50 €', '2.500'], ['1.2', 'Tür', '3', 'Stück', '850', '2.550,00'], ['', 'Zwischensumme', '', '', '', '5.050'], ['', 'Gesamtabbruch', '1', 'psch', '100', '100'], ['', 'Summe Rohbau:', '', '', '', '1']], 'LV');
    assert.deepEqual(got.items.map((x) => [x.code, x.name, x.parent, x.quantity, x.unit, x.rate, x.total]), [['1', 'Rohbau', null, null, '', null, null], ['1.1', 'Wand', 0, 1250, 'm2', 1234.5, 2500], ['1.2', 'Tür', 0, 3, 'pcs', 850, 2550], ['', 'Gesamtabbruch', null, 1, null, 100, 100]]);
    assert.deepEqual([got.sums, got.unread], [2, []]);
    assert.equal(files.readRows([['Name', 'Quantity'], ['Wall', '1.250']], 'k').items[0].quantity, 1.25, 'a point stays a decimal where nothing in the sheet says otherwise');
    return 'ok';
  }, 60000);

  test('cost import: a new schedule as steps the write tools take, and a file read again shows only what differs', async (assert) => {
    await D.ensure(['ai']);
    const files = D.require('io/cost-files'); const importer = D.require('data/cost-import'); const form = D.require('ui/bearbeta/cost-item-form'); const costs = D.require('data/model-costs'); const w = D.require('ai/write-tools');
    const fresh = importer.diff(files.readRows(ROWS, 'kalkyl'), { schema: 'IFC4', schedules: [], items: new Map() }, options(form));
    assert.deepEqual([fresh.steps.map((x) => x.tool), fresh.whole], [['create_cost_schedule', 'create_cost_item', 'create_cost_item', 'create_cost_item', 'create_cost_item'], 1], 'a unit no quantity has makes a price for the whole');
    assert.deepEqual([fresh.steps[1].args.values, fresh.steps[2].args.parent, fresh.steps[2].args.values], [null, 'new-2', [{ amount: 1200, unit_basis: { value: 1, unit: 'm2' } }]], 'a heading is the sum of its parts');
    const cs = w.create('x'); for (const x of fresh.steps) { const out = w.call(cs, x.tool, x.args); assert.ok(out.ok, JSON.stringify(out)); }
    const both = importer.diff(files.readRows([['Kod', 'Namn', 'Mängd', 'Enhet', 'Pris'], ['6', 'Fasad', 186, 'm2', 245], ['6.1', 'Ställning', 4, 'st', 3800]], 'k'), { schema: 'IFC4', schedules: [], items: new Map() }, options(form));
    assert.deepEqual([both.steps[1].args.quantities, both.steps[2].args.parent], [[{ name: 'Mängd', value: 186, unit: 'm2' }], 'new-2'], 'a post with a price of its own keeps its quantity though it has parts');
    // The model's own schedule: what is the same says nothing, what the elements decide is left to them.
    const model = await costs.load(fixture.file(["#5=IFCWALL('0Wall00000000000000005',$,'A',$,$,$,$,$,$);"].concat(fixture.COSTS(5)))); const head = ['Kod', 'Namn', 'Mängd', 'Enhet', 'Pris'];
    const again = (rows, more) => importer.diff(files.readRows([head].concat(rows), 'Kalkyl'), model, options(form, Object.assign({ target: 9501, currency: null }, more)));
    assert.equal(importer.targetOf(model, 'kalkyl'), 9501);
    const same = again([['1.1', 'Yttervagg', 10, 'm2', 1000], ['1.2', 'Stad', 2, 'st', 500]]); assert.deepEqual([same.steps, same.same, same.rows], [[], 2, []]);
    const got = again([['1.1', 'Yttervagg', 12, 'm2', 1100], ['1.3', 'Målning', 20, 'm2', 180]]);
    assert.deepEqual([got.rows.map((r) => [r.kind, r.code]), got.follows, got.gone.map((k) => k.identification), got.steps[0].tool], [[['changed', '1.1'], ['made', '1.3']], 1, ['1.2'], 'edit_cost_item']);
    assert.deepEqual([got.rows[0].was.rate, got.rows[0].now.rate, got.rows[0].now.quantity, got.steps[0].args.quantities], [1000, 1100, 10, undefined]);
    assert.deepEqual(again([['1.2', 'Stad', 2, 'st', 550]], { currency: 'SEK' }).steps.map((x) => x.tool), ['set_units', 'edit_cost_item'], 'a model without a currency gets one with its amounts');
    const prices = again([['1.2', 'Annat namn', 9, 'st', 650], ['9', 'Okänd', 1, 'st', 1]], { prices: true });
    assert.deepEqual([prices.steps.map((x) => x.args), prices.lost.length, prices.gone.length], [[{ item: 9512, values: [{ amount: 650 }] }], 1, 0], 'a price list changes prices alone');
    return 'ok';
  }, 60000);

  test('cost import: a file read again moves the items to the place they have there, with as few steps as it takes (P-1355)', async (assert) => {
    await D.ensure(['ai']); const files = D.require('io/cost-files'); const importer = D.require('data/cost-import'); const form = D.require('ui/bearbeta/cost-item-form'); const w = D.require('ai/write-tools');
    /** A model's schedule from [id, code, parent] in order. @param {any[]} list */
    const modelOf = (list) => { const items = new Map(list.map(([id, code, parent]) => [id, { id, guid: 'g' + id, name: 'Post ' + code, identification: code, description: '', parent: parent || null, children: /** @type {number[]} */ ([]), schedule: 9, values: [], quantities: [], elements: [], quantity: null, unit: '', rate: null, total: null }])); const roots = []; for (const k of items.values()) { if (k.parent) items.get(k.parent).children.push(k.id); else roots.push(k.id); } return { schema: 'IFC4', currency: 'SEK', schedules: [{ id: 9, name: 'K', roots }], items }; };
    const read = (/** @type {any[]} */ rows) => files.readRows([['Nivå', 'Kod', 'Namn', 'Mängd', 'Enhet', 'Pris']].concat(rows.map(([level, code]) => [level, code, 'Post ' + code, '', '', ''])), 'K');
    const moves = (/** @type {any} */ model, /** @type {any} */ file, more = {}) => { const got = importer.diff(file, model, options(form, Object.assign({ target: 9, currency: null }, more))); return { got, steps: got.steps.map((/** @type {any} */ x) => { assert.equal(x.tool === 'edit_cost_item' || x.tool === 'create_cost_item', true); const { item, before, parent, schedule } = x.args; return x.tool === 'create_cost_item' ? 'new' : [item, before ? 'before ' + before : parent ? 'in ' + parent : 'last ' + schedule].join(' '); }) }; };
    const model = modelOf([[1, 'A'], [2, 'B', 1], [3, 'C', 1], [4, 'D', 1], [5, 'E']]); const same = [[1, 'A'], [2, 'B'], [2, 'C'], [2, 'D'], [1, 'E']];
    assert.deepEqual(moves(model, read(same)).steps, []);
    // One last among its sisters goes first, by one step; another goes into another heading.
    const order = moves(model, read([[1, 'A'], [2, 'D'], [2, 'B'], [2, 'C'], [1, 'E']])); assert.deepEqual([order.steps, order.got.moved, order.got.same, order.got.rows.map((/** @type {any} */ r) => [r.kind, r.code, r.to])], [['4 before 2'], 1, 4, [['moved', 'D', { name: null }]]]);
    const into = moves(model, read([[1, 'A'], [2, 'B'], [2, 'D'], [1, 'E'], [2, 'C']])); assert.deepEqual([into.steps, into.got.rows[0].to], [['3 in 5'], { name: 'Post E' }]);
    assert.deepEqual(moves(model, read([[1, 'A'], [2, 'B'], [2, 'C'], [1, 'D'], [1, 'E']])).steps, ['4 before 5'], 'out of its heading');
    // A heading and its part that change places: the inner one out first, so that nothing is moved into itself.
    assert.deepEqual(moves(model, read([[1, 'B'], [2, 'A'], [3, 'C'], [3, 'D'], [1, 'E']])).steps, ['2 before 5', '1 in 2']);
    // A new one between two is made and put in its place; what the file lacks stays between the others; each step is one the tools take.
    const fresh = moves(model, read([[1, 'A'], [2, 'B'], [2, 'N'], [2, 'D'], [1, 'E']])); assert.deepEqual([fresh.steps, fresh.got.moved, fresh.got.gone.map((/** @type {any} */ k) => k.identification)], [['new', 'new-1 before 4'], 0, ['C']]);
    const cs = w.create('x'); for (const x of [...fresh.got.steps, ...into.got.steps]) { const out = w.call(cs, x.tool, x.args); assert.ok(out.ok, JSON.stringify(out)); }
    // A list without headings, or one that lacks an item's own, says nothing of where they stand; a price list neither.
    assert.deepEqual([moves(model, read([[1, 'B'], [1, 'C'], [1, 'E']])).steps, moves(model, read([[1, 'B'], [1, 'E'], [2, 'D']])).steps, moves(model, read([[1, 'E'], [1, 'A']]), { prices: true }).steps], [[], ['4 in 5'], []]);
    return 'ok';
  }, 60000);

  test('costs in Bearbeta: Läs in kalkyl shows what a file changes before it becomes steps in Ändringar', async (assert) => {
    await fixture.open('costs5d', async ({ root, q, steps, bare }) => {
      q('[data-cost-file-open]').click(); await fixture.waitFor(() => q('[data-cost-file-pick]'), 5000, 'Läs in kalkyl');
      const files = D.require('platform/files'); const keep = files.pick;
      files.pick = async () => [new File(['Kod;Benämning;Mängd;Enhet;À-pris\n1.1;Yttervagg;10;m2;1100\n1.2;Stad;3;st;500\n1.3;Målning;20;m2;180\n'], 'Kalkyl.csv', { type: 'text/csv' })];
      try { q('[data-cost-file-pick]').click(); await fixture.waitFor(() => q('[data-cost-file-diff="4"]'), 10000, 'the difference: the currency the model lacks, and three items'); } finally { files.pick = keep; }
      assert.equal(q('[data-cost-file-target]').value, '9501', 'the schedule of the same name');
      assert.deepEqual(Array.from(root.querySelectorAll('[data-cost-file-row]')).map((x) => x.getAttribute('data-cost-file-row')), ['changed', 'changed', 'made']);
      assert.equal(bare('[data-cost-file]'), 0, 'every button has its tip');
      assert.equal(root.querySelectorAll('[data-ai-changes] li').length, 0, 'nothing before it is asked for');
      q('[data-cost-file-add]').click();
      await steps(4); // the currency the model lacks, and the three items
      q('[data-cost-file-add]').click();
      await fixture.waitFor(() => !q('[data-cost-file-error]').hidden, 5000, 'told that the steps wait');
    });
    return 'ok';
  }, 240000);
})();

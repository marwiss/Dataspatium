// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the hand's way into the core's repairs and changes (P-672): Ändra … in Struktur (ui/bearbeta/structure-change) and the
 * tool Reparera (ui/bearbeta/repair-tool): what is offered, the steps, and that the write tools take each and describe it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ai = () => new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
  const guid = (n) => '2O2Fr$t4X7Zf8NOew3F' + String(n).padStart(3, '0');
  const NODES = { 1: { c: 'IfcProject', n: 'P', g: guid(1), s: 1 }, 2: { c: 'IfcSite', n: 'Tomt', g: guid(2), s: 1 }, 3: { c: 'IfcBuilding', n: 'Hus A', g: guid(3), s: 1 }, 4: { c: 'IfcBuilding', n: 'Hus B', g: guid(4), s: 1 },
    5: { c: 'IfcBuildingStorey', n: 'Plan 1', g: guid(5), s: 1, z: 0 }, 6: { c: 'IfcBuildingStorey', n: 'Plan 1 UK', g: guid(6), s: 1, z: -0.2 }, 7: { c: 'IfcBuildingStorey', n: 'Plan 1', g: guid(7), s: 1, z: 0 },
    8: { c: 'IfcZone', n: 'Lgh 1', g: guid(8) }, 9: { c: 'IfcZone', n: 'Trapphus', g: guid(9) }, 10: { c: 'IfcGroup', n: 'Etapp', g: guid(10) }, 11: { c: 'IfcDistributionSystem', n: 'LB01', g: guid(11) }, 12: { c: 'IfcAsset', n: 'Pump', g: guid(12) },
    13: { c: 'IfcDuctSegment', n: 'Kanal', g: guid(13), x: 1 }, 14: { c: 'IfcSensor', n: 'Givare', g: guid(14), x: 1 }, 15: { c: 'IfcMaterial', n: 'Tegel' } };
  const READ = { schema: 'IFC4', nodes: NODES, structures: { spatial: [[1, 2], [2, 3], [2, 4], [3, 5], [3, 6], [4, 7]] } };
  const row = (id) => Object.assign({ id }, NODES[id]);

  test('structure change: each row offers what the core can change of it, and only where IFC lets it', async (assert) => {
    await ai();
    const change = D.require('ui/bearbeta/structure-change'); const t = D.require('ui/i18n').t;
    const ids = (id, schema = 'IFC4') => change.choicesFor(row(id), { schema }).map((c) => c.id.replace('change-', ''));
    assert.deepEqual([ids(5), ids(3), ids(8), ids(12), ids(13), ids(15), ids(1)], [['storey', 'merge', 'move', 'also'], ['move', 'hold', 'also'], ['members', 'parent'], ['members', 'parent', 'asset'], ['nest'], ['surface'], []]);
    assert.deepEqual([ids(13, 'IFC2X3'), ids(12, 'IFC2X3')], [[], ['members', 'parent']], 'IFC2X3 nests no elements and has other assets');
    for (const id of Object.keys(NODES)) for (const c of change.choicesFor(row(Number(id)), { schema: 'IFC4' })) assert.ok(c.label !== 'model.structure.' + c.id && c.tip && change.is(c.id), c.id);
    const to = (what, id) => change.targetsOf(what, row(id), READ).map((n) => n.id);
    assert.deepEqual([to('merge', 5), to('merge', 7), to('move', 5), to('parent', 8), to('parent', 11)], [[6], [], [4, 6, 7], [9, 10], [10]], 'the building\'s own storeys, the other building and a storey it is part of, a zone or a plain group');
    assert.equal(change.stepFor('merge', row(5), { target: '' }, []).error, t('model.structure.change.choose.first'));
    assert.equal(change.stepFor('members', row(8), {}, [row(8)]).error, t('model.structure.change.mark'), 'never the row itself');
    assert.equal(change.stepFor('storey', row(5), { name: 'Plan 1', contents: 'move' }, []).error, t('model.structure.change.nothing'));
  }, 30000);

  test('structure change: the steps are ones the write tools take and describe', async (assert) => {
    await ai();
    const change = D.require('ui/bearbeta/structure-change'); const writeTools = D.require('ai/write-tools');
    const cs = writeTools.create('structure-change');
    const go = (id, on, v, marked = []) => {
      const step = change.stepFor(id, row(on), v, marked.map(row));
      assert.ok(!step.error, id + ': ' + step.error);
      const out = writeTools.call(cs, step.tool, step.args);
      assert.ok(out.ok, id + ': ' + JSON.stringify(out));
      const op = cs.ops[cs.ops.length - 1]; const line = writeTools.describe(op);
      assert.ok(line && !/\{\w+\}/.test(line) && !line.includes('ai.change.'), 'described: ' + line);
      return op;
    };
    assert.deepEqual(go('storey', 5, { name: 'Bottenplan', elevation: '0,15', contents: 'stay' }), { tool: 'edit_storey', storey: guid(5), name: 'Bottenplan', elevation: 0.15, contents: 'stay' });
    assert.deepEqual(go('merge', 6, { target: guid(5) }), { tool: 'merge_storeys', ids: [guid(6)], into: guid(5), confirm: true });
    const moved = go('move', 5, { target: guid(4) }); assert.deepEqual([moved.id, moved.parent, moved.keep_place], [guid(5), guid(4), true]);
    const held = go('hold', 3, {}, [13]); assert.deepEqual([held.tool, held.ids, held.container], ['assign', [guid(13)], guid(3)]);
    // G359: a part stands where its whole does, said before the preview, and the core's own words in the app's language.
    const parted = { nodes: { 77: { c: 'IfcStair', n: 'Trappa', g: guid(77), x: 1 }, 78: { c: 'IfcStairFlight', n: 'Trappa 1', g: guid(78), x: 1 } }, structures: { assemblies: [[77, 78]] } };
    const flight = Object.assign({ id: 78 }, parted.nodes[78]); const where = { id: 3, c: 'IfcSpace', g: guid(3), n: '101' };
    assert.equal(/** @type {any} */ (change.stepFor('hold', where, {}, [flight], undefined, parted)).error, D.require('ui/i18n').t('model.structure.change.hold.part', { name: 'Trappa 1', whole: 'Trappa' }));
    assert.equal(/** @type {any} */ (change.stepFor('hold', where, {}, [Object.assign({ id: 77 }, parted.nodes[77])], undefined, parted)).tool, 'assign', 'the whole itself is put there');
    const words = await D.ensure(['ai'], () => D.require('ai/core-words'));
    assert.equal(words.wordsOf("#724 'Trappa 1' is a part of IfcStair #711 'Trappa' and is contained where that is; move the whole"), D.require('ui/i18n').t('core.err.hold.part', { element: "#724 'Trappa 1'", whole: "#711 'Trappa'" }));
    const inIt = go('members', 10, {}, [13, 14]); assert.deepEqual([inIt.id, inIt.ids, 'remove' in inIt], [guid(10), [guid(13), guid(14)], false]);
    assert.equal(go('members', 10, { out: true }, [13]).remove, true);
    assert.equal(go('parent', 8, { target: guid(9) }).parent, guid(9));
    assert.equal(go('parent', 8, { target: '-', keep: true }).parent, null);
    const asset = go('asset', 12, { identification: 'INV-7', original_value: '12 500,50', currency: 'sek' });
    assert.deepEqual([asset.identification, asset.original_value, asset.currency], ['INV-7', 12500.5, 'SEK']);
    assert.deepEqual([go('nest', 13, {}, [13, 14]).ids, go('nest', 14, { out: true }).host], [[guid(14)], null]);
    const look = go('surface', 15, { colour: '#aa5533', transparency: '25', reflectance: 'MATT' });
    assert.deepEqual([look.material, look.surface.colour.toLowerCase(), look.surface.transparency], ['Tegel', '#aa5533', 0.25]);
  }, 30000);

  test('structure change: the app\'s own colour chart gives a material\'s colour, each tone as light in every hue', async (assert) => {
    const chart = D.require('data/color-chart');
    assert.deepEqual([chart.hex(1, 0, 0), chart.hex(0, 0, 0)], ['#ffffff', '#000000']);
    const all = chart.ROWS.flat().map((x) => x.hex);
    assert.ok(all.length === 48 && new Set(all).size === 48 && all.every((x) => /^#[0-9a-f]{6}$/.test(x)), 'different colours: ' + all.join(' '));
    assert.ok(chart.ROWS.flat().every((x) => !chart.nameOf(x).includes('colorchart.')), 'each has a name');
    const made = []; const add = (tool, args) => { made.push([tool, args]); return {}; };
    const form = D.require('ui/bearbeta/structure-change').create({ choice: 'change-surface', row: { id: 15, c: 'IfcMaterial', n: 'Tegel' }, add });
    document.body.append(form.el);
    try {
      const cell = /** @type {any} */ (form.el.querySelectorAll('[data-color]')[12]); cell.click();
      await form.make();
      assert.equal(made[0][1].surface.colour, cell.getAttribute('data-color'));
      assert.equal(cell.getAttribute('aria-pressed'), 'true');
    } finally { form.destroy(); }
  }, 30000);

  test('structure change: the form shows the targets, says what is marked and gives its step', async (assert) => {
    await ai();
    if (typeof document === 'undefined') return 'skipped: no DOM';
    const change = D.require('ui/bearbeta/structure-change'); const added = []; let done = 0;
    const form = change.create({ choice: 'change-merge', row: row(5), read: READ, add: (tool, args) => { added.push([tool, args.into]); return { ok: true }; }, onDone: () => { done++; } });
    document.body.appendChild(form.el);
    try {
      const button = () => /** @type {any} */ (form.el.querySelector('[data-structure-change-add]'));
      button().click();
      assert.ok(form.el.querySelector('[data-structure-change-error]'), 'nothing chosen');
      const sel = /** @type {any} */ (form.el.querySelector('[data-structure-change-field="target"]'));
      sel.value = guid(6); sel.dispatchEvent(new Event('change'));
      assert.equal(await form.make(), true);
      assert.deepEqual([added, done], [[['merge_storeys', guid(6)]], 1]);
    } finally { form.destroy(); }
    const room = { id: 20, c: 'IfcSpace', n: 'Kök', g: guid(20), x: 1 };
    const refused = change.create({ choice: 'change-members', row: row(8), read: READ, marked: () => [room], add: () => ({ error: 'no' }) });
    assert.equal(await refused.make(), false);
    assert.ok(refused.el.querySelector('[data-structure-change-error]') && refused.el.querySelector('[data-structure-change-help]').textContent.includes('1'));
    refused.destroy();
    // G288, G291: the form follows what is marked, and takes only what the group can hold; taking out takes any.
    const word = D.require('ui/i18n').t; let chosen = /** @type {any[]} */ ([]); const put = [];
    const zone = change.create({ choice: 'change-members', row: row(8), read: READ, marked: () => chosen, add: (tool, args) => { put.push([tool, args.ids, args.remove]); return { ok: true }; } });
    const taken = () => zone.el.querySelector('[data-structure-change-taken]');
    assert.equal(await zone.make(), false); assert.equal(taken().textContent, word('model.structure.change.mark'));
    chosen = [row(13), room]; zone.sync();
    assert.deepEqual([taken().getAttribute('data-structure-change-taken'), !!zone.el.querySelector('[data-structure-change-error]')], ['1 1', false], 'the room counted, the duct left out, and the refusal gone');
    assert.ok(taken().textContent.includes(word('model.structure.change.left', { n: 1 })), taken().textContent);
    await zone.make(); zone.state.values.out = true; await zone.make();
    assert.deepEqual(put, [['set_group', [guid(20)], null], ['set_group', [guid(13), guid(20)], true]]); zone.destroy();
    const kinds = D.require('ui/bearbeta/structure-kinds'); chosen = []; const task = kinds.create({ choice: 'kind-to-task', row: { id: 30, c: 'IfcTask', n: 'Mura', g: guid(30) }, schema: 'IFC4', marked: () => chosen, add: () => ({ ok: true }) });
    assert.equal(await task.make(), false); chosen = [row(13)]; task.sync();
    assert.deepEqual([task.el.querySelector('[data-structure-kind-taken]').getAttribute('data-structure-kind-taken'), task.state.error], ['1', '']); task.destroy();
    // G293: the gloss in the app's words with IFC's own beside, and all of a look told in its step.
    const gloss = change.create({ choice: 'change-surface', row: row(15), read: READ, add: () => ({}) });
    assert.ok(gloss.el.querySelector('[data-structure-change-field="reflectance"]').options.some((x) => x.label === word('model.structure.change.reflectance.MATT') + ' (MATT)')); gloss.destroy();
    const writeTools = D.require('ai/write-tools'); const look = writeTools.call(writeTools.create('look'), 'set_material_style', { material: 'Tegel', surface: { colour: '#aa3322', transparency: 0.3, reflectance: 'MATT', roughness: null } });
    for (const part of ['#aa3322', word('ai.change.set_material_style.transparency', { n: 30 }), word('ai.change.set_material_style.reflectance', { name: word('model.structure.change.reflectance.MATT').toLowerCase() })]) assert.ok(String(look.description).includes(part), part + ': ' + JSON.stringify(look));
    // No other storey to merge with: that is said, and there is nothing to press.
    const alone = change.create({ choice: 'change-merge', row: row(7), read: READ, add: () => ({}) });
    assert.ok(alone.el.querySelector('[data-structure-change-add]').disabled && alone.el.querySelectorAll('[data-structure-change-help]').length === 1, 'nothing to merge with');
    alone.destroy();
    // The storey's height stands in its field, a wrong amount is told of as an amount, and an IfcSystem has only a designation.
    const t = D.require('ui/i18n').t; const had = Object.assign({}, row(5), { l: 'Bottenvåning', d: 'Mot gatan' });
    const full = change.create({ choice: 'change-storey', row: had, read: READ, add: () => ({}) }); const shown = (k) => /** @type {any} */ (full.el.querySelector(`[data-structure-change-field="${k}"]`)).value;
    assert.deepEqual([shown('long_name'), shown('description')], ['Bottenvåning', 'Mot gatan'], 'what the storey has stands in the fields (G360)'); full.destroy();
    const step = (v) => change.stepFor('storey', had, Object.assign({ name: had.n, long_name: 'Bottenvåning', description: 'Mot gatan', contents: 'move' }, v), []);
    assert.equal(step({}).error, t('model.structure.change.nothing')); assert.deepEqual([step({ long_name: 'Entréplan' }).args.long_name, step({ long_name: 'Entréplan' }).args.description, step({ description: '' }).args.description], ['Entréplan', null, ''], 'only what differs, and an emptied one goes');
    const storey = change.create({ choice: 'change-storey', row: Object.assign({}, row(5), { z: 2.7 }), read: READ, add: () => ({}) });
    assert.equal(storey.el.querySelector('[data-structure-change-field="elevation"]').getAttribute('placeholder'), D.require('ui/i18n').formatNumber(2.7)); storey.destroy();
    assert.equal(change.stepFor('asset', row(12), { original_value: 'dyrt' }, []).error, t('model.structure.change.err.amount', { field: t('model.structure.change.original_value') }));
    const named = (c) => change.choicesFor({ id: 90, c, g: guid(90), n: 'LB01' }, { schema: 'IFC4' }).find((x) => x.id === 'change-named').label;
    assert.deepEqual([named('IfcSystem'), named('IfcDistributionSystem')], [t('model.structure.change.named.system'), t('model.structure.change.named')]);
    const bridge = D.require('ui/bearbeta/structure-new'); const kind = bridge.SPATIAL && bridge.choicesFor({ id: 2, c: 'IfcSite', g: guid(2), n: 'Tomt' }, { structure: 'spatial', schema: 'IFC4X3', sites: 1 }).find((x) => /Bridge/.test(x.id));
    assert.ok(kind, 'a bridge can be put on the site');
    const made = bridge.create({ choice: kind.id, row: { id: 2, c: 'IfcSite', g: guid(2), n: 'Tomt' }, schema: 'IFC4X3', marked: () => [], add: () => ({}), predefined: () => Promise.resolve(['GIRDER', 'USERDEFINED']) });
    for (let i = 0; i < 50 && !made.el.querySelector('[data-structure-new-field="predefined"]'); i++) await new Promise((r) => setTimeout(r, 20));
    assert.ok(made.el.querySelector('[data-structure-new-field="predefined"]').options.some((x) => x.value === 'GIRDER' && x.label === t('model.structure.predefined.IfcBridge.GIRDER') + ' (GIRDER)'), 'the kinds in words with IFC\'s own in brackets'); made.destroy();
    // The words of a spatial class are its own, and the core's refusal and note are said in the app's language.
    const words = D.require('data/model-structure').kindWords;
    // The parts of roads, railways, bridges and marine facilities too (P-1837), every kind the standard has.
    await D.ensure(['kontrollera', 'issues'], () => true);
    for (const [cls, n] of [['IfcRoadPart', 24], ['IfcRailwayPart', 9], ['IfcBridgePart', 10], ['IfcMarinePart', 24], ['IfcFacilityPartCommon', 8]]) {
      const kinds = (await bridge.predefinedTypes('IFC4X3', cls)).filter((x) => !/^(USERDEFINED|NOTDEFINED)$/.test(x));
      assert.ok(kinds.length === n && kinds.every((x) => words(cls, x) && words(cls, x) !== x), `${cls}: ${kinds.length}, without words: ${kinds.filter((x) => !words(cls, x) || words(cls, x) === x)}`);
    }
    const core = D.require('ai/core-words');
    assert.deepEqual([words('IfcBridge', 'GIRDER'), words('IfcSpace', 'GFA')], [t('model.structure.predefined.IfcBridge.GIRDER'), t('model.structure.predefined.IfcSpace.GFA')]);
    assert.deepEqual([core.wordsOf('every room the walls enclose has a space already'), core.noteOf('GRF003: the model has a facility but no coordinate reference system')], [t('core.err.rooms.all'), t('core.note.crs')]);
  }, 30000);

  test('repair tool: each repair is a step the write tools take, over the elements chosen or the whole model', async (assert) => {
    await ai();
    const repair = D.require('ui/bearbeta/repair-tool'); const writeTools = D.require('ai/write-tools'); const t = D.require('ui/i18n').t;
    const base = { repair: 'fill', openings: true, first: 'left', shape: 'Body', by: 'tag', library: 'ds-1' };
    const cs = writeTools.create('repair');
    for (const kind of Object.keys(repair.REPAIRS)) {
      const step = repair.stepFor(Object.assign({}, base, { repair: kind }), [21, 22]);
      const out = writeTools.call(cs, step.tool, step.args);
      assert.ok(out.ok, kind + ': ' + JSON.stringify(out));
      assert.deepEqual([cs.ops[cs.ops.length - 1].tool, cs.ops[cs.ops.length - 1].ids], [repair.REPAIRS[kind], [21, 22]]);
      const none = repair.stepFor(Object.assign({}, base, { repair: kind }), []);
      if (['geometry', 'guids', 'earlier'].includes(kind)) assert.ok(writeTools.call(cs, none.tool, none.args).ok && !('ids' in cs.ops[cs.ops.length - 1]), kind + ' over the model');
      else assert.equal(none.error, t('model.edit.repair.pick'));
    }
    assert.equal(repair.stepFor(Object.assign({}, base, { repair: 'stacked' }), [21]).error, t('model.edit.repair.two'));
    assert.equal(repair.stepFor(Object.assign({}, base, { repair: 'earlier', library: '' }), [21]).error, t('model.edit.repair.library.choose'));
    // Clicks: a door and then its wall.
    const made = []; const s = { tool: 'repair', group: [], picked: null, error: '' };
    const tool = repair.create({ s, add: (name, args) => { made.push([name, args]); return true; }, render: () => {}, marked: () => [], letGo: () => { s.group = []; s.picked = null; } });
    tool.click({}, 31);
    assert.equal(tool.step(), 'model.edit.repair.host');
    tool.click({}, 40);
    assert.deepEqual([made, s.group], [[['attach_fill', { ids: [31], host: 40 }]], []]);
    tool.state.repair = 'stacked'; tool.click({}, 1); tool.click({}, 2); tool.click({}, 3); tool.click({}, 2);
    assert.deepEqual(s.group, [1, 3], 'a second click lets go');
  }, 30000);
})();

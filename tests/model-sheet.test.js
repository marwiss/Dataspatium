// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for Kalkylark in Bearbeta's model view (data/model-sheet): the elements as a sheet with the GlobalId first, the attributes,
 * the properties as Set.Property and the read-only columns in brackets; a sheet read back as steps of the change set grouped by
 * class, storey and the same values, with unknown GlobalIds, blank cells, "–" and "NA" counted or skipped; the refusal of more steps
 * than a change set holds; the round trip through Excel and CSV; and the menu Kalkylark adding the steps to Ändringar.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const fixtures = D.require('tests/fixtures/ifc');
  const importer = D.require('io/import');
  const datasets = D.require('data/datasets');
  const model = D.require('data/model');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  async function withApp(fn) {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      return await fn(shell, root);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }
  let ds = null;
  const made = [];
  /** The house with three walls on each of its two storeys, a slab and a door on the first. */
  async function house() {
    if (!ds) ds = await importer.run(fixtures.ifcFile({ walls: 3 }), { format: 'model' }, null, 'Kalkylark-hus');
    return ds;
  }
  const byName = async (name) => (await model.rowsOf(ds.id, `select rowid, * from data where namn = '${name}'`))[0];
  /** The sheet of the whole model, as rows of objects by header. */
  async function sheetObjects(options) {
    const table = await D.require('data/model-sheet').rowsOf(ds.id, options);
    return { table, objects: table.rows.map((r) => Object.fromEntries(table.columns.map((c, i) => [c, r[i]]))) };
  }
  /**
   * The edits of the tests: every wall but 2.1 to EI90, wall 1.1 not load bearing, 1.2 renamed, 2.2 another U-value with a decimal
   * comma, 1.3 a property of a set of its own, the slab another class and the door to Plan 2; blanks, "–", "NA" and a value equal
   * to the model's change nothing.
   */
  async function edited() {
    const { table, objects } = await sheetObjects();
    const at = (name) => objects.find((o) => o.namn === name);
    for (const name of ['Vägg 1.1', 'Vägg 1.2', 'Vägg 1.3', 'Vägg 2.2', 'Vägg 2.3']) at(name)['Pset_WallCommon.FireRating'] = 'EI90';
    at('Vägg 2.1')['Pset_WallCommon.FireRating'] = '–';
    at('Vägg 2.1').beskrivning = 'NA';
    at('Vägg 2.1').tagg = '';
    at('Vägg 1.1')['Pset_WallCommon.LoadBearing'] = 'falskt';
    at('Vägg 2.3')['Pset_WallCommon.LoadBearing'] = 'TRUE';
    at('Vägg 1.2').namn = 'Vägg A';
    at('Vägg 2.2')['Pset_WallCommon.ThermalTransmittance'] = '0,2';
    at('Vägg 1.3')['SE-TEST-1_Egna.Kod'] = 'K1';
    at('Vägg 1.3').material = 'Betong';
    at('Bjälklag ÅÄÖ').typ = 'IfcCovering';
    at('Dörr 1').vaning = 'Plan 2';
    objects.push({ guid: '0000000000000000000000', namn: 'Okänd' }, { guid: '', namn: 'Utan GlobalId' });
    return { table, objects };
  }

  test('model sheet: the elements as a sheet, GlobalId first, properties as Set.Property, read-only columns in brackets', async (assert) => {
    await house();
    const { table, objects } = await sheetObjects();
    assert.deepEqual(table.columns.slice(0, 8), ['guid', 'typ', 'namn', 'beskrivning', 'objekttyp', 'tagg', 'vaning', '[typnamn]'], 'the first columns: ' + table.columns.slice(0, 8).join(', '));
    for (const c of ['Pset_WallCommon.FireRating', 'Pset_WallCommon.LoadBearing', 'Pset_WallCommon.ThermalTransmittance', 'Typens egenskaper.Tillverkare', '[Qto_WallBaseQuantities.NetVolume]']) assert.ok(table.columns.includes(c), c + ' in ' + table.columns.join(', '));
    assert.ok(table.columns.indexOf('Pset_WallCommon.FireRating') < table.columns.indexOf('[Qto_WallBaseQuantities.NetVolume]'), 'the properties before the quantities');
    const count = (await model.rowsOf(ds.id, 'select count(*) as n from data'))[0].n;
    assert.equal(table.rows.length, count, 'one row per element');
    const wall = objects.find((o) => o.namn === 'Vägg 1.1');
    assert.equal(wall.guid, (await byName('Vägg 1.1')).guid, 'the GlobalId');
    assert.equal(wall.vaning, 'Plan 1');
    assert.equal(wall['Pset_WallCommon.FireRating'], 'EI60', 'a label as text');
    assert.equal(wall['Pset_WallCommon.LoadBearing'], true, 'a boolean as a boolean');
    assert.equal(wall['Pset_WallCommon.ThermalTransmittance'], 0.17, 'a measure as a number');
    assert.equal(wall['Typens egenskaper.Tillverkare'], 'Testfabriken', 'a property from the type');
    assert.equal(wall['[Qto_WallBaseQuantities.NetVolume]'], 2, 'the quantity');
    const door = objects.find((o) => o.namn === 'Dörr 1');
    assert.equal(door['Pset_WallCommon.FireRating'], null, 'the door has no wall property');
    // The marked elements, or those the filter finds.
    const one = await sheetObjects({ ids: [Number((await byName('Vägg 1.1')).id)] });
    assert.deepEqual(one.objects.map((o) => o.namn), ['Vägg 1.1'], 'only the ids given');
    const upper = await sheetObjects({ where: model.whereOf({ vaning: 'Plan 2' }, false, []) });
    assert.deepEqual(upper.objects.map((o) => o.namn).sort(), ['Vägg 2.1', 'Vägg 2.2', 'Vägg 2.3'], 'the filter\'s elements');
  }, 30000);

  test('model sheet: a room\'s LongName has a column of its own and comes back as a step', async (assert) => {
    const sheet = D.require('data/model-sheet');
    const rooms = await importer.run(fixtures.ifcFile({ spaces: true }), { format: 'model' }, null, 'Kalkylark-rum');
    try {
      const table = await sheet.rowsOf(rooms.id);
      const objects = table.rows.map((r) => Object.fromEntries(table.columns.map((c, i) => [c, r[i]])));
      const kitchen = objects.find((o) => o.typ === 'IfcSpace' && o.namn === '101');
      const wall = objects.find((o) => o.typ === 'IfcWall');
      assert.deepEqual([kitchen.langt_namn, kitchen.tagg], ['Kök', null], 'the long name, and no tag');
      assert.ok(wall.tagg && wall.langt_namn === null, 'the wall has its tag and no long name');
      assert.equal((await sheet.stepsFrom(rooms.id, table)).steps.length, 0, 'an unchanged sheet changes nothing');
      const diff = await sheet.stepsFrom(rooms.id, [{ guid: kitchen.guid, langt_namn: 'Kök och matplats' }, { guid: wall.guid, langt_namn: 'Vägg' }]);
      const id = Number((await model.rowsOf(rooms.id, "select id from data where guid = '" + kitchen.guid + "'"))[0].id);
      assert.deepEqual(diff.steps, [{ tool: 'set_attributes', args: { items: [{ id, long_name: 'Kök och matplats' }] } }], JSON.stringify(diff.steps));
      assert.equal(diff.noLongName, 1, 'the wall\'s is counted and skipped');
      const moved = await sheet.stepsFrom(rooms.id, [{ guid: kitchen.guid, vaning: 'Plan 9' }, { guid: wall.guid, vaning: 'Plan 9' }]);
      assert.deepEqual([moved.noStorey, moved.steps.length, moved.steps[0].args.ids.length], [1, 1, 1], 'a room\'s storey is said and skipped, the wall\'s is a step');
      const walls = await sheet.rowsOf(rooms.id, { where: "typ = 'IfcWall'" });
      assert.ok(!walls.columns.includes('langt_namn'), 'no such column for walls alone');
    } finally { await datasets.remove(rooms.id); }
  }, 30000);

  test('model sheet: a sheet read back becomes grouped steps, by GlobalId, with blanks and unknown rows skipped', async (assert) => {
    await house();
    const sheet = D.require('data/model-sheet');
    const { table, objects } = await edited();
    const id = async (name) => Number((await byName(name)).id);
    const diff = await sheet.stepsFrom(ds.id, objects);
    assert.ok(!diff.error, 'no error: ' + diff.error);
    assert.equal(diff.unknown, 1, 'one GlobalId the model lacks');
    assert.equal(diff.noGuid, 1, 'one row without a GlobalId');
    assert.equal(diff.changed, 7, 'seven elements changed');
    assert.equal(diff.unchanged, table.rows.length - 7, 'the rest unchanged, wall 2.1 too');
    assert.deepEqual(diff.ignored, ['material'], 'a column that cannot be written back is named');
    assert.deepEqual(diff.steps.map((s) => s.tool), ['change_class', 'set_attributes', 'assign', 'set_properties', 'set_properties', 'set_properties', 'set_properties'], 'the steps in order: ' + diff.steps.map((s) => s.tool).join(', '));
    assert.deepEqual(diff.steps[0].args, { ids: [await id('Bjälklag ÅÄÖ')], ifc_class: 'IfcCovering', predefined_type: null }, 'the slab\'s class');
    assert.deepEqual(diff.steps[1].args, { items: [{ id: await id('Vägg 1.2'), name: 'Vägg A' }] }, 'the name, and no description or tag from NA and ""');
    assert.deepEqual(diff.steps[2].args, { ids: [await id('Dörr 1')], storey: 'Plan 2', material: null }, 'the door to Plan 2');
    const props = diff.steps.filter((s) => s.tool === 'set_properties').map((s) => s.args);
    const find = (pred) => props.find(pred);
    const plain = find((a) => a.pset === 'Pset_WallCommon' && a.properties.length === 1);
    assert.deepEqual(plain && plain.properties, [{ name: 'FireRating', value: 'EI90' }], 'EI90 alone');
    assert.deepEqual(plain.ids.slice().sort((a, b) => a - b), [await id('Vägg 1.2'), await id('Vägg 1.3'), await id('Vägg 2.3')].sort((a, b) => a - b), 'the walls with EI90 alone share a step (not 2.1, whose "–" changes nothing; 2.3\'s TRUE is as it was)');
    const bearing = find((a) => a.properties.some((p) => p.name === 'LoadBearing'));
    assert.deepEqual(bearing, { ids: [await id('Vägg 1.1')], pset: 'Pset_WallCommon', properties: [{ name: 'FireRating', value: 'EI90' }, { name: 'LoadBearing', value: false }] }, 'falskt is false, with the wall\'s other change');
    const u = find((a) => a.properties.some((p) => p.name === 'ThermalTransmittance'));
    assert.deepEqual(u && u.properties, [{ name: 'FireRating', value: 'EI90' }, { name: 'ThermalTransmittance', value: 0.2 }], 'a decimal comma where the property is a number');
    assert.deepEqual(find((a) => a.pset === 'SE-TEST-1_Egna'), { ids: [await id('Vägg 1.3')], pset: 'SE-TEST-1_Egna', properties: [{ name: 'Kod', value: 'K1' }] }, 'a new column adds the property');
    // The write tools take every step as Ändringar would.
    const writeTools = D.require('ai/write-tools');
    const cs = writeTools.create(ds.id);
    for (const step of diff.steps) { const out = writeTools.call(cs, step.tool, step.args); assert.ok(!out.error, step.tool + ': ' + out.error); }
    assert.equal(cs.ops.length, diff.steps.length, 'all in the change set');
    // The same as {columns, rows}, and nothing changed when the sheet is as the model is.
    const keys = objects.flatMap((o) => Object.keys(o)).filter((k, i, all) => all.indexOf(k) === i);
    assert.equal((await sheet.stepsFrom(ds.id, { columns: keys, rows: objects.map((o) => keys.map((k) => o[k])) })).steps.length, 7, 'a table gives the same');
    const same = await sheet.stepsFrom(ds.id, table);
    assert.equal(same.steps.length, 0, 'the sheet as it came out changes nothing');
    assert.equal(same.unchanged, table.rows.length);
  }, 30000);

  test('model sheet: more steps than a change set holds is refused, and a sheet without GlobalIds too', async (assert) => {
    await house();
    const sheet = D.require('data/model-sheet');
    const wall = await byName('Vägg 1.1');
    const row = { guid: wall.guid };
    for (let i = 1; i <= sheet.MAX_STEPS + 1; i++) row[`SE-TEST-${i}_Set.Kod`] = 'K' + i;
    const diff = await sheet.stepsFrom(ds.id, [row]);
    assert.equal(diff.steps.length, sheet.MAX_STEPS + 1, 'a step per set');
    assert.ok(diff.error && diff.error.includes(String(sheet.MAX_STEPS)), 'refused: ' + diff.error);
    delete row[`SE-TEST-${sheet.MAX_STEPS + 1}_Set.Kod`];
    assert.ok(!(await sheet.stepsFrom(ds.id, [row])).error, 'as many as it holds are taken');
    const none = await sheet.stepsFrom(ds.id, [{ namn: 'Vägg', 'Pset_WallCommon.FireRating': 'EI90' }]);
    assert.ok(none.error && !none.steps.length, 'no guid column: ' + none.error);
    // A storey has no Tag: its cell is counted and skipped, the rest of the row and the other rows taken (P-44).
    const level = (await model.rowsOf(ds.id, "select guid, typ from data where typ = 'IfcBuildingStorey'"))[0];
    assert.ok(level, 'the storeys stand in the sheet');
    const tags = await sheet.stepsFrom(ds.id, [{ guid: level.guid, tagg: 'T-1', beskrivning: 'Plan' }, { guid: wall.guid, tagg: 'T-2' }]);
    assert.equal(tags.noTag, 1);
    assert.deepEqual(tags.steps[0].args.items.map((x) => [x.tag, x.description]), [[undefined, 'Plan'], ['T-2', undefined]], 'the wall\'s tag, the storey\'s description');
    // The apostrophe the CSV export puts before a formula-like text is not part of the value read back.
    const quoted = await sheet.stepsFrom(ds.id, [{ guid: wall.guid, 'Pset_WallCommon.FireRating': "'=EI60" }]);
    assert.equal(quoted.steps.length, 1, 'one step');
    assert.equal(quoted.steps[0].args.properties[0].value, '=EI60', 'without the apostrophe: ' + JSON.stringify(quoted.steps[0]));
    // 500 ids at most per step: the same value for more elements is split.
    const many = Array.from({ length: 1200 }, () => ({ guid: wall.guid, 'Pset_WallCommon.FireRating': 'EI120' }));
    const split = await sheet.stepsFrom(ds.id, many);
    assert.deepEqual(split.steps.map((s) => s.args.ids.length), [500, 500, 200], 'split at 500 ids');
  }, 30000);

  test('model sheet: out through Excel and CSV and back unchanged, and the menu adds a table\'s changes to Ändringar', async (assert) => {
    await house();
    const sheet = D.require('data/model-sheet');
    const { objects } = await edited();
    const columns = objects.flatMap((o) => Object.keys(o)).filter((c, i, all) => all.indexOf(c) === i);
    const table = await datasets.create({ name: 'Kalkylark-ändringar', columns: columns.map((name) => ({ name, type: 'text' })), rows: objects.map((o) => columns.map((c) => (o[c] === null || o[c] === undefined ? null : String(o[c])))) });
    made.push(table.id);
    const lists = await D.ensure(['draw'], () => D.require('analysis/quantity-list'));
    const saved = await lists.create(ds.id, D.require('analysis/schedule').template('walls'), 'Väggförteckning', 'model:schedule');
    made.push(saved.id);
    const menu = D.require('ui/menu');
    await withApp(async (shell) => {
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id) && shell.store.get().datasets.some((d) => d.id === table.id) && shell.store.get().datasets.some((d) => d.id === saved.id), 3000, 'datasets');
      const host = document.createElement('div');
      host.style.cssText = 'position:absolute; left:-10000px; width:1000px; height:800px;';
      const center = document.createElement('div'); center.style.height = '700px';
      const right = document.createElement('div');
      host.append(center, right);
      document.body.appendChild(host);
      const view = D.require('ui/bearbeta/model-view').create(shell.ctx, { onTable() {} });
      try {
        await view.render(shell.store.get().datasets.find((d) => d.id === ds.id), { center, right });
        // The round trip: the file of the whole model read back changes nothing.
        const count = (await model.rowsOf(ds.id, 'select count(*) as n from data'))[0].n;
        for (const format of ['xlsx', 'ods', 'csv']) {
          const out = await view.sheetFile(format);
          assert.equal(out.count, count, format + ': every element, none marked');
          assert.ok(out.filename.endsWith('.' + format), out.filename);
          const back = await view.readSheet(new File([out.blob], out.filename));
          assert.equal(back.columns[0], 'guid', format + ': the GlobalId first');
          const diff = await sheet.stepsFrom(ds.id, back);
          assert.equal(diff.steps.length, 0, format + ': nothing changed through the file: ' + JSON.stringify(diff.steps.slice(0, 2)));
          assert.equal(diff.unchanged, count, format + ': all unchanged');
        }
        const listed = await view.sheetFile('xlsx', saved.id);
        assert.ok(listed.count === 6 && listed.filename.includes('Väggförteckning'), 'the schedule\'s six walls: ' + listed.count + ' ' + listed.filename);
        const wall = await byName('Vägg 2.2');
        await view.mark(Number(wall.rowid));
        assert.equal((await view.sheetFile('xlsx')).count, 1, 'the marked element alone');
        view.state.picked = [];
        // Kalkylark's items in the head's group Data, beside Använd som urval (G8).
        const btn = /** @type {any} */ (await waitFor(() => center.querySelector('[data-model-group="data"]'), 5000, 'Data'));
        assert.ok(btn.querySelector('button').getAttribute('data-tip'), 'the group has a tip');
        assert.ok(center.querySelector('[data-model-group-items="data"] [data-model-sheet]'), 'Kalkylark in the group');
        /** @type {HTMLElement} */ (btn.querySelector('button')).click();
        /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('.dm-menu [data-menu-item="sheet"]'), 3000, 'Kalkylark in the menu')).click();
        const list = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('.dm-menu [data-menu-item="model-sheet-export"]')?.closest('.dm-menu'), 3000, 'the menu'));
        for (const item of ['model-sheet-export', 'model-sheet-export-csv', 'model-sheet-export-ods', 'model-sheet-schedule-' + saved.id, 'model-sheet-import']) assert.ok(list.querySelector(`[data-menu-item="${item}"]`), item);
        /** @type {HTMLElement} */ (list.querySelector('[data-menu-item="model-sheet-import"]')).click();
        const dialog = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('[data-model-sheet-dialog]'), 5000, 'the dialog'));
        const add = /** @type {any} */ (dialog.querySelector('[data-model-sheet-add]'));
        assert.ok(add.disabled, 'nothing to add before a sheet is read');
        assert.ok(add.querySelector('button').getAttribute('data-tip') && dialog.querySelector('[data-model-sheet-file] button').getAttribute('data-tip'), 'the buttons have tips');
        const pick = /** @type {any} */ (dialog.querySelector('[data-model-sheet-dataset]'));
        pick.value = table.id;
        pick.dispatchEvent(new Event('change'));
        const line = await waitFor(() => { const el = dialog.querySelector('[data-model-sheet-diff]'); return el && /\d/.test(el.textContent) && el; }, 10000, 'the diff');
        assert.ok(line.textContent.includes('7'), 'the counts: ' + line.textContent);
        await waitFor(() => !add.disabled, 3000, 'the button');
        /** @type {HTMLElement} */ (add.querySelector('button')).click();
        await waitFor(() => !document.querySelector('[data-model-sheet-dialog]'), 10000, 'the dialog closed');
        const steps = await waitFor(() => { const li = right.querySelectorAll('[data-ai-changes] li'); return li.length === 7 && li; }, 20000, 'the seven steps in Ändringar');
        assert.equal(steps.length, 7, 'the steps listed in Ändringar');
        // Nothing is written before the change set is approved.
        const again = await sheet.stepsFrom(ds.id, await view.readSheet(table.id));
        assert.equal(again.steps.length, 7, 'the model is unchanged until approved');
      } finally { const open = menu.current(); if (open) open.close(false); view.destroy(); host.remove(); }
    });
  }, 120000);

  test('model sheet: cleanup', async () => { await datasets.flushSaves(); for (const id of made) await datasets.remove(id); if (ds) await datasets.remove(ds.id); });
})();

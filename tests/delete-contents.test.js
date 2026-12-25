// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Core 1.56.0 in the app: Ta bort asks what becomes of what a space, a storey, a building or an assembly holds
 * (ui/bearbeta/delete-contents), delete_elements carries the answer (ai/write-tools), the core's refusal in the app's words, and the
 * report of a merge by name and content (ui/bearbeta/merge-report). With Python (?python=1 or cached components) the core deletes
 * and moves the contents, IFC2X3's map sets pass Grunduppgifter, and two files' equal types become one.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const base = D.require('ui/base');
  const { t } = base;
  const waitFor = async (fn, ms, what) => { const until = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > until) throw new Error('timeout: ' + what); await new Promise((r) => setTimeout(r, 30)); } };
  const G = (n) => 'G' + String(n).padStart(21, '0');
  const node = (c, n, id, more) => Object.assign({ c, n, g: G(id) }, /^Ifc(Project|Site|Building|BuildingStorey|Space)$/.test(c) ? { s: 1 } : { x: 1 }, more);
  /** Two houses; Hus A with Plan 1 (0 m), Plan 2 (3 m) and Plan 3 (6 m), a room with a chair and a floor covering, an assembly and a stair. */
  function read() {
    const nodes = { 1: node('IfcProject', 'P', 1), 2: node('IfcSite', 'Tomt', 2), 3: node('IfcBuilding', 'Hus A', 3), 4: node('IfcBuilding', 'Hus B', 4),
      11: node('IfcBuildingStorey', 'Plan 1', 11, { z: 0 }), 12: node('IfcBuildingStorey', 'Plan 2', 12, { z: 3 }), 13: node('IfcBuildingStorey', 'Plan 3', 13, { z: 6 }),
      21: node('IfcSpace', '101', 21), 22: node('IfcSpace', '102', 22), 31: node('IfcFurniture', 'Stol', 31), 32: node('IfcCovering', 'Golv', 32), 33: node('IfcWall', 'V1', 33), 34: node('IfcWall', 'V2', 34),
      41: node('IfcElementAssembly', 'Ram', 41), 42: node('IfcBeam', 'B1', 42), 43: node('IfcStair', 'Trappa', 43), 44: node('IfcStairFlight', 'Lopp', 44), 51: node('IfcBuildingStorey', 'Plan 9', 51, { z: 0 }) };
    return { schema: 'IFC4', nodes, structures: { spatial: [[1, 2], [2, 3], [2, 4], [3, 11], [3, 12], [3, 13], [4, 51], [11, 21], [11, 22], [21, 31], [21, 32], [22, 32, 'referenced'], [11, 33], [12, 34], [12, 41], [41, 42], [11, 43], [43, 44]] } };
  }
  const dc = () => D.require('ui/bearbeta/delete-contents');
  const load = () => D.ensure(['ai', 'draw']);

  test('delete contents: what an object holds, how much is under it and where IFC lets it go, the nearest first', async (assert) => {
    await load();
    const { contentsOf, holds } = dc(); const r = read();
    assert.ok(holds('IfcSpace') && holds('IfcBuildingStorey') && holds('IfcElementAssembly') && !holds('IfcWall') && !holds('IfcStair') && !holds('IfcRailing'), 'the classes asked about');
    const room = contentsOf(r, 21);
    assert.deepEqual([room.count, room.classes, room.nearest, room.targets[0]], [1, '1 IfcFurniture', 'Plan 1', { value: 'Plan 1', label: 'Hus A / Plan 1 (IfcBuildingStorey)' }], 'the chair, not the covering, to the room\'s storey');
    assert.ok(room.targets.some((x) => /102/.test(x.label)) && room.targets[room.targets.length - 1].label.includes('102'), 'another room can take it, listed last');
    assert.equal(contentsOf(r, 22), null, 'a room that only refers to a covering: no question');
    assert.equal(contentsOf(r, 33), null, 'a wall: no question');
    assert.equal(contentsOf(r, 43), null, 'a stair goes with its flight');
    const storey = contentsOf(r, 12);
    assert.deepEqual([storey.count, storey.nearest], [3, 'Plan 1'], 'V2, the assembly and its beam; Plan 1 and Plan 3 as near, the lower first');
    const one = contentsOf(r, 11);
    assert.deepEqual([one.count, one.nearest], [7, 'Plan 2'], 'rooms, chair, covering, wall, stair and flight');
    assert.ok(one.targets.every((x) => /IfcBuildingStorey|IfcSite/.test(x.label)), 'IFC4 puts rooms in a storey or a site, not in a building or a room: ' + JSON.stringify(one.targets));
    const house = contentsOf(r, 3);
    assert.deepEqual([house.nearest, house.targets.map((x) => x.value)], [null, ['Hus B']], 'a building\'s storeys: chosen, never the nearest');
    r.nodes[51].n = 'plan 2';
    assert.deepEqual([contentsOf(r, 3).targets, contentsOf(r, 3).taken], [[], ['Hus B']], 'not to a building with a storey of the same name');
    const ram = contentsOf(r, 41);
    assert.deepEqual([ram.count, ram.nearest], [1, G(12)], 'the beam to the storey, by GlobalId as two storeys share the name');
    // The change set's own steps: what they take away is not asked about, what they make is.
    assert.equal(contentsOf(read(), 21, [{ tool: 'delete_elements', ids: [31] }]), null, 'the chair goes already');
    assert.equal(contentsOf(read(), 21, [{ tool: 'delete_elements', ids: [G(31)] }]), null, 'and named by its GlobalId');
    const planned = contentsOf(read(), 51, [{ tool: 'create_wall', storey: 'Hus B/Plan 9' }]);
    assert.deepEqual([planned.count, planned.planned], [0, 1], 'only what the change set makes there');
    return 'ok';
  }, 60000);

  test('delete contents: the dialog in Ta bort, and the step it makes', async (assert) => {
    await load();
    const { contentsOf, ask } = dc();
    const dialog = () => waitFor(() => { const b = document.querySelector('dialog[open] [data-delete-contents]'); return b && b.closest('dialog'); }, 5000, 'the dialog');
    const buttons = (dlg) => Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button'));
    const click = (b) => /** @type {HTMLElement} */ (b.querySelector('button') || b).click();
    let answer = ask(contentsOf(read(), 21));
    let dlg = await dialog();
    assert.ok(dlg.textContent.includes('101') && dlg.textContent.includes('1 IfcFurniture'), dlg.textContent);
    assert.deepEqual(buttons(dlg).map((b) => b.textContent.trim()), [t('common.cancel'), t('model.delete.contents.all'), t('model.delete.contents.move')]);
    click(buttons(dlg)[2]);
    assert.deepEqual(await answer, { contents: 'move', container: 'Plan 1' }, 'the nearest is chosen from the start');
    answer = ask(contentsOf(read(), 21)); dlg = await dialog(); click(buttons(dlg)[1]);
    assert.deepEqual(await answer, { contents: 'delete' });
    answer = ask(contentsOf(read(), 21)); dlg = await dialog(); click(buttons(dlg)[0]);
    assert.equal(await answer, null, 'Avbryt');
    // A building's storeys: one must be chosen.
    answer = ask(contentsOf(read(), 3)); dlg = await dialog();
    assert.ok(buttons(dlg)[2].hasAttribute('disabled'), 'nothing chosen yet');
    const sel = /** @type {any} */ (dlg.querySelector('[data-delete-contents-to]'));
    sel.value = 'Hus B'; sel.dispatchEvent(new Event('change'));
    assert.ok(!buttons(dlg)[2].hasAttribute('disabled'));
    click(buttons(dlg)[2]);
    assert.deepEqual(await answer, { contents: 'move', container: 'Hus B' });
    // The tool: at once where nothing is asked, else after the answer.
    const steps = []; let more = /** @type {any} */ (null);
    const view = { scale: 0.1, rayIfc: () => null, screenOf: () => [0, 0], pickAt: () => 21, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], add: (name, args) => { steps.push([name, args]); return { description: name }; }, contents: () => more });
    document.body.appendChild(bar.el);
    try {
      bar.use('delete');
      bar.tool.click(1, 1, {});
      assert.deepEqual(steps, [['delete_elements', { ids: [21], confirm: true }]], 'at once');
      more = Promise.resolve(null); bar.tool.click(1, 1, {});
      await new Promise((res) => setTimeout(res, 20));
      assert.equal(steps.length, 1, 'cancelled: no step');
      more = Promise.resolve({ contents: 'move', container: 'Plan 1' }); bar.tool.click(1, 1, {});
      await waitFor(() => steps.length === 2, 2000, 'the step');
      assert.deepEqual(steps[1][1], { ids: [21], confirm: true, contents: 'move', container: 'Plan 1' });
    } finally { bar.destroy(); bar.el.remove(); }
    return 'ok';
  }, 60000);

  test('delete contents: the hole that a door or a window leaves goes along when nothing else fills it, and the person may keep it (P-1624)', async (assert) => {
    const c = D.require('ui/bearbeta/delete-contents');
    assert.deepEqual([c.fills('IfcDoor'), c.fills('IfcWindowStandardCase'), c.fills('IfcWall')], [true, true, false]);
    const rels = [[1, 11], [2, 12], [2, 13], [3, 14]];
    assert.deepEqual(c.holesOf(rels, [11]), [1]); assert.deepEqual(c.holesOf(rels, [12]), [], 'another window still fills it');
    assert.deepEqual(c.holesOf(rels, [12, 13]), [2]); assert.deepEqual(c.holesOf(rels, [12], [13]), [2], 'the other goes in a step before'); assert.deepEqual(c.holesOf(rels, [11, 1, 99]), [], 'the hole is chosen itself');
    const at = async (sel) => { for (let i = 0; i < 100; i++) { const el = document.querySelector(sel); if (el) return /** @type {any} */ (el); await new Promise((r) => setTimeout(r, 20)); } throw new Error('no ' + sel); };
    const go = (/** @type {Element} */ x, /** @type {number} */ i) => /** @type {any} */ (x.closest('dialog')).querySelectorAll('.dm-dialog-actions dm-button')[i].querySelector('button').click();
    let answer = c.askHoles([1]); let box = await at('[data-delete-holes="1"]'); go(box, 1); assert.deepEqual(await answer, [1], 'along from the start');
    answer = c.askHoles([1, 2]); box = await at('[data-delete-holes="2"]'); box.querySelector('[data-delete-holes-along] input').click(); go(box, 1); assert.deepEqual(await answer, [], 'kept');
    answer = c.askHoles([1]); box = await at('[data-delete-holes="1"]'); go(box, 0); assert.equal(await answer, null, 'nothing deleted');
    return 'ok';
  });

  test('delete contents: the last flight of a stair asks whether the whole stair goes too (G389)', async (assert) => {
    await load(); const { emptied, askWhole } = dc(); const r = read();
    assert.deepEqual(emptied(r, 44), { id: 43, name: 'Trappa', ramp: false }); assert.deepEqual([emptied(r, 33), emptied(r, 44, [44, 43]), emptied(r, 44, [44], [{ tool: 'delete_elements', ids: [G(43)] }])], [null, null, null], 'a wall, and a stair that goes already');
    /** @type {any} */ (r.nodes)[45] = node('IfcStairFlight', 'Lopp 2', 45); r.structures.spatial.push([43, 45]);
    assert.equal(emptied(r, 44), null, 'another flight is left'); assert.deepEqual([emptied(r, 44, [44, 45]), (emptied(r, 45, [44, 45]) || {}).id], [null, 43], 'both at once: asked at the last'); assert.equal((emptied(r, 45, [45], [{ tool: 'delete_elements', ids: [44] }]) || {}).id, 43, 'the first in a step before');
    const pick = async (/** @type {number} */ i) => { const answer = askWhole({ id: 43, name: 'Trappa', ramp: false }); const body = await waitFor(() => document.querySelector('dialog[open] [data-delete-whole]'), 5000, 'the dialog'); body.closest('dialog').querySelectorAll('.dm-dialog-actions dm-button')[i].querySelector('button').click(); return answer; };
    assert.deepEqual([await pick(0), await pick(1), await pick(2)], [null, {}, { ids: [43] }]);
    return 'ok';
  }, 60000);

  test('delete contents: write-tools passes contents and container on, the step says it, and the core\'s refusal reads in the app\'s words', async (assert) => {
    await load();
    const w = D.require('ai/write-tools'); const cs = w.create('x');
    assert.ok(!('note' in w.call(cs, 'delete_elements', { ids: [21], confirm: true, contents: null, container: null })));
    const all = w.call(cs, 'delete_elements', { ids: [21], confirm: true, contents: 'delete' });
    assert.ok(all.description === t('ai.change.delete_elements.contents', { ids: '21' }) && /only when the person asked/.test(all.note), JSON.stringify(all));
    const moved = w.call(cs, 'delete_elements', { ids: [21], confirm: true, contents: 'move', container: ' Hus A/Plan 1 ' });
    assert.equal(moved.description, t('ai.change.delete_elements.move', { ids: '21', container: 'Hus A/Plan 1' }));
    assert.equal(w.call(cs, 'delete_elements', { ids: [21], confirm: true, contents: 'move', container: 11 }).ok, true);
    assert.equal(w.call(cs, 'delete_elements', { ids: [21], confirm: true, contents: 'move' }).description, t('ai.change.delete_elements.nearest', { ids: '21' }));
    assert.deepEqual(w.toWheel(cs).map((o) => [o.contents, o.container]), [[undefined, undefined], ['delete', undefined], ['move', 'Hus A/Plan 1'], ['move', 11], ['move', undefined]]);
    assert.equal(w.withGuids(w.toWheel(cs), (id) => G(id))[3].container, G(11), 'the container by its GlobalId for a server');
    assert.ok(/contents is delete/.test(w.call(cs, 'delete_elements', { ids: [21], confirm: true, contents: 'keep' }).error));
    assert.ok(/container goes with/.test(w.call(cs, 'delete_elements', { ids: [21], confirm: true, contents: 'delete', container: 'Plan 1' }).error));
    assert.ok(/new-9 is not a ref/.test(w.call(cs, 'delete_elements', { ids: [21], confirm: true, contents: 'move', container: 'new-9' }).error));
    const { wordsOf } = D.require('ai/core-words');
    assert.equal(wordsOf("IfcSpace #21 '101' holds 1 IfcFurniture, which would be left without a container; give contents: delete, and they go with it"), t('core.err.contents', { cls: 'IfcSpace', name: '101', what: '1 IfcFurniture' }));
    assert.equal(wordsOf("IfcBuilding #4 'Hus B' has a storey named 'Plan 1' already, so storey #11 of IfcBuilding #3 'Hus A' cannot move there; rename it first"), t('core.err.contents.twin', { cls: 'IfcBuilding', name: 'Hus B', storey: 'Plan 1' }));
    return 'ok';
  }, 60000);

  test('merge report: what was merged by name, what was kept twice and the loads left, long lists folded; nothing without them', async (assert) => {
    await load();
    const { create } = D.require('ui/bearbeta/merge-report');
    assert.equal(create({ inputs: [{ products_added: 4, loads: { global: 2, turned: 2, with_placement: 0, not_turned: [] } }], named_conflicts: [] }, ['K']), null);
    const conflicts = Array.from({ length: 7 }, (_, i) => ({ input: 1, kind: 'types', ifc_class: 'IfcWallType', name: 'YV' + i, differs: ['MaterialLayers'], resolution: i ? 'both' : 'base' }));
    const el = create({ inputs: [{ materials_merged: 3, types_merged: 0, loads: { not_turned: [{ global_id: G(1), ifc_class: 'IfcStructuralPlanarAction', name: 'Vind', why: 'projected', message: 'x' }] } }], named_conflicts: conflicts }, ['Konstruktion']);
    assert.equal(el.querySelector('[data-merge-named]').getAttribute('data-merge-named'), 'materials:3');
    const list = el.querySelector('[data-merge-list="conflicts"]');
    assert.ok(list.getAttribute('data-merge-count') === '7' && !(/** @type {any} */ (list).open), 'seven, folded');
    assert.ok(list.textContent.includes('YV1 (IfcWallType)') && list.textContent.includes('Konstruktion') && list.textContent.includes(t('model.federation.merge.named.base')), list.textContent);
    const loads = /** @type {any} */ (el.querySelector('[data-merge-list="loads"]'));
    assert.ok(loads.open && loads.textContent.includes(t('model.federation.merge.loads.projected')), loads.textContent);
    const parties = create({ inputs: [{ parties: [{ organization: 'Elbolaget AB', role: 'CONTRACTOR', elements: 12, base: false }, { organization: 'Bygget AB', role: null, elements: 0, base: true }] }] }, ['El']);
    assert.equal(parties.querySelector('[data-merge-parties]').getAttribute('data-merge-parties'), '1', 'the one the model did not have');
    assert.ok(parties.textContent.includes('Elbolaget AB') && parties.textContent.includes('El.'), parties.textContent);
    // What does not come along (P-1911): each object, what it was related to and what holds instead.
    const { lost } = D.require('ui/bearbeta/merge-report');
    assert.equal(lost({ inputs: [{ lost: [] }, {}] }, ['A', 'B']), null, 'everything came along');
    const gone = lost({ inputs: [{ lost: [] }, { lost: [
      { relationship: 'IfcRelContainedInSpatialStructure', global_id: G(1), ifc_class: 'IfcWall', name: 'V1', to_class: 'IfcBuildingStorey', to_name: 'Plan 2', kept_class: 'IfcBuildingStorey', kept_name: 'Plan 1' },
      { relationship: 'IfcRelFillsElement', global_id: G(2), ifc_class: 'IfcDoor', name: null, to_class: 'IfcOpeningElement', to_name: null, kept_class: null, kept_name: null }] }] }, ['A', 'B']);
    assert.equal(gone.getAttribute('data-merge-lost'), '2');
    const rows = Array.from(gone.querySelectorAll('li')).map((x) => x.textContent);
    assert.ok(/^B: V1 /.test(rows[0]) && rows[0].includes('Plan 2') && rows[0].includes(t('model.federation.merge.lost.kept', { kept: 'Plan 1' })), rows[0]);
    assert.ok(rows[1].includes(G(2)) && rows[1].includes('IfcOpeningElement') && rows[1].includes(t('model.federation.merge.lost.none')), rows[1]);
    return 'ok';
  }, 60000);

  test('core 1.56.0 with Python: a storey deleted with its contents moved, refused without a choice, equal types merged, IFC2X3\'s map sets in Grunduppgifter', async (assert) => {
    const wantReal = (() => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } })();
    if (!wantReal && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await load();
    const { bridge } = D.require('data/python-bridge'); const w = D.require('ai/write-tools'); const ifcOps = D.require('data/ifc-ops');
    const fixtures = D.require('tests/fixtures/ifc'); const made = [];
    const add = async (text, name) => { const m = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name); made.push(m.id); return m; };
    const textOf = (res) => (typeof res.bytes === 'string' ? res.bytes : new TextDecoder().decode(res.bytes));
    try {
      const source = fixtures.ifcText({ walls: 2 });
      const meta = await add(source, 'Innehall');
      await bridge.start();
      await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
      const read = await D.require('data/ifc-step').structures(new TextEncoder().encode(source));
      const storeys = Object.entries(read.nodes).filter(([, n]) => n.c === 'IfcBuildingStorey').map(([k, n]) => ({ id: Number(k), n: n.n }));
      const held = dc().contentsOf(read, storeys[1].id);
      assert.ok(held && held.count >= 2 && held.nearest === storeys[0].n, JSON.stringify(held));
      const preview = async (args) => { const cs = w.create(meta.id); const out = w.call(cs, 'delete_elements', Object.assign({ ids: [storeys[1].id], confirm: true }, args)); assert.ok(out.ok, JSON.stringify(out)); return ifcOps.previewChangeset(meta.id, w.toWheel(cs), { changesetId: cs.id }); };
      let refused = '';
      try { await preview({}); } catch (err) { refused = String((err && err.message) || err); }
      assert.ok(/would be left without a container/.test(refused), refused);
      const walls = (text) => (text.match(/=IFCWALL\(/g) || []).length;
      const moved = await preview({ contents: 'move', container: held.nearest });
      assert.deepEqual([walls(textOf(moved)), (textOf(moved).match(/=IFCBUILDINGSTOREY\(/g) || []).length, moved.report.errors], [walls(source), storeys.length - 1, 0], 'every wall kept, one storey less');
      const gone = await preview({ contents: 'delete' });
      assert.ok(walls(textOf(gone)) < walls(source) && gone.report.deleted.length > 2 && gone.report.errors === 0, 'the walls with it: ' + gone.report.deleted.length);
      // Two files with a wall type each, of the same name and content.
      const typed = async (name, thickness) => {
        const m = await add(source.replace(/\bVägg|V\\X2\\00E4\\X0\\gg/g, name), name);
        const cs = w.create(m.id);
        assert.ok(w.call(cs, 'define_type', { kind: 'wall', name: 'YV1', layers: [{ material: 'Betong', thickness, category: 'concrete', role: 'load_bearing' }], predefined_type: null }).ok);
        return new TextEncoder().encode(textOf(await ifcOps.previewChangeset(m.id, w.toWheel(cs), { changesetId: cs.id })));
      };
      const a = await typed('A', 0.2); const same = await typed('B', 0.2); const other = await typed('C', 0.3);
      // The files have a type of their own too, the same in all; only the types made here are counted.
      const types = (out) => (new TextDecoder().decode(out.bytes).match(/=IFCWALLTYPE\([^;]*'YV1'/g) || []).length;
      const plain = await bridge.runIfcMerge(a, [same], 'new', 'map');
      assert.ok(plain.ok && types(plain) === 2 && !plain.report.inputs[0].types_merged, 'off: a type each: ' + (plain.error || types(plain)));
      const merged = await bridge.runIfcMerge(a, [same, other], 'new', 'map', true);
      assert.ok(merged.ok && types(merged) === 2, 'the same type once, the thicker one kept: ' + (merged.error || types(merged)));
      assert.ok(merged.report.inputs[0].types_merged >= 1 && merged.report.named_conflicts.some((c) => c.input === 2 && c.name === 'YV1'), JSON.stringify(merged.report.named_conflicts));
      const shown = D.require('ui/bearbeta/merge-report').create(merged.report, ['B', 'C']);
      assert.ok(shown.querySelector('[data-merge-list="conflicts"]').textContent.includes('C'), shown.textContent);
      // IFC2X3 made by the core, without and with the map sets.
      const empty = await bridge.runIfcNewModel('IFC2X3', { project: 'P', site: 'S', building: 'B', storey: 'Plan 1', elevation: 0 });
      const basics = async (args) => {
        const m = await add(new TextDecoder().decode(empty.bytes), 'Gammal');
        const cs = w.create(m.id); const out = w.call(cs, 'set_site', args); assert.ok(out.ok, JSON.stringify(out));
        const res = await ifcOps.previewChangeset(m.id, w.toWheel(cs), { changesetId: cs.id });
        assert.equal(res.report.errors, 0, JSON.stringify(res.report.findings || res.report.errors));
        const after = await add(textOf(res), 'Gammal placerad');
        const place = D.require('data/georef').placementOf(textOf(res));
        const checks = (await ifcOps.basicsOf(after.id)).checks;
        return { place, by: Object.fromEntries(checks.map((c) => [c.key, { facts: c.facts, codes: c.faults.map((f) => f.code) }])) };
      };
      const site = { latitude: 59.3, longitude: 18.1, elevation: 0, crs: null, eastings: null, northings: null, rotation: 0, site_name: null };
      assert.deepEqual((await basics(site)).by.crs.codes, ['no_map_sets'], 'a warning that names the sets');
      const placed = await basics(Object.assign({}, site, { crs: 'EPSG:3006', eastings: 674000, northings: 6580000 }));
      assert.deepEqual([placed.by.crs.facts.crs, placed.by.crs.facts.conversions, placed.by.crs.codes.filter((x) => x !== 'no_height')], ['EPSG:3006', 1, []], JSON.stringify(placed.by.crs));
      assert.deepEqual(placed.by.psets.codes, [], 'the sets are not taken for the project\'s own: ' + JSON.stringify(placed.by.psets));
      assert.ok(placed.place && placed.place.source === 'pset' && placed.place.eastings === 674000, 'the app reads what the core wrote: ' + JSON.stringify(placed.place));
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 900000);
})();

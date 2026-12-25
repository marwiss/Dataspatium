// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the core 1.58.0 with Python: the steps Tidplan, Kostnader and Projektets grund make, and what the app itself reads of the
 * file afterwards (data/model-schedule, data/model-costs, data/model-basis) held against the core's own facts of it; an element
 * without a shape; the units of a file with a project library; and who answers for what in a merged model.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wantReal = () => { try { return new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { return false; } };
  async function waitFor(fn, timeoutMs, label) {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); }
  }
  const load = () => new Promise((resolve, reject) => { Promise.resolve(D.ensure(['engines', 'ai', 'model-new'], resolve)).catch(reject); });
  /** What a run of Python printed last, as JSON. */
  async function python(bridge, code) {
    const res = await bridge.run(code.join('\n'));
    const lines = res.entries.filter((e) => e.kind === 'stdout').map((e) => e.text || '').join('').trim().split('\n');
    try { return JSON.parse(lines[lines.length - 1]); } catch (_e) { throw new Error('no facts printed: ' + JSON.stringify(res.entries.map((e) => (e.text || '').slice(0, 400)))); }
  }

  test('core 1.58.0 with Python: the views\' steps make the schedule, the costs and the basis, and the app reads them as the core does', async (assert) => {
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await load();
    const { bridge } = D.require('data/python-bridge'); const w = D.require('ai/write-tools'); const ifcOps = D.require('data/ifc-ops');
    const made = [];
    try {
      const source = D.require('tests/fixtures/ifc').ifcText({ walls: 2, name: 'plan.ifc' });
      const ds = await D.require('io/import').run(new File([source], 'plan.ifc'), { format: 'model' }, null, 'Tid och kostnad');
      made.push(ds.id);
      await bridge.start();
      await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
      const walls = [...source.matchAll(/^#(\d+)\s*=\s*IFCWALL(?:STANDARDCASE)?\(/gm)].map((m) => Number(m[1]));
      const cs = w.create(ds.id);
      const add = (tool, args) => { const out = w.call(cs, tool, args); assert.ok(out.ok, tool + ': ' + JSON.stringify(out)); return out.ref; };
      const plan = add('create_work_schedule', { name: 'Bygget', predefined_type: 'PLANNED' });
      const frame = add('create_task', { schedule: plan, name: 'Stomme', identification: 'A1', start: '2027-03-01', finish: '2027-03-12' });
      const roof = add('create_task', { schedule: plan, name: 'Tak', identification: 'A2', after: [frame] });
      const ready = add('create_task', { schedule: plan, name: 'Tätt hus', identification: 'M1', milestone: true, start: '2027-04-01' });
      add('set_task_time', { task: roof, start: '2027-03-15', finish: '2027-03-26', completion: 0.25 });
      add('link_tasks', { from: roof, to: ready, type: 'FINISH_START', lag: 2 });
      add('assign_phase', { ids: walls, phase: frame });
      const cost = add('create_cost_schedule', { name: 'Kalkyl', predefined_type: 'ESTIMATE', currency: 'SEK' });
      const item = add('create_cost_item', { schedule: cost, name: 'Väggar', values: [{ amount: 1200, category: 'Material', unit_basis: { value: 1, unit: 'm2' } }], quantities: [{ name: 'Area', value: 30, unit: 'm2' }] });
      add('assign_cost', { item, ids: walls });
      add('set_true_north', { angle: 15 });
      add('assign_actor', { ids: walls, organization: 'Elbolaget AB', role: 'CONTRACTOR' });
      add('create_element', { storey: null, ifc_class: 'IfcPump', predefined_type: 'CIRCULATOR', name: 'P1', at: [1, 1], z: 0, shape: null });
      const out = await ifcOps.previewChangeset(ds.id, w.toWheel(cs), { changesetId: cs.id });
      assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings));
      const bytes = typeof out.bytes === 'string' ? new TextEncoder().encode(out.bytes) : new Uint8Array(out.bytes);
      assert.ok(/=IFCPUMP\(/.test(new TextDecoder().decode(bytes)), 'the pump, in one step');
      const file = bytes.slice(); await bridge.engine.writeFile('/tmp/planning.ifc', file.buffer);
      const facts = await python(bridge, ['import json, ifcopenshell, dataspatium', 'cs = dataspatium._ChangeSet(ifcopenshell.open("/tmp/planning.ifc"))',
        'print(json.dumps({"schedule": cs.schedule_facts(), "cost": cs.cost_facts(), "project": cs.project_facts()}, default=str))']);
      const schedule = D.require('data/model-schedule'); const read = await schedule.load(bytes);
      const text = (d) => (d === null ? null : schedule.textOf(d));
      const mine = [...read.tasks.values()].map((k) => [k.identification, k.name, k.milestone, text(k.start), text(k.finish), k.completion, k.elements.length, k.after.length]).sort();
      const theirs = facts.schedule.tasks.map((k) => [k.identification, k.name, !!k.milestone, k.start || k.finish, k.finish || k.start, k.completion === undefined ? null : k.completion, (k.elements || []).length, (k.after || []).length]).sort();
      assert.deepEqual(mine, theirs, 'the tasks as the core has them');
      assert.equal(read.schedules[0].name, 'Bygget');
      const costs = await D.require('data/model-costs').load(bytes);
      assert.deepEqual([costs.currency, costs.schedules[0].name, costs.schedules[0].total], ['SEK', 'Kalkyl', 36000]);
      assert.equal(facts.cost.schedules.length, 1);
      const basis = await D.require('data/model-basis').load(bytes);
      assert.ok(basis.contexts.filter((c) => c.parent === null && c.north !== null).every((c) => Math.abs(c.north - 15) < 1e-6) && basis.contexts.some((c) => c.north !== null), 'north clockwise from y, as the core writes it');
      assert.equal(facts.project.contexts.length, basis.contexts.filter((c) => c.own).length);
      // The numbers recalculated to millimetres: everything keeps its size.
      const units = w.create(ds.id);
      assert.ok(w.call(units, 'set_units', { length: 'mm', convert: true }).ok);
      const mm = await ifcOps.previewChangeset(ds.id, w.toWheel(units), { changesetId: units.id });
      assert.equal(mm.report.errors, 0, JSON.stringify(mm.report.findings));
      const after = await D.require('data/model-basis').load(typeof mm.bytes === 'string' ? new TextEncoder().encode(mm.bytes) : new Uint8Array(mm.bytes));
      assert.equal(after.units.find((u) => u.kind === 'LENGTHUNIT').symbol, 'mm');
      // The same model with a project library beside the project, without units of its own and with the project's: the kernel reads past
      // the first since 0.9.1 and reads no units with the second, and the app's triangles are metres in both.
      const mmText = typeof mm.bytes === 'string' ? mm.bytes : new TextDecoder().decode(mm.bytes);
      const assignment = (/=\s*IFCPROJECT\(.*,(#\d+)\);/.exec(mmText) || [])[1];
      assert.ok(assignment, 'the project\'s units');
      const top = (got) => { const view = new DataView(got.bin.buffer, got.bin.byteOffset, got.bin.byteLength); const n = view.getUint32(0, true); let at = 4 + n; at += (8 - (at % 8)) % 8; let most = 0; for (let i = 0; i < got.info.vertices * 3; i++) most = Math.max(most, Math.abs(view.getFloat64(at + 8 * i, true))); return most; };
      const plain = top(await bridge.runIfcMeshes(new TextEncoder().encode(mmText)));
      for (const own of ['$', assignment]) {
        const library = top(await bridge.runIfcMeshes(new TextEncoder().encode(mmText.replace(/ENDSEC;\s*END-ISO-10303-21;/, `#990001=IFCPROJECTLIBRARY('0Library00000000000001',$,'Typer',$,$,$,$,$,${own});\nENDSEC;\nEND-ISO-10303-21;`))));
        assert.ok(plain > 0 && Math.abs(plain - library) < 1e-6, `metres with a library (units ${own}) too: ${plain} and ${library}`);
      }
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 900000);

  test('core 1.59.0 with Python: many elements in a step, a tree of its own, a shape, a fall, a calendar and a cost item changed, and the report says which GlobalIds went', async (assert) => {
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await load();
    const { bridge } = D.require('data/python-bridge'); const w = D.require('ai/write-tools'); const ifcOps = D.require('data/ifc-ops');
    const made = [];
    try {
      await bridge.start();
      await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
      const run = async (id, steps) => {
        const cs = w.create(id); const refs = [];
        for (const [tool, args] of steps) { const out = w.call(cs, tool, args); assert.ok(out.ok, tool + ': ' + JSON.stringify(out)); refs.push(out.ref || null); }
        const out = await ifcOps.previewChangeset(id, w.toWheel(cs), { changesetId: cs.id });
        assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings));
        return { refs, report: out.report, bytes: typeof out.bytes === 'string' ? new TextEncoder().encode(out.bytes) : new Uint8Array(out.bytes) };
      };
      const keep = async (bytes, name) => { const ds = await D.require('io/import').run(new File([bytes], 'ny.ifc'), { format: 'model' }, null, name); made.push(ds.id); return ds.id; };
      const empty = (await bridge.runIfcNewModel('IFC4X3_ADD2', { project: 'P', site: 'Tomten', building: 'Hus', storey: 'Plan 1', elevation: 0 }, { fileName: 'p.ifc' })).bytes;
      const first = await run(await keep(empty.slice(), 'Kärnan 1.59 tom'), [
        ['create_elements', { operation: 'create_wall', common: { storey: 'Plan 1', thickness: 0.2, height: 3 }, items: [[0, 6], [6, 6]].map(([x, y], i) => ({ start: [x, 0], end: [x, y], name: 'V' + i })) }],
        ['create_slab', { storey: 'Plan 1', outline: [[0, 0], [6, 0], [6, 6], [0, 6]], thickness: 0.25, name: 'Platta' }],
        ['create_element', { storey: 'Plan 1', ifc_class: 'IfcColumn', name: 'P1', at: [3, 3], z: 0, shape: { kind: 'extrusion', profile: 'rectangle', x: 0.3, y: 0.3, depth: 3 } }],
        ['create_geographic_element', { predefined_type: 'VEGETATION', name: 'Ek', tree: { at: [12, 4, 0], height: 8, crown: 5, trunk: 0.4 } }],
        ['create_work_schedule', { name: 'Bygget', predefined_type: 'PLANNED' }],
        ['create_work_calendar', { name: 'Dagtid', work_times: [{ name: null, weekdays: [1, 2, 3, 4, 5], hours: [{ start: '07:00', finish: '12:00' }, { start: '12:30', finish: '16:00' }], start: null, finish: null }], days_off: [{ name: '1 maj', start: '2027-05-01', finish: null, yearly: true }] }],
        ['create_cost_schedule', { name: 'Kalkyl', currency: 'SEK' }],
        ['create_cost_item', { name: 'Väggar', values: [{ amount: 1200 }], quantities: [{ name: 'Area', value: 30, unit: 'm2' }], description: 'Tegel' }]]);
      assert.deepEqual(first.report.guid_changes, [], 'nothing of the base has gone');
      const by = (cls, name) => first.report.created.find((x) => x.ifc_class === cls && (!name || x.name === name));
      assert.ok(by('IfcWall', 'V0') && by('IfcWall', 'V1') && by('IfcSlab') && by('IfcColumn'), JSON.stringify(first.report.created.map((x) => x.ifc_class + ' ' + x.name)));
      assert.ok(/=IFCGEOGRAPHICELEMENT\(/.test(new TextDecoder().decode(first.bytes)));
      const calendars = D.require('data/work-calendars'); const read = (await calendars.load(first.bytes)).calendars[0];
      assert.deepEqual([read.name, read.times[0].weekdays, read.times[0].hours.length, read.off], ['Dagtid', [1, 2, 3, 4, 5], 2, [{ name: '1 maj', start: '2027-05-01', finish: null, yearly: true }]], 'as the form reads it');
      const file = await keep(first.bytes.slice(), 'Kärnan 1.59 byggd');
      const v = calendars.valuesOf(read); v.weekdays = [1, 2, 3, 4]; const wall = by('IfcWall', 'V0').guid;
      const second = await run(file, [['edit_element', { id: by('IfcColumn').guid, shape: { profile: 'rectangle', x: 0.4, y: 0.4 } }], ['edit_element', { id: by('IfcSlab').guid, falls: { drains: [[3, 3]], fall: 1 } }],
        [calendars.stepOf(v, read).step.tool, calendars.stepOf(v, read).step.args], ['assign_work_calendar', { calendar: 'Dagtid', ids: [first.report.created.find((x) => x.ifc_class === 'IfcWorkSchedule').guid] }],
        ['edit_cost_item', { item: 'Väggar', description: '', quantities: [] }], ['delete_elements', { ids: [wall], confirm: true }]]);
      const gone = second.report.guid_changes.find((x) => x.guid_was === wall);
      assert.ok(gone && gone.guid === null && gone.ifc_class === 'IfcWall', JSON.stringify(second.report.guid_changes));
      const after = (await calendars.load(second.bytes)).calendars[0];
      assert.deepEqual([after.guid === read.guid, after.times[0].weekdays, after.assigned.length], [true, [1, 2, 3, 4], 1]);
      const costs = await D.require('data/model-costs').load(second.bytes); const item = [...costs.items.values()][0];
      assert.deepEqual([item.name, item.description, item.quantities.length, item.rate], ['Väggar', '', 0, 1200], 'only what was emptied is off');
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 900000);

  test('core 1.60.0 with Python: flights and boards, the hole over a stair, a room\'s walls, cut and fill, a picture, plan symbols, a row changed, and a door moved and turned', async (assert) => {
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await load();
    const { bridge } = D.require('data/python-bridge'); const w = D.require('ai/write-tools'); const ifcOps = D.require('data/ifc-ops');
    const made = [];
    try {
      await bridge.start();
      await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
      const run = async (name, bytes, steps) => {
        const ds = await D.require('io/import').run(new File([bytes], 'ny.ifc'), { format: 'model' }, null, name); made.push(ds.id);
        const cs = w.create(ds.id);
        for (const [tool, args] of steps) { const out = w.call(cs, tool, args); assert.ok(out.ok, tool + ': ' + JSON.stringify(out)); }
        const out = await ifcOps.previewChangeset(ds.id, w.toWheel(cs), { changesetId: cs.id });
        assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings));
        return { report: out.report, text: typeof out.bytes === 'string' ? out.bytes : new TextDecoder().decode(out.bytes) };
      };
      const count = (text, cls) => (text.match(new RegExp('=\\s*' + cls + '\\(', 'g')) || []).length;
      const empty = (await bridge.runIfcNewModel('IFC4X3_ADD2', { project: 'P', site: 'Tomten', building: 'Hus', storey: 'Plan 1', elevation: 0 }, { fileName: 'p.ifc' })).bytes;
      const flight = { risers: 9, riser_height: 0.1667, tread_length: 0.28, width: 1, thickness: 0.2, landing: null }; const outline = [[0, 0], [8, 0], [8, 6], [0, 6]];
      const first = await run('Kärnan 1.60 tom', empty, [
        ['create_storeys_and_grid', { storeys: [{ name: 'Plan 2', elevation: 3 }], grid: null }],
        ['create_elements', { operation: 'create_wall', common: { storey: 'Plan 1', thickness: 0.2, height: 2.7 }, items: outline.map((p, i) => ({ start: p, end: outline[(i + 1) % 4], name: 'V' + (i + 1) })) }],
        ['define_type', { kind: 'door', name: 'D 9x21', operation: 'SINGLE_SWING_LEFT', width: 0.9, height: 2.1 }],
        ['create_opening', { wall_id: 'new-1', offset: 1, sill: 0, fill: 'door', type: 'new-5', name: 'Entré' }],
        ['create_slab', { storey: 'Plan 2', outline, thickness: 0.3, name: 'Bjälklag' }],
        ['create_element', { storey: 'Plan 1', ifc_class: 'IfcStair', predefined_type: 'TWO_STRAIGHT_RUN_STAIR', name: 'Trappa', at: [1, 4], z: 0 }],
        ['create_element', { ifc_class: 'IfcStairFlight', part_of: 'new-8', name: 'Lopp 1', at: [1, 4], z: 0, rotation: 0, stair: Object.assign({ tread_thickness: 0.04, stringers: { thickness: 0.05, depth: null, sides: 'both' } }, flight) }],
        ['create_element', { ifc_class: 'IfcStairFlight', part_of: 'new-8', name: 'Lopp 2', at: [3.24, 4], z: 1.5, rotation: 0, stair: flight }],
        ['create_slab_opening', { slab_id: 'new-7', stair: 'new-8', clear_height: 2.1, margin: 0.05, name: 'Trapphål' }],
        ['create_element', { storey: 'Plan 1', ifc_class: 'IfcColumn', name: 'P', at: [1, 1], z: 0, shape: { profile: 'rectangle', x: 0.2, y: 0.2, depth: 2.7 } }],
        ['array_elements', { ids: ['new-12'], count: 3, dx: 1.5, dy: 0, dz: 0 }],
        ['create_group', { name: 'Pelarrad', ids: ['new-12', 'new-13', 'new-14'] }],
        ['create_spaces', { storey: 'Plan 1', rooms: [{ name: 'Rum', at: [4, 3] }], height: 2.4 }],
        ['create_coverings', { ids: ['new-16'], predefined_type: 'CLADDING', thickness: 0.01, height: 2.1, name: 'Kakel' }],
        ['create_terrain', { name: 'Mark', grid: { origin: [-10, -10], step: 10, rows: [[0, 0, 0, 0], [0, 1, 1, 0], [0, 1, 1, 0], [0, 0, 0, 0]] } }],
        ['cut_terrain', { id: 'new-18', outline, level: 0.5, earthworks: true }],
        ['set_surface_texture', { id: 'new-18', image: 'ortofoto.jpg', extent: { origin: [-10, -10], width: 30, height: 30 } }],
        ['create_plan_symbols', { ids: null }]]);
      assert.deepEqual(['IFCSTAIRFLIGHT', 'IFCMEMBER', 'IFCEARTHWORKSCUT', 'IFCIMAGETEXTURE', 'IFCCOVERING', 'IFCOPENINGELEMENT'].map((c) => count(first.text, c)), [2, 2, 1, 1, 1, 2], 'two flights, two stringers, the cut, the picture, the room\'s walls, the door\'s hole and the stair\'s');
      assert.ok(/'PLAN_VIEW'|\.PLAN_VIEW\./.test(first.text) && !first.report.notes.some((n) => /no symbol/.test(n)), 'the door has a plan symbol: ' + first.report.notes.join(' | '));
      const by = (cls, name) => first.report.created.find((x) => x.ifc_class === cls && x.name === name).guid;
      const second = await run('Kärnan 1.60 byggd', new TextEncoder().encode(first.text), [
        ['edit_array', { id: by('IfcGroup', 'Pelarrad'), count: 4, step: [1.2, 0, 0] }],
        ['move_opening', { id: by('IfcDoor', 'Entré'), wall_id: by('IfcWall', 'V2'), offset: 2 }], ['flip_fill', { ids: [by('IfcDoor', 'Entré')], flip: 'side' }],
        ['update_coverings', { ids: [by('IfcSpace', 'Rum')] }],
        ['set_constituents', { name: 'Dörrens delar', constituents: [{ name: 'Karm', material: 'Furu', fraction: 0.3 }, { name: 'Blad', material: 'Björk', fraction: 0.7 }], ids: [by('IfcDoor', 'Entré')] }],
        ['edit_element', { id: by('IfcSlab', 'Bjälklag'), name: 'Mellanbjälklag' }]]);
      assert.equal(count(second.text, 'IFCCOLUMN'), 4, 'one more in the row');
      const sets = (await D.require('data/element-parts').load(new TextEncoder().encode(second.text))).sets;
      assert.deepEqual(sets.map((x) => [x.name, x.parts.map((p) => [p.name, p.material, p.fraction])]), [['Dörrens delar', [['Karm', 'Furu', 0.3], ['Blad', 'Björk', 0.7]]]]);
      assert.deepEqual(second.report.guid_changes.filter((x) => /^Ifc(Door|Wall|Column|Covering|Slab)$/.test(x.ifc_class)), [], 'what was moved, turned and fitted keeps its GlobalId');
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 900000);

  test('core 1.58.0 with Python: a merged model says who answers for each file\'s elements, and a model is written in a later schema with its GlobalIds', async (assert) => {
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await load();
    const { bridge } = D.require('data/python-bridge');
    await bridge.start();
    await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
    const model = async (project, organization, role) => (await bridge.runIfcNewModel('IFC4', { project, site: 'Tomten', building: 'Hus ' + project, storey: 'Plan 1', elevation: 0, party: { organization, role } }, { fileName: project + '.ifc' })).bytes;
    const merged = await bridge.runIfcMerge(await model('A', 'Arkitekten AB', 'ARCHITECT'), [await model('E', 'Elbolaget AB', 'CONTRACTOR')], 'new', 'origin');
    assert.ok(merged.ok, merged.error);
    assert.deepEqual(merged.report.inputs[0].parties.map((p) => [p.organization, p.role]), [['Elbolaget AB', 'CONTRACTOR']]);
    assert.ok(/'Dataspatium \S+ \(IfcOpenShell /.test(new TextDecoder().decode(merged.bytes).slice(0, 1500)), 'the header says what wrote it');
    const up = await D.require('data/model-intake').upgrade(merged.bytes, 'ny.ifc', 'IFC4X3_ADD2');
    const text = new TextDecoder().decode(up.bytes);
    assert.ok(text.includes("FILE_SCHEMA(('IFC4X3_ADD2'))") && text.includes("FILE_NAME('ny.ifc'"), text.slice(0, 500));
    assert.deepEqual([up.info.from, up.info.schema, up.info.guids.missing, up.info.guids.before === up.info.guids.after], ['IFC4', 'IFC4X3_ADD2', [], true]);
    let refused = '';
    try { await D.require('data/model-intake').upgrade(up.bytes, 'gammal.ifc', 'IFC4'); } catch (err) { refused = String((err && err.message) || err); }
    assert.ok(/not taken back/.test(refused), 'an earlier schema is refused: ' + refused);
    return 'ok';
  }, 900000);
  test('core 1.77.0 with Python: a baseline in one step, a beam by its top, a footing below, a building line that follows its boundary, and a model of other units merged', async (assert) => {
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await load();
    const { bridge } = D.require('data/python-bridge'); const w = D.require('ai/write-tools'); const ifcOps = D.require('data/ifc-ops'); const plan = D.require('data/model-schedule');
    const made = [];
    try {
      await bridge.start();
      await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
      const run = async (bytes, name, steps) => {
        const ds = await D.require('io/import').run(new File([bytes], 'ny.ifc'), { format: 'model' }, null, name); made.push(ds.id); const cs = w.create(ds.id);
        for (const x of steps) { const out = w.call(cs, x.tool, x.args); assert.ok(out.ok, x.tool + ': ' + JSON.stringify(out)); }
        const out = await ifcOps.previewChangeset(ds.id, w.toWheel(cs), { changesetId: cs.id }); assert.equal(out.report.errors, 0, JSON.stringify(out.report.findings));
        return { bytes: typeof out.bytes === 'string' ? new TextEncoder().encode(out.bytes) : new Uint8Array(out.bytes), report: out.report };
      };
      const step = (tool, args) => ({ tool, args });
      const empty = (await bridge.runIfcNewModel('IFC4X3_ADD2', { project: 'P', site: 'Tomten', building: 'Hus', storey: 'Plan 1', elevation: 0 }, { fileName: 'p.ifc' })).bytes;
      const first = await run(empty.slice(), 'Kärnan 1.77', [step('create_work_schedule', { name: 'Bygget', predefined_type: 'PLANNED' }),
        step('create_work_calendar', { name: 'Vardagar', work_times: [{ weekdays: [1, 2, 3, 4, 5] }] }), step('assign_work_calendar', { calendar: 'new-2', ids: ['new-1'] }),
        step('create_task', { schedule: 'new-1', name: 'Grund', start: '2027-03-01', duration: 5, worktime: true }), step('create_task', { schedule: 'new-1', name: 'Stomme', start: '2027-03-08', duration: 10, worktime: true, after: ['new-3'] }),
        step('create_wall', { storey: 'Plan 1', start: [0, 0], end: [6, 0], thickness: 0.2, height: 3, name: 'V1' }), step('create_footings', { ids: ['new-5'], width: 0.6, depth: 0.4, below: 0.2 }),
        step('create_element', { storey: 'Plan 1', ifc_class: 'IfcBeam', at: [0, 0], z: 2.7, rotation: 0, shape: { profile: 'rectangle', x: 0.1, y: 0.3, depth: 4, along: 'x', line: 'top' } }),
        step('create_property_line', { outline: [[-10, -10], [20, -10], [20, 20], [-10, 20]], name: 'Tomten' }), step('create_property_line', { kind: 'setback', boundary: 'new-8', outline: [[-6, -6], [16, -6], [16, 16], [-6, 16]], name: 'Mot grannen' })]);
      const read = await plan.load(first.bytes.slice()); const own = read.schedules[0]; const days = (id) => plan.rowsOf(read, id).map(({ task: k }) => [k.name, plan.textOf(k.start), plan.textOf(k.finish), k.times.work]);
      assert.deepEqual(days(own.id), [['Grund', '2027-03-01', '2027-03-05', true], ['Stomme', '2027-03-08', '2027-03-19', true]]);
      const kept = D.require('data/schedule-baseline').steps(read, own.id, { name: 'Grundplan', into: null, room: 9 }).steps;
      const { boundaries } = await D.require('data/ifc-step').details('boundaries', 'core-177', async () => first.bytes.slice());
      const second = await run(first.bytes.slice(), 'Kärnan 1.77 igen', kept.concat([step('edit_property_line', { id: boundaries[0].id, outline: [[-10, -10], [30, -10], [30, 20], [-10, 20]] })]));
      const next = await plan.load(second.bytes.slice()); const copy = next.schedules.find((x) => x.name === 'Grundplan');
      assert.deepEqual([copy.type, plan.rowsOf(next, copy.id).map(({ task: k }) => [k.name, plan.textOf(k.finish), k.after.length])], ['BASELINE', [['Grund', '2027-03-05', 0], ['Stomme', '2027-03-19', 1]]]);
      const file = second.bytes.slice(); await bridge.engine.writeFile('/tmp/core177.ifc', file.buffer);
      const facts = await python(bridge, ['import json, ifcopenshell, dataspatium', 'from ifc_model_ops import _ChangeSet', 'm = ifcopenshell.open("/tmp/core177.ifc")', 'cs = _ChangeSet(m)',
        'line = next(e for e in m.by_type("IfcAnnotation") if e.ObjectType == "SETBACK")', 'beam = m.by_type("IfcBeam")[0]', 'foot = m.by_type("IfcFooting")[0]',
        'print(json.dumps({"line": sorted(cs.property_corners(line)[0]), "beam": cs.shape_parameters(beam), "foot": foot.ObjectPlacement.RelativePlacement.Location.Coordinates}, default=str))']);
      assert.deepEqual(facts.line.map((p) => p.map((v) => Math.round(v * 1000) / 1000)), [[-6, -6], [-6, 16], [26, -6], [26, 16]], 'the building line follows its boundary');
      assert.ok(JSON.stringify(facts.beam).includes('"line":"top"'), JSON.stringify(facts.beam));
      // Core 1.81.0: a beam with one end higher by its underside, and a building line round two areas that is let go from its boundary.
      const neck = [[0, 0], [20, 0], [20, 8], [40, 8], [40, 0], [60, 0], [60, 20], [40, 20], [40, 12], [20, 12], [20, 20], [0, 20]]; const two = [[[3, 3], [17, 3], [17, 17], [3, 17]], [[43, 3], [57, 3], [57, 17], [43, 17]]];
      const third = await run(empty.slice(), 'Kärnan 1.81', [step('create_element', { storey: 'Plan 1', ifc_class: 'IfcBeam', shape: { profile: 'rectangle', x: 0.1, y: 0.3, path: [[0, 0, 2], [3, 0, 6]], line: 'bottom' } }),
        step('create_property_line', { outline: neck, name: 'Halsen' }), step('create_property_line', { kind: 'setback', boundary: 'new-2', outline: two[0], further_outlines: [two[1]], name: 'Runt båda' }), step('edit_property_line', { id: 'new-3', boundary: '' })]);
      const plot = await D.require('data/ifc-step').details('boundaries', 'core-181', async () => third.bytes.slice());
      assert.deepEqual([plot.boundaries.map((x) => x.name), plot.lines.map((x) => [x.name, x.kind, x.rings, x.open])], [['Halsen'], [['Runt båda', 'setback', two, false]]]);
      // A model that counts in another unit: refused with its code, and converted when asked.
      const metres = await run(empty.slice(), 'Meter', [step('set_units', { length: 'm', convert: true }), step('create_wall', { storey: 'Plan 1', start: [0, 9], end: [6, 9], thickness: 0.2, height: 3, name: 'V9' })]);
      const mm = await run(empty.slice(), 'Millimeter', [step('set_units', { length: 'mm', convert: true }), step('create_wall', { storey: 'Plan 1', start: [0, 0], end: [6, 0], thickness: 0.2, height: 3, name: 'V1' })]);
      const no = await bridge.runIfcMerge(mm.bytes, [metres.bytes], 'new', 'origin'); assert.deepEqual([no.ok, no.code], [false, 'units'], no.error);
      const yes = await bridge.runIfcMerge(mm.bytes, [metres.bytes], 'new', 'origin', false, true); assert.ok(yes.ok, yes.error);
      assert.equal((new TextDecoder().decode(yes.bytes).match(/=\s*IFCWALL\(/g) || []).length, 2);
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 900000);
  test('core 1.58.0 with Python: a schedule read from Microsoft Project XML is made in the model, and the same file read again gives no steps', async (assert) => {
    if (!wantReal() && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await load();
    const { bridge } = D.require('data/python-bridge'); const w = D.require('ai/write-tools'); const ifcOps = D.require('data/ifc-ops');
    const files = D.require('io/schedule-files'); const importer = D.require('data/schedule-import'); const plan = D.require('data/model-schedule');
    const task = (uid, level, name, start, finish, more = '') => `<Task><UID>${uid}</UID><Name>${name}</Name><WBS>W${uid}</WBS><OutlineLevel>${level}</OutlineLevel><Start>${start}T08:00:00</Start><Finish>${finish}T17:00:00</Finish>${more}</Task>`;
    const after = (uid, type, lag) => `<PredecessorLink><PredecessorUID>${uid}</PredecessorUID><Type>${type}</Type><LinkLag>${lag}</LinkLag><LagFormat>8</LagFormat></PredecessorLink>`;
    const xml = (days) => `<?xml version="1.0"?><Project xmlns="http://schemas.microsoft.com/project"><Title>Bygget</Title><Tasks>${task(1, 1, 'Stomme', '2027-03-01', '2027-03-19', '<Summary>1</Summary>')}${task(2, 2, 'Resa', '2027-03-01', days, '<PercentComplete>25</PercentComplete>')}${task(3, 2, 'Tak', '2027-03-15', '2027-03-19', after(2, 1, 0))}${task(4, 1, 'Klart', '2027-03-22', '2027-03-22', '<Milestone>1</Milestone>' + after(3, 1, 28800) + after(2, 3, 0))}</Tasks></Project>`;
    const made = [];
    try {
      await bridge.start();
      await waitFor(() => bridge.state !== 'busy', 60000, 'Python free');
      for (const schema of ['IFC4', 'IFC2X3']) {
        const source = (await bridge.runIfcNewModel(schema, { project: 'P', site: 'Tomten', building: 'Hus', storey: 'Plan 1', elevation: 0 }, { fileName: 'p.ifc' })).bytes;
        const ds = await D.require('io/import').run(new File([source.slice()], 'p.ifc'), { format: 'model' }, null, 'Inläst ' + schema);
        made.push(ds.id);
        const project = (await files.readXml(xml('2027-03-12'))).projects[0];
        const d = importer.diff(project, await plan.load(source), { target: null, by: 'uid', room: 200 });
        const cs = w.create(ds.id);
        for (const s of d.steps) { const out = w.call(cs, s.tool, s.args); assert.ok(out.ok, s.tool + ': ' + JSON.stringify(out)); }
        const out = await ifcOps.previewChangeset(ds.id, w.toWheel(cs), { changesetId: cs.id });
        assert.equal(out.report.errors, 0, schema + ': ' + JSON.stringify(out.report.findings));
        const bytes = typeof out.bytes === 'string' ? new TextEncoder().encode(out.bytes) : new Uint8Array(out.bytes); const model = await plan.load(bytes.slice());
        const target = importer.targetOf(model, project);
        assert.ok(target !== null, 'the schedule is found by its name');
        const again = importer.diff(project, model, { target, by: importer.byOf(project, model, target), room: 200 });
        assert.deepEqual([again.total, again.same, again.gone.length, again.moved], [0, 4, 0, 0], schema + ': ' + JSON.stringify(again.steps));
        const moved = importer.diff((await files.readXml(xml('2027-03-13'))).projects[0], model, { target, by: 'uid', room: 200 });
        assert.deepEqual(moved.steps.map((s) => [s.tool, s.args.finish]), [['set_task_time', '2027-03-13']]);
        // Resa out of Stomme and before it, with an order between them (core 1.81.0, P-1433): moved, and then nothing is left to do.
        const turned = xml('2027-03-12').replace(/(<Task><UID>1<.*?)<\/Task>(<Task><UID>2<.*?<\/Task>)/, (_all, a, b) => b.replace('<OutlineLevel>2', '<OutlineLevel>1') + a + after(2, 1, 0) + '</Task>');
        const second = (await files.readXml(turned)).projects[0]; const steps = importer.diff(second, model, { target, by: 'uid', room: 200 });
        assert.deepEqual([steps.steps.map((s) => s.tool), steps.moved], [['move_task', 'link_tasks'], 1], schema);
        const next = await D.require('io/import').run(new File([bytes.slice()], 'p2.ifc'), { format: 'model' }, null, 'Flyttad ' + schema); made.push(next.id); const cs2 = w.create(next.id);
        for (const s of steps.steps) { const got = w.call(cs2, s.tool, s.args); assert.ok(got.ok, s.tool + ': ' + JSON.stringify(got)); }
        const out2 = await ifcOps.previewChangeset(next.id, w.toWheel(cs2), { changesetId: cs2.id }); assert.equal(out2.report.errors, 0, schema + ': ' + JSON.stringify(out2.report.findings));
        const last = await plan.load(typeof out2.bytes === 'string' ? new TextEncoder().encode(out2.bytes) : new Uint8Array(out2.bytes));
        assert.deepEqual(plan.rowsOf(last, target).map(({ task: k, depth }) => [k.name, depth]), [['Resa', 0], ['Stomme', 0], ['Tak', 1], ['Klart', 0]], schema);
        const left = importer.diff(second, last, { target, by: 'uid', room: 200 }); assert.deepEqual([left.total, left.same], [0, 4], schema + ': ' + JSON.stringify(left.steps));
      }
    } finally { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
    return 'ok';
  }, 900000);
})();

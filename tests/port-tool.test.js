// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of Portar in Rördelar (P-1782, ui/bearbeta/port-tool): ports given to what lies in the file without them, by its class or where it is clicked, and a run that starts at them. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = async () => { await new Promise((resolve, reject) => { Promise.resolve(D.ensure(['engines', 'ai', 'model-new', 'draw', 'bearbeta', 'kontrollera'], () => resolve(null))).catch(reject); }); };
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const flat = { o: [5, 2, 1], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

  test('ports P-1782: the side clicked is the back, a pipe gets one at each end, and a click makes one on the face', async (assert) => {
    await ready(); const tool = D.require('ui/bearbeta/port-tool'); const uses = D.require('data/port-uses'); const box = { min: [-0.3, -0.2, 0], max: [0.3, 0.2, 0.15] }; const at = (/** @type {any[]} */ list) => list.map((p) => [p.args.name, p.args.at, p.way]);
    const basin = uses.usesOf('IfcSanitaryTerminal', 'WASHHANDBASIN'); const plain = tool.byClass(basin, box, { axis: 1, way: -1 });
    assert.deepEqual(plain.map((/** @type {any} */ p) => p.args.at), uses.stepsOf(basin, { width: 0.6, depth: 0.4, height: 0.15 }).map((/** @type {any} */ p) => p.at), 'as Bygg places them');
    assert.deepEqual(plain.map((/** @type {any} */ p) => p.way), [[0, -1, 0], [0, -1, 0], [0, 0, -1]]);
    const other = tool.byClass(basin, box, { axis: 0, way: 1 }); assert.ok(other.slice(0, 2).every((/** @type {any} */ p) => p.args.at[0] === 0.3 && p.way[0] === 1), 'on the side clicked: ' + JSON.stringify(at(other))); assert.equal(other[2].args.at[2], 0);
    const off = tool.byClass(uses.usesOf('IfcAirTerminal', 'DIFFUSER'), { min: [1, 1, 2], max: [2, 2, 2.2] }, { axis: 1, way: 1 }); assert.deepEqual(at(off), [['Air', [1.5, 1.5, 2.2], [0, 0, 1]]], 'a body beside its origin');
    assert.deepEqual([tool.onBox(box, [0.3, 0.1, 0.05]), tool.onBox(box, [0.1, 0.19, -9], true)], [{ at: [0.3, 0.1, 0.05], way: [1, 0, 0] }, { at: [0.1, 0.2, 0.075], way: [0, 1, 0] }]);
    const ends = tool.atEnds({ stretches: [{ a: [5, 2, 1], b: [7, 2, 1] }, { a: [7, 2, 1], b: [7, 2, 4] }] }, flat, 'IfcPipeSegment'); assert.deepEqual([at(ends), ends[0].args.predefined_type, ends[0].args.flow_direction], [[['Start', [0, 0, 0], [-1, 0, 0]], ['End', [2, 0, 3], [0, 0, 1]]], 'PIPE', null]);
    assert.equal(tool.atEnds({ stretches: [{ a: [0, 0, 0], b: [1, 0, 0] }] }, flat, 'IfcFlowSegment')[0].args.predefined_type, null, 'a segment of no said kind');
    return 'ok';
  }, 60000);

  test('ports P-1782: only the ports it lacks, in one change, IFC2X3 without kinds, and what cannot be done is said', async (assert) => {
    await ready(); const { t } = D.require('ui/i18n'); const s = /** @type {any} */ ({ tool: 'fitting', error: '' }); let old = 'IFC4'; const ops = /** @type {any[]} */ ([]); const added = /** @type {any[][]} */ ([]);
    const kit = { s, schema: () => old, ops: () => ops, letGo() {}, render() {}, planPoint: () => [0, 0], world: (/** @type {number[]} */ q) => [...q, 0], datasetId: () => 'x', shapeOf: async () => ({ placement: flat, items: [] }), textField: () => null,
      addAll: (/** @type {any[]} */ list) => { added.push(list); for (const x of list) ops.push(Object.assign({ tool: x.tool, ref: 'new-' + (ops.length + 1) }, x.args)); return true; } };
    const says = /** @type {any} */ ({ typ: 'IfcSanitaryTerminal', kind: 'WASHHANDBASIN', names: ['Drainage'], systems: [] }); const o = /** @type {any} */ ({ kind: 'port', name: '' });
    const tool = D.require('ui/bearbeta/port-tool').create(kit, o, { read: async () => says, box: async () => ({ min: [-0.3, -0.2, 0], max: [0.3, 0.2, 0.15] }) }); const view = { snapIn3d: () => ({ at: [5.1, 1.8, 1.1] }) };
    await tool.click(view, 77, 0, 0); assert.equal(s.error, ''); assert.deepEqual([added.length, added[0].map((x) => [x.tool, x.args.element, x.args.name, x.args.system_type])], [1, [['create_port', 77, 'ColdWater', 'DOMESTICCOLDWATER'], ['create_port', 77, 'HotWater', 'DOMESTICHOTWATER']]]);
    assert.deepEqual(s.given.map((/** @type {any} */ g) => [g.id, g.dir, g.flow, g.kind]), [['new-1', [0, -1, 0], 'SINK', 'PIPE'], ['new-2', [0, -1, 0], 'SINK', 'PIPE']]); assert.ok(Math.abs(s.given[0].at[1] - 1.8) < 1e-9 && s.given[0].at[2] >= 1, 'in the model: ' + JSON.stringify(s.given[0].at));
    says.names = ['ColdWater', 'HotWater', 'Drainage']; await tool.click(view, 77, 0, 0); assert.equal(s.error, t('model.edit.fitting.port.all')); s.error = '';
    says.typ = 'IfcSensor'; says.kind = 'SMOKESENSOR'; await tool.click(view, 77, 0, 0); assert.equal(s.error, t('model.edit.fitting.port.none', { cls: 'IfcSensor SMOKESENSOR' })); s.error = '';
    o.which = 'one'; o.medium = 'wire'; o.system = 'DATA'; o.way = 'SOURCE'; await tool.click(view, 77, 0, 0); assert.equal(s.error, ''); assert.deepEqual(added[1].map((x) => x.args), [{ element: 77, name: t('model.edit.fitting.port.name', { n: 6 }), flow_direction: 'SOURCE', predefined_type: 'CABLE', system_type: 'DATA', object_type: null, at: [0.1, -0.2, 0.1] }]);
    old = 'IFC2X3'; await tool.click(view, 77, 0, 0); assert.deepEqual([added[2][0].args.predefined_type, added[2][0].args.system_type, added[2][0].args.flow_direction], [null, null, 'SOURCE']);
    return 'ok';
  }, 60000);

  test('ports P-1782: a washbasin and a pipe in a file without ports get theirs with Rördelar, and a run starts at them', async (assert) => {
    await ready(); const m = D.require('tests/fixtures/small-ifc').start({ name: 'utan-portar.ifc' }); const made = /** @type {string[]} */ ([]);
    const basin = m.add(`IFCSANITARYTERMINAL('${m.G()}',$,'Tvattställ',$,$,#${m.place(5, 2, 0.8)},#${m.box(0.6, 0.4, 0.15)},$,$)`); m.add(`IFCRELDEFINESBYTYPE('${m.G()}',$,$,$,(#${basin}),#${m.add(`IFCSANITARYTERMINALTYPE('${m.G()}',$,'Typ',$,$,$,$,$,$,.WASHHANDBASIN.)`)})`);
    const pipe = m.add(`IFCPIPESEGMENT('${m.G()}',$,'Rör',$,$,#${m.place(9, 0, 0)},#${m.box(0.1, 0.1, 2)},$,.RIGIDSEGMENT.)`); m.contain(m.storeys[0], [basin, pipe]);
    const ds = await D.require('io/import').run(m.file(), { format: 'model' }, null, 'utan-portar.ifc'); made.push(ds.id); const write = D.require('ai/write-tools'); const cs = write.create('ports'); const on = { id: basin, cls: 'IfcSanitaryTerminal', at: [5, 1.8, 0.9] }; const bytes = async () => (await D.require('data/model').original(ds.id)).bytes;
    const view = { rayIfc: (/** @type {number} */ x, /** @type {number} */ y) => ({ origin: [x / 100, y / 100, 100], direction: [0, 0, -1] }), pickAt: () => on.id, typeOf: () => on.cls, snapIn3d: () => ({ at: on.at }), spaceAt: () => null, snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool() {} };
    const bar = D.require('ui/bearbeta/model-tools').create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0 }], types: () => [], ops: () => cs.ops, openPorts: () => [], schema: () => 'IFC4', datasetId: () => ds.id, shapeOf: (/** @type {any} */ i) => D.require('data/ifc-step').shape(ds.id + ':ports', bytes, i), add: (/** @type {string} */ name, /** @type {any} */ args) => write.call(cs, name, args) }); document.body.appendChild(bar.el);
    const q = (/** @type {string} */ sel) => /** @type {any} */ (bar.el.querySelector(sel)); const error = () => (q('[data-model-tools-error]') ? q('[data-model-tools-error]').textContent : ''); const ports = () => cs.ops.filter((/** @type {any} */ o) => o.tool === 'create_port');
    const press = async (/** @type {number} */ n) => { bar.tool.click(0, 0, {}); for (let k = 0; k < 200 && ports().length < n && !error(); k++) await wait(50); assert.equal(error(), ''); assert.equal(ports().length, n); };
    try {
      bar.use('fitting'); const kind = q('[data-model-tools-form="fitting.kind"]'); kind.value = 'port'; kind.dispatchEvent(new Event('change')); assert.ok(q('[data-model-tools-form="fitting.port.which"]') && !/model\.edit\.|\{\w+\}/.test(bar.el.textContent), 'every text is there'); assert.ok(!q('[data-model-tools-form="fitting.length"]') && !q('[data-model-tools-form="fitting.name"]'), 'none of a fitting\'s fields');
      await press(3); assert.deepEqual(ports().map((/** @type {any} */ o) => [o.name, o.at[1], o.at[2]]), [['ColdWater', -0.2, ports()[0].at[2]], ['HotWater', -0.2, ports()[1].at[2]], ['Drainage', ports()[2].at[1], 0]], 'by the kind of its type');
      Object.assign(on, { id: pipe, cls: 'IfcPipeSegment', at: [9, 0.05, 1] }); await press(5); assert.deepEqual(ports().slice(3).map((/** @type {any} */ o) => [o.name, o.at]), [['Start', [0, 0, 0]], ['End', [0, 0, 2]]]);
      bar.undo(); assert.equal(ports().length, 3, 'both ends in one Ångra');
      const cold = ports()[0]; on.id = /** @type {any} */ (null); bar.use('pipe'); const go = (/** @type {number} */ x, /** @type {number} */ y) => bar.tool.click(x * 100, y * 100, {}); go(5 + cold.at[0], 2 + cold.at[1]); assert.equal(q('[data-model-tools-build="pipe.type"]').value, 'DOMESTICCOLDWATER', 'the run takes the system of the port');
      go(5 + cold.at[0], 0); go(5 + cold.at[0], 0); assert.equal(error(), ''); assert.ok(cs.ops.some((/** @type {any} */ o) => o.tool === 'connect_ports' && o.other === cold.ref), 'and is connected to it');
      return 'ok';
    } finally { bar.destroy(); bar.el.remove(); for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 120000);
})();

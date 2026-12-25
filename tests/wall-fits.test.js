// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Walls fitted to a roof or a slab that has changed (P-964): the relations read with the plan (data/ifc-step), which walls the steps leave behind
 * (data/wall-fits), the line under the steps (ui/bearbeta/near-notes) and the button of the roof or the slab chosen (ui/bearbeta/chosen-offers).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = async () => { await D.ensure(['bearbeta'], () => true); await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject)); };
  /** Two walls fitted to a roof of two slabs, one to a slab of the type 90. */
  const plans = () => [{ name: 'Plan 1', axes: [], outlines: [], fits: [
    { to: 50, guid: 'gRoof', name: 'Tak', roof: true, parts: [51, 'gA', 52, 'gB'], types: [80, 'gT'], walls: [{ id: 1, guid: 'g1', name: 'V1' }, { id: 2, guid: 'g2', name: 'V2' }] },
    { to: 60, guid: 'gSlab', name: 'Golv', roof: false, parts: [], types: [90, 'gU'], walls: [{ id: 3, guid: 'g3', name: 'V3' }] }] },
  { name: 'Plan 2', axes: [], outlines: [], fits: [{ to: 50, guid: 'gRoof', name: 'Tak', roof: true, parts: [51, 'gA', 52, 'gB'], types: [80, 'gT'], walls: [{ id: 4, guid: 'g4', name: 'V4' }] }] }];

  test('wall fits: which walls a changed roof or slab leaves behind, until they are fitted again (P-964)', async (assert) => {
    await ready(); const { loose, targetOf } = D.require('data/wall-fits');
    const of = (/** @type {any[]} */ ...ops) => loose(ops, plans()).map((/** @type {any} */ x) => [x.to, x.walls.join()]);
    const pitch = { tool: 'edit_element', id: 'gRoof', pitch: 40 };
    assert.deepEqual(of(pitch), [[50, '1,2,4']], 'on both storeys');
    assert.deepEqual(of({ tool: 'edit_element', id: 50, pitch: null, name: 'Nytt' }), [], 'a new name changes no shape');
    assert.deepEqual(of({ tool: 'edit_element', id: 50, overhang: 0.6 }), [], 'nor does the overhang over the walls');
    assert.deepEqual(of(pitch, { tool: 'extend_walls', ids: [1, 'g2', 4], to: 50 }), [], 'fitted again');
    assert.deepEqual(of(pitch, { tool: 'extend_walls', ids: [1], to: 50 }, pitch), [[50, '1,2,4']], 'and changed once more');
    assert.deepEqual(of(pitch, { tool: 'extend_walls', ids: [1], to: 60 }, { tool: 'edit_element', id: 2, height: 3 }, { tool: 'delete_elements', ids: ['g4'] }), [], 'to another slab, a height of its own, gone');
    assert.deepEqual(of(pitch, { tool: 'transform_elements', ids: [1], dx: 1, dy: 0, dz: 0 }), [[50, '2,4']], 'the core fits a wall it moves');
    assert.deepEqual(of({ tool: 'transform_elements', ids: [50, 1, 2, 4], dx: 0, dy: 0, dz: 1 }), [], 'moved together');
    assert.deepEqual(of({ tool: 'transform_elements', ids: [60], dx: 1, dy: 0, dz: 0 }), [], 'a level slab moved sideways');
    assert.deepEqual(of({ tool: 'transform_elements', ids: ['gSlab'], dx: 0, dy: 0, dz: 0.5 }), [[60, '3']]);
    assert.deepEqual(of({ tool: 'transform_elements', ids: [51], dx: 0, dy: 0, dz: 0.2 }), [[50, '1,2,4']], 'a roof slab stands for its roof');
    assert.deepEqual(of({ tool: 'edit_type', id: 90, layers: [{}] }, { tool: 'edit_type', id: 80, name: 'X' }), [[60, '3']], 'a type\'s new layers, not its new name');
    assert.deepEqual(of({ tool: 'edit_element', id: 60, thickness: 0.3 }, { tool: 'delete_elements', ids: [60] }), [], 'the slab gone');
    // A storey at another height (P-1210): the roof and the slab on a storey of their own above the walls.
    const above = () => { const list = plans(); list.forEach((/** @type {any} */ x, /** @type {number} */ i) => { x.id = i + 1; for (const y of x.fits) y.on = y.roof ? 3 : 1; }); list.push({ id: 3, gid: 'gTop', name: 'Tak', axes: [], outlines: [] }); return list; };
    const at = (/** @type {any[]} */ ...ops) => loose(ops, above()).map((/** @type {any} */ x) => [x.to, x.walls.join()]);
    const lift = { tool: 'edit_storey', storey: 'gTop', elevation: 5, contents: 'move' };
    assert.deepEqual(at(lift), [[50, '1,2,4']], 'the storey the roof stands on');
    assert.deepEqual([at(Object.assign({}, lift, { contents: 'stay' })), at({ tool: 'edit_storey', storey: 'Tak', name: 'Vind' }), at(lift, { tool: 'extend_walls', ids: [1, 2, 4], to: 50 })], [[], [], []], 'what it holds stays, a new name, fitted again');
    assert.deepEqual(at(Object.assign({}, lift, { storey: 'Plan 2' })), [[50, '4']], 'the walls of one storey');
    assert.deepEqual(at(Object.assign({}, lift, { storey: 'Plan 1' })), [[50, '1,2']], 'and the slab goes with its walls');
    // Drawn in the same change set, by their refs; then with the plan of the preview, where they have ids of their own.
    const drawn = [{ tool: 'create_roof', ref: 'new-9', name: 'Kupa' }, { tool: 'create_wall', ref: 'new-8' }, { tool: 'extend_walls', ids: ['new-8', 3], to: 'new-9' }, { tool: 'edit_element', id: 'new-9', pitch: 20 }];
    assert.deepEqual(loose(drawn, plans()).map((/** @type {any} */ x) => [x.to, x.name, x.roof, x.walls]), [['new-9', 'Kupa', true, [3, 'new-8']]]);
    const seen = [{ fits: [{ to: 700, guid: 'gN', name: 'Kupa', roof: true, parts: [], types: [], walls: [{ id: 800, guid: 'g8', name: '' }, { id: 3, guid: 'g3', name: '' }] }] }];
    assert.deepEqual(loose(drawn, seen, (/** @type {string} */ id) => ({ 700: 'new-9', 800: 'new-8' }[id])).map((/** @type {any} */ x) => [x.to, x.walls]), [['new-9', ['new-8', 3]]]);
    assert.deepEqual([targetOf(plans(), 52).walls.length, targetOf(plans(), 60).walls.length, targetOf(plans(), 1)], [3, 1, null]);
    return 'ok';
  }, 30000);

  test('wall fits: the plan reads what walls are fitted to, a roof slab as its roof, and no other relation (P-964)', async (assert) => {
    await ready(); const text = D.require('tests/fixtures/drawing-house').ifcText({});
    const ids = (/** @type {string} */ cls) => Array.from(text.matchAll(new RegExp('#(\\d+)=' + cls + '\\(', 'g'))).map((/** @type {any} */ m) => Number(m[1]));
    const [south, east] = ids('IFCWALL'); const [floor, top] = ids('IFCSLAB');
    const rel = (/** @type {number} */ n, /** @type {string} */ cls, /** @type {string} */ rest) => `#${n}=${cls}('0Passning${String(n).padStart(13, '0')}',$,${rest});\n`;
    const more = rel(9001, 'IFCROOF', '\'Tak\',$,$,$,$,$,$') + rel(9002, 'IFCRELAGGREGATES', `$,$,#9001,(#${top})`) + rel(9003, 'IFCRELCONNECTSELEMENTS', `$,$,$,#${south},#9001`) + rel(9004, 'IFCRELCONNECTSELEMENTS', `$,$,$,#${east},#${top}`)
      + rel(9005, 'IFCRELCONNECTSELEMENTS', `'Clipping','BELOW',$,#${south},#${floor}`) + rel(9006, 'IFCRELCONNECTSELEMENTS', `'Apart',$,$,#${south},#${east}`) + rel(9007, 'IFCSLABTYPE', '\'B1\',$,$,$,$,$,$,.ROOF.') + rel(9009, 'IFCRELCONTAINEDINSPATIALSTRUCTURE', `$,$,(#9001),#${ids('IFCBUILDINGSTOREY')[1]}`) + rel(9008, 'IFCRELDEFINESBYTYPE', `$,$,(#${top}),#9007`);
    const at = text.lastIndexOf('ENDSEC;'); const st = (await D.require('data/ifc-step').plan(new TextEncoder().encode(text.slice(0, at) + more + text.slice(at)))).storeys;
    const [fit] = st[0].fits; assert.equal(st[0].fits.length, 1); assert.equal(st[1].fits, undefined, 'the walls\' storey has it');
    assert.deepEqual([st[0].gid.length, fit.on], [22, st[1].id], 'the storeys by their GlobalId, and the one the roof stands on');
    assert.deepEqual([fit.to, fit.name, fit.roof, fit.parts[0], fit.types[0], fit.walls.map((/** @type {any} */ w) => [w.id, w.name])], [9001, 'Tak', true, top, 9007, [[south, 'V1'], [east, 'V2']]]);
    return 'ok';
  }, 60000);

  test('wall fits: the line under the steps and the chosen roof\'s button lay extend_walls, once (P-964)', async (assert) => {
    await ready(); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('fits'); const all = plans(); const add = (/** @type {string} */ name, /** @type {any} */ args) => writeTools.call(cs, name, args);
    const host = document.createElement('div'); document.body.appendChild(host); const { t } = D.require('ui/i18n');
    const line = D.require('ui/bearbeta/near-notes').fits({ scope: 'fits|', plans: () => ({ of: () => all[0], all }), taken: () => ({ steps: 0, report: null }), add, again: () => draw() });
    const draw = () => { const el = line(cs.ops); host.replaceChildren(...(el ? [el] : [])); return el; };
    const press = (/** @type {string} */ sel) => { const el = /** @type {any} */ (host.querySelector(sel)); (el.querySelector('button') || el).click(); };
    const chosen = () => { const el = D.require('ui/bearbeta/chosen-offers').part({ id: 51, type: 'IfcSlab' }, all, cs.ops, add); host.replaceChildren(...(el ? [el] : [])); return el; };
    try {
      assert.ok(chosen(), 'the button stands for a roof changed in an earlier version'); assert.ok(!add('edit_element', { id: 50, pitch: 40 }).error);
      draw(); assert.ok((host.textContent || '').includes(t('near.refit', { n: 3, name: t('near.refit.roof') })), host.textContent || '');
      press('[data-near-fix]'); assert.deepEqual([cs.ops[1].tool, cs.ops[1].ids, cs.ops[1].to], ['extend_walls', [1, 2, 4], 50]);
      assert.equal(draw(), null, 'nothing left to say'); assert.equal(chosen(), null, 'nor to press');
      cs.ops.length = 0; chosen(); press('[data-model-refit]'); assert.deepEqual([cs.ops[0].tool, cs.ops[0].ids, cs.ops[0].to], ['extend_walls', [1, 2, 4], 50]);
      assert.equal(D.require('ui/bearbeta/chosen-offers').part({ id: 1, type: 'IfcWall' }, all, [], add), null);
      // Walls that end at the roof already are not offered, those it has left are (G409).
      const box = (/** @type {number[]} */ r) => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]; const seat = { origin: [0, 4, 0], angle: 0 };
      const gable = (/** @type {number} */ slope) => ({ name: 'Plan 1', frame: { origin: [10, 5, 3], angle: 0.4 }, axes: [{ id: 1, pts: [[0, 4], [8, 4]] }, { id: 2, pts: [[0, 0], [8, 0]] }], fits: [{ to: 50, guid: 'gRoof', name: 'Tak', roof: true, parts: [51, 52], types: [], walls: [{ id: 1, guid: 'g1' }, { id: 2, guid: 'g2' }] }],
        outlines: [{ id: 51, type: 'IfcSlab', rings: [box([-1, -1, 4, 5])], under: [slope, 0, 2.6] }, { id: 52, type: 'IfcSlab', rings: [box([4, -1, 9, 5])], under: [-slope, 0, 2.6 + 8 * slope] },
          { id: 1, type: 'IfcWall', rings: [box([0, 3.9, 8, 4.1])], top: 4.6, seat, cuts: [{ at: [0, 0, 2.6], up: [-0.5, 0, 1] }, { at: [8, 0, 2.6], up: [0.5, 0, 1] }] }, { id: 2, type: 'IfcWall', rings: [box([0, -0.1, 8, 0.1])], top: 2.6, seat: { origin: [0, 0, 0], angle: 0 } }] });
      const { misfits, targetOf } = D.require('data/wall-fits'); const left = (/** @type {any[]} */ list) => misfits(list, targetOf(list, 50)).map((/** @type {any} */ w) => w.id);
      assert.deepEqual([left([gable(0.5)]), left([gable(0.6)])], [[2], [1, 2]], 'the gable under the roof fits until the roof is steeper');
      // A curved wall is followed along its line: one bent half a metre to the side under the same gable (core 1.123.0, P-2236).
      const bent = gable(0.5); bent.axes[0] = Object.assign(bent.axes[0], { bent: true, pts: [[0, 4], [2, 4.3], [4, 4.5], [6, 4.3], [8, 4]] }); assert.deepEqual([left([bent]), left([Object.assign(gable(0.6), { axes: bent.axes })])], [[2], [1, 2]]);
      const part = (/** @type {any[]} */ list) => D.require('ui/bearbeta/chosen-offers').part({ id: 50, type: 'IfcRoof' }, list, [], add); const fitted = gable(0.5); fitted.fits[0].walls.pop();
      assert.equal(part([fitted]), null, 'nothing to press'); assert.equal(part([gable(0.5)]).querySelector('[data-model-refit]').getAttribute('data-model-refit'), '1');
    } finally { host.remove(); }
    return 'ok';
  }, 60000);
})();

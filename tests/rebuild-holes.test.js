// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The pieces of wall that go with doors and windows put in, moved or demolished in a wall that stands already (P-2546, ui/bearbeta/rebuild-holes and
 * data/opening-fills): what the model says of its openings, which steps are laid and when none are, that a moved window is told to be a copy, that
 * whether a piece bears is only written when it is said, and that Ångra takes them all. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const rebuildHoles = D.require('ui/bearbeta/rebuild-holes');
  const t = D.require('ui/i18n').t;
  /** A wall 10 that stands, with a window 11 (1 × 1 m) of its own status none, and a wall 20 that is new, with a window 21. */
  const facts = () => ({ words: new Map([[10, 'EXISTING'], [11, 'EXISTING'], [20, 'NEW'], [21, 'NEW']]), fills: new Map([[11, { opening: 12, wall: 10, width: 1, height: 1 }], [21, { opening: 22, wall: 20, width: 1, height: 1 }]]), pieces: new Map() });
  const CLASS = { 10: 'IfcWall', 11: 'IfcWindow', 20: 'IfcWall', 21: 'IfcWindow' };
  function kit(more = {}) { return Object.assign({ facts, ops: () => [], status: () => 'NEW', schema: () => 'IFC4X3', has: () => true, typeOf: (id) => CLASS[id] || '' }, more); }
  /** The steps as they would be laid, with a ref to each that makes something. */
  function laid(steps) {
    const refs = []; let last = /** @type {any[]} */ ([]); let n = 0;
    return steps.map((x) => { const args = typeof x.args === 'function' ? x.args(refs, last) : x.args; const many = x.tool === 'copy_elements' ? args.ids.map(() => 'new-' + ++n) : []; refs.push(many[many.length - 1] || (/^(create|fill)_/.test(x.tool) ? 'new-' + ++n : null)); last = many; return [x.tool, args]; });
  }

  test('Rebuilding: the model says which wall an opening is in, how large it is and which pieces it holds (P-2546)', async (assert) => {
    const made = D.require('tests/fixtures/filled-openings').make(); const { ids } = made; const ds = await D.require('io/import').run(made.file, { format: 'model' }, null, 'Hål');
    try {
      const got = await D.require('data/opening-fills').read(ds.id);
      assert.deepEqual(got.fills.get(ids['Fonster Igen']), { opening: ids['Oppning Igen'], wall: ids.Vagg, width: 1, height: 1 }); assert.equal(got.fills.size, 2, 'the pieces are no doors or windows');
      assert.deepEqual([got.pieces.get(ids['Oppning Igen']), got.pieces.get(ids['Oppning Hal'])], [[{ id: ids['Bit Igen'], status: 'NEW' }], [{ id: ids['Bit Hal'], status: 'DEMOLISH' }]]);
      assert.deepEqual(['Vagg', 'Fonster Igen', 'Fonster Hal', 'Oppning Igen', 'Oppning Hal'].map((x) => got.words.get(ids[x])), ['EXISTING', 'DEMOLISH', 'NEW', 'DEMOLISH', 'NEW'], 'the openings too');
      const holes = rebuildHoles.create(kit({ facts: () => got, typeOf: (id) => (id === ids['Fonster Igen'] || id === ids['Fonster Hal'] ? 'IfcWindow' : 'IfcWall') }));
      assert.deepEqual([holes.lacks(ids['Fonster Igen']), holes.lacks(ids['Fonster Hal'])], ['', ''], 'both have their piece');
    } finally { await D.require('data/datasets').remove(ds.id, { quiet: true }); }
  }, 60000);

  test('Rebuilding: a new window in a wall that stands takes out a piece, a moved one is a copy and leaves the old, and else nothing is done (P-2546)', (assert) => {
    const holes = rebuildHoles.create(kit()); const make = { wall_id: 10, offset: 3, sill: 1, width: 1, height: 1, fill: 'window' };
    const cut = holes.stepsFor('create_opening', make); assert.equal(cut.say, 'made');
    assert.deepEqual(laid(cut.steps), [['create_opening', make], ['fill_wall_opening', { id: 'new-1', status: 'DEMOLISH', type: null, load_bearing: null, name: null }]]);
    const moved = holes.stepsFor('transform_elements', { ids: [11], dx: 2, dy: 0, dz: 0 }); assert.equal(moved.say, 'moved');
    assert.deepEqual(laid(moved.steps), [['copy_elements', { ids: [11], dx: 2, dy: 0, dz: 0 }], ['set_status', { ids: [11], status: 'DEMOLISH' }], ['fill_wall_opening', { id: 11, status: 'NEW', type: null, load_bearing: null, name: null }], ['fill_wall_opening', { id: 'new-1', status: 'DEMOLISH', type: null, load_bearing: null, name: null }]]);
    // A hole that says that it stands is new while it is copied, so that the copy's is, and then to be demolished (P-2563); one that says NEW already is only that.
    const says = facts(); says.words.set(12, 'EXISTING'); const told = laid(rebuildHoles.create(kit({ facts: () => says })).stepsFor('transform_elements', { ids: [11], dx: 2, dy: 0, dz: 0 }).steps);
    assert.deepEqual(told.map(([tool, a]) => [tool, a.ids || a.id, a.status]), [['set_status', [12], 'NEW'], ['copy_elements', [11], undefined], ['set_status', [11, 12], 'DEMOLISH'], ['fill_wall_opening', 11, 'NEW'], ['fill_wall_opening', 'new-1', 'DEMOLISH']]);
    says.words.set(12, 'NEW'); assert.deepEqual(laid(rebuildHoles.create(kit({ facts: () => says })).stepsFor('transform_elements', { ids: [11], dx: 2, dy: 0, dz: 0 }).steps).map((x) => x[1].ids || x[1].id), [[11], [11], [12], 11, 'new-1']);
    const near = holes.stepsFor('transform_elements', { ids: [11], dx: 0.4, dy: 0, dz: 0 }); assert.deepEqual([near.say, laid(near.steps).map((x) => x[0])], ['moved.close', ['copy_elements', 'set_status']], 'holes that meet get no pieces, and it is said');
    const seat = (args, was) => { const got = holes.stepsFor('move_opening', Object.assign({ id: 11, wall_id: 10, offset: 4, sill: null }, args), was); return [got.say, laid(got.steps).map((x) => [x[0], x[1].id || x[1].ids])]; };
    assert.deepEqual(seat({}, { offset: 1, width: 1, sill: 1, height: 1 }), ['moved', [['copy_elements', [11]], ['set_status', [11]], ['move_opening', 'new-1'], ['fill_wall_opening', 11], ['fill_wall_opening', 'new-1']]]);
    assert.equal(seat({ offset: 1.5 }, { offset: 1, width: 1, sill: 1, height: 1 })[0], 'moved.close'); assert.equal(seat({}, null)[0], 'moved.close', 'not known where it was');
    assert.deepEqual(seat({ wall_id: 20 }, null)[1].filter((x) => x[0] === 'fill_wall_opening'), [['fill_wall_opening', 11]], 'into a new wall nothing is taken out of it');
    for (const [name, args, why] of /** @type {any[]} */ ([['create_opening', Object.assign({}, make, { wall_id: 20 }), 'a new wall'], ['create_opening', Object.assign({}, make, { depth: 0.1 }), 'a recess'], ['transform_elements', { ids: [21], dx: 2 }, 'a new window'], ['transform_elements', { ids: [11, 10], dx: 2 }, 'the wall along'], ['edit_element', { id: 11 }, 'another step']])) assert.equal(holes.stepsFor(name, args), null, why);
    for (const more of [{ status: () => '' }, { status: () => 'EXISTING' }, { has: () => false }, { schema: () => 'IFC2X3' }, { facts: () => null }]) assert.equal(rebuildHoles.create(kit(more)).stepsFor('create_opening', make), null, JSON.stringify(Object.keys(more)));
    const ops = [{ tool: 'create_wall', ref: 'new-1', status: 'EXISTING' }, { tool: 'create_opening', ref: 'new-2', wall_id: 'new-1', fill: 'door' }]; const own = rebuildHoles.create(kit({ ops: () => ops }));
    assert.ok(own.stepsFor('create_opening', Object.assign({}, make, { wall_id: 'new-1' })), 'a wall drawn as existing in the same change'); assert.ok(own.mayDemolish(['new-2']), 'and its door');
  });

  test('Rebuilding: what hangs on the openings waits until they are read, and nothing else does (P-2943)', (assert) => {
    const early = (more = {}) => rebuildHoles.create(kit(Object.assign({ facts: () => null }, more))); const waits = [['create_opening', { wall_id: 10 }], ['move_opening', { id: 11 }], ['transform_elements', { ids: [10, 11] }], ['copy_elements', { ids: [11] }], ['remove', { ids: [11] }]];
    for (const [name, args] of /** @type {any[]} */ (waits)) { assert.equal(early().undecided(name, args), true, name); assert.equal(rebuildHoles.create(kit()).undecided(name, args), false, name + ' when read'); assert.equal(early({ status: () => '' }).undecided(name, args), name === 'remove', name + ' when nothing is said to be new'); }
    for (const [name, args] of /** @type {any[]} */ ([['create_wall', {}], ['transform_elements', { ids: [10] }], ['create_opening', { wall_id: 10, depth: 0.1 }], ['remove', { ids: [10] }], ['move_opening', null]])) assert.equal(early().undecided(name, args), false, name);
    assert.equal(early({ schema: () => 'IFC2X3' }).undecided('remove', { ids: [11] }), false, 'a file that knows no status');
  });

  test('Rebuilding: demolished, the hole is bricked up like the wall or as chosen, and what the piece bears is written only when it is said (P-2546)', async (assert) => {
    let ops = /** @type {any[]} */ ([]); const holes = rebuildHoles.create(kit({ ops: () => ops, types: () => [{ value: 'T1', label: 'Lätt vägg' }] })); const tools = (steps) => laid(steps).map((x) => x[0]);
    assert.deepEqual([holes.mayDemolish([11]), holes.mayDemolish([21]), holes.mayDemolish([10]), holes.mayDemolish([])], [true, false, false, false]);
    assert.deepEqual(tools(holes.demolish([11], { fill: true, type: '', bears: '' })), ['set_status', 'fill_wall_opening'], 'nothing said of the load'); assert.deepEqual(tools(holes.demolish([11], { fill: false, type: '', bears: '' })), ['set_status']);
    const full = laid(holes.demolish([11], { fill: true, type: 'T1', bears: 'false' })); assert.deepEqual([full.length, full[1][1].type, full[1][1].load_bearing], [2, 'T1', false]);
    // An opening of the file that says something else than what goes with the piece is given that; one that says nothing gets it from the core.
    const says = facts(); says.words.set(12, 'EXISTING'); const other = rebuildHoles.create(kit({ facts: () => says })); assert.deepEqual(laid(other.demolish([11], { fill: true, type: '', bears: '' }))[1], ['set_status', { ids: [12], status: 'DEMOLISH' }]);
    const wait = async (fn) => { for (let i = 0; i < 200; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 25)); } throw new Error('no dialog'); };
    const asked = holes.askDemolish([11]); const body = await wait(() => document.querySelector('[data-rebuild-demolish]')); const dlg = body.closest('dialog');
    const type = body.querySelector('[data-rebuild-type]'); type.value = 'T1'; type.dispatchEvent(new Event('change')); assert.ok(!/rebuild\./.test(dlg.textContent) && dlg.textContent.includes(t('rebuild.demolish.go')), dlg.textContent);
    const go = dlg.querySelector('.dm-dialog-actions dm-button[variant="primary"]'); (go.querySelector('button') || go).click(); const answer = /** @type {any} */ (await asked); assert.deepEqual(laid(answer.steps).map((x) => x[1].type), [undefined, 'T1']);
    // Its status set in another panel: the inspector offers what is lacking, and no more when it is laid.
    ops = [{ tool: 'set_status', ids: [11], status: 'DEMOLISH' }]; assert.equal(holes.lacks(11), 'fill'); let got = /** @type {any[]} */ ([]); const offer = holes.offer(11, (steps) => { got = steps; }); document.body.append(offer);
    offer.querySelector('[data-rebuild-offer-go] button').click(); offer.remove(); assert.deepEqual(tools(got), ['fill_wall_opening']); ops = ops.concat(Object.assign({ tool: 'fill_wall_opening' }, got[0].args)); assert.equal(holes.lacks(11), '');
    // Taken out of the model, the demolished window takes the piece along, so that is asked first.
    assert.deepEqual([holes.closed([11, 10]), rebuildHoles.create(kit()).closed([11])], [[11], []]);
    for (const [variant, want] of /** @type {Array<[string, boolean]>} */ ([['primary', false], ['danger', true]])) {
      const drop = holes.askDrop([11]); const text = await wait(() => document.querySelector('[data-rebuild-drop]')); const b = text.closest('dialog').querySelector(`.dm-dialog-actions dm-button[variant="${variant}"]`); (b.querySelector('button') || b).click();
      assert.equal(await drop, want); await wait(() => !document.querySelector('[data-rebuild-drop]'));
    }
    ops = [{ tool: 'set_status', ids: [11], status: 'NEW' }]; assert.equal(holes.lacks(11), 'cut');
  }, 30000);

  test('Rebuilding: in Rita a new window in a wall that stands lays its piece, it is said, and Ångra takes both (P-2546)', async (assert) => {
    await new Promise((resolve, reject) => D.ensure(['ai'], resolve).catch(reject));
    const tools = D.require('ui/bearbeta/model-tools'); const writeTools = D.require('ai/write-tools'); const cs = writeTools.create('p'); const has = writeTools.has; const own = has('fill_wall_opening');
    const view = { tool: null, rayIfc: (x, y) => ({ origin: [x / 10, y / 10, 100], direction: [0, 0, -1] }), pickAt: (_x, y) => (Math.abs(y) < 2 ? 10 : null), axisOf: (id) => (id === 10 ? [[0, 0], [6, 0]] : null), snapNear: () => null, cornerNear: () => null, select() {}, setSketch() {}, setTool(tl) { this.tool = tl; } };
    // Until the core has the operation the step is stood in for.
    const call = (name, args) => { if (name !== 'fill_wall_opening' || own) return writeTools.call(cs, name, args); cs.refs++; const op = Object.assign({ tool: name }, args, { ref: 'new-' + cs.refs }); cs.ops.push(op); return { ref: op.ref, description: name + op.ref }; };
    if (!own) writeTools.has = (name) => name === 'fill_wall_opening' || has(name);
    const bar = tools.create({ handle: () => view, storeys: () => [{ name: 'Plan 1', elevation: 0, frame: { origin: [0, 0, 0], angle: 0 } }], add: call, ops: () => cs.ops, schema: () => 'IFC4X3', openingFacts: facts, typeOf: (id) => CLASS[id] || '', drawnAs: { now: () => 'NEW', set() {} } });
    document.body.appendChild(bar.el);
    try {
      bar.use('window'); bar.tool.click(30, 0, {});
      assert.deepEqual(cs.ops.map((op) => [op.tool, op.status || '']), [['create_opening', ''], ['set_status', 'NEW'], ['fill_wall_opening', 'DEMOLISH']]); assert.equal(cs.ops[2].id, cs.ops[0].ref);
      assert.ok(document.body.textContent.includes(t('rebuild.said.made')), 'it is said');
      if (own) { bar.el.querySelector('[data-model-tools-undo]').querySelector('button').click(); assert.equal(cs.ops.length, 0, 'Ångra takes them all'); }
    } finally { writeTools.has = has; bar.destroy(); bar.el.remove(); D.require('ui/overlays').toast.clearReminders(); }
  }, 60000);
})();

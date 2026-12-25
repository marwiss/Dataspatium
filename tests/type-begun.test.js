// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A type begun before it is drawn (P-2706) and the origin of a type or an object moved (P-2707): the steps and their words, Ny typ, Ändra
 * klass, Ge en typ formen and Flytta till föreslagen nollpunkt in Objekt, and with Python the form given later and a move after which a
 * turned occurrence and one laid as its mirror image stand where they stood, in IFC4 and IFC4X3. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) throw new Error('timeout: ' + what); await wait(30); } };
  const python = async () => /[?&]python=1/.test(location.search) || !!(await D.require('engines/python/catalog').cachedRuntime());
  const fileOf = async (/** @type {string} */ id) => new Uint8Array((await D.require('data/model').original(id)).bytes);

  test('type-begun: a type without a form, its class, its form and a moved origin as steps, and their words', async (assert) => {
    await ready(['ai']); const w = D.require('ai/write-tools'); const { t } = D.require('ui/base'); const cs = w.create('begun'); const call = (/** @type {string} */ tool, /** @type {any} */ args) => w.call(cs, tool, args); const last = () => cs.ops[cs.ops.length - 1];
    const made = call('create_type', { name: 'Bänk', ifc_class: null }); assert.ok(made.ok, JSON.stringify(made)); assert.deepEqual([last().tool, last().name, 'ifc_class' in last()], ['create_type', 'Bänk', false]); const ref = last().ref; assert.ok(/^new-/.test(ref));
    assert.ok(w.describe(last()).includes(t('ai.change.create_type.unknown'))); assert.ok(!call('create_type', { name: ' ' }).ok && !call('create_type', { name: 'X', ifc_class: 'bench' }).ok);
    assert.ok(call('change_class', { ids: [ref], ifc_class: 'IfcFurnitureType' }).ok, 'a type changes class'); assert.ok(!call('change_class', { ids: [ref], ifc_class: 'IfcSpaceType' }).ok, 'but not to a room\'s');
    assert.ok(call('update_type_from_element', { id: 12, type: ref }).ok); assert.deepEqual([last().id, last().type], [12, ref]); assert.equal(w.describe(last()), t('ai.change.update_type_from_element.form', { type: ref, id: '12' }));
    assert.ok(call('move_origin', { id: ref, point: [1, 0, 0.5], x_axis: [0, 1, 0] }).ok); assert.deepEqual(w.toWheel(cs)[cs.ops.length - 1], { tool: 'move_origin', id: ref, point: [1, 0, 0.5], x_axis: [0, 1, 0] });
    for (const bad of [{ id: ref }, { point: [0, 0, 1] }, { id: ref, x_axis: [0, 0, 0] }, { id: ref, point: [1, 2] }]) assert.ok(!call('move_origin', bad).ok, JSON.stringify(bad));
    const words = D.require('ai/core-words'); const said = (/** @type {string} */ x) => words.wordsOf(x);
    assert.equal(said("type 'Bänk' has no form yet, so there is nothing to place: give shape, or draw it once and let update_type_from_element give the type its form"), t('core.err.form.none', { type: "'Bänk'" }));
    assert.equal(said("the origin of IfcSign 'A' (#4) cannot be moved: its shape is stretched unevenly"), t('core.err.origin.stays', { element: "IfcSign 'A' (#4)", why: t('core.part.origin.stretched') }));
    assert.equal(words.noteOf("the origin of type 'Bänk' is moved; the placements of its 3 occurrences were counted anew, and nothing has moved"), t('core.note.origin.type', { type: "'Bänk'", n: '3' }));
  }, 60000);

  test('type-begun: a place in the box and a turned front give the point and the axis that put the front towards -Y', async (assert) => {
    await ready(['ai', 'bearbeta']); const o = D.require('data/object-origin'); const box = { min: [0, 0, 0], max: [4, 2, 1] };
    const at = (/** @type {string} */ place, /** @type {string} */ front) => o.pointOf(box, o.shareOf(place, front));
    assert.deepEqual([at('back', 'front'), at('back', 'back'), at('back', 'right'), at('back', 'left')], [[2, 2, 0], [2, 0, 0], [0, 1, 0], [4, 1, 0]], 'the middle of the side across from the front');
    assert.deepEqual([at('frontleft', 'front'), at('frontleft', 'back'), at('frontleft', 'right'), at('frontleft', 'left')], [[0, 0, 0], [4, 2, 0], [4, 0, 0], [0, 2, 0]], 'to the left of one who looks at the front');
    // The new Y is Z x X, and the front, -Y, points where the front was.
    for (const [front, was] of /** @type {[string, number[]][]} */ ([['back', [0, 1]], ['right', [1, 0]], ['left', [-1, 0]]])) { const x = o.FRONTS[front]; assert.deepEqual([x[1], -x[0]].map((v) => v + 0), was, front); }
    assert.equal(o.told('IfcStairType', { min: [0, 0, 0], max: [1, 1, 1] }).kind, 'drawn');
  }, 60000);

  test('type-begun in Rita: Ny typ, Ändra klass, Ge en typ formen and the origin moved, each told and one step', async (assert) => {
    await ready(['ai', 'bearbeta', 'model-new']); const datasets = D.require('data/datasets'); const { t } = D.require('ui/base'); const io = D.require('data/ifc-ops'); const was = { typeFollowOf: io.typeFollowOf, originFactsOf: io.originFactsOf };
    const f = D.require('tests/fixtures/small-ifc').start({ name: 'begynt.ifc' }); const { add, G, place } = f; const seat = add(`IFCFURNITURE('${G()}',$,'Bänk vid entrén',$,$,#${place(2, 3, 0)},#${f.box(1.8, 0.5, 0.8, false, [2, 0])},$,.NOTDEFINED.)`); f.contain(f.storeys[0], [seat]);
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:9000; background:white;'; document.body.appendChild(root); const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel)); let id = /** @type {string|null} */ (null);
    const dialog = (/** @type {string} */ sel) => /** @type {any} */ (Array.from(document.querySelectorAll('dialog ' + sel)).pop()); const press = (/** @type {any} */ el) => { (el.querySelector('button') || el).click(); };
    try {
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); const ds = await D.require('io/import').run(new File([f.text()], 'begynt.ifc'), { format: 'model' }, null, 'Begynt'); id = ds.id;
      await until(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === id), 5000, 'in the store'); shell.store.set({ openElement: { datasetId: id, id: seat, ids: [seat] } }); shell.activate('rita');
      await until(() => { const b = q('[data-model-open-object] button'); if (b && !q('[data-object-shown]')) b.click(); return q(`[data-object-shown="${seat}"]`) && q('.dm-left [data-object-new-type] button'); }, 60000, 'Ny typ under Typer');
      // Begun with a name alone: it waits, without a form, and its class can be chosen later.
      press(q('[data-object-new-type]')); await until(() => dialog('[data-type-new-class]'), 30000, 'the classes'); press(dialog('[data-type-new-go]')); await wait(60); assert.equal(dialog('[data-type-new-name]').getAttribute('error'), t('object.new.noname')); const name = dialog('[data-type-new-name]'); name.value = 'Bänk 180'; name.dispatchEvent(new Event('input')); assert.equal(dialog('[data-type-new-class]').value, '');
      /*begun*/ press(dialog('[data-type-new-go]')); const row = await until(() => q('.dm-left [data-object-waiting]'), 10000, 'the type in the tree'); assert.ok(row.textContent.includes('Bänk 180') && row.textContent.includes(t('object.new.waiting')), row.textContent); assert.ok(q('.dm-left [data-object-types]').textContent.includes('IfcBuildingElementProxyType'));
      press(q('[data-object-waiting-class]')); const pick = await until(() => dialog('[data-type-new-class]'), 30000, 'its class'); pick.value = 'IfcFurniture'; pick.dispatchEvent(new Event('change')); press(dialog('[data-type-new-go]')); await until(() => q('.dm-left [data-object-types]').textContent.includes('IfcFurnitureType'), 10000, 'under its class');
      // The bench gives it the form, once what follows is told.
      const asked = /** @type {any[]} */ ([]); io.typeFollowOf = async (/** @type {any[]} */ ...a) => { asked.push(a); return { form: 'shape', occurrences: 0, follow: 0, untied: [] }; };
      const give = await until(() => q('.dm-right [data-object-used-form]'), 10000, 'Ge en typ formen'); press(give); await until(() => dialog('[data-type-follow="told"]'), 20000, 'told');
      /*given*/ assert.ok(dialog('[data-type-follow]').textContent.includes(t('object.form.shape'))); assert.deepEqual([asked[0][1], asked[0][2].length, /^new-/.test(asked[0][3])], [seat, 2, true]);
      press(dialog('[data-type-follow-go]')); await until(() => !q('.dm-right [data-object-used-form]'), 10000, 'no type lacks a form now'); assert.ok(q('.dm-left [data-object-waiting]').textContent.includes(t('object.new.formed')));
      // The origin two metres from the bench: the proposal, another corner, and the move told first.
      const sec = await until(() => q('.dm-right [data-object-origin="floor"]'), 20000, 'its origin'); await until(() => sec.querySelector('[data-origin-move]'), 20000, 'it may be moved'); const go = () => sec.querySelector('[data-origin-move]'); assert.equal(go().getAttribute('label'), t('object.origin.move')); const canvas = q('[data-model-frame] .dm-model-host canvas');
      const where = sec.querySelector('[data-origin-place]'); where.value = 'backleft'; where.dispatchEvent(new Event('change')); await until(() => canvas.getAttribute('data-model-own-better') === '1.1 0.25 0', 10000, 'the cross at the corner: ' + canvas.getAttribute('data-model-own-better'));
      /*corner*/ assert.equal(go().getAttribute('label'), t('object.origin.move.other'));
      where.value = ''; where.dispatchEvent(new Event('change')); await until(() => canvas.getAttribute('data-model-own-better') === '2 0 0', 10000, 'the proposal again');
      const moves = /** @type {any[]} */ ([]); io.originFactsOf = async (/** @type {any[]} */ ...a) => { moves.push(a); return { kind: 'type', name: 'Bänk 180', box: [[1.1, -0.25, 0], [2.9, 0.25, 0.8]], occurrences: 5, follow: 4, kept: [{ id: 'x', why: 'line' }], refused: null, point: [2, 0, 0] }; };
      const before = canvas.getAttribute('data-model-own-placement');
      press(go()); await until(() => dialog('[data-type-follow="told"]'), 20000, 'the move told');
      /*moved*/ const said = dialog('[data-type-follow]').textContent; for (const x of [t('object.origin.move.count', { n: 4 }), t('object.origin.move.why.line', { n: 1 }), t('object.origin.at.floor')]) assert.ok(said.includes(x), said);
      assert.deepEqual([moves[0][2].share, moves[0][2].xAxis], [[0.5, 0.5, 0], null]); press(dialog('[data-type-follow-go]')); await until(() => !dialog('[data-type-follow]'), 5000, 'closed');
      // The step waits, and the origin is where it puts it before any preview (P-2725).
      await until(() => { const c = q('[data-model-frame] .dm-model-host canvas'); return c && c.hasAttribute('data-model-own-placement') && !c.hasAttribute('data-model-own-better') && c.getAttribute('data-model-own-placement') !== before; }, 20000, 'the origin in its new place');
      await until(() => (q('.dm-right [data-object-origin-waiting]') || {}).textContent === t('object.origin.waiting.shown'), 10000, 'and it is said'); assert.equal(q('.dm-right [data-object-origin-now]').textContent, t('object.origin.on', { place: t('object.origin.at.floor') }));
    } finally { Object.assign(io, was); root.remove(); D.require('viz/model-draw').clearCache(); if (id) await datasets.remove(id).catch(() => {}); }
  }, 240000);

  for (const schema of ['IFC4', 'IFC4X3_ADD2']) test(`type-begun with Python, ${schema}: the form given later, set out, and the origin moved with everything where it stood`, async (assert) => {
    if (!(await python())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'bearbeta']); const w = D.require('ai/write-tools'); const p = D.require('data/object-parts'); const step = D.require('data/ifc-step'); const recipes = D.require('data/recipes'); const io = D.require('data/ifc-ops'); const o = D.require('data/object-origin'); const cls = schema === 'IFC4' ? 'IfcFurniture' : 'IfcSign'; const draw = D.require('viz/model-draw');
    const id = (await D.require('data/ifc-new').create({ name: 'Begynt ' + schema, schema, project: 'Prov', site: 'Tomt', building: 'Hus', storey: 'Plan 1' })).dataset.id; const host = document.createElement('div'); host.style.cssText = 'position:fixed; left:0; top:0; width:500px; height:400px;'; document.body.append(host);
    const change = async (/** @type {string} */ name, /** @type {(lay: (tool: string, args: any) => string) => void} */ say) => { const cs = w.create(id + name); say((tool, args) => { const r = w.call(cs, tool, args, { by: 'hand' }); assert.ok(r.ok, tool + ': ' + JSON.stringify(r)); return cs.ops[cs.ops.length - 1].ref; }); await recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id }); return cs; };
    const read = async () => { const got = await step.structures(await fileOf(id)); const ix = p.indexOf(got); return { got, ix, types: p.typesOf(ix).flatMap((/** @type {any} */ c) => c.types.map((/** @type {any} */ x) => Object.assign({ cls: c.cls }, x))) }; };
    /** The box of every element in the model's own coordinates, by its GlobalId. */
    const world = async (/** @type {number[]} */ ids, /** @type {any} */ nodes) => { const view = await draw.render(host, { bytes: await fileOf(id), visible: ids }); const out = ids.map((n) => { const b = view.boundsAlong([n], { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }); return [nodes[n].g].concat(b.min.concat(b.max).map((/** @type {number} */ v) => Math.round(v * 500) / 500 + 0)); }); view.destroy(); host.replaceChildren(); return out.sort(); };
    try {
      await change('begin', (lay) => { lay('create_type', { name: 'Skylt B', ifc_class: null }); });
      const first = await read(); const begun = first.types.find((/** @type {any} */ x) => x.name === 'Skylt B'); assert.deepEqual([begun.cls, begun.count], ['IfcBuildingElementProxyType', 0]); const drawn = (await step.types(await fileOf(id))).types.find((/** @type {any} */ x) => x.name === 'Skylt B'); assert.equal((drawn.maps || []).length, 0);
      // An L lies askew to its origin, so that a turn and a mirror show.
      await change('draw', (lay) => { lay('create_element', { storey: 'Plan 1', ifc_class: 'IfcBuildingElementProxy', name: 'Skylt', z: 0, shape: { profile: 'polygon', outline: [[4, 2], [5, 2], [5, 2.2], [4.2, 2.2], [4.2, 2.6], [4, 2.6]], depth: 2 } }); });
      const one = Number((await D.require('data/model').rowsOf(id, "select id from data where namn = 'Skylt'"))[0].id); const facts = await io.typeFollowOf(id, one, [], begun.id); assert.deepEqual([facts.refused, facts.form], [undefined, 'shape'], JSON.stringify(facts));
      await change('give', (lay) => { lay('update_type_from_element', { id: one, type: begun.id }); lay('change_class', { ids: [begun.id], ifc_class: cls + 'Type' }); });
      await change('place', (lay) => { for (const [k, r] of [[0, 30], [1, 0]]) lay('create_element', { storey: 'Plan 1', ifc_class: cls, name: 'Skylt ' + k, type: begun.id, at: [8 + 4 * k, 5], z: 1, rotation: r, shape: null }); });
      const two = await read(); const mine = () => two.ix.usedBy.get(begun.id).slice(); assert.equal(mine().length, 3, 'the one drawn and two set out'); assert.equal(two.types.find((/** @type {any} */ x) => x.id === begun.id).cls, cls + 'Type');
      await change('mirror', (lay) => { lay('mirror_elements', { ids: [mine().find((/** @type {number} */ n) => two.got.nodes[n].n === 'Skylt 1')], start: [12, 0], end: [12, 10] }); });
      const three = await read(); const all = three.ix.usedBy.get(begun.id); const before = await world(all, three.got.nodes); assert.equal(before.length, 3);
      const to = { share: o.shareOf('back', 'right'), xAxis: o.FRONTS.right }; const told = await io.originFactsOf(id, begun.id, to, []); assert.deepEqual([told.refused, told.kind, told.occurrences, told.follow, told.kept], [null, 'type', 3, 3, []], JSON.stringify(told));
      await change('move', (lay) => { lay('move_origin', { id: begun.id, point: told.point, x_axis: to.xAxis }); }); const after = await world(all, three.got.nodes); assert.deepEqual(after, before, 'nothing has moved in the model');
      const again = await io.originFactsOf(id, begun.id, { share: [0.5, 1, 0], xAxis: null }, []); assert.ok(again.box && Math.abs(again.box[0][0] + again.box[1][0]) < 0.002 && Math.abs(again.box[1][1]) < 0.002 && Math.abs(again.box[0][2]) < 0.002, 'the origin is in the middle of the back now: ' + JSON.stringify(again.box));
      await recipes.undo(id); assert.deepEqual(await world(all, three.got.nodes), before, 'and undone in one step');
      const wall = await io.originFactsOf(id, two.ix.usedBy.keys().next().value, to, [{ tool: 'nonsense' }]); assert.ok(wall.refused && wall.step, 'a step before it that cannot be carried out is said');
    } finally { host.remove(); draw.clearCache(); await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 600000);
})();

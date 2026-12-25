// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of core 1.137.0 in the app: a door or window type divided into parts and drawn as one again (P-2641), as steps, as the question that
 * tells what follows and what is lost, and from Objekt with Python; an approval tied to a requirement as a step (P-2688); and how far the
 * upgrade of an old model has come (P-2687). Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/i18n');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (/** @type {() => any} */ fn, /** @type {string} */ what, ms = 5000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await wait(30); } };
  const python = async () => /[?&]python=1/.test(location.search) || !!(await D.require('engines/python/catalog').cachedRuntime());
  const text = () => D.require('tests/fixtures/fill-parts').text();
  const go = () => /** @type {any} */ (document.querySelector('dialog [data-fill-parts-go]')); const body = () => /** @type {any} */ (document.querySelector('dialog [data-fill-parts]'));
  const cancel = () => /** @type {any} */ (Array.from(document.querySelectorAll('dialog .dm-dialog-actions dm-button')).find((b) => b.getAttribute('label') === t('common.cancel'))).querySelector('button').click();

  test('core 1.137.0: the steps for a type in parts and an approval of a requirement, checked and in words', async (assert) => {
    await ready(['ai']); const w = D.require('ai/write-tools'); const cs = w.create('fyllningar'); const last = () => cs.ops[cs.ops.length - 1];
    assert.ok(w.call(cs, 'fill_to_parts', { type: 12 }).ok); assert.deepEqual(w.toWheel(cs)[0], { tool: 'fill_to_parts', type: 12 }); assert.equal(w.describe(last()), t('ai.change.fill_to_parts', { type: '#12' }));
    assert.ok(w.call(cs, 'parts_to_fill', { type: 12, lose: true }).ok); assert.deepEqual(w.toWheel(cs)[1], { tool: 'parts_to_fill', type: 12, lose: true }); assert.equal(w.describe(last()), t('ai.change.parts_to_fill', { type: '#12' }) + t('ai.change.parts_to_layers.lose'));
    assert.ok(w.call(cs, 'fill_to_parts', {}).error); const wall = w.call(cs, 'define_type', { kind: 'wall', name: 'YV', layers: [{ material: 'Betong', thickness: 0.2 }] }); assert.ok(wall.ok, JSON.stringify(wall)); assert.ok(w.call(cs, 'fill_to_parts', { type: wall.ref }).error, 'a wall type is refused at once');
    const door = w.call(cs, 'define_type', { kind: 'door', name: 'D', width: 0.9, height: 2.1, lining_depth: 0.08 }); assert.ok(door.ok, JSON.stringify(door)); assert.ok(w.call(cs, 'fill_to_parts', { type: door.ref }).ok);
    const given = (/** @type {any} */ more) => w.call(cs, 'set_approval', Object.assign({ ids: [5], name: 'Granskning', status: 'Godkänd' }, more));
    assert.ok(given({ objective: 'Form', metric: 'Detaljering' }).ok); assert.deepEqual([last().objective, last().metric], ['Form', 'Detaljering']); assert.ok(w.describe(last()).endsWith(t('ai.change.set_approval.objective', { name: 'Form / Detaljering' })), w.describe(last()));
    assert.ok(given({ objective: '' }).ok); assert.equal(last().objective, ''); assert.ok(w.describe(last()).endsWith(t('ai.change.set_approval.untied'))); assert.ok(given({}).ok); assert.ok(!('objective' in last()) && !('metric' in last()), 'nothing said of a requirement keeps what it is tied to');
    assert.ok(given({ objective: 'Form', metric: 41 }).ok); assert.equal(last().metric, 41, 'a metric by its id'); assert.ok(given({ metric: 'Detaljering' }).error); assert.ok(given({ identifier: 'x'.repeat(201) }).error, 'an identifier is never cut');
  });

  test('core 1.137.0: what would be lost is told in the app\'s words, thing by thing', async (assert) => {
    await ready(['ai']); const { wordsOf, noteOf, lostOf, fillPartsOf } = D.require('ai/core-words'); const element = "IfcDoor #40 'D1'"; const low = (/** @type {string} */ k) => t('core.fillpart.' + k); const up = (/** @type {string} */ k) => low(k)[0].toUpperCase() + low(k).slice(1);
    const got = wordsOf(`the type's one form cannot say this of its parts, so it would be lost: leaf of the type is changed or gone, and is drawn as it was; the material of 'Frame', Oak; the part 'Lås' of the type; 'Leaf' of ${element} stands elsewhere; what 'Handle' of ${element} has of its own; the colours that parts of ${element} have of their own; and 3 more. Give lose true when it may be`);
    assert.equal(got, t('core.err.fillparts.lost', { lost: [t('core.lost.fill.role', { fillparts: low('leaf') }), t('core.lost.fill.material', { fillparts: up('frame'), material: 'Oak' }), t('core.lost.fill.part', { fillparts: 'Lås' }), t('core.lost.fill.place', { fillparts: up('leaf'), element }), t('core.lost.fill.own', { fillparts: up('handle'), element }), t('core.lost.fill.colours', { element }), t('core.lost.more', { n: '3' })].join('; ') }));
    for (const [why, key] of [['is not there', 'missing'], ['is of another type', 'type'], ['has a shape of its own', 'shape']]) assert.equal(lostOf(`'Glass' of ${element} ${why}`), t('core.lost.fill.' + key, { fillparts: up('glass'), element }));
    assert.equal(fillPartsOf('Frame, Sash 2, Casing'), [up('frame'), up('sash') + ' 2', up('casing')].join(', '));
    assert.equal(noteOf('type D 9x21 is made of 4 parts (frame, leaf, handle, threshold), each of a type of its own, and its 2 occurrences too; parts_to_fill takes it back'), t('core.note.fillparts.made', { type: 'D 9x21', n: '4', fillparts: ['frame', 'leaf', 'handle', 'threshold'].map(low).join(', '), of: '2' }));
    assert.equal(noteOf('the material of type D 9x21 does not say what its glass and handle is of, so that part has none'), t('core.note.fillparts.bare', { type: 'D 9x21', fillparts: `${low('glass')} ${t('core.and')} ${low('handle')}` }));
  });

  test('Objekt: the question tells the parts, and that something is lost must be agreed to before the type is drawn as one (P-2641)', async (assert) => {
    await ready(['ai', 'bearbeta']); const fills = D.require('ui/bearbeta/fill-parts'); assert.deepEqual(['IfcDoorType', 'IfcWindowType', 'IfcWallType', 'IfcDoorStyle'].map(fills.takes), [true, true, false, false]);
    let answer = fills.ask({ name: 'D', back: false, pending: true, read: async () => ({ type: {}, kind: 'door', to: 'parts', occurrences: 2, parts: ['Frame', 'Leaf'], lost: [], stay: 0 }) }); await until(() => body() && body().getAttribute('data-fill-parts') === 'told', 'the parts');
    for (const x of [t('core.fillpart.leaf'), t('object.split.kept'), t('object.follow.pending')]) assert.ok(body().textContent.toLowerCase().includes(x.toLowerCase()), x + ' in ' + body().textContent); go().querySelector('button').click(); assert.deepEqual(await answer, { lose: false });
    answer = fills.ask({ name: 'D', back: true, pending: false, read: async () => ({ to: 'one', occurrences: 1, parts: ['Frame'], lost: ["the part 'Lås' of the type"], stay: 1 }) }); await until(() => body() && body().getAttribute('data-fill-parts') === 'told', 'what is lost');
    assert.ok(body().querySelector('[data-fill-parts-lost]').textContent.includes(t('core.lost.fill.part', { fillparts: 'Lås' }))); assert.ok(body().querySelector('[data-fill-parts-stay]')); assert.ok(go().querySelector('button').disabled, 'not before it is agreed to');
    const sw = body().querySelector('[data-fill-parts-lose]'); sw.checked = true; sw.dispatchEvent(new Event('change')); await until(() => !go().querySelector('button').disabled, 'the button'); go().querySelector('button').click(); assert.deepEqual(await answer, { lose: true });
    answer = fills.ask({ name: 'D', back: false, pending: false, read: async () => ({ refused: "type 'D' has the operation SLIDING_TO_LEFT, and only a door whose leaves swing is divided into parts and taken back" }) }); await until(() => body() && body().getAttribute('data-fill-parts') === 'refused', 'why not');
    assert.equal(body().textContent, t('core.err.fillparts.leaves', { type: "'D'", operation: 'SLIDING_TO_LEFT' })); assert.ok(go().querySelector('button').disabled); cancel(); assert.equal(await answer, null);
  }, 30000);

  test('upgrade: the bar follows the records that Python has told of, also when the form is drawn anew (P-2687)', async (assert) => {
    const along = D.require('data/upgrade-cost').follow(); const label = t('basis.rewrite.busy'); const first = along.bar(label); const bar = (/** @type {any} */ el) => el.querySelector('dm-progress'); const line = (/** @type {any} */ el) => el.querySelector('[data-upgrade-progress]').textContent;
    assert.ok(bar(first).hasAttribute('indeterminate')); assert.equal(line(first), label); along.tell({ done: 455, total: 1000 }); assert.equal(line(first), t('upgrade.share', { what: label, n: 45 })); assert.deepEqual([bar(first).getAttribute('value'), bar(first).hasAttribute('indeterminate')], ['45', false]);
    const second = along.bar(label); assert.equal(line(second), t('upgrade.share', { what: label, n: 45 }), 'a form drawn anew goes on where it was'); along.tell({ done: 1000, total: 1000 }); assert.equal(line(second), t('upgrade.writing')); assert.ok(bar(second).hasAttribute('indeterminate'));
  });

  test('upgrade: Python tells how far the core has come with a model of many records (P-2687)', async (assert) => {
    if (!(await python())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines']); const told = /** @type {any[]} */ ([]); const old = D.require('tests/fixtures/ifc').ifcText({ walls: 1500 });
    const up = await D.require('data/python-bridge').bridge.runIfcUpgrade(new TextEncoder().encode(old), 'gammal.ifc', 'IFC4X3_ADD2', { onProgress: (/** @type {any} */ x) => told.push(x) });
    assert.ok(up.bytes.length > 0); assert.ok(told.length, 'told at least once'); const end = told[told.length - 1]; assert.equal(end.done, end.total, JSON.stringify(told)); assert.ok(told.every((x, i) => !i || x.done >= told[i - 1].done), 'never backwards: ' + JSON.stringify(told));
    return `${told.length} times, ${end.total} records`;
  }, 300000);

  test('Objekt: a door type is divided into parts from the door, and drawn as one again (P-2641)', async (assert) => {
    await ready(['ai', 'model-new', 'bearbeta', 'step']); const datasets = D.require('data/datasets'); const step = D.require('data/ifc-step'); const io = D.require('data/ifc-ops'); const p = D.require('data/object-parts'); let id = /** @type {string|null} */ (null);
    const bytes = new TextEncoder().encode(text()); const got = await step.structures(bytes); const idOf = (/** @type {string} */ name, /** @type {RegExp} */ cls) => Number(Object.keys(got.nodes).find((n) => got.nodes[n].n === name && cls.test(got.nodes[n].c)));
    const door = idOf('D1', /^IfcDoor$/); const type = idOf('D 9x21', /^IfcDoorType$/); const pair = idOf('Pardörr', /^IfcDoorType$/); const has = await python(); const real = io.fillSplitOf;
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:min(1400px, 100vw); height:min(900px, 100vh); z-index:9000; background:white;'; document.body.appendChild(root); const { q, waitFor, press, view, steps } = D.require('tests/pointer').hands(root, assert);
    try {
      if (!has) io.fillSplitOf = async () => ({ type: {}, kind: 'door', to: 'parts', occurrences: 2, parts: ['Frame', 'Leaf', 'Handle', 'Threshold'], lost: [], stay: 0 });
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); id = (await D.require('io/import').run(new File([bytes], 'fyllningar.ifc'), { format: 'model' }, null, 'Fyllningarna')).id; const ds = /** @type {string} */ (id);
      await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds), 5000, 'in the store'); shell.store.set({ openElement: { datasetId: ds, id: door, ids: [door] } }); shell.activate('rita');
      await waitFor(view, 60000, 'the 3D view'); press(await waitFor(() => q('[data-model-open-object]'), 30000, 'Öppna för sig')); await waitFor(() => q(`[data-object-bar]:not([hidden]) [data-object-shown="${door}"]`), 20000, 'the door by itself');
      const split = await waitFor(() => q(`.dm-right [data-object-used-split="${type}"]`), 20000, 'Dela upp i delar'); assert.equal(split.textContent.trim(), t('object.split')); assert.ok(q('[data-object-tools]').items().some((/** @type {any} */ x) => x.id === 'split-type'), 'in the menu too');
      press(split); await until(() => body() && body().getAttribute('data-fill-parts') === 'told', 'the question', 280000); assert.ok(body().textContent.includes(t('object.split.kept')), body().textContent); go().querySelector('button').click(); await waitFor(() => steps() === 1, 20000, 'a step');
      if (!has) return 'the step only: Python components not cached (open the page with ?python=1)';
      // The core on the model: every note in the app's words, the parts, a refusal, and the same body back.
      const w = D.require('ai/write-tools'); const words = D.require('ai/core-words'); const run = async (/** @type {any[]} */ list) => { const cs = w.create('fyllning-' + Math.random()); for (const [name, args] of list) { const r = w.call(cs, name, args, { by: 'hand' }); assert.ok(r.ok, name + ': ' + JSON.stringify(r)); } const out = await io.previewChangeset(ds, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings)); for (const x of out.report.notes || []) assert.ok(words.noteOf(x) !== x, 'in words: ' + x); return out; };
      const made = await run([['fill_to_parts', { type }]]); const ix = p.indexOf(await step.structures(made.bytes)); assert.deepEqual(p.madeOf(ix, type).map((/** @type {any} */ x) => x.name).sort(), ['Frame', 'Handle', 'Leaf', 'Threshold']); assert.equal((ix.down.get(door) || []).length, 4, 'and the door has them');
      const facts = await real(ds, type, w.toModel((() => { const cs = w.create('steg'); w.call(cs, 'fill_to_parts', { type }); return cs; })())); assert.deepEqual([facts.to, facts.occurrences, facts.lost, facts.parts.length], ['one', 2, [], 4], JSON.stringify(facts));
      const two = await real(ds, pair, []); assert.deepEqual([two.to, two.parts.filter((/** @type {string} */ x) => x.startsWith('Leaf'))], ['parts', ['Leaf 1', 'Leaf 2']], JSON.stringify(two));
      const no = await real(ds, door, []); assert.ok(no.refused && words.wordsOf(no.refused) !== no.refused, no.refused);
      const back = await run([['fill_to_parts', { type }], ['parts_to_fill', { type }]]); const box = async (/** @type {Uint8Array} */ b) => { const x = (await step.types(b)).types.find((/** @type {any} */ y) => y.name === 'D 9x21'); return [x.parts || 0, x.drawn && x.drawn.width, x.drawn && x.drawn.height]; }; assert.deepEqual(await box(back.bytes), await box(bytes), 'as it was'); io.forgetPreview();
    } finally { io.fillSplitOf = real; root.remove(); D.require('viz/model-draw').clearCache(); if (id) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 900000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Types made of parts (P-2635): what the file says of them (data/ifc-step), how they are drawn before the core sets them out
 * (data/type-pieces, data/draft-moves), Placera typ through the tools, Gör till typ and Placera in Objekt, and with Python a road sign, a
 * steel node in two levels and a door made into types, set out again and undone, in IFC4 and IFC4X3. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const bytesOf = (/** @type {string} */ text) => new TextEncoder().encode(text);
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const text = () => D.require('tests/fixtures/type-parts').text();
  /** The model's file as it is now. @param {string} id */ const fileOf = async (id) => new Uint8Array((await D.require('data/model').original(id)).bytes);
  const python = async () => /[?&]python=1/.test(location.search) || !!(await D.require('engines/python/catalog').cachedRuntime());
  const piece = (/** @type {string} */ cls, /** @type {string} */ name, /** @type {number[]} */ at, /** @type {number} */ z, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ depth, more = {}) => ({ tool: 'create_element', args: Object.assign({ storey: 'Plan 1', ifc_class: cls, name, at, z, shape: { profile: 'rectangle', x, y, depth } }, more) });

  test('types of parts: the file\'s placeholders count as nothing in the model, and the type is told by its parts', async (assert) => {
    await ready(['ai', 'model-new']); const step = D.require('data/ifc-step'); const p = D.require('data/object-parts'); const pieces = D.require('data/type-pieces');
    const got = await step.structures(bytesOf(text())); const ix = p.indexOf(got); const types = p.typesOf(ix).flatMap((/** @type {any} */ c) => c.types); const by = (/** @type {string} */ name) => types.find((/** @type {any} */ x) => x.name === name).id;
    assert.deepEqual(types.map((/** @type {any} */ x) => [x.name, x.count]).sort(), [['D 10x21', 0], ['Dörrblad', 0], ['Fundament', 1], ['Handtag', 0], ['Karm vänster', 0], ['Knut 1', 1], ['Knutplåt', 2], ['Plåt med skruv', 2], ['Skruv', 8], ['Skylt A', 1], ['Stolpe', 1], ['Tavla', 1]], 'occurrences alone, never the parts a type holds');
    assert.deepEqual(p.madeOf(ix, by('Skylt A')).map((/** @type {any} */ x) => [x.name, x.n]).sort(), [['Fundament', 1], ['Stolpe', 1], ['Tavla', 1]]);
    const knot = p.madeOf(ix, by('Knut 1')); assert.deepEqual(knot.map((/** @type {any} */ x) => [x.name, x.n]), [['Plåt med skruv', 2]]); assert.deepEqual(p.madeOf(ix, knot[0].type).map((/** @type {any} */ x) => [x.name, x.n]).sort(), [['Knutplåt', 1], ['Skruv', 4]], 'and in the next level');
    assert.deepEqual(p.typesOver(ix, by('Handtag')), [by('D 10x21')]);
    const held = Object.values(got.typeParts).flat().map((/** @type {any} */ x) => x.id); assert.ok(held.length >= 9); for (const kind of Object.keys(got.structures)) for (const e of got.structures[kind].edges || []) assert.ok(!held.includes(e[0]) && !held.includes(e[1]), 'none in ' + kind);
    const list = (await step.types(bytesOf(text()))).types; const door = list.find((/** @type {any} */ x) => x.name === 'D 10x21'); assert.equal(door.parts, 4); assert.deepEqual([door.drawn.width, door.drawn.height].map((v) => Math.round(v * 1000)), [950, 2100], 'as wide and high as its parts');
    const sign = list.find((/** @type {any} */ x) => x.name === 'Skylt A'); const blocks = pieces.blocksOf(sign.pieces); assert.deepEqual(blocks.map((/** @type {any} */ b) => [b.cls, b.low, b.high]).sort(), [['IfcFooting', -0.6, 0], ['IfcMember', 0, 3], ['IfcPlate', 2.3, 2.9]]);
    assert.deepEqual(pieces.boxOf(blocks).map((/** @type {number} */ v) => Math.round(v * 1000) / 1000), [-0.3, -0.2, -0.6, 0.3, 0.2, 3]); assert.deepEqual(pieces.anchorOf(blocks), [0, 0]);
    const whole = await step.pieces(bytesOf(text()), Number(Object.keys(got.nodes).find((id) => got.nodes[id].n === 'Knut'))); assert.deepEqual([whole.parts, whole.pieces.length], [2, 10], 'two parts, and all that is drawn in them');
  }, 60000);

  test('types of parts: the origin away from the parts, a turn, and the parts of a type that steps make drawn where it is set out', async (assert) => {
    await ready(['ai', 'model-new']); const pieces = D.require('data/type-pieces'); const moves = D.require('data/draft-moves');
    const far = [{ ring: [[10, 5], [11, 5], [11, 5.5], [10, 5.5]], low: 0, high: 1, cls: 'IfcPlate', name: 'P' }]; assert.deepEqual(pieces.anchorOf(far), [10.5, 5.25]); assert.deepEqual(pieces.originFor([1, 1], [10.5, 5.25], 0), [-9.5, -4.25]);
    const turned = pieces.stepsOf({ ref: 'a', at: pieces.originFor([1, 1], [10.5, 5.25], 90), z: 2, rotation: 90, ifc_class: 'IfcElementAssembly' }, far)[0]; const xs = turned.shape.outline.map((/** @type {number[]} */ q) => q[0]); const ys = turned.shape.outline.map((/** @type {number[]} */ q) => q[1]);
    assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys), turned.z].map((v) => Math.round(v * 1000) / 1000), [0.75, 1.25, 0.5, 1.5, 2], 'its middle stays at the point');
    const w = D.require('ai/write-tools'); const cs = w.create('parts-draft'); const lay = (/** @type {any} */ x) => { const r = w.call(cs, x.tool, x.args); assert.ok(r.ok, JSON.stringify(r)); return r.ref; };
    const ids = [lay(piece('IfcMember', 'Ben', [2, 2], 0, 0.1, 0.1, 1)), lay(piece('IfcPlate', 'Skiva', [2.5, 2], 1, 1.2, 0.6, 0.05))]; const whole = lay({ tool: 'create_assembly', args: { ids, name: 'Bord' } }); const type = lay({ tool: 'define_type_from_element', args: { id: whole, name: 'Bord A' } });
    const at = lay({ tool: 'create_element', args: { storey: 'Plan 1', ifc_class: 'IfcElementAssembly', name: 'Bord 2', type, at: [6, 7], z: 0, rotation: 0, shape: null } });
    const out = moves.settled(cs.ops, []).filter((/** @type {any} */ op) => String(op.ref).startsWith(at + '/')); assert.deepEqual(out.map((/** @type {any} */ op) => [op.ifc_class, op.z]), [['IfcMember', 0], ['IfcPlate', 1]]);
    assert.deepEqual(out[1].shape.outline.map((/** @type {number[]} */ q) => q.map((v) => Math.round(v * 100) / 100)).sort(), [[5.9, 6.7], [5.9, 7.3], [7.1, 6.7], [7.1, 7.3]]);
  }, 60000);

  test('types of parts: Uppdatera typen tells what follows and what is kept before it is a step, and a refusal in its place (P-2636)', async (assert) => {
    await ready(['ai', 'bearbeta']); const follow = D.require('ui/bearbeta/type-follow'); const { t } = D.require('ui/i18n'); const w = D.require('ai/write-tools'); const go = () => /** @type {any} */ (document.querySelector('dialog [data-type-follow-go]')); const body = () => /** @type {any} */ (document.querySelector('dialog [data-type-follow]'));
    const until = async (/** @type {() => any} */ fn) => { for (let i = 0; i < 100; i++) { const v = fn(); if (v) return v; await wait(20); } throw new Error('timeout: ' + (body() ? body().outerHTML : 'no dialog')); };
    const facts = { type: { id: 'x', name: 'Skylt A' }, occurrences: 50, follow: 49, moved: ['Tavla'], retyped: [], removed: ['Skruv', 'Skruv'], added: [], kept: [{ occurrence: 'a', part: 'b', name: 'Tavla', why: 'place' }], untied: ['c'] };
    let give = /** @type {any} */ (null); let answer = follow.ask({ name: 'Skylt A', pending: true, read: () => new Promise((r) => { give = r; }) }); await until(go); assert.ok(go().disabled !== false && body().getAttribute('data-type-follow') === 'reading', 'nothing to press until it is known');
    give(facts); await until(() => body().getAttribute('data-type-follow') === 'told'); const said = body().textContent; for (const x of [t('object.follow.count', { n: 49, of: 50 }), 'Tavla', t('object.times', { name: 'Skruv', n: 2 }), t('object.follow.why.place'), t('object.follow.untied', { n: 1 }), t('object.follow.pending')]) assert.ok(said.includes(x), x + ' in ' + said);
    go().querySelector('button').click(); assert.equal(await answer, true);
    answer = follow.ask({ name: 'Skylt A', pending: false, read: async () => ({ refused: "IfcElementAssembly 'Skylt' is as its type 'Skylt A' already, so there is nothing to change" }) }); await until(() => body() && body().getAttribute('data-type-follow') === 'refused'); assert.equal(body().textContent, t('core.err.typefollow.same', { element: "IfcElementAssembly 'Skylt'", type: "'Skylt A'" }));
    assert.ok(go().querySelector('button').disabled); /** @type {any} */ (Array.from(document.querySelectorAll('dialog .dm-dialog-actions dm-button')).find((b) => b.getAttribute('label') === t('common.cancel'))).querySelector('button').click(); assert.equal(await answer, false);
    const cs = w.create('follow'); assert.ok(w.call(cs, 'update_type_from_element', { id: 12 }).ok); assert.deepEqual(w.toWheel(cs)[0], { tool: 'update_type_from_element', id: 12 }); assert.equal(w.describe(cs.ops[0]), t('ai.change.update_type_from_element', { id: '12' })); assert.ok(w.call(cs, 'update_type_from_element', {}).error);
  }, 60000);

  test('types of parts in Rita: Gör till typ on a whole, and its type and the file\'s set out where one clicks, one step each', async (assert) => {
    await ready(['ai', 'bearbeta', 'model-new']); const datasets = D.require('data/datasets'); const { t } = D.require('ui/i18n'); let id = /** @type {string|null} */ (null);
    const p = D.require('data/object-parts'); const got = await D.require('data/ifc-step').structures(bytesOf(text())); const idOf = (/** @type {string} */ name, /** @type {RegExp} */ cls) => Number(Object.keys(got.nodes).find((n) => got.nodes[n].n === name && cls.test(got.nodes[n].c)));
    const table = idOf('Bord', /Assembly$/); const signType = idOf('Skylt A', /Type$/); 
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:min(1400px, 100vw); height:min(900px, 100vh); z-index:9000; background:white;'; document.body.appendChild(root); const { q, waitFor, press, view, steps, clicks, approve } = D.require('tests/pointer').hands(root, assert);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); id = (await D.require('io/import').run(new File([text()], 'typdelar.ifc'), { format: 'model' }, null, 'Typdelarna')).id; const ds = /** @type {string} */ (id);
      await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds), 5000, 'in the store'); shell.store.set({ openElement: { datasetId: ds, id: table, ids: [table] } }); shell.activate('rita');
      await waitFor(view, 60000, 'the 3D view'); press(await waitFor(() => q('[data-model-open-object]'), 30000, 'Öppna för sig')); await waitFor(() => q(`[data-object-bar]:not([hidden]) [data-object-shown="${table}"]`), 20000, 'the table by itself');
      const make = await waitFor(() => q(`.dm-right [data-object-used-totype="${table}"]`), 20000, 'Gör till typ'); assert.equal(make.textContent.trim(), t('object.totype'));
      assert.equal(q('[data-object-tools]').items()[0].id, 'to-type', 'first in the menu too');
      press(make);
      const name = await waitFor(() => q('[data-model-tools-totype-name]'), 20000, 'the tool with the table taken'); assert.equal(name.value, 'Bord'); name.value = 'Bord A'; for (const kind of ['input', 'change']) name.dispatchEvent(new Event(kind)); press(q('[data-model-tools-totype-make]')); await waitFor(() => steps() === 1, 20000, 'the type as a step'); assert.equal(q('[data-model-tools-totype-name]'), null, 'and the tool put down');
      // From a type in the tree: its parts, and Placera on it.
      const open = async (/** @type {number} */ type, /** @type {string} */ cls) => {
        q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:object' } })); await wait(600); // the lists are drawn anew while the tab opens
        if (!q(`.dm-left [data-object-open-type="${type}"]`)) { const row = await waitFor(() => Array.from(root.querySelectorAll('.dm-left [data-object-types] [data-tree-row]')).find((x) => String(x.textContent).includes(cls)), 20000, cls); (row.querySelector('[data-part="main"]') || row).click(); }
        const row = await waitFor(() => q(`.dm-left [data-object-open-type="${type}"]`), 5000, 'the type').catch((err) => { throw new Error(err.message + ': ' + String((q('.dm-left [data-object-types]') || {}).innerText).slice(0, 500)); }); (row.querySelector('[data-part="main"]') || row).click();
      };
      await open(signType, 'IfcElementAssemblyType'); const place = await waitFor(() => q(`[data-object-used-place="${signType}"], [data-object-place="${signType}"]`), 20000, 'Placera').catch((err) => { throw new Error(`${err.message}; bar ${(q('[data-object-bar]:not([hidden])') || {}).innerText || 'closed'}; inspector ${(q('.dm-right [data-object-used]') || { getAttribute: () => 'none' }).getAttribute('data-object-used')}; ${Array.from(root.querySelectorAll('.dm-model-stopped, .dm-toast'), (x) => x.textContent).join(' | ')}`); });
      press(place);
      const choice = await waitFor(() => q('[data-model-tools-build="placetype.type"]'), 20000, 'Placera typ'); assert.equal(choice.value, got.nodes[signType].g, 'with the sign chosen'); assert.equal(q('[data-object-bar]:not([hidden])'), null, 'in the model again');
      await waitFor(() => { const v = view(); return v && v.tool(); }, 20000, 'the tool in hand'); await clicks([[6, 4]]); await waitFor(() => steps() === 2, 20000, 'one step for a click'); await clicks([[7.5, 4]]); await waitFor(() => steps() === 3, 20000, 'and one more');
      const list = Array.from(choice.isConnected ? choice.options || choice.querySelectorAll('option') : q('[data-model-tools-build="placetype.type"]').querySelectorAll('option')).map((/** @type {any} */ o) => String(o.textContent || o.label)); assert.ok(list.some((x) => x.startsWith('Bord A')) && list.some((x) => x.startsWith('Knut 1')), 'the new type too: ' + list.join(' | ')); assert.ok(!list.some((x) => x.startsWith('D 10x21')), 'a door has its own tool');
      const own = q('[data-model-tools-build="placetype.type"]'); own.value = Array.from(own.querySelectorAll('option')).map((/** @type {any} */ o) => o).find((/** @type {any} */ o) => o.textContent.startsWith('Bord A')).value; own.dispatchEvent(new Event('change', { bubbles: true })); await wait(200);
      await clicks([[5, 6]]); await waitFor(() => steps() === 4, 20000, 'the table of the type made now');
      if (await python()) {
        await approve(); const bytes = await fileOf(ds); const after = p.indexOf(await D.require('data/ifc-step').structures(bytes)); const count = (/** @type {string} */ n) => p.typesOf(after).flatMap((/** @type {any} */ c) => c.types).find((/** @type {any} */ x) => x.name === n).count;
        assert.deepEqual([count('Skylt A'), count('Tavla'), count('Bord A')], [3, 3, 2], 'the signs with all their parts, and the table');
        await D.require('data/recipes').undo(ds); const back = p.typesOf(p.indexOf(await D.require('data/ifc-step').structures(await fileOf(ds)))).flatMap((/** @type {any} */ c) => c.types); assert.deepEqual([back.find((/** @type {any} */ x) => x.name === 'Skylt A').count, back.some((/** @type {any} */ x) => x.name === 'Bord A')], [1, false], 'undone in one step');
      }
    } finally { root.remove(); D.require('viz/model-draw').clearCache(); if (id) await datasets.remove(id).catch(() => {}); }
  }, 600000);

  // A preview has a file of its own, whose structures are read anew while the person goes on (P-3327): the order is forced by holding the readings.
  // `t` Objekt's tab pressed, `s` the sign's type opened, `p` one more preview, `r` the oldest reading held let go of.
  for (const order of ['tsr', 'str', 'tpsrr', 'tsprr', 'trpsr']) test(`types of parts in Rita: a type opened while the structures of a preview are read is what is shown then, ${order} (P-3327)`, async (assert) => {
    await ready(['ai', 'bearbeta', 'model-new']); const datasets = D.require('data/datasets'); const marks = D.require('data/ai-marks'); const step = D.require('data/ifc-step'); const real = step.structures; let id = /** @type {string|null} */ (null);
    const got = await real(bytesOf(text())); const idOf = (/** @type {string} */ name, /** @type {RegExp} */ cls) => Number(Object.keys(got.nodes).find((n) => got.nodes[n].n === name && cls.test(got.nodes[n].c))); const table = idOf('Bord', /Assembly$/); const sign = idOf('Skylt A', /Type$/);
    const root = document.createElement('div'); root.style.cssText = 'position:fixed; left:0; top:0; width:min(1400px, 100vw); height:min(900px, 100vh); z-index:9000; background:white;'; document.body.appendChild(root); const { q, waitFor, press, view } = D.require('tests/pointer').hands(root, assert);
    const held = /** @type {Array<() => void>} */ ([]); let holds = false; let asked = 0;
    const shows = () => `bar ${(q('[data-object-bar]:not([hidden])') || {}).innerText || 'closed'}; inspector ${(q('.dm-right [data-object-used]') || { getAttribute: () => 'none' }).getAttribute('data-object-used')}; asked ${asked}, held ${held.length}; TRACE ${(/** @type {any} */ (globalThis).P3327 || []).join(' || ')}`;
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); id = (await D.require('io/import').run(new File([text()], 'typdelar.ifc'), { format: 'model' }, null, 'Typdelarna')).id; const ds = /** @type {string} */ (id);
      await waitFor(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds), 5000, 'in the store'); shell.store.set({ openElement: { datasetId: ds, id: table, ids: [table] } }); shell.activate('rita');
      await waitFor(view, 60000, 'the 3D view'); press(await waitFor(() => q('[data-model-open-object]'), 30000, 'Öppna för sig')); await waitFor(() => q(`[data-object-bar]:not([hidden]) [data-object-shown="${table}"]`), 20000, 'the table by itself'); await waitFor(() => q('.dm-left [data-object-types] [data-tree-row]'), 20000, 'the types');
      const row = () => q(`.dm-left [data-object-open-type="${sign}"]`); const hit = (/** @type {any} */ x) => (x.querySelector('[data-part="main"]') || x).click(); if (!row()) { hit(Array.from(root.querySelectorAll('.dm-left [data-object-types] [data-tree-row]')).find((x) => String(x.textContent).includes('IfcElementAssemblyType'))); await waitFor(row, 5000, 'the sign'); }
      step.structures = async (/** @type {any} */ bytes, /** @type {any} */ o) => { asked++; if (holds) await new Promise((ok) => held.push(() => ok(null))); return real(bytes, o); };
      /** @type {any} */ (globalThis).P3327 = []; holds = true; const preview = async (wanted = true) => { const n = asked; marks.propose(ds, { by: 'elements', kinds: { [table]: 'changed' }, bytes: bytesOf(text()) }); if (wanted) await waitFor(() => asked > n, 20000, 'the structures asked for'); else await wait(50); };
      await preview(); assert.equal(held.length, 1, shows());
      const acts = /** @type {Record<string, () => any>} */ ({ t: () => q('[data-view-tabs]').dispatchEvent(new CustomEvent('dm-change', { detail: { id: 'model:object' } })), s: () => hit(row()), p: () => preview(!held.length), r: async () => { const go = held.shift(); if (go) go(); else await waitFor(() => held.length, 2000, 'a reading').then(() => { const next = held.shift(); if (next) next(); }, () => {}); } });
      for (const a of order) { await acts[a](); await wait(50); }
      holds = false; for (const go of held.splice(0)) go();
      await waitFor(() => q(`.dm-right [data-object-used-place="${sign}"]`), 8000, 'Placera').catch((/** @type {any} */ err) => { throw new Error(err.message + '; ' + shows()); }); await waitFor(view, 20000, 'drawn'); await wait(800);
      assert.ok(q(`.dm-right [data-object-used-place="${sign}"]`) && !q(`[data-object-shown="${table}"]`), 'and it stays: ' + shows());
    } finally { holds = false; for (const go of held.splice(0)) go(); step.structures = real; if (id) marks.propose(id, null); root.remove(); D.require('viz/model-draw').clearCache(); if (id) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 120000);

  for (const schema of ['IFC4', 'IFC4X3_ADD2']) test(`types of parts with Python, ${schema}: a road sign, a steel node in two levels and a door made into types, set out again, and undone in one step`, async (assert) => {
    if (!(await python())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['engines', 'ai', 'model-new', 'bearbeta']); const w = D.require('ai/write-tools'); const p = D.require('data/object-parts'); const step = D.require('data/ifc-step'); const recipes = D.require('data/recipes');
    const id = (await D.require('data/ifc-new').create({ name: 'Typdelar ' + schema, schema, project: 'Prov', site: 'Tomt', building: 'Hus', storey: 'Plan 1' })).dataset.id;
    /** Lays steps and applies them as one change. @param {string} name @param {(lay: (tool: string, args: any) => string) => void} say */
    const change = async (name, say) => {
      const cs = w.create(id + name); say((tool, args) => { const r = w.call(cs, tool, args, { by: 'hand' }); assert.ok(r.ok, tool + ': ' + JSON.stringify(r)); return cs.ops[cs.ops.length - 1].ref; });
      await recipes.apply(id, 'ifc_changeset', { changes: JSON.stringify(w.toWheel(cs)), changeset_id: cs.id }); return cs;
    };
    const lay1 = (/** @type {any} */ lay, /** @type {any} */ x) => lay(x.tool, x.args); const read = async () => { const got = await step.structures(await fileOf(id)); const ix = p.indexOf(got); return { got, ix, types: p.typesOf(ix).flatMap((/** @type {any} */ c) => c.types) }; };
    const counts = (/** @type {any} */ r) => Object.fromEntries(r.types.map((/** @type {any} */ x) => [x.name, x.count]));
    try {
      await change('make', (lay) => {
        const sign = [piece('IfcMember', 'Stolpe', [2, 2], 0, 0.08, 0.08, 3, { predefined_type: 'POST' }), piece('IfcPlate', 'Tavla', [2, 2.05], 2.3, 0.6, 0.01, 0.6), piece('IfcFooting', 'Fundament', [2, 2], -0.6, 0.4, 0.4, 0.6)].map((x) => lay1(lay, x));
        lay('define_type_from_element', { id: lay('create_assembly', { ids: sign, name: 'Skylt' }), name: 'Skylt A' });
        const plates = [0, 1].map((k) => { const ids = [lay1(lay, piece('IfcPlate', 'Knutplåt', [5 + k * 0.5, 1], 1, 0.3, 0.02, 0.4))]; for (let i = 0; i < 4; i++) ids.push(lay1(lay, piece('IfcMechanicalFastener', 'Skruv', [4.9 + k * 0.5 + 0.2 * (i % 2), 1], 1.1 + 0.2 * Math.floor(i / 2), 0.02, 0.06, 0.02, { predefined_type: 'BOLT' }))); return lay('create_assembly', { ids, name: 'Plåt med skruv' }); });
        lay('define_type_from_element', { id: lay('create_assembly', { ids: plates, name: 'Knut' }), name: 'Knut 1' });
        const door = lay('create_assembly', { ids: [piece('IfcBuildingElementProxy', 'Karm vänster', [0.025, 9], 0, 0.05, 0.1, 2.1), piece('IfcBuildingElementProxy', 'Dörrblad', [0.475, 9], 0, 0.85, 0.05, 2.05), piece('IfcDiscreteAccessory', 'Handtag', [0.85, 9.05], 1, 0.12, 0.05, 0.02), piece('IfcBuildingElementProxy', 'Karm höger', [0.925, 9], 0, 0.05, 0.1, 2.1)].map((x) => lay1(lay, x)), name: 'Dörr' });
        lay('change_class', { ids: [door], ifc_class: 'IfcDoor', predefined_type: 'DOOR' }); lay('define_type_from_element', { id: door, name: 'D 10x21' });
        lay('create_wall', { storey: 'Plan 1', name: 'Vägg', start: [0, 12], end: [6, 12], height: 2.7, thickness: 0.2 });
      });
      const first = await read(); assert.deepEqual([counts(first)['Skylt A'], counts(first).Tavla, counts(first)['Knut 1'], counts(first).Skruv, counts(first)['D 10x21'], counts(first)['Dörrblad']], [1, 1, 1, 8, 1, 1], 'what it was made of is its first occurrence');
      const placing = D.require('ui/bearbeta/type-placing'); const list = (await step.types(await fileOf(id))).types; const set = placing.ofModel(list, schema); const of = (/** @type {string} */ name) => set.find((/** @type {any} */ x) => x.name === name); assert.deepEqual(['Skylt A', 'Knut 1'].map((n) => of(n).parts), [3, 2]); assert.equal(of('Knut 1').seat, 1, 'as high as the first');
      const rows = async () => (await D.require('data/model').rowsOf(id, 'select id from data')).length; const before = await rows(); const door = list.find((/** @type {any} */ x) => x.name === 'D 10x21');
      assert.deepEqual([door.opening.width, door.opening.height].map((v) => Math.round(v * 1000)), [950, 2100], 'the size its first occurrence has'); const wall = Number((await D.require('data/model').rowsOf(id, "select id from data where namn = 'Vägg'"))[0].id);
      await change('place', (lay) => {
        for (const [name, at, z] of /** @type {[string, number[], number][]} */ ([['Skylt A', [12, 3], 0], ['Knut 1', [15, 3], 1]])) lay('create_element', { storey: 'Plan 1', ifc_class: 'IfcElementAssembly', name, type: of(name).ref, at, z, rotation: 90, shape: null });
        lay('create_opening', { wall_id: wall, offset: 2, sill: 0, fill: 'door', type: door.guid, width: null, height: null, name: 'D2' });
      });
      const second = await read(); assert.deepEqual([counts(second)['Skylt A'], counts(second).Tavla, counts(second)['Knut 1'], counts(second)['Plåt med skruv'], counts(second).Skruv, counts(second)['D 10x21'], counts(second)['Dörrblad'], counts(second).Handtag], [2, 2, 2, 4, 16, 2, 2, 2], 'each with all its parts, of their own types');
      const nameless = Object.keys(second.got.nodes).filter((n) => second.got.nodes[n].x && !second.got.nodes[n].n); assert.equal(nameless.length, 0, 'every part has a name');
      const own = Number(Object.keys(second.got.nodes).find((n) => second.got.nodes[n].n === 'D2' && second.got.nodes[n].c === 'IfcDoor')); assert.equal(p.partsOf(second.ix, own).reduce((/** @type {number} */ n, /** @type {any} */ g) => n + g.ids.length, 0), 4, 'the door in the wall has its four parts');
      const drawn = await step.pieces(await fileOf(id), Number(Object.keys(second.got.nodes).find((n) => second.got.nodes[n].n === 'Knut 1' && second.got.nodes[n].x))); assert.equal(drawn.pieces.length, 10, 'and both levels are drawn');
      // The first sign's board moved: the second follows, but for one that has moved its own post (P-2636).
      const follows = async () => {
        const io = D.require('data/ifc-ops'); const nodes = (await read()).got.nodes; const by = p.typesOf(second.ix).flatMap((/** @type {any} */ c) => c.types).find((/** @type {any} */ x) => x.name === 'Skylt A').id; const signs = Object.keys(nodes).map(Number).filter((n) => second.ix.typeBy.get(n) === by);
        const partOf = (/** @type {number} */ sign, /** @type {string} */ name) => p.within(second.ix, sign).find((/** @type {number} */ n) => new RegExp('^' + name).test(nodes[n].n)); assert.equal(signs.length, 2);
        const same = await io.typeFollowOf(id, signs[0], []); assert.equal(D.require('ai/core-words').wordsOf(same.refused).includes(String(same.refused)), false, 'the refusal in the app\'s words: ' + same.refused);
        const cs = w.create(id + 'follow'); const lay = (/** @type {string} */ tool, /** @type {any} */ args) => { const r = w.call(cs, tool, args, { by: 'hand' }); assert.ok(r.ok, tool + ': ' + JSON.stringify(r)); };
        lay('transform_elements', { ids: [partOf(signs[1], 'Tavla')], dx: 0, dy: 0, dz: 0.3 }); lay('transform_elements', { ids: [partOf(signs[0], 'Tavla'), partOf(signs[0], 'Fundament')], dx: 0, dy: 0, dz: -0.5 });
        const told = await io.typeFollowOf(id, signs[0], w.toModel(cs)); assert.deepEqual([told.refused, told.occurrences, told.follow, told.moved.sort(), told.kept.map((/** @type {any} */ x) => [x.name, x.why])], [undefined, 1, 1, ['Fundament', 'Tavla'], [['Tavla', 'place']]], JSON.stringify(told));
        lay('update_type_from_element', { id: signs[0] }); const out = await io.previewChangeset(id, w.toModel(cs), { changesetId: cs.id }); assert.equal(out.report.errors || 0, 0, JSON.stringify(out.report.findings));
        for (const x of out.report.notes || []) if (/^type |are kept/.test(x)) assert.ok(D.require('ai/core-words').noteOf(x) !== x, x);
        const low = async (/** @type {Uint8Array} */ bytes, /** @type {string} */ name) => { const got = await step.pieces(bytes, signs[1]); return Math.min(...D.require('data/type-pieces').blocksOf(got.pieces).filter((/** @type {any} */ b) => b.name.startsWith(name)).map((/** @type {any} */ b) => b.low)); };
        const now = await fileOf(id); const near = (/** @type {number} */ a, /** @type {number} */ b, /** @type {string} */ what) => assert.ok(Math.abs(a - b) < 1e-3, what + ': ' + a + ' and ' + b);
        near(await low(out.bytes, 'Fundament'), await low(now, 'Fundament') - 0.5, 'the footing follows'); near(await low(out.bytes, 'Tavla'), await low(now, 'Tavla') + 0.3, 'the board moved by itself is kept'); io.forgetPreview();
      };
      if (D.require('ai/write-tools').has('update_type_from_element')) await follows();
      await recipes.undo(id); assert.deepEqual(counts(await read()), counts(first), 'undone in one step'); assert.equal(await rows(), before);
    } finally { await D.require('data/datasets').remove(id).catch(() => {}); }
  }, 600000);
})();

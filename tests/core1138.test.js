// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of core 1.138.0: a floor or a roof face built up in parts and taken back to layers (P-2643). What the core refuses and notes in the app's words; what the files
 * say of a floor as one body and in parts; that it is drawn and measured once, from its parts; and with Python there and back. Made-up data only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const ready = (/** @type {string[]} */ groups) => new Promise((resolve, reject) => { Promise.resolve(D.ensure(groups, () => resolve(null))).catch(reject); });
  const files = () => D.require('tests/fixtures/built-up-slab');
  const bytesOf = (/** @type {string} */ text) => new TextEncoder().encode(text);
  const idOf = (/** @type {string} */ text) => Number(new RegExp(`#(\\d+)=IFCSLAB\\('${files().slab.replace(/\$/g, '\\$')}'`).exec(text)?.[1]);
  let n = 0; const facts = (/** @type {string} */ text) => D.require('data/ifc-step').shape('core1138-' + n++, () => Promise.resolve(bytesOf(text)), idOf(text));
  const python = async () => new URLSearchParams(location.search).get('python') === '1' || !!(await D.require('engines/python/catalog').cachedRuntime());
  /** The volume of closed triangles, m³. @param {any} b */
  function volume(b) { let v = 0; const p = (/** @type {number} */ i) => [b.pos[i * 3], b.pos[i * 3 + 1], b.pos[i * 3 + 2]];
    for (let i = 0; i < b.ix.length; i += 3) { const [a, c, d] = [p(b.ix[i]), p(b.ix[i + 1]), p(b.ix[i + 2])]; v += (a[0] * (c[1] * d[2] - c[2] * d[1]) + a[1] * (c[2] * d[0] - c[0] * d[2]) + a[2] * (c[0] * d[1] - c[1] * d[0])) / 6; } return Math.abs(v); }

  test('core 1.138.0: what it refuses and notes of a floor built up is said in the app\'s words', async (assert) => {
    await ready(['ai']); const { t } = D.require('ui/i18n'); const { wordsOf, noteOf } = D.require('ai/core-words'); const slab = "#30 'MB'";
    const back = 'take it back to layers with parts_to_layers, change it, and build it up again with layers_to_parts';
    const said = /** @type {Array<[string, string, any]>} */ ([
      [`slab ${slab} is built up in parts, so the joists lie round its openings as they are: ${back}`, 'core.err.built.opening', { wall: slab }],
      [`slab ${slab} is built up in parts, so its form cannot be changed as it stands: ${back}`, 'core.err.built', { wall: slab }],
      [`slab ${slab} is built up in parts already`, 'core.err.built.already', { wall: slab }],
      [`slab ${slab} has no layers through it to build up: give it a type with layers first (define_type, then change_type)`, 'core.err.built.nolayers', { wall: slab }],
      [`slab ${slab} is cut by another element or a plane, and is not one outline drawn through its thickness beneath that, and only slabs of one outline and one thickness are built up in parts so far`, 'core.err.built.slab.form', { slab }],
      [`layer 2: slab ${slab} falls toward drains, so its layers bend along the lines between them, where a joist would have to bend too: give the layer whole or in sheets of a width, and lay joists in a layer under the one that takes up the fall, in a slab with a level underside`, 'core.err.built.slab.falls', { layer: '2', slab }],
      [`slab ${slab} slopes, and its rafters run up the slope: leave direction null`, 'core.err.built.slab.slope', { slab }],
      [`${slab} is no wall or slab that layers_to_parts built up`, 'core.err.built.not', { element: slab }],
      [`roof #9 'Tak' has its layers in its slabs: name those, #10 'Tak 1', #11 'Tak 2'`, 'core.err.built.roof', { roof: "#9 'Tak'", slabs: "#10 'Tak 1', #11 'Tak 2'" }],
    ]);
    for (const [text, key, p] of said) assert.equal(wordsOf(text), t(key, p), text);
    if (noteOf) { const told = noteOf(`slab ${slab} is built up in 26 parts (2 cladding, 4 sheet, 19 joists, trimmers and headers, 1 insulation) and keeps its GlobalId, openings and the layers of its type; parts_to_layers takes it back`); assert.ok(told.includes(t('model.edit.layerparts.count.frame', { n: '19' })) && !/joists, trimmers|parts_to_layers/.test(told), told); }
  });

  test('core 1.138.0: the way the joists run is a rule of the frame alone, checked and in words', async (assert) => {
    await ready(['ai']); const w = D.require('ai/write-tools'); const cs = w.create('riktning'); const { t } = D.require('ui/i18n'); const call = (/** @type {any} */ rule) => w.call(cs, 'layers_to_parts', { ids: [7], layers: [Object.assign({ layer: 1 }, rule)] });
    const ok = call({ as: 'frame', direction: 90 }); assert.ok(ok.ok, ok.error); assert.deepEqual(w.toWheel(cs)[0].layers, [{ layer: 1, as: 'frame', direction: 90 }]); assert.ok(w.describe(cs.ops[0]).includes(t('ai.change.layers_to_parts.direction', { angle: '90' })), w.describe(cs.ops[0]));
    assert.ok(call({ as: 'frame', direction: 0 }).ok); assert.equal(w.toWheel(cs)[1].layers[0].direction, 0, 'nought is a way too'); assert.ok(call({ as: 'sheet', direction: 90 }).error); assert.ok(call({ as: 'frame', direction: 400 }).error);
  }, 30000);

  test('core 1.138.0: a floor built up is told as one, with its layers', async (assert) => {
    await ready(['ai']); const tool = D.require('ui/bearbeta/layer-parts-tool'); const { whole, built } = files();
    const before = tool.wallOf(1, await facts(whole)); const after = tool.wallOf(1, await facts(built));
    assert.deepEqual([before.slab, before.built, before.parts], [true, false, 0]); assert.deepEqual([after.slab, after.built, after.parts], [true, true, 26]); assert.deepEqual(after.layers, before.layers, 'the layers from the type');
  }, 30000);

  test('core 1.138.0: a floor built up is drawn and measured once, from its parts, and the solid kept for the way back is not drawn', async (assert) => {
    await ready(['ai', 'analysera', 'kontrollera']); const ifc = D.require('engines/ifc'); const { whole, built } = files(); const id = idOf(built); const net = (24 - 1.5) * 0.277;
    try {
      const [one] = await ifc.bodies(bytesOf(whole), ['IFCSLAB']); assert.ok(Math.abs(volume(one) - net) < 1e-3, 'one body ' + volume(one));
      const kept = (await facts(built)).keptBody; assert.ok(kept && kept.kind === 'extrusion' && kept.profile.ring.length === 4, 'the solid it keeps is told apart from a body'); assert.ok(!(await facts(whole)).keptBody);
      const own = (await ifc.bodies(bytesOf(built), ['IFCSLAB'])).filter((/** @type {any} */ b) => b.ix.length > 2); assert.equal(own.length, 0, 'the slab itself draws nothing');
      const got = await D.require('data/wall-parts').bodies(ifc, bytesOf(built), ['IFCSLAB', 'IFCBEAM', 'IFCPLATE']); assert.deepEqual(got.map((/** @type {any} */ b) => [b.id, b.type]), [[id, 'IFCSLAB']], 'the parts come as the slab, once');
      assert.ok(Math.abs(volume(got[0]) - net) < 1e-3, 'as much as the body: ' + volume(got[0]));
    } finally { ifc.release(); }
  }, 60000);

  test('core 1.138.0: a floor is built up, refuses a hole, and is taken back to the same body (Python)', async (assert) => {
    if (!(await python())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await ready(['ai', 'bearbeta', 'step']); const datasets = D.require('data/datasets'); const w = D.require('ai/write-tools'); const io = D.require('data/ifc-ops'); const words = D.require('ai/core-words'); const { t } = D.require('ui/i18n'); const { whole, slab } = files();
    const open = async (/** @type {Uint8Array|string} */ x) => (await D.require('io/import').run(new File([/** @type {any} */ (x)], 'bjalklag.ifc'), { format: 'model' }, null, 'Bjälklaget')).id; const ids = /** @type {string[]} */ ([]);
    const run = async (/** @type {string} */ id, /** @type {any[]} */ list) => { const cs = w.create('bjalklag-' + n++); for (const [name, args] of list) { const out = w.call(cs, name, args); assert.ok(out.ok, name + ': ' + (out.error || '')); } return io.previewChangeset(id, w.toModel(cs), { changesetId: cs.id }); };
    const layers = [{ layer: 1, as: 'cladding' }, { layer: 2, as: 'sheet', width: 1.2 }, { layer: 3, as: 'frame', fill: true, material: 'C24', material_category: 'wood', direction: 90 }, { layer: 4, as: 'cladding' }];
    try {
      const first = await open(whole); ids.push(first);
      // Counted before by the core (1.178.0), as many as it then makes; a step that waits is counted in, and what it refuses is told.
      const told = await io.layerPartsOf(first, [slab], layers, []); assert.deepEqual([told.slabs.length, told.slabs[0].refused, told.slabs[0].parts, told.slabs[0].made], [1, null, 26, { cladding: 2, sheet: 4, frame: 19, insulation: 1 }], JSON.stringify(told));
      const more = w.create('hal-forst'); assert.ok(w.call(more, 'create_slab_opening', { slab_id: slab, at: [0.5, 0.5], width: 0.5, length: 0.5 }).ok); const holed = await io.layerPartsOf(first, [slab], layers, w.toModel(more)); assert.ok(holed.slabs[0].parts > 26, JSON.stringify(holed));
      const up = await run(first, [['layers_to_parts', { ids: [slab], layers }]]); assert.equal(up.report.errors || 0, 0, JSON.stringify(up.report.findings));
      const text = new TextDecoder().decode(up.bytes); const f = await facts(text); assert.deepEqual([f.keptForm, f.parts.length], [true, 26]);
      const second = await open(up.bytes); ids.push(second); let no = '';
      try { await run(second, [['create_slab_opening', { slab_id: slab, at: [0.5, 0.5], width: 0.5, length: 0.5 }]]); } catch (err) { no = words.refusalOf(err); }
      assert.ok(no.includes(t('model.edit.layerparts.back')) && !/parts_to_layers/.test(no), 'a hole is refused with the way back: ' + (no || 'not refused'));
      const down = await run(second, [['parts_to_layers', { ids: [slab] }]]); const last = await facts(new TextDecoder().decode(down.bytes)); const was = await facts(whole);
      assert.deepEqual([last.keptForm, last.parts.length, last.layerRows, last.items[0].depth, last.items[0].profile.ring, last.items[0].frame], [false, 0, was.layerRows, was.items[0].depth, was.items[0].profile.ring, was.items[0].frame], 'the same body and layers');
    } finally { for (const id of ids) await datasets.remove(id, { quiet: true }).catch(() => {}); }
    return 'ok';
  }, 400000);
})();

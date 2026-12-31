// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Walls that lean and that curve, built up in parts with their studs by a person with a pointer and with Python (P-2953): the wall chosen in Struktur, Bygg upp i delar opened from
 * the tools, the layers and the timber said in its card, the step previewed and approved, the parts held against the file, and the way back to layers. The same of two slabs that fall toward
 * a drain, one over a level underside, where one layer takes up the fall (P-2775). They are made by the core.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { walk, waitFor, wait } = D.require('tests/gang'); const { file, draw, part, approve } = D.require('tests/gang-steps');
  const w = walk(test, 'parts', { python: true }); const { step, end } = w;
  const LAYERS = [['Fasadskiva', 0.012, 'wood'], ['Mineralull', 0.145, 'glass'], ['Gips', 0.013, 'gypsum']];
  let text = '';
  /** The house: a wall that leans 10 degrees with a door, and one that curves with a window, both of one type with three layers. */
  async function made() {
    if (text) return text;
    await D.ensure(['engines', 'ai', 'model-new', 'bearbeta']); const tools = D.require('ai/write-tools'); const io = D.require('data/ifc-ops'); const { dataset } = await D.require('data/ifc-new').create({ name: 'Delarnas hus', schema: 'IFC4', project: 'Prov', site: 'Tomt', building: 'Hus', storey: 'Plan 1' });
    try {
      const cs = tools.create('delarnas-hus'); const call = (/** @type {string} */ name, /** @type {any} */ args) => { const r = tools.call(cs, name, args, { by: 'hand' }); if (!r.ok) throw new Error(name + ': ' + JSON.stringify(r)); return cs.ops[cs.ops.length - 1].ref; };
      const type = call('define_type', { kind: 'wall', name: 'YV1', predefined_type: 'SOLIDWALL', layers: LAYERS.map(([material, thickness, category]) => ({ material, thickness, category, role: null })) });
      const wall = (/** @type {any} */ more) => call('create_wall', Object.assign({ storey: 'Plan 1', thickness: null, height: 2.7, type }, more)); const lean = wall({ name: 'Lutande', start: [0, 0], end: [5, 0], slant: 10 }); const bow = wall({ name: 'Krokig', start: [0, 6], end: [6, 6], through: [3, 7.2] });
      const hole = (/** @type {any} */ wall_id, /** @type {any} */ more) => call('create_opening', Object.assign({ wall_id }, more)); hole(lean, { offset: 1.8, width: 0.9, height: 2.1, sill: 0, fill: 'door', name: 'D1' }); hole(bow, { offset: 2.2, width: 1.2, height: 1.2, sill: 0.9, fill: 'window', name: 'F1' });
      const floor = call('define_type', { kind: 'slab', name: 'TB1', predefined_type: null, layers: [['Tätskikt', 0.005, 'plastic'], ['Mineralull', 0.2, 'glass'], ['Betong', 0.15, 'concrete']].map(([material, thickness, category]) => ({ material, thickness, category, role: null })) });
      [['Brunnen', 'level', 12], ['Skålen', 'parallel', 20]].forEach(([name, underside, y]) => call('create_slab', { storey: 'Plan 1', outline: [[0, y], [6, y], [6, Number(y) + 4], [0, Number(y) + 4]], thickness: null, type: floor, name, falls: { drains: [[3, Number(y) + 2]], fall: 2, depth: null, underside } }));
      const out = await io.previewChangeset(dataset.id, tools.toModel(cs), { changesetId: cs.id }); if (out.report.errors) throw new Error(JSON.stringify(out.report.findings)); text = new TextDecoder().decode(out.bytes); io.forgetPreview(); return text;
    } finally { await D.require('data/datasets').remove(dataset.id).catch(() => {}); }
  }
  /** What a wall has in the file: its parts by class, and the body of its own. @param {any} f @param {string} name */
  function has(f, name) {
    const wall = f.named(/^IFC(WALL|SLAB)$/, name); if (!wall) throw new Error('no wall or slab ' + name); const parts = f.of(/^IFCRELAGGREGATES$/).filter((/** @type {any} */ r) => f.refs(r.args.replace(/\([^()]*\)\s*$/, '')).pop() === wall.id).flatMap((/** @type {any} */ r) => f.refs((/\(([^()]*)\)\s*$/.exec(r.args) || ['', ''])[1])).map((/** @type {number} */ id) => f.all.get(id));
    const count = /** @type {Record<string, number>} */ ({}); for (const p of parts) count[p.cls] = (count[p.cls] || 0) + 1; const shape = f.refs(wall.args).map((/** @type {number} */ x) => f.all.get(x)).find((/** @type {any} */ x) => x && x.cls === 'IFCPRODUCTDEFINITIONSHAPE');
    const reps = f.refs(shape.args).map((/** @type {number} */ x) => f.all.get(x)).filter((/** @type {any} */ x) => x.cls === 'IFCSHAPEREPRESENTATION').map((/** @type {any} */ x) => (/'([^']*)'/.exec(x.args) || [])[1]); return { wall, parts, count, reps };
  }
  /** Bygg upp i delar for the part chosen, by the button Verktyg and its menu. @param {any} g */
  async function open(g) {
    const NAME = /^Bygg upp i delar/; const items = (/** @type {any} */ x) => (x.items ? (typeof x.items === 'function' ? x.items() : x.items) : []).filter(Boolean); const over = (/** @type {any} */ x) => items(x).find((/** @type {any} */ i) => NAME.test(String(i.label)) || over(i));
    const menu = await waitFor(() => g.seen('dm-menu-button').find((/** @type {any} */ x) => over(x)), 20000, 'the menu with Bygg upp i delar; ' + g.names('').join(' | ').slice(0, 1200)); const why = await g.reach(menu.querySelector('button') || menu); if (why) throw new Error('the menu is ' + why); await wait(300); g.say('the menu: ' + g.names('.dm-menu').join(' | ').slice(0, 900));
    const first = over(menu); if (!NAME.test(String(first.label))) { await g.press(String(first.label), { inside: '.dm-menu', ms: 3000 }); await wait(300); } await g.press(NAME, { inside: '.dm-menu', ms: 3000 });
  }
  for (const [name, fill, title] of [['Lutande', 'IFCDOOR', 'en vägg som lutar'], ['Krokig', 'IFCWINDOW', 'en vägg som är böjd']]) step(`Bygg upp i delar: ${title}, och tillbaka till skikt`, async (assert, g) => {
    const ds = await draw(g, w, await made(), 'delar.ifc', 'Delarna ' + name); await part(g, name); await open(g); const at = (/** @type {string} */ key) => g.seen(`[data-model-tools-form="layerparts.${key}"]`);
    await waitFor(() => at('go').length, 60000, 'the card; ' + g.read('.dm-right').slice(0, 900)); g.say('the card: ' + (g.read('.dm-right') + g.read('.dm-model-over')).slice(0, 1200)); assert.equal(at('bent').length, 0, 'no word of a wall without studs'); assert.ok(at('spacing').length, 'studs, with their spacing');
    await g.write(at('material')[0], 'C24'); await wait(400); const count = at('count').map((/** @type {any} */ x) => x.textContent).join(' '); g.say('count: ' + count); await g.press(D.require('ui/i18n').t('model.edit.layerparts.go')); const said = await approve(g, ds.id);
    const f = await file(ds.id); const now = has(f, name); g.say('the parts: ' + JSON.stringify(now.count) + ' ' + now.reps.join()); assert.ok(now.parts.length > 12 && Object.keys(now.count).some((c) => /^IFC(MEMBER|COLUMN|BEAM)/.test(c)), 'studs and the rest: ' + JSON.stringify(now.count)); const about = Number((/\d+/.exec(count) || [])[0]); assert.ok(Math.abs(about - now.parts.length) <= 3, `about as many as it said: ${about} and ${now.parts.length}`); assert.ok(!now.reps.includes('Body'), 'the parts are its body: ' + now.reps.join()); assert.ok(f.of(new RegExp('^' + fill + '$')).length === 1, 'what stands in it is there');
    // Every part has a body that both engines draw.
    const ids = now.parts.map((/** @type {any} */ p) => p.id); const engine = D.require('engines/ifc'); const bytes = new TextEncoder().encode(f.text); for (const kind of ['ifclite', 'web-ifc']) { const got = await engine.meshes(bytes, { engine: kind, workers: 1 }); assert.deepEqual(got.failed, [], kind); const drawn = new Set(got.stats.map((/** @type {any} */ m) => m[0])); assert.deepEqual(ids.filter((/** @type {number} */ id) => !drawn.has(id)), [], kind + ' draws every part'); }
    // And back: the wall is one body with its layers again.
    await waitFor(() => at('back').length, 60000, 'the way back; ' + g.read('.dm-right').slice(0, 900)); await g.press(D.require('ui/i18n').t('model.edit.layerparts.back')); await approve(g, ds.id); const last = has(await file(ds.id), name); assert.deepEqual([last.parts.length, last.reps.includes('Body')], [0, true], last.reps.join()); return JSON.stringify(now.count) + '; ' + said;
  }, 900000);
  for (const [name, title] of [['Brunnen', 'ett bjälklag med fall över en plan undersida'], ['Skålen', 'ett bjälklag med fall och samma tjocklek överallt']]) step(`Bygg upp i delar: ${title}, och tillbaka till skikt`, async (assert, g) => {
    const t = D.require('ui/i18n').t; const ds = await draw(g, w, await made(), 'fall.ifc', 'Fallen ' + name); await part(g, name); await open(g); const at = (/** @type {string} */ key) => g.seen(`[data-model-tools-form="layerparts.${key}"]`); const level = name === 'Brunnen';
    await waitFor(() => at('go').length, 60000, 'the card; ' + g.read('.dm-right').slice(0, 900)); assert.equal(at('bent').map((/** @type {any} */ x) => x.textContent).join(), t('model.edit.layerparts.bent' + (level ? '.level' : '')), 'why there are no joists'); assert.deepEqual([at('spacing').length, at('taper').length], [0, level ? 1 : 0], 'no joists; the layer that takes up the fall');
    await g.press(t('model.edit.layerparts.go')); const said = await approve(g, ds.id); const f = await file(ds.id); const now = has(f, name); assert.equal(now.parts.length, 3, 'a part for each layer: ' + JSON.stringify(now.count)); assert.ok(!now.reps.includes('Body'), 'the parts are its body: ' + now.reps.join());
    const ids = now.parts.map((/** @type {any} */ p) => p.id); const bytes = new TextEncoder().encode(f.text); for (const kind of ['ifclite', 'web-ifc']) { const got = await D.require('engines/ifc').meshes(bytes, { engine: kind, workers: 1 }); assert.deepEqual(got.failed, [], kind); const drawn = new Set(got.stats.map((/** @type {any} */ m) => m[0])); assert.deepEqual(ids.filter((/** @type {number} */ id) => !drawn.has(id)), [], kind + ' draws every part'); }
    await waitFor(() => at('back').length, 60000, 'the way back; ' + g.read('.dm-right').slice(0, 900)); await g.press(t('model.edit.layerparts.back')); await approve(g, ds.id); const last = has(await file(ds.id), name); assert.deepEqual([last.parts.length, last.reps.includes('Body')], [0, true], last.reps.join()); return JSON.stringify(now.count) + '; ' + said;
  }, 900000);
  end();
})();

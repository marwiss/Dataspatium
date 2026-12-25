// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A person's walk through an IFC5 graph: a model saved as one and opened, what a node inherits and where from, its rooms shown, and a window put in a wall with the core.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { walk, take, waitFor, wait, say } = D.require('tests/gang');
  void take; void waitFor; void wait; void say;
  const w = walk(test, 'graph'); const { step, end } = w; const tier = () => D.require('platform/tier');
  const cls = (code) => ({ 'bsi::ifc::class': { code } }); const NAME = 'bsi::ifc::prop::Name';
  const points = [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 0], [0, 0, 2.5], [4, 0, 2.5], [4, 3, 2.5], [0, 3, 2.5]]; const faceVertexIndices = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]; const mesh = { 'usd::usdgeom::mesh': { points, faceVertexIndices } };
  const DOC = { header: { id: 'arv', ifcxVersion: 'ifcx_alpha', dataVersion: '1', author: 'Provet', timestamp: '2026-12-20T08:00:00Z' }, imports: [], schemas: {}, data: [
    { path: 'projekt', children: { Vagg: 'vagg', Rum: 'rum' }, attributes: Object.assign(cls('IfcProject'), { [NAME]: 'Huset' }) }, { path: 'vagg', children: { Kropp: 'kropp' }, inherits: { typ: 'vaggtyp' }, attributes: Object.assign(cls('IfcWall'), { [NAME]: 'Yttervägg', brand: 'EI30' }) },
    { path: 'vaggtyp', attributes: Object.assign(cls('IfcWallType'), { [NAME]: 'YV1', tjocklek: 400 }) }, { path: 'kropp', attributes: mesh }, { path: 'rum', children: { Form: 'form' }, attributes: Object.assign(cls('IfcSpace'), { [NAME]: 'Kök' }) }, { path: 'form', attributes: mesh }] };
  let graph = /** @type {any} */ (null);
  async function open(g) { if (!graph) { const layered = await D.ensure(['import'], () => D.require('io/importers/ifcx-layers')); graph = await D.require('io/import').run(layered.join([new File([JSON.stringify(DOC)], 'arv.ifcx')]), { format: 'ifcx' }, null, 'Gångens arv'); w.at.made.push(graph.id); } await g.show(graph, 'bearbeta'); await waitFor(() => g.seen('canvas').length, 60000, 'the graph drawn; ' + g.read()); await wait(1500); }

  step('Ärvt, Gå till källan', async (assert, g) => {
    await open(g); g.say('the view: ' + g.names().join(' | ').slice(0, 1500)); const node = g.names('.dm-left').find((x) => /Yttervägg/.test(x));
    if (node) await g.press(node, { inside: '.dm-left' }); else { const [n] = await D.require('data/graph').nodes(graph.id, { ids: ['vagg'] }); g.say('no list of nodes: the wall is chosen by a link as Söka gives'); g.shell.store.set({ openNode: { datasetId: graph.id, id: 'vagg', data: { id: 'vagg', namn: n.name, etikett: n.label, egenskaper: n.properties } } }); g.shell.activate('bearbeta'); }
    await waitFor(() => g.names('.dm-right').some((x) => /Ärvt|Gå till källan/.test(x)), 20000, 'what is inherited; ' + g.read('.dm-right')); g.say('the wall: ' + g.read('.dm-right') + ' // ' + g.names('.dm-right').join(' | ')); if (!g.names('.dm-right').includes('Gå till källan')) await g.press(/^Ärvt/, { inside: '.dm-right' }); assert.ok(/400/.test(g.read('.dm-right')), 'the type\'s thickness'); await g.press('Gå till källan', { inside: '.dm-right' }); await waitFor(() => /IfcWallType/.test(g.read('.dm-right')) && !g.names('.dm-right').includes('Gå till källan'), 10000, 'the type; ' + g.read('.dm-right')); return g.read('.dm-right').slice(0, 300);
  });
  step('Visa rummen', async (assert, g) => {
    await open(g); if (!g.names().includes('Visa rummen')) { for (const x of ['3D', 'Form']) if (g.names('.dm-center').includes(x)) { await g.press(x, { inside: '.dm-center' }); await wait(2500); break; } } if (!g.names().includes('Visa rummen')) { await g.press('Visa', { last: true }); await wait(300); } g.say('buttons: ' + g.names().join(' | ').slice(0, 900)); const section = g.names('.dm-right').find((x) => /Visning/.test(x)); if (!g.names().includes('Visa rummen') && section) await g.press(section); const item = async () => { const find = () => g.seen('.dm-menu [role="menuitemcheckbox"]').find((/** @type {any} */ x) => /^Visa rummen/.test(x.textContent.trim())); if (!find()) { await g.press('Visa', { last: true }); await wait(300); } return waitFor(find, 5000, 'the item'); }; const on = async () => (await item()).getAttribute('aria-checked');
    const was = await on(); await g.press(/^Visa rummen/, { inside: '.dm-menu' }); await wait(400); const now = await on(); assert.ok(was !== now, 'turned'); await g.press(/^Visa rummen/, { inside: '.dm-menu' }); await wait(400); assert.equal(await on(), was, 'and back'); g.say(`${was} -> ${now} -> ${was}`); return 'on and off';
  });
  step('Spara som IFC5-graf, Öppna IFC5-grafen', async (assert, g) => {
    const ds = await take(D.require('tests/fixtures/ifc').ifcText({ walls: 4, doors: 2, spaces: 2 }), 'graf.ifc', { format: 'model' }, 'Gångens graf'); w.at.made.push(ds.id); const was = tier().get ? tier().get() : null; g.say('the tier: ' + JSON.stringify(was)); await g.show(ds, 'analysera'); await wait(600); await g.press('Egenskaper och samband'); await wait(300); g.say('tools: ' + g.names('.dm-center').join(' | ')); await g.press(D.t('model.tool.graph')); await waitFor(() => g.names().includes('Spara som IFC5-graf'), 30000, 'the button; ' + g.read()); g.say('before: ' + g.read()); const before = new Set(g.shell.store.get().datasets.map((d) => d.id)); await g.press('Spara som IFC5-graf');
    const made = await waitFor(() => g.shell.store.get().datasets.find((d) => !before.has(d.id) && d.kind === 'ifcx'), 60000, 'the graph; ' + g.read()); w.at.made.push(made.id); await wait(800); g.say('after: ' + g.names('.dm-center').join(' | ')); const walls = (await (await D.require('data/datasets').ensureOpen(made.id)).engine.exec("select count(*) from data where etikett = 'IfcWall'"))[0].values[0][0]; const had = (await D.require('data/model').rowsOf(ds.id, "select id from data where typ = 'IfcWall'")).length; assert.equal(Number(walls), had, 'as many walls as the model has');
    // G830: the door to the graph stands beside the button at once, and the model is still the one chosen.
    assert.ok(g.names().includes('Öppna IFC5-grafen'), 'the button is there right after the saving: ' + g.names('.dm-center').join(' | ')); assert.equal(g.shell.store.get().selectedId, ds.id, 'the model is still chosen'); await g.press('Öppna IFC5-grafen'); await waitFor(() => g.shell.store.get().selectedId === made.id, 15000, 'the graph chosen'); return `${made.name}, ${made.rowCount} nodes, ${g.shell.store.get().mode}`;
  }, 180000);
  // The window is made by the core in Python, so the step is there only on the page with ?python=1.
  if (new URLSearchParams(location.search).get('python') === '1') step('Sätt in fönster', async (assert, g) => {
    const room = D.require('tests/fixtures/measured-room'); await D.ensure(['ifcx', 'import', 'engines', 'model', 'step', 'export']); const ds = await take(room.text(), 'rum.ifc', { format: 'model' }, 'Gångens rum'); w.at.made.push(ds.id); const got = await D.require('data/ifcx-from-model').save(ds.id); const id = got.meta.id; w.at.made.push(id); const path = D.require('data/ifc-step').uuidOf('0Yc7cW9D1BhgyTrS0p1Law');
    const count = async () => Number((await (await D.require('data/datasets').ensureOpen(id)).engine.exec("select count(*) from data where etikett = 'IfcWindow'"))[0].values[0][0]); const n = await count(); await g.show(got.meta, 'bearbeta'); await waitFor(() => g.seen('canvas').length, 60000, 'drawn'); const [x] = await D.require('data/graph').nodes(id, { ids: [path] }); g.shell.store.set({ openNode: { datasetId: id, id: path, data: { id: path, namn: x.name, etikett: x.label, egenskaper: x.properties } } }); g.shell.activate('bearbeta'); await wait(2500);
    if (!g.names().includes('Sätt in fönster')) { g.say('buttons: ' + g.names().join(' | ').slice(0, 1200)); for (const more of ['Fler alternativ', 'Ändra', 'Mer']) if (g.names('.dm-toolbar-row, .dm-center').includes(more)) { await g.press(more); break; } } await g.press('Sätt in fönster', { ms: 20000 }); await waitFor(() => g.top(), 180000, 'the form; ' + g.read('.dm-toast')); g.say('the form: ' + g.read()); const f = g.seen('[data-ifcx-edit-field="offset"]')[0]; await g.write(f, '4'); await g.press('Lägg till', { inside: 'dialog[open]' }); await waitFor(async () => (await count()) === n + 1, 180000, 'the window; ' + g.read('.dm-toast')); return `windows ${n} -> ${await count()}; ${g.read('.dm-toast')}`;
  }, 500000);
  end();
})();

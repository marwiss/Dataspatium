// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what a dataset holds in memory once it has been left or removed (P-3146, data/left-open): its engine is let go of when it has
 * rested, what is not saved is saved first and an undo still works, a small one stays open, and a model's triangles go with it.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const LIMITS = { keep: 1, bytes: 1e9, rest: 300 };
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (/** @type {() => any} */ fn, ms = 5000) => { for (const end = performance.now() + ms; performance.now() < end; await wait(50)) if (await fn()) return true; return false; };
  const table = (/** @type {string} */ name) => datasets.create({ name, columns: [{ name: 'a', type: 'text', label: 'a' }], rows: [['först']] });

  /** The app on the page with short limits, and what `fn` made taken away. @param {(app: {shell: any, choose: (id: string|null) => void, made: string[]}) => Promise<any>} fn */
  async function inApp(fn) {
    const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root);
    const limits = D.has('data/left-open') ? D.require('data/left-open').limits : {}; const had = Object.assign({}, limits); /** @type {string[]} */ const made = [];
    try {
      const shell = await D.require('app').start(root); await shell.activate('hantera'); Object.assign(limits, LIMITS);
      return await fn({ shell, made, choose: (id) => shell.store.set({ selectedId: id }) });
    } finally { Object.assign(limits, had); for (const id of made) await datasets.remove(id).catch(() => {}); root.remove(); }
  }

  test('left datasets: the engine of one that has been left is let go of, the last left stays', async (assert) => inApp(async ({ choose, made }) => {
    for (const name of ['Ett', 'Två', 'Tre']) { const id = (await table(name)).id; made.push(id); choose(id); await datasets.ensureOpen(id); }
    const open = () => made.map((id) => datasets.isOpen(id));
    assert.ok(await until(() => !datasets.isOpen(made[0])), `the first is let go of: ${open()}`);
    await wait(700); assert.deepEqual(open(), [false, true, true], 'the one left last and the chosen one stay open');
    choose(made[0]); assert.equal((await datasets.query(made[0]))[0][0], 'först', 'opened again it is as it was');
    assert.ok(await until(() => !datasets.isOpen(made[1])), 'and now the second has rested longest'); return 'ok';
  }));

  test('left datasets: a change is saved first and can still be undone', async (assert) => inApp(async ({ choose, made }) => {
    for (const name of ['Ändrad', 'Mellan', 'Sist']) made.push((await table(name)).id);
    const [id, second, third] = made; choose(id); const recipes = D.require('data/recipes');
    await recipes.apply(id, 'edit_cell', { rowid: 1, column: 'a', value: 'ändrad' });
    for (const x of [second, third]) { choose(x); await datasets.ensureOpen(x); }
    assert.ok(await until(() => !datasets.isOpen(id), 15000), 'let go of once saved');
    const first = async () => (await datasets.query(id))[0][0]; assert.equal(await first(), 'ändrad', 'the change is in the file');
    assert.ok(recipes.canUndo(id), 'it can be undone'); await recipes.undo(id); assert.equal(await first(), 'först', 'and is'); return 'ok';
  }));

  test('left datasets: one that is read or changed is not closed under the work', async (assert) => inApp(async ({ choose, made }) => {
    for (const name of ['Arbetar', 'Mellan', 'Sist']) made.push((await table(name)).id);
    const [id, second, third] = made; choose(id); let end = () => {}; await datasets.ensureOpen(id);
    const work = datasets.during(id, () => new Promise((r) => { end = () => r(undefined); }));
    for (const x of [second, third]) { choose(x); await datasets.ensureOpen(x); }
    await wait(1500); const open = datasets.isOpen(id); end(); await work;
    assert.ok(open, 'open while somebody says that they work in it');
    assert.ok(await until(() => !datasets.isOpen(id)), 'and let go of afterwards'); return 'ok';
  }));

  test('left datasets: the triangles of a removed model, and of one let go of, are not kept', async (assert) => inApp(async ({ choose, made }) => {
    await D.ensure(['bearbeta']); const grid = D.require('tests/fixtures/wall-grid'); const draw = D.require('viz/model-draw'); const importer = D.require('io/import');
    const model = async (/** @type {string} */ name) => { const m = await importer.run(new File([grid.ifcText({ walls: 4, storeys: 1 })], name + '.ifc'), { format: 'model' }, null, name); made.push(m.id); choose(m.id); await draw.meshesOf(m.id); return m.id; };
    const keeps = (/** @type {string} */ id) => (draw.keeps ? draw.keeps(id) : true);
    try {
      const gone = await model('Borttagen'); await datasets.remove(gone); assert.equal(keeps(gone), false, 'removed');
      const trashed = await model('I papperskorgen'); await datasets.trash([trashed]); assert.equal(keeps(trashed), false, 'in the trash');
      const left = await model('Lämnad'); if (draw.keeps) assert.equal(keeps(left), true, 'kept while it is chosen');
      for (const name of ['Mellan', 'Sist']) { const id = (await table(name)).id; made.push(id); choose(id); await datasets.ensureOpen(id); }
      assert.ok(await until(() => !datasets.isOpen(left)), 'let go of'); assert.equal(keeps(left), false, 'and its triangles with it');
    } finally { draw.clearCache(); } return 'ok';
  }));

  test('left datasets: a panel of a view taken down is let go of, and what was typed in it still waits', async (assert) => {
    await D.ensure(['bearbeta']); const unsaved = D.require('ui/bearbeta/unsaved'); const id = 'prov-lamnad'; let asked = 0; /** @type {any[]} */ const got = [];
    const panel = (/** @type {string} */ key, /** @type {any} */ value) => unsaved.attach({ datasetId: id, key, el: null, read: () => { asked++; return value; }, write: (/** @type {any} */ d) => { got.push(d); return true; } });
    try {
      panel('typed', { text: 'halv' }); panel('empty', null); unsaved.rest(id); const once = asked; assert.equal(once, 2, 'each is asked when the view goes');
      unsaved.collect(id); assert.equal(asked, once, 'and never after'); panel('typed', null); panel('empty', null); assert.deepEqual(got, [{ text: 'halv' }], 'the next panel is given it');
    } finally { unsaved.drop(id, 'typed'); unsaved.drop(id, 'empty'); }
    return 'ok';
  });

  test('left datasets: nothing on the page knows of a model\'s view that is taken down, and its storeys are not read again (P-3177)', async (assert) => {
    await D.ensure(['bearbeta', 'ai', 'draw']); const grid = D.require('tests/fixtures/wall-grid'); const step = D.require('data/ifc-step'); const { toast } = D.require('ui/overlays'); const real = step.plan; let reads = 0; let late = () => {};
    const ds = await D.require('io/import').run(new File([grid.ifcText({ walls: 4, storeys: 1 })], 'lamnas.ifc'), { format: 'model' }, null, 'Lämnas'); const [root, host, center, right] = [0, 1, 2, 3].map(() => document.createElement('div'));
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; host.style.cssText = 'position:absolute; left:-10000px; width:1000px; height:800px;'; center.style.height = '700px'; host.append(center, right); document.body.append(root, host); let view = /** @type {any} */ (null);
    try {
      const shell = await D.require('app').start(root); const record = () => shell.store.get().datasets.find((/** @type {any} */ d) => d.id === ds.id); assert.ok(await until(record, 15000), 'the dataset');
      step.plan = async (/** @type {any[]} */ ...a) => { reads++; const read = await real.apply(step, a); await new Promise((r) => { late = () => r(undefined); }); return read; };
      const mine = () => toast.over().filter((/** @type {Element} */ x) => center.contains(x) || !x.isConnected).length;
      view = D.require('ui/bearbeta/model-view').create(shell.ctx, { onTable() {} }); await view.render(record(), { center, right }); assert.ok(await until(() => view.handle && view.handle.meshes, 30000), 'the model in 3D'); assert.ok(mine() > 0, 'the place of the tools\' choices keeps the messages over it');
      view.commands().find((/** @type {any} */ c) => c.id === 'model-tool:wall').run(); assert.ok(await until(() => reads === 1, 30000), 'the storeys are being read');
      const { state } = view; view.destroy(); view = null; assert.equal(mine(), 0, 'and is let go of with the view'); late(); await wait(800);
      assert.equal(state.planRead, null, 'what was being read is not kept'); assert.equal(reads, 1, 'nor read again'); assert.deepEqual(D.require('ui/bearbeta/unsaved').knows(ds.id), [], 'no panel of it is known');
    } finally { late(); step.plan = real; if (view) view.destroy(); host.remove(); root.remove(); await datasets.remove(ds.id).catch(() => null); }
    return 'ok';
  }, 120000);

  test('left datasets: the tabs, the section Struktur and its observer of a closed view in 3D go with it when nothing is chosen, the mode is left and the model is removed (P-3177)', async (assert) => inApp(async ({ shell, choose, made }) => {
    await D.ensure(['bearbeta', 'draw']); const grid = D.require('tests/fixtures/wall-grid'); const tabs = () => shell.modes.get('bearbeta').tabs();
    const m = await D.require('io/import').run(new File([grid.ifcText({ walls: 4, storeys: 1 })], 'sist.ifc'), { format: 'model' }, null, 'Sist stängd'); made.push(m.id);
    // Who watches the size of Struktur's side, which stood in the panel's kept section.
    const Real = globalThis.ResizeObserver; /** @type {Set<any>} */ const watching = new Set(); /** @type {Element[]} */ const sides = [];
    globalThis.ResizeObserver = class extends Real { observe(/** @type {Element} */ el, /** @type {any} */ o) { if (el.matches('[data-model-structure]')) { watching.add(this); sides.push(el); } super.observe(el, o); } disconnect() { watching.delete(this); super.disconnect(); } };
    const gone = (/** @type {string} */ when) => { assert.ok(sides.length > 0, 'Struktur was drawn'); assert.equal(watching.size, 0, `${when}: nobody watches Struktur`); assert.ok(sides.every((el) => !el.parentNode), `${when}: no section keeps it`); };
    try {
    const drawn = () => { const box = /** @type {any} */ (shell.slots.center.querySelector('.dm-model-host')); return box && box._dmModel; };
    const open = async () => { choose(m.id); await shell.activate('bearbeta'); assert.ok(await until(drawn, 30000), 'the model in 3D'); assert.ok(tabs() && tabs().isConnected, 'with its tabs'); };
    await open(); choose(null); assert.ok(await until(() => !drawn()), 'nothing is chosen'); assert.equal(tabs(), null, 'the tabs of the closed view, and with them its page, are let go of'); gone('nothing chosen');
    await open(); await shell.activate('hantera'); assert.equal(tabs(), null, 'and when the mode is left'); gone('mode left');
    await open(); await datasets.remove(m.id); assert.ok(await until(() => tabs() === null), 'and when the model is removed'); gone('removed'); return 'ok';
    } finally { globalThis.ResizeObserver = Real; }
  }), 120000);
})();

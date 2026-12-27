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
})();

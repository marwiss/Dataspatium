// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for two persons' changes from the same version (P-808): each works in a copy of the model of their own, one sends a change as a
 * JSON text and the other takes it in. What does not meet goes together, and what does is chosen thing by thing. No test reaches the network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const facit = D.require('tests/fixtures/ifcx-change-facit');
  const FIRE = 'bsi::ifc::prop::FireRating';
  const created = [];
  const parts = () => D.ensure(['ifcx'], () => ({ s: D.require('data/ifcx-store'), edit: D.require('data/ifcx-edit'), importer: D.require('io/importers/ifcx-graph') }));
  async function house(name) {
    const { importer } = await parts();
    const files = facit.LAYERS.map((l) => new File([JSON.stringify({ header: { id: l.id, ifcxVersion: 'ifcx_alpha', dataVersion: '1', author: 'u-1', timestamp: '2026-12-23T10:02:00Z' }, data: l.data })], l.id + '.ifcx'));
    const meta = await importer.importFile((await D.ensure(['import'], () => D.require('io/importers/ifcx-layers'))).join(files), {}, name);
    created.push(meta.id);
    return meta.id;
  }
  const rows = async (id, sql, params) => { const { engine } = await datasets.ensureOpen(id); const r = await engine.exec(sql, params); return r[0] ? r[0].values : []; };
  const prop = async (id, path, name) => { const [x] = await rows(id, 'select egenskaper from data where id = ?', [path]); const v = x ? JSON.parse(String(x[0] || '{}'))[name] : undefined; return v === undefined ? null : v; };
  const above = async (id, path) => (await rows(id, "select kalla from _edges where typ = 'CHILD' and mal = ?", [path])).map((r) => r[0]);
  const all = async (id) => JSON.stringify([(await rows(id, 'select id, etikett, namn, egenskaper from data order by id')).map((r) => r.slice(0, 3).concat(Object.entries(JSON.parse(String(r[3] || '{}'))).map((x) => JSON.stringify(x)).sort())), (await rows(id, 'select kalla, mal, typ, egenskaper from _edges')).map(String).sort()]);
  const textOf = async (s, id, step) => { const base = (await s.receipts(id)).find((r) => r.version === step.base); return JSON.stringify({ form: 'dataregium-ifcx-change/1', layer: step.layer, base: { version: base.version, chain: base.chain }, ifcx: { header: { ifcxVersion: 'ifcx_alpha', author: 'u-12', timestamp: step.time }, data: typeof step.data === 'string' ? JSON.parse(step.data) : step.data }, withdraw: step.withdraw }); };
  const refused = async (run) => { try { await run(); } catch (err) { return err; } throw new Error('not refused'); };

  test('ifcx merge: two copies of a model exchange their changes and come to say the same', async (assert) => {
    const { s, edit } = await parts(); const [anna, bo] = [await house('Anna'), await house('Bo')];
    const a = await edit.set(anna, 'hus', 'vagg-a', FIRE, 'EI90'); const b = await edit.move(bo, 'hus', 'vagg-b', 'plan2');
    const sent = async (id, r) => (await s.changeFile(id, r.change)).bytes;
    const got = await edit.receive(bo, await sent(anna, a)); await edit.receive(anna, await sent(bo, b));
    assert.deepEqual([got.version, got.merged, await all(anna) === await all(bo)], [4, true, true]);
    assert.deepEqual([await prop(anna, 'vagg-a', FIRE), await above(anna, 'vagg-b')], ['EI90', ['plan2']]);
    assert.equal((await edit.receive(bo, await sent(anna, a))).repeated, true, 'sent once more: nothing happens');
    return 'ok';
  }, 60000);

  test('ifcx merge: every conflict of the facit is settled either way', async (assert) => {
    const { s, edit } = await parts(); let n = 0;
    for (const c of facit.CASES) {
      const last = c.steps[c.steps.length - 1];
      if (last.expect.code !== 'version_conflict') continue;
      for (const pick of ['model', 'change']) {
        const what = `${c.name}: ${pick}`; const id = await house(what);
        for (const step of c.steps.slice(0, -1)) await s.addChange(id, await textOf(s, id, step));
        const before = await all(id); const text = await textOf(s, id, last);
        const { conflicts } = await refused(() => s.addChange(id, text));
        const tree = conflicts.some((x) => x.reason === 'tree');
        if (tree && pick === 'change') { await refused(() => edit.settle(id, text, conflicts, conflicts.map(() => pick))); assert.equal(await all(id), before, what); continue; }
        const got = await edit.settle(id, text, conflicts, conflicts.map(() => pick)); n++;
        for (const x of conflicts) {
          if (x.reason === 'tree' || x.part !== 'attributes') continue;
          const want = pick === 'model' ? x.theirs : x.ours;
          if (want.value !== undefined) assert.deepEqual(await prop(id, x.path, x.name), want.value, what);
        }
        if (conflicts.length === 1 && last.data.length <= 1 && pick === 'model') assert.deepEqual([got, await all(id)], [null, before], what + ': nothing left of the change');
        // No object with two parents whatever was chosen.
        assert.deepEqual(await rows(id, "select mal from _edges where typ = 'CHILD' group by mal having count(distinct kalla) > 1"), [], what);
        const versions = await s.receipts(id);
        assert.ok(!got || versions[versions.length - 1].change === got.change, what);
      }
    }
    return n + ' settled';
  }, 120000);

  test('ifcx merge: an object one took away and the other changed is kept or goes, and a move is one or the other', async (assert) => {
    const { s, edit } = await parts();
    const meet = async (name, first, second, pick) => {
      const id = await house(name); await s.addChange(id, await textOf(s, id, { layer: 'hus', base: 2, data: first }));
      const text = await textOf(s, id, { layer: 'hus', base: 2, data: second }); const { conflicts } = await refused(() => s.addChange(id, text));
      await edit.settle(id, text, conflicts, conflicts.map(() => pick)); return id;
    };
    const gone = [{ path: 'plan1', children: { A: null } }]; const wide = [{ path: 'fonster', attributes: { bredd: 1000 } }];
    let id = await meet('1', gone, wide, 'change');
    assert.deepEqual([await above(id, 'vagg-a'), await prop(id, 'fonster', 'bredd')], [['plan1'], 1000], 'the wall is back with its changed window');
    id = await meet('2', gone, wide, 'model'); assert.deepEqual([await above(id, 'vagg-a'), await prop(id, 'fonster', 'bredd')], [[], 1200]);
    id = await meet('3', wide, gone, 'model'); assert.deepEqual([await above(id, 'vagg-a'), await prop(id, 'fonster', 'bredd')], [['plan1'], 1000]);
    id = await meet('4', wide, gone, 'change'); assert.deepEqual(await above(id, 'vagg-a'), []);
    const to = (path) => [{ path: 'plan1', children: { A: null } }, { path, children: { A: 'vagg-a' } }];
    id = await meet('5', to('plan2'), to('vagg-b'), 'change'); assert.deepEqual(await above(id, 'vagg-a'), ['vagg-b']);
    id = await meet('6', to('plan2'), to('vagg-b'), 'model'); assert.deepEqual(await above(id, 'vagg-a'), ['plan2']);
    // A new shelf in a wall that is gone: with the wall away nothing is left of it.
    const shelf = [{ path: 'vagg-a', children: { Hylla: 'hylla' } }, { path: 'hylla', attributes: { bredd: 60 }, children: { Bok: 'bok' } }, { path: 'bok', attributes: { sidor: 9 } }];
    id = await meet('7', gone, shelf, 'model'); assert.deepEqual(await rows(id, "select id from data where id in ('hylla', 'bok')"), []);
    id = await meet('8', gone, shelf, 'change'); assert.deepEqual([await above(id, 'hylla'), await above(id, 'vagg-a')], [['vagg-a'], ['plan1']]);
    return 'ok';
  }, 60000);

  test('ifcx merge: a change saved in one copy is taken into the other, and what both changed is chosen', async (assert) => {
    const { s, edit } = await parts(); const t = D.t; const id = await house('Mottagaren');
    const text = await textOf(s, id, { layer: 'hus', base: 2, data: [{ path: 'vagg-a', attributes: { [FIRE]: 'EI60', ljud: 50 } }, { path: 'dorr', attributes: { bredd: 1000 } }] });
    await edit.say(id, 'hus', [['vagg-a', 'attributes', FIRE, 'value', 'EI90'], ['vagg-a', 'attributes', 'ljud', 'value', 44]]);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const waitFor = async (fn, label) => { for (let i = 0; i < 600; i++) { const v = await fn(); if (v) return v; await wait(50); } throw new Error('timeout waiting for ' + label); };
    const root = document.createElement('div');
    root.style.cssText = `position:absolute; left:-10000px; width:${Math.min(innerWidth, 1400)}px; height:900px;`;
    document.body.appendChild(root);
    const files = D.require('platform/files'); const pick = files.pick; let given = new File([text], 'andring.json');
    try {
      files.pick = async () => [given];
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      shell.store.set({ selectedId: id }); shell.activate('bearbeta');
      const button = () => { const b = root.querySelector('.dm-right [data-ifcx-receive]'); return b && !root.querySelector('.dm-right dm-progress') && (b.querySelector('button') || b); };
      const dialog = () => /** @type {any} */ (document.querySelector('dialog[open]'));
      const choices = () => Array.from(dialog().querySelectorAll('[data-ifcx-conflict]'));
      const press = (label) => { const b = Array.from(dialog().querySelectorAll('.dm-dialog-actions dm-button')).find((x) => x.getAttribute('label') === label); (b.querySelector('button') || b).click(); };
      (await waitFor(button, 'the button')).click();
      await waitFor(() => dialog() && dialog().querySelector('[data-ifcx-conflicts="2"]'), 'the conflicts');
      assert.deepEqual(choices().map((c) => c.value), ['', ''], 'nothing is chosen for the person');
      const fire = choices().find((c) => c.getAttribute('label').includes('FireRating'));
      assert.deepEqual(fire.options.map((o) => o.label), [t('ifcxgraph.receive.choose'), t('ifcxgraph.receive.model', { value: 'EI90', n: 3 }), t('ifcxgraph.receive.change', { value: 'EI60' })]);
      assert.ok(dialog().textContent.includes(t('ifcxgraph.receive.was', { value: 'EI30' })));
      press(t('ifcxgraph.receive.apply')); await wait(50);
      assert.ok(dialog() && dialog().textContent.includes(t('ifcxgraph.receive.left', { n: 2 })), 'asked for each');
      press(t('common.cancel')); await waitFor(() => !dialog(), 'closed');
      assert.equal((await s.receipts(id)).length, 3, 'not taken in');
      (await waitFor(button, 'the button')).click(); await waitFor(() => dialog() && choices().length, 'the conflicts again');
      for (const c of choices()) c.value = c.getAttribute('label').includes('FireRating') ? 'change' : 'model';
      press(t('ifcxgraph.receive.apply')); await waitFor(async () => !dialog() && (await s.receipts(id)).length === 4, 'the merge');
      // The version is written before the values, in one savepoint on the connection this test reads through too.
      await waitFor(async () => await prop(id, 'vagg-a', FIRE) === 'EI60', 'the merged values');
      assert.deepEqual([await prop(id, 'vagg-a', FIRE), await prop(id, 'vagg-a', 'ljud'), await prop(id, 'dorr', 'bredd')], ['EI60', 44, 1000]);
      // A file that is no change is refused in words, and nothing happens.
      given = new File(['{"form":"x"}'], 'fel.json'); (await waitFor(button, 'the button')).click();
      await waitFor(() => document.body.textContent.includes(t('ifcxgraph.err.form', { form: 'x', known: 'dataregium-ifcx-change/1' })), 'why not');
      assert.equal((await s.receipts(id)).length, 4);
      return 'ok';
    } finally {
      files.pick = pick;
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove();
    }
  }, 120000);

  test('ifcx merge: what held before a conflict is told with the layer it came from, when the layer itself said nothing (G524)', async (assert) => {
    await parts(); const id = await house('Under'); await D.ensure(['bearbeta']); const receive = D.require('ui/bearbeta/ifcx-receive');
    const of = (path, base) => ({ reason: 'value', path, part: 'attributes', name: FIRE, base, ours: { value: 'EI90' }, theirs: { value: 'EI15' }, version: 3 });
    const [silent, own] = await receive.withUnder(id, 'hus', [of('vagg-b', { missing: true }), of('vagg-a', { value: 'EI30' })]);
    assert.deepEqual(silent.under, { value: 'EI60', layer: 'brand' }); assert.equal(own.under, undefined, 'its own word is what was');
    return 'ok';
  }, 60000);

  test('ifcx merge: cleanup', async (assert) => {
    for (const id of created) await datasets.remove(id).catch(() => {});
    assert.ok(true);
  });
})();

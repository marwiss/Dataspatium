// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what a person sees of an AI's steps before and after them: the question before them names every element with its ids, and a
 * document with its address (P-3051, P-3022), and what an AI has changed is marked still when the app is opened again, until it has been
 * sent or the person changes it (P-3054). Made-up data, nothing on the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets'); const marks = D.require('data/ai-marks'); const idb = D.require('platform/storage/idb');
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) { for (const until = performance.now() + ms; ;) { const v = await fn(); if (v) return v; if (performance.now() > until) throw new Error('waited for ' + what); await new Promise((r) => setTimeout(r, 40)); } }
  const alive = async (/** @type {string} */ id) => !!(await datasets.get(id).catch(() => null));
  const kept = async (/** @type {string} */ id) => (await idb.listSettings('aimarks:')).filter((/** @type {any} */ r) => r.key === 'aimarks:' + id).length;
  const run = (/** @type {string} */ name, /** @type {any} */ args) => D.require('data/commands').run(name, args, { ai: true, by: { way: 'bridge', name: 'Provprogrammet', version: '1' }, approve: async () => true });
  const table = (/** @type {string} */ name) => datasets.create({ name, columns: [{ name: 'kommun', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Ale', 10], ['Kil', 5]] });
  const edit = (/** @type {string} */ id, /** @type {number} */ rowid, /** @type {number} */ value) => run('apply_operation', { dataset: id, operation: 'edit_cell', params: JSON.stringify({ rowid, column: 'antal', value: String(value) }) });
  async function house() {
    await D.ensure(['flows', 'import']);
    const m = D.require('tests/fixtures/small-ifc').start({ name: 'fragan.ifc' }); const guids = [m.G(), m.G()];
    const ids = ['Yttervägg norr', 'Innervägg kök'].map((n, i) => m.add(`IFCWALL('${guids[i]}',$,'${n}',$,$,#${m.place(i * 6)},#${m.box(3, 0.2, 2.5)},$,$)`)); m.contain(m.storeys[0], ids);
    return { guids, ids, model: await D.require('io/import').run(m.file(), { format: 'model' }, null, 'Frågans hus') };
  }

  test('ai asked: the question names every element of a step with its ids after, and a document with its address (P-3051)', async (assert) => {
    const { guids, ids, model } = await house();
    try {
      const steps = JSON.stringify([
        { tool: 'set_status', ids: guids, status: 'EXISTING' },
        { tool: 'set_document', ids: [ids[0]], name: 'Brandskydd', identification: 'B-12', location: 'https://exempel.se/b12.pdf', description: null },
        { tool: 'set_status', ids: [ids[1]], status: 'FINNSINTE' }, { tool: 'set_status', ids: [ids[1]], status: 'DEMOLISH' },
      ]);
      const said = (await D.require('data/commands').explain('change_model', { dataset: model.id, steps })).steps;
      assert.deepEqual(said.map((/** @type {any} */ s) => !!s.error), [false, false, true, false], JSON.stringify(said));
      assert.deepEqual(said[0].things.map((/** @type {any} */ x) => [/Yttervägg norr/.test(x.text), /Innervägg kök/.test(x.text)]), [[true, false], [false, true]], JSON.stringify(said[0]));
      assert.ok(said[0].things.every((/** @type {any} */ x, /** @type {number} */ i) => x.id.includes(guids[i]) && x.id.includes('#' + ids[i]) && x.id.includes('IfcWall')), JSON.stringify(said[0].things)); assert.ok(!said[0].title.includes(guids[0]), 'the words have no GlobalId: ' + said[0].title);
      assert.ok(['Brandskydd (B-12)', 'https://exempel.se/b12.pdf', 'Yttervägg norr'].every((x) => said[1].title.includes(x)), said[1].title); assert.ok(/Innervägg kök/.test(said[3].things[0].text), 'a step after one that fails keeps its own things');
      const answer = D.require('ui/approve').approve({ name: 'change_model' }, { dataset: model.id, steps }, { source: 'bridge' });
      const box = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('dialog[open] [data-assistant-approve="change_model"]'), 10000, 'the question'));
      const about = Array.from(box.querySelectorAll('[data-approve-things]')).map((x) => x.textContent || ''); assert.equal(about.length, 3, about.join(' | '));
      assert.ok(about[0].includes('Yttervägg norr') && about[0].indexOf(guids[0]) > about[0].indexOf('Yttervägg norr') && about[0].includes('Innervägg kök') && about[0].includes(guids[1]), about[0]);
      /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (box.closest('dialog')).querySelectorAll('.dm-dialog-actions dm-button button')[0]).click(); assert.equal(await answer, false);
      const gone = (await D.require('data/commands').explain('change_model', { dataset: model.id, steps: JSON.stringify([{ tool: 'set_status', ids: [999999], status: 'EXISTING' }]) })).steps[0];
      assert.deepEqual(gone.things, [{ text: t('approve.things.unknown'), id: '#999999' }], 'what is not in the model is said to be so');
    } finally { await datasets.remove(model.id); }
    return 'ok';
  }, 60000);

  test('ai asked: the steps of a plan and of a flow name the elements they are about, also inside a branch (P-3083)', async (assert) => {
    const { guids, model } = await house(); const commands = D.require('data/commands');
    try {
      const inner = JSON.stringify([{ tool: 'set_status', ids: guids, status: 'EXISTING' }]); const command = (/** @type {string} */ name, /** @type {any} */ args) => ({ type: 'command', params: { command: name, args } });
      const steps = JSON.stringify([command('change_model', { dataset: model.id, steps: inner }), command('apply_operation', { dataset: model.name, operation: 'filter', params: { value: guids[1] } }), command('change_model', { dataset: '{{model}}', steps: inner }), command('list_datasets', {})]);
      for (const [name, args] of /** @type {[string, any][]} */ ([['run_plan', { steps }], ['create_flow', { name: 'Provflöde', steps }]])) {
        const said = (await commands.explain(name, args)).steps; assert.equal(said.length, 4); assert.ok(said.every((/** @type {any} */ x) => !('step' in x)));
        assert.deepEqual(said[0].things.map((/** @type {any} */ x) => [/Yttervägg norr/.test(x.text), /Innervägg kök/.test(x.text)]), [[true, false], [false, true]], name + ': ' + JSON.stringify(said[0].things));
        assert.ok(said[1].things.length === 1 && /Innervägg kök/.test(said[1].things[0].text) && said[1].things[0].id.includes(guids[1]), name + ': ' + JSON.stringify(said[1])); assert.ok(!said[2].things && !said[3].things, 'nothing is made up for what is not known yet');
      }
      const answer = D.require('ui/approve').approve({ name: 'run_plan' }, { steps }, { source: 'bridge' }); const box = /** @type {HTMLElement} */ (await waitFor(() => document.querySelector('dialog[open] [data-assistant-approve="run_plan"]'), 10000, 'the question'));
      assert.ok((/** @type {any} */ (box.querySelector('[data-approve-step="1"] [data-approve-things]')).textContent || '').includes('Yttervägg norr'), 'in the question'); /** @type {HTMLElement} */ (/** @type {HTMLElement} */ (box.closest('dialog')).querySelectorAll('.dm-dialog-actions dm-button button')[0]).click(); assert.equal(await answer, false);
    } finally { await datasets.remove(model.id); }
    return 'ok';
  }, 60000);

  test('ai marks: what an AI changed is marked still after a restart, can be taken back, and is forgotten with a change of one\'s own (P-3054)', async (assert) => {
    await D.ensure(['flows']); const ds = await table('Omstartstabell'); const other = await table('Borttagen tabell'); const value = async () => (await (await datasets.ensureOpen(ds.id)).engine.exec('select antal from data where rowid = 1'))[0].values[0][0];
    try {
      assert.ok((await edit(ds.id, 1, 77)).ok); await D.require('data/commands').looked(); assert.ok((await edit(other.id, 1, 8)).ok); await D.require('data/commands').looked();
      const was = marks.of(ds.id); assert.deepEqual([was.kinds[1], was.steps], ['changed', 0]); await marks.forget(); assert.ok(!marks.of(ds.id), 'as when the app has just been opened');
      await datasets.remove(other.id, { permanent: true });
      const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; top:0; width:1400px; height:900px;'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search); let shell = /** @type {any} */ (null);
      try {
        shell = await D.require('app').start(root); await waitFor(() => { const p = root.querySelector('[data-ai-work="marks"]'); return p && (p.textContent || '').includes('~1'); }, 15000, 'counted in the top bar again');
        const now = marks.of(ds.id); assert.deepEqual([now.kinds, now.cells, now.n], [was.kinds, was.cells, was.n]); await waitFor(async () => !marks.of(other.id) && !(await kept(other.id)), 5000, 'nothing is kept of a dataset that is gone');
        const back = /** @type {any} */ (root.querySelector('[data-ai-undo-last]')); await waitFor(() => !back.hidden, 8000, 'the change can be taken back'); back.querySelector('button').click();
        await waitFor(async () => (await value()) === 10, 8000, 'taken back'); await waitFor(async () => !marks.of(ds.id) && !(await kept(ds.id)), 5000, 'and no longer marked or kept');
        assert.ok((await edit(ds.id, 2, 66)).ok); await D.require('data/commands').looked(); await waitFor(() => kept(ds.id), 5000, 'kept');
        await D.require('data/recipes').apply(ds.id, 'edit_cell', { rowid: 1, column: 'antal', value: '7' }); await waitFor(async () => !marks.of(ds.id) && !(await kept(ds.id)), 8000, 'a change of one\'s own ends them');
      } finally { if (shell && shell.active && shell.active.deactivate) shell.active.deactivate(); root.remove(); history.replaceState(null, '', location.pathname + location.search); }
    } finally { marks.clear(); await datasets.remove(ds.id); await datasets.remove(other.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('ai marks: a removed object\'s file from before the change is found after a restart, also when more has been changed since (P-3054)', async (assert) => {
    const { model } = await house(); const recipes = D.require('data/recipes');
    try {
      const file = await D.require('data/model').original(model.id); const size = file.bytes.byteLength;
      await recipes.apply(model.id, 'rename_column', { column: 'namn', name: 'benamning' });
      marks.add(model.id, { by: 'elements', kinds: {}, removed: [{ id: 5, guid: 'x', typ: 'IfcDoor', namn: 'Dörr', vaning: '', name: 'Dörr' }], steps: 1, before: async () => null });
      await marks.forget(); assert.ok((await marks.restore(alive)) >= 1); const m = marks.of(model.id); assert.equal(m.removed[0].name, 'Dörr'); assert.equal((await m.before()).byteLength, size, 'the file before the step');
      marks.add(model.id, { by: 'elements', kinds: { 7: 'changed' }, steps: 1 }); await marks.forget(); await marks.restore(alive); assert.deepEqual([marks.of(model.id).steps, marks.of(model.id).n], [2, { added: 0, changed: 1, removed: 1 }], 'laid together');
      marks.clear(model.id); await marks.forget(); await marks.restore(alive); assert.ok(!marks.of(model.id), 'cleared, as after a version has been sent');
      marks.add(model.id, { by: 'elements', kinds: { 7: 'changed' } }); await marks.forget(); await marks.restore(alive); assert.ok(!marks.of(model.id), 'what is only shown is not kept');
    } finally { marks.clear(); await datasets.remove(model.id); }
    return 'ok';
  }, 60000);
})();

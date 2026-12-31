// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Dela, Publicera: one row for the dataset that is chosen, offering only what it can become, and the whole workspace folded in under it,
 * so that the page is as long with many datasets as with one (F868 a).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base');
  const PLAIN = ['rapport', 'kodbok', 'grupp'].map((x) => 'builtin-' + x);

  test('publish: a dataset is offered the templates it can fill, and no other', async (assert) => {
    const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]);
    await D.ensure(['dela'], () => null);
    const documents = D.require('docgen/documents'); const { fitting } = D.require('docgen/generate'); const findings = D.require('docgen/findings');
    const docs = (await documents.list()).filter((/** @type {any} */ d) => d.builtin); const plans = docs.filter((/** @type {any} */ d) => d.controlplan).map((/** @type {any} */ d) => d.id);
    const make = async (/** @type {string} */ name, /** @type {string[]} */ names, /** @type {any} */ more = {}) => { const d = await datasets.create({ name, columns: names.map((n) => ({ name: n, type: 'text' })), rows: [names.map(() => 'a')], ...more }); made.push(d.id); return d; };
    const extra = async (/** @type {any} */ d) => (await fitting(docs, await datasets.get(d.id))).map((/** @type {any} */ x) => x.id).filter((/** @type {string} */ id) => !PLAIN.includes(id));
    try {
      assert.deepEqual((await fitting(docs, await make('Orterna', ['ort']))).map((/** @type {any} */ x) => x.id).sort(), PLAIN.slice().sort(), 'a table');
      assert.deepEqual(await extra(await make('Fynden', ['titel', 'skick', 'prioritet'])), [findings.REPORT, findings.PLAN], 'findings');
      assert.deepEqual(await extra(await make('Jämförelsen', ['titel', 'skick', 'prioritet'], { source: { tool: 'inspection-compare' } })), [findings.COMPARISON], 'two inspections compared');
      assert.deepEqual(await extra(await make('Leveranserna', ['leverans', 'datum', 'format'])), ['builtin-kravdokument'], 'a delivery plan');
      const house = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 1 }), { format: 'model' }, null, 'Huset som publiceras'); made.push(house.id);
      assert.deepEqual(await extra(house), ['builtin-modellbeskrivning', 'builtin-materialpass'], 'a model');
      await D.require('data/control-plan').add(house.id, { title: 'Grunden' });
      assert.deepEqual((await extra(house)).sort(), [...plans, 'builtin-modellbeskrivning', 'builtin-materialpass'].sort(), 'a model with a control plan');
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  }, 90000);

  test('publish: one row for what is chosen, in one window however many datasets there are, and the workspace one press away', async (assert) => {
    const person = D.require('tests/person'); const { waitFor, publishAs } = person; const datasets = D.require('data/datasets'); const p = await person.start(); const made = /** @type {any[]} */ ([]);
    try {
      for (let i = 1; i <= 12; i++) made.push(await datasets.create({ name: 'Lista ' + i, columns: [{ name: 'a', type: 'text' }], rows: [['1']] }));
      await p.shell.reloadDatasets(); p.shell.store.set({ selectedId: made[4].id, delaTab: 'publish' }); await p.shell.activate('dela');
      const go = await publishAs(p.root, 'page', 'Lista 5'); const card = /** @type {HTMLElement} */ (go.closest('.dm-card'));
      assert.equal(card.querySelectorAll('[data-publish-make]').length, 1, 'one button for it');
      assert.equal(card.querySelectorAll('dm-button[variant="primary"]').length, 1, 'and it is the main one');
      assert.ok(!Array.from(card.querySelectorAll('.dm-row')).some((/** @type {any} */ r) => /Lista \d/.test(r.textContent)), 'no row for each dataset');
      const box = /** @type {HTMLElement} */ (p.root.querySelector('.dm-center')); assert.ok(box.scrollHeight <= box.clientHeight + 2, `no scrolling: ${box.scrollHeight} in ${box.clientHeight}`);
      const many = /** @type {HTMLDetailsElement} */ (card.querySelector('[data-publish-many]')); assert.ok(!many.open, 'the workspace is folded in');
      many.querySelector('summary')?.click(); await waitFor(() => many.open, 3000, 'the workspace folded out'); assert.ok(Array.from(many.querySelectorAll('dm-button')).some((b) => (b.textContent || '').trim() === t('site.action')), 'the whole workspace is there');
      // What was chosen is kept for the next dataset, and so is what was folded out.
      await publishAs(p.root, 'builtin-kodbok'); p.shell.store.set({ selectedId: made[6].id });
      await waitFor(() => p.root.querySelector('.dm-center [data-publish-make="builtin-kodbok"]') && p.root.querySelector('.dm-center .dm-card:has([data-publish-as]) h3')?.textContent === 'Lista 7', 10000, 'the codebook of the next one');
      assert.ok(/** @type {any} */ (p.root.querySelector('[data-publish-many]')).open, 'still folded out');
      p.shell.store.set({ selectedId: null }); await waitFor(() => p.root.querySelector('.dm-center')?.textContent?.includes(t('dela.publish.needs.dataset')), 10000, 'what to choose, with nothing chosen');
      assert.equal(p.root.querySelectorAll('[data-publish-make]').length, 0);
    } finally { await p.leave(); for (const d of made) await datasets.remove(d.id).catch(() => {}); }
  }, 60000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what is said when a model leaves the app, or is counted, with steps in Rita that are not approved (P-3182): the line in
 * Exportera, Dela, Hantera, Analysera and Kontrollera with its way to Rita, the answer to a command, the index that Python and R read,
 * and that nothing of it approves a step. Own test data only; nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  /** A model with two steps that wait, and one without. @param {string[]} made */
  async function houses(made) {
    await D.ensure(['model-new', 'import']);
    const out = [];
    for (const [name, walls] of /** @type {Array<[string, number]>} */ ([['Väntehus', 2], ['Klarhus', 3]])) {
      const ds = await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls, name: name + '.ifc' })], name + '.ifc'), { format: 'model' }, null, name);
      made.push(ds.id); out.push(ds);
    }
    const wt = D.require('ai/write-tools'); const cs = wt.create(out[0].id);
    for (const [name, elevation] of [['Vindsplan', 9], ['Takplan', 12]]) { const said = wt.call(cs, 'create_storeys_and_grid', { storeys: [{ name, elevation }] }); if (said.error) throw new Error(said.error); }
    const drafts = D.require('data/model-drafts'); drafts.keeper(out[0].id).keep(cs, 'change');
    if (await drafts.count(out[0].id) !== 2) throw new Error('two steps were to wait');
    return out;
  }
  const remove = async (made) => { for (const id of made) await D.require('data/datasets').remove(id).catch(() => {}); };

  test('unapproved: Exportera, Dela, Hantera, Analysera and Kontrollera say that steps wait, and lead to them (P-3182)', async (assert) => {
    /** @type {string[]} */ const made = []; const root = document.createElement('div');
    root.style.cssText = 'position:fixed; left:0; top:0; width:100vw; height:900px; z-index:9000; background:white;';
    document.body.appendChild(root); let shell = /** @type {any} */ (null);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      shell = await D.require('app').start(root);
      const [waits, clear] = await houses(made);
      await shell.reloadDatasets(); await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'both in the store');
      const line = () => /** @type {HTMLElement|null} */ (root.querySelector('.dm-center [data-unapproved-note="2"]:not([hidden])'));
      const said = (label) => waitFor(line, 20000, 'the line in ' + label);
      const silent = async (label) => { await wait(400); assert.ok(!line(), label + ' says nothing of a model without such steps'); };
      const sent = t('cde.send.unapproved', { n: '2' }); const answer = t('unapproved.answer', { n: '2' });
      assert.ok(sent !== answer && ![sent, answer].some((x) => /unapproved/.test(x)), sent + ' ' + answer);
      const choose = (ds) => shell.store.set({ selectedId: ds.id });
      const tab = (id) => waitFor(() => { const el = /** @type {any} */ (Array.from(root.querySelectorAll('.dm-center dm-tabs')).find((x) => (/** @type {any} */ (x).tabs || []).some((y) => y.id === id))); if (!el) return false; el.dispatchEvent(new CustomEvent('dm-change', { detail: { id } })); return true; }, 20000, 'the tab ' + id);

      choose(waits); await shell.activate('exportera');
      const row = await said('Exportera'); assert.ok(row.textContent.includes(sent), row.textContent);
      const run = /** @type {HTMLElement} */ (root.querySelector('[data-course="export"]'));
      assert.ok(run && (row.compareDocumentPosition(run) & 4) && row.getBoundingClientRect().bottom <= run.getBoundingClientRect().top + 1, 'read before the button, and above it');
      await tab('documents'); assert.ok((await said('Dokument')).textContent.includes(answer));
      await tab('data'); choose(clear); await silent('Exportera');

      const way = async (id) => { /** @type {HTMLElement} */ (await waitFor(() => D.require('tests/person').shareWay(root, id), 20000, 'the way ' + id)).click(); await waitFor(() => root.querySelector('.dm-center [data-share-part="' + id + '"]'), 20000, 'the part ' + id); };
      await shell.activate('dela');
      for (const id of ['paket', 'github', 'devices', 'share', 'publish']) { await way(id); assert.ok((await said('Dela, ' + id)).textContent.includes('Väntehus: ' + sent), id); assert.ok(!line().textContent.includes('Klarhus'), 'only the one that has them is named'); }
      await way('receive'); await silent('Ta emot');

      choose(waits); await shell.activate('hantera'); assert.ok((await said('Hantera')).textContent.includes(answer));
      choose(clear); await waitFor(() => root.querySelector(`[data-dataset-page="${clear.id}"] dm-kv`), 20000, 'the page of the other'); await silent('Hantera');

      await shell.activate('analysera'); await D.require('tests/open-check').analysis(root, 'sql'); await silent('Analysera');
      choose(waits); assert.ok((await said('Analysera')).textContent.includes(answer), 'said when the model is chosen, in the tab that stands');
      assert.equal(root.querySelectorAll('.dm-center [data-unapproved-note="2"]').length, 1, 'once');

      await shell.activate('kontrollera'); assert.ok((await said('Kontrollera')).textContent.includes(answer));
      /** @type {HTMLElement} */ (line().querySelector('[data-unapproved-show] button')).click();
      await waitFor(() => shell.store.get().mode === 'rita' || /^#\/rita/.test(location.hash), 20000, 'Rita');
      assert.equal(shell.store.get().selectedId, waits.id);
      assert.equal(await D.require('data/model-drafts').count(waits.id), 2, 'nothing was approved on the way');
    } finally {
      if (shell) await Promise.resolve(shell.activate('inhamta')).catch(() => {});
      await remove(made); root.remove(); history.replaceState(null, '', location.pathname + location.search);
    }
    return 'ok';
  }, 180000);

  test('unapproved: a command that names the model says it in its answer, and so does the index that Python and R read (P-3182, B-404)', async (assert) => {
    /** @type {string[]} */ const made = [];
    try {
      await D.ensure(['flows', 'engines', 'recipes']); const commands = D.require('data/commands'); const [waits, clear] = await houses(made);
      const yes = { approve: async () => true };
      const one = await commands.run('describe_dataset', { dataset: 'Väntehus' });
      assert.ok(one.ok && one.result.waiting_steps === 2 && one.result.waiting_note === t('commands.waiting', { n: 2 }), JSON.stringify(one).slice(0, 400));
      const other = await commands.run('describe_dataset', { dataset: clear.id });
      assert.ok(other.ok && !('waiting_steps' in other.result) && !('waiting_note' in other.result), 'nothing of a model without');
      const file = await commands.run('export_dataset', { dataset: waits.id, format: 'model-original' }, yes);
      assert.ok(file.ok && file.result.waiting_steps === 2, JSON.stringify(file).slice(0, 400));
      const words = await D.require('ui/share/unapproved-note').words([waits, clear]);
      assert.equal(words, 'Väntehus: ' + t('cde.send.unapproved', { n: '2' })); assert.equal(await D.require('ui/share/unapproved-note').words([clear]), '');
      for (const own of [D.require('data/python-bridge').bridge, D.require('data/r-bridge').bridge]) {
        const files = new Map(); const like = Object.assign(Object.create(Object.getPrototypeOf(own)), { mirrored: new Map(), engine: { writeFile: async (path, bytes) => { files.set(path, bytes); }, ensurePackages: async () => {} } });
        await like.mirror([]);
        const [head, ...rows] = new TextDecoder().decode(Array.from(files).find(([path]) => /index\.tsv$/.test(path))[1]).trim().split('\n').map((l) => l.split('\t'));
        const at = head.indexOf('waiting'); const of = (id) => rows.find((r) => r[0] === id)[at];
        assert.deepEqual([at > 0, of(waits.id), of(clear.id)], [true, '2', '0']);
      }
      assert.equal(await D.require('data/model-drafts').count(waits.id), 2, 'the steps wait still');
    } finally { await remove(made); }
    return 'ok';
  }, 120000);

  test('unapproved: dm_read() in R says it when the model is read (P-3182)', async (assert) => {
    /** @type {string[]} */ const made = [];
    try {
      await D.ensure(['engines', 'recipes']); await houses(made); const { bridge } = D.require('data/r-bridge');
      const told = (out) => JSON.stringify(out.entries).includes(D.require('ui/i18n').language() === 'sv' ? 'inte är godkända' : 'not approved');
      const waits = await bridge.run('nrow(dm_read("Väntehus"))'); assert.ok(told(waits), JSON.stringify(waits.entries).slice(0, 500));
      const clear = await bridge.run('nrow(dm_read("Klarhus"))'); assert.ok(!told(clear), JSON.stringify(clear.entries).slice(0, 500));
    } finally { await remove(made); }
    return 'ok';
  }, 180000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the drafts of a model's change set (P-483, data/model-drafts): the steps in Ändringar kept in the browser's database as
 * they change and taken in again on the same file; a draft made on another file waits for the person; two tabs keep a draft each; the
 * draft goes with the dataset, an approval and Avvisa, which asks first; a refused write stays in memory and the page asks before it
 * is left; and the whole way in Bearbeta: a change of mode, of dataset and of page keeps the model's steps and a linked file's.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  /** @param {string[]} made @param {string} name @param {number} walls */
  async function modelOf(made, name, walls) {
    const text = D.require('tests/fixtures/ifc').ifcText({ walls, name: name + '.ifc' });
    const ds = await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name);
    made.push(ds.id);
    return ds;
  }
  /** The model's IFC file replaced, as an approved step does. @param {string} id @param {number} walls */
  async function newFile(id, walls) {
    const datasets = D.require('data/datasets');
    const handle = await datasets.ensureOpen(id);
    const text = D.require('tests/fixtures/ifc').ifcText({ walls, name: 'ny.ifc' });
    await D.require('data/model').replaceOriginal({ engine: handle.engine, datasetId: id }, new TextEncoder().encode(text), 'ny.ifc');
    await datasets.save(id);
  }
  const storey = (name, elevation) => ({ storeys: [{ name, elevation }] });
  /** A change set with one storey a name. @param {string} id @param {...string} names */
  function steps(id, ...names) {
    const wt = D.require('ai/write-tools'); const cs = wt.create(id);
    names.forEach((n, i) => { const out = wt.call(cs, 'create_storeys_and_grid', storey(n, 9 + 3 * i)); if (out.error) throw new Error(out.error); });
    return cs;
  }
  /** The page asked whether it may be left; true when it asks the person. */
  const leaving = () => { const e = new Event('beforeunload', { cancelable: true }); globalThis.dispatchEvent(e); return e.defaultPrevented; };
  /** Press a button in the dialog open. @param {'danger'|'cancel'} which */
  async function answer(which) {
    const dlg = await waitFor(() => document.querySelector('dialog[open]'), 5000, 'the dialog');
    const all = Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button'));
    const btn = all.find((b) => (b.getAttribute('variant') === 'danger') === (which === 'danger'));
    /** @type {HTMLElement} */ (btn.querySelector('button')).click();
    await waitFor(() => !document.querySelector('dialog[open]'), 5000, 'the dialog closed');
  }

  test('model drafts: a model\'s file read while it is replaced is the old one or the new one, never none', async (assert) => {
    const model = D.require('data/model'); const made = []; let missing = 0; let reads = 0;
    try {
      const ds = await modelOf(made, 'Byteshus', 2);
      for (const walls of [3, 4, 5]) {
        let going = true;
        const readers = [0, 1, 2].map(async () => { while (going) { reads++; if (!await model.original(ds.id)) missing++; } });
        try { await newFile(ds.id, walls); } finally { going = false; }
        await Promise.all(readers);
      }
      assert.equal(missing, 0, `${missing} of ${reads} reads found no file`);
      assert.equal((await model.original(ds.id)).name, 'ny.ifc');
    } finally { for (const id of made) await D.require('data/datasets').remove(id); }
    return `${reads} reads`;
  }, 60000);

  test('model drafts: kept per model, taken in on the same file only, a draft a tab, gone with the dataset (P-484)', async (assert) => {
    const drafts = D.require('data/model-drafts'); const idb = D.require('platform/storage/idb'); const wt = D.require('ai/write-tools');
    const made = [];
    try {
      const ds = await modelOf(made, 'Utkasthus', 2);
      assert.deepEqual(await drafts.open(ds.id), { current: null, waiting: [] }, 'none at first');
      const cs = steps(ds.id, 'Vind');
      const one = drafts.keeper(ds.id);
      one.keep(cs, 'change');
      assert.ok(leaving(), 'asks while the write is on its way');
      wt.call(cs, 'create_storeys_and_grid', storey('Tak', 12));
      one.keep(cs, 'change');
      const got = await drafts.open(ds.id);
      assert.ok(!drafts.unsafe() && await waitFor(() => !leaving(), 10000, 'nothing waits, of the datasets neither'), 'written: the page is left without a question');
      assert.equal(got.waiting.length, 0);
      assert.deepEqual([got.current.id, got.current.refs, got.current.ops], [cs.id, cs.refs, JSON.parse(JSON.stringify(cs.ops))], 'the steps, their refs and the id their GlobalIds come from');
      assert.deepEqual(Object.keys((await idb.getDrafts(ds.id))[0]).sort(), ['at', 'base', 'id', 'key', 'mode', 'ops', 'refs', 'rev'], 'nothing else is kept');
      assert.deepEqual(wt.restore(ds.id, got.current), { datasetId: ds.id, ops: got.current.ops, refs: cs.refs, id: cs.id });
      assert.equal(wt.restore(ds.id, Object.assign({}, got.current, { ops: [{ tool: 'no_such_tool' }] })), null, 'a step this version does not know');
      // Another tab that took in the same draft: whoever writes later keeps a draft of its own.
      const two = drafts.keeper(ds.id);
      two.adopt(got.current);
      wt.call(cs, 'create_storeys_and_grid', storey('Torn', 15));
      one.keep(cs, 'change');
      await drafts.open(ds.id);
      two.keep(steps(ds.id, 'Källare'), 'change');
      const both = await drafts.open(ds.id);
      assert.equal(both.current.ops.length, 1, 'the newest first');
      assert.deepEqual(both.waiting.map((d) => [d.ops.length, d.same]), [[3, true]], 'the other tab\'s steps are still there');
      two.keep(null);
      assert.equal((await drafts.open(ds.id)).current.ops.length, 3, 'taken away: only its own');
      // While the steps are being approved they are not offered, and afterwards they are gone; a failed approval keeps them.
      let during = null;
      await one.approve(async () => { throw new Error('nej'); }).catch(() => {});
      assert.equal((await drafts.open(ds.id)).current.ops.length, 3, 'a failed approval keeps the draft');
      await one.approve(async () => { during = await drafts.open(ds.id); });
      assert.deepEqual([during, await drafts.open(ds.id)], [{ current: null, waiting: [] }, { current: null, waiting: [] }]);
      // The file changed since: the draft waits.
      one.keep(steps(ds.id, 'Vind'), 'change');
      await drafts.open(ds.id);
      await newFile(ds.id, 3);
      const later = await drafts.open(ds.id);
      assert.equal(later.current, null, 'not taken in on another file');
      assert.deepEqual(later.waiting.map((d) => [d.ops.length, d.same]), [[1, false]]);
      // Removed for good, the dataset takes its draft along, and a late write does not bring it back.
      await D.require('data/datasets').remove(ds.id);
      one.keep(steps(ds.id, 'Vind', 'Tak'), 'change');
      await drafts.open(ds.id);
      assert.deepEqual([await idb.getDrafts(ds.id), drafts.unsafe()], [[], false]);
    } finally {
      for (const id of made) await D.require('data/datasets').remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('model drafts: a write the browser refuses stays in memory, is said, and the page asks before it is left (P-485)', async (assert) => {
    const drafts = D.require('data/model-drafts'); const idb = D.require('platform/storage/idb');
    const real = idb.changeDrafts; const made = [];
    try {
      const ds = await modelOf(made, 'Fullt', 2);
      const said = [];
      const one = drafts.keeper(ds.id, (w) => said.push(w));
      idb.changeDrafts = async () => { throw new Error('QuotaExceededError'); };
      one.keep(steps(ds.id, 'Vind'), 'change');
      const got = await drafts.open(ds.id);
      assert.deepEqual(said, ['QuotaExceededError']);
      assert.equal(got.current.ops.length, 1, 'another view of the model still has the steps');
      assert.ok(drafts.unsafe() && leaving(), 'the page asks');
      // The next view tries again, and once it is written the page no longer asks.
      idb.changeDrafts = real;
      drafts.keeper(ds.id).adopt(got.current);
      assert.equal((await drafts.open(ds.id)).current.ops.length, 1);
      assert.equal((await idb.getDrafts(ds.id)).length, 1, 'in the database now');
      assert.ok(!drafts.unsafe() && await waitFor(() => !leaving(), 10000, 'nothing waits, of the datasets neither'), 'no question');
    } finally {
      idb.changeDrafts = real;
      for (const id of made) await D.require('data/datasets').remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('model drafts: the card says where the steps came from, a draft on another file waits, Avvisa and Ta bort ask first (P-485)', async (assert) => {
    const drafts = D.require('data/model-drafts');
    const made = []; const panels = [];
    const panelOf = (id) => { const p = D.require('ui/bearbeta/ai-panel').create({ shell: { log: () => {} } }, { datasetId: id, mode: 'change', changesApart: true, drafts: true }); panels.push(p); document.body.appendChild(p.changesEl); return p; };
    const press = (p, sel) => /** @type {HTMLElement} */ (p.changesEl.querySelector(sel + ' button')).click();
    const count = (p) => p.changesEl.querySelectorAll('[data-ai-changes] li').length;
    try {
      const ds = await modelOf(made, 'Korthus', 2);
      const first = panelOf(ds.id);
      first.add('create_storeys_and_grid', storey('Vind', 9));
      first.destroy();
      const second = panelOf(ds.id);
      second.offer(await drafts.open(ds.id));
      assert.ok(second.changesEl.querySelector('[data-changes-draft]'), 'the notice');
      assert.equal(count(second), 1);
      second.add('create_storeys_and_grid', storey('Tak', 12));
      assert.ok(!second.changesEl.querySelector('[data-changes-draft]'), 'the notice goes with the next step');
      // Avvisa asks; Avbryt keeps the steps and the draft.
      press(second, '[data-ai-reject]');
      await answer('cancel');
      assert.deepEqual([count(second), (await drafts.open(ds.id)).current.ops.length], [2, 2]);
      second.destroy();
      await newFile(ds.id, 3);
      const third = panelOf(ds.id);
      third.offer(await drafts.open(ds.id));
      assert.equal(count(third), 0, 'not taken in by itself');
      assert.ok(third.changesEl.querySelector('[data-changes-waiting="changed"]'), 'said why');
      // With steps of its own the change set cannot take in the draft's; without, it can, and they are then made on the file as it is.
      third.add('create_storeys_and_grid', storey('Torn', 15));
      assert.ok(third.changesEl.querySelector('[data-changes-draft-take]').hasAttribute('disabled'));
      press(third, '[data-ai-reject]');
      await answer('danger');
      await waitFor(() => !third.changesEl.querySelector('[data-changes-draft-take]').hasAttribute('disabled'), 5000, 'the change set empty');
      press(third, '[data-changes-draft-take]');
      assert.deepEqual([count(third), !!third.changesEl.querySelector('[data-changes-waiting]')], [2, false]);
      const now = await drafts.open(ds.id);
      assert.deepEqual([now.current.ops.length, now.waiting.length], [2, 0], 'one draft, on the file as it is');
      third.destroy();
      await newFile(ds.id, 2);
      await newFile(ds.id, 4);
      const fourth = panelOf(ds.id);
      fourth.offer(await drafts.open(ds.id));
      press(fourth, '[data-changes-draft-remove]');
      await answer('danger');
      await waitFor(() => !fourth.changesEl.querySelector('[data-changes-waiting]'), 5000, 'the draft gone');
      assert.deepEqual(await drafts.open(ds.id), { current: null, waiting: [] });
    } finally {
      for (const p of panels) { p.destroy(); p.changesEl.remove(); }
      for (const id of made) await D.require('data/datasets').remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('model drafts: the file changed while the steps stand in Ändringar is said, the preview goes, and a new preview settles it (P-594)', async (assert) => {
    const drafts = D.require('data/model-drafts'); const ifcOps = D.require('data/ifc-ops');
    const real = ifcOps.previewChangeset; const made = []; const said = []; const shown = [];
    let p = null;
    try {
      const ds = await modelOf(made, 'Bytthus', 2);
      p = D.require('ui/bearbeta/ai-panel').create({ shell: { log: (msg, kind) => said.push(kind + ': ' + msg) } }, { datasetId: ds.id, mode: 'change', changesApart: true, drafts: true, preview: (pv) => { shown.push(!!(pv && pv.bytes)); } });
      document.body.appendChild(p.changesEl);
      const moved = () => p.changesEl.querySelector('[data-changes-moved]');
      ifcOps.previewChangeset = async () => ({ bytes: new Uint8Array(4), report: { created: [], changed: [], deleted: [], findings: [], errors: 0 } });
      p.add('create_storeys_and_grid', storey('Vind', 9));
      await drafts.open(ds.id);
      await p.preview();
      assert.ok(p.state.preview, 'previewed');
      // A save that leaves the file as it was says nothing.
      await D.require('data/datasets').updateMeta(ds.id, { description: 'samma fil' });
      await D.require('data/datasets').save(ds.id);
      await wait(600);
      assert.ok(!moved() && p.state.preview, 'the same file');
      await newFile(ds.id, 3);
      await waitFor(moved, 8000, 'the warning');
      assert.equal(p.state.preview, null, 'the preview of the old file is gone');
      assert.equal(shown[shown.length - 1], false, 'and out of the view');
      assert.equal(p.state.changeset.ops.length, 1, 'the steps stay');
      assert.ok(p.changesEl.querySelector('[data-ai-approve]').hasAttribute('disabled'), 'not approved unseen');
      assert.ok(said.some((x) => /^warn: /.test(x)), 'in the log');
      assert.equal((await drafts.open(ds.id)).current, null, 'the draft is still one of the old file');
      await p.preview();
      assert.ok(!moved() && p.state.preview, 'previewed on the file as it is');
      assert.equal((await drafts.open(ds.id)).current.ops.length, 1, 'and the draft rests on it');
      // Another tab saves the model with another file, and this one never hears of it: seen when the tab is taken up again (P-638).
      const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb');
      const other = await modelOf(made, 'Den andra fliken', 5);
      await datasets.flushSaves();
      await datasets.query(ds.id);
      await idb.saveBlob('ds:' + ds.id, await datasets.exportBytes(other.id));
      await idb.putDataset(Object.assign({}, await idb.getDataset(ds.id), { updatedAt: new Date(Date.now() + 1000).toISOString() }));
      assert.deepEqual(await datasets.lookAgain(), [ds.id], 'the one that another tab saved');
      await waitFor(moved, 8000, 'the warning for the other tab');
      assert.equal(p.state.preview, null, 'and the preview of the old file is gone');
      assert.deepEqual(await datasets.lookAgain(), [], 'said once');
    } finally {
      ifcOps.previewChangeset = real;
      if (p) { p.destroy(); p.changesEl.remove(); }
      for (const id of made) await D.require('data/datasets').remove(id).catch(() => {});
    }
    return 'ok';
  }, 60000);

  test('model drafts in Bearbeta: a change of mode, of dataset and of page keeps the model\'s steps and the linked file\'s (P-483)', async (assert) => {
    const datasets = D.require('data/datasets'); const ifcOps = D.require('data/ifc-ops'); const realEdit = ifcOps.editInfoOf;
    const made = [];
    let root = null; let shell = null;
    async function start() {
      if (root) root.remove();
      root = document.createElement('div');
      root.style.cssText = 'position:fixed; left:0; top:0; width:1400px; height:900px; z-index:900; background:white;';
      document.body.appendChild(root);
      history.replaceState(null, '', location.pathname + location.search);
      shell = await D.require('app').start(root);
      await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 10000, 'the models in the store');
    }
    const drawn = (links) => waitFor(() => { const c = root.querySelector('[data-model-frame] .dm-model-host canvas'); return c && (c.getAttribute('data-model-links') === '1') === links; }, 60000, 'the model drawn');
    const own = () => root.querySelectorAll('[data-model-inspector-section="changes"] [data-ai-changes] li').length;
    const linked = () => root.querySelectorAll('[data-model-file-changes="1"] [data-ai-changes] li').length;
    const both = (label) => waitFor(() => own() === 1 && linked() >= 1, 20000, 'both change sets ' + label);
    try {
      const a = await modelOf(made, 'Kvarhus A', 2); const k = await modelOf(made, 'Kvarhus K', 3);
      await D.require('data/model-links').write(a.id, [k.id]);
      await start();
      shell.store.set({ selectedId: a.id, openModelAi: { datasetId: a.id, steps: [{ tool: 'create_storeys_and_grid', args: storey('Vind', 9) }] } });
      shell.activate('rita');
      await drawn(true);
      await waitFor(() => own() === 1, 10000, 'the model\'s step');
      assert.ok(!root.querySelector('[data-changes-draft]'), 'no notice on steps just made');
      // A step on the linked file's wall, through Ändra.
      ifcOps.editInfoOf = async (_id, id) => ({ parameters: { id, kind: 'wall', name: 'Vägg 1.3', start: [0, 0], end: [4, 0], thickness: 0.2, height: 3, type: null }, types: [], templates: [] });
      const shellEl = /** @type {HTMLElement} */ (root.querySelector('.dm-shell'));
      if (shellEl && shellEl.getAttribute('data-left') === 'closed') /** @type {HTMLElement} */ (root.querySelector('[data-panel-toggle="left"] button') || root.querySelector('[data-panel-toggle="left"]')).click();
      const section = /** @type {any} */ (await waitFor(() => root.querySelector('.dm-left dm-collapsible[data-pane-section="structure"]'), 10000, 'Struktur'));
      if (!section.details.open) /** @type {HTMLElement} */ (section.querySelector('summary')).click();
      await waitFor(() => Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')).some((b) => /Kvarhus K/.test(b.textContent || '')), 30000, 'the link in Struktur');
      const find = /** @type {any} */ (root.querySelector('[data-model-structure-search]'));
      find.value = 'Vägg 1.3'; find.dispatchEvent(new Event('input'));
      const wall = await waitFor(() => Array.from(root.querySelectorAll('[data-model-structure-tree] [role="treeitem"]')).find((b) => /Vägg 1\.3/.test(b.textContent || '')), 8000, 'Vägg 1.3');
      /** @type {HTMLElement} */ (wall).click();
      await waitFor(() => root.querySelector('.dm-right [data-model-linked-element="1"]'), 10000, 'the linked wall chosen');
      /** @type {HTMLElement} */ ((await waitFor(() => root.querySelector('.dm-right [data-model-edit-element] button'), 8000, 'Ändra'))).click();
      const nameField = /** @type {any} */ (await waitFor(() => root.querySelector('[data-element-edit-field="name"]'), 8000, 'the editor'));
      nameField.value = 'Kvar K'; nameField.dispatchEvent(new Event('input'));
      /** @type {HTMLElement} */ (root.querySelector('[data-element-edit-add] button')).click();
      // The steps stand over the form they were asked for in: they come into sight (P-2385).
      await waitFor(() => { const at = root.querySelector('.dm-right [data-model-inspector-section="changes-1"]'); const pane = root.querySelector('.dm-right'); if (!at || root.querySelector('[data-element-edit-add]')) return false; const a = at.getBoundingClientRect(); const b = pane.getBoundingClientRect(); return a.height > 0 && a.top >= b.top - 1 && a.top < b.bottom - 40; }, 8000, 'the steps in sight');
      await both('made');
      // Another mode and back, with no question.
      shell.activate('hantera');
      assert.ok(!document.querySelector('dialog[open]'), 'no question');
      shell.activate('rita');
      await drawn(true);
      await both('after the change of mode');
      assert.equal(root.querySelectorAll('[data-changes-draft]').length, 2, 'each says that it comes from the draft');
      // Another dataset, where the linked file's own steps show as its own, and back.
      shell.store.set({ selectedId: k.id });
      await drawn(false);
      await waitFor(() => own() >= 1 && /Kvar K/.test(root.querySelector('[data-model-inspector-section="changes"]').textContent), 20000, 'the linked file\'s steps in its own view');
      assert.ok(!document.querySelector('dialog[open]'), 'no question');
      shell.store.set({ selectedId: a.id });
      await drawn(true);
      await both('after the change of dataset');
      // The app started anew on the page, as after a reload: what is read is what the browser's database holds.
      shell.activate('hantera');
      await waitFor(() => !D.require('data/model-drafts').unsafe(), 5000, 'the drafts written');
      await start();
      shell.store.set({ selectedId: a.id });
      shell.activate('rita');
      await drawn(true);
      await both('after a new start');
      assert.ok(!D.require('data/model-drafts').unsafe());
    } finally {
      ifcOps.editInfoOf = realEdit;
      if (shell) shell.activate('hantera');
      if (root) root.remove();
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      history.replaceState(null, '', location.pathname + location.search);
      D.require('viz/model-draw').clearCache();
      for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 240000);
})();

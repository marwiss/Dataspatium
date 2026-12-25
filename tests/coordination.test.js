// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the coordination model as a saved object (P-273, data/coordination and ui/bearbeta/coordination-panel): saved as a dataset
 * with each file's version and who answers for it, set against the files as they are, brought up to date, its files linked again,
 * and the panel in Bearbeta with the way back from Hantera.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const waitFor = async (fn, ms, what) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await new Promise((r) => setTimeout(r, 20)); } };
  const model = (walls, name) => D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls })], name + '.ifc'), { format: 'model' }, null, name);

  test('coordination model: which files, which version of each and who answers for it, against the files as they are', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const c = D.require('data/coordination'); const links = D.require('data/model-links'); const datasets = D.require('data/datasets');
    const made = [];
    try {
      const a = await model(3, 'Provhus A'); made.push(a.id); const k = await model(2, 'Provstomme K'); made.push(k.id); const v = await model(1, 'Provror V'); made.push(v.id);
      const bytes = await datasets.exportBytes(a.id);
      await links.write(a.id, [k.id]);
      await datasets.replaceBytes(a.id, bytes, { action: 'undo' });
      const inFile = await (await datasets.ensureOpen(a.id)).engine.exec("select value from _meta where key = 'links'");
      assert.deepEqual([await links.read(a.id), inFile[0] && JSON.parse(inFile[0].values[0][0])], [[k.id], [k.id]], 'the links are kept over an undo, in the file too (P-743)');
      const set = await c.save(a.id, { name: 'Provsamordning', responsible: { [k.id]: ' Konstruktören ' } }); made.push(set.id);
      const saved = await c.read(set.id);
      assert.deepEqual(saved.map((x) => [x.file, x.responsible, x.dataset]), [['Provhus A', '', a.id], ['Provstomme K', 'Konstruktören', k.id]]);
      assert.ok(saved.every((x) => x.sha256.length > 8 && x.changed && x.placement) && saved[0].sha256 !== saved[1].sha256, 'the versions');
      assert.deepEqual([(await c.listOf(a.id)).map((d) => d.id), (await c.listOf(k.id)).length, c.isOne(set, a.id), c.isOne(a)], [[set.id], 0, true, false]);
      const states = (now, there) => c.compare(saved, now, there || (() => true)).map((x) => x.state);
      const now = await c.filesOf(a.id);
      assert.deepEqual(states(now), ['same', 'same']);
      assert.deepEqual(states([now[0], Object.assign({}, now[1], { sha256: 'other' })]), ['same', 'changed']);
      assert.deepEqual(states([now[0]], () => false), ['same', 'gone']);
      // In the trash the file is no part of the federation, and is said to lie there; taken back, it is the same again (G484).
      await datasets.trash([k.id]); assert.deepEqual((await c.filesOf(a.id)).map((f) => f.dataset), [a.id]);
      assert.deepEqual(c.compare(saved, await c.filesOf(a.id), (id) => id !== k.id, (id) => id === k.id).map((x) => x.state), ['same', 'trashed']);
      assert.deepEqual(await c.apply(a.id, saved), [], 'nor linked from there'); await datasets.restore([k.id]); await links.write(a.id, [k.id]);
      assert.deepEqual(states(await c.filesOf(a.id)), ['same', 'same']);
      await links.write(a.id, [v.id]);
      assert.deepEqual(states(await c.filesOf(a.id)), ['same', 'unlinked', 'added']);
      assert.deepEqual(await c.apply(a.id, saved), [k.id], 'the files saved linked again');
      await links.write(a.id, [k.id, v.id]);
      const after = await c.save(a.id, { id: set.id, name: 'Provsamordning 2', responsible: { [v.id]: 'VVS' } });
      assert.deepEqual([after.id, after.name, (await c.read(set.id)).map((x) => x.responsible)], [set.id, 'Provsamordning 2', ['', '', 'VVS']], 'brought up to date in place');
    } finally { for (const id of made.reverse()) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('coordination model: its files recognised on another computer, its views and issues, and the version saved shown (P-636)', async (assert) => {
    await D.ensure(['kontrollera'], () => null);
    const c = D.require('data/coordination'); const links = D.require('data/model-links'); const datasets = D.require('data/datasets');
    const m = (dataset, file, sha256, project) => ({ dataset, file, sha256, project });
    const saved = [m('1', 'A', 'sa', 'P'), m('2', 'K', 'sk', 'P'), m('3', 'V', 'sv', 'Q'), m('4', 'E', 'se', 'R')];
    const pairs = (models) => Array.from(c.recognise(saved, models)).map((x) => x.join('>')).sort().join(' ');
    assert.equal(pairs([m('a', 'annat', 'sa', 'P'), m('k', 'k.ifc', 'ny', 'P'), m('v', 'nytt namn', 'ny', 'Q')]), '1>a 2>k 3>v', 'by the file, by project and name, by the project alone');
    assert.equal(pairs([m('x', 'annat', 'ny', 'P')]), '', 'one project shared by two files, without the name, is not guessed');
    assert.equal(c.projectOf(new TextEncoder().encode("#1= IFCPROJECT ('0123456789abcdefghijkl',#2);")), '0123456789abcdefghijkl');
    const made = [];
    try {
      const a = await model(3, 'Känns A'); made.push(a.id); const k = await model(2, 'Känns K'); made.push(k.id);
      await links.write(a.id, [k.id]);
      const issue = await datasets.create({ name: 'Känns ärenden', columns: ['guid', 'server_assigned_id', 'title', 'topic_status'].map((name) => ({ name, type: 'text' })), rows: [['g1', 'Ä-1', 'Dörr saknas', 'Open'], ['g1', 'Ä-1', 'Dörr saknas', 'Open']],
        source: { kind: 'file', fileName: '', cde: { kind: 'issues', modelId: k.id } } }); made.push(issue.id);
      const changed = async () => (await Promise.all([a.id, k.id].map((id) => datasets.get(id)))).map((d) => d.updatedAt); const before = await changed();
      const set = await c.save(a.id, { name: 'Känns', responsible: { [k.id]: 'K' }, keep: true }); made.push(set.id);
      assert.deepEqual(await changed(), before, 'a version kept is no change of the file (G349)');
      await c.setViews(set.id, [{ name: 'Entré', savedAt: '2026-12-22T00:00:00Z', viewpoint: c.viewpointOf({ position: [1, 2, 3], target: [4, 5, 6], section: [{ location: [0, 0, 1], direction: [0, 0, 1] }] }), hidden: [k.id], colorBy: 'file', visibility: { default_visibility: true, exceptions: [{ ifc_guid: '2HiddenWallOfTheView00' }] }, alternatives: [{ question: 'Vägg', shown: 'A' }] }]);
      const all = await c.readAll(set.id);
      assert.deepEqual([all.files.length, all.issues.map((i) => i.name + ' ' + i.status), all.views[0].name, all.views[0].hidden, all.views[0].viewpoint.clipping_planes.length], [2, ['Dörr saknas Open'], 'Entré', [k.id], 1]);
      assert.deepEqual([all.views[0].visibility.exceptions[0].ifc_guid, all.views[0].alternatives[0].shown], ['2HiddenWallOfTheView00', 'A'], 'what it hides (P-2550)');
      assert.equal(all.files[0].project.length, 22, 'the GlobalId of IfcProject');
      const n = await c.kept(k.id, all.files[1].sha256);
      assert.ok(n > 0 && (await c.versionBytes(k.id, n)).length > 100 && await c.kept(k.id, 'other') === 0, 'the version kept is found again');
      await c.save(a.id, { id: set.id, name: 'Känns' });
      assert.equal((await c.readAll(set.id)).views.length, 1, 'the views stay when the files are saved anew');
      // As if the set came from another computer: its ids are those of no dataset here.
      const rows = (await c.readAll(set.id)).files;
      const handle = await datasets.ensureOpen(set.id);
      await handle.engine.run('update data set dataset = ? where dataset = ?', ['far-a', a.id]);
      await handle.engine.run('update data set dataset = ? where dataset = ?', ['far-k', k.id]);
      await handle.engine.run('update data set content = replace(content, ?, ?)', [k.id, 'far-k']);
      handle.meta.source = Object.assign({}, handle.meta.source, { host: 'far-a' });
      await datasets.save(set.id);
      const got = await c.adopt(set.id);
      const back = await c.readAll(set.id);
      assert.deepEqual([got.host, got.missing, back.files.map((f) => f.dataset), back.views[0].hidden, back.issues[0].model, (await c.listOf(a.id)).map((d) => d.id)], [a.id, [], rows.map((f) => f.dataset), [k.id], k.id, [set.id]]);
    } finally { for (const id of made.reverse()) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('Samordningsmodell in Bearbeta: saved from Filer, and opened again from Hantera', async (assert) => {
    if (typeof document === 'undefined') return 'ok';
    const datasets = D.require('data/datasets'); const made = [];
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:0; top:0; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const a = await model(3, 'Panelhus A'); made.push(a.id); const k = await model(2, 'Panelstomme K'); made.push(k.id);
      await D.ensure(['draw'], () => D.require('data/model-links').write(a.id, [k.id]));
      await waitFor(() => made.every((id) => shell.store.get().datasets.some((d) => d.id === id)), 5000, 'both in the store');
      shell.store.set({ selectedId: a.id });
      await shell.activate('bearbeta');
      const press = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click();
      press(await waitFor(() => root.querySelector('[data-model-files-coordination]'), 60000, 'Samordningsmodell at Filer'));
      const panel = () => root.querySelector('.dm-right [data-coordination]');
      const who = /** @type {any} */ (await waitFor(() => panel() && panel().querySelector(`[data-coordination-who="${k.id}"]`), 60000, 'the files'));
      who.value = 'Konstruktören'; who.dispatchEvent(new Event('change'));
      assert.ok(panel().scrollWidth <= panel().clientWidth + 1, 'within the inspector\'s width');
      press(panel().querySelector('[data-coordination-save]'));
      await waitFor(() => panel() && panel().querySelectorAll('[data-coordination-state="same"]').length === 2, 20000, 'saved, both the same');
      const set = (await D.require('data/coordination').listOf(a.id))[0]; made.push(set.id);
      assert.equal((await waitFor(() => panel(), 5000, 'the panel')).querySelector(`[data-coordination-who="${k.id}"]`).value, 'Konstruktören', 'who answers for it is kept');
      press(panel().querySelector('[data-coordination-view-add]'));
      press(await waitFor(() => panel() && panel().querySelector('[data-coordination-view]'), 20000, 'the view saved'));
      assert.ok(/\S/.test(panel().querySelector('[data-coordination-view-remove] button').getAttribute('aria-label') || ''), 'the button that removes it has a name (P-742)');
      assert.ok(!panel().querySelector('[data-coordination-error]') && panel().scrollWidth <= panel().clientWidth + 1, 'the views within the width');
      // A saved view is gone for good, so it is asked for first (G349).
      press(panel().querySelector('[data-coordination-view-remove]'));
      const yes = await waitFor(() => Array.from(document.querySelectorAll('dialog dm-button, .dm-dialog dm-button')).find((b) => b.getAttribute('label') === D.t('common.delete')), 5000, 'the question');
      assert.ok(panel().querySelector('[data-coordination-view]'), 'still there'); press(yes);
      await waitFor(() => panel() && !panel().querySelector('[data-coordination-view]'), 10000, 'the view removed');
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === set.id), 5000, 'the object in the workspace');
      shell.store.set({ selectedId: set.id });
      await shell.activate('hantera');
      press(await waitFor(() => root.querySelector('[data-dataset-tool="coordination"]'), 20000, 'Öppna i 3D'));
      await waitFor(() => shell.store.get().mode === 'rita' && shell.store.get().selectedId === a.id && panel() && panel().querySelector('[data-coordination-set]'), 60000, 'the host with the panel');
      // Rita on the coordination model itself says what it is and opens its files together (G486).
      shell.store.set({ selectedId: set.id }); press(await waitFor(() => root.querySelector('[data-rita-none="coordination"] [data-rita-coordination]'), 20000, 'the way on in Rita'));
      await waitFor(() => shell.store.get().selectedId === a.id && panel() && panel().querySelector('[data-coordination-set]'), 60000, 'the files together');
      // A file in the trash: the panel says so and offers to find it again (G484).
      await shell.activate('hantera'); await datasets.trash([k.id]); shell.store.set({ selectedId: set.id }); press(await waitFor(() => root.querySelector('[data-dataset-tool="coordination"]'), 20000, 'Öppna i 3D again'));
      await waitFor(() => panel() && panel().querySelector('[data-coordination-state="trashed"]') && panel().querySelector('[data-coordination-find]'), 60000, 'the file in the trash');
    } finally {
      root.remove();
      D.require('viz/model-draw').clearCache();
      for (const id of made.reverse()) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 180000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a model's classification tried against another edition of its system (P-465; data/class-edition, ui/kinds/class-edition-card).
 * The system "Exempelsystemet" and its codes are invented here and no published classification. No network and no Python.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const load = () => D.ensure(['ai', 'kontrollera'], () => D.require('data/class-edition'));
  const id22 = (n) => 'ClassEdition' + String(n).padStart(10, '0');
  const COLUMNS = ['Kod', 'Namn', 'Över'];
  const SPEC = { code: 'Kod', name: 'Namn', parent: 'Över', system: 'Exempelsystemet', edition: '2' };
  // 01.10 stands, 01.20 is renamed, 01.30 is given to something else and its name moved to 02.10, 03 has moved to 04, 05 is gone.
  const ROWS = [['01', 'Byggdelar', ''], ['01.10', 'Väggar', '01'], ['01.20', 'Bjälklag och golv', '01'], ['01.30', 'Undertak', '01'], ['02', 'Tak', ''], ['02.10', 'Yttertak', '02'], ['04', 'Trappor', '']];
  const OWN = [['01.10', 'Väggar', [11, 12]], ['01.20', 'Bjälklag', [13]], ['01.30', 'Yttertak', [14]], ['03', 'Trappor', [15]], ['05', 'Skorstenar', [16]]];
  const model = () => {
    const lines = ["#1=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);", '#2=IFCUNITASSIGNMENT((#1));', `#3=IFCPROJECT('${id22(3)}',$,'Hus',$,$,$,$,$,#2);`, "#5=IFCCLASSIFICATION('Utgivaren','1',$,'Exempelsystemet',$,$,$);", "#6=IFCCLASSIFICATION($,$,$,'Annat system',$,$,$);", "#7=IFCCLASSIFICATIONREFERENCE($,'X','Ingen har den',#6,$,$);"];
    for (let n = 11; n <= 16; n++) lines.push(`#${n}=IFCWALL('${id22(n)}',$,'Vagg ${n}',$,$,$,$,$,$);`);
    OWN.forEach(([code, name, ids], i) => {
      const hex = String(name).replace(/[^ -~]/g, (c) => '\\X2\\' + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '\\X0\\');
      lines.push(`#${30 + i}=IFCCLASSIFICATIONREFERENCE($,'${code}','${hex}',#5,$,$);`, `#${40 + i}=IFCRELASSOCIATESCLASSIFICATION('${id22(40 + i)}',$,$,$,(${/** @type {number[]} */ (ids).map((x) => '#' + x).join(',')}),#${30 + i});`);
    });
    return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('k.ifc','2026-12-23T00:00:00',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${lines.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
  };

  test('class edition: a class stands, has another name, is reused, has moved or is gone, and the old classes go before the new ones come (P-465)', async (assert) => {
    const edition = await load();
    const built = D.require('data/class-tables').build(COLUMNS, ROWS, SPEC);
    const tree = D.require('data/class-library').treeOf({ systems: [{ id: 1, name: 'Exempelsystemet', edition: '2', source: null, uri: null }], classes: built.classes });
    const got = edition.compare(OWN.map(([code, name, ids]) => ({ code, name, ids, parents: code === '01.10' })), tree);
    assert.deepEqual(got.map((c) => [c.code, c.state, c.to ? c.to.code : null]), [['01.10', 'ok', '01.10'], ['01.20', 'name', null], ['01.30', 'reused', null], ['03', 'moved', '04'], ['05', 'gone', null]], 'only what is sure is proposed');
    assert.equal(got[1].near[0].code, '01.20'); assert.equal(got[2].near[0].code, '02.10', 'where the name went comes first');
    assert.ok(got[4].near.length > 0 && got[4].near.length <= 6, 'something to choose from');
    assert.deepEqual(edition.compare([{ code: '0110', name: 'väggar', ids: [1] }, { code: '01 .10', name: ' Väggar ', ids: [1] }, { code: '', name: 'Yttertak', ids: [1] }], tree).map((c) => [c.state, c.to && c.to.code]), [['moved', '01.10'], ['ok', '01.10'], ['ok', '02.10']], 'case and spaces are nothing; a class without a code by its name');
    const result = { system: { name: 'Exempelsystemet', edition: '1' }, edition: tree.systems[0], classes: got };
    const steps = edition.steps(result, got.map((c) => c.to));
    assert.deepEqual(steps.map((s) => [s.tool, s.args.code, s.args.ids]), [['remove_classification', '01.10', [11, 12]], ['remove_classification', '03', [15]], ['set_classification', '01.10', [11, 12]], ['set_classification', '04', [15]]]);
    assert.deepEqual([steps[2].args.edition, steps[2].args.parents.map((p) => p.code), steps[3].args.parents], ['2', ['01'], null], 'the classes above when the model had them');
    const tools = D.require('ai/write-tools'); const cs = tools.create('x');
    for (const s of steps) assert.ok(tools.call(cs, s.tool, s.args).ok, 'the change set takes ' + s.tool);
    const many = edition.steps(Object.assign({}, result, { classes: [Object.assign({}, got[0], { ids: Array.from({ length: 501 }, (_, i) => i + 1) })] }), [got[0].to]);
    assert.deepEqual(many.map((s) => s.args.ids.length), [500, 1, 500, 1], 'at most as many ids as a step takes');
  });

  test('class edition: the card reads the model\'s system, takes a file of the person\'s, and writes what is chosen as one step (P-465)', async (assert) => {
    await load(); const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const real = recipes.apply;
    const ds = await D.require('io/import').run(new File([model()], 'Klassat.ifc'), { format: 'model' }, null, 'Klassat hus');
    const created = [ds.id]; const applied = [];
    recipes.apply = async (id, op, params) => { applied.push({ id, op, params }); return {}; };
    const el = /** @type {any} */ (D.require('ui/kinds/class-edition-card').card({ ui: { button: D.require('ui/basic').button, toast: { show() {} } }, shell: { log() {}, activate() {} }, store: { set() {} } }, { id: ds.id, name: 'Klassat hus' }));
    document.body.appendChild(el);
    const at = (sel) => el.querySelector(sel);
    const until = async (sel) => { const t0 = performance.now(); for (;;) { const x = at(sel); if (x) return x; const err = at('[data-class-edition-error]'); if (err) throw new Error(err.textContent); if (performance.now() - t0 > 20000) throw new Error('timeout waiting for ' + sel + ': ' + el.textContent); await new Promise((r) => setTimeout(r, 30)); } };
    try {
      at('[data-class-edition-open]').click();
      const system = await until('[data-class-edition-system]');
      assert.deepEqual(system.options.map((o) => o.label), [t('classedition.system.item', { name: 'Exempelsystemet 1', classes: '5', elements: '6' })], 'a system that nothing uses is not offered');
      await el.takeFile(new File([COLUMNS.join(';') + '\n' + ROWS.map((r) => r.join(';')).join('\n')], 'utgava2.csv', { type: 'text/csv' }));
      assert.equal((await until('[data-class-edition-read]')).getAttribute('data-class-edition-read'), '7');
      assert.ok(at('[data-class-edition-use]').disabled, 'the edition must be said');
      const name = at('[data-class-edition-name]'); name.value = '2'; name.dispatchEvent(new Event('input'));
      at('[data-class-edition-use]').click();
      const result = await until('[data-class-edition-result]');
      const table = (await D.require('data/class-tables').list()).find((x) => x.spec.system === 'Exempelsystemet' && x.spec.edition === '2'); created.push(table.id);
      assert.equal(result.getAttribute('data-class-edition-result'), '4', 'what stands is only counted');
      assert.deepEqual(Array.from(el.querySelectorAll('[data-class-edition-class]'), (x) => x.getAttribute('data-class-edition-state')), ['name', 'reused', 'moved', 'gone']);
      const to = at('[data-class-edition-to="01.20"]'); to.value = to.options.find((o) => o.label.startsWith('01.20')).value; to.dispatchEvent(new Event('change'));
      assert.ok(at('[data-class-edition-write]').textContent.includes('3') || String(at('[data-class-edition-write]').label).includes('3'), 'two that were sure and one chosen');
      at('[data-class-edition-write]').click();
      await until('[data-class-edition-note]');
      assert.equal(applied.length, 1, 'one step'); assert.equal(applied[0].op, 'ifc_changeset');
      const changes = JSON.parse(applied[0].params.changes);
      assert.deepEqual(changes.map((c) => [c.tool, c.code]), [['remove_classification', '01.10'], ['remove_classification', '01.20'], ['remove_classification', '03'], ['set_classification', '01.10'], ['set_classification', '01.20'], ['set_classification', '04']]);
      assert.deepEqual([changes[4].name, changes[4].edition, changes[4].ids], ['Bjälklag och golv', '2', [13]]);
      await el.takeFile(new File(['a;b\n1;2\n'], 'annat.csv', { type: 'text/csv' }));
      assert.ok(at('[data-class-edition-error]').textContent.includes('annat.csv'), 'a file without codes and names is said to be so');
    } finally { recipes.apply = real; el.remove(); for (const id of created) await datasets.remove(id).catch(() => {}); }
  }, 60000);

  test('class edition: in Kontrollera the model stays chosen when a file becomes its table, and the comparison is seen at once (K20)', async (assert) => {
    await load(); const datasets = D.require('data/datasets'); const created = /** @type {string[]} */ ([]);
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { const t0 = performance.now(); for (;;) { const x = await fn(); if (x) return x; if (performance.now() - t0 > 20000) throw new Error('timeout: ' + what); await new Promise((r) => setTimeout(r, 40)); } };
    try {
      const shell = await D.require('app').start(root);
      const ds = await D.require('io/import').run(new File([model()], 'Klassat.ifc'), { format: 'model' }, null, 'Klassat hus i listan'); created.push(ds.id);
      await until(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === ds.id), 'the model in the list');
      shell.store.set({ selectedId: ds.id }); shell.activate('kontrollera'); await D.require('tests/open-check').open(root, 'class-edition');
      // The card's own script comes when it is opened: its buttons follow.
      const at = (/** @type {string} */ sel) => root.querySelector(`[data-card="class-edition"] ${sel}`);
      (await until(() => at('[data-class-edition-open]'), 'the card')).click(); await until(() => at('[data-class-edition-system]'), 'the systems');
      await /** @type {any} */ (root.querySelector('[data-card="class-edition"]')).takeFile(new File([COLUMNS.join(';') + '\n' + ROWS.map((r) => r.join(';')).join('\n')], 'utgava3.csv', { type: 'text/csv' }));
      const name = await until(() => at('[data-class-edition-name]'), 'the edition'); name.value = '3'; name.dispatchEvent(new Event('input')); at('[data-class-edition-use]').click();
      const table = await until(async () => (await D.require('data/class-tables').list()).find((/** @type {any} */ x) => x.spec.edition === '3'), 'the table'); created.push(table.id);
      await until(() => shell.store.get().datasets.some((/** @type {any} */ d) => d.id === table.id), 'the table in the list');
      await until(() => at('[data-class-edition-result]'), 'the comparison'); await new Promise((r) => setTimeout(r, 200));
      assert.equal(shell.store.get().selectedId, ds.id, 'the model is still the one chosen'); assert.ok(at('[data-class-edition-result]'), 'and the comparison still stands');
    } finally { history.replaceState(null, '', location.pathname + location.search); root.remove(); for (const id of created) await datasets.remove(id).catch(() => {}); }
  }, 60000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the list of air terminals to measure on the phone (P-3355): what leaves, a terminal without a name told by its room, the number typed on the phone beside the model's own flow, the
 * table that comes back, and a difference judged only against the person's own tolerance with its source. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const idb = D.require('platform/storage/idb'); const datasets = D.require('data/datasets');
  const until = async (/** @type {() => any} */ fn, /** @type {string} */ label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 30000) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 40)); } return v; };
  const press = (/** @type {any} */ b) => (b.querySelector('button') || b).click();

  test('air flow list: a difference is judged only against a tolerance with its source, and one without a design is said to be unknown (P-3355)', async (assert) => {
    await D.ensure(['kontrollera']); const list = D.require('data/air-flow-list');
    assert.deepEqual([[10, 9], [null, 9], [0, 2], [12.5, 12.5]].map(([a, b]) => { const x = list.compare(a, b); return [x.designed, x.measured, x.diff, x.percent]; }), [[10, 9, -1, -10], [null, 9, null, null], [0, 2, 2, null], [12.5, 12.5, 0, 0]]);
    const rows = [list.compare(10, 9), list.compare(10, 8.9), list.compare(10, 11.2), list.compare(null, 5)]; assert.equal(list.outside(rows, { percent: 10, source: '' }), null, 'no source'); assert.equal(list.outside(rows, { percent: null, source: 'Beskrivningen' }), null, 'no tolerance');
    const got = list.outside(rows, { percent: 10, source: 'Beskrivningen' }); assert.deepEqual([got.outside.map((/** @type {any} */ x) => x.measured), got.unknown], [[8.9, 11.2], 1]); assert.deepEqual(list.outside(rows, { percent: 0, source: 'x' }).outside.length, 3, 'nought is a tolerance'); return 'ok';
  });

  test('air flow list: the terminals go to the phone with their rooms and designed flows, and what is measured comes back beside them (P-3355)', async (assert) => {
    await D.ensure(['bearbeta', 'kontrollera', 'mobile', 'field', 'draw']); const list = D.require('data/air-flow-list'); const checklists = D.require('data/site-checklists'); const mobile = D.require('mobile/app'); const collect = D.require('data/field-collect'); const fieldForm = D.require('data/field-form'); const made = /** @type {string[]} */ ([]);
    const phone = document.createElement('div'); phone.style.cssText = 'position:fixed; left:0; top:0; width:360px; height:800px; z-index:9000; background:var(--dm-bg);'; let app = /** @type {any} */ (null); let form = /** @type {any} */ (null);
    // The phone's own styles, which this page does not load.
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('../src/mobile/mobile.css', location.href).href; await new Promise((resolve) => { css.onload = css.onerror = resolve; document.head.append(css); });
    // The bathroom's terminal has no name, and the bedroom's no flow.
    const text = await D.require('tests/fixtures/ventilated-rooms').make({ silent: true }).file.text(); assert.equal(text.split("'Baddon'").length, 2); const ds = await D.require('io/import').run(new File([text.replace("'Baddon'", '$')], 'don.ifc'), { format: 'model' }, null, 'Huset med don');
    const ctx = { shell: { log() {}, activate() {} }, store: { set() {}, get: () => ({}) }, ui: { toast: { show() {} } } }; const view = D.require('ui/kinds/site-checklist'); let card = view.create(ctx, ds); card.el.style.cssText = 'position:fixed; left:0; top:0; width:600px; z-index:9100;';
    try {
      const all = await list.terminalsOf(ds.id); assert.deepEqual(all.map((/** @type {any} */ x) => [x.name, x.room, x.flow]), [['Vardagsrumsdon', '101 Vardagsrum', 10], ['Sovrumsdon', '102 Sovrum', null], ['', '103 Bad', 15]]); assert.ok(all.every((/** @type {any} */ x) => x.storey));
      document.body.append(card.el); await card.refresh(); assert.ok(!card.el.querySelector('[data-airlist]'), 'nothing measured yet'); const formOf = list.formOf; let out = /** @type {any} */ (null); list.formOf = async (/** @type {any} */ a, /** @type {any} */ b) => (out = await formOf(a, b));
      try {
        press(card.el.querySelector('[data-airlist-tophone]')); const dialog = await until(() => document.querySelector('dialog[open] [data-airlist-phone]'), 'the dialog'); const says = /** @type {any} */ (dialog.querySelector('[data-airlist-leaves]')).textContent; assert.ok(says.includes(t('airlist.leaves', { n: 3 })) && says.includes(t('airlist.leaves.silent', { n: 1 })), says);
        press(Array.from(/** @type {any} */ (dialog.closest('dialog')).querySelectorAll('.dm-dialog-actions dm-button')).find((/** @type {any} */ b) => b.getAttribute('label') === t('field.review.go') || b.textContent.includes(t('field.review.go')))); await until(() => out, 'the form');
      } finally { list.formOf = formOf; }
      made.push(out.tableId); form = out.form; assert.deepEqual(form.checklist.elements.map((/** @type {any} */ e) => [e.name, e.room, e.flow]), [['Vardagsrumsdon', '101 Vardagsrum', 10], ['Sovrumsdon', '102 Sovrum', null], [t('airlist.unnamed'), '103 Bad', 15]]); card.el.remove();
      document.body.append(phone); app = await mobile.start(phone, { hash: '' }); const kept = await mobile.keep(out.pack.blob, out.pack.name, 'Datorn'); app.state.bundles = await mobile.listBundles(); await app.field.adopt(kept); await app.field.open((await mobile.listBundles()).find((/** @type {any} */ x) => x.kind === 'form' && x.form.id === form.id));
      const [living, bedroom, bath] = form.checklist.elements; const item = (/** @type {any} */ e) => until(() => phone.querySelector(`[data-site-element="${e.guid}"]`), 'the terminals'); const q = (/** @type {string} */ sel) => /** @type {any} */ (phone.querySelector(sel));
      const row = await item(bath); assert.ok(row.textContent.includes('103 Bad') && row.textContent.includes(bath.storey), 'without a name it is told by its room and storey: ' + row.textContent); assert.ok(q('.dm-m').textContent.includes(t('airlist.m.elements'))); row.click();
      await until(() => q('[data-airlist-card]'), 'the number'); assert.equal(q('[data-airlist-designed]').textContent, t('airlist.m.designed', { n: '15' })); assert.ok(!q('[data-site-status]') && !q('[data-site-question]'));
      const type = (/** @type {string} */ v) => { const i = q('[data-airlist-value]'); i.value = v; i.dispatchEvent(new Event('input')); press(q('[data-airlist-save]')); }; const rows = () => app.field.rows;
      for (const bad of ['', 'tolv', '-3']) { type(bad); await new Promise((r) => setTimeout(r, 30)); assert.ok(q('[data-airlist-value] .dm-field-error').textContent.includes(t('airlist.m.err')) && !rows().length, 'not a flow: ' + bad); app.render(); assert.deepEqual([q('[data-airlist-value]').value, q('[data-airlist-value]').error], [bad, t('airlist.m.err')], 'drawn anew, what is typed and what is wrong with it stand'); }
      type('12,5'); const said = await until(() => q('[data-airlist-kept]'), 'kept'); assert.ok(said.textContent.includes('-2') || said.textContent.includes('\u22122'), said.textContent); type('12'); await until(() => rows().length === 1 && rows()[0].values.uppmatt_ls === 12, 'measured again before it is sent, it gives way'); assert.deepEqual([rows()[0].values.skillnad_ls, rows()[0].values.rum, rows()[0].values.projekterat_ls], [-3, '103 Bad', 15]);
      app.back(); assert.ok((await item(bath)).textContent.includes(t('airlist.m.value', { n: '12' }))); (await item(bedroom)).click(); await until(() => q(`[data-site-open="${bedroom.guid}"]`), 'the bedroom'); assert.equal(q('[data-airlist-designed]').textContent, t('airlist.m.silent')); type('14'); await until(() => rows().length === 2, 'kept'); assert.ok(!q('[data-airlist-kept]') || !q('[data-airlist-kept]').textContent.includes(t('airlist.m.diff', { n: '' }).slice(0, 9)), 'no difference to nothing'); assert.equal(rows()[0].values.skillnad_ls, null);
      app.back(); (await item(living)).click(); await until(() => q(`[data-site-open="${living.guid}"]`), 'the living room'); type('10.4'); await until(() => rows().length === 3, 'kept');
      for (const x of await app.field.packages(app.field.rows)) await collect.apply(await collect.plan(await fieldForm.readPackage(new Blob([x.data]))));
      phone.hidden = true; phone.style.display = 'none'; assert.deepEqual([(await checklists.tablesOf(ds.id)).length, (await list.tablesOf(ds.id)).map((/** @type {any} */ x) => x.id)], [0, [out.tableId]], 'a table of its own, no answers to questions');
      card = view.create(ctx, ds); card.el.style.cssText = 'position:fixed; left:0; top:0; width:600px; z-index:9100;'; document.body.append(card.el); await card.refresh(); const c = (/** @type {string} */ sel) => /** @type {any} */ (card.el.querySelector(sel)); assert.ok(c('[data-airlist="3"]') && !c('[data-airlist-outside]') && !c('[data-site-summary]'), 'measured, and nothing judged: ' + card.el.textContent); c('[data-airlist-rows]').open = true;
      assert.ok(c(`[data-airlist-of="${bath.guid}"]`).textContent.includes('103 Bad') && c(`[data-airlist-of="${bath.guid}"]`).textContent.replaceAll('\u2212', '-').includes('-20 %') && c(`[data-airlist-of="${bedroom.guid}"]`).textContent.includes(t('airlist.row.silent', { measured: '14' })), c('[data-airlist-rows]').textContent);
      const give = (/** @type {string} */ sel, /** @type {string} */ v) => { const i = c(sel); i.value = v; i.dispatchEvent(new Event('change')); }; c('[data-airlist-limit]').open = true; c('[data-airlist-source] input').focus(); const drawn = c('[data-airlist-limit]'); give('[data-airlist-tolerance]', '10'); await until(() => c('[data-airlist-limit]') !== drawn && c('[data-airlist-tolerance]').value === '10' && !c('[data-airlist-outside]'), 'not without a source'); assert.ok(c('[data-airlist-limit]').open && c('[data-airlist-rows]').open && c('[data-airlist-source]').contains(document.activeElement), 'open as it was, and the next field has the focus'); give('[data-airlist-source]', 'Beskrivningen, QAE'); const judged = await until(() => c('[data-airlist-outside="1"]'), 'judged');
      assert.ok(judged.textContent.includes('Beskrivningen, QAE') && judged.textContent.includes(t('airlist.outside.unknown', { n: 1 }))); c('[data-airlist-rows]').open = true; assert.deepEqual(Array.from(card.el.querySelectorAll('[data-airlist-bad]'), (/** @type {any} */ x) => x.getAttribute('data-airlist-of')), [bath.guid]); assert.equal(card.state.error, '');
    } finally {
      card.el.remove(); for (const x of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (x).close();
      if (app) { if (form) { await idb.setSetting('mobile.field.rows.' + form.id, []); await idb.setSetting('mobile.field.draft.' + form.id, null); } app.destroy(); for (const x of await mobile.listBundles()) await mobile.removeBundle(x.id); }
      phone.remove(); css.remove(); await list.keepTolerance(ds.id, { percent: null, source: '' }); for (const id of made.concat(ds.id)) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 120000);
})();

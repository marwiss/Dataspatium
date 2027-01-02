// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of an element's status from the phone without a server (P-3335): the person's own list of statuses, the dialog that sends the
 * marked elements, the status given on the phone, and what each element is now in Kontrollera. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const idb = D.require('platform/storage/idb'); const datasets = D.require('data/datasets');
  const until = async (/** @type {() => any} */ fn, /** @type {string} */ label) => { const t0 = performance.now(); let v; while (!(v = await fn())) { if (performance.now() - t0 > 30000) throw new Error('timeout: ' + label); await new Promise((r) => setTimeout(r, 40)); } return v; };

  test('site status: a list of the person\'s own, and the last status of each element (P-3335)', async (assert) => {
    await D.ensure(['kontrollera']); const lists = D.require('data/site-checklists'); const before = await idb.getSetting('site.statuses', null);
    try {
      await lists.keepStatuses(''); assert.deepEqual((await lists.statusList()).map((x) => x.title), ['not_started', 'in_progress', 'installed', 'inspected', 'deviation'].map((c) => t('elstatus.code.' + c)), 'the app\'s words from the start');
      await lists.keepStatuses('Levererad\n\nMonterad \nMonterad'); assert.deepEqual(await lists.statusList(), [{ code: 'Levererad', title: 'Levererad' }, { code: 'Monterad', title: 'Monterad' }], 'one a line, once'); await lists.keepStatuses(' '); assert.equal((await lists.statusList()).length, 5, 'emptied, the app\'s are back');
      const row = (/** @type {string} */ globalid, /** @type {string} */ status, /** @type {string} */ insamlad) => ({ globalid, objekt: globalid, plan: 'Plan 1', status, insamlad }); assert.deepEqual(lists.latest([row('b', 'Monterad', '2027-01-02 10:00:00'), row('a', 'Levererad', '2027-01-01 08:00:00'), row('b', 'Levererad', '2027-01-01 09:00:00'), row('c', '', '2027-01-03 09:00:00')]).map((r) => [r.globalid, r.status]), [['a', 'Levererad'], ['b', 'Monterad']]);
    } finally { if (before) await idb.setSetting('site.statuses', before); else await idb.deleteSetting('site.statuses'); }
    return 'ok';
  });

  test('site status: the marked elements go to the phone with the person\'s own statuses, and come back to the model without a server (P-3335)', async (assert) => {
    await D.ensure(['bearbeta', 'kontrollera', 'mobile', 'field']); const lists = D.require('data/site-checklists'); const mobile = D.require('mobile/app'); const collect = D.require('data/field-collect'); const fieldForm = D.require('data/field-form'); const before = await idb.getSetting('site.statuses', null); const made = /** @type {string[]} */ ([]);
    const phone = document.createElement('div'); phone.style.cssText = 'position:fixed; left:0; top:0; width:360px; height:800px; z-index:9000; background:var(--dm-bg);'; let app = /** @type {any} */ (null); let form = /** @type {any} */ (null);
    // The phone's own styles, which this page does not load.
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = new URL('../src/mobile/mobile.css', location.href).href; await new Promise((resolve) => { css.onload = css.onerror = resolve; document.head.append(css); });
    const ds = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 3, spaces: true }), { format: 'model' }, null, 'Huset utan server'); const ctx = { shell: { log() {}, activate() {} }, store: { set() {}, get: () => ({}) }, ui: { toast: { show() {} } } };
    try {
      await lists.keepStatuses(''); const ids = (await (await datasets.ensureOpen(ds.id)).engine.exec("select id from data where upper(typ) like 'IFCWALL%' order by id limit 2"))[0].values.map((/** @type {any[]} */ r) => Number(r[0]));
      // One of them is of a class without questions: its status is asked all the same.
      await (await datasets.ensureOpen(ds.id)).engine.exec("update data set typ = 'IfcRailing' where id = ?", [ids[1]]);
      const view = D.require('ui/bearbeta/element-status'); assert.equal(await view.toPhone(ctx, ds, []), null, 'nothing marked'); const going = view.toPhone(ctx, ds, ids);
      const dialog = await until(() => { const x = document.querySelector('dialog[open] [data-site-phone]'); return x && x.querySelector('[data-site-leaves] p') ? x : null; }, 'the dialog'); const words = /** @type {any} */ (dialog.querySelector('[data-site-statuses]')); assert.ok(!words.hidden && words.value.includes(t('elstatus.code.installed')) && !dialog.querySelector('[data-site-askstatus]'), 'the own list, and no server\'s');
      words.value = 'Levererad\nMonterad'; words.dispatchEvent(new Event('input')); const go = /** @type {any} */ (Array.from(/** @type {any} */ (dialog.closest('dialog')).querySelectorAll('.dm-dialog-actions dm-button')).find((/** @type {any} */ b) => b.textContent.includes(t('field.review.go')) || b.getAttribute('label') === t('field.review.go'))); (go.querySelector('button') || go).click();
      const out = await going; made.push(out.tableId); form = out.form; assert.deepEqual([form.checklist.codes.map((/** @type {any} */ c) => c.code), form.checklist.elements.length], [['Levererad', 'Monterad'], 2]); assert.equal((await lists.statusList()).length, 2, 'the list is kept');
      document.body.append(phone); app = await mobile.start(phone, { hash: '' }); const kept = await mobile.keep(out.pack.blob, out.pack.name, 'Datorn'); app.state.bundles = await mobile.listBundles(); await app.field.adopt(kept); await app.field.open((await mobile.listBundles()).find((/** @type {any} */ x) => x.kind === 'form' && x.form.id === form.id));
      const first = form.checklist.elements.find((/** @type {any} */ e) => e.typ !== 'IfcRailing'); const railing = form.checklist.elements.find((/** @type {any} */ e) => e.typ === 'IfcRailing'); assert.ok(!form.checklist.lists.IfcRailing && form.checklist.lists[first.typ], 'one with questions and one without'); /** @type {any} */ (await until(() => phone.querySelector(`[data-site-element="${first.guid}"]`), 'the elements')).click(); const select = /** @type {any} */ (await until(() => phone.querySelector('[data-site-status]'), 'the status'));
      select.value = 'Monterad'; select.dispatchEvent(new Event('change'));
      await until(() => app.field.rows.some((/** @type {any} */ r) => r.values.status === 'Monterad'), 'the status kept'); assert.ok(phone.querySelector('[data-site-question]'), 'the questions beside it');
      app.back(); /** @type {any} */ (await until(() => phone.querySelector(`[data-site-element="${railing.guid}"]`), 'the list again')).click(); const only = /** @type {any} */ (await until(() => phone.querySelector(`[data-site-open="${railing.guid}"]`) && phone.querySelector('[data-site-status]'), 'the status alone')); assert.equal(phone.querySelectorAll('[data-site-question]').length, 0);
      only.value = 'Levererad'; only.dispatchEvent(new Event('change')); await until(() => app.field.rows.some((/** @type {any} */ r) => r.values.globalid === railing.guid && r.values.status === 'Levererad'), 'its status kept'); const items = await app.field.packages(app.field.rows); for (const item of items) await collect.apply(await collect.plan(await fieldForm.readPackage(new Blob([item.data]))));
      phone.hidden = true; phone.style.display = 'none'; const card = D.require('ui/kinds/site-checklist').create(ctx, ds); card.el.style.cssText = 'position:fixed; left:0; top:0; width:600px; z-index:9100;'; document.body.append(card.el);
      try {
        await card.refresh(); const now = /** @type {any} */ (card.el.querySelector('[data-site-now="2"]')); assert.ok(now && now.textContent.includes('Monterad 1') && now.textContent.includes('Levererad 1') && now.querySelector(`[data-site-now-of="${railing.guid}"]`) && now.querySelector(`[data-site-now-of="${first.guid}"]`), card.el.textContent); now.open = true;
        assert.ok(!card.el.querySelector('[data-site-status-send]'), 'no server to send it to'); assert.equal(card.state.error, '');
        // Only statuses have come: no line of answers with nothing in it, and the usual gap under the heading.
        assert.ok(!card.el.querySelector('[data-site-summary]') && card.el.querySelector('[data-site-answers]')); assert.ok(now.querySelector('ul').getBoundingClientRect().top - now.querySelector('summary').getBoundingClientRect().bottom >= 4, 'a gap');
      } finally { card.el.remove(); }
    } finally {
      if (app) { if (form) { await idb.setSetting('mobile.field.rows.' + form.id, []); await idb.setSetting('mobile.field.draft.' + form.id, null); } app.destroy(); for (const x of await mobile.listBundles()) await mobile.removeBundle(x.id); }
      phone.remove(); css.remove(); for (const id of made.concat(ds.id)) await datasets.remove(id).catch(() => {}); if (before) await idb.setSetting('site.statuses', before); else await idb.deleteSetting('site.statuses');
    }
    return 'ok';
  }, 120000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the check of an issue before it goes (data/issue-check) and the form with templates and the receiver's lists
 * (ui/bearbeta/issue-form): P-434, P-435. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const load = () => new Promise((resolve, reject) => D.ensure(['families', 'bearbeta'], () => resolve(null)).catch(reject));

  test('issue check: a template\'s fields and headings, and the values outside the receiver\'s lists', async (assert) => {
    await load();
    const check = D.require('data/issue-check');
    const defect = check.templateOf('defect');
    const skeleton = check.skeletonOf(defect);
    assert.deepEqual(check.emptyParts(defect, skeleton), ['requirement', 'found', 'fix'], 'nothing is written under the headings');
    const head = (p) => t('issues.part.' + p) + ':';
    const written = `${head('requirement')} EI 60\n\n${head('found')}\nEI 30\n\n${head('fix')} `;
    assert.deepEqual(check.emptyParts(defect, written), ['fix']);
    const ext = { topic_type: ['Avvikelse', 'Fråga'], topic_status: ['Öppen'], priority: [], topic_label: ['A', 'K'], users: null };
    const left = check.check({ title: '', description: written, fields: { topic_type: 'Clash', labels: ['A', 'VVS'] }, responsible: '', marked: 0 }, { template: defect, ext, offered: ['topic_type', 'responsible', 'due_date'] });
    assert.deepEqual(left.map((x) => [x.code, x.field || '', x.value || '']), [['title', '', ''], ['elements', '', ''], ['field', 'responsible', ''], ['field', 'due_date', ''], ['part', 'fix', ''], ['list', 'topic_type', 'Clash'], ['list', 'labels', 'VVS']],
      'a priority the project has no list of is not asked for');
    assert.ok(left.every((x) => check.wordsOf(x) && !/issues\./.test(check.wordsOf(x))), left.map(check.wordsOf).join(' '));
    assert.deepEqual(check.outsideAll([{ topic_status: 'Öppen' }, { topic_status: 'Stängd' }, { topic_status: 'Stängd' }], ext), [{ n: 2, field: 'topic_status', value: 'Stängd' }]);
    assert.deepEqual(check.check({ title: 'X', description: '', fields: { topic_type: 'Vad som helst' }, marked: 0 }, { offered: [] }), [], 'without a template and lists only the title is needed');
  });

  test('issue form: the button says what is left and keeps the text, and the receiver\'s BCF file gives the lists', async (assert) => {
    await load();
    const bcfXml = D.require('data/bcf-xml'); const issueForm = D.require('ui/bearbeta/issue-form'); const check = D.require('data/issue-check');
    const file = await bcfXml.write([{ topic: { guid: bcfXml.newGuid(), title: 'x', creation_date: '2026-12-01T08:00:00Z' }, comments: [], viewpoints: [], header: [] }], { projectName: 'Mottagaren', author: 'a', extensions: { topic_type: ['Kollision', 'Fråga'], topic_status: ['Ny'], topic_label: ['VVS'] } });
    const csv = await check.listsOf(new TextEncoder().encode('Namn;Typ\nA;B\n')).then(() => null, (err) => err); assert.ok(csv && csv.message === t('bcf.err.notzip'), 'a file that is no BCF is said to be none (G417)');
    const ext = await check.listsOf(new Uint8Array(await file.arrayBuffer()));
    assert.ok(ext && ext.topic_type.includes('Kollision'), JSON.stringify(ext));
    const form = issueForm.create({ ext: null, marked: 2 });
    const host = document.createElement('div'); host.append(...form.nodes); document.body.appendChild(host);
    const choose = (attr, value) => { const el = /** @type {any} */ (host.querySelector(`[${attr}]`)); const sel = el.querySelector('select') || el; sel.value = value; sel.dispatchEvent(new Event('change', { bubbles: true })); };
    try {
      assert.ok(!host.querySelector('[data-issue-field="topic_type"]'), 'a file without lists has no type to choose');
      assert.equal(form.check(), false); assert.ok(host.querySelector('[data-issue-left="title"]'), 'the title is asked for');
      const typed = form.title.querySelector('input'); typed.value = 'Kanal'; typed.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((resolve) => { setTimeout(resolve, 20); }); assert.ok(!host.querySelector('[data-issue-left="title"]'), 'and goes from the list as it is written (G416)'); form.title.value = '';
      // In a dialog the answer below the fold is brought into view by the press that gave it.
      const said = document.createElement('p'); said.setAttribute('role', 'alert'); const tall = document.createElement('div'); tall.style.height = '3000px'; const stood = document.createElement('p'); stood.className = 'dm-error'; stood.textContent = 'Ingen BCF-fil.'; const long = document.createElement('div'); long.append(stood, tall, said);
      const asked = D.require('ui/overlays').dialog.open({ title: 'Lång', body: long, actions: [{ label: 'Spara', value: true, primary: true, attrs: { 'data-long-save': '' }, check: () => { said.textContent = 'Skriv en rubrik.'; return false; } }] });
      const save = /** @type {any} */ (document.querySelector('dialog[open] [data-long-save]')); (save.querySelector('button') || save).click();
      const dlg = said.closest('dialog'); const seen = said.getBoundingClientRect(); assert.ok(dlg && seen.top >= dlg.getBoundingClientRect().top && seen.bottom <= window.innerHeight, 'in view: ' + seen.top);
      /** @type {any} */ (dlg).dispatchEvent(new Event('cancel', { cancelable: true })); await asked;
      choose('data-issue-template', 'clash');
      assert.equal(form.description.value, check.skeletonOf(check.templateOf('clash')), 'the headings');
      assert.equal(form.values().fields.topic_type, 'Clash');
      form.setReceiver({ name: 'mottagaren.bcf', ext });
      assert.equal(host.querySelector('[data-issue-receiver-name]').textContent, 'mottagaren.bcf');
      form.title.value = 'Kanal genom balk'; form.description.value = `${t('issues.part.what')}: kanal och balk\n${t('issues.part.proposal')}: sänk kanalen`;
      assert.equal(form.check(), false, 'the responsible party is left');
      assert.deepEqual(Array.from(host.querySelectorAll('[data-issue-left]')).map((x) => x.getAttribute('data-issue-left')), ['field']);
      choose('data-issue-field="responsible"', 'VVS'); assert.ok(!host.querySelector('[data-issue-left]'), 'and is no longer asked for once chosen (G416)');
      assert.equal(form.check(), true); assert.equal(form.description.value.includes('sänk kanalen'), true, 'what was typed is there');
    } finally { form.setReceiver(null); host.remove(); }
  });

  test('issue form: a template of one\'s own asks for its headings and fields, and the receiver\'s lists stay with the project', async (assert) => {
    await load();
    const templates = D.require('data/issue-templates'); const issueForm = D.require('ui/bearbeta/issue-form'); const check = D.require('data/issue-check');
    const project = '0TestProjectGuid000001'; const ext = { topic_type: ['Besiktning'], topic_status: ['Öppen'], other: ['x'] };
    const manager = D.require('ui/bearbeta/issue-templates').body(); document.body.appendChild(manager.el);
    const host = document.createElement('div'); document.body.appendChild(host);
    let made = null;
    try {
      await manager.ready;
      manager.edit({});
      assert.equal(await manager.save(), false, 'a template needs a name');
      const f = manager.form(); assert.ok(manager.el.querySelector('[data-own-error]')); f.name.value = 'Besiktning i prov'; f.name.dispatchEvent(new Event('input', { bubbles: true })); assert.ok(!manager.el.querySelector('[data-own-error]'), 'the name written, the word of it goes (G416)'); f.type.value = 'Besiktning'; f.headings.value = 'Anmärkning:\n\n <b>Plats</b> \nAnmärkning'; f.needs.due_date.checked = true;
      assert.equal(await manager.save(), true);
      made = (await templates.list()).find((x) => x.name === 'Besiktning i prov');
      assert.deepEqual([made.types, made.parts, made.needs, made.elements], [['Besiktning'], ['Anmärkning', '<b>Plats</b>'], ['due_date'], false]);
      let said = ''; try { await templates.save({ name: 'besiktning I PROV' }); } catch (e) { said = e.message; }
      assert.equal(said, t('issues.own.err.same', { name: 'besiktning I PROV' }), 'one of each name');
      await templates.keepReceiver(project, { name: 'kommunen.bcf', ext });
      const form = issueForm.create({ ext: null, marked: 0, project });
      host.append(...form.nodes); await form.ready;
      assert.equal(host.querySelector('[data-issue-receiver-name]').textContent, 'kommunen.bcf', 'the lists of the project are there');
      const pick = /** @type {any} */ (host.querySelector('[data-issue-template]')); pick.value = made.id; pick.dispatchEvent(new Event('change', { bubbles: true }));
      assert.equal(form.description.value, 'Anmärkning:\n\n<b>Plats</b>:\n', 'its own headings');
      form.title.value = 'Dörr';
      assert.equal(form.check(), false);
      assert.deepEqual(Array.from(host.querySelectorAll('[data-issue-left]')).map((x) => x.getAttribute('data-issue-left')).sort(), ['field', 'part', 'part']);
      assert.ok(!host.querySelector('b') && host.textContent.includes('<b>Plats</b>'), 'the words are text, never markup');
      assert.equal(form.values().fields.topic_type, 'Besiktning');
      const other = issueForm.create({ ext: null, marked: 0, project: '0TestProjectGuid000002' }); await other.ready;
      assert.equal(await issueForm.receiverFor('0TestProjectGuid000002'), null, 'another project has none');
      const kept = await issueForm.receiverFor(project);
      assert.ok(kept && !kept.ext.other && kept.ext.topic_type[0] === 'Besiktning', 'read again, only the lists the form uses');
      assert.equal(check.outsideAll([{ topic_type: 'Clash' }], kept.ext).length, 1);
    } finally { if (made) await templates.remove(made.id); await templates.keepReceiver(project, null); await issueForm.receiverFor('-'); manager.el.remove(); host.remove(); }
  });
})();

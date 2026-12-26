// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the commands for issues in the app (P-2841): one is made with elements of a model and a camera towards them, listed, changed
 * and commented on, the state before is a version, a file that comes again leaves what was changed here, and a status that says approved
 * is refused. The issues and the house are made up. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets'); const t = D.require('ui/i18n').t;
  commands.setStrict(true); const yes = { approve: async () => true };
  const NONE = { description: null, type: null, status: null, priority: null, assigned_to: null, due_date: null, labels: null, comment: null, model: null, elements: null, author: null };
  const run = async (assert, name, args) => { const got = await commands.run(name, args, yes); assert.ok(got.ok, name + ': ' + got.error); return got.result; };
  const refused = async (assert, name, args, text) => { const bad = await commands.run(name, args, yes); assert.ok(!bad.ok && bad.error === text, JSON.stringify([bad, text])); };

  test('commands-issues: an issue is made with elements, changed, commented on and put back, and a file that comes again leaves it', async (assert) => {
    const before = new Set((await datasets.list('all')).map((d) => d.id));
    try {
      const m = await D.require('io/import').run(new File([D.require('tests/fixtures/drawing-house').ifcText()], 'arendehuset.ifc'), { format: 'ifc' }, null, 'Ärendehuset');
      const { engine } = await datasets.ensureOpen(m.id); const [wall, door] = ['IFCWALL', 'IFCDOOR'].map((x) => x); const guidOf = async (typ) => String((await engine.exec('select guid from data where upper(typ) = ? limit 1', [typ]))[0].values[0][0]);
      const [w, d] = [await guidOf(wall), await guidOf(door)];
      const args = Object.assign({}, NONE, { dataset: null, name: null, title: 'Dörren saknar brandklass', priority: 'High', due_date: '2026-12-31', labels: 'brand, dörr', comment: 'Se ritningen', model: 'Ärendehuset', elements: [d] });
      const no = await commands.run('create_issue', args); assert.ok(!no.ok && no.refused, 'never without the person');
      const made = await run(assert, 'create_issue', args); const set = made.dataset; const one = made.issue;
      assert.deepEqual([set.name, set.issues, one.title, one.priority, one.status, one.labels, one.comments.map((c) => c.comment), one.elements], [`${t('issues.title')} Ärendehuset`, 1, args.title, 'High', 'Open', 'brand, dörr', ['Se ritningen'], [d]]); assert.ok(one.due_date.startsWith('2026-12-31'), one.due_date);
      const merge = D.require('data/bcf-merge'); const file = await merge.lastRead(set.id); const camera = file.viewpoints[0].perspective_camera; assert.ok(file.topics[0].guid === one.guid && camera && Math.abs(camera.camera_view_point.x) < 30, JSON.stringify(camera));
      const two = await run(assert, 'create_issue', Object.assign({}, NONE, { dataset: set.id, name: null, title: 'Fukt', model: 'Ärendehuset', elements: [w, d] }));
      assert.deepEqual([two.dataset.id, two.dataset.issues, two.issue.elements.slice().sort()], [set.id, 2, [w, d].sort()]);

      const next = await run(assert, 'change_issue', Object.assign({}, NONE, { dataset: set.id, issue: 'dörren saknar brandklass', title: null, status: 'Closed', priority: '', comment: 'Åtgärdat', model: m.id, elements: [w] }));
      assert.deepEqual(next.changed, [{ field: 'status', was: 'Open', now: 'Closed' }, { field: 'priority', was: 'High', now: null }]);
      assert.deepEqual([next.issue.status, next.issue.priority, next.issue.title, next.issue.comments.map((c) => c.comment), next.issue.elements.slice().sort()], ['Closed', null, args.title, ['Se ritningen', 'Åtgärdat'], [w, d].sort()]);
      const only = await run(assert, 'change_issue', Object.assign({}, NONE, { dataset: set.id, issue: one.guid, title: 'Dörren har fel brandklass' })); assert.deepEqual([only.changed.map((x) => x.field), only.issue.comments.length], [['title'], 2]);
      const all = await run(assert, 'list_issues', { dataset: null, issue: null, status: 'closed' }); assert.ok(all.issues.length === 1 && all.issues[0].guid === one.guid && all.datasets.some((x) => x.id === set.id && x.issues === 2), JSON.stringify(all));

      const about = async (elements) => (await run(assert, 'list_issues', { dataset: set.id, issue: null, status: null, elements })).issues.map((x) => x.guid).sort();
      assert.deepEqual([await about([d]), await about(['0Finns0inte00000000000']), await about([])], [[one.guid, two.issue.guid].sort(), [], []], 'the issues about these elements');

      // The file it was made of comes again: what was changed here stays, and nothing is doubled.
      const again = await merge.plan(await datasets.get(set.id), await merge.lastRead(set.id)); assert.ok(again.same.length === 2 && !again.comments.length, JSON.stringify(again.topics.map((x) => [x.state, x.fields, x.clashes])));
      const saved = (await run(assert, 'list_versions', { dataset: set.id })).versions; assert.equal(saved.length, 3, JSON.stringify(saved)); assert.equal(saved[0].label, t('commands.issue.before', { title: args.title }));
      await run(assert, 'restore_version', { dataset: set.id, version: saved[0].number }); assert.equal((await run(assert, 'list_issues', { dataset: set.id, issue: one.guid, status: null })).issues[0].title, args.title);

      const base = Object.assign({}, NONE, { dataset: set.id, issue: one.guid, title: null });
      await refused(assert, 'change_issue', base, t('commands.issue.err.nothing')); await refused(assert, 'change_issue', Object.assign({}, base, { due_date: 'snart' }), t('commands.issue.err.date', { value: 'snart' }));
      await refused(assert, 'change_issue', Object.assign({}, base, { status: 'Godkänd' }), t('commands.issue.err.approve', { value: 'Godkänd' })); await refused(assert, 'change_issue', Object.assign({}, base, { elements: [w] }), t('commands.issue.err.model'));
      await refused(assert, 'change_issue', Object.assign({}, base, { model: m.id, elements: ['0Finns0inte00000000000'] }), t('commands.issue.err.elements', { name: 'Ärendehuset', list: '0Finns0inte00000000000' }));
      await refused(assert, 'list_issues', { dataset: m.id, issue: null, status: null }, t('commands.issue.err.dataset', { name: 'Ärendehuset', list: (await datasets.list()).filter(merge.isTopics).map((x) => x.name).join(', ') }));
      const { approves } = D.require('data/approval-words'); assert.deepEqual(['Approved', 'Godkänt', 'Genehmigt', 'Ej godkänd', 'Not approved', 'Closed', 'Avvisad'].map(approves), [true, true, true, false, false, false, false]);
      return 'ok';
    } finally { for (const x of await datasets.list('all')) if (!before.has(x.id)) await datasets.remove(x.id).catch(() => {}); }
  }, 120000);
})();

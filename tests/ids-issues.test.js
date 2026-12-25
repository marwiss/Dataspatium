// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** The failures of an IDS check as issues, one per requirement, updated by the next check (P-988): the grouping, a server's topics, a BCF file and the button. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { house } = D.require('tests/house-fixture');
  const datasets = D.require('data/datasets');
  const t = D.t;
  const created = [];
  const mod = () => D.ensure(['kontrollera'], () => ({ issues: D.require('analysis/ids-issues'), send: D.require('ui/share/ids-send') }));
  const spec = (name, cls, req, min = 1) => `<specification name="${name}" ifcVersion="IFC4 IFC4X3_ADD2"><applicability minOccurs="${min}" maxOccurs="unbounded"><entity><name><simpleValue>${cls}</simpleValue></name></entity></applicability><requirements>${req}</requirements></specification>`;
  const attribute = (name, value) => `<attribute cardinality="required"><name><simpleValue>${name}</simpleValue></name>${value ? `<value><xs:restriction base="xs:string"><xs:pattern value="${value}"/></xs:restriction></value>` : ''}</attribute>`;
  const ids = (...specs) => new TextEncoder().encode(`<?xml version="1.0" encoding="UTF-8"?><ids xmlns="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema"><info><title>Krav</title></info><specifications>${specs.join('')}</specifications></ids>`);
  const KRAV = ids(spec('Vägg', 'IFCWALL', attribute('Name') + attribute('Tag', 'V[0-9]+')), spec('Pålar', 'IFCPILE', attribute('Name')));
  let ds = null;
  async function model() {
    if (!ds) { ds = await D.require('io/import').run(new File([house({}).text], 'idsarenden.ifc'), { format: 'model' }, null, 'IDS-ärenden'); created.push(ds.id); }
    return ds;
  }
  const check = async () => { const { id } = await model(); return (await D.ensure(['draw'], () => D.require('analysis/model'))).idsCheck(id, KRAV); };
  /** The check with every wall's tag filled in but the first `left`. */
  const mended = (out, left) => { let n = 0; return Object.assign({}, out, { rows: out.rows.map((r) => (/^Tag/.test(String(r[1])) && r[2] === 'underkänd' && ++n > left ? [r[0], r[1], 'godkänd', r[3], r[4], r[5], null] : r)),
    summary: Object.assign({}, out.summary, { specs: out.summary.specs.map((x) => (x.name === 'Vägg' ? Object.assign({}, x, { status: !left }) : x)) }) }); };
  /** A project's topics, as api/families/opencde answers for them. */
  function server() {
    const topics = new Map(); const comments = []; const views = [];
    return { topics, comments, views,
      oneTopic: async (_c, _p, guid) => topics.get(guid) || null,
      createTopic: async (_c, _p, body) => { const x = Object.assign({ creation_author: 'jag', authorization: {} }, body); topics.set(body.guid, x); return x; },
      updateTopic: async (_c, _p, guid, body) => { if ('guid' in body || 'creation_author' in body || 'authorization' in body) throw new Error('the server\'s own fields'); topics.set(guid, Object.assign({}, topics.get(guid), body)); return topics.get(guid); },
      createComment: async (_c, _p, guid, body) => { comments.push(Object.assign({ topic: guid }, body)); return body; },
      createViewpoint: async (_c, _p, topic, body) => { if (views.some((v) => v.guid === body.guid)) throw Object.assign(new Error('exists'), { status: 409 }); views.push(Object.assign({ topic }, body)); return body; },
      linkTopic: async () => null };
  }

  test('ids issues: one per requirement, a specification that found nothing by itself, and none for what is approved', async (assert) => {
    const { issues } = await mod(); const out = await check(); const { failed, met } = issues.groups(out);
    const tag = failed.find((g) => /^Tag/.test(g.req)); const none = failed.find((g) => g.spec === 'Pålar');
    assert.ok(failed.length === 2 && tag && tag.count > 1 && tag.rows.every((x) => x.guid && x.why), JSON.stringify(failed).slice(0, 600));
    assert.deepEqual([none.req, none.count, met.some((g) => /^Name/.test(g.req) && g.spec === 'Vägg'), met.some((g) => g.key === tag.key)], ['', 0, true, false]);
    assert.ok(tag.key.includes('V[0-9]+') && !tag.key.includes(t('ids.value.pattern', { p: '' }).trim()), 'no words of a language in the key: ' + tag.key);
    const approvals = D.require('data/approvals'); const defects = D.require('analysis/defects');
    const one = defects.ofResults({ ids: { at: '', failures: D.require('data/ifc-validation').failuresOf(out) } }, null)[0].findings[0];
    const less = issues.groups(out, new Map([[one.key, { value: one.value }]])).failed.find((g) => g.key === tag.key);
    assert.deepEqual([less.count, approvals.holds(one.value, one.value)], [tag.count - 1, true]);
    const [a, b] = await issues.issuesOf(await model(), [tag, none], { file: 'krav.ids' });
    assert.ok(a.title.includes('Vägg') && a.title.includes('Tag') && a.description.includes('krav.ids') && a.description.includes(tag.rows[0].guid) && a.viewpoint.components.selection.length === tag.count, a.description);
    assert.ok(b.description.includes(t('idsissues.none', { spec: 'Pålar' })) && b.viewpoint === null && !/idsissues\./.test(a.description + b.description), b.description);
    return `${tag.count} walls`;
  }, 180000);

  test('ids issues: the next check updates the topics on the server, leaves a text somebody else has changed, and says when a requirement is met', async (assert) => {
    const { issues } = await mod(); const m = await model(); const out = await check(); const cde = server(); const was = {};
    const round = async (table) => {
      const { failed, met } = issues.groups(table); const gone = [];
      for (const g of issues.metNow(was, met)) gone.push({ key: g.key, topic: await issues.topicOf(m, g.key) });
      return issues.sync(cde, {}, 'p', await issues.issuesOf(m, failed, { file: 'krav.ids' }), gone, was, { type: 'Issue', status: 'Open' });
    };
    assert.deepEqual(await round(out), { made: 2, updated: 0, same: 0, met: 0, closed: 0 });
    assert.deepEqual(await round(out), { made: 0, updated: 0, same: 2, met: 0, closed: 0 });
    assert.equal(cde.comments.length, 0, 'nothing said when nothing changed');
    const tag = Array.from(cde.topics.values()).find((x) => /Tag/.test(x.title)); const total = issues.groups(out).failed.find((g) => /^Tag/.test(g.req)).count;
    tag.topic_status = 'Closed';
    assert.deepEqual(await round(mended(out, 1)), { made: 0, updated: 1, same: 1, met: 0, closed: 1 });
    const now = cde.topics.get(tag.guid);
    assert.ok(cde.topics.size === 2 && now.description !== tag.description && now.description.includes(t('idsissues.count', { n: 1 })) && now.topic_status === 'Closed', now.description);
    assert.equal(cde.comments[0].comment, t('idsissues.comment', { n: 1, was: total }));
    assert.ok(cde.views.filter((v) => v.topic === tag.guid).length === 2 && cde.comments[0].viewpoint_guid === cde.views[cde.views.length - 1].guid, 'a view of those left');
    cde.topics.set(tag.guid, Object.assign({}, now, { description: 'Annas egna ord' }));
    assert.equal((await round(out)).updated, 1);
    assert.ok(cde.topics.get(tag.guid).description === 'Annas egna ord' && cde.comments[1].comment.includes('krav.ids'), 'ours in the comment');
    assert.equal((await round(mended(out, 0))).met, 1); assert.equal((await round(mended(out, 0))).met, 0, 'said once');
    assert.equal(cde.comments[cde.comments.length - 1].comment, t('idsissues.met'));
    assert.ok(!JSON.stringify(was).includes('Annas') && !JSON.stringify(was).includes('krav.ids'), 'sums only');
    // Another browser, that remembers nothing: known by its text, not made again.
    const other = {}; const { failed } = issues.groups(out);
    const list = (await issues.issuesOf(m, failed, { file: 'krav.ids' })).filter((x) => x.guids.topic !== tag.guid);
    assert.deepEqual(await issues.sync(cde, {}, 'p', list, [], other, {}), { made: 0, updated: 0, same: 1, met: 0, closed: 0 });
    return 'ok';
  }, 180000);

  test('ids issues: the button, the dialog and the review lead to a BCF file, and the next file has the same topics with what is met closed', async (assert) => {
    const { issues, send } = await mod(); const m = await model(); const out = await check(); const files = D.require('platform/files'); const real = files.download; const saved = []; const seen = [];
    const ctx = { shell: { log() {} }, ui: { button: D.require('ui/basic').button, toast: { show() {} }, dialog: { open: async (o) => { seen.push(o.body); return o.body.matches('[data-ids-issues-send-dialog]') ? 'file' : true; } } } };
    try {
      files.download = (blob) => { saved.push(blob); };
      const b = await send.button(ctx, m, out, 'krav.ids');
      assert.equal(b.getAttribute('data-ids-issues'), '2');
      const states = () => Array.from(seen.filter((x) => x.matches('[data-ids-issues-send-dialog]')).pop().querySelectorAll('[data-ids-issues-pick]')).map((x) => x.getAttribute('label').split(' · ').pop());
      const first = await send.open(ctx, m, out, 'krav.ids');
      assert.deepEqual([first.made, first.how, states()], [2, 'file', [t('idsissues.state.new'), t('idsissues.state.new')]]);
      const second = await send.open(ctx, m, mended(out, 0), 'krav.ids');
      assert.deepEqual([second.made, second.same, second.met, states()], [0, 1, 1, [t('idsissues.state.same')]]);
      const read = await Promise.all(saved.map(async (x) => D.require('data/bcf-xml').read(new Uint8Array(await x.arrayBuffer()))));
      const [one, two] = read.map((r) => new Map(r.topics.map((x) => [x.guid, x.topic_status])));
      assert.deepEqual([Array.from(one.values()), Array.from(two.keys()).sort(), Array.from(two.values()).sort()], [['Open', 'Open'], Array.from(one.keys()).sort(), ['Closed', 'Open']]);
      const invalid = await D.require('tests/bcf-schema-check').checkBlob(saved[1]);
      if (invalid) assert.deepEqual(invalid, [], 'valid BCF 3.0');
      const none = Object.assign({}, out, { rows: [], summary: { specs: [] } });
      assert.equal(await send.button(ctx, m, none, 'krav.ids'), null, 'nothing fails, nothing to make');
    } finally { files.download = real; await D.require('platform/storage/idb').deleteSetting(issues.KEY + m.id); }
    return 'ok';
  }, 180000);

  test('ids issues: in Kontrollera the check of an IDS file shows the button beside its table, which leads through the dialog to a BCF file, and says the next time that nothing is new (P-1070)', async (assert) => {
    const { issues } = await mod(); const m = await model(); const files = D.require('platform/files'); const real = files.download; const saved = []; const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    const until = async (fn, what, ms = 20000) => { const t0 = performance.now(); for (;;) { const v = fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + what); await new Promise((r) => { setTimeout(r, 50); }); } };
    const press = (el) => /** @type {HTMLElement} */ (el.querySelector('button') || el).click(); const inDialog = (sel, label) => { const body = document.querySelector('dialog[open] ' + sel); return body && Array.from(/** @type {any} */ (body.closest('dialog')).querySelectorAll('dm-button')).find((b) => b.textContent.trim() === label); };
    try {
      const own = await D.require('io/import').run(new File([KRAV], 'krav.ids'), { format: 'ids' }, null, 'Kraven'); created.push(own.id); await D.require('platform/storage/idb').deleteSetting(issues.KEY + m.id); files.download = (blob, name) => { saved.push([blob, name]); };
      history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await until(() => shell.store.get().datasets.some((d) => d.id === m.id), 'the model');
      shell.store.set({ selectedId: m.id, openModelTool: { datasetId: m.id, tool: 'ids', ids: own.id } }); shell.activate('kontrollera');
      const button = await until(() => root.querySelector('.dm-center [data-ids-issues]'), 'the button', 60000); assert.deepEqual([button.getAttribute('data-ids-issues'), button.textContent.trim(), /** @type {any} */ (button.querySelector('button')).getAttribute('data-tip')], ['2', t('idsissues.make'), t('idsissues.make.hint')]); assert.ok(!button.hasAttribute('disabled'));
      press(button); press(await until(() => inDialog('[data-ids-issues-send-dialog]', t('defects.send.file')), 'the dialog')); await until(() => { const go = inDialog('[data-review-issue]', t('review.continue')); if (go) press(go); return saved.length; }, 'the file');
      assert.ok(/IDS\.bcfzip$/.test(saved[0][1]), saved[0][1]); const read = await D.require('data/bcf-xml').read(new Uint8Array(await saved[0][0].arrayBuffer())); assert.equal(read.topics.length, 2);
      await until(() => !document.querySelector('dialog[open]'), 'the dialog closed'); press(root.querySelector('.dm-center [data-ids-issues]')); const again = await until(() => document.querySelector('dialog[open] [data-ids-issues-send-dialog]'), 'the dialog again');
      const said = Array.from(again.querySelectorAll('[data-ids-issues-pick]')).map((x) => x.getAttribute('label').split(' · ').pop()); assert.deepEqual(said, [t('idsissues.state.same'), t('idsissues.state.same')]); press(await until(() => inDialog('[data-ids-issues-send-dialog]', t('common.cancel')), 'Cancel')); await until(() => !document.querySelector('dialog[open]'), 'closed'); assert.equal(saved.length, 1);
    } finally { files.download = real; for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close(); history.replaceState(null, '', location.pathname + location.search); root.remove(); await D.require('platform/storage/idb').deleteSetting(issues.KEY + m.id); }
    return 'ok';
  }, 120000);

  test('ids issues: cleanup', async () => { for (const id of created) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();

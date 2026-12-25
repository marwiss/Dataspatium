// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the question about personal data the first time something is saved on a server (P-2410, B-357; data/server-privacy,
 * ui/share/review, ui/share/server-answer): nothing goes without an answer, the answer holds for one address with its port and for the
 * kinds there were, it can be changed in the review and where the server is set up, and other ways out ask as before. Nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const { t } = D.require('ui/base');
  const datasets = D.require('data/datasets');
  const connectors = D.require('api/connectors');
  const privacy = D.require('data/server-privacy');
  const review = D.require('ui/share/review');
  const shareScan = D.require('data/share-scan');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

  /** Two servers on one host with another port, a table with names, and the dialogs that open, answered by `answers` in turn. @param {(o: any) => Promise<any>} fn */
  async function withServers(fn) {
    const list = [['test-priv-a', 'https://prov-a.example:8443/cde'], ['test-priv-b', 'https://prov-a.example:9443/cde']]; const made = [];
    const table = async (/** @type {string[]} */ columns, /** @type {any[][]} */ rows) => { const ds = await datasets.create({ name: 'Medlemmar', columns: columns.map((name) => ({ name, type: 'text' })), rows }); made.push(ds); return ds; };
    const opened = /** @type {any[]} */ ([]); const answers = /** @type {Array<(spec: any) => any>} */ ([]);
    const ctx = { store: { get: () => ({ datasets: made, trash: [] }) }, shell: { log() {} }, ui: { dialog: { open: async (/** @type {any} */ spec) => { opened.push(spec); const f = answers.shift(); return f ? f(spec) : false; } } } };
    try {
      for (const [id, baseUrl] of list) { await connectors.save({ format: 'dataspatium-api/1', id, name: 'Server ' + id.slice(-1), baseUrl, auth: { type: 'none' }, endpoints: [], family: { type: 'opencde' } }); await privacy.forget(privacy.addressOf(baseUrl)); }
      return await fn({ a: list[0][0], b: list[1][0], origin: 'https://prov-a.example:8443', other: 'https://prov-a.example:9443', table, opened, answers, ctx });
    } finally {
      for (const [id, baseUrl] of list) { await privacy.forget(privacy.addressOf(baseUrl)); await connectors.remove(id); }
      for (const ds of made) await datasets.remove(ds.id);
      for (const el of document.querySelectorAll('.dm-toast')) el.remove();
    }
  }
  const choice = (/** @type {any} */ spec) => spec.body.querySelector('[data-review-server-choice]');
  const pick = (/** @type {any} */ sel, /** @type {string} */ v) => { sel.value = v; sel.dispatchEvent(new Event('change')); };
  const go = (/** @type {any} */ spec) => spec.actions[spec.actions.length - 1];
  const csv = async (/** @type {any} */ ds, /** @type {any} */ out) => (await shareScan.exportCopy(ds, 'csv', out.transform[ds.id] || {})).blob.text();

  test('server-privacy: nothing goes to a server without an answer, and the answer is remembered for its address with the port, never for another', async (assert) => withServers(async ({ a, b, origin, other, table, opened, answers, ctx }) => {
    const ds = await table(['Namn', 'Epost', 'Ort'], [['Anna Lind', 'anna@exempel.se', 'Byn'], ['Erik Berg', 'erik@exempel.se', 'Staden']]);
    // Without an answer the dialog does not go on, and says so; cancelled, nothing goes and nothing is remembered.
    answers.push((spec) => { assert.equal(choice(spec).value, '', 'no answer to begin with'); assert.equal(go(spec).check(), false); assert.ok(spec.body.querySelector('[role="alert"]').textContent.includes(t('review.server.missing'))); return false; });
    assert.equal(await review.review(ctx, [ds.id], { server: a }), null); assert.equal(await privacy.get(origin), null, 'nothing remembered');
    assert.equal(opened[0].body.querySelector('[data-review-server]').getAttribute('data-review-server'), 'first'); assert.ok(opened[0].body.textContent.includes('prov-a.example:8443'), 'the server with its port'); assert.equal(opened[0].body.querySelectorAll('[data-review-column]').length, 2, 'what is in it');
    // Kept: the names go, and the next time nothing is asked.
    answers.push((spec) => { pick(choice(spec), 'keep'); return go(spec).check(); });
    let out = await review.review(ctx, [ds.id], { server: a }); assert.ok((await csv(ds, out)).includes('Anna Lind'), 'kept'); assert.equal((await privacy.get(origin)).answer, 'keep');
    out = await review.review(ctx, [ds.id], { server: a }); assert.equal(opened.length, 2, 'not asked again'); assert.ok((await csv(ds, out)).includes('Anna Lind'));
    // The other port is another server, and is asked about.
    assert.equal(await review.review(ctx, [ds.id], { server: b }), null, 'cancelled there'); assert.equal(opened.length, 3, 'Behåll does not hold for another server'); assert.equal(choice(opened[2]).value, ''); assert.equal(await privacy.get(other), null);
    // So is the same source with another address.
    await connectors.save(Object.assign({}, await connectors.get(a), { baseUrl: 'https://annan.example/cde' }));
    assert.equal(await review.review(ctx, [ds.id], { server: a }), null); assert.equal(opened.length, 4, 'nor for the source at another address');
    return 'ok';
  }), 60000);

  test('server-privacy: codes instead of names go without a question the next time, and a kind of personal data not there before is asked about', async (assert) => withServers(async ({ a, origin, table, opened, answers, ctx }) => {
    const ds = await table(['Namn', 'Ort'], [['Anna Lind', 'Byn'], ['Erik Berg', 'Staden']]);
    answers.push((spec) => { pick(choice(spec), 'replace'); return go(spec).check(); });
    await review.review(ctx, [ds.id], { server: a });
    const text = await csv(ds, await review.review(ctx, [ds.id], { server: a })); assert.equal(opened.length, 1, 'answered once'); assert.ok(!/Anna|Erik/.test(text) && text.includes('Staden'), text);
    const more = await table(['Namn', 'Epost'], [['Anna Lind', 'anna@exempel.se'], ['Erik Berg', 'erik@exempel.se']]);
    answers.push((spec) => {
      const el = spec.body.querySelector('[data-review-server]'); assert.equal(el.getAttribute('data-review-server'), 'again'); assert.ok(el.textContent.includes('Epost'), 'the new kind is named: ' + el.textContent); assert.equal(go(spec).check(), false, 'and wants an answer');
      // The names stay on codes as answered; the addresses are chosen about by hand.
      assert.equal(spec.body.querySelector('[data-review-column="Namn"]').value, 'hash'); pick(spec.body.querySelector('[data-review-column="Epost"]'), 'keep'); assert.equal(choice(spec).value, 'own'); return go(spec).check();
    });
    const second = await csv(more, await review.review(ctx, [more.id], { server: a })); assert.ok(!second.includes('Anna Lind') && second.includes('anna@exempel.se'), second);
    const kept = await privacy.get(origin); assert.equal(kept.answer, 'own'); assert.deepEqual([kept.kinds['column.person'], kept.kinds['column.email']], ['replace', 'keep']);
    const third = await csv(more, await review.review(ctx, [more.id], { server: a })); assert.equal(opened.length, 2); assert.ok(!third.includes('Anna Lind') && third.includes('anna@exempel.se'), 'the same for each kind the next time');
    return 'ok';
  }), 60000);

  test('server-privacy: the answer is changed in the review and where the server is set up, and a sensitive dataset is shown all the same', async (assert) => withServers(async ({ a, origin, table, opened, answers, ctx }) => {
    const ds = await table(['Namn'], [['Anna Lind'], ['Erik Berg']]);
    answers.push((spec) => { pick(choice(spec), 'keep'); return go(spec).check(); }); await review.review(ctx, [ds.id], { server: a });
    ds.sensitivity = 'sensitive';
    answers.push((spec) => { assert.equal(spec.body.querySelector('[data-review-server]').getAttribute('data-review-server'), 'known'); assert.equal(choice(spec).value, 'keep'); pick(choice(spec), 'replace'); return go(spec).check(); });
    assert.ok(!(await csv(ds, await review.review(ctx, [ds.id], { server: a }))).includes('Anna')); assert.equal((await privacy.get(origin)).answer, 'replace', 'changed in the review'); delete ds.sensitivity;
    // Used without a question it is said, with the way to change it: the press opens the answer for that server (P-2123).
    const count = opened.length; await review.review(ctx, [ds.id], { server: a }); assert.equal(opened.length, count);
    const said = Array.from(document.querySelectorAll('.dm-toast')).filter((x) => x.textContent.includes(t('review.server.used.replace', { server: 'Server a (prov-a.example:8443)' }))).pop(); assert.ok(said, 'said: ' + Array.from(document.querySelectorAll('.dm-toast'), (x) => x.textContent).join(' | '));
    const change = Array.from(said.querySelectorAll('dm-button')).find((x) => x.textContent.includes(t('review.server.change'))); /** @type {any} */ (change.querySelector('button') || change).click();
    for (const end = Date.now() + 5000; ;) { const s = /** @type {any} */ (document.querySelector('dialog[open] [data-server-answer="replace"] [data-server-answer-choice]')); if (s) { assert.equal(s.value, 'replace'); break; } if (Date.now() > end) throw new Error('timed out: the answer in its dialog'); await wait(20); }
    for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
    const row = D.require('ui/share/server-answer').row(a); document.body.appendChild(row);
    try {
      const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { for (const end = Date.now() + 5000; ;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error('timed out: ' + what); await wait(20); } };
      const sel = await until(() => row.querySelector('[data-server-answer-choice]'), 'the answer'); assert.equal(sel.value, 'replace'); pick(sel, 'keep'); await until(async () => (await privacy.get(origin)).answer === 'keep', 'changed');
      // What was taken out before is asked about once before it goes, as for any recipient; nothing of it is remembered here, so it goes.
      assert.ok((await csv(ds, await review.review(ctx, [ds.id], { server: a }))).includes('Anna Lind')); assert.equal(opened.length, 2, 'no question');
      await until(() => row.getAttribute('data-server-answer') === 'keep', 'drawn anew'); pick(row.querySelector('[data-server-answer-choice]'), 'ask'); await until(() => row.getAttribute('data-server-answer') === 'ask', 'asked again the next time'); assert.equal(await privacy.get(origin), null);
      assert.equal(await review.review(ctx, [ds.id], { server: a }), null); assert.equal(opened.length, 3, 'the question again');
    } finally { row.remove(); }
    return 'ok';
  }), 60000);

  test('server-privacy: a package, e-mail and GitHub ask as before, whatever is answered for a server', async (assert) => withServers(async ({ a, table, opened, ctx }) => {
    const ds = await table(['Namn'], [['Anna Lind'], ['Erik Berg']]); await privacy.keep(privacy.addressOf('https://prov-a.example:8443/x'), 'keep', { 'column.person': 'keep' });
    assert.ok((await review.review(ctx, [ds.id], { server: a })).transform && opened.length === 0, 'the server is answered for');
    for (const to of [{ kind: 'bundle' }, { kind: 'menu' }, { kind: 'github:x/y' }]) { const n = opened.length; assert.equal(await review.review(ctx, [ds.id], { to }), null); assert.equal(opened.length, n + 1, to.kind); assert.ok(!opened[n].body.querySelector('[data-review-server]')); assert.equal(opened[n].body.querySelector('[data-review-column]').value, 'hash', 'on codes'); }
    // An original that cannot be changed: kept as answered for the server, a warning for GitHub.
    assert.equal(await review.warn(ctx, [ds.id], { server: a }), true); const n = opened.length; assert.equal(await review.warn(ctx, [ds.id]), false); assert.equal(opened.length, n + 1);
    assert.equal(privacy.addressOf('http://127.0.0.1:8080/a/b'), 'http://127.0.0.1:8080'); assert.equal(privacy.addressOf('file:///x'), ''); assert.equal(privacy.addressOf(''), '');
    return 'ok';
  }), 60000);
})();

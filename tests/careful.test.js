// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Every question whose yes hands something out, or lets an AI or a program on, starts on its no (P-2913): each question of the list in
 * ui/careful is opened as the app opens it, and its no is pressed where the focus stands. A question that is not in the list, or not
 * opened here, is refused by tools/check_careful.py. Made-up data, nothing on the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const overlays = D.require('ui/overlays'); const careful = D.require('ui/careful'); const datasets = D.require('data/datasets');
  const wait = (/** @type {number} */ ms) => new Promise((r) => { setTimeout(r, ms); });
  async function waitFor(/** @type {() => any} */ fn, /** @type {number} */ ms, /** @type {string} */ what) { for (const until = performance.now() + ms; ;) { const v = await fn(); if (v) return v; if (performance.now() > until) throw new Error('timeout waiting for ' + what); await wait(30); } }
  const dialogOf = (/** @type {string} */ name) => /** @type {any} */ (document.querySelector(`dialog[open][data-careful="${name}"]`));
  const ui = Object.assign({}, overlays, { button: D.require('ui/basic').button });
  const PERSON = 'Ring 070-123 45 67 eller skriv till anna.andersson@example.org'; const image = { mime_type: 'image/gif', base64: 'R0lGODlhAQABAAAAACwAAAAAAQABAAA=', width: 1, height: 1 };

  /** How the questions with a body of their own are opened; `s` holds a table with personal data, a sensitive one and the shell's context. @type {Record<string, (s: any) => any>} */
  const OPEN = {
    approve: () => D.require('ui/approve').approve({ name: 'run_python' }, { code: 'print(1)' }, { source: 'bridge' }),
    picture: () => D.require('ui/picture-ask').ask({ image, shows: 'Fasaden', photo: true, to: 'Prov', datasets: ['Fasad'], lasts: false }),
    consent: () => D.require('ui/consent-dialog').ask({ log() {} }, 'api', { host: 'data.example.org', url: 'https://data.example.org/x', perHost: true }),
    'relay.client': async () => { await D.ensure(['relay']); return D.require('ui/settings/relay').askClient({ name: 'Claude', server: 'Prov' }); },
    'bridge.sql': () => D.require('ui/api/bridge-view').askSql('Prov', 'DELETE FROM t'),
    'ngp.send': () => D.require('ui/share/ngp-dialog').askSend(ui, { host: 'example.org', name: 'Plan', code: '0000', size: 2048, files: [{ file: { name: 'a.pdf' } }], links: [{ name: 'b', href: 'https://example.org/b' }] }),
    publish: () => D.require('ui/kinds/insight-cards').askPublish(ui, { name: 'Plan', version: '2', host: 'example.org' }, true),
    'devices.incoming': () => D.require('ui/share/devices').askIncoming(ui, { peerInfo: { name: 'Telefon' }, code: '12 34' }, [{ name: 'a.jpg', size: 10 }]),
    'mobile.incoming': () => mobile().onOffer.call({}, { peerInfo: { name: 'Dator' }, code: '12 34' }, { items: [{ name: 'a.jpg', size: 10 }], accept() { throw new Error('taken in'); }, reject() {} }),
    'mobile.send': () => mobile().sendStored.call({ state: { bundles: [{ id: 'a', kind: 'bundle', name: 'Paket', size: 10 }] }, sendItems() { throw new Error('sent'); } }),
    'defects.send': (s) => D.require('ui/share/defect-send').ask(s.ctx, null, { title: 'Prov', help: 'Prov', rows: [{ key: 'a', label: 'En brist', on: true }], mark: 'prov' }),
    'review.issue': (s) => review().issue(s.ctx, { texts: { title: PERSON }, server: 'Prov', project: 'Prov', snapshot: true }),
    'review.copy': (s) => review().review(s.ctx, [s.table.id], { to: { kind: 'site' }, open: true }),
    'review.back': async (s) => {
      const to = { kind: 'server', connectorId: 'c1', documentId: 'd1' }; const first = review().review(s.ctx, [s.table.id], { to, versionOf: [s.table.id] });
      const d1 = await waitFor(() => dialogOf('review.copy'), 8000, 'the first version'); d1.querySelector('.dm-dialog-actions dm-button:last-child button').click(); await (await first).remember(to, 1);
      const second = review().review(s.ctx, [s.table.id], { to, versionOf: [s.table.id] }); const d2 = await waitFor(() => dialogOf('review.copy'), 8000, 'the second');
      for (const x of d2.querySelectorAll('.dm-dialog-body dm-select')) if ((x.options || []).some((/** @type {any} */ o) => o.value === 'keep')) { x.value = 'keep'; x.dispatchEvent(new Event('change', { bubbles: true })); }
      d2.querySelector('.dm-dialog-actions dm-button:last-child button').click(); return second;
    },
    'review.warn': (s) => review().warn(s.ctx, [s.table.id]),
    'review.material': (s) => review().material(s.ctx, { pictures: 2, places: 1, server: 'Prov', project: 'Prov' }),
    'review.changes': (s) => review().changeSet(s.ctx, { changes: [{ op: 'set', new: PERSON }], server: 'Prov', project: 'Prov' }),
    'review.steps': (s) => review().steps(s.ctx, { ops: [{ tool: 'set_attributes', items: [{ id: 'new-1', name: PERSON }] }], datasetId: 'x', connectorId: 'x', documentId: 'x', server: 'Prov' }),
    'review.points': (s) => review().points(s.ctx, { points: [{ guid: '1', who: 'Anna Andersson', title: PERSON }], server: 'Prov' }),
    'review.entries': (s) => review().entries(s.ctx, [{ kind: 'query', name: 'Fråga', content: { sql: '-- ' + PERSON } }], { author: 'Anna Andersson', name: 'Prov' }),
    'review.handover': async (s) => {
      await D.ensure(['docgen']); const texts = D.require('data/handover-texts'); const was = texts.scan; texts.scan = async () => ({ texts: 1, people: ['Anna Andersson'], unsure: [], parties: [] });
      const going = review().handover(s.ctx, { name: 'Modellbeskrivning', context: 'model', body: '' }, s.table.id); await waitFor(() => dialogOf('review.handover'), 8000, 'review.handover').finally(() => { texts.scan = was; }); return going;
    },
    'review.ifcx': (s) => review().ifcxChanges(s.ctx, { changes: [{ version: 1, message: PERSON, texts: [PERSON] }], server: 'Prov' }),
  };
  const review = () => D.require('ui/share/review'); const mobile = () => D.require('mobile/app').Mobile.prototype;

  test('careful: every question that hands something out or lets an AI on is opened, and starts on its no (P-2913)', async (assert) => {
    await D.ensure(['flows', 'assistant', 'sources', 'ngp', 'cards', 'dela', 'kontrollera', 'share', 'mobile'], () => null); const table = await datasets.create({ name: 'Kontakter', columns: [{ name: 'epost', type: 'text' }], rows: [['anna.andersson@example.org'], ['bo.berg@example.org']] });
    const s = { table, ctx: { store: { get: () => ({ datasets: [table], trash: [] }) }, ui, shell: { log() {} } } }; const opened = [];
    try {
      const names = Object.keys(careful.QUESTIONS); assert.deepEqual(names.filter((k) => !!careful.QUESTIONS[k].at !== !!OPEN[k]), [], 'each has its way in here'); assert.deepEqual(Object.keys(OPEN).filter((k) => !careful.has(k)), []);
      for (const name of names) {
        const q = careful.QUESTIONS[name]; for (const key of [q.text, q.yes, q.title]) if (key) assert.ok(D.require('ui/i18n').has(key), name + ': ' + key);
        const going = Promise.resolve(OPEN[name] ? OPEN[name](s) : overlays.dialog.confirm(.../** @type {[string, any]} */ (careful.of(name, q.text ? q.like || {} : 'Prov')))); let out = /** @type {any} */ (null); let failed = ''; const done = going.then((v) => { out = v; }, (err) => { failed = String((err && err.message) || err); });
        const dlg = await waitFor(() => dialogOf(name) || failed, 15000, name); assert.ok(dlg.querySelector, name + ': ' + failed); await wait(20);
        const buttons = Array.from(dlg.querySelectorAll('.dm-dialog-actions dm-button')); const at = document.activeElement; const no = at && at.closest('dm-button'); const yes = buttons[buttons.length - 1];
        assert.ok(no && buttons.includes(no) && no !== yes && no.getAttribute('variant') !== 'primary' && /^(primary|danger)$/.test(yes.getAttribute('variant') || ''), `${name}: starts on ${at ? at.outerHTML.slice(0, 160) : 'nothing'}`);
        assert.ok([t('common.cancel'), t('consent.deny'), t('devices.incoming.reject'), t('mobile.incoming.reject')].includes(no.getAttribute('label') || no.textContent.trim()), name + ': ' + no.textContent);
        /** @type {HTMLElement} */ (at).click(); await done; assert.equal(failed, '', name); assert.ok(!dlg.isConnected, name + ' is closed'); assert.ok(!out || out.allow === false, `${name}: the no answers ${JSON.stringify(out)}`); opened.push(name);
      }
      assert.equal(opened.length, names.length);
    } finally { for (const d of document.querySelectorAll('dialog[open]')) /** @type {any} */ (d).close(); await datasets.remove(table.id, { permanent: true }).catch(() => {}); }
    let refused = ''; try { overlays.dialog.confirm('Prov', { careful: 'nothing-of-the-sort' }).catch((/** @type {any} */ err) => { refused = err.message; }); await wait(20); } catch (err) { refused = String(/** @type {any} */ (err).message); }
    assert.ok(refused.includes('nothing-of-the-sort'), 'a name that is not in the list opens nothing'); return opened.length + ' questions';
  }, 120000);
})();

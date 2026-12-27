// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the committee's review of a permit model (PLAN 28.8, L4): an application package (data/permit-package) imported in Inhämta
 * becomes a model dataset with the package's checks (io/importers/permit-package), a file changed after the package was made is told,
 * and the card *Granska lovmodellen* shows the checks, compares with the last submission and keeps the decision with its case number in
 * the dataset, marking the steps of the process guide's committee review.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  const REPORT = { ready: true, missing: 0, ids: [{ name: 'Fastigheten', status: 'pass', failed: 0, examples: [] }], schema: { errors: 0, warnings: 0, examples: [] }, georef: null, place: { georeferenced: true, basis: 'detaljplan', plan: 'Provplanen', land: 'Provbyn 1:1' } };

  test('permit review: a package becomes a model with its checks, and a changed file is told', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const importer = D.require('io/import');
    const datasets = D.require('data/datasets');
    const zip = D.require('platform/storage/zip');
    const pkg = await D.ensure(['kontrollera'], () => D.require('data/permit-package'));
    const bytes = new TextEncoder().encode(fixtures.ifcText({ walls: 2 }));
    const built = await pkg.build({ model: { name: 'lovhuset.ifc', bytes }, drawings: null, report: REPORT, facts: { model: 'Lovhuset', date: '2026-12-06' } });
    const made = [];
    try {
      const file = new File([built.blob], built.name);
      assert.ok(await D.require('io/importers/permit-package').sniff(file), 'known by its table of contents');
      const meta = await importer.run(file, {}, null, 'Lovhuset inlämnat');
      made.push(meta.id);
      const ds = await datasets.get(meta.id);
      assert.equal(ds.kind, 'model');
      const p = ds.source.permit;
      assert.ok(p && p.format === 'dataspatium-permit-package/1' && p.ok === true && p.ready === true && p.kind === 'permit', JSON.stringify(p));
      assert.equal(p.files.length, 2, 'the model and the report');
      const kept = await D.require('data/dataset-files').list(meta.id, 'bilaga');
      assert.deepEqual(kept.map((f) => f.name), [built.files[1].path], 'the report kept beside the model');
      assert.ok(await D.require('data/model').original(meta.id), 'the model is the original');
      // The report changed after the package was made, and a file nobody listed.
      const entries = await zip.readZip(new Uint8Array(await built.blob.arrayBuffer()));
      entries[built.files[1].path] = new TextEncoder().encode('Ändrad rapport');
      entries['Bilaga.txt'] = new TextEncoder().encode('Inte förtecknad');
      const changed = await zip.createZip(entries);
      const meta2 = await importer.run(new File([changed], 'andra.zip'), {}, null, 'Lovhuset ändrat');
      made.push(meta2.id);
      const p2 = (await datasets.get(meta2.id)).source.permit;
      assert.equal(p2.ok, false);
      assert.ok(p2.files.find((f) => f.path === built.files[1].path && !f.ok && !f.missing), 'the changed report');
      assert.deepEqual(p2.extra, ['Bilaga.txt'], 'the file nobody listed');
      // A broken line in the table of contents is a file that is missing, and one named twice is read once.
      const indexName = Object.keys(entries).find((n) => /\.json$/.test(n)); const index = JSON.parse(new TextDecoder().decode(entries[indexName])); const was = entries[indexName];
      index.files = index.files.concat([null, { path: '__proto__' }, index.files[0]]); entries[indexName] = new TextEncoder().encode(JSON.stringify(index));
      const odd = await D.require('io/importers/permit-package').read(new File([await zip.createZip(entries)], 'tredje.zip')); entries[indexName] = was;
      assert.deepEqual(odd.checks.map((c) => !!c.missing), [false, false, true, true, false]); assert.equal(odd.ok, false);
      // A ZIP without the table of contents is no package.
      delete entries[Object.keys(entries).find((n) => /\.json$/.test(n))];
      assert.ok(!(await D.require('io/importers/permit-package').sniff(new File([await zip.createZip(entries)], 'x.zip'))), 'no package');
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  });

  test('permit review: the card shows the checks, compares with the last submission and keeps the decision', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const importer = D.require('io/import');
    const datasets = D.require('data/datasets');
    const idb = D.require('platform/storage/idb');
    const pkg = await D.ensure(['kontrollera'], () => D.require('data/permit-package'));
    const packageOf = async (walls) => {
      const got = await pkg.build({ model: { name: 'lovhuset.ifc', bytes: new TextEncoder().encode(fixtures.ifcText({ walls })) }, drawings: null, report: REPORT, facts: { model: 'Lovhuset', date: '2026-12-06' } });
      return new File([got.blob], got.name);
    };
    const made = [];
    let el = null;
    try {
      const first = await importer.run(await packageOf(2), {}, null, 'Lovhuset första');
      made.push(first.id);
      await wait(20);
      const second = await importer.run(await packageOf(2), {}, null, 'Lovhuset komplettering');
      made.push(second.id);
      const downloads = [];
      const ctx = { ui: { button: D.require('ui/basic').button }, services: { files: { download: (blob, name) => downloads.push(name), safeName: (s, ext) => s + '.' + ext } } };
      const mod = await D.ensure(['kontrollera'], () => D.require('ui/kinds/permit-review-card'));
      assert.equal(mod.card(ctx, { id: 'x', kind: 'model', source: { kind: 'file' } }), null, 'no card for a model that did not come as a package');
      // The applicant's report: not ready, or not there (G517).
      const said = (files) => mod.card(ctx, { id: 'x', kind: 'model', source: { permit: { format: 'dataspatium-permit-package/1', kind: 'permit', ready: false, ok: true, files } } }).querySelector('[data-permit-review-ready]').textContent;
      const file = (path) => ({ path, ok: true, missing: false }); assert.deepEqual([said([file('Modell/hus.ifc'), file('Redo för bygglov hus.txt')]), said([file('Modell/hus.ifc')])], [D.t('permitreview.ready.no'), D.t('permitreview.ready.none')]);
      el = mod.card(ctx, await datasets.get(second.id));
      document.body.appendChild(el);
      // Written before the card has read its files: it stays, in the same field (P-622).
      const early = /** @type {any} */ (el.querySelector('[data-permit-review-note]'));
      early.value = 'Skrivet medan kortet läser';
      assert.ok((await waitFor(() => el.querySelector('[data-permit-review-lacks="drawings"]'), 5000, 'what it lacks')).textContent.startsWith(D.require('ui/i18n').t('permitreview.lacks.drawings')), 'it came without drawings (P-1226)');
      assert.equal((await waitFor(() => el.querySelector('[data-permit-review-files]'), 5000, 'whether it was tried here')).getAttribute('data-permit-review-files'), 'ok');
      assert.equal(el.querySelector('[data-permit-review-ready]').getAttribute('data-permit-review-ready'), 'true');
      // Ready and the facts are what the sender wrote, whatever the package says of itself (P-3232).
      const own = el.querySelector('[data-permit-review-own]'); assert.ok(own && own.textContent === D.t('permitreview.own') && el.querySelector('[data-permit-review-ready]').nextElementSibling === own, 'the sender\'s own statements, said beside them');
      const attachment = /** @type {any} */ (await waitFor(() => el.querySelector('[data-permit-review-attachment] button'), 5000, 'the report to save'));
      assert.ok(el.querySelector('[data-permit-review-note]') === early && early.value === 'Skrivet medan kortet läser', 'the note survives the reading');
      attachment.click();
      await waitFor(() => downloads.length, 3000, 'the download');
      const against = /** @type {any} */ (await waitFor(() => el.querySelector('[data-permit-review-against]'), 5000, 'the last submission'));
      against.value = first.id; against.dispatchEvent(new Event('change', { bubbles: true }));
      /** @type {any} */ (el.querySelector('[data-permit-review-compare] button')).click();
      const changes = await waitFor(() => el.querySelector('[data-permit-review-changes]'), 60000, 'the comparison');
      assert.equal(changes.getAttribute('data-permit-review-changes'), '0,0,0', 'the same model: ' + el.textContent);
      // Stopped (P-2126): the card is as it was before.
      /** @type {any} */ (el.querySelector('[data-permit-review-compare] button')).click(); assert.equal(el.querySelector('[data-compare-phase]').textContent, D.t('compare.reading')); assert.ok(!el.querySelector('[data-permit-review-changes]'));
      /** @type {any} */ (el.querySelector('[data-compare-stop] button')).click(); await waitFor(() => !el.querySelector('[data-compare-phase]'), 30000, 'the stop');
      assert.ok(!el.querySelector('[data-permit-review-error]') && el.querySelector('[data-permit-review-changes="0,0,0"]'), 'the answer from before');
      const caseNumber = /** @type {any} */ (el.querySelector('[data-permit-review-case]'));
      // Without a case number it is asked for, and nothing is saved until the person says so (G518).
      /** @type {any} */ (el.querySelector('[data-permit-review-decide] button')).click();
      const ask = await waitFor(() => el.querySelector('[data-permit-review-nocase]'), 3000, 'the number is asked for');
      assert.ok(!(await datasets.get(second.id)).source.permit.decision && !el.querySelector('[data-permit-review-decided]'), 'nothing saved yet');
      /** @type {any} */ (ask.querySelector('[data-permit-review-nocase-save] button')).click();
      const without = await waitFor(() => el.querySelector('[data-permit-review-decided="komplettering"]'), 5000, 'saved without one');
      assert.ok(without.textContent.includes(D.t('permitreview.decided.nocase')) && !el.querySelector('[data-permit-review-nocase]'), without.textContent);
      caseNumber.value = 'BN 2026-123';
      const outcome = /** @type {any} */ (el.querySelector('[data-permit-review-outcome]'));
      outcome.value = 'beviljat';
      /** @type {any} */ (el.querySelector('[data-permit-review-decide] button')).click();
      await waitFor(() => el.querySelector('[data-permit-review-decided="beviljat"]'), 5000, 'the decision');
      assert.ok(el.querySelector('[data-permit-review-next]'), 'what comes after the permit');
      const kept = (await datasets.get(second.id)).source.permit;
      assert.ok(kept.decision.caseNumber === 'BN 2026-123' && kept.decision.outcome === 'beviljat' && kept.decision.note === 'Skrivet medan kortet läser' && kept.ok === true, JSON.stringify(kept.decision));
      const marks = await D.require('data/process-guide').marks(second.id);
      assert.ok(marks.receive && marks.receive.ok === true && marks.changes && marks.decision && marks.decision.ok === true, JSON.stringify(marks));
      const p = await D.require('data/process-guide').progress(second.id, 'lovgranskning');
      assert.equal(p.done, 3, 'three of the review\'s steps done');
    } finally {
      if (el) el.remove();
      for (const id of made) { await datasets.remove(id).catch(() => {}); await idb.deleteSetting('process.' + id).catch(() => {}); }
    }
  });

  test('permit review: what a dataset from somebody else says of its files and its decision is not shown as tried here, whatever way it came', async (assert) => {
    const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets'); const workspace = D.require('data/workspace'); const importer = D.require('io/import');
    const idb = D.require('platform/storage/idb'); const tried = D.require('data/permit-tried'); const zip = D.require('platform/storage/zip');
    const pkg = await D.ensure(['kontrollera'], () => D.require('data/permit-package'));
    const got = await pkg.build({ model: { name: 'lovhuset.ifc', bytes: new TextEncoder().encode(D.require('tests/fixtures/ifc').ifcText({ walls: 2 })) }, drawings: null, report: REPORT, facts: { model: 'Lovhuset', date: '2026-12-06' } });
    const made = /** @type {Set<string>} */ (new Set()); let el = null;
    const mod = await D.ensure(['kontrollera'], () => D.require('ui/kinds/permit-review-card')); const ctx = { ui: { button: D.require('ui/basic').button }, services: { files: {} } };
    const q = (s) => /** @type {any} */ (el.querySelector(s));
    const show = async (id) => { made.add(id); if (el) el.remove(); el = mod.card(ctx, await datasets.get(id)); document.body.appendChild(el); await waitFor(() => q('[data-permit-review-files]'), 8000, 'the card read'); };
    try {
      const own = await importer.run(new File([got.blob], got.name), {}, null, 'Eget'); made.add(own.id);
      const permit = (await datasets.get(own.id)).source.permit;
      // Somebody else's: the package was changed, and the file says that all was well and that the committee said yes, on a server too.
      const forged = await datasets.duplicate(own.id, { name: 'Andras' }); made.add(forged.id);
      const said = Object.assign({}, permit, { received: '2026-12-02T08:00:00.000Z', decision: { outcome: 'beviljat', caseNumber: 'BN 2026-9', date: '2026-12-10', note: 'Nej', at: '2026-12-10T08:00:00Z', authority: 'Nämnden', server: { revision: 'P01', version: 1, outcome: 'granted', caseNumber: 'BN 2026-9', date: '2026-12-10', authority: 'Nämnden', signed: true } } });
      await datasets.updateMeta(forged.id, { source: Object.assign({}, (await datasets.get(forged.id)).source, { permit: said }) }); await datasets.save(forged.id);
      const bundle = (await workspace.bundle({ name: 'Paket', datasetIds: [forged.id], include: {} })).blob; const bytes = new Uint8Array(await datasets.exportBytes(forged.id)); const entries = await zip.readZip(bundle);
      const gone = async () => { await datasets.remove(forged.id); };
      const asClaimed = async (id, way) => {
        assert.deepEqual(await tried.of(await datasets.get(id)), { files: false, decision: false }, way); await show(id);
        assert.equal(q('[data-permit-review-files]').getAttribute('data-permit-review-files'), 'untried', way); assert.ok(!el.textContent.includes(t('permitreview.files.ok')) && q('[data-permit-review-untried]'), way + ': ' + el.textContent);
        assert.ok(!q('[data-permit-review-decided]') && !q('[data-permit-review-next]') && !q('[data-permit-review-onserver]'), way + ': no decision of ours');
        const claimed = q('[data-permit-review-claimed]').textContent; assert.ok(claimed.includes('BN 2026-9') && claimed.includes(t('permitreview.decided.claimed.server')), claimed);
        assert.deepEqual([q('[data-permit-review-case]').value, q('[data-permit-review-note]').value, q('[data-permit-review-outcome]').value], ['', '', 'komplettering'], way + ': nothing of it in our fields');
        assert.ok(!(await D.require('data/process-guide').marks(id)).receive, way + ': the step is not done');
      };
      await gone(); await asClaimed((await workspace.restore(bundle)).imported[0].id, 'a package');
      await asClaimed((await workspace.restore(bundle, { replaceIds: [forged.id] })).replaced[0].id, 'a package in its place');
      await gone(); const hub = await workspace.githubConfig(); await asClaimed((await workspace.restoreFromGitHub({ entries, manifest: JSON.parse(zip.text(entries['manifest.json'])), commit: 'abc' })).imported[0].id, 'GitHub'); await workspace.setGithubConfig({ lastPull: hub.lastPull, lastCommit: hub.lastCommit });
      await gone(); await asClaimed((await importer.run(new File([bytes], 'andras.sqlite'), {}, null)).id, 'a file of the app\'s');
      await gone(); await asClaimed((await workspace.restoreEntries({ [`datasets/${forged.id}.sqlite`]: bytes })).imported[0].id, 'a folder or a backup');
      // Our own decision on it is ours, on files we have not tried.
      const id = made.has(forged.id) ? forged.id : ''; q('[data-permit-review-case]').value = 'BN 2026-10'; q('[data-permit-review-outcome]').value = 'avslag'; q('[data-permit-review-decide] button').click();
      await waitFor(() => q('[data-permit-review-decided="avslag"]'), 8000, 'our decision'); assert.ok(!q('[data-permit-review-claimed]') && !(await datasets.get(id)).source.permit.decision.server && !(await datasets.get(id)).source.permit.decision.authority, 'nothing of theirs in it');
      assert.deepEqual(await tried.of(await datasets.get(id)), { files: false, decision: true });
      // What was tried here stays tried: as it is, in a copy, and when our own file comes back; not with another model in it.
      await show(own.id); assert.equal(q('[data-permit-review-files]').getAttribute('data-permit-review-files'), 'ok');
      const copy = await datasets.duplicate(own.id, { name: 'Kopia' }); await show(copy.id); assert.equal(q('[data-permit-review-files]').getAttribute('data-permit-review-files'), 'ok', 'a copy');
      const mine = new Uint8Array(await datasets.exportBytes(own.id)); await datasets.remove(own.id); const back = (await workspace.restoreEntries({ [`datasets/${own.id}.sqlite`]: mine })).imported[0]; made.add(back.id);
      assert.equal((await tried.of(await datasets.get(back.id))).files, true, 'our own file back');
      const handle = await datasets.ensureOpen(copy.id); const original = await D.require('data/model').original(copy.id); const other = new Uint8Array(original.bytes.length + 1); other.set(original.bytes); other[original.bytes.length] = 10;
      await handle.engine.run("update _files set bytes = ?, size = ? where kind = 'original'", [other, other.length]); assert.equal((await tried.of(await datasets.get(copy.id))).files, false, 'another model with the same words');
      // Pressed before the card has read what was tried here: our own earlier decision is still the start of the new one.
      const source = (await datasets.get(back.id)).source; const ours = Object.assign({}, source.permit, { decision: { outcome: 'beviljat', caseNumber: 'BN 2026-11', date: '2026-12-12', note: '', at: '2026-12-12T08:00:00Z', authority: 'Vår nämnd' } });
      await datasets.updateMeta(back.id, { source: Object.assign({}, source, { permit: ours }) }); await tried.note(back.id, ours, 'decision');
      el.remove(); el = mod.card(ctx, await datasets.get(back.id)); document.body.appendChild(el); q('[data-permit-review-decide] button').click();
      const again = await waitFor(async () => { const d = (await datasets.get(back.id)).source.permit.decision; return d.at !== ours.decision.at && d; }, 8000, 'saved again');
      assert.deepEqual([again.caseNumber, again.outcome, again.date, again.authority], ['BN 2026-11', 'beviljat', '2026-12-12', 'Vår nämnd']);
    } finally { if (el) el.remove(); for (const id of made) { await datasets.remove(id).catch(() => {}); await idb.deleteSetting('process.' + id).catch(() => {}); } }
    return 'ok';
  }, 120000);

  test('permit review: the time to decide by 9 kap. 99 and 99 a §§ PBL, with the order, the extension and the heat pump', async (assert) => {
    const time = await D.ensure(['kontrollera'], () => D.require('data/permit-time'));
    const l = (f) => /** @type {any} */ (time.limit(f));
    const base = { received: '2026-12-01' };
    assert.deepEqual([l({}).state, l({ received: '2025-11-30' }).state], ['none', 'older']);
    assert.deepEqual([l(base).due, l(base).longest, l(base).last, l(base).basis], ['2027-02-09', '2027-04-20', '2027-02-09', 'received'], 'ten weeks, and ten more');
    assert.deepEqual([l({ received: '2027-01-15' }).due, l({ received: '2027-01-14' }).due], ['2027-03-30', '2027-03-25'], 'Good Friday and Easter Monday move on');
    // The applicant's own change, the defence's answer, and an order in time and too late.
    assert.deepEqual([l({ ...base, changed: '2026-12-15' }).from, l({ ...base, defence: '2027-03-01' }).basis], ['2026-12-15', 'defence']);
    const order = (f) => { const r = l({ ...base, ...f }); return [r.order, r.from]; };
    assert.deepEqual([order({ order: '2026-12-22' }), order({ order: '2026-12-22', completed: '2027-01-20' }), order({ order: '2026-12-23', completed: '2027-01-20' }), order({ order: '2026-12-23', changed: '2026-12-10', completed: '2027-01-20' })],
      [['in', '2026-12-01'], ['met', '2027-01-20'], ['late', '2026-12-01'], ['met', '2027-01-20']], 'the order');
    assert.deepEqual(order({ order: '2026-12-22', completed: '2027-02-10' }), ['met', '2026-12-01'], 'what comes when the time has run out does not start it anew (MÖD 2022:08)');
    // The extension: while the time runs, once, and by at most two weeks for solar energy and not at all for a heat pump.
    const ext = (f) => { const r = l({ ...base, ...f }); return [r.extended, r.last]; };
    assert.deepEqual([ext({ extended: '2027-02-09' }), ext({ extended: '2027-02-10' }), ext({ extended: '2027-02-01', kind: 'solar' }), ext({ extended: '2026-12-10', kind: 'heat' })], [['yes', '2027-04-20'], ['late', '2027-02-09'], ['yes', '2027-02-23'], ['never', '2026-12-29']]);
    assert.deepEqual(ext({ extended: '2027-02-01', order: '2026-12-22', completed: '2027-03-01' }), ['yes', '2027-07-19'], 'what was missing comes in the time as extended');
    const early = l({ received: '2026-06-30', kind: 'heat' });
    assert.deepEqual([early.kind, early.asked, early.weeks], ['usual', 'heat', 10], 'the times of their own hold for cases from July 2026');
    // An anmälan: four weeks and four more (PBF 6 kap. 5 §), also before July 2026, and never from the defence's answer.
    const told = l({ ...base, kind: 'notification' });
    assert.deepEqual([told.weeks, told.due, told.longest, l({ received: '2026-03-02', kind: 'notification' }).kind, l({ ...base, kind: 'notification', defence: '2026-12-10' }).basis], [4, '2026-12-29', '2027-01-26', 'notification', 'received'], 'a notification');
    assert.deepEqual(ext({ extended: '2026-12-29', kind: 'notification' }), ['yes', '2027-01-26']);
    assert.deepEqual(order({ kind: 'notification', order: '2026-12-22', completed: '2026-12-28' }), ['met', '2026-12-28']);
    const { lines } = D.require('ui/kinds/permit-time');
    assert.ok(/6 kap\. 5 § PBF|PBF 6:5/.test(lines({ ...base, kind: 'notification' }, '2026-12-23')[0].text), 'the section is named');
    const keys = (f, today) => lines(Object.assign({}, base, f), today).map((x) => x.key);
    assert.deepEqual([keys({}, '2026-12-23'), keys({}, '2027-02-10'), keys({ kind: 'heat' }, '2026-12-23'), keys({ order: '2026-12-24' }, '2026-12-24')], [['due', 'extend'], ['due', 'passed'], ['due', 'heat'], ['due', 'order.late', 'extend']]);
    assert.ok(lines(base, '2026-12-23')[0].text.includes('2027-02-09') && lines(base, '2026-12-23')[1].text.includes('2027-04-20'), 'the days are named');
    return 'ok';
  });

  test('permit review: the draft of the order to complete the application says what is missing, by when and what follows, after 9 kap. 91 § PBL', async (assert) => {
    const t = D.require('ui/i18n').t;
    const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb');
    const request = await D.ensure(['kontrollera'], () => D.require('docgen/completion-request'));
    assert.equal(request.lastOfThree('2026-12-01'), '2026-12-22'); assert.equal(request.lastOfThree(''), '');
    // From the applicant's own later addition (99 § 2), and past Saturdays, Sundays, holidays and the three eves (lagen 1930:173, 2 §).
    assert.deepEqual([request.lastOfThree('2026-12-01', '2026-12-08'), request.lastOfThree('2026-12-01', '2026-11-01'), request.lastOfThree('', '2026-12-08')], ['2026-12-29', '2026-12-22', '2026-12-29'], 'the later day counts');
    const due = { '2026-12-03': '2026-12-28', '2026-12-10': '2027-01-04', '2026-12-16': '2027-01-07', '2026-11-28': '2026-12-21', '2027-03-05': '2027-03-30', '2027-04-15': '2027-05-07', '2027-05-17': '2027-06-07', '2027-06-04': '2027-06-28', '2027-04-10': '2027-05-03' };
    for (const [from, to] of Object.entries(due)) assert.equal(request.lastOfThree(from), to, 'three weeks from ' + from);
    assert.deepEqual(request.linesOf('- Situationsplan\n\n2. Fasad mot norr\n 3 meter för kort'), ['Situationsplan', 'Fasad mot norr', '3 meter för kort']);
    assert.deepEqual([request.lacks({ last: '' }), request.lacks({ parts: ['drawings'], date: '2026-12-10', last: '2026-12-10' }), request.lacks({ more: 'Fasad', date: '2026-12-10', last: '2027-01-10' })], [['items', 'last'], ['last'], []]);
    const fields = { parts: ['property'], more: 'Fasad *mot* norr', received: '2026-12-01', date: '2026-12-10', last: '2027-01-10', caseNumber: 'BN 1' };
    const early = request.text(fields); const late = request.text(Object.assign({}, fields, { date: '2026-12-23' }));
    for (const key of ['completion.consequence', 'completion.time.within', 'completion.draft', 'completion.part.property']) assert.ok(early.includes(t(key)), key);
    assert.ok(early.includes('2027-01-10') && early.includes('\\*mot\\*'), 'the last day, and the words as they are: ' + early);
    assert.ok(late.includes(t('completion.time.after')) && !late.includes(t('completion.time.within')), 'later than three weeks');
    // A preliminary decision: no decision on a shelter, and from 2027-03-01 a list of its own (9 kap. 87 § PBL).
    assert.deepEqual([request.partsOf('permit', '2027-03-01').length, request.partsOf('notice', '2027-02-28').length, request.partsOf('notice', '2027-02-28').includes('shelter'), request.partsOf('notice', '2027-03-01')], [8, 7, false, ['property', 'developer', 'drawings', 'environment']]);
    const advance = Object.assign({}, fields, { kind: 'notice', parts: ['property', 'start'], date: '2027-03-01', last: '2027-04-01' });
    assert.ok(!request.text(advance).includes(t('completion.part.start')) && request.text(advance).includes(t('completion.kind.notice')) && request.text(Object.assign({}, advance, { date: '2027-02-28' })).includes(t('completion.part.start')), request.text(advance));
    assert.deepEqual(request.lacks({ kind: 'notice', parts: ['start'], date: '2027-03-01', last: '2027-04-01' }), ['items']);
    const own = request.text(Object.assign({}, fields, { date: '2026-12-23', changed: '2026-12-08' }));
    assert.ok(own.includes(t('completion.time.within')) && own.includes(`- ${t('completion.fact.changed')}: 2026-12-08`) && !early.includes(t('completion.fact.changed')), 'in time after the applicant\'s own addition: ' + own);
    // The card: offered while completion is what is asked for, filled in from the note, refused without a last day, then saved.
    const meta = await D.require('io/import').run(new File([D.require('tests/fixtures/ifc').ifcText({ walls: 1 })], 'lov.ifc'), { format: 'model' }, null, 'Lovhuset utan ritning');
    let el = null;
    try {
      await datasets.updateMeta(meta.id, { source: { permit: { format: 'dataspatium-permit-package/1', kind: 'permit', ok: false, ready: true, model: 'Lovhuset', received: '2026-12-01T08:00:00Z', files: [{ path: 'Ritningar.pdf', ok: false, missing: true }], extra: [] } } });
      await D.require('data/permit-tried').note(meta.id, (await datasets.get(meta.id)).source.permit, 'files');
      const saved = /** @type {any[]} */ ([]);
      const ctx = { ui: { button: D.require('ui/basic').button, dialog: D.require('ui/overlays').dialog }, services: { files: { download: (blob, name) => saved.push({ blob, name }), safeName: (s, ext) => s + '.' + ext } } };
      el = D.require('ui/kinds/permit-review-card').card(ctx, await datasets.get(meta.id));
      document.body.appendChild(el);
      const q = (sel, from = el) => /** @type {any} */ (from.querySelector(sel));
      const outcome = q('[data-permit-review-outcome]');
      const button = () => q('[data-permit-review-request] button');
      await waitFor(button, 5000, 'the draft offered');
      outcome.value = 'beviljat'; outcome.dispatchEvent(new Event('change', { bubbles: true }));
      assert.ok(!button(), 'not for a permit granted');
      outcome.value = 'komplettering'; outcome.dispatchEvent(new Event('change', { bubbles: true }));
      q('[data-permit-review-note]').value = 'Måttsatt situationsplan';
      button().click();
      const body = await waitFor(() => document.querySelector('dialog[open] [data-completion-dialog]'), 5000, 'the dialog');
      const go = () => Array.from(/** @type {any} */ (body).closest('dialog').querySelectorAll('.dm-dialog-actions button')).pop().click();
      assert.equal(q('[data-completion="more"]', body).value, 'Måttsatt situationsplan\n' + t('completion.known.file', { path: 'Ritningar.pdf' }), 'the note and the missing file');
      assert.equal(q('[data-completion="received"]', body).value, '2026-12-01');
      const say = (key, value) => { const x = q(`[data-completion="${key}"]`, body); x.value = value; x.dispatchEvent(new Event('change', { bubbles: true })); };
      say('date', '2026-12-29');
      assert.equal(q('[data-completion-late]', body).textContent, t('completion.late', { day: '2026-12-22' }), 'too late to move the committee\'s time');
      say('changed', '2026-12-08');
      const shown = () => Array.from(body.querySelectorAll('[data-completion-part]')).filter((x) => !(/** @type {any} */ (x.closest('label')).hidden)).length;
      const which = q('[data-completion-kind]', body); assert.equal(which.value, 'permit'); assert.equal(shown(), 8);
      which.value = 'notice'; which.dispatchEvent(new Event('change', { bubbles: true })); assert.equal(shown(), 7, 'a preliminary decision asks for no shelter');
      say('date', '2027-03-01'); assert.equal(shown(), 4, 'its own list from March 2027'); say('date', '2026-12-29');
      which.value = 'permit'; which.dispatchEvent(new Event('change', { bubbles: true })); assert.equal(shown(), 8);
      assert.ok(q('[data-completion-late]', body).hidden, 'in time, counted from the applicant\'s own addition');
      go();
      await waitFor(() => !q('[data-completion-error]', body).hidden, 3000, 'told that the last day is missing');
      assert.equal(q('[data-completion-error]', body).textContent, t('completion.err.last')); assert.equal(saved.length, 0);
      q('[data-completion-part="drawings"]', body).checked = true;
      q('[data-completion="last"]', body).value = '2099-01-10';
      go();
      await waitFor(() => saved.length, 20000, 'the draft');
      assert.ok(/\.docx$/.test(saved[0].name), saved[0].name);
      const zip = D.require('platform/storage/zip');
      const xml = new DOMParser().parseFromString(zip.text((await zip.readZip(saved[0].blob))['word/document.xml']), 'application/xml').documentElement.textContent;
      for (const bit of ['Måttsatt situationsplan', '2099-01-10', t('completion.consequence'), t('completion.part.drawings')]) assert.ok(xml.includes(bit), bit);
      await waitFor(() => q('[data-permit-review-requested]'), 5000, 'said in the card');
      assert.ok(!(await datasets.get(meta.id)).source.permit.decision, 'the draft decides nothing');
      // The days of the draft go to the time for the decision, and are kept.
      await waitFor(async () => { const k = (await datasets.get(meta.id)).source.permit.time; return k && k.order === '2026-12-29' && k.changed === '2026-12-08'; }, 5000, 'the days kept');
      assert.ok(q('[data-permit-time-line="order.in"]') && q('[data-permit-time-line="due"]').textContent.includes('2027-02-16'), q('[data-permit-time-said]').textContent);
      const set = (key, value) => { const x = q(`[data-permit-time="${key}"]`); x.value = value; x.dispatchEvent(new Event('change', { bubbles: true })); };
      set('completed', '2027-01-20'); assert.ok(q('[data-permit-time-line="due"]').textContent.includes('2027-03-31'), 'counted from the day it was put right');
      // A dismissal: what the law says of it, kept with the days.
      outcome.value = 'avvisning'; outcome.dispatchEvent(new Event('change', { bubbles: true }));
      assert.equal(q('[data-permit-review-dismiss]').textContent, t('permitreview.dismiss.help')); assert.ok(!button(), 'no order to complete');
      // The person gives no case number, is asked for it, and saves without one (G518).
      q('[data-permit-review-decide] button').click(); (await waitFor(() => q('[data-permit-review-nocase-save] button'), 3000, 'the case number asked for')).click();
      await waitFor(() => q('[data-permit-review-decided="avvisning"]'), 5000, 'the dismissal');
      const both = (await datasets.get(meta.id)).source.permit;
      assert.ok(both.decision.outcome === 'avvisning' && both.time.completed === '2027-01-20' && !q('[data-permit-review-next]'), JSON.stringify(both));
      // What follows a yes: a permit, and a preliminary decision, which gives no right to begin (9 kap. 104 §).
      for (const [kind, key] of [['permit', 'permitreview.next'], ['notice', 'permitreview.next.notice']]) {
        const had = (await datasets.get(meta.id)).source;
        await datasets.updateMeta(meta.id, { source: Object.assign({}, had, { permit: Object.assign({}, had.permit, { kind, decision: { outcome: 'beviljat', caseNumber: 'BN 1', date: '2026-12-20', at: '2026-12-20T08:00:00Z' } }) }) });
        await D.require('data/permit-tried').note(meta.id, (await datasets.get(meta.id)).source.permit, 'decision');
        el.remove(); el = D.require('ui/kinds/permit-review-card').card(ctx, await datasets.get(meta.id)); document.body.appendChild(el);
        assert.equal((await waitFor(() => q('[data-permit-review-next]'), 5000, 'what comes next')).textContent, t(key));
      }
    } finally {
      for (const d of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (d).close();
      if (el) el.remove();
      await datasets.remove(meta.id).catch(() => {}); await idb.deleteSetting('process.' + meta.id).catch(() => {});
    }
  });

  test('permit review: the decision is written on the server\'s revision of the version, under If-Match, once and only after a yes (P-547)', async (assert) => {
    const t = D.require('ui/i18n').t;
    const http = D.require('api/http');
    const datasets = D.require('data/datasets');
    const BASE = 'dataspatium-asset://permitdecision/one';
    const P = 'ffffffff-1111-4222-8333-888888888888';
    const seen = []; const made = [];
    const w = { decision: /** @type {any} */ (null), etag: 1, state: 'published', actions: ['createTopic', 'createDocument'] };
    const json = (data, extra) => Promise.resolve(Object.assign({ kind: 'text', data: JSON.stringify(data) }, extra || {}));
    D.net.virtual('permitdecision/one/', (url) => {
      const req = seen[seen.length - 1] || { method: 'GET', headers: {} };
      const path = url.slice(BASE.length).split('?')[0];
      const one = `/documents/1.0/projects/${P}/containers/m1`;
      if (path === '/foundation/versions') return json({ versions: [{ api_id: 'foundation', version_id: '1.0' }, { api_id: 'bcf', version_id: '3.0' }, { api_id: 'documents', version_id: '1.0' }] });
      if (path === '/foundation/1.0/auth') return json({ oauth2_auth_url: BASE + '/foundation/oauth2/auth', oauth2_token_url: BASE + '/foundation/oauth2/token', supported_oauth2_flows: ['authorization_code_grant'] });
      if (path === '/foundation/oauth2/token') return json({ access_token: 'token-for-the-test', refresh_token: 'r', expires_in: 3600 });
      if (path === '/.well-known/dataregium') return json({ server: { name: 'Dataregium' }, apis: {}, extensions: { containers: { enabled: true, parts: ['list', 'revisions', 'decision'], list_url: '/documents/1.0/projects/{project_id}/containers', container_url: '/documents/1.0/projects/{project_id}/containers/{document_id}', decision_url: '/documents/1.0/projects/{project_id}/containers/{document_id}/revisions/{revision_id}/decision' } } });
      if (path === '/bcf/3.0/projects/' + P) return json({ project_id: P, name: 'Lov', authorization: { project_actions: w.actions } });
      if (path === one) return json({ document_id: 'm1', title: 'Lovmodellen', revision: { revision_id: 'r2', number: 2, state: 'wip' } }, { headers: { ETag: `"d${w.etag}"` } });
      if (path === one + '/revisions') return json([{ revision_id: 'r2', number: 2, code: 'P02', state: 'wip', version_indexes: [3] }, { revision_id: 'r1', number: 1, code: 'P01', status: 'BL', state: w.state, version_indexes: [1, 2] }]);
      if (path === one + '/revisions/r1/decision') {
        if (String(req.method).toUpperCase() !== 'POST') return w.decision ? json(w.decision) : json({ message: 'Not Found' }, { status: 404 });
        if ((req.headers || {})['If-Match'] !== `"d${w.etag}"`) return json({ code: 'precondition_failed', message: 'stale' }, { status: 412 });
        w.decision = Object.assign(JSON.parse(String(req.body)), { decided_by: 'handlaggare', recorded_at: '2026-12-22T10:00:00Z', signature: { signature: 'x' } });
        return json(w.decision, { status: 201 });
      }
      return json({ message: 'Not Found' }, { status: 404 });
    });
    const { opencde, families } = await D.ensure(['cde'], () => ({ opencde: D.require('api/families/opencde'), families: D.require('api/families/databases') }));
    const realRequest = http.request;
    http.request = (req) => { if (String(req.url).startsWith(BASE)) seen.push(req); return realRequest(req); };
    const posts = () => seen.filter((r) => String(r.method).toUpperCase() === 'POST' && /\/decision$/.test(r.url));
    let el = null; let connector = null;
    try {
      connector = (await families.createConnector('opencde', { baseUrl: BASE, clientId: 'dataspatium', clientSecret: '' })).connector;
      await opencde.login(connector, { popup: (url) => { const u = new URL(url); return Promise.resolve(`${u.searchParams.get('redirect_uri')}?code=abc&state=${u.searchParams.get('state')}`); }, redirectUri: 'http://127.0.0.1:8080/oauth-callback.html' });
      const pkg = await D.ensure(['kontrollera'], () => D.require('data/permit-package'));
      const got = await pkg.build({ model: { name: 'lovhuset.ifc', bytes: new TextEncoder().encode(D.require('tests/fixtures/ifc').ifcText({ walls: 2 })) }, drawings: null, report: REPORT, facts: { model: 'Lovhuset', date: '2026-12-06' } });
      const meta = await D.require('io/import').run(new File([got.blob], got.name), {}, null, 'Lovhuset på servern');
      made.push(meta.id);
      const ctx = { ui: { button: D.require('ui/basic').button }, services: { files: {} } };
      const mod = await D.ensure(['kontrollera'], () => D.require('ui/kinds/permit-review-card'));
      const show = async () => { if (el) el.remove(); el = mod.card(ctx, await datasets.get(meta.id)); document.body.appendChild(el); await waitFor(() => el.querySelector('[data-permit-review-noearlier], [data-permit-review-against]'), 5000, 'the card read'); };
      await show();
      assert.ok(!el.querySelector('[data-permit-review-server]') && !el.querySelector('[data-permit-review-authority]'), 'no server, nothing to write on');
      const setVersion = async (n) => { const ds = await datasets.get(meta.id); await datasets.updateMeta(meta.id, { source: Object.assign({}, ds.source, { cde: { connectorId: connector.id, projectId: P, documentId: 'm1', versionIndex: n, host: 'x' } }) }); await show(); };
      const fill = (values) => { for (const [k, v] of Object.entries(values)) /** @type {any} */ (el.querySelector('[data-permit-review-' + k + ']')).value = v; };
      const press = () => /** @type {any} */ (el.querySelector('[data-permit-review-server] button')).click();
      const errorText = () => waitFor(() => { const e = el.querySelector('[data-permit-review-servererror]'); return e && e.textContent; }, 8000, 'the error');
      const dialog = () => waitFor(() => document.querySelector('dialog[open] [data-permit-decision="r1"]'), 8000, 'the question');
      const answer = async (label) => { const body = await dialog(); const btn = Array.from(body.closest('dialog').querySelectorAll('dm-button')).find((b) => b.textContent.trim() === label); /** @type {any} */ (btn.querySelector('button')).click(); return body; };
      // Without the committee nothing goes; a version whose revision is still in work is refused here.
      await setVersion(3);
      fill({ case: 'BN 2026-123', outcome: 'komplettering', date: '2026-12-20', note: 'Fasadritning saknas' });
      press();
      const unsaved = ' ' + t('permitreview.server.unsaved'); const decided = async () => (await datasets.get(meta.id)).source.permit.decision;
      assert.equal(await errorText(), t('cde.decision.err.authority') + unsaved);
      // What was refused is not the committee's decision here either, so that the step does not count as done (G743).
      assert.ok(!(await decided()) && !el.querySelector('[data-permit-review-decided]'), 'nothing kept of a refused decision');
      assert.equal(el.querySelector('[data-permit-review-who]').textContent, t('permitreview.server.who'), 'who may write it is said at the button (G744)');
      fill({ authority: 'Byggnadsnämnden' }); press();
      await waitFor(() => { const e = el.querySelector('[data-permit-review-servererror]'); return e && e.textContent === t('permitreview.server.wip', { n: 3 }) + unsaved; }, 8000, 'in work');
      // The version the revision r1 holds: a no writes nothing, a yes writes it under the container's ETag.
      await setVersion(2);
      const all = { case: 'BN 2026-123', outcome: 'komplettering', date: '2026-12-20', note: 'Fasadritning saknas', authority: 'Byggnadsnämnden' }; fill(all);
      // An editor is told who writes it before any question, and nothing goes (G744).
      press();
      assert.equal(await errorText(), t('permitreview.server.who') + unsaved);
      assert.ok(!document.querySelector('dialog[open] [data-permit-decision]') && posts().length === 0 && !(await decided()), 'no question, nothing sent and nothing kept');
      w.actions = ['update', 'createTopic', 'createDocument'];
      press();
      const body = await answer(t('common.cancel'));
      assert.ok(body.textContent.includes('BN 2026-123') && body.textContent.includes(t('cde.decision.outcome.supplement_requested')), body.textContent);
      await waitFor(() => !el.querySelector('[data-permit-review-server] dm-button[loading]') && !document.querySelector('dialog[open] [data-permit-decision]'), 5000, 'closed');
      await wait(100);
      assert.ok(posts().length === 0 && !(await decided()), 'a no writes nothing, there or here');
      press();
      await answer(t('cde.decision.go'));
      const line = await waitFor(() => el.querySelector('[data-permit-review-onserver]'), 8000, 'the decision on the server');
      assert.deepEqual(JSON.parse(String(posts()[0].body)), { case_number: 'BN 2026-123', outcome: 'supplement_requested', decided_on: '2026-12-20', authority: 'Byggnadsnämnden', note: 'Fasadritning saknas' });
      assert.equal(posts()[0].headers['If-Match'], '"d1"');
      assert.ok(line.textContent.includes('P01') && line.textContent.includes(t('cde.decision.signed')), line.textContent);
      const kept = (await datasets.get(meta.id)).source;
      assert.ok(kept.permit.decision.authority === 'Byggnadsnämnden' && kept.permit.decision.at && !el.querySelector('[data-permit-review-who]'), 'kept here once it is written there');
      assert.ok(kept.permit.decision.server.outcome === 'supplement_requested' && kept.permit.decision.server.version === 2 && kept.cde.versionIndex === 2, JSON.stringify(kept.permit.decision));
      // A dismissal has no word on the server: it is not offered to be written there.
      const pick = /** @type {any} */ (el.querySelector('[data-permit-review-outcome]')); pick.value = 'avvisning'; pick.dispatchEvent(new Event('change', { bubbles: true }));
      assert.ok(!el.querySelector('[data-permit-review-server]') && el.querySelector('[data-permit-review-dismiss]').textContent.includes(t('permitreview.dismiss.server')), 'kept here only');
      pick.value = 'beviljat'; pick.dispatchEvent(new Event('change', { bubbles: true }));
      // Once more: the server's decision is read, and nothing is written.
      fill({ outcome: 'beviljat' }); press();
      await waitFor(() => { const n = el.querySelector('[data-permit-review-servernote]'); return n && n.textContent === t('permitreview.server.had'); }, 8000, 'the one that is there');
      assert.ok(posts().length === 1 && el.querySelector('[data-permit-review-onserver="supplement_requested"]'), 'the server\'s own stands');
    } finally {
      for (const d of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (d).close();
      if (el) el.remove();
      http.request = realRequest; D.net.unvirtual('permitdecision/one/');
      for (const id of made) { await datasets.remove(id).catch(() => {}); await D.require('platform/storage/idb').deleteSetting('process.' + id).catch(() => {}); }
      if (connector) { await D.require('api/secrets').forget(connector.id); await D.require('api/connectors').remove(connector.id).catch(() => {}); }
    }
    return 'ok';
  }, 60000);
})();

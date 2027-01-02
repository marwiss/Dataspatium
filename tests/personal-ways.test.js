// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the names and other personal data in what leaves the app, read out of the files themselves: BCF files and the one way they are
 * saved (K22), who made a container (K34), a form with the table's rows for the phone (K38, K40), a workspace on GitHub (K43), names in
 * columns and in models (K33), and an exported file (K32).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('github.sync', 'dataspatium.export.formats');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const comments = D.require('data/comments');
  const ME = 'Vera Provperson';
  const group = (/** @type {string} */ ...names) => D.ensure(names.filter((g) => !D.groups || D.groups.has(g)));
  const waitFor = async (fn, ms, label) => { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > ms) throw new Error('timeout waiting for ' + label); await new Promise((r) => setTimeout(r, 30)); } };
  const zipText = async (blob, name) => { const zip = D.require('platform/storage/zip'); const files = await zip.readZip(blob); return name ? new TextDecoder().decode(files[name]) : Object.keys(files).filter((n) => !/\.(png|jpg|sqlite)$/.test(n)).map((n) => n + '\n' + new TextDecoder().decode(files[n])).join('\n'); };
  const pick = (root, selector, value) => { const el = root.querySelector(selector); if (!el) throw new Error('no ' + selector); el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
  /** A mode's context whose dialogs are answered by the test. @param {any[]} list @param {(o: any) => any} answer */
  const stub = (list, answer) => {
    const saved = []; const opened = [];
    const ctx = { ui: { button: D.require('ui/basic').button, icon: () => document.createElement('span'), toast: { show() {} }, dialog: { open: async (o) => { opened.push(o); return answer(o); } } }, shell: { log() {}, setStatus() {}, activate() {} },
      store: { get: () => ({ datasets: list, trash: [], selectedId: list[0] && list[0].id }), set() {}, subscribe: () => () => {} },
      services: { exporter: D.require('io/export'), workspace: D.require('data/workspace'), files: { safeName: (n, e) => `${n}.${e}`, download: (blob, name) => { saved.push({ blob, name }); } } } };
    return { ctx, saved, opened };
  };
  const named = async (fn) => { const was = await comments.author(); await comments.setAuthor(ME); try { return await fn(); } finally { await comments.setAuthor(was); } };

  test('personal ways: no place saves a BCF file but through the review (K22)', async (assert) => {
    // The test page has every group of scripts (tests/setup.js).
    const own = D.moduleNames().filter((n) => !/^tests\//.test(n) && n !== 'ui/share/review' && n !== 'ui/modes/exportera' && n !== 'mobile/remark' && n !== 'mobile/fault').filter((n) => {
      // A file made for an importer stays in the app.
      const src = D.moduleSource(n).replace(/new File\([^;]*;/g, '');
      return /safeName\([^;]*['"]bcfzip['"]/.test(src) || /`[^`]*\.bcfzip`/.test(src);
    });
    assert.deepEqual(own, [], 'these save one by themselves');
    assert.ok(/bcfzip/.test(D.moduleSource('ui/share/review')), 'the search finds the one way');
    // The phone page has no datasets, and so not the whole review: its remarks and fault reports go through the review's own part for issues, the same dialog.
    for (const name of ['mobile/remark', 'mobile/fault']) { const phone = D.moduleSource(name); assert.ok(phone.indexOf('issueReview.issue(') > 0 && phone.indexOf('issueReview.issue(') < phone.indexOf('bcfzip') && D.require('ui/share/review').issue === D.require('ui/share/issue-review').issue, 'the phone asks first: ' + name); }
    return 'ok';
  }, 60000);

  test('personal ways: a BCF file has the app\'s name unless yours is kept, and Cancel makes none (K22)', async (assert) => {
    await group('share', 'issues'); const review = D.require('ui/share/review'); const bcf = D.require('data/bcf-xml');
    const build = (author) => bcf.write([{ topic: { guid: bcf.newGuid(), title: 'Hål saknas' }, comments: [], viewpoints: [] }], { author });
    await named(async () => {
      for (const [choice, by] of [['', 'Dataspatium'], ['keep', ME]]) {
        const s = stub([], (o) => { if (choice) pick(o.body, '[data-review-issue-author]', choice); return true; });
        const got = await review.saveBcf(s.ctx, { project: 'Huset', file: 'Huset fel', build });
        assert.equal(s.opened.length, 1, 'asked once'); assert.deepEqual([got.name, s.saved.length], ['Huset fel.bcfzip', 1]);
        const read = await bcf.read(await s.saved[0].blob.arrayBuffer()); assert.equal(read.topics[0].creation_author, by);
        assert.equal((await zipText(s.saved[0].blob)).includes(ME), by === ME, 'nowhere else in the file');
      }
      const no = stub([], () => false); let built = 0;
      assert.equal(await review.saveBcf(no.ctx, { project: 'Huset', file: 'x', build: async (a) => { built++; return build(a); } }), null);
      assert.deepEqual([no.saved.length, built], [0, 0], 'nothing made and nothing saved');
    });
    return 'ok';
  }, 60000);

  test('personal ways: a project\'s issues have their people numbered and their texts masked in the file unless kept (K22)', async (assert) => {
    await group('share', 'issues'); const review = D.require('ui/share/review'); const bcf = D.require('data/bcf-xml');
    const topic = { guid: bcf.newGuid(), title: 'Dörr', description: 'Ring anna@example.se', creation_author: 'Anna Prov', assigned_to: 'Bo Prov', creation_date: '2026-01-01T00:00:00Z' };
    const items = [{ topic, comments: [{ guid: bcf.newGuid(), comment: 'Klart', author: 'Bo Prov', date: '2026-01-02T00:00:00Z' }], viewpoints: [] }];
    const run = async (value) => {
      const s = stub([], (o) => { if (value) { pick(o.body, '[data-review-issue-people]', value); pick(o.body, '[data-review-issue-texts]', value); } return true; });
      await review.saveBcf(s.ctx, { project: 'P', file: 'p', items, build: (author, given) => bcf.write(given, { author }) });
      return { text: await zipText(s.saved[0].blob), read: await bcf.read(await s.saved[0].blob.arrayBuffer()) };
    };
    const clean = await run(''); const kept = await run('keep');
    assert.ok(!/Anna Prov|Bo Prov|anna@example/.test(clean.text), 'no name and no address in the file');
    assert.ok(clean.read.topics[0].creation_author !== clean.read.topics[0].assigned_to && clean.read.comments[0].author === clean.read.topics[0].assigned_to, 'the same person has the same number');
    assert.ok(/Anna Prov/.test(kept.text) && /Bo Prov/.test(kept.text) && /anna@example\.se/.test(kept.text), 'kept when the person says so');
    assert.equal(topic.creation_author, 'Anna Prov', 'the issue itself is not changed');
    return 'ok';
  }, 60000);

  test('personal ways: a linked container has no name of yours unless it is kept in the review (K34)', async (assert) => {
    await group('share', 'export');
    const table = await datasets.create({ name: 'Mängder', columns: [{ name: 'del', type: 'text' }], rows: [['Vägg']] });
    try {
      await named(async () => {
        for (const keep of [false, true]) {
          const s = stub([table], (o) => { if (keep && o.body.querySelector('[data-review-sender]')) pick(o.body, '[data-review-sender]', 'keep'); return true; });
          await D.require('ui/share/icdd').create(s.ctx, { datasetIds: [table.id] });
          assert.equal(s.opened.filter((o) => o.body.querySelector('[data-review-sender]')).length, 1, 'the name is asked about in the review');
          const index = await zipText(s.saved[0].blob, 'index.rdf');
          assert.equal(index.includes(ME), keep, 'index.rdf'); assert.equal((await zipText(s.saved[0].blob)).includes(ME), keep, 'the whole container');
        }
      });
    } finally { await datasets.remove(table.id); }
    return 'ok';
  }, 60000);

  test('personal ways: a form with the table\'s rows says so, leaves the table alone until it is approved, and leaves chosen fields at home (K38, K40)', async (assert) => {
    await group('field', 'share'); const zip = D.require('platform/storage/zip');
    const table = await datasets.create({ name: 'Boende', columns: [{ name: 'Namn', type: 'text' }, { name: 'epost', type: 'text' }, { name: 'rum', type: 'text' }], rows: [['Anna Lind', 'anna@example.se', 'Kök'], ['Erik Berg', 'erik@example.se', 'Sovrum'], ['Karin Ek', 'karin@example.se', 'Hall']] });
    const state = async () => { const x = await datasets.ensureOpen(table.id); const log = await x.engine.exec('select count(*) from _log'); return JSON.stringify([x.columns.map((c) => c.name), log[0].values, (await datasets.allRows(table.id))]); };
    const center = document.createElement('div'); const right = document.createElement('div'); let view = /** @type {any} */ (null);
    /** @type {(o: any) => any} */ let answer = () => false;
    const s = stub([table], (o) => answer(o));
    const press = () => { const b = Array.from(center.querySelectorAll('dm-button')).find((x) => x.getAttribute('label') === t('field.save.file')); /** @type {HTMLElement} */ (b.querySelector('button')).click(); };
    document.body.append(center, right);
    try {
      view = D.require('ui/field/field-view').create(s.ctx, { embedded: true }); await view.render({ center, right });
      view.state.form.prefill = true; await view.flush();
      const before = await state(); let body = /** @type {any} */ (null);
      answer = (o) => { body = o.body; return false; };
      press(); await waitFor(() => body, 10000, 'the review');
      assert.equal(body.querySelector('[data-field-rows]').getAttribute('data-field-rows'), '3', 'how many rows'); assert.ok(!body.textContent.includes(t('field.review.text')), 'not that there are none');
      assert.deepEqual(Array.from(body.querySelectorAll('[data-field-personal]')).map((x) => x.getAttribute('data-field-personal')).sort(), ['Namn', 'epost']);
      assert.ok(body.querySelector('[data-field-adds]').getAttribute('data-field-adds').split(' ').includes('falt_id'), 'the columns are told of beforehand');
      await new Promise((r) => setTimeout(r, 200));
      assert.equal(s.saved.length, 0); assert.equal(await state(), before, 'Cancel leaves the table as it was');
      answer = (o) => { pick(o.body, '[data-field-personal="Namn"]', 'drop'); pick(o.body, '[data-field-personal="epost"]', 'drop'); return true; };
      press(); await waitFor(() => s.saved.length === 1, 10000, 'the form');
      const text = await zipText(s.saved[0].blob); const manifest = JSON.parse(new TextDecoder().decode((await zip.readZip(s.saved[0].blob))['manifest.json']));
      assert.ok(!/Anna|Erik|Karin|@example/.test(text), 'nobody in the file');
      assert.deepEqual([manifest.form.prefilled.length, manifest.form.prefilled.map((r) => r.values.rum)], [3, ['Kök', 'Sovrum', 'Hall']]);
      assert.ok((await datasets.columns(table.id)).some((c) => c.name === 'falt_id'), 'approved: now the rows have their ids');
      // A row filled in comes back without the fields that stayed, whose values the table keeps.
      const fieldForm = D.require('data/field-form'); const collect = D.require('data/field-collect'); const first = manifest.form.prefilled[0];
      const back = await fieldForm.packRows(manifest.form, [{ id: first.id, createdAt: '2026-06-02T10:00:00.000Z', values: { rum: 'Badrum' }, position: null, photos: [], prefilled: true, revision: 1, base: 0 }], {});
      await collect.apply(await collect.plan(await fieldForm.readPackage(back.blob || back)));
      const at = (await datasets.columns(table.id)).map((c) => c.name); const row = (await datasets.allRows(table.id))[0];
      assert.deepEqual([row[at.indexOf('Namn')], row[at.indexOf('epost')], row[at.indexOf('rum')]], ['Anna Lind', 'anna@example.se', 'Badrum']);
    } finally { if (view) view.destroy(); center.remove(); right.remove(); await datasets.remove(table.id); }
    return 'ok';
  }, 60000);

  test('personal ways: a workspace on GitHub has your name only when you keep it, and it is asked about before anything goes (K43)', async (assert) => {
    await group('share', 'dela'); const workspace = D.require('data/workspace'); const secrets = D.require('api/secrets'); const card = D.require('ui/share/github');
    const config = await workspace.githubConfig(); const real = workspace.pushToGitHub; const sent = []; let made = /** @type {any} */ (null);
    // A workspace with nothing but its manifest is not sent.
    const table = await datasets.create({ name: 'Mängder', columns: [{ name: 'del', type: 'text' }], rows: [['Vägg']] });
    const token = secrets.get(card.GITHUB_KEY);
    try {
      await workspace.setGithubConfig({ repo: 'test/data', branch: 'main', path: 'dataspatium' }); secrets.set(card.GITHUB_KEY, { token: 'good' });
      workspace.pushToGitHub = async (o) => { sent.push(o.author); return { commit: 'c', written: 1, removed: 0 }; };
      await named(async () => {
        for (const choice of ['', 'keep']) {
          const s = stub([], (o) => { const sel = o.body.querySelector && o.body.querySelector('[data-review-issue-author]'); if (sel) { assert.ok(String(sel.getAttribute('label')).includes(ME)); if (choice) pick(o.body, '[data-review-issue-author]', choice); } return true; });
          made = await card.create(s.ctx); document.body.append(made.el); const n = sent.length;
          /** @type {HTMLElement} */ (Array.from(made.el.querySelectorAll('dm-button')).find((x) => x.getAttribute('label') === t('github.push')).querySelector('button')).click();
          await waitFor(() => sent.length > n, 5000, 'the push'); made.destroy(); made.el.remove(); made = null;
        }
      });
      assert.deepEqual(sent, ['', ME]);
      // The manifest itself, as the repository gets it.
      workspace.pushToGitHub = real;
      await named(async () => {
        for (const author of ['', ME]) {
          const fake = D.require('tests/fixtures/github').fake();
          await workspace.pushToGitHub({ token: 'good', message: 'x', author, fetch: fake.fetch });
          assert.equal(JSON.parse(fake.fileOn('main', 'dataspatium/manifest.json')).author, author, 'the manifest');
          const all = Array.from(fake.blobs.values()).map((b) => new TextDecoder().decode(b)); assert.equal(all.some((x) => x.includes(ME)), author === ME, 'in the repository');
        }
      });
    } finally { workspace.pushToGitHub = real; if (made) { made.destroy(); made.el.remove(); } await workspace.setGithubConfig(config); if (token) secrets.set(card.GITHUB_KEY, token); else await secrets.forget(card.GITHUB_KEY); await datasets.remove(table.id); }
    return 'ok';
  }, 60000);

  test('personal ways: a German table\'s names and phone numbers are found by its headings, its values and in running text', async (assert) => {
    await group('share'); const scan = D.require('data/share-scan'); const names = ['Nachname', 'Sachbearbeiterin', 'geprüft von', 'Eigentümer', 'zuständig', 'Rufnummer', 'Bauteil', 'Ort', 'Prüfung'];
    const ds = await datasets.create({ name: 'Liste', columns: names.map((name) => ({ name, type: 'text' })), rows: [['Müller', 'AB', 'cd', 'Wohnbau GmbH', 'Jürgen Müller', '030 1234', 'Außenwand', 'Neue Straße', 'bestanden'], ['Schäfer', 'EF', 'gh', 'Stadt', 'Zur Linden, Sabine', '030 5678', 'Innentür', 'Alter Markt', 'offen'], ['Groß', 'IJ', 'kl', 'Land', 'Wolfgang von Berg', '030 9012', 'Dach', 'Am Tor', 'offen']] });
    try {
      assert.deepEqual(Object.fromEntries((await scan.columnFindings(ds.id)).map((f) => [f.column, f.kind])), { Nachname: 'person', Sachbearbeiterin: 'person', 'geprüft von': 'person', Rufnummer: 'phone', Eigentümer: 'person.maybe', zuständig: 'person' }, 'and nothing of parts, places and checks');
      const texts = { mobile: 'Anruf unter 0171 2345678 ab acht', slash: '0151/12345678', zero: 'Tel. +49 (0)30 1234567', plain: '+49 30 1234567', part: 'Artikel 0171-23 45 6', gtin: '4006381333931', area: 'Raum 0155 mit 12 m²', time: '2026-12-26 11:30' };
      assert.deepEqual((await scan.personalTexts(texts)).sort(), ['mobile', 'plain', 'slash', 'zero']);
      const { maskText } = D.require('data/personal-texts'); assert.equal(await maskText(texts.zero), 'Tel. [***]'); assert.equal(await maskText(texts.mobile), 'Anruf unter [***] ab acht');
    } finally { await datasets.remove(ds.id); }
    return 'ok';
  }, 60000);

  test('personal ways: German tax and social insurance numbers are found in columns and running text, and numbers of cases, articles, phones and places are left alone', async (assert) => {
    await group('share'); const scan = D.require('data/share-scan'); const { maskText } = D.require('data/personal-texts');
    const ds = await datasets.create({ name: 'Personal', columns: ['Steuer-ID', 'Steuernummer', 'Sozialversicherungsnummer', 'Artikel'].map((name) => ({ name, type: 'text' })),
      rows: [['86095742719', '198/815/08152', '65170839J003', '4006381333931'], ['47 036 892 816', '66815/08156', '65 170839 J 003', '4006381333948']] });
    try { assert.deepEqual((await scan.columnFindings(ds.id)).map((f) => [f.column, f.kind, f.detail]), [['Steuer-ID', 'identifier', 'de_idnr'], ['Steuernummer', 'identifier', 'de_stnr'], ['Sozialversicherungsnummer', 'identifier', 'de_svnr']]); } finally { await datasets.remove(ds.id); }
    const texts = { id: 'IdNr. 47 036 892 816 laut Bescheid', plain: '86095742719', sv: 'SV-Nr. 65 170839 J 003', word: 'Steuernummer: 123 456 78901', short: 'St.-Nr. 12/345/67890', printed: 'Bescheid 198/815/08152 vom 3.5.2026', elster: 'unter 9198081508152 geführt' };
    assert.deepEqual((await scan.personalTexts(texts)).sort(), Object.keys(texts).sort());
    assert.equal(await maskText(texts.id), 'IdNr. [***] laut Bescheid'); assert.equal(await maskText(texts.word), 'Steuernummer: [***]'); assert.equal(await maskText(texts.printed), 'Bescheid [***] vom 3.5.2026');
    // The number of the case has a check digit that fits one of Nordrhein-Westfalen, and the place holds a valid Steuer-ID among its decimals.
    const others = { gtin: '4006381333931', order: 'Best.-Nr. 1234567890', case: 'Az. 123/2024/0050', phone: '07121/12345', place: 'POINT(14.86095742719 57.47036892816)', drawing: 'Blatt 198/815/08152/3', digit: '198/815/08153', wrong: '47036892817', room: 'Raum 12/345' };
    assert.deepEqual(await scan.personalTexts(others), []);
    // Without slashes a Steuernummer is found by a word of taxes near it, or by a whole column of them; what lacks its own word is told as a guess.
    const near = { before: 'Finanzamt Berlin 2181508150', after: 'Nummer 19881508152 beim Finanzamt', space: 'Umsatzsteuer 21 815 08150' };
    assert.deepEqual((await scan.personalTexts(near)).sort(), Object.keys(near).sort());
    assert.deepEqual(await scan.personalTexts({ order: 'Bestellung 2181508150', steering: 'Steuerung an 2181508150', case: 'Az. 198/815/08152', plot: 'Flurstück 21/815/08150', article: 'Art.-Nr. 198/815/08152' }), []);
    const tens = []; for (let n = 2181508000; tens.length < 6; n++) if (Number((await (await D.require('data/personal-texts').scratchEngine()).exec('select dm_valid_id(?, ?) and not dm_valid_id(?, ?)', [String(n), 'de_stnr', String(n), 'se_orgnr']))[0].values[0][0])) tens.push(n);
    const more = await datasets.create({ name: 'Guesses', columns: [{ name: 'Spalte', type: 'integer' }, { name: 'Steuernummer', type: 'integer' }, { name: 'Zahl', type: 'integer' }, { name: 'Text', type: 'text' }],
      rows: tens.map((n, i) => [n, n, 2181508000 + i * 7, ['Bescheid 198/815/08152', 'a@example.com und 198/815/08152', 'Steuernummer: 198/815/08152', 'b@example.com', 'ohne', 'nichts'][i]]) });
    try {
      const seen = await scan.inspect(more.id); assert.deepEqual(seen.columns.map((f) => [f.column, f.kind]).sort(), [['Spalte', 'identifier.maybe'], ['Steuernummer', 'identifier']]);
      const text = seen.parts.find((p) => p.column === 'Text'); assert.deepEqual([text.count, text.guess], [4, 2]);
      const said = D.require('ui/share/review').partLabel(text); assert.ok(said.includes(D.t('review.part.guess', { n: '2' })), said); assert.ok(!D.require('ui/share/review').partLabel(Object.assign({}, text, { guess: 0 })).includes(D.t('review.part.guess', { n: '2' })));
    } finally { await datasets.remove(more.id); }
    // The other reviews say it as well: an issue, control points and a change set's values.
    const { withGuess } = D.require('data/personal-texts'); const guess = 'Bescheid 198/815/08152'; const sure = 'a@example.com'; const one = D.t('review.part.guess', { n: '1' });
    assert.equal((await scan.personalTexts({ guess, sure })).guess, 1); assert.equal(withGuess('Text', 0), 'Text'); assert.equal(withGuess('Text.', 1), `Text. ${one}.`);
    const point = await scan.pointFindings([{ title: guess }, { title: sure }]); assert.deepEqual([point.texts, point.guess], [2, 1]);
    const flagged = await scan.personalChanges([{ new: guess }, { new: sure }, { new: 'Wand' }]); assert.deepEqual([flagged.length, flagged.guess], [2, 1]);
    assert.equal(await scan.personalCount(JSON.stringify([guess, sure]), 'dm_personal_guess'), 1);
    const open = async (/** @type {(ctx: any) => Promise<any>} */ ask) => { let said = ''; const labels = (/** @type {any} */ el) => said += Array.from([el, ...el.querySelectorAll('*')], (x) => `${x.getAttribute('label') || ''} ${x.textContent}`).join(' '); await ask({ ui: { dialog: { open: async (/** @type {any} */ o) => { labels(o.body); return false; } } } }); return said; };
    const review = D.require('ui/share/review');
    assert.ok((await open((ctx) => review.issue(ctx, { texts: { title: guess, comment: sure }, server: 'S' }))).includes(one)); assert.ok(!(await open((ctx) => review.issue(ctx, { texts: { comment: sure }, server: 'S' }))).includes(one));
    assert.ok((await open((ctx) => review.points(ctx, { points: [{ title: guess }] }))).includes(one));
    return 'ok';
  }, 60000);

  test('personal ways: columns with people\'s names are found by their values, a column called Namn is named, and things are left alone (K33)', async (assert) => {
    await group('share'); const scan = D.require('data/share-scan');
    const people = [['Anna Lind', 'Berg, Erik', 'Kök', 'Stora Torget', 'Vägg A1'], ['Erik af Berg', 'Lind, Anna', 'Hall', 'Norra Skolan', 'Vägg A2'], ['Karin Ek-Holm', 'Ek, Karin', 'Sovrum', 'Gamla Bron', 'Dörr B']];
    const ds = await datasets.create({ name: 'Lista', columns: ['Namn', 'ansvarar', 'rum', 'plats', 'del'].map((name) => ({ name, type: 'text' })), rows: people });
    const things = await datasets.create({ name: 'Delar', columns: [{ name: 'namn', type: 'text' }], rows: [['Pump 1'], ['Fläkt']] });
    try {
      const found = Object.fromEntries((await scan.columnFindings(ds.id)).map((f) => [f.column, f.kind]));
      assert.deepEqual(found, { Namn: 'person', ansvarar: 'person' }, 'two columns of people and no places or rooms');
      const maybe = await scan.columnFindings(things.id); assert.deepEqual(maybe.map((f) => [f.column, f.kind, scan.columnChoices(f).start]), [['namn', 'person.maybe', 'keep']], 'named, and kept unless the person says otherwise');
      const csv = await (await scan.exportCopy(ds, 'csv', { hash: ['Namn'], drop: ['ansvarar'], mask: [], side: {}, salt: 's' })).blob.text();
      assert.ok(!/Anna|Erik|Karin/.test(csv) && csv.includes('Stora Torget'), csv);
      // People in a model start pseudonymised also before Python runs, and it starts when the person goes on.
      const review = D.require('ui/share/review'); const { bridge } = D.require('data/python-bridge'); const inspect = scan.inspect; const was = [bridge.state, bridge.start]; let started = 0; let start = '';
      const part = (id, begins) => ({ id: 'ifc:' + id, kind: 'ifc.' + id, count: 1, names: ['Anna Lind'], who: ['Anna Lind'], choices: ['keep'], start: 'keep', withPython: { choices: ['keep', 'hash', 'remove'], start: begins }, needsPython: true });
      try {
        bridge.state = 'idle'; bridge.start = async () => { started++; bridge.state = 'ready'; };
        scan.inspect = async () => ({ columns: [], parts: [part('persons', 'hash'), part('header', 'remove')] });
        const s = stub([ds], (o) => { start = o.body.querySelector('[data-review-ifc="persons"]').value; assert.ok(o.body.textContent.includes(t('review.ifc.python.first'))); return true; });
        const got = await review.review(s.ctx, [ds.id]);
        assert.deepEqual([start, started, got.transform[ds.id].ifc], ['hash', 1, { persons: 'hash', header: 'remove' }]);
        const kept = stub([ds], (o) => { for (const k of ['persons', 'header']) pick(o.body, `[data-review-ifc="${k}"]`, 'keep'); return true; }); bridge.state = 'idle';
        assert.deepEqual([(await review.review(kept.ctx, [ds.id])).transform, started], [{}, 1], 'kept without Python');
      } finally { scan.inspect = inspect; [bridge.state, bridge.start] = was; }
    } finally { await datasets.remove(ds.id); await datasets.remove(things.id); }
    return 'ok';
  }, 60000);

  test('personal ways: the export card names what the file gets, asks nothing, and writes it as chosen from a copy (K32)', async (assert) => {
    localStorage.removeItem('dataspatium.export.formats'); await group('share', 'export'); const note = D.require('ui/share/personal-note'); const exporter = D.require('io/export');
    const ds = await datasets.create({ name: 'Kontakter', columns: [{ name: 'Namn', type: 'text' }, { name: 'epost', type: 'text' }, { name: 'notis', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Anna Lind', 'anna@example.se', 'Ring 070-123 45 67', 1], ['Erik Berg', 'erik@example.se', 'Klart', 2], ['Karin Ek', 'karin@example.se', 'Klart', 3]] });
    const plain = await datasets.create({ name: 'Mått', columns: [{ name: 'antal', type: 'integer' }], rows: [[1]] }); const csv = exporter.FORMATS.find((f) => f.id === 'csv');
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    history.replaceState(null, '', location.pathname + location.search);
    const shell = await D.require('app').start(root); const files = shell.ctx.services.files; const download = files.download; const saved = [];
    try {
      const none = note.create(plain, csv, { choice: 'keep' }); await waitFor(() => none.textContent.includes(t('export.personal.none')), 10000, 'nothing found');
      files.download = (blob, name) => { saved.push({ blob, name }); };
      shell.store.set({ selectedId: ds.id }); shell.activate('exportera');
      const item = () => Array.from(root.querySelectorAll('[data-export-personal-item]')).map((x) => x.getAttribute('data-export-personal-item'));
      const seen = () => { const card = root.querySelector('[data-export-personal]'); return JSON.stringify([item(), card && card.getAttribute('data-export-personal'), D.require('ui/share/format-used').get('table'), shell.store.get().selectedId === ds.id, location.hash]); };
      await waitFor(() => item().length === 3, 15000, 'what the file gets').catch((e) => { throw new Error(e.message + ': ' + seen()); }); assert.deepEqual(item().sort(), ['Namn', 'epost', 'text:notis']);
      const run = async (choice) => {
        if (choice) pick(root, '[data-export-personal-choice]', choice); const n = saved.length;
        /** @type {HTMLElement} */ (root.querySelector('[data-course="export"] button')).click();
        await waitFor(() => saved.length > n, 20000, 'the file'); assert.ok(!document.querySelector('dialog[open]'), 'nothing asked'); return saved[n].blob.text();
      };
      const asIs = await run(''); assert.ok(asIs.includes('Anna Lind') && asIs.includes('anna@example.se') && asIs.includes('070-123 45 67'), 'as it is unless chosen');
      const hashed = await run('hash'); assert.ok(!/Anna|Erik|Karin|@example|070-123/.test(hashed) && /Namn/.test(hashed) && /epost/.test(hashed), hashed);
      const gone = await run('remove'); assert.ok(!/Namn|epost|Anna|@example|070-123/.test(gone) && /antal/.test(gone), gone);
      const at = (await datasets.columns(ds.id)).map((c) => c.name); assert.deepEqual([at, (await datasets.allRows(ds.id))[0][0]], [['Namn', 'epost', 'notis', 'antal'], 'Anna Lind'], 'the dataset is as it was');
    } finally { files.download = download; history.replaceState(null, '', location.pathname + location.search); root.remove(); await datasets.remove(ds.id); await datasets.remove(plain.id); }
    return 'ok';
  }, 90000);
})();

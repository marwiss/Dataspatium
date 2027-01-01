// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for the review before sharing: findings and the transformed copy (hashed or dropped columns). */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const review = D.require('ui/share/review');
  const query = D.require('data/query');

  test('review: identity numbers, e-mail and phone columns are found; the shared copy is hashed or stripped while the dataset stays', async (assert) => {
    const csv = 'personnummer;epost;telefon;ort\n19121212-1212;a@example.se;070-1234567;Umeå\n19900101-0017;c@example.se;08-123456;Luleå\n';
    const ds = await D.require('io/import').run(new File([csv], 'granskning.csv', { type: 'text/csv' }), {}, null, 'Granskningstest');
    let copy = null;
    try {
      const found = await review.findings(ds.id);
      const kinds = Object.fromEntries(found.map((f) => [f.column, f.kind]));
      assert.equal(kinds.personnummer, 'identifier', 'identity numbers found: ' + JSON.stringify(found));
      assert.equal(kinds.epost, 'email');
      assert.equal(kinds.telefon, 'phone');
      assert.ok(!kinds.ort, 'a place name is not flagged');
      const scanned = await review.scan([ds.id]);
      assert.deepEqual(scanned.unread, []);
      assert.equal(scanned.found.get(ds.id).columns.length, 3);
      assert.ok(review.summary({ [ds.id]: { hash: ['personnummer'], drop: ['epost'] } }).length > 0, 'summary text');

      const bytes = await datasets.exportBytesTransformed(ds.id, { drop: ['epost'], hash: ['personnummer'], salt: 'testsalt' });
      copy = await datasets.importBytes(bytes, { name: 'Granskningskopia' });
      const copyCols = (await datasets.columns(copy.id)).map((c) => c.name);
      assert.deepEqual(copyCols, ['personnummer', 'telefon', 'ort'], 'e-mail column dropped, order kept');
      const rows = await query.select(copy.id, 'select personnummer, telefon, ort from data order by rowid', { limit: 10 });
      assert.equal(rows.values.length, 2);
      assert.ok(rows.values.every((r) => /^[0-9a-f]{16}$/.test(String(r[0]))), 'identity numbers hashed: ' + rows.values.map((r) => r[0]).join(','));
      assert.ok(rows.values[0][0] !== rows.values[1][0], 'different inputs give different codes');
      assert.equal(rows.values[0][1], '070-1234567', 'phone kept as chosen');
      assert.equal(rows.values[1][2], 'Luleå');
      const again = await datasets.importBytes(await datasets.exportBytesTransformed(ds.id, { hash: ['personnummer'], salt: 'testsalt' }), { name: 'Kopia 2' });
      const rows2 = await query.select(again.id, 'select personnummer from data order by rowid', { limit: 10 });
      assert.deepEqual(rows2.values.map((r) => r[0]), rows.values.map((r) => r[0]), 'same salt gives the same codes');
      await datasets.remove(again.id);
      // The original is untouched.
      const original = await query.select(ds.id, 'select personnummer, epost from data order by rowid', { limit: 10 });
      assert.equal(original.values[0][0], '19121212-1212');
      assert.equal(original.values[0][1], 'a@example.se');
      assert.equal((await datasets.columns(ds.id)).length, 4);
      const unchanged = await datasets.exportBytesTransformed(ds.id, {});
      assert.ok(unchanged.byteLength > 0, 'no choices: plain export');
      return 'ok';
    } finally {
      if (copy) await datasets.remove(copy.id);
      await datasets.remove(ds.id);
    }
  });

  test('review: e-mail and phone columns start on codes as names do, and what is shared without a change holds none of them (P-2383)', async (assert) => {
    const shareScan = D.require('data/share-scan');
    const ds = await datasets.create({ name: 'Medlemslista', columns: ['Namn', 'Epost', 'Telefon', 'Ort'].map((name) => ({ name, type: 'text' })), rows: [['Anna Lind', 'anna@exempel.se', '070-1234567', 'Byn'], ['Erik Berg', 'erik@exempel.se', '070-7654321', 'Staden']] });
    const ctx = { store: { get: () => ({ datasets: [ds], trash: [] }) }, ui: { dialog: { open: async () => true } } };
    try {
      const starts = Object.fromEntries((await shareScan.columnFindings(ds.id)).map((f) => [f.column, shareScan.columnChoices(f).start]));
      assert.deepEqual([starts.Namn, starts.Epost, starts.Telefon, 'Ort' in starts], ['hash', 'hash', 'hash', false]);
      const out = await review.review(ctx, [ds.id]);
      const csv = await (await shareScan.exportCopy(ds, 'csv', out.transform[ds.id])).blob.text();
      assert.ok(!/Anna|Erik|@|070-|1234567|7654321/.test(csv) && /Epost/.test(csv) && csv.includes('Staden'), csv);
      return 'ok';
    } finally { await datasets.remove(ds.id); }
  });

  test('review: the choices stand first, one line says what to look for, and the rest is folded (G2)', async (assert) => {
    const ds = await datasets.create({ name: 'Boende', columns: ['namn', 'e-post'].map((name) => ({ name, type: 'text' })), rows: [['Anna Lind', 'anna@exempel.invalid'], ['Bo Ek', 'bo@exempel.invalid']] }); const t = D.t;
    const specs = /** @type {any[]} */ ([]); const ctx = { store: { get: () => ({ datasets: [ds], trash: [] }) }, ui: { dialog: { open: async (/** @type {any} */ spec) => { specs.push(spec); return false; } } } };
    try {
      assert.equal(await review.review(ctx, [ds.id], { to: { kind: 'bundle' } }), null); const body = specs[0].body; const how = body.querySelector('[data-review-how]'); const log = body.querySelector('[data-review-log]'); const picks = Array.from(body.querySelectorAll('dm-select'));
      assert.ok(!how.open && ['review.help', 'review.note', 'review.note.log', 'review.note.extras'].every((key) => how.textContent.includes(t(key))), 'nothing is lost');
      const front = body.textContent.replace(how.textContent, ''); assert.ok(front.includes(t('review.short')) && !front.includes(t('review.help')), front); assert.equal(picks.length, 2); assert.ok(picks[0].compareDocumentPosition(how) & Node.DOCUMENT_POSITION_FOLLOWING);
      assert.equal(log.hidden, false, 'codes change the copy, so its log stays behind');
      const pick = (/** @type {any} */ el, /** @type {string} */ v) => { el.value = v; el.dispatchEvent(new Event('change')); }; pick(picks[0], 'keep'); assert.equal(log.hidden, false); pick(picks[1], 'keep'); assert.equal(log.hidden, true, 'nothing is changed'); pick(picks[0], 'drop'); assert.equal(log.hidden, false);
      return 'ok';
    } finally { await datasets.remove(ds.id); }
  });

  test('review: a page of a dataset has no original files with it, so it asks nothing about them (G92)', async (assert) => {
    const shareScan = D.require('data/share-scan');
    const inspect = shareScan.inspect;
    const opened = [];
    const ctx = { store: { get: () => ({ datasets: [{ id: 'd1', name: 'Graf' }] }) }, ui: { dialog: { open: async (spec) => { opened.push(spec); return false; } } } };
    shareScan.inspect = async () => ({ columns: [], parts: [{ id: 'originals', kind: 'originals', count: 1, names: ['nat.graphml'], choices: ['keep', 'remove'], start: 'keep' }] });
    try {
      assert.deepEqual((await review.review(ctx, ['d1'], { to: { kind: 'page' } })).transform, {}, 'nothing to ask');
      assert.equal(opened.length, 0);
      assert.equal(await review.review(ctx, ['d1'], { to: { kind: 'bundle' } }), null, 'a package has them');
      assert.ok(Array.from(opened[0].body.querySelectorAll('dm-select')).some((x) => String(x.getAttribute('label')).includes('nat.graphml')), 'and names them');
    } finally { shareScan.inspect = inspect; }
    return 'ok';
  });

  test('review: a dataset the review could not read is named on the way out, and a cancel stops it', async (assert) => {
    const gone = { id: 'no-such-dataset', name: 'Trasig <b>fil</b>' };
    const shown = [];
    let answer = false;
    const ctx = { store: { get: () => ({ datasets: [gone] }) }, ui: { dialog: { open: async (spec) => { shown.push(spec); return answer; } } } };
    const shareScan = D.require('data/share-scan');
    const inspect = shareScan.inspect;
    shareScan.inspect = async () => { throw new Error('cannot be read'); };
    try {
      assert.equal(await review.review(ctx, [gone.id]), null, 'a cancel stops the sharing');
      assert.equal(await review.warn(ctx, [gone.id]), false, 'and the push of a workspace');
      for (const spec of shown) {
        const block = spec.body.querySelector('[data-review-unread="1"]');
        assert.ok(block && block.querySelector('li').textContent === gone.name && !block.querySelector('b'), 'the dataset is named, as text');
        assert.equal(spec.actions[1].label, D.require('ui/i18n').t('review.sensitivity.continue'), 'going on is said to be in spite of it');
      }
      assert.equal(shown.length, 2);
      answer = true;
      assert.ok(await review.review(ctx, [gone.id]), 'the person may share it anyway');
    } finally { shareScan.inspect = inspect; }
    return 'ok';
  });

  test('review: columns that name people, as the observers in species data, are proposed to be pseudonymised', async (assert) => {
    const csv = 'scientificName;recordedBy;Reported_By;antal\nBarbarea vulgaris;Kim Ek;Kim Ek;1\nParthenocissus;Alex Berg;Alex Berg;2\n';
    const ds = await D.require('io/import').run(new File([csv], 'fynd.csv', { type: 'text/csv' }), {}, null, 'Artfynd');
    try {
      const found = await review.findings(ds.id);
      const kinds = Object.fromEntries(found.map((f) => [f.column, f.kind]));
      const cols = (await datasets.columns(ds.id)).map((c) => c.name);
      const recorded = cols.find((c) => /recorded/i.test(c)); const reported = cols.find((c) => /reported/i.test(c));
      assert.equal(kinds[recorded], 'person', 'the observer: ' + JSON.stringify(found));
      assert.equal(kinds[reported], 'person', 'the reporter');
      assert.ok(!kinds.scientificName && !Object.keys(kinds).some((k) => /scientific/i.test(k)), 'a species name is no person');
      const offer = D.require('data/share-scan').columnChoices({ column: recorded, kind: 'person' });
      assert.equal(offer.start, 'hash', 'pseudonymised unless the user chooses otherwise');
      return 'ok';
    } finally { await datasets.remove(ds.id); }
  });

  test('review: who made, changed and has an issue are proposed to be pseudonymised in a table of issues (P-1897)', async (assert) => {
    const csv = 'title;creation_author;modified_author;assigned_to;topic_status\nHål saknas;Kim Ek;Alex Berg;Kim Ek;Open\nDörr;Alex Berg;Alex Berg;Kim Ek;Closed\n';
    const ds = await D.require('io/import').run(new File([csv], 'arenden.csv', { type: 'text/csv' }), {}, null, 'Ärenden');
    try {
      const kinds = Object.fromEntries((await review.findings(ds.id)).map((f) => [f.column, f.kind]));
      for (const name of ['creation_author', 'modified_author', 'assigned_to']) assert.equal(kinds[name], 'person', name);
      assert.ok(!kinds.topic_status && !kinds.title, 'the status and the title are no persons');
      return 'ok';
    } finally { await datasets.remove(ds.id); }
  });

  test('review: the name the app writes as the sender is asked about on its own, and goes only when it is kept (P-1897)', async (assert) => {
    const ds = await datasets.create({ name: 'Trädlista', columns: [{ name: 'art', type: 'text' }], rows: [['Tall'], ['Gran']] });
    const bodies = []; let keep = false; let yes = true;
    const ctx = { store: { get: () => ({ datasets: [ds], trash: [] }) }, ui: { dialog: { open: async (o) => {
      bodies.push(o.body); const sel = o.body.querySelector('[data-review-sender]');
      if (keep) { sel.value = 'keep'; sel.dispatchEvent(new Event('change')); }
      return yes;
    } } } };
    try {
      assert.equal((await review.review(ctx, [ds.id], { author: 'Dataspatium' })).author, 'Dataspatium', 'the app\'s own name needs no question');
      assert.equal((await review.review(ctx, [ds.id], { author: '' })).author, ''); assert.equal(bodies.length, 0);
      const out = await review.review(ctx, [ds.id], { author: 'Kim Ek' });
      assert.equal(bodies.length, 1, 'asked although the dataset holds nothing'); assert.equal(out.author, '', 'taken out unless kept');
      keep = true; assert.equal((await review.review(ctx, [ds.id], { author: 'Kim Ek' })).author, 'Kim Ek');
      yes = false; assert.equal(await review.review(ctx, [ds.id], { author: 'Kim Ek' }), null, 'a cancel stops it');
    } finally { await datasets.remove(ds.id); }
  });

  test('review: a library file goes with its texts cleaned and without the author unless the person keeps them (P-1897)', async (assert) => {
    let bodies = []; let pick = /** @type {Record<string, string>} */ ({});
    const ctx = { ui: { dialog: { open: async (o) => { bodies.push(o.body); for (const [q, v] of Object.entries(pick)) { const el = o.body.querySelector(q); el.value = v; el.dispatchEvent(new Event('change')); } return true; } } } };
    const items = [{ kind: 'script', name: 'Hämta', content: { kind: 'script', language: 'r', name: 'Hämta', code: '# fråga kim@example.se\n1' } }, { kind: 'flow', name: 'Rent', content: { steps: [] } }];
    const out = await review.entries(ctx, items, { author: 'Kim Ek', name: 'Mitt' });
    assert.equal(bodies[0].getAttribute('data-review-entries'), '1', 'only the entry that holds something is asked about');
    assert.ok(out.author === '' && out.items.length === 2 && !JSON.stringify(out.items).includes('kim@example.se') && out.items[0].content.code.endsWith('\n1'), JSON.stringify(out));
    assert.ok(items[0].content.code.includes('kim@example.se'), 'what the person has is left as it was');
    pick = { '[data-review-entry="Hämta"]': 'omit', '[data-review-sender]': 'keep' };
    const less = await review.entries(ctx, items, { author: 'Kim Ek', name: 'Mitt' }); assert.deepEqual([less.author, less.items.map((x) => x.name)], ['Kim Ek', ['Rent']]);
    bodies = []; assert.equal((await review.entries(ctx, [items[1]], { author: '', name: 'Mitt' })).items.length, 1); assert.equal(bodies.length, 0, 'nothing to ask, nothing shown');
  });

  test('review: a copy that leaves does not tell who shared it before, nor of comments that were taken away (P-1897)', async (assert) => {
    const comments = D.require('data/comments'); const shareScan = D.require('data/share-scan'); const before = await comments.author();
    const ds = await datasets.create({ name: 'Loggnamn', columns: [{ name: 'art', type: 'text' }], rows: [['Tall']] });
    let copy = null;
    try {
      await comments.setAuthor('Kim Ek');
      await datasets.appendLog(await datasets.ensureOpen(ds.id), 'received', { name: 'Underlag', author: 'Alex Berg' });
      const gone = await comments.add(ds.id, { text: 'Borttagen sedan' }); await comments.add(ds.id, { text: 'Kvar' }); await comments.remove(ds.id, gone.id);
      const told = JSON.stringify(await D.require('data/changelog').forDatasets([ds.id])); assert.ok(told.includes('Kvar') && !told.includes('Borttagen sedan'), told);
      copy = await datasets.importBytes(await shareScan.copy(ds.id, {}), { name: 'Loggkopia' });
      const log = JSON.stringify(await datasets.log(copy.id));
      assert.ok(log.includes('Underlag') && !log.includes('Alex Berg'), 'from which package, not from whom: ' + log);
      assert.ok(log.includes('Kvar') && !log.includes('Borttagen sedan'), log);
      assert.ok(JSON.stringify(await datasets.log(ds.id)).includes('Alex Berg'), 'the dataset itself is left as it was');
    } finally { await comments.setAuthor(before); if (copy) await datasets.remove(copy.id); await datasets.remove(ds.id); }
  });

  test('review: a bundle carries charts and notebooks of the chosen datasets only, and their personal data and names are cleaned', async (assert) => {
    const imports = D.require('io/import');
    const charts = D.require('viz/charts');
    const notebooks = D.require('analysis/notebooks');
    const workspace = D.require('data/workspace');
    const shareScan = D.require('data/share-scan');
    const zip = D.require('platform/storage/zip');
    const csv = 'ort;antal\nUmeå;3\nLuleå;4\n';
    const chosen = await imports.run(new File([csv], 'kontakt anna@example.se.csv', { type: 'text/csv' }), {}, null, 'Lista till anna@example.se');
    const other = await imports.run(new File([csv], 'annan.csv', { type: 'text/csv' }), {}, null, 'Annan lista');
    const made = { charts: [], notebooks: [], lists: /** @type {string[]} */ ([]) };
    try {
      const mine = await charts.save(Object.assign(charts.create('vega', await datasets.get(chosen.id), 'Fråga sven@example.se'), {}));
      const theirs = await charts.save(Object.assign(charts.create('vega', await datasets.get(other.id), 'Annat diagram'), {}));
      made.charts.push(mine.id, theirs.id);
      const book = notebooks.create('Anteckningar', await datasets.get(chosen.id));
      book.cells = [{ type: 'text', source: 'Ring Kim', outputs: [] }, { type: 'sql', source: 'select 1', outputs: [{ kind: 'text', text: 'svar från kim@example.se' }] }];
      const savedBook = await notebooks.save(book);
      made.notebooks.push(savedBook.id);
      // Saved lists follow with their dataset too, and what they ask for may name a person.
      const lists = D.require('data/lists');
      const list = await lists.save({ name: 'Brev', datasetId: chosen.id, text: 'eva@example.se', filters: [{ column: 'ort', value: 'Umeå' }] });
      const otherList = await lists.save({ name: 'Annan', datasetId: other.id, text: 'x' });
      made.lists = [list.id, otherList.id];
      const include = { charts: true, dashboards: true, documents: true, notebooks: true, scripts: true };
      // The review lists what would follow: the chart and the notebook of the chosen dataset, not the other chart.
      const found = await shareScan.extras([chosen.id], include);
      const paths = found.map((x) => x.path);
      assert.ok(paths.includes(`charts/${mine.id}.viz.json`), 'the chart with an e-mail address: ' + paths.join(', '));
      assert.ok(paths.includes(`notebooks/${savedBook.id}.nb.json`), 'the notebook with an address in its output');
      assert.ok(!paths.some((x) => x.includes(theirs.id)), 'a chart of a dataset not chosen is not part of the bundle');
      assert.ok(paths.includes(`lists/${list.id}.list.json`) && !paths.some((x) => x.includes(otherList.id)), 'the list with an address in its search, not the other dataset\'s');
      const nb = found.find((x) => x.kind === 'notebook');
      assert.deepEqual(nb.choices, ['mask', 'strip', 'omit', 'keep']);
      assert.equal(nb.start, 'mask', 'masked unless the user chooses otherwise');
      // The name and the file name of the chosen dataset hold an address too.
      const inspected = await shareScan.inspect(chosen.id);
      assert.ok(inspected.parts.some((x) => x.kind === 'filename'), 'the name is flagged: ' + JSON.stringify(inspected.parts.map((x) => x.kind)));
      const extras = { [`charts/${mine.id}.viz.json`]: 'mask', [`notebooks/${savedBook.id}.nb.json`]: 'strip', [`lists/${list.id}.list.json`]: 'mask' };
      const res = await workspace.bundle({ name: 'Granskat paket', datasetIds: [chosen.id], include, author: '', message: '', transform: { [chosen.id]: { drop: [], hash: [], mask: [], side: {}, filename: true } }, extras });
      const files = await zip.readZip(new Uint8Array(await res.blob.arrayBuffer()));
      const text = (name) => new TextDecoder().decode(files[name]);
      const chartText = text(`charts/${mine.id}.viz.json`);
      assert.ok(!chartText.includes('sven@example.se') && chartText.includes('[***]'), 'the chart title masked');
      assert.ok(!Object.keys(files).some((x) => x.includes(theirs.id)), 'the other chart stayed behind');
      const listOut = JSON.parse(text(`lists/${list.id}.list.json`));
      assert.ok(!listOut.text.includes('eva@example.se') && listOut.filters[0].value === 'Umeå' && !Object.keys(files).some((x) => x.includes(otherList.id)), 'the list masked, the other left: ' + JSON.stringify(listOut));
      const bookOut = JSON.parse(text(`notebooks/${savedBook.id}.nb.json`));
      assert.ok(bookOut.cells.every((c) => !c.outputs.length), 'the saved outputs removed');
      const manifest = JSON.parse(text('manifest.json'));
      assert.ok(manifest.datasets.every((d) => !String(d.name).includes('anna@example.se')), 'the name masked in the list: ' + manifest.datasets.map((d) => d.name).join(', '));
      const dsFile = Object.keys(files).find((x) => x.startsWith('datasets/'));
      const back = await datasets.importBytes(files[dsFile].slice().buffer, { name: 'Tillbaka' }, { quiet: true });
      const meta = await datasets.get(back.id);
      assert.ok(!JSON.stringify(meta.source || {}).includes('anna@example.se'), 'the file name masked in the copy: ' + JSON.stringify(meta.source));
      await datasets.remove(back.id, { quiet: true });
      // A filter holds a value of its column: where the review changes a column, the lists of that dataset stay behind.
      const hashed = await workspace.bundle({ name: 'Pseudonymiserat', datasetIds: [chosen.id], include, author: '', message: '', transform: { [chosen.id]: { drop: [], hash: ['ort'], mask: [], side: {} } }, extras: {} });
      assert.ok(!Object.keys(await zip.readZip(new Uint8Array(await hashed.blob.arrayBuffer()))).some((x) => x.startsWith('lists/')), 'no list with the values the review took away');
      // Leaving a notebook out takes it out of the bundle.
      const res2 = await workspace.bundle({ name: 'Utan bok', datasetIds: [chosen.id], include, author: '', message: '', transform: {}, extras: { [`notebooks/${savedBook.id}.nb.json`]: 'omit' } });
      const files2 = await zip.readZip(new Uint8Array(await res2.blob.arrayBuffer()));
      assert.ok(!Object.keys(files2).some((x) => x.startsWith('notebooks/')), 'the notebook left out');
      assert.ok(Object.keys(files2).some((x) => x.startsWith('charts/')), 'the chart kept as it was');
      return 'ok';
    } finally {
      for (const id of made.charts) await charts.remove(id).catch(() => {});
      for (const id of made.notebooks) await notebooks.remove(id).catch(() => {});
      for (const id of made.lists) await D.require('data/lists').remove(id).catch(() => {});
      await datasets.remove(chosen.id);
      await datasets.remove(other.id);
    }
  }, 60000);

  test('review: what is made of a dataset marked sensitive or internal is marked as the strictest of them, and what takes such data in later too', async (assert) => {
    const made = /** @type {any[]} */ ([]); const table = async (/** @type {string} */ name, /** @type {any} */ source) => { const m = await datasets.create({ name, columns: [{ name: 'ort', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Lund', 1]], source: source || null }); made.push(m); return m.id; };
    const level = async (/** @type {string} */ id) => (await datasets.get(id)).sensitivity || '';
    try {
      const [sens, inner, open, none] = [await table('Känslig'), await table('Intern'), await table('Öppen'), await table('Ingen')];
      await datasets.updateMeta(sens, { sensitivity: 'sensitive' }); await datasets.updateMeta(inner, { sensitivity: 'internal' }); await datasets.updateMeta(open, { sensitivity: 'open' });
      const one = await datasets.createFromQuery(sens, 'select ort from data', { name: 'Urval' }); made.push(one); assert.equal(await level(one.id), 'sensitive', 'a selection');
      assert.equal(await level(await table('Två', { kind: 'derived', from: [inner, open] })), 'internal', 'the strictest of two');
      assert.equal(await level(await table('Läst', { kind: 'derived', read: [open, sens] })), 'sensitive', 'what only was read');
      assert.equal(await level(await table('Av öppen', { kind: 'derived', from: open })), '', 'an open one says nothing of what is made of it');
      const both = await D.ensure(['recipes'], () => D.require('data/derive').append([none, sens], 'Båda')); made.push(both); assert.equal(await level(both.id), 'sensitive', 'two put together');
      await datasets.tieTo(none, [inner]); assert.equal(await level(none), 'internal', 'a table that takes in rows of another'); await datasets.tieTo(sens, [inner]); assert.equal(await level(sens), 'sensitive', 'never less strict than it was');
      await datasets.updateMeta(one.id, { sensitivity: '' }); assert.equal(await level(one.id), '', 'the person may still say otherwise');
    } finally { for (const d of made) await datasets.remove(d.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('review: what was made of a sensitive dataset before the mark was passed on is named with what it was made of, and is not changed', async (assert) => {
    // As the app wrote them before: the source says what they were made of, and they have no mark.
    const d = (/** @type {string} */ id, /** @type {any} */ source, /** @type {string} */ sensitivity = '') => ({ id: 'ds_' + id, name: id, source, sensitivity });
    const list = [d('kallan00001', null, 'sensitive'), d('urvalet0001', { kind: 'derived', from: 'ds_kallan00001' }), d('igen0000001', { kind: 'derived', from: ['ds_urvalet0001'] }), d('intern00001', null, 'internal'), d('avintern001', { kind: 'derived', from: 'ds_intern00001' }), d('fri00000001', { kind: 'file', name: 'a.csv' }), d('borta000001', { kind: 'derived', from: 'ds_finnsinte1' }), d('ring0000001', { kind: 'derived', from: 'ds_ring0000002' }), d('ring0000002', { kind: 'derived', from: 'ds_ring0000001' }), d('bada0000001', { kind: 'derived', from: 'ds_kallan00001' }, 'internal')];
    const shown = /** @type {any[]} */ ([]); const ctx = { store: { get: () => ({ datasets: list }) }, ui: { dialog: { open: async (/** @type {any} */ spec) => { shown.push(spec); return false; } } } };
    const named = (/** @type {boolean} */ open) => review.marked(ctx, list.map((x) => x.id), open).map((/** @type {any} */ x) => `${x.name} ${x.level}${x.from ? ' of ' + x.from : ''}`);
    assert.deepEqual(named(false), ['kallan00001 sensitive', 'urvalet0001 sensitive of kallan00001', 'igen0000001 sensitive of kallan00001', 'bada0000001 sensitive of kallan00001'], 'on every way out');
    assert.deepEqual(named(true), ['kallan00001 sensitive', 'urvalet0001 sensitive of kallan00001', 'igen0000001 sensitive of kallan00001', 'intern00001 internal', 'avintern001 internal of intern00001', 'bada0000001 sensitive of kallan00001'], 'and on the way to anyone');
    const made = /** @type {any[]} */ ([]);
    try {
      const src = await datasets.create({ name: 'Källan', columns: [{ name: 'ort', type: 'text' }], rows: [['Lund']] }); made.push(src); const one = await datasets.createFromQuery(src.id, 'select ort from data', { name: 'Urval' }); made.push(one);
      await datasets.updateMeta(src.id, { sensitivity: 'sensitive' }); list.splice(0, list.length, ...await Promise.all(made.map((x) => datasets.get(x.id))));
      assert.equal(await review.review(ctx, [one.id]), null, 'cancelled'); assert.equal(shown.length, 1, 'the dialog is shown though nothing else is to choose');
      const row = shown[0].body.querySelector(`[data-review-sensitive-id="${one.id}"]`); assert.ok(row && row.textContent.includes('Källan'), row ? row.textContent : 'not named');
      assert.equal((await datasets.get(one.id)).sensitivity || '', '', 'the dataset is as it was');
      // The mark is offered, and given when the person says so.
      const give = row.querySelector('[data-review-sensitive-give]'); assert.ok(give, 'the mark is offered'); (give.querySelector('button') || give).click();
      for (let i = 0; i < 100 && row.querySelector('[data-review-sensitive-give]'); i++) await new Promise((r) => setTimeout(r, 30));
      assert.equal((await datasets.get(one.id)).sensitivity, 'sensitive', 'marked by the person'); assert.ok(!row.querySelector('[data-review-sensitive-give]') && !row.textContent.includes('Källan'), row.textContent);
      // One that the person has judged otherwise is named, and not asked about again.
      await datasets.updateMeta(one.id, { sensitivity: 'open' }); list.splice(0, list.length, ...await Promise.all(made.map((x) => datasets.get(x.id))));
      await review.review(ctx, [one.id]); assert.ok(shown[1].body.querySelector(`[data-review-sensitive-id="${one.id}"]`) && !shown[1].body.querySelector('[data-review-sensitive-give]'), 'the answer stands');
    } finally { for (const x of made) await datasets.remove(x.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('review: a dataset marked sensitive is named on every way out and an internal one on the way to anyone, the mark is kept in the file, and cancelling stops the sharing', async (assert) => {
    const t = D.require('ui/i18n').t;
    const csv = 'ort;antal\nUmeå;3\nLuleå;4\n';
    const made = [];
    try {
      for (const name of ['Känslig', 'Intern', 'Öppen']) made.push(await D.require('io/import').run(new File([csv], name + '.csv', { type: 'text/csv' }), {}, null, 'Känslighetsprov ' + name));
      const [sens, inner, open] = made;
      await datasets.updateMeta(sens.id, { sensitivity: 'sensitive' });
      await datasets.updateMeta(inner.id, { sensitivity: 'internal' });
      await datasets.updateMeta(open.id, { sensitivity: 'open' });
      assert.equal((await datasets.get(sens.id)).sensitivity, 'sensitive', 'kept in the file\'s _meta');
      let refused = false;
      try { await datasets.updateMeta(open.id, { sensitivity: 'hemlig' }); } catch (_e) { refused = true; }
      assert.ok(refused, 'an unknown level is refused');
      const list = await Promise.all(made.map((d) => datasets.get(d.id)));
      const ids = made.map((d) => d.id);
      /** What the dialog was shown, and the answer it gives. */
      const shown = []; let answer = true;
      const ctx = { store: { get: () => ({ datasets: list }) }, ui: { dialog: { open: async (spec) => { shown.push({ title: spec.title, body: spec.body, label: spec.actions[1].label }); return answer; } } } };
      assert.deepEqual(review.marked(ctx, ids).map((d) => d.id), [sens.id], 'the sensitive one on every way');
      assert.deepEqual(review.marked(ctx, ids, true).map((d) => d.id), [sens.id, inner.id], 'and the internal one on the way to anyone');
      const out = await review.review(ctx, ids);
      assert.ok(out && Object.keys(out.transform).length === 0, 'nothing to change in the copies');
      assert.equal(shown.length, 1, 'the dialog is shown though nothing holds personal data');
      const block = shown[0].body.querySelector('[data-review-sensitive]');
      assert.equal(block.getAttribute('data-review-sensitive'), '1');
      assert.ok(block.querySelector(`[data-review-sensitive-id="${sens.id}"]`).textContent.includes(t('sensitivity.sensitive')), 'named with its level');
      assert.equal(shown[0].label, t('review.sensitivity.continue'), 'Dela ändå');
      await review.review(ctx, ids, { open: true });
      assert.equal(shown[1].body.querySelector('[data-review-sensitive]').getAttribute('data-review-sensitive'), '2', 'the internal one too on the way to anyone');
      shown.length = 0;
      assert.ok(await review.review(ctx, [open.id, inner.id]), 'nothing to say about the open and internal ones on a way to the project');
      assert.equal(shown.length, 0, 'and no dialog');
      answer = false;
      assert.equal(await review.review(ctx, [sens.id]), null, 'a cancel stops the sharing');
      assert.equal(await review.warn(ctx, [sens.id]), false, 'also where nothing can be changed');
      answer = true;
      assert.equal(await review.warn(ctx, [sens.id]), true);
      return 'ok';
    } finally {
      for (const d of made) await datasets.remove(d.id).catch(() => {});
    }
  }, 60000);
  test('review: a model under a share-alike licence is named on the way out, with its licence and source', async (assert) => {
    const t = D.require('ui/i18n').t;
    const made = await D.require('io/import').run(new File(['ort;antal\nUmeå;3\n'], 'Delalika.csv', { type: 'text/csv' }), {}, null, 'Delalika prov');
    try {
      const source = { kind: 'preset', shareAlike: true, license: 'CC BY-SA 4.0', attribution: 'Nordic Innovation' };
      const ds = Object.assign({}, await datasets.get(made.id), { source });
      const shown = [];
      const ctx = { store: { get: () => ({ datasets: [ds] }) }, ui: { dialog: { open: async (spec) => { shown.push(spec.body); return true; } } } };
      assert.ok(await review.review(ctx, [ds.id]), 'the way goes on');
      const block = shown[0] && shown[0].querySelector('[data-review-share-alike]');
      assert.ok(block && block.getAttribute('data-review-share-alike') === '1', 'the dialog is shown though nothing else is said');
      assert.equal(block.textContent, t('license.sharealike', { name: 'Delalika prov', license: 'CC BY-SA 4.0', attribution: 'Nordic Innovation' }));
      assert.ok(await review.warn(ctx, [ds.id], { to: { server: 'Servern', project: 'Huset' } }));
      assert.ok(shown[1].querySelector('[data-review-share-alike]'), 'also where nothing can be changed');
      shown.length = 0;
      const plain = Object.assign({}, ds, { source: { kind: 'file' } });
      assert.ok(await review.review({ store: { get: () => ({ datasets: [plain] }) }, ui: ctx.ui }, [ds.id]));
      assert.equal(shown.length, 0, 'nothing to say about another licence');
      return 'ok';
    } finally { await datasets.remove(made.id).catch(() => {}); }
  }, 60000);
  test('review: Tillbaka opens the box that came before it as it was left, and what was chosen in the review stands (D4)', async (assert) => {
    const t = D.t; await D.ensure(['share']); const ui = Object.assign({}, D.require('ui/overlays'), { button: D.require('ui/basic').button }); const made = []; const left = /** @type {any[]} */ ([]);
    const people = async (/** @type {string} */ name) => { const ds = await datasets.create({ name, columns: ['namn', 'e-post'].map((x) => ({ name: x, type: 'text' })), rows: [['Anna Lind', 'anna@exempel.invalid'], ['Bo Ek', 'bo@exempel.invalid']] }); made.push(ds.id); return ds; };
    const waitFor = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { for (let i = 0; i < 400; i++) { const v = fn(); if (v) return v; await new Promise((r) => { setTimeout(r, 25); }); } throw new Error('timeout waiting for ' + what); };
    const shown = (/** @type {string} */ title) => waitFor(() => Array.from(document.querySelectorAll('dialog[open]')).find((d) => d.querySelector('h2').textContent === title), title);
    const press = (/** @type {any} */ dlg, /** @type {string} */ label) => { const b = Array.from(dlg.querySelectorAll('.dm-dialog-actions button')).find((/** @type {any} */ x) => x.textContent.trim() === label); assert.ok(b, label); /** @type {any} */ (b).click(); };
    const set = (/** @type {any} */ el, /** @type {any} */ v) => { if (typeof v === 'boolean') el.checked = v; else el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); };
    try {
      const a = await people('Boende norr'); const b = await people('Boende söder'); const list = [a, b];
      const files = { safeName: (/** @type {string} */ n, /** @type {string} */ x) => `${n}.${x}`, download: (/** @type {Blob} */ blob, /** @type {string} */ name) => left.push([name, blob]) };
      const ctx = { ui, store: { get: () => ({ datasets: list, trash: [] }), set() {} }, shell: { log() {}, setStatus() {} }, services: { files, exporter: D.require('io/export'), workspace: D.require('data/workspace') } };
      // Without a box before it there is nothing to go back to.
      const alone = review.review(ctx, [a.id], { to: { kind: 'menu' } }); let look = await shown(t('review.title')); assert.ok(!look.querySelector('[data-review-to-box]')); press(look, t('common.cancel')); assert.equal(await alone, null);
      // The package: a dataset taken away, a message written, a choice made in the review, and back.
      const going = D.require('ui/share/bundle').shareBundle(ctx, { datasetIds: [a.id, b.id], deliver: async (/** @type {Blob} */ blob, /** @type {string} */ name) => { left.push([name, blob]); } }); let box = await shown(t('bundle.title'));
      const sw = (/** @type {any} */ dlg, /** @type {string} */ name) => /** @type {any} */ (Array.from(dlg.querySelectorAll('dm-switch')).find((x) => String(x.getAttribute('label')).startsWith(name))); const field = (/** @type {any} */ dlg, /** @type {string} */ label) => /** @type {any} */ (dlg.querySelector(`dm-input[label="${label}"]`));
      set(sw(box, 'Boende söder'), false); field(box, t('bundle.name')).value = 'Till grannen'; set(sw(box, t('bundle.include.scripts')), false); press(box, t('bundle.create'));
      look = await shown(t('review.title')); assert.deepEqual(Array.from(look.querySelectorAll('.dm-dialog-actions button')).map((/** @type {any} */ x) => x.textContent.trim()), [t('common.cancel'), t('common.back'), t('review.continue')]); set(look.querySelector('[data-review-column="namn"]'), 'keep'); press(look, t('common.back'));
      box = await shown(t('bundle.title')); assert.deepEqual([sw(box, 'Boende norr').checked, sw(box, 'Boende söder').checked, field(box, t('bundle.name')).value, sw(box, t('bundle.include.scripts')).checked], [true, false, 'Till grannen', false], 'the box as it was'); assert.equal(left.length, 0, 'nothing has left');
      set(sw(box, 'Boende söder'), true); press(box, t('bundle.create')); look = await shown(t('review.title')); const picks = Array.from(look.querySelectorAll('[data-review-column]')).map((/** @type {any} */ x) => `${x.getAttribute('data-review-column')}: ${x.value}`); assert.deepEqual(picks, ['e-post: hash', 'namn: keep', 'e-post: hash', 'namn: hash'], 'what was chosen stands, and the new one starts on codes');
      press(look, t('review.continue')); const res = await going; assert.ok(res && res.counts.datasets === 2 && left.length === 1, JSON.stringify(res && res.counts));
      // The container: back and then no more.
      const packing = D.require('ui/share/icdd').create(ctx, { datasetIds: [a.id] }); box = await shown(t('icdd.title')); field(box, t('icdd.name')).value = 'Container ett'; press(box, t('icdd.create')); look = await shown(t('review.title')); press(look, t('common.back'));
      box = await shown(t('icdd.title')); assert.deepEqual([field(box, t('icdd.name')).value, box.querySelector(`[data-icdd-dataset="${a.id}"]`).checked, box.querySelector(`[data-icdd-dataset="${b.id}"]`).checked], ['Container ett', true, false]); press(box, t('common.cancel')); assert.equal(await packing, null); assert.equal(left.length, 1);
      return 'ok';
    } finally { for (const d of document.querySelectorAll('dialog[open]')) /** @type {any} */ (d).close(); for (const id of made) { await D.require('data/review-memory').forget(id, { kind: 'bundle' }).catch(() => null); await datasets.remove(id).catch(() => null); } }
  }, 90000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for validation rules: definitions, running, suggestions, failing rows, the report and persistence. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const rules = D.require('data/rules');
  const markdown = D.require('docgen/markdown');
  const builders = D.require('docgen/builders');
  const created = [];

  test('rules: a column\'s figures count blanks as empty as the rule Ifylld does, and nein is no (P-3329)', async (assert) => {
    const ds = await datasets.create({ name: 'Blanka värden', columns: [{ name: 'rum', type: 'text' }, { name: 'area', type: 'text' }, { name: 'nr', type: 'text' }], rows: [['Kök', '12', 'a'], [' ', '8', 'b'], ['\t', '\u00a0', 'c'], ['', '9', 'd'], ['Kök', null, 'e']] }); created.push(ds.id);
    const prof = await D.require('data/profile').profile(ds.id); const [rum, area, nr] = prof.columns;
    assert.deepEqual([rum.nonNull, rum.nulls, rum.distinct, rum.min], [2, 3, 1, 'Kök']); assert.deepEqual([area.nulls, area.min, area.warnings.some((w) => w.kind === 'numbers_as_text')], [2, '12', true], 'numbers beside a blank are numbers'); assert.deepEqual([nr.nulls, nr.unique], [0, true]);
    assert.deepEqual((await rules.suggest(ds.id)).filter((s) => s.type === 'notnull').map((s) => s.column), ['nr'], 'Ifylld is proposed where it holds');
    const stats = await datasets.columnStats(ds.id, 'rum'); assert.deepEqual([stats.nulls, stats.distinct, stats.top], [3, 1, [['Kök', 2]]]);
    const types = D.require('data/types'); assert.deepEqual([types.detectType(['Ja', 'Nein']).type, types.parseValue('Nein', 'boolean')], ['boolean', 0]);
  });

  test('rules: add, run, suggest, failing rows, report and persistence in the dataset file', async (assert) => {
    const csv = 'kommunkod;kommun;befolkning;lan\n0180;Stockholm;984748;Stockholms län\n1480;Göteborg;596841;Västra Götalands län\n1480;Göteborg;-5;Västra Götalands län\n;Okänd;100;Skåne län\n';
    const meta = await importer.run(new File([csv], 'rules.csv', { type: 'text/csv' }), {}, null, 'Regeltest');
    created.push(meta.id);
    const first = await rules.add(meta.id, { type: 'notnull', column: 'kommunkod' });
    await rules.add(meta.id, { type: 'unique', columns: ['kommunkod'] });
    await rules.add(meta.id, { type: 'range', column: 'befolkning', min: 0 });
    await rules.add(meta.id, { type: 'inset', column: 'lan', values: 'Stockholms län, Västra Götalands län' });
    await rules.add(meta.id, { type: 'regex', column: 'kommunkod', pattern: '^\\d{4}$' });
    await rules.add(meta.id, { type: 'length', column: 'kommun', min: 2, max: 20 });
    await rules.add(meta.id, { type: 'sql', expression: "befolkning > 50 or kommun = 'Göteborg'" });
    const stored = await rules.list(meta.id);
    assert.equal(stored.length, 7);
    assert.deepEqual([{ min: 3 }, { max: '9' }, { min: 3, max: 9 }].map((x) => rules.describe(Object.assign({ type: 'range', column: 'a' }, x))), [D.t('rules.describe.least', { column: 'a', value: 3 }), D.t('rules.describe.most', { column: 'a', value: '9' }), D.t('rules.describe.range', { column: 'a', min: 3, max: 9 })], 'a bound left out is not written as dots');
    assert.equal((await datasets.get(meta.id)).rules.length, 7, 'rules live in the dataset metadata');
    const run = await rules.run(meta.id);
    const byType = Object.fromEntries(run.results.map((r) => [r.rule.type, r.failures]));
    assert.deepEqual(byType, { notnull: 1, unique: 2, range: 1, inset: 1, regex: 0, length: 0, sql: 0 }, JSON.stringify(byType));
    assert.equal(run.summary.failed, 4); assert.equal(run.summary.passed, 3); assert.equal(run.total, 4);
    const unique = run.results.find((r) => r.rule.type === 'unique');
    assert.equal(unique.sample.length, 2, 'examples of failing rows');
    assert.ok(Math.abs(unique.share - 0.5) < 1e-9);
    assert.ok((await datasets.log(meta.id)).some((e) => e.action === 'validate'), 'run logged');
    const failing = await rules.failingRows(meta.id, stored[1]);
    created.push(failing.id);
    assert.equal(failing.rowCount, 2, 'failing rows become a dataset');
    assert.ok(/bryter mot/.test(failing.name), failing.name);
    const md = rules.toMarkdown(run, meta);
    assert.ok(md.includes('# Datakvalitetsrapport: Regeltest'), 'report title');
    assert.ok(md.includes('| kommunkod får inte saknas | Bryts | 1 |'), md.slice(0, 500));
    const html = builders.toHtml(markdown.parse(md), { title: 'Rapport' });
    assert.ok(html.includes('<table') && html.includes('Bryts') && html.includes('<h2>Exempel: kommunkod ska vara unik</h2>'), 'html report');
    const bytes = await datasets.exportBytes(meta.id);
    const copy = await datasets.importBytes(bytes instanceof ArrayBuffer ? bytes : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    created.push(copy.id);
    assert.equal((await rules.list(copy.id)).length, 7, 'rules travel with the SQLite file');
    const clean = await importer.run(new File(['kod;namn\n0180;Stockholm\n1480;Göteborg\n'], 'clean.csv', { type: 'text/csv' }), {}, null, 'Regelförslag');
    created.push(clean.id);
    const suggestions = await rules.suggest(clean.id);
    assert.ok(suggestions.some((s) => s.type === 'notnull' && s.column === 'kod'), 'notnull suggested');
    assert.ok(suggestions.some((s) => s.type === 'unique' && s.columns[0] === 'namn'), 'unique suggested');
    assert.ok(suggestions.some((s) => s.type === 'regex' && s.column === 'kod' && s.pattern === '^\\d{4}$'), 'code pattern suggested: ' + JSON.stringify(suggestions));
    const measured = await importer.run(new File(['hus;energi\nA;2557,2\nB;3000,5\nC;6600,1\n'], 'matt.csv', { type: 'text/csv' }), {}, null, 'Mätta värden');
    created.push(measured.id);
    assert.ok(!(await rules.suggest(measured.id)).some((s) => s.type === 'unique' && s.columns[0] === 'energi'), 'decimals are not asked to be unique');
    const limits = (min, max) => rules.run(measured.id, [{ id: 'r', type: 'range', column: 'energi', min, max }]).then((x) => x.results[0]);
    assert.equal((await limits('2 600,5', '6\u00a0500')).failures, 2, 'limits as they are written in Swedish');
    assert.ok((await limits('mycket', '')).error, 'a limit that is no number is said');
    // The values of a list as the column holds them: decimal commas, yes and no, a comma within a value.
    const mixed = await datasets.create({ name: 'Regelvärden', columns: [{ name: 'tal', type: 'number' }, { name: 'ok', type: 'boolean' }, { name: 'ort', type: 'text' }, { name: 'dag', type: 'date' }], rows: [[1.5, 1, 'Umeå, Teg', '2026-05-31'], [2, 0, 'Luleå', '2026-06-01'], [3, 1, 'Luleå', '2026-04-30']] });
    created.push(mixed.id);
    const one = (rule) => rules.run(mixed.id, [Object.assign({ id: 'r' }, rule)], { quiet: true }).then((x) => (x.results[0].error ? 'error' : x.results[0].failures));
    assert.deepEqual([await one({ type: 'inset', column: 'tal', values: '1,5; 2' }), await one({ type: 'inset', column: 'tal', values: '1,5, 2' }), await one({ type: 'not_in', column: 'tal', values: '2,0' }), await one({ type: 'inset', column: 'ok', values: 'Ja, Nej' }), await one({ type: 'inset', column: 'ok', values: 'nej' }), await one({ type: 'inset', column: 'ort', values: 'Umeå, Teg; Luleå' })], [1, 1, 1, 0, 2, 0], 'the values of a list');
    assert.deepEqual([await one({ type: 'range', column: 'dag', min: '2026-05', max: '2026-05' }), await one({ type: 'range', column: 'dag', min: 'maj' }), await one({ type: 'range', column: 'tal', min: '3', max: '1' }), await one({ type: 'length', column: 'ort', min: 'tre' }), await one({ type: 'regex', column: 'ort', pattern: '[a' }), await one({ type: 'inset', column: 'ok', values: 'kanske' })], [2, 'error', 'error', 'error', 'error', 'error'], 'a rule that cannot be tried is said, never passed or broken');
    assert.ok(rules.describe({ type: 'inset', column: 'ok', values: 'Ja, Nej' }).includes('Ja; Nej'), 'a short list is written out');
    // A value of only blanks is missing to the share filled in as to the rule of a value (P-3326): a space, a tab, a hard space and a line break.
    const blanks = await datasets.create({ name: 'Blanka', columns: [{ name: 'rum', type: 'text' }], rows: [['Kök'], [' Hall '], [null], [''], ['  '], ['\t'], ['\u00a0'], ['\r\n'], ['-'], ['0']] }); created.push(blanks.id);
    const share = (/** @type {number} */ minShare) => rules.run(blanks.id, [{ id: 'r', type: 'completeness', column: 'rum', minShare }, { id: 'n', type: 'notnull', column: 'rum' }], { quiet: true }).then((x) => x.results.map((r) => [r.failures, r.ok])); assert.deepEqual([await share(40), await share(41)], [[[6, true], [6, false]], [[6, false], [6, false]]], 'four of ten are filled in');
    const without = await rules.failingRows(blanks.id, { type: 'completeness', column: 'rum', minShare: 90 }); created.push(without.id); assert.equal(without.rowCount, 6, 'the rows opened are those counted');
    // By the headings people see, in the words, the report and the table of the rows that break it; the name in code is the tip (K5).
    const own = await datasets.create({ name: 'Rubriker', columns: [{ name: 'area_m2', type: 'number', label: 'Area' }, { name: 'area_2', type: 'number', label: 'Area' }, { name: 'rum', type: 'text', label: 'Rum' }], rows: [[1, 2, 'Kök'], [3, 4, null]] });
    try {
      const need = { type: 'notnull', column: 'rum' }; const pair = { type: 'compare', column: 'area_m2', column2: 'area_2', operator: 'le' }; const ran = await rules.run(own.id, [need, pair], { quiet: true });
      assert.equal(rules.describe(need, ran.read), D.t('rules.describe.notnull', { column: 'Rum' })); assert.equal(rules.describe(pair, ran.read), D.t('rules.describe.compare', { column: 'Area (area_m2)', op: '≤', column2: 'Area (area_2)' }), 'two with the same heading are told apart');
      assert.deepEqual([rules.codeNames(need, ran.read), rules.codeNames(need, (x) => x)], [D.t('colname.code', { name: 'rum' }), null]); const words = rules.toMarkdown(ran, own); assert.ok(words.includes('| Rum får inte saknas |') && words.includes('| Rum |'), words);
      const rows = await rules.failingRows(own.id, need); try { assert.ok(rows.name.includes('Rum får inte saknas'), rows.name); } finally { await datasets.remove(rows.id); }
    } finally { await datasets.remove(own.id); }
    const left = await rules.remove(meta.id, first.id);
    assert.equal(left.length, 6);
    const bad = await rules.run(meta.id, [{ id: 'x', type: 'sql', expression: 'no_such_column > 1' }]);
    assert.ok(bad.results[0].error && !bad.results[0].ok, 'a broken rule reports its error');
    return JSON.stringify(byType);
  }, 30000);

  test('rules: cleanup', async (assert) => {
    for (const id of created) { try { await datasets.remove(id); } catch (_err) { /* ignore */ } }
    assert.ok(true);
  });

  test('rules: a rule that never ends is stopped beside the dataset, and the others are tried', async (assert) => {
    const datasets = D.require('data/datasets'); const rules = D.require('data/rules'); const t = D.require('ui/i18n').t; const was = rules.limits.sql; rules.limits.sql = 1500;
    const meta = await datasets.create({ name: 'Regelprov långsam', columns: [{ name: 'txt', type: 'text' }], rows: [['a'.repeat(45) + '!'], ['kort'], [null]] });
    try {
      const { engine } = await datasets.ensureOpen(meta.id); await engine.run("update data set txt = 'inte sparad' where txt = 'kort'");
      const bad = [{ id: 'a', type: 'regex', column: 'txt', pattern: '^(a+)+$' }, { id: 'b', type: 'sql', expression: "txt regexp '^(a+)+$'" }, { id: 'c', type: 'sql', expression: '(with recursive r(x) as (select 1 union all select x + 1 from r) select count(*) from r) > 0' }];
      const { results } = await rules.run(meta.id, bad.concat([{ id: 'd', type: 'notnull', column: 'txt' }, { id: 'e', type: 'regex', column: 'txt', pattern: '^[a-z! ]+$' }, { id: 'f', type: 'sql', expression: "txt regexp 'sparad' or txt is null" }]), { quiet: true });
      // Safari gives up such a pattern by itself and says that the text does not fit, which is so here: then the rule has its answer in time.
      const got = results.map((/** @type {any} */ r) => r.error || r.failures); const slow = t('rules.err.slow'); assert.ok([slow, 2].includes(got[0]) && [slow, 3].includes(got[1]), JSON.stringify(got)); assert.deepEqual(got.slice(2), [slow, 1, 0, 1]);
      assert.equal((await datasets.ensureOpen(meta.id)).engine, engine, 'the dataset stands open as it did'); assert.equal(await datasets.count(meta.id, { search: 'inte sparad' }), 1, 'and what was not saved is there');
      const from = performance.now(); await rules.run(meta.id, bad.filter((_x, i) => got[i] === slow), { quiet: true }); assert.ok(performance.now() - from < 1000, 'known until the content is another');
    } finally { rules.limits.sql = was; await datasets.remove(meta.id); }
    return 'ok';
  }, 60000);

  test('rules: a rule deleted in the dialog can be taken back where it stood, beside one added since (B7)', async (assert) => {
    const rules = D.require('data/rules'); const datasets = D.require('data/datasets'); const ds = await datasets.create({ name: 'Ångrade regler', columns: [{ name: 'rum', type: 'text', label: 'Rum' }, { name: 'area', type: 'number', label: 'Area' }], rows: [['Kök', 12], [null, 7]] });
    const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { for (const end = performance.now() + 8000; performance.now() < end;) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 20)); } throw new Error('timed out: ' + what); };
    const ids = async () => (await rules.list(ds.id)).map((/** @type {any} */ r) => r.id); let dlg = /** @type {any} */ (null);
    try {
      const made = []; for (const r of [{ type: 'notnull', column: 'rum' }, { type: 'range', column: 'area', min: '5', max: '10' }, { type: 'unique', columns: ['rum'] }]) made.push(await rules.add(ds.id, r)); const all = made.map((r) => r.id);
      void D.require('ui/dialogs').rulesDialog({ datasetId: ds.id, kind: 'table', columns: await datasets.columns(ds.id) }); const drop = (/** @type {string} */ id) => dlg.querySelector(`[data-rule-delete="${id}"]`); dlg = await until(() => Array.from(document.querySelectorAll('dialog[open]')).find((x) => x.querySelector('[data-rule-delete]')), 'the dialog');
      const back = () => until(() => Array.from(dlg.querySelectorAll('.dm-toast')).filter((x) => x.textContent.includes(D.t('rules.removed', { rule: rules.describe(made[1], (/** @type {string} */ n) => (n === 'area' ? 'Area' : n)) }))).map((x) => Array.from(x.querySelectorAll('button')).find((b) => b.textContent.trim() === D.t('common.undo'))).pop(), 'Ångra in the message, over the dialog');
      drop(all[1]).click(); await until(async () => (await ids()).length === 2, 'gone'); await until(() => !drop(all[1]), 'gone from the list'); const later = (await rules.add(ds.id, { type: 'notnull', column: 'area' })).id;
      (await back()).click(); await until(async () => (await ids()).length === 4, 'taken back'); assert.deepEqual(await ids(), [...all, later], 'where it stood, and the one added since is kept'); await until(() => drop(all[1]), 'in the list again');
      assert.deepEqual((await rules.list(ds.id))[1], made[1], 'the whole rule'); assert.equal((await rules.putBack(ds.id, made[1], 1)).length, 4, 'never twice');
    } finally { if (dlg) dlg.close(); await datasets.remove(ds.id); }
    return 'ok';
  }, 30000);
})();

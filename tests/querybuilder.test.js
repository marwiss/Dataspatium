// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for analysis/querybuilder: a visual query over two datasets equals the SQL it generates; lists of kind query. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const qb = D.require('analysis/querybuilder');
  const query = D.require('data/query');
  const datasets = D.require('data/datasets');
  const lists = D.require('data/lists');

  test('querybuilder: join, aggregate, conditions and order compile to SQL that gives the same rows as the hand-written query', async (assert) => {
    const imp = D.require('io/import');
    const a = await imp.run(new File(['kommun;lan;antal\nUmeå;Västerbotten;3\nSkellefteå;Västerbotten;2\nLuleå;Norrbotten;4\nKiruna;Norrbotten;1\nMalmö;Skåne;9\n'], 'a.csv', { type: 'text/csv' }), {}, null, 'Fråga A');
    const b = await imp.run(new File(['lan;region\nVästerbotten;Norr\nNorrbotten;Norr\nSkåne;Syd\n'], 'b.csv', { type: 'text/csv' }), {}, null, 'Fråga B');
    let made = null;
    try {
      const metaB = await datasets.get(b.id);
      const spec = {
        from: { datasetId: a.id },
        joins: [{ datasetId: b.id, type: 'inner', on: [{ left: 'lan', right: 'lan' }] }],
        columns: [{ source: 1, column: 'region' }, { source: 0, column: 'antal', agg: 'sum', alias: 'summa' }, { source: 0, column: 'kommun', agg: 'count' }],
        where: { op: 'and', items: [{ source: 0, column: 'antal', cmp: '>', value: '1' }, { op: 'or', items: [{ source: 1, column: 'region', cmp: '=', value: 'Norr' }, { source: 1, column: 'region', cmp: 'contains', value: 'yd' }] }] },
        orderBy: [{ alias: 'summa', dir: 'desc' }],
        limit: 100,
      };
      const metas = await qb.metasFor(spec);
      assert.deepEqual(qb.validate(spec, metas), [], 'valid spec');
      const { sql, aliases } = qb.compile(spec, metas);
      assert.deepEqual(aliases, ['region', 'summa', 'count_kommun']);
      assert.ok(sql.includes(`join "${metaB.shortName}" t1 on t0."lan" = t1."lan"`), 'join on the short name: ' + sql);
      assert.ok(sql.includes('t0."antal" > 1'), 'numeric literal for a numeric column');
      assert.ok(sql.includes("like '%yd%' escape '\\'"), 'contains as like');
      assert.ok(sql.includes('group by t1."region"'), 'grouping on the plain column');
      assert.ok(sql.includes('order by "summa" desc') && sql.includes('limit 100'));
      const res = await qb.run(spec);
      const expected = await query.select(a.id, `select t1.region, sum(t0.antal) as summa, count(t0.kommun) as c from data t0 join "${metaB.shortName}" t1 on t0.lan = t1.lan where t0.antal > 1 and (t1.region = 'Norr' or t1.region like '%yd%') group by t1.region order by summa desc`);
      assert.deepEqual(res.values, expected.values, 'same rows as the hand-written SQL: ' + JSON.stringify(res.values));
      assert.deepEqual(res.values.map((r) => r[0]), ['Syd', 'Norr'], 'Syd 9 before Norr 3+2+4');
      assert.equal(res.values[1][1], 9, 'Norr: 3 + 2 + 4');
      assert.equal(res.values[1][2], 3, 'three municipalities above 1 in Norr');
      assert.ok(qb.describe(spec, metas).includes(D.t('fraga.agg.on', { agg: D.t('fraga.agg.sum'), column: 'antal' })), 'description: ' + qb.describe(spec, metas));
      const cond = (column, value) => ({ source: 0, column, cmp: '=', value }); const or = ` ${D.t('fraga.join.or')} `; const and = ` ${D.t('fraga.join.and')} `;
      const told = (where) => qb.describe({ from: { datasetId: a.id }, joins: [], columns: [{ source: 0, column: 'kommun' }], where, orderBy: [] }, metas).split('; ')[1];
      const [x, y, z] = [cond('kommun', 'X'), cond('kommun', 'Y'), cond('lan', 'Z')].map((c) => ({ c, text: told({ op: 'and', items: [c] }) }));
      assert.equal(told({ op: 'or', items: [x.c, y.c] }), x.text + or + y.text, 'either is told as either'); assert.equal(told({ op: 'and', items: [{ op: 'or', items: [x.c, y.c] }] }), x.text + or + y.text);
      assert.equal(told({ op: 'and', items: [z.c, { op: 'or', items: [x.c, y.c] }] }), z.text + and + '(' + x.text + or + y.text + ')');
      // Other operators and a left join.
      const spec2 = { from: { datasetId: a.id }, joins: [{ datasetId: b.id, type: 'left', on: [{ left: 'lan', right: 'lan' }] }], columns: [{ source: 0, column: 'kommun' }, { source: 1, column: 'region' }], where: { op: 'and', items: [{ source: 0, column: 'kommun', cmp: 'in', value: 'Umeå, Kiruna, Okänd' }, { source: 0, column: 'antal', cmp: 'between', value: [1, 3] }, { source: 1, column: 'region', cmp: 'notempty' }] }, orderBy: [{ alias: 'kommun', dir: 'asc' }] };
      const res2 = await qb.run(spec2);
      assert.deepEqual(res2.values, [['Kiruna', 'Norr'], ['Umeå', 'Norr']], JSON.stringify(res2.values));
      assert.ok(res2.sql.includes('left join'), 'left join');
      // Validation catches a missing column and a join without keys.
      const bad = { from: { datasetId: a.id }, joins: [{ datasetId: b.id, type: 'inner', on: [] }], columns: [{ source: 0, column: 'finnsinte' }], where: { op: 'and', items: [] }, orderBy: [] };
      const errs = qb.validate(bad, metas);
      assert.equal(errs.length, 2, 'two problems: ' + errs.join(' | '));
      // Saved as a list of kind query: runs again and becomes a dataset.
      const rec = await lists.save({ name: 'Summa per region', datasetId: a.id, kind: 'query', spec, sql });
      assert.equal(rec.kind, 'query');
      const again = await lists.run(rec);
      assert.deepEqual(again.values, res.values, 'list runs the query');
      assert.equal(rec.hits, 2);
      assert.ok(lists.describe(rec).includes(D.t('fraga.agg.sum')) && !lists.describe(rec).includes('select'), lists.describe(rec));
      made = await lists.toDataset(rec, 'Region summor');
      assert.equal(made.rowCount, 2);
      assert.deepEqual((await datasets.columns(made.id)).map((c) => c.name), ['region', 'summa', 'count_kommun']);
      await lists.remove(rec.id);
      return 'ok';
    } finally {
      if (made) await datasets.remove(made.id);
      await datasets.remove(a.id); await datasets.remove(b.id);
    }
  });

  test('querybuilder: the rows that a join finds nothing for are counted, and those that only a space or a capital keeps apart (P-1206)', async (assert) => {
    const imp = D.require('io/import');
    const a = await imp.run(new File(['id;ort\n1;Umeå\n2; umeå\n3;Luleå\n4;Kiruna\n5;\n'], 'a.csv', { type: 'text/csv' }), {}, null, 'Koppling A');
    const b = await imp.run(new File(['ort;lan\nUmeå;AC\nUmeå;AC\nLuleå;BD\n'], 'b.csv', { type: 'text/csv' }), {}, null, 'Koppling B');
    const root = document.createElement('div'); document.body.appendChild(root);
    try {
      const join = (type) => ({ from: { datasetId: a.id }, joins: [{ datasetId: b.id, type, on: [{ left: 'ort', right: 'ort' }] }], columns: [{ source: 0, column: 'id' }], where: { op: 'and', items: [] }, orderBy: [] });
      const [first] = (await query.select(a.id, "select count(*) from data where ort like ' %'")).values[0];
      const got = await qb.unmatched(join('inner'));
      assert.deepEqual(got.map((x) => [x.type, x.rows, x.missed, x.near]), [['inner', 5, 3, 1]], 'two in the other table count once each; the row with ' + (first ? 'a space' : 'a small letter') + ' is near');
      assert.deepEqual(await qb.unmatched({ from: { datasetId: b.id }, joins: [{ datasetId: a.id, type: 'left', on: [{ left: 'ort', right: 'ort' }] }], columns: [{ source: 0, column: 'ort' }], where: { op: 'and', items: [] }, orderBy: [] }), [], 'all of them found');
      const list = await datasets.list(); const { ui, i18n } = { ui: { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast }, i18n: D.require('ui/i18n') };
      const state = { datasets: list, selectedId: a.id };
      const tab = (await D.ensure(['soka'], () => D.require('ui/soka/query'))).create({ ui, i18n, store: { get: () => state, set: (x) => Object.assign(state, x) }, shell: { log() {}, activate() {} }, services: {} });
      root.appendChild(tab.el); await tab.setSpec(join('inner')); await tab.run();
      let line = null; for (let i = 0; i < 250 && !line; i++) { line = root.querySelector('[data-fraga-missed]'); if (!line) await new Promise((r) => setTimeout(r, 20)); }
      assert.ok(line && line.getAttribute('data-fraga-missed') === '3' && line.textContent.includes(D.t('fraga.missed.near', { n: 1 })), line ? line.textContent : 'no line');
    } finally { root.remove(); await datasets.remove(a.id); await datasets.remove(b.id); }
    return 'ok';
  });

  test('querybuilder: a value the column cannot hold is said rather than finding nothing, and decimal commas part no values', async (assert) => {
    const meta = await D.require('io/import').run(new File(['ort;varde;klar\nUmeå;1,5;ja\nLuleå;3;nej\nKiruna;7,25;ja\n'], 'c.csv', { type: 'text/csv' }), {}, null, 'Fråga C');
    try {
      const spec = (item) => ({ from: { datasetId: meta.id }, joins: [], columns: [{ source: 0, column: 'ort' }], where: { op: 'and', items: [Object.assign({ source: 0 }, item)] }, orderBy: [{ alias: 'ort', dir: 'asc' }], limit: 100 });
      const metas = await qb.metasFor(spec({}));
      const errors = (item) => qb.validate(spec(item), metas);
      const found = async (item) => (await qb.run(spec(item))).values.map((r) => r[0]);
      assert.deepEqual(errors({ column: 'varde', cmp: '>', value: 'mycket' }), [D.t('fraga.err.number', { value: 'mycket', column: 'varde' })]);
      assert.deepEqual(errors({ column: 'varde', cmp: '=', value: '' }), [D.t('fraga.err.value', { column: 'varde' })]);
      assert.deepEqual(errors({ column: 'varde', cmp: 'between', value: '1,5' }).length, 0, 'two whole numbers with a comma');
      assert.deepEqual(errors({ column: 'varde', cmp: 'between', value: '1,5;' }), [D.t('fraga.err.between', { column: 'varde' })], 'one value is no span');
      assert.deepEqual(errors({ column: 'klar', cmp: '=', value: 'kanske' }), [D.t('fraga.err.boolean', { value: 'kanske', column: 'klar' })]);
      assert.equal(qb.valueError({ column: 'dag', cmp: '>', value: '3 maj' }, 'date'), D.t('fraga.err.date', { value: '3 maj', column: 'dag' }));
      assert.equal(qb.valueError({ column: 'dag', cmp: 'between', value: '2025-01; 2025-03-31' }, 'date'), '');
      assert.deepEqual(errors({ special: 'neighbour', of: '' }).length, 1, 'a neighbour of what?');
      for (const value of ['1,5; 3', '1,5, 3', '1,5..3', '1.5,3']) assert.deepEqual(await found({ column: 'varde', cmp: 'between', value }), ['Luleå', 'Umeå'], 'between ' + value);
      for (const value of ['1,5; 7,25', '1,5, 7,25', '1.5,7.25']) assert.deepEqual(await found({ column: 'varde', cmp: 'in', value }), ['Kiruna', 'Umeå'], 'any of ' + value);
      assert.deepEqual(await found({ column: 'klar', cmp: '=', value: 'Ja' }), ['Kiruna', 'Umeå']);
      assert.deepEqual((await qb.valuesFor(meta.id, { source: 0, column: 'ort' })).sort(), ['Kiruna', 'Luleå', 'Umeå'], 'values to choose from');
      return 'ok';
    } finally { await datasets.remove(meta.id); }
  });

  test('querybuilder: what is not a value is also what has none, in a column and in a property, and the answer says how many (S5)', async (assert) => {
    const imp = D.require('io/import'); const made = /** @type {string[]} */ ([]); const root = document.createElement('div'); document.body.appendChild(root);
    try {
      const a = await imp.run(new File(['vägg;material;tjocklek\nA;Betong;200\nB;;100\nC;Trä;\nD;Betong;\nE;;\n'], 'vaggar.csv', { type: 'text/csv' }), {}, null, 'Väggar S5'); made.push(a.id);
      const [name, material, thick] = (await datasets.columns(a.id)).map((c) => c.name); const not = (column, value) => ({ source: 0, column, cmp: '!=', value });
      const ask = (items, more = {}) => Object.assign({ from: { datasetId: a.id }, joins: [], columns: [{ source: 0, column: name }], where: { op: 'and', items }, orderBy: [{ alias: name, dir: 'asc' }], limit: 1000 }, more);
      const names = async (spec) => (await qb.run(spec)).values.map((r) => r[0]).join('');
      assert.equal(await names(ask([not(material, 'Betong')])), 'BCE'); assert.equal(await qb.countEmpties(ask([not(material, 'Betong')])), 2, 'two of the three have no material');
      assert.equal(await names(ask([not(thick, '200')])), 'BCDE', 'a column of numbers'); assert.equal(await qb.countEmpties(ask([not(thick, '200')])), 3);
      assert.equal(await names(ask([not(material, 'Betong'), { source: 0, column: material, cmp: 'notempty' }])), 'C', 'without them, when that is asked for'); assert.equal(await qb.countEmpties(ask([{ source: 0, column: material, cmp: '=', value: 'Betong' }])), 0);
      const own = ask([not(material, 'Betong')], { limit: 1, limitOwn: true }); assert.equal(await qb.countEmpties(own), 1, 'of the rows the person asked for');
      assert.equal(await qb.countEmpties(ask([not(material, 'Betong')], { columns: [{ source: 0, column: name, agg: 'count' }], orderBy: [] })), 0, 'a count has no rows without a value');
      const rows = await D.require('data/commands').run('read_rows', { dataset: a.id, columns: [name], filters: [{ column: material, op: '!=', value: 'Betong' }], order_by: name }); assert.ok(rows.ok, rows.error);
      assert.deepEqual([rows.result.rows.map((r) => r[0]).join(''), rows.result.total, rows.result.empty], ['BCE', 3, 2], 'the command answers as Söka does');
      const plain = await D.require('data/commands').run('read_rows', { dataset: a.id, filters: [{ column: material, op: '=', value: 'Betong' }] }); assert.deepEqual([plain.result.total, 'empty' in plain.result], [2, false]);
      // The filter of a chart has the same words, in the app and in the code of R and Python.
      const drawn = await D.ensure(['draw'], () => D.require('viz/data').fetchRows(a.id, { fields: [name], filters: [{ field: material, op: '!=', value: 'Betong' }] })); assert.equal(drawn.rows.map((/** @type {any} */ r) => r[name]).sort().join(''), 'BCE', 'a chart draws what the question finds');
      const code = D.require('viz/code-charts'); const filter = [{ field: 'm', op: '!=', value: 'Betong' }, { field: 't', op: '!=', value: 2 }];
      assert.deepEqual(code.filterCode('r', filter), ['df <- df[!is.na(is.na(df[["m"]]) | as.character(df[["m"]]) != "Betong") & (is.na(df[["m"]]) | as.character(df[["m"]]) != "Betong"), , drop = FALSE]', 'df <- df[!is.na(is.na(df[["t"]]) | df[["t"]] != 2) & (is.na(df[["t"]]) | df[["t"]] != 2), , drop = FALSE]']);
      assert.deepEqual(code.filterCode('python', filter), ['df = df[(df["m"].isna() | (df["m"].astype(str) != "Betong"))]', 'df = df[(df["t"].isna() | (df["t"] != 2))]']);
      const state = { datasets: await datasets.list(), selectedId: a.id }; const ui = { button: D.require('ui/basic').button, toast: D.require('ui/overlays').toast };
      const tab = (await D.ensure(['soka'], () => D.require('ui/soka/query'))).create({ ui, i18n: D.require('ui/i18n'), store: { get: () => state, set: (x) => Object.assign(state, x) }, shell: { log() {}, activate() {} }, services: {} });
      root.appendChild(tab.el); await tab.setSpec(ask([not(material, 'Betong')])); await tab.run();
      let line = null; for (let i = 0; i < 250 && !line; i++) { line = root.querySelector('[data-fraga-empties]'); if (!line) await new Promise((r) => setTimeout(r, 20)); }
      assert.ok(line && line.textContent === D.t('fraga.empties', { n: 2 }), line ? line.textContent : 'no line');
      // A property of a model without a value: found before as now, and counted.
      const model = await imp.run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'Hus S5'); made.push(model.id); const handle = await datasets.ensureOpen(model.id);
      const ids = (await handle.engine.exec("select id from data where typ = 'IfcWall' order by id limit 2"))[0].values.map((r) => r[0]); assert.equal(ids.length, 2);
      await handle.engine.exec("insert into _properties (id, uppsattning, namn, varde) values (?, 'S5', 'Klass', 'EI 30'), (?, 'S5', 'Klass', null)", ids);
      const of = { from: { datasetId: model.id }, joins: [], columns: [{ source: 0, column: 'id' }], where: { op: 'and', items: [{ special: 'property', set: 'S5', name: 'Klass', cmp: '!=', value: 'EI 30' }] }, orderBy: [], limit: 1000 };
      assert.deepEqual((await qb.run(of)).values.map((r) => r[0]), [ids[1]]); assert.equal(await qb.countEmpties(of), 1);
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); root.remove(); }
    return 'ok';
  });
})();

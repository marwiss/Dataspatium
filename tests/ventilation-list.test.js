// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * All the buildings' ventilation controls in one list (P-3354): the models' systems with their days under Listor and by the command, and the action on a table without models, over the turn of
 * the year, a leap day and a control made too late, which never says more than that the table has no later control.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const t = D.require('ui/i18n').t;
  const load = () => D.ensure(['draw', 'analysera', 'import', 'kontrollera']); const g = (/** @type {number} */ n) => '0Lis' + String(n).padStart(18, '0');

  test('next OVK in a table: each building and system for itself, counted as the card counts, and the words for the ventilation', async (assert) => {
    await load(); const m = D.require('data/ventilation-ops'); const { judge } = D.require('data/ventilation-control');
    for (const [said, is] of [['FTX', 'FTX'], ['ftx', 'FTX'], ['FTX-system', 'FTX'], ['LB01 (FT)', 'FT'], ['S', 'S'], ['Självdrag (S)', 'S'], ['Självdrag', 'S'], ['Frånluftsfläkt', 'F'], ['Frånluft med värmeåtervinning', 'FX'], ['Till- och frånluft', 'FT'], ['Till- och frånluft med värmeåtervinning', 'FTX'], ['F och FTX', ''], ['Fastighet', ''], ['', ''], [null, '']]) assert.equal(m.systemOf(said), is, String(said));
    assert.deepEqual(['Skola', 'flerbostadshus', 'Skolgatan 3', '', null].map(m.kindOf), ['care', 'other', '', '', ''], 'an address is no kind');
    const row = (/** @type {number} */ id, /** @type {string} */ name, /** @type {string} */ system, /** @type {string} */ day, kind = 'other') => ({ id, name, system, kind, day }); const got = (/** @type {any[]} */ rows, today = '2026-12-31') => m.answers(rows, judge, today).map((/** @type {any} */ x) => [x.id, x.next, x.years, x.state].join(' '));
    assert.deepEqual(got([row(1, 'A', 'FTX', '2023-12-31'), row(2, 'B', 'FTX', '2023-12-30'), row(3, 'C', 'F', '2024-02-29'), row(4, 'D', 'S', '2020-12-31', 'care')]), ['1 2026-12-31 3 ahead', '2 2026-12-30 3 past', '3 2030-02-28 6 ahead', '4 2023-12-31 3 past'], 'the last day is in time, the day after is not');
    assert.deepEqual(got([row(1, 'A', 'FTX', '2022-06-01'), row(2, 'a ', 'FTX', '2025-09-01'), row(3, 'A', 'F', '2022-06-01'), row(4, 'A', 'FTX', '')]), ['1  3 older', '2 2028-06-01 3 ahead', '3 2028-06-01 6 ahead', '4  3 older'], 'made too late: counted from the day it was due');
    assert.deepEqual(got([row(1, '', 'FTX', '2022-06-01'), row(2, '', 'FTX', '2025-09-01')]), ['1 2025-06-01 3 past', '2 2028-09-01 3 ahead'], 'rows without a name are not each other\'s');
    assert.deepEqual(got([row(1, 'A', 'FTX', ''), row(2, 'B', 'FTX', '2027-01-01'), row(3, 'C', '?', '2025-01-01'), row(4, 'D', 'FTX', '2025-01-01', ''), row(5, 'E', 'FTX', '2025-01-01', 'small'), row(6, 'F', 'F', '2025-01-01', 'small')]), ['1  3 noday', '2  3 future', '3   system', '4   kind', '5   first', '6   exempt']);
    for (const s of ['past', 'noday', 'older']) assert.ok(/tabell/i.test(t('op.ovk_next.is.' + s)) || D.require('ui/i18n').language() !== 'sv', s); return 'ok';
  });

  test('next OVK in a table: the action makes three columns in the dataset, runs in a recipe, and can be undone', async (assert) => {
    await load(); const datasets = D.require('data/datasets'); const recipes = D.require('data/recipes'); const ds = await D.require('io/import').run(new File(['hus;ventilation;senast;slag\nKvarnen;FTX;2020-12-31;Flerbostadshus\nSkolan;F;2024-02-29;Skola\nLadan;S;2020-01-01;Lada\nBoden;okänd;;Kontor\nVinden;FTX;2024-02-30;Kontor\n'], 'hus.csv'), {}, null, 'Hus');
    try {
      const before = (await datasets.columns(ds.id)).length; await recipes.apply(ds.id, 'ovk_next', { last: 'senast', system: 'ventilation', building: 'hus', kind: 'other', kinds: 'slag', name: 'nasta' }); const cols = await datasets.columns(ds.id); assert.equal(cols.length, before + 3); const rows = (await datasets.allRows(ds.id)).map((/** @type {any[]} */ r) => r.slice(before));
      assert.deepEqual(rows, [['2023-12-31', 3, t('op.ovk_next.is.past')], ['2027-02-28', 3, t('op.ovk_next.is.ahead')], [null, null, t('op.ovk_next.is.kind')], [null, null, t('op.ovk_next.is.system')], [null, 3, t('op.ovk_next.is.noday')]].map((r, i) => (i === 1 && D.require('data/control-due').today() > '2027-02-28' ? [r[0], r[1], t('op.ovk_next.is.past')] : r)));
      await recipes.undo(ds.id); assert.equal((await datasets.columns(ds.id)).length, before);
    } finally { await datasets.remove(ds.id); }
    return 'ok';
  }, 60000);

  test('next OVK in a table: the form chooses the column of the building when it has more rows for one, never its kind, and not where the same name stands on several properties', async (assert) => {
    await load(); const m = D.require('data/ventilation-ops'); const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]);
    const table = async (/** @type {string[]} */ rows) => { const ds = await D.require('io/import').run(new File([rows.join('\n') + '\n'], 'hus.csv'), {}, null, 'Hus'); made.push(ds.id); return ds.id; }; const of = async (/** @type {string[]} */ rows) => { const id = await table(rows); return m.buildingOf(id, await datasets.columns(id)); };
    try {
      const twice = ['Fastighetsbeteckning;Ventilation;Senaste OVK;Byggnadsslag', 'Kvarnen 1;FTX;2021-12-31;Flerbostadshus', 'Kvarnen 1;FTX;2025-03-14;Flerbostadshus', 'Skolan 2;FT;2024-02-29;Skola']; const columns = async (/** @type {string} */ id) => (await datasets.columns(id)).map((/** @type {any} */ c) => c.name);
      const id = await table(twice); const first = (await columns(id))[0]; assert.equal(await m.buildingOf(id, await datasets.columns(id)), first); assert.equal(await of([twice[0], twice[1], twice[3]]), '', 'one row each: nothing to choose');
      assert.equal(await of(['Fastighet;Hus;Ventilation;Datum', 'Kvarnen 1;Hus A;FTX;2024-01-01', 'Smedjan 2;Hus A;FTX;2025-01-01']), '', 'Hus A of two properties'); assert.equal(await of(['Fastighet;Hus;Ventilation;Datum', 'Kvarnen 1;Hus A;FTX;2024-01-01', 'Kvarnen 1;Hus B;FTX;2025-01-01']), '', 'two buildings of one property');
      assert.ok(/hus/i.test(await of(['Fastighet;Hus;Ventilation;Datum', 'Kvarnen 1;Hus A;FTX;2021-01-01', 'Kvarnen 1;Hus A;FTX;2024-01-01'])));
      const done = D.require('ui/dialogs').run({ datasetId: id, kind: 'table', columns: await datasets.columns(id) }, 'ovk_next'); const find = () => { const d = document.querySelector('dialog[open]'); return d && /** @type {any} */ (Array.from(d.querySelectorAll('dm-select')).find((/** @type {any} */ x) => x.getAttribute('label') === t('op.ovk_next.building'))); };
      const end = Date.now() + 20000; while (!find() || find().value !== first) { if (Date.now() > end) throw new Error('timeout: the column is chosen'); await new Promise((r) => setTimeout(r, 30)); } assert.equal(/** @type {any} */ (document.querySelector('dialog[open] [data-op-hint="building"]')).textContent, t('op.ovk_next.building.hint')); /** @type {any} */ (document.querySelector('dialog[open]')).close(); await done;
    } finally { for (const x of made) await datasets.remove(x); }
    return 'ok';
  }, 60000);

  test('OVK of all models: a row for each system with its building and its days, the late one first, under Listor and by the command, and the row opens the card', async (assert) => {
    await load(); const own = D.require('data/ventilation-list'); const datasets = D.require('data/datasets'); const ovk = D.require('data/ventilation-control'); const { ifcText } = D.require('tests/fixtures/ifc'); const year = new Date().getFullYear();
    const model = async (/** @type {string} */ name, /** @type {string[]} */ lines) => D.require('io/import').run(new File([ifcText({ walls: 2 }).replace(/ENDSEC;(\s*)END-ISO/, (/** @type {string} */ _m, /** @type {string} */ gap) => lines.join('\n') + '\nENDSEC;' + gap + 'END-ISO')], name + '.ifc'), { format: 'model' }, null, name); const system = (/** @type {number} */ n, /** @type {string} */ name) => `#${90000 + n}=IFCDISTRIBUTIONSYSTEM('${g(n)}',$,'${name}',$,$,$,.VENTILATION.);`;
    const a = await model('Kvarnen', [system(1, 'LB01'), system(2, 'LB02')]); const b = await model('Smedjan', [system(3, 'LB01')]); const c = await model('Ladan', []); const mine = (/** @type {any} */ r) => [a, b, c].some((x) => x.id === r.datasetId); let el = /** @type {any} */ (null);
    try {
      await ovk.keep(a.id, { building: 'other', system: 'FTX', last: '', due: '', later: '', systems: { [g(1)]: { system: 'FTX', last: `${year}-01-01`, due: '', later: '' }, [g(2)]: { system: 'FTX', last: '2001-12-31', due: '', later: '' } } });
      const got = await own.list(); const rows = got.rows.filter(mine); assert.deepEqual(rows.map((/** @type {any} */ r) => [r.model, r.system, r.last, r.next, r.state]), [['Kvarnen', 'LB02', '2001-12-31', '2004-12-31', 'late'], ['Kvarnen', 'LB01', `${year}-01-01`, `${year + 3}-01-01`, 'ahead'], ['Smedjan', 'LB01', '', '', 'unsaid']]); assert.ok(rows.every((/** @type {any} */ r) => r.building), 'the building is named');
      const went = /** @type {any[]} */ ([]); el = D.require('ui/soka/ovk-list').card({ store: { set: (/** @type {any} */ x) => went.push(x) }, shell: { activate: (/** @type {string} */ x) => went.push(x), log: () => {} } }); document.body.append(el); el.querySelector('[data-soka-ovk-go] button').click(); const end = Date.now() + 30000; while (!el.querySelector('[data-soka-ovk-rows]')) { if (Date.now() > end) throw new Error('timeout: the list'); await new Promise((r) => setTimeout(r, 30)); }
      const row = el.querySelector(`[data-soka-ovk-row="${g(2)}"]`); assert.equal(row.getAttribute('data-soka-ovk-state'), 'late'); assert.ok(el.textContent.includes(t('ovk.list.note'))); row.querySelector('button').click(); assert.deepEqual(went, [{ selectedId: a.id, openCheck: { datasetId: a.id, check: 'ventilation' } }, 'kontrollera']);
      const out = await D.require('data/commands').run('list_ventilation_controls', {}); assert.ok(out.ok, out.error); assert.deepEqual(out.result.controls.filter((/** @type {any} */ r) => r.dataset === a.id).map((/** @type {any} */ r) => [r.system, r.next, r.state]), [['LB02', '2004-12-31', 'late'], ['LB01', `${year + 3}-01-01`, 'ahead']]);
    } finally { if (el) { el.destroy(); el.remove(); } for (const x of [a, b, c]) { await D.require('platform/storage/idb').deleteSetting(D.require('data/log-due').PREFIX + x.id); await datasets.remove(x.id).catch(() => null); } }
    return 'ok';
  }, 120000);
})();

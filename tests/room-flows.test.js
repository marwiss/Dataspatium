// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The supply air of the rooms beside what they need (P-3353): the terminals' designed flows room by room, what is unknown said as unknown, and the three columns of *Uteluft* only when the
 * model has air terminals.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const load = () => D.ensure(['draw', 'bearbeta', 'analysera']);
  /** The tool's table for a file, by the rooms' names, with its note. */
  async function table(/** @type {File} */ file) {
    const a = D.require('analysis/building-analysis'); const t = D.require('ui/i18n').t; const ds = await D.require('io/import').run(file, { format: 'model' }, null, 'Donhuset');
    try {
      const got = await a.run(ds.id, 'air', Object.assign({}, a.DEFAULTS)); const made = a.tableOf(got, t); const names = made.columns.map((/** @type {any} */ c) => c.name); const col = names.indexOf('tilluft_ls');
      return { names, labels: made.columns.map((/** @type {any} */ c) => c.label), rows: made.rows.map((/** @type {any[]} */ r) => [String(r.find((x) => /^10\d/.test(String(x)))).slice(0, 3), ...(col < 0 ? [] : r.slice(col, col + 3))]).sort((/** @type {any[]} */ x, /** @type {any[]} */ y) => x[0].localeCompare(y[0])), note: a.noteOf(got, t, (/** @type {any} */ x) => String(x)), parts: a.partsOf(got, t, (/** @type {any} */ x) => String(x)), t };
    } finally { await D.require('data/datasets').remove(ds.id); }
  }

  test('room flows: a room\'s supply and exhaust are its terminals\' sums, what one of them does not say is not counted as nothing, and transfer air is the exhaust beyond the supply', async (assert) => {
    await load(); const { sums } = D.require('analysis/room-flows'); const end = (/** @type {number|null} */ room, /** @type {string} */ way, /** @type {number|null} */ flow) => ({ room, way, flow }); const round = (/** @type {any} */ x) => (x === null ? null : Math.round(x * 100) / 100);
    const got = sums(/** @type {any} */ ([end(1, 'in', 0.01), end(1, 'in', 0.005), end(1, 'out', 0.005), end(2, 'out', 0.015), end(3, 'in', null), end(3, 'out', 0.01), end(4, '', 0.01), end(5, 'in', 0), end(null, 'in', 0.02), end(null, 'in', null)]));
    assert.deepEqual(Array.from(got.rooms, ([id, r]) => [id, round(r.supply), round(r.exhaust), round(r.transfer)]), [[1, 15, 5, 0], [2, 0, 15, 15], [3, null, 10, null], [4, null, null, null], [5, 0, 0, 0]]);
    assert.deepEqual([got.silent, got.roomless], [3, 2]); return 'ok';
  });

  test('building analysis: the result and what is missing stand above the table, short, and everything said is there or folded, for each kind and by the command', async (assert) => {
    await load(); const a = D.require('analysis/building-analysis'); const datasets = D.require('data/datasets'); const { t } = D.require('ui/i18n'); const n = (/** @type {any} */ x) => String(x === null ? '–' : Math.round(x * 100) / 100);
    const ds = await D.require('io/import').run(D.require('tests/fixtures/ventilated-rooms').make({ silent: true }).file, { format: 'model' }, null, 'Donhuset');
    try {
      for (const kind of a.KINDS.filter((/** @type {string} */ x) => x !== 'cooling')) {
        const got = await a.run(ds.id, kind, Object.assign({}, a.DEFAULTS)); const note = a.noteOf(got, t, n); const { lead, rest } = a.partsOf(got, t, n); assert.ok(lead && lead.length < 420, `${kind}: ${lead}`); for (const x of rest) assert.ok(note.includes(x), `${kind}: ${x}`);
        // All of the note is there: what is left when the folded lines and the one above are taken away is nothing.
        let left = note; for (const x of rest) left = left.replace(x, ''); for (const x of lead.split(/(?<=[.!?]) /)) left = left.replace(x, ''); assert.ok(!left.trim(), `${kind} lost: ${left}`); assert.ok(!/banalys\.|undefined|\{/.test(lead + rest.join()), lead + rest.join());
      }
      const got = await a.run(ds.id, 'air', Object.assign({}, a.DEFAULTS)); const { lead, rest } = a.partsOf(got, t, n); assert.equal(lead, [t('banalys.air.total.dwelling', { need: '21', area: '60' }), t('banalys.nopeople.short', { n: '3' }), t('banalys.air.ends.silent.short', { n: '1' })].join(' '));
      const panel = D.require('ui/analysis/building-panel').create({ redraw: () => {}, change: null, place: null }); panel.setKind('air'); const out = await panel.compute(await datasets.get(ds.id)); assert.ok(out.lead.length < 220 && out.how.length === rest.length, out.lead);
      const told = await D.require('data/commands').run('run_analysis', { dataset: ds.id, analysis: 'building', arguments: { kind: 'air' } }, { approve: async () => true }); assert.ok(told.ok, told.error); const text = JSON.stringify(told.result); for (const x of [out.lead, ...out.how]) assert.ok(text.includes(JSON.stringify(x).slice(1, -1)), x);
    } finally { await datasets.remove(ds.id); }
    return 'ok';
  }, 90000);

  test('room flows: Uteluft has the supply air, the difference to the need and the transfer air for a model with terminals, and no such columns for one without', async (assert) => {
    await load(); const fixture = D.require('tests/fixtures/ventilated-rooms'); const first = await table(fixture.make().file);
    const own = ['tilluft_ls', 'tilluft_skillnad_ls', 'overluft_ls']; assert.deepEqual(first.names.slice(-3), own); assert.ok(first.labels.every((/** @type {string} */ x) => x && !/^banalys/.test(x)), first.labels.join());
    // Each room is 20 m² and needs 7 l/s; 36, 54 and 54 m³/h are 10, 15 and 15 l/s.
    assert.deepEqual(first.rows, [['101', 10, 3, 0], ['102', 15, 8, 0], ['103', 0, -7, 15]]); assert.ok(first.note.includes(first.t('banalys.air.ends')) && first.note.includes(first.t('banalys.air.ends.law')) && !first.note.includes(first.t('banalys.air.ends.silent', { n: 1 })), first.note);
    const second = await table(fixture.make({ silent: true }).file); assert.deepEqual(second.rows, [['101', 10, 3, 0], ['102', null, null, null], ['103', 0, -7, 15]]); assert.ok(second.note.includes(second.t('banalys.air.ends.silent', { n: 1 })), second.note);
    const house = D.require('tests/house-fixture').house(); const none = await table(new File([house.text], 'hus.ifc')); assert.ok(!own.some((x) => none.names.includes(x)) && !none.note.includes(none.t('banalys.air.ends')), none.names.join()); return 'ok';
  }, 90000);
})();

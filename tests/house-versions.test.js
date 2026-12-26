// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Brister against a facit (P-3068): a made-up house of two storeys in two of its versions on the server. A program that reads the forms alone, with rays
 * and squares of its own, found thirteen faults in version 7 and none in version 12; the app is to find the same ones in the first and none in the second.
 * No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const house = D.require('tests/fixtures/house-versions');
  const { t } = D.require('ui/i18n');
  /** What the facit judges: the rooms, the stair, the roof, the ceilings and the edges. */
  const JUDGED = ['D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D11', 'D12', 'D13'];

  /** @param {7|12} n @param {(ds: any, design: any) => Promise<any>} fn */
  async function on(n, fn) {
    const design = await D.ensure(['draw', 'kontrollera'], () => D.require('analysis/design-checks'));
    const ds = await D.require('io/import').run(new File([await house.text(n)], `Provhuset ${n}.ifc`), { format: 'model' }, null, `Provhuset ${n}`);
    try { return await fn(ds, design); } finally { await datasets.remove(ds.id); }
  }
  /** What a check found: the name before the storey's, and the detail. @param {any} r @returns {Record<string, string[]>} */
  const found = (r) => Object.fromEntries(JUDGED.map((id) => [id, r.checks.find((/** @type {any} */ c) => c.id === id).found.map((/** @type {any} */ x) => [x.namn.replace(/, [^,]*$/, ''), x.detail].filter(Boolean).join(' ')).sort()]).filter(([, list]) => list.length));
  /** The hard clashes of every element against every other. @param {any} ds */
  const clashes = async (ds) => (await D.require('analysis/clash').run({ a: { datasetId: ds.id }, b: { datasetId: ds.id }, mode: 'intersection', tolerance: 0.002 })).clashes.filter((/** @type {any} */ c) => c.kind !== 'space').map((/** @type {any} */ c) => [c.a.namn, c.b.namn].sort().join(' × '));

  test('house versions: what the facit found in version 7 is found: the storey nothing leads to, the rooms without a door, the gables, the ceilings and the clash (P-3068)', async (assert) => on(7, async (ds, design) => {
    const r = await design.run(ds.id);
    // The facit's rows: 202 without a door, 203 that a wall divides, the storey without a stair with its four rooms, both gables and the ceilings of all four.
    assert.deepEqual(found(r), { D01: ['202', '203 part'], D03: ['Plan 2'], D11: ['Y2-Väst open', 'Y2-Öst open'].sort(), D12: ['201 high', '202 high', '203 high', '204 high'] });
    const of = (/** @type {string} */ id) => r.checks.find((/** @type {any} */ c) => c.id === id); assert.equal(of('D03').found[0].ids.length, 4, 'its rooms');
    for (const x of of('D11').found) assert.ok(Math.abs(x.amount - 0.28) < 0.02, `28 cm in the facit: ${x.amount}`);
    const part = of('D01').found.find((/** @type {any} */ x) => x.detail); const said = design.detailOf({ id: 'D01' }, part); assert.ok(part.amount > 8 && part.amount < 9.5 && /9/.test(said) && !/designcheck|\{/.test(said), said);
    assert.deepEqual(await clashes(ds), ['Balk hall × Kanal hall']);
    return said;
  }), 240000);

  test('house versions: in version 12, which the facit found no fault in, Brister finds none either, and of the rest only what is so (P-3068)', async (assert) => on(12, async (ds, design) => {
    const r = await design.run(ds.id); assert.deepEqual(found(r), {}); assert.deepEqual([r.rooms, r.doors, r.stairs, r.entrances], [9, 9, 1, 1]); assert.deepEqual(await clashes(ds), []);
    const all = await D.require('analysis/defects').gather(ds.id); assert.deepEqual(all.failed, []);
    const told = all.defects.map((/** @type {any} */ d) => `${d.severity} ${d.key} ${d.count}: ${d.title} ${JSON.stringify((d.examples || []).slice(0, 3).map((/** @type {any} */ x) => [x.namn, x.detail]))}`);
    // What the facit never tried, each read in the file itself: no map conversion and no latitude, three parts without ports, four runs with an open end, and
    // a waste pipe with both its ends at 0.1 m. Anything beyond these is either false or a new check to be read in the file in the same way.
    const grave = all.defects.filter((/** @type {any} */ d) => /^(critical|major)$/.test(d.severity)).map((/** @type {any} */ d) => `${d.key} ${d.count}`).sort();
    assert.deepEqual(grave, ['health/H02 1', 'network/N01 3', 'network/N02 4', 'network/N13 1'], told.join(' | '));
    return told.join(' | ') || t('defects.none');
  }), 240000);
})();

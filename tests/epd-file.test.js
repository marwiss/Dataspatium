// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** An environmental product declaration in ILCD+EPD read out of its file (P-2444). Every value is made up. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium; const { test } = D.require('tests/harness');
  const F = () => D.require('tests/fixtures/epd-files'); const epds = () => D.require('data/epd-file'); const importer = () => D.require('io/importers/epd');
  const file = (text, name = 'epd.xml') => new File([text], name, { type: 'text/xml' });
  const failing = async (f) => { try { await f(); } catch (err) { return String(err.message); } return ''; };

  test('epd: the product, owner, number, validity and standard are read, and the unit is unknown without the flow', async (t) => {
    const e = await epds().read(F().xml());
    t.ok(/Påhittad skiva|Made-up board/.test(e.name), e.name); t.deepEqual([e.owner, e.program, e.number, e.link, e.valid, e.standard, e.standardBy, e.format], ['Skivbolaget', 'Påhittat program', 'PÅ-0001', 'https://exempel.invalid/epd/1', '2030', 'A2', 'said', '1.2']);
    t.equal(e.unit, null); t.deepEqual(e.warnings, []);
    t.equal(epds().expired(e, '2030-12-31'), false); t.equal(epds().expired(e, '2031-01-01'), true);
    const day = await epds().read(F().xml({ until: '2027-03-04' })); t.equal(day.valid, '2027-03-04'); t.equal(epds().expired(day, '2027-03-05'), true); t.equal(epds().expired(await epds().read(F().xml({ valid: '' }))), null);
  });
  test('epd: the climate indicators are told apart, and a module without a value is missing, not nothing', async (t) => {
    const E = epds(); const e = await E.read(F().xml());
    t.deepEqual(E.climate(e).map((x) => [x.code, E.valueOf(e, x, 'A1-A3')]), [['GWP-total', 10], ['GWP-fossil', 14], ['GWP-biogenic', -4.5], ['GWP-luluc', 0.5]]);
    const total = E.byCode(e, 'GWP-total'); t.equal(E.valueOf(e, total, 'A5'), null); t.equal(E.valueOf(e, total, 'C2'), null); t.equal(E.valueOf(e, total, 'D'), -3);
    t.deepEqual(E.missing(e), ['A5', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'C2']);
    // Two scenarios at the end of life: the file's own first, the other when it is chosen.
    const c = E.choices(e); t.deepEqual(c.map((x) => [x.modules, x.names, x.chosen]), [[['C3'], ['Återvinning', 'Förbränning'], 'Återvinning']]);
    t.equal(E.valueOf(e, total, 'C3'), 2); t.equal(E.valueOf(e, total, 'C3', { [c[0].key]: 'Förbränning' }), 9);
    const unknown = e.indicators.filter((x) => !x.code); t.deepEqual(unknown.map((x) => [x.id, x.name]), [[F().IDS.unknown, 'unknown']]);
    const row = E.rowsOf(e).find((r) => r[r.length - 1] === F().IDS.unknown); t.equal(row[1], D.t('epd.unknown'));
  });
  test('epd: +A1 has one climate indicator of its own, and A1, A2 and A3 are summed only when all are there', async (t) => {
    const E = epds(); const e = await E.read(F().xml({ values: F().A1, standard: 'b00f9ec0-7874-11e3-981f-0800200c9a66' }));
    t.equal(e.standard, 'A1'); t.deepEqual(E.climate(e).map((x) => [x.code, x.set]), [['GWP', 'A1']]); t.equal(E.valueOf(e, E.byCode(e, 'GWP'), 'A1-A3'), 8);
    const part = await E.read(F().xml({ values: { old: { A1: 5, A3: 2 } }, standard: '' })); t.equal(part.standard, 'A1'); t.equal(part.standardBy, 'indicators'); t.equal(E.valueOf(part, E.byCode(part, 'GWP'), 'A1-A3'), null);
    const empty = await E.read(F().xml({ values: { total: { 'A1-A3': null, C4: 0 } } })); t.equal(E.valueOf(empty, E.byCode(empty, 'GWP-total'), 'A1-A3'), null); t.equal(E.valueOf(empty, E.byCode(empty, 'GWP-total'), 'C4'), 0);
    t.equal((await E.read(F().xml({ values: F().A1 }))).clash, true);
  });
  test('epd: an indicator in another unit than the format\'s is said and not used', async (t) => {
    const E = epds(); const e = await E.read(F().xml({ groups: { total: F().MJ } })); t.equal(E.byCode(e, 'GWP-total'), null); t.deepEqual(e.warnings, [{ key: 'unit', value: 'GWP-total' }]);
  });
  test('epd: a ZIP gives the declared unit and the density out of the flow, whatever the files are called', async (t) => {
    const f = F(); const flow = f.flow({ units: [[f.AREA, 1], [f.MASS, 9]], material: [['gross density', 'kg/m^3', 720], ['layer thickness', 'm', 0.0125], ['grammage', 'g/m^2', 9000]] });
    const zip = await f.zip({ '../../processes/evil.xml': flow, 'C:\\flows\\x.xml': f.xml({ amount: 2 }), 'readme.txt': 'hej' });
    t.equal(await importer().sniffZip(zip), true); const { epd } = await importer().read(zip);
    t.deepEqual(epd.unit, { id: 'm2', amount: 2 }); t.deepEqual(epd.others, [{ unit: 'kg', amount: 18 }]); t.deepEqual(epd.material, { density: 720, thickness: 0.0125 });
    t.equal(await importer().sniffZip(await f.zip({ 'a.xml': '<a/>', 'b.csv': 'a' })), false);
  });
  test('epd: a ZIP of several declarations lets one be chosen', async (t) => {
    const f = F(); const zip = await f.zip({ 'processes/a.xml': f.xml(), 'processes/b.xml': f.xml({ uuid: f.id(4), name: 'The other' }), 'flows/c.xml': f.flow() });
    const p = await importer().preview(zip, { process: f.id(4) }); t.equal(p.processes.length, 2); t.equal(p.epd.name, 'The other'); t.deepEqual(p.epd.unit, { id: 'm2', amount: 1 });
  });
  test('epd: entities, too many levels, elements and bytes are refused, and so is what is no declaration', async (t) => {
    const f = F(); const E = epds();
    const doctype = '<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a SYSTEM "file:///c:/x"><!ENTITY b "&a;&a;">]>';
    t.equal(await failing(() => E.read(f.xml({ head: doctype, name: '&b;' }))), D.t('epd.err.doctype'));
    t.equal(await failing(() => E.read(f.xml({ extra: '<a>'.repeat(80) + '</a>'.repeat(80) }))), D.t('import.err.xml.limits'));
    t.equal(await failing(() => E.read(f.xml({ extra: '<a/>'.repeat(E.LIMITS.elements) }))), D.t('import.err.xml.limits'));
    t.ok(await failing(() => E.read(f.xml({ extra: ' '.repeat(E.LIMITS.bytes) })))); t.ok(await failing(() => importer().read(file(f.xml({ extra: ' '.repeat(E.LIMITS.bytes) })))));
    t.equal(await failing(() => E.read(f.xml({ type: 'LCI result' }))), D.t('epd.err.type')); t.equal(await failing(() => E.read('<a/>')), D.t('epd.err.none'));
    // An address that is no web address is left out, and a number written otherwise is none.
    const e = await E.read(f.xml({ uri: 'javascript:alert(1)', values: { total: { 'A1-A3': '0x10', C4: '1,5', D: '1e2' } } })); t.equal(e.link, ''); const x = E.byCode(e, 'GWP-total'); t.deepEqual([E.valueOf(e, x, 'A1-A3'), E.valueOf(e, x, 'C4'), E.valueOf(e, x, 'D')], [null, null, 100]);
  });
})();

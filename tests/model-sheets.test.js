// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the model's own drawings (viz/model-sheets, PLAN 28.6): a floor plan per storey cut 1.2 m above the floor, with the rooms
 * named and their areas, the overall measures and the section marks, the north arrow turned to the model's north and the declaration
 * of the model's coordinates instead of a base map; a section with the storeys' levels; the scale chosen to fit A3; and the PDF in
 * Exportera from an IFC model, marked with the file's SHA-256.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;

  /** A storey of 8 × 10 m with two rooms, as data/photo-plans gives it. */
  function storey() {
    const ring = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y0, x1, y1, x1, y1, x0, y1, x0, y1, x0, y0];
    const tris = (x0, y0, x1, y1) => [x0, y0, x1, y0, x1, y1, x0, y0, x1, y1, x0, y1];
    return {
      name: 'Plan 1', floor: 0, box: [0, 0, 8, 10], walls: ring(0, 0, 8, 10).concat(ring(0.2, 0.2, 7.8, 9.8), [4, 0.2, 4, 9.8]), truncated: false,
      rooms: [{ name: '101 Kök', tris: tris(0.2, 0.2, 4, 9.8), outline: ring(0.2, 0.2, 4, 9.8) }, { name: '', tris: tris(4, 0.2, 7.8, 9.8), outline: ring(4, 0.2, 7.8, 9.8) }],
    };
  }
  const facts = { model: 'Provhuset', file: 'provhuset.ifc', sha256: 'ab'.repeat(32), date: '2026-12-06' };

  test('model sheets: a floor plan names its rooms with their areas, measures the building and turns the north arrow', async (assert) => {
    const sheets = D.require('viz/model-sheets');
    const planSheet = D.require('viz/plan-sheet');
    assert.ok(Math.abs(sheets.areaOf([0, 0, 4, 0, 4, 3]) - 6) < 1e-9, 'a triangle\'s area');
    const o = sheets.planSheetOf(storey(), { facts, north: { rotation: 30, from: 'map' }, sections: [{ id: 'A', axis: 'y', at: 5 }, { id: 'B', axis: 'x', at: 4 }], sheet: [1, 3] });
    assert.equal(o.facts.scale, 50, 'a small house at 1:50: ' + o.facts.scale);
    assert.deepEqual(o.facts.rooms.map((r) => r.area), [36.5, 36.5], 'the rooms\' floor areas');
    const sheet = planSheet.build(o);
    assert.equal(sheet.pages.length, 1);
    assert.equal(sheet.scale, 50, 'the sheet keeps the scale');
    const svg = sheet.pages[0];
    for (const text of ['101 Kök', t('drawing.room.unnamed'), '36,5 m²', t('drawing.decl.north.map'), t('drawing.page', { n: 1, of: 3 }), 'abababababababab', '8 000', '10 000'])
      assert.ok(svg.includes(text.replace(/ /g, ' ')) || svg.includes(text), 'the sheet says ' + text);
    assert.ok(!svg.includes(t('plan.sheet.base')), 'no base map is declared');
    assert.ok(/rotate\(|matrix\(/.test(svg), 'the north arrow is turned');
    // A larger building takes a smaller scale.
    assert.equal(sheets.scaleFor([0, 0, 40, 25]), 200, 'a 40 m building at 1:200');
  });

  test('model sheets: a section shows its cut and the storeys\' levels, without a north arrow', async (assert) => {
    const sheets = D.require('viz/model-sheets');
    const planSheet = D.require('viz/plan-sheet');
    const segments = [0, 0, 8, 0, 8, 0, 8, 6, 8, 6, 0, 6, 0, 6, 0, 0, 0, 3, 8, 3];
    const o = sheets.sectionSheetOf({ id: 'A', axis: 'y', at: 5, segments, storeys: [{ name: 'Plan 1', floor: 0 }, { name: 'Plan 2', floor: 3 }] }, { facts, sheet: [3, 3] });
    assert.equal(o.facts.levels, 2);
    const svg = planSheet.build(o).pages[0];
    for (const text of [t('drawing.section', { name: 'A-A' }), 'Plan 2 +3,00', t('drawing.decl.section.y', { at: '5,00' })]) assert.ok(svg.includes(text), 'the section says ' + text);
    assert.ok(!svg.includes('>N<'), 'no north arrow on a section');
  });

  test('model sheets: an IFC model gives a plan per storey and two sections, as a PDF in Exportera', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const importer = D.require('io/import');
    const datasets = D.require('data/datasets');
    const exporter = D.require('io/export');
    let house = null;
    try {
      house = await importer.run(fixtures.ifcFile({ walls: 2, spaces: true }), { format: 'model' }, null, 'Ritningshuset');
      assert.ok(exporter.formatsFor(house).some((f) => f.id === 'model-drawings'), 'offered for an IFC model');
      const sheets = await D.ensure(['kontrollera'], () => D.require('viz/model-sheets'));
      const got = await sheets.sheetsOf(house);
      assert.equal(got.sheets.length, 4, 'two storeys and two sections');
      const first = got.sheets[0];
      assert.ok(first.facts.rooms.some((r) => r.name === '101 Kök' && r.area > 0), 'the kitchen with its area: ' + JSON.stringify(first.facts.rooms));
      const section = got.sheets[2];
      assert.ok(section.facts.levels === 2 && section.facts.height > 2, 'the section spans the storeys: ' + JSON.stringify(section.facts));
      const sha = (got.sheets[0].site.title.find((r) => /SHA-256/.test(r.text)) || {}).text || '';
      assert.ok(/SHA-256 [0-9a-f]{16}/.test(sha), 'marked with the file\'s checksum: ' + sha);
      const { blob, filename } = await exporter.exportDataset(house.id, 'model-drawings');
      const head = new TextDecoder().decode(new Uint8Array(await blob.slice(0, 5).arrayBuffer()));
      assert.equal(head, '%PDF-', 'a PDF');
      assert.ok(/\.pdf$/.test(filename), filename);
      const text = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()));
      assert.equal((text.match(/\/Type\s*\/Page\b/g) || []).length, 4, 'four sheets');
    } finally { if (house) await datasets.remove(house.id).catch(() => {}); }
  }, 60000);
})();

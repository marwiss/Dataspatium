// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the model's own drawings (viz/model-sheets, PLAN 28.6): a floor plan per storey cut 1.2 m above the floor, with the rooms
 * named and their areas, the overall measures and the section marks, the north arrow turned to the model's north and the declaration
 * of the model's coordinates instead of a base map; a section with the storeys' levels; the elevations (data/model-elevations) with
 * the near hiding the far and only the edges where a surface turns; the scale chosen to fit A3; and the PDF in Exportera from an IFC
 * model, marked with the file's SHA-256.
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
    assert.equal(o.facts.scale, 100, 'an 8 × 10 m house with its margins fits A3 at 1:100: ' + o.facts.scale);
    assert.equal(sheets.scaleFor([0, 0, 3, 4]), 50, 'a small shed at 1:50');
    assert.deepEqual(o.facts.rooms.map((r) => r.area), [36.5, 36.5], 'the rooms\' floor areas');
    const sheet = planSheet.build(o);
    assert.equal(sheet.pages.length, 1);
    assert.equal(sheet.scale, 100, 'the sheet keeps the scale');
    const svg = sheet.pages[0];
    // Numbers may be grouped with a (narrow) no-break space, written as a character or an entity.
    const flat = svg.replace(/[\s  ]|&#160;|&#8239;|&#x202f;|&#xa0;|&nbsp;/gi, '');
    for (const text of ['101 Kök', t('drawing.room.unnamed'), '36,5 m²', t('drawing.decl.north.map'), t('drawing.page', { n: 1, of: 3 }), 'abababababababab', '8 000', '10 000'])
      assert.ok(flat.includes(text.replace(/[\s  ]/g, '')), 'the sheet says ' + text);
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

  test('permit package: the model, its drawings and the report with every file\'s SHA-256, for a permit or an advance notice', async (assert) => {
    const pkg = await D.ensure(['kontrollera'], () => D.require('data/permit-package'));
    const zip = D.require('platform/storage/zip');
    const components = D.require('platform/components');
    const report = { ready: false, missing: 1, ids: [{ name: 'Rum med användning', status: 'fail', failed: 2, instructions: 'Ge rummen en användning.', examples: ['#12 IfcSpace'] }, { name: 'Fastigheten', status: 'pass', failed: 0, examples: [] }],
      schema: { errors: 0, warnings: 0, examples: [] }, georef: null, place: { georeferenced: true, basis: 'detaljplan', plan: 'Provplanen', land: 'Provbyn 1:1' } };
    const model = { name: 'provhuset.ifc', bytes: new TextEncoder().encode('ISO-10303-21;\nEND-ISO-10303-21;\n') };
    const got = await pkg.build({ model, drawings: new Blob([new TextEncoder().encode('%PDF-1.4 test')]), report, facts: { model: 'Provhuset', date: '2026-12-06' } });
    assert.equal(got.kind, 'permit');
    assert.equal(got.files.length, 3, 'the model, the drawings and the report');
    const files = await zip.readZip(got.blob);
    const index = JSON.parse(new TextDecoder().decode(files[t('permitpkg.index') + '.json']));
    assert.equal(index.format, 'dataspatium-permit-package/1');
    for (const f of index.files) assert.equal(await components.sha256Hex(files[f.path]), f.sha256, f.path + ' has the checksum the contents say');
    assert.equal(index.files[0].sha256, await components.sha256Hex(model.bytes), 'the model as it is');
    const text = new TextDecoder().decode(files[`${t('permit.title')} Provhuset.txt`]);
    assert.ok(text.includes(t('permit.notready', { n: 1 })) && text.includes('Ge rummen en användning.') && text.includes('#12 IfcSpace') && text.includes('Provplanen') && text.includes(t('permit.support')), text.slice(0, 400));
    const contents = new TextDecoder().decode(files[t('permitpkg.index') + '.txt']);
    assert.ok(contents.includes(index.files[1].sha256) && contents.includes(t('permitpkg.siteplan')), 'the contents for a person');
    // Without a detailed plan the package is also for an advance notice.
    const notice = await pkg.build({ model, drawings: null, report: Object.assign({}, report, { place: { georeferenced: true, basis: 'ingen' } }), facts: { model: 'Provhuset', date: '2026-12-06' } });
    assert.ok(notice.kind === 'notice' && notice.files.length === 2 && notice.name.startsWith(t('permitpkg.title.notice', { model: 'Provhuset' })), notice.name);
  });

  test('model sheets: an elevation draws each element far to near with its outline, not its triangles, and names the side by the compass', async (assert) => {
    const el = D.require('data/model-elevations');
    // Two boxes as triangles: a house 8 × 10 × 6 m and a shed 2 × 2 × 2 m behind it (larger y), seen from the side facing −Y.
    const box = (x0, y0, z0, x1, y1, z1) => {
      const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      const faces = [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [0, 3, 2, 1], [4, 5, 6, 7]];
      const positions = v.flat(); const index = [];
      for (const f of faces) index.push(f[0], f[1], f[2], f[0], f[2], f[3]);
      return { positions, index };
    };
    const house = box(0, 0, 0, 8, 10, 6); const shed = box(3, 12, 0, 5, 14, 2);
    const meshes = { batches: [house, shed], byElement: new Map([[1, [0, 0, 36]], [2, [1, 0, 36]]]) };
    const same = (x, y, z) => [x, y, z];
    const front = await el.elevationAsync(meshes, [1, 2], '-y', same);
    assert.deepEqual(front.elements.map((e) => e.id), [2, 1], 'the shed behind is drawn first, the house over it');
    assert.deepEqual(front.box, [0, 0, 8, 6]);
    const houseEdges = front.elements[1].edges;
    const diagonal = (e) => { for (let i = 0; i < e.length; i += 4) if (e[i] !== e[i + 2] && e[i + 1] !== e[i + 3]) return true; return false; };
    assert.ok(!diagonal(houseEdges), 'no triangulation lines');
    assert.ok(houseEdges.length / 4 >= 4, 'the outline is drawn: ' + houseEdges.length / 4);
    assert.ok(front.elements[1].tris.length >= 12 && !front.truncated, 'the face is filled');
    const side = await el.elevationAsync(meshes, [1, 2], '+x', same);
    assert.deepEqual(side.box, [0, 0, 14, 6], 'seen from +X the width runs along Y');
    assert.deepEqual(Object.keys(el.SIDES).map((k) => el.compassOf(k, { rotation: 0 })), ['s', 'e', 'n', 'w'], 'with +Y north');
    assert.deepEqual(Object.keys(el.SIDES).map((k) => el.compassOf(k, { rotation: 90 })), ['e', 'n', 'w', 's'], 'with the model\'s X towards north');
    const sheets = D.require('viz/model-sheets');
    const o = sheets.elevationSheetOf(Object.assign({ side: '-y', compass: 's', storeys: [{ name: 'Plan 1', floor: 0 }, { name: 'Plan 2', floor: 3 }] }, front), { facts, sheet: [5, 8] });
    const svg = D.require('viz/plan-sheet').build(o).pages[0];
    for (const text of [t('drawing.elevation.s'), 'Plan 2 +3,00', t('drawing.decl.elevation', { towards: '+Y' })]) assert.ok(svg.includes(text), 'the elevation says ' + text);
    assert.ok(!svg.includes('>N<'), 'no north arrow on an elevation');
    assert.equal(o.facts.elements, 2);
  });

  test('model sheets: an IFC model gives a plan per storey, two sections and four elevations, as a PDF in Exportera', async (assert) => {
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
      assert.equal(got.sheets.length, 8, 'two storeys, two sections and four elevations');
      const first = got.sheets[0];
      assert.ok(first.facts.rooms.some((r) => r.name === '101 Kök' && r.area > 0), 'the kitchen with its area: ' + JSON.stringify(first.facts.rooms));
      const section = got.sheets[2];
      assert.ok(section.facts.levels === 2 && section.facts.height > 2, 'the section spans the storeys: ' + JSON.stringify(section.facts));
      const fronts = got.sheets.slice(4);
      assert.deepEqual(fronts.map((x) => x.facts.compass), ['s', 'e', 'n', 'w'], 'named by the compass: ' + JSON.stringify(fronts.map((x) => x.facts)));
      assert.ok(fronts.every((x) => x.facts.elements > 0 && x.facts.height > 2), 'each elevation shows the building');
      const sha = (got.sheets[0].site.title.find((r) => /SHA-256/.test(r.text)) || {}).text || '';
      assert.ok(/SHA-256 [0-9a-f]{16}/.test(sha), 'marked with the file\'s checksum: ' + sha);
      const { blob, filename } = await exporter.exportDataset(house.id, 'model-drawings');
      const head = new TextDecoder().decode(new Uint8Array(await blob.slice(0, 5).arrayBuffer()));
      assert.equal(head, '%PDF-', 'a PDF');
      assert.ok(/\.pdf$/.test(filename), filename);
      const text = new TextDecoder('latin1').decode(new Uint8Array(await blob.arrayBuffer()));
      assert.equal((text.match(/\/Type\s*\/Page\b/g) || []).length, 8, 'eight sheets');
    } finally { if (house) await datasets.remove(house.id).catch(() => {}); }
  }, 60000);
})();

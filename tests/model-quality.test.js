// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a model's quality report (docgen/model-quality) and the information need as a matrix (data/loin-matrix) with their cards
 * in Kontrollera (P-434), and the map conversion's scale in millimetres per kilometre. No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const fixtures = D.require('tests/fixtures/ifc');
  const load = () => new Promise((resolve, reject) => D.ensure(['kontrollera', 'docgen'].filter((g) => !D.groups || D.groups.has(g)), () => resolve(null)).catch(reject));
  const made = [];

  test('model quality: every check with its latest result, and what has not been run is said and not counted as passed', async (assert) => {
    await load();
    const validation = D.require('data/ifc-validation'); const quality = D.require('docgen/model-quality');
    const model = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'Kvalitetshuset'); made.push(model.id);
    let s = await quality.summary(model.id);
    const state = (id) => s.rows.find((r) => r.id === id).state;
    assert.deepEqual(quality.CHECKS.map(state), quality.CHECKS.map(() => 'none'), 'nothing has been run');
    await validation.record(model.id, 'schema', { findings: 0 });
    await validation.record(model.id, 'ids', { file: 'krav|1.ids', checks: 3, pass: 2, fail: 1, untested: 0, specifications: [{ name: 'Väggar | ytter', pass: 2, fail: 1 }] });
    await validation.record(model.id, 'health', { checks: [{ id: 'H02', severity: 'major', count: 4 }] });
    s = await quality.summary(model.id);
    assert.deepEqual(['schema', 'ids', 'health', 'clash'].map(state), ['ok', 'warn', 'warn', 'none']);
    assert.ok(state('georef') !== 'ok', 'a model without a map conversion has no clean place');
    const text = await quality.markdownFor(model.id);
    assert.ok(text.includes(t('modelquality.notrun').replace(/\.$/, '')) && text.includes('Kvalitetshuset') && text.includes('H02'), text.slice(0, 900));
    assert.ok(!/georef\.|modelquality\./.test(text), 'every finding in words, no text key: ' + (/\S*(georef|modelquality)\.\S*/.exec(text) || [''])[0]);
    assert.ok(!/Väggar \| ytter/.test(text), 'a bar in a name does not break the table');
    const doc = await quality.toDocx(model.id);
    assert.ok(doc instanceof Blob && doc.size > 1000);
    const card = D.require('ui/kinds/quality-cards').reportCard({ ui: { button: D.require('ui/basic').button }, shell: { log() {} }, services: { files: { safeName: (n, e) => `${n}.${e}`, download() {} } } }, model);
    document.body.appendChild(card.el);
    try {
      await card.load();
      assert.equal(card.el.querySelectorAll('[data-model-quality-row]').length, quality.CHECKS.length + 1, card.el.textContent);
      assert.equal(card.el.querySelector('[data-model-quality-row="clash"]').getAttribute('data-state'), 'none');
    } finally { card.el.remove(); }
  }, 60000);

  test('loin matrix: from an IDS file, a row per class and property, and the rows that lack something', async (assert) => {
    await load();
    const matrix = D.require('data/loin-matrix');
    const v = (x) => `<ids:simpleValue>${x}</ids:simpleValue>`;
    const prop = (set, name) => `<ids:property cardinality="required"><ids:propertySet>${v(set)}</ids:propertySet><ids:baseName>${v(name)}</ids:baseName></ids:property>`;
    const ids = await importer.run(new File([`<?xml version="1.0"?><ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS"><ids:info><ids:title>Behov</ids:title><ids:author>krav@example.org</ids:author><ids:purpose>Kalkyl</ids:purpose></ids:info><ids:specifications>
      <ids:specification name="Väggar" ifcVersion="IFC4"><ids:applicability minOccurs="1"><ids:entity><ids:name>${v('IFCWALL')}</ids:name></ids:entity></ids:applicability><ids:requirements>${prop('Pset_WallCommon', 'IsExternal')}${prop('Pset_WallCommon', 'FireRating')}</ids:requirements></ids:specification>
      </ids:specifications></ids:ids>`], 'behov.ids'), { format: 'ids' }, null, 'Matrisprov'); made.push(ids.id);
    const got = await matrix.ofIds(ids.id);
    const names = got.columns.map((c) => c.name); const at = (name) => names.indexOf(name);
    assert.deepEqual(got.rows.map((r) => [r[at('element')], r[at('egenskap')], r[at('syfte')], r[at('mottagare')], r[at('ids_fil')]]), [['IFCWALL', 'Pset_WallCommon.IsExternal', 'Kalkyl', 'krav@example.org', 'behov.ids'], ['IFCWALL', 'Pset_WallCommon.FireRating', 'Kalkyl', 'krav@example.org', 'behov.ids']]);
    assert.ok(matrix.isMatrix(names) && !matrix.isMatrix(['element', 'syfte'])); assert.deepEqual(matrix.check(names, got.rows), []);
    const cols = ['element', 'syfte', 'leverantor', 'mottagare', 'egenskap', 'ids_fil'];
    const found = matrix.check(cols, [['Vägg', 'Kalkyl', 'A', null, 'Pset_WallCommon.IsExternal', 'x.ids'], ['Vägg', null, null, '', 'IsExternal', 'x.ids'], ['Dörr', 'Kalkyl', 'A', 'B', 'Pset_DoorCommon.FireRating; Bredd', null], [null, null, null, null, null, null], ['vägg', 'Kalkyl', 'A', null, 'Pset_WallCommon.IsExternal', 'x.ids']]);
    assert.deepEqual(found, [{ code: 'purpose', rows: [2] }, { code: 'actor', rows: [2] }, { code: 'property', rows: [2, 3] }, { code: 'ids', rows: [3] }, { code: 'twice', rows: [5] }]);
  }, 60000);

  test('georeference: the scale\'s deviation in millimetres per kilometre', async (assert) => {
    await load();
    const georef = D.require('data/georef');
    assert.equal(Math.round(georef.perKm({ scale: 0.9996, unit: 1 })), -400); assert.equal(Math.round(georef.perKm({ scale: 0.0010004, unit: 0.001 })), 400);
    assert.ok(t('georef.find.scale.grid', { scale: '0,9996', unit: '1', ppm: '-400' }).includes('-400 mm/km'));
  });

  test('model quality: cleanup', async (assert) => { for (const id of made) await datasets.remove(id).catch(() => {}); assert.ok(true); });
})();

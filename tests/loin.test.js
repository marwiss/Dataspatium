// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the information need (LOIN, ISO 7817-1; data/loin, PLAN 28 step 4, phase 5 of modelling): an IDS dataset carries the
 * need per specification, its requirements and the geometry and documentation written in its view in Bearbeta; what a model has
 * achieved is its latest IDS check against the same file; Kontrollera shows both per specification and saves them as a table.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const validation = D.require('data/ifc-validation');
  const idb = D.require('platform/storage/idb');
  const fixtures = D.require('tests/fixtures/ifc');
  const created = [];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 5000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(30); }
  }
  const simple = (v) => `<ids:simpleValue>${v}</ids:simpleValue>`;
  const IDS = `<?xml version="1.0" encoding="UTF-8"?>
<ids:ids xmlns:ids="http://standards.buildingsmart.org/IDS" xmlns:xs="http://www.w3.org/2001/XMLSchema">
  <ids:info><ids:title>Informationsbehov</ids:title><ids:author>krav@example.org</ids:author><ids:purpose>Kalkyl</ids:purpose><ids:milestone>Systemhandling</ids:milestone></ids:info>
  <ids:specifications>
    <ids:specification name="Ytterväggar" ifcVersion="IFC4">
      <ids:applicability minOccurs="1" maxOccurs="unbounded"><ids:entity><ids:name>${simple('IFCWALL')}</ids:name></ids:entity></ids:applicability>
      <ids:requirements><ids:property cardinality="required"><ids:propertySet>${simple('Pset_WallCommon')}</ids:propertySet><ids:baseName>${simple('IsExternal')}</ids:baseName></ids:property></ids:requirements>
    </ids:specification>
    <ids:specification name="Dörrar" ifcVersion="IFC4">
      <ids:applicability minOccurs="0" maxOccurs="unbounded"><ids:entity><ids:name>${simple('IFCDOOR')}</ids:name></ids:entity></ids:applicability>
      <ids:requirements><ids:attribute cardinality="required"><ids:name>${simple('Name')}</ids:name></ids:attribute><ids:property cardinality="required"><ids:propertySet>${simple('Pset_DoorCommon')}</ids:propertySet><ids:baseName>${simple('FireRating')}</ids:baseName></ids:property></ids:requirements>
    </ids:specification>
  </ids:specifications>
</ids:ids>`;
  const GEOMETRY = 'Låg detalj, 3D, absolut läge';
  /** The latest IDS check of the model against the file, as the IDS check in Analysera records it. */
  const CHECK = { file: 'behov.ids', specs: 2, checks: 3, pass: 2, fail: 1, specifications: [{ name: 'Ytterväggar', pass: 2, fail: 0, na: 0 }, { name: 'Dörrar', pass: 0, fail: 1, na: 0 }] };

  test('loin: the need of an IDS file is its specifications with the geometry and documentation written in Bearbeta, and Kontrollera shows what a model achieved per specification and saves it as a table', async (assert) => {
    const loin = D.require('data/loin');
    const ids = await importer.run(new File([IDS], 'behov.ids'), { format: 'ids' }, null, 'LOIN-prov');
    created.push(ids.id);
    const model = await importer.run(fixtures.ifcFile({ walls: 2 }), { format: 'model' }, null, 'LOIN-modell');
    created.push(model.id);
    let needs = await loin.needsOf(ids.id);
    assert.deepEqual([needs.purpose, needs.milestone, needs.actor], ['Kalkyl', 'Systemhandling', 'krav@example.org'], 'the purpose, milestone and actor of the file');
    assert.ok(needs.files.includes('behov.ids'), 'an IDS check is recorded under the original\'s name: ' + JSON.stringify(needs.files));
    assert.deepEqual(needs.specs.map((s) => [s.nr, s.name, s.requirements, s.geometry]), [[1, 'Ytterväggar', 1, ''], [2, 'Dörrar', 2, '']]);
    assert.equal(loin.achieved(needs, null).specs.every((s) => s.state === 'unchecked'), true, 'no check, nothing achieved');
    assert.equal(loin.achieved(needs, Object.assign({ at: '2026-12-06T04:00:00.000Z' }, CHECK, { file: 'annan.ids' })).checked, false, 'a check against another file does not count');
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ids.id) && shell.store.get().datasets.some((d) => d.id === model.id), 5000, 'the datasets');
      shell.store.set({ selectedId: ids.id });
      shell.activate('bearbeta');
      const field = /** @type {any} */ (await waitFor(() => root.querySelector('[data-ids-spec="1"] [data-loin-need="geometri"]'), 10000, 'the geometry field'));
      field.value = GEOMETRY;
      field.dispatchEvent(new Event('change'));
      needs = await waitFor(async () => { const n = await loin.needsOf(ids.id); return n.specs[0].geometry === GEOMETRY ? n : null; }, 10000, 'the geometry written');
      assert.equal(needs.specs[1].geometry, '', 'only the first specification');
      await validation.record(model.id, 'ids', CHECK);
      shell.store.set({ selectedId: ids.id });
      shell.activate('kontrollera');
      const card = await waitFor(() => root.querySelector('[data-card="loin"]'), 10000, 'the card');
      const sel = /** @type {any} */ (root.querySelector('[data-kontrollera-ids-model]'));
      if (sel.value !== model.id) { sel.value = model.id; sel.dispatchEvent(new Event('change')); }
      await waitFor(() => card.querySelector('[data-loin-checked="1"]'), 5000, 'the model\'s check');
      const states = Array.from(card.querySelectorAll('[data-loin-spec]')).map((x) => [x.getAttribute('data-loin-spec'), x.getAttribute('data-loin-state')]);
      assert.deepEqual(states, [['1', 'met'], ['2', 'unmet']], 'the walls achieved, the doors not');
      assert.ok(card.querySelector('[data-loin-spec="1"] [data-loin-geometry]').textContent.endsWith(GEOMETRY), 'the geometry written in Bearbeta');
      assert.ok(card.querySelector('[data-loin-spec="2"] [data-loin-documentation]').textContent.endsWith(t('loin.unset')), 'no documentation given');
      assert.ok(card.querySelector('[data-loin-facts]').textContent.includes('Systemhandling'), 'the milestone');
      const before = new Set(shell.store.get().datasets.map((d) => d.id));
      /** @type {HTMLElement} */ (root.querySelector('[data-loin-save] button') || root.querySelector('[data-loin-save]')).click();
      const made = await waitFor(() => shell.store.get().datasets.find((d) => !before.has(d.id) && d.name === t('loin.table.name', { ids: 'LOIN-prov', model: 'LOIN-modell' })), 10000, 'the table');
      created.push(made.id);
      const cols = (await datasets.columns(made.id)).map((c) => c.name);
      const rows = await datasets.query(made.id, {});
      const get = (r, name) => rows[r][cols.indexOf(name)];
      assert.deepEqual([get(0, 'specifikation'), get(0, 'godkanda'), get(0, 'underkanda'), get(0, 'uppnatt'), get(0, 'geometri'), get(0, 'milstolpe')], ['Ytterväggar', 2, 0, t('loin.state.met'), GEOMETRY, 'Systemhandling']);
      assert.deepEqual([get(1, 'specifikation'), get(1, 'antal_krav'), get(1, 'underkanda'), get(1, 'uppnatt')], ['Dörrar', 2, 1, t('loin.state.unmet')]);
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      history.replaceState(null, '', location.pathname + location.search);
      root.remove();
    }
    return 'ok';
  }, 120000);

  test('loin: cleanup', async () => {
    for (const id of created) { await idb.deleteSetting(validation.PREFIX + id).catch(() => {}); await datasets.remove(id).catch(() => {}); }
    return 'ok';
  });
})();

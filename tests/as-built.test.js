// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of Byggt enligt lovet (PLAN 28.8, L5): the measures of the as-built building against the granted one with their tolerances
 * (data/as-built), and the card in Kontrollera on two imported models where the as-built one stands a metre east of the granted one:
 * the place differs, the areas, the height and the elements do not, and the control plan's step in the process guide is marked.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs = 3000, label = 'condition') {
    const t0 = performance.now();
    for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); }
  }
  /** A made-up place in SWEREF 99 TM. */
  const E0 = 374000; const N0 = 6168000;

  test('as built: each measure against the granted one, within the models\' rounding or not', async (assert) => {
    const ab = await D.ensure(['kontrollera'], () => D.require('data/as-built'));
    const ring = (dx = 0, dy = 0, w = 12, d = 8) => [[dx, dy], [dx + w, dy], [dx + w, dy + d], [dx, dy + d]];
    const house = (o = {}) => Object.assign({ ring: ring(), area: 96, height: 7, topAbs: 19, gross: { all: 180 } }, o);
    const counts = (added = 0, removed = 0, changed = 0) => ({ counts: { onlyHere: added, onlyThere: removed, changed } });
    const status = (r) => Object.fromEntries(r.rows.map((x) => [x.check, x.status]));
    let r = ab.compareFacts(house(), house(), counts());
    assert.deepEqual(r.rows.map((x) => x.check), ['place', 'area', 'gross', 'height', 'top', 'elements']);
    assert.ok(r.changed === 0 && r.unknown === 0 && r.rows.every((x) => x.status === 'ok'), 'the same building');
    // Within the rounding: 5 cm, 0.8 m² of the building area (1 m² holds), 1 % of the gross area, 8 cm of height.
    r = ab.compareFacts(house({ ring: ring(0.05, 0), area: 96.8, gross: { all: 181.7 }, height: 7.08, topAbs: 19.08 }), house(), counts());
    assert.equal(r.changed, 0, 'within the tolerances: ' + JSON.stringify(r.rows));
    // A moved wall: the building is 0.5 m deeper, so its middle moves 0.25 m and a corner 0.5 m; the area grows by 6 m².
    r = ab.compareFacts(house({ ring: ring(0, 0, 12, 8.5), area: 102 }), house(), counts(0, 0, 1));
    const s = status(r);
    assert.ok(s.place === 'changed' && s.area === 'changed' && s.elements === 'changed' && s.height === 'ok', JSON.stringify(s));
    const place = r.rows.find((x) => x.check === 'place');
    assert.ok(place.diff === 0.25 && place.corner === 0.5, 'moved and farthest corner: ' + JSON.stringify(place));
    assert.equal(r.rows.find((x) => x.check === 'area').diff, 6);
    // A higher ridge: the height and the highest point differ.
    r = ab.compareFacts(house({ height: 7.6, topAbs: 19.6 }), house(), counts());
    assert.ok(status(r).height === 'changed' && status(r).top === 'changed' && r.changed === 2, JSON.stringify(r.rows));
    // Without the granted building or the elements' comparison the measures are unknown, never ok.
    r = ab.compareFacts(house(), null, null);
    assert.ok(r.rows.every((x) => x.status === 'unknown') && r.unknown === 6 && r.changed === 0, JSON.stringify(r.rows));
    assert.equal(r.rows.find((x) => x.check === 'area').built, 96, 'what was built is still told');
    r = ab.compareFacts(house({ topAbs: null }), house(), counts());
    assert.equal(status(r).top, 'unknown', 'no highest point above the sea without a georeference');
  });

  test('as built: the card compares a model with the granted one and marks the control plan\'s step', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const importer = D.require('io/import');
    const datasets = D.require('data/datasets');
    const idb = D.require('platform/storage/idb');
    const at = (e) => fixtures.ifcText({ walls: 2, name: 'lovhuset.ifc' }).replace('ENDSEC;\nEND-ISO-10303-21;', `#990001=IFCPROJECTEDCRS('EPSG:3006',$,$,$,$,$,$);\n#990002=IFCMAPCONVERSION(#1,#990001,${e}.,${N0}.,12.,1.,0.,1.);\nENDSEC;\nEND-ISO-10303-21;`);
    const made = [];
    let card = null;
    try {
      const granted = await importer.run(new File([at(E0)], 'lovhuset.ifc'), { format: 'model' }, null, 'Lovhuset beviljat');
      made.push(granted.id);
      const built = await importer.run(new File([at(E0 + 1)], 'lovhuset.ifc'), { format: 'model' }, null, 'Lovhuset byggt');
      made.push(built.id);
      const mod = await D.ensure(['kontrollera'], () => D.require('ui/kinds/as-built-card'));
      card = mod.card({ ui: { button: D.require('ui/basic').button } }, built);
      document.body.appendChild(card);
      const sel = /** @type {any} */ (await waitFor(() => card.querySelector('[data-asbuilt-granted]'), 5000, 'the choice'));
      sel.value = granted.id; sel.dispatchEvent(new Event('change', { bubbles: true }));
      /** @type {any} */ (card.querySelector('[data-asbuilt-run] button')).click();
      const place = await waitFor(() => card.querySelector('[data-asbuilt-check="place"]'), 90000, 'the comparison');
      assert.ok(!card.querySelector('[data-asbuilt-error]'), card.textContent);
      assert.equal(place.getAttribute('data-asbuilt-status'), 'changed', 'a metre east: ' + place.textContent);
      for (const check of ['area', 'gross', 'height', 'top', 'elements']) {
        assert.equal(card.querySelector(`[data-asbuilt-check="${check}"]`).getAttribute('data-asbuilt-status'), 'ok', check + ': ' + card.textContent);
      }
      assert.equal(card.querySelector('[data-asbuilt-changed]').getAttribute('data-asbuilt-changed'), '1');
      const marks = await waitFor(async () => { const m = await D.require('data/process-guide').marks(built.id); return m.asbuilt ? m : null; }, 3000, 'the mark');
      assert.equal(marks.asbuilt.ok, false, 'a difference marks the step as not passed');
    } finally {
      if (card) card.remove();
      for (const id of made) { await datasets.remove(id).catch(() => {}); await idb.deleteSetting('process.' + id).catch(() => {}); }
    }
  });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the committee's review of a permit model (PLAN 28.8, L4): an application package (data/permit-package) imported in Inhämta
 * becomes a model dataset with the package's checks (io/importers/permit-package), a file changed after the package was made is told,
 * and the card *Granska lovmodellen* shows the checks, compares with the last submission and keeps the decision with its case number in
 * the dataset, marking the steps of the process guide's committee review.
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
  const REPORT = { ready: true, missing: 0, ids: [{ name: 'Fastigheten', status: 'pass', failed: 0, examples: [] }], schema: { errors: 0, warnings: 0, examples: [] }, georef: null, place: { georeferenced: true, basis: 'detaljplan', plan: 'Provplanen', land: 'Provbyn 1:1' } };

  test('permit review: a package becomes a model with its checks, and a changed file is told', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const importer = D.require('io/import');
    const datasets = D.require('data/datasets');
    const zip = D.require('platform/storage/zip');
    const pkg = await D.ensure(['kontrollera'], () => D.require('data/permit-package'));
    const bytes = new TextEncoder().encode(fixtures.ifcText({ walls: 2 }));
    const built = await pkg.build({ model: { name: 'lovhuset.ifc', bytes }, drawings: null, report: REPORT, facts: { model: 'Lovhuset', date: '2026-12-06' } });
    const made = [];
    try {
      const file = new File([built.blob], built.name);
      assert.ok(await D.require('io/importers/permit-package').sniff(file), 'known by its table of contents');
      const meta = await importer.run(file, {}, null, 'Lovhuset inlämnat');
      made.push(meta.id);
      const ds = await datasets.get(meta.id);
      assert.equal(ds.kind, 'model');
      const p = ds.source.permit;
      assert.ok(p && p.format === 'dataspatium-permit-package/1' && p.ok === true && p.ready === true && p.kind === 'permit', JSON.stringify(p));
      assert.equal(p.files.length, 2, 'the model and the report');
      const kept = await D.require('data/dataset-files').list(meta.id, 'bilaga');
      assert.deepEqual(kept.map((f) => f.name), [built.files[1].path], 'the report kept beside the model');
      assert.ok(await D.require('data/model').original(meta.id), 'the model is the original');
      // The report changed after the package was made, and a file nobody listed.
      const entries = await zip.readZip(new Uint8Array(await built.blob.arrayBuffer()));
      entries[built.files[1].path] = new TextEncoder().encode('Ändrad rapport');
      entries['Bilaga.txt'] = new TextEncoder().encode('Inte förtecknad');
      const changed = await zip.createZip(entries);
      const meta2 = await importer.run(new File([changed], 'andra.zip'), {}, null, 'Lovhuset ändrat');
      made.push(meta2.id);
      const p2 = (await datasets.get(meta2.id)).source.permit;
      assert.equal(p2.ok, false);
      assert.ok(p2.files.find((f) => f.path === built.files[1].path && !f.ok && !f.missing), 'the changed report');
      assert.deepEqual(p2.extra, ['Bilaga.txt'], 'the file nobody listed');
      // A ZIP without the table of contents is no package.
      delete entries[Object.keys(entries).find((n) => /\.json$/.test(n))];
      assert.ok(!(await D.require('io/importers/permit-package').sniff(new File([await zip.createZip(entries)], 'x.zip'))), 'no package');
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
  });

  test('permit review: the card shows the checks, compares with the last submission and keeps the decision', async (assert) => {
    const fixtures = D.require('tests/fixtures/ifc');
    const importer = D.require('io/import');
    const datasets = D.require('data/datasets');
    const idb = D.require('platform/storage/idb');
    const pkg = await D.ensure(['kontrollera'], () => D.require('data/permit-package'));
    const packageOf = async (walls) => {
      const got = await pkg.build({ model: { name: 'lovhuset.ifc', bytes: new TextEncoder().encode(fixtures.ifcText({ walls })) }, drawings: null, report: REPORT, facts: { model: 'Lovhuset', date: '2026-12-06' } });
      return new File([got.blob], got.name);
    };
    const made = [];
    let el = null;
    try {
      const first = await importer.run(await packageOf(2), {}, null, 'Lovhuset första');
      made.push(first.id);
      await wait(20);
      const second = await importer.run(await packageOf(2), {}, null, 'Lovhuset komplettering');
      made.push(second.id);
      const downloads = [];
      const ctx = { ui: { button: D.require('ui/basic').button }, services: { files: { download: (blob, name) => downloads.push(name), safeName: (s, ext) => s + '.' + ext } } };
      const mod = await D.ensure(['kontrollera'], () => D.require('ui/kinds/permit-review-card'));
      assert.equal(mod.card(ctx, { id: 'x', kind: 'model', source: { kind: 'file' } }), null, 'no card for a model that did not come as a package');
      el = mod.card(ctx, await datasets.get(second.id));
      document.body.appendChild(el);
      assert.equal(el.querySelector('[data-permit-review-files]').getAttribute('data-permit-review-files'), 'ok');
      assert.equal(el.querySelector('[data-permit-review-ready]').getAttribute('data-permit-review-ready'), 'true');
      const attachment = /** @type {any} */ (await waitFor(() => el.querySelector('[data-permit-review-attachment] button'), 5000, 'the report to save'));
      attachment.click();
      await waitFor(() => downloads.length, 3000, 'the download');
      const against = /** @type {any} */ (await waitFor(() => el.querySelector('[data-permit-review-against]'), 5000, 'the last submission'));
      against.value = first.id; against.dispatchEvent(new Event('change', { bubbles: true }));
      /** @type {any} */ (el.querySelector('[data-permit-review-compare] button')).click();
      const changes = await waitFor(() => el.querySelector('[data-permit-review-changes]'), 60000, 'the comparison');
      assert.equal(changes.getAttribute('data-permit-review-changes'), '0,0,0', 'the same model: ' + el.textContent);
      const caseNumber = /** @type {any} */ (el.querySelector('[data-permit-review-case]'));
      caseNumber.value = 'BN 2026-123';
      const outcome = /** @type {any} */ (el.querySelector('[data-permit-review-outcome]'));
      outcome.value = 'beviljat';
      /** @type {any} */ (el.querySelector('[data-permit-review-decide] button')).click();
      await waitFor(() => el.querySelector('[data-permit-review-decided="beviljat"]'), 5000, 'the decision');
      const kept = (await datasets.get(second.id)).source.permit;
      assert.ok(kept.decision.caseNumber === 'BN 2026-123' && kept.decision.outcome === 'beviljat' && kept.ok === true, JSON.stringify(kept.decision));
      const marks = await D.require('data/process-guide').marks(second.id);
      assert.ok(marks.receive && marks.receive.ok === true && marks.changes && marks.decision && marks.decision.ok === true, JSON.stringify(marks));
      const p = await D.require('data/process-guide').progress(second.id, 'lovgranskning');
      assert.equal(p.done, 3, 'three of the review\'s steps done');
    } finally {
      if (el) el.remove();
      for (const id of made) { await datasets.remove(id).catch(() => {}); await idb.deleteSetting('process.' + id).catch(() => {}); }
    }
  });
})();

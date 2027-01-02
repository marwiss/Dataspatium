// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of what the app says on the way out and of where a table came from: a refused internet access in Exportera with its way on
 * (J139), what a portal description lacks before it is written (J144), the server of a table read before its name was kept (J136), and
 * one word for an information container (J110).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('dataspatium.export.formats');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const datasets = D.require('data/datasets');
  const { start, waitFor } = D.require('tests/person');

  test('told on the way: Exportera says what the portal description lacks and leads to it, and a refused internet access has its button', async (assert) => {
    const p = await start(); const { shell } = p; let meta = null; const exporter = D.require('io/export'); const own = exporter.exportDataset;
    try {
      meta = await datasets.create({ name: 'Badplatser', columns: [{ name: 'namn', type: 'text' }], rows: [['Norra']], description: '' });
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'the dataset'); shell.store.set({ selectedId: meta.id }); await shell.activate('exportera');
      const formats = () => p.all('.dm-center dm-select').find((x) => (x.options || []).some((o) => o.value === 'dcat'));
      const pick = async () => { const el = await waitFor(formats, 10000, 'the formats'); el.value = 'dcat'; el.dispatchEvent(new Event('change', { bubbles: true })); };
      await pick(); const note = await waitFor(() => p.see('[data-portal-note="description publisher contactName contactEmail"]'), 5000, 'what is missing');
      assert.ok(note.textContent.includes(t('dcat.publisher')) && note.textContent.includes(t('dcat.noaddress')), note.textContent);
      // Refused: the words and the button stay, and a second try that goes well takes them away.
      let tries = 0; exporter.exportDataset = async () => { if (!tries++) throw new Error(t('consent.denied', { purpose: t('consent.purpose.components') })); return { blob: new Blob(['x']), filename: 'badplatser.rdf' }; };
      await p.press('[data-course="export"]'); await waitFor(() => p.see('[data-export-denied] [data-consent-way="components"]'), 5000, 'the way on');
      shell.store.set({ selectedId: meta.id }); await pick(); assert.ok(p.see('[data-export-denied] [data-consent-way="components"]'), 'also when the form is drawn again');
      await p.press('[data-consent-way="components"]'); await waitFor(() => tries === 2 && !p.see('[data-consent-way]'), 5000, 'tried again'); assert.equal(p.saved.length, 1, 'and the file written');
      await p.press('[data-portal-open]'); await waitFor(() => shell.store.get().mode === 'hantera' && p.see('.dm-center').textContent.includes(t('dcat.help')), 10000, 'the description');
    } finally { exporter.exportDataset = own; await p.leave(); if (meta) await datasets.remove(meta.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('told on the way: a table read before its server\'s name was kept names it while the server is among the places, and else says no more than it knows', async (assert) => {
    const p = await start(); const { shell } = p; const places = D.require('platform/storage/places'); let meta = null; let pin = null;
    try {
      pin = await places.pinServer({ id: 'told-server', name: 'Provservern' });
      meta = await datasets.create({ name: 'Status förr', columns: [{ name: 'a', type: 'text' }], rows: [['1']], source: { kind: 'derived', cdeList: { connectorId: 'told-server', projectId: 'p', model: 'm', what: 'element_status', at: '2026-12-20T08:00:00Z' } } });
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === meta.id), 5000, 'the dataset'); shell.store.set({ selectedId: meta.id, datasetTab: 'overview' }); await shell.activate('hantera');
      await waitFor(() => (p.see('.dm-center') || { textContent: '' }).textContent.includes('Provservern · '), 10000, 'the server as its source');
      await places.forget(pin.id); pin = null; shell.store.set({ selectedId: null }); shell.store.set({ selectedId: meta.id });
      await waitFor(() => p.see('.dm-center').textContent.includes(t('datasets.source.made')), 10000, 'no guess without it');
    } finally { if (pin) await places.forget(pin.id).catch(() => {}); await p.leave(); if (meta) await datasets.remove(meta.id).catch(() => {}); }
    return 'ok';
  }, 60000);

  test('told on the way: an information container is called the same in every text about the server (J110)', async (assert) => {
    const words = D.require('i18n/sv'); const wrong = Object.entries(words).filter(([k, v]) => /^(cde|places|admin|opencde)\./.test(k) && /beh\u00e5llar/i.test(String(v))).map(([k]) => k);
    assert.deepEqual(wrong, []);
    return 'ok';
  });
})();

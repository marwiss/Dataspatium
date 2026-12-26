// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of a building read out of a set of drawings (P-2969): two plans, a section and an elevation of a made-up house
 * (tests/fixtures/house-set) become a model of two storeys, by commands and through the interface, and the heights come from the section
 * and the elevation with their source (data/drawing-heights). No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets');
  commands.setStrict(true);
  /** @type {string[]} */ const made = []; const yes = { approve: async () => true };
  const set = () => D.require('tests/fixtures/house-set');
  const pdf = async (name) => { const d = await D.require('io/import').runFiles([new File([set().pdf()], name + '.pdf', { type: 'application/pdf' })], { format: 'documents' }, name); made.push(d.id); return d; };
  const page = (doc, n) => D.require('data/underlay-drawing').read({ dataset: doc.id, kind: 'pdf', file: doc.name + '.pdf', page: n, storey: '', origin: [0, 0], scale: 100, rotation: 0, units: 'pt', opacity: 1, visible: true });
  const FACTOR = 0.0254 / 72 * 100;

  test('drawing set: the levels, the floors, the openings and the roof of a section and an elevation', async (assert) => {
    await D.ensure(['bearbeta', 'ai']); const heights = D.require('data/drawing-heights'); const doc = await pdf('Husritningar'); const [plan, section, south] = await Promise.all([1, 3, 4].map((n) => page(doc, n)));
    const texts = (x) => x.source.items.filter((y) => y.kind === 'text'); assert.deepEqual([plan, section, south].map((x) => heights.kindOf(texts(x))), ['', 'section', 'elevation']);
    const a = heights.read(section.source, { factor: FACTOR, kind: 'section' }); const b = heights.read(south.source, { factor: FACTOR, kind: 'elevation' }); throw new Error(JSON.stringify([a, b, heights.together([{ read: a, from: 3 }, { read: b, from: 4 }])]));
  }, 60000);

  test('drawing set: cleanup', async () => { for (const id of made) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();

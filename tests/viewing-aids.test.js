// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Viewing aids that do not wait for a large model's file to be written (P-2568): the open model has them at once, no view is drawn anew and the
 * model is as old as before, the page asks before it is left meanwhile, and they are there when the model is opened again. Made-up models only.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const small = D.require('tests/fixtures/small-ifc');
  const datasets = D.require('data/datasets');

  test('viewing aids: the links, the backdrops and the status chosen are there at once and written in a while (P-2568)', async (t) => {
    const make = async (/** @type {string} */ name) => { const s = small.start({ name: name + '.ifc' }); s.contain(s.storeys[0], [s.add(`IFCWALL('${s.G()}',$,'Vägg',$,$,#${s.place()},#${s.box(5, 0.2, 1)},$,.SOLIDWALL.)`)]); return (await D.require('io/import').run(s.file(), { format: 'model' }, null, name)).id; };
    await D.ensure(['draw', 'bearbeta']); const links = D.require('data/model-links'); const underlays = D.require('data/underlays'); const status = D.require('data/draw-status');
    const [one, two] = [await make('Hus 1'), await make('Hus 2')];
    try {
      await datasets.flushSaves(); const at = (await datasets.get(one)).updatedAt; const place = { up: '', scale: 2, turn: 10, x: 1, y: 0, z: 0 };
      const aids = /** @type {Array<[string, () => Promise<any>, () => Promise<any>, any]>} */ ([['links', () => links.write(one, [two]), () => links.read(one), [two]], ['place', () => links.setPlace(one, two, place), () => links.places(one), { [two]: place }],
        ['status', () => status.keep(one, 'EXISTING'), () => status.of(one), 'EXISTING'], ['backdrops', () => underlays.write(one, []), () => underlays.read(one), []]]);
      for (const [name, put, read, want] of aids) {
        await put(); t.deepEqual([await read(), datasets.hasPendingSaves(one)], [want, true], name + ': at once, and still to be written');
        await datasets.flushSaves(); datasets.close(one); t.deepEqual([await read(), datasets.hasPendingSaves(one), (await datasets.get(one)).updatedAt], [want, false, at], name + ': kept, and the model is as old as before');
      }
    } finally { for (const id of [one, two]) await datasets.remove(id, { quiet: true }); }
  }, 60000);
})();

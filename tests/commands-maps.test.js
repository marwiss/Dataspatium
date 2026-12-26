// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * change_map (P-2852, data/commands-maps): colours by a column with own classes and texts, labels, the layers' order, the legend and the
 * part shown by corners or by a scale, and that nothing is saved when a part of the wish cannot be done. Nothing is fetched.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); commands.setStrict(true); // every answer is compared with the register
  const datasets = D.require('data/datasets'); const charts = D.require('viz/charts'); const t = D.require('ui/i18n').t;
  const run = (/** @type {string} */ name, /** @type {any} */ args) => commands.run(name, args, { approve: async () => true });
  /** The arguments with those not named as null, as an AI sends them. @param {any} a */
  const layer = (a) => Object.assign({ name: null, remove: null, visible: null, color_by: null, mode: null, classes: null, values: null, label: null, designations: null, color: null, opacity: null, weight: null, radius: null }, a);
  const value = (/** @type {any} */ a) => Object.assign({ value: null, from: null, to: null, color: null, label: null }, a);
  const view = (/** @type {any} */ a) => Object.assign({ bounds: null, center: null, scale: null, crs: null, all: null }, a);
  const change = (/** @type {string} */ chart, /** @type {any} */ a) => run('change_map', Object.assign({ chart, name: null, basemap: null, legend: null, height: null, view: null, order: null, layers: null }, a));

  test('commands: a saved map gets colours by value, labels, an order, an extent and a scale, and keeps what it had when a part fails', async (assert) => {
    const places = await datasets.create({ name: 'Kartprov platser', columns: [{ name: 'ort', type: 'text' }, { name: 'slag', type: 'text' }, { name: 'antal', type: 'integer' }, { name: 'lon', type: 'number' }, { name: 'lat', type: 'number' }],
      rows: [['A', 'skola', 10, 16.50, 59.60], ['B', 'skola', 200, 16.55, 59.61], ['C', 'bibliotek', 900, 16.60, 59.62]] });
    const areas = await datasets.create({ name: 'Kartprov ytor', columns: [{ name: 'namn', type: 'text' }, { name: 'geometri', type: 'text' }], rows: [['Yta', 'POLYGON((16.5 59.6, 16.6 59.6, 16.6 59.62, 16.5 59.6))']] });
    let id = '';
    try {
      const made = await run('create_map', { dataset: places.id, name: 'Kartprov', basemap: null }); assert.ok(made.ok, made.error); id = made.result.id;
      assert.ok((await run('add_map_layer', { chart: id, dataset: areas.id })).ok);
      const first = await change('Kartprov', { order: ['Kartprov platser'], legend: true, view: view({ center: [16.55, 59.61], scale: 20000 }), layers: [layer({ layer: 'Kartprov platser', color_by: 'antal', label: 'ort', name: 'Platser',
        values: [value({ from: 100, to: 1000, color: '#aa0000', label: 'stor' }), value({ from: 0, to: 100, color: '#00aa00', label: 'liten' })] }), layer({ layer: 'Kartprov ytor', color: '#112233', opacity: 0.2 })] });
      assert.ok(first.ok, first.error); const r = first.result; const top = r.layers[0];
      assert.equal(JSON.stringify([top.name, top.color_by, top.mode, top.label, top.drawn, top.rows]), JSON.stringify(['Platser', 'antal', 'graduated', 'ort', 3, 3]));
      assert.equal(JSON.stringify(top.legend), JSON.stringify([{ color: '#00aa00', label: 'liten' }, { color: '#aa0000', label: 'stor' }]), 'the classes in their order with their own texts');
      assert.equal(JSON.stringify(r.view), JSON.stringify({ center: [16.55, 59.61], scale: 20000 }));
      const kept = await charts.get(id); assert.equal(kept.map.layers[1].name, 'Platser', 'the topmost is drawn last'); assert.equal(kept.map.layers[0].style.fillColor, '#112233');
      const svg = await (await D.require('viz/leaflet').toBlob(kept, 'svg', { width: 800, height: 480 })).text(); assert.ok(svg.includes('#aa0000') && svg.includes('#00aa00'), 'the picture has the colours');
      const kind = await change(id, { layers: [layer({ layer: '1', color_by: 'slag', values: [value({ value: 'skola', color: '#0000ff', label: 'Skolor' })] })] });
      assert.ok(kind.ok, kind.error); const legend = kind.result.layers[0].legend; assert.ok(kind.result.layers[0].mode === 'category' && legend[0].color === '#0000ff' && legend[0].label === 'Skolor' && legend[1].label === 'bibliotek', JSON.stringify(legend));
      const box = await change(id, { view: view({ bounds: [580000, 6600000, 590000, 6606000], crs: 'EPSG:3006' }) }); assert.ok(box.ok, box.error);
      assert.ok(box.result.view.scale > 45000 && box.result.view.scale < 52000, '10 km over 800 pixels: ' + box.result.view.scale);
      const before = JSON.stringify((await charts.get(id)).map);
      for (const [wish, said] of /** @type {Array<[any, string]>} */ ([
        [{ legend: false, layers: [layer({ layer: 'Platser', color_by: 'saknas' })] }, D.require('data/check-answer').noColumn('saknas', ['ort', 'slag', 'antal', 'lon', 'lat'])],
        [{ legend: false, layers: [layer({ layer: 'Platser', color_by: 'slag', mode: 'graduated' })] }, t('commands.map.err.number', { name: 'slag' })],
        [{ legend: false, layers: [layer({ layer: 'Platser', mode: 'plan_symbols' })] }, t('commands.map.err.symbols', { name: 'Platser' })],
        [{ legend: false, view: view({ center: [580000, 6600000], scale: 1000 }) }, t('commands.map.err.degrees')],
        [{ legend: false, layers: [layer({ layer: 'Vägar', visible: false })] }, t('commands.map.err.layer', { name: 'Vägar', list: '1 Platser, 2 Kartprov ytor' })]])) {
        const no = await change(id, wish); assert.ok(!no.ok && no.error === said, JSON.stringify(no));
      }
      assert.equal(JSON.stringify((await charts.get(id)).map), before, 'nothing is saved when a part cannot be done');
      const last = await change(id, { view: view({ all: true }), layers: [layer({ layer: 'Platser', color_by: '', label: '' }), layer({ layer: 'Kartprov ytor', remove: true })] });
      assert.ok(last.ok && last.result.view === null && last.result.layers.length === 1 && last.result.layers[0].color_by === null && last.result.layers[0].label === null, JSON.stringify(last)); assert.ok(await datasets.get(areas.id), 'the dataset stays');
    } finally { if (id) await charts.remove(id); await datasets.remove(places.id); await datasets.remove(areas.id); }
    return 'ok';
  });
})();

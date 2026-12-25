// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of volumes net and gross (P-1516): a wall's volume is right whether its openings are cut in its body or stand as
 * IfcOpeningElement, in both engines and in every place that lists volumes, and a gross value never stands silently for a net one.
 * The expected volumes are reckoned by hand (tests/fixtures/void-walls).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (k, p) => D.t(k, p);
  const near = (a, b, tol = 2e-3) => typeof a === 'number' && Math.abs(a - b) <= tol;
  const walls = () => D.require('tests/fixtures/void-walls');
  const at = (out, name) => out.columns.findIndex((c) => c.name === name);
  /** What is measured before the openings are cut: a body that is cut already has no more. */
  const before = (name) => (name === 'cut' || name === 'faceted' ? 2.58 : 3);
  const load = (options, name) => D.require('io/import').run(new File([walls().ifcText(options)], 'halvaggar.ifc'), { format: 'model' }, null, name);

  test('volumes: both engines cut the openings once, whatever the file says of itself, and leave them when asked for the gross', async (assert) => {
    const { NET, ifcText } = walls();
    await D.ensure(['draw'], async () => {
      const ifc = D.require('engines/ifc'); const quantities = D.require('analysis/element-quantities');
      try {
        for (const o of [{}, { view: 'ReferenceView_V1.2' }, { unit: /** @type {'mm'} */ ('mm') }]) {
          const text = ifcText(o); const bytes = new TextEncoder().encode(text);
          const names = new Map(Array.from(text.matchAll(/#(\d+)=IFCWALL\('[^']*',\$,'(\w+)'/g), (m) => [Number(m[1]), m[2]]));
          assert.equal(names.size, Object.keys(NET).length);
          for (const engine of ['ifclite', 'web-ifc']) for (const gross of [false, true]) {
            const got = await ifc.meshes(gross ? await quantities.uncut(bytes) : bytes, { engine }); const volumes = new Map(got.stats.map((s) => [s[0], s[2]]));
            for (const [id, name] of names) assert.ok(near(volumes.get(id), gross ? before(name) : NET[name]), `${engine} ${JSON.stringify(o)} ${gross ? 'gross' : 'net'} ${name}: ${volumes.get(id)}`);
          }
        }
      } finally { ifc.terminate(); }
    });
    return 'ok';
  }, 180000);

  test('volumes: Mängder shows net and gross from each source, and tells of gross values and of a net one that ignores the holes', async (assert) => {
    const datasets = D.require('data/datasets'); const { NET } = walls(); const made = [];
    const lists = await D.ensure(['draw'], () => D.require('analysis/quantity-list')); const coverage = D.require('analysis/quantity-coverage'); const quantities = D.require('analysis/element-quantities');
    try {
      const m = await load({}, 'Hålväggar'); made.push(m.id);
      const names = Object.keys(NET); const sum = (of) => names.reduce((n, x) => n + of(x), 0);
      const count = async (source) => { const out = await lists.compute(m.id, { groups: ['typ'], category: 'byggdel', source }); return { out, wall: out.rows.find((r) => r[0] === 'IfcWall'), cell(name) { return this.wall[at(out, name)]; } }; };
      const mixed = await count('mixed'); const geometry = await count('geometry'); const file = await count('file');
      assert.ok(near(geometry.cell('volym_m3'), sum((x) => NET[x]), 0.01) && near(geometry.cell('volym_brutto_m3'), sum(before), 0.01), JSON.stringify(geometry.wall));
      // The file's own net volume stands where it has one: wrongnet's is 3.
      assert.ok(near(mixed.cell('volym_m3'), sum((x) => (x === 'wrongnet' ? 3 : NET[x])), 0.01) && near(mixed.cell('volym_brutto_m3'), sum(before), 0.01), JSON.stringify(mixed.wall));
      assert.deepEqual([file.cell('volym_m3'), file.cell('volym_brutto_m3')], [5.58, 9], 'the net of two walls, the gross of three');
      assert.equal(mixed.out.columns[at(mixed.out, 'volym_m3')].label, t('model.col.volym_netto_m3'));
      assert.deepEqual(mixed.out.coverage.gross, { used: 0, only: 0, cut: 2, same: { n: 0, names: [] }, differs: { n: 1, names: ['wrongnet'] } });
      assert.deepEqual(file.out.coverage.gross, { used: 0, only: 1, cut: 0, same: { n: 1, names: ['wrongnet'] }, differs: { n: 0, names: [] } });
      assert.ok(coverage.warning(mixed.out.coverage).includes(t('coverage.net.differs', { n: 1, names: 'wrongnet' })) && coverage.lines(mixed.out.coverage).includes(t('coverage.gross.cut', { n: 2 })), coverage.lines(mixed.out.coverage).join('\n'));
      assert.ok(coverage.warning(file.out.coverage).includes(t('coverage.gross.only', { n: 1 })) && coverage.warning(file.out.coverage).includes(t('coverage.net.same', { n: 1, names: 'wrongnet' })));
      // Nothing is written: the file's values stay.
      const said = await D.require('data/model').rowsOf(m.id, 'select sum(varde) as v, count(*) as n from _quantities'); assert.deepEqual([said[0].n, Math.round(said[0].v * 100) / 100], [5, 14.58]);

      // The same for what is marked: a wall with only a gross volume in the file is measured.
      const rows = await D.require('data/model').rowsOf(m.id, "select id, namn from data where typ = 'IfcWall'"); const idOf = (name) => Number(rows.find((r) => r.namn === name).id);
      const from = await quantities.fromFile(m.id, [idOf('onlygross'), idOf('rightnet')]); const holes = await quantities.voidsOf(m.id);
      assert.deepEqual([from.get(idOf('onlygross')).volym, from.get(idOf('onlygross')).brutto, from.get(idOf('rightnet')).volym, holes.has(idOf('plain')), holes.get(idOf('open'))], [null, 3, 2.58, false, true]);
      const marked = await D.ensure(['ai'], () => D.require('ui/bearbeta/marked-sum')); const stats = await quantities.some(m.id, [idOf('onlygross'), idOf('plain'), idOf('open')]);
      assert.equal(stats.size, 3, 'only those asked for');
      const got = marked.sums(['onlygross', 'plain', 'open'].map((name) => ({ id: idOf(name), typ: 'IfcWall', file: from.get(idOf(name)) || null, hal: holes.has(idOf(name)) })), (id) => stats.get(id));
      assert.ok(near(got.volym.sum, 2.58 + 3 + 2.58) && got.volym.measured === 3 && got.brutto.sum > 5.99 && got.brutto.lacking === 1, JSON.stringify(got));

      // Without openings the file's gross volume is the net one, and it is told.
      const plain = await D.require('io/import').run(new File([walls().ifcText({ names: ['onlygross'] }).replace(/#\d+=IFCRELVOIDSELEMENT\([^\n]*\n/, '')], 'utan.ifc'), { format: 'model' }, null, 'Utan hål'); made.push(plain.id);
      const one = await lists.compute(plain.id, { groups: ['typ'], category: 'byggdel', source: 'file' });
      assert.deepEqual([one.rows[0][at(one, 'volym_m3')], one.coverage.gross.used, one.coverage.gross.only], [3, 1, 0]);
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 180000);

  test('volumes: a schedule\'s layers, the climate and the dashboard take the net volume where the file has only the gross one', async (assert) => {
    const datasets = D.require('data/datasets'); const made = [];
    try {
      const m = await load({ names: ['open', 'layers', 'onlygross', 'rightnet'] }, 'Hålväggar 2'); made.push(m.id);
      const climate = await D.ensure(['analysera'], () => D.require('analysis/climate')); const data = await climate.gather(m.id);
      const of = (name) => data.posts.filter((p) => p.namn === name); const volume = (name) => of(name).reduce((n, p) => n + p.volume, 0);
      for (const name of ['open', 'layers', 'onlygross', 'rightnet']) assert.ok(near(volume(name), 2.58), name + ': ' + volume(name));
      assert.deepEqual([of('open')[0].sources.volume, of('onlygross')[0].sources.volume, of('rightnet')[0].sources.volume, of('layers').length], ['measured', 'measured', 'qto', 3]);
      const raw = climate.quantitiesOf('IfcWall', [['GrossVolume', 3, 'volym']], { volume: 3, openings: 1 }); assert.deepEqual([raw.volume, raw.sources.volume], [3, 'gross'], 'not measured, the source says it');
      const board = await D.ensure(['visualisera'], () => D.require('viz/model-dashboard')); const figures = await board.figures(await datasets.get(m.id));
      assert.ok(figures.volumes.length === 1 && near(figures.volumes[0][1], 5.16, 0.01), 'the file\'s net one and the measured one: ' + JSON.stringify(figures.volumes));
      const schedule = await D.ensure(['model'], () => D.require('analysis/schedule'));
      const layers = await schedule.run(m.id, { applicability: [{ entity: { name: 'IFCWALL' } }], geometry: true, columns: [{ Identifier: 'material', Name: 'Material', path: 'layer.Material' }, { Identifier: 'volym', Name: 'Volym', path: 'layer.Volume' }] });
      const share = (name) => (layers.rows.find((r) => r[0] === name) || [])[1];
      assert.ok(!layers.gross, 'a net or measured value is no gross one');
      assert.ok(near(share('Gips'), 0.258) && near(share('Regel'), 1.935) && near(share('Puts'), 0.387), JSON.stringify(layers.rows));
      // Without openings the gross value is the net one: the climate, the dashboard and the list say that it was used (P-1543).
      const plain = await D.require('io/import').run(new File([walls().ifcText({ names: ['onlygross'] }).replace(/#\d+=IFCRELVOIDSELEMENT\([^\n]*\n/, '')], 'utan.ifc'), { format: 'model' }, null, 'Utan hål 2'); made.push(plain.id);
      const post = (await climate.gather(plain.id)).posts.find((p) => p.namn === 'onlygross'); assert.deepEqual([post.volume, post.sources.volume, climate.solidOf([Object.assign({ basis: 'volume' }, post)]), climate.solidOf([Object.assign({ basis: null }, post)])], [3, 'solid', 1, 0]);
      const said = /** @type {any} */ ({}); const own = await board.figures(await datasets.get(plain.id), said); assert.deepEqual([own.volumes, said.gross], [[['IfcWall', 3]], 1]);
      const lists = await D.ensure(['draw'], () => D.require('analysis/quantity-list')); const list = await lists.compute(plain.id, { applicability: [{ entity: { name: 'IFCWALL' } }], columns: [{ Identifier: 'namn', Name: 'Namn', path: 'Name' }, { Identifier: 'volym', Name: 'Volym', path: 'layer.Volume' }] }, schedule.TOOL);
      assert.deepEqual([list.rows[0][1], list.coverage.gross.used], [3, 1]); assert.ok(D.require('analysis/quantity-coverage').lines(list.coverage).includes(t('coverage.gross.used', { n: 1 })));
    } finally { for (const id of made) await datasets.remove(id).catch(() => {}); }
    return 'ok';
  }, 180000);
})();

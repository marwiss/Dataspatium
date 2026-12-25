// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** How the readers take objects made of objects (P-2632, step 0): what they say of placeholders, and of one wall at two depths. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness'); const datasets = D.require('data/datasets'); const parts = D.require('tests/fixtures/object-parts');
  const say = (what, x) => console.log('DATASPATIUM-LOG: STEG0 ' + what + ' ' + JSON.stringify(x));
  async function opened(fn) { const ds = await D.require('io/import').run(new File([parts.text()], 'delar.ifc'), { format: 'model' }, null, 'Delar'); try { return await fn(ds); } finally { await datasets.remove(ds.id, { quiet: true }); } }
  const rows = async (id, sql) => { const { engine } = await datasets.ensureOpen(id); const r = await engine.exec(sql); return r[0] ? r[0].values : []; };

  test('object parts: the table of the model', () => opened(async (ds) => {
    say('data', await rows(ds.id, "select typ, namn, kategori, vaning, typnamn from data where namn like 'Plats%' or namn in ('Skylt','Stolpe','Tavla','Skylttyp') or typ like '%Type'"));
    say('antal', await rows(ds.id, "select typ, count(*) from data where kategori = 'byggdel' group by typ")); return 'ok';
  }));
  test('object parts: both engines draw', async () => {
    const engine = D.require('engines/ifc');
    for (const name of ['ifclite', 'web-ifc']) { const out = await engine.meshes(new TextEncoder().encode(parts.text()), { engine: name }); engine.release(); const v = new Map(out.stats.map((s) => [Number(s[0]), Math.round(s[2] * 1e4) / 1e4])); say(name, [out.elements, ...[...parts.text().matchAll(/#(\d+)=IFC(?:PLATE|BUILDINGELEMENTPART|COVERING|WALL)\('[^']*',\$,'([^']*)'/g)].map((m) => m[2] + '=' + v.get(Number(m[1])))]); }
    return 'ok';
  });
  test('object parts: the climate', () => opened(async (ds) => {
    const climate = await D.ensure(['kontrollera', 'analysera'], () => D.require('analysis/climate')); const data = await climate.gather(ds.id);
    say('klimat', data.posts.map((p) => [p.namn, p.name || p.label, p.volume, p.area])); return 'ok';
  }));
  test('object parts: the graph', () => opened(async (ds) => {
    const local = await D.ensure(['families'], () => D.require('data/ifc-local-graph')); const made = await local.build(ds.id); say('graf', { nodes: made.nodes, edges: made.edges, skipped: made.skipped }); await datasets.remove(made.meta.id, { quiet: true }); return 'ok';
  }));
})();

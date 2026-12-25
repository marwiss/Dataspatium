// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a building model saved as an IFC5 graph (P-809, data/ifcx-from-model, tier Experimentell): what does not follow is counted
 * class by class and said before anything is saved; the graph has every object at the path its GlobalId gives, a layer per discipline
 * on the base and the source's name, file, checksum and version; the model is as it was; and below the tier it is neither offered nor done.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = (k, p) => D.t(k, p);
  const tool = () => D.ensure(['ifcx'], () => D.require('data/ifcx-from-model'));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function waitFor(fn, timeoutMs, label) { const t0 = performance.now(); for (;;) { const v = await fn(); if (v) return v; if (performance.now() - t0 > timeoutMs) throw new Error('timeout waiting for ' + label); await wait(50); } }
  /** The fixture's house with what IFC5 has no form for: a task, a door type that no door has, a relationship, a port and a document, an address, a boundary with its surface, a material's profile and a stair flight with its steps. */
  function text() {
    const base = D.require('tests/fixtures/ifc').ifcText({ spaces: true, groups: true, doors: 1 });
    const room = (/#(\d+)=\s*IFCSPACE\(/.exec(base) || [])[1]; const walls = [...base.matchAll(/#(\d+)=\s*IFCWALL\(/g)].map((m) => m[1]); let g = 0; const G = () => `'${('0Sparatest' + String(++g).padStart(12, '0')).slice(0, 22)}'`;
    return base.replace(/(IFCSITE\([^;]*,12\.,\$,)\$/, '$1#990006').replace(/ENDSEC;\s*END-ISO/, [
      `#990001=IFCTASK(${G()},$,'Resa stommen',$,$,$,$,$,$,.F.,$,$,.CONSTRUCTION.);`, `#990002=IFCFURNITURETYPE(${G()},$,'Oanvänd stol',$,$,$,$,$,$,.NOTDEFINED.,$);`,
      `#990003=IFCRELCONNECTSPATHELEMENTS(${G()},$,$,$,$,#${walls[0]},#${walls[1]},(),(),.ATEND.,.ATSTART.);`, `#990004=IFCDISTRIBUTIONPORT(${G()},$,'Uttag',$,$,$,$,$,$,$);`,
      "#990005=IFCDOCUMENTREFERENCE('https://example.org/brand','B1','Brandritning',$,$);",
      "#990006=IFCPOSTALADDRESS($,$,$,$,('Kvarngatan 1'),$,'Kvarnby',$,$,$);", `#990007=IFCRELSPACEBOUNDARY(${G()},$,$,$,#${room},#${walls[0]},#990008,.PHYSICAL.,.EXTERNAL.);`, '#990008=IFCCONNECTIONSURFACEGEOMETRY(#990009,$);', '#990009=IFCPLANE(#990010);', '#990010=IFCAXIS2PLACEMENT3D(#990011,$,$);', '#990011=IFCCARTESIANPOINT((0.,0.,0.));',
      `#990012=IFCSTAIRFLIGHT(${G()},$,'Lopp 1',$,$,#990013,$,$,16,15,170.,260.,.STRAIGHT.);`, '#990013=IFCLOCALPLACEMENT($,#990010);', "#990014=IFCMATERIALPROFILE('Pelare',$,$,#990015,$,$);", "#990015=IFCRECTANGLEPROFILEDEF(.AREA.,'P 100x100',$,100.,100.);",
    ].join('\n') + '\nENDSEC;\nEND-ISO');
  }
  const load = (name) => D.require('io/import').run(new File([text()], 'kvarnen.ifc'), { format: 'model' }, null, name);

  test('ifcx save P-809: what an IFC5 graph will not have is counted by class, everything with a GlobalId either written or counted', async (assert) => {
    const src = text(); const ds = await load('Kvarnen'); const n = (cls) => [...src.matchAll(new RegExp(`=\\s*IFC(${cls})\\(`, 'g'))].length;
    try {
      const { objects, lost } = await (await tool()).losses(ds.id); const of = (key) => (lost.find((x) => x.key === key) || { n: 0, classes: [] });
      assert.equal(objects, n('WALL|SLAB|DOOR|SPACE|SITE|BUILDING|BUILDINGSTOREY|FURNITURE|COVERING|BUILDINGELEMENTPROXY|STAIRFLIGHT'), JSON.stringify(lost));
      assert.deepEqual([of('groups').n, of('plans').classes.map((x) => x[0]).sort()], [0, ['IfcActor', 'IfcTask']], 'a system is written');
      assert.deepEqual([of('types').classes, of('aside').classes, of('documents').classes], [[['IfcFurnitureType', 1]], [['IfcDistributionPort', 1]], [['IfcDocumentReference', 1]]]);
      assert.deepEqual([of('attributes').classes, of('addresses').classes], [[['IfcStairFlight', 1]], [['IfcSite', 1]]], 'the steps and the address; sizes, swings, elevations, the position, kinds, tags and long names are written: ' + JSON.stringify(of('attributes')));
      assert.deepEqual(of('layers').classes, [['IfcMaterialProfile', 1]], 'the layers of the walls are written');
      assert.ok(n('RELSPACEBOUNDARY') > 1); assert.equal(of('bounds').n, 1, 'the one with a surface'); assert.deepEqual(['shapes', 'addresses', 'layers', 'attributes', 'relations'].map((k) => of(k).why), ['form', 'form', 'form', 'app', 'form'], 'why');
      const rel = new Map(of('relations').classes); assert.equal(rel.get('IfcRelConnectsPathElements'), 1); assert.equal(rel.get('IfcRelAssignsToActor'), 2);
      assert.ok(!rel.has('IfcRelAggregates') && !rel.has('IfcRelAssignsToGroup') && !rel.has('IfcRelDefinesByType'), 'what is written is not counted');
      assert.ok(of('shapes').n >= n('WALL') && of('history').n >= n('WALL'), 'the shapes and who made them');
      assert.deepEqual([of('other').n, of('guids').n, of('twins').n], [0, 0, 0], JSON.stringify(of('other')));
      for (const l of lost) assert.ok(!t('ifc5save.lost.' + l.key, { n: '1' }).startsWith('ifc5save.'), l.key + ' has its words');
    } finally { await D.require('data/datasets').remove(ds.id); }
    return 'ok';
  }, 60000);

  test('ifcx save P-809: from Analysera a model becomes an IFC5 graph with its GlobalIds, layers and source, and stays as it was', async (assert) => {
    const datasets = D.require('data/datasets'); const model = D.require('data/model'); const step = D.require('data/ifc-step'); const tier = D.require('platform/tier'); const made = [];
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;'; document.body.appendChild(root);
    const ds = await load('Kvarnen A-modell'); made.push(ds.id); const before = (await model.original(ds.id)).bytes.slice();
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root); const q = (s) => /** @type {any} */ (root.querySelector(s));
      await waitFor(() => shell.store.get().datasets.some((d) => d.id === ds.id), 5000, 'the dataset');
      shell.store.set({ selectedId: ds.id, openModelTool: { datasetId: ds.id, tool: 'graph' } }); shell.activate('analysera');
      await waitFor(() => q('[data-ifc5-why="app"] [data-ifc5-loss="attributes"]'), 20000, 'what does not follow, before anything is saved');
      assert.ok(q('[data-ifc5-why="form"] [data-ifc5-loss="addresses"]').textContent.includes('IfcSite 1') && q('[data-ifc5-why="form"] [data-ifc5-loss="shapes"]') && !q('[data-ifc5-loss="groups"]'), q('[data-ifc5-lost]').textContent);
      assert.equal((await datasets.list()).filter((d) => d.kind === 'ifcx' && d.source && d.source.from === ds.id).length, 0, 'nothing yet');
      q('[data-ifc5-run]').click();
      const out = await waitFor(async () => { if (q('[data-ifc5-error]')) throw new Error(q('[data-ifc5-error]').textContent); return (await datasets.list()).find((d) => d.kind === 'ifcx' && d.source && d.source.from === ds.id && d.source.savedAt); }, 60000, 'the graph');
      made.push(out.id); const s = out.source;
      await waitFor(() => q('[data-ifc5-open]'), 10000, 'the receipt with the way to the graph'); assert.equal(shell.store.get().selectedId, ds.id, 'the model stays chosen beside it (G830)');
      assert.deepEqual([s.name, s.fileName, s.sha256, s.schema], ['Kvarnen A-modell', 'kvarnen.ifc', await D.require('platform/components').sha256Hex(before), 'IFC4']);
      assert.ok(s.objects > 5 && s.kept === s.objects, `${s.kept} of ${s.objects}`);
      // Each object under the path its GlobalId gives, and back.
      const { engine } = await datasets.ensureOpen(ds.id); const rows = (await engine.exec("select guid, namn, typ from data where typ in ('IfcWall', 'IfcSpace')"))[0].values;
      const graph = (await (await datasets.ensureOpen(out.id)).engine.exec('select id, etikett, namn from data'))[0].values; const byId = new Map(graph.map((r) => [r[0], r]));
      for (const [guid, name, typ] of rows) {
        const node = byId.get(step.uuidOf(guid)); assert.ok(node && node[1] === typ && node[2] === name, `${typ} ${name}: ${JSON.stringify(node)}`);
        assert.equal(step.globalIdOf(node[0]), guid, 'the path gives the GlobalId back');
      }
      const inIt = (await (await datasets.ensureOpen(out.id)).engine.exec("select count(*) from _edges e join data g on g.id = e.mal where e.typ = 'REF' and g.etikett = 'IfcBuildingSystem' and g.namn = 'Stomme'"))[0].values[0][0];
      assert.equal(Number(inIt), 2, 'the system is a node that its walls name');
      const layers = await D.require('data/ifcx-store').layers(out.id);
      assert.ok(layers.length >= 2 && layers[0].change.file.includes(t('ifcx.out.base')), 'the base first: ' + layers.map((l) => l.change.file).join(', '));
      const after = (await model.original(ds.id)).bytes; assert.ok(after.length === before.length && after.every((b, i) => b === before[i]), 'the model is as it was');
      // In Hantera the graph says where it is from and what it lacks.
      shell.store.set({ selectedId: out.id }); shell.activate('hantera');
      const card = await waitFor(() => q('[data-card="ifc5-saved"]'), 15000, 'the card');
      await waitFor(() => /kvarnen\.ifc/.test(card.textContent), 5000, 'the file on it');
      assert.ok(card.textContent.includes('Kvarnen A-modell') && card.querySelector('[data-ifc5-loss="relations"]'), card.textContent);
      card.querySelector('details').open = true;
      assert.ok(card.querySelector('[data-ifc5-lost]').offsetHeight > 0, 'the list opened');
      // Below Experimentell it is not offered, and refused.
      const was = tier.current();
      try {
        await tier.set(2);
        assert.equal(D.require('ui/kinds/ifc5-saved').create({ shell, store: shell.store }, ds), null);
        let refused = null; try { await (await tool()).save(ds.id); } catch (err) { refused = err; }
        assert.ok(refused && refused.tierFeature, 'refused below its tier: ' + (refused && refused.message));
      } finally { await tier.set(was); }
    } finally {
      for (const el of Array.from(document.querySelectorAll('dialog[open]'))) /** @type {any} */ (el).close();
      root.remove(); for (const id of made) await datasets.remove(id).catch(() => {});
    }
    return 'ok';
  }, 150000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a type is made of stands nowhere in the building (P-2637): the parts of types, occurrences without a shape under an IfcTypeObject, are
 * asked nothing and counted nowhere, and are marked where the file itself is shown. A part of a model keeps them, or its types would be others.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium; const { test } = D.require('tests/harness'); const datasets = D.require('data/datasets');
  /** The parts of types in the fixture, by STEP id, and the type each is said to be a part of. */
  const SIGN = [144, 150, 156]; const PLATE = [548, 554]; const HELD = SIGN.concat([472, 478, 484, 490, 496], PLATE, [709, 715, 721, 727]);
  /** A cost schedule: 100 a piece for what is of the post's type (#111), three posts of which one is only in the sign's type, and 50 for the sign. */
  const COSTS = ["#9000=IFCMONETARYUNIT('SEK');", "#9101=IFCCOSTSCHEDULE('0Cost5d000000000000001',$,'Kalkyl',$,$,'K1',.ESTIMATE.,'Utkast',$,$);",
    "#9111=IFCCOSTITEM('0Cost5d000000000000002',$,'Stolpar',$,$,'1',$,(#9151),(#9161));", "#9112=IFCCOSTITEM('0Cost5d000000000000003',$,'Skruvar',$,$,'2',$,(#9152),(#9162));",
    '#9151=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(100.),$,$,$,$,$,$,$);', '#9152=IFCCOSTVALUE($,$,IFCMONETARYMEASURE(5.),$,$,$,$,$,$,$);', "#9161=IFCQUANTITYCOUNT('Antal',$,$,1.,$);", "#9162=IFCQUANTITYCOUNT('Antal',$,$,8.,$);",
    "#9121=IFCRELASSIGNSTOCONTROL('0Cost5d000000000000004',$,$,$,(#9111,#9112),$,#9101);", "#9122=IFCRELASSIGNSTOCONTROL('0Cost5d000000000000005',$,$,$,(#111),$,#9111);", "#9123=IFCRELASSIGNSTOCONTROL('0Cost5d000000000000006',$,$,$,(#437),$,#9112);"];
  const text = () => D.require('tests/fixtures/type-parts').text();
  const priced = () => { const at = text().lastIndexOf('ENDSEC;'); return text().slice(0, at) + COSTS.join('\n') + '\n' + text().slice(at); };
  const importOf = (/** @type {string} */ ifc) => D.require('io/import').run(new File([ifc], 'typdelar.ifc'), { format: 'model' }, null, 'Typdelar');
  const guids = () => HELD.map((id) => /** @type {any} */ (new RegExp(`^#${id}=\\w+\\('([^']+)'`, 'm').exec(text()))[1]);

  test('type placeholders: the checks of the file, a part of it, the entities and the graph', async (assert) => {
    await D.ensure(['analysera', 'kontrollera', 'dela', 'ai', 'bearbeta', 'export']); const step = D.require('data/ifc-step'); const bytes = () => new TextEncoder().encode(text()); const own = guids();
    const says = (/** @type {any} */ got) => own.filter((g) => JSON.stringify(got).includes(g)); const graphs = D.require('data/graph'); let made = '';
    const health = await step.health(bytes()); assert.deepEqual(says(health), [], 'the health of the model finds no fault with them');
    assert.deepEqual(says(await step.imported(bytes())), [], 'nor do the checks after an import');
    const ds = await importOf(text()); const id = ds.id;
    const q = async (/** @type {string} */ sql) => { const r = (await (await datasets.ensureOpen(id)).engine.exec(sql))[0]; return r ? r.values : []; };
    try {
      const count = Number((await q("select count(*) from data where kategori = 'byggdel'"))[0][0]); assert.equal(health.parts, count, 'the health counts as the table does');
      const marks = async () => (await q('select id, del_av_typ from _entities where del_av_typ is not null order by id')).map((/** @type {any[]} */ r) => r.map(Number));
      const marked = await marks(); assert.deepEqual(marked.map((r) => r[0]), HELD, 'marked among the entities'); assert.deepEqual(marked.filter((r) => SIGN.includes(r[0])).map((r) => r[1]), [108, 108, 108], 'with their type');
      // A model from before the mark gets it with its next version.
      await (await datasets.ensureOpen(id)).engine.execMany(['create table old as select id, typ, attribut from _entities', 'drop table _entities', 'alter table old rename to _entities']);
      await D.require('data/model').replaceOriginal({ engine: (await datasets.ensureOpen(id)).engine, datasetId: id }, bytes(), 'typdelar.ifc'); assert.deepEqual(await marks(), marked, 'and in a version that takes another\'s place');
      // A file per storey keeps what its types are made of.
      const plan = await D.require('io/exporters/storey-files').plan(id); const part = await step.part(bytes(), plan.parts[0].ids); const kept = new TextDecoder().decode(part.bytes); const parts = (await step.structures(part.bytes)).typeParts;
      const used = HELD.filter((x) => x < 700); assert.deepEqual(HELD.filter((x) => new RegExp(`^#${x}=`, 'm').test(kept)), used, 'all but those of the door type that no element has');
      assert.deepEqual(Object.values(parts).map((/** @type {any} */ x) => x.length).sort(), Object.values((await step.structures(bytes())).typeParts).map((/** @type {any} */ x) => x.length).filter((n) => n !== 4).sort());
      const there = new Set(Array.from(kept.matchAll(/^#(\d+)=/gm), (m) => m[1])); assert.deepEqual(Array.from(kept.replace(/'[^']*'/g, '').matchAll(/#(\d+)/g), (m) => m[1]).filter((x) => !there.has(x)), [], 'and refers to nothing that is not in it');
      // The graph shows the file as it is, and says which nodes are parts of types.
      made = (await D.require('data/ifc-local-graph').build(id)).meta.id; const cypher = D.require('analysis/cypher'); const run = async (/** @type {string} */ c) => (await cypher.run(made, c)).rows;
      assert.equal((await run('MATCH (n:IfcElement) WHERE n.part_of_type IS NOT NULL RETURN n.step_id')).length, HELD.length); assert.deepEqual(await run('MATCH (n) WHERE n.step_id = 144 RETURN n.part_of_type'), [['Skylt A']]);
      const ready = cypher.ready(await datasets.get(made)); assert.equal(ready.length, 1); const asked = (await run(ready[0].query)).map((/** @type {any[]} */ r) => [r[0], Number(r[1])]).sort();
      assert.deepEqual(asked, (await q("select typ, count(*) from data where kategori = 'byggdel' group by typ")).map((/** @type {any[]} */ r) => [r[0], Number(r[1])]).sort(), 'the ready question counts as the table does');
      assert.ok(graphs.propLabel('part_of_type') !== 'part_of_type'); assert.equal(graphs.propLabel('Name'), 'Name');
      const views = D.require('data/ifc-graph'); for (const v of ['types', 'materials', 'properties']) assert.ok(/q:IfcTypeObject\)\nWITH .*\nWHERE q IS NULL\nRETURN/.test(views.viewOf(v, 'm').cypher), v);
      // What a graph in IFC5 leaves behind is said.
      const lost = (await D.require('data/ifcx-from-model').losses(id)).lost.find((/** @type {any} */ x) => x.key === 'typeparts'); assert.deepEqual([lost.n, lost.why], [HELD.length, 'form']);
    } finally { if (made) await datasets.remove(made, { quiet: true }); await datasets.remove(id, { quiet: true }); }
    return 'ok';
  }, 120000);

  test('type placeholders: the costs, the assistant\'s counts and a linked container', async (assert) => {
    await D.ensure(['analysera', 'kontrollera', 'dela', 'ai', 'bearbeta', 'export', 'import']); const ds = await importOf(priced()); const id = ds.id; const own = guids(); let back = '';
    const q = async (/** @type {string} */ sql, of = id) => { const r = (await (await datasets.ensureOpen(of)).engine.exec(sql))[0]; return r ? r.values : []; };
    try {
      const costs = await D.require('analysis/live-figures').elementCosts(id); assert.ok(costs, 'the model has its costs'); const sum = (/** @type {number[]} */ ids) => Math.round(ids.reduce((n, x) => n + (costs.of.get(x) || 0), 0) * 100) / 100;
      assert.deepEqual([sum([29]), sum([188, 210, 232, 254, 310, 332, 354, 376]), sum(HELD), costs.of.size], [100, 40, 0, 9], 'the post and the eight bolts bear their costs, the parts of types none');
      const ai = D.require('ai/model-tools'); const table = (await q("select typ, count(*) from data where kategori = 'byggdel' group by typ")).map((/** @type {any[]} */ r) => [r[0], Number(r[1])]).sort(); const all = table.reduce((n, r) => n + r[1], 0);
      const seen = await ai.call(id, 'get_model_overview', {}); assert.deepEqual([seen.elements, seen.classes.map((/** @type {any} */ c) => [c.ifc_class, Number(c.n)]).sort()], [all, table], 'the assistant says what the table has');
      const storeys = (await ai.call(id, 'list_storeys', {})).storeys; assert.equal(storeys.reduce((/** @type {number} */ n, /** @type {any} */ s) => n + Number(s.elements), 0), Number((await q("select count(*) from data where kategori = 'byggdel' and vaning = 'Plan 1'"))[0][0]));
      for (const [cls, n] of table) assert.equal((await ai.call(id, 'query_elements', { ifc_class: cls })).count, n, cls); assert.ok((await ai.call(id, 'get_element', { id: 144 })).error, 'and knows no such element');
      const file = await D.require('data/model').original(id); const box = await D.require('io/exporters/icdd').build({ name: 'Paket', documents: [{ key: 'm', name: 'Modell', file: 'typdelar.ifc', bytes: file.bytes }] });
      const files = await D.require('platform/storage/zip').readZip(new Uint8Array(await box.blob.arrayBuffer())); const name = Object.keys(files).find((x) => /typdelar\.ifc$/.test(x)); assert.ok(name, Object.keys(files).join());
      const inside = new TextDecoder().decode(files[/** @type {string} */ (name)]); assert.equal(inside, priced(), 'the container has the file as it is'); back = (await importOf(inside)).id;
      assert.deepEqual((await q("select typ, count(*) from data where kategori = 'byggdel' group by typ", back)).map((/** @type {any[]} */ r) => [r[0], Number(r[1])]).sort(), table); assert.equal((await q(`select count(*) from data where guid in (${own.map((g) => `'${g}'`).join(',')})`, back))[0][0], 0);
    } finally { if (back) await datasets.remove(back, { quiet: true }); await datasets.remove(id, { quiet: true }); }
    return 'ok';
  }, 120000);

  /** The sign's type with its parts nested (IfcRelNests) in place of aggregated. */
  const nested = () => { const s = text().replace(/^#162=IFCRELAGGREGATES\(/m, '#162=IFCRELNESTS('); if (s === text()) throw new Error('nothing nested'); return s; };
  /** An IDS that asks every member for a description, which no element of the fixture has. */
  const ASKS = '<ids xmlns="http://standards.buildingsmart.org/IDS"><info><title>Prov</title></info><specifications><specification name="Stolpar" ifcVersion="IFC4X3_ADD2"><applicability minOccurs="0" maxOccurs="unbounded"><entity><name><simpleValue>IFCMEMBER</simpleValue></name></entity></applicability><requirements><attribute cardinality="required"><name><simpleValue>Description</simpleValue></name></attribute></requirements></specification></specifications></ids>';

  test('type placeholders: nested or aggregated, no element, no amount, nothing asked in an IDS and none in the graph\'s views (P-2726)', async (assert) => {
    await D.ensure(['analysera', 'kontrollera']); const own = guids(); const seen = []; const climate = D.require('analysis/climate');
    for (const ifc of [text(), nested()]) {
      const ds = await importOf(ifc); const id = ds.id; let made = '';
      try {
        const rows = (await (await datasets.ensureOpen(id)).engine.exec("select guid, typ from data where kategori = 'byggdel' order by guid"))[0].values; assert.deepEqual(rows.filter((/** @type {any[]} */ r) => own.includes(r[0])), [], 'the elements');
        const gathered = await climate.gather(id); assert.ok(gathered.posts.length, 'there are amounts'); assert.deepEqual(own.filter((g) => JSON.stringify(gathered.posts).includes(g)), [], 'the amounts');
        const members = rows.filter((/** @type {any[]} */ r) => r[1] === 'IfcMember').map((/** @type {any[]} */ r) => r[0]);
        const ids = await D.require('data/ids-check').run(new TextEncoder().encode(ifc), ASKS); assert.deepEqual(ids.rows.map((/** @type {any[]} */ r) => r[3]).sort(), members, 'the IDS asks the members that stand in the building'); assert.ok(members.length > 0);
        made = (await D.require('data/ifc-local-graph').build(id)).meta.id; const views = D.require('data/ifc-graph'); const graph = {};
        for (const v of ['types', 'materials', 'properties']) {
          const answer = await D.require('analysis/cypher').run(made, views.viewOf(v, id).cypher.replace(/RETURN [^]*$/, 'RETURN DISTINCT e.GlobalId')); const got = answer.rows.map((/** @type {any[]} */ r) => r[0]);
          assert.deepEqual(got.filter((/** @type {string} */ g) => own.includes(g)), [], v); graph[v] = got.sort();
        }
        const withType = (await (await datasets.ensureOpen(id)).engine.exec("select guid from data where kategori = 'byggdel' and typnamn is not null"))[0].values.map((/** @type {any[]} */ r) => r[0]).sort(); assert.ok(withType.length > 0); assert.deepEqual(graph.types, withType, 'the view of types has every element with a type'); seen.push([rows, gathered.posts.length, graph]);
      } finally { if (made) await datasets.remove(made, { quiet: true }); await datasets.remove(id, { quiet: true }); }
    }
    assert.deepEqual(seen[1], seen[0], 'the same whichever way the type holds them'); return 'ok';
  }, 120000);

  if (/[?&]python=1/.test(location.search)) test('type placeholders: the tools of the app\'s Python', async (assert) => {
    const bridge = D.require('data/python-bridge').bridge; const ds = await importOf(nested()); const own = guids();
    try {
      await bridge.start(); const all = Number((await (await datasets.ensureOpen(ds.id)).engine.exec("select count(*) from data where kategori = 'byggdel'"))[0].values[0][0]);
      for (const [tool, params] of /** @type {Array<[string, any]>} */ ([['elements', {}], ['select', { query: 'IfcElement' }], ['geometry', {}], ['psets', { qtos: true }]])) {
        const r = await bridge.ifcTool(ds.id, tool, params); assert.ok(own.every((g) => !JSON.stringify(r.rows).includes(g)), tool); if (tool !== 'psets') assert.equal(r.total, all, tool);
      }
    } finally { await datasets.remove(ds.id, { quiet: true }); }
    return 'ok';
  }, 900000);
})();

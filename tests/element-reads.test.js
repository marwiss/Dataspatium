// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests that one question of a model's elements has one answer (P-2806): query_elements and get_element, which read the dataset's
 * tables without Python, against the core's find_elements and read_element and the Python helpers dm_ifc_elements. The class goes with its
 * subclasses, no word regards capitals, Å, Ä and Ö too, and a storey the model lacks is refused. The core's part runs with ?python=1.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const commands = D.require('data/commands'); const datasets = D.require('data/datasets');
  const read = async (/** @type {string} */ text, /** @type {string} */ name) => (await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name)).id;
  const tool = async (/** @type {string} */ dataset, /** @type {string} */ name, /** @type {any} */ args) => commands.run('query_model', { dataset, tool: name, arguments: JSON.stringify(args) });
  const texts = () => ({ house: D.require('tests/house-fixture').house({ windows: true }).text, plan: D.require('tests/fixtures/plan-house').house, net: D.require('tests/fixtures/electric-net').make('IFC4').file() });

  test('element reads: a class with its subclasses, words whatever the capitals, and a storey or class that is not there (P-2806)', async (assert) => {
    const text = texts().plan; const wall = /** @type {any} */ (/#(\d+)=IFCWALL\('([^']+)',([^,]*),'([^']*)'/.exec(text)); const id = await read(text.replace(wall[0], wall[0].slice(0, -wall[4].length - 1) + "\\X2\\00C4\\X0\\ndring V\\X2\\00C5\\X0\\ngen'"), 'Läsprov');
    try {
      const ask = async (/** @type {any} */ args) => { const r = await tool(id, 'query_elements', args); assert.ok(r.ok, r.error); return r.result; };
      const all = await ask({}); const walls = await ask({ ifc_class: 'ifcwall' }); assert.ok(walls.count > 0 && walls.count < all.count); assert.equal((await ask({ ifc_class: 'IfcBuiltElement' })).count, all.elements.filter((/** @type {any} */ e) => !/Flow|Furn|Distribution/.test(e.ifc_class)).length, 'the class above has them too');
      assert.deepEqual(all.elements.map((/** @type {any} */ e) => e.id), all.elements.map((/** @type {any} */ e) => e.id).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b), "in the file's order");
      const named = await ask({ name_contains: 'ÄNDRING vån' }); assert.deepEqual(named.elements.map((/** @type {any} */ e) => e.guid), [wall[2]], JSON.stringify(named));
      const storey = walls.elements[0].storey; assert.equal((await ask({ ifc_class: 'IfcWall', storey: storey.toUpperCase() })).count, (await ask({ ifc_class: 'IfcWall', storey })).count);
      const no = await tool(id, 'query_elements', { storey: 'Plan 99' }); assert.ok(!no.ok && no.error.includes('Plan 99') && no.error.includes(storey), JSON.stringify(no)); const odd = await tool(id, 'query_elements', { ifc_class: 'IfcVägg' }); assert.ok(!odd.ok && /IfcVägg/.test(odd.error), JSON.stringify(odd));
      const openings = await ask({ ifc_class: 'IfcOpeningElement' }); assert.ok(openings.note || openings.count > 0, 'what the table lacks is said, or read by the core when Python runs'); const typed = all.elements.find((/** @type {any} */ e) => e.type);
      if (typed) { assert.ok((await ask({ type_name: typed.type.toUpperCase() })).count > 0); assert.equal((await tool(id, 'get_element', { guid: typed.guid })).result.type, typed.type); }
      return `${all.count} elements`;
    } finally { await datasets.remove(id); }
  });

  test('element reads: the table, the core and Python give the same elements, storeys and types (P-2806)', async (assert) => {
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['engines', 'recipes', 'model-new']); const { bridge } = D.require('data/python-bridge'); await bridge.start(); let n = 0;
    for (const [name, text] of Object.entries(texts())) {
      const id = await read(text, 'Läsjämförelse ' + name);
      try {
        const line = (/** @type {any} */ e) => [e.id, e.guid || e.global_id, e.ifc_class, e.name, e.storey, e.type]; const own = async (/** @type {any} */ args) => { const r = await tool(id, 'query_elements', args); assert.ok(r.ok, r.error); return r.result; };
        const core = async (/** @type {any} */ args) => { const r = await commands.run('find_elements', Object.assign({ dataset: id, limit: 200 }, args)); assert.ok(r.ok, r.error); return r.result; };
        const all = await own({}); const classes = [...new Set(all.elements.map((/** @type {any} */ e) => e.ifc_class))]; const storey = (all.elements.find((/** @type {any} */ e) => e.storey) || {}).storey;
        for (const cls of [null, /FILE_SCHEMA\(\('IFC4X3/.test(text) ? 'IfcBuiltElement' : 'IfcBuildingElement', 'IfcSpace', 'IfcBuildingStorey', 'IfcDistributionElement', ...classes]) for (const at of cls === null && storey ? [null, storey.toUpperCase()] : [null]) {
          const mine = await own({ ifc_class: cls, storey: at }); const theirs = await core({ ifc_class: cls, storey: at }); n++;
          assert.deepEqual([mine.count, mine.elements.map(line)], [theirs.count, theirs.elements.map(line)], `${name}: ${cls} ${at || ''}`);
        }
        const part = String(all.elements[0].name || '').slice(1, 4).toUpperCase(); assert.equal((await own({ name_contains: part })).count, (await core({ name: part })).count, name + ': ' + part);
        const ran = await bridge.run(`import json\nt = dm_ifc_elements(dm_ifc("Läsjämförelse ${name}"))\nprint(json.dumps([[int(a), b, c, d if isinstance(d, str) else None, e if isinstance(e, str) else None, f if isinstance(f, str) else None] for a, b, c, d, e, f in t.sort_values("id")[["id", "guid", "typ", "namn", "vaning", "typnamn"]].values.tolist()]))`);
        const said = ran.entries.filter((/** @type {any} */ e) => e.kind === 'stdout').map((/** @type {any} */ e) => e.text).join(''); assert.ok(said.trim().startsWith('['), JSON.stringify(ran.entries).slice(0, 500)); const rows = JSON.parse(said);
        assert.deepEqual(rows, all.elements.map(line), name + ': dm_ifc_elements');
      } finally { await datasets.remove(id); }
    }
    return `${n} questions`;
  }, 900000);
})();

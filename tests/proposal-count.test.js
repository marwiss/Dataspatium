// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests that a change proposal counts what was added, removed and reshaped as the core's compare_versions does (P-2805): a wall renamed,
 * one with another height, an element added, and a part that got a new GlobalId, both ways. Runs with ?python=1; nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');

  test('proposals: what the form cannot say is counted as the core compares the versions (P-2805)', async (assert) => {
    if (!/[?&]python=1/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['engines', 'recipes', 'model-new', 'draw']); const { bridge } = D.require('data/python-bridge'); await bridge.start(); const ops = D.require('data/ifc-ops'); const datasets = D.require('data/datasets');
    const base = D.require('tests/fixtures/plan-house').house; const walls = [...base.matchAll(/#(\d+)=IFCWALL\('([^']+)',([^,]*),'([^']*)'/g)]; assert.ok(walls.length > 1, 'walls'); const one = walls[0]; const two = walls[walls.length - 1]; const swap = (/** @type {string} */ s, /** @type {string} */ a, /** @type {string} */ b) => { assert.equal(s.split(a).length, 2, a + ' once'); return s.replace(a, b); };
    let later = swap(base, one[0], one[0].slice(0, -one[4].length - 1) + "Nytt namn'"); later = swap(later, '#75=IFCEXTRUDEDAREASOLID(#69,#73,#74,2.6);', '#75=IFCEXTRUDEDAREASOLID(#69,#73,#74,2.7);'); later = swap(later, `IFCWALL('${two[2]}'`, "IFCWALL('0NyttGlobalId00000000A'"); later = later.replace(/ENDSEC;\s*END-ISO/, "#999001=IFCBUILDINGELEMENTPROXY('0NyDel000000000000000B',$,'Ny del',$,$,$,$,$,$);\nENDSEC;\nEND-ISO");
    const ids = /** @type {string[]} */ ([]);
    try {
      for (const [name, text] of [['Förslag före', base], ['Förslag efter', later]]) ids.push((await D.require('io/import').run(new File([text], name + '.ifc'), { format: 'model' }, null, name)).id);
      for (const [from, to, body, added, removed] of /** @type {any[]} */ ([[ids[0], ids[1], base, 2, 1], [ids[1], ids[0], later, 1, 2]])) {
        const said = await ops.coreRead('compare_versions', [from, to], { entries: 200 }); const p = await ops.proposalBetween(to, new TextEncoder().encode(body));
        const reshaped = said.changed.filter((/** @type {any} */ x) => x.attributes.some((/** @type {any} */ a) => a.path === 'Representation')).length;
        assert.deepEqual([p.unexpressed.created, p.unexpressed.deleted, p.unexpressed.geometry], [said.added.length, said.removed.length, reshaped], JSON.stringify(p.unexpressed)); assert.deepEqual([p.unexpressed.created, p.unexpressed.deleted, p.unexpressed.geometry], [added, removed, 1], JSON.stringify(said.changed).slice(0, 700));
        const wall = said.changed.find((/** @type {any} */ x) => x.guid === one[2]); assert.ok(wall.storey === 'Plan 1', 'the comparison reads all of an element: ' + JSON.stringify(wall));
        assert.ok(p.changes.some((/** @type {any} */ c) => c.guid === one[2] && c.attribute === 'Name') && !p.changes.some((/** @type {any} */ c) => c.guid === two[2]), 'the renamed wall is said, the replaced one is not: ' + JSON.stringify(p.changes).slice(0, 400));
      }
      // How far a comparison has come, where the core tells it (1.156.0), and Avbryt, after which Python answers again (P-2978).
      const told = /** @type {any[]} */ ([]); await ops.coreRead('compare_versions', ids, { entries: 200, whole: true }, { onProgress: (/** @type {any} */ p) => told.push(p) });
      const tells = await bridge.engine.evalJson('__import__("json").dumps("progress" in __import__("inspect").signature(_dataspatium.compare_versions).parameters)');
      assert.ok(tells ? told.length > 0 && told[told.length - 1].done === told[told.length - 1].total : !told.length, JSON.stringify([tells, told]));
      const stop = new AbortController(); const long = ops.coreRead('compare_versions', ids, { entries: 200, whole: true }, { signal: stop.signal }).then(() => 'done', (/** @type {any} */ err) => err.name);
      for (let i = 0; i < 500 && bridge.state !== 'busy'; i++) await new Promise((r) => setTimeout(r, 1)); stop.abort(); assert.equal(await long, 'AbortError');
      assert.equal((await ops.coreRead('compare_versions', ids, { entries: 200 })).by, 'step', 'Python answers after it');
    } finally { for (const id of ids) await datasets.remove(id); }
    return 'both ways';
  }, 600000);
})();

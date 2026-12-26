// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/* A German plan made from nothing (P-2798): the file, the command and the way through the form to the first areas drawn. The plans are invented. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const country = D.require('data/country'); const datasets = D.require('data/datasets'); const { E0, N0 } = D.require('tests/fixtures/xplan-plan');
  const press = (/** @type {any} */ el) => (el.querySelector('button') || el).click(); const textOf = async (/** @type {Blob} */ b) => new TextDecoder().decode(await b.arrayBuffer());
  const box = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ w, /** @type {number} */ h) => `POLYGON ((${[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map((p) => `${E0 + p[0]} ${N0 + p[1]}`).join(', ')}))`;
  const keeping = async (/** @type {() => Promise<any>} */ fn) => { const was = country.choice(); try { return await fn(); } finally { await country.set(was); } };

  test('xplan-new: a new plan of either kind in every version has what the app\'s checks ask for, but its edge until it is drawn (P-2798)', async (assert) => {
    await D.ensure(['plan', 'import', 'xplan']); const maker = D.require('data/xplan-new'); const checks = D.require('data/xplan-check'); const names = D.require('data/xplan-names'); const edit = D.require('data/xplan-edit'); let n = 0;
    for (const version of maker.VERSIONS) for (const kind of maker.KINDS) {
      const base = { name: 'Am <Probe> & Weg', kind, version, number: '7', municipality: 'Musterstadt', municipality_code: '06999001', crs: 'EPSG:25832' }; const bare = maker.text(maker.settings(base)); const first = await checks.check(bare);
      assert.deepEqual(first.findings.map((/** @type {any} */ f) => f.what), ['noshape'], `${kind} ${version}: only its edge is missing`); assert.equal(first.unknown.props + first.unknown.objects, 0); assert.ok(bare.includes('Am &lt;Probe&gt; &amp; Weg'));
      const whole = maker.text(maker.settings(Object.assign({ boundary_wkt: box(0, 0, 200, 100) }, base))); const got = await checks.check(whole); assert.deepEqual(got.findings, [], `${kind} ${version}: with its edge`); assert.deepEqual([got.version, got.known], [version, true]);
      const cls = kind === 'BP' ? 'BP_BaugebietsTeilFlaeche' : 'FP_BebauungsFlaeche'; const g = { type: 'Polygon', coordinates: [[[E0, N0], [E0 + 200, N0], [E0 + 200, N0 + 100], [E0, N0 + 100], [E0, N0]]] }; const made = await checks.check(edit.change(whole, [{ do: 'add', class: cls, geometry: g }]).text); assert.deepEqual([made.findings, made.cover], [[], 'tried'], `${kind} ${version}: and an area that covers it`); n++;
    }
    const bad = (/** @type {any} */ v, /** @type {RegExp} */ what) => assert.throws(() => maker.settings(Object.assign({ municipality: 'Musterstadt' }, v)), what); await bad({ municipality: '' }, /Gemeinde|kommun|municipality/i); await bad({ municipality_code: '123' }, /123/); await bad({ crs: 'EPSG:3006' }, /3006/); await bad({ version: '4.1' }, /4\.1/); await bad({ type: '77' }, /10000/); await bad({ boundary_wkt: 'POINT (1 2)' }, /POLYGON/); await bad({ boundary_wkt: 'POLYGON ((5524000 480000, 5524100 480000, 5524100 480100, 5524000 480000))' }, /./);
    return n + ' plans';
  }, 60000);

  test('xplan-new: create_dataset makes a German plan, change_plan gives it its edge and an area, and it is given out as the file says (P-2798, B-404)', async (assert) => keeping(async () => {
    const commands = D.require('data/commands'); const made = []; commands.setStrict(true); await D.ensure(['plan', 'import', 'export', 'xplan']); const ops = D.require('data/xplan-ops');
    try {
      const ask = { kind: 'german_plan', name: 'Probeplan', values: JSON.stringify({ plan: 'BP', municipality: 'Musterstadt', municipality_code: '06999001', crs: 'EPSG:25833', version: '6.1', number: '1' }) };
      await country.set('SE'); const no = await commands.run('create_dataset', ask, { approve: async () => true }); assert.ok(!no.ok && /german_plan/.test(no.error), 'not without Germany\'s package: ' + JSON.stringify(no)); await country.set('DE');
      const first = await commands.run('create_dataset', ask, { approve: async () => true }); assert.ok(first.ok, first.error); const ds = first.result; made.push(ds.id); const meta = await datasets.get(ds.id); assert.deepEqual([meta.kind, meta.plan.land, meta.plan.xplan, meta.plan.crs, meta.plan.kommun, meta.plan.anteckning, ops.editable(meta)], ['plan', 'DE', '6.1', 'EPSG:25833', 'Musterstadt', undefined, true]);
      let doc = await ops.openPlan(ds.id); const edit = D.require('data/xplan-edit'); const plan = doc.list.find((/** @type {any} */ n) => n.local === 'BP_Plan').attrs['gml:id']; assert.equal(edit.crsOf(doc).code, 25833);
      const change = async (/** @type {any[]} */ steps) => (await commands.run('change_plan', { dataset: ds.id, steps: JSON.stringify(steps), note: 'Neuer Plan' }, { approve: async () => true }));
      const early = await change([{ tool: 'add_zone', class: 'BP_BaugebietsTeilFlaeche', geometry_wkt: box(0, 0, 100, 100) }]); assert.ok(JSON.stringify(early).includes(D.t('xplan.err.noedge')), 'its edge comes first: ' + JSON.stringify(early)); const swapped = await change([{ tool: 'set_shape', id: plan, geometry_wkt: 'POLYGON ((5524000 480000, 5524100 480000, 5524100 480100, 5524000 480000))' }]); assert.ok(/easting first/.test(JSON.stringify(swapped)), JSON.stringify(swapped));
      const done = await change([{ tool: 'set_shape', id: plan, geometry_wkt: box(0, 0, 200, 100) }, { tool: 'add_zone', class: 'BP_BaugebietsTeilFlaeche', geometry_wkt: box(0, 0, 200, 100), values: [{ name: 'GRZ', value: '0.4' }] }]); assert.ok(done.ok && done.result.done, JSON.stringify(done));
      doc = await ops.openPlan(ds.id); assert.deepEqual((await D.require('data/xplan-check').check(doc.text)).findings, []); assert.ok(/<gml:Envelope srsName="EPSG:25833">/.test(doc.text), 'the file\'s box'); const now = await datasets.get(ds.id); assert.equal(now.plan.crs, 'EPSG:25833'); assert.ok(now.rowCount >= 2, String(now.rowCount));
      const out = await textOf((await D.require('io/export').exportDataset(ds.id, 'plan-xplan')).blob); assert.ok(out.includes('BP_BaugebietsTeilFlaeche') && out.includes('/6/1"'), 'as XPlanGML');
      await D.require('data/recipes').undo(ds.id); assert.equal((await ops.openPlan(ds.id)).text, (await ops.fileOf(ds.id)).original, 'undone to the empty plan'); return 'ok';
    } finally { commands.setStrict(false); for (const id of made) await datasets.remove(id); }
  }), 60000);

  test('xplan-new: Ny tysk plan is filled in, opened in Rita, and its edge and first area are drawn on an empty map (P-2798)', async (assert) => keeping(async () => {
    const root = document.createElement('div'); root.style.cssText = `position:fixed; left:0; top:0; width:${innerWidth}px; height:${innerHeight}px; z-index:9000; background:white;`; document.body.appendChild(root); let id = ''; const q = (/** @type {string} */ sel) => /** @type {any} */ (root.querySelector(sel));
    try {
      await country.set('DE'); history.replaceState(null, '', location.pathname + location.search); const shell = await D.require('app').start(root); await D.ensure(['bearbeta', 'plan', 'import', 'xplan']); const { waitFor } = D.require('tests/pointer').hands(root, assert); const olh = D.require('tests/ol-helpers'); const geo = D.require('data/geo'); const forms = D.require('ui/datasets/new-dataset'); assert.ok(forms.shownItems().some((/** @type {any} */ x) => x.id === 'newgermanplan'));
      shell.store.set({ selectedId: null }); await shell.activate('rita'); press(await waitFor(() => q('[data-draw-start-way="germanplan"]'), 15000, 'the way in Rita')); await waitFor(() => q('[data-newgermanplan-form]'), 15000, 'the form');
      const field = (/** @type {string} */ k, /** @type {string} */ v) => { const el = q(`[data-newgermanplan="${k}"]`); el.value = v; el.dispatchEvent(new CustomEvent('input', { bubbles: true })); }; press(q('[data-newgermanplan-create]')); await waitFor(() => q('[data-newgermanplan-error]'), 8000, 'the municipality is asked for');
      field('name', 'Am Probeweg'); field('municipality', 'Musterstadt'); press(q('[data-newgermanplan-create]')); press(await waitFor(() => q('[data-newgermanplan-draw]'), 15000, 'made')); assert.equal(shell.store.get().mode, 'rita'); id = shell.store.get().selectedId;
      const map = () => { const m = q('.dm-center .dm-plan-view'); return m && m._dmPlan && m._dmPlan.alive() && m.hasAttribute('data-plan-layers-drawn') ? m._dmPlan : null; }; await waitFor(() => map() && q('[data-xplan-edge-first]'), 30000, 'its edge is asked for'); const at = map().ol.proj.toLonLat(map().view.getCenter(), map().proj); assert.ok(at[0] > 5 && at[0] < 15 && at[1] > 47 && at[1] < 55, 'the map begins in Germany: ' + at);
      // Over the empty map stands the search for a place, with the municipality written in it, and it takes the map there (P-2915).
      const place = await waitFor(() => { const x = q('[data-plan-place]'); return x && !x.hidden ? x : null; }, 5000, 'the search'); assert.equal(place.querySelector('[data-map-search]').value, 'Musterstadt'); const search = D.require('api/place-search'); const [find, extentOf] = [search.find, search.extentOf]; const sent = [];
      search.find = async (/** @type {string} */ x) => { sent.push(x); return [{ name: 'Musterstadt', detail: '', near: 14, credit: 'Prov' }]; }; search.extentOf = async () => [8.7, 49.9, 8.7, 49.9];
      try { press(place.querySelector('[data-map-search-go]')); await waitFor(() => { const c = map() && map().ol.proj.toLonLat(map().view.getCenter(), map().proj); return c && Math.abs(c[0] - 8.7) < 0.01 && Math.abs(c[1] - 49.9) < 0.01; }, 5000, 'the map there'); } finally { search.find = find; search.extentOf = extentOf; } assert.deepEqual(sent, ['Musterstadt']);
      const ll = (/** @type {number} */ x, /** @type {number} */ y) => geo.toWgs84({ type: 'Point', coordinates: [E0 + x, N0 + y] }, 'EPSG:25832').coordinates; const draw = async () => { await olh.tool(root, 'drawArea'); const m = await waitFor(() => { const x = map(); return x && x.el.getAttribute('data-xplan-tool') === 'draw' ? x : null; }, 10000, 'drawing'); const view = { handle: m }; m.view.fit(olh.extentOf(view, ll(-20, -20), ll(220, 120)), { duration: 0 }); for (const p of [[0, 0], [200, 0], [200, 100], [0, 100], [0, 0]]) await olh.clickAt(view, ll(p[0], p[1])); };
      const count = async (/** @type {string} */ what) => (await D.require('data/xplan-ops').openPlan(id)).text.split(what).length - 1; await draw(); await waitFor(async () => (await count('<xplan:raeumlicherGeltungsbereich>')) === 1, 15000, 'the edge'); await waitFor(() => map() && !q('[data-xplan-edge-first]') && q('[data-xplan-new-class]'), 15000, 'then the areas'); await waitFor(() => q('[data-plan-place]') && q('[data-plan-place]').hidden, 5000, 'no search once something is drawn');
      await draw(); await waitFor(async () => (await count('<xplan:BP_BaugebietsTeilFlaeche ')) === 1, 15000, 'the first area'); const r = await D.require('data/xplan-check').check((await D.require('data/xplan-ops').openPlan(id)).text); assert.deepEqual([r.findings, r.cover], [[], 'tried'], JSON.stringify(r.findings)); return 'ok';
    } finally { if (id) await datasets.remove(id); root.remove(); history.replaceState(null, '', location.pathname + location.search); }
  }), 120000);
})();

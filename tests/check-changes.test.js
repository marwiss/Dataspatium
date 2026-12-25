// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests of the checks before and after a change (P-822): the findings that came, went and stay between a house and a changed file of it
 * (data/check-changes), and Jämför kontrollerna under the preview (ui/bearbeta/check-changes). No network.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const datasets = D.require('data/datasets');
  const { t } = D.require('ui/i18n');
  const { house, row } = D.require('tests/house-fixture');
  const created = [];
  /** The house with one door without a name, and a file of it where that door has one, another has lost it and a railing is gone. */
  async function pair(name) {
    const { text, ids } = house(); const bytes = (s) => new TextEncoder().encode(s);
    const before = text.replace("'Dorr 1'", "''");
    const after = text.replace("'Dorr 2'", "''").replace(new RegExp(`^#${ids['Racke 1']}=.*\\n`, 'm'), '').replace(new RegExp(`,#${ids['Racke 1']}(?=[,)])`), '');
    const ds = await D.require('io/import').run(new File([before], name + '.ifc'), { format: 'model' }, null, name);
    created.push(ds.id);
    return { ds, ids, after: bytes(after) };
  }
  const found = (c) => Object.fromEntries(c.groups.map((g) => [g.id, [g.came.map((x) => x.id), g.gone.map((x) => x.id), g.stays]]));

  test('check changes: what came, what went and what stays, finding by finding, with nothing listed, saved or changed (P-822)', async (assert) => {
    await D.ensure(['kontrollera']);
    const { ds, ids, after } = await pair('Kontroll fore');
    const told = []; const off = datasets.subscribe((type) => told.push(type));
    const listed = (await datasets.list()).length; const marker = datasets.contentMarker(ds.id);
    let got;
    try { got = await D.require('data/check-changes').compare(ds.id, after); } finally { off(); }
    assert.deepEqual(got.checks.map((c) => [c.check, c.error]), [['health', ''], ['design', ''], ['schema', '']]);
    assert.deepEqual(found(got.checks[0]).H09, [[ids['Dorr 2']], [ids['Dorr 1']], 0], 'the same number of findings, but not the same ones');
    const edges = found(got.checks[1]).D06;
    assert.ok(edges[0].includes(ids['Bjalklag 1']) && !edges[0].includes(ids.Trappa) && edges[1].length === 0 && edges[2] >= 1, JSON.stringify(edges));
    assert.equal(got.came, got.checks.flatMap((c) => c.groups).reduce((n, g) => n + g.came.length, 0));
    assert.ok(got.checks[0].groups.find((g) => g.id === 'H09').gone[0].name.includes('IfcDoor'), 'the element said');
    assert.equal((await datasets.list()).length, listed, 'the changed file is no dataset');
    assert.ok(!told.includes('created') && !told.includes('dirty') && datasets.contentMarker(ds.id) === marker, told.join());
    assert.deepEqual(Object.keys(await D.require('data/ifc-validation').results(ds.id)), [], 'no result kept with the model');
    return `+${got.came} -${got.gone} ${got.stays}`;
  }, 240000);

  test('check changes: only the checks chosen for the model\'s versions, a check that fails says nothing of the change, and twice the same finding is two (P-822)', async (assert) => {
    await D.ensure(['kontrollera']);
    const watch = D.require('data/version-watch'); const changes = D.require('data/check-changes');
    const { ds, after } = await pair('Kontroll vald');
    await watch.update(ds, (l) => Object.assign({}, l, { checks: ['health', 'ids:borta'] }));
    try {
      const got = await changes.compare(ds.id, after);
      assert.deepEqual(got.checks.map((c) => [c.check, c.error]), [['health', ''], ['ids:borta', t('versioncheck.err.ids')]]);
      assert.deepEqual(got.checks[1].groups, []);
    } finally { await watch.update(ds, () => null); }
    const columns = ['regel', 'typ', 'id', 'guid', 'attribut', 'meddelande'].map((name) => ({ name }));
    const take = (rows, total) => ({ schema: { groups: changes.groupsOf('schema', { columns, rows, total: total || rows.length }, new Map()), error: '', python: 0, name: '' } });
    const row = ['mandatory', 'IFCWALL', 7, 'g', 'Name', 'Saknas'];
    const twice = changes.against(take([row]), take([row, row], 9));
    assert.deepEqual([twice.came, twice.gone, twice.stays, twice.checks[0].groups[0].capped], [1, 0, 1, true]);
    const ids = ['specifikation', 'krav', 'status', 'guid', 'orsak'].map((name) => ({ name }));
    const failed = changes.groupsOf('ids:x', { columns: ids, rows: [['A', 'Namn', 'underkänd', 'g1', 'tomt'], ['A', 'Namn', 'godkänd', 'g2', null]], total: 2 }, new Map([[5, ['g1', 'IfcWall', 'V', 'Plan 1']]]));
    assert.deepEqual(failed[0].items, [{ key: 'A|Namn|g1', id: 5, name: 'IfcWall · V · Plan 1', text: 'A: Namn: tomt' }]);
    return 'ok';
  }, 240000);

  test('check changes: Jämför kontrollerna lists the new and the solved, stays after the approval and goes with another preview (P-822)', async (assert) => {
    const part = await D.ensure(['ai'], () => D.require('ui/bearbeta/check-changes'));
    const { ds, after } = await pair('Kontroll panel');
    const host = document.createElement('div'); document.body.appendChild(host);
    let bytes = /** @type {any} */ (null); const logged = []; let marked = /** @type {any} */ (null); let shown = /** @type {any} */ (null);
    const view = part.create({ datasetId: ds.id, bytes: () => bytes, log: (msg) => logged.push(msg), onMarked: (x) => { marked = x; }, mark: (ids) => { shown = ids; }, render: () => { const el = view.view(); host.replaceChildren(...(el ? [el] : [])); } });
    const draw = () => { const el = view.view(); host.replaceChildren(...(el ? [el] : [])); };
    try {
      draw(); assert.equal(host.childElementCount, 0, 'nothing without a preview');
      bytes = after; draw();
      assert.ok(host.querySelector('[data-check-compare]') && !host.querySelector('[data-check-group]'), 'nothing runs by itself');
      const got = await view.run();
      const box = host.querySelector('[data-check-changes]');
      assert.equal(box.getAttribute('data-check-changes'), [got.came, got.gone, got.stays].join(','));
      const names = host.querySelector('[data-check-group="H09"]');
      assert.deepEqual([names.getAttribute('data-check-came'), names.getAttribute('data-check-gone'), names.querySelectorAll('[data-check-change="solved"]').length], ['1', '1', 1]);
      assert.equal(logged.length, 1); assert.ok(!/checkchange\.|undefined/.test(host.textContent + logged[0]), host.textContent);
      const button = /** @type {any} */ (names.querySelector('[data-check-mark]')); (button.querySelector('button') || button).click();
      for (let i = 0; i < 200 && !marked; i++) await new Promise((r) => setTimeout(r, 20));
      assert.ok(marked && marked.rowids.length === 1, 'the door marked');
      assert.equal((shown || []).length, 1, 'in the view too (G380)');
      view.approved(); bytes = null; draw();
      assert.ok(host.querySelector('[data-check-approved]') && host.textContent.includes(t('checkchange.title.approved')), 'still there after the approval');
      bytes = after.slice(); draw();
      assert.ok(host.querySelector('[data-check-compare]') && !host.querySelector('[data-check-group]'), 'another preview has no comparison yet');
      bytes = null; draw(); assert.equal(host.childElementCount, 0);
    } finally { D.require('data/selection').clear(); host.remove(); }
    return 'ok';
  }, 240000);

  /** The page's long tasks while something is done, in ms; null where the browser does not tell. */
  async function longOf(work) {
    if (!(PerformanceObserver.supportedEntryTypes || []).includes('longtask')) { await work(); return null; }
    const long = []; const seen = new PerformanceObserver((list) => { for (const e of list.getEntries()) long.push(Math.round(e.duration)); });
    seen.observe({ entryTypes: ['longtask'] });
    try { await work(); await new Promise((r) => setTimeout(r, 300)); } finally { seen.disconnect(); }
    return long;
  }
  test('check changes: the choice runs the design checks alone after a preview, keeps the answer until the next, and is off from the start (P-912)', async (assert) => {
    const part = await D.ensure(['ai'], () => D.require('ui/bearbeta/check-changes')); const idb = D.require('platform/storage/idb');
    const { ds, ids, after } = await pair('Kontroll ritar');
    const until = async (fn, label) => { for (let i = 0; i < 1500; i++) { const v = fn(); if (v) return v; await new Promise((r) => setTimeout(r, 20)); } throw new Error('timeout waiting for ' + label); };
    const host = document.createElement('div'); document.body.appendChild(host);
    let bytes = /** @type {any} */ (null); let steps = true; const logged = [];
    const draw = () => { const el = view.view(); host.replaceChildren(...(el ? [el] : [])); };
    const view = part.create({ datasetId: ds.id, bytes: () => bytes, active: () => steps, log: (msg) => logged.push(msg), render: draw });
    try {
      bytes = after; draw(); view.previewed();
      const sw = /** @type {any} */ (host.querySelector('[data-check-auto]'));
      assert.ok(sw && !sw.checked && !view.state.auto, 'off from the start');
      await new Promise((r) => setTimeout(r, part.AUTO.wait + 200));
      assert.ok(!view.state.busy && !view.state.got, 'nothing runs by itself then');
      await view.setAuto(true);
      const got = await until(() => view.state.got, 'the checks by themselves');
      assert.deepEqual(got.checks.map((c) => [c.check, c.error]), [['design', '']]);
      assert.ok(found(got.checks[0]).D06[0].includes(ids['Bjalklag 1']) && host.querySelector('[data-check-group="D06"]'), 'the open edge the step made');
      // A step more: the preview goes and another comes.
      bytes = null; draw();
      assert.ok(host.querySelector('[data-check-before]') && host.querySelector('[data-check-group="D06"]'), 'the answer stays, said to be of the preview before');
      const own = await D.require('data/model').original(ds.id);
      bytes = own.bytes.slice(); draw(); view.previewed();
      const next = await until(() => view.state.got, 'the next preview');
      assert.deepEqual([next.came, next.gone, next.stays >= 1], [0, 0, true]);
      assert.equal(logged.length, 1, 'only what is new is said in the log');
      bytes = new Uint8Array(part.AUTO.bytes + 1); draw(); view.previewed();
      assert.ok(host.querySelector('[data-check-auto-off]') && !host.querySelector('[data-check-before]'), 'a larger model says why it is not checked');
      await new Promise((r) => setTimeout(r, part.AUTO.wait + 200)); assert.ok(!view.state.busy);
      bytes = null; steps = false; draw(); assert.equal(host.childElementCount, 0, 'nothing without steps');
      assert.ok(!/checkchange\.|undefined/.test(host.textContent + logged.join()), logged.join());
      assert.equal(await idb.getSetting('checks.while-drawing', false), true, 'the choice is kept');
      return 'ok';
    } finally { await view.setAuto(false); view.destroy(); host.remove(); }
  }, 240000);
  test('check changes: what the design checks of a preview cost by the model\'s size (P-912)', async (assert) => {
    await D.ensure(['kontrollera']); const changes = D.require('data/check-changes'); const said = [];
    const held = await longOf(async () => { await new Promise((r) => setTimeout(() => { const until = performance.now() + 90; while (performance.now() < until); r(undefined); }, 0)); });
    assert.ok(held === null || held.some((x) => x >= 50), 'a held page is told of');
    for (const n of [1, 50, 200]) {
      const text = row(n); const ds = await D.require('io/import').run(new File([text], `Rad ${n}.ifc`), { format: 'model' }, null, `Rad ${n}`); created.push(ds.id);
      const bytes = new TextEncoder().encode(text); let first = 0; let next = 0; let got = /** @type {any} */ (null);
      const long = await longOf(async () => { const t0 = performance.now(); await changes.compare(ds.id, bytes, ['design']); first = performance.now() - t0; });
      const again = await longOf(async () => { const t0 = performance.now(); got = await changes.compare(ds.id, bytes, ['design']); next = performance.now() - t0; });
      assert.deepEqual([got.came, got.gone, got.checks[0].error], [0, 0, '']); assert.ok(got.stays >= n, String(got.stays));
      if (long && again) assert.ok(Math.min(Math.max(0, ...long), Math.max(0, ...again)) <= 50, `held: ${long} ${again}`);
      said.push(`${(bytes.length / 1048576).toFixed(2)} MB ${n * 45} parts: ${Math.round(first)} ms, then ${Math.round(next)} ms; long ${JSON.stringify(long)} ${JSON.stringify(again)}`);
      console.log('DATASPATIUM-LOG: ' + said[said.length - 1]);
    }
    return said.join(' | ');
  }, 600000);

  test('check changes: cleanup', async () => { for (const id of created) await datasets.remove(id).catch(() => {}); return 'ok'; });
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests for cross-tab sync (BroadcastChannel, Web Locks), WKT geometry parsing and the skip link. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const sync = D.require('platform/sync');
  const geo = D.require('data/geo');
  const builder = D.require('viz/vega-builder');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const created = [];
  function waitFor(fn, ms, what) {
    const t0 = performance.now();
    return new Promise((resolve, reject) => {
      (function tick() { let v; try { v = fn(); } catch (_e) { v = null; } if (v) return resolve(v); if (performance.now() - t0 > ms) return reject(new Error('timeout: ' + what)); setTimeout(tick, 50); })();
    });
  }
  /** Another tab stands in as a second BroadcastChannel in this page. */
  function otherTab() {
    const ch = new BroadcastChannel(sync.NAME);
    const received = [];
    ch.onmessage = (e) => received.push(e.data);
    return { ch, received, post: (msg) => ch.postMessage(Object.assign({ tab: 'tab_other', at: Date.now() }, msg)), close: () => ch.close() };
  }

  test('sync: saves are broadcast to other tabs and remote changes drop stale handles and notify', async (assert) => {
    assert.ok(sync.supported, 'BroadcastChannel available');
    const other = otherTab();
    try {
      const meta = await importer.run(new File(['a;b\n1;2\n'], 'sync.csv', { type: 'text/csv' }), {}, null, 'Fliktest');
      created.push(meta.id);
      await waitFor(() => other.received.some((m) => m.kind === 'datasets' && m.action === 'created' && m.payload.id === meta.id), 3000, 'created broadcast');
      await datasets.save(meta.id);
      await waitFor(() => other.received.some((m) => m.kind === 'datasets' && m.action === 'saved' && m.payload.id === meta.id && m.payload.name === 'Fliktest'), 3000, 'saved broadcast');
      assert.ok(other.received.every((m) => m.tab === sync.tabId), 'messages carry this tab id');
      // A remote save of a dataset we hold open: the handle is closed and a 'remote' event tells the UI.
      await datasets.query(meta.id);
      const events = [];
      const unsub = datasets.subscribe((type, payload) => { if (type === 'remote') events.push(payload); });
      other.post({ kind: 'datasets', action: 'saved', payload: { id: meta.id, name: 'Fliktest' } });
      await waitFor(() => events.length === 1, 3000, 'remote event');
      unsub();
      assert.equal(events[0].action, 'saved');
      assert.equal((await datasets.query(meta.id)).length, 1, 'dataset reopens from IndexedDB');
      // Our own messages are ignored.
      const before = events.length;
      sync.broadcast('datasets', 'saved', { id: meta.id });
      await new Promise((r) => setTimeout(r, 150));
      assert.equal(events.length, before, 'own broadcasts do not loop back');
      const value = await sync.withLock('test', async () => 42);
      assert.equal(value, 42, 'withLock runs the function');
      return other.received.length + ' messages';
    } finally { other.close(); }
  }, 20000);

  test('sync: a change being saved, or one the browser refused, is kept when another tab saves the same dataset', async (assert) => {
    const other = otherTab(); const idb = D.require('platform/storage/idb'); const own = idb.saveBlob; const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
    const said = []; const heard = []; let off = () => {};
    try {
      const meta = await datasets.create({ name: 'Två flikar', columns: [{ name: 'a', type: 'text', label: 'a' }], rows: [['först']] }); const id = meta.id; created.push(id); await datasets.flushSaves();
      off = datasets.subscribe((type, x) => { if (x && x.id === id && type === 'unsaved') said.push(type); if (x && x.id === id && type === 'remote') heard.push(type); });
      const remote = async () => { const n = heard.length; other.post({ kind: 'datasets', action: 'saved', payload: { id, name: 'Två flikar' } }); await waitFor(() => heard.length > n, 3000, 'remote event'); };
      const stored = async () => { datasets.close(id); return (await datasets.query(id)).map((r) => r[0]); };
      let handle = await datasets.ensureOpen(id); const real = handle.engine.export.bind(handle.engine); let begun = false;
      handle.engine.export = async () => { begun = true; await wait(400); return real(); };
      await handle.engine.run("update data set a = 'medan den skrivs'"); const save = datasets.save(id); await waitFor(() => begun, 3000, 'the save under way');
      assert.ok(datasets.holds(id), 'held while it is saved'); await remote(); await save;
      assert.deepEqual([await stored(), said, datasets.holds(id)], [['medan den skrivs'], [], false], 'the save under way is finished');
      handle = await datasets.ensureOpen(id); await handle.engine.run("update data set a = 'nekad'");
      idb.saveBlob = async () => { throw new Error('QuotaExceededError'); }; datasets.scheduleSave(id, 0); await waitFor(() => said.length, 3000, 'refused'); idb.saveBlob = own;
      await remote(); assert.ok(datasets.isOpen(id), 'one refused stays open'); await datasets.flushSaves();
      assert.deepEqual(await stored(), ['nekad'], 'and is saved by the next try');
      await remote(); assert.ok(!datasets.isOpen(id), 'with nothing of its own it is let go of');
    } finally { idb.saveBlob = own; off(); other.close(); }
  }, 20000);

  test('sync: a save due in the middle of a step waits for the step, and nobody is told that it failed', async (assert) => {
    const meta = await datasets.create({ name: 'Mitt i ett steg', columns: [{ name: 'a', type: 'text', label: 'a' }], rows: [['först']] }); const id = meta.id; created.push(id); await datasets.flushSaves();
    const said = []; const off = datasets.subscribe((type, x) => { if (x && x.id === id && (type === 'unsaved' || type === 'saved')) said.push(type); });
    try {
      const { engine } = await datasets.ensureOpen(id); await engine.run('savepoint dm_op'); await engine.run("update data set a = 'steget'");
      datasets.scheduleSave(id, 0); await new Promise((r) => setTimeout(r, 400)); assert.deepEqual(said, [], 'it waits');
      const copy = datasets.bytesOf(id); await engine.run('release dm_op'); assert.ok((await copy).byteLength > 0, 'and so does a copy of its file');
      await waitFor(() => said.length, 5000, 'the save'); datasets.close(id);
      assert.deepEqual([said, (await datasets.query(id)).map((r) => r[0])], [['saved'], ['steget']]);
    } finally { off(); }
  }, 20000);

  test('sync: a tab the channel does not reach hears through localStorage, and a message that comes both ways once (P-638)', async (assert) => {
    const heard = [];
    const off = sync.on((msg) => { if (msg.kind === 'prov') heard.push(msg.payload.x); });
    const other = otherTab();
    try {
      const msg = { tab: 'tab_other', n: 7, kind: 'prov', action: 'saved', payload: { x: 1 }, at: Date.now() };
      const event = (m) => window.dispatchEvent(new StorageEvent('storage', { key: sync.NAME, newValue: m ? JSON.stringify(m) : null }));
      event(msg); event(null);
      other.ch.postMessage(msg);
      other.ch.postMessage(Object.assign({}, msg, { n: 8, payload: { x: 2 } }));
      await waitFor(() => heard.includes(2), 3000, 'the second message');
      assert.deepEqual(heard, [1, 2], 'the first heard once');
      event(Object.assign({}, msg, { tab: sync.tabId, n: 9 }));
      assert.equal(heard.length, 2, 'this tab\'s own are not heard');
      assert.ok(sync.broadcast('prov', 'saved', { x: 3 }));
      assert.equal(localStorage.getItem(sync.NAME), null, 'nothing stays in localStorage');
    } finally { off(); other.close(); }
    return 'ok';
  }, 20000);

  test('sync: WKT geometries parse and draw on the map', async (assert) => {
    const poly = geo.wktToGeoJson('POLYGON((600000 6500000, 600000 6501000, 601000 6501000, 600000 6500000))');
    assert.equal(poly.type, 'Polygon'); assert.equal(poly.coordinates[0].length, 4);
    const holes = geo.wktToGeoJson('POLYGON ((0 0, 0 10, 10 10, 10 0, 0 0), (2 2, 2 4, 4 4, 2 2))');
    assert.equal(holes.coordinates.length, 2, 'inner ring kept');
    assert.deepEqual(geo.wktToGeoJson('POINT (18.07 59.33)'), { type: 'Point', coordinates: [18.07, 59.33] });
    assert.deepEqual(geo.wktToGeoJson('SRID=3006;POINT Z (1 2 3)'), { type: 'Point', coordinates: [1, 2] }, 'SRID prefix and Z dropped');
    assert.equal(geo.wktToGeoJson('MULTIPOLYGON(((0 0,0 1,1 1,0 0)),((5 5,5 6,6 6,5 5)))').coordinates.length, 2);
    assert.deepEqual(geo.wktToGeoJson('MULTIPOINT((1 2),(3 4))').coordinates, [[1, 2], [3, 4]]);
    assert.deepEqual(geo.wktToGeoJson('MULTIPOINT(1 2, 3 4)').coordinates, [[1, 2], [3, 4]]);
    assert.equal(geo.wktToGeoJson('LINESTRING(0 0, 1 1)').type, 'LineString');
    assert.equal(geo.wktToGeoJson('POLYGON EMPTY'), null);
    assert.equal(geo.wktToGeoJson('hello'), null);
    assert.equal(geo.parseGeometry('{"type":"Feature","geometry":{"type":"Point","coordinates":[1,2]}}').type, 'Point', 'features unwrap');
    assert.equal(geo.parseGeometry(''), null);
    assert.ok(geo.isProjected([poly]) && !geo.isProjected([geo.wktToGeoJson('POINT (18 59)')]));
    const columns = [{ name: 'namn', type: 'text' }, { name: 'wkt', type: 'text' }, { name: 'varde', type: 'number' }];
    const state = builder.defaultState('map', columns);
    assert.equal(state.x.field, 'wkt', 'wkt column picked as geometry');
    const spec = builder.toSpec(state, columns, { values: [{ namn: 'A', wkt: 'POLYGON((600000 6500000, 600000 6501000, 601000 6501000, 600000 6500000))', varde: 1 }, { namn: 'B', wkt: 'not geometry', varde: 2 }] });
    assert.equal(spec.data.values.length, 1, 'unparsable geometry rows are dropped');
    assert.equal(spec.data.values[0].wkt.type, 'Feature');
    assert.equal(spec.data.values[0].wkt.geometry.type, 'Polygon');
    assert.equal(spec.projection.type, 'identity');
    return 'ok';
  });

  test('sync: the shell has a skip link to the main content and labelled panes', async (assert) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:absolute; left:-10000px; width:1400px; height:900px;';
    document.body.appendChild(root);
    try {
      history.replaceState(null, '', location.pathname + location.search);
      const shell = await D.require('app').start(root);
      const skip = /** @type {HTMLElement} */ (root.querySelector('a.dm-skip'));
      assert.ok(skip && skip.getAttribute('href') === '#dm-center', 'skip link present');
      skip.click();
      assert.equal(document.activeElement, root.querySelector('#dm-center'), 'main content focused');
      // A page replaced takes no focus with it (B-168): what was in a pane goes to the work area, a mode's button keeps its own.
      const inside = document.createElement('button'); shell.slots.left.appendChild(inside); inside.focus();
      await shell.activate('hantera'); await shell.activate('inhamta');
      assert.equal(document.activeElement, root.querySelector('#dm-center'), 'the work area has the focus of the page before');
      const nav = root.querySelector('[data-mode="hantera"]'); nav.focus(); nav.click();
      assert.equal(document.activeElement, nav, 'the button of the mode keeps it');
      assert.ok(root.querySelector('aside.dm-left[aria-label]') && root.querySelector('aside.dm-right[aria-label]'), 'panes labelled');
      assert.ok(shell.store.get().mode, 'shell started');
      return 'ok';
    } finally { root.remove(); }
  }, 30000);

  test('sync: cleanup', async (assert) => {
    for (const id of created) { try { await datasets.remove(id); } catch (_err) { /* ignore */ } }
    assert.ok(true);
  });
})();

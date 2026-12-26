// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What the server's own merge left behind (P-3109): the version's metadata read, the card in Dela that tells what is stale, what was not tried and
 * what is still being tried apart, Räkna om as one undoable step, and the two commands. A virtual server answers; nothing goes on the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const importer = D.require('io/import'); const datasets = D.require('data/datasets'); const connectors = D.require('api/connectors'); const model = D.require('data/model'); const recipes = D.require('data/recipes');
  const { bridge } = D.require('data/python-bridge'); const qty = D.require('tests/fixtures/merge-quantities');
  /** Metadata rows as the server writes them. @param {Record<string, any>} o */
  const rows = (o) => Object.entries(o).map(([name, v]) => ({ name, value: (Array.isArray(v) ? v : [v]).map(String), data_type: 'string' }));
  const STALE = { ifc_stale_values: 2, ifc_stale_elements: [qty.WALL] };
  const yes = { approve: async () => true };

  test('stale values: what the metadata says, and what a missing field does not say (P-3109)', async (assert) => {
    await D.ensure(['cde']); const { of, words } = D.require('data/stale-values'); const merged = { merged_with_version_index: 2 };
    const state = (/** @type {any} */ o, able = true) => of(rows(o), able).state;
    assert.deepEqual([state({ ...merged, ...STALE }), state({ ...merged, ifc_stale_values: 0 }), state({ ...merged, ifc_stale_untried: 'many' }), state(merged), state(merged, false), state({}), state({ ...merged, ifc_stale_values: 'x' })],
      ['stale', 'fits', 'untried', 'pending', 'unasked', 'unasked', 'pending']);
    const got = of(rows({ ...merged, ifc_stale_values: 90, ifc_stale_elements: [qty.WALL, "x' or 1=1", ...Array.from({ length: 80 }, (_x, i) => '2QtoWall' + String(i).padStart(14, '0'))] }), true);
    assert.deepEqual([got.count, got.guids.length, got.guids[1]], [90, 50, '2QtoWall00000000000000'], 'at most fifty, and only GlobalIds');
    assert.ok(words(got).includes(t('stalevalues.first', { n: 50 })) && words(got).startsWith(t('stalevalues.stale', { n: 90 })));
    const part = (/** @type {any} */ o) => of(rows({ ...merged, ...o }), true); const some = part({ ifc_stale_values: 0, ifc_stale_untried_count: 7 });
    assert.deepEqual([some.state, some.untried, words(some)], ['partly', 7, `${t('stalevalues.partly')} ${t('stalevalues.rest', { n: 7 })}`], 'nothing stale is said only of what could be tried'); assert.ok(!words(some).includes(t('stalevalues.fits')));
    assert.equal(words(part({ ...STALE, ifc_stale_untried_count: 1 })), `${t('stalevalues.stale', { n: 2 })} ${t('stalevalues.rest', { n: 1 })}`);
    assert.deepEqual([0, 'x', -1].map((n) => part({ ifc_stale_values: 0, ifc_stale_untried_count: n }).state), ['fits', 'fits', 'fits']);
    const why = ['many', 'unread', 'limits', 'guid', '<b>'].map((w) => words(of(rows({ ...merged, ifc_stale_untried: w }), true)));
    assert.deepEqual(why, ['many', 'unread', 'limits', 'rows', 'rows'].map((w) => t('stalevalues.untried', { why: t('stalevalues.why.' + w) }))); assert.ok(!why.includes(words(of(rows({ ...merged, ifc_stale_values: 0 }), true))), 'not tried is never said as nothing stale');
    assert.equal(words(of([], true)), '');
    return 'ok';
  });

  /** A model that is version 3 of the server's document, which it merged itself. @param {string} name @param {any} options the server's @param {(o: any) => Promise<void>} fn */
  async function merged(name, options, fn) {
    const server = D.require('tests/fixtures/version-server'); await D.ensure(['cde', 'dela', 'recipes']);
    const opencde = D.require('api/families/opencde'); const base = 'dataspatium-asset://tests/stale-' + name; const world = server.create({ [base]: 'anna' }, options);
    const real = { change: bridge.runIfcChangeset, state: bridge.state }; const asked = /** @type {any[]} */ ([]); let connector = /** @type {any} */ (null); let id = '';
    const old = qty.net(2.7, true); const text = qty.file({ height: 2.55, door: true, area: old[0], volume: old[1] }); const right = qty.file({ height: 2.55, door: true });
    try {
      connector = (await D.require('api/families/databases').createConnector('opencde', { baseUrl: base, clientId: 'dataspatium', clientSecret: '' })).connector; await opencde.login(connector, { popup: world.signIn, redirectUri: server.REDIRECT });
      world.store(server.bytes(qty.file()), 'bo', '', null, null); world.store(server.bytes(qty.file(qty.ours)), 'bo', '', 1, null); world.store(server.bytes(text), 'anna', '', 1, 2);
      const ds = await importer.run(new File([text], 'hus.ifc', { type: 'application/x-step' }), { format: 'model' }, null, 'Hus ' + name); id = ds.id;
      await datasets.updateMeta(id, { source: Object.assign({}, (await datasets.get(id)).source || { kind: 'file' }, { cde: { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: server.PROJECT, projectName: 'Versionshuset', kind: 'document', documentId: server.DOC, versionIndex: 3, fetchedAt: new Date().toISOString() } }) });
      bridge.state = 'ready'; bridge.runIfcChangeset = async (/** @type {any} */ changes) => { asked.push(changes); return /** @type {any} */ ({ bytes: server.bytes(right), info: { changed: 1, file: 'model.ifc' }, log: [] }); };
      await fn({ id, world, connector, asked, name: ds.name, text, right, says: (/** @type {any} */ o) => { world.versions[2].said = rows(o); }, now: async () => new TextDecoder().decode((await model.original(id)).bytes) });
    } finally {
      bridge.runIfcChangeset = real.change; bridge.state = real.state; world.stop(); if (id) await datasets.remove(id).catch(() => {});
      if (connector) { await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id); }
    }
  }

  test('stale values: the commands tell what is stale and what was not tried, and work it out as a step that undo takes back (P-3109)', async (assert) => {
    const commands = D.require('data/commands');
    await merged('kommando', { stale: true }, async (o) => {
      const check = async () => { const r = await commands.run('cde_check_quantities', { dataset: o.id }); assert.ok(r.ok, r.error); return r.result; };
      const work = async () => { const r = await commands.run('cde_compute_quantities', { dataset: o.id }, yes); assert.ok(r.ok, r.error); return r.result; };
      let got = await check(); assert.deepEqual([got.state, got.server_version, got.reason], ['pending', 3, t('stalevalues.pending')]); assert.deepEqual([(await work()).state, o.asked.length], ['pending', 0]);
      o.says({ ifc_stale_untried: 'many' }); got = await check(); assert.deepEqual([got.state, got.count, got.elements], ['untried', 0, []]); assert.ok(got.reason.includes(t('stalevalues.why.many')));
      o.says({ ifc_stale_values: 0 }); got = await check(); assert.deepEqual([got.state, got.untried, got.reason], ['fits', 0, null]);
      o.says({ ifc_stale_values: 0, ifc_stale_untried_count: 7 }); got = await check(); assert.deepEqual([got.state, got.count, got.untried], ['partly', 0, 7]); assert.ok(got.reason.endsWith(t('stalevalues.rest', { n: 7 }))); assert.deepEqual([(await work()).state, o.asked.length], ['partly', 0]);
      o.says({ ...STALE, ifc_stale_untried_count: 7 }); got = await check(); assert.deepEqual([got.state, got.untried, got.reason], ['stale', 7, t('stalevalues.rest', { n: 7 })]);
      o.says(STALE); got = await check(); assert.deepEqual([got.state, got.count, got.elements, got.truncated], ['stale', 2, [{ guid: qty.WALL, name: qty.NAME, room: false }], false]); assert.equal(await o.now(), o.text, 'asking changes nothing');
      const no = await commands.run('cde_compute_quantities', { dataset: o.id }); assert.ok(!no.ok && no.refused && !o.asked.length, 'it needs the person\'s yes');
      const done = await work(); assert.deepEqual([done.state, done.names, done.elements, done.reason], ['done', [qty.NAME], 1, null]);
      assert.deepEqual(o.asked, [[{ tool: 'compute_quantities', ids: [qty.WALL] }]]); assert.equal(await o.now(), o.right); await recipes.undo(o.id); assert.equal(await o.now(), o.text, 'one step back');
      assert.equal((await work()).state, 'done', 'and again after it was taken back');
    });
    await merged('utan', {}, async (o) => { const r = await commands.run('cde_check_quantities', { dataset: o.id }); assert.deepEqual([r.result.state, r.result.reason], ['unasked', t('stalevalues.unasked')], 'a server that does not do it says nothing'); });
    return 'ok';
  }, 90000);

  test('stale values: Dela tells not tried, still tried and nothing stale apart, and offers Räkna om (P-3109)', async (assert) => {
    await merged('dela', { stale: true }, async (o) => {
      let shown = await datasets.get(o.id); const overlays = D.require('ui/overlays');
      const ctx = /** @type {any} */ ({ ui: { button: D.require('ui/basic').button, toast: { show() {} }, dialog: overlays.dialog }, shell: { log() {}, activate() {} }, services: { exporter: D.require('io/export'), files: D.require('platform/files') }, store: { get: () => ({ datasets: [shown], mode: 'dela' }), set() {}, subscribe: () => () => {} } });
      const see = (/** @type {any} */ card, /** @type {string} */ q) => card.el.querySelector(q);
      const until = async (/** @type {() => any} */ fn, /** @type {string} */ what) => { for (let i = 0; i < 400; i++) { const got = await fn(); if (got) return got; await new Promise((r) => setTimeout(r, 25)); } throw new Error('never: ' + what); };
      const card = D.require('ui/share/cde-send').create(ctx, { dataset: () => shown }); document.body.appendChild(card.el);
      const refreshed = async () => { shown = await datasets.get(o.id); card.render && card.render(); };
      try {
        await card.start(); await until(async () => { await refreshed(); return see(card, '[data-cde-stale="pending"]'); }, 'the reading that goes on');
        assert.equal(see(card, '[data-cde-stale]').textContent, t('stalevalues.pending')); assert.ok(!see(card, '[data-cde-merge-rooms-run]'), 'nothing to work out yet');
        const press = async (/** @type {any} */ says, /** @type {string} */ state) => { o.says(says); see(card, '[data-cde-stale-ask]').click(); await until(async () => { await refreshed(); return see(card, `[data-cde-stale="${state}"]`); }, state); };
        await press({ ...STALE, ifc_stale_untried_count: 7 }, 'stale'); assert.equal(see(card, '[data-cde-stale]').textContent, `${t('stalevalues.stale', { n: 2 })} ${t('stalevalues.rest', { n: 7 })}`);
        await until(() => see(card, '[data-cde-merge-rooms-run]'), 'Räkna om'); assert.equal((await D.require('data/merge-rooms').due(o.id)).length, 1, 'asked about before the model is sent');
        see(card, '[data-cde-merge-rooms-run]').click(); await until(async () => { await refreshed(); return !(await D.require('data/merge-rooms').due(o.id)).length && see(card, '[data-cde-stale="rest"]') && !see(card, '[data-cde-merge-rooms-run]'); }, 'worked out, and what was not tried is still said');
        assert.equal(see(card, '[data-cde-stale]').textContent, t('stalevalues.rest', { n: 7 })); const source = (await datasets.get(o.id)).source; await datasets.updateMeta(o.id, { source: { ...source, staleValues: { ...source.staleValues, untried: 0 } } }); await refreshed(); assert.ok(!see(card, '[data-cde-stale]'), 'and nothing when all was tried');
        assert.equal(await o.now(), o.right); await recipes.undo(o.id); assert.equal(await o.now(), o.text);
      } finally { card.destroy(); card.el.remove(); }
      for (const [says, state] of /** @type {[any, string][]} */ ([[{ ifc_stale_untried: 'unread' }, 'untried'], [{ ifc_stale_untried: 'limits' }, 'untried'], [{ ifc_stale_values: 0, ifc_stale_untried_count: 7 }, 'partly'], [{ ifc_stale_values: 0 }, 'fits']])) {
        o.says(says); const source = Object.assign({}, (await datasets.get(o.id)).source); delete source.staleValues; await datasets.updateMeta(o.id, { source }); shown = await datasets.get(o.id);
        const next = D.require('ui/share/cde-send').create(ctx, { dataset: () => shown }); document.body.appendChild(next.el);
        try { await next.start(); await until(async () => { shown = await datasets.get(o.id); next.render && next.render(); return see(next, `[data-cde-stale="${state}"]`); }, state); assert.ok(see(next, '[data-cde-stale]').classList.contains(state === 'fits' ? 'dm-help' : 'dm-warn')); assert.ok(!see(next, '[data-cde-stale-ask]')); } finally { next.destroy(); next.el.remove(); }
      }
    });
    return 'ok';
  }, 90000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What was chosen when a model was merged outside Dela goes with the version it is sent as (P-3060): the join in Hantera, the choices in
 * Jämför versioner and the command cde_merge_dataset keep the choices in words and the conflict that the server kept, and both Hantera
 * and Dela send them, once. A virtual server with the history answers; nothing goes on the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;
  const importer = D.require('io/import'); const datasets = D.require('data/datasets'); const connectors = D.require('api/connectors');
  /** A model of two walls by their names. @param {string} one @param {string} [two] */
  const file = (one, two = 'Mellan') => { let n = 0; return D.require('tests/fixtures/ifc').ifcText({ walls: 2 }).split("'Testare'").join('$').replace(/(=\s*IFCWALL\w*\('[^']*'\s*,[^,]*,\s*)'[^']*'/g, (/** @type {string} */ _m, /** @type {string} */ head) => `${head}'${n++ ? two : one}'`); };
  const side = (/** @type {number} */ n) => t('cde.merge.side.theirs', { latest: String(n) });

  /**
   * A model that is a copy of version 1, whose wall is called Min here and Deras in the server's version 2.
   * @param {string} name @param {(o: any) => Promise<void>} fn
   */
  async function clash(name, fn) {
    const server = D.require('tests/fixtures/version-server');
    await D.ensure(['cde', 'dela', 'bearbeta']);
    const opencde = D.require('api/families/opencde'); const families = D.require('api/families/databases'); const base = 'dataspatium-asset://tests/message-' + name;
    const world = server.create({ [base]: 'anna' }, { settles: true }); const upload = opencde.uploadDocument; let connector = /** @type {any} */ (null); let id = '';
    // The server's page is answered at once, as Dela's is through setPopup.
    opencde.uploadDocument = (/** @type {any} */ c, /** @type {any} */ f, /** @type {any} */ o) => upload(c, f, Object.assign({}, o, { redirectUri: server.REDIRECT, popup: world.uploadPage }));
    try {
      connector = (await families.createConnector('opencde', { baseUrl: base, clientId: 'dataspatium', clientSecret: '' })).connector; await opencde.login(connector, { popup: world.signIn, redirectUri: server.REDIRECT });
      world.store(server.bytes(file('Yttre')), 'bo', '', null, null); world.store(server.bytes(file('Deras')), 'bo', 'Bytt namn', 1, null);
      const ds = await importer.run(new File([file('Yttre')], 'hus.ifc', { type: 'application/x-step' }), { format: 'model' }, null, 'Hus ' + name); id = ds.id;
      const cde = { connectorId: connector.id, connectorName: connector.name, host: 'tests', projectId: server.PROJECT, projectName: 'Versionshuset', kind: 'document', documentId: server.DOC, versionIndex: 1, fetchedAt: new Date().toISOString() };
      await datasets.updateMeta(id, { source: Object.assign({}, (await datasets.get(id)).source || { kind: 'file' }, { cde }) });
      const change = async (/** @type {string} */ text) => { D.require('data/ifc-ops').hold(id, server.bytes(text), 'hus.ifc'); await D.require('data/recipes').apply(id, 'ifc_stored', { version: 1, renumbered: 0 }, { logAction: 'refresh', description: 'Bytt namn här' }); };
      await change(file('Min'));
      const opened = /** @type {any[]} */ ([]); let listed = /** @type {any[]} */ ([]); const words = /** @type {string[]} */ ([]); const told = /** @type {string[]} */ ([]);
      const ctx = /** @type {any} */ ({ ui: { button: D.require('ui/basic').button, toast: { show: (/** @type {string} */ m) => { told.push(m); } }, dialog: { confirm: async () => true, open: async (/** @type {any} */ o) => { const body = typeof o.body === 'function' ? null : o.body; told.push('[' + o.title + '] ' + String((body && body.textContent) || '').slice(0, 500)); const box = body && body.querySelector ? body.querySelector('[data-server-message]') : null; if (box) words.push(String(box.value || '')); return true; } } },
        shell: { log() {}, activate() {} }, services: { exporter: D.require('io/export'), files: D.require('platform/files') }, store: { get: () => ({ datasets: listed, mode: 'hantera' }), set: (/** @type {any} */ v) => opened.push(v), subscribe: () => () => {} } });
      /** Hantera's own sending. @returns {Promise<string>} what stood in the message before the person wrote anything */
      const send = async () => { const n = words.length; listed = await datasets.list(); await D.require('ui/datasets/server-send').create(ctx).newVersionOf(await datasets.get(id)); return words.slice(n).pop() || ''; };
      /** Jämför versioner with a side chosen for every conflict. @param {any} conflict @param {string} pick */
      const settle = async (conflict, pick) => {
        const panel = D.require('ui/bearbeta/model-compare').create({ shell: { log() {} } }, await datasets.get(id), { preview: () => {}, conflict }); document.body.appendChild(panel.el);
        try { await panel.ready; panel.picks['*'] = pick; const r = await panel.settle(); if (!r) throw new Error(panel.state.error || 'nothing settled'); return r; } finally { panel.destroy(); panel.el.remove(); }
      };
      await fn({ id, world, told, connector, ctx, opened, send, settle, change, cde: async () => (await datasets.get(id)).source.cde, kept: () => world.history.find((/** @type {any} */ e) => e.kind === 'conflict') });
    } finally {
      opencde.uploadDocument = upload; world.stop(); if (id) await datasets.remove(id).catch(() => {});
      if (connector) { await opencde.logout(connector).catch(() => {}); await connectors.remove(connector.id); }
    }
  }

  test('merge message (P-3060): after the server\'s refusal in Hantera the choices made in Jämför versioner go with the version, which names the conflict it settles', async (assert) => {
    await clash('hantera', async (o) => {
      await o.send(); assert.equal(o.world.versions.length, 2, 'refused, nothing stored'); assert.ok(o.kept(), 'the server kept the upload: ' + o.told.join(' / '));
      const ask = o.opened.map((/** @type {any} */ x) => x.openModelCompare).filter(Boolean).pop(); assert.ok(ask && ask.conflict.join, 'the conflicts are opened in Jämför versioner');
      assert.equal((await o.settle(ask.conflict, 'ours')).state, 'joined');
      // Dela has it in its message too, once.
      const dela = D.require('ui/share/cde-send').create(o.ctx, { dataset: () => o.shown }); o.shown = await datasets.get(o.id); document.body.appendChild(dela.el);
      try {
        await dela.start(); const field = () => dela.el.querySelector('[data-cde-message]'); for (let i = 0; i < 200 && !field(); i++) await new Promise((r) => setTimeout(r, 25));
        assert.equal(String((field() || {}).value).split(t('cde.merge.said', { side: side(2) })).length, 2, 'in Dela: ' + String((field() || dela.el).value || dela.el.textContent).slice(0, 300));
        // A proposal tells it as well, in the words offered for its topic (P-3083).
        const ops = D.require('data/ifc-ops'); const words = D.require('ui/share/change-proposal'); const real = { between: ops.proposalBetween, ask: words.askWords }; let offered = '';
        ops.proposalBetween = async () => /** @type {any} */ ({ changes: [{ op: 'set', guid: 'x', attribute: 'Name', new: 'Min' }], truncated: false, instances: 0, unexpressed: {} }); words.askWords = async (/** @type {any} */ x) => { offered = x.description; return null; };
        try { Object.assign(dela.state, { steps: { steps: ['ifc_stored'], labels: [], descriptions: ['Bytt namn här'] }, stepsFor: o.id }); await dela.propose(); } finally { ops.proposalBetween = real.between; words.askWords = real.ask; }
        assert.ok(offered.startsWith('Bytt namn här\n') && offered.includes(t('cde.merge.said', { side: side(2) })), 'in the proposal: ' + offered + dela.state.error + dela.state.proposalNote);
      } finally { dela.destroy(); dela.el.remove(); }
      const first = await o.send(); const v = o.world.versions[2]; assert.ok(v, 'version 3');
      assert.ok(first.includes(t('cde.merge.said', { side: side(2) })) && first.split('\n').length === 2, 'the choice stands in the message before it goes: ' + JSON.stringify(first));
      assert.equal(v.message, first, 'and goes with it'); assert.equal(v.side, o.kept().commit, 'the conflict is the second parent');
      assert.deepEqual([(await o.cde()).resolves, (await o.cde()).chose], [undefined, undefined], 'let go of once sent');
      await o.change(file('Min', 'Ny')); assert.equal(await o.send(), '', 'the next version says nothing of it'); assert.deepEqual([o.world.versions.length, o.world.versions[3].side], [4, null]);
    });
    return 'ok';
  }, 90000);

  test('merge message (P-3060): a join in Hantera before anything was sent tells its choices too, with no conflict of the server\'s to name', async (assert) => {
    await clash('forst', async (o) => {
      const r = await D.require('ui/datasets/work-copies').joinHere(o.ctx, o.id, 'Hus'); assert.equal(r.state, 'conflicts');
      assert.equal((await o.settle({ join: true, latest: 2, clashes: r.conflicts }, 'theirs')).state, 'joined'); await o.change(file('Deras', 'Ny'));
      const first = await o.send(); assert.ok(first.startsWith(t('cde.merge.said', { side: side(2) })), JSON.stringify(first)); assert.deepEqual([o.world.versions[2].message, o.world.versions[2].side], [first, null]);
    });
    return 'ok';
  }, 90000);

  test('merge message (P-3060): cde_merge_dataset after a refusal keeps the conflict the server kept, whether it can join at once or leaves the choice to the person', async (assert) => {
    const commands = D.require('data/commands'); const yes = { approve: async () => true };
    await clash('kommando', async (o) => {
      await o.send(); const kept = o.kept(); assert.ok(kept);
      const stopped = await commands.run('cde_merge_dataset', { dataset: o.id, key: null }, yes); assert.ok(stopped.ok && stopped.result.state === 'conflicts', JSON.stringify(stopped.error || stopped.result));
      // The person makes the name as the server's by hand and changes the other wall instead: nothing is left to choose.
      await o.change(file('Deras', 'Ny')); const joined = await commands.run('cde_merge_dataset', { dataset: o.id, key: null }, yes); assert.equal(joined.result.state, 'joined');
      await o.send(); assert.equal(o.world.versions.length, 3); assert.equal(o.world.versions[2].side, kept.commit, 'the version names the conflict');
    });
    return 'ok';
  }, 90000);
})();

// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The app's side of tools/check_command_line.py: with `?commandbridge=<address>&commandtoken=<token>` it connects to that bridge, with a
 * closed and an open table, says yes to what changes something and waits for the last command of the check. Without the address it is
 * passed over.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const given = new URLSearchParams(location.search); const address = given.get('commandbridge') || '';

  test('command-line-live: a program on the computer runs the app\'s commands through a real bridge', async (assert) => {
    if (!address) { assert.ok(true); return 'passed over: no address'; }
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(address)) throw new Error('only a bridge on this computer');
    const bridge = D.require('api/bridge'); const remote = D.require('api/remote'); const datasets = D.require('data/datasets'); const { connect } = D.require('tests/fixtures/closed-projects'); const world = await connect(); const asked = /** @type {string[]} */ ([]);
    try {
      const columns = [{ name: 'kommun', type: 'text' }, { name: 'antal', type: 'integer' }]; await datasets.create({ name: 'Granlistan', columns, rows: [['Ale', 10], ['Borås', 3]] });
      const shut = await datasets.create({ name: 'Zirkonvalvet', columns: columns.concat([{ name: 'kryptonit', type: 'text' }]), rows: [['Obsidian', 1, 'Kryptonitrum']] }); await world.close(shut.id);
      remote.setAsker({ confirm: async () => true, approve: async (/** @type {any} */ cmd) => { asked.push(cmd.name); return true; }, log() {} });
      await bridge.connect(address, given.get('commandtoken') || ''); await remote.setOn(true);
      for (const end = performance.now() + 240000; !(await datasets.list()).some((d) => d.name === 'Provet klart'); await new Promise((ok) => { setTimeout(ok, 100); })) if (performance.now() > end) throw new Error('the check never came to its end');
      await new Promise((ok) => { setTimeout(ok, 1000); }); assert.deepEqual(asked, ['apply_operation', 'create_dataset'], 'asked about what changes something open, and never about what is closed');
    } finally { await remote.setOn(false); remote.setAsker(null); await bridge.disconnect().catch(() => {}); await world.end(); }
    return 'ok';
  }, 280000);
})();

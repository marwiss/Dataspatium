// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * One test of the whole way in for an AI (P-2917): a program over the bridge's client asks for a new wall in a small model, the person
 * answers in the dialog itself, Python writes the model, the wall is marked in the view and counted in the log, and Undo in the log
 * brings the file back byte for byte. The bridge is a transport function; nothing touches the net. With ?python=1, or Python cached.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('bridge.url', 'dataspatium.ai.follow');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets'); const marks = D.require('data/ai-marks'); const bridge = D.require('api/bridge'); const remote = D.require('api/remote');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  /** @param {() => any} fn @param {number} ms @param {string} what */
  async function waitFor(fn, ms, what) { for (const until = performance.now() + ms; ;) { const v = await fn(); if (v) return v; if (performance.now() > until) throw new Error('timeout waiting for ' + what); await wait(50); } }
  /** The bridge's side of the queue, as tools/db_bridge.py answers it. */
  function program() {
    const token = 'provnyckel'; const queue = /** @type {any[]} */ ([]); const items = new Map(); let seq = 0;
    const json = (/** @type {number} */ status, /** @type {any} */ body) => ({ ok: status < 300, status, json: async () => body }); const client = { name: 'Provprogrammet', version: '1.2', session: 's1' };
    return {
      token, ask: (/** @type {string} */ name, /** @type {any} */ args) => { const it = /** @type {any} */ ({ id: 'c' + (++seq), name, args, state: 'queued' }); items.set(it.id, it); queue.push(it); return it; },
      transport: async (/** @type {string} */ url, /** @type {any} */ init) => {
        const path = new URL(url).pathname; const body = init.body ? JSON.parse(init.body) : {}; const one = /^\/commands\/(c\d+)(\/result)?$/.exec(path); const it = one && items.get(one[1]);
        if (path === '/') return json(200, { name: 'Dataspatium-databasbrygga', version: '2.6.0', platform: 'linux', allowWrite: false, kinds: ['sqlite'], maxRows: 100000, fetch: true, commands: true });
        if (path === '/commands/catalog') return json(200, { registered: (body.commands || []).length });
        if (path === '/commands/next') { const next = queue.shift(); if (!next) return json(200, { clients: [client.name] }); next.state = 'running'; return json(200, { id: next.id, name: next.name, args: next.args, client, clients: [client.name] }); }
        if (it && one[2]) { Object.assign(it, body, { state: 'done' }); return json(200, { id: it.id, state: 'done' }); }
        return it ? json(200, { id: it.id, name: it.name, state: it.state }) : json(404, { error: path });
      },
    };
  }

  test('ai wall: a program asks for a wall over the bridge, the person\'s own yes lets Python build it, it is marked and logged, and Undo brings the file back byte for byte (P-2917)', async (assert) => {
    const real = new URLSearchParams(location.search).get('python') === '1'; if (!real && !(await D.ensure(['engines'], () => D.require('engines/python/catalog')).then((c) => c.cachedRuntime()).catch(() => null))) return 'skipped: Python components not cached';
    await D.ensure(['bearbeta', 'ai', 'draw', 'engines', 'flows'], () => null); const model = D.require('data/model'); const log = D.require('data/ai-log'); await log.clear();
    const d = await D.require('io/import').run(new File([D.require('tests/fixtures/drawing-house').ifcText()], 'provhus.ifc'), { format: 'model' }, null, 'Provhuset');
    const file = async () => new Uint8Array((await model.original(d.id)).bytes); const same = (/** @type {Uint8Array} */ a, /** @type {Uint8Array} */ b) => a.length === b.length && a.every((v, i) => v === b[i]); const start = await file();
    const root = document.createElement('div'); root.style.cssText = 'position:absolute; left:-10000px; top:0; width:1400px; height:900px;'; document.body.appendChild(root); history.replaceState(null, '', location.pathname + location.search); let shell = /** @type {any} */ (null);
    const srv = program(); bridge.setTransport(srv.transport);
    const dialog = (/** @type {string} */ name) => document.querySelector(`dialog[open][data-careful="${name}"]`); const press = (/** @type {any} */ dlg, /** @type {string} */ label) => { const b = Array.from(dlg.querySelectorAll('.dm-dialog-actions button')).find((x) => x.textContent.trim() === label); assert.ok(b && !b.disabled, label + ' in ' + dlg.textContent.slice(0, 300)); b.click(); };
    const wall = { tool: 'create_wall', storey: null, start: [2, 1], end: [2, 3], thickness: null, height: 2.4, type: null, load_bearing: null, status: null, name: 'Provvägg', base: null, partition: true };
    const args = { dataset: d.id, steps: JSON.stringify([wall]), note: null };
    try {
      shell = await D.require('app').start(root); await waitFor(() => shell.aiWork, 8000, 'the pill'); Object.assign(shell.aiWork.tuning, { hands: 0, move: 0, say: 0, linger: 200 }); shell.store.set({ selectedId: d.id }); await shell.activate('bearbeta');
      await bridge.connect('http://127.0.0.1:1', srv.token); const on = remote.setOn(true); press(await waitFor(() => dialog('remote.on'), 8000, 'the question about the steering'), t('common.ok')); assert.equal(await on, true); await waitFor(() => remote.status().connected, 15000, 'the bridge');
      const host = () => { const x = root.querySelector('.dm-model-host:not(.dm-model-plan)'); return x && /** @type {any} */ (x)._dmModel; }; await waitFor(() => host() && host().shownIds().length, 60000, 'the model drawn'); const before = host().shownIds().map(Number);
      // No: the program is told so, and the file is as it was.
      const no = srv.ask('change_model', args); press(await waitFor(() => dialog('approve') || (no.state === 'done' && Promise.reject(new Error(String(no.error)))), 200000, 'the first question'), t('common.cancel')); await waitFor(() => no.state === 'done', 20000, 'the no'); assert.ok(!no.ok && no.error, JSON.stringify(no)); assert.ok(same(await file(), start), 'nothing written on a no');
      // Yes: by the dialog's own button.
      const yes = srv.ask('change_model', args); const dlg = await waitFor(() => dialog('approve') || (yes.state === 'done' && Promise.reject(new Error(String(yes.error)))), 200000, 'the second question'); assert.ok(dlg.textContent.includes('Provprogrammet'), 'who asks: ' + dlg.textContent.slice(0, 300)); press(dlg, t('assistant.approve.ok'));
      await waitFor(() => yes.state === 'done', 240000, 'Python'); assert.ok(yes.ok, String(yes.error)); assert.ok(!datasets.hasPendingSaves(d.id) && !yes.result.saving, 'saved before the answer (P-3074)'); const built = await file(); const text = new TextDecoder().decode(built); assert.ok(!same(built, start) && /IFCWALL[^;]*'Provv/.test(text), 'the wall is in the file');
      // Marked in the view, and told in the log.
      const m = await waitFor(() => marks.of(d.id), 20000, 'the marks'); const fresh = Object.keys(m.kinds).filter((k) => m.kinds[k] === 'added').map(Number); assert.equal(fresh.length, 1, JSON.stringify(m.kinds)); assert.ok(!before.includes(fresh[0]) && m.removed.length === 0);
      await waitFor(() => host() && host().shownIds().map(Number).includes(fresh[0]), 60000, 'the wall drawn'); const seen = await waitFor(() => shell.store.get().compareChanges, 10000, 'the colours'); assert.ok(seen.ai && seen.kinds[fresh[0]] === 'added', JSON.stringify(seen).slice(0, 300));
      root.querySelector('[data-ai-open]').click(); const rows = () => Array.from(document.querySelectorAll('[data-ai-entry="change_model"]')); const row = await waitFor(() => { const all = rows(); return all.length === 2 && all[0].querySelector('[data-ai-undo]') && all[0]; }, 10000, 'the rows of the log: ' + rows().length);
      assert.ok(row.textContent.includes('Provprogrammet') && row.querySelector('.dm-ailog-effect').textContent.includes(t('ailog.n.added', { n: 1 })), row.textContent); assert.ok(!rows()[1].querySelector('[data-ai-undo]'), 'nothing to take back of the refused');
      // Undo, from the row.
      row.querySelector('[data-ai-undo] button').click(); await waitFor(async () => same(await file(), start), 60000, 'the file as it was'); await waitFor(() => !marks.of(d.id) && !rows()[0].querySelector('[data-ai-undo]'), 10000, 'the marks and the button gone');
      await waitFor(() => host() && host().shownIds().map(Number).sort().join() === before.slice().sort().join(), 60000, 'the view as it was'); return `${built.length - start.length} bytes added and taken back`;
    } finally {
      await remote.setOn(false); bridge.setTransport(null); marks.clear(); for (const x of document.querySelectorAll('dialog[open]')) /** @type {any} */ (x).close(); if (shell && shell.active && shell.active.deactivate) shell.active.deactivate(); root.remove(); history.replaceState(null, '', location.pathname + location.search);
      await log.clear(); await datasets.flushSaves(); await datasets.remove(d.id).catch(() => {});
    }
  }, 600000);
})();

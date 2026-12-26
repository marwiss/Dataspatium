// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A command from outside is answered when what it did is saved (P-3074, data/outside-save): the file in the browser's storage is read the
 * moment the answer stands at the bridge. A save that takes long is told as `saving` until it is done, one that is refused as
 * `save_error`, a tab that the tablet hides or closes writes what waits, and the wait is measured in a made-up model of 25 MB. The
 * bridge is a transport function; nothing touches the net.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.require('tests/harness').restores('bridge.url');
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t; const datasets = D.require('data/datasets'); const bridge = D.require('api/bridge'); const remote = D.require('api/remote'); const idb = D.require('platform/storage/idb');
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  /** @param {() => any} fn @param {number} ms @param {string} what */
  async function waitFor(fn, ms, what) { for (const until = performance.now() + ms; ;) { const v = await fn(); if (v) return v; if (performance.now() > until) throw new Error('timeout waiting for ' + what); await wait(10); } }
  const created = /** @type {string[]} */ ([]);
  const table = async (/** @type {string} */ name) => { const m = await datasets.create({ name, columns: [{ name: 'kommun', type: 'text' }, { name: 'antal', type: 'integer' }], rows: [['Ale', 10], ['Borås', 3]] }); created.push(m.id); await datasets.flushSaves(); return m; };
  /** Whether the file in the browser's storage holds a word. @param {string} id @param {string} word */
  const stored = async (id, word) => { const b = await idb.loadBlob('ds:' + id); return new TextDecoder('latin1').decode(new Uint8Array(b.buffer || b)).includes(word); };
  /** The bridge's side of the queue; `at` is called the moment an answer comes. */
  function program() {
    const token = 'provnyckel'; const queue = /** @type {any[]} */ ([]); const items = new Map(); let seq = 0;
    const json = (/** @type {number} */ status, /** @type {any} */ body) => ({ ok: status < 300, status, json: async () => body });
    return {
      token, ask: (/** @type {string} */ name, /** @type {any} */ args, /** @type {(() => any)|undefined} */ at = undefined, /** @type {any} */ client = undefined) => { const it = /** @type {any} */ ({ id: 'c' + (++seq), name, args, state: 'queued', at, client }); items.set(it.id, it); queue.push(it); return it; },
      transport: async (/** @type {string} */ url, /** @type {any} */ init) => {
        const path = new URL(url).pathname; const body = init.body ? JSON.parse(init.body) : {}; const one = /^\/commands\/(c\d+)(\/result)?$/.exec(path); const it = one && items.get(one[1]);
        if (path === '/') return json(200, { name: 'Dataspatium-databasbrygga', version: '2.6.0', platform: 'linux', allowWrite: false, kinds: ['sqlite'], maxRows: 100000, fetch: true, commands: true });
        if (path === '/commands/catalog') return json(200, { registered: (body.commands || []).length });
        if (path === '/commands/next') { const next = queue.shift(); if (!next) return json(200, {}); next.state = 'running'; return json(200, { id: next.id, name: next.name, args: next.args, client: next.client }); }
        if (it && one[2]) { if (it.at) it.seen = await it.at(); Object.assign(it, body, { state: 'done' }); return json(200, { id: it.id, state: 'done' }); }
        return it ? json(200, { id: it.id, name: it.name, state: it.state }) : json(404, { error: path });
      },
    };
  }

  test('outside save: what a program changed over the bridge is in the stored file when the answer comes, and a read waits for nothing', async (assert) => {
    const m = await table('Sparas först'); const srv = program(); bridge.setTransport(srv.transport);
    remote.setAsker({ confirm: async () => true, approve: async () => true, log: () => {} });
    const done = async (/** @type {any} */ it) => { await waitFor(() => it.state === 'done', 20000, it.name); return it; };
    const rename = (/** @type {string} */ from, /** @type {string} */ to, /** @type {any} */ at) => done(srv.ask('table.rename_column', { dataset: m.id, column: from, name: to }, at));
    const own = idb.saveBlob;
    try {
      await bridge.connect('http://127.0.0.1:1', srv.token); await remote.setOn(true); await waitFor(() => remote.status().connected, 15000, 'the bridge');
      assert.equal(await stored(m.id, 'antal_utifran'), false);
      const it = await rename('antal', 'antal_utifran', async () => [await stored(m.id, 'antal_utifran'), datasets.hasPendingSaves(m.id)]);
      assert.ok(it.ok, String(it.error)); assert.deepEqual(it.seen, [true, false], 'written before the answer'); assert.ok(!('saving' in it.result) && !('save_error' in it.result), JSON.stringify(it.result));
      // The browser has no room: the change is made, and the program is told that it is not saved.
      idb.saveBlob = async () => { throw new Error('QuotaExceededError'); };
      const no = await rename('antal_utifran', 'antal_fullt', null); idb.saveBlob = own;
      assert.ok(no.ok && no.result.save_error === t('commands.save.refused', { name: 'Sparas först', error: 'QuotaExceededError' }), JSON.stringify([no.result, no.error]));
      const read = await done(srv.ask('list_datasets', {})); assert.ok(read.ok && read.result.save_error, 'said until it is saved');
      // A project that lets no AI read it: that something is not saved is told, not its name.
      const policy = D.require('data/ai-policy'); const view = policy.view; policy.view = async () => ({ dataset: (/** @type {string} */ id) => id === m.id });
      try { assert.equal((await D.require('data/outside-save').after({ ok: true, result: {} })).result.save_error, t('commands.save.hidden')); } finally { policy.view = view; }
      const yes = await rename('antal_fullt', 'antal_igen', async () => stored(m.id, 'antal_igen')); assert.ok(yes.ok && yes.seen && !yes.result.save_error, JSON.stringify(yes.result));
    } finally { idb.saveBlob = own; await remote.setOn(false); remote.setAsker(null); await bridge.disconnect().catch(() => {}); bridge.setTransport(null); }
  }, 90000);

  test('outside save: one that fails after the answer is told by the next answer, a read too, to another program and in a new session, until it is saved', async (assert) => {
    const m = await table('Misslyckas efteråt'); const srv = program(); bridge.setTransport(srv.transport); const own = idb.saveBlob; let fail = /** @type {any} */ (null);
    remote.setAsker({ confirm: async () => true, approve: async () => true, log: () => {} });
    const asked = async (/** @type {string} */ name, /** @type {any} */ args, /** @type {any} */ client) => { const it = srv.ask(name, args, undefined, client); await waitFor(() => it.state === 'done', 20000, name); assert.ok(it.ok, String(it.error)); return it.result; };
    const one = { name: 'Program A', version: '1', session: 's1' }; const other = { name: 'Program B', version: '2', session: 's2' };
    const on = async () => { await remote.setOn(true); await waitFor(() => remote.status().connected, 15000, 'the bridge'); };
    try {
      await bridge.connect('http://127.0.0.1:1', srv.token); await on();
      idb.saveBlob = () => new Promise((_r, reject) => { fail = reject; });
      const first = await asked('table.rename_column', { dataset: m.id, column: 'antal', name: 'antal_sen' }, one); assert.deepEqual([first.saving, first.save_error], [true, undefined], 'still saving');
      fail(new Error('QuotaExceededError')); await waitFor(() => datasets.refusals().length, 5000, 'the refusal'); const said = t('commands.save.refused', { name: 'Misslyckas efteråt', error: 'QuotaExceededError' });
      assert.equal((await asked('list_datasets', {}, one)).save_error, said, 'the same program'); assert.equal((await asked('list_datasets', {}, other)).save_error, said, 'another program');
      await remote.setOn(false); await on(); assert.equal((await asked('list_datasets', {}, { name: 'Program A', version: '1', session: 's3' })).save_error, said, 'a new session');
      // A project that lets no AI read it: that something is not saved is told, not its name.
      const policy = D.require('data/ai-policy'); const view = policy.view; policy.view = async () => ({ dataset: (/** @type {string} */ id) => id === m.id });
      try { assert.equal((await D.require('data/outside-save').after({ ok: true, result: {} })).result.save_error, t('commands.save.hidden')); } finally { policy.view = view; }
      idb.saveBlob = own; await datasets.saveNow(m.id); assert.ok(!('save_error' in await asked('list_datasets', {}, other)), 'saved');
    } finally { idb.saveBlob = own; await datasets.flushSaves().catch(() => {}); await remote.setOn(false); remote.setAsker(null); await bridge.disconnect().catch(() => {}); bridge.setTransport(null); }
  }, 90000);

  test('outside save: a save that takes long is told as saving, by the next answer too, until it is done; a failed command says what could not be saved', async (assert) => {
    await D.ensure(['flows'], () => null); const { after } = D.require('data/outside-save'); const m = await table('Stor och långsam'); const own = idb.saveBlob; let go = /** @type {any} */ (null);
    const rename = async (/** @type {string} */ to) => { const cols = await datasets.columns(m.id); await (await D.ensure(['bearbeta', 'recipes', 'flows'], () => D.require('data/recipes'))).apply(m.id, 'rename_column', { column: cols[1].name, name: to }); };
    try {
      idb.saveBlob = async (...a) => { await new Promise((r) => { go = r; }); return own.apply(idb, /** @type {any} */ (a)); };
      await rename('n_ett'); const answer = { ok: true, result: { rows: 2 } };
      const first = await after(answer, { writes: true, wait: 200 }); assert.deepEqual([first.result, answer.result], [{ rows: 2, saving: true }, { rows: 2 }]);
      assert.deepEqual((await after({ ok: true, result: { a: 1 } }, {})).result, { a: 1, saving: true }, 'a read says so too');
      assert.deepEqual((await after({ ok: true, result: [1] }, {})).result, [1], 'a list is left as it is');
      await waitFor(() => go, 5000, 'the save'); go(); idb.saveBlob = own;
      await waitFor(async () => !('saving' in (await after({ ok: true, result: {} }, {})).result), 10000, 'written'); assert.ok(await stored(m.id, 'n_ett'));
      // Turned off while it waits: the answer goes at once.
      idb.saveBlob = async (...a) => { await wait(1500); return own.apply(idb, /** @type {any} */ (a)); }; await rename('n_tva'); const stop = new AbortController(); setTimeout(() => stop.abort(), 50); const t0 = performance.now();
      assert.equal((await after({ ok: true, result: {} }, { writes: true, signal: stop.signal })).result.saving, true); assert.ok(performance.now() - t0 < 1400);
      idb.saveBlob = own; await waitFor(async () => !('saving' in (await after({ ok: true, result: {} }, {})).result), 10000, 'written too');
      idb.saveBlob = async () => { throw new Error('QuotaExceededError'); }; await rename('n_tre'); const bad = await after({ ok: false, error: 'Steg 2 gick inte.' }, { writes: true }); idb.saveBlob = own;
      assert.ok(!bad.ok && bad.error.startsWith('Steg 2 gick inte. ') && bad.error.includes('QuotaExceededError'), JSON.stringify(bad)); await datasets.flushSaves();
    } finally { idb.saveBlob = own; }
  }, 60000);

  test('outside save: a tab that is hidden, as a tablet does before it closes one, writes what waits at once', async (assert) => {
    const m = await table('Gömd flik'); await (await D.ensure(['bearbeta', 'recipes', 'flows'], () => D.require('data/recipes'))).apply(m.id, 'rename_column', { column: 'antal', name: 'antal_gomd' });
    assert.equal(datasets.hasPendingSaves(m.id), true); const t0 = performance.now();
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    try { document.dispatchEvent(new Event('visibilitychange')); } finally { delete (/** @type {any} */ (document).visibilityState); }
    assert.equal(datasets.hasPendingSaves(m.id), false, 'begun at once'); await waitFor(() => stored(m.id, 'antal_gomd'), 5000, 'the file');
    return `${Math.round(performance.now() - t0)} ms`;
  }, 30000);

  test('outside save: what the wait costs in a made-up model of 25 MB', async (assert) => {
    const base = D.require('tests/fixtures/drawing-house').ifcText(); const cut = base.lastIndexOf('ENDSEC;'); const parts = []; let size = base.length; let n = 1000000;
    // Loose property values, as the bulk of an exported file is.
    while (size < 25e6) { const s = `#${n++}=IFCPROPERTYSINGLEVALUE('Egenskap ${n % 977}',$,IFCLABEL('V${(n * 7919) % 1000003}'),$);\n`; parts.push(s); size += s.length; }
    await D.ensure(['bearbeta', 'flows'], () => null); const { after } = D.require('data/outside-save'); const at = performance.now();
    const d = await D.require('io/import').run(new File([base.slice(0, cut), parts.join(''), base.slice(cut)], 'stor.ifc'), { format: 'model' }, null, 'Stor modell'); created.push(d.id); const read = performance.now() - at; await datasets.flushSaves();
    const times = [];
    for (let i = 0; i < 3; i++) { datasets.scheduleSave(d.id); const t0 = performance.now(); const out = await after({ ok: true, result: {} }, { writes: true, wait: 60000 }); times.push(Math.round(performance.now() - t0)); assert.deepEqual(out.result, {}); }
    const blob = await idb.loadBlob('ds:' + d.id); const t1 = performance.now(); await after({ ok: true, result: {} }, { writes: true }); const nothing = performance.now() - t1; assert.ok(nothing < 100, 'nothing waits: nothing lost');
    return `${(size / 1e6).toFixed(1)} MB IFC, ${((blob.byteLength || blob.length) / 1e6).toFixed(1)} MB stored; read in ${Math.round(read)} ms; the wait ${times.join(', ')} ms`;
  }, 240000);

  test('outside save: cleanup', async (assert) => { for (const id of created) await datasets.remove(id).catch(() => {}); assert.ok(true); });
})();

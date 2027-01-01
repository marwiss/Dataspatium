// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for a Python that dies of a native fault (engines/python crash, data/python-bridge forget): the worker is closed, everything
 * that waits is told so in the person's words, and the next command starts a new session.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const t = D.require('ui/i18n').t;

  test('python: the app\'s own jobs stand in line, the user\'s code is not waited for, and a stop ends the waiting', async (assert) => {
    const { PythonBridge } = D.require('data/python-bridge');
    const b = new PythonBridge(); b.engine = { mkdir: async () => {} }; b.attend = () => {}; let starts = 0;
    b.start = async () => { starts++; if (b.state === 'idle') b.setState('ready'); };
    const order = []; const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const job = (name, ms) => b.ifcJob(async () => { order.push(name + ' in'); await wait(ms); order.push(name + ' out'); return name; });
    assert.deepEqual(await Promise.all([job('a', 60), job('b', 10), job('c', 0)]), ['a', 'b', 'c']);
    assert.deepEqual(order.map((x) => x.split(' ')[1]), ['in', 'out', 'in', 'out', 'in', 'out'], 'one at a time: ' + order);
    assert.equal(b.state, 'ready');
    await b.take(); b.userCode = true;
    assert.equal(await job('d', 0).catch((err) => err.message), t('python.err.busy'), 'the user\'s code may go on for ever');
    b.userCode = false; const waits = job('e', 0).catch((err) => err.message); const before = starts;
    await wait(5); b.setState('idle');
    assert.equal(await waits, t('python.interrupted')); assert.equal(starts, before, 'and Python is not started again');
  });

  test('python crash: a native fault closes the worker, tells all that wait in plain words, and the next command starts anew', async (assert) => {
    const { PythonBridge } = D.require('data/python-bridge'); const { PythonEngine } = D.require('engines/python');
    const engine = new PythonEngine(); let ended = 0; const closed = [];
    engine.worker = { postMessage() {}, terminate() { ended++; } };
    engine.on('closed', (err) => closed.push(err.message));
    const first = engine.run('a').catch((err) => err.message); const second = engine.listdir('/x'); const third = engine.exists('/x').catch((err) => err.message);
    engine.onMessage({ type: 'result', id: 1, ok: false, error: 'null function', fatal: true });
    assert.deepEqual([await first, await second, await third], [t('python.err.fatal'), [], t('python.err.fatal')]);
    assert.deepEqual([ended, closed, engine.worker], [1, [t('python.err.fatal')], null]);
    const alone = new PythonEngine(); alone.worker = { postMessage() {}, terminate() { ended++; } };
    const waits = alone.run('c').catch((err) => err.message); alone.onMessage({ type: 'died', error: 'memory access out of bounds' });
    assert.deepEqual([await waits, ended, alone.worker], [t('python.err.fatal'), 2, null], 'a fault that comes outside the answer ends the waiting too'); ended = 1;
    const plain = new PythonEngine(); plain.worker = engine.worker = { postMessage() {}, terminate() { ended++; } };
    const wrong = plain.run('b'); plain.onMessage({ type: 'result', id: 1, ok: false, error: 'ValueError: x', fatal: false });
    assert.deepEqual([(await wrong).ok, ended], [false, 1], 'an ordinary error leaves the session alive');

    const engines = [];
    const make = () => {
      const fake = { python: '3', version: '0', handlers: /** @type {any} */ ({}), dead: false, on(ev, fn) { this.handlers[ev] = fn; return this; }, async start() { return this; }, async mkdir() {}, async writeFile() {}, async readFile() { return new Uint8Array(); }, async listdir() { return []; }, async unlink() {},
        async shipAssets() { return []; }, async loadPackages() { return []; }, async evalJson() { return null; }, async close() {},
        async run(code) { if (this.dead || code.includes('crash')) { this.dead = true; const err = new Error(t('python.err.fatal')); this.handlers.closed(err); throw err; } return { ok: true, value: null }; } };
      engines.push(fake); return fake;
    };
    const b = new PythonBridge({ createEngine: make });
    await b.start();
    const out = await b.run('crash').then((r) => r.entries.map((e) => String(e.text || '')).join('\n'), (err) => err.message);
    assert.ok(out.includes(t('python.err.fatal')), out);
    assert.deepEqual([b.state, b.error], ['error', t('python.err.fatal')]);
    await b.run('x = 1');
    assert.deepEqual([b.state, engines.length], ['ready', 2], 'a new session by itself');
    return 'ok';
  }, 30000);

  test('python: a kept model that will not go neither stops the next job nor leaves Python busy, and a Python that dies of it is told of', async (assert) => {
    const { PythonBridge } = D.require('data/python-bridge'); let asked = 0; let ends = false;
    const b = new PythonBridge(); b.attend = () => {}; b.start = async () => { if (b.state !== 'busy') b.setState('ready'); };
    b.engine = { mkdir: async () => {}, listdir: async () => [], unlink: async () => {}, evalJson: async (/** @type {string} */ code) => {
      if (!code.includes('_ifc_let_go')) return null;
      asked++; if (ends) { b.forget(); b.setState('error'); }
      throw new Error(ends ? t('python.err.fatal') : 'PermissionError: the file is in use');
    } };
    const job = (/** @type {string} */ name) => b.ifcJob(async () => name).catch((/** @type {any} */ err) => err.message);
    b.modelsOpen = true;
    assert.deepEqual([await job('a'), b.state, asked], ['a', 'ready', 1], 'the job goes on, and Python is free after it');
    const next = await Promise.race([job('b'), new Promise((r) => setTimeout(() => r('still waiting'), 1500))]);
    assert.deepEqual([next, b.state, asked], ['b', 'ready', 2], 'and the next one tries again to let the model go');
    ends = true;
    assert.deepEqual([await job('c'), b.state, b.waiting], [t('python.err.fatal'), 'error', 0], 'a session that died of it is told of, and is not busy');
    ends = false;
    assert.deepEqual([await job('d'), b.state], ['d', 'ready'], 'the next job starts anew');
    return 'ok';
  });

  test('python crash: the real Python that reads outside its memory is told dead at once, and works again at the next command', async (assert) => {
    if (!/[?&]python=1\b/.test(location.search) && !(await D.require('engines/python/catalog').cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { PythonBridge } = D.require('data/python-bridge'); const own = new PythonBridge();
    const textOf = (work) => work.then((r) => r.entries.filter((e) => e.kind !== 'input').map((e) => String(e.text || '')).join('\n'), (err) => err.message);
    try {
      await own.start();
      const t0 = performance.now();
      const said = await textOf(own.run('import ctypes\nctypes.string_at(0xFFFFFF00, 200)'));
      assert.ok(said.includes(t('python.err.fatal')), said);
      assert.ok(performance.now() - t0 < 30000, 'not left waiting');
      assert.ok((await textOf(own.run('print(6 * 7)'))).includes('42'), 'a new session answers');
    } finally { if (own.engine) await own.engine.close().catch(() => {}); }
    return 'ok';
  }, 300000);
})();

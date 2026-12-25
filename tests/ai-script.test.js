// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for the AI's scripts (P-247, ai/change-script): the steps a script gives go into the change set as the AI's own, all or none,
 * with its names turned into refs; a script runs only on the person's yes, on a copy of the list of elements; and its Python has no
 * internet, no storage and no way to go on for ever. The last runs only where Python's runtime is cached or with `?python=1`.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const load = async () => { await D.ensure(['ai']); return { script: D.require('ai/change-script'), writeTools: D.require('ai/write-tools') }; };
  const wall = (x, more) => ['create_wall', Object.assign({ storey: 'Plan 1', start: [x, 0], end: [x, 5], thickness: 0.2, height: 2.7, name: 'V' + x }, more)];

  test('ai script: the steps go in as the AI\'s own, those of a kind laid together and named by the script\'s names, all or none', async (assert) => {
    const { script, writeTools } = await load();
    const cs = writeTools.create('ds'); writeTools.call(cs, 'create_wall', wall(0)[1], { by: 'hand' });
    const steps = [];
    for (let i = 1; i <= 40; i++) steps.push(wall(i));
    steps.push(['create_opening', { wall_id: '@step-3', offset: 1, width: 0.9, height: 2.1, fill: 'door' }]);
    steps.push(['copy_elements', { ids: ['@step-1', '@step-2'], dz: 3 }], ['delete_elements', { ids: ['@step-42.2'], confirm: true }]);
    const out = await script.apply(cs, steps);
    assert.ok(out.ok, JSON.stringify(out)); assert.equal(out.refs, 'new-2 to new-44, in the order of the steps');
    assert.deepEqual(cs.ops.map((op) => op.tool), ['create_wall', 'create_elements', 'create_opening', 'copy_elements', 'delete_elements'], 'forty walls are one step');
    assert.deepEqual(cs.ops.map((op) => op.app.by), ['hand', 'ai', 'ai', 'ai', 'ai']);
    assert.deepEqual([cs.ops[2].wall_id, cs.ops[3].ids, cs.ops[4].ids, cs.refs], ['new-4', ['new-2', 'new-3'], ['new-44'], 44]);
    // One that is refused takes the others with it.
    const kept = JSON.stringify(cs);
    for (const [bad, why] of [[[wall(50), wall(51, { thickness: -1 })], /^steps 1 to 2 \(create_wall\)/], [[wall(50), ['create_opening', { wall_id: '@step-9', offset: 1, width: 1, height: 1 }]], /^step 2 names/], [[['manage_changeset', { action: 'clear' }]], /no such write tool/],
      [[['preview_changeset', {}]], /no such write tool/], [[['create_wall']], /no step/], [{}, /a list/], [[], /no steps/], [new Array(script.MAX_STEPS + 1).fill(wall(1)), /at most/], [[wall(50), wall(51, { __proto__x: 1 })], /no such field/],
      [[wall(50), JSON.parse('["create_wall",{"storey":"Plan 1","__proto__":{"height":2}}]')], /no such field: __proto__/], [[wall(50), JSON.parse('["create_wall",{"height":1e999}]')], /too large/], [[wall(50), ['create_wall', { a: JSON.parse('['.repeat(40) + ']'.repeat(40)) }]], /too deep/], [[['toString', {}]], /no such write tool/]]) {
      const no = await script.apply(cs, bad);
      assert.ok(why.test(no.error || ''), JSON.stringify(no)); assert.equal(JSON.stringify(cs), kept, 'nothing went in');
    }
    return 'ok';
  });

  test('ai script: the code is shown and runs only on a yes, on a copy of the elements, and what it prints goes back', async (assert) => {
    const { script, writeTools } = await load(); const importer = D.require('io/import'); const datasets = D.require('data/datasets');
    const meta = await importer.run(D.require('tests/fixtures/ifc').ifcFile(), { format: 'model' }, null, 'Skriptmodell');
    try {
      const cs = writeTools.create(meta.id); const shown = []; const ran = []; const clock = [];
      const input = (yes) => ({ datasetId: meta.id, changeset: cs, approve: async (s) => { shown.push([s.purpose, s.code]); return yes; },
        run: async (code, elements) => { ran.push([code, elements.length, Object.keys(elements[0])]); return { steps: [wall(1), wall(2)], printed: 'två väggar\n' }; } });
      const args = { purpose: 'Två väggar', code: 'step("create_wall")' }; const time = { pause: () => clock.push('pause'), resume: () => clock.push('resume') };
      assert.ok(/did not let/.test((await script.call(input(false), args, time)).error)); assert.deepEqual([ran.length, cs.ops.length, clock.join()], [0, 0, 'pause,resume'], 'a no runs nothing');
      const out = await script.call(input(true), args);
      assert.ok(out.ok && out.printed === 'två väggar\n' && cs.ops.length === 1, JSON.stringify(out));
      assert.deepEqual(shown, [['Två väggar', args.code], ['Två väggar', args.code]]); assert.ok(ran[0][0] === args.code && ran[0][1] > 0); assert.deepEqual(ran[0][2], ['id', 'guid', 'ifc_class', 'name', 'storey']);
      // What the person could not read as it runs is not even shown.
      for (const code of ['x = 1 #\u202e evil', 'a\u200bb = 1', 'x\u0008 = 1', 'x = 1;' + ' '.repeat(20001), '  ']) assert.ok((await script.call(input(true), { purpose: 'p', code })).error);
      // Nor what could be taken for something else, or be missed.
      const c = (n) => String.fromCodePoint(n); const { unreadable } = script;
      for (const code of [c(0xe0041), c(0x3164), c(0xfe0f), c(0xa0), c(0x2003), c(0x2028), c(0x2800), 'st' + c(0x435) + 'p()', c(0x1d41a) + 'b()', c(0xff45) + 'val()', 'q' + c(0x0323), 'p' + c(0x251) + 'th', c(0x131) + 'd', 'a' + c(0x203f) + 'b', 'x' + c(0x661), 'a = 1' + ' '.repeat(60) + '; b()', 'a' + '\n'.repeat(12) + 'b', 'a'.repeat(201)]) assert.ok(unreadable(code), JSON.stringify(code));
      assert.equal(unreadable('for våning in range(3):\n\tprint("Rum é, 20 m² – 3 × 4", ' + '"a' + c(0x30a) + '")\n\n\nx = 1'), null, 'ordinary code is let through');
      assert.ok(/purpose/.test((await script.call(input(true), { purpose: 'p' + c(0x202e), code: 'x = 1' })).error));
      assert.equal(shown.length, 2);
    } finally { await datasets.remove(meta.id); }
    return 'ok';
  }, 60000);

  test('ai script: the tool is offered only where the person can be asked and Python is fetched, and never in a check', async (assert) => {
    const { writeTools } = await load(); const agent = D.require('ai/agent'); const providers = D.require('ai/providers'); const catalog = D.require('engines/python/catalog');
    const chat = providers.chat; const cached = catalog.cachedRuntime; const seen = []; let have = true; let asked = 0;
    const offered = async (more) => {
      let turn = 0;
      providers.chat = async (_p, o) => {
        const names = o.tools.map((x) => x.name); if (!turn) seen.push([names.includes('run_script'), /run_script/.test(o.system)]);
        return turn++ ? { text: 'Klart.', content: [], toolCalls: [], usage: { input: 1, output: 1 } } : { text: '', content: [], toolCalls: [{ id: 'a', name: 'run_script', args: { purpose: 'p', code: 'x = 1' } }], usage: { input: 1, output: 1 } };
      };
      return agent.ask(Object.assign({ provider: { id: 'x', kind: 'anthropic', model: 'm', baseUrl: 'https://example.invalid' }, datasetId: 'none', question: 'q', changeset: writeTools.create('none') }, more));
    };
    try {
      catalog.cachedRuntime = async () => have;
      const script = async () => { asked++; return false; };
      const no = await offered({ script }); assert.ok(/did not let/.test(no.steps[0].error), no.steps[0].error); assert.equal(asked, 1);
      for (const more of [{}, { script, check: true }]) assert.ok((await offered(more)).steps[0].error, 'refused');
      have = false; assert.ok((await offered({ script })).steps[0].error);
      assert.equal(asked, 1, 'and nothing more was asked'); assert.deepEqual(seen, [[true, true], [false, false], [false, false], [false, false]]);
    } finally { providers.chat = chat; catalog.cachedRuntime = cached; }
    return 'ok';
  });

  test('ai script: the steps are not laid on a change set that was changed meanwhile, not even one of as many steps', async (assert) => {
    const { script, writeTools } = await load(); const cs = writeTools.create('ds'); writeTools.call(cs, 'create_wall', wall(0)[1], { by: 'hand' });
    const going = script.apply(cs, [wall(1)]); cs.ops[0] = Object.assign({}, cs.ops[0], { height: 3 });
    const out = await going; assert.ok(/changed while/.test(out.error || ''), JSON.stringify(out)); assert.deepEqual([cs.ops.length, cs.ops[0].height], [1, 3]);
    return 'ok';
  });

  test('ai script: a script that is stopped is over at once, also when the answer to it is lost', async (assert) => {
    const { script } = await load(); const answers = []; const never = new Promise(() => {}); let closed = 0;
    const engine = () => ({ on() {}, start: async () => {}, writeFile: async () => {}, run: async (code) => (code === script.PRELUDE ? { ok: true } : never), request: () => never, close: () => { closed++; } });
    answers.push(await script.execute('x', [], { engine: engine(), timeoutMs: 20 }));
    const ctrl = new AbortController(); setTimeout(() => ctrl.abort(), 20); answers.push(await script.execute('x', [], { engine: engine(), signal: ctrl.signal }));
    assert.ok(/stopped after/.test(answers[0].error) && /person stopped/.test(answers[1].error), JSON.stringify(answers)); assert.ok(closed >= 2);
    return 'ok';
  });

  test('ai script: in the question Enter answers no, and Run is taken only when the end of the code has been in view', async (assert) => {
    await load(); await D.ensure(['bearbeta']); const { approve } = D.require('ui/bearbeta/script-approval'); const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const buttons = () => { const all = document.querySelectorAll('dialog [data-ai-script]'); const dlg = all[all.length - 1].closest('dialog'); return { dlg, press: Array.from(dlg.querySelectorAll('.dm-dialog-actions button')) }; };
    const long = Array.from({ length: 300 }, (_, i) => `x${i} = ${i}`).join('\n');
    let settled = false; const first = approve({ purpose: 'Prov', code: long }); first.then(() => { settled = true; }); await wait(50);
    let q = buttons(); assert.equal(q.press.length, 2); assert.ok(q.press[0].contains(document.activeElement) || q.press[0].getRootNode().activeElement === q.press[0], 'the button that runs nothing has the focus');
    assert.equal(q.dlg.querySelector('pre').textContent, long, 'all of the code');
    q.press[1].click(); await wait(50); assert.ok(!settled && q.dlg.isConnected, 'the end was not seen'); assert.equal(q.dlg.querySelector('[role="status"]').textContent, D.t('ai.script.unread'));
    q.press[1].click(); assert.equal(await first, true);
    const second = approve({ purpose: 'Prov', code: 'x = 1' }); await wait(50); q = buttons(); q.press[0].click(); assert.equal(await second, false);
    const ctrl = new AbortController(); const third = approve({ purpose: 'Prov', code: 'x = 1', signal: ctrl.signal }); await wait(50); ctrl.abort(); assert.equal(await third, false);
    return 'ok';
  });

  test('ai script: import() from the closed frame\'s worker reaches neither the app\'s own address, nor a file, nor another host (P-773)', async (assert) => {
    const own = new URL('weights.js?import', location.href).href;
    const urls = [own, 'file:///C:/Windows/win.ini', 'file://example.invalid/share/x.js', 'https://example.invalid/x.js'];
    D.workers.provider('tests-frame', { initial: async () => [] });
    const probe = D.workers.functionSource(function dataspatiumFrameTestWorker() {
      self.onmessage = function (ev) {
        var stopped = [];
        self.addEventListener('securitypolicyviolation', function (e) { stopped.push(e.effectiveDirective + ' ' + e.blockedURI); });
        var tried = function (p) { return p.then(function () { return 'came'; }, function (e) { return 'refused: ' + String(e && e.message).slice(0, 160); }); };
        Promise.all(ev.data.map(function (u) { return tried(import(u)); })).then(function (out) {
          return tried(fetch('data:,')).then(function (data) {
            var own = URL.createObjectURL(new Blob(['self.__own = 7;'], { type: 'text/javascript' })); importScripts(own);
            setTimeout(function () { self.postMessage({ out: out, data: data, own: self.__own, wasm: typeof new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])), stopped: stopped }); }, 300);
          });
        });
      };
    });
    const ask = async (frame) => {
      const worker = D.workers.create({ namespace: 'tests-frame', source: probe, net: 'none', frame });
      try { return await new Promise((resolve, reject) => { worker.onmessage = (ev) => resolve(ev.data); worker.onerror = (ev) => reject(new Error('worker: ' + ev.message)); setTimeout(() => reject(new Error('no answer')), 20000); worker.postMessage(urls); }); } finally { worker.terminate(); }
    };
    const frame = await D.workers.closedFrame(); const closed = await ask(frame);
    assert.ok(!frame.isConnected, 'the frame goes with its worker');
    assert.ok(closed.out.every((x) => /^refused/.test(x)) && /^refused/.test(closed.data), JSON.stringify(closed.out)); assert.deepEqual([closed.own, closed.wasm], [7, 'object'], 'the app\'s own scripts and WebAssembly run');
    // The same worker of the page's: its policy lets data: through, and tells of no stop for the app's own address. So the frame's is what stops.
    const page = await ask(undefined); assert.equal(page.data, 'came');
    // Firefox refuses the same but tells only of the fetch, and that not every time: Chromium's words say which policy stopped each address.
    const told = closed.stopped.some((x) => /^script-src/.test(x));
    assert.ok(told || !/Chrome\//.test(navigator.userAgent), 'Chromium tells of each stop');
    if (told) {
      const own = (list) => list.filter((x) => /^script-src/.test(x) && !/example\.invalid/.test(x)).length;
      assert.ok(own(closed.stopped) >= 1 && own(page.stopped) === 0 && closed.stopped.some((x) => /^connect-src/.test(x)), JSON.stringify([closed.stopped, page.stopped]));
      // From a server a file's address is refused before any policy is asked, and so no stop is told.
      assert.ok(closed.stopped.filter((x) => /^script-src/.test(x)).length >= urls.filter((u) => location.protocol === 'file:' || !/^file:/.test(u)).length, 'each address was stopped by the policy, before it was asked: ' + closed.stopped.join(', '));
    }
    return `${closed.stopped.length} stops told: ${closed.stopped.join(', ')}; the page's worker: ${page.stopped.join(', ')}`;
  }, 60000);

  test('ai script: a Python that is closed while it starts leaves no worker and no hidden frame behind', async (assert) => {
    await D.ensure(['engines']); const catalog = D.require('engines/python/catalog'); const { PythonEngine } = D.require('engines/python');
    const had = { runtime: catalog.ensureRuntime, frame: D.workers.closedFrame, create: D.workers.create };
    let give = /** @type {any} */ (null); let made = 0; let gone = 0;
    try {
      catalog.ensureRuntime = async () => [];
      D.workers.closedFrame = () => new Promise((resolve) => { give = () => resolve(/** @type {any} */ ({ remove: () => { gone++; } })); });
      D.workers.create = /** @type {any} */ (() => { made++; throw new Error('a worker was made'); });
      const engine = new PythonEngine({ closed: true });
      const going = engine.start().then(() => 'started', (e) => e.message);
      for (let i = 0; i < 100 && !give; i++) await new Promise((r) => setTimeout(r, 5));
      await engine.close(); give();
      assert.deepEqual([await going, made, gone, engine.worker], [D.t('python.err.closed'), 0, 1, null]);
      // One that fails as it starts takes its worker, and with it the frame, away too.
      let ended = 0; D.workers.closedFrame = async () => /** @type {any} */ ({ remove: () => {} });
      D.workers.create = /** @type {any} */ (() => { const w = { terminate: () => { ended++; }, postMessage: (m) => setTimeout(() => /** @type {any} */ (w).onmessage({ data: { type: 'result', id: m.id, ok: false, error: 'no start' } }), 0) }; return w; });
      const failed = new PythonEngine({ closed: true });
      for (const n of [1, 2]) assert.deepEqual([await failed.start().then(() => 'started', (e) => e.message), ended, failed.worker], ['no start', n, null]);
    } finally { catalog.ensureRuntime = had.runtime; D.workers.closedFrame = had.frame; D.workers.create = had.create; }
    return 'ok';
  });

  test('ai script: the script\'s Python has no internet, no storage and none of the person\'s, and is stopped when it goes on', async (assert) => {
    const { script } = await load(); const catalog = D.require('engines/python/catalog');
    if (!/[?&]python=1\b/.test(location.search) && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them from jsDelivr)';
    await catalog.ensureRuntime();
    assert.equal(await script.offered(), true);
    const consent = D.require('platform/consent'); let asked = 0; consent.setAsker(async () => { asked++; return { allow: true, remember: false }; });
    try {
      const elements = [{ id: 7, guid: 'g', ifc_class: 'IfcWall', name: 'Vägg', storey: 'Plan 1' }];
      const good = await script.execute('for i in range(3):\n    a = step("create_wall", storey=elements[0]["storey"], start=[i, 0])\nstep("create_opening", wall_id=a)\nprint(elements[0]["name"])', elements);
      assert.deepEqual(good, { steps: [0, 1, 2].map((i) => ['create_wall', { storey: 'Plan 1', start: [i, 0] }]).concat([['create_opening', { wall_id: '@step-3' }]]), printed: 'Vägg\n' });
      const shut = await script.execute([
        'import js, sys', 'print(js.indexedDB if hasattr(js, "indexedDB") else None, getattr(js, "WebSocket", None), getattr(js, "BroadcastChannel", None), "pandas" in sys.modules)',
        'try:', '    await js.fetch("https://example.org/")', '    print("out")', 'except Exception as e: print("closed")',
        'try:', '    import numpy', '    print("numpy")', 'except ImportError: print("no numpy")', 'step("x")'].join('\n'), []);
      assert.equal(shut.error, undefined, JSON.stringify(shut)); assert.ok(/^(None|undefined) (None|undefined) (None|undefined) False\nclosed\nno numpy\n$/.test(shut.printed), shut.printed); assert.equal(asked, 0, 'nobody was asked');
      // Before the code runs, everything it does not need is gone from the worker, the way to speak to the page too.
      const js = (text) => 'from pyodide.code import run_js\nprint(run_js(' + JSON.stringify(text) + '))';
      const left = await script.execute(js('["postMessage","onmessage","addEventListener","imp" + "ortScripts","__dataspatium","FontFace","fonts","RTCPeerConnection","WebSocketStream","WebTransport","EventSource","Worker","SharedWorker","caches","indexedDB","BroadcastChannel","CacheStorage","OffscreenCanvas","reportError"].filter((k) => { for (let o = self; o; o = Object.getPrototypeOf(o)) if (o[k] !== undefined) return true; return false; }).join()'), []);
      assert.equal(left.printed, '\n', 'left in the worker: ' + JSON.stringify(left));
      const turned = await script.execute(js('(() => { const c = Function.prototype.call; Function.prototype.call = () => "http://127.0.0.1:9/x.js"; try { return eval("1 + 1"); } finally { Function.prototype.call = c; } })()'), []); assert.equal(turned.printed, '2\n', JSON.stringify(turned));
      const lots = await script.execute('for i in range(20000): print("x" * 50)\nstep("x")', []); assert.ok(lots.steps && lots.steps.length === 1 && lots.printed.length === 2000, JSON.stringify(lots).slice(0, 300));
      const much = await script.execute('step("x", a="y" * 6000000)', []); assert.ok(/more than/.test(much.error || ''), JSON.stringify(much).slice(0, 300));
      const wrong = await script.execute('print("a")\n1/0', []); assert.ok(/ZeroDivisionError/.test(wrong.error) && wrong.printed === 'a\n', JSON.stringify(wrong));
      const ever = await script.execute('while True: pass', [], { timeoutMs: 500 }); assert.ok(/stopped after/.test(ever.error), JSON.stringify(ever));
    } finally { consent.setAsker(null); }
    return 'ok';
  }, 180000);
})();

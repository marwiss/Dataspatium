// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/** Tests of the session that an AI's code has of its own in Python and R, beside the person's (P-3206). Nothing goes to the network. */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const said = (/** @type {any} */ out) => out.entries.filter((/** @type {any} */ e) => e.kind === 'stdout').map((/** @type {any} */ e) => e.text).join('').trim();
  const python = async () => { await D.ensure(['engines'], () => null); return new URLSearchParams(location.search).get('python') === '1' || !!(await D.require('engines/python/catalog').cachedRuntime()); };

  test('ai-session: the person\'s R gets the packages its code names while another R runs, and each knows its own worker', async (assert) => {
    const { RBridge } = await D.ensure(['engines'], () => D.require('data/r-bridge')); const [one, two] = [new RBridge(), new RBridge()];
    try {
      await Promise.all([one.start(), two.start()]);
      for (const b of [one, two]) { const out = await b.run('library(gtable)\ncat(class(gtable())[1])'); assert.equal(said(out), 'gtable', JSON.stringify(out.entries)); }
      const workers = [one, two].map((b) => b.engine.worker());
      assert.ok(workers[0] && workers[1] && workers[0] !== workers[1], 'a worker each');
      await two.engine.close(); assert.equal(one.engine.worker(), workers[0]); assert.equal(said(await one.run('library(R6)\ncat("finns")')), 'finns');
    } finally { for (const b of [one, two]) if (b.engine) await b.engine.close(); }
  }, 180000);

  test('ai-session: a question about the internet goes to the Python whose code asked, also when another was started after it', async (assert) => {
    if (!(await python())) return 'skipped: Python components not cached (open the page with ?python=1)';
    const { PythonEngine } = D.require('engines/python'); const asked = /** @type {string[]} */ ([]);
    const make = (/** @type {string} */ who) => { const e = new PythonEngine(); e.allowNet = async () => { asked.push(who); return false; }; return e; }; const [one, two] = [make('personens'), make('AI:ns')];
    const fetch = 'from pyodide.http import pyfetch\ntry:\n    await pyfetch("http://127.0.0.1:9/")\nexcept Exception:\n    pass';
    try { await one.start(); await two.start(); await one.run(fetch); await two.run(fetch); await one.run(fetch); } finally { await one.close(); await two.close(); }
    assert.deepEqual(asked, ['personens', 'AI:ns', 'personens']);
    return 'ok';
  }, 300000);

  /** The app's bridges with stand-ins for what starts: what each is asked to run. @param {(x: {ran: string[], made: any[], mod: any, own: any}) => Promise<void>} fn */
  async function pretend(fn) {
    await D.ensure(['flows', 'engines', 'ai'], () => null); const sessions = D.require('data/ai-engines'); await sessions.end(); const ran = /** @type {string[]} */ ([]); const made = /** @type {any[]} */ ([]); const was = /** @type {any[]} */ ([]);
    const mod = { python: D.require('data/python-bridge'), r: D.require('data/r-bridge') }; const own = { python: mod.python.bridge, r: mod.r.bridge };
    for (const [key, name] of [['python', 'PythonBridge'], ['r', 'RBridge']]) {
      const m = /** @type {any} */ (mod)[key]; const person = m.bridge; was.push([m, name, m[name], person, ['run', 'runStep', 'engine'].map((k) => [k, Object.getOwnPropertyDescriptor(person, k)])]); person.engine = null;
      const step = (/** @type {string} */ who) => async (/** @type {string} */ code, /** @type {any} */ bytes) => { ran.push(`${who}${key}: ${code}`); return { bytes, log: [], read: [] }; }; person.runStep = step('');
      person.run = async (/** @type {string} */ code) => { ran.push(`${key}: ${code}`); return { entries: [], ms: 0 }; };
      m[name] = class { constructor() { this.state = 'idle'; this.fns = new Set(); made.push(this); this.runStep = step('AI '); } on(/** @type {any} */ f) { this.fns.add(f); return () => this.fns.delete(f); } set(/** @type {string} */ s) { this.state = s; for (const f of this.fns) f('state', { state: s }); }
        async run(/** @type {string} */ code) { ran.push(`AI ${key}: ${code}`); this.set('busy'); await new Promise((r) => { if (/wait/.test(code)) this.stop = r; else setTimeout(r, 1); }); this.set('ready'); return { entries: [{ kind: 'stdout', text: 'klart' }], ms: 0 }; }
        async close() { this.closed = true; if (this.stop) this.stop(); } };
    }
    try { await fn({ ran, made, mod, own }); } finally {
      await sessions.end(); for (const [m, name, real, person, kept] of was) { m[name] = real; for (const [k, d] of kept) if (d) Object.defineProperty(person, k, d); else delete person[k]; }
    }
  }
  const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
  /** Room for the AI's session beside the person's, whatever the browser says of its memory. @returns {() => void} back as it was */
  const roomy = () => { const sizes = D.require('data/model-size'); const real = sizes.roomBeside; sizes.roomBeside = () => true; return () => { sizes.roomBeside = real; }; };

  test('ai-session: code that an AI starts runs in a session of its own, by every way in, and the person\'s in theirs (P-3206)', (assert) => pretend(async ({ ran, made }) => {
    const commands = D.require('data/commands'); const flows = D.require('data/flows'); const sessions = D.require('data/ai-engines'); const idb = D.require('platform/storage/idb'); const yes = { approve: async () => true };
    const run = async (/** @type {string} */ name, /** @type {string} */ code, /** @type {any} */ o) => { const out = await commands.run(name, { code }, Object.assign({}, yes, o)); assert.ok(out.ok, String(out.error)); };
    const seen = /** @type {string[]} */ ([]); const off = sessions.on((/** @type {any} */ language, /** @type {string} */ state) => seen.push(`${language} ${state}`));
    try {
      await run('run_python', 'a', { ai: true, by: { way: 'bridge', name: 'Prov' } }); await run('run_python', 'b', { ai: true }); await run('run_python', 'c', {}); assert.deepEqual(ran.splice(0), ['AI python: a', 'AI python: b', 'python: c']); assert.equal(made.length, 1, 'one session for both');
      await run('run_r', 'd', { ai: true }); await run('run_r', 'e', {}); assert.deepEqual(ran.splice(0), ['AI r: d', 'r: e']); assert.deepEqual([made.length, made[0].closed, !!made[1].closed], [2, true, false], 'one session at a time');
      assert.deepEqual([seen[0], seen.includes('null idle'), seen[seen.length - 1]], ['python busy', true, 'r ready']);
      // A saved script in a flow: the AI's when an AI runs the flow or has made it.
      const script = { id: 'ai-session-skript', name: 'Skript', language: 'r', code: 'f', updatedAt: new Date().toISOString() }; await idb.putScript(script);
      try {
        const flow = flows.blank('Flöde'); flow.steps = [{ type: 'code', params: { scriptId: script.id } }]; await flows.run(flow, { ai: true }); await flows.run(flow, {}); await flows.run(Object.assign({}, flow, { ai: true }), {}); assert.deepEqual(ran.splice(0), ['AI r: f', 'r: f', 'AI r: f']);
      } finally { await idb.deleteScript(script.id); }
    } finally { off(); }
  }));

  test('ai-session: the session lasts an errand, goes with Stop, and is not shared by Python and R at once (P-3206)', (assert) => pretend(async ({ made }) => {
    const sessions = D.require('data/ai-engines'); const commands = D.require('data/commands'); const ai = { ai: true, approve: async () => true }; const last = () => made[made.length - 1]; const rest = sessions.limits.rest;
    try {
      const over = sessions.task(); const inner = sessions.task(); await commands.run('run_python', { code: 'a' }, ai); await inner(); assert.ok(!last().closed, 'the outer errand goes on'); await over(); assert.ok(last().closed && !sessions.session(), 'over with the errand');
      // A program outside tells no end: its session stays when somebody else's errand ends, and goes when it has rested.
      await commands.run('run_python', { code: 'b' }, ai); await sessions.task()(); assert.ok(!last().closed); sessions.limits.rest = 30; await commands.run('run_python', { code: 'c' }, ai); await wait(200); assert.ok(last().closed, 'rested'); sessions.limits.rest = rest;
      const long = commands.run('run_python', { code: 'wait' }, ai); for (let i = 0; i < 200 && !last().stop; i++) await wait(5); const other = await commands.run('run_r', { code: 'd' }, ai);
      assert.deepEqual([other.ok, other.error], [false, D.t('code.ai.other', { language: 'Python' })]); assert.ok(!last().closed); D.require('data/ai-log').stop(); await long; assert.ok(last().closed, 'Stop ends the code that runs');
    } finally { sessions.limits.rest = rest; }
  }));

  test('ai-session: what an AI\'s R leaves does not meet the person\'s, and ending it ends the code that runs (P-3206)', async (assert) => {
    await D.ensure(['flows', 'engines'], () => null); const sessions = D.require('data/ai-engines'); await sessions.end(); const person = D.require('data/r-bridge').bridge; const back = roomy();
    try {
      const ai = await sessions.of('r', true); assert.ok(ai !== person); assert.equal(said(await ai.run('kvar <- 7; dm_read <- NULL; cat(kvar)', { ai: true })), '7');
      assert.equal(said(await person.run('cat(exists("kvar"), is.function(dm_read))')), 'FALSE TRUE');
      const going = ai.run('while (TRUE) {}', { ai: true }); await wait(1500); await sessions.end(); const out = await Promise.race([going, wait(20000)]);
      assert.ok(out && out.entries.some((/** @type {any} */ e) => e.kind === 'error' && e.text === D.t('r.err.closed')), JSON.stringify(out)); assert.equal(said(await person.run('cat(1 + 1)')), '2');
    } finally { back(); await sessions.end(); }
  }, 180000);

  test('ai-session: what an AI\'s Python leaves does not meet the person\'s code or their recipe step (P-3206)', async (assert) => {
    if (!(await python())) return 'skipped: Python components not cached (open the page with ?python=1)';
    await D.ensure(['flows', 'engines', 'recipes'], () => null); const sessions = D.require('data/ai-engines'); await sessions.end(); const person = D.require('data/python-bridge').bridge; const recipes = D.require('data/recipes'); const datasets = D.require('data/datasets');
    const d = await datasets.create({ name: 'AI-session', columns: [{ name: 'a', type: 'integer' }], rows: [[1], [2]] }); const step = 'def step(df):\n    df["a"] = df["a"] * 2\n    return df'; const back = roomy(); const sum = async () => (await datasets.query(d.id)).reduce((/** @type {number} */ n, /** @type {any} */ r) => n + Number(r[0]), 0);
    try {
      const ai = await sessions.of('python', true); assert.ok(ai !== person); const left = await ai.run('kvar = 7\n_dataspatium._run_step = None\nprint(kvar)', { ai: true }); assert.equal(said(left), '7', JSON.stringify(left.entries));
      assert.equal(said(await person.run('print("kvar" in globals())')), 'False'); await recipes.apply(d.id, 'python_step', { code: step }); assert.equal(await sum(), 6, 'the person\'s step'); assert.equal(person.aiRan, false, 'no AI has been in the person\'s session');
      let no = ''; try { await recipes.apply(d.id, 'python_step', { code: step }, { ai: true }); } catch (err) { no = String(err.message); } assert.ok(no, 'the AI\'s step meets what the AI left, in its own session'); assert.equal(await sum(), 6);
    } finally { back(); await sessions.end(); await datasets.remove(d.id); }
    return 'ok';
  }, 300000);

  // ---- the memory
  test('ai-session: beside the person\'s own Python or R an AI\'s code gets a session only where there is memory for it, else a no with the reason, and never runs in the person\'s (P-3206)', (assert) => pretend(async ({ ran, made, own }) => {
    const sizes = D.require('data/model-size'); const real = sizes.roomBeside; const commands = D.require('data/commands'); const ai = { ai: true, approve: async () => true }; const sessions = D.require('data/ai-engines'); const asked = /** @type {number[]} */ ([]); const datasets = D.require('data/datasets');
    const m = await datasets.create({ name: 'Minneshuset', kind: 'model', columns: [{ name: 'a', type: 'text' }], rows: [] });
    try {
      let room = false; sizes.roomBeside = (/** @type {number} */ bytes) => { asked.push(bytes); return room; };
      assert.ok((await commands.run('run_python', { code: 'a' }, ai)).ok, 'the person has none: the AI\'s is the only one'); assert.deepEqual([ran.splice(0), asked.length], [['AI python: a'], 0]); await sessions.end();
      for (const [engines, names] of [[['python'], 'Python'], [['r'], 'R'], [['r', 'python'], D.require('ui/i18n').listOf(['R', 'Python'])]]) {
        for (const k of ['python', 'r']) own[k].engine = engines.includes(k) ? {} : null; const n = made.length;
        for (const name of ['run_python', 'run_r']) { const no = await commands.run(name, { code: 'b' }, ai); assert.deepEqual([no.ok, no.error], [false, D.t('code.ai.memory', { engines: names })], name); }
        assert.deepEqual([ran, made.length], [[], n], 'nothing started, and nothing ran');
      }
      // How much is needed: the model that the code opens, by its name or any of them; a table needs none.
      room = true; asked.length = 0; const byte = (await datasets.list()).find((/** @type {any} */ d) => d.id === m.id).byteSize; for (const code of ['m = dm_ifc("Minneshuset")', 'print(1)']) assert.ok((await commands.run('run_python', { code }, ai)).ok);
      assert.deepEqual(asked, [byte / 2.55, 0]); await commands.run('run_python', { code: 'm = dm_ifc(namn)' }, ai); assert.ok(asked[2] >= byte / 2.55, 'the largest, when the name is worked out');
      // The person starts their own where there is no room for both: theirs goes first.
      const mine = made[made.length - 1]; own.r.emit('state', { state: 'starting' }); assert.ok(!mine.closed, 'there is room'); room = false; own.r.emit('state', { state: 'starting' }); assert.ok(mine.closed && !sessions.session());
    } finally { sizes.roomBeside = real; await datasets.remove(m.id); }
  }));

  // ---- the internet
  test('ai-session: the internet is asked about anew for an AI\'s code, the person\'s saved yes does not count, and a no or no answer is a no (P-3206)', async (assert) => {
    await D.ensure(['flows', 'engines'], () => null); const consent = D.require('platform/consent'); const sessions = D.require('data/ai-engines'); await sessions.end(); const { PythonEngine } = D.require('engines/python'); const HOST = 'ai-session.example.invalid'; const at = `https://${HOST}/a`;
    const switched = localStorage.getItem('dataspatium.consent'); localStorage.removeItem('dataspatium.consent'); const back = roomy(); const asked = /** @type {any[]} */ ([]); let answer = /** @type {any} */ (null);
    const engineOf = async () => { const e = (await sessions.of('python', true)).createEngine(); e.worker = { postMessage() {} }; return e; }; const command = (/** @type {any} */ e) => { void e.request({ type: 'run', code: '' }); };
    try {
      consent.setAsker(async (/** @type {string} */ purpose, /** @type {any} */ info) => { asked.push([purpose, info.host, !!info.ai]); return answer; }); await consent.setHost('python', HOST, 'granted');
      const person = new PythonEngine(); assert.equal(await person.allowNet(at), true); assert.equal(asked.length, 0, 'the person\'s own code has the saved yes');
      const ai = await engineOf(); assert.equal(await ai.allowNet(at), false, 'no answer'); assert.deepEqual(asked.splice(0), [['python', HOST, true]]); assert.equal(await ai.allowNet(at), false); assert.equal(asked.length, 0, 'not asked again by the same code');
      command(ai); answer = { allow: false, remember: true }; assert.equal(await ai.allowNet(at), false, 'a no'); assert.equal(await consent.hostState('python', HOST), 'granted', 'the person\'s own answer stands');
      command(ai); answer = { allow: true, remember: true }; asked.length = 0; assert.deepEqual([await ai.allowNet(at), await ai.allowNet(at + '/b')], [true, true]); assert.equal(asked.length, 1, 'one question for what runs');
      assert.equal(await ai.allowNet('https://annan.example.invalid/'), true); assert.deepEqual(asked[1], ['python', 'annan.example.invalid', true], 'another host'); assert.deepEqual((await consent.hosts('python')).filter((/** @type {any} */ h) => /annan/.test(h.host)), [], 'nothing is kept');
      asked.length = 0; assert.equal(await ai.allowNet('https://pypi.org/simple/x/'), true); assert.deepEqual(asked, [['python', 'pypi.org', true]], 'also an address that the person\'s yes for components covers');
      command(ai); answer = null; asked.length = 0; assert.equal(await ai.allowNet(at), false, 'the next code asks again'); assert.equal(asked.length, 1);
      // A new session, and one after the other language, asks as the first did.
      await sessions.end(); asked.length = 0; assert.equal(await (await engineOf()).allowNet(at), false); await sessions.of('r', true); assert.equal(await (await engineOf()).allowNet(at), false); assert.equal(asked.length, 2);
      const more = await engineOf(); answer = { allow: true }; asked.length = 0; more.unattended = true; assert.equal(await more.allowNet(at), false, 'a run nobody watches'); more.unattended = false; command(more); await consent.setHost('python', HOST, 'denied'); assert.equal(await more.allowNet(at), false, 'the person\'s no counts'); assert.equal(asked.length, 0);
      await consent.setHost('python', HOST, null); command(more); consent.setAsker(/** @type {any} */ (null)); assert.equal(await more.allowNet(at), false, 'nobody to ask');
      const words = D.require('ui/consent-dialog').words('python', { host: HOST, perHost: true, ai: true }); assert.deepEqual([words.lead, words.service, words.scope], [D.t('consent.lead.python.ai'), HOST, D.t('consent.ai.once', { host: HOST })]);
    } finally { back(); consent.setAsker(/** @type {any} */ (null)); await consent.setHost('python', HOST, null); if (switched !== null) localStorage.setItem('dataspatium.consent', switched); await sessions.end(); }
  });

  // ---- the recipe's steps
  test('ai-session: a step of code that an AI wrote is marked, and runs in the AI\'s session whenever the recipe is run again (P-3206)', (assert) => pretend(async ({ ran }) => {
    await D.ensure(['families'], () => null); const recipes = D.require('data/recipes'); const datasets = D.require('data/datasets'); const made = /** @type {string[]} */ ([]); const sessions = D.require('data/ai-engines');
    const table = async (/** @type {string} */ name) => { const d = await datasets.create({ name, columns: [{ name: 'a', type: 'text' }], rows: [['1']], source: { kind: 'api' } }); made.push(d.id); return d; };
    try {
      const d = await table('AI-steg'); await recipes.apply(d.id, 'r_step', { code: 'ai' }, { ai: true }); await recipes.apply(d.id, 'r_step', { code: 'egen' }); await recipes.apply(d.id, 'rename_column', { column: 'a', name: 'b' }, { ai: true });
      const steps = await recipes.steps(d.id); assert.deepEqual(steps.map((/** @type {any} */ s) => !!s.ai), [true, false, false], 'only code is marked'); assert.deepEqual(ran.splice(0), ['AI r: ai', 'r: egen']);
      await sessions.end(); const two = await table('AI-steg två'); assert.ok((await recipes.replay(two.id, steps)).every((/** @type {any} */ x) => x.ok)); assert.deepEqual(ran.splice(0), ['AI r: ai', 'r: egen'], 'run again by the person'); assert.deepEqual((await recipes.steps(two.id)).map((/** @type {any} */ s) => !!s.ai), [true, false, false], 'the mark goes along'); assert.equal(sessions.session(), null, 'and the session is over with it');
      const file = JSON.parse(recipes.exportJson(steps, 'x')); const three = await table('AI-steg tre'); await recipes.replay(three.id, file.steps); assert.deepEqual(ran.splice(0), ['AI r: ai', 'r: egen'], 'from a file');
      // The person's step that an AI runs again is still the person's.
      const four = await table('AI-steg fyra'); await recipes.replay(four.id, steps, { ai: true }); assert.deepEqual(ran.splice(0), ['AI r: ai', 'AI r: egen']); assert.deepEqual((await recipes.steps(four.id)).map((/** @type {any} */ s) => !!s.ai), [true, false, false]);
      await D.require('api/runner').refreshDataset(d.id, { fetch: async () => ({ columns: ['a'], rows: [['2']] }) }); assert.deepEqual(ran.splice(0), ['AI r: ai', 'r: egen'], 'a source fetched again');
    } finally { for (const id of made) await datasets.remove(id); }
  }));
})();

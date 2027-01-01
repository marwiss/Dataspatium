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
      const m = /** @type {any} */ (mod)[key]; const person = m.bridge; was.push([m, name, m[name], person, ['run', 'runStep', 'engine', 'exportPlot'].map((k) => [k, Object.getOwnPropertyDescriptor(person, k)])]); person.engine = null;
      const step = (/** @type {string} */ who) => async (/** @type {string} */ code, /** @type {any} */ bytes) => { ran.push(`${who}${key}: ${code}`); return { bytes, log: [], read: [] }; }; person.runStep = step('');
      // A chart's code comes after the line that reads its dataset, and the picture is asked of the one that drew it.
      const last = (/** @type {string} */ code) => code.trim().split('\n').pop() || ''; const plot = (/** @type {string} */ code) => (/^rita/.test(last(code)) ? [{ kind: 'plot', key: 1 }] : []);
      const draw = (/** @type {string} */ who) => async () => { ran.push(`${who}${key}: bilden`); const c = document.createElement('canvas'); c.width = 96; c.height = 60; return new Promise((ok) => c.toBlob(ok, 'image/png')); }; person.exportPlot = draw('');
      person.run = async (/** @type {string} */ code) => { ran.push(`${key}: ${last(code)}`); return { entries: plot(code), ms: 0 }; };
      m[name] = class { constructor() { this.state = 'idle'; this.fns = new Set(); made.push(this); this.runStep = step('AI '); this.exportPlot = draw('AI '); } on(/** @type {any} */ f) { this.fns.add(f); return () => this.fns.delete(f); } set(/** @type {string} */ s) { this.state = s; for (const f of this.fns) f('state', { state: s }); }
        async run(/** @type {string} */ code) { ran.push(`AI ${key}: ${last(code)}`); this.set('busy'); await new Promise((r) => { if (/wait/.test(code)) this.stop = r; else setTimeout(r, 1); }); this.set('ready'); return { entries: [{ kind: 'stdout', text: 'klart' }, ...plot(code)], ms: 0 }; }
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
      await run('run_python', 'a', { ai: true, by: { way: 'bridge', name: 'Prov' } }); await run('run_python', 'b', { ai: true, by: { way: 'bridge', name: 'Prov' } }); await run('run_python', 'c', {}); assert.deepEqual(ran.splice(0), ['AI python: a', 'AI python: b', 'python: c']); assert.equal(made.length, 1, 'one session for what one AI asks');
      await run('run_r', 'd', { ai: true, by: { way: 'bridge', name: 'Prov' } }); await run('run_r', 'e', {}); assert.deepEqual(ran.splice(0), ['AI r: d', 'r: e']); assert.deepEqual([made.length, made[0].closed, !!made[1].closed], [2, true, false], 'one session at a time');
      assert.deepEqual([seen[0], seen.includes('null idle'), seen[seen.length - 1]], ['python busy', true, 'r ready']);
      // A saved script in a flow: the AI's when an AI runs the flow or has made it.
      const script = { id: 'ai-session-skript', name: 'Skript', language: 'r', code: 'f', updatedAt: new Date().toISOString() }; await idb.putScript(script);
      try {
        const flow = flows.blank('Flöde'); flow.steps = [{ type: 'code', params: { scriptId: script.id } }]; await flows.run(flow, { ai: true }); await flows.run(flow, {}); await flows.run(Object.assign({}, flow, { ai: true }), {}); assert.deepEqual(ran.splice(0), ['AI r: f', 'r: f', 'AI r: f']);
      } finally { await idb.deleteScript(script.id); }
    } finally { off(); }
  }));

  test('ai-session: the session lasts an errand, goes with Stop, and is not shared by Python and R at once (P-3206)', (assert) => pretend(async ({ made }) => {
    const sessions = D.require('data/ai-engines'); const commands = D.require('data/commands'); const ai = { ai: true, who: 'x', approve: async () => true }; const last = () => made[made.length - 1]; const rest = sessions.limits.rest;
    try {
      const over = sessions.task('x'); const inner = sessions.task('x'); await commands.run('run_python', { code: 'a' }, ai); await inner(); assert.ok(!last().closed, 'the outer errand goes on'); await over(); assert.ok(last().closed && !sessions.session(), 'over with the errand');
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
      const ai = await sessions.of('python', true, { who: 'samma' }); assert.ok(ai !== person); const left = await ai.run('kvar = 7\n_dataspatium._run_step = None\nprint(kvar)', { ai: true }); assert.equal(said(left), '7', JSON.stringify(left.entries));
      assert.equal(said(await person.run('print("kvar" in globals())')), 'False'); await recipes.apply(d.id, 'python_step', { code: step }); assert.equal(await sum(), 6, 'the person\'s step'); assert.equal(person.aiRan, false, 'no AI has been in the person\'s session');
      let no = ''; try { await recipes.apply(d.id, 'python_step', { code: step }, { ai: true, who: 'samma' }); } catch (err) { no = String(err.message); } assert.ok(no, 'the AI\'s step meets what the AI left, in its own session'); assert.equal(await sum(), 6);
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

  test('ai-session: a replay that breaks off between its steps leaves no session open (P-3206)', (assert) => pretend(async ({ ran }) => {
    const recipes = D.require('data/recipes'); const datasets = D.require('data/datasets'); const sessions = D.require('data/ai-engines'); const d = await datasets.create({ name: 'AI-avbrott', columns: [{ name: 'a', type: 'text' }], rows: [['1']] });
    try {
      const steps = /** @type {any[]} */ ([{ op: 'r_step', params: { code: 'ai' }, ai: true }, null]); Object.defineProperty(steps, 1, { get() { throw new Error('bröts'); } }); let said = ''; try { await recipes.replay(d.id, steps); } catch (err) { said = err.message; }
      assert.deepEqual([said, ran.splice(0)], ['bröts', ['AI r: ai']]); assert.equal(sessions.session(), null);
    } finally { await datasets.remove(d.id); }
  }));

  // ---- two AIs, and every way in
  test('ai-session: two AIs have a session each, one after the other, and one is told to wait while the other\'s errand goes on (P-3206)', (assert) => pretend(async ({ ran, made }) => {
    const commands = D.require('data/commands'); const sessions = D.require('data/ai-engines'); const as = (/** @type {any} */ who) => Object.assign({ ai: true, approve: async () => true }, who); const code = (/** @type {string} */ c, /** @type {any} */ who, name = 'run_r') => commands.run(name, { code: c }, as(who));
    const claude = { by: { way: 'bridge', name: 'Claude' } }; const other = { by: { way: 'assistant', name: 'En modell' } };
    await code('a', claude); await code('b', other); await code('c', claude); assert.deepEqual([made.length, made[0].closed, made[1].closed, !!made[2].closed], [3, true, true, false]);
    await code('d', Object.assign({ who: 'ett' }, claude)); await code('e', Object.assign({ who: 'två' }, claude)); assert.equal(made.length, 5, 'two connections of one program'); ran.length = 0;
    const over = sessions.task('uppdrag'); await code('f', Object.assign({ who: 'uppdrag' }, other)); for (const name of ['run_r', 'run_python']) { const no = await code('g', claude, name); assert.deepEqual([no.ok, no.error], [false, D.t('code.ai.taken')], name); }
    assert.ok(!made[5].closed && made.length === 6); await over(); assert.ok((await code('h', claude)).ok); assert.deepEqual(ran, ['AI r: f', 'AI r: h']);
    const long = code('wait', claude); for (let i = 0; i < 200 && !made[6].stop; i++) await wait(5); assert.equal((await code('i', other)).error, D.t('code.ai.taken'), 'nor while its code runs'); await sessions.end(); await long;
  }));

  test('ai-session: what one AI\'s R has in memory another AI\'s does not see, either way (P-3206)', async (assert) => {
    await D.ensure(['flows', 'engines'], () => null); const commands = D.require('data/commands'); const sessions = D.require('data/ai-engines'); await sessions.end(); const back = roomy(); const as = async (/** @type {string} */ name, /** @type {string} */ way, /** @type {string} */ code) => { const out = await commands.run('run_r', { code }, { ai: true, approve: async () => true, by: { way, name } }); assert.ok(out.ok, out.error); return out.result.output.trim(); };
    try {
      assert.equal(await as('Claude', 'bridge', 'fran_ett <- 1; cat("ok")'), 'ok'); assert.equal(await as('Claude', 'bridge', 'cat(exists("fran_ett"))'), 'TRUE', 'its own it has');
      assert.equal(await as('En modell', 'assistant', 'cat(exists("fran_ett")); fran_tva <- 2'), 'FALSE'); assert.equal(await as('Claude', 'bridge', 'cat(exists("fran_tva"), exists("fran_ett"))'), 'FALSE FALSE');
    } finally { back(); await sessions.end(); }
  }, 240000);

  test('ai-session: a saved chart\'s code that an AI asks for is drawn in the AI\'s session, in a picture, a batch, a document and a flow, and the person\'s in theirs (P-3328)', (assert) => pretend(async ({ ran, own }) => {
    await D.ensure(['visualisera', 'docgen', 'draw'], () => null); const commands = D.require('data/commands'); const flows = D.require('data/flows'); const charts = D.require('viz/charts'); const dashboards = D.require('viz/dashboards'); const documents = D.require('docgen/documents'); const sizes = D.require('data/model-size'); const { roomBeside } = sizes;
    const d = await D.require('data/datasets').create({ name: 'AI-diagram', columns: [{ name: 'a', type: 'text' }], rows: [['1']] }); const made = /** @type {any[]} */ ([]); let dash = /** @type {any} */ (null); let doc = /** @type {any} */ (null); let flow = /** @type {any} */ (null);
    try {
      for (const kind of ['r', 'python']) { const c = charts.create(kind, d, 'AI-diagram ' + kind); c[kind].code = 'rita'; made.push(await charts.save(c)); }
      dash = await dashboards.save(Object.assign(dashboards.create('AI-översikt'), { items: made.map((c) => ({ chartId: c.id, span: 1 })) })); doc = await documents.save(documents.create('AI-rapport', made.map((c) => `{{diagram "${c.name}"}}`).join('\n\n')));
      flow = await flows.save(Object.assign(flows.blank('AI-diagramflöde'), { steps: [...made.map((c) => ({ type: 'chart', params: { chartId: c.id, format: 'png' } })), { type: 'chart', params: { chartId: made[0].id, format: 'png', groupColumn: 'a' } }, { type: 'dashboard', params: { dashboardId: dash.id } }, { type: 'document', params: { documentId: doc.id, datasetId: d.id, format: 'html' } }, { type: 'document', params: { documentId: doc.id, datasetId: d.id, format: 'html', groupColumn: 'a' } }] }));
      const drawn = (/** @type {string} */ who, kinds = ['r', 'python']) => kinds.flatMap((k) => [`${who}${k}: rita`, `${who}${k}: bilden`]); const whole = (/** @type {string} */ who) => [...drawn(who), ...drawn(who, ['r']), ...drawn(who), ...drawn(who)];
      for (const by of [{ way: 'assistant', name: 'En modell' }, { way: 'bridge', name: 'Claude' }, { way: 'command', name: 'dataspatium' }]) {
        const ask = async (/** @type {string} */ name, /** @type {any} */ args, /** @type {string[]} */ want) => { const out = await commands.run(name, args, { ai: true, approve: async () => true, by }); assert.ok(out.ok && out.result.ok !== false, by.way + ' ' + name + ': ' + JSON.stringify(out)); assert.deepEqual(ran.splice(0), want, by.way + ' ' + name); };
        for (const c of made) { await ask('render_chart', { chart: c.name, format: 'png' }, drawn('AI ', [c.kind])); await ask('render_chart', { chart: c.name, format: 'png', group_column: 'a' }, drawn('AI ', [c.kind])); }
        await ask('render_dashboard', { dashboard: dash.name }, []); await ask('generate_document', { document: doc.name, dataset: d.name, format: 'html' }, drawn('AI ')); await ask('generate_document', { document: doc.name, dataset: d.name, format: 'html', group_column: 'a' }, drawn('AI ')); await ask('run_flow', { flow: flow.name }, whole('AI '));
      }
      const own_ = await flows.run(flow); assert.ok(own_.ok, JSON.stringify(own_.steps)); assert.deepEqual(ran.splice(0), whole(''), 'the person\'s flow'); await commands.run('render_chart', { chart: made[0].name, format: 'png' }, { trusted: true }); assert.deepEqual(ran.splice(0), drawn('', ['r']), 'the person\'s command');
      // No memory beside the person's own: a no with the reason, and nothing is run in theirs instead.
      await D.require('data/ai-engines').end(); own.r.engine = {}; sizes.roomBeside = () => false; const no = await commands.run('render_chart', { chart: made[0].name, format: 'png' }, { ai: true, by: { way: 'bridge', name: 'Claude' } }); assert.deepEqual([no.ok, no.error, ran.splice(0)], [false, D.t('code.ai.memory', { engines: 'R' }), []]);
      const told = await commands.run('generate_document', { document: doc.name, dataset: d.name, format: 'html' }, { ai: true, approve: async () => true, by: { way: 'bridge', name: 'Claude' } }); assert.ok(JSON.stringify(told).includes(D.t('code.ai.memory', { engines: 'R' })), JSON.stringify(told)); assert.deepEqual(ran.splice(0), []);
    } finally { own.r.engine = null; sizes.roomBeside = roomBeside; if (flow) await flows.remove(flow.id); if (doc) await documents.remove(doc.id); if (dash) await dashboards.remove(dash.id); for (const c of made) await charts.remove(c.id); await D.require('data/datasets').remove(d.id); }
  }), 120000);

  test('ai-session: by no way in does code that an AI starts reach the person\'s Python or R: the code of a run, a script, a step, a recipe, a flow, a plan and a source fetched again (P-3206)', (assert) => pretend(async ({ ran }) => {
    await D.ensure(['families', 'draw'], () => null); const commands = D.require('data/commands'); const flows = D.require('data/flows'); const recipes = D.require('data/recipes'); const datasets = D.require('data/datasets'); const idb = D.require('platform/storage/idb'); const made = /** @type {string[]} */ ([]); const scripts = ['r', 'python'].map((language) => ({ id: 'ai-vagar-' + language, name: 'AI-vägar ' + language, language, code: 'skript', updatedAt: new Date().toISOString() })); let flow = /** @type {any} */ (null);
    const table = async (/** @type {string} */ name) => { const d = await datasets.create({ name, columns: [{ name: 'a', type: 'text' }], rows: [['1']], source: { kind: 'api' } }); made.push(d.id); return d; };
    try {
      for (const x of scripts) await idb.putScript(x); const from = await table('AI-vägar från'); const to = await table('AI-vägar till'); for (const op of ['r_step', 'python_step']) await recipes.apply(from.id, op, { code: 'personens' });
      flow = await flows.save(Object.assign(flows.blank('AI-vägar flöde'), { steps: [...scripts.map((x) => ({ type: 'code', params: { scriptId: x.id } })), { type: 'command', params: { command: 'run_r', args: { code: 'i flödet' } } }, { type: 'recipe', params: { from: from.id, to: to.id } }] })); assert.deepEqual(ran.splice(0), ['r: personens', 'python: personens'], 'the person\'s own');
      const both = (/** @type {string} */ c) => [`AI r: ${c}`, `AI python: ${c}`];
      for (const by of [{ way: 'assistant', name: 'En modell' }, { way: 'bridge', name: 'Claude' }, { way: 'command', name: 'dataspatium' }]) {
        const ask = async (/** @type {string} */ name, /** @type {any} */ args, /** @type {string[]} */ want) => { const out = await commands.run(name, args, { ai: true, approve: async () => true, by }); assert.ok(out.ok && out.result.ok !== false, by.way + ' ' + name + ': ' + JSON.stringify(out)); assert.deepEqual(ran.splice(0), want, by.way + ' ' + name); };
        await ask('run_r', { code: 'a' }, ['AI r: a']); await ask('run_python', { code: 'a' }, ['AI python: a']); for (const x of scripts) await ask('run_script', { script: x.name }, [`AI ${x.language}: skript`]);
        for (const op of ['r_step', 'python_step']) await ask('apply_operation', { dataset: to.name, operation: op, params: JSON.stringify({ code: 'b' }) }, [`AI ${op.split('_')[0]}: b`]);
        await ask('replay_recipe', { from: from.name, to: to.name }, both('personens')); await ask('run_flow', { flow: flow.name }, [...both('skript'), 'AI r: i flödet', ...both('personens')]);
        await ask('run_plan', { name: 'AI-vägar plan', steps: JSON.stringify([{ type: 'command', params: { command: 'run_python', args: { code: 'i planen' } } }]) }, ['AI python: i planen']);
      }
      // A source fetched again and a list counted again run the steps of its recipe: an AI's as an AI's, and all of them when an AI asks.
      const fetch = async () => ({ columns: ['a'], rows: [['2']] }); const again = Object.assign(flows.blank('AI-vägar hämta'), { steps: [{ type: 'refresh', params: { datasetId: from.id } }] }); const own = ['r: personens', 'python: personens'];
      // The steps are done on a copy, and on a new one when the dataset is changed or saved meanwhile (datasets.aside): each copy has each step once, all in one and the same session.
      const { aside } = datasets; let copies = 0; let meddle = false; datasets.aside = (/** @type {string} */ id, /** @type {any} */ work) => aside(id, async (/** @type {string} */ copy) => { copies++; const out = await work(copy); if (meddle) { meddle = false; await datasets.save(from.id); } return out; });
      try {
        for (const [who, options, want] of /** @type {Array<[string, any, string[]]>} */ ([['an AI', { ai: true, fetch }, both('personens')], ['the person', { fetch }, own]])) for (const often of [1, 2]) {
          await datasets.flushSaves(); copies = 0; meddle = often === 2; const got = await flows.run(again, options); assert.ok(got.ok, JSON.stringify(got.steps)); assert.deepEqual([copies, ran.splice(0)], [often, often === 2 ? [...want, ...want] : want], `a source that ${who} fetches, ${often} times copied`);
        }
      } finally { datasets.aside = aside; }
      const m = await D.require('io/import').run(D.require('tests/fixtures/ifc').ifcFile({ walls: 2 }), { format: 'model' }, null, 'AI-vägar hus'); made.push(m.id); const lists = D.require('analysis/quantity-list'); const list = await lists.create(m.id, { groups: ['typ'], source: 'file' }, 'AI-vägar lista'); made.push(list.id);
      await recipes.apply(list.id, 'r_step', { code: 'ai' }, { ai: true }); await recipes.apply(list.id, 'r_step', { code: 'egen' }); ran.length = 0; await lists.recount(list.id); assert.deepEqual(ran.splice(0), ['AI r: ai', 'r: egen'], 'a list counted again');
    } finally { for (const id of made.reverse()) await datasets.remove(id).catch(() => {}); if (flow) await flows.remove(flow.id); for (const x of scripts) await idb.deleteScript(x.id); }
  }), 120000);
})();

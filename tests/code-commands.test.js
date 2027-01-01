// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Tests for dm_run (P-2764): the app's commands from the person's Python and R. The first use a Python session with a made-up engine;
 * then R runs, which comes with the app, and last Pyodide, when its components are cached or the page is opened with ?python=1.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  const { test } = D.require('tests/harness');
  const catalog = D.require('engines/python/catalog');
  const calls = D.require('data/code-commands');
  const commands = D.require('data/commands');
  const datasets = D.require('data/datasets');
  const importer = D.require('io/import');
  const { bridge, PythonBridge } = D.require('data/python-bridge');
  const created = [];
  const made = async (name) => { const m = await importer.run(new File(['a;b\n1;x\n2;y\n'], name + '.csv', { type: 'text/csv' }), {}, null, name); created.push(m.id); return m; };
  const columns = async (id) => (await datasets.columns(id)).map((c) => c.name);
  /** The approval answers what `says` holds, and what it was asked is kept; the shell's own is put back afterwards. */
  async function withApproval(says, fn) {
    const asked = [];
    calls.setAsker({ approve: async (cmd, args, options) => { asked.push({ name: cmd.name, args, source: options.source }); return typeof says === 'function' ? says(asked.length) : says; } });
    const shell = D.require('ui/approve');
    try { return await fn(asked); } finally { calls.setAsker({ approve: (c, a, o) => shell.approve(c, a, o) }); }
  }
  /** A session with an engine whose code is a function of the test, given `ask` as the worker's dataspatiumCommand. */
  function sessionOf() {
    const fs = new Map(); let program = async (/** @type {any} */ _ask) => {};
    const fake = {
      python: '3.13.2', version: '0', handlers: /** @type {any} */ ({}), netRefused: false, unattended: false,
      on(ev, fn) { this.handlers[ev] = fn; return this; }, async start() { return this; },
      async mkdir() {}, async writeFile(p, bytes) { fs.set(p, bytes); }, async readFile(p) { return new Uint8Array(fs.get(p)); },
      async listdir(p) { return Array.from(fs.keys()).filter((k) => k.startsWith(p + '/')).map((k) => k.slice(p.length + 1)); }, async unlink(p) { fs.delete(p); },
      async shipAssets() { return []; }, async loadPackages() { return []; },
      ask(name, args) { return this.handlers.command(name, JSON.stringify(args || {})); },
      async run(code) { if (code === 'program') { try { await program((n, a) => fake.ask(n, a)); } catch (err) { return { ok: false, error: err.message }; } } return { ok: true, value: null }; },
      async evalJson(code) { if (code.includes('_run_step')) { await program((n, a) => fake.ask(n, a)); fs.set('/data/step/out.sqlite', fs.get('/data/step/in.sqlite')); return { rows: 2, columns: ['a', 'b'] }; } return code === 'job' ? { did: true } : null; },
      interrupt() {}, async close() {},
    };
    const b = new PythonBridge({ createEngine: () => fake });
    return { b, fs, fake, does: (fn) => { program = fn; } };
  }

  test('code-commands: code the person runs reads at once, changes only what is approved, and a no changes nothing and ends the asking', async (assert) => {
    const ds = await made('Kodkommando'); const s = sessionOf();
    await s.b.start();
    const change = (name) => ({ dataset: 'Kodkommando', operation: 'rename_column', params: { column: 'a', name } });
    await withApproval(true, async (asked) => {
      let read; let list;
      s.does(async (ask) => { list = await ask('?commands'); read = await ask('read_rows', { dataset: 'Kodkommando', limit: 1 }); });
      await s.b.run('program', { commands: true });
      assert.ok(list.ok && list.result.some((c) => c.name === 'apply_operation' && c.writes && c.what) && list.result.length === commands.list().length, 'the commands');
      assert.ok(read.ok && read.result.total === 2 && read.result.rows.length === 1, JSON.stringify(read));
      assert.equal(asked.length, 0, 'reading asks nothing');
      let out; s.does(async (ask) => { out = await ask('apply_operation', change('c')); });
      await s.b.run('program', { commands: true });
      assert.ok(out.ok, JSON.stringify(out));
      assert.deepEqual([asked.length, asked[0].name, asked[0].source, JSON.parse(asked[0].args.params).name], [1, 'apply_operation', 'code', 'c'], 'asked once, with the object as the JSON text the command takes');
      assert.deepEqual(await columns(ds.id), ['c', 'b']);
      assert.ok(s.b.mirrored.get(ds.id) === (await datasets.version(ds.id)).replace(/#0$/, ''), 'Python has the dataset as it became');
    });
    await withApproval(false, async (asked) => {
      const out = [];
      s.does(async (ask) => { for (const n of ['d', 'e', 'f']) out.push(await ask('apply_operation', Object.assign(change(n), { params: { column: 'c', name: n } }))); out.push(await ask('list_datasets')); });
      await s.b.run('program', { commands: true });
      assert.deepEqual(out.map((x) => [x.ok, !!x.refused]), [[false, true], [false, true], [false, true], [true, false]]);
      assert.equal(asked.length, 1, 'after a no the run is not asked again');
      assert.deepEqual(await columns(ds.id), ['c', 'b'], 'nothing changed');
      await s.b.run('program', { commands: true });
      assert.equal(asked.length, 2, 'the next run asks anew');
    });
  });

  test('code-commands: the code of a recipe step, of a chart and of a task left behind reaches no command, and a run nobody watches changes nothing', async (assert) => {
    const ds = await made('Receptkod'); const s = sessionOf();
    await s.b.start();
    await withApproval(true, async (asked) => {
      const out = []; const change = { dataset: 'Receptkod', operation: 'rename_column', params: { column: 'a', name: 'z' } };
      s.does(async (ask) => { out.push(await ask('apply_operation', change)); out.push(await ask('list_datasets')); });
      await s.b.runStep('def step(df): return df', await datasets.exportBytes(ds.id));
      await s.b.run('program');
      const late = await s.fake.ask('list_datasets');
      assert.ok(out.length === 4 && out.concat(late).every((x) => !x.ok && x.error === D.t('code.command.none')), JSON.stringify(out));
      out.length = 0;
      await s.b.run('program', { commands: true, ask: false });
      assert.ok(out[0].refused && !out[0].ok && out[1].ok, 'unattended: reads, changes nothing: ' + JSON.stringify(out[0]));
      assert.equal(asked.length, 0, 'nobody was asked');
      assert.deepEqual(await columns(ds.id), ['a', 'b']);
    });
    // An engine nobody has told who answers, as the closed one of the AI's scripts, says no.
    const { PythonEngine } = D.require('engines/python');
    assert.equal((await new PythonEngine().handlers.command('list_datasets', '{}')).ok, false);
  });

  test('code-commands: a command may use Python while the code waits for it, but not run other code there; what was written before it is there', async (assert) => {
    const ds = await made('Inre'); const s = sessionOf(); const bytes = await datasets.exportBytes(ds.id);
    await s.b.start();
    const cmd = commands.get('summarize_column'); const own = cmd.run; const told0 = cmd.returns; cmd.returns = null;
    try {
      await withApproval(true, async () => {
        const got = /** @type {any} */ ({});
        cmd.run = async () => { got.job = await s.b.ifcJob(() => s.fake.evalJson('job')); try { await s.b.run('x = 1', { commands: true }); } catch (err) { got.busy = err.message; } return { fine: true }; };
        s.does(async (ask) => {
          s.fake.handlers.stdout('före\n');
          s.fs.set('/data/out/ds_new.sqlite', bytes);
          got.before = (await ask('list_datasets')).result.datasets.length;
          s.fs.set('/data/out/ds_new2.sqlite', bytes);
          got.after = (await ask('list_datasets')).result.datasets.length;
          got.two = await Promise.all([ask('summarize_column', { dataset: 'Inre', column: 'a' }), ask('list_items', { type: 'charts' })]);
          got.state = s.b.state;
          s.fake.handlers.stdout('efter\n');
        });
        const res = await s.b.run('program', { commands: true });
        for (const e of res.entries) if (e.kind === 'dataset') created.push(e.meta.id);
        assert.ok(got.job && got.job.did && got.two[0].result.fine && got.two[1].ok, JSON.stringify(got));
        assert.equal(got.busy, D.t('python.err.busy'), 'no other code in the middle of this one');
        assert.equal(got.after, got.before + 1, 'the command finds what dm_write() left');
        assert.equal(got.state, 'busy'); assert.equal(s.b.state, 'ready');
        assert.equal(res.entries.filter((e) => e.kind === 'dataset').length, 2, 'and the run tells of both');
        assert.equal(res.entries.filter((e) => e.kind === 'stdout').map((e) => e.text).join(''), 'före\nefter\n', 'its text is whole');
      });
    } finally { cmd.run = own; cmd.returns = told0; }
  });

  test('code-commands: stopped code does not wait for the dialog, and a yes that comes too late changes nothing', async (assert) => {
    const ds = await made('Stoppad'); let yes = (/** @type {boolean} */ _v) => {};
    await withApproval(() => new Promise((resolve) => { yes = resolve; }), async (asked) => {
      const way = calls.session();
      const answer = way.ask('apply_operation', JSON.stringify({ dataset: 'Stoppad', operation: 'rename_column', params: { column: 'a', name: 'sent' } }));
      for (let i = 0; i < 100 && !asked.length; i++) await new Promise((r) => setTimeout(r, 20));
      const done = way.end();
      assert.equal((await answer).error, D.t('commands.err.cancelled'));
      yes(true); await done;
      assert.deepEqual(await columns(ds.id), ['a', 'b']);
      for (const text of ['[1]', '{', 'null']) assert.equal((await calls.session().ask('list_datasets', text)).error, D.t('commands.err.json'));
    });
  });

  test('code-commands: code an AI started approves nothing in a model, and nobody is asked', async (assert) => {
    await withApproval(true, async (asked) => {
      const way = calls.session({ ai: true, language: 'python' });
      const out = await way.ask('model.set_approval', JSON.stringify({ dataset: 'x', name: 'Etapp 1', ids: [1] })); await way.end();
      assert.ok(!out.ok && out.person && out.error === D.t('commands.err.person') && !asked.length, JSON.stringify(out));
    });
    return 'ok';
  });

  test('code-commands: after an AI\'s code the person\'s runs in the same session may no more than an AI, the run says why, and a new session is the person\'s own', async (assert) => {
    const t = D.t; const s = sessionOf(); const ds = await made('Efter en AI'); const real = commands.run; const seen = /** @type {any[]} */ ([]);
    const approve = { dataset: 'x', name: 'Etapp 1', ids: [1] }; const flat = (/** @type {any} */ res) => res.entries.filter((/** @type {any} */ e) => e.restart);
    await s.b.start(); let out; const asks = (/** @type {string} */ name, /** @type {any} */ args) => s.does(async (ask) => { out = await ask(name, args); });
    try {
      commands.run = (name, args, options) => { seen.push(options); return real(name, args, options); };
      await withApproval(true, async (asked) => {
        asks('model.set_approval', approve); let res = await s.b.run('program', { commands: true });
        assert.ok(!out.person && !flat(res).length, 'before an AI has run code the approval is the person\'s to make: ' + JSON.stringify(out));
        await s.b.run('1', { ai: true, commands: true });
        seen.length = 0; res = await s.b.run('program', { commands: true });
        assert.ok(!out.ok && out.person && !asked.length, 'after it nobody is even asked: ' + JSON.stringify(out));
        assert.deepEqual(flat(res).map((/** @type {any} */ e) => [e.restart, e.text.trim()]), [['python', t('code.session.person', { language: 'Python' })]], 'the person is told');
        assert.ok(!out.error.includes(t('code.session.person', { language: 'Python' })), 'and the code is not');
        const options = seen.pop(); assert.deepEqual([options.ai, options.by], [true, { way: 'code', name: 'Python', after: true }]);
        const { outside } = D.require('data/ai-policy'); assert.deepEqual([outside(options, options.by), outside({ ai: false }, { way: 'code', name: 'Python' })], [true, false], 'what a project lets an AI read holds for it');
        // What an AI may do is done as before, and says nothing of it; a change still waits for the person's yes.
        asks('read_rows', { dataset: ds.id }); res = await s.b.run('program', { commands: true }); assert.ok(out.ok && !flat(res).length && !asked.length, JSON.stringify(out));
        asks('apply_operation', { dataset: ds.id, operation: 'rename_column', params: { column: 'a', name: 'c' } }); res = await s.b.run('program', { commands: true }); assert.ok(out.ok && asked.length === 1 && !flat(res).length, JSON.stringify(out));
        asks('list_datasets', {}); res = await s.b.run('program'); assert.equal(out.error, t('code.command.none'), 'a run without the commands is as it was');
        // The session goes in four ways, and the next one is new each time.
        const own = async (/** @type {string} */ how) => { asks('model.set_approval', approve); const r = await s.b.run('program', { commands: true }); assert.ok(!out.person && !flat(r).length, how + ': ' + JSON.stringify(out)); };
        const soil = async () => { await s.b.run('1', { ai: true }); assert.equal(s.b.aiRan, true); };
        await s.b.restart(); await own('restarted'); await soil(); s.b.letGo(); await own('let go');
        await soil(); s.fake.handlers.closed(new Error('gone')); await own('died');
        // A step of an AI's, in a recipe that a flow of its replays, is code of an AI's too.
        await s.b.runStep('def step(df): return df', await datasets.exportBytes(ds.id)); await own('a step of the person\'s own');
        s.does(async () => {}); await s.b.runStep('def step(df): return df', await datasets.exportBytes(ds.id), { ai: true });
        asks('model.set_approval', approve); await s.b.run('program', { commands: true }); assert.ok(out.person, 'after a step of an AI\'s: ' + JSON.stringify(out));
      });
    } finally { commands.run = real; }
    return 'ok';
  });

  test('code-commands: a recipe\'s step in Python or R and on a model says when it is an AI\'s, and the log counts code after an AI\'s as an AI\'s', async (assert) => {
    const ds = await made('Stegets avsändare'); const recipes = D.require('data/recipes'); const own = [bridge, D.require('data/r-bridge').bridge]; const both = [...own, D.require('data/python-bridge').PythonBridge.prototype, D.require('data/r-bridge').RBridge.prototype]; const real = both.map((p) => p.runStep); const sizes = D.require('data/model-size'); const { roomBeside } = sizes; const seen = /** @type {any[]} */ ([]);
    const stand = async function (/** @type {any} */ _code, /** @type {any} */ bytes, /** @type {any} */ options) { seen.push(!!options.ai, own.includes(this)); return { bytes, log: [], read: [] }; };
    try {
      for (const p of both) p.runStep = stand; sizes.roomBeside = () => true;
      for (const op of ['python_step', 'r_step']) for (const ai of [true, false]) await recipes.apply(ds.id, op, { code: 'x' }, { ai });
      assert.deepEqual(seen, [true, false, false, true, true, false, false, true], 'an AI\'s step in its own session, the person\'s in theirs');
    } finally { both.forEach((p, i) => { p.runStep = real[i]; }); sizes.roomBeside = roomBeside; await D.require('data/ai-engines').end(); }
    const log = D.require('data/ai-log'); const by = async (/** @type {any} */ more) => { await commands.run('list_datasets', {}, more); return (await log.list(20)).entries.find((/** @type {any} */ e) => e.command === 'list_datasets'); };
    const first = await by({ by: { way: 'code', name: 'Python' } }); assert.deepEqual([first.own, first.by.after], [true, undefined]);
    const later = await by({ ai: true, by: { way: 'code', name: 'Python', after: true } }); assert.deepEqual([later.own, later.by.after], [false, true]);
    const { whoOf } = D.require('ui/ai/ai-work'); if (whoOf) assert.ok(whoOf(later.by) !== whoOf(first.by) && whoOf(later.by).includes('Python'));
    return 'ok';
  });

  test('code-commands: in R a command runs once though its expression is evaluated again, and what was printed, drawn, written and drawn at random is as if it had been once', async (assert) => {
    const { bridge: r } = D.require('data/r-bridge');
    const ds = await made('Rkommando'); const t = D.t;
    const run = async (code, options) => { const res = await r.run(code, Object.assign({ commands: true }, options)); for (const e of res.entries) if (e.kind === 'dataset') created.push(e.meta.id); return res.entries.filter((e) => e.kind !== 'input'); };
    const text = (entries, kind) => entries.filter((e) => !kind || e.kind === kind).map((e) => e.text || e.kind).join('\n');
    await withApproval((n) => n < 3, async (asked) => {
      let got = await run(['x <- dm_run("read_rows", dataset = "Rkommando", columns = "b")', 'cat("rader:", x$total, class(x$rows), x$rows$b, "")', 'cat("samma rad\\n")', 'x$total', 'invisible(3)',
        'f <- function(d) dm_run("describe_dataset", dataset = d)$rows', 'total <- 0', 'for (d in rep("Rkommando", 5)) total <- total + f(d)', 'print(total)', 'y <- dm_run("read_rows", dataset = "Rkommando"); str(y$rows)'].join('\n'));
      const said = text(got, 'stdout');
      assert.ok(said.startsWith('rader: 2 data.frame x y samma rad\n[1] 2\n[1] 10\n') && !said.includes('[1] 3') && said.includes('int') && !said.includes('\u0001'), JSON.stringify(got));
      assert.ok(!got.some((e) => e.kind === 'error') && !asked.length, 'reading asks nothing');

      // One expression that draws a number, prints, plots, writes and changes: the same as if it had not been stopped.
      const effects = (ask) => ['set.seed(7)', '{', 'n <- runif(1)', 'cat("skrivet en gång\\n")', 'cat("rad\\n", file = "logg.txt", append = TRUE)', 'plot(1:3)', 'dm_write(data.frame(k = 1:3), "Skriven i R")', ask, 'm <- runif(1)', '}', 'cat(length(readLines("logg.txt")), format(c(n, m), digits = 12))', 'unlink("logg.txt")'].join('\n');
      const plain = await run(effects('NULL'));
      got = await run(effects('d <- dm_run("describe_dataset", dataset = "Skriven i R"); dm_run("apply_operation", dataset = "Rkommando", operation = "rename_column", params = list(column = "a", name = "c"))'), {});
      // The first run left a dataset of the same name, so the second one's name is not one alone: the error says so, and nothing more is done.
      assert.ok(text(got, 'error').length > 0 && asked.length === 0, JSON.stringify(got.map((e) => e.text || e.kind)));
      for (const d of await datasets.list()) if (d.name === 'Skriven i R') await datasets.remove(d.id);
      got = await run('unlink("logg.txt")\n' + effects('d <- dm_run("describe_dataset", dataset = "Skriven i R"); dm_run("apply_operation", dataset = "Rkommando", operation = "rename_column", params = list(column = "a", name = "c"))'));
      assert.deepEqual(got.map((e) => e.kind).filter((k) => k !== 'stderr').sort(), ['dataset', 'plot', 'stdout', 'stdout', 'stdout'].sort(), JSON.stringify(got.map((e) => e.text || e.kind)));
      const lines = (entries) => text(entries, 'stdout').split('\n').filter((l) => !l.includes('dataspatium:write'));
      assert.deepEqual(lines(got), lines(plain), 'the same words and the same numbers');
      assert.equal((await datasets.list()).filter((d) => d.name === 'Skriven i R').length, 1, 'written once, and the command found it');
      assert.deepEqual([asked.length, asked[0].source, (await columns(ds.id)).join()], [1, 'code', 'c,b']);

      // What the command changed is there to read; an address has its own arguments, a list of one among them.
      got = await run('dm_run("table.rename_column", dataset = "Rkommando", column = "c", name = "d")$done\nnames(dm_read("Rkommando"))');
      assert.ok(text(got).includes('"d" "b"') && asked.length === 2, text(got));
      got = await run('for (n in c("e", "f")) print(tryCatch(dm_run("table.rename_column", dataset = "Rkommando", column = "d", name = n), error = function(e) conditionMessage(e)))\ncat("vidare")');
      assert.ok(asked.length === 3 && text(got).includes('vidare') && (await columns(ds.id)).join() === 'd,b', 'after a no the run is not asked again: ' + text(got));

      got = await run('x <- 1\ndm_run("read_rows", dataset = "finns inte")\ncat("aldrig")');
      assert.ok(/^Error: .*finns inte/.test(text(got, 'error')) && !text(got).includes('aldrig'), text(got));
      got = await run('stop("mitt fel")\ndm_run("list_datasets")'); assert.equal(text(got, 'error').trim(), 'Error: mitt fel');
      got = await run('dm_run("list_datasets"'); assert.ok(got.some((e) => e.kind === 'error'), 'code that does not read');
      assert.ok(text(await run('dm_run("read_rows", "Rkommando")')).includes('dm_run('), 'the arguments by name');
      got = await run('dm_help("read_rows")\nnrow(dm_commands())');
      assert.ok(text(got).startsWith('read_rows') && /^dm_run\("read_rows", dataset = /m.test(text(got)) && !text(got).includes('await') && text(got).endsWith('[1] ' + commands.list().length), text(got));
      assert.ok(text(await run('f("Rkommando")')).includes('[1] 2'), 'a function from before reaches the commands too');

      // Not for code nobody runs as code.
      const step = await r.runStep('function(df) { df$z <- tryCatch(dm_run("list_datasets")$datasets$name[1], error = function(e) "nej"); df }', await datasets.exportBytes(ds.id));
      const made2 = await datasets.importBytes(step.bytes); created.push(made2.id); const h = await datasets.ensureOpen(made2.id);
      assert.equal((await h.engine.exec('select z from data limit 1'))[0].values[0][0], 'nej', 'a step of a recipe');
      assert.ok((await r.run('dm_run("list_datasets")')).entries.some((e) => e.kind === 'error'), 'a chart\'s code');
      const n = asked.length; got = await run('dm_run("undo", dataset = "Rkommando")', { ask: false });
      assert.ok(asked.length === n && got.some((e) => e.kind === 'error') && (await columns(ds.id)).join() === 'd,b', 'a run nobody watches changes nothing: ' + text(got));
      got = await run('dm_run("model.set_approval", dataset = "x", name = "E", ids = 1)', { ai: true });
      assert.ok(text(got, 'error').includes(t('commands.err.person').slice(0, 40)) && asked.length === n, text(got));
      // The person's own run after it is answered as an AI's, and says why; a new session is the person's own again.
      const mine = 'dm_run("model.set_approval", dataset = "x", name = "E", ids = 1)'; const no = t('commands.err.person').slice(0, 40);
      got = await run(mine); assert.ok(text(got, 'error').includes(no) && asked.length === n && got.some((e) => e.restart === 'r' && e.text.includes(t('code.session.person', { language: 'R' }))), text(got));
      got = await run(`dm_run("read_rows", dataset = "${ds.id}")$total`); assert.ok(text(got).includes('[1] 2') && !got.some((e) => e.restart), text(got));
      await r.restart(); got = await run(mine); assert.ok(got.some((e) => e.kind === 'error') && !text(got).includes(no) && !got.some((e) => e.restart), text(got));
    });
    return 'ok';
  }, 240000);

  test('code-commands: dm_run and dm_commands in Pyodide: answers as dicts, errors as DataspatiumError, a no and a recipe step change nothing', async (assert) => {
    let wanted = false; try { wanted = new URLSearchParams(location.search).get('python') === '1'; } catch (_e) { wanted = false; }
    if (!wanted && !(await catalog.cachedRuntime())) return 'skipped: Python components not cached (open the page with ?python=1 to fetch them from jsDelivr)';
    const ds = await made('Pyodidekommando');
    const cmd = commands.get('summarize_column'); const own = cmd.run; const told0 = cmd.returns; cmd.returns = null; let said0 = '';
    const run = async (code) => { const r = await bridge.run(code, { commands: true }); return r.entries.filter((e) => !['input', 'packages'].includes(e.kind) && e.kind !== 'packages').map((e) => e.text || e.kind).join(''); };
    try {
      await bridge.start();
      await withApproval((n) => n === 1, async (asked) => {
        let said = await run(['import json, numpy as np, pandas as pd', 'c = await dm_commands()', 'await dm_help("read_rows")', 'await dm_help("model.create_wall")', 'r = await dm_run("read_rows", dataset="Pyodidekommando", limit=np.int64(1))',
          'print(json.dumps([list(c.columns), bool((c.name == "run_sql").any()), r["rows"]]))'].join('\n'));
        assert.deepEqual(JSON.parse(said.trim().split('\n').pop()), [['name', 'writes', 'what'], true, [[1, 'x']]], said);
        assert.ok(said.startsWith('read_rows') && said.includes('await dm_run("read_rows"') && !said.includes('python tools/') && !/^dm_run/m.test(said) && said.includes('thickness'), said);
        // Written, read by a command, changed by one and read again, in one run.
        said = await run(['dm_write(pd.DataFrame({"k": [1, 2, 3]}), "Skriven i kod")', 'd = await dm_run("describe_dataset", dataset="Skriven i kod")',
          'await dm_run("apply_operation", dataset="Skriven i kod", operation="rename_column", params={"column": "k", "name": "nyckel"})', 'print(d["rows"], list(dm_read("Skriven i kod").columns))'].join('\n'));
        assert.ok(said.includes("3 ['nyckel']"), said);
        for (const d of await datasets.list()) if (d.name === 'Skriven i kod') created.push(d.id);
        said = await run(['try:', '    await dm_run("apply_operation", dataset="Pyodidekommando", operation="rename_column", params={"column": "a", "name": "nej"})', 'except DataspatiumError as err:', '    print("fel:", err)',
          'for bad in (("no_such", {}), ("read_rows", {"dataset": "finns inte"})):', '    try:', '        await dm_run(bad[0], **bad[1])', '    except DataspatiumError as err:', '        print("fel:", err)'].join('\n'));
        assert.equal(said.match(/fel:/g).length, 3, said);
        assert.equal(asked.length, 2); assert.deepEqual(await columns(ds.id), ['a', 'b'], 'the no changed nothing');
        // Without await nothing is run, and that is said whatever the code does next.
        const missing = /Skriv await framför: await dm_run\("list_datasets", \.\.\.\)|Write await before it: await dm_run\("list_datasets", \.\.\.\)/;
        for (const code of ['x = dm_run("list_datasets")\nprint(len(x))', 'x = dm_run("list_datasets")\nx["datasets"]', 'for d in dm_run("list_datasets"): pass', 'dm_run("list_datasets")\nprint(1)', 'dm_run("list_datasets").get("datasets")', 'print(dm_run("list_datasets"))']) {
          const told = await run(code); assert.ok(missing.test(told), code + ' says: ' + told); said0 = told.slice(-160);
        }
        // On the last line alone Pyodide awaits it by itself: it is run, and its answer shown.
        said = await run('dm_run("list_datasets")'); assert.ok(said.includes('Pyodidekommando') && !missing.test(said), said);
        said = await run('import asyncio\na, b = await asyncio.gather(dm_run("list_datasets"), dm_run("list_items", type="charts"))\nprint(len(a["datasets"]) > 0, "items" in b or True)');
        assert.ok(said.includes('True True'), said);
        // A job of the app's own in the middle of the code's await.
        cmd.run = async () => ({ job: await bridge.ifcJob(() => bridge.engine.evalJson('__import__("json").dumps(6 * 7)')) });
        said = await run('print("a")\nx = await dm_run("summarize_column", dataset="Pyodidekommando", column="a")\nprint(x["job"])');
        assert.ok(said.startsWith('a') && said.endsWith('42\n'), said);
        // A recipe that somebody else has written: its code asks for a change past Python's own await.
        const n = asked.length;
        const code = ['def step(df):', '    import js, json', '    js.dataspatiumCommand("apply_operation", json.dumps({"dataset": "Pyodidekommando", "operation": "rename_column", "params": "{\\"column\\": \\"b\\", \\"name\\": \\"smyg\\"}"}))', '    return df'].join('\n');
        await bridge.runStep(code, await datasets.exportBytes(ds.id));
        await new Promise((r) => setTimeout(r, 300));
        assert.equal(asked.length, n, 'not even asked'); assert.deepEqual(await columns(ds.id), ['a', 'b']);
      });
    } finally { cmd.run = own; cmd.returns = told0; }
    return 'without await: ' + said0;
  }, 240000);

  test('code-commands: cleanup', async () => { for (const id of created) { try { await datasets.remove(id); } catch (_e) { /* gone */ } } });
})();
